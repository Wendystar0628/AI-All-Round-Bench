// 甜点水池：巨大的水果塔。塔皮作池岸，果冻般的池水，一角被银色蛋糕铲托着抽出
import { THREE, shader, U, ENV, COMMON, POND } from '../core/materials.js';
import { PAT, Batch } from '../core/geo.js';
import { Rng, TAU, lerp, clamp, smooth, spline, v3, noise2 } from '../core/util.js';
import { H, STREAM, inNotch } from './layout.js';
import { star, wood, blob } from './kit.js';
import { lantern, rocks, steps, susuki, clump, mushrooms, STONES } from './props.js';

const { x: CX, z: CZ, R, r: RW, y: WY, bottom: BY, wd: WD, half: HA, pull: PULL, lift: LIFT } = POND;
const AW = Math.atan2(WD[1], WD[0]), AF = 12 - CZ, FL = 48;          // 切角方向、前剖面到圆心的距离、花边数
const A_IN = -1.218;                                                  // 溪水入口的方位角
export const OFF = [WD[0] * PULL, LIFT, WD[1] * PULL];
const ro = (y) => lerp(3.42, R - 0.02, smooth(-1.4, 0.2, y) * 0.6 + clamp((y + 1.4) / 1.6) * 0.4);
const ri = (y) => lerp(3.02, RW, smooth(BY, WY, y) * 0.7 + clamp((y - BY) / (WY - BY)) * 0.3);
const dip = (a) => { let d = Math.abs(a - A_IN); d = Math.min(d, Math.abs(d - TAU)); return smooth(0.21, 0.12, d); };   // 溪口处岸沿放低
const inWedge = (x, z, g = 0) => { const dx = x - CX, dz = z - CZ, r = Math.hypot(dx, dz); return dx * WD[0] + dz * WD[1] > r * Math.cos(HA) - g; };
export const inWater = (x, z, m = 0.1) => { const r = Math.hypot(x - CX, z - CZ); return r < RW - m && z < 12 - m && !inWedge(x, z, 0.02 + m * 0.25 / Math.max(r, 0.4)); };
// 外沿 → 花边 → 内壁 的一圈轮廓点，s∈0..1，随方位角起伏
const PROF = [[0, 3.42, -1.38, 0], [0.18, 3.74, -0.55, 0.4], [0.34, 3.90, 0.02, 0.9], [0.42, 3.955, 0.20, 1], [0.50, 3.94, 0.300, 1], [0.57, 3.86, 0.335, 0.85], [0.64, 3.765, 0.318, 0.7], [0.72, 3.69, 0.235, 0.45], [0.80, 3.645, 0.08, 0.15], [0.86, RW, WY, 0], [1, 3.02, BY, 0]];
function rim(a, s) {
  let i = 0; while (i < PROF.length - 2 && s > PROF[i + 1][0]) i++; const p = PROF[i], q = PROF[i + 1], t = clamp((s - p[0]) / (q[0] - p[0])), f = lerp(p[3], q[3], t);
  let r = lerp(p[1], q[1], t), y = lerp(p[2], q[2], t); const w = Math.abs(Math.cos(a * FL * 0.5)), n = noise2(a * 9 + 20, 3) - 0.5; r += f * (0.150 * Math.pow(w, 0.8) - 0.095 + n * 0.02); y += f * f * (0.050 * Math.pow(w, 0.7) - 0.03 + n * 0.022); const d = dip(a); if (y > -0.02) y = lerp(y, Math.min(y, -0.028), d); return [r, y];
}
const ringPt = (a, s) => { let [r, y] = rim(a, s); let x = Math.cos(a) * r, z = Math.sin(a) * r; return [CX + x, y, CZ + z]; };

