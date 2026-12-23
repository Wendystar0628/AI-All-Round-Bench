// 装甲板：曲面片 + 参数域轮廓 → 有厚度、圆倒角、真实凹缝、翻边和铆钉的甲板
import { add, mul, mad, dot, cross, norm, len, sub, rng } from './math.js';
import { path, pInter, pDiff, pOffset, ccw, area, distToRing, along, inside } from './poly.js';
import { MAT } from './mesh.js';
import earcut, { refine } from '../../vendor/earcut.js';

// ---------- 曲面 ----------
const H = 1e-3;
const surf = (f, dir) => { f.dir = dir; return f; };
/** 朝前的深度场：参数 = 正视坐标 (x, y) */
export const front = f => surf((x, y) => [x, y, f(x, y)], [0, 0, 1]);
export const back = f => surf((x, y) => [x, y, f(x, y)], [0, 0, -1]);
/** 侧面：参数 (z, y)，x = f(z, y)，s = 朝向（±1） */
export const side = (f, s) => surf((z, y) => [f(z, y), y, z], [s, 0, 0]);
/** 顶面 / 底面：参数 (x, z)，y = f(x, z) */
export const top = (f, s = 1) => surf((x, z) => [x, f(x, z), z], [0, s, 0]);
/** 绕 y 轴的筒面：参数 (弧长 a = θ·R0, y)，θ=0 朝 +z，正向转向 +x。r(θ°, y)，中心 c(y) -> [x, z] */
export function cyl(R0, r, c = () => [0, 0]) {
  const f = (a, y) => { const th = a / R0, R = r(th * 57.29578, y), q = c(y); return [q[0] + R * Math.sin(th), y, q[1] + R * Math.cos(th)]; };
  f.R0 = R0; f.u = deg => deg / 57.29578 * R0;
  return surf(f, (a) => [Math.sin(a / R0), 0, Math.cos(a / R0)]);
}
export const flatXY = (z = 0, s = 1) => surf((x, y) => [x, y, z], [0, 0, s]);
export const moved = (f, M, tpf, tdf) => surf((u, v) => tpf(M, f(u, v)), typeof f.dir === 'function' ? (u, v) => tdf(M, f.dir(u, v)) : tdf(M, f.dir));

function J(S, u, v) {
  const P = S(u, v), a = S(u + H, v), b = S(u - H, v), c = S(u, v + H), d = S(u, v - H);
  const Su = [(a[0] - b[0]) / (2 * H), (a[1] - b[1]) / (2 * H), (a[2] - b[2]) / (2 * H)];
  const Sv = [(c[0] - d[0]) / (2 * H), (c[1] - d[1]) / (2 * H), (c[2] - d[2]) / (2 * H)];
  return { P, Su, Sv, Nu: norm(cross(Su, Sv)) };
}
export function sgnAt(S, u, v) { const j = J(S, u, v), d = typeof S.dir === 'function' ? S.dir(u, v) : S.dir; return dot(j.Nu, d) >= 0 ? 1 : -1; }
/** 曲面上一点（沿法线抬高 h）与法线 */
export function at(S, u, v, h = 0, sg = 0) { const j = J(S, u, v), s = sg || sgnAt(S, u, v), N = mul(j.Nu, s); return { p: mad(j.P, N, h), n: N, Su: j.Su, Sv: j.Sv }; }
function toUV(j, d) {
  const a = dot(j.Su, j.Su), b = dot(j.Su, j.Sv), c = dot(j.Sv, j.Sv), D = a * c - b * b || 1e-12, p = dot(d, j.Su), q = dot(d, j.Sv);
  return [(p * c - q * b) / D, (q * a - p * b) / D];
}

