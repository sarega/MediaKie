use super::*;
use rfd::{MessageButtons, MessageDialog, MessageDialogResult};
use std::io::Write;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, RunEvent,
};
type ResultT<T = ()> = Result<T, Box<dyn std::error::Error>>;
type Server = Mutex<Option<Service>>;
struct Panel {
    port: u16,
    runtime: PathBuf,
    home: PathBuf,
    config_dir: PathBuf,
    cache_dir: Option<PathBuf>,
    login: PathBuf,
    key: Mutex<Option<String>>,
    restore_agent: std::sync::atomic::AtomicBool,
    keep: CheckMenuItem<tauri::Wry>,
    auto: CheckMenuItem<tauri::Wry>,
    status: MenuItem<tauri::Wry>,
    lan: CheckMenuItem<tauri::Wry>,
    copy: MenuItem<tauri::Wry>,
    stop: MenuItem<tauri::Wry>,
    restart: MenuItem<tauri::Wry>,
}
fn confirm(text: &str) -> bool {
    MessageDialog::new()
        .set_title("Kai Media Studio")
        .set_description(text)
        .set_buttons(MessageButtons::OkCancel)
        .show()
        == MessageDialogResult::Ok
}
fn report(result: ResultT) {
    if let Err(e) = result {
        MessageDialog::new()
            .set_title("Kai Media Studio")
            .set_description(e.to_string())
            .show();
    }
}
fn request(a: &AppHandle, cmd: &str) -> ResultT<serde_json::Value> {
    let state = a.state::<Server>();
    let mut guard = state.lock().unwrap();
    let service = guard.as_mut().ok_or("Start Server first")?;
    writeln!(
        service.child.stdin.as_mut().ok_or("Server unavailable")?,
        "{cmd}"
    )?;
    let value: serde_json::Value =
        serde_json::from_str(&service.replies.recv_timeout(Duration::from_secs(3))?)?;
    if let Some(error) = value["error"].as_str() {
        return Err(error.into());
    }
    Ok(value)
}
fn refresh(a: &AppHandle) -> ResultT {
    let p = a.state::<Panel>();
    let running = {
        let state = a.state::<Server>();
        let mut guard = state.lock().unwrap();
        if guard
            .as_mut()
            .is_some_and(|s| matches!(s.child.try_wait(), Ok(Some(_))))
        {
            guard.take();
        }
        guard.is_some()
    };
    let mut lan = false;
    let title = if running {
        let v = request(a, "status")?;
        lan = v["host"] != "";
        format!(
            "Running · {} recent sessions · {} renders",
            v["clients"], v["renders"]
        )
    } else {
        "Server stopped".to_string()
    };
    p.status.set_text(title)?;
    p.stop.set_enabled(running)?;
    p.restart.set_text(if running {
        "Restart Server…"
    } else {
        "Start Server"
    })?;
    p.lan.set_enabled(running)?;
    p.lan.set_checked(lan)?;
    p.copy.set_enabled(lan)?;
    p.keep.set_checked(
        p.config_dir.join("keep-server").exists() || p.home.join("keep-server").exists(),
    )?;
    p.auto.set_checked(p.login.exists())?;
    Ok(())
}
fn start(a: &AppHandle) -> ResultT {
    let p = a.state::<Panel>();
    let state = a.state::<Server>();
    let mut guard = state.lock().unwrap();
    if guard.is_none() {
        let (s, key) = launch(
            &p.runtime,
            &p.home,
            p.cache_dir.as_deref(),
            p.port,
            lock_home(&p.home)?,
        )?;
        *guard = Some(s);
        *p.key.lock().unwrap() = Some(key);
    }
    Ok(())
}
pub(super) fn show_for_menu(a: &AppHandle) -> ResultT {
    if a.try_state::<Panel>().is_some() {
        open(a)?;
    }
    Ok(())
}
fn open(a: &AppHandle) -> ResultT {
    start(a)?;
    let p = a.state::<Panel>();
    if let Some(w) = a.get_webview_window("main") {
        w.unminimize()?;
        w.show()?;
        // A menu click can raise Studio. Restore only an Agent hidden together
        // with Studio, never one the user has explicitly put away.
        if p.restore_agent
            .swap(false, std::sync::atomic::Ordering::Relaxed)
        {
            if let Some(agent) = a.get_webview_window(crate::agent_window::LABEL) {
                agent.show()?;
            }
        }
        w.set_focus()?;
    } else {
        let key = p
            .key
            .lock()
            .unwrap()
            .take()
            .ok_or("Restart Server to reopen Studio")?;
        studio(a, p.port, key, false)?;
    }
    Ok(())
}
fn safe(a: &AppHandle) -> bool {
    if a.state::<Server>().lock().unwrap().is_none() {
        return true;
    }
    let status = request(a, "status");
    let visible = a.get_webview_window("main").is_some();
    let detail = match status {
        Ok(v) if !visible && v["clients"] == 0 && v["renders"] == 0 && v["host"] == "" => {
            return true
        }
        Ok(v) => format!(
            "{} recent browser sessions, {} renders.",
            v["clients"], v["renders"]
        ),
        Err(_) => "Server status unavailable.".into(),
    };
    confirm(&format!("{detail}\nStopping the server disconnects clients and cancels renders. Save changes first. Continue?"))
}
fn hide(a: &AppHandle, close: bool) -> ResultT {
    if let Some(agent) = a.get_webview_window(crate::agent_window::LABEL) {
        if close {
            agent.destroy()?;
            a.state::<Panel>()
                .restore_agent
                .store(false, std::sync::atomic::Ordering::Relaxed);
        } else if agent.is_visible()? {
            agent.hide()?;
            a.state::<Panel>()
                .restore_agent
                .store(true, std::sync::atomic::Ordering::Relaxed);
        }
    }
    if let Some(w) = a.get_webview_window("main") {
        let state = a.state::<monitor::Surface>();
        let token = state.owner.lock().unwrap().clone();
        if !token.is_empty() {
            let _ = monitor::monitor(
                w.clone(),
                state,
                token,
                serde_json::json!({"op":if close{"close"}else{"pause"}}),
            );
        }
        if close {
            w.destroy()?;
            *a.state::<PreviewFullscreen>().0.lock().unwrap() = false;
        } else {
            let _ = w.eval("document.querySelectorAll('audio,video').forEach(m=>m.pause())");
            w.hide()?;
        }
    }
    Ok(())
}
fn login(path: &Path, enable: bool) -> ResultT {
    if !enable {
        fs::remove_file(path)?;
        return Ok(());
    }
    fs::create_dir_all(path.parent().unwrap())?;
    let exe = std::env::current_exe()?
        .to_string_lossy()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    fs::write(
        path,
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>Label</key><string>studio.mediakie.server</string>
<key>ProgramArguments</key><array><string>{exe}</string><string>--server-only</string></array>
<key>RunAtLoad</key><true/></dict></plist>"#
        ),
    )?;
    Ok(())
}
fn action(a: &AppHandle, id: &str) -> ResultT {
    let p = a.state::<Panel>();
    match id {
        "studio" => open(a)?,
        "browser" => {
            start(a)?;
            let v = request(a, "browser")?;
            Command::new("/usr/bin/open")
                .arg(format!(
                    "http://127.0.0.1:{}/browser/{}",
                    p.port,
                    v["browser"].as_str().ok_or("No browser key")?
                ))
                .spawn()?;
        }
        "keep" => {
            let flag = p.config_dir.join("keep-server");
            let legacy = p.home.join("keep-server");
            if p.keep.is_checked()? {
                fs::create_dir_all(&p.config_dir)?;
                fs::write(flag, b"1")?
            } else {
                let _ = fs::remove_file(flag);
                let _ = fs::remove_file(legacy);
            }
        }
        "login" => login(&p.login, p.auto.is_checked()?)?,
        "lan" | "copy" => {
            if id == "lan" && !p.lan.is_checked()? {
                request(a, "off")?;
                return Ok(());
            }
            if id=="lan"&&!confirm("Allow full workspace access on a trusted private network? HTTP is unencrypted. Share the code only with trusted editors. LAN access turns off when the server stops."){return Ok(())}
            let v = request(a, if id == "lan" { "on" } else { "status" })?;
            let pair_url = v["pairUrl"]
                .as_str()
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .or_else(|| {
                    v["host"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .map(|h| format!("http://{h}/"))
                });
            if let Some(url) = pair_url {
                let mut copy = Command::new("/usr/bin/pbcopy")
                    .stdin(Stdio::piped())
                    .spawn()?;
                copy.stdin.take().unwrap().write_all(url.as_bytes())?;
                copy.wait()?;
            }
            open(a)?;
            if let Some(w) = a.get_webview_window("main") {
                let _ = w.eval("window.__MEDIAKIE_OPEN_QR__=true;window.dispatchEvent(new CustomEvent('mediakie:open-qr'));");
            }
        }
        "stop" | "restart" | "quit" => {
            if !safe(a) {
                return Ok(());
            }
            if id == "quit" {
                a.exit(0);
                return Ok(());
            }
            let reopen = a
                .get_webview_window("main")
                .is_some_and(|w| w.is_visible().unwrap_or(false));
            hide(a, true)?;
            a.state::<Server>().lock().unwrap().take();
            if id == "restart" {
                start(a)?;
                if reopen {
                    open(a)?;
                }
            }
        }
        _ => {}
    }
    Ok(())
}
pub fn setup(
    a: &AppHandle,
    runtime: PathBuf,
    home: PathBuf,
    config_dir: PathBuf,
    cache_dir: Option<PathBuf>,
    key: String,
    port: u16,
    smoke: bool,
) -> ResultT {
    let item = |id: &str, title: &str| MenuItem::with_id(a, id, title, true, None::<&str>);
    let check =
        |id: &str, title: &str| CheckMenuItem::with_id(a, id, title, true, false, None::<&str>);
    let p = Panel {
        port,
        runtime,
        home,
        config_dir,
        cache_dir,
        key: Mutex::new(Some(key)),
        restore_agent: std::sync::atomic::AtomicBool::new(false),
        login: a
            .path()
            .home_dir()?
            .join("Library/LaunchAgents/studio.mediakie.server.plist"),
        keep: check("keep", "Keep Server Running After Quit")?,
        auto: check("login", "Start Server at Login")?,
        status: item("status", "Server running")?,
        lan: check("lan", "Local Network Access")?,
        copy: item("copy", "Show Mobile QR Code & URL")?,
        stop: item("stop", "Stop Server…")?,
        restart: item("restart", "Restart Server…")?,
    };
    p.status.set_enabled(false)?;
    let sep = || PredefinedMenuItem::separator(a);
    let menu = Menu::with_items(
        a,
        &[
            &p.status,
            &sep()?,
            &item("studio", "Open Studio")?,
            &item("browser", "Open in Browser")?,
            &p.lan,
            &p.copy,
            &sep()?,
            &p.auto,
            &p.keep,
            &sep()?,
            &p.restart,
            &p.stop,
            &item("quit", "Quit Everything…")?,
        ],
    )?;
    a.manage(p);
    TrayIconBuilder::new()
        .icon(a.default_window_icon().ok_or("Missing tray icon")?.clone())
        .tooltip("Kai Media Studio")
        .menu(&menu)
        .on_menu_event(|a, e| {
            if matches!(
                e.id.as_ref(),
                "studio"
                    | "browser"
                    | "lan"
                    | "copy"
                    | "login"
                    | "keep"
                    | "stop"
                    | "restart"
                    | "quit"
            ) {
                report(action(a, e.id.as_ref()));
                report(refresh(a));
            }
        })
        .build(a)?;
    refresh(a)?;
    if smoke {
        assert!(a.get_webview_window("main").is_none());
        action(a, "stop")?;
        refresh(a)?;
        assert!(std::net::TcpListener::bind(("127.0.0.1", port)).is_ok());
        action(a, "restart")?;
        refresh(a)?;
        assert!(request(a, "status")?["host"] == "");
        println!("Server-only tray start, stop and restart passed");
        let handle = a.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(500));
            handle.exit(0);
        });
        return Ok(());
    }
    if !std::env::args_os().any(|s| s == "--server-only") {
        open(a)?;
    }
    let handle = a.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(10));
        let _ = refresh(&handle);
    });
    Ok(())
}
pub fn event(a: &AppHandle, e: &RunEvent) {
    let Some(p) = a.try_state::<Panel>() else {
        return;
    };
    match e {
        RunEvent::Reopen { .. } => report(open(a)),
        RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } if label == "main" => {
            api.prevent_close();
            if p.keep.is_checked().unwrap_or(false) {
                report(hide(a, false))
            } else if safe(a) {
                a.exit(0)
            }
        }
        RunEvent::ExitRequested {
            api, code: None, ..
        } => {
            if RESTARTING.load(std::sync::atomic::Ordering::SeqCst) {
                return;
            }
            if a.state::<Server>().lock().unwrap().is_none() {
                api.prevent_exit();
            } else if p.keep.is_checked().unwrap_or(false) {
                api.prevent_exit();
                report(hide(a, false))
            } else if !safe(a) {
                api.prevent_exit();
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn login_item_is_opt_in_and_removable() {
        let file = std::env::temp_dir().join(format!("mk-login-{}.plist", std::process::id()));
        login(&file, true).unwrap();
        assert!(Command::new("plutil")
            .arg("-lint")
            .arg(&file)
            .status()
            .unwrap()
            .success());
        assert!(fs::read_to_string(&file).unwrap().contains("--server-only"));
        login(&file, false).unwrap();
        assert!(!file.exists());
    }
}
