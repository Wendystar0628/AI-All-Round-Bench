// 近卫舰（紧凑厚实）、前卫舰（舒展延伸）、舰载小艇、炮台与导弹
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { VANGUARD } from '../layout.js';
import { hash3 } from '../core/math.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, ACCENT: A, CYAN: C, AMBER: W, ENGINE: E, TIP, LAMP: L } = MAT;

function windows(g, s, y, z0, z1, seed, from) {
  g.skin(0, s, y, y + 1, z0, z1, s * from, 0, (x, yy, z, m) => {
    if ((m === H || m === H2) && hash3(Math.floor(z / 7), y, seed) < 0.4 && z % 2 === 0) g.set(x, yy, z, W);
  });
}

// 下沉一格的深靛青嵌板（全舰队统一的第二色调）
function inlay(g, axis, sign, u0, u1, v0, v1, from, to) {
  g.skin(axis, sign, u0, u1, v0, v1, from, to, (x, y, z, m) => {
    if (m !== H && m !== H2) return;
    const p = [x, y, z];
    p[axis] -= sign;
    if (g.get(p[0], p[1], p[2])) { g.set(x, y, z, 0); g.set(p[0], p[1], p[2], D); } else g.set(x, y, z, D);
  });
}

function nozzle(g, cx, cy, R, z0, z1) {
  g.cylZ(cx, cy, R + 1, z0, z0 + 2, M, R - 2);
  g.cylZ(cx, cy, R, z0 + 2, z0 + Math.floor((z1 - z0) * 0.5), D, R - 3);
  g.cylZ(cx, cy, R + 1, z0 + Math.floor((z1 - z0) * 0.5), z1, H, R - 3);
  g.cylZ(cx, cy, R - 3, z1 - 3, z1, E);
  g.cylZ(cx, cy, Math.max(1, R - 3), z0 + Math.floor((z1 - z0) * 0.45), z0 + Math.floor((z1 - z0) * 0.45) + 2, C, R - 4);
}

export function buildGuard() {
  const g = new VoxelGrid(-64, -40, -100, 64, 56, 100);
  // 中央主体：深色芯 + 叠层壳片
  g.loft(-62, 40, (z) => ({ hw: 22, y0: -16, y1: 18, ct: 7, cb: 7 }), D);
  for (const [z0, z1] of [[-60, -30], [-26, 6], [10, 40]]) {
    g.loft(z0, z1, () => ({ hw: 25, y0: 10, y1: 20, ct: 6 }), H);
    g.loft(z0 + 3, z1 - 2, () => ({ hw: 24, y0: -19, y1: -9, cb: 6 }), H);
    g.chamferXZ(20, -8, z0 + 5, 28, 8, z1, 4, H, true);
  }
  // 顶部三叠阶片
  g.chamferXZ(-20, 20, -52, 20, 25, 30, 9, H);
  g.chamferXZ(-15, 25, -46, 15, 29, 12, 7, H);
  g.chamferXZ(-9, 29, -38, 9, 33, -6, 4, D);
  g.mbox(3, 33, -30, 7, 34, -12, H);
  g.box(-2, 33, -34, 2, 36, -18, D); g.box(-1, 36, -28, 1, 42, -26, M); g.box(-1, 42, -28, 1, 43, -26, W);
  g.box(-1, 33, -44, 1, 37, -34, H);
  // 侧舷壳层与短翼
  g.chamferXZ(26, -10, -48, 38, 10, 18, 10, H, true);
  g.chamferXZ(32, -6, -42, 40, 6, 6, 8, D, true);
  g.chamferXZ(36, -3, -56, 50, 3, -22, 12, H, true);
  g.mbox(47, -2, -52, 50, 2, -40, A);
  g.mbox(49, -1, -36, 50, 1, -30, C);
  // 舷侧深槽与缝线
  g.mbox(25, -1, -44, 27, 1, 36, C);
  // 舰首短叉（颚）
  for (let z = 30; z < 87; z++) {
    const xi = z < 60 ? 7 : 8 + Math.floor((z - 60) / 10);
    const xo = z < 46 ? 24 : 24 - Math.floor((z - 46) / 5);
    if (xo - xi < 2) continue;
    g.chamfer(xi, -13, z, xo, z < 70 ? 13 : 10, z + 1, 5, H, true);
  }
  g.mbox(7, -6, 34, 9, 6, 72, D);
  g.mbox(8, -2, 40, 9, 0, 70, C);
  g.chamfer(-7, -8, 30, 7, 6, 46, 3, D);
  g.cylZ(0, -1, 3.5, 46, 50, M, 1.5);
  g.box(-1, -2, 46, 1, 0, 47, C);
  g.chamferXZ(10, 13, 34, 20, 17, 62, 4, H2, true);
  // 炮座
  for (const [x, y, z] of [[41, 12, 14], [30, 25, -38], [41, -12, -20]]) {
    const inner = x > 0 ? 18 : -18;
    g.chamfer(Math.min(inner, x + 5), y - 6, z - 7, Math.max(inner, x + 5), y - 2, z + 7, 1, D);
    g.chamferXZ(x - 6, y - 2, z - 7, x + 6, y, z + 7, 3, M, true);
  }
  // 腹部
  g.chamfer(-12, -26, -40, 12, -19, 24, 3, H);
  g.chamfer(-6, -30, -28, 6, -26, 8, 2, D);
  g.box(-2, -31, -22, 2, -30, -2, C);
  // 艉部
  g.chamfer(-27, -17, -74, 27, 17, -58, 9, D);
  g.chamfer(-20, 17, -72, 20, 21, -52, 3, H);
  g.chamfer(-20, -21, -72, 20, -17, -52, 3, H);
  g.mbox(30, -10, -68, 34, 8, -46, H);
  nozzle(g, 0, 0, 11, -87, -72);
  nozzle(g, -23, -2, 8, -83, -68);
  nozzle(g, 23, -2, 8, -83, -68);
  // 细节
  g.panels([1, 1], [-52, 52, -74, 87, 55, -40], { cell: [14, 18], alt: { from: H, to: H2 }, chance: 0.18, groove: true, grooveMat: D, seed: 41 });
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    for (const [z0, z1] of [[-57, -31], [-25, 5], [11, 38]]) inlay(g, 1, 1, ...X(12, 22), z0, z1, 55, -20);
    inlay(g, 1, 1, ...X(2, 8), 13, 28, 55, -20);
    inlay(g, 1, 1, ...X(31, 37), -40, 2, 55, -20);
    inlay(g, 1, 1, ...X(12, 19), 50, 72, 55, -20);
    inlay(g, 0, s, -7, -2, -46, 12, s * 62, s * 20);
    inlay(g, 0, s, -11, -5, 36, 76, s * 62, s * 6);
  }
  for (const s of [1, -1]) {
    windows(g, s, 14, -56, 38, 3, 60); windows(g, s, -12, -56, 38, 4, 60); windows(g, s, 2, -40, 14, 5, 60);
  }
  return g;
}

