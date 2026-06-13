const STORAGE_KEY = "zapoop-state-v2";

const soundDefs = [
  { id: "zap", name: "Zap", enabled: true, volume: 0.46, weight: 0.95, duration: 0.08, type: "sawtooth", minHz: 260, maxHz: 520 },
  { id: "plink", name: "Plink", enabled: true, volume: 0.32, weight: 0.72, duration: 0.12, type: "triangle", minHz: 520, maxHz: 1080 },
  { id: "grunt", name: "Grunt", enabled: true, volume: 0.42, weight: 0.48, duration: 0.16, type: "square", minHz: 96, maxHz: 180 },
  { id: "blip", name: "Blip", enabled: true, volume: 0.28, weight: 0.62, duration: 0.07, type: "sine", minHz: 760, maxHz: 1420 },
];

const state = {
  score: 0,
  highScore: 0,
  holding: false,
  holdPointerId: null,
  holdStart: 0,
  lastFrame: 0,
  fingerX: window.innerWidth / 2,
  fingerY: window.innerHeight / 2,
  chaos: 0,
  chaosUntil: 0,
  motionEnabled: true,
  sounds: soundDefs.map((sound) => ({ ...sound })),
};

const els = {
  canvas: document.getElementById("storm-canvas"),
  orb: document.getElementById("hold-orb"),
  orbAura: document.getElementById("orb-aura"),
  score: document.getElementById("score-value"),
  highScore: document.getElementById("high-score-value"),
  status: document.getElementById("status-text"),
  chaosFill: document.getElementById("chaos-fill"),
  settingsPanel: document.getElementById("settings-panel"),
  settingsToggle: document.getElementById("settings-toggle"),
  settingsClose: document.getElementById("settings-close"),
  soundSettings: document.getElementById("sound-settings"),
  motionEnabled: document.getElementById("motion-enabled"),
  soundRowTemplate: document.getElementById("sound-row-template"),
};

const ctx = els.canvas.getContext("2d");
let audioContext = null;
let audioUnlocked = false;
let motionCooldownUntil = 0;

loadState();
buildSettings();
resizeCanvas();
renderScores();
updateChaosBar();
window.addEventListener("resize", resizeCanvas);
els.settingsToggle.addEventListener("click", () => setSettingsOpen(true));
els.settingsClose.addEventListener("click", () => setSettingsOpen(false));
els.settingsPanel.addEventListener("click", (event) => {
  if (event.target === els.settingsPanel) {
    setSettingsOpen(false);
  }
});
els.motionEnabled.checked = state.motionEnabled;
els.motionEnabled.addEventListener("change", () => {
  state.motionEnabled = els.motionEnabled.checked;
  saveState();
});

els.orb.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove, { passive: false });
window.addEventListener("pointerup", onPointerUp);
window.addEventListener("pointercancel", onPointerUp);
window.addEventListener("devicemotion", onDeviceMotion);

requestAnimationFrame(tick);

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed.highScore === "number") {
      state.highScore = parsed.highScore;
    }
    if (typeof parsed.motionEnabled === "boolean") {
      state.motionEnabled = parsed.motionEnabled;
    }
    if (Array.isArray(parsed.sounds)) {
      const savedById = new Map(parsed.sounds.map((sound) => [sound.id, sound]));
      state.sounds = soundDefs.map((sound) => {
        const saved = savedById.get(sound.id) || {};
        return {
          ...sound,
          enabled: typeof saved.enabled === "boolean" ? saved.enabled : sound.enabled,
          volume: typeof saved.volume === "number" ? clamp(saved.volume, 0, 1) : sound.volume,
          weight: typeof saved.weight === "number" ? clamp(saved.weight, 0, 1) : sound.weight,
        };
      });
    }
  } catch {
    // Ignore corrupt local state and continue with defaults.
  }
}

