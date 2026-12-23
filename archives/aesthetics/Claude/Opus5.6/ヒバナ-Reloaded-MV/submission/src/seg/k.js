// K 段 · 终段预副歌与绝命真空（143.06–155.06）
import { C, LB, W, H, THREE } from '../core/gfx.js';
import { bar, kf, kick, step, idx, stairs, E, clamp, lerp, smooth, h2, rng, shake, TAU } from '../core/time.js';
import { lyric, glyph, mono, serif, font } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { makeCam } from '../core/stage3d.js';
import { ln, ring, dot, cross, corners, ruler, ticks } from '../kit/ui.js';
import { temple, at, TEMPLE, CORE } from '../kit/temple.js';
import { APER, FN } from '../kit/iris.js';
import { ruin, ruinMats, Bag, TR, rubble } from '../kit/ruin.js';
import { glassWeb, webTex, shatter, star, bladeRing, spray, glassReticle, TILE_A, MirrorShard, EyeGrains, crackTex, mirrorBits } from '../kit/mirror.js';

const PI = Math.PI, DEG = PI / 180, fr = (t, t0) => Math.floor((t - t0) * 60 + 1e-3); // t0 起的第几帧（60fps）
/** 一次渲好、反复取用的底板（静态三维背景），带 mipmap */
function plate(g, key, fn, alpha = 1, k = 1) {
  const M = g._plates ||= new Map(); let rt = M.get(key); if (rt) return rt.texture;
  rt = g._rt(W * k, H * k, { type: k < 1 ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }); M.set(key, rt); const sv = [g.m, g.st]; g.m = [1, 0, 0, 1, 0, 0]; const tmp = g.toTex(fn, [0, 0, 0, alpha]), save = g.cur; g.cur = rt; g.tex(tmp.texture, { screen: true, blend: 'none' }); g.cur = save; [g.m, g.st] = sv; g.free(tmp); return rt.texture;
}
/** 底板的大光圈虚化版：r 弥散半径（px） */
const soft = (g, key, src, r) => plate(g, key + '.b' + r, () => g.gen('vec3 s=vec3(0.);float w=0.;for(int i=0;i<90;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/90.);vec2 p=clamp((P+vec2(cos(a),sin(a))*q*uR)/vec2(1920.,1080.),.002,.998);vec3 c=textureLod(uSr,vec2(p.x,1.-p.y),uL).rgb;float k=1.+3.*luma(c);s+=c*k;w+=k;}o=vec4(s/w,1.);', { uSr: src, uR: r, uL: Math.max(0, Math.log2(r / 7)) }, 'none', 'k.soft'), 1, r < 24 ? .5 : .25);
const ruinPlate = g => plate(g, 'k.ruin', () => ruin(g).render(g, makeCam([-.5, 1.15, 8.6], [.2, 1.62, 0], 36), { beam: 0, sky: 1.25, haze: 1.25 }, { exp: 1.25, con: 1.12 }));

