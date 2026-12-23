// 关键帧插值：时间缓动（速度/影响）与空间路径分开
import { clamp, lerp } from './math.js';
import { morphShapes } from '../geom/path.js';

export const KEY_EPS = 1e-4;
let kidSeq = 1;
export const newKeyId = () => 'k' + Date.now().toString(36) + (kidSeq++).toString(36);

export const isProp = (o) => !!o && typeof o === 'object' && typeof o.k === 'string' && 'value' in o;
export const P = (k, value, extra) => ({ k, value, ...(extra || {}) });
export const hasKeys = (p) => !!(p && p.keys && p.keys.length);
export const isAnimated = (p) => hasKeys(p) || !!(p && p.expr && p.exprOn !== false);

export function cloneVal(v) {
  if (Array.isArray(v)) return v.map(cloneVal);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = cloneVal(v[k]); return o; }
  return v;
}

export function findKey(prop, t, eps = KEY_EPS) {
  if (!prop.keys) return null;
  return prop.keys.find((k) => Math.abs(k.t - t) < eps) || null;
}
export function sortKeys(prop) { if (prop.keys) prop.keys.sort((a, b) => a.t - b.t); }

export function makeKey(t, v, extra) {
  return { id: newKeyId(), t, v: cloneVal(v), in: 'linear', out: 'linear', ei: { s: 0, f: 0.333 }, eo: { s: 0, f: 0.333 }, ...(extra || {}) };
}
export function setKey(prop, t, v, extra) {
  if (!prop.keys) prop.keys = [];
  let k = findKey(prop, t);
  if (k) { k.v = cloneVal(v); if (extra) Object.assign(k, extra); return k; }
  k = makeKey(t, v, extra);
  const stepped = prop.k === 'str' || prop.k === 'bool' || prop.k === 'enum';
  if (stepped) { k.in = 'hold'; k.out = 'hold'; }
  if (prop.spatial) { k.sm = 'auto'; k.si = [0, 0, 0]; k.so = [0, 0, 0]; }
  prop.keys.push(k);
  sortKeys(prop);
  // 在已有贝塞尔段中插入时继承缓动类型
  const i = prop.keys.indexOf(k);
  const prev = prop.keys[i - 1], next = prop.keys[i + 1];
  if (!extra && prev && next && !stepped) {
    if (prev.out === 'hold') { k.in = 'hold'; k.out = 'hold'; }
  }
  return k;
}
export function removeKeyById(prop, id) {
  if (!prop.keys) return;
  const idx = prop.keys.findIndex((k) => k.id === id);
  if (idx < 0) return;
  const [k] = prop.keys.splice(idx, 1);
  if (!prop.keys.length) { prop.value = cloneVal(k.v); delete prop.keys; }
}

// ---------- 空间贝塞尔 ----------
function spatialTangents(keys, i) {
  const k = keys[i];
  const zero = [0, 0, 0];
  if (k.sm === 'linear') return [zero, zero];
  if (k.sm === 'corner' || k.sm === 'smooth') return [k.si || zero, k.so || zero];
  // auto：由相邻关键帧推算
  const p = k.v, a = keys[i - 1] ? keys[i - 1].v : null, b = keys[i + 1] ? keys[i + 1].v : null;
  const same = (q) => q && Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs((q[2] || 0) - (p[2] || 0)) < 1e-6;
  if (same(a) || same(b)) return [zero, zero];
  const from = a || p, to = b || p;
  const t = [0, 1, 2].map((d) => ((to[d] || 0) - (from[d] || 0)) / 6);
  return [[-t[0], -t[1], -t[2]], t];
}
export const spatialTangentsOf = spatialTangents;

const bez = (p0, p1, p2, p3, u) => {
  const m = 1 - u;
  return m * m * m * p0 + 3 * m * m * u * p1 + 3 * m * u * u * p2 + u * u * u * p3;
};

export function spatialSegment(keys, i) {
  const a = keys[i], b = keys[i + 1];
  const [, so] = spatialTangents(keys, i);
  const [si] = spatialTangents(keys, i + 1);
  const P0 = [a.v[0], a.v[1], a.v[2] || 0], P3 = [b.v[0], b.v[1], b.v[2] || 0];
  const P1 = [P0[0] + so[0], P0[1] + so[1], P0[2] + (so[2] || 0)];
  const P2 = [P3[0] + si[0], P3[1] + si[1], P3[2] + (si[2] || 0)];
  const N = 96;
  const table = new Float64Array(N + 1);
  let prev = P0, acc = 0;
  for (let j = 1; j <= N; j++) {
    const u = j / N;
    const q = [bez(P0[0], P1[0], P2[0], P3[0], u), bez(P0[1], P1[1], P2[1], P3[1], u), bez(P0[2], P1[2], P2[2], P3[2], u)];
    acc += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    table[j] = acc;
    prev = q;
  }
  const pointAtU = (u) => [bez(P0[0], P1[0], P2[0], P3[0], u), bez(P0[1], P1[1], P2[1], P3[1], u), bez(P0[2], P1[2], P2[2], P3[2], u)];
  const pointAtLength = (s) => {
    if (acc <= 1e-9) return P0.slice();
    s = clamp(s, 0, acc);
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table[m] <= s) lo = m; else hi = m; }
    const d = table[hi] - table[lo] || 1;
    return pointAtU((lo + (s - table[lo]) / d) / N);
  };
  return { P0, P1, P2, P3, length: acc, pointAtU, pointAtLength };
}

