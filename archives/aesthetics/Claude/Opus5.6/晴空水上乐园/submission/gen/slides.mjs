// 全部滑道：路径 → 坐标架与受力倾角 → 体素化（管段/透明段/开放槽/竞速道/漏斗/巨碗/半管）→ 运行时轨迹表
import { catmull, clamp, lerp, smooth, V, blurPath, TAU, hash2 } from './lib/math.mjs';
import { packN } from './lib/vox.mjs';
import { M } from '../shared/palette.js';
import * as L from '../shared/layout.js';

const S = 0.25, G = 9.8;
const circ = (cx, cz, r, a0, a1, y0, y1, n) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = lerp(a0, a1, t) * Math.PI / 180; return [cx + r * Math.cos(a), lerp(y0, y1, t), cz + r * Math.sin(a)]; });
const H = L.HELIX, hp = H.pitch;
// 螺旋：从西北切入，俯视逆时针下降
const helixTurn = (y0, deg) => circ(H.x, H.z, H.r, -135, -135 - deg, y0, y0 - hp * deg / 360, Math.round(deg / 22) + 1);

// kind: tube 管 / open 开放槽；glass 为透明区间（弧长比例）；flat 为槽底额外半宽
export const SLIDES = [
  { id: 'speed', no: 5, r: 0.95, a: M.gPink, b: M.gWhite, glass: M.glassPink, raft: 'ring', v0: 0.2, period: 26, segs: [[0, 0.24, 'glass'], [0.24, 1, 'open']], ringGap: 3,
    pts: [[-2, 42.4, -90.7], [-2, 39, -90.65], [-2, 34, -90.4], [-2, 29, -89.8], [-2, 24.2, -88.4], [-2, 19.6, -85.8], [-2, 15.4, -81.5], [-2, 11.8, -75.4], [-2, 8.4, -68.4], [-2, 5.2, -62], [-2, 2.8, -56.5], [-2, 1.35, -51.5], [-2, 1.05, -46.5], [-2, 1.05, -39.5]], stop: true, pool: null },
  { id: 'loop', no: 6, r: 1.1, a: M.gLav, b: M.gWhite, glass: M.glassLav, raft: 'ring', v0: 1.4, period: 11, loop: true, glassGap: 2, segs: [[0, 0.1, 'tube'], [0.1, 0.24, 'open'], [0.24, 0.72, 'glass'], [0.72, 0.86, 'tube'], [0.86, 1, 'open']], ringGap: 3,
    pts: [[6.5, 43.4, -98], [9.5, 43, -98], [13, 41, -98], [17.5, 35.6, -98], [22, 28.6, -98], [27, 22.2, -97.9], [32.5, 18.3, -97.7], ...Array.from({ length: 15 }, (_, i) => { const t = i / 14, a = t * TAU; return [38 + 5.7 * Math.sin(a), 22.7 - 5.7 * Math.cos(a), -97.5 + 3.5 * t]; }), [44, 16.8, -93.8], [49.5, 15.8, -92.6], [54.6, 14.2, -88.6], [57, 12.6, -82.4], [55.4, 11, -76], [50.2, 9.4, -71], [43.8, 7.7, -67.2], [37.4, 5.9, -63.6], [32.9, 4, -58.6], [31.2, 2.2, -53], [31, 1.05, -48.2]], pool: [[31, -43], [29, -39.2]] },
  { id: 'helixA', no: 7, r: 1.1, a: M.gSky, b: M.gWhite, glass: M.glass, raft: 'ring', v0: 1.4, period: 8.5, windows: true, glassGap: 6, segs: [[0, 0.06, 'open'], [0.06, 0.2, 'tube'], [0.2, 0.29, 'glass'], [0.29, 0.58, 'tube'], [0.58, 0.73, 'glass'], [0.73, 0.94, 'tube'], [0.94, 1, 'open']], ringGap: 3,
    pts: [[-6.5, 29.4, -101], [-13, 28.4, -99.2], [-22, 26.9, -93.6], [-31, 25.1, -84.4], ...helixTurn(23.2, 765), [-38.7, 5.0, -63], [-38.6, 3.2, -57.4], [-38, 1.6, -52.4], [-38, 1.05, -48.2]], pool: [[-38, -43], [-36, -39.4]] },
  { id: 'helixB', no: 7, r: 1.1, a: M.gLemon, b: M.gWhite, glass: M.glassLemon, raft: 'ring', v0: 1.4, period: 9.5, windows: true, glassGap: 6, segs: [[0, 0.06, 'open'], [0.06, 0.24, 'tube'], [0.24, 0.43, 'glass'], [0.43, 0.8, 'tube'], [0.8, 0.88, 'glass'], [0.88, 0.95, 'tube'], [0.95, 1, 'open']], ringGap: 3,
    pts: [[-6.5, 29.4, -96.4], [-13, 28.9, -93.4], [-21, 28.4, -87.2], [-29, 27.8, -80.4], ...helixTurn(27.2, 855), [-27.6, 7.2, -61.8], [-24.4, 5.6, -58.4], [-23.5, 3.2, -53.4], [-23.5, 1.05, -48.2]], pool: [[-23.5, -43], [-25.5, -39.4]] },
  { id: 'forest', no: 9, r: 1.2, a: M.gMint, b: M.gWhite, glass: M.glassMint, raft: 'ring', v0: 1.6, period: 10, segs: [[0, 1, 'open']], ringGap: 4,
    pts: [[6.5, 23.4, -102.5], [13, 22.4, -105], [22, 21.1, -107.4], [33, 19.7, -108], [44, 18.3, -105.8], [53, 16.9, -101.4], [60.5, 15.4, -95], [65, 13.8, -87.2], [65.8, 12.3, -79], [62.8, 10.8, -71.6], [57, 9.2, -66.6], [51.4, 7.4, -62.4], [47, 5.3, -57.8], [43.6, 3, -53.2], [42.4, 1.15, -48.2]], pool: [[42.4, -43], [40.5, -39.4]] },
  { id: 'funnel', no: 10, r: 1.15, a: M.gMint, b: M.gLemon, glass: M.glassMint, raft: 'clover', v0: 1.5, period: 15, segs: [[0, 0.3, 'open'], [0.3, 1, 'tube']], ringGap: 3,
    pts: [[-108.6, 27.7, -97.2], [-112, 27.3, -96.6], [-115, 26, -95], [-117.4, 24.4, -93], [-119, 23.2, -91.8]], end: 'funnel' },
  { id: 'funnelOut', no: 10, r: 1.25, a: M.gMint, b: M.gWhite, glass: M.glassMint, raft: null, segs: [[0, 0.3, 'tube'], [0.3, 0.55, 'glass'], [0.55, 0.85, 'tube'], [0.85, 1, 'open']], ringGap: 3,
    pts: [[-135.2, 9.1, -88], [-140, 8.4, -87.8], [-145.8, 7.4, -85.2], [-149.8, 6.2, -79], [-151, 4.9, -71], [-149.6, 3.5, -63], [-146.4, 2, -55.4], [-143.2, 1.15, -49.4]], pool: [[-142, -44], [-139.5, -39]] },
  { id: 'bowl', no: 11, r: 1.1, a: M.gLemon, b: M.gWhite, glass: M.glassLemon, raft: 'ring', v0: 1.5, period: 13, segs: [[0, 0.1, 'open'], [0.1, 0.4, 'tube'], [0.4, 0.62, 'glass'], [0.62, 0.86, 'tube'], [0.86, 1, 'open']], ringGap: 3,
    pts: [[-99.4, 27.7, -97.6], [-94, 27, -98.4], [-87.6, 25.6, -96], [-83.4, 23.6, -90], [-82.4, 21.2, -82.4], [-83, 18.7, -74.6], [-84.5, 16.4, -67.6], [-85.6, 15.1, -62.6]], end: 'bowl', pool: [[-93, -61], [-91.5, -56.2]], lev: 1 },
  { id: 'uboard', no: 12, r: 1.0, flat: 0.5, a: M.gSky, b: M.gWhite, glass: M.glass, raft: 'raft4', v0: 1.6, period: 18, segs: [[0, 1, 'open']], ringGap: 4,
    pts: [[-104, 21.6, -93.2], [-104, 21, -87], [-104.4, 20.4, -79], [-105.4, 19.7, -70.5], [-107.4, 18.9, -64.2], [-109.6, 18.2, -61.6], [-111.2, 17.6, -61]], end: 'halfpipe' },
  { id: 'uboardOut', no: 12, r: 1.0, flat: 0.5, a: M.gSky, b: M.gWhite, glass: M.glass, raft: null, segs: [[0, 1, 'open']], ringGap: 4,
    pts: [[-124.5, 4.05, -57], [-124.7, 3.5, -54.5], [-126, 2.2, -51.8], [-128.6, 1.15, -49.4]], pool: [[-131, -45], [-131.5, -39.4]] },
  { id: 'hole', no: 13, r: 1.15, a: M.night, b: M.nightRing1, glass: M.glass, raft: 'ring', v0: 1.5, period: 9, night: true, segs: [[0, 0.95, 'tube'], [0.95, 1, 'open']], ringGap: 5,
    pts: [[-100.6, 21.3, -102.6], [-95, 20.6, -105.4], [-87, 19.5, -106], [-78, 18.1, -102.4], [-71.6, 16.6, -95.8], [-69, 15, -87.4], [-71.2, 13.5, -79.4], [-75.6, 11.9, -72.6], [-77, 10.2, -65.4], [-77.2, 8.4, -59.4], [-80.4, 6.4, -55], [-85, 4.2, -52.8], [-88, 2.1, -50.6], [-88.6, 1.05, -47.6]], pool: [[-89, -43], [-89, -39.2]] },
  { id: 'family', no: 14, r: 1.15, flat: 1.15, a: M.gCoral, b: M.gWhite, glass: M.glass, raft: 'family', v0: 1.4, period: 14, segs: [[0, 1, 'open']], ringGap: 5,
    pts: [[104, 14.75, -87], [102.4, 13.9, -81], [96, 12.8, -76.2], [87.6, 11.7, -77], [80, 10.6, -80], [73.8, 9.6, -77], [72.4, 8.6, -70.4], [76.8, 7.5, -64.6], [84.6, 6.4, -64.6], [91.6, 5.1, -62.4], [93.8, 3.6, -57], [91.4, 2.1, -52], [90, 1.15, -48.4]], pool: [[89, -43], [84, -39]] },
  { id: 'twinA', no: 15, r: 1.0, a: M.gPink2, b: M.gPink, glass: M.glassPink, raft: 'double', v0: 1.5, period: 11, segs: [[0, 0.05, 'open'], [0.05, 0.3, 'tube'], [0.3, 0.42, 'glass'], [0.42, 0.7, 'tube'], [0.7, 0.8, 'glass'], [0.8, 0.94, 'tube'], [0.94, 1, 'open']], ringGap: 2.5,
    pts: [[108.6, 19.7, -94.4], [113, 19.3, -93.2], [118.4, 18.5, -87.8], ...circ(124, -76, 8.2, -90, 360, 17.4, 7.4, 21), [131.4, 6, -68], [128.4, 4.2, -60], [125.6, 2.3, -53.2], [125, 1.0, -48]], pool: [[125, -43], [124, -39.4]] },
  { id: 'twinB', no: 15, r: 1.0, a: M.gAqua, b: M.gWhite, glass: M.glassMint, raft: 'double', v0: 1.5, period: 12.5, segs: [[0, 0.05, 'open'], [0.05, 0.26, 'tube'], [0.26, 0.38, 'glass'], [0.38, 0.66, 'tube'], [0.66, 0.78, 'glass'], [0.78, 0.93, 'tube'], [0.93, 1, 'open']], ringGap: 2.5,
    pts: [[108.6, 19.7, -90], [113.4, 19, -87.4], [118.8, 18, -82.4], ...circ(124, -76, 4.6, -90, 360, 17, 9, 17), [127.4, 7.6, -69], [122.6, 5.7, -62], [118.6, 3.4, -55.4], [118, 1.0, -48]], pool: [[118, -43], [118.5, -39.4]] },
  { id: 'coaster', no: 17, r: 1.2, flat: 0.3, a: M.gOrange, b: M.gWhite, glass: M.glassLemon, raft: 'raft2', v0: 1.6, period: 9, coaster: true, segs: [[0, 1, 'open']], ringGap: 4,
    pts: [[104, 20, -97.2], [104.6, 19.7, -101.4], [108.2, 18.4, -106], [115, 14.6, -109.4], [122, 11.4, -111], [129, 12.4, -110.4], [135.6, 14.9, -107.8], [142, 15.5, -103.4], [147.6, 12.5, -98], [152.4, 8.8, -91.2], [156.4, 9.3, -84], [159, 12, -76.2], [159.6, 13.2, -69], [159.2, 11, -61], [157.8, 7.6, -52.6], [155.2, 6, -44.4], [151.4, 6.9, -36.6], [146.2, 9.4, -30], [139.4, 10.3, -23.8], [131.6, 8.2, -18.4], [124, 5.4, -13], [117, 3.5, -8.4], [110.4, 2.1, -5.8], [104, 1.2, -5.5]], pool: [[97, -5.5], [86, -6], [81.6, -2.6], [81.4, 0.4]] },
];

