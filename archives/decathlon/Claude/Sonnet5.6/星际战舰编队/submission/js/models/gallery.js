// 能量装填与导能长廊（局部：x∈[-55,55] y∈[0,72] z∈[0,396]，+z 朝发光腔口）
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';
import { hash3 } from '../core/math.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, CYAN: C, AMBER: W, LAMP: L, PANEL: P, FLOW: F, CHARGE: Q, WHITEGLOW: G, MUZZLE: MZ } = MAT;

export const PORTALS = [22, 72, 122, 172, 222, 272, 322];
export const SHELVES = [11, 21, 31, 41];

export function buildGallery() {
  const g = new VoxelGrid(-60, -6, -4, 60, 78, 400);
  // 地面与中央导能沟
  g.box(-55, -4, 0, 55, 2, 392, D);
  g.box(-7, -2, 0, 7, 2, 366, 0);
  g.box(-7, -4, 0, 7, -2, 366, K);
  g.box(-3, -2, 0, 3, -1, 366, F);
  g.mbox(7, 2, 0, 9, 3, 366, H2);
  g.mbox(6, 0, 0, 7, 1, 366, C);
  for (let z = 0; z < 366; z += 12) {
    g.mbox(10, 2, z, 25, 3, z + 11, hash3(z, 1, 4) < 0.35 ? H2 : P);
    g.box(-7, 0, z + 4, 7, 2, z + 6, M);
  }
  g.mbox(27, 2, 0, 28, 3, 366, D);
  for (let z = 2; z < 362; z += 7) g.mbox(26, 2, z, 27, 3, z + 3, W);
  // 侧墙
  g.mbox(52, 0, 0, 58, 74, 392, D);
  for (let z = 0; z < 392; z += 10) g.mbox(50, 4, z, 52, 66, z + 2, z % 50 === 0 ? P : D);
  g.mbox(49, 34, 0, 52, 36, 392, H2);
  for (let z = 4; z < 390; z += 10) for (let y = 8; y < 62; y += 9) if (hash3(z, y, 3) < 0.3) g.mbox(51, y, z, 52, y + 1, z + 4, hash3(y, z, 2) < 0.4 ? W : C);
  // 顶部
  g.box(-55, 70, 0, 55, 76, 392, D);
  g.mbox(14, 68, 0, 18, 70, 392, P);
  g.mbox(34, 66, 0, 40, 70, 392, H2);
  g.mbox(24, 67, 0, 26, 68, 368, F);
  for (let z = 8; z < 366; z += 14) g.box(-10, 69, z, 10, 70, z + 3, L);
  // 框架跨间（叉形门框）
  for (const z of PORTALS) {
    g.mbox(42, 2, z, 55, 68, z + 11, H);
    g.mbox(39, 8, z + 2, 42, 58, z + 9, P);
    g.mbox(38, 12, z + 3, 39, 52, z + 8, H2);
    g.mbox(37.5, 16, z + 5, 38.5, 48, z + 6, C);
    g.mbox(36, 2, z - 2, 48, 9, z + 13, H2);
    g.mbox(36, 8, z + 3, 37, 9, z + 8, W);
    g.mbox(37.5, 52, z + 3, 38.5, 55, z + 8, W);
    g.mbox(35.5, 3, z - 2, 36.5, 7, z + 13, W);
    for (let i = 1; i < 12; i += 3) g.mbox(42 - i - 2, 44 + i, z + 4, 42 - i - 1, 46 + i, z + 7, W);
    g.box(-24, 55, z + 4, 24, 56, z + 7, H2);
    for (let x = -22; x < 22; x += 8) g.box(x, 54, z + 5, x + 3, 55, z + 6, W);
    g.box(-55, 60, z, 55, 70, z + 11, H);
    g.box(-44, 56, z + 2, 44, 60, z + 9, P);
    for (let i = 0; i < 12; i++) g.mbox(42 - i - 1, 44 + i, z + 2, 42 - i + 1, 58, z + 9, H);
    // 顶部中央叉齿
    g.box(-10, 66, z - 1, 10, 70, z + 12, 0);
    g.box(-10, 68, z, 10, 70, z + 11, D);
    g.mbox(10, 48, z + 3, 14, 60, z + 8, H);
    g.mbox(10, 46, z + 4, 12, 48, z + 7, M);
    g.mbox(9.5, 50, z + 5, 10.5, 58, z + 6, C);
    g.box(-30, 56, z + 1, 30, 57, z + 2, C);
    g.box(-34, 59, z - 0.5, 34, 60, z, C);
    g.mbox(43, 4, z - 0.5, 44, 64, z, C);
    for (let y = 14; y < 56; y += 10) g.mbox(41, y, z - 1, 46, y + 4, z, D);
  }
  // 装填装置（跨间两侧多层槽列）
  for (let k = 0; k < PORTALS.length; k++) {
    const z0 = PORTALS[k] + 14, z1 = PORTALS[k] + 46;
    if (z1 > 368) continue;
    g.mbox(46, 3, z0, 50, 50, z1, K);
    g.mbox(29, 3, z0, 47, 7, z1, H2);
    for (const y of [17, 27, 37, 47]) {
      g.mbox(31, y, z0, 47, y + 2, z1, P);
      g.mbox(29, y - 1, z0, 31, y + 3, z1, H);
      g.mbox(29, y + 1, z0 + 2, 30, y + 2, z1 - 2, (y === 17 || y === 37) ? W : F);
    }
    for (const zz of [z0, z0 + 15, z1 - 3]) {
      g.mbox(29, 3, zz, 33, 52, zz + 3, H);
      g.mbox(28, 3, zz + 1, 29, 52, zz + 2, M);
    }
    g.mbox(29, 50, z0, 50, 53, z1, H);
    g.mbox(36, 53, z0 + 6, 44, 56, z1 - 6, P);
    // 音叉发射极
    g.mbox(32, 53, z0 + 9, 35, 64, z0 + 12, H);
    g.mbox(32, 53, z1 - 12, 35, 64, z1 - 9, H);
    g.mbox(33, 56, z0 + 12, 34, 57, z1 - 12, Q);
    g.mbox(32, 64, z0 + 9, 35, 65, z0 + 12, C);
    g.mbox(32, 64, z1 - 12, 35, 65, z1 - 9, C);
    // 基座管线
    g.mbox(25, 3, z0 + 4, 29, 8, z1 - 4, D);
    g.mbox(24.5, 5, z0 + 4, 25.5, 6, z1 - 4, Q);
  }
  // 悬置导能构件
  for (let k = 0; k < PORTALS.length; k++) {
    const z0 = PORTALS[k] + 18, z1 = PORTALS[k] + 42;
    if (z1 > 360) continue;
    g.chamfer(-8, 47, z0, 8, 56, z1, 3, H);
    g.chamfer(-5, 46, z0 + 4, 5, 47, z1 - 4, 0, K);
    g.box(-3, 45, z0 + 6, 3, 46, z1 - 6, Q);
    g.mbox(8, 50, z0 + 2, 9, 52, z1 - 2, F);
    g.chamfer(-10, 49, z0 + 8, 10, 54, z0 + 12, 2, M);
    g.chamfer(-10, 49, z1 - 12, 10, 54, z1 - 8, 2, M);
    for (const s of [1, -1]) g.line([s * 9, 53, z0 + 10], [s * 16, 69, z0 + 10], 0.7, D), g.line([s * 9, 53, z1 - 10], [s * 16, 69, z1 - 10], 0.7, D);
  }
  // 尽头发光腔口
  const cy = 32, z = 372;
  for (let y = -4; y < 76; y++) for (let x = -55; x < 55; x++) {
    const r = Math.hypot(x + 0.5, y + 0.5 - cy);
    if (r > 37) g.box(x, y, z + 6, x + 1, y + 1, z + 20, D);
    if (r > 30 && r <= 38) g.box(x, y, z, x + 1, y + 1, z + 10, r < 32 ? P : H);
    if (r > 22 && r <= 27) g.box(x, y, z + 6, x + 1, y + 1, z + 14, r < 23.5 ? M : H2);
    if (r > 14 && r <= 18) g.box(x, y, z + 11, x + 1, y + 1, z + 18, P);
    if (r > 30 && r <= 31) g.set(x, y, z - 1, C);
    if (r > 22 && r <= 23) g.set(x, y, z + 5, F);
    if (r > 14 && r <= 15) g.set(x, y, z + 10, C);
    if (r <= 13) g.set(x, y, z + 19, G);
    if (r > 13 && r <= 22) g.set(x, y, z + 20, MZ);
    if (r > 27 && r <= 30) g.set(x, y, z + 16, MZ);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const s = Math.sin(a), c = Math.cos(a);
    for (let r = 17; r < 38; r++) {
      const px = s * r, py = cy + c * r;
      g.box(px - 2, py - 2, z - 4 + (38 - r) * 0.4, px + 2, py + 2, z - 1 + (38 - r) * 0.4, H);
    }
    g.box(s * 16 - 1, cy + c * 16 - 1, z + 2, s * 16 + 1, cy + c * 16 + 1, z + 6, C);
  }
  g.box(-55, 68, z, 55, 72, z + 6, H);
  return g;
}

