// 底座、码头、岸壁、台阶、滑道、防波堤与海床
import * as THREE from 'three';
import { Batch, K, F } from '../core/build.js';
import { Rng, fbm, smooth, lerp } from '../core/util.js';
import { H, QY, BED, BOT, QX, LX, FZ, SLIP, slipY, STEPS, PLAT, BW, LH } from '../layout.js';
import { prismXY, cap, tyre, coil } from './kit.js';
import { A } from '../core/atlas.js';
import { LAY } from '../render/pipeline.js';

export function bedY(x, z) {
  let y = BED + (fbm(x * .16 + 9, z * .16 + 4, 4) - .5) * 1.1; y += smooth(5, 0, Math.hypot(x - 22.5, z - 22.5)) * .9; y += smooth(3.5, 0, Math.abs(z + 16)) * smooth(-11, -8, x) * smooth(11, 7, x) * .7; y += smooth(-6, -11, x) * smooth(-13, -16, z) * 1.6; return y;
}
const R = new Rng(11); const greys = [0xccd4d1, 0xc3ccca, 0xd3d9d5, 0xbec8c6, 0xc9cfc9];

// 混凝土砌块岸壁：a→b 为走向，n 为朝外法线
function blockWall(b, a, c, n, yTop, yBot, depth = .55, skip) {
  const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); const ry = Math.atan2(-dz, dx); let y = yTop, row = 0;
  while (y > yBot + .05) {
    const h = Math.min(.80 + (row % 2) * .08, y - yBot); let s = row % 2 ? -.9 : 0;
    while (s < L) { const w = 1.65 + R.r(.5); const s0 = Math.max(0, s), s1 = Math.min(L, s + w); if (s1 - s0 > .12) { const m = (s0 + s1) / 2; if (!skip || !skip(m, y - h / 2)) { const out = R.s(.028) - .028; const x = a[0] + dx / L * m - n[0] * (depth / 2 - out), z = a[1] + dz / L * m - n[1] * (depth / 2 - out); b.push().T(x, y - h, z).RY(ry); b.box(0, 0, 0, s1 - s0 - .025, h - .025, depth, { c: R.pick(greys), k: K.WALL, b: .045 }); b.pop(); } } s += w; }
    y -= h; row++;
  }
}
export function ladder(b, x, z, n, yT, yB) { // 锈蚀铁梯
  const t = [-n[1], n[0]]; const o = .12; const P = (s, y, k = o) => [x + n[0] * k + t[0] * s, y, z + n[1] * k + t[1] * s]; const c = 0x9a6a50;
  b.group(() => { for (const s of [-.23, .23]) { b.tube([P(s, yB), P(s, yT + .0), P(s, yT + .42, .10), P(s, yT + .55, -.10), P(s, yT + .02, -.32)], .028, { seg: 7, smooth: 26, c, k: K.RUST, p: .9 }); } for (let y = yB + .12; y < yT + .1; y += .29) b.rod(P(-.23, y), P(.23, y), .021, { c, k: K.RUST, p: .95, seg: 7 }); for (let y = yT - .5; y > yB; y -= 1.2) for (const s of [-.23, .23]) b.rod(P(s, y, o), P(s, y, -.05), .022, { c, k: K.RUST, p: 1 }); });
}
export function wallRing(b, x, y, z, n) { const ax = Math.abs(n[0]) > .5; b.group(() => { ax ? b.box(x + n[0] * .02, y + .04, z, .05, .24, .24, { c: 0x8c6350, k: K.RUST, p: .9 }) : b.box(x, y + .04, z + n[1] * .02, .24, .24, .05, { c: 0x8c6350, k: K.RUST, p: .9 }); b.torus(x + n[0] * .10, y - .02, z + n[1] * .10, .15, .028, { axis: ax ? 'x' : 'z', seg: 22, c: 0x7f5a4a, k: K.RUST, p: .8 }); b.torus(x + n[0] * .07, y + .14, z + n[1] * .07, .05, .025, { axis: ax ? 'z' : 'x', c: 0x7f5a4a, k: K.RUST, p: .8, seg: 12 }); }); }

