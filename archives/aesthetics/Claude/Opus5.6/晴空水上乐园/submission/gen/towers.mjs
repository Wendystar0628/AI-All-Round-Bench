// 晴空塔、两翼滑道塔、登山台阶、泳圈输送带、出发平台
import { clamp, lerp, TAU } from './lib/math.mjs';
import { M } from '../shared/palette.js';
import * as L from '../shared/layout.js';
import { Board, projectSign, logoRing, rail, railPoly } from './signs.mjs';
const S = 0.25;
// 沿坐标轴的斜撑
function brace(W, x0, y0, z0, x1, y1, z1, m) { const n = Math.round(Math.abs(y1 - y0) / S); for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t), y = lerp(y0, y1, t); W.box(x - 0.13, y, z - 0.13, x + 0.38, y + S, z + 0.38, m); } }
export function spiral(ctx, x, z, r, y0, y1, a0, pal) { // 盘旋楼梯：每圈升 4m
  const W = ctx.W, F = ctx.F, n = Math.round((y1 - y0) / S); W.cyl(x, z, 0.62, y0, y1 + 1, (X, y) => Math.floor(y / 2) & 1 ? pal : M.white);
  for (let i = 0; i < n; i++) { const a = a0 + i / 16 * TAU, y = y0 + i * S, da = TAU / 16 * 0.72; W.fill(x - r, y, z - r, x + r, y + S, z + r, (X, Y, Z) => { const dx = X - x, dz = Z - z, q = Math.hypot(dx, dz); if (q > r || q < 0.6) return null; let d = Math.atan2(dz, dx) - a; d -= TAU * Math.round(d / TAU); return Math.abs(d) < da ? (q > r - 0.3 ? M.white : M.wood3) : null; }); const hx = x + Math.cos(a) * (r - 0.1), hz = z + Math.sin(a) * (r - 0.1); F.box(hx, y + S, hz, hx + 0.125, y + 1.25, hz + 0.125, M.white); for (let k = 0; k < 6; k++) { const b = a + (k / 6) * TAU / 16; const X = x + Math.cos(b) * (r - 0.1), Z = z + Math.sin(b) * (r - 0.1), yy = y + 1.25 + k / 6 * S; F.box(X, yy, Z, X + 0.125, yy + 0.125, Z + 0.125, pal); } }
}
export function platform(ctx, b, y, { hole = 0, x = 0, z = 0, edge = M.sky, floor = M.wood3, gaps = [] } = {}) {
  const W = ctx.W; W.fill(b[0], y - 0.5, b[1], b[2], y, b[3], (X, Y, Z) => { if (hole && Math.hypot(X - x, Z - z) < hole) return null; const e = Math.min(X - b[0], b[2] - X, Z - b[1], b[3] - Z); return e < 0.25 ? edge : Y > y - 0.25 ? (e < 0.75 ? M.white : floor) : M.white; });
  const sides = [['N', b[0], b[1], b[2], b[1]], ['S', b[0], b[3] - 0.125, b[2], b[3] - 0.125], ['W', b[0], b[1], b[0], b[3]], ['E', b[2] - 0.125, b[1], b[2] - 0.125, b[3]]];
  for (const [s, x0, z0, x1, z1] of sides) { const horiz = z0 === z1, cuts = gaps.filter(g => g[0] === s).map(g => [g[1], g[2]]).sort((p, q) => p[0] - q[0]); let c = horiz ? x0 : z0; const end = horiz ? x1 : z1; for (const [p, q] of [...cuts, [end, end]]) { if (p > c + 0.2) horiz ? rail(ctx.F, c, z0, p, z0, y, { top: edge }) : rail(ctx.F, x0, c, x0, p, y, { top: edge }); c = Math.max(c, q); } }
}
// 塔架：四角柱分色 + 环梁 + 斜撑
function frame(ctx, t, pal, pal2, levels, topY) {
  const W = ctx.W, h = t.half, cw = 0.75; for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = t.x + sx * (h - cw / 2), z = t.z + sz * (h - cw / 2); W.box(x - cw / 2, t.base - 1, z - cw / 2, x + cw / 2, topY, z + cw / 2, (i, j) => { const b = ((j * S - t.base) % 4.5 + 4.5) % 4.5; return b > 3 ? pal : M.white; }); W.box(x - 0.75, t.base - 0.5, z - 0.75, x + 0.75, t.base + 0.5, z + 0.75, M.trim); }
  for (let i = 0; i + 1 < levels.length; i++) { const y0 = levels[i], y1 = levels[i + 1] - 0.5; for (const s of [-1, 1]) { const q = s * (h - cw / 2); W.box(t.x - h, y1 - 0.25, t.z + q - 0.25, t.x + h, y1 + 0.25, t.z + q + 0.25, M.white); W.box(t.x + q - 0.25, y1 - 0.25, t.z - h, t.x + q + 0.25, y1 + 0.25, t.z + h, M.white); const c = i & 1 ? pal2 : M.white; brace(W, t.x - h + 0.75, y0, t.z + q - 0.13, t.x + h - 1, y1, t.z + q - 0.13, c); brace(W, t.x + h - 1, y0, t.z + q - 0.13, t.x - h + 0.75, y1, t.z + q - 0.13, c); brace(W, t.x + q - 0.13, y0, t.z - h + 0.75, t.x + q - 0.13, y1, t.z + h - 1, c); } }
}
export function canopy(W, x0, z0, x1, z1, y, m, m2, { rise = 4, posts = true, py = 0 } = {}) { // 阶梯收分的四坡顶
  const n = rise * 2; for (let i = 0; i < n; i++) { const a = i * 0.5; if (x1 - x0 - 2 * a < 0.5 || z1 - z0 - 2 * a < 0.5) break; W.box(x0 + a, y + i * 0.25, z0 + a, x1 - a, y + (i + 1) * 0.25, z1 - a, (X, Y, Z) => { const e = Math.min(X * S - x0 - a, x1 - a - X * S - S, Z * S - z0 - a, z1 - a - Z * S - S); return i === 0 && e < 0.2 ? M.white : (Math.floor((X + Z) / 6) & 1) ? m : m2; }); }
  if (posts) for (const [x, z] of [[x0 + 0.5, z0 + 0.5], [x1 - 0.75, z0 + 0.5], [x0 + 0.5, z1 - 0.75], [x1 - 0.75, z1 - 0.75]]) W.box(x, py, z, x + S, y, z + S, M.white);
}
// 登山台阶/坡道：沿折线把地形修成台阶
export function trail(ctx, pts, w, { mat = M.tileA, edge = M.curb, rails = true, clear = 3.5, under = M.rock2 } = {}) {
  const W = ctx.W, F = ctx.F; let seg = 0; const cells = new Map();
  for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), r = w / 2; const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r; for (let k = Math.floor(z0 / S); k < z1 / S; k++) for (let a = Math.floor(x0 / S); a < x1 / S; a++) { const x = (a + 0.5) * S, z = (k + 0.5) * S, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len), 0, 1), d = Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t); if (d >= r) continue; const key = a + ',' + k, c = cells.get(key); if (!c || d < c[0]) cells.set(key, [d, lerp(ay, by, t)]); } seg += len; }
  for (const [key, [d, y]] of cells) { const [a, k] = key.split(',').map(Number), top = Math.round(y / S); for (let q = top; q < top + clear / S; q++) if (!ctx.slideOwn.has(a + 4096 * (q + 1024 * k))) W.set(a, q, k, 0); W.set(a, top - 1, k, d > w / 2 - 0.4 ? edge : mat); for (let q = top - 2; q > top - 60 && !W.get(a, q, k); q--) W.set(a, q, k, under); for (let q = top - 2; q > top - 4; q--) W.set(a, q, k, under); }
  if (rails) for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len * (w / 2 - 0.2), nz = (bx - ax) / len * (w / 2 - 0.2), n = Math.round(len / 0.125); for (const s of [-1, 1]) for (let j = 0; j <= n; j++) { const t = j / n, x = lerp(ax, bx, t) + nx * s, z = lerp(az, bz, t) + nz * s, y = Math.round(lerp(ay, by, t) / S) * S; if (j % 12 === 0) F.box(x, y, z, x + 0.125, y + 1, z + 0.125, M.white); const yy = lerp(ay, by, t) + 0.95; F.box(x, yy, z, x + 0.125, yy + 0.125, z + 0.125, M.wood2); } }
}
function conveyor(ctx, a, b, w = 1.6) { // 泳圈输送带：两侧白梁，深色皮带，支腿；沿 x 或 z 方向倾斜上升
  const W = ctx.W, alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(len / 0.12), cells = new Set(), blocked = (X, Y, Z) => ctx.slideOwn.has(X + 4096 * (Y + 1024 * Z));
  const put = (X, Y, Z, m) => { if (!blocked(X, Y, Z)) W.set(X, Y, Z, m); };
  for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), z = lerp(a[2], b[2], t); for (let q = -w / 2 - 0.25; q < w / 2 + 0.25; q += S) { const e = Math.abs(q + 0.125) > w / 2 - 0.05, X = Math.floor((x + (alongX ? 0 : q)) / S), Y = Math.floor(y / S), Z = Math.floor((z + (alongX ? q : 0)) / S), k = X + ',' + Y + ',' + Z; if (cells.has(k)) continue; cells.add(k); if (e) { put(X, Y, Z, M.sky); put(X, Y + 1, Z, M.white); put(X, Y - 1, Z, M.white); } else { put(X, Y, Z, M.belt); put(X, Y - 1, Z, M.white); } } }
  for (let i = 1; i < 7; i++) { const t = i / 7, x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t) - 0.5, z = lerp(a[2], b[2], t); for (const s of [-1, 1]) { const o = s * (w / 2 - 0.1), X = Math.round((x + (alongX ? 0 : o)) / S), Z = Math.round((z + (alongX ? o : 0)) / S); let g = Math.floor(y / S), hit = false; while (g > -14 && !W.get(X, g, Z)) { if (blocked(X, g, Z)) { hit = true; break; } g--; } if (hit || blocked(X, g, Z)) continue; for (let q = g; q < y / S; q++) W.set(X, q, Z, Math.floor(q / 10) & 1 && q % 10 < 2 ? M.sky : M.white); } }
  ctx.park.conveyors ||= []; ctx.park.conveyors.push({ a, b, x: alongX ? 1 : 0 });
}
// 出发门架：项目牌 + 彩色门楣 + 泳圈出口小屋
function gate(ctx, x, y, z, face, no, tint) { const F = ctx.F; const w = 46 * 0.125, ux = face === 'S' || face === 'N'; const ox = face === 'S' ? x - w / 2 : face === 'N' ? x + w / 2 : x, oz = face === 'E' ? z + w / 2 : face === 'W' ? z - w / 2 : z; projectSign(F, [ox, y + 5.4, oz], face, no, { tint }); for (const s of [-1, 1]) { const px = ux ? x + s * 2 : x, pz = ux ? z : z + s * 2; F.box(px - 0.125, y, pz - 0.125, px + 0.125, y + 2.75, pz + 0.125, M.white); } }

