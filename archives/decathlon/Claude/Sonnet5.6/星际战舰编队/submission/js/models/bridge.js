// 舰桥：约 130×130×60 的中庭指挥大厅（局部原点 = 地面中心，+Z 朝观景开口）
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { hash3, mulberry32 } from '../core/math.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, ACCENT: A, CYAN: C, AMBER: W, SCREEN: S, LAMP: L, PANEL: P, FLOW: F } = MAT;

function consoleUnit(g, x, y, z, face, w = 8) {
  // face: 屏幕朝向 'x+','x-','z+','z-'
  const hw = w / 2;
  if (face === 'x+' || face === 'x-') {
    const s = face === 'x+' ? 1 : -1;
    g.box(x - 2, y, z - hw, x + 2, y + 1, z + hw, D);
    g.box(x - 1, y + 1, z - hw + 1, x + 1, y + 3, z + hw - 1, P);
    g.box(x - 2, y + 3, z - hw, x + 2, y + 4, z + hw, P);
    g.box(x + (s > 0 ? -2 : 1), y + 4, z - hw, x + (s > 0 ? -1 : 2), y + 6, z + hw, P);
    for (let k = -hw + 1; k < hw - 1; k += 1) g.box(x + (s > 0 ? -1 : 0), y + 4, z + k, x + (s > 0 ? 1 : 1), y + 5, z + k + 1, hash3(x, z + k, 3) < 0.7 ? S : C);
  } else {
    const s = face === 'z+' ? 1 : -1;
    g.box(x - hw, y, z - 2, x + hw, y + 1, z + 2, D);
    g.box(x - hw + 1, y + 1, z - 1, x + hw - 1, y + 3, z + 1, P);
    g.box(x - hw, y + 3, z - 2, x + hw, y + 4, z + 2, P);
    g.box(x - hw, y + 4, z + (s > 0 ? -2 : 1), x + hw, y + 6, z + (s > 0 ? -1 : 2), P);
    for (let k = -hw + 1; k < hw - 1; k += 1) g.box(x + k, y + 4, z + (s > 0 ? -1 : 0), x + k + 1, y + 5, z + 1, hash3(x + k, z, 5) < 0.7 ? S : C);
  }
}

function railing(g, x0, z0, x1, z1, y) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), z = Math.round(z0 + ((z1 - z0) * i) / n);
    g.box(x, y + 4, z, x + 1, y + 5, z + 1, M);
    if (i % 5 === 0) g.box(x, y, z, x + 1, y + 4, z + 1, D);
  }
}

