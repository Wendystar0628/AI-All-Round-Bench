// 岩体上的景物：晶簇、巨链与树根、守护神龛、远古拱门、之字形石阶与木栈道、藤蔓、悬瀑、漂浮碎石
import { Geo, L, T, S, RX, RY, RZ, chain, alignY, xf } from '../builder.js';
import { PI, TAU, DEG, lerp, clamp, sat, smooth, rng, norm, sub, add, mul, cross, mad, noise3, catmull, angDiff } from '../util.js';
import { lathe, disc, sweep, circPath, tube, beam, rod, ribbon, panel, openLine, voussoirs, archivolt, polyV, parapet, PROF, rectMold, sag, balustrade, slabV, stairs } from '../kit.js';
import { Rw, FALLS, LINKS, RIM_Y } from '../layout.js';
import { mainR, NICHE, OLDGATE, root, boulder } from '../rock.js';
import { figure, GUARDIAN, emitSDF, FBOX } from '../statue.js';
import { fall } from '../water.js';

const pol = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
const onRock = (a, y, k = 0) => pol(a, mainR(a, y) + k, y);
const rockN = (a, y) => { const q = sub(onRock(a + .02, y), onRock(a - .02, y)), s = sub(onRock(a, y + 2.5), onRock(a, y - 2.5)), n = norm(cross(s, q)); return n[0] * Math.sin(a) + n[2] * Math.cos(a) < 0 ? mul(n, -1) : n; };
const old = (g, k = 1, w = .5) => g.mat(L.OLDSTONE, [k * 1.02, k, k * .95], w);

