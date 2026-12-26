#[cfg(target_os = "windows")]
mod imp {
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::{Mutex, OnceLock};
    use tauri::{AppHandle, Emitter, Manager};
    use windows::core::w;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        CreateBitmap, CreateDIBSection, DeleteObject, BITMAPINFO, BITMAPINFOHEADER,
        DIB_RGB_COLORS,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        DefSubclassProc, ITaskbarList3, SetWindowSubclass, TaskbarList, THBF_ENABLED, THB_FLAGS,
        THB_ICON, THB_TOOLTIP, THBN_CLICKED, THUMBBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, RegisterWindowMessageW, HICON, ICONINFO, WM_COMMAND,
    };

    const SUBCLASS_ID: usize = 0xA2C4;
    const BTN_PREV: u32 = 1001;
    const BTN_PLAY_PAUSE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;

    struct ThumbIcons {
        prev: isize,
        play: isize,
        pause: isize,
        next: isize,
    }

    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    static ICONS: OnceLock<ThumbIcons> = OnceLock::new();
    static TASKBAR_CREATED_MSG: AtomicU32 = AtomicU32::new(0);
    static IS_PLAYING: AtomicBool = AtomicBool::new(false);
    static BUTTONS_ADDED: AtomicBool = AtomicBool::new(false);
    static MAIN_HWND: Mutex<Option<isize>> = Mutex::new(None);

    fn encode_tooltip(text: &str) -> [u16; 260] {
        let mut buf = [0u16; 260];
        for (i, ch) in text.encode_utf16().take(259).enumerate() {
            buf[i] = ch;
        }
        buf
    }

    // Create a crisp 24x24 32-bit RGBA HICON directly in memory (zero external icon assets)
    fn make_rgba_icon<F: Fn(f32, f32) -> f32>(coverage: F) -> isize {
        const SIZE: i32 = 24;
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: SIZE,
                biHeight: -SIZE, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: 0, // BI_RGB
                ..Default::default()
            },
            ..Default::default()
        };

        unsafe {
            let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
            let Ok(hbm_color) = CreateDIBSection(None, &bmi, DIB_RGB_COLORS, &mut bits, None, 0)
            else {
                return 0;
            };
            if bits.is_null() {
                let _ = DeleteObject(hbm_color);
                return 0;
            }

            let slice =
                std::slice::from_raw_parts_mut(bits as *mut u8, (SIZE * SIZE * 4) as usize);

            // 2x2 supersampling for crisp anti-aliased edges on dark/light taskbar
            for y in 0..SIZE {
                for x in 0..SIZE {
                    let mut acc = 0.0f32;
                    for sy in [0.25f32, 0.75f32] {
                        for sx in [0.25f32, 0.75f32] {
                            let nx = (x as f32 + sx) / (SIZE as f32);
                            let ny = (y as f32 + sy) / (SIZE as f32);
                            acc += coverage(nx, ny).clamp(0.0, 1.0);
                        }
                    }
                    let alpha = (acc * 0.25).clamp(0.0, 1.0);
                    let a = (alpha * 255.0).round() as u8;
                    // Premultiplied BGRA pure crisp white (#F8FAFC)
                    let idx = ((y * SIZE + x) * 4) as usize;
                    slice[idx] = a; // B
                    slice[idx + 1] = a; // G
                    slice[idx + 2] = a; // R
                    slice[idx + 3] = a; // A
                }
            }

            let hbm_mask = CreateBitmap(SIZE, SIZE, 1, 1, None);
            let ii = ICONINFO {
                fIcon: BOOL(1),
                xHotspot: 0,
                yHotspot: 0,
                hbmMask: hbm_mask,
                hbmColor: hbm_color,
            };
            let hicon = CreateIconIndirect(&ii).map(|h| h.0).unwrap_or(0);
            let _ = DeleteObject(hbm_color);
            let _ = DeleteObject(hbm_mask);
            hicon
        }
    }

    fn get_icons() -> &'static ThumbIcons {
        ICONS.get_or_init(|| {
            // Previous: vertical bar on left + left-pointing triangle
            let prev = make_rgba_icon(|x, y| {
                let in_bar = (0.18..=0.29).contains(&x) && (0.20..=0.80).contains(&y);
                let in_tri = if (0.31..=0.82).contains(&x) {
                    let t = (x - 0.31) / 0.51;
                    let half = t * 0.30;
                    (y - 0.50).abs() <= half
                } else {
                    false
                };
                if in_bar || in_tri { 1.0 } else { 0.0 }
            });

            // Play: right-pointing triangle
            let play = make_rgba_icon(|x, y| {
                if (0.26..=0.80).contains(&x) {
                    let t = 1.0 - (x - 0.26) / 0.54;
                    let half = t * 0.32;
                    if (y - 0.50).abs() <= half { 1.0 } else { 0.0 }
                } else {
                    0.0
                }
            });

            // Pause: two clean vertical bars
            let pause = make_rgba_icon(|x, y| {
                let in_y = (0.20..=0.80).contains(&y);
                let left_bar = (0.24..=0.41).contains(&x);
                let right_bar = (0.59..=0.76).contains(&x);
                if in_y && (left_bar || right_bar) { 1.0 } else { 0.0 }
            });

            // Next: right-pointing triangle + vertical bar on right
            let next = make_rgba_icon(|x, y| {
                let in_bar = (0.71..=0.82).contains(&x) && (0.20..=0.80).contains(&y);
                let in_tri = if (0.18..=0.69).contains(&x) {
                    let t = 1.0 - (x - 0.18) / 0.51;
                    let half = t * 0.30;
                    (y - 0.50).abs() <= half
                } else {
                    false
                };
                if in_bar || in_tri { 1.0 } else { 0.0 }
            });

            ThumbIcons {
                prev,
                play,
                pause,
                next,
            }
        })
    }

    fn build_buttons(playing: bool) -> [THUMBBUTTON; 3] {
        let icons = get_icons();
        let mask = THB_ICON | THB_TOOLTIP | THB_FLAGS;
        let play_icon = if playing { icons.pause } else { icons.play };
        let play_tip = if playing { "Pause" } else { "Play" };

        [
            THUMBBUTTON {
                dwMask: mask,
                iId: BTN_PREV,
                hIcon: HICON(icons.prev),
                szTip: encode_tooltip("Previous"),
                dwFlags: THBF_ENABLED,
                ..Default::default()
            },
            THUMBBUTTON {
                dwMask: mask,
                iId: BTN_PLAY_PAUSE,
                hIcon: HICON(play_icon),
                szTip: encode_tooltip(play_tip),
                dwFlags: THBF_ENABLED,
                ..Default::default()
            },
            THUMBBUTTON {
                dwMask: mask,
                iId: BTN_NEXT,
                hIcon: HICON(icons.next),
                szTip: encode_tooltip("Next"),
                dwFlags: THBF_ENABLED,
                ..Default::default()
            },
        ]
    }

    fn apply_buttons_on_main_thread(hwnd: HWND, force_add: bool) {
        let playing = IS_PLAYING.load(Ordering::Relaxed);
        let buttons = build_buttons(playing);

        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let Ok(tb): windows::core::Result<ITaskbarList3> =
                CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER)
            else {
                return;
            };
            if tb.HrInit().is_err() {
                return;
            }

            if force_add || !BUTTONS_ADDED.load(Ordering::Relaxed) {
                if tb.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    BUTTONS_ADDED.store(true, Ordering::Relaxed);
                } else {
                    let _ = tb.ThumbBarUpdateButtons(hwnd, &buttons);
                }
            } else if tb.ThumbBarUpdateButtons(hwnd, &buttons).is_err() {
                if tb.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    BUTTONS_ADDED.store(true, Ordering::Relaxed);
                }
            }
        }
    }

    unsafe extern "system" fn thumbbar_subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _uid_subclass: usize,
        _ref_data: usize,
    ) -> LRESULT {
        let tb_msg = TASKBAR_CREATED_MSG.load(Ordering::Relaxed);
        if tb_msg != 0 && msg == tb_msg {
            BUTTONS_ADDED.store(false, Ordering::Relaxed);
            apply_buttons_on_main_thread(hwnd, true);
        } else if msg == WM_COMMAND {
            let hi = ((wparam.0 >> 16) & 0xFFFF) as u32;
            let lo = (wparam.0 & 0xFFFF) as u32;
            if hi == THBN_CLICKED {
                if let Some(app) = APP_HANDLE.get() {
                    match lo {
                        BTN_PREV => {
                            let _ = app.emit("tray-prev", ());
                        }
                        BTN_PLAY_PAUSE => {
                            let _ = app.emit("tray-play-pause", ());
                        }
                        BTN_NEXT => {
                            let _ = app.emit("tray-next", ());
                        }
                        _ => {}
                    }
                }
                return LRESULT(0);
            }
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    pub fn init(app: &AppHandle) {
        let _ = APP_HANDLE.set(app.clone());
        let Some(window) = app.get_webview_window("main") else {
            return;
        };

        let msg_id = unsafe { RegisterWindowMessageW(w!("TaskbarButtonCreated")) };
        TASKBAR_CREATED_MSG.store(msg_id, Ordering::Relaxed);

        let win_c = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Ok(hwnd_val) = win_c.hwnd() {
                let hwnd = HWND(hwnd_val.0 as isize);
                *MAIN_HWND.lock().unwrap() = Some(hwnd.0);
                unsafe {
                    let _ = SetWindowSubclass(hwnd, Some(thumbbar_subclass_proc), SUBCLASS_ID, 0);
                }
                apply_buttons_on_main_thread(hwnd, true);
            }
        });
    }

    pub fn set_playing(app: &AppHandle, playing: bool) {
        IS_PLAYING.store(playing, Ordering::Relaxed);
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let _ = window.run_on_main_thread(move || {
            if let Some(raw) = *MAIN_HWND.lock().unwrap() {
                apply_buttons_on_main_thread(HWND(raw), false);
            }
        });
    }

    pub fn refresh(app: &AppHandle) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let _ = window.run_on_main_thread(move || {
            if let Some(raw) = *MAIN_HWND.lock().unwrap() {
                apply_buttons_on_main_thread(HWND(raw), false);
            }
        });
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use tauri::AppHandle;
    pub fn init(_app: &AppHandle) {}
    pub fn set_playing(_app: &AppHandle, _playing: bool) {}
    pub fn refresh(_app: &AppHandle) {}
}

pub use imp::{init, refresh, set_playing};
