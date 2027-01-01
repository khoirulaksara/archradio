
let currentRadios = []
let playingRadio = null // { id, name, logo, stream, page, indexOnPage }
let currentPage = 1
const limitPerPage = 25;
let searchQuery = "";
let showFavoritesOnly = false;
let viewMode = 'all'; // 'all' | 'recent' | 'favorites'
function isLocalListView() { return viewMode === 'favorites' || viewMode === 'recent'; }
let lastRenderedMetaKey = '';
let lastRenderedMetaText = '';
let favorites = JSON.parse(localStorage.getItem('radioFavorites') || '[]')

let audio = new Audio()
audio.crossOrigin = "anonymous";
let hls = null
let isPlaying = false
let connectionTimeout = null;

// Audio Normalizer, 10-Band EQ & Smooth Fade Nodes
let audioCtx = null;
let source = null;
let eqFilters = [];
let fxSpatialIn = null;
let fxSpatialOut = null;
let fxVintageIn = null;
let fxVintageOut = null;
let lastNotifiedTrackKey = '';
let lastDiscordSentKey = '';
let discordSessionStartSec = Math.floor(Date.now() / 1000);
let compressor = null;
let analyser = null;
let fadeGain = null;
let duckGain = null;
let masterGain = null;
let isAudioDucked = false;
let pausedByDucking = false;
let pausedByDuckingAt = 0;

const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const EQ_PRESETS = {
  flat:       { label: 'Flat',         gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  radio:      { label: 'Radio / Vocal', gains: [-1, 0, 1.5, 2.5, 3, 2.5, 1.5, 0.5, 0, -1] },
  bass:       { label: 'Bass Boost',   gains: [6, 5, 3.5, 1.5, 0, 0, 0, 0.5, 1, 1] },
  pop:        { label: 'Pop',          gains: [-1.5, 1, 3, 3.5, 1.5, -0.5, -1, 1, 2.5, 3] },
  rock:       { label: 'Rock',         gains: [4.5, 3, 1.5, -1, -1.5, 0.5, 2.5, 3.5, 4, 3.5] },
  jazz:       { label: 'Jazz',         gains: [2.5, 2, 1, 2, -1.5, -1.5, 0, 1.5, 2.5, 3] },
  acoustic:   { label: 'Acoustic',     gains: [3, 2.5, 1, 1, 1.5, 1.5, 2, 2.5, 2, 1.5] },
  electronic: { label: 'Electronic',   gains: [5, 4, 1.5, 0, -1.5, 1.5, 1, 2, 4, 4.5] },
  loudness:   { label: 'Loudness',     gains: [5, 3.5, 1, -1, -1.5, -1, 0, 1.5, 3.5, 4.5] },
  treble:     { label: 'Treble',       gains: [-1, -1, 0, 0, 0.5, 1.5, 3, 4.5, 5.5, 6] }
};

let eqState = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('radioEQ') || 'null');
    if (saved && Array.isArray(saved.gains) && saved.gains.length === 10) {
      return {
        enabled: !!saved.enabled,
        preset: typeof saved.preset === 'string' ? saved.preset : 'flat',
        gains: saved.gains.map((v) => Math.max(-12, Math.min(12, Number(v) || 0)))
      };
    }
  } catch {}
  return { enabled: false, preset: 'flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
})();

function saveEQState() {
  try { localStorage.setItem('radioEQ', JSON.stringify(eqState)); } catch {}
}
const _savedVol = localStorage.getItem('radioVolume');
let currentVolume = _savedVol !== null ? Math.max(0, Math.min(1, parseFloat(_savedVol))) : 1;
let lastNonZeroVolume = (() => {
  const saved = parseFloat(localStorage.getItem('radioLastVolume') || '');
  if (Number.isFinite(saved) && saved > 0.01) return Math.min(1, saved);
  return currentVolume > 0.01 ? currentVolume : 0.8;
})();
function getMasterVolume() {
  return Number.isFinite(currentVolume) ? currentVolume : 1;
}
let dataArray = null;
let timeDataArray = null;
let peakData = []; // To store falling caps
let particles = []; // To store persistent floating particles
let animationId = null;

function initAudioGraph() {
  if (audioCtx) return; // Already initialized
  
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    source = audioCtx.createMediaElementSource(audio);
    eqFilters = EQ_FREQS.map((freq, idx) => {
      const filter = audioCtx.createBiquadFilter();
      filter.type = idx === 0 ? 'lowshelf' : (idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking');
      filter.frequency.setValueAtTime(freq, audioCtx.currentTime);
      filter.Q.setValueAtTime(1.4, audioCtx.currentTime);
      filter.gain.setValueAtTime(eqState.enabled ? eqState.gains[idx] : 0, audioCtx.currentTime);
      return filter;
    });
    // Setup Spatial Wide (Mid-Side Stereo Widener + subtle stereo room air)
    fxSpatialIn = audioCtx.createGain();
    fxSpatialOut = audioCtx.createGain();
    fxSpatialOut.gain.setValueAtTime(0.95, audioCtx.currentTime);
    const spSplit = audioCtx.createChannelSplitter(2);
    const spMerge = audioCtx.createChannelMerger(2);
    const spLL = audioCtx.createGain(); spLL.gain.value = 1.18;
    const spRL = audioCtx.createGain(); spRL.gain.value = -0.28;
    const spRR = audioCtx.createGain(); spRR.gain.value = 1.18;
    const spLR = audioCtx.createGain(); spLR.gain.value = -0.28;
    const spDelayL = audioCtx.createDelay(0.05); spDelayL.delayTime.value = 0.014;
    const spDelayR = audioCtx.createDelay(0.05); spDelayR.delayTime.value = 0.019;
    const spAirHPF = audioCtx.createBiquadFilter();
    spAirHPF.type = 'highpass'; spAirHPF.frequency.value = 340;
    const spAirGainL = audioCtx.createGain(); spAirGainL.gain.value = 0.13;
    const spAirGainR = audioCtx.createGain(); spAirGainR.gain.value = 0.13;
    fxSpatialIn.connect(spSplit);
    spSplit.connect(spLL, 0); spLL.connect(spMerge, 0, 0);
    spSplit.connect(spRL, 1); spRL.connect(spMerge, 0, 0);
    spSplit.connect(spRR, 1); spRR.connect(spMerge, 0, 1);
    spSplit.connect(spLR, 0); spLR.connect(spMerge, 0, 1);
    // Subtle cross-channel room shimmer (high-passed so bass stays tight & centered)
    spSplit.connect(spAirHPF, 0);
    spAirHPF.connect(spDelayL); spDelayL.connect(spAirGainL); spAirGainL.connect(spMerge, 0, 1);
    spSplit.connect(spDelayR, 1); spDelayR.connect(spAirGainR); spAirGainR.connect(spMerge, 0, 0);
    spMerge.connect(fxSpatialOut);

    // Setup Vintage FM (Warm analog broadcast curve + gentle tube/FM soft saturation)
    fxVintageIn = audioCtx.createBiquadFilter();
    fxVintageIn.type = 'highpass'; fxVintageIn.frequency.value = 85; fxVintageIn.Q.value = 0.7;
    const fmWarm = audioCtx.createBiquadFilter();
    fmWarm.type = 'lowshelf'; fmWarm.frequency.value = 180; fmWarm.gain.value = 3.2;
    const fmPres = audioCtx.createBiquadFilter();
    fmPres.type = 'peaking'; fmPres.frequency.value = 2900; fmPres.Q.value = 1.1; fmPres.gain.value = 2.4;
    const fmRoll = audioCtx.createBiquadFilter();
    fmRoll.type = 'lowpass'; fmRoll.frequency.value = 11500; fmRoll.Q.value = 0.65;
    const fmShape = audioCtx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1024 - 1;
      curve[i] = Math.tanh(x * 1.38) / Math.tanh(1.38);
    }
    fmShape.curve = curve;
    fmShape.oversample = '2x';
    fxVintageOut = audioCtx.createGain();
    fxVintageOut.gain.setValueAtTime(0.92, audioCtx.currentTime);
    fxVintageIn.connect(fmWarm);
    fmWarm.connect(fmPres);
    fmPres.connect(fmRoll);
    fmRoll.connect(fmShape);
    fmShape.connect(fxVintageOut);

    compressor = audioCtx.createDynamicsCompressor();
    fadeGain = audioCtx.createGain();
    fadeGain.gain.setValueAtTime(1.0, audioCtx.currentTime);
    duckGain = audioCtx.createGain();
    duckGain.gain.setValueAtTime(1.0, audioCtx.currentTime);
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(getMasterVolume(), audioCtx.currentTime);
    // Keep media element at unity gain so analyser is 100% pre-fader (volume-independent)
    audio.volume = 1.0;
    
    // Default Compressor Settings for Normalization
    compressor.threshold.setValueAtTime(-24, audioCtx.currentTime);
    compressor.knee.setValueAtTime(30, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(12, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.25, audioCtx.currentTime);
    
    // Setup Analyser for Visualizer
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    const bufferLength = analyser.frequencyBinCount;
    dataArray = new Uint8Array(bufferLength);
    timeDataArray = new Uint8Array(bufferLength);
    
    updateNormalizerState();
    applyAudioOutputDevice(appSettings.audioOutputId || 'default');
    startVisualizer();
  } catch (e) {
    console.error("Web Audio API not supported or failed:", e);
  }
}

function fadeAudioIn(durationSec = 0.28) {
  if (!audioCtx || !fadeGain) return;
  try {
    const now = audioCtx.currentTime;
    fadeGain.gain.cancelScheduledValues(now);
    fadeGain.gain.setValueAtTime(0.001, now);
    fadeGain.gain.linearRampToValueAtTime(1.0, now + durationSec);
  } catch {}
}

function fadeAudioOut(durationSec = 0.18) {
  if (!audioCtx || !fadeGain) return Promise.resolve();
  try {
    const now = audioCtx.currentTime;
    fadeGain.gain.cancelScheduledValues(now);
    fadeGain.gain.setValueAtTime(Math.max(fadeGain.gain.value, 0.001), now);
    fadeGain.gain.linearRampToValueAtTime(0.001, now + durationSec);
    return new Promise((r) => setTimeout(r, Math.round(durationSec * 1000)));
  } catch {
    return Promise.resolve();
  }
}

function applyEQGainsToAudio() {
  if (!audioCtx || !eqFilters.length) return;
  const now = audioCtx.currentTime;
  for (let i = 0; i < eqFilters.length; i++) {
    const targetGain = eqState.enabled ? (eqState.gains[i] || 0) : 0;
    try {
      eqFilters[i].gain.setTargetAtTime(targetGain, now, 0.015);
    } catch {
      eqFilters[i].gain.value = targetGain;
    }
  }
}

function updateNormalizerState() {
  if (!audioCtx || !source || !compressor || !fadeGain || !masterGain) return;
  
  try {
    source.disconnect();
    eqFilters.forEach((f) => { try { f.disconnect(); } catch {} });
    if (fxSpatialOut) { try { fxSpatialOut.disconnect(); } catch {} }
    if (fxVintageOut) { try { fxVintageOut.disconnect(); } catch {} }
    analyser.disconnect();
    compressor.disconnect();
    fadeGain.disconnect();
    if (duckGain) duckGain.disconnect();
    masterGain.disconnect();

    let head = source;
    if (eqFilters.length === 10) {
      for (let i = 0; i < eqFilters.length; i++) {
        head.connect(eqFilters[i]);
        head = eqFilters[i];
      }
    }
    const fxMode = appSettings.audioEffect || 'off';
    if (fxMode === 'spatial' && fxSpatialIn && fxSpatialOut) {
      head.connect(fxSpatialIn);
      head = fxSpatialOut;
    } else if (fxMode === 'vintage' && fxVintageIn && fxVintageOut) {
      head.connect(fxVintageIn);
      head = fxVintageOut;
    }
    head.connect(analyser);
    if (appSettings.normalizer) {
      analyser.connect(compressor);
      compressor.connect(fadeGain);
    } else {
      analyser.connect(fadeGain);
    }
    if (duckGain) {
      fadeGain.connect(duckGain);
      duckGain.connect(masterGain);
    } else {
      fadeGain.connect(masterGain);
    }
    masterGain.connect(audioCtx.destination);
    applyEQGainsToAudio();
  } catch(err) {
    console.warn("Failed to update audio graph:", err);
  }
}

