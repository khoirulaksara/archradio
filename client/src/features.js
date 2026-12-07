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
  if (!isIsland && !isCompactMode) return;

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
    showToast('Ambient mixer off');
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
      showToast('Ambient: Rain');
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
      showToast('Ambient: Vinyl Crackle');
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
      showToast('Ambient: Warm Noise');
    }
  } catch (err) {
    console.error('Ambient synth error:', err);
    showToast('Ambient audio unavailable');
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
      if (hoverInfo) hoverInfo.innerText = `Tune into ${city.name}`;
    });
    pin.addEventListener('mouseleave', () => {
      if (hoverInfo) hoverInfo.innerText = 'Tap any glowing city dot to tune in';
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
    showToast(`Tuned to ${cityName}`);
  } else {
    showToast(`No stations listed for ${cityName}`);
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
      showToast('No stations available yet');
      return;
    }

    const picked = pickList[Math.floor(Math.random() * pickList.length)];
    await play(picked);
    showToast(`Surprise: ${picked.name}${picked.city ? ` (${picked.city})` : ''}`);
  } catch (err) {
    console.error('Surprise Me failed:', err);
    showToast('Could not pick a random station');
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
    descEl.innerText = st && st.name
      ? `Station: ${st.name}`
      : 'Plays last/favorite station at set time';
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
  showToast(appSettings.alarmEnabled ? `Alarm set for ${appSettings.alarmTime}` : 'Radio alarm off');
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
  showToast(`Alarm station: ${playingRadio.name}`);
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
          title: 'Arch Radio Alarm',
          body: `Now playing ${target.name}`
        }).catch(() => {});
      }
      showToast(`Alarm: Playing ${target.name}`);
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
    const names = { dark: 'Liquid Dark', light: 'Liquid Light', oled: 'OLED Black' };
    showToast(`Theme: ${names[valid]}`);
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
    listEl.innerHTML = `<div class="stats-empty">Play any station to start tracking</div>`;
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
  showToast('Listening stats reset');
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
// INITIALIZE FEATURES ON LOAD
// ==========================================
(function initExtraFeatures() {
  setAppTheme(appSettings.theme || 'dark', true);
  syncAlarmUI();
  renderListeningStats();

  const ambSlider = document.getElementById('ambientVolSlider');
  const ambLabel = document.getElementById('ambientVolLabel');
  if (ambSlider) ambSlider.value = ambientVolume;
  if (ambLabel) ambLabel.innerText = `${Math.round(ambientVolume * 100)}%`;
})();
