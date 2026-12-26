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
    pub image_data_url: Option<String>,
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

    // Seed 1 built-in starter preset only when Presets folder is empty
    let is_empty = fs::read_dir(&dir)
        .map(|mut it| it.next().is_none())
        .unwrap_or(false);
    if is_empty {
        let _ = fs::write(dir.join(STARTER_ANGEL_NAME), STARTER_ANGEL_MILK);
    }

    Ok(dir)
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    let mut i = 0;
    while i < bytes.len() {
        let b0 = bytes[i];
        let b1 = if i + 1 < bytes.len() { bytes[i + 1] } else { 0 };
        let b2 = if i + 2 < bytes.len() { bytes[i + 2] } else { 0 };

        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < bytes.len() {
            out.push(TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < bytes.len() {
            out.push(TABLE[(b2 & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn mime_for_image(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

fn extract_simage_value(content: &str) -> Option<String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("sImage=") {
            let val = rest.trim().trim_matches('"').trim_matches('\'');
            if !val.is_empty() && !val.contains("..") && !val.contains(':') {
                return Some(val.to_string());
            }
        }
    }
    None
}

fn resolve_preset_image(milk_path: &Path, content: &str) -> Option<String> {
    let parent = milk_path.parent()?;
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Some(explicit) = extract_simage_value(content) {
        candidates.push(parent.join(explicit));
    }

    if let Some(stem) = milk_path.file_stem().and_then(|s| s.to_str()) {
        for ext in ["png", "webp", "jpg", "jpeg", "bmp"] {
            candidates.push(parent.join(format!("{}.{}", stem, ext)));
        }
    }

    for cand in candidates {
        let Some(mime) = mime_for_image(&cand) else {
            continue;
        };
        let Ok(meta) = fs::metadata(&cand) else {
            continue;
        };
        if !meta.is_file() || meta.len() == 0 || meta.len() > 4 * 1024 * 1024 {
            continue;
        }
        if let Ok(bytes) = fs::read(&cand) {
            return Some(format!("data:{};base64,{}", mime, base64_encode(&bytes)));
        }
    }
    None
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
        let image_data_url = resolve_preset_image(&path, &content);
        out.push(MilkPreset {
            id: format!("milk:{}", rel),
            name: stem,
            filename: rel,
            content,
            image_data_url,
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
