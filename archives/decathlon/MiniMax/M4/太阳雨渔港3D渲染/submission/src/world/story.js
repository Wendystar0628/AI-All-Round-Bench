// 故事时间线：所有环境动态都是「内部时刻 t」的纯函数，保证导出逐帧确定
import { clamp, smooth, pulse, lerp, ease, sat } from '../core/util.js';
import { BOATS } from './layout.js';

export const CYCLE = 180;        // 故事循环长度（秒）
export const TOUR_T0 = 0;        // tour 片段起点（故事时刻）
export const TOUR_LEN = 66;      // tour 时长
export const START_T = 40;       // 正常观看时的起始故事时刻
export const WIND = { dx: 0.8, dz: 0.6, speed: 4.5 };

const RAIN_KEYS = [
  [0, 0.45], [19, 0.45], [23, 1.0], [29, 1.0], [34, 0.7], [51, 0.7], [55, 0.92], [59, 0.92], [64, 0.66],
  [106, 0.66], [112, 0.4], [124, 0.4], [130, 0.8], [148, 0.8], [156, 0.55], [172, 0.5], [180, 0.45],
];
function keyLerp(keys, t) {
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) return lerp(v0, v1, smooth(t0, t1, t));
  }
  return keys[keys.length - 1][1];
}

// ---- 出港渔船航线 ----
const D0 = BOATS[3];
const WP = [ // x, z, 船首朝向θ(船首方向=(cosθ,sinθ)), 速度
  [D0.x, D0.z, 0, 0],
  [4.4, -7.1, 0.5, 0.85],
  [3.0, -7.85, 1.6, 0.85],
  [1.2, -8.55, 2.7, 0.95],
  [-3.0, -8.6, 3.14, 1.9],
  [-7.2, -9.6, 3.65, 2.0],
  [-8.7, -12.2, 4.35, 1.9],
  [-7.3, -15.2, 5.2, 1.9],
  [-3.6, -17.7, 6.0, 2.0],
  [0.5, -18.35, 6.28, 1.9],
  [2.3, -18.35, 6.5, 1.4],
  [3.65, -17.6, 6.95, 1.1],
  [4.2, -16.45, 7.85, 1.0],
  [3.65, -15.3, 8.75, 1.1],
  [2.3, -14.55, 9.42, 1.4],
  [-1.5, -14.6, 9.5, 1.9],
  [-5.6, -15.0, 9.8, 1.9],
  [-8.3, -13.6, 10.5, 1.8],
  [-8.8, -11.3, 11.3, 1.8],
  [-6.7, -9.1, 12.0, 1.9],
  [-3.0, -8.4, 12.4, 1.9],
  [0.8, -7.7, 12.5, 1.7],
  [4.6, -7.2, 12.566, 1.0],
  [D0.x, D0.z, 12.566, 0.5],
];
export const TRIP_T0 = 59.0;     // 解缆后开始移动
const WT = [TRIP_T0];
for (let i = 1; i < WP.length; i++) {
  const d = Math.hypot(WP[i][0] - WP[i - 1][0], WP[i][1] - WP[i - 1][1]);
  WT.push(WT[i - 1] + d / ((WP[i][3] + WP[i - 1][3]) / 2));
}
export const TRIP_T1 = WT[WT.length - 1];
const CAST_T0 = 57.8;           // 开始解缆

function hermite(p0, p1, m0, m1, u, dt) {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * dt * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * dt * m1;
}
function wpAt(i, k) { return WP[i][k]; }
function tangent(i, k) {
  if (i <= 0 || i >= WP.length - 1) return 0;
  return (wpAt(i + 1, k) - wpAt(i - 1, k)) / (WT[i + 1] - WT[i - 1]);
}
/** 出港渔船在故事时刻 tau 的位姿 */
export function boatTrip(tau) {
  const n = WP.length;
  if (tau <= WT[0]) return { x: WP[0][0], z: WP[0][1], th: 0, speed: 0, trip: 0 };
  if (tau >= WT[n - 1]) return { x: WP[n - 1][0], z: WP[n - 1][1], th: 0, speed: 0, trip: 0 };
  let i = 0;
  while (i < n - 2 && tau >= WT[i + 1]) i++;
  const dt = WT[i + 1] - WT[i], u = (tau - WT[i]) / dt;
  const x = hermite(WP[i][0], WP[i + 1][0], tangent(i, 0), tangent(i + 1, 0), u, dt);
  const z = hermite(WP[i][1], WP[i + 1][1], tangent(i, 1), tangent(i + 1, 1), u, dt);
  const th = hermite(WP[i][2], WP[i + 1][2], tangent(i, 2), tangent(i + 1, 2), u, dt);
  const vx = (hermite(WP[i][0], WP[i + 1][0], tangent(i, 0), tangent(i + 1, 0), Math.min(1, u + 0.02), dt) - x) / (0.02 * dt);
  const vz = (hermite(WP[i][1], WP[i + 1][1], tangent(i, 1), tangent(i + 1, 1), Math.min(1, u + 0.02), dt) - z) / (0.02 * dt);
  const speed = Math.hypot(vx, vz);
  return { x, z, th, speed, trip: 1, vx, vz };
}
/** 解缆进度：0=系在柱上，1=缆绳已收起 */
export function castOff(tau) {
  const back = smooth(TRIP_T1 + 0.4, TRIP_T1 + 2.0, tau);
  return Math.max(smooth(CAST_T0, TRIP_T0 - 0.2, tau) * (1 - back), 0);
}

