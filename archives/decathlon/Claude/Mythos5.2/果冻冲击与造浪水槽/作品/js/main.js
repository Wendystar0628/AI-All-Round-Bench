import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { JellyScene } from './jelly/jellyScene.js';
import { DEMOS } from './demos.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
view.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.03, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.49;

const app = { renderer, camera, controls, sound: new Sound() };
window.app = app;

const state = {
  key: 'jelly', paused: false, slow: false,
  demo: null,       // { def, vt }
  lastRun: null,    // { type: 'demo'|'trigger', id }
  exporting: false,
  busy: false,
};

const scenes = { jelly: new JellyScene(app), tank: null };
app.scenes = scenes;
let tankPromise = null;
function loadTank() {
  if (!tankPromise) {
    tankPromise = import('./tank/tankScene.js').then(async (m) => {
      const t = await m.TankScene.create(app);
      scenes.tank = t;
      buildGroupSliders(t);
      return t;
    }).catch((e) => { console.error(e); $('#tankInfo').textContent = '水槽初始化失败：' + e.message; throw e; });
  }
  return tankPromise;
}

function setCameraHome(sc) {
  camera.position.copy(sc.home.pos);
  controls.target.copy(sc.home.target);
  camera.fov = sc.home.fov || 36; camera.updateProjectionMatrix();
  controls.update();
}

async function switchScene(key) {
  state.key = key;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === key));
  document.querySelectorAll('#panel section').forEach((s) => (s.hidden = s.dataset.for !== key));
  state.demo = null;
  if (key === 'tank') {
    if (!scenes.tank) {
      showLoading('正在初始化 WebGPU 水体求解器…');
      try { await loadTank(); } catch (e) { showLoading('WebGPU 初始化失败：' + e.message); return; }
      hideLoading();
    }
  }
  setCameraHome(scenes[key]);
}

function showLoading(msg) { $('#loading').classList.remove('hide'); $('#loadMsg').textContent = msg; }
function hideLoading() { $('#loading').classList.add('hide'); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('show'), 1600); }

// ---------- 界面 ----------
const pendingTank = {};
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchScene(b.dataset.scene)));
const FMT = {
  soft: (v) => (v < 0.85 ? '偏硬 ' : v > 1.2 ? '偏软 ' : '适中 ') + '×' + v.toFixed(2),
  tough: (v) => (v < 0.8 ? '易碎 ' : v > 1.3 ? '结实 ' : '一般 ') + '×' + v.toFixed(2),
  kg: (v) => v.toFixed(1) + ' kg', m: (v) => v.toFixed(2) + ' m', cm: (v) => (v * 100).toFixed(1) + ' cm', hz: (v) => v.toFixed(2) + ' Hz',
  dens: (v) => v.toFixed(2) + (v < 0.97 ? ' 上浮' : v > 1.03 ? ' 下沉' : ' 悬浮'),
};
function bindSlider(el, onChange) {
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = el.dataset.min; inp.max = el.dataset.max; inp.step = el.dataset.step; inp.value = el.dataset.val;
  const lab = el.querySelector('label');
  const b = document.createElement('b'); lab.appendChild(b);
  const upd = () => { const v = parseFloat(inp.value); b.textContent = FMT[el.dataset.fmt](v); onChange(v); };
  inp.addEventListener('input', upd);
  el.appendChild(inp);
  upd();
  el._set = (v) => { inp.value = v; b.textContent = FMT[el.dataset.fmt](v); };
  return inp;
}
document.querySelectorAll('section[data-for="jelly"] .slider').forEach((el) => bindSlider(el, (v) => {
  const sc = scenes.jelly; sc.params[el.dataset.key] = v;
  if (el.dataset.key === 'softness' || el.dataset.key === 'toughness') sc.applyMaterial();
}));
document.querySelectorAll('section[data-for="tank"] .slider').forEach((el) => bindSlider(el, (v) => {
  const sc = scenes.tank; if (sc) sc.setWave(el.dataset.key, v); else pendingTank[el.dataset.key] = v;
}));
function buildGroupSliders(t) {
  const box = $('#groupSliders'); box.innerHTML = '';
  t.groups.forEach((g, i) => {
    const el = document.createElement('div');
    el.className = 'slider gslider';
    Object.assign(el.dataset, { min: 0.2, max: 3.0, step: 0.01, val: g.density, fmt: 'dens' });
    el.innerHTML = `<label><span><span class="sw" style="background:${g.color}"></span>${g.name}</span></label>`;
    box.appendChild(el);
    bindSlider(el, (v) => t.setGroupDensity(i, v));
    g.slider = el;
  });
  for (const k in pendingTank) t.setWave(k, pendingTank[k]);
}
function segGroup(id, cb) {
  const el = $(id);
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    cb(b.dataset.v);
  }));
}
segGroup('#jTarget', (v) => (scenes.jelly.params.target = +v));
segGroup('#jKind', (v) => (scenes.jelly.params.kind = v));

