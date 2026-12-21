import { Renderer } from './renderer.js';
import { createSphere } from './geometry.js';
import { JellyScene, TankScene, RUN_ORDER, RUN_INFO } from './scenes.js';
import { AudioEngine } from './audio.js';
import { DENSITY_GROUPS, TANK } from './config.js';
import { JELLY_DEFS } from './jelly.js';
import { clamp } from './math.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const canvas = $('#stage');
const loading = $('#loading');
const loadingMsg = $('#loading-msg');
const toastEl = $('#toast');

let device = null, context = null, renderer = null, audio = null;
let scenes = null, scene = null, currentSceneId = 'jelly';
let paused = false, speed = 1;
let exporting = false, exportSession = null;
const demo = { runId: null, demoTime: 0, finished: false };
let ready = false;
let readyResolve, readyReject;
const readyPromise = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
let lastFrameTime = performance.now();
let uiClock = 0;
let toastTimer = 0;
let dragState = null;

function toast(message, duration = 2200) {
  if (!toastEl || exporting) return;
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
}

function setRangeFill(input) {
  if (!input) return;
  const min = Number(input.min), max = Number(input.max), val = Number(input.value);
  const pct = clamp((val - min) / Math.max(1e-6, max - min), 0, 1) * 100;
  input.style.setProperty('--fill', pct.toFixed(1) + '%');
}

function fmtTime(v) { return (Math.round(v * 100) / 100).toString(); }

// ---------------------------------------------------------------------------
//  Boot
// ---------------------------------------------------------------------------
async function boot() {
  try {
    if (!navigator.gpu) throw new Error('此浏览器不支持 WebGPU，请使用支持 WebGPU 的 Chrome。');
    loadingMsg.textContent = '正在请求 GPU 设备与计算队列…';
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('没有找到可用的 WebGPU 适配器。');
    device = await adapter.requestDevice();
    device.lost.then((info) => { console.error('WebGPU device lost:', info); });
    context = canvas.getContext('webgpu');
    if (!context) throw new Error('无法创建 WebGPU 画布上下文。');

    renderer = new Renderer(device, context, canvas);
    loadingMsg.textContent = '正在编译渲染管线（PBR · 屏幕空间流体 · 阴影）…';
    await renderer.init();
    renderer.registerMesh('unitSphere', createSphere(1, 28, 44));
    audio = new AudioEngine();

    const ctx = { device, queue: device.queue, renderer, audio, get exporting() { return exporting; } };
    scenes = { jelly: new JellyScene(ctx), tank: new TankScene(ctx) };
    loadingMsg.textContent = '正在构建四面体果冻与 GPU FLIP 流体求解器…';
    await scenes.tank.init();
    scene = scenes.jelly;
    currentSceneId = 'jelly';

    setupUI();
    setupKeyboard();
    setupPointer();
    window.addEventListener('resize', onResize);
    onResize();
    applySceneUI('jelly');
    updateAllUI();
    renderer.render(scene, scene.getRenderTime());

    ready = true;
    readyResolve();
    loading.classList.add('hidden');
    lastFrameTime = performance.now();
    requestAnimationFrame(loop);
    window.__lab = {
      renderer, scenes, audio, device,
      get scene() { return scene; },
      get sceneId() { return currentSceneId; },
      get paused() { return paused; },
      get exporting() { return exporting; },
      ready: readyPromise,
      startDemo, switchScene, resetCurrent, togglePause, exportEnd,
    };
  } catch (err) {
    console.error(err);
    loadingMsg.innerHTML = `<div class="loading-error"><b>初始化失败：</b>${String(err && err.message || err).replace(/</g, '&lt;')}</div>`;
    loading.classList.remove('hidden');
    try { readyReject(err); } catch (_) {}
  }
}

function onResize() {
  if (!renderer) return;
  const dpr = clamp(window.devicePixelRatio || 1, 0.75, 2.0);
  renderer.resize(window.innerWidth, window.innerHeight, dpr);
}

function renderNow() {
  if (!renderer || !scene) return;
  renderer.render(scene, scene.getRenderTime());
}

