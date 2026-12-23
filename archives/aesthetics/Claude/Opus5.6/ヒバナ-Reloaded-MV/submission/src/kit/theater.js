/**
 * 意象剧场（D4、L3 同一座）：线框 + 平面块面 + 测绘蓝图语言搭的台口、束起大幕、帷幔、五道内拱、吊杆滑轮、蓝图天幕、带刻度台板、八盏脚灯、观众席与两层包厢、分层雾幔。
 *   import { theater, dolly, strings, cone, HANG, HANG_H, FOOT, LINES } from '../kit/theater.js';
 *   const th = theater(g, { cam, …参数… });     // 只画空间本体（不透明整幅底；不含悬挂物、丝线、光锥、字）→ 返回 { cam, pt([x,y,z])→[画面x, 画面y, 离镜头米数] }
 *   典型叠法：theater → cone → g.art(悬挂物) → g.ink(strings…) → 字
 * 坐标：米，y 向上，z 朝观众。台板 y=0，台唇前缘 z=1.4，脚灯 FOOT[i]=[x,.30,1.05]（左→右八盏），台口墙 z=.5，内拱 z=-1.9→-10.9，天幕 z=-14，观众席 z=4.2→30。
 *   悬挂物中心 HANG=[0,3.7,1.05]，按高 HANG_H=3.6 米见方算。台唇立面有八个字格，正对八盏脚灯：字心 [FOOT[i][0], -.44, 1.42]，格宽 .70 米。
 * 机位  dolly(d,{y,x,roll,S,sx,sy})：希区柯克变焦——镜头离悬挂物 d 米（28 观众席后排 ↔ 3 台口前），悬挂物在画面里永远高 S×1080、心落在 (sx,sy)，移轴不倒竖线；镜头高 y 要高过座椅（d=28 用 4.5，d=14 用 3.2，d<8 用 2 左右）
 *       或任意 makeCam(...)。L3 机位参考（已试过好看）：makeCam([-3.1,1.45,9.5],[.4,3.0,-1],42) 配 seats:false, pal:'white'
 * 光    spot 追光 0..1（光池、丝边、薄雾随之亮）；pool:[x,z,rx,rz] 台板光池；amb 环境 0..1；line 线条亮度倍率；flash 频闪 0..1（正面硬闪，所有面打亮）；back 天幕亮度。全黑 = spot 0, amb 0, flash 0
 * 色    pal:'blue'（冷白+电光青，D4）|'white'（冷白冷灰，L3）；red 0..1 幕边/束带/流苏/栏沿/拱心石的猩红；foot:[8 盏亮度 0..1]；seats:false 去掉观众席与包厢；haze 雾量；house:true 只画观众席与包厢（透明底，用同一机位再叠一遍，把丝线、字、光池挡在座椅后面）
 * 丝线  strings(ctx, th, list)：list=[{ a:[x,y,z] 锚点, b:[px,py] 画面端点 或 [x,y,z], sag 下垂米(0=绷直), sway 横向晃 px, vib 余颤 px, w 线宽, col, glow 0..1, broken 0..1(断线：只剩上段且散丝), a_ 透明, knot:false 不画结点 }]
 *       LINES=默认十五根 {a:锚点, r:[角度,半径比]}：端点取 悬挂物中心+半径×r（1=外沿 .2=中孔圈）
 * 光锥  cone(g,{k,x,y0,y1,w0,w1,ell,c,dust,roll})：按画面像素画的追光（薄雾、竖向光丝、浮尘），y1=落地处椭圆心，w1/ell 椭圆半宽半高
 */
import { THREE, hex } from '../core/gfx.js';
import { clamp, lerp, h2, TAU } from '../core/time.js';

