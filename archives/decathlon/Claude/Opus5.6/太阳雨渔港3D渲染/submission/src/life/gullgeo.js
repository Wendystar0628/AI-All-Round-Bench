// 海鸥模型：躯干放样、覆羽 / 次级飞羽 / 分叶初级飞羽、收拢的翅、扇形尾
import * as THREE from 'three';
import { Batch, K, F } from '../core/build.js';
import { lerp, clamp } from '../core/util.js';
const WH = [253, 253, 249], GR = [172, 189, 200], GL = [192, 206, 214], DK = [74, 88, 97], PALE = [238, 243, 242], YE = 0xf4b83f, LEG = 0xeda348;
const FE = { k: K.FEATHER }, WID = 141, WID2 = 187; // 翅的各片共用编号，只在覆羽与飞羽之间留一道线
const cr = (P, t) => { // 逐分量 Catmull-Rom
  const n = P.length - 1, q = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i; const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)];
  return b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)); };
// 躯干截面：x, 中心高, 半宽, 半高
const BODY = [[-.262, .020, .010, .008], [-.205, .014, .044, .030], [-.135, .003, .080, .063], [-.055, -.008, .100, .083], [.028, -.013, .107, .092], [.100, -.005, .096, .089], [.155, .020, .073, .074], [.195, .046, .056, .060], [.228, .070, .048, .051]];
const at = (x) => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (cr(BODY, m)[0] < x) lo = m; else hi = m; } return cr(BODY, lo); };
const ring = (x, y, w, h, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * 6.2832; return [x, y + Math.sin(a) * h, Math.cos(a) * w]; });
const surf = (b, fn, u0, u1, nu, v0, v1, nv, o) => b.loft(Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => fn(lerp(u0, u1, i / nu), lerp(v0, v1, j / nv)))), { ...FE, ...o });
// 一片羽毛：轴线 B→T，side 为宽度方向，bend 为弯曲，segs 为分段颜色
function blade(b, B, T, side, up, w, bend, segs, o) {
  const prof = (s) => Math.min(1, .62 + 1.6 * s) * (s > .78 ? Math.sqrt(Math.max(0, 1 - ((s - .78) / .22) ** 2)) : 1);
  const P = (s, v) => [0, 1, 2].map(k => lerp(B[k], T[k], s) + side[k] * (bend * Math.sin(s * 3.1416) + v * w * prof(s)) + up[k] * (1 - v * v) * w * .22);
  for (const [s0, s1, c] of segs) surf(b, P, s0, s1, Math.max(2, Math.ceil((s1 - s0) * 14)), -1, 1, 2, { c, ...o });
}
export function bodyGeo() {
  const b = new Batch(); const id = 131;
  b.loft(Array.from({ length: 27 }, (_, i) => ring(...cr(BODY, i / 26))), { c: WH, ...FE, auto: true, id, f: F.NONORM });
  // 背部灰色鞍羽
  surf(b, (x, v) => { const [, y, w, h] = at(x); const k = Math.max(0, Math.sin(clamp((x + .150) / .245, 0, 1) * Math.PI)) ** .55; const a = 1.5708 + v * 1.15 * k; return [x, y + Math.sin(a) * (h + .0035), Math.cos(a) * (w + .0035)]; }, -.150, .095, 18, -1, 1, 12, { c: GR, id });
  // 扇形尾：白底、近端黑带、白尖
  const L = (u) => .158 + .016 * Math.cos(u * 1.4) - .007 * Math.abs(Math.sin(u * 3.1416 * 3.5)); const tail = (r, u) => { const a = u * .46; return [-.185 - Math.cos(a) * L(u) * r, .019 - .010 * r - .010 * u * u * r + .004 * (1 - Math.abs(u)), Math.sin(a) * L(u) * r + u * .024 * (1 - r)]; };
  for (const [r0, r1, c] of [[0, .66, WH], [.66, .91, DK], [.91, 1, WH]]) surf(b, tail, r0, r1, 4, -1, 1, 28, { c, id, f: F.NONORM });
  return b;
}
export function headGeo() {
  const b = new Batch(); const id = 131;
  b.loft([[-.052, -.012, .018, .018], [-.040, -.004, .041, .040], [-.014, .006, .055, .053], [.014, .012, .058, .055], [.040, .010, .050, .046], [.060, .004, .034, .031], [.074, .000, .017, .019]].reduce((r, _, i, P) => { if (i < P.length - 1) for (let k = 0; k < 3; k++) r.push(cr(P, (i + k / 3) / (P.length - 1))); else r.push(P[i]); return r; }, []).map(v => ring(...v, 20)), { c: WH, ...FE, auto: true, id, f: F.NONORM });
  b.group(() => { // 喙：上缘微拱、下缘有角突，尖端带红点
    b.loft([[.066, .002, .0165, .0185], [.090, .001, .0125, .0150], [.112, -.001, .0100, .0145], [.128, -.003, .0085, .0145], [.141, -.0075, .0060, .0095], [.150, -.0135, .0022, .0035]].map(v => ring(...v, 12)), { c: YE, auto: true });
    b.loft([[.1185, -.0020, .0103, .0152], [.1270, -.0030, .0094, .0152], [.1330, -.0046, .0080, .0128]].map(v => ring(...v, 12)), { c: 0xdc5b3e, auto: true }); });
  for (const s of [-1, 1]) { b.sph(.036, .024, s * .0465, .0128, { c: 0xe9b25a, seg: 12, sz: .55, id: 7, f: F.NONORM }); b.sph(.037, .024, s * .0480, .0098, { c: 0x27343a, k: K.GLOSS, seg: 12, sz: .62, id: 7, f: F.NONORM }); b.sph(.041, .0282, s * .0530, .0031, { c: 0xffffff, seg: 6, id: 7, f: F.NONORM | F.NOLINE }); }
  return b;
}
// 内翼：沿 +z 展开 0~.29，前缘在 +x；灰色覆羽压在次级飞羽上，后缘白色
export function innerGeo() {
  const b = new Batch(), Z = .295; const lead = (t) => .088 + .020 * Math.sin(t * 2.6) , trail = (t) => -.128 + .030 * t - .006 * Math.abs(Math.sin(t * 3.1416 * 6)), cam = (u) => .026 * Math.pow(u, .55) * (1 - u) * 1.9 + .0016 * (1 - u);
  const P = (lift) => (t, u) => [lerp(lead(t), trail(t), u), cam(u) * (1 - .25 * t) + lift, t * Z];
  surf(b, P(.0030), 0, 1, 14, 0, .56, 7, { c: GR, id: WID }); surf(b, P(0), 0, 1, 36, .50, .84, 4, { c: GL, id: WID2 }); surf(b, P(0), 0, 1, 36, .84, 1, 2, { c: WH, id: WID2 });
  surf(b, (t, u) => { const p = P(0)(t, u); p[1] = p[1] * .45 - .0050 * Math.sin(u * 3.1416); return p; }, 0, 1, 36, 0, 1, 7, { c: PALE, id: WID2 }); return b;
}
// 外翼：掌部 + 初级飞羽，翼尖黑、羽端白
export function outerGeo() {
  const b = new Batch(), Z = .19; const lead = (t) => .098 - .012 * t - .042 * t * t, trail = (t) => -.098 + .012 * t - .006 * Math.abs(Math.sin(t * 3.1416 * 4)), cam = (u, t) => .024 * Math.pow(u, .55) * (1 - u) * 1.6 * (1 - .55 * t) + .0012; const P = (lift) => (t, u) => [lerp(lead(t), trail(t), u), cam(u, t) + lift, t * Z - .006];
  const N = 8; for (let i = 0; i < N; i++) { // 0 最内，N-1 最外（前缘）
    const q = i / (N - 1); const B = [lerp(-.045, .040, q), .0004 + .0005 * i, lerp(.105, .125, q)], T = [lerp(-.150, -.062, Math.pow(q, .8)), .0004 + .0011 * i, lerp(.205, .425, Math.pow(q, .92))]; const d = [T[0] - B[0], 0, T[2] - B[2]], l = Math.hypot(d[0], d[2]), side = [d[2] / l, 0, -d[0] / l]; const dark = q > .28; const s0 = lerp(.80, .34, clamp((q - .28) / .72, 0, 1));
    const seg = dark ? [[0, s0, i % 2 ? GR : GL], [s0, .935, DK], [.935, 1, WH]] : [[0, .80, i % 2 ? GR : GL], [.80, 1, WH]]; blade(b, B, T, side, [0, 1, 0], lerp(.024, .0205, q), lerp(.004, .012, q), seg, { id: WID2 }); const lo = (p) => [p[0], p[1] - .0062, p[2]];
    blade(b, lo(B), lo(T), side, [0, 0, 0], lerp(.024, .0205, q), lerp(.004, .012, q), dark ? [[0, lerp(s0, .75, .45), PALE], [lerp(s0, .75, .45), .935, [104, 118, 126]], [.935, 1, WH]] : [[0, 1, PALE]], { id: WID2 }); }
  surf(b, P(.0045), 0, 1, 10, 0, .56, 7, { c: GR, id: WID }); surf(b, P(.0012), 0, 1, 26, .50, .84, 4, { c: GL, id: WID2 }); surf(b, P(.0012), 0, 1, 26, .84, 1, 2, { c: WH, id: WID2 });
  surf(b, (t, u) => { const p = P(0)(t, u); p[1] = -.0045 * Math.sin(u * 3.1416) - .0025; return p; }, 0, 1, 26, 0, 1, 7, { c: PALE, id: WID2 }); return b;
}
// 收拢的翅：贴着躯干的一片，下缘露出飞羽，后端黑色初级飞羽交叠在尾上
export function foldGeo() {
  const b = new Batch(); for (const s of [1, -1]) {
    const skin = (x, a, l) => { const [, y, w, h] = at(x); const e = (.010 + l) * clamp((.150 - x) / .10, .08, 1) * clamp((1.62 - a) / .5, .35, 1); return [x, y + .004 + Math.sin(a) * (h + e), s * Math.cos(a) * (w + e + .006)]; };
    const lowA = (t) => lerp(.62, -.42, Math.pow(clamp(t / .34, 0, 1), .6)) + .55 * clamp((t - .55) / .45, 0, 1) ** 1.4, X = (t) => lerp(.138, -.196, t), hiA = 1.40;
    const cov = (t, v) => skin(X(t), lerp(hiA, lowA(t) + .30 * Math.min(1, t * 4), v), .004 + .008 * Math.sin(v * 3.1416) * Math.sin(Math.min(1, t * 1.6) * 3.1416 * .62));
    const sec = (t, v) => skin(X(t) - .012 * v, lerp(lowA(t) + .55, lowA(t) - .020 * Math.abs(Math.sin(t * 3.1416 * 7)), v), .002);
    surf(b, cov, 0, .86, 20, 0, 1, 10, { c: GR, id: WID }); surf(b, sec, .16, .93, 40, 0, .74, 4, { c: GL, id: WID2 }); surf(b, sec, .16, .93, 40, .74, 1, 2, { c: WH, id: WID2 });
    surf(b, (t, v) => skin(X(t), lerp(hiA, lowA(t) + .22, v), .006), .86, 1, 4, 0, 1, 8, { c: WH, id: WID2 }); // 白色三级飞羽端
    for (let i = 0; i < 5; i++) { const q = i / 4; const B = [-.150, .040 - .006 * i, s * (.050 - .003 * i)], T = [lerp(-.300, -.400, q), lerp(.018, .036, q), s * lerp(.020, .010 - .008 * (s > 0), q)]; const d = [T[0] - B[0], T[1] - B[1]], l = Math.hypot(...d); blade(b, B, T, [d[1] / l, -d[0] / l, 0], [0, 0, s], .0165, -.004, [[0, .92, DK], [.92, 1, WH]], { id: i % 2 ? WID : WID2 }); }
  } return b;
}
export function legGeo() {
  const b = new Batch(); for (const s of [1, -1]) b.group(() => { const z = s * .037; b.rod([-.004, -.068, z], [-.002, -.092, z], .0125, { c: WH, r1: .0075, seg: 8 }); b.rod([-.002, -.088, z], [.006, -.184, z], .0062, { c: LEG, seg: 8 }); b.sph(.002, -.128, z, .0082, { c: LEG, seg: 8 });
    const toe = [[.062, -.026], [.070, .000], [.062, .026]]; const pos = [.002, -.1835, z], up = -.1858; for (const [x, dz] of [[.060, -.027], [.052, -.013], [.069, 0], [.052, .013], [.060, .027]]) pos.push(x, up, z + dz * 1); b.tri(pos, [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5], { c: 0xf0b264, flat: true }); for (const [x, dz] of toe) b.rod([.002, -.183, z], [x, -.1848, z + dz], .0040, { c: LEG, r1: .0028, seg: 6 }); }); return b;
}
