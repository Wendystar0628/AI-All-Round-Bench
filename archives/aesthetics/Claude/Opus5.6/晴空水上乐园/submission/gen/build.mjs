// 生成器入口：node gen/build.mjs [--fast]
// 依次完成 地形 → 滑道 → 建筑 → 小件 → 网格化 → 环境光 → 距离场，结果写入 assets/
import { Grid } from './lib/vox.mjs';
import { Pool } from './lib/pool.mjs';
import { AMB, encodeAmbient } from './lib/light.mjs';
import { waterMaps } from './lib/fields.mjs';
import { writeGz, writeJson } from './lib/out.mjs';
import { buildGround, groundToVoxels } from './ground.mjs';
import * as L from '../shared/layout.js';
const fast = process.argv.includes('--fast'), t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const D = L.DOMAIN, P = L.PARK;
const ctx = { W: new Grid({ vs: 0.25, min: [D.x0, D.y0, D.z0], max: [D.x1, D.y1, D.z1], cap: 30000, solidBelow: 72 }), F: new Grid({ vs: 0.125, min: [P.x0, P.y0, P.z0], max: [P.x1, P.y1, P.z1 + 4], cap: 14000 }), foamSrc: [], inst: {}, park: {} };
const pool = ctx.pool = new Pool({ W: ctx.W.share(), F: ctx.F.share() });
await buildGround(ctx); log('ground map'); groundToVoxels(ctx); log('ground voxels', ctx.W.count, 'chunks');
const mods = ['slides', 'mountain', 'towers', 'buildings', 'castle', 'leisure', 'street', 'props'];
for (const m of mods) { let f; try { f = await import(`./${m}.mjs`); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND' && String(e.message).includes(`${m}.mjs`)) { log('skip', m); continue; } throw e; } await f.default(ctx, log); log(m, 'coarse', ctx.W.count, 'fine', ctx.F.count); }

// ---- 网格化（多线程）----
const TILE = 32, tiles = [], bufs = [];
// 环境光、避障距离场与网格化同时排进线程池
const { nx, ny, nz } = AMB, ambJobs = [], colJob = pool.run('col', {});
let total = 0;
for (const [g, fine] of [[ctx.W, false], [ctx.F, true]]) {
  const T = Math.round(TILE / g.vs), by = new Map();
  for (let ci = 0; ci < g.table.length; ci++) if (g.table[ci] >= 0) { const cx = ci % g.n[0], cz = Math.floor(ci / (g.n[0] * g.n[1])), k = Math.floor(cx * 16 / T) + ',' + Math.floor(cz * 16 / T); if (!by.has(k)) by.set(k, []); by.get(k).push(ci); }
  const res = await Promise.all([...by.values()].map(list => pool.run('mesh', { fine, list, tile: T })));
  for (const r of res) for (const [key, q] of r.r) { const glass = key.endsWith('g'), [tx, tz] = key.slice(0, -1).split(',').map(Number); let y0 = 1e9, y1 = -1e9; for (let i = 0; i < q.length; i += 3) { const y = (q[i] >>> 18) & 1023; if (y < y0) y0 = y; if (y > y1) y1 = y; } tiles.push({ f: fine ? 1 : 0, g: glass ? 1 : 0, x: tx * TILE + g.o[0] * g.vs, y: g.o[1] * g.vs, z: tz * TILE + g.o[2] * g.vs, n: q.length / 3, y0: y0 * g.vs + g.o[1] * g.vs, y1: (y1 + 1 + 16) * g.vs + g.o[1] * g.vs, o: total / 3 }); bufs.push(q); total += q.length; }
}
if (!fast) for (let z = 0; z < nz; z += 2) ambJobs.push(pool.run('amb', { z0: z, z1: Math.min(nz, z + 2) }));
const all = new Uint32Array(total), n = total / 3; { let o = 0; for (const b of bufs) { for (let i = 0; i < b.length; i += 3) { all[o] = b[i]; all[n + o] = b[i + 1]; all[2 * n + o] = b[i + 2]; o++; } } }
log('quads', n, 'tiles', tiles.length, 'glass', tiles.filter(t => t.g).reduce((s, t) => s + t.n, 0), 'fine', tiles.filter(t => t.f).reduce((s, t) => s + t.n, 0));
log('world.bin', writeGz('world.bin', all));
// ---- 环境光 ----
if (!fast) {
  const v = new Float32Array(nx * ny * nz * 9); for (const j of ambJobs) { const r = await j; v.set(r.r, r.z0 * nx * ny * 9); } const [A, B] = encodeAmbient(v), O = new Uint8Array(A.length * 2); O.set(A); O.set(B, A.length); log('ambient', writeGz('ambient.bin', O));
}
const wm = waterMaps(ctx), wb = new Uint8Array(wm.A.length * 2); wb.set(wm.A); wb.set(wm.B, wm.A.length); log('water map', writeGz('watermap.bin', wb));
const col = (await colJob).r; pool.close(); log('collision', writeGz('collision.bin', col.data));
writeJson('park.json', { world: { n, tiles }, ambient: AMB, water: { nx: wm.nx, nz: wm.nz }, collision: { nx: col.nx, ny: col.ny, nz: col.nz }, river: ctx.river.map(p => [+p[0].toFixed(2), +p[2].toFixed(2)]), ...ctx.park });
log('done'); process.exit(0);
