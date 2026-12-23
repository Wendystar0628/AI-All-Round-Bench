// 建筑构件库：旋转体、线脚扫掠、拱与窗、屋顶、台阶、栏杆、柱、穹顶。全部以米为单位。
import { PI, TAU, clamp, lerp, sub, cross, norm, len, add, mul, mad, dot, mix3, pathSampler } from './util.js';
import { L, T, RY, RX, RZ, S, chain, mulM, basis, alignY } from './builder.js';

// ---------------------------------------------------------------- 旋转体
/** prof: [[r, y], ...] 自下而上；crease 以上的折角自动变硬边 */
export function lathe(g, prof, seg = 16, o = {}) {
  const { cx = 0, cz = 0, a0 = 0, a1 = TAU, crease = 0.55, rRef, flute = null, uScale = 1 } = o;
  const n = prof.length; let R = rRef || 0; if (!R) for (const p of prof) R = Math.max(R, p[0]);
  const N = [], vs = [0];
  for (let i = 0; i < n - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1e-6; N.push([dy / l, -dr / l]); vs.push(vs[i] + l); }
  const pn = (i, j) => { // 段 i 在端点 j 的法线
    const k = j === 0 ? i - 1 : i + 1; const a = N[i]; if (k < 0 || k >= N.length) return a;
    const b = N[k], d = a[0] * b[0] + a[1] * b[1]; if (Math.acos(clamp(d, -1, 1)) > crease) return a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l];
  };
  const cs = [], sn = [], fl = [];
  for (let j = 0; j <= seg; j++) { const a = a0 + (a1 - a0) * j / seg; cs.push(Math.cos(a)); sn.push(Math.sin(a)); fl.push(flute ? flute(a) : 1); }
  for (let i = 0; i < n - 1; i++) {
    const p = prof[i], q = prof[i + 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) continue;
    const na = pn(i, 0), nb = pn(i, 1); let pa = -1, pb = -1;
    for (let j = 0; j <= seg; j++) {
      const u = (a0 + (a1 - a0) * j / seg) * R * uScale, s = sn[j], c = cs[j], f = fl[j];
      const a = g.v(cx + s * p[0] * f, p[1], cz + c * p[0] * f, s * na[0], na[1], c * na[0], u, vs[i]);
      const b = g.v(cx + s * q[0] * f, q[1], cz + c * q[0] * f, s * nb[0], nb[1], c * nb[0], u, vs[i + 1]);
      if (j) { if (p[0] < 1e-5) g.cur.tri(pa, b, pb); else if (q[0] < 1e-5) g.cur.tri(pa, a, b); else g.cur.quad(pa, a, b, pb); }
      pa = a; pb = b;
    }
  }
}
/** 圆盘 / 圆环面 */
export function disc(g, r0, r1, y, seg = 24, cx = 0, cz = 0, a0 = 0, a1 = TAU) {
  let p = -1, q = -1;
  for (let j = 0; j <= seg; j++) {
    const a = a0 + (a1 - a0) * j / seg, s = Math.sin(a), c = Math.cos(a);
    const A = g.v(cx + s * r0, y, cz + c * r0, 0, 1, 0, cx + s * r0, cz + c * r0), B = g.v(cx + s * r1, y, cz + c * r1, 0, 1, 0, cx + s * r1, cz + c * r1);
    if (j) { if (r0 < 1e-5) g.cur.tri(p, q, B); else g.cur.quad(p, q, B, A); }
    p = A; q = B;
  }
}

// ---------------------------------------------------------------- 多边形
function ear(pts) { // 简单多边形剪耳，返回三角形索引
  const n = pts.length, id = []; let ar = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; }
  for (let i = 0; i < n; i++) id.push(ar > 0 ? i : n - 1 - i);
  const out = [], C = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (id.length > 3 && guard++ < 4000) {
    let ok = false;
    for (let i = 0; i < id.length; i++) {
      const i0 = id[(i + id.length - 1) % id.length], i1 = id[i], i2 = id[(i + 1) % id.length], a = pts[i0], b = pts[i1], c = pts[i2];
      if (C(a, b, c) <= 1e-9) continue;
      let inside = false;
      for (const k of id) { if (k === i0 || k === i1 || k === i2) continue; const p = pts[k]; if (C(a, b, p) >= -1e-9 && C(b, c, p) >= -1e-9 && C(c, a, p) >= -1e-9) { inside = true; break; } }
      if (inside) continue;
      out.push(i0, i1, i2); id.splice(i, 1); ok = true; break;
    }
    if (!ok) break;
  }
  if (id.length === 3) out.push(id[0], id[1], id[2]);
  return out;
}
/** 水平多边形面，pts: [[x, z], ...] */
export function polyH(g, pts, y) {
  const b = pts.map(p => g.v(p[0], y, p[1], 0, 1, 0, p[0], p[1])); const t = ear(pts);
  for (let i = 0; i < t.length; i += 3) g.cur.tri(b[t[i]], b[t[i + 1]], b[t[i + 2]]);
}
/** 竖直多边形面（XY 平面，z 固定），pts: [[x, y], ...] */
export function polyV(g, pts, z, uv = null) {
  const b = pts.map(p => uv ? g.v(p[0], p[1], z, 0, 0, 1, uv(p)[0], uv(p)[1]) : g.v(p[0], p[1], z, 0, 0, 1, p[0], p[1])); const t = ear(pts);
  for (let i = 0; i < t.length; i += 3) g.cur.tri(b[t[i]], b[t[i + 1]], b[t[i + 2]]);
}
/** 柱体：pts 为 [x, z] 轮廓 */
export function prism(g, pts, y0, y1, o = {}) {
  const { top = true, bottom = false, sides = true } = o; let u = 0;
  if (sides) for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    g.quadUV([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [u, y0], [u + l, y0], [u + l, y1], [u, y1]); u += l;
  }
  if (top) polyH(g, pts, y1); if (bottom) polyH(g, pts, y0);
}
/** XY 平面的板：正反面 + 侧边 */
export function slabV(g, pts, z0, z1) {
  polyV(g, pts, z1); polyV(g, pts, z0);
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; g.q(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z1); }
}
export const ngon = (n, r, a0 = 0, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + TAU * i / n; return [cx + Math.sin(a) * r, cz + Math.cos(a) * r]; });

