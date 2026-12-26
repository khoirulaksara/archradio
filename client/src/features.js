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
  const nextVol = Math.max(0, Math.min(1, Math.round((audio.volume + delta) * 20) / 20));
  if (nextVol !== audio.volume) {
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
  { id: 'auto', label: 'Auto' }
];

let customMilkPresets = []; // [{ id, name, filename, parsed }]
let customMilkMap = new Map();
let milkBuf = null;
let milkBufCtx = null;
let milkPrev = null;
let milkPrevCtx = null;
let milkFrame = 0;
let milkHue = 195;
let milkAutoStart = Date.now();
const MILK_PRESETS = ['vortex', 'kaleido', 'ribbon'];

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
    tintImage: parseInt(raw.bTintImage ?? '0', 10) === 1,
    imageGlow: parseInt(raw.bImageGlow ?? '1', 10) !== 0,
    sparkCount: Math.max(0, Math.min(60, parseInt(raw.nSparkCount || '0', 10) || 0)),
    sparkSpeed: clampNum(raw.fSparkSpeed, 0.2, 3.0, 1.0),
    rainbowSparks: parseInt(raw.bRainbowSparks ?? '1', 10) !== 0,
    monochrome: parseInt(raw.bMonochrome || '0', 10) === 1,
    animHue: eqText.includes('wave_r') || eqText.includes('wave_g') || eqText.includes('wave_b'),
    animRot: eqText.includes('rot='),
    animZoom: eqText.includes('zoom=')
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
  const dd = document.getElementById('vizDropdown');
  if (dd) dd.classList.remove('open');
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
      const dd = document.getElementById('vizDropdown');
      if (dd) dd.classList.remove('open');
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

async function toggleVizDropdown(e) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('vizDropdown');
  if (!dd) return;
  const willOpen = !dd.classList.contains('open');
  if (willOpen) {
    renderVizDropdownMenu();
    dd.classList.add('open');
    // Quietly refresh folder in background so newly dropped .milk files appear immediately
    loadCustomMilkPresets(false);
  } else {
    dd.classList.remove('open');
  }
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

  // Clear feedback trails cleanly on mode switch
  [ [milkBufCtx, milkBuf], [milkPrevCtx, milkPrev], [tbMilkBufCtx, tbMilkBuf], [tbMilkPrevCtx, tbMilkPrev], [islMilkBufCtx, islMilkBuf], [islMilkPrevCtx, islMilkPrev] ].forEach(([c, b]) => {
    if (c && b) c.clearRect(0, 0, b.width, b.height);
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

      const g = bufCtx.createRadialGradient(sx, sy, 0.2, sx, sy, rDot * 3.6);
      g.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
      g.addColorStop(0.35, midCol);
      g.addColorStop(1, edgeCol);
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 3.6, 0, Math.PI * 2);
      bufCtx.fill();

      bufCtx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(sx, sy, rDot * 0.72, 0, Math.PI * 2);
      bufCtx.fill();
    }
  }
  bufCtx.restore();
}

function renderImageMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, p, imageEl, bass, mid, treble, t) {
  const cx = bw * p.cx;
  const cy = bh * p.cy;
  const unit = Math.min(bw, bh);

  const cr = Math.round(p.waveR * 255);
  const cg = Math.round(p.waveG * 255);
  const cb = Math.round(p.waveB * 255);
  const rgb = `${cr}, ${cg}, ${cb}`;

  // 1. Snapshot previous frame
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  // 2. Outward radial MilkDrop feedback zoom on deep black
  const zoom = Math.max(1.015, p.zoom) + bass * 0.032;
  const decay = Math.min(0.86, Math.max(0.74, p.decay * 0.92));

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = '#02040a';
  bufCtx.fillRect(0, 0, bw, bh);

  bufCtx.translate(cx, cy);
  bufCtx.rotate(p.rot);
  bufCtx.scale(zoom, zoom);
  bufCtx.globalAlpha = decay;
  bufCtx.drawImage(prev, -cx, -cy);
  bufCtx.restore();

  // 3. Multicolor or single-color spreading sparks behind/around the image
  if (p.sparkCount > 0) {
    drawMilkSparks(bufCtx, bw, bh, cx, cy, unit, rgb, p, bass, treble, t);
  }

  // 4. Centered custom PNG/BMP/JPG silhouette with beat pulse + aura glow
  const nw = imageEl.naturalWidth;
  const nh = imageEl.naturalHeight;
  if (nw > 0 && nh > 0) {
    const beatScale = p.imageBeat ? (1 + bass * 0.14 + Math.sin(t * 2.2) * 0.025) : 1;
    const maxBox = unit * p.imageScale * beatScale;
    const aspect = nw / nh;
    let drawW = maxBox;
    let drawH = maxBox;
    if (aspect >= 1) {
      drawH = maxBox / aspect;
    } else {
      drawW = maxBox * aspect;
    }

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
      milkTintCtx.fillStyle = `rgb(${rgb})`;
      milkTintCtx.fillRect(0, 0, tw, th);
      milkTintCtx.globalCompositeOperation = 'source-over';
      spriteSource = milkTintCanvas;
    }

    bufCtx.save();
    // Screen blend makes opaque black backgrounds (e.g. BMP/JPG) transparent while preserving white/bright silhouettes
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.globalAlpha = p.imageAlpha;
    if (p.imageGlow) {
      bufCtx.shadowColor = `rgba(${rgb}, 0.95)`;
      bufCtx.shadowBlur = Math.max(8, unit * (0.09 + bass * 0.08));
    }
    bufCtx.drawImage(spriteSource, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);
    bufCtx.restore();
  }
}

function renderParsedMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, freqData, timeData, p, bass, mid, treble, t, corsSilent, hueShift, imageEl = null) {
  if (imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
    renderImageMilkPreset(bufCtx, prevCtx, buf, prev, bw, bh, p, imageEl, bass, mid, treble, t);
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

  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const ph = (idx / total) * Math.PI * 4;
    return Math.sin(ph + t * 3.1) * (0.35 + bass * 0.42) + Math.cos(ph * 2.1 - t * 2.2) * (0.2 + mid * 0.34);
  };

  // 3. Custom Shapes (shapecode_0..3)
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

  // 4. Primary MilkDrop Wave (nWaveMode 0..7)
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
    bufCtx.globalCompositeOperation = p.additiveWaves ? 'lighter' : 'source-over';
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

  // 5. Custom Waves (wavecode_0..3)
  if (p.waves.length > 0) {
    p.waves.forEach((cw, idx) => {
      bufCtx.save();
      bufCtx.globalCompositeOperation = cw.additive ? 'lighter' : 'source-over';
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

function ensureMilkBuffers(w, h) {
  const bw = Math.max(120, Math.min(340, w));
  const bh = Math.max(120, Math.round((bw / Math.max(1, w)) * h));
  if (!milkBuf) {
    milkBuf = document.createElement('canvas');
    milkBufCtx = milkBuf.getContext('2d');
    milkPrev = document.createElement('canvas');
    milkPrevCtx = milkPrev.getContext('2d');
  }
  if (milkBuf.width !== bw || milkBuf.height !== bh) {
    milkBuf.width = bw;
    milkBuf.height = bh;
    milkPrev.width = bw;
    milkPrev.height = bh;
    milkBufCtx.fillStyle = '#05070e';
    milkBufCtx.fillRect(0, 0, bw, bh);
  }
  return { bw, bh };
}

window.renderMilkdropFrame = function (ctx, canvas, freqData, timeData, mode) {
  const w = canvas.width;
  const h = canvas.height;
  if (w === 0 || h === 0) return;

  const { bw, bh } = ensureMilkBuffers(w, h);
  milkFrame++;
  const t = milkFrame * 0.025;

  // Compute bass, mid, treble energy
  let bass = 0, mid = 0, treble = 0;
  for (let i = 0; i < 6; i++) bass += freqData[i] || 0;
  for (let i = 6; i < 28; i++) mid += freqData[i] || 0;
  for (let i = 28; i < Math.min(64, freqData.length); i++) treble += freqData[i] || 0;
  bass /= (6 * 255);
  mid /= (22 * 255);
  treble /= (36 * 255);

  // Organic fallback if stream has CORS-restricted zero FFT
  const corsSilent = (bass + mid + treble) < 0.01;
  if (corsSilent) {
    bass = 0.35 + Math.sin(t * 2.1) * 0.22 + Math.sin(t * 4.3) * 0.1;
    mid = 0.30 + Math.cos(t * 1.7) * 0.18;
    treble = 0.25 + Math.sin(t * 3.5) * 0.15;
  }

  // Pick active preset (Auto cycles built-ins + any custom .milk presets every 18s)
  let preset = mode;
  if (mode === 'auto') {
    const pool = [...MILK_PRESETS, ...customMilkPresets.map((p) => p.id)];
    const elapsedSec = Math.floor((Date.now() - milkAutoStart) / 1000);
    preset = pool[Math.floor(elapsedSec / 18) % pool.length];
  }

  // Render custom .milk preset if selected
  const customPreset = customMilkMap.get(preset);
  if (customPreset && customPreset.parsed) {
    milkHue = (milkHue + 0.5 + bass * 2.0) % 360;
    renderParsedMilkPreset(
      milkBufCtx, milkPrevCtx, milkBuf, milkPrev,
      bw, bh, freqData, timeData, customPreset.parsed,
      bass, mid, treble, t, corsSilent, milkHue * 0.017, customPreset.imageEl
    );
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(milkBuf, 0, 0, w, h);
    ctx.restore();
    return;
  }

  milkHue = (milkHue + 0.45 + bass * 2.4 + treble * 1.2) % 360;
  const cx = bw * 0.5;
  const cy = bh * 0.44;

  // 1. Snapshot current buffer into milkPrev
  milkPrevCtx.globalCompositeOperation = 'source-over';
  milkPrevCtx.clearRect(0, 0, bw, bh);
  milkPrevCtx.drawImage(milkBuf, 0, 0);

  // 2. Classic MilkDrop feedback warp (zoom + slight rotation + soft trail decay)
  const zoom = preset === 'ribbon'
    ? 1.016 + bass * 0.032
    : preset === 'kaleido'
      ? 1.022 + bass * 0.048
      : 1.028 + bass * 0.055;
  const rot = preset === 'ribbon'
    ? Math.sin(t * 0.5) * 0.008
    : preset === 'kaleido'
      ? (0.011 + mid * 0.018) * (Math.sin(t * 0.25) >= 0 ? 1 : -1)
      : 0.014 + mid * 0.022;

  milkBufCtx.save();
  milkBufCtx.globalCompositeOperation = 'source-over';
  milkBufCtx.fillStyle = preset === 'ribbon' ? 'rgba(5, 7, 15, 0.10)' : 'rgba(5, 7, 15, 0.085)';
  milkBufCtx.fillRect(0, 0, bw, bh);

  milkBufCtx.translate(cx, cy);
  milkBufCtx.rotate(rot);
  milkBufCtx.scale(zoom, zoom);
  milkBufCtx.globalAlpha = 0.92;
  milkBufCtx.drawImage(milkPrev, -cx, -cy);
  milkBufCtx.restore();

  // Helper: read normalized waveform sample (-1..1)
  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const p = (idx / total) * Math.PI * 4;
    return Math.sin(p + t * 3.2) * (0.35 + bass * 0.4) + Math.cos(p * 2.1 - t * 2.4) * (0.2 + mid * 0.35);
  };

  // 3. Draw additive neon audio-reactive geometry onto feedback buffer
  milkBufCtx.save();
  milkBufCtx.globalCompositeOperation = 'lighter';
  milkBufCtx.lineCap = 'round';
  milkBufCtx.lineJoin = 'round';

  if (preset === 'vortex') {
    const pts = 72;
    const baseR = Math.min(bw, bh) * (0.19 + bass * 0.14);

    // Primary glowing oscilloscope ring
    milkBufCtx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2 + t * 0.7;
      const wv = sampleWave(i % pts, pts);
      const r = baseR + wv * (34 + bass * 42) + Math.sin(a * 3 + t * 2) * (6 + mid * 14);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) milkBufCtx.moveTo(x, y);
      else milkBufCtx.lineTo(x, y);
    }
    milkBufCtx.closePath();
    milkBufCtx.strokeStyle = `hsla(${milkHue}, 95%, 64%, 0.85)`;
    milkBufCtx.lineWidth = 2.0 + bass * 2.2;
    milkBufCtx.stroke();

    // Counter-rotating complementary inner ribbon
    milkBufCtx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const a = -(i / pts) * Math.PI * 2 - t * 1.1;
      const wv = sampleWave((i * 2) % pts, pts);
      const r = baseR * 0.62 + wv * (22 + mid * 30);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) milkBufCtx.moveTo(x, y);
      else milkBufCtx.lineTo(x, y);
    }
    milkBufCtx.closePath();
    milkBufCtx.strokeStyle = `hsla(${(milkHue + 130) % 360}, 95%, 68%, 0.72)`;
    milkBufCtx.lineWidth = 1.6;
    milkBufCtx.stroke();
  } else if (preset === 'kaleido') {
    const folds = 6;
    const steps = 28;
    const maxR = Math.min(bw, bh) * (0.30 + bass * 0.14);

    for (let f = 0; f < folds; f++) {
      const baseAngle = (f / folds) * Math.PI * 2 + t * 0.45;
      milkBufCtx.save();
      milkBufCtx.translate(cx, cy);
      milkBufCtx.rotate(baseAngle);

      milkBufCtx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const frac = i / steps;
        const wv = sampleWave(i, steps);
        const r = 16 + frac * maxR;
        const spread = wv * (24 + mid * 32) * Math.sin(frac * Math.PI);
        const x = Math.cos(frac * 1.1) * r;
        const y = spread + Math.sin(frac * 3 + t * 2) * (10 + bass * 18);
        if (i === 0) milkBufCtx.moveTo(x, y);
        else milkBufCtx.lineTo(x, y);
      }
      milkBufCtx.strokeStyle = `hsla(${(milkHue + f * 32) % 360}, 95%, 64%, 0.72)`;
      milkBufCtx.lineWidth = 1.6 + bass * 1.6;
      milkBufCtx.stroke();
      milkBufCtx.restore();
    }

    // Center bass starburst ring
    if (bass > 0.45) {
      milkBufCtx.beginPath();
      milkBufCtx.arc(cx, cy, 18 + bass * 48, 0, Math.PI * 2);
      milkBufCtx.strokeStyle = `hsla(${(milkHue + 180) % 360}, 100%, 75%, ${(bass - 0.35) * 0.9})`;
      milkBufCtx.lineWidth = 1.8;
      milkBufCtx.stroke();
    }
  } else {
    // 'ribbon' — Classic Geiss flowing oscilloscope plasma waves
    const pts = 64;
    for (let layer = 0; layer < 2; layer++) {
      const yBase = cy + (layer === 0 ? -18 : 26) + Math.sin(t * (1.1 + layer * 0.6)) * 22;
      milkBufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const x = (i / pts) * bw;
        const wv = sampleWave((i + layer * 16) % pts, pts);
        const env = Math.sin((i / pts) * Math.PI);
        const y = yBase + wv * (44 + bass * 52) * env + Math.sin((i / pts) * 6 + t * 2.5 + layer) * (12 + mid * 16);
        if (i === 0) milkBufCtx.moveTo(x, y);
        else milkBufCtx.lineTo(x, y);
      }
      milkBufCtx.strokeStyle = `hsla(${(milkHue + layer * 95) % 360}, 95%, 64%, 0.82)`;
      milkBufCtx.lineWidth = 2.0 + bass * 2.0;
      milkBufCtx.stroke();
    }
  }

  // Subtle floating treble sparks
  if (treble > 0.25) {
    const sparkCount = Math.min(6, Math.floor(treble * 10));
    milkBufCtx.fillStyle = `hsla(${(milkHue + 60) % 360}, 100%, 82%, 0.75)`;
    for (let s = 0; s < sparkCount; s++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 24 + Math.random() * Math.min(bw, bh) * 0.42;
      milkBufCtx.beginPath();
      milkBufCtx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 1.1 + treble * 1.5, 0, Math.PI * 2);
      milkBufCtx.fill();
    }
  }

  milkBufCtx.restore();

  // 4. Blit feedback buffer cleanly onto visible visualizer canvas
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(milkBuf, 0, 0, w, h);
  ctx.restore();
};