function saveState() {
  const payload = {
    highScore: state.highScore,
    motionEnabled: state.motionEnabled,
    sounds: state.sounds.map(({ id, enabled, volume, weight }) => ({ id, enabled, volume, weight })),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function buildSettings() {
  els.soundSettings.replaceChildren();
  for (const sound of state.sounds) {
    const row = els.soundRowTemplate.content.firstElementChild.cloneNode(true);
    const name = row.querySelector(".sound-name");
    const enabled = row.querySelector(".sound-enabled");
    const volume = row.querySelector(".sound-volume");
    const weight = row.querySelector(".sound-weight");
    name.textContent = sound.name;
    enabled.checked = sound.enabled;
    volume.value = String(sound.volume);
    weight.value = String(sound.weight);
    enabled.addEventListener("change", () => {
      sound.enabled = enabled.checked;
      saveState();
    });
    volume.addEventListener("input", () => {
      sound.volume = Number(volume.value);
      saveState();
    });
    weight.addEventListener("input", () => {
      sound.weight = Number(weight.value);
      saveState();
    });
    els.soundSettings.appendChild(row);
  }
}

function resizeCanvas() {
  const ratio = window.devicePixelRatio || 1;
  els.canvas.width = Math.floor(window.innerWidth * ratio);
  els.canvas.height = Math.floor(window.innerHeight * ratio);
  els.canvas.style.width = `${window.innerWidth}px`;
  els.canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function setSettingsOpen(open) {
  els.settingsPanel.classList.toggle("is-open", open);
  els.settingsPanel.setAttribute("aria-hidden", String(!open));
}

async function onPointerDown(event) {
  if (state.holding) return;
  event.preventDefault();
  unlockAudio();
  if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
    try {
      await DeviceMotionEvent.requestPermission();
    } catch {
      // Ignore on platforms that deny or do not need permission.
    }
  }
  state.holding = true;
  state.holdPointerId = event.pointerId;
  state.holdStart = performance.now();
  state.lastFrame = performance.now();
  state.score = 0;
  updateFinger(event.clientX, event.clientY);
  els.orb.classList.add("is-active");
  els.status.textContent = "Hold steady. Shake for extra chaos.";
  els.orb.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event) {
  if (!state.holding || event.pointerId !== state.holdPointerId) return;
  event.preventDefault();
  updateFinger(event.clientX, event.clientY);
}

function onPointerUp(event) {
  if (!state.holding || event.pointerId !== state.holdPointerId) return;
  endRun();
}

function endRun() {
  state.holding = false;
  state.holdPointerId = null;
  state.chaos = 0;
  state.chaosUntil = 0;
  els.orb.classList.remove("is-active");
  if (state.score > state.highScore) {
    state.highScore = Math.round(state.score);
    saveState();
  }
  els.status.textContent = state.score > 0
    ? `Run over. Final score ${Math.round(state.score)}.`
    : "Press and hold to start the run.";
  renderScores();
  updateChaosBar();
}

function unlockAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (!audioUnlocked && audioContext.state === "suspended") {
    audioContext.resume();
  }
  audioUnlocked = true;
}

function tick(now) {
  const dt = Math.min(64, now - (state.lastFrame || now));
  state.lastFrame = now;
  if (state.holding) {
    const seconds = dt / 1000;
    const chaosLevel = getChaosLevel(now);
    const baseRate = 34;
    const bonusChance = 0.08 + chaosLevel * 0.18;
    state.score += baseRate * seconds;
    if (Math.random() < bonusChance * seconds * 10) {
      state.score += 8 + Math.random() * 20 + chaosLevel * 18;
      playWeightedSound(0.18 + chaosLevel * 0.24);
      vibrateBurst(chaosLevel);
    }
    if (Math.random() < (0.3 + chaosLevel * 0.9) * seconds * 6) {
      playWeightedSound(chaosLevel);
    }
    if (Math.random() < 0.12) {
      vibratePulse(chaosLevel);
    }
    renderScores();
  }
  drawStorm(now);
  requestAnimationFrame(tick);
}

function renderScores() {
  els.score.textContent = String(Math.round(state.score));
  els.highScore.textContent = String(Math.round(state.highScore));
}

function updateFinger(x, y) {
  state.fingerX = x;
  state.fingerY = y;
}

function getOrbCenter() {
  const rect = els.orb.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

function drawStorm(now) {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  if (!state.holding) return;

  const chaosLevel = getChaosLevel(now);
  updateChaosBar();
  const { x: startX, y: startY } = getOrbCenter();
  const endX = state.fingerX;
  const endY = state.fingerY;
  const distance = Math.hypot(endX - startX, endY - startY);
  const branches = 4 + Math.floor(chaosLevel * 4);

  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < branches; i += 1) {
    drawBolt(startX, startY, endX, endY, distance, chaosLevel, i);
  }
  ctx.globalCompositeOperation = "source-over";

  const auraScale = 1 + chaosLevel * 0.18 + Math.min(distance / 500, 0.18);
  els.orbAura.style.transform = `scale(${auraScale})`;
  els.orbAura.style.opacity = `${0.72 + chaosLevel * 0.28}`;
}

function drawBolt(startX, startY, endX, endY, distance, chaosLevel, index) {
  const segments = 16;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  const offsetStrength = 12 + distance * 0.06 + chaosLevel * 20;
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const x = lerp(startX, endX, t);
    const y = lerp(startY, endY, t);
    const spread = (Math.random() - 0.5) * offsetStrength * Math.sin(Math.PI * t);
    const twist = (Math.random() - 0.5) * offsetStrength * Math.cos(Math.PI * t);
    ctx.lineTo(x + spread, y + twist);
  }
  ctx.lineTo(endX, endY);
  ctx.strokeStyle = index % 2 === 0
    ? `rgba(158, 246, 255, ${0.75 + chaosLevel * 0.25})`
    : `rgba(255, 211, 109, ${0.35 + chaosLevel * 0.35})`;
  ctx.lineWidth = 1.6 + chaosLevel * 2.4;
  ctx.shadowBlur = 24 + chaosLevel * 20;
  ctx.shadowColor = "rgba(158, 246, 255, 0.8)";
  ctx.stroke();
}