// ---------------------------------------------------------------- 扫掠
/** 矩形路径，线脚朝外 */
export const rectPath = (x0, z0, x1, z1, y = 0) => [[x1, y, z1], [x0, y, z1], [x0, y, z0], [x1, y, z0]];
/** 圆（弧）路径，线脚朝外；a 从 +z 向 +x */
export function circPath(R, y = 0, n = 32, a0 = 0, a1 = TAU, cx = 0, cz = 0) {
  const full = Math.abs(a1 - a0) > TAU - 1e-6, out = []; const m = full ? n - 1 : n;
  for (let i = 0; i <= m; i++) { const a = a1 - (a1 - a0) * i / n; out.push([cx + Math.sin(a) * R, y, cz + Math.cos(a) * R]); }
  return out;
}
/** 水平线脚扫掠。prof: [[外, 上], ...]；行进方向右侧为外（见 rectPath） */
export function sweep(g, prof, path, o = {}) {
  const { closed = false, smoothPath = false, caps = false, side = 1, uv0 = 0 } = o, n = path.length, m = closed ? n : n - 1;
  const sn = []; const sl = [];
  for (let i = 0; i < m; i++) { const a = path[i], b = path[(i + 1) % n]; let x = b[0] - a[0], z = b[2] - a[2]; const l = Math.hypot(x, z) || 1e-6; sn.push([z / l * side, -x / l * side]); sl.push(Math.hypot(l, b[1] - a[1])); }
  const mi = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? sn[(i + n - 1) % n] : sn[Math.max(0, i - 1)], b = closed ? sn[i] : sn[Math.min(m - 1, i)];
    const d = Math.max(0.25, 1 + a[0] * b[0] + a[1] * b[1]); mi.push([(a[0] + b[0]) / d, (a[1] + b[1]) / d]);
  }
  const pl = [0]; for (let j = 1; j < prof.length; j++) pl.push(pl[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  let u = uv0;
  for (let i = 0; i < m; i++) {
    const k = (i + 1) % n, A = path[i], B = path[k], ma = mi[i], mb = mi[k], nn = sn[i];
    const na = smoothPath ? norm([ma[0], 0, ma[1]]) : [nn[0], 0, nn[1]], nb = smoothPath ? norm([mb[0], 0, mb[1]]) : na;
    for (let j = 0; j < prof.length - 1; j++) {
      const p = prof[j], q = prof[j + 1], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      const no = dy / l, nu = -dx / l;
      const a = g.v(A[0] + ma[0] * p[0], A[1] + p[1], A[2] + ma[1] * p[0], na[0] * no, nu, na[2] * no, u, pl[j]);
      const b = g.v(B[0] + mb[0] * p[0], B[1] + p[1], B[2] + mb[1] * p[0], nb[0] * no, nu, nb[2] * no, u + sl[i], pl[j]);
      const c = g.v(B[0] + mb[0] * q[0], B[1] + q[1], B[2] + mb[1] * q[0], nb[0] * no, nu, nb[2] * no, u + sl[i], pl[j + 1]);
      const d = g.v(A[0] + ma[0] * q[0], A[1] + q[1], A[2] + ma[1] * q[0], na[0] * no, nu, na[2] * no, u, pl[j + 1]);
      g.cur.quad(a, b, c, d);
    }
    u += sl[i];
  }
  if (caps && !closed) for (const e of [0, n - 1]) {
    const A = path[e], w = mi[e]; const P = prof.map(p => [A[0] + w[0] * p[0], A[1] + p[1], A[2] + w[1] * p[0]]);
    for (let j = 1; j < P.length - 1; j++) g.tri(P[0], P[j], P[j + 1]);
  }
}
/** 空间管：绳、根、藤、枝。r 为常数或 t∈[0,1] 的函数 */
export function tube(g, pts, r, seg = 6, o = {}) {
  const { cap = true, vScale = 1, closed = false, flat = 1 } = o, n = pts.length, R = typeof r === 'function' ? r : () => r;
  let tprev = null, x = null; let v = 0; let prev = null;
  const tan = i => norm(sub(pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)]));
  const cnt = closed ? n + 1 : n;
  for (let ii = 0; ii < cnt; ii++) {
    const i = ii % n, t = tan(i);
    if (!x) { const ref = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; x = norm(cross(ref, t)); }
    else { x = norm(sub(x, mul(t, dot(x, t)))); }
    const y = cross(t, x), rad = R(ii / (cnt - 1)), p = pts[i]; if (ii) v += len(sub(p, pts[(i + n - 1) % n]));
    const row = [];
    for (let j = 0; j <= seg; j++) { const a = TAU * j / seg, c = Math.cos(a), s = Math.sin(a) * flat; const nx = x[0] * c + y[0] * s, ny = x[1] * c + y[1] * s, nz = x[2] * c + y[2] * s; row.push(g.v(p[0] + nx * rad, p[1] + ny * rad, p[2] + nz * rad, nx, ny, nz, j / seg * TAU * rad, v * vScale)); }
    if (prev) for (let j = 0; j < seg; j++) g.cur.quad(prev[j], prev[j + 1], row[j + 1], row[j]);
    if (cap && !closed && (ii === 0 || ii === n - 1) && rad > 0.004) { const c = g.v(p[0], p[1], p[2], t[0], t[1], t[2], 0, 0); for (let j = 0; j < seg; j++) g.cur.tri(c, row[j], row[j + 1]); }
    prev = row; tprev = t;
  }
}
/** 悬链线（抛物线近似）采样 */
export const sag = (a, b, drop, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = mix3(a, b, t); p[1] -= drop * 4 * t * (1 - t); return p; });
/** 两点之间的方木 */
export function beam(g, a, b, w, h = w, roll = 0) {
  const d = sub(b, a), l = len(d); if (l < 1e-5) return;
  g.with(alignY(d, a, roll), () => { const o = g.uvRot; g.uvRot = false; g.box(-w / 2, 0, -h / 2, w / 2, l, h / 2); g.uvRot = o; });
}
export function rod(g, a, b, r, seg = 6) { tube(g, [a, b], r, seg); }