export const HANG = [0, 3.7, 1.05], HANG_H = 3.6;
export const FOOT = Array.from({ length: 8 }, (_, i) => [-2.73 + i * .78, .30, 1.05]);
/** 默认丝线锚点：吊杆滑轮 / 侧幕 / 台板暗槽；r = 接到光碟上的极坐标（角度, 半径比 1=碟沿 .2=中孔圈） */
export const LINES = [
  { a: [-2.95, 6.02, 1.0], r: [-2.42, 1] }, { a: [-1.75, 6.02, 1.0], r: [-1.98, 1] }, { a: [-.55, 6.02, 1.0], r: [-1.62, 1] }, { a: [.75, 6.02, 1.0], r: [-1.22, 1] }, { a: [1.95, 6.02, 1.0], r: [-.90, 1] }, { a: [3.05, 6.02, 1.0], r: [-.60, 1] },
  { a: [-4.62, 5.0, .55], r: [-2.86, 1] }, { a: [-4.75, 2.9, .55], r: [3.02, 1] }, { a: [4.62, 5.2, .55], r: [-.28, 1] }, { a: [4.75, 2.7, .55], r: [.16, 1] },
  { a: [-2.75, 0, .75], r: [2.42, 1] }, { a: [2.85, 0, .75], r: [.74, 1] }, { a: [-.95, 0, .7], r: [1.90, .20] }, { a: [1.05, 0, .7], r: [1.14, .20] }, { a: [.15, 6.02, 1.0], r: [-1.62, .20] },
];
const hx = h => hex(h).map(v => Math.pow(v, 2.2));
const PAL = { // 线色分组：0 主线冷白 1 次线冷灰 2 电光青 3 猩红 4 极淡
  blue: [hx('#dfeef2'), hx('#7f98a1'), hx('#35e0e6'), hx('#e3122a'), hx('#3d6670')], white: [hx('#f4f8fa'), hx('#8f9ba2'), hx('#a9b5bc'), hx('#e3122a'), hx('#4c565c')],
};
/** 希区柯克机位：移轴镜头，竖线不倒 */
export function dolly(d, { y = 2.6, x = 0, roll = 0, S = .5, sx = 960, sy = 470, near = .06 } = {}) {
  const tan = HANG_H / (2 * d * S), c = new THREE.PerspectiveCamera(2 * Math.atan(tan) * 180 / Math.PI, 16 / 9, near, 90); c.position.set(HANG[0] + x, y, HANG[2] + d); c.rotation.z = roll; c.updateMatrixWorld(true); c.updateProjectionMatrix();
  // 移轴：把悬挂点搬到 (sx,sy)
  const dx = -x, dy = HANG[1] - y, cr = Math.cos(-roll), sr = Math.sin(-roll), px = (dx * cr - dy * sr) / (d * tan * 16 / 9), py = (dx * sr + dy * cr) / (d * tan), m = c.projectionMatrix; m.elements[8] = px - (sx - 960) / 960; m.elements[9] = py - (540 - sy) / 540; c.projectionMatrixInverse.copy(m).invert(); c.userData.keep = true; c.updateProjectionMatrix = () => { }; return c;
}
// ---- 建模：面与线各汇成一个网格 ----
class Build {
  constructor() { this.P = []; this.N = []; this.K = []; this.L = []; }
  /** 四边面；k=明度, tag: 0 普通 1 台板 2 幕布 3 天幕 4 红面 5 脚灯罩(i) */
  quad(a, b, c, d, k = .3, tag = 0) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c, a, c, d]) { this.P.push(...p); this.N.push(n[0] / l, n[1] / l, n[2] / l); this.K.push(k, tag); } }
  tri(a, b, c, k, tag = 0) { this.quad(a, b, c, c, k, tag); }
  line(a, b, c = 0, w = 1.4, al = 1) { this.L.push(...a, ...b, c, w, al); }
  path(p, c, w, al, close) { for (let i = 0; i < p.length - (close ? 0 : 1); i++) this.line(p[i], p[(i + 1) % p.length], c, w, al); }
  strip(A, B, k, tag) { for (let i = 0; i < A.length - 1; i++) this.quad(A[i], A[i + 1], B[i + 1], B[i], k, tag); }
  boxl(x0, y0, z0, x1, y1, z1, k, c, w, al, tag = 0) { const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]; if (k != null) for (const [a, b, d, e] of [[4, 5, 7, 6], [1, 0, 2, 3], [0, 4, 6, 2], [5, 1, 3, 7], [6, 7, 3, 2], [0, 1, 5, 4]]) this.quad(v(a), v(b), v(d), v(e), k, tag); if (c != null) for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) this.line(v(a), v(b), c, w, al); }
}
const arch = (hw, sp, cr, z, n = 26, y0 = 0) => { const p = [[-hw, y0, z]]; for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); p.push([Math.cos(a) * hw, sp + Math.sin(a) * (cr - sp), z]); } p.push([hw, y0, z]); return p; };
const DIG = { 0: [[0, 0, 1, 0, 1, 2, 0, 2, 0, 0]], 1: [[.5, 0, .5, 2]], 2: [[0, 2, 1, 2, 1, 1, 0, 1, 0, 0, 1, 0]], 3: [[0, 2, 1, 2, 1, 0, 0, 0], [0, 1, 1, 1]], 4: [[0, 2, 0, 1, 1, 1], [1, 2, 1, 0]], 5: [[1, 2, 0, 2, 0, 1, 1, 1, 1, 0, 0, 0]], 6: [[1, 2, 0, 2, 0, 0, 1, 0, 1, 1, 0, 1]], 7: [[0, 2, 1, 2, 1, 0]], 8: [[0, 0, 1, 0, 1, 2, 0, 2, 0, 0], [0, 1, 1, 1]], 9: [[0, 0, 1, 0, 1, 2, 0, 2, 0, 1, 1, 1]] };

