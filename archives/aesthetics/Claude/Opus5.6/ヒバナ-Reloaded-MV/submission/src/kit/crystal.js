/**
 * 粉水晶心（P03 完整 → P04 内裂 → P05 裂到表面 → P06 绽开）与三维半透明碎晶片。D10–D11 首用；E1、I10–I11（倒放拼冷）、L18 复用。
 *   import { heart, crystals, petalK, pose, heartPath, heartAt, HEART, HEART11 } from '../kit/crystal.js';
 *
 * 位置：全部函数都用同一组 {x,y,s}：心的中心（插画像素 780,785）落在画面 (x,y)，s = 立绘缩放。
 *   HEART   = D10 画心位（I10 起、I11 拼合、L18 要同位同大就用它）；HEART11 = D11 左上悬位（E1 接晶片用它）
 *
 * heart(g,{ id:'P03'|'P04'|'P05'|'P06', x,y,s, rot, a, exp, cold 0..1(1=抽成冷灰白), halo 0..1(背后微光), seam 0..2(裂缝/光核里的粉光强度), dim 0..1(整体压暗), art:{其余 g.art 选项，如 rim} })
 *   P06 自带的紫黑椭圆底已在这里去掉，可直接放在任何暗底上。镜头要在 art:[] 里列出用到的 P 编号。
 *
 * crystals(g,{ k, mode:'burst'|'swirl', x,y,s, n=22, seed=1, size=1, cold 0..1, lit=1, a=1, dof=14, near=1, core:[px,py], only:(i)=>bool })
 *   k = 进度，纯函数，倒着给就是倒放：0 晶片还嵌在 P06 环位（不显示）→ 从环位长出、飘开 → 1 已散开、近处几片掠过镜头；可继续给到 1.8（全部出画）
 *   mode 'burst'：从光核向外、朝镜头飘；'swirl'：k 1→0 时自左下绕过心尖、沿右侧卷进光核（I11 倒飞入心）
 *   透明底三维层，叠在 heart() 上面即可。D11 在 64.762 起放，进度统一用 petalK(t)（t 为全片绝对时刻，65.062 之后仍有效）→ E1 直接 crystals(g,{...HEART11,k:petalK(t)}) 就能无缝接住
 * pose(i,{同上}) → {x,y(画面像素), z(朝镜头,px), size, rot:[轴x,y,z,角]}：自己另画碎镜去接晶片时用
 *
 * heartPath({x,y,s}) → [[x,y]×128] P03 精确剪影（顺时针，从上缘凹口起，第 64 点附近是心尖）；heartAt(u,{x,y,s}) → [x,y,切线角]，u=0..1 等弧长
 */
import { THREE } from '../core/gfx.js';
import { clamp, lerp, h2, E, TAU, smooth } from '../core/time.js';