function renderEQCurveSVG() {
  const pathEl = document.getElementById('eqCurvePath');
  const fillEl = document.getElementById('eqCurveFill');
  if (!pathEl || !fillEl) return;

  const w = 260;
  const h = 76;
  const padX = 10;
  const stepX = (w - padX * 2) / 9;
  const pts = eqState.gains.map((db, i) => {
    const x = padX + i * stepX;
    const norm = (12 - (eqState.enabled ? db : 0)) / 24;
    const y = 6 + norm * (h - 12);
    return [x, y];
  });

  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const mx = ((x0 + x1) / 2).toFixed(1);
    d += ` C ${mx} ${y0.toFixed(1)}, ${mx} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  pathEl.setAttribute('d', d);
  fillEl.setAttribute('d', `${d} L ${pts[pts.length - 1][0].toFixed(1)} ${h} L ${pts[0][0].toFixed(1)} ${h} Z`);
}

function initEQUI() {
  const bandsEl = document.getElementById('eqBands');
  if (!bandsEl) return;
  if (!bandsEl.dataset.built) {
    bandsEl.dataset.built = '1';
    bandsEl.innerHTML = EQ_LABELS.map((lbl, idx) => `
      <div class="eq-band">
        <span class="eq-val" id="eqVal${idx}">0</span>
        <div class="eq-slider-wrap">
          <input type="range" class="eq-slider" id="eqBand${idx}" min="-12" max="12" step="0.5" value="0"
            aria-label="${lbl} Hz band" oninput="onEQBandInput(${idx}, this.value)">
        </div>
        <span class="eq-freq">${lbl}</span>
      </div>
    `).join('');
  }
  syncEQUI();
}

function syncEQUI() {
  const toggle = document.getElementById('settingEqEnabled');
  if (toggle) toggle.checked = !!eqState.enabled;

  const panel = document.getElementById('eqPanel');
  if (panel) panel.classList.toggle('collapsed', !eqState.enabled);

  const presetLabel = eqState.preset === 'custom'
    ? 'Custom'
    : (EQ_PRESETS[eqState.preset]?.label || 'Flat');

  const desc = document.getElementById('eqStatusDesc');
  if (desc) desc.innerText = eqState.enabled ? `${presetLabel} · 10-band` : 'Off';

  const selLbl = document.getElementById('selectedEqPresetLabel');
  if (selLbl) selLbl.innerText = presetLabel;

  for (let i = 0; i < 10; i++) {
    const val = eqState.gains[i] || 0;
    const slider = document.getElementById(`eqBand${i}`);
    const valEl = document.getElementById(`eqVal${i}`);
    if (slider) slider.value = String(val);
    if (valEl) valEl.innerText = val > 0 ? `+${val % 1 === 0 ? val : val.toFixed(1)}` : `${val % 1 === 0 ? val : val.toFixed(1)}`;
  }

  document.querySelectorAll('#eqPresetOptions .option').forEach((opt) => {
    opt.classList.toggle('active', opt.dataset.preset === eqState.preset);
  });

  renderEQCurveSVG();
}

function toggleEQEnabled(checked) {
  eqState.enabled = !!checked;
  saveEQState();
  applyEQGainsToAudio();
  syncEQUI();
}

function toggleEqPresetDropdown(event) {
  if (event) event.stopPropagation();
  const options = document.getElementById('eqPresetOptions');
  if (!options) return;
  const sleepOptions = document.getElementById('sleepOptions');
  if (sleepOptions) sleepOptions.classList.remove('show');
  const audioOptions = document.getElementById('audioOutputOptions');
  if (audioOptions) audioOptions.classList.remove('show');
  const cityOptions = document.getElementById('cityOptions');
  if (cityOptions) cityOptions.classList.remove('show');
  options.classList.toggle('show');
}

function selectEqPreset(presetKey) {
  const preset = EQ_PRESETS[presetKey];
  if (!preset) return;
  eqState.preset = presetKey;
  eqState.gains = [...preset.gains];
  if (!eqState.enabled) eqState.enabled = true;
  saveEQState();
  applyEQGainsToAudio();
  syncEQUI();
  const options = document.getElementById('eqPresetOptions');
  if (options) options.classList.remove('show');
}

function onEQBandInput(bandIdx, rawVal) {
  const val = Math.max(-12, Math.min(12, parseFloat(rawVal) || 0));
  eqState.gains[bandIdx] = val;
  eqState.preset = 'custom';
  if (!eqState.enabled) eqState.enabled = true;
  saveEQState();
  applyEQGainsToAudio();
  syncEQUI();
}

function resetEQ() {
  eqState.preset = 'flat';
  eqState.gains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  saveEQState();
  applyEQGainsToAudio();
  syncEQUI();
  showToast('EQ Reset');
}
const fallbackImage = 'public/icon-128.png'
let fallbackBase64 = null


// Pre-load fallback icon as Base64 for Windows SMTC
async function prepareFallback() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      fallbackBase64 = canvas.toDataURL('image/png');
      resolve();
    };
    img.onerror = () => resolve();
    img.src = fallbackImage;
  });
}
prepareFallback();

async function getAsDataURL(url) {
  if (!url) return fallbackBase64;
  if (url.startsWith('data:')) return url;
  
  try {
    const bytes = await window.__TAURI__.core.invoke('proxy_get', { url });
    if (bytes) {
      let type = 'image/png';
      if (url.toLowerCase().includes('.jpg') || url.toLowerCase().includes('.jpeg')) type = 'image/jpeg';
      else if (url.toLowerCase().includes('.webp')) type = 'image/webp';
      
      // Memory-safe way to convert large Uint8Array to base64
      const uint8 = new Uint8Array(bytes);
      let binary = '';
      const chunk = 8192;
      for (let i = 0; i < uint8.length; i += chunk) {
        binary += String.fromCharCode.apply(null, uint8.subarray(i, i + chunk));
      }
      const base64 = btoa(binary);
      return `data:${type};base64,${base64}`;
    }
  } catch (e) {
    console.warn("Proxy image fetch failed", e);
  }
  return fallbackBase64;
}

// Geolocation & Fallback logic continues...


// TRAY TOOLTIP ANIMATION
let trayStaticTitle = "Arch Radio";
let trayScrollingPart = "";
let trayMarqueeOffset = 0;
let trayMarqueeTimer = null;
const TRAY_LIMIT = 25; 

function updateTrayMarquee(staticTitle, scrollingPart) {
  if (trayMarqueeTimer) clearInterval(trayMarqueeTimer);
  trayStaticTitle = staticTitle.length > TRAY_LIMIT ? staticTitle.substring(0, TRAY_LIMIT-3) + "..." : staticTitle;
  const baseText = ` • ${scrollingPart} • `;
  const paddedText = baseText + " ".repeat(TRAY_LIMIT) + baseText;
  trayMarqueeOffset = 0;
  trayMarqueeTimer = setInterval(() => {
    if (!isPlaying) return;
    trayMarqueeOffset++;
    if (trayMarqueeOffset >= baseText.length + TRAY_LIMIT) trayMarqueeOffset = 0;
    const scrolledSubtitle = paddedText.substring(trayMarqueeOffset, trayMarqueeOffset + TRAY_LIMIT);
    window.__TAURI__.core.invoke('update_tray_tooltip', { title: `${trayStaticTitle}\n${scrolledSubtitle}` });
  }, 400);
}

// DYNAMIC ACCENT COLOR


function startVisualizer() {
  if (animationId) return; // Prevent duplicate animation loops
  const canvas = document.getElementById("visualizer");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const idleFreqData = new Uint8Array(128);
  const idleTimeData = new Uint8Array(128).fill(128);
  let idleTick = 0;

  function draw() {
    animationId = requestAnimationFrame(draw);

    const activePlaying = isPlaying || (!audio.paused && !audio.ended && audio.readyState > 1);
    const activeVizMode = (typeof getVisualizerMode === 'function') ? getVisualizerMode() : 'classic';
    const playerEl = document.getElementById('mainPlayer');
    const isExpanded = !!(playerEl && playerEl.classList.contains('expanded'));

    // When paused/standby, still render calm idle MilkDrop (~20fps) across Top Bar, Dynamic Island, and Expanded Player
    if (!activePlaying || !analyser || !dataArray) {
      idleTick++;
      if (idleTick % 3 !== 1) return;

      if (document.body.classList.contains('island-mode') && typeof window.renderIslandMilkdropFrame === 'function') {
        try {
          window.renderIslandMilkdropFrame(idleFreqData, idleTimeData, activeVizMode, isRecording);
        } catch (e) {
          console.warn("Island MilkDrop idle error:", e);
        }
        return;
      }

      if (document.body.classList.contains('topbar-mode') && typeof window.renderTopBarMilkdropFrame === 'function') {
        try {
          window.renderTopBarMilkdropFrame(idleFreqData, idleTimeData, activeVizMode);
        } catch (e) {
          console.warn("TopBar MilkDrop idle error:", e);
        }
        return;
      }

      if (isExpanded && activeVizMode !== 'classic' && typeof window.renderMilkdropFrame === 'function') {
        if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
          if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
            canvas.width = canvas.clientWidth;
            canvas.height = canvas.clientHeight;
          }
          try {
            window.renderMilkdropFrame(ctx, canvas, idleFreqData, idleTimeData, activeVizMode);
          } catch (e) {
            console.warn("MilkDrop idle frame error:", e);
          }
        }
      }
      return;
    }

    analyser.getByteFrequencyData(dataArray);

    // --- FULL-SIZE 2D MILKDROP IN DYNAMIC ISLAND (Lip, Pill & Expanded) ---
    if (document.body.classList.contains('island-mode') && typeof window.renderIslandMilkdropFrame === 'function') {
      try {
        if (timeDataArray) analyser.getByteTimeDomainData(timeDataArray);
        window.renderIslandMilkdropFrame(dataArray, timeDataArray, activeVizMode, isRecording);
      } catch (e) {
        console.warn("Island MilkDrop error:", e);
      }
      return;
    }

    // --- TOP BAR MINI BOX 2D MILKDROP VISUALIZER ---
    if (document.body.classList.contains('topbar-mode') && typeof window.renderTopBarMilkdropFrame === 'function') {
      try {
        if (timeDataArray) analyser.getByteTimeDomainData(timeDataArray);
        window.renderTopBarMilkdropFrame(dataArray, timeDataArray, activeVizMode);
      } catch (e) {
        console.warn("TopBar MilkDrop error:", e);
      }
      return;
    }

    // Skip heavy full-screen canvas work when visualizer is hidden (e.g. Dynamic Island / collapsed player)
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;

    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
    }

    // --- BEAT PULSE EFFECT ON IMAGE ---
    const nowImgEl = document.getElementById('nowImg');
    let bassSum = 0;
    for(let i=0; i<4; i++) bassSum += dataArray[i];
    const avgBass = bassSum / (4 * 255.0);
    
    if (nowImgEl) {
      const threshold = 0.4;
      let pulseValue = 0;
      if (avgBass > threshold) {
        pulseValue = Math.pow((avgBass - threshold) / (1.0 - threshold), 1.5);
      }
      const imgScale = 1.0 - (pulseValue * 0.12);
      nowImgEl.style.setProperty('transform', `scale(${imgScale})`, 'important');
      const customImgEl = document.getElementById('nowImgCustom');
      if (customImgEl) {
        customImgEl.style.setProperty('transform', `scale(${imgScale})`, 'important');
      }
    }

    // Delegate to Pure 2D MilkDrop Engine when selected (No GPU required)
    if (activeVizMode !== 'classic' && typeof window.renderMilkdropFrame === 'function') {
      try {
        if (timeDataArray) analyser.getByteTimeDomainData(timeDataArray);
        window.renderMilkdropFrame(ctx, canvas, dataArray, timeDataArray, activeVizMode);
      } catch (e) {
        console.warn("MilkDrop frame error:", e);
      }
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const bassValue = avgBass;

    const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim() || '#3b82f6';
    const sliceWidth = canvas.width / (dataArray.length / 2);

    // --- LAYER 1: GLOWING PORTAL (OVERLAPPING IMAGE) ---
    ctx.save();
    const imgEl = document.body.classList.contains('has-custom-cover')
      ? (document.getElementById('nowImgCustom') || nowImg)
      : nowImg;
    let centerX = canvas.width / 2;
    let centerY = (canvas.height / 2) - 100;
    
    if (imgEl) {
      const rect = imgEl.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      centerX = (rect.left + rect.width / 2) - canvasRect.left;
      centerY = (rect.top + rect.height / 2) - canvasRect.top;
    }

    const outerRadius = 110; 
    const innerBaseRadius = 105; // Slightly larger to overlap the 100px radius image
    
    // Set glow effect
    ctx.shadowBlur = 20;
    ctx.shadowColor = accentColor;
    ctx.globalAlpha = 1.0;
    
    // Draw the main portal ring
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius, 0, Math.PI * 2, false);
    
    // Inner wavy edge (overlapping the image)
    for (let i = 0; i < dataArray.length / 2; i++) {
      const v = dataArray[i] / 255.0;
      const angle = (i / (dataArray.length / 4)) * Math.PI;
      // Overlap: the wave goes from 105 down to 70 (well inside the image)
      const r = innerBaseRadius - (v * 45); 
      const tx = centerX + Math.cos(-angle) * r;
      const ty = centerY + Math.sin(-angle) * r;
      if (i === 0) ctx.lineTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    
    for (let i = (dataArray.length / 2) - 1; i >= 0; i--) {
      const v = dataArray[i] / 255.0;
      const angle = - (i / (dataArray.length / 4)) * Math.PI;
      const r = innerBaseRadius - (v * 45);
      const tx = centerX + Math.cos(-angle) * r;
      const ty = centerY + Math.sin(-angle) * r;
      ctx.lineTo(tx, ty);
    }
    ctx.closePath();
    
    // Fill with transparency to see the logo
    ctx.globalAlpha = 0.1; 
    ctx.fillStyle = accentColor;
    ctx.fill();
    
    // Draw a sharper glowing stroke for the edge
    ctx.globalAlpha = 0;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 0;
    ctx.stroke();

    // --- ADD PERSISTENT PARTICLES (Smooth Mesh Effect) ---
    ctx.shadowBlur = 0;
    
    // Initialize particles if empty
    if (particles.length === 0) {
      for (let i = 0; i < 300; i++) {
        particles.push({
          angle: Math.random() * Math.PI * 2,
          distance: innerBaseRadius - Math.random() * 25,
          size: 0.2 + Math.random() * 0.6,
          speed: (Math.random() * 0.01) - 0.005, // Random direction and speed
          scatterMult: 0.5 + Math.random() * 1.5 // Individual explosion power
        });
      }
    }

    // Draw and Update Particles
    ctx.fillStyle = '#ffffff';
    
    // Use pulseValue for the "flash and snap" effect
    const pThreshold = 0.65; // Even tighter threshold
    const pPulse = (avgBass > pThreshold) ? Math.pow((avgBass - pThreshold) / (1.0 - pThreshold), 2.0) : 0;

    particles.forEach(p => {
      // Update position: rotate with its own speed
      p.angle += p.speed;
      
      // ORGANIC EXPLOSION LOGIC: 
      // Individual scatter multipliers + random noise for a "splash" look
      const scatter = pPulse * 12 * p.scatterMult; // Reduced to 12px for much tighter look
      const noise = pPulse * (Math.random() * 4 - 2); // Smoother noise
      const currentR = p.distance + scatter + noise;
      
      const tx = centerX + Math.cos(p.angle) * currentR;
      const ty = centerY + Math.sin(p.angle) * currentR;
      
      // FLASH LOGIC:
      ctx.globalAlpha = 0.01 + (pPulse * 0.8 * (0.5 + p.scatterMult/2)); 
      
      const sizePulse = p.size + (pPulse * 1.2 * p.scatterMult);
      
      ctx.beginPath();
      ctx.arc(tx, ty, sizePulse, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();

    // --- LAYER 2: THIN BARS & PEAK CAPS (FOREGROUND) ---
    ctx.save();
    x = 0;
    const barSpacing = 2;
    const barWidth = sliceWidth - barSpacing;
    
    const barGradient = ctx.createLinearGradient(0, canvas.height * 0.5, 0, canvas.height);
    barGradient.addColorStop(0, '#ffffff'); // Bright tip
    barGradient.addColorStop(0.1, accentColor); // Solid color near top
    barGradient.addColorStop(0.6, 'rgba(0,0,0,0)'); // Fade out early
    ctx.fillStyle = barGradient;

    // Initialize peaks if not set
    if (peakData.length !== dataArray.length / 2) {
      peakData = new Array(Math.floor(dataArray.length / 2)).fill(0);
    }

    for (let i = 0; i < dataArray.length / 2; i++) {
      const v = dataArray[i] / 255.0;
      const barHeight = v * canvas.height * 0.45; 
      
      // Calculate Peak (Falling Cap)
      if (barHeight > peakData[i]) {
        peakData[i] = barHeight;
      } else {
        peakData[i] -= 0.5; 
        if (peakData[i] < 0) peakData[i] = 0;
      }

      if (barHeight > 0) {
        // Create a LOCAL gradient for each bar for perfect fading
        const localGradient = ctx.createLinearGradient(0, canvas.height - barHeight, 0, canvas.height);
        localGradient.addColorStop(0, '#ffffff'); // White tip
        localGradient.addColorStop(0.3, accentColor); // Accent color near top
        localGradient.addColorStop(1, 'rgba(0,0,0,0)'); // Total transparency at bottom
        
        ctx.fillStyle = localGradient;
        ctx.globalAlpha = 0.8; // Semi-transparent overall
        
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, barWidth, barHeight, [2, 2, 0, 0]);
          ctx.fill();
        } else {
          ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
        }
      }

      // Draw the Peak Cap (Falling Cap)
      if (peakData[i] > 0) {
        // Make the peak cap more visible with a distinct color or white
        ctx.fillStyle = '#ffffff'; // Solid white for maximum contrast
        ctx.globalAlpha = 0.9;
        
        // Draw the cap slightly above the bar
        ctx.fillRect(x, canvas.height - peakData[i] - 2, barWidth, 2);
        
        // Optional: Add a small glow to the peak cap
        ctx.shadowBlur = 4;
        ctx.shadowColor = accentColor;
        ctx.fillRect(x, canvas.height - peakData[i] - 2, barWidth, 2);
        ctx.shadowBlur = 0; // Reset shadow
      }

      x += sliceWidth;
    }
    ctx.restore();
  }
  draw();
}

function toggleNormalizer(enable) {
  initAudioContext();
  if (enable) {
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    // Normalizer logic is always in chain now, but we can adjust threshold if disabled
    compressor.threshold.setValueAtTime(-24, audioCtx.currentTime);
  } else {
    // Effectively disable by setting threshold very high
    if (compressor) compressor.threshold.setValueAtTime(0, audioCtx.currentTime);
  }
}

// SLEEP TIMER LOGIC
let sleepTimer = null;
let sleepEndTime = null;

function toggleSleepDropdown(e) {
  if (e) e.stopPropagation();
  const options = document.getElementById("sleepOptions");
  
  // Close other dropdowns if open
  const cityOptions = document.getElementById("cityOptions");
  if (cityOptions) cityOptions.classList.remove("show");
  const audioOptions = document.getElementById("audioOutputOptions");
  if (audioOptions) audioOptions.classList.remove("show");
  const eqOptions = document.getElementById("eqPresetOptions");
  if (eqOptions) eqOptions.classList.remove("show");
  
  options.classList.toggle("show");
}


function selectSleep(value, label) {
  document.getElementById("selectedSleepLabel").innerText = label;
  document.getElementById("sleepOptions").classList.remove("show");
  
  appSettings.sleep = value;
  updateSettings();
}

// --- AUDIO OUTPUT SWITCHER (setSinkId) ---
function isAudioOutputSwitchingSupported() {
  const hasMediaDevices = !!(navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function');
  const hasElementSink = typeof audio.setSinkId === 'function';
  const hasContextSink = typeof AudioContext !== 'undefined' && typeof AudioContext.prototype.setSinkId === 'function';
  return hasMediaDevices && (hasElementSink || hasContextSink);
}

async function applyAudioOutputDevice(deviceId) {
  if (!isAudioOutputSwitchingSupported()) return;
  const targetId = (!deviceId || deviceId === 'default') ? '' : deviceId;
  try {
    if (typeof audio.setSinkId === 'function') {
      await audio.setSinkId(targetId);
    }
    if (audioCtx && typeof audioCtx.setSinkId === 'function') {
      await audioCtx.setSinkId(targetId);
    }
  } catch (err) {
    console.warn("Failed to set audio output device:", err);
  }
}

async function loadAudioOutputDevices() {
  const dropdown = document.getElementById("audioOutputDropdown");
  const options = document.getElementById("audioOutputOptions");
  const labelEl = document.getElementById("selectedAudioOutputLabel");
  const descEl = document.getElementById("audioOutputDesc");
  if (!dropdown || !options || !labelEl) return;

  if (!isAudioOutputSwitchingSupported()) {
    labelEl.innerText = "System";
    dropdown.classList.add("dropdown-disabled");
    if (descEl) descEl.innerText = "Controlled by OS";
    return;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter(d => d.kind === 'audiooutput');
    options.innerHTML = '';

    const savedId = appSettings.audioOutputId || 'default';
    let matchedLabel = appSettings.audioOutputLabel || 'Default';
    let foundSaved = false;

    const addOption = (id, name) => {
      const div = document.createElement('div');
      div.className = 'option';
      div.title = name;
      div.innerText = name;
      div.onclick = () => selectAudioOutput(id, name);
      options.appendChild(div);
    };

    if (outputs.length === 0) {
      addOption('default', 'Default');
      labelEl.innerText = 'Default';
      return;
    }

    let unnamedCount = 1;
    outputs.forEach((dev) => {
      const id = dev.deviceId || 'default';
      let name = dev.label;
      if (!name) {
        name = id === 'default' ? 'System Default' : `Audio Output ${unnamedCount++}`;
      }
      if (id === savedId) {
        matchedLabel = name;
        foundSaved = true;
      }
      addOption(id, name);
    });

    if (!foundSaved && savedId !== 'default') {
      // Saved device was unplugged; fall back to default
      appSettings.audioOutputId = 'default';
      appSettings.audioOutputLabel = 'Default';
      matchedLabel = 'Default';
      applyAudioOutputDevice('default');
    }

    labelEl.innerText = matchedLabel;
    labelEl.title = matchedLabel;
  } catch (err) {
    console.warn("Unable to enumerate audio output devices:", err);
    labelEl.innerText = "Default";
  }
}

async function toggleAudioOutputDropdown(e) {
  if (e) e.stopPropagation();
  const options = document.getElementById("audioOutputOptions");
  if (!options) return;

  const sleepOptions = document.getElementById("sleepOptions");
  if (sleepOptions) sleepOptions.classList.remove("show");
  const cityOptions = document.getElementById("cityOptions");
  if (cityOptions) cityOptions.classList.remove("show");
  const eqOptions = document.getElementById("eqPresetOptions");
  if (eqOptions) eqOptions.classList.remove("show");

  if (!options.classList.contains("show")) {
    await loadAudioOutputDevices();
  }
  options.classList.toggle("show");
}

async function selectAudioOutput(deviceId, label) {
  const labelEl = document.getElementById("selectedAudioOutputLabel");
  const options = document.getElementById("audioOutputOptions");
  if (labelEl) {
    labelEl.innerText = label;
    labelEl.title = label;
  }
  if (options) options.classList.remove("show");

  appSettings.audioOutputId = deviceId;
  appSettings.audioOutputLabel = label;
  await applyAudioOutputDevice(deviceId);
  updateSettings();
}

if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    loadAudioOutputDevices();
  });
}



// Close dropdowns on outside click
document.addEventListener('click', () => {
  const sleepOptions = document.getElementById("sleepOptions");
  const cityOptions = document.getElementById("cityOptions");
  const audioOptions = document.getElementById("audioOutputOptions");
  const eqOptions = document.getElementById("eqPresetOptions");
  const vizMenu = document.getElementById("vizDropdownMenu");
  const appMenu = document.getElementById("appMenuPopover");
  if (sleepOptions) sleepOptions.classList.remove("show");
  if (cityOptions) cityOptions.classList.remove("show");
  if (audioOptions) audioOptions.classList.remove("show");
  if (eqOptions) eqOptions.classList.remove("show");
  if (vizMenu) vizMenu.classList.remove("open");
  if (appMenu) appMenu.classList.remove("open");
});


function startSleepTimer(minutes) {

  if (sleepTimer) clearInterval(sleepTimer);
  if (minutes <= 0) {
    document.getElementById("sleepDisplay").style.display = "none";
    return;
  }
  
  sleepEndTime = Date.now() + minutes * 60 * 1000;
  document.getElementById("sleepDisplay").style.display = "block";
  
  sleepTimer = setInterval(() => {
    const remaining = sleepEndTime - Date.now();
    if (remaining <= 0) {
      clearInterval(sleepTimer);
      if (window.windowControls) window.windowControls.close();
    } else {
      const m = Math.floor(remaining / 60000);
      const s = Math.floor((remaining % 60000) / 1000);
      document.getElementById("sleepDisplay").innerText = `Sleep in ${m}m ${s}s`;
    }
  }, 1000);
}

// DYNAMIC ACCENT COLOR
async function updateAccentColor(imgUrl) {
  const isCustomColorLocked = () =>
    typeof appSettings === 'object' && appSettings && appSettings.accentMode === 'custom';

  if (!imgUrl || imgUrl === fallbackImage) {
    window._lastStationAccentColor = '#38bdf8';
    localStorage.setItem('radioActiveAccent', '#38bdf8');
    if (!isCustomColorLocked()) {
      document.documentElement.style.setProperty('--primary-color', '#38bdf8');
      if (typeof applyThemeColorState === 'function') applyThemeColorState();
    }
    return;
  }
  
  try {
    // Use Rust proxy to bypass CORS
    const bytes = await window.__TAURI__.core.invoke('proxy_get', { url: imgUrl });
    const blob = new Blob([new Uint8Array(bytes)]);
    const blobUrl = URL.createObjectURL(blob);

    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = 1;
      canvas.height = 1;
      ctx.drawImage(img, 0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      
      // Calculate brightness
      const brightness = (r * 299 + g * 587 + b * 114) / 1000;
      let finalR = r, finalG = g, finalB = b;
      
      if (brightness < 60) {
        // Too dark, brighten it up
        finalR = Math.min(255, r + 120);
        finalG = Math.min(255, g + 120);
        finalB = Math.min(255, b + 120);
      } else if (brightness > 180) {
        // Too bright for white text, darken it significantly
        // We target a maximum brightness of around 160-170
        const factor = 160 / brightness;
        finalR = Math.floor(r * factor);
        finalG = Math.floor(g * factor);
        finalB = Math.floor(b * factor);
      }
      
      const colorVal = `rgb(${finalR}, ${finalG}, ${finalB})`;
      window._lastStationAccentColor = colorVal;
      localStorage.setItem('radioActiveAccent', colorVal);
      if (!isCustomColorLocked()) {
        document.documentElement.style.setProperty('--primary-color', colorVal);
        if (typeof applyThemeColorState === 'function') applyThemeColorState();
      }
      URL.revokeObjectURL(blobUrl);
    };
    img.src = blobUrl;
  } catch (e) {
    console.error("Failed to extract color via proxy:", e);
    window._lastStationAccentColor = '#38bdf8';
    localStorage.setItem('radioActiveAccent', '#38bdf8');
    if (!isCustomColorLocked()) {
      document.documentElement.style.setProperty('--primary-color', '#38bdf8');
      if (typeof applyThemeColorState === 'function') applyThemeColorState();
    }
  }
}
// Restore volume from local storage
audio.volume = getMasterVolume();
document.getElementById('volSlider').value = getMasterVolume();
syncMuteIcons();

// Settings Management
let appSettings = JSON.parse(localStorage.getItem('radioSettings') || '{"tray":true,"startup":false,"onTop":true,"normalizer":false,"sleep":0,"island":false,"islandPinned":false,"hotkeys":true}')
// Always launch in Normal visible window (never remain stuck in Top Bar / Dynamic Island / Compact from previous session)
if (appSettings.topbar || appSettings.island || appSettings.islandPinned) {
  appSettings.topbar = false;
  appSettings.island = false;
  appSettings.islandPinned = false;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
}
let _lastSyncedWindowKey = null;
if (/Mac/i.test(navigator.platform || navigator.userAgent)) {
  document.body.classList.add('macos-vibrancy');
}

// Tauri Initialization
window.windowControls = {
  minimize: async () => {
    const mode = ['compact', 'island', 'topbar'].includes(appSettings.minimizeMode)
      ? appSettings.minimizeMode
      : 'compact';
    await setPlayerMode(mode);
  },
  close: async () => {
    try {
      if (appSettings.tray) {
        await window.__TAURI__.window.getCurrentWindow().hide();
      } else {
        await window.__TAURI__.window.getCurrentWindow().close();
      }
    } catch(e){}
  },
  applySettings: async (settings) => {
    try {
      if (window.__TAURI__) {
        const win = window.__TAURI__.window.getCurrentWindow();
        await win.setAlwaysOnTop(settings.onTop);
        
        if (settings.startup) {
          await window.__TAURI__.core.invoke('plugin:autostart|enable');
        } else {
          await window.__TAURI__.core.invoke('plugin:autostart|disable');
        }
        console.log("App settings applied successfully:", settings);
      }
    } catch(e) {
      console.error("Failed to apply window settings:", e);
    }
  },
  checkUpdates: async () => {
    if (isStoreBuild || window.__isStoreBuild) {
      await openMicrosoftStorePage();
      return;
    }
    if (!window.__TAURI__ || !window.__TAURI__.updater) return;
    const btn = document.getElementById("checkUpdateBtn");
    if (!btn) return;
    const originalText = "Check for Updates";
    
    try {
      btn.innerText = "Checking...";
      btn.disabled = true;
      
      const update = await window.__TAURI__.updater.check();
      if (update) {
        setUpdateAvailableState(true, update.version);
        // Detect if portable mode
        let isPortable = false;
        try {
          isPortable = await window.__TAURI__.core.invoke('is_portable');
        } catch(err) { console.warn("Failed to detect portable mode:", err); }

        btn.innerText = isPortable ? "Download Update" : "Update Now";
        btn.style.background = "var(--primary-color)";
        btn.style.color = "white";
        btn.disabled = false;
        
        showUpdateModal(update, isPortable);
      } else {
        setUpdateAvailableState(false, null);
        btn.innerText = "Up to date";
        btn.style.background = "rgba(74, 222, 128, 0.2)";
        btn.style.color = "#4ade80";
        setTimeout(() => {
          btn.innerText = "Check for Updates";
          btn.disabled = false;
          btn.style.background = "";
          btn.style.color = "";
        }, 3000);
      }
    } catch (e) {
      console.error("Update check failed:", e);
      btn.innerText = "Check Failed";
      setTimeout(() => {
        btn.innerText = originalText;
        btn.disabled = false;
      }, 3000);
    }
  }
};

function applySettingsState() {

  const settings = appSettings;
  
  if(document.getElementById("settingTray")) document.getElementById("settingTray").checked = settings.tray;
  if(document.getElementById("settingAOT")) document.getElementById("settingAOT").checked = settings.onTop;
  if(document.getElementById("settingNormalizer")) document.getElementById("settingNormalizer").checked = settings.normalizer;
  if(document.getElementById("settingAutoReconnect")) document.getElementById("settingAutoReconnect").checked = settings.autoReconnect !== false;
  if(document.getElementById("settingAutoPlay")) document.getElementById("settingAutoPlay").checked = settings.autoPlay !== false;
  if(document.getElementById("settingIsland")) document.getElementById("settingIsland").checked = !!settings.island;
  if(document.getElementById("settingTopbar")) document.getElementById("settingTopbar").checked = !!settings.topbar;
  if(document.getElementById("settingHotkeys")) document.getElementById("settingHotkeys").checked = settings.hotkeys !== false;
  if(document.getElementById("settingTrackNotify")) document.getElementById("settingTrackNotify").checked = !!settings.trackNotify;
  if(document.getElementById("settingDiscordRpc")) document.getElementById("settingDiscordRpc").checked = !!settings.discordRpc;
  syncAudioEffectUI();
  syncDiscordRpcUI();
  syncMinimizeModeUI();
  syncStartupSetting();
  syncDuckingModeUI();
  renderTrackHistory();
  renderRecentStations();

  const hotkeysDesc = document.getElementById("hotkeysDesc");
  if (hotkeysDesc && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
    hotkeysDesc.innerText = "⌘+⌥+P, ←/→, R, 1–5";
  }

  // Toggle topbar-mode & island-mode classes (mutually exclusive)
  const topbarActive = !!settings.topbar;
  const islandActive = !topbarActive && !!settings.island;

  document.body.classList.toggle('topbar-mode', topbarActive);
  document.body.classList.toggle('island-mode', islandActive);

  const pinBtn = document.getElementById("islandPinBtn");
  if (pinBtn) {
    pinBtn.classList.toggle("pinned", !!settings.islandPinned);
  }

  if (topbarActive) {
    document.body.classList.remove('compact-mode', 'island-open', 'island-peeking');
    isCompact = false;
    isIslandOpen = false;
    if (typeof syncTopBarUI === 'function') syncTopBarUI();
  } else if (islandActive) {
    document.body.classList.remove('compact-mode');
    isCompact = false;
    isIslandOpen = !!settings.islandPinned;
    document.body.classList.toggle('island-open', isIslandOpen);
    syncDynamicIslandUI();
  } else {
    isIslandOpen = false;
    document.body.classList.remove('island-open');
  }

  updateNormalizerState();
  initEQUI();
  applyAudioOutputDevice(settings.audioOutputId || 'default');
  loadAudioOutputDevices();

  startSleepTimer(settings.sleep || 0);
  
  // Call Rust to synchronize Hotkeys & Window Mode atomically
  if (window.__TAURI__) {
    window.__TAURI__.core.invoke('set_global_shortcuts', {
      enabled: settings.hotkeys !== false
    }).catch(console.error);

    const activeMode = topbarActive
      ? 'topbar'
      : (islandActive ? 'island' : (isCompact ? 'compact' : 'normal'));

    const windowKey = `${activeMode}|${!!settings.islandPinned}|${!!settings.onTop}`;
    if (windowKey !== _lastSyncedWindowKey) {
      _lastSyncedWindowKey = windowKey;
      window.__TAURI__.core.invoke('set_window_mode', {
        mode: activeMode,
        islandExpanded: !!settings.islandPinned,
        userAot: !!settings.onTop
      }).catch(console.error);
    }
  }
}

function updateSettings() {
  appSettings = {
    ...appSettings,
    tray: document.getElementById("settingTray").checked,
    onTop: document.getElementById("settingAOT").checked,
    normalizer: document.getElementById("settingNormalizer").checked,
    autoReconnect: document.getElementById("settingAutoReconnect") ? document.getElementById("settingAutoReconnect").checked : true,
    autoPlay: document.getElementById("settingAutoPlay") ? document.getElementById("settingAutoPlay").checked : true,
    topbar: !!appSettings.topbar,
    island: !!appSettings.island,
    islandPinned: appSettings.islandPinned || false,
    sleep: appSettings.sleep,
    audioOutputId: appSettings.audioOutputId || 'default',
    audioOutputLabel: appSettings.audioOutputLabel || 'Default',
    hotkeys: document.getElementById("settingHotkeys") ? document.getElementById("settingHotkeys").checked : true,
    trackNotify: document.getElementById("settingTrackNotify") ? document.getElementById("settingTrackNotify").checked : false,
    discordRpc: document.getElementById("settingDiscordRpc") ? document.getElementById("settingDiscordRpc").checked : false
  };

  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applySettingsState();
  syncDiscordPresence(true);
  showToast("Saved");
}

// --- AUDIO EFFECTS (SPATIAL WIDE & VINTAGE FM) ---
function syncAudioEffectUI() {
  const mode = ['off', 'spatial', 'vintage'].includes(appSettings.audioEffect) ? appSettings.audioEffect : 'off';
  const bOff = document.getElementById('fxModeOff');
  const bSp = document.getElementById('fxModeSpatial');
  const bVm = document.getElementById('fxModeVintage');
  if (bOff) bOff.classList.toggle('active', mode === 'off');
  if (bSp) bSp.classList.toggle('active', mode === 'spatial');
  if (bVm) bVm.classList.toggle('active', mode === 'vintage');
  const desc = document.getElementById('audioEffectDesc');
  if (desc) {
    const map = {
      off: 'Clean studio bypass',
      spatial: 'Mid-Side stereo widener & subtle room air',
      vintage: 'Warm analog FM broadcast tone'
    };
    desc.innerText = map[mode];
  }
}

function setAudioEffect(mode) {
  const valid = ['off', 'spatial', 'vintage'].includes(mode) ? mode : 'off';
  appSettings.audioEffect = valid;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  syncAudioEffectUI();
  updateNormalizerState();
  const labels = { off: 'Sound Effect Off', spatial: 'Spatial Wide', vintage: 'Vintage FM' };
  showToast(labels[valid]);
}

// --- DISCORD RICH PRESENCE ---
function syncDiscordRpcUI() {
  const enabled = !!appSettings.discordRpc;
  const desc = document.getElementById('discordRpcDesc');
  if (desc) {
    desc.innerText = enabled
      ? 'Active when Discord is running'
      : 'Show playing station on Discord';
  }
}

function syncDiscordPresence(force = false, liveTrack = null) {
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  const enabled = !!appSettings.discordRpc;
  if (!enabled || !isPlaying || !playingRadio) {
    if (force || lastDiscordSentKey !== 'CLEAR') {
      lastDiscordSentKey = 'CLEAR';
      window.__TAURI__.core.invoke('set_discord_rpc', {
        enabled: false,
        clientId: null,
        details: '',
        state: '',
        largeImage: null,
        largeText: null,
        startTimestamp: null
      }).catch(() => {});
    }
    return;
  }

  const track = (typeof liveTrack === 'string' && liveTrack.trim())
    ? liveTrack.trim()
    : ((lastRenderedMetaKey && lastRenderedMetaKey.startsWith(`${playingRadio.id}::`) && lastRenderedMetaText) ? lastRenderedMetaText : '');
  const stationLine = playingRadio.city ? `${playingRadio.name} · ${playingRadio.city}` : playingRadio.name;

  let details = playingRadio.name.slice(0, 120);
  let state = playingRadio.city ? `Live Radio · ${playingRadio.city}` : 'Live Radio';
  let largeText = null;

  if (track) {
    const splitMatch = track.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (splitMatch && splitMatch[1].trim().length >= 2 && splitMatch[2].trim().length >= 2) {
      // Spotify-style Listening layout: Bold Song Title -> Artist -> Station · City
      details = splitMatch[2].trim().slice(0, 120);
      state = splitMatch[1].trim().slice(0, 120);
      largeText = stationLine.slice(0, 120);
    } else {
      details = track.slice(0, 120);
      state = stationLine.slice(0, 120);
      largeText = null;
    }
  }

  const logoUrl = (playingRadio.logo && /^https:\/\//i.test(playingRadio.logo)) ? playingRadio.logo : null;
  const key = `${playingRadio.id}|${details}|${state}|${largeText || ''}|${logoUrl || ''}`;

  if (!force && key === lastDiscordSentKey) return;
  if (!lastDiscordSentKey || !lastDiscordSentKey.startsWith(`${playingRadio.id}|`)) {
    discordSessionStartSec = Math.floor(Date.now() / 1000);
  }
  lastDiscordSentKey = key;

  window.__TAURI__.core.invoke('set_discord_rpc', {
    enabled: true,
    clientId: null,
    details,
    state,
    largeImage: logoUrl,
    largeText,
    startTimestamp: discordSessionStartSec
  }).catch(() => {});
}

// --- TRACK CHANGE OS NOTIFICATION ---
function maybeNotifyTrackChange(station, cleanMeta) {
  if (!appSettings.trackNotify || !station || !cleanMeta) return;
  const low = cleanMeta.trim().toLowerCase();
  if (low.length < 3) return;
  if (['live', 'paused', 'connecting...', 'buffering...', 'streaming'].includes(low)) return;
  if (station.name && low === station.name.trim().toLowerCase()) return;

  const key = `${station.id}::${cleanMeta}`;
  if (key === lastNotifiedTrackKey) return;
  lastNotifiedTrackKey = key;

  if (window.__TAURI__ && window.__TAURI__.core) {
    window.__TAURI__.core.invoke('send_os_notification', {
      title: station.name || 'Arch Radio',
      body: cleanMeta
    }).catch(() => {});
  }
}

// --- LAUNCH AT STARTUP ---
async function syncStartupSetting() {
  const el = document.getElementById("settingStartup");
  if (!el) return;
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      const enabled = !!(await window.__TAURI__.core.invoke('get_autostart_enabled'));
      el.checked = enabled;
      appSettings.startup = enabled;
      return;
    } catch {}
  }
  el.checked = !!appSettings.startup;
}

async function toggleStartupSetting(enabled) {
  const el = document.getElementById("settingStartup");
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      const actual = !!(await window.__TAURI__.core.invoke('set_autostart_enabled', { enabled: !!enabled }));
      appSettings.startup = actual;
      if (el) el.checked = actual;
      localStorage.setItem('radioSettings', JSON.stringify(appSettings));
      showToast(actual ? "Launch at startup enabled" : "Launch at startup disabled");
      return;
    } catch (e) {
      console.warn("Autostart toggle failed:", e);
      if (el) el.checked = !!appSettings.startup;
      showToast("Failed to update startup");
      return;
    }
  }
  appSettings.startup = !!enabled;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
}

// --- CUSTOM STREAM URL ---
function toggleCustomStationForm() {
  const form = document.getElementById("customStationForm");
  const btn = document.getElementById("toggleCustomFormBtn");
  if (!form) return;
  const collapsed = form.classList.toggle("collapsed");
  if (btn) btn.innerText = collapsed ? "+ Add" : "Close";
  if (!collapsed) {
    const nameInput = document.getElementById("customStationName");
    if (nameInput) nameInput.focus();
  }
}

function addCustomStation() {
  const nameEl = document.getElementById("customStationName");
  const urlEl = document.getElementById("customStationUrl");
  const cityEl = document.getElementById("customStationCity");
  if (!nameEl || !urlEl) return;

  const name = nameEl.value.trim();
  const streamUrl = urlEl.value.trim();
  const city = (cityEl ? cityEl.value.trim() : "") || "Custom";

  if (!name) {
    showToast("Enter a station name");
    nameEl.focus();
    return;
  }
  if (!/^https?:\/\/.+/i.test(streamUrl)) {
    showToast("URL must start with http:// or https://");
    urlEl.focus();
    return;
  }

  const customStation = {
    id: `custom-${Date.now()}`,
    name,
    city,
    logo: "",
    stream: streamUrl,
    streams: [{ url: streamUrl }],
    isCustom: true
  };

  favorites.unshift(customStation);
  localStorage.setItem('radioFavorites', JSON.stringify(favorites));
  updateFavoritesCountBadge();

  nameEl.value = "";
  urlEl.value = "";
  if (cityEl) cityEl.value = "";
  toggleCustomStationForm();

  const settingsOverlay = document.getElementById("settingsOverlay");
  if (settingsOverlay) settingsOverlay.classList.remove("active");

  if (showFavoritesOnly) {
    load(1, false);
  }
  play(customStation, 0);
  showToast(`Added "${name}"`);
}

// --- TRACK HISTORY ---
let trackHistory = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem('radioTrackHistory') || '[]');
    return Array.isArray(raw) ? raw.slice(0, 40) : [];
  } catch {
    return [];
  }
})();

function escapeTrackHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTrackTime(ts) {
  if (!ts) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function recordTrackHistory(title, station) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || cleanTitle.length < 3) return;
  const lower = cleanTitle.toLowerCase();
  if (['now playing', 'connecting...', 'buffering...', 'stream unavailable'].includes(lower)) return;
  const stationName = (station && station.name) ? station.name : 'Radio';
  if (lower === stationName.trim().toLowerCase()) return;

  if (trackHistory.length > 0 && trackHistory[0].title === cleanTitle && trackHistory[0].station === stationName) {
    return;
  }

  trackHistory.unshift({
    title: cleanTitle,
    station: stationName,
    ts: Date.now()
  });
  if (trackHistory.length > 40) trackHistory.length = 40;
  try { localStorage.setItem('radioTrackHistory', JSON.stringify(trackHistory)); } catch {}
  renderTrackHistory();
}

function renderTrackHistory() {
  const list = document.getElementById("trackHistoryList");
  const desc = document.getElementById("trackHistoryDesc");
  if (!list || !desc) return;

  if (!trackHistory.length) {
    desc.innerText = "No tracks logged yet";
    list.innerHTML = `<div class="stats-empty">No tracks played yet</div>`;
    return;
  }

  desc.innerText = `${trackHistory.length} recent track${trackHistory.length > 1 ? 's' : ''}`;
  list.innerHTML = trackHistory.map((item, idx) => `
    <div class="track-history-item">
      <div class="track-history-info">
        <div class="track-history-title" title="${escapeTrackHtml(item.title)}">${escapeTrackHtml(item.title)}</div>
        <div class="track-history-sub">${escapeTrackHtml(item.station)} · ${formatTrackTime(item.ts)}</div>
      </div>
      <div class="track-history-actions">
        <button class="track-act-btn" onclick="copyTrackTitle(${idx})" title="Copy title">Copy</button>
        <button class="track-act-btn" onclick="searchTrackOnYouTube(${idx})" title="Search on YouTube">YT</button>
      </div>
    </div>
  `).join('');
}

function copyTrackTitle(idx) {
  const item = trackHistory[idx];
  if (!item) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(item.title).then(() => showToast("Title copied")).catch(() => {});
  }
}

async function searchTrackOnYouTube(idx) {
  const item = trackHistory[idx];
  if (!item) return;
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(item.title)}`;
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      await window.__TAURI__.core.invoke('open_external_url', { url });
      return;
    } catch (e) {
      console.warn("Failed to open external URL:", e);
    }
  }
  window.open(url, '_blank', 'noopener');
}

