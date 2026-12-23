// 全局布局：方位、高程、地形函数、桥与环路中心线。几何、镜头与光照都以这里为准。
import { DEG, PI, TAU, sat, lerp, smooth, angDiff, clamp, len, sub, pathSampler } from './util.js';
import { RY, T, mulM, xf } from './builder.js';

/** 城的正面相对默认镜头（世界 +z）的偏转：让主殿以斜侧面示人 */
export const CITY_ROT = -20 * DEG;
export const MAIN = RY(CITY_ROT);
export const cityToWorld = p => xf(MAIN, p);
export const worldToCity = p => { const c = Math.cos(-CITY_ROT), s = Math.sin(-CITY_ROT); return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]; };
/** 太阳方向（指向太阳，世界坐标）：左前上方，午后偏晚 */
export const SUN_AZ = -58 * DEG, SUN_EL = 30 * DEG;
export const SUN = [Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL)];
export const CLOUD_Y = -246;

// ------------------------------------------------------------ 主岛（局部坐标，正面 +z，角度从 +z 向 +x）
export const Y = { wall: 0, walk: 13, outer: 6, market: 7.4, inner: 25, terrace: 50 };
export const RIM_Y = -1;
/** 城墙外脚半径 */
export const Rw = t => 190 + 5 * Math.sin(2 * t + 0.7) + 3.2 * Math.sin(3 * t + 2.1) + 1.8 * Math.sin(5 * t + 0.4);
export const R_RET = 140;                       // 内圈挡土墙半径
export const TERR = { cx: 0, cz: -3, rx: 84, rz: 91 }; // 主殿台椭圆
export const DOME_Z = -26;                      // 主穹顶中心（局部 z）
export const terrR = t => { const s = Math.sin(t) / TERR.rx, c = Math.cos(t) / TERR.rz; return 1 / Math.sqrt(s * s + c * c); };
export const terrP = (t, k = 0) => { const r = terrR(t) + k; return [TERR.cx + Math.sin(t) * r, TERR.cz + Math.cos(t) * r]; };
export const STAIR = { w: 24, half: 17.6, prof: [[164.4, 6.6], [133.8, 25], [127.8, 25], [106.2, 38], [100.2, 38], [80.1, 50]] }; // 大台阶剖面 [z, y]
/** 下城环街中心线半径（水渠在街心） */
export const R_IN = 144.5, rS = t => 66.8 + Rw(t) / 2;
/** 街心水渠：角度范围、水源（挡土墙下的水潭）与出水支渠 */
export const CANALS = [
  { a0: 58 * DEG, a1: 163 * DEG, src: 157 * DEG, exits: [58 * DEG, 163 * DEG] },
  { a0: -150 * DEG, a1: -67 * DEG, src: -150 * DEG, exits: [-136 * DEG, -67 * DEG] }
];
export const inCanal = t => CANALS.some(c => t > c.a0 - .001 && t < c.a1 + .001);
export const CIST = { x: 0, z: -110, r: 14, y: 51.2 }; // 主殿后蓄水池
export const MARKET = { a0: 21 * DEG, a1: 47 * DEG, r0: 148, r1: 181 };
export const ACADEMY = { x: -70, z: 86, ry: -39 * DEG };
export const BELL = { x: -30, z: 115.7 };
export const ROTUNDA = { x: 68, z: 84 };
/** 桥与主岛相接处的局部角度 */
export const LINKS = { harbor: -40 * DEG, monastery: -101 * DEG, wheel: -173 * DEG, clock: 140 * DEG, ruins: 81 * DEG };
/** 岛缘出水口（局部角度、宽度、水面高度） */
export const FALLS = [
  { a: 58 * DEG, w: 9, y: 4.6, big: 1 }, { a: -67 * DEG, w: 8, y: 4.6, big: 1 },
  { a: 9.6 * DEG, w: 4.2, y: 1.6, big: 0.55 }, { a: -9.6 * DEG, w: 4.2, y: 1.6, big: 0.55 },
  { a: 163 * DEG, w: 6.5, y: 4.6, big: 0.8 }, { a: -136 * DEG, w: 6, y: 4.6, big: 0.75 }
];
/** 城内地面高度（局部坐标） */
export function cityGround(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(x, z), rw = Rw(a);
  if (r > rw - 5) return Y.outer;
  if (r > R_RET) {
    const t = sat((rw - 6 - r) / (rw - 6 - R_RET - 2)); let y = Y.outer + 6 * Math.pow(t, 1.05) + 1.5 * smooth(0.6, 2.6, Math.abs(a)) * t;
    const da = Math.abs(angDiff(a, (MARKET.a0 + MARKET.a1) / 2)) / ((MARKET.a1 - MARKET.a0) / 2);
    const m = (1 - smooth(1.0, 1.12, da)) * smooth(MARKET.r0 - 3, MARKET.r0, r) * (1 - smooth(MARKET.r1 - 1, MARKET.r1 + 3, r));
    y = lerp(y, Y.market, m);
    const g = (1 - smooth(13 * DEG, 17 * DEG, Math.abs(a))) * smooth(149, 162, r); return lerp(y, Y.outer + 0.6, g);
  }
  const e = Math.hypot((x - TERR.cx) / TERR.rx, (z - TERR.cz) / TERR.rz);
  return e > 1 ? Y.inner : Y.terrace;
}

