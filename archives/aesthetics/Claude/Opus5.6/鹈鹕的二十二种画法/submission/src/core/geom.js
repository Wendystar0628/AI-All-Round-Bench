// 路径几何：把点变成各种「线的性格」。
import { TAU, lerp, rng, clamp } from './math.js';
const f = n => Math.round(n * 100) / 100;

export function poly(pts, close = true) {
  let s = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
  for (let i = 1; i < pts.length; i++) s += 'L' + f(pts[i][0]) + ' ' + f(pts[i][1]);
  return close ? s + 'Z' : s;
}

/** Catmull-Rom 平滑曲线 */
export function smooth(pts, close = false, k = 1 / 6) {
  const n = pts.length;
  const at = i => (close ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
  let s = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
  const m = close ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    s += 'C' + f(p1[0] + (p2[0] - p0[0]) * k) + ' ' + f(p1[1] + (p2[1] - p0[1]) * k) + ' '
      + f(p2[0] - (p3[0] - p1[0]) * k) + ' ' + f(p2[1] - (p3[1] - p1[1]) * k) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
  }
  return close ? s + 'Z' : s;
}

/** 沿 Catmull-Rom 曲线取样 */
export function sample(pts, n = 24, close = false) {
  const m = pts.length, segs = close ? m : m - 1, out = [];
  const at = i => (close ? pts[((i % m) + m) % m] : pts[clamp(i, 0, m - 1)]);
  const total = close ? n : n - 1;
  for (let j = 0; j < n; j++) {
    const x = (j / total) * segs, i = Math.min(Math.floor(x), segs - 1), u = x - i;
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), u2 = u * u, u3 = u2 * u;
    const c = k => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3);
    out.push([c(0), c(1)]);
  }
  return out;
}

/** 折线上按弧长取点 */
export function along(pts, u) {
  let L = 0; const ls = [0];
  for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); ls.push(L); }
  const d = clamp(u) * L; let i = 1;
  while (i < pts.length - 1 && ls[i] < d) i++;
  const k = (d - ls[i - 1]) / (ls[i] - ls[i - 1] || 1), a = pts[i - 1], b = pts[i];
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), Math.atan2(b[1] - a[1], b[0] - a[0])];
}
export function lengthOf(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
/** 预先算好弧长表，供高频取点 */
export function track(pts, n = 200, close = false) {
  const s = sample(pts, n, close); if (close) s.push(s[0]);
  const ls = [0]; let L = 0;
  for (let i = 1; i < s.length; i++) { L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); ls.push(L); }
  return {
    len: L, pts: s,
    at(d) {
      if (close) d = ((d % L) + L) % L;
      if (d <= 0) { const a = s[0], b = s[1], th = Math.atan2(b[1] - a[1], b[0] - a[0]); return [a[0] + Math.cos(th) * d, a[1] + Math.sin(th) * d, th]; }
      if (d >= L) { const a = s[s.length - 2], b = s[s.length - 1], th = Math.atan2(b[1] - a[1], b[0] - a[0]); return [b[0] + Math.cos(th) * (d - L), b[1] + Math.sin(th) * (d - L), th]; }
      let lo = 0, hi = ls.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ls[m] <= d) lo = m; else hi = m; }
      const k = (d - ls[lo]) / (ls[hi] - ls[lo] || 1), a = s[lo], b = s[hi];
      return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), Math.atan2(b[1] - a[1], b[0] - a[0])];
    },
  };
}

