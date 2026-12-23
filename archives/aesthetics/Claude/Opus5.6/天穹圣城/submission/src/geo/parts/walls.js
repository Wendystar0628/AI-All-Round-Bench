// 城墙一圈：墙体、雉堞、扶壁、圆塔、城门楼、侧门、挑台、登城石阶与马道
import { Geo, L, T, RX, RY, RZ, S, chain, bendCyl } from '../builder.js';
import { PI, TAU, DEG, lerp, clamp, sat, rng, smooth, angDiff, mod } from '../util.js';
import { lathe, disc, prism, polyH, polyV, sweep, rectPath, circPath, tube, beam, rod, arc, archRise, ribbon, bar, circle2, panel, openLine, archivolt, voussoirs, coneRoof, stairs, balustrade, parapet, column, pilaster, PROF, rectMold, dentils, finialG, arcade, slabV } from '../kit.js';
import { Rw, Y, LINKS, FALLS, cityGround } from '../layout.js';

const P = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r], IN = 4.4, TOP = Y.walk;
/** 沿城墙的路径（外缘偏移 d），a0→a1，方向保证外侧朝外 */
const wallPath = (a0, a1, d, y, step = 2.2) => { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * 190 / step)); return Array.from({ length: n + 1 }, (_, i) => { const t = a1 - (a1 - a0) * i / n; return P(t, Rw(t) + d, y); }); };
/** 在城墙某角度建立局部坐标：+z 朝外，原点在外墙脚 */
const atWall = (g, t, fn, d = 0) => { const e = .004, a = P(t - e, Rw(t - e), 0), b = P(t + e, Rw(t + e), 0), ry = Math.atan2(-(b[2] - a[2]), b[0] - a[0]); const p = P(t, Rw(t) + d, 0); g.at(p[0], 0, p[2], ry, fn); };
export const wallFrame = t => { const e = .004, a = P(t - e, Rw(t - e), 0), b = P(t + e, Rw(t + e), 0); return { ry: Math.atan2(-(b[2] - a[2]), b[0] - a[0]), p: P(t, Rw(t), 0) }; };

const GATES = Object.entries(LINKS).filter(([k]) => k !== 'wheel').map(([k, a]) => ({ k, a, w: k === 'harbor' ? 10 : 7 }));
export const PLAT = [{ a: 25 * DEG, r: 6.6 }, { a: -54 * DEG, r: 5.6 }]; // 悬挑观景平台
/** 圆塔的角度：避开城门、侧门、出水口与挑台 */
export const TOWERS = (() => {
  const no = [[0, 9 * DEG], ...GATES.map(x => [x.a, 5.2 * DEG]), ...FALLS.filter(f => Math.abs(f.a) > .3).map(f => [f.a, 4.4 * DEG]), ...PLAT.map(p => [p.a, 4.6 * DEG]), [LINKS.wheel, 3 * DEG]], out = [];
  for (let i = 0; i < 23; i++) { let a = -PI + TAU * (i + .5) / 23; for (let k = 0; k < 40; k++) { const h = no.find(n => Math.abs(angDiff(a, n[0])) < n[1]); if (!h) break; a += (angDiff(a, h[0]) >= 0 ? 1 : -1) * .4 * DEG; } if (out.every(b => Math.abs(angDiff(a, b)) > 9 * DEG)) out.push(a); } return out;
})();
const WALLP = [[1.5, -1.2], [1.35, .2], [.32, 3.2], [.12, 3.4], [.12, 4.0], [0, 4.2], [0, 10.3], [.22, 10.5], [.3, 10.9], [.05, 11.1], [.05, 11.7], [.7, 12.5], [.7, 14.15], [.62, 14.2], [.16, 14.2], [.16, 13.0]];

