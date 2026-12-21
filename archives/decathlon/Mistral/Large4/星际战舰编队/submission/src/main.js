// main.js — bootstrap, global timeline loop, window.videoExport interface.
import { h1, vSub, vNorm, vAdd, vScale } from './util.js';
import { Vox, PAL, buildFlagship, buildGuardian, buildVanguard, buildCraft, buildAsteroid, buildChip, buildHolo, buildCoreRing, buildCorridorBlock, buildCorridorArm } from './build.js';
import { D, stateAt, ASTEROID_DEFS, IMPACTS } from './sim.js';
import { Renderer } from './gfx.js';

const canvas = document.getElementById('c');
const lb = document.getElementById('lb');
const setProg = (f, msg) => { if (lb) { lb.style.width = (f * 100).toFixed(0) + '%'; if (msg) lb.parentElement.previousSibling.textContent = msg; } };
const tick = () => new Promise(r => setTimeout(r, 0));

async function buildAll() {
  setProg(0.05, 'STARFLEET // Flagship hull…');
  await tick();
  const flag = buildFlagship();
  setProg(0.3, 'STARFLEET // Escort squadrons…');
  await tick();
  const guardian = buildGuardian();
  const vanguard = buildVanguard();
  const craft = buildCraft();
  const holo = buildHolo();
  const coreRings = [buildCoreRing(45, 5), buildCoreRing(56, 5), buildCoreRing(67, 5)];
  const corrBlock = buildCorridorBlock();
  const corrArm = buildCorridorArm();
  setProg(0.5, 'STARFLEET // Asteroid field…');
  await tick();

  const renderer = new Renderer(canvas);
  const ctx = {};
  ctx.flagship = renderer.addVoxObject(flag.vox.toArray());
  ctx.guardian = renderer.addVoxObject(guardian.toArray());
  ctx.vanguard = renderer.addVoxObject(vanguard.toArray());
  ctx.craft = renderer.addVoxObject(craft.toArray());
  ctx.holo = renderer.addVoxObject(holo.toArray());
  ctx.coreRings = coreRings.map(r => renderer.addVoxObject(r.toArray()));
  ctx.corrBlock = renderer.addVoxObject(corrBlock.toArray());
  ctx.corrArm = renderer.addVoxObject(corrArm.toArray());
  ctx.turrets = flag.turrets;

  // asteroids with chunk motion + impact flashes baked into instance data
  ctx.asteroids = ASTEROID_DEFS.map((def, ai) => {
    const a = buildAsteroid(def.c[0], def.c[1], def.c[2], def.r, def.seed);
    const impacts = IMPACTS.filter(im => Math.hypot(im[0] - def.c[0], im[1] - def.c[1], im[2] - def.c[2]) < def.r + 40);
    const chunks = a.chunks.map((ch, ci) => {
      const arr = ch.toArray();
      // centroid
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < arr.length; i += 12) { cx += arr[i]; cy += arr[i + 1]; cz += arr[i + 2]; }
      const n = arr.length / 12; cx /= n; cy /= n; cz /= n;
      // velocity away from nearest impact (or radial)
      let imp = impacts.length ? impacts[0] : [def.c[0] + def.r, def.c[1], def.c[2]];
      let bd = 1e9;
      for (const im of impacts) { const d = Math.hypot(im[0] - def.c[0] - cx, im[1] - def.c[1] - cy, im[2] - def.c[2] - cz); if (d < bd) { bd = d; imp = im; } }
      let dir = vNorm([cx - (imp[0] - def.c[0]), cy - (imp[1] - def.c[1]), cz - (imp[2] - def.c[2])]);
      dir = vNorm([dir[0] + (h1(ai * 91 + ci * 13) - 0.5) * 1.2, dir[1] + (h1(ai * 57 + ci * 7) - 0.5) * 1.2, dir[2] + (h1(ai * 33 + ci * 3) - 0.5) * 1.2]);
      const speed = 14 + h1(ai * 17 + ci * 29) * 26;
      // bake flash attributes
      for (const im of impacts) {
        const fl = [im[0] - def.c[0], im[1] - def.c[1], im[2] - def.c[2], im[3], im[2]];
        for (let i = 0; i < arr.length; i += 12) {
          const dx = arr[i] - im[0] + def.c[0], dy = arr[i + 1] - im[1] + def.c[1], dz = arr[i + 2] - im[2] + def.c[2];
          if (dx * dx + dy * dy + dz * dz < im[4] * im[4]) {
            if (im[2] > arr[i + 11]) { arr[i + 7] = fl[0]; arr[i + 8] = fl[1]; arr[i + 9] = fl[2]; arr[i + 10] = fl[3]; arr[i + 11] = fl[4]; }
          }
        }
      }
      return {
        obj: renderer.addVoxObject(arr),
        vel: dir, speed,
        rot: [(h1(ci * 7 + ai) - 0.5) * 1.6, (h1(ci * 13 + ai * 3) - 0.5) * 1.6, (h1(ci * 19 + ai * 5) - 0.5) * 1.6],
        rise: (h1(ci * 23 + ai * 7) - 0.5) * 6,
      };
    });
    return { chunks };
  });

  // chips from impacts
  ctx.chips = [];
  let chipSeed = 1;
  for (const im of IMPACTS) {
    let best = null, bd = 1e9;
    for (const def of ASTEROID_DEFS) { const d = Math.hypot(im[0] - def.c[0], im[1] - def.c[1], im[2] - def.c[2]); if (d < bd) { bd = d; best = def; } }
    for (let k = 0; k < im[5]; k++) {
      const s = chipSeed++;
      const dir = vNorm([im[0] - best.c[0] + (h1(s * 31) - 0.5) * 2, im[1] - best.c[1] + (h1(s * 17) - 0.5) * 2, im[2] - best.c[2] + (h1(s * 43) - 0.5) * 2]);
      const sp = 55 + h1(s * 11) * 110;
      ctx.chips.push({
        obj: renderer.addVoxObject(buildChip(s).toArray()),
        t0: im[3] + h1(s * 3) * 0.2,
        p0: [im[0], im[1], im[2]],
        vel: vScale(dir, sp),
        rot: [(h1(s * 5) - 0.5) * 5, (h1(s * 9) - 0.5) * 5, (h1(s * 15) - 0.5) * 5],
        life: 3.2 + h1(s * 21) * 2.2,
      });
    }
  }
  setProg(1, 'STARFLEET // Online.');
  return { renderer, ctx };
}