// 抽象机械爪（成对开合），以 +x 侧为基准；夹爪朝向 -x
export function buildClaw() {
  const g = new VoxelGrid(-14, -12, -8, 16, 12, 8);
  g.chamfer(4, -5, -5, 14, 5, 5, 2, P);
  g.box(8, -2, -2, 16, 2, 2, M);
  g.box(0, -3, -3, 5, 3, 3, H2);
  g.box(-2, -8, -4, 2, 8, 4, H);
  g.box(-10, 6, -3, -1, 9, 3, H);
  g.box(-10, -9, -3, -1, -6, 3, H);
  g.box(-12, 3, -2, -9, 7, 2, D);
  g.box(-12, -7, -2, -9, -3, 2, D);
  g.box(-10, 5, -1, -3, 6, 1, C);
  g.box(-10, -6, -1, -3, -5, 1, C);
  g.box(2, -1, -5, 3, 1, 5, W);
  return g;
}
// 装填能量块
export function buildBlock(core = MAT.BLOCK) {
  const g = new VoxelGrid(-6, -5, -7, 6, 5, 7);
  g.chamfer(-5, -3, -5, 5, 3, 5, 1, core);
  g.box(-6, -4, -6, -4, 4, -4, P); g.box(4, -4, -6, 6, 4, -4, P);
  g.box(-6, -4, 4, -4, 4, 6, P); g.box(4, -4, 4, 6, 4, 6, P);
  g.box(-5, -1, -6, 5, 1, -5, D); g.box(-5, -1, 5, 5, 1, 6, D);
  return g;
}
