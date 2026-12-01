'use strict';

const RUNS = ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'];

const RUN_CONFIGS = {
  'jelly-center': {
    scene: 'jelly', duration: 7.4, mode: 'center', mass: 9.5, height: 4.6, softness: 0.62, toughness: 1.0,
    slow: [[0.55, 1.90, 0.38]],
    camera: [
      { t: 0, eye: [7.8, 4.9, 8.8], target: [-1.3, 1.2, 0], fov: 40 },
      { t: 0.8, eye: [6.4, 4.0, 7.2], target: [-1.6, 1.3, 0], fov: 40 },
      { t: 1.25, eye: [5.2, 3.1, 5.8], target: [-1.6, 1.1, 0], fov: 39 },
      { t: 2.4, eye: [5.0, 3.0, 5.6], target: [-1.6, 1.1, 0], fov: 39 },
      { t: 4.2, eye: [7.0, 4.4, 8.0], target: [-1.4, 1.1, 0], fov: 41 },
      { t: 7.4, eye: [8.8, 5.6, 10.0], target: [-1.1, 1.0, 0], fov: 42 },
    ],
    sounds: [{ t: 0.92, type: 'impact', s: 1.05 }, { t: 1.72, type: 'bounce', s: 0.55 }, { t: 2.35, type: 'bounce', s: 0.25 }],
  },
  'jelly-multi': {
    scene: 'jelly', duration: 9.6, mode: 'multi', mass: 7.0, height: 4.4, softness: 0.68, toughness: 0.0,
    slow: [[2.7, 4.15, 0.42]],
    camera: [
      { t: 0, eye: [9.0, 5.8, 10.0], target: [-0.8, 1.4, 0], fov: 41 },
      { t: 2.4, eye: [7.4, 4.4, 8.2], target: [-1.1, 1.3, 0], fov: 40 },
      { t: 3.3, eye: [5.8, 3.4, 6.4], target: [-1.5, 1.0, 0], fov: 39 },
      { t: 5.0, eye: [6.8, 3.8, 7.4], target: [-1.3, 1.0, 0], fov: 40 },
      { t: 9.6, eye: [9.5, 6.0, 10.5], target: [-0.8, 0.9, 0], fov: 43 },
    ],
    sounds: [{ t: 0.86, type: 'impact', s: 0.75 }, { t: 1.94, type: 'impact', s: 1.0 }, { t: 3.06, type: 'impact', s: 1.35 }, { t: 3.09, type: 'crack', s: 1 }, { t: 4.7, type: 'collision', s: 0.7 }],
  },
  'jelly-offset': {
    scene: 'jelly', duration: 7.6, mode: 'offset', mass: 8.5, height: 4.2, softness: 0.55, toughness: 0.90,
    slow: [[0.70, 1.60, 0.50]],
    camera: [
      { t: 0, eye: [8.5, 4.8, 8.5], target: [-0.5, 1.2, 0], fov: 40 },
      { t: 1.2, eye: [6.2, 3.4, 7.0], target: [-0.4, 1.0, 0.3], fov: 39 },
      { t: 2.8, eye: [7.5, 3.8, 8.0], target: [1.0, 1.0, 0.4], fov: 40 },
      { t: 4.5, eye: [9.0, 4.8, 9.0], target: [1.8, 0.9, 0.3], fov: 41 },
      { t: 7.6, eye: [10.0, 5.6, 10.0], target: [1.4, 0.8, 0.2], fov: 42 },
    ],
    sounds: [{ t: 0.90, type: 'impact', s: 0.95 }, { t: 2.55, type: 'collision', s: 0.75 }, { t: 3.35, type: 'collision', s: 0.5 }],
  },
  'tank-full': {
    scene: 'tank', duration: 19.5,
    slow: [[7.2, 9.25, 0.62]],
    camera: [
      { t: 0, eye: [10.8, 7.0, 11.8], target: [0, 2.0, 0], fov: 43 },
      { t: 2.4, eye: [7.4, 4.7, 9.2], target: [-1.8, 2.2, 0], fov: 40 },
      { t: 4.6, eye: [-10.5, 5.2, 9.5], target: [-2.7, 1.8, 0], fov: 42 },
      { t: 7.0, eye: [-8.8, 4.4, 8.0], target: [-1.0, 1.7, 0], fov: 40 },
      { t: 9.4, eye: [9.8, 4.2, 8.2], target: [2.3, 1.8, 0], fov: 40 },
      { t: 12.0, eye: [10.2, 5.0, 9.5], target: [2.2, 1.9, 0], fov: 43 },
      { t: 15.0, eye: [11.5, 7.4, 12.5], target: [0, 1.8, 0], fov: 44 },
      { t: 19.5, eye: [12.5, 8.0, 13.5], target: [0, 1.7, 0], fov: 44 },
    ],
    sounds: [{ t: 0.58, type: 'splash', s: 0.75 }, { t: 0.76, type: 'splash', s: 0.85 }, { t: 0.95, type: 'splash', s: 0.8 }, { t: 1.14, type: 'splash', s: 0.9 }, { t: 1.34, type: 'splash', s: 1.0 }, { t: 7.6, type: 'splash', s: 1.15 }, { t: 10.1, type: 'splash', s: 1.35 }],
  },
};

