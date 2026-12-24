use super::executable;
use rfd::{FileDialog, MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
};

pub enum Choice {
    Copy(PathBuf),
    Empty,
    Quit,
}

// Acquire the workspace lock before reaching this function and keep it until
// shutdown. Never launch the sidecar on cancelled or failed import.
pub fn prepare(home: &Path, runtime: &Path, choose: impl FnOnce() -> Choice) -> io::Result<bool> {
    if home.join("data").try_exists()? {
        return Ok(true);
    }
    match choose() {
        Choice::Copy(path) => copy(home, runtime, &path).map(|_| true),
        Choice::Empty => Ok(true),
        Choice::Quit => Ok(false),
    }
}

fn has_projects(path: &Path) -> io::Result<bool> {
    let projects = path.join("projects");
    match fs::metadata(&projects) {
        Ok(meta) => Ok(meta.is_dir()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(io::Error::new(
            e.kind(),
            format!("Cannot access {}: {e}", projects.display()),
        )),
    }
}

// The picker always shows the resolved workspace before copying. CLI paths stay exact.
fn selected_workspace(path: &Path) -> io::Result<PathBuf> {
    if has_projects(path)? {
        return Ok(path.to_owned());
    }
    if path
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("projects"))
    {
        if let Some(parent) = path.parent().filter(|parent| parent.parent().is_some()) {
            if has_projects(parent)? {
                return Ok(parent.to_owned());
            }
        }
    }
    let data = path.join("data");
    if has_projects(&data)? {
        return Ok(data);
    }
    Err(io::Error::other(format!("No workspace found in {}. Choose the data folder containing projects, or its projects folder. For a new installation choose No on the welcome screen.", path.display())))
}

pub fn copy(home: &Path, runtime: &Path, path: &Path) -> io::Result<()> {
    if home.join("data").try_exists()? {
        return Err(io::Error::other(
            "This workspace already has data. Nothing was replaced.",
        ));
    }
    let source = fs::canonicalize(path)?;
    if !has_projects(&source)? {
        return Err(io::Error::other(
            "Choose the data folder that contains projects.",
        ));
    }
    let mut command = Command::new(executable(runtime, "node"));
    command
        .arg(runtime.join("server.cjs"))
        .arg("--import-data")
        .arg(source)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .env("MEDIAKIE_DESKTOP", "1")
        .env("NODE_ENV", "production")
        .env("FFPROBE_PATH", executable(runtime, "ffprobe"))
        .current_dir(home);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let result = command.output()?;
    if !result.status.success() {
        let log = String::from_utf8_lossy(&result.stderr);
        let reason = log
            .lines()
            .find_map(|s| s.strip_prefix("Import stopped "))
            .unwrap_or("Check available space, read permissions and media files.");
        return Err(io::Error::other(
            reason.chars().take(300).collect::<String>(),
        ));
    }
    if !home.join("data/projects").is_dir() {
        return Err(io::Error::other(
            "The import did not produce a project folder.",
        ));
    }
    Ok(())
}

fn prompt() -> Choice {
    loop {
        let answer = MessageDialog::new().set_title("Welcome to Kai Media Studio")
        .set_description("Copy an existing Kai Media Studio (MediaKie) web workspace?\n\nYes — choose the data folder containing projects and shared-library. Your original stays in place.\nNo — start with an empty desktop workspace. First-run import will no longer be available.\nCancel — quit without setting up a workspace.")
        .set_buttons(MessageButtons::YesNoCancel).show();
        match answer {
            MessageDialogResult::Yes => {
                let Some(path) = FileDialog::new()
                    .set_title("Choose Kai Media Studio data folder")
                    .pick_folder()
                else {
                    return Choice::Quit;
                };
                let path = match selected_workspace(&path) {
                    Ok(source) => source,
                    Err(error) => {
                        if retry(&error) {
                            continue;
                        }
                        return Choice::Quit;
                    }
                };
                let confirm = MessageDialog::new().set_title("Copy and verify workspace?")
                .set_description(format!("Copy from {}\n\nSave browser drafts, finish jobs and close the web app first. Media, projects, saved provider settings and job history will be copied to this computer. Browser-only drafts stay in the browser.\n\nCopying and checking media can take several minutes. The editor will open when verification finishes.",path.display()))
                .set_buttons(MessageButtons::OkCancel).show();
                return if confirm == MessageDialogResult::Ok {
                    Choice::Copy(path)
                } else {
                    Choice::Quit
                };
            }
            MessageDialogResult::No => return Choice::Empty,
            _ => return Choice::Quit,
        }
    }
}

