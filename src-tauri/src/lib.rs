// Arch Radio - Copyright (c) 2026 Khoirul Aksara - MIT License

mod models;
mod fetch;
mod transform;
pub mod smtc;
pub mod recorder;
pub mod appbar;
pub mod presets;
pub mod thumbbar;
pub mod ducking;
pub mod discord_rpc;


use tauri::{
    menu::{
        CheckMenuItemBuilder, IconMenuItem, IconMenuItemBuilder, Menu, MenuItemBuilder,
        PredefinedMenuItem, SubmenuBuilder,
    },
    tray::TrayIconBuilder,
    Emitter, Manager,
};

#[tauri::command]
async fn fetch_metadata(url: String) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| e.to_string())?;
    
    let mut response = client.get(&url)
        .header("Icy-MetaData", "1")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let metaint = response.headers()
        .get("icy-metaint")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<usize>().ok());

    if let Some(interval) = metaint {
        let mut buffer = vec![0u8; interval + 512];
        let mut bytes_read = 0;
        
        while bytes_read < buffer.len() {
            let chunk = response.chunk().await.map_err(|e| e.to_string())?;
            if let Some(c) = chunk {
                let to_copy = std::cmp::min(c.len(), buffer.len() - bytes_read);
                buffer[bytes_read..bytes_read + to_copy].copy_from_slice(&c[..to_copy]);
                bytes_read += to_copy;
            } else { break; }
        }

        if buffer.len() > interval {
            let metadata_len = buffer[interval] as usize * 16;
            if metadata_len > 0 && buffer.len() >= interval + 1 + metadata_len {
                let metadata = &buffer[interval + 1..interval + 1 + metadata_len];
                let text = String::from_utf8_lossy(metadata);
                if let Some(start) = text.find("StreamTitle='") {
                    let rest = &text[start + 13..];
                    if let Some(end) = rest.find("';") {
                        return Ok(rest[..end].to_string());
                    }
                }
            }
        }
    }
    Err("No metadata".into())
}

#[tauri::command]
async fn proxy_get(url: String) -> Result<Vec<u8>, String> {
    let client = reqwest::Client::new();
    let res = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    Ok(bytes.to_vec())
}

#[tauri::command]
async fn resolve_url(url: String) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
        
    let res = client.get(&url).send().await.map_err(|e| e.to_string())?;

    // --- LOGIKA ROBUST UNTUK STREAM ---
    let final_url = res.url().to_string();

    // 2. Deteksi Universal Shoutcast/Icecast (Bukan cuma klikhost)
    // Tanda-tandanya: Punya Port, Path kosong atau hanya '/', atau punya header ICY
    let has_port = res.url().port().is_some();
    let is_root = res.url().path() == "/" || res.url().path() == "";
    let is_shoutcast = res.headers().contains_key("icy-metaint") || 
                       res.headers().get("server").map(|v| v.to_str().unwrap_or("").to_lowercase().contains("shoutcast")).unwrap_or(false);

    // Cek apakah ini file playlist
    let is_pls = final_url.to_lowercase().ends_with(".pls") || 
                 res.headers().get("content-type").map(|v| v.to_str().unwrap_or("").contains("scpls")).unwrap_or(false);
    let is_m3u = final_url.to_lowercase().ends_with(".m3u") || 
                 res.headers().get("content-type").map(|v| v.to_str().unwrap_or("").contains("mpegurl")).unwrap_or(false);
    
    if is_pls {
        let text = res.text().await.unwrap_or_default();
        for line in text.lines() {
            if line.to_lowercase().starts_with("file1=") {
                return Ok(line[6..].trim().to_string());
            }
        }
    } else if is_m3u {
        let text = res.text().await.unwrap_or_default();
        for line in text.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("http") {
                return Ok(trimmed.to_string());
            }
        }
    }

    let mut resolved = final_url;
    if (is_shoutcast || (has_port && is_root)) && !resolved.contains(';') && !resolved.contains(".m3u8") {
        resolved = if resolved.ends_with('/') { format!("{};", resolved) } else { format!("{}/;", resolved) };
    }

    Ok(resolved)
}




#[tauri::command]
fn update_tray_tooltip(app: tauri::AppHandle, title: String) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(title));
    }
}

use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};

struct AppState {
    last_normal_pos: Mutex<Option<tauri::PhysicalPosition<i32>>>,
    is_aot_enabled: Mutex<bool>,
    tray_menu: Mutex<Option<Menu<tauri::Wry>>>,
    last_picker_open: Mutex<Option<std::time::Instant>>,
    last_picker_hide: Mutex<Option<std::time::Instant>>,
    picker_mode: Mutex<String>,
    mode_seq: Arc<AtomicU64>,
}


fn apply_native_glass(window: &tauri::WebviewWindow, radius: f64) {
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || {
            use window_vibrancy::{apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial, NSVisualEffectState};
            let _ = clear_vibrancy(&w);
            let _ = apply_vibrancy(
                &w,
                NSVisualEffectMaterial::HudWindow,
                Some(NSVisualEffectState::Active),
                Some(radius),
            );
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, radius);
}

fn apply_exact_bounds_on_main(
    window: &tauri::WebviewWindow,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    always_on_top: bool,
    skip_taskbar: bool,
    glass_radius: f64,
) {
    let _ = window.unmaximize();
    let _ = window.unminimize();
    let _ = window.set_min_size::<tauri::PhysicalSize<u32>>(None);
    let _ = window.set_max_size::<tauri::PhysicalSize<u32>>(None);
    let _ = window.set_decorations(false);
    let _ = window.set_shadow(false);
    let _ = window.set_skip_taskbar(skip_taskbar);
    let _ = window.set_always_on_top(always_on_top);
    let _ = window.set_size(tauri::PhysicalSize::new(w, h));
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    appbar::force_window_bounds(window, x, y, w as i32, h as i32, always_on_top);
    // Call set_size once more after SetWindowPos so wry/WebView2 controller updates its bounds cleanly
    let _ = window.set_size(tauri::PhysicalSize::new(w, h));
    apply_native_glass(window, glass_radius);
}

fn schedule_bounds_verify(
    window: tauri::WebviewWindow,
    seq_counter: Arc<AtomicU64>,
    expected_seq: u64,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    always_on_top: bool,
    skip_taskbar: bool,
    glass_radius: f64,
) {
    std::thread::spawn(move || {
        // Re-verify after Windows Explorer finishes async ABM_REMOVE work-area broadcasts
        for delay_ms in [80u64, 220u64] {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            if seq_counter.load(Ordering::SeqCst) != expected_seq {
                return;
            }
            let win_c = window.clone();
            let seq_c = seq_counter.clone();
            let _ = window.run_on_main_thread(move || {
                if seq_c.load(Ordering::SeqCst) != expected_seq {
                    return;
                }
                let needs_fix = match win_c.outer_size() {
                    Ok(sz) => {
                        (sz.width as i32 - w as i32).abs() > 2
                            || (sz.height as i32 - h as i32).abs() > 2
                    }
                    Err(_) => true,
                };
                if needs_fix {
                    apply_exact_bounds_on_main(
                        &win_c,
                        x,
                        y,
                        w,
                        h,
                        always_on_top,
                        skip_taskbar,
                        glass_radius,
                    );
                }
            });
        }
    });
}