class FreeCamera {
  constructor() { this.eye = [8.5, 5.2, 9.5]; this.target = [-0.2, 1.1, 0]; this.fov = 42; this.dragging = false; }
  syncFrom(camera) { this.eye = [...camera.eye]; this.target = [...camera.target]; this.fov = camera.fov; }
  rotate(dx, dy) {
    const off = Math3.sub(this.eye, this.target);
    let radius = Math3.length(off), theta = Math.atan2(off[2], off[0]), phi = Math.acos(Math3.clamp(off[1] / radius, -1, 1));
    theta -= dx * 0.006; phi = Math3.clamp(phi - dy * 0.006, 0.16, 1.48);
    this.eye = [this.target[0] + radius * Math.sin(phi) * Math.cos(theta), this.target[1] + radius * Math.cos(phi), this.target[2] + radius * Math.sin(phi) * Math.sin(theta)];
  }
  zoom(delta) {
    const off = Math3.sub(this.eye, this.target); let r = Math3.length(off); r = Math3.clamp(r * Math.exp(delta * 0.001), 4.5, 30);
    this.eye = Math3.add(this.target, Math3.scale(Math3.normalize(off), r));
  }
  reset(scene) {
    if (scene === 'tank') { this.eye = [11, 7.2, 11.5]; this.target = [0, 1.9, 0]; this.fov = 44; }
    else { this.eye = [8.5, 5.2, 9.5]; this.target = [-0.2, 1.1, 0]; this.fov = 42; }
  }
}

const $ = (id) => document.getElementById(id);
const clamp = Math3.clamp;
const lerp = Math3.lerp;
const smooth = Math3.smoothstep;

let renderer, waterSim, jellySim, soundEngine;
let sim = null;
let currentScene = 'jelly';
let activeRun = null;
let paused = false;
let speed = 1;
let presentationTime = 0;
let physicsAccumulator = 0;
let dirty = true;
let exporting = false;
let exportState = null;
let freeCamera = null;
let useFreeCamera = false;
let currentImpact = 'center';
let soundCursor = 0;
let manualSounds = [];
let lastPhysicsTime = 0;
let ready = false;
let metricsBusy = false;
let lastMetricsAt = 0;
let fpsFrames = 0, fpsTime = 0, displayedFps = 60;

function scaleAt(run, t) {
  for (const [a, b, s] of run.slow) if (t >= a && t <= b) return s;
  return 1;
}

function sampleCamera(keys, t) {
  if (t <= keys[0].t) return keys[0];
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1];
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], u = smooth(a.t, b.t, t);
  return { eye: a.eye.map((v, j) => lerp(v, b.eye[j], u)), target: a.target.map((v, j) => lerp(v, b.target[j], u)), fov: lerp(a.fov, b.fov, u) };
}

