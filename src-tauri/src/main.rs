#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{mpsc, Mutex},
    thread,
    time::Duration,
};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(target_os = "macos")]
mod monitor;
#[cfg(target_os = "macos")]
mod tray;
mod workspace;
const PORT: u16 = 48361;
fn executable(runtime: &Path, name: &str) -> PathBuf {
    runtime.join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
}

struct Service {
    child: Child,
    _lock: File,
    replies: mpsc::Receiver<String>,
}
impl Drop for Service {
    fn drop(&mut self) {
        drop(self.child.stdin.take());
        for _ in 0..100 {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(40));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn lock_home(home: &Path) -> io::Result<File> {
    fs::create_dir_all(home)?;
    let lock = File::options()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(home.join("desktop.lock"))?;
    lock.try_lock()
        .map_err(|_| io::Error::other("This Kai Media Studio workspace is already open. Close the other copy and reopen the app."))?;
    Ok(lock)
}
fn launch(runtime: &Path, home: &Path, port: u16, lock: File) -> io::Result<(Service, String)> {
    let mut command = Command::new(executable(runtime, "node"));
    command
        .arg(runtime.join("server.cjs"))
        .current_dir(home)
        .env("MEDIAKIE_DESKTOP", "1")
        .env("NODE_ENV", "production")
        .env("PORT", port.to_string())
        .env("HOST", "127.0.0.1")
        .env("FFMPEG_PATH", executable(runtime, "ffmpeg"))
        .env("FFPROBE_PATH", executable(runtime, "ffprobe"))
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let (reply, replies) = mpsc::channel();
    let mut service = Service {
        replies,
        child: command.spawn()?,
        _lock: lock,
    };
    let stdout = service.child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Some(json) = line.strip_prefix("MK_CONTROL ") {
                let _ = reply.send(json.to_string());
            }
            if let Some(key) = line.strip_prefix("MK_READY ") {
                if key.len() == 64 && key.bytes().all(|c| c.is_ascii_hexdigit()) {
                    let _ = tx.send(key.to_string());
                }
            }
        }
    });
    let key = rx.recv_timeout(Duration::from_secs(25)).map_err(|_| {
        io::Error::other(
            "Local media service failed to start. Check the runtime and loopback port.",
        )
    })?;
    Ok((service, key))
}

#[derive(Default)]
struct PreviewFullscreen(Mutex<bool>);

#[tauri::command]
fn preview_fullscreen(
    window: tauri::WebviewWindow,
    state: tauri::State<PreviewFullscreen>,
    enabled: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Invalid preview window".into());
    }
    let mut owned = state
        .0
        .lock()
        .map_err(|_| "Preview fullscreen unavailable")?;
    if enabled {
        if !*owned && !window.is_fullscreen().map_err(|error| error.to_string())? {
            window
                .set_simple_fullscreen(true)
                .map_err(|error| error.to_string())?;
            *owned = true;
        }
    } else if *owned {
        window
            .set_simple_fullscreen(false)
            .map_err(|error| error.to_string())?;
        *owned = false;
    }
    Ok(())
}

