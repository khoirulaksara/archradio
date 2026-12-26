// Arch Radio — Premium Features Module
// 1. Scroll-Wheel Volume (Dynamic Island & Compact Widget)
// 2. Ambient Sound Mixer (Web Audio Procedural Synthesizer)
// 3. Interactive Indonesia Radio Map (Mini Radio Garden)
// 4. Radio Alarm / Scheduled Tune-In (with OS Notification)
// 5. Surprise Me (Random Online Station)
// 6. Theme Switcher (Liquid Dark / Liquid Light / OLED)
// 7. Listening Stats Mini (100% Local)

// ==========================================
// 1. SCROLL-WHEEL VOLUME (ISLAND & COMPACT)
// ==========================================
let wheelToastTimer = null;
function handleFloatingWheelVolume(e) {
  const isIsland = document.body.classList.contains('island-mode');
  const isCompactMode = document.body.classList.contains('compact-mode');
  const isTopBar = document.body.classList.contains('topbar-mode');
  if (!isIsland && !isCompactMode && !isTopBar) return;

  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.05 : -0.05;
  const curVol = (typeof getMasterVolume === 'function') ? getMasterVolume() : audio.volume;
  const nextVol = Math.max(0, Math.min(1, Math.round((curVol + delta) * 20) / 20));
  if (nextVol !== curVol) {
    changeVolume(nextVol);
    clearTimeout(wheelToastTimer);
    wheelToastTimer = setTimeout(() => {
      showToast(`Volume ${Math.round(nextVol * 100)}%`);
    }, 60);
  }
}

const islandWheelTarget = document.getElementById('dynamicIsland');
if (islandWheelTarget) {
  islandWheelTarget.addEventListener('wheel', handleFloatingWheelVolume, { passive: false });
}
const shellWheelTarget = document.getElementById('appShell');
if (shellWheelTarget) {
  shellWheelTarget.addEventListener('wheel', handleFloatingWheelVolume, { passive: false });
}
const topbarWheelTarget = document.getElementById('topBarUI');
if (topbarWheelTarget) {
  topbarWheelTarget.addEventListener('wheel', handleFloatingWheelVolume, { passive: false });
}

// ==========================================
// 2. AMBIENT SOUND MIXER (0 KB PROCEDURAL)
// ==========================================
let ambientCtx = null;
let ambientNodes = [];
let ambientMasterGain = null;
let currentAmbientMode = 'off';
let ambientVolume = typeof appSettings.ambientVolume === 'number' ? appSettings.ambientVolume : 0.35;

function ensureAmbientContext() {
  if (audioCtx) return audioCtx;
  if (!ambientCtx) {
    ambientCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return ambientCtx;
}

function stopAmbientNodes() {
  ambientNodes.forEach((n) => {
    try { if (typeof n.stop === 'function') n.stop(); } catch {}
    try { if (typeof n.disconnect === 'function') n.disconnect(); } catch {}
  });
  ambientNodes = [];
  ambientMasterGain = null;
}

function createNoiseBuffer(ctx, type) {
  const bufferSize = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const out = buffer.getChannelData(0);

  if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
  } else if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = out[i];
      out[i] *= 1.8;
    }
  } else if (type === 'vinyl') {
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      let sample = lastOut * 0.65;
      // Subtle random vinyl crackle impulses
      if (Math.random() < 0.0007) {
        sample += (Math.random() * 2 - 1) * 0.55;
      }
      out[i] = sample;
    }
  }
  return buffer;
}

function setAmbientMode(mode) {
  stopAmbientNodes();
  currentAmbientMode = mode;

  ['off', 'rain', 'vinyl', 'warm'].forEach((m) => {
    const btn = document.getElementById('amb' + m.charAt(0).toUpperCase() + m.slice(1));
    if (btn) btn.classList.toggle('active', m === mode);
  });

  if (mode === 'off') {
    showToast('Ambient off');
    return;
  }

  try {
    const ctx = ensureAmbientContext();
    if (ctx.state === 'suspended') ctx.resume();

    ambientMasterGain = ctx.createGain();
    ambientMasterGain.gain.setValueAtTime(ambientVolume * 0.55, ctx.currentTime);
    ambientMasterGain.connect(ctx.destination);
    ambientNodes.push(ambientMasterGain);

    if (mode === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'pink');
      src.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 950;
      bandpass.Q.value = 0.55;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 2600;

      // Gentle rain swell LFO
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 240;
      lfo.connect(lfoGain);
      lfoGain.connect(bandpass.frequency);
      lfo.start();

      src.connect(bandpass);
      bandpass.connect(lowpass);
      lowpass.connect(ambientMasterGain);
      src.start();
      ambientNodes.push(src, bandpass, lowpass, lfo, lfoGain);
      showToast('Rain');
    } else if (mode === 'vinyl') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'vinyl');
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4200;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(ambientMasterGain);
      src.start();
      ambientNodes.push(src, hp, lp);
      showToast('Vinyl');
    } else if (mode === 'warm') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'brown');
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;

      src.connect(lp);
      lp.connect(ambientMasterGain);
      src.start();
      ambientNodes.push(src, lp);
      showToast('Warm');
    }
  } catch (err) {
    console.error('Ambient synth error:', err);
    showToast('Audio unavailable');
  }
}

function setAmbientVolume(val) {
  ambientVolume = parseFloat(val);
  appSettings.ambientVolume = ambientVolume;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  const label = document.getElementById('ambientVolLabel');
  if (label) label.innerText = `${Math.round(ambientVolume * 100)}%`;
  if (ambientMasterGain) {
    const ctx = ensureAmbientContext();
    ambientMasterGain.gain.setTargetAtTime(ambientVolume * 0.55, ctx.currentTime, 0.05);
  }
}

// ==========================================
// 3. INTERACTIVE INDONESIA RADIO MAP
// ==========================================
const INDONESIA_HUB_CITIES = [
  { name: 'Banda Aceh', lat: 5.55, lng: 95.32 },
  { name: 'Medan', lat: 3.59, lng: 98.67 },
  { name: 'Padang', lat: -0.95, lng: 100.35 },
  { name: 'Pekanbaru', lat: 0.51, lng: 101.45 },
  { name: 'Palembang', lat: -2.99, lng: 104.76 },
  { name: 'Jakarta', lat: -6.20, lng: 106.85 },
  { name: 'Bandung', lat: -6.91, lng: 107.61 },
  { name: 'Semarang', lat: -6.97, lng: 110.42 },
  { name: 'Yogyakarta', lat: -7.80, lng: 110.36 },
  { name: 'Surabaya', lat: -7.25, lng: 112.75 },
  { name: 'Malang', lat: -7.98, lng: 112.63 },
  { name: 'Denpasar', lat: -8.67, lng: 115.21 },
  { name: 'Pontianak', lat: -0.02, lng: 109.34 },
  { name: 'Banjarmasin', lat: -3.32, lng: 114.59 },
  { name: 'Balikpapan', lat: -1.27, lng: 116.83 },
  { name: 'Makassar', lat: -5.14, lng: 119.43 },
  { name: 'Manado', lat: 1.48, lng: 124.84 },
  { name: 'Ambon', lat: -3.70, lng: 128.18 },
  { name: 'Jayapura', lat: -2.53, lng: 140.72 }
];

function projectIndonesiaCoords(lat, lng) {
  // Bounding box: lng 94.5..141.5 -> x 6..314 ; lat 6.5..-11.2 -> y 8..146
  const x = ((lng - 94.5) / (141.5 - 94.5)) * 308 + 6;
  const y = ((6.5 - lat) / (6.5 - (-11.2))) * 138 + 8;
  return {
    leftPct: Math.max(2, Math.min(98, (x / 320) * 100)),
    topPct: Math.max(4, Math.min(95, (y / 155) * 100))
  };
}

function openRadioMap() {
  const overlay = document.getElementById('radioMapOverlay');
  if (!overlay) return;
  overlay.classList.add('active');
  renderIndonesiaMapPins();
}

function closeRadioMap() {
  const overlay = document.getElementById('radioMapOverlay');
  if (overlay) overlay.classList.remove('active');
}

function renderIndonesiaMapPins() {
  const pinsLayer = document.getElementById('mapPinsLayer');
  const chipsContainer = document.getElementById('mapQuickCities');
  const hoverInfo = document.getElementById('mapHoverInfo');
  if (!pinsLayer || !chipsContainer) return;

  pinsLayer.innerHTML = '';
  chipsContainer.innerHTML = '';

  INDONESIA_HUB_CITIES.forEach((city) => {
    const pos = projectIndonesiaCoords(city.lat, city.lng);
    const isActiveCity = currentCity && currentCity.toLowerCase() === city.name.toLowerCase();

    const pin = document.createElement('button');
    pin.className = `map-pin${isActiveCity ? ' active' : ''}`;
    pin.style.left = `${pos.leftPct}%`;
    pin.style.top = `${pos.topPct}%`;
    pin.title = city.name;
    pin.innerHTML = `<span class="map-pin-dot"></span>`;

    pin.addEventListener('mouseenter', () => {
      if (hoverInfo) hoverInfo.innerText = city.name;
    });
    pin.addEventListener('mouseleave', () => {
      if (hoverInfo) hoverInfo.innerText = 'Select a city';
    });
    pin.addEventListener('click', () => tuneToMapCity(city.name));
    pinsLayer.appendChild(pin);
  });

  const featured = ['Jakarta', 'Bandung', 'Yogyakarta', 'Surabaya', 'Denpasar', 'Medan', 'Makassar', 'Semarang'];
  featured.forEach((cityName) => {
    const chip = document.createElement('button');
    chip.className = 'map-city-chip';
    chip.innerText = cityName;
    chip.onclick = () => tuneToMapCity(cityName);
    chipsContainer.appendChild(chip);
  });
}

async function tuneToMapCity(cityName) {
  closeRadioMap();
  setViewMode(false);
  currentCity = cityName;
  isManualCity = true;
  const label = document.getElementById('selectedCityLabel');
  if (label) label.innerText = cityName;
  currentPage = 1;
  await load(1, false);
  if (Array.isArray(currentRadios) && currentRadios.length > 0) {
    const onlineIdx = currentRadios.findIndex((r) => r && stationStatus[r.id] !== 0);
    play(onlineIdx >= 0 ? onlineIdx : 0);
    showToast(cityName);
  } else {
    showToast(`No stations in ${cityName}`);
  }
}

// ==========================================
// 4. SURPRISE ME (RANDOM ONLINE STATION)
// ==========================================
let isSurprising = false;
async function surpriseMeStation() {
  if (isSurprising) return;
  isSurprising = true;
  const btn = document.getElementById('surpriseMeBtn');
  if (btn) btn.classList.add('spinning');

  try {
    // Combine local pool + try fetching a fresh random page from API
    let pool = [];
    try {
      const randomPage = Math.floor(Math.random() * 25) + 1;
      const res = await window.__TAURI__.core.invoke('get_indonesia_stations', {
        params: `page=${randomPage}&limit=20`
      });
      const batch = (res && res.data) || (Array.isArray(res) ? res : []);
      if (Array.isArray(batch) && batch.length > 0) {
        pool = batch;
      }
    } catch {}

    if (pool.length === 0) {
      const cache = typeof loadStationsCache === 'function' ? loadStationsCache() : { allStations: [] };
      pool = [...currentRadios, ...(cache.allStations || []), ...favorites];
    }

    const candidates = pool.filter((r) => {
      if (!r || !r.id) return false;
      if (playingRadio && r.id === playingRadio.id) return false;
      if (stationStatus[r.id] === 0) return false;
      return Boolean(r.stream || (Array.isArray(r.streams) && r.streams.length > 0));
    });

    const pickList = candidates.length > 0 ? candidates : pool.filter((r) => r && r.id);
    if (pickList.length === 0) {
      showToast('No stations available');
      return;
    }

    const picked = pickList[Math.floor(Math.random() * pickList.length)];
    await play(picked);
    showToast(`${picked.name}${picked.city ? ` · ${picked.city}` : ''}`);
  } catch (err) {
    console.error('Surprise Me failed:', err);
    showToast('No station available');
  } finally {
    isSurprising = false;
    if (btn) btn.classList.remove('spinning');
  }
}

// ==========================================
// 5. RADIO ALARM / SCHEDULED TUNE-IN
// ==========================================
let lastAlarmTriggeredKey = localStorage.getItem('radioLastAlarmDate') || '';

function syncAlarmUI() {
  const toggleEl = document.getElementById('settingAlarmEnabled');
  const timeEl = document.getElementById('alarmTimeInput');
  const descEl = document.getElementById('alarmStationDesc');
  if (toggleEl) toggleEl.checked = !!appSettings.alarmEnabled;
  if (timeEl && appSettings.alarmTime) timeEl.value = appSettings.alarmTime;
  if (descEl) {
    const st = appSettings.alarmStation;
    descEl.innerText = st && st.name ? st.name : 'Last played';
  }
}

function updateAlarmSettings() {
  const toggleEl = document.getElementById('settingAlarmEnabled');
  const timeEl = document.getElementById('alarmTimeInput');
  appSettings.alarmEnabled = toggleEl ? toggleEl.checked : false;
  appSettings.alarmTime = timeEl ? timeEl.value : '07:00';
  if (!appSettings.alarmStation && playingRadio) {
    appSettings.alarmStation = {
      id: playingRadio.id,
      name: playingRadio.name,
      city: playingRadio.city,
      logo: playingRadio.logo,
      stream: playingRadio.stream,
      streams: playingRadio.streams || []
    };
  }
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  syncAlarmUI();
  showToast(appSettings.alarmEnabled ? `Alarm ${appSettings.alarmTime}` : 'Alarm off');
}

function setAlarmToCurrentStation() {
  if (!playingRadio) {
    showToast('Play a station first');
    return;
  }
  appSettings.alarmStation = {
    id: playingRadio.id,
    name: playingRadio.name,
    city: playingRadio.city,
    logo: playingRadio.logo,
    stream: playingRadio.stream,
    streams: playingRadio.streams || []
  };
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  syncAlarmUI();
  showToast(`Alarm: ${playingRadio.name}`);
}

setInterval(() => {
  if (!appSettings.alarmEnabled || !appSettings.alarmTime) return;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${hhmm}`;

  if (hhmm === appSettings.alarmTime && lastAlarmTriggeredKey !== todayKey) {
    lastAlarmTriggeredKey = todayKey;
    localStorage.setItem('radioLastAlarmDate', todayKey);

    const target = appSettings.alarmStation || playingRadio || favorites[0] || currentRadios[0];
    if (target) {
      play(target);
      if (window.__TAURI__) {
        window.__TAURI__.core.invoke('send_os_notification', {
          title: 'Arch Radio',
          body: target.name
        }).catch(() => {});
      }
      showToast(`Alarm: ${target.name}`);
    }
  }
}, 10000);

// ==========================================
// 6. THEME SWITCHER (DARK / LIGHT / OLED)
// ==========================================
function setAppTheme(theme, silent = false) {
  const valid = ['dark', 'light', 'oled'].includes(theme) ? theme : 'dark';
  appSettings.theme = valid;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));

  document.body.classList.remove('theme-light', 'theme-oled');
  if (valid === 'light') document.body.classList.add('theme-light');
  if (valid === 'oled') document.body.classList.add('theme-oled');

  const btnDark = document.getElementById('themeBtnDark');
  const btnLight = document.getElementById('themeBtnLight');
  const btnOled = document.getElementById('themeBtnOled');
  if (btnDark) btnDark.classList.toggle('active', valid === 'dark');
  if (btnLight) btnLight.classList.toggle('active', valid === 'light');
  if (btnOled) btnOled.classList.toggle('active', valid === 'oled');

  if (!silent) {
    const names = { dark: 'Dark', light: 'Light', oled: 'OLED' };
    showToast(names[valid]);
  }
}

// ==========================================
// 7. LISTENING STATS MINI (100% LOCAL)
// ==========================================
const STATS_STORAGE_KEY = 'radioListeningStats';

function getIsoWeekKey() {
  const d = new Date();
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${weekNo}`;
}

function loadListeningStats() {
  const wk = getIsoWeekKey();
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { weekKey: wk, weeklySeconds: 0, totalSeconds: 0, stations: {} };
    const parsed = JSON.parse(raw);
    if (parsed.weekKey !== wk) {
      parsed.weekKey = wk;
      parsed.weeklySeconds = 0;
    }
    if (!parsed.stations || typeof parsed.stations !== 'object') parsed.stations = {};
    return parsed;
  } catch {
    return { weekKey: wk, weeklySeconds: 0, totalSeconds: 0, stations: {} };
  }
}

function formatDurationShort(sec) {
  const mins = Math.floor(sec / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs > 0) return `${hrs}h ${remMins}m`;
  if (mins > 0) return `${mins}m`;
  return `${sec}s`;
}

function renderListeningStats() {
  const summaryEl = document.getElementById('statsSummaryText');
  const listEl = document.getElementById('statsTopList');
  if (!summaryEl || !listEl) return;

  const stats = loadListeningStats();
  summaryEl.innerText = `${formatDurationShort(stats.weeklySeconds)} this week • ${formatDurationShort(stats.totalSeconds)} total`;

  const topStations = Object.values(stats.stations)
    .filter((s) => s && s.id && s.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 3);

  if (topStations.length === 0) {
    listEl.innerHTML = `<div class="stats-empty">No listening history</div>`;
    return;
  }

  listEl.innerHTML = '';
  topStations.forEach((st, idx) => {
    const row = document.createElement('div');
    row.className = 'stats-row';
    const imgSrc = st.logo || fallbackImage;
    row.innerHTML = `
      <span class="stats-rank">#${idx + 1}</span>
      <img class="stats-thumb" src="${imgSrc}" onerror="this.src='${fallbackImage}'" alt="">
      <span class="stats-name">${st.name}</span>
      <span class="stats-time">${formatDurationShort(st.seconds)}</span>
    `;
    row.onclick = () => {
      if (st.stream || (st.streams && st.streams.length)) {
        toggleSettings();
        play(st);
      }
    };
    listEl.appendChild(row);
  });
}

function resetListeningStats() {
  localStorage.removeItem(STATS_STORAGE_KEY);
  renderListeningStats();
  showToast('Stats cleared');
}

// Track listening every 10 seconds when actively playing
setInterval(() => {
  if (!isPlaying || !playingRadio || !playingRadio.id) return;
  const stats = loadListeningStats();
  stats.weeklySeconds += 10;
  stats.totalSeconds += 10;

  const prev = stats.stations[playingRadio.id] || {
    id: playingRadio.id,
    name: playingRadio.name,
    city: playingRadio.city || '',
    logo: playingRadio.logo || '',
    stream: playingRadio.stream || '',
    streams: playingRadio.streams || [],
    seconds: 0
  };
  prev.seconds += 10;
  prev.name = playingRadio.name || prev.name;
  prev.logo = playingRadio.logo || prev.logo;
  stats.stations[playingRadio.id] = prev;

  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {}
}, 10000);

// Refresh stats whenever Settings overlay is toggled open
const _origToggleSettings = typeof toggleSettings === 'function' ? toggleSettings : null;
if (_origToggleSettings) {
  window.toggleSettings = function () {
    _origToggleSettings();
    const overlay = document.getElementById('settingsOverlay');
    if (overlay && overlay.classList.contains('active')) {
      renderListeningStats();
      syncAlarmUI();
    }
  };
}

// ==========================================
// 8. PURE 2D CANVAS MILKDROP VISUALIZER (NO GPU)
//    + CUSTOM .MILK PRESET LOADER
// ==========================================
const VIZ_MODES = [
  { id: 'classic', label: 'Bars' },
  { id: 'vortex', label: 'Vortex' },
  { id: 'kaleido', label: 'Kaleido' },
  { id: 'ribbon', label: 'Ribbon' },
  { id: 'warp', label: 'Warp' },
  { id: 'auto', label: 'Auto' }
];

let customMilkPresets = []; // [{ id, name, filename, parsed }]
let customMilkMap = new Map();
const milkSurfaces = {
  main: { buf: null, bufCtx: null, prev: null, prevCtx: null },
  topbar: { buf: null, bufCtx: null, prev: null, prevCtx: null },
  island: { buf: null, bufCtx: null, prev: null, prevCtx: null }
};
let milkFrame = 0;
let milkHue = 195;
let milkAutoStart = Date.now();
const MILK_PRESETS = ['vortex', 'kaleido', 'ribbon', 'warp'];

