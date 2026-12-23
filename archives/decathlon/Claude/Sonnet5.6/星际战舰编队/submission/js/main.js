// 入口：并行构建体素造型 → 实时自动循环播放；提供确定性视频导出接口
import { Renderer } from './render/renderer.js';
import { Director } from './show/director.js';
import { DURATION } from './show/camera.js';

const canvas = document.getElementById('view');
const loading = document.getElementById('loading');
const bar = document.getElementById('bar');

const MODELS = [
  'flagship', 'ast:A', 'ast:C', 'core', 'ast:B', 'gallery', 'hangar', 'bridge', 'vanguard', 'guard',
  'ast:D1', 'ast:D2', 'ast:D3', 'rock:0', 'rock:1', 'rock:2', 'rock:3', 'rock:4', 'rock:5',
  'boat', 'turretBase', 'turretHead', 'pdHead', 'pdBase', 'missile',
  'holoGrid', 'holoFlag', 'holoGuard', 'holoVan', 'holoRock', 'holoScreen0', 'holoScreen1',
  'ring0', 'ring1', 'ring2', 'ring3', 'drone', 'claw', 'block', 'blockW', 'gate',
];

let renderer, director;
let exporting = false;
let exportFps = 60;
let raf = 0;
let startStamp = null;
let lastT = 0;
const params = new URLSearchParams(location.search);
const fixedT = params.has('t') ? parseFloat(params.get('t')) : null;

function fit() {
  const dpr = window.devicePixelRatio || 1;
  let w = Math.max(2, Math.round(window.innerWidth * dpr));
  let h = Math.max(2, Math.round(window.innerHeight * dpr));
  const k = Math.min(1, 3840 / w, 2160 / h);
  w = Math.round(w * k); h = Math.round(h * k);
  renderer.resize(w, h);
}

function draw(t) {
  fit();
  renderer.render(director.frame(t));
  lastT = t;
}

function loop(now) {
  if (exporting) return;
  if (startStamp === null) startStamp = now - (lastT || 0) * 1000;
  const t = fixedT !== null ? fixedT : (((now - startStamp) / 1000) % DURATION + DURATION) % DURATION;
  draw(t);
  raf = requestAnimationFrame(loop);
}

async function buildAll() {
  const results = {};
  const n = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 2));
  const queue = MODELS.slice();
  let done = 0;
  await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./workers/build.js', import.meta.url), { type: 'module' });
    const next = () => {
      const name = queue.shift();
      if (!name) { w.terminate(); resolve(); return; }
      w.postMessage({ id: name, name });
    };
    w.onmessage = (ev) => {
      const { name, res, error } = ev.data;
      if (error) { reject(new Error(name + ': ' + error)); return; }
      results[name] = res;
      renderer.addModel(name, res);
      if (!name.startsWith('ast:')) res.parts = null;
      done++;
      bar.style.width = ((done / MODELS.length) * 100).toFixed(1) + '%';
      next();
    };
    w.onerror = (e) => reject(new Error(e.message));
    next();
  })));
  return results;
}

const ready = (async () => {
  const t0 = performance.now();
  renderer = new Renderer(canvas);
  const built = await buildAll();
  director = new Director(renderer, built);
  fit();
  // 预热：编译着色器与上传资源，避免首帧卡顿
  for (const t of [2, 30, 38, 46, 52, 59, 72]) draw(t);
  lastT = 0;
  const stats = Object.entries(renderer.models).reduce((a, [, m]) => a + m.quads, 0);
  console.log(`build ${(performance.now() - t0).toFixed(0)} ms, ${stats} quads`);
  loading.classList.add('gone');
  if (!exporting) raf = requestAnimationFrame(loop);
})().catch((e) => {
  console.error(e);
  loading.textContent = '初始化失败：' + e.message;
  throw e;
});

const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    if (runId !== undefined && !this.runs.includes(runId)) throw new Error('unknown run ' + runId);
    exporting = true;
    cancelAnimationFrame(raf);
    await ready;
    loading.style.display = 'none';   // 不让加载遮罩的淡出进入导出帧
    cancelAnimationFrame(raf);
    exportFps = opts.fps || 60;
    draw(0);
    await nextPaint();
    return { frames: Math.round(DURATION * exportFps) };
  },
  async frame(i) {
    await ready;
    await new Promise((resolve) => requestAnimationFrame(() => { draw(i / exportFps); resolve(); }));
    await nextPaint();
  },
  end() {
    if (!exporting) return;
    exporting = false;
    startStamp = null;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  },
};

// 调试用：读取渲染统计
window.__fleet = { ready, get renderer() { return renderer; }, get director() { return director; } };
