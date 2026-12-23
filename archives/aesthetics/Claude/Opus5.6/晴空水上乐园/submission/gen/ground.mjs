// 地形与地面：先在 0.25m 的二维地面图上"画"出高度、材质和水体，再落成体素柱。
import fs from 'node:fs';
import os from 'node:os';
import nodePath from 'node:path';
import { createHash } from 'node:crypto';
import { clamp, lerp, smooth, smin, noise2, fbm2, hash2, cell2, sdCircle, sdBox, sdUnion, sdPolyline, sdSub, catmull, TAU } from './lib/math.mjs';
import { M } from '../shared/palette.js';
import * as L from '../shared/layout.js';

const S = 0.25, D = L.DOMAIN;
export class GroundMap {
  constructor() { this.x0 = D.x0; this.z0 = D.z0; this.nx = (D.x1 - D.x0) / S; this.nz = (D.z1 - D.z0) / S; const n = this.nx * this.nz, sh = (T, b) => new T(new SharedArrayBuffer(n * b)); this.h = sh(Float32Array, 4); this.top = sh(Uint16Array, 2); this.sub = sh(Uint16Array, 2); this.rock = sh(Uint8Array, 1); this.lev = new Float32Array(n).fill(-99); this.body = new Uint8Array(n); }
  share() { return { h: this.h.buffer, top: this.top.buffer, sub: this.sub.buffer, rock: this.rock.buffer }; }
  k(x, z) { const i = Math.floor((x - this.x0) / S), j = Math.floor((z - this.z0) / S); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : i + j * this.nx; }
  H(x, z) { const k = this.k(x, z); return k < 0 ? 0 : this.h[k]; }
  each(x0, z0, x1, z1, fn) { const a = Math.max(0, Math.floor((x0 - this.x0) / S)), b = Math.min(this.nx, Math.ceil((x1 - this.x0) / S)), c = Math.max(0, Math.floor((z0 - this.z0) / S)), d = Math.min(this.nz, Math.ceil((z1 - this.z0) / S)); for (let j = c; j < d; j++) for (let i = a; i < b; i++) fn(i + j * this.nx, this.x0 + (i + 0.5) * S, this.z0 + (j + 0.5) * S, i, j); }
  // 在 sdf<0 处涂一层：top/sub 可为函数(x,z,d,i,j)
  paint(b, sdf, top, { h, sub, edge = 0, edgeMat = 0, edgeH = 0, only } = {}) {
    this.each(b[0], b[1], b[2], b[3], (k, x, z, i, j) => { const d = sdf(x, z); if (d >= 0 || (only && !only(k, x, z))) return; const E = edge > 0 && d > -edge; const t = E ? edgeMat : typeof top === 'function' ? top(x, z, d, i, j) : top; if (t) this.top[k] = t; if (h !== undefined) this.h[k] = typeof h === 'function' ? h(x, z, d, this.h[k]) : h; if (E && edgeH) this.h[k] += edgeH; if (sub) this.sub[k] = sub; });
  }
}
const inf = 6;
export const poolSdf = p => sdUnion(p.k || 0, ...(p.c || []).map(c => sdCircle(...c)), ...(p.b || []).map(b => sdBox(...b)));
export const poolBox = p => { const a = [1e9, 1e9, -1e9, -1e9]; for (const [x, z, r] of p.c || []) { a[0] = Math.min(a[0], x - r - inf); a[1] = Math.min(a[1], z - r - inf); a[2] = Math.max(a[2], x + r + inf); a[3] = Math.max(a[3], z + r + inf); } for (const b of p.b || []) { a[0] = Math.min(a[0], b[0] - inf); a[1] = Math.min(a[1], b[1] - inf); a[2] = Math.max(a[2], b[2] + inf); a[3] = Math.max(a[3], b[3] + inf); } return a; };