function runCamera(id, t) { return sampleCamera(RUN_CONFIGS[id].camera, t); }

function manualCamera() {
  if (useFreeCamera) return freeCamera;
  if (currentScene === 'tank') {
    const a = 0.72 + Math.sin(sim.time * 0.07) * 0.05;
    return { eye: [Math.cos(a) * 15.2, 7.3, Math.sin(a) * 15.2], target: [0, 1.9, 0], fov: 44 };
  }
  const a = 0.74 + Math.sin(sim.time * 0.06) * 0.04;
  return { eye: [Math.cos(a) * 12.3, 5.4, Math.sin(a) * 12.3], target: [-0.2, 1.1, 0], fov: 42 };
}

function resizeRenderer() {
  if (!renderer) return;
  const c = $('scene');
  renderer.resize(c.clientWidth || window.innerWidth, c.clientHeight || window.innerHeight);
  dirty = true;
}

function updateRangeFill(input) {
  const min = Number(input.min || 0), max = Number(input.max || 100), v = Number(input.value);
  input.style.setProperty('--fill', `${(v - min) / (max - min) * 100}%`);
}

function syncControlsToUI() {
  if (currentScene === 'jelly') {
    $('softness').value = Math.round(jellySim.softness * 100); $('softnessVal').textContent = `${Math.round(jellySim.softness * 100)}%`;
    $('toughness').value = Math.round(jellySim.toughness * 100); $('toughnessVal').textContent = `${Math.round(jellySim.toughness * 100)}%`;
  } else {
    for (let i = 0; i < 5; i++) { $(`dens${i}`).value = waterSim.densities[i]; $(`dens${i}Val`).textContent = waterSim.densities[i].toFixed(2); }
    $('waveFreq').value = waterSim.frequency; $('waveFreqVal').textContent = `${waterSim.frequency.toFixed(2)} Hz`;
  }
  document.querySelectorAll('input[type="range"]').forEach(updateRangeFill);
}

function loadScene(scene) {
  currentScene = scene;
  sim = scene === 'tank' ? waterSim : jellySim;
  document.querySelectorAll('.scene-tab').forEach(b => b.classList.toggle('active', b.dataset.scene === scene));
  $('jellyControls').classList.toggle('hidden', scene !== 'jelly');
  $('tankControls').classList.toggle('hidden', scene !== 'tank');
  $('sceneNumber').textContent = scene === 'jelly' ? '01' : '02';
  $('sceneTitle').textContent = scene === 'jelly' ? '重球冲击果冻' : '多密度球与造浪水槽';
  $('solverName').textContent = scene === 'jelly' ? 'XPBD 体积约束' : 'PIC / FLIP 压力投影';
  $('solverStep').textContent = scene === 'jelly' ? '1 / 180 s' : '1 / 120 s';
  $('metrics').innerHTML = scene === 'jelly'
    ? '<div><span>体积</span><b>约束保持</b></div><div><span>裂口</span><b id="crackMetric">0 单元</b></div><div><span>时刻</span><b id="timeMetric">0.00 s</b></div>'
    : '<div><span>粒子</span><b>16,800</b></div><div><span>浮 / 悬 / 沉</span><b id="crackMetric">0 / 0 / 0</b></div><div><span>时刻</span><b id="timeMetric">0.00 s</b></div>';
  useFreeCamera = false; freeCamera.reset(scene);
  $('cameraBtn').textContent = '自动镜头';
}

function applyManualControls() {
  if (currentScene === 'jelly') {
    jellySim.setSoftness(Number($('softness').value) / 100);
    jellySim.setToughness(Number($('toughness').value) / 100);
  } else {
    for (let i = 0; i < 5; i++) waterSim.setDensity(i, Number($(`dens${i}`).value));
    waterSim.frequency = Number($('waveFreq').value);
    waterSim.waveTarget = Number($('waveAmp').value) / 100;
  }
}