// ---------------------------------------------------------------- 拱
/** 拱线：从左起拱点 (-w/2, 0) 到右起拱点。type: round / pointed / seg / flat / ogee */
export function arc(type, w, n = 10, k = 1) {
  const h = w / 2, out = [];
  if (type === 'flat') return [[-h, 0], [h, 0]];
  if (type === 'round') { for (let i = 0; i <= n; i++) { const a = PI - PI * i / n; out.push([Math.cos(a) * h, Math.sin(a) * h]); } return out; }
  if (type === 'seg') { const r = (h * h + k * k) / (2 * k), cy = k - r, a = Math.asin(h / r); for (let i = 0; i <= n; i++) { const t = -a + 2 * a * i / n; out.push([Math.sin(t) * r, cy + Math.cos(t) * r]); } return out; }
  // 尖拱：半径 R = k*w
  const R = Math.max(0.5001, k) * w, cx = -h + R, am = Math.acos(clamp(cx / R, -1, 1)), m = Math.max(2, Math.ceil(n / 2));
  for (let i = 0; i <= m; i++) { const a = PI - (PI - (PI - am)) * i / m; out.push([cx + Math.cos(a) * R, Math.sin(a) * R]); }
  for (let i = m - 1; i >= 0; i--) out.push([-out[i][0], out[i][1]]);
  return out;
}
export const archRise = (type, w, k = 1) => type === 'flat' ? 0 : type === 'round' ? w / 2 : type === 'seg' ? k : Math.sqrt((k * w) ** 2 - (k * w - w / 2) ** 2);
/** XY 平面内沿二维折线的条带；prof: [[法向偏移, z], ...]，法向为行进方向左侧 */
export function ribbon(g, pts, prof, o = {}) {
  const { closed = false, x = 0, y = 0, caps = false } = o, n = pts.length, m = closed ? n : n - 1, sn = [], sl = [];
  for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6; sn.push([-dy / l, dx / l]); sl.push(l); }
  const mi = []; for (let i = 0; i < n; i++) { const a = closed ? sn[(i + n - 1) % n] : sn[Math.max(0, i - 1)], b = closed ? sn[i] : sn[Math.min(m - 1, i)]; const d = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); mi.push([(a[0] + b[0]) / d, (a[1] + b[1]) / d]); }
  const pl = [0]; for (let j = 1; j < prof.length; j++) pl.push(pl[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  let u = 0;
  for (let i = 0; i < m; i++) {
    const k = (i + 1) % n, A = pts[i], B = pts[k], a = mi[i], b = mi[k], la = Math.hypot(a[0], a[1]) || 1, lb = Math.hypot(b[0], b[1]) || 1;
    for (let j = 0; j < prof.length - 1; j++) {
      const p = prof[j], q = prof[j + 1], dn = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dn, dz); if (l < 1e-6) continue;
      const cn = -dz / l, cz = dn / l;
      const v0 = g.v(x + A[0] + a[0] * p[0], y + A[1] + a[1] * p[0], p[1], a[0] / la * cn, a[1] / la * cn, cz, u, pl[j]);
      const v1 = g.v(x + B[0] + b[0] * p[0], y + B[1] + b[1] * p[0], p[1], b[0] / lb * cn, b[1] / lb * cn, cz, u + sl[i], pl[j]);
      const v2 = g.v(x + B[0] + b[0] * q[0], y + B[1] + b[1] * q[0], q[1], b[0] / lb * cn, b[1] / lb * cn, cz, u + sl[i], pl[j + 1]);
      const v3 = g.v(x + A[0] + a[0] * q[0], y + A[1] + a[1] * q[0], q[1], a[0] / la * cn, a[1] / la * cn, cz, u, pl[j + 1]);
      g.cur.quad(v0, v1, v2, v3);
    }
    u += sl[i];
  }
  if (caps && !closed) for (const e of [0, n - 1]) { const A = pts[e], a = mi[e]; const P = prof.map(p => [x + A[0] + a[0] * p[0], y + A[1] + a[1] * p[0], p[1]]); for (let j = 1; j < P.length - 1; j++) g.tri(P[0], P[j], P[j + 1]); }
}
/** 矩形截面的石条（中心线 pts，宽 w，z 从 z0 到 z1，前缘倒角） */
export function bar(g, pts, w, z0, z1, o = {}) {
  const h = w / 2, b = Math.min(h * 0.55, Math.abs(z1 - z0) * 0.4);
  ribbon(g, pts, [[-h, z0], [-h, z1 - b], [-h + b, z1], [h - b, z1], [h, z1 - b], [h, z0]], o);
}
export const circle2 = (r, n = 24, cx = 0, cy = 0, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 - TAU * i / n; return [cx + Math.sin(a) * -r, cy + Math.cos(a) * r]; });

/**
 * 带洞口的墙面：XY 平面，正面在 z，朝 +z。
 * ops: [{x, w, y0(窗台), ys(起拱), type, k, reveal}]，同一段墙内 x 不重叠
 */