// ------------------------------------------------------------ 晶簇
/** 以 p 为根、n 为主轴的一丛六棱晶体 */
export function cluster(g, p, n, count, len, seed, o = {}) {
  const R = rng(seed), { spread = 1, w = 1, off = .2, hue = .45 } = o, m = alignY(n, p), dir = d => [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
  for (let i = 0; i < count; i++) {
    const t = i ? Math.sqrt(i / count) : 0, a = i * 2.39996 + R.r(-.35, .35), tilt = t * spread * R.r(.75, 1.12), l = len * (1 - .6 * t) * R.r(.75, 1.15), q = xf(m, [Math.sin(a) * t * len * off, -l * .08, Math.cos(a) * t * len * off]), k = w * R.r(.85, 1.3) * (1 + .5 * t), h = clamp(hue + R.r(-.45, .45), 0, 1);
    g.add('cry' + (i % 3), chain(alignY(dir([Math.sin(tilt) * Math.sin(a), Math.cos(tilt), Math.sin(tilt) * Math.cos(a)]), q, R() * 6), S(l * k, l, l * k)), [lerp(.72, 1.22, h), lerp(.98, .74, h), lerp(1.32, 1.28, h)], R());
  }
}
/** 岩面上的小晶簇位置 [角度, y, 主晶长, 数量] */
export const CRYS = [[-24, -128, 9, 9], [13, -152, 10, 10], [44, -136, 8, 8], [66, -88, 7, 8], [-58, -112, 9, 9], [-84, -70, 7, 7], [118, -96, 8, 8], [168, -120, 9, 9], [-140, -98, 8, 8], [-8, -176, 9, 8]];
export function crystals() {
  const g = new Geo(); const tip = [0, -210, 0];
  cluster(g, tip, [.05, -1, .04], 9, 47, 5, { spread: .34, off: .13, w: .92, hue: .5 });
  for (const [y, n, l, tilt, s] of [[-203, 11, 23, .95, 71], [-193, 13, 14, 1.25, 72], [-181, 10, 9, 1.4, 73]]) { const R = rng(s); for (let i = 0; i < n; i++) { const a = TAU * (i + R.r(.15, .85)) / n, p = onRock(a, y + R.r(-3, 3), -1), d = [Math.sin(a) * Math.sin(tilt), -Math.cos(tilt), Math.cos(a) * Math.sin(tilt)]; cluster(g, p, norm(add(d, [R.r(-.2, .2), 0, R.r(-.2, .2)])), 4, l * R.r(.8, 1.2), s * 10 + i, { spread: .7, off: .16, w: .95, hue: R() }); } }
  for (const [a, y, l, n] of CRYS) { const t = a * DEG; cluster(g, onRock(t, y, -.8), norm(add(rockN(t, y), [0, -.25, 0])), n, l, 300 + y, { spread: 1.05, off: .24, hue: rng(-y)() }); }
  return { ...g.finish('crystals'), frame: 'city' };
}

// ------------------------------------------------------------ 巨链与树根
export function chains() {
  const g = new Geo(), LK = 9.4, PITCH = LK * .824;
  for (const [deg, y0, lean, seed] of [[-57, -84, 9, 1], [71, -80, -11, 2]]) {
    const a = deg * DEG, r = mainR(a, y0), side = [Math.cos(a), 0, -Math.sin(a)], out = [Math.sin(a), 0, Math.cos(a)], o = pol(a, r + 3.4, y0), n = 31, P = s => { const t = s / (n * PITCH); return add(o, add(mul(side, lean * (t * t * .7 + t * .3)), add(mul(out, 5 * t), [0, -s, 0]))); };
    // 锚座：嵌入岩壁的石墩与铁环
    g.at(...pol(a, r, y0), a, () => { old(g, 1.02, .6); g.bbox(-6, 1.2, -9, 6, 9.6, 3.2, .5); g.bbox(-7, 9.4, -9, 7, 11.4, 4.2, .4); old(g, .95, .6); for (const s of [-1, 1]) g.box(s * 4.4 - 1, -3, -9, s * 4.4 + 1, 1.4, 2.6); g.mat(L.IRON, .9, .5); g.bbox(-4.4, 2.2, 3, 4.4, 8.4, 4.0, .2); for (const s of [-1, 1]) for (const t of [-1, 1]) lathe(g, [[.62, 0], [.6, .3], [.3, .55], [0, .6]].map(p => [p[0], p[1]]), 8, { cx: s * 3.6, cz: 0 }) || 0; tube(g, Array.from({ length: 13 }, (_, i) => { const t = PI * i / 12; return [Math.cos(t) * 2.4, 5.2 - Math.sin(t) * 4.8, 3.8 + Math.sin(t) * .2]; }), .85, 9); });
    for (let i = 0; i < n; i++) { const s = (i + .5) * PITCH, p = P(s), t = norm(sub(P(s + 1), P(s - 1))); g.add('link', chain(alignY(t, p, (i % 2) * PI / 2 + .12 * Math.sin(i * 1.7 + seed)), S(LK)), .92 + .1 * Math.sin(i * 2.3)); }
    // 缠绕的树根
    const R = rng(40 + seed); g.mat(L.BARK, [1.1, 1.02, .92], .35);
    for (let k = 0; k < 4; k++) { const L0 = [104, 78, 60, 42][k], ph = k * 1.65 + seed, m = 58, pts = []; for (let i = 0; i <= m; i++) { const f = i / m, s = f * L0 - 9 * (1 - sat(f * 6)), p = P(Math.max(-3, s)), w = ph + f * L0 / 6.4 + .5 * noise3(f * 5, k, seed), rr = lerp(4.6, 3.1, sat(f * 3)) + .8 * noise3(f * 7, k * 3, seed); pts.push(add(p, add(mul(side, Math.cos(w) * rr), add(mul(out, Math.sin(w) * rr), [0, s < -3 ? 0 : 0, 0])))); } tube(g, pts, t => lerp(.72, .12, Math.pow(t, .8)) * (1 + .15 * Math.sin(t * 60)), 7); for (let j = 0; j < 7; j++) { const q = pts[R.i(8, m - 6)]; root(g, q, [R.r(-1, 1), -.8, R.r(-1, 1)], R.r(5, 13), R.r(.14, .3), 500 + k * 10 + j + seed * 100, 1); } }
    for (let k = 0; k < 9; k++) g.put('vine', ...add(P(R.r(4, 90)), [R.r(-3, 3), 0, R.r(-3, 3)]), R() * 6, [R.r(2, 4), R.r(5, 12), 2]);
  }
  // 岩缘与岩腹外露的老根
  const clampFn = p => { const a = Math.atan2(p[0], p[2]), r = Math.hypot(p[0], p[2]), q = mainR(a, clamp(p[1], -224, -2)) + .35; return r < q ? [p[0] * q / r, p[1], p[2] * q / r] : p; }, R = rng(9);
  for (let i = 0; i < 26; i++) { const a = R() * TAU, y = -R.r(4, 26), n = rockN(a, y); if (Math.abs(angDiff(a, 0)) < .16 || Math.abs(angDiff(a, 27 * DEG)) < .1) continue; g.mat(L.BARK, [1.08, 1.0, .9], .3); root(g, onRock(a, y, -.6), add(n, [0, -.9, 0]), R.r(16, 44), R.r(.45, 1.15), 700 + i, 2, { gravity: .3, clampFn }); }
  for (let i = 0; i < 12; i++) { const a = R() * TAU, y = -R.r(90, 170); g.mat(L.BARK, [1.02, .95, .86], .2); root(g, onRock(a, y, -.6), [Math.sin(a) * .4, -1, Math.cos(a) * .4], R.r(14, 30), R.r(.3, .7), 800 + i, 2, { gravity: .35, clampFn }); }
  return { ...g.finish('chains'), frame: 'city' };
}

// ------------------------------------------------------------ 守护神龛
export function guardian() {
  const g = new Geo(), N = NICHE, hw = N.w / 2, z = N.r + 1.2, zb = N.r - N.d, R = rng(61), y0 = N.y0, ys = N.ys;
  const P = openLine(N.w, y0, ys, 'round', 1, 26); old(g, .98, .45); polyV(g, openLine(N.w + 1, y0 - 1, ys, 'round', 1, 26), zb); for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; g.quad([...a, z], [...b, z], [...b, zb], [...a, zb]); }
  // 龛顶放射肋与壁面壁柱
  for (let i = 0; i <= 8; i++) { const a = PI * i / 8, x = Math.cos(a) * (hw - .5), y = ys + Math.sin(a) * (hw - .5); old(g, 1.12, .3); g.with(chain(T(0, ys, zb), RZ(a - PI / 2)), () => g.bbox(-.55, 2.8, 0, .55, hw - .4, 1.1, .2)); if (i < 8) for (const f of [.35, .7]) { const zz = lerp(zb, z, f); void zz; } }
  g.with(chain(T(0, ys, zb), RX(PI / 2)), () => { old(g, 1.14, .3); lathe(g, [[3.4, .1], [3.4, 1.4], [2.6, 1.8], [1.9, 1.3], [0, 1.5]], 24); });
  for (const s of [-1, 1]) for (const zz of [zb + 2.2, zb + 8.6]) { old(g, 1.08, .4); g.at(s * hw, 0, zz, s > 0 ? -PI / 2 : PI / 2, () => { g.bbox(-1.1, y0, -.3, 1.1, ys - .4, 1.0, .12); g.bbox(-1.5, y0, -.3, 1.5, y0 + 2.6, 1.5, .15); g.bbox(-1.5, ys - 1.8, -.3, 1.5, ys, 1.5, .15); }); }
  old(g, 1.1, .35); for (const s of [-1, 1]) sweep(g, PROF.cornice(1.5), [[s * hw, ys - .2, zb], [s * hw, ys - .2, z]], { side: s }); 
  // 正面：拱石、长短相间的角石、基座与檐口
  old(g, 1.12, .4); voussoirs(g, 0, ys, N.w, 'round', 1, 3.6, z - 3, z + 1.1, 31, { key: true, gap: .07, rnd: R }); old(g, 1.05, .45); archivolt(g, 0, y0, ys, N.w + 7.2, 'round', 1, [[0, z - 2], [0, z + 1.4], [.9, z + 1.9], [1.5, z + 1.2], [1.7, z - 2]], { jambs: false, n: 30 });
  const nb = 20, bh = (ys - y0) / nb; for (const s of [-1, 1]) for (let i = 0; i < nb; i++) { const w = i % 2 ? 3.3 : 4.6; old(g, R.r(1.0, 1.18), .4); const x0 = s * hw, x1 = s * (hw + w); g.bbox(Math.min(x0, x1), y0 + bh * i + .05, z - 2.5, Math.max(x0, x1), y0 + bh * (i + 1) - .05, z + .7 + R.r(-.12, .2), .16); }
  old(g, 1.1, .35); for (const s of [-1, 1]) { g.bbox(s > 0 ? hw - .3 : -hw - 5.2, ys - .3, z - 2, s > 0 ? hw + 5.2 : -hw + .3, ys + 1.7, z + 2, .2); }
  // 台基、台阶与残损的栏杆
  old(g, .98, .55); g.box(-hw - 6, y0 - 3.4, zb, hw + 6, y0, z + 5.6, 63); for (let i = 0; i < 9; i++) { const x = -18.6 + i * 4.65; old(g, 1.02, .5); g.bbox(x - .9, y0 - 8.6, z - 6, x + .9, y0 - 3.2, z + 2.2, .2); g.quad([x - .9, y0 - 3.3, z + 2.2], [x + .9, y0 - 3.3, z + 2.2], [x + .9, y0 - 3.3, z + 5.2], [x - .9, y0 - 3.3, z + 5.2]); g.quad([x - .9, y0 - 7.4, z + 2.2], [x + .9, y0 - 7.4, z + 2.2], [x + .9, y0 - 3.4, z + 5.2], [x - .9, y0 - 3.4, z + 5.2]); }
  sweep(g, PROF.cornice(1.6), [[hw + 6, y0 - 1.7, z + 5.4], [-hw - 6, y0 - 1.7, z + 5.4]]); balustrade(g, [[-hw - 5.6, y0, z + 5.1], [-4.2, y0, z + 5.1]], { h: 1.35, layer: L.OLDSTONE, weather: .5 }); balustrade(g, [[3.4, y0, z + 5.1], [hw - 1, y0, z + 5.1]], { h: 1.35, layer: L.OLDSTONE, weather: .5 }); for (let i = 0; i < 9; i++) { old(g, 1.05, .6); g.with(chain(T(R.r(-13, 13), y0 + .3, z + R.r(-1, 4)), RY(R() * 6), RZ(R.r(-.3, .3))), () => g.bbox(-R.r(.4, 1), -.35, -.4, R.r(.4, 1), R.r(.1, .5), .4, .08)); }
  // 神像与须弥座
  old(g, 1.05, .45); for (const [w, h, y] of [[10.4, 1.5, 0], [9.4, 1.3, 1.5], [8.6, 2.6, 2.8]]) g.bbox(-w, y0 + y, zb + .6, w, y0 + y + h, zb + 2 + w * 1.32, .14); old(g, 1.12, .3); rectMold(g, -8.6, zb + .6, 8.6, zb + 2 + 8.6 * 1.32, y0 + 4.4, PROF.cornice(1.2)); for (let i = 0; i < 5; i++) { const x = -6.4 + i * 3.2; g.at(x, y0 + 3.0, zb + 2 + 8.6 * 1.32, 0, () => { g.mat(L.IRON, .3); polyV(g, openLine(1.5, 0, .7, 'pointed', 1, 8), .04); ribbon(g.mat(L.OLDSTONE, 1.1, .3), openLine(1.5, 0, .7, 'pointed', 1, 8), [[0, 0], [0, .22], [.25, .22], [.3, 0]]); }); }
  g.with(chain(T(0, y0 + 5.5, zb + 7.4), S(21.6)), () => emitSDF(g, figure(GUARDIAN), FBOX, .0185, { layer: L.OLDSTONE, tint: [1.16, 1.13, 1.06], moss: .1, mossUp: .75 }));
  for (const s of [-1, 1]) { g.put('lampS', s * 11.6, y0, z + 2.6, 0, 1.55); g.put('lampS', s * 18.6, y0, z + 3.6, 0, 1.4); for (let i = 0; i < 4; i++) g.put('vine', s * R.r(hw + .5, hw + 5), R.r(ys - 26, ys + 10), z + 1.2, 0, [R.r(2, 4), R.r(5, 14), 1.6]); } for (let i = 0; i < 15; i++) { const a = PI * (i + .5) / 15, r = hw + R.r(-.2, 4); g.put('vine', Math.cos(a) * r, ys + Math.sin(a) * r, z + R.r(.6, 1.4), 0, [R.r(1.8, 3.4), R.r(3, 9), 1.5]); }
  for (const [x, h] of [[-13.6, 2], [13.4, 1.6], [-16, 1.2]]) g.put('bush', x, y0, z + 3, 0, h);
  return { ...g.finish('guardian'), frame: 'city' };
}