function getChaosLevel(now) {
  if (now > state.chaosUntil) {
    state.chaos = Math.max(0, state.chaos - 0.03);
  }
  return clamp(state.chaos, 0, 1);
}

function updateChaosBar() {
  els.chaosFill.style.width = `${Math.round(clamp(state.chaos, 0, 1) * 100)}%`;
}

function playWeightedSound(chaosLevel) {
  if (!audioUnlocked || !audioContext) return;
  const enabledSounds = state.sounds.filter((sound) => sound.enabled && sound.weight > 0.01);
  if (!enabledSounds.length) return;
  const totalWeight = enabledSounds.reduce((sum, sound) => sum + sound.weight, 0);
  let pick = Math.random() * totalWeight;
  let chosen = enabledSounds[0];
  for (const sound of enabledSounds) {
    pick -= sound.weight;
    if (pick <= 0) {
      chosen = sound;
      break;
    }
  }

  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const filter = audioContext.createBiquadFilter();
  const now = audioContext.currentTime;
  const frequency = chosen.minHz + Math.random() * (chosen.maxHz - chosen.minHz);
  osc.type = chosen.type;
  osc.frequency.setValueAtTime(frequency, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * (0.82 + Math.random() * 0.65)), now + chosen.duration);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequency * (1 + chaosLevel * 0.8), now);
  filter.Q.setValueAtTime(4 + chaosLevel * 12, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, chosen.volume * (0.55 + chaosLevel * 0.8)), now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + chosen.duration);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(audioContext.destination);
  osc.start(now);
  osc.stop(now + chosen.duration + 0.02);
}

function vibratePulse(chaosLevel) {
  if (!navigator.vibrate) return;
  const duration = 16 + Math.round(chaosLevel * 18);
  navigator.vibrate(duration);
}

function vibrateBurst(chaosLevel) {
  if (!navigator.vibrate) return;
  navigator.vibrate([18, 10, 18 + Math.round(chaosLevel * 20)]);
}

function onDeviceMotion(event) {
  if (!state.motionEnabled || !state.holding) return;
  const accel = event.accelerationIncludingGravity;
  if (!accel) return;
  const magnitude = Math.abs(accel.x || 0) + Math.abs(accel.y || 0) + Math.abs(accel.z || 0);
  const now = performance.now();
  if (magnitude < 36 || now < motionCooldownUntil) return;
  motionCooldownUntil = now + 1100;
  state.chaos = clamp(state.chaos + 0.55, 0, 1);
  state.chaosUntil = now + 2000;
  els.status.textContent = "Chaos surge!";
  for (let i = 0; i < 4; i += 1) {
    setTimeout(() => playWeightedSound(1), i * 45);
  }
  vibrateBurst(1);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
