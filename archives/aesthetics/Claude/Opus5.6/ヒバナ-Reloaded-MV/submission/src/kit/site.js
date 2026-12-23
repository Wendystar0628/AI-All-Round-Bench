// B 包点（G2–G7 同一空间、同一套光与烟）：体积烟着色器 + 三维包点场景。
import { THREE, hex } from '../core/gfx.js';
import { rng, TAU } from '../core/time.js';
import { bake, std, env, box, TILE } from './mat.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';
const col = c => typeof c === 'string' ? hex(c) : c;

// ---------------- 体积烟 ----------------
// 噪声烘成一张可平铺贴图：R 大团翻卷、G 中团、B 细碎边、A 柔雾；着色时只做贴图采样，几层叠起来也便宜。
const SMK = `float pw(vec2 u,vec2 q){vec2 p=u*q,i=floor(p),f=fract(p);float d=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 e=vec2(x,y);vec2 r=e+h22(mod(i+e,q)+uSeed*13.+3.)-f;d=min(d,dot(r,r));}return sqrt(d);}
float wf(vec2 u,vec2 q){return sat(1.-pw(u,q))*.56+sat(1.-pw(u+.37,q*2.))*.28+sat(1.-pw(u+.71,q*4.))*.16;}
void main(){vec2 u=vUv;float p=sat((pf(u,vec2(4.))-.26)*2.05),w=sat((wf(u,vec2(6.))-.18)*1.75);o=vec4(sat(p*.46+w*.54),sat((wf(u+.13,vec2(15.))-.2)*1.8),sat((wf(u+.5,vec2(38.))-.2)*1.8),sat((pf(u+.23,vec2(5.))-.25)*2.));}`;
export const smokeTex = g => bake(g, 'gsmk', 1024, 1024, SMK, { seed: 5 });
const VS_ = `uniform sampler2D tN; uniform vec4 uNs,uTh,uLt,uEr,uSh; uniform vec3 uC0,uC1,uAm; uniform vec4 uTr[4]; uniform vec3 uTc[4];
float shp(vec2 p){float s=0.;{__SHAPE__}return s;}
float hgt(vec2 p){vec2 q=p*uNs.xy+uNs.zw;vec4 w=textureLod(tN,q*.37+uEr.zw,2.);vec2 v=(vec2(w.a,w.r)-.5)*uEr.x;vec4 a=texture(tN,q+v),b=texture(tN,q*2.31+v*2.1+.31);float f=(a.r*.64+a.a*.36)*.80+b.r*.20+shp(p);return f-((1.-b.g)*.60+(1.-b.b)*.40)*uEr.y*(1.-.72*S(uTh.x,uTh.x+.42,f));}
float hlo(vec2 p){vec2 q=p*uNs.xy+uNs.zw;vec4 a=textureLod(tN,q,5.2);return (a.r*.64+a.a*.36)*.80+.10+shp(p);}
float dn(float h){return S(uTh.x,uTh.x+uTh.y,h);}
void main(){vec2 p=P;float h=hgt(p),d=dn(h);if(d<.002){o=vec4(0.);return;}
 vec2 L=uLt.xy-p;float ld=length(L);vec2 l=L/max(ld,1.);float j=.55+.9*h21(p+fract(uT)*61.),tau=0.,sp=0.;for(int i=0;i<5;i++){float ds=uSh.x*(.5+.75*float(i));sp+=ds;tau+=dn(hgt(p+l*min(sp*j,ld)))*ds/uSh.x*step(sp*j,ld+ds);}
 float T=exp(-tau*uSh.y)*.68+exp(-tau*uSh.y*.22)*.32;float e=uSh.z;vec2 g1=vec2(hgt(p+vec2(e,0.))-h,hgt(p+vec2(0.,e))-h),g2=vec2(hgt(p+vec2(e*5.,0.))-h,hgt(p+vec2(0.,e*5.))-h)*.36;vec3 n=normalize(vec3(-g1*.45-g2,uSh.w));
 float nl=sat(dot(n,normalize(vec3(l,.30)))*.80+.20),ao=sat(.60+(h-hlo(p))*2.6),fall=exp(-pow(ld/uLt.z,1.25));
 vec3 c=uC0+uAm*(.25+.75*sat(.45-n.y*.65))*ao+uC1*uLt.w*(T*(.10+1.05*nl*nl)*(.35+.65*ao)*(.06+.94*fall)+(1.-d)*T*fall*.42);
 for(int i=0;i<4;i++){if(uTr[i].w<=0.)continue;vec2 q=uTr[i].xy-p;float r=length(q);c+=uTc[i]*uTr[i].w*exp(-r/uTr[i].z)*(.25+1.1*sat(dot(n,normalize(vec3(q/max(r,1.),.5)))))*(.4+.6*ao);}
 float a=(1.-exp(-d*uTh.z))*uTh.w;__FX__ o=vec4(c*a,a);}`;
