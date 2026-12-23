// 出港渔船的固定航线：解缆 → 绕过防波堤兜一圈 → 回原泊位
import * as THREE from 'three';
import { clamp, smooth, lerp } from '../core/util.js';

export const BERTH_D = { x: 9.7, z: 2.35, heading: 0 };
export const VOYAGE_DUR = 50;

const PTS = [
  [9.7, 2.35], [10.4, 2.0], [11.8, 1.0], [13.6, -0.6], [14.9, -3.4], [14.5, -6.8], [12.4, -9.8], [9.2, -12.0],
  [5.6, -12.9], [2.0, -12.9], [0.1, -13.4], [-0.2, -14.3], [1.1, -14.9], [4.0, -14.9], [8.2, -14.4], [12.2, -13.0],
  [15.0, -10.2], [15.8, -6.2], [14.6, -2.4], [12.0, -0.3], [8.8, 0.1], [6.9, 0.7], [6.8, 1.7], [7.8, 2.3], [9.7, 2.35],
].map(([x, z]) => new THREE.Vector3(x, 0, z));

const curve = new THREE.CatmullRomCurve3(PTS, false, 'centripetal', 0.5);
curve.arcLengthDivisions = 600;
export const VOYAGE_LEN = curve.getLength();

// 速度曲线：起步慢、巡航、进港减速
function speedShape(u) {
  const acc = smooth(0.02, 0.16, u);
  const dec = 1 - smooth(0.70, 0.98, u);
  return 0.07 + 0.93 * Math.min(acc, 0.22 + 0.78 * dec);
}
const N = 500;
const DIST = [0];
for (let i = 1; i <= N; i++) DIST.push(DIST[i - 1] + speedShape((i - 0.5) / N));
for (let i = 0; i <= N; i++) DIST[i] /= DIST[N];

export function voyageDistance(tau) {
  const u = clamp(tau / VOYAGE_DUR, 0, 1) * N;
  const i = Math.min(Math.floor(u), N - 1);
  return lerp(DIST[i], DIST[i + 1], u - i);
}

const _p = new THREE.Vector3();
const _t = new THREE.Vector3();

export function voyagePose(tau, out = {}) {
  const s = voyageDistance(tau);
  curve.getPointAt(s, _p);
  curve.getTangentAt(clamp(s, 0.001, 0.999), _t);
  let heading = Math.atan2(-_t.z, _t.x);
  // 离泊与靠泊时船身保持与岸线平行
  const k = smooth(0.0, 0.07, s) * (1 - smooth(0.965, 1.0, s));
  heading = Math.atan2(Math.sin(heading) * k, Math.cos(heading) * k + (1 - k));
  const d0 = voyageDistance(tau - 0.25), d1 = voyageDistance(tau + 0.25);
  out.x = _p.x;
  out.z = _p.z;
  out.heading = heading;
  out.speed = ((d1 - d0) / 0.5) * VOYAGE_LEN;
  // 转弯率（用于横倾）
  const s2 = clamp(s + 0.012, 0.001, 0.999);
  curve.getTangentAt(s2, _p);
  const h2 = Math.atan2(-_p.z, _p.x);
  const h1 = Math.atan2(-_t.z, _t.x);
  out.turn = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) * k;
  curve.getPointAt(s, _p);
  return out;
}

// 航迹浪到达某点的时间与强度（相对起航时刻）
export function wakeArrivals(x, z) {
  const speed = 2.3;
  const halves = [[0.02, 0.45], [0.45, 0.93]];
  const res = [];
  for (const [a, b] of halves) {
    let best = null;
    for (let i = 0; i <= 60; i++) {
      const tau = VOYAGE_DUR * lerp(a, b, i / 60);
      const s = voyageDistance(tau);
      curve.getPointAt(s, _p);
      const d = Math.hypot(_p.x - x, _p.z - z);
      const arr = tau + d / speed;
      if (!best || arr < best.arr) best = { arr, amp: Math.exp(-d / 9), d };
    }
    res.push(best);
  }
  return res;
}

export function wakeSignal(arrivals, voyages, t) {
  let v = 0;
  for (const t0 of voyages) {
    for (const a of arrivals) {
      const u = t - t0 - a.arr;
      if (u <= 0 || u > 14) continue;
      v += a.amp * smooth(0, 0.7, u) * Math.exp(-Math.max(0, u - 0.7) / 3.2) * Math.sin(u * 3.1);
    }
  }
  return v;
}