fn compute_island_bounds(window: &tauri::WebviewWindow, mode: &str) -> Option<(i32, i32, u32, u32, f64)> {
    let monitor = window.primary_monitor().ok().flatten()?;
    let scale_factor = monitor.scale_factor();
    #[cfg(target_os = "macos")]
    let (area_x, area_y, area_w) = {
        let wa = monitor.work_area();
        (wa.position.x, wa.position.y, wa.size.width as i32)
    };
    #[cfg(not(target_os = "macos"))]
    let (area_x, area_y, area_w) = {
        let pos = monitor.position();
        let size = monitor.size();
        (pos.x, pos.y, size.width as i32)
    };

    let (logical_w, logical_h, radius) = match mode {
        "expanded" => (360.0, 152.0, 26.0),
        "peek" => (252.0, 40.0, 20.0),
        _ => {
            #[cfg(target_os = "macos")]
            { (252.0, 40.0, 20.0) }
            #[cfg(not(target_os = "macos"))]
            { (136.0, 9.0, 10.0) }
        }
    };

    let physical_size = tauri::LogicalSize::new(logical_w, logical_h).to_physical::<u32>(scale_factor);
    let x = area_x + ((area_w - physical_size.width as i32) / 2);
    let y = area_y;
    Some((x, y, physical_size.width, physical_size.height, radius))
}

fn position_island_window(window: &tauri::WebviewWindow, mode: &str) {
    if let Some((x, y, w, h, radius)) = compute_island_bounds(window, mode) {
        apply_exact_bounds_on_main(window, x, y, w, h, true, true, radius);
    }
}

fn normal_pos_file_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_local_data_dir().ok().map(|dir| dir.join("normal_window_pos.json"))
}

fn load_persisted_normal_pos(app: &tauri::AppHandle) -> Option<tauri::PhysicalPosition<i32>> {
    let path = normal_pos_file_path(app)?;
    let content = std::fs::read_to_string(path).ok()?;
    let val: serde_json::Value = serde_json::from_str(&content).ok()?;
    let x = val.get("x")?.as_i64()? as i32;
    let y = val.get("y")?.as_i64()? as i32;
    if x <= -10000 || y <= -10000 {
        return None;
    }
    Some(tauri::PhysicalPosition::new(x, y))
}

fn persist_normal_pos(app: &tauri::AppHandle, pos: tauri::PhysicalPosition<i32>) {
    if pos.x <= -10000 || pos.y <= -10000 {
        return;
    }
    if let Some(path) = normal_pos_file_path(app) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let payload = serde_json::json!({ "x": pos.x, "y": pos.y });
        let _ = std::fs::write(path, payload.to_string());
    }
}

fn is_pos_visible_on_any_monitor(
    window: &tauri::WebviewWindow,
    pos: tauri::PhysicalPosition<i32>,
) -> bool {
    if pos.x <= -10000 || pos.y <= -10000 {
        return false;
    }
    let monitors: Vec<tauri::Monitor> = match window.available_monitors() {
        Ok(list) if !list.is_empty() => list,
        _ => window.primary_monitor().ok().flatten().into_iter().collect(),
    };
    for m in monitors {
        let wa = m.work_area();
        let min_x = wa.position.x - 100;
        let max_x = wa.position.x + wa.size.width as i32 - 80;
        let min_y = wa.position.y - 20;
        let max_y = wa.position.y + wa.size.height as i32 - 120;
        if pos.x >= min_x && pos.x <= max_x && pos.y >= min_y && pos.y <= max_y {
            return true;
        }
    }
    false
}

fn compute_normal_bounds(
    window: &tauri::WebviewWindow,
    saved_pos: Option<tauri::PhysicalPosition<i32>>,
) -> (i32, i32, u32, u32) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let wa = monitor.work_area();
        let phys = tauri::LogicalSize::new(340.0, 580.0).to_physical::<u32>(scale);
        let cx = wa.position.x + ((wa.size.width as i32 - phys.width as i32) / 2);
        let cy = wa.position.y + ((wa.size.height as i32 - phys.height as i32) / 2);
        let (tx, ty) = match saved_pos {
            Some(pos) if is_pos_visible_on_any_monitor(window, pos) => (pos.x, pos.y),
            _ => (cx, cy),
        };
        (tx, ty, phys.width, phys.height)
    } else {
        (200, 120, 340, 580)
    }
}

fn compute_compact_bounds(window: &tauri::WebviewWindow) -> (i32, i32, u32, u32) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let wa = monitor.work_area();
        let scale = monitor.scale_factor();
        let phys = tauri::LogicalSize::new(300.0, 66.0).to_physical::<u32>(scale);
        let margin = (20.0 * scale) as i32;
        let x = wa.position.x + wa.size.width as i32 - phys.width as i32 - margin;
        let y = wa.position.y + wa.size.height as i32 - phys.height as i32 - margin;
        (x, y, phys.width, phys.height)
    } else {
        (400, 400, 300, 66)
    }
}

fn save_normal_pos_if_applicable(window: &tauri::WebviewWindow, state: &AppState) {
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    if let (Ok(size), Ok(scale), Ok(pos)) = (window.outer_size(), window.scale_factor(), window.outer_position()) {
        if pos.x <= -10000 || pos.y <= -10000 {
            return;
        }
        let logical_h = size.height as f64 / scale.max(0.5);
        let logical_w = size.width as f64 / scale.max(0.5);
        if logical_h >= 400.0 && logical_w <= 500.0 {
            let mut last_pos = state.last_normal_pos.lock().unwrap();
            *last_pos = Some(pos);
            persist_normal_pos(window.app_handle(), pos);
        }
    }
}