function clampNum(v, min, max, fallback) {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function parseMilkPreset(content) {
  const raw = {};
  let eqText = '';
  const lines = String(content || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('[') || trimmed.startsWith('//') || trimmed.startsWith(';')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key.startsWith('per_frame') || key.startsWith('per_pixel') || key.startsWith('wave_')) {
      eqText += ' ' + val.toLowerCase();
    }
    raw[key] = val;
  }

  const shapes = [];
  for (let i = 0; i < 4; i++) {
    const p = `shapecode_${i}_`;
    if (parseInt(raw[p + 'enabled'] || '0', 10) === 1) {
      shapes.push({
        sides: Math.max(3, Math.min(64, parseInt(raw[p + 'sides'] || '4', 10) || 4)),
        rad: clampNum(raw[p + 'rad'], 0.04, 1.0, 0.2),
        x: clampNum(raw[p + 'x'], 0.05, 0.95, 0.5),
        y: clampNum(raw[p + 'y'], 0.05, 0.95, 0.5),
        ang: clampNum(raw[p + 'ang'], -6.28, 6.28, 0),
        r: clampNum(raw[p + 'r'], 0, 1, 1),
        g: clampNum(raw[p + 'g'], 0, 1, 0.4),
        b: clampNum(raw[p + 'b'], 0, 1, 0.8),
        a: clampNum(raw[p + 'a'], 0, 1, 0.7),
        r2: clampNum(raw[p + 'r2'], 0, 1, 0),
        g2: clampNum(raw[p + 'g2'], 0, 1, 0.6),
        b2: clampNum(raw[p + 'b2'], 0, 1, 1),
        a2: clampNum(raw[p + 'a2'], 0, 1, 0),
        br: clampNum(raw[p + 'border_r'], 0, 1, 1),
        bg: clampNum(raw[p + 'border_g'], 0, 1, 1),
        bb: clampNum(raw[p + 'border_b'], 0, 1, 1),
        ba: clampNum(raw[p + 'border_a'], 0, 1, 0.2),
        additive: parseInt(raw[p + 'additive'] || '0', 10) === 1
      });
    }
  }

  const waves = [];
  for (let i = 0; i < 4; i++) {
    const p = `wavecode_${i}_`;
    if (parseInt(raw[p + 'enabled'] || '0', 10) === 1) {
      waves.push({
        samples: Math.max(16, Math.min(128, parseInt(raw[p + 'samples'] || '64', 10) || 64)),
        r: clampNum(raw[p + 'r'], 0, 1, 0.4),
        g: clampNum(raw[p + 'g'], 0, 1, 0.8),
        b: clampNum(raw[p + 'b'], 0, 1, 1),
        a: clampNum(raw[p + 'a'], 0, 1, 0.85),
        dots: parseInt(raw[p + 'bUseDots'] || '0', 10) === 1,
        thick: parseInt(raw[p + 'bDrawThick'] || '0', 10) === 1,
        additive: parseInt(raw[p + 'bAdditive'] || '1', 10) === 1,
        scaling: clampNum(raw[p + 'scaling'], 0.2, 4.0, 1.0)
      });
    }
  }

  return {
    zoom: clampNum(raw.zoom, 0.92, 1.14, 1.022),
    rot: clampNum(raw.rot, -0.18, 0.18, 0.01),
    cx: clampNum(raw.cx, 0.1, 0.9, 0.5),
    cy: clampNum(raw.cy, 0.1, 0.9, 0.5),
    dx: clampNum(raw.dx, -0.05, 0.05, 0),
    dy: clampNum(raw.dy, -0.05, 0.05, 0),
    sx: clampNum(raw.sx, 0.92, 1.08, 1),
    sy: clampNum(raw.sy, 0.92, 1.08, 1),
    decay: clampNum(raw.fDecay, 0.80, 0.985, 0.93),
    echoZoom: clampNum(raw.fVideoEchoZoom, 0.85, 1.25, 1.0),
    echoAlpha: clampNum(raw.fVideoEchoAlpha, 0, 0.55, 0),
    echoOrient: parseInt(raw.nVideoEchoOrientation || '0', 10) || 0,
    waveMode: parseInt(raw.nWaveMode || '0', 10) || 0,
    waveAlpha: clampNum(raw.fWaveAlpha, 0, 1.5, 0.85),
    waveScale: clampNum(raw.fWaveScale, 0.25, 3.5, 1.0),
    waveR: clampNum(raw.wave_r, 0, 1, 0.35),
    waveG: clampNum(raw.wave_g, 0, 1, 0.78),
    waveB: clampNum(raw.wave_b, 0, 1, 1.0),
    waveX: clampNum(raw.wave_x, 0.05, 0.95, 0.5),
    waveY: clampNum(raw.wave_y, 0.05, 0.95, 0.5),
    waveDots: parseInt(raw.bWaveDots || '0', 10) === 1,
    waveThick: parseInt(raw.bWaveThick || '0', 10) === 1,
    additiveWaves: parseInt(raw.bAdditiveWaves || '1', 10) === 1,
    darkenCenter: parseInt(raw.bDarkenCenter || '0', 10) === 1,
    obSize: clampNum(raw.ob_size, 0, 0.06, 0),
    obR: clampNum(raw.ob_r, 0, 1, 0),
    obG: clampNum(raw.ob_g, 0, 1, 0),
    obB: clampNum(raw.ob_b, 0, 1, 0),
    obA: clampNum(raw.ob_a, 0, 1, 0),
    shapes,
    waves,
    silhouette: (raw.sSilhouette || '').toLowerCase().trim(),
    imageFile: (raw.sImage || '').trim(),
    imageScale: clampNum(raw.fImageScale, 0.15, 1.15, 0.64),
    imageAlpha: clampNum(raw.fImageAlpha, 0.1, 1.0, 0.96),
    imageBeat: parseInt(raw.bImageBeat ?? '1', 10) !== 0,
    beatStrength: raw.fBeatStrength !== undefined ? clampNum(raw.fBeatStrength, 0, 1.0, 0.24) : null,
    tintImage: parseInt(raw.bTintImage ?? '0', 10) === 1,
    cycleTint: parseInt(raw.bCycleTint ?? '0', 10) === 1,
    imageGlow: parseInt(raw.bImageGlow ?? '1', 10) !== 0,
    imageBlend: (raw.sImageBlend || 'screen').toLowerCase().trim(),
    imageScene: (raw.sImageScene || '').toLowerCase().trim(),
    imageAnim: (raw.sImageAnim || '').toLowerCase().trim(),
    palette: (raw.sPalette || '').toLowerCase().trim(),
    bgColor: (raw.sBgColor || '').trim(),
    feedbackMode: (raw.sFeedback || '').toLowerCase().trim(),
    nebula: parseInt(raw.bNebula ?? '0', 10) === 1,
    starfield: parseInt(raw.bStarfield ?? '0', 10) === 1,
    horizon: parseInt(raw.bHorizon ?? '0', 10) === 1,
    runway: parseInt(raw.bRunway ?? '0', 10) === 1,
    halo: parseInt(raw.bHalo ?? '0', 10) === 1,
    imageRays: parseInt(raw.bImageRays ?? '0', 10) === 1,
    lasers: parseInt(raw.bLasers ?? '0', 10) === 1,
    imageAurora: parseInt(raw.bImageAurora ?? '0', 10) === 1,
    wingSilk: parseInt(raw.bWingSilk ?? '0', 10) === 1,
    footRipple: parseInt(raw.bFootRipple ?? '0', 10) === 1,
    lightning: parseInt(raw.bLightning ?? '0', 10) === 1,
    ringEq: parseInt(raw.bRingEq ?? '0', 10) === 1,
    mirrorFloor: parseInt(raw.bMirrorFloor ?? '0', 10) === 1,
    retroSun: parseInt(raw.bRetroSun ?? '0', 10) === 1,
    retroMountains: parseInt(raw.bRetroMountains ?? '0', 10) === 1,
    retroWave: parseInt(raw.bRetroWave ?? '0', 10) === 1,
    retroBars: parseInt(raw.bRetroBars ?? '0', 10) === 1,
    matrix: parseInt(raw.bMatrix ?? '0', 10) === 1,
    scanlines: parseInt(raw.bScanlines ?? '0', 10) === 1,
    includeMilkWaves: parseInt(raw.bIncludeMilkWaves ?? '0', 10) === 1,
    particles: (raw.sParticles || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean),
    particleCount: Math.max(0, Math.min(80, parseInt(raw.nParticleCount || '0', 10) || 0)),
    particleSpeed: clampNum(raw.fParticleSpeed, 0.2, 3.0, 1.0),
    featherCount: Math.max(0, Math.min(32, parseInt(raw.nFeatherCount || '0', 10) || 0)),
    stationCover: parseInt(raw.bStationCover ?? '1', 10) !== 0,
    sparkCount: Math.max(0, Math.min(60, parseInt(raw.nSparkCount || '0', 10) || 0)),
    sparkSpeed: clampNum(raw.fSparkSpeed, 0.2, 3.0, 1.0),
    rainbowSparks: parseInt(raw.bRainbowSparks ?? '1', 10) !== 0,
    monochrome: parseInt(raw.bMonochrome || '0', 10) === 1,
    animHue: eqText.includes('wave_r') || eqText.includes('wave_g') || eqText.includes('wave_b'),
    animRot: eqText.includes('rot='),
    animZoom: eqText.includes('zoom='),
    hasCustomScene: !!(
      raw.sImageScene || raw.sParticles || raw.sPalette || raw.sFeedback ||
      parseInt(raw.bNebula || '0', 10) === 1 || parseInt(raw.bStarfield || '0', 10) === 1 ||
      parseInt(raw.bHorizon || '0', 10) === 1 || parseInt(raw.bRunway || '0', 10) === 1 ||
      parseInt(raw.bHalo || '0', 10) === 1 || parseInt(raw.bImageRays || '0', 10) === 1 ||
      parseInt(raw.bLasers || '0', 10) === 1 || parseInt(raw.bImageAurora || '0', 10) === 1 ||
      parseInt(raw.bWingSilk || '0', 10) === 1 || parseInt(raw.bFootRipple || '0', 10) === 1 ||
      parseInt(raw.bLightning || '0', 10) === 1 || parseInt(raw.bRingEq || '0', 10) === 1 ||
      parseInt(raw.bMirrorFloor || '0', 10) === 1 || parseInt(raw.bRetroSun || '0', 10) === 1 ||
      parseInt(raw.bRetroMountains || '0', 10) === 1 || parseInt(raw.bRetroWave || '0', 10) === 1 ||
      parseInt(raw.bRetroBars || '0', 10) === 1 || parseInt(raw.bMatrix || '0', 10) === 1 ||
      parseInt(raw.bScanlines || '0', 10) === 1
    )
  };
}

async function loadCustomMilkPresets(showFeedback = false) {
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  try {
    const list = await window.__TAURI__.core.invoke('list_milk_presets');
    customMilkPresets = (Array.isArray(list) ? list : []).map((item) => {
      let imageEl = null;
      if (item.image_data_url) {
        imageEl = new Image();
        imageEl.src = item.image_data_url;
      }
      return {
        id: item.id,
        name: item.name,
        filename: item.filename,
        parsed: parseMilkPreset(item.content),
        imageEl
      };
    });
    customMilkMap = new Map(customMilkPresets.map((p) => [p.id, p]));

    const descEl = document.getElementById('vizSettingsDesc');
    if (descEl) {
      descEl.innerText = customMilkPresets.length > 0
        ? `${customMilkPresets.length} custom .milk preset${customMilkPresets.length > 1 ? 's' : ''}`
        : 'Music/Arch Radio/Presets';
    }

    renderVizDropdownMenu();
    syncVisualizerLabelUI();

    if (showFeedback) {
      showToast(customMilkPresets.length > 0 ? `${customMilkPresets.length} presets loaded` : 'No .milk files found');
    }
  } catch (err) {
    console.warn('Failed to load .milk presets:', err);
  }
}

async function openPresetsFolder(e) {
  if (e) e.stopPropagation();
  closeVizContextMenu();
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  try {
    await window.__TAURI__.core.invoke('open_presets_folder');
  } catch (err) {
    showToast(`Failed to open folder: ${formatErrorMessage(err)}`);
  }
}

async function reloadMilkPresets(e) {
  if (e) e.stopPropagation();
  await loadCustomMilkPresets(true);
}

function getVisualizerLabel(mode) {
  const builtin = VIZ_MODES.find((m) => m.id === mode);
  if (builtin) return builtin.label;
  const custom = customMilkMap.get(mode);
  if (custom) return custom.name;
  return 'Bars';
}

function syncVisualizerLabelUI() {
  const curr = getVisualizerMode();
  const labelEl = document.getElementById('vizModeLabel');
  if (labelEl) labelEl.innerText = `✦ ${getVisualizerLabel(curr)}`;

  const custom = customMilkMap.get(curr);
  const hasCenterArtwork = !!(custom && (custom.imageEl || (custom.parsed && custom.parsed.silhouette === 'angel')));
  document.body.classList.toggle('viz-custom-image', hasCenterArtwork);

  VIZ_MODES.forEach((m) => {
    const pill = document.getElementById('vizPill_' + m.id);
    if (pill) pill.classList.toggle('active', m.id === curr);
  });
}

function renderVizDropdownMenu() {
  const listEl = document.getElementById('vizMenuList');
  if (!listEl) return;
  const curr = getVisualizerMode();
  listEl.innerHTML = '';

  const addGroup = (title) => {
    const g = document.createElement('div');
    g.className = 'viz-menu-group';
    g.innerText = title;
    listEl.appendChild(g);
  };

  const addItem = (id, label) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `viz-menu-item${curr === id ? ' active' : ''}`;
    btn.innerHTML = `<span>${label}</span>${curr === id ? '<span style="opacity:0.9">✓</span>' : ''}`;
    btn.onclick = (ev) => {
      ev.stopPropagation();
      setVisualizerMode(id);
      closeVizContextMenu();
    };
    listEl.appendChild(btn);
  };

  addGroup('Built-in');
  VIZ_MODES.forEach((m) => addItem(m.id, m.label));

  addGroup(`Custom .milk${customMilkPresets.length ? ` (${customMilkPresets.length})` : ''}`);
  if (customMilkPresets.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'viz-menu-empty';
    empty.innerText = 'Drop .milk files in Presets folder';
    listEl.appendChild(empty);
  } else {
    customMilkPresets.forEach((p) => addItem(p.id, p.name));
  }
}

function closeVizContextMenu() {
  const menu = document.getElementById('vizDropdownMenu');
  if (menu) menu.classList.remove('open');
}

async function openVizContextMenu(clientX, clientY) {
  const player = document.getElementById('mainPlayer');
  const menu = document.getElementById('vizDropdownMenu');
  if (!player || !menu || !player.classList.contains('expanded')) return;

  renderVizDropdownMenu();
  menu.classList.add('open');

  // Position cleanly at cursor clamped inside expanded player bounds
  const rect = player.getBoundingClientRect();
  const menuW = menu.offsetWidth || 210;
  const menuH = menu.offsetHeight || 240;
  const pad = 10;
  const x = Math.max(pad, Math.min(clientX - rect.left, rect.width - menuW - pad));
  const y = Math.max(pad, Math.min(clientY - rect.top, rect.height - menuH - pad));
  menu.style.left = `${Math.round(x)}px`;
  menu.style.top = `${Math.round(y)}px`;

  // Refresh Presets folder quietly in background so newly added .milk files show up
  loadCustomMilkPresets(false);
}

function getVisualizerMenuPayload() {
  return {
    currentMode: getVisualizerMode(),
    builtins: VIZ_MODES,
    custom: customMilkPresets.map((p) => ({ id: p.id, name: p.name }))
  };
}

let lastFloatingVizAnchor = { mode: 'topbar', x: null };
async function openFloatingVizMenu(anchorX, mode) {
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  lastFloatingVizAnchor = { mode, x: typeof anchorX === 'number' ? Math.round(anchorX) : null };
  if (mode === 'island') {
    window.isIslandPopupOpen = true;
    if (typeof islandHoverTimeout !== 'undefined' && islandHoverTimeout) {
      clearTimeout(islandHoverTimeout);
      islandHoverTimeout = null;
    }
    if (typeof setIslandExpandedState === 'function') setIslandExpandedState(true);
  }
  try {
    const opened = await window.__TAURI__.core.invoke('toggle_viz_picker', {
      open: null,
      currentMode: mode,
      anchorX: lastFloatingVizAnchor.x,
      payload: getVisualizerMenuPayload()
    });
    if (mode === 'island' && !opened) {
      window.isIslandPopupOpen = false;
    }
    loadCustomMilkPresets(false);
  } catch (err) {
    window.isIslandPopupOpen = false;
    console.error('Failed to open visualizer picker:', err);
  }
}

async function refreshFloatingVizMenu() {
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  try {
    await window.__TAURI__.core.invoke('toggle_viz_picker', {
      open: true,
      currentMode: lastFloatingVizAnchor.mode,
      anchorX: lastFloatingVizAnchor.x,
      payload: getVisualizerMenuPayload()
    });
  } catch {}
}

function getVisualizerMode() {
  return appSettings.visualizerMode || 'classic';
}

function setVisualizerMode(mode, silent = false) {
  const isBuiltin = VIZ_MODES.some((m) => m.id === mode);
  const isCustom = typeof mode === 'string' && mode.startsWith('milk:');
  const valid = (isBuiltin || isCustom) ? mode : 'classic';
  appSettings.visualizerMode = valid;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));

  const isMilk = valid !== 'classic';
  document.body.classList.toggle('viz-milkdrop', isMilk);

  syncVisualizerLabelUI();
  renderVizDropdownMenu();

  // Clear feedback trails cleanly on ALL surfaces on mode switch
  Object.values(milkSurfaces).forEach((s) => {
    if (s.bufCtx && s.buf) s.bufCtx.clearRect(0, 0, s.buf.width, s.buf.height);
    if (s.prevCtx && s.prev) s.prevCtx.clearRect(0, 0, s.prev.width, s.prev.height);
  });

  if (!silent) showToast(getVisualizerLabel(valid));
}

function cycleVisualizerMode(e) {
  if (e) e.stopPropagation();
  const allIds = [...VIZ_MODES.map((m) => m.id), ...customMilkPresets.map((p) => p.id)];
  const curr = getVisualizerMode();
  const idx = allIds.indexOf(curr);
  const nextMode = allIds[(idx + 1) % allIds.length];
  setVisualizerMode(nextMode);
}

// Symmetric radial spark pool for Angel & particle-driven .milk presets
let milkSparkPool = [];
function ensureMilkSparks(count) {
  const target = Math.max(8, Math.min(48, count));
  while (milkSparkPool.length < target) {
    milkSparkPool.push(spawnMilkSpark(Math.random()));
  }
  if (milkSparkPool.length > target) milkSparkPool.length = target;
  return milkSparkPool;
}

function spawnMilkSpark(initialDist = 0) {
  // Right half-plane angle (-PI/2 .. +PI/2); drawn mirrored left & right for symmetry
  const angle = (Math.random() - 0.5) * Math.PI * 0.96;
  return {
    angle,
    dist: initialDist > 0 ? (0.10 + initialDist * 0.85) : (0.08 + Math.random() * 0.12),
    speed: 0.0045 + Math.random() * 0.009,
    size: 0.85 + Math.random() * 1.15,
    twinkle: Math.random() * Math.PI * 2,
    hue: Math.floor(Math.random() * 360)
  };
}

function renderAngelMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, timeData, p, bass, mid, treble, t, corsSilent) {
  const cx = bw * 0.5;
  const cy = bh * 0.48;
  const unit = Math.min(bw, bh);

  // Single monochrome palette driven directly by wave_r/g/b from the .milk file
  const cr = Math.round(p.waveR * 255);
  const cg = Math.round(p.waveG * 255);
  const cb = Math.round(p.waveB * 255);
  const rgb = `${cr}, ${cg}, ${cb}`;

  // 1. Snapshot previous frame
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  // 2. Crisp outward radial feedback zoom on deep black (gives sparks short glowing trails)
  const zoom = Math.max(1.015, p.zoom) + bass * 0.032;
  const decay = Math.min(0.86, Math.max(0.74, p.decay * 0.92));

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = '#02040a';
  bufCtx.fillRect(0, 0, bw, bh);

  bufCtx.translate(cx, cy);
  bufCtx.scale(zoom, zoom);
  bufCtx.globalAlpha = decay;
  bufCtx.drawImage(prev, -cx, -cy);
  bufCtx.restore();

  const sampleWave = (frac) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor(frac * (timeData.length - 1));
      return (timeData[ti] - 128) / 128;
    }
    return Math.sin(frac * Math.PI * 4 + t * 3.0) * (0.25 + mid * 0.35);
  };

  // 3. Symmetric tiny spreading sparks radiating outward
  const sparkPairs = ensureMilkSparks(p.sparkCount || 26);
  const speedMult = p.sparkSpeed * (0.85 + bass * 1.35 + treble * 0.7);
  const maxReachX = bw * 0.52;
  const maxReachY = bh * 0.54;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  for (let i = 0; i < sparkPairs.length; i++) {
    const sp = sparkPairs[i];
    sp.dist += sp.speed * speedMult;
    if (sp.dist > 1.05) {
      sparkPairs[i] = spawnMilkSpark(0);
      continue;
    }

    const fade = Math.sin(Math.min(1, sp.dist) * Math.PI);
    const pulse = 0.65 + 0.35 * Math.sin(t * 5.2 + sp.twinkle);
    const alpha = Math.max(0.05, Math.min(0.95, fade * pulse * (0.75 + treble * 0.45)));
    const dx = Math.cos(sp.angle) * sp.dist * maxReachX;
    const dy = Math.sin(sp.angle) * sp.dist * maxReachY;
    const rDot = Math.max(0.8, sp.size * (unit / 180) * (0.85 + treble * 0.45));

    for (const dir of [-1, 1]) {
      const sx = cx + dir * dx;
      const sy = cy + dy;

      const spHue = (sp.hue + t * 28) % 360;
      const midCol = p.rainbowSparks
        ? `hsla(${spHue}, 96%, 64%, ${(alpha * 0.82).toFixed(2)})`
        : `rgba(${rgb}, ${(alpha * 0.72).toFixed(2)})`;
      const edgeCol = p.rainbowSparks
        ? `hsla(${spHue}, 96%, 58%, 0)`
        : `rgba(${rgb}, 0)`;

      // Outer glowing spark halo
      const g = bufCtx.createRadialGradient(sx, sy, 0.2, sx, sy, rDot * 3.6);
      g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
      g.addColorStop(0.35, midCol);
      g.addColorStop(1, edgeCol);
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 3.6, 0, Math.PI * 2);
      bufCtx.fill();

      // Sharp bright core pixel
      bufCtx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 0.72, 0, Math.PI * 2);
      bufCtx.fill();
    }
  }
  bufCtx.restore();

  // 4. Crisp Filled Monochrome Angel Silhouette (no giant round blob!)
  const s = unit * (0.36 + bass * 0.035);
  const flap = Math.sin(t * 2.2) * 0.07 + bass * 0.14;
  const waveJitter = sampleWave(0.25) * s * 0.035;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.shadowColor = `rgba(${rgb}, 0.95)`;
  bufCtx.shadowBlur = Math.max(6, s * 0.22);

  // 4a. Filled Feathered Left & Right Wings (mirrored symmetry)
  for (const dir of [-1, 1]) {
    const wingGrad = bufCtx.createLinearGradient(
      cx + dir * s * 0.06, cy,
      cx + dir * s * 1.25, cy - s * (0.28 + flap)
    );
    wingGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    wingGrad.addColorStop(0.38, `rgba(${rgb}, 0.88)`);
    wingGrad.addColorStop(1, `rgba(${rgb}, 0.25)`);

    bufCtx.beginPath();
    // Shoulder start
    bufCtx.moveTo(cx + dir * s * 0.07, cy - s * 0.10);
    // Upper sweeping wing arch to outer tip
    bufCtx.bezierCurveTo(
      cx + dir * s * 0.48, cy - s * (0.42 + flap * 0.9),
      cx + dir * s * 0.92, cy - s * (0.46 + flap * 1.1) + waveJitter,
      cx + dir * s * 1.26, cy - s * (0.22 + flap * 0.85)
    );
    // Scalloped feather tips along lower wing edge back toward waist
    bufCtx.quadraticCurveTo(
      cx + dir * s * 1.04, cy - s * (0.04 + flap * 0.4),
      cx + dir * s * 0.96, cy + s * (0.02 - flap * 0.25)
    );
    bufCtx.quadraticCurveTo(
      cx + dir * s * 0.84, cy + s * (0.08 - flap * 0.2),
      cx + dir * s * 0.72, cy + s * (0.12 - flap * 0.15)
    );
    bufCtx.quadraticCurveTo(
      cx + dir * s * 0.60, cy + s * 0.18,
      cx + dir * s * 0.48, cy + s * 0.16
    );
    bufCtx.quadraticCurveTo(
      cx + dir * s * 0.34, cy + s * 0.22,
      cx + dir * s * 0.12, cy + s * 0.14
    );
    bufCtx.closePath();
    bufCtx.fillStyle = wingGrad;
    bufCtx.fill();

    // Bright upper leading edge highlight + subtle feather ribs
    bufCtx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    bufCtx.lineWidth = Math.max(1.0, s * 0.026);
    bufCtx.stroke();

    // Lower secondary wing/robe flare (like classic angel silhouette)
    bufCtx.beginPath();
    bufCtx.moveTo(cx + dir * s * 0.08, cy + s * 0.12);
    bufCtx.quadraticCurveTo(
      cx + dir * s * 0.32, cy + s * 0.28,
      cx + dir * s * 0.42, cy + s * (0.50 + flap * 0.15)
    );
    bufCtx.quadraticCurveTo(
      cx + dir * s * 0.22, cy + s * 0.42,
      cx + dir * s * 0.09, cy + s * 0.32
    );
    bufCtx.closePath();
    bufCtx.fillStyle = `rgba(${rgb}, 0.52)`;
    bufCtx.fill();
  }

  // 4b. Slender Angel Torso & Flowing Robe Silhouette (vertical diamond/gown shape)
  const bodyGrad = bufCtx.createLinearGradient(cx, cy - s * 0.20, cx, cy + s * 0.72);
  bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  bodyGrad.addColorStop(0.45, `rgba(${rgb}, 0.92)`);
  bodyGrad.addColorStop(1, `rgba(${rgb}, 0.18)`);

  bufCtx.beginPath();
  // Neck & shoulders
  bufCtx.moveTo(cx, cy - s * 0.17);
  bufCtx.lineTo(cx + s * 0.12, cy - s * 0.10);
  // Narrow waist
  bufCtx.quadraticCurveTo(cx + s * 0.08, cy + s * 0.06, cx + s * 0.06, cy + s * 0.14);
  // Flowing tapered gown downward
  bufCtx.quadraticCurveTo(cx + s * 0.15, cy + s * 0.42, cx + s * 0.04, cy + s * (0.72 + bass * 0.05));
  bufCtx.lineTo(cx, cy + s * (0.76 + bass * 0.05));
  bufCtx.lineTo(cx - s * 0.04, cy + s * (0.72 + bass * 0.05));
  bufCtx.quadraticCurveTo(cx - s * 0.15, cy + s * 0.42, cx - s * 0.06, cy + s * 0.14);
  bufCtx.quadraticCurveTo(cx - s * 0.08, cy + s * 0.06, cx - s * 0.12, cy - s * 0.10);
  bufCtx.closePath();
  bufCtx.fillStyle = bodyGrad;
  bufCtx.fill();

  // Crisp bright spine highlight inside body
  bufCtx.beginPath();
  bufCtx.moveTo(cx, cy - s * 0.14);
  bufCtx.lineTo(cx, cy + s * 0.62);
  bufCtx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  bufCtx.lineWidth = Math.max(1.2, s * 0.035);
  bufCtx.stroke();

  // 4c. Small Proportional Head Silhouette
  const headY = cy - s * 0.25;
  const headR = s * 0.075;
  bufCtx.beginPath();
  bufCtx.arc(cx, headY, headR, 0, Math.PI * 2);
  bufCtx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  bufCtx.fill();

  // 4d. Thin Elliptical Halo floating above head (flat oval, NOT round ball)
  bufCtx.beginPath();
  bufCtx.ellipse(cx, cy - s * 0.40, s * 0.14, s * 0.036, 0, 0, Math.PI * 2);
  bufCtx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  bufCtx.lineWidth = Math.max(1.1, s * 0.028);
  bufCtx.stroke();

  bufCtx.restore();
}

let milkTintCanvas = null;
let milkTintCtx = null;

