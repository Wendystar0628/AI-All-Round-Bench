// 三处独立舱室：舰桥、动力核心中庭、导能长廊（机库在旗舰舷外舱体内）
import { M } from '../materials.js';
import { hash } from '../math.js';
import { armor, leaf, beamX, ribs, pl, oct } from './kit.js';

/* —— 舰桥：130 × 60 × 130，中枢下沉，两侧退台，前方观景口 —— */
export const BRIDGE = { bounds: [0, -8, 0, 84, 76, 160], pivot: [0, 0, 0], mirror: true, vol: 2, bounce: 1, chunk: 40 };
export function buildBridge(g) {
  const W = 65, H = 60, Z0 = 10, Z1 = 140;
  // 外壳围合：墙、地、顶
  g.fill(0, -8, 0, 84, 76, 160, (x, y, z) => { // 顶部两级倒角
    const ch = x + (y - H) * 1.1 - W + 16, out = Math.max(x - W, y - H, -y, Z0 - z, z - Z1, ch); if (out < 0) return 0; if (out > 9) return z > Z1 + 9 ? 0 : -1; if (z >= Z1) return M.WALL2;
    if (x >= W) { const s = (z - Z0) % 32; return s < 5 ? (out < 1 ? M.WALL : M.DEEP2) : (y % 20 > 16 ? (out < 2 ? M.DEEP2 : M.DEEP) : out < 1 ? M.WALL2 : M.DEEP); }
    if (y >= H || ch >= 0) return out < 1 ? ((z - Z0) % 16 < 3 ? M.WALL : M.GRAPH2) : M.DEEP; return M.DEEP2;
  });
  // 地面
  g.fill(0, -1, Z0, W, 0, Z1, (x, y, z) => { const r = Math.hypot(x + 0.5, z - 74); if (r > 33 && r < 35) return M.GOLD_DIM; if (x > 13 && x < 15 && r > 36) return z % 9 < 6 ? M.GUIDE : M.DEEP2; return (Math.floor(r / 7) % 2 && r < 34) || z % 18 === 0 ? M.FLOOR2 : M.FLOOR; });
  // 观景口：宽阔梯形开口，叉形竖框
  g.fill(0, 6, Z1 - 1, W, 52, Z1 + 12, (x, y, z) => { const k = z - Z1, hw = 60 - Math.max(0, y - 34) * 0.9 - Math.max(0, 14 - y) * 0.8 + (k > 3 ? 3 : 0); if (y < 9 || y > 50 || x > hw) return -1; if (x > hw - 3 || y > 47 || y < 12) return k < 1 ? M.STEEL : k < 7 ? M.BRONZE : M.DEEP2; const m = x > 19 && x < 23, m2 = x > 21 + Math.max(0, y - 26) * 0.5 && x < 24.5 + Math.max(0, y - 26) * 0.5; return m2 && k > 1 && k < 7 ? (k < 3 ? M.GRAPH : M.WALL) : 0; });
  leaf(g, { xa: 2, ya: 53, xb: 50, yb: 49, za: 112, zb: 130, tip: 18, back: 8, th: 5, n: 6, slit: false, dark: true }); // 口上甲叶
  g.box(0, 8, 131, 60, 10, 140, M.GRAPH); g.box(0, 10, 136, 58, 11, 140, M.STEEL); g.box(0, 7, 130, 58, 8, 131, M.GUIDE);
  // 退台：两侧两层
  const deck = (x0, y, za, zb) => { g.box(x0, y - 3, za, W, y, zb, M.WALL2); g.box(x0 - 1, y - 4, za, x0 + 2, y, zb, M.GRAPH); g.box(x0 - 1, y - 1, za, x0, y, zb, M.GOLD_DIM); g.box(x0 + 2, y - 1, za, W, y, zb, M.FLOOR); g.box(x0, y + 5, za, x0 + 1, y + 6, zb, M.STEEL); for (let z = za + 2; z < zb; z += 12) g.box(x0, y, z, x0 + 1, y + 6, z + 1, M.STEEL); };
  deck(37, 8, 14, 128); deck(50, 25, 18, 124); g.box(39, 0, 14, W, 5, 128, M.DEEP2); g.fill(38, 0, 14, 39, 5, 128, (x, y, z) => z % 14 < 9 && y > 0 && y < 4 ? M.DEEP : M.WALL2); ribs(g, 51, 8, 20, 54, 22, 124, 2, 26, 4, M.GRAPH);
  for (let z = 22; z < 124; z += 26) { g.box(48, 17, z, 56, 22, z + 5, M.WALL); g.box(44, 20, z + 1, 52, 22, z + 4, M.BRONZE); }
  // 控制台（面向前方 / 中枢）
  const cons = (x, y, z, w, m) => { const gl = m === M.SCREEN2 ? M.GLASS_WARM : M.GLASS_SCREEN; // 薄台面 + 按键光点 + 立起的透光屏
    g.box(x + 1, y, z + 1, x + w - 1, y + 3, z + 4, M.GRAPH2); g.box(x + 1, y + 1, z, x + w - 1, y + 2, z + 1, m === M.SCREEN2 ? M.GOLD_DIM : M.ICE_DIM); g.box(x, y + 3, z - 1, x + w, y + 4, z + 5, M.GRAPH); g.box(x, y + 3, z - 2, x + w, y + 4, z - 1, M.STEEL);
    for (let i = 1; i < w - 1; i++) { if (i % 3) g.box(x + i, y + 4, z, x + i + 1, y + 5, z + 1, i % 3 === 1 ? m : M.STEEL); if (i % 4 !== 2) g.box(x + i, y + 4, z + 2, x + i + 1, y + 5, z + 3, i % 4 === 3 ? M.WIN : M.DEEP2); }
    g.box(x + 1, y + 4, z + 4, x + 2, y + 13, z + 5, M.STEEL); g.box(x + w - 2, y + 4, z + 4, x + w - 1, y + 13, z + 5, M.STEEL); g.box(x + 2, y + 6, z + 4, x + w - 2, y + 12, z + 5, gl); g.box(x + 1, y + 12, z + 4, x + w - 1, y + 13, z + 5, M.GRAPH); };
  for (let k = 0; k < 6; k++) { const z = 24 + k * 17; cons(41, 8, z, 9, k % 3 === 1 ? M.SCREEN2 : M.SCREEN); cons(53, 25, z + 6, 10, k % 3 === 2 ? M.SCREEN2 : M.SCREEN); if (k !== 2 && k !== 3) cons(20, 0, z + 2, 12, k % 2 ? M.SCREEN : M.SCREEN2); }
  // 悬置显示板：不同大小与高度
  const pane = (x0, y0, x1, y1, z, m) => { g.box(x0, y0, z, x1, y1, z + 1, m); g.box(x0 - 1, y1, z - 1, x1 + 1, y1 + 1, z + 2, M.GRAPH); g.box(x0 - 1, y0 - 1, z, x1 + 1, y0, z + 1, M.STEEL); g.box((x0 + x1) / 2 - 1, y1 + 1, z, (x0 + x1) / 2 + 1, 62, z + 1, M.DEEP2); };
  pane(43, 20, 52, 30, 40, M.GLASS_SCREEN); pane(43, 34, 53, 44, 58, M.GLASS_WARM); pane(39, 31, 51, 44, 106, M.GLASS_SCREEN); pane(47, 35, 56, 45, 80, M.GLASS_SCREEN); pane(54, 38, 63, 48, 62, M.GLASS_WARM); pane(54, 38, 63, 50, 104, M.GLASS_SCREEN); pane(6, 38, 20, 47, 28, M.GLASS_SCREEN);
  // 侧壁大屏
  for (let k = 0; k < 4; k++) { g.box(64, 33, 22 + k * 27, 65, 47, 40 + k * 27, k % 2 ? M.SCREEN2 : M.SCREEN); g.box(64, 47, 20 + k * 27, 65, 49, 42 + k * 27, M.STEEL); g.box(64, 12, 24 + k * 27, 65, 17, 38 + k * 27, M.ICE_DIM); }
  // 跨空梁架：三道叉形大梁
  for (const z of [34, 66, 98, 120]) g.fill(0, 40, z, W, H, z + 7, (x, y, zz) => { const c = 56 - Math.pow(x / W, 2) * 15, e = Math.abs(zz + 0.5 - z - 3.5); if (y > c + 4 || y < c - 3 - (x > 40 ? 3 : 0)) return -1; if (y > c - 1 && y < c + 2 && x % 10 > 3 && x < 46) return e < 1 ? M.BRONZE : -1; return y < c - 2 ? (e < 1 ? M.GOLD : M.GRAPH) : e > 2.5 ? M.STEEL : M.WALL2; });
  // 中枢：层叠八角基座
  const cz = 74; for (const [r, y0, y1, m] of [[27, 0, 2, M.GRAPH], [24, 2, 4, M.WALL2], [20, 4, 7, M.GRAPH], [17, 7, 9, M.WALL], [14, 9, 11, M.GRAPH2]]) g.fill(0, y0, cz - 30, 30, y1, cz + 30, (x, y, z) => { const d = oct(x + 0.5, z + 0.5 - cz); return d < r ? (d > r - 1.2 && y === y1 - 1 ? (r === 20 || r === 14 ? M.GOLD : M.STEEL) : m) : -1; });
  g.fill(0, 11, cz - 14, 14, 12, cz + 14, (x, y, z) => { const d = oct(x + 0.5, z + 0.5 - cz); return d < 11 ? (d > 9 ? M.ICE : d > 4 ? M.ICE_DIM : M.HOLO) : -1; });
  for (const [a, b] of [[16, -16], [16, 16]]) { const z = cz + b; g.box(a, 7, z - 2, a + 4, 12, z + 2, M.GRAPH); g.box(a - 2, 10, z - 2, a + 2, 13, z + 2, M.WALL); g.box(a - 3, 13, z - 1, a, 14, z + 1, M.STEEL); g.box(a - 3, 14, z - 1, a - 1, 15, z + 1, M.ICE); g.box(a + 4, 8, z - 1, a + 5, 11, z + 1, M.GOLD); } // 四支叉臂托起投影
  for (let k = 0; k < 7; k++) { const a = 0.28 + k * 0.44; const x = Math.round(23 * Math.sin(a)), z = Math.round(cz - 23 * Math.cos(a)); g.box(x - 3, 4, z - 2, x + 3, 8, z + 2, M.WALL2); g.box(x - 2, 8, z - 1, x + 2, 9, z + 1, k % 2 ? M.SCREEN : M.SCREEN2); }
  g.fill(0, 48, cz - 24, 24, 60, cz + 24, (x, y, z) => { const d = oct(x + 0.5, z + 0.5 - cz), r = 21 - Math.max(0, y - 52); return d < r && d > r - 6 ? (y === 48 ? (d > r - 4 && d < r - 2 ? M.ICE : M.STEEL) : y < 51 ? M.GRAPH : M.WALL2) : (y > 56 && d < 18 ? M.GRAPH2 : -1); }); // 顶部环形投影器
  // 后部入口与近处竖构
  g.fill(0, 0, 8, 30, 40, 16, (x, y, z) => { const d = Math.max(x - 14, y - 26, x + y * 0.6 - 24); return d < 0 ? (z < 10 ? M.DEEP : 0) : d < 2 ? M.BRONZE : d < 4 ? M.GOLD_DIM : z < 13 ? M.WALL2 : -1; });
  g.box(30, 0, 14, 37, 40, 20, M.GRAPH); g.box(29, 36, 13, 38, 44, 22, M.WALL); g.box(31, 6, 20, 36, 32, 21, M.SCREEN); g.box(28, 0, 12, 39, 4, 23, M.WALL2);
}
// 舰桥投影：旗舰与两类护卫的缩影（发光实体，同格距）。面用半透冰青，棱边提亮，炮芯与喷口为熔金
const holo = f => g => g.fill(g.x0, g.y0, g.z0, g.x1, g.y1, g.z1, (x, y, z) => {
  const s = (a, b, c) => f(a < 0 ? -a - 1 : a, b, c), m = s(x, y, z); if (!m) return -1; if (m > 1) return m === 2 ? M.GOLD : M.ICE;
  const n = (!s(x - 1, y, z) || !s(x + 1, y, z) ? 1 : 0) + (!s(x, y - 1, z) || !s(x, y + 1, z) ? 1 : 0) + (!s(x, y, z - 1) || !s(x, y, z + 1) ? 1 : 0); return n > 1 ? M.HOLOE : M.HOLOG;
});
const st4 = (f, z, q = 5) => Math.round(f(Math.floor(z / q) * q + q / 2));
const hW = pl([[5, 4], [12, 6.4], [26, 6.6], [37, 4.4]]), hT = pl([[5, 2.6], [14, 4], [28, 4], [37, 2.4]]), fX = pl([[30, 5], [42, 7.6], [50, 7.8], [63, 5]]), fW = pl([[30, 2], [40, 2.6], [52, 1.8], [63, .7]]), fH = pl([[30, 2.4], [38, 3], [50, 2], [63, .8]]);
export const HOLOF = { bounds: [0, -7, 0, 17, 12, 64], pivot: [0, 0, 31], mirror: true };
export const buildHoloFlag = holo((x, y, z) => {
  const X = x + .5, Y = y + .5, a = Math.abs(Y);
  if (z < 5) { for (const [nx, ny, r] of [[3, 2, 2.1], [3, -2, 2.1], [7.5, 0, 1.9]]) { const d = Math.max(Math.abs(X - nx), Math.abs(Y - ny)); if (d < r) return d < 1.1 ? (z < 1 ? 0 : 2) : 1; } if (z > 3 && X < 8 && a < 4) return 1; } // 尾喷口
  if (z >= 5 && z < 37 && X < st4(hW, z) && Y < st4(hT, z) && Y > -st4(hT, z) - .5 && X + a < st4(hW, z) + st4(hT, z) - 1.5) return 1; // 主壳
  if (z >= 11 && z < 35) { if (X > 9 && X < 14.5 && a < (z % 8 === 3 ? 2 : 2.8)) return X > 10 && X < 13 && a < 1.6 ? 0 : 1; if (X > 6 && X < 9.5 && a < 1.2 && z % 8 < 3) return 1; } // 舷外机库：贯通口
  if (z >= 30 && z < 63) { const c = st4(fX, z, 6), w = Math.max(1, st4(fW, z, 6)), h = Math.max(1, st4(fH, z, 6)); if (Math.abs(X - c) < w && a < h) return 1; } // 双叉
  if (z >= 34 && z < 58) { const ring = z % 5 < 2, r = z > 53 ? 3 : ring ? 3 : 1.6, d = Math.max(X, a, (X + a) * .72); if (d < 1.1) return 2; if (d < r) return z > 53 && d < 2 ? 0 : 1; } // 主炮
  if (z >= 20 && z < 29 && X < 4 && Y > 0 && Y < 9 - (z > 26 ? 1 : 0)) return Y > 6 && z === 28 ? 3 : Y > 7 && Y < 8 && X > 3 ? 0 : 1; // 舰桥塔
  if (X > 2.5 && X < 4 && Y > 3 && Y < 11) { const zf = 12 - (Y - 3) * .7; if (z < zf && z > zf - 6) return 1; } // 双尾翼
  if (X > 11 && X < 13 && Y > 2.8 && Y < 4 && z > 13 && z < 34 && z % 4 < 2) return 3; return 0; // 炮台列
});
export const HOLOG_ = { bounds: [0, -2, 0, 4, 3, 10], pivot: [0, 0, 5], mirror: true };
export const buildHoloG = holo((x, y, z) => (z < 1 ? (x < 1 && y === 0 ? 2 : 0) : z < 7 && x < 2 && y < 2 && y > -2 ? 1 : z >= 6 && x > 0 && x < 2 && y > -2 && y < 1 && z < 10 ? 1 : z > 2 && z < 5 && x < 4 && y === 0 ? 1 : z > 2 && z < 6 && x < 1 && y === 2 ? 3 : 0));
export const HOLOV = { bounds: [0, -1, 0, 5, 2, 12], pivot: [0, 0, 6], mirror: true };
export const buildHoloV = holo((x, y, z) => (z < 1 ? (x < 1 && y === 0 ? 2 : 0) : z < 8 && x < 1 && y >= 0 && y < 2 ? 1 : z > 3 && z < 6 && x < 5 && y === 0 ? 1 : x >= 3 && z >= 3 && z < 9 && y < 1 ? 1 : x === 1 && z >= 6 && y === 0 ? 1 : 0));

