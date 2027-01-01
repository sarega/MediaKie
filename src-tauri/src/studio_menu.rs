// Keep the platform's own editing, window and application items. All custom
// commands use the same fixed IDs as the main workspace, never a DOM selector.
use std::{collections::HashMap, sync::Mutex};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu, HELP_SUBMENU_ID, WINDOW_SUBMENU_ID},
    AppHandle, Manager, WebviewWindow, Wry,
};

type Layout = HashMap<String, Vec<(String, String)>>;
const LAYOUT: &str = include_str!("../../src/ui/studioMenu.json");
const PREFIX: &str = "studio.";
pub struct StudioMenu {
    #[cfg(not(target_os = "macos"))]
    pub bar: Menu<Wry>,
    items: HashMap<String, MenuItem<Wry>>,
    groups: HashMap<String, Submenu<Wry>>,
    pending: Mutex<Option<String>>,
}

fn submenu(menu: &Menu<Wry>, name: &str) -> tauri::Result<Submenu<Wry>> {
    for item in menu.items()? {
        if let Some(sub) = item.as_submenu() {
            if sub.text()? == name || sub.id().as_ref() == name {
                return Ok(sub.clone());
            }
        }
    }
    Err(std::io::Error::other(format!("Missing native submenu {name}")).into())
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    // On macOS the default menu is already registered with NSApp, including
    // its special Help search field, Services and responder-chain Edit menu.
    #[cfg(target_os = "macos")]
    let bar = app
        .menu()
        .ok_or_else(|| std::io::Error::other("Missing application menu"))?;
    #[cfg(not(target_os = "macos"))]
    let bar = Menu::default(app)?;
    let layout: Layout = serde_json::from_str(LAYOUT)?;
    let mut items = HashMap::new();
    let mut groups = HashMap::new();
    let file = submenu(&bar, "File")?;
    let help = submenu(&bar, HELP_SUBMENU_ID)?;
    let before_window = || -> tauri::Result<usize> {
        let list = bar.items()?;
        Ok(list
            .iter()
            .position(|s| s.id().as_ref() == WINDOW_SUBMENU_ID)
            .unwrap_or(list.len()))
    };
    #[cfg(target_os = "macos")]
    let view = submenu(&bar, "View")?;
    #[cfg(not(target_os = "macos"))]
    let view = {
        let sub = Submenu::new(app, "View", true)?;
        bar.insert(&sub, before_window()?)?;
        sub
    };
    let mut insert = |group: &str, parent: &Submenu<Wry>, position: usize| -> tauri::Result<()> {
        let mut index = position;
        for (id, title) in &layout[group] {
            if id.is_empty() {
                parent.insert(&PredefinedMenuItem::separator(app)?, index)?;
            } else {
                // Both combinations are reserved by the workspace shortcut editor.
                let shortcut = match id.as_str() {
                    "settings" => Some("CmdOrCtrl+,"),
                    "newProject" => Some("CmdOrCtrl+N"),
                    _ => None,
                };
                let item = MenuItem::with_id(app, format!("{PREFIX}{id}"), title, false, shortcut)?;
                parent.insert(&item, index)?;
                items.insert(id.clone(), item);
            }
            index += 1;
        }
        if index < parent.items()?.len() {
            parent.insert(&PredefinedMenuItem::separator(app)?, index)?;
        }
        Ok(())
    };
    #[cfg(target_os = "macos")]
    {
        let application = bar
            .items()?
            .first()
            .and_then(|s| s.as_submenu())
            .cloned()
            .ok_or_else(|| std::io::Error::other("Missing application submenu"))?;
        insert("Application", &application, 2)?;
    }
    #[cfg(not(target_os = "macos"))]
    insert("Application", &file, 0)?;
    insert("File", &file, 0)?;
    insert("View", &view, 0)?;
    for name in ["Create", "Workspace", "Actions"] {
        let group = Submenu::new(app, name, true)?;
        insert(name, &group, 0)?;
        bar.insert(&group, before_window()?)?;
        groups.insert(name.to_owned(), group);
    }
    insert("Help", &help, 0)?;
    // Keep these assigned as the native Window and Help submenus.
    for (name, sub) in [
        ("File", file),
        ("View", view),
        ("Help", help),
        ("Edit", submenu(&bar, "Edit")?),
        ("Window", submenu(&bar, WINDOW_SUBMENU_ID)?),
    ] {
        groups.insert(name.to_owned(), sub);
    }
    app.manage(StudioMenu {
        #[cfg(not(target_os = "macos"))]
        bar,
        items,
        groups,
        pending: Mutex::new(None),
    });
    app.on_menu_event(|app, event| {
        let Some(id) = event.id.as_ref().strip_prefix(PREFIX) else {
            return;
        };
        let menu = app.state::<StudioMenu>();
        if !menu
            .items
            .get(id)
            .is_some_and(|item| item.is_enabled().unwrap_or(false))
        {
            return;
        }
        // A hidden Studio may have to be brought back from the server tray.
        // Keep the command until the main document is ready to consume it.
        if let Ok(mut pending) = menu.pending.lock() {
            *pending = Some(id.to_string());
        }
        #[cfg(target_os = "macos")]
        if let Err(err) = crate::tray::show_for_menu(app) {
            eprintln!("Cannot show Kai Media Studio: {err}");
            if let Ok(mut pending) = menu.pending.lock() {
                pending.take();
            }
            return;
        }
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.eval("window.dispatchEvent(new Event('mediakie:menu'))");
        }
    });
    Ok(())
}

// Labels come from the same translation catalog as the browser UI. A command
// can only be consumed by Studio, never by the floating Agent window.
#[tauri::command]
pub fn sync_studio_menu(
    window: WebviewWindow,
    entries: Option<HashMap<String, (String, bool)>>,
) -> Result<Option<String>, String> {
    if window.label() != "main" {
        return Err("Studio window required".into());
    }
    let menu = window
        .try_state::<StudioMenu>()
        .ok_or("Studio menu unavailable")?;
    if let Some(entries) = entries {
        for (id, (text, enabled)) in entries {
            let text = text.replace('&', "&&");
            if let Some(item) = menu.items.get(&id) {
                if item.text().ok().as_ref() != Some(&text) {
                    item.set_text(text).map_err(|e| e.to_string())?;
                }
                if item.is_enabled().ok() != Some(enabled) {
                    item.set_enabled(enabled).map_err(|e| e.to_string())?;
                }
            } else if let Some(group) = menu.groups.get(&id) {
                if group.text().ok().as_ref() != Some(&text) {
                    group.set_text(text).map_err(|e| e.to_string())?;
                }
            }
        }
    }
    let command = menu.pending.lock().map_err(|e| e.to_string())?.take();
    Ok(command)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn menu_items_have_unique_actions() {
        let layout: Layout = serde_json::from_str(LAYOUT).unwrap();
        let mut ids = std::collections::HashSet::new();
        for name in [
            "Application",
            "File",
            "View",
            "Create",
            "Workspace",
            "Actions",
            "Help",
        ] {
            for (id, title) in &layout[name] {
                if id.is_empty() {
                    assert!(title.is_empty());
                    continue;
                }
                assert!(ids.insert(id) && !title.is_empty());
            }
        }
        for id in [
            "manual",
            "projectGuides",
            "searchManual",
            "shortcuts",
            "settings",
            "agent",
            "sidebar",
            "aiGen",
            "switchMode",
            "toggleLibrary",
        ] {
            assert!(ids.contains(&id.to_owned()));
        }
    }
}