// ============================================================ K1–K3 满地碎镜：同一处三维场景，镜头一路不断
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, Zq = new V3(0, 0, 1), Xq = new V3(1, 0, 0), Yq = new V3(0, 1, 0);
const T1 = 143.06, T2 = 143.96, T3 = 145.61, T4 = 146.36, CRK = 143.53, BOOM = 145.91, LOCK = 147.562;
/** 起步柔、收尾长的镜头曲线（起止速度皆 0） */
const glide = (u, n = 5) => { u = clamp(u); return 1 - Math.pow(1 - u, n) * (1 + n * u); };
/** 载入时把只闪一两帧的画面（冲击帧、硬轮廓、白缝…）各画一遍，正片里就不会临场编译 */
const prime = (fn, ts) => g => { const p = { ...g.post }, T = g.t; for (const t of ts) { g.t = t; g.free(g.toTex(() => fn(g, t))); } g.t = T; for (const k in g.post) if (!(k in p)) delete g.post[k]; Object.assign(g.post, p); };
const m2 = (P, ppm, cx = 0, cy = 0) => P.map(([x, y, e]) => [(x - cx) / ppm, -(y - cy) / ppm, e || 0]);
// 最大一片：K1 的画面坐标就是它的设计坐标（右、下两边是原厂磨边，其余是断口）
const PP1 = 980, MAP1 = { ppm: PP1, cx: 1085, cy: 530, w: W, h: H }, BIGP = [[378, 604], [534, 352], [618, 306], [764, 142], [848, 226], [1012, 190], [1124, 258], [1360, 144], [1718, 212, 1], [1700, 838, 1], [752, 890], [664, 806], [512, 748]];
const CRACK = [[340, 660], [470, 668], [560, 694], [660, 706], [772, 668], [872, 588], [988, 470], [1124, 416], [1300, 424], [1500, 392], [1760, 368]];
const FORKS = [[[872, 588], [958, 664], [992, 776], [1040, 900]], [[1124, 416], [1172, 316], [1166, 200], [1190, 110]], [[1604, 380], [1650, 480], [1640, 600]], [[560, 694], [596, 756], [590, 830]], [[660, 706], [634, 618], [588, 560]], [[958, 664], [1064, 690], [1130, 742]], [[1172, 316], [1250, 270]]];
const YAN = { x: 1420, y: 462, s: 404 };
// 四片映着反字：轮廓用 K2 落位后的画面像素
const PP2 = 461, WORD = [
  { k: [1, 2], at: [1428, 318], rz: .15, tilt: [.05, -.07], h: .07, bar: .05, p: [[-286, -26], [-52, -184], [262, -212, 1], [214, 60], [70, 226], [-108, 122]] },
  { k: [3, 4], at: [1500, 704], rz: -.10, tilt: [-.06, -.05], h: .06, bar: -.10, p: [[-330, -92], [26, -180], [290, -134], [204, 166, 1], [-212, 150], [-196, 30]] },
  { k: [5, 6], at: [422, 712], rz: .12, tilt: [-.05, .08], h: .08, bar: .22, p: [[-264, -134], [46, -188], [336, -48], [166, 108], [0, 214], [-226, 132, 1]] },
  { k: [7, 8], at: [338, 338], rz: -.13, tilt: [.07, .06], h: .06, bar: -.22, p: [[-326, 34], [-112, -180], [200, -160, 1], [282, 26], [84, 100], [-54, 232], [-208, 132]] },
];
// 正中一小片（凸多边形）：轮廓用 K3 推到跟前时的画面像素
const PP3 = 3560, EYEP = [[288, 646], [478, 176], [1010, 74], [1812, 236], [1566, 830], [866, 1016], [392, 904]], HITP = [985, 560];
const wordTex = (g, i) => g.still('k2.w' + i, 1024, 640, c => { const w = WORD[i], q = line('k2').chars; c.translate(512, 330); c.scale(-1, 1); c.fillStyle = '#fff'; w.k.forEach((k, j) => { c.save(); c.translate(j ? 232 : -232, 0); glyph(c, q[k], 470, { weight: 900, sx: .92 }); c.restore(); }); });
const crackK = g => crackTex(g, 'k1.crack', CRACK, FORKS, { seed: 11, lw: 3.8 });
// 倒影底图：压成冷灰的 G02（只留两只猩红瞳孔）；冷下来的 T03 双眼
const G02K = g => plate(g, 'k.g02', () => { g.art('G02', { pin: [885, 530], x: 868, y: 500, s: 1.30, flip: true, rot: .25, sat: 0, keep: 1, exp: .86, con: 1.18, mul: [.90, .975, 1.0], sharp: .4, grad: { p: [980, 420, 1500, 560], a: [1, 1, 1], b: [.34, .37, .39] }, fx: 'vec2 e1=(px-vec2(800.,466.))*vec2(1.,1.25),e2=(px-vec2(986.,541.))*vec2(1.,1.25);float ek=max(S(58.,40.,length(e1)),S(56.,38.,length(e2)));c=mix(vec3(luma(c)*.96),min(c*vec3(.98,.50,.62),vec3(.90,.30,.36)),ek*S(.12,.35,red));c*=1.-.30*S(560.,1100.,scr.y);' }); }, 0);
const T03K = g => plate(g, 'k.t03', () => { g.fill('#10161a'); g.art('T03', { pin: [860, 640], x: 960, y: 540, s: 1.24, flip: true, sat: .56, keep: 1, exp: .84, con: 1.18, mul: [.93, .985, 1.02], sharp: .4, fx: 'c=mix(c,vec3(c.r*1.02,c.g*.30,max(c.b,c.r*.19)),S(.22,.6,red)*S(.0,.25,c.r-c.b));' }); g.gen('float l=length((P-vec2(960.,556.))/vec2(900.,520.));o=vec4(0.,0.,0.,S(.45,1.25,l)*.62);'); });
const EYEC = [[960 + (860 - 700) * 1.24, 540 + (668 - 640) * 1.24], [960 - (1020 - 860) * 1.24, 540 + (663 - 640) * 1.24]];
/** 相机：位置 + 四元数 + 视角 */
const camQ = (p, q, fov) => { const c = new THREE.PerspectiveCamera(fov, 16 / 9, .03, 120); c.position.copy(p); c.quaternion.copy(q); c.updateMatrixWorld(true); return c; };
const look = (p, tgt, up = [0, 1, 0]) => new Q4().setFromRotationMatrix(new THREE.Matrix4().lookAt(new V3(...p), new V3(...tgt), new V3(...up)));
/** 画面点 → 高度 h 的水平面上的世界坐标 */
const ground = (cam, x, y, h) => { const v = new V3(x / 960 - 1, 1 - y / 540, .5).unproject(cam).sub(cam.position); return cam.position.clone().addScaledVector(v, (h - cam.position.y) / v.y); };
const flat = (rz, rx = 0, ry = 0) => new Q4().setFromEuler(new THREE.Euler(rx, 0, ry)).multiply(new Q4().setFromAxisAngle(Xq, -PI / 2)).multiply(new Q4().setFromAxisAngle(Zq, rz));
function field(g) {
  if (g._kf) return g._kf; const F = g._kf = { root: new THREE.Group(), near: new THREE.Group() }, root = F.root, M = ruinMats(g), f34 = 540 / Math.tan(17 * DEG), f40 = 540 / Math.tan(20 * DEG);
  const p2 = [.02, 3.05, 4.74], q2 = look(p2, [.02, 0, 3.71]), c2 = camQ(new V3(...p2), q2, 40); F.c2 = { p: c2.position.clone(), q: q2, f: 40 };
  // 最大一片：K1 斜靠着立起，K2 随镜头升起放平；镜面始终近乎正对镜头，转的是世界
  const b = F.big = new MirrorShard(g, m2(BIGP, PP1, MAP1.cx, MAP1.cy), { th: .046, bevel: .034, seed: 3 }); const m2p = ground(c2, 884, 306, .12), m1 = new V3(m2p.x + .06, .392, m2p.z + .40); F.bigA = { p: m1, q: new Q4().setFromEuler(new THREE.Euler(-25 * DEG, 10 * DEG, -1.0 * DEG, 'YXZ')) }; F.bigB = { p: m2p, q: flat(.075, .20, .02) }; root.add(b.obj);
  const p1 = new V3(m1.x - (MAP1.cx - 960) / PP1, .300, m1.z + f34 / PP1 * .97); F.c1 = { p: p1, q: look([p1.x, p1.y, p1.z], [p1.x, p1.y + .047, p1.z - 1]), f: 34 };
  F.word = WORD.map((w, i) => { const s = new MirrorShard(g, m2(w.p, PP2), { th: .044, bevel: .026, seed: 11 + i * 5 }); s.obj.position.copy(ground(c2, w.at[0], w.at[1], w.h)); s.obj.quaternion.copy(flat(w.rz, w.tilt[0], w.tilt[1])); root.add(s.obj); return s; });
  const e = F.eye = new MirrorShard(g, m2(EYEP, PP3, 960, 540), { th: .022, bevel: 0, seed: 29, dust: .8, bow: 0 }), ep = ground(c2, 968, 566, .055), eq = flat(.06, .07, -.03); e.obj.position.copy(ep); e.obj.quaternion.copy(eq); root.add(e.obj);
  F.c3 = { p: ep.clone().add(new V3(0, 0, f40 / PP3).applyQuaternion(eq)), q: eq.clone(), f: 40 };
  // 碎块：垫在镜片底下、压住镜角
  const B = new Bag(), N = new Bag(), R = rng(63), st = (bag, p, s, k = 'conc') => bag.slab(rubble(300 + Math.floor(R() * 900), s, { sub: s > .16 ? 5 : 3 }), TR(p.x, p.y, p.z, -PI / 2 + (R() - .5) * .9, R() * TAU, (R() - .5) * .8), k);
  for (const [x, y, s, h] of [[566, 470, .20, .05], [1196, 470, .15, .04], [1240, 214, .24, .07], [742, 604, .11, .03], [1166, 690, .13, .03], [212, 548, .22, .05], [1748, 500, .26, .06], [662, 876, .16, .04], [1262, 896, .20, .05], [96, 214, .30, .06], [1716, 172, .26, .05], [1112, 584, .055, .06], [838, 640, .05, .05], [560, 160, .22, .05], [1010, 842, .07, .02]]) st(B, ground(c2, x, y, h), s, R() < .5 ? 'conc' : 'concDark');
  for (const [x, y, z, s] of [[-.40, -.235, -.62, .22], [.47, -.21, -.70, .24], [.08, -.245, -.56, .10]]) st(N, p1.clone().add(new V3(x, y, z)), s, 'concDark'); N.mesh(M, F.near); root.add(F.near);
  // K3 近景：正中小片四角外的小石与镜尖，推近时退成虚焦的深暗前景
  for (const [x, y, h, r] of [[-.212, -.088, .10, .060], [.224, .070, .085, .075], [-.180, .108, .075, .050], [.170, -.112, .105, .045]]) st(N, ep.clone().add(new V3(x, y, h).applyQuaternion(eq)), r, 'concDark');
  B.mesh(M, root); N.mesh(M, F.peb = new THREE.Group()); root.add(F.peb);
  F.tip = [[[-.205, -.098, .105], [.30, .22, -.35], [[-70, -34], [44, -58], [96, 14], [-20, 66]]], [[.212, .092, .110], [-.28, -.20, .5], [[-88, 10], [-10, -52], [84, -30], [40, 58]]], [[.196, -.110, .080], [.2, -.3, 1.2], [[-50, -30], [58, -12], [6, 46]]]].map(([o, r, q], i) => { const s = new MirrorShard(g, m2(q, 640), { th: .016, bevel: .008, seed: 41 + i * 3 }); s.obj.position.copy(ep).add(new V3(...o).applyQuaternion(eq)); s.obj.quaternion.copy(eq).multiply(new Q4().setFromEuler(new THREE.Euler(...r))); F.peb.add(s.obj); return s; });
  { const L = [], Rb = rng(808); for (let i = 0; i < 260; i++) { const x = Rb() * 2100 - 90, y = 90 + Rb() * 900, q = ground(c2, x, y, .012 + .02 * Rb()), hub = Math.min(...[...WORD.map(w => Math.hypot((x - w.at[0]) / 300, (y - w.at[1]) / 210)), Math.hypot((x - 884) / 360, (y - 306) / 200), Math.hypot((x - 968) / 110, (y - 566) / 70)]); if (hub < .92 || Rb() > Math.exp(-(hub - .92) * 2.6)) continue; L.push([q.x, q.y, q.z, .008 + .038 * Math.pow(Rb(), 2.6), (Rb() - .5) * .7, (Rb() - .5) * .7, i + 5]); } F.bits = mirrorBits(L); root.add(F.bits); }
  F.base = { b1: b.center(F.c1.p, .16, F.bigA.p, F.bigA.q), b2: b.center(F.c2.p, .16, F.bigB.p, F.bigB.q), w: F.word.map(s => s.center(F.c2.p, .26)) };
  F.cloud = new EyeGrains(EYEP, { n: 520, hit: HITP, eyes: EYEC, seed: 17, k: 1.12 }); return F;
}
/** 镜头：贴地正对裂镜 → 升起拉转成俯拍 → 沿俯角急推到正中小片 */
function camK(F, t) {
  const k1 = clamp((t - T1) / .9), u2 = glide((t - T2) / .68), u3 = glide((t - T3) / .30, 4), d = Math.max(0, t - T2), A = F.c1, Bc = F.c2, D = F.c3, p = A.p.clone(); p.z += .075 * (1 - E.outCubic(k1)); p.x -= .010 * (1 - k1);
  const drift = new V3(.030 * d, -.055 * d, -.012 * d), pb = Bc.p.clone().add(drift), q = A.q.clone().slerp(Bc.q, u2).multiply(new Q4().setFromAxisAngle(Zq, .012 * d)); p.lerp(pb, u2); p.y += .16 * Math.sin(PI * u2); let f = lerp(A.f, Bc.f, u2);
  if (u3 > 0) { const e = Math.max(0, BOOM - t) * .035; p.lerp(D.p.clone().add(new V3(0, 0, e).applyQuaternion(D.q)), u3); q.slerp(D.q, u3); } return { cam: camQ(p, q, f), u2, u3 };
}
/** K1–K3 的三维底：t 为当前时刻。shown=false 时正中那片已炸开 */
function shards(g, t, shown = true) {
  const F = field(g), { cam, u2, u3 } = camK(F, t), R = ruin(g), K = line('k2').times, off = clamp((t - T3) / .085), od = clamp((t - T3 - .085) / .07), oo = t >= T3 ? [E.inQuad(off), 1 - E.outCubic(od), .30] : null, G = { exp: lerp(.70, .92, u2), con: 1.08 }, gr = [G.exp, G.con];
  F.big.obj.position.lerpVectors(F.bigA.p, F.bigB.p, u2); F.big.obj.quaternion.slerpQuaternions(F.bigA.q, F.bigB.q, u2); F.near.visible = u2 < .30; F.peb.visible = u2 > .55; F.eye.obj.visible = shown;
  const ct = t - CRK, settled = ct > .62, yan = ct < -.08 ? null : settled ? g.still('k1.yan', W, H, c => yanInk(c, 200)) : g.inkTex(c => yanInk(c, t), false), slide = .10 * (t - T2) + .30 * u2;
  F.big.set({ map: MAP1, face: [G02K(g), .16, lerp(1, .74, u2), .085], base: [0, 1].map(i => lerp(F.base.b1[i], F.base.b2[i], u2)), crack: ct < 0 ? null : [crackK(g), E.outQuad(clamp(ct / .085)) * 1.06, .10 + kick(t, CRK, .26, 1.7), E.outExpo(clamp((ct - .03) / .10))], shift: [-.021, -.009], decal: yan, grade: gr, sky: lerp(1.05, .95, u2), bar: lerp(.80, .16, u2) + slide * .4 - .13 * (t - T1), glare: lerp(.50, .7, u2), dim: 1, off: oo });
  WORD.forEach((w, i) => { const T = w.k.map(k => K[k]); F.word[i].set({ grade: gr, base: F.base.w[i], sky: lerp(.55, 1.0, u2), bar: w.bar + slide * .75 - .18, word: { tex: wordTex(g, i), d: .26, w: .79, h: .494, rot: w.rz * .35, off: [0, 0], lit: T.map(q => clamp((t - q) / .016)), flash: T.map(q => kick(t, q, .24, 1.8)) }, off: oo }); });
  F.tip.forEach((s, i) => s.set({ grade: gr, sky: lerp(1.1, .55, u3) * (1 - .3 * od), bar: slide + .1 * i, glare: .6 * (1 - u3) }));
  F.bits.set({ grade: gr, sky: lerp(.8, 1.1, u2) * (1 - .6 * od), bar: slide });
  if (shown) F.eye.set({ rust: 0, glare: lerp(1, .5, u3), map: { ppm: PP3, cx: 960, cy: 540, w: W, h: H }, face: t < T3 ? null : [T03K(g), .0, 1 + .5 * kick(t, T3 + .03, .12), .07, clamp((t - T3 - .02) / .05)], grade: gr, sky: lerp(2.0, .55, u3), bar: slide * .7 - .16 });
  const pose = u2 >= 1 ? 2 : u2 <= 0 ? 1 : 0, key = pose + (shown ? '' : 'x'), shadow = !pose || F.sh !== key; F.sh = key; const foc = cam.position.distanceTo(u3 > 0 ? F.eye.obj.position : F.big.obj.position), fk = t < T2 ? E.outExpo(clamp((t - T1) / .17)) : 1;
  R.render(g, cam, { beam: 0, sky: lerp(.70, 1.0, u2) * lerp(1, .5, u3), haze: lerp(.72, 1, u2), amb: .8, extra: F.root, shadow }, { ...G, dof: { f: lerp(.55, u3 > 0 ? foc : lerp(foc, 3.1, u2), fk), a: lerp(lerp(34, 2.5, u2), 46, u3), max: lerp(26, 24, u2) }, bloom: { k: .30, thr: 2.2 }, ...((u2 > .003 && t < T2 + .5) || (t > T3 + .01 && t < BOOM) ? { mb: { cam: camK(F, t - .0075).cam, k: 1 } } : {}) });
  R.dust(g, cam, t, { n: 1500, k: lerp(.85, .5, u2) * (1 - .6 * u3), f: foc, blur: lerp(1, .35, u2), v: .09 }); return { F, cam, u2, u3 };
}
/** 钉在镜面上的「厌」：细方框出字 + 四角钉标 + 两枚横跨裂缝的短杠 */
function yanInk(c, t) {
  const { x, y, s } = YAN, d = t - CRK, w = s * .92; lyric(c, t, { id: 'k1', from: 3, to: 4, cells: [{ c: '厌', i: 0, x, y, w, h: s, k: 1 }], size: s, sx: .92, pop: .26, flash: .034, life: .20, boxLw: 3, color: '#f2f8fa' }); if (d < 0) return;
  const k = E.outExpo(clamp((d - .05) / .12)), o = lerp(46, 20, k), L = 30; if (d > .05) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + sx * (w / 2 + o), Y = y + sy * (s / 2 + o * .7); c.strokeStyle = c.fillStyle = '#eef6f8'; c.lineCap = 'butt'; ln(c, X, Y, X - sx * L * k, Y, 3); ln(c, X, Y, X, Y - sy * L * k, 3); dot(c, X - sx * 12, Y - sy * 12, 4.2 * k); }
  for (const [X, Y, a, q] of [[1148, 414, .06, .09], [1668, 376, -.10, .12]]) { const e = E.outBack(clamp((d - q) / .07), 2.2); if (d < q) continue; c.save(); c.translate(X, Y); c.rotate(a); c.fillStyle = '#f2f8fa'; c.fillRect(-5, -46 * e, 10, 92 * e); c.fillRect(-15, -46 * e - 3, 30, 7); c.fillRect(-15, 46 * e - 4, 30, 7); c.restore(); }
}
/** 镜左竖排「呜呼、」：小号细方框 + 一笔随字下延的竖基线 */
function sigh(c, t, id, { x = 214, y = 392, s = 86, a = 1, dy = 0 } = {}) {
  const T = line(id).times, cells = [['呜', 0], ['呼', 1], ['、', 2]].map(([ch, i]) => ({ c: ch, i, x, y: y + i * s * 1.12 - (i === 2 ? s * .16 : 0) + dy, w: s * .92, h: i === 2 ? s * .6 : s, k: 1 })); lyric(c, t, { id, from: 0, to: 3, cells, size: s, sx: .92, dir: 'v', a, life: .30, flash: .034, boxLw: 1.5 });
  const L = kf(t, [[T[0] - .04, 0], [T[0] + .10, s * 1.05, E.outExpo], [T[1], s * 1.10], [T[1] + .10, s * 2.2, E.outExpo], [T[3], s * 2.3], [T[3] + .14, s * 4.6, E.outExpo]]); if (L > 0) { c.globalAlpha = a * .85; ln(c, x - s * .74, y - s * .55 + dy, x - s * .74, y - s * .55 + L + dy, 1.2, '#dfeaee'); c.globalAlpha = 1; }
}
function k1(g, t) {
  shards(g, t); g.ink(c => sigh(c, t, 'k1'), { gain: 1.1 }); g.shake([[CRK, 15, .20]], 7); const p = g.post; p.lb = LB; p.vig = .34; p.bloom = .5; p.exp = 1 + .30 * kick(t, CRK, .07, 1);
}
function k2(g, t) {
  const { u2 } = shards(g, t), p = g.post; p.lb = LB; p.vig = .28; p.bloom = .5; const o = clamp((t - T2) / .16);
  g.ink(c => { if (o < 1) sigh(c, t, 'k1', { a: 1 - o * o, dy: 900 * o * o }); lyric(c, t, { id: 'k2', x: 960, y: 872, size: 84, align: 'c', sx: .90, track: .035, life: .30, flash: .034, boxLw: 1.5, per: q => '「」'.includes(q.c) ? { nobox: true } : {} }); }, { gain: 1.12 });
}
/** 镜前浮尘：三层视差，缓缓下沉，最近一层虚成淡光斑 */
const motes = (g, t, k) => g.gen('vec3 c=vec3(0.);for(int i=0;i<3;i++){float n=float(i),z=170.+n*150.;vec2 q=(P+vec2(uX*(3.+n*4.),-uX*(9.+n*13.)))/z+n*17.3,e=floor(q);if(h21(e+11.3)<.52)continue;float h=h21(e+3.1),r=mix(1.,2.1,h)+n*n*3.4;vec2 d=(fract(q)-.16-.68*vec2(h,h21(e+7.7)))*z;c+=vec3(.60,.70,.75)*S(r,r*(n>1.5?.72:.35),length(d))*(n>1.5?.05:n>.5?.20:.42)*(.35+.65*h21(e+5.9));}o=vec4(c*uK,0.);', { uX: t, uK: k }, 'add', 'k3.mote');
const hush = (g, k) => g.gen('vec2 q=(P-vec2(192.,452.))/vec2(118.,205.);o=vec4(vec3(.012,.015,.017),1.)*S(1.45,.35,length(q))*.74*uK;', { uK: k }, 'over', 'k3.hush');
const web3 = glassWeb(31, { cx: HITP[0], cy: HITP[1], n: 13, skip: .46, jr: .5 });
const k3bg = g => plate(g, 'k.k3bg', () => shards(g, BOOM - 1e-4, false));
function k3(g, t) {
  const p = g.post; p.lb = LB; p.vig = .34; p.bloom = .5; const d = t - BOOM, f = fr(t, BOOM);
  if (f < -1) shards(g, t); else if (f < 1) { // 冲击帧（两帧）：双眼压成黑白，裂纹自击点放射
    shards(g, BOOM - 1e-4); g.pass(`uniform sampler2D uLn;uniform vec2 uC;void main(){vec3 k=src(P).rgb;float l=luma(k),g1=0.,g2=0.;for(int i=0;i<20;i++){float an=float(i)*2.39996;vec2 q=vec2(cos(an),sin(an))*sqrt((float(i)+.5)/20.);g1+=luma(src(P+q*9.).rgb);g2+=luma(src(P+q*46.).rgb);}g1/=20.;g2/=20.;
 float ink=S(.10,.20,(g1-l)/(g1+.08));float w=S(-.010,.010,l-max(.17,g2*.80))*(1.-ink),rd=S(.10,.22,k.r-max(k.g,k.b)*1.15);float d=length(P-uC),n=clamp(texture(uLn,P/vec2(1920.,1080.)).r*2.,0.,1.);
 w*=1.-S(330.,250.,P.x)*(1.-S(625.,640.,P.y)*S(735.,715.,P.y));vec3 c=vec3(mix(w,S(.20,.15,g1*.6+g2*.4),n));c=mix(c,vec3(1.,.0,.075),rd*(1.-n));o=vec4(c*1.3,1.);}`, { uLn: webTex(g, 'k3', web3, { w: 1.15, near: 7, far: 1.6 }).line, uC: HITP }, 'k3.hit'); p.bloom = 0; p.vig = 0; p.grain = 0; g.ink(c => sigh(c, t, 'k3', { x: 196, y: 380 }), { gain: 1.3 }); return;
  } else {
    g.tex(k3bg(g), { screen: true, a: 1, fx: 'c*=uD;', u: { uD: lerp(1, .80, E.outCubic(clamp(d / .3))) } });
    const w = clamp(d / .20); g.gen('float l=length(P-uC);float a=exp(-pow((l-uR)/9.,2.)),b=exp(-pow((l-uR+46.)/34.,2.));o=vec4((vec3(1.,1.06,1.08)*a*.9+vec3(.42,.52,.56)*b*.5)*uK+vec3(.55,.66,.70)*exp(-l*l/90000.)*uK*.5,0.);', { uC: HITP, uR: 90 + 1350 * E.outCubic(w), uK: .45 * Math.pow(1 - w, 1.5) }, 'add', 'k3.wave');
    motes(g, t, .8); field(g).cloud.render(g, T03K(g), { dt: d + .012, dof: 10 });
    g.ink(c => { const q = E.outExpo(clamp(d / .13)), z = lerp(1.55, 1, q) + .018 * Math.exp(-d * 9) * Math.sin(d * 70), s = 452; c.save(); c.translate(960, 548); c.scale(z, z); c.translate(-960, -548); lyric(c, t, { id: 'k3', from: 3, to: 4, per: () => ({ nobox: d > .05 }), cells: [{ c: '厌', i: 0, x: 960, y: 548, w: s * .94, h: s, k: 1 }], size: s, sx: .94, pop: .1, flash: .034, life: .22, boxLw: 3 }); c.restore(); if (d > .05) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const e = E.outExpo(clamp((d - .05) / .13)), X = 960 + sx * (s * .47 + lerp(120, 26, e)), Y = 548 + sy * (s * .5 + lerp(90, 14, e)); c.strokeStyle = c.fillStyle = '#f2f8fa'; ln(c, X, Y, X - sx * 34, Y, 3); ln(c, X, Y, X, Y - sy * 34, 3); dot(c, X - sx * 13, Y - sy * 13, 4.4); } }, { gain: 1.2 });
    p.exp = 1 + ([0, 1.1, .55, .28, .12][f] ?? 0); g.shake([[BOOM, 34, .26]], 5);
  }
  if (d >= 0) hush(g, 1); g.ink(c => sigh(c, t, 'k3', { x: 196, y: 380 }), { gain: 1.1 });
}