// ---------------------------------------------------------------------------
//  UI synchronisation
// ---------------------------------------------------------------------------
function updateSoundUI() {
  const btn = $('#sound-btn'), label = $('#sound-label'), icon = $('#sound-icon');
  if (!btn || !audio) return;
  btn.classList.toggle('off', !audio.enabled);
  label.textContent = audio.enabled ? '音效 开' : '音效 关';
  icon.textContent = audio.enabled ? '♪' : '×';
}

function updatePlaybackUI() {
  const label = $('#pause-label'), ico = $('#pause-ico'), speedLabel = $('#speed-label');
  if (!label) return;
  if (demo.runId) {
    if (demo.finished) { label.textContent = '重播'; ico.textContent = '↻'; }
    else if (paused) { label.textContent = '继续'; ico.textContent = '▶'; }
    else { label.textContent = '暂停'; ico.textContent = 'Ⅱ'; }
  } else {
    label.textContent = paused ? '继续' : '暂停';
    ico.textContent = paused ? '▶' : 'Ⅱ';
  }
  speedLabel.textContent = `${speed}×`;
  $$('.demo-btn').forEach((b) => b.classList.toggle('active', b.dataset.run === demo.runId));
}

function updateJellyUI() {
  const sc = scenes && scenes.jelly;
  if (!sc) return;
  const bodies = sc.world.bodies;
  const sel = clamp(sc.selected, 0, bodies.length - 1);
  const b = bodies[sel];
  const softEl = $('#jelly-soft'), toughEl = $('#jelly-tough');
  const softVal = Math.round(b.softness * 100), toughVal = Math.round(b.toughness * 100);
  if (softEl) { softEl.value = String(softVal); setRangeFill(softEl); }
  if (toughEl) { toughEl.value = String(toughVal); setRangeFill(toughEl); }
  $('#jelly-soft-val').textContent = String(softVal);
  $('#jelly-tough-val').textContent = String(toughVal);
  const massEl = $('#ball-mass'), heightEl = $('#ball-height');
  massEl.value = String(sc.ballMass); setRangeFill(massEl);
  heightEl.value = String(sc.dropHeight); setRangeFill(heightEl);
  $('#ball-mass-val').textContent = `${sc.ballMass.toFixed(1)} kg`;
  $('#ball-height-val').textContent = `${sc.dropHeight.toFixed(2)} m`;
  const tn = $('#jelly-target-name'), td = $('#jelly-target-dot');
  if (tn) tn.textContent = b.name;
  if (td) {
    td.style.background = `rgb(${b.color.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
    td.style.boxShadow = `0 0 12px rgb(${b.color.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
  }
  $$('.specimen').forEach((card, i) => {
    const body = bodies[i];
    if (!body) return;
    card.classList.toggle('active', i === sel);
    const softBar = $(`#spec-soft-${i}`), toughBar = $(`#spec-tough-${i}`);
    if (softBar) softBar.style.width = `${Math.round(body.softness * 100)}%`;
    if (toughBar) toughBar.style.width = `${Math.round(body.toughness * 100)}%`;
    const state = $(`#spec-state-${i}`);
    if (state) {
      state.textContent = body.cracked
        ? `已开裂 · ${body.pieces.length} 块弹性碎块`
        : (body.damage > 0.35 ? '受冲击 · 余振中' : '完整 · 体积软体');
    }
  });
}

function updateTankUI() {
  const sc = scenes && scenes.tank;
  if (!sc || !sc.ready) return;
  const ampEl = $('#wave-amp'), freqEl = $('#wave-freq');
  const ampVal = Math.round(sc.waveAmpSlider * 100), freqVal = Math.round(sc.waveFreqSlider * 100);
  ampEl.value = String(ampVal); setRangeFill(ampEl);
  freqEl.value = String(freqVal); setRangeFill(freqEl);
  $('#wave-amp-val').textContent = String(ampVal);
  $('#wave-freq-val').textContent = `${sc.waveFreqSlider.toFixed(2)} Hz`;
  const running = sc.waveOn || sc.runMode === 'tank-full';
  const waveBtn = $('#wave-toggle');
  waveBtn.classList.toggle('active', running);
  $('#wave-toggle-text').textContent = running ? '停止造浪' : '开始造浪';
  let stateText = '造浪待机';
  if (sc.runMode === 'tank-full') {
    stateText = sc.waveAmp > 0.04 ? (sc.waveAmp > 0.62 ? '演示强浪推进' : '演示造浪运行') : (sc.time > 3 ? '余波衰减' : '演示就绪');
  } else if (sc.waveOn) {
    stateText = sc.waveAmpSlider > 0.72 ? '强浪推进' : '造浪运行';
  } else if (sc.waveAmp > 0.02) stateText = '余波衰减';
  $('#wave-state-text').textContent = stateText;
  for (let g = 0; g < 4; g++) {
    const val = sc.densityValues[g];
    const el = $(`#density-${g}`);
    if (el) { el.value = String(Math.round(val * 100)); setRangeFill(el); }
    $(`#density-val-${g}`).textContent = `${val.toFixed(2)}×`;
    const st = $(`#density-status-${g}`);
    let cls = 'rise', txt = '上浮';
    if (val > 1.1) { cls = 'sink'; txt = '下沉'; }
    else if (val >= 0.9) { cls = 'neutral'; txt = '悬浮'; }
    st.className = `d-status ${cls}`;
    st.textContent = txt;
  }
}

function updateAllUI() {
  updateJellyUI();
  updateTankUI();
  updatePlaybackUI();
  updateSoundUI();
}

function updateDynamicUI() {
  if (!scenes) return;
  if (currentSceneId === 'jelly') {
    const sc = scenes.jelly;
    sc.world.bodies.forEach((body, i) => {
      const state = $(`#spec-state-${i}`);
      if (!state) return;
      state.textContent = body.cracked
        ? `已开裂 · ${body.pieces.length} 块弹性碎块`
        : (body.damage > 0.35 ? '受冲击 · 余振中' : '完整 · 体积软体');
    });
  } else if (currentSceneId === 'tank') {
    const sc = scenes.tank;
    const running = sc.waveOn || sc.runMode === 'tank-full';
    $('#wave-toggle').classList.toggle('active', running);
    $('#wave-toggle-text').textContent = running ? '停止造浪' : '开始造浪';
    let stateText = '造浪待机';
    if (sc.runMode === 'tank-full') stateText = sc.waveAmp > 0.04 ? (sc.waveAmp > 0.62 ? '演示强浪推进' : '演示造浪运行') : (sc.time > 3 ? '余波衰减' : '演示就绪');
    else if (sc.waveOn) stateText = sc.waveAmpSlider > 0.72 ? '强浪推进' : '造浪运行';
    else if (sc.waveAmp > 0.02) stateText = '余波衰减';
    $('#wave-state-text').textContent = stateText;
  }
}

function applySceneUI(id) {
  document.body.dataset.scene = id;
  $$('.scene-tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === id));
  $$('.scene-ui').forEach((sec) => sec.classList.toggle('hidden', sec.dataset.sceneUi !== id));
}

// ---------------------------------------------------------------------------
//  Scene / demo control
// ---------------------------------------------------------------------------
function exitDemoToInteractive(silentToast = false) {
  if (!demo.runId) return;
  const sc = scenes[RUN_INFO[demo.runId].scene];
  const wasRun = demo.runId;
  demo.runId = null; demo.finished = false; demo.demoTime = 0;
  sc.endRun();
  sc.resetInteractive();
  paused = false;
  if (!silentToast) toast('已返回自由操控');
  updateAllUI();
}

function ensureInteractive(silent = true) {
  if (demo.runId) exitDemoToInteractive(silent);
}

function switchScene(id, silent = false) {
  if (exporting || !scenes) return;
  if (!scenes[id] || (id === 'tank' && !scenes.tank.ready)) return;
  if (id === currentSceneId && !demo.runId) return;
  ensureInteractive(true);
  currentSceneId = id;
  scene = scenes[id];
  paused = false;
  applySceneUI(id);
  updateAllUI();
  renderNow();
  if (!silent) toast(id === 'jelly' ? '场景 01 · 果冻冲击台' : '场景 02 · 造浪水槽');
}

function startDemo(runId) {
  if (exporting || !RUN_INFO[runId] || !scenes) return;
  if (audio) audio.unlock();
  const info = RUN_INFO[runId];
  if (demo.runId) {
    // stop old demo cleanly
    const old = scenes[RUN_INFO[demo.runId].scene];
    old.endRun();
    demo.runId = null; demo.finished = false; demo.demoTime = 0;
    old.resetInteractive();
  } else {
    // if switching from another scene, make sure current interactive scene stays usable
  }
  if (currentSceneId !== info.scene) {
    currentSceneId = info.scene;
    scene = scenes[info.scene];
    applySceneUI(currentSceneId);
  }
  demo.runId = runId; demo.demoTime = 0; demo.finished = false;
  paused = false;
  scene.silent = false;
  scene.prepareRun(runId);
  scene.setDemoTime(0);
  updateAllUI();
  renderNow();
  toast(`演示镜头 · ${info.title} · ${info.duration} 秒 · 可暂停或点击控件退出`);
}

function togglePause() {
  if (exporting) return;
  if (audio) audio.unlock();
  if (demo.runId && demo.finished) {
    demo.demoTime = 0; demo.finished = false; paused = false;
    scene.setDemoTime(0);
    updatePlaybackUI();
    return;
  }
  paused = !paused;
  updatePlaybackUI();
}

function resetCurrent() {
  if (exporting || !scene) return;
  if (audio) audio.unlock();
  if (demo.runId) {
    exitDemoToInteractive(true);
    toast('演示已退出 · 实验已重置');
    renderNow();
    return;
  }
  scene.resetInteractive();
  paused = false;
  speed = 1;
  updateAllUI();
  renderNow();
  toast('实验已重置');
}

function cycleSpeed() {
  if (exporting) return;
  if (demo.runId) { toast('演示镜头按原速播放，退出演示后可调慢放'); return; }
  speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
  $('#speed-label').textContent = `${speed}×`;
  toast(speed === 1 ? '恢复 1× 实时速度' : `慢放 ${speed}×`);
}

// ---------------------------------------------------------------------------
//  Event binding
// ---------------------------------------------------------------------------
function setupUI() {
  $$('.scene-tab').forEach((btn) => btn.addEventListener('click', () => {
    if (audio) audio.unlock();
    switchScene(btn.dataset.scene);
  }));

  $('#sound-btn').addEventListener('click', async () => {
    if (!audio) return;
    audio.ensure();
    await audio.unlock();
    audio.setEnabled(!audio.enabled);
    updateSoundUI();
    toast(audio.enabled ? '音效已开启' : '音效已关闭');
  });

  $('#pause-btn').addEventListener('click', togglePause);
  $('#speed-btn').addEventListener('click', cycleSpeed);
  $('#reset-btn').addEventListener('click', resetCurrent);

  $$('.demo-btn').forEach((btn) => btn.addEventListener('click', () => {
    startDemo(btn.dataset.run);
  }));

  // scene 1
  $$('.mode-btn').forEach((btn) => btn.addEventListener('click', () => {
    if (audio) audio.unlock();
    ensureInteractive(false);
    const mode = btn.dataset.impact;
    scenes.jelly.triggerImpact(mode);
    paused = false;
    updateAllUI();
    renderNow();
    const label = mode === 'center' ? '正中单击' : mode === 'offset' ? '偏心斜击' : '连续三连击';
    toast(`${label} 已触发`);
  }));

  $$('.specimen').forEach((card) => card.addEventListener('click', () => {
    if (audio) audio.unlock();
    ensureInteractive(true);
    scenes.jelly.selectBody(Number(card.dataset.body));
    updateJellyUI();
    updatePlaybackUI();
    toast(`作用对象 · ${scenes.jelly.world.bodies[Number(card.dataset.body)].name}`);
  }));

  const softEl = $('#jelly-soft'), toughEl = $('#jelly-tough');
  softEl.addEventListener('input', () => {
    ensureInteractive(true);
    const v = Number(softEl.value) / 100;
    scenes.jelly.setSoftness(v);
    updateJellyUI();
  });
  toughEl.addEventListener('input', () => {
    ensureInteractive(true);
    const v = Number(toughEl.value) / 100;
    scenes.jelly.setToughness(v);
    updateJellyUI();
  });
  const massEl = $('#ball-mass'), heightEl = $('#ball-height');
  massEl.addEventListener('input', () => {
    ensureInteractive(true);
    scenes.jelly.setBallMass(Number(massEl.value));
    updateJellyUI();
  });
  heightEl.addEventListener('input', () => {
    ensureInteractive(true);
    scenes.jelly.setDropHeight(Number(heightEl.value));
    updateJellyUI();
  });

  // scene 2
  $('#wave-toggle').addEventListener('click', () => {
    if (audio) audio.unlock();
    ensureInteractive(true);
    paused = false;
    const sc = scenes.tank;
    sc.setWaveOn(!sc.waveOn);
    updateTankUI();
    updatePlaybackUI();
    toast(sc.waveOn ? '造浪开始 · 推板驱动粒子水体' : '造浪停止 · 余波逐渐衰减');
  });
  $('#release-balls').addEventListener('click', () => {
    if (audio) audio.unlock();
    ensureInteractive(true);
    paused = false;
    scenes.tank.releaseBalls();
    updateAllUI();
    renderNow();
    toast('四组同径小球已从水槽上方释放');
  });
  const ampEl = $('#wave-amp'), freqEl = $('#wave-freq');
  ampEl.addEventListener('input', () => {
    ensureInteractive(true);
    scenes.tank.setWaveAmp(Number(ampEl.value) / 100);
    updateTankUI();
  });
  freqEl.addEventListener('input', () => {
    ensureInteractive(true);
    scenes.tank.setWaveFreq(Number(freqEl.value) / 100);
    updateTankUI();
  });
  for (let g = 0; g < 4; g++) {
    const el = $(`#density-${g}`);
    el.addEventListener('input', () => {
      ensureInteractive(true);
      scenes.tank.setDensity(g, Number(el.value) / 100);
      updateTankUI();
    });
  }

  // unlock audio on any first pointer gesture
  document.addEventListener('pointerdown', () => {
    if (audio) audio.unlock();
  }, { once: true, capture: true });

  // initial fill states
  $$('.range').forEach(setRangeFill);
}

function setupKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (exporting) return;
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    else if (e.code === 'KeyR') { e.preventDefault(); resetCurrent(); }
    else if (e.code === 'Digit1') { switchScene('jelly'); }
    else if (e.code === 'Digit2') { switchScene('tank'); }
    else if (e.code === 'Escape' && demo.runId) {
      ensureInteractive(false);
      renderNow();
    }
  });
}