// 青柠片：皮、白络、瓣与汁胞
export function limeSlice(b, R0, o = {}) {
  const th = o.th ?? R0 * 0.17, c = o.c || '#b2d342', n = o.n ?? 9; b.mat(PAT.fruit, o.peel || '#78b12f', { par: 0.7, line: 1 }); b.lathe([[R0 * 0.93, 0], [R0 * 0.985, th * 0.10], [R0, th * 0.5], [R0 * 0.985, th * 0.90], [R0 * 0.93, th]], 44); b.mat(PAT.fruit, '#dfe6a8', { par: 0.10, line: 0.5 }); b.lathe([[R0 * 0.935, th], [0, th]], 44); b.lathe([[0, 0], [R0 * 0.935, 0]], 44);
  for (const [y, up] of o.both === false ? [[th, 1]] : [[th, 1], [0, -1]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, h = Math.PI / n - 0.045, P = [], r0 = R0 * 0.10, r1 = R0 * 0.845; P.push([Math.cos(a) * r0, Math.sin(a) * r0]); for (let k = 0; k <= 8; k++) { const t = -1 + k / 4, q = a + h * t * 0.96, rr = r1 * (1 - 0.055 * Math.pow(Math.abs(t), 5)); P.push([Math.cos(q) * rr, Math.sin(q) * rr]); }
    b.mat(PAT.fruit, c, { par: 0.16, line: 0.55, jit: 0.05 }); if (up > 0) b.slab(P, y - 0.002, y + R0 * 0.020, R0 * 0.012); else { b.save().S(1, -1, 1); b.slab(P, -0.002, R0 * 0.016, 0); b.restore(); }
    if (up > 0) { b.mat(PAT.fruit, '#cde06c', { par: 0.16, line: 0 }); for (let k = 0; k < 3; k++) { const q = a + (k - 1) * h * 0.55, l = 0.50 + 0.12 * ((i + k) % 3); b.save().T(0, y + R0 * 0.0215, 0).RY(-q); b.slab([[R0 * 0.24, 0], [R0 * (0.24 + l * 0.72), -R0 * 0.026], [R0 * (0.27 + l * 0.80), 0], [R0 * (0.24 + l * 0.72), R0 * 0.026]], -0.001, 0.0006); b.restore(); } }
  }
}
// 杨桃片：五角星，金皮，籽
export function starFruit(b, R0, o = {}) {
  const th = o.th ?? R0 * 0.15, S = (k) => Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * TAU, q = Math.abs(((a / TAU) * 5 + 0.5) % 1 - 0.5) * TAU / 5, v = 0.44, r = R0 * k * Math.min(0.96, (v * Math.sin(Math.PI / 5)) / (Math.sin(q) + v * Math.sin(Math.PI / 5 - q))) * (1 + 0.05 * Math.sin(q * 5)); return [Math.cos(a) * r, Math.sin(a) * r]; });
  b.mat(PAT.fruit, '#e9a92e', { par: 0.7, line: 1 }); b.slab(S(1), 0, th, R0 * 0.02, { bottom: true }); b.mat(PAT.fruit, '#f3d468', { par: 0.22, line: 0.4 }); b.slab(S(0.88), th - 0.001, th + R0 * 0.014, R0 * 0.008); b.mat(PAT.fruit, '#f6e6a4', { par: 0.15, line: 0 }); for (let i = 0; i < 5; i++) { b.save().T(0, th + R0 * 0.0155, 0).RY(-(i / 5) * TAU); b.slab([[R0 * 0.10, -R0 * 0.018], [R0 * 0.72, -R0 * 0.005], [R0 * 0.72, R0 * 0.005], [R0 * 0.10, R0 * 0.018]], -0.001, 0.0006); b.restore(); b.mat(PAT.plain, '#8a5a2c', { par: 0.6, line: 0.5 }); b.save().T(0, th + R0 * 0.016, 0).RY(-((i + 0.5) / 5) * TAU); b.sph(R0 * 0.17, 0, 0, R0 * 0.055, R0 * 0.014, R0 * 0.026, 8); b.restore(); b.mat(PAT.fruit, '#f6e6a4', { par: 0.15, line: 0 }); }
}
export function blueberry(b, x, y, z, s, r) { b.mat(PAT.fruit, r.pick(['#474f8e', '#565f9f', '#3a4178']), { par: 0.7 }); b.sph(x, y, z, s, s * 0.92, s, 16); b.mat(PAT.plain, '#2c3566', { par: 0.2, line: 0.6 }); b.save().T(x, y + s * 0.86, z).RX(r.s(0.5)).RZ(r.s(0.5)); b.lathe([[s * 0.18, 0], [s * 0.44, s * 0.05], [s * 0.38, s * 0.17], [s * 0.25, s * 0.06]], 10, { wave: (a, p) => (p[1] > s * 0.1 ? 1 + 0.16 * Math.sin(a * 5) : 1) }); b.restore(); }
export function mint(b, s, r, n = 5) { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r.s(0.3), L = s * r.r(0.75, 1.1), el = r.r(0.05, 0.38); b.mat(PAT.petal, r.pick(['#57b055', '#6cc163', '#479c52']), { line: 0.9 }); b.save().RY(-a).RZ(el); b.surf(8, 12, (u, v) => { const k = (u - 0.5) * 2, w = L * 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(v * 0.97 + 0.02, 0.72)), 0.8) * (1 + 0.09 * Math.sin(v * 58)); return [v * L, 0.02 * s + L * (0.10 * (1 - k * k) - 0.16 * v * v) + 0.018 * s * Math.abs(Math.sin(v * 22 + Math.abs(k) * 5)), k * w]; }); b.mat(PAT.petal, '#a4dc93', { line: 0 }); b.tube([[0, 0.026 * s + L * 0.10, 0], [L * 0.5, 0.026 * s + L * 0.075, 0], [L * 0.94, 0.02 * s - L * 0.04, 0]], 0.007 * s, 4); b.restore(); } }

// 弧段塔皮。a0..a1；o.front 时在 z=12 处截齐
function crustArc(b, a0, a1, o = {}) {
  const n = Math.round(Math.abs(a1 - a0) / TAU * FL * 14), m = 44; b.mat(PAT.crust, '#e5a855', { par: 0.1, line: 0.8, jit: 0 });
  b.surf(n, m, (u, v) => { const s = v, [r] = rim(lerp(a0, a1, u), s); let A0 = a0, A1 = a1; if (o.f0) A0 = Math.PI - Math.asin(Math.min(1, AF / r)); if (o.f1) A1 = Math.asin(Math.min(1, AF / r)); const a = lerp(A0, A1, u), p = ringPt(a, s); if (p[2] > 12) p[2] = 12; return p; }, { us: 3, vs: 1.6, col: (u, v, p) => { const e = smooth(0.50, 0.60, v) * smooth(0.74, 0.62, v), k = 3 * (Math.pow(Math.abs(Math.cos(lerp(a0, a1, u) * FL * 0.5)), 0.6) - 0.75), d = smooth(0.3, 0.02, v); return [lerp(0.92, 0.80, e * 0.8) - 0.10 * d + 0.03 * k, lerp(0.69, 0.47, e * 0.9) - 0.14 * d + 0.03 * k, lerp(0.37, 0.20, e) - 0.10 * d]; } });
}
// 剖面（局部 r,y 平面的塔皮截面），P(r,y)→世界坐标
function crustCut(b, P, o = {}) {
  const c = '#f3ca80'; b.mat(PAT.crust, c, { par: 0.0, line: 0.9, jit: 0 }); const ys = Array.from({ length: 22 }, (_, i) => lerp(-1.38, 0.32, i / 21)), a = o.a ?? 1.0; const rr = (y) => [ro(y) + (y > 0 ? 0.03 : 0), y < BY ? 0 : y < WY ? ri(y) : lerp(RW, 3.80, clamp((y - WY) / (0.33 - WY)) ** 1.6)];
  b.one(() => { let q = null; for (const y of ys) { const [o1, i1] = rr(y), A = P(o1, y), B = P(Math.max(i1, 0), y), n = [0, 0, 1], e = [b.v(...A, ...(o.n || n), o1 * 1.3 + a, y), b.v(...B, ...(o.n || n), i1 * 1.3 + a, y)]; if (q && !(q.y < BY && y >= BY)) b.q(q[0], q[1], e[1], e[0]); else if (q) { const k = b.v(...P(ri(BY + 1e-4), y), ...(o.n || n), 3.9, y); b.q(q[0], b.v(...P(ri(BY + 1e-4), ys[ys.indexOf(y) - 1]), ...(o.n || n), 3.9, y), k, e[0]); } q = e; q.y = y; } });
  // 底：塔皮与杏仁奶油两层
  b.mat(PAT.crust, c, { par: 0, line: 0.9, jit: 0 }); const flat = (y0, y1, R1, R2) => { const N = 10; b.one(() => { let q = null; for (let i = 0; i <= N; i++) { const t = i / N, e = [b.v(...P(lerp(0, R1, t), y0), ...(o.n || [0, 0, 1]), t * 4, y0), b.v(...P(lerp(0, R2, t), y1), ...(o.n || [0, 0, 1]), t * 4, y1)]; if (q) b.q(q[0], q[1], e[1], e[0]); q = e; } }); }; flat(-1.38, BY, 3.5, 3.06); b.mat(PAT.plain, '#fbe7ae', { par: 0.15, line: 0.6 }); flat(BY, BY + 0.10, 3.06, 3.09);
}