function model(b) {
  const HW = 4.9, SP = 4.35, CR = 6.45;
  // 台口墙：从拱沿到外框一圈宽面
  const n = 26, A0 = arch(HW, SP, CR, .5, n), out = A0.map((p, i) => i === 0 ? [-13, 0, .5] : i === A0.length - 1 ? [13, 0, .5] : (() => { const a = Math.PI * (1 - (i - 1) / n), x = Math.cos(a), y = Math.sin(a), s = Math.min(13 / Math.max(1e-3, Math.abs(x)), 9.5 / Math.max(1e-3, y)); return [x * s, SP + y * s, .5]; })());
  b.strip(A0, out, .16); b.strip(arch(HW, SP, CR, .5, n), arch(HW, SP, CR, -.15, n), .42);
  [[0, 0, 2.6, 1], [.13, 1, 1, .8], [.34, 0, 1.6, .9], [.52, 1, 1, .7], [.86, 2, 1.2, .75], [1.02, 1, 1, .6]].forEach(([o, c, w, a]) => b.path(arch(HW + o, SP, CR + o, .505, n), c, w, a)); b.path(arch(HW, SP, CR, -.15, n), 1, 1, .6);
  for (let i = 0; i <= 64; i++) { const a = Math.PI * i / 64, r = [.34, .52].map(o => [Math.cos(a) * (HW + o), SP + Math.sin(a) * (CR + o - SP), .507]); b.line(r[0], r[1], 1, 1, .55); } for (const s of [-1, 1]) for (let i = 0; i < 20; i++) { const y = .2 + i * .21; b.line([s * (HW + .34), y, .507], [s * (HW + .52), y, .507], 1, 1, .5); }
  // 拱心石 + 两侧小盾
  { const z = .62, y0 = CR - .10, k = [[-.24, y0, z], [.24, y0, z], [.36, y0 + 1.02, z], [-.36, y0 + 1.02, z]]; b.quad(...k, .9, 4); b.path(k, 0, 1.8, 1, true); b.line([0, y0 + .1, z + .01], [0, y0 + .9, z + .01], 0, 1, .7); }
  for (const s of [-1, 1]) { // 壁柱、柱头、柱础
    const x0 = s * (HW + 1.28), x1 = s * (HW + 2.05); b.boxl(Math.min(x0, x1), .55, .5, Math.max(x0, x1), 5.7, .78, .26, 0, 1.6, .85); for (let i = 1; i < 6; i++) b.line([lerp(x0, x1, i / 6), .72, .785], [lerp(x0, x1, i / 6), 5.52, .785], 1, 1, .55);
    b.boxl(Math.min(x0, x1) - .12, 0, .5, Math.max(x0, x1) + .12, .55, .9, .3, 0, 1.4, .8); b.boxl(Math.min(x0, x1) - .14, 5.7, .5, Math.max(x0, x1) + .14, 6.05, .94, .34, 0, 1.6, .9); b.boxl(Math.min(x0, x1) - .24, 6.05, .5, Math.max(x0, x1) + .24, 6.2, 1.02, .4, 0, 1.2, .9);
    // 束起的大幕：上端向中间铺开，收进束带，再垂到台板
    const F = 13, V = 20, ty = 2.35, xo = 5.0, inn = v => { const y = lerp(6.35, 0, v); if (y > ty) { const k = (y - ty) / (6.35 - ty); return lerp(4.12, 2.35, Math.pow(k, .62)); } const k = (ty - y) / ty; return lerp(4.12, 3.62, Math.sin(k * Math.PI * .5) * .85); }, outx = v => { const y = lerp(6.35, 0, v); return y > ty ? lerp(4.55, xo + .1, Math.pow((y - ty) / 4, .5)) : lerp(4.55, xo, Math.pow((ty - y) / ty, .6)); };
    const P = (i, v) => { const u = i / F, y = lerp(6.35, 0, v), pinch = Math.exp(-Math.pow((y - ty) / .5, 2)); return [s * lerp(outx(v), inn(v), u), y - (y > ty ? Math.sin(u * Math.PI) * .10 * (1 - pinch) : 0), .30 + (i % 2 ? .13 : -.05) * (1 - pinch * .7) + u * .02]; };
    for (let i = 0; i < F; i++) for (let j = 0; j < V; j++) { const a = P(i, j / V), c = P(i + 1, j / V), d = P(i + 1, (j + 1) / V), e = P(i, (j + 1) / V); s > 0 ? b.quad(c, a, e, d, i % 2 ? .52 : .20, 2) : b.quad(a, c, d, e, i % 2 ? .52 : .20, 2); }
    for (let i = 0; i <= F; i++) { const q = []; for (let j = 0; j <= V; j++) { const a = P(i, j / V); a[2] += .012; q.push(a); } b.path(q, i === F ? 3 : 1, i === F ? 2.4 : 1, i === F ? 1 : i % 2 ? .75 : .32); }
    { const y = ty, z = .50; const q = [[s * 4.02, y + .20, z], [s * 4.68, y + .10, z], [s * 4.70, y - .12, z], [s * 4.04, y - .06, z]]; b.quad(q[0], q[1], q[2], q[3], .9, 4); b.path(q, 3, 1.6, 1, true); for (let i = 0; i < 7; i++) b.line([s * (4.06 + i * .03), y - .08, z], [s * (4.02 + i * .045), y - .62, z], 3, 1.2, .9); b.path([[s * 4.02, y - .62, z], [s * 4.30, y - .62, z]], 3, 1.6, 1); }
    for (let i = 0; i < 26; i++) { const x = s * lerp(3.62, 5.0, i / 25); b.line([x, .02, .5], [x, .20, .5], 3, 1, .55); } b.line([s * 3.62, .21, .5], [s * 5, .21, .5], 3, 1.6, .9);
  }
  // 顶帷幔：五幅垂花 + 流苏
  for (let k = 0; k < 5; k++) { const xa = -4.75 + k * 1.9, xb = xa + 1.9, z = .56, top = 6.52; const S = (q, dep) => { const r = []; for (let i = 0; i <= 14; i++) { const u = i / 14, x = lerp(xa, xb, u); const cap = Math.min(7.2, SP + Math.sqrt(Math.max(0, 1 - Math.pow(x / (HW + .02), 2))) * (CR - SP) + .1); r.push([x, Math.min(cap, top) - dep * q * (.25 + .75 * Math.sin(u * Math.PI)), z + q * .02]); } return r; };
    const T = S(0, 0); for (let q = 0; q < 4; q++) { const a = S(q / 4, .95), c = S((q + 1) / 4, .95); b.strip(c, a, q % 2 ? .46 : .24, 2); b.path(c, q === 3 ? 3 : 1, q === 3 ? 2 : 1, q === 3 ? 1 : .5); } const h = S(1, .95); for (let i = 0; i < 28; i++) { const j = i / 28 * 14, a = h[Math.floor(j)], c = h[Math.min(14, Math.floor(j) + 1)], f = j % 1; const x = lerp(a[0], c[0], f), y = lerp(a[1], c[1], f); b.line([x, y, z + .03], [x, y - .15, z + .03], 3, 1, .7); } }
  // 五道内拱：越深越小，正面一圈宽面 + 厚度 + 檐幕 + 吊杆滑轮
  for (let i = 0; i < 5; i++) { const z = -1.9 - i * 2.25, hw = 4.5 - i * .16, sp = 3.95 - i * .10, cr = 5.95 - i * .17, a = arch(hw, sp, cr, z, 22), o = arch(hw + .62, sp, cr + .66, z, 22), oo = arch(9, sp, 9.4, z, 22); b.strip(a, o, .34 - i * .03); b.strip(o, oo, .03); b.strip(a, arch(hw, sp, cr, z - .22, 22), .5); b.path(a, i % 2 ? 2 : 0, 2.1 - i * .15, 1); b.path(o, 1, 1.2, .8); b.path(arch(hw + .16, sp, cr + .16, z + .004, 22), 4, 1, .9); b.path(arch(hw, sp, cr, z - .22, 22), 1, 1, .5); for (let j = 1; j < 23; j += 2) b.line([a[j][0], a[j][1], z + .004], [o[j][0], o[j][1], z + .004], 1, 1, .4);
    const by = cr - .52, bz = z - .9; b.boxl(-hw + .3, by, bz - .03, hw - .3, by + .05, bz + .03, .5, 1, 1, .8); for (let j = 0; j < 5; j++) { const x = lerp(-hw + .8, hw - .8, j / 4); b.line([x, by + .05, bz], [x, by + 2.4, bz], 1, 1, .6); const q = []; for (let m = 0; m < 10; m++) q.push([x + Math.cos(m / 10 * TAU) * .10, by + .17 + Math.sin(m / 10 * TAU) * .10, bz + .035]); b.path(q, 0, 1.2, .9, true); }
    const bd = []; for (let j = 0; j <= 18; j++) bd.push([lerp(-hw, hw, j / 18), cr - .30 - (j % 2 ? .06 : 0), z - .5]); b.strip(bd, bd.map(p => [p[0], p[1] + 1.4, p[2]]), .12, 2); b.path(bd, 4, 1, .8);
    for (const s of [-1, 1]) { b.quad([s * (hw + .02), 0, z - .5], [s * (hw - .55), 0, z - .8], [s * (hw - .55), 4.6, z - .8], [s * (hw + .02), 4.6, z - .5], .14, 2); b.line([s * (hw - .55), 0, z - .8], [s * (hw - .55), 4.6, z - .8], 4, 1, .9); } }
  // 天幕：蓝图格 + 圆规圆与十字
  const Z = -14; b.quad([-8, -.2, Z], [8, -.2, Z], [8, 8, Z], [-8, 8, Z], .10, 3); for (let i = -16; i <= 16; i++) b.line([i * .5, 0, Z + .02], [i * .5, 8, Z + .02], i % 4 ? 4 : 2, 1, i % 4 ? .55 : .75); for (let i = 0; i <= 16; i++) b.line([-8, i * .5, Z + .02], [8, i * .5, Z + .02], i % 4 ? 4 : 2, 1, i % 4 ? .55 : .75);
  for (const r of [1.35, 2.2, 2.32]) { const q = []; for (let i = 0; i < 48; i++) q.push([Math.cos(i / 48 * TAU) * r, 2.6 + Math.sin(i / 48 * TAU) * r, Z + .04]); b.path(q, r === 2.2 ? 0 : 2, r === 2.2 ? 1.6 : 1, .9, true); } b.line([-3.1, 2.6, Z + .04], [3.1, 2.6, Z + .04], 2, 1, .9); b.line([0, 0, Z + .04], [0, 5.6, Z + .04], 2, 1, .9);
  // 台板 + 台唇
  for (let i = 0; i < 16; i++) b.quad([-7, 0, 1.4 - i], [7, 0, 1.4 - i], [7, 0, .4 - i], [-7, 0, .4 - i], .30, 1); b.quad([-13, -1.6, 1.4], [13, -1.6, 1.4], [13, 0, 1.4], [-13, 0, 1.4], .16); b.line([-13, 0, 1.4], [13, 0, 1.4], 0, 2.4, 1); b.line([-13, -.05, 1.405], [13, -.05, 1.405], 1, 1, .8); b.line([-13, -.9, 1.405], [13, -.9, 1.405], 1, 1, .5);
  for (let i = -7; i <= 7; i++) { b.line([i, .004, 1.4], [i, .004, Z], i === 0 ? 2 : i % 2 ? 4 : 1, i === 0 ? 1.4 : 1, i === 0 ? .95 : .7);  } for (let i = 0; i <= 15; i++) b.line([-7, .004, 1 - i], [7, .004, 1 - i], i % 5 ? 4 : 0, i % 5 ? 1 : 1.5, i % 5 ? .75 : .85);
  for (let i = -9; i < 17; i++) { const x = -2.73 + i * .78, q = [[x - .35, -.09, 1.41], [x + .35, -.09, 1.41], [x + .35, -.79, 1.41], [x - .35, -.79, 1.41]], on = i >= 0 && i < 8; b.path(q, on ? 0 : 1, on ? 1.2 : 1, on ? .8 : .35, true); }
  for (let i = 0; i <= 75; i++) { const z = 1 - i * .2, L = i % 5 ? .09 : .2; b.line([3.3, .005, z], [3.3 - L, .005, z], 0, 1, .8); b.line([-3.3, .005, z], [-3.3 + L, .005, z], 0, 1, .8); } for (const s of [-1, 1]) b.line([s * 3.3, .005, 1], [s * 3.3, .005, Z], 2, 1.2, .8);
  for (let i = 1; i <= 13; i += 2) String(i).padStart(2, '0').split('').forEach((d, j) => DIG[d].forEach(s => { const q = []; for (let m = 0; m < s.length; m += 2) q.push([3.48 + j * .24 + s[m] * .15, .006, 1 - i + .16 - s[m + 1] * .16]); b.path(q, 0, 1.2, .9); }));
  for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, X = 2.28, Z = 1.33; b.line([Math.cos(a) * X, .007, .05 + Math.sin(a) * Z], [Math.cos(a + .11) * X, .007, .05 + Math.sin(a + .11) * Z], 2, 1.3, .9); }
  // 台口前的吊杆与六只滑轮（丝线从这里垂下）
  b.boxl(-3.5, 6.20, 1.02, 3.5, 6.27, 1.09, .6, 0, 1.3, .9); for (const x of [-3.2, 0, 3.2]) b.line([x, 6.27, 1.05], [x, 9, 1.05], 1, 1, .6);
  for (const x of [-2.95, -1.75, -.55, .15, .75, 1.95, 3.05]) { const q = [], q2 = []; for (let m = 0; m < 14; m++) { const a = m / 14 * TAU; q.push([x + Math.cos(a) * .115, 6.09 + Math.sin(a) * .115, 1.10]); q2.push([x + Math.cos(a) * .04, 6.09 + Math.sin(a) * .04, 1.10]); } b.path(q, 0, 1.4, 1, true); b.path(q2, 1, 1, .8, true); b.line([x, 6.20, 1.10], [x, 6.09, 1.10], 0, 1.4, .9); }
  // 脚灯：八只半圆罩
  FOOT.forEach(([x, y, z], i) => { const q = [], w = .27; for (let m = 0; m <= 8; m++) { const a = Math.PI * m / 8; q.push([x + Math.cos(a) * w, Math.sin(a) * y, z]); } const r = q.map(p => [p[0], p[1], z + .16]); b.strip(q, r, .3); for (let m = 0; m < 8; m++) b.tri([x, .01, z + .16], r[m], r[m + 1], .10, 20 + i); b.path(r, 0, 1.6, 1); b.path(q, 1, 1, .7); for (let m = 0; m < 8; m++) b.tri([x, .01, z - .005], q[m + 1], q[m], 1, 10 + i); b.line([x - w, .005, z + .16], [x + w, .005, z + .16], 0, 1.6, 1); });
  // 观众席：中间留走道，向后升起
  for (let j = 0; j < 14; j++) { const z = 4.2 + j * 1.95, top = 1.12 + .112 * (z - 4), dx = .82; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const x = s * (1.05 + i * dx + (j % 2) * .18), w = .33, q = [[x - w, top - 1.5, z]]; for (let m = 0; m <= 6; m++) { const a = Math.PI * (1 - m / 6); q.push([x + Math.cos(a) * w * (Math.abs(Math.cos(a)) > .9 ? 1 : 1.02), top - .16 + Math.sin(a) * .16, z]); } q.push([x + w, top - 1.5, z]); for (let m = 0; m < q.length - 1; m++) b.tri([x, top - .8, z], q[m + 1], q[m], .10, 6); b.path(q.map(p => [p[0], p[1], p[2] - .01]), 0, 1.5, .8); b.path(q.map(p => [x + (p[0] - x) * .78, top - .8 + (p[1] - top + .8) * .8, p[2] - .012]), 1, 1, .4); } b.line([-9, top - 1.5, z], [9, top - 1.5, z], 1, 1, .3); }
  // 两层包厢：弧形栏板、猩红栏沿、立柱
  for (const s of [-1, 1]) for (const [ti, y] of [2.15, 4.35].entries()) for (let k = 0; k < 4; k++) { const z0 = 2.1 + k * 2.6, z1 = z0 + 2.2, bx = 6.15, bul = .62, T = [], B = [], In = []; for (let m = 0; m <= 10; m++) { const u = m / 10, x = s * (bx - Math.sin(u * Math.PI) * bul), z = lerp(z0, z1, u); T.push([x, y, z]); B.push([x, y - .82, z]); In.push([s * (bx + 1.6), y - .82, z]); } b.strip(B, T, .22); b.strip(In, B, .1); b.path(T, 3, 2.2, 1); b.path(T.map(p => [p[0], p[1] - .14, p[2]]), 1, 1, .7); b.path(B, 0, 1.4, .8); for (let m = 0; m <= 10; m++) b.line(T[m], B[m], 1, 1, m % 5 ? .4 : .8); b.line([s * bx, y - .82, z0], [s * bx, y + 1.38, z0], 0, 1.6, .8); b.line([s * bx, y - .82, z1], [s * bx, y + 1.38, z1], 0, 1.6, .8); const ar = []; for (let m = 0; m <= 10; m++) { const a = Math.PI * m / 10; ar.push([s * bx, y + .95 + Math.sin(a) * .45, lerp(z1, z0, m / 10)]); } b.path(ar, 1, 1.2, .8); b.quad([s * (bx + .9), y - .8, z0], [s * (bx + .9), y - .8, z1], [s * (bx + .9), y + 1.4, z1], [s * (bx + .9), y + 1.4, z0], .06); }
}