function clearTrackHistory() {
  if (!trackHistory.length) return;
  trackHistory = [];
  localStorage.removeItem('radioTrackHistory');
  renderTrackHistory();
  showToast("Track history cleared");
}

// --- SMART AUDIO DUCKING (Windows WASAPI) ---
function syncDuckingModeUI() {
  const mode = ['off', 'duck', 'pause'].includes(appSettings.duckingMode) ? appSettings.duckingMode : 'off';
  const bOff = document.getElementById('duckModeOff');
  const bDuck = document.getElementById('duckModeDuck');
  const bPause = document.getElementById('duckModePause');
  if (bOff) bOff.classList.toggle('active', mode === 'off');
  if (bDuck) bDuck.classList.toggle('active', mode === 'duck');
  if (bPause) bPause.classList.toggle('active', mode === 'pause');

  if (window.__TAURI__ && window.__TAURI__.core) {
    window.__TAURI__.core.invoke('is_audio_ducking_supported').then((supported) => {
      const row = document.getElementById('duckingSettingRow');
      if (row) row.style.display = supported ? '' : 'none';
      if (supported) {
        window.__TAURI__.core.invoke('set_audio_ducking_monitor', { enabled: mode !== 'off' }).catch(() => {});
      }
    }).catch(() => {});
  }
}

