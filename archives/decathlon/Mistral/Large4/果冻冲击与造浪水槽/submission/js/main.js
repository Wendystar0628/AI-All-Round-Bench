// ============================================================================
// 主控：场景切换、UI、实时循环、四段演示、window.videoExport 逐帧导出
// ============================================================================
import * as THREE from '../lib/three.module.js';
import { createRenderer, makeEnvironment, CameraRig, onResize } from './common.js';
import { FluidSim } from './fluid.js';
import { TankScene, GROUP_NAMES } from './tank.js';
import { StageScene } from './stage.js';
import { Sfx } from './audio.js';
import { DEMOS, timeScaleAt, cameraAt } from './demos.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const renderer = createRenderer(canvas);
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.05, 60);
const rig = new CameraRig(camera, canvas);
const sfx = new Sfx();

const state = {
  scene: 'jelly',
  exporting: false,
  paused: false,
  slow: false,
  demo: null,
  demoT: 0,
  exportFps: 60,
  exportFrames: 0,
  exportFrame: -1,
  busy: false,
  lastTs: 0
};

let stage = null, tank = null, fluid = null;
const ctx = { get stage() { return stage; }, get tank() { return tank; } };

// ---------- 启动 ----------
async function boot() {
  window.__boot = 'start';
  $('loadingText').textContent = '正在初始化 WebGPU 流体…';
  fluid = await FluidSim.create({ cellSize: 0.034, waterLevel: 0.55 });
  window.__boot = 'fluid-ok';
  stage = new StageScene();
  tank = new TankScene(fluid, {});
  tank.bind(renderer, camera);
  makeEnvironment(renderer, stage.scene);
  makeEnvironment(renderer, tank.scene);
  onResize(() => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    const sz = new THREE.Vector2();
    renderer.getDrawingBufferSize(sz);
    tank.water.setSize(sz.x, sz.y);
  });
  const sz = new THREE.Vector2();
  renderer.getDrawingBufferSize(sz);
  tank.water.setSize(sz.x, sz.y);
  wireUI();
  installExport();
  window.__app = { stage, tank, renderer, camera, state, fluid, switchScene, get scene() { return state.scene; } };
  $('loading').classList.add('done');
  requestAnimationFrame(loop);
}

// ---------- 推进 ----------
function stepScene(name, dt) {
  if (name === 'jelly') return stage.step(dt);
  return tank.step(dt);
}

async function advance(dt) {
  if (state.demo) {
    const demo = state.demo;
    const q = dt;
    const scale = timeScaleAt(demo, state.demoT + q / 2);
    const t0 = state.demoT;
    state.demoT = t0 + q;
    for (const e of demo.events) {
      if (!e.fired && e.t <= state.demoT && e.t > t0 - 1e-9) { e.fired = true; e.fn(ctx); }
    }
    const ev = await stepScene(demo.scene, q * scale);
    playEvents(ev);
  } else {
    const ev = await stepScene(state.scene, dt);
    playEvents(ev);
  }
}

function playEvents(events) {
  if (!events || state.exporting) return;
  for (const e of events) {
    if (e.type === 'thud') sfx.thud(e.strength);
    else if (e.type === 'crack') sfx.crack();
    else if (e.type === 'clack') sfx.clack(e.strength);
    else if (e.type === 'splash') sfx.splash(e.strength);
    else if (e.type === 'wave') sfx.setWaveLevel(e.level / 6);
  }
}

function renderNow() {
  rig.update();
  if (state.demo) {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    cameraAt(state.demo, state.demoT, out);
    rig.setPose(out.pos, out.target);
    rig.update();
  }
  if (state.scene === 'jelly') stage.render(renderer, camera);
  else tank.render(renderer, camera, state.demo ? state.demoT : tank.time);
}

async function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.033, state.lastTs ? (ts - state.lastTs) / 1000 : 0.016);
  state.lastTs = ts;
  if (state.paused || state.exporting) { renderNow(); return; }
  if (state.busy) { renderNow(); return; }
  state.busy = true;
  try {
    const scale = state.slow ? 0.25 : 1;
    await advance(dt * scale);
    if (state.demo && state.demoT >= state.demo.duration) {
      // 演示播完停在末帧
      state.paused = true;
      $('btnPlay').textContent = '▶ 继续';
    }
  } catch (err) {
    console.error(err);
  }
  state.busy = false;
  renderNow();
}

// ---------- UI ----------
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 1600);
}

function switchScene(name) {
  state.scene = name;
  document.querySelectorAll('#sceneTabs .tab').forEach(b => b.classList.toggle('active', b.dataset.scene === name));
  $('pane-jelly').classList.toggle('hidden', name !== 'jelly');
  $('pane-tank').classList.toggle('hidden', name !== 'tank');
  if (name === 'jelly') { rig.auto = null; rig.sph.set(4.0, 1.15, 0.85); rig.target.set(0, 0.35, 0); }
  else { rig.auto = null; rig.sph.set(4.6, 1.2, 0.0); rig.target.set(0, 0.5, 0); }
}