export const HEART = { x: 960, y: 440, s: .64 }, HEART11 = { x: 600, y: 424, s: .74 };
const CX = 780, CY = 785, CORE = [826, 738];
const PATH = [774, 515, 793, 508, 807, 493, 821, 478, 836, 463, 852, 448, 867, 435, 884, 425, 902, 416, 920, 408, 939, 403, 959, 399, 980, 398, 1001, 400, 1021, 403, 1040, 409, 1059, 416, 1077, 425, 1094, 435, 1111, 446, 1127, 459, 1142, 474, 1156, 490, 1167, 506, 1178, 524, 1186, 542, 1194, 560, 1200, 579, 1204, 599, 1207, 619, 1208, 640, 1207, 661, 1205, 682, 1202, 702, 1197, 722, 1191, 741, 1185, 760, 1178, 778, 1169, 796, 1159, 814, 1149, 831, 1138, 848, 1126, 864, 1113, 881, 1100, 897, 1086, 913, 1072, 928, 1058, 943, 1043, 958, 1029, 973, 1014, 986, 999, 1000, 984, 1014, 968, 1027, 951, 1041, 936, 1054, 920, 1067, 903, 1081, 888, 1093, 872, 1107, 856, 1120, 840, 1135, 825, 1147, 809, 1160, 792, 1169, 773, 1167, 757, 1153, 742, 1139, 727, 1125, 712, 1111, 696, 1097, 680, 1084, 664, 1070, 648, 1057, 632, 1046, 616, 1032, 601, 1020, 585, 1007, 569, 993, 553, 980, 537, 966, 522, 952, 507, 938, 492, 924, 478, 908, 464, 893, 450, 878, 436, 862, 424, 846, 413, 829, 403, 812, 392, 794, 384, 776, 375, 758, 369, 739, 364, 720, 359, 701, 355, 681, 352, 660, 352, 639, 354, 618, 357, 598, 362, 579, 369, 560, 377, 542, 387, 524, 398, 507, 410, 491, 424, 475, 439, 461, 456, 448, 472, 437, 490, 427, 508, 418, 526, 411, 546, 407, 566, 403, 587, 403, 608, 403, 628, 407, 647, 413, 665, 421, 682, 432, 699, 444, 714, 457, 730, 472, 744, 487, 758, 503];
const N = PATH.length / 2;
/** P03 精确剪影，映射到画面 */
export const heartPath = ({ x = HEART.x, y = HEART.y, s = HEART.s } = {}) => Array.from({ length: N }, (_, i) => [x + (PATH[i * 2] - CX) * s, y + (PATH[i * 2 + 1] - CY) * s]);
/** 剪影上弧长比例 u 处的点与切线角（顺时针前进方向） */
export function heartAt(u, { x = HEART.x, y = HEART.y, s = HEART.s } = {}) {
  const q = ((u % 1) + 1) % 1 * N, i = Math.floor(q), f = q - i, P = j => [PATH[((j % N + N) % N) * 2], PATH[((j % N + N) % N) * 2 + 1]], a = P(i), b = P(i + 1), c = P(i - 2), d = P(i + 3);
  return [x + (lerp(a[0], b[0], f) - CX) * s, y + (lerp(a[1], b[1], f) - CY) * s, Math.atan2(d[1] - c[1], d[0] - c[0])];
}

const FX = {
  P03: 'c*=1.+uSm*.10*S(.55,1.,l);',
  P04: 'float r4=length(px-vec2(790.,778.)); float w4=exp(-r4*r4/26000.),v4=exp(-r4*r4/130000.); c=mix(c,c*uSc*1.12+uSc*.08,uSm*v4*.60*S(1.02,.40,l)); c+=uSc*w4*(.06+.34*S(.62,.95,l))*uSm;',
  P05: 'float r5=length((px-vec2(792.,806.))*vec2(1.,.92)); float q5=S(440.,90.,r5); float w5=S(.19,.31,c.r-c.g)*S(.86,.52,l); float n5=0.; for(int i=0;i<14;i++){float f=float(i)+.5; vec2 e=vec2(cos(f*2.4),sin(f*2.4))*sqrt(f/14.)*30.; vec4 k=textureLod(tMap,uv+e/uSz,1.6); k.rgb/=max(k.a,.05); n5+=S(.19,.31,k.r-k.g)*S(.86,.52,luma(k.rgb))*k.a;} n5/=14.; float k5=min(uSm,2.); c*=1.-.16*min(k5,1.)*(1.-q5); c=mix(c,uSc*(1.02+.62*q5*k5),w5*sat(k5)*(.35+.65*q5)); c+=uSc*n5*q5*k5*(.42+.5*S(.5,.9,l));',
  P06: 'float hr=length((px-vec2(771.,797.))/vec2(561.,519.)); float dm=1.-S(.10,.30,l); a*=mix(1.,S(.92,.18,hr)*.9,dm); c=mix(c,vec3(l)*uSc*1.25,dm); float w7=exp(-dot(px-vec2(826.,738.),px-vec2(826.,738.))/15000.); c=mix(c,c*uSc*1.35,w7*sat(uSm)*.5*S(1.05,.6,l)); c+=uSc*w7*S(.4,.9,l)*uSm*.14;',
};
/** 画粉水晶心某一状态 */
export function heart(g, { id = 'P03', x = HEART.x, y = HEART.y, s = HEART.s, rot = 0, a = 1, exp = 1, cold = 0, halo = .5, seam = 0, dim = 0, art = {} } = {}) {
  if (a <= 0) return; const e = exp * (1 - dim * .86), tint = [lerp(1, .84, cold), lerp(.60, .95, cold), lerp(.68, 1, cold)];
  if (halo > 0) g.gen('vec2 d=(P-uH.xy)/uH.z; d.y*=1.08; float r=length(d); float v=exp(-r*r*2.2)*.55+exp(-r*1.9)*.32; v*=.86+.28*fbm(d*2.2+uT*.05); o=vec4(uHc*v*uH.w,0.);', { uH: [x, y, 560 * s, halo * a * (1 - dim) * .34], uHc: tint }, 'add', 'cr.halo');
  g.art(id, { x, y, pin: [CX, CY], s, rot, a, exp: e, sat: lerp(1, .05, cold), mul: [lerp(1, .88, cold), lerp(1, .98, cold), lerp(1, 1.06, cold)], con: 1.04, sharp: .3, ...art, fx: FX[id] + (art.fx || ''), u: { uSm: seam, uSc: tint, ...(art.u || {}) } });
}