export function buildVanguard() {
  const g = new VoxelGrid(-64, -40, -120, 64, 48, 120);
  // 纤长中轴
  g.loft(-84, 30, (z) => ({ hw: 10, y0: -9, y1: 10, ct: 4, cb: 4 }), D);
  for (const [z0, z1] of [[-82, -52], [-48, -18], [-14, 30]]) {
    g.loft(z0, z1, () => ({ hw: 13, y0: 5, y1: 12, ct: 4 }), H);
    g.loft(z0 + 4, z1 - 3, () => ({ hw: 12, y0: -12, y1: -5, cb: 4 }), H);
    g.chamferXZ(9, -4, z0 + 6, 15, 4, z1, 3, H, true);
  }
  g.chamferXZ(-8, 12, -70, 8, 15, 8, 4, H);
  g.chamferXZ(-5, 15, -54, 5, 18, -12, 3, D);
  g.mbox(12, -1, -78, 14, 0, 28, C);
  // 背鳍刃
  for (let y = 18; y < 32; y++) {
    const t = y - 18;
    g.box(-1, y, -66 - t, 1, y + 1, -30 - t * 2, H);
  }
  g.box(-1, 32, -80, 1, 34, -76, C);
  // 远伸分叉双刃
  for (let z = 24; z < 112; z++) {
    const xi = z < 80 ? 9 : 9 - Math.floor((z - 80) / 12);
    const w = z < 60 ? 9 : z < 84 ? 7 : z < 100 ? 5 : 3;
    const yh = z < 68 ? 8 : z < 94 ? 6 : 3;
    g.chamfer(xi, -yh + 1, z, xi + w, yh, z + 1, 3, H, true);
  }
  g.mbox(10, -2, 30, 11, 0, 96, D);
  g.mbox(9, 0, 34, 10, 1, 90, C);
  // 叉间格构
  for (const z of [38, 60]) { g.box(-9, -2, z, 9, 1, z + 3, M); g.box(-2, -6, z, 2, 4, z + 3, D); }
  g.line([-9, 0, 40], [9, 0, 60], 1, D);
  g.line([9, 0, 40], [-9, 0, 60], 1, D);
  // 导弹发射舱（左右外伸）
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    let [x0, x1] = X(29, 48);
    g.chamfer(x0, -10, -52, x1, 11, 30, 4, H);
    [x0, x1] = X(31, 46);
    g.chamfer(x0, 11, -46, x1, 14, 18, 2, D);
    g.chamfer(x0, -13, -44, x1, -10, 14, 2, D);
    // 槽列（顶部）
    for (let z = -40; z < 14; z += 9) {
      [x0, x1] = X(33, 45);
      g.box(x0, 12, z, x1, 14, z + 5, 0);
      g.box(x0, 11, z, x1, 12, z + 5, K);
      [x0, x1] = X(34, 36); g.box(x0, 11, z + 1, x1, 13, z + 4, TIP);
      [x0, x1] = X(42, 44); g.box(x0, 11, z + 1, x1, 13, z + 4, TIP);
    }
    // 前部发射口
    [x0, x1] = X(30, 47);
    g.box(x0, -9, 24, x1, 10, 30, D);
    for (const t of VANGUARD.tubes) {
      if (Math.sign(t[0]) !== s) continue;
      g.box(t[0] - 1.5, t[1] - 1.5, 20, t[0] + 1.5, t[1] + 1.5, 31, 0);
      g.box(t[0] - 1.5, t[1] - 1.5, 18, t[0] + 1.5, t[1] + 1.5, 20, K);
      g.box(t[0] - 0.5, t[1] - 0.5, 20, t[0] + 0.5, t[1] + 0.5, 26, TIP);
    }
    [x0, x1] = X(48, 50);
    g.box(x0, -2, -46, x1, 2, 20, A);
    g.box(x0, -1, -52, x1, 1, -46, C);
    // 支撑臂
    [x0, x1] = X(11, 30);
    g.box(x0, -3, -36, x1, 3, -26, H);
    g.box(x0, -2, 0, x1, 2, 8, M);
    g.line([s * 12, -6, -10], [s * 30, -8, -24], 1, D);
  }
  // 腹部
  g.chamfer(-6, -18, -40, 6, -12, 10, 2, D);
  g.box(-1, -19, -34, 1, -18, -4, C);
  // 艉部
  g.chamfer(-18, -11, -94, 18, 11, -80, 6, D);
  g.chamfer(-12, 11, -94, 12, 14, -74, 2, H);
  g.mbox(18, -2, -98, 24, 2, -76, H);
  g.mbox(22, -1, -104, 24, 1, -98, C);
  nozzle(g, -9, 0, 8, -108, -93);
  nozzle(g, 9, 0, 8, -108, -93);
  g.panels([1, 1], [-52, 52, -96, 112, 46, -36], { cell: [11, 16], alt: { from: H, to: H2 }, chance: 0.18, groove: true, grooveMat: D, seed: 51 });
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    inlay(g, 0, s, -7, -2, -48, 16, s * 62, s * 30);
    inlay(g, 0, s, 4, 7, -46, 26, s * 62, s * 30);
    inlay(g, 1, 1, ...X(36, 41), -44, 18, 46, -10);
    for (const [z0, z1] of [[-76, -56], [-42, -22], [-8, 22]]) inlay(g, 1, 1, ...X(5, 10), z0, z1, 46, -10);
    inlay(g, 0, s, -1, 3, 46, 92, s * 30, s * 4);
  }
  for (const s of [1, -1]) { windows(g, s, 8, -80, 28, 6, 60); windows(g, s, -8, -76, 28, 7, 60); windows(g, s, 3, -40, 20, 8, 60); }
  return g;
}