// ---------- 滑道山高度 ----------
const N = (x, z, f, s = 0) => fbm2(x / f + 31.7 + s, z / f + 11.3 - s, 3) - 0.5;
function tier(cur, sd, x, z, H, seed, slopeBias = 0) {
  const n = N(x, z, 11, seed) * 7 + N(x, z, 4, seed + 7) * 2.2, d = sd + n; if (d > 10) return cur;
  const c = clamp(smooth(0.47, 0.62, noise2(x / 13 + seed * 3.1, z / 13 - seed) + slopeBias), 0, 1); // 0 崖壁 1 草坡
  const w = lerp(1.0, 10, c), t = clamp((-d + w * 0.35) / w, 0, 1), p = lerp(t, t * t * (3 - 2 * t), 0.6);
  return Math.max(cur, lerp(Math.min(cur, H), H, p));
}
export function mountain(x, z) {
  if (z > -14 || x < -186 || x > 182) return 0;
  let h = 0; const back = z;
  const cove = Math.hypot(x - L.HELIX.x, z - L.HELIX.z) - 10.8;
  // 左翼低台与塔基台
  h = tier(h, sdBox(-162, -140, -84, -53.5, 8)(x, z), x, z, 1.25, 1, 1);
  h = tier(h, sdBox(-156, -140, -66, -80, 10)(x, z), x, z, 4.5, 2);
  h = tier(h, sdBox(-116, -140, -60, -87, 9)(x, z), x, z, 8, 3);
  // 中央三层台地
  h = tier(h, Math.max(sdBox(-66, -140, 74, -54, 8)(x, z), -cove), x, z, 4.5, 4);
  h = tier(h, Math.max(sdBox(-56, -140, 60, -71.5, 10)(x, z), -(cove - 1)), x, z, 9, 5);
  h = tier(h, Math.max(sdBox(-26, -140, 30, -89.5, 8)(x, z), -(cove - 2)), x, z, 13, 6, -0.3);
  // 右翼缓坡
  h = tier(h, sdBox(62, -140, 160, -66, 14)(x, z), x, z, 3, 8, 1);
  h = tier(h, sdBox(70, -140, 152, -76, 12)(x, z), x, z, 5.5, 9, 0.6);
  // 从山脚伸出的山嘴（隧道从下面穿过）
  h = tier(h, sdBox(-82, -64, -50, -17.5, 5)(x, z) - 1.2, x, z, 6, 10, -0.6);
  // 塔基压平
  const flat = (cx, cz, hw, H) => { const q = Math.max(Math.abs(x - cx), Math.abs(z - cz)) - hw; if (q < 4) h = lerp(H, h, smooth(0, 4, q)); };
  flat(L.TOWER.x, L.TOWER.z, 8, L.TOWER.base); flat(L.XTOWER.x, L.XTOWER.z, 6.5, L.XTOWER.base); flat(L.FTOWER.x, L.FTOWER.z, 6.5, L.FTOWER.base);
  // 后缘与两端落下
  h *= 1 - smooth(-113, -122, back + N(x, z, 9, 4) * 6);
  h *= smooth(-176, -160, x) * (1 - smooth(160, 174, x));
  return h;
}
const rocky = (h, x, z) => { // 崖壁上加块状凸起
  const a = cell2(x / 1.9 + 0.3 * noise2(z / 3, x / 3), z / 1.6), b = cell2(x / 0.9 + 40, z / 1.1 + 7); return h + (a - 0.45) * 1.6 + (b - 0.5) * 0.7;
};

