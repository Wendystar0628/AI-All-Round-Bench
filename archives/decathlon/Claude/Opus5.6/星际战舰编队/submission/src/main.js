// 入口：生成模型 → 自动循环播放；window.videoExport 提供确定性逐帧导出
import { Renderer } from './render/renderer.js';
import { generate } from './render/loader.js';
import { MODELS } from './models/index.js';
import { sceneAt } from './show/scene.js';
import { inShot } from './show/camera.js';
import { T } from './show/timeline.js';
const canvas = document.getElementById('c'), RUNS = { tour: [0, T] }, SHUTTER = 1 / 110;
let R = null, exporting = false, run = null, raf = 0, base = 0, q = 4, slow = 0, fast = 0, last = 0;
const size = () => { const d = window.devicePixelRatio || 1; let w = Math.max(2, Math.round(innerWidth * d)), h = Math.max(2, Math.round(innerHeight * d)); const k = Math.min(1, 3840 / w, 2160 / h); return [Math.round(w * k), Math.round(h * k)]; };
const ready = (async () => { R = new Renderer(canvas); await generate(Object.keys(MODELS), (n, d, p) => R.addModel(n, d, p)); base = performance.now(); last = base; raf = requestAnimationFrame(tick); })();
ready.catch(e => { console.error(e); });
// 导出时子采样数固定：分辨率越高，单像素所需采样越少
const exportSamples = () => { const n = R.W * R.H; return n > 5e6 ? 6 : n > 2.6e6 ? 8 : 10; };
function draw(t, samples) { const [w, h] = size(); R.resize(w, h); R.render(u => sceneAt(inShot(u, t)), t, samples, SHUTTER); }
function tick(now) {
  if (exporting) return; raf = requestAnimationFrame(tick);
  const dt = now - last; last = now; if (dt > 24) { slow++; fast = 0; } else { fast++; slow = Math.max(0, slow - 1); } // 实时播放按机器负载调整子采样
  if (slow > 10 && q > 1) { q = Math.max(1, q >> 1); slow = 0; } else if (fast > 240 && q < 8 && dt < 17.5) { q *= 2; fast = -600; }
  draw(((now - base) / 1000) % T, q);
}
window.videoExport = {
  runs: Object.keys(RUNS),
  async begin(id, { fps } = {}) { await ready; if (!(id in RUNS)) throw new Error('未知分块 ' + id); exporting = true; cancelAnimationFrame(raf); const f = fps > 0 ? fps : 60, [a, b] = RUNS[id]; run = { a, b, fps: f, frames: Math.round((b - a) * f) }; draw(a, exportSamples()); R.gl.finish(); return { frames: run.frames }; },
  async frame(i) { if (!run) throw new Error('请先调用 begin'); draw(run.a + i / run.fps, exportSamples()); R.gl.finish(); await new Promise(r => { let d = 0; const k = () => { if (!d) { d = 1; r(); } }; requestAnimationFrame(k); setTimeout(k, 60); }); },
  end() { if (!exporting) return; const t = run ? 0 : 0; exporting = false; run = null; base = performance.now() - t * 1000; last = performance.now(); raf = requestAnimationFrame(tick); },
};
window.__show = { ready, get R() { return R; }, T, sceneAt, draw(t, n = 6, dbg) { exporting = true; const [w, h] = size(); R.resize(w, h); R.render(u => sceneAt(inShot(u, t)), t, n, SHUTTER, dbg); R.gl.finish(); } };