/* —— 动力核心中庭：约 250 × 250 —— */
export const CORE = { bounds: [0, -140, -132, 132, 140, 132], pivot: [0, 0, 0], mirror: true, vol: 2, bounce: 1, chunk: 24 };
const oct8 = (x, z) => { x = Math.abs(x); z = Math.abs(z); return Math.max(x, z, (x + z) * 0.7071); };
export const DECKS = [[-100, 72, 0], [-62, 84, 1], [-24, 74, 2], [16, 88, 3], [54, 76, 4], [92, 86, 5]];
export function buildCore(g) {
  const R = 122;
  g.fill(0, -140, -132, 132, 140, 132, (x, y, z) => { // 八角井壁：竖肋 + 横带 + 深龛
    const X = x + 0.5, Z = z + 0.5, d = oct8(X, Z), o = Math.max(d - R, Math.abs(y + 0.5) - 134); if (o < 0) return 0; if (Math.abs(y + 0.5) >= 134) return (Math.floor(d) % 14 < 3) ? M.BRONZE : d > 44 && d < 50 ? M.ICE : d > 80 && d < 83 ? M.ICE_DIM : M.DEEP2; if (o > 9) return M.DEEP;
    const u = Math.abs(X) > Math.abs(Z) * 2.414 ? Z : Math.abs(Z) > Math.abs(X) * 2.414 ? X : (Math.abs(X) - Math.abs(Z)) * 0.7071, bay = Math.abs(((u + 200) % 25) - 12.5), row = ((y + 400) % 38);
    if (bay > 9.5) return o < 1 ? M.GRAPH : M.DEEP2; if (row < 6) return o < 1 ? M.GRAPH : M.DEEP; if (o < 4 && bay < 7.5 && row > 10 && row < 32) return 0; if (o >= 4 && o < 5 && bay < 2 && row > 12 && row < 30) return (q => q < 0.24 ? M.FLOWI : q < 0.40 ? M.FLOWY : M.DEEP2)(hash(Math.floor((u + 200) / 25), Math.floor((y + 400) / 38), 3)); return o < 1 ? (row === 35 ? M.ICE_DIM : M.WALL2) : row % 5 < 1 ? M.DEEP2 : M.DEEP;
  });
  // 环形与分叉平台
  for (const [y0, ri, k] of DECKS) g.fill(0, y0 - 9, -124, 124, y0 + 8, 124, (x, y, z) => {
    const X = x + 0.5, Z = z + 0.5, d = oct8(X, Z), a = Math.atan2(Z, X), r = ri + (Math.floor((a + 9) / 0.3927) % 2 ? 6 : 0); if (d < r || d > R) return -1; const Y = y - y0; // 边缘凹凸成叉齿
    if ((k % 2 === 0 || k === 3) && Math.abs(Math.abs(a) - 1.571) < 0.26 && d < 108) return -1; if (k % 3 === 1 && Math.abs(a) < 0.24 && d < 104) return -1;
    if (Y >= 0) { if (d < r + 1 && (Y === 5 || (Y < 5 && (Math.floor(a * 60) % 6 === 0)))) return M.STEEL; return -1; } if (Y >= -2) return d < r + 2 ? M.STEEL : Math.floor(d - r) % 13 === 9 ? M.FLOWR : Y === -1 ? (Math.floor(d / 6) % 3 ? M.FLOOR : M.FLOOR2) : M.WALL2;
    if (Y >= -5) return d < r + 1.5 ? (Y === -4 ? M.GOLD_DIM : M.GRAPH) : d < r + 5 ? M.GRAPH : Y === -3 ? (Math.floor((a + 9) / 0.1309) % 3 === 1 && Math.floor(d - r) % 17 > 11 && Math.floor((a + 9) / 0.02618) % 5 === 2 ? M.ICE : Math.floor(d - r) % 17 === 5 ? M.BRONZE : M.DEEP2) : -1; if (Math.floor((a + 9) / 0.1309) % 3 === 0 && d > r + 6) return Y > -6 - (d - r) * 0.12 ? M.GRAPH2 : -1; return -1;
  });
  // 平台上的设备簇
  for (const [y0, ri, k] of DECKS) for (let j = 0; j < 9; j++) { const a = -1.45 + j * 0.36 + hash(k, j) * 0.1, r = ri + 17 + hash(k, j, 2) * 12, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), h = 6 + Math.floor(hash(k, j, 3) * 12); if (hash(k, j, 9) < 0.25 || (Math.abs(z) > 70 && Math.abs(x) < 66)) continue; g.box(x - 4, y0, z - 4, x + 4, y0 + h, z + 4, M.WALL2); g.box(x - 5, y0, z - 5, x + 5, y0 + 2, z + 5, M.GRAPH); g.box(x - 3, y0 + h, z - 3, x + 3, y0 + h + 2, z + 3, M.GRAPH); g.box(x - 5, y0 + 4, z - 2, x - 4, y0 + h - 1, z + 2, j % 3 ? M.SCREEN2 : M.SCREEN); }
  // 八根角柱
  for (const [cx, cz] of [[50, 119], [119, 50], [119, -50], [50, -119]]) { g.box(cx - 7, -134, cz - 7, cx + 7, 134, cz + 7, M.GRAPH); g.box(cx - 9, -134, cz - 3, cx + 9, 134, cz + 3, M.WALL2); g.box(cx - 3, -134, cz - 9, cx + 3, 134, cz + 9, M.WALL2); for (let y = -120; y < 130; y += 38) g.box(cx - 10, y, cz - 10, cx + 10, y + 8, cz + 10, M.WALL); }
  // 巨型斜撑：由井壁四角伸向核心套环（上下两组）
  for (const s of [-1, 1]) g.fill(0, s > 0 ? 30 : -118, -110, 100, s > 0 ? 118 : -30, 110, (x, y, z) => {
    const X = x + 0.5, Z = Math.abs(z + 0.5), r = (X + Z) * 0.7071, t = (X - Z) * 0.7071; if (r < 34 || r > 122) return -1; const k = (r - 34) / 88, yc = s * (58 + Math.floor(k * 11) * 4), hh = 7 + k * 9, hw = 5 + k * 6, Y = y + 0.5 - yc; if (Math.abs(t) > hw || Math.abs(Y) > hh) return -1;
    if (Math.abs(t) > hw - 2.5 && Math.abs(Y) < hh - 4) return Math.floor(r) % 16 < 4 ? M.BRONZE : -1; if (Math.abs(Y) > hh - 3) return Math.floor(r) % 22 < 2 ? M.DEEP : M.WALL; if (Math.abs(t) < 1.2) return M.FLOWR; return Math.abs(Y) < 2 ? M.DEEP2 : M.GRAPH;
  });
  // 四根升降立轨：检修平台沿轨上下
  for (const s of [-1, 1]) { g.box(65, -134, s > 0 ? 21 : -24, 68, 134, s > 0 ? 24 : -21, M.GRAPH); for (let y = -118; y < 134; y += 38) g.box(64, y, s > 0 ? 20 : -25, 69, y + 2, s > 0 ? 25 : -20, M.STEEL); for (const [y0] of DECKS) g.box(66, y0 - 4, s > 0 ? 21 : -24, 84, y0 - 2, s > 0 ? 24 : -21, M.GRAPH2); }
  // 核心：六片叉形外构架夹住分节发光柱
  g.fill(0, -134, -48, 48, 134, 48, (x, y, z) => {
    const X = x + 0.5, Z = z + 0.5, r = Math.hypot(X, Z), a = Math.atan2(Z, X), ay = Math.abs(y + 0.5), bul = ay < 46 ? Math.floor((1 - ay / 46) * 5) * 2.5 : 0, ri = 12 + bul, seg = (y + 402) % 18;
    if (r < ri - (seg < 3 ? 3 : 0)) return r > ri - 6 ? (seg < 3 ? M.HOTSPOT : M.CORE) : M.CORE;
    const col = [24, 60, 104].some(q => Math.abs(ay - q) < 5); if (col && r > ri + 5 && r < 31 - (Math.abs(ay % 18) < 1 ? 1 : 0)) return Math.abs([24, 60, 104].find(q => Math.abs(ay - q) < 5) - ay) < 1 ? M.GOLD : r > 28 ? M.WALL : M.GRAPH; // 套环
    const w = ((a / 1.0472 + 6.5) % 1 - 0.5) * 1.0472 * r, out = 34 - Math.floor(Math.max(0, ay - 40) / 18) * 2 + (ay < 40 ? 3 : 0), inn = ri + 5; if (Math.abs(w) < 3.6 && r > inn && r < out) return ay % 30 < 9 && r < out - 5 ? (Math.abs(w) < 1.2 ? M.FLOWY : -1) : r > out - 2 ? M.STEEL : Math.abs(w) > 2.4 ? M.WALL2 : M.GRAPH2; return -1;
  });
}
// 旋转套环：分叉断口的大环
const ring = (R, w, h, gap, seed) => ({ def: { bounds: [-R - 4, -h - 4, -R - 4, R + 4, h + 4, R + 4], pivot: [0, 0, 0] }, build: g => g.fill(-R - 4, -h - 4, -R - 4, R + 4, h + 4, R + 4, (x, y, z) => {
  const X = x + 0.5, Z = z + 0.5, Y = y + 0.5, r = Math.hypot(X, Z), a = Math.atan2(Z, X), k = Math.abs(((a / Math.PI + 1) * 1.0) % 1 - 0.5) * 2; if (r > R + 2 || r < R - w - 2) return -1; const seg = ((a + 7) / 0.2618) % 1, node = seg < 0.18; // 两处断口，端部成叉
  const arc = k * Math.PI / 2 * R; if (arc < gap) return -1; const end = arc < gap + 16; if (end && Math.abs(Y) < h * 0.38) return arc < gap + 4 ? -1 : (r > R - w * 0.6 && r < R - w * 0.4 ? M.GOLD : -1);
  const e = node ? 2 : 0; if (r > R + e || r < R - w - e || Math.abs(Y) > h + e) return -1; if (!node && Math.abs(Y) < 1.6) return r > R - 2 ? (r < R - 1 ? (seg > 0.46 && seg < 0.72 && Math.abs(Y) < 1 ? M.ICE_DIM : M.DEEP) : -1) : r < R - w + 2 ? M.FLOWR : M.DEEP; if (Math.abs(Y) > h - 1.5 + e) return node ? M.BRONZE : M.SHELL; if (r > R - 2 + e || r < R - w + 2 - e) return node ? M.GRAPH : (Math.floor(((a + 7) / 0.0873)) % 3 ? M.SHELL2 : M.GRAPH); return M.DEEP2; }) });