export function walls(q) { // q：四分之一圈
  const g = new Geo(), A0 = -PI + q * PI / 2, A1 = A0 + PI / 2, R = rng(40 + q);
  // 需要断开的位置
  const cuts = [[0, 21 / 197], ...GATES.map(x => [x.a, (x.w * .5 + 1.4) / 190])].map(c => [c[0] - c[1], c[0] + c[1]]);
  const segs = []; let a = A0; for (const c of cuts.sort((x, y) => x[0] - y[0])) { if (c[1] <= A0 || c[0] >= A1) continue; if (c[0] > a) segs.push([a, c[0]]); a = Math.max(a, c[1]); } if (a < A1) segs.push([a, A1]);
  for (const [s0, s1] of segs) {
    g.mat(L.MASONRY, 1.02, .34); g.uo = 0; sweep(g, WALLP.slice(0, 7), wallPath(s0, s1, 0, 0), { smoothPath: true, caps: false, uv0: -s1 * 190 }); g.mat(L.STONE, .98, .34); sweep(g, WALLP.slice(6), wallPath(s0, s1, 0, 0), { smoothPath: true, uv0: -s1 * 190 });
    g.mat(L.PAVING, .98, .25); sweep(g, [[.16, 13], [-IN + .3, 13]], wallPath(s0, s1, 0, 0), { smoothPath: true, uv0: -s1 * 190 }); g.mat(L.MASONRY, 1.02, .3); sweep(g, [[-IN + .3, 13], [-IN + .3, 13.85], [-IN + .24, 13.9], [-IN - .06, 13.9], [-IN - .06, 12.7], [-IN, 12.5], [-IN, 3.5]], wallPath(s0, s1, 0, 0), { smoothPath: true, uv0: -s1 * 190 });
    // 雉堞、托臂、扶壁
    const L0 = (s1 - s0) * 193, nm = Math.max(1, Math.round(L0 / 2.55)); for (let i = 0; i < nm; i++) { const t = lerp(s0, s1, (i + .5) / nm); atWall(g, t, () => { g.put('merlon', 0, 14.15, .42); }); }
    g.det(() => { const nc = Math.round(L0 / 1.28); g.mat(L.STONE, .97, .3); for (let i = 0; i < nc; i++) atWall(g, lerp(s0, s1, (i + .5) / nc), () => { g.quad([-.2, 11.15, .05], [.2, 11.15, .05], [.2, 12.45, .66], [-.2, 12.45, .66]); g.box(-.2, 12.1, 0, .2, 12.5, .66, 3); g.tri([.2, 11.15, .05], [.2, 12.45, .05], [.2, 12.45, .66]); g.tri([-.2, 11.15, .05], [-.2, 12.45, .05], [-.2, 12.45, .66]); }); });
    const nb = Math.max(1, Math.round(L0 / 10.5)); for (let i = 0; i < nb; i++) { const t = lerp(s0, s1, (i + .5) / nb); if (TOWERS.some(b => Math.abs(angDiff(t, b)) < .05) || FALLS.some(f => Math.abs(angDiff(t, f.a)) < .045) || PLAT.some(p => Math.abs(angDiff(t, p.a)) < .06)) continue; atWall(g, t, () => { g.mat(L.MASONRY, 1, .36); g.box(-1.05, -1.4, -.1, 1.05, 7.4, 1.9, 43); g.quad([-1.05, 7.4, 1.9], [1.05, 7.4, 1.9], [1.05, 9.9, 0], [-1.05, 9.9, 0]); for (const s of [-1, 1]) g.tri([s * 1.05, 7.4, 1.9], [s * 1.05, 7.4, 0], [s * 1.05, 9.9, 0]); g.mat(L.STONE, .98, .3); g.box(-1.2, -1.4, 0, 1.2, .9, 2.15, 47); g.box(-1.15, 7.2, 0, 1.15, 7.5, 2.02); }); }
    g.det(() => { const ns = Math.round(L0 / 10.5); g.mat(L.IRON, .22); for (let i = 0; i < ns; i++) atWall(g, lerp(s0, s1, (i + 1) / (ns + 1)), () => { g.box(-.11, 5.6, 0, .11, 7.4, .03, 32); g.box(-.34, 6.4, 0, .34, 6.6, .03, 32); }); });
  }
  for (const t of TOWERS) if (t >= A0 && t < A1) atWall(g, t, () => roundTower(g, 6.7, 19.6, R), -2.6);
  for (const G of GATES) if (G.a >= A0 && G.a < A1) atWall(g, G.a, () => sideGate(g, G.w), 0);
  for (const p of PLAT) if (p.a >= A0 && p.a < A1) atWall(g, p.a, () => viewDeck(g, p.r));
  for (const f of FALLS) if (f.a >= A0 && f.a < A1) atWall(g, f.a, () => outlet(g, f.w, f.y));
  // 登城石阶（内侧，沿墙上行）与一条马道
  for (const [t, dir, ramp] of [[14.5 * DEG, 1, 0], [-15 * DEG, -1, 0], [66 * DEG, 1, 0], [103 * DEG, 1, 1], [-84 * DEG, -1, 0], [-122 * DEG, 1, 0], [172 * DEG, 1, 0]]) if (t >= A0 && t < A1) atWall(g, t, () => {
    const y0 = Y.outer, rise = 13 - y0, len_ = ramp ? 34 : 13; g.mat(L.MASONRY, 1, .25); g.with(chain(T(-dir * len_ / 2, y0, -IN - .02), S(dir, 1, 1)), () => {
      if (ramp) { g.mat(L.COBBLE, 1.05, .1); g.quad([0, 0, 0], [0, 0, -2.8], [len_, rise, -2.8], [len_, rise, 0]); g.mat(L.MASONRY, 1, .25); g.tri([0, -.5, -2.8], [len_, -.5, -2.8], [len_, rise, -2.8]); parapet(g, [[0, 0, -2.75], [len_, rise, -2.75]], { h: .9, w: .3 }); }
      else { const n = 41; g.mat(L.STONE, .95, .25); for (let i = 0; i < n; i++) g.box(len_ * i / n, -.6, -1.9, len_ * (i + 1) / n, rise * (i + 1) / n, 0, 57); parapet(g, [[.3, .3, -1.85], [len_, rise + .05, -1.85]], { h: .85, w: .24 }); }
      g.mat(L.PAVING, 1, .15); g.box(len_, rise - .3, -3, len_ + 3, rise, 0); parapet(g, [[len_, rise, -2.9], [len_ + 3, rise, -2.9]], { h: .9, w: .26 }); g.mat(L.MASONRY, 1, .25); g.box(len_ + .4, -.5, -2.8, len_ + 2.6, rise - .3, 0);
    }); });
  return { ...g.finish('walls' + q), frame: 'city' };
}
/** 圆塔：台基收分、窗洞、托臂挑檐、雉堞、铜绿圆锥顶 */
function roundTower(g, r, h, R) {
  g.mat(L.MASONRY, 1.03, .32); lathe(g, [[r + 1.3, -2.4], [r + 1.1, .4], [r + .1, 3.6], [r, 4.2], [r, h - 2.6]], 40); g.mat(L.STONE, 1, .28); for (const y of [4.2, 11.4, h - 3]) lathe(g, [[r, y - .2], [r + .26, y], [r + .26, y + .35], [r, y + .55]], 40); lathe(g, [[r, h - 2.6], [r + .95, h - 1.0], [r + .95, h + .9], [r + .55, h + .95], [r + .55, h - .3], [0, h - .3]], 40);
  g.det(() => { g.mat(L.STONE, .97, .3); for (let i = 0; i < 28; i++) { const a = TAU * i / 28; g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.quad([-.2, h - 2.7, 0], [.2, h - 2.7, 0], [.2, h - 1.05, .92], [-.2, h - 1.05, .92]); g.tri([.2, h - 2.7, 0], [.2, h - 1.05, 0], [.2, h - 1.05, .92]); g.tri([-.2, h - 2.7, 0], [-.2, h - 1.05, 0], [-.2, h - 1.05, .92]); }); } });
  for (let i = 0; i < 16; i++) { const a = TAU * i / 16; g.put('merlon', Math.sin(a) * (r + .75), h + .9, Math.cos(a) * (r + .75), a, [.98, .9, .9]); }
  for (let i = 0; i < 8; i++) for (const [y, k] of [[7, 0], [13, .5]]) { const a = TAU * (i + k) / 8; g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.mat(L.IRON, .22); polyV(g, openLine(.5, y, y + 1.4, 'round', 1, 6), .04); g.mat(L.STONE, 1, .2); ribbon(g, openLine(.5, y, y + 1.4, 'round', 1, 8), [[0, 0], [0, .1], [.2, .1], [.22, 0]]); }); }
  // 塔顶小亭与圆锥顶
  g.mat(L.ASHLAR, 1, .2); lathe(g, [[r - 1.2, h - .3], [r - 1.2, h + 3.6]], 32); for (let i = 0; i < 8; i++) { const a = TAU * i / 8; g.at(Math.sin(a) * (r - 1.2), 0, Math.cos(a) * (r - 1.2), a, () => { g.mat(L.GLASS, .8); polyV(g, openLine(.9, h + .7, h + 2.1, 'round', 1, 8), .04); g.mat(L.STONE, 1, .15); ribbon(g, openLine(.9, h + .7, h + 2.1, 'round', 1, 8), [[0, 0], [0, .12], [.16, .14], [.2, 0]]); }); }
  coneRoof(g, r - .9, 11.5, h + 3.6, 32, { over: 1.15, flare: .13, finial: 1.15 }); g.mat(L.IRON, .9); rod(g, [0, h + 17, 0], [0, h + 21.5, 0], .07, 5); g.data.flags = g.data.flags || []; const w = g.world(0, h + 20.9, 0); g.data.flags.push([...w, 3.4, 1.5, R.i(0, 3)]);
}
/** 侧门：桥头小门楼 */
function sideGate(g, w) {
  const hw = w / 2 + 2.6, h = 17, d = 7, y0 = Y.outer + .4; g.with(T(0, 0, 1.2), () => {
    for (const z of [0, -d]) g.at(0, 0, z, z ? PI : 0, () => { g.mat(L.MASONRY, 1.03, .28); panel(g, -hw, hw, -1.2, h, [{ x: 0, w: w - 1.2, y0, ys: y0 + 4.2, type: 'pointed', k: .8, n: 16 }], { reveal: d / 2 }); g.mat(L.STONE, 1.02, .2); archivolt(g, 0, y0, y0 + 4.2, w - 1.2, 'pointed', .8, [[0, 0], [0, .22], [.25, .38], [.6, .38], [.75, .16], [.75, 0]]); arcade(g, -hw + .8, hw - .8, h - 3.6, 2.8, 7, { z: .02, d: .35, r: .1, type: 'round' }); });
    g.mat(L.MASONRY, 1.03, .28); g.box(-hw, -1.2, -d, -hw, h, 0, 1); g.box(hw, -1.2, -d, hw, h, 0, 2); g.mat(L.PAVING, 1, .15); g.q(-w / 2, y0 + .01, 0, w / 2, y0 + .01, 0, w / 2, y0 + .01, -d, -w / 2, y0 + .01, -d); g.mat(L.STONE, 1, .2); sweep(g, PROF.cornice(1.0), rectPath(-hw, -d, hw, 0, h - .3), { closed: true }); g.mat(L.PAVING, 1); g.q(-hw, h + .3, 0, hw, h + .3, 0, hw, h + .3, -d, -hw, h + .3, -d);
    for (const s of [-1, 1]) { g.at(s * hw, 0, -d / 2 + .2, 0, () => { g.mat(L.MASONRY, 1.03, .3); lathe(g, [[3.0, -2], [2.7, 1], [2.3, 3], [2.3, 19]], 24); g.mat(L.STONE, 1, .2); lathe(g, [[2.3, 18.2], [2.9, 19.2], [2.9, 20.2], [2.2, 20.3]], 24); coneRoof(g, 2.4, 7, 20.2, 24, { over: .7, finial: .9 }); for (let i = 0; i < 5; i++) { const a = s * (.3 + i * .55); g.at(Math.sin(a) * 2.3, 0, Math.cos(a) * 2.3, a, () => { g.mat(L.IRON, .22); g.box(-.12, 9 + (i % 2) * 4, 0, .12, 10.4 + (i % 2) * 4, .03, 32); }); } }); }
    for (let i = 0; i < 4; i++) g.put('merlon', lerp(-hw + 1.6, hw - 1.6, i / 3), h + .6, .1, 0, .95); g.data.banners = g.data.banners || []; for (const s of [-1, 1]) g.data.banners.push([...g.world(s * (w / 2 + 1.2), h - 4.4, .5), g.world(0, 0, 1)[0] - g.world(0, 0, 0)[0], g.world(0, 0, 1)[2] - g.world(0, 0, 0)[2], 1.5, 5.2, 1]);
  });
}
/** 出水口：墙脚的拱洞与石唇 */
function outlet(g, w, y) {
  g.mat(L.STONE, .98, .5); g.at(0, 0, .06, 0, () => { const P0 = openLine(w, y - 2.4, y + .6, 'round', 1, 16); g.mat(L.IRON, .16); polyV(g, P0, .34); g.mat(L.STONE, .96, .5); ribbon(g, openLine(w, y - 2.4, y + .6, 'round', 1, 20), [[0, .2], [0, 1.3], [.3, 1.55], [1.1, 1.55], [1.4, 1.1], [1.4, .1]]); g.box(-w / 2 - 1.4, y - 3.4, .1, w / 2 + 1.4, y - 2.2, 3.2, 47); for (const s of [-1, 1]) { g.box(s * (w / 2 + .5) - .55, y - 2.2, .1, s * (w / 2 + .5) + .55, y - .6, 3.2, 47); g.box(s * (w / 2 + .1) - .5, y - 6, .1, s * (w / 2 + .1) + .5, y - 3.4, 2.2, 47); } g.mat(L.STONE, .9, .5); voussoirs(g, 0, y + .6, w + .1, 'round', 1, 1.15, 1.3, 1.72, 15, { key: true }); });
}
/** 悬挑圆形观景平台：石托架层层出挑，栏杆、长椅与灯 */
function viewDeck(g, r) {
  const y = Y.outer, cz = r * .62; g.at(0, 0, cz, 0, () => {
    g.mat(L.PAVING, 1.04, .15); disc(g, 0, r, y + .02, 40); for (let k = 0; k < 2; k++) { g.mat(k ? L.MARBLE : L.PAVING, k ? [.8, .72, .6] : [.8, .74, .66]); disc(g, r * (.42 + k * .34), r * (.5 + k * .34), y + .03 + k * .005, 40); } g.mat(L.STONE, 1, .3); lathe(g, [[r * .30, y - 7.4], [r * .36, y - 7], [r * .36, y - 5.6], [r * .58, y - 4.6], [r * .58, y - 3.4], [r * .8, y - 2.4], [r * .8, y - 1.5], [r + .1, y - .7], [r + .3, y - .55], [r + .3, y - .1], [r + .1, y]], 48);
    for (let i = 0; i < 9; i++) { const a = -PI / 2 + PI * i / 8; g.at(0, 0, 0, a, () => { g.mat(L.STONE, .98, .3); slabV2(g, [[r * .3, y - 7.2], [r * .95, y - .8], [r * .3, y - .8]], .32); }); }
    balustrade(g, circPath(r - .25, y, 30, -PI * .72, PI * .72), { post: 2.6 }); for (const a of [-1.05, 0, 1.05]) g.put('bench', Math.sin(a) * (r - 1.35), y + .03, Math.cos(a) * (r - 1.35), a); g.put('lampS', 0, y + .03, 0); for (const a of [-2.0, 2.0]) g.put('urn', Math.sin(a) * (r - .9), y + .03, Math.cos(a) * (r - .9));
  });
  g.mat(L.STONE, 1, .2); g.at(0, 0, .1, 0, () => { g.mat(L.IRON, .2); polyV(g, openLine(2.2, y, y + 2.2, 'pointed', .9, 10), .1); ribbon(g.mat(L.STONE, 1, .2), openLine(2.2, y, y + 2.2, 'pointed', .9, 12), [[0, 0], [0, .3], [.2, .45], [.5, .45], [.65, .1]]); });
}
/** 竖直三角托板：局部 z 为外向 */
function slabV2(g, zy, w) { const a = zy.map(p => [-w / 2, p[1], p[0]]), b = zy.map(p => [w / 2, p[1], p[0]]); g.tri(...a); g.tri(...b); for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; g.quad(a[i], a[j], b[j], b[i]); } }