#[tauri::command]
async fn set_window_mode(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    mode: String,
    island_expanded: Option<bool>,
    user_aot: Option<bool>,
) -> Result<(), String> {
    let seq = state.mode_seq.fetch_add(1, Ordering::SeqCst) + 1;
    let seq_counter = state.mode_seq.clone();

    if let Some(aot_pref) = user_aot {
        *state.is_aot_enabled.lock().unwrap() = aot_pref;
    }

    if mode != "topbar" {
        hide_picker_window(window.app_handle());
    }

    if mode != "normal" {
        save_normal_pos_if_applicable(&window, &state);
    }

    let user_aot = *state.is_aot_enabled.lock().unwrap();
    let saved_pos = *state.last_normal_pos.lock().unwrap();
    let w = window.clone();

    match mode.as_str() {
        "topbar" => {
            let _ = window.run_on_main_thread(move || {
                let _ = appbar::register_top_appbar(&w, 36.0);
                apply_native_glass(&w, 0.0);
            });
        }
        "island" => {
            let sub = if island_expanded.unwrap_or(false) { "expanded" } else { "idle" };
            let _ = window.run_on_main_thread(move || {
                appbar::unregister_top_appbar_for(&w);
                if let Some((x, y, bw, bh, radius)) = compute_island_bounds(&w, sub) {
                    apply_exact_bounds_on_main(&w, x, y, bw, bh, true, true, radius);
                    schedule_bounds_verify(w, seq_counter, seq, x, y, bw, bh, true, true, radius);
                }
            });
        }
        "compact" => {
            let _ = window.run_on_main_thread(move || {
                appbar::unregister_top_appbar_for(&w);
                let (x, y, bw, bh) = compute_compact_bounds(&w);
                apply_exact_bounds_on_main(&w, x, y, bw, bh, true, true, 18.0);
                schedule_bounds_verify(w, seq_counter, seq, x, y, bw, bh, true, true, 18.0);
            });
        }
        _ => {
            // If window is already in Normal dimensions, keep its exact current position
            // (prevents jumping to center when saving Output Device, Sleep Timer, or other settings!)
            let already_normal = match (window.outer_size(), window.scale_factor()) {
                (Ok(sz), Ok(sc)) => {
                    let lh = sz.height as f64 / sc.max(0.5);
                    let lw = sz.width as f64 / sc.max(0.5);
                    lh >= 400.0 && lw <= 500.0
                }
                _ => false,
            };
            if already_normal {
                save_normal_pos_if_applicable(&window, &state);
                let _ = window.run_on_main_thread(move || {
                    appbar::unregister_top_appbar_for(&w);
                    let _ = w.set_skip_taskbar(false);
                    let _ = w.set_always_on_top(user_aot);
                });
            } else {
                let app_for_tb = window.app_handle().clone();
                let _ = window.run_on_main_thread(move || {
                    appbar::unregister_top_appbar_for(&w);
                    let (x, y, bw, bh) = compute_normal_bounds(&w, saved_pos);
                    apply_exact_bounds_on_main(&w, x, y, bw, bh, user_aot, false, 24.0);
                    schedule_bounds_verify(w, seq_counter, seq, x, y, bw, bh, user_aot, false, 24.0);
                    thumbbar::refresh(&app_for_tb);
                });
            }
        }
    }

    Ok(())
}

#[tauri::command]
async fn set_widget_mode(window: tauri::WebviewWindow, state: tauri::State<'_, AppState>, enabled: bool) -> Result<(), String> {
    set_window_mode(window, state, if enabled { "compact".into() } else { "normal".into() }, None, None).await
}

#[tauri::command]
async fn set_island_mode(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    set_window_mode(window, state, if enabled { "island".into() } else { "normal".into() }, None, None).await
}

#[tauri::command]
async fn set_island_expanded(
    window: tauri::WebviewWindow,
    expanded: bool,
) -> Result<(), String> {
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        position_island_window(&w, if expanded { "expanded" } else { "idle" });
    });
    Ok(())
}

#[tauri::command]
async fn set_island_state(
    window: tauri::WebviewWindow,
    mode: String,
) -> Result<(), String> {
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        position_island_window(&w, &mode);
    });
    Ok(())
}

#[tauri::command]
async fn set_topbar_mode(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    set_window_mode(window, state, if enabled { "topbar".into() } else { "normal".into() }, None, None).await
}

fn hide_picker_window(app: &tauri::AppHandle) {
    if let Some(picker) = app.get_webview_window("picker") {
        let _ = picker.hide();
        if let Some(st) = app.try_state::<AppState>() {
            *st.last_picker_hide.lock().unwrap() = Some(std::time::Instant::now());
        }
        let _ = app.emit_to("main", "picker-closed", ());
    }
}

fn position_picker_window(app: &tauri::AppHandle, picker: &tauri::WebviewWindow) {
    let (mon_x, mon_y, mon_w, scale) = app
        .get_webview_window("main")
        .and_then(|m| m.primary_monitor().ok().flatten())
        .or_else(|| picker.primary_monitor().ok().flatten())
        .map(|mon| {
            #[cfg(target_os = "macos")]
            let (pos, size) = (mon.work_area().position, mon.work_area().size);
            #[cfg(not(target_os = "macos"))]
            let (pos, size) = (*mon.position(), *mon.size());
            (pos.x, pos.y, size.width as i32, mon.scale_factor())
        })
        .unwrap_or((0, 0, 1920, 1.0));

    let w = (420.0 * scale).round() as u32;
    let h = (460.0 * scale).round() as u32;
    // Center horizontally, flush directly under the 36px Top Bar
    let x = mon_x + ((mon_w - w as i32) / 2);
    let y = mon_y + (36.0 * scale).round() as i32;

    let _ = picker.set_decorations(false);
    let _ = picker.set_shadow(false);
    let _ = picker.set_skip_taskbar(true);
    let _ = picker.set_always_on_top(true);
    let _ = picker.set_size(tauri::PhysicalSize::new(w, h));
    let _ = picker.set_position(tauri::PhysicalPosition::new(x, y));
}

#[tauri::command]
async fn toggle_station_picker(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    open: Option<bool>,
) -> Result<bool, String> {
    let picker = match app.get_webview_window("picker") {
        Some(p) => p,
        None => return Err("Picker window not found".into()),
    };

    let currently_visible = picker.is_visible().unwrap_or(false);
    let current_kind = state.picker_mode.lock().unwrap().clone();

    // If user clicked toggle button right after blur auto-hid the SAME picker view, stay closed
    if open.is_none() && !currently_visible && current_kind == "stations" {
        if let Some(hidden_at) = *state.last_picker_hide.lock().unwrap() {
            if hidden_at.elapsed() < std::time::Duration::from_millis(350) {
                let _ = app.emit_to("main", "picker-closed", ());
                return Ok(false);
            }
        }
    }

    let should_open = match open {
        Some(v) => v,
        None => !currently_visible || current_kind != "stations",
    };

    if should_open {
        *state.picker_mode.lock().unwrap() = "stations".to_string();
        *state.last_picker_open.lock().unwrap() = Some(std::time::Instant::now());
        let app_c = app.clone();
        let picker_c = picker.clone();
        let _ = picker.run_on_main_thread(move || {
            position_picker_window(&app_c, &picker_c);
            let _ = picker_c.unminimize();
            let _ = picker_c.show();
            let _ = picker_c.set_focus();
        });
        let _ = app.emit_to("picker", "picker-refresh", ());
    } else {
        hide_picker_window(&app);
    }

    Ok(should_open)
}