function wireUI() {
  document.querySelectorAll('#sceneTabs .tab').forEach(b =>
    b.addEventListener('click', () => { sfx.ensure(); switchScene(b.dataset.scene); }));
  // 通用
  $('btnPlay').addEventListener('click', () => {
    sfx.ensure();
    state.paused = !state.paused;
    $('btnPlay').textContent = state.paused ? '▶ 继续' : '⏸ 暂停';
  });
  $('btnSlow').addEventListener('click', () => {
    state.slow = !state.slow;
    $('btnSlow').classList.toggle('on', state.slow);
  });
  $('btnRerun').addEventListener('click', () => {
    if (state.demo) { runDemo(state.demo.id, true); return; }
    if (state.scene === 'jelly') { stage.reset(); toast('果冻场景已重置'); }
    else { tank.reset(); toast('水槽已重置'); }
    state.paused = false; $('btnPlay').textContent = '⏸ 暂停';
  });
  $('btnSound').addEventListener('click', () => {
    sfx.ensure();
    sfx.setEnabled(!sfx.enabled);
    $('btnSound').classList.toggle('off', !sfx.enabled);
    $('btnSound').textContent = sfx.enabled ? '🔊 音效' : '🔇 静音';
  });
  // 场景一
  $('btnCenter').addEventListener('click', () => { sfx.ensure(); stage.impactCenter(); });
  $('btnOffset').addEventListener('click', () => { sfx.ensure(); stage.impactOffset(); });
  $('btnMulti').addEventListener('click', () => { sfx.ensure(); stage.impactMulti(); });
  $('btnDropBall1').addEventListener('click', () => { sfx.ensure(); stage.dropBall(); });
  $('btnResetJelly').addEventListener('click', () => { stage.reset(); toast('果冻场景已重置'); });
  const bindSlider = (sid, vid, fn) => {
    $(sid).addEventListener('input', () => {
      const v = +$(sid).value / 100;
      $(vid).textContent = $(sid).value;
      fn(v);
    });
  };
  bindSlider('s-soft', 'v-soft', v => stage.setSoft(v));
  bindSlider('s-tough', 'v-tough', v => stage.setTough(v));
  bindSlider('s-mass', 'v-mass', v => stage.setMass(v));
  bindSlider('s-height', 'v-height', v => stage.setHeight(v));
  // 场景二
  $('btnDropBalls').addEventListener('click', () => { sfx.ensure(); tank.dropBalls(); toast('小球已入水'); });
  $('btnWave').addEventListener('click', () => {
    sfx.ensure();
    const on = !tank.wave.on;
    tank.setWaveOn(on);
    $('btnWave').classList.toggle('on', on);
    $('btnWave').textContent = on ? '停止造浪' : '开始造浪';
    sfx.setWaveLevel(0);
  });
  $('btnResetTank').addEventListener('click', () => {
    tank.reset(); $('btnWave').classList.remove('on'); $('btnWave').textContent = '开始造浪';
    toast('水槽已重置');
  });
  bindSlider('s-wamp', 'v-wamp', v => tank.setWaveAmp(v));
  bindSlider('s-wfreq', 'v-wfreq', v => tank.setWaveFreq(v));
  for (let g = 0; g < 4; g++) {
    bindSlider('s-d' + g, 'v-d' + g, v => tank.setDensity(g, 400 + v * 14));
  }
  // 演示按钮
  document.querySelectorAll('.demo').forEach(b =>
    b.addEventListener('click', () => { sfx.ensure(); runDemo(b.dataset.run, false); }));
  // 首次点击解锁音频
  window.addEventListener('pointerdown', () => sfx.ensure(), { once: true });
}

function runDemo(id, replay) {
  const demo = DEMOS.find(d => d.id === id);
  if (!demo) return;
  for (const e of demo.events) e.fired = false;
  state.demo = demo;
  state.demoT = 0;
  state.paused = false;
  $('btnPlay').textContent = '⏸ 暂停';
  switchScene(demo.scene);
  demo.setup(ctx);
  toast('演示：' + ({ 'jelly-center': '正中单击', 'jelly-multi': '连击', 'jelly-offset': '偏击', 'tank-full': '风浪' })[id]);
}

// ---------- 导出接口 ----------
function installExport() {
  const api = {
    runs: ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'],
    async begin(runId, opts = {}) {
      const fps = Math.max(1, Math.floor(opts.fps || 60));
      const demo = DEMOS.find(d => d.id === runId);
      if (!demo) throw new Error('未知演示: ' + runId);
      state.exporting = true;
      state.paused = false;
      document.body.classList.add('exporting');
      for (const e of demo.events) e.fired = false;
      state.demo = demo;
      state.demoT = 0;
      state.exportFps = fps;
      state.exportFrame = -1;
      switchScene(demo.scene);
      demo.setup(ctx);
      state.exportFrames = Math.max(1, Math.round(demo.duration * fps));
      await renderExportFrame();
      return { frames: state.exportFrames };
    },
    async frame(i) {
      if (!state.exporting || !state.demo) throw new Error('请先调用 begin');
      const target = i / state.exportFps;
      let guard = 0;
      while (state.demoT < target - 1e-9 && guard++ < 100000) {
        const q = Math.min(1 / 240, target - state.demoT);
        const demo = state.demo;
        const scale = timeScaleAt(demo, state.demoT + q / 2);
        const t0 = state.demoT;
        state.demoT = t0 + q;
        for (const e of demo.events) {
          if (!e.fired && e.t <= state.demoT && e.t > t0 - 1e-9) { e.fired = true; e.fn(ctx); }
        }
        await stepScene(demo.scene, q * scale);
      }
      state.demoT = Math.max(state.demoT, target);
      state.exportFrame = i;
      await renderExportFrame();
    },
    end() {
      state.exporting = false;
      state.demo = null;
      document.body.classList.remove('exporting');
      state.paused = false;
    }
  };
  window.videoExport = api;
}

async function renderExportFrame() {
  renderNow();
  // 等待两个 rAF，确保画面已提交给合成器
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}

boot().catch(err => {
  console.error(err);
  $('loadingText').textContent = '初始化失败：' + (err.stack || err.message);
});