function resetManual() {
  activeRun = null; paused = false; presentationTime = 0; physicsAccumulator = 0; soundCursor = 0; manualSounds = []; lastPhysicsTime = 0;
  if (currentScene === 'jelly') {
    jellySim.reset(); applyManualControls();
    jellySim.resetBalls(currentImpact, Number($('mass').value), Number($('height').value));
    buildManualSounds();
  } else {
    waterSim.reset(); applyManualControls();
  }
  dirty = true;
  document.querySelectorAll('.demo-card').forEach(c => { c.classList.remove('active'); c.querySelector('i').style.width = '0%'; });
  $('modeBadge').textContent = '自由实验';
  updatePauseUI();
}

function setScene(scene) {
  loadScene(scene); resetManual(); syncControlsToUI();
}

function buildManualSounds() {
  manualSounds = [];
  if (currentScene === 'jelly') {
    const h = Number($('height').value), m = Number($('mass').value);
    if (currentImpact === 'multi') {
      manualSounds = [{ t: 0.08 + Math.sqrt(2 * h / 9.81), type: 'impact', s: m / 10 }, { t: 1.15 + Math.sqrt(2 * h * 1.08 / 9.81), type: 'impact', s: m / 8 }, { t: 2.22 + Math.sqrt(2 * h * 1.16 / 9.81), type: 'impact', s: m / 6 }, { t: 2.25 + Math.sqrt(2 * h * 1.16 / 9.81), type: 'crack', s: 1 }];
    } else {
      const t = 0.08 + Math.sqrt(2 * h / 9.81); manualSounds = [{ t, type: 'impact', s: m / 9 }, { t: t + 0.7, type: 'bounce', s: 0.45 }];
    }
  } else {
    manualSounds = [{ t: 0.72, type: 'splash', s: 0.9 }, { t: 0.9, type: 'splash', s: 0.8 }, { t: 1.08, type: 'splash', s: 1.0 }];
  }
}

function startRunInternal(id) {
  const cfg = RUN_CONFIGS[id];
  loadScene(cfg.scene);
  activeRun = id; paused = false; presentationTime = 0; physicsAccumulator = 0; soundCursor = 0; lastPhysicsTime = 0; manualSounds = cfg.sounds || [];
  if (cfg.scene === 'jelly') {
    jellySim.reset(); jellySim.setSoftness(cfg.softness); jellySim.setToughness(cfg.toughness); jellySim.resetBalls(cfg.mode, cfg.mass, cfg.height);
    $('softness').value = Math.round(cfg.softness * 100); $('softnessVal').textContent = `${Math.round(cfg.softness * 100)}%`;
    $('toughness').value = Math.round(cfg.toughness * 100); $('toughnessVal').textContent = `${Math.round(cfg.toughness * 100)}%`;
    $('mass').value = cfg.mass; $('massVal').textContent = cfg.mass.toFixed(1); $('height').value = cfg.height; $('heightVal').textContent = cfg.height.toFixed(1);
  } else {
    waterSim.reset(); waterSim.densities = [0.42, 1.0, 1.55, 2.7, 4.2]; waterSim.frequency = 0.72; waterSim.setDemo();
  }
  document.querySelectorAll('.demo-card').forEach(c => c.classList.toggle('active', c.dataset.run === id));
  $('modeBadge').textContent = '预置演示';
  $('waveBtn').textContent = '开始造浪';
  syncControlsToUI(); updatePauseUI(); dirty = true;
}

function playRun(id) {
  if (!RUN_CONFIGS[id]) return;
  soundEngine.unlock();
  startRunInternal(id);
}

function processSounds() {
  if (exporting || !soundEngine.enabled || !manualSounds.length) return;
  while (soundCursor < manualSounds.length && manualSounds[soundCursor].t <= sim.time) {
    const e = manualSounds[soundCursor++];
    if (e.type === 'impact') soundEngine.impact(e.s, true);
    else if (e.type === 'bounce') soundEngine.bounce(e.s);
    else if (e.type === 'crack') soundEngine.crack();
    else if (e.type === 'splash') soundEngine.splash(e.s);
    else soundEngine.collision(e.s);
  }
}