// ---------- 坐标架与速度 ----------
export function framePath(sl) {
  const p = blurPath(catmull(sl.pts, 0.1), 6, 2), n = p.length, ds = p.step, F = []; let N = null;
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 2)], b = p[Math.min(n - 1, i + 2)], T = V.norm(V.sub(b, a)); let q = V.sub([0, 1, 0], V.mul(T, T[1])), l = V.len(q);
    let tr = N ? V.norm(V.sub(N, V.mul(T, V.dot(N, T)))) : l > 0.2 ? V.norm(q) : V.norm(V.sub([0, 0, 1], V.mul(T, T[2])));
    if (sl.loop) { const s = i / n; if (s > 0.62 && l > 0.3) { q = V.norm(q); if (V.dot(q, tr) > 0.2) tr = V.norm(V.add(V.mul(tr, 0.94), V.mul(q, 0.06))); } } else if (l > 0.35) tr = V.norm(V.add(V.mul(tr, N ? 0.7 : 0), V.mul(V.norm(q), N ? 0.3 : 1)));
    N = tr; F.push({ p: p[i], T, N });
  }
  // 速度：重力 + 摩擦 + 空气/水阻；上坡段由喷水口推着走；回环前的冲坡段水薄阻力小，才有速度翻过顶点
  let v = sl.v0 || 1.5, t = 0; const v2 = new Float32Array(n), tt = new Float32Array(n);
  for (let i = 0; i < n; i++) { v2[i] = v; tt[i] = t; const sn = -F[i].T[1], cs = Math.sqrt(Math.max(0, 1 - sn * sn)); const drag = sl.loop ? (i < n * 0.60 ? 0.0082 : 0.034) : 0.020; let a = G * sn - 0.045 * G * cs - drag * v * v; if (sl.coaster && sn < 0.03) a = (6.4 - v) * 2.2; else if (v < 2.4) a += (2.4 - v) * 1.6; if (sl.stop && i > n * 0.72) a -= 0.088 * v * v; v = Math.sqrt(Math.max(1.0, v * v + 2 * a * ds)); if (i < 3 && sl.v0 < 1) v = Math.max(v, 0.6); v = Math.min(v, 19); t += ds / Math.max(0.35, (v2[i] + v) / 2); }
  // 离心力让泳圈爬上弯道外侧
  const roll = new Float32Array(n); for (let i = 0; i < n; i++) { const a = F[Math.max(0, i - 8)].T, b = F[Math.min(n - 1, i + 8)].T, k = V.mul(V.sub(b, a), 1 / (ds * (Math.min(n - 1, i + 8) - Math.max(0, i - 8)))), B = V.cross(F[i].T, F[i].N); const lat = V.dot(k, B) * v2[i] ** 2, down = G * Math.max(0.35, F[i].N[1]) + (sl.loop ? 30 : 0); roll[i] = clamp(Math.atan2(lat, down), -1.05, 1.05) * (sl.flat ? 0.55 : 0.85); }
  const w = Math.round(1.6 / ds); const rs = roll.slice(); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { s += rs[j]; c++; } roll[i] = s / c; }
  for (let i = 0; i < n; i++) { const f = F[i], c = Math.cos(roll[i]), s = Math.sin(roll[i]), B = V.cross(f.T, f.N); f.B = B; f.U = V.add(V.mul(f.N, c), V.mul(B, s)); f.roll = roll[i]; f.v = v2[i]; f.t = tt[i]; f.s = i * ds; }
  F.ds = ds; F.len = (n - 1) * ds; F.dur = tt[n - 1]; return F;
}

