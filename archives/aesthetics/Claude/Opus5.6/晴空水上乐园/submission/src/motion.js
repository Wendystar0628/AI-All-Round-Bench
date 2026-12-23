// 全部运动轨迹：每条滑道预先算出一趟完整行程（出发 → 滑行 → 漏斗/巨碗/半管 → 入水 → 漂到回收口），运行时只按时间取样。
import { FUNNEL, BOWL, HALFPIPE } from '../shared/layout.js';
export const DT = 1 / 30;
const cl = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// 以 (up, forward) 组成四元数
export function basisQ(u, f, o = [0, 0, 0, 1]) {
  let rx = u[1] * f[2] - u[2] * f[1], ry = u[2] * f[0] - u[0] * f[2], rz = u[0] * f[1] - u[1] * f[0]; let l = Math.hypot(rx, ry, rz); if (l < 1e-5) { rx = 1; ry = rz = 0; l = 1; } rx /= l; ry /= l; rz /= l;
  const fx = ry * u[2] - rz * u[1], fy = rz * u[0] - rx * u[2], fz = rx * u[1] - ry * u[0]; const m00 = rx, m10 = ry, m20 = rz, m01 = u[0], m11 = u[1], m21 = u[2], m02 = fx, m12 = fy, m22 = fz, tr = m00 + m11 + m22;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); o[3] = 0.25 / s; o[0] = (m21 - m12) * s; o[1] = (m02 - m20) * s; o[2] = (m10 - m01) * s; } else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); o[3] = (m21 - m12) / s; o[0] = 0.25 * s; o[1] = (m01 + m10) / s; o[2] = (m02 + m20) / s; } else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); o[3] = (m02 - m20) / s; o[0] = (m01 + m10) / s; o[1] = 0.25 * s; o[2] = (m12 + m21) / s; } else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); o[3] = (m10 - m01) / s; o[0] = (m02 + m20) / s; o[1] = (m12 + m21) / s; o[2] = 0.25 * s; } return o;
}
export const yawQ = a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
export const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const axisQ = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };

// 轨迹表：[x,y,z,ux,uy,uz,t] 按弧长排列
export class Path {
  constructor(a, dx = 0) { this.a = a; this.n = a.length / 7; this.dx = dx; this.dur = a[a.length - 1]; }
  at(t) { const a = this.a; let lo = 0, hi = this.n - 1; if (t <= 0) lo = 0; else if (t >= this.dur) lo = this.n - 2; else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m * 7 + 6] <= t) lo = m; else hi = m; } } lo = Math.min(lo, this.n - 2); const i = lo * 7, j = i + 7, k = cl((t - a[i + 6]) / Math.max(1e-5, a[j + 6] - a[i + 6]), 0, 1); const p = [lerp(a[i], a[j], k) + this.dx, lerp(a[i + 1], a[j + 1], k), lerp(a[i + 2], a[j + 2], k)], u = norm([lerp(a[i + 3], a[j + 3], k), lerp(a[i + 4], a[j + 4], k), lerp(a[i + 5], a[j + 5], k)]); const f = norm([a[j] - a[i], a[j + 1] - a[i + 1], a[j + 2] - a[i + 2]]), v = Math.hypot(a[j] - a[i], a[j + 1] - a[i + 1], a[j + 2] - a[i + 2]) / Math.max(1e-4, a[j + 6] - a[i + 6]); return { p, u, f, v, s: (lo + k) * 0.25 }; }
}
// 行程：等时间步的位置/上方向/前方向/缩放
class Journey {
  constructor() { this.F = []; this.mark = {}; }
  push(p, u, f, s = 1) { this.F.push([p[0], p[1], p[2], u[0], u[1], u[2], f[0], f[1], f[2], s]); }
  get t() { return this.F.length * DT; }
  joint(w = 9) { (this.J ||= []).push([this.F.length, w]); }
  bake() { // 衔接处做局部平滑，位置与姿态连续
    const F = this.F, n = F.length; for (const [c, w] of this.J || []) for (let it = 0; it < 3; it++) { const old = F.map(v => v); for (let i = Math.max(1, c - w * 2); i < Math.min(n - 1, c + w * 2); i++) { const e = 1 - Math.abs(i - c) / (w * 2), r = Math.round(e * w * 0.5); if (r < 1) continue; const q = new Array(10).fill(0); let m = 0; for (let j = -r; j <= r; j++) { const o = old[cl(i + j, 0, n - 1)]; for (let k = 0; k < 10; k++) q[k] += o[k]; m++; } F[i] = q.map(v => v / m); } }
    this.n = n; this.dur = (n - 1) * DT; this.d = new Float32Array(n * 10); F.forEach((v, i) => this.d.set(v, i * 10)); delete this.F; return this;
  }
  at(t, o) { const x = cl(t / DT, 0, this.n - 1.001), i = Math.floor(x), k = x - i, d = this.d, a = i * 10; o ||= { p: [0, 0, 0], u: [0, 1, 0], f: [0, 0, 1], s: 1 }; for (let q = 0; q < 3; q++) { o.p[q] = d[a + q] + (d[a + 10 + q] - d[a + q]) * k; o.u[q] = d[a + 3 + q] + (d[a + 13 + q] - d[a + 3 + q]) * k; o.f[q] = d[a + 6 + q] + (d[a + 16 + q] - d[a + 6 + q]) * k; } o.u = norm(o.u); o.f = norm(o.f); o.s = d[a + 9] + (d[a + 19] - d[a + 9]) * k; return o; }
}
const SIT = 0.16; // 泳圈坐在槽底薄水上
function ridePath(J, P, r, { pre = true, t0 = 0, t1 = P.dur, rate = 1 } = {}) {
  if (pre) { const a = P.at(0); for (let i = 0; i < 1.1 / DT; i++) { const k = i * DT / 1.1, q = 1 - k * k; J.push([a.p[0] - a.f[0] * q * 1.1 - a.u[0] * (r - SIT), a.p[1] - a.u[1] * (r - SIT) + q * 0.15, a.p[2] - a.f[2] * q * 1.1 - a.u[2] * (r - SIT)], a.u, a.f, ss(0, 0.5, k)); } }
  J.mark.go = J.t; for (let t = t0; t < t1; t += DT * rate) { const a = P.at(t); J.push(a.p.map((v, i) => v - a.u[i] * (r - SIT)), a.u, a.f); }
}
// 冲进水池：减速、起伏、漂到回收口
function splashdown(J, P, r, pool, lev, { portal = 1.5, vb, v0 } = {}) {
  const e = P.at(P.dur), y0 = e.p[1] - e.u[1] * (r - SIT); J.mark.splash = J.t; const pts = [[e.p[0], e.p[2]], ...pool]; const l = pts[pts.length - 1]; pts.push([l[0], l[1] + portal]); drift(J, pts, y0, lev, v0 ?? e.v, e.u, e.f, { vb }); }
