#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(target_os = "macos")]
mod monitor;
#[cfg(target_os = "macos")]
mod workshop_voice;
mod storage;
mod agent_window;
mod studio_menu;
#[cfg(target_os = "macos")]
mod tray;
mod window_prefs;
mod workspace;
const PORT: u16 = 48361;

// A separately identified preview can run beside the editor. Reuse the
// compiled loopback URL for both the WebView origin and the local server.
fn studio_port(dist: Option<&tauri::utils::config::FrontendDist>) -> u16 {
    match dist {
        Some(tauri::utils::config::FrontendDist::Url(url))
            if url.scheme() == "http" && url.host_str() == Some("127.0.0.1") =>
        {
            url.port().filter(|port| *port >= 1024).unwrap_or(PORT)
        }
        _ => PORT,
    }
}
pub(crate) static RESTARTING: AtomicBool = AtomicBool::new(false);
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
fn launch(
    runtime: &Path,
    home: &Path,
    cache_dir: Option<&Path>,
    port: u16,
    lock: File,
) -> io::Result<(Service, String)> {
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
    if let Some(cache) = cache_dir {
        fs::create_dir_all(cache)?;
        command.env("MEDIAKIE_CACHE_DIR", cache);
    } else {
        command.env_remove("MEDIAKIE_CACHE_DIR");
    }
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

struct AppStorageState {
    config_dir: PathBuf,
    active_workspace: PathBuf,
    active_cache: Option<PathBuf>,
    default_new_workspace: PathBuf,
}

#[tauri::command]
fn get_interface_language(prefs: tauri::State<window_prefs::WindowPrefs>) -> Option<String> {
    prefs.language()
}

#[tauri::command]
fn save_interface_language(
    prefs: tauri::State<window_prefs::WindowPrefs>,
    language: String,
) -> Result<(), String> {
    prefs
        .save_language(&language)
        .map_err(|err| err.to_string())
}

fn expand_tilde(app: &tauri::AppHandle, raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed == "~" {
        if let Ok(home) = app.path().home_dir() {
            return home;
        }
    } else if let Some(rest) = trimmed.strip_prefix("~/") {
        if let Ok(home) = app.path().home_dir() {
            return home.join(rest);
        }
    }
    PathBuf::from(trimmed)
}

fn default_new_workspace_dir(app: &tauri::AppHandle, config_dir: &Path) -> PathBuf {
    // A separately named preview build should suggest its own project folder.
    // Existing installations still use their saved path in resolve_startup_paths.
    let name = app.config().product_name.as_deref().unwrap_or("Kai Media Studio");
    if let Ok(home) = app.path().home_dir() {
        let movies = home.join("Movies");
        if movies.is_dir() {
            return movies.join(name);
        }
        let documents = home.join("Documents");
        if documents.is_dir() {
            return documents.join(name);
        }
        return home.join(name);
    }
    config_dir.to_path_buf()
}

#[tauri::command]
fn get_storage_config(state: tauri::State<AppStorageState>) -> Result<serde_json::Value, String> {
    let saved = storage::load(&state.config_dir);
    let active_ws = state.active_workspace.to_string_lossy().into_owned();
    let active_cache = state
        .active_cache
        .as_ref()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    let saved_ws = saved.workspace_dir.unwrap_or_else(|| active_ws.clone());
    let saved_cache = saved.cache_dir.unwrap_or_default();
    let restart_pending = saved_ws != active_ws || saved_cache != active_cache;
    Ok(serde_json::json!({
        "configDir": state.config_dir.to_string_lossy(),
        "activeWorkspaceDir": active_ws,
        "activeCacheDir": active_cache,
        "savedWorkspaceDir": saved_ws,
        "savedCacheDir": saved_cache,
        "defaultNewWorkspaceDir": state.default_new_workspace.to_string_lossy(),
        "isUsingApplicationSupport": state.active_workspace == state.config_dir,
        "restartPending": restart_pending,
    }))
}

#[tauri::command]
async fn pick_folder(
    app: tauri::AppHandle,
    title: Option<String>,
    default_path: Option<String>,
) -> Result<Option<String>, String> {
    let resolved_default = default_path
        .as_deref()
        .map(|raw| expand_tilde(&app, raw))
        .filter(|p| p.is_dir());
    let (tx, rx) = mpsc::channel();
    let dialog_title = title.unwrap_or_else(|| "Choose Folder".into());
    app.run_on_main_thread(move || {
        let mut dialog = rfd::FileDialog::new().set_title(&dialog_title);
        if let Some(dir) = resolved_default {
            dialog = dialog.set_directory(dir);
        }
        let picked = dialog
            .pick_folder()
            .map(|p| p.to_string_lossy().into_owned());
        let _ = tx.send(picked);
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())
}

// Bind a one-shot Media Pool operation to a directory chosen by the user.
// The HTTP renderer never supplies a filesystem path to the media service.
#[tauri::command]
async fn choose_pool_folder(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppStorageState>,
    ticket: String,
    purpose: String,
    title: String,
) -> Result<bool, String> {
    if window.label() != "main"
        || !matches!(purpose.as_str(), "export" | "link" | "relink")
        || ticket.len() != 32
        || !ticket.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err("Invalid Media Pool request".into());
    }
    let dir = state.active_workspace.join(".pool-grants");
    let Some(path) = pick_folder(app, Some(title), None).await? else {
        return Ok(false);
    };
    write_pool_grant(dir, ticket, serde_json::json!({ "purpose": purpose, "path": path }))
}

fn write_pool_grant(dir: PathBuf, ticket: String, receipt: serde_json::Value) -> Result<bool, String> {
    use std::io::Write;
    let save = || -> io::Result<()> {
        fs::create_dir_all(&dir)?;
        let mut options = File::options();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        options.open(dir.join(ticket))?.write_all(receipt.to_string().as_bytes())
    };
    save().map_err(|_| "Unable to confirm the selected folder".to_string())?;
    Ok(true)
}

#[cfg(target_os = "macos")]
#[tauri::command]
async fn pool_import_from_finder(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppStorageState>,
    ticket: String,
    labels: [String; 7],
) -> Result<bool, String> {
    use std::ffi::{c_char, CStr, CString};
    extern "C" {
        fn mk_pool_import(labels: *const c_char) -> *mut c_char;
        fn mk_pool_import_free(paths: *mut c_char);
    }
    if window.label() != "main"
        || ticket.len() != 32
        || !ticket.bytes().all(|b| b.is_ascii_hexdigit())
        || labels.iter().any(|s| s.len() > 4096)
    {
        return Err("Invalid Media Pool request".into());
    }
    let dir = state.active_workspace.join(".pool-grants");
    let labels = CString::new(serde_json::json!(labels).to_string()).map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel();
    app.run_on_main_thread(move || {
        // SAFETY: the native modal reads the labels synchronously on AppKit's main
        // thread. It returns a fresh C string or NULL. Free it after parsing.
        let paths = unsafe {
            let raw = mk_pool_import(labels.as_ptr());
            if raw.is_null() {
                None
            } else {
                let value = serde_json::from_slice::<Vec<String>>(CStr::from_ptr(raw).to_bytes());
                mk_pool_import_free(raw);
                Some(value)
            }
        };
        let _ = tx.send(paths);
    })
    .map_err(|e| e.to_string())?;
    let Some(paths) = rx.recv().map_err(|e| e.to_string())? else {
        return Ok(false);
    };
    let paths = paths.map_err(|_| "Invalid Media Pool request")?;
    if paths.is_empty() || paths.len() > 100_000 {
        return Err("Invalid Media Pool request".into());
    }
    write_pool_grant(dir, ticket, serde_json::json!({"purpose":"import", "paths":paths}))
}

#[tauri::command]
fn inspect_workspace_folder(
    app: tauri::AppHandle,
    path: String,
) -> Result<storage::FolderInspection, String> {
    let expanded = expand_tilde(&app, &path);
    Ok(storage::inspect_folder(&expanded))
}

#[tauri::command]
fn open_folder(
    app: tauri::AppHandle,
    state: tauri::State<AppStorageState>,
    path: String,
) -> Result<(), String> {
    let target = expand_tilde(&app, &path);
    if !target.exists()
        && (target == state.active_workspace
            || state.active_cache.as_ref().is_some_and(|c| c == &target))
    {
        fs::create_dir_all(&target).map_err(|e| e.to_string())?;
    }
    if !target.is_dir() {
        return Err(format!("Folder does not exist: {}", target.display()));
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("/usr/bin/open")
            .arg(&target)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(&target)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn save_storage_config(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppStorageState>,
    workspace_dir: String,
    cache_dir: Option<String>,
    copy_existing: bool,
) -> Result<serde_json::Value, String> {
    let raw_ws = workspace_dir.trim();
    if raw_ws.is_empty() {
        return Err("Workspace folder path is required.".into());
    }
    let expanded_ws = expand_tilde(&app, raw_ws);
    if !expanded_ws.is_absolute() {
        return Err("Workspace folder must be an absolute path.".into());
    }
    let (target_ws, adjusted_from_data) = storage::normalize_workspace_dir(&expanded_ws);

    let target_cache = cache_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|raw| expand_tilde(&app, raw));
    if let Some(ref c) = target_cache {
        if !c.is_absolute() {
            return Err("Cache folder must be an absolute path.".into());
        }
    }

    let config_dir = state.config_dir.clone();
    let active_workspace = state.active_workspace.clone();
    let active_cache = state.active_cache.clone();

    tauri::async_runtime::spawn_blocking(move || {
        fs::create_dir_all(&target_ws)
            .map_err(|e| format!("Cannot access workspace folder {}: {e}", target_ws.display()))?;
        if let Some(ref c) = target_cache {
            fs::create_dir_all(c)
                .map_err(|e| format!("Cannot access cache folder {}: {e}", c.display()))?;
        }
        let copy_summary = if target_ws != active_workspace {
            storage::copy_workspace_data(&active_workspace, &target_ws, copy_existing)
                .map_err(|e| format!("Failed to copy workspace data: {e}"))?
        } else {
            storage::CopySummary::default()
        };

        let next_cfg = storage::StorageConfig {
            workspace_dir: Some(target_ws.to_string_lossy().into_owned()),
            cache_dir: target_cache
                .as_ref()
                .map(|c| c.to_string_lossy().into_owned()),
            configured: true,
        };
        storage::save(&config_dir, &next_cfg)
            .map_err(|e| format!("Failed to save storage configuration: {e}"))?;

        let restart_required = target_ws != active_workspace || target_cache != active_cache;
        Ok(serde_json::json!({
            "ok": true,
            "workspaceDir": target_ws.to_string_lossy(),
            "cacheDir": target_cache.as_ref().map(|c| c.to_string_lossy().into_owned()).unwrap_or_default(),
            "adjustedFromDataDir": adjusted_from_data,
            "copiedProjects": copy_summary.copied_projects,
            "copiedSettings": copy_summary.copied_settings,
            "filesCopied": copy_summary.files_copied,
            "bytesCopied": copy_summary.bytes_copied,
            "restartRequired": restart_required,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) -> Result<(), String> {
    window_prefs::flush(&app);
    RESTARTING.store(true, Ordering::SeqCst);
    if let Some(state) = app.try_state::<Mutex<Option<Service>>>() {
        if let Ok(mut guard) = state.lock() {
            guard.take();
        }
    }
    app.restart();
}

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

// WKWebView consults this callback for child frames too. HyperFrames plays
// the bundled composition in a sandboxed srcdoc with its own opaque origin.
// Allow only that literal internal document alongside the studio origin.
fn studio_navigation(launch: &tauri::Url) -> impl Fn(&tauri::Url) -> bool + Send + Sync + 'static {
    let origin = launch.origin();
    move |target| target.origin() == origin || target.as_str() == "about:srcdoc"
}

fn studio(
    app: &tauri::AppHandle,
    port: u16,
    key: String,
    smoke: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let url = tauri::Url::parse(&format!("http://127.0.0.1:{port}/launch/{key}"))?;
    let navigation = studio_navigation(&url);
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url));
    #[cfg(not(target_os = "macos"))]
    let window = match app.try_state::<studio_menu::StudioMenu>() {
        Some(menu) => window.menu(menu.bar.clone()),
        None => window,
    };
    let window = if smoke {
        window.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
    } else {
        window
    };
    let size = app.state::<window_prefs::WindowPrefs>().initial(app);
    let main = window
        .title(app.config().product_name.as_deref().unwrap_or("Kai Media Studio"))
        .inner_size(size.width, size.height)
        .maximized(size.maximized)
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
        .on_navigation(navigation)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    if smoke && std::env::args_os().any(|v| v == "--smoke-window") {
        let actual = main.inner_size()?.to_logical::<f64>(main.scale_factor()?);
        println!("WINDOW {} {}", actual.width, actual.height);
        if std::env::args_os().any(|v| v == "--smoke-resize") {
            main.set_size(tauri::LogicalSize::new(1076., 681.))?;
        }
    }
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
    // The package check can exercise the actual compiled origin with throwaway
    // data. Other smoke tests continue to use an isolated, ephemeral origin.
    let check_origin = smoke && std::env::args_os().any(|arg| arg == "--smoke-app-origin");
    let port = if smoke && !check_origin {
        std::net::TcpListener::bind(("127.0.0.1", smoke_port.unwrap_or(0)))
            .unwrap()
            .local_addr()
            .unwrap()
            .port()
    } else {
        studio_port(context.config().build.frontend_dist.as_ref())
    };
    if check_origin {
        println!("STUDIO PORT {port}");
    } else if smoke {
        context.config_mut().build.frontend_dist = Some(tauri::utils::config::FrontendDist::Url(
            format!("http://127.0.0.1:{port}").parse().unwrap(),
        ));
    }
    let builder = tauri::Builder::default().manage(PreviewFullscreen::default());
    #[cfg(target_os = "macos")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        monitor::monitor,
        pool_import_from_finder,
        workshop_voice::workshop_voice,
        agent_window::open_agent_window,
        agent_window::agent_window_control,
        preview_fullscreen,
        studio_menu::sync_studio_menu,
        get_interface_language,
        save_interface_language,
        get_storage_config,
        pick_folder,
        choose_pool_folder,
        inspect_workspace_folder,
        open_folder,
        save_storage_config,
        restart_app
    ]);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        agent_window::open_agent_window,
        agent_window::agent_window_control,
        preview_fullscreen,
        studio_menu::sync_studio_menu,
        get_interface_language,
        save_interface_language,
        get_storage_config,
        pick_folder,
        choose_pool_folder,
        inspect_workspace_folder,
        open_folder,
        save_storage_config,
        restart_app
    ]);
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
            let config_dir = app.path().app_data_dir()?;
            let default_new_workspace = default_new_workspace_dir(app.handle(), &config_dir);
            let is_cli_import = std::env::args_os().any(|arg| arg == "--import-data");
            let (mut home, mut cache_dir) = if smoke {
                fs::create_dir_all(&workspace)?;
                let handle = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(if endurance { 2100 } else { 300 }));
                    handle.exit(2);
                });
                (workspace, None)
            } else {
                let resolved = storage::resolve_startup_paths(&config_dir, &default_new_workspace);
                if resolved.needs_first_run && !is_cli_import {
                    let Some(chosen) = workspace::choose_initial_workspace(&default_new_workspace)
                    else {
                        std::process::exit(0);
                    };
                    let _ = storage::save(
                        &config_dir,
                        &storage::StorageConfig {
                            workspace_dir: Some(chosen.to_string_lossy().into_owned()),
                            cache_dir: None,
                            configured: true,
                        },
                    );
                    (chosen, None)
                } else {
                    (resolved.workspace_dir, resolved.cache_dir)
                }
            };
            // If a custom folder (e.g. external drive) is disconnected, let the user pick another folder instead of failing cryptically.
            if !smoke && !is_cli_import && fs::create_dir_all(&home).is_err() {
                let retry_pick = rfd::MessageDialog::new()
                    .set_level(rfd::MessageLevel::Warning)
                    .set_title("Workspace Folder Unavailable")
                    .set_description(format!(
                        "Could not open workspace folder:\n{}\n\nIf it is on an external drive, reconnect the drive and relaunch, or choose OK to pick another folder.",
                        home.display()
                    ))
                    .set_buttons(rfd::MessageButtons::OkCancel)
                    .show()
                    == rfd::MessageDialogResult::Ok;
                if retry_pick {
                    if let Some(picked) = rfd::FileDialog::new()
                        .set_title("Choose Kai Media Studio Workspace Folder")
                        .pick_folder()
                    {
                        let (normalized, _) = storage::normalize_workspace_dir(&picked);
                        home = normalized;
                        let _ = storage::save(
                            &config_dir,
                            &storage::StorageConfig {
                                workspace_dir: Some(home.to_string_lossy().into_owned()),
                                cache_dir: cache_dir
                                    .as_ref()
                                    .map(|c| c.to_string_lossy().into_owned()),
                                configured: true,
                            },
                        );
                    } else {
                        std::process::exit(0);
                    }
                } else {
                    std::process::exit(0);
                }
            }
            if let Some(ref c) = cache_dir {
                if fs::create_dir_all(c).is_err() {
                    cache_dir = None;
                }
            }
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
            if smoke_first_run {
                match workspace::first_run(&home, &runtime) {
                    Ok(true) => {}
                    Ok(false) => std::process::exit(0),
                    Err(error) => {
                        workspace::report(&error);
                        std::process::exit(1);
                    }
                }
            }
            let (service, key) =
                launch(&runtime, &home, cache_dir.as_deref(), port, lock).inspect_err(|error| {
                    if !smoke {
                        workspace::report(error);
                    }
                })?;
            let canon_home = home.canonicalize()?;
            let canon_data = canon_home.join("data");
            let canon_cache = cache_dir
                .as_ref()
                .and_then(|c| c.canonicalize().ok());
            #[cfg(target_os = "macos")]
            app.manage(monitor::Surface {
                smoke,
                audio_cache: canon_cache
                    .as_ref()
                    .map(|c| c.join("desktop-audio"))
                    .unwrap_or_else(|| canon_data.join("desktop-audio")),
                render_scratch: canon_cache
                    .as_ref()
                    .map(|c| c.join(".render-scratch"))
                    .unwrap_or_else(|| canon_home.join(".render-scratch")),
                data: canon_data,
                owner: Mutex::new(String::new()),
            });
            // Tests use the dedicated temporary home, including when running an installed bundle.
            app.manage(window_prefs::WindowPrefs::load(if smoke { &home } else { &config_dir }));
            app.manage(AppStorageState {
                config_dir: config_dir.clone(),
                active_workspace: home.clone(),
                active_cache: cache_dir.clone(),
                default_new_workspace,
            });
            app.manage(Mutex::new(Some(service)));
            if let Err(error) = studio_menu::install(app.handle()) {
                // A platform menu error must leave the in-window controls usable.
                eprintln!("Studio menu unavailable: {error}");
            }
            #[cfg(target_os = "macos")]
            if !smoke || std::env::args_os().any(|s| s == "--server-only") {
                return tray::setup(
                    app.handle(),
                    runtime,
                    home,
                    config_dir,
                    cache_dir,
                    key,
                    port,
                    smoke,
                );
            }
            studio(app.handle(), port, key, smoke)?;
            Ok(())
        })
        .build(context)
        .expect("Kai Media Studio startup failed");
    app.run(move |handle, event| {
        window_prefs::event(handle, &event);
        if let tauri::RunEvent::WindowEvent { label, event, .. } = &event {
            match event {
                tauri::WindowEvent::CloseRequested { .. } if label == agent_window::LABEL => {
                    agent_window::remember(handle);
                }
                tauri::WindowEvent::Destroyed if label == "main" => {
                    if let Some(agent) = handle.get_webview_window(agent_window::LABEL) {
                        let _ = agent.destroy();
                    }
                }
                _ => {}
            }
        }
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
    fn studio_keeps_a_preview_origin_on_its_own_port() {
        use tauri::utils::config::FrontendDist;
        let from = |url| FrontendDist::Url(tauri::Url::parse(url).unwrap());
        assert_eq!(studio_port(None), 48361);
        assert_eq!(studio_port(Some(&from("http://127.0.0.1:48361"))), 48361);
        assert_eq!(studio_port(Some(&from("http://127.0.0.1:48437"))), 48437);
        assert_eq!(studio_port(Some(&from("http://127.0.0.1:81"))), 48361);
        assert_eq!(studio_port(Some(&from("http://example.org:48437"))), 48361);
    }
    #[test]
    fn studio_allows_its_own_pages_and_the_inline_motion_document() {
        let allowed =
            studio_navigation(&tauri::Url::parse("http://127.0.0.1:48361/launch/test").unwrap());
        for page in ["http://127.0.0.1:48361/#workspace=Studio", "about:srcdoc"] {
            assert!(allowed(&tauri::Url::parse(page).unwrap()), "{page}");
        }
        for page in [
            "about:blank",
            "about:srcdoc?external",
            "about:srcdoc#other",
            "https://example.org/",
            "http://127.0.0.1:48362/",
            "file:///tmp/example.html",
            "data:text/plain,example",
        ] {
            assert!(!allowed(&tauri::Url::parse(page).unwrap()), "{page}");
        }
    }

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
        let (mut service, key) = launch(&runtime, &dir, None, port, lock).unwrap();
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
        let (reopened, _) = launch(&runtime, &dest, None, port, lock).unwrap();
        drop(reopened);
        fs::write(copy_file, b"independent").unwrap();
        assert_eq!(
            fs::read(source.join("projects/default/project.json")).unwrap(),
            original
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
