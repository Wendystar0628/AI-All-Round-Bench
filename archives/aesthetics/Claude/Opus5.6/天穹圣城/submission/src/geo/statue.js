// 石像：用有符号距离场塑形（长袍、披风、手臂、面部、持物），再以稀疏的表面网格法提取三角面。
import { sat, clamp, lerp, smooth, noise3, fbm3, PI, TAU } from './util.js';
import { L } from './builder.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const cap = (x, y, z, a, b, r0, r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = sat((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (r0 + (r1 - r0) * t); };
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d); return (k - 1) * Math.min(r[0], r[1], r[2]) * (k > 1 ? 1 : 1); };
const box = (x, y, z, c, h, r = .01) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
const tor = (x, y, z, c, R, r) => { const q = Math.hypot(x - c[0], y - c[1]) - R; return Math.hypot(q, z - c[2]) - r; };

/** 人像距离场。身高约 1.8，脚底 y=0，面朝 +z */
export function figure(o) {
  const { seed = 1, armR, armL, beard = 0, hood = 0, crown = 0, hair = 1, cape = 1, wings = 0, items = [], girth = 1, lean = 0, armor = 0, halo = 0 } = o, s = seed * 3.77;
  const sh = [[-.195, 1.405, -.01], [.195, 1.405, -.01]], arms = [armR, armL];
  return (x, y, z) => {
    const X = x, Z = z; x -= lean * smooth(.2, 1.3, y) * .06; let d = 9;
    // 下裳：自腰至地渐宽，褶子越往下越深
    if (y < 1.2) { const t = sat(1 - y / 1.06), th = Math.atan2(x, z), rx = (.158 + .135 * Math.pow(t, 1.15)) * girth, rz = (.128 + .135 * Math.pow(t, 1.1)) * girth, w = noise3(x * 2 + s, y * 1.3, z * 2) * 1.6, f = (Math.pow(Math.abs(Math.cos(th * 6.5 + s + w + y * .8)), .7) - .55) * .036 + (Math.pow(Math.abs(Math.cos(th * 11 + s * 2 - w * 1.4)), .8) - .5) * .014; const k = Math.sqrt((x / rx) ** 2 + (z / rz) ** 2), m = Math.min(rx, rz); d = Math.max((k - 1) * m - f * (.15 + 1.15 * t), y - 1.12, -y); }
    // 躯干与胸前斜褶
    const fold = .008 * Math.sin((x * .7 + y * 1.1) * 62 + s + 3 * noise3(x * 5, y * 5, z * 5 + s)) * (armor ? .15 : 1);
    d = smin(d, ell(x, y, z, [0, 1.23, -.005], [.178 * girth, .25, .125 * girth]) - fold, .05); d = smin(d, ell(x, y, z, [0, 1.36, -.01], [.205, .115, .115]) - fold * .7, .05);
    d = smin(d, cap(x, y, z, [-.105, 1.015, .0], [.105, 1.015, .0], .125 * girth, .125 * girth), .04); // 腰带
    d = Math.min(d, Math.max(Math.abs(y - 1.045 + .02 * Math.cos(x * 9)) - .022, Math.hypot(x / 1.24, z) - .146 * girth));
    if (armor) { for (const e of [-1, 1]) { d = smin(d, ell(x, y, z, [e * .215, 1.43, -.005], [.105, .072, .1]), .012); d = smin(d, ell(x, y, z, [e * .225, 1.375, 0], [.09, .06, .092]), .012); } d = Math.min(d, Math.max(Math.abs(Math.hypot(x, (y - 1.3) * .8) - .13) - .008, Math.abs(z - .13) - .03)); }
    // 手臂与宽袖
    for (let i = 0; i < 2; i++) { const a = arms[i]; if (!a) continue; const q = sh[i], e = a.e, h = a.h; d = smin(d, cap(x, y, z, q, e, .072, .058) - fold * .5, .045); const sl = a.sleeve ?? 1; d = smin(d, cap(x, y, z, e, h, .05, .042 + .034 * sl) - fold * .4, .03);
      if (sl > .5) { const m = [lerp(e[0], h[0], .72), lerp(e[1], h[1], .72), lerp(e[2], h[2], .72)]; d = smin(d, cap(x, y, z, m, [m[0], m[1] - .16 * sl, m[2] - .02], .045, .018), .05); }
      const v = [h[0] - e[0], h[1] - e[1], h[2] - e[2]], l = Math.hypot(...v), n = v.map(k => k / l); d = smin(d, cap(x, y, z, [h[0] + n[0] * .02, h[1] + n[1] * .02, h[2] + n[2] * .02], [h[0] + n[0] * .085, h[1] + n[1] * .085, h[2] + n[2] * .085], .034, .026), .012); }
    // 颈、头、面
    const hy = 1.635, hz = .018; d = smin(d, cap(x, y, z, [0, 1.42, -.01], [0, 1.57, .005], .058, .05), .03);
    let hd = ell(x, y, z, [0, hy, hz], [.079, .108, .095]); hd = smin(hd, ell(x, y, z, [0, hy - .065, hz + .03], [.052, .052, .06]), .03);
    if (Math.abs(x) < .2 && y > 1.45 && z > 0) { hd = smin(hd, cap(x, y, z, [0, hy + .028, hz + .092], [0, hy - .022, hz + .112], .010, .0155), .012); const ax = Math.abs(x); hd = smax(hd, -ell(ax, y, z, [.034, hy + .013, hz + .1], [.022, .014, .022]), .012); hd = smin(hd, cap(ax, y, z, [.012, hy + .034, hz + .094], [.056, hy + .031, hz + .073], .0085, .007), .01); hd = smax(hd, -box(x, y, z, [0, hy - .052, hz + .1], [.022, .003, .014], .002), .006); }
    d = smin(d, hd, .022);
    if (hair) { const w = .008 * Math.sin(y * 110 + Math.atan2(x, z) * 8 + s); d = smin(d, smax(ell(x, y, z, [0, hy + .018, hz - .028], [.094, .115, .1]) - w, -(ell(x, y, z, [0, hy - .03, hz + .085], [.07, .105, .07])), .02), .012); if (hair > 1) d = smin(d, cap(x, y, z, [0, hy - .02, hz - .085], [0, 1.28, -.115], .075, .055) - w, .03); }
    if (beard) { const w = .007 * Math.sin(x * 150 + s + y * 20) + .005 * Math.sin(y * 60 + x * 40); d = smin(d, cap(x, y, z, [0, hy - .072, hz + .066], [0, hy - .072 - .2 * beard, hz + .085], .044, .012) - w, .018); }
    if (hood) { const c = ell(x, y, z, [0, hy + .012, hz - .022], [.115, .145, .128]), i = ell(x, y, z, [0, hy - .012, hz + .05], [.082, .125, .115]); d = smin(d, smax(Math.abs(c + .008) - .012, -i, .015), .012); d = smin(d, smax(ell(x, y, z, [0, 1.45, -.02], [.19, .1, .135]), -(z - .1 + (1.52 - y) * .3), .03), .04); }
    if (crown) { const th = Math.atan2(x, z - hz), pk = .035 * Math.pow(Math.abs(Math.cos(th * 4)), 3); d = Math.min(d, Math.max(Math.abs(Math.hypot(x / .93, z - hz + .008) - .099) - .009, hy + .055 - y, y - hy - .095 - pk * crown)); }
    // 披风：肩后垂地的薄壳
    if (cape) { const t = sat(1 - y / 1.42), th = Math.atan2(x, -z), w = .19 + .15 * t, fo = (Math.pow(Math.abs(Math.cos(th * 7 + s * 1.3)), .7) - .5) * .045 * (.2 + t); const r = Math.hypot(x * .93, z + .02), c = Math.max(Math.abs(r - w - fo) - .016, y - 1.47 + r * .25, -y + .015, z - .02 + Math.abs(x) * .12 - .05); d = smin(d, c, .03); }
    if (wings) { const ax = Math.abs(x), u = (ax - .07) / .62, wy = y; if (ax > .03 && ax < .8) { const topY = 1.5 + .34 * Math.sin(sat(u) * PI * .62) * wings, botY = .30 + .55 * sat(u) * sat(u) + .02, fe = .012 * Math.sin((ax * 26 - wy * 6)) + .010 * Math.sin(wy * 48 + ax * 30); const zz = z + .15 + .16 * u * u; const c = Math.max(Math.abs(zz) - .022 - fe * .7, wy - topY - fe, botY - wy - Math.abs(Math.sin(ax * 30)) * .05, ax - .68 + Math.max(0, .9 - wy) * .35, .05 - ax); d = Math.min(d, c * .8); } }
    if (halo) d = Math.min(d, Math.max(Math.abs(Math.hypot(x, y - hy - .01) - .2) - .014, Math.abs(z + .06) - .012));
    x = X; z = Z; for (const it of items) d = smin(d, it(x, y, z), .006); return Math.min(d, Math.max(Math.hypot(x, z) - .34, Math.abs(y + .03) - .032));
  };
}
/** 持物 */
export const IT = {
  staff: (x0, z0, y1, head = 'orb', y0 = 0) => (x, y, z) => { let d = cap(x, y, z, [x0, y0, z0], [x0, y1, z0], .019, .017); if (head === 'orb') { d = Math.min(d, Math.hypot(x - x0, y - y1 - .055, z - z0) - .05); d = Math.min(d, tor(x, y, z, [x0, y1 + .055, z0], .082, .011)); } if (head === 'cross') d = Math.min(d, cap(x, y, z, [x0 - .09, y1 - .12, z0], [x0 + .09, y1 - .12, z0], .016, .016)); if (head === 'crook') d = Math.min(d, Math.max(tor(x, y, z, [x0 + .06, y1, z0], .06, .015), -(y - y1 + .02) * (x > x0 + .06 ? 1 : -1) - .0)); if (head === 'sun') { const r = Math.hypot(x - x0, y - y1 - .07), a = Math.atan2(x - x0, y - y1 - .07); d = Math.min(d, Math.max(r - .062 - .03 * Math.pow(Math.abs(Math.cos(a * 6)), 4), Math.abs(z - z0) - .014)); } return d; },
  sword: (x0, z0, y1) => (x, y, z) => Math.min(box(x, y, z, [x0, y1 * .5, z0], [.026, y1 * .5, .010], .004), box(x, y, z, [x0, y1, z0], [.10, .014, .016], .006), cap(x, y, z, [x0, y1, z0], [x0, y1 + .15, z0], .015, .014), Math.hypot(x - x0, y - y1 - .17, z - z0) - .026),
  book: (c, t = .5) => (x, y, z) => { const a = Math.cos(t), b = Math.sin(t), Y = y - c[1], Z = z - c[2]; return box(x, Y * a - Z * b, Y * b + Z * a, [c[0], 0, 0], [.095, .125, .022], .006); },
  orb: (c, r = .07) => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r,
  shield: (c, r = .22) => (x, y, z) => { const q = Math.hypot((x - c[0]), (y - c[1]) * .82); return Math.min(Math.max(q - r, Math.abs(z - c[2] + q * q * .8) - .018), Math.max(Math.abs(q - r * .86) - .014, Math.abs(z - c[2] + q * q * .8 - .012) - .02), Math.hypot(x - c[0], y - c[1], z - c[2] - .02) - .045); },
  lyre: c => (x, y, z) => { const X = x - c[0], Y = y - c[1], Z = z - c[2]; let d = Math.max(Math.abs(Math.hypot(X * 1.15, Y * .8) - .12) - .017, Math.abs(Z) - .02, Y - .11); d = Math.min(d, box(X, Y, Z, [0, .125, 0], [.13, .013, .015], .004)); for (let i = -2; i <= 2; i++) d = Math.min(d, cap(X, Y, Z, [i * .025, -.12, 0], [i * .025, .12, 0], .004, .004)); return d; },
  scales: c => (x, y, z) => { const X = x - c[0], Y = y - c[1], Z = z - c[2]; let d = Math.min(cap(X, Y, Z, [0, 0, 0], [0, .05, 0], .013, .013), cap(X, Y, Z, [-.17, .05, 0], [.17, .05, 0], .010, .010)); for (const e of [-1, 1]) { d = Math.min(d, cap(X, Y, Z, [e * .17, .05, 0], [e * .17, -.14, 0], .005, .005)); d = Math.min(d, Math.max(ell(X, Y, Z, [e * .17, -.14, 0], [.06, .032, .06]), Y + .14)); } return d; },
  lantern: c => (x, y, z) => Math.min(box(x, y, z, [c[0], c[1] - .1, c[2]], [.042, .062, .042], .01), cap(x, y, z, [c[0], c[1] - .03, c[2]], [c[0], c[1] + .01, c[2]], .012, .012)),
  scroll: (a, b) => (x, y, z) => cap(x, y, z, a, b, .026, .026),
  horn: c => (x, y, z) => cap(x, y, z, c, [c[0] + .02, c[1] + .1, c[2] + .42], .012, .055),
  wreath: c => (x, y, z) => tor(x, y, z, c, .085, .02 + .006 * Math.sin(Math.atan2(x - c[0], y - c[1]) * 14))
};
/** 广场与门廊的十二尊立像：姿态、持物各不相同 */
export const FIGS = [
  { seed: 1, beard: 1, hair: 2, armR: { e: [-.27, 1.17, .02], h: [-.25, 1.25, .22], sleeve: .8 }, armL: { e: [.25, 1.14, .05], h: [.08, 1.16, .2] }, items: [IT.staff(-.25, .27, 1.72, 'crook')] },
  { seed: 2, hair: 2, crown: 1, armR: { e: [-.25, 1.14, .06], h: [-.07, 1.2, .2] }, armL: { e: [.25, 1.14, .06], h: [.07, 1.17, .21] }, items: [IT.book([0, 1.24, .25], .5)] },
  { seed: 3, armor: 1, hair: 1, armR: { e: [-.26, 1.17, .05], h: [-.05, 1.06, .23], sleeve: .2 }, armL: { e: [.26, 1.17, .05], h: [.05, 1.03, .23], sleeve: .2 }, items: [IT.sword(0, .27, .98)] },
  { seed: 4, wings: 1, hair: 2, cape: 0, armR: { e: [-.24, 1.16, .07], h: [-.03, 1.27, .2] }, armL: { e: [.24, 1.16, .07], h: [.03, 1.27, .2] } },
  { seed: 5, hood: 1, hair: 0, armR: { e: [-.27, 1.2, .08], h: [-.24, 1.38, .26] }, armL: { e: [.25, 1.12, .0], h: [.16, 1.0, .17] }, items: [IT.lantern([-.24, 1.44, .3]), IT.staff(-.24, .3, 1.5, '', 1.3)] },
  { seed: 6, hair: 2, armR: { e: [-.25, 1.15, .08], h: [-.02, 1.13, .22] }, armL: { e: [.29, 1.2, .06], h: [.2, 1.3, .2] }, items: [IT.lyre([.08, 1.24, .27])] },
  { seed: 7, beard: 1, hood: 1, hair: 0, armR: { e: [-.31, 1.33, .06], h: [-.3, 1.58, .16] }, armL: { e: [.25, 1.12, .03], h: [.13, 1.08, .2] }, items: [IT.scales([-.31, 1.6, .24])] },
  { seed: 8, armor: 1, crown: 1, armR: { e: [-.27, 1.16, .0], h: [-.27, 1.22, .2], sleeve: .2 }, armL: { e: [.27, 1.14, .02], h: [.22, 1.0, .16], sleeve: .2 }, items: [IT.staff(-.27, .25, 1.85, 'sun'), IT.shield([.2, .82, .26], .24)] },
  { seed: 9, wings: 1, hair: 1, cape: 0, armR: { e: [-.27, 1.3, .1], h: [-.09, 1.5, .22] }, armL: { e: [.24, 1.13, .0], h: [.2, .96, .12] }, items: [IT.horn([-.03, 1.59, .13])] },
  { seed: 10, hair: 2, beard: .7, armR: { e: [-.25, 1.13, .0], h: [-.18, .97, .15] }, armL: { e: [.29, 1.32, .08], h: [.24, 1.52, .24] }, items: [IT.scroll([.16, 1.55, .3], [.36, 1.55, .3])] },
  { seed: 11, crown: 1, hair: 2, armR: { e: [-.26, 1.16, .07], h: [-.13, 1.22, .24] }, armL: { e: [.25, 1.13, -.02], h: [.24, .97, .08] }, items: [IT.orb([-.09, 1.31, .28], .072)] },
  { seed: 12, hood: 1, hair: 0, armR: { e: [-.25, 1.15, .06], h: [-.08, 1.12, .2] }, armL: { e: [.25, 1.15, .06], h: [.08, 1.12, .2] }, items: [IT.wreath([0, 1.12, .3])] }
];
/** 岩龛里的守护神：双手拄杖、披甲戴冠、收拢的巨翼 */
export const GUARDIAN = { seed: 21, armor: 1, beard: 1.15, hair: 2, crown: 1.3, cape: 1, wings: 1.12, girth: 1.12, halo: 1, armR: { e: [-.29, 1.13, .1], h: [-.045, 1.2, .285], sleeve: .55 }, armL: { e: [.29, 1.1, .1], h: [.045, 1.1, .285], sleeve: .55 }, items: [IT.staff(0, .335, 1.33, 'sun')] };