function drift(J, pts, y0, lev, v0, u0, f0, { vb = 0.95, dr = 0.30 } = {}) {
  const seg = [], P = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]; for (let k = 0; k < 24; k++) { const t = k / 24, t2 = t * t, t3 = t2 * t; P.push([0, 1].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); } } P.push(pts[pts.length - 1]); const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = S[S.length - 1];
  let s = 0, v = v0 * 0.92, t = 0, i = 0; while (s < L - 0.02 && t < 40) { while (i < P.length - 2 && S[i + 1] < s) i++; const k = cl((s - S[i]) / Math.max(1e-4, S[i + 1] - S[i]), 0, 1), x = lerp(P[i][0], P[i + 1][0], k), z = lerp(P[i][1], P[i + 1][1], k); const dive = Math.exp(-3.2 * t) * (y0 - lev) + (t > 0 ? -0.34 * Math.exp(-2.4 * t) * Math.sin(t * 7.5) : 0), bob = 0.03 * Math.sin(t * 2.3) * ss(1, 3, t); const f = norm([P[i + 1][0] - P[i][0], 0, P[i + 1][1] - P[i][1]]), pit = 0.42 * Math.exp(-2.2 * t) * Math.sin(t * 6.4 + 0.4), b = ss(0, 0.6, t); const u = norm([lerp(u0[0], -f[0] * pit + 0.03 * Math.sin(t * 1.7), b), lerp(u0[1], 1, b), lerp(u0[2], -f[2] * pit + 0.03 * Math.cos(t * 1.9), b)]);
    J.push([x, lev - 0.09 + dive + bob, z], u, [lerp(f0[0], f[0], ss(0, 0.8, t)), 0, lerp(f0[2], f[2], ss(0, 0.8, t))], 1 - ss(L - 0.5, L, s)); v += (-(v * v) * dr - 0.7 * (v - vb)) * DT; v = Math.max(v, vb * 0.7); s += v * DT; t += DT; }
}
function funnelRide(J) { // 侧放漏斗：重力摆荡，摆幅渐小，慢慢滑向漏斗底部
  const F = FUNNEL, len = F.x0 - F.x1; let u = 0.055, ph = -2.35, w = 0.9, t = 0; J.joint(8); while (u < 0.985 && t < 14) { const cy = lerp(F.y0, F.y1, Math.pow(u, 0.92)), R = F.r1 + (F.r0 - F.r1) * Math.pow(1 - u, 1.12) - 0.12, x = F.x0 - u * len; const vx = 1.35 + 2.6 * Math.exp(-t * 1.3) + 3.2 * ss(0.8, 1, u); const n = norm([0.28, Math.cos(ph), -Math.sin(ph)]), f = norm([-vx, R * w * Math.sin(ph), R * w * Math.cos(ph)]); J.push([x, cy - R * Math.cos(ph), F.z + R * Math.sin(ph)], n, f); w += (-(15.5 / R) * Math.sin(ph) - (0.13 + 0.7 * ss(0.65, 1, u)) * w) * DT; ph += w * DT; u += vx / len * DT; t += DT; } J.joint(8); }
function bowlRide(J) { const b = BOWL, py = q => b.hole + (b.rim - b.hole) * Math.pow(cl((q - b.rh) / (b.r - b.rh), 0, 1), 1.9); let th = Math.atan2(-1.6, 7.4), t = 0; const T = 8.6; J.joint(7); J.mark.bowl = J.t; let q = 7.5; while (t < T) { q = 0.95 + 6.55 * (1 - Math.pow(t / T, 1.35)); const v = lerp(9.2, 6.0, t / T), om = Math.min(v / q, 5.6), x = b.x + Math.cos(th) * q, z = b.z + Math.sin(th) * q; const g = q > b.rh ? 1.9 * (b.rim - b.hole) / (b.r - b.rh) * Math.pow(cl((q - b.rh) / (b.r - b.rh), 0, 1), 0.9) : 0.1, u = norm([-Math.cos(th) * (g + 0.12), 1, -Math.sin(th) * (g + 0.12)]), f = norm([-Math.sin(th), -0.05, Math.cos(th)]); J.push([x + u[0] * 0.14, py(q) + 0.14 * u[1], z + u[2] * 0.14], u, f); th += om * DT; t += DT; }
  J.joint(5); J.mark.drop = J.t; let y = py(q) + 0.14, vy = 0; while (y > b.y1) { q *= 0.965; th += 3.2 * DT; const sw = 0.25 * Math.exp(-t * 0.1); J.push([b.x + Math.cos(th) * q, y, b.z + Math.sin(th) * q], norm([-Math.cos(th) * sw, 1, -Math.sin(th) * sw]), [-Math.sin(th), 0, Math.cos(th)]); vy += 9.8 * DT; y -= vy * DT; } return [b.x + Math.cos(th) * q, b.z + Math.sin(th) * q, th]; }
