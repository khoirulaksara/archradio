# Changelog

All notable changes to **Arch Radio** are documented here.

## v26.12.58 (2027-01-01)
- **Discord Rich Presence (Pure Rust IPC)**: Added lightweight cross-platform Discord IPC (`src-tauri/src/discord_rpc.rs`, zero extra crates) displaying live `Listening to Arch Radio` status with Spotify-style smart `Song Title / Artist / Station · City` formatting, live station artwork + Arch Radio mini badge, elapsed timer, and a clickable **Get Arch Radio** profile button. Toggleable in Settings → General.
- **Sound Effects — Spatial Wide & Vintage FM**: Added pure Web Audio API `Off | Spatial Wide | Vintage FM` modes in Settings → Audio — featuring a Mid-Side stereo widener with subtle room air (`Spatial Wide`) and a warm analog FM broadcast curve with `WaveShaperNode` soft saturation (`Vintage FM`).
- **Native Track-Change OS Notifications**: Added optional **Track Notifications** toggle in Settings → General to notify when the playing song changes (with deduplication), plus native Windows Toast API (`ToastNotificationManager` + HKCU AUMID registration / MSIX native identity) so notifications always display **Arch Radio** with the official app icon across dev, Portable, MSI, and Microsoft Store builds.
- **Support Development Links**: Added subtle **Saweria** and **PayPal** support buttons in About, website footer, README badges, and `.github/FUNDING.yml`.

## v26.12.57 (2026-12-31)
- **macOS-Style Accent Color, Opacity & Tint Controls**: Added `Auto` + 6 quick swatches + custom color picker for Accent Color, plus global **Opacity (`35%–100%`)** and **Tint (`0%–100%`)** sliders synced across Dark, Light, OLED, Normal, Single Player, Top Bar, Dynamic Island, Popovers, and Station Picker. Also improved Light theme toggle switch and range slider contrast.
- **Dedicated Activity Page (`History | Stats`) & Tabbed Settings (`Appearance | Audio | General`)**: Moved Track History and Listening Stats into a clean new **Activity** overlay accessible from the App Menu (with weekly/all-time KPI cards & Top 8 stations), and organized Settings into 3 crisp tabs to eliminate long scrolling.
- **Personal Profile Name, Auto Ambient Cover & Circular Menu Controls**: Added optional Display Name (shown beside the avatar on the Top Bar and under the avatar in the App Menu), an automatic soft-blurred ambient cover banner derived from the profile photo + accent glow, and centered circular `Prev / Play / Next` buttons in the App Menu.
- **Cleaner Main Window, Full-Bleed Single Player & Seamless Track Marquee**: Unified borderless title bars across all screens, aligned top controls to a uniform `28px` rhythm (`All | Recent | ♥`, collapsible Genre Filter icon button, compact `26px` Settings dropdowns & buttons), tightened and vertically centered station list cards, anchored the bottom player sheet flush (`border-radius: 22px 22px 0 0`), made Single Player full-bleed behind the floating title bar, and rebuilt the now-playing track marquee to scroll seamlessly only when overflowing without 20s poll resets.
- **Compact Top Bar Picker & Quality-of-Life Controls**: Simplified the Top Bar Station Picker to a single `28px` toolbar row (1 search bar, City dropdown, Favorites toggle, Close) with a floating Back-to-Top button; added clickable speaker **Mute / Unmute** restoring last volume across all modes, and double-click expanded Dynamic Island to return to Normal.
- **Microsoft Store Update Notification & Deep Link**: Store builds now silently check `radio.serat.us/store-version.json` and display a Store-specific update badge (`★ vX.Y.Z on Microsoft Store`) that opens Arch Radio directly in the Microsoft Store app (`ms-windows-store://pdp/?productid=9NRKJW9Z9RDV`), plus a clickable `Check in Microsoft Store` button in About.

