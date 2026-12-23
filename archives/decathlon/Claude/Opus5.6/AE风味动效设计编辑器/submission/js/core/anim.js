// 属性、关键帧插值与最终求值
import { clamp, lerp, V } from './math.js';
import { runExpr } from './expr.js';
import { morphPath } from '../geo/path.js';

export const G = { rev: 1, rec: null, project: null, errors: new Map(), cyc: new Set() };
export const bump = () => { G.rev++; G.errors.clear(); G.cyc.clear(); };
export const isAnim = p => !!p && ((p.k && p.k.length > 0) || (p.x && !p.xo));
const S0 = [0, 0, 0];
export const dims = p => { const t = p._m?.def.type; return t === 'vec2' ? 2 : t === 'vec3' || t === 'color' ? 3 : 1; };
export const isNumeric = p => { const t = p._m?.def.type; return t === 'num' || t === 'vec2' || t === 'vec3' || t === 'color'; };

function bez(a, b, c, d, u) { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; }
function solveX(x, x1, x2) { // x(u)=cubic(0,x1,x2,1)
  let u = x; for (let i = 0; i < 6; i++) { const e = bez(0, x1, x2, 1, u) - x, d = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2); if (Math.abs(e) < 1e-7) return u; if (Math.abs(d) < 1e-5) break; u = clamp(u - e / d); }
  let lo = 0, hi = 1; u = x; for (let i = 0; i < 40; i++) { const e = bez(0, x1, x2, 1, u) - x; if (Math.abs(e) < 1e-8) break; if (e > 0) hi = u; else lo = u; u = (lo + hi) / 2; } return u;
}
// 段内值：v0→v1，出/入缓动 [速度, 影响]
export function segEase(k0, k1, d, v0, v1, t) {
  const dt = k1.t - k0.t; if (dt <= 0) return v1; const x = clamp((t - k0.t) / dt);
  if (k0.om === 'h') return x >= 1 ? v1 : v0;
  const lin0 = k0.om !== 'b', lin1 = k1.im !== 'b';
  if (lin0 && lin1) return v0 + (v1 - v0) * x;
  const sl = (v1 - v0) / dt, e0 = lin0 ? [sl, 1 / 6] : k0.oe?.[d] || k0.oe?.[0] || [0, 1 / 3], e1 = lin1 ? [sl, 1 / 6] : k1.ie?.[d] || k1.ie?.[0] || [0, 1 / 3];
  const u = solveX(x, clamp(e0[1], 1e-4, 1), 1 - clamp(e1[1], 1e-4, 1));
  return bez(v0, v0 + e0[0] * e0[1] * dt, v1 - e1[0] * e1[1] * dt, v1, u);
}
// ---------- 空间路径 ----------
export function spatialTan(p, i) { // 返回 [ti, to]（相对值）
  const k = p.k[i], a = p.k[i - 1], b = p.k[i + 1], n = 3;
  if (k.sm === 'line') return [S0, S0];
  if (k.sm === 'auto' || !k.sm) { if (!a || !b) return [S0, S0]; const d = [0, 1, 2].map(j => ((b.v[j] || 0) - (a.v[j] || 0)) / 6); return [d.map(x => -x), d]; }
  return [k.si || S0, k.so || S0];
}
export function spatialSeg(p, i) { // 段 i→i+1 的弧长表
  const m = p._m; if (m.srev !== G.rev) { m.srev = G.rev; m.seg = new Map(); }
  let s = m.seg.get(i); if (s) return s;
  const a = p.k[i], b = p.k[i + 1], to = spatialTan(p, i)[1], ti = spatialTan(p, i + 1)[0];
  const A = [0, 1, 2].map(j => a.v[j] || 0), D = [0, 1, 2].map(j => b.v[j] || 0), B = A.map((x, j) => x + (to[j] || 0)), C = D.map((x, j) => x + (ti[j] || 0));
  const N = 160, L = new Float64Array(N + 1); let pr = A;
  for (let q = 1; q <= N; q++) { const u = q / N, c = [bez(A[0], B[0], C[0], D[0], u), bez(A[1], B[1], C[1], D[1], u), bez(A[2], B[2], C[2], D[2], u)]; L[q] = L[q - 1] + Math.hypot(c[0] - pr[0], c[1] - pr[1], c[2] - pr[2]); pr = c; }
  s = { A, B, C, D, L, N, len: L[N], at(u) { return [bez(A[0], B[0], C[0], D[0], u), bez(A[1], B[1], C[1], D[1], u), bez(A[2], B[2], C[2], D[2], u)]; },
    uAt(l) { if (this.len < 1e-9) return clamp(l); if (l <= 0) return 0; if (l >= this.len) return 1; let lo = 0, hi = N; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (L[c] <= l) lo = c; else hi = c; } return (lo + (l - L[lo]) / ((L[hi] - L[lo]) || 1e-9)) / N; } };
  m.seg.set(i, s); return s;
}
// ---------- 关键帧求值（表达式之前） ----------
export function layerTime(p, t) { return t - (p._m?.layer?.start || 0); }
export function keyVal(p, t) { return keyValLocal(p, layerTime(p, t)); }
export function findSeg(k, t) { let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (k[c].t <= t) lo = c; else hi = c; } return lo; }
export function keyValLocal(p, t) {
  const k = p.k; if (!k || !k.length) return p.v;
  if (k.length === 1 || t <= k[0].t) return k[0].v; const n = k.length; if (t >= k[n - 1].t - 1e-9) return k[n - 1].v;
  const i = findSeg(k, t), a = k[i], b = k[i + 1], type = p._m.def.type;
  if (Math.abs(t - a.t) < 1e-9) return a.v;
  if (a.om === 'h' || type === 'text' || type === 'enum' || type === 'bool' || type === 'str') return a.v;
  if (type === 'path') { const u = segEase(a, b, 0, 0, 1, t); return morphPath(a.v, b.v, u); }
  if (type === 'num') return segEase(a, b, 0, a.v, b.v, t);
  if (p._m.def.spatial) { const s = spatialSeg(p, i); if (s.len < 1e-9) return a.v; return s.at(s.uAt(segEase(a, b, 0, 0, s.len, t))); }
  return a.v.map((x, d) => segEase(a, b, d, x, b.v[d] ?? 0, t));
}
// ---------- 最终值 ----------
const EPS = 1e7;
export function val(p, t) {
  if (G.rec) G.rec.add(p);
  if (!p.k?.length && !(p.x && !p.xo)) return p.v;
  const m = p._m; if (m.rev !== G.rev || m.c.size > 3000) { m.rev = G.rev; m.c = new Map(); }
  const key = Math.round(t * EPS); let v = m.c.get(key);
  if (v !== undefined && !G.rec) return v;
  if (p.x && !p.xo) v = runExpr(p, t); else v = keyVal(p, t);
  m.c.set(key, v); return v;
}
// 沿时间的速度（位置为沿路径实际速度）
export function speedAt(p, t, fn = val) {
  const h = 1 / 960; const a = fn(p, t - h), b = fn(p, t + h);
  if (Array.isArray(a)) { if (p._m.def.spatial) return V.dist(a, b) / (2 * h); return a.map((x, i) => (b[i] - x) / (2 * h)); }
  return (b - a) / (2 * h);
}
// ---------- 编辑 ----------
const cp = v => v && typeof v === 'object' ? structuredClone(v) : v;
export const mkKey = (t, v, mode = 'l') => ({ t, v: cp(v), im: mode, om: mode });
export function keyAt(p, tl, eps = 1e-4) { return p.k ? p.k.find(k => Math.abs(k.t - tl) < eps) : null; }
// 任何入口的写值：已开启动画则写入/新建当前帧关键帧
export function setVal(p, t, v) {
  v = cp(v); if (!p.k) { p.v = v; return null; }
  const tl = layerTime(p, t); let k = keyAt(p, tl);
  if (k) { k.v = v; return k; }
  const i = p.k.findIndex(q => q.t > tl), pr = p.k[i < 0 ? p.k.length - 1 : i - 1];
  k = mkKey(tl, v, pr ? (pr.om === 'b' ? 'l' : pr.om) : 'l'); if (pr?.om === 'h') { k.im = k.om = 'h'; }
  if (p._m?.def.spatial) k.sm = pr?.sm === 'line' ? 'line' : 'auto';
  if (i < 0) p.k.push(k); else p.k.splice(i, 0, k); return k;
}
export function addKey(p, t) { const v = keyVal(p, t); if (!p.k) p.k = []; const k = setVal(p, t, v); return k; }
export function toggleAnim(p, t) { if (p.k) { const v = cp(keyVal(p, t)); delete p.k; p.v = v; } else { p.k = []; const k = mkKey(layerTime(p, t), p.v); if (p._m?.def.spatial) k.sm = 'auto'; if (['text', 'enum', 'bool', 'str'].includes(p._m?.def.type)) k.im = k.om = 'h'; p.k.push(k); } }
export const sortKeys = p => p.k.sort((a, b) => a.t - b.t);
// 段的平均斜率（每维；空间属性为弧长速度）
export function segSlope(p, i, d = 0) { const a = p.k[i], b = p.k[i + 1]; if (!a || !b) return 0; const dt = (b.t - a.t) || 1e-6; if (p._m.def.spatial) return spatialSeg(p, i).len / dt; if (p._m.def.type === 'path') return 1 / dt; const va = Array.isArray(a.v) ? a.v[d] : a.v, vb = Array.isArray(b.v) ? b.v[d] : b.v; return typeof va === 'number' ? (vb - va) / dt : 0; }
export function easeDims(p) { return p._m.def.spatial || !Array.isArray(p.k?.[0]?.v) || p._m.def.type === 'path' ? 1 : p.k[0].v.length; }
export function setInterp(p, i, side, mode) { // side: in/out/both; mode: linear/bezier/hold/ease
  const k = p.k[i], n = easeDims(p), z = () => Array.from({ length: n }, () => [0, 1 / 3]);
  const one = s => {
    const M = s === 'in' ? 'im' : 'om', E = s === 'in' ? 'ie' : 'oe', seg = s === 'in' ? i - 1 : i;
    if (mode === 'ease') { k[M] = 'b'; k[E] = z(); }
    else if (mode === 'bezier') { if (k[M] !== 'b') k[E] = Array.from({ length: n }, (_, d) => [segSlope(p, seg, d), 1 / 3]); k[M] = 'b'; }
    else if (mode === 'hold') { k[M] = 'h'; delete k[E]; } else { k[M] = 'l'; delete k[E]; }
  };
  if (side !== 'out') one('in'); if (side !== 'in') one('out');
}
