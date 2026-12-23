// 贝塞尔路径：{v:顶点, i:入切线(相对), o:出切线(相对), c:闭合}；形状 = 多个轮廓
const K = 0.5522847498;

export const clonePath = (p) => ({ v: p.v.map((q) => q.slice()), i: p.i.map((q) => q.slice()), o: p.o.map((q) => q.slice()), c: p.c });
export const makePath = (v, c = true, i, o) => ({ v, i: i || v.map(() => [0, 0]), o: o || v.map(() => [0, 0]), c });

export function rectPath(w, h, r = 0, cx = 0, cy = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  if (r < 0.01) return makePath([[x1, y0], [x1, y1], [x0, y1], [x0, y0]]);
  const k = r * K;
  const v = [[x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r], [x0 + r, y0], [x1 - r, y0]];
  const i = [[0, -k], [0, 0], [k, 0], [0, 0], [0, k], [0, 0], [-k, 0], [0, 0]];
  const o = [[0, 0], [0, k], [0, 0], [-k, 0], [0, 0], [0, -k], [0, 0], [k, 0]];
  return { v, i, o, c: true };
}
export function ellipsePath(w, h, cx = 0, cy = 0) {
  const rx = w / 2, ry = h / 2;
  return {
    v: [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]],
    i: [[-rx * K, 0], [0, -ry * K], [rx * K, 0], [0, ry * K]],
    o: [[rx * K, 0], [0, ry * K], [-rx * K, 0], [0, -ry * K]],
    c: true,
  };
}
export function polygonPath(n, r, cx = 0, cy = 0, rot = 0) {
  const v = [];
  for (let k = 0; k < n; k++) {
    const a = rot + (k / n) * Math.PI * 2 - Math.PI / 2;
    v.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return makePath(v);
}
export function starPath(n, r1, r2, cx = 0, cy = 0, rot = 0) {
  const v = [];
  for (let k = 0; k < n * 2; k++) {
    const a = rot + (k / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = k % 2 ? r2 : r1;
    v.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return makePath(v);
}

export function segments(p) {
  const n = p.v.length, out = [];
  const m = p.c ? n : n - 1;
  for (let a = 0; a < m; a++) {
    const b = (a + 1) % n;
    out.push([p.v[a], [p.v[a][0] + p.o[a][0], p.v[a][1] + p.o[a][1]], [p.v[b][0] + p.i[b][0], p.v[b][1] + p.i[b][1]], p.v[b]]);
  }
  return out;
}
export function bezPoint(s, u) {
  const m = 1 - u, a = m * m * m, b = 3 * m * m * u, c = 3 * m * u * u, d = u * u * u;
  return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]];
}
function flattenSeg(p0, p1, p2, p3, tol, out, depth) {
  const dx = p3[0] - p0[0], dy = p3[1] - p0[1];
  const d1 = Math.abs((p1[0] - p3[0]) * dy - (p1[1] - p3[1]) * dx);
  const d2 = Math.abs((p2[0] - p3[0]) * dy - (p2[1] - p3[1]) * dx);
  const len2 = dx * dx + dy * dy;
  const flat = (d1 + d2) * (d1 + d2) <= tol * tol * len2 * 4 && len2 > 0;
  const degenerate = len2 === 0 && Math.abs(p1[0] - p0[0]) + Math.abs(p1[1] - p0[1]) + Math.abs(p2[0] - p0[0]) + Math.abs(p2[1] - p0[1]) < tol;
  if (depth > 9 || flat || degenerate) { out.push(p3.slice()); return; }
  const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const a = m(p0, p1), b = m(p1, p2), c = m(p2, p3), d = m(a, b), e = m(b, c), f = m(d, e);
  flattenSeg(p0, a, d, f, tol, out, depth + 1);
  flattenSeg(f, e, c, p3, tol, out, depth + 1);
}
export function flattenPath(p, tol = 0.3) {
  if (!p.v.length) return { pts: [], closed: p.c };
  const pts = [p.v[0].slice()];
  for (const s of segments(p)) flattenSeg(s[0], s[1], s[2], s[3], tol, pts, 0);
  if (p.c && pts.length > 1) {
    const a = pts[0], b = pts[pts.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) pts.pop();
  }
  return { pts, closed: p.c };
}
export const flattenShape = (shape, tol) => shape.map((p) => flattenPath(p, tol)).filter((c) => c.pts.length > 1);

export function signedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function bbox(contours) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of contours) for (const p of c.pts || c) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0, cx: 0, cy: 0 };
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
export function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function pointInContours(x, y, contours) {
  let inside = false;
  for (const c of contours) if (pointInPoly(x, y, c.pts || c)) inside = !inside;
  return inside;
}
export function distToContours(x, y, contours) {
  let best = Infinity;
  for (const c of contours) {
    const pts = c.pts, n = pts.length, m = c.closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      let t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
    }
  }
  return best;
}
export function polyLength(c) {
  let L = 0;
  const n = c.pts.length, m = c.closed ? n : n - 1;
  for (let i = 0; i < m; i++) L += Math.hypot(c.pts[(i + 1) % n][0] - c.pts[i][0], c.pts[(i + 1) % n][1] - c.pts[i][1]);
  return L;
}
export function pointAtLength(c, s) {
  const n = c.pts.length, m = c.closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = c.pts[i], b = c.pts[(i + 1) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === m - 1) {
      const t = d > 0 ? Math.min(1, Math.max(0, s / d)) : 0;
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], tan: d > 0 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0] };
    }
    s -= d;
  }
  return { p: c.pts[0] ? c.pts[0].slice() : [0, 0], tan: [1, 0] };
}
// 按长度截取 [s0,s1]（s1 可超过总长并回绕，仅闭合路径）
function subPolyline(c, s0, s1) {
  const out = [];
  const n = c.pts.length, m = c.closed ? n : n - 1;
  const L = polyLength(c);
  let acc = 0;
  const wraps = c.closed && s1 > L + 1e-9 ? 2 : 1;
  for (let w = 0; w < wraps; w++) {
    for (let i = 0; i < m; i++) {
      const a = c.pts[i], b = c.pts[(i + 1) % n];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const e0 = acc, e1 = acc + d;
      acc = e1;
      if (d <= 0 || e1 <= s0 || e0 >= s1) continue;
      const t0 = Math.max(0, (s0 - e0) / d), t1 = Math.min(1, (s1 - e0) / d);
      const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      if (!out.length) out.push(p0);
      out.push(p1);
    }
  }
  return out;
}
// AE 修剪路径：start/end 百分比，offset 角度（360 = 一整圈）
export function trimContours(contours, start, end, offset, mode = 'simultaneous') {
  let s = Math.max(0, Math.min(100, start)) / 100, e = Math.max(0, Math.min(100, end)) / 100;
  if (s > e) [s, e] = [e, s];
  const off = (((offset / 360) % 1) + 1) % 1;
  if (e - s >= 1 - 1e-9) return contours;
  if (e - s <= 1e-9) return [];
  const out = [];
  if (mode === 'sequential') {
    const lens = contours.map(polyLength);
    const total = lens.reduce((a, b) => a + b, 0);
    let a0 = (s + off) * total, a1 = (e + off) * total;
    const ranges = a1 <= total ? [[a0, a1]] : a0 >= total ? [[a0 - total, a1 - total]] : [[a0, total], [0, a1 - total]];
    for (const [r0, r1] of ranges) {
      let acc = 0;
      contours.forEach((c, i) => {
        const lo = Math.max(r0 - acc, 0), hi = Math.min(r1 - acc, lens[i]);
        acc += lens[i];
        if (hi - lo > 1e-6) {
          if (lo <= 1e-6 && hi >= lens[i] - 1e-6) out.push(c);
          else out.push({ pts: subPolyline({ pts: c.pts, closed: c.closed }, lo, hi), closed: false });
        }
      });
    }
    return out;
  }
  for (const c of contours) {
    const L = polyLength(c);
    let a0 = (s + off) * L, a1 = (e + off) * L;
    if (a0 >= L) { a0 -= L; a1 -= L; }
    if (c.closed) out.push({ pts: subPolyline(c, a0, a1), closed: false });
    else if (a1 <= L) out.push({ pts: subPolyline(c, a0, a1), closed: false });
    else {
      out.push({ pts: subPolyline(c, a0, L), closed: false });
      out.push({ pts: subPolyline(c, 0, a1 - L), closed: false });
    }
  }
  return out.filter((c) => c.pts.length > 1);
}
// 均匀重采样（保留原顶点）
export function resamplePts(pts, closed, spacing) {
  const out = [];
  const n = pts.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(d / spacing));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  if (!closed && n) out.push(pts[n - 1].slice());
  return out;
}
export function cleanPts(pts, closed = true, eps = 0.35) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps) out.push(p);
  }
  if (closed && out.length > 2) {
    const a = out[0], b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps) out.pop();
  }
  return out;
}
export function polylineToPath(pts, closed) { return makePath(pts.map((p) => p.slice()), closed); }