document.querySelectorAll('.act').forEach((b) => b.addEventListener('click', () => doAction(b.dataset.act)));
function doAction(act, rerun = false) {
  const sc = scenes[state.key]; if (!sc) return;
  state.demo = null;
  if (!rerun) state.lastRun = { type: 'trigger', id: act, scene: state.key };
  if (state.key === 'jelly') sc.trigger(act);
  else sc.action(act);
  state.paused = false; updateTransport();
}
document.querySelectorAll('.demo').forEach((b) => b.addEventListener('click', () => startDemo(b.dataset.run)));
async function startDemo(id) {
  const def = DEMOS[id];
  if (state.key !== def.scene) await switchScene(def.scene);
  const sc = scenes[def.scene];
  if (!sc) return;
  await prepareDemo(def, sc);
  state.demo = { def, vt: 0 };
  state.lastRun = { type: 'demo', id, scene: def.scene };
  state.paused = false; updateTransport();
  toast('演示：' + def.title);
}
async function prepareDemo(def, sc) {
  if (sc.awaitIdle) await sc.awaitIdle();
  def.setup(sc);
  if (sc.flush) await sc.flush();
}

$('#bPause').addEventListener('click', () => { state.paused = !state.paused; updateTransport(); });
$('#bSlow').addEventListener('click', () => { state.slow = !state.slow; updateTransport(); });
$('#bReset').addEventListener('click', () => resetScene());
$('#bRerun').addEventListener('click', () => rerun());
$('#bSound').addEventListener('click', () => { app.sound.setEnabled(!app.sound.enabled); updateTransport(); });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { state.paused = !state.paused; updateTransport(); e.preventDefault(); }
  else if (e.code === 'KeyS') { state.slow = !state.slow; updateTransport(); }
  else if (e.code === 'KeyR') resetScene();
  else if (e.code === 'Enter') rerun();
  else if (e.code === 'Digit1') switchScene('jelly');
  else if (e.code === 'Digit2') switchScene('tank');
});
async function resetScene() {
  const sc = scenes[state.key]; if (!sc) return;
  state.demo = null;
  if (sc.awaitIdle) await sc.awaitIdle();
  sc.reset();
  if (sc.flush) await sc.flush();
  toast('已重置');
}
async function rerun() {
  const r = state.lastRun;
  if (!r) { toast('还没有可重新运行的内容'); return; }
  if (r.scene !== state.key) await switchScene(r.scene);
  if (r.type === 'demo') return startDemo(r.id);
  const sc = scenes[state.key];
  if (sc.awaitIdle) await sc.awaitIdle();
  sc.reset();
  if (sc.flush) await sc.flush();
  if (state.key === 'tank' && r.id !== 'release') sc.action('release');
  doAction(r.id, true);
  toast('重新运行');
}
function updateTransport() {
  $('#bPause').textContent = state.paused ? '继续' : '暂停';
  $('#bPause').classList.toggle('active', state.paused);
  $('#bSlow').classList.toggle('active', state.slow);
  $('#bSlow').textContent = state.slow ? '慢放 ×0.25' : '慢放';
  $('#bSound').textContent = app.sound.enabled ? '音效：开' : '音效：关';
  $('#bSound').classList.toggle('on', app.sound.enabled);
}

// ---------- 尺寸 ----------
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  for (const k in scenes) if (scenes[k] && scenes[k].setSize) scenes[k].setSize(renderer);
}
window.addEventListener('resize', onResize);

// ---------- 渲染与事件 ----------
function applyDemoCamera(def, vt, simT, sc) {
  const camFn = def.camera || sc.demoCamera.bind(sc);
  const c = camFn(vt, simT, sc);
  camera.position.set(c.pos.x, c.pos.y, c.pos.z);
  camera.lookAt(c.target.x, c.target.y, c.target.z);
  controls.target.set(c.target.x, c.target.y, c.target.z);
  if (c.fov && Math.abs(camera.fov - c.fov) > 1e-3) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
}