## v26.12.56 (2026-12-31)
- **Smart Audio Ducking / Auto-Pause (Windows WASAPI)**: Automatically detects audible output from other apps (Zoom, Meet, YouTube, Discord, Spotify, etc.) while excluding Arch Radio's own WebView2 process tree. Supports `Off`, `Duck 15%` (smooth volume ramp), and `Auto-Pause` (auto-resumes after ~2s of silence, reconnecting fresh to live stream after long calls ≥25s).
- **Recently Played & Quick Presets `1–5`**: Added a horizontal Recently Played station strip above the station list, numbered `1`–`5` preset badges in Favorites, and global hotkeys `Ctrl+Alt+1..5` (`⌘+⌥+1..5` on macOS) for instant switching.
- **Genre / Mood Filter**: Added quick scrollable genre pills (`All`, `Pop`, `Jazz`, `Rock`, `Berita`, `Dangdut`, `Religi`, `80s/90s`, `Indie`) across All Stations and Favorites.
- **Auto-Play on Launch Reliability Fix**: Fixed startup JavaScript TDZ race (`isRecording` / `lastIslandMeta` referenced before initialization in `restoreLastPlayed()`), removed blocking `await audioCtx.resume()`, and set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` in Rust so cold-launch auto-play works reliably in both Website and Microsoft Store MSIX builds.
- **Refreshed Screenshots & Landing Page**: Updated `docs/assets` and regenerated `1920×1080` widescreen showcase graphics (`showcase-01..04.webp`) and Microsoft Store screenshots.

## v26.12.55 (2026-12-28)
- **10-Band Graphic Equalizer & Presets**: Added real-time Web Audio `BiquadFilterNode` 10-band EQ (`32Hz`–`16kHz`) with 10 tuned presets (`Flat`, `Radio / Vocal`, `Bass Boost`, `Pop`, `Rock`, `Jazz`, `Acoustic`, `Electronic`, `Loudness`, `Treble`), live SVG response curve, toggle, Reset, and `localStorage` persistence in Settings → Audio.
- **Smart Auto-Reconnect**: Added automatic exponential backoff reconnection (`2s → 4s → 8s → 12s → 20s`) on stream drops plus automatic recovery on `online` network events, configurable via Settings → Audio → Auto-Reconnect.
- **Custom Stream URL**: Added `+ Add` Custom Stream form in Settings → Data to save and play custom `.mp3`, `.aac`, or HLS (`.m3u8`) radio stations directly in Favorites.
- **Track History**: Automatically logs up to 40 recently played tracks in Settings → Data with 1-click **Copy**, **YT** (YouTube lookup via default browser), and **Clear**.
- **Launch at Startup**: Wired native OS autostart toggle (`get_autostart_enabled` / `set_autostart_enabled`) in Settings → Window.
- **Window Position & Auto-Play Fixes**: Persisted last Normal window position to `normal_window_pos.json` (physical coordinates, multi-monitor aware, restored before `show()`) so the app reopens exactly where you left it; fixed Auto-Play on Launch (`radio.stream` + `play()` + `--autoplay-policy=no-user-gesture-required`).

## v26.12.53 (2026-12-28)
- **Dual-Channel Distribution (Website + Microsoft Store MSIX)**: Added Cargo `--features store` build channel and Win32 runtime MSIX identity detection (`GetCurrentPackageFullName`). Website/GitHub builds keep direct GitHub auto-updates, while Microsoft Store builds disable self-updating and show `Managed by Microsoft Store` in About.
- **Microsoft Store Packaging & Docs**: Added `store/AppxManifest.xml` and `store/build-msix.ps1` (pre-configured for `StudioSeratus.ArchRadio`), automated `.msix` artifact generation in GitHub Actions, added Privacy Policy (`docs/privacy.html`), and added Microsoft Store download links (`9NRKJW9Z9RDV`) to `docs/index.html`.
- **Window & Startup Stability Fixes**: Prevented Normal window from snapping back to center when changing Settings (Output Device, Sleep Timer, Normalizer, Auto-Play, Hotkeys), ensured reopening the app always restores a visible Normal window even if previously quit while minimized to tray, and added left-click tray restore.

## v26.12.52 (2026-12-27)
- **Classic MilkDrop2 EEL2 Support (Safe Mini-EEL2 Engine)**: Added zero-`eval` AST compiler & evaluator for `per_frame_init_`, `per_frame_`, `shape_N_per_frame`, `wave_N_per_frame`, and `wave_N_per_point` equations (`sin`, `cos`, `abs`, `pow`, `if`, `above`, `below`, `bass`, `mid`, `treb`, `time`, `q1..q32`, `t1..t8`), verified crash-free across classic MilkDrop2 preset packs.
- **Classic MilkDrop2 Visual Features**: Added Textured Shapes (`shapecode_N_textured=1`), Inner Border (`ib_*`), Motion Vectors grid (`mv_*`), `bDarken`, `bBrighten`, `bInvert`, `bModWaveAlphaByVolume`, `bMaximizeWaveColor`, and automatic `per_pixel` warp archetype detection (`swirl`/`liquid`/`ripple`/`melt`).
- **Fine-Line Heart Butterfly (`bButterfly`)**: Refined into delicate multi-layered glowing filigree butterfly wings curving gracefully into a heart silhouette.

## v26.12.51 (2026-12-27)
- **Z-Order Layer Compositing (`sLayerOrder=`)**: Rearrange `.milk` visual components back-to-front so effects (particles, waves, fog, lightning, orbs) can render in front of custom `sImage=` artwork.
- **Mandala, Symmetry & Geometry Suite**: Added live `sSymmetry=` transforms (`mirrorX` Butterfly, `mirrorY`, `quad`, `kaleido6`, `kaleido8`) plus `bMandala`, `bButterfly`, `bSpirograph`, `bSacredGeo`, `bGoldenSpiral`, `bTesseract`, `bInfinityMirror`, and `bMagicCircle`.
- **Cosmic, Generative & Physics Effects**: Added `bBlackHole`, `bWormhole`, `bGalaxy`, `bTunnelRings`, `bDNAHelix`, `bOrbitOrbs` (with rising elemental flame tails), `bFlame`, `bShockwave`, `bPlasma`, `bMetaballs`, `bFireworks`, `bFractal`, `bFlowField`, `bPlexus`, `bMagField`, `bAttractor` (3D Lorenz), `bCaustics`, `bTesla`, and `bFog`.
- **Liquid Melt & Custom Animated Text**: Added `sFeedback=melt` (dripping liquid melt), `sFeedback=liquid` (fluid glass displacement), `bLiquidDrip`, `bLiquidWave`, and `sText=` (`float`, `fade`, `pulse`, `marquee`, `glitch`, `typewriter`; `neon`, `retro`, `outline`, `solid`).
- **New Particles & Post-FX**: Added `butterflies`, `notes`, and `comet` particles, plus `bBloom`, `bChromatic`, `bPixelate`, and `bSolarize`.
- **Web Add-ons Studio (`docs/addons.html`)**: Browser-based `.milk` visual builder running directly on Arch Radio's live 60 FPS `features.js` engine with drag-and-drop layer ordering, Player/Top Bar/Island preview, PNG dark-sticker optimizer, and starter templates.

## v26.12.50 (2026-12-27)
- **Modular `.milk` Addon Engine**: Added composable palettes (`celestial`, `cyber`, `synthwave`, `vaporwave`, `crt`, `amber`, `fire`, `sakura`, `emerald`, `ocean`, `violet`, `rainbow`), feedback modes (`radial`, `mist`, `swirl`, `tunnel`, `none`), retro CRT/synthwave layers (`bRetroSun`, `bRetroMountains`, `bRetroWave`, `bRetroBars`, `bMatrix`, `bScanlines`), stage ornaments, 9 particle systems, 7 image animations, `bMirrorFloor`, and `bIncludeMilkWaves`.
- **Docs & Landing Page**: Updated `README.md` and `docs/index.html` with animated WebP preview and native screenshots.

## v26.12.49 (2026-12-26)
- **Unified 2D Visualizer Engine & `Warp` Mode**: Consolidated Single Player, Top Bar, and Dynamic Island MilkDrop rendering into one shared engine; added 3D starfield `Warp` visualizer; added right-click visualizer selector on all surfaces and standby idle rendering.
- **Profile Avatar & Themed App Menu**: Added Settings profile picture picker (replaces menu icon & single-player cover) and unified Liquid Glass menu across Normal, Top Bar, and Dynamic Island.
- **Audio & Controls**: Moved speaker volume post-fader for volume-independent FFT with calm low-volume curve, added **Auto-Play on Launch**, disabled accidental browser reload (`Ctrl+R`/`F5`), added Top Bar double-click to return to Normal, and fixed Dynamic Island auto-collapse while popups are open.
- **Windows Taskbar Thumbnail Controls**: Added native Win32 `ITaskbarList3` `Previous`, `Play/Pause`, and `Next` buttons on taskbar hover preview.
- **OS Engine Specs**: Added platform-accurate runtime details in About (`WebView2` / `Win32 AppBar · SMTC` vs `WKWebView` / `Cocoa Vibrancy · Now Playing`).

## v26.12.48 (2026-12-26)
- **Custom `.milk` Artwork (`sImage=`)**: Added pure-Rust base64 companion image loader for `.milk` presets in `Music/Arch Radio/Presets`.
- **CI/CD**: Upgraded GitHub Actions release workflow to Node 24-native action versions and ignored non-app doc/preset paths.

## v26.12.47 (2026-12-26)
- **Top Bar Mode (`SHAppBarMessage`)**: Added full-width `36px` docked Top Bar with dropdown station picker and embedded MilkDrop visualizer.
- **Window & Menu Polish**: Added dedicated About page (with update badge & `Codename: Archangel`), configurable Minimize Mode (`Compact`, `Dynamic Island`, `Top Bar`), single appbar menu icon, and bundled starter `.milk` preset (`Archangel - Wings of Light.milk`).