// ---- 三维晶片 ----
// P06 环上 18 片的位置（插画像素）与个头，其余为心内小片
const HOME = [[460, 405, 1.1], [628, 398, .95], [795, 485, .7], [923, 356, .75], [1114, 370, 1.05], [1243, 490, 1.15], [1251, 742, .95], [1143, 956, 1], [974, 1128, 1.05], [840, 1185, 1.25], [603, 1142, .95], [437, 942, 1], [320, 734, 1.15], [326, 508, 1.1], [643, 616, .8], [606, 840, .95], [880, 948, .8], [1068, 700, .95]];
const PZ = 1800; // 镜头距 z=0 平面（此处 1 单位 = 1 像素）
/** 第 i 片在进度 k 的姿态 */
export function pose(i, { k = 0, mode = 'burst', x = HEART.x, y = HEART.y, s = HEART.s, seed = 1, size = 1, near = 1, core = CORE } = {}) {
  const R = j => h2(i * 7.13 + j * 3.7, seed * 11.3 + 2), H = HOME[i] || (() => { const a = R(1) * TAU, r = 120 + 330 * Math.sqrt(R(2)); return [CORE[0] + Math.cos(a) * r, CORE[1] + 30 + Math.sin(a) * r * .9, .24 + .38 * R(3)]; })();
  const cx = x + (core[0] - CX) * s, cy = y + (core[1] - CY) * s, hx = x + (H[0] - CX) * s, hy = y + (H[1] - CY) * s, dx = hx - cx, dy = hy - cy, L = Math.hypot(dx, dy) || 1, big = H[2]; let X, Y, Z;
  // 近处几片朝镜头飘，其余往外散
  const front = R(5) < .42 * near, out = lerp(.55, 1.7, R(6)) * (front ? .8 : 1); let kk = Math.max(0, k); const ez = kk < 1 ? kk * kk * (1.6 - .6 * kk) : 1 + (kk - 1) * 1.4;
  if (mode === 'swirl') { kk = Math.max(0, kk * 1.75 - .75 * R(21)); const a0 = Math.atan2(dy, dx), r0 = L, a1 = -.35 + R(7) * .5, q = E.ioCubic(clamp(kk * 1.6)), r = lerp(r0 * clamp(kk * 5), 1, 0) + Math.pow(kk, 1.25) * lerp(760, 1500, R(8)), a = lerp(a0, a1, smooth(0, .12, kk)) + (kk * lerp(2.35, 2.95, R(9))) * smooth(0, .1, kk); X = cx + Math.cos(a) * r; Y = cy + Math.sin(a) * r * .82; Z = Math.sin(clamp(kk) * Math.PI) * lerp(-260, 620, R(10)) + q * lerp(-200, 500, R(11)); }
  else { const g2 = kk * lerp(.30, .16, clamp(kk)) + ez * out, w = 1 + g2 * .95; X = cx + dx * w + (R(12) - .5) * 90 * ez; Y = cy + dy * w + (R(13) - .5) * 70 * ez; Z = ez * (front ? lerp(560, 1500, R(14)) : lerp(-520, 420, R(14))); }
  const an = (R(15) - .5) * .5 + kk * lerp(1.2, 4.6, R(16)) * (R(17) < .5 ? -1 : 1), ax = [R(18) - .5, R(19) - .5, (R(20) - .5) * .5], al = Math.hypot(...ax) || 1;
  return { x: X, y: Y, z: Z, size: big * 82 * s * size * lerp(.35, 1, smooth(0, .14, kk)), vis: smooth(0, .05, kk), rot: [...ax.map(v => v / al), an], dir: Math.atan2(dy, dx) };
}
/** D11 绽开进度：64.762 起，先被重音推开一口，再长长地飘 */
export const petalK = t => { const d = t - 64.762; return d <= 0 ? 0 : .20 * (1 - Math.exp(-d * 16)) + .52 * d + .55 * d * d; };