fn studio(
    app: &tauri::AppHandle,
    port: u16,
    key: String,
    smoke: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let url = tauri::Url::parse(&format!("http://127.0.0.1:{port}/launch/{key}"))?;
    let origin = url.origin();
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url));
    let window = if smoke {
        window.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
    } else {
        window
    };
    window
        .title("Kai Media Studio")
        .inner_size(1440., 900.)
        .min_inner_size(960., 640.)
        .disable_drag_drop_handler()
        .initialization_script("Object.defineProperty(window,'__MEDIAKIE_DESKTOP__',{value:true});")
        .initialization_script(if cfg!(target_os = "macos") {
            "Object.defineProperty(window,'__MK_AV__',{value:true});"
        } else {
            ""
        })
        .initialization_script(if smoke { include_str!("smoke.js") } else { "" })
        .on_document_title_changed(move |window, title| {
            if smoke {
                if let Some(line) = title.strip_prefix("MK_TEST ") {
                    println!("{line}");
                    if line.starts_with("DONE ") {
                        window.app_handle().exit(0);
                    }
                    if line.starts_with("FAIL ") {
                        window.app_handle().exit(1);
                    }
                }
            }
        })
        .on_navigation(move |u| u.origin() == origin)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    Ok(())
}
fn main() {
    let smoke = std::env::args_os().any(|arg| arg == "--smoke-test");
    let endurance = smoke && std::env::args_os().any(|arg| arg == "--endurance");
    let smoke_home = if smoke {
        std::env::args_os()
            .position(|arg| arg == "--smoke-home")
            .and_then(|index| std::env::args_os().nth(index + 1))
            .map(|arg| {
                let path = fs::canonicalize(arg).expect("Smoke workspace must already exist");
                let root = fs::canonicalize(std::env::temp_dir()).expect("Missing temp directory");
                assert!(
                    path.parent() == Some(root.as_path())
                        && path.file_name().is_some_and(|name| name.to_string_lossy().starts_with("mk-ui-")),
                    "Smoke workspace must be a dedicated mk-ui-* directory in the system temp folder"
                );
                path
            })
    } else {
        None
    };
    let preserve_smoke = smoke_home.is_some();
    let smoke_first_run = smoke && std::env::args_os().any(|arg| arg == "--smoke-first-run");
    assert!(
        !smoke_first_run || preserve_smoke,
        "First-run smoke requires a dedicated --smoke-home"
    );
    let sandbox = smoke_home
        .unwrap_or_else(|| std::env::temp_dir().join(format!("mk-smoke-{}", std::process::id())));
    let workspace = sandbox.clone();
    let smoke_port = if smoke {
        std::env::args_os()
            .position(|arg| arg == "--smoke-port")
            .and_then(|index| std::env::args_os().nth(index + 1))
            .map(|arg| {
                arg.to_string_lossy()
                    .parse::<u16>()
                    .ok()
                    .filter(|port| *port >= 1024)
                    .expect("Invalid smoke port")
            })
    } else {
        None
    };
    let mut context = tauri::generate_context!();
    let port = if smoke {
        std::net::TcpListener::bind(("127.0.0.1", smoke_port.unwrap_or(0)))
            .unwrap()
            .local_addr()
            .unwrap()
            .port()
    } else {
        PORT
    };
    if smoke {
        context.config_mut().build.frontend_dist = Some(tauri::utils::config::FrontendDist::Url(
            format!("http://127.0.0.1:{port}").parse().unwrap(),
        ));
    }
    let builder = tauri::Builder::default().manage(PreviewFullscreen::default());
    #[cfg(target_os = "macos")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        monitor::monitor,
        preview_fullscreen
    ]);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.invoke_handler(tauri::generate_handler![preview_fullscreen]);
    let app = builder
        .setup(move |app| {
            let bundled = app
                .path()
                .resource_dir()
                .or_else(|err| {
                    #[cfg(target_os = "macos")]
                    if let Some(contents) = std::env::current_exe()
                        .ok()
                        .and_then(|exe| exe.canonicalize().ok())
                        .and_then(|exe| exe.parent()?.parent().map(Path::to_owned))
                    {
                        return Ok(contents.join("Resources"));
                    }
                    Err(err)
                })?
                .join("runtime");
            let runtime = if cfg!(debug_assertions) && !bundled.join("server.cjs").is_file() {
                PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("runtime")
            } else {
                bundled
            };
            let home = if smoke {
                fs::create_dir_all(&workspace)?;
                let handle = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(if endurance { 2100 } else { 300 }));
                    handle.exit(2);
                });
                workspace
            } else {
                app.path().app_data_dir()?
            };
            let lock = lock_home(&home).unwrap_or_else(|err| {
                if !smoke {
                    workspace::report(&err);
                }
                std::process::exit(1)
            });
            if let Some(index) = std::env::args_os().position(|arg| arg == "--import-data") {
                let result = std::env::args_os()
                    .nth(index + 1)
                    .ok_or_else(|| io::Error::other("Missing import path"))
                    .and_then(|source| workspace::copy(&home, &runtime, Path::new(&source)));
                if let Err(error) = &result {
                    eprintln!("Import stopped {error}");
                }
                drop(lock);
                if smoke && !preserve_smoke {
                    let _ = fs::remove_dir_all(&home);
                }
                std::process::exit(if result.is_ok() { 0 } else { 1 });
            }
            if !smoke || smoke_first_run {
                match workspace::first_run(&home, &runtime) {
                    Ok(true) => {}
                    Ok(false) => std::process::exit(0),
                    Err(error) => {
                        workspace::report(&error);
                        std::process::exit(1);
                    }
                }
            }
            let (service, key) = launch(&runtime, &home, port, lock).inspect_err(|error| {
                if !smoke {
                    workspace::report(error);
                }
            })?;
            #[cfg(target_os = "macos")]
            app.manage(monitor::Surface {
                smoke,
                data: home.canonicalize()?.join("data"),
                owner: Mutex::new(String::new()),
            });
            app.manage(Mutex::new(Some(service)));
            #[cfg(target_os = "macos")]
            if !smoke || std::env::args_os().any(|s| s == "--server-only") {
                return tray::setup(app.handle(), runtime, home, key, port, smoke);
            }
            studio(app.handle(), port, key, smoke)?;
            Ok(())
        })
        .build(context)
        .expect("Kai Media Studio startup failed");
    app.run(move |handle, event| {
        #[cfg(target_os = "macos")]
        if !smoke {
            tray::event(handle, &event);
        }
        if matches!(event, tauri::RunEvent::Exit) {
            if let Some(state) = handle.try_state::<Mutex<Option<Service>>>() {
                state.lock().unwrap().take();
                if smoke && !preserve_smoke {
                    let _ = fs::remove_dir_all(&sandbox);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };
    #[test]
    fn isolated_runtime() {
        let dir = std::env::temp_dir().join(format!("mediakie-host-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let runtime = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("runtime");
        let port = TcpListener::bind(("127.0.0.1", 0))
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let lock = lock_home(&dir).unwrap();
        assert!(workspace::prepare(&dir, &runtime, || workspace::Choice::Empty).unwrap());
        let (mut service, key) = launch(&runtime, &dir, port, lock).unwrap();
        assert!(lock_home(&dir).is_err());
        let request = |path: &str, cookie: &str| {
            let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            write!(stream,"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nCookie: {cookie}\r\nConnection: close\r\n\r\n").unwrap();
            let mut buffer = String::new();
            stream.read_to_string(&mut buffer).unwrap();
            buffer
        };
        assert!(request("/api/projects", "").starts_with("HTTP/1.1 403"));
        let start = request(&format!("/launch/{key}"), "");
        let cookie = start
            .lines()
            .find_map(|s| s.strip_prefix("Set-Cookie: "))
            .unwrap()
            .split(';')
            .next()
            .unwrap();
        assert!(request("/api/projects", cookie).contains("Default Project"));
        assert!(
            request("/", cookie).contains("<!doctype html>")
                || request("/", cookie).contains("<!DOCTYPE html>")
        );
        assert!(request(&format!("/launch/{key}"), "").starts_with("HTTP/1.1 403"));
        writeln!(service.child.stdin.as_mut().unwrap(), "browser").unwrap();
        let reply: serde_json::Value = serde_json::from_str(
            &service
                .replies
                .recv_timeout(Duration::from_secs(3))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(reply["host"], "");
        let url = format!("/browser/{}", reply["browser"].as_str().unwrap());
        let page = request(&url, "");
        assert!(page.starts_with("HTTP/1.1 303"));
        assert!(request(&url, "").starts_with("HTTP/1.1 403"));
        let browser = page
            .lines()
            .find_map(|s| s.strip_prefix("Set-Cookie: "))
            .unwrap()
            .split(';')
            .next()
            .unwrap();
        assert!(request("/api/projects", browser).contains("Default Project"));
        writeln!(service.child.stdin.as_mut().unwrap(), "status").unwrap();
        let status: serde_json::Value = serde_json::from_str(
            &service
                .replies
                .recv_timeout(Duration::from_secs(3))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(status["clients"], 1);
        assert_eq!(status["renders"], 0);
        drop(service);
        assert!(TcpListener::bind(("127.0.0.1", port)).is_ok());
        assert!(dir.join("data/projects/default/project.json").is_file());
        let dest = dir.join("Desktop copy");
        let source = dir.join("data");
        let lock = lock_home(&dest).unwrap();
        assert!(!workspace::prepare(&dest, &runtime, || workspace::Choice::Quit).unwrap());
        assert!(
            workspace::prepare(&dest, &runtime, || workspace::Choice::Copy(dir.clone())).is_err()
        );
        assert!(!dest.join("data").exists());
        assert!(
            workspace::prepare(&dest, &runtime, || workspace::Choice::Copy(source.clone()))
                .unwrap()
        );
        assert!(workspace::prepare(&dest, &runtime, || panic!("asked again on relaunch")).unwrap());
        assert!(workspace::copy(&dest, &runtime, &source).is_err());
        let copy_file = dest.join("data/projects/default/project.json");
        let original = fs::read(source.join("projects/default/project.json")).unwrap();
        assert_eq!(fs::read(&copy_file).unwrap(), original);
        let (reopened, _) = launch(&runtime, &dest, port, lock).unwrap();
        drop(reopened);
        fs::write(copy_file, b"independent").unwrap();
        assert_eq!(
            fs::read(source.join("projects/default/project.json")).unwrap(),
            original
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
