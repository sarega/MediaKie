// One independent utility window per running Studio. Only the trusted main
// window can create it. Reuse its authenticated WebView session, never pass a
// launch token, user file or project information through the URL.
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "workspace-agent";

#[cfg(target_os = "macos")]
extern "C" {
    fn mk_agent_window_configure(native: *mut std::ffi::c_void) -> i32;
}

#[derive(Clone, Copy)]
struct Placement {
    position: tauri::PhysicalPosition<i32>,
    size: tauri::LogicalSize<f64>,
    pinned: bool,
}

// Keep only geometry and pin state for this Studio session. Nothing about
// the conversation or the selected project belongs in window preferences.
static LAST: std::sync::Mutex<Option<Placement>> = std::sync::Mutex::new(None);

pub fn remember(app: &tauri::AppHandle) {
    let Some(agent) = app.get_webview_window(LABEL) else {
        return;
    };
    if let (Ok(position), Ok(size), Ok(scale), Ok(pinned)) = (
        agent.outer_position(),
        agent.inner_size(),
        agent.scale_factor(),
        agent.is_always_on_top(),
    ) {
        if size.width > 0 && size.height > 0 {
            if let Ok(mut last) = LAST.lock() {
                *last = Some(Placement {
                    position,
                    size: size.to_logical::<f64>(scale),
                    pinned,
                });
            }
        }
    }
}

fn place_on_display(
    saved: Placement,
    area: &tauri::PhysicalRect<i32, u32>,
    scale: f64,
) -> Option<Placement> {
    let (x, y) = (saved.position.x, saved.position.y);
    let (left, top) = (area.position.x, area.position.y);
    let (right, bottom) = (left + area.size.width as i32, top + area.size.height as i32);
    if x < left || x >= right || y < top || y >= bottom {
        return None;
    }
    Some(fit_on_display(saved, area, scale))
}

fn fit_on_display(saved: Placement, area: &tauri::PhysicalRect<i32, u32>, scale: f64) -> Placement {
    let (x, y) = (saved.position.x, saved.position.y);
    let (left, top) = (area.position.x, area.position.y);
    let (right, bottom) = (left + area.size.width as i32, top + area.size.height as i32);
    let available = area.size.to_logical::<f64>(scale);
    let size = tauri::LogicalSize::new(
        saved.size.width.min(available.width).max(344.),
        saved.size.height.min(available.height - 42.).max(390.),
    );
    let position = tauri::PhysicalPosition::new(
        x.min(right - (size.width * scale).round() as i32).max(left),
        y.min(bottom - ((size.height + 42.) * scale).round() as i32)
            .max(top),
    );
    Placement {
        position,
        size,
        ..saved
    }
}