function setupPointer() {
  canvas.addEventListener('pointerdown', (e) => {
    if (exporting || !scene || demo.runId || e.button !== 0) return;
    if (audio) audio.unlock();
    dragState = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragState || dragState.id !== e.pointerId || !scene || demo.runId) return;
    const dx = e.clientX - dragState.x, dy = e.clientY - dragState.y;
    dragState.x = e.clientX; dragState.y = e.clientY;
    scene.orbit.yaw -= dx * 0.0058;
    scene.orbit.pitch = clamp(scene.orbit.pitch + dy * 0.0044, 0.04, 1.18);
    renderNow();
  });
  const endDrag = (e) => {
    if (!dragState) return;
    if (e && e.pointerId !== undefined && e.pointerId !== dragState.id) return;
    dragState = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    if (exporting || !scene || demo.runId) return;
    e.preventDefault();
    const min = scene.id === 'tank' ? 3.6 : 2.6;
    const max = scene.id === 'tank' ? 13.5 : 12.0;
    scene.orbit.dist = clamp(scene.orbit.dist * Math.exp(e.deltaY * 0.0011), min, max);
    renderNow();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => {
    if (exporting || !scene || demo.runId) return;
    scene.resetCamera();
    renderNow();
    toast('镜头视角已复位');
  });
}

