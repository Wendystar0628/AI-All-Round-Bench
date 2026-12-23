// 主殿。局部坐标：原点在主穹顶正下方的台面，+z 朝正门。拜占庭集中式平面 + 哥特式正立面。
import { Geo, L, T, RX, RY, RZ, S, chain, bendCyl, mulM } from '../builder.js';
import { PI, TAU, DEG, lerp, clamp, sat, rng, smooth } from '../util.js';
import { lathe, disc, prism, polyH, polyV, slabV, sweep, rectPath, circPath, tube, beam, rod, arc, archRise, ribbon, bar, circle2, panel, openLine, archivolt, voussoirs, gothicWindow, roseWindow, gableRoof, coneRoof, dome, stairs, balustrade, column, pilaster, PROF, rectMold, dentils, pinnacle, arcade, finialG, ngon } from '../kit.js';

export const C = { Y0: 2, a: 13.5, ao: 24.5, H: 42, rise: 14, B: 27, BT: 51, zf: 66, tr: 50, tw: 13.5, apZ: -34, apR: 13.5, amR: 22.5, rD: 18, dY: 51, twr: { x: 21.5, z: 62, h: 8 } };
const { Y0, a: NA, ao: AO, H, rise: RS, B, BT, zf: ZF, tr: TR, tw: TW, apZ, apR, amR, rD } = C;
const ST = 1, WTH = .16;
const side = (g, x, z, ry, fn) => g.at(x, 0, z, ry, fn);
/** 檐口：线脚 + 齿饰 */
const cornice = (g, path, y, s, closed = true) => { g.mat(L.STONE, ST, .2); const p = path.map(q => [q[0], y, q[2]]); sweep(g, PROF.cornice(s), p, { closed, smoothPath: path.length > 12 }); dentils(g, p.map(q => [q[0], y + s * .36, q[2]]), { w: s * .16, h: s * .2, d: s * .55, gap: s * .34, closed }); };
const string = (g, path, y, s = .5, closed = true) => { g.mat(L.STONE, ST, .2); sweep(g, PROF.string(s), path.map(q => [q[0], y, q[2]]), { closed, smoothPath: path.length > 12 }); };

/** 一段带高窗的墙面：n 开间，每间一扇尖拱窗，间以附柱 */
function bayWall(g, w, n, y0, y1, o) {
  const { ww, wy0, wys, k = 1, lights = 2, shaft = .32, rv = .85, glow = .10, layer = L.ASHLAR, tint = 1, blind = 0 } = o, bw = w / n, xs = Array.from({ length: n }, (_, i) => -w / 2 + bw * (i + .5));
  g.mat(layer, tint, WTH); panel(g, -w / 2, w / 2, y0, y1, xs.map(x => ({ x, w: ww, y0: wy0, ys: wys, type: 'pointed', k, n: 14 })), { reveal: rv });
  for (const x of xs) {
    g.mat(L.STONE, ST, .1); archivolt(g, x, wy0, wys, ww, 'pointed', k, [[0, -.05], [.0, .10], [.14, .22], [.30, .22], [.36, .12], [.50, .12], [.52, 0]]);
    g.det(() => { for (const s of [-1, 1]) lathe(g, [[.16, wy0], [.16, wy0 + .2], [.10, wy0 + .35], [.10, wys - .45], [.17, wys - .1], [.19, wys]], 8, { cx: x + s * (ww / 2 - .13), cz: -.18 }); });
    gothicWindow(g, x, wy0, wys, ww, { k, z: -rv + .22, lights, glow, det: true, frame: .17 }); g.mat(L.STONE, ST, .2); g.box(x - ww / 2 - .3, wy0 - .28, -.1, x + ww / 2 + .3, wy0, .28);
  }
  if (shaft) for (let i = 0; i <= n; i++) { const x = -w / 2 + bw * i; g.mat(L.STONE, ST, .15); lathe(g, [[shaft * 1.5, y0], [shaft * 1.5, y0 + .7], [shaft, y0 + 1.1], [shaft, y1 - 1.2], [shaft * 1.5, y1 - .55], [shaft * 1.6, y1 - .1]], 8, { cx: x, cz: .05 }); }
  if (blind) { const m = Math.round(w / 1.35); g.det(() => { for (let i = 0; i <= m; i++) { const x = -w / 2 + w * i / m; g.mat(L.STONE, ST, .2); lathe(g, [[.13, y0], [.13, y0 + .15], [.085, y0 + .25], [.085, blind - .75], [.14, blind - .5]], 6, { cx: x, cz: .12 }); if (i < m) bar(g, arc('pointed', w / m, 8, .9).map(p => [p[0] + x + w / m / 2, p[1] + blind - .5]), .16, 0, .2); } }); g.mat(L.STONE, ST, .2); g.box(-w / 2, blind + .72, 0, w / 2, blind + 1, .32, 60); }
}
/** 飞扶壁：外墩（分级收退）+ 飞拱 + 小尖塔。局部 +x 朝外，原点在主墙面 */
function flyer(g, o) {
  const { x0 = 0, x1, yw, yp, th = 1.15, pd = 5.4, top, pin = 11, base = 0 } = o; // x1 外墩内缘
  g.mat(L.ASHLAR, ST, .22); const t = th * .78, X = x1, D = pd;
  g.box(X, base, -t, X + D, top * .52, t, 51); g.quad([X + D, top * .52, -t], [X + D, top * .52, t], [X + D * .72, top * .60, t], [X + D * .72, top * .60, -t]); g.tri([X + D, top * .52, t], [X + D * .72, top * .52, t], [X + D * .72, top * .60, t]); g.tri([X + D, top * .52, -t], [X + D * .72, top * .52, -t], [X + D * .72, top * .60, -t]);
  g.box(X, top * .52, -t, X + D * .72, top, t, 59); g.mat(L.STONE, ST, .25); for (const [y, d] of [[base, D], [top * .5, D], [top - .4, D * .72]]) rectMold(g, X, -t, X + d, t, y, y === base ? PROF.plinth(1.6, .3) : PROF.string(.45));
  g.with(RY(PI / 2), () => { const xf = X + D * .72; g.quad([-t * 1.25, top - .2, xf + .15], [t * 1.25, top - .2, xf + .15], [0, top + 2, xf + .15], [0, top + 2, xf + .15]); }); for (const s of [-1, 1]) g.quad([X - .1, top - .1, s * t * 1.25], [X + D * .72 + .15, top - .1, s * t * 1.25], [X + D * .72 + .15, top + 2, 0], [X - .1, top + 2, 0]);
  pinnacle(g, X + D * .36, top + .6, 0, 1.5, pin);
  // 飞拱
  const n = 12, lo = [], hi = [], ys = yp; for (let i = 0; i <= n; i++) { const f = i / n, x = lerp(X + .1, x0, f), a = f * PI / 2; lo.push([x, ys + (yw - ys) * Math.sin(a)]); } hi.push([x0, yw + 3.4], [X + 1.2, top - 1.4]); g.mat(L.ASHLAR, ST, .2); slabV(g, [...lo, ...hi], -th / 2, th / 2);
  g.mat(L.STONE, ST, .2); ribbon(g, lo, [[-.18, -th / 2 - .1], [-.18, th / 2 + .1], [.3, th / 2 + .1], [.3, -th / 2 - .1], [-.18, -th / 2 - .1]]); ribbon(g, [[X + 1.2, top - 1.4], [x0, yw + 3.4]], [[-.05, -th / 2 - .14], [.3, -th / 2 - .14], [.42, 0], [.3, th / 2 + .14], [-.05, th / 2 + .14]]);
  g.det(() => { const m = 7; for (let i = 1; i < m; i++) { const f = i / m, x = lerp(X + 1, x0 + .3, f), y = lerp(top - 1.1, yw + 3.6, f); g.at(x, y, 0, 0, () => { g.box(-.12, 0, -.12, .12, .42, .12); }); } });
}
/** 三角山墙：带盲窗格、边饰卷叶与顶饰 */
function gable(g, w, y, h, o = {}) {
  const { z = 0, th = 1.2, crock = true, fin = 1.6, rose = 0, back = true } = o; g.mat(L.ASHLAR, ST, .15); g.tri([-w / 2, y, z], [w / 2, y, z], [0, y + h, z]); if (back) { g.tri([-w / 2, y, z - th], [w / 2, y, z - th], [0, y + h, z - th]); }
  g.mat(L.STONE, ST, .2); for (const s of [-1, 1]) { const P = [[s * (w / 2 + .5), y - .3], [0, y + h + .55]]; ribbon(g, s > 0 ? P : P, [[-.45, z - th - .15], [.35, z - th - .15], [.55, z - th / 2], [.35, z + .35], [-.45, z + .35], [-.45, z - th - .15]].map(p => [p[0] * (s > 0 ? -1 : 1), p[1]]), { caps: true }); }
  if (rose) { for (const r of [rose, rose * .55]) bar(g, circle2(r, 28, 0, y + h * .36), .22, z, z + .28, { closed: true }); for (let i = 0; i < 6; i++) { const a = i * PI / 3; bar(g, [[Math.sin(a) * rose * .55, y + h * .36 + Math.cos(a) * rose * .55], [Math.sin(a) * rose, y + h * .36 + Math.cos(a) * rose]], .16, z, z + .22); } }
  if (crock) g.det(() => { const n = Math.floor(Math.hypot(w / 2, h) / 1.15); for (const s of [-1, 1]) for (let i = 1; i < n; i++) { const f = i / n; g.with(chain(T(s * w / 2 * (1 - f), y + h * f + .5, z - th * .5), RZ(-s * .7)), () => { g.box(-.14, 0, -.14, .14, .26, .14); g.box(-.24, .26, -.2, .24, .42, .2); }); } });
  if (fin) finialG(g, 0, y + h + .6, z - th / 2, fin);
}
const crest = (g, x0, x1, y, z) => g.det(() => { g.mat(L.GOLD, 1); const n = Math.round((x1 - x0) / .9); for (let i = 0; i < n; i++) { const x = lerp(x0, x1, (i + .5) / n); g.box(x - .03, y, z - .03, x + .03, y + .62, z + .03); g.q(x - .2, y + .3, z, x, y + .14, z, x + .2, y + .3, z, x, y + .46, z); g.q(x - .1, y + .62, z, x, y + .5, z, x + .1, y + .62, z, x, y + .86, z); } g.box(x0, y - .02, z - .05, x1, y + .1, z + .05); });

