// 连：同一颗封装，八颗成一台（HGX B200），再连成一柜（GB200 NVL72）。单位毫米，第一颗封装仍在原点。
// 中轴就是「缝」：昼侧是外壳与散热塔，夜侧只剩金线轮廓，看得见里面的芯片、丝线与水。
import * as THREE from '../../vendor/three.module.js';
import { Boxes, boxMaterial } from '../core/boxes.js';
import { threadGeometry, threadMaterial } from '../core/threads.js';
import { glyphMask } from './seam.js';
import { DIE, HBM, hbmSites } from './layout.js';

export const XC = 150, GX = [0, 300], GZ = [-236, -118, 0, 118], ZC = -59, GY = -20; // 中轴、八颗 GPU 的格位、地面
export const RK = { x: XC, z0: -1010, D: 1068, W: 600, H: 2236, y0: GY, u: 46.5, base: 168 }; // z0 是机柜背面，正面朝 −z
RK.zc = RK.z0 - RK.D / 2; RK.zf = RK.z0 - RK.D;
export const SLOTS = (() => { const o = []; const add = (n, t) => { for (let i = 0; i < n; i++) o.push({ t, u: o.length }); }; add(4, 'pw'); add(8, 'cu'); add(9, 'sw'); add(10, 'cu'); add(4, 'pw'); add(2, 'mg'); let k = 0; for (const s of o) { s.y = RK.y0 + RK.base + (s.u + .5) * RK.u; s.id = s.t === 'cu' || s.t === 'sw' ? k++ : -1; } return o; })();
export const TRAYS = SLOTS.filter(s => s.id >= 0);
const ZG = RK.z0 - 215, ZCPU = RK.z0 - 345; // 托盘里 GPU 与 Grace 的位置
export const TG = [-160, -56, 56, 160];

/** 一颗简化封装：形体与开场那颗一致，晶粒用同一张版图 */
function lite(L, x, y, z, w, hs = hbmSites()) {
  const r = 5.6, W = 84, D = 80, P = (px, py, pz, s, m, u = [0, 0, 0, 0], ex = {}) => L.push({ p: [x + px, y + py, z + pz], s, m, b: .1, u: [u[0], u[1], u[2], w], ...ex });
  P(0, 1, 0, [W, 2, D], 1); P(0, 2.4, 0, [53.6, .6, 56.6], 2);
  P(0, 2.7, D / 2 - r / 2, [W - r, 1.4, r], 0, [0, 0, 1, 0], { b: .26 }); P(0, 2.7, -(D / 2 - r / 2), [W - r, 1.4, r], 0, [0, 0, 1, 0], { b: .26, yaw: Math.PI }); P(W / 2 - r / 2, 2.7, 0, [D - r, 1.4, r], 0, [0, 0, 1, 0], { b: .26, yaw: Math.PI / 2 }); P(-(W / 2 - r / 2), 2.7, 0, [D - r, 1.4, r], 0, [0, 0, 1, 0], { b: .26, yaw: -Math.PI / 2 });
  for (const s of [1, -1]) P(s * (DIE.GAP / 2 + DIE.W / 2), 3.17, 0, [DIE.W, .9, DIE.H], 3, [s, 0, 0, 0], { b: .03 }); for (const h of hs) P(h.x, 3.15, h.z, [HBM.w, .96, HBM.d], 5, [0, 0, 0, 0], { b: .03 });
}