const frags = new Map(), T0 = [0, 1, 2, 3].map(() => new THREE.Vector4()), TC = [0, 1, 2, 3].map(() => new THREE.Vector3());
/**
 * 体积烟：密度 = 噪声 + 形状偏置（shape 片段对 s 赋值，p=像素坐标），沿光路步进算自阴影，密度梯度当法线出团块。
 * { px=1300 一张噪声铺多少像素, stretch:[x,y], move:[x,y] 采样位移(像素), warp, ero 边缘撕碎, thr 阈值(小=更满), soft 边缘软, k 浓度, a,
 *   shape:'s=...;', u:{形状用的 uniform}, fx:'…c,a…', light:[x,y] 点光源像素位置, reach 光衰减半径, lk 光强, c0 暗部, c1 受光, am 环境, step 光步长, shade 自阴影强度, bump 法线尺度,
 *   tr:[[x,y,半径,强度,色]...] 最多 4 个局部点光（曳光弹照亮烟） }
 */
export function vsmoke(g, { px = 1700, stretch = [1, 1], move = [0, 0], seed = 0, warp = .12, ero = .30, thr = .30, soft = .34, k = 3.4, a = 1, shape = '', u = {}, fx = '', light = [960, 0], reach = 900, lk = 1, c0 = '#0a0d10', c1 = '#c9d6db', am = '#10161a', step = 30, shade = .42, bump = .16, bstep = 8, tr = [], blend = 'over' } = {}) {
  const key = shape + fx; let f = frags.get(key); if (!f) { f = VS_.replace('__SHAPE__', shape).replace('__FX__', fx); frags.set(key, f); }
  const sx = 1 / px / stretch[0], sy = 1 / px / stretch[1]; for (let i = 0; i < 4; i++) { const q = tr[i]; T0[i].set(q ? q[0] : 0, q ? q[1] : 0, q ? q[2] : 1, q ? q[3] : 0); const c = q ? col(q[4]) : [0, 0, 0]; TC[i].set(c[0], c[1], c[2]); }
  g.gen(f, { tN: smokeTex(g), uNs: [sx, sy, seed * .377 - move[0] * sx, seed * .591 - move[1] * sy], uTh: [thr, soft, k, a], uLt: [light[0], light[1], reach, lk], uEr: [warp, ero, seed * .13, seed * .29 + g.t * .006], uSh: [step, shade, bstep, bump], uC0: col(c0), uC1: col(c1), uAm: col(am), uTr: T0, uTc: TC, ...u }, blend, 'vs:' + key);
}