function setDuckingMode(mode) {
  const target = ['off', 'duck', 'pause'].includes(mode) ? mode : 'off';
  appSettings.duckingMode = target;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  if (target === 'off') {
    handleAudioDuckState(false);
  }
  syncDuckingModeUI();
  const labels = { off: 'Auto-Ducking Off', duck: 'Auto-Ducking: 15%', pause: 'Auto-Ducking: Auto-Pause' };
  showToast(labels[target]);
}

function handleAudioDuckState(ducked) {
  const mode = ['off', 'duck', 'pause'].includes(appSettings.duckingMode) ? appSettings.duckingMode : 'off';
  isAudioDucked = !!ducked && mode !== 'off';

  if (audioCtx && duckGain) {
    const now = audioCtx.currentTime;
    const targetGain = (isAudioDucked && mode === 'duck') ? 0.15 : 1.0;
    try {
      duckGain.gain.setTargetAtTime(targetGain, now, isAudioDucked ? 0.12 : 0.25);
    } catch {
      duckGain.gain.value = targetGain;
    }
  }

  if (mode === 'pause') {
    if (isAudioDucked && isPlaying && !audio.paused) {
      pausedByDucking = true;
      pausedByDuckingAt = Date.now();
      audio.pause();
    } else if (!isAudioDucked && pausedByDucking && !userPausedIntent && playingRadio) {
      const pausedMs = Date.now() - pausedByDuckingAt;
      pausedByDucking = false;
      pausedByDuckingAt = 0;
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      // If paused for >= 25s (e.g. a phone/Zoom call), reconnect fresh to live stream so TCP never stalls
      if (pausedMs >= 25000) {
        play(playingRadio.originalRadio || playingRadio, playingRadio.currentStreamIndex || 0);
      } else {
        fadeAudioIn(0.28);
        audio.play().catch(() => {
          if (!userPausedIntent && playingRadio) {
            play(playingRadio.originalRadio || playingRadio, playingRadio.currentStreamIndex || 0);
          }
        });
        isPlaying = true;
        updatePlayerUI();
      }
    }
  } else if (!isAudioDucked && pausedByDucking) {
    pausedByDucking = false;
    pausedByDuckingAt = 0;
  }
}

// --- RECENTLY PLAYED STATIONS & QUICK PRESETS 1-5 ---
let recentStations = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem('radioRecentStations') || '[]');
    return Array.isArray(raw) ? raw.slice(0, 6) : [];
  } catch {
    return [];
  }
})();

function recordRecentStation(station) {
  if (!station || !station.id || !station.name) return;
  const entry = {
    id: station.id,
    name: station.name,
    city: station.city || '',
    logo: station.logo || '',
    stream: station.stream || (station.streams && station.streams[0]?.url) || '',
    streams: station.streams || (station.stream ? [{ url: station.stream }] : [])
  };
  recentStations = [entry, ...recentStations.filter((r) => r && r.id !== entry.id)].slice(0, 12);
  try { localStorage.setItem('radioRecentStations', JSON.stringify(recentStations)); } catch {}
  renderRecentStations();
}

function renderRecentStations() {
  if (viewMode === 'recent' && !isLoadingStations) {
    load(1, false);
  }
}

function playRecentStation(idx) {
  const r = recentStations[idx];
  if (!r) return;
  play(r, 0);
}

function playQuickPreset(slot) {
  const idx = Number(slot) - 1;
  if (idx < 0 || idx >= 5) return;
  if (!Array.isArray(favorites) || !favorites[idx]) {
    showToast(`Preset #${slot} empty — add to Favorites`);
    return;
  }
  const station = favorites[idx];
  play(station, 0);
  showToast(`Preset #${slot}: ${station.name}`);
}

// --- GENRE / MOOD FILTER (Collapsible behind Filter icon button) ---
let currentGenre = '';

function toggleGenreFilterBar() {
  const row = document.getElementById('genreFilterRow');
  const btn = document.getElementById('genreToggleBtn');
  if (!row) return;
  const isOpen = !row.classList.toggle('collapsed');
  if (btn) btn.classList.toggle('open', isOpen);
}

function syncGenreToggleBtn() {
  const btn = document.getElementById('genreToggleBtn');
  if (btn) btn.classList.toggle('active-filter', !!currentGenre);
}

function selectGenre(genre) {
  currentGenre = genre || '';
  document.querySelectorAll('#genreFilterRow .genre-pill').forEach((btn) => {
    btn.classList.toggle('active', (btn.dataset.genre || '') === currentGenre);
  });
  syncGenreToggleBtn();
  currentPage = 1;
  load(1, false);
}


function syncMinimizeModeUI() {
  const mode = ['compact', 'island', 'topbar'].includes(appSettings.minimizeMode)
    ? appSettings.minimizeMode
    : 'compact';
  const btnCompact = document.getElementById('minModeCompact');
  const btnIsland = document.getElementById('minModeIsland');
  const btnTopbar = document.getElementById('minModeTopbar');
  if (btnCompact) btnCompact.classList.toggle('active', mode === 'compact');
  if (btnIsland) btnIsland.classList.toggle('active', mode === 'island');
  if (btnTopbar) btnTopbar.classList.toggle('active', mode === 'topbar');

  const minBtn = document.getElementById('minimizeBtn');
  if (minBtn) {
    const labels = { compact: 'Compact', island: 'Dynamic Island', topbar: 'Top Bar' };
    minBtn.title = `Minimize (${labels[mode]})`;
  }
}

function setMinimizeMode(mode, silent = false) {
  const valid = ['compact', 'island', 'topbar'].includes(mode) ? mode : 'compact';
  appSettings.minimizeMode = valid;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  syncMinimizeModeUI();
  if (!silent) {
    const labels = { compact: 'Compact', island: 'Dynamic Island', topbar: 'Top Bar' };
    showToast(`Minimize: ${labels[valid]}`);
  }
}

let currentSettingsTab = 'appearance';
function setSettingsTab(tab) {
  const valid = ['appearance', 'audio', 'general'].includes(tab) ? tab : 'appearance';
  currentSettingsTab = valid;
  const map = {
    appearance: ['setTabAppearance', 'settingsPaneAppearance'],
    audio: ['setTabAudio', 'settingsPaneAudio'],
    general: ['setTabGeneral', 'settingsPaneGeneral']
  };
  Object.entries(map).forEach(([key, [btnId, paneId]]) => {
    const btn = document.getElementById(btnId);
    const pane = document.getElementById(paneId);
    if (btn) btn.classList.toggle('active', key === valid);
    if (pane) pane.classList.toggle('active', key === valid);
  });
  const sc = document.getElementById('settingsContent');
  if (sc) sc.scrollTop = 0;
}

function toggleSettings() {
  const about = document.getElementById("aboutOverlay");
  if (about) about.classList.remove("active");
  const activity = document.getElementById("activityOverlay");
  if (activity) activity.classList.remove("active");
  const overlay = document.getElementById("settingsOverlay");
  const isNowOpen = overlay.classList.toggle("active");
  if (isNowOpen) setSettingsTab(currentSettingsTab);
}

function toggleAbout(forceState) {
  const settings = document.getElementById("settingsOverlay");
  if (settings) settings.classList.remove("active");
  const activity = document.getElementById("activityOverlay");
  if (activity) activity.classList.remove("active");
  const about = document.getElementById("aboutOverlay");
  if (!about) return;
  if (typeof forceState === 'boolean') {
    about.classList.toggle("active", forceState);
  } else {
    about.classList.toggle("active");
  }
}

let currentActivityTab = 'history';
function setActivityTab(tab) {
  currentActivityTab = tab === 'stats' ? 'stats' : 'history';
  const btnH = document.getElementById('actTabHistory');
  const btnS = document.getElementById('actTabStats');
  const paneH = document.getElementById('activityPaneHistory');
  const paneS = document.getElementById('activityPaneStats');
  if (btnH) btnH.classList.toggle('active', currentActivityTab === 'history');
  if (btnS) btnS.classList.toggle('active', currentActivityTab === 'stats');
  if (paneH) paneH.classList.toggle('active', currentActivityTab === 'history');
  if (paneS) paneS.classList.toggle('active', currentActivityTab === 'stats');
  if (currentActivityTab === 'history') {
    renderTrackHistory();
  } else if (typeof renderListeningStats === 'function') {
    renderListeningStats();
  }
}

function toggleActivity(forceState, defaultTab) {
  const settings = document.getElementById("settingsOverlay");
  if (settings) settings.classList.remove("active");
  const about = document.getElementById("aboutOverlay");
  if (about) about.classList.remove("active");
  const activity = document.getElementById("activityOverlay");
  if (!activity) return;
  const next = typeof forceState === 'boolean' ? forceState : !activity.classList.contains("active");
  activity.classList.toggle("active", next);
  if (next) {
    setActivityTab(defaultTab || currentActivityTab || 'history');
  }
}

let _pendingUpdate = null;
async function showUpdateModal(update, isPortable = false) {
  _pendingUpdate = update;
  
  const about = document.getElementById("aboutOverlay");
  if (about && !about.classList.contains("active")) {
    toggleAbout(true);
  }

  document.getElementById("updateModalVersion").innerText = `v${update.version}`;
  document.getElementById("updateModalNotes").innerText = update.body || 'Bug fixes and improvements.';
  
  const installBtn = document.getElementById("updateModalInstallBtn");
  
  if (isPortable) {
    installBtn.innerText = "Download";
    installBtn.disabled = false;
    installBtn.onclick = async () => {
      try {
        installBtn.innerText = "Downloading...";
        installBtn.disabled = true;
        
        const response = await fetch('https://github.com/khoirulaksara/archradio/releases/latest/download/latest.json?t=' + Date.now());
        const data = await response.json();
        
        if (data.portable_url) {
          const filename = `Arch-Radio-v${update.version}-Portable.exe`;
          await window.__TAURI__.core.invoke('download_portable', { 
            url: data.portable_url,
            filename: filename
          });
          
          installBtn.innerText = "Downloaded";
          showToast("Update downloaded");
          
          document.getElementById("updateModalNotes").innerText = `Saved as ${filename}. Close this window and run the new file.`;
        } else {
          throw new Error("Portable URL not found");
        }
      } catch (e) {
        console.error("Portable download failed:", e);
        installBtn.innerText = "Retry";
        installBtn.disabled = false;
        showToast("Download failed");
      }
    };
  } else {
    installBtn.innerText = "Install & Relaunch";
    installBtn.disabled = false;
    installBtn.onclick = async () => {
      installBtn.innerText = "Installing...";
      installBtn.disabled = true;
      await _pendingUpdate.downloadAndInstall();
    };
  }
  
  document.getElementById("updateModalBackdrop").classList.add("active");
}

let isStoreBuild = false;
let hasAvailableUpdate = false;
let availableUpdateVersion = null;

const MS_STORE_DEEP_LINK = 'ms-windows-store://pdp/?productid=9NRKJW9Z9RDV';
const MS_STORE_WEB_URL = 'https://apps.microsoft.com/detail/9NRKJW9Z9RDV';
const MS_STORE_VERSION_URL = 'https://radio.serat.us/store-version.json';
const SUPPORT_URLS = {
  saweria: 'https://saweria.co/khoirulaksara',
  paypal: 'https://paypal.me/gonzsky'
};

async function openSupportLink(provider = 'saweria') {
  const url = SUPPORT_URLS[provider] || SUPPORT_URLS.saweria;
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      await window.__TAURI__.core.invoke('open_external_url', { url });
      return;
    } catch {}
  }
  window.open(url, '_blank', 'noopener');
}

function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function openMicrosoftStorePage() {
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      await window.__TAURI__.core.invoke('open_external_url', { url: MS_STORE_DEEP_LINK });
      return;
    } catch {
      try {
        await window.__TAURI__.core.invoke('open_external_url', { url: MS_STORE_WEB_URL });
        return;
      } catch {}
    }
  }
  window.open(MS_STORE_WEB_URL, '_blank', 'noopener');
}

function setUpdateAvailableState(available, version = null) {
  hasAvailableUpdate = !!available;
  availableUpdateVersion = available ? (version || null) : null;

  const menuBadge = document.getElementById("updateBadge");
  if (menuBadge) menuBadge.classList.toggle("active", hasAvailableUpdate);

  const aboutPill = document.getElementById("aboutUpdatePill");
  if (aboutPill) {
    aboutPill.classList.toggle("active", hasAvailableUpdate);
    if (hasAvailableUpdate) {
      if (isStoreBuild) {
        aboutPill.innerText = availableUpdateVersion
          ? `★ v${availableUpdateVersion} on Microsoft Store`
          : "★ Update on Microsoft Store";
      } else {
        aboutPill.innerText = availableUpdateVersion
          ? `★ v${availableUpdateVersion} available`
          : "★ Update available";
      }
    }
  }

  const btn = document.getElementById("checkUpdateBtn");
  if (btn && hasAvailableUpdate) {
    if (isStoreBuild) {
      btn.innerText = availableUpdateVersion
        ? `Update v${availableUpdateVersion} in Microsoft Store`
        : "Update in Microsoft Store";
    } else {
      btn.innerText = availableUpdateVersion
        ? `Update to v${availableUpdateVersion}`
        : "Update available";
    }
  }
}

async function initUpdateChannel() {
  if (window.__TAURI__ && window.__TAURI__.core) {
    try {
      isStoreBuild = !!(await window.__TAURI__.core.invoke('is_store_build'));
    } catch (e) {
      isStoreBuild = false;
    }
  }
  window.__isStoreBuild = isStoreBuild;

  if (isStoreBuild) {
    const btn = document.getElementById("checkUpdateBtn");
    if (btn && !hasAvailableUpdate) {
      btn.innerText = "Check in Microsoft Store";
      btn.disabled = false;
      btn.style.opacity = "";
      btn.style.cursor = "pointer";
    }
  }
}