// 在 (t0,y0)-(t1,y1) 之间求时间贝塞尔曲线的值
function timeBezier(t, t0, y0, t1, y1, s0, f0, s1, f1) {
  const dt = t1 - t0;
  const x1 = t0 + f0 * dt, x2 = t1 - f1 * dt;
  const c1 = y0 + s0 * f0 * dt, c2 = y1 - s1 * f1 * dt;
  let lo = 0, hi = 1;
  for (let i = 0; i < 48; i++) {
    const m = (lo + hi) / 2;
    if (bez(t0, x1, x2, t1, m) < t) lo = m; else hi = m;
  }
  return bez(y0, c1, c2, y1, (lo + hi) / 2);
}
export const timeBezierValue = timeBezier;

// 某一侧的实际速度与影响值（线性侧 = 平均速度）
export function sideEase(k, side, avg) {
  const type = side === 'out' ? k.out : k.in;
  const e = side === 'out' ? k.eo : k.ei;
  if (type === 'linear') return [avg, 1 / 3];
  return [Array.isArray(e.s) ? e.s : (e.s ?? 0), clamp(e.f ?? 0.333, 0.001, 1)];
}
const dimOf = (s, d) => (Array.isArray(s) ? (s[d] ?? 0) : s);

export function interpKeys(prop, t) {
  const keys = prop.keys;
  const n = keys.length;
  if (t <= keys[0].t) return cloneVal(keys[0].v);
  if (t >= keys[n - 1].t) return cloneVal(keys[n - 1].v);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m].t <= t) lo = m; else hi = m; }
  const a = keys[lo], b = keys[hi];
  if (a.out === 'hold' || prop.k === 'str' || prop.k === 'bool' || prop.k === 'enum') return cloneVal(a.v);
  const dt = b.t - a.t;
  if (prop.spatial) {
    const seg = spatialSegment(keys, lo);
    if (seg.length <= 1e-9) return cloneVal(a.v);
    const avg = seg.length / dt;
    const [s0, f0] = sideEase(a, 'out', avg);
    const [s1, f1] = sideEase(b, 'in', avg);
    const s = (a.out === 'linear' && b.in !== 'bezier') ? avg * (t - a.t)
      : timeBezier(t, a.t, 0, b.t, seg.length, dimOf(s0, 0), f0, dimOf(s1, 0), f1);
    const p = seg.pointAtLength(s);
    return Array.isArray(a.v) && a.v.length === 2 ? [p[0], p[1]] : p;
  }
  if (prop.k === 'path') {
    const avg = 1 / dt;
    const [s0, f0] = sideEase(a, 'out', avg);
    const [s1, f1] = sideEase(b, 'in', avg);
    const u = timeBezier(t, a.t, 0, b.t, 1, dimOf(s0, 0), f0, dimOf(s1, 0), f1);
    return morphShapes(a.v, b.v, u);
  }
  const scalar = (v0, v1, d) => {
    if (a.out === 'linear' && b.in !== 'bezier') return lerp(v0, v1, (t - a.t) / dt);
    const avg = (v1 - v0) / dt;
    const [s0, f0] = sideEase(a, 'out', avg);
    const [s1, f1] = sideEase(b, 'in', avg);
    return timeBezier(t, a.t, v0, b.t, v1, dimOf(s0, d), f0, dimOf(s1, d), f1);
  };
  if (Array.isArray(a.v)) return a.v.map((v0, d) => scalar(v0, b.v[d] ?? v0, d));
  return scalar(a.v, b.v, 0);
}

export function baseValue(prop, t) { return hasKeys(prop) ? interpKeys(prop, t) : cloneVal(prop.value); }

// F9 等缓动操作：mode = 'easy' | 'in' | 'out' | 'linear' | 'hold' | 'bezier'
export function applyEase(prop, key, mode) {
  const zero = () => ({ s: 0, f: 0.333 });
  if (mode === 'easy') { key.in = 'bezier'; key.out = 'bezier'; key.ei = zero(); key.eo = zero(); }
  else if (mode === 'in') { key.in = 'bezier'; key.ei = zero(); }
  else if (mode === 'out') { key.out = 'bezier'; key.eo = zero(); }
  else if (mode === 'linear') { key.in = 'linear'; key.out = 'linear'; }
  else if (mode === 'hold') { key.out = 'hold'; }
  else if (mode === 'bezier') {
    // 保持当前形状地转为贝塞尔
    const i = prop.keys.indexOf(key);
    const prev = prop.keys[i - 1], next = prop.keys[i + 1];
    const slope = (p, q) => {
      if (!p || !q) return 0;
      const dt = q.t - p.t || 1;
      if (prop.spatial) return Math.hypot(q.v[0] - p.v[0], q.v[1] - p.v[1], (q.v[2] || 0) - (p.v[2] || 0)) / dt;
      if (Array.isArray(p.v)) return p.v.map((v, d) => (q.v[d] - v) / dt);
      return (q.v - p.v) / dt;
    };
    if (key.in !== 'bezier') key.ei = { s: slope(prev, key), f: 0.333 };
    if (key.out !== 'bezier') key.eo = { s: slope(key, next), f: 0.333 };
    key.in = 'bezier'; key.out = 'bezier';
  }
}