// ==========================================
// 8B. TOP BAR ULTRA-WIDE 36px 2D MILKDROP
// ==========================================
let tbMilkBuf = null;
let tbMilkBufCtx = null;
let tbMilkPrev = null;
let tbMilkPrevCtx = null;
let tbMilkFrame = 0;
let tbMilkHue = 200;

function ensureTopBarMilkBuffers() {
  const bw = 180;
  const bh = 28;
  if (!tbMilkBuf) {
    tbMilkBuf = document.createElement('canvas');
    tbMilkBuf.width = bw;
    tbMilkBuf.height = bh;
    tbMilkBufCtx = tbMilkBuf.getContext('2d');
    tbMilkPrev = document.createElement('canvas');
    tbMilkPrev.width = bw;
    tbMilkPrev.height = bh;
    tbMilkPrevCtx = tbMilkPrev.getContext('2d');
  }
  return { bw, bh };
}

window.renderTopBarMilkdropFrame = function (freqData, timeData, mode) {
  const canvas = document.getElementById('topbarMilkdrop');
  if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) return;

  const targetW = Math.max(120, Math.round(canvas.clientWidth));
  const targetH = Math.max(18, Math.round(canvas.clientHeight));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  const { bw, bh } = ensureTopBarMilkBuffers();
  tbMilkFrame++;
  const t = tbMilkFrame * 0.03;

  // Bass / mid / treble energy
  let bass = 0, mid = 0, treble = 0;
  for (let i = 0; i < 6; i++) bass += freqData[i] || 0;
  for (let i = 6; i < 28; i++) mid += freqData[i] || 0;
  for (let i = 28; i < Math.min(64, freqData.length); i++) treble += freqData[i] || 0;
  bass /= (6 * 255);
  mid /= (22 * 255);
  treble /= (36 * 255);

  const corsSilent = (bass + mid + treble) < 0.01;
  if (corsSilent) {
    bass = 0.34 + Math.sin(t * 2.0) * 0.22 + Math.sin(t * 4.1) * 0.09;
    mid = 0.28 + Math.cos(t * 1.6) * 0.17;
    treble = 0.24 + Math.sin(t * 3.3) * 0.14;
  }

  let preset = mode === 'classic' ? 'ribbon' : mode;
  if (preset === 'auto') {
    const pool = [...MILK_PRESETS, ...customMilkPresets.map((p) => p.id)];
    const elapsedSec = Math.floor((Date.now() - milkAutoStart) / 1000);
    preset = pool[Math.floor(elapsedSec / 18) % pool.length];
  }

  const customTb = customMilkMap.get(preset);
  if (customTb && customTb.parsed) {
    tbMilkHue = (tbMilkHue + 0.5 + bass * 2.0) % 360;
    renderParsedMilkPreset(
      tbMilkBufCtx, tbMilkPrevCtx, tbMilkBuf, tbMilkPrev,
      bw, bh, freqData, timeData, customTb.parsed,
      bass, mid, treble, t, corsSilent, tbMilkHue * 0.017, customTb.imageEl
    );
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tbMilkBuf, 0, 0, targetW, targetH);
    ctx.restore();
    return;
  }

  tbMilkHue = (tbMilkHue + 0.5 + bass * 2.2 + treble * 1.0) % 360;
  const cx = bw * 0.5;
  const cy = bh * 0.5;

  // 1. Snapshot previous frame
  tbMilkPrevCtx.globalCompositeOperation = 'source-over';
  tbMilkPrevCtx.clearRect(0, 0, bw, bh);
  tbMilkPrevCtx.drawImage(tbMilkBuf, 0, 0);

  // 2. Ultra-wide horizontal feedback warp (outward stretch + gentle vertical breath)
  const zoomX = 1.018 + bass * 0.032;
  const zoomY = 1.03 + bass * 0.055;
  const driftX = preset === 'vortex' ? Math.sin(t * 1.1) * 1.8 : 0;

  tbMilkBufCtx.save();
  tbMilkBufCtx.globalCompositeOperation = 'source-over';
  tbMilkBufCtx.clearRect(0, 0, bw, bh);
  tbMilkBufCtx.translate(cx + driftX, cy);
  tbMilkBufCtx.scale(zoomX, zoomY);
  tbMilkBufCtx.globalAlpha = 0.84;
  tbMilkBufCtx.drawImage(tbMilkPrev, -cx, -cy);
  tbMilkBufCtx.restore();

  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const p = (idx / total) * Math.PI * 6;
    return Math.sin(p + t * 3.1) * (0.35 + bass * 0.42) + Math.cos(p * 1.9 - t * 2.2) * (0.2 + mid * 0.34);
  };

  // 3. Additive ultra-wide neon waveforms across entire width (0 -> bw)
  tbMilkBufCtx.save();
  tbMilkBufCtx.globalCompositeOperation = 'lighter';
  tbMilkBufCtx.lineCap = 'round';
  tbMilkBufCtx.lineJoin = 'round';

  const pts = 84;
  if (preset === 'kaleido') {
    // Mirrored symmetry radiating from center to left & right edges
    for (let layer = 0; layer < 2; layer++) {
      const hue = (tbMilkHue + layer * 125) % 360;
      const amp = (bh * 0.34) * (0.65 + bass * 0.85);
      for (const dir of [-1, 1]) {
        tbMilkBufCtx.beginPath();
        for (let i = 0; i <= 42; i++) {
          const frac = i / 42;
          const x = cx + dir * frac * (bw * 0.5);
          const wv = sampleWave((i + layer * 11) % 42, 42);
          const y = cy + wv * amp * (0.45 + 0.55 * Math.sin(frac * Math.PI))
            + Math.sin(frac * 8 - t * 3 + layer * 1.5) * (2.5 + mid * 4.5);
          if (i === 0) tbMilkBufCtx.moveTo(x, y);
          else tbMilkBufCtx.lineTo(x, y);
        }
        tbMilkBufCtx.strokeStyle = `hsla(${hue}, 96%, 64%, 0.78)`;
        tbMilkBufCtx.lineWidth = 1.6 + bass * 1.6;
        tbMilkBufCtx.stroke();
      }
    }
  } else if (preset === 'vortex') {
    // Intertwined fast double-helix plasma streams across full width
    for (let layer = 0; layer < 2; layer++) {
      const hue = (tbMilkHue + layer * 145) % 360;
      const phase = layer * Math.PI;
      tbMilkBufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const wv = sampleWave((i + layer * 18) % pts, pts);
        const helix = Math.sin(frac * Math.PI * 7 + t * 3.4 + phase) * (5 + bass * 7.5);
        const y = cy + helix + wv * (7 + mid * 9);
        if (i === 0) tbMilkBufCtx.moveTo(x, y);
        else tbMilkBufCtx.lineTo(x, y);
      }
      tbMilkBufCtx.strokeStyle = `hsla(${hue}, 96%, 66%, 0.80)`;
      tbMilkBufCtx.lineWidth = 1.6 + bass * 1.5;
      tbMilkBufCtx.stroke();
    }
  } else {
    // Wide flowing Geiss / MilkDrop plasma ribbons edge-to-edge
    for (let layer = 0; layer < 2; layer++) {
      const hue = (tbMilkHue + layer * 95) % 360;
      const yOffset = layer === 0 ? -3 : 3;
      tbMilkBufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const wv = sampleWave((i + layer * 16) % pts, pts);
        const swell = Math.sin(frac * Math.PI * 5 + t * (2.2 + layer * 0.7)) * (4 + mid * 5.5);
        const y = cy + yOffset + swell + wv * (8 + bass * 11);
        if (i === 0) tbMilkBufCtx.moveTo(x, y);
        else tbMilkBufCtx.lineTo(x, y);
      }
      tbMilkBufCtx.strokeStyle = `hsla(${hue}, 96%, 64%, 0.80)`;
      tbMilkBufCtx.lineWidth = 1.6 + bass * 1.6;
      tbMilkBufCtx.stroke();
    }
  }

  // Treble sparks scattered across the wide box
  if (treble > 0.22) {
    const count = Math.min(5, Math.floor(treble * 8));
    tbMilkBufCtx.fillStyle = `hsla(${(tbMilkHue + 65) % 360}, 100%, 84%, 0.72)`;
    for (let s = 0; s < count; s++) {
      const sx = Math.random() * bw;
      const sy = 4 + Math.random() * (bh - 8);
      tbMilkBufCtx.beginPath();
      tbMilkBufCtx.arc(sx, sy, 0.9 + treble * 1.2, 0, Math.PI * 2);
      tbMilkBufCtx.fill();
    }
  }

  tbMilkBufCtx.restore();

  // 4. Blit wide feedback buffer smoothly onto visible Top Bar canvas
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tbMilkBuf, 0, 0, targetW, targetH);
  ctx.restore();
};

