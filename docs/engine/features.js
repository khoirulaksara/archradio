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
function parseHexRgb(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 236, g: 72, b: 153 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function getRelativeLuminance(hex) {
  const { r, g, b } = parseHexRgb(hex);
  const toLin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function computeReadableAccent(hex, onLightSurface) {
  const { r, g, b } = parseHexRgb(hex);
  const lum = getRelativeLuminance(hex);
  if (onLightSurface && lum > 0.42) {
    const factor = lum > 0.72 ? 0.48 : 0.62;
    return `rgb(${Math.round(r * factor)}, ${Math.round(g * factor)}, ${Math.round(b * factor)})`;
  }
  if (!onLightSurface && lum < 0.08) {
    const lift = (c) => Math.min(255, Math.round(c + (255 - c) * 0.42));
    return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
  }
  return hex;
}

function parseColorRgb(colorStr) {
  const s = String(colorStr || '').trim();
  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return {
      r: Math.min(255, parseInt(rgbMatch[1], 10)),
      g: Math.min(255, parseInt(rgbMatch[2], 10)),
      b: Math.min(255, parseInt(rgbMatch[3], 10))
    };
  }
  return parseHexRgb(s);
}

function applyThemeColorState() {
  // Gracefully migrate legacy 'custom' theme value to Dark/Light while preserving chosen accent color
  if (appSettings.theme === 'custom') {
    appSettings.theme = appSettings.customBase === 'light' ? 'light' : 'dark';
    appSettings.accentMode = 'custom';
    localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  }
  if (localStorage.getItem('customThemeBg')) {
    localStorage.removeItem('customThemeBg');
  }

  const theme = ['dark', 'light', 'oled'].includes(appSettings.theme) ? appSettings.theme : 'dark';
  const customHex = /^#[0-9a-fA-F]{6}$/.test(appSettings.customColor || '') ? appSettings.customColor : '#ec4899';
  const accentMode = appSettings.accentMode === 'custom' ? 'custom' : 'auto';
  const onLightSurface = theme === 'light';
  const uiOpacity = Math.max(35, Math.min(100, Number(appSettings.uiOpacity ?? 88)));
  const uiTint = Math.max(0, Math.min(100, Number(appSettings.uiTint ?? 28)));

  document.body.classList.remove('theme-light', 'theme-oled', 'theme-custom', 'has-custom-bg');
  if (theme === 'light') {
    document.body.classList.add('theme-light');
  } else if (theme === 'oled') {
    document.body.classList.add('theme-oled');
  }

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--custom-theme-color', customHex);

  let activeAccentColor = '#38bdf8';
  if (accentMode === 'custom') {
    activeAccentColor = computeReadableAccent(customHex, onLightSurface);
    rootStyle.setProperty('--primary-color', activeAccentColor);
  } else if (typeof window._lastStationAccentColor === 'string' && window._lastStationAccentColor) {
    activeAccentColor = window._lastStationAccentColor;
    rootStyle.setProperty('--primary-color', activeAccentColor);
  }

  // Global macOS Liquid Glass surface tokens (pure JS rgba — reliable across Dark, Light, OLED)
  const { r: ar, g: ag, b: ab } = parseColorRgb(accentMode === 'custom' ? customHex : activeAccentColor);
  const baseHi = theme === 'light' ? [248, 251, 255] : (theme === 'oled' ? [6, 8, 14] : [18, 24, 38]);
  const baseLo = theme === 'light' ? [234, 240, 252] : (theme === 'oled' ? [2, 4, 8] : [11, 15, 26]);
  const tintK = (uiTint / 100) * (theme === 'light' ? 0.22 : (theme === 'oled' ? 0.18 : 0.28));
  const lerp = (a, c, k) => Math.round(a + (c - a) * k);
  const hiR = lerp(baseHi[0], ar, tintK), hiG = lerp(baseHi[1], ag, tintK), hiB = lerp(baseHi[2], ab, tintK);
  const loR = lerp(baseLo[0], ar, tintK * 0.85), loG = lerp(baseLo[1], ag, tintK * 0.85), loB = lerp(baseLo[2], ab, tintK * 0.85);

  const shellA = Number((uiOpacity / 100).toFixed(3));
  const panelA = Number(Math.min(1, shellA + 0.06).toFixed(3));
  const barA = Number(Math.min(1, shellA + 0.04).toFixed(3));
  const dockA = Number(Math.min(0.96, shellA * 0.90).toFixed(3));
  const glowA = Number(((uiTint / 100) * (theme === 'light' ? 0.32 : 0.44)).toFixed(3));

  rootStyle.setProperty('--ui-shell-hi', `rgba(${hiR}, ${hiG}, ${hiB}, ${shellA})`);
  rootStyle.setProperty('--ui-shell-lo', `rgba(${loR}, ${loG}, ${loB}, ${shellA})`);
  rootStyle.setProperty('--ui-panel-hi', `rgba(${hiR}, ${hiG}, ${hiB}, ${panelA})`);
  rootStyle.setProperty('--ui-panel-lo', `rgba(${loR}, ${loG}, ${loB}, ${panelA})`);
  rootStyle.setProperty('--ui-bar-hi', `rgba(${hiR}, ${hiG}, ${hiB}, ${barA})`);
  rootStyle.setProperty('--ui-bar-lo', `rgba(${loR}, ${loG}, ${loB}, ${barA})`);
  rootStyle.setProperty('--ui-dock-bg', `rgba(${loR}, ${loG}, ${loB}, ${dockA})`);
  rootStyle.setProperty('--ui-expanded-bg', `rgba(6, 8, 16, ${Math.max(0.42, shellA).toFixed(3)})`);
  rootStyle.setProperty('--ui-glow', `rgba(${ar}, ${ag}, ${ab}, ${glowA})`);
  rootStyle.setProperty('--ui-island-glow-op', (uiTint / 100).toFixed(2));

  const btnDark = document.getElementById('themeBtnDark');
  const btnLight = document.getElementById('themeBtnLight');
  const btnOled = document.getElementById('themeBtnOled');
  if (btnDark) btnDark.classList.toggle('active', theme === 'dark');
  if (btnLight) btnLight.classList.toggle('active', theme === 'light');
  if (btnOled) btnOled.classList.toggle('active', theme === 'oled');

  const opSlider = document.getElementById('uiOpacitySlider');
  const opVal = document.getElementById('uiOpacityVal');
  if (opSlider) opSlider.value = String(uiOpacity);
  if (opVal) opVal.innerText = `${uiOpacity}%`;

  const tintSlider = document.getElementById('uiTintSlider');
  const tintVal = document.getElementById('uiTintVal');
  if (tintSlider) tintSlider.value = String(uiTint);
  if (tintVal) tintVal.innerText = `${uiTint}%`;

  const autoBtn = document.getElementById('accentBtnAuto');
  if (autoBtn) autoBtn.classList.toggle('active', accentMode === 'auto');

  const picker = document.getElementById('customColorPicker');
  if (picker && picker.value.toLowerCase() !== customHex.toLowerCase()) {
    picker.value = customHex;
  }

  let matchedSwatch = false;
  document.querySelectorAll('#themeColorSwatches .color-swatch').forEach((sw) => {
    const isMatch = accentMode === 'custom' && (sw.dataset.color || '').toLowerCase() === customHex.toLowerCase();
    sw.classList.toggle('active', isMatch);
    if (isMatch) matchedSwatch = true;
  });

  const pickerSwatch = document.getElementById('customColorSwatch');
  if (pickerSwatch) {
    pickerSwatch.classList.toggle('active', accentMode === 'custom' && !matchedSwatch);
  }

  const desc = document.getElementById('themeColorDesc');
  if (desc) {
    desc.innerText = accentMode === 'custom'
      ? `Accent · ${customHex.toUpperCase()}`
      : 'Accent · Auto from station';
  }
}

function setUiOpacity(val) {
  const pct = Math.max(35, Math.min(100, parseInt(val, 10) || 88));
  appSettings.uiOpacity = pct;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applyThemeColorState();
}

function setUiTint(val) {
  const pct = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
  appSettings.uiTint = pct;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applyThemeColorState();
}

function setAppTheme(theme, silent = false) {
  const valid = ['dark', 'light', 'oled'].includes(theme) ? theme : 'dark';
  appSettings.theme = valid;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applyThemeColorState();

  if (!silent) {
    const names = { dark: 'Dark', light: 'Light', oled: 'OLED' };
    showToast(names[valid]);
  }
}

function setCustomThemeColor(hex, isLiveInput = false) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return;
  appSettings.customColor = hex.toLowerCase();
  appSettings.accentMode = 'custom';
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applyThemeColorState();
  if (!isLiveInput) {
    showToast(`Accent ${hex.toUpperCase()}`);
  }
}

function setAccentAuto() {
  appSettings.accentMode = 'auto';
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applyThemeColorState();
  if (typeof updateAccentColor === 'function' && playingRadio) {
    updateAccentColor(playingRadio.logo);
  }
  showToast('Auto accent');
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
  const weekEl = document.getElementById('statsWeekVal');
  const totalEl = document.getElementById('statsTotalVal');
  const listEl = document.getElementById('statsTopList');
  if (!listEl) return;

  const stats = loadListeningStats();
  if (weekEl) weekEl.innerText = formatDurationShort(stats.weeklySeconds);
  if (totalEl) totalEl.innerText = formatDurationShort(stats.totalSeconds);

  const topStations = Object.values(stats.stations)
    .filter((s) => s && s.id && s.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 8);

  if (summaryEl) {
    summaryEl.innerText = topStations.length > 0 ? `Top ${topStations.length} stations` : 'Top stations';
  }

  if (topStations.length === 0) {
    listEl.innerHTML = `<div class="stats-empty">No listening history yet</div>`;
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
        if (typeof toggleActivity === 'function') toggleActivity(false);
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

// ==========================================
// SAFE MINI-EEL2 COMPILER & EVALUATOR (0 KB, NO eval())
// Executes classic MilkDrop2 per_frame, shape_per_frame, wave_per_point equations
// ==========================================
const EEL_FNS = {
  sin: (a) => Math.sin(a),
  cos: (a) => Math.cos(a),
  tan: (a) => Math.tan(a),
  asin: (a) => Math.asin(Math.max(-1, Math.min(1, a))),
  acos: (a) => Math.acos(Math.max(-1, Math.min(1, a))),
  atan: (a) => Math.atan(a),
  atan2: (a, b) => Math.atan2(a, b),
  abs: (a) => Math.abs(a),
  sqrt: (a) => Math.sqrt(Math.max(0, a)),
  pow: (a, b) => Math.pow(a, b),
  exp: (a) => Math.exp(Math.max(-20, Math.min(20, a))),
  log: (a) => Math.log(Math.max(1e-6, a)),
  log10: (a) => Math.log10(Math.max(1e-6, a)),
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  floor: (a) => Math.floor(a),
  ceil: (a) => Math.ceil(a),
  int: (a) => Math.trunc(a),
  sign: (a) => (a > 0 ? 1 : (a < 0 ? -1 : 0)),
  sqr: (a) => a * a,
  sigmoid: (a, b) => 1 / (1 + Math.exp(-(a * (b || 1)))),
  rand: (a) => Math.random() * (a > 0 ? a : 1),
  above: (a, b) => (a > b ? 1 : 0),
  below: (a, b) => (a < b ? 1 : 0),
  equal: (a, b) => (Math.abs(a - b) < 1e-6 ? 1 : 0),
  bnot: (a) => (Math.abs(a) < 1e-6 ? 1 : 0),
  band: (a, b) => (Math.abs(a) >= 1e-6 && Math.abs(b) >= 1e-6 ? 1 : 0),
  bor: (a, b) => (Math.abs(a) >= 1e-6 || Math.abs(b) >= 1e-6 ? 1 : 0)
};

function tokenizeEel(src) {
  const tokens = [];
  const clean = String(src || '').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([a-zA-Z_]\w*)|(==|!=|<=|>=|\+=|-=|\*=|\/=|&&|\|\|)|([+\-*/%^=(),;<>|&!]))/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    if (m[1] !== undefined) tokens.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) tokens.push({ t: 'id', v: m[2].toLowerCase() });
    else tokens.push({ t: 'op', v: m[3] || m[4] });
  }
  return tokens;
}

function compileEelBlock(src) {
  const toks = tokenizeEel(src);
  if (toks.length === 0) return null;
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];

  function parseStmt() {
    while (peek() && peek().t === 'op' && peek().v === ';') next();
    if (!peek()) return null;
    if (peek().t === 'id' && toks[pos + 1] && toks[pos + 1].t === 'op' && ['=', '+=', '-=', '*=', '/='].includes(toks[pos + 1].v)) {
      const name = next().v;
      const op = next().v;
      const expr = parseOr();
      return { k: 'assign', name, op, expr };
    }
    return parseOr();
  }

  function parseOr() {
    let left = parseAnd();
    while (peek() && peek().t === 'op' && (peek().v === '|' || peek().v === '||')) {
      next();
      left = { k: 'bin', op: '|', l: left, r: parseAnd() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseCmp();
    while (peek() && peek().t === 'op' && (peek().v === '&' || peek().v === '&&')) {
      next();
      left = { k: 'bin', op: '&', l: left, r: parseCmp() };
    }
    return left;
  }

  function parseCmp() {
    let left = parseAdd();
    while (peek() && peek().t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(peek().v)) {
      const op = next().v;
      left = { k: 'bin', op, l: left, r: parseAdd() };
    }
    return left;
  }

  function parseAdd() {
    let left = parseMul();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = next().v;
      left = { k: 'bin', op, l: left, r: parseMul() };
    }
    return left;
  }

  function parseMul() {
    let left = parsePow();
    while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) {
      const op = next().v;
      left = { k: 'bin', op, l: left, r: parsePow() };
    }
    return left;
  }

  function parsePow() {
    let left = parseUnary();
    while (peek() && peek().t === 'op' && peek().v === '^') {
      next();
      left = { k: 'bin', op: '^', l: left, r: parseUnary() };
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().t === 'op' && (peek().v === '-' || peek().v === '+' || peek().v === '!')) {
      const op = next().v;
      return { k: 'un', op, v: parseUnary() };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tk = peek();
    if (!tk) return { k: 'num', v: 0 };
    if (tk.t === 'num') { next(); return { k: 'num', v: tk.v }; }
    if (tk.t === 'op' && tk.v === '(') {
      next();
      const inner = parseOr();
      if (peek() && peek().t === 'op' && peek().v === ')') next();
      return inner;
    }
    if (tk.t === 'id') {
      const name = next().v;
      if (peek() && peek().t === 'op' && peek().v === '(') {
        next();
        const args = [];
        if (!(peek() && peek().t === 'op' && peek().v === ')')) {
          while (peek()) {
            args.push(parseStmt());
            if (peek() && peek().t === 'op' && peek().v === ',') { next(); continue; }
            break;
          }
        }
        if (peek() && peek().t === 'op' && peek().v === ')') next();
        return { k: 'call', name, args };
      }
      return { k: 'var', name };
    }
    next();
    return { k: 'num', v: 0 };
  }

  const stmts = [];
  let guard = 0;
  while (pos < toks.length && guard++ < 400) {
    const prevPos = pos;
    const st = parseStmt();
    if (st) stmts.push(st);
    while (peek() && peek().t === 'op' && peek().v === ';') next();
    if (pos === prevPos) pos++;
  }
  return stmts.length > 0 ? stmts : null;
}

function evalEelNode(node, env) {
  if (!node) return 0;
  switch (node.k) {
    case 'num': return node.v;
    case 'var': return env[node.name] ?? 0;
    case 'assign': {
      let val = evalEelNode(node.expr, env);
      if (!Number.isFinite(val)) val = 0;
      if (node.op === '+=') val = (env[node.name] ?? 0) + val;
      else if (node.op === '-=') val = (env[node.name] ?? 0) - val;
      else if (node.op === '*=') val = (env[node.name] ?? 0) * val;
      else if (node.op === '/=') val = val === 0 ? 0 : (env[node.name] ?? 0) / val;
      if (!Number.isFinite(val)) val = 0;
      env[node.name] = val;
      return val;
    }
    case 'un': {
      const v = evalEelNode(node.v, env);
      if (node.op === '-') return -v;
      if (node.op === '!') return Math.abs(v) < 1e-6 ? 1 : 0;
      return v;
    }
    case 'bin': {
      const l = evalEelNode(node.l, env);
      const r = evalEelNode(node.r, env);
      let res = 0;
      switch (node.op) {
        case '+': res = l + r; break;
        case '-': res = l - r; break;
        case '*': res = l * r; break;
        case '/': res = Math.abs(r) < 1e-9 ? 0 : l / r; break;
        case '%': res = Math.abs(r) < 1e-9 ? 0 : l % r; break;
        case '^': res = Math.pow(l, r); break;
        case '==': res = Math.abs(l - r) < 1e-6 ? 1 : 0; break;
        case '!=': res = Math.abs(l - r) >= 1e-6 ? 1 : 0; break;
        case '<': res = l < r ? 1 : 0; break;
        case '<=': res = l <= r ? 1 : 0; break;
        case '>': res = l > r ? 1 : 0; break;
        case '>=': res = l >= r ? 1 : 0; break;
        case '&': res = (Math.abs(l) >= 1e-6 && Math.abs(r) >= 1e-6) ? 1 : 0; break;
        case '|': res = (Math.abs(l) >= 1e-6 || Math.abs(r) >= 1e-6) ? 1 : 0; break;
      }
      return Number.isFinite(res) ? res : 0;
    }
    case 'call': {
      if (node.name === 'if') {
        const cond = evalEelNode(node.args[0], env);
        return Math.abs(cond) >= 1e-6 ? evalEelNode(node.args[1], env) : evalEelNode(node.args[2], env);
      }
      const fn = EEL_FNS[node.name];
      if (!fn) return 0;
      const a0 = node.args.length > 0 ? evalEelNode(node.args[0], env) : 0;
      const a1 = node.args.length > 1 ? evalEelNode(node.args[1], env) : 0;
      const out = fn(a0, a1);
      return Number.isFinite(out) ? out : 0;
    }
  }
  return 0;
}

function runEelBlock(stmts, env) {
  if (!stmts) return;
  for (let i = 0; i < stmts.length; i++) {
    evalEelNode(stmts[i], env);
  }
}

