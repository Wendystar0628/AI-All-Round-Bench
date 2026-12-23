// 全园布局常量（米）。x 向东、z 向南（朝观看者）、y 向上；中排地面 y=0，前排 y=2，海面 y=-3。
export const SUN = (() => { const v = [0.40, 0.84, 0.36], l = Math.hypot(...v); return v.map(a => a / l); })();
export const SEA = -3;
export const DOMAIN = { x0: -260, x1: 232, z0: -160, z1: 300, y0: -6, y1: 66 };
export const PARK = { x0: -176, x1: 176, z0: -128, z1: 128, y0: -4, y1: 64 };

// 漂流河中心线（闭合，水流方向：后排由东向西，左侧向南，前排向东，右侧向北）
export const RIVER = {
  pts: [[136, -25], [112, -28], [84, -26], [56, -28], [28, -27.5], [0, -27.5], [-26, -27.5], [-50, -26], [-66, -27], [-84, -26], [-108, -29], [-130, -25], [-146, -12], [-152, 8], [-148, 28], [-151, 46], [-138, 61], [-114, 65.5], [-88, 62], [-60, 65], [-30, 65], [0, 65], [30, 65], [60, 62.5], [88, 66], [114, 63], [138, 60], [151, 44], [147, 24], [152, 4], [148, -14]],
  half: 3.25, level: -0.5, bed: -1.5, speed: 1.35,
};
// 造浪池：以 (0, az) 为虚拟圆心的扇形
export const WAVE = { ax: 0, az: -58, r0: 44, rs: 96.5, rb: 113, tan: Math.tan(27.5 * Math.PI / 180), ang: 27.5 * Math.PI / 180, level: -0.25, deep: -2.75, rDeep: 63 };
export const TOWER = { x: 0, z: -98, base: 13, half: 6, low: 22, mid: 28, top: 42, roof: 47, peak: 58 };
export const XTOWER = { x: -104, z: -98, base: 8, half: 4.5, low: 20, top: 26.5, peak: 36 };
export const FTOWER = { x: 104, z: -92, base: 5.5, half: 4.5, low: 13.5, top: 18.5, peak: 27 };
export const FUNNEL = { x0: -118, x1: -136, z: -88, y0: 17, y1: 9.5, r0: 9, r1: 2 };
export const BOWL = { x: -93, z: -61, r: 8.5, rim: 14, hole: 9.5, rh: 1.4 };
export const HALFPIPE = { x0: -139, x1: -110, z0: -66, z1: -56, y: 3.25 };
export const HELIX = { x: -32, z: -69, r: 6.5, pitch: 8 };
export const TUNNEL = { x0: -82, x1: -50 };
export const GATE = { z: 113, half: 24 };
export const FOUNTAIN = { x: 0, z: 94, y: 2 };
export const SURF = { x: 105, z: 32 };
export const CASTLE = { x: -116, z: 95, y: 2 };

// 池子：level 水面；形状用若干圆/圆角矩形平滑合并（k 为融合半径）
export const POOLS = [
  { id: 'activity', level: -0.25, bed: -2, k: 5, c: [[-120, 31, 13], [-106, 34, 13.5], [-91, 31, 13]] },
  { id: 'coaster', level: -0.25, bed: -1.5, k: 3, b: [[74, -14, 105, 3, 6]] },
  { id: 'surf', level: 0.0, bed: -1, k: 0, b: [[88, 38, 122, 49, 2]] },
  { id: 'spExtreme', level: -0.25, bed: -1.75, k: 4, c: [[-142, -44, 6.2], [-131, -44.5, 5.8], [-120, -44, 6]] },
  { id: 'spHole', level: -0.25, bed: -1.75, k: 3, c: [[-91, -44, 5.4], [-86, -44, 5.2]] },
  { id: 'spBowl', level: 1, bed: -1, k: 0, c: [[-93, -61, 7]] },
  { id: 'spHelix', level: -0.25, bed: -1.75, k: 4, c: [[-41, -44, 5.6], [-31, -43.6, 5.2], [-23.5, -44, 5.4]] },
  { id: 'spFall', level: -0.25, bed: -1.25, k: 1.5, c: [[-11, -47.5, 4.2], [-11, -43, 4]], b: [[-12.5, -42, -9.5, -30.6, 0.2]] },
  { id: 'spRace', level: -0.25, bed: -1.75, k: 0, b: [[2, -51, 13.5, -38, 1.5]] },
  { id: 'spLoop', level: -0.25, bed: -1.75, k: 3, c: [[36, -44, 5.6], [43, -44, 5.2]] },
  { id: 'spFamily', level: -0.25, bed: -1.25, k: 5, c: [[80, -44, 5.4], [90, -44.5, 6.2], [101, -44, 5.8]] },
  { id: 'spTwin', level: -0.25, bed: -1.75, k: 3, c: [[118, -44, 5.4], [125, -44, 5.2]] },
  { id: 'spShort', level: -0.25, bed: -1.25, k: 0, b: [[136, -50.5, 155, -40, 3]] },
  { id: 'kids', level: 1.75, bed: 1.25, k: 6, c: [[-116, 95, 15.5], [-99, 91, 8.5], [-134, 92, 9.5]] },
  { id: 'spaA', level: 2.75, bed: 1.75, k: 0, c: [[-119, -13.5, 3.6]] },
  { id: 'spaB', level: 1.75, bed: 0.75, k: 0, c: [[-111.5, -11.5, 4.1]] },
  { id: 'spaC', level: 0.75, bed: -0.25, k: 0, c: [[-103, -8, 4.6]] },
  { id: 'spaD', level: -0.25, bed: -1.25, k: 3, c: [[-112, -1.5, 5.6], [-121, -3, 4.6]] },
  { id: 'pondA', level: 12.75, bed: 12, k: 1.5, c: [[-12, -92.5, 2.8], [-11, -90, 2.6]] },
  { id: 'pondB', level: 8.75, bed: 8, k: 2, c: [[-11, -84.5, 3.2], [-12, -79, 2.4], [-11, -74, 2.6]] },
  { id: 'pondC', level: 4.25, bed: 3.5, k: 2, c: [[-11, -67.5, 3.2], [-11.5, -62, 2.4], [-11, -57.5, 2.8]] },
  { id: 'pondL', level: 1, bed: 0.25, k: 1.5, c: [[-79, -72, 3]] },
];