function gem() { // 阶梯切工的晶片：台面 5 边 + 冠部 + 腰 + 亭部 + 底面；aE 四个分量为到各边的归一化距离
  const M = 5, P = [], Ed = [], Cn = [], rings = [[.68, .24], [1, .07], [.97, -.07], [.52, -.28]], pt = (r, i) => { const a = i / M * TAU + .26; return [Math.cos(a) * rings[r][0], Math.sin(a) * rings[r][0], rings[r][1]]; }, put = (p, e, c) => { P.push(...p); Ed.push(...e); Cn.push(c); };
  for (let i = 0; i < M; i++) { const j = (i + 1) % M; put([0, 0, rings[0][1]], [1, 1, 1, 1], -1); put(pt(0, i), [0, 1, 1, 1], i); put(pt(0, j), [0, 1, 1, 1], j); put([0, 0, rings[3][1]], [1, 1, 1, 1], -1); put(pt(3, j), [0, 1, 1, 1], j); put(pt(3, i), [0, 1, 1, 1], i); for (let r = 0; r < 3; r++) { const a = pt(r, i), b = pt(r, j), c = pt(r + 1, j), d = pt(r + 1, i), ea = [0, 1, 0, 1], eb = [1, 0, 0, 1], ec = [1, 0, 1, 0], ed = [0, 1, 1, 0]; put(a, ea, i); put(d, ed, i); put(c, ec, j); put(a, ea, i); put(c, ec, j); put(b, eb, j); } }
  return { P, Ed, Cn };
}
const VS = `attribute vec4 aE,iS; attribute float aC; varying vec3 vP,vL; varying vec4 vE,vI; float h(float n){return fract(sin(n*127.1+311.7)*43758.5453);}
void main(){ vec3 p=position; if(aC>-.5){p.xy*=mix(.72,1.26,h(aC*3.17+iS.x*91.));} p.xy=mat2(1.,(iS.z-.5)*.7,0.,1.)*p.xy; p.y*=mix(1.,1.75,iS.y); p.x*=mix(1.,.66,iS.y); vL=p; vE=aE; vI=iS; vec4 m=modelViewMatrix*instanceMatrix*vec4(p,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }`;
const FS = `varying vec3 vP,vL; varying vec4 vE,vI; uniform vec3 uCore; uniform float uLit,uCold,uBk;
vec3 lin(vec3 c){return pow(c,vec3(2.2));} float bs(float a,float x){float w=fwidth(x)*.9+.003;return smoothstep(a-w,a+w,x);}
vec3 pal(float q){ float x=fract(q); vec3 c=vec3(.40,.45,.50); c=mix(c,vec3(.90,.64,.71),bs(.22,x)); c=mix(c,vec3(1.,.90,.93),bs(.42,x)); c=mix(c,vec3(.55,.59,.64),bs(.52,x)); c=mix(c,vec3(.24,.25,.29),bs(.70,x)); c=mix(c,vec3(.74,.42,.49),bs(.80,x)); c=mix(c,vec3(.20,.07,.10),bs(.92,x)); return lin(c); }
void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))),v=normalize(-vP); if(dot(n,v)<0.)n=-n; vec3 L=uCore-vP; float dl=length(L); L/=dl; float at=1./(1.+dl*dl/(460.*460.)); float nd=dot(n,L); vec3 rf=refract(-v,n,.64),r=reflect(-v,n); float fr=pow(1.-max(dot(n,v),0.),3.);
 vec2 sd=vec2(cos(vI.w*6.28),sin(vI.w*6.28)); float q=dot(rf,vec3(2.3,1.7,.6))+dot(vL.xy,sd)*.62+vL.z*.8+vI.z*5.+uBk*.37; vec3 c=pal(q)*(.17+.62*at+.50*at*abs(nd)); vec3 c2=pal(dot(r,vec3(1.1,-1.6,.8))*1.3+vI.w*3.);
 c+=c2*fr*(.18+.6*at); c+=lin(vec3(1.,.62,.70))*pow(max(nd,0.),2.)*at*.55; c+=vec3(1.,.93,.95)*smoothstep(.970,.996,dot(r,L))*at*2.; float sk=smoothstep(.92,.99,dot(r,normalize(vec3(-.45,.75,.5)))); c+=vec3(.80,.90,1.)*sk*.40;
 vec4 w=vE/max(fwidth(vE),vec4(1e-5)); float ed=min(min(w.x,w.y),min(w.z,w.w)); float ln=1.-smoothstep(.30,1.35,ed); c+=mix(vec3(1.,.84,.88),vec3(1.),.4)*ln*(.10+.62*at)*mix(1.,.25,uBk);
 float g=dot(c,vec3(.3,.59,.11)); c=mix(c,g*vec3(.86,.99,1.07),uCold); c*=uLit; float a=mix(mix(.70,.94,fr),.78,uBk); a=max(a,ln*.7); gl_FragColor=vec4(c*mix(1.,.55,uBk)*mix(a,1.,.25),a); }`;
