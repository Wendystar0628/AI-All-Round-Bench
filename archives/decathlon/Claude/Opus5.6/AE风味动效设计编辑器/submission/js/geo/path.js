// 矢量路径：扁平化、长度、修剪、布尔、偏移、描边、形变
// 轮廓：{c:闭合, v:[[x,y,ix,iy,ox,oy]...]} 或折线 {c, p:Float64Array}
import { ClipperLib as CL } from '../../lib/vendor.js';
import { clamp, uniq } from '../core/math.js';

const K = 512, TOL = 0.12;
export const mkGeo = o => ({ id: uniq(), shapes: null, mesh: null, pts: null, ...o });
export const EMPTY = mkGeo({ shapes: [] });
const flatCache = new WeakMap();
export function flat(c, tol = TOL) {
  if (c.p) return c.p; let f = flatCache.get(c); if (f) return f;
  const v = c.v, n = v.length, o = []; if (n) o.push(v[0][0], v[0][1]); const m = c.c ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = v[i], b = v[(i + 1) % n];
    if (!a[4] && !a[5] && !b[2] && !b[3]) { o.push(b[0], b[1]); continue; }
    const x0 = a[0], y0 = a[1], x1 = x0 + a[4], y1 = y0 + a[5], x3 = b[0], y3 = b[1], x2 = x3 + b[2], y2 = y3 + b[3];
    const dd = Math.max(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3)), k = clamp(Math.ceil(Math.sqrt(dd * 0.75 / tol)), 2, 80);
    for (let j = 1; j <= k; j++) { const t = j / k, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t; o.push(A * x0 + B * x1 + C * x2 + D * x3, A * y0 + B * y1 + C * y2 + D * y3); }
  }
  if (c.c && o.length > 4 && Math.abs(o[0] - o[o.length - 2]) < 1e-9 && Math.abs(o[1] - o[o.length - 1]) < 1e-9) o.length -= 2;
  f = Float64Array.from(o); flatCache.set(c, f); return f;
}
export const poly = (pts, closed = true) => ({ c: closed, p: pts instanceof Float64Array ? pts : Float64Array.from(pts) });
export function areaOf(p) { let s = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; }
export function lenOf(c) { const p = flat(c); let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (c.c && p.length > 2) s += Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]); return s; }
export function pointInPoly(p, x, y) { let r = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const y0 = p[j + 1], y1 = p[i + 1]; if (y0 > y !== y1 > y) { const xx = p[j] + (y - y0) / (y1 - y0) * (p[i] - p[j]); if (x < xx) r += y1 > y0 ? 1 : -1; } } return r; }
export function inShape(sh, x, y) { let w = 0; for (const c of sh.cs) w += (sh.eo ? Math.abs(pointInPoly(flat(c), x, y)) : pointInPoly(flat(c), x, y)); return sh.eo ? (w & 1) === 1 : w !== 0; }
export function distToPath(c, x, y) { const p = flat(c), n = p.length; let d = 1e18; const m = c.c ? n : n - 2; for (let i = 0; i < m; i += 2) { const j = (i + 2) % n, ax = p[i], ay = p[i + 1], bx = p[j] - ax, by = p[j + 1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / ((bx * bx + by * by) || 1e-9)); d = Math.min(d, Math.hypot(ax + bx * t - x, ay + by * t - y)); } return d; }
export function boundsOf(shapes, b = [1e18, 1e18, -1e18, -1e18]) { for (const s of shapes) for (const c of s.cs) { const p = flat(c); for (let i = 0; i < p.length; i += 2) { if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[2]) b[2] = p[i]; if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[3]) b[3] = p[i + 1]; } } return b; }
// 2D 仿射 [a,b,c,d,e,f]
export const aff = (px, py, rot, sx, sy, ax = 0, ay = 0) => { const r = rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), a = c * sx, b = s * sx, cc = -s * sy, d = c * sy; return [a, b, cc, d, px - a * ax - cc * ay, py - b * ax - d * ay]; };
export const affMul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export function xfContour(c, m) {
  if (c.p) { const o = new Float64Array(c.p.length); for (let i = 0; i < o.length; i += 2) { const x = c.p[i], y = c.p[i + 1]; o[i] = m[0] * x + m[2] * y + m[4]; o[i + 1] = m[1] * x + m[3] * y + m[5]; } return { c: c.c, p: o }; }
  return { c: c.c, v: c.v.map(q => [m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5], m[0] * q[2] + m[2] * q[3], m[1] * q[2] + m[3] * q[3], m[0] * q[4] + m[2] * q[5], m[1] * q[4] + m[3] * q[5]]) };
}
export function xfShape(s, m) { const o = { ...s, cs: s.cs.map(c => xfContour(c, m)) }; if (s.med) o.med = xfContour({ c: false, p: s.med }, m).p; if (s.cx !== undefined) { o.cx = m[0] * s.cx + m[2] * s.cy + m[4]; o.cy = m[1] * s.cx + m[3] * s.cy + m[5]; } return o; }

