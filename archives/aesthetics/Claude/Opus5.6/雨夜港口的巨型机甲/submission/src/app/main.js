// 入口：载入 → 实时观看；window.videoExport 供逐帧导出
import { createStage } from './stage.js';
import { buildField, makeResolver } from './field.js';
import { Rig } from './rig.js';
import { createNav } from './nav.js';
import { createTour } from './tour.js';
import { setSchedule } from '../env/world.js';
import { createLiveAudio, loadBank, renderTour } from '../audio/engine.js';

const canvas = document.getElementById('scene'), bar = document.querySelector('#load b'), root = document.body;
const show = m => { const p = document.createElement('p'); p.id = 'fail'; p.textContent = m; root.appendChild(p); };
let S = null, rig = null, tour = null, mode = 'load', t = 0, audio = null, raf = 0, last = 0;

// —— 实时循环 ——
let scale = 1, cap = 1, ema = 16, calm = 0, hold = 0;
const MAXPX = 2560 * 1440;
function liveSize() { const d = Math.min(window.devicePixelRatio || 1, 2), w = innerWidth * d, h = innerHeight * d, k = Math.min(1, Math.sqrt(MAXPX / (w * h))) * scale; return [Math.max(320, Math.round(w * k)), Math.max(180, Math.round(h * k))]; }
/** 帧耗时偏高就降一点渲染分辨率，长时间平稳再升回来 */
function adapt(ms) {
  if (ms > 250) return; ema += (ms - ema) * .06; if (--hold > 0) return;
  if (ema > 23 && scale > .5) { cap = Math.min(cap, scale); scale = Math.max(.5, scale * .86); hold = 50; ema = 16; calm = 0; } else if (ema < 17.6) { if (++calm > 420 && scale < Math.min(1, cap * .97)) { scale = Math.min(1, scale * 1.08); hold = 60; calm = 0; } } else calm = 0;
}
function draw(time, cam, w, h, o) { if (canvas.width !== w || canvas.height !== h) S.R.setSize(w, h, false); S.draw(time, cam, { w, h, ...o }); }
function loop(now) {
  raf = requestAnimationFrame(loop); if (mode !== 'live') return; const ms = now - last, dt = Math.min(.1, Math.max(0, ms / 1000)); last = now; adapt(ms); t += dt;
  const [w, h] = liveSize(), cam = rig.update(dt, t); rig.aspect(w, h); S.P.fade = Math.min(1, S.P.fade + dt / 1.5); draw(t, cam, w, h, { live: true }); S.P.present((t * 60 | 0) % 997); audio?.update(t, cam);
}
const wake = () => { if (!audio && mode === 'live') { audio = createLiveAudio(); audio.start(t); } };
for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake, { passive: true });
document.addEventListener('visibilitychange', () => { audio?.pause(document.hidden || mode !== 'live'); last = performance.now(); });

const ready = (async () => {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('这台电脑的浏览器没有开启 WebGL 2，无法显示这件作品。请更新浏览器或打开硬件加速。');
  S = await createStage(canvas, p => { bar.style.transform = `scaleX(${p * .94})`; }); rig = new Rig(makeResolver(buildField(S.mech.body.pos, S.mech.geo.main.index.array))); rig.bind(canvas); createNav(rig); tour = createTour(S);
  const [w, h] = liveSize(); t = 1; rig.aspect(w, h); draw(t, rig.update(0, t), w, h, {}); bar.style.transform = 'scaleX(1)'; await new Promise(r => setTimeout(r, 60)); S.P.fade = 0; root.classList.add('ready'); mode = 'live'; last = performance.now(); raf = requestAnimationFrame(loop); loadBank(); if (navigator.userActivation?.hasBeenActive) wake();
})();
ready.catch(e => { console.error(e); show(/[\u4e00-\u9fa5]/.test(e.message) ? e.message : '作品没有载入成功。请刷新页面重试；如果直接双击打开了文件，请改用本地网页服务器打开。'); });

// —— 逐帧导出 ——
let fps = 60, frames = 0;
const exportSize = () => { const d = window.devicePixelRatio || 1; let w = Math.round(innerWidth * d), h = Math.round(innerHeight * d); const k = Math.min(1, 3840 / w, 2160 / h); return [Math.round(w * k), Math.round(h * k)]; };
const painted = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 40); });
window.videoExport = {
  runs: ['tour'],
  async begin(name, o = {}) {
    if (name !== 'tour') throw new Error(`没有名为 ${name} 的片段，可用：tour`); await ready; fps = +o.fps || 60; mode = 'export'; audio?.pause(true); root.classList.add('export'); setSchedule(tour.schedule); S.P.fade = 1; frames = Math.round(tour.length * fps); await this.frame(0); return { frames };
  },
  async frame(i) {
    if (mode !== 'export') throw new Error('请先调用 begin'); const k = Math.min(frames - 1, Math.max(0, Math.round(i))), time = k / fps, [w, h] = exportSize(); const cam = tour.camera(time, w / h); S.P.fade = tour.fade(time); draw(time, cam, w, h, {}); S.P.present(k % 997); const gl = S.R.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); await painted();
  },
  async audio() { await ready; return renderTour(tour); },
  end() { if (mode !== 'export') return; setSchedule(null); root.classList.remove('export'); S.P.fade = 0; mode = 'live'; last = performance.now(); audio?.pause(false); audio?.resync(t); },
};
