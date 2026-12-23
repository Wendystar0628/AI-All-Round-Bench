import { THREE, U } from './core/materials.js';
import { Pipeline } from './core/pipeline.js';
import { Ctx } from './core/context.js';
import { Env } from './core/env.js';
import { buildSky } from './scene/sky.js';
import { buildTerrain } from './scene/terrain.js';
import { buildTrees } from './scene/trees.js';
import { buildStudio } from './scene/studio.js';
import { buildPictures } from './scene/pictures.js';
import { buildStarGlobe } from './scene/starglobe.js';
import { buildInterior } from './scene/interior.js';
import { buildPond } from './scene/pond.js';
import { buildGarden } from './scene/garden.js';
import { buildPorch } from './scene/porch.js';
import { buildShrine } from './scene/shrine.js';
import { buildLeaves, buildRipples } from './scene/leaves.js';
import { buildFx } from './scene/fx.js';
import { buildAnimals } from './scene/animals.js';
import { Space } from './camera/space.js';
import { Rig } from './camera/rig.js';
import { VIEWS } from './camera/views.js';
import { chart } from './ui/chart.js';
import { Governor } from './core/governor.js';
import { tourAt, stage, strike, DURATION, SHOTS } from './camera/tour.js';
import { SHISHI } from './scene/garden.js';

const canvas = document.getElementById('view'), Q = new URLSearchParams(location.search), dev = Q.has('dev');
const pipe = new Pipeline(canvas, Q.has('lite') ? { shadow: 2048, msaa: 2 } : {}), ctx = new Ctx(pipe), env = new Env();
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 260);
const log = [];
const step = async (name, fn) => { const a = performance.now(); await fn(); log.push([name, Math.round(performance.now() - a)]); };

const ready = (async () => {
  await new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 80); }); // 先让页面画出第一帧
  await step('sky', () => buildSky(ctx.scene));
  await step('terrain', () => buildTerrain(ctx));
  await step('trees', () => buildTrees(ctx));
  await step('pictures', () => buildPictures(ctx.atlas));
  await step('studio', () => buildStudio(ctx));
  await step('globe', () => buildStarGlobe(ctx));
  await step('interior', () => buildInterior(ctx));
  await step('pond', () => buildPond(ctx));
  await step('garden', () => buildGarden(ctx));
  await step('porch', () => buildPorch(ctx));
  await step('shrine', () => buildShrine(ctx));
  await step('flush', () => { ctx.flush(); U.uAtlas.value = ctx.atlas.texture(); });
  await step('leaves', () => buildLeaves(ctx));
  await step('animals', () => { buildAnimals(ctx); buildRipples(ctx); });
  await step('fx', () => { buildFx(ctx); pipe.collect(); });
  pipe.fitSun([[-12, -1, -12], [12, -1, -12], [-12, -1, 12], [12, -1, 12], [-12, 7, -12], [12, 9.8, -12], [-4, 11.6, -9], [3.4, 11.6, -3], [12, 4, 12], [-12, 4, 12]]);
})();

function draw(t, samples = 1) { env.set(t); for (const f of ctx.anim) f(t, env, cam); pipe.render(cam, samples); }
function aim(v) { cam.position.set(...v.pos); cam.up.set(0, 1, 0); cam.fov = v.fov || 30; cam.near = v.near || 0.06; cam.lookAt(...v.look); }

// ---- 互动：观景点、拖拽与切换 ----
let live = null;
const begin = ready.then(async () => {
  await step('shaders', () => pipe.warm(cam));
  const space = new Space(ctx), rig = new Rig(cam, canvas, space, VIEWS), ui = chart(VIEWS, (i) => rig.go(i)), res = new Governor(pipe.r.getContext()); let T = 0, last = 0;
  rig.onview = (i) => ui.set(i); ui.set(0, true);
  addEventListener('keydown', (e) => {
    if (!live.on || e.ctrlKey || e.altKey || e.metaKey) return; const n = VIEWS.length, k = e.key, i = k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' ? rig.i + 1 : k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' ? rig.i - 1 : k === 'Home' || k === 'Escape' ? 0 : /^[1-9]$/.test(k) ? +k - 1 : k === '0' ? 9 : null;
    if (i !== null) { e.preventDefault(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); rig.go((i + n) % n); }
  });
  live = { on: !dev, rig, ui, space, res, get t() { return T; }, set t(v) { T = v; }, step(dt) { T += dt; env.mode = 'live'; pipe.resize(Math.round(innerWidth * devicePixelRatio * res.k), Math.round(innerHeight * devicePixelRatio * res.k)); rig.update(dt); res.begin(); draw(T); res.end(); } };
  const loop = (now) => { requestAnimationFrame(loop); const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; if (live.on) live.step(dt); };
  if (!dev) live.step(0); canvas.classList.add('on'); document.getElementById('dawn').classList.add('off'); requestAnimationFrame((n) => { last = n; loop(n); }); return live;
});
begin.catch((e) => console.error(e));