function handleEvents(sc) {
  const evs = sc.drainEvents();
  if (state.exporting) return;
  const snd = app.sound;
  for (const e of evs) {
    const pan = e.pos ? Math.max(-1, Math.min(1, (e.pos[0] - camera.position.x) * 0.8)) : 0;
    if (e.type === 'jellyHit') snd.play('jellyHit', e.strength / 8, pan);
    else if (e.type === 'rebound') snd.play('rebound', e.strength / 2.5, pan, { gap: 0.15 });
    else if (e.type === 'crack') snd.play('crack', 1, pan, { gap: 0.12 });
    else if (e.type === 'tableHit') snd.play('tableHit', e.strength / 5, pan, { gap: 0.08 });
    else if (e.type === 'ballHit') snd.play('ballHit', e.strength / 2, pan, { stone: e.kinds && e.kinds.includes('stone') });
    else if (e.type === 'rimHit') snd.play('rimHit', e.strength / 3, pan);
    else if (e.type === 'splash') snd.play('splash', e.strength, pan, { gap: 0.03 });
    else if (e.type === 'clack') snd.play('clack', e.strength, pan);
  }
  if (sc.ambient) { const a = sc.ambient(); snd.setAmbient(a.motor, a.surf); }
  else snd.setAmbient(0, 0);
}

let last = performance.now();
let fpsAcc = 0, fpsN = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (state.exporting) { last = now; return; }
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++;
  const sc = scenes[state.key];
  if (!sc) return;
  const rate = state.slow ? 0.25 : 1;
  if (!state.paused) {
    if (state.demo) {
      const d = state.demo;
      if (!sc.isBusy || !sc.isBusy()) {
        d.vt = Math.min(d.def.duration, d.vt + dt * rate);
        const simT = d.def.timeline.simAt(d.vt);
        sc.requestAdvance ? sc.requestAdvance(simT) : sc.advanceTo(simT);
      }
    } else {
      if (sc.requestAdvance) { if (!sc.isBusy()) sc.requestAdvance(sc.time + Math.min(dt, 1 / 30) * rate); }
      else sc.advance(dt * rate);
    }
  }
  if (state.demo) applyDemoCamera(state.demo.def, state.demo.vt, sc.time, sc);
  else controls.update();
  sc.syncVisuals();
  sc.render(renderer, camera);
  handleEvents(sc);
  $('#clock').textContent = 't = ' + sc.time.toFixed(2) + ' s';
  if (fpsAcc > 0.5) { $('#status').textContent = (fpsN / fpsAcc).toFixed(0) + ' fps' + (state.demo ? ' · ' + state.demo.def.title + ' ' + state.demo.vt.toFixed(1) + '/' + state.demo.def.duration.toFixed(1) + 's' : ''); fpsAcc = 0; fpsN = 0; }
}

// ---------- 导出接口 ----------
const nextPaint = () => new Promise((r) => { let done = false; requestAnimationFrame(() => { if (!done) { done = true; r(); } }); setTimeout(() => { if (!done) { done = true; r(); } }, 120); });
let ex = null;
window.videoExport = {
  runs: ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'],
  async begin(runId, opts = {}) {
    const def = DEMOS[runId];
    if (!def) throw new Error('未知的演示：' + runId);
    const fps = Math.max(1, Math.round(opts.fps || 30));
    state.exporting = true;
    document.body.classList.add('export');
    if (state.key !== def.scene) await switchScene(def.scene);
    if (def.scene === 'tank') await loadTank();
    const sc = scenes[def.scene];
    onResize();
    state.demo = null;
    await prepareDemo(def, sc);
    ex = { def, sc, fps, frames: Math.max(1, Math.round(def.duration * fps)) };
    return { frames: ex.frames };
  },
  async frame(i) {
    if (!ex) throw new Error('请先调用 begin');
    const { def, sc, fps } = ex;
    const vt = i / fps;
    const simT = def.timeline.simAt(vt);
    // 若要求的帧早于已推进的时刻（重取），从这一段的初态重新算到该帧
    if (ex.last != null && i < ex.last) await prepareDemo(def, sc);
    ex.last = i;
    if (sc.advanceToAsync) await sc.advanceToAsync(simT); else sc.advanceTo(simT);
    applyDemoCamera(def, vt, simT, sc);
    sc.syncVisuals();
    sc.render(renderer, camera);
    sc.drainEvents();
    await nextPaint();
    return true;
  },
  end() {
    ex = null;
    state.exporting = false;
    document.body.classList.remove('export');
    state.demo = null;
    last = performance.now();
  },
};

// ---------- 启动 ----------
setCameraHome(scenes.jelly);
updateTransport();
hideLoading();
requestAnimationFrame(loop);
// 后台预先初始化水槽
setTimeout(() => loadTank().catch(() => {}), 300);