/** 台基、侧廊、中殿与侧面飞扶壁 */
export function cathedralBody() {
  const g = new Geo();
  // —— 台基：十字形平面外扩，三级收分
  const out = [[AO + 9, ZF + 6], [AO + 9, B + 5], [TR + 7, B + 5 - 8], [TR + 7, -(B + 5 - 8)], [AO + 9, -(B + 5)], [AO + 6, apZ - 8], [15, apZ - amR - 5], [-15, apZ - amR - 5], [-(AO + 6), apZ - 8], [-(AO + 9), -(B + 5)], [-(TR + 7), -(B + 5 - 8)], [-(TR + 7), B + 5 - 8], [-(AO + 9), B + 5], [-(AO + 9), ZF + 6]];
  for (let i = 0; i < 3; i++) { const e = 1.1 * (2 - i), h0 = Y0 * i / 3, h1 = Y0 * (i + 1) / 3, P = out.map(p => { const l = Math.hypot(p[0], p[1]); return [p[0] + p[0] / l * e, p[1] + p[1] / l * e]; }); g.mat(L.STONE, .98, .3); prism(g, P, h0 - (i ? 0 : 1), h1, { top: false }); g.mat(L.PAVING, 1, .15); polyH(g, P, h1); }
  // —— 侧廊
  const nz = 5, zl = ZF - 12 - B, zc = B + zl / 2; // 中殿露在塔楼与中央体量之间的部分
  for (const s of [-1, 1]) {
    side(g, s * AO, zc, s * PI / 2, () => bayWall(g, zl, nz, Y0, 18.5, { ww: 3.0, wy0: 7.6, wys: 12.6, blind: 5.0, lights: 2 }));
    cornice(g, s > 0 ? [[AO, 0, B - 2], [AO, 0, ZF - 10]].reverse() : [[-AO, 0, B - 2], [-AO, 0, ZF - 10]], 18.1, 1.1, false);
    g.with(RY(0), () => { const y0 = 19.1, y1 = 25.5, x0 = AO + .5, x1 = NA, n = 1; g.mat(L.COPPER, 1, .2); const Lr = Math.hypot(x0 - x1, y1 - y0); g.quadUV([s * x0, y0, B - 2], [s * x0, y0, ZF - 8], [s * x1, y1, ZF - 8], [s * x1, y1, B - 2], [0, 0], [zl + 6, 0], [zl + 6, Lr], [0, Lr]); g.mat(L.STONE, ST, .2); g.box(s * x1 - (s > 0 ? 0 : .4), y1 - .3, B, s * x1 + (s > 0 ? .4 : 0), y1 + .25, ZF - 8); });
    // 高窗墙
    side(g, s * NA, zc, s * PI / 2, () => bayWall(g, zl, nz, 25.2, H, { ww: 4.0, wy0: 28, wys: 35.2, k: .95, lights: 3, shaft: .26 }));
    const P = s > 0 ? [[NA, 0, ZF - 6], [NA, 0, B - 1]] : [[-NA, 0, B - 1], [-NA, 0, ZF - 6]]; cornice(g, P, H - .2, 1.5, false); balustrade(g, P.map(p => [p[0] + s * .9, H + 1.3, p[2]]), { h: 1.3, post: zl / nz, gap: .42 });
    for (let i = 0; i <= nz; i++) { const z = B + zl * i / nz; if (i === 0) continue; g.with(chain(T(s * NA, 0, z), s > 0 ? T(0, 0, 0) : RY(PI)), () => flyer(g, { x1: AO - NA + 2.4, yw: 33.5, yp: 23, top: 27, pin: 10.5, base: Y0 })); }
  }
  gableRoofZZ(g, NA + .6, H + 1.2, RS, B - 1, ZF - 1.5); crest(g, 0, 0, 0, 0); g.with(chain(T(0, 0, 0), RY(-PI / 2)), () => crest(g, B, ZF - 2, H + 1.2 + RS + .1, 0));
  // —— 中央方体（承托五个穹顶）
  for (let i = 0; i < 4; i++) g.with(RY(i * PI / 2), () => {
    const w = B * 2; g.mat(L.ASHLAR, ST, WTH);
    for (const s of [-1, 1]) { // 四角露出的墙面
      const x0 = NA + .2, x1 = B, m = (x0 + x1) / 2, lo = 1; g.at(s * m, 0, B, 0, () => { const ww = 3.3, hw = (x1 - x0) / 2; g.mat(L.ASHLAR, ST, WTH); panel(g, -hw, hw, Y0, 24, [{ x: 0, w: ww, y0: 8, ys: 15, type: 'pointed', n: 14 }], { reveal: .9 }); panel(g, -hw, hw, 24, H, [{ x: -2.3, w: 2.6, y0: 28, ys: 34.5, type: 'pointed', n: 12 }, { x: 2.3, w: 2.6, y0: 28, ys: 34.5, type: 'pointed', n: 12 }], { reveal: .9 });
        for (const [x, w2, a, b, k] of [[0, ww, 8, 15, 2], [-2.3, 2.6, 28, 34.5, 2], [2.3, 2.6, 28, 34.5, 2]]) { g.mat(L.STONE, ST, .1); archivolt(g, x, a, b, w2, 'pointed', 1, [[0, 0], [0, .16], [.18, .26], [.36, .26], [.5, .1], [.5, 0]]); gothicWindow(g, x, a, b, w2, { z: -.66, lights: k, det: true, frame: .16 }); }
        for (const x of [-hw, hw]) pilaster(g, x - Math.sign(x) * .9, Y0, 1.6, H - Y0 - 1, .55); });
    }
    g.mat(L.ASHLAR, ST, WTH); g.box(-B, H, B - .5, B, BT, B, 32); arcade(g, -B + 1.5, B - 1.5, H + 2.6, 5.2, 26, { z: B + .02, d: .5, r: .14, type: 'pointed', k: .9 });
  });
  string(g, rectPath(-B, -B, B, B), 24, .7); string(g, rectPath(-B, -B, B, B), H + 1.6, .8); cornice(g, rectPath(-B, -B, B, B), BT - 1.6, 1.8); g.mat(L.PAVING, 1, .2); g.q(-B - .8, BT + .2, B + .8, B + .8, BT + .2, B + .8, B + .8, BT + .2, -B - .8, -B - .8, BT + .2, -B - .8);
  balustrade(g, rectPath(-B - .5, -B - .5, B + .5, B + .5, BT + .2), { h: 1.4, closed: true, post: 4.9, gap: .44, w: .32 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { pinnacle(g, sx * (B + .4), BT + .2, sz * (B + .4), 1.9, 10); }
  return { ...g.finish('cathBody'), frame: 'cath' };
}
/** 脊沿 z 的双坡铜瓦顶 */
function gableRoofZZ(g, hw, y, rise, z0, z1, o = {}) { g.with([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0], () => gableRoof(g, -z1, -z0, -hw, hw, y, rise, { over: .7, layer: L.COPPER, gable: false, th: .3, ...o })); }

/** 耳堂与后殿 */
export function cathedralArms() {
  const g = new Geo(), wl = TR - B, xc = B + wl / 2;
  for (const s of [-1, 1]) g.with(s > 0 ? RY(PI / 2) : RY(-PI / 2), () => { // 局部 +z 为耳堂外向
    for (const e of [-1, 1]) { side(g, e * TW, xc, e * PI / 2, () => { bayWall(g, wl, 3, Y0, 22, { ww: 3.1, wy0: 8, wys: 14.5, blind: 5.2, lights: 2 }); bayWall(g, wl, 3, 22, H, { ww: 3.7, wy0: 26.5, wys: 34.4, k: .95, lights: 3, shaft: .26 }); }); const P = e > 0 ? [[TW, 0, TR], [TW, 0, B - .5]] : [[-TW, 0, B - .5], [-TW, 0, TR]]; string(g, P, 21.7, .7, false); cornice(g, P, H - .2, 1.5, false); balustrade(g, P.map(p => [p[0] + e * .9, H + 1.3, p[2]]), { h: 1.3, post: wl / 3, gap: .42 });
      for (let i = 1; i < 3; i++) { const z = B + wl * i / 3; g.at(e * TW, 0, z, e > 0 ? 0 : PI, () => { g.mat(L.ASHLAR, ST, .2); g.box(0, Y0, -.85, 3.6, 20, .85, 58 | 1); g.quad([3.6, 20, -.85], [3.6, 20, .85], [2.2, 23, .85], [2.2, 23, -.85]); g.box(0, 20, -.85, 2.2, 33, .85, 58); g.quad([2.2, 33, -.85], [2.2, 33, .85], [0, 37, .85], [0, 37, -.85]); g.tri([2.2, 33, .85], [0, 33, .85], [0, 37, .85]); g.tri([2.2, 33, -.85], [0, 33, -.85], [0, 37, -.85]); g.mat(L.STONE, ST, .2); rectMold(g, 0, -.85, 3.6, .85, Y0, PROF.plinth(1.6, .3)); rectMold(g, 0, -.85, 3.6, .85, 19.6, PROF.string(.5)); }); } }
    gableRoofZZ(g, TW + .6, H + 1.2, RS, B - 1, TR - .8); g.with(RY(-PI / 2), () => crest(g, B, TR - 1, H + 1.2 + RS + .1, 0));
    // 端立面
    g.at(0, 0, TR, 0, () => {
      const R = 5.6, ry = 29.5; g.mat(L.ASHLAR, ST, WTH); panel(g, -TW, TW, Y0, 21.5, [{ x: 0, w: 7.4, y0: Y0, ys: 9.5, type: 'pointed', k: .9, n: 16, reveal: 2.6 }, { x: -9, w: 2.6, y0: 7, ys: 12.5, type: 'pointed' }, { x: 9, w: 2.6, y0: 7, ys: 12.5, type: 'pointed' }], { reveal: .9 }); for (const x of [-9, 9]) { gothicWindow(g, x, 7, 12.5, 2.6, { z: -.66, det: true, frame: .16 }); g.mat(L.STONE, ST, .1); archivolt(g, x, 7, 12.5, 2.6, 'pointed', 1, [[0, 0], [0, .16], [.18, .26], [.4, .26], [.5, .1], [.5, 0]]); }
      portal(g, { w0: 7.4, w1: 3.8, ys: 9.5, y0: Y0, z0: 0, z1: -2.6, n: 4, k: .9, door: true });
      roundWall(g, TW, 21.5, H + 1.2, ry, R + .55, 0, .9); g.at(0, 0, -.75, 0, () => roseWindow(g, 0, ry, R, { petals: 12, glow: .22 })); g.mat(L.STONE, ST, .1); bar(g, circle2(R + .75, 48, 0, ry), .5, -.1, .4, { closed: true }); bar(g, circle2(R + 1.25, 48, 0, ry), .22, -.1, .22, { closed: true });
      string(g, [[TW, 0, 0], [-TW, 0, 0]], 21.3, .8, false); g.mat(L.STONE, ST, .2); g.at(0, 0, .1, 0, () => arcade(g, -TW + 2.2, TW - 2.2, 37.6, 4.6, 12, { d: .5, r: .13, type: 'pointed', k: .9 })); cornice(g, [[TW, 0, 0], [-TW, 0, 0]], H + .1, 1.2, false); gable(g, TW * 2, H + 1.3, RS + 1.4, { rose: 2.6, fin: 2 });
      for (const e of [-1, 1]) turret(g, e * (TW + .3), -.6, 2.5, 46, 12);
    });
  });
  // —— 后殿：多边形高堂 + 环廊 + 放射飞扶壁
  g.with(RY(PI), () => { // 局部 +z 为后向
    const z0 = B, z1 = -apZ; for (const e of [-1, 1]) side(g, e * NA, (z0 + z1) / 2, e * PI / 2, () => bayWall(g, z1 - z0, 1, 16, H, { ww: 4, wy0: 24, wys: 34.5, lights: 3, shaft: 0 }));
    g.at(0, 0, z1, 0, () => {
      const n = 7, da = PI / n, wl2 = 2 * NA * Math.sin(da / 2), ap = NA * Math.cos(da / 2);
      for (let i = 0; i < n; i++) { const a = -PI / 2 + da * (i + .5); g.at(Math.sin(a) * ap, 0, Math.cos(a) * ap, a, () => bayWall(g, wl2, 1, 15, H, { ww: 3.5, wy0: 23.5, wys: 34.6, k: .95, lights: 2, shaft: .34, rv: .8 })); }
      const poly = Array.from({ length: n + 1 }, (_, i) => { const a = PI / 2 - da * i; return [Math.sin(a) * NA, 0, Math.cos(a) * NA]; }); const pf = [[NA, 0, z0 - z1], ...poly, [-NA, 0, z0 - z1]]; cornice(g, pf, H - .2, 1.5, false); balustrade(g, pf.map(p => { const l = Math.hypot(p[0], p[2]); return p[2] < -.1 ? [p[0] + Math.sign(p[0]) * .9, H + 1.3, p[2]] : [p[0] * (1 + .9 / l), H + 1.3, p[2] * (1 + .9 / l)]; }), { h: 1.3, post: wl2, gap: .42 });
      g.mat(L.COPPER, 1, .2); lathe(g, [[NA + .7, H + 1.2], [NA * .5, H + 1.2 + RS * .56], [.05, H + 1.2 + RS]], n, { a0: -PI / 2, a1: PI / 2, crease: .01, rRef: NA * .7 }); g.mat(L.GOLD, 1); for (const p of poly) tube(g, [[p[0] * 1.05, H + 1.25, p[2] * 1.05], [0, H + 1.3 + RS, 0]], .13, 5); finialG(g, 0, H + 1 + RS, 0, 2.4);
      // 环廊
      const m = 9, db = PI / m, w3 = 2 * amR * Math.sin(db / 2), a3 = amR * Math.cos(db / 2); for (let i = 0; i < m; i++) { const a = -PI / 2 + db * (i + .5); g.at(Math.sin(a) * a3, 0, Math.cos(a) * a3, a, () => bayWall(g, w3, 1, Y0, 15, { ww: 3.0, wy0: 6.4, wys: 10.4, blind: 4.0, lights: 2, shaft: .3 })); }
      const q = Array.from({ length: m + 1 }, (_, i) => { const a = PI / 2 - db * i; return [Math.sin(a) * amR, 0, Math.cos(a) * amR]; }); cornice(g, q, 14.7, 1.1, false); g.mat(L.COPPER, 1, .2); lathe(g, [[amR + .7, 15.7], [NA - .2, 21.5]], m, { a0: -PI / 2, a1: PI / 2, crease: .01, rRef: 17 });
      for (let i = 1; i < 7; i++) { const a = -PI / 2 + da * i; g.at(0, 0, 0, a - PI / 2, () => flyer(g, { x0: NA, x1: amR + .6, yw: 33, yp: 21, top: 25, pin: 9.5, pd: 4.6, base: Y0 })); }
    });
    for (const e of [-1, 1]) side(g, e * amR, (z0 + z1) / 2, e * PI / 2, () => bayWall(g, z1 - z0 + .5, 1, Y0, 15, { ww: 3, wy0: 6.4, wys: 10.4, blind: 4, shaft: .3 })); g.mat(L.COPPER, 1, .2); for (const e of [-1, 1]) g.quadUV([e * (amR + .7), 15.7, z0 - .5], [e * (amR + .7), 15.7, z1], [e * (NA - .2), 21.5, z1], [e * (NA - .2), 21.5, z0 - .5], [0, 0], [z1 - z0, 0], [z1 - z0, 11], [0, 11]);
    g.with([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0], () => gableRoof(g, -z1 - .1, -z0 + 1, -NA - .6, NA + .6, H + 1.2, RS, { over: .7, layer: L.COPPER, gable: false, th: .3 })); g.with(RY(-PI / 2), () => crest(g, z0, z1, H + 1.3 + RS, 0));
  });
  return { ...g.finish('cathArms'), frame: 'cath' };
}
/** 圆洞墙：在矩形墙上挖圆，供玫瑰窗使用 */
function roundWall(g, hw, y0, y1, cy, R, z, rv) {
  const n = 40; g.mat(L.ASHLAR, ST, WTH); g.q(-hw, y0, z, -R, y0, z, -R, y1, z, -hw, y1, z); g.q(R, y0, z, hw, y0, z, hw, y1, z, R, y1, z);
  for (let i = 0; i < n; i++) { const a = -PI / 2 + PI * i / n, b = a + PI / n, x0 = Math.sin(a) * R, x1 = Math.sin(b) * R, h0 = Math.cos(a) * R, h1 = Math.cos(b) * R; g.q(x0, cy + h0, z, x1, cy + h1, z, x1, y1, z, x0, y1, z); g.q(x0, y0, z, x1, y0, z, x1, cy - h1, z, x0, cy - h0, z); g.mat(L.STONE, ST, .1); g.q(x0, cy + h0, z, x1, cy + h1, z, x1, cy + h1, z - rv, x0, cy + h0, z - rv); g.q(x0, cy - h0, z, x1, cy - h1, z, x1, cy - h1, z - rv, x0, cy - h0, z - rv); g.mat(L.ASHLAR, ST, WTH); }
}
/** 层层收进的尖拱门洞；自外向内 n 级，每级一根圆柱、一道拱线 */
function portal(g, o) {
  const { w0, w1, ys, y0, z0, z1, n, k, door = false, figs = null } = o; let pw = w0, pz = z0;
  for (let i = 0; i < n; i++) {
    const w = lerp(w0, w1, (i + 1) / n), z = lerp(z0, z1, (i + 1) / n), d = (pw - w) / 2;
    g.mat(L.STONE, i % 2 ? .97 : 1.04, .08); // 台阶状的斜面：正向面 + 侧面
    const A = openLine(pw, y0, ys, 'pointed', k, 18), Bp = openLine(w, y0, ys, 'pointed', k, 18); for (let j = 0; j < A.length - 1; j++) { g.q(A[j][0], A[j][1], pz, A[j + 1][0], A[j + 1][1], pz, A[j + 1][0], A[j + 1][1], z, A[j][0], A[j][1], z); g.q(A[j][0], A[j][1], z, A[j + 1][0], A[j + 1][1], z, Bp[j + 1][0], Bp[j + 1][1], z, Bp[j][0], Bp[j][1], z); }
    const r = d * .36; ribbon(g, arc('pointed', w + d * .9, 18, k).map(p => [p[0], p[1] + ys]), [[-r, z - .02], [-r * .8, z + r * .9], [0, z + r * 1.35], [r * .8, z + r * .9], [r, z - .02]]);
    if (i % 2 === 1) { g.mat(L.GOLD, .95); ribbon(g, arc('pointed', w + d * .1, 18, k).map(p => [p[0], p[1] + ys]), [[-.05, z - .02], [0, z + .07], [.05, z - .02]]); }
    for (const s of [-1, 1]) column(g, s * (w / 2 + d * .5), y0, z + r * 1.1, ys - y0 + .1, r * .92, { seg: 10, tint: i % 2 ? [.93, .88, .82] : 1.03 }); pw = w; pz = z;
  }
  if (door) { const h = ys - .6; g.mat(L.PLANK, [.62, .50, .42], 0); g.q(-w1 / 2, y0, z1 - .2, w1 / 2, y0, z1 - .2, w1 / 2, h, z1 - .2, -w1 / 2, h, z1 - .2); g.mat(L.IRON, 1.2); for (let i = 1; i < 5; i++) g.box(-w1 / 2, lerp(y0, h, i / 5) - .09, z1 - .2, w1 / 2, lerp(y0, h, i / 5) + .09, z1 - .13); g.box(-.05, y0, z1 - .2, .05, h, z1 - .1); tympanum(g, w1, h, ys, k, z1 - .25); }
}
/** 门楣浮雕：中央光芒 + 两侧人物 */
function tympanum(g, w, h, ys, k, z) {
  g.mat(L.STONE, 1.02, .05); g.box(-w / 2, h, z, w / 2, h + .55, z + .35); const P = [[-w / 2, h + .5], ...arc('pointed', w, 16, k).map(p => [p[0], p[1] + ys]), [w / 2, h + .5]]; polyV(g, P, z); const top = ys + archRise('pointed', w, k), c = lerp(h, top, .42), R = w * .16; g.mat(L.GOLD, 1); bar(g, circle2(R, 24, 0, c), w * .02, z, z + .16, { closed: true });
  for (let i = 0; i < 16; i++) { const a = TAU * i / 16, r = R * (i % 2 ? 1.55 : 1.95); g.tri([Math.sin(a - .09) * R * 1.1, c + Math.cos(a - .09) * R * 1.1, z + .05], [Math.sin(a + .09) * R * 1.1, c + Math.cos(a + .09) * R * 1.1, z + .05], [Math.sin(a) * r, c + Math.cos(a) * r, z + .1]); }
  g.keep(false); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const x = s * w * (.24 + i * .14), sc = (top - h) * (.30 - i * .075); g.add('statue' + ((s > 0 ? 3 : 8) + i) % 12, chain(T(x, h + .55, z + .12), S(sc, sc, sc * .6)), 1); } g.add('statue10', chain(T(0, c - R * .8, z + .14), S(R * .9, R * .9, R * .55)), 1);
}
/** 八角角塔 */
function turret(g, x, z, r, h, sp) {
  g.at(x, 0, z, 0, () => { g.mat(L.ASHLAR, ST, .18); lathe(g, [[r + .35, Y0], [r + .35, Y0 + 1.6], [r, Y0 + 2.1], [r, h]], 8, { a0: PI / 8, a1: PI / 8 + TAU, crease: .01 }); g.mat(L.STONE, ST, .15); for (const y of [12, 22, 34, h - 7]) lathe(g, [[r, y], [r + .28, y + .25], [r + .28, y + .5], [r, y + .75]], 8, { a0: PI / 8, a1: PI / 8 + TAU });
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; g.at(Math.sin(a) * r * .924, 0, Math.cos(a) * r * .924, a, () => { g.mat(L.GLASS, .6); polyV(g, openLine(r * .36, h - 5.6, h - 2.2, 'pointed', 1, 8), .03); g.mat(L.STONE, ST, .1); archivolt(g, 0, h - 5.6, h - 2.2, r * .36, 'pointed', 1, [[0, 0], [0, .12], [.1, .16], [.16, 0]]); }); }
    lathe(g, [[r, h - .3], [r + .5, h + .2], [r + .5, h + .6], [r, h + .7]], 8, { a0: PI / 8, a1: PI / 8 + TAU }); coneRoof(g, r, sp, h + .7, 8, { a0: PI / 8, flat: true, over: .35, flare: .08, finial: 1.6, hipGold: true }); });
}

