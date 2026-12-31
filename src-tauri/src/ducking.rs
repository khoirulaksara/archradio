// Smart Audio Ducking Monitor (Windows WASAPI)
// Detects audible output from other desktop apps (Zoom, Meet, YouTube, Discord, etc.)
// while excluding Arch Radio's own process tree (including child WebView2 audio processes).

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter};

static MONITOR_ENABLED: AtomicBool = AtomicBool::new(false);
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "windows")]
fn collect_own_process_tree(root_pid: u32) -> std::collections::HashSet<u32> {
    use std::collections::{HashMap, HashSet};
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let mut own = HashSet::new();
    own.insert(root_pid);

    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return own;
        };
        let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                children
                    .entry(entry.th32ParentProcessID)
                    .or_default()
                    .push(entry.th32ProcessID);
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);

        let mut stack = vec![root_pid];
        while let Some(pid) = stack.pop() {
            if let Some(kids) = children.get(&pid) {
                for &kid in kids {
                    if own.insert(kid) {
                        stack.push(kid);
                    }
                }
            }
        }
    }
    own
}

#[cfg(target_os = "windows")]
fn is_other_app_playing_audio(root_pid: u32) -> bool {
    use windows::core::ComInterface;
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2,
        IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

    unsafe {
        let Ok(enumerator) =
            CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return false;
        };
        let Ok(device) = enumerator.GetDefaultAudioEndpoint(eRender, eConsole) else {
            return false;
        };
        let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
            return false;
        };
        let Ok(session_enum) = manager.GetSessionEnumerator() else {
            return false;
        };
        let Ok(count) = session_enum.GetCount() else {
            return false;
        };

        let own_pids = collect_own_process_tree(root_pid);

        for i in 0..count {
            let Ok(ctrl) = session_enum.GetSession(i) else {
                continue;
            };
            let Ok(state) = ctrl.GetState() else {
                continue;
            };
            if state != AudioSessionStateActive {
                continue;
            }
            let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                continue;
            };
            let Ok(pid) = ctrl2.GetProcessId() else {
                continue;
            };
            if pid == 0 || own_pids.contains(&pid) {
                continue;
            }
            // Only duck when the other session is genuinely producing audible output
            if let Ok(meter) = ctrl.cast::<IAudioMeterInformation>() {
                if let Ok(peak) = meter.GetPeakValue() {
                    if peak > 0.008 {
                        return true;
                    }
                }
            }
        }
    }
    false
}

#[cfg(target_os = "windows")]
fn start_monitor_thread(app: AppHandle) {
    if MONITOR_RUNNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }

    std::thread::spawn(move || {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

        let com_ok = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
        let our_pid = std::process::id();
        let mut is_ducked = false;
        let mut quiet_ticks: u8 = 0;

        while MONITOR_ENABLED.load(Ordering::SeqCst) {
            let other_active = is_other_app_playing_audio(our_pid);
            if other_active {
                quiet_ticks = 0;
                if !is_ducked {
                    is_ducked = true;
                    let _ = app.emit("audio-duck-state", true);
                }
            } else if is_ducked {
                quiet_ticks = quiet_ticks.saturating_add(1);
                // Wait ~2s of silence before restoring so pauses in speech don't pump volume
                if quiet_ticks >= 3 {
                    is_ducked = false;
                    quiet_ticks = 0;
                    let _ = app.emit("audio-duck-state", false);
                }
            }

            std::thread::sleep(std::time::Duration::from_millis(650));
        }

        if is_ducked {
            let _ = app.emit("audio-duck-state", false);
        }
        if com_ok {
            unsafe { CoUninitialize() };
        }
        MONITOR_RUNNING.store(false, Ordering::SeqCst);
    });
}

#[tauri::command]
pub fn set_audio_ducking_monitor(app: AppHandle, enabled: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        MONITOR_ENABLED.store(enabled, Ordering::SeqCst);
        if enabled {
            start_monitor_thread(app);
        } else {
            let _ = app.emit("audio-duck-state", false);
        }
        true
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, enabled);
        false
    }
}

#[tauri::command]
pub fn is_audio_ducking_supported() -> bool {
    cfg!(target_os = "windows")
}

pub fn stop_monitor() {
    MONITOR_ENABLED.store(false, Ordering::SeqCst);
}
