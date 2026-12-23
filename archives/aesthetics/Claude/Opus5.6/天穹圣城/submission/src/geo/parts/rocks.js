// 主岛与卫星岛的岩体
import { Geo, L, T, RY, RX, RZ, S, chain } from '../builder.js';
import { PI, TAU, DEG, smooth, lerp, sat, clamp, noise3, fbm3, rng, angDiff, hash3 } from '../util.js';
import { SAT, satR, Rw, FALLS, RIM_Y } from '../layout.js';
import { mainR, mainRock, rockField, rockMesh, profileRows, PROF_MAIN, PROF_SAT, NICHE, OLDGATE, inOpening } from '../rock.js';
import { satGround, rimDrop } from '../sat.js';

const ROCKC = [1.0, .97, .94];
/** 苔藓：上部、朝上的面更多 */
const mossMain = (p, n) => { const h = smooth(-120, -6, p[1] + 26 * noise3(p[0] * .02, p[1] * .02, p[2] * .02)); return h * (.42 + .5 * Math.max(0, n[1]) + .3 * noise3(p[0] * .06, p[1] * .05, p[2] * .06)) + Math.max(0, n[1] - .45) * .5; };
const wetMain = (p, th) => { let w = 0; for (const f of FALLS) { const d = Math.abs(angDiff(th, f.a)) * 180; w = Math.max(w, 1 - smooth(f.w * .4, f.w * 1.5, d)); } return w * smooth(4, -10, p[1]) * .85; };

export function rockMain(k) {
  const g = new Geo(), a0 = TAU * k / 4, a1 = a0 + TAU / 4, ys = profileRows(PROF_MAIN, 190, 226, 0.92, RIM_Y);
  rockMesh(g, mainR, { a0, a1, nT: 340, ys, tint: ROCKC, moss: mossMain, field: mainRock, wet: wetMain, skip: (th, y) => inOpening(NICHE, th, y) || inOpening(OLDGATE, th, y) });
  // 岩顶边缘：城墙脚外的一圈窄草坡
  g.mat(L.GRASS, [.95, 1, .9], 0); const n = 85;
  for (let i = 0; i < n; i++) { const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n, p = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r]; const o0 = mainR(t0, RIM_Y), o1 = mainR(t1, RIM_Y); g.quad(p(t0, o0 + .15, RIM_Y - .05), p(t1, o1 + .15, RIM_Y - .05), p(t1, Rw(t1) + .2, .12), p(t0, Rw(t0) + .2, .12)); g.quad(p(t0, Rw(t0) + .2, .12), p(t1, Rw(t1) + .2, .12), p(t1, Rw(t1) - 7, .12), p(t0, Rw(t0) - 7, .12)); }
  // 垂在四周的岩刺，让倒锥的下缘错落
  const R = rng(500 + k);
  for (let i = 0; i < 6; i++) {
    const a = a0 + (i + R.r(.2, .8)) / 6 * (a1 - a0), r = [128, 74, 108, 58, 118, 88][i] * R.r(.92, 1.08), v = 1 - r / 215, under = -34 - 176 * Math.pow(v, .82); if (Math.abs(angDiff(a, 0)) < .26 && r > 100) continue; const rad = R.r(15, 25) * (r < 80 ? .8 : 1), dep = R.r(62, 92) * (r > 100 ? .9 : .8), y = under + dep * R.r(.38, .52), seed = 900 + k * 10 + i;
    const f = rockField({ R0: t => rad * (1 + .2 * Math.sin(2 * t + seed) + .12 * Math.sin(3 * t + seed)), D: dep, seed, prof: PROF_SAT, k: .8, cx: Math.sin(a) * r, cz: Math.cos(a) * r });
    rockMesh(g, null, { nT: 72, ys: profileRows(PROF_SAT, rad, dep, 1.25), tint: ROCKC, field: f, cx: Math.sin(a) * r, cz: Math.cos(a) * r, y0: y, moss: (p, n) => mossMain(p, n) * .8 });
  }
  return { ...g.finish('rockMain' + k), frame: 'city' };
}
export function satRocks(keys) {
  return keys.map(k => {
    const s = SAT[k], g = new Geo(), R0 = t => satR(s, t), sk = .62, f = rockField({ R0: t => R0(t) + 1.2, D: s.D, seed: s.seed, prof: PROF_SAT, k: sk });
    const moss = (p, n) => { const h = smooth(-s.D * .62, -2, p[1] + 10 * noise3(p[0] * .05 + s.seed, p[1] * .05, p[2] * .05)); return h * (.5 + .5 * Math.max(0, n[1]) + .3 * noise3(p[0] * .1, p[1] * .1, p[2] * .1)); };
    rockMesh(g, null, { nT: Math.round(s.R * 6.6), ys: profileRows(PROF_SAT, s.R, s.D, .8, -.4), tint: ROCKC, field: f, moss, dy: k === 'monastery' ? (th, y) => rimDrop(k, th) * smooth(-44, 0, y) : null });
    // 岛面：草坡 + 起伏
    const G = satGround(k), nr = Math.round(s.R / 1.15), na = Math.round(s.R * 3.6); const id = []; g.mat(L.GRASS, 1, 0);
    for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) {
      const t = TAU * (i % na) / na, u = Math.pow(j / nr, .8), r = (j === nr ? f(t, -.4).r + .3 : R0(t) * u * 1.0), x = Math.sin(t) * r, z = Math.cos(t) * r, y = j === nr ? rimDrop(k, t) - .45 : G(x, z), e = .4, nx = G(x - e, z) - G(x + e, z), nz = G(x, z - e) - G(x, z + e), l = Math.hypot(nx, 2 * e, nz);
      const c = .85 + .3 * noise3(x * .06, s.seed, z * .06) + .14 * noise3(x * .3, s.seed, z * .3); g.c = [Math.min(255, c * 1.02 * 128) | 0, Math.min(255, c * 128) | 0, Math.min(255, c * .92 * 128) | 0]; id.push(g.v(x, y, z, nx / l, 2 * e / l, nz / l, x, z));
    }
    const W = na + 1; for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) { if (j === 0) g.cur.tri(id[i], id[W + i], id[W + i + 1]); else g.cur.quad(id[j * W + i], id[j * W + i + 1], id[(j + 1) * W + i + 1], id[(j + 1) * W + i]); }
    const R = rng(s.seed * 31); for (let i = 0; i < 4; i++) { const a = R.r(0, TAU), r = s.R * R.r(.25, .55), rad = s.R * R.r(.16, .27), dep = s.D * R.r(.34, .52), seed = s.seed * 7 + i, cx = Math.sin(a) * r, cz = Math.cos(a) * r, ff = rockField({ R0: () => rad, D: dep, seed, prof: PROF_SAT, k: .5, cx, cz }); rockMesh(g, null, { nT: 40, ys: profileRows(PROF_SAT, rad, dep, 1.1), tint: ROCKC, field: ff, cx, cz, y0: -s.D * R.r(.3, .46), moss: (p, n) => moss(p, n) * .7 }); }
    return { ...g.finish('rock_' + k), frame: k };
  });
}