fn position_topbar_menu_window(app: &tauri::AppHandle, picker: &tauri::WebviewWindow, current_mode: &str) {
    let (mon_x, mon_y, mon_w, scale) = app
        .get_webview_window("main")
        .and_then(|m| m.primary_monitor().ok().flatten())
        .or_else(|| picker.primary_monitor().ok().flatten())
        .map(|mon| {
            #[cfg(target_os = "macos")]
            let (pos, size) = (mon.work_area().position, mon.work_area().size);
            #[cfg(not(target_os = "macos"))]
            let (pos, size) = (*mon.position(), *mon.size());
            (pos.x, pos.y, size.width as i32, mon.scale_factor())
        })
        .unwrap_or((0, 0, 1920, 1.0));

    let w = (214.0 * scale).round() as u32;
    let h = (428.0 * scale).round() as u32;

    let (x, y) = if current_mode == "topbar" {
        let rx = mon_x + mon_w - w as i32 - (8.0 * scale).round() as i32;
        let ry = mon_y + (36.0 * scale).round() as i32;
        (rx, ry)
    } else if let Some(main_win) = app.get_webview_window("main") {
        let pos = main_win.outer_position().unwrap_or(tauri::PhysicalPosition::new(mon_x, mon_y));
        let size = main_win.outer_size().unwrap_or(tauri::PhysicalSize::new(320, 152));
        let pad = (8.0 * scale).round() as i32;
        let min_x = mon_x + pad;
        let max_x = (mon_x + mon_w - w as i32 - pad).max(min_x);
        let rx = (pos.x + size.width as i32 - w as i32).clamp(min_x, max_x);
        let ry = pos.y + size.height as i32 + (6.0 * scale).round() as i32;
        (rx, ry)
    } else {
        (mon_x + mon_w - w as i32 - (8.0 * scale).round() as i32, mon_y + (42.0 * scale).round() as i32)
    };

    let _ = picker.set_decorations(false);
    let _ = picker.set_shadow(false);
    let _ = picker.set_skip_taskbar(true);
    let _ = picker.set_always_on_top(true);
    let _ = picker.set_size(tauri::PhysicalSize::new(w, h));
    let _ = picker.set_position(tauri::PhysicalPosition::new(x, y));
}

#[tauri::command]
async fn toggle_topbar_menu(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    open: Option<bool>,
    current_mode: String,
    is_playing: bool,
    has_update: Option<bool>,
    update_version: Option<String>,
) -> Result<bool, String> {
    let picker = match app.get_webview_window("picker") {
        Some(p) => p,
        None => return Err("Picker window not found".into()),
    };

    let currently_visible = picker.is_visible().unwrap_or(false);
    let current_kind = state.picker_mode.lock().unwrap().clone();

    if open.is_none() && !currently_visible && current_kind == "menu" {
        if let Some(hidden_at) = *state.last_picker_hide.lock().unwrap() {
            if hidden_at.elapsed() < std::time::Duration::from_millis(350) {
                return Ok(false);
            }
        }
    }

    let should_open = match open {
        Some(v) => v,
        None => !currently_visible || current_kind != "menu",
    };

    if should_open {
        *state.picker_mode.lock().unwrap() = "menu".to_string();
        *state.last_picker_open.lock().unwrap() = Some(std::time::Instant::now());
        let app_c = app.clone();
        let picker_c = picker.clone();
        let mode_c = current_mode.clone();
        let _ = picker.run_on_main_thread(move || {
            position_topbar_menu_window(&app_c, &picker_c, &mode_c);
            let _ = picker_c.unminimize();
            let _ = picker_c.show();
            let _ = picker_c.set_focus();
        });
        let payload = serde_json::json!({
            "mode": current_mode,
            "isPlaying": is_playing,
            "hasUpdate": has_update.unwrap_or(false),
            "updateVersion": update_version.unwrap_or_default(),
            "attached": current_mode == "topbar"
        });
        let _ = app.emit_to("picker", "picker-show-menu", payload);
    } else {
        hide_picker_window(&app);
    }

    Ok(should_open)
}

#[tauri::command]
fn picker_menu_action(app: tauri::AppHandle, action: String) {
    hide_picker_window(&app);
    let _ = app.emit_to("main", "picker-menu-action", action);
}

fn position_viz_picker_window(app: &tauri::AppHandle, picker: &tauri::WebviewWindow, current_mode: &str, anchor_x: Option<i32>) {
    let (mon_x, mon_y, mon_w, scale) = app
        .get_webview_window("main")
        .and_then(|m| m.primary_monitor().ok().flatten())
        .or_else(|| picker.primary_monitor().ok().flatten())
        .map(|mon| {
            #[cfg(target_os = "macos")]
            let (pos, size) = (mon.work_area().position, mon.work_area().size);
            #[cfg(not(target_os = "macos"))]
            let (pos, size) = (*mon.position(), *mon.size());
            (pos.x, pos.y, size.width as i32, mon.scale_factor())
        })
        .unwrap_or((0, 0, 1920, 1.0));

    let w = (216.0 * scale).round() as u32;
    let h = (300.0 * scale).round() as u32;
    let pad = (8.0 * scale).round() as i32;
    let min_x = mon_x + pad;
    let max_x = (mon_x + mon_w - w as i32 - pad).max(min_x);

    let (x, y) = if current_mode == "topbar" {
        let raw_x = match anchor_x {
            Some(ax) => mon_x + (ax as f64 * scale).round() as i32 - (w as i32 / 2),
            None => mon_x + ((mon_w - w as i32) / 2),
        };
        (raw_x.clamp(min_x, max_x), mon_y + (36.0 * scale).round() as i32)
    } else if let Some(main_win) = app.get_webview_window("main") {
        let pos = main_win.outer_position().unwrap_or(tauri::PhysicalPosition::new(mon_x, mon_y));
        let size = main_win.outer_size().unwrap_or(tauri::PhysicalSize::new(320, 152));
        let raw_x = match anchor_x {
            Some(ax) => pos.x + (ax as f64 * scale).round() as i32 - (w as i32 / 2),
            None => pos.x + ((size.width as i32 - w as i32) / 2),
        };
        (raw_x.clamp(min_x, max_x), pos.y + size.height as i32 + (6.0 * scale).round() as i32)
    } else {
        (min_x, mon_y + (42.0 * scale).round() as i32)
    };

    let _ = picker.set_decorations(false);
    let _ = picker.set_shadow(false);
    let _ = picker.set_skip_taskbar(true);
    let _ = picker.set_always_on_top(true);
    let _ = picker.set_size(tauri::PhysicalSize::new(w, h));
    let _ = picker.set_position(tauri::PhysicalPosition::new(x, y));
}

