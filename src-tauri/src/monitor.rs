use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    ffi::{c_char, c_void, CString},
    path::{Path, PathBuf},
    sync::Mutex,
};

// Keep the original meter indices stable. New video lanes follow A16.
const VIDEO_TRACKS: usize = 32;
const METER_STRIPS: usize = VIDEO_TRACKS + 2 + 16;
fn meter_index(name: &str) -> Option<usize> {
    let (prefix, number) = name.as_bytes().split_first()?;
    if !matches!(number.first(), Some(b'1'..=b'9')) { return None; }
    let index = std::str::from_utf8(number).ok()?.parse::<usize>().ok()?;
    match (*prefix, index) {
        (b'V', 1..=9) => Some(index - 1),
        (b'B', 1..=2) => Some(8 + index),
        (b'A', 1..=16) => Some(10 + index),
        (b'V', 10..=VIDEO_TRACKS) => Some(17 + index),
        _ => None,
    }
}

fn valid_lane(keys: &Value, min: f64, max: f64) -> bool {
    let Some(arr) = keys.as_array() else {return false};
    let mut last = -1.;
    arr.len() <= 100 && arr.iter().all(|key| {
        let Some(time) = key["time"].as_f64() else {return false};
        if time <= last || !(0.0..=14400.0).contains(&time)
            || !key["value"].as_f64().is_some_and(|v| (min..=max).contains(&v)) {return false}
        last = time;
        match key.get("curve") {
            None => true,
            Some(Value::String(v)) => matches!(v.as_str(), "Linear" | "Ease In" | "Ease Out" | "Ease In-Out" | "Hold"),
            Some(Value::Array(v)) => v.len()==4 && v.iter().all(|n|n.as_f64().is_some_and(|x|(0.0..=1.0).contains(&x)))
                && v[0].as_f64()<=v[2].as_f64() && v[1].as_f64()<=v[3].as_f64(),
            _ => false,
        }
    })
}

pub struct Surface {
    pub data: PathBuf,
    pub audio_cache: PathBuf,
    pub render_scratch: PathBuf,
    pub smoke: bool,
    pub owner: Mutex<String>,
}
#[derive(Deserialize)]
struct Segment {
    url: String,
    start: f64,
    duration: f64,
    offset: f64,
    audible: bool,
    retimed: Option<String>,
    style: Option<Value>,
}

fn valid_fps(fps: f64) -> bool {
    [23.976, 24.0, 25.0, 29.97, 30.0, 50.0, 59.94, 60.0]
        .iter()
        .any(|r| (fps - r).abs() < 0.02)
}

fn valid_project_ratio(ratio: &str) -> bool {
    let Some((w, h)) = ratio.split_once(':') else { return false; };
    if [w, h].iter().any(|v| v.is_empty() || v.len() > 7 || !v.bytes().all(|b| b.is_ascii_digit())) {
        return false;
    }
    match (w.parse::<u32>(), h.parse::<u32>()) {
        (Ok(w), Ok(h)) if w > 0 && h > 0 => w <= h.saturating_mul(16) && h <= w.saturating_mul(16),
        _ => false
    }
}