let K = null; const MAXN = 64;
function build() {
  const { P, Ed, Cn } = gem(), geo = new THREE.InstancedBufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); geo.setAttribute('position', F(P, 3)); geo.setAttribute('aE', F(Ed, 4)); geo.setAttribute('aC', F(Cn, 1)); const iS = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); geo.setAttribute('iS', iS);
  const u = { uCore: { value: new THREE.Vector3() }, uLit: { value: 1 }, uCold: { value: 0 } }, mk = (side, bk) => { const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ side, uniforms: { ...u, uBk: { value: bk } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: !bk, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }), MAXN); m.frustumCulled = false; m.renderOrder = bk ? 1 : 2; return m; };
  const back = mk(THREE.BackSide, 1), front = mk(THREE.FrontSide, 0), scene = new THREE.Scene(); front.instanceMatrix = back.instanceMatrix; scene.add(back, front); const cam = new THREE.PerspectiveCamera(2 * Math.atan(540 / PZ) * 180 / Math.PI, 16 / 9, 40, 9000); cam.position.set(0, 0, PZ); cam.updateMatrixWorld(true); return { scene, cam, u, iS, back, front };
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _z = new THREE.Quaternion(), Z1 = new THREE.Vector3(0, 0, 1);
/** 三维半透明晶片层 */
export function crystals(g, o = {}) {
  const { n = 22, seed = 1, cold = 0, lit = 1, a = 1, dof = 14, only, core = CORE, x = HEART.x, y = HEART.y, s = HEART.s } = o; if (a <= 0) return []; K ||= build(); const L = [];
  for (let i = 0; i < Math.min(n, MAXN); i++) { if (only && !only(i)) continue; const p = pose(i, o); if (p.z > PZ - 120 || p.vis <= 0) continue; p.i = i; L.push(p); } L.sort((p, q) => p.z - q.z);
  L.forEach((p, j) => { _q.setFromAxisAngle(_a.set(p.rot[0], p.rot[1], p.rot[2]), p.rot[3]); _z.setFromAxisAngle(Z1, -p.dir + Math.PI / 2); _q.multiply(_z); K.back.setMatrixAt(j, _m.compose(_p.set(p.x - 960, 540 - p.y, p.z), _q, _s.setScalar(p.size))); K.iS.setXYZW(j, h2(p.i, seed), h2(p.i, seed + 5), h2(p.i, seed + 9), h2(p.i, seed + 13)); });
  K.back.count = K.front.count = L.length; K.back.instanceMatrix.needsUpdate = true; K.iS.needsUpdate = true; K.u.uCore.value.set(x + (core[0] - CX) * s - 960, 540 - y - (core[1] - CY) * s, 60 - PZ); K.u.uLit.value = lit; K.u.uCold.value = cold;
  if (L.length) g.scene3d(K.scene, K.cam, { a, bloom: false, dof: dof ? { f: PZ, a: dof * .42, max: dof } : null }); return L;
}