export function buildBridge() {
  const g = new VoxelGrid(-68, -4, -68, 68, 64, 68);
  // 地面
  g.box(-65, -3, -65, 65, 0, 65, D);
  for (let z = -64; z < 64; z += 11) for (let x = -64; x < 64; x += 11) {
    const x1 = Math.min(x + 10, 64), z1 = Math.min(z + 10, 64);
    g.box(x, 0, z, x1, 1, z1, hash3(x, z, 2) < 0.25 ? H2 : P);
  }
  // 中枢环形凹槽与发光缝
  for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) {
    const r = Math.hypot(x + 0.5, z + 0.5);
    if (r > 24 && r < 28) { g.set(x, 0, z, 0); g.set(x, -1, z, r < 26.8 && r > 25.2 ? C : D); }
  }
  // 地面分叉导光线
  for (const s of [1, -1]) {
    for (let i = 0; i < 34; i++) {
      g.set(s * (6 + Math.floor(i * 0.6)), 0, 28 + i, F);
      g.set(s * (26 + i), 0, -8 + Math.floor(i * 0.3), F);
    }
    for (let z = -60; z < -30; z++) g.set(s * 12, 0, z, F);
  }
  // 层叠基座
  g.cylY(0, 0, 21, 0, 2, H);
  g.cylY(0, 0, 17, 2, 4, P);
  g.cylY(0, 0, 21, 1, 2, D, 19.5);
  g.cylY(0, 0, 12, 4, 7, H);
  g.cylY(0, 0, 12.3, 5, 6, C, 11.2);
  g.cylY(0, 0, 9, 7, 9, D);
  g.cylY(0, 0, 8, 9, 10, C, 6);
  // 基座分叉臂
  for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    for (let i = 14; i < 23; i++) {
      const x = dx * i * 0.72, z = dz * i * 0.72;
      g.box(x - 2, 0, z - 2, x + 2, 3, z + 2, H);
    }
    g.box(dx * 17 - 1, 3, dz * 17 - 1, dx * 17 + 1, 8, dz * 17 + 1, P);
    g.box(dx * 17 - 1, 8, dz * 17 - 1, dx * 17 + 1, 9, dz * 17 + 1, C);
  }
  // 中枢周围控制台环
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + Math.PI / 16;
    const x = Math.round(Math.sin(a) * 33), z = Math.round(Math.cos(a) * 33);
    if (z > 26) continue;
    const face = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'x+' : 'x-') : (z > 0 ? 'z+' : 'z-');
    consoleUnit(g, x, 1, z, face, 8);
  }
  // 侧层平台
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    let [x0, x1] = X(37, 62);
    g.box(x0, 12, -50, x1, 14, 52, D);
    g.box(x0, 14, -50, x1, 15, 52, P);
    [x0, x1] = X(36, 38); g.box(x0, 12, -50, x1, 16, 52, H);
    [x0, x1] = X(36, 37); g.box(x0, 12, -48, x1, 13, 50, C);
    // 立柱（带叉形托座）
    for (let z = -46; z <= 46; z += 23) {
      [x0, x1] = X(37, 41); g.box(x0, 0, z - 2, x1, 12, z + 2, P);
      [x0, x1] = X(36, 44); g.box(x0, 9, z - 3, x1, 12, z - 1, H); g.box(x0, 9, z + 1, x1, 12, z + 3, H);
      [x0, x1] = X(36, 37); g.box(x0, 2, z - 1, x1, 9, z + 1, C);
    }
    railing(g, s * 36 - (s > 0 ? 0 : 1), -46, s * 36 - (s > 0 ? 0 : 1), 50, 15);
    // 一层控制台两排
    for (let z = -40; z <= 40; z += 16) {
      consoleUnit(g, s * 45, 15, z, s > 0 ? 'x+' : 'x-', 9);
      consoleUnit(g, s * 56, 15, z + 7, s > 0 ? 'x+' : 'x-', 9);
    }
    // 二层挑台
    [x0, x1] = X(49, 62);
    g.box(x0, 28, -62, x1, 30, 44, D);
    g.box(x0, 30, -62, x1, 31, 44, P);
    [x0, x1] = X(48, 50); g.box(x0, 27, -62, x1, 31, 44, H);
    [x0, x1] = X(48, 49); g.box(x0, 27, -60, x1, 28, 42, C);
    railing(g, s * 48 - (s > 0 ? 0 : 1), -58, s * 48 - (s > 0 ? 0 : 1), 42, 31);
    for (let z = -50; z <= 34; z += 17) consoleUnit(g, s * 57, 31, z, s > 0 ? 'x+' : 'x-', 8);
    for (let z = -56; z <= 40; z += 24) { [x0, x1] = X(52, 62); g.box(x0, 24, z - 1, x1, 28, z + 1, H2); }
    // 后部阶梯
    for (let i = 0; i < 12; i++) {
      [x0, x1] = X(40, 48);
      g.box(x0, 0, -62 + i, x1, 13 - i + 1, -61 + i, P);
      [x0, x1] = X(40, 41); g.box(x0, 13 - i, -62 + i, x1, 14 - i, -61 + i, C);
    }
    // 侧壁
    [x0, x1] = X(62, 65);
    g.box(x0, 0, -65, x1, 60, 65, D);
    for (let z = -60; z <= 60; z += 15) {
      [x0, x1] = X(59, 62); g.box(x0, 0, z - 2, x1, 56, z + 2, P);
      [x0, x1] = X(58, 59); g.box(x0, 16, z - 1, x1, 25, z + 1, H);
      [x0, x1] = X(58, 59); g.box(x0, 34, z - 1, x1, 50, z, L);
    }
    for (let z = -52; z <= 52; z += 15) {
      [x0, x1] = X(61, 62); g.box(x0, 34, z - 4, x1, 46, z + 4, K);
      for (let yy = 36; yy < 45; yy += 2) { [x0, x1] = X(60.5, 62); g.box(x0, yy, z - 3, x1, yy + 1, z - 3 + 2 + Math.floor(hash3(z, yy, s + 3) * 5), S); }
      [x0, x1] = X(61, 62); g.box(x0, 18, z - 3, x1, 20, z + 3, W);
      g.box(x0, 4, z - 3, x1, 5, z + 3, C);
    }
  }
  // 后墙与舱门
  g.box(-65, 0, -65, 65, 60, -62, D);
  for (let x = -56; x <= 56; x += 14) g.box(x - 2, 0, -62, x + 2, 56, -60, P);
  g.box(-12, 0, -63, 12, 26, -60, H);
  g.box(-9, 1, -65, 9, 23, -60, 0);
  g.box(-9, 0, -65, 9, 23, -64, K);
  g.box(-10, 1, -60.5, -9, 23, -59.5, C); g.box(9, 1, -60.5, 10, 23, -59.5, C);
  g.box(-9, 23, -60, 9, 24, -59, C);
  for (const x of [-40, 40]) { g.box(x - 10, 34, -61, x + 10, 48, -60, K); g.box(x - 8, 36, -60, x + 8, 37, -59, S); g.box(x - 8, 40, -60, x + 3, 41, -59, S); g.box(x - 8, 44, -60, x + 6, 45, -59, C); }
  // 前墙观景开口
  g.box(-65, 0, 61, 65, 60, 65, D);
  g.box(-52, 13, 58, 52, 52, 65, 0);
  g.box(-56, 9, 57, 56, 13, 62, H);
  g.box(-56, 52, 57, 56, 56, 62, H);
  g.mbox(52, 9, 57, 56, 56, 62, H);
  g.box(-50, 12, 57, 50, 13, 58, C);
  g.box(-52, 52, 57, 52, 53, 58, C);
  // 分叉窗棂（Y 形）
  for (const s of [1, -1]) {
    const bx = s * 22;
    g.line([bx, 13, 60], [bx, 28, 60], 1.5, P);
    g.line([bx, 28, 60], [bx - s * 9, 52, 60], 1.2, P);
    g.line([bx, 28, 60], [bx + s * 11, 52, 60], 1.2, P);
    g.line([bx, 27, 59], [bx, 30, 59], 1, M);
    g.line([s * 40, 13, 60], [s * 52, 30, 60], 1.2, P);
  }
  // 前部控制台长排
  for (let x = -44; x <= 44; x += 12) {
    if (Math.abs(x) < 4) continue;
    consoleUnit(g, x, 1, 50, 'z+', 9);
  }
  g.box(-48, 1, 55, 48, 8, 57, P);
  g.box(-48, 8, 55, 48, 9, 57, H);
  for (let x = -46; x < 46; x += 4) g.box(x, 4, 54, x + 2, 5, 55, hash3(x, 1, 9) < 0.6 ? C : W);
  // 顶棚与跨空梁架
  g.box(-65, 58, -65, 65, 61, 65, D);
  for (const z of [-44, -14, 16, 44]) {
    g.box(-62, 52, z - 2, 62, 55, z + 2, P);
    g.box(-62, 55, z - 1, 62, 58, z + 1, D);
    g.box(-50, 51, z - 1, 50, 52, z + 1, H);
    for (let x = -44; x <= 44; x += 11) g.box(x, 50, z, x + 3, 51, z + 1, L);
    for (const s of [1, -1]) {
      for (let i = 0; i < 12; i++) g.box(s * (61 - i) - 1, 52 - 12 + i, z - 1, s * (61 - i) + 1, 52, z + 1, P);
    }
  }
  g.mbox(22, 54, -62, 26, 58, 62, P);
  g.mbox(23, 53, -60, 25, 54, 60, C);
  // 中枢上方悬挂环
  for (let x = -30; x < 30; x++) for (let z = -30; z < 30; z++) {
    const r = Math.hypot(x + 0.5, z + 0.5);
    if (r > 22 && r < 26) { g.box(x, 44, z, x + 1, 46, z + 1, H); if (r > 23.5 && r < 24.5) g.set(x, 43, z, C); }
    if (r > 26 && r < 27) g.set(x, 45, z, M);
  }
  for (const [x, z] of [[17, 17], [-17, 17], [17, -17], [-17, -17]]) { g.box(x - 1, 46, z - 1, x + 1, 58, z + 1, M); g.box(x - 2, 46, z - 2, x + 2, 48, z + 2, D); }
  // 后部近景设备（遮挡画面边缘）
  for (const s of [1, -1]) {
    const x = s * 20;
    g.box(x - 9, 0, -52, x + 9, 3, -44, D);
    g.box(x - 8, 3, -50, x + 8, 9, -46, P);
    g.box(x - 9, 9, -52, x + 9, 10, -44, H);
    for (let k = -7; k < 7; k += 2) g.box(x + k, 10, -50, x + k + 1, 11, -46, hash3(k, s, 4) < 0.5 ? S : C);
    g.box(x + s * 9 - 1, 0, -50, x + s * 9 + 2, 12, -47, P);
    g.box(x + s * 9, 12, -50, x + s * 9 + 1, 14, -47, C);
  }
  return g;
}