// ============================================================ K4 碎粒聚成准星
function k4(g, t) {
  const p = g.post, d = t - T4, K = line('k4').times.slice(1, 11), lk = t - LOCK; p.lb = LB; p.vig = .36; p.bloom = .5;
  const bg = k3bg(g); g.tex(soft(g, 'k.k3bg', bg, 22), { screen: true, fx: 'c*=uD;', u: { uD: lerp(.80, .66, E.outCubic(clamp(d / .5))) } }); g.gen('vec2 q=(P-vec2(960.,540.))/vec2(560.,470.);float l=length(q);o=vec4(vec3(.105,.135,.148)*exp(-l*l*1.3)*uK,0.);', { uK: E.outCubic(clamp(d / .4)) }, 'add', 'k4.air');
  const sw = E.outCubic(clamp(d / .30)); g.ink(c => { c.globalAlpha = .55 * (1 - .6 * clamp((t - 146.72) / .2)); ring(c, 960, 540, 330, 1.1, '#e6f1f4', -PI / 2, -PI / 2 + TAU * sw); if (sw < 1) { const a = -PI / 2 + TAU * sw; c.globalAlpha = 1; dot(c, 960 + Math.cos(a) * 330, 540 + Math.sin(a) * 330, 3.4, '#ffffff'); } }, { gain: 1.6 });
  motes(g, lk > .20 ? LOCK + .20 : t, .8); if (d < .95) field(g).cloud.render(g, T03K(g), { dt: t - BOOM + .012, kt: d, dof: 10 });
  if (d < .30) hush(g, 1 - d / .30); if (lk < 0) g.ink(c => {
    if (d < .08) sigh(c, t, 'k3', { x: 196, y: 380, a: 1 - d / .08 }); if (d < .055) { const u = d / .055; c.save(); c.translate(960, 548); c.scale(1 + .3 * u, Math.max(.014, 1 - E.inQuad(u))); c.fillStyle = '#f6fbfc'; glyph(c, '厌', 452, { weight: 900, sx: .94 }); c.restore(); }
    const q = E.ioCubic(clamp(d / .20)), e = 1 - q; if (e > .01) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = 960 + sx * 238 * e, Y = lerp(548, 540, q) + sy * 240 * e, L = 34 * Math.min(1, e * 2.2); c.strokeStyle = '#f2f8fa'; ln(c, X, Y, X - sx * L, Y, 3); ln(c, X, Y, X, Y - sy * L, 3); }
    if (d > .16) { c.globalAlpha = clamp((d - .16) / .04); dot(c, 960, 540, 3.2 + 3 * kick(t, T4 + .18, .22), '#f6fbfc'); }
  }, { gain: 1.2 });
  const land = K.map(q => { const u = clamp((t - q + .062) / .088), v = t - q - .026; return v < 0 ? [lerp(2.7, 1, E.inQuad(u)), 0, u <= 0 ? 0 : clamp(u * 2.2), .9] : [1 - .055 * Math.exp(-v * 26) * Math.cos(v * 60), kick(v, 0, .16, 1.8) * .55, 1, lerp(1, .80, clamp((v - .3) / .4))]; });
  const bl = lk < 0 ? clamp((lk + .035) / .035) * .55 : lerp(.55, 1, E.outBack(clamp(lk / .10), 2.2)), red = .10 * E.outCubic(clamp(lk / .16)), swp = clamp((d - .20) / .44);
  glassReticle(g, { x: 960, y: 540, R: 330, tiles: land, blade: [bl, kick(t, LOCK + .04, .26, 1.4)], red, ring: clamp(d / .2), sweep: swp, a: 1, sheen: .12 * d });
  g.ink(c => { K.forEach((q, i) => { const a = TILE_A(i), z = land[i][0]; if (t < q) return; lyric(c, t, { id: 'k4', from: 1 + i, to: 2 + i, cells: [{ c: K4TX[i], i: 0, x: 960 + Math.sin(a) * 330, y: 540 - Math.cos(a) * 330, w: 56, h: 56, k: 1 }], size: 56, pop: .3, flash: .034, life: .26, pad: .16, boxLw: 1.6, color: '#eef5f7', per: () => ({ s: z }), a: lerp(1, .78, clamp(lk / .2)) }); }); if (lk > -.01) reticleInk(c, { R: 330, k: clamp((lk + .01) / .17), red, letters: () => 0, core: Math.max(.002, smooth(.06, .20, lk)), pulse: kick(t, LOCK + .10, .2) }); }, { gain: 1.15 });
  g.shake([[LOCK, 13, .16], ...K.map(q => [q + .026, 2.2, .08])], 9); if (lk > .20) p.grainT = 44;
}