export const RINGS = { ringA: ring(52, 9, 6, 14, 1), ringB: ring(57, 5, 4, 22, 2), ringC: ring(44, 6, 5, 10, 3) };

/* —— 能量装填与导能长廊：380 × 100 × 72 —— */
export const CORR = { bounds: [0, -46, 0, 74, 50, 410], pivot: [0, 0, 0], mirror: true, vol: 2, bounce: 1, chunk: 41 };
export const CORR_BAY = 46, CORR_N = 8;
export function buildCorr(g) {
  const W = 50, Y0 = -34, Y1 = 38, Lz = 372;
  g.fill(0, -46, 0, 74, 50, 410, (x, y, z) => { // 箱体与末端扩张腔
    const end = z > Lz - 26, w = end ? W + 14 : W, y0 = end ? Y0 - 6 : Y0, y1 = end ? Y1 + 6 : Y1, ch = x + Math.abs(y - 2) * 0.9 - w - 14, o = Math.max(x - w, y - y1 + 1, y0 - y, ch, z - 394); if (o < 0) return 0; if (o > 8) return M.DEEP; const s = z % 23;
    return o < 1 ? (s < 3 ? M.WALL : (y + 100) % 18 < 2 ? M.DEEP2 : M.WALL2) : M.DEEP;
  });
  // 地面：中央导槽与两侧步带
  g.fill(0, Y0 - 1, 0, W, Y0 + 3, Lz, (x, y, z) => { if (y < Y0) return x < 7 ? M.DEEP : z % 23 < 1 ? M.DEEP2 : M.FLOOR; if (x >= 9 && x < 12) return y < Y0 + 2 ? M.GRAPH : z % 6 < 4 ? M.STEEL : -1; if (x < 9 && y === Y0) return x < 2 ? M.FLOWZ : M.DEEP2; if (x > 19 && x < 21 && y === Y0) return z % 12 < 8 ? M.GUIDE : -1; return -1; });
  for (let k = 0; k <= CORR_N; k++) { // 大型框架跨间：阶梯叉框，顶部断开成双叉
    const zc = 6 + k * CORR_BAY; g.fill(0, Y0, zc - 9, W + 12, Y1 + 4, zc + 9, (x, y, z) => { const X = x + 0.5, Y = y + 0.5 - 2, dz = Math.abs(z + 0.5 - zc), g1 = dz > 7 ? 4 : dz > 4 ? 2 : 0, ix = 36 + g1, iy = 28 + g1, d = Math.max(X - ix, Math.abs(Y) - iy, (X + Math.abs(Y) * 1.15) - ix - iy * 0.70);
      if (d < 0) return -1; if (Y < 0 && X < 14) return -1; if (Y > 0 && X < 7) return d > 5 && dz < 4 ? M.BRONZE : -1; if (X < 10 && Y > 0) return dz < 6 ? M.STEEL : -1; if (d < 2) return dz < 1.5 ? M.GOLD : dz < 5 ? M.STEEL : M.GRAPH; if (d < 6) return dz > 6 ? M.SHELL2 : (Math.floor(Y + 100) % 9 < 2 ? M.DEEP2 : M.GRAPH); return dz > 7 ? (Math.floor((X + Y + 200) / 7) % 3 ? M.SHELL : M.GRAPH) : M.DEEP2; });
  }
  for (let k = 0; k < CORR_N; k++) { // 装填装置：厚重外构架 + 深色夹层 + 内部亮核
    const zc = 6 + (k + 0.5) * CORR_BAY; for (const [dy, hh] of [[-17, 15], [20, 13]]) g.fill(24, 2 + dy - hh - 2, zc - 13, W, 2 + dy + hh + 2, zc + 13, (x, y, z) => { const X = x + 0.5 - 38, Z = z + 0.5 - zc, Y = y + 0.5 - 2 - dy, r = oct(X, Z), aY = Math.abs(Y); if (aY > hh || r > 12.5) return -1;
      if (aY > hh - 3) return r < 12 ? (aY > hh - 1 ? M.GRAPH : r > 10.5 ? M.STEEL : M.SHELL) : -1; if (aY > hh - 5) return r < 9 ? M.BRONZE : -1; if (r < 4.2) return dy > 0 ? (Math.floor(Y + 50) % 7 < 5 ? M.FLOWI : M.ICE_DIM) : Math.floor(Y + 50) % 7 < 5 ? M.CORE : M.HOTSPOT; if (r < 5.4) return -1; const post = Math.abs(X) > 5.5 && Math.abs(Z) > 5.5; if (post) return r < 11.5 ? M.SHELL2 : -1; if (Math.floor(Y + 50) % 9 < 2 && r < 10 && r > 6) return M.GRAPH2; return r > 7 && r < 9 && Math.abs(X) < 1.5 ? M.BRONZE : -1; });
    g.box(30, -2, zc - 8, 46, 6, zc + 8, M.GRAPH); g.box(27, 0, zc - 5, 30, 4, zc + 5, M.STEEL); g.box(26, 1, zc - 3, 27, 3, zc + 3, M.GOLD); g.box(24, 1, zc - 9, 32, 3, zc - 7, M.BRONZE);
    // 悬置导能叉：顶部成对垂下
    g.box(12, 24, zc - 14, 17, Y1, zc + 14, M.GRAPH); g.box(13, 16, zc - 12, 16, 26, zc - 6, M.SHELL2); g.box(13, 16, zc + 6, 16, 26, zc + 12, M.SHELL2); g.box(13, 13, zc - 11, 16, 16, zc - 8, M.STEEL); g.box(13, 13, zc + 8, 16, 16, zc + 11, M.STEEL); g.box(14, 19, zc - 6, 15, 21, zc + 6, M.ICE); g.box(12, 23, zc - 5, 13, 25, zc + 5, M.ICE_DIM);
  }
  // 纵向导能管：上下两层流光
  for (const [x, y] of [[20, 35], [26, -31], [46, 1]]) { g.box(x, y, 0, x + 4, y + 3, Lz - 10, M.GRAPH2); g.box(x + 1, y + (y > 0 && y > 20 ? -1 : 3), 0, x + 3, y + (y > 0 && y > 20 ? 0 : 4), Lz - 10, M.FLOWZ); }
  // 尽头：更宽阔的发光腔口
  g.fill(0, -46, Lz - 22, 74, 50, 402, (x, y, z) => { const m = oct(x + 0.5, y + 0.5 - 2), k = z - (Lz - 22), lip = Math.floor(k / 6), bore = 33 - lip * 2.2; if (m < bore) { if (k <= 36) return 0; const an = Math.atan2(y - 1.5, x + 0.5), vane = Math.abs(((an / 0.5236 + 12.5) % 1) - 0.5) * 0.5236 * m < 1.1; if (k < 39) return m > 6 && (vane || (m > 11 && m < 13)) ? M.GRAPH : 0; return m < 9 ? M.HOTSPOT : m < 18 ? M.CORE : M.BLOCK; } if (k < 38 && m < bore + 2.2) return lip % 2 ? M.GRAPH : (k % 6 < 2 ? M.THRUST_DIM : M.BRONZE); if (k < 36 && m < 40 - (k < 6 ? 0 : 0)) return k < 3 ? M.STEEL : M.GRAPH; if (m < 58 && k > 8 && k < 14) return Math.floor(Math.atan2(y - 2, x) * 12 + 60) % 3 ? M.SHELL2 : M.DEEP2; return -1; });
}
// 装填夹臂（左右对合）与能量光块
export const CLAMP = { def: { bounds: [0, -11, -10, 26, 11, 10], pivot: [0, 0, 0] }, build: g => g.fill(0, -11, -10, 26, 11, 10, (x, y, z) => { // 叉口双颚：石墨臂身，瓷白颚背逐级退叠，熔金内芯
  const X = x + .5, Y = Math.abs(y + .5), Z = Math.abs(z + .5);
  if (X > 13) { if (Y < 3 && Z < 3) return X > 24 ? M.STEEL : M.GRAPH; if (X < 17 && Y < 6 && Z < 6) return X < 15 ? M.GRAPH2 : M.WALL2; if (Y > 4 && Y < 6 && Z < 1.5) return M.BRONZE; return -1; } // 推杆与导向杆
  if (X > 9) { if (Y < 8 && Z < 7 && Y + Z < 12.5) return X > 12 ? M.STEEL : Y < 2 && Z > 5 ? M.GOLD : M.GRAPH; return -1; } // 颚根
  const inn = 4.6 + (X < 2 ? 0 : X < 4 ? .6 : 1.4), out = 6 + Math.floor(X / 3) * 1.5; if (Y < inn) return X > 7.5 && Y < 3 && Z < 3 ? M.GOLD : -1; if (Y > out || Z > 8 - (X < 3 ? 2 : 0)) return -1; // 上下颚，齿间留槽
  if (Z > 1.5 && Z < 3 && Y > out - 2) return M.DEEP2; if (Y < inn + 1.2) return X < 2 ? M.STEEL : M.GRAPH2; return Y > out - 1.5 ? (X < 2 ? M.STEEL : M.SHELL2) : M.GRAPH; }) };
