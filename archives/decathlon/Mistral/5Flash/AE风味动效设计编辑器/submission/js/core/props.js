// 关键帧求值：时间插值（线性/贝塞尔/定格）+ 空间插值（运动路径，弧长参数化）
import { clamp, lerp, cubicAt, hexToRgba } from './util.js';
import { morphPaths } from '../geom/path.js';

// 在归一化段空间中求三次贝塞尔：P0=(0,0) P1=tOut P2=(1-tIn.x,1-tIn.y) P3=(1,1)
// 给定时间比例 u，求值比例 f（先解 x(s)=u 再取 y(s)）
export function temporalFraction(k0, k1, u) {
  if (k0.outI === 'hold' || k1.inI === 'hold') return 0; // 定格：保持前值
  const linear0 = k0.outI === 'linear', linear1 = k1.inI === 'linear';
  if (linear0 && linear1) return u;
  const x1 = k0.tOut?.x ?? 1 / 3, y1 = k0.tOut?.y ?? 1 / 3;
  const x2 = 1 - (k1.tIn?.x ?? 1 / 3), y2 = 1 - (k1.tIn?.y ?? 1 / 3);
  if (linear0) { // 左侧线性：P1 在对角线上
    return solveBezierY(u, u / 3, u / 3, x2, y2);
  }
  if (linear1) {
    return solveBezierY(u, x1, y1, 1 - (1 - u) / 3, 1 - (1 - u) / 3);
  }
  return solveBezierY(u, x1, y1, x2, y2);
}

function bezierX(s, x1, x2) { return cubicAt(0, x1, x2, 1, s); }
function bezierY(s, y1, y2) { return cubicAt(0, y1, y2, 1, s); }

function solveBezierY(u, x1, y1, x2, y2) {
  // 牛顿迭代 + 二分回退，求 x(s)=u
  let s = u;
  for (let i = 0; i < 8; i++) {
    const x = bezierX(s, x1, x2) - u;
    if (Math.abs(x) < 1e-6) break;
    const d = 3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2);
    if (Math.abs(d) < 1e-6) break;
    s -= x / d;
    s = clamp(s, 0, 1);
  }
  // 二分精修
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bezierX(mid, x1, x2) < u) lo = mid; else hi = mid;
  }
  s = (lo + hi) / 2;
  return clamp(bezierY(s, y1, y2), 0, 1);
}

// 空间切线：返回 [sOutOffset, sInOffset]（值空间向量）
export function spatialTangents(keys, i) {
  const k = keys[i];
  const n = keys.length;
  const val = k.value;
  const dim = Array.isArray(val) ? val.length : 1;
  const zero = Array.isArray(val) ? val.map(() => 0) : 0;
  if (k.spatial === 'corner') return [Array.isArray(val) ? [...zero] : 0, Array.isArray(val) ? [...zero] : 0];
  const prev = keys[i - 1], next = keys[i + 1];
  let autoOut, autoIn;
  if (Array.isArray(val)) {
    const t = val.map((_, d) => {
      const a = prev ? prev.value[d] : val[d];
      const b = next ? next.value[d] : val[d];
      return (b - a) / 6;
    });
    autoOut = t; autoIn = t.map(v => -v);
    if (!prev) { autoOut = val.map((v, d) => (next.value[d] - v) / 3); autoIn = autoOut.map(v => -v); }
    if (!next) { autoIn = val.map((v, d) => (v - prev.value[d]) / 3); autoOut = autoIn.map(v => -v); }
  } else {
    const a = prev ? prev.value : val, b = next ? next.value : val;
    autoOut = (b - a) / 6; autoIn = -autoOut;
    if (!prev) { autoOut = (next.value - val) / 3; autoIn = -autoOut; }
    if (!next) { autoIn = (val - prev.value) / 3; autoOut = -autoIn; }
  }
  const sOut = k.sOut != null ? k.sOut : autoOut;
  const sIn = k.sIn != null ? k.sIn : autoIn;
  return [sOut, sIn];
}

