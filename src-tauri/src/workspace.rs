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

pub fn copy(home: &Path, runtime: &Path, path: &Path) -> io::Result<()> {
    if home.join("data").try_exists()? {
        return Err(io::Error::other(
            "This workspace already has data. Nothing was replaced.",
        ));
    }
    let source = fs::canonicalize(path)?;
    if !source.join("projects").is_dir() {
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

pub fn prompt() -> Choice {
    let answer=MessageDialog::new().set_title("Welcome to Kai Media Studio")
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
            let confirm=MessageDialog::new().set_title("Copy and verify workspace?")
                .set_description(format!("Copy from {}\n\nSave browser drafts, finish jobs and close the web app first. Media, projects, saved provider settings and job history will be copied to this computer. Browser-only drafts stay in the browser.\n\nCopying and checking media can take several minutes. The editor will open when verification finishes.",path.display()))
                .set_buttons(MessageButtons::OkCancel).show();
            if confirm == MessageDialogResult::Ok {
                Choice::Copy(path)
            } else {
                Choice::Quit
            }
        }
        MessageDialogResult::No => Choice::Empty,
        _ => Choice::Quit,
    }
}

pub fn report(error: &io::Error) {
    MessageDialog::new()
        .set_level(MessageLevel::Error)
        .set_title("Kai Media Studio could not open the workspace")
        .set_description(format!(
            "{error}\n\nClose any other running copy and reopen Kai Media Studio to retry."
        ))
        .show();
}