/** 正立面：门廊、玫瑰窗、王廊、山墙与双钟楼 */
export function cathedralFront() {
  const g = new Geo(), W = NA; const step = 13; // 正面台阶
  g.mat(L.STONE, 1, .2); for (let i = 0; i < 11; i++) { const e = (11 - i) * .42, y = Y0 * (i) / 11; g.box(-20 - e, -.3, ZF + 6, 20 + e, y + Y0 / 11, ZF + 6 + e, 43); }
  g.at(0, 0, ZF, 0, () => {
    const pw = 17.4, py = 11, k = .86, ph = py + archRise('pointed', pw, k); // 门廊
    g.mat(L.ASHLAR, ST, WTH); g.box(-W, Y0, 0, -W + .01, 30, 5, 1);
    g.at(0, 0, 4.6, 0, () => { panel(g, -W, W, Y0, ph + 1.2, [{ x: 0, w: pw, y0: Y0, ys: py, type: 'pointed', k, n: 24, reveal: .05 }], { reveal: .05 }); portal(g, { w0: pw, w1: 7.2, ys: py, y0: Y0, z0: 0, z1: -6.2, n: 7, k }); g.mat(L.STONE, 1.03, .1); archivolt(g, 0, Y0, py, pw, 'pointed', k, [[0, -.1], [0, .25], [.3, .5], [.75, .5], [1.0, .28], [1.25, .28], [1.3, 0]], { jambs: false, n: 26 });
      g.det(() => { const A = arc('pointed', pw + 1.6, 44, k); g.mat(L.STONE, 1, .1); for (let i = 1; i < A.length - 1; i += 2) g.at(A[i][0], A[i][1] + py, .3, 0, () => { g.box(-.16, -.16, 0, .16, .16, .3); }); });
      gable(g, pw + 3.4, ph + .3 - 7.2, 14.2, { z: .1, th: .5, rose: 0, fin: 2.2 }); g.mat(L.STONE, 1, .1); bar(g, circle2(1.35, 24, 0, ph + 2.9), .3, .1, .5, { closed: true }); g.mat(L.GOLD, 1); for (let i = 0; i < 12; i++) { const a = TAU * i / 12; g.tri([Math.sin(a - .16) * .5, ph + 2.9 + Math.cos(a - .16) * .5, .3], [Math.sin(a + .16) * .5, ph + 2.9 + Math.cos(a + .16) * .5, .3], [Math.sin(a) * 1.12, ph + 2.9 + Math.cos(a) * 1.12, .34]); }
      g.mat(L.ASHLAR, ST, WTH); g.q(-W, ph + 1.2, 0, W, ph + 1.2, 0, W, ph + 1.6, -4.6, -W, ph + 1.6, -4.6);
      // 门侧斜壁上的立像与两侧高座大像
      for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) { const x = s * (4.9 + i * 1.46), z = -5.0 + i * 1.7; g.mat(L.STONE, 1, .1); lathe(g, [[.32, Y0 + 2.2], [.62, Y0 + 2.75], [.62, Y0 + 3]], 8, { cx: x, cz: z }); g.put('statue' + ((s > 0 ? 0 : 6) + i), x, Y0 + 3.06, z, -s * .55, 1.72, 1.02); g.mat(L.STONE, 1, .1); lathe(g, [[.62, Y0 + 6.7], [.66, Y0 + 7.1], [.2, Y0 + 8]], 8, { cx: x, cz: z }); }
        g.at(s * 11.4, 0, 1.9, 0, () => { g.mat(L.STONE, 1, .2); g.bbox(-1.5, -.2 + Y0, -1.5, 1.5, Y0 + 3.6, 1.5, .1); rectMold(g, -1.5, -1.5, 1.5, 1.5, Y0, PROF.plinth(.8, .3)); rectMold(g, -1.5, -1.5, 1.5, 1.5, Y0 + 3.1, PROF.cornice(.6)); g.put(s < 0 ? 'statue3' : 'statue8', 0, Y0 + 3.8, 0, 0, 3.5, 1.02); }); }
    });
    interior(g);
    // 大门：两扇高门半开
    for (const s of [-1, 1]) g.with(chain(T(s * 3.6, 0, -1.9), RY(s < 0 ? 1.02 : -.62)), () => { const a = s < 0 ? 0 : -3.5, b = a + 3.5; g.mat(L.PLANK, [.72, .52, .40]); g.box(a, Y0 + .05, -.14, b, 10.6, .14); g.mat(L.IRON, [1.8, 1.3, .8]); for (let i = 0; i < 6; i++) { const y = Y0 + .9 + i * 1.42; g.box(a + .1, y, .14, b - .1, y + .16, .2); g.box(a + .1, y, -.2, b - .1, y + .16, -.14); for (let j = 0; j < 5; j++) g.box(a + .35 + j * .66, y + .5, .14, a + .6 + j * .66, y + .82, .2); } });
    g.mat(L.STONE, 1.02, .05); g.box(-3.7, 10.5, -2.2, 3.7, 11.2, -1.4); g.at(0, 0, -1.7, 0, () => tympanum(g, 7.2, 10.7, py, k, 0));
    // 玫瑰窗层
    const ry = 36.4, R = 7.7; roundWall(g, W, ph + 1.2, 47, ry, R + .8, 0, 1.2); g.at(0, 0, -.95, 0, () => roseWindow(g, 0, ry, R, { petals: 16, glow: .34 })); g.mat(L.STONE, 1.03, .08); bar(g, circle2(R + 1.05, 72, 0, ry), .7, -.2, .55, { closed: true }); bar(g, circle2(R + 1.75, 72, 0, ry), .28, -.1, .3, { closed: true }); g.mat(L.GOLD, 1); bar(g, circle2(R + .62, 72, 0, ry), .12, .2, .62, { closed: true });
    g.det(() => { g.mat(L.STONE, 1, .1); for (let i = 0; i < 48; i++) { const a = TAU * i / 48; g.with(chain(T(Math.sin(a) * (R + 1.42), ry + Math.cos(a) * (R + 1.42), .1), RZ(-a)), () => g.box(-.14, -.14, 0, .14, .14, .34)); } });
    // 王廊
    string(g, [[W, 0, 0], [-W, 0, 0]], 46.2, .9, false); g.at(0, 0, .5, 0, () => { arcade(g, -W + .4, W - .4, 47.1, 5.6, 9, { d: 1.5, r: .2, type: 'pointed', k: .85 }); const w = (2 * W - .8) / 9; for (let i = 0; i < 9; i++) g.put('statue' + (i * 5 + 2) % 12, -W + .4 + w * (i + .5), 47.15, -.75, 0, 1.75, 1.03); g.mat(L.STONE, 1, .2); g.box(-W, 46.9, -1.5, W, 47.12, .6); });
    cornice(g, [[W, 0, .5], [-W, 0, .5]], 52.6, 1.4, false); balustrade(g, [[-W, 54.1, .9], [W, 54.1, .9]], { h: 1.4, post: 3, gap: .42 }); g.mat(L.PAVING, 1, .2); g.q(-W, 54.05, 1.5, W, 54.05, 1.5, W, 54.05, -3, -W, 54.05, -3);
    g.at(0, 0, -2.2, 0, () => { gable(g, 2 * W, 53.5, 12.5, { rose: 2.4, fin: 0 }); g.put('statue7', 0, 67.0, -.6, 0, 2.3, 1.03); });
    for (const s of [-1, 1]) for (const x of [s * (W - .7)]) pinnacle(g, x, 54, .4, 1.5, 9);
  });
  for (const s of [-1, 1]) tower(g, s);
  return { ...g.finish('cathFront'), frame: 'cath' };
}
/** 门内：点着暖光的中殿一角，只为从门洞望进去 */
function interior(g) {
  const z0 = -2.2, z1 = -36, w = 8.2, h = 24; const warm = (t, e) => [1.25 * t, .92 * t, .56 * t]; g.mat(L.MARBLE, warm(1), 0, .30); g.q(-w, Y0, z0, w, Y0, z0, w, Y0, z1, -w, Y0, z1); g.mat(L.ASHLAR, warm(.9), 0, .22); for (const s of [-1, 1]) g.q(s * w, Y0, z0, s * w, Y0, z1, s * w, h, z1, s * w, h, z0); g.mat(L.STAINED, [1.3, 1.1, .8], 0, .30); g.q(-w, Y0, z1, w, Y0, z1, w, h, z1, -w, h, z1); g.mat(L.STONE, warm(.8), 0, .18); g.q(-w, h, z0, w, h, z0, w, h, z1, -w, h, z1);
  g.mat(L.FABRIC, [.75, .12, .12], 0, .22); g.q(-1.5, Y0 + .03, z0, 1.5, Y0 + .03, z0, 1.5, Y0 + .03, z1 + 5, -1.5, Y0 + .03, z1 + 5);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = s * 5.6, z = -5 - i * 5.2; g.mat(L.MARBLE, warm(1), 0, .34); lathe(g, [[.95, Y0], [.95, Y0 + .7], [.62, Y0 + 1.1], [.58, 13], [.9, 13.8], [1.0, 14.4]], 12, { cx: x, cz: z }); g.at(x, 14.4, z - 2.6, PI / 2, () => bar(g, arc('pointed', 5.2, 10, .9), .7, -.4, .4)); g.mat(L.FLAT, [1.9, 1.3, .6], 0, .95); for (const e of [-.5, .5]) lathe(g, [[.09, 6.2], [.02, 6.75]], 5, { cx: x - s * .95, cz: z + e }); }
  g.at(0, Y0, z1 + 4, 0, () => { g.mat(L.MARBLE, warm(1.1), 0, .4); g.box(-3.6, 0, -2, 3.6, .5, 2.4); g.box(-2, .5, -.9, 2, 1.8, .9); g.mat(L.GOLD, 1.2, 0, .55); bar(g, circle2(2.4, 32, 0, 7.4), .35, -.2, .2, { closed: true }); for (let i = 0; i < 20; i++) { const a = TAU * i / 20, r = i % 2 ? 3.6 : 4.8; g.tri([Math.sin(a - .08) * 2.5, 7.4 + Math.cos(a - .08) * 2.5, 0], [Math.sin(a + .08) * 2.5, 7.4 + Math.cos(a + .08) * 2.5, 0], [Math.sin(a) * r, 7.4 + Math.cos(a) * r, 0]); } g.mat(L.FLAT, [1.9, 1.5, .9], 0, 1); disc3(g, 0, 7.4, 0, 1.6); });
}
const disc3 = (g, x, y, z, r) => polyV(g, circle2(r, 24, x, y), z);
/** 钟楼：三层收分 + 八角层 + 铜尖顶 */
function tower(g, s) {
  const { x: X, z: Z, h: h0 } = C.twr; g.at(s * X, 0, Z, 0, () => {
    const lv = [[Y0, 20.5, h0], [20.5, 37.5, h0 - .55], [37.5, 55, h0 - 1.1]];
    lv.forEach(([y0, y1, h], i) => {
      for (let f = 0; f < 4; f++) g.with(chain(RY(f * PI / 2), T(0, 0, h)), () => {
        const inner = (f === 0) ? 1 : 0;
        if (i === 0) { const front = f === 0; if (front) { g.mat(L.ASHLAR, ST, WTH); panel(g, -h, h, y0, y1, [{ x: 0, w: 6.2, y0, ys: 8.6, type: 'pointed', k: .9, n: 16, reveal: 2.2 }], {}); portal(g, { w0: 6.2, w1: 3.2, ys: 8.6, y0, z0: 0, z1: -2.2, n: 4, k: .9, door: true }); g.mat(L.STONE, 1.02, .1); archivolt(g, 0, y0, 8.6, 6.2, 'pointed', .9, [[0, 0], [0, .25], [.25, .4], [.55, .4], [.8, .15], [.8, 0]], { jambs: false }); gable(g, 8.2, 12.6, 5.4, { z: .1, th: .35, rose: 0, fin: 1.1 }); } else { g.mat(L.ASHLAR, ST, WTH); panel(g, -h, h, y0, y1, [{ x: 0, w: 3.2, y0: 8, ys: 13.5, type: 'pointed', n: 14 }], { reveal: .9 }); gothicWindow(g, 0, 8, 13.5, 3.2, { z: -.66, det: true, frame: .16 }); g.mat(L.STONE, ST, .1); archivolt(g, 0, 8, 13.5, 3.2, 'pointed', 1, [[0, 0], [0, .16], [.18, .26], [.4, .26], [.5, .1], [.5, 0]]); } }
        if (i === 1) { const ops = [-2.2, 2.2].map(x => ({ x, w: 2.7, y0: y0 + 2.4, ys: y0 + 10.6, type: 'pointed', n: 12 })); g.mat(L.ASHLAR, ST, WTH); panel(g, -h, h, y0, y1, ops, { reveal: .9 }); for (const o of ops) { gothicWindow(g, o.x, o.y0, o.ys, o.w, { z: -.66, det: true, frame: .16 }); g.mat(L.STONE, ST, .1); archivolt(g, o.x, o.y0, o.ys, o.w, 'pointed', 1, [[0, 0], [0, .16], [.18, .26], [.4, .26], [.5, .1], [.5, 0]]); } }
        if (i === 2) { const ops = [-2.35, 2.35].map(x => ({ x, w: 3.3, y0: y0 + 2, ys: y0 + 11.4, type: 'pointed', n: 14 })); g.mat(L.ASHLAR, ST, WTH); panel(g, -h, h, y0, y1, ops, { reveal: 1.5 }); for (const o of ops) { g.mat(L.STONE, ST, .1); archivolt(g, o.x, o.y0, o.ys, o.w, 'pointed', 1, [[0, -.1], [0, .2], [.22, .32], [.5, .32], [.62, .12], [.62, 0]]); bar(g, [[o.x, o.y0], [o.x, o.ys + 1.2]], .26, -1.1, -.75); bar(g, circle2(.62, 14, o.x, o.ys + 1.7), .2, -1.1, -.75, { closed: true }); g.det(() => { g.mat(L.TIMBER, .8); for (let j = 0; j < 5; j++) g.quad([o.x - o.w / 2, o.y0 + .3 + j * .75, -1.3], [o.x + o.w / 2, o.y0 + .3 + j * .75, -1.3], [o.x + o.w / 2, o.y0 + .02 + j * .75, -.85], [o.x - o.w / 2, o.y0 + .02 + j * .75, -.85]); }); } balustradeMini(g, ops, y0 + 2); }
        for (const e of [-1, 1]) { const bw = 1.25, bd = [1.7, 1.25, .8][i]; g.at(e * (h - bw), 0, 0, 0, () => { g.mat(L.ASHLAR, ST, .18); g.box(-bw, y0, -.1, bw, y1 - 2.2, bd, 43); g.quad([-bw, y1 - 2.2, bd], [bw, y1 - 2.2, bd], [bw, y1 - .5, .1], [-bw, y1 - .5, .1]); for (const q of [-1, 1]) g.tri([q * bw, y1 - 2.2, bd], [q * bw, y1 - 2.2, 0], [q * bw, y1 - .5, .1]); g.mat(L.STONE, ST, .15); if (i === 0) g.box(-bw - .25, y0, 0, bw + .25, y0 + 1.6, bd + .3, 47); g.det(() => { bar(g, openLine(bw * 1.2, y0 + 3, y1 - 5, 'pointed', 1, 8), .16, bd, bd + .16); }); }); }
      });
      const P = rectPath(-h, -h, h, h); if (i < 2) string(g, P, y1 - .45, .9); else cornice(g, P, y1 - .3, 1.7);
    });
    // 钟室：木梁与大钟
    g.mat(L.PAVING, .9, .2); g.q(-7, 39, 7, 7, 39, 7, 7, 39, -7, -7, 39, -7); g.mat(L.TIMBER, .9); beam(g, [-7, 51.4, 0], [7, 51.4, 0], .6, .6); beam(g, [0, 51.4, -7], [0, 51.4, 7], .5, .5); g.put('bell', 0, 46.2, 0, .3, 4.6); for (const [x, z] of [[-3.4, -3.4], [3.4, 3.4], [3.4, -3.4], [-3.4, 3.4]]) g.put('bell', x, 48.3, z, 0, 2.1);
    const yt = 56.5, H2 = h0 - .6; g.mat(L.PAVING, 1, .2); g.q(-H2, yt, H2, H2, yt, H2, H2, yt, -H2, -H2, yt, -H2); balustrade(g, rectPath(-H2 + .2, -H2 + .2, H2 - .2, H2 - .2, yt), { h: 1.4, closed: true, post: 3.5, gap: .42 }); for (const a of [-1, 1]) for (const b of [-1, 1]) pinnacle(g, a * (H2 - .4), yt - .1, b * (H2 - .4), 1.9, 12);
    // 八角层
    const r = 5.6; g.mat(L.ASHLAR, ST, WTH); for (let i = 0; i < 8; i++) { const a = i * PI / 4, w = 2 * r * Math.tan(PI / 8); g.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => { g.mat(L.ASHLAR, ST, WTH); panel(g, -w / 2, w / 2, yt, 66, [{ x: 0, w: 2, y0: yt + 1.6, ys: 62, type: 'pointed', n: 12 }], { reveal: .7 }); g.mat(L.STONE, ST, .1); archivolt(g, 0, yt + 1.6, 62, 2, 'pointed', 1, [[0, 0], [0, .15], [.15, .22], [.35, .1], [.35, 0]]); g.mat(L.IRON, .3); g.q(-1, yt + 1.6, -.7, 1, yt + 1.6, -.7, 1, 64, -.7, -1, 64, -.7); g.mat(L.STONE, ST, .1); lathe(g, [[.3, yt], [.3, yt + .5], [.2, yt + .8], [.2, 65], [.35, 65.6]], 8, { cx: w / 2 }); gable(g, w * .92, 65.6, 3.6, { z: .35, th: .4, fin: .7, crock: false }); }); }
    lathe(g, [[r + .1, 65.4], [r + .9, 66.1], [r + .9, 66.6], [r + .3, 66.8]], 8, { a0: PI / 8, a1: PI / 8 + TAU }); coneRoof(g, r - .1, 27, 66.8, 8, { a0: PI / 8, flat: true, over: .6, flare: .1, finial: 2.6, hipGold: true });
    for (let i = 0; i < 4; i++) g.with(chain(RY(i * PI / 2), T(0, 72.5, 3.7)), () => { g.mat(L.STONE, 1, .1); g.box(-.75, -.5, -1.6, .75, 1.6, .3, 39); g.mat(L.IRON, .3); polyV(g, openLine(.8, 0, 1.1, 'pointed', 1, 8), .32); gable(g, 1.7, 1.5, 1.7, { z: .35, th: .3, fin: .5, crock: false }); g.mat(L.COPPER, 1); for (const e of [-1, 1]) g.quad([e * .95, 1.4, .35], [0, 3.3, .35], [0, 3.3, -2.2], [e * .95, 1.4, -2.2]); });
  });
}
const balustradeMini = (g, ops, y) => { for (const o of ops) balustrade(g, [[o.x - o.w / 2 + .1, y, -.6], [o.x + o.w / 2 - .1, y, -.6]], { h: 1.15, post: 9, ends: false, gap: .36, w: .2 }); };