/** 稀疏表面网格：先粗格判距，再细格取面 */
export function polygonize(f, box_, cell) {
  const [x0, y0, z0, x1, y1, z1] = box_, nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, B = 6;
  const V = new Float32Array(nx * ny * nz).fill(9), I = (i, j, k) => i + nx * (j + ny * k), blk = [];
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) { const h = B * cell / 2, d = f(x0 + i * cell + h, y0 + j * cell + h, z0 + k * cell + h); if (Math.abs(d) < h * 1.7321 + cell * 2 + .06) blk.push([i, j, k]); }
  for (const [a, b, c] of blk) for (let k = c; k <= Math.min(nz - 1, c + B); k++) for (let j = b; j <= Math.min(ny - 1, b + B); j++) for (let i = a; i <= Math.min(nx - 1, a + B); i++) { const q = I(i, j, k); if (V[q] === 9) V[q] = f(x0 + i * cell, y0 + j * cell, z0 + k * cell); }
  const id = new Map(), pos = [], idx = [], C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float32Array(8);
  for (const [a, b, c] of blk) for (let k = c; k < Math.min(nz - 1, c + B); k++) for (let j = b; j < Math.min(ny - 1, b + B); j++) for (let i = a; i < Math.min(nx - 1, a + B); i++) {
    let m = 0; for (let e = 0; e < 8; e++) { v[e] = V[I(i + C[e][0], j + C[e][1], k + C[e][2])]; if (v[e] < 0) m |= 1 << e; } if (m === 0 || m === 255) continue; let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [p, q] of E) { if ((v[p] < 0) === (v[q] < 0)) continue; const t = v[p] / (v[p] - v[q]); sx += lerp(C[p][0], C[q][0], t); sy += lerp(C[p][1], C[q][1], t); sz += lerp(C[p][2], C[q][2], t); n++; }
    id.set(I(i, j, k), pos.length / 3); pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
  }
  const G = (i, j, k) => id.get(I(i, j, k)); for (const key of id.keys()) { const i = key % nx, j = Math.floor(key / nx) % ny, k = Math.floor(key / (nx * ny)), s = V[key] < 0; const T = (a, b, c, d) => { if (a === undefined || b === undefined || c === undefined || d === undefined) return; if (s) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
    if (i + 1 < nx && s !== (V[I(i + 1, j, k)] < 0) && j > 0 && k > 0) T(G(i, j - 1, k - 1), G(i, j, k - 1), G(i, j, k), G(i, j - 1, k)); if (j + 1 < ny && s !== (V[I(i, j + 1, k)] < 0) && i > 0 && k > 0) T(G(i - 1, j, k - 1), G(i - 1, j, k), G(i, j, k), G(i, j, k - 1)); if (k + 1 < nz && s !== (V[I(i, j, k + 1)] < 0) && i > 0 && j > 0) T(G(i - 1, j - 1, k), G(i, j - 1, k), G(i, j, k), G(i - 1, j, k)); }
  return { pos, idx };
}
/** 把距离场写进构建器，法线取梯度；wet=-1 标记三平面贴图 */
export function emitSDF(g, f, box_, cell, o = {}) {
  const { layer = L.STONE, tint = 1, moss = .15, eps = cell * .55 } = o, m = polygonize(f, box_, cell), n = m.pos.length / 3, map = []; g.mat(layer, tint, moss); g.wet = -1;
  for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2]; let a = f(x + eps, y, z) - f(x - eps, y, z), b = f(x, y + eps, z) - f(x, y - eps, z), c = f(x, y, z + eps) - f(x, y, z - eps); const l = Math.hypot(a, b, c) || 1; g.par[0] = clamp((moss + Math.max(0, b / l) * (o.mossUp ?? 0)) * 255, 0, 255) | 0; map.push(g.v(x, y, z, a / l, b / l, c / l, x, y)); }
  for (let i = 0; i < m.idx.length; i += 3) g.cur.tri(map[m.idx[i]], map[m.idx[i + 1]], map[m.idx[i + 2]]); g.wet = 0; return m.idx.length / 3;
}
export const FBOX = [-.72, -.07, -.42, .72, 2.02, .72];