export function pipePoint(s) { const h = HALFPIPE, xc = (h.x0 + h.x1) / 2, g = Math.sign(s) || 1, a = Math.abs(s); if (a < 2.5) return [xc + s, h.y, 0, 1, 0]; const al = (a - 2.5) / 12; if (al < Math.PI / 2) return [xc + g * (2.5 + 12 * Math.sin(al)), h.y + 12 - 12 * Math.cos(al), -g * Math.sin(al), Math.cos(al), al * g]; return [xc + g * 14.5, h.y + 12 + (al - Math.PI / 2) * 12, -g, 0, Math.PI / 2 * g]; }
function pipeRide(J) { let s = 18.9, v = -4.5, t = 0; J.joint(9); const z0 = -61, z1 = -57; const T = 14.5; while (t < T) { const [x, y, nx, ny, al] = pipePoint(s), z = lerp(z0, z1, ss(3, T - 1, t)); J.push([x + nx * 0.14, y + ny * 0.14, z], [nx, ny, 0], norm([-ny, nx, 0.12])); const br = ss(T - 4.5, T - 1, t); v += (-8.2 * Math.sin(al) - 0.10 * v - br * (1.8 * v + 2.4 * s * 0.5)) * DT; s += v * DT; t += DT; } J.joint(9); }