// 升降检修平台：护栏、货箱与一盏工作灯，给中庭一把尺子
export const LIFT = { def: { bounds: [-7, -4, -6, 7, 9, 6], pivot: [0, 0, 0] }, build: g => { g.box(-6, -1, -5, 6, 0, 5, M.WALL); g.box(-6, -2, -5, 6, -1, 5, M.GRAPH); g.box(-4, -4, -3, 4, -2, 3, M.GRAPH2); g.box(-2, -4, -1, 2, -3, 1, M.GOLD); for (const [a, b] of [[-6, -5], [5, -5], [-6, 4], [5, 4], [-1, -5], [-1, 4]]) g.box(a, 0, b, a + 1, 4, b + 1, M.STEEL); for (const z of [-5, 4]) g.box(-6, 3, z, 6, 4, z + 1, M.STEEL); g.box(-6, 3, -5, -5, 4, 5, M.STEEL); g.box(0, 0, -3, 4, 4, 1, M.SHELL2); g.box(0, 1, 1, 4, 3, 2, M.MARK); g.box(-4, 0, -2, -2, 3, 0, M.GRAPH); g.box(-4, 1, 0, -2, 3, 1, M.SCREEN); g.box(5, 0, -1, 6, 8, 1, M.GRAPH); g.box(3, 7, -1, 6, 8, 1, M.ICE); } };
export const BLOCK = { def: { bounds: [-6, -6, -7, 6, 6, 7], pivot: [0, 0, 0] }, build: g => { g.box(-4, -4, -5, 4, 4, 5, M.BLOCK); for (const s of [-1, 1]) { g.box(-5, -5, s > 0 ? 4 : -6, 5, 5, s > 0 ? 6 : -4, M.GRAPH); g.box(-3, -3, s > 0 ? 6 : -7, 3, 3, s > 0 ? 7 : -6, M.HOTSPOT); } for (const [a, b] of [[-5, -5], [4, -5], [-5, 4], [4, 4]]) g.box(a, b, -5, a + 1, b + 1, 5, M.STEEL); } };