fn validate_style(style: &Value) -> Result<(), String> {
    if style.get("guide").is_some_and(|v| !v.is_boolean()) {
        return Err("Invalid guide flag".into());
    }
    if style.get("image").is_some_and(|v| !v.is_boolean()) {
        return Err("Invalid image flag".into());
    }
    if !style["fps"].as_f64().is_some_and(valid_fps)
        || !style["ratio"].as_str().is_some_and(valid_project_ratio)
        || ["audio", "flipX", "flipY"]
            .iter()
            .any(|k| !style[*k].is_boolean())
        || ["transition", "outType"].iter().any(|k| {
            !matches!(
                style[*k].as_str(),
                Some("none" | "crossfade" | "wipeleft" | "fadeblack" | "fadewhite" | "slideleft" | "slideright" | "zoomblur")
            )
        })
    {
        return Err("Invalid composition format".into());
    }
    if let Some(motion) = style.get("motion") {
        if !matches!(
            motion.as_str(),
            Some("none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right")
        ) {
            return Err("Invalid motion preset".into());
        }
    }
    if let Some(lanes) = style.get("lanes") {
        for (name, keys) in lanes.as_object().ok_or("Invalid automation")? {
            let (lo,hi)=match name.as_str() {
                "scale" => (0.25,3.),
                "x"|"y" => (-100.,100.),
                "rotation" => (-3600.,3600.),
                "opacity" => (0.,1.),
                "anchorX"|"anchorY" => (-50.,50.),
                "cropTop"|"cropBottom"|"cropLeft"|"cropRight" => (0.,100.),
                _ => return Err("Unsupported automation lane".into()),
            };
            if !valid_lane(keys, lo, hi) {return Err("Invalid visual automation".into());}
        }
    }
    if let Some(kfs) = style.get("keyframes") {
        let arr = kfs.as_array().ok_or("Invalid keyframes")?;
        if arr.len() > 200 {
            return Err("Too many keyframes".into());
        }
        for kf in arr {
            if !kf["time"].as_f64().is_some_and(|n| (0.0..=86400.0).contains(&n))
                || !kf["scale"].as_f64().is_some_and(|n| (0.25..=3.0).contains(&n))
                || !kf["x"].as_f64().is_some_and(|n| (-100.0..=100.0).contains(&n))
                || !kf["y"].as_f64().is_some_and(|n| (-100.0..=100.0).contains(&n))
            {
                return Err("Invalid keyframe value".into());
            }
        }
    }
    if style.get("guideTile").is_some() || style.get("guideTiles").is_some() {
        let count = style["guideTiles"].as_u64().filter(|n| (2..=8).contains(n));
        if style["guide"] != true
            || style["audio"] != false
            || !count.is_some_and(|n| style["guideTile"].as_u64().is_some_and(|slot| slot < n))
        {
            return Err("Invalid guide tile".into());
        }
    }
    for (key, min, max) in [
        ("gain", 0., 2.),
        ("rate", 0.1, 8.),
        ("z", -4., (VIDEO_TRACKS - 1) as f64),
        ("opacity", 0., 1.),
        ("scale", 0.25, 3.),
        ("x", -100., 100.),
        ("y", -100., 100.),
        ("fadeIn", 0., 5.),
        ("fadeOut", 0., 5.),
        ("incoming", 0., 60.),
        ("outgoing", 0., 60.),
        ("exposure", -100., 100.),
        ("contrast", -100., 100.),
        ("saturation", -100., 100.),
        ("blur", 0., 20.),
    ] {
        if !style[key]
            .as_f64()
            .is_some_and(|n| (min..=max).contains(&n))
        {
            return Err(format!("Invalid composition parameter {key}"));
        }
    }
    for (key, min, max) in [
        ("temperature", -100., 100.),
        ("tint", -100., 100.),
        ("hue", -180., 180.),
        ("vignette", 0., 100.),
        ("sharpen", 0., 100.),
        ("grain", 0., 100.),
    ] {
        if let Some(val) = style.get(key) {
            if !val.as_f64().is_some_and(|n| (min..=max).contains(&n)) {
                return Err(format!("Invalid composition parameter {key}"));
            }
        }
    }
    Ok(())
}

fn validate_titles(titles: &Value) -> Result<(), String> {
    let arr = titles.as_array().ok_or("Invalid titles")?;
    if arr.len() > 200 {
        return Err("Too many titles".into());
    }
    for t in arr {
        if !t["text"].as_str().is_some_and(|s| s.len() <= 2000)
            || !t["offset"].as_f64().is_some_and(|n| (0.0..=86400.0).contains(&n))
            || !t["duration"].as_f64().is_some_and(|n| n > 0.0 && n <= 86400.0)
            || !matches!(
                t["style"].as_str(),
                Some("lower-third" | "center-title" | "lyric-pill" | "minimal")
            )
        {
            return Err("Invalid title entry".into());
        }
        for (key, min, max) in [
            ("fontSize", 10., 200.),
            ("bgOpacity", 0., 1.),
            ("x", -100., 100.),
            ("y", -100., 100.),
            ("fadeIn", 0., 5.),
            ("fadeOut", 0., 5.),
        ] {
            if let Some(val) = t.get(key) {
                if !val.as_f64().is_some_and(|n| (min..=max).contains(&n)) {
                    return Err(format!("Invalid title parameter {key}"));
                }
            }
        }
    }
    Ok(())
}

