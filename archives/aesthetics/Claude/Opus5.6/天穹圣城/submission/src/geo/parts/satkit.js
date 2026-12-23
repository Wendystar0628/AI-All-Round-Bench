// 卫星岛通用：岛上道路、草木撒布、岛缘栏墙、带洞口的厅堂
import { L, T, S, RX, RY, RZ, chain } from '../builder.js';
import { PI, TAU, lerp, clamp, sat, smooth, rng, catmull, pathSampler, noise3 } from '../util.js';
import { lathe, disc, sweep, rectPath, circPath, panel, openLine, archivolt, polyV, bar, gableRoof, hipRoof, PROF, rectMold, balustrade, parapet, arc, archRise, beam, rod, circle2, gothicWindow } from '../kit.js';
import { SAT, ROAD, satR } from '../layout.js';
import { satGround, rimDrop } from '../sat.js';

export const rimR = (k, t) => satR(SAT[k], t);
/** 沿折线铺路：贴合地形的条带，中间卵石、两侧石板，外缘立石 */
export function lane(g, G, pts, w, o = {}) {
  const { lift = .07, curb = true, layer = L.COBBLE, edge = L.PAVING, tint = 1.1, smoothen = true } = o, c = smoothen && pts.length > 2 ? catmull(pts.map(p => [p[0], 0, p[1]]), pts.length * 9) : pts.map(p => [p[0], 0, p[1]]), ps = pathSampler(c), n = Math.max(2, Math.round(ps.len / 1.6)), row = [];
  for (let i = 0; i <= n; i++) { const q = ps.at(ps.len * i / n), x = q.t[2], z = -q.t[0], h = w / 2, R = [-1, -.62, 0, .62, 1].map(k => { const px = q.p[0] + x * h * k, pz = q.p[2] + z * h * k; return [px, G(px, pz) + lift, pz]; }); row.push({ R, s: ps.len * i / n, t: q.t, x, z, p: q.p }); }
  for (let j = 0; j < 4; j++) { const mid = j === 1 || j === 2; g.mat(mid ? layer : edge, tint, .12); for (let i = 0; i < n; i++) { const a = row[i].R, b = row[i + 1].R; g.quad(a[j], a[j + 1], b[j + 1], b[j]); } }
  if (curb) g.det(() => { const m = Math.round(ps.len / .9); for (let i = 0; i < m; i++) { const q = ps.at(ps.len * (i + .5) / m); for (const s of [-1, 1]) { const px = q.p[0] + q.t[2] * s * (w / 2 + .08), pz = q.p[2] - q.t[0] * s * (w / 2 + .08); g.mat(L.STONE, .96 + .14 * ((i * 7 + (s > 0 ? 3 : 0)) % 5) / 5, .3); g.at(px, G(px, pz), pz, Math.atan2(q.t[0], q.t[2]), () => g.bbox(-.12, -.25, -.42, .12, .2, .42, .04)); } } });
}
/** 环路在岛上的一段，以及通往桥头的支路 */
export function roads(g, k, o = {}) { const G = satGround(k), rd = ROAD[k], zAt = x => { for (let i = 0; i < rd.length - 1; i++) { const a = rd[i], b = rd[i + 1]; if ((x - a[0]) * (x - b[0]) <= 0) return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])); } return rd[0][1]; }; lane(g, (x, z) => Math.max(0, G(x, z)), rd.map(p => [p[0] * .93, p[1]]), 5.2); if (o.head !== false) lane(g, (x, z) => Math.max(0, G(x, z)), [[0, zAt(0) - 2.4], [0, -(rimR(k, PI) - 3.2)]], o.w ?? 4.6, { smoothen: false }); const ps = pathSampler(rd.map(p => [p[0], 0, p[1]])), n = Math.max(3, Math.round(ps.len / 17)); for (let i = 1; i < n; i++) { const q = ps.at(ps.len * i / n), s = i % 2 ? 1 : -1, x = q.p[0] + q.t[2] * s * 3.3, z = q.p[2] - q.t[0] * s * 3.3; if (Math.abs(x) < 3) continue; g.put('lampS', x, G(x, z), z, 0, .95); } }
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
export const roadD = (k, x, z) => { const rd = ROAD[k]; let d = 1e9; for (let i = 0; i < rd.length - 1; i++) d = Math.min(d, segD(x, z, rd[i], rd[i + 1])); return Math.min(d, z < -12 ? Math.abs(x) + .6 : 1e9); };
/** 撒草木。free(x, z, 半径) 返回是否可种；trees: [[原型, 数量, 尺寸0, 尺寸1, 占地]] */
export function scatter(g, k, o) {
  const { seed = 1, tufts = 380, bushes = 40, blooms = 40, trees = [], free = () => true, tint = [1, 1, 1], flowers = [[1.15, .42, .66], [1.18, 1.12, 1.08], [.62, .40, 1.05], [1.2, .86, .26]] } = o, G = satGround(k), R = rng(seed * 77 + 3), put = (n, r0, f) => { let c = 0; for (let i = 0; i < n * 6 && c < n; i++) { const a = R() * TAU, r = Math.sqrt(R()) * rimR(k, a) * .95, x = Math.sin(a) * r, z = Math.cos(a) * r; if (roadD(k, x, z) < 3.1 + r0 || !free(x, z, r0)) continue; f(x, G(x, z), z); c++; } };
  for (const [n, c, s0, s1, r0] of trees) put(c, r0, (x, y, z) => g.add(n, chain(T(x, y - .1, z), RY(R() * 6), RZ(R.r(-.04, .04)), S(R.r(s0, s1))), [R.r(.88, 1.1) * tint[0], R.r(.9, 1.08) * tint[1], R.r(.75, 1) * tint[2]]));
  put(bushes, .5, (x, y, z) => g.put('bush', x, y - .05, z, R() * 6, R.r(.7, 1.5), [R.r(.85, 1.15), R.r(.88, 1.08), R.r(.65, .95)])); const c0 = noise3; put(blooms, .4, (x, y, z) => { const f = flowers[Math.floor(clamp((c0(x * .07, seed, z * .07) + .6) / 1.2, 0, .999) * flowers.length)]; for (let i = 0; i < 3; i++) { const p = x + R.r(-.9, .9), q = z + R.r(-.9, .9); g.put('bloom', p, G(p, q) - .08, q, R() * 6, R.r(.5, .95), f); } }); put(tufts, .1, (x, y, z) => g.put('tuft', x, y, z, R() * 6, R.r(.7, 1.6), [R.r(.95, 1.3), R.r(.95, 1.15), R.r(.7, .95)]));
  for (let i = 0; i < 46; i++) { const a = R() * TAU, r = rimR(k, a) + 1.0; if (Math.abs(Math.sin(a) * r) < 5 && Math.cos(a) < 0) continue; g.put('vine', Math.sin(a) * r, rimDrop(k, a) - .6, Math.cos(a) * r, a, [R.r(2, 4.4), R.r(3, 9), 1.8], [R.r(.85, 1.1), R.r(.85, 1.08), R.r(.7, 1)], R()); }
}
/** 岛缘矮墙 / 栏杆，沿角度区间 */
export function rimWall(g, k, a0, a1, o = {}) { const G = satGround(k), n = Math.max(4, Math.round((a1 - a0) * SAT[k].R / 1.6)), inset = o.inset ?? 2.2, P = Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a1, a0, i / n), r = rimR(k, a) - inset, x = Math.sin(a) * r, z = Math.cos(a) * r; return [x, o.y ?? G(x, z) - .05, z]; }); if (o.rail) balustrade(g, P, { post: 2.9, tint: 1.08 }); else parapet(g, P, { h: o.h ?? .85, w: .42, layer: o.layer ?? L.MASONRY, tint: 1.08, weather: .3 }); return P; }
/** 沿岛缘的石砌平台（扇环） */
export function terraceArc(g, k, a0, a1, r0, y, o = {}) { const out = o.out ?? 1.2, n = Math.round((a1 - a0) * 14), P = i => { const a = lerp(a0, a1, i / n); return [a, rimR(k, a) + out]; }, V = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r]; for (let i = 0; i < n; i++) { const [a, ra] = P(i), [b, rb] = P(i + 1); g.mat(L.PAVING, 1.08, .12); g.quad(V(a, r0, y), V(b, r0, y), V(b, rb, y), V(a, ra, y)); g.mat(L.MASONRY, 1.06, .3); g.quad(V(a, ra, y), V(b, rb, y), V(b, rb - .8, y - (o.h ?? 4)), V(a, ra - .8, y - (o.h ?? 4))); g.mat(L.STONE, 1.05, .2); if (i % 2 === 0) { const c = (a + b) / 2, rc = (ra + rb) / 2; g.at(Math.sin(c) * rc, y, Math.cos(c) * rc, c, () => { g.box(-.4, -2.2, -1.5, .4, -.5, .1); g.box(-.35, -4, -1.8, .35, -2.2, -.5); }); } }
  const E = Array.from({ length: n + 1 }, (_, i) => { const [a, r] = P(n - i); return V(a, r, y); }); g.mat(L.STONE, 1.06, .2); sweep(g, PROF.cornice(.7), E.map(p => [p[0], y - .68, p[2]]), { smoothPath: true, caps: true }); return E; }