// ============================================================ 玻璃准星上的线稿（K4 末态 = K5 初态）
const K4TX = [...'わかってくれるでしょ'];
/** 细十字、密位、圆心点与字牌上的旧字。k 刻度自刃尖向心画出 0..1 */
function reticleInk(c, { x = 960, y = 540, R = 330, rot = 0, k = 1, red = 0, a = 1, letters = () => 1, core = 1, pulse = 0, face = 1 } = {}) {
  const mixc = (p, q, m) => `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], m))).join(',')})`, col = mixc([214, 228, 233], [255, 44, 62], clamp(red)), G = R * .036, tip = R * .44, r = R * .985;
  c.save(); c.translate(x, y); c.globalAlpha = a; c.strokeStyle = c.fillStyle = col;
  for (let q = 0; q < 4; q++) {
    c.save(); c.rotate(q * PI / 2); c.globalAlpha = a * (q === 3 ? face : 1); const e = lerp(r * .99, G, E.outCubic(k)); ln(c, 0, -r * .99, 0, -Math.max(e, G), 1.25);
    const N = 6, M = R * .064; for (let i = 1; i <= N; i++) { const p = i * M; if (p < e) continue; const maj = i % 2 === 0, w = R * (maj ? .030 : .016); ln(c, -w, -p, w, -p, maj ? 1.5 : 1.1); }
    for (let i = 1; i < 10; i++) { const p = tip + (r * .93 - tip) * i / 10; if (p < e) continue; const w = R * (.066 + (i % 5 ? 0 : .016)); ln(c, R * .052, -p, w, -p, 1); ln(c, -R * .052, -p, -w, -p, 1); } c.restore();
  }
  if (k > .55) { c.globalAlpha = a * smooth(.55, 1, k) * .7; ticks(c, 0, 0, R * .80, { n: 120, major: 10, s: R * .012, l: R * .028, w: 1 }); }
  c.globalAlpha = a;
  for (let i = 0; i < 10; i++) { const q = letters(i); if (q <= 0) continue; const an = TILE_A(i) + rot; c.save(); c.globalAlpha = a * q; c.rotate(an); c.translate(0, -R); c.rotate(-an); c.fillStyle = '#eef5f7'; glyph(c, K4TX[i], 56 * lerp(1, R / 330, .55), { weight: 900 }); c.restore(); }
  if (core > 0) { c.globalAlpha = a; dot(c, 0, 0, R * .011 * (1 + pulse * .8) + 1.2, mixc([250, 253, 255], [255, 30, 48], core)); } c.restore();
}

// ============================================================ K5 五帧五景别
const T5 = [147.86, 148.16, 148.46, 148.76, 149.06], ID5 = ['S01', 'S02', 'S03', 'D06', 'S04'], S5 = [.365, .57, .92, 1.46, 2.3], R5 = [330, 288, 232, 132, 124], HIT = T5[4];
const web5 = glassWeb(23, { cx: 960, cy: 540, n: 15 });
const BLUR5 = [9, 16, 26, 40, 58], OWN1 = [1290, 345]; // S01 的头是正的：开镜用她自己的太阳穴对准星
function k5(g, t) {
  const p = g.post; p.lb = LB; const i = idx(t, T5), dt = t - T5[i], f = fr(t, HIT), hitDt = t - HIT, frozen = hitDt > .30, tt = frozen ? HIT + .30 : t, d2 = tt - T5[i];
  const jolt = kick(tt, T5[i], .13, 2), s = S5[i] * (1 + (i < 4 ? .085 : .12) * jolt + (i < 4 ? .016 * d2 / .3 : 0)), R = stairs(tt, T5.slice(1), R5, .11) * (1 + .05 * jolt), red = stairs(tt, T5, [.10, .22, .40, .58, .78, 1], .1), blink = kick(t, T5[i], .17, 1.5);
  // 同片废墟：每推一档更大、更虚、更暗
  const bz = [1.0, 1.24, 1.6, 2.1, 2.8][i] * (1 + .03 * jolt), rp = ruinPlate(g); g.tex(soft(g, 'k.ruin', rp, BLUR5[i]), { x: 960, y: 540, s: bz, fx: 'c*=vec3(.80,.94,1.)*uDm*mix(1.,.42,S(300.,1080.,scr.x-620.));c*=.55+.45*S(960.,430.,scr.y);', u: { uDm: [.86, .74, .60, .48, .40][i] } });
  g.gen('vec2 q=(P-uC)/vec2(620.,430.);float l=length(q);vec3 c=vec3(.15,.20,.22)*exp(-l*l*1.7)*uK;float b=S(.30,.0,abs(dot(P-vec2(430.,128.),vec2(.80,-.60))/900.-.02))*S(1300.,0.,length(P-vec2(400.,60.)));c+=vec3(.13,.17,.185)*b*uK;o=vec4(c,0.);', { uC: [860, 470], uK: 1 - .13 * i }, 'add', 'k5.air');
  const v = i ? { x: 960, y: 540, s } : { x: 960 + (TEMPLE[0] - OWN1[0]) * s, y: 540 + (TEMPLE[1] - OWN1[1]) * s, s }, foot = v.y + (1616 - TEMPLE[1]) * s;
  const her = g.toTex(() => temple(g, ID5[i], v, { sat: .96, keep: 1, exp: [1.10, 1.12, 1.12, 1.12, 1.16][i], con: 1.10, mul: [.97, 1, 1.02], rim: { c: '#d8eef5', w: 3 + i * 1.6, k: .75, dir: [-.62, -.78] }, rim2: { c: '#ff2a3c', w: 3 + i * 2, k: .10 + .16 * i, dir: [1, -.15] }, grad: { p: [0, 560 + 60 * i, 0, Math.min(foot, 1120)], a: [1, 1, 1], b: [.20, .23, .26] } }));
  bladeRing(g, her.texture, { r0: [505, 470, 440, 415, 420][i] * (1 - .05 * jolt), len: [430, 480, 540, 620, 700][i], flash: blink * (i === 4 ? 0 : .95), a: 1, red: [.0, .05, .12, .22, .3][i], seed: 4, face: [v.x + (1200 - TEMPLE[0]) * s, v.y + 30 * s], zoom: [1.25, 1.1, 1, .9, .8][i], spin: i * .02, dim: [1610, 470, 620, i > 1 ? .22 : i ? .5 : .8] });
  g.tex(her.texture, { screen: true }); g.free(her);
  // 玻璃准星套在太阳穴上
  const rotR = stairs(tt, T5.slice(1), [0, 1, 2, 3, 4], .13, E.outExpo) * TAU / 10, tiles = Array.from({ length: 10 }, (_, k) => [1, blink * .5, 1, [.78, .66, .56, .5, .46][i]]);
  glassReticle(g, { x: 960, y: 540, R, rot: rotR, tiles, blade: [1, blink * .7], red, ring: 1, a: 1 });
  g.ink(c => reticleInk(c, { R, rot: rotR, red, letters: () => [.62, .30, 0, 0, 0][i], pulse: blink, face: .42 }), { gain: 1.15 });
  // 「その头」：持枪一侧的暗空，斜落排开，一字比一字大
  const grow = 1 + .035 * (stairs(tt, T5.slice(2), [0, 1, 2, 3], .16));
  g.cam2({ cx: 960, cy: 540, z: grow * (1 + .02 * jolt) }, () => {
    const hd = clamp((t - 148.76) / .1), hp = t >= 148.76 ? 1 : 0; if (hp) g.gen('vec2 q=(P-uC)/vec2(330.,300.);o=vec4(vec3(.62,.02,.055)*exp(-dot(q,q)*1.6)*uK,0.);', { uC: [960 + 682 * grow, 540 + 188 * grow], uK: .34 * hd * (1 + 1.2 * kick(t, 148.76, .25)) }, 'add', 'k5.halo');
    g.ink(c => { lyric(c, t, { id: 'k5', from: 0, to: 3, cells: [{ c: 'そ', i: 0, x: 1396, y: 254, w: 150 * .88, h: 150, k: 150 / 340 }, { c: 'の', i: 1, x: 1548, y: 428, w: 220 * .88, h: 220, k: 220 / 340 }, { c: '头', i: 2, x: 1642, y: 728, w: 340 * .9, h: 340, k: 1 }], size: 340, sx: .9, pop: .22, life: .30, flash: .034, boxLw: 2, per: (q, d) => q.i === 2 ? { color: d < .034 ? '#ff2a3c' : '#f6fafb', nobox: true } : {} });
      if (hp) { const k = E.outExpo(clamp((t - 148.76) / .14)), w = 340 * 1.0, z = lerp(1.35, 1, k); c.strokeStyle = C.red; c.lineWidth = 11; c.strokeRect(1642 - w * z / 2, 728 - w * z / 2 - 4, w * z, w * z); c.lineWidth = 1.5; c.strokeRect(1642 - w * z / 2 - 13, 728 - w * z / 2 - 17, w * z + 26, w * z + 26); } }, { gain: 1.18 });
  });
  if (i === 4) {
    const grown = f < 2 ? 0 : lerp(520, 2600, E.outCubic(clamp((hitDt - .03) / .10))), wave = clamp((hitDt - .03) / .27), br = frozen ? .5 + .5 * Math.sin((t - HIT - .30) * TAU / .55) : .5;
    if (f >= 2) shatter(g, webTex(g, 'k5', web5), { R: grown, amp: 17 + 26 * kick(t, HIT + .03, .16, 2), ca: .20, shade: .40, line: 1.15, flake: .85, red: .70 + .20 * br, glow: .22, ring: [120 + 1500 * E.outCubic(wave), 1.25 * Math.pow(1 - wave, 1.3)] });
    star(g, 960, 540, 560 + 260 * kick(t, HIT, .3), f < 2 ? 0 : 1.0 + 1.1 * kick(t, HIT + .03, .22, 2), { red: .5 });
    if (f === 1) { p.inv = 1; p.sat = 0; p.con = 1.25; }
  }
  const hits = T5.slice(1, 4).map((q, k) => [q, 7 + 4 * k, .13]); hits.push([HIT + .03, 40, .27]); const sh = shake(tt, hits, 5); p.x += sh.x; p.y += sh.y; p.rot += sh.r; p.vig = .30; p.bloom = .5; p.grain = .04; if (hitDt > 0) p.grainT = 71; if (f === 0) { p.flash = [1, 1, 1, 1]; p.vig = p.grain = 0; } return { v, i };
}

// ============================================================ K6 四块幕布
function k6(g, t) {
  k5(g, Math.min(t, 149.655)); const p = g.post, u = t - 149.66, kv = E.inCubic(clamp((u - .005) / .185)), kh = E.inCubic(clamp((u - .055) / .150)), T = lerp(128, 540, kv), B = lerp(952, 540, kv), L = lerp(0, 960, kh), R = lerp(1920, 960, kh), shut = kv >= 1 || kh >= 1, af = u - .190;
  g.ink(c => lyric(c, t, { id: 'k5', from: 3, to: 4, cells: [{ c: 'を', i: 0, x: 1372, y: 742, w: 236, h: 262, k: 1 }], size: 262, sx: .9, pop: .16, flash: .034, life: .2, boxLw: 2 }), { gain: 1.2 });
  g.ink(c => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 1920, T); c.fillRect(0, B, 1920, 1080 - B); c.fillRect(0, 0, L, 1080); c.fillRect(R, 0, 1920 - R, 1080); if (shut) return;
    c.strokeStyle = '#f2f9fb'; c.fillStyle = '#ffffff'; const o = 34; if (kv > .002) { ln(c, L - o, T, R + o, T, 1.8); ln(c, L - o, B, R + o, B, 1.8); } if (kh > .002) { ln(c, L, T - o, L, B + o, 1.8); ln(c, R, T - o, R, B + o, 1.8); }
    if (kv > .002) for (const x of [L, R]) for (const y of [T, B]) c.fillRect(x - 3.5, y - 3.5, 7, 7);
  }, { gain: 1.35 });
  if (shut) { const k = clamp(1 - af / .058), w = lerp(26, 620, Math.pow(k, 2.2)); g.fill('#000'); if (af < .058) { g.gen('vec2 q=P-vec2(960.,540.);float h=exp(-abs(q.y)/1.5)*exp(-pow(abs(q.x)/uW,3.));float r=length(q);o=vec4(vec3(.93,.99,1.)*(h*1.9*uK+exp(-r*r/60.)*2.2*uK+exp(-r/30.)*.22*uK),0.);', { uW: w, uK: Math.pow(k, .6) }, 'add', 'k6.slit'); } p.grain = 0; p.vig = 0; p.bloom = af < .058 ? .4 : 0; p.rot = p.x = p.y = 0; }
}

