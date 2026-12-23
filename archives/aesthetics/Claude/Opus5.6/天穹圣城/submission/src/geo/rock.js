// 浮岩：以圆柱坐标的位移面生成倒锥岩体（层理、崖柱、碎块、裂隙），以及碎石与树根。
import { PI, TAU, DEG, sat, clamp, lerp, smooth, noise3, fbm3, ridge3, worley3, hash3, angDiff, rng, norm, cross, sub, add, mul, catmull } from './util.js';
import { L, T, RY, RX, RZ, S, chain, alignY } from './builder.js';
import { tube } from './kit.js';
import { Rw } from './layout.js';

const curve = keys => v => { // 单调键的 Catmull 插值
  let i = 0; while (i < keys.length - 2 && keys[i + 1][0] < v) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)], t = sat((v - b[0]) / (c[0] - b[0])), h = c[0] - b[0];
  const m0 = (c[1] - a[1]) / (c[0] - a[0] || 1) * h, m1 = (d[1] - b[1]) / (d[0] - b[0] || 1) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m1;
};
export const PROF_MAIN = curve([[0, 1], [0.1, 0.99], [0.24, 0.945], [0.38, 0.84], [0.52, 0.665], [0.66, 0.455], [0.8, 0.255], [0.9, 0.125], [0.97, 0.045], [1, 0.012]]);
export const PROF_SAT = curve([[0, 1], [0.08, 0.99], [0.2, 0.9], [0.36, 0.71], [0.52, 0.5], [0.68, 0.32], [0.82, 0.18], [0.93, 0.07], [1, 0.01]]);

/** 岩面场：给出半径、苔藓与色调 */
export function rockField(o) {
  const { R0, D, seed = 1, prof = PROF_SAT, k = 1, cx = 0, cz = 0, top = 0, extra = null } = o;
  const sx = seed * 13.7, sy = seed * 7.3, sz = seed * 3.1, F = { r: 0, tone: 0, crack: 0 };
  return (th, y) => {
    const v = clamp((top - y) / D, 0, 1), s = Math.sin(th), c = Math.cos(th), r0 = R0(th); let r = r0 * prof(v);
    const mid = smooth(0, 0.07, v), low = 1 - smooth(0.86, 1, v), A = Math.min(1, r / (r0 * 0.5)) * mid;
    // 大起伏与崖柱
    r *= 1 + 0.16 * fbm3(s * 1.5 + sx, v * 2.2 + sy, c * 1.5 + sz, 2) * mid;
    if (extra) r = extra(th, y, r);
    let x = s * r + cx, z = c * r + cz; const q = 1 / k;
    r += (ridge3(x * 0.021 * q + sx, y * 0.006 * q, z * 0.021 * q + sz, 3) - 0.55) * 21 * k * A;
    // 层理：一层层软硬不同的岩带
    const w = y + 7 * k * noise3(x * 0.012 * q, y * 0.01 * q + sy, z * 0.012 * q) + x * 0.045, hL = 7.2 * k, u = w / hL, i = Math.floor(u), f = u - i;
    const h0 = hash3(i, seed, 3), h1 = hash3(i + 1, seed, 3); const st = lerp(h0, h1, smooth(0.72, 1, f));
    r += (st - 0.5) * 6.2 * k * A;
    const u2 = w / (1.9 * k), i2 = Math.floor(u2); r += (hash3(i2, seed, 9) - 0.5) * 1.25 * k * A * smooth(0, 0.18, u2 - i2);
    // 碎块面
    x = s * r + cx; z = c * r + cz;
    const n = worley3((x + 3 * noise3(x * 0.05, y * 0.05, z * 0.05)) * 0.072 * q + sx, y * 0.045 * q + sy, z * 0.072 * q + sz); const e = n.f2 - n.f1; r += ((n.id - 0.5) * 6.4 - (1 - smooth(0, 0.13, e)) * 2.6) * k * A; F.crack = 1 - smooth(0, 0.1, e);
    const m = worley3(x * 0.21 * q + sz, y * 0.13 * q, z * 0.21 * q + sx); r += ((m.id - 0.5) * 1.9 - (1 - smooth(0, 0.1, m.f2 - m.f1)) * 0.9) * k * Math.min(1, A * 1.2);
    r += fbm3(x * 0.16 * q, y * 0.2 * q, z * 0.16 * q, 3) * 1.5 * k * Math.min(1, A + 0.15);
    F.r = Math.max(0.05, r); F.tone = h0; return F;
  };
}