// ---------------- B 包点 ----------------
// 米制。后墙面 z=-3，地面 y=0；包点中心在原点，喷漆 B 在后墙右侧。相机随镜头换，空间与物件不动。
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 12; return t; };
/** 磨损：一张 512 的噪声透明图，按块擦掉漆面 */
const wearCanvas = (seed, thr, soft) => {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), R = rng(seed), G = [8, 21, 55, 140].map(m => ({ m, v: Float32Array.from({ length: m * m }, R) })), at = (g, u, v) => { const X = u * g.m, Y = v * g.m, i = Math.floor(X), j = Math.floor(Y), f = X - i, e = Y - j, q = (a, b) => g.v[(b % g.m) * g.m + a % g.m], s = f * f * (3 - 2 * f), r = e * e * (3 - 2 * e); return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - r) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * r; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i / n, v = j / n, f = at(G[0], u, v) * .34 + at(G[1], u, v) * .28 + at(G[2], u, v) * .22 + at(G[3], u, v) * .16; im.data[(j * n + i) * 4 + 3] = 255 * Math.max(0, Math.min(1, (f - thr) / soft)); }
  x.putImageData(im, 0, 0); return c;
};
const wear = (x, w, h, seed, thr = .56, soft = .07, sc = 1) => { x.save(); x.globalCompositeOperation = 'destination-out'; const p = x.createPattern(wearCanvas(seed, thr, soft), 'repeat'); p.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); x.fillStyle = p; x.fillRect(0, 0, w, h); x.restore(); };
/** 喷漆：外沿一圈漆雾 + 实心 + 流挂 */
const spray = (x, draw, { fog = 18, drips = [] } = {}) => { x.save(); x.filter = `blur(${fog}px)`; x.globalAlpha = .30; draw(); x.filter = 'blur(1.4px)'; x.globalAlpha = .94; draw(); x.filter = 'none'; x.lineCap = 'round'; for (const [X, Y, L, W] of drips) { const g = x.createLinearGradient(0, Y, 0, Y + L); g.addColorStop(0, x.fillStyle); g.addColorStop(1, 'rgba(0,0,0,0)'); x.strokeStyle = x.fillStyle; x.lineWidth = W; x.globalAlpha = .85; x.beginPath(); x.moveTo(X, Y); x.lineTo(X, Y + L); x.stroke(); } x.restore(); };
/** 模板字：衬线字被两道连接桥切开 */
const stencil = (x, ch, X, Y, size, cuts) => { const q = document.createElement('canvas'); q.width = x.canvas.width; q.height = x.canvas.height; const c = q.getContext('2d'); c.font = `900 ${size}px "HB Serif"`; c.textAlign = 'center'; c.fillStyle = x.fillStyle; c.fillText(ch, X, Y); c.globalCompositeOperation = 'destination-out'; for (const [a, b, w, h] of cuts) c.fillRect(X + a * size, Y + b * size, w * size, h * size); return () => x.drawImage(q, 0, 0); };

