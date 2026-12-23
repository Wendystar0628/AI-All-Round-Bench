// 场景尺寸与布局常量（单位：米）
export const HALF = 18;           // 正方形底座半边长
export const QUAY_Y = 1.35;       // 码头面高度
export const WATER_Y = 0;
export const SEABED_Y = -3.4;
export const BASE_Y = -4.4;       // 剖面底
export const PLINTH_H = 1.15;

// 水域判定（与着色器 inWater 一致）
export function inWater(x, z) {
  return (x > -5.0 && z < 4.0) || x > 11.0;
}

// 太阳方向（指向太阳）
export const SUN = (() => {
  const v = [0.74, 0.60, 0.24];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

// 风从海上来（东北 → 西南）
export const WIND = (() => {
  const v = [-0.78, 0.62];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l];
})();

export const BUILDINGS = {
  warehouse: { x0: -16.6, x1: -10.2, z0: -7.2, z1: 1.4, h: 4.1, peak: 5.6 },
  waiting: { x0: -15.8, x1: -10.0, z0: 7.0, z1: 13.4, h: 3.1 },
};

export const SLIPWAY = { x0: 6.6, x1: 11.0, z0: 10.2, z1: 14.4, xEnd: 13.4, yEnd: -0.55 };

export const STEPS = { x0: 3.3, x1: 5.1, px1: 6.5, z: 4.0, out: 1.35 };

// 系船柱（位置、朝水一侧的方向）
export const BOLLARDS = [
  [-3.6, 4.65, 0, -1], [0.4, 4.65, 0, -1], [2.75, 4.65, 0, -1], [7.3, 4.65, 0, -1], [10.3, 4.65, 0, -1],
  [-5.65, 2.6, 1, 0], [-5.65, -0.9, 1, 0], [-5.65, -4.6, 1, 0], [-5.65, -8.9, 1, 0],
  [10.35, 7.0, 1, 0], [10.35, 16.0, 1, 0],
];

export const LAMPS = [
  { x: -6.35, z: 3.55, h: 3.7, ry: -0.6 },
  { x: -6.3, z: -8.1, h: 3.5, ry: 0.1 },
  { x: 8.6, z: 5.5, h: 3.7, ry: -1.5 },
  { x: -4.6, z: 16.4, h: 3.6, ry: 2.3 },
  { x: 6.05, z: 4.85, h: 3.6, ry: -1.9 }, // 台阶平台旁：灯杆倒影落进前景水洼
];