#[tauri::command]
async fn toggle_viz_picker(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    open: Option<bool>,
    current_mode: String,
    anchor_x: Option<i32>,
    payload: serde_json::Value,
) -> Result<bool, String> {
    let picker = match app.get_webview_window("picker") {
        Some(p) => p,
        None => return Err("Picker window not found".into()),
    };

    let currently_visible = picker.is_visible().unwrap_or(false);
    let current_kind = state.picker_mode.lock().unwrap().clone();

    let should_open = match open {
        Some(v) => v,
        None => !currently_visible || current_kind != "viz",
    };

    if should_open {
        *state.picker_mode.lock().unwrap() = "viz".to_string();
        *state.last_picker_open.lock().unwrap() = Some(std::time::Instant::now());
        let app_c = app.clone();
        let picker_c = picker.clone();
        let mode_c = current_mode.clone();
        let _ = picker.run_on_main_thread(move || {
            position_viz_picker_window(&app_c, &picker_c, &mode_c, anchor_x);
            let _ = picker_c.unminimize();
            let _ = picker_c.show();
            let _ = picker_c.set_focus();
        });
        let mut msg = payload;
        if let Some(obj) = msg.as_object_mut() {
            obj.insert("attached".to_string(), serde_json::Value::Bool(current_mode == "topbar"));
        }
        let _ = app.emit_to("picker", "picker-show-viz", msg);
    } else {
        hide_picker_window(&app);
    }

    Ok(should_open)
}

#[tauri::command]
fn picker_viz_action(app: tauri::AppHandle, action: String, value: Option<String>) {
    if action != "reload" {
        hide_picker_window(&app);
    }
    let _ = app.emit_to(
        "main",
        "picker-viz-action",
        serde_json::json!({ "action": action, "value": value }),
    );
}

#[tauri::command]
fn picker_select_station(app: tauri::AppHandle, station: serde_json::Value) {
    let _ = app.emit_to("main", "picker-play-station", station);
}

#[tauri::command]
fn picker_toggle_favorite(app: tauri::AppHandle, station: serde_json::Value) {
    let _ = app.emit_to("main", "picker-toggle-favorite", station);
}

#[tauri::command]
async fn set_always_on_top(
    window: tauri::WebviewWindow, 
    state: tauri::State<'_, AppState>, 
    enabled: bool
) -> Result<(), String> {
    // Simpan preferensi user
    let mut aot = state.is_aot_enabled.lock().unwrap();
    *aot = enabled;
    
    let _ = window.set_always_on_top(enabled);
    Ok(())
}





#[tauri::command]
async fn get_indonesia_stations(params: String) -> Result<Vec<models::Station>, String> {
    // Fetch directly from custom API with params
    match fetch::fetch_stations(&params).await {
        Ok(stations) => {
            let prepared = transform::prepare_stations(stations);
            Ok(prepared)
        }
        Err(e) => Err(e)
    }
}

#[tauri::command]
async fn get_cities() -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(12))
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| e.to_string())?;
    let res = client.get("https://radio-api.serat.us/?group=city")
        .send().await.map_err(|e| e.to_string())?;
    let json = res.json::<serde_json::Value>().await.map_err(|e| e.to_string())?;
    Ok(json)
}

#[tauri::command]
async fn detect_ip_location() -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(3))
        .timeout(std::time::Duration::from_secs(4))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client.get("http://ip-api.com/json/")
        .send().await.map_err(|e| e.to_string())?;
    let json = res.json::<serde_json::Value>().await.map_err(|e| e.to_string())?;
    Ok(json)
}

#[cfg(target_os = "windows")]
fn is_running_in_msix() -> bool {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentPackageFullName(
            package_full_name_length: *mut u32,
            package_full_name: *mut u16,
        ) -> i32;
    }
    let mut len: u32 = 0;
    let res = unsafe { GetCurrentPackageFullName(&mut len, std::ptr::null_mut()) };
    // ERROR_SUCCESS (0) or ERROR_INSUFFICIENT_BUFFER (122) indicates an MSIX package identity
    res == 0 || res == 122
}

#[cfg(not(target_os = "windows"))]
fn is_running_in_msix() -> bool {
    false
}

#[tauri::command]
fn is_store_build() -> bool {
    cfg!(feature = "store") || is_running_in_msix()
}

#[tauri::command]
async fn is_portable() -> Result<bool, String> {
    if is_store_build() {
        return Ok(false);
    }
    if let Ok(path) = std::env::current_exe() {
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            return Ok(name.to_lowercase().contains("portable"));
        }
    }
    Ok(false)
}

#[tauri::command]
async fn download_portable(url: String, filename: String) -> Result<String, String> {
    if is_store_build() {
        return Err("Updates are managed by Microsoft Store".to_string());
    }
    let client = reqwest::Client::new();
    let response = client.get(url).send().await.map_err(|e| e.to_string())?;
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;

    let mut exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
    exe_path.set_file_name(filename);

    std::fs::write(&exe_path, bytes).map_err(|e| e.to_string())?;

    Ok(exe_path.to_string_lossy().to_string())
}

#[cfg(target_os = "windows")]
fn set_aumid() {
    use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
    use windows::core::PCWSTR;
    let aumid: Vec<u16> = "com.radio.arch".encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(PCWSTR(aumid.as_ptr()));
    }
}

#[tauri::command]
fn update_tray_playback(app: tauri::AppHandle, state: tauri::State<'_, AppState>, playing: bool) {
    thumbbar::set_playing(&app, playing);
    let menu_lock = state.tray_menu.lock().unwrap();
    if let Some(menu) = menu_lock.as_ref() {
        // Cari menu item berdasarkan ID "play_pause"
        if let Some(item_kind) = menu.get("play_pause") {
            if let Some(item) = item_kind.as_icon_menuitem() {
                let text = if playing { "Pause" } else { "Play" };
                let icon_name = if playing { "pause.png" } else { "play.png" };
                
                let path = app.path().resource_dir().unwrap_or_default().join("icons").join(icon_name);
                let icon = if let Ok(img) = tauri::image::Image::from_path(path) {
                    Some(img)
                } else {
                    let fallback = app.path().resource_dir().unwrap_or_default().join("icons/32x32.png");
                    tauri::image::Image::from_path(fallback).ok()
                };
                
                let _ = item.set_icon(icon);
                let _ = item.set_text(text);
            }
        }
    }
}

