# Arch Radio

Cross-platform desktop radio player for **Windows** and **macOS** (Apple Silicon & Intel), built with Tauri v2 and Rust. Styled with an **Apple Liquid Glass** aesthetic and a top-center **Dynamic Island** player that stays out of your way.

## Features

- **Cross-Platform (Windows & macOS)**: Native builds for Windows (MSI, NSIS, Portable) and macOS (Apple Silicon & Intel DMG) with automatic updates.
- **Dynamic Island Mode**: Floating glass pill at top-center on macOS and an unobtrusive sound-reactive Auto-Peek top-edge lip (`9px`) on Windows (zero title bar obstruction, reacts live to audio beats, peeks on track change, and expands smoothly on hover with scroll-wheel volume control).
- **iOS 26 Liquid Glass UI & Theme Switcher**: Choose between **Liquid Dark**, **Liquid Light**, and **OLED Black** themes, paired with native macOS `HudWindow` vibrancy, diagonal optical specular rims, and dynamic station-colored ambient glow.
- **Interactive Indonesia Radio Map**: Explore an archipelago map and tap any glowing city dot (Jakarta, Bandung, Yogyakarta, Surabaya, Bali, Makassar, etc.) to tune in instantly.
- **Ambient Sound Mixer**: Layer procedural **Rain**, **Vinyl Crackle**, or **Warm Noise** over your radio with an independent mix slider (0 KB extra audio assets — synthesized in real time via Web Audio API).
- **Radio Alarm (Scheduled Tune-In)**: Schedule a daily time to automatically tune into your favorite station with a native OS notification.
- **Surprise Me & Smooth Crossfade**: Jump to a random online Indonesian station in one click, with smooth `GainNode` fade-in/fade-out transitions and infinite-scroll browsing.
- **Listening Stats (100% Local)**: Track your weekly listening duration and Top 3 favorite stations directly on your device.
- **Compact Widget**: Floating mini-player capsule above your taskbar/Dock with scroll-wheel volume support.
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
