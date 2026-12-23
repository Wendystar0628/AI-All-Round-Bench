// 舱室转场闸板（局部：x 为划行方向，y 为高，z 朝镜头）。分锋母题：三层阶梯叠甲 + 叉形刃口 + 能量间隙
import { VoxelGrid } from '../voxel/grid.js';
import { MAT } from '../voxel/materials.js';

const { HULL: H, HULL2: H2, DARK: D, DEEP: K, METAL: M, CYAN: C, AMBER: W } = MAT;

export const GATE = { hw: 36, hh: 24 };

export function buildGate() {
  const { hw, hh } = GATE;
  const g = new VoxelGrid(-hw - 2, -hh, -4, hw + 2, hh, 5);
  for (let y = -hh; y < hh; y++) {
    const ay = Math.abs(y + 0.5);
    const notch = Math.max(0, Math.round(10 - ay));        // 两端叉形缺口
    const x0 = -hw + notch, x1 = hw - notch;
    g.box(x0, y, -3, x1, y + 1, -1, D);
    // 人字阶梯：每两格一级
    const s = Math.floor(ay / 2) * 2;
    const off = Math.round(s * 0.55);
    if (ay > 2) {
      g.box(-25 + off, y, -1, -10 + off, y + 1, 0, H2);
      g.box(-7 + off, y, -1, 8 + off, y + 1, 1, H2);
      g.box(11 + off, y, -1, 20 + off, y + 1, 2, H);
      g.box(-10 + off, y, -1, -9 + off, y + 1, 0, C);
      g.box(8 + off, y, -1, 9 + off, y + 1, 0, K);
      g.box(-25 + off, y, 0, -24 + off, y + 1, 1, M);
      g.box(-7 + off, y, 1, -6 + off, y + 1, 2, M);
    }
    // 刃口光带
    g.box(x0, y, -1, x0 + 2, y + 1, 1, M);
    g.box(x0 + 2, y, -1, x0 + 3, y + 1, 0, C);
    g.box(x1 - 2, y, -1, x1, y + 1, 1, M);
    g.box(x1 - 3, y, -1, x1 - 2, y + 1, 0, C);
  }
  // 中缝能量间隙与夹持齿
  g.box(-hw + 12, -2, -1, hw - 12, 2, 0, K);
  g.box(-hw + 12, 0, -1, hw - 12, 1, 0, C);
  for (let x = -18; x <= 18; x += 9) {
    g.box(x, -4, 0, x + 3, -1, 2, M);
    g.box(x, 1, 0, x + 3, 4, 2, M);
  }
  // 上下导轨与琥珀灯
  for (const y of [-14, 13]) {
    g.box(-hw + 2, y, 0, hw - 2, y + 1, 3, D);
    for (let x = -hw + 5; x < hw - 5; x += 7) g.box(x, y, 3, x + 2, y + 1, 4, W);
  }
  return g;
}
