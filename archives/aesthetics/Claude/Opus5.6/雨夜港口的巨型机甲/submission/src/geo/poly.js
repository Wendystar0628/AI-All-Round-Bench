// 二维多边形：圆角路径、布尔运算、偏移（基于 Clipper）
import C from '../../vendor/clipper.js';

const SC = 20000;
const toC = r => r.map(p => ({ X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }));
const fromC = r => r.map(p => [p.X / SC, p.Y / SC]);
const NZ = C.PolyFillType.pftNonZero, EO = C.PolyFillType.pftEvenOdd;

export const area = r => { let s = 0; for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const ccw = r => area(r) < 0 ? r.slice().reverse() : r;

/** 闭合路径：[x, y] 或 [x, y, r]（r = 圆角半径） */
export function path(pts) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] || 0;
    if (!r) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by); ax /= la; ay /= la; bx /= lb; by /= lb;
    const ang = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by)));
    if (ang > 3.05 || ang < 0.05) { out.push([p[0], p[1]]); continue; }
    const t = Math.min(r / Math.tan(ang / 2), la * 0.48, lb * 0.48), rr = t * Math.tan(ang / 2);
    const mx = ax + bx, my = ay + by, ml = Math.hypot(mx, my), k = rr / Math.sin(ang / 2);
    const cx = p[0] + mx / ml * k, cy = p[1] + my / ml * k;
    const s0 = Math.atan2(p[1] + ay * t - cy, p[0] + ax * t - cx); let s1 = Math.atan2(p[1] + by * t - cy, p[0] + bx * t - cx);
    while (s1 - s0 > Math.PI) s1 -= 2 * Math.PI; while (s1 - s0 < -Math.PI) s1 += 2 * Math.PI;
    const m = Math.max(2, Math.ceil(Math.abs(s1 - s0) / 0.32));
    for (let j = 0; j <= m; j++) { const s = s0 + (s1 - s0) * j / m; out.push([cx + rr * Math.cos(s), cy + rr * Math.sin(s)]); }
  }
  return out;
}
export const rect = (x0, y0, x1, y1, r = 0) => path([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]]);
export function rrect(cx, cy, w, h, r = 0, rotDeg = 0) {
  const c = Math.cos(rotDeg * Math.PI / 180), s = Math.sin(rotDeg * Math.PI / 180);
  return path([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]]).map(p => [cx + p[0] * c - p[1] * s, cy + p[0] * s + p[1] * c]);
}
export const circle = (cx, cy, r, n = 28) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * 6.2831853), cy + r * Math.sin(i / n * 6.2831853)]);

function run(type, subj, clip, subjFill, clipFill) {
  const c = new C.Clipper();
  const S = subj.map(toC).filter(p => p.length > 2), K = clip.map(toC).filter(p => p.length > 2);
  if (!S.length) return [];
  c.AddPaths(S, C.PolyType.ptSubject, true);
  if (K.length) c.AddPaths(K, C.PolyType.ptClip, true);
  const tree = new C.PolyTree();
  c.Execute(type, tree, subjFill, clipFill);
  return C.JS.PolyTreeToExPolygons(tree).map(e => ({ outer: ccw(clean(fromC(e.outer))), holes: e.holes.map(h => ccw(clean(fromC(h))).reverse()).filter(h => h.length > 2) })).filter(e => e.outer.length > 2 && Math.abs(area(e.outer)) > 2e-4);
}
/** 去掉重复点与几乎共线的点 */
export function clean(r, eps = 2e-3) {
  let q = [];
  for (const p of r) { const l = q[q.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > eps) q.push(p); }
  while (q.length > 2 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) <= eps) q.pop();
  const o = [];
  for (let i = 0, n = q.length; i < n; i++) {
    const a = q[(i + n - 1) % n], p = q[i], b = q[(i + 1) % n];
    const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    const cr = Math.abs(ux * vy - uy * vx), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (cr / l > 4e-4 || ux * vx + uy * vy < 0) o.push(p);
  }
  return o;
}
const flat = es => { const o = []; for (const e of es) { if (e.outer) { o.push(e.outer); o.push(...e.holes); } else o.push(e); } return o; };
/** a, b 可以是环的数组，也可以是 {outer, holes} 的数组 */
export const pInter = (a, b) => run(C.ClipType.ctIntersection, flat(a), flat(b), EO, NZ);
export const pDiff = (a, b) => run(C.ClipType.ctDifference, flat(a), flat(b), EO, NZ);
export const pUnion = a => run(C.ClipType.ctUnion, flat(a), [], NZ, NZ);
export function pOffset(a, d, round = false) {
  const co = new C.ClipperOffset(2.5, 0.01 * SC);
  co.AddPaths(flat(a).map(toC), round ? C.JoinType.jtRound : C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  const tree = new C.PolyTree(); co.Execute(tree, d * SC);
  return C.JS.PolyTreeToExPolygons(tree).map(e => ({ outer: ccw(clean(fromC(e.outer))), holes: e.holes.map(h => ccw(clean(fromC(h))).reverse()).filter(h => h.length > 2) })).filter(e => e.outer.length > 2);
}
export function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
export function distToRing(p, r) {
  let m = 1e9;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); if (d < m) m = d;
  }
  return m;
}
/** 沿折线按间距取点，返回 [x, y, 切向x, 切向y] */
export function along(line, sp, closed = false, start = 0.5) {
  const L = closed ? [...line, line[0]] : line; let tot = 0; const d = [];
  for (let i = 1; i < L.length; i++) { const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); d.push(l); tot += l; }
  const n = Math.max(1, Math.round(tot / sp)), st = tot / n, o = [];
  let s = st * start, acc = 0, i = 0;
  while (s < tot - 1e-6 && i < d.length) {
    while (i < d.length - 1 && acc + d[i] < s) acc += d[i++];
    const t = (s - acc) / (d[i] || 1), a = L[i], b = L[i + 1];
    o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / (d[i] || 1), (b[1] - a[1]) / (d[i] || 1)]); s += st;
  }
  return o;
}