export default async function (ctx, log) {
  const W = ctx.W, F = ctx.F, T = L.TOWER, X = L.XTOWER, R = L.FTOWER;
  // ---- 晴空塔 ----
  frame(ctx, T, M.sky, M.sky3, [T.base, 17.5, T.low, 25, T.mid, 32.5, 37, T.top], T.roof);
  spiral(ctx, T.x, T.z, 3.1, T.base, T.top, 0.4, M.sky);
  platform(ctx, [-7.5, -105.5, 7.5, -90.5], T.low, { hole: 3.3, x: T.x, z: T.z, gaps: [['E', -104.2, -100.8]] });
  platform(ctx, [-8, -106, 12.25, -91.75], T.mid, { hole: 3.3, x: T.x, z: T.z, gaps: [['W', -102.4, -99.4], ['W', -97.9, -94.9], ['S', 2.25, 11.5]], edge: M.lemon });
  platform(ctx, [-7.5, -105.5, 7.5, -89.5], T.top, { hole: 3.3, x: T.x, z: T.z, gaps: [['E', -99.6, -96.4], ['W', -105.4, -103.2], ['S', -3.75, -0.25]] });
  W.fill(-3.2, T.top - 0.5, -92, -0.8, T.top, -89.4, (x, y, z) => Math.hypot(x + 2, z + 90.7) < 1 ? 0 : null);
  canopy(W, -8, -106, 8, -90, T.roof, M.roofSky, M.roofSky2, { rise: 1.5, posts: false }); W.box(-6, T.roof - 0.5, -104, 6, T.roof, -92, M.white);
  canopy(W, 1.75, -98, 12.25, -90.5, T.mid + 4.5, M.lemon, M.white, { rise: 1.25, py: T.mid }); canopy(W, -13, -103.5, -6.25, -93.5, T.mid + 4.25, M.sky, M.white, { rise: 1, posts: false }); for (const z of [-103, -94.25]) W.box(-12.5, T.mid - 1, z, -12.25, T.mid + 4.25, z + S, M.white);
  canopy(W, 6, -105.5, 11.5, -99.5, T.low + 4, M.mint, M.white, { rise: 1, posts: false });
  // 塔顶圆环标志与风向袋旗杆
  W.box(-0.75, T.roof + 1.25, -98.75, 0.75, T.roof + 3.25, -97.25, M.white); logoRing(F, 0, 54, -98, 3.75, 'S', 0.5); logoRing(F, 0, 54, -98, 3.75, 'N', 0.5); W.fill(-4, 50, -98.25, 4, 58, -97.75, (x, y) => { const q = Math.hypot(x, y - 54); return q < 4 && q > 3.72 ? M.white : null; });
  F.box(4.9, 47.5, -98, 5.125, 57.75, -97.75, M.white); F.box(4.75, 57.6, -98.125, 5.25, 58, -97.625, M.lemon); ctx.park.windsock = [5.0, 57.2, -97.875];
  // 发射舱
  W.fill(-3.4, T.top, -92.2, -0.6, T.top + 3.5, -89.2, (x, y, z) => { const q = Math.hypot(x + 2, z + 90.7); return q < 1 ? 0 : q < 1.36 ? [y > T.top + 3.2 || y < T.top + 0.25 ? M.gWhite : M.glassPink, (x + 2) / q, 0, (z + 90.7) / q] : null; }); W.cyl(-2, -90.7, 1.4, T.top + 3.5, T.top + 3.75, M.gPink); ctx.park.capsule = { x: -2, y: T.top, z: -90.7, h: 3.5 };
  F.box(-3.5, T.top + 3.75, -89.9, -0.5, T.top + 4.5, -89.64, M.gWhite); F.box(-3.5, T.top + 3.75, -89.9, -0.5, T.top + 3.88, -89.5, M.rose); ctx.park.launchLamps = [-2.9, -2.3, -1.7, -1.1].map(x => [x, T.top + 4.19, -89.62]);
  projectSign(F, [0.75, T.top + 4.7, -89.25], 'S', 5, { tint: M.rose }); for (const x of [1.75, 5.5]) F.box(x, T.top, -89.5, x + 0.25, T.top + 2.1, -89.25, M.white); gate(ctx, 7.7, T.top, -98, 'E', 6, M.lav); gate(ctx, 6.9, T.mid + 1.2, -90.4, 'S', 8, M.sky2); projectSign(F, [-13.1, T.mid + 5.2, -93.4], 'S', 7, { tint: M.sky2 }); projectSign(F, [6.2, T.low + 5.2, -99.4], 'S', 9, { tint: M.mint3 });
  { const B = new Board(F, [-7.4, T.roof + 3.5, -91.4], 'S'); for (const q of [12, 104]) B.rect(q, 20, 3, 14, M.white, { t: -2, d: 2 }); B.rect(0, 0, 118, 24, M.sky2, { r: 6, d: 2 }).rect(1, 1, 116, 22, M.white, { r: 5, t: 2 }).icon('tower', 5, 4, M.sky2, M.lemon, { t: 3 }); B.num(4, 25, 3, M.sky2, { t: 3 }); B.text('t16:晴空塔', 54, 4, M.sky2, { t: 3 }); }
  log('sky tower');
  // ---- 极限区塔 ----
  frame(ctx, X, M.mint, M.lav, [X.base, 12, 16, X.low, 23.2, X.top], 31); spiral(ctx, X.x, X.z, 2.7, X.base, X.top, 1, M.mint);
  platform(ctx, [-109.5, -103.5, -98.5, -92.5], X.low, { hole: 2.9, x: X.x, z: X.z, edge: M.mint, gaps: [['S', -105.8, -102.2], ['E', -103.5, -101]] }); platform(ctx, [-109.5, -103.5, -98.5, -92.5], X.top, { hole: 2.9, x: X.x, z: X.z, edge: M.mint, gaps: [['W', -98.8, -95.6], ['E', -99.2, -96]] });
  canopy(W, -110.5, -104.5, -97.5, -91.5, 31, M.mint, M.mint2, { rise: 1.5, posts: false }); W.box(-104.25, 32.25, -98.25, -103.75, 35.75, -97.75, M.white); logoRing(F, -104, 34.4, -98, 1.75, 'S', 0.375); logoRing(F, -104, 34.4, -98, 1.75, 'N', 0.375);
  projectSign(F, [-109.6, X.top + 4.2, -92.3], 'S', 10, { tint: M.mint3 }); projectSign(F, [-103.4, X.top + 4.2, -92.3], 'S', 11, { tint: M.gold }); projectSign(F, [-109.6, X.low + 4.4, -92.3], 'S', 12, { tint: M.sky2 }); projectSign(F, [-103.4, X.low + 4.4, -92.3], 'S', 13, { tint: M.navy });
  // ---- 家庭区塔 ----
  frame(ctx, R, M.pink, M.lemon, [R.base, 9.5, R.low, R.top], 22.75); spiral(ctx, R.x, R.z, 2.6, R.base, R.top, 2, M.pink);
  platform(ctx, [98.5, -97.5, 109.5, -86.5], R.low, { hole: 2.8, x: R.x, z: R.z, edge: M.pink, gaps: [['S', 101.2, 106.6]] }); platform(ctx, [98.5, -97.5, 109.5, -86.5], R.top, { hole: 2.8, x: R.x, z: R.z, edge: M.pink, gaps: [['E', -96, -92.8], ['E', -91.4, -88.6], ['N', 102, 106]] });
  canopy(W, 97.5, -98.5, 110.5, -85.5, 22.75, M.pink, M.pink2, { rise: 1.5, posts: false }); W.box(103.75, 24, -92.25, 104.25, 26.5, -91.75, M.white); logoRing(F, 104, 25.7, -92, 1.5, 'S', 0.375); logoRing(F, 104, 25.7, -92, 1.5, 'N', 0.375);
  projectSign(F, [98.6, R.top + 4, -86.2], 'S', 15, { tint: M.rose }); projectSign(F, [104.4, R.top + 4, -86.2], 'S', 17, { tint: M.gold }); projectSign(F, [101, R.low + 4.4, -86.2], 'S', 14, { tint: M.coral });
  // ---- 输送带 ----
  conveyor(ctx, [-36, 9.4, -104.4], [-7, 42.4, -104.4]); conveyor(ctx, [-96.6, 1.8, -71], [-99.6, 26.9, -93.2]); conveyor(ctx, [110.8, 1.2, -56], [108.4, 18.9, -87.4]);
  // ---- 登山台阶 ----
  trail(ctx, [[22.5, 0, -52], [22.5, 4.5, -61], [22.5, 4.5, -63], [22.5, 9, -72], [22.5, 9, -76.5], [22.5, 13, -84.5], [18, 13, -88], [8, 13, -89.5]], 3.5, { mat: M.tileA });
  trail(ctx, [[-106.5, 0, -52.5], [-106.5, 1.25, -56], [-106.5, 1.25, -77], [-106.5, 8, -90.5], [-104, 8, -93]], 3, { mat: M.tileA });
  trail(ctx, [[107.5, 0, -52], [107.5, 2.5, -60], [107.5, 3, -68], [106, 5.5, -80], [104, 5.5, -88]], 3, { mat: M.tileA });
  // 山路：跨过隧道上方
  trail(ctx, [[-88, 0, -34], [-82.5, 2.75, -36.5], [-76, 6, -39], [-66, 6.25, -38], [-62.5, 6.25, -30], [-66.5, 6.25, -21.5], [-74, 5.5, -19], [-81, 2.75, -16.5], [-87.5, 0, -15.5]], 3, { mat: M.wood, edge: M.wood2, under: M.rock });
  trail(ctx, [[-45.5, 0, -34], [-51, 3, -36.5], [-57, 6, -38], [-66, 6.25, -38]], 2.5, { mat: M.wood, edge: M.wood2, under: M.rock });
}