async function checkStoreUpdatesSilently() {
  if (!window.__TAURI__ || !window.__TAURI__.app) return;
  try {
    const currentVer = await window.__TAURI__.app.getVersion();
    let data = null;
    try {
      const resp = await fetch(`${MS_STORE_VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (resp.ok) data = await resp.json();
    } catch {
      if (window.__TAURI__.core) {
        const bytes = await window.__TAURI__.core.invoke('proxy_get', { url: `${MS_STORE_VERSION_URL}?t=${Date.now()}` });
        data = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
      }
    }
    if (data && data.version && compareSemver(data.version, currentVer) > 0) {
      setUpdateAvailableState(true, data.version);
    } else {
      setUpdateAvailableState(false, null);
    }
  } catch (e) {
    console.warn("Silent Store update check failed:", e);
  }
}

async function checkUpdatesSilently() {
  if (isStoreBuild || window.__isStoreBuild) {
    await checkStoreUpdatesSilently();
    return;
  }
  if (!window.__TAURI__ || !window.__TAURI__.updater) return;
  try {
    const update = await window.__TAURI__.updater.check();
    if (update) {
      setUpdateAvailableState(true, update.version);
    } else {
      setUpdateAvailableState(false, null);
    }
  } catch (e) {
    console.warn("Silent update check failed:", e);
  }
}

async function updateAppVersion() {
  if (!window.__TAURI__ || !window.__TAURI__.app) return;
  try {
    const version = await window.__TAURI__.app.getVersion();
    const display = document.getElementById("appVersionDisplay");
    if (display) display.innerText = `v${version}`;
  } catch (e) {
    console.warn("Failed to get app version:", e);
  }
}

function restoreLastPlayed() {
  // Never overwrite if the user already started playing a station!
  if (playingRadio || isPlaying || !audio.paused) return;
  const saved = localStorage.getItem('lastPlayedRadio');
  if (saved) {
    try {
      const radio = JSON.parse(saved);
      playingRadio = radio;
      isPlaying = false;
      try {
        updatePlayerUI();
      } catch (uiErr) {
        console.warn("Initial updatePlayerUI warning:", uiErr);
      }

      // Auto-play last selected radio on launch when enabled (default ON)
      const targetRadio = radio.originalRadio
        ? {
            ...radio,
            ...radio.originalRadio,
            stream: radio.originalRadio.stream || radio.stream,
            streams: (Array.isArray(radio.originalRadio.streams) && radio.originalRadio.streams.length > 0)
              ? radio.originalRadio.streams
              : (Array.isArray(radio.streams) ? radio.streams : [])
          }
        : radio;
      const hasStream = !!(targetRadio.stream || (Array.isArray(targetRadio.streams) && targetRadio.streams.length > 0) || targetRadio.url || targetRadio.url_resolved);
      if (appSettings.autoPlay !== false && hasStream) {
        setTimeout(() => {
          if (playingRadio === radio && !isPlaying && audio.paused) {
            console.log("[AutoPlay] Restoring & playing:", targetRadio.name);
            play(targetRadio, radio.currentStreamIndex || 0);
          }
        }, 450);
      }
    } catch (e) {
      console.warn("Failed to restore last played:", e);
    }
  }
}

function closeUpdateModal() {
  document.getElementById("updateModalBackdrop").classList.remove("active");
  _pendingUpdate = null;
}

const playIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke-width="0" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>'
const pauseIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke-width="0" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>'

function toggleExpandPlayer(e) {
  // Restore if in compact mode
  if (document.body.classList.contains('compact-mode')) {
    toggleCompactMode(false);
    return;
  }

  // Ignore clicks on buttons/inputs/visualizer context menu EXCEPT the collapse button
  if ((e && e.target.closest('button')) || (e && e.target.closest('input')) || (e && e.target.closest('#vizDropdownMenu'))) {
    if (!e.target.closest('#collapseBtn')) {
      return;
    }
  }
  
  const cityOptions = document.getElementById("cityOptions");
  if (cityOptions) cityOptions.classList.remove("show");
  const vizMenu = document.getElementById("vizDropdownMenu");
  if (vizMenu && vizMenu.classList.contains("open")) {
    vizMenu.classList.remove("open");
    if (e && !e.target.closest('#collapseBtn')) {
      e.stopPropagation();
      return;
    }
  }

  const player = document.getElementById("mainPlayer");
  const isNowExpanded = player.classList.toggle("expanded");
  document.body.classList.toggle("player-expanded", isNowExpanded);
  if (typeof refreshSubtitleMarquee === "function") {
    setTimeout(refreshSubtitleMarquee, 470);
  }
  if (e) e.stopPropagation();
}

let isCompact = false;

async function toggleCompactMode(enabled) {
  if (enabled && (appSettings.island || appSettings.topbar)) {
    appSettings.island = false;
    appSettings.topbar = false;
    isIslandOpen = false;
    localStorage.setItem('radioSettings', JSON.stringify(appSettings));
    document.body.classList.remove('island-mode', 'island-open', 'topbar-mode');
    const islandCheckbox = document.getElementById("settingIsland");
    if (islandCheckbox) islandCheckbox.checked = false;
    const topbarCheckbox = document.getElementById("settingTopbar");
    if (topbarCheckbox) topbarCheckbox.checked = false;
  }
  isCompact = enabled; // Update global state
  if (enabled) {

    document.body.classList.add('compact-mode');
    // Force collapse expanded player when entering widget mode
    const player = document.getElementById("mainPlayer");
    if (player && player.classList.contains("expanded")) {
      player.classList.remove("expanded");
      document.body.classList.remove("player-expanded");
      const bg = document.getElementById("expandedBg");
      if (bg) bg.style.backgroundImage = "none";
    }
  } else {
    document.body.classList.remove('compact-mode');
  }
  
  // Call the native Rust window management atomically
  try {
    const nextMode = enabled ? 'compact' : 'normal';
    _lastSyncedWindowKey = `${nextMode}|false|${!!appSettings.onTop}`;
    await window.__TAURI__.core.invoke('set_window_mode', {
      mode: nextMode,
      islandExpanded: false
    });
  } catch (err) {
    console.error("Failed to invoke set_window_mode", err);
  }
}





function updateFavoritesCountBadge() {
  const badge = document.getElementById("favCountBadge");
  if (badge) badge.innerText = favorites.length;
}

function setViewMode(modeOrBool) {
  if (modeOrBool === true || modeOrBool === 'favorites') {
    viewMode = 'favorites';
  } else if (modeOrBool === 'recent') {
    viewMode = 'recent';
  } else {
    viewMode = 'all';
  }
  showFavoritesOnly = viewMode === 'favorites';
  const isLocal = isLocalListView();

  const tabAll = document.getElementById("tabAll");
  const tabRecent = document.getElementById("tabRecent");
  const tabFav = document.getElementById("tabFav");
  if (tabAll) tabAll.classList.toggle("active", viewMode === 'all');
  if (tabRecent) tabRecent.classList.toggle("active", viewMode === 'recent');
  if (tabFav) tabFav.classList.toggle("active", viewMode === 'favorites');

  const cityDropdown = document.getElementById("cityDropdown");
  if (cityDropdown) {
    cityDropdown.style.opacity = isLocal ? "0.45" : "1";
    cityDropdown.style.pointerEvents = isLocal ? "none" : "auto";
  }

  currentPage = 1;
  hasMoreStations = !isLocal;
  load(1, false);
}

function toggleFavoritesMode() {
  setViewMode(viewMode === 'favorites' ? 'all' : 'favorites');
}

function isFavorite(id) {
  return favorites.some(f => f.id === id);
}

function toggleFavorite(e, radioData) {
  if (e) e.stopPropagation(); // prevent playing when clicking heart
  if (isFavorite(radioData.id)) {
    favorites = favorites.filter(f => f.id !== radioData.id);
  } else {
    favorites.push(radioData);
  }
  localStorage.setItem('radioFavorites', JSON.stringify(favorites));
  updateFavoritesCountBadge();
  
  if (showFavoritesOnly) {
    load(1, false); // refresh list if we removed item
  } else {
    renderPage(); // just update icons
  }
  updatePlayerUI(); // update heart in player
}

function toggleFavoriteCurrent(e) {
  if (playingRadio) {
    toggleFavorite(e, playingRadio);
  }
}

let searchTimeout = null;
function handleSearch(e) {
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) clearBtn.style.display = e.target.value ? "flex" : "none";

  if (e.key === "Enter") {
    clearTimeout(searchTimeout);
    executeSearch(e.target.value);
  } else {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      executeSearch(e.target.value);
    }, 600);
  }
}

function clearSearch() {
  const input = document.getElementById("searchInput");
  input.value = "";
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) clearBtn.style.display = "none";
  executeSearch("");
  input.focus();
}

async function executeSearch(query) {
  searchQuery = query;
  renderRecentStations();
  currentPage = 1;
  await load(currentPage);
}

// Simple in-memory cache for API responses
const apiCache = {};
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes cache
const stationStatus = JSON.parse(localStorage.getItem('stationStatus') || '{}'); // { id: 1 (online), 0 (offline) }
let allStations = []; 
let currentSort = "name";
let currentCity = "";
let isManualCity = false;
let userCoords = null;
let citiesLoaded = false;

function toggleCityDropdown(e) {
  if (e) e.stopPropagation();

  const options = document.getElementById("cityOptions");
  
  // Close sleep dropdown if open
  const sleepOptions = document.getElementById("sleepOptions");
  if (sleepOptions) sleepOptions.classList.remove("show");
  
  const isShowing = options.classList.toggle("show");
  
  if (isShowing) {
    // Focus search input automatically
    setTimeout(() => {
      const input = document.getElementById("citySearchInput");
      if (input) {
        input.value = ""; // Clear previous search
        input.focus();
        // Trigger empty filter to show all
        filterCities({ target: input });
      }
    }, 100);
  }

  // Lazy load cities only once
  if (!citiesLoaded) {
    loadCities();
  }
}


function filterCities(e) {
  const q = e.target.value.toLowerCase();
  const options = document.querySelectorAll("#cityOptions .option");
  options.forEach(opt => {
    const text = opt.innerText.toLowerCase();
    if (text.includes(q) || q === "") {
      opt.style.display = "flex";
    } else {
      opt.style.display = "none";
    }
  });
}

const STATIONS_CACHE_KEY = 'radioStationsCache';
const CITIES_CACHE_KEY = 'radioCitiesCache';
let isShowingOfflineCache = false;

function formatErrorMessage(err) {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err.message) return err.message;
  try { return JSON.stringify(err); } catch { return String(err); }
}

function getStationCacheKey(page, limit, query, city) {
  return `p=${page}|l=${limit}|q=${(query || '').toLowerCase()}|c=${(city || '').toLowerCase()}`;
}

function loadStationsCache() {
  try {
    const raw = localStorage.getItem(STATIONS_CACHE_KEY);
    if (!raw) return { byKey: {}, allStations: [] };
    const parsed = JSON.parse(raw);
    return {
      byKey: (parsed && parsed.byKey && typeof parsed.byKey === 'object') ? parsed.byKey : {},
      allStations: Array.isArray(parsed && parsed.allStations) ? parsed.allStations : []
    };
  } catch {
    return { byKey: {}, allStations: [] };
  }
}

function saveStationsToCache(cacheKey, stations) {
  if (!Array.isArray(stations) || stations.length === 0) return;
  try {
    const cache = loadStationsCache();
    cache.byKey[cacheKey] = {
      stations,
      timestamp: Date.now()
    };

    // Keep at most 25 recent query keys to keep localStorage lightweight
    const keys = Object.keys(cache.byKey);
    if (keys.length > 25) {
      keys.sort((a, b) => (cache.byKey[a].timestamp || 0) - (cache.byKey[b].timestamp || 0));
      for (let i = 0; i < keys.length - 25; i++) {
        delete cache.byKey[keys[i]];
      }
    }

    // Merge into deduplicated pool (max 300 stations) for offline search/city filtering
    const stationMap = new Map();
    cache.allStations.forEach(s => { if (s && s.id) stationMap.set(s.id, s); });
    stations.forEach(s => { if (s && s.id) stationMap.set(s.id, s); });
    cache.allStations = Array.from(stationMap.values()).slice(-300);

    localStorage.setItem(STATIONS_CACHE_KEY, JSON.stringify(cache));
  } catch (err) {
    console.warn("Failed to save stations cache:", err);
  }
}

function getStationsFromCache(cacheKey, page, limit, query, city) {
  const cache = loadStationsCache();

  // 1. Exact cached page/query match
  const exact = cache.byKey[cacheKey];
  if (exact && Array.isArray(exact.stations) && exact.stations.length > 0) {
    return {
      stations: exact.stations,
      hasMore: exact.stations.length >= limit,
      timestamp: exact.timestamp
    };
  }

  // 2. Fallback: filter combined cached pool + favorites
  const poolMap = new Map();
  cache.allStations.forEach(s => { if (s && s.id) poolMap.set(s.id, s); });
  favorites.forEach(s => { if (s && s.id && !poolMap.has(s.id)) poolMap.set(s.id, s); });
  let pool = Array.from(poolMap.values());

  if (city) {
    const cityLower = city.toLowerCase();
    pool = pool.filter(s => {
      const sCity = (s.city || '').toLowerCase();
      return city === 'Unknown' ? !sCity : sCity === cityLower;
    });
  }
  if (query) {
    const qLower = query.toLowerCase();
    pool = pool.filter(s =>
      (s.name && s.name.toLowerCase().includes(qLower)) ||
      (s.city && s.city.toLowerCase().includes(qLower))
    );
  }

  if (pool.length === 0) return null;

  const start = (page - 1) * limit;
  const sliced = pool.slice(start, start + limit);
  if (sliced.length === 0) return null;

  return {
    stations: sliced,
    hasMore: start + limit < pool.length,
    timestamp: null
  };
}

function setOfflineBanner(visible, text = "Offline cache") {
  isShowingOfflineCache = visible;
  const banner = document.getElementById("offlineBanner");
  const textEl = document.getElementById("offlineBannerText");
  if (!banner) return;
  if (visible) {
    if (textEl) textEl.innerText = text;
    banner.style.display = "flex";
  } else {
    banner.style.display = "none";
  }
}

function retryLiveLoad() {
  citiesLoaded = false;
  isLoadingStations = false;
  isLoadingMore = false;
  load(1, false);
}

function renderCitiesIntoOptions(options, res) {
  const citiesData = res && res.data ? res.data : res;

  if (citiesData && typeof citiesData === 'object' && !Array.isArray(citiesData)) {
    const cityEntries = Object.entries(citiesData);

    if (cityEntries.length > 0) {
      cityEntries.sort((a, b) => {
        const countA = Array.isArray(a[1]) ? a[1].length : (typeof a[1] === 'number' ? a[1] : 0);
        const countB = Array.isArray(b[1]) ? b[1].length : (typeof b[1] === 'number' ? b[1] : 0);
        return countB - countA;
      }).forEach(([cityName, stations]) => {
        if (cityName && cityName !== "undefined" && cityName !== "meta") {
          const count = Array.isArray(stations) ? stations.length : (typeof stations === 'number' ? stations : 0);
          const displayCityName = cityName === "Unknown" ? "Other" : cityName;
          const div = document.createElement("div");
          div.className = "option";
          div.onclick = () => selectCity(cityName, displayCityName);
          div.innerHTML = `<span>${displayCityName}</span><span style="opacity:0.5; font-size:11px; font-weight:600">${count}</span>`;
          div.style.display = "flex";
          div.style.justifyContent = "space-between";
          options.appendChild(div);
        }
      });
      return true;
    }
  }

  const cities = (res && res.data) || (Array.isArray(res) ? res : []);
  if (Array.isArray(cities) && cities.length > 0) {
    cities.forEach(item => {
      let cityName = typeof item === 'string' ? item : (item.city || item.name || item.group || item.key);
      let count = item.count || (Array.isArray(item.stations) ? item.stations.length : 0);
      if (cityName) {
        const displayCityName = cityName === "Unknown" ? "Other" : cityName;
        const div = document.createElement("div");
        div.className = "option";
        div.onclick = () => selectCity(cityName, displayCityName);
        div.innerHTML = `<span>${displayCityName}</span><span style="opacity:0.5; font-size:10px">(${count})</span>`;
        div.style.display = "flex";
        div.style.justifyContent = "space-between";
        options.appendChild(div);
      }
    });
    return true;
  }
  return false;
}

function getFallbackCitiesFromStationCache() {
  const cache = loadStationsCache();
  const counts = {};
  [...cache.allStations, ...favorites].forEach(s => {
    if (!s || !s.id) return;
    const city = s.city || 'Unknown';
    counts[city] = (counts[city] || 0) + 1;
  });
  return Object.keys(counts).length > 0 ? counts : null;
}

async function loadCities() {
  const options = document.getElementById("cityOptions");
  if (!options) return;
  options.innerHTML = `
    <div class="dropdown-search-box">
      <input type="text" id="citySearchInput" placeholder="Find city..." onkeyup="filterCities(event)" onclick="event.stopPropagation()" autocomplete="off" spellcheck="false">
    </div>
    <div class="option" onclick="selectCity('', 'All Cities')">All Cities</div>
  `;
  
  const loading = document.createElement("div");
  loading.className = "loading-option";
  loading.innerText = "Loading cities...";
  options.appendChild(loading);

  try {
    const res = await window.__TAURI__.core.invoke('get_cities');
    loading.remove();

    if (renderCitiesIntoOptions(options, res)) {
      citiesLoaded = true;
      try {
        localStorage.setItem(CITIES_CACHE_KEY, JSON.stringify({ data: res, timestamp: Date.now() }));
      } catch {}
    }
  } catch (e) {
    console.error("Failed to load cities", e);
    // Try local cities cache first, then derive from cached stations
    let fallbackData = null;
    try {
      const cachedRaw = localStorage.getItem(CITIES_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && parsed.data) fallbackData = parsed.data;
      }
    } catch {}
    if (!fallbackData) {
      fallbackData = getFallbackCitiesFromStationCache();
    }

    if (fallbackData && renderCitiesIntoOptions(options, fallbackData)) {
      loading.remove();
      citiesLoaded = false; // Allow retry later when online
    } else {
      loading.innerText = "Failed to load cities";
    }
  }
}

function selectCity(city, label) {
  currentCity = city;
  isManualCity = true;
  document.getElementById("selectedCityLabel").innerText = label;
  document.getElementById("cityOptions").classList.remove("show");
  currentPage = 1;
  load(1);
}

async function detectLocationByIP() {
  try {
    const data = await window.__TAURI__.core.invoke('detect_ip_location');
    if (data && data.city && !currentCity) {
      currentCity = data.city;
      isManualCity = true;
      const label = document.getElementById('selectedCityLabel');
      if (label) label.innerText = data.city;
      console.log(`Auto-detected city: ${data.city}`);
      return true;
    }
  } catch (e) {
    console.warn("IP Location detection failed", e);
  }
  return false;
}

async function initGeolocation() {
  // 1. Try to detect by IP first (fastest)
  await detectLocationByIP();
  
  // 2. Load the state (either detected city or default)
  load(1);

  // 3. Try real GPS using native plugin (more professional prompt)
  try {
    if (window.__TAURI__ && window.__TAURI__.geolocation) {
      const pos = await window.__TAURI__.geolocation.getCurrentPosition();
      if (pos && pos.coords) {
        userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // Only reload if we haven't selected a city manually
        if (!currentCity) load(1);
      }
    }
  } catch (err) {
    console.warn("Native GPS failed or denied", err);
  }
}

// Close dropdown when clicking outside
window.addEventListener('click', (e) => {
  const dropdown = document.getElementById('cityDropdown');
  if (dropdown && !dropdown.contains(e.target)) {
    const options = document.getElementById('cityOptions');
    if (options) options.classList.remove('show');
  }
});

let isLoadingStations = false;
let isLoadingMore = false;
let hasMoreStations = true;

async function fetchFromAPI(page, limit, query = "") {
  let params = `page=${page}&limit=${limit}`;
  if (query) params += `&q=${encodeURIComponent(query)}`;
  if (currentCity) {
    // If city is "Unknown", we pass an empty string to the API to fetch stations without a city
    const apiCity = currentCity === "Unknown" ? "" : currentCity;
    params += `&city=${encodeURIComponent(apiCity)}`;
  }
  if (currentSort) params += `&sort=${currentSort}`;
  
  if (userCoords && !query && !currentCity && !isManualCity) {
    params += `&lat=${userCoords.lat}&lng=${userCoords.lng}&radius=100`;
  }

  // Safety timeout for invoke
  const timeoutPromise = new Promise((_, reject) => 
    setTimeout(() => reject(new Error("Request timeout (20s)")), 20000)
  );

  try {
    console.log("Invoking get_indonesia_stations with params:", params);
    const invokePromise = window.__TAURI__.core.invoke('get_indonesia_stations', { params });
    const res = await Promise.race([invokePromise, timeoutPromise]);
    return res;
  } catch (err) {
    console.error("Backend fetch failed:", err);
    throw err;
  }
}

async function load(page = 1, append = false) {
  if (append) {
    if (isLoadingMore || isLoadingStations || !hasMoreStations) return;
    isLoadingMore = true;
  } else {
    if (isLoadingStations) return;
    isLoadingStations = true;
    currentPage = page;
    hasMoreStations = !isLocalListView();
  }

  const listEl = document.getElementById("list");
  if (!listEl) {
    isLoadingStations = false;
    isLoadingMore = false;
    return;
  }

  if (!append) {
    listEl.scrollTop = 0;
    listEl.innerHTML = `
      <div class="loader-container">
        <div class="premium-loader"></div>
        <div style="font-size:12px; opacity:0.6; margin-top:10px">Loading stations...</div>
      </div>`;
  } else {
    const loadMoreBtn = document.getElementById("loadMoreBtn");
    if (loadMoreBtn) {
      loadMoreBtn.disabled = true;
      loadMoreBtn.innerText = "Loading more...";
    }
  }

  const prevScrollTop = listEl.scrollTop;

  try {
    if (isLocalListView()) {
      setOfflineBanner(false);
      const sourceList = viewMode === 'recent' ? recentStations : favorites;
      const q = (searchQuery || currentGenre || '').toLowerCase();
      const filtered = q
        ? sourceList.filter(f =>
            f &&
            ((f.name && f.name.toLowerCase().includes(q)) ||
             (f.city && f.city.toLowerCase().includes(q)) ||
             (f.tags && String(f.tags).toLowerCase().includes(q)))
          )
        : [...sourceList];
      currentRadios = filtered;
      hasMoreStations = false;
    } else {
      const effectiveQuery = searchQuery || currentGenre || "";
      const cacheKey = getStationCacheKey(page, limitPerPage, effectiveQuery, currentCity);
      const response = await fetchFromAPI(page, limitPerPage, effectiveQuery);
      const batch = (response && response.data) || (Array.isArray(response) ? response : []);
      const cleanBatch = Array.isArray(batch) ? batch : [];

      if (cleanBatch.length > 0) {
        saveStationsToCache(cacheKey, cleanBatch);
      }
      setOfflineBanner(false);

      if (append) {
        const existingIds = new Set(currentRadios.map(r => r && r.id));
        const uniqueNew = cleanBatch.filter(r => r && r.id && !existingIds.has(r.id));
        currentRadios = [...currentRadios, ...uniqueNew];
        hasMoreStations = cleanBatch.length >= limitPerPage && uniqueNew.length > 0;
        appendStationsToDOM(uniqueNew);
      } else {
        currentRadios = cleanBatch;
        hasMoreStations = cleanBatch.length >= limitPerPage;
        renderPage();
      }
    }

    if (isLocalListView()) {
      renderPage();
    }
  } catch (e) {
    console.error("Load error:", e);
    const errMsg = formatErrorMessage(e);

    const cacheKey = getStationCacheKey(page, limitPerPage, searchQuery, currentCity);
    const cached = !isLocalListView() ? getStationsFromCache(cacheKey, page, limitPerPage, searchQuery, currentCity) : null;

    if (cached && cached.stations.length > 0) {
      setOfflineBanner(true, "Offline cache");
      if (append) {
        const existingIds = new Set(currentRadios.map(r => r && r.id));
        const uniqueNew = cached.stations.filter(r => r && r.id && !existingIds.has(r.id));
        currentRadios = [...currentRadios, ...uniqueNew];
        hasMoreStations = cached.hasMore && uniqueNew.length > 0;
        appendStationsToDOM(uniqueNew);
      } else {
        currentRadios = cached.stations;
        hasMoreStations = cached.hasMore;
        renderPage();
        showToast("Offline — using cache");
      }
    } else if (append) {
      hasMoreStations = false;
      updateLoadMoreFooter(listEl);
    } else {
      setOfflineBanner(false);
      const safeErr = errMsg.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const favBtnHtml = favorites.length > 0
        ? `<button class="page-btn" style="margin-top:8px; margin-left:6px" onclick="isLoadingStations=false; setViewMode(true);">Favorites (${favorites.length})</button>`
        : '';
      listEl.innerHTML = `
        <div class="loading" style="color:#ef4444; padding: 0 16px; text-align: center;">
          <div style="font-weight: 600;">Failed to load stations</div>
          <div style="font-size:11px; opacity:0.75; margin-top:6px; word-break: break-word;">${safeErr}</div>
          <div style="font-size:10px; opacity:0.55; margin-top:4px; color: var(--text-muted);">Check your connection</div>
          <div style="margin-top:14px;">
            <button class="page-btn" onclick="isLoadingStations=false; load(1, false)">Retry</button>${favBtnHtml}
          </div>
        </div>`;
    }
  } finally {
    isLoadingStations = false;
    isLoadingMore = false;
  }
}

async function loadMoreStations() {
  if (isLocalListView() || !hasMoreStations || isLoadingStations || isLoadingMore) return;
  currentPage += 1;
  await load(currentPage, true);
}

function scrollListToTop() {
  const listEl = document.getElementById("list");
  if (listEl) {
    listEl.scrollTo({ top: 0, behavior: "smooth" });
  }
}

// Infinite scroll + Back-to-top visibility listener
const stationListEl = document.getElementById("list");
if (stationListEl) {
  stationListEl.addEventListener("scroll", () => {
    const topBtn = document.getElementById("scrollTopBtn");
    if (topBtn) {
      topBtn.classList.toggle("visible", stationListEl.scrollTop > 280);
    }
    if (isLocalListView() || !hasMoreStations || isLoadingStations || isLoadingMore) return;
    // Prefetch 220px before bottom so next batch is ready seamlessly
    if (stationListEl.scrollTop + stationListEl.clientHeight >= stationListEl.scrollHeight - 220) {
      loadMoreStations();
    }
  });
}

function createStationNodes(r, isAppended = false) {
  const nodes = [];
  const streamsToRender = (r.streams && r.streams.length > 1) ? r.streams : [ { url: r.stream } ];

  streamsToRender.forEach((stream, sIdx) => {
    const streamLabel = (r.streams && r.streams.length > 1) ? ` #${sIdx + 1}` : "";
    const isActive = playingRadio && playingRadio.id === r.id && playingRadio.currentStreamIndex === sIdx;
    const isFav = isFavorite(r.id);

    const statusVal = stationStatus[r.id];
    let statusClass = 'unknown';
    let statusLabel = 'Checking...';
    if (statusVal === 1) {
      statusClass = 'online';
      statusLabel = 'Online';
    } else if (statusVal === 0) {
      statusClass = 'offline';
      statusLabel = 'Offline';
    }

    const div = document.createElement("div");
    div.className = `item${isActive ? ' active' : ''}${isAppended ? ' item-appended' : ''}`;

    const origIdx = currentRadios.findIndex(rad => rad && rad.id === r.id);
    div.onclick = () => play(origIdx, sIdx);

    const imgSrc = r.logo || fallbackImage;
    const imgHtml = `<img src="${imgSrc}" loading="lazy" onerror="this.src='${fallbackImage}'">`;
    const heartFill = isFav ? 'currentColor' : 'none';
    const heartColor = isFav ? 'var(--heart-color)' : 'currentColor';
    const cityHtml = r.city ? `<div class="item-city-sub">${r.city}</div>` : '';
    const favSlotIdx = showFavoritesOnly ? favorites.findIndex(f => f && f.id === r.id) : -1;
    const presetBadgeHtml = (showFavoritesOnly && favSlotIdx >= 0 && favSlotIdx < 5 && sIdx === 0)
      ? `<span class="preset-slot-badge" title="Quick Preset Ctrl+Alt+${favSlotIdx + 1}">${favSlotIdx + 1}</span>`
      : '';

    const radioJson = JSON.stringify(r).replace(/"/g, '&quot;');

    div.innerHTML = `
      <div class="item-icon">${imgHtml}</div>
      <div class="item-details">
        <div style="display: flex; align-items: center; gap: 6px;">
          <div class="status-dot ${statusClass}" title="${statusLabel}"></div>
          ${presetBadgeHtml}
          <div class="item-name">${r.name}${streamLabel}</div>
        </div>
        ${cityHtml}
        <div class="item-status">Playing</div>
      </div>
      <div class="bars">
        <div class="bar"></div>
        <div class="bar"></div>
        <div class="bar"></div>
      </div>
      <button class="fav-btn ${isFav ? 'favorited' : ''}" onclick="toggleFavorite(event, ${radioJson})">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="${heartFill}" stroke="${heartColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
      </button>
    `;
    nodes.push(div);
  });

  return nodes;
}

function updateLoadMoreFooter(list) {
  const oldFooter = document.getElementById("loadMoreFooter");
  if (oldFooter) oldFooter.remove();
  if (isLocalListView() || !list) return;

  const footer = document.createElement("div");
  footer.className = "load-more-footer";
  footer.id = "loadMoreFooter";
  if (hasMoreStations) {
    footer.innerHTML = `
      <button class="load-more-btn" id="loadMoreBtn" onclick="loadMoreStations()">
        <span>Load more stations</span>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>`;
  } else {
    footer.innerHTML = `<div class="load-more-end">Showing all ${currentRadios.length} stations</div>`;
  }
  list.appendChild(footer);
}

// Smoothly append new batch directly at bottom WITHOUT resetting scroll or re-sorting above
function appendStationsToDOM(newBatch) {
  const list = document.getElementById("list");
  if (!list) return;
  const oldFooter = document.getElementById("loadMoreFooter");
  if (oldFooter) oldFooter.remove();

  if (Array.isArray(newBatch) && newBatch.length > 0) {
    const frag = document.createDocumentFragment();
    newBatch.forEach((r) => {
      if (!r || !r.id) return;
      createStationNodes(r, true).forEach(node => frag.appendChild(node));
    });
    list.appendChild(frag);
  }
  updateLoadMoreFooter(list);
}

function renderPage() {
  const list = document.getElementById("list");
  if (!list) return;
  const prevScroll = list.scrollTop;
  list.innerHTML = "";
  updateFavoritesCountBadge();

  if (!Array.isArray(currentRadios) || currentRadios.length === 0) {
    const emptyMsg = viewMode === 'favorites'
      ? "No favorites yet"
      : (viewMode === 'recent' ? "No recent stations yet" : "No stations found");
    list.innerHTML = `<div class="loading">${emptyMsg}</div>`;
    return;
  }

  // Keep chronological order for Recent; keep stable order on multi-page; sort initial All / Favorites
  const radiosToRender = viewMode === 'recent'
    ? currentRadios.filter(r => r && r.id)
    : ((currentPage === 1 || showFavoritesOnly)
        ? [...currentRadios].filter(r => r && r.id).sort((a, b) => {
            const sA = stationStatus[a.id] === undefined ? 0.5 : stationStatus[a.id];
            const sB = stationStatus[b.id] === undefined ? 0.5 : stationStatus[b.id];
            return sB - sA;
          })
        : currentRadios.filter(r => r && r.id));

  const frag = document.createDocumentFragment();
  radiosToRender.forEach((r) => {
    createStationNodes(r, false).forEach(node => frag.appendChild(node));
  });
  list.appendChild(frag);
  updateLoadMoreFooter(list);
  list.scrollTop = prevScroll;
}

async function play(indexOrRadio, streamIndex = 0) {
  userPausedIntent = false;
  pausedByDucking = false;
  cancelSmartReconnect();

  // Initialize Web Audio Graph for Normalizer & EQ (NEVER await audioCtx.resume() — it hangs forever if suspended!)
  initAudioGraph();
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  // Stop any active recording before switching stations
  if (isRecording && (!playingRadio || playingRadio.id !== (typeof indexOrRadio === 'object' ? indexOrRadio.id : currentRadios[indexOrRadio]?.id))) {
    await stopRecording(true);
  }
  lastIslandMeta = "";

  // Smooth short fade-out when switching from a currently playing station
  if (isPlaying && !audio.paused) {
    await fadeAudioOut(0.14);
  }

  // KILL ALL STALE TIMERS IMMEDIATELY
  clearTimeout(connectionTimeout);
  clearTimeout(errorTimeout);
  clearTimeout(stallTimer);
  
  let r, index;

  if (typeof indexOrRadio === 'number') {
    index = indexOrRadio;
    r = currentRadios[index];
  } else {
    r = indexOrRadio;
    index = r.indexOnPage || 0;
  }
  if (!r) return;
  if (!playingRadio || playingRadio.id !== r.id) {
    reconnectAttempts = 0;
  }
  
  if (playingRadio && playingRadio.id === r.id && playingRadio.currentStreamIndex === streamIndex && isPlaying) {
    toggle();
    return;
  }

  const targetStream = (r.streams && r.streams.length > streamIndex) ? r.streams[streamIndex] : {};
  let streamUrl = targetStream.url || r.stream || r.url_resolved || r.url;
  if (!streamUrl) return;
  
  document.getElementById("nowSubtitle").innerText = "Connecting...";
  
  // Resolve URL (Radiojar fix)
  try {
    const resolved = await window.__TAURI__.core.invoke('resolve_url', { url: streamUrl });
    console.log("Resolved URL:", resolved);
    streamUrl = resolved;
  } catch (e) {
    console.warn("Failed to resolve URL, using original:", e);
  }

  const baseOriginal = { ...(r.originalRadio || r) };
  delete baseOriginal.originalRadio;

  playingRadio = {
    id: r.id,
    name: r.name,
    city: r.city,
    logo: r.logo,
    stream: streamUrl,
    streams: r.streams || [],
    currentStreamIndex: streamIndex,
    page: currentPage,
    indexOnPage: index,
    bitrate: r.bitrate || targetStream.bitrate,
    codec: r.codec || targetStream.codec,
    originalRadio: baseOriginal // Flat copy without recursive nesting
  };
  
  localStorage.setItem('lastPlayedRadio', JSON.stringify(playingRadio));
  recordRecentStation(playingRadio);
  
  // Start connection timeout (1 minute for maximum patience)
  clearTimeout(connectionTimeout);
  connectionTimeout = setTimeout(() => {
    if (playingRadio && playingRadio.id === r.id && !isPlaying) {
      console.warn("Connection timeout reached (60s)");
      handleError(new Error("Connection timeout"));
    }
  }, 60000);



  if (hls) {
    hls.destroy();
    hls = null;
  }

  if (streamUrl.includes('.m3u8') && Hls.isSupported()) {
    hls = new Hls();
    hls.loadSource(streamUrl);
    hls.attachMedia(audio);
    hls.on(Hls.Events.MANIFEST_PARSED, function() {
      audio.play().then(() => {
        updateMediaSession(playingRadio);
      }).catch(e => handleError(e));
      isPlaying = true;
      updatePlayerUI();
      updateAccentColor(playingRadio.logo);
    });
    hls.on(Hls.Events.ERROR, function(event, data) {
      if (data.fatal) handleError(new Error("HLS Error"));
    });
  } else {
    // Shoutcast/Klikhost Fix: Add .mp3 suffix to trick browser into immediate playback
    let finalUrl = streamUrl;
    if (!finalUrl.includes('.m3u8') && !finalUrl.includes('?')) {
      if (finalUrl.includes('klikhost') || (finalUrl.includes(':') && finalUrl.split(':').length > 2)) {
        finalUrl += finalUrl.endsWith(';') ? '?.mp3' : '/;?.mp3';
      }
    }

    audio.crossOrigin = "anonymous";
    audio.src = finalUrl;
    
    audio.play().then(() => {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      updateMediaSession(playingRadio);
    }).catch(e => {
      if (e && e.name === 'NotAllowedError') {
        console.warn("Autoplay deferred until first user interaction");
        isPlaying = false;
        const sub = document.getElementById("nowSubtitle");
        if (sub) sub.innerText = "Tap Play to start";
        updatePlayerUI();
        const unlockAutoplay = () => {
          document.removeEventListener('pointerdown', unlockAutoplay);
          document.removeEventListener('keydown', unlockAutoplay);
          if (!userPausedIntent && playingRadio && audio.paused) {
            if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
            audio.play().catch(() => {});
          }
        };
        document.addEventListener('pointerdown', unlockAutoplay, { once: true });
        document.addEventListener('keydown', unlockAutoplay, { once: true });
        return;
      }
      console.error("Play failed, trying original URL as fallback:", e);
      // Fallback to original if trick fails
      if (audio.src !== streamUrl) {
        audio.src = streamUrl;
        audio.play().catch(err => handleError(err));
      } else {
        handleError(e);
      }
    });
    isPlaying = true;
  }

  
  updatePlayerUI();
  renderPage();
}

async function updateMediaSession(radio) {
  if (!("mediaSession" in navigator)) return;

  const artSrc = await getAsDataURL(radio.logo);
  
  navigator.mediaSession.metadata = new MediaMetadata({
    title: radio.name,
    artist: radio.city || "Indonesia",
    album: "Arch Radio",
    artwork: [
      { src: artSrc, sizes: '128x128', type: 'image/png' },
      { src: artSrc, sizes: '512x512', type: 'image/png' }
    ]
  });

  // Update Rust SMTC (Arch Radio session)
  window.__TAURI__.core.invoke('update_smtc_metadata', {
    title: radio.name,
    artist: radio.city || "Indonesia",
    imageUrl: radio.logo
  }).catch(console.error);


  navigator.mediaSession.setActionHandler("play", () => toggle());
  navigator.mediaSession.setActionHandler("pause", () => toggle());
  navigator.mediaSession.setActionHandler("previoustrack", () => prev());
  navigator.mediaSession.setActionHandler("nexttrack", () => next());
}

function renderMuteIconSvg(size, vol) {
  if (vol <= 0.001) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
  }
  if (vol <= 0.5) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
}

function syncMuteIcons() {
  const isMuted = currentVolume <= 0.001;
  const targets = [
    { id: 'mainMuteBtn', size: 16 },
    { id: 'islandMuteBtn', size: 14 },
    { id: 'topbarMuteBtn', size: 13 }
  ];
  targets.forEach(({ id, size }) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.innerHTML = renderMuteIconSvg(size, currentVolume);
    btn.classList.toggle('muted', isMuted);
    btn.title = isMuted ? `Unmute (${Math.round(lastNonZeroVolume * 100)}%)` : 'Mute';
  });
}

