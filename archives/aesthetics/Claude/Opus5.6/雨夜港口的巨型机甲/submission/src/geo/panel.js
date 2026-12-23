// 由三维控制点直接定形的甲板：平面片 facet、控制网格蒙皮 skin、筒面取参工具
import { add, sub, mul, mad, dot, cross, norm, len, mix3, DEG, table } from './math.js';
import { plate } from './plate.js';

/** 三维点围成的平板甲（点可带第 4 个数 = 圆角半径）。seams / cells / rims / holes 也直接给三维点。
 *  out：朝外的参考方向；bulge：中心鼓起量 */
export function facet(K, pts, o = {}) {
  const n0 = pts.length, c = mul(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / n0); let n = [0, 0, 0];
  for (let i = 0; i < n0; i++) { const p = sub(pts[i], c), q = sub(pts[(i + 1) % n0], c); n = add(n, cross(p, q)); }
  n = norm(n); if (dot(n, o.out ?? [0, 0, 1]) < 0) n = mul(n, -1);
  let x = o.x ?? [1, 0, 0]; x = mad(x, n, -dot(x, n)); if (len(x) < 0.05) { x = [0, 0, 1]; x = mad(x, n, -dot(x, n)); } x = norm(x); const y = cross(n, x);
  const b = o.bulge ?? 0, R = Math.max(...pts.map(p => len(sub(p, c)))), S = (u, v) => { const k = b ? b * (1 - (u * u + v * v) / (R * R)) : 0; return [c[0] + x[0] * u + y[0] * v + n[0] * k, c[1] + x[1] * u + y[1] * v + n[1] * k, c[2] + x[2] * u + y[2] * v + n[2] * k]; };
  S.dir = n; const to = p => { const d = sub(p, c); return p.length > 3 ? [dot(d, x), dot(d, y), p[3]] : [dot(d, x), dot(d, y)]; }, L = l => l.map(to);
  const { out, bulge, x: _x, seams, cells, rims, holes, ...rest } = o;
  const pl = plate(K, S, L(pts), { ...rest, seams: (seams || []).map(L), cells: (cells || []).map(q => ({ ...q, ring: q.uv ? q.ring : L(q.ring), seams: (q.seams || []).map(L) })), rims: (rims || []).map(q => ({ ...q, line: L(q.line) })), holes: (holes || []).map(L) });
  pl.uv = p => to(p).slice(0, 2); pl.n = n; pl.x = x; pl.y = y; return pl;
}

/** 控制网格蒙皮。G[j][i] = [x, y, z]；i 为横向、j 为纵向。
 *  o.cu / o.cv：折痕所在的 i / j 下标（其余处光滑）；o.lu / o.lv：该方向整体用直线。
 *  返回曲面 S(u, v)，S.U(i) / S.V(j) 把网格下标换成参数（≈米）；out 为朝外提示：向量或 (p)=>向量 */