// ------------------------------------------------------------ 卫星岛
/** az：世界方位角（度）；r：离主岛中心；y：地面高；R：岛面半径；D：岩体深 */
export const SAT = {
  harbor: { az: -60, r: 408, y: 6, R: 52, D: 88, seed: 11 },
  monastery: { az: -121, r: 402, y: 0, R: 56, D: 92, seed: 23 },
  wheel: { az: 167, r: 402, y: 60, R: 46, D: 90, seed: 37 },
  clock: { az: 120, r: 398, y: 6, R: 40, D: 84, seed: 41 },
  ruins: { az: 61, r: 404, y: -22, R: 52, D: 88, seed: 59 },
  light: { az: 28.5, r: 522, y: -60, R: 35, D: 78, seed: 67 }
};
for (const k in SAT) {
  const s = SAT[k], a = s.az * DEG; s.a = a; s.c = [Math.sin(a) * s.r, s.y, Math.cos(a) * s.r];
  /** 局部坐标：+z 背离主岛，+x 为方位角增大的切向 */
  s.m = mulM(T(...s.c), RY(a)); s.toWorld = p => xf(s.m, p);
}
/** 岛面轮廓半径（局部角度从 +z 向 +x） */
export const satR = (s, t) => s.R * (1 + 0.07 * Math.sin(2 * t + s.seed) + 0.055 * Math.sin(3 * t + s.seed * 1.7) + 0.03 * Math.sin(5 * t + s.seed * 0.6));

/** 环路在每座岛上的穿行线：局部折线，从 +x 侧门亭进，-x 侧门亭出（按环路行进方向，方位角递减） */
export const ROAD = {
  harbor: [[47, -14], [26, -13], [0, -12], [-26, -12], [-47, -12]],
  monastery: [[50, -20], [28, -23], [0, -25], [-26, -24], [-49, -18]],
  wheel: [[41, 14], [22, 18], [0, 20], [-22, 18], [-41, 13]],
  clock: [[35, 12], [18, 16], [0, 17], [-18, 15], [-35, 11]],
  ruins: [[47, -17], [27, -22], [0, -24], [-26, -22], [-47, -14]],
  light: [[31, -8], [16, -12], [0, -13], [-16, -12], [-31, -9]]
};
export const ORDER = ['harbor', 'monastery', 'wheel', 'clock', 'ruins', 'light'];
export const ROAD_W = 6.4;