// 单列基底：高度、表层与底层材质（纯函数，分片放到多个线程里算）
export function baseColumn(x, z, out) {
  const e = N(x, z, 30, 2);
  let h = 0; const front = smooth(73.2, 76.6, z); h = 2 * front;
  // 左外侧缓缓抬起的草坡
  const lx = -170 - x; if (lx > 0) h = lerp(h, 2 + lx * 0.05 + e * 3, smooth(0, 26, lx));
  // 右侧与后方的海岸
  const coast = Math.max((x - 176 - N(x, z, 22) * 16) / 16, (-z - 121 - N(x, z, 14) * 5) / 5); // 0 岸顶 → 1 海平面
  let top = M.grass, sub = M.soil, rock = 0;
  const mh = mountain(x, z);
  if (mh > 0) {
    const g = Math.hypot(mountain(x + 0.5, z) - mountain(x - 0.5, z), mountain(x, z + 0.5) - mountain(x, z - 0.5));
    h = Math.max(h, mh);
    if (g > 0.95) { h = rocky(mh, x, z); top = [M.rock, M.rock2, M.rock3, M.rock][Math.floor(cell2(x / 1.9 + 3, z / 1.6) * 4)]; sub = top; rock = 1; if (g < 1.5 && noise2(x / 2, z / 2) > 0.6) top = M.moss; }
    else if (g > 0.6 && noise2(x / 3, z / 3) > 0.62) { top = M.rock3; sub = M.rock; rock = 1; h += 0.25; }
    else { sub = M.rock; h += N(x, z, 7, 3) * 0.8; }
  }
  if (coast > 0) {
    const t = clamp(coast, 0, 1.9); const beach = x > 150 && z > -112; const hh = lerp(h, L.SEA - 1.2 - Math.max(0, t - 1) * 2.2, beach ? clamp(t * 0.62, 0, 1) : smooth(0, 1, t));
    h = beach ? hh : rocky(hh, x, z);
    if (beach) { if (t > 0.12) { top = h < L.SEA + 0.6 ? M.sandWet : M.sand; sub = M.sand; } }
    else if (t > 1.05) { h = L.SEA - 2; top = sub = M.rockWet; rock = 0; } else { top = [M.rock, M.rock2, M.rock3][Math.floor(cell2(x / 1.9, z / 1.6) * 3)]; sub = top; rock = 1; if (h < L.SEA + 0.8) top = sub = M.rockWet; }
  }
  out.h = h; out.top = top; out.sub = sub; out.rock = rock;
}
export function baseSlab(sh, j0, j1) {
  const nx = (D.x1 - D.x0) / S, h = new Float32Array(sh.h), top = new Uint16Array(sh.top), sub = new Uint16Array(sh.sub), rock = new Uint8Array(sh.rock), o = {};
  for (let j = j0; j < j1; j++) for (let i = 0; i < nx; i++) { baseColumn(D.x0 + (i + 0.5) * S, D.z0 + (j + 0.5) * S, o); const k = i + j * nx; h[k] = o.h; top[k] = o.top; sub[k] = o.sub; rock[k] = o.rock; }
}