/** 主岛岩体：正面有一段直立的“船首”，用来开神像龛 */
export const NICHE = { a: 0, w: 30, y0: -96, ys: -48, d: 15, r: 176 };
export const OLDGATE = { a: 27 * DEG, w: 17, y0: -118, ys: -104, d: 30, r: 158 };
const mainR0 = t => Rw(t) + 4.2;
export const mainRock = rockField({
  R0: mainR0, D: 226, seed: 3, prof: PROF_MAIN, k: 1.15, extra: (th, y, r) => {
    const a = Math.abs(angDiff(th, NICHE.a)); let w = 1 - smooth(8.2 * DEG, 15 * DEG, a);
    if (w > 0) { const t = y > -112 ? NICHE.r + 6 : (NICHE.r + 6) * (1 - smooth(-112, -196, y) * 0.86) * (1 - smooth(-172, -212, y)); r = lerp(r, Math.max(r, t), w); }
    w = 1 - smooth(5.5 * DEG, 11 * DEG, Math.abs(angDiff(th, OLDGATE.a)));
    if (w > 0) { const t = y > -124 ? OLDGATE.r + 3 : (OLDGATE.r + 3) * (1 - smooth(-124, -185, y) * 0.75) * (1 - smooth(-165, -205, y)); r = lerp(r, Math.max(r * 0.985, t), w); }
    return r;
  }
});
/** 龛与古拱门周围把岩面收平，便于开洞；洞口内不生成岩面 */
export function mainR(th, y) {
  const F = mainRock(th, y); let r = F.r;
  for (const N of [NICHE, OLDGATE]) {
    const da = angDiff(th, N.a) * N.r, hw = N.w / 2, top = N.ys + hw * 1.25, ex = Math.abs(da) - hw, ey = Math.max(N.y0 - 2 - y, y - top), e = Math.max(ex, ey), k = 1 - smooth(1, 9, e);
    if (k > 0) r = lerp(r, N.r / Math.max(0.6, Math.cos(da / N.r)) + 0.6, k * 0.94);
  }
  return r;
}
export const inOpening = (N, th, y) => { const x = angDiff(th, N.a) * N.r, hw = N.w / 2 - 0.4; if (Math.abs(x) > hw || y < N.y0 + 0.3) return false; if (y < N.ys) return true; return Math.hypot(x, y - N.ys) < hw; };

/** 把位移面写成网格。cols 为角度分段，rows 为 y 序列 */
export function rockMesh(g, rfn, o) {
  const { a0 = 0, a1 = TAU, nT, ys, tint = [1, 1, 1], moss = () => 0, skip = null, cx = 0, cz = 0, y0 = 0, field = null, layer = L.ROCK, wet = null, dy = null } = o;
  const nY = ys.length, W = nT + 3, H = nY, R = new Float32Array(W * H), TN = new Float32Array(W * H), CR = new Float32Array(W * H), da = (a1 - a0) / nT;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const th = a0 + (i - 1) * da; const f = field ? field(th, ys[j]) : null; R[j * W + i] = rfn ? rfn(th, ys[j]) : f.r; if (f) { TN[j * W + i] = f.tone; CR[j * W + i] = f.crack; } }
  const cs = [], sn = []; for (let i = 0; i < W; i++) { const t = a0 + (i - 1) * da; cs.push(Math.cos(t)); sn.push(Math.sin(t)); }
  const P = (i, j) => { const r = R[j * W + i]; return [sn[i] * r + cx, ys[j] + y0 + (dy ? dy(a0 + (i - 1) * da, ys[j]) : 0), cs[i] * r + cz]; };
  const idx = new Int32Array(W * H).fill(-1); g.mat(layer, tint, 0);
  for (let j = 0; j < H; j++) for (let i = 1; i < W - 1; i++) {
    const p = P(i, j), a = P(i + 1, j), b = P(i - 1, j), c = P(i, Math.max(0, j - 1)), d = P(i, Math.min(H - 1, j + 1));
    let n = norm(cross(sub(a, b), sub(c, d))); if (n[0] * sn[i] + n[2] * cs[i] < 0 && Math.abs(n[1]) < 0.9) n = mul(n, -1);
    const th = a0 + (i - 1) * da, t = TN[j * W + i], cr = CR[j * W + i], k = (0.86 + 0.3 * t) * (1 - 0.35 * cr), hue = (hash3(Math.floor(t * 9999), 5, 1) - 0.5) * 0.12;
    g.c = [Math.min(255, tint[0] * k * (1 + hue) * 128) | 0, Math.min(255, tint[1] * k * 128) | 0, Math.min(255, tint[2] * k * (1 - hue) * 128) | 0];
    g.par = [clamp(moss(p, n, th) * 255, 0, 255) | 0, 0, 0]; g.wet = wet ? clamp(wet(p, th) * 127, 0, 127) | 0 : 0;
    idx[j * W + i] = g.v(p[0], p[1], p[2], n[0], n[1], n[2], th * 60, p[1]);
  }
  for (let j = 0; j < H - 1; j++) for (let i = 1; i < W - 2; i++) {
    const th = a0 + (i - 0.5) * da, y = (ys[j] + ys[j + 1]) / 2; if (skip && skip(th, y)) continue;
    g.cur.quad(idx[j * W + i], idx[j * W + i + 1], idx[(j + 1) * W + i + 1], idx[(j + 1) * W + i]);
  }
  g.wet = 0;
}
/** 沿轮廓等距的 y 序列 */
export function profileRows(prof, R, D, step, top = 0) {
  const ys = [], N = 400; let acc = 0, pr = R, py = top; ys.push(top);
  for (let i = 1; i <= N; i++) { const v = i / N, r = R * prof(v), y = top - D * v; acc += Math.hypot(r - pr, y - py); if (acc >= step) { ys.push(y); acc = 0; } pr = r; py = y; }
  if (ys[ys.length - 1] > top - D + 0.01) ys.push(top - D);
  return ys;
}