// ---------- 参数域工具 ----------
/** 把折线加宽成若干逆时针四边形（宽度按三维米计） */
export function thicken(S, line, w, caps = true) {
  const out = [], js = line.map(p => J(S, p[0], p[1]));
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], ja = js[i], jb = js[i + 1], du = b[0] - a[0], dv = b[1] - a[1];
    const ea = norm(add(mul(ja.Su, du), mul(ja.Sv, dv))), eb = norm(add(mul(jb.Su, du), mul(jb.Sv, dv)));
    const oa = toUV(ja, mul(cross(ja.Nu, ea), w / 2)), ob = toUV(jb, mul(cross(jb.Nu, eb), w / 2));
    out.push(ccw([[a[0] + oa[0], a[1] + oa[1]], [b[0] + ob[0], b[1] + ob[1]], [b[0] - ob[0], b[1] - ob[1]], [a[0] - oa[0], a[1] - oa[1]]]));
  }
  for (let i = caps ? 0 : 1; i < line.length - (caps ? 0 : 1); i++) {
    const j = js[i], r = [];
    const x = norm(j.Su), y = cross(j.Nu, x);
    const nk = w < 0.16 ? 8 : 24, kr = w < 0.16 ? 1.06 : 1.0; for (let k = 0; k < nk; k++) { const t = (k + 0.5) / nk * 6.2831853, q = toUV(j, add(mul(x, Math.cos(t) * w / 2 * kr), mul(y, Math.sin(t) * w / 2 * kr))); r.push([line[i][0] + q[0], line[i][1] + q[1]]); }
    out.push(ccw(r));
  }
  return out;
}
/** 按弧长误差与最大边长细分环 */
function refineRing(S, ring, tol, maxLen) {
  const out = [];
  const go = (a, b, Pa, Pb, k) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], Pm = S(m[0], m[1]);
    const l = len(sub(Pb, Pa)), dv = len(sub(Pm, mul(add(Pa, Pb), 0.5)));
    if (k < 6 && (l > maxLen || dv > tol)) { go(a, m, Pa, Pm, k + 1); out.push(m); go(m, b, Pm, Pb, k + 1); }
  };
  for (let i = 0, n = ring.length; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; out.push(a); go(a, b, S(a[0], a[1]), S(b[0], b[1]), 0); }
  return out;
}
/** 环整体向内偏移（每条边可有不同距离），按曲面度量换算；顶点一一对应 */
function insetRing(ring, js, dist, scale = 1) {
  const n = ring.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n], p = ring[i], b = ring[(i + 1) % n], j = js[i];
    const e1 = norm(add(mul(j.Su, p[0] - a[0]), mul(j.Sv, p[1] - a[1]))), e2 = norm(add(mul(j.Su, b[0] - p[0]), mul(j.Sv, b[1] - p[1])));
    const n1 = cross(j.Nu, e1), n2 = cross(j.Nu, e2), b1 = dist[(i + n - 1) % n] * scale, b2 = dist[i] * scale;
    const s = dot(e2, n1); let d;
    if (Math.abs(s) < 0.06) d = mul(norm(add(n1, n2)), (b1 + b2) / 2);
    else { d = add(mul(e2, (b1 - b2 * dot(n2, n1)) / s), mul(n2, b2)); const L = len(d), mx = 2.6 * Math.max(b1, b2); if (L > mx) d = mul(d, mx / L); }
    const q = toUV(j, d); out[i] = [p[0] + q[0], p[1] + q[1]];
  }
  // 圆角半径小于内缩量时边会反向：把整段反向边收成前后两条邻边的交点
  const D = (a, b) => [b[0] - a[0], b[1] - a[1]];
  for (let pass = 0; pass < 10; pass++) {
    const bad = ring.map((p, i) => { const k = (i + 1) % n, e = D(p, ring[k]), f = D(out[i], out[k]); return e[0] * f[0] + e[1] * f[1] < -1e-6 * Math.hypot(...e); });
    if (!bad.some(Boolean) || bad.every(Boolean)) break;
    const st = bad.findIndex((x, i) => x && !bad[(i + n - 1) % n]);
    for (let c = 0, i = st; c < n;) {
      if (!bad[i % n]) { i++; c++; continue; }
      let j = i; while (bad[j % n]) j++; // 反向边 i..j-1，涉及顶点 i..j
      const A = out[i % n], B = out[j % n]; let u = i - 1, w = j; while (Math.hypot(...D(ring[(u + n) % n], ring[(u + 1 + n) % n])) < 1e-6 && u > i - n) u--; while (Math.hypot(...D(ring[w % n], ring[(w + 1) % n])) < 1e-6 && w < j + n) w++;
      const d1 = D(ring[(u + n) % n], ring[(u + 1 + n) % n]), d2 = D(ring[w % n], ring[(w + 1) % n]), cr = d1[0] * d2[1] - d1[1] * d2[0], ab = D(A, B), l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
      let P = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; if (Math.abs(cr) > 0.05 * l1 * l2) { const t = (ab[0] * d2[1] - ab[1] * d2[0]) / cr, q = [A[0] + d1[0] * t, A[1] + d1[1] * t]; const m0 = ring[i % n], m1 = ring[j % n], md = Math.max(...dist) * scale; if (Math.hypot(q[0] - (m0[0] + m1[0]) / 2, q[1] - (m0[1] + m1[1]) / 2) < md * 2.2 + Math.hypot(m0[0] - m1[0], m0[1] - m1[1]) * 0.8) P = q; }
      for (let k = i; k <= j; k++) out[k % n] = P.slice(); c += j - i; i = j;
    }
  }
  return out;
}
/** 若干环之间（含自身）是否有真正的交叉 */
function crossing(rs) {
  const E = []; rs.forEach((r, k) => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-7) E.push([p[0], p[1], q[0], q[1], Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])]); }));
  E.sort((a, b) => a[4] - b[4]); const o = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  for (let i = 0; i < E.length; i++) { const a = E[i]; for (let j = i + 1; j < E.length && E[j][4] < a[5]; j++) { const b = E[j]; if (b[6] >= a[7] || b[7] <= a[6]) continue;
    const s1 = o(a[0], a[1], a[2], a[3], b[0], b[1]), s2 = o(a[0], a[1], a[2], a[3], b[2], b[3]), s3 = o(b[0], b[1], b[2], b[3], a[0], a[1]), s4 = o(b[0], b[1], b[2], b[3], a[2], a[3]), e = 4e-3 * Math.hypot(a[2] - a[0], a[3] - a[1]), g = 4e-3 * Math.hypot(b[2] - b[0], b[3] - b[1]); if (((s1 > e && s2 < -e) || (s1 < -e && s2 > e)) && ((s3 > g && s4 < -g) || (s3 < -g && s4 > g))) return true; } }
  return false;
}
/** 三角化一个带洞区域并按曲率细分；边界环不再加点 */
function tess(S, rings, tol, maxLen) {
  const U = [], hi = [], locked = new Set(); let c = 0;
  rings.forEach((r, k) => { if (k) hi.push(c); r.forEach((p, i) => { U.push(p[0], p[1]); const a = c + i, b = c + (i + 1) % r.length; locked.add(a < b ? a * 2097152 + b : b * 2097152 + a); }); c += r.length; });
  let T = earcut(U, hi, 2);
  if (T.length > 3) refine(T, U);
  const P = []; for (let i = 0; i < U.length; i += 2) P.push(S(U[i], U[i + 1]));
  for (let it = 0; it < 6; it++) {
    const mid = new Map(); let any = false; const NT = [];
    const get = (a, b) => {
      const k = a < b ? a * 2097152 + b : b * 2097152 + a; let m = mid.get(k); if (m !== undefined) return m; m = -1;
      if (!locked.has(k)) {
        const u = (U[a * 2] + U[b * 2]) / 2, v = (U[a * 2 + 1] + U[b * 2 + 1]) / 2, A = P[a], B = P[b], M = S(u, v);
        const l = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), d = Math.hypot(M[0] - (A[0] + B[0]) / 2, M[1] - (A[1] + B[1]) / 2, M[2] - (A[2] + B[2]) / 2);
        if (l > maxLen || d > tol) { m = P.length; P.push(M); U.push(u, v); any = true; }
      }
      mid.set(k, m); return m;
    };
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i], b = T[i + 1], d = T[i + 2], x = get(a, b), y = get(b, d), z = get(d, a), n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) NT.push(a, b, d);
      else if (n === 3) NT.push(a, x, z, x, b, y, z, y, d, x, y, z);
      else if (n === 1) { if (x >= 0) NT.push(a, x, d, x, b, d); else if (y >= 0) NT.push(a, b, y, a, y, d); else NT.push(a, b, z, b, d, z); }
      else if (x < 0) NT.push(a, b, y, a, y, z, z, y, d);
      else if (y < 0) NT.push(a, x, z, x, b, z, z, b, d);
      else NT.push(x, b, y, a, x, y, a, y, d);
    }
    T = NT; if (!any) break;
    refine(T, U);
  }
  return { U, T };
}