export async function buildGround(ctx) {
  const G = ctx.G = new GroundMap(), W = L.WAVE, R = L.RIVER;
  // 地形基底只由本文件与布局决定，开发时按内容哈希缓存到系统临时目录
  const cf = nodePath.join(os.tmpdir(), 'skypark-base-' + createHash('md5').update(fs.readFileSync(new URL('./ground.mjs', import.meta.url)).toString().split('// ---- 步道')[0] + fs.readFileSync(new URL('./lib/math.mjs', import.meta.url)) + fs.readFileSync(new URL('../shared/layout.js', import.meta.url)) + fs.readFileSync(new URL('../shared/palette.js', import.meta.url))).digest('hex').slice(0, 12) + '.bin'), parts = [G.h, G.top, G.sub, G.rock];
  if (fs.existsSync(cf)) { const b = fs.readFileSync(cf); let o = 0; for (const a of parts) { new Uint8Array(a.buffer).set(b.subarray(o, o + a.byteLength)); o += a.byteLength; } }
  else { const jobs = [], st = 40; for (let j = 0; j < G.nz; j += st) jobs.push(ctx.pool.run('base', { sh: G.share(), j0: j, j1: Math.min(G.nz, j + st) })); await Promise.all(jobs); fs.writeFileSync(cf, Buffer.concat(parts.map(a => Buffer.from(new Uint8Array(a.buffer))))); }
  // 漂流河最近点
  const riv = ctx.river = catmull(R.pts.map(p => [p[0], 0, p[1]]), 0.25, true);
  G.rd = new Float32Array(G.h.length).fill(9000); G.rs = new Int32Array(G.h.length).fill(-1); G.side = new Int8Array(G.h.length);
  const rd = G.rd, rs = G.rs, sd = G.side, near = 9.5, nq = Math.ceil(near / S);
  for (let s = 0; s < riv.length - 1; s += 2) { const [px, , pz] = riv[s], q = riv[(s + 1) % (riv.length - 1)], tx = q[0] - px, tz = q[2] - pz, ci = Math.floor((px - G.x0) / S), cj = Math.floor((pz - G.z0) / S);
    for (let j = cj - nq; j <= cj + nq; j++) { const dz = G.z0 + (j + 0.5) * S - pz; let k = ci - nq + j * G.nx, dx = G.x0 + (ci - nq + 0.5) * S - px; for (let i = -nq; i <= nq; i++, k++, dx += S) { const d = dx * dx + dz * dz; if (d < rd[k]) { rd[k] = d; rs[k] = s; sd[k] = tx * dz - tz * dx > 0 ? 1 : -1; } } } }
  // side: 用中心点校准内外侧
  for (let k = 0; k < rd.length; k++) rd[k] = rd[k] < 9000 ? Math.sqrt(rd[k]) : 99;
  { const k0 = G.k(0, 58); const inn = G.side[k0]; for (let k = 0; k < G.side.length; k++) G.side[k] = G.side[k] === inn ? -1 : 1; } // -1 内侧 +1 外侧

  // ---- 步道与铺地 ----
  const slab = () => M.tileA; // 两色拼缝在着色器里画
  const lowOnly = k => G.h[k] < 1.2;
  // 环河步道（外侧）与内侧窄道
  G.each(-172, -46, 172, 80, (k, x, z) => {
    const d = G.rd[k]; if (d > 9) return; const out = G.side[k] > 0, w = out ? 8.4 : 6.4, spur = x > -87 && x < -45 && z < -8;
    const jungle = x < -138 && z > -15 && z < 47; if (jungle && (!out || d < 6.3)) { if (d >= R.half + 0.5 && d < 9) { G.h[k] = 0.25; G.top[k] = M.grass; G.rock[k] = 0; } return; }
    if (d >= R.half + 0.5 && d < (jungle ? 8.9 : w) && !spur) { if (G.h[k] > 1.4 && z > 70) return; G.h[k] = 0; const e = d > (jungle ? 8.4 : w - 0.5) || (jungle && d < 6.8); G.top[k] = e ? M.curb : ((G.rs[k] >> 5) & 1) && d > w - 1.25 && d < w - 0.75 ? M.tileSky2 : slab(x, z); G.sub[k] = M.tileB; G.rock[k] = 0; }
  });
  const path = (pts, w, opt = {}) => { const P = pts.length > 2 ? catmull(pts.map(p => [p[0], 0, p[1]]), 1.6).map(p => [p[0], p[2]]) : pts, f = sdPolyline(P, w / 2), xs = P.map(p => p[0]), zs = P.map(p => p[1]); G.paint([Math.min(...xs) - w, Math.min(...zs) - w, Math.max(...xs) + w, Math.max(...zs) + w], f, opt.mat || slab, { h: opt.h, sub: M.tileB, edge: opt.edge ?? 0.5, edgeMat: M.curb, only: opt.only }); };
  ctx.path = path;
  // 中排内部
  path([[-66, 60], [-67, 40], [-68, 20], [-72, 6], [-84, -4], [-90, -18]], 4.5, { h: 0 });
  path([[66, 60], [66, 40], [67, 20], [66, 4], [60, -8], [56, -21]], 4.5, { h: 0 });
  path([[-146, 11], [-126, 11.5], [-104, 9.5], [-84, 11], [-68, 12]], 4, { h: 0 });
  path([[66, 11], [84, 10], [104, 11.5], [126, 10], [146, 10]], 4, { h: 0 });
  path([[-66, 56], [-86, 54.5], [-110, 55], [-132, 52]], 3.5, { h: 0 });
  path([[66, 56], [88, 56], [112, 56], [134, 53]], 3.5, { h: 0 });
  // 前排横向步道
  path([[-164, 80], [-120, 79.5], [-60, 80], [-34, 80]], 4, { h: 2 });
  path([[164, 80], [120, 79.5], [60, 80], [34, 80]], 4, { h: 2 });
  // 广场
  const plaza = sdUnion(6, sdBox(-40, 77, 40, 117.5, 6), sdBox(-64, 81, 64, 108, 5));
  const F = L.FOUNTAIN;
  G.paint([-70, 76, 70, 119], plaza, (x, z) => {
    const r = Math.hypot(x - F.x, z - F.z), th = Math.atan2(z - F.z, x - F.x);
    if (r < 8.5) return r > 7.75 ? M.tileSky2 : Math.floor(r / 1.25) & 1 ? M.tileW : M.tileSky;
    if (r < 9.25) return M.tileW; if (r > 13 && r < 14.25) return M.tileSky2; if (r > 14.25 && r < 14.75) return M.tileW;
    const wv = 19 + Math.sin(th * 14) * 1.15; if (Math.abs(r - wv) < 0.62) return M.tileSky; if (Math.abs(r - wv - 1.9) < 0.38) return M.tileLemon;
    if (r > 10 && r < 12.2 && Math.abs(((th * 16 / TAU) % 1 + 1) % 1 - 0.5) < 0.16) return M.tileSky;
    if (r > 26 && r < 27) return M.tileSky; const w2 = z - (110.5 + Math.sin(x / 2.6) * 0.8); if (w2 > 0 && w2 < 0.75) return M.tileSky2; if (w2 > 1.4 && w2 < 1.9) return M.tileSky;
    return slab(x, z);
  }, { h: 2, sub: M.tileB, edge: 0.5, edgeMat: M.curb });
  // 宽台阶（中央）与两侧缓坡
  G.paint([-23, 73, 23, 77.25], sdBox(-22, 72.9, 22, 77.2), (x, z) => Math.abs(x) > 15.5 ? M.tileSky : (Math.floor((77 - z) / 0.5) & 1 ? M.tileW : M.tileA), { h: (x, z) => Math.abs(x) > 15.5 ? clamp((z - 73) / 4, 0, 1) * 2 : clamp(Math.ceil((z - 73) / 0.5) * 0.25, 0, 2), sub: M.tileW });
  for (const sx of [-95, 95]) G.paint([sx - 6, 73, sx + 6, 77.25], sdBox(sx - 4, 72.9, sx + 4, 77.2), (x, z) => Math.floor((77 - z) / 0.5) & 1 ? M.tileW : M.tileA, { h: (x, z) => clamp(Math.ceil((z - 73) / 0.5) * 0.25, 0, 2), sub: M.tileW });
  // 儿童区与餐饮街铺地
  const kids = sdUnion(8, sdCircle(-116, 95, 21), sdCircle(-98, 92, 14), sdCircle(-135, 93, 15));
  G.paint([-158, 72, -78, 119], kids, (x, z, d) => { const r = Math.hypot(x + 116, z - 95); if (d > -1.5) return M.tileSky; const s = Math.sin(r * 0.9 + Math.atan2(z - 95, x + 116) * 5); return s > 0.55 ? M.tileMint : s < -0.6 ? M.tileLemon : slab(x, z); }, { h: 2, sub: M.tileB, only: (k, x, z) => z > 77 });
  path([[-64, 97], [-78, 97]], 5, { h: 2 });
  const food = sdBox(66, 78, 128, 114, 3);
  G.paint([64, 76, 130, 116], food, (x, z, d) => { const u = Math.abs(x - 96); if (u < 0.6 && z > 82) return M.tileW; const w = u - (5.6 + Math.sin(z / 1.9) * 0.5); if (w > 0 && w < 0.6) return M.tileLemon; return u < 5 ? ((Math.floor(x / 1.5) + Math.floor(z / 1.5)) & 1 ? M.tilePink : M.tileA) : slab(x, z); }, { h: 2, sub: M.tileB, edge: 0.5, edgeMat: M.curb });
  path([[62, 94], [70, 94]], 6, { h: 2 });
  // 海滩凉亭花园（前右外侧）
  G.paint([128, 78, 168, 118], sdUnion(5, sdCircle(147, 98, 14), sdCircle(152, 88, 9)), (x, z) => M.sand, { h: (x, z) => 2 + (N(x, z, 5) > 0.08 ? 0.25 : 0), sub: M.sand });
  path([[128, 96], [136, 97]], 4, { h: 2 });
  // 林荫大道（公园外）
  G.paint([-30, 117, 30, 300], (x, z) => Math.abs(x) - 26, (x, z) => { const a = Math.abs(x); if (a < 3) return (Math.floor(z / 6) & 1) ? M.grass : M.grass3; if (a < 3.75) return M.curb; if (a < 11) return a > 7.1 && a < 7.5 && (Math.floor(z / 3) & 1) ? M.tileW : M.road; if (a < 11.75) return M.curb; if (a < 16) return M.grass2; if (a < 16.5) return M.curb; if (a < 21) return slab(x, z); return a < 21.5 ? M.curb : M.grass; }, { h: (x, z) => Math.abs(x) < 3 && z > 124 ? 2.25 : 2, sub: M.tileB });
  // 大门前的开阔地面
  G.paint([-48, 116, 48, 142], sdUnion(4, sdBox(-44, 114, 44, 134, 8), sdBox(-12, 114, 12, 140)), (x, z) => { const r = Math.hypot(x, z - 126); return Math.abs(r - 11) < 0.7 ? M.tileSky2 : Math.abs(r - 13.2) < 0.4 ? M.tileSky : Math.abs(r - 4) < 0.5 ? M.tileLemon : slab(x, z); }, { h: 2, sub: M.tileB, edge: 0.5, edgeMat: M.curb });

  // ---- 沙滩与造浪池 ----
  const pol = (x, z) => Math.hypot(x - W.ax, z - W.az), inFan = (x, z, e = 0) => Math.abs(x) < (z - W.az) * W.tan + e;
  G.paint([-64, 14, 64, 62], (x, z) => Math.max(sdBox(-61, 16, 61, 80, 9)(x, z), -(pol(x, z) - (W.rs - 1.5)), G.rd[G.k(x, z)] < R.half + 0.5 ? 1 : -1, Math.abs(x) - ((z - W.az) * W.tan + 13)), (x, z) => { const r = pol(x, z) + N(x, z, 6) * 3; return r < 99.2 ? M.sandWet : M.sand; }, { h: (x, z) => { const r0 = pol(x, z), r = r0 + N(x, z, 5) * 3 * smooth(106, 110, r0); return clamp((r - W.rs) * 0.055 - 0.25, -0.5, 0.75); }, sub: M.sand });
  G.each(-52, -15, 52, 44, (k, x, z) => {
    const r = pol(x, z); if (z < -14 || !inFan(x, z)) return; if (r > W.rs + 1.5) return;
    const t = clamp((r - W.rDeep) / (W.rs - W.rDeep), 0, 1), e = Math.abs(x) - (z - W.az) * W.tan;
    let h = lerp(W.deep, W.level, t); if (r > W.rs) h = W.level; if (r > W.rs - 1.5) h = Math.min(h + 0.0, W.level);
    G.h[k] = h; const ring = ((r - 44) % 8 + 8) % 8, lane = Math.abs(Math.atan2(x, z - W.az)) ; 
    let m = M.poolA; if (r < 72 && ring < 0.5) m = M.poolLine; if (r < 90 && Math.abs(lane - W.ang / 2) < 0.0035 * 60 / r) m = M.poolLine; if (r > 90) m = r > 93.5 ? M.sandWet : m;
    if (e > -0.5) m = M.poolLine; G.top[k] = m; G.sub[k] = M.poolB; G.lev[k] = W.level; G.body[k] = 1;
  });
  // 造浪池两侧木平台
  G.each(-64, -15, 64, 33, (k, x, z) => { const e = Math.abs(x) - (z - W.az) * W.tan; if (e >= 0 && e < 11 && z > -14 && z < 30 && G.rd[k] > R.half + 0.5) { const dh = Math.ceil(clamp((21 - z) / 3, 0, 1) * 4) * 0.25; if (e < 0.75) { G.top[k] = M.coping; G.h[k] = dh + 0.25; G.sub[k] = M.poolB; } else if (e < 9) { G.top[k] = M.wood; G.h[k] = dh; G.sub[k] = M.wood2; } else if (e < 9.5) { G.top[k] = M.wood3; G.h[k] = dh; G.sub[k] = M.wood2; } else { G.top[k] = M.curb; G.h[k] = 0; } } });

  // ---- 漂流河 ----
  G.each(-172, -46, 172, 80, (k, x, z) => {
    const d = G.rd[k], hw = R.half; if (d > hw + 0.62) return; const inT = x > L.TUNNEL.x0 && x < L.TUNNEL.x1;
    if (d <= hw) { G.riverTop ||= new Float32Array(G.h.length); G.riverTop[k] = G.h[k]; const s = G.rs[k]; G.h[k] = R.bed + (d > hw - 0.5 ? 0.25 : 0); G.top[k] = d > hw - 0.5 ? M.poolLine : (Math.floor(s / 24) & 1) && d < 0.5 ? M.poolLine : M.poolA; G.sub[k] = M.poolB; G.lev[k] = R.level; G.body[k] = 2; }
    else if (!(inT && z < -8)) { G.h[k] = 0.25; G.top[k] = (Math.floor(G.rs[k] / 12) & 1) ? M.coping : M.copingB; G.sub[k] = M.poolB; }
  });
  // ---- 其余池子 ----
  L.POOLS.forEach((p, n) => {
    const f = poolSdf(p), b = poolBox(p), natural = p.id.startsWith('pond') || p.id === 'spFall', spa = p.id.startsWith('spa'), rimW = spa ? 0.9 : 0.62;
    G.each(...b, (k, x, z) => {
      const d = f(x, z) + (natural ? N(x, z, 3) * 1.6 : 0); if (d >= rimW + (natural ? 0.6 : 0)) return;
      if (d < 0) { G.h[k] = p.bed + (d > -0.5 ? 0.25 : 0); G.top[k] = natural ? (noise2(x, z) > 0.5 ? M.rockWet : M.rock2) : d > -0.5 ? M.poolLine : M.poolA; G.sub[k] = natural ? M.rockWet : M.poolB; G.lev[k] = p.level; G.body[k] = 3 + n; }
      else if (natural) { G.h[k] = p.level + 0.25 + (cell2(x / 0.9, z / 0.9) > 0.6 ? 0.5 : 0); G.top[k] = cell2(x / 0.9, z / 0.9) > 0.5 ? M.rock : M.rock3; G.sub[k] = M.rock2; G.rock[k] = 1; }
      else { const c = Math.floor(Math.atan2(z - (b[1] + b[3]) / 2, x - (b[0] + b[2]) / 2) * 12) & 1; G.h[k] = p.level + (p.id === 'kids' ? 0.25 : 0.5); G.top[k] = spa ? (cell2(x / 0.8, z / 0.8) > 0.5 ? M.rock3 : M.rock) : c ? M.coping : M.copingB; G.sub[k] = spa ? M.rock : M.poolB; }
    });
  });
  // 池边铺装（给没有步道的池子留一圈浅色地面）
  for (const id of ['activity', 'coaster', 'spExtreme', 'spHole', 'spHelix', 'spRace', 'spLoop', 'spFamily', 'spTwin', 'spShort']) {
    const p = L.POOLS.find(q => q.id === id), f = poolSdf(p), b = poolBox(p), w = id === 'activity' || id === 'coaster' ? 4.5 : 3.2;
    G.each(b[0] - 3, b[1] - 3, b[2] + 3, b[3] + 3, (k, x, z) => { const d = f(x, z); if (d < 0.62 || d > w || G.body[k] || G.rock[k] || G.h[k] > 0.9 || G.rd[k] < R.half + 0.62) return; G.top[k] = d > w - 0.5 ? M.curb : slab(x, z); G.h[k] = 0; G.sub[k] = M.tileB; });
  }
  // 后排步道以外的池间空地铺草，已由基底给出
  return G;
}