// 小艇：长 30 格，前端双叉 + 主体 + 带分叉翼梢的短翼 + 双喷口
export function buildBoat() {
  const g = new VoxelGrid(-14, -8, -18, 14, 10, 18);
  g.chamfer(-4, -2, -10, 4, 3, 5, 1, H);
  g.chamfer(-3, -3, -9, 3, -2, 3, 0, D);
  g.box(-2, 3, -8, 2, 4, -1, H2);
  g.box(-1, 3, 0, 1, 5, 4, MAT.SCREEN);          // 前部舱罩
  g.box(-1, 4, -8, 1, 7, -5, H); g.box(-1, 7, -8, 1, 8, -6, A); // 背鳍
  g.mbox(2, -1, 5, 4, 2, 10, H);                 // 前端双叉
  g.mbox(2, -1, 10, 3, 1, 15, H);
  g.mbox(2, 0, 14, 3, 1, 15, C);
  g.mbox(4, -1, -11, 8, 1, -3, H);               // 短翼
  g.mbox(4, 1, -10, 6, 2, -5, D);
  g.mbox(8, -1, -12, 10, 1, -6, A);
  g.mbox(9, 1, -12, 10, 4, -9, H);               // 翼梢上下分叉
  g.mbox(9, -4, -12, 10, -1, -9, H);
  g.mbox(9, 3, -9, 10, 4, -8, C);
  g.box(-4, -2, -13, 4, 3, -10, D);              // 尾段
  g.mbox(1, -1, -15, 4, 2, -13, M);              // 左右分开的双喷口
  g.mbox(2, 0, -15, 3, 1, -14, E);
  g.box(-4, 0, -3, -3, 1, 0, W); g.box(3, 0, -3, 4, 1, 0, W);
  return g;
}