function advanceTo(target) {
  const cfg = RUN_CONFIGS[activeRun];
  target = Math.min(target, cfg.duration);
  while (presentationTime < target - 1e-9) {
    const dp = Math.min(1 / 240, target - presentationTime);
    const sc = scaleAt(cfg, presentationTime + dp * 0.5);
    physicsAccumulator += dp * sc;
    presentationTime += dp;
    let guard = 0;
    while (physicsAccumulator >= sim.dt - 1e-10 && guard++ < 40) {
      sim.step(sim.dt); physicsAccumulator -= sim.dt; dirty = true;
    }
  }
  processSounds();
  if (presentationTime >= cfg.duration - 1e-6) { paused = true; updatePauseUI(); }
}

function advanceManual(dt) {
  physicsAccumulator += dt; presentationTime += dt;
  let guard = 0;
  while (physicsAccumulator >= sim.dt - 1e-10 && guard++ < 40) {
    sim.step(sim.dt); physicsAccumulator -= sim.dt; dirty = true;
  }
  processSounds();
}

function updatePauseUI() {
  $('pauseBtn').classList.toggle('paused', paused);
  $('pauseBtn').title = paused ? '继续' : '暂停';
}

function updateHUD(now) {
  const t = activeRun ? presentationTime : sim.time;
  if ($('timeMetric')) $('timeMetric').textContent = `${t.toFixed(2)} s`;
  if (activeRun) {
    const card = document.querySelector(`.demo-card[data-run="${activeRun}"]`);
    if (card) card.querySelector('i').style.width = `${clamp(t / RUN_CONFIGS[activeRun].duration * 100, 0, 100)}%`;
  }
  fpsFrames++;
  if (now - fpsTime > 700) {
    displayedFps = Math.round(fpsFrames * 1000 / Math.max(now - fpsTime, 1));
    $('fpsBadge').textContent = `${displayedFps} FPS`; fpsFrames = 0; fpsTime = now;
  }
  if (!exporting && !metricsBusy && now - lastMetricsAt > 850) {
    lastMetricsAt = now; metricsBusy = true;
    if (currentScene === 'jelly') {
      jellySim.readTets().then(m => { if ($('crackMetric')) $('crackMetric').textContent = `${m.total - m.active} 单元`; }).catch(() => {}).finally(() => { metricsBusy = false; });
    } else {
      waterSim.readBalls().then(data => {
        let lo = 0, mid = 0, sink = 0;
        for (let i = 0; i < waterSim.maxBalls; i++) {
          const o = i * 36; if (sim.time < data[o + 11]) continue;
          const y = data[o + 1]; if (y > 3.25) lo++; else if (y < 0.48) sink++; else mid++;
        }
        if ($('crackMetric')) $('crackMetric').textContent = `${lo} / ${mid} / ${sink}`;
      }).catch(() => {}).finally(() => { metricsBusy = false; });
    }
  }
}

function renderCurrent() {
  if (!ready || exporting) return;
  if (dirty) { sim.prepareDensity(); dirty = false; }
  const camera = activeRun ? runCamera(activeRun, presentationTime) : manualCamera();
  renderer.render({ camera, sim, time: sim.time, scene: currentScene, waveAmp: currentScene === 'tank' ? waterSim.waveAmp : 0, exporting: false });
  if (currentScene === 'tank') soundEngine.updateWave(waterSim.waveAmp);
}

function frameLoop(now) {
  requestAnimationFrame(frameLoop);
  if (!ready || exporting) return;
  const realDt = Math.min((now - (frameLoop.last || now)) / 1000, 0.05); frameLoop.last = now;
  if (!paused) {
    if (activeRun) advanceTo(presentationTime + realDt * speed);
    else advanceManual(realDt * speed);
  }
  renderCurrent();
  updateHUD(now);
}

