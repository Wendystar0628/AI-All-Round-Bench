// 隧道、岩壁瀑布、山涧叠水、瀑布拱门、散石
import { clamp, lerp, hash2, hash3, noise2, noise3, cell2, rng, TAU } from './lib/math.mjs';
import { M } from '../shared/palette.js';
import * as L from '../shared/layout.js';
const S = 0.25, RK = [M.rock, M.rock3, M.rock, M.rock2], CV = [M.caveA, M.caveC, M.caveA, M.caveB];
export function boulder(ctx, x, y, z, r, seed = 1, wet = false) { // 几块削角方石叠成的岩石
  const W = ctx.W, q = rng(seed * 977 + 13), parts = Array.from({ length: 3 }, (_, i) => ({ x: x + (q() - 0.5) * r * (i ? 1.3 : 0), y: y + (i ? (q() - 0.3) * r * 0.5 : 0), z: z + (q() - 0.5) * r * (i ? 1.3 : 0), a: r * (i ? 0.45 + q() * 0.3 : 0.9), b: r * (i ? 0.4 + q() * 0.35 : 0.72), c: r * (i ? 0.45 + q() * 0.3 : 0.85) }));
  W.fill(x - r * 1.8, y - r, z - r * 1.8, x + r * 1.8, y + r * 1.4, z + r * 1.8, (X, Y, Z, i, j, k) => { for (const p of parts) { const u = Math.abs(X - p.x) / p.a, v = Math.abs(Y - p.y) / p.b, w = Math.abs(Z - p.z) / p.c; if (Math.max(u, v, w) < 1 && u + v + w < 2.15 && (u + v < 1.7) && (w + v < 1.7)) { if (ctx.slideOwn.has(i + 4096 * (j + 1024 * k))) return null; return wet && Y < y + 0.3 ? M.rockWet : Y > y + r * 0.45 && hash3(i >> 1, j, k >> 1) > 0.8 ? M.moss : RK[Math.floor(cell2((X + p.x) / 1.1, (Y + Z) / 0.9) * 4)]; } } return null; });
}
export default async function (ctx, log) {
  const { W, F, G } = ctx, own = ctx.slideOwn, R = L.RIVER, T = L.TUNNEL, falls = ctx.park.falls = [];
  // ---- 隧道：给河道盖上岩石穹顶 ----
  G.each(T.x0 - 9, -36, T.x1 + 9, -14, (k, x, z, i0, j0) => {
    const X = Math.floor(x / S), Z = Math.floor(z / S), d = G.rd[k];
    if (x > T.x1 || x < T.x0) { if (z > -31.2 && z < -17 && d < 9) for (let y = d < R.half ? -1 : 1; y < 60; y++) if (!own.has(X + 4096 * (y + 1024 * Z))) W.set(X, y, Z, 0); return; }
    const top = Math.round(Math.max(5.75, d < R.half + 0.62 ? (G.riverTop?.[k] ?? 5.75) : G.h[k]) / S); if (d > 5.6) return; const yc = 3.5 - (d / 3.5) ** 2 * 1.2 + (noise2(x / 0.8, z / 0.8) - 0.5) * 0.6;
    for (let y = Math.round((d < R.half ? yc : d < 3.7 ? Math.min(yc, 2.2) : -0.5) / S); y < top; y++) W.set(X, y, Z, y === top - 1 ? M.grass : (d < 3.9 && y * S < yc + 0.9 ? CV : RK)[Math.floor(cell2(x / 1.7, y / 5 + z / 1.3) * 4)]);
    if (d >= R.half) for (let y = -6; y < 9; y++) if (d < 3.7 && W.get(X, y, Z) && y > -3) W.set(X, y, Z, noise3(x / 1.2, y / 4, z / 1.2) > 0.5 ? M.caveB : M.caveWet);
  });
  // 发光水晶与灯带
  const q = rng(5), lamps = [M.lampC, M.lampP, M.lampV, M.lampG, M.lampY], riv = ctx.river, tun = []; for (let s = 0; s < riv.length - 1; s++) if (riv[s][0] > T.x0 + 0.5 && riv[s][0] < T.x1 - 0.5 && riv[s][2] < 0) tun.push(s);
  tun.forEach((s, i) => { const [x, , z] = riv[s], [x2, , z2] = riv[s + 1], l = Math.hypot(x2 - x, z2 - z), nx = -(z2 - z) / l, nz = (x2 - x) / l; for (const sd of [-1, 1]) { const px = x + nx * sd * 3.3, pz = z + nz * sd * 3.3; W.set(Math.floor(px / S), 3, Math.floor(pz / S), lamps[Math.floor(i / 9) % 5]); W.set(Math.floor((x + nx * sd * 3.45) / S), 3, Math.floor((z + nz * sd * 3.45) / S), lamps[Math.floor(i / 9) % 5]);
      if ((i + (sd > 0 ? 6 : 0)) % 13 === 0) { const c = lamps[Math.floor(q() * 3)], n = 3 + Math.floor(q() * 3); for (let e = 0; e < n; e++) { const a = x + nx * sd * (3.05 + q() * 0.35) + (q() - 0.5) * 1.3, b = z + nz * sd * (3.05 + q() * 0.35) + (q() - 0.5) * 0.5, h = 0.5 + q() * 1.1; W.box(a, -0.75, b, a + 0.25, -0.25 + h, b + 0.25, c); if (e < 2) W.box(a - 0.25, -0.75, b, a + 0.5, -0.25 + h * 0.5, b + 0.25, c); } }
      if ((i + 5) % 17 === 0) { const a = x + nx * sd * 1.7 + (q() - 0.5), b = z + nz * sd * 1.7; const c = lamps[Math.floor(q() * 3)]; W.box(a, 2.1 + q() * 0.4, b, a + 0.25, 3.75, b + 0.25, c); W.box(a - 0.25, 2.75, b, a + 0.5, 3.75, b + 0.25, c); } } });
  // 东洞口：伸出的岩檐，瀑布帘从檐口垂到河面
  W.box(-52.5, 4.25, -31.5, -48.5, 5.25, -20.5, (i, j, k) => RK[Math.floor(cell2(i / 6, k / 5) * 4)]); W.box(-51, 3.25, -31.5, -49.5, 4.25, -30, M.rock2); W.box(-51, 3.25, -22, -49.5, 4.25, -20.5, M.rock2);
  W.box(-56, 5, -29.75, -48.5, 5.25, -22.25, M.rockWet); for (const z of [-30.5, -22.25]) W.box(-55, 5, z, -48.75, 6, z + 0.75, (i, j, k) => RK[Math.floor(cell2(i / 4, k + j) * 4)]);
  W.box(-56, 5.25, -29.75, -48.5, 9, -22.25, (i, j, k) => own.has(i + 4096 * (j + 1024 * k)) ? null : 0);
  falls.push({ x0: -48.6, z0: -29.5, x1: -48.6, z1: -22.5, y0: 5.4, y1: -0.5, vx: 0.9, vz: 0, run: 6, curtain: 1 }); ctx.foamSrc.push({ x: -47.9, z: -28.4, r: 1.5, w: 1 }, { x: -47.9, z: -26, r: 1.6, w: 1 }, { x: -47.9, z: -23.6, r: 1.5, w: 1 });
  for (const [x, z, r, n] of [[-50.2, -32.6, 1.8, 3], [-49.6, -19.6, 1.9, 4], [-46.8, -20.6, 0.9, 5], [-46.6, -31.6, 0.8, 6], [-82.6, -31.4, 1.6, 7], [-82.8, -20.2, 1.8, 8], [-85, -21, 0.9, 9]]) boulder(ctx, x, 0.4, z, r, n);
  // ---- 山涧三级叠水 ----
  const lip = (zl, y0, y1, z2) => { W.box(-13, y0 - 0.25, zl - 2.2, -9, y0 + 4, z2, (i, j, k) => own.has(i + 4096 * (j + 1024 * k)) ? null : 0); W.box(-13, y1 + 0.25, zl + 0.75, -9, y0 + 3, z2 + 0.75, (i, j, k) => own.has(i + 4096 * (j + 1024 * k)) ? null : 0); W.box(-13, y1 - 1, zl - 1.6, -9, y0 - 0.25, zl + 0.75, (i, j) => (i + j) % 5 ? M.rockWet : M.rock2); falls.push({ x0: -12.9, z0: zl + 0.8, x1: -9.1, z1: zl + 0.8, y0: y0 + 0.1, y1, vx: 0, vz: 1.2, run: 1.4 }); ctx.foamSrc.push({ x: -11, z: zl + 2, r: 2.4, w: 1, dx: 0, dz: 1, len: 1.5, v: 0.9 }); };
  lip(-87.9, 12.75, 8.75, -86.4); lip(-71.4, 8.75, 4.25, -70); lip(-54.8, 4.25, -0.25, -52.4);
  W.box(-13.25, -0.25, -36.75, -8.75, 0.25, -31.25, (i, j, k) => j === 0 ? M.wood : M.wood2); ctx.foamSrc.push({ x: -11, z: -30, r: 1.4, w: 0.9, dx: 0, dz: 1, v: 0.6 });
  for (const [x, z, y, r] of [[-15.6, -87, 9, 1.3], [-7, -87.6, 9.2, 1.2], [-15, -70.8, 4.6, 1.4], [-6.6, -70.4, 4.6, 1.2], [-15.6, -53.4, 0.3, 1.5], [-6.4, -53.2, 0.3, 1.2], [-16.4, -45, 0.2, 1], [-5.6, -41, 0.2, 0.8], [-16, -92, 13.2, 1.1], [-7.6, -94, 13.2, 0.9], [-15.2, -79, 9.2, 0.9], [-14.6, -62.4, 4.6, 0.8], [-7.4, -62, 4.6, 0.7]]) boulder(ctx, x, y, z, r, Math.round(x * 7 + z), true);
  // ---- 家庭筏穿过的瀑布拱门 ----
  const ax = 74.2, az = -68.2; W.fill(ax - 9, 0, az - 2.6, ax + 9, 16, az + 2.6, (x, y, z, i, j, k) => { if (own.has(i + 4096 * (j + 1024 * k))) return null; const nz = (cell2(x / 1.3, y / 1.2) - 0.5) * 0.9, dx = x - ax; const inner = Math.hypot(dx / 3.9, (y - 8.4) / 4.1) < 1 || (Math.abs(dx) < 3.9 && y < 8.4 && y > 6); const w = 7.6 - Math.max(0, y - 8) * 0.55 + nz; if (Math.abs(z - az) > 2 + nz * 0.8 || Math.abs(dx) > w || y > 13.4 + nz) return null; if (inner) return 0; if (y < G.H(x, z) - 0.2) return null; return y > 13 ? M.grass : RK[Math.floor(cell2(x / 1.3, y / 1.2 + z) * 4)]; });
  W.box(ax - 3, 12.75, az - 2, ax + 3, 15, az + 2.75, 0); W.box(ax - 3, 12.5, az - 2, ax + 3, 12.75, az + 2.25, M.rockWet);
  falls.push({ x0: ax - 2.6, z0: az + 2.3, x1: ax + 2.6, z1: az + 2.3, y0: 12.95, y1: 7.4, vx: 0, vz: 0.6, run: 3 });
  // 左翼崖壁小瀑布 → 山脚浅潭
  { const x0 = -80.5, x1 = -77.5, z = -76.2, g = 1; W.box(x0 - 2, 0, z - 3, x1 + 2, 8, z, (i, j, k) => own.has(i + 4096 * (j + 1024 * k)) ? null : RK[Math.floor(cell2(i / 5, j / 4) * 4)]); W.box(x0, 7.75, z - 3, x1, 11, z + 0.25, (i, j, k) => own.has(i + 4096 * (j + 1024 * k)) ? null : 0); W.box(x0, 7.5, z - 3, x1, 7.75, z, M.rockWet); falls.push({ x0: x0 + 0.1, z0: z + 0.1, x1: x1 - 0.1, z1: z + 0.1, y0: 7.9, y1: g, vx: 0, vz: 0.9, run: 2.6 }); ctx.foamSrc.push({ x: -79, z: -74.8, r: 1.8, w: 1 }); }
  // ---- 散石 ----
  const r2 = rng(42); let n = 0; for (let i = 0; i < 900 && n < 95; i++) { const x = -155 + r2() * 310, z = -114 + r2() * 62, k = G.k(x, z), h = G.h[k]; if (G.body[k] || h < 0.6 || G.top[k] === M.tileA) continue; let ok = true; for (const c of [0, 4, 8, 12]) if (own.has(Math.floor(x / S) + 4096 * (Math.floor(h / S) + c + 1024 * Math.floor(z / S)))) ok = false; for (const [px, pz, d] of [[0, -98, 11], [-104, -98, 9], [104, -92, 9], [-11, -72, 7], [22, -72, 5]]) if (Math.hypot(x - px, z - pz) < d) ok = false; if (!ok) continue; boulder(ctx, x, h + 0.1, z, 0.6 + r2() * r2() * 1.7, i); n++; }
  for (let i = 0; i < 60; i++) { const s = Math.floor(r2() * (riv.length - 1)), [x, , z] = riv[s], sd = r2() > 0.5 ? 1 : -1, [x2, , z2] = riv[(s + 1) % (riv.length - 1)], l = Math.hypot(x2 - x, z2 - z), px = x - (z2 - z) / l * sd * 4.4, pz = z + (x2 - x) / l * sd * 4.4; if (G.top[G.k(px, pz)] !== M.grass) continue; boulder(ctx, px, 0.15, pz, 0.45 + r2() * 0.6, i + 300); }
}