// 圆角：对无切线的尖角顶点做倒圆
export function roundCorners(path, r) {
  if (r <= 0 || path.v.length < 3) return path;
  const n = path.v.length;
  const v = [], ii = [], oo = [];
  for (let k = 0; k < n; k++) {
    const p = path.v[k];
    const sharp = Math.abs(path.i[k][0]) + Math.abs(path.i[k][1]) + Math.abs(path.o[k][0]) + Math.abs(path.o[k][1]) < 0.01;
    if (!sharp || (!path.c && (k === 0 || k === n - 1))) { v.push(p.slice()); ii.push(path.i[k].slice()); oo.push(path.o[k].slice()); continue; }
    const a = path.v[(k - 1 + n) % n], b = path.v[(k + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ra = Math.min(r, da / 2), rb = Math.min(r, db / 2);
    const ua = [(a[0] - p[0]) / (da || 1), (a[1] - p[1]) / (da || 1)];
    const ub = [(b[0] - p[0]) / (db || 1), (b[1] - p[1]) / (db || 1)];
    v.push([p[0] + ua[0] * ra, p[1] + ua[1] * ra]); ii.push([0, 0]); oo.push([-ua[0] * ra * K, -ua[1] * ra * K]);
    v.push([p[0] + ub[0] * rb, p[1] + ub[1] * rb]); ii.push([-ub[0] * rb * K, -ub[1] * rb * K]); oo.push([0, 0]);
  }
  return { v, i: ii, o: oo, c: path.c };
}

// ---------- 路径形变 ----------
function centroid(p) {
  let x = 0, y = 0;
  for (const q of p.v) { x += q[0]; y += q[1]; }
  return [x / (p.v.length || 1), y / (p.v.length || 1)];
}
function nestingDepth(flat, idx) {
  const p = flat[idx].pts[0];
  if (!p) return 0;
  let d = 0;
  flat.forEach((c, j) => { if (j !== idx && c.pts.length > 2 && pointInPoly(p[0], p[1], c.pts)) d++; });
  return d;
}
function segLen(s) {
  let L = 0, prev = s[0];
  for (let k = 1; k <= 8; k++) { const q = bezPoint(s, k / 8); L += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
  return L;
}
function splitSegment(p, a, u) {
  const b = (a + 1) % p.v.length;
  const P0 = p.v[a], P1 = [P0[0] + p.o[a][0], P0[1] + p.o[a][1]], P3 = p.v[b], P2 = [P3[0] + p.i[b][0], P3[1] + p.i[b][1]];
  const L = (x, y) => [x[0] + (y[0] - x[0]) * u, x[1] + (y[1] - x[1]) * u];
  const Q0 = L(P0, P1), Q1 = L(P1, P2), Q2 = L(P2, P3), R0 = L(Q0, Q1), R1 = L(Q1, Q2), S = L(R0, R1);
  const sub = (x, y) => [x[0] - y[0], x[1] - y[1]];
  p.o[a] = sub(Q0, P0);
  p.i[b] = sub(Q2, P3);
  p.v.splice(a + 1, 0, S);
  p.i.splice(a + 1, 0, sub(R0, S));
  p.o.splice(a + 1, 0, sub(R1, S));
}
function subdivideTo(p, count) {
  p = clonePath(p);
  if (p.v.length === 1) {
    while (p.v.length < count) { p.v.push(p.v[0].slice()); p.i.push([0, 0]); p.o.push([0, 0]); }
    return p;
  }
  while (p.v.length < count) {
    const segs = segments(p);
    let best = 0, bl = -1;
    segs.forEach((s, k) => { const l = segLen(s); if (l > bl) { bl = l; best = k; } });
    splitSegment(p, best, 0.5);
  }
  return p;
}
function reversePath(p) {
  const n = p.v.length;
  const out = { v: [], i: [], o: [], c: p.c };
  for (let k = 0; k < n; k++) {
    const s = p.c ? (n - k) % n : n - 1 - k;
    out.v.push(p.v[s].slice()); out.i.push(p.o[s].slice()); out.o.push(p.i[s].slice());
  }
  return out;
}
function rotateStart(p, s) {
  const rot = (a) => a.slice(s).concat(a.slice(0, s));
  return { v: rot(p.v), i: rot(p.i), o: rot(p.o), c: p.c };
}
function degenerate(at, like) {
  return { v: like.v.map(() => at.slice()), i: like.v.map(() => [0, 0]), o: like.v.map(() => [0, 0]), c: like.c };
}
function prepareMorph(A, B) {
  const fa = A.map((p) => flattenPath(p, 1)), fb = B.map((p) => flattenPath(p, 1));
  const info = (shape, flat) => shape.map((p, i) => ({ p, hole: nestingDepth(flat, i) % 2 === 1, c: centroid(p), area: Math.abs(signedArea(flat[i].pts)) }));
  const ia = info(A, fa), ib = info(B, fb);
  const pairs = [];
  const usedB = new Set();
  // 外轮廓与孔洞分别配对，避免形变中内外互换
  for (const hole of [false, true]) {
    const as = ia.filter((x) => x.hole === hole).sort((x, y) => y.area - x.area);
    for (const a of as) {
      let best = null, bd = Infinity;
      for (const b of ib) {
        if (b.hole !== hole || usedB.has(b)) continue;
        const d = Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) + Math.abs(Math.sqrt(a.area) - Math.sqrt(b.area));
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { usedB.add(best); pairs.push([a.p, best.p]); } else pairs.push([a.p, degenerate(a.c, a.p)]);
    }
  }
  for (const b of ib) if (!usedB.has(b)) pairs.push([degenerate(b.c, b.p), b.p]);
  return pairs.map(([a, b]) => {
    const n = Math.max(a.v.length, b.v.length, 4);
    a = subdivideTo(a, n); b = subdivideTo(b, n);
    const areaA = signedArea(flattenPath(a, 1).pts), areaB = signedArea(flattenPath(b, 1).pts);
    if (a.c && b.c && areaA * areaB < 0) b = reversePath(b);
    if (a.c && b.c) {
      const ca = centroid(a), cb = centroid(b);
      let best = 0, bd = Infinity;
      for (let s = 0; s < n; s++) {
        let d = 0;
        for (let k = 0; k < n; k++) {
          const q = b.v[(k + s) % n];
          d += (a.v[k][0] - ca[0] - q[0] + cb[0]) ** 2 + (a.v[k][1] - ca[1] - q[1] + cb[1]) ** 2;
        }
        if (d < bd) { bd = d; best = s; }
      }
      b = rotateStart(b, best);
    }
    return [a, b];
  });
}
const morphCache = new WeakMap();
export function morphShapes(A, B, u) {
  if (!Array.isArray(A) || !Array.isArray(B)) return A;
  let m = morphCache.get(A);
  if (!m) morphCache.set(A, (m = new WeakMap()));
  let pairs = m.get(B);
  if (!pairs) m.set(B, (pairs = prepareMorph(A, B)));
  const mix = (p, q) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  return pairs.map(([a, b]) => ({ v: a.v.map((p, k) => mix(p, b.v[k])), i: a.i.map((p, k) => mix(p, b.i[k])), o: a.o.map((p, k) => mix(p, b.o[k])), c: a.c }));
}