fn retry(error: &io::Error) -> bool {
    MessageDialog::new()
        .set_level(MessageLevel::Error)
        .set_title("Cannot import workspace")
        .set_description(format!(
            "{error}\n\nChoose OK to return to setup or Cancel to quit."
        ))
        .set_buttons(MessageButtons::OkCancel)
        .show()
        == MessageDialogResult::Ok
}

pub fn first_run(home: &Path, runtime: &Path) -> io::Result<bool> {
    loop {
        match prepare(home, runtime, prompt) {
            Err(error) if !home.join("data").try_exists()? => {
                if !retry(&error) {
                    return Ok(false);
                }
            }
            result => return result,
        }
    }
}

pub fn choose_initial_workspace(default_new_workspace: &Path) -> Option<PathBuf> {
    let answer = MessageDialog::new()
        .set_title("Welcome to Kai Media Studio")
        .set_description(format!(
            "Choose where to store your projects and media library.\n\n• Choose Folder… — pick any folder on your Mac or external drive (create a new folder or open an existing Kai Media Studio workspace directly).\n• Use Default — use {}.\n\nYou can change both Workspace and Cache folders anytime in Settings → Storage & Paths.",
            default_new_workspace.display()
        ))
        .set_buttons(MessageButtons::YesNoCancelCustom(
            "Choose Folder…".into(),
            "Use Default".into(),
            "Quit".into(),
        ))
        .show();
    match answer {
        MessageDialogResult::Custom(ref label) if label == "Choose Folder…" => {
            let mut dialog = FileDialog::new().set_title("Choose Kai Media Studio Workspace Folder");
            if let Some(parent) = default_new_workspace.parent().filter(|p| p.is_dir()) {
                dialog = dialog.set_directory(parent);
            }
            let picked = dialog.pick_folder()?;
            let (normalized, _) = super::storage::normalize_workspace_dir(&picked);
            Some(normalized)
        }
        MessageDialogResult::Yes => {
            let picked = FileDialog::new()
                .set_title("Choose Kai Media Studio Workspace Folder")
                .pick_folder()?;
            let (normalized, _) = super::storage::normalize_workspace_dir(&picked);
            Some(normalized)
        }
        MessageDialogResult::Custom(ref label) if label == "Use Default" => {
            Some(default_new_workspace.to_path_buf())
        }
        MessageDialogResult::No => Some(default_new_workspace.to_path_buf()),
        _ => None,
    }
}

pub fn report(error: &io::Error) {
    MessageDialog::new()
        .set_level(MessageLevel::Error)
        .set_title("Kai Media Studio could not open the workspace")
        .set_description(error.to_string())
        .show();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picker_resolves_common_folders_without_creating_data() {
        let dir = std::env::temp_dir().join(format!("kai-picker-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let data = dir.join("data");
        assert!(selected_workspace(&dir).is_err());
        assert!(!data.exists());
        let projects = data.join("projects");
        let child = projects.join("ทดสอบ");
        fs::create_dir_all(&child).unwrap();
        for path in [&dir, &data, &projects] {
            assert_eq!(selected_workspace(path).unwrap(), data);
        }
        assert!(selected_workspace(&child).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