const MATS = /* glsl */`
  else if (id==16) { // 电路板
    s = surf(vec3(.008,.030,.024), 0., .46); if (top){ vec2 g = q/9.; vec2 c = floor(g); float h = hash12(c+rnd*31.); vec2 f = fract(g)-.5; if (h>.5) f = f.yx; float l = grid1(f.y*9./2.2,.16)*step(abs(f.x),.44)*step(.35,h); float via = lnE(length(fract(q/3.)-.5)*3.,.42)*step(.72,hash12(floor(q/3.))); float k = max(l*.55,via); s.alb = mix(s.alb, GOLD*.7, k); s.metal = k; s.emis = n*GOLD*k*.05; } else { s.alb = mix(s.alb, GOLDD, .5*grid1(L.y/1.2,.12)); } }
  else if (id==17) { s = surf(vec3(.70,.71,.69), 1., .32); s.alb *= .82+.18*vnoise(q*vec2(.3,3.)); }
  else if (id==19) { // 交换芯片的盖
    s = surf(mix(GOLD, vec3(1.,.84,.58), .5), 1., .26); if (top){ vec2 a = abs(q)/qs*2.; float m_ = max(a.x,a.y); float l = grid1(m_*6.,.06)*step(m_,.86); s.alb *= 1.-.55*l; } s.f0 = s.alb; s.emis = n*GOLD*(.03+.35*uLink*lnE(ed,1.)); }
  else if (id==20 || id==21) { // 托盘正面：上排细孔网，下排盘位与光口
    s = surf(vec3(.030,.028,.026), .6, .42); if (F.z < -.5) { vec2 g = q/6.; float hol = lnE(length(fract(g)-.5)*6., 1.9)*(1.-smoothstep(.5,1.6,fwidth(g.x))) + .28*smoothstep(.5,1.6,fwidth(g.x)); bool lo = id==20 ? q.y < 3. : q.y < 0.; vec2 b = id==20 ? vec2(q.x/26., (q.y+9.)/20.) : vec2(q.x/17., (q.y+9.)/15.); vec2 bf = abs(fract(b)-.5); float slot = lnE(max(bf.x*(id==20?26.:17.)-(id==20?10.5:6.4), bf.y*(id==20?20.:15.)-(id==20?7.6:5.)), .01); float bez = lnE(ed, 1.6);
      s.alb = mix(vec3(.050,.045,.038), vec3(.006), lo ? slot : hol); s.alb = mix(s.alb, GOLD*.62, id==20 ? .22 : .42); s.metal = .8; s.alb = mix(s.alb, GOLD*.8, bez); float led = lo ? step(.55, hash12(floor(b)+rnd*50.))*lnE(length((fract(b)-vec2(.5,.16))*vec2(26.,20.)), 1.5) : 0.; float bl = .35+.65*step(.4, fract(uTime*(.7+hash12(floor(b)+rnd))+hash12(floor(b)*3.1+rnd))); s.emis = (mix(vec3(.9,.55,.2), vec3(.45,1.,.2), step(.5,hash12(floor(b)*7.7+rnd))))*led*bl*mix(1.2,2.6,n); } }
  else if (id==22) { s = surf(vec3(.022,.024,.028), .5, .44); if (F.z < -.5) { vec2 b = vec2(q.x/72., q.y/40.); vec2 bf = abs(fract(b)-.5); float fan = length((fract(b)-.5)*vec2(72.,40.)); s.alb = mix(s.alb, vec3(.09,.085,.075), lnE(max(bf.x*72.-32., bf.y*40.-17.), .01)); s.alb = mix(s.alb, vec3(.012), lnE(fan, 14.)); float bl = atan(fract(b.y)-.5, (fract(b.x)-.5)*1.8); s.alb += vec3(.06,.055,.045)*lnE(fan,13.)*grid1(bl*1.27+fan*.03,.18); s.emis = vec3(1.,.50,.12)*lnE(length((fract(b)-vec2(.92,.8))*vec2(72.,40.)),1.6)*1.6; } }
  else if (id==24) { // 线缆匣：成千上万根竖直的线
    s = surf(vec3(.030,.026,.022), .4, .5); if (abs(F.y) < .5) { float x = (abs(F.x)>.5?L.z:L.x); float a = vnoise(vec2(x*1.9, L.y*.004)), l = grid1(x/2.1,.36); s.alb = mix(vec3(.012), mix(COPPER, GOLD, a)*.75, l); s.metal = l; s.rough = .34; s.emis = n*GOLD*l*.05; float tk = step(.5,fract(L.y/46.5)) ; s.alb *= .62+.38*tk; } }
  else if (id==25) { s = surf(COPPER*.92, 1., .30); if (top){ float l = grid1(q.x/4.4,.14); s.alb *= 1.-.45*l; s.f0 = s.alb; } }
  else if (id==26) { // Grace
    s = surf(vec3(.62,.64,.64), 1., .30); if (top){ vec2 a = abs(q)/qs*2.; float l = lnE(abs(max(a.x,a.y)-.78)*qs.x*.5,.5); float gr = max(grid1(q.x/4.,.05),grid1(q.y/4.,.05))*step(max(a.x,a.y),.74); s.alb = mix(s.alb, GOLD, max(l,gr*.7)); s.f0 = s.alb; s.emis = n*GOLD*(l*.4+gr*.35); } }
  else if (id==28) { float br = vnoise(vec2(q.x*.02,q.y*1.6)); s = surf(vec3(.55,.56,.55)*(.86+.14*br), 1., .36); }
  else if (id==29) { // 任务板：连字被切成八份
    s = surf(vec3(.014,.034,.11), .3, .34); if (top){ vec2 t = (B.xy + vec2(q.x/qs.x+.5, q.y/qs.y+.5))/vec2(2.,4.); float m_ = smoothstep(.35,.65,textureLod(uMask8, vec2(t.x,1.-t.y), 1.).r); float ink = smoothstep(0.,1.,uInk8*1.6-hash11(B.x*3.+B.y*7.)*.6); float ol = smoothstep(.12,.5,textureLod(uMask8, vec2(t.x,1.-t.y), 2.).r)-m_; s.alb = mix(s.alb, GOLD, m_*ink); s.metal = max(s.metal, m_*ink); s.rough = .26; s.emis = GOLD*(m_*ink*.55 + max(ol,0.)*.22 + lnE(ed,.7)*.5) + GOLD*(1.-ink)*m_*.10; } else { s.alb = GOLD*.7; s.metal = 1.; s.emis = GOLD*.12; } }
  else if (id==30 || id==31) { vec3 hc = id==30 ? vec3(.10,.34,1.) : CINN; s = surf(mix(vec3(.10,.11,.12), hc*.5, .55), .7, .30); if (abs(F.y)<.5) { float fl = .5+.5*cos(6.2832*(L.y/310.*(id==30?1.:-1.) - uTime*.4)); s.emis = hc*(.05+1.1*pow(fl,6.)*uFlowW)*mix(.30,1.,n); } }
  else if (id==32) { s = surf(vec3(.022,.024,.028), .5, .42); if (F.z<-.5||F.z>.5||top){ vec2 c = q; float r_ = length(c); s.alb = mix(s.alb, vec3(.10,.095,.08), lnE(abs(r_-14.), 1.)); } }
  else if (id==33) { s = surf(vec3(.90,.24,.06), .0, .42); s.f0 = vec3(.06); s.emis = n*vec3(.9,.20,.03)*(.25+.6*uFlowW*exp(-fract(L.z/120. + uTime*.8)*4.)); }
`;