// 把地面图落成体素
export function groundToVoxels(ctx) {
  const { G, W } = ctx, y0 = W.o[1]; let mx = 0;
  // 整块在地下的区块直接标为实心
  const N1 = W.n[1];
  for (let cz = 0; cz < W.n[2]; cz++) for (let cx = 0; cx < W.n[0]; cx++) {
    let lo = 1e9; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const gi = W.o[0] + cx * 16 + i - Math.round(G.x0 / S), gj = W.o[2] + cz * 16 + j - Math.round(G.z0 / S); const k = clamp(gi, 0, G.nx - 1) + clamp(gj, 0, G.nz - 1) * G.nx; const v = Math.round(G.h[k] / S); if (v < lo) lo = v; }
    for (let cy = 0; cy < N1; cy++) if (y0 + cy * 16 + 16 <= lo - 2) W.table[cx + W.n[0] * (cy + N1 * cz)] = -2;
  }
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const k = i + j * G.nx, x = i + Math.round(G.x0 / S), z = j + Math.round(G.z0 / S), hi = Math.round(G.h[k] / S), top = G.top[k], sub = G.sub[k]; if (hi > mx) mx = hi;
    for (let y = y0; y < hi; y++) {
      const cy = (y - y0) >> 4; if (W.table[((x - W.o[0]) >> 4) + W.n[0] * (cy + N1 * ((z - W.o[2]) >> 4))] === -2) { y = y0 + cy * 16 + 15; continue; }
      let m = y === hi - 1 ? top : sub; if (G.rock[k] && y < hi - 1) { const c = cell2((x + y * 0.31) / 7, (y + z * 0.17) / 4 + 9); m = c > 0.7 ? M.rock3 : c > 0.35 ? M.rock : M.rock2; } else if (y < hi - 3 && !G.body[k]) m = sub === M.soil && y < hi - 4 ? M.soil : sub;
      W.set(x, y, z, m);
    }
  }
  ctx.maxH = mx * S;
}