export function buildPond(ctx) {
  const b = ctx.batch('pond', { reflect: 1 }), r = new Rng(402), aR0 = AW + HA, aL1 = AW - HA + TAU;
  // —— 塔皮 ——
  crustArc(b, Math.PI - Math.asin(AF / R), aL1, { f0: 1 }); crustArc(b, aR0, Math.asin(AF / R), { f1: 1 });
  // 池底（杏仁奶油与塔皮）
  b.mat(PAT.plain, '#f3dca0', { par: 0.15, line: 0.4 }); { const N = 96, id = []; b.one(() => { const c = b.v(CX, BY + 0.10, CZ, 0, 1, 0); for (let i = 0; i <= N; i++) { const a = lerp(aR0, aL1, i / N), k = Math.sin(a) > 0 ? Math.min(3.10, AF / Math.sin(a)) : 3.10; id.push(b.v(CX + Math.cos(a) * k, BY + 0.10 + 0.02 * Math.sin(a * 9), CZ + Math.sin(a) * k, 0, 1, 0, Math.cos(a) * k, Math.sin(a) * k)); if (i) b.t(c, id[i - 1], id[i]); } }); }
  // 前剖面：左右两段塔皮截面 + 底
  const fx = (s) => (q, y) => [CX + s * Math.sqrt(Math.max(0, q * q - AF * AF)), y, 12.0]; crustCutFront(b, fx);
  // 抽角留下的两面断口
  for (const a of [aR0, AW - HA]) crustCut(b, (q, y) => [CX + Math.cos(a) * q, y, CZ + Math.sin(a) * q], { n: a === aR0 ? [Math.sin(a), 0, -Math.cos(a)] : [-Math.sin(a), 0, Math.cos(a)] });

  // —— 抽出的一角 ——
  b.save().T(...OFF); crustArc(b, AW - HA + 0.004, AW + HA - 0.004); for (const a of [AW + HA - 0.004, AW - HA + 0.004]) crustCut(b, (q, y) => [CX + Math.cos(a) * q, y, CZ + Math.sin(a) * q], { n: a > AW ? [-Math.sin(a), 0, Math.cos(a)] : [Math.sin(a), 0, -Math.cos(a)] });
  b.mat(PAT.crust, '#d99a4c', { par: 0 }); { const P = [[CX, CZ]]; for (let i = 0; i <= 16; i++) { const a = lerp(AW - HA, AW + HA, i / 16); P.push([CX + Math.cos(a) * 3.44, CZ + Math.sin(a) * 3.44]); } b.slab(P, -1.40, -1.36, 0, { bottom: true }); }
  b.restore();
  wedgePit(b, r); cakeServer(b);

  // —— 散落的酥屑 ——
  for (let i = 0; i < 54; i++) { const a = r.r(aR0 + 0.05, aL1 - 0.05), q = R + 0.10 + Math.abs(r.g()) * 0.55, x = CX + Math.cos(a) * q, z = CZ + Math.sin(a) * q; if (z > 11.85 || dip(a) > 0.05) continue; const s = r.r(0.025, 0.085); b.mat(PAT.crust, r.pick(['#e8b264', '#d99a4a', '#f0c27a']), { par: 0 }); b.rock(x, H(x, z) + s * 0.45, z, s, s * 0.7, s * 0.9, i + 3, { detail: 1, cuts: 5, rough: 0.4 }); }

  fruits(ctx, b, r); water(ctx); banks(ctx, b, r);
}
function crustCutFront(b, fx) {
  const c = '#f3ca80', nz = [0, 0, 1], ys = Array.from({ length: 24 }, (_, i) => lerp(-1.38, 0.32, i / 23)); const inn = (y) => (y < BY ? 0 : y < WY ? ri(y) : lerp(RW, 3.80, clamp((y - WY) / (0.33 - WY)) ** 1.6));
  for (const s of [-1, 1]) { const P = fx(s); b.mat(PAT.crust, c, { par: 0, line: 0.9, jit: 0 }); b.one(() => { let q = null; for (const y of ys) { const A = P(ro(y) + (y > 0 ? 0.03 : 0), y), B = P(Math.max(AF + 0.0001, y < BY ? 3.02 : inn(y)), y), e = [b.v(...A, ...nz, A[0] * 1.3, y), b.v(...B, ...nz, B[0] * 1.3, y)]; if (q) b.q(q[0], q[1], e[1], e[0]); q = e; } }); }
  const w = Math.sqrt(3.10 ** 2 - AF * AF); b.mat(PAT.crust, c, { par: 0, line: 0.9, jit: 0 }); b.quad([CX - w, -1.38, 12], [CX + w, -1.38, 12], [CX + w, BY, 12], [CX - w, BY, 12]); b.mat(PAT.plain, '#fbe7ae', { par: 0.15, line: 0.6 }); b.quad([CX - w, BY, 12.001], [CX + w, BY, 12.001], [CX + w, BY + 0.10, 12.001], [CX - w, BY + 0.10, 12.001]);
}
const loc = (a, c) => [CX + WD[0] * a - WD[1] * c, CZ + WD[1] * a + WD[0] * c];
// 切角让出的坑：石子铺底，四周一圈小石收口
function wedgePit(b, r) {
  const E = R + 1.32, nb = (a) => a * Math.tan(HA) * 0.86 + 0.10; b.mat(PAT.soil, '#8a6647', { line: 0.4 }); const P = [loc(0, 0)]; for (const s of [-1, 1]) for (let i = 0; i <= 8; i++) { const a = s < 0 ? lerp(0.2, E, i / 8) : lerp(E, 0.2, i / 8); P.push(loc(a, s * (a > 3.7 ? nb(a) : a * Math.tan(HA) + 0.02))); } b.slab(P, -1.5, -1.385);
  for (const s of [-1, 1]) b.surf(8, 5, (u, v) => { const a = lerp(3.45, E, u), q = loc(a, s * (nb(a) + 0.03 - 0.10 * (1 - v))); return [q[0], lerp(-1.4, H(q[0] + 0.001, q[1]) + 0.02, v), q[1]]; }, { us: 1.4, vs: 1.4 }); b.surf(10, 5, (u, v) => { const q = loc(E + 0.03 - 0.12 * (1 - v), lerp(-nb(E), nb(E), u)); return [q[0], lerp(-1.4, H(q[0], q[1]) + 0.02, v), q[1]]; }, { us: 2.6, vs: 1.4 });
  for (let i = 0; i < 70; i++) { const a = r.r(0.5, E - 0.15), q = loc(a, r.s(1) * (a * Math.tan(HA))), k = r.r(0.03, 0.09); b.mat(PAT.stone, r.pick(['#b7aa9a', '#a69a90', '#c6b69a', '#8f8892']), { par: 0, line: 0.7 }); b.rock(q[0], -1.375, q[1], k, k * 0.6, k, i + 40, { detail: 1, cuts: 4 }); }
  const edge = []; for (let a = 3.98; a <= E; a += 0.20) edge.push([a, -1], [a, 1]); for (const [a, s] of edge) { const q = loc(a, s * (nb(a) + 0.09)), k = r.r(0.10, 0.15); b.mat(PAT.stone, r.pick(STONES), { par: 0.55, line: 1 }); b.rock(q[0], H(q[0], q[1]) + 0.035, q[1], k, k * 0.62, k, a * 91 + s, { detail: 2 }); } for (let i = 0; i <= 11; i++) { const q = loc(E + 0.08, lerp(-nb(E) - 0.05, nb(E) + 0.05, i / 11)), k = r.r(0.12, 0.17); b.mat(PAT.stone, r.pick(STONES), { par: 0.55, line: 1 }); b.rock(q[0], H(q[0], q[1]) + 0.03, q[1], k, k * 0.58, k, i * 7 + 501, { detail: 2 }); }
}
// 银色蛋糕铲：托在塔角下，颈部抬起，长柄搭在岸上
function cakeServer(b) {
  const y = -1.38 + LIFT, SV = '#b7bfcc'; b.save().T(CX, 0, CZ).RY(Math.atan2(-WD[1], WD[0]));
  b.mat(PAT.metal, SV, { par: 0.9 }); const P = []; for (const [a, w] of [[1.30, 0], [1.6, 0.16], [2.5, 0.46], [3.7, 0.80], [4.60, 1.04], [4.95, 1.00], [5.15, 0.74], [5.21, 0.32], [5.23, 0.18]]) P.push([a, w]); const L = [...P, ...P.slice(1).reverse().map(([a, w]) => [a, -w])]; b.slab(L, y - 0.05, y - 0.012, 0.014, { bottom: true });
  b.mat(PAT.metal, '#a4adbc', { par: 0.9, line: 0.6 }); b.tube(spline(P.map(([a, w]) => [a, y - 0.006, w * 0.94]), 30), 0.013, 6); b.tube(spline(P.map(([a, w]) => [a, y - 0.006, -w * 0.94]), 30), 0.013, 6);
  b.mat(PAT.metal, SV, { par: 0.9 }); const h = spline([[5.05, y - 0.03, 0], [5.24, y + 0.02, 0], [5.37, y + 0.26, 0], [5.45, y + 0.62, 0], [5.55, 0.22, 0], [5.78, 0.43, 0], [6.2, 0.47, 0], [6.8, 0.42, 0], [7.34, 0.345, 0]], 60); const wd = (t) => (t < 0.55 ? lerp(0.105, 0.070, smooth(0, 0.45, t)) : lerp(0.070, 0.135, smooth(0.55, 0.95, t)) * (t > 0.96 ? 1 - (t - 0.96) * 9 : 1)); b.tube(h, wd, 14, { flat: [1.55, 0.62], up: [0, 0, 1] });
  // 柄上的卷草与星
  b.mat(PAT.metal, '#98a2b4', { par: 0.9 }); const top = (t) => { const k = clamp(Math.floor(t * 60), 0, 60); return h[k]; }; for (const s of [-1, 1]) b.tube(spline(Array.from({ length: 16 }, (_, i) => { const t = lerp(0.70, 0.95, i / 15), p = top(t); return [p[0], p[1] + wd(t) * 0.62, s * wd(t) * (0.55 + 0.35 * Math.sin(i * 1.1))]; }), 46), 0.010, 6); const q = top(0.975); b.save().T(q[0] - 0.12, q[1] + 0.085, 0).RX(-Math.PI / 2); b.plate(star(0.075, 0.033), 0.02); b.restore();
  b.restore();
  // 搁柄的石头
  const s = loc(6.72, 0.02); b.mat(PAT.stone, '#a49d9c', { par: 0.6 }); b.rock(s[0], H(s[0], s[1]) + 0.05, s[1], 0.34, 0.20, 0.40, 77, { detail: 3, cuts: 6 });
}

