// 贯通式小艇机库（局部：x∈[-42,42] y∈[0,64] z∈[0,370]，z=0 为舱口，+x 为外舷）
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { hash3 } from '../core/math.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, ACCENT: A, CYAN: C, AMBER: W, LAMP: L, PANEL: P, SCREEN: S, FLOW: F, WHITEGLOW: G } = MAT;

// 外舷长开口（与旗舰外壳对应）
export const HANGAR_WINDOWS = [[32, 78], [114, 160], [204, 250], [292, 336]];
const inWindow = (z) => HANGAR_WINDOWS.some(([a, b]) => z >= a - 1 && z < b + 1);

// 泊位（局部坐标），y 为小艇中心
export function berths() {
  const list = [];
  for (let k = 0; k < 9; k++) {
    const z = 18 + k * 40;
    if (z > 216 && z < 262) continue;
    for (const s of [1, -1]) {
      list.push({ p: [s * 24, 9, z], side: s, level: 0 });
      if (!(s > 0 && inWindow(z))) list.push({ p: [s * 24.5, 35, z + 2], side: s, level: 1 });
    }
  }
  return list;
}

export function buildHangar() {
  const g = new VoxelGrid(-46, -4, -2, 46, 68, 374);
  // 地面
  g.box(-42, -2, 0, 42, 1, 370, D);
  for (let z = 0; z < 370; z += 14) {
    g.box(-13, 1, z, -1, 2, z + 13, P);
    g.box(1, 1, z, 13, 2, z + 13, hash3(z, 0, 1) < 0.3 ? H2 : P);
  }
  g.box(-1, 0, 0, 1, 1, 366, F);
  for (let z = 4; z < 362; z += 8) g.mbox(15, 1, z, 16, 2, z + 4, C);
  for (let z = 26; z < 340; z += 44) {
    for (let i = 0; i < 9; i++) {
      g.mbox(2 + i, 1, z - i, 3 + i, 2, z - i + 3, W);
    }
  }
  // 泊位隔翼与停泊凹位
  for (let k = 0; k < 10; k++) {
    const z = k * 40 - 2;
    for (const s of [1, -1]) {
      const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
      let x0, x1;
      [x0, x1] = X(20, 42);
      g.box(x0, 1, z, x1, 5, z + 4, H);
      [x0, x1] = X(28, 42);
      g.box(x0, 5, z, x1, 20, z + 4, P);
      [x0, x1] = X(36, 42);
      g.box(x0, 20, z, x1, 28, z + 4, P);
      [x0, x1] = X(20, 21); g.box(x0, 2, z, x1, 3, z + 4, C);
      [x0, x1] = X(27, 28); g.box(x0, 6, z + 1, x1, 18, z + 3, C);
      // 泊位垫与叉形夹具
      [x0, x1] = X(19, 40); g.box(x0, 1, z + 9, x1, 2, z + 31, D);
      [x0, x1] = X(22, 24); g.box(x0, 2, z + 14, x1, 3, z + 28, M);
      [x0, x1] = X(36, 38); g.box(x0, 2, z + 14, x1, 3, z + 28, M);
      for (const dz of [14, 26]) {
        [x0, x1] = X(23, 37); g.box(x0, 2, z + dz, x1, 4, z + dz + 2, D);
        [x0, x1] = X(23, 25); g.box(x0, 4, z + dz, x1, 8, z + dz + 2, H2);
        [x0, x1] = X(35, 37); g.box(x0, 4, z + dz, x1, 8, z + dz + 2, H2);
      }
      [x0, x1] = X(40, 42); g.box(x0, 4, z + 10, x1, 18, z + 30, D);
      [x0, x1] = X(39.5, 40.5); g.box(x0, 12, z + 13, x1, 13, z + 27, L);
      // 泊位编号灯（分叉刻线）
      const n = (k % 5) + 1;
      for (let i = 0; i < n; i++) { [x0, x1] = X(19, 20); g.box(x0, 2, z + 8 + i * 2, x1, 3, z + 9 + i * 2, W); }
    }
  }
  // 上层泊位平台
  for (const s of [1, -1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    let [x0, x1] = X(25, 42);
    for (let z = 0; z < 366; z++) {
      if (s > 0 && inWindow(z)) {
        // 开口前保留窄走桥
        g.box(27, 27, z, 30, 29, z + 1, H2);
        continue;
      }
      g.box(x0, 27, z, x1, 30, z + 1, z % 40 < 2 ? H : P);
    }
    [x0, x1] = X(24, 26); g.box(x0, 26, 0, x1, 31, 366, H);
    [x0, x1] = X(24, 25); g.box(x0, 26, 2, x1, 27, 364, C);
    for (let z = 3; z < 364; z += 6) { [x0, x1] = X(24, 25); g.box(x0, 31, z, x1, 34, z + 1, M); }
    [x0, x1] = X(24, 25); g.box(x0, 34, 2, x1, 35, 364, M);
    for (let k = 0; k < 10; k++) {
      const z = k * 40 - 2;
      [x0, x1] = X(30, 42);
      if (!(s > 0 && inWindow(z + 2))) g.box(x0, 30, z, x1, 50, z + 4, P);
      [x0, x1] = X(29, 30);
      if (!(s > 0 && inWindow(z + 2))) g.box(x0, 32, z + 1, x1, 46, z + 3, C);
    }
  }
  // 侧壁内衬（外舷长开口处留空）
  for (const s of [1, -1]) {
    for (let z = 0; z < 366; z++) {
      const open = s > 0 && inWindow(z);
      const x = s > 0 ? 41 : -42;
      if (!open) g.box(x, 1, z, x + 1, 64, z + 1, D);
      else { g.box(x, 1, z, x + 1, 13, z + 1, D); g.box(x, 47, z, x + 1, 64, z + 1, D); }
      if (!open && z % 20 < 3) g.box(s > 0 ? 39 : -41, 1, z, s > 0 ? 41 : -39, 60, z + 1, P);
      if (!open && z % 9 < 4 && hash3(Math.floor(z / 9), s, 8) < 0.5) g.box(x, 53, z, x + 1, 54, z + 1, W);
      if (!open && z % 40 > 10 && z % 40 < 30 && z % 3 === 0) g.box(x, 40, z, x + 1, 43, z + 1, S);
    }
  }
  // 顶部梁架
  g.box(-42, 62, 0, 42, 65, 366, D);
  for (let z = 10; z < 366; z += 24) {
    g.box(-42, 57, z, 42, 60, z + 3, P);
    g.box(-42, 60, z + 1, 42, 62, z + 2, M);
    for (const s of [1, -1]) for (let i = 0; i < 8; i++) g.box(s * (40 - i) - 1, 49 + i, z, s * (40 - i) + 1, 57, z + 3, P);
    g.box(-4, 56, z, 4, 57, z + 2, L);
  }
  g.mbox(16, 59, 0, 19, 62, 366, H2);
  g.mbox(30, 60, 0, 33, 62, 366, M);
  g.mbox(8, 61, 0, 9, 62, 366, C);
  // 跨舱桥架
  for (const z of [86, 178, 296]) {
    g.box(-42, 45, z, 42, 48, z + 10, H);
    g.box(-42, 48, z, 42, 49, z + 1, M); g.box(-42, 48, z + 9, 42, 49, z + 10, M);
    g.box(-42, 52, z, 42, 53, z, M);
    for (let x = -40; x <= 40; x += 8) { g.box(x, 49, z, x + 1, 53, z + 1, D); g.box(x, 49, z + 9, x + 1, 53, z + 10, D); }
    g.box(-40, 53, z, 41, 54, z + 1, M); g.box(-40, 53, z + 9, 41, 54, z + 10, M);
    g.box(-24, 40, z + 3, 24, 42, z + 7, D);
    for (let x = -24; x < 24; x += 12) { g.line([x, 42, z + 5], [x + 6, 45, z + 5], 0.7, M); g.line([x + 12, 42, z + 5], [x + 6, 45, z + 5], 0.7, M); }
    for (let x = -20; x <= 20; x += 8) g.box(x - 1, 39, z + 4, x + 1, 40, z + 6, L);
    g.box(-42, 46, z - 0.5, 42, 47, z, C);
  }
  // 深处第二重舱口
  const gz = 232;
  g.box(-42, 0, gz, 42, 58, gz + 12, P);
  g.box(-27, 1, gz - 2, 27, 48, gz + 14, 0);
  const ring = (w, h, z0, z1, t, m) => {
    g.box(-w, h - t, z0, w, h, z1, m); g.mbox(w - t, 1, z0, w, h, z1, m);
  };
  ring(34, 55, gz - 5, gz, 6, H);
  ring(30, 51, gz - 8, gz - 5, 3, H2);
  ring(27.5, 48.5, gz - 8.5, gz - 8, 1, C);
  ring(27, 48, gz + 12, gz + 13, 1, C);
  for (let y = 3; y < 46; y += 6) { g.mbox(30, y, gz - 6, 34, y + 3, gz - 5, (y % 12 === 3) ? W : D); }
  for (let x = -24; x < 24; x += 6) g.box(x, 49, gz - 6, x + 3, 52, gz - 5, W);
  g.box(-8, 55, gz - 3, 8, 58, gz + 3, D); g.box(-6, 56, gz - 4, 6, 57, gz - 3, C);
  // 维修构架（抽象机械臂）
  for (const [z, s] of [[62, 1], [62, -1], [142, -1], [202, 1], [262, -1], [318, 1], [350, -1]]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    if (s > 0 && inWindow(z)) continue;
    let [x0, x1] = X(36, 42);
    g.box(x0, 19, z - 4, x1, 27, z + 4, M);
    [x0, x1] = X(24, 37); g.box(x0, 21, z - 2, x1, 25, z + 2, H2);
    [x0, x1] = X(22, 27); g.box(x0, 19, z - 3, x1, 27, z + 3, D);
    [x0, x1] = X(22.5, 26.5); g.box(x0, 27, z - 1, x1, 28, z + 1, C);
    [x0, x1] = X(18, 22); g.box(x0, 18, z - 2, x1, 23, z + 2, H2);
    [x0, x1] = X(17, 23); g.box(x0, 16, z - 4, x1, 18, z + 4, D);
    for (const dz of [-4, 3]) { [x0, x1] = X(17, 19); g.box(x0, 13, z + dz, x1, 16, z + dz + 1, M); }
  }
  // 尽头舱壁与远端光缝
  g.box(-42, 0, 356, 42, 64, 366, D);
  g.box(-28, 0, 352, 28, 50, 356, P);
  g.box(-20, 4, 350, 20, 42, 356, 0);
  g.box(-20, 4, 355, 20, 42, 356, K);
  for (let x = -16; x <= 16; x += 8) g.box(x - 1, 6, 354, x + 1, 40, 355, G);
  g.box(-20, 42, 351, 20, 43, 352, C); g.mbox(20, 4, 351, 21, 42, 352, C);
  for (let x = -36; x <= 36; x += 6) if (Math.abs(x) > 28) g.box(x - 1, 10, 355, x + 1, 54, 356, C);
  g.box(-30, 54, 355, 30, 55, 356, L);
  return g;
}