fn media(root: &Path, scratch_root: &Path, url: &str) -> Result<PathBuf, String> {
    let parts: Vec<_> = url.split('/').collect();
    let (dir, file) = match parts.as_slice() {
        ["", "library", file] => (root.join("projects/default/library"), file),
        ["", "projects", id, "library", file]
            if !id.is_empty()
                && id
                    .bytes()
                    .all(|v| v.is_ascii_alphanumeric() || v == b'_' || v == b'-') =>
        {
            (root.join("projects").join(id).join("library"), file)
        }
        ["", "shared-library", file] if file.starts_with("shared_") => {
            (root.join("shared-library/media"), file)
        }
        ["", "desktop-preview", session, preview, "preview.mp4"]
            if session.strip_prefix("session-").is_some_and(|id| {
                id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
            }) && preview.strip_prefix("studio-preview-").is_some_and(|id| {
                id.len() == 6 && id.bytes().all(|b| b.is_ascii_alphanumeric())
            }) =>
        {
            let scratch = scratch_root.join(session);
            let marker = scratch.join(".kai-render-v1");
            if marker.canonicalize().ok().as_ref() != Some(&marker)
                || std::fs::read_to_string(&marker).ok().as_deref() != Some(*session)
            {
                return Err("Invalid preview session".into());
            }
            (scratch.join(preview), &"preview.mp4")
        }
        _ => return Err("Unsupported local media".into()),
    };
    if file.starts_with('.')
        || file.contains(['\\', '?', '#'])
        || !matches!(
            file.rsplit('.').next().map(|s| s.to_ascii_lowercase()).as_deref(),
            Some("mp4" | "mov" | "m4v" | "mp3" | "wav" | "m4a" | "png" | "jpg" | "jpeg" | "webp")
        )
    {
        return Err("Unsupported video format".into());
    }
    let path = dir.join(file);
    if !path.is_file() || path.canonicalize().ok().as_ref() != Some(&path) {
        return Err("Missing or linked media".into());
    }
    Ok(path)
}
extern "C" {
    fn mkMixPeak(channel: i32) -> f32;
    fn mkReadStrips(enabled:bool, levels:*mut f32, capacity:usize);
    fn mk_is_muted() -> i32;
    fn mk_profile(values: *mut f64);
    fn mk_dropped_frames() -> i64;
    fn mk_gpu_frame_ms() -> f64;
    fn mk_last_error() -> *const c_char;
    fn mk_monitor(
        view: *mut c_void,
        json: *const c_char,
        pts: *mut f64,
        label: *mut i32,
        grid: *mut u8,
        capacity: usize,
    ) -> f64;
}
#[tauri::command]
pub fn monitor(
    window: tauri::WebviewWindow,
    state: tauri::State<Surface>,
    token: String,
    mut message: Value,
) -> Result<Value, String> {
    if window.label() != "main" || token.is_empty() || token.len() > 80 {
        return Err("Invalid monitor session".into());
    }
    let mut owner = state.owner.lock().map_err(|_| "Monitor unavailable")?;
    let op = message["op"]
        .as_str()
        .ok_or("Missing operation")?
        .to_owned();
    if op != "open" && *owner != token {
        return Err("Superseded monitor".into());
    }
    if op == "open" || op == "mix" || op == "restem" {
        if op != "open" || message.get("stems").is_some() {
            let values = message["controls"]["values"]
                .as_array()
                .ok_or("Missing controls")?;
            if values.len() > 1000
                || values.iter().any(|v| {
                    !v.as_array().is_some_and(|row| row.len()==2 || (row.len()==3 && row[2].as_u64()==Some(1)))
                        || !v[0].as_f64().is_some_and(|g| (0.0..=256.0).contains(&g))
                        || !v[1].as_f64().is_some_and(|p| (-100.0..=100.0).contains(&p))
                })
            {
                return Err("Invalid mixer controls".into());
            }
            if op != "mix" {
                if !message["timelineDuration"].as_f64().is_some_and(|v| v > 0. && v <= 86400.) {
                    return Err("Invalid mixer duration".into());
                }
                let count = values.len();
                let stems = message["stems"].as_array_mut().ok_or("Invalid stems")?;
                if stems.len() != count {
                    return Err("Unmatched stems".into());
                }
                for stem in stems {
                    for name in ["duration", "offset", "fadeIn", "fadeOut", "incoming", "outgoing", "bus"] {
                        if !stem[name]
                            .as_f64()
                            .is_some_and(|n| (0.0..=86400.0).contains(&n))
                        {
                            return Err("Invalid mixer timing".into());
                        }
                    }
                    let mut entry = json!({"duration":stem["duration"],"offset":stem["offset"],"fadeIn":stem["fadeIn"],"fadeOut":stem["fadeOut"],
                        "incoming":stem["incoming"],"outgoing":stem["outgoing"],"bus":stem["bus"]});
                    if let Some(track)=stem.get("track") {
                        let name=track.as_str().ok_or("Invalid mixer track")?;
                        let index=meter_index(name).ok_or("Unknown mixer track")?;
                        entry["meter"]=json!(index);
                    }
                    if let Some(ramps)=stem.get("mixRamps") {
                        if !ramps.as_array().is_some_and(|rows|rows.len()<=2&&rows.iter().all(|r|
                            r["at"].as_i64().is_some_and(|x|(-4147200000..=4147200000).contains(&x)) &&
                            r["count"].as_u64().is_some_and(|x|(1..=172800000).contains(&x)) &&
                            r["out"].is_boolean() && matches!(r["curve"].as_str(),Some("Linear"|"Equal Power")))){
                            return Err("Invalid audio crossfade".into());
                        }
                        entry["mixRamps"]=ramps.clone();
                    }
                    for lane in ["volumeKeys", "panKeys"] {
                        if let Some(keys) = stem.get(lane) {
                            let (lo,hi) = if lane=="volumeKeys" {(0.,2.)} else {(-100.,100.)};
                            if !valid_lane(keys,lo,hi) {
                                return Err("Invalid audio automation".into());
                            }
                            entry[lane] = keys.clone();
                        }
                    }
                    if let Some(key) = stem["key"].as_str() {
                        let hash = key.strip_suffix(".pcm").ok_or("Invalid stem")?;
                        if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
                            return Err("Invalid stem key".into());
                        }
                        let path = state.audio_cache.join(key);
                        if !path.is_file() || path.canonicalize().ok().as_ref() != Some(&path) {
                            return Err("Missing stem".into());
                        }
                        let skip = stem["skip"].as_u64().ok_or("Invalid PCM offset")?;
                        let frames = stem["frames"].as_u64().ok_or("Invalid PCM length")?;
                        if frames > 134217728 || skip >= frames {
                            return Err("Invalid PCM slice".into());
                        }
                        entry["skip"] = json!(skip);
                        entry["frames"] = json!(frames);
                        entry["pcm"] = json!(path);
                    }
                    *stem = entry;
                }
            }
        }
    }
    let number = |name: &str| {
        message[name]
            .as_f64()
            .filter(|n| n.is_finite() && n.abs() <= 65536.)
            .ok_or("Invalid monitor parameter")
    };
    match op.as_str() {
        "open" => {
            if let Some(ratio) = message.get("ratio") {
                if !ratio.as_str().is_some_and(valid_project_ratio) { return Err("Invalid project ratio".into()); }
            }
            if let Some(q) = message.get("quality") {
                if !matches!(q.as_str(), Some("auto" | "full" | "half" | "quarter")) {
                    return Err("Invalid preview quality".into());
                }
            }
            if let Some(titles) = message.get("titles") {
                validate_titles(titles)?;
            }
            if let Some(pd) = message.get("pictureDuration") {
                if !pd.as_f64().is_some_and(|n| (0.0..=86400.0).contains(&n)) {
                    return Err("Invalid picture duration".into());
                }
            }
            let has_titles = message["titles"].as_array().is_some_and(|v| !v.is_empty());
            let clips: Vec<Segment> =
                serde_json::from_value(message["clips"].take()).map_err(|_| "Invalid clips")?;
            if (clips.is_empty() && !has_titles && !message["stems"].as_array().is_some_and(|v| !v.is_empty())) || clips.len() > 300 {
                return Err("Invalid composition length".into());
            }
            let mut entries = Vec::new();
            let mixed = clips.first().is_some_and(|c| c.style.is_some());
            let rendered_preview =
                clips.len() == 1 && clips[0].url.starts_with("/desktop-preview/");
            let mut resolved = std::collections::HashMap::<String, PathBuf>::new();
            for c in clips {
                if c.start < 0.
                    || c.duration <= 0.
                    || c.offset < 0.
                    || c.start + c.duration > 86400.
                    || c.offset + c.duration > 86400.
                {
                    return Err("Invalid time range".into());
                }
                if c.url.starts_with("/desktop-preview/")
                    && (!rendered_preview
                        || mixed
                        || c.start != 0.
                        || c.offset != 0.
                        || !c.audible
                        || c.retimed.is_some())
                {
                    return Err("Invalid rendered preview range".into());
                }
                if c.style.is_some() != mixed {
                    return Err("Mixed formats".into());
                }
                if let Some(style) = &c.style {
                    validate_style(style)?;
                }
                if !resolved.contains_key(&c.url) {
                    resolved.insert(
                        c.url.clone(),
                        media(&state.data, &state.render_scratch, &c.url)?,
                    );
                }
                let file = &resolved[&c.url];
                let audio = if let Some(key) = c.retimed {
                    let stem = key.strip_suffix(".wav").ok_or("Invalid audio cache")?;
                    if stem.len() != 64 || !stem.bytes().all(|b| b.is_ascii_hexdigit()) {
                        return Err("Invalid audio key".into());
                    }
                    let path = state.audio_cache.join(key);
                    if !path.is_file() || path.canonicalize().ok().as_ref() != Some(&path) {
                        return Err("Missing cached audio".into());
                    }
                    Some(path)
                } else {
                    None
                };
                entries.push(json!({"file":file,"audioFile":audio,"start":c.start,"duration":c.duration,"offset":c.offset,"audible":c.audible,"style":c.style,"renderedPreview":rendered_preview}));
            }
            message["clips"] = json!(entries);
            *owner = token;
        }
        "rect" => {
            number("x")?;
            number("y")?;
            if number("w")? < 0. || number("h")? < 0. || number("viewport")? < 1. {
                return Err("Invalid viewport".into());
            }
            message["traceLayout"] = json!(state.smoke);
        }
        "seek" => {
            if message.get("scrubbing").is_some_and(|value| !value.is_boolean()) {
                return Err("Invalid scrub state".into());
            }
            if number("time")? < 0. {
                return Err("Invalid time".into());
            }
        }
        "gains" => {
            let gains = message["values"].as_array().ok_or("Invalid gain list")?;
            if gains.is_empty()
                || gains.len() > 300
                || gains
                    .iter()
                    .any(|v| !v.as_f64().is_some_and(|g| (0.0..=2.0).contains(&g)))
            {
                return Err("Invalid mixer gain".into());
            }
        }
        "style" => {
            if let Some(styles) = message.get("styles") {
                let arr = styles.as_array().ok_or("Invalid styles")?;
                if arr.len() > 300 {
                    return Err("Too many styles".into());
                }
                for s in arr {
                    validate_style(s)?;
                }
            }
            if let Some(q) = message.get("quality") {
                if !matches!(q.as_str(), Some("auto" | "full" | "half" | "quarter")) {
                    return Err("Invalid preview quality".into());
                }
            }
            if let Some(titles) = message.get("titles") {
                validate_titles(titles)?;
            }
        }
        "mute" if message["muted"].is_boolean() => {}
        "play" | "pause" | "status" | "mix" | "restem" => {}
        "close" => owner.clear(),
        _ => return Err("Unknown monitor operation".into()),
    }
    let view = window.ns_view().map_err(|_| "Missing view")?;
    let mut label = [-1i32; 4];
    if op == "open" {
        message["inspect"] = json!(state.smoke && message["fixture"] == true);
    }
    let probe = state.smoke && op == "status" && message["fixture"] == true;
    let label_out = if probe {
        label.as_mut_ptr()
    } else {
        std::ptr::null_mut()
    };
    let mut grid = if probe && message["grid"] == true {
        vec![0u8; 64 * 36 * 3]
    } else if probe {
        message["guideProbeTiles"]
            .as_u64()
            .filter(|n| (2..=8).contains(n))
            .map(|n| vec![0u8; n as usize * 5])
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let command = CString::new(message.to_string()).map_err(|_| "Invalid message")?;
    let mut pts = -1.;
    // Synchronous Tauri commands run on the WebView thread. The native function
    // rejects off-main calls and never retains these borrowed pointers.
    let time = unsafe {
        mk_monitor(
            view,
            command.as_ptr(),
            &mut pts,
            label_out,
            grid.as_mut_ptr(),
            grid.len(),
        )
    };
    let mut response = if state.smoke && op == "status" && message["diagnostics"] == true {
        let drops = unsafe { mk_dropped_frames() };
        let gpu_ms = unsafe { mk_gpu_frame_ms() };
        json!({"time":time,"pts":pts,"droppedFrames":(drops >= 0).then_some(drops),"gpuFrameMs":(gpu_ms * 100.0).round() / 100.0})
    } else if probe {
        json!({"time":time,"pts":pts,"label":label[0],"rgb":&label[1..]})
    } else {
        json!({"time":time,"pts":pts,"gpuFrameMs":(unsafe { mk_gpu_frame_ms() } * 100.0).round() / 100.0})
    };
    if time == -3.0 {
        let err_ptr = unsafe { mk_last_error() };
        if !err_ptr.is_null() {
            if let Ok(msg) = unsafe { std::ffi::CStr::from_ptr(err_ptr) }.to_str() {
                if !msg.is_empty() {
                    response["error"] = json!(msg);
                }
            }
        }
    }
    if op=="status" {
        let active=message["meters"].as_bool()==Some(true);
        let mut levels=[0f32;METER_STRIPS];
        unsafe {mkReadStrips(active,levels.as_mut_ptr(),levels.len())};
        if active {response["strips"]=json!(&levels[..]);}
    }
    if (state.smoke || message["meters"].as_bool()==Some(true)) && op == "status" {
        response["peaks"] = json!(unsafe { [mkMixPeak(0), mkMixPeak(1)] });
    }
    if probe {
        response["muted"] = json!(unsafe { mk_is_muted() } != 0);
    }
    if !grid.is_empty() && label[0] >= 0 {
        response["grid"] = json!(grid);
    }
    if state.smoke && op == "status" && pts >= -0.0001 {
        let mut profile = [0.0; 6];
        unsafe { mk_profile(profile.as_mut_ptr()) };
        response["profile"] = json!(profile.map(|v| (v * 1000.).round() / 1000.));
    }
    Ok(response)
}