/** 岛间环路段：出门亭 → 入门亭的三维中心线（桥面高度） */
function hermite(p0, t0, p1, t1, n, yfn) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, d = t3 - t2;
    out.push([a * p0[0] + b * t0[0] + c * p1[0] + d * t1[0], yfn(t), a * p0[2] + b * t0[2] + c * p1[2] + d * t1[2]]);
  }
  return out;
}
const YP = { // 高度过渡曲线（t 为归一化里程）
  'light>harbor': t => lerp(SAT.light.y, SAT.harbor.y, smooth(0.36, 0.95, t)) - 3.5 * Math.sin(PI * sat(t / 0.36)) * (t < 0.36 ? 1 : 0),
};
export const RING = ORDER.map((k, i) => {
  const n = ORDER[(i + 1) % 6], A = SAT[k], B = SAT[n], ra = ROAD[k], rb = ROAD[n];
  const l0 = ra[ra.length - 1], l1 = ra[ra.length - 2], m0 = rb[0], m1 = rb[1];
  const p0 = A.toWorld([l0[0], 0, l0[1]]), q0 = A.toWorld([l1[0], 0, l1[1]]), p1 = B.toWorld([m0[0], 0, m0[1]]), q1 = B.toWorld([m1[0], 0, m1[1]]);
  const D = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), key = k + '>' + n;
  const dir = (a, b, s) => { const x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z); return [x / l * s, 0, z / l * s]; };
  let pts;
  if (key === 'light>harbor') { // 前方长弧：向外鼓出，从主岛岛尖下方掠过，托住整个画面
    const mid = [-60, 0, 556], tm = [-285, 0, 6];
    const a = hermite(p0, dir(q0, p0, 300), mid, [tm[0] * 1.05, 0, tm[2]], 60, () => 0), b = hermite(mid, [tm[0] * 1.1, 0, tm[2]], p1, dir(p1, q1, 330), 60, () => 0);
    pts = [...a, ...b.slice(1)]; const s = pathSampler(pts); pts = Array.from({ length: 161 }, (_, i) => { const p = s.at(s.len * i / 160).p; return [p[0], YP[key](i / 160), p[2]]; });
  } else {
    const y = t => lerp(A.y, B.y, smooth(0.03, 0.97, t) * 0.55 + clamp((t - 0.05) / 0.9, 0, 1) * 0.45);
    pts = hermite(p0, dir(q0, p0, D * 0.95), p1, dir(p1, q1, D * 0.95), 110, y);
    const s = pathSampler(pts); pts = Array.from({ length: 121 }, (_, j) => { const p = s.at(s.len * j / 120).p; return [p[0], y(j / 120), p[2]]; });
  }
  return { from: k, to: n, pts };
});

/** 通向主岛的五条连接：主岛端与卫星岛端（世界坐标，桥面高度） */
export const BRIDGE = (() => {
  const o = {}, end = (k, y, ext = 0) => { const a = LINKS[k], r = Rw(a) + ext; return cityToWorld([Math.sin(a) * r, y, Math.cos(a) * r]); };
  const satEnd = (k, x = 0, d = 0) => { const s = SAT[k], t = PI; return s.toWorld([x, 0, -(satR(s, t) - 2.5 + d)]); };
  o.harbor = { a: end('harbor', Y.outer + 0.4), b: satEnd('harbor'), w: 8 };
  o.monastery = { a: end('monastery', Y.outer + 0.4), b: satEnd('monastery'), w: 4.6 };
  o.clock = { a: end('clock', Y.outer + 0.4), b: satEnd('clock'), w: 4.4 };
  o.ruins = { a: end('ruins', Y.outer + 0.4), b: satEnd('ruins'), w: 6 };
  const c = cityToWorld([CIST.x + 1, 57, CIST.z - CIST.r + 1.5]);
  o.wheel = { a: c, b: SAT.wheel.toWorld([0, 5.6, -17]), w: 3.4 };
  return o;
})();

/** 碎石小岛与远处浮岛 */
export const ISLETS = [
  { p: [-222, -104, 440], R: 13, D: 24, kind: 'tree', seed: 5 },
  { p: [-215, 46, -470], R: 12, D: 24, kind: 'pavilion', seed: 9 },
  { p: [545, 14, -20], R: 15, D: 28, kind: 'pavilion', seed: 14 },
  { p: [-560, -30, -40], R: 13, D: 25, kind: 'tree', seed: 21 }
];
export const FAR = [
  { p: [-1500, 40, -2900], s: 1.15, seed: 101, ry: 0.4 }, { p: [1250, 150, -3900], s: 1.5, seed: 102, ry: 2.1 }, { p: [2350, -20, -3000], s: 0.9, seed: 103, ry: 4.4 }
];