export class Server extends THREE.Group {
  constructor() {
    super(); let s = 17; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.uni = { uBuild: { value: 0 }, uSink: { value: 0 }, uLink: { value: 0 }, uInk8: { value: 0 }, uFlowW: { value: 0 }, uTop: { value: 1e5 }, uTask: { value: new THREE.Vector4() }, uPull: { value: new Float32Array(27) }, uMask8: { value: glyphMask(['连'], 512, 512, () => [22, 22, 468]) } };
    const headF = 'uniform float uLink, uInk8, uFlowW; uniform sampler2D uMask8;', opt = { headF, mats: MATS };
    // —— HGX 底板与八个模组 ——
    const B = [], d8 = (x, z) => Math.min(1, Math.hypot(x, z) / 420), add = (L, p, sz, m, w, ex = {}) => L.push({ p, s: sz, m, b: ex.b ?? .5, r: rnd(), u: [...(ex.u || [0, 0, 0]), w], yaw: ex.yaw || 0 });
    add(B, [XC, -14, ZC], [512, 4, 508], 16, .55); for (const e of [-1, 1]) { add(B, [XC + e * 254, -10, ZC], [5, 14, 508], 8, .8); add(B, [XC, -10, ZC + e * 251.5], [512, 14, 5], 8, .8); }
    for (const gx of GX) for (const gz of GZ) {
      const w = d8(gx, gz) * .8, own = gx === 0 && gz === 0; add(B, [gx, -2.4, gz], [166, 3.4, 110], 16, w); for (const e of [-1, 1]) for (const f of [-1, 1]) add(B, [gx + e * 77, -.2, gz + f * 49], [7, 5, 7], 7, w);
      for (const e of [-1, 1]) for (let k = 0; k < 9; k++) { add(B, [gx + e * 53, 2.6, gz + (k - 4) * 10.6], [8, 6.6, 8.6], 8, w); add(B, [gx + e * 63.5, 2.0, gz + (k - 4) * 10.6], [9, 5.4, 8.2], k % 3 ? 8 : 6, w); if (Math.abs(k - 4) < 4) add(B, [gx + e * 74, .3, gz + (k - 4) * 9.2], [4.4, 2.2, 6.2], 6, w, { b: .2 }); }
      if (!own) lite(B, gx, 0, gz, w);
    }
    for (const e of [-1, 1]) { add(B, [XC + e * 42, -4, ZC], [5, 14, 486], 8, .5); }
    for (const z of [ZC - 118, ZC + 118]) { add(B, [XC, -8, z], [70, 6, 70], 1, .5); add(B, [XC, -3.4, z], [50, 3.6, 50], 19, .55, { b: .8 }); for (let k = 0; k < 10; k++) for (const e of [-1, 1]) add(B, [XC + (k - 4.5) * 6.4, -9, z + e * 41], [4, 3, 6], 6, .55, { b: .2 }); }
    for (let k = 0; k < 7; k++) add(B, [XC, -9.5, ZC - 40 + k * 13.4], [44, 3, 7], k % 2 ? 8 : 16, .5);
    for (let k = 0; k < 10; k++) add(B, [XC + (k - 4.5) * 48, -7, ZC + 236], [36, 10, 14], k % 2 ? 9 : 8, .7);
    const grow = `float g_ = clamp(uBuild*1.9 - iB.w*.9, 0., 1.); g_ = 1.-pow(1.-g_,3.); pos.y = ${GY.toFixed(1)} + (pos.y-(${GY.toFixed(1)}))*g_; siz.y *= max(g_,.0001); siz.xz *= step(.002,g_);`;
    this.board = new Boxes(B, boxMaterial({ ...opt, uniforms: this.uni, head: 'uniform float uBuild;', warp: grow }), { lod: 1 }); this.add(this.board);
    // —— 散热塔：昼侧实体，夜侧轮廓 ——
    const K = []; GX.forEach((gx, i) => GZ.forEach((gz, j) => { const w = ((i ? j : 3 - j) + i * 4) / 8; const k = (p, sz, m, ex) => add(K, [gx + p[0], p[1], gz + p[2]], sz, m, w, ex); k([0, 8, 0], [150, 6, 102], 25); for (let f = 0; f < 38; f++) k([(f - 18.5) * 3.9, 43, 0], [1.2, 64, 100], 17, { b: .1, u: [0, f % 37 ? 0 : 1, 0] }); for (const e of [-1, 1]) { k([0, 77, e * 48], [158, 9, 9], 8, { u: [0, 1, 0] }); k([e * 74.5, 77, 0], [9, 9, 87], 8); for (const c of [-40, 0, 40]) k([c, 78, e * 30], [8, 6, 8], 7); } k([0, 79, 0], [140, 4, 25], 0); }));
    this.uCutS = { value: 1 }; const drop = `float dl = clamp(uSink*1.8 - iB.w*.8, 0., 1.); float dn = 1.-pow(1.-dl,3.); pos.y += (1.-dn)*420.; siz *= step(.004, dl);`;
    this.sinks = new Boxes(K, boxMaterial({ ...opt, cut: true, uniforms: { ...this.uni, uCut: this.uCutS }, head: 'uniform float uSink;', warp: drop }), { lod: 1 }); this.add(this.sinks);
    // —— 任务板：一整块切成八份，各去一颗 GPU，再回来拼上 ——
    const Q = []; for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) Q.push({ p: [XC + (i - .5) * 74, 168, ZC + (j - 1.5) * 37], s: [74, 7, 37], m: 29, b: .8, r: rnd(), u: [i, j, GX[i], GZ[j]] });
    this.task = new Boxes(Q, boxMaterial({ ...opt, uniforms: this.uni, head: 'uniform vec4 uTask;', warp: `float a_ = uTask.x, d_ = clamp(uTask.y*1.35 - mod(iB.x*4.+iB.y*3.,8.)*.05, 0., 1.); d_ = d_*d_*(3.-2.*d_); vec3 dst = vec3(iB.z, 104., iB.w); vec3 src = pos; src.xz = vec2(${XC}.,${ZC}.) + (src.xz-vec2(${XC}.,${ZC}.))*(1.+.10*uTask.z); pos = mix(src, dst, d_); pos.y += sin(3.14159*d_)*46. - (1.-a_)*150.; siz *= smoothstep(0.,.3,a_); siz.xz *= 1.-.02*uTask.z;`, night: 'n = min(n, .35);' }), { lod: 1 }); this.add(this.task);
    this.threads(rnd); this.rack(rnd, add, opt);
  }

  /** 板上的 NVLink 走线，与从两颗交换芯片出发、爬进机柜背脊的那一束 */
  threads(rnd) {
    const L = [], y = -11.2; const outline = (x, z, w, h, id, n = 3) => { for (let k = 0; k < n; k++) { const o = k * 2.4, a = w / 2 + o, b = h / 2 + o, c = 6 + o * .4; const P = [[-a, -b + c], [-a, b - c], [-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c]]; L.push({ pts: P.map(q => [x + q[0], GY + .8, z + q[1]]), id: rnd(), a: [Math.min(1, Math.hypot(x, z) / 700), 1, 0, 0] }); } };
    for (const gx of GX) for (const gz of GZ) outline(gx, gz, 168, 112); outline(XC, ZC, 520, 516, 0, 4);
    for (const sd of [0, 1]) for (let g = 0; g < 4; g++) for (let w = 0; w < 2; w++) for (let k = 0; k < 3; k++) {
      const s = sd ? -1 : 1, gx = GX[sd], gz = GZ[g], zs = ZC + (w ? 118 : -118), o = (k - 1) * 3.2 + (w ? 9 : -9), xi = gx + s * 70, ch = gx + s * (86 + ((g * 2 + w) * 3 + k) * 1.35), xe = XC - s * 26, zt = zs + (g - 1.5) * 9 + (k - 1) * 2.6; const z0 = gz + o * 2.4, dz = Math.sign(zt - z0) || 1, c = Math.min(4, Math.abs(zt - z0) / 2);
      L.push({ pts: [[xi, y, z0], [ch - s * c, y, z0], [ch, y, z0 + dz * c], [ch, y, zt - dz * c], [ch + s * c, y, zt], [xe, y, zt]], id: rnd(), a: [.15 + .1 * g, 0, sd * 4 + g, 1] });
    }
    this.link = new THREE.Mesh(threadGeometry(L), threadMaterial({ width: .95, minPx: 1.0, pulse: 1, gap: 210, speed: 150, tail: 26, lum: 4.2, emisDay: .10, emisNight: .55, spread: 1.4, pulseColor: [.72, 1, .42], uniforms: { uLink: this.uni.uLink, uBuild: this.uni.uBuild, uDir: this.uDir = { value: 1 } }, headF: 'uniform float uLink, uBuild, uDir;', mod: `if (vA.y > .5) { pul = 0.; al *= .85*(1.-.55*smoothstep(.5,1.,uBuild)); } else { cut = smoothstep(.0,.04, uLink*1.05 - ((uDir>0.)? len/tot : len/tot)); al *= cut; cyc = fract((uDir>0. ? (tot-len) : len)/uPulseLen - uTime*uPulseSpeed/uPulseLen + rnd*.35); pul = exp(-(1.-cyc)*uPulseLen/uPulseTail)*uPulse*uLink; }` })); this.link.frustumCulled = false; this.link.renderOrder = 6; this.add(this.link);
    // 主干：沿中轴离开八卡底板，铺过地面，爬上机柜背脊，各自进一层托盘
    const T = []; const N = 54; for (let i = 0; i < N; i++) { const t = TRAYS[i % 27], side = i < 27 ? -1 : 1, col = (i % 2), x1 = side * (38 + col * 46) + ((i * 7) % 11 - 5) * 2.4, xa = (i - (N - 1) / 2) * 1.25, zs = ZC - 118 - 27, zr = RK.z0 + 22 + (i % 5) * 7, c = 26; T.push({ pts: [[XC + xa, y, zs], [XC + xa, y, zs - 60 - Math.abs(xa)], [XC + xa * 1.8, GY + 3, zs - 130 - Math.abs(xa)], [XC + xa * 1.8, GY + 3, RK.z0 + 260 - Math.abs(xa) * 1.2], [XC + x1, GY + 3, RK.z0 + 160 - Math.abs(xa) * 1.2], [XC + x1, GY + 3, zr + c], [XC + x1, GY + 3 + c, zr], [XC + x1, t.y - c * .6, zr], [XC + x1, t.y, zr - c * .6], [XC + x1, t.y, RK.z0 - 40]], id: rnd(), a: [rnd() * .4, t.id, side, 0] }); }
    this.trunk = new THREE.Mesh(threadGeometry(T), threadMaterial({ width: 2.0, minPx: 1.0, pulse: 1, gap: 620, speed: 900, tail: 90, lum: 3.0, emisDay: .12, emisNight: .5, spread: .5, pulseColor: [.75, 1, .45] })); this.trunk.frustumCulled = false; this.trunk.renderOrder = 6; this.add(this.trunk);
  }

  rack(rnd, add0, opt) {
    const S = [], G = [], x0 = XC, y0 = RK.y0, zb = RK.z0, zf = RK.zf, H = RK.H; const sh = (p, sz, m, w = -1, ex) => add0(S, p, sz, m, w, ex), gu = (p, sz, m, w = -1, ex) => add0(G, p, sz, m, w, ex);
    // 柜体
    for (const ex of [-1, 1]) { for (const z of [zf + 22, zb - 22]) sh([x0 + ex * 280, y0 + H / 2, z], [40, H, 44], 8, -1, { b: 2 }); sh([x0 + ex * 298, y0 + H / 2, RK.zc], [4, H - 60, RK.D - 90], 28, -1, { b: 1 }); }
    sh([x0, y0 + H - 20, RK.zc], [560, 40, RK.D - 60], 8, -1, { b: 2 }); sh([x0, y0 + 62, RK.zc], [560, 124, RK.D - 60], 8, -1, { b: 2 });
    const band = (a, b) => { const ya = y0 + RK.base + a * RK.u - 5, yb = y0 + RK.base + b * RK.u + 5; for (const y of [ya, yb]) sh([x0, y, zf - 6], [506, 13, 26], 0, -1, { b: 5 }); for (const e of [-1, 1]) sh([x0 + e * 246, (ya + yb) / 2, zf - 6], [13, yb - ya, 26], 0, -1, { b: 5 }); }; band(4, 31); band(35, 37);
    // 各层托盘
    for (const t of SLOTS) {
      const y = t.y, w = t.id, face = { cu: 20, sw: 21, pw: 22, mg: 21 }[t.t]; const L = 820; sh([x0, y, zf + 16], [476, 43, 26], face, w, { b: 1.5 });
      if (w < 0) { sh([x0, y, zf + 330], [470, 40, 580], 8, w, { b: 2 }); continue; }
      sh([x0, y - 20.6, zf + 30 + L / 2], [474, 1.6, L], 28, w, { b: .3 }); for (const e of [-1, 1]) sh([x0 + e * 236.4, y - 1, zf + 30 + L / 2], [1.8, 40, L], 28, w, { b: .3 });
      for (const e of [-1, 1]) { const hx = x0 + e * 118; gu([hx, y - 2, zf - 30], [170, 7, 7], 0, w, { b: 3 }); for (const f of [-1, 1]) gu([hx + f * 84, y - 2, zf - 14], [7, 7, 34], 0, w, { b: 3 }); }
      for (const cx of [-84, -38, 38, 84]) gu([x0 + cx, y, zb - 182], [38, 32, 26], 7, w, { b: 1.5 });
      if (t.t === 'cu') {
        for (const e of [-1, 1]) gu([x0 + e * 108, y - 17.6, ZG - 72], [206, 3, 290], 16, w, { b: .3 });
        for (const gx of TG) { lite(G, x0 + gx, y - 16, ZG, w); sh([x0 + gx, y - 6.5, ZG], [90, 10, 88], 8, w, { b: 1.5 }); sh([x0 + gx, y - 11.6, ZG], [84, 1.6, 82], 25, w, { b: .4 }); }
        for (const e of [-1, 1]) { const cx = x0 + e * 108; gu([cx, y - 14, ZCPU], [70, 3, 66], 1, w, { b: .4 }); gu([cx, y - 11, ZCPU], [48, 4, 46], 26, w, { b: 1.2 }); for (let k = 0; k < 4; k++) for (const f of [-1, 1]) gu([cx + (k - 1.5) * 16, y - 14.4, ZCPU + f * 44], [13, 2.4, 15], 8, w, { b: .4 }); }
        for (let k = 0; k < 8; k++) gu([x0 + (k - 3.5) * 54, y - 2, RK.z0 - 520], [48, 36, 36], 32, w, { b: 2 });
        for (const e of [-1, 1]) for (let k = 0; k < 2; k++) { gu([x0 + e * (70 + k * 96), y - 15, RK.z0 - 690], [84, 3, 170], 16, w, { b: .3 }); gu([x0 + e * (70 + k * 96), y - 11, RK.z0 - 650], [34, 5, 34], 26, w, { b: .8 }); gu([x0 + e * (70 + k * 96), y - 8, RK.z0 - 760], [62, 13, 44], 9, w, { b: 1 }); }
        gu([x0, y - 6, RK.z0 - 330], [13, 9, 290], 33, w, { b: 4 }); gu([x0, y - 6, RK.z0 - 590], [120, 22, 90], 8, w, { b: 1.5 });
      } else {
        gu([x0, y - 17.6, ZG - 150], [430, 3, 460], 16, w, { b: .3 }); for (const e of [-1, 1]) { gu([x0 + e * 100, y - 14, ZG - 110], [78, 4, 78], 1, w, { b: .4 }); gu([x0 + e * 100, y - 9.5, ZG - 110], [56, 5, 56], 19, w, { b: 1 }); sh([x0 + e * 100, y - 1.5, ZG - 110], [96, 10, 92], 8, w, { b: 1.5 }); }
        for (let k = 0; k < 9; k++) gu([x0 + (k - 4) * 46, y - 10, ZG - 330], [36, 14, 60], 9, w, { b: 1 });
      }
    }
    // 背面：母线、线缆匣、分水歧管
    const ya = y0 + RK.base, yb = ya + 37 * RK.u, ym = (ya + yb) / 2, yh = yb - ya; gu([x0, ym, zb - 6], [22, yh, 34], 2, -2, { b: 2 }); gu([x0, ym, zb - 6], [30, yh, 12], 7, -2, { b: 2 });
    const ca = y0 + RK.base + 4 * RK.u, cb = y0 + RK.base + 31 * RK.u; for (const cx of [-84, -38, 38, 84]) gu([x0 + cx, (ca + cb) / 2, zb - 4], [40, cb - ca, 62], 24, -2, { b: 3 });
    for (const e of [-1, 1]) { gu([x0 + e * 186, ym, zb - 8], [30, yh, 30], e < 0 ? 30 : 30, -2, { b: 8 }); gu([x0 + e * 226, ym, zb - 8], [30, yh, 30], 31, -2, { b: 8 }); for (const t of TRAYS) { gu([x0 + e * 186, t.y + 6, zb - 34], [13, 13, 34], 30, -2, { b: 5 }); gu([x0 + e * 226, t.y - 6, zb - 34], [13, 13, 34], 31, -2, { b: 5 }); } }
    const pull = 'if (iB.w > -.5) pos.z -= uPull[int(iB.w+.5)]; { float lo_ = pos.y-siz.y*.5, hi_ = min(pos.y+siz.y*.5, uTop); siz *= step(lo_+.01, hi_); siz.y = max(hi_-lo_, .001); pos.y = lo_+siz.y*.5; }', head = 'uniform float uPull[27]; uniform float uTop;';
    this.shell = new Boxes(S, boxMaterial({ ...opt, cut: true, uniforms: { ...this.uni, uCut: this.uCutS }, head, warp: pull }), { lod: 1 }); this.guts = new Boxes(G, boxMaterial({ ...opt, uniforms: this.uni, head, warp: pull }), { lod: 1 }); this.rackG = new THREE.Group(); this.rackG.add(this.shell, this.guts); this.add(this.rackG);
    // 水：冷水自内侧歧管进托盘，绕过芯片，变成热水从外侧歧管出来；电：沿母线上行
    const W = []; for (const t of TRAYS) for (const e of [-1, 1]) { const xs = x0 + e * 186, xr = x0 + e * 226, z = zb - 40; for (let k = 0; k < 2; k++) { const o = k * 5; W.push({ pts: [[xs, t.y + 6 + o, z], [xs - e * 10, t.y + 6 + o, z - 60], [x0 + e * (178 - k * 20), t.y + 5, ZG + 30], [x0 + e * (60 + k * 12), t.y + 5, ZG + 22 - k * 30], [x0 + e * (56 + k * 10), t.y + 5, ZG - 60], [x0 + e * (108 - k * 8), t.y + 5, ZCPU + 6], [x0 + e * (200 - k * 6), t.y + 3, ZCPU + 40], [xr - e * 4, t.y - 6 + o, ZG + 10], [xr, t.y - 6 + o, z]], id: rnd(), a: [0, t.id, e, k] }); } }
    this.water = new THREE.Mesh(threadGeometry(W), threadMaterial({ width: 3.4, minPx: .9, pulse: 1, gap: 260, speed: 240, tail: 60, lum: 2.2, emisDay: .1, emisNight: .5, uniforms: { uFlowW: this.uni.uFlowW, uPull: this.uni.uPull }, headF: 'uniform float uFlowW, uPull[27];', mod: 'float hot = smoothstep(.34,.62,len/tot); col = mix(vec3(.10,.36,1.), vec3(.95,.14,.03), hot); al *= uFlowW*(1.-smoothstep(4.,60.,uPull[int(vA.y+.5)]));', last: 'c = col*(.55*n+.30) + col*pul*2.6 + c*.12;' })); this.water.frustumCulled = false; this.water.renderOrder = 6; this.rackG.add(this.water);
    const E = []; for (let k = 0; k < 5; k++) for (const t of SLOTS) if ((t.u + k) % 5 === 0) E.push({ pts: [[x0 + (k - 2) * 5, ya - 40, zb + 14], [x0 + (k - 2) * 5, t.y - 10, zb + 14], [x0 + (k - 2) * 5, t.y, zb + 4], [x0 + (k - 2) * 2, t.y - 4, zb - 160], [x0 + (k - 2) * 2, t.y - 4, zb - 420]], id: rnd(), a: [0, t.id, 0, 0] });
    this.power = new THREE.Mesh(threadGeometry(E), threadMaterial({ width: 2.6, minPx: .9, pulse: 1, gap: 700, speed: 1500, tail: 120, lum: 5, emisDay: .1, emisNight: .25, pulseColor: [1, .52, .14], uniforms: { uFlowW: this.uni.uFlowW }, headF: 'uniform float uFlowW;', mod: 'al *= uFlowW;' })); this.power.frustumCulled = false; this.power.renderOrder = 6; this.rackG.add(this.power);
  }
}