/** 小块漂浮岩石 / 碎石原型 */
export function boulder(g, r, seed, o = {}) {
  const { seg = 18, rows = 12, layer = L.ROCK, tint = [1, 1, 1], sx = 1, sy = 1, sz = 1, moss = 0.4 } = o, V = [];
  g.mat(layer, tint, 0);
  const p = (a, b) => { const x = Math.sin(b) * Math.sin(a), y = Math.cos(b), z = Math.sin(b) * Math.cos(a); const w = worley3(x * 1.4 + seed, y * 1.4, z * 1.4 - seed); let k = 1 + (w.id - 0.5) * 0.5 - (1 - smooth(0, 0.16, w.f2 - w.f1)) * 0.1 + 0.16 * fbm3(x * 2.6 + seed, y * 2.6, z * 2.6, 3); return [x * r * k * sx, y * r * k * sy, z * r * k * sz]; };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const a = TAU * (i % seg) / seg, b = PI * j / rows, e = 0.04, q = p(a, b); const n0 = j === 0 ? [0, 1, 0] : j === rows ? [0, -1, 0] : norm(cross(sub(p(a, b + e), p(a, b - e)), sub(p(a + e, b), p(a - e, b)))); const n = n0[0] * q[0] + n0[1] * q[1] + n0[2] * q[2] < 0 ? mul(n0, -1) : n0;
    g.par = [clamp((n[1] * 1.3 - 0.3) * moss * 255, 0, 255) | 0, 0, 0]; V.push(g.v(q[0], q[1], q[2], n[0], n[1], n[2], a * r, b * r));
  }
  const W = seg + 1; for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) g.cur.quad(V[j * W + i], V[j * W + i + 1], V[(j + 1) * W + i + 1], V[(j + 1) * W + i]);
}

/** 树根：从 a 出发，朝 dir 蜿蜒下垂，带分叉 */
export function root(g, a, dir, L0, r0, seed, depth = 2, o = {}) {
  const R = rng(seed), pts = [a]; let d = norm(dir), p = a; const n = 12, st = L0 / n;
  for (let i = 0; i < n; i++) { d = norm(add(d, [R.r(-0.35, 0.35), R.r(-0.3, 0.12) - (o.gravity ?? 0.12), R.r(-0.35, 0.35)])); p = add(p, mul(d, st)); if (o.clampFn) p = o.clampFn(p); pts.push(p); }
  const c = catmull(pts, depth > 1 ? n * 3 : depth ? n * 2 : n + 4); tube(g, c, t => r0 * (1 - t * 0.88) * (1 + 0.12 * Math.sin(t * 40 + seed)), r0 > .7 ? 8 : r0 > .35 ? 6 : r0 > .16 ? 5 : 3, { cap: false });
  if (depth > 0) for (let k = 0; k < 3; k++) { const i = R.i(3, n - 2), q = pts[i]; root(g, q, add(norm(sub(pts[i + 1], q)), [R.r(-0.9, 0.9), R.r(-0.7, 0.2), R.r(-0.9, 0.9)]), L0 * R.r(0.35, 0.6), r0 * R.r(0.35, 0.55), seed * 7 + k * 13 + 1, depth - 1, o); }
}