// ---------------------------------------------------------------------------
//  Main loop
// ---------------------------------------------------------------------------
function loop(now) {
  requestAnimationFrame(loop);
  if (exporting) {
    // keep presenting the deterministic export frame on every compositor tick
    if (exportSession) renderNow();
    lastFrameTime = now;
    return;
  }
  const dt = clamp((now - lastFrameTime) / 1000, 0.001, 0.05);
  lastFrameTime = now;
  if (!scene) return;
  if (demo.runId) {
    if (!paused) {
      const dur = RUN_INFO[demo.runId].duration;
      demo.demoTime = Math.min(dur, demo.demoTime + dt);
      scene.setDemoTime(demo.demoTime);
      if (demo.demoTime >= dur - 1e-6) {
        demo.finished = true;
        paused = true;
        updatePlaybackUI();
        toast('演示结束 · 点击重播，或按「重置」返回自由操控', 3000);
      }
    }
  } else if (!paused) {
    scene.advanceInteractive(dt * speed);
  }
  if (audio && audio.ctx) {
    if (currentSceneId === 'tank' && scene && !scene.silent) {
      const freq = scene.runMode === 'tank-full' ? 0.95 : scene.waveFreqSlider;
      audio.setWaveAmbience(scene.waveAmp, freq, scene.waveAmp > 0.015);
    } else {
      audio.setWaveAmbience(0, 0.9, false);
    }
  }
  uiClock += dt;
  if (uiClock > 0.22) { uiClock = 0; updateDynamicUI(); }
  renderNow();
}

