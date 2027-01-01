// Arch Radio - Pure Rust Discord Rich Presence IPC (Zero External Crates)
// Connects over Windows Named Pipe (\\.\pipe\discord-ipc-0..9) or macOS/Unix Socket.

use std::io::{Read, Write};
use std::sync::{mpsc, OnceLock};

/// Built-in Discord Application Client ID (18-digit snowflake from discord.com/developers/applications).
/// Can be set at compile time via ARCHRADIO_DISCORD_CLIENT_ID env var, pasted here directly,
/// or provided by the user in Settings -> General -> Discord Rich Presence.
pub const BUILTIN_CLIENT_ID: &str = match option_env!("ARCHRADIO_DISCORD_CLIENT_ID") {
    Some(id) => id,
    None => "1500107602099572797",
};

enum RpcCommand {
    Update {
        client_id: String,
        details: String,
        state: String,
        large_image: Option<String>,
        large_text: Option<String>,
        start_timestamp: Option<u64>,
    },
    Clear,
}

static RPC_TX: OnceLock<mpsc::Sender<RpcCommand>> = OnceLock::new();

#[cfg(target_os = "windows")]
struct IpcSocket {
    file: std::fs::File,
}

#[cfg(target_os = "windows")]
impl IpcSocket {
    fn connect() -> Option<Self> {
        for i in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{}", i);
            if let Ok(file) = std::fs::OpenOptions::new().read(true).write(true).open(&path) {
                return Some(Self { file });
            }
        }
        None
    }

    fn write_frame(&mut self, opcode: u32, payload: &str) -> std::io::Result<()> {
        let bytes = payload.as_bytes();
        let mut buf = Vec::with_capacity(8 + bytes.len());
        buf.extend_from_slice(&opcode.to_le_bytes());
        buf.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        buf.extend_from_slice(bytes);
        self.file.write_all(&buf)?;
        self.file.flush()
    }

    fn read_frame(&mut self) -> std::io::Result<(u32, String)> {
        let mut header = [0u8; 8];
        self.file.read_exact(&mut header)?;
        let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        if len > 256 * 1024 {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "Frame too large"));
        }
        let mut body = vec![0u8; len];
        self.file.read_exact(&mut body)?;
        Ok((op, String::from_utf8_lossy(&body).into_owned()))
    }
}

#[cfg(not(target_os = "windows"))]
struct IpcSocket {
    stream: std::os::unix::net::UnixStream,
}

#[cfg(not(target_os = "windows"))]
impl IpcSocket {
    fn connect() -> Option<Self> {
        let mut dirs: Vec<String> = Vec::new();
        for key in ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"] {
            if let Ok(v) = std::env::var(key) {
                if !v.is_empty() {
                    dirs.push(v);
                }
            }
        }
        dirs.push("/tmp".to_string());

        for dir in dirs {
            let trimmed = dir.trim_end_matches('/');
            for i in 0..10 {
                let path = format!("{}/discord-ipc-{}", trimmed, i);
                if let Ok(stream) = std::os::unix::net::UnixStream::connect(&path) {
                    let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1200)));
                    let _ = stream.set_write_timeout(Some(std::time::Duration::from_millis(1200)));
                    return Some(Self { stream });
                }
            }
        }
        None
    }

    fn write_frame(&mut self, opcode: u32, payload: &str) -> std::io::Result<()> {
        let bytes = payload.as_bytes();
        let mut buf = Vec::with_capacity(8 + bytes.len());
        buf.extend_from_slice(&opcode.to_le_bytes());
        buf.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        buf.extend_from_slice(bytes);
        self.stream.write_all(&buf)?;
        self.stream.flush()
    }

    fn read_frame(&mut self) -> std::io::Result<(u32, String)> {
        let mut header = [0u8; 8];
        self.stream.read_exact(&mut header)?;
        let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        if len > 256 * 1024 {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "Frame too large"));
        }
        let mut body = vec![0u8; len];
        self.stream.read_exact(&mut body)?;
        Ok((op, String::from_utf8_lossy(&body).into_owned()))
    }
}

fn send_handshake(sock: &mut IpcSocket, client_id: &str) -> bool {
    let payload = serde_json::json!({
        "v": 1,
        "client_id": client_id
    })
    .to_string();
    sock.write_frame(0, &payload).is_ok() && sock.read_frame().is_ok()
}