function toggleMute(e) {
  if (e) e.stopPropagation();
  if (currentVolume > 0.001) {
    lastNonZeroVolume = currentVolume;
    localStorage.setItem('radioLastVolume', String(lastNonZeroVolume));
    changeVolume(0);
  } else {
    const restoreVol = (Number.isFinite(lastNonZeroVolume) && lastNonZeroVolume > 0.01) ? lastNonZeroVolume : 0.8;
    changeVolume(restoreVol);
  }
}

function changeVolume(val) {
  const v = Math.max(0, Math.min(1, parseFloat(val)));
  currentVolume = Number.isFinite(v) ? v : 1;
  if (currentVolume > 0.001) {
    lastNonZeroVolume = currentVolume;
    localStorage.setItem('radioLastVolume', String(lastNonZeroVolume));
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setValueAtTime(currentVolume, audioCtx.currentTime);
    audio.volume = 1.0;
  } else {
    audio.volume = currentVolume;
  }
  localStorage.setItem('radioVolume', String(currentVolume));
  const mainVol = document.getElementById('volSlider');
  const islandVol = document.getElementById('islandVolSlider');
  const topbarVol = document.getElementById('topbarVolSlider');
  if (mainVol && mainVol.value != currentVolume) mainVol.value = currentVolume;
  if (islandVol && islandVol.value != currentVolume) islandVol.value = currentVolume;
  if (topbarVol && topbarVol.value != currentVolume) topbarVol.value = currentVolume;
  syncMuteIcons();
}

let errorTimeout = null;
let userPausedIntent = false;
let reconnectAttempts = 0;
let reconnectTimer = null;
const RECONNECT_DELAYS_MS = [2000, 4000, 8000, 12000, 20000];

function cancelSmartReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

function scheduleSmartReconnect(reasonText = null) {
  if (appSettings.autoReconnect === false || userPausedIntent || !playingRadio) return false;
  if (reconnectAttempts >= RECONNECT_DELAYS_MS.length) return false;

  const delayMs = RECONNECT_DELAYS_MS[reconnectAttempts];
  reconnectAttempts++;
  const maxAttempts = RECONNECT_DELAYS_MS.length;

  const sub = document.getElementById("nowSubtitle");
  if (sub) {
    sub.innerText = reasonText || `Reconnecting (${reconnectAttempts}/${maxAttempts})...`;
  }

  cancelSmartReconnect();
  const targetStation = playingRadio.originalRadio || playingRadio;
  const targetId = playingRadio.id;
  reconnectTimer = setTimeout(() => {
    if (userPausedIntent || isPlaying || !playingRadio || playingRadio.id !== targetId) return;
    console.log(`Smart Auto-Reconnect attempt ${reconnectAttempts}/${maxAttempts} for ${targetStation.name}`);
    play(targetStation, 0);
  }, delayMs);
  return true;
}

function handleError(e) {
  console.log("Play error:", e);
  if (userPausedIntent) return;
  tryNextStream(); // Attempt fallback first
}

function setStationStatus(id, status) {
  if (!id) return;
  stationStatus[id] = status;
  localStorage.setItem('stationStatus', JSON.stringify(stationStatus));
  // Re-render to reflect status change if visible
  renderPage();
}

let dialogResolve = null;
function showConfirm(title, message) {
  return new Promise((resolve) => {
    document.getElementById("dialogTitle").innerText = title;
    document.getElementById("dialogMsg").innerText = message;
    document.getElementById("dialogBackdrop").classList.add("active");
    dialogResolve = resolve;
  });
}

function closeDialog(result) {
  document.getElementById("dialogBackdrop").classList.remove("active");
  if (dialogResolve) dialogResolve(result);
  dialogResolve = null;
}

let toastTimeout = null;
function showToast(message, duration = 3000) {
  const toast = document.getElementById("toast");
  const msg = document.getElementById("toastMsg");
  
  msg.innerText = message;
  toast.classList.add("show");
  
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, duration);
}

async function resetStationStatus() {
    const confirmed = await showConfirm(
        "Reset Cache", 
        "Clear station status cache? Favorites are kept."
    );
    
    if (confirmed) {
        stationStatus = {}; 
        localStorage.removeItem('stationStatus'); 
        renderPage(); 
        showToast("Cache cleared");
    }
}




function tryNextStream() {
  if (!playingRadio || !playingRadio.streams || playingRadio.currentStreamIndex >= playingRadio.streams.length - 1) {
    isPlaying = false;
    updatePlayerUI();

    // Try Smart Auto-Reconnect on the same station before giving up
    if (scheduleSmartReconnect()) {
      return;
    }

    console.log("All streams & reconnect attempts failed, skipping station...");
    document.getElementById("nowSubtitle").innerText = "Stream unavailable";
    
    clearTimeout(errorTimeout);
    errorTimeout = setTimeout(() => {
      if (!isPlaying && !userPausedIntent) {
        reconnectAttempts = 0;
        next();
      }
    }, 15000);
    return;

  }

  playingRadio.currentStreamIndex++;
  const nextUrl = playingRadio.streams[playingRadio.currentStreamIndex].url;
  console.log(`Trying backup stream #${playingRadio.currentStreamIndex}: ${nextUrl}`);
  document.getElementById("nowSubtitle").innerText = "Switching stream...";
  
  // Support HLS in fallback
  if (hls) { hls.destroy(); hls = null; }
  
  if (nextUrl.includes('.m3u8') && Hls.isSupported()) {
    hls = new Hls();
    hls.loadSource(nextUrl);
    hls.attachMedia(audio);
    hls.on(Hls.Events.MANIFEST_PARSED, () => audio.play().catch(err => tryNextStream()));
  } else {
    // Shoutcast/Klikhost Fix for Fallback
    let finalUrl = nextUrl;
    if (!finalUrl.includes('.m3u8') && !finalUrl.includes('?')) {
      if (finalUrl.includes('klikhost') || (finalUrl.includes(':') && finalUrl.split(':').length > 2)) {
        finalUrl += finalUrl.endsWith(';') ? '?.mp3' : '/;?.mp3';
      }
    }

    audio.crossOrigin = "anonymous";
    audio.src = finalUrl;
    
    audio.play().catch(err => {
      console.error("Backup failed with trick, trying original fallback...", err);
      if (audio.src !== nextUrl) {
        audio.src = nextUrl;
        audio.play().catch(e => tryNextStream());
      } else {
        tryNextStream();
      }
    });
  }


  // Reset connection timeout for the next attempt (60s)
  clearTimeout(connectionTimeout);
  connectionTimeout = setTimeout(() => {
    if (playingRadio && !audio.playing && isPlaying) {
      handleError(new Error("Connection timeout"));
    }
  }, 60000);


}

function toggle(e) {
  // Initialize Web Audio Graph for Normalizer
  initAudioGraph();
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  if (e) e.stopPropagation();
  if (!playingRadio) {
    if (currentRadios.length > 0) play(0)
    return
  }
  
  // Handle restored state (audio.src is empty)
  if (!audio.src && playingRadio) {
    play(playingRadio.originalRadio || playingRadio, playingRadio.currentStreamIndex || 0);
    return;
  }

  if (audio.paused) {
    userPausedIntent = false;
    cancelSmartReconnect();
    fadeAudioIn(0.24);
    audio.play().catch(e => handleError(e))
    isPlaying = true
  } else {
    userPausedIntent = true;
    cancelSmartReconnect();
    clearTimeout(errorTimeout);
    clearTimeout(stallTimer);
    isPlaying = false;
    updatePlayerUI();
    fadeAudioOut(0.18).then(() => {
      if (!isPlaying) audio.pause();
    });
    return;
  }
  updatePlayerUI()
}

