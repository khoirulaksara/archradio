# Arch Radio

Desktop radio player for Indonesian stations on **Windows** and **macOS**, built with Tauri v2 and Rust.

<p>
  <a href="https://apps.microsoft.com/detail/9NRKJW9Z9RDV">
    <img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" height="44" />
  </a>
</p>

[![Latest Release](https://img.shields.io/github/v/release/khoirulaksara/archradio?style=flat-square&logo=github&logoColor=white&color=38bdf8)](https://github.com/khoirulaksara/archradio/releases/latest)
[![Website](https://img.shields.io/badge/website-radio.serat.us-818cf8?style=flat-square&logo=githubpages&logoColor=white)](https://radio.serat.us)
[![License: MIT](https://img.shields.io/badge/license-MIT-4ade80?style=flat-square&logo=opensourceinitiative&logoColor=white)](LICENSE)
[![Support on Saweria](https://img.shields.io/badge/support-Saweria-f59e0b?style=flat-square&logo=buymeacoffee&logoColor=white)](https://saweria.co/khoirulaksara)
[![Support on PayPal](https://img.shields.io/badge/support-PayPal-0070ba?style=flat-square&logo=paypal&logoColor=white)](https://paypal.me/gonzsky)

## Features

- **4 Window Modes** — Switch via the themed Liquid Glass menu (`☰` / custom profile avatar) or system tray, and choose your preferred **Minimize Mode** (`Compact`, `Dynamic Island`, or `Top Bar`) in Settings:
  - **Normal** — Full station list, search, city filter, and expanded player with Windows Taskbar thumbnail controls (`Prev`, `Play/Pause`, `Next`).
  - **Top Bar** — Full-width `36px` top bar (`SHAppBarMessage` on Windows so maximized windows sit below it) with dropdown station picker and double-click to return to Normal.
  - **Dynamic Island** — Top-center floating pill on macOS; slim sound-reactive top lip on Windows that expands on hover (double-click expanded Island to return to Normal).
  - **Compact** — Floating mini player.
- **Radio Map, Genres & Presets** — Browse cities on the Indonesia map, toggle Genre/Mood filter pills (`Pop`, `Jazz`, `Rock`, `Berita`, `Dangdut`, `Religi`, `80s/90s`, `Indie`), switch between `All`, `Recent`, and `Favorites` tabs, or trigger **Quick Presets 1–5** (`Ctrl+Alt+1..5` / `⌘+⌥+1..5`).
- **Stream Recorder** — Save live HTTP or HLS streams to `Music/Arch Radio`.
- **Ambient Mixer** — Optional Rain, Vinyl, or Warm noise layer with mix slider.
- **Audio & Visuals** — 10-band Graphic Equalizer with 10 presets & live SVG curve, **Spatial Wide & Vintage FM** sound effects (pure Web Audio), **Smart Audio Ducking / Auto-Pause** (Windows WASAPI — automatically lowers to 15% or pauses when calls/videos play in other apps and resumes live when they stop), smart auto-reconnect, auto-play last station on launch, volume normalizer, clickable speaker mute/unmute, output device picker, Dark / Light / OLED themes with macOS-style **Accent Color** picker + global **Opacity & Tint** controls, custom Profile Avatar & optional Display Name with **Auto Ambient Cover**, and unified 2D visualizers (`Bars`, `Vortex`, `Kaleido`, `Ribbon`, `Warp`, `Auto`) with right-click selector, custom `.milk` presets (`Music/Arch Radio/Presets`) featuring 48+ modular layers (Mandala, Butterfly, Golden Ratio, Black Hole, Retro CRT/Synthwave, Liquid Melt, Custom Text, `sImage=` artwork, and drag-and-drop `sLayerOrder=`), plus the browser-based **Add-ons Studio**.
- **Timers & Controls** — Sleep timer, daily radio alarm, launch at startup, scroll-wheel volume, OS media controls (SMTC / Now Playing), and global hotkeys:
  - `Ctrl+Alt+P` / `⌘+⌥+P` — Play / Pause
  - `Ctrl+Alt+←` / `⌘+⌥+←` — Previous
  - `Ctrl+Alt+→` / `⌘+⌥+→` — Next
  - `Ctrl+Alt+R` / `⌘+⌥+R` — Show / Hide
  - `Ctrl+Alt+1..5` / `⌘+⌥+1..5` — Quick Preset Favorites #1–#5
- **Activity, Discord RPC & Backup** — **Discord Rich Presence** (`Listening to Arch Radio` with live station cover & smart Song/Artist formatting), optional native **Track-Change OS Notifications**, dedicated **Activity** page (`History | Stats`) with played track history (1-click Copy & YouTube search) and local weekly/all-time listening stats, tabbed **Settings** (`Appearance | Audio | General`), custom MP3/AAC/HLS (`.m3u8`) streams, local station cache, and favorites JSON export/import.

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

- **Windows (Microsoft Store)**: [Get Arch Radio on Microsoft Store](https://apps.microsoft.com/detail/9NRKJW9Z9RDV) *(automatic Store updates)*
- **Windows (Direct / GitHub)**: `.msi`, `-setup.exe`, or `-Portable.exe` from [Releases](https://github.com/khoirulaksara/archradio/releases/latest) *(direct GitHub auto-updates)*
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