let R = null, CTX = null;
let exportMode = false, exportFps = 60;

function renderFrame(t) {
  const S = stateAt(t, CTX);
  R.render(S);
}

function startLoop() {
  let last = performance.now(), t = 0;
  const loop = (now) => {
    if (exportMode) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t = (t + dt) % D;
    renderFrame(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

async function main() {
  const { renderer, ctx } = await buildAll();
  R = renderer; CTX = ctx;
  document.getElementById('loading').style.display = 'none';
  window.__stats = {
    voxels: ctx.flagship.count + ctx.guardian.count * 10 + ctx.vanguard.count * 20 + ctx.craft.count * 4,
    flagship: ctx.flagship.count,
  };
  console.log('voxels total ~', window.__stats.voxels, 'flagship', ctx.flagship.count);

  window.videoExport = {
    runs: ['tour'],
    async begin(runId, opts) {
      exportMode = true;
      exportFps = (opts && opts.fps) || 60;
      const frames = Math.round(D * exportFps);
      return { frames };
    },
    async frame(i) {
      renderFrame(clampT(i / exportFps));
    },
    async end() {
      exportMode = false;
      startLoop();
    },
  };
  const clampT = (t) => Math.min(Math.max(t, 0), D - 1e-6);

  startLoop();

  // ---- debug hooks (only when ?debug in URL) ----
  if (location.search.includes('debug')) runDebug();
}

async function runDebug() {
  const log = async (obj) => { try { await fetch('/__log', { method: 'POST', body: JSON.stringify(obj) }); } catch (e) {} };
  const shot = async (t) => {
    renderFrame(t);
    const url = canvas.toDataURL('image/png');
    try { await fetch('/__shot?t=' + t, { method: 'POST', body: url }); } catch (e) {}
  };
  const lum = (t) => {
    renderFrame(t);
    const gl = R.gl, w = canvas.width, h = canvas.height;
    const px = new Uint8Array(4 * 32 * 32);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(w >> 1, h >> 1, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0; for (let i = 0; i < px.length; i += 4) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    return s / (px.length / 4);
  };
  await log({ ready: true, stats: window.__stats });
  const probe = {};
  for (const t of [0, 8, 21, 26, 33, 39, 49, 55, 64, 76]) probe[t] = +lum(t).toFixed(2);
  await log({ probe });
  for (const t of [8, 26, 49, 64]) await shot(t);
  // export interface test
  const t0 = performance.now();
  const r = await window.videoExport.begin('tour', { fps: 3 });
  const t1 = performance.now();
  const f0 = await window.videoExport.frame(0);
  const fMid = await window.videoExport.frame(Math.floor(r.frames / 2));
  const fEnd = await window.videoExport.frame(r.frames - 1);
  const t2 = performance.now();
  await window.videoExport.end();
  const t3 = performance.now();
  // 60fps contract check
  const r60 = await window.videoExport.begin('tour', { fps: 60 });
  await window.videoExport.frame(0);
  await window.videoExport.frame(r60.frames - 1);
  await window.videoExport.end();
  await log({ export: { frames: r.frames, frames60: r60.frames, beginMs: +(t1 - t0).toFixed(1), framesMs: +(t2 - t1).toFixed(1), endMs: +(t3 - t2).toFixed(1), runs: window.videoExport.runs } });
  await log({ done: true });
}

main().catch(e => {
  console.error(e);
  const el = document.getElementById('loading');
  if (el) el.firstChild.textContent = 'ERROR: ' + e.message;
});