export class Motion {
  constructor(park) {
    this.park = park; const R = park.rides; this.path = {}; for (const id in R) if (!R[id].lanes) this.path[id] = new Path(R[id].p); this.J = {}; BOWL.y1 = R.bowl.lev; const P = this.path;
    for (const id of ['loop', 'helixA', 'helixB', 'forest', 'hole', 'family', 'twinA', 'twinB', 'coaster']) { const J = new Journey(), r = R[id]; ridePath(J, P[id], r.r); J.joint(4); splashdown(J, P[id], r.r, r.pool, r.lev, { portal: id === 'family' ? 1.9 : 1.5, vb: id === 'coaster' ? 1.5 : 0.95 }); this.J[id] = J.bake(); }
    { const J = new Journey(); ridePath(J, P.funnel, R.funnel.r); funnelRide(J); ridePath(J, P.funnelOut, R.funnelOut.r, { pre: false }); J.joint(4); splashdown(J, P.funnelOut, R.funnelOut.r, R.funnelOut.pool, -0.25); this.J.funnel = J.bake(); }
    { const J = new Journey(); ridePath(J, P.bowl, R.bowl.r); const [x, z, th] = bowlRide(J); J.mark.splash = J.t; J.joint(3); const pl = R.bowl.pool, l = pl[pl.length - 1]; drift(J, [[x, z], [-92.4, -58.6], l, [l[0], l[1] + 1.5]], 1, 1, 1.6, [0, 1, 0], [-Math.sin(th), 0, Math.cos(th)]); this.J.bowl = J.bake(); }
    { const J = new Journey(); ridePath(J, P.uboard, R.uboard.r); pipeRide(J); ridePath(J, P.uboardOut, R.uboardOut.r, { pre: false }); J.joint(4); splashdown(J, P.uboardOut, R.uboardOut.r, R.uboardOut.pool, -0.25); this.J.uboard = J.bake(); }
    // 并排道：每条道一份行程
    const lanes = (id, zEnd, rates) => { const r = R[id]; return Array.from({ length: r.lanes }, (_, i) => { const x = r.x0 + 0.25 + i * (r.w + 0.25) + r.w / 2, Pt = new Path(r.p, x), J = new Journey(); const k = rates ? rates[i] : 1; const a = Pt.at(0); for (let q = 0; q < 2.2 / DT; q++) { const e = 1 - ss(0, 1.5, q * DT); J.push([a.p[0], a.p[1] + 0.12, a.p[2] - e * 1.2], a.u, a.f, ss(0, 0.6, q * DT)); } J.mark.go = J.t; for (let t = 0; t < Pt.dur; t += DT * k) { const c = Pt.at(t); J.push([c.p[0] + c.u[0] * 0.12, c.p[1] + c.u[1] * 0.12, c.p[2] + c.u[2] * 0.12], c.u, c.f); } J.joint(3); J.mark.splash = J.t; const e = Pt.at(Pt.dur); drift(J, [[x, e.p[2]], [x, lerp(e.p[2], zEnd, 0.5)], [x, zEnd]], e.p[1] + 0.1, -0.25, e.v * k, e.u, e.f, { dr: rates ? 0.2 : 0.3 }); return J.bake(); }); };
    this.J.race = lanes('race', -38.6, [1.0, 1.035, 0.985, 1.06, 1.015, 0.965]); this.J.short = lanes('short', -41);
    { const J = new Journey(), c = park.capsule, a = P.speed.at(0); for (let q = 0; q < 4.5 / DT; q++) { const t = q * DT, k = ss(0, 1.7, t); J.push([c.x, lerp(c.y + 4.3, c.y + 0.12, k) + 0.03 * Math.exp(-3 * Math.max(0, t - 1.7)) * Math.sin(20 * Math.max(0, t - 1.7)), c.z], [0, 1, 0], [0, 0, 1], ss(0, 0.4, t)); } J.mark.go = J.t; const y0 = c.y + 0.12; const st = P.speed; for (let t = 0; t < st.dur; t += DT) { const e = st.at(t), sit = (R.speed.r - SIT) * ss(0.1, 1.0, t), b = ss(0.35, 1.3, t), q = ss(0.15, 0.7, t), u = norm([0, lerp(1, e.u[1], b), lerp(0, e.u[2], b)]), f = norm([0, lerp(0, e.f[1], b), lerp(1, e.f[2], b)]); J.push([e.p[0], lerp(y0 - 4.9 * t * t, e.p[1] - e.u[1] * sit, q), lerp(c.z, e.p[2] - e.u[2] * sit, q)], u, f); } J.mark.end = J.t; const e = st.at(st.dur), yb = e.p[1] - (R.speed.r - SIT); for (let q = 0; q < 2.4 / DT; q++) { const k = q * DT / 2.4; J.push([e.p[0], yb, e.p[2] + 1.35 * (1 - (1 - k) ** 2)], [0, 1, 0], [0, 0, 1], 1 - ss(0.72, 1, k)); } J.joint(3); this.J.speed = J.bake(); }
    // 竞速名次：滑垫越过灯架的时刻
    this.raceCross = this.J.race.map(J => { for (let i = 0; i < J.n; i++) if (J.d[i * 10 + 2] > -45) return i * DT; return J.dur; });
    // 漂流河
    const rv = park.river, n = rv.length - 1; this.riv = rv; this.rivN = n; let L = 0; const S = [0]; for (let i = 0; i < n; i++) { L += Math.hypot(rv[i + 1][0] - rv[i][0], rv[i + 1][1] - rv[i][1]); S.push(L); } this.rivS = S; this.rivL = L;
  }
  riverAt(s, lat = 0) { const n = this.rivN; s = ((s % this.rivL) + this.rivL) % this.rivL; const x = s / this.rivL * n, i = Math.min(n - 1, Math.floor(x)), k = x - i, a = this.riv[i], b = this.riv[i + 1], c = this.riv[(i + 6) % n], d = this.riv[(i - 6 + n) % n]; const f = norm([c[0] - d[0], 0, c[1] - d[1]]); return { p: [lerp(a[0], b[0], k) - f[2] * lat, 0, lerp(a[1], b[1], k) + f[0] * lat], f }; }
  // 河上离某点最近的弧长
  riverS(x, z) { let m = 1e9, r = 0; for (let i = 0; i < this.rivN; i++) { const d = (this.riv[i][0] - x) ** 2 + (this.riv[i][1] - z) ** 2; if (d < m) { m = d; r = i; } } return r / this.rivN * this.rivL; }
}