// ---------------------------------------------------------------------------
//  Deterministic video export interface
// ---------------------------------------------------------------------------
function presentFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

async function exportBegin(runId, options = {}) {
  await readyPromise;
  if (!RUN_INFO[runId]) throw new Error('Unknown runId: ' + runId);
  let fps = options && options.fps !== undefined ? Number(options.fps) : 30;
  if (!Number.isFinite(fps) || fps < 1) throw new Error('fps must be a positive integer');
  fps = Math.max(1, Math.floor(fps));
  if (exporting) exportEnd();
  if (audio) { audio.setWaveAmbience(0, 0.9, false); }
  exporting = true;
  demo.runId = null; demo.finished = false; demo.demoTime = 0;
  paused = false;
  document.body.classList.add('exporting');
  const info = RUN_INFO[runId];
  const sceneId = info.scene;
  currentSceneId = sceneId;
  scene = scenes[sceneId];
  applySceneUI(sceneId);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  onResize();
  scene.silent = true;
  scene.prepareRun(runId);
  scene.setDemoTime(0);
  renderNow();
  await device.queue.onSubmittedWorkDone();
  await presentFrame();
  const frames = Math.round(info.duration * fps);
  exportSession = { runId, fps, frames, duration: info.duration, nextFrame: 0, sceneId };
  // return a plain object as specified
  return { frames };
}