function bindUI() {
  document.querySelectorAll('.scene-tab').forEach(b => b.addEventListener('click', () => setScene(b.dataset.scene)));
  document.querySelectorAll('.demo-card').forEach(b => b.addEventListener('click', () => playRun(b.dataset.run)));
  document.querySelectorAll('#impactModes button').forEach(b => b.addEventListener('click', () => {
    currentImpact = b.dataset.impact; document.querySelectorAll('#impactModes button').forEach(x => x.classList.toggle('active', x === b));
  }));
  const ranges = [
    ['softness', 'softnessVal', v => `${v}%`, v => jellySim.setSoftness(v / 100)],
    ['toughness', 'toughnessVal', v => `${v}%`, v => jellySim.setToughness(v / 100)],
    ['mass', 'massVal', v => Number(v).toFixed(1), () => {}],
    ['height', 'heightVal', v => Number(v).toFixed(1), () => {}],
    ['waveAmp', 'waveAmpVal', v => `${v}%`, v => { waterSim.waveTarget = v / 100; }],
    ['waveFreq', 'waveFreqVal', v => `${Number(v).toFixed(2)} Hz`, v => { waterSim.frequency = Number(v); }],
  ];
  for (let i = 0; i < 5; i++) ranges.push([`dens${i}`, `dens${i}Val`, v => Number(v).toFixed(2), v => waterSim.setDensity(i, Number(v))]);
  ranges.forEach(([id, out, fmt, cb]) => {
    const el = $(id); updateRangeFill(el);
    el.addEventListener('input', () => { $(out).textContent = fmt(el.value); updateRangeFill(el); cb(el.value); });
  });

  $('dropBtn').addEventListener('click', () => { soundEngine.unlock(); activeRun = null; resetManual(); });
  $('releaseBallsBtn').addEventListener('click', () => { soundEngine.unlock(); activeRun = null; waterSim.releaseBalls(); manualSounds = [{ t: sim.time + 0.68, type: 'splash', s: 0.9 }, { t: sim.time + 0.86, type: 'splash', s: 0.8 }, { t: sim.time + 1.04, type: 'splash', s: 1.0 }]; soundCursor = 0; paused = false; dirty = true; updatePauseUI(); });
  $('waveBtn').addEventListener('click', () => {
    soundEngine.unlock(); activeRun = null; waterSim.demoWave = false; waterSim.waveEnabled = !waterSim.waveEnabled; waterSim.waveTarget = Number($('waveAmp').value) / 100;
    $('waveBtn').textContent = waterSim.waveEnabled ? '停止造浪' : '开始造浪'; paused = false; updatePauseUI();
  });
  $('pauseBtn').addEventListener('click', () => {
    if (activeRun && presentationTime >= RUN_CONFIGS[activeRun].duration - 1e-4) playRun(activeRun);
    else { paused = !paused; updatePauseUI(); }
  });
  $('resetBtn').addEventListener('click', () => { if (activeRun) playRun(activeRun); else resetManual(); });
  $('speedSel').addEventListener('change', e => { speed = Number(e.target.value); });
  $('soundBtn').addEventListener('click', () => {
    soundEngine.setEnabled(!soundEngine.enabled); $('soundBtn').classList.toggle('muted', !soundEngine.enabled);
  });
  $('helpBtn').addEventListener('click', () => $('helpModal').classList.remove('hidden'));
  $('closeHelp').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); });
  $('cameraBtn').addEventListener('click', () => {
    if (activeRun) freeCamera.syncFrom(runCamera(activeRun, presentationTime));
    useFreeCamera = !useFreeCamera; $('cameraBtn').textContent = useFreeCamera ? '恢复自动' : '自动镜头';
  });

  const canvas = $('scene'); let px = 0, py = 0;
  canvas.addEventListener('pointerdown', e => {
    soundEngine.unlock(); if (!useFreeCamera) { freeCamera.syncFrom(activeRun ? runCamera(activeRun, presentationTime) : manualCamera()); useFreeCamera = true; $('cameraBtn').textContent = '恢复自动'; }
    freeCamera.dragging = true; px = e.clientX; py = e.clientY; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => { if (!freeCamera.dragging) return; freeCamera.rotate(e.clientX - px, e.clientY - py); px = e.clientX; py = e.clientY; });
  canvas.addEventListener('pointerup', e => { freeCamera.dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch (_) {} });
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (!useFreeCamera) { freeCamera.syncFrom(activeRun ? runCamera(activeRun, presentationTime) : manualCamera()); useFreeCamera = true; } freeCamera.zoom(e.deltaY); }, { passive: false });
  canvas.addEventListener('dblclick', () => { freeCamera.reset(currentScene); useFreeCamera = false; $('cameraBtn').textContent = '自动镜头'; });

  window.addEventListener('resize', resizeRenderer);
  window.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); $('pauseBtn').click(); }
    else if (e.key.toLowerCase() === 'r') $('resetBtn').click();
    else if (e.key === '1') setScene('jelly');
    else if (e.key === '2') setScene('tank');
    else if (e.key.toLowerCase() === 'c') $('cameraBtn').click();
    else if (e.key.toLowerCase() === 'h') $('helpBtn').click();
    else if (e.key === 'Escape') $('helpModal').classList.add('hidden');
  });
}