// ------------------------------------------------------------ 远古拱门与门内柱廊残迹
export function oldGate() {
  const g = new Geo(), N = OLDGATE, hw = N.w / 2, y0 = N.y0, ys = N.ys, R = rng(62); g.at(0, 0, 0, N.a, () => {
    const z = N.r + 1.2, zb = N.r - N.d, P = openLine(N.w, y0, ys, 'round', 1, 20); old(g, .8, .4); for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; for (let k = 0; k < 3; k++) { const p = lerp(z, zb, k / 3), q = lerp(z, zb, (k + 1) / 3); g.quad([...a, p], [...b, p], [...b, q], [...a, q]); } } old(g, .45, .2); polyV(g, P, zb);
    // 门内：地面、两列残柱、肋拱
    for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { if (R.chance(.12)) continue; old(g, R.r(.8, 1.1), .5); g.with(chain(T(-hw + 1.7 + j * 3.4, y0 - .1, zb + 2 + i * 3.5), RX(R.r(-.02, .03)), RZ(R.r(-.02, .02))), () => g.bbox(-1.62, -.5, -1.66, 1.62, .08, 1.66, .07)); } old(g, .7, .5); g.box(-hw, y0 - 3, zb, hw, y0 - .3, z + 1);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const zz = zb + 5 + i * 5.6, h = [14, 14, 6.4, 14, 3.2][(i * 3 + (s > 0 ? 2 : 0)) % 5], x = s * 5.5; g.with(T(x, y0, zz), () => { old(g, 1.05, .35); g.cbox(0, 0, 0, 2.7, .5, 2.7); lathe(g, [[1.25, .5], [1.3, .75], [1.12, 1.0], [.95, 1.1], [.9, Math.min(h, 12) * .6], [.84, Math.min(h, 12)]], 16, { flute: a => 1 - .06 * Math.pow(Math.abs(Math.sin(a * 8)), .6) }); if (h > 12) { lathe(g, [[.84, 12], [1.0, 12.2], [1.35, 13.2], [1.4, 13.5]], 14); g.cbox(0, 13.4, 0, 2.9, .6, 2.9); } else g.with(chain(T(0, h, 0), RZ(R.r(-.2, .2)), RX(R.r(-.2, .2))), () => { lathe(g, [[.84, -.3], [.8, .1], [.4, .35], [0, .3]], 12); }); }); if (h < 7) { g.with(chain(T(x + s * -1.6, y0 + .85, zz + R.r(-1, 2)), RY(R.r(-.6, .6)), RZ(PI / 2 + .05)), () => { old(g, 1.02, .5); lathe(g, [[0, -2.4], [.84, -2.4], [.88, 1.9], [0, 2]], 14, { flute: a => 1 - .06 * Math.pow(Math.abs(Math.sin(a * 8)), .6) }); }); } }
    for (let i = 0; i < 5; i++) { if (i === 2) continue; const zz = zb + 5 + i * 5.6; old(g, 1, .35); ribbon(g, openLine(N.w - .2, ys - .6, ys, 'round', 1, 16).slice(1, -1), [[-1.1, zz - .8], [-1.1, zz + .8], [0, zz + .8], [0, zz - .8], [-1.1, zz - .8]]); }
    cluster(g, [2.6, y0, zb + 3], [-.2, 1, .5], 9, 6.5, 88, { hue: .35 }); cluster(g, [-6.2, y0 + 1, zb + 8], [.6, 1, .3], 6, 3.6, 89, { hue: .5 });
    // 门脸：巨大拱石、残破的山花、两侧倚柱
    old(g, 1.1, .45); voussoirs(g, 0, ys, N.w, 'round', 1, 2.8, z - 2.5, z + 1.0, 19, { key: true, gap: .08, rnd: R }); old(g, 1.02, .5); archivolt(g, 0, y0, ys, N.w + 5.6, 'round', 1, [[0, z - 2], [0, z + 1.2], [.7, z + 1.6], [1.2, z + 1.0], [1.3, z - 2]], { jambs: false, n: 24 });
    const nb = 6, bh = (ys - y0) / nb; for (const s of [-1, 1]) for (let i = 0; i < nb; i++) { const w = i % 2 ? 2.5 : 3.4; old(g, R.r(1, 1.16), .45); g.bbox(Math.min(s * hw, s * (hw + w)), y0 + bh * i + .05, z - 2, Math.max(s * hw, s * (hw + w)), y0 + bh * (i + 1) - .05, z + .6 + R.r(-.1, .2), .14); }
    for (const s of [-1, 1]) g.with(T(s * (hw + 5.2), y0, z + .6), () => { const h = s < 0 ? 25 : 17.5; old(g, 1.08, .4); g.bbox(-2.1, 0, -2, 2.1, 2.2, 2.1, .15); lathe(g, [[1.7, 2.2], [1.75, 2.6], [1.5, 3.0], [1.36, 3.3], [1.28, h * .6], [1.16, h]], 20, { flute: a => 1 - .06 * Math.pow(Math.abs(Math.sin(a * 10)), .6) }); if (s < 0) { lathe(g, [[1.16, h], [1.4, h + .3], [1.9, h + 1.9], [1.95, h + 2.3]], 18); g.bbox(-2.2, h + 2.2, -2.2, 2.2, h + 3.2, 2.2, .12); } else lathe(g, [[1.16, h], [1.05, h + .5], [.6, h + .2], [0, h + .7]], 14); });
    old(g, 1.06, .45); slabV(g, [[-hw - 8.4, y0 + 28.4], [hw - 1.5, y0 + 28.4], [hw - 2.6, y0 + 29.6], [hw - 1.9, y0 + 30.6], [-hw - 8.4, y0 + 30.8]], z - 2.6, z + 2.0); for (let i = 0; i < 8; i++) { old(g, 1.1, .4); g.bbox(-hw - 7.6 + i * 2.6, y0 + 27.5, z, -hw - 6.5 + i * 2.6, y0 + 28.5, z + 2.5, .08); } old(g, 1.02, .5); slabV(g, [[-hw - 8.4, y0 + 30.8], [-1.6, y0 + 30.8], [-2.2, y0 + 32.4], [-3.4, y0 + 32.6], [-4.4, y0 + 33.6], [-hw - 8.4, y0 + 31.6]], z - 2, z + 1.4);
    // 门前平台
    old(g, 1.0, .55); g.box(-hw - 8.5, y0 - 3.2, z - 6, hw + 8.5, y0, z + 7.5); old(g, 1.06, .5); sweep(g, PROF.cornice(1.3), [[hw + 8.5, y0 - 1.4, z + 7.3], [-hw - 8.5, y0 - 1.4, z + 7.3]]); for (let i = 0; i < 6; i++) { const x = -14 + i * 5.6; g.quad([x - .8, y0 - 8.4, z - 1], [x + .8, y0 - 8.4, z - 1], [x + .8, y0 - 3.2, z + 6.6], [x - .8, y0 - 3.2, z + 6.6]); for (const e of [-1, 1]) g.tri([x + e * .8, y0 - 8.4, z - 1], [x + e * .8, y0 - 3.2, z - 1], [x + e * .8, y0 - 3.2, z + 6.6]); } parapet(g, [[-hw - 8.2, y0, z + 7.1], [-5, y0, z + 7.1]], { h: .95, w: .5, layer: L.OLDSTONE, weather: .5 }); parapet(g, [[1, y0, z + 7.1], [hw + 8.2, y0, z + 7.1]], { h: .95, w: .5, layer: L.OLDSTONE, weather: .5 }); g.put('lampS', -hw - 7.4, y0, z + 6.2); g.put('lampS', hw + 7.4, y0, z + 6.2);
    for (let i = 0; i < 12; i++) { const a = PI * (i + .5) / 12, r = hw + R.r(0, 3); g.put('vine', Math.cos(a) * r, ys + Math.sin(a) * r, z + 1.2, 0, [R.r(1.6, 3), R.r(2.5, 7), 1.4]); } for (let i = 0; i < 6; i++) { old(g, 1.05, .6); g.with(chain(T(R.r(-12, 12), y0 + .3, z + R.r(1.5, 6)), RY(R() * 6), RZ(R.r(-.4, .4))), () => g.bbox(-R.r(.3, .9), -.35, -.35, R.r(.3, .9), R.r(.1, .5), .35, .07)); }
  }); return { ...g.finish('oldGate'), frame: 'city' };
}

