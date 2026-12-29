use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path, sync::Mutex};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Size {
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub maximized: bool,
}

impl Default for Size {
    fn default() -> Self {
        Self {
            width: 1440.,
            height: 900.,
            maximized: false,
        }
    }
}

impl Size {
    fn fit(mut self, area: Option<(f64, f64)>) -> Self {
        if !self.width.is_finite()
            || !self.height.is_finite()
            || self.width < 1.
            || self.height < 1.
        {
            self = Self::default();
        }
        // The screen's work area includes the main window's title bar.
        let (width, height) = area.unwrap_or((16384., 16384.));
        self.width = self.width.clamp(960., width.max(960.));
        self.height = self.height.clamp(640., (height - 32.).max(640.));
        self
    }
}

pub struct WindowPrefs {
    dir: std::path::PathBuf,
    size: Mutex<Size>,
}

// Only a locale tag belongs here. The UI catalog determines which tags it supports.
fn valid_language(tag: &str) -> bool {
    (2..=35).contains(&tag.len())
        && tag.split('-').all(|part| {
            (1..=8).contains(&part.len()) && part.bytes().all(|c| c.is_ascii_alphanumeric())
        })
}

impl WindowPrefs {
    pub fn load(dir: &Path) -> Self {
        let size = fs::read(dir.join("window-size.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        Self {
            dir: dir.to_owned(),
            size: Mutex::new(size),
        }
    }
    pub fn initial(&self, app: &AppHandle) -> Size {
        let area = app.primary_monitor().ok().flatten().map(|display| {
            let size = display
                .work_area()
                .size
                .to_logical::<f64>(display.scale_factor());
            (size.width, size.height)
        });
        self.size.lock().map(|s| s.fit(area)).unwrap_or_default()
    }
    fn remember(&self, width: f64, height: f64, maximized: bool) {
        if width < 960. || height < 640. || !width.is_finite() || !height.is_finite() {
            return;
        }
        if let Ok(mut size) = self.size.lock() {
            size.maximized = maximized;
            // Keep the restore size when the green button zooms the window.
            if !maximized {
                size.width = width;
                size.height = height;
            }
        }
    }
    fn save(&self) -> io::Result<()> {
        let size = *self
            .size
            .lock()
            .map_err(|_| io::Error::other("Unable to save window size"))?;
        self.write("window-size.json", &serde_json::to_vec(&size)?)
    }
    pub fn language(&self) -> Option<String> {
        fs::read_to_string(self.dir.join("interface-language.txt"))
            .ok()
            .filter(|tag| valid_language(tag))
    }
    pub fn save_language(&self, tag: &str) -> io::Result<()> {
        if !valid_language(tag) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Invalid language",
            ));
        }
        self.write("interface-language.txt", tag.as_bytes())
    }
    fn write(&self, name: &str, bytes: &[u8]) -> io::Result<()> {
        fs::create_dir_all(&self.dir)?;
        let file = self.dir.join(name);
        let stage = file.with_extension(format!("{}.tmp", std::process::id()));
        fs::write(&stage, bytes)?;
        fs::rename(stage, file)
    }
}

pub fn flush(app: &AppHandle) {
    if let Some(prefs) = app.try_state::<WindowPrefs>() {
        if let Err(err) = prefs.save() {
            eprintln!("Window preference unavailable: {err}");
        }
    }
}

pub fn event(app: &AppHandle, event: &RunEvent) {
    match event {
        RunEvent::WindowEvent { label, event, .. } if label == "main" => {
            if matches!(
                event,
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }
            ) {
                // Preview fullscreen is temporary and may resize while the command owns this mutex.
                if app
                    .state::<super::PreviewFullscreen>()
                    .0
                    .try_lock()
                    .map_or(true, |v| *v)
                {
                    return;
                }
                let Some(window) = app.get_webview_window("main") else {
                    return;
                };
                if window.is_fullscreen().unwrap_or(true) || window.is_minimized().unwrap_or(true) {
                    return;
                }
                if let (Ok(physical), Ok(scale), Ok(maximized)) = (
                    window.inner_size(),
                    window.scale_factor(),
                    window.is_maximized(),
                ) {
                    let logical = physical.to_logical::<f64>(scale);
                    app.state::<WindowPrefs>()
                        .remember(logical.width, logical.height, maximized);
                }
            }
            if matches!(
                event,
                WindowEvent::CloseRequested { .. }
                    | WindowEvent::Destroyed
                    | WindowEvent::Focused(false)
            ) {
                flush(app);
            }
        }
        RunEvent::ExitRequested { .. } | RunEvent::Exit => flush(app),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn language_survives_restart_and_is_independent_of_window_size() {
        let dir = std::env::temp_dir().join(format!("mk-lang-{}", std::process::id()));
        let prefs = WindowPrefs::load(&dir);
        prefs.save_language("th").unwrap();
        prefs.save().unwrap();
        assert_eq!(WindowPrefs::load(&dir).language().as_deref(), Some("th"));
        assert!(prefs.save_language("../other").is_err());
        assert_eq!(prefs.language().as_deref(), Some("th"));
        prefs.save_language("en-US").unwrap();
        assert_eq!(WindowPrefs::load(&dir).language().as_deref(), Some("en-US"));
        fs::write(dir.join("interface-language.txt"), b"\0oops").unwrap();
        assert_eq!(prefs.language(), None);
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn bounds_after_display_change() {
        let large = Size {
            width: 2200.,
            height: 1100.,
            maximized: false,
        };
        assert_eq!(
            large.fit(Some((1280., 800.))),
            Size {
                width: 1280.,
                height: 768.,
                maximized: false
            }
        );
        assert_eq!(large.fit(Some((2560., 1440.))), large);
        assert_eq!(Size { width: 0., ..large }.fit(None), Size::default());
    }
    #[test]
    fn restores_normal_size_across_quit_and_zoom() {
        let dir = std::env::temp_dir().join(format!("mk-window-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("window-size.json"), b"{").unwrap();
        let prefs = WindowPrefs::load(&dir);
        assert_eq!(*prefs.size.lock().unwrap(), Size::default());
        prefs.remember(1222., 752., false);
        prefs.remember(0., 0., false);
        prefs.remember(1920., 1000., true);
        prefs.save().unwrap();
        let saved = WindowPrefs::load(&dir);
        assert_eq!(
            *saved.size.lock().unwrap(),
            Size {
                width: 1222.,
                height: 752.,
                maximized: true
            }
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