// ==========================================
// 8C. DYNAMIC ISLAND FULL-SIZE 2D MILKDROP
// ==========================================
let islMilkBuf = null;
let islMilkBufCtx = null;
let islMilkPrev = null;
let islMilkPrevCtx = null;
let islMilkFrame = 0;
let islMilkHue = 205;

function ensureIslandMilkBuffers(bw, bh) {
  if (!islMilkBuf) {
    islMilkBuf = document.createElement('canvas');
    islMilkBufCtx = islMilkBuf.getContext('2d');
    islMilkPrev = document.createElement('canvas');
    islMilkPrevCtx = islMilkPrev.getContext('2d');
  }
  if (islMilkBuf.width !== bw || islMilkBuf.height !== bh) {
    islMilkBuf.width = bw;
    islMilkBuf.height = bh;
    islMilkPrev.width = bw;
    islMilkPrev.height = bh;
    islMilkBufCtx.clearRect(0, 0, bw, bh);
  }
  return { bw, bh };
}

window.renderIslandMilkdropFrame = function (freqData, timeData, mode, recording = false) {
  const canvas = document.getElementById('islandMilkdrop');
  if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) return;

  const isLip = canvas.clientHeight <= 20;
  const targetW = Math.max(120, Math.round(canvas.clientWidth));
  const targetH = Math.max(9, Math.round(canvas.clientHeight));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const bw = isLip ? 160 : 220;
  const bh = isLip ? 24 : Math.max(36, Math.round((bw / targetW) * targetH));
  ensureIslandMilkBuffers(bw, bh);

  const ctx = canvas.getContext('2d');
  islMilkFrame++;
  const t = islMilkFrame * 0.032;

  let bass = 0, mid = 0, treble = 0;
  for (let i = 0; i < 6; i++) bass += freqData[i] || 0;
  for (let i = 6; i < 28; i++) mid += freqData[i] || 0;
  for (let i = 28; i < Math.min(64, freqData.length); i++) treble += freqData[i] || 0;
  bass /= (6 * 255);
  mid /= (22 * 255);
  treble /= (36 * 255);

  const corsSilent = (bass + mid + treble) < 0.01;
  if (corsSilent) {
    bass = 0.36 + Math.sin(t * 2.2) * 0.24 + Math.sin(t * 4.5) * 0.10;
    mid = 0.30 + Math.cos(t * 1.8) * 0.18;
    treble = 0.25 + Math.sin(t * 3.4) * 0.15;
  }

  let preset = mode === 'classic' ? 'ribbon' : mode;
  if (preset === 'auto') {
    const pool = [...MILK_PRESETS, ...customMilkPresets.map((p) => p.id)];
    const elapsedSec = Math.floor((Date.now() - milkAutoStart) / 1000);
    preset = pool[Math.floor(elapsedSec / 18) % pool.length];
  }

  const customIsl = customMilkMap.get(preset);
  if (customIsl && customIsl.parsed && !recording) {
    islMilkHue = (islMilkHue + 0.6 + bass * 2.2) % 360;
    renderParsedMilkPreset(
      islMilkBufCtx, islMilkPrevCtx, islMilkBuf, islMilkPrev,
      bw, bh, freqData, timeData, customIsl.parsed,
      bass, mid, treble, t, corsSilent, islMilkHue * 0.017, customIsl.imageEl
    );
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(islMilkBuf, 0, 0, targetW, targetH);
    ctx.restore();
    return;
  }

  islMilkHue = recording
    ? (350 + Math.sin(t * 2) * 14 + 360) % 360
    : (islMilkHue + 0.65 + bass * 2.6 + treble * 1.1) % 360;

  const cx = bw * 0.5;
  const cy = bh * 0.5;

  // 1. Snapshot previous frame
  islMilkPrevCtx.globalCompositeOperation = 'source-over';
  islMilkPrevCtx.clearRect(0, 0, bw, bh);
  islMilkPrevCtx.drawImage(islMilkBuf, 0, 0);

  // 2. MilkDrop feedback warp tuned for compact Island silhouette
  const zoomX = isLip ? (1.032 + bass * 0.055) : (1.024 + bass * 0.042);
  const zoomY = isLip ? (1.04 + bass * 0.06) : (1.024 + bass * 0.042);
  const rot = isLip ? 0 : (preset === 'vortex' ? 0.014 + mid * 0.018 : Math.sin(t * 0.4) * 0.008);

  islMilkBufCtx.save();
  islMilkBufCtx.globalCompositeOperation = 'source-over';
  islMilkBufCtx.clearRect(0, 0, bw, bh);
  islMilkBufCtx.translate(cx, cy);
  islMilkBufCtx.rotate(rot);
  islMilkBufCtx.scale(zoomX, zoomY);
  islMilkBufCtx.globalAlpha = 0.85;
  islMilkBufCtx.drawImage(islMilkPrev, -cx, -cy);
  islMilkBufCtx.restore();

  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const p = (idx / total) * Math.PI * 5;
    return Math.sin(p + t * 3.4) * (0.4 + bass * 0.45) + Math.cos(p * 2.1 - t * 2.5) * (0.22 + mid * 0.35);
  };

  // 3. Draw bold additive neon plasma across the full island area
  islMilkBufCtx.save();
  islMilkBufCtx.globalCompositeOperation = 'lighter';
  islMilkBufCtx.lineCap = 'round';
  islMilkBufCtx.lineJoin = 'round';

  const pts = 48;
  if (isLip) {
    // Pure fluid MilkDrop plasma waves filling the entire notch lip (no bars)
    for (let layer = 0; layer < 3; layer++) {
      const hue = recording ? (350 + layer * 14) % 360 : (islMilkHue + layer * 95) % 360;
      islMilkBufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const wv = sampleWave((i + layer * 11) % pts, pts);
        const y = cy + wv * (bh * 0.48) + Math.sin(frac * Math.PI * (3.5 + layer) + t * (2.8 + layer * 0.9)) * (bh * 0.26);
        if (i === 0) islMilkBufCtx.moveTo(x, y);
        else islMilkBufCtx.lineTo(x, y);
      }
      islMilkBufCtx.strokeStyle = `hsla(${hue}, 100%, 66%, 0.88)`;
      islMilkBufCtx.lineWidth = 2.4 + bass * 2.4;
      islMilkBufCtx.stroke();
    }
  } else {
    // Full-card MilkDrop for Peek Pill (40px) & Expanded Card (152px)
    for (let layer = 0; layer < 2; layer++) {
      const hue = recording ? (350 + layer * 18) % 360 : (islMilkHue + layer * 115) % 360;
      islMilkBufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const frac = i / pts;
        const x = frac * bw;
        const wv = sampleWave((i + layer * 14) % pts, pts);
        const amp = bh * (0.28 + bass * 0.2);
        const wave = Math.sin(frac * Math.PI * (preset === 'vortex' ? 6 : 4) + t * (2.6 + layer * 0.8)) * (bh * 0.16);
        const y = cy + (layer === 0 ? -bh * 0.08 : bh * 0.08) + wave + wv * amp;
        if (i === 0) islMilkBufCtx.moveTo(x, y);
        else islMilkBufCtx.lineTo(x, y);
      }
      islMilkBufCtx.strokeStyle = `hsla(${hue}, 96%, 64%, 0.78)`;
      islMilkBufCtx.lineWidth = 1.8 + bass * 1.8;
      islMilkBufCtx.stroke();
    }

    if (treble > 0.24) {
      const count = Math.min(5, Math.floor(treble * 8));
      islMilkBufCtx.fillStyle = `hsla(${(islMilkHue + 60) % 360}, 100%, 82%, 0.7)`;
      for (let s = 0; s < count; s++) {
        islMilkBufCtx.beginPath();
        islMilkBufCtx.arc(Math.random() * bw, Math.random() * bh, 1.1 + treble * 1.2, 0, Math.PI * 2);
        islMilkBufCtx.fill();
      }
    }
  }

  islMilkBufCtx.restore();

  // 4. Blit onto visible Dynamic Island canvas
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(islMilkBuf, 0, 0, targetW, targetH);
  ctx.restore();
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
    volSlider.value = audio.volume;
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
  loadCustomMilkPresets(false);
  syncAlarmUI();
  renderListeningStats();
  syncTopBarUI();

  const ambSlider = document.getElementById('ambientVolSlider');
  const ambLabel = document.getElementById('ambientVolLabel');
  if (ambSlider) ambSlider.value = ambientVolume;
  if (ambLabel) ambLabel.innerText = `${Math.round(ambientVolume * 100)}%`;
})();