// ------------------------------------------------------------ 岩壁小路
function ledge(pts, step) {
  const s = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot((b[0] - a[0]) * DEG * mainR(a[0] * DEG, a[1]), b[1] - a[1]), n = Math.max(1, Math.round(l / step)); for (let j = i ? 1 : 0; j <= n; j++) s.push([lerp(a[0], b[0], j / n) * DEG, lerp(a[1], b[1], j / n)]); }
  const raw = s.map(([a, y]) => { let m = 0; for (const d of [-1.1, -.4, .4, 1.1]) for (const h of [0, 1.6, 3.2]) m = Math.max(m, mainR(a + d * DEG, Math.min(-1.2, y + h))); return m; }), mx = raw.map((_, i) => { let m = 0; for (let k = -4; k <= 4; k++) m = Math.max(m, raw[clamp(i + k, 0, raw.length - 1)]); return m; });
  return s.map(([a, y], i) => { let m = 0; for (let k = -5; k <= 5; k++) m += mx[clamp(i + k, 0, mx.length - 1)]; return { a, y, r: m / 11 }; });
}
export function trail() {
  const g = new Geo(), R = rng(63), W = 1.7;
  const stone = pts => {
    const q = ledge(pts, .46), n = q.length; for (let i = 0; i < n - 1; i++) { const a = q[i], b = q[i + 1], m = (a.a + b.a) / 2, r = (a.r + b.r) / 2, w = Math.abs(b.a - a.a) * r / 2 + .05, y = Math.max(a.y, b.y); g.at(Math.sin(m) * r, y, Math.cos(m) * r, m, () => { old(g, R.r(1.08, 1.24), .35); g.box(-w, -1.0, -4, w, 0, W, 46); if (i % 8 === 0) { old(g, 1.0, .5); g.box(-.55, -2.0, -4, .55, -1, W * .7); g.box(-.5, -3.2, -4, .5, -2, W * .2); } }); }
    old(g, 1.0, .5); const P = q.filter((_, i) => i % 5 === 0 || i === n - 1).map(o => pol(o.a, o.r + W - .22, o.y + .02)); let i = 0; while (i < P.length - 2) { const e = Math.min(P.length, i + R.i(9, 18)); parapet(g, P.slice(i, e), { h: 1.0, w: .42, layer: L.OLDSTONE, tint: 1.16, weather: .3 }); i = e + (R.chance(.35) ? 1 : -1); } return q;
  };
  const plat = (deg, y, o = {}) => { const a = deg * DEG, r = ledge([[deg - 1.2, y], [deg + 1.2, y]], .8).reduce((m, p) => Math.max(m, p.r), 0), w = o.w ?? 3.6, d = o.d ?? 3.4; g.at(Math.sin(a) * r, y, Math.cos(a) * r, a, () => { old(g, 1.12, .35); g.bbox(-w, -1.1, -5, w, .02, d, .1); old(g, 1.02, .45); for (const x of [-w * .7, 0, w * .7]) { g.quad([x - .45, -5, -1.5], [x + .45, -5, -1.5], [x + .45, -1.05, d - .3], [x - .45, -1.05, d - .3]); for (const e of [-1, 1]) g.tri([x + e * .45, -5, -1.5], [x + e * .45, -1.05, -1.5], [x + e * .45, -1.05, d - .3]); } parapet(g, [[-w + .2, 0, -.6], [-w + .2, 0, d - .22], [w - .2, 0, d - .22], [w - .2, 0, -.6]].slice(o.s < 0 ? 0 : 0), { h: 1.0, w: .42, layer: L.OLDSTONE, tint: 1.16, weather: .3 }); g.put('lampS', o.s ? o.s * (w - .8) : 0, 0, d - .9, 0, .95); if (o.hut) { g.mat(L.TIMBER, .9); for (const sx of [-1, 1]) for (const zz of [-.8, d - 1.1]) g.box(sx * 1.7 - .1, 0, zz - .1, sx * 1.7 + .1, 2.7, zz + .1); g.mat(L.COPPER, 1, .3); g.quad([-2.3, 2.5, d - .5], [2.3, 2.5, d - .5], [2.3, 3.7, -1.6], [-2.3, 3.7, -1.6]); g.put('bench', 0, 0, -.6, 0); } }); return r; };
  // 之字形石阶：自城墙脚的小门一路折到古拱门
  const Z = [[46.5, -1.0], [34, -18], [46.5, -35], [34.5, -52], [47, -69], [35.5, -85], [45, -99], [35.6, -112], [32.4, -118]]; for (let i = 0; i < Z.length - 1; i++) { if (i < 6) stone([Z[i], Z[i + 1]]); if (i && i < 7) plat(Z[i][0] + (i % 2 ? -.4 : .4), Z[i][1], { s: i % 2 ? -1 : 1, hut: i === 3 }); }
  g.at(0, 0, 0, 47 * DEG, () => { const r = Rw(47 * DEG); g.put('doorA', 0, .1, r + .1, 0, 1.15); old(g, 1.05, .4); g.box(-2.4, -1.2, r - 1, 2.4, .05, r + 5); });
  // 木栈道：古拱门 → 神龛 → 西侧瞭望台
  const wood = pts => {
    const q = ledge(pts, .36), n = q.length, V = (o, z, h = 0) => pol(o.a, o.r + z, o.y + h); g.uvRot = false;
    for (let i = 0; i < n - 1; i++) { const a = q[i], b = q[i + 1], m = (a.a + b.a) / 2, r = (a.r + b.r) / 2, w = Math.hypot(Math.abs(b.a - a.a) * r, b.y - a.y) / 2 - .012, sl = Math.atan2(b.y - a.y, (b.a - a.a) * r), k = R.r(.82, 1.2); if (R.chance(.015)) continue; g.with(chain(T(Math.sin(m) * r, (a.y + b.y) / 2, Math.cos(m) * r), RY(m), RZ(b.a > a.a ? sl : sl - PI)), () => { g.mat(L.TIMBER, [k * 1.2, k * 1.14, k * 1.02], .1); g.uvRot = true; g.uo = R() * 6; g.box(-w, -.05, -1.2 + R.r(-.05, .05), w, .05, 1.35 + R.r(-.05, .05)); g.uvRot = false; g.uo = 0; }); }
    for (let i = 0; i < n; i += 9) { const o = q[i]; g.mat(L.TIMBER, .9); beam(g, V(o, -2.4, -.16), V(o, 1.5, -.16), .2); beam(g, V(o, 1.2, -.2), V({ ...o, r: Math.min(o.r, mainR(o.a, o.y - 3.4) + .1) }, -.2, -3.4), .2); beam(g, V(o, 1.28, -.1), V(o, 1.32, 1.25), .13); }
    g.mat(L.TIMBER, .85); for (const z of [-.9, 1.0]) for (let i = 0; i < n - 9; i += 9) beam(g, V(q[i], z, -.12), V(q[i + 9], z, -.12), .12, .18); g.mat(L.ROPE, 1.1); for (const h of [.62, 1.18]) tube(g, q.filter((_, i) => i % 3 === 0).map((o, i) => V(o, 1.31, h - .07 * Math.abs(Math.sin(i * PI / 3)))), .035, 4); return q;
  };
  wood([Z[6], Z[7]]); wood([Z[7], Z[8]]); wood([[20.8, -118], [15.5, -110], [6.9, -96]]); wood([[-6.9, -96], [-15, -91], [-24, -90], [-31, -84]]); plat(-32.2, -84, { w: 4.4, d: 4.6, s: -1, hut: true });
  // 栈道尽头：攀向上方石窟的长梯与吊篮
  { const a = -33.4 * DEG, r = ledge([[-34, -84], [-33, -72]], 1).reduce((m, p) => Math.max(m, p.r), 0); g.mat(L.TIMBER, 1); for (const s of [-.45, .45]) beam(g, [Math.sin(a) * r + Math.cos(a) * s, -84, Math.cos(a) * r - Math.sin(a) * s], [Math.sin(a) * (r + .2) + Math.cos(a) * s, -68, Math.cos(a) * (r + .2) - Math.sin(a) * s], .12); for (let i = 0; i < 38; i++) { const y = -83.6 + i * .42, e = r + .2 * i / 38; rod(g, [Math.sin(a) * e - Math.cos(a) * .45, y, Math.cos(a) * e + Math.sin(a) * .45], [Math.sin(a) * e + Math.cos(a) * .45, y, Math.cos(a) * e - Math.sin(a) * .45], .035, 4); } }
  return { ...g.finish('trail'), frame: 'city' };
}

