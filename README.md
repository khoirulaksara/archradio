# Arch Radio

Desktop radio player for Indonesian stations on **Windows** and **macOS**, built with Tauri v2 and Rust.

## Features

- **4 Window Modes** — Switch via the themed Liquid Glass menu (`☰` / custom profile avatar) or system tray, and choose your preferred **Minimize Mode** (`Compact`, `Dynamic Island`, or `Top Bar`) in Settings:
  - **Normal** — Full station list, search, city filter, and expanded player with Windows Taskbar thumbnail controls (`Prev`, `Play/Pause`, `Next`).
  - **Top Bar** — Full-width `36px` top bar (`SHAppBarMessage` on Windows so maximized windows sit below it) with dropdown station picker and double-click to return to Normal.
  - **Dynamic Island** — Top-center floating pill on macOS; slim sound-reactive top lip on Windows that expands on hover.
  - **Compact** — Floating mini player.
- **Radio Map & Random** — Browse cities on the Indonesia map or jump to a random online station.
- **Stream Recorder** — Save live HTTP or HLS streams to `Music/Arch Radio`.
- **Ambient Mixer** — Optional Rain, Vinyl, or Warm noise layer with mix slider.
- **Audio & Visuals** — Auto-play last station on launch, volume normalizer, output device picker, Dark / Light / OLED themes, custom Profile Avatar (replaces menu icon & single-player cover), and unified 2D visualizers (`Bars`, `Vortex`, `Kaleido`, `Ribbon`, `Warp`, `Auto`) with right-click selector, custom `.milk` presets (`Music/Arch Radio/Presets`) featuring 48+ modular layers (Mandala, Butterfly, Golden Ratio, Black Hole, Retro CRT/Synthwave, Liquid Melt, Custom Text, `sImage=` artwork, and drag-and-drop `sLayerOrder=`), plus the browser-based **Add-ons Studio**.
- **Timers & Controls** — Sleep timer, daily radio alarm, scroll-wheel volume, OS media controls (SMTC / Now Playing), and global hotkeys:
  - `Ctrl+Alt+P` / `⌘+⌥+P` — Play / Pause
  - `Ctrl+Alt+←` / `⌘+⌥+←` — Previous
  - `Ctrl+Alt+→` / `⌘+⌥+→` — Next
  - `Ctrl+Alt+R` / `⌘+⌥+R` — Show / Hide
- **Offline Cache & Backup** — Local station cache, favorites JSON export/import, and local listening stats.

## Preview

<p align="center">
  <img src="assets/top-bar.png" alt="Top Bar Mode" width="100%" />
</p>

<p align="center">
  <img src="assets/island.png" alt="Dynamic Island Mode" width="360" />
</p>

<p align="center">
  <img src="assets/preview.webp" alt="Arch Radio Live Preview" width="300" />
</p>

<p align="center">
  <img src="assets/list-stations.png" alt="Stations" width="23%" />
  <img src="assets/single-player.png" alt="Visualizer" width="23%" />
  <img src="assets/settings.png" alt="Settings" width="23%" />
  <img src="assets/about.png" alt="About" width="23%" />
</p>

## Download

Get the latest build from [Releases](https://github.com/khoirulaksara/archradio/releases/latest):
- **Windows**: `.msi`, `-setup.exe`, or `-Portable.exe`
- **macOS (Apple Silicon)**: `*-macos-aarch64.dmg`
- **macOS (Intel)**: `*-macos-x86_64.dmg`

> **macOS:** Unsigned build — if Gatekeeper blocks first launch, run `xattr -cr "/Applications/Arch Radio.app"` in Terminal.

## Development

```bash
git clone https://github.com/khoirulaksara/archradio.git
cd archradio
npm install
npm run tauri dev
```

Build release binaries:

```bash
npm run tauri build
```

## License

MIT — see [LICENSE](LICENSE) and [CHANGELOG.md](CHANGELOG.md).