// ============================================================ 竖排「击ち拔いて」与测绘框（K7 静止，K8 被吞）
const C7 = [1010, 497], WIN = [392, 40, 1872, 1040], FRM = [48, 40, 1872, 1040], COL = { x: 220, s: 186, y: i => 165 + i * 187.5 }, F1 = 1 / 60;
/** 三道横穿字列的裂线：[起点,终点,出现时刻,下半滑向] */
const SCAR = [[[392, 92], [48, 246], 149.96, 1], [[392, 418], [48, 286], 150.56, -1], [[392, 452], [48, 640], 150.71, 1]];
const scarPath = SCAR.map(([a, b], j) => { const R = rng(70 + j), n = 9, o = []; for (let i = 0; i <= n; i++) { const k = i / n, w = Math.sin(PI * k) * 13; o.push([lerp(a[0], b[0], k + (i && i < n ? (R() - .5) * .05 : 0)), lerp(a[1], b[1], k) + (R() - .5) * w]); } return o; });
const slipOf = (t, j) => { const T = [149.96, 150.56, 150.71], b = [[10, 20, 32], [0, 14, 27], [0, 0, 23]][j]; let v = 0; T.forEach((q, i) => { if (t >= q && b[i]) v = lerp(v, b[i], E.outExpo(clamp((t - q) / .10))); }); return v * SCAR[j][3]; };
/** 竖排：被裂线劈开的字分两半各自滑开 */
function column(c, t, { color = '#f3f8fa', upto = 5, a = 1, life = .26 } = {}) {
  const cell = i => [{ c: line('k5').chars[4 + i], i: 0, x: COL.x, y: COL.y(i), w: COL.s * .92, h: COL.s, k: 1 }], draw = i => lyric(c, t, { id: 'k5', from: 4 + i, to: 5 + i, cells: cell(i), size: COL.s, sx: .92, pop: .14, flash: .034, life, color, a, boxLw: 1.8 });
  for (let i = 0; i < upto; i++) {
    const S = SCAR[i], d = S ? slipOf(t, i) : 0; if (!S || Math.abs(d) < .3) { draw(i); continue; }
    const P = scarPath[i], [a0, b0] = [P[0], P[P.length - 1]], L = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]), dx = (a0[0] - b0[0]) / L, dy = (a0[1] - b0[1]) / L;
    for (const q of [-1, 1]) { c.save(); c.translate(dx * d * q * .5, dy * d * q * .5 + q * 1.6); c.beginPath(); P.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineTo(b0[0] - 300, b0[1] + q * 400); c.lineTo(a0[0] + 300, a0[1] + q * 400); c.closePath(); c.clip(); draw(i); c.restore(); }
  }
}
function scars(c, t, col = '#eaf5f8', a = 1) { // 裂线本身：白芯，两端收细，带几根短叉
  SCAR.forEach(([, , t0], j) => { const k = E.outExpo(clamp((t - t0 + F1) / .07)); if (k <= 0) return; const P = scarPath[j], R = rng(90 + j); c.strokeStyle = col; c.lineCap = 'round'; for (let i = 1; i < P.length; i++) { if ((i - 1) / (P.length - 1) > k) break; c.globalAlpha = a; ln(c, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], lerp(2.6, 1.1, i / P.length) + 1.6 * kick(t, t0, .12)); if (i < P.length - 1 && R() < .6) { const s = R() < .5 ? -1 : 1, l = 14 + 34 * R(); c.globalAlpha = a * .75; ln(c, P[i][0], P[i][1], P[i][0] - l, P[i][1] + s * l * (.5 + R()), .9); } } c.globalAlpha = 1; });
}
/** 测绘框、标尺、读数 */
function survey(c, t, { col = '#93a4ac', hi = '#e6f0f3', a = 1, rule = 1, lw = 1.2, off = 0 } = {}) {
  const [x0, y0, x1, y1] = FRM; c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(x0, y0, x1 - x0, y1 - y0); ln(c, WIN[0], y0, WIN[0], y1, lw); corners(c, x0, y0, x1 - x0, y1 - y0, 26, lw + 1.6, hi); c.globalAlpha = a * rule;
  ruler(c, { x: WIN[0], y: y0 - 6 - off, len: 1480, step: 14.8, major: 10, mid: 5, s: 5, l: 12, side: -1, col }); ruler(c, { x: WIN[0], y: y1 + 6 + off, len: 1480, step: 14.8, major: 10, mid: 5, s: 5, l: 12, side: 1, col }); ruler(c, { x: x1 + 6 + off, y: y0, len: 1000, dir: 'v', step: 12.5, major: 10, mid: 5, s: 5, l: 12, side: 1, col });
  c.fillStyle = hi; mono(c, 'F ' + String(Math.floor(t * 60 + 1e-3)).padStart(6, '0'), x1 - 14, y1 - 14, { size: 13, align: 'r', color: hi, track: .1 }); mono(c, `T 02:${(t - 120).toFixed(2)}`, x1 - 14, y1 - 32, { size: 12, align: 'r', color: col, track: .1 }); mono(c, '+', x0 + 10, y1 - 12, { size: 13, color: col }); c.globalAlpha = 1;
}
const web7 = glassWeb(47, { cx: C7[0], cy: C7[1], n: 9, a0: PI - 1.38, a1: PI + 1.38, rad: [26, 62, 116, 190, 286, 410, 560, 740, 960, 1240], jr: .40, skip: .30, fork: .2 });
/** 裂隙光网：青红光脉垫底、白芯裂线、碎面吃光 */
const veins = (g, R, k, a = 1) => { const T = webTex(g, 'k7', web7, { near: 3.6, far: 1.1, fade: 820 }); g.tex(T.line, { blend: 'add', a, fx: `vec2 p=uv*vec2(1920.,1080.),d=p-uC.xy;float l=length(d);float I=S(uR,uR-130.,l);vec3 k=texture(tMap,uv).rgb*I;float g1=textureLod(tMap,uv,2.).r*I,g2=(textureLod(tMap,uv,3.6).r+textureLod(tMap,uv,4.8).r+textureLod(tMap,uv,5.8).r)*.4*I;vec3 mc=texture(uCl,uv).rgb*2.-1.;float an=atan(d.y,-d.x);float se=sin(an*6.1+.6)+.55*sin(an*13.7+l*.004+2.);vec3 hu=mix(vec3(.06,.80,.88),vec3(1.,.035,.115),S(-.12,.12,se));
   c=hu*(g1*1.05+g2*2.1)*uK+vec3(.95,1.,1.)*k.r*(.42+.75*uK)+vec3(.72,.90,.96)*k.g*(.22+.40*uK)+mix(hu,vec3(.62,.80,.88),.6)*pow(max(mc.z,0.),2.6)*.15*uK*I*exp(-l/620.);a=0.;`, u: { uC: C7, uR: R, uK: k, uCl: T.cell } }); };
/** 放射速度线：自裂心向 ang 方向的扇面 */
const streaks = (g, k, { x = C7[0], y = C7[1], ang = PI, spread = 1.15, seed = 1, r0 = 240, out = 0, col = [.93, .985, 1.], full = 0 } = {}) => { if (k > 0) g.gen('uniform vec4 uA,uB,uC;void main(){vec2 q=P-uA.xy;float l=length(q),an=atan(q.y,q.x)-uA.z;an=mod(an+PI,TAU)-PI;float fan=mix(S(uA.w,uA.w*.55,abs(an)),1.,uB.w);float v=0.;for(int i=0;i<3;i++){float N=46.+float(i)*57.;float s=(an+PI)*N/TAU*2.;float k=floor(s);float h=h21(vec2(k,uB.x+float(i)*7.)),h2=h21(vec2(k+31.,uB.x));if(h<.56)continue;float w=(.10+.34*h2)*S(uB.y*(.5+1.4*h2),uB.y*(.5+1.4*h2)+520.,l);float d=abs(fract(s)-.5);v=max(v,S(w,w*.35,d)*S(uB.z*(.6+.8*h2),uB.z*(.6+.8*h2)+160.,l)*(.35+.65*h));}o=vec4(uC.rgb*v*fan*uC.a,0.);}', { uA: [x, y, ang, spread], uB: [seed, r0, out, full], uC: [...col, k] }, 'add', 'k.streaks'); };

// ============================================================ K7 先蓄后放
/** 取线：比邻域暗的墨线 → ik（按相对明度差，深色处也连贯）。uE = [阈值, 亮度, 邻域半径 px, 外形描边 px] */
const DOG = `float g0=0.,w0=0.,g1=0.,g2=0.;vec2 e1=1./uSz;
 for(int k=0;k<9;k++){vec2 q=vec2(float(k%3)-1.,float(k/3)-1.);float w=exp(-dot(q,q)*.6);vec4 z=textureLod(tMap,uv+q*.9*e1,0.);g0+=(luma(z.rgb)+(1.-z.a)*.5)*w;w0+=w;}g0/=w0;
 for(int k=0;k<18;k++){float an=float(k)*2.39996;vec2 q=vec2(cos(an),sin(an))*sqrt((float(k)+.5)/18.)*uE.z*e1;vec4 z=textureLod(tMap,uv+q,.3);g1+=luma(z.rgb)+(1.-z.a)*.5;z=textureLod(tMap,uv+q*2.6,1.5);g2+=luma(z.rgb)+(1.-z.a)*.5;}g1/=18.;g2/=18.;
 float ik=max(S(uE.x,uE.x+.11,(g1-g0)/(g1+.10)),S(uE.x*2.6,uE.x*2.6+.16,(g2-g0)/(g2+.10)))*S(.5,.9,A0);`;