const widthAt = (w, u) => {
  if (typeof w === 'function') return w(u);
  if (typeof w === 'number') return w;
  const x = u * (w.length - 1), i = Math.min(Math.floor(x), w.length - 2), k = x - i, s = k * k * (3 - 2 * k);
  return lerp(w[i], w[i + 1], s);
};
/** 变宽笔画：返回闭合轮廓。w 是全宽，可以是数字、数组或 u=>宽 */
export function brush(pts, w = 10, { n = 14, raw = false, sharp = false } = {}) {
  const s = raw ? pts : sample(pts, n), m = s.length, L = [], R = [];
  for (let i = 0; i < m; i++) {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(m - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const h = widthAt(w, i / (m - 1)) / 2;
    L.push([s[i][0] + dy * h, s[i][1] - dx * h]); R.push([s[i][0] - dy * h, s[i][1] + dx * h]);
  }
  if (sharp) return poly(L.concat(R.reverse()));
  const w0 = widthAt(w, 0) / 2, w1 = widthAt(w, 1) / 2;
  const A = smooth(L), Bp = R.reverse(), B = smooth(Bp);
  const c1 = w1 > 0.6 ? `A${f(w1)} ${f(w1)} 0 0 1 ${f(Bp[0][0])} ${f(Bp[0][1])}` : `L${f(Bp[0][0])} ${f(Bp[0][1])}`;
  const c0 = w0 > 0.6 ? `A${f(w0)} ${f(w0)} 0 0 1 ${f(L[0][0])} ${f(L[0][1])}Z` : 'Z';
  return A + c1 + B.slice(B.indexOf('C')) + c0;
}

export const circ = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0Z`;
export const oval = (x, y, a, b) => `M${f(x - a)} ${f(y)}a${f(a)} ${f(b)} 0 1 1 ${f(2 * a)} 0a${f(a)} ${f(b)} 0 1 1 ${f(-2 * a)} 0Z`;
export const rectp = (x, y, w, h) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
export function rrect(x, y, w, h, r = 8) {
  r = Math.min(r, w / 2, h / 2);
  return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${f(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${f(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${f(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
}
export function arc(x, y, r, a0, a1, ry = r) {
  const big = Math.abs(a1 - a0) > Math.PI ? 1 : 0, sw = a1 > a0 ? 1 : 0;
  return `M${f(x + Math.cos(a0) * r)} ${f(y + Math.sin(a0) * ry)}A${f(r)} ${f(ry)} 0 ${big} ${sw} ${f(x + Math.cos(a1) * r)} ${f(y + Math.sin(a1) * ry)}`;
}
export function star(x, y, R, r, n = 5, rot = -Math.PI / 2) {
  const p = [];
  for (let i = 0; i < n * 2; i++) { const a = rot + (i * Math.PI) / n, q = i % 2 ? r : R; p.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
  return poly(p);
}
export function burst(x, y, R, r, n = 14, seed = 1, j = 0.25, sy = 1) {
  const g = rng(seed), p = [];
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n + g.f(-0.1, 0.1), q = (i % 2 ? r : R) * g.f(1 - j, 1 + j * 0.4); p.push([x + Math.cos(a) * q, y + Math.sin(a) * q * sy]); }
  return poly(p);
}
export function rays(x, y, R, n = 24, a0 = 0, duty = 0.5, r0 = 0) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU, b = a + (TAU / n) * duty;
    if (r0) s += poly([[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * R, y + Math.sin(a) * R], [x + Math.cos(b) * R, y + Math.sin(b) * R], [x + Math.cos(b) * r0, y + Math.sin(b) * r0]]);
    else s += poly([[x, y], [x + Math.cos(a) * R, y + Math.sin(a) * R], [x + Math.cos(b) * R, y + Math.sin(b) * R]]);
  }
  return s;
}
export function spokes(x, y, r, n, a = 0, r0 = 0) {
  let s = '';
  for (let i = 0; i < n; i++) { const b = a + (i / n) * TAU; s += `M${f(x + Math.cos(b) * r0)} ${f(y + Math.sin(b) * r0)}L${f(x + Math.cos(b) * r)} ${f(y + Math.sin(b) * r)}`; }
  return s;
}
export function gear(x, y, r, n = 16, h = 6, a = 0) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const b = a + (i / n) * TAU, w = TAU / n;
    for (const [k, q] of [[0, r], [0.25, r + h], [0.5, r + h], [0.75, r]]) p.push([x + Math.cos(b + w * k) * q, y + Math.sin(b + w * k) * q]);
  }
  return poly(p);
}
/** 不规则团块 */
export function blob(x, y, rx, ry = rx, { n = 10, j = 0.12, seed = 1, rot = 0 } = {}) {
  const g = rng(seed), p = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, q = 1 + g.f(-j, j), X = Math.cos(a) * rx * q, Y = Math.sin(a) * ry * q;
    p.push([x + X * Math.cos(rot) - Y * Math.sin(rot), y + X * Math.sin(rot) + Y * Math.cos(rot)]);
  }
  return smooth(p, true);
}
/** 撕纸边：沿多边形边细分并抖动 */
export function torn(pts, stepLen = 14, amp = 5, seed = 1, close = true) {
  const g = rng(seed), out = [], n = pts.length, m = close ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / stepLen));
    const nx = -(b[1] - a[1]) / (L || 1), ny = (b[0] - a[0]) / (L || 1);
    for (let j = 0; j < k; j++) {
      const u = (j + (j ? g.f(-0.35, 0.35) : 0)) / k, o = j ? g.f(-amp, amp) * (g() < 0.12 ? 1.8 : 1) : 0;
      out.push([lerp(a[0], b[0], u) + nx * o, lerp(a[1], b[1], u) + ny * o]);
    }
  }
  if (!close) out.push(pts[n - 1]);
  return out;
}
/** 锯齿线 */
export function zigzag(x0, y0, x1, y1, n, amp) {
  const L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L, ny = (x1 - x0) / L, p = [];
  for (let i = 0; i <= n; i++) { const u = i / n, o = i === 0 || i === n ? 0 : i % 2 ? amp : -amp; p.push([lerp(x0, x1, u) + nx * o, lerp(y0, y1, u) + ny * o]); }
  return p;
}
export function xf(pts, { x = 0, y = 0, s = 1, sx = s, sy = s, r = 0 } = {}) {
  const c = Math.cos(r), d = Math.sin(r);
  return pts.map(p => [x + p[0] * sx * c - p[1] * sy * d, y + p[0] * sx * d + p[1] * sy * c]);
}
/** 邮票齿孔外形：宽 w 高 h，孔半径 r，孔距约 p */
export function perforated(x, y, w, h, r = 10, p = 28) {
  const nx = Math.round(w / p), ny = Math.round(h / p), px = w / nx, py = h / ny;
  let s = `M${f(x)} ${f(y)}`;
  const run = (dx, dy, n, q) => { const g = q / 2 - r; for (let i = 0; i < n; i++) s += `l${f(dx * g)} ${f(dy * g)}a${r} ${r} 0 0 0 ${f(dx * 2 * r)} ${f(dy * 2 * r)}l${f(dx * g)} ${f(dy * g)}`; };
  run(1, 0, nx, px); run(0, 1, ny, py); run(-1, 0, nx, px); run(0, -1, ny, py);
  return s + 'Z';
}
/** 像素精灵：字符画 → 每种颜色一条合并路径 */
export function pixels(rows, pal, px = 1, ox = 0, oy = 0) {
  const by = {};
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x]; let e = x + 1;
      while (e < row.length && row[e] === c) e++;
      if (pal[c]) (by[c] ||= []).push(`M${ox + x * px} ${oy + y * px}h${(e - x) * px}v${px}h${-(e - x) * px}Z`);
      x = e;
    }
  });
  return Object.entries(by).map(([c, d]) => `<path fill="${pal[c]}" d="${d.join('')}"/>`).join('');
}

/** 半调网点：把 (x0,y0,w,h) 区域按 pitch 旋转网格布点，fn(u,v,x,y)->半径 */
export function halftone(x0, y0, w, h, pitch, fn, ang = Math.PI / 6, shape = 'dot') {
  const c = Math.cos(ang), s = Math.sin(ang), cx = x0 + w / 2, cy = y0 + h / 2, R = Math.hypot(w, h) / 2 + pitch;
  const n = Math.ceil(R / pitch); let o = '';
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const a = i * pitch, b = j * pitch, x = cx + a * c - b * s, y = cy + a * s + b * c;
    if (x < x0 - pitch || x > x0 + w + pitch || y < y0 - pitch || y > y0 + h + pitch) continue;
    const r = fn((x - x0) / w, (y - y0) / h, x, y);
    if (r < 0.35) continue;
    if (shape === 'dot') o += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    else o += `M${f(x - r)} ${f(y - r)}h${f(2 * r)}v${f(2 * r)}h${f(-2 * r)}Z`;
  }
  return o;
}
/** 平行影线 */
export function hatch(x0, y0, w, h, gap, ang = 0, jitter = 0, seed = 1) {
  const g = rng(seed), c = Math.cos(ang), s = Math.sin(ang), cx = x0 + w / 2, cy = y0 + h / 2, R = Math.hypot(w, h) / 2, n = Math.ceil(R / gap); let o = '';
  for (let i = -n; i <= n; i++) { const b = i * gap + g.f(-jitter, jitter); o += `M${f(cx - R * c - b * s)} ${f(cy - R * s + b * c)}L${f(cx + R * c - b * s)} ${f(cy + R * s + b * c)}`; }
  return o;
}