async function init() {
  try {
    renderer = new Renderer($('scene'));
    await renderer.init();
    resizeRenderer();
    waterSim = new WaterSim(renderer.device);
    jellySim = new JellySim(renderer.device);
    soundEngine = new SoundEngine();
    freeCamera = new FreeCamera();
    bindUI(); loadScene('jelly'); resetManual(); syncControlsToUI();
    ready = true;
    $('loading').classList.add('done');
    setTimeout(() => $('loading').classList.add('hidden'), 650);
    requestAnimationFrame(frameLoop);
    window.__lab = {
      get renderer() { return renderer; }, get water() { return waterSim; }, get jelly() { return jellySim; },
      get scene() { return currentScene; }, get run() { return activeRun; }, get time() { return sim.time; },
      playRun, setScene, reset: resetManual,
      async capture() { renderCurrent(); await renderer.waitIdle(); },
    };
  } catch (err) {
    console.error(err);
    $('loading').classList.add('hidden');
    $('errorBox').classList.remove('hidden');
    $('errorBox').textContent = `初始化失败：${err.message}\n请确认使用支持 WebGPU 的桌面 Chrome，并开启硬件加速。`;
    throw err;
  }
}

const readyPromise = init();
window.__APP_READY__ = readyPromise;

window.videoExport = {
  runs: RUNS.slice(),
  async begin(runId, { fps = 30 } = {}) {
    await readyPromise;
    if (!RUNS.includes(runId)) throw new Error(`未知演示：${runId}`);
    if (!Number.isInteger(fps) || fps <= 0) throw new Error('fps 必须为正整数');
    exporting = true; document.body.classList.add('exporting');
    await new Promise(resolve => requestAnimationFrame(resolve));
    resizeRenderer();
    startRunInternal(runId);
    const frames = Math.ceil(RUN_CONFIGS[runId].duration * fps - 1e-9);
    exportState = { runId, fps, frames, next: 0 };
    sim.prepareDensity();
    renderer.render({ camera: runCamera(runId, 0), sim, time: 0, scene: currentScene, waveAmp: currentScene === 'tank' ? waterSim.waveAmp : 0, exporting: true });
    await renderer.waitIdle();
    return { frames };
  },
  async frame(i) {
    if (!exporting || !exportState) throw new Error('请先调用 videoExport.begin');
    if (!Number.isInteger(i) || i < 0 || i >= exportState.frames) throw new Error(`帧索引越界：${i}`);
    if (i < exportState.next) { startRunInternal(exportState.runId); exportState.next = 0; }
    const t = i / exportState.fps;
    advanceTo(t);
    sim.prepareDensity();
    renderer.render({ camera: runCamera(exportState.runId, t), sim, time: sim.time, scene: currentScene, waveAmp: currentScene === 'tank' ? waterSim.waveAmp : 0, exporting: true });
    await renderer.waitIdle();
    exportState.next = i + 1;
  },
  end() {
    exporting = false; exportState = null; document.body.classList.remove('exporting');
    if (ready) { setScene(currentScene); requestAnimationFrame(() => { resizeRenderer(); renderCurrent(); }); }
  },
};