// ------------------------------------------------------------ 垂藤、灌木与漂浮碎石
export function rockGreen() {
  const g = new Geo(), R = rng(64); const skip = a => Math.abs(angDiff(a, 0)) < 5.5 * DEG || Object.values(LINKS).some(l => l !== LINKS.wheel && Math.abs(angDiff(a, l)) < 1.6 * DEG);
  for (let i = 0; i < 250; i++) { const a = R() * TAU, y = -R.r(1.5, i % 3 ? 14 : 46); if (skip(a)) continue; const p = onRock(a, y, .5); g.put('vine', p[0], y + 1, p[2], a, [R.r(2.2, 5.5), R.r(4, i % 4 ? 11 : 20), R.r(1.4, 2.4)], [R.r(.85, 1.15), R.r(.85, 1.1), R.r(.7, 1.1)]); }
  for (let i = 0; i < 210; i++) { const a = R() * TAU, r = Rw(a) + R.r(1.2, 4), s = R.r(.8, 1.9); if (skip(a) || Math.abs(angDiff(a, 47 * DEG)) < .02) continue; g.put(R.chance(.8) ? 'bush' : 'bloom', Math.sin(a) * r, -.1 - (r - Rw(a)) * .25, Math.cos(a) * r, R() * 6, s, [R.r(.8, 1.1), R.r(.85, 1.1), R.r(.6, .9)]); }
  for (let i = 0; i < 34; i++) { const a = R() * TAU, y = -R.r(6, 70), n = rockN(a, y); if (n[1] < .18 || skip(a)) continue; const p = onRock(a, y, -.2), s = R.r(.7, 1.5); g.add(i % 3 ? 'olive' : 'broad', chain(T(...p), RY(R() * 6), RZ(R.r(-.15, .15)), S(s * (i % 3 ? 1 : .55))), [R.r(.85, 1.05), R.r(.9, 1.1), R.r(.75, .95)]); }
  g.data.float = []; const bad = a => Object.values(LINKS).some(l => Math.abs(angDiff(a, l)) < 9 * DEG);
  for (let i = 0; i < 96; i++) { const a = R() * TAU, y = -Math.pow(R(), .8) * 205 - 8; if (y > -70 && bad(a)) continue; const base = mainR(a, Math.max(y, -222)), r = base + R.r(14, 74) * (1 + .4 * smooth(-60, -200, y)), big = i % 7 === 0, s = big ? R.r(3.4, 6.8) : Math.pow(R(), 2.2) * 3 + .5; g.data.float.push([Math.sin(a) * r, y, Math.cos(a) * r, s, big ? 3 + (i / 7 | 0) % 3 : i % 3]); }
  return { ...g.finish('rockGreen'), frame: 'city' };
}

// ------------------------------------------------------------ 岛缘长瀑
export function rimFalls() {
  const g = new Geo(); for (const f of FALLS) g.at(0, 0, 0, f.a, () => {
    const z = Rw(f.a) + 3.15, h = f.y + 252, y = f.y - .15, w = f.w * .98, a = (k, dz, dy = 0) => [[-w / 2 * k, y + dy, z + dz], [w / 2 * k, y + dy, z + dz], [0, 0, 1]];
    fall(g, ...a(1, 0), h, { v: 2.3, foam: .95, nx: 8, ny: 56, spread: f.w * .55, curve: .7, prog: true }); fall(g, ...a(.78, .35, .05), h, { v: 2.9, foam: 1.2, nx: 6, ny: 52, spread: f.w * .8, curve: .9, prog: true, t0: 1.37, alpha: .85 }); if (f.big > .7) fall(g, ...a(.9, -.3), h * .96, { v: 1.6, foam: .8, nx: 6, ny: 48, spread: f.w * .3, curve: .3, prog: true, t0: 2.71, alpha: .8 });
  }); return { ...g.finish('rimFalls'), frame: 'city' };
}