// ---------- 修剪：沿真实弧长 ----------
function subPoly(c, a, b) { // 折线在弧长 [a,b] 的部分
  const p = flat(c), n = p.length, tot = c.c ? n + 2 : n, o = []; let s = 0;
  for (let i = 2; i < tot; i += 2) { const x0 = p[i - 2], y0 = p[i - 1], x1 = p[i % n], y1 = p[(i + 1) % n], l = Math.hypot(x1 - x0, y1 - y0); if (l > 0 && s + l >= a - 1e-9 && s <= b + 1e-9) { const u = clamp((a - s) / l), w = clamp((b - s) / l); if (!o.length) o.push(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u); if (w > 0) { const X = x0 + (x1 - x0) * w, Y = y0 + (y1 - y0) * w; if (Math.hypot(X - o[o.length - 2], Y - o[o.length - 1]) > 1e-9) o.push(X, Y); } } s += l; if (s > b) break; } return o;
}
export function trimContour(c, a, b, L = lenOf(c)) { // a,b 为弧长，闭合路径可跨接缝
  if (b - a <= 1e-6) return []; if (b - a >= L - 1e-6) return [c];
  const out = []; const push = o => { if (o.length >= 4) out.push({ c: false, p: Float64Array.from(o) }); };
  const w = b - a; a = ((a % L) + L) % L; return trimRange(c, a, a + w, L, push, out);
}
function trimRange(c, a, b, L, push, out) { if (b <= L + 1e-9) push(subPoly(c, a, b)); else { const x = subPoly(c, a, L), y = subPoly(c, 0, b - L); if (c.c) push([...x, ...y.slice(2)]); else { push(x); push(y); } } return out; }
export function trimShapes(shapes, s, e, off, mode) {
  s = clamp(s / 100); e = clamp(e / 100); if (s > e) [s, e] = [e, s]; const o = off / 360; if (e - s <= 1e-7) return []; if (e - s >= 1 - 1e-7) return shapes; const out = [];
  if (mode === 'seq') { const all = []; let T = 0; for (const sh of shapes) for (const c of sh.cs) { const L = lenOf(c); all.push([sh, c, T, L]); T += L; } const res = new Map(); let a = (((s + o) % 1) + 1) % 1 * T, b = a + (e - s) * T; for (const [sh, c, st, L] of all) for (const sft of [0, T]) { const x = Math.max(a, st + sft) - st - sft, y = Math.min(b, st + L + sft) - st - sft; if (y > x + 1e-6) { const r = y - x >= L - 1e-6 ? [c] : subPoly(c, x, y); if (!res.has(sh)) res.set(sh, []); if (r[0]?.c !== undefined) res.get(sh).push(c); else if (r.length >= 4) res.get(sh).push({ c: false, p: Float64Array.from(r) }); } } for (const sh of shapes) if (res.has(sh)) out.push({ ...sh, cs: res.get(sh) }); return out; }
  for (const sh of shapes) { const cs = []; for (const c of sh.cs) { const L = lenOf(c); if (L < 1e-6) continue; const a = (s + o) * L; cs.push(...trimContour(c, a, a + (e - s) * L, L)); } if (cs.length) out.push({ ...sh, cs }); } return out;
}
// ---------- Clipper ----------
const toC = p => { const o = new Array(p.length / 2); for (let i = 0; i < o.length; i++) o[i] = { X: Math.round(p[i * 2] * K), Y: Math.round(p[i * 2 + 1] * K) }; return o; };
const fromC = q => { const o = new Float64Array(q.length * 2); q.forEach((a, i) => { o[i * 2] = a.X / K; o[i * 2 + 1] = a.Y / K; }); return o; };
export const NZ = CL.PolyFillType.pftNonZero, EO = CL.PolyFillType.pftEvenOdd;
export function shapePaths(sh) { return sh.cs.map(c => flat(c)).filter(p => p.length >= 6).map(toC); }
export function normPaths(sh) { const ps = shapePaths(sh); if (!ps.length) return []; return CL.Clipper.SimplifyPolygons(ps, sh.eo ? EO : NZ); }
export function clip(A, B, op) { const c = new CL.Clipper(); if (A.length) c.AddPaths(A, CL.PolyType.ptSubject, true); if (B.length) c.AddPaths(B, CL.PolyType.ptClip, true); const r = new CL.Paths(); c.Execute(op, r, NZ, NZ); return CL.Clipper.CleanPolygons(r, 1.1).filter(p => p.length > 2); }
const CT = CL.ClipType, OPN = { union: CT.ctUnion, diff: CT.ctDifference, inter: CT.ctIntersection, xor: CT.ctXor };
export const pathsToShape = (ps, base = {}) => ({ ...base, eo: false, med: undefined, cs: ps.map(q => ({ c: true, p: fromC(q) })) });
export function boolShapes(A, B, mode) { // A、B 为图形数组；B 为空时 A[0] 与其余图形运算
  let a, b; if (B) { a = A; b = B; } else if (mode === 'union') { a = A; b = []; } else { a = A.slice(0, 1); b = A.slice(1); }
  if (!a.length && !b.length) return []; const U = l => { const s = l.map(normPaths).flat(); return s.length ? clip(s, [], CT.ctUnion) : []; };
  let r; if (mode === 'inter' || mode === 'xor') { r = U(a); for (const s of b) r = clip(r, normPaths(s), OPN[mode]); } else r = clip(U(a), U(b), OPN[mode]);
  return r.length ? [pathsToShape(r, { col: a[0]?.col, op: a[0]?.op })] : [];
}
const JT = { round: CL.JoinType.jtRound, miter: CL.JoinType.jtMiter, bevel: CL.JoinType.jtSquare };
export function offPaths(ps, d, join = 'round', arc = .15) { const co = new CL.ClipperOffset(4, arc * K); co.AddPaths(ps, JT[join], CL.EndType.etClosedPolygon); const r = new CL.Paths(); co.Execute(r, d * K); return r; }
export function offsetShapes(shapes, d, join) { return shapes.map(s => { const n = normPaths(s); return n.length ? pathsToShape(CL.Clipper.CleanPolygons(offPaths(n, d, join), 1.1).filter(p => p.length > 2), { ...s, med: s.med }) : null; }).filter(s => s && s.cs.length).map((s, i) => ({ ...s, med: shapes[i]?.med })); }
export function strokeShape(sh, w, cap = 'round', join = 'round') { // 描边 → 轮廓
  const co = new CL.ClipperOffset(4, .12 * K), E = CL.EndType, ET = { butt: E.etOpenButt, round: E.etOpenRound, square: E.etOpenSquare }[cap]; let n = 0;
  for (const c of sh.cs) { const p = flat(c); if (p.length < 4) { if (p.length === 2 && cap === 'round') { co.AddPath(toC(Float64Array.from([p[0], p[1], p[0] + .01, p[1]])), JT[join], ET); n++; } continue; } co.AddPath(toC(p), JT[join], c.c ? E.etClosedLine : ET); n++; }
  if (!n || w <= 0) return null; const r = new CL.Paths(); co.Execute(r, w / 2 * K); return r.length ? pathsToShape(r, sh) : null;
}
// 规范化为 {outer, holes} 多边形组
export function polygons(shapes) {
  const all = shapes.map(normPaths).flat(); if (!all.length) return []; const c = new CL.Clipper(); c.AddPaths(all, CL.PolyType.ptSubject, true); const tree = new CL.PolyTree(); c.Execute(CT.ctUnion, tree, NZ, NZ); const out = [];
  const ok = q => { const r = CL.Clipper.CleanPolygon(q, 1.1); return r.length > 2 && Math.abs(CL.Clipper.Area(r)) > K * K * .4 ? r : null; };
  const walk = n => { for (const o of n.Childs()) { const q = ok(o.Contour()); if (q) out.push({ outer: q, holes: o.Childs().map(h => ok(h.Contour())).filter(Boolean) }); o.Childs().forEach(walk); } }; walk(tree); return out;
}
export { toC, fromC, K as CK };
// ---------- 圆角 / 毛边 / 重采样 ----------
export function roundCorners(shapes, r) {
  if (r <= 0) return shapes; const k = .5523;
  return shapes.map(s => ({ ...s, cs: s.cs.map(c => { const v = c.v ? c.v : Array.from({ length: c.p.length / 2 }, (_, i) => [c.p[i * 2], c.p[i * 2 + 1], 0, 0, 0, 0]), n = v.length; if (n < 3) return c; const o = [];
    for (let i = 0; i < n; i++) { const a = v[(i + n - 1) % n], b = v[i], d = v[(i + 1) % n]; const curved = a[4] || a[5] || b[2] || b[3] || b[4] || b[5] || d[2] || d[3]; if ((!c.c && (i === 0 || i === n - 1)) || curved) { o.push(b); continue; } const l0 = Math.hypot(a[0] - b[0], a[1] - b[1]), l1 = Math.hypot(d[0] - b[0], d[1] - b[1]), q = Math.min(r, l0 / 2, l1 / 2); if (q < .01) { o.push(b); continue; } const ux = (a[0] - b[0]) / l0, uy = (a[1] - b[1]) / l0, wx = (d[0] - b[0]) / l1, wy = (d[1] - b[1]) / l1; o.push([b[0] + ux * q, b[1] + uy * q, 0, 0, -ux * q * k, -uy * q * k], [b[0] + wx * q, b[1] + wy * q, -wx * q * k, -wy * q * k, 0, 0]); }
    return { c: c.c, v: o }; }) }));
}
export function densify(p, closed, max, tol = 0) { // 去除共线冗余并按最大边长细分
  if (tol) p = simplify(p, closed, tol); const o = [], n = p.length / 2, m = closed ? n : n - 1; for (let i = 0; i < m; i++) { const j = (i + 1) % n, x0 = p[i * 2], y0 = p[i * 2 + 1], x1 = p[j * 2], y1 = p[j * 2 + 1], l = Math.hypot(x1 - x0, y1 - y0); if (l < .02 && n > 3) continue; const k = Math.max(1, Math.ceil(l / max)); for (let q = 0; q < k; q++) o.push(x0 + (x1 - x0) * q / k, y0 + (y1 - y0) * q / k); } if (!closed) o.push(p[n * 2 - 2], p[n * 2 - 1]); return o;
}
export function simplify(p, closed, tol) { // Douglas–Peucker
  const n = p.length / 2; if (n < 5) return p; const keep = new Uint8Array(n); let far = 0, fd = -1; for (let i = 1; i < n; i++) { const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const run = (a, b) => { const st = [[a, b]]; while (st.length) { const [s, e] = st.pop(); if (e - s < 2) continue; const x0 = p[(s % n) * 2], y0 = p[(s % n) * 2 + 1], dx = p[(e % n) * 2] - x0, dy = p[(e % n) * 2 + 1] - y0, L = Math.hypot(dx, dy) || 1e-9; let md = 0, mi = -1; for (let i = s + 1; i < e; i++) { const q = i % n, d = Math.abs((p[q * 2] - x0) * dy - (p[q * 2 + 1] - y0) * dx) / L; if (d > md) { md = d; mi = i; } } if (md > tol) { keep[mi % n] = 1; st.push([s, mi], [mi, e]); } } };
  keep[0] = 1; if (closed) { keep[far] = 1; run(0, far); run(far, n); } else { keep[n - 1] = 1; run(0, n - 1); } const o = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[i * 2], p[i * 2 + 1]); return o;
}
export function sampler(p, closed) { const n = p.length / 2, m = closed ? n : n - 1, L = new Float64Array(m + 1); for (let i = 0; i < m; i++) { const j = (i + 1) % n; L[i + 1] = L[i] + Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); } const T = L[m]; return { L, T, n, m, at(u) { let s = closed ? ((u % 1) + 1) % 1 * T : clamp(u) * T, lo = 0, hi = m; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (L[c] <= s) lo = c; else hi = c; } const f = (s - L[lo]) / ((L[lo + 1] - L[lo]) || 1e-9), j = (lo + 1) % n, x0 = p[lo * 2], y0 = p[lo * 2 + 1], x1 = p[j * 2], y1 = p[j * 2 + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1; return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, (x1 - x0) / l, (y1 - y0) / l]; } }; }