/** 主城门：双塔夹门、深拱门洞、门楣浮雕、吊闸、城外石阶与平台 */
export function mainGate() {
  const g = new Geo(), z = Rw(0), yi = Y.outer + .6, y0 = 3.6, hw = 9.4, zf = 4.2, zb = -9.6, H = 24;
  g.at(0, 0, z, 0, () => {
    const w = 7.6, ys = yi + 5.4, k = .82; // 门洞内台阶由 yi 降到 y0
    for (const [zz, ry, f] of [[zf, 0, 1], [zb, PI, 0]]) g.at(0, 0, zz, ry, () => { g.mat(L.MASONRY, 1.05, .22); panel(g, -hw, hw, f ? -1.5 : 3, H, [{ x: 0, w: w + 2.4, y0: f ? y0 : yi, ys, type: 'pointed', k, n: 20, reveal: 1.4 }], { reveal: 1.4 });
      const n = 3; let pw = w + 2.4, pz = 0; for (let i = 0; i < n; i++) { const W = lerp(w + 2.4, w, (i + 1) / n), Z = -1.4 * (i + 1) / n * .98, A = openLine(pw, f ? y0 : yi, ys, 'pointed', k, 18), B = openLine(W, f ? y0 : yi, ys, 'pointed', k, 18); g.mat(L.STONE, i % 2 ? .96 : 1.03, .1); for (let j = 0; j < A.length - 1; j++) { g.q(A[j][0], A[j][1], pz, A[j + 1][0], A[j + 1][1], pz, A[j + 1][0], A[j + 1][1], Z, A[j][0], A[j][1], Z); g.q(A[j][0], A[j][1], Z, A[j + 1][0], A[j + 1][1], Z, B[j + 1][0], B[j + 1][1], Z, B[j][0], B[j][1], Z); } ribbon(g, arc('pointed', W + .25, 18, k).map(p => [p[0], p[1] + ys]), [[-.12, Z], [0, Z + .16], [.12, Z]]); for (const s of [-1, 1]) column(g, s * (W / 2 + .2), f ? y0 : yi, Z + .18, ys - (f ? y0 : yi), .17, { seg: 8 }); pw = W; pz = Z; }
      g.mat(L.STONE, 1.02, .15); archivolt(g, 0, y0, ys, w + 2.4, 'pointed', k, [[0, -.1], [0, .3], [.3, .5], [.8, .5], [1.0, .2], [1.0, 0]], { jambs: false, n: 24 });
      if (f) relief(g, ys + archRise('pointed', w + 2.4, k) + 1.5, 15.2, 3.6); });
    // 门洞内壁与踏步
    const A = openLine(w, y0, ys, 'pointed', k, 20); g.mat(L.ASHLAR, .96, .15); for (let j = 0; j < A.length - 1; j++) { const a = A[j], b = A[j + 1]; for (let q = 0; q < 4; q++) { const z0 = lerp(zf - 1.4, zb + 1.4, q / 4), z1 = lerp(zf - 1.4, zb + 1.4, (q + 1) / 4); g.q(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z1); } }
    g.mat(L.STONE, .98, .12); for (const zz of [2.0, -1.6, -5.2]) ribbon(g, openLine(w, y0, ys, 'pointed', k, 18), [[-.45, zz - .5], [-.45, zz + .5], [0, zz + .5]]);
    const ns = 18; g.at(0, y0, zf - 3.4, 0, () => stairs(g, w + .1, ns, (yi - y0) / ns, .34, { side: false })); g.mat(L.PAVING, 1.02, .1); g.q(-w / 2 - 1.2, y0, zf + 3.8, w / 2 + 1.2, y0, zf + 3.8, w / 2 + 1.2, y0, zf - 3.4, -w / 2 - 1.2, y0, zf - 3.4); g.q(-w / 2 - 1.2, yi, zf - 3.4 - ns * .34, w / 2 + 1.2, yi, zf - 3.4 - ns * .34, w / 2 + 1.2, yi, zb - 1, -w / 2 - 1.2, yi, zb - 1);
    // 半升的吊闸与推开的门扇
    g.mat(L.IRON, 1, .1); for (let i = 0; i < 11; i++) { const x = lerp(-w / 2 + .2, w / 2 - .2, i / 10), top = ys + Math.max(.2, archRise('pointed', w, k) * (1 - Math.abs(x) / (w / 2)) * 1.02); g.box(x - .07, ys + .4 - .0, zf - 2.0, x + .07, Math.max(ys + .5, top), zf - 1.86); g.tri([x - .1, ys + .4, zf - 1.93], [x + .1, ys + .4, zf - 1.93], [x, ys - .25, zf - 1.93]); } for (const y of [ys + .8, ys + 2.1]) g.box(-w / 2 + .3, y, zf - 2.0, w / 2 - .3, y + .13, zf - 1.86);
    for (const s of [-1, 1]) g.with(chain(T(s * (w / 2 - .12), y0, zf - 3.0), RY(s * -1.42)), () => { const a = s > 0 ? -3.7 : 0, b = a + 3.7; g.mat(L.PLANK, [.8, .62, .48]); g.box(a, 0, -.12, b, 7.2, .12); g.mat(L.IRON, 1.1); for (let i = 0; i < 5; i++) g.box(a, .6 + i * 1.45, -.17, b, .8 + i * 1.45, .17); });
    // 墙身：侧面、线脚、窗、盲拱、雉堞
    g.mat(L.MASONRY, 1.05, .22); g.box(-hw, -1.5, zb, -hw, H, zf, 1); g.box(hw, -1.5, zb, hw, H, zf, 2); g.mat(L.PAVING, 1, .2); g.q(-hw, H, zf, hw, H, zf, hw, H, zb, -hw, H, zb); g.mat(L.STONE, 1, .2); sweep(g, PROF.cornice(1.3), rectPath(-hw, zb, hw, zf, H - 1.1), { closed: true }); g.at(0, 0, zf, 0, () => { arcade(g, -hw + .6, hw - .6, H - 4.4, 3.0, 11, { z: .03, d: .4, r: .11, type: 'pointed', k: .9 }); });
    for (let i = 0; i < 7; i++) for (const zz of [zf + .5, zb - .5]) g.put('merlon', lerp(-hw + 1.2, hw - 1.2, i / 6), H + .2, zz, 0, 1.05);
    for (const s of [-1, 1]) for (const zz of [zf - 2.4]) g.at(s * 14.2, 0, zz, 0, () => gateTower(g, s));
    // 城外：石阶、平台、栏杆、灯柱
    const px = 6.2, py = 1.0, n2 = 15; g.mat(L.STONE, 1.02, .2); g.at(0, py, zf + 3.8 + n2 * .34, 0, () => stairs(g, 10, n2, (y0 - py) / n2, .34, { side: true, base: -2 })); g.mat(L.MASONRY, 1, .3); g.box(-w / 2 - 1.6, -2, zf - 1, w / 2 + 1.6, y0 - .02, zf + 3.8, 39);
    for (const s of [-1, 1]) { g.mat(L.STONE, 1.02, .2); g.box(s * 5.6 - .6, -2, zf + .2, s * 5.6 + .6, y0 + .25, zf + 3.8); const zz = zf + 3.8, len_ = n2 * .34; g.quad([s * 5.0, y0 + .25, zz], [s * 6.2, y0 + .25, zz], [s * 6.2, py + .35, zz + len_], [s * 5.0, py + .35, zz + len_]); for (const e of [5.0, 6.2]) g.quad([s * e, -2, zz], [s * e, -2, zz + len_], [s * e, py + .35, zz + len_], [s * e, y0 + .25, zz]); balustrade(g, [[s * 5.6, y0 + .25, zf + .6], [s * 5.6, y0 + .25, zz], [s * 5.6, py + .35, zz + len_]], { post: 2.6 }); g.put('lampS', s * 5.6, py, zz + len_ + 1.0); }
    platform(g, 11.4, py, zf + 1.6);
  });
  return { ...g.finish('mainGate'), frame: 'city' };
}
function platform(g, r, y, cz) { // 城外半圆平台，下部托座没入岩体
  g.at(0, 0, cz, 0, () => { const a = PI * .5; g.mat(L.PAVING, 1.03, .18); disc(g, 0, r, y, 48, 0, 0, -a, a); g.mat(L.MARBLE, [.86, .74, .6], .1); disc(g, r * .52, r * .58, y + .015, 48, 0, 0, -a, a); disc(g, r * .86, r * .9, y + .015, 48, 0, 0, -a, a); g.mat(L.MASONRY, 1, .4); lathe(g, [[r * .34, y - 17], [r * .5, y - 14.5], [r * .5, y - 12.4], [r * .74, y - 8.4], [r * .74, y - 6.6], [r - .4, y - 2.4], [r - .4, y - .9]], 48, { a0: -a, a1: a }); g.mat(L.STONE, 1, .3); lathe(g, [[r - .4, y - 1.2], [r + .35, y - .5], [r + .35, y - .05], [r, y]], 48, { a0: -a, a1: a });
    for (let i = 0; i <= 10; i++) { const t = -a + PI * i / 10; g.at(0, 0, 0, t, () => { g.mat(L.STONE, .98, .35); g.quad([-.45, y - 9, r * .72], [.45, y - 9, r * .72], [.45, y - 1.2, r + .1], [-.45, y - 1.2, r + .1]); for (const s of [-1, 1]) g.tri([s * .45, y - 9, r * .72], [s * .45, y - 1.2, r * .72], [s * .45, y - 1.2, r + .1]); }); }
    balustrade(g, circPath(r - .3, y, 36, -a, a), { post: 3.0 }); for (const t of [-1.1, -.42, .42, 1.1]) g.put('bench', Math.sin(t) * (r - 1.5), y, Math.cos(t) * (r - 1.5), t); for (const t of [-1.42, -.76, .76, 1.42]) g.put('urn', Math.sin(t) * (r - 1.2), y, Math.cos(t) * (r - 1.2), t); });
}
function gateTower(g, s) {
  const r = 7.4, h = 29; g.mat(L.MASONRY, 1.05, .28); lathe(g, [[r + 1.2, -4], [r + 1, 0], [r + .1, 3.8], [r, 4.4], [r, h - 3]], 48); g.mat(L.STONE, 1.02, .22); for (const y of [4.4, 12, 19.5]) lathe(g, [[r, y - .25], [r + .32, y], [r + .32, y + .45], [r, y + .7]], 48); lathe(g, [[r, h - 3], [r + 1.1, h - 1.2], [r + 1.1, h + .9], [r + .7, h + .95], [r + .7, h - .2], [0, h - .2]], 48);
  g.det(() => { for (let i = 0; i < 32; i++) { const a = TAU * i / 32; g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.mat(L.STONE, .98, .25); g.quad([-.22, h - 3.1, 0], [.22, h - 3.1, 0], [.22, h - 1.25, 1.06], [-.22, h - 1.25, 1.06]); for (const e of [-1, 1]) g.tri([e * .22, h - 3.1, 0], [e * .22, h - 1.25, 0], [e * .22, h - 1.25, 1.06]); }); } });
  for (let i = 0; i < 18; i++) { const a = TAU * i / 18; g.put('merlon', Math.sin(a) * (r + .9), h + .9, Math.cos(a) * (r + .9), a, 1); }
  for (let i = 0; i < 10; i++) for (const [y, hh] of [[14, 3], [21.4, 2.6]]) { const a = TAU * i / 10; g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.mat(L.GLASS, .8); polyV(g, openLine(1.0, y, y + hh - .7, 'pointed', 1, 8), .05); g.mat(L.STONE, 1.02, .15); ribbon(g, openLine(1.0, y, y + hh - .7, 'pointed', 1, 10), [[0, 0], [0, .16], [.2, .2], [.32, 0]]); g.box(-.75, y - .25, 0, .75, y, .28); }); }
  g.mat(L.ASHLAR, 1, .2); lathe(g, [[r - 1.2, h - .2], [r - 1.2, h + 4.4]], 40); for (let i = 0; i < 10; i++) { const a = TAU * i / 10; g.at(Math.sin(a) * (r - 1.2), 0, Math.cos(a) * (r - 1.2), a, () => { g.mat(L.GLASS, .8); polyV(g, openLine(1.1, h + .8, h + 2.6, 'round', 1, 8), .04); g.mat(L.STONE, 1, .15); ribbon(g, openLine(1.1, h + .8, h + 2.6, 'round', 1, 8), [[0, 0], [0, .14], [.18, .16], [.24, 0]]); }); }
  coneRoof(g, r - .9, 16, h + 4.4, 40, { over: 1.3, flare: .13, finial: 1.6 }); g.mat(L.IRON, .9); rod(g, [0, h + 23, 0], [0, h + 29.5, 0], .09, 5); g.data.flags = g.data.flags || []; g.data.flags.push([...g.world(0, h + 28.7, 0), 5, 2.1, 0]);
  g.data.banners = g.data.banners || []; for (const a of [-.42, .42]) { const p = g.world(Math.sin(a) * (r + .35), 19.2, Math.cos(a) * (r + .35)); g.data.banners.push([...p, Math.sin(a), Math.cos(a), 1.9, 9, s > 0 ? 0 : 0]); }
}
/** 门楣浮雕：日轮、双翼人像与花饰带 */
function relief(g, y, w, h) {
  g.mat(L.STONE, 1.03, .08); g.box(-w / 2, y, 0, w / 2, y + h, .14, 60); for (const [a, b] of [[y, y + .3], [y + h - .3, y + h]]) g.box(-w / 2 - .15, a, 0, w / 2 + .15, b, .42); for (const s of [-1, 1]) g.box(s * (w / 2) - .2, y, 0, s * (w / 2) + .2, y + h, .42);
  const c = y + h / 2; g.mat(L.GOLD, 1); bar(g, circle2(.95, 28, 0, c), .16, .1, .36, { closed: true }); for (let i = 0; i < 16; i++) { const a = TAU * i / 16, r = i % 2 ? 1.3 : 1.6; g.tri([Math.sin(a - .1) * 1.0, c + Math.cos(a - .1) * 1.0, .2], [Math.sin(a + .1) * 1.0, c + Math.cos(a + .1) * 1.0, .2], [Math.sin(a) * r, c + Math.cos(a) * r, .26]); } g.mat(L.STONE, 1.05, .05); g.with(chain(T(0, c, .16), RX(PI / 2)), () => lathe(g, [[.62, 0], [.55, .16], [.3, .28], [0, .32]], 20));
  for (const s of [-1, 1]) { g.add('statue3', chain(T(s * 2.9, y + .32, .24), RY(-s * .25), S(1.5, 1.5, .9)), 1.03); g.add(s > 0 ? 'statue8' : 'statue1', chain(T(s * 4.8, y + .32, .24), S(1.42, 1.42, .8)), 1.03); g.add(s > 0 ? 'statue6' : 'statue10', chain(T(s * 6.5, y + .32, .24), S(1.34, 1.34, .8)), 1.03); }
}