fn worker_loop(rx: mpsc::Receiver<RpcCommand>) {
    let mut sock: Option<IpcSocket> = None;
    let mut connected_client_id = String::new();
    let mut nonce_seq: u64 = 1;
    let pid = std::process::id();

    while let Ok(cmd) = rx.recv() {
        // Coalesce burst updates so only the latest command is transmitted
        let mut latest = cmd;
        while let Ok(next_cmd) = rx.try_recv() {
            latest = next_cmd;
        }

        match latest {
            RpcCommand::Clear => {
                if let Some(ref mut s) = sock {
                    nonce_seq += 1;
                    let payload = serde_json::json!({
                        "cmd": "SET_ACTIVITY",
                        "args": {
                            "pid": pid,
                            "activity": serde_json::Value::Null
                        },
                        "nonce": format!("archradio-clear-{}", nonce_seq)
                    })
                    .to_string();
                    let _ = s.write_frame(1, &payload);
                    let _ = s.read_frame();
                }
                sock = None;
                connected_client_id.clear();
            }
            RpcCommand::Update {
                client_id,
                details,
                state,
                large_image,
                large_text,
                start_timestamp,
            } => {
                if client_id.is_empty() {
                    sock = None;
                    connected_client_id.clear();
                    continue;
                }

                if sock.is_none() || connected_client_id != client_id {
                    sock = None;
                    if let Some(mut fresh) = IpcSocket::connect() {
                        if send_handshake(&mut fresh, &client_id) {
                            connected_client_id = client_id.clone();
                            sock = Some(fresh);
                        }
                    }
                }

                let Some(ref mut s) = sock else {
                    continue;
                };

                let has_external_logo = large_image
                    .as_deref()
                    .map(|u| u.starts_with("https://") && u.len() <= 250)
                    .unwrap_or(false);

                let mut assets = if has_external_logo {
                    serde_json::json!({
                        "large_image": large_image.unwrap(),
                        "small_image": "archradio",
                        "small_text": "Arch Radio"
                    })
                } else {
                    serde_json::json!({
                        "large_image": "archradio"
                    })
                };
                if let Some(lt) = large_text.filter(|s| !s.trim().is_empty()) {
                    assets["large_text"] = serde_json::json!(lt);
                }

                let mut activity = serde_json::json!({
                    "type": 2,
                    "details": details,
                    "state": state,
                    "assets": assets,
                    "buttons": [
                        {
                            "label": "Get Arch Radio",
                            "url": "https://radio.serat.us"
                        }
                    ]
                });
                if let Some(ts) = start_timestamp {
                    activity["timestamps"] = serde_json::json!({ "start": ts });
                }

                nonce_seq += 1;
                let payload = serde_json::json!({
                    "cmd": "SET_ACTIVITY",
                    "args": {
                        "pid": pid,
                        "activity": activity
                    },
                    "nonce": format!("archradio-{}", nonce_seq)
                })
                .to_string();

                if s.write_frame(1, &payload).is_err() || s.read_frame().is_err() {
                    // Drop broken pipe; next update will cleanly reconnect
                    sock = None;
                    connected_client_id.clear();
                }
            }
        }
    }
}

fn sender() -> &'static mpsc::Sender<RpcCommand> {
    RPC_TX.get_or_init(|| {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || worker_loop(rx));
        tx
    })
}

pub fn clear_presence() {
    if let Some(tx) = RPC_TX.get() {
        let _ = tx.send(RpcCommand::Clear);
    }
}

#[tauri::command]
pub fn has_builtin_discord_client_id() -> bool {
    !BUILTIN_CLIENT_ID.trim().is_empty()
}

#[tauri::command]
pub fn set_discord_rpc(
    enabled: bool,
    client_id: Option<String>,
    details: String,
    state: String,
    large_image: Option<String>,
    large_text: Option<String>,
    start_timestamp: Option<u64>,
) {
    if !enabled {
        clear_presence();
        return;
    }
    let resolved_id = client_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| BUILTIN_CLIENT_ID.trim().to_string());

    if resolved_id.is_empty() {
        clear_presence();
        return;
    }

    let clean_large_text = large_text
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let _ = sender().send(RpcCommand::Update {
        client_id: resolved_id,
        details,
        state,
        large_image,
        large_text: clean_large_text,
        start_timestamp,
    });
}