async function exportFrame(i) {
  if (!exporting || !exportSession) throw new Error('videoExport.begin() must be called first');
  if (!Number.isFinite(Number(i))) throw new Error('frame index must be a number');
  const idx = Math.floor(Number(i));
  if (idx < 0 || idx >= exportSession.frames) throw new Error(`frame index ${i} out of range 0..${exportSession.frames - 1}`);
  const sc = scenes[exportSession.sceneId];
  if (idx < exportSession.nextFrame) {
    // seeking backwards: restore initial state and march forward deterministically
    sc.prepareRun(exportSession.runId);
    sc.setDemoTime(0);
    exportSession.nextFrame = 0;
  }
  sc.setDemoTime(idx / exportSession.fps);
  renderNow();
  await device.queue.onSubmittedWorkDone();
  await presentFrame();
  exportSession.nextFrame = idx + 1;
}

function exportEnd() {
  if (!exporting) return;
  const sess = exportSession;
  const sc = sess ? scenes[sess.sceneId] : scene;
  if (sess) {
    sc.endRun();
    sc.silent = false;
  }
  exporting = false;
  exportSession = null;
  document.body.classList.remove('exporting');
  if (sess) {
    currentSceneId = sess.sceneId;
    scene = sc;
    applySceneUI(sess.sceneId);
    sc.resetInteractive();
    demo.runId = null; demo.finished = false; demo.demoTime = 0;
    paused = false; speed = 1;
  }
  onResize();
  updateAllUI();
  renderNow();
  // ensure the restored interactive frame is visible
  lastFrameTime = performance.now();
  toast('已返回可操作状态');
}

window.videoExport = {
  runs: [...RUN_ORDER],
  begin: exportBegin,
  frame: exportFrame,
  end: exportEnd,
};

boot();