// ---- 逐帧导出：时间只由 frame(i) 推进 ----
const painted = () => new Promise((r) => { let n = 0; const go = () => { if (++n === 2) r(); else requestAnimationFrame(go); }; requestAnimationFrame(go); setTimeout(r, 120); });
const outSize = () => { const w = innerWidth * devicePixelRatio, h = innerHeight * devicePixelRatio, k = Math.min(1, 3840 / Math.max(w, h), 2160 / Math.min(w, h)); return [Math.round(w * k), Math.round(h * k)]; };
let run = null;
function tourFrame(t, samples) { const q = tourAt(t), a = pipe.w / pipe.h, f = Math.tan((q.fov * Math.PI) / 360); aim({ pos: q.pos, look: q.look, fov: a < 16 / 9 ? (Math.atan((f * 16) / 9 / a) * 360) / Math.PI : q.fov }); draw(t, samples); return q; }
window.videoExport = {
  runs: ['tour'],
  async begin(name, { fps = 60 } = {}) {
    if (name !== 'tour') throw new Error('没有这一段：' + name); await begin; live.on = false; document.body.classList.add('exporting'); run = { fps, frames: Math.round(DURATION * fps) }; stage(ctx, env, SHISHI);
    pipe.resize(...outSize()); tourFrame(0, 4); await painted(); return { frames: run.frames };
  },
  async frame(i) { if (!run) throw new Error('请先调用 begin'); pipe.resize(...outSize()); tourFrame(Math.max(0, Math.min(run.frames - 1, i)) / run.fps, 4); await painted(); },
  end() { if (!run) return; run = null; strike(ctx, env, SHISHI); document.body.classList.remove('exporting'); live.on = !dev; },
};

if (dev) window.__dev = {
  ready, begin, get live() { return live; }, VIEWS, SHOTS, tourFrame, stage: () => stage(ctx, env, SHISHI), strike: () => strike(ctx, env, SHISHI), pipe, ctx, env, U, THREE, cam, log,
  async shot(name, v, o = {}) {
    await ready; pipe.resize(o.w || 1600, o.h || 900); aim(v); const a = performance.now(); draw(o.t ?? 20, o.s ?? 4);
    const px = new Uint8Array(4); const gl = pipe.r.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const ms = Math.round(performance.now() - a);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92)); await fetch('/__shot/' + name + '.jpg', { method: 'POST', body: blob });
    return { ms, calls: pipe.r.info.render.calls, tris: pipe.r.info.render.triangles };
  },
  // 异步启动，出错立刻可见；wait 最多等 ms 毫秒
  job: null,
  start(...a) { this.job = 'pending'; this.sheet(...a).then((r) => (this.job = r), (e) => (this.job = 'ERR ' + (e.stack || e))); },
  async wait(ms = 12000) { const T = performance.now(); while (this.job === 'pending' && performance.now() - T < ms) await new Promise((r) => setTimeout(r, 100)); return this.job; },
  // 多机位拼成一张对照图
  async sheet(name, list, cols = 2, o = {}) {
    await ready; const w = o.w || 960, h = o.h || 540, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(list.length / cols); const g = c.getContext('2d'); pipe.resize(w, h);
    const out = []; for (let i = 0; i < list.length; i++) { const v = list[i], a = performance.now(); if (typeof v === 'number') tourFrame(v, o.s ?? 4); else { v.pre && v.pre(ctx, env); aim(v); draw(v.t ?? o.t ?? 20, o.s ?? 4); } g.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h); out.push(Math.round(performance.now() - a)); await new Promise((r) => setTimeout(r)); }
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); await fetch('/__shot/' + name + '.jpg', { method: 'POST', body: blob }); return out;
  },
};
