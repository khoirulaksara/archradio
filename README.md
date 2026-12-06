# Arch Radio

Cross-platform desktop radio player for **Windows** and **macOS** (Apple Silicon & Intel), built with Tauri v2 and Rust. Simple, fast, and stays out of your way with a native floating widget and auto-hide sidebar.

## Features

- **Cross-Platform (Windows & macOS)**: Native builds for Windows (MSI, NSIS, Portable) and macOS (Apple Silicon & Intel DMG) with automatic updates.
- **Compact Widget & Sidebar Player**: Mini-player above the taskbar/Dock, or an auto-hide docked sidebar along the right screen edge.
- **Stream Recorder**: Record live radio streams directly to `Music/Arch Radio` (supports direct HTTP MP3/AAC/OGG streams and HLS `.m3u8` streams).
- **Global Hotkeys**: Control playback and toggle the window from anywhere (toggleable in Settings):
  - `Ctrl+Alt+P` / `⌘+⌥+P` — Play / Pause
  - `Ctrl+Alt+←` / `⌘+⌥+←` — Previous Station
  - `Ctrl+Alt+→` / `⌘+⌥+→` — Next Station
  - `Ctrl+Alt+R` / `⌘+⌥+R` — Show / Hide Window
- **Offline Station & City Cache**: Automatically caches stations and cities locally so you can still browse and play radio when the API is unreachable.
- **Audio Output Switcher**: Pick a dedicated speaker or headset for Arch Radio (Windows / supported platforms).
- **Backup & Restore Favorites**: Export and import your saved favorite stations as JSON.
- **Audio Normalizer & Visualizer**: Consistent volume levels across streams with real-time audio bars.
- **Glassmorphism & Dynamic Themes**: Semi-transparent blur UI whose accent color adapts to the active station's logo.
- **System Tray & OS Media Controls**: Live scrolling song info in the tray tooltip, Windows SMTC, macOS Control Center / Now Playing, and Sleep Timer.
- **Lightweight**: Minimal memory footprint powered by Rust and Tauri v2.

## Preview

<p align="center">
  <img src="assets/Screenshot 2026-04-29 131214.png" width="80%" />
</p>

<p align="center">
  <img src="assets/Screenshot 2026-04-29 131229.png" width="30%" />
  <img src="assets/Screenshot 2026-04-29 131236.png" width="30%" />
  <img src="assets/Screenshot 2026-04-29 131248.png" width="30%" />
</p>

## Installation

Download the latest installer from the [Releases](https://github.com/khoirulaksara/archradio/releases/latest) page:
- **Windows**: `.msi`, `-setup.exe`, or `-Portable.exe`
- **macOS (Apple Silicon M1/M2/M3/M4)**: `*-macos-aarch64.dmg`
- **macOS (Intel)**: `*-macos-x86_64.dmg`

> **macOS note:** Because the macOS build is unsigned, on first launch right-click **Arch Radio.app** → **Open** (or run `xattr -cr "/Applications/Arch Radio.app"` in Terminal if Gatekeeper blocks it).

## Development

### Setup
1. Clone the repo: `git clone https://github.com/khoirulaksara/archradio.git`
2. Install deps: `npm install`
3. Run dev: `npm run tauri dev`
4. Build: `npm run tauri build`

## License
This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
