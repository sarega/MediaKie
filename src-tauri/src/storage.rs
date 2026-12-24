use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StorageConfig {
    #[serde(default)]
    pub workspace_dir: Option<String>,
    #[serde(default)]
    pub cache_dir: Option<String>,
    #[serde(default)]
    pub configured: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderInspection {
    pub normalized_path: String,
    pub adjusted_from_data_dir: bool,
    pub has_existing_workspace: bool,
    pub existing_project_count: usize,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopySummary {
    pub copied_projects: bool,
    pub copied_settings: bool,
    pub files_copied: u64,
    pub bytes_copied: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupResolution {
    pub workspace_dir: PathBuf,
    pub cache_dir: Option<PathBuf>,
    pub needs_first_run: bool,
}

const CONFIG_FILE: &str = "storage-config.json";
const SETTINGS_FILES: &[&str] = &[
    "providers.json",
    "prompt-llm.json",
    "model-manager.json",
];
const WORKSPACE_ENTRIES: &[&str] = &[
    "projects",
    "shared-library",
    "archives",
    ".default-archived",
    "generation-jobs.json",
    "providers.json",
    "prompt-llm.json",
    "model-manager.json",
];

pub fn config_path(config_dir: &Path) -> PathBuf {
    config_dir.join(CONFIG_FILE)
}

fn clean_opt_path(raw: Option<&str>) -> Option<String> {
    raw.map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

pub fn load(config_dir: &Path) -> StorageConfig {
    let path = config_path(config_dir);
    let Ok(text) = fs::read_to_string(path) else {
        return StorageConfig::default();
    };
    let mut cfg: StorageConfig = serde_json::from_str(&text).unwrap_or_default();
    cfg.workspace_dir = clean_opt_path(cfg.workspace_dir.as_deref());
    cfg.cache_dir = clean_opt_path(cfg.cache_dir.as_deref());
    cfg
}

pub fn save(config_dir: &Path, config: &StorageConfig) -> io::Result<()> {
    fs::create_dir_all(config_dir)?;
    let path = config_path(config_dir);
    let tmp = config_dir.join(format!("{CONFIG_FILE}.tmp"));
    let normalized = StorageConfig {
        workspace_dir: clean_opt_path(config.workspace_dir.as_deref()),
        cache_dir: clean_opt_path(config.cache_dir.as_deref()),
        configured: config.configured,
    };
    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| io::Error::other(format!("Failed to serialize storage config: {e}")))?;
    fs::write(&tmp, json)?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// If the user picked the inner `data/` folder of an existing Kai Media Studio workspace,
/// normalize to its parent workspace directory so `data/projects` stays consistent.
pub fn normalize_workspace_dir(path: &Path) -> (PathBuf, bool) {
    let is_data_name = path
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("data"));
    if is_data_name
        && path.join("projects").is_dir()
        && !path.join("data").join("projects").is_dir()
    {
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            return (parent.to_path_buf(), true);
        }
    }
    (path.to_path_buf(), false)
}

pub fn count_projects(workspace_dir: &Path) -> usize {
    let projects_dir = workspace_dir.join("data").join("projects");
    let Ok(entries) = fs::read_dir(projects_dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter(|entry| {
            let name = entry.file_name();
            let s = name.to_string_lossy();
            !s.starts_with('.') && entry.path().is_dir()
        })
        .count()
}

pub fn inspect_folder(path: &Path) -> FolderInspection {
    let (normalized, adjusted) = normalize_workspace_dir(path);
    let has_existing_workspace = normalized.join("data").join("projects").is_dir();
    let existing_project_count = if has_existing_workspace {
        count_projects(&normalized)
    } else {
        0
    };
    FolderInspection {
        normalized_path: normalized.to_string_lossy().into_owned(),
        adjusted_from_data_dir: adjusted,
        has_existing_workspace,
        existing_project_count,
    }
}

pub fn resolve_startup_paths(
    config_dir: &Path,
    default_new_workspace: &Path,
) -> StartupResolution {
    let cfg = load(config_dir);
    let cache_dir = cfg.cache_dir.map(PathBuf::from);
    if let Some(ws) = cfg.workspace_dir {
        return StartupResolution {
            workspace_dir: PathBuf::from(ws),
            cache_dir,
            needs_first_run: false,
        };
    }
    if config_dir.join("data").exists() || cfg.configured {
        return StartupResolution {
            workspace_dir: config_dir.to_path_buf(),
            cache_dir,
            needs_first_run: false,
        };
    }
    StartupResolution {
        workspace_dir: default_new_workspace.to_path_buf(),
        cache_dir,
        needs_first_run: true,
    }
}

fn copy_entry_recursive(src: &Path, dst: &Path, summary: &mut CopySummary) -> io::Result<()> {
    let meta = fs::symlink_metadata(src)?;
    if meta.file_type().is_symlink() {
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir_all(dst)?;
        for entry in fs::read_dir(src)? {
            let entry = entry?;
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.ends_with(".tmp") || name_str == ".DS_Store" {
                continue;
            }
            copy_entry_recursive(&entry.path(), &dst.join(&name), summary)?;
        }
        return Ok(());
    }
    if meta.is_file() {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)?;
        }
        let bytes = fs::copy(src, dst)?;
        summary.files_copied += 1;
        summary.bytes_copied += bytes;
    }
    Ok(())
}

/// Safely copies workspace data (or just settings files if `full_copy` is false or target
/// already has projects) from `src_home` to `dst_home`. Never deletes or modifies `src_home`.
pub fn copy_workspace_data(
    src_home: &Path,
    dst_home: &Path,
    full_copy: bool,
) -> io::Result<CopySummary> {
    let mut summary = CopySummary::default();
    fs::create_dir_all(dst_home)?;
    let src_canon = fs::canonicalize(src_home).unwrap_or_else(|_| src_home.to_path_buf());
    let dst_canon = fs::canonicalize(dst_home).unwrap_or_else(|_| dst_home.to_path_buf());
    if src_canon == dst_canon {
        return Ok(summary);
    }
    let src_data = src_canon.join("data");
    if !src_data.is_dir() {
        return Ok(summary);
    }
    if dst_canon.starts_with(&src_data) {
        return Err(io::Error::other(
            "Destination folder cannot be inside the current workspace data folder.",
        ));
    }
    let dst_data = dst_canon.join("data");
    fs::create_dir_all(&dst_data)?;

    let dst_already_has_projects = dst_data.join("projects").is_dir();

    if full_copy && !dst_already_has_projects {
        for entry_name in WORKSPACE_ENTRIES {
            let src_item = src_data.join(entry_name);
            if !src_item.exists() {
                continue;
            }
            let dst_item = dst_data.join(entry_name);
            if dst_item.exists() {
                continue;
            }
            copy_entry_recursive(&src_item, &dst_item, &mut summary)?;
        }
        summary.copied_projects = dst_data.join("projects").is_dir();
        summary.copied_settings = true;
    } else {
        // Carry over provider/LLM settings files if destination doesn't already have them
        for file_name in SETTINGS_FILES {
            let src_file = src_data.join(file_name);
            let dst_file = dst_data.join(file_name);
            if src_file.is_file() && !dst_file.exists() {
                let bytes = fs::copy(&src_file, &dst_file)?;
                summary.files_copied += 1;
                summary.bytes_copied += bytes;
                summary.copied_settings = true;
            }
        }
    }
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(prefix: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("{prefix}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn config_round_trip_and_startup_resolution() {
        let root = temp_dir("mk-storage-cfg");
        let cfg_dir = root.join("app-support");
        let default_new = root.join("Movies/Kai Media Studio");
        fs::create_dir_all(&cfg_dir).unwrap();

        // Brand new install -> suggests default_new and needs_first_run = true
        let res = resolve_startup_paths(&cfg_dir, &default_new);
        assert_eq!(res.workspace_dir, default_new);
        assert_eq!(res.cache_dir, None);
        assert!(res.needs_first_run);

        // Existing legacy install with app-support/data -> keeps app-support with no prompt
        fs::create_dir_all(cfg_dir.join("data/projects")).unwrap();
        let res = resolve_startup_paths(&cfg_dir, &default_new);
        assert_eq!(res.workspace_dir, cfg_dir);
        assert!(!res.needs_first_run);

        // Custom workspace + cache saved in storage-config.json overrides legacy path
        let custom_ws = root.join("ExternalSSD/MyStudio");
        let custom_cache = root.join("ExternalSSD/MyCache");
        save(
            &cfg_dir,
            &StorageConfig {
                workspace_dir: Some(custom_ws.to_string_lossy().into_owned()),
                cache_dir: Some(custom_cache.to_string_lossy().into_owned()),
                configured: true,
            },
        )
        .unwrap();
        let loaded = load(&cfg_dir);
        assert_eq!(
            loaded.workspace_dir.as_deref(),
            Some(custom_ws.to_string_lossy().as_ref())
        );
        assert_eq!(
            loaded.cache_dir.as_deref(),
            Some(custom_cache.to_string_lossy().as_ref())
        );
        let res = resolve_startup_paths(&cfg_dir, &default_new);
        assert_eq!(res.workspace_dir, custom_ws);
        assert_eq!(res.cache_dir, Some(custom_cache));
        assert!(!res.needs_first_run);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn normalize_unwraps_inner_data_folder_and_counts_projects() {
        let root = temp_dir("mk-storage-norm");
        let ws = root.join("Studio");
        fs::create_dir_all(ws.join("data/projects/default")).unwrap();
        fs::create_dir_all(ws.join("data/projects/film-a")).unwrap();

        let from_data = inspect_folder(&ws.join("data"));
        assert!(from_data.adjusted_from_data_dir);
        assert_eq!(from_data.normalized_path, ws.to_string_lossy());
        assert!(from_data.has_existing_workspace);
        assert_eq!(from_data.existing_project_count, 2);

        let from_ws = inspect_folder(&ws);
        assert!(!from_ws.adjusted_from_data_dir);
        assert!(from_ws.has_existing_workspace);
        assert_eq!(from_ws.existing_project_count, 2);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn copy_workspace_data_copies_projects_skips_caches_and_preserves_existing_target() {
        let root = temp_dir("mk-storage-copy");
        let src = root.join("src");
        let dst = root.join("dst");
        fs::create_dir_all(src.join("data/projects/film-1/library")).unwrap();
        fs::create_dir_all(src.join("data/shared-library/media")).unwrap();
        fs::create_dir_all(src.join("data/thumbnails")).unwrap();
        fs::write(src.join("data/projects/film-1/project.json"), r#"{"id":"film-1"}"#).unwrap();
        fs::write(src.join("data/shared-library/media/shared_1.png"), b"img").unwrap();
        fs::write(src.join("data/providers.json"), r#"{"keys":{"kie":"k"}}"#).unwrap();
        fs::write(src.join("data/thumbnails/thumb.jpg"), b"cache").unwrap();

        // Full copy copies projects, shared-library, providers.json, but NOT thumbnails
        let summary = copy_workspace_data(&src, &dst, true).unwrap();
        assert!(summary.copied_projects);
        assert!(dst.join("data/projects/film-1/project.json").is_file());
        assert!(dst.join("data/shared-library/media/shared_1.png").is_file());
        assert!(dst.join("data/providers.json").is_file());
        assert!(!dst.join("data/thumbnails").exists());
        // Original stays intact
        assert!(src.join("data/projects/film-1/project.json").is_file());

        // Switching to a fresh folder with full_copy = false still carries over providers.json
        let dst2 = root.join("dst2");
        let summary2 = copy_workspace_data(&src, &dst2, false).unwrap();
        assert!(!summary2.copied_projects);
        assert!(summary2.copied_settings);
        assert!(dst2.join("data/providers.json").is_file());
        assert!(!dst2.join("data/projects").exists());

        // Rejects destination nested inside src/data
        assert!(copy_workspace_data(&src, &src.join("data/nested"), true).is_err());

        fs::remove_dir_all(root).unwrap();
    }
}