const COS35 = 0.82;
/** 一块板：顶面 + 圆倒角 + 侧壁（+ 底面） */
function slab(K, S, sg, poly, o) {
  const sink = K[o.to || 'main'], M = K.M, { h, hb, mat, tint, ex = 128, tol, maxLen } = o;
  const rings = [poly.outer, ...poly.holes].map(r => refineRing(S, r, tol, maxLen));
  const A = Math.abs(area(rings[0])), per = rings.reduce((s, r) => s + r.reduce((q, p, i) => q + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0), 0);
  const lim = 0.9 * A / (per || 1); if (lim < 0.002) return null;
  const innerRings = [], bevelRings = [], tops = [], JS = rings.map(r => r.map(p => J(S, p[0], p[1])));
  const DB = rings.map(ring => ring.map((p, i) => { const q = ring[(i + 1) % ring.length], outerEdge = !o.ref || distToRing([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], o.ref) < 4e-3; return Math.min(outerEdge ? o.bo : o.b, lim * 0.7); }));
  // 磨损圈：先试全宽，窄处互相穿插就减半，仍不行则不要这一圈
  const okRings = rs => rs.every((r, k) => { const a = area(r); return (k ? a < -1e-5 : a > 1e-5); }) && rs[0].every(p => inside(p, rings[0]) || distToRing(p, rings[0]) < 4e-3) && rs.slice(1).every(hr => hr.every(p => inside(p, rs[0])) && !rs[0].some(p => inside(p, hr)));
  let RW = null; for (let ww = Math.min(o.wear, lim - Math.max(...DB[0])), k = 0; ww > 0.03 && k < 3; k++, ww *= 0.5) { const t = rings.map((r, i) => insetRing(r, JS[i], DB[i].map(x => x + ww))); if (okRings(t) && !crossing(t)) { RW = t; break; } }
  let RB = null; for (let k = 0, q = 1; k < 5; k++, q *= k > 3 ? 0 : 0.5) { RB = rings.map((r, i) => insetRing(r, JS[i], DB[i], q)); if (q === 0 || (okRings(RB) && !crossing(RB))) { if (q < 1) DB.forEach(d => d.forEach((x, i) => { d[i] = x * q; })); break; } }
  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri], n = ring.length, js = JS[ri], db = DB[ri];
    const R1 = RB[ri], R2 = RW && RW[ri];
    // 顶点
    const ups = js.map(j => mul(j.Nu, sg));
    const edgeN = ring.map((p, i) => { const q = ring[(i + 1) % n], j = js[i]; return mul(cross(j.Nu, norm(add(mul(j.Su, q[0] - p[0]), mul(j.Sv, q[1] - p[1])))), -1); });
    const eT = o.edge ?? 255;
    const t1 = R1.map((p, i) => { const f = at(S, p[0], p[1], h, sg); return sink.v(M, f.p, norm(add(f.n, mul(norm(add(edgeN[i], edgeN[(i + n - 1) % n])), 0.12))), mat, tint, eT, ex); });
    const t2 = R2 && R2.map(p => { const f = at(S, p[0], p[1], h, sg); return sink.v(M, f.p, f.n, mat, tint, 0, ex); });
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n, eo = edgeN[i], prev = edgeN[(i + n - 1) % n], nx = edgeN[k];
      const na = dot(eo, prev) > COS35 ? norm(add(eo, prev)) : eo, nb = dot(eo, nx) > COS35 ? norm(add(eo, nx)) : eo;
      const Pa = js[i].P, Pb = js[k].P, ua = ups[i], ub = ups[k], ha = h - Math.min(db[i], db[(i + n - 1) % n]), hbv = h - Math.min(db[i], db[k]);
      const wa = sink.v(M, mad(Pa, ua, ha), add(na, mul(ua, 0.3)), mat, tint, eT, ex), wb = sink.v(M, mad(Pb, ub, hbv), add(nb, mul(ub, 0.3)), mat, tint, eT, ex);
      sink.quad(wa, wb, t1[k], t1[i]);
      if (hb < Math.min(ha, hbv) - 1e-3) { const xa = sink.v(M, mad(Pa, ua, hb), na, mat, tint, 90, ex), xb = sink.v(M, mad(Pb, ub, hb), nb, mat, tint, 90, ex); sink.quad(xa, xb, wb, wa); }
      if (t2) sink.quad(t1[i], t1[k], t2[k], t2[i]);
    }
    innerRings.push(R2 || R1); bevelRings.push(R1); tops.push(t2 || t1);
  }
  const { U, T } = tess(S, innerRings, tol, maxLen);
  const base = [].concat(...tops), map = [];
  for (let i = 0; i < U.length / 2; i++) { if (i < base.length) map.push(base[i]); else { const f = at(S, U[i * 2], U[i * 2 + 1], h, sg); map.push(sink.v(M, f.p, f.n, mat, tint, innerRings[0] === bevelRings[0] ? 80 : 0, ex)); } }
  for (let i = 0; i < T.length; i += 3) sink.tri(map[T[i]], map[T[i + 1]], map[T[i + 2]]);
  return { outer: bevelRings[0], holes: bevelRings.slice(1), h };
}
/** 只有一层面（板缝底、板背、漆块） */
export function sheet(K, S, sg, poly, o) {
  const sink = K[o.to || 'main'], M = K.M, flip = o.flip ? -1 : 1;
  const rings = [poly.outer, ...poly.holes].map(r => refineRing(S, r, o.tol, o.maxLen)), { U, T } = tess(S, rings, o.tol, o.maxLen), map = [];
  for (let i = 0; i < U.length; i += 2) { const f = at(S, U[i], U[i + 1], o.h, sg); const uv = o.uv ? o.uv(U[i], U[i + 1]) : null; map.push(sink.v(M, f.p, mul(f.n, flip), o.mat, o.tint ?? 128, o.edge ?? 0, o.ex ?? 128, uv ? uv[0] : 0, uv ? uv[1] : 0)); }
  for (let i = 0; i < T.length; i += 3) sink.tri(map[T[i]], map[T[i + 1]], map[T[i + 2]]);
}