// 空间曲线上的点（弧长参数化）：f∈[0,1] 为时间缓动后的进度
export function spatialPoint(k0, k1, keys, i, f) {
  const v0 = k0.value, v1 = k1.value;
  if (!Array.isArray(v0)) return lerp(v0, v1, f);
  const [sOut] = spatialTangents(keys, i);
  const [, sIn] = spatialTangents(keys, i + 1);
  const dim = v0.length;
  const P0 = v0, P3 = v1;
  const P1 = v0.map((v, d) => v + (sOut[d] ?? 0));
  const P2 = v1.map((v, d) => v + (sIn[d] ?? 0));
  // 判断是否为直线（切线接近零）
  let curved = false;
  for (let d = 0; d < dim; d++) {
    if (Math.abs(P1[d] - P0[d]) > 1e-6 || Math.abs(P2[d] - P3[d]) > 1e-6) {
      // 切线与弦方向不共线才算曲线
      const chord = [P3[0] - P0[0], P3[1] - P0[1]];
      const t1 = [P1[0] - P0[0], P1[1] - P0[1]];
      const cross = chord[0] * t1[1] - chord[1] * t1[0];
      if (Math.abs(cross) > 1e-4 * (Math.hypot(...chord) + 1)) { curved = true; break; }
    }
  }
  if (!curved) return v0.map((v, d) => lerp(v, v1[d], f));
  // 弧长 LUT
  const N = 32;
  const pts = [], cum = [0];
  for (let s = 0; s <= N; s++) {
    const t = s / N;
    const p = [0, 1].map(d => cubicAt(P0[d], P1[d], P2[d], P3[d], t));
    if (dim > 2) p.push(cubicAt(P0[2], P1[2], P2[2], P3[2], t));
    pts.push(p);
    if (s > 0) {
      const q = pts[s - 1];
      cum.push(cum[s - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] ?? 0) - (q[2] ?? 0)));
    }
  }
  const total = cum[N] || 1e-9;
  const target = f * total;
  let s = 1;
  while (s < N && cum[s] < target) s++;
  const seg = cum[s] - cum[s - 1] || 1e-9;
  const local = (target - cum[s - 1]) / seg;
  const a = pts[s - 1], b = pts[s];
  return a.map((v, d) => lerp(v, b[d], local));
}

// 求属性在某时刻的关键帧值（不含表达式）
export function evalKeys(prop, time) {
  const keys = prop.keys;
  if (!prop.animated || !keys || keys.length === 0) return prop.value;
  const ks = keys; // 假定已按时间排序（store 中维护）
  if (time <= ks[0].time) return cloneVal(ks[0].value);
  if (time >= ks[ks.length - 1].time) return cloneVal(ks[ks.length - 1].value);
  let i = 0;
  while (i < ks.length - 1 && ks[i + 1].time <= time) i++;
  const k0 = ks[i], k1 = ks[i + 1];
  const span = k1.time - k0.time || 1e-9;
  const u = clamp((time - k0.time) / span, 0, 1);
  const f = temporalFraction(k0, k1, u);
  if (k0.outI === 'hold' || k1.inI === 'hold') return cloneVal(k0.value);
  const v0 = k0.value, v1 = k1.value;
  if (prop.type === 'path') return morphPaths(v0, v1, f);
  if (prop.type === 'color') {
    const c0 = Array.isArray(v0) ? v0 : hexToRgba(v0);
    const c1 = Array.isArray(v1) ? v1 : hexToRgba(v1);
    return c0.map((v, d) => lerp(v, c1[d] ?? v, f));
  }
  if (prop.type === 'string' || prop.type === 'bool' || prop.type === 'enum') return u < 1 ? cloneVal(v0) : cloneVal(v1);
  if (Array.isArray(v0)) {
    if (prop.spatial === true && (prop.type === 'vector2' || prop.type === 'vector3')) {
      return spatialPoint(k0, k1, ks, i, f);
    }
    return v0.map((v, d) => lerp(v, v1[d] ?? v, f));
  }
  return lerp(v0, v1, f);
}

export function cloneVal(v) {
  if (Array.isArray(v)) return v.slice();
  if (v && typeof v === 'object') return JSON.parse(JSON.stringify(v));
  return v;
}

// 排序关键帧
export function sortKeys(prop) {
  prop.keys.sort((a, b) => a.time - b.time);
}

// 在当前时刻创建或更新关键帧，返回关键帧
export function setKeyAt(prop, time, value) {
  sortKeys(prop);
  let k = prop.keys.find(k => Math.abs(k.time - time) < 1e-4);
  if (k) { k.value = cloneVal(value); return k; }
  k = createKeyLocal(time, value);
  prop.keys.push(k);
  sortKeys(prop);
  prop.animated = true;
  return k;
}

import { createKey } from './model.js';
function createKeyLocal(time, value) {
  return createKey(time, value, { outI: 'bezier', inI: 'bezier', tOut: { x: 0.33, y: 0.33 }, tIn: { x: 0.33, y: 0.33 } });
}