export function tetrapod(b, x, y, z, s, rx, ry, rz) {
  const c = R.pick([0xd2d8d5, 0xc9d1ce, 0xdadfdb, 0xc4cdca]); b.push().T(x, y, z).RY(ry).RX(rx).RZ(rz).S(s); const g = R.i(200) + 5, M0 = b.m.clone();
  const dirs = [[0, 1, 0], [.943, -.333, 0], [-.471, -.333, .816], [-.471, -.333, -.816]];
  b.group(() => { b.sph(0, 0, 0, .47, { seg: 20, c, k: K.WALL }); for (const d of dirs) { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d)); b.push(); b.m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)); b.lathe([[.47, .0], [.335, .92], [.30, .98], [.25, 1.0], [0, 1.0]], { seg: 32, c, k: K.WALL }); b.pop(); } }); b.pop(); return M0;
}

export function buildGround(W) {
  const b = W.s;
  // —— 底座 ——
  b.box(0, BOT - 1.35, 0, 49.6, .55, 49.6, { c: 0xe9eeea, b: .10, k: K.PLAIN }); b.box(0, BOT - .82, 0, 48.9, .30, 48.9, { c: 0xc7a983, b: .05, k: K.WOOD, p: .2 }); b.box(0, BOT - .54, 0, 48.4, .54, 48.4, { c: 0xe3e9e6, b: .04 });
  b.group(() => { b.box(0, BOT - 1.27, 24.80, 4.6, .39, .04, { c: 0xd9b369, k: K.GLOSS, b: .02 }); b.decal(0, BOT - 1.075, 24.825, 4.35, .335 * 2.6 / 2.6, A.brass, {}); for (const s of [-1, 1]) b.sph(s * 2.22, BOT - 1.075, 24.82, .028, { c: 0xb98f45, k: K.GLOSS, seg: 10 }); });
  // 海床（高度场 + 四面剖面裙边）
  { const N = 120, pos = [], idx = [], S = 2 * H / N; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = -H + i * S, z = -H + j * S; pos.push(x, bedY(x, z), z); if (i < N && j < N) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } } b.tri(pos, idx, { c: 0xe6dcbc, k: K.BED });
    for (const [ax, sg] of [['z', 1], ['z', -1], ['x', 1], ['x', -1]]) { const p = [], n = [], ix = []; for (let i = 0; i <= N; i++) { const t = -H + i * S; const x = ax === 'z' ? t : sg * H, z = ax === 'z' ? sg * H : t; const top = bedY(x, z); p.push(x, BOT, z, x, top, z); for (let k = 0; k < 2; k++) n.push(ax === 'x' ? sg : 0, 0, ax === 'z' ? sg : 0); if (i < N) { const a = i * 2; const f = (ax === 'z') === (sg > 0); f ? ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } b.raw(p, n, null, ix, { c: 0xffffff, k: K.STRATA }); } }
  // —— 码头主体 ——
  const zN = -14.3; const out = .07;
  const body = [[-H, zN], [LX, zN], [LX, FZ], [QX, FZ], [QX, STEPS.z0], [STEPS.x0, STEPS.z0], [STEPS.x0, STEPS.z1], [QX, STEPS.z1], [QX, SLIP.z0], [SLIP.x0, SLIP.z0], [SLIP.x0, H - .02], [-H + .02, H - .02], [-H + .02, zN]];
  const inset = [[-H + .06, zN], [LX - .10, zN], [LX - .10, FZ + .10], [QX - .10, FZ + .10], [QX - .10, STEPS.z0], [STEPS.x0, STEPS.z0], [STEPS.x0, STEPS.z1], [QX - .10, STEPS.z1], [QX - .10, SLIP.z0], [SLIP.x0, SLIP.z0], [SLIP.x0, H - .08], [-H + .06, H - .08]];
  b.prism(inset, -4.9, QY - .30, { c: 0xb4bfbd, k: K.WALL });
  const cop = [[-H, zN], [LX + out, zN], [LX + out, FZ - out], [QX + out, FZ - out], [QX + out, STEPS.z0], [STEPS.x0, STEPS.z0], [STEPS.x0, STEPS.z1], [QX + out, STEPS.z1], [QX + out, SLIP.z0], [SLIP.x0, SLIP.z0], [SLIP.x0, H], [-H, H]];
  b.prism(cop, QY - .30, QY - .004, { c: 0xd5dcd9, k: K.CONC }); cap(b, cop, QY, { c: 0xd8dedb, k: K.GROUND, f: F.NOLINE });
  // 岸壁砌块
  blockWall(b, [LX, FZ], [LX, zN], [1, 0], QY - .31, -4.9); blockWall(b, [LX, FZ], [QX, FZ], [0, -1], QY - .31, -4.9);
  blockWall(b, [QX, FZ], [QX, SLIP.z0], [1, 0], QY - .31, -4.9, .5, (m, y) => { const z = FZ + m; return z > PLAT.z0 - .3 && z < PLAT.z1 + .3; });
  blockWall(b, [-H, H], [SLIP.x0, H], [0, 1], QY - .31, -4.55, .5); blockWall(b, [-H, H], [-H, -9.0], [-1, 0], QY - .31, -4.55, .5);
  W.landPoly(body, .0);
  // —— 台阶与上下船平台 ——
  const n = 5, dh = (QY - PLAT.y) / n, tr = (QX - STEPS.x0) / n; for (let i = 0; i < n; i++) { const x = STEPS.x0 + tr * (i + .5); const y = QY - dh * (i + 1) + .0; if (i < n) { b.box(x, -1, (STEPS.z0 + STEPS.z1) / 2, tr + .02, y + 1 + (i === n - 1 ? .001 : 0), STEPS.z1 - STEPS.z0 - .01, { c: 0xd3dad7, k: K.CONC, b: .03 }); b.box(x + tr / 2 - .05, y - .002, (STEPS.z0 + STEPS.z1) / 2, .07, .012, STEPS.z1 - STEPS.z0 - .3, { c: 0xe9c863, b: .004, k: K.RUST, p: .28 }); } }
  const pw = PLAT; b.prism([[QX - .2, pw.z0], [pw.x1 - .1, pw.z0], [pw.x1 - .1, pw.z1], [QX - .2, pw.z1]], -4.9, pw.y - .26, { c: 0xb9c4c1, k: K.WALL }); b.box((QX + pw.x1) / 2, pw.y - .26, (pw.z0 + pw.z1) / 2, pw.x1 - QX, .26, pw.z1 - pw.z0, { c: 0xd3dad7, k: K.CONC, b: .04 });
  blockWall(b, [pw.x1, pw.z0], [pw.x1, pw.z1], [1, 0], pw.y - .27, -4.9, .4); blockWall(b, [QX, pw.z0], [pw.x1, pw.z0], [0, -1], pw.y - .27, -4.9, .4); blockWall(b, [QX, pw.z1], [pw.x1, pw.z1], [0, 1], pw.y - .27, -4.9, .4); W.landPoly([[QX - .1, pw.z0], [pw.x1, pw.z0], [pw.x1, pw.z1], [QX - .1, pw.z1]], .05);
  for (let i = 0; i < 4; i++) { const y = pw.y - .24 * (i + 1); b.box(10.0, y - 1.4, pw.z1 + .24 + i * .46, 1.8, 1.4, .48, { c: 0xc6d0cc, k: K.WALL, b: .03 }); } W.landPoly([[9.1, 16.6], [10.9, 16.6], [10.9, 17.6], [9.1, 17.6]], .05);
  for (const z of [10.2, 15.6]) { b.box(pw.x1 - .16, pw.y, z, .26, .20, 1.6, { c: 0xffffff, k: K.HAZ, b: .03 }); }
  // —— 滑道 ——
  { const s = SLIP; const yy = -4.9; prismXY(b, [[s.x0 - .2, yy], [s.x1, yy], [s.x1, s.y1], [s.x0, s.y0], [s.x0 - .2, s.y0]], s.z0, s.z1 + .02, { c: 0xccd4d1, k: K.WALL }); const a = Math.atan2(s.y1 - s.y0, s.x1 - s.x0), L = Math.hypot(s.y1 - s.y0, s.x1 - s.x0);
    b.push().T(s.x0, s.y0, (s.z0 + s.z1) / 2).RZ(a); for (let i = 0; i < 40; i++) { const x = .5 + i * .36; if (x < L - .2) b.box(x, -.03, 0, .07, .05, s.z1 - s.z0 - .5, { c: 0xb6c0bd, k: K.CONC, b: .015, f: F.THIN }); } for (const z of [-1.0, 1.0]) b.box(L / 2 - .3, -.02, z, L - 1.2, .07, .22, { c: 0xa98c6c, k: K.WOOD, p: .2, b: .02 }); for (let i = 0; i < 9; i++) b.box(1.3 + i * 1.45, -.02, 0, .20, .13, 2.9, { c: i % 3 ? 0x9c8063 : 0xb09473, k: K.WOOD, p: .8, b: .03 }); b.pop();
    b.box((s.x0 + 8.9) / 2, 0, s.z0 + .09, 7.4, QY + .0, .18, { c: 0xc6cfcb, k: K.WALL, b: .03 }); W.landPoly([[1.5, 18.8], [6.6, 18.8], [6.6, 24], [1.5, 24]], .10); }
  // —— 防波堤 ——
  { const z0 = BW.z - BW.w / 2, z1 = BW.z + BW.w / 2; b.prism([[LX - 1.5, z0 + .1], [LH.x, z0 + .1], [LH.x, z1 - .1], [LX - 1.5, z1 - .1]], -4.9, BW.y - .24, { c: 0xb9c4c1, k: K.WALL }); blockWall(b, [LX, z1], [LH.x - 1.6, z1], [0, 1], BW.y - .24, -4.9, .45); blockWall(b, [LX, z0], [LH.x - 1.6, z0], [0, -1], BW.y - .24, -4.9, .45);
    b.box((LX + LH.x) / 2 - .1, BW.y - .24, BW.z, LH.x - LX + .2, .24, BW.w + .12, { c: 0xd3dad6, k: K.CONC, b: .04 }); for (let i = 0; i < 8; i++) { const x = LX + 1 + i * 1.86; if (x < LH.x - 2) b.box(x, BW.y, z0 + .28, 1.82, .86 + R.s(.02), .42, { c: R.pick(greys), k: K.CONC, b: .05 }); }
    b.cyl(LH.x, -4.9, LH.z, 2.95, 2.75, 4.9 + BW.y - .22, { seg: 40, c: 0xbec8c5, k: K.WALL }); b.lathe([[0, 0]], {}); b.push().T(LH.x, 0, LH.z).lathe([[2.75, BW.y - .24], [2.86, BW.y - .22], [2.86, BW.y - .018], [2.80, BW.y + .012], [0, BW.y + .012]], { seg: 44, c: 0xd3dad6, k: K.CONC }); b.pop(); W.landPoly([[LX - 1, z0], [LH.x, z0], [LH.x, z1], [LX - 1, z1]], .35); W.landCircle(LH.x, LH.z, 2.9, .4);
    // 与左堤岸之间的一级台阶
    b.box(LX - 1.2, QY, BW.z, 1.3, .22, 3.0, { c: 0xcfd7d3, k: K.CONC }); }
  // —— 护轮坎（黄黑警示）——
  const curb = (x, z, l, ax) => ax === 'x' ? b.box(x, QY, z, l, .24, .24, { k: K.HAZ, b: .045 }) : b.box(x, QY, z, .24, .24, l, { k: K.HAZ, b: .045 });
  for (let x = LX + 1.5; x < QX - .8; x += 2.02) curb(x, FZ + .16, 1.8, 'x'); for (let z = FZ - .8; z > -13.2; z -= 2.02) if (z > -9.6) curb(LX - .16, z, 1.8, 'z'); for (const z of [8.5, 10.5, 12.45]) curb(QX - .16, z, 1.8, 'z'); curb(QX - .16, 17.6, 1.7, 'z'); for (let x = 2.7; x < 9; x += 2.02) curb(x, SLIP.z0 - .16, 1.8, 'x');
  // 铁梯与系船环
  ladder(b, LX, 3.9, [1, 0], QY, -2.6); ladder(b, LX, -6.6, [1, 0], QY, -2.6); ladder(b, 2.2, FZ, [0, -1], QY, -2.6); ladder(b, PLAT.x1, 12.9, [1, 0], PLAT.y, -2.8); ladder(b, -9.0, H, [0, 1], QY - .02, -3.2);
  for (const z of [5.4, 1.4, -2.2, -8.6]) wallRing(b, LX, .95, z, [1, 0]); for (const x of [-7.4, -2.5, 5.4]) wallRing(b, x, .95, FZ, [0, -1]); for (const z of [10.2, 15.6]) wallRing(b, PLAT.x1, .05, z, [1, 0]); for (const x of [-19.5, -13.2, -4.2]) wallRing(b, x, .95, H, [0, 1]);
  // 水洼
  for (const p of [[4.2, 13.1, 2.2, 1.05, .12], [6.9, 19.0, .01, .01, 0], [1.4, 9.6, 1.35, .7, -.15], [-4.3, 9.9, 2.0, .75, .1], [-8.2, 13.0, 1.0, 1.35, .3], [-12.6, 5.6, .85, 1.6, .1], [-12.6, -3.6, .8, 1.5, -.1], [-2.2, 15.2, 1.45, .8, .35], [-11.7, 18.3, 1.5, .7, 0], [-16.8, 5.3, 1.7, .7, .1], [-5.6, 21.6, 1.6, .7, .1], [-19.4, 20.8, 1.7, .9, -.2], [6.7, 10.6, .7, .6, 0]]) W.puddle(...p);

  // —— 消波块 ——
  const tp = []; const T = (x, z, y, s) => { const M = tetrapod(b, x, y, z, s, R.s(.5), R.r(6.28), R.s(.5)); tp.push([x, y, z, s, M]); if (y > -1.4) W.landCircle(x, z, .60 * s, z < -14 ? .9 : .55); };
  for (const [x, z, y, s] of [[22.6, 22.5, -3.0, 1.15], [20.4, 22.7, -3.2, 1.1], [22.7, 20.3, -3.1, 1.12], [18.4, 22.8, -3.4, 1.05], [22.8, 18.2, -3.3, 1.05], [20.5, 20.4, -3.2, 1.1], [21.7, 21.8, -1.35, 1.12], [22.7, 19.4, -1.5, 1.05], [19.6, 21.9, -1.6, 1.05], [21.0, 19.9, -1.55, 1.0], [22.6, 22.7, .15, 1.05], [21.0, 21.1, .1, 1.05], [22.4, 20.5, .05, .98], [20.3, 22.5, -.05, .98], [22.0, 21.9, 1.35, .95]]) T(x, z, y, s);
  for (let i = 0; i < 9; i++) { const x = -8.2 + i * 1.78; T(x, -16.0 + R.s(.2), -2.9 + R.s(.2), 1.1); if (i < 8) T(x + .8, -15.5 + R.s(.18), -1.1 + R.s(.15), 1.05); T(x + .3, -15.25 + R.s(.12), .45 + R.s(.12), .92); } for (const [x, z, y] of [[8.6, -15.3, -2.4], [10.0, -13.7, -2.6], [9.4, -14.6, -.7], [8.0, -15.6, -.3], [10.1, -12.2, -2.5]]) T(x, z, y, 1.0);
  W.tetra = tp;
}
// 海床陈设与附着生物
export function buildSeabed(W) {
  const b = W.s, R = new Rng(23); const onLand = (x, z) => (x < LX + .5 && z > -15) || (z > FZ - .5 && x < QX + .4) || (x < 13 && z > 8.8 && z < 18.6) || (z > 18.5 && x < 15.5) || (Math.abs(z - BW.z) < 2.1 && x < 9.2) || Math.hypot(x - LH.x, z - LH.z) < 3.1 || (x < -9 && z < -13);
  // 碎石
  const rk = new Batch(); { const pos = [], idx = []; const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position; const map = new Map(); for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!map.has(k)) { map.set(k, pos.length / 3); const s = .80 + .35 * R.next(); pos.push(p.getX(i) * s, p.getY(i) * s * .72, p.getZ(i) * s); } idx.push(map.get(k)); } rk.tri(pos, idx, { c: 0xffffff, k: K.CONC, flat: true }); }
  const rocks = []; for (let i = 0; i < 520; i++) { const x = R.s(23.6), z = R.s(23.6); if (onLand(x, z)) continue; const e = Math.max(Math.abs(x), Math.abs(z)) > 19; const s = R.chance(.12) ? R.r(.35, .85) : R.r(.07, .28); if (Math.max(Math.abs(x), Math.abs(z)) + s > 23.9) continue; const t = R.r(.62, .92); rocks.push({ p: [x, bedY(x, z) + s * .18, z], r: [R.s(.4), R.r(6), R.s(.4)], s: [s * R.r(.8, 1.3), s, s * R.r(.8, 1.2)], c: [t * R.r(.92, 1), t, t * R.r(.94, 1.0)] }); if (e && R.chance(.5)) { const s2 = s * .5; rocks.push({ p: [Math.min(23.7, x + s), bedY(x, z) + s2 * .2, Math.min(23.7, z + s * .6)], r: [0, R.r(6), 0], s: s2, c: [t, t * .98, t * .92] }); } }
  W.inst(rk, rocks);
  // 贝壳、海星
  for (let i = 0; i < 26; i++) { const x = R.chance(.5) ? R.r(18, 23.4) : R.r(-8, 23), z = R.r(-23, 17); if (onLand(x, z)) continue; const y = bedY(x, z) + .02; if (i % 3 === 0) { b.group(() => { for (let k = 0; k < 5; k++) { const a = k * 1.2566 + i; b.rod([x, y + .03, z], [x + Math.cos(a) * .24, y + .015, z + Math.sin(a) * .24], .062, { r1: .018, c: 0xe8916c, seg: 7 }); } }); } else b.sph(x, y, z, .10, { sy: .45, c: R.pick([0xf7eee0, 0xf0cdbd, 0xe4d9c4]), seg: 10 }); }
  // 旧轮胎、锚与锚链（靠近右侧剖面，从外侧看得到）
  b.at(21.4, bedY(21.4, 8.6) + .16, 8.6, () => tyre(b, 0, 0, 0, .62, .20, 'y'), .3, .22, .08); b.at(20.2, bedY(20.2, 7.4) + .42, 7.4, () => tyre(b, 0, 0, 0, .55, .18, 'y'), 1.1, .9, .1); b.at(12.2, bedY(12.2, -21.5) + .15, -21.5, () => tyre(b, 0, 0, 0, .55, .18, 'y'), .3, -.2, .08);
  const chain = (pts, s = 1) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); const L = c.getLength(), n = Math.floor(L / (.20 * s)); for (let i = 0; i < n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n); b.push().T(p.x, p.y, p.z); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), t); b.m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)); b.RX(i % 2 ? Math.PI / 2 : .2).S(1.45, 1, 1); b.torus(0, 0, 0, .085 * s, .028 * s, { axis: 'y', seg: 12, rs: 6, c: i % 5 ? 0x7d6256 : 0x946a52, k: K.RUST, p: .85 }); b.pop(); } };
  const by = (x, z, h = .06) => [x, bedY(x, z) + h, z]; const anchor = (x, z, ry) => { b.push().T(x, bedY(x, z) + .16, z).RY(ry).RZ(1.32); b.group(() => { const o = { c: 0x745a50, k: K.RUST, p: .8 }; b.rod([0, -.75, 0], [0, .75, 0], .065, o); b.torus(0, .87, 0, .12, .035, { axis: 'z', ...o }); b.rod([0, .55, -.42], [0, .55, .42], .042, o); b.torus(0, -.22, 0, .58, .072, { axis: 'z', a0: Math.PI + .35, arc: Math.PI - .7, seg: 18, ...o }); for (const s of [-1, 1]) b.push().T(s * .54, -.42, 0).RZ(s * .62).box(0, 0, 0, .20, .30, .05, o).pop(); }); b.pop(); };
  anchor(20.9, 5.2, .7); chain([by(20.4, 6.0), by(18.9, 6.8), by(18.2, 5.2), by(20.0, 3.2), by(21.6, 2.4), [22.4, -2.2, 1.6], [22.5, -.4, 1.0]]); anchor(17.6, -20.8, 2.2); chain([by(17.0, -20.1), by(15.2, -19.0), by(14.6, -17.4), by(16.0, -16.6), [16.5, -2.2, -16.1], [16.6, -.4, -15.9]]); chain([by(7.0, -2.5), by(4.6, -4.4), by(2.0, -6.4), [1.0, -2, -7.9], [.8, -.4, -8.2]]); chain([by(20.4, 15.2), by(19.4, 14.2), [18.8, -2.2, 13.6], [18.6, -.3, 13.4]]);
  // 蟹笼、玻璃瓶
  b.at(18.8, bedY(18.8, 13.6), 13.6, () => { b.group(() => { const o = { c: 0x7c8f86, k: K.RUST, p: .4, seg: 6 }; for (const y of [0, .42]) b.torus(0, y + .03, 0, .5, .022, { ...o, seg: 26 }); for (let i = 0; i < 8; i++) { const a = i * .785; b.rod([Math.cos(a) * .5, .02, Math.sin(a) * .5], [Math.cos(a) * .5, .45, Math.sin(a) * .5], .016, o); } }); W.d.push().T(18.8, bedY(18.8, 13.6), 13.6); W.d.cyl(0, .03, 0, .49, .49, .42, { open: true, c: 0x6f9d8e, k: K.NET, seg: 24, uvs: 1 }); W.d.pop(); });
  b.at(22.3, bedY(22.3, 5.2) + .07, 5.2, () => b.lathe([[0, 0], [.07, 0], [.07, .24], [.028, .31], [.028, .40], [0, .40]], { c: 0x8fd0b4, k: K.GLOSS, seg: 14 }), .4, 1.45); b.at(14.8, bedY(14.8, -3) + .06, -3, () => b.lathe([[0, 0], [.07, 0], [.07, .24], [.028, .31], [.028, .40], [0, .40]], { c: 0xb7885a, k: K.GLOSS, seg: 14 }), 1.4, -1.45);
  // 海草丛
  const gr = new Batch(); for (let k = 0; k < 9; k++) { const a = R.r(6.28), r = R.r(.18), h = R.r(.6, 1.25), lean = R.s(.22), wd = R.r(.035, .06); const rows = []; for (let i = 0; i <= 7; i++) { const t = i / 7, w = wd * (1 - t * t * .9); const x = Math.cos(a) * r + lean * t * t, z = Math.sin(a) * r + R.s(.01) + lean * .4 * t; rows.push([[x - w * Math.sin(a), h * t, z + w * Math.cos(a)], [x + w * Math.sin(a), h * t, z - w * Math.cos(a)]]); } gr.loft(rows, { c: R.pick([0x7cc08c, 0x92d09a, 0x68ad8c]), k: K.KELP, w: (x, y) => y * .9, f: F.NONORM }); }
  const gl = []; const clumps = [[21.8, 11.5], [17, 9.2], [22, -3], [18.5, -7], [13, -1.5], [6, 1.6], [0, -6], [21, -18], [12, -18], [3, -20], [-4, -20.5], [22.8, 14.8], [15.4, 13], [10, -6]]; for (const [cx, cz] of clumps) for (let i = 0; i < 9; i++) { const x = Math.min(23.6, cx + R.s(1.4)), z = cz + R.s(1.3); if (onLand(x, z) || z < -23.6) continue; const s = R.r(.7, 1.5); gl.push({ p: [x, bedY(x, z) - .04, z], r: [0, R.r(6), 0], s: [s, s * R.r(.8, 1.2), s], c: [R.r(.85, 1.1), R.r(.9, 1.1), R.r(.85, 1.05)] }); }
  W.inst(gr, gl, { double: true });
  // 岸壁海藻
  // kp 挂在潮线上、向下垂；ku 长在水下、向上漂
  const frond = (bt, n, up, h0, h1, cols) => { for (let k = 0; k < n; k++) { const h = R.r(h0, h1), x0 = R.s(up ? .20 : .34), wd = up ? R.r(.022, .046) : R.r(.014, .030), lx = R.s(.22), oz = R.r(.10, .30), ph = R.r(6), rows = []; for (let i = 0; i <= 11; i++) { const t = i / 11, w = wd * Math.min(1, t * 5 + .35) * (1 - Math.pow(t, 2.6) * .92) * (1 + .26 * Math.sin(t * 21 + ph)); const x = x0 * (1 + t * .5) + lx * t * t + .03 * Math.sin(t * 7 + ph), z = .03 + oz * Math.sin(t * 1.5), y = up ? h * t : -h * t * (1 - .1 * t); rows.push([[x - w, y, z - .006], [x + w, y, z + .010]]); } bt.loft(rows, { c: R.pick(cols), k: K.KELP, w: (x, y) => Math.abs(y) * (up ? .62 : .5), f: F.NONORM }); } };
  const kp = new Batch(), ku = new Batch(); frond(kp, 17, false, .34, .92, [0x5f7f48, 0x767d42, 0x4a7355, 0x6b6a3e, 0x86904c]); frond(ku, 10, true, .55, 1.5, [0x7f9a55, 0x9a9a52, 0x5c8d66, 0x8a8248, 0x6fa56c]);
  const kl = [], ul = [], bc = [], oy = []; const wallPts = [];
  const along = (a, c, n, y0, y1, dens) => { const L = Math.hypot(c[0] - a[0], c[1] - a[1]); wallPts.push([a, c, n, L, y0, y1, dens]); };
  along([LX, FZ], [LX, -10.8], [1, 0], -4, .1, 1); along([LX, FZ], [QX, FZ], [0, -1], -4, .1, 1); along([PLAT.x1, PLAT.z0], [PLAT.x1, PLAT.z1], [1, 0], -4, .05, 1.3); along([LX, -10.9], [4.6, -10.9], [0, 1], -4, .1, .9); along([QX, 7.2], [QX, 9.0], [1, 0], -4, .1, 1);
  for (const [a, c, n, L, y0, y1, dens] of wallPts) { const ry = Math.atan2(n[0], n[1]); const at = (s, y, o) => [a[0] + (c[0] - a[0]) * s / L + n[0] * o, y, a[1] + (c[1] - a[1]) * s / L + n[1] * o]; for (let i = 0; i < L * 1.5 * dens; i++) { const s = R.r(L); kl.push({ p: at(s, R.r(.06, .36), .0), r: [0, ry, 0], s: R.r(.55, 1.05), c: [R.r(.85, 1.15), R.r(.9, 1.1), 1] }); } for (let i = 0; i < L * 1.15 * dens; i++) { const s = R.r(.3, L - .3), y = R.r(-3.9, -1.35), sc = Math.min(R.r(.6, 1.15), (-.25 - y) / 1.5); ul.push({ p: at(s, y, .0), r: [0, ry, 0], s: sc, c: [R.r(.85, 1.15), R.r(.9, 1.1), 1] }); }
    for (let i = 0; i < L * 1.7 * dens; i++) { const s0 = R.r(L), yy = R.chance(.6) ? R.r(-.30, .16) : R.r(-1.9, -.3); const cnt = 8 + R.i(16); for (let j = 0; j < cnt; j++) { const s = Math.min(L, Math.max(0, s0 + R.s(.40))), y = Math.min(.30, yy + R.s(.17)); const z = R.r(.022, .052); (R.chance(.24) ? oy : bc).push({ p: at(s, y, -.01), r: [0, ry, R.r(6)], s: z * (R.chance(.2) ? 1.5 : 1), c: [R.r(.9, 1.05), R.r(.92, 1.03), R.r(.9, 1.0)] }); } } }
  { const dirs = [[0, 1, 0], [.943, -.333, 0], [-.471, -.333, .816], [-.471, -.333, -.816]].map(v => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...v))); const inv = W.tetra.map(t => t[4].clone().invert()), o = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    const inside = (p, skip) => inv.some((m, j) => { if (j === skip) return false; u.copy(p).applyMatrix4(m); if (u.lengthSq() > 1.1) return false; if (u.length() < .49) return true; return dirs.some(q => { v.copy(u).applyQuaternion(q.clone().invert()); return v.y > 0 && v.y < 1 && Math.hypot(v.x, v.z) < .48 - .14 * v.y; }); });
    W.tetra.forEach(([, y, , s, M], j) => { if (y < -2 || y > .7) return; nm.getNormalMatrix(M); let got = 0; for (let k = 0; k < 90 && got < 5; k++) { const q = dirs[R.i(4)], t = R.r(.40, .95), a = R.r(6.28); o.set(Math.cos(a) * (.47 - .147 * t), t, Math.sin(a) * (.47 - .147 * t)).applyQuaternion(q).applyMatrix4(M); if (o.y > .16 || o.y < -.85 || inside(o, j)) continue; got++; for (let c = 0; c < 9; c++) { const a2 = a + R.s(.45), t2 = Math.min(.96, Math.max(.3, t + R.s(.14))); n.set(Math.cos(a2), .16, Math.sin(a2)).applyQuaternion(q).applyMatrix3(nm).normalize(); o.set(Math.cos(a2) * (.468 - .147 * t2), t2, Math.sin(a2) * (.468 - .147 * t2)).applyQuaternion(q).applyMatrix4(M); if (o.y > .22) continue; bc.push({ p: [o.x, o.y, o.z], r: [-Math.asin(n.y), Math.atan2(n.x, n.z), R.r(6)], s: R.r(.020, .046), c: [R.r(.9, 1.05), R.r(.92, 1.03), R.r(.9, 1)] }); } } }); }
  W.inst(kp, kl, { double: true }); W.inst(ku, ul, { double: true });
  const ba = new Batch(); ba.push().RX(Math.PI / 2).lathe([[1, 0], [.80, .62], [.46, .95], [.36, .92], [.30, .55], [0, .5]], { seg: 9, c: 0xf0ece0 }); for (let i = 0; i < 6; i++) { const a = i * 1.047; ba.rod([Math.cos(a) * 1.0, .02, Math.sin(a) * 1.0], [Math.cos(a) * .50, .92, Math.sin(a) * .50], .10, { c: 0xdcd8cc, seg: 4 }); } ba.pop(); W.inst(ba, bc);
  const ob = new Batch(); ob.push().T(0, 0, .25); ob.group(() => { ob.sph(0, 0, 0, 1.25, { sx: .85, sz: .28, c: 0xc9c6ba, seg: 10 }); ob.sph(.1, .1, .18, 1.0, { sx: .8, sz: .22, c: 0xe3dfd2, seg: 10 }); ob.sph(.3, -.1, .30, .5, { sx: .9, sz: .2, c: 0xf6f1ea, seg: 8 }); }); ob.pop(); W.inst(ob, oy);
}