// ---------- 体素化 ----------
export function voxelizeSlide(sl) {
  const F = framePath(sl), keys = [], mats = [], nrms = [], put = (x, y, z, m, nn) => { keys.push(x, y, z); mats.push(m); nrms.push(nn); };
  const r = sl.r, th = 0.36, fl = sl.flat || 0, R = r + th + fl + 0.45, n = F.length; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const f of F) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], f.p[k]); hi[k] = Math.max(hi[k], f.p[k]); }
  const o = lo.map(v => Math.floor((v - R) / S)), e = hi.map(v => Math.ceil((v + R) / S)), d = e.map((v, k) => v - o[k]), best = new Float32Array(d[0] * d[1] * d[2]).fill(1e9), id = new Int32Array(best.length).fill(-1), k0 = Math.ceil(R / S);
  for (let i = 0; i < n; i++) { const [px, py, pz] = F[i].p, cx = Math.floor(px / S), cy = Math.floor(py / S), cz = Math.floor(pz / S); for (let z = cz - k0; z <= cz + k0; z++) { if (z < o[2] || z >= e[2]) continue; const dz = (z + 0.5) * S - pz; for (let y = cy - k0; y <= cy + k0; y++) { if (y < o[1] || y >= e[1]) continue; const dy = (y + 0.5) * S - py; let q = (cx - k0 - o[0]) + d[0] * ((y - o[1]) + d[1] * (z - o[2])); for (let x = cx - k0; x <= cx + k0; x++, q++) { if (x < o[0] || x >= e[0]) continue; const dx = (x + 0.5) * S - px, l = dx * dx + dy * dy + dz * dz; if (l < best[q]) { best[q] = l; id[q] = i; } } } } }
  const rings = sl.ringGap || 4, segAt = s => { for (const q of sl.segs) if (s >= q[0] && s <= q[1]) return q[2]; return 'open'; }; const lid = sl.lid ?? 0.42;
  for (let z = o[2]; z < e[2]; z++) for (let y = o[1]; y < e[1]; y++) for (let x = o[0]; x < e[0]; x++) {
    const q = (x - o[0]) + d[0] * ((y - o[1]) + d[1] * (z - o[2])), i = id[q]; if (i < 0 || best[q] > R * R) continue; const f = F[i], v = [(x + 0.5) * S - f.p[0], (y + 0.5) * S - f.p[1], (z + 0.5) * S - f.p[2]]; const al = V.dot(v, f.T); if (Math.abs(al) > 0.16 && (i === 0 || i === n - 1)) continue;
    const kind = segAt(i / n), bankN = kind === 'open' && !sl.loop ? V.norm(V.add(V.mul(f.N, Math.cos(f.roll * 0.62)), V.mul(f.B, Math.sin(f.roll * 0.62)))) : f.N, bankB = V.cross(f.T, bankN); const a = V.dot(v, bankB), b = V.dot(v, bankN), aa = Math.max(Math.abs(a) - fl, 0) * Math.sign(a);
    const gap = kind === 'glass' && sl.glassGap ? sl.glassGap : rings, sr = f.s / gap, ringD = Math.abs(sr - Math.round(sr)) * gap, isRing = ringD < 0.2 || i < 3 || i > n - 4; const ext = isRing ? 0.24 : 0; let rho, inner, wall, up;
    const h = r * lid + Math.abs(f.roll) * (Math.sign(a) === -Math.sign(f.roll) ? 1.15 : 0.1) * r; // 弯道外侧的护壁更高
    if (kind === 'open') { rho = b < 0 ? Math.hypot(aa, b) : Math.abs(aa); inner = rho < r && b < 2.2; wall = rho >= r && rho < r + th + ext && b < h; up = b >= h - 0.3; } else { rho = Math.hypot(aa, b); inner = rho < r; wall = rho >= r && rho < r + th + ext; }
    if (inner) { put(x, y, z, 0, 0); continue; } if (!wall) continue;
    const nrm = V.norm(V.add(V.mul(bankB, aa), V.mul(bankN, kind === 'open' && b > 0 ? 0 : b))); let m = isRing ? (gap !== rings && (Math.round(sr) & 1) ? sl.a : sl.b) : sl.a; const ang = Math.atan2(b, a);
    if (sl.night) { const rr = Math.round(sr); if (isRing) m = [M.nightRing1, M.nightRing2, M.nightRing3][((rr % 3) + 3) % 3]; }
    else if (kind === 'glass' && !isRing) m = !sl.loop && b < -r * 0.74 ? sl.a : sl.glass;
    else if (kind === 'open') { if (up) m = sl.b; }
    else if (sl.windows && !isRing && b > -r * 0.45) { const u = ((sr % 1) + 1) % 1; if (u > 0.30 && u < 0.70 && Math.floor((ang + 0.26) / 0.52) & 1) m = sl.glass; }
    put(x, y, z, m, packN(nrm[0], nrm[1], nrm[2]));
  }
  return { id: sl.id, k: new Int32Array(keys), m: new Uint16Array(mats), n: new Uint16Array(nrms) };
}
function merge(ctx, v) { const W = ctx.W, own = ctx.slideOwn; for (let i = 0, j = 0; i < v.m.length; i++, j += 3) { const x = v.k[j], y = v.k[j + 1], z = v.k[j + 2], key = x + 4096 * (y + 1024 * z), prev = own.get(key); if (v.m[i] === 0) { if (prev === undefined || prev === v.id) W.set(x, y, z, 0); continue; } if (prev !== undefined && prev !== v.id) ctx.clash.add(prev + '×' + v.id); W.setN(x, y, z, v.m[i], v.n[i]); own.set(key, v.id); } }
// 立柱：从槽底落到地面，途中碰到别的滑道就换位置
function supports(ctx, sl, F, every = 9) {
  const W = ctx.W, own = ctx.slideOwn, bot = sl.r + 0.5; for (let s = every * 0.6; s < F.len - 3; s += every) {
    let done = false; for (const off of [0, 1.5, -1.5, 3, -3, 4]) { const f = F[clamp(Math.round((s + off) / F.ds), 0, F.length - 1)]; if (Math.abs(f.T[1]) > 0.75 || f.N[1] < 0.6) continue; const x = Math.round(f.p[0] / S), z = Math.round(f.p[2] / S); let y = Math.floor((f.p[1] - sl.r + 0.1) / S); while (y > -16 && own.get(x + 4096 * (y + 1024 * z)) === sl.id) y--; const top = y; let ok = true, g = y; for (; g > -20; g--) { let hit = false; for (const [a, b] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const k = x + a + 4096 * (g + 1024 * (z + b)); if (own.has(k)) { ok = false; break; } if (W.get(x + a, g, z + b)) hit = true; } if (!ok || hit) break; } if (!ok || g <= -20) continue; const hgt = (top - g) * S; if (hgt < 0.8) { done = true; break; }
      const w = hgt > 9 ? 1.5 : 1; for (let q = g; q <= top + 1; q++) { const band = Math.floor((q - g) / 10) & 1; for (let a = -Math.ceil(w); a < w; a++) for (let b = -Math.ceil(w); b < w; b++) if (!W.get(x + a, q, z + b)) W.set(x + a, q, z + b, hgt > 9 && band && (q - g) % 10 < 2 ? M.sky : M.white); }
      for (let a = -2; a < 2; a++) for (let b = -2; b < 2; b++) if (!W.get(x + a, g + 1, z + b)) W.set(x + a, g + 1, z + b, M.trim); ctx.pillars.push([x * S, z * S]); done = true; break; }
  }
}
// ---------- 专用造型 ----------
function funnel(ctx) {
  const f = L.FUNNEL, W = ctx.W, own = ctx.slideOwn, len = f.x0 - f.x1; const at = u => [lerp(f.y0, f.y1, Math.pow(u, 0.92)), f.r1 + (f.r0 - f.r1) * Math.pow(1 - u, 1.12)];
  W.fill(f.x1, 5, f.z - 10.5, f.x0 + 0.75, 28, f.z + 10.5, (x, y, z, i, j, k) => { const u = clamp((f.x0 - x) / len, 0, 1), [cy, R] = at(u), dy = y - cy, dz = z - f.z, d = Math.hypot(dy, dz), lip = x > f.x0 - 0.25, rib = Math.abs((((f.x0 - x) / 3) % 1) - 0.5) > 0.44; const key = i + 4096 * (j + 1024 * k); if (d < R) { if (own.get(key) === undefined) W.set(i, j, k, 0); return null; } const t = lip ? 1.15 : rib ? 0.75 : 0.48; if (d >= R + t) return null; if (own.get(key) === 'funnel') return null; const a = Math.atan2(dz, dy), nr = [M.gWhite, dy / d, dz / d]; const st = Math.floor(((a / TAU + 1) % 1) * 12 + u * 2.4); let m = d < R + 0.26 ? [M.gWhite, M.gMint, M.gWhite, M.gSky3][st & 3] : rib ? M.gWhite : M.gMint; if (lip) m = d < R + 0.5 ? M.gLemon : M.gWhite; own.set(key, 'funnel'); return [m, 0.25, dy / d, dz / d]; });
  // 钢架
  for (const u of [0.10, 0.48, 0.86]) { const [cy, R] = at(u), x = Math.round((f.x0 - u * len) * 4) / 4; for (const s of [-1, 1]) { const zz = f.z + s * (R * 0.72 + 0.6), y1 = cy - R * 0.62, g = ctx.G.H(x, zz + s * 1.5) - 0.5; W.rod([x, y1, zz], [x, g, zz + s * 1.5], 0.4, M.white, { square: true }); } W.box(x - 0.25, cy - R - 0.8, f.z - R * 0.72, x + 0.25, cy - R - 0.3, f.z + R * 0.72, M.sky); }
}
function bowl(ctx) {
  const b = L.BOWL, W = ctx.W, own = ctx.slideOwn, py = q => b.hole + (b.rim - b.hole) * Math.pow(clamp((q - b.rh) / (b.r - b.rh), 0, 1), 1.9);
  W.fill(b.x - b.r - 1, b.hole - 2, b.z - b.r - 1, b.x + b.r + 1, b.rim + 1.75, b.z + b.r + 1, (x, y, z, i, j, k) => { const dx = x - b.x, dz = z - b.z, q = Math.hypot(dx, dz), a = Math.atan2(dz, dx), key = i + 4096 * (j + 1024 * k); if (own.get(key) === 'bowl') return null; const st = Math.floor(((a / TAU + 1) % 1) * 12 + q * 0.42);
    if (q >= b.r && q < b.r + 0.5 && y > b.rim - 0.6) { own.set(key, 'bowlB'); const m = y > b.rim + 1.45 ? M.gWhite : Math.floor(((a / TAU + 1) % 1) * 24) % 3 === 0 ? M.gLemon : M.glassLemon; return [m, dx / q, 0, dz / q]; }
    if (q > b.r + 0.5) return null; const h = py(q); if (q < b.rh) { return q > b.rh - 0.3 && y < h && y > h - 1.2 ? [M.gWhite, dx / q, 0, dz / q] : y < h + 6 && y > h - 2 ? 0 : null; } if (y > h) return 0; if (y > h - 0.62) { own.set(key, 'bowlB'); const g = 1.9 * (b.rim - b.hole) / (b.r - b.rh) * Math.pow(clamp((q - b.rh) / (b.r - b.rh), 0, 1), 0.9), l = Math.hypot(g, 1); return [y > h - 0.3 ? [M.gLemon, M.gWhite, M.gOrange, M.gWhite][st & 3] : M.gLemon, -dx / q * g / l, 1 / l, -dz / q * g / l]; } return null; });
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, x = b.x + Math.cos(a) * (b.r + 0.3), z = b.z + Math.sin(a) * (b.r + 0.3); W.rod([x, b.rim - 0.8, z], [x, 0.9, z], 0.38, M.white, { square: true }); W.rod([x, b.rim - 3.5, z], [b.x + Math.cos(a) * 5, py(5) - 0.5, b.z + Math.sin(a) * 5], 0.26, M.sky); } W.cyl(b.x, b.z, b.r + 0.75, 5.5, 6, M.white, { r0: b.r - 0.05 });
}
export const hpY = x => { const h = L.HALFPIPE, xc = (h.x0 + h.x1) / 2, d = Math.max(0, Math.abs(x - xc) - 2.5); return d >= 12 ? 99 : h.y + 12 - Math.sqrt(Math.max(0, 144 - d * d)); };
function halfpipe(ctx) {
  const h = L.HALFPIPE, W = ctx.W, own = ctx.slideOwn, xc = (h.x0 + h.x1) / 2;
  W.fill(h.x0 - 0.6, h.y - 0.75, h.z0, h.x1 + 0.6, h.y + 14.5, h.z1, (x, y, z, i, j, k) => { const s = Math.sign(x - xc) || 1, dx = Math.max(0, Math.abs(x - xc) - 2.5), dy = y - (h.y + 12), key = i + 4096 * (j + 1024 * k); const top = s < 0 ? h.y + 14 : h.y + 13.25; if (y > top) return null; let d, nx, ny, arc; if (dy < 0) { const q = Math.hypot(dx, dy); d = q - 12; nx = -s * dx / q; ny = -dy / q; arc = Math.atan2(dx, -dy) * 12 + 2.5; if (dx === 0) { d = -dy - 12; arc = Math.abs(x - xc); nx = 0; ny = 1; } } else { d = dx - 12; nx = -s; ny = 0; arc = 12 * Math.PI / 2 + 2.5 + dy; } const edge = z < h.z0 + 0.5 || z > h.z1 - 0.5; if (own.get(key) !== undefined) return null; if (d < 0) { return edge && d > -1.1 && !(Math.abs(x - xc) < 2.6 && z > h.z1 - 0.6) ? (own.set(key, 'hp'), [M.gPink, nx, ny, 0]) : 0; } if (d > 0.5 + (edge ? 0.25 : 0)) return null; own.set(key, 'hp'); const m = edge ? M.gPink : y > top - 0.5 ? M.gLemon : d < 0.27 ? (Math.floor(arc / 1.5) & 1 ? M.gWhite : M.gSky3) : (Math.floor(arc / 3) & 1 ? M.gSky : M.white); return [m, nx, ny, 0]; });
  for (const z of [h.z0 + 1, (h.z0 + h.z1) / 2, h.z1 - 1.25]) for (const s of [-1, 1]) { const x = xc + s * 15.2; W.box(x - 0.25, 0.5, z, x + 0.25, h.y + 13, z + 0.5, M.white); for (const y of [4, 8, 12]) { const dd = 12 - Math.max(0, h.y + 12 - y), xx = xc + s * (2.5 + Math.sqrt(Math.max(0, 144 - Math.max(0, h.y + 12 - y) ** 2)) + 0.5); W.box(Math.min(xx, x), y, z, Math.max(xx, x), y + 0.5, z + 0.5, M.sky); } } 
  for (const x of [xc - 5, xc, xc + 5]) for (const z of [h.z0 + 1, h.z1 - 1.5]) W.box(x - 0.25, 0.5, z, x + 0.25, hpY(x) - 0.4, z + 0.5, M.white);
}
// 并排直道（彩虹竞速、短波浪）：prof 为 [z,y] 折线
function lanes(ctx, id, x0, cnt, w, prof, cols, { under = true, endOpen = 0 } = {}) {
  const W = ctx.W, own = ctx.slideOwn, P = blurPath(catmull(prof.map(p => [0, p[1], p[0]]), 0.1), 5, 2), yAt = z => { let a = 0, b = P.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (P[m][2] <= z) a = m; else b = m; } const t = clamp((z - P[a][2]) / (P[b][2] - P[a][2] || 1), 0, 1); return lerp(P[a][1], P[b][1], t); };
  const tot = cnt * (w + S) + S, x1 = x0 + tot, z0 = prof[0][0], z1 = prof[prof.length - 1][0]; for (let k = Math.round(z0 / S); k < Math.round(z1 / S); k++) { const z = (k + 0.5) * S, y = yAt(z), g = (yAt(z + 0.2) - yAt(z - 0.2)) / 0.4, l = Math.hypot(1, g), yi = Math.round(y / S), lo = Math.min(yi, Math.round(yAt(z + 0.25) / S), Math.round(yAt(z - 0.25) / S)); for (let i = 0; i < Math.round(tot / S); i++) { const u = i % Math.round(w / S + 1), lane = Math.floor(i / Math.round(w / S + 1)), div = u === 0, X = Math.round(x0 / S) + i; const c = cols[Math.min(lane, cnt - 1) % cols.length]; const set = (yy, m) => { W.setN(X, yy, k, m, packN(0, 1 / l, -g / l)); own.set(X + 4096 * (yy + 1024 * k), id); }; for (let q = lo - 1; q < yi; q++) set(q, div ? M.gWhite : c); if (div) { set(yi, M.gWhite); set(yi + 1, M.gWhite); } else { W.set(X, yi, k, 0); W.set(X, yi + 1, k, 0); if (!((k >> 1) % 9)) set(yi - 1, M.gWhite); } for (let q = yi + 2; q < yi + 8; q++) W.set(X, q, k, 0); if (under && (i < 2 || i > tot / S - 3)) for (let q = lo - 3; q < lo - 1; q++) if (!W.get(X, q, k)) W.set(X, q, k, M.white); } }
  if (under) for (let z = z0 + 3; z < z1 - 6; z += 6.5) { const y = yAt(z) - 0.8; for (const x of [x0 + 0.5, x1 - 1]) { let gy = Math.floor(y / S); const X = Math.round(x / S), Z = Math.round(z / S); while (gy > -12 && !W.get(X, gy, Z)) gy--; if (y - gy * S > 1) W.box(x, gy * S, z, x + 0.5, y + 0.3, z + 0.5, (a, q) => Math.floor(q / 12) & 1 && q % 12 < 2 ? M.sky : M.white); } W.box(x0 + 0.5, y - 0.25, z, x1 - 0.5, y + 0.25, z + 0.5, M.white); if (y > 8) W.box(x0 + 0.5, y - 4, z, x1 - 0.5, y - 3.6, z + 0.5, M.sky); }
  const out = []; const N = P.length; let v = 1.6, t = 0; const ds = P.step; for (let i = 0; i < N; i++) { const a = P[Math.max(0, i - 2)], b = P[Math.min(N - 1, i + 2)], T = V.norm(V.sub(b, a)); out.push({ p: P[i], T, N: [0, T[2], -T[1]], U: [0, T[2], -T[1]], v, t, s: i * ds }); const sn = -T[1], ac = G * sn - 0.05 * G - (sn < 0.06 ? 0.16 : 0.026) * v * v; const nv = Math.sqrt(Math.max(1.2, v * v + 2 * ac * ds)); t += ds * 2 / (v + nv); v = nv; } out.ds = ds; out.dur = t; out.len = (N - 1) * ds; return { x0, w, cnt, F: out };
}