const T7 = [149.96, 150.56, 150.71], S7 = .70, HALF = [149.96, 150.11, 150.26, 150.41];
function k7(g, t) {
  const p = g.post, i = idx(t, T7), dt = t - T7[i], f7 = fr(t, T7[2]), neg = i === 2 && f7 < 2, id = ['S05', 'S06', 'S07'][i];
  const lv = i ? [0, 1.25, .92][i] + .9 * kick(t, T7[i], .14) : stairs(t, HALF, [.0, .20, .42, .70, 1.02], .05), R = stairs(t, [...HALF, T7[1], T7[2]], [140, 330, 440, 570, 720, 960, 1400], .07);
  const z = i === 0 ? stairs(t, HALF.slice(1), [1, 1.014, 1.032, 1.054], .15, E.outCubic) + .02 * clamp(dt / .6) : lerp([0, 1.074, 1.15][i], [0, 1.15, 1.255][i], E.outBack(clamp(dt / .105), 2.4)), hold = i === 2 && dt > .20, q = i ? Math.exp(-Math.min(dt, .2) * 19) * [0, 30, 46][i] * (hold ? 0 : 1) : 0, jx = i ? q * Math.cos(dt * 62) : 0, jy = i ? q * .34 * Math.sin(dt * 71 + 1) : 0;
  g.fill('#000'); const view = { x: C7[0] + (TEMPLE[0] - CORE[0]) * S7, y: C7[1] + (TEMPLE[1] - CORE[1]) * S7, s: S7 };
  g.cam2({ cx: C7[0], cy: C7[1], z, x: Math.max(jx, -8), y: jy }, () => {
    if (neg) { // 反相冲击帧：纯黑底，碎片与人物只剩纯白剪影
      if (f7) g.ink(c => { c.fillStyle = '#fff'; const Q = rng(9); for (let k = 0; k < 90; k++) { const a = PI + (Q() - .5) * 2.7, r = 330 + 500 * Q(), w = .003 + .017 * Q() * Q(); c.beginPath(); c.moveTo(C7[0] + Math.cos(a) * r, C7[1] + Math.sin(a) * r); c.lineTo(C7[0] + Math.cos(a - w) * 1700, C7[1] + Math.sin(a - w) * 1700); c.lineTo(C7[0] + Math.cos(a + w) * 1700, C7[1] + Math.sin(a + w) * 1700); c.fill(); } });
      temple(g, 'S07', view, { sharp: 0, fx: 'float A0=a;' + DOG + 'c=vec3(1.-ik*uF)*1.8;a=S(.35,.6,a);', u: { uF: f7 ? 1 : 0, uE: [.09, 0, 6, 0] } });
    } else {
      g.gen('vec2 q=P-uC.xy;float an=atan(q.x-60.,q.y+720.);float b=S(.34,.0,abs(an+.05))*S(1150.,60.,q.y+600.);float n=fbm(vec2(an*9.,1.7))*.6+.4;float l=length(q);o=vec4(vec3(.085,.115,.128)*b*n*(.7+.5*uK)+vec3(.05,.066,.073)*exp(-l*l/160000.)*uK,0.);', { uC: C7, uK: lv }, 'add', 'k7.top');
      veins(g, R, lv);
      if (i === 1 || i === 2 && dt < .16) temple(g, 'S05', view, { a: (i === 1 ? 1 : 1 - dt / .16) * .95, blend: 'add', fx: 'float mz=S(940.,880.,px.x)*S(-10.,50.,700.+(880.-px.x)*.86-px.y);float mx=max(c.r,max(c.g,c.b));c*=S(.42,.80,mx)*mz*1.7;a*=mz*S(.42,.80,mx);' });
      if (i && t < 150.71 - F1 + 1e-4 || i === 2) streaks(g, 1.15 * kick(t, T7[i] - F1, .17, 1.4), { seed: 3 + i * 5, r0: 300, out: 200 + 1500 * (dt + F1) });
      temple(g, id, view, { sat: 1, keep: 1, exp: 1.06 + .5 * (i ? kick(t, T7[i], .07) : 0), con: 1.20, mul: [.95, 1, 1.03], rim: { c: '#eef9fc', w: 8, k: 1.05, dir: [.12, -1] }, rim2: { c: i ? '#ff2a3c' : '#35e0e6', w: 7, k: .30 + .42 * lv, dir: [-1, .12] }, grad: { p: [0, 120, 0, 1010], a: [1.10, 1.13, 1.15], b: [.10, .12, .14] }, fx: 'float cz=S(930.,880.,px.x)*S(-10.,46.,700.+(880.-px.x)*.86-px.y)*S(.22,.62,max(c.r,max(c.g,c.b)));c*=1.+cz*uG;', u: { uG: i ? .55 : lerp(-.15, 1.1, clamp(lv)) } });
    }
    const jet = []; for (const [k, n, sp, sz] of [[1, 95, 1.5, [22, 190]], [2, 150, 1.75, [24, 290]]]) { const d = t - T7[k] + F1; if (d >= -1e-4 && d < .5) jet.push({ x: C7[0], y: C7[1], dt: Math.max(d, .004), n, ang: PI, spread: sp * 1.35, v: [1500, 7600], z: [-250, k === 2 ? 2600 : 1700], size: sz, life: .36, drag: 6.5, seed: 11 + k, r0: 170, twist: 1.1, col: .15, avoid: [1255, 330, 190] }); }
    if (i === 0 && t >= T7[1] - F1 - 1e-4) streaks(g, 1.2, { seed: 8, r0: 260, out: 60 }); if (i === 1 && t >= T7[2] - F1 - 1e-4) streaks(g, 1.4, { seed: 13, r0: 240, out: 40 });
    if (jet.length) spray(g, jet, { sil: neg ? 1 : 0 });
    if (neg) g.pass('vec3 k=src(P).rgb;o=vec4(S(.10,.86,k)*1.35,1.);', {}, 'k7.neg');
  });
  // 框外纹丝不动：窗外盖黑，再画测绘框、标尺、读数、竖排与横穿字列的裂线
  g.ink(c => { c.fillStyle = '#000'; c.fillRect(0, 0, WIN[0], 1080); c.fillRect(0, 0, 1920, WIN[1]); c.fillRect(0, WIN[3], 1920, 60); c.fillRect(WIN[2], 0, 60, 1080); if (neg && f7 === 0) { c.strokeStyle = C.red; c.lineWidth = 20; c.strokeRect(WIN[0] + 10, WIN[1] + 10, WIN[2] - WIN[0] - 20, WIN[3] - WIN[1] - 20); } });
  g.ink(c => { survey(c, t, neg ? { col: C.red, hi: '#ff2a3c', lw: 2.2 } : {}); column(c, t, { upto: 3 }); scars(c, t, neg ? '#ffffff' : '#eaf5f8'); }, { gain: 1.12 });
  p.vig = 0; p.bloom = neg ? .15 : .5; p.thr = .95; p.grain = neg ? 0 : .03; if (hold) p.grainT = 31;
}

// ============================================================ K8 测绘框化作细线光阑
const IZ = 1.12, RBK = 760, PHI = r => (455 - r) / 455 * 1.2, T8 = [150.86, 151.16, 151.26, 151.39];
const rOf = t => t < T8[2] ? stairs(t, [T8[0], T8[1]], [520, APER[3], APER[5]], .10) - 6 * Math.max(0, kick(t, T8[0] + .10, .10, 1), kick(t, T8[1] + .10, .08, 1)) * Math.sin(t * 90) : lerp(APER[5], 0, E.inQuad(clamp((t - T8[2]) / (T8[3] - T8[2]))));
const phOf = t => stairs(t, [T8[0], T8[1]], [-.42, 0, TAU / 18], .10) + (t > T8[2] ? 1.55 * E.inQuad(clamp((t - T8[2]) / .13)) : 0);
/** 第 i 片刃线上参数 k(0..1) 处的画面点 */
function blade(i, k, r, ph) { const q = RBK - r, al = i * TAU / 9 + PHI(Math.min(r, 455)) + ph, d = -TAU / 18 + (PI * .82 + TAU / 18) * k, rho = -q * Math.cos(d) + Math.sqrt(Math.max(0, RBK * RBK - (q * Math.sin(d)) ** 2)); return [C7[0] + Math.cos(al + d) * rho * IZ, C7[1] + Math.sin(al + d) * rho * IZ]; }
const EDGE = [[[48, 40], [1872, 40]], [[1872, 40], [1872, 1040]], [[1872, 1040], [48, 1040]], [[48, 1040], [48, 40]]]; // 上右下左，均顺时针
function k8(g, t) {
  const p = g.post; g.fill('#000'); Object.assign(p, { grain: 0, vig: 0, bloom: .30, thr: 1.0 }); const r = rOf(t), ph = phOf(t), shut = t >= T8[3], n = 96;
  if (!shut) {
    const m = E.outExpo(clamp((t - T8[0]) / .13)), ex = E.outExpo(clamp((t - T8[0]) / .11)), base = PHI(APER[3]), home = [-PI / 2, 0, PI / 2, PI].map(a => { const x = Math.round((a - base) / (TAU / 9)); return ((x % 9) + 9) % 9; });
    // 孔心猩红：收到最小时透出
    const rk = smooth(APER[7] + 12, 20, r); if (rk > 0) g.gen('vec2 q=P-uC;float d=length(q);float in1=S(uR*1.03,uR*.90,d);o=vec4(vec3(1.,.035,.10)*(in1*(.30+1.15*exp(-pow(d/(uR*.62),2.)))+exp(-max(d-uR,0.)/30.)*.34)*uK,0.);', { uC: C7, uR: Math.max(r * IZ, 1), uK: rk }, 'add', 'k8.red');
    // 竖排：不缩小，刃边扫过即被切掉
    if (t < T8[2] + .078) g.ink(c => {
      column(c, t, { life: t > T8[2] ? .09 : .26 }); scars(c, t, '#dfeaee', .9);
      if (t > T8[2]) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; const N = Math.ceil((t - T8[2]) / .0042); for (let i = 0; i < 9; i++) { let A = null; for (let s = 0; s <= N; s++) { const q = lerp(T8[2], t, s / N), rq = rOf(q), pq = phOf(q), Bp = []; for (let k = 0; k <= 16; k++) Bp.push(blade(i, .40 + .60 * k / 16, rq, pq)); if (A && Bp.some(v => v[0] < 420)) { c.beginPath(); A.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); for (let k = 16; k >= 0; k--) c.lineTo(Bp[k][0], Bp[k][1]); c.closePath(); c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke(); } A = Bp; } } c.globalCompositeOperation = 'source-over'; }
    }, { gain: 1.12 });
    g.ink(c => {
      c.lineCap = 'round'; const hot = Math.max(kick(t, T8[0], .16), kick(t, T8[1], .16)), far = smooth(T8[2] - .02, T8[2] + .05, t);
      for (let i = 0; i < 9; i++) {
        const e = home.indexOf(i), rq = e >= 0 ? r : lerp(1100, r, ex), pq = e >= 0 ? ph : ph - .9 * (1 - ex), P = []; for (let k = 0; k <= n; k++) { const b = blade(i, k / n, rq, pq); if (e >= 0 && m < 1) { const [u, v] = EDGE[e], q = k / n; b[0] = lerp(lerp(u[0], v[0], q), b[0], m); b[1] = lerp(lerp(u[1], v[1], q), b[1], m); } P.push(b); }
        // 环内一笔到底；环外的长刃只在合拢时亮出，像镰刀一样扫过字列
        let cut = P.findIndex(v => Math.hypot(v[0] - C7[0], v[1] - C7[1]) > 520 * IZ); if (cut < 0) cut = n; const run = (a, b, al) => { if (al <= .01 || b <= a) return; c.globalAlpha = al; c.beginPath(); for (let k = a; k <= b; k++) k > a ? c.lineTo(P[k][0], P[k][1]) : c.moveTo(P[k][0], P[k][1]); c.stroke(); };
        c.strokeStyle = '#f2f9fb'; c.lineJoin = 'round'; c.lineWidth = 2.1 + 1.5 * hot; run(0, cut, 1); c.lineWidth = 1.7; run(cut, n, Math.max(e >= 0 ? 1 - m : 0, far));
      }
      // 外圈与刻度：标尺散去、收成环刻
      const ro = 520 * IZ, a = ex * (1 - smooth(T8[2] + .05, T8[3], t)); if (a > 0) { c.globalAlpha = a * .85; ring(c, C7[0], C7[1], lerp(900, ro, ex), 1.3, '#dbe6ea'); c.globalAlpha = a * .6; ring(c, C7[0], C7[1], lerp(940, ro + 30, ex), 1, '#9fb0b8'); ticks(c, C7[0], C7[1], lerp(900, ro, ex), { n: 180, major: 10, s: 9, l: 20, w: 1, inn: false, a0: ph, col: '#b9c7cd' }); }
      if (m < 1) { c.save(); survey(c, t, { a: 0 }); c.restore(); }
    }, { gain: 1.2 });
    if (t < T8[0] + .10) g.ink(c => { const k = E.outCubic((t - T8[0]) / .10); c.globalAlpha = 1 - k; const o = 60 * k; ruler(c, { x: WIN[0], y: 34 - o, len: 1480, step: 14.8, s: 5, l: 12, side: -1, col: '#93a4ac' }); ruler(c, { x: WIN[0], y: 1046 + o, len: 1480, step: 14.8, s: 5, l: 12, side: 1, col: '#93a4ac' }); ruler(c, { x: 1878 + o, y: 40, len: 1000, dir: 'v', step: 12.5, s: 5, l: 12, side: 1, col: '#93a4ac' }); ln(c, WIN[0], 540 - 500 * (1 - k), WIN[0], 540 + 500 * (1 - k), 1.2, '#93a4ac'); });
  } else {
    const k = kick(t, T8[3], .07, 2); g.gen('uniform vec4 uK;uniform vec2 uC;void main(){float d=length(P-uC);vec3 c=vec3(1.,.07,.13)*(S(uK.x+1.,uK.x-1.,d)*1.55+exp(-d/34.)*uK.y+exp(-d/150.)*uK.y*.30);o=vec4(c,1.);}', { uK: [11 * (1 + .5 * k), .10 + .9 * k, 0, 0], uC: C7 }, 'add', 'k8.dot'); p.bloom = .7; p.thr = .92;
  }
  // 光圈读数（A1 同一套版面）：逐档跳变，合死一瞬转猩红，随即归零
  const j = t < T8[1] ? 3 : t < T8[2] ? 5 : Math.min(8, 6 + Math.floor((t - T8[2]) / .043)), pop = 1 + .10 * Math.max(kick(t, T8[0], .1), kick(t, T8[1], .1), t > T8[2] ? kick((t - T8[2]) % .043, 0, .043) : 0), col = shut ? '#ff2a3c' : '#eef6f8';
  if (t < T8[3] + .034) g.ink(c => { c.save(); c.translate(410, 100); c.scale(pop, pop); serif(c, 'f', 0, -5, { size: 34, weight: 200, color: col }); serif(c, FN[j], 21, 0, { size: 92, weight: 900, sx: .84, track: -.03, color: col }); c.restore(); if (!shut) FN.forEach((f, q) => { const on = q === j; c.globalAlpha = on ? 1 : .6; c.fillStyle = on ? '#ffffff' : '#7d8c94'; c.fillRect(412 + q * 9, 160, on ? 2.6 : 1, on ? 15 : 8); }); c.globalAlpha = 1; }, { gain: 1.15 });
}