export function panel(g, x0, x1, y0, y1, ops = [], o = {}) {
  const { z = 0, reveal = 0.4, maxW = 1e9, n = 10, sill = true } = o;
  const face = (a, b, ya, yb, yc = ya, yd = yb) => { // 四边形条：左 (ya..yb) 右 (yc..yd)
    if (yb - ya < 1e-4 && yd - yc < 1e-4) return;
    const k = Math.max(1, Math.ceil((b - a) / maxW));
    for (let i = 0; i < k; i++) { const s = i / k, t = (i + 1) / k; g.q(lerp(a, b, s), lerp(ya, yc, s), z, lerp(a, b, t), lerp(ya, yc, t), z, lerp(a, b, t), lerp(yb, yd, t), z, lerp(a, b, s), lerp(yb, yd, s), z); }
  };
  ops = [...ops].sort((a, b) => a.x - b.x); let cx = x0;
  for (const p of ops) {
    const l = p.x - p.w / 2, r = p.x + p.w / 2, a = arc(p.type || 'round', p.w, p.n || n, p.k || (p.type === 'seg' ? p.w * 0.2 : 1)), d = p.reveal ?? reveal, ys = p.ys, zb = z - d;
    if (l > cx + 1e-4) face(cx, l, y0, y1); cx = r;
    if (p.y0 > y0 + 1e-4) face(l, r, y0, p.y0);
    for (let i = 0; i < a.length - 1; i++) { const A = a[i], B = a[i + 1]; face(p.x + A[0], p.x + B[0], Math.min(y1, ys + A[1]), y1, Math.min(y1, ys + B[1]), y1); g.q(p.x + A[0], ys + A[1], z, p.x + B[0], ys + B[1], z, p.x + B[0], ys + B[1], zb, p.x + A[0], ys + A[1], zb); }
    g.q(l, p.y0, z, l, ys, z, l, ys, zb, l, p.y0, zb); g.q(r, ys, z, r, p.y0, z, r, p.y0, zb, r, ys, zb);
    if (sill) g.q(l, p.y0, z, r, p.y0, z, r, p.y0, zb, l, p.y0, zb);
  }
  if (cx < x1 - 1e-4) face(cx, x1, y0, y1);
}
/** 洞口轮廓（含竖边）的折线，从左下到右下 */
export const openLine = (w, y0, ys, type = 'round', k = 1, n = 12) => { const a = arc(type, w, n, k); return [[-w / 2, y0], ...a.map(p => [p[0], ys + p[1]]), [w / 2, y0]]; };
/** 洞口多边形 */
export const openPoly = openLine;
/** 拱圈线脚：贴在洞口外缘 */
export function archivolt(g, x, y0, ys, w, type, k, prof, o = {}) { const p = o.jambs === false ? arc(type, w, o.n || 14, k).map(q => [q[0], ys + q[1]]) : openLine(w, y0, ys, type, k, o.n || 14); ribbon(g, p, prof, { x, y: 0 }); }
/** 拱石：一块块楔形石，略有凹凸 */
export function voussoirs(g, x, ys, w, type, k, depth, z0, z1, count, o = {}) {
  const dense = arc(type, w, count * 4, k), s = [0]; for (let i = 1; i < dense.length; i++) s.push(s[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const Ls = s[s.length - 1], P = d => { let i = 0; while (i < s.length - 2 && s[i + 1] < d) i++; const f = (d - s[i]) / (s[i + 1] - s[i] || 1), a = dense[i], b = dense[i + 1]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), -dy / l, dx / l]; };
  const gap = o.gap ?? 0.02, rnd = o.rnd || (() => 0.5);
  for (let i = 0; i < count; i++) {
    const a = P(Ls * i / count + gap), b = P(Ls * (i + 1) / count - gap), key = o.key && i === (count - 1) / 2 ? 0.25 : 0, D = depth * (1 + key), e = (rnd() - 0.5) * 0.05 + key * 0.3, zz = z1 + e, c = Math.min(0.05, D * 0.12);
    const q = [[x + a[0], ys + a[1]], [x + b[0], ys + b[1]], [x + b[0] + b[2] * D, ys + b[1] + b[3] * D], [x + a[0] + a[2] * D, ys + a[1] + a[3] * D]], m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], r = q.map(p => { const vx = m[0] - p[0], vy = m[1] - p[1], l = Math.hypot(vx, vy); return [p[0] + vx / l * c, p[1] + vy / l * c]; });
    g.quad([...r[0], zz], [...r[1], zz], [...r[2], zz], [...r[3], zz]);
    for (let j = 0; j < 4; j++) { const h = (j + 1) % 4; g.quad([...q[j], zz - c], [...q[h], zz - c], [...r[h], zz], [...r[j], zz]); g.quad([...q[j], z0], [...q[h], z0], [...q[h], zz - c], [...q[j], zz - c]); }
  }
}

// ---------------------------------------------------------------- 窗
/** 哥特窗：玻璃 + 窗棂 + 顶部花饰。在洞口平面 z 内 */
export function gothicWindow(g, x, y0, ys, w, o = {}) {
  const { k = 1, z = -0.35, lights = 2, stone = 1, glow = 0.12, tint = 1, type = 'pointed', bars = true, glass = L.STAINED, frame = 0.12, det = false } = o;
  const P = openPoly(w, y0, ys, type, k, 14); g.mat(glass, tint, 0, glow); g.uo = x * 0.37 + y0 * 0.11; polyV(g, P.map(p => [p[0] + x, p[1]]), z - 0.06); g.uo = 0;
  g.mat(L.STONE, stone, 0.1); const f = Math.min(frame, w * 0.08);
  ribbon(g, openLine(w - f * 2 * 0.98, y0, ys, type, k, 14), [[f, z - 0.05], [0, z - 0.05], [0, z + 0.06], [f, z + 0.12]].reverse(), { x });
  if (!bars || lights < 1) return;
  const run = () => {
    const rise = archRise(type, w, k), lw = w / lights, sy = ys - lw * 0.15;
    for (let i = 1; i < lights; i++) bar(g, [[-w / 2 + lw * i, y0], [-w / 2 + lw * i, sy]], f * 0.8, z - 0.04, z + 0.09, { x });
    if (lights > 1) {
      for (let i = 0; i < lights; i++) bar(g, arc('pointed', lw, 8, 1).map(p => [p[0] - w / 2 + lw * (i + 0.5), p[1] + sy]), f * 0.7, z - 0.04, z + 0.08, { x });
      const r = Math.min(w * 0.21, rise * 0.3), cy = ys + rise * (lights > 2 ? 0.56 : 0.5);
      if (lights === 2) { bar(g, circle2(r, 16, 0, cy), f * 0.7, z - 0.04, z + 0.08, { x, closed: true }); for (let j = 0; j < 4; j++) { const a = PI / 4 + j * PI / 2; bar(g, [[Math.sin(a) * r * 0.45, cy + Math.cos(a) * r * 0.45], [Math.sin(a) * r, cy + Math.cos(a) * r]], f * 0.5, z - 0.03, z + 0.05, { x }); } }
      else { bar(g, circle2(r * 0.95, 18, 0, cy), f * 0.7, z - 0.04, z + 0.08, { x, closed: true }); for (let j = 0; j < 6; j++) { const a = j * PI / 3; bar(g, [[Math.sin(a) * r * 0.35, cy + Math.cos(a) * r * 0.35], [Math.sin(a) * r * 0.95, cy + Math.cos(a) * r * 0.95]], f * 0.5, z - 0.03, z + 0.05, { x }); } for (const s of [-1, 1]) { bar(g, arc('pointed', lw * 2 < w * 0.6 ? lw * 2 : w / 2, 8, 1).map(p => [p[0] + s * w / 4, p[1] + ys]), f * 0.7, z - 0.04, z + 0.08, { x }); } }
    }
    const H = sy - y0, nb = Math.floor(H / (w * 0.9)); for (let i = 1; i <= nb; i++) bar(g, [[-w / 2, y0 + H * i / (nb + 1)], [w / 2, y0 + H * i / (nb + 1)]], f * 0.4, z - 0.05, z + 0.02, { x });
  };
  if (det) g.det(run); else run();
}
/** 玫瑰窗，圆心 (x, y)，半径 R */
export function roseWindow(g, x, y, R, o = {}) {
  const { z = 0, petals = 12, glow = 0.3, stone = 1, tint = 1, gold = true } = o;
  g.mat(L.STAINED, tint, 0, glow); // 径向 UV，图案围绕圆心
  const N = petals * 6, c = g.v(x, y, z - 0.1, 0, 0, 1, 0, 0); let p = -1;
  for (let i = 0; i <= N; i++) { const a = TAU * i / N, q = g.v(x + Math.sin(a) * R, y + Math.cos(a) * R, z - 0.1, 0, 0, 1, Math.sin(a) * R * 0.6, Math.cos(a) * R * 0.6); if (i) g.cur.tri(c, p, q); p = q; }
  g.mat(L.STONE, stone, 0.05);
  const C = (r, w, z1, n = N) => bar(g, circle2(r, n), w, z - 0.12, z + z1, { x, y, closed: true });
  C(R * 0.985, R * 0.05, 0.3, 64); C(R * 0.16, R * 0.035, 0.24, 24); C(R * 0.09, R * 0.02, 0.18, 16);
  const r1 = R * 0.6, r2 = R * 0.8;
  for (let i = 0; i < petals; i++) {
    const a = TAU * i / petals, da = PI / petals, pt = (r, b) => [Math.sin(b) * r, Math.cos(b) * r];
    bar(g, [pt(R * 0.17, a), pt(r1, a)], R * 0.026, z - 0.1, z + 0.2, { x, y });
    const lw = 2 * r1 * Math.sin(da), m = a + da, ax = [Math.cos(m), -Math.sin(m)], up = [Math.sin(m), Math.cos(m)];
    const ap = arc('pointed', lw, 10, 0.72).map(q => [up[0] * (r1 * Math.cos(da) + q[1]) + ax[0] * q[0], up[1] * (r1 * Math.cos(da) + q[1]) + ax[1] * q[0]]); bar(g, ap, R * 0.024, z - 0.1, z + 0.2, { x, y });
    const rc = R * 0.088; bar(g, circle2(rc, 14, Math.sin(m) * R * 0.875, Math.cos(m) * R * 0.875), R * 0.018, z - 0.1, z + 0.17, { x, y, closed: true });
    bar(g, circle2(R * 0.066, 10, Math.sin(m) * R * 0.44, Math.cos(m) * R * 0.44), R * 0.014, z - 0.1, z + 0.14, { x, y, closed: true });
    const rs = R * 0.05; bar(g, circle2(rs, 10, Math.sin(a) * R * 0.79, Math.cos(a) * R * 0.79), R * 0.014, z - 0.1, z + 0.15, { x, y, closed: true });
  }
  if (gold) { g.mat(L.GOLD, 1); g.with(chain(T(x, y, z + 0.12), RX(PI / 2)), () => lathe(g, [[R * 0.075, 0], [R * 0.07, R * 0.03], [R * 0.035, R * 0.055], [0, R * 0.065]], 16)); }
}