async function next(e) {
  if (e) e.stopPropagation();
  if (!playingRadio || !Array.isArray(currentRadios) || currentRadios.length === 0) return;

  let currentIdx = currentRadios.findIndex(r => r && r.id === playingRadio.id);
  if (currentIdx === -1) currentIdx = typeof playingRadio.indexOnPage === 'number' ? playingRadio.indexOnPage : -1;

  const nextIdx = currentIdx + 1;
  if (nextIdx < currentRadios.length) {
    play(nextIdx);
  } else if (!isLocalListView() && hasMoreStations) {
    await loadMoreStations();
    if (nextIdx < currentRadios.length) {
      play(nextIdx);
    }
  }
}

async function prev(e) {
  if (e) e.stopPropagation();
  if (!playingRadio || !Array.isArray(currentRadios) || currentRadios.length === 0) return;

  let currentIdx = currentRadios.findIndex(r => r && r.id === playingRadio.id);
  if (currentIdx === -1) currentIdx = typeof playingRadio.indexOnPage === 'number' ? playingRadio.indexOnPage : 0;

  if (currentIdx > 0) {
    play(currentIdx - 1);
  }
}

let smtcUpdateTimeout = null;
function updateSMTC(title, artist, logo) {
  clearTimeout(smtcUpdateTimeout);
  smtcUpdateTimeout = setTimeout(async () => {
    if ("mediaSession" in navigator) {
      const artSrc = await getAsDataURL(logo);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title,
        artist: artist,
        album: "Arch Radio",
        artwork: [
          { src: artSrc, sizes: '128x128', type: 'image/png' },
          { src: artSrc, sizes: '512x512', type: 'image/png' }
        ]
      });
    }
    if (window.__TAURI__) {
      window.__TAURI__.core.invoke('update_smtc_metadata', {
        title: title,
        artist: artist,
        imageUrl: logo || null
      }).catch(console.error);
    }
  }, 500); // 500ms debounce
}

function updatePlayerUI() {

  if (playingRadio) {
    document.getElementById("nowTitle").innerText = playingRadio.name
    updateAccentColor(playingRadio.logo);

    // Update bitrate and codec
    const bBadge = document.getElementById("badgeBitrate");
    const cBadge = document.getElementById("badgeCodec");
    const infoContainer = document.getElementById("streamInfo");
    
    // Always show in expanded mode, use '--' as fallback
    bBadge.innerText = playingRadio.bitrate ? `${playingRadio.bitrate} kbps` : "-- kbps";
    cBadge.innerText = playingRadio.codec || "--";
    bBadge.style.display = "inline-block";
    cBadge.style.display = "inline-block";
    infoContainer.style.display = "flex";
    
    const imgSrc = playingRadio.logo || fallbackImage;
    document.getElementById("nowImg").innerHTML = `<img src="${imgSrc}" onerror="this.src='${fallbackImage}'">`;
    
    // Update expanded player background (preserve user's custom player picture when active)
    const customBg = localStorage.getItem('customPlayerCover');
    document.getElementById("expandedBg").style.backgroundImage = `url(${customBg || imgSrc})`;
    
    const subtitleEl = document.getElementById("nowSubtitle");
    if (subtitleEl) {
      const activeMetaKey = (isPlaying && lastRenderedMetaKey && lastRenderedMetaKey.startsWith(`${playingRadio.id}::`))
        ? lastRenderedMetaKey
        : '';
      const keepActiveMarquee = !!(activeMetaKey && subtitleEl.dataset.metaKey === activeMetaKey && subtitleEl.querySelector('.marquee-content, .marquee-static'));
      if (!keepActiveMarquee &&
          subtitleEl.innerText !== "Connecting..." &&
          !subtitleEl.innerText.startsWith("Stream")) {
        const statusText = isPlaying ? "Live" : "Paused";
        subtitleEl.classList.remove("has-marquee");
        delete subtitleEl.dataset.metaKey;
        subtitleEl.innerHTML = `<span>${statusText}</span>`;
        if (isPlaying) {
          updateTrayMarquee(playingRadio.name, "Live");
        }
      }
    }
    
    // Update favorite & record buttons in player
    const recBtn = document.getElementById("recBtn");
    if (recBtn) {
      recBtn.style.display = "flex";
      recBtn.classList.toggle("recording", isRecording);
      recBtn.title = isRecording ? "Stop Recording" : "Record";
    }

    const favBtn = document.getElementById("nowFavBtn");
    favBtn.style.display = "flex";
    if (isFavorite(playingRadio.id)) {
      favBtn.classList.add('favorited');
      favBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
    } else {
      favBtn.classList.remove('favorited');
      favBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
    }
    // Update Media Session (Windows/OS Media Controls) handled via updateMediaSession()

    document.title = `Arch Radio - ${playingRadio.name}`;
  }
  
  document.getElementById("playBtn").innerHTML = isPlaying ? pauseIcon : playIcon
  
  if (isPlaying) {
    document.body.classList.add('is-playing');
  } else {
    document.body.classList.remove('is-playing');
  }

  const bars = document.querySelectorAll('.bar');
  bars.forEach(bar => {
    bar.style.animationPlayState = isPlaying ? 'running' : 'paused';
  });

  // Sync Tray Playback Status, Dynamic Island & Top Bar
  if (window.__TAURI__) {
    window.__TAURI__.core.invoke('update_tray_playback', { playing: isPlaying }).catch(() => {});
  }
  syncDynamicIslandUI();
  if (typeof syncTopBarUI === 'function') syncTopBarUI();
  syncDiscordPresence(false);

  // Poll metadata with a slight delay if it's the first time
  clearTimeout(metadataTimeout);
    metadataTimeout = setTimeout(pollMetadata, isPlaying ? 5000 : 15000);
}


let metadataTimeout = null;

function renderSubtitleTrackText(cleanMeta, forceRecheck = false) {
  const subtitleEl = document.getElementById("nowSubtitle");
  if (!subtitleEl || !playingRadio || !cleanMeta) return;
  const metaKey = `${playingRadio.id}::${cleanMeta}`;
  const safeMeta = escapeTrackHtml(cleanMeta);

  // Measure single-line natural width at current container size
  const boxW = subtitleEl.clientWidth || 0;
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;pointer-events:none;";
  probe.textContent = cleanMeta;
  subtitleEl.appendChild(probe);
  const textW = probe.offsetWidth;
  probe.remove();

  const needsScroll = boxW > 0 && textW > boxW + 2;
  const hasMarqueeNow = !!subtitleEl.querySelector(".marquee-content");
  const hasStaticNow = !!subtitleEl.querySelector(".marquee-static");

  // Skip DOM replacement if same track AND same scroll/static mode (zero animation reset!)
  if (subtitleEl.dataset.metaKey === metaKey &&
      ((needsScroll && hasMarqueeNow) || (!needsScroll && hasStaticNow))) {
    if (!forceRecheck) return;
    return;
  }

  subtitleEl.dataset.metaKey = metaKey;
  lastRenderedMetaKey = metaKey;
  lastRenderedMetaText = cleanMeta;

  if (needsScroll) {
    const itemW = textW + 44;
    const durSec = Math.max(7, Math.min(32, Math.round((itemW / 34) * 10) / 10));
    subtitleEl.classList.add("has-marquee");
    subtitleEl.innerHTML = `<span class="marquee-content" style="animation-duration:${durSec}s"><span class="marquee-item">${safeMeta}</span><span class="marquee-item" aria-hidden="true">${safeMeta}</span></span>`;
  } else {
    subtitleEl.classList.remove("has-marquee");
    subtitleEl.innerHTML = `<span class="marquee-static">${safeMeta}</span>`;
  }
}

function refreshSubtitleMarquee() {
  if (!playingRadio || !isPlaying || !lastRenderedMetaText) return;
  if (!lastRenderedMetaKey.startsWith(`${playingRadio.id}::`)) return;
  renderSubtitleTrackText(lastRenderedMetaText, true);
}

let _marqueeResizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(_marqueeResizeTimer);
  _marqueeResizeTimer = setTimeout(refreshSubtitleMarquee, 180);
});

async function pollMetadata() {

  if (!playingRadio || !isPlaying) return;
  
  try {
    const meta = await window.__TAURI__.core.invoke('fetch_metadata', { url: playingRadio.stream });
    if (meta && isPlaying) {
      const cleanMeta = String(meta).trim();
      const metaKey = `${playingRadio.id}::${cleanMeta}`;
      const isNewTrack = lastRenderedMetaKey !== metaKey;

      renderSubtitleTrackText(cleanMeta, false);

      if (isNewTrack) {
        updateTrayMarquee(playingRadio.name, cleanMeta);
        syncDynamicIslandUI(cleanMeta);
        if (typeof syncTopBarUI === 'function') syncTopBarUI(cleanMeta);

        // Sync with Rust SMTC (Debounced)
        updateSMTC(cleanMeta, playingRadio.name, playingRadio.logo);
        recordTrackHistory(cleanMeta, playingRadio);
        maybeNotifyTrackChange(playingRadio, cleanMeta);
        syncDiscordPresence(false, cleanMeta);
      }
    }
  } catch (e) {
    // Silently fail if no metadata
  }
  
  clearTimeout(metadataTimeout);
  metadataTimeout = setTimeout(pollMetadata, 20000); // Poll every 20s
}


// Audio events
audio.addEventListener('waiting', () => {
  document.getElementById("nowSubtitle").innerText = "Buffering...";
});

let stallTimer = null;
audio.addEventListener('stalled', () => {
  document.getElementById("nowSubtitle").innerText = "Stalled... retrying";
  
  // Clear any previous stall timer
  clearTimeout(stallTimer);
  
  // Give it 10 seconds (up from 4), then try to reload the current stream
  stallTimer = setTimeout(() => {
    if (!isPlaying || !playingRadio) return;
    
    const currentSrc = audio.src;
    console.warn("Stream stalled, reloading:", currentSrc);
    
    // Reload the current stream URL
    audio.src = "";
    audio.load();
    audio.src = currentSrc;
    audio.play().catch(err => {
      console.error("Reload after stall failed:", err);
      // Wait another bit before fully failing
      setTimeout(() => {
        if (!isPlaying) handleError(err);
      }, 5000);
    });
  }, 10000);

});

audio.addEventListener('playing', () => {
  isPlaying = true;
  reconnectAttempts = 0;
  cancelSmartReconnect();
  fadeAudioIn(0.28);
  clearTimeout(connectionTimeout);
  clearTimeout(stallTimer);
  clearTimeout(errorTimeout); // Cancel any pending skips
  
  const subtitle = document.getElementById("nowSubtitle");

  if (
    subtitle.innerText === "Connecting..." ||
    subtitle.innerText === "Buffering..." ||
    subtitle.innerText.startsWith("Reconnecting") ||
    subtitle.innerText.startsWith("Back online")
  ) {
    subtitle.innerText = "Now playing";
  }
  
  if (playingRadio) {
    setStationStatus(playingRadio.id, 1);
    // Initial SMTC update for the station
    updateSMTC(playingRadio.name, "Now playing", playingRadio.logo);
  }

  updatePlayerUI();

  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
  if (window.__TAURI__) window.__TAURI__.core.invoke('update_smtc_status', { playing: true });
});



audio.addEventListener('error', () => {
  if (userPausedIntent || !audio.src) return;
  console.error("Audio stream error");
  setStationStatus(playingRadio ? playingRadio.id : null, 0);
  handleError(new Error("Audio stream failed"));
});

window.addEventListener('online', () => {
  if (appSettings.autoReconnect !== false && !userPausedIntent && playingRadio && !isPlaying) {
    reconnectAttempts = 0;
    const sub = document.getElementById("nowSubtitle");
    if (sub) sub.innerText = "Back online — reconnecting...";
    cancelSmartReconnect();
    const targetStation = playingRadio.originalRadio || playingRadio;
    reconnectTimer = setTimeout(() => {
      if (!userPausedIntent && !isPlaying && playingRadio) {
        play(targetStation, 0);
      }
    }, 1000);
  }
});

audio.onpause = () => { 
  isPlaying = false; 
  updatePlayerUI(); 
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
  if (window.__TAURI__) window.__TAURI__.core.invoke('update_smtc_status', { playing: false });
}
audio.onended = () => { next(); }


// Initialize settings and window state on load
setTimeout(() => {
  applySettingsState();
}, 150);



// Restore last played AFTER all top-level declarations (isRecording, lastIslandMeta, etc.) have initialized
setTimeout(() => {
  restoreLastPlayed();
  startVisualizer();
}, 60);

// Detect distribution channel (Website vs Microsoft Store) & Discord RPC capability
initUpdateChannel();
if (window.__TAURI__ && window.__TAURI__.core) {
  window.__TAURI__.core.invoke('has_builtin_discord_client_id')
    .then((hasId) => {
      window.__hasBuiltinDiscordClientId = !!hasId;
      syncDiscordRpcUI();
    })
    .catch(() => {});
}

// Init Updater - check silently on startup (skipped automatically on Store builds)
setTimeout(async () => {
  updateAppVersion();
  await initUpdateChannel();
  checkUpdatesSilently();
}, 5000);

// Emergency reset on load
document.getElementById("settingsOverlay").classList.remove("active");
const _initAbout = document.getElementById("aboutOverlay");
if (_initAbout) _initAbout.classList.remove("active");
document.getElementById("mainPlayer").classList.remove("expanded");

updateFavoritesCountBadge();
initGeolocation();

// Unified Player Mode Switcher ('normal' | 'topbar' | 'island' | 'compact')
function getCurrentPlayerMode() {
  if (appSettings.topbar || document.body.classList.contains('topbar-mode')) return 'topbar';
  if (appSettings.island || document.body.classList.contains('island-mode')) return 'island';
  if (isCompact || document.body.classList.contains('compact-mode')) return 'compact';
  return 'normal';
}

async function setPlayerMode(mode) {
  const target = ['normal', 'topbar', 'island', 'compact'].includes(mode) ? mode : 'normal';
  const current = getCurrentPlayerMode();
  if (target === current) return;

  if (target !== 'normal') {
    const s = document.getElementById('settingsOverlay');
    if (s) s.classList.remove('active');
    const a = document.getElementById('aboutOverlay');
    if (a) a.classList.remove('active');
  }
  if (target !== 'topbar' && typeof setTopBarPickerOpen === 'function') {
    setTopBarPickerOpen(false);
  }

  if (target === 'compact') {
    await toggleCompactMode(true);
    return;
  }

  // Exit compact cleanly if active before switching to normal / topbar / island
  if (isCompact || document.body.classList.contains('compact-mode')) {
    isCompact = false;
    document.body.classList.remove('compact-mode');
  }

  if (target === 'topbar') {
    if (typeof toggleTopBarMode === 'function') toggleTopBarMode(true);
  } else if (target === 'island') {
    toggleIslandMode(true);
  } else {
    appSettings.topbar = false;
    appSettings.island = false;
    isIslandOpen = false;
    localStorage.setItem('radioSettings', JSON.stringify(appSettings));
    document.body.classList.remove('topbar-mode', 'island-mode', 'island-open', 'island-peeking', 'compact-mode');
    applySettingsState();
  }
}

let isAppMenuOpen = false;

function closeAppMenuPopover() {
  const menu = document.getElementById('appMenuPopover');
  if (menu) menu.classList.remove('open');
}

function syncAppMenuPopover() {
  const mode = getCurrentPlayerMode();
  ['normal', 'topbar', 'island', 'compact'].forEach((m) => {
    const pill = document.getElementById('appMenuMode_' + m);
    if (pill) pill.classList.toggle('active', m === mode);
  });

  const playBtn = document.getElementById('appMenuPlayBtn');
  if (playBtn) {
    playBtn.innerHTML = isPlaying
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>';
  }

  if (typeof applyProfileNameUI === 'function') applyProfileNameUI();

  const updateTag = document.getElementById('appMenuUpdateTag');
  if (updateTag) {
    if (hasAvailableUpdate) {
      updateTag.innerText = availableUpdateVersion ? `★ v${availableUpdateVersion}` : '★ Update';
      updateTag.style.display = 'inline-flex';
    } else {
      updateTag.style.display = 'none';
    }
  }
}

async function appMenuAction(action) {
  closeAppMenuPopover();
  if (action === 'play_pause') {
    toggle();
  } else if (action === 'prev') {
    prev();
  } else if (action === 'next') {
    next();
  } else if (action.startsWith('mode:')) {
    await setPlayerMode(action.slice(5));
  } else if (action === 'activity') {
    if (getCurrentPlayerMode() !== 'normal') {
      await setPlayerMode('normal');
    }
    toggleActivity(true);
  } else if (action === 'settings') {
    if (getCurrentPlayerMode() !== 'normal') {
      await setPlayerMode('normal');
    }
    const overlay = document.getElementById('settingsOverlay');
    if (overlay && !overlay.classList.contains('active')) toggleSettings();
  } else if (action === 'about') {
    if (getCurrentPlayerMode() !== 'normal') {
      await setPlayerMode('normal');
    }
    toggleAbout(true);
  } else if (action === 'hide') {
    if (window.__TAURI__ && window.__TAURI__.window) {
      await window.__TAURI__.window.getCurrentWindow().hide();
    }
  } else if (action === 'quit') {
    if (window.__TAURI__ && window.__TAURI__.core) {
      await window.__TAURI__.core.invoke('quit_app');
    }
  }
}

async function openAppMenu(e) {
  if (e) e.stopPropagation();

  const currentMode = getCurrentPlayerMode();

  // In Normal mode (340x580), show themed Liquid Glass popover matching Dark / Light / OLED
  if (currentMode === 'normal') {
    const menu = document.getElementById('appMenuPopover');
    if (!menu) return;
    const willOpen = !menu.classList.contains('open');
    if (willOpen) {
      syncAppMenuPopover();
      menu.classList.add('open');
    } else {
      menu.classList.remove('open');
    }
    return;
  }

  // In Top Bar & Dynamic Island, open the EXACT SAME themed Liquid Glass menu via the pre-warmed picker window
  if (!window.__TAURI__ || !window.__TAURI__.core) return;
  if (currentMode === 'topbar' || currentMode === 'island') {
    if (currentMode === 'island') {
      window.isIslandPopupOpen = true;
      if (islandHoverTimeout) {
        clearTimeout(islandHoverTimeout);
        islandHoverTimeout = null;
      }
      setIslandExpandedState(true);
    }
    try {
      const opened = await window.__TAURI__.core.invoke('toggle_topbar_menu', {
        open: null,
        currentMode,
        isPlaying: !!isPlaying,
        hasUpdate: !!hasAvailableUpdate,
        updateVersion: availableUpdateVersion
      });
      if (currentMode === 'island' && !opened) {
        window.isIslandPopupOpen = false;
      }
    } catch (err) {
      window.isIslandPopupOpen = false;
      console.error('Failed to open themed menu:', err);
    }
    return;
  }

  isAppMenuOpen = true;
  try {
    await window.__TAURI__.core.invoke('show_context_menu', {
      currentMode,
      isPlaying: !!isPlaying,
      hasUpdate: !!hasAvailableUpdate,
      updateVersion: availableUpdateVersion
    });
  } catch (err) {
    console.error(err);
  } finally {
    setTimeout(() => { isAppMenuOpen = false; }, 120);
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAppMenuPopover();
});

// Disable Right-Click Context Menu
document.addEventListener('contextmenu', e => e.preventDefault());

// Disable DevTools and reload shortcuts (preserve Ctrl+Alt+R global hotkey)
document.addEventListener('keydown', e => {
  const k = (e.key || '').toLowerCase();
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) e.preventDefault();
  if (e.key === 'F12' || e.key === 'F5') e.preventDefault();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'u' || k === 'r')) e.preventDefault();
});