// ============================================================ K9 逐拍减法 → 五个破框巨字
const T9 = [151.46, 151.75, 152.05, 152.35, 152.44], KN = [152.66, 153.11, 153.56], GAP = [975, 372], CORE7 = [C7[0], C7[1]];
/** 字面墨迹框（每 1000 em，基线原点、水平居中） */
const INK = { 击: [-484, 484, -859, 94], ち: [-422, 391, -812, 63], 拔: [-484, 500, -859, 94], い: [-453, 438, -719, 0], て: [-453, 406, -750, 47] };
/** 五个巨字的落位（墨迹撑满的矩形）：上二下三，外侧全部顶破画框，字与字只隔一道黑缝，画心留竖缝 */
const BIG = [['击', -36, -118, 806, 574, 152.44], ['ち', 1148, -150, 1958, 540, 152.66], ['拔', -38, 610, 626, 1200, 153.02], ['い', 664, 652, 1276, 1150, 153.32], ['て', 1312, 576, 1960, 1196, 153.62]];
/** 把一个字压进矩形 */
function slab(c, ch, x0, y0, x1, y1, { col = '#f6fbfc', edge = 0, cut = false } = {}) {
  const [l, r, t, b] = INK[ch], sz = (y1 - y0) / (b - t) * 1000, sx = (x1 - x0) / ((r - l) / 1000 * sz); c.save(); c.translate((x0 + x1) / 2, (y0 + y1) / 2); c.scale(sx, 1); c.font = font(sz, 900); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; const ox = -(l + r) / 2000 * sz, oy = -(t + b) / 2000 * sz;
  if (cut) c.globalCompositeOperation = 'destination-out'; else if (edge) { c.lineJoin = 'round'; c.lineWidth = edge * 2; c.strokeStyle = '#000'; c.strokeText(ch, ox, oy); } c.fillStyle = cut ? '#000' : col; c.fillText(ch, ox, oy); c.restore();
}
/** 五个巨字：细方框先到 → 实心白块一闪 → 字自镜前砸进字面刹停；三记重击时已出字齐亮白框 */
function bigFive(c, t, still = false) {
  const hit = still ? 0 : Math.max(...KN.map(q => kick(t, q, .17, 1.4)));
  BIG.forEach(([ch, x0, y0, x1, y1, t0]) => {
    const d = still ? 9 : t - t0, X = (x0 + x1) / 2, Y = (y0 + y1) / 2, w = x1 - x0 + 26, h = y1 - y0 + 26; if (d < -.05) return; c.save(); c.translate(X, Y);
    if (d < 0) { const k = 1 + d / .05, z = lerp(1.5, 1.04, E.outCubic(k)); c.globalAlpha = k; c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(-w * z / 2, -h * z / 2, w * z, h * z); c.restore(); return; }
    const z = 1 + .62 * Math.exp(-d / .019) - .012 * Math.exp(-Math.max(0, d - .05) / .03) * Math.sin(Math.max(0, d - .05) * 110); c.scale(z, z); c.translate(-X, -Y);
    if (d < .033) { c.fillStyle = '#fff'; c.fillRect(X - w / 2, Y - h / 2, w, h); slab(c, ch, x0, y0, x1, y1, { cut: true }); }
    else { slab(c, ch, x0, y0, x1, y1); const k = clamp((d - .033) / .13); if (k < 1) { c.globalAlpha = 1 - k * k; c.strokeStyle = '#fff'; corners(c, X - w / 2, Y - h / 2, w, h, lerp(w * .42, 40, E.outCubic(k)), 5, '#fff'); c.globalAlpha = 1; } }
    if (hit > 0 && d > .02) { c.globalAlpha = Math.min(1, hit * 1.7); c.lineWidth = 3 + 6 * hit; c.strokeStyle = '#ffffff'; c.strokeRect(X - w / 2, Y - h / 2, w, h); } c.restore();
  });
}
// 纯白硬轮廓：墨线翻成白线，外形再描一圈实边
const LINES = (al, nb) => `float A0=${al};${DOG}float mn=1.;for(int k=0;k<10;k++){float an=float(k)*.6283;vec2 v=uv+vec2(cos(an),sin(an))*uE.w*e1;mn=min(mn,${nb});}float ed=S(.35,.6,A0)*S(.55,.3,mn);c=vec3(max(ik,ed))*uE.y*vec3(.95,1.,1.);a=max(ik,ed);`;
const LINE9 = LINES('a', 'mix(textureLod(tMap,v,1.).a,textureLod(tMap,v,1.).a*S(.08,.55,textureLod(uRef,v,1.).a),zn*(1.-own))'), LINE8 = LINES('a', 'textureLod(tMap,v,1.).a');
const sightRed = (c, x, y, r, z = 1) => { c.strokeStyle = '#ff0c2a'; ring(c, x, y, r * z, 2.4, '#ff0c2a'); cross(c, x, y, r * z + r, r * .24, 2, '#ff0c2a'); ticks(c, x, y, r * z, { n: 24, major: 6, s: r * .10, l: r * .20, w: 1.2, col: '#ff0c2a' }); dot(c, x, y, 3.8, '#ff0c2a'); };
const BURST = { x: C7[0], y: C7[1], n: 150, ang: 0, spread: TAU, v: [900, 6400], z: [-200, 2500], size: [26, 330], life: .33, drag: 6, seed: 33, r0: 130, twist: 1.1, col: .18, skew: 1.1, avoid: [1300, 300, 170] };
function k9(g, t) {
  const p = g.post, s7 = S7 * 1.255, st = idx(t, T9), hard = { x: C7[0] + (TEMPLE[0] - CORE[0]) * s7, y: C7[1] + (TEMPLE[1] - CORE[1]) * s7, s: s7 }, d0 = t - T9[0]; g.fill('#000'); p.vig = 0; p.grain = 0;
  const floor = (k = 1) => g.gen('float b=S(700.,1050.,P.y+(P.x-960.)*.03)*uK;o=vec4(0.,0.,0.,b);', { uK: k }, 'over', 'k9.floor');
  if (st === 0 && fr(t, T9[0]) === 0) { // 第一帧：针尖红点本身炸开
    g.gen('vec2 q=P-uC;float l=length(q);vec2 e=q/max(l,1e-3);float r1=vn(e*9.+3.37),r2=vn(e*31.+7.41),r3=vn(e*83.+1.29);float ray=pow(r1*.45+r2*.35+r3*.35,3.2);float reach=260.+2600.*ray;float sp=S(reach,reach*.30,l);float wh=sp*S(.20,.46,ray);float s1=vn(e*17.+2.63),s2=vn(e*47.+5.17),R=96.+520.*pow(s1*.62+s2*.42,3.4);float co=S(R+5.,R-9.,l);vec3 c=vec3(1.,.99,.985)*(co*3.+wh*1.35);c=max(c,vec3(1.,.0,.075)*max(exp(-max(l-96.,0.)/96.)*1.5,S(reach*1.35,reach*.4,l)*S(.07,.26,ray)*1.05));c=max(c,vec3(1.05,1.1,1.1)*(S(3.2,1.8,abs(l-292.))+S(1.3,.5,abs(l-306.))*.7));o=vec4(c,0.);', { uC: C7 }, 'add', 'k9.spark');
    p.bloom = .22; p.thr = 1; return;
  }
  if (st === 0 && fr(t, T9[0]) < 3) { const f = fr(t, T9[0]) - 1, rr = 392 + 172 * f; // 第二、三帧：极短冷白闪——白底上只剩她的黑影、白墨线与黑色镜刃，正好是 K7 冲击帧的反面
    g.gen('vec2 q=P-uC;float l=length(q);float a=atan(q.y,q.x)/TAU+.5;vec3 c=vec3(1.3);for(int i=0;i<3;i++){float n=i==0?64.:i==1?118.:210.;float x=a*n,id=floor(x),u=x-id-.5;float h=h11(id+float(i)*37.3),w=(.10+.36*h11(id*1.7+5.+float(i)))*S(0.,1.,(l-(330.+620.*h11(id*2.3+9.)))/900.);float aw=n/(TAU*max(l,1.));float on=step(h,.46)*S(w+aw,w-aw,abs(u-(h11(id*3.1)-.5)*.4))*step(.004,w);c=mix(c,h<.12?vec3(1.,.0,.075):vec3(.004,.006,.008),on);}o=vec4(c,1.);', { uC: C7 }, 'none', 'k9.neg');
    g.cam2({ cx: C7[0], cy: C7[1], z: 1.16 - .05 * f }, () => { temple(g, 'M07', hard, { sharp: 0, fx: 'c=vec3(.004,.006,.008);a=S(.30,.62,a);' }); temple(g, 'M07', hard, { sharp: 0, fx: LINE9, u: { uE: [.075, 1.6, 6, 0] } }); });
    spray(g, [{ ...BURST, dt: .021 + .017 * f }], { sil: 1, gain: [0, 0, 0] }); g.ink(c => { dot(c, C7[0], C7[1], 24, '#ff0c2a'); ring(c, C7[0], C7[1], rr, 8 - 3 * f, '#ff0c2a'); ring(c, C7[0], C7[1], rr + 22, 1.8, '#ff0c2a'); }, { gain: 1.3 }); p.bloom = 0; return;
  }
  if (st < 4) {
    const zi = st === 0 ? 1 + .42 * (1 - E.outExpo(clamp(d0 / .17))) + .018 * (1 - d0 / .29) : 1, jolt = st ? .03 * kick(t, T9[st], .10, 2) : 0;
    const jx = st ? { x: 0, y: 0 } : shake(t, [[T9[0], 30, .24]], 3); g.cam2({ cx: C7[0], cy: C7[1], z: zi + jolt, x: jx.x, y: jx.y }, () => {
      if (st === 0) { // 满幅爆开：身后左青右红的环境光只贴着人散开，四角仍是黑
        g.gen('vec2 q=(P-uC)/vec2(1000.,700.);float l=length(q);float n=fbm(P*.0019+vec2(3.,7.));float an=atan(q.y,q.x);vec2 e=q/max(l,1e-3);float ry=vn(e*5.+9.)*.6+vn(e*17.+3.)*.4;float sd=S(-.60,.42,q.x*.85+q.y*.40+(n-.5)*.8);vec3 c=mix(vec3(.03,.60,.66),vec3(.84,.018,.070),sd)*exp(-l*l*1.75)*(.22+.90*ry)*(.50+.75*n)*uK;c+=vec3(.80,.95,1.)*exp(-l*l*26.)*.5*uK;o=vec4(c,0.);', { uC: C7, uK: .80 + 1.1 * kick(t, T9[0], .2) }, 'add', 'k9.env');
        streaks(g, 1.25 * kick(t, T9[0], .24, 1.3), { seed: 21, r0: 200, out: 60 + 2600 * d0, full: 1 });
        temple(g, 'M07', hard, { sat: 1.04, keep: 1, exp: 1.02 + .8 * kick(t, T9[0], .10), con: 1.12, rim: { c: '#7ff0f4', w: 9, k: .75, dir: [-1, -.3] }, rim2: { c: '#ff2a3c', w: 9, k: .85, dir: [.8, .5] } });
      } else if (st === 1) temple(g, 'M07', hard, { sat: .08, keep: 0, exp: .84, con: 1.20, mul: [.86, .97, 1.03], rim: { c: '#dbe8ed', w: 6, k: .5, dir: [-.3, -1] } });
      else if (st === 2) temple(g, 'M07', hard, { sat: 0, fx: 'vec4 s1=textureLod(tMap,uv,2.);float lk=mix(luma(s1.rgb)/max(s1.a,.02),luma(c),.35);vec4 d1=textureLod(tMap,uv,2.6);float ink=S(.05,.10,luma(d1.rgb)+(1.-d1.a)*.5-luma(textureLod(tMap,uv,.5).rgb)-(1.-a)*.5);c=mix(vec3(.010,.012,.014),mix(vec3(.27,.315,.34),vec3(1.14,1.18,1.18),S(.565,.585,lk)),S(.262,.278,lk));c=mix(c,vec3(.010,.012,.014),ink);' });
      else temple(g, 'M07', hard, { sharp: 0, fx: LINE9, u: { uE: [.075, 1.6, 6, 3.4] } });
      if (st === 0) { spray(g, [{ ...BURST, dt: d0 + .004 }]); const w = clamp(d0 / .26), rr = 60 + 1500 * E.outCubic(w); g.gen('float l=length(P-uC);float w=exp(-pow((l-uR)/7.,2.)),w2=exp(-pow((l-uR+34.)/20.,2.));o=vec4((vec3(1.2,1.25,1.25)*w+vec3(1.,.05,.13)*w2*.8)*uK,0.);', { uC: C7, uR: rr, uK: Math.pow(1 - w, 1.4) }, 'add', 'k9.ring'); }
      floor([1, 1, 1, 0][st]);
      if (st === 3) g.ink(c => { const [A, B] = [[414, 786], [812, 566]], L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L], w = 2.8 + 3 * kick(t, T9[3], .07); c.fillStyle = '#ff0c2a'; c.beginPath(); c.moveTo(...A); c.lineTo(lerp(A[0], B[0], .30) + n[0] * w, lerp(A[1], B[1], .30) + n[1] * w); c.lineTo(...B); c.lineTo(lerp(A[0], B[0], .30) - n[0] * w, lerp(A[1], B[1], .30) - n[1] * w); c.fill(); sightRed(c, hard.x, hard.y, 50, 1 + .6 * kick(t, T9[3], .06)); }, { gain: 1.3 });
    });
    if (st === 0) { const f = fr(t, T9[0]); p.exp = 1 + ([0, 0, 0, 1.0, .5, .25, .10][f] ?? 0); p.rad = .20 * kick(t, T9[0], .13, 1.5); p.rc = CORE7; p.grain = .045; p.bloom = .6; } else { p.bloom = .28; p.thr = 1; }
    return;
  }
  // 独喊：人物退到字后，只剩冷灰背光里的炭黑剪影
  const push = stairs(t, KN, [.862, .908, .954, 1], .16, k => E.outBack(k, 1.9)), back = E.outExpo(clamp((t - T9[4]) / .15)), third = t >= KN[2], ghost = third && fr(t, KN[2]) < 3, zc = 1 + (push - .862) * .55, V = { x: lerp(hard.x, GAP[0] + 48, back), y: lerp(hard.y, GAP[1] + 20, back), s: lerp(hard.s, .72, back) };
  if (!third) {
    const beat = Math.max(kick(t, KN[0], .24), kick(t, KN[1], .24));
    g.gen('vec2 q=(P-uC)/vec2(540.,470.);float l=length(q);float n=fbm(P*.003+4.);vec2 e=q/max(l,1e-3);float ry=vn(e*7.+2.)*.6+vn(e*23.)*.4;o=vec4(vec3(.40,.475,.51)*(exp(-l*l*1.9)*1.05+exp(-l*2.4)*.34*(.4+1.2*ry))*(.80+.4*n)*uK,0.);', { uC: [GAP[0] + 6, GAP[1] + 6], uK: back * (.92 + .45 * beat) }, 'add', 'k9.back');
    g.cam2({ cx: GAP[0], cy: GAP[1], z: zc }, () => {
      temple(g, 'M07', V, { sat: 0, exp: .26, con: 1.1, mul: [.60, .69, .73], rim: { c: '#cfdde3', w: 7, k: .85, dir: [-.2, -1] }, rim2: { c: '#a9bcc4', w: 6, k: .55, dir: [1, -.2] }, grad: { p: [0, 480, 0, 1000], a: [1, 1, 1], b: [.10, .12, .13] } });
      if (back < 1) temple(g, 'M07', V, { sharp: 0, a: 1 - back, fx: LINE9, u: { uE: [.075, 1.6, 6, 3.4] } });
      g.ink(c => sightRed(c, V.x, V.y, 42), { gain: 1.3 });
    });
  } else if (ghost) g.cam2({ cx: GAP[0], cy: GAP[1], z: zc }, () => temple(g, 'S08', V, { sharp: 0, fx: LINE8, u: { uE: [.075, 1.7, 6, 3.6] } }));
  const sh = shake(t, [[152.44, 12, .13, PI / 2], [153.02, 9, .12, PI / 2], [153.32, 9, .12, PI / 2], ...KN.map((q, i) => [q, [15, 19, 26][i], .17, PI / 2]), [153.62, 12, .13, PI / 2]], 4);
  g.cam2({ cx: GAP[0], cy: GAP[1], z: push, x: sh.x, y: sh.y }, () => g.ink(c => bigFive(c, t), { gain: 1.32 }));
  p.bloom = third ? 0 : .2; p.thr = 1.06;
}

