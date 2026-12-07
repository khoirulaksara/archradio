use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Emitter, Manager};

pub struct RecorderState {
    stop_flag: Mutex<Option<Arc<AtomicBool>>>,
    current_file: Mutex<Option<String>>,
}

impl RecorderState {
    pub fn new() -> Self {
        Self {
            stop_flag: Mutex::new(None),
            current_file: Mutex::new(None),
        }
    }

    pub fn stop_if_active(&self) -> bool {
        if let Some(flag) = self.stop_flag.lock().unwrap().take() {
            flag.store(true, Ordering::Relaxed);
            *self.current_file.lock().unwrap() = None;
            return true;
        }
        false
    }
}

fn recordings_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .audio_dir()
        .or_else(|_| app.path().download_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("Failed to locate Music/Downloads directory: {}", e))?;

    let dir = base.join("Arch Radio");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create recordings folder: {}", e))?;
    Ok(dir)
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim().replace(' ', "_");
    let collapsed = trimmed
        .split('_')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("_");
    if collapsed.is_empty() {
        "Arch_Radio".to_string()
    } else {
        collapsed.chars().take(48).collect()
    }
}

fn detect_extension(content_type: &str, url: &str) -> &'static str {
    let ct = content_type.to_lowercase();
    let u = url.to_lowercase();
    if ct.contains("aac") || u.ends_with(".aac") {
        "aac"
    } else if ct.contains("ogg") || u.ends_with(".ogg") {
        "ogg"
    } else if ct.contains("flac") || u.ends_with(".flac") {
        "flac"
    } else if ct.contains("webm") {
        "webm"
    } else {
        "mp3"
    }
}

#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    state: tauri::State<'_, RecorderState>,
    url: String,
    station_name: String,
    timestamp: String,
) -> Result<String, String> {
    // Stop any previous active recording first
    if let Some(prev_flag) = state.stop_flag.lock().unwrap().take() {
        prev_flag.store(true, Ordering::Relaxed);
    }

    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        .connect_timeout(std::time::Duration::from_secs(10))
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| format!("Failed to initialize recorder HTTP client: {}", e))?;

    let mut response = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed to connect to stream: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("Stream returned HTTP {}", response.status()));
    }

    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let ext = detect_extension(&content_type, &url);
    let dir = recordings_dir(&app)?;
    let safe_name = sanitize_filename(&station_name);
    let safe_ts = sanitize_filename(&timestamp);
    let file_path = dir.join(format!("{}_{}.{}", safe_name, safe_ts, ext));
    let file_path_str = file_path.to_string_lossy().to_string();

    let file = File::create(&file_path)
        .map_err(|e| format!("Failed to create recording file: {}", e))?;

    let stop_flag = Arc::new(AtomicBool::new(false));
    {
        *state.stop_flag.lock().unwrap() = Some(stop_flag.clone());
        *state.current_file.lock().unwrap() = Some(file_path_str.clone());
    }

    let app_handle = app.clone();
    let path_for_task = file_path_str.clone();
    tauri::async_runtime::spawn(async move {
        let mut writer = BufWriter::new(file);
        let mut bytes_written: u64 = 0;

        while !stop_flag.load(Ordering::Relaxed) {
            match response.chunk().await {
                Ok(Some(chunk)) => {
                    if writer.write_all(&chunk).is_err() {
                        break;
                    }
                    bytes_written += chunk.len() as u64;
                }
                Ok(None) => break,
                Err(_) => break,
            }
        }
        let _ = writer.flush();

        // Clear state if this task is still the active recorder
        let rec_state = app_handle.state::<RecorderState>();
        let mut active_file = rec_state.current_file.lock().unwrap();
        if active_file.as_deref() == Some(path_for_task.as_str()) {
            *active_file = None;
            *rec_state.stop_flag.lock().unwrap() = None;
        }
        drop(active_file);

        // Notify frontend if recording ended unexpectedly (not triggered by user stop)
        if !stop_flag.load(Ordering::Relaxed) {
            let _ = app_handle.emit("recording-ended", (path_for_task, bytes_written));
        }
    });

    Ok(file_path_str)
}

#[tauri::command]
pub fn stop_recording(state: tauri::State<'_, RecorderState>) -> Result<Option<String>, String> {
    if let Some(flag) = state.stop_flag.lock().unwrap().take() {
        flag.store(true, Ordering::Relaxed);
    }
    let path = state.current_file.lock().unwrap().take();
    Ok(path)
}

#[tauri::command]
pub fn save_recording_bytes(
    app: AppHandle,
    bytes: Vec<u8>,
    station_name: String,
    timestamp: String,
    ext: String,
) -> Result<String, String> {
    let dir = recordings_dir(&app)?;
    let safe_name = sanitize_filename(&station_name);
    let safe_ts = sanitize_filename(&timestamp);
    let safe_ext = if ext.chars().all(|c| c.is_ascii_alphanumeric()) && !ext.is_empty() {
        ext
    } else {
        "webm".to_string()
    };
    let file_path = dir.join(format!("{}_{}.{}", safe_name, safe_ts, safe_ext));
    fs::write(&file_path, bytes).map_err(|e| format!("Failed to save recording: {}", e))?;
    Ok(file_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_recordings_folder(app: AppHandle) -> Result<String, String> {
    let dir = recordings_dir(&app)?;
    let dir_str = dir.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    Ok(dir_str)
}

#[tauri::command]
pub fn export_favorites_file(
    app: AppHandle,
    content: String,
    filename: String,
) -> Result<String, String> {
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("Failed to locate Downloads folder: {}", e))?;

    let safe_filename = PathBuf::from(&filename)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("archradio-favorites.json")
        .to_string();

    let file_path = dir.join(safe_filename);
    fs::write(&file_path, content).map_err(|e| format!("Failed to write export file: {}", e))?;
    Ok(file_path.to_string_lossy().to_string())
}
