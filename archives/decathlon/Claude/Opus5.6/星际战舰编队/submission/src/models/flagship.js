// 旗舰：两支巨叉环抱主炮，主壳退叠，两侧舷外舱体以跨梁相连（内为贯通机库）。半模镜像。
import { M } from '../materials.js';
import { hash } from '../math.js';
import { armor, leaf, nozzle, beamX, ribs, steps, pl, oct, skinX, skinY, raiseX } from './kit.js';
import { hangar, HANGAR } from './hangar.js';
export const FLAG = { bounds: [0, -140, 0, 288, 212, 1136], pivot: [0, 0, 560], mirror: true, chunk: 72, vol: 2 };
export const CANNON_Y = 10, MUZZLE_Z = 1036;
// 供镜头与特效使用的定位
export const NOZZLES = [[46, 34, 14, 33], [46, -40, 14, 33], [122, -4, 44, 22], [212, 58, 196, 11], [212, -54, 196, 11]];
export function buildFlagship(g) {
  /* —— 主壳 —— */
  const w = pl([[96, 66], [150, 96], [240, 118], [440, 118], [560, 102], [668, 78]]), t = pl([[96, 46], [160, 60], [260, 74], [470, 74], [560, 60], [668, 42]]), b = pl([[96, 46], [170, 72], [300, 86], [430, 86], [560, 68], [668, 46]]);
  armor(g, { z0: 96, z1: 668, cuts: [96, 150, 218, 306, 394, 470, 540, 604, 668], seed: 21, lift: 3, shingle: 3, gap: 9, trench: 11, th: 6, bevel: 3, cq: 6, deco: 0.55, glow: 0.45, q: 22, dark: 'side bc',
    prof: z => ({ x: 0, y: 0, w: w(z), t: t(z), b: b(z), tx: w(z) * 0.44, ty: t(z) * 0.52, bx: w(z) * 0.5, by: b(z) * 0.56 }),
    grooves: { side: [[0.5, 9, 16, M.GOLD]], tc: [[0.52, 2, 5]], bc: [[0.5, 5, 9, M.GOLD_DIM]], bottom: [[0.5, 0, 0]] }, beams: 34, glowW: 2.2 });
  /* —— 冠状甲叶：四对叉尖叶壳自背脊向两舷展开，逐片退叠 —— */
  for (let k = 0; k < 4; k++) leaf(g, { xa: 62 + k * 2, ya: 78 - k * 5, xb: 176 - k * 8, yb: 62 - k * 8, za: 244 + k * 84, zb: 332 + k * 84, tip: 74 - k * 6, back: 34, th: 8, n: 9 });
  for (let k = 0; k < 3; k++) leaf(g, { xa: 56, ya: -84 + k * 6, xb: 150 - k * 8, yb: -66 + k * 6, za: 300 + k * 96, zb: 384 + k * 96, tip: 56, back: 30, th: 7, n: 8, dark: true });
  /* —— 双叉舰首 —— */
  const px = pl([[536, 88], [640, 114], [760, 136], [880, 140], [1000, 124], [1130, 88]]), pw = pl([[536, 34], [640, 45], [760, 42], [900, 33], [1030, 21], [1130, 7]]),
    py = pl([[536, -2], [760, -10], [950, -4], [1130, 14]]), pt = pl([[536, 42], [640, 54], [760, 48], [900, 35], [1030, 22], [1130, 8]]);
  armor(g, { z0: 540, z1: 1130, cuts: [540, 620, 704, 786, 866, 940, 1008, 1068, 1130], seed: 88, lift: 1, shingle: 4, gap: 8, trench: 10, th: 5, two: true, deco: 0.3, bevel: 3, cq: 6, q: 200, glow: 0.4, dark: 'bc inner',
    prof: z => { const W = pw(z), T = pt(z); return { x: px(z), y: py(z), w: W, t: T, b: T, tx: W * 0.62, ty: T * 0.5, bx: W * 0.55, by: T * 0.55 }; },
    grooves: { side: [[0.42, 6, 14, M.GOLD_DIM]], inner: [[0.5, 9, 17, M.GOLD]], top: [[0.5, 2, 5]] }, beams: 41, glowW: 1.8, rib: 6 });
  // 叉顶叠片：第二层长壳
  const ox = z => px(z) + 6;
  armor(g, { z0: 610, z1: 960, cuts: [610, 700, 800, 884, 960], seed: 131, lift: 0, shingle: 4, gap: 7, trench: 6, th: 5, two: true, deco: 0.3, cq: 5, q: 200, dark: 'all',
    prof: z => { const W = pw(z) * 0.56, T = pt(z); return { x: ox(z), y: py(z) + T + 2, w: W, t: 9, b: 8, tx: W * 0.5, ty: 7, bx: 2, by: 2 }; } });
  // 叉外侧翼缘刃
  g.fill(120, -40, 640, 200, 40, 1010, (x, y, z, old) => {
    if (old) return -1; const c = py(z) + pt(z) * 0.0 - 1, q = Math.floor((z - 640) / 10) * 10 + 645, reach = px(q) + pw(q) + Math.min(16, (q - 640) * 0.12, (1010 - q) * 0.14);
    const seg = (z - 640) % 74; if (seg < 5) return -1;
    if (x < reach && Math.abs(y + 0.5 - c - 11) < 3.5 - (x > reach - 3 ? 1.5 : 0)) return x > reach - 3 ? M.STEEL : M.SHELL;
    if (x < reach - 4 && Math.abs(y + 0.5 - c + 12) < 3) return M.SHELL2; return -1;
  });
  // 叉尖甲帽：四节逐级收窄的整块护壳，大面干净，只在节缝与腰线留光
  g.fill(58, -44, 1002, 168, 62, 1136, (x, y, z) => {
    const s = Math.min(3, Math.floor((z - 1002) / 33)), e = z - 1002 - s * 33, zq = 1018 + s * 33, W = [28, 23, 17, 10][s], T = [27, 21, 15, 9][s], X = x + 0.5 - Math.round(px(zq)), aX = Math.abs(X), Y = y + 0.5 - Math.round(py(zq)), aY = Math.abs(Y), L = s === 3 ? 34 : 33;
    const m = Math.max(aX - W, aY - T, aX * 0.62 + aY - T - W * 0.18), cut = e < 4 ? 5 : e >= L - 2 ? 1.2 : 0; if (m > -cut) return 0; if (e < 4) return m > -7 ? M.DEEP2 : M.DEEP;
    if (aY < 3.5 && m > -6) return m > -4 ? 0 : e > 7 && e < L - 6 && e % 8 < 5 ? M.GOLD_DIM : M.DEEP2; if (aY < 5.5 && m > -2) return M.BRONZE; if (m < -6) return M.DEEP;
    if (e >= L - 4) return M.STEEL; if (Y > T - 3 && aX < 4 && e > 8 && e < L - 8) return Y > T - 1.5 ? 0 : M.DEEP2; return Y > 0 ? M.SHELL : M.SHELL2;
  });
  /* —— 光束主炮：基座、双轨炮身、卡环、叉口炮口 —— */
  const cy = CANNON_Y;
  for (let k = 0; k < 4; k++) { const za = 560 + k * 28, R = [72, 66, 60, 53][k]; armor(g, { z0: za, z1: za + 30 - (k === 3 ? 0 : 2), cuts: [za, za + 30], seed: 200 + k, lift: 0, shingle: 0, gap: 4, trench: 7, th: 6, deco: 0, tone: k % 2 ? 1 : 0, prof: z => ({ x: 0, y: cy, w: R, t: R * 0.92, b: R * 0.86, tx: R * 0.42, ty: R * 0.42, bx: R * 0.42, by: R * 0.42 }), grooves: { side: [[0.5, 6, 9, M.CHARGE]] }, glowW: 2 }); }
  g.fill(0, cy - 60, 668, 60, cy + 60, 1000, (x, y, z) => { // 双轨
    const Y = Math.abs(y + 0.5 - cy), k = (z - 668) / 332, hw = 25 - Math.floor(k * 5), top = 37 - Math.floor(k * 9), seg = (z - 668) % 52;
    if (Y < 11) { if (x < 7 && Y < 7 && seg > 4 && seg < 48) { const cr = Math.max(x, Y); return cr < 4 ? M.CHARGE : -1; } return -1; }
    if (Y > top) return -1; const e = Math.max(x - hw + (Y > top - 5 ? 5 : 0), 0); if (x >= hw - (Y > top - 5 ? 5 : 0) - (Y < 15 ? 3 : 0)) return -1;
    if (Y < 13 && x < 14) return seg % 13 < 10 ? M.CHARGE : M.DEEP2;
    if (Y > top - 5 && x < 5 && seg > 3 && seg < 49) return Y > top - 3 ? -1 : (z % 7 < 5 ? M.CHARGE : M.DEEP2); if (Y > top - 6 && x > 7 && x < 11) return z % 4 < 2 ? M.DEEP : M.GRAPH;
    if (Y > top - 6) return seg > 30 && seg < 46 && x < 12 && Y > top - 2 ? M.DEEP : M.GRAPH;
    if (x > hw - 5 && Y > 20) return seg % 8 < 2 ? M.DEEP : M.GRAPH; return seg % 6 < 2 ? M.BRONZE : M.DEEP2;
  });
  for (let k = 0; k < 6; k++) { const zc = 684 + k * 52, R = 50 - k * 2; // 卡环
    g.fill(0, cy - R - 4, zc - 12, R + 4, cy + R + 4, zc + 12, (x, y, z) => {
      const X = x + 0.5, Y = y + 0.5 - cy, m = oct(X, Y), dz = Math.abs(z + 0.5 - zc); const r = R - (dz > 9 ? 6 : dz > 6 ? 2 : 0);
      if (m > r || m < 16) return -1; if (Math.abs(Y) < 6 && m > 20) return m < 24 ? M.CHARGE_DIM : dz < 5 ? -1 : M.DEEP2;
      if (dz < 2 && m > r - 3) return M.DEEP2; if (X < 6 && Math.abs(Y) > 20 && m > r - 5) return dz < 7 ? (m > r - 3 ? -1 : M.CHARGE) : M.STEEL; return m > r - 4 ? (dz > 9 ? M.BRONZE : dz > 6 ? M.GRAPH : M.SHELL) : m < 19 ? M.BRONZE : M.DEEP2;
    });
  }
  g.fill(0, cy - 60, 986, 60, cy + 60, 1062, (x, y, z) => { // 炮口：上下叉唇包住发光深腔
    const X = x + 0.5, Y = y + 0.5 - cy, m = oct(X, Y), k = z - 986, lip = Math.floor(k / 8), aY = Math.abs(Y);
    const bore = 15 + Math.min(12, Math.floor(k / 9) * 2.2), out = 44 + (k > 14 && k < 44 ? 6 : k > 50 ? -4 : 0), end = aY > 22 ? 74 - Math.max(0, 34 - aY) * 0.5 : 50 - (22 - aY) * 0.4;
    if (k > end || m > out) return -1;
    if (m < bore) return k < 4 ? (m < 9 ? M.HOTSPOT : M.CHARGE) : (k < 7 && m > bore - 3 ? M.CHARGE : 0);
    if (m < bore + 2) return lip % 2 ? M.BRONZE : M.CHARGE_DIM;
    if (aY < 8 && k > 10 && k < 46) return m < out - 9 ? (k % 6 < 3 ? M.DEEP2 : M.CHARGE_DIM) : -1;
    if (k > end - 3) return M.STEEL; if (k === 14 || k === 44 || k === 45) return M.DEEP2; return m > out - 6 ? (k % 30 > 27 ? M.DEEP : M.SHELL) : M.DEEP2;
  });
  // 炮架横臂：从叉内侧伸向卡环
  for (const [zc, y0] of [[736, -4], [840, -2], [944, 4]]) { const xi = 42; beamX(g, xi, px(zc) - pw(zc) + 8, cy - 8 + y0 * 0.5, zc, 9, 8, { step: 10 }); }
  /* —— 上层结构：退台、舰桥塔、分叉眉角、尾脊双鳍 —— */
  const tw = pl([[196, 56], [280, 76], [500, 76], [574, 56]]);
  armor(g, { z0: 200, z1: 574, cuts: [200, 262, 340, 420, 500, 574], seed: 301, lift: 2, shingle: 2, q: 20, dark: 'side', gap: 6, trench: 7, th: 5, deco: 0.5, bevel: 3, prof: z => ({ x: 0, y: 84, w: tw(z), t: 20, b: 24, tx: 16, ty: 12, bx: 2, by: 2 }), grooves: { side: [[0.55, 3, 7, M.GOLD_DIM]] } });
  armor(g, { z0: 236, z1: 392, cuts: [236, 288, 340, 392], seed: 311, lift: 2, shingle: 2, q: 20, dark: 'side', gap: 5, trench: 6, th: 5, deco: 0.5, bevel: 3, prof: z => ({ x: 0, y: 114, w: 50, t: 16, b: 12, tx: 15, ty: 10, bx: 2, by: 2 }) });
  // 舰桥塔（前面开观景口）
  armor(g, { z0: 376, z1: 530, cuts: [376, 424, 478, 530], seed: 330, lift: 2, shingle: 2, gap: 5, trench: 7, th: 5, deco: 0.35, bevel: 3, dark: 'side bc', q: 30, prof: z => ({ x: 0, y: 140, w: 80, t: 36, b: 40, tx: 34, ty: 20, bx: 10, by: 14 }), grooves: { side: [[0.35, 3, 7, M.GOLD_DIM]] } });
  g.fill(0, 118, 508, 84, 166, 534, (x, y, z) => { // 观景口
    const X = x + 0.5, Y = y + 0.5 - 141, k = 533 - z; const hw = 60 - Math.max(0, Math.abs(Y) - 10) * 0.6; if (Math.abs(Y) > 19 || X > hw) return -1;
    if (X > hw - 3 || Math.abs(Y) > 16.5) return k > 2 ? M.BRONZE : -1; if ((x % 22 > 18) && k > 6 && k < 11) return M.STEEL; if (k > 20) return Math.abs(Y + 9) < 3 ? M.GOLD : (x % 9 < 6 && Math.abs(Y - 4) < 6 ? M.ICE_DIM : M.DEEP); return 0;
  });
  // 塔冠：两片叉尖甲叶压过观景口上沿，向前伸出眉叉；塔侧两片护叶
  leaf(g, { xa: 6, ya: 180, xb: 74, yb: 168, za: 404, zb: 536, tip: 52, back: 26, th: 8, n: 7, pw: 1.4 });
  leaf(g, { xa: 12, ya: 189, xb: 52, yb: 185, za: 420, zb: 500, tip: 30, back: 30, th: 6, n: 5, slit: false });
  for (let k = 0; k < 2; k++) g.fill(78, 104 + k * 26, 396 - k * 16, 92, 132 + k * 24, 560 - k * 34, (x, y, z) => { const h = (y - 104 - k * 26) / 26, z0 = 400 - k * 16 + Math.floor(h * 5) * 7, z1 = 536 - k * 40 + Math.floor(h * 5) * 6, X = x - 80 - Math.floor(h * 2); if (h > 0.96 || X < 0 || X > 7 || z < z0 || z > z1) return -1; const e = Math.min(z - z0, z1 - z); if (e < 2) return X < 5 ? M.STEEL : -1; return X < 2 ? M.DEEP2 : (h > 0.42 && h < 0.52 ? (X < 5 ? M.GOLD_DIM : -1) : M.SHELL); });
  g.fill(14, 90, 116, 54, 212, 372, (x, y, z) => { // 尾脊双鳍
    const h = y - 90, zf = 340 - h * 0.62, zb = 214 - h * 0.78, cx = 26 + h * 0.13, X = Math.abs(x + 0.5 - cx); const zq = Math.floor(z / 6) * 6, th = h > 100 ? 2 : h > 60 ? 3 : 4.5;
    if (zq > zf || zq < zb || h > 120 - 0) return -1; const e = Math.min(zf - zq, zq - zb); if (X > th + 1) return -1;
    if (h % 38 < 3) return X < th - 2 ? M.DEEP2 : -1; if (e < 8) return X < th ? M.STEEL : -1; if (h % 38 > 12 && h % 38 < 16 && X >= th - 1) return X < th - 0.5 ? M.GOLD_DIM : -1; return X < th ? ((h / 38 | 0) % 2 ? M.SHELL2 : M.SHELL) : (e > 16 && h < 84 ? M.SHELL : -1);
  });
  g.fill(0, 128, 256, 10, 150, 376, (x, y, z) => { const s = (z - 256) % 30; return s < 22 ? (y > 144 - (s < 3 || s > 18 ? 3 : 0) ? -1 : x < 6 ? (y > 138 ? M.BRONZE : M.DEEP2) : (y < 138 ? M.SHELL2 : -1)) : (y < 136 && x < 5 ? M.GOLD_DIM : -1); });
  /* —— 腹部：凹入腹腔与肋架、龙骨叉 —— */
  g.fill(0, -110, 318, 62, -40, 536, (x, y, z, old) => { const k = Math.min(z - 318, 535 - z), depth = -56 - (k < 6 ? 14 : k < 14 ? 6 : 0) - (x > 56 ? 10 : 0); if (y >= depth) return -1; return old ? 0 : -1; });
  g.box(0, -58, 326, 54, -54, 528, M.DEEP2);
  for (let z = 334; z < 524; z += 24) { g.box(0, -86, z, 60, -74, z + 6, M.SHELL2); g.box(0, -74, z + 1, 58, -70, z + 5, M.DEEP2); g.box(22, -72, z + 1, 27, -56, z + 5, M.BRONZE); g.box(48, -76, z, 60, -56, z + 6, M.SHELL2); }
  g.fill(0, -57, 326, 54, -55, 528, (x, y, z) => ((x > 6 && x < 10) || (x > 34 && x < 37)) ? M.GOLD : ((z % 24) < 3 ? M.BRONZE : -1));
  g.box(38, -84, 322, 43, -78, 532, M.BRONZE); g.box(0, -92, 322, 8, -76, 532, M.SHELL2); g.box(0, -94, 322, 4, -90, 532, M.STEEL);
  armor(g, { z0: 150, z1: 330, cuts: [150, 206, 268, 330], dark: 'bc', seed: 401, lift: 2, shingle: 3, gap: 5, trench: 6, th: 5, deco: 0.4, prof: z => ({ x: 0, y: -92, w: 34 + (z - 150) * 0.05, t: 16, b: 22 + (z - 150) * 0.06, tx: 2, ty: 2, bx: 16, by: 14 }), grooves: { side: [[0.4, 2, 6, M.GOLD_DIM]] } });
  const ky = pl([[530, -78], [700, -72], [900, -50]]);
  armor(g, { z0: 528, z1: 900, cuts: [528, 600, 676, 744, 804, 856, 900], seed: 420, lift: 2, shingle: 4, gap: 5, trench: 6, th: 5, deco: 0.35, two: false, q: 14, dark: 'side bc', prof: z => { const k = (900 - z) / 372; return { x: 0, y: ky(z), w: 10 + 26 * k, t: 8 + 14 * k, b: 8 + 18 * k, tx: 5 + 10 * k, ty: 4 + 6 * k, bx: 5 + 18 * k, by: 4 + 12 * k }; }, grooves: { side: [[0.5, 2, 6, M.GOLD_DIM]], bottom: [[0.5, 3, 7]] } });
  for (const z of [566, 618]) g.box(0, -64, z, 14, -36, z + 14, M.DEEP2);
  for (let k = 0; k < 3; k++) { const z = 366 + k * 58; g.fill(62, -112, z, 74, -70, z + 40, (x, y, q) => { const h = -70 - y, a = z + Math.floor(h / 6) * 3, b = z + 40 - Math.floor(h / 6) * 5; if (q < a || q >= b) return -1; const e = Math.min(q - a, b - 1 - q), X = x - 62 - Math.floor(h / 12); if (X < 0 || X > 6 - Math.floor(h / 20) * 2) return -1; return e < 2 ? M.STEEL : h % 14 < 2 ? M.DEEP2 : h > 34 ? M.MARK : h > 16 && h < 20 ? M.ICE_DIM : M.SHELL; }); } // 腹鳍列
  /* —— 尾部：逐层退让的推进框 —— */
  for (let k = 0; k < 4; k++) { const zz = 112 - k * 22, W = 98 - k * 4, H = 92 - k * 5; // 退台壳框
    g.fill(0, -H - 8, zz, W + 4, H + 4, zz + 24, (x, y, z) => { const X = x + 0.5, Y = y + 0.5 + 2, m = Math.max(X - W, Math.abs(Y) - H * 0.86, (X * 0.62 + Math.abs(Y) - H * 1.16)); if (m > 0) return -1; const e = z - zz; if (m > -6) return e < 3 ? (m > -2 ? -1 : M.STEEL) : e > 19 ? (m > -4 ? -1 : M.DEEP2) : (k % 2 ? M.GRAPH : M.SHELL); return M.DEEP; }); }
  g.fill(0, -86, 40, 92, 84, 48, (x, y, z, old) => old ? ((x % 16 < 2 || (y + 200) % 16 < 2) ? M.BRONZE : M.DEEP2) : -1);
  for (const [nx, ny, nz, r] of NOZZLES.slice(0, 2)) nozzle(g, nx, ny, nz, r, 72, { rim: 11 });
  g.box(0, -10, 30, 8, 8, 60, M.BRONZE); g.box(0, -78, 28, 5, 76, 58, M.SHELL2); g.box(0, -80, 26, 3, 78, 30, M.STEEL);
  // 尾侧翼与外喷口
  armor(g, { z0: 60, z1: 236, cuts: [60, 112, 172, 236], seed: 510, lift: 2, shingle: 3, gap: 5, trench: 6, th: 5, deco: 0.3, two: true, prof: z => ({ x: 122, y: -4, w: 24 + Math.min(8, (z - 60) * 0.06), t: 24, b: 24, tx: 12, ty: 12, bx: 12, by: 12 }), grooves: { side: [[0.5, 3, 7, M.GOLD_DIM]] } });
  nozzle(g, NOZZLES[2][0], NOZZLES[2][1], NOZZLES[2][2], 21, 44, { rim: 6 });
  g.fill(140, -90, 70, 236, 60, 200, (x, y, z) => { // 外张尾翼（上短下长，退叠）
    const k = x - 140, up = y > -4, Yc = up ? -4 + k * 0.42 : -4 - k * 0.72, z0 = 84 + Math.floor(k / 9) * 9 * (up ? 0.9 : 0.7) - (up ? 0 : 20), z1 = 196 - Math.floor(k / 9) * 5; const lim = up ? 62 : 88; if (k > lim || z < z0 || z > z1) return -1;
    const Y = Math.abs(y + 0.5 - Yc), th = 5 - Math.floor(k / 30); if (Y > th) return -1; if (k % 30 < 3) return Y < th - 2 ? M.DEEP2 : -1; if (z < z0 + 4 || z > z1 - 3) return Y < th - 1 ? M.STEEL : -1; return k > lim - 8 ? M.MARK : (z % 40 < 2 && Y > th - 1 ? -1 : M.SHELL);
  });
  /* —— 舷外舱体（机库） —— */
  const H = HANGAR;
  armor(g, { z0: H.z0 - 8, z1: H.z1 + 8, cuts: [H.z0 - 8, 246, 330, 414, 498, 566, H.z1 + 8], seed: 700, lift: 2, shingle: 2, gap: 8, trench: 5, th: 5, two: true, deco: 0.62, bevel: 3, q: 28, dark: 'bc bottom inner', prof: z => { const e = Math.max(0, z - 566) * 0.12, a = Math.max(0, 260 - z) * 0.1; return { x: H.x, y: 2, w: 62 - e * 0.4 - a * 0.4, t: 46 - e - a, b: 46 - e * 0.6 - a, tx: 22, ty: 16, bx: 24, by: 18 }; }, grooves: { side: [[0.12, 2, 5, M.GOLD_DIM]], top: [[0.5, 3, 5]], tc: [[0.56, 2, 5]] } });
  // 舱体上缘炮列平台
  armor(g, { z0: 262, z1: 588, cuts: [262, 326, 392, 458, 524, 588], seed: 740, lift: 1, shingle: 1, q: 30, dark: 'side', gap: 6, trench: 4, th: 4, two: true, deco: 0.2, prof: z => ({ x: H.x + 14, y: 50, w: 27, t: 7, b: 9, tx: 8, ty: 5, bx: 2, by: 2 }) });
  // 首尾门叉唇
  g.fill(H.x - 74, -58, 574, H.x + 74, 74, 676, (x, y, z, old) => {
    const X = Math.abs(x + 0.5 - H.x), Y = y + 0.5 - 2, k = z - 574, hi = Y > 0, len = hi ? 100 - Math.floor(X / 12) * 9 : 66 - Math.floor(X / 12) * 5; const q = Math.floor(k / 9), oy = (hi ? 52 : 49) - Math.max(0, q - 4) * 1.6, ox = 66 - q * 0.5;
    if (k > len || X > ox || Math.abs(Y) > oy || X + Math.abs(Y) > ox + oy - 20) return -1; const inn = Math.max(X - 50 - q * 0.4, Math.abs(Y - 0) - (hi ? 34 : 33)); if (inn < 0) return -1;
    if (!hi && Math.abs(Y) < 14 && k > 20) return -1; if (k % 27 < 4 && k > 6) return inn < 6 ? M.DEEP2 : -1; if (inn < 1.5) return M.BRONZE; return k > len - 3 ? M.STEEL : M.SHELL;
  });
  g.fill(H.x - 72, -58, 176, H.x + 72, 64, 226, (x, y, z) => { const X = Math.abs(x + 0.5 - H.x), Y = y + 0.5 - 2, k = 225 - z, q = Math.floor(k / 8), oy = 50 - q * 1.5, ox = 64 - q; if (X > ox || Math.abs(Y) > oy || X + Math.abs(Y) > ox + oy - 22) return -1; if (Math.max(X - 50, Math.abs(Y) - 32) < 0) return -1; if (k > 48 - (Math.abs(Y) < 20 ? 14 : 0)) return -1; return k % 16 < 3 ? M.DEEP2 : M.SHELL2; });
  // 跨梁：主壳 ↔ 舱体
  for (const z of [262, 342, 422, 502, 582]) { const x0 = w(z) - 6; beamX(g, x0, H.x - 58, 14, z, 11, 11, { step: 9 }); beamX(g, x0 - 4, H.x - 58, -26, z + 18, 6, 7, { step: 9 }); }
  g.box(126, -2, 256, 131, 3, 600, M.BRONZE); g.box(140, -3, 256, 143, 0, 600, M.GOLD_DIM); g.box(126, -30, 270, 130, -26, 600, M.DEEP2);
  for (const [nx, ny, nz, r] of NOZZLES.slice(3)) nozzle(g, nx, ny, nz - 6, r, 34, { rim: 4 });
  hangar(g);
  // 舱体外壁中尺度细节：管廊凹槽、检修方格、叉形识别纹
  for (let k = 0; k < 7; k++) { const za = 246 + k * 47; skinX(g, 287, 262, -27, -13, za, za + 39, 6, (y, z, d) => { const e = Math.min(z - za, za + 38 - z), v = y + 20; if (e < 2 || y < -25 || y > -16) return d < 1 ? M.GRAPH : -1; if (d < 5) return (d > 1 && Math.abs(v) < 2) ? (z % 13 < 2 ? M.STEEL : M.BRONZE) : (d > 2 && (z - za) % 7 < 2) ? M.DEEP2 : 0; return (z - za) % 14 === 6 && Math.abs(v) > 2 ? M.GOLD_DIM : M.DEEP; }); }
  for (const zc of [350, 438, 604]) { const z0 = zc - 13; skinX(g, 287, 262, -4, 26, z0, z0 + 26, 2, (y, z, d) => { const a = (z - z0) % 13, b = (y + 4) % 15; return a < 1 || b < 1 ? (d < 1 ? 0 : M.DEEP2) : (d < 1 && a > 4 && a < 9 && b > 9 && b < 12 ? M.GRAPH : -1); }); }
  skinX(g, 287, 262, -6, 22, 509, 545, 1, (y, z, d, o) => { const v = Math.abs(y - 7.5), u = z - 509; return o === M.DEEP || o === M.DEEP2 ? -1 : (u < 7 && v < 11) || (v > 5 && v < 11 && u < 33 - Math.max(0, 9 - v) * 2.4) ? M.MARK : -1; });
  // 舱体外壁叠甲：前缘开叉的护板逐片压叠，板心下沉露出检修窗列；板间留出整片素面
  for (const [za, zb, ya, yb] of [[204, 262, -8, 30], [272, 332, -8, 30], [368, 420, -6, 28], [456, 504, -6, 28]]) { const yc = (ya + yb) / 2 - 0.5, hh = (yb - ya) / 2; raiseX(g, 284, 258, ya, yb, za, zb + 12, (y, z) => {
    const Y = Math.abs(y - yc), tip = zb + (Y > 5 ? 11 - Math.floor((hh - Y) / 3) * 0 - Math.floor(Math.abs(Y - hh * 0.62) / 3) * 3 : -7), e = Math.min(z - za, tip - z, (hh - Y) * 1.4 + 0.5); if (e < 0) return null;
    if (e < 1.5) return [1, M.STEEL]; if (e < 5) return [3, M.SHELL]; if (e < 6.2) return [2, M.DEEP2]; const u = z - za - 12, L = zb - za; if (Y < 5 && u > 0 && u < L - 30) return u % 9 < 6 && Y < 3 ? [1, u % 27 < 9 ? M.GOLD_DIM : M.DEEP] : [2, M.GRAPH]; return [2, u > L - 26 && u < L - 21 && Y > 5 ? M.MARK : M.SHELL2]; }); }
  // 首门唇外侧：两级包边、铰座与一列指示窗
  for (const [ya, yb] of [[12, 44], [-44, -12]]) raiseX(g, 285, 256, ya, yb, 630, 668, (y, z) => { const e = Math.min(z - 630, 667 - z), v = Math.min(y - ya, yb - 1 - y); if (v < 0) return null; if (e < 2 || v < 1) return [1, M.STEEL]; if (z > 644 && z < 648) return null; if (z >= 634 && z < 638 && v > 3) return (y + 100) % 7 < 4 ? [1, M.GOLD_DIM] : [2, M.GRAPH]; return z > 647 ? [3, M.SHELL] : [2, M.SHELL2]; });
  for (const y of [-34, 22]) raiseX(g, 285, 256, y, y + 12, 578, 588, (yy, z) => [z % 5 < 2 ? 2 : 4, z % 5 < 2 ? M.DEEP2 : M.GRAPH]);
  // 主炮基座顶面：装填光脊与散热栅
  skinY(g, 90, 30, 0, 40, 562, 668, 4, (x, z, d) => { const s = (z - 560) % 28; if (s < 4 || s > 23) return -1; if (x < 5) return d < 2 ? 0 : (d === 2 ? M.CHARGE : -1); if (x === 5 || x === 6) return d < 1 ? M.STEEL : -1; if (x > 11 && x < 27) return x % 4 < 2 ? (d < 3 ? 0 : M.DEEP) : (d < 1 ? 0 : M.GRAPH); return -1; });
  /* —— 炮台底座：沿舱体上缘与叉根 —— */
  for (const p of TURRETS) { const [x, y, z] = p; for (let k = 0; k < 3; k++) g.box(x - 10 + k * 2, y - 17 + k * 2, z - 13 + k * 2, x + 10 - k * 2, y - 15 + k * 2 + (k === 2 ? 1 : 0), z + 13 - k * 2, k === 1 ? M.DEEP2 : M.SHELL2); g.box(x - 3, y - 11, z - 5, x + 3, y - 9, z + 5, M.ICE); }
  /* —— 表面细件：小窗、天线、阀组 —— */
  for (let k = 0; k < 90; k++) { const z = 230 + Math.floor(hash(9, k) * 330), s = hash(10, k); if (s < 0.5) { const y = 82 + Math.floor(hash(11, k) * 8); g.fill(60, y, z, 84, y + 1, z + 2, (x, yy, zz, o) => (o === M.SHELL || o === M.SHELL2) && !g.get(x + 1, yy, zz) ? M.WIN : -1); } }
  for (const [x, z, h] of [[34, 420, 24], [40, 446, 16], [58, 400, 12], [20, 500, 14]]) { g.box(x, 178, z, x + 2, 180 + h, z + 2, M.STEEL); g.box(x - 2, 180 + h * 0.5, z, x + 4, 181 + h * 0.5, z + 2, M.DEEP2); }
}
// 悬浮脉冲炮台（炮心位置，右舷；左舷镜像）
export const TURRETS = [[230, 74, 290], [230, 74, 356], [230, 74, 424], [230, 74, 490], [230, 74, 556], [140, 76, 660], [146, 72, 740], [146, 62, 826]];