fn link_valid(channel: &str) -> bool {
    channel.len() == 32
        && channel
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

#[tauri::command]
pub async fn open_agent_window(
    window: WebviewWindow,
    channel: String,
    toggle: Option<bool>,
) -> Result<&'static str, String> {
    let mut url = window.url().map_err(|e| e.to_string())?;
    if window.label() != "main"
        || url.scheme() != "http"
        || url.host_str() != Some("127.0.0.1")
        || !link_valid(&channel)
    {
        return Err("Invalid Agent window".into());
    }
    let app = window.app_handle();
    let fragment = format!("agent/{channel}");
    let smoke = std::env::args_os().any(|arg| arg == "--smoke-test");
    if let Some(agent) = app.get_webview_window(LABEL) {
        if agent.url().map_err(|e| e.to_string())?.fragment() == Some(fragment.as_str()) {
            // Explicit open requests (a particular assistant or a draft)
            // always bring the existing conversation forward.
            if toggle.unwrap_or(false)
                && agent.is_visible().map_err(|e| e.to_string())?
                && !agent.is_minimized().map_err(|e| e.to_string())?
            {
                agent.hide().map_err(|e| e.to_string())?;
                if smoke {
                    println!("AGENT_VISIBLE {}", agent.is_visible().unwrap_or(true));
                }
                window.set_focus().map_err(|e| e.to_string())?;
                return Ok("hidden");
            }
            agent.unminimize().map_err(|e| e.to_string())?;
            agent.show().map_err(|e| e.to_string())?;
            if smoke {
                println!("AGENT_VISIBLE {}", agent.is_visible().unwrap_or(false));
            }
            agent.set_focus().map_err(|e| e.to_string())?;
            return Ok("shown");
        }
        // A main window reload invalidates the old in-memory link.
        agent.destroy().map_err(|e| e.to_string())?;
    }
    let origin = url.origin();
    url.set_path("/");
    url.set_query(None);
    url.set_fragment(Some(&fragment));
    let saved = LAST.lock().ok().and_then(|last| *last);
    let pinned = saved.map(|p| p.pinned).unwrap_or(true);
    let placement = saved.and_then(|p| {
        let attached = window.available_monitors().unwrap_or_default();
        attached
            .iter()
            .find_map(|m| place_on_display(p, m.work_area(), m.scale_factor()))
            .or_else(|| {
                // Work areas change when a display is removed or the menu bar
                // moves. Keep the user's size and bring the title bar back.
                let display = window
                    .current_monitor()
                    .ok()
                    .flatten()
                    .or_else(|| app.primary_monitor().ok().flatten())?;
                Some(fit_on_display(
                    p,
                    display.work_area(),
                    display.scale_factor(),
                ))
            })
    });
    let mut builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("Kai Media Studio · Agent")
        .inner_size(422., 700.)
        .min_inner_size(344., 390.)
        .always_on_top(pinned)
        .initialization_script(if pinned {
            ""
        } else {
            "Object.defineProperty(window,'__MK_AGENT_UNPINNED__',{value:true});"
        })
        .resizable(true)
        .disable_drag_drop_handler()
        .initialization_script("Object.defineProperty(window,'__MEDIAKIE_DESKTOP__',{value:true});")
        .initialization_script(if cfg!(target_os = "macos") {
            "Object.defineProperty(window,'__MK_AV__',{value:true});"
        } else {
            ""
        })
        .initialization_script(if smoke { include_str!("smoke.js") } else { "" })
        .on_navigation(move |next| {
            next.origin() == origin
                && next.path() == "/"
                && next.query().is_none()
                && next.fragment() == Some(fragment.as_str())
        })
        .on_new_window(|_, _| NewWindowResponse::Deny);
    // The macOS test runner can cover both webviews. Keep the smoke driver
    // running, as for the main smoke window, without changing normal power use.
    if smoke {
        builder = builder
            .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled);
    }
    if let (Ok(pos), Ok(size), Ok(scale)) = (
        window.outer_position(),
        window.inner_size(),
        window.scale_factor(),
    ) {
        let pos = pos.to_logical::<f64>(scale);
        let size = size.to_logical::<f64>(scale);
        builder = builder
            .position(pos.x + (size.width - 446.).max(0.), pos.y + 44.)
            .inner_size(422., (size.height - 82.).clamp(390., 780.));
    }
    if let Some(p) = placement.or(saved) {
        builder = builder.inner_size(p.size.width, p.size.height);
    }
    let agent = builder.visible(false).build().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    agent
        .with_webview(move |webview| {
            // SAFETY: the window is borrowed on the main thread for this callback
            // only. AppKit never retains or releases Tauri's native pointer here.
            let configured = unsafe { mk_agent_window_configure(webview.ns_window()) };
            if smoke {
                println!("AGENT_AUXILIARY {configured}");
            }
        })
        .map_err(|e| e.to_string())?;
    if let Some(p) = placement {
        let _ = agent.set_position(p.position);
    } else if smoke && saved.is_none() && std::env::args_os().any(|s| s == "--smoke-agent-resize") {
        agent
            .set_size(tauri::LogicalSize::new(392., 576.))
            .map_err(|e| e.to_string())?;
    }
    agent.show().map_err(|e| e.to_string())?;
    agent.set_focus().map_err(|e| e.to_string())?;
    Ok("created")
}

#[tauri::command]
pub fn agent_window_control(window: WebviewWindow, op: String) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("Invalid Agent window".into());
    }
    match op.as_str() {
        "pin" => window.set_always_on_top(true),
        "unpin" => window.set_always_on_top(false),
        "close" => window.close(),
        _ => return Err("Invalid Agent control".into()),
    }
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{fit_on_display, link_valid, place_on_display, Placement};
    #[test]
    fn keep_the_title_bar_on_an_attached_monitor() {
        let p = Placement {
            position: tauri::PhysicalPosition::new(-60, 680),
            size: tauri::LogicalSize::new(400., 620.),
            pinned: false,
        };
        let screen = tauri::PhysicalRect {
            position: tauri::PhysicalPosition::new(-1800, 30),
            size: tauri::PhysicalSize::new(1800, 1400),
        };
        let adjusted = place_on_display(p, &screen, 2.).unwrap();
        assert_eq!(adjusted.position.x, -800);
        assert_eq!(adjusted.position.y, 106);
        assert!(!adjusted.pinned);
        let missing = tauri::PhysicalRect {
            position: tauri::PhysicalPosition::new(0, 0),
            ..screen
        };
        assert!(place_on_display(p, &missing, 2.).is_none());
    }
    #[test]
    fn preserve_size_when_the_old_display_is_unavailable() {
        let saved = Placement {
            position: tauri::PhysicalPosition::new(-1900, -40),
            size: tauri::LogicalSize::new(392., 576.),
            pinned: false,
        };
        let screen = tauri::PhysicalRect {
            position: tauri::PhysicalPosition::new(0, 50),
            size: tauri::PhysicalSize::new(2560, 1600),
        };
        let restored = fit_on_display(saved, &screen, 2.);
        assert_eq!(restored.position, screen.position);
        assert_eq!(restored.size, saved.size);
        assert!(!restored.pinned);
    }
    #[test]
    fn session_link_has_no_path_or_project_fields() {
        assert!(link_valid("12c22fdada89476cbfbcd306935239aa"));
        assert!(!link_valid(""));
        assert!(!link_valid("12c22fdada89476cbfbcd306935239a/"));
        assert!(!link_valid("12c22fdada89476cbfbcd306935239aa?file=abc"));
    }
}