function collectNumberedLines(raw, prefix) {
  const entries = [];
  for (const [k, v] of Object.entries(raw)) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length);
    if (!/^\d+$/.test(rest)) continue;
    entries.push([parseInt(rest, 10), v]);
  }
  if (entries.length === 0) return '';
  entries.sort((a, b) => a[0] - b[0]);
  return entries.map((e) => e[1]).join('\n');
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

  const perFrameInitSrc = collectNumberedLines(raw, 'per_frame_init_');
  const perFrameSrc = collectNumberedLines(raw, 'per_frame_');
  const perPixelSrc = collectNumberedLines(raw, 'per_pixel_').toLowerCase();

  // Detect dominant per_pixel warp archetype (71% of classic MilkDrop2 presets!)
  let perPixelWarp = 'none';
  if (perPixelSrc) {
    if (/\bang\b/.test(perPixelSrc) && (/\brot\b/.test(perPixelSrc) || /\bsin\b/.test(perPixelSrc))) perPixelWarp = 'swirl';
    else if (/\bsin\s*\([^)]*\b(x|y)\b/.test(perPixelSrc) || /\bcos\s*\([^)]*\b(x|y)\b/.test(perPixelSrc)) perPixelWarp = 'liquid';
    else if (/\brad\b/.test(perPixelSrc) && /\bzoom\b/.test(perPixelSrc)) perPixelWarp = 'ripple';
    else if (/\bdx\b|\bdy\b/.test(perPixelSrc)) perPixelWarp = 'melt';
  }

  const shapes = [];
  for (let i = 0; i < 4; i++) {
    const p = `shapecode_${i}_`;
    if (parseInt(raw[p + 'enabled'] || '0', 10) === 1) {
      const shPerFrameSrc = collectNumberedLines(raw, `shape_${i}_per_frame`);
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
        additive: parseInt(raw[p + 'additive'] || '0', 10) === 1,
        textured: parseInt(raw[p + 'textured'] || '0', 10) === 1,
        texZoom: clampNum(raw[p + 'tex_zoom'], 0.2, 4.0, 1.0),
        texAng: clampNum(raw[p + 'tex_ang'], -6.28, 6.28, 0),
        perFrameAst: compileEelBlock(shPerFrameSrc)
      });
    }
  }

  const waves = [];
  for (let i = 0; i < 4; i++) {
    const p = `wavecode_${i}_`;
    if (parseInt(raw[p + 'enabled'] || '0', 10) === 1) {
      const wvPerFrameSrc = collectNumberedLines(raw, `wave_${i}_per_frame`);
      const wvPerPointSrc = collectNumberedLines(raw, `wave_${i}_per_point`);
      waves.push({
        samples: Math.max(16, Math.min(128, parseInt(raw[p + 'samples'] || '64', 10) || 64)),
        r: clampNum(raw[p + 'r'], 0, 1, 0.4),
        g: clampNum(raw[p + 'g'], 0, 1, 0.8),
        b: clampNum(raw[p + 'b'], 0, 1, 1),
        a: clampNum(raw[p + 'a'], 0, 1, 0.85),
        dots: parseInt(raw[p + 'bUseDots'] || '0', 10) === 1,
        thick: parseInt(raw[p + 'bDrawThick'] || '0', 10) === 1,
        additive: parseInt(raw[p + 'bAdditive'] || '1', 10) === 1,
        spectrum: parseInt(raw[p + 'bSpectrum'] || '0', 10) === 1,
        scaling: clampNum(raw[p + 'scaling'], 0.2, 4.0, 1.0),
        perFrameAst: compileEelBlock(wvPerFrameSrc),
        perPointAst: compileEelBlock(wvPerPointSrc)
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
    modWaveAlpha: parseInt(raw.bModWaveAlphaByVolume || '0', 10) === 1,
    maxWaveColor: parseInt(raw.bMaximizeWaveColor || '0', 10) === 1,
    darkenCenter: parseInt(raw.bDarkenCenter || '0', 10) === 1,
    darkenFilter: parseInt(raw.bDarken || '0', 10) === 1,
    brightenFilter: parseInt(raw.bBrighten || '0', 10) === 1,
    invertFilter: parseInt(raw.bInvert || '0', 10) === 1,
    obSize: clampNum(raw.ob_size, 0, 0.06, 0),
    obR: clampNum(raw.ob_r, 0, 1, 0),
    obG: clampNum(raw.ob_g, 0, 1, 0),
    obB: clampNum(raw.ob_b, 0, 1, 0),
    obA: clampNum(raw.ob_a, 0, 1, 0),
    ibSize: clampNum(raw.ib_size, 0, 0.06, 0),
    ibR: clampNum(raw.ib_r, 0, 1, 0),
    ibG: clampNum(raw.ib_g, 0, 1, 0),
    ibB: clampNum(raw.ib_b, 0, 1, 0),
    ibA: clampNum(raw.ib_a, 0, 1, 0),
    mvX: clampNum(raw.mv_x, 1, 48, 12),
    mvY: clampNum(raw.mv_y, 1, 36, 9),
    mvDx: clampNum(raw.mv_dx, -1, 1, 0),
    mvDy: clampNum(raw.mv_dy, -1, 1, 0),
    mvL: clampNum(raw.mv_l, 0, 5, 0.9),
    mvR: clampNum(raw.mv_r, 0, 1, 1),
    mvG: clampNum(raw.mv_g, 0, 1, 1),
    mvB: clampNum(raw.mv_b, 0, 1, 1),
    mvA: clampNum(raw.mv_a, 0, 1, 0),
    perFrameInitAst: compileEelBlock(perFrameInitSrc),
    perFrameAst: compileEelBlock(perFrameSrc),
    perPixelWarp,
    _eelEnv: null,
    _eelInited: false,
    _frameCount: 0,
    shapes,
    waves,
    silhouette: (raw.sSilhouette || '').toLowerCase().trim(),
    silhouetteLayer: parseInt(raw.bSilhouette ?? '0', 10) === 1,
    silhouetteType: (raw.sSilhouetteType || 'anime_alluring').toLowerCase().trim(),
    silhouetteScale: clampNum(raw.fSilhouetteScale, 0.35, 2.2, 1.0),
    silhouetteGlow: clampNum(raw.fSilhouetteGlow, 0.0, 2.0, 0.85),
    silhouetteAudioReact: clampNum(raw.fSilhouetteAudioReact, 0.0, 1.5, 0.45),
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
    symmetry: (raw.sSymmetry || 'none').toLowerCase().trim(),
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
    mandala: parseInt(raw.bMandala ?? '0', 10) === 1,
    mandalaFolds: Math.max(4, Math.min(16, parseInt(raw.nMandalaFolds || '8', 10) || 8)),
    butterfly: parseInt(raw.bButterfly ?? '0', 10) === 1,
    spirograph: parseInt(raw.bSpirograph ?? '0', 10) === 1,
    tunnelRings: parseInt(raw.bTunnelRings ?? '0', 10) === 1,
    plasma: parseInt(raw.bPlasma ?? '0', 10) === 1,
    sacredGeo: parseInt(raw.bSacredGeo ?? '0', 10) === 1,
    shockwave: parseInt(raw.bShockwave ?? '0', 10) === 1,
    orbitOrbs: parseInt(raw.bOrbitOrbs ?? '0', 10) === 1,
    orbCount: Math.max(2, Math.min(8, parseInt(raw.nOrbCount || '3', 10) || 3)),
    dnaHelix: parseInt(raw.bDNAHelix ?? '0', 10) === 1,
    blackHole: parseInt(raw.bBlackHole ?? '0', 10) === 1,
    goldenSpiral: parseInt(raw.bGoldenSpiral ?? '0', 10) === 1,
    galaxy: parseInt(raw.bGalaxy ?? '0', 10) === 1,
    wormhole: parseInt(raw.bWormhole ?? '0', 10) === 1,
    fractal: parseInt(raw.bFractal ?? '0', 10) === 1,
    metaballs: parseInt(raw.bMetaballs ?? '0', 10) === 1,
    fireworks: parseInt(raw.bFireworks ?? '0', 10) === 1,
    flame: parseInt(raw.bFlame ?? '0', 10) === 1,
    flowField: parseInt(raw.bFlowField ?? '0', 10) === 1,
    plexus: parseInt(raw.bPlexus ?? '0', 10) === 1,
    magField: parseInt(raw.bMagField ?? '0', 10) === 1,
    attractor: parseInt(raw.bAttractor ?? '0', 10) === 1,
    tesseract: parseInt(raw.bTesseract ?? '0', 10) === 1,
    infinityMirror: parseInt(raw.bInfinityMirror ?? '0', 10) === 1,
    caustics: parseInt(raw.bCaustics ?? '0', 10) === 1,
    tesla: parseInt(raw.bTesla ?? '0', 10) === 1,
    magicCircle: parseInt(raw.bMagicCircle ?? '0', 10) === 1,
    fog: parseInt(raw.bFog ?? '0', 10) === 1,
    liquidDrip: parseInt(raw.bLiquidDrip ?? '0', 10) === 1,
    liquidWave: parseInt(raw.bLiquidWave ?? '0', 10) === 1,
    text: (raw.sText || '').trim(),
    textSize: clampNum(raw.fTextSize, 0.4, 2.6, 1.0),
    textY: clampNum(raw.fTextY, 0.1, 0.9, 0.34),
    textAnim: (raw.sTextAnim || 'float').toLowerCase().trim(),
    textStyle: (raw.sTextStyle || 'neon').toLowerCase().trim(),
    scanlines: parseInt(raw.bScanlines ?? '0', 10) === 1,
    chromatic: parseInt(raw.bChromatic ?? '0', 10) === 1,
    bloom: parseInt(raw.bBloom ?? '0', 10) === 1,
    pixelate: parseInt(raw.bPixelate ?? '0', 10) === 1,
    solarize: parseInt(raw.bSolarize ?? '0', 10) === 1,
    includeMilkWaves: parseInt(raw.bIncludeMilkWaves ?? '0', 10) === 1,
    layerOrder: (raw.sLayerOrder || '').split(',').map((s) => s.trim()).filter(Boolean),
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
      raw.sImageScene || raw.sParticles || raw.sPalette || raw.sFeedback || raw.sLayerOrder || raw.sSymmetry ||
      parseInt(raw.bNebula || '0', 10) === 1 || parseInt(raw.bStarfield || '0', 10) === 1 ||
      parseInt(raw.bHorizon || '0', 10) === 1 || parseInt(raw.bRunway || '0', 10) === 1 ||
      parseInt(raw.bHalo || '0', 10) === 1 || parseInt(raw.bImageRays || '0', 10) === 1 ||
      parseInt(raw.bLasers || '0', 10) === 1 || parseInt(raw.bImageAurora || '0', 10) === 1 ||
      parseInt(raw.bWingSilk || '0', 10) === 1 || parseInt(raw.bFootRipple || '0', 10) === 1 ||
      parseInt(raw.bLightning || '0', 10) === 1 || parseInt(raw.bRingEq || '0', 10) === 1 ||
      parseInt(raw.bMirrorFloor || '0', 10) === 1 || parseInt(raw.bRetroSun || '0', 10) === 1 ||
      parseInt(raw.bRetroMountains || '0', 10) === 1 || parseInt(raw.bRetroWave || '0', 10) === 1 ||
      parseInt(raw.bRetroBars || '0', 10) === 1 || parseInt(raw.bMatrix || '0', 10) === 1 ||
      parseInt(raw.bMandala || '0', 10) === 1 || parseInt(raw.bButterfly || '0', 10) === 1 ||
      parseInt(raw.bSpirograph || '0', 10) === 1 || parseInt(raw.bTunnelRings || '0', 10) === 1 ||
      parseInt(raw.bPlasma || '0', 10) === 1 || parseInt(raw.bSacredGeo || '0', 10) === 1 ||
      parseInt(raw.bShockwave || '0', 10) === 1 || parseInt(raw.bOrbitOrbs || '0', 10) === 1 ||
      parseInt(raw.bDNAHelix || '0', 10) === 1 || parseInt(raw.bBlackHole || '0', 10) === 1 ||
      parseInt(raw.bGoldenSpiral || '0', 10) === 1 || parseInt(raw.bGalaxy || '0', 10) === 1 ||
      parseInt(raw.bWormhole || '0', 10) === 1 || parseInt(raw.bFractal || '0', 10) === 1 ||
      parseInt(raw.bMetaballs || '0', 10) === 1 || parseInt(raw.bFireworks || '0', 10) === 1 ||
      parseInt(raw.bFlame || '0', 10) === 1 || parseInt(raw.bFlowField || '0', 10) === 1 ||
      parseInt(raw.bPlexus || '0', 10) === 1 || parseInt(raw.bMagField || '0', 10) === 1 ||
      parseInt(raw.bAttractor || '0', 10) === 1 || parseInt(raw.bTesseract || '0', 10) === 1 ||
      parseInt(raw.bInfinityMirror || '0', 10) === 1 || parseInt(raw.bCaustics || '0', 10) === 1 ||
      parseInt(raw.bTesla || '0', 10) === 1 || parseInt(raw.bMagicCircle || '0', 10) === 1 ||
      parseInt(raw.bFog || '0', 10) === 1 || parseInt(raw.bLiquidDrip || '0', 10) === 1 ||
      parseInt(raw.bLiquidWave || '0', 10) === 1 || parseInt(raw.bSilhouette || '0', 10) === 1 || !!raw.sText ||
      parseInt(raw.bScanlines || '0', 10) === 1 || parseInt(raw.bChromatic || '0', 10) === 1 ||
      parseInt(raw.bBloom || '0', 10) === 1 || parseInt(raw.bPixelate || '0', 10) === 1 ||
      parseInt(raw.bSolarize || '0', 10) === 1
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
let milkShockwaves = [];
let milkButterflies = [];
let milkNotes = [];
let milkComets = [];
let milkFireworks = [];
let milkFlameWisps = [];
let milkFlowAgents = [];
let milkPlexusNodes = [];
let milkLorenzTrail = [];
let milkLorenzPos = { x: 0.1, y: 0, z: 0 };
let milkFogPuffs = [];
let milkDrips = [];
let milkFxCanvas = null;
let milkFxCtx = null;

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

function spawnMilkButterfly(randomPos = false) {
  const fromLeft = Math.random() < 0.5;
  return {
    x: randomPos ? Math.random() : (fromLeft ? -0.08 : 1.08),
    y: 0.15 + Math.random() * 0.70,
    vx: (fromLeft ? 1 : -1) * (0.0022 + Math.random() * 0.0028),
    vy: (Math.random() - 0.5) * 0.0015,
    flapPhase: Math.random() * Math.PI * 2,
    flapSpeed: 0.18 + Math.random() * 0.14,
    size: 5.5 + Math.random() * 5.0,
    hueOff: Math.floor(Math.random() * 120) - 60
  };
}

function spawnMilkNote(randomPos = false) {
  const glyphs = ['♪', '♫', '♬', '♩'];
  return {
    x: 0.08 + Math.random() * 0.84,
    y: randomPos ? Math.random() : (1.04 + Math.random() * 0.12),
    vy: 0.0016 + Math.random() * 0.0024,
    phase: Math.random() * Math.PI * 2,
    size: 9 + Math.random() * 6,
    glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
    hueOff: (Math.random() - 0.5) * 100
  };
}

function spawnMilkComet() {
  const angle = (Math.random() * 0.5 + 0.18) * Math.PI;
  return {
    x: Math.random() * 1.15,
    y: -0.08 - Math.random() * 0.25,
    vx: -Math.cos(angle) * (0.012 + Math.random() * 0.014),
    vy: Math.sin(angle) * (0.010 + Math.random() * 0.014),
    len: 26 + Math.random() * 34,
    hueOff: (Math.random() - 0.5) * 90,
    life: 1.0
  };
}

function drawModularStageLayers(bufCtx, bw, bh, cx, cy, imgX, imgY, footY, drawW, drawH, unit, p, pal, freqData, timeData, bass, mid, treble, t, kick, corsSilent, onlyKey = null) {
  const goldHue = pal.primaryHue;
  const moodHue = pal.secondaryHue;
  const haloCenterY = imgY - drawH * 0.08;
  const match = (k) => !onlyKey || onlyKey === k;

  // 1. Nebula clouds
  if (p.nebula && match('bNebula')) {
    drawWarpNebula(bufCtx, bw, bh, cx, cy, bass, kick, moodHue, t * 0.8);
  }

  // 2. Horizon + Celestial Backlight Glow
  if (p.horizon && match('bHorizon')) {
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
  if (p.starfield && match('bStarfield')) {
    drawWarpStarfield(bufCtx, bw, bh, cx, cy, bass, treble, kick, 0.85, true, moodHue);
  }

  // 3b. Retro 80s Outrun Sliced Sunset Sun
  const retroHorizonY = p.retroSun || p.retroMountains ? Math.min(footY, bh * 0.62) : footY;
  if (p.retroSun && match('bRetroSun')) {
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
  if (p.retroMountains && match('bRetroMountains')) {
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
  if (p.matrix && match('bMatrix')) {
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
  if (p.runway && match('bRunway')) {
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
  if (p.imageRays && match('bImageRays')) {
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
  if (p.lasers && match('bLasers')) {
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
  if (p.halo && match('bHalo')) {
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
  if (p.ringEq && match('bRingEq')) {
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
  if (p.imageAurora && match('bImageAurora')) {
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
  if (p.wingSilk && match('bWingSilk')) {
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
  if (p.lightning && match('bLightning')) {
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
  if (p.footRipple && match('bFootRipple')) {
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
  if (p.retroWave && match('bRetroWave')) {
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
  if (p.retroBars && match('bRetroBars')) {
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

  // 15. Sacred Rotating Lotus Mandala (bMandala=1, nMandalaFolds=4..16)
  if (p.mandala && match('bMandala')) {
    const folds = p.mandalaFolds || 8;
    const step = (Math.PI * 2) / folds;
    const baseR = unit * (0.34 + bass * 0.05 + kick * 0.04);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);

    // Outer lotus petals
    bufCtx.save();
    bufCtx.rotate(t * 0.22);
    for (let i = 0; i < folds; i++) {
      bufCtx.save();
      bufCtx.rotate(i * step);
      const h = (goldHue + (i / folds) * 85) % 360;
      const rOut = baseR * (0.95 + Math.sin(t * 2.2 + i) * 0.06);
      bufCtx.beginPath();
      bufCtx.moveTo(0, 0);
      bufCtx.bezierCurveTo(rOut * 0.34, -rOut * 0.42, rOut * 0.38, -rOut * 0.85, 0, -rOut);
      bufCtx.bezierCurveTo(-rOut * 0.38, -rOut * 0.85, -rOut * 0.34, -rOut * 0.42, 0, 0);
      bufCtx.strokeStyle = `hsla(${h}, 95%, 70%, ${(0.68 + mid * 0.25).toFixed(2)})`;
      bufCtx.fillStyle = `hsla(${h}, 90%, 58%, ${(0.10 + bass * 0.08).toFixed(2)})`;
      bufCtx.lineWidth = 1.45;
      bufCtx.fill();
      bufCtx.stroke();

      // Ornate diamond jewel tip
      bufCtx.fillStyle = `hsla(${(h + 45) % 360}, 100%, 84%, 0.85)`;
      bufCtx.beginPath();
      bufCtx.arc(0, -rOut * 0.86, 2.1 + treble * 1.4, 0, Math.PI * 2);
      bufCtx.fill();
      bufCtx.restore();
    }
    bufCtx.restore();

    // Inner counter-rotating sacred star rosette
    bufCtx.save();
    bufCtx.rotate(-t * 0.34);
    const rIn = baseR * 0.54;
    bufCtx.beginPath();
    for (let i = 0; i <= folds * 2; i++) {
      const a = (i / (folds * 2)) * Math.PI * 2;
      const rad = (i % 2 === 0 ? rIn : rIn * 0.46) * (1 + kick * 0.14);
      if (i === 0) bufCtx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else bufCtx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    bufCtx.closePath();
    bufCtx.strokeStyle = `hsla(${moodHue}, 96%, 76%, 0.82)`;
    bufCtx.lineWidth = 1.5;
    bufCtx.stroke();

    // Sacred dotted perimeter ring
    bufCtx.strokeStyle = `hsla(${goldHue}, 95%, 78%, 0.46)`;
    bufCtx.lineWidth = 1.1;
    bufCtx.beginPath();
    bufCtx.arc(0, 0, baseR * 1.06, 0, Math.PI * 2);
    bufCtx.stroke();
    bufCtx.restore();
    bufCtx.restore();
  }

  // 16. Delicate Fine-Line Heart Butterfly Wings (bButterfly=1)
  if (p.butterfly && match('bButterfly')) {
    const s = unit * (0.37 + bass * 0.032 + kick * 0.024);
    const flapX = 0.85 + 0.15 * Math.sin(t * 2.15 + bass * 0.55);
    const breatheY = 1 + Math.sin(t * 1.45) * 0.025;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy + unit * 0.02);
    bufCtx.scale(flapX, breatheY);
    bufCtx.lineCap = 'round';
    bufCtx.lineJoin = 'round';

    // 3 nested ultra-fine silky Heart-Wing contours + delicate inner wing filigree veins
    const layers = [
      { sc: 1.00, hue: goldHue, alpha: 0.86, lw: 1.15 },
      { sc: 0.84, hue: moodHue, alpha: 0.64, lw: 0.85 },
      { sc: 0.66, hue: (goldHue + 28) % 360, alpha: 0.48, lw: 0.70 }
    ];

    for (const dir of [-1, 1]) {
      layers.forEach((ly, idx) => {
        const w = s * ly.sc;
        const lift = Math.sin(t * 2.15 + idx * 0.6) * (w * 0.045);

        // Outer heart-shaped upper-to-lower sweeping butterfly wing
        bufCtx.beginPath();
        // Top heart cleft
        bufCtx.moveTo(0, -w * 0.34);
        // Sweeping upper butterfly wing forming top arch of the heart
        bufCtx.bezierCurveTo(
          dir * w * 0.44, -w * (0.98 + lift * 0.01),
          dir * w * 1.18, -w * 0.46 + lift,
          dir * w * 0.86, w * 0.08
        );
        // Delicate scalloped indentation between upper & lower butterfly wing, tapering to bottom heart tip
        bufCtx.bezierCurveTo(
          dir * w * 0.72, w * 0.34,
          dir * w * 0.34, w * 0.56,
          0, w * 0.84
        );
        bufCtx.strokeStyle = `hsla(${ly.hue}, 96%, 76%, ${(ly.alpha * (0.85 + mid * 0.15)).toFixed(2)})`;
        bufCtx.lineWidth = ly.lw;
        bufCtx.stroke();

        // Fine filigree butterfly wing-vein arcs radiating gently from the heart center
        if (idx === 0) {
          bufCtx.strokeStyle = `hsla(${moodHue}, 95%, 78%, ${(0.38 + treble * 0.22).toFixed(2)})`;
          bufCtx.lineWidth = 0.75;
          bufCtx.beginPath();
          bufCtx.moveTo(0, -w * 0.10);
          bufCtx.quadraticCurveTo(dir * w * 0.48, -w * 0.52, dir * w * 0.76, -w * 0.22 + lift);
          bufCtx.moveTo(0, 0);
          bufCtx.quadraticCurveTo(dir * w * 0.46, w * 0.02, dir * w * 0.66, w * 0.22);
          bufCtx.moveTo(0, w * 0.14);
          bufCtx.quadraticCurveTo(dir * w * 0.34, w * 0.34, dir * w * 0.26, w * 0.56);
          bufCtx.stroke();

          // Tiny glowing pearl dot on outer upper wing tip
          const tx = dir * w * 0.86;
          const ty = -w * 0.24 + lift;
          bufCtx.fillStyle = `rgba(255, 255, 255, ${(0.72 + treble * 0.26).toFixed(2)})`;
          bufCtx.beginPath();
          bufCtx.arc(tx, ty, 1.5 + kick * 1.2, 0, Math.PI * 2);
          bufCtx.fill();
        }
      });

      // Ultra-delicate curving butterfly antennae rising softly from heart cleft
      bufCtx.strokeStyle = `hsla(${goldHue}, 98%, 84%, 0.62)`;
      bufCtx.lineWidth = 0.75;
      bufCtx.beginPath();
      bufCtx.moveTo(0, -s * 0.34);
      bufCtx.quadraticCurveTo(dir * s * 0.10, -s * 0.56, dir * s * 0.20, -s * 0.62 + Math.sin(t * 2.4) * 2.5);
      bufCtx.stroke();
    }

    // Soft gossamer luminous glow at heart core
    const coreG = bufCtx.createRadialGradient(0, -s * 0.05, 1, 0, -s * 0.05, s * 0.52);
    coreG.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    coreG.addColorStop(0.42, `hsla(${goldHue}, 96%, 72%, 0.22)`);
    coreG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = coreG;
    bufCtx.beginPath();
    bufCtx.arc(0, -s * 0.05, s * 0.52, 0, Math.PI * 2);
    bufCtx.fill();
    bufCtx.restore();
  }

  // 17. Hypnotic Spirograph / Lissajous Silk Lace (bSpirograph=1)
  if (p.spirograph && match('bSpirograph')) {
    const R = unit * (0.34 + bass * 0.04);
    const k = 3 + Math.sin(t * 0.25) * 1.5;
    const pts = 160;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);
    bufCtx.rotate(t * 0.18);
    for (let layer = 0; layer < 2; layer++) {
      const h = layer === 0 ? moodHue : goldHue;
      const ratio = layer === 0 ? k : (k + 2.0);
      bufCtx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 4;
        const x = R * (0.64 * Math.cos(a) + 0.36 * Math.cos(ratio * a + t * (1.2 + layer * 0.6)));
        const y = R * (0.64 * Math.sin(a) - 0.36 * Math.sin(ratio * a + t * (1.2 + layer * 0.6)));
        if (i === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.strokeStyle = `hsla(${h}, 95%, 68%, ${(0.58 + mid * 0.28).toFixed(2)})`;
      bufCtx.lineWidth = 1.35 + kick * 0.8;
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 18. 3D Infinite Portal Tunnel Rings (bTunnelRings=1)
  if (p.tunnelRings && match('bTunnelRings')) {
    const ringCount = 10;
    const scroll = (t * 0.55 * (p.particleSpeed || 1.0)) % 1;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < ringCount; i++) {
      const z = (i + scroll) / ringCount;
      const persp = z * z;
      const rx = bw * (0.04 + persp * 0.62) * (1 + kick * 0.06);
      const ry = bh * (0.04 + persp * 0.62) * (1 + kick * 0.06);
      const tx = cx + Math.sin(t * 0.9 - z * 2.4) * bw * 0.10 * (1 - z);
      const ty = cy + Math.cos(t * 0.7 - z * 2.1) * bh * 0.08 * (1 - z);
      const alpha = Math.sin(z * Math.PI) * (0.68 + bass * 0.26);
      const h = (goldHue + z * 150) % 360;
      const sides = 6;

      bufCtx.save();
      bufCtx.translate(tx, ty);
      bufCtx.rotate(t * 0.35 + z * 1.4);
      bufCtx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const px = Math.cos(a) * rx;
        const py = Math.sin(a) * ry;
        if (s === 0) bufCtx.moveTo(px, py);
        else bufCtx.lineTo(px, py);
      }
      bufCtx.closePath();
      bufCtx.strokeStyle = `hsla(${h}, 96%, 68%, ${alpha.toFixed(2)})`;
      bufCtx.lineWidth = 1.0 + persp * 2.2;
      bufCtx.stroke();
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 19. Liquid Aurora Plasma Interference Currents (bPlasma=1)
  if (p.plasma && match('bPlasma')) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 5; i++) {
      const px = cx + Math.sin(t * (0.62 + i * 0.17) + i * 1.4) * bw * 0.34;
      const py = cy + Math.cos(t * (0.51 + i * 0.19) + i * 2.1) * bh * 0.32;
      const rad = unit * (0.34 + 0.14 * Math.sin(t * 1.3 + i) + bass * 0.12);
      const h = (i % 2 === 0 ? goldHue : moodHue) + i * 24;
      const g = bufCtx.createRadialGradient(px, py, 2, px, py, rad);
      g.addColorStop(0, `hsla(${h % 360}, 96%, 64%, ${(0.34 + mid * 0.18).toFixed(2)})`);
      g.addColorStop(0.55, `hsla(${(h + 40) % 360}, 92%, 52%, 0.14)`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(px, py, rad, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 20. Sacred Geometry — Flower of Life & Rotating Merkaba Star (bSacredGeo=1)
  if (p.sacredGeo && match('bSacredGeo')) {
    const r = unit * (0.165 + bass * 0.02 + kick * 0.018);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);
    bufCtx.rotate(t * 0.15);

    bufCtx.strokeStyle = `hsla(${goldHue}, 94%, 74%, ${(0.56 + mid * 0.25).toFixed(2)})`;
    bufCtx.lineWidth = 1.2;
    // Center circle + 6 surrounding Flower of Life circles
    bufCtx.beginPath();
    bufCtx.arc(0, 0, r, 0, Math.PI * 2);
    bufCtx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      bufCtx.beginPath();
      bufCtx.arc(Math.cos(a) * r, Math.sin(a) * r, r, 0, Math.PI * 2);
      bufCtx.stroke();
    }
    // Outer bounding ring
    bufCtx.strokeStyle = `hsla(${moodHue}, 94%, 72%, 0.65)`;
    bufCtx.lineWidth = 1.4;
    bufCtx.beginPath();
    bufCtx.arc(0, 0, r * 2, 0, Math.PI * 2);
    bufCtx.stroke();

    // Dual counter-rotating Merkaba triangles
    for (let dir of [-1, 1]) {
      bufCtx.save();
      bufCtx.rotate(dir * t * 0.22 + (dir === 1 ? Math.PI : 0));
      bufCtx.beginPath();
      for (let v = 0; v <= 3; v++) {
        const a = (v / 3) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r * 1.92;
        const y = Math.sin(a) * r * 1.92;
        if (v === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.strokeStyle = `hsla(${dir === 1 ? goldHue : moodHue}, 98%, 76%, ${(0.68 + treble * 0.22).toFixed(2)})`;
      bufCtx.lineWidth = 1.5;
      bufCtx.stroke();
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 21. Audio Beat Shockwave Pulse Rings (bShockwave=1)
  if (p.shockwave && match('bShockwave')) {
    if (kick > 0.36 && milkShockwaves.length < 5 && (milkShockwaves.length === 0 || milkShockwaves[milkShockwaves.length - 1].r > 0.14)) {
      milkShockwaves.push({ r: 0.04, alpha: 0.85 + kick * 0.15, hue: Math.random() < 0.5 ? goldHue : moodHue, w: 2.6 + kick * 2.0 });
    }
    if (milkShockwaves.length > 0) {
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      for (let i = milkShockwaves.length - 1; i >= 0; i--) {
        const sw = milkShockwaves[i];
        sw.r += 0.016 + bass * 0.012;
        sw.alpha *= 0.945;
        if (sw.alpha < 0.03 || sw.r > 0.88) { milkShockwaves.splice(i, 1); continue; }
        bufCtx.strokeStyle = `hsla(${sw.hue}, 96%, 72%, ${sw.alpha.toFixed(2)})`;
        bufCtx.lineWidth = Math.max(0.8, sw.w * sw.alpha);
        bufCtx.beginPath();
        bufCtx.arc(cx, cy, unit * sw.r, 0, Math.PI * 2);
        bufCtx.stroke();
      }
      bufCtx.restore();
    }
  }

  // 22. Elemental Orbiting Flame Orbs (bOrbitOrbs=1, nOrbCount=2..8 — 3 = Invoker Quas/Wex/Exort!)
  if (p.orbitOrbs && match('bOrbitOrbs')) {
    const count = p.orbCount || 3;
    const spd = p.particleSpeed || 1.0;
    const rx = unit * (0.33 + mid * 0.035);
    const ry = unit * (0.16 + bass * 0.025);
    // Quas (Ice Cyan 196), Wex (Arcane Violet 288), Exort (Solar Fire 24)
    const elementalHues = [196, 288, 24, 148, 336, 52, 220, 10];
    const outerHues = [214, 312, 8, 175, 355, 36, 248, 350];
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';

    for (let i = 0; i < count; i++) {
      const a = t * 0.95 * spd + (i / count) * Math.PI * 2;
      const tilt = count === 3 ? 0.08 : (i % 2 === 0 ? 0.22 : -0.22);
      const bobY = Math.sin(t * 2.4 * spd + i * 2.1) * (unit * 0.022);
      const ox = Math.cos(a) * rx;
      const oy = Math.sin(a) * ry;
      const px = cx + ox * Math.cos(tilt) - oy * Math.sin(tilt);
      const py = cy - unit * 0.04 + ox * Math.sin(tilt) + oy * Math.cos(tilt) + bobY;
      const depth = 0.78 + 0.22 * Math.sin(a);
      const rOrb = (8.8 + bass * 3.8 + kick * 2.4) * (unit / 230) * depth;
      const orbHue = count === 3 ? elementalHues[i] : ((goldHue + (i / count) * 240) % 360);
      const rimHue = count === 3 ? outerHues[i] : ((orbHue + 22) % 360);

      // Subtle orbiting luminous tail behind the orb's path
      for (let tr = 1; tr <= 6; tr++) {
        const ta = a - tr * 0.095;
        const tox = Math.cos(ta) * rx;
        const toy = Math.sin(ta) * ry;
        const tpx = cx + tox * Math.cos(tilt) - toy * Math.sin(tilt);
        const tpy = cy - unit * 0.04 + tox * Math.sin(tilt) + toy * Math.cos(tilt) + bobY;
        bufCtx.fillStyle = `hsla(${orbHue}, 98%, 68%, ${((1 - tr / 7) * 0.34).toFixed(2)})`;
        bufCtx.beginPath();
        bufCtx.arc(tpx, tpy, Math.max(1.2, rOrb * (1 - tr / 8)), 0, Math.PI * 2);
        bufCtx.fill();
      }

      // Rising flickering elemental flame tail directly above each orb
      const tailH = rOrb * (3.1 + bass * 1.1 + mid * 0.6 + Math.sin(t * 5.8 + i * 2.3) * 0.35);
      const sway1 = Math.sin(t * 5.2 * spd + i * 1.9) * (rOrb * 0.55);
      const sway2 = Math.cos(t * 6.8 * spd + i * 2.7) * (rOrb * 0.28);

      // Outer blazing elemental flame plume
      const fg1 = bufCtx.createLinearGradient(px, py + rOrb, px + sway1, py - tailH);
      fg1.addColorStop(0, `hsla(${orbHue}, 100%, 70%, 0.92)`);
      fg1.addColorStop(0.55, `hsla(${rimHue}, 98%, 54%, 0.68)`);
      fg1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = fg1;
      bufCtx.beginPath();
      bufCtx.moveTo(px, py + rOrb * 1.05);
      bufCtx.bezierCurveTo(px + rOrb * 1.25, py + rOrb * 0.85, px + rOrb * 1.18, py - tailH * 0.28, px + sway1, py - tailH);
      bufCtx.bezierCurveTo(px - rOrb * 1.18, py - tailH * 0.28, px - rOrb * 1.25, py + rOrb * 0.85, px, py + rOrb * 1.05);
      bufCtx.closePath();
      bufCtx.fill();

      // Inner incandescent white-tinted flame tongue
      const fg2 = bufCtx.createLinearGradient(px, py + rOrb * 0.6, px + sway2, py - tailH * 0.65);
      fg2.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      fg2.addColorStop(0.55, `hsla(${orbHue}, 100%, 82%, 0.85)`);
      fg2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = fg2;
      bufCtx.beginPath();
      bufCtx.moveTo(px, py + rOrb * 0.68);
      bufCtx.bezierCurveTo(px + rOrb * 0.68, py + rOrb * 0.55, px + rOrb * 0.64, py - tailH * 0.16, px + sway2, py - tailH * 0.65);
      bufCtx.bezierCurveTo(px - rOrb * 0.64, py - tailH * 0.16, px - rOrb * 0.68, py + rOrb * 0.55, px, py + rOrb * 0.68);
      bufCtx.closePath();
      bufCtx.fill();

      // Luminous orb core + outer aura
      const g = bufCtx.createRadialGradient(px, py, 0.5, px, py, rOrb * 2.9);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      g.addColorStop(0.32, `hsla(${orbHue}, 100%, 72%, 0.90)`);
      g.addColorStop(0.65, `hsla(${rimHue}, 96%, 54%, 0.34)`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(px, py, rOrb * 2.9, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 23. 3D Rotating DNA Double Helix Strand (bDNAHelix=1)
  if (p.dnaHelix && match('bDNAHelix')) {
    const nodes = 22;
    const spanW = bw * 0.86;
    const ampY = bh * (0.16 + bass * 0.08);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < nodes; i++) {
      const frac = i / (nodes - 1);
      const x = bw * 0.07 + frac * spanW;
      const ph = frac * Math.PI * 3.5 + t * 2.2 * (p.particleSpeed || 1.0);
      const y1 = cy + Math.sin(ph) * ampY;
      const y2 = cy - Math.sin(ph) * ampY;
      const z1 = Math.cos(ph);

      // Connecting energy rung
      bufCtx.strokeStyle = `hsla(${(goldHue + frac * 90) % 360}, 92%, 70%, ${(0.28 + Math.abs(z1) * 0.34).toFixed(2)})`;
      bufCtx.lineWidth = 1.2;
      bufCtx.beginPath();
      bufCtx.moveTo(x, y1);
      bufCtx.lineTo(x, y2);
      bufCtx.stroke();

      // Strand A & B glowing nodes
      bufCtx.fillStyle = `hsla(${goldHue}, 98%, 74%, ${(0.55 + (z1 + 1) * 0.22).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(x, y1, 2.2 + (z1 + 1) * 1.6, 0, Math.PI * 2);
      bufCtx.fill();

      bufCtx.fillStyle = `hsla(${moodHue}, 98%, 74%, ${(0.55 + (-z1 + 1) * 0.22).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(x, y2, 2.2 + (-z1 + 1) * 1.6, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 24. Cosmic Black Hole & Relativistic Accretion Disk (bBlackHole=1)
  if (p.blackHole && match('bBlackHole')) {
    const rCore = unit * (0.16 + bass * 0.015);
    bufCtx.save();
    bufCtx.translate(cx, cy);

    // Tilted blazing accretion disk glow + orbiting plasma filaments
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.rotate(-0.22 + Math.sin(t * 0.4) * 0.06);
    for (let ring = 0; ring < 3; ring++) {
      const rx = rCore * (2.2 + ring * 0.48 + kick * 0.16);
      const ry = rCore * (0.55 + ring * 0.14);
      bufCtx.strokeStyle = `hsla(${(goldHue + ring * 26) % 360}, 98%, ${(76 - ring * 10)}%, ${(0.68 - ring * 0.16).toFixed(2)})`;
      bufCtx.lineWidth = 3.2 - ring * 0.8;
      bufCtx.beginPath();
      bufCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bufCtx.stroke();

      // Orbiting incandescent plasma arc streaking around event horizon
      const a0 = t * (1.8 - ring * 0.35) + ring * 2.1;
      bufCtx.strokeStyle = 'rgba(255, 250, 235, 0.85)';
      bufCtx.lineWidth = 2.0;
      bufCtx.beginPath();
      bufCtx.ellipse(0, 0, rx, ry, 0, a0, a0 + 1.05);
      bufCtx.stroke();
    }
    // Lensing photon halo
    const g = bufCtx.createRadialGradient(0, 0, rCore * 0.85, 0, 0, rCore * 2.1);
    g.addColorStop(0, `hsla(${goldHue}, 100%, 82%, 0.82)`);
    g.addColorStop(0.35, `hsla(${moodHue}, 95%, 56%, 0.34)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    bufCtx.fillStyle = g;
    bufCtx.beginPath();
    bufCtx.arc(0, 0, rCore * 2.1, 0, Math.PI * 2);
    bufCtx.fill();
    bufCtx.restore();

    // Pitch-black Event Horizon singularity core
    bufCtx.globalCompositeOperation = 'source-over';
    bufCtx.fillStyle = '#020205';
    bufCtx.beginPath();
    bufCtx.arc(0, 0, rCore, 0, Math.PI * 2);
    bufCtx.fill();
    bufCtx.strokeStyle = `hsla(${goldHue}, 100%, 86%, 0.9)`;
    bufCtx.lineWidth = 1.4;
    bufCtx.stroke();
    bufCtx.restore();
  }

  // 25. Golden Ratio Fibonacci Spiral & Phyllotaxis Vortex (bGoldenSpiral=1)
  if (p.goldenSpiral && match('bGoldenSpiral')) {
    const phiAngle = 2.399963229728653; // 137.5077 deg Golden Angle
    const spd = p.particleSpeed || 1.0;
    const maxR = unit * (0.48 + bass * 0.06);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);
    bufCtx.rotate(t * 0.55 * spd);

    // 4 continuously spinning Golden Ratio logarithmic spiral arms (r = a * e^(b*theta))
    const arms = 4;
    const bGrow = 0.215; // ln(phi) / (pi/2) approx golden spiral growth factor
    for (let arm = 0; arm < arms; arm++) {
      const baseA = (arm / arms) * Math.PI * 2;
      const h = (goldHue + (arm % 2 === 0 ? 0 : (moodHue - goldHue + 360) % 360)) % 360;
      bufCtx.beginPath();
      for (let s = 0; s <= 90; s++) {
        const th = (s / 90) * Math.PI * 4.2;
        const r = 3.5 * Math.exp(bGrow * th) * (maxR / 62) * (1 + kick * 0.08);
        if (r > maxR * 1.25) break;
        const px = Math.cos(th + baseA) * r;
        const py = Math.sin(th + baseA) * r;
        if (s === 0) bufCtx.moveTo(px, py);
        else bufCtx.lineTo(px, py);
      }
      bufCtx.strokeStyle = `hsla(${h}, 96%, 72%, ${(0.72 + mid * 0.24).toFixed(2)})`;
      bufCtx.lineWidth = 1.6 + kick * 1.1;
      bufCtx.stroke();
    }

    // Golden-angle Fibonacci phyllotaxis luminous seed nodes pulsing outward
    const seeds = 68;
    const phaseShift = (t * 0.8 * spd) % 1;
    for (let n = 1; n <= seeds; n++) {
      const frac = ((n + phaseShift) / seeds);
      const r = Math.sqrt(frac) * maxR * (0.94 + bass * 0.12);
      const a = n * phiAngle - t * 0.25 * spd;
      const dotR = (1.1 + frac * 2.2) * (1 + treble * 0.35);
      const h = (goldHue + frac * 140) % 360;
      bufCtx.fillStyle = `hsla(${h}, 98%, 76%, ${(0.35 + (1 - frac * 0.5) * 0.58).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.arc(Math.cos(a) * r, Math.sin(a) * r, dotR, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 26. Spinning Cosmic Spiral Galaxy (bGalaxy=1)
  if (p.galaxy && match('bGalaxy')) {
    const spd = p.particleSpeed || 1.0;
    const arms = 3;
    const maxR = unit * (0.50 + bass * 0.05);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);
    bufCtx.scale(1, 0.72); // subtle 3D galactic tilt
    bufCtx.rotate(t * 0.32 * spd);

    // Radiant galactic nucleus
    const core = bufCtx.createRadialGradient(0, 0, 1, 0, 0, maxR * 0.38);
    core.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
    core.addColorStop(0.4, `hsla(${goldHue}, 96%, 68%, 0.48)`);
    core.addColorStop(1, 'rgba(0,0,0,0)');
    bufCtx.fillStyle = core;
    bufCtx.beginPath();
    bufCtx.arc(0, 0, maxR * 0.38, 0, Math.PI * 2);
    bufCtx.fill();

    // Swirling stardust arms
    for (let arm = 0; arm < arms; arm++) {
      const offset = (arm / arms) * Math.PI * 2;
      for (let i = 1; i <= 36; i++) {
        const f = i / 36;
        const twist = f * 3.8 + offset;
        const r = f * maxR;
        const jitter = Math.sin(i * 12.7 + arm * 5.3) * (6 + f * 14);
        const sx = Math.cos(twist) * r + Math.cos(twist + 1.5) * jitter;
        const sy = Math.sin(twist) * r + Math.sin(twist + 1.5) * jitter;
        const h = (goldHue + f * ((moodHue - goldHue + 360) % 360)) % 360;
        const sr = (1.0 + (1 - f) * 2.2) * (1 + treble * 0.35);
        bufCtx.fillStyle = `hsla(${h}, 95%, 76%, ${(0.85 * (1 - f * 0.65)).toFixed(2)})`;
        bufCtx.beginPath();
        bufCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        bufCtx.fill();
      }
    }
    bufCtx.restore();
  }

  // 27. Bending Spacetime Wormhole Wireframe (bWormhole=1)
  if (p.wormhole && match('bWormhole')) {
    const spd = p.particleSpeed || 1.0;
    const ribs = 14;
    const rings = 9;
    const scroll = (t * 0.62 * spd) % 1;
    const bendX = Math.sin(t * 0.65) * bw * 0.16;
    const bendY = Math.cos(t * 0.52) * bh * 0.12;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';

    // Longitudinal curving ribs converging into the wormhole throat
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2 + t * 0.25;
      const x1 = cx + Math.cos(a) * bw * 0.72;
      const y1 = cy + Math.sin(a) * bh * 0.72;
      const x0 = cx + bendX + Math.cos(a + 0.8) * unit * 0.05;
      const y0 = cy + bendY + Math.sin(a + 0.8) * unit * 0.05;
      bufCtx.strokeStyle = `hsla(${(moodHue + (i / ribs) * 80) % 360}, 92%, 68%, 0.42)`;
      bufCtx.lineWidth = 1.1;
      bufCtx.beginPath();
      bufCtx.moveTo(x0, y0);
      bufCtx.quadraticCurveTo(cx + bendX * 0.4, cy + bendY * 0.4, x1, y1);
      bufCtx.stroke();
    }

    // Concentric warped throat rings pulling toward viewer
    for (let k = 0; k < rings; k++) {
      const z = (k + scroll) / rings;
      const p2 = z * z;
      const rx = cx + bendX * (1 - p2);
      const ry = cy + bendY * (1 - p2);
      const rad = unit * (0.04 + p2 * 0.66) * (1 + kick * 0.06);
      const h = (goldHue + z * 120) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 96%, 72%, ${(Math.sin(z * Math.PI) * (0.72 + bass * 0.22)).toFixed(2)})`;
      bufCtx.lineWidth = 1.0 + p2 * 1.8;
      bufCtx.beginPath();
      bufCtx.arc(rx, ry, rad, 0, Math.PI * 2);
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 28. Recursive Glowing Fractal Tree / Kaleido Branches (bFractal=1)
  if (p.fractal && match('bFractal')) {
    const spread = 0.42 + mid * 0.24 + Math.sin(t * 1.1) * 0.08;
    const sway = Math.sin(t * 0.9) * 0.07;
    const len0 = unit * (0.20 + bass * 0.035);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    const drawBranch = (x, y, len, ang, depth) => {
      if (depth <= 0 || len < 4) return;
      const x2 = x + Math.cos(ang) * len;
      const y2 = y + Math.sin(ang) * len;
      const h = (goldHue + (6 - depth) * 28) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 95%, ${(58 + (6 - depth) * 6)}%, ${(0.35 + depth * 0.11).toFixed(2)})`;
      bufCtx.lineWidth = Math.max(0.8, depth * 0.65);
      bufCtx.beginPath();
      bufCtx.moveTo(x, y);
      bufCtx.lineTo(x2, y2);
      bufCtx.stroke();
      drawBranch(x2, y2, len * 0.72, ang - spread + sway, depth - 1);
      drawBranch(x2, y2, len * 0.72, ang + spread + sway, depth - 1);
    };
    drawBranch(cx, bh * 0.92, len0, -Math.PI / 2, 6);
    bufCtx.restore();
  }

  // 29. Liquid Metaballs / Lava Energy Blobs (bMetaballs=1)
  if (p.metaballs && match('bMetaballs')) {
    const spd = p.particleSpeed || 1.0;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 6; i++) {
      const mx = cx + Math.sin(t * (0.75 + i * 0.16) * spd + i * 1.9) * bw * 0.28;
      const my = cy + Math.cos(t * (0.62 + i * 0.14) * spd + i * 2.4) * bh * 0.26;
      const mr = unit * (0.14 + 0.05 * Math.sin(t * 2.1 + i) + bass * 0.06 + kick * 0.04);
      const h = (i % 2 === 0 ? goldHue : moodHue) + i * 18;
      const g = bufCtx.createRadialGradient(mx, my, 1, mx, my, mr);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      g.addColorStop(0.38, `hsla(${h % 360}, 98%, 64%, 0.72)`);
      g.addColorStop(0.75, `hsla(${(h + 30) % 360}, 94%, 50%, 0.22)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(mx, my, mr, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 30. Audio-Reactive Starburst Fireworks / Supernova (bFireworks=1)
  if (p.fireworks && match('bFireworks')) {
    if ((kick > 0.42 || Math.random() < 0.025) && milkFireworks.length < 4) {
      const fx = bw * (0.18 + Math.random() * 0.64);
      const fy = bh * (0.16 + Math.random() * 0.46);
      const hue = Math.random() < 0.5 ? goldHue : ((moodHue + Math.random() * 80) % 360);
      const rays = Array.from({ length: 18 }, (_, i) => ({
        a: (i / 18) * Math.PI * 2 + Math.random() * 0.15,
        spd: 1.4 + Math.random() * 2.4
      }));
      milkFireworks.push({ x: fx, y: fy, r: 2, life: 1.0, hue, rays });
    }
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = milkFireworks.length - 1; i >= 0; i--) {
      const fw = milkFireworks[i];
      fw.r += 2.2 * (p.particleSpeed || 1.0);
      fw.life -= 0.022;
      if (fw.life <= 0) { milkFireworks.splice(i, 1); continue; }
      for (const ray of fw.rays) {
        const d1 = fw.r * ray.spd * 0.55;
        const d0 = Math.max(0, d1 - 12 * fw.life);
        bufCtx.strokeStyle = `hsla(${fw.hue}, 98%, 74%, ${(fw.life * 0.88).toFixed(2)})`;
        bufCtx.lineWidth = 1.6 * fw.life + 0.5;
        bufCtx.beginPath();
        bufCtx.moveTo(fw.x + Math.cos(ray.a) * d0, fw.y + Math.sin(ray.a) * d0 + (1 - fw.life) * 14);
        bufCtx.lineTo(fw.x + Math.cos(ray.a) * d1, fw.y + Math.sin(ray.a) * d1 + (1 - fw.life) * 18);
        bufCtx.stroke();
      }
    }
    bufCtx.restore();
  }

  // 31. Spirit Flame / Blazing Orb with Rising Flickering Flame Tail (bFlame=1)
  if (p.flame && match('bFlame')) {
    const spd = p.particleSpeed || 1.0;
    // Gently bobbing & swaying orb center
    const fx = cx + Math.sin(t * 1.65 * spd) * (unit * 0.032) + Math.cos(t * 2.9 * spd) * (unit * 0.012);
    const fy = cy + unit * 0.09 + Math.cos(t * 1.9 * spd) * (unit * 0.024);
    const rOrb = unit * (0.135 + bass * 0.032 + kick * 0.025);
    const tailH = rOrb * (2.6 + bass * 1.15 + mid * 0.55 + Math.sin(t * 5.2) * 0.22);

    // Spawn tiny luminous flame wisps rising off the core
    if (milkFlameWisps.length < 22 && Math.random() < 0.45) {
      milkFlameWisps.push({
        x: fx + (Math.random() - 0.5) * rOrb * 1.15,
        y: fy - rOrb * (0.1 + Math.random() * 0.5),
        vx: (Math.random() - 0.5) * 0.55,
        vy: 1.45 + Math.random() * 1.85,
        r: rOrb * (0.14 + Math.random() * 0.24),
        phase: Math.random() * Math.PI * 2,
        life: 1.0
      });
    }

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';

    // Warm outer heat halo around orb & upward flame plume
    const halo = bufCtx.createRadialGradient(fx, fy - rOrb * 0.35, rOrb * 0.2, fx, fy - rOrb * 0.35, rOrb * 3.2);
    halo.addColorStop(0, `hsla(${goldHue}, 100%, 66%, ${(0.44 + bass * 0.18).toFixed(2)})`);
    halo.addColorStop(0.45, `hsla(${moodHue}, 95%, 52%, 0.16)`);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = halo;
    bufCtx.beginPath();
    bufCtx.arc(fx, fy - rOrb * 0.35, rOrb * 3.2, 0, Math.PI * 2);
    bufCtx.fill();

    // 3 Layered Teardrop Flickering Flame Plumes (Outer -> Mid -> Inner White-Hot Core)
    const drawPlume = (widthM, heightM, swayAmp, phaseOff, colTop, colBot, alpha) => {
      const wP = rOrb * widthM;
      const hP = tailH * heightM;
      const tipX = fx + Math.sin(t * 4.4 * spd + phaseOff) * (wP * swayAmp) + Math.sin(t * 7.8 * spd + phaseOff) * (wP * 0.14);
      const tipY = fy - hP;
      const g = bufCtx.createLinearGradient(fx, fy + wP, tipX, tipY);
      g.addColorStop(0, colBot);
      g.addColorStop(0.55, colTop);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');

      bufCtx.fillStyle = g;
      bufCtx.globalAlpha = alpha;
      bufCtx.beginPath();
      // Round bottom bulb of orb
      bufCtx.moveTo(fx, fy + wP);
      bufCtx.bezierCurveTo(
        fx + wP * 1.12, fy + wP * 0.92,
        fx + wP * 1.25, fy - hP * 0.28,
        tipX + Math.cos(t * 5.6 + phaseOff) * (wP * 0.12), tipY
      );
      bufCtx.bezierCurveTo(
        fx - wP * 1.25, fy - hP * 0.28,
        fx - wP * 1.12, fy + wP * 0.92,
        fx, fy + wP
      );
      bufCtx.closePath();
      bufCtx.fill();
    };

    // Outer fiery envelope (secondary / deep fire hue)
    drawPlume(1.18, 1.10, 0.42, 0.0, `hsla(${moodHue}, 98%, 54%, 0.72)`, `hsla(${goldHue}, 100%, 58%, 0.92)`, 0.78);
    // Secondary flickering side-licking tongue
    drawPlume(0.92, 0.94, 0.58, 2.1, `hsla(${goldHue}, 100%, 64%, 0.85)`, `hsla(${goldHue}, 100%, 72%, 0.96)`, 0.84);
    // Hot incandescent inner core flame
    drawPlume(0.58, 0.68, 0.28, 4.0, `hsla(${goldHue}, 100%, 84%, 0.92)`, 'rgba(255, 255, 255, 0.98)', 0.94);

    // Rising detaching flame wisps curling upward off the flame tail
    bufCtx.globalAlpha = 1;
    for (let i = milkFlameWisps.length - 1; i >= 0; i--) {
      const wp = milkFlameWisps[i];
      wp.phase += 0.12 * spd;
      wp.x += (wp.vx + Math.sin(wp.phase) * 0.65) * spd;
      wp.y -= wp.vy * spd * (0.9 + bass * 0.45);
      wp.life -= 0.022 * spd;
      if (wp.life <= 0) { milkFlameWisps.splice(i, 1); continue; }
      const rW = Math.max(1.2, wp.r * wp.life);
      const wg = bufCtx.createRadialGradient(wp.x, wp.y, 0.2, wp.x, wp.y, rW * 1.8);
      wg.addColorStop(0, `rgba(255, 252, 238, ${(wp.life * 0.85).toFixed(2)})`);
      wg.addColorStop(0.45, `hsla(${goldHue}, 100%, 66%, ${(wp.life * 0.68).toFixed(2)})`);
      wg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = wg;
      bufCtx.beginPath();
      bufCtx.arc(wp.x, wp.y, rW * 1.8, 0, Math.PI * 2);
      bufCtx.fill();
    }

    // Crisp luminous spherical flame core at base of plume
    const orbG = bufCtx.createRadialGradient(fx, fy, 1, fx, fy, rOrb * 1.15);
    orbG.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    orbG.addColorStop(0.42, `hsla(${goldHue}, 100%, 76%, 0.92)`);
    orbG.addColorStop(0.82, `hsla(${moodHue}, 98%, 56%, 0.48)`);
    orbG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = orbG;
    bufCtx.beginPath();
    bufCtx.arc(fx, fy, rOrb * 1.15, 0, Math.PI * 2);
    bufCtx.fill();

    bufCtx.restore();
  }

  // 32. Generative Curl / Flow Field Silk Streams (bFlowField=1)
  if (p.flowField && match('bFlowField')) {
    const spd = p.particleSpeed || 1.0;
    if (milkFlowAgents.length !== 48) {
      milkFlowAgents = Array.from({ length: 48 }, () => ({
        x: Math.random(), y: Math.random(), life: Math.random(), hueOff: Math.random() * 90 - 45
      }));
    }
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = 0; i < milkFlowAgents.length; i++) {
      const ag = milkFlowAgents[i];
      const ox = ag.x * bw, oy = ag.y * bh;
      const ang = (Math.sin(ag.x * 5.2 + t * 0.55) + Math.cos(ag.y * 5.2 - t * 0.45)) * Math.PI;
      const step = (0.0085 + mid * 0.008) * spd;
      ag.x += Math.cos(ang) * step;
      ag.y += Math.sin(ang) * step;
      ag.life -= 0.008 * spd;
      if (ag.life <= 0 || ag.x < 0 || ag.x > 1 || ag.y < 0 || ag.y > 1) {
        ag.x = Math.random(); ag.y = Math.random(); ag.life = 1.0;
        continue;
      }
      const nx = ag.x * bw, ny = ag.y * bh;
      const h = (goldHue + ag.hueOff + ag.x * 80 + 360) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 96%, 70%, ${(Math.sin(ag.life * Math.PI) * (0.68 + treble * 0.25)).toFixed(2)})`;
      bufCtx.lineWidth = 1.4 + bass * 1.2;
      bufCtx.beginPath();
      bufCtx.moveTo(ox, oy);
      bufCtx.lineTo(nx, ny);
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 33. Constellation / Neural Plexus Network (bPlexus=1)
  if (p.plexus && match('bPlexus')) {
    const spd = p.particleSpeed || 1.0;
    if (milkPlexusNodes.length !== 26) {
      milkPlexusNodes = Array.from({ length: 26 }, () => ({
        x: Math.random(), y: Math.random(),
        vx: (Math.random() - 0.5) * 0.0038, vy: (Math.random() - 0.5) * 0.0038
      }));
    }
    const maxDist = unit * (0.29 + bass * 0.05);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (const nd of milkPlexusNodes) {
      nd.x += nd.vx * spd; nd.y += nd.vy * spd;
      if (nd.x < 0.02 || nd.x > 0.98) nd.vx *= -1;
      if (nd.y < 0.02 || nd.y > 0.98) nd.vy *= -1;
    }
    for (let i = 0; i < milkPlexusNodes.length; i++) {
      const a = milkPlexusNodes[i];
      const ax = a.x * bw, ay = a.y * bh;
      for (let j = i + 1; j < milkPlexusNodes.length; j++) {
        const b = milkPlexusNodes[j];
        const bx = b.x * bw, by = b.y * bh;
        const dist = Math.hypot(ax - bx, ay - by);
        if (dist < maxDist) {
          const f = 1 - dist / maxDist;
          bufCtx.strokeStyle = `hsla(${(moodHue + f * 60) % 360}, 95%, 72%, ${(f * (0.58 + kick * 0.25)).toFixed(2)})`;
          bufCtx.lineWidth = 0.8 + f * 1.2;
          bufCtx.beginPath();
          bufCtx.moveTo(ax, ay);
          bufCtx.lineTo(bx, by);
          bufCtx.stroke();
        }
      }
      bufCtx.fillStyle = `hsla(${goldHue}, 100%, 84%, 0.88)`;
      bufCtx.beginPath();
      bufCtx.arc(ax, ay, 1.8 + treble * 1.2, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 34. Magnetic Dipole Flux Lines (bMagField=1)
  if (p.magField && match('bMagField')) {
    const spd = p.particleSpeed || 1.0;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);
    bufCtx.rotate(Math.sin(t * 0.45 * spd) * 0.35);
    const loops = 6;
    for (let side of [-1, 1]) {
      for (let l = 1; l <= loops; l++) {
        const R = unit * (0.12 + l * 0.082) * (1 + bass * 0.08);
        const h = (side === 1 ? goldHue : moodHue) + l * 10;
        bufCtx.beginPath();
        for (let s = 0; s <= 44; s++) {
          const th = (s / 44) * Math.PI;
          const r = R * Math.sin(th) * Math.sin(th);
          const mx = side * Math.sin(th) * r;
          const my = -Math.cos(th) * r;
          if (s === 0) bufCtx.moveTo(mx, my);
          else bufCtx.lineTo(mx, my);
        }
        bufCtx.strokeStyle = `hsla(${h % 360}, 95%, 70%, ${(0.56 - l * 0.05 + mid * 0.22).toFixed(2)})`;
        bufCtx.lineWidth = 1.25;
        bufCtx.stroke();

        // Traveling energy bead along dipole line
        const bTh = ((t * 0.85 * spd + l * 0.23) % 1) * Math.PI;
        const bR = R * Math.sin(bTh) * Math.sin(bTh);
        bufCtx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        bufCtx.beginPath();
        bufCtx.arc(side * Math.sin(bTh) * bR, -Math.cos(bTh) * bR, 1.8 + kick * 1.2, 0, Math.PI * 2);
        bufCtx.fill();
      }
    }
    bufCtx.restore();
  }

  // 35. 3D Lorenz Strange Chaos Attractor (bAttractor=1)
  if (p.attractor && match('bAttractor')) {
    const spd = p.particleSpeed || 1.0;
    const dtL = 0.0075 * spd;
    for (let step = 0; step < 3; step++) {
      const { x, y, z } = milkLorenzPos;
      const dx = 10 * (y - x);
      const dy = x * (28 - z) - y;
      const dz = x * y - (8 / 3) * z;
      milkLorenzPos.x += dx * dtL;
      milkLorenzPos.y += dy * dtL;
      milkLorenzPos.z += dz * dtL;
      milkLorenzTrail.push({ x: milkLorenzPos.x, y: milkLorenzPos.y, z: milkLorenzPos.z - 25 });
      if (milkLorenzTrail.length > 170) milkLorenzTrail.shift();
    }
    const scaleL = unit * (0.0155 + bass * 0.0025);
    const cosY = Math.cos(t * 0.45), sinY = Math.sin(t * 0.45);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = 1; i < milkLorenzTrail.length; i++) {
      const a = milkLorenzTrail[i - 1], b = milkLorenzTrail[i];
      const f = i / milkLorenzTrail.length;
      const ax = cx + (a.x * cosY - a.z * sinY) * scaleL;
      const ay = cy + a.y * scaleL;
      const bx = cx + (b.x * cosY - b.z * sinY) * scaleL;
      const by = cy + b.y * scaleL;
      const h = (goldHue + f * 150) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 98%, 70%, ${(f * (0.85 + treble * 0.15)).toFixed(2)})`;
      bufCtx.lineWidth = 0.8 + f * 2.2;
      bufCtx.beginPath();
      bufCtx.moveTo(ax, ay);
      bufCtx.lineTo(bx, by);
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 36. 4D Rotating Hypercube / Tesseract Wireframe (bTesseract=1)
  if (p.tesseract && match('bTesseract')) {
    const spd = p.particleSpeed || 1.0;
    const a1 = t * 0.65 * spd, a2 = t * 0.48 * spd, a3 = t * 0.35 * spd;
    const verts2D = [];
    const scaleT = unit * (0.46 + bass * 0.05 + kick * 0.04);
    for (let i = 0; i < 16; i++) {
      let x = (i & 1) ? 1 : -1;
      let y = (i & 2) ? 1 : -1;
      let z = (i & 4) ? 1 : -1;
      let w = (i & 8) ? 1 : -1;
      // Rotate in 4D XW and YZ planes
      let nx = x * Math.cos(a1) - w * Math.sin(a1);
      let nw = x * Math.sin(a1) + w * Math.cos(a1);
      x = nx; w = nw;
      let ny = y * Math.cos(a2) - z * Math.sin(a2);
      let nz = y * Math.sin(a2) + z * Math.cos(a2);
      y = ny; z = nz;
      // Rotate in 3D XZ plane
      nx = x * Math.cos(a3) - z * Math.sin(a3);
      nz = x * Math.sin(a3) + z * Math.cos(a3);
      x = nx; z = nz;
      // Project 4D -> 3D -> 2D
      const p4 = 1 / (2.7 - w);
      const x3 = x * p4, y3 = y * p4, z3 = z * p4;
      const p3 = 1 / (2.4 - z3);
      verts2D.push([cx + x3 * p3 * scaleT * 2.2, cy + y3 * p3 * scaleT * 2.2, w]);
    }
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 16; i++) {
      for (let bit = 0; bit < 4; bit++) {
        const j = i ^ (1 << bit);
        if (j > i) {
          const [x1, y1, w1] = verts2D[i];
          const [x2, y2, w2] = verts2D[j];
          const isInner = (w1 + w2) < 0;
          const h = isInner ? moodHue : goldHue;
          bufCtx.strokeStyle = `hsla(${h}, 96%, ${isInner ? 68 : 76}%, ${(isInner ? 0.58 : 0.85).toFixed(2)})`;
          bufCtx.lineWidth = (isInner ? 1.1 : 1.7) + kick * 0.8;
          bufCtx.beginPath();
          bufCtx.moveTo(x1, y1);
          bufCtx.lineTo(x2, y2);
          bufCtx.stroke();
        }
      }
    }
    bufCtx.restore();
  }

  // 37. Infinity Mirror Recursive Polygons (bInfinityMirror=1)
  if (p.infinityMirror && match('bInfinityMirror')) {
    const spd = p.particleSpeed || 1.0;
    const depthCount = 11;
    const scroll = (t * 0.42 * spd) % 1;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < depthCount; i++) {
      const z = (i + scroll) / depthCount;
      const s = Math.pow(z, 1.55) * unit * 0.72 * (1 + kick * 0.06);
      const tx = cx + Math.sin(t * 0.7 - z * 2.0) * bw * 0.08 * (1 - z);
      const ty = cy + Math.cos(t * 0.6 - z * 1.8) * bh * 0.06 * (1 - z);
      const h = (goldHue + z * 140) % 360;
      const alpha = Math.sin(z * Math.PI) * (0.76 + mid * 0.22);
      bufCtx.save();
      bufCtx.translate(tx, ty);
      bufCtx.rotate(t * 0.25 + z * 1.25);
      bufCtx.strokeStyle = `hsla(${h}, 96%, 72%, ${alpha.toFixed(2)})`;
      bufCtx.lineWidth = 0.9 + z * 2.0;
      bufCtx.strokeRect(-s * 0.5, -s * 0.5, s, s);
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 38. Shimmering Underwater Caustics Web (bCaustics=1)
  if (p.caustics && match('bCaustics')) {
    const spd = p.particleSpeed || 1.0;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    const lines = 9;
    for (let k = 0; k < lines; k++) {
      const baseY = (k / (lines - 1)) * bh;
      const h = (moodHue + k * 14) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 94%, 72%, ${(0.24 + mid * 0.18).toFixed(2)})`;
      bufCtx.lineWidth = 1.4;
      bufCtx.beginPath();
      for (let s = 0; s <= 32; s++) {
        const f = s / 32;
        const x = f * bw;
        const y = baseY + Math.sin(f * 8 + t * 1.8 * spd + k * 0.9) * (14 + bass * 10)
          + Math.cos(f * 15 - t * 1.3 * spd + k * 1.7) * 7;
        if (s === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.stroke();
    }
    for (let k = 0; k < lines; k++) {
      const baseX = (k / (lines - 1)) * bw;
      const h = (goldHue + k * 14) % 360;
      bufCtx.strokeStyle = `hsla(${h}, 94%, 74%, ${(0.20 + treble * 0.16).toFixed(2)})`;
      bufCtx.lineWidth = 1.2;
      bufCtx.beginPath();
      for (let s = 0; s <= 24; s++) {
        const f = s / 24;
        const y = f * bh;
        const x = baseX + Math.sin(f * 7 - t * 1.6 * spd + k * 1.2) * (14 + mid * 10);
        if (s === 0) bufCtx.moveTo(x, y);
        else bufCtx.lineTo(x, y);
      }
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 39. Active Tesla Coil Radial Plasma Arcs (bTesla=1)
  if (p.tesla && match('bTesla')) {
    const arcs = 5;
    const reach = unit * (0.44 + bass * 0.10 + kick * 0.08);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    bufCtx.lineJoin = 'round';
    for (let a = 0; a < arcs; a++) {
      const baseAng = (a / arcs) * Math.PI * 2 + t * 0.65 + Math.sin(t * 7 + a * 3) * 0.18;
      const pts = [[cx, cy]];
      for (let s = 1; s <= 7; s++) {
        const frac = s / 7;
        const jitter = (Math.sin(t * 38 + a * 11 + s * 7.3) * 0.24) * (1 - frac * 0.35);
        const r = reach * frac;
        pts.push([cx + Math.cos(baseAng + jitter) * r, cy + Math.sin(baseAng + jitter) * r]);
      }
      const h = a % 2 === 0 ? moodHue : goldHue;
      bufCtx.beginPath();
      pts.forEach(([px, py], idx) => (idx === 0 ? bufCtx.moveTo(px, py) : bufCtx.lineTo(px, py)));
      bufCtx.strokeStyle = `hsla(${h}, 98%, 68%, ${(0.58 + kick * 0.32).toFixed(2)})`;
      bufCtx.lineWidth = 3.0 + kick * 1.4;
      bufCtx.stroke();
      bufCtx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
      bufCtx.lineWidth = 1.0;
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 40. Anime / Fantasy Arcane Magic Transmutation Circle (bMagicCircle=1)
  if (p.magicCircle && match('bMagicCircle')) {
    const R = unit * (0.40 + bass * 0.025 + kick * 0.02);
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.translate(cx, cy);

    // Outer double rune ring
    bufCtx.save();
    bufCtx.rotate(t * 0.24);
    bufCtx.strokeStyle = `hsla(${goldHue}, 98%, 74%, 0.78)`;
    bufCtx.lineWidth = 1.6;
    bufCtx.beginPath(); bufCtx.arc(0, 0, R, 0, Math.PI * 2); bufCtx.stroke();
    bufCtx.lineWidth = 1.1;
    bufCtx.beginPath(); bufCtx.arc(0, 0, R * 0.86, 0, Math.PI * 2); bufCtx.stroke();

    // Runic geometric glyphs around the outer band
    const glyphs = 24;
    for (let i = 0; i < glyphs; i++) {
      const a = (i / glyphs) * Math.PI * 2;
      bufCtx.save();
      bufCtx.rotate(a);
      bufCtx.strokeStyle = `hsla(${i % 2 === 0 ? goldHue : moodHue}, 98%, 78%, 0.72)`;
      bufCtx.lineWidth = 1.1;
      bufCtx.beginPath();
      bufCtx.moveTo(0, -R * 0.89);
      bufCtx.lineTo(0, -R * 0.97);
      if (i % 3 === 0) {
        bufCtx.moveTo(-3, -R * 0.93);
        bufCtx.lineTo(3, -R * 0.93);
      } else if (i % 3 === 1) {
        bufCtx.moveTo(-2.5, -R * 0.96);
        bufCtx.lineTo(2.5, -R * 0.90);
      }
      bufCtx.stroke();
      bufCtx.restore();
    }

    // 4 Cardinal mini-sigil circles
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      bufCtx.strokeStyle = `hsla(${moodHue}, 96%, 76%, 0.76)`;
      bufCtx.lineWidth = 1.3;
      bufCtx.beginPath();
      bufCtx.arc(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, R * 0.14, 0, Math.PI * 2);
      bufCtx.stroke();
    }
    bufCtx.restore();

    // Counter-rotating inscribed Hexagram + Square inside
    bufCtx.save();
    bufCtx.rotate(-t * 0.30);
    bufCtx.strokeStyle = `hsla(${moodHue}, 96%, 74%, 0.74)`;
    bufCtx.lineWidth = 1.35;
    const sq = R * 0.60;
    bufCtx.strokeRect(-sq, -sq, sq * 2, sq * 2);
    bufCtx.rotate(Math.PI / 4);
    bufCtx.strokeStyle = `hsla(${goldHue}, 98%, 76%, 0.72)`;
    bufCtx.strokeRect(-sq, -sq, sq * 2, sq * 2);
    bufCtx.restore();
    bufCtx.restore();
  }

  // 41. Rolling Volumetric Ground Fog / Smoke Mist (bFog=1)
  if (p.fog && match('bFog')) {
    const spd = p.particleSpeed || 1.0;
    if (milkFogPuffs.length !== 9) {
      milkFogPuffs = Array.from({ length: 9 }, (_, i) => ({
        x: i / 8, y: 0.78 + (i % 3) * 0.08, r: 0.24 + (i % 4) * 0.06, vx: 0.0012 + (i % 3) * 0.0005
      }));
    }
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (const pf of milkFogPuffs) {
      pf.x = (pf.x + pf.vx * spd) % 1.35;
      const fx = (pf.x - 0.18) * bw;
      const fy = pf.y * bh + Math.sin(t * 0.9 + pf.x * 5) * 6;
      const fr = unit * pf.r * (1 + bass * 0.08);
      const g = bufCtx.createRadialGradient(fx, fy, 2, fx, fy, fr);
      g.addColorStop(0, `hsla(${moodHue}, 55%, 74%, ${(0.22 + mid * 0.08).toFixed(2)})`);
      g.addColorStop(0.55, `hsla(${goldHue}, 48%, 62%, 0.10)`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.arc(fx, fy, fr, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 42. Melting Neon Liquid Drips hanging & dripping from top edge (bLiquidDrip=1)
  if (p.liquidDrip && match('bLiquidDrip')) {
    const spd = p.particleSpeed || 1.0;
    const cols = 18;
    if (milkDrips.length !== cols) {
      milkDrips = Array.from({ length: cols }, (_, i) => ({
        phase: i * 0.9 + Math.random() * 2,
        speed: 0.55 + Math.random() * 0.85,
        dropY: Math.random(),
        len: 0.10 + Math.random() * 0.22
      }));
    }
    const slotW = bw / cols;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    const topG = bufCtx.createLinearGradient(0, 0, 0, bh * 0.42);
    topG.addColorStop(0, `hsla(${goldHue}, 98%, 68%, 0.72)`);
    topG.addColorStop(0.55, `hsla(${moodHue}, 96%, 56%, 0.52)`);
    topG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = topG;
    bufCtx.beginPath();
    bufCtx.moveTo(0, 0);
    for (let i = 0; i <= cols; i++) {
      const d = milkDrips[i % cols];
      const x = i * slotW;
      const stretch = d.len * bh + Math.sin(t * d.speed * spd + d.phase) * (bh * 0.08) + bass * (bh * 0.09);
      const nextD = milkDrips[(i + 1) % cols];
      const nextStretch = nextD.len * bh + Math.sin(t * nextD.speed * spd + nextD.phase) * (bh * 0.08) + bass * (bh * 0.09);
      if (i === 0) bufCtx.lineTo(x, stretch);
      else {
        const prevX = (i - 1) * slotW;
        bufCtx.quadraticCurveTo(prevX + slotW * 0.5, Math.max(stretch, nextStretch) * 1.12, x, stretch);
      }
    }
    bufCtx.lineTo(bw, 0);
    bufCtx.closePath();
    bufCtx.fill();

    // Falling detached glowing liquid droplets
    for (let i = 0; i < cols; i += 2) {
      const d = milkDrips[i];
      d.dropY += (0.0045 + d.speed * 0.004) * spd;
      if (d.dropY > 1.05) d.dropY = 0.08;
      const dx = (i + 0.5) * slotW;
      const dy = d.dropY * bh;
      const dr = 2.4 + (1 - d.dropY) * 2.2;
      bufCtx.fillStyle = `hsla(${i % 4 === 0 ? goldHue : moodHue}, 100%, 74%, ${(0.85 * (1 - d.dropY * 0.6)).toFixed(2)})`;
      bufCtx.beginPath();
      bufCtx.ellipse(dx, dy, dr * 0.85, dr * 1.45, 0, 0, Math.PI * 2);
      bufCtx.fill();
    }
    bufCtx.restore();
  }

  // 43. Sloshing Glowing Molten / Ocean Liquid Surface Wave (bLiquidWave=1)
  if (p.liquidWave && match('bLiquidWave')) {
    const spd = p.particleSpeed || 1.0;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let layer = 0; layer < 3; layer++) {
      const yBase = bh * (0.74 + layer * 0.075);
      const amp = bh * (0.045 + bass * 0.045) * (1 - layer * 0.18);
      const h = (layer % 2 === 0 ? moodHue : goldHue) + layer * 16;
      const g = bufCtx.createLinearGradient(0, yBase - amp, 0, bh);
      g.addColorStop(0, `hsla(${h % 360}, 96%, 68%, ${(0.42 - layer * 0.08).toFixed(2)})`);
      g.addColorStop(1, `hsla(${(h + 25) % 360}, 90%, 38%, 0.08)`);
      bufCtx.fillStyle = g;
      bufCtx.beginPath();
      bufCtx.moveTo(0, bh);
      for (let s = 0; s <= 36; s++) {
        const f = s / 36;
        const x = f * bw;
        const y = yBase + Math.sin(f * Math.PI * (3 + layer) + t * (1.8 + layer * 0.5) * spd) * amp
          + Math.cos(f * Math.PI * 7 - t * 2.4 * spd + layer) * (amp * 0.35);
        bufCtx.lineTo(x, y);
      }
      bufCtx.lineTo(bw, bh);
      bufCtx.closePath();
      bufCtx.fill();

      // Bright liquid surface foam highlight rim
      bufCtx.strokeStyle = `hsla(${h % 360}, 100%, 82%, ${(0.62 - layer * 0.14).toFixed(2)})`;
      bufCtx.lineWidth = 1.4;
      bufCtx.stroke();
    }
    bufCtx.restore();
  }

  // 44. Artistic Neon Line-Art Anime Silhouette (bSilhouette=1, sSilhouetteType=anime_alluring)
  if (p.silhouetteLayer && match('bSilhouette')) {
    drawAnimeSilhouetteLayer(bufCtx, bw, bh, cx, cy, p, pal, bass, mid, treble, t, kick);
  }
}

const ANIME_ALLURING_OUTER = [[-0.0478,-0.44],[-0.0306,-0.4388],[-0.0133,-0.4325],[-0.0013,-0.4155],[0.0057,-0.4],[0.0462,-0.3746],[0.0624,-0.3605],[0.068,-0.3481],[0.069,-0.3387],[0.0654,-0.3215],[0.0617,-0.3154],[0.0511,-0.3058],[0.0401,-0.2839],[0.0401,-0.2729],[0.046,-0.2511],[0.0431,-0.2484],[0.0307,-0.2461],[0.0282,-0.2374],[0.0237,-0.2292],[0.0171,-0.2243],[0.0116,-0.2102],[0.0055,-0.2066],[-0.0008,-0.2061],[-0.0353,-0.222],[-0.0494,-0.2163],[-0.0566,-0.2086],[-0.0584,-0.2039],[-0.054,-0.1963],[-0.0415,-0.1897],[-0.0323,-0.182],[-0.0222,-0.1632],[-0.0118,-0.1523],[0.0775,-0.0843],[0.0848,-0.0723],[0.0801,-0.0457],[0.0723,-0.0285],[0.0634,-0.0196],[0.0446,-0.0121],[0.0401,-0.0065],[0.0399,0.017],[0.0337,0.0734],[0.0349,0.1047],[0.0624,0.1549],[0.0901,0.1956],[0.1073,0.2054],[0.1512,0.2228],[0.1722,0.2394],[0.1669,0.2402],[0.1657,0.2442],[0.1841,0.2628],[0.2248,0.283],[0.2468,0.2976],[0.2842,0.3303],[0.2931,0.3444],[0.2983,0.3601],[0.2983,0.393],[0.2917,0.4103],[0.2873,0.4165],[0.2781,0.4238],[0.2515,0.4379],[0.2233,0.44],[0.1904,0.4352],[0.1512,0.4261],[0.1199,0.4259],[0.0133,0.4243],[-0.0274,0.4212],[-0.0619,0.4212],[-0.0854,0.4243],[-0.1308,0.4243],[-0.1684,0.4181],[-0.2233,0.4181],[-0.2405,0.4212],[-0.2546,0.4209],[-0.2642,0.4302],[-0.2664,0.4289],[-0.2684,0.4212],[-0.2926,0.3742],[-0.2938,0.3664],[-0.2919,0.357],[-0.2983,0.3491],[-0.2931,0.3288],[-0.2825,0.3131],[-0.2662,0.2818],[-0.2513,0.1893],[-0.24,0.1376],[-0.2337,0.1188],[-0.2144,0.0765],[-0.2109,0.064],[-0.2106,0.0138],[-0.2027,-0.0567],[-0.1921,-0.1178],[-0.1904,-0.1569],[-0.1918,-0.1695],[-0.1859,-0.1851],[-0.1851,-0.1961],[-0.1789,-0.2086],[-0.1688,-0.2181],[-0.1649,-0.2353],[-0.1535,-0.2494],[-0.1522,-0.2776],[-0.1484,-0.2853],[-0.1368,-0.298],[-0.1319,-0.3199],[-0.1223,-0.3324],[-0.1162,-0.3606],[-0.1124,-0.3685],[-0.0993,-0.3888],[-0.0877,-0.3998],[-0.0842,-0.4108],[-0.0754,-0.4263],[-0.0572,-0.437]];
const ANIME_ALLURING_HOLES = [
  [[-0.1308,-0.0132],[-0.1251,-0.0034],[-0.1121,0.0405],[-0.1106,0.0718],[-0.1172,0.0906],[-0.1247,0.1016],[-0.1402,0.1172],[-0.1669,0.1354],[-0.1687,0.1329],[-0.1617,0.1173],[-0.1512,0.0918],[-0.1482,0.0969],[-0.1471,0.1109],[-0.1449,0.1119],[-0.1388,0.1092],[-0.1329,0.0953],[-0.1278,0.075],[-0.1318,0.0608],[-0.1309,0.0499],[-0.136,0.0405],[-0.1371,0.0185]],
  [[-0.214,0.2594],[-0.2064,0.2802],[-0.1946,0.3006],[-0.1618,0.3349],[-0.1747,0.344],[-0.1967,0.355],[-0.2076,0.3599],[-0.2107,0.357],[-0.2077,0.3366],[-0.2217,0.2896],[-0.2169,0.263]],
  [[0.0243,0.1795],[0.0606,0.216],[0.0587,0.2185],[0.0384,0.2143],[0.0062,0.208]]
];

function drawAnimeSilhouetteLayer(bufCtx, bw, bh, cx, cy, p, pal, bass, mid, treble, t, kick) {
  const userScale = clampNum(p.silhouetteScale, 0.35, 2.2, 1.0);
  const glow = clampNum(p.silhouetteGlow, 0.0, 2.0, 0.85);
  const react = clampNum(p.silhouetteAudioReact, 0.0, 1.5, 0.45);
  const spd = p.particleSpeed || 1.0;

  // Proportional sizing across portrait (340x580), landscape (16:9), and mini surfaces
  const baseSize = Math.min(bh * 0.88, bw * 0.88) * userScale;
  if (baseSize < 12) return;

  const breath = 1 + Math.sin(t * 1.05) * 0.006 + (bass * 0.028 + kick * 0.022) * react;
  const S = baseSize * breath;
  const lw = Math.max(0.42, S / 255);
  const driftY = Math.sin(t * 0.82 * spd) * (S * 0.009);
  const driftX = Math.cos(t * 0.58 * spd) * (S * 0.004);

  // Luminous ocean-cyan palette harmonized from wave_r/g/b + sPalette
  const wR = Math.round(clampNum(p.waveR, 0, 1, 0.18) * 255);
  const wG = Math.round(clampNum(p.waveG, 0, 1, 0.78) * 255);
  const wB = Math.round(clampNum(p.waveB, 0, 1, 1.0) * 255);
  const waveRgb = `${wR}, ${wG}, ${wB}`;
  const coreRgb = `${Math.min(255, Math.round(wR + (255 - wR) * 0.78))}, ${Math.min(255, Math.round(wG + (255 - wG) * 0.78))}, ${Math.min(255, Math.round(wB + (255 - wB) * 0.78))}`;
  const primaryHue = pal.primaryHue;
  const secondaryHue = pal.secondaryHue;

  const energy = Math.min(1.0, (bass * 0.75 + mid * 0.65 + kick * 0.60) * react);
  const glowBoost = Math.min(1.6, glow * (0.86 + energy * 0.54));

  // Smooth Catmull-Rom closed curve sampler
  const sampleClosedCurve = (pts, subs = 4) => {
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let s = 0; s < subs; s++) {
        const u = s / subs;
        const u2 = u * u;
        const u3 = u2 * u;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
        const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
        out.push([x * S, y * S]);
      }
    }
    return out;
  };

  // Outward normal-offset contour with gentle audio-reactive underwater wave ripple
  const offsetClosedContour = (curve, dist, rippleAmp, ripplePhase) => {
    const n = curve.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const prevP = curve[(i - 1 + n) % n];
      const nextP = curve[(i + 1) % n];
      const dx = nextP[0] - prevP[0];
      const dy = nextP[1] - prevP[1];
      const mag = Math.hypot(dx, dy) || 1;
      const nx = dy / mag;
      const ny = -dx / mag;
      const wave = Math.sin((i / n) * Math.PI * 10 - t * 2.1 * spd + ripplePhase) * rippleAmp;
      const d = dist + wave;
      out[i] = [curve[i][0] + nx * d, curve[i][1] + ny * d];
    }
    return out;
  };

  const traceClosed = (pts) => {
    if (!pts || pts.length < 3) return;
    bufCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      bufCtx.lineTo(pts[i][0], pts[i][1]);
    }
    bufCtx.closePath();
  };

  const outerCurve = sampleClosedCurve(ANIME_ALLURING_OUTER, 3);
  const holeCurves = ANIME_ALLURING_HOLES.map((h) => sampleClosedCurve(h, 3));

  bufCtx.save();
  bufCtx.translate(cx + driftX, cy + driftY);
  bufCtx.lineCap = 'round';
  bufCtx.lineJoin = 'round';

  // 0. Ultra-subtle dark-abyssal translucent interior veil (evenodd preserves open transparent cutouts!)
  // Gives clean depth over bright caustics/flowField without looking like a flat solid sticker
  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.beginPath();
  traceClosed(outerCurve);
  holeCurves.forEach((hc) => traceClosed(hc));
  bufCtx.fillStyle = 'rgba(2, 6, 15, 0.36)';
  bufCtx.fill('evenodd');
  bufCtx.restore();

  bufCtx.globalCompositeOperation = 'screen';

  // 1. Soft bioluminescent underwater halo behind silhouette
  if (glowBoost > 0.08) {
    const auraR = S * 0.48;
    const aura = bufCtx.createRadialGradient(0, 0, S * 0.04, 0, 0, auraR);
    aura.addColorStop(0, `rgba(${waveRgb}, ${(0.11 * glowBoost).toFixed(3)})`);
    aura.addColorStop(0.55, `hsla(${secondaryHue}, 92%, 50%, ${(0.045 * glowBoost).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bufCtx.fillStyle = aura;
    bufCtx.beginPath();
    bufCtx.arc(0, 0, auraR, 0, Math.PI * 2);
    bufCtx.fill();
  }

  // 2. Multi-layered parallel flowing neon contour echoes radiating outward (audio-reactive ripples)
  const baseSpread = 3.2 * lw * (1 + (bass * 0.65 + mid * 0.45) * react);
  const baseRipple = (0.85 + (mid * 2.4 + bass * 1.4) * react) * lw;
  for (let k = 1; k <= 3; k++) {
    const offCurve = offsetClosedContour(outerCurve, k * baseSpread, baseRipple * k, k * 1.35);
    const pAlpha = Math.max(0.10, (0.56 - k * 0.14) * (0.85 + energy * 0.45));
    const hShift = ((k % 2 === 1 ? primaryHue : secondaryHue) + k * 8) % 360;
    if (k === 1 && glowBoost > 0.08) {
      bufCtx.save();
      bufCtx.shadowColor = `rgba(${waveRgb}, ${(0.55 * glowBoost).toFixed(2)})`;
      bufCtx.shadowBlur = Math.max(3, 8 * lw * glowBoost);
      bufCtx.strokeStyle = `hsla(${hShift}, 96%, 68%, ${Math.min(0.85, pAlpha).toFixed(2)})`;
      bufCtx.lineWidth = Math.max(0.7, 1.15 * lw);
      bufCtx.beginPath();
      traceClosed(offCurve);
      bufCtx.stroke();
      bufCtx.restore();
    } else {
      bufCtx.strokeStyle = `hsla(${hShift}, 96%, ${66 + k * 4}%, ${Math.min(0.78, pAlpha).toFixed(2)})`;
      bufCtx.lineWidth = Math.max(0.45, (1.1 - k * 0.22) * lw);
      bufCtx.beginPath();
      traceClosed(offCurve);
      bufCtx.stroke();
    }
  }

  // 3. Ethereal flowing underwater hair wisps drifting softly backward off the cascading hair contour
  const hairWisps = [
    [[-0.112, -0.365], [-0.185, -0.345, -0.255, -0.275, -0.295, -0.175]],
    [[-0.136, -0.295], [-0.215, -0.265, -0.275, -0.185, -0.305, -0.075]],
    [[-0.168, -0.215], [-0.238, -0.175, -0.285, -0.092, -0.308, 0.025]],
    [[-0.190, -0.145], [-0.248, -0.095, -0.285, -0.005, -0.298, 0.115]],
    [[-0.088, -0.402], [-0.162, -0.415, -0.248, -0.368, -0.302, -0.272]]
  ];
  const wAmp = (0.010 + (mid * 0.022 + bass * 0.012) * react) * S;
  hairWisps.forEach(([p0, seg], idx) => {
    const ph = idx * 1.15;
    const waveX = Math.sin(t * 1.75 * spd + ph) * wAmp;
    const waveY = Math.cos(t * 1.45 * spd + ph) * wAmp * 0.45;
    const wAlpha = Math.min(0.75, (0.36 + energy * 0.34) * (0.75 + glowBoost * 0.25));
    bufCtx.strokeStyle = idx % 2 === 0
      ? `rgba(${waveRgb}, ${wAlpha.toFixed(2)})`
      : `hsla(${secondaryHue}, 96%, 70%, ${(wAlpha * 0.85).toFixed(2)})`;
    bufCtx.lineWidth = Math.max(0.55, 0.92 * lw);
    bufCtx.beginPath();
    bufCtx.moveTo(p0[0] * S, p0[1] * S);
    bufCtx.bezierCurveTo(
      seg[0] * S + waveX * 0.35, seg[1] * S + waveY * 0.35,
      seg[2] * S + waveX * 0.72, seg[3] * S + waveY * 0.72,
      seg[4] * S + waveX, seg[5] * S + waveY
    );
    bufCtx.stroke();
  });

  // 4. Primary glowing neon outer contour + all 3 interior negative-space cutouts
  const strokeContourNeon = (curve, widthScale = 1.0, alphaScale = 1.0) => {
    if (glowBoost > 0.05) {
      bufCtx.save();
      bufCtx.shadowColor = `rgba(${waveRgb}, ${Math.min(0.96, 0.78 * glowBoost).toFixed(2)})`;
      bufCtx.shadowBlur = Math.max(4, 13 * lw * glowBoost);
      bufCtx.strokeStyle = `rgba(${waveRgb}, ${Math.min(0.52, 0.30 * glowBoost * alphaScale).toFixed(2)})`;
      bufCtx.lineWidth = Math.max(1.6, 3.6 * widthScale * lw);
      bufCtx.beginPath();
      traceClosed(curve);
      bufCtx.stroke();
      bufCtx.restore();
    }

    bufCtx.strokeStyle = `rgba(${waveRgb}, ${Math.min(0.98, 0.92 * alphaScale * (0.9 + energy * 0.18)).toFixed(2)})`;
    bufCtx.lineWidth = Math.max(0.85, 1.55 * widthScale * lw);
    bufCtx.beginPath();
    traceClosed(curve);
    bufCtx.stroke();

    bufCtx.strokeStyle = `rgba(${coreRgb}, ${Math.min(0.98, 0.94 * alphaScale).toFixed(2)})`;
    bufCtx.lineWidth = Math.max(0.48, 0.72 * widthScale * lw);
    bufCtx.beginPath();
    traceClosed(curve);
    bufCtx.stroke();
  };

  strokeContourNeon(outerCurve, 1.0, 1.0);
  holeCurves.forEach((hc) => strokeContourNeon(hc, 0.82, 0.88));

  bufCtx.restore();
}

function drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick, onlyType = null) {
  const goldHue = pal.primaryHue;
  const moodHue = pal.secondaryHue;
  const spd = p.particleSpeed || 1.0;
  const types = new Set(p.particles || []);
  if (p.sparkCount > 0) types.add('sparks');
  if (p.featherCount > 0) types.add('feathers');
  const match = (k) => !onlyType || onlyType === k;

  // 1. Sparks (outward radial)
  if (types.has('sparks') && match('sparks')) {
    const cnt = p.sparkCount || p.particleCount || 26;
    drawMilkSparks(bufCtx, bw, bh, cx, cy, unit, pal.rgb, { ...p, sparkCount: cnt, sparkSpeed: (p.sparkSpeed || 1.0) * spd }, bass + kick * 0.85, treble, t);
  }

  // 2. Embers (dreamy slow-rising golden & moonlit ash — NEVER jerky)
  if (types.has('embers') && match('embers')) {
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
  if (types.has('feathers') && match('feathers')) {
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
  if (types.has('petals') && match('petals')) {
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
  if (types.has('snow') && match('snow')) {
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
  if (types.has('rain') && match('rain')) {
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
  if (types.has('fireflies') && match('fireflies')) {
    drawWarpFireflies(bufCtx, bw, bh, imgX / bw, imgY / bh, p.imageScale * 1.15, kick * 0.5, 0.85, true, goldHue);
  }

  // 8. 3D Crystal Shards
  if (types.has('shards') && match('shards')) {
    drawWarpShards(bufCtx, bw, bh, cx, cy, bass, kick * 0.7, 0.85, true, moodHue);
  }

  // 9. Translucent Rising Bokeh Bubbles
  if (types.has('bubbles') && match('bubbles')) {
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

  // 10. Animated Flapping Luminous Butterflies
  if (types.has('butterflies') && match('butterflies')) {
    const cnt = Math.min(24, p.particleCount || 12);
    while (milkButterflies.length < cnt) milkButterflies.push(spawnMilkButterfly(true));
    if (milkButterflies.length > cnt) milkButterflies.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < milkButterflies.length; i++) {
      const bf = milkButterflies[i];
      bf.flapPhase += bf.flapSpeed * spd * (0.9 + treble * 0.5);
      bf.x += bf.vx * spd;
      bf.y += (bf.vy + Math.sin(bf.flapPhase * 0.4) * 0.002) * spd;
      if (bf.x < -0.14 || bf.x > 1.14 || bf.y < -0.1 || bf.y > 1.1) { milkButterflies[i] = spawnMilkButterfly(false); continue; }
      const bx = bf.x * bw, by = bf.y * bh;
      const flap = 0.25 + 0.75 * Math.abs(Math.sin(bf.flapPhase));
      const s = bf.size * (unit / 230);
      const h = (goldHue + bf.hueOff + 360) % 360;

      bufCtx.save();
      bufCtx.translate(bx, by);
      bufCtx.rotate(Math.atan2(bf.vy, bf.vx) + Math.PI / 2);
      bufCtx.fillStyle = `hsla(${h}, 96%, 72%, 0.80)`;
      for (const dir of [-1, 1]) {
        bufCtx.beginPath();
        bufCtx.ellipse(dir * s * 0.55 * flap, -s * 0.22, s * 0.65 * flap, s * 0.45, dir * 0.35, 0, Math.PI * 2);
        bufCtx.fill();
        bufCtx.beginPath();
        bufCtx.ellipse(dir * s * 0.42 * flap, s * 0.32, s * 0.45 * flap, s * 0.34, -dir * 0.3, 0, Math.PI * 2);
        bufCtx.fill();
      }
      bufCtx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      bufCtx.fillRect(-0.7, -s * 0.4, 1.4, s * 0.8);
      bufCtx.restore();
    }
    bufCtx.restore();
  }

  // 11. Floating Musical Notes (♪ ♫)
  if (types.has('notes') && match('notes')) {
    const cnt = Math.min(26, p.particleCount || 14);
    while (milkNotes.length < cnt) milkNotes.push(spawnMilkNote(true));
    if (milkNotes.length > cnt) milkNotes.length = cnt;

    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.textAlign = 'center';
    for (let i = 0; i < milkNotes.length; i++) {
      const nt = milkNotes[i];
      nt.phase += 0.03 * spd;
      nt.x += Math.sin(nt.phase) * 0.0012 * spd;
      nt.y -= nt.vy * spd * (0.85 + mid * 0.45);
      if (nt.y < -0.08) { milkNotes[i] = spawnMilkNote(false); continue; }
      const nx = nt.x * bw, ny = nt.y * bh;
      const fade = Math.sin(Math.max(0, Math.min(1, nt.y)) * Math.PI);
      const h = (moodHue + nt.hueOff + 360) % 360;
      bufCtx.font = `bold ${Math.round(nt.size * (unit / 230))}px sans-serif`;
      bufCtx.fillStyle = `hsla(${h}, 94%, 78%, ${(fade * 0.82).toFixed(2)})`;
      bufCtx.fillText(nt.glyph, nx, ny);
    }
    bufCtx.restore();
  }

  // 12. Shooting Comets / Meteors
  if (types.has('comet') && match('comet')) {
    const maxC = Math.max(2, Math.min(8, Math.round((p.particleCount || 18) / 6)));
    if (milkComets.length < maxC && Math.random() < 0.05 + kick * 0.08) {
      milkComets.push(spawnMilkComet());
    }
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.lineCap = 'round';
    for (let i = milkComets.length - 1; i >= 0; i--) {
      const cm = milkComets[i];
      cm.x += cm.vx * spd;
      cm.y += cm.vy * spd;
      cm.life -= 0.014 * spd;
      if (cm.life <= 0 || cm.x < -0.25 || cm.y > 1.25) { milkComets.splice(i, 1); continue; }
      const x1 = cm.x * bw, y1 = cm.y * bh;
      const x0 = x1 - cm.vx * bw * (cm.len / 12);
      const y0 = y1 - cm.vy * bh * (cm.len / 12);
      const h = (goldHue + cm.hueOff + 360) % 360;
      const g = bufCtx.createLinearGradient(x1, y1, x0, y0);
      g.addColorStop(0, `rgba(255, 255, 255, ${(cm.life * 0.95).toFixed(2)})`);
      g.addColorStop(0.35, `hsla(${h}, 98%, 72%, ${(cm.life * 0.7).toFixed(2)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bufCtx.strokeStyle = g;
      bufCtx.lineWidth = 2.0;
      bufCtx.beginPath();
      bufCtx.moveTo(x1, y1);
      bufCtx.lineTo(x0, y0);
      bufCtx.stroke();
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
  } else if (fb === 'swirl' || fb === 'vortex') {
    const z = Math.max(1.012, p.zoom) + kick * (fb === 'vortex' ? 0.048 : 0.032);
    const spin = (p.rot || (fb === 'vortex' ? 0.028 : 0.012)) + mid * (fb === 'vortex' ? 0.018 : 0.008);
    bufCtx.translate(cx, cy);
    bufCtx.rotate(spin);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = Math.min(0.86, Math.max(0.70, p.decay * 0.90));
    bufCtx.drawImage(prev, -cx, -cy);
  } else if (fb === 'kaleido') {
    const z = 1.022 + kick * 0.035;
    bufCtx.translate(cx, cy);
    bufCtx.rotate(Math.sin(t * 0.7) * 0.018);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = Math.min(0.84, Math.max(0.70, p.decay * 0.90));
    bufCtx.drawImage(prev, -cx, -cy);
  } else if (fb === 'ripple') {
    const z = 1.0 + Math.sin(t * 2.2) * 0.025 + kick * 0.03;
    bufCtx.translate(cx, cy);
    bufCtx.scale(z, z);
    bufCtx.globalAlpha = 0.80;
    bufCtx.drawImage(prev, -cx, -cy);
  } else if (fb === 'melt') {
    // True MilkDrop Liquid Melt / Dripping downward vertical ribbon displacement!
    const strips = 24;
    const sw = bw / strips;
    bufCtx.globalAlpha = Math.min(0.86, Math.max(0.74, p.decay * 0.92));
    for (let i = 0; i < strips; i++) {
      const sx = i * sw;
      const drip = 1.2 + (Math.sin(i * 0.72 + t * 2.2) * 0.5 + 0.5) * (2.6 + bass * 3.8);
      const sway = Math.sin(t * 1.8 + i * 0.55) * 0.45;
      bufCtx.drawImage(prev, sx, 0, sw + 0.6, bh, sx + sway, drip, sw + 0.6, bh);
    }
  } else if (fb === 'liquid') {
    // True Liquid Wave horizontal + vertical fluid glass displacement!
    const bands = 22;
    const sh = bh / bands;
    bufCtx.globalAlpha = Math.min(0.84, Math.max(0.72, p.decay * 0.90));
    for (let i = 0; i < bands; i++) {
      const sy = i * sh;
      const waveX = Math.sin(i * 0.55 + t * 3.2) * (2.2 + mid * 3.6 + kick * 2.2);
      const waveY = Math.cos(i * 0.42 - t * 2.4) * 0.9;
      bufCtx.drawImage(prev, 0, sy, bw, sh + 0.6, waveX, sy + waveY, bw, sh + 0.6);
    }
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

  const drawSubjectArtwork = () => {
    if (!(imageEl && nw > 0 && nh > 0)) return;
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
  };

  const drawCustomTextLayer = () => {
    if (!p.text) return;
    const phrases = p.text.split('|').map((s) => s.trim()).filter(Boolean);
    if (phrases.length === 0) return;

    const cycleSec = 5.5;
    const phraseIdx = Math.floor(t / cycleSec) % phrases.length;
    const localPhase = (t % cycleSec) / cycleSec;
    let displayStr = phrases[phraseIdx];
    const anim = p.textAnim || 'float';
    const style = p.textStyle || 'neon';

    if (anim === 'typewriter') {
      const chars = Math.max(1, Math.min(displayStr.length, Math.floor(localPhase * displayStr.length * 1.65)));
      displayStr = displayStr.slice(0, chars);
    }

    const basePx = Math.max(11, Math.round(unit * 0.115 * (p.textSize || 1.0)));
    let tx = cx;
    let ty = bh * (p.textY ?? 0.34);
    let alpha = 0.92;
    let scale = 1.0;

    if (anim === 'fade') {
      alpha = Math.sin(Math.min(1, localPhase) * Math.PI);
      alpha = Math.pow(Math.max(0, alpha), 0.55);
      ty -= localPhase * 8;
    } else if (anim === 'float') {
      ty += Math.sin(t * 1.6) * (unit * 0.028);
      tx += Math.cos(t * 0.9) * (unit * 0.018);
      scale = 1 + kick * 0.06;
    } else if (anim === 'marquee') {
      const span = bw + displayStr.length * basePx * 0.65;
      tx = bw + (displayStr.length * basePx * 0.3) - ((t * 44 * (p.particleSpeed || 1.0)) % span);
    } else if (anim === 'pulse') {
      scale = 0.94 + bass * 0.14 + kick * 0.22;
    } else if (anim === 'glitch') {
      if (kick > 0.36 || Math.random() < 0.08) {
        tx += (Math.random() - 0.5) * 10;
        ty += (Math.random() - 0.5) * 4;
      }
    }

    bufCtx.save();
    bufCtx.translate(tx, ty);
    bufCtx.scale(scale, scale);
    bufCtx.globalAlpha = Math.max(0.05, Math.min(1, alpha));
    bufCtx.textAlign = 'center';
    bufCtx.textBaseline = 'middle';
    const fontWeight = style === 'retro' ? 'italic 800' : '800';
    bufCtx.font = `${fontWeight} ${basePx}px "Segoe UI", Inter, system-ui, sans-serif`;

    if (style === 'retro' || anim === 'glitch') {
      bufCtx.globalCompositeOperation = 'screen';
      const off = anim === 'glitch' ? (2 + kick * 4) : 2.2;
      bufCtx.fillStyle = `hsla(${pal.secondaryHue}, 100%, 62%, 0.75)`;
      bufCtx.fillText(displayStr, -off, 0);
      bufCtx.fillStyle = `hsla(${pal.primaryHue}, 100%, 64%, 0.75)`;
      bufCtx.fillText(displayStr, off, 0);
      bufCtx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      bufCtx.fillText(displayStr, 0, 0);
    } else if (style === 'outline') {
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.strokeStyle = `hsla(${pal.primaryHue}, 98%, 74%, 0.92)`;
      bufCtx.lineWidth = Math.max(1.2, basePx * 0.06);
      bufCtx.strokeText(displayStr, 0, 0);
    } else if (style === 'solid') {
      bufCtx.globalCompositeOperation = 'source-over';
      bufCtx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      bufCtx.fillText(displayStr, 0, 0);
    } else {
      // 'neon' glow
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.shadowColor = `hsla(${pal.primaryHue}, 100%, 64%, 0.95)`;
      bufCtx.shadowBlur = Math.max(6, basePx * (0.45 + kick * 0.35));
      bufCtx.fillStyle = `hsla(${pal.primaryHue}, 95%, 86%, 0.96)`;
      bufCtx.fillText(displayStr, 0, 0);
    }
    bufCtx.restore();
  };

  const drawScanlinesPass = () => {
    if (!p.scanlines) return;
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
  };

  const drawPostEffects = () => {
    // Live Symmetry / Butterfly Mirror / Kaleidoscope Mandala Transform (sSymmetry=)
    const sym = p.symmetry || 'none';
    if (sym !== 'none') {
      if (!milkFxCanvas) {
        milkFxCanvas = document.createElement('canvas');
        milkFxCtx = milkFxCanvas.getContext('2d');
      }
      if (milkFxCanvas.width !== bw || milkFxCanvas.height !== bh) {
        milkFxCanvas.width = bw;
        milkFxCanvas.height = bh;
      }
      milkFxCtx.globalCompositeOperation = 'source-over';
      milkFxCtx.clearRect(0, 0, bw, bh);
      milkFxCtx.drawImage(buf, 0, 0);

      bufCtx.save();
      bufCtx.globalCompositeOperation = 'source-over';
      if (sym === 'mirrorx' || sym === 'quad') {
        // Mirror left half cleanly onto right half (Butterfly symmetry!)
        bufCtx.save();
        bufCtx.translate(bw, 0);
        bufCtx.scale(-1, 1);
        bufCtx.drawImage(milkFxCanvas, 0, 0, bw * 0.5, bh, 0, 0, bw * 0.5, bh);
        bufCtx.restore();
      }
      if (sym === 'mirrory' || sym === 'quad') {
        // Snapshot after X mirror when quad
        if (sym === 'quad') {
          milkFxCtx.clearRect(0, 0, bw, bh);
          milkFxCtx.drawImage(buf, 0, 0);
        }
        bufCtx.save();
        bufCtx.translate(0, bh);
        bufCtx.scale(1, -1);
        bufCtx.drawImage(milkFxCanvas, 0, 0, bw, bh * 0.5, 0, 0, bw, bh * 0.5);
        bufCtx.restore();
      }
      if (sym === 'kaleido6' || sym === 'kaleido8') {
        const folds = sym === 'kaleido8' ? 8 : 6;
        const wedge = (Math.PI * 2) / folds;
        const maxR = Math.hypot(bw, bh);
        bufCtx.fillStyle = bgFill;
        bufCtx.fillRect(0, 0, bw, bh);
        for (let k = 0; k < folds; k++) {
          bufCtx.save();
          bufCtx.translate(cx, cy);
          bufCtx.rotate(k * wedge);
          if (k % 2 === 1) bufCtx.scale(-1, 1);
          bufCtx.beginPath();
          bufCtx.moveTo(0, 0);
          bufCtx.arc(0, 0, maxR, -wedge * 0.52, wedge * 0.52);
          bufCtx.closePath();
          bufCtx.clip();
          bufCtx.drawImage(milkFxCanvas, -cx, -cy);
          bufCtx.restore();
        }
      }
      bufCtx.restore();
    }

    // Soft MilkDrop Optical Bloom (bBloom=1)
    if (p.bloom) {
      if (!milkFxCanvas) {
        milkFxCanvas = document.createElement('canvas');
        milkFxCtx = milkFxCanvas.getContext('2d');
      }
      if (milkFxCanvas.width !== bw || milkFxCanvas.height !== bh) {
        milkFxCanvas.width = bw;
        milkFxCanvas.height = bh;
      }
      milkFxCtx.clearRect(0, 0, bw, bh);
      milkFxCtx.drawImage(buf, 0, 0);
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.globalAlpha = 0.28 + kick * 0.16;
      bufCtx.filter = 'blur(5px)';
      bufCtx.drawImage(milkFxCanvas, 0, 0);
      bufCtx.filter = 'none';
      bufCtx.restore();
    }

    // RGB Chromatic Aberration Glitch on kicks (bChromatic=1)
    if (p.chromatic && (kick > 0.15 || bass > 0.35)) {
      if (!milkFxCanvas) {
        milkFxCanvas = document.createElement('canvas');
        milkFxCtx = milkFxCanvas.getContext('2d');
      }
      if (milkFxCanvas.width !== bw || milkFxCanvas.height !== bh) {
        milkFxCanvas.width = bw;
        milkFxCanvas.height = bh;
      }
      milkFxCtx.clearRect(0, 0, bw, bh);
      milkFxCtx.drawImage(buf, 0, 0);
      const shift = Math.max(1.5, (kick * 4.5 + bass * 1.6) * (bw / 320));
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'screen';
      bufCtx.globalAlpha = 0.22 + kick * 0.18;
      bufCtx.drawImage(milkFxCanvas, shift, 0);
      bufCtx.drawImage(milkFxCanvas, -shift, 0);
      bufCtx.restore();
    }

    // Retro Pixelate / Mosaic Filter (bPixelate=1)
    if (p.pixelate) {
      if (!milkFxCanvas) {
        milkFxCanvas = document.createElement('canvas');
        milkFxCtx = milkFxCanvas.getContext('2d');
      }
      if (milkFxCanvas.width !== bw || milkFxCanvas.height !== bh) {
        milkFxCanvas.width = bw;
        milkFxCanvas.height = bh;
      }
      const pw = Math.max(36, Math.round(bw / 5));
      const ph = Math.max(18, Math.round(bh / 5));
      milkFxCtx.clearRect(0, 0, bw, bh);
      milkFxCtx.imageSmoothingEnabled = false;
      milkFxCtx.drawImage(buf, 0, 0, pw, ph);
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'source-over';
      bufCtx.imageSmoothingEnabled = false;
      bufCtx.clearRect(0, 0, bw, bh);
      bufCtx.drawImage(milkFxCanvas, 0, 0, pw, ph, 0, 0, bw, bh);
      bufCtx.restore();
    }

    // VJ Beat Solarize / Color Invert Pulse on strong kicks (bSolarize=1)
    if (p.solarize && kick > 0.48) {
      bufCtx.save();
      bufCtx.globalCompositeOperation = 'difference';
      bufCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.82, (kick - 0.42) * 1.5).toFixed(2)})`;
      bufCtx.fillRect(0, 0, bw, bh);
      bufCtx.restore();
    }
  };

  // 3-6. Render in custom z-order (sLayerOrder=back,...,front) or classic default order
  if (p.layerOrder && p.layerOrder.length > 0) {
    const drawn = new Set();
    const renderItem = (rawId) => {
      const id = rawId === 'image' ? 'custom_image' : rawId;
      if (drawn.has(id)) return;
      drawn.add(id);
      if (id === 'custom_image') {
        drawSubjectArtwork();
      } else if (id === 'custom_text' || id === 'text') {
        drawCustomTextLayer();
      } else if (id === 'bScanlines') {
        drawScanlinesPass();
      } else if (id === 'bIncludeMilkWaves') {
        if (p.includeMilkWaves) drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, treble, t, corsSilent, hueShift, prev, null, freqData);
      } else if (id.startsWith('p:')) {
        drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick, id.slice(2));
      } else if (['sparks', 'embers', 'feathers', 'petals', 'snow', 'rain', 'fireflies', 'shards', 'bubbles', 'butterflies', 'notes', 'comet'].includes(id)) {
        drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick, id);
      } else {
        drawModularStageLayers(bufCtx, bw, bh, cx, cy, imgX, imgY, footY, drawW, drawH, unit, p, pal, freqData, timeData, bass, mid, treble, t, kick, corsSilent, id);
      }
    };

    p.layerOrder.forEach(renderItem);

    // Draw any active items omitted from sLayerOrder so nothing disappears silently
    const fallbackOrder = [
      'bNebula', 'bPlasma', 'bCaustics', 'bGalaxy', 'bHorizon', 'bStarfield', 'bWormhole', 'bTunnelRings',
      'bInfinityMirror', 'bBlackHole', 'bRetroSun', 'bRetroMountains', 'bMatrix', 'bRunway',
      'bFlowField', 'bPlexus', 'bMagField', 'bAttractor', 'bSilhouette', 'bImageRays', 'bLasers',
      'bGoldenSpiral', 'bMandala', 'bSacredGeo', 'bMagicCircle', 'bHalo', 'bButterfly', 'bSpirograph',
      'bTesseract', 'bFractal', 'bMetaballs', 'bFlame', 'bDNAHelix', 'bOrbitOrbs', 'bRingEq',
      'bImageAurora', 'bWingSilk', 'bShockwave', 'bFireworks', 'bTesla', 'bLightning',
      'bFootRipple', 'bRetroWave', 'bRetroBars', 'bIncludeMilkWaves', 'bLiquidDrip', 'bLiquidWave', 'bFog',
      'p:sparks', 'p:embers', 'p:feathers', 'p:petals', 'p:snow', 'p:rain', 'p:fireflies', 'p:shards',
      'p:bubbles', 'p:butterflies', 'p:notes', 'p:comet',
      'custom_image', 'custom_text', 'bScanlines'
    ];
    fallbackOrder.forEach(renderItem);
    drawPostEffects();
  } else {
    drawModularStageLayers(bufCtx, bw, bh, cx, cy, imgX, imgY, footY, drawW, drawH, unit, p, pal, freqData, timeData, bass, mid, treble, t, kick, corsSilent);
    if (p.includeMilkWaves) {
      drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, treble, t, corsSilent, hueShift, prev, null, freqData);
    }
    drawModularParticles(bufCtx, bw, bh, cx, cy, imgX, imgY, unit, p, pal, bass, mid, treble, t, kick);
    drawSubjectArtwork();
    drawCustomTextLayer();
    drawPostEffects();
    drawScanlinesPass();
  }
}

function drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, treble, t, corsSilent, hueShift = 0, prevCanvas = null, frameEnv = null, freqData = null) {
  const sampleWave = (idx, total) => {
    if (!corsSilent && timeData && timeData.length > 0) {
      const ti = Math.floor((idx / total) * timeData.length);
      return (timeData[ti] - 128) / 128;
    }
    const ph = (idx / total) * Math.PI * 4;
    return Math.sin(ph + t * 3.1) * (0.35 + bass * 0.42) + Math.cos(ph * 2.1 - t * 2.2) * (0.2 + mid * 0.34);
  };

  const sampleSpec = (idx, total) => {
    if (!corsSilent && freqData && freqData.length > 0) {
      const fi = Math.floor((idx / total) * Math.min(48, freqData.length));
      return (freqData[fi] || 0) / 255;
    }
    return 0.25 + 0.5 * Math.abs(Math.sin((idx / total) * Math.PI * 5 + t * 3.2)) * (0.4 + bass * 0.6);
  };

  // Custom Shapes (shapecode_0..3) with EEL2 per_frame + Textured Shape support (50.2% of MD2 presets!)
  if (p.shapes.length > 0) {
    p.shapes.forEach((sh, idx) => {
      let sxN = sh.x, syN = sh.y, radN = sh.rad, angN = sh.ang, sidesN = sh.sides;
      let rN = sh.r, gN = sh.g, bN = sh.b, aN = sh.a;
      let r2N = sh.r2, g2N = sh.g2, b2N = sh.b2, a2N = sh.a2;
      let brN = sh.br, bgN = sh.bg, bbN = sh.bb, baN = sh.ba;
      let texturedN = sh.textured, texZoomN = sh.texZoom || 1.0, texAngN = sh.texAng || 0;
      let additiveN = sh.additive;

      if (sh.perFrameAst && frameEnv) {
        const sEnv = Object.assign({}, frameEnv, {
          x: sxN, y: syN, rad: radN, ang: angN, sides: sidesN,
          r: rN, g: gN, b: bN, a: aN, r2: r2N, g2: g2N, b2: b2N, a2: a2N,
          border_r: brN, border_g: bgN, border_b: bbN, border_a: baN,
          textured: texturedN ? 1 : 0, tex_zoom: texZoomN, tex_ang: texAngN,
          additive: additiveN ? 1 : 0, instance: idx
        });
        runEelBlock(sh.perFrameAst, sEnv);
        sxN = clampNum(sEnv.x, -0.2, 1.2, sxN);
        syN = clampNum(sEnv.y, -0.2, 1.2, syN);
        radN = clampNum(sEnv.rad, 0.02, 1.2, radN);
        angN = Number.isFinite(sEnv.ang) ? sEnv.ang : angN;
        sidesN = Math.max(3, Math.min(64, Math.round(clampNum(sEnv.sides, 3, 64, sidesN))));
        rN = clampNum(sEnv.r, 0, 1, rN); gN = clampNum(sEnv.g, 0, 1, gN); bN = clampNum(sEnv.b, 0, 1, bN); aN = clampNum(sEnv.a, 0, 1, aN);
        r2N = clampNum(sEnv.r2, 0, 1, r2N); g2N = clampNum(sEnv.g2, 0, 1, g2N); b2N = clampNum(sEnv.b2, 0, 1, b2N); a2N = clampNum(sEnv.a2, 0, 1, a2N);
        brN = clampNum(sEnv.border_r, 0, 1, brN); bgN = clampNum(sEnv.border_g, 0, 1, bgN); bbN = clampNum(sEnv.border_b, 0, 1, bbN); baN = clampNum(sEnv.border_a, 0, 1, baN);
        texturedN = sEnv.textured >= 0.5;
        texZoomN = clampNum(sEnv.tex_zoom, 0.2, 4.0, texZoomN);
        texAngN = Number.isFinite(sEnv.tex_ang) ? sEnv.tex_ang : texAngN;
        additiveN = sEnv.additive >= 0.5;
      } else {
        angN = sh.ang + t * (0.6 + idx * 0.25);
        radN = sh.rad * (0.55 + bass * 0.45);
      }

      const sx = bw * sxN;
      const sy = bh * (1 - syN);
      const rPx = Math.min(bw, bh) * radN;

      bufCtx.save();
      bufCtx.globalCompositeOperation = additiveN ? 'screen' : 'source-over';
      bufCtx.translate(sx, sy);
      bufCtx.rotate(angN);
      bufCtx.beginPath();
      for (let s = 0; s <= sidesN; s++) {
        const a = (s / sidesN) * Math.PI * 2;
        const px = Math.cos(a) * rPx;
        const py = Math.sin(a) * rPx;
        if (s === 0) bufCtx.moveTo(px, py);
        else bufCtx.lineTo(px, py);
      }
      bufCtx.closePath();

      // Textured Shape: paint previous feedback frame inside polygon!
      if (texturedN && prevCanvas) {
        bufCtx.save();
        bufCtx.clip();
        bufCtx.rotate(texAngN);
        bufCtx.scale(texZoomN, texZoomN);
        bufCtx.globalAlpha = Math.max(0.25, Math.min(0.92, aN));
        bufCtx.drawImage(prevCanvas, -bw * 0.5, -bh * 0.5);
        bufCtx.restore();
      }

      const fillA = Math.min(texturedN ? 0.28 : 0.48, aN * 0.65);
      if (fillA > 0.01 || a2N > 0.01) {
        const grad = bufCtx.createRadialGradient(0, 0, 1, 0, 0, Math.max(2, rPx));
        grad.addColorStop(0, `rgba(${Math.round(rN * 255)}, ${Math.round(gN * 255)}, ${Math.round(bN * 255)}, ${fillA.toFixed(2)})`);
        grad.addColorStop(1, `rgba(${Math.round(r2N * 255)}, ${Math.round(g2N * 255)}, ${Math.round(b2N * 255)}, ${(a2N * 0.42).toFixed(2)})`);
        bufCtx.fillStyle = grad;
        bufCtx.fill();
      }

      if (baN > 0.02) {
        bufCtx.strokeStyle = `rgba(${Math.round(brN * 255)}, ${Math.round(bgN * 255)}, ${Math.round(bbN * 255)}, ${Math.min(0.88, baN).toFixed(2)})`;
        bufCtx.lineWidth = 1.5;
        bufCtx.stroke();
      }
      bufCtx.restore();
    });
  }

  // Primary MilkDrop Wave (nWaveMode 0..7)
  let waveAlpha = Math.min(1, frameEnv && Number.isFinite(frameEnv.wave_a) ? frameEnv.wave_a : p.waveAlpha);
  if (p.modWaveAlpha) {
    waveAlpha *= Math.min(1, 0.25 + (bass + mid) * 0.65);
  }
  if (waveAlpha > 0.02) {
    let rC = frameEnv && Number.isFinite(frameEnv.wave_r) ? clampNum(frameEnv.wave_r, 0, 1, p.waveR) : p.waveR;
    let gC = frameEnv && Number.isFinite(frameEnv.wave_g) ? clampNum(frameEnv.wave_g, 0, 1, p.waveG) : p.waveG;
    let bC = frameEnv && Number.isFinite(frameEnv.wave_b) ? clampNum(frameEnv.wave_b, 0, 1, p.waveB) : p.waveB;
    if (!p.perFrameAst && p.animHue) {
      rC = Math.max(0.15, Math.min(1, rC + Math.sin(t * 1.1 + hueShift) * 0.35));
      gC = Math.max(0.15, Math.min(1, gC + Math.sin(t * 1.4 + 2.1) * 0.35));
      bC = Math.max(0.15, Math.min(1, bC + Math.sin(t * 1.7 + 4.2) * 0.35));
    }
    if (p.maxWaveColor) {
      const m = Math.max(rC, gC, bC, 0.05);
      rC = Math.min(1, rC / m); gC = Math.min(1, gC / m); bC = Math.min(1, bC / m);
    }
    const strokeCol = `rgba(${Math.round(rC * 255)}, ${Math.round(gC * 255)}, ${Math.round(bC * 255)}, ${waveAlpha.toFixed(2)})`;
    const wx = bw * (frameEnv && Number.isFinite(frameEnv.wave_x) ? clampNum(frameEnv.wave_x, 0.02, 0.98, p.waveX) : p.waveX);
    const wy = bh * (1 - (frameEnv && Number.isFinite(frameEnv.wave_y) ? clampNum(frameEnv.wave_y, 0.02, 0.98, p.waveY) : p.waveY));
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

  // Custom Waves (wavecode_0..3) with EEL2 per_frame + per_point evaluation (49.5% of MD2 presets!)
  if (p.waves.length > 0) {
    p.waves.forEach((cw, idx) => {
      bufCtx.save();
      bufCtx.globalCompositeOperation = cw.additive ? 'screen' : 'source-over';
      const wEnv = frameEnv ? Object.assign({}, frameEnv) : {
        time: t, bass: bass * 1.5, mid: mid * 1.5, treb: treble * 1.5,
        bass_att: bass * 1.4, mid_att: mid * 1.4, treb_att: treble * 1.4, pi: Math.PI
      };
      wEnv.r = cw.r; wEnv.g = cw.g; wEnv.b = cw.b; wEnv.a = cw.a;
      if (cw.perFrameAst) runEelBlock(cw.perFrameAst, wEnv);

      const baseR = clampNum(wEnv.r, 0, 1, cw.r);
      const baseG = clampNum(wEnv.g, 0, 1, cw.g);
      const baseB = clampNum(wEnv.b, 0, 1, cw.b);
      const baseA = clampNum(wEnv.a, 0, 1, cw.a);
      bufCtx.lineWidth = (cw.thick ? 2.4 : 1.4) + bass * 1.1;
      bufCtx.lineCap = 'round';

      if (cw.perPointAst) {
        const pts = Math.min(64, Math.max(20, cw.samples));
        let prevX = null, prevY = null;
        for (let i = 0; i <= pts; i++) {
          const frac = i / pts;
          const v1 = cw.spectrum ? sampleSpec(i, pts) * cw.scaling : sampleWave(i, pts) * cw.scaling;
          const v2 = cw.spectrum ? sampleSpec((i + 7) % pts, pts) * cw.scaling : sampleWave((i + 11) % pts, pts) * cw.scaling;
          wEnv.sample = frac;
          wEnv.value1 = v1;
          wEnv.value2 = v2;
          wEnv.x = frac;
          wEnv.y = 0.5 + v1 * 0.25;
          wEnv.r = baseR; wEnv.g = baseG; wEnv.b = baseB; wEnv.a = baseA;
          runEelBlock(cw.perPointAst, wEnv);

          const px = clampNum(wEnv.x, -0.5, 1.5, frac) * bw;
          const py = (1 - clampNum(wEnv.y, -0.5, 1.5, 0.5)) * bh;
          const pr = clampNum(wEnv.r, 0, 1, baseR);
          const pg = clampNum(wEnv.g, 0, 1, baseG);
          const pb = clampNum(wEnv.b, 0, 1, baseB);
          const pa = clampNum(wEnv.a, 0, 1, baseA);
          if (pa > 0.02) {
            const col = `rgba(${Math.round(pr * 255)}, ${Math.round(pg * 255)}, ${Math.round(pb * 255)}, ${Math.min(0.95, pa).toFixed(2)})`;
            if (cw.dots) {
              bufCtx.fillStyle = col;
              bufCtx.fillRect(px - 1, py - 1, cw.thick ? 2.6 : 1.8, cw.thick ? 2.6 : 1.8);
            } else if (prevX !== null) {
              bufCtx.strokeStyle = col;
              bufCtx.beginPath();
              bufCtx.moveTo(prevX, prevY);
              bufCtx.lineTo(px, py);
              bufCtx.stroke();
            }
          }
          prevX = px; prevY = py;
        }
      } else {
        const col = `rgba(${Math.round(baseR * 255)}, ${Math.round(baseG * 255)}, ${Math.round(baseB * 255)}, ${baseA.toFixed(2)})`;
        bufCtx.strokeStyle = col;
        bufCtx.fillStyle = col;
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
      }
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

  // 0. Evaluate classic MilkDrop2 EEL2 per_frame equations (used by 98.3% of 50k presets!)
  if (!p._eelEnv) {
    p._eelEnv = { pi: Math.PI };
    for (let q = 1; q <= 32; q++) p._eelEnv['q' + q] = 0;
    for (let k = 1; k <= 8; k++) p._eelEnv['t' + k] = 0;
  }
  const env = p._eelEnv;
  p._frameCount = (p._frameCount || 0) + 1;
  env.time = t;
  env.frame = p._frameCount;
  env.fps = 60;
  env.bass = bass * 1.65;
  env.mid = mid * 1.65;
  env.treb = treble * 1.65;
  env.bass_att = (env.bass_att || 1) * 0.85 + env.bass * 0.15;
  env.mid_att = (env.mid_att || 1) * 0.85 + env.mid * 0.15;
  env.treb_att = (env.treb_att || 1) * 0.85 + env.treb * 0.15;
  env.zoom = p.zoom; env.rot = p.rot; env.cx = p.cx; env.cy = p.cy;
  env.dx = p.dx; env.dy = p.dy; env.sx = p.sx; env.sy = p.sy;
  env.decay = p.decay;
  env.wave_r = p.waveR; env.wave_g = p.waveG; env.wave_b = p.waveB;
  env.wave_a = p.waveAlpha; env.wave_x = p.waveX; env.wave_y = p.waveY;
  env.ob_size = p.obSize; env.ob_r = p.obR; env.ob_g = p.obG; env.ob_b = p.obB; env.ob_a = p.obA;
  env.ib_size = p.ibSize; env.ib_r = p.ibR; env.ib_g = p.ibG; env.ib_b = p.ibB; env.ib_a = p.ibA;
  env.mv_x = p.mvX; env.mv_y = p.mvY; env.mv_dx = p.mvDx; env.mv_dy = p.mvDy;
  env.mv_l = p.mvL; env.mv_r = p.mvR; env.mv_g = p.mvG; env.mv_b = p.mvB; env.mv_a = p.mvA;

  if (!p._eelInited && p.perFrameInitAst) {
    runEelBlock(p.perFrameInitAst, env);
    p._eelInited = true;
  }
  if (p.perFrameAst) {
    runEelBlock(p.perFrameAst, env);
  }

  const fCx = clampNum(env.cx, 0.1, 0.9, p.cx);
  const fCy = clampNum(env.cy, 0.1, 0.9, p.cy);
  const cx = bw * fCx;
  const cy = bh * fCy;
  const fZoom = clampNum(env.zoom, 0.88, 1.18, p.zoom);
  const fRot = clampNum(env.rot, -0.22, 0.22, p.rot);
  const fDx = clampNum(env.dx, -0.08, 0.08, p.dx);
  const fDy = clampNum(env.dy, -0.08, 0.08, p.dy);
  const fSx = clampNum(env.sx, 0.88, 1.14, p.sx);
  const fSy = clampNum(env.sy, 0.88, 1.14, p.sy);
  const fDecay = clampNum(env.decay, 0.78, 0.985, p.decay);

  // 1. Snapshot current frame
  prevCtx.globalCompositeOperation = 'source-over';
  prevCtx.clearRect(0, 0, bw, bh);
  prevCtx.drawImage(buf, 0, 0);

  // 2. Energy-conserving MilkDrop warp transform + smart per_pixel warp approximation
  const dynZoom = p.perFrameAst ? fZoom : (fZoom + (p.animZoom ? bass * 0.038 : bass * 0.02));
  const dynRot = p.perFrameAst ? fRot : (fRot + (p.animRot ? Math.sin(t * 0.8) * 0.018 + mid * 0.012 : mid * 0.007));
  const shiftX = fDx * bw;
  const shiftY = fDy * bh;

  const echoWeight = p.echoAlpha > 0.02 ? Math.min(0.28, p.echoAlpha * 0.55) : 0;
  const mainWeight = Math.min(0.86, fDecay * 0.90) * (1 - echoWeight * 0.75);

  bufCtx.save();
  bufCtx.globalCompositeOperation = 'source-over';
  bufCtx.fillStyle = '#05070f';
  bufCtx.fillRect(0, 0, bw, bh);

  if (p.perPixelWarp === 'liquid') {
    const bands = 18;
    const sh = bh / bands;
    bufCtx.globalAlpha = mainWeight;
    for (let i = 0; i < bands; i++) {
      const sy = i * sh;
      const wx = Math.sin(i * 0.5 + t * 2.8) * (1.8 + mid * 3.0) + shiftX;
      bufCtx.drawImage(prev, 0, sy, bw, sh + 0.6, wx, sy + shiftY, bw, sh + 0.6);
    }
  } else if (p.perPixelWarp === 'melt') {
    const strips = 18;
    const sw = bw / strips;
    bufCtx.globalAlpha = mainWeight;
    for (let i = 0; i < strips; i++) {
      const sx = i * sw;
      const dyP = 0.8 + (Math.sin(i * 0.7 + t * 2.1) * 0.5 + 0.5) * (2.2 + bass * 2.8) + shiftY;
      bufCtx.drawImage(prev, sx, 0, sw + 0.6, bh, sx + shiftX, dyP, sw + 0.6, bh);
    }
  } else {
    const extraRot = p.perPixelWarp === 'swirl' ? (Math.sin(t * 0.9) * 0.014 + mid * 0.01) : 0;
    const extraZoom = p.perPixelWarp === 'ripple' ? (Math.sin(t * 2.4) * 0.022 + kick * 0.024) : 0;
    bufCtx.translate(cx + shiftX, cy + shiftY);
    bufCtx.rotate(dynRot + extraRot);
    bufCtx.scale((dynZoom + extraZoom) * fSx, (dynZoom + extraZoom) * fSy);
    bufCtx.globalAlpha = mainWeight;
    bufCtx.drawImage(prev, -cx, -cy);
  }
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

  // Outer Border (ob_*) & Inner Border (ib_*)
  const obSizeN = clampNum(env.ob_size, 0, 0.08, p.obSize);
  const obAN = clampNum(env.ob_a, 0, 1, p.obA);
  const obPx = (obSizeN > 0.002 && obAN > 0.02) ? Math.max(1, Math.min(bw, bh) * obSizeN) : 0;
  if (obPx > 0) {
    bufCtx.save();
    bufCtx.strokeStyle = `rgba(${Math.round(clampNum(env.ob_r, 0, 1, p.obR) * 255)}, ${Math.round(clampNum(env.ob_g, 0, 1, p.obG) * 255)}, ${Math.round(clampNum(env.ob_b, 0, 1, p.obB) * 255)}, ${obAN.toFixed(2)})`;
    bufCtx.lineWidth = obPx;
    bufCtx.strokeRect(obPx * 0.5, obPx * 0.5, bw - obPx, bh - obPx);
    bufCtx.restore();
  }
  const ibSizeN = clampNum(env.ib_size, 0, 0.08, p.ibSize);
  const ibAN = clampNum(env.ib_a, 0, 1, p.ibA);
  if (ibSizeN > 0.002 && ibAN > 0.02) {
    const ibPx = Math.max(1, Math.min(bw, bh) * ibSizeN);
    const inset = obPx + ibPx * 0.5;
    bufCtx.save();
    bufCtx.strokeStyle = `rgba(${Math.round(clampNum(env.ib_r, 0, 1, p.ibR) * 255)}, ${Math.round(clampNum(env.ib_g, 0, 1, p.ibG) * 255)}, ${Math.round(clampNum(env.ib_b, 0, 1, p.ibB) * 255)}, ${ibAN.toFixed(2)})`;
    bufCtx.lineWidth = ibPx;
    bufCtx.strokeRect(inset, inset, Math.max(2, bw - inset * 2), Math.max(2, bh - inset * 2));
    bufCtx.restore();
  }

  // Motion Vectors Grid (mv_x, mv_y, mv_dx, mv_dy, mv_l, mv_r/g/b/a — 13.7% of MD2 presets!)
  const mvAN = clampNum(env.mv_a, 0, 1, p.mvA);
  if (mvAN > 0.02) {
    const cols = Math.max(2, Math.min(28, Math.round(clampNum(env.mv_x, 2, 28, p.mvX))));
    const rows = Math.max(2, Math.min(20, Math.round(clampNum(env.mv_y, 2, 20, p.mvY))));
    const mvLen = clampNum(env.mv_l, 0, 4, p.mvL);
    const mvOffX = clampNum(env.mv_dx, -1, 1, p.mvDx) * (bw / cols);
    const mvOffY = clampNum(env.mv_dy, -1, 1, p.mvDy) * (bh / rows);
    const mvCol = `rgba(${Math.round(clampNum(env.mv_r, 0, 1, p.mvR) * 255)}, ${Math.round(clampNum(env.mv_g, 0, 1, p.mvG) * 255)}, ${Math.round(clampNum(env.mv_b, 0, 1, p.mvB) * 255)}, ${Math.min(0.85, mvAN).toFixed(2)})`;
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.strokeStyle = mvCol;
    bufCtx.fillStyle = mvCol;
    bufCtx.lineWidth = 1.2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = ((c + 0.5) / cols) * bw + mvOffX;
        const py = ((r + 0.5) / rows) * bh + mvOffY;
        const vx = ((px - cx) * (dynZoom - 1) - (py - cy) * dynRot + shiftX) * (2.5 + mvLen * 3.5);
        const vy = ((py - cy) * (dynZoom - 1) + (px - cx) * dynRot + shiftY) * (2.5 + mvLen * 3.5);
        if (mvLen < 0.08) {
          bufCtx.fillRect(px - 1, py - 1, 2, 2);
        } else {
          bufCtx.beginPath();
          bufCtx.moveTo(px, py);
          bufCtx.lineTo(px + vx, py + vy);
          bufCtx.stroke();
        }
      }
    }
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

  // 3-5. Classic MilkDrop shapes (with EEL2 + textured), primary wave & custom EEL2 waves
  drawMilkShapesAndWaves(bufCtx, bw, bh, cx, cy, timeData, p, bass, mid, treble, t, corsSilent, hueShift, prev, env, freqData);

  // 6. Classic MilkDrop2 post-filters (bDarken, bBrighten, bInvert, bSolarize)
  if (p.darkenFilter) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'multiply';
    bufCtx.fillStyle = 'rgba(215, 220, 232, 0.25)';
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }
  if (p.brightenFilter) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'screen';
    bufCtx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }
  if (p.invertFilter) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'difference';
    bufCtx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }
  if (p.solarize && kick > 0.45) {
    bufCtx.save();
    bufCtx.globalCompositeOperation = 'difference';
    bufCtx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    bufCtx.fillRect(0, 0, bw, bh);
    bufCtx.restore();
  }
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
let customProfileName = localStorage.getItem('customProfileName') || '';
let customCoverImgObj = null;

function applyProfileNameUI() {
  const cleanName = String(customProfileName || '').trim();
  const displayName = cleanName || 'Arch Radio';

  const topbarName = document.getElementById('topbarProfileName');
  const topbarTrigger = document.getElementById('topbarProfileTrigger');
  if (topbarName) topbarName.innerText = cleanName;
  if (topbarTrigger) {
    topbarTrigger.classList.toggle('has-name', !!cleanName);
    topbarTrigger.title = cleanName ? `${cleanName} · Menu` : 'Menu';
  }

  const menuName = document.getElementById('appMenuProfileName');
  if (menuName) {
    menuName.innerText = displayName;
    menuName.title = displayName;
  }

  const descEl = document.getElementById('customCoverDesc');
  if (descEl) {
    descEl.innerText = cleanName || (customCoverDataUrl ? (customCoverName || 'Custom Avatar') : 'Arch Radio');
    descEl.title = descEl.innerText;
  }

  const inputEl = document.getElementById('profileNameInput');
  if (inputEl && document.activeElement !== inputEl && inputEl.value !== customProfileName) {
    inputEl.value = customProfileName;
  }
}

function setCustomProfileName(val) {
  customProfileName = String(val || '').slice(0, 22);
  try {
    if (customProfileName.trim()) {
      localStorage.setItem('customProfileName', customProfileName.trim());
    } else {
      localStorage.removeItem('customProfileName');
    }
  } catch {}
  applyProfileNameUI();
}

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

  const avatarSrc = hasPic ? customCoverDataUrl : 'public/icon-128.png';
  document.documentElement.style.setProperty('--profile-cover-image', `url("${avatarSrc}")`);
  const profileImgBox = document.getElementById('profileAvatarImg');
  if (profileImgBox) {
    profileImgBox.innerHTML = `<img src="${avatarSrc}" alt="Avatar">`;
  }

  const appMenuAvatarImg = document.getElementById('appMenuAvatarImg');
  if (appMenuAvatarImg) {
    appMenuAvatarImg.src = avatarSrc;
  }

  document.querySelectorAll('.menu-avatar-img').forEach((imgEl) => {
    if (hasPic) {
      imgEl.src = customCoverDataUrl;
    } else {
      imgEl.removeAttribute('src');
    }
  });

  const settingsResetBtn = document.getElementById('settingsResetPicBtn');
  if (settingsResetBtn) settingsResetBtn.style.display = hasPic ? 'inline-flex' : 'none';

  applyProfileNameUI();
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
    const activityOverlay = document.getElementById('activityOverlay');
    if (activityOverlay) activityOverlay.classList.remove('active');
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

  // Double-click expanded Dynamic Island to return to Normal, right-click to pick visualizers
  const islandEl = document.getElementById('dynamicIsland');
  if (islandEl) {
    islandEl.addEventListener('dblclick', (e) => {
      if (!document.body.classList.contains('island-open')) return;
      if (e.target.closest('button, input, select, a')) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof setPlayerMode === 'function') {
        setPlayerMode('normal');
      }
    });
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
