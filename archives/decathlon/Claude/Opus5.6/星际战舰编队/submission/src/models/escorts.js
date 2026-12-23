// 两类护卫、小艇、炮台、导弹：同一母题（叉口 + 空腔 + 甲叶）的收拢与拉伸
import { M } from '../materials.js';
import { armor, leaf, nozzle, beamX, prong, pl, oct } from './kit.js';

/* 近卫舰：紧凑厚实，短叉紧咬，短翼叠甲，炮座成组突出 */
export const GUARD = { bounds: [0, -38, 0, 64, 46, 176], pivot: [0, 0, 88], mirror: true, vol: 2 };
export const GUARD_NOZ = [[17, 4, 2, 12], [0, -17, 8, 8]];
export const GUARD_GUNS = [[25, 31, 62], [25, 29, 100], [49, 13, 84], [31, -27, 78]]; // 近防炮座（半侧）
export function buildGuard(g) {
  const w = pl([[16, 28], [50, 33], [96, 32], [126, 24]]), t = pl([[16, 20], [56, 25], [96, 23], [126, 15]]), b = pl([[16, 20], [56, 24], [100, 21], [126, 14]]);
  armor(g, { z0: 18, z1: 126, cuts: [18, 46, 74, 100, 126], seed: 901, lift: 1, shingle: 1, gap: 5, trench: 5, th: 3, bevel: 2, cq: 5, q: 14, deco: 0.4, glow: 0.7, dark: 'side bc bottom', prof: z => ({ x: 0, y: 0, w: w(z), t: t(z), b: b(z), tx: w(z) * 0.5, ty: t(z) * 0.5, bx: w(z) * 0.5, by: b(z) * 0.5 }), grooves: { side: [[0.5, 3, 6, M.GOLD_DIM]] }, glowW: 1.1 });
  const px = pl([[96, 21], [130, 25], [172, 17]]), pw = pl([[96, 13], [130, 12], [172, 4]]), pt = pl([[96, 17], [130, 15], [172, 5]]);
  prong(g, { cuts: [98, 122, 142, 159, 174], cx: px, cy: () => 0, w: z => pw(z) + 1, t: z => pt(z) + 1, th: 3, seam: 3, rim: 2, waist: 2, depth: 3, slot: 3 }); // 短叉：四节套叠护壳
  g.fill(4, -5, 104, 12, 5, 150, (x, y, z, o) => o && x < 11 && Math.abs(y + .5) < 3 ? (z % 8 < 5 ? M.GOLD : M.DEEP2) : -1); // 叉内侧光槽
  g.box(0, -7, 118, 9, 7, 128, M.DEEP2); g.box(0, -3, 126, 5, 3, 130, M.GOLD); g.box(0, 7, 112, 12, 10, 132, M.SHELL2); g.box(0, -10, 112, 12, -7, 130, M.GRAPH); // 叉根
  leaf(g, { xa: 20, ya: 20, xb: 60, yb: 9, za: 30, zb: 72, tip: 26, back: 12, th: 4, n: 5, slit: true });
  leaf(g, { xa: 18, ya: 24, xb: 52, yb: 16, za: 64, zb: 100, tip: 24, back: 14, th: 4, n: 4, slit: true });
  leaf(g, { xa: 20, ya: -22, xb: 56, yb: -13, za: 36, zb: 84, tip: 22, back: 12, th: 4, n: 5, dark: true, slit: false });
  g.box(38, -12, 44, 50, 9, 78, M.DEEP2); g.box(50, -9, 40, 55, 7, 86, M.GRAPH); g.box(55, -2, 46, 56, 0, 80, M.GOLD_DIM); // 翼根舱
  armor(g, { z0: 34, z1: 92, cuts: [34, 62, 92], seed: 940, lift: 1, shingle: 2, gap: 4, trench: 4, th: 3, cq: 2, q: 12, deco: 0, prof: z => ({ x: 0, y: 30, w: 13, t: 9, b: 8, tx: 6, ty: 5, bx: 1, by: 1 }), dark: 'side' });
  g.box(0, 34, 90, 9, 36, 93, M.ICE); g.box(0, 39, 40, 2, 45, 58, M.SHELL2); g.box(0, 43, 36, 1, 46, 50, M.STEEL);
  for (let k = 0; k < 2; k++) g.fill(0, -32, 10 + k * 8, 40, 32, 20 + k * 8, (x, y, z, o) => { const m = Math.max(x - 32 - k * 2, Math.abs(y + 1) - 24 - k, x * 0.6 + Math.abs(y + 1) - 34 - k); return m > 0 ? -1 : m > -3 ? (k ? M.SHELL : M.GRAPH) : M.DEEP; });
  for (const [x, y, z, r] of GUARD_NOZ) nozzle(g, x, y, z, r, 24, { rim: 4, st: 3, vane: 1 });
  for (const [x, y, z] of GUARD_GUNS) { const s = y < 0 ? -1 : 1; g.cbox(x, y - s * 4, z, 7, 3, 9, M.GRAPH); g.cbox(x, y - s * 1.5, z, 6, 1, 7, M.SHELL2); g.cbox(x, y - s * 9, z, 5, 4, 7, M.DEEP2); }
}
/* 前卫舰：细长主脊 + 长叉 + 外伸导弹舱列 */
export const VAN = { bounds: [0, -30, 0, 90, 38, 220], pivot: [0, 0, 110], mirror: true, vol: 2 };
export const VAN_NOZ = [[10, 0, 2, 9], [66, 0, 40, 7]];
export const VAN_CELLS = []; for (let k = 0; k < 8; k++) for (const x of [61, 71]) VAN_CELLS.push([x, 13, 64 + k * 11]);
export function buildVan(g) {
  const w = pl([[14, 17], [50, 16], [120, 13], [140, 10]]), t = pl([[14, 14], [60, 16], [120, 12], [140, 8]]);
  armor(g, { z0: 16, z1: 140, cuts: [16, 44, 78, 110, 140], seed: 1001, lift: 1, shingle: 2, gap: 5, trench: 5, th: 3, bevel: 2, cq: 4, q: 14, deco: 0.3, glow: 0.8, dark: 'bc bottom side', prof: z => ({ x: 0, y: 0, w: w(z), t: t(z), b: t(z) * 0.9, tx: w(z) * 0.55, ty: t(z) * 0.5, bx: w(z) * 0.5, by: t(z) * 0.5 }), glowW: 1.1 });
  const px = pl([[110, 11], [160, 19], [218, 9]]), pw = pl([[110, 7], [160, 6], [218, 2.5]]), pt = pl([[110, 10], [160, 8], [218, 3]]);
  prong(g, { cuts: [112, 138, 161, 182, 201, 219], cx: px, cy: () => 1, w: z => pw(z) + .6, t: z => pt(z) + .6, th: 2.5, seam: 3, rim: 2, waist: 1.5, depth: 2 }); // 长叉：五节细长护壳
  g.box(0, -4, 134, 6, 4, 144, M.DEEP2); g.box(0, -2, 143, 4, 2, 146, M.GOLD);
  leaf(g, { xa: 10, ya: 12, xb: 58, yb: 5, za: 50, zb: 98, tip: 34, back: 26, th: 4, n: 6 });
  leaf(g, { xa: 10, ya: -10, xb: 58, yb: -7, za: 66, zb: 104, tip: 22, back: 20, th: 3, n: 6, dark: true, slit: false });
  leaf(g, { xa: 8, ya: 17, xb: 34, yb: 14, za: 26, zb: 66, tip: 20, back: 14, th: 3, n: 4, slit: false });
  // 导弹舱：顶面两列斜口、前端四孔
  armor(g, { z0: 52, z1: 164, cuts: [52, 60, 152, 164], seed: 1030, lift: 0, shingle: 0, gap: 3, trench: 3, th: 3, bevel: 1, cq: 2, q: 30, deco: 0, two: true, dark: 'bc bottom inner side', prof: z => ({ x: 66, y: 0, w: 15, t: 12, b: 11, tx: 4, ty: 4, bx: 6, by: 5 }), grooves: { side: [[0.35, 2, 4, M.GOLD_DIM]] }, glowW: 1.1 });
  for (const [cx, , cz] of VAN_CELLS) g.fill(cx - 4, 4, cz - 4, cx + 4, 15, cz + 5, (x, y, z, o) => { // 斜置发射口
    const X = x - cx, Z = z - cz - Math.floor((y - 12) * 0.6), e = Math.max(X < 0 ? -X - 1 : X, Math.abs(Z)); if (y >= 12 && !o && e > 3) return -1; if (Math.abs(X + 0.5) > 3.4 || Z < -3 || Z > 3) return y < 14 ? (y >= 12 ? M.STEEL : -1) : -1; if (y < 6) return M.GOLD_DIM;
    if (Math.abs(X + 0.5) < 1.6 && Math.abs(Z) < 2 && y < 12) return y > 10 ? M.MARK : M.SHELL2; return 0; });
  for (const x of [61, 71]) for (const y of [-5, 4]) { g.box(x - 3, y - 3, 154, x + 3, y + 3, 165, 0); g.box(x - 3, y - 3, 153, x + 3, y + 3, 154, M.GOLD_DIM); g.box(x - 1, y - 1, 154, x + 1, y + 1, 161, M.SHELL2); g.box(x - 1, y - 1, 160, x + 1, y + 1, 162, M.MARK); }
  leaf(g, { xa: 80, ya: 6, xb: 89, yb: 2, za: 74, zb: 120, tip: 18, back: 8, th: 4, n: 2, slit: false });
  g.fill(1, 14, 24, 6, 36, 66, (x, y, z) => { const h = y - 14, zf = 62 - h, zb = 28 - h * 0.3; return z > zf || z < zb ? -1 : (z > zf - 2 ? M.STEEL : h === 10 ? M.GOLD_DIM : x < 4 ? M.SHELL : -1); });
  g.box(0, 15, 96, 5, 20, 112, M.GRAPH); g.box(0, 17, 111, 4, 19, 113, M.ICE);
  g.box(0, -14, 14, 20, 14, 18, M.GRAPH); for (const [x, y, z, r] of VAN_NOZ) nozzle(g, x, y, z, r, 20, { rim: 3, st: 2, vane: 1 });
}
/* 小艇：约 30 格 */
export const SHUTTLE = { bounds: [0, -6, 0, 12, 8, 32], pivot: [0, 0, 15], mirror: true };
export function buildShuttle(g) {
  g.box(0, -4, 4, 6, 3, 20, M.GRAPH); g.box(0, 3, 6, 5, 5, 18, M.SHELL); g.box(0, 5, 8, 3, 6, 14, M.SHELL2); g.box(0, -5, 6, 4, -4, 18, M.DEEP2);
  g.box(2, -2, 18, 6, 3, 26, M.SHELL); g.box(3, -1, 26, 6, 2, 30, M.SHELL); g.box(4, 0, 30, 6, 1, 32, M.STEEL); g.box(1, -1, 18, 2, 2, 24, M.GOLD); // 叉首
  g.box(0, 3, 17, 4, 5, 21, M.ICE); g.box(0, 5, 17, 3, 6, 19, M.SHELL);
  g.box(6, -1, 5, 9, 1, 17, M.SHELL); g.box(9, -2, 7, 11, 0, 21, M.SHELL2); g.box(10, -1, 21, 11, 0, 24, M.STEEL); g.box(6, 1, 7, 8, 2, 13, M.MARK);
  // 尾部：两只切角喷口夹一道凹槽，尾翼与旗舰双尾翼同形
  g.box(2, -4, 1, 7, 3, 6, M.GRAPH); g.fill(2, -4, 0, 7, 3, 2, (x, y, z) => { const cx = x === 2 || x === 6, cy = y === -4 || y === 2; return cx && cy ? 0 : cx || cy ? (z ? M.GRAPH2 : M.STEEL) : 0; }); g.box(3, -3, 2, 6, 2, 4, 0); g.box(3, -3, 3, 6, 2, 4, M.THRUST_DIM); g.box(4, -2, 3, 5, 1, 4, M.THRUST);
  g.box(0, -3, 2, 2, 2, 6, M.DEEP2); g.box(0, -3, 1, 1, -2, 3, M.SHELL2); g.box(0, 1, 1, 1, 2, 3, M.SHELL2); g.box(0, -1, 1, 1, 0, 2, M.ICE); g.box(1, 2, 2, 2, 3, 6, M.GRAPH2);
  g.box(2, 3, 2, 6, 4, 6, M.SHELL2); g.box(5, 4, 2, 6, 5, 8, M.SHELL); g.box(5, 5, 1, 6, 6, 6, M.SHELL); g.box(5, 6, 0, 6, 7, 4, M.SHELL2); g.box(5, 7, 0, 6, 8, 2, M.MARK);
  g.box(1, 6, 9, 2, 7, 12, M.GRAPH2); g.box(3, 5, 8, 4, 6, 9, M.GRAPH2); g.box(1, -5, 8, 2, -4, 16, M.GOLD_DIM); g.box(9, 0, 9, 10, 1, 15, M.GRAPH); g.box(7, 1, 14, 9, 2, 16, M.STEEL);
}
/* 悬浮脉冲炮台：叉形双轨炮身 */
export const PTURRET = { bounds: [0, -12, 0, 16, 14, 58], pivot: [0, 0, 18], mirror: true };
export function buildPTurret(g) {
  g.box(0, -7, 4, 10, 6, 28, M.GRAPH); g.box(0, -9, 8, 7, -7, 24, M.DEEP2); g.box(0, -11, 11, 5, -9, 21, M.SHELL2); g.box(0, -12, 13, 3, -11, 19, M.ICE);
  g.box(0, 6, 2, 9, 9, 22, M.SHELL); g.box(0, 9, 4, 6, 11, 16, M.SHELL); g.box(0, 11, 6, 3, 12, 12, M.SHELL2); g.box(9, -4, 0, 13, 5, 24, M.SHELL); g.box(13, -2, 4, 15, 3, 30, M.SHELL2); g.box(13, 0, 30, 14, 1, 34, M.STEEL); g.box(9, 5, 2, 11, 7, 20, M.SHELL2);
  g.box(3, -5, 26, 11, 5, 34, M.SHELL); g.box(4, 1, 34, 10, 5, 54, M.GRAPH); g.box(4, -5, 34, 10, -1, 50, M.GRAPH); g.box(4, 3, 34, 10, 5, 44, M.SHELL); g.box(5, -1, 28, 9, 1, 46, M.PULSE); // 上下双轨夹光槽
  for (const z of [38, 45]) { g.box(3, -6, z, 11, 6, z + 3, M.SHELL); g.box(5, -1, z, 9, 1, z + 3, M.PULSE); } g.box(4, 1, 54, 10, 4, 57, M.STEEL); g.box(4, -5, 50, 10, -2, 52, M.STEEL); g.box(0, -3, 24, 3, 3, 30, M.DEEP2); g.box(0, -1, 30, 2, 1, 31, M.ICE);
  g.box(0, 0, 0, 8, 4, 4, M.DEEP2); g.box(0, 1, 0, 2, 3, 1, M.ICE_DIM); g.box(5, -4, 1, 8, 5, 4, M.GRAPH);
}
/* 近防炮：四管 */
export const CIWS = { bounds: [0, -5, 0, 8, 9, 30], pivot: [0, 0, 9], mirror: true };
export function buildCiws(g) {
  g.box(0, -4, 3, 6, -1, 15, M.GRAPH); g.box(0, -1, 2, 6, 5, 14, M.SHELL); g.box(0, 5, 4, 4, 7, 11, M.SHELL2); g.box(6, 0, 4, 8, 4, 12, M.GRAPH); g.box(0, 7, 5, 2, 8, 8, M.ICE);
  for (const y of [-1, 3]) { g.box(2, y, 14, 4, y + 2, 28, M.STEEL); g.box(1, y - (y < 0 ? 1 : 0), 14, 5, y + 2 + (y > 0 ? 1 : 0), 18, M.DEEP2); g.box(2, y, 28, 4, y + 2, 29, M.GOLD_DIM); } g.box(1, -2, 22, 5, 6, 24, M.GRAPH);
}
/* 导弹 */
export const MISSILE = { bounds: [-4, -4, 0, 5, 5, 16], pivot: [0.5, 0.5, 7] };
export function buildMissile(g) {
  g.box(-1, -1, 2, 2, 2, 13, M.SHELL); g.box(-1, -1, 13, 2, 2, 14, M.MARK); g.box(0, 0, 14, 1, 1, 16, M.STEEL); g.box(-1, -1, 8, 2, 2, 9, M.DEEP2); g.box(-1, -1, 1, 2, 2, 2, M.DEEP2); g.box(0, 0, 0, 1, 1, 1, M.THRUST);
  for (const [a, b, c, d] of [[-4, 0, -1, 1], [2, 0, 5, 1], [0, -4, 1, -1], [0, 2, 1, 5]]) { g.box(a, b, 1, c, d, 5, M.GRAPH); g.box(Math.max(a, -3), Math.max(b, -3), 5, Math.min(c, 4), Math.min(d, 4), 6, M.GRAPH2); }
}