#[cfg(test)]
mod tests {
    #[test]
    fn distinct_track_meters() {
        let tracks = (1..=9).map(|i| format!("V{i}"))
            .chain((1..=2).map(|i| format!("B{i}")))
            .chain((1..=16).map(|i| format!("A{i}")))
            .chain((10..=32).map(|i| format!("V{i}")));
        assert_eq!(tracks.clone().count(), super::METER_STRIPS);
        for (index, track) in tracks.enumerate() {
            assert_eq!(super::meter_index(&track), Some(index));
        }
        for invalid in ["", "V", "V0", "V01", "V33", "A17", "B3", "x1"] {
            assert_eq!(super::meter_index(invalid), None);
        }
    }

    #[test]
    fn validates_high_video_layers() {
        let mut style=serde_json::json!({
            "fps":24,"ratio":"16:9","audio":false,"flipX":false,"flipY":false,
            "transition":"none","outType":"none","gain":1,"rate":1,"z":31,"opacity":0,
            "scale":1,"x":0,"y":0,"fadeIn":0,"fadeOut":0,"incoming":0,"outgoing":0,
            "exposure":0,"contrast":0,"saturation":0,"blur":0
        });
        super::validate_style(&style).unwrap();
        style["z"]=serde_json::json!(32);
        assert!(super::validate_style(&style).is_err());
    }