/** 洞口填充：玻璃窗、门板或暗洞 */
function fillOp(g, p, d) {
  const rise = archRise(p.type || 'round', p.w, p.k || (p.type === 'seg' ? p.w * .2 : 1)), L0 = openLine(p.w, p.y0, p.ys, p.type || 'round', p.k || (p.type === 'seg' ? p.w * .2 : 1), 14), H = p.ys + rise - p.y0; if (p.fill === 'open') return;
  g.at(p.x, 0, 0, 0, () => {
    if (p.fill === 'door') { g.mat(L.PLANK, p.tint || [.82, .62, .46], .1); polyV(g, L0, -d); g.mat(L.IRON, .9); for (const y of [.18, .62]) g.box(-p.w / 2, p.y0 + H * y, -d, p.w / 2, p.y0 + H * y + .1, -d + .05); g.box(-.03, p.y0, -d, .03, p.y0 + H * .95, -d + .06); }
    else if (p.fill === 'dark') { g.mat(L.IRON, .2); polyV(g, L0, -d); }
    else if (p.fill === 'gothic') gothicWindow(g, 0, p.y0, p.ys, p.w, { k: p.k || 1, z: -d + .06, lights: p.lights ?? 2, glow: p.glow ?? .12, type: p.type, det: true });
    else { g.mat(L.GLASS, 1, 0, p.glow ?? 0); polyV(g, L0, -d); g.mat(L.TIMBER, .8); bar(g, [[0, p.y0], [0, p.y0 + H]], .07, -d, -d + .06); for (let i = 1; i < 3; i++) bar(g, [[-p.w / 2, p.y0 + H * i / 3], [p.w / 2, p.y0 + H * i / 3]], .05, -d, -d + .05); }
    g.mat(L.STONE, 1.05, .14); archivolt(g, 0, p.y0, p.ys, p.w, p.type || 'round', p.k || (p.type === 'seg' ? p.w * .2 : 1), [[0, -.02], [0, .12], [.2, .14], [.26, 0]], { n: 14 }); if (p.y0 > .3) g.box(-p.w / 2 - .22, p.y0 - .16, -.05, p.w / 2 + .22, p.y0, .2);
  });
}
/** 厅堂：矩形，正面 +z 在 z=0；faces: {front, right, back, left} 各为洞口数组 */
export function hall(g, o) {
  const { w, d, h, base = 3, wall = L.PLASTER, wt = [1.08, 1.03, .95], roof = L.COPPER, rise = d * .5, tint = 1, faces = {}, over = .55, hip = 0, weather = .18, reveal = .32, ridgeZ = false, plinth = true, cornice = .4 } = o;
  for (const [n, x, z, ry, l] of [['front', 0, 0, 0, w], ['right', w / 2, -d / 2, PI / 2, d], ['back', 0, -d, PI, w], ['left', -w / 2, -d / 2, -PI / 2, d]]) g.at(x, 0, z, ry, () => { const ops = faces[n] || []; g.mat(wall, wt, weather); panel(g, -l / 2, l / 2, 0, h, ops, { reveal }); for (const p of ops) fillOp(g, p, reveal); });
  g.mat(L.MASONRY, 1.0, .4); if (plinth) g.box(-w / 2 - .12, -base, -d - .12, w / 2 + .12, .02, .12, 51); g.mat(L.STONE, 1.05, .2); g.det(() => { for (const x of [-1, 1]) for (const z of [0, 1]) for (let k = 0; k * .66 + .1 < h - .5; k++) { const a = k % 2 ? .5 : .32, b = k % 2 ? .32 : .5, X = x * w / 2, Z = z ? -d : 0; g.box(Math.min(X + x * .05, X - x * a), .1 + k * .66, z ? Z - .05 : Z - b, Math.max(X + x * .05, X - x * a), .1 + k * .66 + .6, z ? Z + b : Z + .05, 51); } }); if (cornice) sweep(g, PROF.string(cornice), rectPath(-w / 2, -d, w / 2, 0, h - cornice), { closed: true });
  const ro = { layer: roof, tint, over, wall, wallTint: wt }; if (hip) hipRoof(g, -w / 2, w / 2, -d, 0, h, rise, ro); else if (ridgeZ) g.with([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -d / 2], () => gableRoof(g, -d / 2, d / 2, -w / 2, w / 2, h, rise, ro)); else gableRoof(g, -w / 2, w / 2, -d, 0, h, rise, ro);
}
/** 等距排开的一列洞口 */
export const row = (n, w, p) => Array.from({ length: n }, (_, i) => ({ ...p, x: (i - (n - 1) / 2) * w }));