// 脉冲炮台：底座
export function buildTurretBase() {
  const g = new VoxelGrid(-20, -2, -20, 20, 14, 20);
  g.cylY(0, 0, 13, 0, 4, D);
  g.cylY(0, 0, 11, 4, 6, H);
  g.cylY(0, 0, 9, 6, 8, D);
  g.cylY(0, 0, 9.5, 5, 6, C, 8.5);
  g.mbox(10, 0, -3, 15, 3, 3, H);
  g.box(-3, 0, -15, 3, 3, -10, H);
  return g;
}
// 脉冲炮台：旋转炮塔（原点为俯仰轴）
export function buildTurretHead() {
  const g = new VoxelGrid(-18, -10, -20, 18, 16, 40);
  g.chamfer(-11, -4, -11, 11, 5, 9, 4, H);
  g.chamferXZ(-7, 5, -9, 7, 8, 5, 3, H);
  g.box(-4, 8, -7, 4, 10, 1, H2);
  g.box(-1, 10, -6, 1, 13, -4, M); g.box(-1, 13, -6, 1, 14, -4, W);
  g.box(-12, -2, -8, -11, 2, 4, C); g.box(11, -2, -8, 12, 2, 4, C);
  g.chamfer(-9, -3, 9, 9, 3, 13, 2, D);
  // 双叉炮管
  g.mbox(3, -2, 13, 7, 3, 30, H);
  g.mbox(4, -1, 30, 6, 2, 36, M);
  g.mbox(3, -2, 18, 7, 3, 21, D);
  g.mbox(3, 3, 14, 7, 4, 24, H2);
  g.mbox(4, -1, 36, 6, 1, 37, MAT.MUZZLE);
  g.box(-2, -1, 13, 2, 1, 16, MAT.CHARGE);
  g.chamfer(-6, -6, -10, 6, -4, 6, 0, D);
  return g;
}
// 近防炮：突出支架上的四联装快速炮
export function buildPDHead() {
  const g = new VoxelGrid(-10, -8, -8, 10, 10, 24);
  g.chamfer(-5, -3, -5, 5, 4, 4, 2, H);
  g.box(-3, 4, -4, 3, 6, 1, H2);
  g.box(-1, 6, -3, 1, 7, -1, C);
  g.mbox(5, -2, -3, 7, 2, 2, D);
  g.mbox(1, -4, 4, 4, 3, 7, D);
  // 上下两对长身管，浅色外套筒与舰体深色背景拉开
  g.mbox(1, 0, 7, 3, 2, 19, H);
  g.mbox(1, -3, 7, 3, -1, 17, H2);
  g.mbox(1, 0, 12, 4, 2, 13, M);
  g.mbox(1, -3, 12, 4, -1, 13, M);
  // 炮口：深色套环中央一格发光膛口
  g.mbox(1, 0, 19, 3, 2, 20, M);
  g.mbox(1, -3, 17, 3, -1, 18, M);
  g.mbox(1, 0, 20, 2, 1, 21, MAT.MUZZLE);
  g.mbox(1, -2, 18, 2, -1, 19, MAT.MUZZLE);
  g.box(-1, 3, 4, 1, 4, 6, C);
  return g;
}
export function buildPDBase() {
  const g = new VoxelGrid(-8, -6, -8, 8, 4, 8);
  g.cylY(0, 0, 5.5, -3, -1, D);
  g.cylY(0, 0, 4, -1, 0, M);
  return g;
}
// 导弹实体
export function buildMissile() {
  const g = new VoxelGrid(-4, -4, -10, 4, 4, 10);
  g.box(-1, -1, -7, 2, 2, 5, H);
  g.box(-1, -1, 5, 2, 2, 7, TIP);
  g.box(0, 0, 7, 1, 1, 8, TIP);
  g.box(-1, -1, -1, 2, 2, 0, D);
  g.box(-2, 0, -7, -1, 1, -3, M); g.box(2, 0, -7, 3, 1, -3, M);
  g.box(0, -2, -7, 1, -1, -3, M); g.box(0, 2, -7, 1, 3, -3, M);
  g.box(-1, -1, -8, 2, 2, -7, E);
  return g;
}
