// 碎石小岛（一棵树或一座凉亭）与远处的浮岛剪影
import { Geo, L, T, S, RX, RY, RZ, chain } from '../builder.js';
import { PI, TAU, lerp, clamp, sat, smooth, rng, noise3 } from '../util.js';
import { lathe, disc, coneRoof, dome, finialG, column, circPath, sweep, PROF, stairs, balustrade, gableRoof } from '../kit.js';
import { ISLETS, FAR } from '../layout.js';
import { rockField, rockMesh, profileRows, PROF_SAT, root } from '../rock.js';
const ROCKC = [1.0, .97, .94];

/** 小岛岩体 + 草顶；返回地面高度函数 */
export function miniRock(g, R0, D, seed, k = .42) {
  const f = rockField({ R0: t => R0 * (1 + .09 * Math.sin(2 * t + seed) + .06 * Math.sin(3 * t + seed * 2)), D, seed, prof: PROF_SAT, k }), moss = (p, n) => smooth(-D * .55, -1, p[1] + 4 * noise3(p[0] * .1, p[1] * .1, p[2] * .1 + seed)) * (.55 + .5 * Math.max(0, n[1]));
  rockMesh(g, null, { nT: Math.max(56, Math.round(R0 * 6.5)), ys: profileRows(PROF_SAT, R0, D, .55, -.35), tint: ROCKC, field: f, moss }); const G = (x, z) => { const e = Math.hypot(x, z) / R0; return .7 * (1 - e * e) + .28 * noise3(x * .16 + seed, 1, z * .16); };
  g.mat(L.GRASS, 1, 0); const nr = 10, na = 56, id = []; for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const t = TAU * (i % na) / na, r = j === nr ? f(t, -.35).r + .25 : R0 * .97 * j / nr, x = Math.sin(t) * r, z = Math.cos(t) * r, y = j === nr ? -.4 : G(x, z), e = .3, nx = G(x - e, z) - G(x + e, z), nz = G(x, z - e) - G(x, z + e), l = Math.hypot(nx, 2 * e, nz); id.push(g.v(x, y, z, nx / l, 2 * e / l, nz / l, x, z)); }
  const W = na + 1; for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) { if (!j) g.cur.tri(id[i], id[W + i], id[W + i + 1]); else g.cur.quad(id[j * W + i], id[j * W + i + 1], id[(j + 1) * W + i + 1], id[(j + 1) * W + i]); } return G;
}
export function islets() {
  return ISLETS.map((s, k) => {
    const g = new Geo(), R = rng(s.seed * 9), G = miniRock(g, s.R, s.D, s.seed); for (let i = 0; i < 9; i++) { const a = R() * TAU, r = s.R * R.r(.9, 1.0); g.mat(L.BARK, [1.05, .98, .88], .3); root(g, [Math.sin(a) * r, -1.5, Math.cos(a) * r], [Math.sin(a) * .5, -1, Math.cos(a) * .5], R.r(5, 12), R.r(.12, .3), s.seed * 50 + i, 1, { gravity: .3 }); g.put('vine', Math.sin(a + .3) * (s.R + .4), -.2, Math.cos(a + .3) * (s.R + .4), a + .3, [R.r(1.6, 3.4), R.r(2, 6), 1.4], 1, R()); }
    if (s.kind === 'tree') { g.add('broad', chain(T(.6, G(.6, 0) - .15, 0), RY(k), RZ(.06), S(1.35)), k ? [1.0, 1.02, .8] : [1.3, .82, .42]); g.put('bench', -3.2, G(-3.2, 2.4), 2.4, -.9); g.put('lamp', -5.4, G(-5.4, 1), 1, 0, .9); }
    else { const y = G(0, 0) + .1; g.mat(L.STONE, 1.1, .2); for (const [r, h] of [[5.2, 0], [4.75, .2], [4.3, .4]]) { g.mat(L.STONE, 1.08, .2); lathe(g, [[r, y + h - .8], [r, y + h + .2]], 8, { a0: PI / 8, a1: PI / 8 + TAU, crease: .01 }); g.mat(L.PAVING, 1.08, .1); disc(g, 0, r, y + h + .2, 8, 0, 0, PI / 8, PI / 8 + TAU); } for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4; column(g, Math.sin(a) * 3.5, y + .6, Math.cos(a) * 3.5, 4.1, .26, { tint: 1.12 }); if (i % 2) g.at(0, y + .6, 0, a + PI / 8, () => g.put('bench', 0, 0, 2.7, PI, .9)); } g.mat(L.STONE, 1.1, .15); sweep(g, PROF.cornice(.7), circPath(3.75, y + 4.7, 8, PI / 8, PI / 8 + TAU), { closed: true }); lathe(g, [[3.1, y + 4.7], [3.8, y + 4.7]], 8, { a0: PI / 8, a1: PI / 8 + TAU, crease: .01 }); const t = dome(g, 3.7, 3.2, y + 5.4, { seg: 32, rows: 10, ribs: 8, ribW: .24, ribD: .15, layer: L.COPPER, a0: PI / 8 }); finialG(g, 0, t - .1, 0, 1.1); (g.data.flags = g.data.flags || []).push([0, t + 2.6, 0, 1.7, .8, k % 3]); g.put('olive', -6.6, G(-6.6, -4), -4, 1, 1.05); g.put('cypress', 6.6, G(6.6, -4.4), -4.4, 0, .8); g.put('cypress', 7.6, G(7.6, -2.2), -2.2, 0, .65); g.put('lampS', 5.4, G(5.4, 4), 4, 0, .9); }
    for (let i = 0; i < 46; i++) { const a = R() * TAU, r = Math.sqrt(R()) * s.R * .93, x = Math.sin(a) * r, z = Math.cos(a) * r; if (s.kind !== 'tree' && r < 5.6) continue; g.put(R.chance(.3) ? 'bloom' : R.chance(.4) ? 'bush' : 'tuft', x, G(x, z) - .05, z, R() * 6, R.r(.6, 1.3), R.chance(.5) ? [1.1, 1.0, .9] : [.95, 1.05, .8]); }
    return { ...g.finish('islet' + k), frame: 'islet' + k };
  });
}
export function farIslands() {
  const g = new Geo(); FAR.forEach((s, k) => g.at(...s.p, s.ry, () => {
    const R = rng(s.seed), R0 = 175, f = rockField({ R0: t => R0 * (1 + .1 * Math.sin(2 * t + s.seed) + .06 * Math.sin(3 * t)), D: 250, seed: s.seed, prof: PROF_SAT, k: 1.5 }); rockMesh(g, null, { nT: 84, ys: profileRows(PROF_SAT, R0, 250, 6, 0), tint: ROCKC, field: f, moss: (p, n) => smooth(-90, 0, p[1]) * .8 }); g.mat(L.GRASS, 1); disc(g, 0, R0, .5, 48);
    for (let i = 0; i < 3; i++) { const a = R() * TAU, r = R0 * .5, ff = rockField({ R0: () => 46, D: 150, seed: s.seed + i, prof: PROF_SAT, k: 1.1, cx: Math.sin(a) * r, cz: Math.cos(a) * r }); rockMesh(g, null, { nT: 28, ys: profileRows(PROF_SAT, 46, 150, 7, 0), tint: ROCKC, field: ff, cx: Math.sin(a) * r, cz: Math.cos(a) * r, y0: -70 }); }
    const tower = (x, z, r, h, c) => { g.mat(L.STONE, 1.1, .1); lathe(g, [[r * 1.1, 0], [r, h * .5], [r * .95, h], [r * 1.25, h + r * .3], [r * 1.25, h + r * .9]], 12, { cx: x, cz: z }); coneRoof(g, r * 1.2, r * c, h + r * .9, 12, { cx: x, cz: z, finial: r * .3 }); };
    const n = 15; g.mat(L.STONE, 1.08, .1); lathe(g, [[R0 * .82, -4], [R0 * .82, 20], [R0 * .79, 20], [R0 * .79, 0]], 40); for (let i = 0; i < n; i++) { const a = TAU * i / n; tower(Math.sin(a) * R0 * .82, Math.cos(a) * R0 * .82, R.r(6, 9), R.r(24, 34), 2.4); }
    if (k === 1) { g.mat(L.STONE, 1.1, .1); lathe(g, [[64, 0], [60, 40], [56, 40]], 24); lathe(g, [[34, 40], [32, 84]], 20); const t = dome(g, 33, 40, 84, { seg: 32, rows: 10, ribs: 12, ribW: 1.4, ribD: 1 }); tower(0, 0, 5, t + 14, 6); for (let i = 0; i < 6; i++) { const a = TAU * i / 6; tower(Math.sin(a) * 50, Math.cos(a) * 50, 7, R.r(62, 92), 4); } } else { for (let i = 0; i < 12; i++) { const a = R() * TAU, r = R.r(10, 95) * .9; tower(Math.sin(a) * r, Math.cos(a) * r, R.r(5, 12), R.r(40, 130) * (1.15 - r / 110), R.r(3, 5)); } for (let i = 0; i < 40; i++) { const a = R() * TAU, r = R.r(40, 130), w = R.r(8, 15), h = R.r(9, 17); g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.mat(L.PLASTER, 1.05); g.box(-w / 2, 0, -5, w / 2, h, 5, 51); gableRoof(g, -w / 2, w / 2, -5, 5, h, 6, { layer: R.chance(.6) ? L.COPPER : L.TERRA, ridge: false }); }); } }
  })); return g.finish('farIslands');
}