export class Site {
  constructor(g) {
    this.g = g; const S = this.scene = new THREE.Scene(), M = this.mat = { wall: std(g, 'concrete', { color: 0xc4ccd1, bump: 1.2 }), floor: std(g, 'floor', { color: 0xffffff, bump: 1.3, env: 1.2 }), paint: std(g, 'paint', { color: 0xb8c4ca }), edge: std(g, 'paint', { color: 0xffffff, rough: .8 }), steel: std(g, 'steel', { color: 0x59636a, rough: 1.2 }), dark: std(g, 'paint', { color: 0x4a5459 }) };
    S.environment = env(g, 'dark'); S.environmentIntensity = .5; const L = {}, R = rng(17), P = new THREE.Matrix4();
    const add = (k, geo, x, y, z, base) => { const q = geo.index ? geo.toNonIndexed() : geo; q.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, z)); if (base) q.applyMatrix4(base); (L[k] ||= []).push(q); };
    // 后墙：3.2 m 模板板块 + 钢肋柱 + 管线
    for (let i = -7; i <= 4; i++) { add('wall', box(3.18, 2.18, .3, { tile: TILE.concrete, bevel: .012, uo: [R(), R()] }), i * 3.2 + 1.6, 1.09, -3.15); add('wall', box(3.18, 2.38, .3, { tile: TILE.concrete, bevel: .012, uo: [R(), R()] }), i * 3.2 + 1.6, 3.41, -3.15); }
    for (const x of [-19.2, -12.8, -6.4, -.02, 6.4, 12.8]) { add('dark', box(.34, 4.6, .2, { tile: 1.5, bevel: .012 }), x, 2.3, -2.92); add('steel', box(.46, .16, .34, { tile: 1, bevel: .01 }), x, .08, -2.88); for (let k = 0; k < 5; k++) add('steel', box(.05, .05, .03, { tile: 1, bevel: .008 }), x + (k % 2 ? .1 : -.1), .5 + k * .9, -2.81); }
    for (const [y, r] of [[4.02, .055], [4.2, .035], [3.86, .028]]) { const c = new THREE.CylinderGeometry(r, r, 42, 14); c.rotateZ(Math.PI / 2); add('steel', c, -3, y, -2.86 + r); }
    for (let i = -20; i < 15; i += 1.6) add('steel', box(.05, .5, .12, { tile: 1, bevel: .008 }), i, 4.04, -2.9);
    // 掩体箱
    const crate = (w, h, d, x, y, z, a = 0) => { const B = new THREE.Matrix4().makeRotationY(a).setPosition(x, y + h / 2, z), t = .075; add('paint', box(w - .05, h - .05, d - .05, { tile: 1.5, bevel: .012, uo: [R(), R()] }), 0, 0, 0, B);
      for (const sy of [-1, 1]) { for (const sz of [-1, 1]) add('edge', box(w, t, t, { tile: 1.5, bevel: .012, uo: [R(), R()] }), 0, sy * (h - t) / 2, sz * (d - t) / 2, B); for (const sx of [-1, 1]) add('edge', box(t, t, d, { tile: 1.5, bevel: .012, uo: [R(), R()] }), sx * (w - t) / 2, sy * (h - t) / 2, 0, B); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('edge', box(t, h, t, { tile: 1.5, bevel: .012, uo: [R(), R()] }), sx * (w - t) / 2, 0, sz * (d - t) / 2, B);
      const n = Math.round(w / .5); for (let i = 1; i < n; i++) for (const sz of [-1, 1]) add('edge', box(.045, h - .1, .03, { tile: 1.5, bevel: .008 }), -w / 2 + i * w / n, 0, sz * (d / 2 - .018), B);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add('steel', box(.15, .15, .15, { tile: 1, bevel: .014 }), sx * (w / 2 - .066), sy * (h / 2 - .066), sz * (d / 2 - .066), B); };
    this.crates = [[1.7, 1.25, 1.3, 5.5, 0, -1.7, .10], [1.1, .8, .9, 5.8, 1.25, -1.85, -.22], [1.0, .78, 1.0, 3.75, 0, -1.1, -.32], [1.5, 1.4, 1.2, -5.1, 0, -1.9, .16], [.9, .7, .9, -5.3, 1.4, -1.9, -.3], [1.3, 1.1, 1.2, -3.4, 0, 3.7, .42], [1.6, 1.3, 1.2, 9.6, 0, -1.6, -.12], [1.4, 1.2, 1.2, -9.4, 0, -1.7, .2], [1.8, 1.5, 1.3, -13.6, 0, -1.9, -.1], [1.0, .8, 1, -12, 0, -1.2, .4], [1.5, 1.2, 1.3, -17.4, 0, -1.8, .15], [1.2, 1.0, 1.1, 2.7, 0, 5.2, -.3]];
    for (const c of this.crates) crate(...c);
    for (const k in L) { const m = new THREE.Mesh(mergeGeometries(L[k]), M[k]); m.castShadow = m.receiveShadow = true; S.add(m); }
    const F = new THREE.PlaneGeometry(60, 40), uv = F.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 60 / TILE.floor, uv.getY(i) * 40 / TILE.floor); const fl = this.floor = new THREE.Mesh(F, M.floor); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, 6); fl.receiveShadow = true; S.add(fl);
    // 喷漆与标线
    const decal = (t, w, h, pos, rx = 0, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .82, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...o })); m.position.set(...pos); m.rotation.x = rx; m.receiveShadow = true; S.add(m); return m; };
    const white = '#e3e9ec', red = '#d80f26';
    this.B = decal(canvasTex(1300, 1500, (x, w, h) => { x.fillStyle = white; const d = stencil(x, 'B', 640, 1210, 1500, [[-.115, -.8, .036, .9], [.02, -.372, .4, .034]]); spray(x, d, { fog: 26, drips: [[300, 1190, 210, 9], [352, 1195, 90, 6], [760, 1200, 250, 8], [812, 1190, 130, 6], [930, 1130, 120, 5], [905, 610, 90, 5]] }); wear(x, w, h, 31, .60, .06, 1.7); wear(x, w, h, 47, .66, .03, .6); }), 2.86, 3.3, [3.92, 2.12, -2.985]);
    this.arrow = decal(canvasTex(1024, 512, (x, w, h) => { x.fillStyle = red; const d = () => { for (const [a, b] of [[430, 590], [614, 774], [798, 958]]) x.fillRect(a, 196, b - a, 120); x.beginPath(); x.moveTo(406, 60); x.lineTo(406, 452); x.lineTo(70, 256); x.closePath(); x.fill(); }; spray(x, d, { fog: 16, drips: [[250, 356, 90, 6], [500, 312, 120, 6], [690, 312, 60, 5]] }); wear(x, w, h, 12, .62, .06, 1.2); }), 1.8, .9, [1.62, 1.98, -2.985], 0, { color: 0x7d7d7d, roughness: 1 }); this.arrow.scale.x = -1;
    this.arrow.material.emissive.set(0xd80f26); this.arrow.material.emissiveMap = this.arrow.material.map; this.arrow.material.emissiveIntensity = .24;
    decal(canvasTex(1024, 256, (x, w, h) => { x.fillStyle = white; x.globalAlpha = .8; x.font = '700 92px "HB Mono"'; x.fillText('SITE—B / 02', 40, 118); x.fillRect(40, 160, 640, 10); x.font = '400 44px "HB Mono"'; x.fillText('HOLD THIS LINE', 40, 228); wear(x, w, h, 5, .56, .08); }), 1.7, .425, [6.02, 1.86, -2.985]);
    decal(canvasTex(2048, 1536, (x, w, h) => { x.fillStyle = white; const m = 128, line = (a, b, c, d) => x.fillRect(a * m, b * m, c * m, d * m); line(1.2, 1.4, 13.2, .14); line(1.2, 1.4, .14, 7.6); line(14.26, 1.4, .14, 7.6); line(1.2, 9, 5.2, .14); line(9.4, 9, 5, .14); x.globalAlpha = .7; for (let i = 0; i < 16; i++) { x.save(); x.beginPath(); x.rect(9.6 * m, 9.24 * m, 4.6 * m, .55 * m); x.clip(); x.translate((9.4 + i * .42) * m, 9.8 * m); x.rotate(-.8); x.fillRect(0, 0, .16 * m, 1.4 * m); x.restore(); } x.globalAlpha = 1; wear(x, w, h, 21, .50, .10, 1.5); wear(x, w, h, 22, .58, .05, .5); }), 16, 12, [0, .004, 1.4], -Math.PI / 2, { roughness: .7 });
    this.floorB = decal(canvasTex(1024, 1024, (x, w, h) => { x.fillStyle = white; x.globalAlpha = 1; const d = stencil(x, 'B', 512, 840, 960, [[-.115, -.8, .04, .9], [.02, -.372, .4, .036]]); spray(x, d, { fog: 12 }); wear(x, w, h, 9, .50, .10, 1.3); wear(x, w, h, 10, .60, .04, .5); }), 1.9, 1.9, [1.75, .005, .55], -Math.PI / 2, { roughness: .7, color: 0x8a9399 });
    // 光：斜切硬光（两块挡板切出斜边）、顶光池、天光
    const spot = (c, pos, tgt, ang, pen, size) => { const l = new THREE.SpotLight(c, 0, 40, ang, pen, 1.6); l.position.set(...pos); l.target.position.set(...tgt); S.add(l, l.target); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.0005; l.shadow.normalBias = .012; l.shadow.radius = 2.2; l.shadow.camera.near = .4; return l; };
    this.key = spot(0xe2f2f9, [-8.2, 6.6, 6.4], [2.4, 1.5, -3], .42, .10, 2048); this.top = spot(0xeaf6fb, [0, 9.4, .5], [0, 0, .5], .185, .22, 1024); this.hemi = new THREE.HemisphereLight(0xa9c6d3, 0x0b0e11, .3); S.add(this.hemi);
    this.back = new THREE.DirectionalLight(0xbfe6f0, 0); this.back.position.set(3, 4, -6); S.add(this.back);
    this.gobo = [[4.6, .1, .05, 1.0], [4.6, .1, .05, -1.35]].map(([w, , d, o]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.55, d), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); const a = this.key.position, b = this.key.target.position, p = a.clone().lerp(b, .22); m.position.copy(p); m.lookAt(a); m.rotateZ(-.62); m.translateY(o); m.castShadow = true; S.add(m); return m; });
    this.k0 = this.key.position.clone(); this.k1 = this.key.target.position.clone(); this.g0 = this.gobo.map(m => m.position.clone());
    // 压角的前景掩体箱：另开一小场景，叠在人物之前
    const F2 = this.fg = new THREE.Scene(); F2.environment = S.environment; F2.environmentIntensity = .35; for (const k in L) L[k].length = 0; crate(1.25, 1.05, 1.1, 0, 0, 0, 0); this.fgBox = new THREE.Group(); for (const k in L) if (L[k].length) this.fgBox.add(new THREE.Mesh(mergeGeometries(L[k]), M[k])); F2.add(this.fgBox); const d1 = new THREE.DirectionalLight(0xe2f2f9, 1.5); d1.position.set(.7, 1.0, -.55); F2.add(d1); F2.add(new THREE.HemisphereLight(0x8fb0bd, 0x050608, .25));
  }
  /** 前景掩体箱（透明底，叠在人物前）：pos, 转角 a */
  front(cam, pos, a = 0, o = {}) { this.fgBox.position.set(...pos); this.fgBox.rotation.y = a; this.g.scene3d(this.fg, cam, { bloom: false, ...o }); }
  /** 渲染场景：key 斜切硬光、top 顶光池、hemi 天光、back 逆光、envk 环境反射、kx 硬光与挡板整体沿 x 平移（横移跟拍时用）；其余选项同 scene3d */
  render(cam, { key = 0, top = 0, hemi = .3, back = 0, envk = .5, gobo = true, kx = 0, ...o } = {}) {
    this.key.position.copy(this.k0).x += kx; this.key.target.position.copy(this.k1).x += kx; this.gobo.forEach((m, i) => { m.position.copy(this.g0[i]).x += kx; });
    this.key.intensity = key; this.top.intensity = top; this.hemi.intensity = hemi; this.back.intensity = back; this.scene.environmentIntensity = envk; for (const m of this.gobo) m.visible = gobo;
    this.g.scene3d(this.scene, cam, { bg: [.004, .005, .006], ...o });
  }
}
export const site = g => g._bsite ||= new Site(g);

