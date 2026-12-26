use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Serialize)]
pub struct MilkPreset {
    pub id: String,
    pub name: String,
    pub filename: String,
    pub content: String,
}

const STARTER_ANGEL_NAME: &str = "Archangel - Wings of Light.milk";
const STARTER_ANGEL_MILK: &str = include_str!("../../presets/Archangel - Wings of Light.milk");

fn presets_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .audio_dir()
        .or_else(|_| app.path().download_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("Failed to locate presets directory: {}", e))?;

    let dir = base.join("Arch Radio").join("Presets");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create presets folder: {}", e))?;

    // Seed starter Archangel preset if folder is empty (or upgrade unmodified v1 starter)
    let starter_path = dir.join(STARTER_ANGEL_NAME);
    let is_empty = fs::read_dir(&dir)
        .map(|mut it| it.next().is_none())
        .unwrap_or(false);
    if is_empty {
        let _ = fs::write(&starter_path, STARTER_ANGEL_MILK);
    } else if let Ok(existing) = fs::read_to_string(&starter_path) {
        if existing.contains("fDecay=0.955000") && existing.contains("fVideoEchoAlpha=0.450000") {
            let _ = fs::write(&starter_path, STARTER_ANGEL_MILK);
        }
    }

    Ok(dir)
}

fn collect_milk_files(root: &Path, dir: &Path, depth: u8, out: &mut Vec<MilkPreset>) {
    if depth > 2 || out.len() >= 200 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        if out.len() >= 200 {
            break;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_milk_files(root, &path, depth + 1, out);
            continue;
        }
        let is_milk = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("milk"))
            .unwrap_or(false);
        if !is_milk {
            continue;
        }
        // Guard against accidentally reading huge non-preset files
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() > 512 * 1024 {
                continue;
            }
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        let content = String::from_utf8_lossy(&bytes).into_owned();
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Preset")
            .trim()
            .to_string();
        if stem.is_empty() {
            continue;
        }
        out.push(MilkPreset {
            id: format!("milk:{}", rel),
            name: stem,
            filename: rel,
            content,
        });
    }
}

#[tauri::command]
pub fn list_milk_presets(app: AppHandle) -> Result<Vec<MilkPreset>, String> {
    let dir = presets_dir(&app)?;
    let mut presets = Vec::new();
    collect_milk_files(&dir, &dir, 0, &mut presets);
    presets.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(presets)
}

#[tauri::command]
pub fn open_presets_folder(app: AppHandle) -> Result<String, String> {
    let dir = presets_dir(&app)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {}", e))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed to open folder: {}", e))?;
    }

    Ok(dir.to_string_lossy().to_string())
}