function drawMilkSparks(bufCtx, bw, bh, cx, cy, unit, rgb, p, bass, treble, t) {
  const sparkPairs = ensureMilkSparks(p.sparkCount || 26);
  const speedMult = p.sparkSpeed * (0.85 + bass * 1.35 + treble * 0.7);
  const maxReachX = bw * 0.52;
  const maxReachY = bh * 0.54;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  for (let i = 0; i < sparkPairs.length; i++) {
    const sp = sparkPairs[i];
    sp.dist += sp.speed * speedMult;
    if (sp.dist > 1.05) {
      sparkPairs[i] = spawnMilkSpark(0);
      continue;
    }

    const fade = Math.sin(Math.min(1, sp.dist) * Math.PI);
    const pulse = 0.65 + 0.35 * Math.sin(t * 5.2 + sp.twinkle);
    const alpha = Math.max(0.05, Math.min(0.78, fade * pulse * (0.62 + treble * 0.35)));
    const dx = Math.cos(sp.angle) * sp.dist * maxReachX;
    const dy = Math.sin(sp.angle) * sp.dist * maxReachY;
    const rDot = Math.max(0.75, sp.size * (unit / 195) * (0.8 + treble * 0.35));

    for (const dir of [-1, 1]) {
      const sx = cx + dir * dx;
      const sy = cy + dy;

      const spHue = (sp.hue + t * 28) % 360;
      const midCol = p.rainbowSparks
        ? `hsla(${spHue}, 96%, 58%, ${(alpha * 0.74).toFixed(2)})`
        : `rgba(${rgb}, ${(alpha * 0.66).toFixed(2)})`;
      const edgeCol = p.rainbowSparks
        ? `hsla(${spHue}, 96%, 54%, 0)`
        : `rgba(${rgb}, 0)`;

      const g = bufCtx.createRadialGradient(sx, sy, 0.2, sx, sy, rDot * 3.1);
      g.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.75).toFixed(2)})`);
      g.addColorStop(0.35, midCol);
      g.addColorStop(1, edgeCol);
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 3.1, 0, Math.PI * 2);
      bufCtx.fill();

      bufCtx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.78).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 0.62, 0, Math.PI * 2);
      bufCtx.fill();
    }
  }
  bufCtx.restore();
}

// ==========================================
// COMPLETE MODULAR .MILK COMPOSABLE EFFECT ENGINE
// Supports palettes, feedback modes, 12 stage layers, 9 particle systems,
// 7 image animations, mirror-lake reflection, and full Winamp .milk compatibility!
// ==========================================
let milkFeathers = [];
let milkFootRipples = [];
let lastFootStepHalf = -1;
let seraphEmbers = [];
let seraphSilkL = [];
let seraphSilkR = [];
let milkPetals = [];
let milkSnow = [];
let milkRain = [];
let milkBubbles = [];
let milkBolts = [];
let milkRetroPeaks = [];
let milkMatrixCols = [];

function hslToRgbTuple(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function resolveMilkPalette(p, t) {
  const pal = p.palette;
  let primaryHue = (42 + t * 14) % 360;
  let secondaryHue = (205 + t * 14) % 360;
  let cr = Math.round(p.waveR * 255);
  let cg = Math.round(p.waveG * 255);
  let cb = Math.round(p.waveB * 255);

  if (pal === 'celestial') {
    primaryHue = (40 + Math.sin(t * 0.22) * 14 + 360) % 360;
    secondaryHue = (205 + Math.sin(t * 0.16) * 34 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.90, 0.74);
  } else if (pal === 'cyber') {
    primaryHue = (188 + Math.sin(t * 0.3) * 18 + 360) % 360;
    secondaryHue = (312 + Math.cos(t * 0.25) * 22 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.96, 0.66);
  } else if (pal === 'synthwave') {
    primaryHue = (324 + Math.sin(t * 0.25) * 14 + 360) % 360;
    secondaryHue = (186 + Math.cos(t * 0.22) * 14 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.96, 0.66);
  } else if (pal === 'vaporwave') {
    primaryHue = (330 + Math.sin(t * 0.2) * 16 + 360) % 360;
    secondaryHue = (172 + Math.cos(t * 0.18) * 18 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.88, 0.76);
  } else if (pal === 'crt') {
    primaryHue = (132 + Math.sin(t * 0.2) * 8 + 360) % 360;
    secondaryHue = (108 + Math.cos(t * 0.18) * 10 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.92, 0.60);
  } else if (pal === 'amber') {
    primaryHue = (34 + Math.sin(t * 0.2) * 6 + 360) % 360;
    secondaryHue = (48 + Math.cos(t * 0.18) * 8 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.95, 0.62);
  } else if (pal === 'fire') {
    primaryHue = (16 + Math.sin(t * 0.35) * 12 + 360) % 360;
    secondaryHue = (44 + Math.cos(t * 0.28) * 10 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.96, 0.62);
  } else if (pal === 'sakura') {
    primaryHue = (336 + Math.sin(t * 0.22) * 12 + 360) % 360;
    secondaryHue = (352 + Math.cos(t * 0.18) * 10 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.88, 0.78);
  } else if (pal === 'emerald') {
    primaryHue = (158 + Math.sin(t * 0.25) * 18 + 360) % 360;
    secondaryHue = (190 + Math.cos(t * 0.2) * 16 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.90, 0.64);
  } else if (pal === 'ocean') {
    primaryHue = (210 + Math.sin(t * 0.2) * 18 + 360) % 360;
    secondaryHue = (176 + Math.cos(t * 0.18) * 16 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.90, 0.66);
  } else if (pal === 'violet') {
    primaryHue = (268 + Math.sin(t * 0.22) * 18 + 360) % 360;
    secondaryHue = (306 + Math.cos(t * 0.2) * 18 + 360) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.92, 0.70);
  } else if (pal === 'rainbow' || p.cycleTint) {
    primaryHue = (t * 22) % 360;
    secondaryHue = (primaryHue + 135) % 360;
    [cr, cg, cb] = hslToRgbTuple(primaryHue, 0.92, 0.70);
  } else {
    // Derive approximate hue from wave_r/g/b
    const rN = p.waveR, gN = p.waveG, bN = p.waveB;
    const max = Math.max(rN, gN, bN), min = Math.min(rN, gN, bN), d = max - min;
    if (d > 0.01) {
      let h = 0;
      if (max === rN) h = ((gN - bN) / d) % 6;
      else if (max === gN) h = (bN - rN) / d + 2;
      else h = (rN - gN) / d + 4;
      primaryHue = (h * 60 + 360) % 360;
      secondaryHue = (primaryHue + 145) % 360;
    }
  }

  return { primaryHue, secondaryHue, rgb: `${cr}, ${cg}, ${cb}` };
}

function expandScenePreset(p) {
  if (p.imageScene === 'seraph') {
    return {
      ...p,
      palette: p.palette || 'celestial',
      feedbackMode: p.feedbackMode || 'mist',
      imageBlend: p.imageBlend || 'normal',
      imageAnim: p.imageAnim || 'walk',
      horizon: true,
      runway: true,
      halo: true,
      wingSilk: true,
      mirrorFloor: true,
      particles: p.particles.length ? p.particles : ['embers'],
      particleCount: p.particleCount || 38,
      beatStrength: p.beatStrength !== null ? p.beatStrength : 0.06
    };
  }
  if (p.imageScene === 'synthwave') {
    return {
      ...p,
      palette: p.palette || 'synthwave',
      feedbackMode: p.feedbackMode || 'mist',
      starfield: true,
      retroSun: true,
      retroMountains: true,
      runway: true,
      retroWave: true,
      scanlines: true
    };
  }
  if (p.imageScene === 'retro') {
    return {
      ...p,
      palette: p.palette || 'crt',
      feedbackMode: p.feedbackMode || 'none',
      retroWave: true,
      retroBars: true,
      scanlines: true
    };
  }
  return p;
}

function spawnMilkFeather(fromWings = false) {
  const side = Math.random() < 0.5 ? -1 : 1;
  return {
    x: side * (fromWings ? (0.14 + Math.random() * 0.28) : (0.08 + Math.random() * 0.42)),
    y: fromWings ? (-0.24 + Math.random() * 0.34) : (-0.36 + Math.random() * 0.72),
    vx: side * (0.0008 + Math.random() * 0.0022),
    vy: 0.0014 + Math.random() * 0.0024,
    swayPhase: Math.random() * Math.PI * 2,
    swaySpeed: 1.8 + Math.random() * 1.8,
    rot: (Math.random() - 0.5) * 1.4,
    size: 5.5 + Math.random() * 5.0,
    hueOff: Math.floor(Math.random() * 90) - 45,
    life: fromWings ? 1.0 : (0.25 + Math.random() * 0.75)
  };
}

function spawnSeraphEmber(randomY = false) {
  return {
    x: (Math.random() - 0.5) * 1.04,
    y: randomY ? ((Math.random() - 0.5) * 1.05) : (0.48 + Math.random() * 0.14),
    vy: 0.0011 + Math.random() * 0.0018,
    driftFreq: 0.9 + Math.random() * 1.4,
    driftAmp: 0.0008 + Math.random() * 0.0016,
    phase: Math.random() * Math.PI * 2,
    size: 0.9 + Math.random() * 1.4,
    warm: Math.random() < 0.62,
    life: randomY ? (0.2 + Math.random() * 0.8) : 1.0
  };
}

function spawnMilkPetal(randomPos = false) {
  return {
    x: randomPos ? (Math.random() * 1.1 - 0.05) : (Math.random() * 1.2 - 0.1),
    y: randomPos ? Math.random() : (-0.06 - Math.random() * 0.15),
    vx: 0.0012 + Math.random() * 0.0022,
    vy: 0.0018 + Math.random() * 0.0026,
    phase: Math.random() * Math.PI * 2,
    spin: (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.05),
    rot: Math.random() * Math.PI * 2,
    size: 3.6 + Math.random() * 3.8,
    hueOff: (Math.random() - 0.5) * 28
  };
}

function spawnMilkSnow(randomPos = false) {
  const depth = 0.35 + Math.random() * 0.65;
  return {
    x: Math.random(),
    y: randomPos ? Math.random() : (-0.04 - Math.random() * 0.12),
    vy: (0.0012 + Math.random() * 0.0024) * depth,
    phase: Math.random() * Math.PI * 2,
    size: (1.0 + Math.random() * 2.1) * depth,
    alpha: 0.35 + depth * 0.55
  };
}

function spawnMilkRain(randomPos = false) {
  return {
    x: Math.random() * 1.25 - 0.1,
    y: randomPos ? Math.random() : (-0.1 - Math.random() * 0.25),
    speed: 0.018 + Math.random() * 0.022,
    len: 10 + Math.random() * 16,
    alpha: 0.32 + Math.random() * 0.48
  };
}

function spawnMilkBubble(randomPos = false) {
  return {
    x: Math.random(),
    y: randomPos ? Math.random() : (1.05 + Math.random() * 0.15),
    vy: 0.0014 + Math.random() * 0.0024,
    phase: Math.random() * Math.PI * 2,
    r: 3.5 + Math.random() * 8.5,
    hueOff: (Math.random() - 0.5) * 90
  };
}

function drawModularStageLayers(bufCtx, bw, bh, cx, cy, imgX, imgY, footY, drawW, drawH, unit, p, pal, freqData, timeData, bass, mid, treble, t, kick, corsSilent) {
  const goldHue = pal.primaryHue;
  const moodHue = pal.secondaryHue;
  const haloCenterY = imgY - drawH * 0.08;

  // 1. Nebula clouds
  if (p.nebula) {
    drawWarpNebula(bufCtx, bw, bh, cx, cy, bass, kick, moodHue, t * 0.8);
  }

  // 2. Horizon + Celestial Backlight Glow
  if (p.horizon) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    const skyG = bufCtx.createRadialGradient(cx, haloCenterY, 6, cx, haloCenterY, bw * 0.72);
    skyG.addColorStop(0, `hsla(${goldHue}, 92%, 62%, ${(0.34 + bass * 0.16).toFixed(2)})`);
    skyG.addColorStop(0.42, `hsla(${moodHue}, 86%, 52%, ${(0.22 + mid * 0.12).toFixed(2)})`);
    skyG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = skyG;
    bufCtx.fillRect(0, 0, bw, bh);

    const horizonG = bufCtx.createRadialGradient(cx, footY, 6, cx, footY, bw * 0.65);
    horizonG.addColorStop(0, `hsla(${moodHue}, 92%, 66%, ${(0.38 + bass * 0.16).toFixed(2)})`);
    horizonG.addColorStop(0.45, `hsla(${goldHue}, 85%, 52%, ${(0.18 + mid * 0.10).toFixed(2)})`);
    horizonG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = horizonG;
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }

  // 3. 3D Starfield Warp Tunnel
  if (p.starfield) {
    drawWarpStarfield(bufCtx, bw, bh, cx, cy, bass, treble, kick, 0.85, true, moodHue);
  }

  // 3b. Retro 80s Outrun Sliced Sunset Sun
  const retroHorizonY = p.retroSun || p.retroMountains ? Math.min(footY, bh * 0.62) : footY;
  if (p.retroSun) {
    const sunR = unit * (0.24 + bass * 0.025 + kick * 0.02);
    const sunY = retroHorizonY - sunR * 0.36;
    bufCtx.save();
    // Outer sunset atmospheric glow
    bufCtx.globalCompositeOperation = 'screen';
    const aura = bufCtx.createRadialGradient(cx, sunY, sunR * 0.4, cx, sunY, sunR * 2.1);
    aura.addColorStop(0, `hsla(${goldHue}, 98%, 62%, ${(0.38 + bass * 0.14).toFixed(2)})`);
    aura.addColorStop(0.5, `hsla(${(goldHue + 28) % 360}, 92%, 50%, 0.16)`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    bufCtx.fillStyle = aura;
    bufCtx.fillRect(0, 0, bw, retroHorizonY + 4);

    // Clip to upper half above horizon + draw iconic sliced retro sun
    bufCtx.beginPath();
    bufCtx.rect(0, 0, bw, retroHorizonY);
    bufCtx.clip();

    bufCtx.beginPath();
    bufCtx.arc(cx, sunY, sunR, 0, Math.PI * 2);
    bufCtx.clip();

    const sunGrad = bufCtx.createLinearGradient(cx, sunY - sunR, cx, sunY + sunR);
    if (p.palette === 'crt' || p.palette === 'amber') {
      sunGrad.addColorStop(0, `hsla(${goldHue}, 100%, 84%, 0.96)`);
      sunGrad.addColorStop(0.55, `hsla(${goldHue}, 95%, 56%, 0.92)`);
      sunGrad.addColorStop(1, `hsla(${moodHue}, 90%, 34%, 0.86)`);
    } else {
      sunGrad.addColorStop(0, '#fff38a');
      sunGrad.addColorStop(0.38, '#ff9a3c');
      sunGrad.addColorStop(0.72, '#ff2e88');
      sunGrad.addColorStop(1, '#7a1278');
    }
    bufCtx.globalCompositeOperation = 'source-over';
    bufCtx.fillStyle = sunGrad;
    bufCtx.fillRect(cx - sunR, sunY - sunR, sunR * 2, sunR * 2);

    // Classic horizontal moving scan-cut slices across lower 55% of sun
    const bgCut = /^#[0-9a-f]{3,8}$/i.test(p.bgColor) ? p.bgColor : '#050412';
    bufCtx.fillStyle = bgCut;
    const sliceScroll = (t * 0.35) % 1;
    const slices = 7;
    for (let s = 0; s < slices; s++) {
      const f = (s + sliceScroll) / slices;
      const sy = sunY + sunR * (-0.04 + f * 0.95);
      const sh = Math.max(1.2, (0.5 + f * f * 4.8) * (unit / 220));
      bufCtx.fillRect(cx - sunR - 2, sy, sunR * 2 + 4, sh);
    }
    bufCtx.restore();
  }

  // 3c. Retro Synthwave Wireframe / Neon-Edged Mountains along Horizon
  if (p.retroMountains) {
    bufCtx.save();
    const bgMt = /^#[0-9a-f]{3,8}$/i.test(p.bgColor) ? p.bgColor : '#060414';
    const layers = [
      { seed: 1.0, amp: unit * 0.16, hue: moodHue, alpha: 0.72, drift: t * 0.08 },
      { seed: 2.3, amp: unit * 0.10, hue: goldHue, alpha: 0.92, drift: t * 0.16 }
    ];
    layers.forEach((ly) => {
      const segs = 28;
      bufCtx.beginPath();
      bufCtx.moveTo(0, retroHorizonY);
      for (let i = 0; i <= segs; i++) {
        const frac = i / segs;
        const x = frac * bw;
        // Valley dip in center so the sun/subject frames cleanly between twin peaks
        const valley = 0.25 + 0.75 * Math.pow(Math.abs(frac - 0.5) * 2, 0.85);
        const ridge = Math.abs(Math.sin(frac * 9.5 * ly.seed + ly.drift)) * 0.65
          + Math.abs(Math.sin(frac * 21.0 * ly.seed - ly.drift * 1.3)) * 0.35;
        const y = retroHorizonY - ridge * ly.amp * valley * (0.9 + bass * 0.14);
        bufCtx.lineTo(x, y);
      }
      bufCtx.lineTo(bw, retroHorizonY);
      bufCtx.closePath();
      bufCtx.globalCompositeOperation = 'source-over';
      bufCtx.fillStyle = bgMt;
      bufCtx.fill();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.strokeStyle = `hsla(${ly.hue}, 96%, 68%, ${ly.alpha})`;
      bufCtx.lineWidth = 1.4;
      bufCtx.stroke();
    });
    bufCtx.restore();
  }

  // 3d. Classic Digital Matrix Falling Rain Columns
  if (p.matrix) {
    const colW = Math.max(8, Math.round(bw / 26));
    const colCount = Math.ceil(bw / colW);
    if (milkMatrixCols.length !== colCount) {
      milkMatrixCols = Array.from({ length: colCount }, () => ({
        y: Math.random() * bh,
        speed: 0.9 + Math.random() * 1.9,
        len: 4 + Math.floor(Math.random() * 7)
      }));
    }
    const glyphs = '01アイウエオカキクケコサシスセソ79XZ';
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.font = `bold ${Math.max(8, colW - 2)}px monospace`;
    for (let i = 0; i < colCount; i++) {
      const col = milkMatrixCols[i];
      col.y += col.speed * (p.particleSpeed || 1.0) * (1.2 + treble * 1.5);
      if (col.y - col.len * colW > bh) {
        col.y = -Math.random() * bh * 0.5;
        col.speed = 0.9 + Math.random() * 1.9;
      }
      const x = i * colW + 2;
      for (let k = 0; k < col.len; k++) {
        const gy = col.y - k * colW;
        if (gy < -colW || gy > bh + colW) continue;
        const ch = glyphs[(Math.floor(t * 8 + i * 7 + k * 3)) % glyphs.length];
        const a = (1 - k / col.len) * (k === 0 ? 0.9 : 0.58);
        bufCtx.fillStyle = k === 0
          ? `rgba(235, 255, 245, ${a.toFixed(2)})`
          : `hsla(${goldHue}, 95%, 60%, ${a.toFixed(2)})`;
        bufCtx.fillText(ch, x, gy);
      }
    }
    bufCtx.restore();
  }

  // 4. Perspective Starlight / Cyber Runway Floor
  if (p.runway) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    const runwayY = (p.retroSun || p.retroMountains) ? retroHorizonY : footY;
    const floorBottom = bh * 0.96;
    const floorH = Math.max(36, floorBottom - runwayY);

    const horLine = bufCtx.createLinearGradient(0, runwayY, bw, runwayY);
    horLine.addColorStop(0, 'rgba(0,0,0,0)');
    horLine.addColorStop(0.5, `hsla(${goldHue}, 95%, 78%, ${(0.55 + mid * 0.25).toFixed(2)})`);
    horLine.addColorStop(1, 'rgba(0,0,0,0)');
    bufCtx.strokeStyle = horLine;
    bufCtx.lineWidth = 1.6;
    bufCtx.beginPath();
    bufCtx.moveTo(0, runwayY);
    bufCtx.lineTo(bw, runwayY);
    bufCtx.stroke();

    const laneCount = 9;
    for (let i = 0; i < laneCount; i++) {
      const frac = (i / (laneCount - 1)) - 0.5;
      const xTop = cx + frac * bw * 0.26;
      const xBot = cx + frac * bw * 1.65;
      const laneG = bufCtx.createLinearGradient(xTop, runwayY, xBot, floorBottom);
      const a = (1 - Math.abs(frac) * 1.35) * (0.56 + mid * 0.22);
      laneG.addColorStop(0, 'rgba(0, 0, 0, 0)');
      laneG.addColorStop(0.18, `hsla(${moodHue}, 92%, 72%, ${Math.max(0.08, a).toFixed(2)})`);
      laneG.addColorStop(0.85, `hsla(${goldHue}, 90%, 68%, ${Math.max(0.04, a * 0.55).toFixed(2)})`);
      laneG.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.strokeStyle = laneG;
      bufCtx.lineWidth = 1.45;
      bufCtx.beginPath();
      bufCtx.moveTo(xTop, runwayY);
      bufCtx.lineTo(xBot, floorBottom);
      bufCtx.stroke();
    }

    const barCount = 7;
    const scroll = (t * 0.48 * p.particleSpeed) % 1;
    for (let b = 0; b < barCount; b++) {
      const z = (b + scroll) / barCount;
      const persp = z * z;
      const y = runwayY + persp * floorH;
      const halfW = bw * (0.16 + persp * 0.48);
      const barAlpha = Math.sin(z * Math.PI) * (0.62 + bass * 0.25);
      const barG = bufCtx.createLinearGradient(cx - halfW, y, cx + halfW, y);
      barG.addColorStop(0, 'rgba(0, 0, 0, 0)');
      barG.addColorStop(0.5, `hsla(${goldHue}, 96%, 78%, ${barAlpha.toFixed(2)})`);
      barG.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.strokeStyle = barG;
      bufCtx.lineWidth = 1.3 + persp * 1.8;
      bufCtx.beginPath();
      bufCtx.moveTo(cx - halfW, y);
      bufCtx.lineTo(cx + halfW, y);
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 5. Volumetric Heavenly / Stage Light Rays
  if (p.imageRays) {
    const rayCount = 9;
    const maxLen = Math.hypot(bw, bh) * 0.78;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy - unit * 0.06);
    for (let i = 0; i < rayCount; i++) {
      const fan = -Math.PI * 0.88 + (i / (rayCount - 1)) * Math.PI * 0.76 + Math.sin(t * 0.55 + i) * 0.06;
      const shimmer = 0.45 + 0.55 * Math.sin(t * 2.1 + i * 1.7);
      const alpha = Math.min(0.24, (0.065 + mid * 0.08 + kick * 0.09) * shimmer);
      const spread = 0.045 + (i % 2) * 0.018;
      const len = maxLen * (0.68 + 0.32 * shimmer);
      const rHue = (goldHue + (i - 4) * 18 + 360) % 360;

      const grad = bufCtx.createLinearGradient(0, 0, Math.cos(fan) * len, Math.sin(fan) * len);
      grad.addColorStop(0, `hsla(${rHue}, 92%, 72%, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.5, `hsla(${(rHue + 24) % 360}, 88%, 60%, ${(alpha * 0.4).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      bufCtx.fillStyle = grad;
      bufCtx.beginPath();
      bufCtx.moveTo(0, 0);
      bufCtx.lineTo(Math.cos(fan - spread) * len, Math.sin(fan - spread) * len);
      bufCtx.lineTo(Math.cos(fan + spread) * len, Math.sin(fan + spread) * len);
      bufCtx.closePath();
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 6. Sweeping Concert / Club Diagonal Laser Beams
  if (p.lasers) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    const anchors = [[0, 0], [bw, 0], [bw * 0.25, 0], [bw * 0.75, 0]];
    anchors.forEach(([ax, ay], idx) => {
      const sweep = Math.PI * 0.5 + Math.sin(t * (1.1 + idx * 0.28) + idx * 1.5) * 0.65;
      const len = Math.hypot(bw, bh) * 0.95;
      const lx = ax + Math.cos(sweep) * len;
      const ly = ay + Math.sin(sweep) * len;
      const h = idx % 2 === 0 ? goldHue : moodHue;
      const a = 0.28 + treble * 0.32 + kick * 0.24;
      const g = bufCtx.createLinearGradient(ax, ay, lx, ly);
      g.addColorStop(0, `hsla(${h}, 98%, 74%, ${Math.min(0.85, a).toFixed(2)})`);
      g.addColorStop(0.6, `hsla(${h}, 95%, 60%, ${(a * 0.35).toFixed(2)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bufCtx.strokeStyle = g;
      bufCtx.lineWidth = 1.8 + kick * 1.6;
      bufCtx.beginPath();
      bufCtx.moveTo(ax, ay);
      bufCtx.lineTo(lx, ly);
      bufCtx.stroke();
    });
    bufCtx.restore();
  }

  // 7. Grand Sacred Broken Eclipse Halo & Celestial Compass
  if (p.halo) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(imgX, haloCenterY);
    const haloR1 = unit * (0.28 + mid * 0.02);
    const haloR2 = unit * (0.37 + bass * 0.025);
    const haloR3 = unit * (0.44 + treble * 0.02);

    bufCtx.strokeStyle = `hsla(${goldHue}, 96%, 76%, ${(0.82 + treble * 0.16).toFixed(2)})`;
    bufCtx.lineWidth = 2.0;
    for (let a = 0; a < 3; a++) {
      const start = t * 0.34 + (a * Math.PI * 2) / 3;
      bufCtx.beginPath();
      bufCtx.arc(0, 0, haloR1, start, start + 1.35);
      bufCtx.stroke();
    }

    bufCtx.strokeStyle = `hsla(${moodHue}, 95%, 74%, ${(0.68 + mid * 0.20).toFixed(2)})`;
    bufCtx.lineWidth = 1.6;
    for (let a = 0; a < 4; a++) {
      const start = -t * 0.24 + (a * Math.PI) / 2;
      bufCtx.beginPath();
      bufCtx.arc(0, 0, haloR2, start, start + 0.92);
      bufCtx.stroke();
    }

    bufCtx.strokeStyle = `hsla(${goldHue}, 94%, 78%, 0.55)`;
    bufCtx.lineWidth = 1.25;
    for (let k = 0; k < 16; k++) {
      const ang = t * 0.14 + (k / 16) * Math.PI * 2;
      const tickIn = haloR2 + 4;
      const tickOut = haloR2 + (k % 4 === 0 ? 14 : 7);
      bufCtx.beginPath();
      bufCtx.moveTo(Math.cos(ang) * tickIn, Math.sin(ang) * tickIn);
      bufCtx.lineTo(Math.cos(ang) * tickOut, Math.sin(ang) * tickOut);
      bufCtx.stroke();
    }

    for (let d = 0; d < 4; d++) {
      const ang = -t * 0.30 + (d * Math.PI) / 2;
      const dx = Math.cos(ang) * haloR3;
      const dy = Math.sin(ang) * haloR3;
      const ds = 4.2 + treble * 2.5;
      bufCtx.fillStyle = `hsla(${d % 2 === 0 ? goldHue : moodHue}, 100%, 82%, 0.85)`;
      bufCtx.beginPath();
      bufCtx.moveTo(dx, dy - ds);
      bufCtx.lineTo(dx + ds * 0.65, dy);
      bufCtx.lineTo(dx, dy + ds);
      bufCtx.lineTo(dx - ds * 0.65, dy);
      bufCtx.closePath();
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 8. Radial Spectrum Ring EQ orbiting outside subject
  if (p.ringEq) {
    const bars = 40;
    const baseR = unit * 0.31;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = 0; i < bars; i++) {
      const a = (i / bars) * Math.PI * 2 - Math.PI / 2 + t * 0.15;
      let val = 0;
      if (!corsSilent && freqData && freqData.length > 0) {
        val = (freqData[Math.floor((i / bars) * Math.min(48, freqData.length))] || 0) / 255;
      } else {
        val = 0.2 + Math.abs(Math.sin(i * 0.45 + t * 3.2)) * (0.35 + bass * 0.5);
      }
      const barLen = 4 + val * (unit * 0.14);
      const h = (goldHue + (i / bars) * 140) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 95%, 68%, ${(0.45 + val * 0.48).toFixed(2)})`;
      bufCtx.lineWidth = 2.0;
      bufCtx.beginPath();
      bufCtx.moveTo(imgX + Math.cos(a) * baseR, imgY + Math.sin(a) * baseR);
      bufCtx.lineTo(imgX + Math.cos(a) * (baseR + barLen), imgY + Math.sin(a) * (baseR + barLen));
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 9. Flowing Audio-Reactive Aurora Ribbons
  if (p.imageAurora) {
    const pts = 52;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let layer = 0; layer < 2; layer++) {
      const yBase = cy + (layer === 0 ? -unit * 0.10 : unit * 0.16) + Math.sin(t * (1.0 + layer * 0.4)) * 10;
      const wHue = layer === 0 ? moodHue : goldHue;
      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const env = Math.sin(frac * Math.PI);
        let wv = 0;
        if (!corsSilent && timeData && timeData.length > 0) {
          const ti = Math.floor(((i + layer * 13) % pts) / pts * timeData.length);
          wv = ((timeData[ti] - 128) / 128) * 0.35;
        } else {
          wv = Math.sin(frac * Math.PI * 4 + t * 2.6 + layer * 1.4) * (0.22 + bass * 0.3);
        }
        const y = yBase + wv * (22 + kick * 28) * env + Math.sin(frac * 5.5 + t * 2.1 + layer) * (8 + mid * 10) * env;
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.strokeStyle = `hsla(${wHue}, 92%, 64%, ${(0.46 + kick * 0.24).toFixed(2)})`;
      bufCtx.lineWidth = 1.6 + kick * 1.4;
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 10. Dual Calligraphic Silk Ribbons unwinding off left & right sides/wingtips
  if (p.wingSilk) {
    const wingSpanX = Math.max(unit * 0.22, drawW * 0.44);
    const wingBaseY = imgY - drawH * 0.04;
    const lTipX = imgX - wingSpanX + Math.sin(t * 1.45) * (unit * 0.055);
    const lTipY = wingBaseY + Math.cos(t * 1.15) * (unit * 0.085) - mid * 10;
    const rTipX = imgX + wingSpanX - Math.sin(t * 1.45 + 0.5) * (unit * 0.055);
    const rTipY = wingBaseY + Math.cos(t * 1.15 + 0.5) * (unit * 0.085) - mid * 10;

    seraphSilkL.push({ x: lTipX, y: lTipY });
    seraphSilkR.push({ x: rTipX, y: rTipY });
    for (const pt of seraphSilkL) { pt.x -= 0.95 + mid * 0.6; pt.y -= 0.55 - Math.sin(t * 1.7 + pt.x * 0.035) * 0.55; }
    for (const pt of seraphSilkR) { pt.x += 0.95 + mid * 0.6; pt.y -= 0.55 - Math.sin(t * 1.7 + pt.x * 0.035) * 0.55; }
    if (seraphSilkL.length > 42) seraphSilkL.shift();
    if (seraphSilkR.length > 42) seraphSilkR.shift();

    const drawSilk = (pts, hue) => {
      if (pts.length < 3) return;
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        const f = i / pts.length;
        const a = f * (0.82 + treble * 0.16);
        bufCtx.strokeStyle = `hsla(${hue}, 95%, 74%, ${a.toFixed(2)})`;
        bufCtx.lineWidth = 1.0 + f * 3.4;
        bufCtx.beginPath();
        bufCtx.moveTo(pts[i - 1].x, pts[i - 1].y);
        bufCtx.lineTo(pts[i].x, pts[i].y);
        bufCtx.stroke();
      }
      bufCtx.restore();
    };
    drawSilk(seraphSilkL, goldHue);
    drawSilk(seraphSilkR, moodHue);
  }

  // 11. Occasional Electric Plasma Lightning Bolts on strong beat/treble peaks
  if (p.lightning) {
    if ((kick > 0.48 || treble > 0.42) && milkBolts.length < 2 && Math.random() < 0.22) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const pts = [];
      let bx = cx + side * unit * 0.14;
      let by = cy - unit * 0.36;
      pts.push([bx, by]);
      for (let s = 1; s <= 7; s++) {
        bx += side * (bw * 0.05) + (Math.random() - 0.5) * 28;
        by += bh * 0.11;
        pts.push([bx, by]);
      }
      milkBolts.push({ pts, life: 1.0, hue: Math.random() < 0.5 ? moodHue : goldHue });
    }
    if (milkBolts.length > 0) {
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.lineCap = 'round';
      bufCtx.lineJoin = 'round';
      for (let i = milkBolts.length - 1; i >= 0; i--) {
        const bolt = milkBolts[i];
        bolt.life -= 0.085;
        if (bolt.life <= 0) { milkBolts.splice(i, 1); continue; }
        bufCtx.beginPath();
        bolt.pts.forEach(([x, y], idx) => (idx === 0 ? bufCtx.moveTo(x, y) : bufCtx.lineTo(x, y)));
        bufCtx.strokeStyle = `hsla(${bolt.hue}, 98%, 74%, ${(bolt.life * 0.7).toFixed(2)})`;
        bufCtx.lineWidth = 3.2 * bolt.life;
        bufCtx.stroke();
        bufCtx.strokeStyle = `rgba(255, 255, 255, ${(bolt.life * 0.92).toFixed(2)})`;
        bufCtx.lineWidth = 1.1;
        bufCtx.stroke();
      }
      bufCtx.restore();
    }
  }

  // 12. Perspective Floor Footstep Ripples
  if (p.footRipple) {
    const stepPhase = t * 1.45;
    const stepHalf = Math.floor(stepPhase / Math.PI);
    const shouldStep = (kick > 0.34 && milkFootRipples.length < 4 && (milkFootRipples.length === 0 || milkFootRipples[milkFootRipples.length - 1].r > 0.16))
      || (p.imageAnim === 'walk' && stepHalf !== lastFootStepHalf && milkFootRipples.length < 4);
    if (shouldStep) {
      lastFootStepHalf = stepHalf;
      const footSide = (stepHalf % 2 === 0 ? -1 : 1) * unit * 0.04;
      milkFootRipples.push({ x: cx + footSide, y: footY, r: 0.05, alpha: 0.78 + kick * 0.20, hue: goldHue });
    }
    if (milkFootRipples.length > 0) {
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      for (let i = milkFootRipples.length - 1; i >= 0; i--) {
        const rp = milkFootRipples[i];
        rp.r += 0.010 + kick * 0.012;
        rp.alpha *= 0.945;
        if (rp.alpha < 0.03 || rp.r > 0.74) { milkFootRipples.splice(i, 1); continue; }
        const rx = unit * rp.r;
        const ry = rx * 0.24;
        bufCtx.strokeStyle = `hsla(${rp.hue}, 96%, 76%, ${rp.alpha.toFixed(2)})`;
        bufCtx.lineWidth = 1.4 + rp.alpha * 1.5;
        bufCtx.beginPath();
        bufCtx.ellipse(rp.x, rp.y, rx, ry, 0, 0, Math.PI * 2);
        bufCtx.stroke();
      }
      bufCtx.restore();
    }
  }

  // 13. Classic Retro CRT Oscilloscope / Synthwave Dual Neon Soundwave
  if (p.retroWave) {
    const pts = 72;
    const waveY = p.retroSun || p.retroMountains ? retroHorizonY : cy;
    const amp = bh * (0.20 + bass * 0.14 + kick * 0.12);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    bufCtx.lineJoin = 'round';

    const drawTrace = (hue, yShift, width, alpha, phaseOff, mirror = false) => {
      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const env = Math.sin(frac * Math.PI);
        let s = 0;
        if (!corsSilent && timeData && timeData.length > 0) {
          const ti = Math.floor(((i + Math.round(phaseOff * 6)) % pts) / pts * timeData.length);
          s = (timeData[ti] - 128) / 128;
        } else {
          s = Math.sin(frac * Math.PI * 6 + t * 4.2 + phaseOff) * (0.36 + bass * 0.42)
            + Math.sin(frac * Math.PI * 13 - t * 6.5 + phaseOff) * (0.18 + treble * 0.34);
        }
        if (mirror) s = -s;
        const y = waveY + yShift + s * amp * (0.32 + env * 0.68);
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.strokeStyle = `hsla(${hue}, 98%, 68%, ${alpha.toFixed(2)})`;
      bufCtx.lineWidth = width;
      bufCtx.stroke();
    };

    // Outer phosphor glow + mirrored twin echo + sharp bright CRT core
    drawTrace(moodHue, 0, 5.2, 0.24 + kick * 0.14, 0, false);
    drawTrace(goldHue, 0, 2.2, 0.88, 0, false);
    drawTrace(moodHue, 0, 1.5, 0.56, 0.45, true);

    // Hot white oscilloscope center filament
    bufCtx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const frac = i / pts;
      const x = frac * bw;
      const env = Math.sin(frac * Math.PI);
      let s = 0;
      if (!corsSilent && timeData && timeData.length > 0) {
        const ti = Math.floor((i / pts) * timeData.length);
        s = (timeData[ti] - 128) / 128;
      } else {
        s = Math.sin(frac * Math.PI * 6 + t * 4.2) * (0.36 + bass * 0.42)
          + Math.sin(frac * Math.PI * 13 - t * 6.5) * (0.18 + treble * 0.34);
      }
      const y = waveY + s * amp * (0.32 + env * 0.68);
      if (i === 0) bufCtx.moveTo(x, y);
      else bufCtx.lineTo(x, y);
    }
    bufCtx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    bufCtx.lineWidth = 0.9;
    bufCtx.stroke();
    bufCtx.restore();
  }

  // 14. Classic Retro Winamp / Hi-Fi Segmented LED Spectrum Bars + Peak Hold
  if (p.retroBars) {
    const bars = 24;
    if (milkRetroPeaks.length !== bars) milkRetroPeaks = new Array(bars).fill(0);
    const padX = bw * 0.06;
    const usableW = bw - padX * 2;
    const slotW = usableW / bars;
    const barW = Math.max(2, slotW * 0.72);
    const baseY = bh * 0.90;
    const maxH = bh * 0.36;
    const segH = Math.max(2.5, maxH / 14);
    const segGap = 1.4;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < bars; i++) {
      let val = 0;
      if (!corsSilent && freqData && freqData.length > 0) {
        const bin = Math.floor((i / bars) * Math.min(44, freqData.length));
        val = (freqData[bin] || 0) / 255;
      } else {
        const wave = Math.abs(Math.sin(i * 0.48 + t * 3.8)) * 0.55 + Math.abs(Math.cos(i * 0.9 - t * 2.4)) * 0.35;
        val = Math.min(1, wave * (0.32 + bass * 0.75));
      }
      if (val > milkRetroPeaks[i]) milkRetroPeaks[i] = val;
      else milkRetroPeaks[i] = Math.max(0, milkRetroPeaks[i] - 0.014);

      const x = padX + i * slotW + (slotW - barW) * 0.5;
      const litSegs = Math.round((val * maxH) / (segH + segGap));
      for (let s = 0; s < litSegs; s++) {
        const f = s / 14;
        const y = baseY - (s + 1) * (segH + segGap);
        const h = (moodHue + (goldHue - moodHue + 360) % 360 * f) % 360;
        bufCtx.fillStyle = `hsla(${h}, 96%, ${(56 + f * 20).toFixed(0)}%, ${(0.55 + f * 0.38).toFixed(2)})`;
        bufCtx.fillRect(x, y, barW, segH);
      }

      // Floating LED peak-hold cap
      const peakY = baseY - milkRetroPeaks[i] * maxH - segH;
      if (milkRetroPeaks[i] > 0.04) {
        bufCtx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        bufCtx.fillRect(x, peakY, barW, Math.max(1.5, segH * 0.65));
      }
    }
    bufCtx.restore();
  }
}

function drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick) {
  const goldHue = pal.primaryHue;
  const moodHue = pal.secondaryHue;
  const spd = p.particleSpeed || 1.0;
  const types = new Set(p.particles || []);
  if (p.sparkCount > 0) types.add('sparks');
  if (p.featherCount > 0) types.add('feathers');

  // 1. Sparks (outward radial)
  if (types.has('sparks')) {
    const cnt = p.sparkCount || p.particleCount || 26;
    drawMilkSparks(bufCtx, bw, bh, cx, cy, unit, pal.rgb, { ...p, sparkCount: cnt, sparkSpeed: (p.sparkSpeed || 1.0) * spd }, bass + kick * 0.85, treble, t);
  }

  // 2. Embers (dreamy slow-rising golden & moonlit ash — NEVER jerky)
  if (types.has('embers')) {
    const cnt = p.particleCount || 36;
    while (seraphEmbers.length < cnt) seraphEmbers.push(spawnSeraphEmber(true));
    if (seraphEmbers.length > cnt) seraphEmbers.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < seraphEmbers.length; i++) {
      const em = seraphEmbers[i];
      em.phase += 0.022 * em.driftFreq * spd;
      em.x += Math.sin(em.phase) * em.driftAmp;
      em.y -= em.vy * spd * (0.9 + mid * 0.35);
      em.life -= 0.0028 * spd;
      if (em.life <= 0 || em.y < -0.52) { seraphEmbers[i] = spawnSeraphEmber(false); continue; }
      const ex = cx + em.x * bw;
      const ey = cy + em.y * bh;
      const fade = Math.sin(Math.min(1, em.life) * Math.PI);
      const twinkle = 0.6 + 0.4 * Math.sin(em.phase * 2.2);
      const alpha = Math.min(0.95, fade * twinkle * (0.82 + treble * 0.18));
      const eHue = em.warm ? goldHue : moodHue;
      const r = (1.6 + em.size * 1.4) * (unit / 230);

      const g = bufCtx.createRadialGradient(ex, ey, 0.2, ex, ey, r * 3.6);
      g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
      g.addColorStop(0.35, `hsla(${eHue}, 96%, 72%, ${(alpha * 0.78).toFixed(2)})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(ex, ey, r * 3.6, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 3. Feathers (curved luminous feathers drifting off sides/wings)
  if (types.has('feathers')) {
    const cnt = p.featherCount || p.particleCount || 16;
    while (milkFeathers.length < cnt) milkFeathers.push(spawnMilkFeather(false));
    if (milkFeathers.length > cnt) milkFeathers.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < milkFeathers.length; i++) {
      const f = milkFeathers[i];
      f.swayPhase += 0.024 * f.swaySpeed * spd;
      f.x += (f.vx + Math.sin(f.swayPhase) * 0.0022) * spd;
      f.y += f.vy * spd * (0.8 + mid * 0.5);
      f.life -= 0.004 * spd;
      if (f.life <= 0 || Math.abs(f.x) > 0.62 || f.y > 0.56) { milkFeathers[i] = spawnMilkFeather(true); continue; }
      const fx = cx + f.x * bw;
      const fy = cy + f.y * bh;
      const fade = Math.sin(Math.min(1, f.life) * Math.PI);
      const alpha = Math.min(0.88, fade * (0.68 + treble * 0.28));
      const fHue = (goldHue + f.hueOff + 360) % 360;
      const fl = f.size * (unit / 210);

      bufCtx.save();
      bufCtx.translate(fx, fy);
      bufCtx.rotate(f.rot + Math.sin(f.swayPhase) * 0.45);
      bufCtx.beginPath();
      bufCtx.moveTo(0, -fl);
      bufCtx.quadraticCurveTo(fl * 0.52, -fl * 0.15, 0, fl);
      bufCtx.quadraticCurveTo(-fl * 0.52, -fl * 0.15, 0, -fl);
      bufCtx.closePath();
      bufCtx.fillStyle = `hsla(${fHue}, 92%, 78%, ${(alpha * 0.58).toFixed(2)})`;
      bufCtx.fill();
      bufCtx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(2)})`;
      bufCtx.lineWidth = 0.85;
      bufCtx.stroke();
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 4. Petals (swirling sakura / autumn petals drifting diagonally)
  if (types.has('petals')) {
    const cnt = p.particleCount || 24;
    while (milkPetals.length < cnt) milkPetals.push(spawnMilkPetal(true));
    if (milkPetals.length > cnt) milkPetals.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < milkPetals.length; i++) {
      const pt = milkPetals[i];
      pt.phase += 0.03 * spd;
      pt.rot += pt.spin * spd;
      pt.x += (pt.vx + Math.sin(pt.phase) * 0.0018) * spd;
      pt.y += pt.vy * spd * (0.85 + mid * 0.45);
      if (pt.y > 1.08 || pt.x > 1.15) { milkPetals[i] = spawnMilkPetal(false); continue; }
      const px = pt.x * bw, py = pt.y * bh;
      const h = (goldHue + pt.hueOff + 360) % 360;
      const s = pt.size * (unit / 230);
      const flip = 0.45 + 0.55 * Math.abs(Math.cos(pt.phase));

      bufCtx.save();
      bufCtx.translate(px, py);
      bufCtx.rotate(pt.rot);
      bufCtx.scale(1, flip);
      bufCtx.beginPath();
      bufCtx.moveTo(0, -s);
      bufCtx.bezierCurveTo(s * 0.9, -s * 0.6, s * 0.8, s * 0.7, 0, s);
      bufCtx.bezierCurveTo(-s * 0.8, s * 0.7, -s * 0.9, -s * 0.6, 0, -s);
      bufCtx.fillStyle = `hsla(${h}, 90%, 78%, 0.74)`;
      bufCtx.fill();
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 5. Snow / Winter Stardust
  if (types.has('snow')) {
    const cnt = p.particleCount || 42;
    while (milkSnow.length < cnt) milkSnow.push(spawnMilkSnow(true));
    if (milkSnow.length > cnt) milkSnow.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < milkSnow.length; i++) {
      const sn = milkSnow[i];
      sn.phase += 0.02 * spd;
      sn.x += Math.sin(sn.phase) * 0.0009 * spd;
      sn.y += sn.vy * spd;
      if (sn.y > 1.04) { milkSnow[i] = spawnMilkSnow(false); continue; }
      const sx = ((sn.x % 1) + 1) % 1 * bw;
      const sy = sn.y * bh;
      const r = sn.size * (unit / 220);
      bufCtx.fillStyle = `rgba(235, 246, 255, ${(sn.alpha * (0.75 + treble * 0.25)).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, r, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 6. Neon Rain Streaks
  if (types.has('rain')) {
    const cnt = p.particleCount || 36;
    while (milkRain.length < cnt) milkRain.push(spawnMilkRain(true));
    if (milkRain.length > cnt) milkRain.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = 0; i < milkRain.length; i++) {
      const rn = milkRain[i];
      rn.x -= rn.speed * 0.22 * spd;
      rn.y += rn.speed * spd;
      if (rn.y > 1.06 || rn.x < -0.1) { milkRain[i] = spawnMilkRain(false); continue; }
      const rx = rn.x * bw, ry = rn.y * bh;
      bufCtx.strokeStyle = `hsla(${moodHue}, 92%, 76%, ${(rn.alpha * (0.75 + treble * 0.3)).toFixed(2)})`;
      bufCtx.lineWidth = 1.05;
      bufCtx.beginPath();
      bufCtx.moveTo(rx, ry);
      bufCtx.lineTo(rx + rn.len * 0.22, ry - rn.len);
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 7. Orbiting Fireflies
  if (types.has('fireflies')) {
    drawWarpFireflies(bufCtx, bw, bh, imgX / bw, imgY / bh, p.imageScale * 1.15, kick * 0.5, 0.85, true, goldHue);
  }

  // 8. 3D Crystal Shards
  if (types.has('shards')) {
    drawWarpShards(bufCtx, bw, bh, cx, cy, bass, kick * 0.7, 0.85, true, moodHue);
  }

  // 9. Translucent Rising Bokeh Bubbles
  if (types.has('bubbles')) {
    const cnt = p.particleCount || 18;
    while (milkBubbles.length < cnt) milkBubbles.push(spawnMilkBubble(true));
    if (milkBubbles.length > cnt) milkBubbles.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < milkBubbles.length; i++) {
      const bb = milkBubbles[i];
      bb.phase += 0.025 * spd;
      bb.x += Math.sin(bb.phase) * 0.0012 * spd;
      bb.y -= bb.vy * spd * (0.85 + mid * 0.35);
      if (bb.y < -0.1) { milkBubbles[i] = spawnMilkBubble(false); continue; }
      const bx = bb.x * bw, by = bb.y * bh;
      const r = bb.r * (unit / 230) * (1 + bass * 0.2);
      const h = (moodHue + bb.hueOff + 360) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 92%, 76%, 0.52)`;
      bufCtx.lineWidth = 1.1;
      bufCtx.beginPath();
      bufCtx.arc(bx, by, r, 0, Math.PI * 2);
      bufCtx.stroke();
      bufCtx.fillStyle = `rgba(255, 255, 255, 0.45)`;
      bufCtx.beginPath();
      bufCtx.arc(bx - r * 0.32, by - r * 0.32, Math.max(0.8, r * 0.18), 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }
}

function renderImageMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, rawP, imageEl, freqData, timeData, bass, mid, treble, t, kick = 0, corsSilent = true, hueShift = 0) {
  const p = expandScenePreset(rawP);
  const cx = bw * p.cx;
  const cy = bh * p.cy;
  const unit = Math.min(bw, bh);
  const pal = resolveMilkPalette(p, t);

  // 1. Feedback pass (radial | mist | tunnel | swirl | none)
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  const bgFill = /^#[0-9a-f]{3,8}$/i.test(p.bgColor) ? p.bgColor : '#03050c';
  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = bgFill;
  bufCtx.fillRect(0, 0, bw, bh);

  const fb = p.feedbackMode || 'radial';
  if (fb === 'mist') {
    bufCtx.globalAlpha = 0.78;
    bufCtx.drawImage(prev, 0, -0.7);
  } else if (fb === 'swirl') {
    const z = Math.max(1.012, p.zoom) + kick * 0.032;
    bufCtx.translate(cx, cy);
    bufCtx.rotate((p.rot || 0.012) + mid * 0.008);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = Math.min(0.84, Math.max(0.70, p.decay * 0.90));
    bufCtx.drawImage(prev, -cx, -cy);
  } else if (fb === 'tunnel') {
    const tx = cx + Math.sin(t * 0.55) * bw * 0.14;
    const ty = cy + Math.cos(t * 0.42) * bh * 0.08;
    const z = Math.max(1.018, p.zoom) + kick * 0.04;
    bufCtx.translate(tx, ty);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = 0.76;
    bufCtx.drawImage(prev, -tx, -ty);
  } else if (fb !== 'none') {
    const z = Math.max(1.015, p.zoom) + kick * 0.05 + bass * 0.016;
    const decay = Math.min(0.84, Math.max(0.72, p.decay * 0.90));
    bufCtx.translate(cx, cy);
    bufCtx.rotate(p.rot);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = decay;
    bufCtx.drawImage(prev, -cx, -cy);
  }
  bufCtx.restore();

  // 2. Compute subject transform & choreography (walk | float | orbit | breathe | sway | spin | none)
  const nw = imageEl ? imageEl.naturalWidth : 0;
  const nh = imageEl ? imageEl.naturalHeight : 0;
  const aspect = (nw > 0 && nh > 0) ? (nw / nh) : 1.0;

  let offX = 0, offY = 0, rotAng = 0, animScale = 1.0;
  const anim = p.imageAnim;
  if (anim === 'walk') {
    const stride = t * 1.45;
    offY = -Math.abs(Math.sin(stride)) * (unit * 0.018);
    offX = Math.sin(stride) * (unit * 0.014);
    rotAng = Math.sin(stride) * 0.025;
    animScale = 1 + Math.sin(t * 0.9) * 0.03;
  } else if (anim === 'float') {
    offY = Math.sin(t * 1.25) * (unit * 0.042);
    offX = Math.cos(t * 0.72) * (unit * 0.018);
    rotAng = Math.sin(t * 0.85) * 0.04;
  } else if (anim === 'orbit') {
    offX = Math.sin(t * 0.65) * (bw * 0.14);
    offY = Math.cos(t * 0.52) * (bh * 0.08);
    animScale = 0.86 + Math.sin(t * 0.45) * 0.16;
  } else if (anim === 'breathe') {
    animScale = 0.80 + Math.sin(t * 0.75) * 0.22;
  } else if (anim === 'sway') {
    rotAng = Math.sin(t * 1.15) * 0.12;
    offX = Math.sin(t * 1.15) * (unit * 0.02);
  } else if (anim === 'spin') {
    rotAng = t * 0.45;
  }

  const beatAmt = p.beatStrength !== null ? p.beatStrength : (p.imageBeat ? 0.24 : 0);
  const beatScale = 1 + kick * beatAmt + (p.imageBeat ? bass * 0.035 : 0);
  const maxBox = unit * p.imageScale * animScale * beatScale;
  const drawW = aspect >= 1 ? maxBox : maxBox * aspect;
  const drawH = aspect >= 1 ? maxBox / aspect : maxBox;
  const imgX = cx + offX;
  const imgY = cy + offY;
  const footY = imgY + drawH * 0.485;

  // 3. Modular Stage & Atmosphere Layers behind the subject
  drawModularStageLayers(bufCtx, bw, bh, cx, cy, imgX, imgY, footY, drawW, drawH, unit, p, pal, freqData, timeData, bass, mid, treble, t, kick, corsSilent);

  // 3b. Optional classic MilkDrop shapes & waves layered behind subject (bIncludeMilkWaves=1)
  if (p.includeMilkWaves) {
    drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, t, corsSilent, hueShift);
  }

  // 4. Modular Particle Systems
  drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick);

  // 5. Render custom artwork (with optional mirror-lake reflection, tint, shockwave echo & blend mode)
  if (imageEl && nw > 0 && nh > 0) {
    let spriteSource = imageEl;
    if (p.tintImage) {
      const tw = Math.max(32, Math.round(drawW));
      const th = Math.max(32, Math.round(drawH));
      if (!milkTintCanvas) {
        milkTintCanvas = document.createElement('canvas');
        milkTintCtx = milkTintCanvas.getContext('2d');
      }
      if (milkTintCanvas.width !== tw || milkTintCanvas.height !== th) {
        milkTintCanvas.width = tw;
        milkTintCanvas.height = th;
      }
      milkTintCtx.clearRect(0, 0, tw, th);
      milkTintCtx.globalCompositeOperation = 'source-over';
      milkTintCtx.drawImage(imageEl, 0, 0, tw, th);
      milkTintCtx.globalCompositeOperation = 'source-in';
      milkTintCtx.fillStyle = `rgb(${pal.rgb})`;
      milkTintCtx.fillRect(0, 0, tw, th);
      milkTintCtx.globalCompositeOperation = 'source-over';
      spriteSource = milkTintCanvas;
    }

    // Mirror-lake inverted reflection directly beneath feet
    if (p.mirrorFloor) {
      bufCtx.save();
      bufCtx.translate(imgX, footY);
      bufCtx.scale(1, -0.48);
      bufCtx.transform(1, 0, Math.sin(t * 2.1) * 0.055, 1, 0, 0);
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.globalAlpha = 0.54 + bass * 0.14;
      bufCtx.drawImage(spriteSource, -drawW * 0.5, -drawH, drawW, drawH);
      bufCtx.restore();
    }

    const isNormalBlend = p.imageBlend === 'normal' || p.imageBlend === 'source-over';
    const blendOp = isNormalBlend ? 'source-over' : (p.imageBlend === 'lighten' ? 'lighten' : 'screen');

    // Optional shockwave echo on heavy kicks
    if (p.imageBeat && beatAmt > 0.08 && kick > 0.24) {
      const echoScale = 1.06 + kick * 0.14;
      const ew = drawW * echoScale;
      const eh = drawH * echoScale;
      bufCtx.save();
      bufCtx.translate(imgX, imgY);
      bufCtx.rotate(rotAng);
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.globalAlpha = Math.min(isNormalBlend ? 0.24 : 0.46, kick * (isNormalBlend ? 0.24 : 0.46));
      bufCtx.drawImage(spriteSource, -ew * 0.5, -eh * 0.5, ew, eh);
      bufCtx.restore();
    }

    // Crisp foreground subject
    bufCtx.save();
    bufCtx.translate(imgX, imgY);
    bufCtx.rotate(rotAng);
    bufCtx.globalCompositeOperation = blendOp;
    bufCtx.globalAlpha = p.imageAlpha;
    if (p.imageGlow) {
      if (isNormalBlend) {
        bufCtx.shadowColor = `rgba(${pal.rgb}, 0.45)`;
        bufCtx.shadowBlur = Math.max(4, unit * (0.025 + kick * 0.03));
      } else {
        bufCtx.shadowColor = `rgba(${pal.rgb}, 0.98)`;
        bufCtx.shadowBlur = Math.max(8, unit * (0.08 + kick * 0.22 + bass * 0.05));
      }
    }
    bufCtx.drawImage(spriteSource, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    bufCtx.restore();
  }

  // 6. Optional Retro CRT Scanlines + Soft Vignette post-pass (bScanlines=1)
  if (p.scanlines) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'source-over';
    bufCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < bh; y += 3) {
      bufCtx.fillRect(0, y, bw, 1);
    }
    const vig = bufCtx.createRadialGradient(bw * 0.5, bh * 0.5, Math.min(bw, bh) * 0.28, bw * 0.5, bh * 0.5, Math.max(bw, bh) * 0.72);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    bufCtx.fillStyle = vig;
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }
}

function drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, t, corsSilent, hueShift = 0) {
  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const ph = (idx / total) * Math.PI * 4;
    return Math.sin(ph + t * 3.1) * (0.35 + bass * 0.42) + Math.cos(ph * 2.1 - t * 2.2) * (0.2 + mid * 0.34);
  };

  // Custom Shapes (shapecode_0..3)
  if (p.shapes.length > 0) {
    p.shapes.forEach((sh, idx) => {
      const sx = bw * sh.x;
      const sy = bh * sh.y;
      const rPx = Math.min(bw, bh) * sh.rad * (0.55 + bass * 0.45);
      const angle = sh.ang + t * (0.6 + idx * 0.25);

      bufCtx.save();
      bufCtx.globalCompositeOperation = sh.additive ? 'screen' : 'source-over';
      bufCtx.translate(sx, sy);
      bufCtx.rotate(angle);
      bufCtx.beginPath();
      for (let s = 0; s <= sh.sides; s++) {
        const a = (s / sh.sides) * Math.PI * 2;
        const px = Math.cos(a) * rPx;
        const py = Math.sin(a) * rPx;
        if (s === 0) bufCtx.moveTo(px, py);
        else bufCtx.lineTo(px, py);
      }
      bufCtx.closePath();

      const fillA = Math.min(0.45, sh.a * 0.6);
      const grad = bufCtx.createRadialGradient(0, 0, 1, 0, 0, Math.max(2, rPx));
      grad.addColorStop(0, `rgba(${Math.round(sh.r * 255)}, ${Math.round(sh.g * 255)}, ${Math.round(sh.b * 255)}, ${fillA.toFixed(2)})`);
      grad.addColorStop(1, `rgba(${Math.round(sh.r2 * 255)}, ${Math.round(sh.g2 * 255)}, ${Math.round(sh.b2 * 255)}, ${(sh.a2 * 0.4).toFixed(2)})`);
      bufCtx.fillStyle = grad;
      bufCtx.fill();

      if (sh.ba > 0.02) {
        bufCtx.strokeStyle = `rgba(${Math.round(sh.br * 255)}, ${Math.round(sh.bg * 255)}, ${Math.round(sh.bb * 255)}, ${Math.min(0.85, sh.ba).toFixed(2)})`;
        bufCtx.lineWidth = 1.5;
        bufCtx.stroke();
      }
      bufCtx.restore();
    });
  }

  // Primary MilkDrop Wave (nWaveMode 0..7)
  const waveAlpha = Math.min(1, p.waveAlpha);
  if (waveAlpha > 0.02) {
    let rC = p.waveR, gC = p.waveG, bC = p.waveB;
    if (p.animHue) {
      rC = Math.max(0.15, Math.min(1, rC + Math.sin(t * 1.1 + hueShift) * 0.35));
      gC = Math.max(0.15, Math.min(1, gC + Math.sin(t * 1.4 + 2.1) * 0.35));
      bC = Math.max(0.15, Math.min(1, bC + Math.sin(t * 1.7 + 4.2) * 0.35));
    }
    const strokeCol = `rgba(${Math.round(rC * 255)}, ${Math.round(gC * 255)}, ${Math.round(bC * 255)}, ${waveAlpha.toFixed(2)})`;
    const wx = bw * p.waveX;
    const wy = bh * (1 - p.waveY);
    const scale = Math.min(bw, bh) * 0.24 * Math.min(2.0, p.waveScale);
    const pts = 64;

    bufCtx.save();
    bufCtx.globalCompositeOperation = p.additiveWaves ? 'screen' : 'source-over';
    bufCtx.strokeStyle = strokeCol;
    bufCtx.fillStyle = strokeCol;
    bufCtx.lineWidth = (p.waveThick ? 2.6 : 1.6) + bass * 1.4;
    bufCtx.lineCap = 'round';
    bufCtx.lineJoin = 'round';

    const drawPts = (coords, close = false) => {
      if (p.waveDots) {
        coords.forEach(([px, py]) => {
          bufCtx.beginPath();
          bufCtx.arc(px, py, p.waveThick ? 1.8 : 1.2, 0, Math.PI * 2);
          bufCtx.fill();
        });
      } else {
        bufCtx.beginPath();
        coords.forEach(([px, py], i) => {
          if (i === 0) bufCtx.moveTo(px, py);
          else bufCtx.lineTo(px, py);
        });
        if (close) bufCtx.closePath();
        bufCtx.stroke();
      }
    };

    const mode = p.waveMode % 8;
    if (mode === 0 || mode === 2 || mode === 5) {
      const coords = [];
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2 + t * 0.6;
        const wv = sampleWave(i % pts, pts);
        const rad = scale * (mode === 5 ? 0.5 + Math.abs(wv) * 1.4 : 0.8 + bass * 0.4) + wv * scale * 0.75;
        coords.push([wx + Math.cos(a) * rad, wy + Math.sin(a) * rad]);
      }
      drawPts(coords, mode === 0);
    } else if (mode === 1) {
      const coords = [];
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const a = frac * Math.PI * 6 + t * 1.4;
        const wv = sampleWave(i, pts);
        const rad = frac * scale * 1.4 + wv * scale * 0.4;
        coords.push([wx + Math.cos(a) * rad, wy + Math.sin(a) * rad]);
      }
      drawPts(coords, false);
    } else {
      const passes = (mode === 4 || mode === 7) ? 2 : 1;
      for (let k = 0; k < passes; k++) {
        const yOff = passes === 2 ? (k === 0 ? -bh * 0.12 : bh * 0.12) : 0;
        const coords = [];
        for (let i = 0; i <= pts; i++) {
          const frac = i / pts;
          const x = frac * bw;
          const wv = sampleWave((i + k * 16) % pts, pts);
          const y = wy + yOff + wv * (bh * 0.34) * Math.min(1.6, p.waveScale);
          coords.push([x, y]);
        }
        drawPts(coords, false);
      }
    }
    bufCtx.restore();
  }

  // Custom Waves (wavecode_0..3)
  if (p.waves.length > 0) {
    p.waves.forEach((cw, idx) => {
      bufCtx.save();
      bufCtx.globalCompositeOperation = cw.additive ? 'screen' : 'source-over';
      const col = `rgba(${Math.round(cw.r * 255)}, ${Math.round(cw.g * 255)}, ${Math.round(cw.b * 255)}, ${cw.a.toFixed(2)})`;
      bufCtx.strokeStyle = col;
      bufCtx.fillStyle = col;
      bufCtx.lineWidth = (cw.thick ? 2.4 : 1.4) + bass * 1.2;
      bufCtx.beginPath();
      for (let i = 0; i <= cw.samples; i++) {
        const frac = i / cw.samples;
        const wv = sampleWave((i + idx * 13) % cw.samples, cw.samples);
        const x = frac * bw;
        const y = cy + Math.sin(frac * Math.PI * 4 + t * (2 + idx * 0.6)) * (bh * 0.12) + wv * (bh * 0.28) * Math.min(1.6, cw.scaling);
        if (cw.dots) {
          bufCtx.fillRect(x, y, 2, 2);
        } else if (i === 0) {
          bufCtx.moveTo(x, y);
        } else {
          bufCtx.lineTo(x, y);
        }
      }
      if (!cw.dots) bufCtx.stroke();
      bufCtx.restore();
    });
  }
}

function renderParsedMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, freqData, timeData, p, bass, mid, treble, t, corsSilent, hueShift, imageEl = null, kick = 0) {
  if (imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
    renderImageMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, p, imageEl, freqData, timeData, bass, mid, treble, t, kick, corsSilent, hueShift);
    return;
  }
  if (p.hasCustomScene && !p.silhouette) {
    renderImageMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, p, null, freqData, timeData, bass, mid, treble, t, kick, corsSilent, hueShift);
    return;
  }
  if (p.silhouette === 'angel') {
    renderAngelMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, timeData, p, bass, mid, treble, t, corsSilent);
    return;
  }

  const cx = bw * p.cx;
  const cy = bh * p.cy;

  // 1. Snapshot current frame
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  // 2. Energy-conserving MilkDrop warp transform (prevents additive white-out on any .milk preset)
  const dynZoom = p.zoom + (p.animZoom ? bass * 0.038 : bass * 0.02);
  const dynRot = p.rot + (p.animRot ? Math.sin(t * 0.8) * 0.018 + mid * 0.012 : mid * 0.007);
  const shiftX = p.dx * bw;
  const shiftY = p.dy * bh;

  const echoWeight = p.echoAlpha > 0.02 ? Math.min(0.28, p.echoAlpha * 0.55) : 0;
  const mainWeight = Math.min(0.86, p.decay * 0.90) * (1 - echoWeight * 0.75);

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = '#05070f';
  bufCtx.fillRect(0, 0, bw, bh);

  bufCtx.translate(cx + shiftX, cy + shiftY);
  bufCtx.rotate(dynRot);
  bufCtx.scale(dynZoom * p.sx, dynZoom * p.sy);
  bufCtx.globalAlpha = mainWeight;
  bufCtx.drawImage(prev, -cx, -cy);
  bufCtx.restore();

  // Energy-safe Video Echo layer (mirrored/zoomed reflection without blowing out to white)
  if (echoWeight > 0.02) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.globalAlpha = echoWeight;
    bufCtx.translate(bw * 0.5, bh * 0.5);
    const flipX = (p.echoOrient === 1 || p.echoOrient === 3) ? -1 : 1;
    const flipY = (p.echoOrient === 2 || p.echoOrient === 3) ? -1 : 1;
    bufCtx.scale(flipX * p.echoZoom, flipY * p.echoZoom);
    bufCtx.drawImage(prev, -bw * 0.5, -bh * 0.5);
    bufCtx.restore();
  }

  // Optional outer border
  if (p.obSize > 0.002 && p.obA > 0.02) {
    const bwPx = Math.max(1, Math.min(bw, bh) * p.obSize);
    bufCtx.save();
    bufCtx.strokeStyle = `rgba(${Math.round(p.obR * 255)}, ${Math.round(p.obG * 255)}, ${Math.round(p.obB * 255)}, ${p.obA.toFixed(2)})`;
    bufCtx.lineWidth = bwPx;
    bufCtx.strokeRect(bwPx * 0.5, bwPx * 0.5, bw - bwPx, bh - bwPx);
    bufCtx.restore();
  }

  // Optional darken center
  if (p.darkenCenter) {
    bufCtx.save();
    bufCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    bufCtx.beginPath();
    bufCtx.arc(cx, cy, Math.min(bw, bh) * 0.08, 0, Math.PI * 2);
    bufCtx.fill();
    bufCtx.restore();
  }

  // 3-5. Classic MilkDrop shapes, primary wave & custom waves
  drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, t, corsSilent, hueShift);
}

function ensureSurfaceBuffers(surface, targetW, targetH, maxW = 340, minH = 28) {
  const bw = Math.max(120, Math.min(maxW, targetW));
  const bh = Math.max(minH, Math.round((bw / Math.max(1, targetW)) * targetH));
  if (!surface.buf) {
    surface.buf = document.createElement('canvas');
    surface.bufCtx = surface.buf.getContext('2d');
    surface.prev = document.createElement('canvas');
    surface.prevCtx = surface.prev.getContext('2d');
  }
  if (surface.buf.width !== bw || surface.buf.height !== bh) {
    surface.buf.width = bw;
    surface.buf.height = bh;
    surface.prev.width = bw;
    surface.prev.height = bh;
    surface.bufCtx.fillStyle = '#04060d';
    surface.bufCtx.fillRect(0, 0, bw, bh);
  }
  return { bw, bh, buf: surface.buf, bufCtx: surface.bufCtx, prev: surface.prev, prevCtx: surface.prevCtx };
}

function drawCoverAspect(targetCtx, img, cx, cy, r) {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) return;
  const size = r * 2;
  const aspect = nw / nh;
  let sw = nw, sh = nh, sx = 0, sy = 0;
  if (aspect > 1) {
    sw = nh;
    sx = (nw - sw) * 0.5;
  } else if (aspect < 1) {
    sh = nw;
    sy = (nh - sh) * 0.5;
  }
  targetCtx.drawImage(img, sx, sy, sw, sh, cx - r, cy - r, size, size);
}

let customCoverDataUrl = localStorage.getItem('customPlayerCover') || '';
let customCoverName = localStorage.getItem('customPlayerCoverName') || '';
let customCoverImgObj = null;

function applyCustomPlayerPictureUI() {
  const hasPic = !!customCoverDataUrl;
  document.body.classList.toggle('has-custom-cover', hasPic);

  const customBox = document.getElementById('nowImgCustom');
  if (customBox) {
    if (hasPic) {
      customBox.innerHTML = `<img src="${customCoverDataUrl}" alt="Custom Cover" style="width: 100%; height: 100%; object-fit: cover;">`;
    } else {
      customBox.innerHTML = '';
    }
  }

  if (hasPic) {
    if (!customCoverImgObj || customCoverImgObj.src !== customCoverDataUrl) {
      customCoverImgObj = new Image();
      customCoverImgObj.src = customCoverDataUrl;
    }
  } else {
    customCoverImgObj = null;
  }

  const expandedBg = document.getElementById('expandedBg');
  if (expandedBg) {
    if (hasPic) {
      expandedBg.style.backgroundImage = `url(${customCoverDataUrl})`;
    } else if (typeof playingRadio !== 'undefined' && playingRadio) {
      const imgSrc = playingRadio.logo || fallbackImage;
      expandedBg.style.backgroundImage = `url(${imgSrc})`;
    }
  }

  const profileImgBox = document.getElementById('profileAvatarImg');
  if (profileImgBox) {
    const src = hasPic ? customCoverDataUrl : 'public/icon-128.png';
    profileImgBox.innerHTML = `<img src="${src}" alt="Avatar">`;
  }

  document.querySelectorAll('.menu-avatar-img').forEach((imgEl) => {
    if (hasPic) {
      imgEl.src = customCoverDataUrl;
    } else {
      imgEl.removeAttribute('src');
    }
  });

  const descEl = document.getElementById('customCoverDesc');
  if (descEl) descEl.innerText = hasPic ? (customCoverName || 'Custom Avatar') : 'Default Avatar';

  const settingsResetBtn = document.getElementById('settingsResetPicBtn');
  if (settingsResetBtn) settingsResetBtn.style.display = hasPic ? 'inline-flex' : 'none';
}

function selectCustomPlayerPicture(e) {
  if (e) e.stopPropagation();
  closeVizContextMenu();
  const input = document.getElementById('customCoverFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function handleCustomCoverFile(e) {
  const file = e && e.target && e.target.files && e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = reader.result;
    const tmp = new Image();
    tmp.onload = () => {
      try {
        // Resize cleanly up to 512px max dimension (preserving transparency) so localStorage stays fast & tiny
        const maxDim = 512;
        let tw = tmp.naturalWidth;
        let th = tmp.naturalHeight;
        if (tw > maxDim || th > maxDim) {
          const scale = maxDim / Math.max(tw, th);
          tw = Math.max(1, Math.round(tw * scale));
          th = Math.max(1, Math.round(th * scale));
        }
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        const cctx = c.getContext('2d');
        cctx.clearRect(0, 0, tw, th);
        cctx.drawImage(tmp, 0, 0, tw, th);

        let compressed = c.toDataURL('image/webp', 0.90);
        if (!compressed || !compressed.startsWith('data:image/webp')) {
          compressed = c.toDataURL('image/png');
        }

        localStorage.setItem('customPlayerCover', compressed);
        localStorage.setItem('customPlayerCoverName', file.name);
        customCoverDataUrl = compressed;
        customCoverName = file.name;
        applyCustomPlayerPictureUI();
        showToast('Picture updated');
      } catch (err) {
        console.error('Failed to store custom picture:', err);
        showToast('Image too large to save');
      }
    };
    tmp.onerror = () => showToast('Invalid image file');
    tmp.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

function resetCustomPlayerPicture(e) {
  if (e) e.stopPropagation();
  closeVizContextMenu();
  localStorage.removeItem('customPlayerCover');
  localStorage.removeItem('customPlayerCoverName');
  customCoverDataUrl = '';
  customCoverName = '';
  applyCustomPlayerPictureUI();
  showToast('Using station cover');
}

function getActiveStationCoverImg() {
  if (customCoverImgObj && customCoverImgObj.complete && customCoverImgObj.naturalWidth > 0) {
    return customCoverImgObj;
  }
  const img = document.querySelector('#nowImg img');
  return (img && img.complete && img.naturalWidth > 0) ? img : null;
}

let milkBassAvg = 0.35;
let milkBassRange = 0.12;
let milkKick = 0;

function updateMilkKick(subBass, corsSilent, t) {
  const playing = (typeof isPlaying !== 'undefined') ? !!isPlaying : true;
  if (!playing) {
    milkKick *= 0.80;
    return milkKick;
  }

  let targetKick = 0;
  if (corsSilent) {
    // Punchy ~122 BPM synthetic kick pulse when radio stream lacks CORS FFT access
    const beatPhase = (t * 1.28) % 1;
    const primary = Math.pow(Math.max(0, 1 - beatPhase * 4.0), 2.0);
    const accent = 0.78 + 0.22 * Math.sin(t * 0.64);
    targetKick = Math.min(1, primary * accent);
  } else {
    // Auto-ranging pre-fader transient kick detector (100% independent of speaker volume)
    milkBassAvg = milkBassAvg * 0.85 + subBass * 0.15;
    const dev = Math.abs(subBass - milkBassAvg);
    milkBassRange = Math.max(0.055, milkBassRange * 0.992, dev * 1.8);
    if (subBass > 0.08) {
      const punch = (subBass - milkBassAvg * 0.94) / milkBassRange;
      targetKick = Math.max(0, Math.min(1, punch));
    }
  }

  if (targetKick > milkKick) {
    milkKick = milkKick * 0.15 + targetKick * 0.85;
  } else {
    milkKick *= 0.78;
  }
  return milkKick;
}

// 3D Starfield Time-Tunnel pool for 'warp' visualizer (moving vanishing point, zero circular rings)
let milkWarpStars = [];
let milkWarpPhase = 0;

function spawnWarpStar(randomDepth = false) {
  let x = 0, y = 0;
  for (let tries = 0; tries < 6; tries++) {
    x = (Math.random() - 0.5) * 2.1;
    y = (Math.random() - 0.5) * 2.1;
    if (Math.hypot(x, y) > 0.10) break;
  }
  const z = randomDepth ? (0.08 + Math.random() * 0.92) : (0.90 + Math.random() * 0.14);
  const palette = [195, 215, 250, 290, 42, 175];
  return {
    x,
    y,
    z,
    pz: z,
    hue: palette[Math.floor(Math.random() * palette.length)] + (Math.random() - 0.5) * 24,
    bright: 0.65 + Math.random() * 0.35,
    size: 0.75 + Math.random() * 1.15
  };
}

function drawWarpStarfield(bufCtx, bw, bh, vx, vy, bass, treble, kick, volMood, isPlayingNow, hueBase) {
  if (milkWarpStars.length < 96) {
    while (milkWarpStars.length < 96) milkWarpStars.push(spawnWarpStar(true));
  }

  const spread = Math.min(bw, bh) * 0.52;
  const zSpeed = isPlayingNow
    ? (0.006 + volMood * 0.013 + kick * 0.036 + bass * 0.008)
    : 0.0022;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  bufCtx.lineCap = 'round';

  for (let i = 0; i < milkWarpStars.length; i++) {
    const s = milkWarpStars[i];
    s.pz = s.z;
    s.z -= zSpeed;

    if (s.z <= 0.035) {
      milkWarpStars[i] = spawnWarpStar(false);
      continue;
    }

    const sx = vx + (s.x / s.z) * spread;
    const sy = vy + (s.y / s.z) * spread;
    const px = vx + (s.x / s.pz) * spread;
    const py = vy + (s.y / s.pz) * spread;

    // Respawn once star flies well past viewport edges
    if (sx < -40 || sx > bw + 40 || sy < -40 || sy > bh + 40) {
      milkWarpStars[i] = spawnWarpStar(false);
      continue;
    }

    const depth = Math.max(0, Math.min(1, 1 - s.z));
    const alpha = Math.min(0.92, depth * depth * s.bright * (0.72 + kick * 0.45 + treble * 0.25));
    if (alpha < 0.03) continue;

    const starHue = (s.hue + hueBase * 0.25) % 360;
    const lineW = Math.max(0.6, s.size * (0.45 + depth * (1.25 + kick * 0.9)));

    // Luminous warp streak from previous projected depth to current depth
    bufCtx.strokeStyle = `hsla(${starHue}, 88%, ${Math.round(62 + depth * 26)}%, ${alpha.toFixed(2)})`;
    bufCtx.lineWidth = lineW;
    bufCtx.beginPath();
    bufCtx.moveTo(px, py);
    bufCtx.lineTo(sx, sy);
    bufCtx.stroke();

    // Crisp twinkling star point / subtle 4-point cross glint on closer stars
    const dotR = Math.max(0.65, lineW * 0.65);
    bufCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, alpha * 1.1).toFixed(2)})`;
    bufCtx.beginPath();
    bufCtx.arc(sx, sy, dotR, 0, Math.PI * 2);
    bufCtx.fill();

    if (depth > 0.58 && s.size > 1.25) {
      const glint = dotR * (2.6 + kick * 2.2);
      bufCtx.strokeStyle = `hsla(${starHue}, 95%, 82%, ${(alpha * 0.55).toFixed(2)})`;
      bufCtx.lineWidth = 0.7;
      bufCtx.beginPath();
      bufCtx.moveTo(sx - glint, sy);
      bufCtx.lineTo(sx + glint, sy);
      bufCtx.moveTo(sx, sy - glint);
      bufCtx.lineTo(sx, sy + glint);
      bufCtx.stroke();
    }
  }

  bufCtx.restore();
}

// 1. Cosmic Nebula Clouds (subtle deep-space color depth behind stars)
function drawWarpNebula(bufCtx, bw, bh, cx, cy, bass, kick, hueBase, phase) {
  const clouds = [
    { ox: Math.sin(phase * 0.31) * bw * 0.28, oy: Math.cos(phase * 0.23) * bh * 0.20, r: Math.max(bw, bh) * 0.42, dh: 0, a: 0.10 },
    { ox: Math.cos(phase * 0.27 + 2.1) * bw * 0.32, oy: Math.sin(phase * 0.19 + 1.4) * bh * 0.24, r: Math.max(bw, bh) * 0.38, dh: 75, a: 0.085 },
    { ox: Math.sin(phase * 0.21 + 4.0) * bw * 0.24, oy: Math.cos(phase * 0.29 + 3.2) * bh * 0.22, r: Math.max(bw, bh) * 0.34, dh: 205, a: 0.075 }
  ];

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  for (const c of clouds) {
    const nx = cx + c.ox;
    const ny = cy + c.oy;
    const alpha = Math.min(0.18, c.a + bass * 0.05 + kick * 0.045);
    const h = (hueBase + c.dh) % 360;
    const g = bufCtx.createRadialGradient(nx, ny, 2, nx, ny, c.r);
    g.addColorStop(0, `hsla(${h}, 85%, 48%, ${alpha.toFixed(3)})`);
    g.addColorStop(0.5, `hsla(${(h + 25) % 360}, 80%, 38%, ${(alpha * 0.38).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = g;
    bufCtx.beginPath();
    bufCtx.arc(nx, ny, c.r, 0, Math.PI * 2);
    bufCtx.fill();
  }
  bufCtx.restore();
}

// 2. Volumetric Light Rays radiating softly from the moving vanishing point
function drawWarpLightRays(bufCtx, bw, bh, cx, cy, mid, kick, hueBase, phase, volMood) {
  const rayCount = 7;
  const maxLen = Math.hypot(bw, bh) * 0.78;
  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  bufCtx.translate(cx, cy);

  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 + phase * (0.18 + (i % 2) * 0.07) + Math.sin(phase * 0.4 + i) * 0.14;
    const shimmer = 0.45 + 0.55 * Math.sin(phase * 1.9 + i * 2.1);
    const alpha = Math.min(0.16, (0.045 + mid * 0.055 + kick * 0.065) * shimmer * (0.35 + 0.65 * volMood));
    if (alpha < 0.015) continue;

    const spreadAngle = 0.032 + (i % 3) * 0.012;
    const len = maxLen * (0.68 + 0.32 * shimmer);
    const h = (hueBase + i * 38) % 360;

    const x1 = Math.cos(angle - spreadAngle) * len;
    const y1 = Math.sin(angle - spreadAngle) * len;
    const x2 = Math.cos(angle + spreadAngle) * len;
    const y2 = Math.sin(angle + spreadAngle) * len;

    const grad = bufCtx.createLinearGradient(0, 0, Math.cos(angle) * len, Math.sin(angle) * len);
    grad.addColorStop(0, `hsla(${h}, 92%, 68%, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.45, `hsla(${(h + 20) % 360}, 90%, 58%, ${(alpha * 0.42).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    bufCtx.fillStyle = grad;
    bufCtx.beginPath();
    bufCtx.moveTo(0, 0);
    bufCtx.lineTo(x1, y1);
    bufCtx.lineTo(x2, y2);
    bufCtx.closePath();
    bufCtx.fill();
  }
  bufCtx.restore();
}

// 3. Rotating Geometric Diamond & Crystal Shards flying outward in 3D perspective
let milkWarpShards = [];
function spawnWarpShard(randomDepth = false) {
  let x = 0, y = 0;
  for (let tries = 0; tries < 5; tries++) {
    x = (Math.random() - 0.5) * 1.9;
    y = (Math.random() - 0.5) * 1.9;
    if (Math.hypot(x, y) > 0.16) break;
  }
  return {
    x,
    y,
    z: randomDepth ? (0.14 + Math.random() * 0.86) : (0.92 + Math.random() * 0.14),
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.055),
    sides: Math.random() < 0.65 ? 4 : 3, // diamonds & triangles (zero circles)
    hueOff: Math.floor(Math.random() * 360),
    size: 2.0 + Math.random() * 2.4
  };
}

function drawWarpShards(bufCtx, bw, bh, vx, vy, bass, kick, volMood, isPlayingNow, hueBase) {
  if (milkWarpShards.length < 16) {
    while (milkWarpShards.length < 16) milkWarpShards.push(spawnWarpShard(true));
  }
  const spread = Math.min(bw, bh) * 0.52;
  const zSpeed = isPlayingNow ? (0.0045 + volMood * 0.0085 + kick * 0.022) : 0.0015;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  for (let i = 0; i < milkWarpShards.length; i++) {
    const sh = milkWarpShards[i];
    sh.z -= zSpeed;
    sh.rot += sh.rotSpeed * (isPlayingNow ? (0.7 + kick * 1.2) : 0.25);

    if (sh.z <= 0.06) {
      milkWarpShards[i] = spawnWarpShard(false);
      continue;
    }

    const sx = vx + (sh.x / sh.z) * spread;
    const sy = vy + (sh.y / sh.z) * spread;
    if (sx < -30 || sx > bw + 30 || sy < -30 || sy > bh + 30) {
      milkWarpShards[i] = spawnWarpShard(false);
      continue;
    }

    const depth = Math.max(0, Math.min(1, 1 - sh.z));
    const alpha = Math.min(0.75, depth * depth * (0.55 + kick * 0.40));
    if (alpha < 0.04) continue;

    const r = sh.size * (0.45 + depth * (1.25 + bass * 0.5));
    const h = (hueBase + sh.hueOff) % 360;

    bufCtx.save();
    bufCtx.translate(sx, sy);
    bufCtx.rotate(sh.rot);
    bufCtx.beginPath();
    if (sh.sides === 4) {
      // Sleek elongated crystal diamond
      bufCtx.moveTo(0, -r * 1.35);
      bufCtx.lineTo(r * 0.72, 0);
      bufCtx.lineTo(0, r * 1.35);
      bufCtx.lineTo(-r * 0.72, 0);
    } else {
      // Crisp geometric prism triangle
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) bufCtx.moveTo(px, py);
        else bufCtx.lineTo(px, py);
      }
    }
    bufCtx.closePath();
    bufCtx.fillStyle = `hsla(${h}, 92%, 64%, ${(alpha * 0.26).toFixed(2)})`;
    bufCtx.fill();
    bufCtx.strokeStyle = `hsla(${h}, 96%, 72%, ${alpha.toFixed(2)})`;
    bufCtx.lineWidth = 0.9 + depth * 0.6;
    bufCtx.stroke();
    bufCtx.restore();
  }
  bufCtx.restore();
}

// 4. Occasional Shooting Stars / Meteors streaking diagonally across space
let milkWarpMeteors = [];
function drawWarpMeteors(bufCtx, bw, bh, treble, kick, volMood, isPlayingNow, hueBase) {
  if (isPlayingNow && milkWarpMeteors.length < 2) {
    const chance = (0.005 + treble * 0.018 + kick * 0.025) * volMood;
    if (Math.random() < chance) {
      const fromLeft = Math.random() < 0.5;
      const angle = fromLeft
        ? (0.35 + Math.random() * 0.55)
        : (Math.PI - 0.35 - Math.random() * 0.55);
      const speed = 5.5 + Math.random() * 4.5 + kick * 3.0;
      milkWarpMeteors.push({
        x: fromLeft ? -10 : bw + 10,
        y: Math.random() * bh * 0.55,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: 28 + Math.random() * 34,
        life: 1.0,
        hue: (hueBase + 40 + Math.random() * 140) % 360
      });
    }
  }

  if (milkWarpMeteors.length === 0) return;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  bufCtx.lineCap = 'round';
  for (let i = milkWarpMeteors.length - 1; i >= 0; i--) {
    const m = milkWarpMeteors[i];
    m.x += m.vx;
    m.y += m.vy;
    m.life -= 0.024;
    if (m.life <= 0 || m.x < -80 || m.x > bw + 80 || m.y > bh + 80) {
      milkWarpMeteors.splice(i, 1);
      continue;
    }
    const mag = Math.hypot(m.vx, m.vy) || 1;
    const tx = m.x - (m.vx / mag) * m.len;
    const ty = m.y - (m.vy / mag) * m.len;
    const alpha = Math.min(0.88, m.life * 1.1);

    const g = bufCtx.createLinearGradient(m.x, m.y, tx, ty);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
    g.addColorStop(0.3, `hsla(${m.hue}, 96%, 70%, ${(alpha * 0.72).toFixed(2)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');

    bufCtx.strokeStyle = g;
    bufCtx.lineWidth = 1.6;
    bufCtx.beginPath();
    bufCtx.moveTo(m.x, m.y);
    bufCtx.lineTo(tx, ty);
    bufCtx.stroke();
  }
  bufCtx.restore();
}

// 5. Organic Orbiting Fireflies dancing around the moving cover/custom photo
let milkWarpFireflies = [];
function ensureWarpFireflies() {
  if (milkWarpFireflies.length >= 7) return;
  for (let i = milkWarpFireflies.length; i < 7; i++) {
    milkWarpFireflies.push({
      phase: (i / 7) * Math.PI * 2,
      freqX: 0.7 + (i % 3) * 0.35 + Math.random() * 0.2,
      freqY: 0.9 + ((i + 1) % 3) * 0.32 + Math.random() * 0.2,
      tilt: (i / 7) * Math.PI,
      radiusMult: 1.24 + (i % 3) * 0.22,
      hueOff: i * 52,
      trail: []
    });
  }
}

function drawWarpFireflies(ctx, w, h, cxFrac, cyFrac, sizeMult, kick, volMood, isPlayingNow, hueBase) {
  ensureWarpFireflies();
  const cx = w * cxFrac;
  const cy = h * cyFrac;
  const baseR = Math.min(w, h) * 0.195 * sizeMult * (1 + kick * 0.16);
  const step = isPlayingNow ? (0.022 + volMood * 0.022 + kick * 0.028) : 0.008;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';

  for (const f of milkWarpFireflies) {
    f.phase += step;
    const lx = Math.cos(f.phase * f.freqX) * baseR * f.radiusMult;
    const ly = Math.sin(f.phase * f.freqY) * baseR * (f.radiusMult * 0.62);
    const cosT = Math.cos(f.tilt);
    const sinT = Math.sin(f.tilt);
    const fx = cx + lx * cosT - ly * sinT;
    const fy = cy + lx * sinT + ly * cosT;

    f.trail.push([fx, fy]);
    if (f.trail.length > 7) f.trail.shift();

    const hue = (hueBase + f.hueOff) % 360;
    const alpha = Math.min(0.88, 0.45 + volMood * 0.30 + kick * 0.25);

    if (f.trail.length >= 2) {
      for (let j = 1; j < f.trail.length; j++) {
        const segA = (j / f.trail.length) * alpha * 0.55;
        ctx.strokeStyle = `hsla(${hue}, 96%, 68%, ${segA.toFixed(2)})`;
        ctx.lineWidth = (j / f.trail.length) * 1.8;
        ctx.beginPath();
        ctx.moveTo(f.trail[j - 1][0], f.trail[j - 1][1]);
        ctx.lineTo(f.trail[j][0], f.trail[j][1]);
        ctx.stroke();
      }
    }

    const glowR = 5.5 + kick * 4.5;
    const g = ctx.createRadialGradient(fx, fy, 0.3, fx, fy, glowR);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
    g.addColorStop(0.4, `hsla(${hue}, 96%, 64%, ${(alpha * 0.65).toFixed(2)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, glowR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMilkStationCover(ctx, w, h, bass, t, glowHue, customRgb, kick = 0, cxFrac = 0.5, cyFrac = 0.37, sizeMult = 1.0) {
  const img = getActiveStationCoverImg();
  if (!img) return;

  const pulse = 1 + kick * 0.20 + bass * 0.03;
  const cx = w * cxFrac;
  const cy = h * cyFrac;
  const r = Math.min(w, h) * 0.195 * sizeMult * pulse;

  const auraAlpha = Math.min(0.68, 0.36 + kick * 0.30);
  const glowInner = customRgb ? `rgba(${customRgb}, ${auraAlpha.toFixed(2)})` : `hsla(${glowHue}, 94%, 64%, ${auraAlpha.toFixed(2)})`;
  const glowMid = customRgb ? `rgba(${customRgb}, ${(0.10 + kick * 0.10).toFixed(2)})` : `hsla(${glowHue}, 92%, 60%, ${(0.10 + kick * 0.10).toFixed(2)})`;
  const ringCol = customRgb ? `rgba(${customRgb}, ${(0.52 + kick * 0.42).toFixed(2)})` : `hsla(${glowHue}, 96%, 72%, ${(0.52 + kick * 0.42).toFixed(2)})`;

  // Tight audio-reactive aura behind cover (keeps outer MilkDrop waves & sparks crisp)
  const auraR = r * (1.28 + kick * 0.28);
  ctx.save();
  const aura = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, auraR);
  aura.addColorStop(0, glowInner);
  aura.addColorStop(0.55, glowMid);
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Circular cover artwork with feathered inner vignette so edges melt into MilkDrop
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 0.94;
  drawCoverAspect(ctx, img, cx, cy, r);

  const vig = ctx.createRadialGradient(cx, cy, r * 0.62, cx, cy, r);
  vig.addColorStop(0, 'rgba(4, 6, 14, 0)');
  vig.addColorStop(0.78, 'rgba(4, 6, 14, 0.18)');
  vig.addColorStop(1, 'rgba(4, 6, 14, 0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  // Expanding shockwave ring on bass kick hits
  if (kick > 0.22) {
    const waveR = r * (1.03 + (1 - kick) * 0.34);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = customRgb
      ? `rgba(${customRgb}, ${(kick * 0.65).toFixed(2)})`
      : `hsla(${(glowHue + 35) % 360}, 100%, 76%, ${(kick * 0.65).toFixed(2)})`;
    ctx.lineWidth = 1.5 + kick * 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Luminous reactive rim
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 1.6 + kick * 3.0;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ==========================================
// UNIFIED 2D MILKDROP SURFACE ENGINE (Single Player, Top Bar & Dynamic Island)
// One renderer — every built-in & custom .milk preset works identically at any canvas size!
// ==========================================
function renderMilkdropSurface(ctx, w, h, surface, freqData, timeData, mode, opts = {}) {
  if (w === 0 || h === 0) return;

  const showCover = !!opts.showCover;
  const cyBase = typeof opts.cyBase === 'number' ? opts.cyBase : 0.5;
  const maxBufW = opts.maxBufW || 340;
  const minBufH = opts.minBufH || 28;
  const recordingTint = !!opts.recording;

  const { bw, bh, buf, bufCtx, prev, prevCtx } = ensureSurfaceBuffers(surface, w, h, maxBufW, minBufH);
  const isMini = h < 90;

  milkFrame++;
  const t = milkFrame * 0.025;

  // Pre-fader FFT energy (100% independent of speaker volume slider!)
  let subBass = 0, rawBass = 0, rawMid = 0, rawTreble = 0;
  for (let i = 0; i < 5; i++) subBass += freqData[i] || 0;
  for (let i = 0; i < 6; i++) rawBass += freqData[i] || 0;
  for (let i = 6; i < 28; i++) rawMid += freqData[i] || 0;
  for (let i = 28; i < Math.min(64, freqData.length); i++) rawTreble += freqData[i] || 0;
  subBass /= (5 * 255);
  rawBass /= (6 * 255);
  rawMid /= (22 * 255);
  rawTreble /= (36 * 255);

  const isCurrentlyPlaying = (typeof isPlaying !== 'undefined') && isPlaying;
  const corsSilent = isCurrentlyPlaying && (rawBass + rawMid + rawTreble) < 0.01;
  const curVol = (typeof getMasterVolume === 'function') ? getMasterVolume() : (typeof audio !== 'undefined' ? audio.volume : 1);
  const volMood = isCurrentlyPlaying
    ? Math.min(1.0, 0.08 + Math.pow(Math.min(1, Math.max(0, curVol) / 0.45), 0.85) * 0.92)
    : 0.08;

  const kick = isCurrentlyPlaying ? (updateMilkKick(subBass, corsSilent, t) * volMood) : 0;

  let bass = isCurrentlyPlaying ? (Math.min(0.56, rawBass * 0.62) * volMood) : 0.03;
  let mid = isCurrentlyPlaying ? (Math.min(0.52, rawMid * 0.62) * volMood) : 0.03;
  let treble = isCurrentlyPlaying ? (Math.min(0.50, rawTreble * 0.62) * volMood) : 0.02;

  if (corsSilent) {
    bass = (0.14 + kick * 0.34 + Math.sin(t * 2.1) * 0.06) * (0.35 + 0.65 * volMood);
    mid = (0.16 + Math.cos(t * 1.7) * 0.10 + kick * 0.12) * (0.35 + 0.65 * volMood);
    treble = (0.14 + Math.sin(t * 3.5) * 0.08 + kick * 0.10) * (0.35 + 0.65 * volMood);
  }

  // Pick active preset (Auto cycles ALL built-ins + custom .milk presets every 18s)
  let preset = mode === 'classic' ? 'ribbon' : mode;
  if (preset === 'auto') {
    const pool = [...MILK_PRESETS, ...customMilkPresets.map((p) => p.id)];
    const elapsedSec = Math.floor((Date.now() - milkAutoStart) / 1000);
    preset = pool[Math.floor(elapsedSec / 18) % pool.length];
  }

  // Render custom .milk preset on ANY surface size
  const customPreset = customMilkMap.get(preset);
  if (customPreset && customPreset.parsed && !recordingTint) {
    milkHue = (milkHue + 0.5 + bass * 2.0) % 360;
    const p = customPreset.parsed;
    const hasOwnArt = !!(customPreset.imageEl || p.silhouette === 'angel');
    renderParsedMilkPreset(
      bufCtx, prevCtx, buf, prev,
      bw, bh, freqData, timeData, p,
      bass, mid, treble, t, corsSilent, milkHue * 0.017, customPreset.imageEl, kick
    );
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(buf, 0, 0, w, h);
    ctx.restore();
    if (showCover && !hasOwnArt && p.stationCover) {
      const rgb = `${Math.round(p.waveR * 255)}, ${Math.round(p.waveG * 255)}, ${Math.round(p.waveB * 255)}`;
      drawMilkStationCover(ctx, w, h, bass, t, milkHue, rgb, kick, p.cx || 0.5, p.cy ? Math.min(0.46, p.cy) : cyBase);
    }
    return;
  }

  milkHue = recordingTint
    ? (350 + Math.sin(t * 2) * 14 + 360) % 360
    : (milkHue + 0.45 + bass * 2.4 + treble * 1.2) % 360;

  let cxFrac = 0.5;
  let cyFrac = cyBase;
  if (preset === 'warp') {
    const driftSpeed = isCurrentlyPlaying ? (0.45 + volMood * 0.55 + kick * 0.35) : 0.16;
    milkWarpPhase += 0.016 * driftSpeed;
    cxFrac = 0.5 + Math.sin(milkWarpPhase * 0.85) * (isMini ? 0.24 : 0.17) + Math.cos(milkWarpPhase * 0.47) * 0.06;
    cyFrac = cyBase + Math.cos(milkWarpPhase * 0.68) * (isMini ? 0.16 : 0.10) + Math.sin(milkWarpPhase * 0.39) * 0.04;
  }
  const cx = bw * cxFrac;
  const cy = bh * cyFrac;

  // 1. Snapshot current buffer into prev
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  // 2. MilkDrop feedback warp
  const zoom = preset === 'warp'
    ? 1.022 + kick * 0.042 + bass * 0.018
    : preset === 'ribbon'
      ? 1.016 + bass * 0.032
      : preset === 'kaleido'
        ? 1.022 + bass * 0.048
        : 1.028 + bass * 0.055;
  const rot = isMini
    ? 0
    : preset === 'warp'
      ? Math.sin(milkWarpPhase * 0.42) * 0.006
      : preset === 'ribbon'
        ? Math.sin(t * 0.5) * 0.008
        : preset === 'kaleido'
          ? (0.011 + mid * 0.018) * (Math.sin(t * 0.25) >= 0 ? 1 : -1)
          : 0.014 + mid * 0.022;

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = preset === 'warp' ? '#03050c' : '#04060d';
  bufCtx.fillRect(0, 0, bw, bh);

  bufCtx.translate(cx, cy);
  bufCtx.rotate(rot);
  bufCtx.scale(zoom, zoom);
  bufCtx.globalAlpha = preset === 'warp' ? 0.74 : (preset === 'ribbon' ? 0.80 : 0.82);
  bufCtx.drawImage(prev, -cx, -cy);
  bufCtx.restore();

  if (preset === 'warp') {
    drawWarpNebula(bufCtx, bw, bh, cx, cy, bass, kick, milkHue, milkWarpPhase);
    drawWarpLightRays(bufCtx, bw, bh, cx, cy, mid, kick, milkHue, milkWarpPhase, volMood);
    drawWarpStarfield(bufCtx, bw, bh, cx, cy, bass, treble, kick, volMood, isCurrentlyPlaying, milkHue);
    drawWarpShards(bufCtx, bw, bh, cx, cy, bass, kick, volMood, isCurrentlyPlaying, milkHue);
    drawWarpMeteors(bufCtx, bw, bh, treble, kick, volMood, isCurrentlyPlaying, milkHue);

    const waveCycle = Math.sin(milkWarpPhase * 0.34);
    const waveVis = isCurrentlyPlaying
      ? Math.max(0, (waveCycle - 0.18) / 0.82) * Math.min(1, 0.35 + volMood * 0.75)
      : 0;
    if (waveVis > 0.02) {
      const pts = 56;
      const tilt = isMini ? 0 : Math.sin(milkWarpPhase * 0.23) * 0.38;
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.lineCap = 'round';
      bufCtx.lineJoin = 'round';
      bufCtx.translate(cx, cy);
      bufCtx.rotate(tilt);

      for (let layer = 0; layer < 2; layer++) {
        const yOff = (layer === 0 ? -1 : 1) * Math.max(3, bh * 0.035);
        const wHue = recordingTint ? (350 + layer * 14) % 360 : (milkHue + layer * 110) % 360;
        bufCtx.beginPath();
        for (let i = 0; i <= pts; i++) {
          const frac = i / pts;
          const x = (frac - 0.5) * bw * 1.25;
          const env = Math.sin(frac * Math.PI);
          let wv = 0;
          if (!corsSilent && timeData && timeData.length > 0) {
            const ti = Math.floor(((i + layer * 14) % pts) / pts * timeData.length);
            wv = ((timeData[ti] - 128) / 128) * (0.18 + 0.34 * volMood);
          } else {
            wv = Math.sin(frac * Math.PI * 4 + t * 3.0 + layer) * (0.24 + bass * 0.32);
          }
          const ampScale = Math.min(1, bh / 140);
          const y = yOff + wv * (24 + kick * 32 + bass * 18) * env * ampScale
            + Math.sin(frac * 6 + t * 2.4 + layer * 1.6) * (8 + mid * 12) * env * ampScale;
          if (i === 0) bufCtx.moveTo(x, y);
          else bufCtx.lineTo(x, y);
        }
        bufCtx.strokeStyle = `hsla(${wHue}, 95%, 60%, ${(waveVis * (layer === 0 ? 0.68 : 0.48)).toFixed(2)})`;
        bufCtx.lineWidth = (layer === 0 ? 1.8 : 1.3) + kick * 1.4;
        bufCtx.stroke();
      }
      bufCtx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(buf, 0, 0, w, h);
    ctx.restore();

    if (showCover) {
      const sizeMult = Math.max(0.46, Math.min(1.06,
        0.76 + Math.sin(milkWarpPhase * 0.50) * 0.24 + Math.cos(milkWarpPhase * 0.27) * 0.10
      ));
      drawMilkStationCover(ctx, w, h, bass, t, milkHue, null, kick, cxFrac, cyFrac, sizeMult);
      drawWarpFireflies(ctx, w, h, cxFrac, cyFrac, sizeMult, kick, volMood, isCurrentlyPlaying, milkHue);
    }
    return;
  }

  // Helper: pre-fader waveform sample (-1..1)
  const waveAmp = 0.14 + 0.36 * volMood;
  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return ((timeData[ti] - 128) / 128) * waveAmp;
    }
    const p = (idx / total) * Math.PI * 4;
    return (Math.sin(p + t * 3.2) * (0.24 + bass * 0.32) + Math.cos(p * 2.1 - t * 2.4) * (0.14 + mid * 0.26)) * (0.35 + 0.65 * volMood);
  };

  // 3. Color-safe neon geometry (scales proportionally to ANY surface size: full stage, Top Bar, or Island)
  const unit = Math.min(bw, bh);
  bufCtx.save();
  bufCtx.globalCompositeOperation = 'screen';
  bufCtx.lineCap = 'round';
  bufCtx.lineJoin = 'round';

  if (preset === 'vortex') {
    if (isMini) {
      const pts = 64;
      for (let layer = 0; layer < 2; layer++) {
        const hue = recordingTint ? (350 + layer * 14) % 360 : (milkHue + layer * 135) % 360;
        const phase = layer * Math.PI;
        bufCtx.beginPath();
        for (let i = 0; i <= pts; i++) {
          const frac = i / pts;
          const x = frac * bw;
          const wv = sampleWave((i + layer * 16) % pts, pts);
          const y = cy + Math.sin(frac * Math.PI * 7 + t * 3.2 + phase) * (bh * 0.24) + wv * (bh * 0.42);
          if (i === 0) bufCtx.moveTo(x, y);
          else bufCtx.lineTo(x, y);
        }
        bufCtx.strokeStyle = `hsla(${hue}, 95%, 60%, 0.78)`;
        bufCtx.lineWidth = 1.6 + kick * 1.4;
        bufCtx.stroke();
      }
    } else {
      const pts = 72;
      const baseR = unit * (0.28 + kick * 0.055 + bass * 0.035);
      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2 + t * 0.7;
        const wv = sampleWave(i % pts, pts);
        const r = baseR + wv * (22 + kick * 26 + bass * 14) + Math.sin(a * 3 + t * 2) * (5 + mid * 10);
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.closePath();
      bufCtx.strokeStyle = `hsla(${milkHue}, 95%, 56%, 0.76)`;
      bufCtx.lineWidth = 1.8 + kick * 1.5;
      bufCtx.stroke();

      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = -(i / pts) * Math.PI * 2 - t * 1.1;
        const wv = sampleWave((i * 2) % pts, pts);
        const r = baseR * 1.24 + wv * (16 + mid * 20);
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.closePath();
      bufCtx.strokeStyle = `hsla(${(milkHue + 135) % 360}, 95%, 58%, 0.64)`;
      bufCtx.lineWidth = 1.4 + bass * 0.9;
      bufCtx.stroke();
    }
  } else if (preset === 'kaleido') {
    if (isMini) {
      for (let layer = 0; layer < 2; layer++) {
        const hue = recordingTint ? (350 + layer * 16) % 360 : (milkHue + layer * 125) % 360;
        for (const dir of [-1, 1]) {
          bufCtx.beginPath();
          for (let i = 0; i <= 36; i++) {
            const frac = i / 36;
            const x = cx + dir * frac * (bw * 0.5);
            const wv = sampleWave((i + layer * 11) % 36, 36);
            const y = cy + wv * (bh * 0.44) * (0.4 + 0.6 * Math.sin(frac * Math.PI))
              + Math.sin(frac * 8 - t * 3 + layer * 1.5) * (bh * 0.14);
            if (i === 0) bufCtx.moveTo(x, y);
            else bufCtx.lineTo(x, y);
          }
          bufCtx.strokeStyle = `hsla(${hue}, 95%, 60%, 0.76)`;
          bufCtx.lineWidth = 1.6 + kick * 1.4;
          bufCtx.stroke();
        }
      }
    } else {
      const folds = 8;
      const steps = 28;
      const rStart = unit * 0.21;
      const spanR = unit * (0.35 + kick * 0.11 + bass * 0.05);

      for (let f = 0; f < folds; f++) {
        const baseAngle = (f / folds) * Math.PI * 2 + t * 0.45;
        bufCtx.save();
        bufCtx.translate(cx, cy);
        bufCtx.rotate(baseAngle);

        bufCtx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const wv = sampleWave(i, steps);
          const r = rStart + frac * spanR;
          const spread = wv * (18 + mid * 22 + kick * 14) * Math.sin(frac * Math.PI);
          const x = Math.cos(frac * 0.85) * r;
          const y = spread + Math.sin(frac * 3 + t * 2.2) * (8 + bass * 12);
          if (i === 0) bufCtx.moveTo(x, y);
          else bufCtx.lineTo(x, y);
        }
        bufCtx.strokeStyle = `hsla(${(milkHue + f * 36) % 360}, 95%, 56%, 0.68)`;
        bufCtx.lineWidth = 1.5 + kick * 1.2;
        bufCtx.stroke();
        bufCtx.restore();
      }

      if (kick > 0.28) {
        bufCtx.beginPath();
        bufCtx.arc(cx, cy, unit * (0.24 + kick * 0.18), 0, Math.PI * 2);
        bufCtx.strokeStyle = `hsla(${(milkHue + 180) % 360}, 96%, 62%, ${Math.min(0.75, kick * 0.72).toFixed(2)})`;
        bufCtx.lineWidth = 1.5 + kick * 1.2;
        bufCtx.stroke();
      }
    }
  } else {
    // 'ribbon' — Flowing neon plasma ribbons scaled cleanly to canvas height
    const pts = 64;
    const offsets = isMini ? [-bh * 0.14, bh * 0.14] : [-bh * 0.16, 0, bh * 0.16];
    const ampScale = Math.min(1, bh / 120);
    for (let layer = 0; layer < offsets.length; layer++) {
      const yBase = cy + offsets[layer] + Math.sin(t * (1.1 + layer * 0.5)) * (16 * ampScale);
      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const x = (i / pts) * bw;
        const wv = sampleWave((i + layer * 13) % pts, pts);
        const env = 0.3 + 0.7 * Math.sin((i / pts) * Math.PI);
        const y = yBase + wv * (26 + kick * 34 + bass * 18) * env * ampScale
          + Math.sin((i / pts) * 6 + t * 2.5 + layer) * (8 + mid * 12) * ampScale;
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      const hue = recordingTint ? (350 + layer * 14) % 360 : (milkHue + layer * 95) % 360;
      bufCtx.strokeStyle = `hsla(${hue}, 95%, 58%, 0.74)`;
      bufCtx.lineWidth = 1.6 + kick * 1.3;
      bufCtx.stroke();
    }
  }

  bufCtx.restore();

  // Outward-spreading multicolor sparks (auto-scaled to canvas size)
  drawMilkSparks(
    bufCtx, bw, bh, cx, cy, Math.max(48, unit), '160, 220, 255',
    { sparkCount: isMini ? 10 : 22, sparkSpeed: 0.45 + 0.65 * volMood, rainbowSparks: !recordingTint },
    bass + kick * 0.9, treble, t
  );

  // 4. Blit feedback buffer cleanly onto visible canvas
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(buf, 0, 0, w, h);
  ctx.restore();

  // 5. Render pulsing circular station cover / custom photo on Single Player only
  if (showCover) {
    drawMilkStationCover(ctx, w, h, bass, t, milkHue, null, kick, cxFrac, cyFrac);
  }
}

window.renderMilkdropFrame = function (ctx, canvas, freqData, timeData, mode) {
  renderMilkdropSurface(ctx, canvas.width, canvas.height, milkSurfaces.main, freqData, timeData, mode, {
    showCover: true,
    cyBase: 0.37,
    maxBufW: 340,
    minBufH: 120
  });
};

window.renderTopBarMilkdropFrame = function (freqData, timeData, mode) {
  const canvas = document.getElementById('topbarMilkdrop');
  if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
  const targetW = Math.max(120, Math.round(canvas.clientWidth));
  const targetH = Math.max(18, Math.round(canvas.clientHeight));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  renderMilkdropSurface(canvas.getContext('2d'), targetW, targetH, milkSurfaces.topbar, freqData, timeData, mode, {
    showCover: false,
    cyBase: 0.5,
    maxBufW: 180,
    minBufH: 28
  });
};

window.renderIslandMilkdropFrame = function (freqData, timeData, mode, recording = false) {
  const canvas = document.getElementById('islandMilkdrop');
  if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
  const targetW = Math.max(120, Math.round(canvas.clientWidth));
  const targetH = Math.max(9, Math.round(canvas.clientHeight));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  renderMilkdropSurface(canvas.getContext('2d'), targetW, targetH, milkSurfaces.island, freqData, timeData, mode, {
    showCover: false,
    cyBase: 0.5,
    maxBufW: targetH <= 20 ? 160 : 220,
    minBufH: targetH <= 20 ? 24 : 36,
    recording
  });
};

// ==========================================
// 9. FULL-WIDTH TOP DOCK BAR (WINDOWS APPBAR)
// ==========================================
let isTopBarPickerOpen = false;

async function setTopBarPickerOpen(open) {
  const next = !!open;
  if (!appSettings.topbar && next) return;
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      const opened = await window.__TAURI__.core.invoke('toggle_station_picker', { open: next });
      isTopBarPickerOpen = !!opened;
      document.body.classList.toggle('topbar-picker-open', isTopBarPickerOpen);
    } catch (err) {
      console.error('Failed to toggle station picker:', err);
    }
  }
}

async function toggleTopBarPicker(e) {
  if (e) e.stopPropagation();
  if (!appSettings.topbar && !document.body.classList.contains('topbar-mode')) return;
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      const opened = await window.__TAURI__.core.invoke('toggle_station_picker', { open: null });
      isTopBarPickerOpen = !!opened;
      document.body.classList.toggle('topbar-picker-open', isTopBarPickerOpen);
    } catch (err) {
      console.error('Failed to toggle station picker:', err);
    }
  }
}

function toggleTopBarMode(enabled) {
  if (!enabled && isTopBarPickerOpen) {
    setTopBarPickerOpen(false);
  }
  if (enabled) {
    const settingsOverlay = document.getElementById('settingsOverlay');
    if (settingsOverlay) settingsOverlay.classList.remove('active');
    const aboutOverlay = document.getElementById('aboutOverlay');
    if (aboutOverlay) aboutOverlay.classList.remove('active');
    appSettings.island = false;
    const isl = document.getElementById('settingIsland');
    if (isl) isl.checked = false;
  }
  appSettings.topbar = !!enabled;
  const checkbox = document.getElementById('settingTopbar');
  if (checkbox) checkbox.checked = appSettings.topbar;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applySettingsState();
}

function exitTopBarToFull(e) {
  if (e) e.stopPropagation();
  toggleTopBarMode(false);
}

function syncTopBarUI(liveMeta = null) {
  const coverEl = document.getElementById('topbarCover');
  const titleEl = document.getElementById('topbarTitle');
  const subEl = document.getElementById('topbarSub');
  const playBtn = document.getElementById('topbarPlayBtn');
  const favBtn = document.getElementById('topbarFavBtn');
  const recBtn = document.getElementById('topbarRecBtn');
  const volSlider = document.getElementById('topbarVolSlider');

  if (playingRadio) {
    const imgSrc = playingRadio.logo || fallbackImage;
    if (coverEl) coverEl.innerHTML = `<img src="${imgSrc}" onerror="this.src='${fallbackImage}'" alt="Logo">`;
    if (titleEl) titleEl.innerText = playingRadio.name;

    const metaText = (typeof liveMeta === 'string' && liveMeta)
      ? liveMeta
      : (isPlaying && lastIslandMeta ? lastIslandMeta : (isPlaying ? 'Live' : 'Paused'));
    if (subEl) subEl.innerText = metaText;

    if (favBtn) {
      const fav = isFavorite(playingRadio.id);
      favBtn.classList.toggle('favorited', fav);
      favBtn.innerHTML = fav
        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>'
        : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
    }
  } else {
    if (titleEl) titleEl.innerText = 'Arch Radio';
    if (subEl) subEl.innerText = 'Select a station';
  }

  if (playBtn) {
    playBtn.innerHTML = isPlaying
      ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>'
      : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>';
  }

  if (recBtn) {
    recBtn.classList.toggle('recording', isRecording);
    recBtn.title = isRecording ? 'Stop Recording' : 'Record';
  }

  if (volSlider) {
    volSlider.value = (typeof getMasterVolume === 'function') ? getMasterVolume() : audio.volume;
  }
}

function updateTopBarClock() {
  const el = document.getElementById('topbarClock');
  if (!el) return;
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  el.innerText = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
updateTopBarClock();
setInterval(updateTopBarClock, 15000);

// ==========================================
// INITIALIZE FEATURES ON LOAD
// ==========================================
(function initExtraFeatures() {
  setAppTheme(appSettings.theme || 'dark', true);
  setVisualizerMode(appSettings.visualizerMode || 'classic', true);
  applyCustomPlayerPictureUI();
  loadCustomMilkPresets(false);
  syncAlarmUI();
  renderListeningStats();
  syncTopBarUI();

  const ambSlider = document.getElementById('ambientVolSlider');
  const ambLabel = document.getElementById('ambientVolLabel');
  if (ambSlider) ambSlider.value = ambientVolume;
  if (ambLabel) ambLabel.innerText = `${Math.round(ambientVolume * 100)}%`;

  // Populate OS-accurate engine info on About page
  const isMacOS = /Mac/i.test(navigator.platform || navigator.userAgent);
  const engWebview = document.getElementById('aboutEngineWebview');
  const engSystem = document.getElementById('aboutEngineSystem');
  if (engWebview) engWebview.innerText = isMacOS ? 'WKWebView (WebKit)' : 'WebView2 (Chromium)';
  if (engSystem) engSystem.innerText = isMacOS ? 'Cocoa Vibrancy · Now Playing' : 'Win32 AppBar · SMTC';

  // Double-click anywhere on Top Bar (outside interactive controls) to return to Normal mode
  // Right-click visualizer box (or Top Bar surface) to pick built-in / custom .milk visualizers
  const topBarEl = document.getElementById('topBarUI');
  if (topBarEl) {
    topBarEl.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, input, select, a, .topbar-viz-box')) return;
      if (typeof setPlayerMode === 'function') {
        setPlayerMode('normal');
      } else {
        exitTopBarToFull(e);
      }
    });
    topBarEl.addEventListener('contextmenu', (e) => {
      if (e.target.closest('button, input, select, a')) return;
      e.preventDefault();
      e.stopPropagation();
      openFloatingVizMenu(e.clientX, 'topbar');
    });
  }

  // Right-click Dynamic Island to pick built-in / custom .milk visualizers
  const islandEl = document.getElementById('dynamicIsland');
  if (islandEl) {
    islandEl.addEventListener('contextmenu', (e) => {
      if (e.target.closest('button, input, select, a')) return;
      e.preventDefault();
      e.stopPropagation();
      openFloatingVizMenu(e.clientX, 'island');
    });
  }

  // Right-click visualizer stage in Expanded Player to choose built-in / custom .milk presets
  const mainPlayerEl = document.getElementById('mainPlayer');
  if (mainPlayerEl) {
    mainPlayerEl.addEventListener('contextmenu', (e) => {
      if (!mainPlayerEl.classList.contains('expanded')) return;
      if (e.target.closest('button, input, .viz-dropdown-menu')) return;
      e.preventDefault();
      e.stopPropagation();
      openVizContextMenu(e.clientX, e.clientY);
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeVizContextMenu();
  });
})();