/** 铆钉（低圆顶） */
export function rivet(K, p, n, r = 0.07, mat = MAT.GUN, hh = 0.55) {
  const s = K.detail, M = K.M; let x = Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0]); x = norm(x); const y = cross(n, x), seg = 7;
  const top = s.v(M, mad(p, n, r * hh), n, mat, 150, 200), a = [], b = [];
  for (let i = 0; i < seg; i++) { const t = i / seg * 6.2831853, d = add(mul(x, Math.cos(t)), mul(y, Math.sin(t))); a.push(s.v(M, mad(mad(p, d, r), n, -0.01), add(d, mul(n, 0.35)), mat, 128, 90)); b.push(s.v(M, mad(mad(p, d, r * 0.68), n, r * hh * 0.72), add(mul(d, 0.62), n), mat, 140, 200)); }
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; s.quad(a[i], a[j], b[j], b[i]); s.tri(b[i], b[j], top); }
}

/**
 * 装甲板。参数域单位应当接近米。
 * o: { h 顶面高, t 总厚, gd 缝深, gw 缝宽, b 倒角, bo 外缘倒角, wear 磨损带宽, mat, baseMat, under 是否有背面, holes,
 *      seams 分缝折线组, cells [{ring, dh, mat, seams}] 独立小板, rims [{line, w, dh, mat, sp}] 翻边, rv {r, inset, sp} 铆钉, tol, maxLen }
 * 返回 { S, sg, tiles } 供后续贴漆块、喷字和细节件
 */