    #[test]
    fn validates_project_ratios() {
        for valid in ["16:9", "4:3", "239:100", "16:3", "1024:429"] { assert!(super::valid_project_ratio(valid)); }
        for invalid in ["0:1", "1:0", "17:1", "9:16:1", "NaN:1", "-1:1"] { assert!(!super::valid_project_ratio(invalid)); }
    }
    use super::media;
    use std::{
        fs,
        os::unix::fs::symlink,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn rendered_preview_requires_a_marked_workspace_session() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let home = std::env::temp_dir()
            .canonicalize()
            .unwrap()
            .join(format!("mediakie-preview-{}-{stamp}", std::process::id()));
        let data = home.join("data");
        let session = "session-01234567-89ab-cdef-0123-456789abcdef";
        let scratch_root = home.join(".render-scratch");
        let scratch = scratch_root.join(session);
        let preview = scratch.join("studio-preview-AbC123");
        fs::create_dir_all(&data).unwrap();
        fs::create_dir_all(&preview).unwrap();
        let file = preview.join("preview.mp4");
        let url = format!("/desktop-preview/{session}/studio-preview-AbC123/preview.mp4");
        fs::write(&file, b"fixture").unwrap();
        assert!(media(&data, &scratch_root, &url).is_err());
        fs::write(scratch.join(".kai-render-v1"), session).unwrap();
        assert_eq!(media(&data, &scratch_root, &url).unwrap(), file);
        assert!(media(&data, &scratch_root, &url.replace("preview.mp4", "clip-0.mp4")).is_err());
        assert!(media(&data, &scratch_root, &url.replace("studio-preview-AbC123", "..")).is_err());
        fs::remove_file(&file).unwrap();
        symlink(scratch.join(".kai-render-v1"), &file).unwrap();
        assert!(media(&data, &scratch_root, &url).is_err());
        fs::remove_dir_all(&home).unwrap();
    }
}