/** 五个穹顶与主尖塔 */
export function cathedralDomes() {
  const g = new Geo(), y0 = BT + .2, n = 20, r = rD;
  // 鼓座：基环 → 开窗层 → 檐部
  g.mat(L.ASHLAR, ST, WTH); lathe(g, [[r + 2.6, y0], [r + 2.6, y0 + 2.2], [r + 2.1, y0 + 2.6], [r + 2.1, y0 + 4.2]], 80); g.mat(L.STONE, ST, .2); lathe(g, [[r + 2.6, y0 + 1.6], [r + 3, y0 + 1.9], [r + 3, y0 + 2.3], [r + 2.1, y0 + 2.8]], 80); lathe(g, [[r + 2.1, y0 + 3.8], [r + 2.7, y0 + 4.4], [r + 2.7, y0 + 4.8], [r, y0 + 4.9]], 80); balustrade(g, circPath(r + 2.4, y0 + 4.85, 80), { closed: true, h: 1.25, post: 3.25, gap: .4 });
  const yw = y0 + 4.9, yh = yw + 15.4, da = TAU / n, wl = r * da;
  for (let i = 0; i < n; i++) g.with(RY(i * da), () => g.bend(bendCyl(r), () => {
    g.mat(L.ASHLAR, ST, WTH); panel(g, -wl / 2, wl / 2, yw, yh, [{ x: 0, w: 2.7, y0: yw + 2.2, ys: yw + 10.6, type: 'round', n: 14 }], { reveal: 1.0, maxW: 1.2 }); g.mat(L.STONE, 1.03, .08); archivolt(g, 0, yw + 2.2, yw + 10.6, 2.7, 'round', 1, [[0, -.1], [0, .22], [.2, .34], [.45, .34], [.58, .14], [.58, 0]]); gothicWindow(g, 0, yw + 2.2, yw + 10.6, 2.7, { type: 'round', z: -.78, lights: 2, glow: .16, det: true, frame: .16 }); g.mat(L.STONE, 1, .1); g.box(-1.75, yw + 1.8, 0, 1.75, yw + 2.2, .5);
    for (const s of [-1, 1]) column(g, wl / 2 + s * .52, yw, 1.15, 14.2, .40, { seg: 10 }); g.mat(L.ASHLAR, ST, WTH); g.box(wl / 2 - 1.05, yw, 0, wl / 2 + 1.05, yw + 14.4, .55, 35);
    g.mat(L.STONE, 1.02, .1); g.box(wl / 2 - 1.15, yw + 14.2, 0, wl / 2 + 1.15, yw + 15.2, 1.7);
  }));
  g.mat(L.STONE, ST, .15); lathe(g, [[r, yh - .4], [r + 1.5, yh], [r + 1.5, yh + .5], [r + 2.2, yh + 1.1], [r + 2.2, yh + 1.7], [r + .6, yh + 1.9]], 80); dentils(g, circPath(r + .8, yh + .35, 80), { w: .3, h: .42, d: 1.0, gap: .62 }); balustrade(g, circPath(r + 1.75, yh + 1.8, 80), { closed: true, h: 1.2, post: 5.65, gap: .42 });
  for (let i = 0; i < n; i++) { const a = da * (i + .5); g.at(Math.sin(a) * (r + 1.75), yh + 1.8, Math.cos(a) * (r + 1.75), a, () => pinnacle(g, 0, 1.2, 0, .75, 4.2)); }
  // 主穹顶
  const yd = yh + 1.9, R = r + .4, HD = 23.5; g.mat(L.STONE, ST, .1); lathe(g, [[R + .5, yd - .1], [R + .5, yd + 1.0], [R + .05, yd + 1.3]], 80); const top = dome(g, R, HD, yd + 1.2, { seg: 100, rows: 30, ribs: n, ribW: 1.0, ribD: .62, r0: 3.9, a0: da / 2, layer: L.DOME });
  g.mat(L.GOLD, 1); lathe(g, [[R + .12, yd + 1.2], [R + .42, yd + 1.5], [R + .3, yd + 1.95], [R - .02, yd + 2.1]], 80);
  const rho = (R * R + HD * HD) / (2 * R); for (let i = 0; i < n; i += 2) { const a = da * i, h = 6.4, e = Math.asin(h / rho), rr = R - rho + rho * Math.cos(e); g.at(Math.sin(a) * rr, yd + 1.2 + h * 1.0, Math.cos(a) * rr, a, () => { g.mat(L.STONE, 1.02, .1); g.box(-.95, -1.1, -1.8, .95, 1.4, .75, 39); g.mat(L.GOLD, 1); archivolt(g, 0, -.5, .7, 1.1, 'round', 1, [[0, .7], [0, .95], [.18, 1.0], [.25, .7]]); g.mat(L.IRON, .28); polyV(g, openLine(1.1, -.5, .7, 'round', 1, 8), .78); g.mat(L.COPPER, 1); g.with(RX(PI / 2), () => {}); for (const q of [-1, 1]) g.quad([q * 1.15, 1.3, .95], [0, 2.5, .95], [0, 2.5, -2.8], [q * 1.15, 1.3, -2.0]); g.mat(L.STONE, 1, .1); g.tri([-1.0, 1.35, .8], [1.0, 1.35, .8], [0, 2.35, .8]); finialG(g, 0, 2.4, .7, .55); }); }
  // 尖塔：三层楼阁
  const tier = (y, r, h, m, col) => {
    g.mat(L.STONE, ST, .1); lathe(g, [[r + .9, y], [r + .9, y + .5], [r + .5, y + .8], [r + .5, y + 1.0], [0, y + 1.0]], 24); balustrade(g, circPath(r + .55, y + 1, 24), { closed: true, h: 1.0, post: 1.6, gap: .3, w: .2 });
    const ys = y + 1, w = 2 * r * Math.sin(PI / m), ap = r * Math.cos(PI / m); for (let i = 0; i < m; i++) { const a = TAU * i / m; g.at(Math.sin(a) * ap * .82, 0, Math.cos(a) * ap * .82, a, () => { const ww = w * .82; g.mat(L.ASHLAR, 1.02, .08); panel(g, -ww / 2, ww / 2, ys, y + h, [{ x: 0, w: ww * .62, y0: ys, ys: y + h - ww * .9, type: 'pointed', n: 10 }], { reveal: .35 }); g.mat(L.STONE, 1.03, .06); archivolt(g, 0, ys, y + h - ww * .9, ww * .62, 'pointed', 1, [[0, 0], [0, .1], [.08, .15], [.16, .1], [.16, 0]]); gable(g, ww * .98, y + h - .1, ww * .85, { z: .25, th: .3, fin: .42, crock: false }); }); const b = a + PI / m; column(g, Math.sin(b) * r, ys, Math.cos(b) * r, h - 1.1, col, { seg: 8, gold: true }); }
    g.mat(L.STONE, ST, .12); lathe(g, [[r * .8, y + h - .2], [r + .55, y + h + .15], [r + .55, y + h + .55], [r * .7, y + h + .8]], 24); for (let i = 0; i < m; i++) { const b = TAU * (i + .5) / m; pinnacle(g, Math.sin(b) * (r + .1), y + h + .5, Math.cos(b) * (r + .1), r * .15, r * 1.05, { ry: b }); } g.mat(L.GOLD, 1); lathe(g, [[r + .56, y + h + .2], [r + .64, y + h + .35], [r + .56, y + h + .5]], 24);
  };
  const y1 = top - .3; tier(y1, 4.9, 12.5, 8, .28); tier(y1 + 13.2, 3.7, 11, 8, .22); tier(y1 + 24.8, 2.7, 9.6, 8, .17);
  const ys = y1 + 35; g.mat(L.COPPER, 1.02, .08); const spH = 27; lathe(g, [[2.35, ys], [1.9, ys + 2.5], [.34, ys + spH]], 8, { a0: PI / 8, a1: PI / 8 + TAU, crease: .01, rRef: 1.6 }); g.mat(L.GOLD, 1); for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4, P = [[2.38, ys], [1.93, ys + 2.5], [.36, ys + spH]].map(p => [Math.sin(a) * p[0], p[1], Math.cos(a) * p[0]]); tube(g, P, .11, 5); g.det(() => { for (let j = 1; j < 11; j++) { const f = j / 11, rr = lerp(1.93, .36, f), yy = lerp(ys + 2.5, ys + spH, f); g.at(Math.sin(a) * (rr + .08), yy, Math.cos(a) * (rr + .08), a, () => { g.quad([-.12, 0, 0], [.12, 0, 0], [.16, .3, .3], [-.16, .3, .3]); }); } }); }
  for (const f of [.3, .62]) { const rr = lerp(1.93, .36, f), yy = lerp(ys + 2.5, ys + spH, f); lathe(g, [[rr, yy - .15], [rr + .28, yy], [rr, yy + .15]], 16); }
  // 塔顶托座：金色花萼托住悬浮的水晶球
  const yc = ys + spH; g.mat(L.GOLD, 1); lathe(g, [[.36, yc - .2], [.9, yc + .3], [.95, yc + .7], [.4, yc + 1.1], [.45, yc + 1.5], [1.35, yc + 2.0], [1.4, yc + 2.3], [.3, yc + 2.4]], 20); for (let i = 0; i < 8; i++) { const a = i * PI / 4; tube(g, [[1.1, 2.0], [2.5, 2.7], [3.5, 4.1], [3.7, 5.7], [3.3, 6.9], [3.0, 7.3]].map(p => [Math.sin(a) * p[0], yc + p[1], Math.cos(a) * p[0]]), t => .24 * (1 - t * .72), 6); }
  g.data.orb = yc + 9.6;
  // 四个小穹顶
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.at(sx * 20.6, y0, sz * 20.6, 0, () => {
    const q = 5.1, m = 10, db = TAU / m, w = q * db; g.mat(L.ASHLAR, ST, WTH); lathe(g, [[q + .8, 0], [q + .8, 1.2], [q + .1, 1.7]], 40); for (let i = 0; i < m; i++) g.with(RY(i * db), () => g.bend(bendCyl(q), () => { g.mat(L.ASHLAR, ST, WTH); panel(g, -w / 2, w / 2, 1.6, 9, [{ x: 0, w: 1.45, y0: 2.6, ys: 6.6, type: 'round', n: 10 }], { reveal: .5, maxW: .9 }); gothicWindow(g, 0, 2.6, 6.6, 1.45, { type: 'round', z: -.36, lights: 1, det: true, frame: .1 }); g.mat(L.STONE, 1.02, .08); archivolt(g, 0, 2.6, 6.6, 1.45, 'round', 1, [[0, 0], [0, .14], [.12, .2], [.3, .1], [.3, 0]]); column(g, w / 2, 1.6, .28, 7.2, .24, { seg: 8 }); }));
    cornice(g, circPath(q + .1, 0, 40), 8.7, 1.1); const t = dome(g, q + .15, 6.9, 9.8, { seg: 48, rows: 14, ribs: m, ribW: .42, ribD: .26, r0: 1.15, a0: db / 2 }); g.mat(L.STONE, 1, .1); lathe(g, [[1.5, t - .1], [1.5, t + .4], [1.05, t + .5]], 12); for (let i = 0; i < 6; i++) { const a = i * PI / 3; column(g, Math.sin(a) * .95, t + .4, Math.cos(a) * .95, 2.3, .13, { seg: 6 }); } g.mat(L.STONE, 1, .1); lathe(g, [[.8, t + 2.6], [1.35, t + 2.75], [1.35, t + 3], [1.0, t + 3.1]], 12); dome(g, 1.1, 1.5, t + 3.05, { seg: 16, rows: 6, ribs: 0, ribMat: L.GOLD, layer: L.GOLD }); finialG(g, 0, t + 4.4, 0, 1.0);
  });
  return { ...g.finish('cathDomes'), frame: 'cath' };
}