// ---------------------------------------------------------------- 屋顶
const tileMat = (g, o) => g.mat(o.layer ?? L.COPPER, o.tint ?? 1, o.weather ?? 0.2);
/** 双坡顶。脊沿 x；矩形 x0..x1, z0..z1；over 出檐 */
export function gableRoof(g, x0, x1, z0, z1, y, rise, o = {}) {
  const { over = 0.45, gable = true, th = 0.16, ridge = true, wall = L.PLASTER, wallTint = 1, overX = over * 0.8, hipL = 0, hipR = 0 } = o;
  const zm = (z0 + z1) / 2, hw = (z1 - z0) / 2, sl = rise / hw, ye = y - sl * over, X0 = x0 - overX, X1 = x1 + overX, Lr = Math.hypot(hw + over, rise + sl * over);
  const a0 = X0 + (hipL ? hipL + overX : 0), a1 = X1 - (hipR ? hipR + overX : 0);
  tileMat(g, o);
  for (const s of [-1, 1]) {
    const ze = zm + s * (hw + over);
    g.quadUV([X0, ye, ze], [X1, ye, ze], [a1, y + rise, zm], [a0, y + rise, zm], [X0, 0], [X1, 0], [a1, Lr], [a0, Lr]);
    g.quad([X0, ye, ze], [X1, ye, ze], [X1, ye - th, ze - s * 0.02], [X0, ye - th, ze - s * 0.02]);
  }
  if (hipL) { g.quadUV([X0, ye, z0 - over], [X0, ye, z1 + over], [a0, y + rise, zm], [a0, y + rise, zm], [z0 - over, 0], [z1 + over, 0], [zm, Lr], [zm, Lr]); g.quad([X0, ye, z0 - over], [X0, ye, z1 + over], [X0, ye - th, z1 + over], [X0, ye - th, z0 - over]); }
  if (hipR) { g.quadUV([X1, ye, z0 - over], [X1, ye, z1 + over], [a1, y + rise, zm], [a1, y + rise, zm], [z0 - over, 0], [z1 + over, 0], [zm, Lr], [zm, Lr]); g.quad([X1, ye, z0 - over], [X1, ye, z1 + over], [X1, ye - th, z1 + over], [X1, ye - th, z0 - over]); }
  g.mat(L.TIMBER, 0.8); for (const s of [-1, 1]) g.quad([X0, ye - th, zm + s * (hw + over)], [X1, ye - th, zm + s * (hw + over)], [X1, y - th, zm + s * hw], [X0, y - th, zm + s * hw]);
  for (const [xx, h] of [[X0, hipL], [X1, hipR]]) if (!h) { for (const s of [-1, 1]) g.quad([xx, ye, zm + s * (hw + over)], [xx, y + rise, zm], [xx, y + rise - th * 1.4, zm], [xx, ye - th, zm + s * (hw + over)]); }
  if (gable) { g.mat(wall, wallTint, 0.1); if (!hipL) g.tri([x0, y - 0.02, z0], [x0, y - 0.02, z1], [x0, y + rise - 0.05, zm]); if (!hipR) g.tri([x1, y - 0.02, z0], [x1, y - 0.02, z1], [x1, y + rise - 0.05, zm]); }
  if (ridge) { g.mat(o.layer ?? L.COPPER, o.ridgeTint ?? (o.layer === L.TERRA ? 0.85 : [1.25, 0.95, 0.75]), 0); const w = 0.16; g.det(() => { for (const s of [-1, 1]) g.quad([a0, y + rise - 0.06, zm + s * w], [a1, y + rise - 0.06, zm + s * w], [a1, y + rise + 0.09, zm], [a0, y + rise + 0.09, zm]); }); }
}
/** 四坡顶（脊沿长边） */
export function hipRoof(g, x0, x1, z0, z1, y, rise, o = {}) {
  const w = x1 - x0, d = z1 - z0, h = o.hip ?? 1;
  if (w >= d) gableRoof(g, x0, x1, z0, z1, y, rise, { ...o, gable: false, overX: o.over ?? 0.45, hipL: d / 2 * h, hipR: d / 2 * h });
  else g.with([0, 0, 1, (x0 + x1) / 2, 0, 1, 0, 0, -1, 0, 0, (z0 + z1) / 2], () => gableRoof(g, -d / 2, d / 2, -w / 2, w / 2, y, rise, { ...o, gable: false, overX: o.over ?? 0.45, hipL: w / 2 * h, hipR: w / 2 * h }));
}
/** 圆锥 / 多边形攒尖顶，檐口微翘 */
export function coneRoof(g, r, h, y, seg = 20, o = {}) {
  const { flare = 0.18, over = 0.5, finial = 1, layer = L.COPPER, tint = 1, a0 = 0, flat = false, cx = 0, cz = 0, hipGold = false } = o, R = r + over, prof = [], n = 9;
  for (let i = 0; i <= n; i++) { const t = i / n; prof.push([Math.max(0.05, R * (1 - t) - flare * r * Math.sin(PI * Math.pow(t, 0.8)) * (1 - t * 0.5)), y + h * t]); }
  g.mat(layer, tint, 0.2); lathe(g, prof, seg, { a0, a1: a0 + TAU, cx, cz, crease: flat ? 0.01 : 0.6, rRef: R * 0.62 });
  if (flat) { /* 多边形顶：lathe 分段即为面 */ }
  g.mat(L.STONE, 0.95, 0.1); lathe(g, [[r * 0.98, y - 0.35], [r + over * 0.6, y - 0.2], [R, y - 0.02], [R, y]], seg, { a0, a1: a0 + TAU, cx, cz });
  if (hipGold) { g.mat(L.GOLD, 1); for (let i = 0; i < seg; i++) { const a = a0 + TAU * i / seg; tube(g, prof.map(p => [cx + Math.sin(a) * p[0], p[1] + 0.03, cz + Math.cos(a) * p[0]]), 0.07 * Math.max(1, r / 5), 4); } }
  if (finial) finialG(g, cx, y + h - 0.1, cz, finial);
}
/** 金色尖顶饰 */
export function finialG(g, x, y, z, s = 1) {
  g.mat(L.GOLD, 1); lathe(g, [[0.16, 0], [0.2, 0.12], [0.1, 0.25], [0.09, 0.42], [0.3, 0.62], [0.36, 0.85], [0.28, 1.08], [0.09, 1.25], [0.13, 1.36], [0.07, 1.48], [0.045, 1.9], [0, 2.6]].map(p => [p[0] * s, p[1] * s + y]), 10, { cx: x, cz: z });
}
/** 尖形穹顶：圆弧母线，H 可大于 R；肋为金色 */
export function dome(g, R, H, y, o = {}) {
  const { seg = 48, rows = 18, ribs = 16, ribW = 0.5, ribD = 0.35, r0 = 0, layer = L.DOME, tint = 1, a0 = 0, cx = 0, cz = 0, ribMat = L.GOLD, weather = 0.15 } = o;
  const rho = (R * R + H * H) / (2 * R), c = R - rho, aEnd = Math.acos(clamp((r0 - c) / rho, -1, 1)), prof = [];
  for (let i = 0; i <= rows; i++) { const a = aEnd * i / rows; prof.push([Math.max(r0 > 0 ? r0 : 0, c + rho * Math.cos(a)), y + rho * Math.sin(a) * (H / Math.sqrt(Math.max(1e-6, rho * rho - c * c)))]); }
  g.mat(layer, tint, weather); lathe(g, prof, seg, { cx, cz, a0, a1: a0 + TAU, rRef: R, crease: 1.2 });
  if (ribs) {
    g.mat(ribMat, 1);
    for (let i = 0; i < ribs; i++) {
      const a = a0 + TAU * i / ribs, s = Math.sin(a), k = Math.cos(a), tx = k, tz = -s; let pv = null, vv = 0;
      for (let j = 0; j <= rows; j++) {
        const p = prof[j], q = prof[Math.min(rows, j + 1)], o1 = prof[Math.max(0, j - 1)], dr = q[0] - o1[0], dy = q[1] - o1[1], l = Math.hypot(dr, dy), nr = dy / l, ny = -dr / l, f = 0.45 + 0.55 * p[0] / R, w = ribW / 2 * f, d = ribD * f;
        const O = [cx + s * p[0], p[1], cz + k * p[0]], N = [s * nr, ny, k * nr];
        const pts = [[-w, -0.05], [-w * 0.8, d * 0.75], [-w * 0.35, d], [w * 0.35, d], [w * 0.8, d * 0.75], [w, -0.05]].map(e => [O[0] + tx * e[0] + N[0] * e[1], O[1] + N[1] * e[1], O[2] + tz * e[0] + N[2] * e[1]]);
        if (pv) for (let e = 0; e < 5; e++) g.quad(pv[e], pv[e + 1], pts[e + 1], pts[e]);
        pv = pts;
      }
    }
  }
  return prof[prof.length - 1][1];
}