// 水面上漂的、水里悬着的果片
export const STEP_LIMES = [[-2.02, 6.98, 0.43], [-1.78, 7.93, 0.45], [-1.34, 8.82, 0.44], [-0.78, 9.66, 0.46], [0.10, 10.33, 0.44], [1.12, 10.80, 0.46], [2.16, 11.02, 0.42]];
function fruits(ctx, b, r) {
  const put = [...STEP_LIMES.map((q) => [...q])], ok = (x, z, R0) => inWater(x, z, R0 * 0.55) && z + R0 < 11.9 && put.every(([a, c, k]) => Math.hypot(a - x, c - z) > (k + R0) * 0.98);
  const L = [[-2.95, 8.72, 0.50], [-3.00, 10.0, 0.41], [-1.76, 11.18, 0.47], [-3.05, 7.72, 0.28], [-0.70, 7.22, 0.47], [0.10, 6.72, 0.30], [0.62, 7.62, 0.38], [-0.25, 8.42, 0.33], [-0.45, 11.28, 0.40], [0.72, 11.42, 0.26], [1.55, 9.95, 0.30], [2.66, 10.12, 0.38], [-2.55, 6.55, 0.24]].filter((q) => (ok(...q) ? (put.push(q), true) : false));
  const F = (ctx.floaters = []);                                       // [x,z,R,种类] 供乌龟、蜻蜓、落叶参照
  const lime = ctx.many((q) => limeSlice(q, 1), STEP_LIMES.length + L.length, { reflect: 1, cap: 1 << 14 }), limes = [...STEP_LIMES, ...L]; limes.forEach(([x, z, R0], i) => { F.push({ x, z, R: R0, kind: 'lime', step: i < STEP_LIMES.length, ph: r.r(6), ry: r.r(6) }); const g = r.r(0.92, 1.08); lime.tint(i, r.r(0.92, 1.06), g, r.r(0.85, 1.05)); });
  const S = []; for (let i = 0; i < 400 && S.length < 8; i++) { const R0 = r.r(0.20, 0.34), a = r.r(TAU), q = r.r(0.6, 3.2), x = CX + Math.cos(a) * q, z = CZ + Math.sin(a) * q; if (ok(x, z, R0)) { S.push([x, z, R0]); put.push([x, z, R0]); } }
  const sf = ctx.many((q) => starFruit(q, 1), S.length, { reflect: 1, cap: 1 << 13 }); S.forEach(([x, z, R0]) => F.push({ x, z, R: R0, kind: 'star', ph: r.r(6), ry: r.r(6) }));
  const M = []; for (let i = 0; i < 400 && M.length < 10; i++) { const R0 = r.r(0.15, 0.24), a = r.r(TAU), q = r.r(0.4, 3.3), x = CX + Math.cos(a) * q, z = CZ + Math.sin(a) * q; if (ok(x, z, R0)) { M.push([x, z, R0]); put.push([x, z, R0]); } } const mt = ctx.many((q) => mint(q, 1, new Rng(5), 5), M.length, { reflect: 1, cap: 1 << 13 }); M.forEach(([x, z, R0]) => F.push({ x, z, R: R0, kind: 'mint', ph: r.r(6), ry: r.r(6) }));
  const B = []; for (let i = 0; i < 900 && B.length < 24; i++) { const g = r.pick(put), a = r.r(TAU), R0 = r.r(0.085, 0.125), q = (g[2] || 0.3) + r.r(0.10, 0.32), x = g[0] + Math.cos(a) * q, z = g[1] + Math.sin(a) * q; if (ok(x, z, R0)) { B.push([x, z, R0]); put.push([x, z, R0]); } } const bb = ctx.many((q) => blueberry(q, 0, 0, 0, 1, new Rng(3)), B.length, { reflect: 1, cap: 1 << 12 }); B.forEach(([x, z, R0]) => F.push({ x, z, R: R0, kind: 'berry', ph: r.r(6), ry: r.r(6) }));
  // 轻轻起伏漂动：踏脚的几片幅度更小
  const nL = limes.length; ctx.anim.push((t, env) => { const g = env.gustAt(CX, CZ); F.forEach((f, i) => { const k = f.step ? 0.45 : 1, a = 0.012 + 0.015 * g, y = WY + a * k * Math.sin(t * 0.9 + f.ph), dx = f.step ? 0 : 0.045 * Math.sin(t * 0.13 + f.ph) - 0.05 * g, dz = f.step ? 0 : 0.045 * Math.cos(t * 0.11 + f.ph * 1.7), rx = k * (0.022 + 0.03 * g) * Math.sin(t * 0.8 + f.ph * 2.1), rz = k * (0.022 + 0.03 * g) * Math.cos(t * 0.7 + f.ph * 1.3), ry = f.ry + (f.step ? 0.03 : 0.16) * Math.sin(t * 0.07 + f.ph); f.Y = y; f.X = f.x + dx; f.Z = f.z + dz; if (f.kind === 'lime') lime.set(i, f.X, y - f.R * 0.09, f.Z, ry, rx, rz, f.R); else if (f.kind === 'star') sf.set(i - nL, f.X, y - f.R * 0.08, f.Z, ry, rx, rz, f.R); else if (f.kind === 'mint') mt.set(i - nL - S.length, f.X, y - 0.005, f.Z, ry, rx, rz, f.R); else bb.set(i - nL - S.length - M.length, f.X, y + f.R * 0.25, f.Z, ry, rx * 5, rz * 5, f.R); }); lime.done(); sf.done(); mt.done(); bb.done(); });

  // 水中：沉着、悬着的
  const tilt = (x, y, z, fn) => { b.save().T(x, y, z).RY(r.r(TAU)).RX(r.s(0.95)).RZ(r.s(0.6)); fn(); b.restore(); }; const sunk = [[-2.35, -0.42, 11.45, 0.34], [-1.55, -0.70, 11.62, 0.30], [-0.75, -0.36, 11.70, 0.24], [0.05, -0.62, 11.55, 0.36], [1.0, -0.34, 11.72, 0.22], [1.55, -0.74, 11.35, 0.32], [-2.0, -0.86, 10.6, 0.36], [0.6, -0.92, 10.7, 0.34], [-0.9, -0.88, 9.9, 0.40], [-2.7, -0.80, 9.2, 0.34], [-1.6, -0.78, 7.9, 0.38], [0.4, -0.82, 7.4, 0.34], [0.2, -0.45, 9.1, 0.28], [2.3, -0.66, 10.6, 0.26]];
  sunk.forEach(([x, y, z, s], i) => tilt(x, y, z, () => (i % 3 === 2 ? starFruit(b, s * 0.95) : limeSlice(b, s, { c: i % 2 ? '#c8e556' : '#b7da44' })))); for (let i = 0; i < 260; i++) { const a = r.r(TAU), q = r.r(0.3, 3.0), x = CX + Math.cos(a) * q, z = CZ + Math.sin(a) * q; if (!inWater(x, z, 0.18)) continue; if (i % 9 === 0) tilt(x, r.r(-0.9, -0.3), z, () => mint(b, 0.17, r, 3)); else if (i % 4 === 0) blueberry(b, x, r.chance(0.55) ? BY + 0.17 : r.r(-0.85, -0.25), z, r.r(0.06, 0.10), r); }
  // 断口上半嵌着的果片
  for (const [a, q, y, s] of [[AW - HA, 1.15, -0.45, 0.28], [AW - HA, 2.3, -0.70, 0.32], [AW - HA, 2.9, -0.32, 0.22]]) { b.save().T(CX + Math.cos(a) * q - Math.sin(-a) * 0.02, y, CZ + Math.sin(a) * q).RY(-a).RX(Math.PI / 2 - 0.25); limeSlice(b, s); b.restore(); }

  // 抽出的一角：面上与冻里的果子
  b.save().T(...OFF); const on = (a, c, y, fn) => { const [x, z] = loc(a, c); b.save().T(x, y, z).RY(r.r(TAU)); fn(); b.restore(); };
  on(1.35, 0.05, WY - 0.02, () => limeSlice(b, 0.30)); on(2.15, -0.30, WY - 0.02, () => limeSlice(b, 0.34)); on(2.35, 0.42, WY - 0.02, () => starFruit(b, 0.30)); on(3.05, 0.10, WY - 0.03, () => limeSlice(b, 0.42)); on(3.10, 0.78, WY - 0.02, () => limeSlice(b, 0.25)); on(3.02, -0.74, WY - 0.02, () => starFruit(b, 0.26)); on(1.80, 0.18, WY, () => mint(b, 0.24, r, 5)); on(2.62, -0.02, WY + 0.02, () => mint(b, 0.20, r, 4)); for (const [a, c] of [[1.72, -0.22], [1.95, 0.36], [2.62, -0.55], [2.72, 0.52], [2.55, 0.22], [3.42, -0.42], [3.38, 0.52], [2.75, -0.30], [1.05, 0.02]]) { const [x, z] = loc(a, c); blueberry(b, x, WY + 0.05, z, r.r(0.085, 0.115), r); }
  for (const [a, c, y, s, k] of [[2.0, 0.50, -0.45, 0.28, 0], [2.9, 0.78, -0.62, 0.32, 0], [1.5, 0.30, -0.78, 0.22, 1], [3.1, 0.55, -0.32, 0.20, 1], [2.4, 0.62, -0.88, 0.24, 0], [2.2, -0.45, -0.55, 0.30, 0], [3.0, -0.70, -0.60, 0.26, 1]]) { const [x, z] = loc(a, c); b.save().T(x, y, z).RY(-AW).RX(1.0 + r.s(0.4)).RZ(r.s(0.4)); if (k) starFruit(b, s); else limeSlice(b, s); b.restore(); } for (let i = 0; i < 16; i++) { const a = r.r(1.2, 3.1), [x, z] = loc(a, r.s(0.85) * a * Math.tan(HA)); blueberry(b, x, r.r(-0.95, -0.25), z, r.r(0.05, 0.09), r); } b.restore();
}