class Theater {
  constructor(g) {
    const b = new Build(); model(b); const S = this.scene = new THREE.Scene(), U = this.U = { uSpot: { value: 1 }, uPool: { value: new THREE.Vector4(0, .05, 2.15, 1.25) }, uAmb: { value: 1 }, uLine: { value: 1 }, uFlash: { value: 0 }, uBack: { value: 1 }, uRed: { value: 1 }, uFoot: { value: new Float32Array(8) }, uPal: { value: PAL.blue.map(c => new THREE.Vector3(...c)) }, uHaze: { value: 1 }, uRes: { value: new THREE.Vector2(1920, 1080) }, uSeats: { value: 1 }, uTint: { value: new THREE.Vector3(.62, .84, .92) }, uT: { value: 0 } };
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.P), 3)); fg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.N), 3)); fg.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(b.K), 2));
    const LIT = 'uniform float uSpot,uAmb,uFlash,uHaze; uniform vec4 uPool; uniform vec3 uTint; float pool(vec3 p){float q=length((p.xz-uPool.xy)/uPool.zw);return (1.-smoothstep(.86,1.04,q))*(.72+.28*q*q)+exp(-q*q*.5)*.10;} float spill(vec3 p){float r=length(p.xz-uPool.xy);return 1./(1.+r*r*.16)*(.4+.6*exp(-max(p.y-.2,0.)*.25));}';
    const fm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4, uniforms: U, vertexShader: 'attribute vec2 aK; varying vec3 vP,vN; varying vec2 vK; varying float vD; uniform float uSeats; void main(){vP=position;vN=normal;vK=aK;vec4 m=modelViewMatrix*vec4(position,1.);vD=-m.z;gl_Position=projectionMatrix*m; if((uSeats<.5&&position.z>1.9)||(uSeats>1.5&&position.z<1.9))gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: `${LIT} uniform float uBack,uRed; uniform float uFoot[8]; uniform float uT; varying vec3 vP,vN; varying vec2 vK; varying float vD; void main(){ float tag=vK.y; vec3 n=normalize(vN); float dz=clamp((2.-vP.z)/16.,0.,1.); vec3 c=uTint*vK.x*(.020*uAmb+.10*uSpot*spill(vP)*(.45+.55*abs(n.x*.5+n.z*.6)));
       c*=mix(1.,.42,dz); if(tag>.5&&tag<1.5){ float fr=1./(1.+pow(max(vP.z+1.,0.)*.4,2.)); c=uTint*(.010*uAmb+.006)+vec3(.86,.97,1.)*pool(vP)*uSpot*.34; float ft=0.; for(int i=0;i<8;i++){vec2 q=vP.xz-vec2(-2.73+float(i)*.78,1.0); ft+=uFoot[i]*exp(-dot(q*vec2(1.6,.9),q*vec2(1.6,.9))*1.5);} c+=vec3(1.,.96,.9)*ft*.10; }
       if(tag>1.5&&tag<2.5){ float fo=0.; for(int i=0;i<8;i++)fo+=uFoot[i]; c+=vec3(.95,.97,1.)*vK.x*fo*.0030*exp(-vP.y*.4)*step(-1.,vP.z); }
       if(tag>2.5&&tag<3.5){ float r=length(vP.xy-vec2(0.,2.6)); c=uTint*vec3(.55,.95,1.05)*(.012+.050*exp(-r*r*.10))*uBack; }
       if(tag>3.5&&tag<4.5)c=vec3(.77,.006,.018)*uRed*(.10*uAmb+.55*uSpot*spill(vP)+uFlash*.8); if(tag>5.5&&tag<6.5)c*=.5;
       if(tag>19.5){ int id=int(tag-19.5); float f=0.; for(int i=0;i<8;i++)if(i==id)f=uFoot[i]; c+=vec3(1.,.96,.90)*f*(.20+1.5*exp(-vP.y*vP.y*60.)); } else if(tag>9.5){ int id=int(tag-9.5); float f=0.; for(int i=0;i<8;i++)if(i==id)f=uFoot[i]; c=vec3(1.,.95,.86)*(f*2.6+.004); }
       float f=uFlash*(.35+.65*max(n.z,0.)+.25*abs(n.y)); c+=vec3(.92,.97,1.)*f*(tag>3.5&&tag<4.5?0.:vK.x*1.15+.10)*mix(1.,.5,dz); float hz=1.-exp(-vD*.018*uHaze); c+=uTint*hz*(.010*uAmb+.030*uSpot*exp(-pow(length(vP.xy-vec2(0.,3.))/5.,2.)))*step(.5,uAmb+uSpot); gl_FragColor=vec4(c,1.);}` });
    const fmesh = new THREE.Mesh(fg, fm); fmesh.frustumCulled = false; S.add(fmesh);
    // 分层雾幔：拱与拱之间五片极淡的雾
    const mp = [], mz = [-.9, -3.0, -5.3, -7.6, -9.9, -12.2]; for (const z of mz) for (const [x, y] of [[-7, 0], [7, 0], [7, 7], [-7, 0], [7, 7], [-7, 7]]) mp.push(x, y, z); const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mp), 3));
    const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U, vertexShader: 'varying vec3 vP; void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `${LIT} uniform float uT; varying vec3 vP; float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){ vec2 q=vP.xy*vec2(.34,.62)+vec2(vP.z*7.3+uT*.05*(1.+fract(vP.z*.37)),vP.z*2.1); float m=vn(q)*.55+vn(q*2.1+3.)*.30+vn(q*4.3+9.)*.15; float g=smoothstep(.34,.86,m)*exp(-pow((vP.y-.9)/2.1,2.))*smoothstep(7.,3.6,abs(vP.x)); vec3 c=uTint*g*(.012*uAmb+.085*uSpot*(.4+.6*exp(-vP.x*vP.x*.10))+.10*uFlash)*uHaze; gl_FragColor=vec4(c,0.); }`, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const mmesh = new THREE.Mesh(mg, mm); mmesh.frustumCulled = false; mmesh.renderOrder = 4; S.add(mmesh); this.mist = mmesh;
    const N = b.L.length / 9, a = new Float32Array(N * 3), e = new Float32Array(N * 3), k = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const q = i * 9; for (let j = 0; j < 3; j++) { a[i * 3 + j] = b.L[q + j]; e[i * 3 + j] = b.L[q + 3 + j]; k[i * 3 + j] = b.L[q + 6 + j]; } }
    const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); lg.setIndex([0, 1, 2, 0, 2, 3]); lg.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 3)); lg.setAttribute('iB', new THREE.InstancedBufferAttribute(e, 3)); lg.setAttribute('iK', new THREE.InstancedBufferAttribute(k, 3)); lg.instanceCount = N;
    const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, side: THREE.DoubleSide, vertexShader: 'attribute vec3 iA,iB,iK; uniform vec2 uRes; uniform float uSeats; varying float vS,vWd,vA,vD; varying vec3 vP; flat varying int vC; void main(){ vec4 a=modelViewMatrix*vec4(iA,1.),b=modelViewMatrix*vec4(iB,1.); float nr=-.07; if((a.z>nr&&b.z>nr)||(uSeats<.5&&iA.z>1.9)||(uSeats>1.5&&iA.z<1.9)){gl_Position=vec4(2.,2.,2.,1.);return;} if(a.z>nr)a=mix(a,b,(nr-a.z)/(b.z-a.z)); if(b.z>nr)b=mix(b,a,(nr-b.z)/(a.z-b.z)); vec4 ca=projectionMatrix*a,cb=projectionMatrix*b; vec2 h=uRes*.5; vec2 d=cb.xy/cb.w*h-ca.xy/ca.w*h; d=length(d)<1e-3?vec2(1.,0.):normalize(d); vec4 c=position.x<.5?ca:cb; vD=-(position.x<.5?a.z:b.z); float w=iK.y*clamp(9./vD,.75,2.4); vWd=w; vS=position.y*(w*.5+1.2); c.xy+=(vec2(-d.y,d.x)*vS+d*(position.x-.5)*w*.8)/h*c.w; c.z-=.00012*c.w; vA=iK.z; vC=int(iK.x+.5); vP=position.x<.5?iA:iB; gl_Position=c; }',
      fragmentShader: `${LIT} uniform vec3 uPal[5]; uniform float uLine,uRed,uBack; varying float vS,vWd,vA,vD; varying vec3 vP; flat varying int vC; void main(){ float a=smoothstep(vWd*.5+.75,vWd*.5-.55,abs(vS))*vA; vec3 c=uPal[vC]; float dz=clamp((2.-vP.z)/16.,0.,1.); float l=uLine*(.16*uAmb+.95*uSpot*(spill(vP)*.85+.10)+uFlash*1.4)*mix(1.,.55,dz); if(vC==3)l=uRed*(.35*uAmb+.9*uSpot*(spill(vP)*.7+.3)+uFlash); if(vP.z<-13.)l*=uBack; if(vP.y<.02&&vP.z<1.4)l*=1.+pool(vP)*uSpot*.8; l*=smoothstep(.2,1.1,vD); gl_FragColor=vec4(c*l,1.)*a; }`, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const lmesh = new THREE.Mesh(lg, lm); lmesh.frustumCulled = false; lmesh.renderOrder = 3; S.add(lmesh);
  }
  render(g, o) {
    const U = this.U, cam = o.cam || dolly(12), pal = PAL[o.pal || 'blue']; U.uSpot.value = o.spot ?? 1; U.uPool.value.set(...(o.pool || [0, .05, 2.15, 1.25])); U.uAmb.value = o.amb ?? 1; U.uLine.value = o.line ?? 1; U.uFlash.value = o.flash ?? 0; U.uBack.value = o.back ?? 1; U.uRed.value = o.red ?? 1; U.uSeats.value = o.house ? 2 : o.seats === false ? 0 : 1; this.mist.visible = !o.house; U.uHaze.value = o.haze ?? 1; U.uT.value = g.t; pal.forEach((c, i) => U.uPal.value[i].set(...c)); U.uTint.value.set(...(o.pal === 'white' ? [.80, .88, .92] : [.55, .80, .90])); for (let i = 0; i < 8; i++) U.uFoot.value[i] = o.foot?.[i] ?? 0;
    g.scene3d(this.scene, cam, { bg: o.house ? undefined : o.bg || [.0016, .0022, .0028], bloom: { k: .28, thr: .8 }, exp: 1, ...(o.scene || {}) }); return { cam, pt: p => { const v = new THREE.Vector3(...p).applyMatrix4(cam.matrixWorldInverse), z = -v.z; v.applyMatrix4(cam.projectionMatrix); return [(v.x * .5 + .5) * 1920, (.5 - v.y * .5) * 1080, z]; } };
  }
}
export const theater = (g, o = {}) => (g._theater ||= new Theater(g)).render(g, o);

/** 猩红丝线：在三维里下垂，再投到画面；tension 由调用方用 sag 表达（0=绷直） */
export function strings(c, th, list, { col = '#e3122a', hot = '#ff8a94' } = {}) {
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  list.forEach((s, i) => {
    const A = th.pt(s.a), B = s.b.length === 2 ? [...s.b, 0] : th.pt(s.b), k = s.broken != null ? 1 - s.broken : 1; if (A[2] < .1) return; const L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = 18, P = [], sag = (s.sag || 0) * 138, sw = s.sway || 0, vb = s.vib || 0, nx = -(B[1] - A[1]) / (L || 1), ny = (B[0] - A[0]) / (L || 1);
    for (let j = 0; j <= n; j++) { const u = j / n * k, e = 4 * u * (1 - u), w = Math.sin(u * Math.PI * 3) * vb * Math.sin((c._t || 0) * 90 + i); P.push([lerp(A[0], B[0], u) + (sw * e + nx * w), lerp(A[1], B[1], u) + sag * e + ny * w]); }
    const tr = () => { c.beginPath(); c.moveTo(...P[0]); for (let j = 1; j < P.length - 1; j++) c.quadraticCurveTo(P[j][0], P[j][1], (P[j][0] + P[j + 1][0]) / 2, (P[j][1] + P[j + 1][1]) / 2); c.lineTo(...P[P.length - 1]); c.stroke(); };
    const w = s.w ?? 2.6; c.globalAlpha = (s.a_ ?? 1); c.strokeStyle = 'rgba(40,2,6,.85)'; c.lineWidth = w + 2.2; tr(); c.strokeStyle = s.col || col; c.lineWidth = w; tr(); if (s.glow > 0) { c.globalAlpha = (s.a_ ?? 1) * clamp(s.glow); c.strokeStyle = hot; c.lineWidth = Math.max(.8, w * .38); tr(); }
    if (s.knot !== false && k >= 1) { c.globalAlpha = s.a_ ?? 1; c.fillStyle = s.col || col; c.beginPath(); c.arc(B[0], B[1], w * 1.25, 0, TAU); c.fill(); }
    if (k < 1) { const e = P[P.length - 1]; c.globalAlpha = .9; c.lineWidth = .9; c.strokeStyle = s.col || col; for (let q = 0; q < 4; q++) { const a = Math.PI * .5 + (h2(i, q) - .5) * 1.5; c.beginPath(); c.moveTo(e[0], e[1]); c.quadraticCurveTo(e[0] + Math.cos(a) * 6, e[1] + 8, e[0] + Math.cos(a) * 16, e[1] + Math.sin(a) * 18); c.stroke(); } }
  }); c.restore();
}
/** 追光光锥：薄雾、竖向光丝、浮尘；y0 光源（可在画外），y1 台面 */
export function cone(g, { k = 1, x = 960, y0 = -260, y1 = 968, w0 = 40, w1 = 330, c = [.80, .93, 1], dust = 1, ell = 42, roll = 0, blend = 'add' } = {}) {
  if (k <= 0) return; g.gen(`uniform vec4 uA,uB; uniform vec3 uC; uniform vec2 uR; void main(){ vec2 p=P-vec2(960.,540.); p=rot(-uR.x)*p+vec2(960.,540.); float v=(p.y-uA.y)/(uA.z-uA.y); float w=mix(uB.x,uB.y,max(v,0.)); float x=(p.x-uA.x)/w; float bot=uA.z+sqrt(max(0.,1.-x*x))*uB.z; float in_=S(1.02,.90,abs(x)); float edge=exp(-pow((abs(x)-.93)/.05,2.))*.35; float by=S(bot+3.,bot-6.,p.y); float fall=mix(1.25,.42,sat(v)); float str=.62+.38*vn(vec2(x*26.+3.,uT*.12))+.30*vn(vec2(x*70.,uT*.2+4.)); float mist=.55+.9*fbm(vec2(p.x*.0032+uT*.03,p.y*.0026-uT*.02)); float a=(in_*str+edge)*mist*fall*by*S(-.02,.08,v);
   float d=0.; for(int i=0;i<3;i++){float s=34.+float(i)*22.; vec2 q=p/s+vec2(float(i)*7.3+uT*(.10+.05*float(i)),uT*(-.16-.05*float(i))); vec2 id=floor(q); vec2 o2=h22(id+float(i)*31.); float r=length((fract(q)-.2-.6*o2)*s); d+=S(1.7+float(i)*.5,.2,r)*step(.72,h21(id+9.))*(.4+.6*sin(uT*3.+o2.x*40.)); } a=a*.20*uA.w; vec3 c=uC*a+uC*max(d,0.)*in_*by*.55*uB.w*uA.w; o=vec4(c,0.); }`, { uA: [x, y0, y1, k], uB: [w0, w1, ell, dust], uC: c, uR: [roll, 0] }, blend, 'th.cone');
}