#[cfg(desktop)]
fn global_shortcut_modifiers() -> tauri_plugin_global_shortcut::Modifiers {
    use tauri_plugin_global_shortcut::Modifiers;
    #[cfg(target_os = "macos")]
    {
        Modifiers::SUPER | Modifiers::ALT
    }
    #[cfg(not(target_os = "macos"))]
    {
        Modifiers::CONTROL | Modifiers::ALT
    }
}

#[cfg(target_os = "windows")]
fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg(target_os = "windows")]
fn ensure_windows_aumid_registered(app: &tauri::AppHandle) {
    use std::sync::Once;
    static REG_ONCE: Once = Once::new();
    REG_ONCE.call_once(|| {
        if is_running_in_msix() {
            return;
        }
        use windows::core::PCWSTR;
        use windows::Win32::System::Registry::{
            RegCloseKey, RegCreateKeyW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, REG_SZ,
        };

        let mut icon_path_str = String::new();
        if let Ok(dir) = app.path().app_local_data_dir() {
            let _ = std::fs::create_dir_all(&dir);
            let icon_path = dir.join("archradio-notif.png");
            if !icon_path.exists() {
                let _ = std::fs::write(&icon_path, include_bytes!("../icons/128x128.png"));
            }
            icon_path_str = icon_path.to_string_lossy().into_owned();
        }

        let to_wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };
        let subkey = to_wide(r"Software\Classes\AppUserModelId\com.radio.arch");
        let mut hkey = HKEY::default();
        unsafe {
            if RegCreateKeyW(HKEY_CURRENT_USER, PCWSTR(subkey.as_ptr()), &mut hkey).is_ok() {
                let set_str = |name: &str, val: &str| {
                    let wn = to_wide(name);
                    let wv = to_wide(val);
                    let bytes = std::slice::from_raw_parts(wv.as_ptr() as *const u8, wv.len() * 2);
                    let _ = RegSetValueExW(hkey, PCWSTR(wn.as_ptr()), 0, REG_SZ, Some(bytes));
                };
                set_str("DisplayName", "Arch Radio");
                set_str("IconBackgroundColor", "FF0C1222");
                if !icon_path_str.is_empty() {
                    set_str("IconUri", &icon_path_str);
                }
                let _ = RegCloseKey(hkey);
            }
        }
    });
}

#[tauri::command]
fn send_os_notification(app: tauri::AppHandle, title: String, body: String) {
    #[cfg(target_os = "windows")]
    {
        use windows::core::HSTRING;
        use windows::Data::Xml::Dom::XmlDocument;
        use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

        ensure_windows_aumid_registered(&app);

        let xml_str = format!(
            r#"<toast><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual></toast>"#,
            xml_escape(&title),
            xml_escape(&body)
        );

        let sent = (|| -> windows::core::Result<()> {
            let doc = XmlDocument::new()?;
            doc.LoadXml(&HSTRING::from(xml_str))?;
            let toast = ToastNotification::CreateToastNotification(&doc)?;
            let notifier = if is_running_in_msix() {
                ToastNotificationManager::CreateToastNotifier()?
            } else {
                ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from("com.radio.arch"))?
            };
            notifier.Show(&toast)?;
            Ok(())
        })();

        if sent.is_ok() {
            return;
        }
    }

    use tauri_plugin_notification::NotificationExt;
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
fn set_global_shortcuts(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut};
        let gs = app.global_shortcut();
        let _ = gs.unregister_all();

        if enabled {
            let mods = global_shortcut_modifiers();
            let shortcuts = [
                Shortcut::new(Some(mods), Code::KeyP),
                Shortcut::new(Some(mods), Code::ArrowRight),
                Shortcut::new(Some(mods), Code::ArrowLeft),
                Shortcut::new(Some(mods), Code::KeyR),
                Shortcut::new(Some(mods), Code::Digit1),
                Shortcut::new(Some(mods), Code::Digit2),
                Shortcut::new(Some(mods), Code::Digit3),
                Shortcut::new(Some(mods), Code::Digit4),
                Shortcut::new(Some(mods), Code::Digit5),
            ];
            for sc in shortcuts {
                // Ignore individual registration failure if another app already claimed a key
                let _ = gs.register(sc);
            }
        }
    }
    #[cfg(not(desktop))]
    let _ = (app, enabled);
    Ok(())
}

fn flush_saved_normal_pos(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        if let Some(window) = app.get_webview_window("main") {
            save_normal_pos_if_applicable(&window, &state);
        }
        if let Some(pos) = *state.last_normal_pos.lock().unwrap() {
            persist_normal_pos(app, pos);
        }
    }
}

fn graceful_quit(app: &tauri::AppHandle) {
    ducking::stop_monitor();
    discord_rpc::clear_presence();
    flush_saved_normal_pos(app);
    hide_picker_window(app);
    appbar::unregister_top_appbar();
    let was_recording = app.state::<recorder::RecorderState>().stop_if_active();
    if was_recording {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(150));
            app_clone.exit(0);
        });
    } else {
        app.exit(0);
    }
}