// Handle Tray & Context Menu Events
if (window.__TAURI__ && window.__TAURI__.event) {
  window.__TAURI__.event.listen('tray-play-pause', () => toggle());
  window.__TAURI__.event.listen('tray-next', () => next());
  window.__TAURI__.event.listen('tray-prev', () => prev());
  window.__TAURI__.event.listen('tray-preset', (event) => {
    if (event && event.payload) playQuickPreset(event.payload);
  });
  window.__TAURI__.event.listen('audio-duck-state', (event) => {
    handleAudioDuckState(!!(event && event.payload));
  });
  window.__TAURI__.event.listen('ctx-set-mode', (event) => {
    setPlayerMode(event.payload);
  });
  window.__TAURI__.event.listen('picker-menu-action', (event) => {
    appMenuAction(event.payload);
  });
  window.__TAURI__.event.listen('picker-viz-action', async (event) => {
    const p = event.payload || {};
    if (p.action === 'select' && p.value && typeof setVisualizerMode === 'function') {
      setVisualizerMode(p.value);
    } else if (p.action === 'open_folder' && typeof openPresetsFolder === 'function') {
      openPresetsFolder();
    } else if (p.action === 'reload' && typeof loadCustomMilkPresets === 'function') {
      await loadCustomMilkPresets(true);
      if (typeof refreshFloatingVizMenu === 'function') refreshFloatingVizMenu();
    }
  });
  window.__TAURI__.event.listen('ctx-open-settings', async () => {
    if (getCurrentPlayerMode() !== 'normal') {
      await setPlayerMode('normal');
    }
    const overlay = document.getElementById('settingsOverlay');
    if (overlay && !overlay.classList.contains('active')) {
      toggleSettings();
    }
  });
  window.__TAURI__.event.listen('ctx-open-about', async () => {
    if (getCurrentPlayerMode() !== 'normal') {
      await setPlayerMode('normal');
    }
    toggleAbout(true);
  });
  window.__TAURI__.event.listen('tray-toggle-compact', () => {
    const isNowCompact = document.body.classList.contains('compact-mode');
    setPlayerMode(isNowCompact ? 'normal' : 'compact');
  });
  window.__TAURI__.event.listen('tray-toggle-island', () => {
    setPlayerMode(appSettings.island ? 'normal' : 'island');
  });
  window.__TAURI__.event.listen('tray-toggle-topbar', () => {
    setPlayerMode(appSettings.topbar ? 'normal' : 'topbar');
  });

  window.__TAURI__.event.listen('picker-play-station', (event) => {
    if (event.payload) play(event.payload);
  });
  window.__TAURI__.event.listen('picker-toggle-favorite', (event) => {
    if (event.payload) toggleFavorite(null, event.payload);
  });
  window.__TAURI__.event.listen('picker-closed', () => {
    if (typeof isTopBarPickerOpen !== 'undefined') isTopBarPickerOpen = false;
    document.body.classList.remove('topbar-picker-open');

    if (window.isIslandPopupOpen) {
      window.isIslandPopupOpen = false;
      if (appSettings.island && !appSettings.islandPinned) {
        if (islandHoverTimeout) clearTimeout(islandHoverTimeout);
        islandHoverTimeout = setTimeout(() => {
          if (!isPointerInsideIsland && !window.isIslandPopupOpen && !isAppMenuOpen && !appSettings.islandPinned) {
            setIslandExpandedState(false);
          }
        }, 420);
      }
    }
  });

  // SMTC Events
  window.__TAURI__.event.listen('smtc-play', () => toggle());
  window.__TAURI__.event.listen('smtc-pause', () => toggle());
  window.__TAURI__.event.listen('smtc-next', () => next());
  window.__TAURI__.event.listen('smtc-prev', () => prev());

  // Recorder stream ended unexpectedly
  window.__TAURI__.event.listen('recording-ended', () => {
    if (isRecording && recordingMode === 'rust') {
      resetRecordingUI();
      showToast("Recording saved");
    }
  });
}

// ==========================================
// RADIO STREAM RECORDER (Direct HTTP + HLS)
// ==========================================
let isRecording = false;
let recordingMode = null; // 'rust' | 'hls'
let recordingStartTime = null;
let recordingTimerInterval = null;
let hlsMediaRecorder = null;
let hlsRecordedChunks = [];
let hlsStreamDest = null;

function getLocalTimestampForFile() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function updateRecordingTimerUI() {
  const el = document.getElementById("recTimerDisplay");
  if (!el) return;
  if (!isRecording || !recordingStartTime) {
    el.style.display = "none";
    el.innerText = "";
    return;
  }
  const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;
  const pad = (n) => String(n).padStart(2, '0');
  el.innerText = hrs > 0 ? `● REC ${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `● REC ${pad(mins)}:${pad(secs)}`;
  el.style.display = "block";
  const islandRec = document.getElementById("islandExpRec");
  if (islandRec) {
    islandRec.innerText = el.innerText;
    islandRec.style.display = "block";
  }
  const topbarRec = document.getElementById("topbarRecTimer");
  if (topbarRec) {
    topbarRec.innerText = el.innerText.replace('● REC ', '');
    topbarRec.style.display = "inline";
  }
}

function resetRecordingUI() {
  isRecording = false;
  recordingMode = null;
  recordingStartTime = null;
  clearInterval(recordingTimerInterval);
  recordingTimerInterval = null;
  updateRecordingTimerUI();
  const islandRec = document.getElementById("islandExpRec");
  if (islandRec) {
    islandRec.style.display = "none";
    islandRec.innerText = "";
  }
  const topbarRec = document.getElementById("topbarRecTimer");
  if (topbarRec) {
    topbarRec.style.display = "none";
    topbarRec.innerText = "";
  }
  const recBtn = document.getElementById("recBtn");
  if (recBtn) {
    recBtn.classList.remove("recording");
    recBtn.title = "Record";
  }
  const islandRecBtn = document.getElementById("islandRecBtn");
  if (islandRecBtn) {
    islandRecBtn.classList.remove("recording");
    islandRecBtn.title = "Record";
  }
  const topbarRecBtn = document.getElementById("topbarRecBtn");
  if (topbarRecBtn) {
    topbarRecBtn.classList.remove("recording");
    topbarRecBtn.title = "Record";
  }
  document.body.classList.remove("is-recording");
}

async function toggleRecording(e) {
  if (e) e.stopPropagation();
  if (isRecording) {
    await stopRecording(false);
  } else {
    await startRecording();
  }
}

async function startRecording() {
  if (!playingRadio || !playingRadio.stream) {
    showToast("Play a station first");
    return;
  }

  const ts = getLocalTimestampForFile();
  const isHls = playingRadio.stream.includes('.m3u8');

  if (!isHls && window.__TAURI__) {
    try {
      await window.__TAURI__.core.invoke('start_recording', {
        url: playingRadio.stream,
        stationName: playingRadio.name || 'Arch Radio',
        timestamp: ts
      });
      isRecording = true;
      recordingMode = 'rust';
      recordingStartTime = Date.now();
      updateRecordingTimerUI();
      recordingTimerInterval = setInterval(updateRecordingTimerUI, 1000);
      updatePlayerUI();
      showToast("Recording started");
      return;
    } catch (err) {
      console.error("Direct stream recording failed:", err);
      showToast(`Record failed: ${formatErrorMessage(err)}`);
      return;
    }
  }

  // HLS (.m3u8) fallback using Web Audio MediaRecorder
  try {
    initAudioGraph();
    if (!audioCtx || !source || typeof MediaRecorder === 'undefined') {
      showToast("Recording unavailable");
      return;
    }
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    hlsStreamDest = audioCtx.createMediaStreamDestination();
    source.connect(hlsStreamDest);

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');

    hlsRecordedChunks = [];
    hlsMediaRecorder = mimeType
      ? new MediaRecorder(hlsStreamDest.stream, { mimeType })
      : new MediaRecorder(hlsStreamDest.stream);

    hlsMediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) hlsRecordedChunks.push(ev.data);
    };

    hlsMediaRecorder.start(1000);
    isRecording = true;
    recordingMode = 'hls';
    recordingStartTime = Date.now();
    updateRecordingTimerUI();
    recordingTimerInterval = setInterval(updateRecordingTimerUI, 1000);
    updatePlayerUI();
    showToast("Recording started");
  } catch (err) {
    console.error("HLS recording failed:", err);
    showToast(`Record failed: ${formatErrorMessage(err)}`);
  }
}

async function stopRecording(silent = false) {
  if (!isRecording) return;

  const mode = recordingMode;
  const stationName = (playingRadio && playingRadio.name) ? playingRadio.name : 'Arch Radio';
  const ts = getLocalTimestampForFile();

  if (mode === 'rust' && window.__TAURI__) {
    try {
      const savedPath = await window.__TAURI__.core.invoke('stop_recording');
      resetRecordingUI();
      if (!silent) {
        const fileName = savedPath ? savedPath.split(/[/\\]/).pop() : '';
        showToast(fileName ? `Saved: ${fileName}` : "Recording saved to Music/Arch Radio");
      }
    } catch (err) {
      resetRecordingUI();
      if (!silent) showToast(`Stop failed: ${formatErrorMessage(err)}`);
    }
    return;
  }

  if (mode === 'hls' && hlsMediaRecorder) {
    const recorder = hlsMediaRecorder;
    hlsMediaRecorder = null;
    try {
      await new Promise((resolve) => {
        recorder.onstop = resolve;
        if (recorder.state !== 'inactive') recorder.stop();
        else resolve();
      });
      if (source && hlsStreamDest) {
        try { source.disconnect(hlsStreamDest); } catch {}
      }
      hlsStreamDest = null;

      const blob = new Blob(hlsRecordedChunks, { type: 'audio/webm' });
      hlsRecordedChunks = [];
      const buf = await blob.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buf));

      resetRecordingUI();

      if (bytes.length > 0 && window.__TAURI__) {
        const savedPath = await window.__TAURI__.core.invoke('save_recording_bytes', {
          bytes,
          stationName,
          timestamp: ts,
          ext: 'webm'
        });
        if (!silent) {
          const fileName = savedPath ? savedPath.split(/[/\\]/).pop() : '';
          showToast(fileName ? `Saved: ${fileName}` : "Recording saved to Music/Arch Radio");
        }
      }
    } catch (err) {
      resetRecordingUI();
      if (!silent) showToast(`Save failed: ${formatErrorMessage(err)}`);
    }
    return;
  }

  resetRecordingUI();
}

async function openRecordingsFolder() {
  if (!window.__TAURI__) return;
  try {
    await window.__TAURI__.core.invoke('open_recordings_folder');
  } catch (err) {
    showToast(`Failed to open folder: ${formatErrorMessage(err)}`);
  }
}

// ==========================================
// BACKUP / RESTORE FAVORITES (EXPORT/IMPORT)
// ==========================================
async function exportFavorites() {
  if (!Array.isArray(favorites) || favorites.length === 0) {
    showToast("No favorites to export");
    return;
  }
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const filename = `archradio-favorites-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const payload = JSON.stringify({
    app: "Arch Radio",
    version: 1,
    exportedAt: d.toISOString(),
    favorites
  }, null, 2);

  if (window.__TAURI__) {
    try {
      await window.__TAURI__.core.invoke('export_favorites_file', {
        content: payload,
        filename
      });
      showToast(`Exported ${favorites.length} favorites`);
      return;
    } catch (err) {
      console.error("Native export failed, falling back to browser download:", err);
    }
  }

  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${favorites.length} favorites`);
}

function triggerImportFavorites() {
  const input = document.getElementById("importFavoritesInput");
  if (input) {
    input.value = "";
    input.click();
  }
}

function handleImportFavoritesFile(event) {
  const file = event.target && event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.favorites) ? parsed.favorites : null);

      if (!list) {
        showToast("Invalid backup file format");
        return;
      }

      const existingIds = new Set(favorites.map(f => f && f.id).filter(Boolean));
      let addedCount = 0;

      list.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const hasStream = Boolean(item.stream || (Array.isArray(item.streams) && item.streams.length > 0));
        if (!item.id || !item.name || !hasStream) return;
        if (!existingIds.has(item.id)) {
          favorites.push(item);
          existingIds.add(item.id);
          addedCount++;
        }
      });

      if (addedCount > 0) {
        localStorage.setItem('radioFavorites', JSON.stringify(favorites));
        updateFavoritesCountBadge();
        if (showFavoritesOnly) {
          load(1, false);
        } else {
          renderPage();
        }
        updatePlayerUI();
        showToast(`Imported ${addedCount} favorites`);
      } else {
        showToast("No new favorites");
      }
    } catch (err) {
      console.error("Import favorites failed:", err);
      showToast("Invalid JSON file");
    }
  };
  reader.readAsText(file);
}

// ==========================================
// DYNAMIC ISLAND MODE & INTERACTIONS
// ==========================================
let lastIslandMeta = "";
let islandHoverTimeout = null;
let islandPeekTimeout = null;
let isIslandOpen = false;
let isIslandPeeking = false;
let isPointerInsideIsland = false;
window.isIslandPopupOpen = false;
let lastPeekStationId = null;

function syncDynamicIslandUI(liveMeta = null) {
  if (typeof liveMeta === 'string') {
    lastIslandMeta = liveMeta;
  }

  const pillTitle = document.getElementById("islandPillTitle");
  const pillSub = document.getElementById("islandPillSub");
  const expTitle = document.getElementById("islandExpTitle");
  const expSub = document.getElementById("islandExpSub");
  const coverMini = document.getElementById("islandCoverMini");
  const coverLg = document.getElementById("islandCoverLg");
  const islandPlayBtn = document.getElementById("islandPlayBtn");
  const islandFavBtn = document.getElementById("islandFavBtn");
  const islandRecBtn = document.getElementById("islandRecBtn");
  const islandVol = document.getElementById("islandVolSlider");

  if (playingRadio) {
    const imgSrc = playingRadio.logo || fallbackImage;
    const imgHtml = `<img src="${imgSrc}" onerror="this.src='${fallbackImage}'" alt="Logo">`;
    if (coverMini) coverMini.innerHTML = imgHtml;
    if (coverLg) coverLg.innerHTML = imgHtml;

    if (pillTitle) pillTitle.innerText = playingRadio.name;
    if (expTitle) expTitle.innerText = playingRadio.name;

    if (playingRadio.id !== lastPeekStationId) {
      lastPeekStationId = playingRadio.id;
      triggerIslandPeek();
    }

    const subText = (isPlaying && lastIslandMeta)
      ? lastIslandMeta
      : (isPlaying ? "Live" : "Paused");
    if (pillSub) pillSub.innerText = subText;
    if (expSub) expSub.innerText = subText;

    if (islandFavBtn) {
      const fav = isFavorite(playingRadio.id);
      islandFavBtn.classList.toggle("favorited", fav);
      islandFavBtn.innerHTML = fav
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
    }
  } else {
    if (pillTitle) pillTitle.innerText = "Arch Radio";
    if (pillSub) pillSub.innerText = "Select a station";
    if (expTitle) expTitle.innerText = "Not playing";
    if (expSub) expSub.innerText = "Select a station";
  }

  if (islandPlayBtn) {
    islandPlayBtn.innerHTML = isPlaying
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>';
  }

  if (islandRecBtn) {
    islandRecBtn.classList.toggle("recording", isRecording);
    islandRecBtn.title = isRecording ? "Stop Recording" : "Record";
  }
  document.body.classList.toggle("is-recording", isRecording);

  if (islandVol) {
    islandVol.value = getMasterVolume();
  }
}

function toggleIslandMode(enabled) {
  if (enabled) {
    const settingsOverlay = document.getElementById("settingsOverlay");
    if (settingsOverlay) settingsOverlay.classList.remove("active");
    appSettings.topbar = false;
    const tb = document.getElementById("settingTopbar");
    if (tb) tb.checked = false;
  }
  appSettings.island = !!enabled;
  const checkbox = document.getElementById("settingIsland");
  if (checkbox) checkbox.checked = appSettings.island;
  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
  applySettingsState();
}

function exitIslandToFull(e) {
  if (e) e.stopPropagation();
  toggleIslandMode(false);
}

function setIslandExpandedState(expanded) {
  if (!appSettings.island) return;
  if (expanded) {
    if (islandPeekTimeout) {
      clearTimeout(islandPeekTimeout);
      islandPeekTimeout = null;
    }
    isIslandPeeking = false;
    document.body.classList.remove('island-peeking');
  }
  if (isIslandOpen === expanded) return;
  isIslandOpen = expanded;
  document.body.classList.toggle('island-open', expanded);
  if (window.__TAURI__) {
    window.__TAURI__.core.invoke('set_island_state', { mode: expanded ? 'expanded' : 'idle' }).catch(console.error);
  }
}

// Brief 2.6s pill peek on Windows when switching stations via hotkeys/tray while idle
function triggerIslandPeek() {
  if (!appSettings.island || isIslandOpen || document.body.classList.contains('macos-vibrancy')) return;
  if (islandPeekTimeout) clearTimeout(islandPeekTimeout);
  isIslandPeeking = true;
  document.body.classList.add('island-peeking');
  if (window.__TAURI__) {
    window.__TAURI__.core.invoke('set_island_state', { mode: 'peek' }).catch(console.error);
  }
  islandPeekTimeout = setTimeout(() => {
    islandPeekTimeout = null;
    if (!isIslandOpen && appSettings.island) {
      isIslandPeeking = false;
      document.body.classList.remove('island-peeking');
      if (window.__TAURI__) {
        window.__TAURI__.core.invoke('set_island_state', { mode: 'idle' }).catch(console.error);
      }
    }
  }, 2600);
}

function handleIslandPointerEnter() {
  if (!appSettings.island) return;
  isPointerInsideIsland = true;
  if (islandHoverTimeout) {
    clearTimeout(islandHoverTimeout);
    islandHoverTimeout = null;
  }
  setIslandExpandedState(true);
}

function handleIslandPointerLeave() {
  isPointerInsideIsland = false;
  if (!appSettings.island || appSettings.islandPinned || window.isIslandPopupOpen || isAppMenuOpen) return;
  if (islandHoverTimeout) clearTimeout(islandHoverTimeout);
  islandHoverTimeout = setTimeout(() => {
    if (!isPointerInsideIsland && !window.isIslandPopupOpen && !isAppMenuOpen && !appSettings.islandPinned) {
      setIslandExpandedState(false);
    }
  }, 380);
}

const dynamicIslandEl = document.getElementById("dynamicIsland");
if (dynamicIslandEl) {
  dynamicIslandEl.addEventListener('mouseenter', handleIslandPointerEnter);
  dynamicIslandEl.addEventListener('pointerenter', handleIslandPointerEnter);
  dynamicIslandEl.addEventListener('mousemove', () => {
    isPointerInsideIsland = true;
    if (appSettings.island && !isIslandOpen) {
      handleIslandPointerEnter();
    }
  });
  dynamicIslandEl.addEventListener('mouseleave', handleIslandPointerLeave);

  const islandPillEl = dynamicIslandEl.querySelector('.island-pill');
  if (islandPillEl) {
    islandPillEl.addEventListener('click', (e) => {
      e.stopPropagation();
      handleIslandPointerEnter();
    });
  }
  const islandLipEl = dynamicIslandEl.querySelector('.island-lip');
  if (islandLipEl) {
    islandLipEl.addEventListener('click', (e) => {
      e.stopPropagation();
      handleIslandPointerEnter();
    });
  }
}

document.addEventListener('mouseenter', handleIslandPointerEnter);
document.addEventListener('mouseleave', handleIslandPointerLeave);

window.addEventListener('blur', () => {
  if (appSettings.island) {
    if (appSettings.islandPinned || isAppMenuOpen || window.isIslandPopupOpen) return;
    if (islandHoverTimeout) clearTimeout(islandHoverTimeout);
    setIslandExpandedState(false);
  }
});

function togglePinIsland(e) {
  if (e) e.stopPropagation();
  appSettings.islandPinned = !appSettings.islandPinned;

  const pinBtn = document.getElementById("islandPinBtn");
  if (pinBtn) {
    pinBtn.classList.toggle("pinned", appSettings.islandPinned);
  }

  if (appSettings.islandPinned) {
    setIslandExpandedState(true);
  }

  localStorage.setItem('radioSettings', JSON.stringify(appSettings));
}