export function plate(K, S, outline, o = {}) {
  const { h = 0, t = 0.4, gd = 0.1, gw = 0.055, b = 0.04, bo = 0.075, wear = 0.2, mat = MAT.ARMOR, baseMat = mat, under = false, underMat = MAT.INNER, holes = [], seams = [], cells = [], rims = [], tol = 0.014, maxLen = 1.7, rv = null, rimMat = MAT.RIM, tint = 0, to = 'main' } = o;
  const R = rng(K.next() * 7919 + 13), ring = ccw(path(outline)), hs = holes.map(r => ccw(path(r)).reverse());
  const c0 = ring[0], cc = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
  const sg = inside(cc, ring) ? sgnAt(S, cc[0], cc[1]) : sgnAt(S, c0[0], c0[1]);
  const full = [ring, ...hs], tintOf = (k = 1) => Math.max(0, Math.min(255, Math.round(128 + tint + (R() - 0.5) * 120 * k)));
  const parts = []; let mainP = [{ outer: ring, holes: hs }], cut = [];
  for (const r of rims) {
    const line = r.line, q = pInter(full, thicken(S, line, r.w * 2, false));
    q.forEach(e => parts.push({ poly: e, dh: r.dh ?? 0.07, mat: r.mat ?? rimMat, seams: r.seams, rim: r }));
    cut.push(...thicken(S, line, r.w * 2 + gw * 2, false));
  }
  for (const c of cells) {
    const cr = ccw(path(c.ring)), sub = pInter(full, [cr]); // 小板先占位，再从主板里挖出带缝的洞
    const sh = cut.length ? [].concat(...sub.map(e => pDiff([e], cut))) : sub;
    sh.forEach(e => parts.push({ poly: e, dh: c.dh ?? 0, mat: c.mat ?? mat, seams: c.seams, cell: c }));
  }
  if (cells.length) cut = cut.concat(...cells.map(c => pOffset([ccw(path(c.ring))], c.gw ?? gw).map(e => e.outer)));
  if (cut.length) mainP = pDiff(full, cut);
  const thick = ls => [].concat(...ls.map(l => thicken(S, l, gw)));
  let list = [];
  const ms = seams.length ? pDiff(mainP, thick(seams)) : mainP; ms.forEach(e => list.push({ poly: e, dh: 0, mat }));
  parts.forEach(p => { const cs = [...(p.seams || []), ...(p.rim ? seams : [])]; (cs.length ? pDiff([p.poly], thick(cs)) : [p.poly]).forEach(e => list.push({ ...p, poly: e })); });
  const split = list.length > 1, tiles = [], ref = split ? ring : null;
  for (const e of list) {
    if (Math.abs(area(e.poly.outer)) < 0.004) continue;
    const isRim = !!e.rim, r = slab(K, S, sg, e.poly, { h: h + e.dh, hb: split ? h - gd - 0.02 : h - t, mat: e.mat, tint: tintOf(isRim ? 0.4 : 1), ex: Math.floor(R() * 255), b, bo, wear: isRim ? 0.05 : wear, tol, maxLen, ref, to, edge: e.cell?.edge ?? o.edge });
    if (r) tiles.push({ ...r, rim: isRim, mat: e.mat, dh: e.dh });
  }
  if (split) {
    const inner = [].concat(...tiles.map(q => pOffset([q], -0.05))), fl = inner.length ? pDiff(full, inner) : [];
    fl.forEach(e => sheet(K, S, sg, e, { h: h - gd, mat: MAT.INNER, tol: tol * 1.6, maxLen: maxLen * 1.5, edge: 0, to }));
    for (const r of full) { // 底层侧壁
      const rr = refineRing(S, r, tol, maxLen), n = rr.length, js = rr.map(p => J(S, p[0], p[1])), sink = K[to], tn = tintOf(0.5);
      const en = rr.map((p, i) => { const q = rr[(i + 1) % n], j = js[i]; return mul(cross(j.Nu, norm(add(mul(j.Su, q[0] - p[0]), mul(j.Sv, q[1] - p[1])))), -1); });
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n, eo = en[i], pv = en[(i + n - 1) % n], nx = en[k], na = dot(eo, pv) > COS35 ? norm(add(eo, pv)) : eo, nb = dot(eo, nx) > COS35 ? norm(add(eo, nx)) : eo;
        const ua = mul(js[i].Nu, sg), ub = mul(js[k].Nu, sg), Pa = mad(js[i].P, na, -0.02), Pb = mad(js[k].P, nb, -0.02);
        const A = sink.v(K.M, mad(Pa, ua, h - gd), na, baseMat, tn, 60), B = sink.v(K.M, mad(Pb, ub, h - gd), nb, baseMat, tn, 60);
        const C = sink.v(K.M, mad(Pa, ua, h - t + 0.04), na, baseMat, tn, 220), D = sink.v(K.M, mad(Pb, ub, h - t + 0.04), nb, baseMat, tn, 220);
        sink.quad(A, B, D, C);
        const E = sink.v(K.M, mad(mad(Pa, ua, h - t), na, -0.05), sub(mul(na, 0.5), ua), baseMat, tn, 220), F = sink.v(K.M, mad(mad(Pb, ub, h - t), nb, -0.05), sub(mul(nb, 0.5), ub), baseMat, tn, 220);
        sink.quad(C, D, F, E);
      }
    }
  }
  if (under) sheet(K, S, sg, { outer: ring, holes: hs }, { h: h - t, mat: underMat, tol: tol * 2, maxLen: maxLen * 1.4, flip: true, to, tint: 110 });
  const out = { S, sg, tiles, ring, h, K };
  if (rv) rivets(out, rv);
  for (const r of rims) if (r.sp) {
    for (const q of along(r.line.map(p => p), r.sp)) {
      const j = J(S, q[0], q[1]), e = norm(add(mul(j.Su, q[2]), mul(j.Sv, q[3]))); let d = toUV(j, mul(cross(j.Nu, e), r.w * 0.5)), u = [q[0] + d[0], q[1] + d[1]];
      if (!inside(u, ring)) u = [q[0] - d[0], q[1] - d[1]]; if (!inside(u, ring)) continue;
      const f = at(S, u[0], u[1], h + (r.dh ?? 0.07), sg); rivet(K, f.p, f.n, r.r ?? 0.05, MAT.GUN);
    }
  }
  return out;
}
/** 每块小板四角（以及长边上按间距）打铆钉 */
export function rivets(pl, { r = 0.06, inset = 0.26, sp = 0, mat = MAT.GUN, prob = 1, rim = false } = {}) {
  const { S, sg, tiles, K } = pl, R = rng(K.next() * 31 + 7);
  for (const tl of tiles) {
    if (tl.rim && !rim) continue;
    for (const e of pOffset([{ outer: tl.outer, holes: tl.holes }], -inset)) {
      const q = e.outer, n = q.length, cor = [];
      for (let i = 0; i < n; i++) { const a = q[(i + n - 1) % n], p = q[i], b = q[(i + 1) % n], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; if ((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1) < 0.78) cor.push(i); }
      const put = p => { if (R() > prob) return; const f = at(S, p[0], p[1], tl.h, sg); rivet(K, f.p, f.n, r, mat); };
      cor.forEach(i => put(q[i]));
      if (sp) for (let c = 0; c < cor.length; c++) {
        const seg = []; let i = cor[c]; const end = cor[(c + 1) % cor.length]; seg.push(q[i]); do { i = (i + 1) % n; seg.push(q[i]); } while (i !== end && seg.length < n + 1);
        const L = seg.reduce((s, p, k) => k ? s + Math.hypot(p[0] - seg[k - 1][0], p[1] - seg[k - 1][1]) : 0, 0); if (L < sp * 1.5) continue;
        along(seg, sp, false, 1).forEach(p => put(p));
      }
    }
  }
}
/** 在已有甲板上贴一块漆（红、白条等）：被板缝自然断开 */
export function paint(pl, ring, mat, o = {}) {
  const { S, sg, tiles, K } = pl, rr = Array.isArray(ring[0][0]) ? ring : [ccw(path(ring))];
  for (const tl of tiles) {
    if (tl.rim && !o.rim) continue;
    for (const e of pInter([tl.outer, ...tl.holes], rr)) if (Math.abs(area(e.outer)) > 0.003) sheet(K, S, sg, e, { h: tl.h + 0.018, mat, tol: 0.006, maxLen: 1.7, to: 'over', tint: 128, ex: o.ex ?? 128 });
  }
}
/** 沿折线的漆条 */
export const stripe = (pl, line, w, mat, o) => paint(pl, thicken(pl.S, line, w, false), mat, o);
/** 贴图喷字：中心 (u, v)，尺寸 w×h（米），rot 度，r = 图集矩形 [u0, v0, u1, v1]（v 向上） */
export function decal(pl, u, v, w, hh, rot, r, o = {}) {
  const { S, sg, tiles, K } = pl, c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180), mir = (o.mirror ? -1 : 1) * (K.side > 0 && o.auto !== false ? -1 : 1) * (sg < 0 ? -1 : 1);
  const quad = ccw([[-w / 2, -hh / 2], [w / 2, -hh / 2], [w / 2, hh / 2], [-w / 2, hh / 2]].map(p => [u + p[0] * c - p[1] * s, v + p[0] * s + p[1] * c]));
  const uv = (a, b) => { const x = a - u, y = b - v; let q = (x * c + y * s) / w * mir + 0.5; const z = (-x * s + y * c) / hh + 0.5; return [r[0] + (r[2] - r[0]) * q, r[1] + (r[3] - r[1]) * z]; };
  for (const tl of tiles) {
    if (tl.rim && !o.rim) continue;
    for (const e of pInter([tl.outer, ...tl.holes], [quad])) sheet(K, S, sg, e, { h: tl.h + (o.lift ?? 0.024), mat: o.mat ?? MAT.WHITE, tol: 0.007, maxLen: 1.7, to: 'decal', uv, tint: o.tint ?? 128 });
  }
}
export { J, toUV };