/** 航迹浪对某点的到达时间表（预计算） */
const wakeTable = new Map();
export function wakeTimes(key, x, z) {
  let l = wakeTable.get(key);
  if (!l) {
    l = [];
    let best = 1e9, bt = 0, bd = 0, prevD = 1e9, rising = false;
    for (let t = TRIP_T0; t <= TRIP_T1; t += 0.1) {
      const p = boatTrip(t);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best) { best = d; bt = t; bd = p.speed; }
      const nowRising = d > prevD;
      if (rising && !nowRising) l.push({ t: bt, d: best, v: bd });
      rising = nowRising; prevD = d;
    }
    wakeTable.set(key, l);
  }
  return l;
}
/** 航迹浪包络（0..1） */
export function wakeEnv(key, x, z, tau) {
  let e = 0;
  for (const w of wakeTimes(key, x, z)) {
    const amp = sat(1 - w.d / 11) * sat(w.v / 1.6);
    const dt = tau - (w.t + w.d / 2.4);
    e = Math.max(e, amp * pulse(dt, 0, 1.0, 1.8, 6.5));
  }
  return e;
}

export function storyAt(t) {
  const cycle = Math.floor(t / CYCLE);
  const tau = t - cycle * CYCLE;
  const rain = keyLerp(RAIN_KEYS, tau);
  const rainbow = Math.max(pulse(tau, 2.5, 5.0, 7.6, 10.6), pulse(tau, 113, 115.5, 119.5, 122.5));
  let gustT = -100, gustAmp = 0;
  if (tau >= 25.5 && tau < 52) { gustT = tau - 25.5; gustAmp = 1; }
  else if (tau >= 96 && tau < 122) { gustT = tau - 96; gustAmp = 0.6; }
  const dim = pulse(tau, 52.5, 54.6, 57.6, 60.2);
  const lamp = pulse(tau, 54.7, 55.1, 57.5, 57.95);
  let bandPos = -100, bandAmt = 0;
  if (tau >= 76 && tau < 94) { bandPos = lerp(-36, 36, (tau - 76) / 18); bandAmt = pulse(tau, 76, 78, 92, 94); }
  else if (tau >= 138 && tau < 156) { bandPos = lerp(-36, 36, (tau - 138) / 18); bandAmt = pulse(tau, 138, 140, 154, 156); }
  return { t, cycle, tau, rain, rainbow, gustT, gustAmp, dim, lamp, bandPos, bandAmt };
}

/** 相机靠近历史（用于「被观看时」的反应；导出时逐帧顺序推入，结果确定） */
export class CamHistory {
  constructor() { this.s = []; }
  reset() { this.s.length = 0; }
  push(t, x, y, z) {
    this.s.push([t, x, y, z]);
    if (this.s.length > 240) this.s.splice(0, this.s.length - 240);
  }
  /** 最近 window 秒内，相机首次进入 pos 周围 d0 的时刻；未进入返回 -1 */
  firstNear(t, px, py, pz, d0, window = 9) {
    for (let i = 0; i < this.s.length; i++) {
      const s = this.s[i];
      if (s[0] < t - window) continue;
      if (s[0] > t) break;
      const dx = s[1] - px, dy = s[2] - py, dz = s[3] - pz;
      if (dx * dx + dy * dy + dz * dz < d0 * d0) return s[0];
    }
    return -1;
  }
  /** 最近 window 秒内相机与 pos 的最小距离 */
  minDist(t, px, py, pz, window = 6) {
    let m = 1e9;
    for (let i = 0; i < this.s.length; i++) {
      const s = this.s[i];
      if (s[0] < t - window || s[0] > t) continue;
      const d = Math.hypot(s[1] - px, s[2] - py, s[3] - pz);
      if (d < m) m = d;
    }
    return m;
  }
}