// 全息中枢：分叉阵列示意图（透明发光体素）
export function buildHoloGrid() {
  const g = new VoxelGrid(-34, -2, -34, 34, 8, 34);
  const R = MAT.HOLO3;
  for (let x = -32; x < 32; x++) for (let z = -32; z < 32; z++) {
    const r = Math.hypot(x + 0.5, z + 0.5);
    if ((r > 29 && r < 30) || (r > 19.5 && r < 20.2 && ((x + z) & 1)) || (r < 30 && (x === 0 || z === 0) && ((x + z) % 3 === 0))) g.set(x, 0, z, R);
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    g.box(Math.sin(a) * 30, 0, Math.cos(a) * 30, Math.sin(a) * 30 + 1, k % 6 === 0 ? 5 : 2, Math.cos(a) * 30 + 1, R);
  }
  return g;
}
export function buildHoloShip(type) {
  const g = new VoxelGrid(-12, -4, -22, 12, 10, 22);
  const m = MAT.HOLO, a = MAT.HOLO2;
  if (type === 'flag') {
    // 旗舰缩影（琥珀色）：分叉舰首、侧舷舱、塔楼与喷口
    g.box(-1, 0, -9, 1, 2, 3, a);
    g.mbox(1, 0, 2, 2, 1, 12, a);
    g.mbox(3, 0, -9, 5, 1, 1, a);
    g.mbox(1, 0, -5, 3, 1, -4, a);
    g.box(-1, 2, -3, 1, 4, 0, a);
    g.mbox(1, 4, -2, 2, 5, -1, a);
    g.mbox(1, 0, -11, 2, 1, -10, m);
    g.box(0, 0, 4, 1, 1, 9, m);
  } else if (type === 'guard') {
    g.box(-1, 0, -2, 1, 1, 2, m); g.mbox(1, 0, 0, 2, 1, 3, m); g.box(0, 1, -1, 1, 2, 0, m);
  } else if (type === 'van') {
    g.box(0, 0, -3, 1, 1, 4, m); g.mbox(2, 0, -2, 3, 1, 2, m); g.mbox(1, 0, -1, 2, 1, 0, m);
  } else {
    const rnd = mulberry32(5);
    for (let i = 0; i < 40; i++) g.set(Math.floor((rnd() - 0.5) * 8), Math.floor((rnd() - 0.3) * 4), Math.floor((rnd() - 0.5) * 8), MAT.HOLO2);
  }
  return g;
}
// 悬浮投影屏
export function buildHoloScreen(seed) {
  const g = new VoxelGrid(-14, -10, -2, 14, 10, 2);
  const rnd = mulberry32(seed);
  g.box(-12, 8, 0, 12, 9, 1, MAT.HOLO3); g.box(-12, -8, 0, 12, -7, 1, MAT.HOLO3);
  g.box(-13, -8, 0, -12, 9, 1, MAT.HOLO3); g.box(12, -8, 0, 13, 9, 1, MAT.HOLO3);
  for (let y = 5; y > -6; y -= 3) {
    let x = -10;
    while (x < 10) {
      const w = 1 + Math.floor(rnd() * 5);
      if (rnd() < 0.55) g.box(x, y, 0, Math.min(x + w, 10), y + 1, 1, rnd() < 0.2 ? MAT.HOLO2 : MAT.HOLO);
      x += w + 1;
    }
  }
  return g;
}