// ---------- 路径形变：轮廓对应 ----------
const corr = new WeakMap();
function cen(p) { let a = 0, x = 0, y = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const f = p[j] * p[i + 1] - p[i] * p[j + 1]; a += f; x += (p[j] + p[i]) * f; y += (p[j + 1] + p[i + 1]) * f; } if (Math.abs(a) < 1e-6) { x = y = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; } return [x / (p.length / 2), y / (p.length / 2)]; } return [x / (3 * a), y / (3 * a)]; }
function classify(cs) { const L = cs.map(c => { const p = flat(c); return { c, p, closed: c.c, a: Math.abs(areaOf(p)), o: cen(p), kids: [], hole: false }; }).filter(x => x.p.length >= 4); for (const x of L) { let par = null; for (const y of L) if (y !== x && y.closed && x.closed && y.a > x.a && pointInPoly(y.p, x.p[0], x.p[1]) && pointInPoly(y.p, x.p[x.p.length >> 1 & ~1], x.p[(x.p.length >> 1 & ~1) + 1])) if (!par || y.a < par.a) par = y; x.par = par; } for (const x of L) { let d = 0, q = x.par; while (q) { d++; q = q.par; } x.hole = d % 2 === 1; if (x.hole) x.par.kids.push(x); } return L; }
function pair(A, B) { // 按中心与面积贪心配对
  const pairs = [], ua = new Set(A), ub = new Set(B), all = []; for (const a of A) for (const b of B) all.push([Math.hypot(a.o[0] - b.o[0], a.o[1] - b.o[1]) + Math.abs(Math.sqrt(a.a) - Math.sqrt(b.a)) * .7 + (a.closed !== b.closed ? 1e6 : 0), a, b]); all.sort((x, y) => x[0] - y[0]); for (const [, a, b] of all) if (ua.has(a) && ub.has(b)) { ua.delete(a); ub.delete(b); pairs.push([a, b]); } for (const a of ua) pairs.push([a, null]); for (const b of ub) pairs.push([null, b]); return pairs;
}
function align(a, b) { // 生成等长采样
  let pa = a.p, pb = b.p; const closed = a.closed && b.closed; const rev = p => { const o = new Float64Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = p[p.length - 2 - i]; o[i + 1] = p[p.length - 1 - i]; } return o; };
  if (closed && areaOf(pa) * areaOf(pb) < 0) pb = rev(pb); const sa = sampler(pa, closed), sb = sampler(pb, closed), N = 72; const A = [], B = []; for (let i = 0; i < N; i++) { const u = closed ? i / N : i / (N - 1); A.push(sa.at(u)); B.push(sb.at(u)); }
  let off = 0; if (closed) { let best = 1e30; const ra = Math.sqrt(a.a) || 1, rb = Math.sqrt(b.a) || 1; for (let k = 0; k < N; k++) { let s = 0; for (let i = 0; i < N; i += 2) { const q = B[(i + k) % N]; s += ((A[i][0] - a.o[0]) / ra - (q[0] - b.o[0]) / rb) ** 2 + ((A[i][1] - a.o[1]) / ra - (q[1] - b.o[1]) / rb) ** 2; } if (s < best) { best = s; off = k / N; } } }
  const us = new Set(); for (let i = 0; i < 96; i++) us.add(+(closed ? i / 96 : i / 95).toFixed(6)); for (let i = 0; i < sa.n && sa.n < 400; i++) us.add(+((sa.L[Math.min(i, sa.m)] / (sa.T || 1)) % (closed ? 1 : 2)).toFixed(6)); for (let i = 0; i < sb.n && sb.n < 400; i++) us.add(+(((sb.L[Math.min(i, sb.m)] / (sb.T || 1)) - off + (closed ? 1 : 0)) % (closed ? 1 : 2)).toFixed(6));
  const U = [...us].sort((x, y) => x - y), fa = new Float64Array(U.length * 2), fb = new Float64Array(U.length * 2); U.forEach((u, i) => { const x = sa.at(u), y = sb.at(closed ? u + off : u); fa[i * 2] = x[0]; fa[i * 2 + 1] = x[1]; fb[i * 2] = y[0]; fb[i * 2 + 1] = y[1]; }); return { fa, fb, c: closed };
}
function point(o, like, closed) { const f = new Float64Array(like.length); for (let i = 0; i < f.length; i += 2) { f[i] = o[0]; f[i + 1] = o[1]; } return { fa: f, fb: like, c: closed }; }
export function correspond(A, B) {
  let m = corr.get(A); if (!m) corr.set(A, m = new WeakMap()); let r = m.get(B); if (r) return r; r = [];
  if (A.length === B.length && A.every((c, i) => c.v && B[i].v && c.v.length === B[i].v.length && c.c === B[i].c)) r.direct = true;
  else { const a = classify(A), b = classify(B), oa = a.filter(x => !x.hole), ob = b.filter(x => !x.hole);
    for (const [x, y] of pair(oa, ob)) {
      if (x && y) { r.push(align(x, y)); for (const [h, g] of pair(x.kids, y.kids)) { if (h && g) r.push(align(h, g)); else if (h) { const q = point(h.o, h.p, true); r.push({ fa: q.fb, fb: q.fa, c: true }); } else r.push(point(g.o, g.p, true)); } }
      else { const z = x || y, near = (x ? ob : oa).slice().sort((p, q) => Math.hypot(p.o[0] - z.o[0], p.o[1] - z.o[1]) - Math.hypot(q.o[0] - z.o[0], q.o[1] - z.o[1]))[0]; const o = near ? near.o : z.o; for (const w of [z, ...z.kids]) { const q = point(o, w.p, w.closed); r.push(x ? { fa: q.fb, fb: q.fa, c: w.closed } : q); } }
    } }
  m.set(B, r); return r;
}
export function morphPath(A, B, u) {
  if (!A?.length) return u >= .5 ? B : A; if (!B?.length) return u >= .5 ? B : A; if (u === 0) return A; if (u === 1) return B; const r = correspond(A, B);
  if (r.direct) return A.map((c, i) => ({ c: c.c, v: c.v.map((q, j) => q.map((x, k) => x + (B[i].v[j][k] - x) * u)) }));
  return r.map(q => { const o = new Float64Array(q.fa.length); for (let i = 0; i < o.length; i++) o[i] = q.fa[i] + (q.fb[i] - q.fa[i]) * u; return { c: q.c, p: o }; });
}
export const cleanPath = v => (v || []).map(c => c.v ? c : { c: c.c, v: Array.from({ length: c.p.length / 2 }, (_, i) => [c.p[i * 2], c.p[i * 2 + 1], 0, 0, 0, 0]) });
// 常用图元
export function rectContour(x, y, w, h, r = 0) { r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2); const k = r * .5523; if (r <= 0) return { c: true, v: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => [...p, 0, 0, 0, 0]) }; return { c: true, v: [[x + r, y, -k, 0, 0, 0], [x + w - r, y, 0, 0, k, 0], [x + w, y + r, 0, -k, 0, 0], [x + w, y + h - r, 0, 0, 0, k], [x + w - r, y + h, k, 0, 0, 0], [x + r, y + h, 0, 0, -k, 0], [x, y + h - r, 0, k, 0, 0], [x, y + r, 0, 0, 0, -k]] }; }
export function ellipseContour(cx, cy, rx, ry) { const a = rx * .5523, b = ry * .5523; return { c: true, v: [[cx, cy - ry, -a, 0, a, 0], [cx + rx, cy, 0, -b, 0, b], [cx, cy + ry, a, 0, -a, 0], [cx - rx, cy, 0, b, 0, -b]] }; }