// ---------------------------------------------------------------- 台阶、栏杆、柱
/** 直跑台阶：从 z=0, y=0 向 -z 上行。side: 侧面实体 */
export function stairs(g, w, n, rise, run, o = {}) {
  const { x = 0, side = true, base = 0, nose = 0.03 } = o, a = x - w / 2, b = x + w / 2;
  for (let i = 0; i < n; i++) {
    const y0 = i * rise, y1 = y0 + rise, z0 = -i * run, z1 = z0 - run;
    g.q(a, y0, z0, b, y0, z0, b, y1 - 0.03, z0, a, y1 - 0.03, z0);
    g.q(a, y1 - 0.03, z0 + nose, b, y1 - 0.03, z0 + nose, b, y1, z0 + nose, a, y1, z0 + nose);
    g.q(a, y1, z0 + nose, b, y1, z0 + nose, b, y1, z1, a, y1, z1);
    if (side) { g.q(a, base, z0, a, y1, z0, a, y1, z1, a, base, z1); g.q(b, base, z1, b, y1, z1, b, y1, z0, b, base, z0); }
  }
}
const RAIL = (h, w) => [[-w / 2, h - 0.16], [-w / 2 - 0.05, h - 0.1], [-w / 2 - 0.05, h - 0.03], [-w / 2, h], [w / 2, h], [w / 2 + 0.05, h - 0.03], [w / 2 + 0.05, h - 0.1], [w / 2, h - 0.16], [-w / 2, h - 0.16]];
/** 栏杆：沿路径的扶手、底座、望柱与瓶形栏杆柱（实例） */
export function balustrade(g, path, o = {}) {
  const { h = 1.05, w = 0.26, post = 3, gap = 0.36, proto = 'baluster', layer = L.STONE, tint = 1, closed = false, ends = true, cap = 'ball', weather = 0.12, skip = null } = o;
  const P = closed ? [...path, path[0]] : path; const ps = pathSampler(P);
  g.mat(layer, tint, weather); const sm = P.length > 6;
  if (!skip) { sweep(g, RAIL(h, w), P, { smoothPath: sm, caps: ends }); sweep(g, [[-w / 2 - 0.04, 0], [-w / 2 - 0.04, 0.16], [w / 2 + 0.04, 0.16], [w / 2 + 0.04, 0]], P, { smoothPath: sm, caps: ends }); }
  const np = Math.max(1, Math.round(ps.len / post)), step = ps.len / np;
  for (let i = closed ? 1 : 0; i <= np; i++) {
    const s = ps.at(i * step), ry = Math.atan2(s.t[0], s.t[2]), q = w * 0.72; if (skip && skip(i * step)) continue;
    if (ends || (i > 0 && i < np)) g.at(s.p[0], s.p[1], s.p[2], ry, () => { g.bbox(-q, -0.02, -q, q, h + 0.07, q, 0.03); g.cbox(0, h + 0.07, 0, q * 2.4, 0.09, q * 2.4); });
    if (i < np) {
      if (skip) { const a = ps.at(i * step).p, b = ps.at((i + 1) * step).p; sweep(g, RAIL(h, w), [a, b]); sweep(g, [[-w / 2 - 0.04, 0], [-w / 2 - 0.04, 0.16], [w / 2 + 0.04, 0.16], [w / 2 + 0.04, 0]], [a, b]); }
      const nb = Math.max(1, Math.round((step - q * 2) / gap)); for (let j = 0; j < nb; j++) { const e = ps.at(i * step + q + (step - q * 2) * (j + 0.5) / nb), f = h - 0.32; g.put(proto, e.p[0], e.p[1] + 0.16, e.p[2], ry, [1, f / 0.73, 1], g.c.map(c => c / 128)); }
    }
  }
}
/** 实心矮墙（女儿墙），带压顶 */
export function parapet(g, path, o = {}) { const { h = 0.9, w = 0.35, closed = false, layer = L.STONE, tint = 1, weather = 0.2 } = o; g.mat(layer, tint, weather); const a = w / 2; sweep(g, [[-a, 0], [-a, h - 0.14], [-a - 0.06, h - 0.12], [-a - 0.06, h - 0.03], [-a, h], [a, h], [a + 0.06, h - 0.03], [a + 0.06, h - 0.12], [a, h - 0.14], [a, 0]], path, { closed, smoothPath: path.length > 8, caps: !closed }); }