// ---------------- 第一人称狙击步枪（G7 抬枪） ----------------
// 机匣/护木/枪管/制退器/瞄准镜全由基本体拼成；-z 朝前，瞄准镜轴在 (0,.075)。炭黑涂装 + 冷青边线。
export class Rifle {
  constructor(g) {
    this.g = g; const S = this.scene = new THREE.Scene(), G = this.group = new THREE.Group(), L = {}, E_ = []; S.environment = env(g, 'studio'); S.environmentIntensity = .55; this.cam = new THREE.PerspectiveCamera(40, 16 / 9, .02, 20); this.cam.updateMatrixWorld(true);
    const put = (k, geo, x, y, z, edge = 0) => { geo.translate(x, y, z); if (edge) E_.push(new THREE.EdgesGeometry(geo, edge)); (L[k] ||= []).push(geo.index ? geo.toNonIndexed() : geo); }, bx = (k, w, h, d, x, y, z, bev = .003, e = 0) => { put(k, box(w, h, d, { tile: .5, bevel: bev }), x, y, z); if (e) { const q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, z); E_.push(new THREE.EdgesGeometry(q)); } }, cy = (k, r0, r1, len, z0, x = 0, y = 0, n = 40, e = 0) => { const q = new THREE.CylinderGeometry(r0, r1, len, n, 1, false); q.rotateX(Math.PI / 2); put(k, q, x, y, z0 - len / 2, e); };
    // 机匣、握把后段、皮轨
    bx('gun', .056, .070, .40, 0, -.034, .02, .006, 1); bx('gun', .046, .030, .36, 0, .010, .02, .005); bx('gun', .050, .10, .34, 0, -.062, .36, .012); bx('dark', .034, .09, .10, 0, -.105, .02, .006, 1);
    bx('dark', .022, .008, .66, 0, .029, -.15, .001); for (let i = 0; i < 40; i++) bx('dark', .026, .007, .0088, 0, .035, .165 - i * .0163, .0012);
    // 护木：八棱、侧面散热槽
    const hg = new THREE.CylinderGeometry(.036, .034, .40, 8, 1); hg.rotateY(Math.PI / 8); hg.rotateX(Math.PI / 2); put('gun', hg, 0, -.012, -.40, 20); for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) bx('hole', .004, .012, .042, sx * .0335, -.010, -.245 - i * .060, .001, 1); for (let i = 0; i < 22; i++) bx('dark', .018, .006, .0088, 0, .025, -.225 - i * .0163, .0012);
    // 枪管与制退器
    cy('steel', .0125, .0110, .56, -.60, 0, -.012); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; bx('hole', .0022, .0022, .40, Math.cos(a) * .0120, -.012 + Math.sin(a) * .0120, -.88, 0); } cy('gun', .0205, .0205, .030, -1.155, 0, -.012, 8); cy('gun', .0225, .0225, .018, -1.195, 0, -.012, 8); cy('gun', .0225, .0225, .018, -1.223, 0, -.012, 8); cy('gun', .0215, .0205, .022, -1.251, 0, -.012, 8); cy('steel', .013, .013, .12, -1.155, 0, -.012);
    // 瞄准镜：目镜—镜管—物镜，调节塔
    const Y = .078; cy('scope', .0178, .0178, .30, .11, 0, Y); cy('scope', .0245, .0178, .030, .140, 0, Y); cy('scope', .0245, .0245, .052, .192, 0, Y, 48, 20); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; bx('dark', .0022, .0016, .026, Math.cos(a) * .0248, Y + Math.sin(a) * .0248, .165, 0); }
    cy('scope', .0178, .0315, .062, -.17, 0, Y); cy('scope', .0315, .0325, .085, -.232, 0, Y, 56, 20); cy('dark', .0335, .0335, .008, -.300, 0, Y, 56, 20); const tw_ = new THREE.CylinderGeometry(.0150, .0160, .030, 28); put('scope', tw_, 0, Y + .030, -.030, 20); const ts = new THREE.CylinderGeometry(.0140, .0150, .026, 28); ts.rotateZ(Math.PI / 2); put('scope', ts, .030, Y, -.030, 20); bx('scope', .040, .038, .062, 0, Y, -.030, .006);
    for (const z of [.055, -.120]) { bx('gun', .046, .046, .020, 0, Y - .018, z, .004, 1); for (const sx of [-1, 1]) bx('steel', .006, .010, .006, sx * .0235, Y, z, .001); }
    const M = { gun: std(g, 'paint', { color: 0x8c979d, rough: .8, env: 1.4 }), dark: std(g, 'paint', { color: 0x3d464b, rough: 1.1 }), steel: std(g, 'steel', { color: 0x59646b, rough: .95 }), scope: std(g, 'steel', { color: 0x3a434a, rough: .82, env: 1.2 }), hole: new THREE.MeshBasicMaterial({ color: 0x010203 }) }; for (const k in M) if (M[k].map) M[k].metalness = .85;
    for (const k in L) G.add(new THREE.Mesh(mergeGeometries(L[k].map(q => { const n = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) n.setAttribute(a, q.attributes[a]); return n; })), M[k]));
    this.edge = new THREE.LineBasicMaterial({ color: new THREE.Color().setRGB(.10, .95, 1.05, THREE.LinearSRGBColorSpace), transparent: true, opacity: .28, depthWrite: false }); for (const q of E_) G.add(new THREE.LineSegments(q, this.edge));
    // 两端镜片：冷青镀膜
    const lens = (r, z, c, k) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...c.map(v => v * k), THREE.LinearSRGBColorSpace), side: THREE.DoubleSide })); m.position.set(0, Y, z); G.add(m); return m; }; this.ocular = lens(.0205, .1925, [.05, .16, .18], 1); lens(.0300, -.3085, [.10, .75, .82], .9);
    const d1 = new THREE.DirectionalLight(0xe6f5fb, 5.2); d1.position.set(-.55, 1, -.45); S.add(d1); const d2 = new THREE.DirectionalLight(0x57e6ee, 1.2); d2.position.set(.9, .25, -.9); S.add(d2); const d3 = new THREE.DirectionalLight(0xf0fbff, 3.4); d3.position.set(-.62, .50, -1); S.add(d3); S.add(new THREE.HemisphereLight(0x9fbcc8, 0x040506, .35)); S.add(G); this.Y = Y;
  }
  /** 摆姿：pos 机匣位置（相机坐标，米），aim [x,y] 枪口指向的画面像素；返回 {mouth, eye:[x,y,r]} 物镜口与目镜的画面位置 */
  pose(pos, aim, roll = 0) { const f = 540 / Math.tan(20 * Math.PI / 180), G = this.group, D = 14; G.position.set(...pos); const t = new THREE.Vector3((aim[0] - 960) / f * D, -(aim[1] - 540) / f * D, -D), m = new THREE.Matrix4().lookAt(G.position, t, new THREE.Vector3(Math.sin(roll), Math.cos(roll), 0)); G.quaternion.setFromRotationMatrix(m); G.updateMatrixWorld(true); const pr = (z, r) => { const v = new THREE.Vector3(0, this.Y, z).applyMatrix4(G.matrixWorld), d = -v.z, p = v.clone().project(this.cam); return [(p.x * .5 + .5) * 1920, (.5 - p.y * .5) * 1080, r * f / Math.max(d, .01)]; }; return { mouth: pr(-.312, .031), eye: pr(.1925, .0205) }; }
  render(o = {}) { this.g.scene3d(this.scene, this.cam, { bloom: { k: .2, thr: .9 }, ...o }); }
}
export const rifle = g => g._rifle ||= new Rifle(g);