#[tauri::command]
async fn show_context_menu(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    current_mode: String,
    is_playing: bool,
    has_update: Option<bool>,
    update_version: Option<String>,
) -> Result<(), String> {
    let play_item = MenuItemBuilder::with_id("ctx_play_pause", if is_playing { "Pause" } else { "Play" })
        .build(&app)
        .map_err(|e| e.to_string())?;
    let prev_item = MenuItemBuilder::with_id("ctx_prev", "Previous")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let next_item = MenuItemBuilder::with_id("ctx_next", "Next")
        .build(&app)
        .map_err(|e| e.to_string())?;

    let mode_normal = CheckMenuItemBuilder::with_id("ctx_mode_normal", "Normal")
        .checked(current_mode == "normal")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let mode_topbar = CheckMenuItemBuilder::with_id("ctx_mode_topbar", "Top Bar")
        .checked(current_mode == "topbar")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let mode_island = CheckMenuItemBuilder::with_id("ctx_mode_island", "Dynamic Island")
        .checked(current_mode == "island")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let mode_compact = CheckMenuItemBuilder::with_id("ctx_mode_compact", "Compact")
        .checked(current_mode == "compact")
        .build(&app)
        .map_err(|e| e.to_string())?;

    let mode_submenu = SubmenuBuilder::new(&app, "Mode")
        .items(&[&mode_normal, &mode_topbar, &mode_island, &mode_compact])
        .build()
        .map_err(|e| e.to_string())?;

    let settings_item = MenuItemBuilder::with_id("ctx_settings", "Settings")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let about_label = if has_update.unwrap_or(false) {
        match update_version.as_deref() {
            Some(v) if !v.is_empty() => format!("About  ★ v{}", v),
            _ => "About  ★ Update".to_string(),
        }
    } else {
        "About".to_string()
    };
    let about_item = MenuItemBuilder::with_id("ctx_about", about_label)
        .build(&app)
        .map_err(|e| e.to_string())?;
    let hide_item = MenuItemBuilder::with_id("ctx_hide", "Hide to Tray")
        .build(&app)
        .map_err(|e| e.to_string())?;
    let quit_item = MenuItemBuilder::with_id("ctx_quit", "Quit")
        .build(&app)
        .map_err(|e| e.to_string())?;

    let sep1 = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;
    let sep2 = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;

    let menu = Menu::with_items(
        &app,
        &[
            &play_item,
            &prev_item,
            &next_item,
            &sep1,
            &mode_submenu,
            &sep2,
            &settings_item,
            &about_item,
            &hide_item,
            &quit_item,
        ],
    )
    .map_err(|e| e.to_string())?;

    window.popup_menu(&menu).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_autostart_enabled(app: tauri::AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart_enabled(app: tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable().map_err(|e| e.to_string())?;
    } else {
        mgr.disable().map_err(|e| e.to_string())?;
    }
    Ok(mgr.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") && !url.starts_with("ms-windows-store://pdp/") {
        return Err("Only http/https/store URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    graceful_quit(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    {
        // Ensure the shared WebView2 environment always permits Auto-Play on Launch
        // (both in MSI/EXE and Microsoft Store MSIX builds)
        let extra = "--disable-features=HardwareMediaKeyHandling --autoplay-policy=no-user-gesture-required";
        match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
            Ok(existing) if !existing.contains("--autoplay-policy=no-user-gesture-required") => {
                std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", format!("{} {}", existing, extra));
            }
            Err(_) => {
                std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", extra);
            }
            _ => {}
        }
        if !is_running_in_msix() {
            set_aumid();
        }
    }
    
    let builder = tauri::Builder::default()
        .manage(AppState { 
            last_normal_pos: Mutex::new(None),
            is_aot_enabled: Mutex::new(false),
            tray_menu: Mutex::new(None),
            last_picker_open: Mutex::new(None),
            last_picker_hide: Mutex::new(None),
            picker_mode: Mutex::new("stations".to_string()),
            mode_seq: Arc::new(AtomicU64::new(0)),
        })
        .manage(recorder::RecorderState::new())

        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec![])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_geolocation::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["main", "picker"])
                .build(),
        );

    #[cfg(not(feature = "store"))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            fetch_metadata, 
            update_tray_tooltip, 
            set_window_mode,
            set_widget_mode, 
            set_always_on_top,
            proxy_get,
            update_tray_playback,
            set_island_mode,
            set_island_expanded,
            set_island_state,
            set_topbar_mode,
            toggle_station_picker,
            toggle_topbar_menu,
            picker_menu_action,
            toggle_viz_picker,
            picker_viz_action,
            picker_select_station,
            picker_toggle_favorite,

            resolve_url,
            get_indonesia_stations,
            get_cities,
            detect_ip_location,
            is_store_build,
            is_portable,
            download_portable,
            smtc::update_smtc_metadata,
            smtc::update_smtc_status,
            recorder::start_recording,
            recorder::stop_recording,
            recorder::save_recording_bytes,
            recorder::open_recordings_folder,
            recorder::export_favorites_file,
            presets::list_milk_presets,
            presets::open_presets_folder,
            set_global_shortcuts,
            send_os_notification,
            show_context_menu,
            get_autostart_enabled,
            set_autostart_enabled,
            open_external_url,
            ducking::set_audio_ducking_monitor,
            ducking::is_audio_ducking_supported,
            discord_rpc::set_discord_rpc,
            discord_rpc::has_builtin_discord_client_id,
            quit_app
        ])
        .on_menu_event(|app, event| match event.id.as_ref() {
            "ctx_play_pause" => { let _ = app.emit("tray-play-pause", ()); }
            "ctx_prev" => { let _ = app.emit("tray-prev", ()); }
            "ctx_next" => { let _ = app.emit("tray-next", ()); }
            "ctx_mode_normal" => { let _ = app.emit("ctx-set-mode", "normal"); }
            "ctx_mode_topbar" => { let _ = app.emit("ctx-set-mode", "topbar"); }
            "ctx_mode_island" => { let _ = app.emit("ctx-set-mode", "island"); }
            "ctx_mode_compact" => { let _ = app.emit("ctx-set-mode", "compact"); }
            "ctx_settings" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
                let _ = app.emit("ctx-open-settings", ());
            }
            "ctx_about" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
                let _ = app.emit("ctx-open-about", ());
            }
            "ctx_hide" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            "ctx_quit" => graceful_quit(app),
            _ => {}
        })
        .setup(|app| {
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{Code, ShortcutState};
                let mods = global_shortcut_modifiers();
                let _ = app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app, shortcut, event| {
                            if event.state != ShortcutState::Pressed {
                                return;
                            }
                            if shortcut.matches(mods, Code::KeyP) {
                                let _ = app.emit("tray-play-pause", ());
                            } else if shortcut.matches(mods, Code::ArrowRight) {
                                let _ = app.emit("tray-next", ());
                            } else if shortcut.matches(mods, Code::ArrowLeft) {
                                let _ = app.emit("tray-prev", ());
                            } else if shortcut.matches(mods, Code::KeyR) {
                                if let Some(window) = app.get_webview_window("main") {
                                    if window.is_visible().unwrap_or(false) {
                                        let _ = window.hide();
                                    } else {
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                    }
                                }
                            } else if shortcut.matches(mods, Code::Digit1) {
                                let _ = app.emit("tray-preset", 1u8);
                            } else if shortcut.matches(mods, Code::Digit2) {
                                let _ = app.emit("tray-preset", 2u8);
                            } else if shortcut.matches(mods, Code::Digit3) {
                                let _ = app.emit("tray-preset", 3u8);
                            } else if shortcut.matches(mods, Code::Digit4) {
                                let _ = app.emit("tray-preset", 4u8);
                            } else if shortcut.matches(mods, Code::Digit5) {
                                let _ = app.emit("tray-preset", 5u8);
                            }
                        })
                        .build(),
                );
            }
            // Fungsi pembantu untuk memuat ikon dari folder icons
            let load_icon = |app: &tauri::App, name: &str| -> Option<tauri::image::Image> {
                let path = app.path().resource_dir().ok()?.join("icons").join(name);
                if let Ok(img) = tauri::image::Image::from_path(path) {
                    Some(img)
                } else {
                    // Jika tidak ketemu (misal play.png belum ada), gunakan ikon logo sebagai cadangan
                    let fallback_path = app.path().resource_dir().ok()?.join("icons/32x32.png");
                    tauri::image::Image::from_path(fallback_path).ok()
                }
            };

            // Fungsi pembantu untuk membuat IconMenuItem dengan aman
            let build_item = |app: &tauri::App, id: &str, text: &str, icon: Option<tauri::image::Image>| -> tauri::Result<IconMenuItem<tauri::Wry>> {
                let mut builder = IconMenuItemBuilder::with_id(id, text);
                if let Some(img) = icon {
                    builder = builder.icon(img);
                }
                builder.build(app)
            };

            // Memuat ikon masing-masing
            let quit_i = build_item(app, "quit", "Quit", load_icon(app, "quit.png"))?;
            let show_i = build_item(app, "show", "Show Window", load_icon(app, "show.png"))?;
            let play_i = build_item(app, "play_pause", "Play", load_icon(app, "play.png"))?;
            let next_i = build_item(app, "next", "Next", load_icon(app, "next.png"))?;
            let prev_i = build_item(app, "prev", "Previous", load_icon(app, "prev.png"))?;

            let tray_mode_normal = MenuItemBuilder::with_id("tray_mode_normal", "Normal").build(app)?;
            let tray_mode_topbar = MenuItemBuilder::with_id("tray_mode_topbar", "Top Bar").build(app)?;
            let tray_mode_island = MenuItemBuilder::with_id("tray_mode_island", "Dynamic Island").build(app)?;
            let tray_mode_compact = MenuItemBuilder::with_id("tray_mode_compact", "Compact").build(app)?;
            let tray_mode_sub = SubmenuBuilder::new(app, "Mode")
                .items(&[&tray_mode_normal, &tray_mode_topbar, &tray_mode_island, &tray_mode_compact])
                .build()?;

            let header_i = build_item(app, "header", "Arch Radio", load_icon(app, "32x32.png"))?;

            let menu = Menu::with_items(app, &[
                &header_i,
                &PredefinedMenuItem::separator(app)?,
                &play_i,
                &prev_i,
                &next_i,
                &PredefinedMenuItem::separator(app)?,
                &tray_mode_sub,
                &show_i,
                &PredefinedMenuItem::separator(app)?,
                &quit_i
            ])?;

            // Simpan menu di State agar bisa diupdate nanti
            let state = app.state::<AppState>();
            *state.tray_menu.lock().unwrap() = Some(menu.clone());

            let _tray = TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => graceful_quit(app),
                    "show" => if let Some(window) = app.get_webview_window("main") {
                        let _ = window.unminimize();
                        let _ = window.show();
                        let _ = window.set_focus();
                    },
                    "play_pause" => { let _ = app.emit("tray-play-pause", ()); },
                    "next" => { let _ = app.emit("tray-next", ()); },
                    "prev" => { let _ = app.emit("tray-prev", ()); },
                    "tray_mode_normal" | "tray_mode_topbar" | "tray_mode_island" | "tray_mode_compact" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                        let mode = match event.id.as_ref() {
                            "tray_mode_topbar" => "topbar",
                            "tray_mode_island" => "island",
                            "tray_mode_compact" => "compact",
                            _ => "normal",
                        };
                        let _ = app.emit("ctx-set-mode", mode);
                    },
                    _ => {}
                })
                .build(app)?;
            
            #[cfg(target_os = "windows")]
            smtc::init_smtc(app.handle().clone());

            // FIX: Always open visible in Normal frameless window on fresh startup,
            // restoring the last saved Normal window position (or centering on first run)
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_decorations(false);
                let _ = window.set_shadow(false);
                let _ = window.set_skip_taskbar(false);
                let _ = window.set_resizable(false);

                let size = window.outer_size().unwrap_or_default();
                let scale = window.scale_factor().unwrap_or(1.0);
                let logical_h = size.height as f64 / scale.max(0.5);
                if logical_h < 400.0 {
                    let _ = window.set_size(tauri::LogicalSize::new(340.0, 580.0));
                    let _ = window.set_always_on_top(false);
                }

                let persisted_pos = load_persisted_normal_pos(app.handle());
                if let Some(pos) = persisted_pos {
                    *state.last_normal_pos.lock().unwrap() = Some(pos);
                    if is_pos_visible_on_any_monitor(&window, pos) {
                        let _ = window.set_position(pos);
                    } else {
                        let _ = window.center();
                    }
                } else {
                    let _ = window.center();
                }

                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
                apply_native_glass(&window, 24.0);
                thumbbar::init(app.handle());

                // Track Normal window position on move and persist on close/destroy
                let app_for_main = app.handle().clone();
                let win_for_main = window.clone();
                window.on_window_event(move |event| match event {
                    tauri::WindowEvent::Moved(pos) => {
                        if pos.x <= -10000 || pos.y <= -10000 || win_for_main.is_minimized().unwrap_or(false) {
                            return;
                        }
                        if let (Ok(sz), Ok(sc)) = (win_for_main.outer_size(), win_for_main.scale_factor()) {
                            let lh = sz.height as f64 / sc.max(0.5);
                            let lw = sz.width as f64 / sc.max(0.5);
                            if lh >= 400.0 && lw <= 500.0 {
                                if let Some(st) = app_for_main.try_state::<AppState>() {
                                    *st.last_normal_pos.lock().unwrap() = Some(*pos);
                                }
                            }
                        }
                    }
                    tauri::WindowEvent::Focused(false)
                    | tauri::WindowEvent::CloseRequested { .. }
                    | tauri::WindowEvent::Destroyed => {
                        flush_saved_normal_pos(&app_for_main);
                    }
                    _ => {}
                });
            }

            if let Some(picker) = app.get_webview_window("picker") {
                let _ = picker.set_decorations(false);
                let _ = picker.set_shadow(false);
                let _ = picker.set_skip_taskbar(true);
                let _ = picker.set_always_on_top(true);
                let _ = picker.hide();

                let app_for_ev = app.handle().clone();
                let picker_for_ev = picker.clone();
                picker.on_window_event(move |event| {
                    if let tauri::WindowEvent::Focused(false) = event {
                        if let Some(st) = app_for_ev.try_state::<AppState>() {
                            if let Some(opened_at) = *st.last_picker_open.lock().unwrap() {
                                if opened_at.elapsed() < std::time::Duration::from_millis(700) {
                                    return;
                                }
                            }
                        }
                        if picker_for_ev.is_visible().unwrap_or(false) {
                            hide_picker_window(&app_for_ev);
                        }
                    }
                });
            }

            Ok(())


        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. } = event {
                flush_saved_normal_pos(app_handle);
                appbar::unregister_top_appbar();
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                if let Some(window) = app_handle.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = app_handle;
        });
}