export default async function (ctx, log) {
  ctx.slideOwn = new Map(); ctx.clash = new Set(); ctx.pillars = []; const frames = {};
  const jobs = SLIDES.map((_, i) => ctx.pool.run('slide', { i })); for (const sl of SLIDES) frames[sl.id] = framePath(sl);
  for (const j of jobs) merge(ctx, (await j).r); log('slide voxels');
  funnel(ctx); bowl(ctx); halfpipe(ctx);
  const race = lanes(ctx, 'race', 2.25, 6, 1.25, [[-92, 28.5], [-90.4, 28.4], [-88, 26.6], [-84.5, 22.8], [-81.6, 20.3], [-79.6, 19.7], [-77.6, 18.8], [-74.5, 15.8], [-71.6, 13.2], [-69.6, 12.6], [-67.6, 11.8], [-64.5, 9], [-61.6, 6.6], [-59.6, 6.0], [-57.6, 5.2], [-54.6, 2.8], [-51.6, 0.8], [-49, 0.1], [-46, -0.1], [-43, -0.25]], [M.gCoral, M.gOrange, M.gLemon, M.gMint, M.gSky, M.gLav]);
  const short = lanes(ctx, 'short', 138, 4, 3.25, [[-74, 7.5], [-72, 7.4], [-69.4, 5.6], [-67.4, 5.05], [-65.6, 4.95], [-63.2, 3.4], [-61.2, 2.8], [-59.6, 2.7], [-57.2, 1.2], [-54.6, 0.25], [-51.5, 0], [-49, -0.25]], [M.gSky, M.gPink, M.gLemon, M.gMint], { under: false });
  for (const sl of SLIDES) supports(ctx, sl, frames[sl.id], sl.id === 'speed' ? 8 : 9); log('slides clash:', [...ctx.clash].join(' ') || '无');
  // 运行时轨迹：每 0.25m 一个点 [x,y,z, U(上方向，含倾角), 时间]
  const rides = {}; const dump = (F, dx = 0) => { const st = Math.max(1, Math.round(0.25 / F.ds)), a = []; for (let i = 0; i < F.length; i += st) { const f = F[i]; a.push(f.p[0] + dx, f.p[1], f.p[2], ...f.U, f.t); } const f = F[F.length - 1]; a.push(f.p[0] + dx, f.p[1], f.p[2], ...f.U, f.t); return a.map(v => +v.toFixed(3)); };
  for (const sl of SLIDES) { const F = frames[sl.id], e = F[F.length - 1]; rides[sl.id] = { no: sl.no, r: sl.r, flat: sl.flat || 0, raft: sl.raft, period: sl.period, dur: +F.dur.toFixed(3), len: +F.len.toFixed(2), end: sl.end || null, pool: sl.pool || null, lev: sl.lev ?? -0.25, stop: !!sl.stop, vEnd: +e.v.toFixed(2), color: sl.a, p: dump(F), segs: sl.segs }; if (sl.pool && !sl.end) ctx.foamSrc.push({ x: e.p[0] + e.T[0] * 1.2, z: e.p[2] + e.T[2] * 1.2, r: 2.6, dx: e.T[0], dz: e.T[2], len: 5, w: 1, v: 1.6 }); }
  rides.race = { no: 8, lanes: 6, x0: race.x0, w: race.w, raft: 'mat', dur: +race.F.dur.toFixed(3), len: race.F.len, p: dump(race.F) }; rides.short = { no: 16, lanes: 4, x0: short.x0, w: short.w, raft: 'mat', dur: +short.F.dur.toFixed(3), len: short.F.len, p: dump(short.F) };
  ctx.foamSrc.push({ x: 6.9, z: -44.5, r: 4.6, dx: 0, dz: 1, w: 0.8, v: 1 }, { x: 145, z: -47, r: 6.5, dx: 0, dz: 1, w: 0.7, v: 0.8 }, { x: L.BOWL.x, z: L.BOWL.z, r: 2.2, w: 1 });
  ctx.frames = frames; ctx.park.rides = rides; const stat = SLIDES.map(s => `${s.id} ${frames[s.id].len.toFixed(0)}m ${frames[s.id].dur.toFixed(1)}s vmax ${Math.max(...frames[s.id].map(f => f.v)).toFixed(1)}`); log('\n  ' + stat.join('\n  ') + `\n  race ${race.F.len.toFixed(0)}m ${race.F.dur.toFixed(1)}s short ${short.F.dur.toFixed(1)}s`);
  // 中心线间距检查
  const ids = SLIDES.map(s => s.id), bad = []; for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) { const A = frames[ids[a]], B = frames[ids[b]], need = SLIDES[a].r + SLIDES[b].r + (SLIDES[a].flat || 0) + (SLIDES[b].flat || 0) + 0.9; let m = 1e9, at; for (let i = 0; i < A.length; i += 6) for (let j = 0; j < B.length; j += 6) { const d = Math.hypot(A[i].p[0] - B[j].p[0], A[i].p[1] - B[j].p[1], A[i].p[2] - B[j].p[2]); if (d < m) { m = d; at = A[i].p; } } if (m < need) bad.push(`${ids[a]}-${ids[b]} ${m.toFixed(1)}<${need.toFixed(1)} @${at.map(v => v.toFixed(0))}`); } log('间距不足:', bad.join('; ') || '无');
}