// ============================================================ K10 真空 → 穿字缝冲白
function k10(g, t) {
  const p = g.post; Object.assign(p, { grain: 0, vig: 0, bloom: 0 }); g.fill('#000'); if (t < 154.80) { g.t = 154; return void g.ink(c => bigFive(c, 154, true), { gain: 1.32 }); }
  const P = q => Math.pow(clamp((q - 154.80) / .200), 2.35), z = q => 1 / Math.max(1 - P(q), .012), Z = z(t), v = clamp((z(t + F1 * .5) - z(t - F1 * .9)) / z(t + F1 * .5), 0, .86), lit = clamp((t - 154.938) / .108);
  if (P(t) < 1) { const rt = g.toTex(() => g.cam2({ cx: GAP[0], cy: GAP[1], z: Z }, () => g.ink(c => bigFive(c, 154, true), { gain: 1.32 })));
    if (v > .012) { const a = g.toTex(() => g.gen('vec4 s=vec4(0.);for(int i=0;i<16;i++){float k=(float(i)+.5)/16.;vec2 q=uC+(P-uC)*(1.-uV*k/16.);s+=texture(uTx,vec2(q.x/1920.,1.-q.y/1080.));}o=s/16.;', { uTx: rt.texture, uC: GAP, uV: v }, 'none', 'k10.b1')); g.gen('vec4 s=vec4(0.);for(int i=0;i<16;i++){float k=float(i)/16.;vec2 q=uC+(P-uC)*(1.-uV*k);s+=texture(uTx,vec2(q.x/1920.,1.-q.y/1080.));}o=s/16.;', { uTx: a.texture, uC: GAP, uV: v }, 'over', 'k10.b2'); g.free(a); } else g.tex(rt.texture, { screen: true }); g.free(rt); }
  if (lit > 0) { const e = Math.pow(lit, 1.7); g.gen('vec2 q=(P-uC)*vec2(1.,.86);float r=length(q);vec2 d=q/max(r,1e-3);float ry=.70+.34*vn(d*3.3+7.)+.24*vn(d*11.+2.)+.14*vn(d*31.);float I=uE.x*exp(-pow(r/uE.y,1.2))*ry+uE.z;o=vec4(vec3(.95,.99,1.)*I,0.);', { uC: GAP, uE: [1.2 + 22 * e, 26 + 860 * e, 3.4 * Math.pow(lit, 6)] }, 'add', 'k10.lit'); p.bloom = .9 * lit; p.thr = .9; p.flash = [1, 1, 1, Math.pow(clamp((t - 155.01) / .036), 1.6)]; }
  if (t >= 155.045) p.flash = [1, 1, 1, 1];
}

export default [
  { id: 'K1', t0: 143.06, t1: 143.96, art: ['G02'], render: k1 },
  { id: 'K2', t0: 143.96, t1: 145.61, art: ['G02'], render: k2 },
  { id: 'K3', t0: 145.61, t1: 146.36, art: ['G02', 'T03'], init: prime(k3, [145.90, 145.93]), render: k3 },
  { id: 'K4', t0: 146.36, t1: 147.86, art: ['T03', 'G02'], render: k4 },
  { id: 'K5', t0: 147.86, t1: 149.66, art: ['S01', 'S02', 'S03', 'D06', 'S04'], init: prime(k5, [148.0, 148.3, 148.5, 148.8, 149.065, 149.08]), render: (g, t) => { k5(g, t); } },
  { id: 'K6', t0: 149.66, t1: 149.96, art: ['S04'], init: prime(k6, [149.74, 149.86]), render: k6 },
  { id: 'K7', t0: 149.96, t1: 150.86, art: ['S05', 'S06', 'S07'], init: prime(k7, [150.545, 150.6, 150.712, 150.73]), render: k7 },
  { id: 'K8', t0: 150.86, t1: 151.46, art: [], init: prime(k8, [150.9, 151.29, 151.37]), render: k8 },
  { id: 'K9', t0: 151.46, t1: 153.86, art: ['M07', 'S08', 'S03'], init: prime(k9, [151.461, 151.48, 151.55, 151.9, 152.2, 152.36, 152.46, 153.565]), render: k9 },
  { id: 'K10', t0: 153.86, t1: 155.06, art: [], init: prime(k10, [154.9, 154.95]), render: k10 },
];