export function skin(G, o = {}) {
  const m = G.length, n = G[0].length, cu = new Set(o.lu ? G[0].map((_, i) => i) : o.cu || []), cv = new Set(o.lv ? G.map((_, j) => j) : o.cv || []);
  const LU = [0], LV = [0];
  for (let i = 1; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += len(sub(G[j][i], G[j][i - 1])); LU.push(LU[i - 1] + Math.max(0.05, s / m)); }
  for (let j = 1; j < m; j++) { let s = 0; for (let i = 0; i < n; i++) s += len(sub(G[j][i], G[j - 1][i])); LV.push(LV[j - 1] + Math.max(0.05, s / n)); }
  const loc = (L, x) => { let i = 0; while (i < L.length - 2 && x > L[i + 1]) i++; return [i, (x - L[i]) / (L[i + 1] - L[i])]; };
  // Hermite：折点两侧各用单侧切线
  const herm = (get, N, cr, i, t, L) => {
    const a = get(i), b = get(i + 1), h = L[i + 1] - L[i];
    const ta = (i === 0 || cr.has(i)) ? sub(b, a) : mul(sub(b, get(i - 1)), h / (L[i + 1] - L[i - 1])), tb = (i + 1 === N - 1 || cr.has(i + 1)) ? sub(b, a) : mul(sub(get(i + 2), a), h / (L[i + 2] - L[i]));
    if (t < 0) return mad(a, ta, t); if (t > 1) return mad(b, tb, t - 1);
    const t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
    return [a[0] * h0 + ta[0] * h1 + b[0] * h2 + tb[0] * h3, a[1] * h0 + ta[1] * h1 + b[1] * h2 + tb[1] * h3, a[2] * h0 + ta[2] * h1 + b[2] * h2 + tb[2] * h3];
  };
  const S = (u, v) => { const [i, t] = loc(LU, u), [j, q] = loc(LV, v), row = k => herm(z => G[k][z], n, cu, i, t, LU); return m === 2 ? mix3(row(0), row(1), q) : herm(row, m, cv, j, q, LV); };
  const lin = (L, k) => { const i = Math.max(0, Math.min(L.length - 2, Math.floor(k))); return L[i] + (L[i + 1] - L[i]) * (k - i); };
  S.U = k => lin(LU, k); S.V = k => lin(LV, k); S.LU = LU; S.LV = LV; S.g = (i, j, r) => r ? [S.U(i), S.V(j), r] : [S.U(i), S.V(j)];
  /** 用两个世界坐标（下标 a、b）反求参数：S.find(0, 1)(x, y) 为正视取点，S.find(2, 1)(z, y) 为侧视取点；i 可限制横向范围 */
  S.find = (a, b, i0 = 0, i1 = n - 1) => {
    const C = []; for (let j = 0; j <= (m - 1) * 2; j++) for (let i = i0 * 2; i <= i1 * 2; i++) { const u = lin(LU, i / 2), v = lin(LV, j / 2), P = S(u, v); C.push([P[a], P[b], u, v]); }
    return (p, q, r) => {
      let d = 1e9, u = 0, v = 0; for (const c of C) { const e = (c[0] - p) ** 2 + (c[1] - q) ** 2; if (e < d) { d = e; u = c[2]; v = c[3]; } }
      for (let k = 0; k < 14; k++) { const P = S(u, v), e0 = p - P[a], e1 = q - P[b]; if (Math.abs(e0) + Math.abs(e1) < 1e-4) break; const h = 1e-3, A = S(u + h, v), B = S(u, v + h), a0 = (A[a] - P[a]) / h, a1 = (A[b] - P[b]) / h, b0 = (B[a] - P[a]) / h, b1 = (B[b] - P[b]) / h, D = a0 * b1 - a1 * b0 || 1e-6; let du = (e0 * b1 - e1 * b0) / D, dv = (a0 * e1 - a1 * e0) / D; const l = Math.hypot(du, dv); if (l > 1.2) { du *= 1.2 / l; dv *= 1.2 / l; } u += du * 0.9; v += dv * 0.9; }
      return r ? [u, v, r] : [u, v];
    };
  };
  const out = o.out ?? [0, 0, 1]; S.dir = typeof out === 'function' ? (u, v) => out(S(u, v)) : out; return S;
}
/** 直纹面：两条等点数折线之间 */
export const ruled = (A, B, o = {}) => skin([A, B], { lv: true, ...o });

/** 极坐标半径表：行 = 高度，列 = 角度（度，周期 360）。返回 r(θ, y) */
export function polar(ys, ths, rows) {
  const n = ths.length, cols = ths.map((_, i) => table(ys, rows.map(r => r[i])));
  return (th, y) => {
    th = ((th - ths[0]) % 360 + 360) % 360 + ths[0]; let i = 0; while (i < n - 1 && th >= ths[i + 1]) i++;
    const T = k => ths[(k + n) % n] + 360 * Math.floor(k / n), C = k => cols[(k + n) % n](y), t0 = T(i), t1 = T(i + 1), h = t1 - t0, t = (th - t0) / h;
    const a = C(i), b = C(i + 1), ma = (b - C(i - 1)) / (t1 - T(i - 1)) * h, mb = (C(i + 2) - a) / (T(i + 2) - t0) * h, t2 = t * t, t3 = t2 * t;
    return a * (2 * t3 - 3 * t2 + 1) + ma * (t3 - 2 * t2 + t) + b * (-2 * t3 + 3 * t2) + mb * (t3 - t2);
  };
}
/** 绕任意中心线的筒面，角度从 +z 起、朝 -x（右半身外侧）为正；参数 (弧长, y) */
export function wrap(R0, r, c) {
  const f = (a, y) => { const th = a / R0, R = r(th / DEG, y), q = c(y); return [q[0] - R * Math.sin(th), y, q[1] + R * Math.cos(th)]; };
  f.R0 = R0; f.u = d => d * DEG * R0; f.dir = a => [-Math.sin(a / R0), 0, Math.cos(a / R0)];
  /** 正视 / 背视 / 侧视坐标 → 参数：在角度区间 [d0, d1] 内二分 */
  f.by = (axis, d0, d1) => (q, y, rr) => { let lo = f.u(d0), hi = f.u(d1); const g = a => f(a, y)[axis] - q, s = g(lo) > g(hi) ? 1 : -1; for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (g(m) * s > 0) lo = m; else hi = m; } const a = (lo + hi) / 2; return rr ? [a, y, rr] : [a, y]; };
  return f;
}