// —— 果冻池水：水面（平面倒影、色块化）与断面 ——
function water(ctx) {
  const P = [], N = [], K = [], I = [], v = (p, n, k) => { P.push(...p); N.push(...n); K.push(k); return P.length / 3 - 1; };
  const topFan = (a0, a1, off, cut) => { const c = v([CX + off[0], WY + off[1], CZ + off[2]], [0, 1, 0], 0); let q = -1; const n = Math.round((a1 - a0) / 0.03); for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), k = cut && Math.sin(a) > 0 ? Math.min(RW + 0.02, AF / Math.sin(a)) : RW + 0.02, e = v([CX + Math.cos(a) * k + off[0], WY + off[1], CZ + Math.sin(a) * k + off[2]], [0, 1, 0], 0); if (i) I.push(c, q, e); q = e; } };
  topFan(AW + HA, AW - HA + TAU, [0, 0, 0], true); topFan(AW - HA + 0.004, AW + HA - 0.004, OFF, false);
  const side = (Pt, n, r0) => { let q = null; for (let i = 0; i <= 14; i++) { const y = lerp(BY + 0.10, WY, i / 14), e = [v(Pt(r0(y), y), n, 1), v(Pt(ri(y), y), n, 1)]; if (q) I.push(q[0], q[1], e[1], q[0], e[1], e[0]); q = e; } };
  { let q = null; for (let i = 0; i <= 14; i++) { const y = lerp(BY + 0.10, WY, i / 14), w = Math.sqrt(ri(y) ** 2 - AF * AF), e = [v([CX - w, y, 12.004], [0, 0, 1], 1), v([CX + w, y, 12.004], [0, 0, 1], 1)]; if (q) I.push(q[0], q[1], e[1], q[0], e[1], e[0]); q = e; } }
  for (const a of [AW + HA, AW - HA]) side((q, y) => [CX + Math.cos(a) * q, y, CZ + Math.sin(a) * q], a > AW ? [Math.sin(a), 0, -Math.cos(a)] : [-Math.sin(a), 0, Math.cos(a)], () => 0); for (const a of [AW + HA - 0.004, AW - HA + 0.004]) side((q, y) => [CX + Math.cos(a) * q + OFF[0], y + OFF[1], CZ + Math.sin(a) * q + OFF[2]], a > AW ? [-Math.sin(a), 0, Math.cos(a)] : [Math.sin(a), 0, -Math.cos(a)], () => 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(K), 1)); g.setIndex(I);
  const f = { bit: 1, scale: 0.55, cam: new THREE.PerspectiveCamera(), uTex: { value: null }, uMat: { value: new THREE.Matrix4() } }, box = new THREE.Box3(new THREE.Vector3(CX - RW, WY - 0.05, CZ - RW), new THREE.Vector3(CX + RW, WY + 0.05, 12)), fr = new THREE.Frustum(), pm = new THREE.Matrix4();
  f.active = (cam) => { if (cam.position.y < WY + 0.02) return false; pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); return fr.intersectsBox(box); };
  const M = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * WY, 0); f.setup = (cam) => { f.cam.projectionMatrix.copy(cam.projectionMatrix); f.cam.matrixAutoUpdate = f.cam.matrixWorldAutoUpdate = false; f.cam.matrixWorld.multiplyMatrices(M, cam.matrixWorld); f.cam.matrixWorldInverse.copy(f.cam.matrixWorld).invert(); f.cam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); }; f.clip = (on) => { U.uClipY.value = on ? WY - 0.01 : -1000; }; ctx.pipe.reflectors.push(f);
  const m = shader({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { tR: f.uTex, uRM: f.uMat },
    vertexShader: `in float kind; out vec3 vP; out vec3 vN; flat out float vK; void main(){ vP = position; vN = normal; vK = kind; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.0); }`,
    fragmentShader: `${ENV}${COMMON} in vec3 vP; in vec3 vN; flat in float vK; layout(location=0) out vec4 oC; layout(location=1) out vec4 oG; uniform sampler2D tR; uniform mat4 uRM;
      void main(){
        vec3 V = normalize(uEye - vP); float cl = cloudSun(vP), g = gustAt(vP); bool sl = vP.y > uPond.w + 0.02 || (vK > 0.5 && inPond(vP + vec3(0.0,-0.01,0.0)) > 1.5); oG = vec4(0.0);
        if (vK < 0.5){
          vec2 p = vP.xz; vec2 w1 = texture(uBrush, p*0.13 + uTime*vec2(0.0070,0.0045)).rg - 0.5, w2 = texture(uBrush, p*0.40 - uTime*vec2(0.0125,-0.0080)).rg - 0.5, w3 = texture(uBrush, p*1.7 + uTime*vec2(-0.09,-0.045)).rg - 0.5; vec2 rg = vec2(0.0); float rh = sl ? 0.0 : ripples(p, rg);
          vec2 dI = p - vec2(0.98, 6.12); float lI = length(dI), inl = sl ? 0.0 : exp(-lI*1.5); rg += dI/max(lI,0.05)*sin(lI*17.0 - uTime*5.2)*inl*0.55; rh += sin(lI*17.0 - uTime*5.2 + 1.5)*inl*0.8;
          float far = smoothstep(12.0, 34.0, distance(uEye, vP)); vec2 n = (w1*0.075 + w2*0.055)*(1.0 - 0.55*far) + w3*(0.02 + 0.16*g)*(1.0 - 0.8*far) + rg*0.30; vec3 N = normalize(vec3(n.x, 1.0, n.y));
          float f = pow(1.0 - sat(dot(N, V)), 2.6), r0 = length(p - uPond.xy);
          vec4 q = uRM*vec4(vP, 1.0); vec2 uv = q.xy/q.w + vec2(n.x*0.22, n.y*0.42); vec3 r = sl ? vec3(0.72,0.88,0.96) : textureLod(tR, clamp(uv, 0.002, 0.998), 0.0).rgb;
          float l = dot(r, vec3(0.3,0.59,0.11)), lq = (floor(l*5.0 + 0.5 + w2.x*0.5))/5.0; r *= mix(1.0, lq/max(l, 0.02), 0.55); r = mix(vec3(dot(r, vec3(0.3,0.59,0.11))), r, 1.12);
          float a0 = 0.10 + 0.95*f, m = smoothstep(0.0, 0.035, a0 - 0.30 + w1.x*0.22 + w2.y*0.18), a = mix(a0*0.42, clamp(a0*1.05, 0.0, 0.80), m)*(1.0 - 0.34*far);
          vec3 c = r; c = mix(c, vec3(0.86,0.97,1.0), 0.10);
          // 高光色块、涟漪亮线、岸边水线
          float sk = smoothstep(0.045, 0.030, abs(w2.x + w1.y*0.8 - 0.10))*smoothstep(0.05, 0.16, w1.x + 0.10); c = mix(c, vec3(1.0), sk*0.45); a = mix(a, 0.55, sk*0.35);
          vec3 R = reflect(-V, N); float sp = smoothstep(0.965, 0.975, dot(R, uSun) + w3.x*0.03)*cl*smoothstep(0.02, 0.10, w3.y + 0.12)*(1.0 - 0.72*far); c = mix(c, vec3(1.0,0.96,0.80), sp); a = mix(a, 0.95, sp);
          float ln = smoothstep(0.30, 0.42, rh); c = mix(c, vec3(0.97,1.0,1.0), ln); a = mix(a, 0.72, ln*0.75);
          float ed = smoothstep(uPond.z - 0.085, uPond.z - 0.060, r0 + w2.x*0.08); if (!sl) { c = mix(c, vec3(0.94,1.0,1.0), ed); a = mix(a, 0.50, ed); }
          oC = vec4(c*mix(0.80, 1.0, cl), a);
        } else {
          float y = vP.y - (sl ? uSlice.y : 0.0), t = uPond.w - y; float j = texture(uBrush, vec2(vP.x + vP.z, y)*0.5).r - 0.5; float f = pow(1.0 - abs(dot(normalize(vN), V)), 2.5);
          float band = smoothstep(0.55,0.56, fract((vP.x*0.9 + vP.z*0.7 + y*0.55)*0.42 + 0.2 + j*0.03))*smoothstep(0.74,0.73, fract((vP.x*0.9 + vP.z*0.7 + y*0.55)*0.42 + 0.2 + j*0.03));
          float men = smoothstep(0.055, 0.040, t + j*0.02), sub = smoothstep(0.20, 0.17, t + j*0.05); vec3 c = mix(vec3(0.70,0.93,1.0), vec3(0.95,1.0,1.0), max(men, band*0.6)); float a = 0.07 + 0.25*f + 0.07*band + 0.13*sub + 0.50*men;
          oC = vec4(c*mix(0.85, 1.0, cl), a);
        }
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 56; mesh.frustumCulled = false; mesh.userData = { depth: false, reflect: 0 }; ctx.scene.add(mesh);
}

// —— 池边：雪见灯笼、庭石、芒草、飞石、小凳与速写本 ——
function banks(ctx, b, r) {
  lantern(ctx, b, -4.02, H(-4.02, 7.42), 7.42, 1.06, 'yukimi', 0.3, { maple: true });
  rocks(b, [[-3.62, 6.55, 0.42, 0.40], [-3.20, 6.02, 0.26, 0.20], [-4.42, 7.95, 0.24, 0.20], [2.55, 5.98, 0.38, 0.34], [3.05, 6.35, 0.24, 0.18], [1.85, 5.70, 0.22, 0.16], [0.02, 5.42, 0.26, 0.20], [-0.42, 5.46, 0.18, 0.12], [4.10, 9.95, 0.30, 0.24], [3.86, 9.62, 0.18, 0.13], [-4.32, 11.35, 0.34, 0.28], [-4.62, 11.62, 0.20, 0.14], [4.42, 6.85, 0.30, 0.22]], 31, 0.62);
  steps(b, [[-2.62, 4.98, 0.30], [-2.36, 5.42, 0.27], [3.98, 11.12, 0.32], [4.78, 10.86, 0.30], [5.58, 10.62, 0.33], [6.35, 10.40, 0.29]], 12); { const s = [[-2.22, 6.10], [3.05, 11.26]]; for (const [x, z] of s) { const a = Math.atan2(z - CZ, x - CX); b.mat(PAT.crust, '#f0c27a', { par: 0 }); b.save().T(CX + Math.cos(a) * 3.80, 0.33, CZ + Math.sin(a) * 3.80).RY(-a); b.slab(blob(0, 0, 0.30, 0.36, 5, 18), 0, 0.045, 0.015); b.restore(); } }
  susuki(ctx, [...clump(3.35, 5.42, 5, 0.42, 3, 0.95), ...clump(-3.45, 5.72, 3, 0.25, 5, 0.86), ...clump(0.42, 5.18, 2, 0.12, 9, 0.62)], 21); mushrooms(b, [[-4.35, 6.72, 4], [2.92, 5.55, 3], [5.05, 9.05, 4]], 7);
  // 折叠小凳与摊开的速写本
  const X = 4.72, Z = 9.72, Y = H(X, Z); b.save().T(X, Y, Z).RY(-1.05); wood(b, '#a8784c', { par: 0.2 }); for (const z of [-0.17, 0.17]) for (const s of [-1, 1]) b.rod([s * 0.20, 0, z + s * 0.012], [-s * 0.19, 0.42, z + s * 0.012], 0.0135, 0.0135, 8); for (const s of [-1, 1]) { b.rod([s * 0.19, 0.42, -0.21], [s * 0.19, 0.42, 0.21], 0.015, 0.015, 9); b.rod([s * 0.165, 0.055, -0.18], [s * 0.165, 0.055, 0.18], 0.010, 0.010, 7); } b.mat(PAT.cloth, '#d9793a', { line: 1 }); b.surf(12, 6, (u, v) => { const x = (u - 0.5) * 0.40; return [x, 0.432 - 0.034 * Math.sin(Math.PI * u), (v - 0.5) * 0.37]; }, { us: 0.4, vs: 0.37 }); b.mat(PAT.cloth, '#f1d8a8', { line: 0 }); for (const z of [-0.10, 0, 0.10]) b.surf(12, 1, (u, v) => [(u - 0.5) * 0.39, 0.4345 - 0.034 * Math.sin(Math.PI * u), z + (v - 0.5) * 0.028]);
  b.save().T(0.01, 0.412, 0).RY(0.35); const R0 = ctx.atlas.get('sketchbook'); b.mat(PAT.cloth, '#3f5a52'); b.box(0, 0.006, 0, 0.39, 0.007, 0.27, 0.002); b.mat(PAT.atlas, '#ffffff', { par: 0, line: 0.7 }); b.surf(18, 2, (u, v) => { const k = Math.abs(u * 2 - 1); return [(u - 0.5) * 0.375, 0.011 + 0.013 * Math.pow(1 - k, 0.4) * smooth(0, 0.12, k), -(v - 0.5) * 0.255]; }, { uv: (u, v) => [lerp(R0[0], R0[2], u), lerp(R0[1], R0[3], v)] }); b.mat(PAT.metal, '#8a8f98', { par: 0.5, line: 0.5 }); for (let i = 0; i < 9; i++) { b.save().T(0, 0.014, -0.115 + i * 0.029).RX(Math.PI / 2); b.torus(0.0085, 0.0016, 10, 4); b.restore(); }
  for (const [x, z, a, c] of [[0.10, 0.075, 0.5, '#e0a83a'], [0.05, 0.098, 0.25, '#c8452c'], [-0.13, 0.112, -0.2, '#3a6a9a']]) { b.save().T(x, 0.031, z).RY(a); b.mat(PAT.plain, c, { par: 0.5 }); b.rod([-0.065, 0, 0], [0.065, 0, 0], 0.0042, 0.0042, 6); b.mat(PAT.wood, '#e6c79a'); b.rod([0.065, 0, 0], [0.082, 0, 0], 0.0042, 0.001, 6); b.restore(); } b.restore(); b.restore();
}
