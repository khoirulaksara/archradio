#[cfg(target_os = "windows")]
mod imp {
    use std::sync::Mutex;
    use tauri::WebviewWindow;
    use windows::core::w;
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::UI::Shell::{
        SHAppBarMessage, ABE_TOP, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, GetSystemMetrics, SetWindowPos, HWND_NOTOPMOST,
        HWND_TOPMOST, SM_CXSCREEN, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW, WM_USER,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
    };

    // Dedicated invisible dummy HWND that owns the Win32 AppBar reservation.
    // Keeping SHAppBarMessage off the main WebView2 HWND ensures the main window
    // can ALWAYS resize freely back to Normal / Compact / Dynamic Island!
    static APPBAR_DUMMY_HWND: Mutex<Option<isize>> = Mutex::new(None);

    pub fn force_window_bounds(
        window: &WebviewWindow,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        always_on_top: bool,
    ) {
        if let Ok(hwnd_val) = window.hwnd() {
            let z = if always_on_top { HWND_TOPMOST } else { HWND_NOTOPMOST };
            unsafe {
                let _ = SetWindowPos(
                    HWND(hwnd_val.0 as isize),
                    z,
                    x,
                    y,
                    w.max(1),
                    h.max(1),
                    SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
        }
    }

    pub fn unregister_top_appbar() {
        let mut guard = APPBAR_DUMMY_HWND.lock().unwrap();
        if let Some(raw_hwnd) = guard.take() {
            let hwnd = HWND(raw_hwnd);
            let mut abd = APPBARDATA {
                cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                hWnd: hwnd,
                ..Default::default()
            };
            unsafe {
                SHAppBarMessage(ABM_REMOVE, &mut abd);
                let _ = DestroyWindow(hwnd);
            }
        }
    }

    pub fn unregister_top_appbar_for(_window: &WebviewWindow) {
        unregister_top_appbar();
    }

    pub fn register_top_appbar(window: &WebviewWindow, logical_height: f64) -> Result<(), String> {
        unregister_top_appbar();

        let (mon_x, mon_y, screen_w, scale_factor) = if let Ok(Some(monitor)) = window.primary_monitor() {
            let pos = monitor.position();
            let size = monitor.size();
            (pos.x, pos.y, size.width as i32, monitor.scale_factor())
        } else {
            let w = unsafe { GetSystemMetrics(SM_CXSCREEN) };
            (0, 0, w, 1.0)
        };

        let bar_h = (logical_height * scale_factor).round() as i32;

        // Create an invisible tool window strictly to hold the Win32 AppBar desktop reservation
        let dummy_hwnd = unsafe {
            CreateWindowExW(
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                w!("STATIC"),
                w!("ArchRadioAppBar"),
                WS_POPUP,
                mon_x,
                mon_y,
                screen_w,
                bar_h,
                None,
                None,
                None,
                None,
            )
        };

        let mut target_left = mon_x;
        let mut target_top = mon_y;
        let mut target_w = screen_w.max(100) as u32;
        let mut target_h = bar_h.max(24) as u32;

        if dummy_hwnd.0 != 0 {
            let mut abd = APPBARDATA {
                cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                hWnd: dummy_hwnd,
                uCallbackMessage: WM_USER + 101,
                uEdge: ABE_TOP,
                rc: RECT {
                    left: mon_x,
                    top: mon_y,
                    right: mon_x + screen_w,
                    bottom: mon_y + bar_h,
                },
                ..Default::default()
            };

            unsafe {
                SHAppBarMessage(ABM_NEW, &mut abd);
                SHAppBarMessage(ABM_QUERYPOS, &mut abd);
                abd.rc.bottom = abd.rc.top + bar_h;
                SHAppBarMessage(ABM_SETPOS, &mut abd);
            }

            target_left = abd.rc.left;
            target_top = abd.rc.top;
            target_w = (abd.rc.right - abd.rc.left).max(100) as u32;
            target_h = (abd.rc.bottom - abd.rc.top).max(24) as u32;

            *APPBAR_DUMMY_HWND.lock().unwrap() = Some(dummy_hwnd.0);
        }

        // Position main window cleanly WITHOUT registering main HWND as an AppBar
        let _ = window.unmaximize();
        let _ = window.set_decorations(false);
        let _ = window.set_shadow(false);
        let _ = window.set_skip_taskbar(true);
        let _ = window.set_always_on_top(true);
        let _ = window.set_size(tauri::PhysicalSize::new(target_w, target_h));
        let _ = window.set_position(tauri::PhysicalPosition::new(target_left, target_top));

        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use tauri::WebviewWindow;

    pub fn unregister_top_appbar() {}

    pub fn unregister_top_appbar_for(_window: &WebviewWindow) {}

    pub fn force_window_bounds(
        _window: &WebviewWindow,
        _x: i32,
        _y: i32,
        _w: i32,
        _h: i32,
        _always_on_top: bool,
    ) {
    }

    pub fn register_top_appbar(window: &WebviewWindow, logical_height: f64) -> Result<(), String> {
        if let Ok(Some(monitor)) = window.primary_monitor() {
            let work_area = monitor.work_area();
            let scale_factor = monitor.scale_factor();
            let bar_h = (logical_height * scale_factor).round() as u32;

            let _ = window.set_decorations(false);
            let _ = window.set_shadow(false);
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_always_on_top(true);
            let _ = window.set_size(tauri::PhysicalSize::new(work_area.size.width, bar_h));
            let _ = window.set_position(tauri::PhysicalPosition::new(
                work_area.position.x,
                work_area.position.y,
            ));
        }
        Ok(())
    }
}

pub fn register_top_appbar(window: &tauri::WebviewWindow, logical_height: f64) -> Result<(), String> {
    imp::register_top_appbar(window, logical_height)
}

pub fn unregister_top_appbar() {
    imp::unregister_top_appbar();
}

pub fn unregister_top_appbar_for(window: &tauri::WebviewWindow) {
    imp::unregister_top_appbar_for(window);
}

pub fn force_window_bounds(
    window: &tauri::WebviewWindow,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    always_on_top: bool,
) {
    imp::force_window_bounds(window, x, y, w, h, always_on_top);
}