/** 圆柱：柱础、收分柱身、叶饰柱头、方顶板 */
export function column(g, x, y, z, h, r, o = {}) {
  const { seg = 14, flute = 0, tint = 1, layer = L.STONE, capH = r * 2.4, order = 'leaf', weather = 0.1, base = true, gold = false } = o;
  g.with(T(x, y, z), () => {
    g.mat(layer, tint, weather); const b = base ? r * 0.9 : 0;
    if (base) { g.cbox(0, 0, 0, r * 2.9, b * 0.42, r * 2.9, 59); lathe(g, [[r * 1.4, b * 0.42], [r * 1.46, b * 0.55], [r * 1.38, b * 0.7], [r * 1.16, b * 0.76], [r * 1.14, b * 0.84], [r * 1.24, b * 0.92], [r * 1.18, b], [r * 1.02, b * 1.03]], seg); }
    const y1 = h - capH, m = flute ? flute * 2 : seg;
    lathe(g, [[r, b], [r * 1.0, lerp(b, y1, 0.33)], [r * 0.95, lerp(b, y1, 0.7)], [r * 0.87, y1]], flute ? flute * 4 : seg, { flute: flute ? a => 1 - 0.07 * Math.pow(Math.abs(Math.sin(a * flute / 2)), 0.6) : null });
    lathe(g, [[r * 0.87, y1], [r * 1.02, y1 + r * 0.06], [r * 1.02, y1 + r * 0.16], [r * 0.9, y1 + r * 0.2], [r * 0.92, y1 + capH * 0.45], [r * 1.2, y1 + capH * 0.75], [r * 1.42, h - r * 0.32]], seg);
    if (order === 'leaf') { if (gold) g.mat(L.GOLD, 1); g.det(() => { for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) { const a = TAU * (i + k * 0.5) / 8, s = Math.sin(a), c = Math.cos(a), w = r * (0.34 - k * 0.04), y0 = y1 + r * 0.22 + k * capH * 0.2, y2 = y0 + capH * (0.42 - k * 0.02), R0 = r * 0.93, R1 = r * (1.12 + k * 0.14), R2 = r * (1.42 + k * 0.14); const p = (R, yy, t) => [s * R + c * w * t, yy, c * R - s * w * t]; g.quad(p(R0, y0, -1), p(R0, y0, 1), p(R1, y2 - r * 0.12, 0.85), p(R1, y2 - r * 0.12, -0.85)); g.quad(p(R1, y2 - r * 0.12, -0.85), p(R1, y2 - r * 0.12, 0.85), p(R2, y2, 0.4), p(R2, y2, -0.4)); g.quad(p(R2, y2, -0.4), p(R2, y2, 0.4), p(R2 * 0.99, y2 - r * 0.2, 0.25), p(R2 * 0.99, y2 - r * 0.2, -0.25)); } }); g.mat(layer, tint, weather); }
    g.cbox(0, h - r * 0.34, 0, r * 2.9, r * 0.34, r * 2.9);
  });
}
/** 壁柱 */
export function pilaster(g, x, y, w, h, d, o = {}) {
  const { z = 0, tint = 1, layer = L.STONE, weather = 0.12 } = o, b = w * 0.5; g.mat(layer, tint, weather);
  g.box(x - w * 0.62, y, z, x + w * 0.62, y + b * 0.5, z + d * 1.5, 47); g.box(x - w * 0.56, y + b * 0.5, z, x + w * 0.56, y + b * 0.8, z + d * 1.25, 47);
  g.box(x - w / 2, y + b * 0.8, z, x + w / 2, y + h - b * 1.3, z + d, 39);
  g.box(x - w * 0.54, y + h - b * 1.3, z, x + w * 0.54, y + h - b * 1.1, z + d * 1.2, 47); g.box(x - w / 2, y + h - b * 1.1, z, x + w / 2, y + h - b * 0.6, z + d * 1.05, 39);
  g.box(x - w * 0.6, y + h - b * 0.6, z, x + w * 0.6, y + h - b * 0.3, z + d * 1.4, 47); g.box(x - w * 0.68, y + h - b * 0.3, z, x + w * 0.68, y + h, z + d * 1.7, 47);
}
/** 常用线脚轮廓：檐口、束腰、台基（尺寸 s 为总高） */
export const PROF = {
  cornice: s => [[0, 0], [s * 0.1, s * 0.05], [s * 0.1, s * 0.16], [s * 0.28, s * 0.32], [s * 0.36, s * 0.36], [s * 0.36, s * 0.46], [s * 0.7, s * 0.62], [s * 0.86, s * 0.66], [s * 0.86, s * 0.86], [s * 0.95, s * 0.92], [s * 0.95, s], [0, s * 1.04]],
  string: s => [[0, 0], [s * 0.35, s * 0.2], [s * 0.5, s * 0.35], [s * 0.5, s * 0.75], [s * 0.4, s * 0.9], [0, s]],
  plinth: (h, d) => [[d, 0], [d, h * 0.72], [d * 0.7, h * 0.82], [d * 0.35, h * 0.9], [d * 0.3, h], [0, h]],
  step: (h, d) => [[d, 0], [d, h], [0, h]]
};
/** 矩形体四周的线脚 */
export function rectMold(g, x0, z0, x1, z1, y, prof) { sweep(g, prof, rectPath(x0, z0, x1, z1, y), { closed: true }); }
/** 檐下齿饰 / 托饰：沿路径排列的小方块 */
export function dentils(g, path, o = {}) {
  const { w = 0.16, h = 0.2, d = 0.18, gap = 0.34, closed = true, out = 0 } = o, P = closed ? [...path, path[0]] : path;
  g.det(() => { for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), n = Math.floor(l / gap); if (n < 1) continue; const tx = dx / l, tz = dz / l; for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = a[0] + dx * t + tz * out, z = a[2] + dz * t - tx * out; g.at(x, a[1] + (b[1] - a[1]) * t, z, Math.atan2(tz, -tx), () => g.box(-w / 2, 0, -0.02, w / 2, h, d, 47)); } } });
}
/** 小尖塔（扶壁顶、塔角）：方柱 + 小山花 + 尖锥 + 卷叶 + 金顶 */
export function pinnacle(g, x, y, z, w, h, o = {}) {
  const { tint = 1, ry = 0, gold = true } = o, b = h * 0.42, c = h * 0.58;
  g.at(x, y, z, ry, () => {
    g.mat(L.STONE, tint, 0.15); g.box(-w / 2, 0, -w / 2, w / 2, b, w / 2, 51); rectMold(g, -w / 2, -w / 2, w / 2, w / 2, b * 0.08, PROF.string(w * 0.16));
    for (let i = 0; i < 4; i++) g.with(RY(i * PI / 2), () => { g.quad([-w * 0.55, b * 0.86, w * 0.52], [w * 0.55, b * 0.86, w * 0.52], [0, b + w * 0.75, w * 0.52], [0, b + w * 0.75, w * 0.52]); g.quad([-w * 0.55, b * 0.86, w * 0.52], [0, b + w * 0.75, w * 0.52], [0, b + w * 0.75, 0], [-w * 0.55, b * 0.86, 0]); g.quad([w * 0.55, b * 0.86, w * 0.52], [0, b + w * 0.75, w * 0.52], [0, b + w * 0.75, 0], [w * 0.55, b * 0.86, 0]); });
    lathe(g, [[w * 0.62, b], [w * 0.05, b + c]], 4, { a0: PI / 4, a1: PI / 4 + TAU, crease: 0.01 });
    g.det(() => { for (let k = 1; k < 5; k++) for (let i = 0; i < 4; i++) { const t = k / 5, a = PI / 4 + i * PI / 2, r = lerp(w * 0.62, w * 0.05, t) + 0.02; g.at(Math.sin(a) * r, b + c * t, Math.cos(a) * r, a, () => g.box(-w * 0.05, -w * 0.03, -w * 0.02, w * 0.05, w * 0.1, w * 0.13)); } });
    if (gold) finialG(g, 0, b + c * 0.97, 0, w * 0.5);
  });
}
/** 连续小拱券装饰带（盲拱） */
export function arcade(g, x0, x1, y0, h, n, o = {}) {
  const { z = 0, d = 0.25, r = 0.12, type = 'round', k = 1, tint = 1, cols = true, back = true, layer = L.STONE } = o, w = (x1 - x0) / n, cw = w * 0.8, ys = y0 + h - archRise(type, cw, k) - w * 0.16;
  g.mat(layer, tint, 0.12); panel(g, x0, x1, y0, y0 + h, Array.from({ length: n }, (_, i) => ({ x: x0 + w * (i + 0.5), w: cw, y0, ys, type, k, n: 8 })), { z, reveal: d });
  if (back) g.quad([x0, y0, z - d], [x1, y0, z - d], [x1, y0 + h, z - d], [x0, y0 + h, z - d]);
  if (cols) for (let i = 0; i <= n; i++) g.with(T(clamp(x0 + w * i, x0 + r, x1 - r), y0, z + r * 0.4), () => { g.mat(L.STONE, tint * 1.03, 0.08); lathe(g, [[r * 1.4, 0], [r * 1.4, r * 0.5], [r, r * 0.9], [r * 0.95, ys - y0 - r * 2.2], [r * 1.1, ys - y0 - r * 1.9], [r * 1.5, ys - y0 - r * 0.3], [r * 1.5, ys - y0]], 8); });
}
/** 圆环链节 */
export function chainLink(g, len_, wid, r, seg = 8, n = 28) {
  const s = len_ / 2 - wid / 2, pts = [];
  for (let i = 0; i <= n / 2; i++) { const a = PI * i / (n / 2); pts.push([Math.cos(a) * wid / 2, s + Math.sin(a) * wid / 2, 0]); }
  for (let i = 0; i <= n / 2; i++) { const a = PI + PI * i / (n / 2); pts.push([Math.cos(a) * wid / 2, -s + Math.sin(a) * wid / 2, 0]); }
  tube(g, pts, r, seg, { closed: true, cap: false });
}
