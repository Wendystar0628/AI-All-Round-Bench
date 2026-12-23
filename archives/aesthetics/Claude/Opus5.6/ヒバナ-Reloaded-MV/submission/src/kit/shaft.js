/**
 * 竖井（J7–J9 同一趟下降）：开场那条走廊整条竖转——井轴 = y，井口 y=0，越往下越深；拼合态与 corridor.js 同截面（原右墙→+x，原顶板→-z，原地面→+z，门端在 y=-21）。
 *   import { shaft, pcam, motes, Cast } from '../kit/shaft.js';
 *   const S = shaft(g);  S.render(g, cam, { t, t0:开始松散的时刻, open:false|{…}, port, casts, near }, sceneOpts);
 * pcam([x,y,z], 俯仰弧度, fov, 偏航=0, 滚转=0, [移轴x,移轴y]像素)：俯仰 -90°=笔直俯视（屏上=-z）、0=平视（朝 -z）、+90°=笔直仰视（屏上=+z），三段可连续翻转。
 * state：
 *   t,t0 拼合→松散的时间轴（L(τ) 自 t0 起）        tube 灯管总亮度，tubeF 随深度衰减        beam 井口光柱强度，beamK 体积光浓度，lam 随深度衰减率
 *   port:{x,y,z,w,h,k} 过曝冷白门洞                 door 门端是否可见                          cut:'z' 拆掉镜头一侧（+z）的井壁
 *   casts:[{c:Cast, id, p:[x,y,z], …调光}] 立绘/残骸卡片（朝镜头立着，写深度，可被残块遮挡）    near:[{p,s,r:[rx,ry,rz],k}] 近景大残块
 *   tilt:[x,z] 顶光斜切（每下降 1 m 偏移多少米）      sun 直射强度，nb 阴影法线偏移，bump 混凝土凹凸倍率（擦光太碎时调低）      collar:false 隐藏井口护圈
 * Cast：三维里的立绘卡片。sil 逆光剪影、edge 整圈亮边、rim 方向边光、grad 上下渐变；fe 羽化素材里发丝的平切边。
 * motes(g, cam, t, {n,k,vel,len,box,rb,size})：井中浮尘；给 vel（相对镜头的速度）会拉成短光丝。
 * hang(g).set(cam, u, casts)：J11 半空里急刹悬停、极缓沉降的长廊残段，返回一个 Group，交给 ruin().render 的 extra。
 * pit(g).render(g, cam, {k,bounce,casts}, opts)：井底（地面 y=0，正圆顶光半径 3 m，圈外散落同套残件）；机位用 pitCam(圆半径像素)＝井口正上方长焦俯视。
 */
import { THREE } from '../core/gfx.js';
import { getArt } from '../core/assets.js';
import { std, env, box, TILE } from './mat.js';
import { corridor } from './corridor.js';
import { fractured, rubble, rebar, fracMat, ruinMats, Bag, TR } from './ruin.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';
import { rng, clamp, h1, h2, E, TAU } from '../core/time.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion, EU = THREE.Euler, PI = Math.PI;
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
export const SH = { bays: 23, bay: 3, hx: 1.8, hz: 2.1, rb: 3.0, wallR: 2.62, door: -21 };

/** 镜头前 D 米处、落在画面 (sx,sy) 像素的世界点 */
export function at(cam, D, sx, sy) { const m = cam.projectionMatrix.elements, x = ((sx / 960 - 1) + m[8]) / m[0] * D, y = ((1 - sy / 540) + m[9]) / m[5] * D; return new V3(x, y, -D).applyMatrix4(cam.matrixWorld).toArray(); }
/** 井中相机：俯仰连续可翻过正上/正下 */
export function pcam(p, pitch, fov = 40, yaw = 0, roll = 0, shift = null, near = .05, far = 160) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, near, far), f = new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), u0 = new V3(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)), r0 = new V3().crossVectors(f, u0), u = u0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(r0, Math.sin(roll)), r = new V3().crossVectors(f, u);
  c.matrixAutoUpdate = false; c.position.set(...p); c.matrix.makeBasis(r, u, f.clone().negate()).setPosition(...p); c.quaternion.setFromRotationMatrix(c.matrix); c.matrixAutoUpdate = true; if (shift) { const m = c.projectionMatrix.elements; m[8] = -shift[0] / 960; m[9] = shift[1] / 540; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); } c.updateMatrixWorld(true); return c;
}

// ---------- 井内光照：注入到标准材质 ----------
const LU = { uAx: { value: new THREE.Vector4(3, 1, .05, 1) }, uTp: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uPo: { value: new THREE.Vector4() }, uPh: { value: new THREE.Vector2(1, 1.3) }, uAm: { value: .03 }, uTl: { value: new THREE.Vector2(0, 0) } };
export function lit(m, inst = true) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, LU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + (inst ? 'attribute vec2 aUo;' : '')).replace('#include <uv_vertex>', '#include <uv_vertex>' + (inst ? '\n#ifdef USE_MAP\n vMapUv+=aUo;\n#endif\n#ifdef USE_BUMPMAP\n vBumpMapUv+=aUo;\n#endif\n#ifdef USE_ROUGHNESSMAP\n vRoughnessMapUv+=aUo;\n#endif\n' : '')).replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n wq=instanceMatrix*wq;\n#endif\n vWp=(modelMatrix*wq).xyz;}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec4 uAx,uPo; uniform vec4 uTp[24]; uniform vec2 uPh,uTl; uniform float uAm;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 nW=normalize((vec4(normal,0.)*viewMatrix).xyz),p=vWp;vec2 xz=p.xz+uTl*p.y;float r=length(xz)+.01;vec2 ax=-xz/r;float dep=exp(min(p.y,0.)*uAx.z);
 float e=uAx.y*dep*(max(dot(nW.xz,ax),0.)*.85+.10+.25*max(nW.y,0.))/(1.+max(r-1.6,0.)*max(r-1.6,0.)*.34);
 e+=uAx.w*max(nW.y,0.)*(.3+.7*max(nW.y,0.))/(1.+p.y*p.y*.010)*(p.y>.2?.03+.42*smoothstep(4.3,3.1,r):1.);vec3 Es=vec3(.80,.93,1.)*(e+uAm);
 int k0=int(floor(-p.y/3.));for(int j=-1;j<2;j++){int k=k0+j;if(k<0||k>23)continue;vec4 T=uTp[k];vec3 d=T.xyz-p;d.x-=clamp(d.x,-.8,.8);float l=length(d)+.02;Es+=vec3(.84,.96,1.)*T.w*max(dot(nW,d/l)*.8+.2,0.)/(.10+l*l);}
 if(uPo.w>0.){vec3 c=vec3(uPo.x+clamp(p.x-uPo.x,-uPh.x,uPh.x),uPo.y+clamp(p.y-uPo.y,-uPh.y,uPh.y),uPo.z);vec3 d=c-p;float l=length(d)+.05;d/=l;Es+=vec3(.82,.95,1.)*uPo.w*max(dot(nW,d)*.85+.15,0.)*max(-d.z,.06)/(.22+l*l*.5);}
 totalEmissiveRadiance+=diffuseColor.rgb*Es; }`);
  };
  m.customProgramCacheKey = () => 'shaft' + inst; return m;
}

// ---------- 立绘卡片 ----------
const FE = {
  X02: `{vec2 d=p-vec2(1075.,655.);float th=atan(d.x,-d.y);float n=n1(th*24.)*.6+n1(th*67.+9.)*.4;float yf=316.+126.*n;a*=mix(1.,smoothstep(yf-26.,yf+52.,p.y),smoothstep(1084.,1112.,p.x)*step(294.,p.y)*step(p.y,560.));float m=n1(p.x*.055)*.6+n1(p.x*.16+4.)*.4;a*=1.-smoothstep(1036.,1016.,p.x)*smoothstep(880.,905.,p.x)*smoothstep(214.+52.*m,268.+34.*m,p.y)*step(p.y,306.);a*=1.-smoothstep(1.3,.5,length((p-vec2(578.,312.))/vec2(46.,20.)));a*=1.-smoothstep(1330.,1376.,p.x)*step(172.,p.y)*step(p.y,318.);}`,
  X03: `{vec2 d=p-vec2(1120.,640.);float th=atan(d.x,-d.y);float n=n1(th*30.)*.6+n1(th*82.+3.)*.4;float yf=306.+92.*n;a*=mix(1.,smoothstep(yf-16.,yf+44.,p.y),smoothstep(770.,796.,p.x)*smoothstep(905.,886.,p.x)*step(296.,p.y)*step(p.y,470.));a*=1.-.85*smoothstep(1.2,.5,length((p-vec2(1103.,312.))/vec2(26.,20.)));}`,
  X04: `{float n=n1(p.x*.031)*.6+n1(p.x*.093+5.)*.4;float yf=284.+52.*n;a*=mix(1.,smoothstep(yf-10.,yf+34.,p.y),smoothstep(520.,600.,p.x)*smoothstep(905.,860.,p.x)*step(262.,p.y)*step(p.y,380.));a*=1.-smoothstep(1.25,.7,length((p-vec2(972.,281.))/vec2(58.,20.)));}`,
};
export class Cast {
  /** h 画布高（米），pin 落在位置点上的插画像素 */
  constructor(id, { h = 2, pin = null, fe = FE[id] || '' } = {}) {
    Object.assign(this, { id, hm: h, pin }); const U = this.U = { tMap: { value: null }, uSz: { value: new THREE.Vector2(1, 1) }, uE: { value: new THREE.Vector4(1, 1, 1, 0) }, uMul: { value: new V3(1, 1, 1) }, uR: { value: new THREE.Vector4() }, uRc: { value: new V3() }, uR2: { value: new THREE.Vector4() }, uR2c: { value: new V3() }, uO: { value: new THREE.Vector4() }, uGa: { value: new V3(1, 1, 1) }, uGb: { value: new V3(1, 1, 1) }, uG: { value: new THREE.Vector2(0, 1) }, uSil: { value: new THREE.Vector4() }, uA: { value: 1 } };
    const M = new THREE.ShaderMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide, uniforms: U, vertexShader: 'varying vec2 vU; void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vU; uniform sampler2D tMap; uniform vec2 uSz,uG; uniform vec4 uE,uR,uR2,uO,uSil; uniform vec3 uMul,uRc,uR2c,uGa,uGb; uniform float uA; float hh(float x){return fract(sin(x*127.1)*43758.5453);} float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(hh(i),hh(i+1.),f);}
       float fe(vec2 p){float a=1.;${fe}return a;} float al(vec2 u,float l){return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:textureLod(tMap,u,l).a;} float rim(vec4 r){vec2 d=r.zw*r.x/uSz;float s=0.;for(int i=1;i<=5;i++)s+=1.-al(vU+d*float(i)*.2,float(i)*.35);s*=.2;return s*s*r.y*smoothstep(.22,.72,al(vU,3.6));}
       void main(){vec4 t=texture2D(tMap,vU,-.6);float f=fe(vU*uSz);t*=f;if(t.a<.012)discard;vec3 c=t.rgb/max(t.a,.01);float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,uE.z);c=max((c-.5)*uE.y+.5+uE.w,0.);c=pow(c,vec3(2.2));float k=clamp((vU.y-uG.x)/(uG.y-uG.x),0.,1.);c*=uE.x*uMul*mix(uGa,uGb,k);c=mix(c,uSil.rgb*(1.+3.*l),uSil.a);
        if(uR.y>0.)c+=uRc*rim(uR);if(uR2.y>0.)c+=uR2c*rim(uR2);if(uO.w>0.){float e=0.;for(int i=0;i<12;i++){float q=float(i)*.5236;vec2 d=vec2(cos(q),sin(q))*1./uSz;e+=1.-al(vU+d*uO.w,1.2);e+=.6*(1.-al(vU+d*uO.w*.45,.4));}e/=19.2;c+=uO.rgb*pow(clamp(e*1.9,0.,1.),1.7);}gl_FragColor=vec4(c*t.a*uA,t.a*uA);}` });
    M.premultipliedAlpha = true; M.blending = THREE.CustomBlending; M.blendSrc = THREE.OneFactor; M.blendDst = THREE.OneMinusSrcAlphaFactor; M.blendSrcAlpha = THREE.OneFactor; M.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), M); this.mesh.renderOrder = 5; this.mesh.frustumCulled = false; this.dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: .5, side: THREE.DoubleSide }); this.mesh.customDepthMaterial = this.dep; this.mesh.castShadow = false;
  }
  /** p 位置，roll 平面内旋转（弧度），tilt:[俯仰,偏航] 相对正对镜头的偏角，s 缩放，flat:true 不随镜头转（自己给 quat） */
  set(cam, q = {}) {
    const m = this.mesh, U = this.U, A = getArt(q.id || this.id); m.visible = !!A?.ready && (q.a ?? 1) > .004; if (!m.visible) return m;
    const key = A.id + this.hm; if (this.gid !== key) { this.gid = key; const s = this.hm / A.h, p = this.pin || [A.w / 2, A.h / 2], x0 = -p[0] * s, y1 = p[1] * s, g = m.geometry; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y1, 0, x0 + A.w * s, y1, 0, x0 + A.w * s, y1 - this.hm, 0, x0, y1 - this.hm, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 2, 1, 0, 3, 2]); }
    if (this.dep.map !== A.tex) { this.dep.map = A.tex; this.dep.needsUpdate = true; } m.castShadow = !!q.cast; U.tMap.value = A.tex; U.uSz.value.set(A.w, A.h); m.position.set(...q.p); m.scale.setScalar(q.s ?? 1); if (q.flip) m.scale.x *= -1; m.quaternion.copy(cam.quaternion); if (q.tilt) m.quaternion.multiply(new Q4().setFromEuler(new EU(q.tilt[0], q.tilt[1], 0))); if (q.roll) m.quaternion.multiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), q.roll));
    U.uE.value.set(q.exp ?? 1, q.con ?? 1, q.sat ?? 1, q.lift ?? 0); U.uMul.value.set(...(q.mul || [1, 1, 1])); U.uA.value = q.a ?? 1; U.uSil.value.set(...(q.sil || [0, 0, 0, 0])); const G = q.grad; U.uG.value.set(G ? G.y0 : 0, G ? G.y1 : 1); U.uGa.value.set(...(G ? G.a : [1, 1, 1])); U.uGb.value.set(...(G ? G.b : [1, 1, 1]));
    const R = (r, u, c) => { if (!r || !r.k) { U[u].value.set(0, 0, 0, 0); return; } const l = Math.hypot(...r.dir) || 1, ro = q.roll || 0, x = r.dir[0] / l, y = r.dir[1] / l; U[u].value.set(r.w ?? 10, r.k, (x * Math.cos(ro) - y * Math.sin(ro)) * (q.flip ? -1 : 1), x * Math.sin(ro) + y * Math.cos(ro)); U[c].value.set(...r.c); }; R(q.rim, 'uR', 'uRc'); R(q.rim2, 'uR2', 'uR2c'); const o = q.edge; U.uO.value.set(...(o ? o.c.map(v => v * o.k) : [0, 0, 0]), o && o.k > 0 ? o.w ?? 9 : 0); return m;
  }
}

// ---------- 井体 ----------
class Shaft {
  constructor(g) {
    this.g = g; const S = this.scene = new THREE.Scene(), R = rng(311), I = lit; S.environment = env(g, 'dark'); const M = this.M = { conc: I(std(g, 'concrete', { color: 0xb9c4ca, bump: 1.1 })), concD: I(std(g, 'concrete', { color: 0x7a858c, bump: 1.1 })), floor: I(std(g, 'concrete', { color: 0x59636a, bump: .8 })), frac: I(fracMat(g, { color: 0xc8d2d8 })), steel: I(std(g, 'steel', { color: 0x8b9296, rough: 1.1 })), steelD: I(std(g, 'steel', { color: 0x5c6265, rough: 1.2 })), paint: I(std(g, 'paint', { color: 0xc3cfd6 })), bar: I(new THREE.MeshStandardMaterial({ color: 0x2c3338, roughness: .8, metalness: .3 })) };
    this.kinds = []; const K = (geo, mat, o = {}) => { const k = { geo, mat, it: [], ...o }; this.kinds.push(k); return k; };
    // 五种构件各自登记；side 0:+x 1:-z(原顶) 2:-x 3:+z(原地)
    const T = { tile: TILE.concrete, uo: [.25, .25] }, P = K(box(.2, 1.485, 1.345, { ...T, bevel: .008 }), M.conc), Fr = [0, 1, 2].map(i => { const w = 1.345, h = 1.485, cut = [[[-w / 2, -h / 2], [w * .32, -h / 2], [w / 2, -h * .12], [w / 2, h / 2], [-w / 2, h / 2]], [[-w / 2, -h * .2], [-w * .1, -h / 2], [w / 2, -h / 2], [w / 2, h * .1], [w * .1, h / 2], [-w / 2, h / 2]], [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h * .28], [w * .05, h * .18], [-w * .2, h / 2], [-w / 2, h / 2]]][i], brk = [[0, 1, 0, 0, 0], [1, 0, 0, 1, 0, 0], [0, 0, 1, 1, 0, 0]][i], f = fractured(40 + i, cut, brk, .2, { amp: .09, step: .07, uo: [.25, .25] }), rb = []; for (let k = 0; k < 4; k++) { const p = [[[w * .36, -h * .36], [w * .42, -h * .26], [w * .46, -h * .18], [w * .30, -h * .44]], [[-w * .3, -h * .38], [-w * .4, -h * .28], [w * .3, h * .3], [w * .2, h * .42]], [[w * .35, h * .24], [w * .15, h * .20], [-.02, h * .24], [-w * .12, h * .38]]][i][k], d = [[.8, -.7, .1], [k < 2 ? -.8 : .8, k < 2 ? -.7 : .7, 0], [.15, 1, .1]][i]; rb.push(rebar(900 + i * 7 + k, [p[0], p[1], (k % 2 - .5) * .07], d, .32 + .3 * h1(i * 5 + k), .010, .5)); } const gs = [f.face, f.frac, mergeGeometries(rb.map(x => x.toNonIndexed()))].map(x => { for (const q in x.attributes) if (!['position', 'normal', 'uv'].includes(q)) x.deleteAttribute(q); return x.rotateY(PI / 2); }); return K(mergeGeometries(gs, true), [M.conc, M.frac, M.bar]); });
    const Gd = K(box(.07, 1.44, 1.21, { tile: TILE.paint, bevel: .015 }), M.paint), Cap = K(box(.05, 2.97, .05, { tile: 1 }), M.steelD), Sl = K(box(.2, 1.485, 1.785, { tile: TILE.concrete, uo: [.31, .25], bevel: .008 }), M.concD), Fl = K(box(.16, 1.485, 1.785, { tile: TILE.concrete, uo: [.31, .25], bevel: .008 }), M.floor), Rb = K(box(.2, .2, 4.2, { tile: 1, bevel: .015 }), M.steelD), Re = K(box(.012, .05, 3.7, { tile: 1 }), M.steel), Bm = K(box(.2, .2, 3.4, { tile: 1, bevel: .015 }), M.steelD), Hs = K(box(.05, .17, 1.84, { tile: 1, bevel: .01 }), M.steelD), Tb = this.Tb = K(new THREE.CylinderGeometry(.021, .021, 1.62, 10).rotateX(PI / 2), new THREE.MeshBasicMaterial(), { cast: false, tube: true }), Pp = K(new THREE.CylinderGeometry(.045, .045, 2.98, 12), M.steelD);
    const add = (k, side, out, y, tr, o = {}) => { const a = [0, PI / 2, PI, -PI / 2][side], ox = Math.cos(a), oz = -Math.sin(a), tx = Math.sin(a), tz = Math.cos(a), r = Array.from({ length: 9 }, () => R()), w = o.w ?? 1, tight = side === 0 ? .34 : 1; const it = { x: ox * out + tx * tr, y, z: oz * out + tz * tr, ox, oz, tx, tz, a, bay: Math.floor(-y / 3), d: (side === 0 ? .74 + .10 * r[0] : .62 + 1.05 * r[0] * r[0]) + (o.d || 0), lat: (tr * .30 + (r[1] - .5) * .55 * tight) * w, dy: (r[2] - .5) * .75 * tight, rx: (r[3] - .5) * .62 * tight * w, ry: (r[4] - .5) * .58 * tight * w, rz: (r[5] - .5) * .60 * tight * w, wx: (r[6] - .5) * .16 * tight, wy: (r[7] - .5) * .13 * tight, wz: (r[8] - .5) * .16 * tight, sk: -.10 - .16 * r[3], dl: r[4] * .10, uo: [Math.floor(r[6] * 2) * .5 + (o.uo ? r[2] : 0), Math.floor(r[7] * 2) * .5 + (o.uo ? r[1] : 0)], tint: .72 + .42 * r[8], side, ref: o.ref }; k.it.push(it); return it; };
    for (let b = 0; b < SH.bays; b++) for (const j of [0, 1]) {
      const y = -(b * 3 + .75 + j * 1.5);
      for (const [s, sg] of [[0, 1], [2, -1]]) { for (const tr of [-.06, -1.42]) { const br = b > 1 && h2(b * 7 + j * 3 + s, tr) < .42, k = br ? Fr[Math.floor(h2(b + j, s + tr * 3) * 3)] : P; add(k, s, 1.9, y, tr * sg); } add(Gd, s, 1.8, y, 1.28 * sg, { uo: 1, d: -.12 }); }
      for (const tr of [-.9, .9]) { add(Sl, 1, 2.2, y, tr); add(Fl, 3, 2.18, y, tr); }
      if (!j) { for (const [s, sg] of [[0, 1], [2, -1]]) { add(Cap, s, 1.77, y - .75, .63 * sg, { uo: 1, d: s ? .1 : .08, w: .6 }); if (b) { const q = add(Rb, s, 1.71, -b * 3, 0, { uo: 1, d: -.22, w: .7 }); if (!s) q.d = .92; const e = add(Re, s, 1.606, -b * 3, 0, { uo: 1 }); for (const n of ['d', 'lat', 'dy', 'rx', 'ry', 'rz', 'wx', 'wy', 'wz', 'sk', 'dl']) e[n] = q[n]; } } if (b) { add(Bm, 1, 2.01, -b * 3, 0, { uo: 1, d: -.1 }); if (b > 1) add(Bm, 3, 2.05, -b * 3, 0, { uo: 1, d: .2 }); } const h = add(Hs, 1, 1.995, y - .75, 0, { uo: 1, d: -.15 }), tb = add(Tb, 1, 1.945, y - .75, 0); for (const n of ['d', 'lat', 'dy', 'rx', 'ry', 'rz', 'wx', 'wy', 'wz', 'sk', 'dl']) tb[n] = h[n]; for (const [x, yc] of [[-1.62, 3.86], [1.6, 3.9]]) add(Pp, 1, yc - 2.1, y - .75, x, { uo: 1, w: .6 }); }
    }
    // 混在井壁间的碎块
    const Rk = [0, 1, 2, 3].map(i => { const f = rubble(500 + i, 1, { sub: 5 }); return K(mergeGeometries([f.face, f.frac], true), [M.conc, M.frac], { rock: true }); }); for (let i = 0; i < 560; i++) { const a = R() * TAU, rr = 2.0 + Math.pow(R(), .7) * 1.9, s = .05 + .42 * Math.pow(R(), 3.4), q = Array.from({ length: 6 }, () => R()); Rk[i % 4].it.push({ x: Math.cos(a) * rr, z: Math.sin(a) * rr, y: -R() * SH.bays * 3, s, q, tint: .6 + .5 * q[5], uo: [q[0], q[1]], dl: 0 }); }
    for (const k of this.kinds) { const n = k.it.length, m = k.m = new THREE.InstancedMesh(k.geo, k.mat, n); m.frustumCulled = false; m.castShadow = k.cast !== false; m.receiveShadow = k.cast !== false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); k.uo = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); m.geometry.setAttribute('aUo', k.uo); S.add(m); }
    // 外层井筒：松散开的缝后面仍有实墙
    this.shell = new THREE.Group(); const sm = I(std(g, 'concrete', { color: 0x4a5359, bump: 1 }), false); this._sm = sm; for (let s = 0; s < 4; s++) { const m = new THREE.Mesh(box(9.4, 78, .1, { tile: 3 }), sm); const a = [PI / 2, 0, PI / 2, 0][s]; m.rotation.y = a; m.position.set([4.7, 0, -4.7, 0][s], -39.4, [0, -4.7, 0, 4.7][s]); m.receiveShadow = true; m.userData.side = s; this.shell.add(m); } for (let i = 0; i < 9; i++) for (let s = 0; s < 4; s++) { const m = new THREE.Mesh(this._rg ||= box(9.4, .34, .4, { tile: 1, bevel: .02 }), this._rm ||= I(std(g, 'steel', { color: 0x3c454c, rough: 1.3 }), false)); m.rotation.y = [PI / 2, 0, PI / 2, 0][s]; m.position.set([4.5, 0, -4.5, 0][s], -4.5 - i * 9, [0, -4.5, 0, 4.5][s]); m.userData.side = s; this.shell.add(m); } S.add(this.shell);
    this._collar(g); this._door(g); this._port(g);
    const L = this.sun = new THREE.SpotLight(0xffffff, 0, 0, Math.atan(SH.rb / 60), .05, 0); L.color = lin(.86, .96, 1); L.position.set(0, 60, 0); L.target.position.set(0, -40, 0); L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.camera.near = 40; L.shadow.camera.far = 128; L.shadow.bias = -.0002; L.shadow.normalBias = .02; L.shadow.radius = 2.4; S.add(L, L.target);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(3.04, 96).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.disc.position.y = 2.6; S.add(this.disc);
    this.nearG = new THREE.Group(); this.nk = [0, 1, 2].map(i => { const w = [2.3, 1.7, 2.6][i], h = [1.7, 2.1, 1.3][i], f = fractured(610 + i, [[-w / 2, -h * .3], [-w * .1, -h / 2], [w * .42, -h * .4], [w / 2, h * .1], [w * .2, h / 2], [-w * .35, h * .42]], true, .26, { amp: .13, step: .055, uo: [.25, .25] }), rb = []; for (let k = 0; k < 6; k++) { const a = h2(i, k) * TAU; rb.push(rebar(700 + i * 9 + k, [Math.cos(a) * w * .36, Math.sin(a) * h * .36, 0], [Math.cos(a), Math.sin(a), .1], .45 + .3 * h1(k + i * 4), .012, .5)); } const gs = [f.face, f.frac, mergeGeometries(rb.map(x => x.toNonIndexed()))].map(x => { for (const q in x.attributes) if (!['position', 'normal', 'uv'].includes(q)) x.deleteAttribute(q); return x; }); return mergeGeometries(gs, true); }); this.nmat = [I(std(g, 'concrete', { color: 0x9aa5ac }), false), I(fracMat(g), false), I(new THREE.MeshStandardMaterial({ color: 0x2c3338, roughness: .8 }), false)]; this.nm = []; S.add(this.nearG);
    this.castG = new THREE.Group(); S.add(this.castG); this._beamInit();
  }
  /** 井口：混凝土护圈 + 带螺栓的钢内衬，正圆 */
  _collar(g) {
    const G = this.collar = new THREE.Group(), s = new THREE.Shape(); s.absarc(0, 0, 6.4, 0, TAU); const h = new THREE.Path(); h.absarc(0, 0, 3.16, 0, TAU, true); s.holes.push(h); const e = new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 96 }); { const p = e.attributes.position, n = e.attributes.normal, u = e.attributes.uv; for (let i = 0; i < p.count; i++) Math.abs(n.getZ(i)) > .5 ? u.setXY(i, p.getX(i) / 3 + .25, p.getY(i) / 3 + .25) : u.setXY(i, Math.atan2(p.getY(i), p.getX(i)) * 3.2 / 3, p.getZ(i) / 3); } e.rotateX(PI / 2); e.translate(0, 1.5, 0); const m = new THREE.Mesh(e, lit(std(g, 'concrete', { color: 0x7b858b, bump: 1.6 }), false)); m.receiveShadow = true; G.add(m);
    const pts = [[3.16, .3], [3.03, .3], [3.03, 1.62], [3.50, 1.62], [3.50, 1.54], [3.16, 1.54]].map(p => new THREE.Vector2(...p)), l = new THREE.LatheGeometry(pts, 128); { const p = l.attributes.position, u = l.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, Math.hypot(p.getX(i), p.getZ(i)) + p.getY(i), Math.atan2(p.getZ(i), p.getX(i)) * 3.1); } l.computeVertexNormals(); const st = lit(std(g, 'steel', { color: 0x98a4ac, rough: 1.05 }), false); st.side = THREE.DoubleSide; const lm = new THREE.Mesh(l, st); lm.receiveShadow = true; G.add(lm); const B = []; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; B.push(new THREE.CylinderGeometry(.042, .042, .05, 6).translate(Math.cos(a) * 3.29, 1.645, Math.sin(a) * 3.29)); } G.add(new THREE.Mesh(mergeGeometries(B), lit(std(g, 'steel', { color: 0x59646b }), false)));
    // 护圈环向分缝
    const D = []; for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU; D.push(new THREE.BoxGeometry(3, .03, .025).translate(5, 1.535, 0).rotateY(a)); } G.add(new THREE.Mesh(mergeGeometries(D), new THREE.MeshBasicMaterial({ color: 0x020303 }))); this.scene.add(G);
  }
  /** 门端：取走廊自己的端墙、门框、门扇、锁件，合成整块；(x,y,z)→(x,z-21,2.1-y) */
  _door(g) {
    const cor = corridor(g), G = this.door = new THREE.Group(), by = {}; for (const p of cor.parts) if (p.set === 'base' && /^(end|frame|lintel|leaf|winframe|lock|hinge|plate|lampbase|bolt)$/.test(p.tag) && p.home.z < 1.8) (by[p.mat] ||= []).push((p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()).translate(p.home.x, p.home.y, p.home.z)); const M = cor.mats; for (const k in by) { const gs = by[k].map(u => { for (const a in u.attributes) if (!['position', 'normal', 'uv'].includes(a)) u.deleteAttribute(a); return u; }), src = k === 'plate' ? M.steelDark : M[k], c = src.clone(); G.add(new THREE.Mesh(mergeGeometries(gs), k === 'black' ? src : lit(c, false))); }
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.98, .03, .012), new THREE.MeshBasicMaterial({ color: lin(3.2, 4.4, 4.8) })); st.position.set(0, 2.748, .252); const lp = new THREE.Mesh(new THREE.SphereGeometry(.036, 20, 12), new THREE.MeshBasicMaterial({ color: lin(5, .16, .22) })); lp.position.set(0, 2.885, .262); G.add(st, lp); this.doorIn = new THREE.Group(); G.rotation.x = -PI / 2; G.position.set(0, 0, 2.1); this.doorIn.add(G); this.scene.add(this.doorIn);
  }
  /** 过曝冷白门洞：钢门框嵌在 -z 井壁里，里面是烧白的光 */
  _port(g) {
    const G = this.port = new THREE.Group(), st = lit(std(g, 'steel', { color: 0x87939b, rough: 1.1 }), false), cn = lit(std(g, 'concrete', { color: 0xaab5bc }), false), w = 1.0, h = 1.36; for (const s of [-1, 1]) { const m = new THREE.Mesh(box(.22, h * 2 + .5, .5, { tile: 1, bevel: .02, swap: true }), st); m.position.set(s * (w + .11), 0, 0); G.add(m); const b = new THREE.Mesh(box(1.1, h * 2 + 2.1, .24, { tile: 3, uo: [.25, .25] }), cn); b.position.set(s * (w + .77), 0, -.1); G.add(b); const n = new THREE.Mesh(box(.04, h * 2, .06, { tile: 1, bevel: .01, swap: true }), st); n.position.set(s * (w - .02), 0, .24); G.add(n); }
    for (const s of [-1, 1]) { const m = new THREE.Mesh(box(w * 2 + .44, .25, .54, { tile: 1, bevel: .02 }), st); m.position.set(0, s * (h + .125), .02); G.add(m); const b = new THREE.Mesh(box(w * 2 + .44, .8, .24, { tile: 3, uo: [.3, .1] }), cn); b.position.set(0, s * (h + .65), -.1); G.add(b); }
    this.portL = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), new THREE.MeshBasicMaterial()); this.portL.position.z = -.2; G.add(this.portL); this.scene.add(G);
  }
  _beamInit() { this.vU = {}; }
  /** 松散度：每件自井口向下传开，砸下时一次弹离，随后极缓续漂 */
  loose(tau, it) { const q = tau - it.dl - Math.max(0, -it.y) * .0052; if (q <= 0) return 0; return .62 * E.outExpo(Math.min(1, q / .85)) + .38 * (1 - Math.exp(-q / 1.5)); }
  update(st, cam) {
    const tau = st.t - st.t0, cy = cam.position.y, o = new V3(), q = new Q4(), q2 = new Q4(), e = new EU(), s1 = new V3(1, 1, 1), m = new M4(), cut = st.cut === 'z', P = st.port, up = st.lo ?? 34, dn = st.hi ?? 46, tubeF = st.tubeF ?? .05, dim = st.tube ?? 1;
    for (const k of this.kinds) {
      let n = 0; const M = k.m, C = M.instanceColor.array, U = k.uo.array;
      for (const it of k.it) {
        if (it.y > cy + up || it.y < cy - dn) continue; let c = it.tint;
        if (k.rock) { const L = this.loose(tau, it); if (L <= .02) continue; const a = it.q; if (cut && it.z > 1.5) continue; o.set(it.x * (.75 + .25 * L), it.y - .35 * tau * a[2], it.z * (.75 + .25 * L)); e.set(a[0] * 6.28 + (a[1] - .5) * .5 * tau, a[2] * 6.28 + (a[3] - .5) * .5 * tau, a[4] * 6.28); q.setFromEuler(e); s1.setScalar(it.s * Math.min(1, L * 2)); }
        else {
          if (cut && it.side === 3) continue; const L = this.loose(tau, it), w = L * tau; let d = it.d; if (P && it.side === 1 && !k.tube && Math.abs(it.y - P.y) < 3.0 && Math.abs(it.x - P.x) < 2.3) continue; if (P && it.side === 1 && k.tube && Math.abs(it.y - P.y) < 3) continue;
          o.set(it.x + it.ox * d * L + it.tx * it.lat * L, it.y + it.dy * L + it.sk * w * .5, it.z + it.oz * d * L + it.tz * it.lat * L); q2.setFromAxisAngle(this._y ||= new V3(0, 1, 0), it.a); e.set(it.rx * L + it.wx * w, it.ry * L + it.wy * w, it.rz * L + it.wz * w); q.setFromEuler(e); q.premultiply(q2); s1.setScalar(1);
          if (k.tube) { const f = st.tubeAt ? st.tubeAt(it.bay, tau) : 1, b = dim * f * Math.exp(-it.bay * tubeF); LU.uTp.value[it.bay].set(o.x * .96, o.y, o.z * .97, .52 * b); c = .03 + 5.2 * b; C[n * 3] = c * .9; C[n * 3 + 1] = c; C[n * 3 + 2] = c * 1.05; }
        }
        m.compose(o, q, s1); m.toArray(M.instanceMatrix.array, n * 16); if (!k.tube) C[n * 3] = C[n * 3 + 1] = C[n * 3 + 2] = c; U[n * 2] = it.uo[0]; U[n * 2 + 1] = it.uo[1]; n++;
      }
      M.count = n; M.instanceMatrix.needsUpdate = M.instanceColor.needsUpdate = k.uo.needsUpdate = true;
    }
    // 门端下坠
    const D = this.doorIn; D.visible = st.door !== false && tau < 2.6; if (D.visible) { const f = Math.max(0, tau - .10); D.position.set(.25 * f, SH.door - 5.2 * f * f - 1.2 * f, 0); D.rotation.set(.10 * f, .16 * f, .13 * f); }
    const lk = st.leak ?? 0; this._sm.emissive.copy(lin(.80, .96, 1)).multiplyScalar(lk); this._rm.emissive.copy(this._sm.emissive); this.shell.children.forEach(c => { c.visible = !(cut && c.userData.side === 3) && tau > -1; }); this.collar.visible = st.collar !== false; this.disc.visible = cy < 1.4 && st.disc !== 0; this.disc.material.color.copy(lin(.86, .97, 1)).multiplyScalar(st.disc ?? 3);
    this.port.visible = !!P; if (P) { this.port.position.set(P.x, P.y, P.z); LU.uPo.value.set(P.x, P.y, P.z + .1, (P.k ?? 1) * 6); LU.uPh.value.set(1, 1.36); this.portL.material.color.copy(lin(.88, .98, 1.02)).multiplyScalar((P.k ?? 1) * 2.3); } else LU.uPo.value.w = 0;
    // 近景残块
    const N = st.near || []; while (this.nm.length < N.length) { const x = new THREE.Mesh(this.nk[this.nm.length % 3], this.nmat); x.castShadow = false; this.nearG.add(x); this.nm.push(x); } this.nm.forEach((x, i) => { const a = N[i]; x.visible = !!a; if (a) { x.geometry = this.nk[(a.g ?? i) % 3]; x.position.set(...a.p); x.scale.setScalar(a.s ?? 1); x.rotation.set(...(a.r || [0, 0, 0])); } });
    // 卡片
    const G = this.castG, cs = (st.casts || []).filter(Boolean); G.children.length = 0; for (const a of cs) { G.add(a.c.set(cam, a)); }
    const A = LU.uAx.value; const tl = st.tilt || [0, 0]; LU.uTl.value.set(...tl); this.sun.position.set(-tl[0] * 60, 60, -tl[1] * 60); this.sun.target.position.set(tl[0] * 40, -40, tl[1] * 40); A.set(SH.rb, (st.glow ?? .55) * (st.beam ?? 1), st.lam ?? .045, (st.sky ?? .9) * (st.beam ?? 1)); LU.uAm.value = st.amb ?? .012; this.sun.shadow.normalBias = st.nb ?? .02; for (const m of [this.M.conc, this.M.concD, this.M.floor]) m.bumpScale = (m.userData.b0 ??= m.bumpScale) * (st.bump ?? 1); this.sun.intensity = (st.sun ?? 5.5) * (st.beam ?? 1); this.scene.environmentIntensity = st.env ?? .25;
  }
  render(g, cam, st, o = {}) {
    this.update(st, cam); const sm = g.r.shadowMap; g.scene3d(this.scene, cam, { bg: [.0015, .002, .0026], ao: { r: .6, k: 1.5 }, fog: { c: st.fogc || [.012, .0165, .0195], d: st.fogd ?? .026 }, bloom: { k: .34, thr: 1 }, exp: 1.25, con: 1.07, ...o, before: (r, c) => { sm.autoUpdate = false; sm.needsUpdate = true; o.before?.(r, c); } }); sm.autoUpdate = true; if ((st.beamK ?? 1) > 0) this.beam(g, cam, (st.beamK ?? 1) * (st.beam ?? 1), st);
  }
  /** 井口体积光柱：正圆截面，被护圈碎石切出的竖向光丝；笔直俯视时自然成为放射光丝 */
  beam(g, cam, k, st = {}) {
    g.gen(`uniform sampler2D tDp; uniform mat4 uPI,uCW; uniform vec4 uB; uniform vec2 uY,uTl; void main(){vec2 u=vec2(P.x/1920.,1.-P.y/1080.);float d=texture(tDp,u).r;vec4 a=uPI*vec4(u*2.-1.,min(d,.99999)*2.-1.,1.);vec3 p=a.xyz/a.w;float L=min(length(p),80.);vec3 r=normalize((uCW*vec4(normalize(p),0.)).xyz),c=uCW[3].xyz;
     vec2 e=r.xz+uTl*r.y,h=c.xz+uTl*c.y;float A=max(dot(e,e),1e-6),B=dot(h,e),C=dot(h,h)-uB.x*uB.x,D=B*B-A*C;if(D<=0.){o=vec4(0.);return;}D=sqrt(D);float n=max((-B-D)/A,0.),f=min((-B+D)/A,L);if(r.y>1e-4)f=min(f,max((uY.x-c.y)/r.y,0.));if(f<=n){o=vec4(0.);return;}
     float j=h21(gl_FragCoord.xy+fract(uT)*91.),s=0.,dt=(f-n)/24.;for(int i=0;i<24;i++){float t=n+(float(i)+j)*dt;vec3 q=c+r*t;vec2 z=h+e*t;float rr=length(z)/uB.x;float sh=vn(z*2.1+7.)*.62+vn(z*6.1+3.)*.38;float w=S(1.,.86,rr)*(.16+1.25*S(.40,.74,sh))*exp(min(q.y,0.)*uB.z)*(.62+.72*vn3(q*vec3(.75,.28,.75)+vec3(0.,uT*.22,0.)))*exp(-t*uB.w)*S(.0,1.2,t);s+=w;}
     s*=dt*uB.y;s=s/(1.+s*.55);o=vec4(vec3(.66,.86,.94)*s,1.);}`, { tDp: g.s3.main.depthTexture, uPI: cam.projectionMatrixInverse, uCW: cam.matrixWorld, uB: [SH.rb, .030 * k, st.lam ?? .045, st.near0 ?? .012], uY: [1.6, 0], uTl: st.tilt || [0, 0] }, 'add', 'shaft.beam');
  }
}
export const shaft = g => g._shaft ||= new Shaft(g);

// ---------- 井底 ----------
export const PIT = { r: 3, h: 46 };
export const pitCam = (rpx, x = 0, z = 0, roll = 0) => pcam([x, PIT.h, z], -PI / 2, 2 * Math.atan(540 / (rpx * PIT.h / PIT.r)) / PI * 180, 0, roll, null, 4, 90);
class Pit {
  constructor(g) {
    const S = this.scene = new THREE.Scene(), M = ruinMats(g), B = new Bag(), R = rng(88), P2 = -PI / 2; S.environment = env(g, 'dark'); const G = new THREE.Mesh(new THREE.PlaneGeometry(22, 12, 1, 1).rotateX(P2), M.ground); { const p = G.geometry.attributes.position, u = G.geometry.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 3 + .1, p.getZ(i) / 3 + .4); } G.receiveShadow = true; S.add(G);
    const slab = (seed, w, h, x, z, y, rx, ry, rz, k = 'conc') => { const j = () => (R() - .5) * .55; B.slab(fractured(seed, [[-w / 2 + j(), -h / 2 + j()], [w * .1, -h / 2 - .1], [w / 2 + j(), -h / 2 + j()], [w / 2 + j() * .4, h / 2 + j()], [-w * .1, h / 2 - .3], [-w / 2 + j(), h / 2 + j()]], [1, 1, seed % 3 ? 1 : 0, 1, 1, 1], .2, { amp: .14, step: .07, uo: [R(), R()] }), TR(x, y, z, P2 + rx, ry, rz), k); for (let i = 0; i < 4; i++) B.add('bar', rebar(seed * 9 + i, [x + (R() - .5) * w * .8, y + .1, z + (R() - .5) * h * .8], [R() - .5, .25, R() - .5], .5 + R() * .4, .012, .5)); };
    slab(3, 3.0, 2.3, -5.6, -1.5, .30, .12, .10, .22); slab(4, 2.7, 2.0, 5.5, 1.75, .28, -.10, -.12, -.35); slab(5, 2.2, 1.7, -4.3, 3.1, .22, .16, .1, 1.0, 'concDark'); slab(6, 2.4, 1.9, 6.6, -2.5, .30, .1, .15, .55, 'concDark'); slab(7, 2.0, 1.6, 3.6, -3.3, .24, -.14, .1, -.2); slab(8, 2.6, 2.0, -7.7, 1.7, .25, .05, -.1, .1, 'concDark'); slab(9, 1.7, 1.3, .8, 3.7, .2, .1, .05, .4);
    const rib = (L, x, y, z, ry, rz) => { const m = TR(x, y, z, .1, ry, rz); B.add('steel', box(L, .2, .2, { tile: 1, bevel: .014, uo: [R(), R()] }), m); B.add('steelLit', box(L * .96, .012, .05, { tile: 1 }), m.clone().multiply(TR(0, .104, 0))); }; rib(4.4, -5.9, .55, .75, .42, .06); rib(3.8, 5.0, .5, -.9, -1.05, -.05); rib(3.6, -3.9, .42, -2.9, -.35, .03); rib(4.2, 7.2, .5, .6, .9, .04);
    for (const [x, z, ry] of [[-6.6, -.25, 1.15], [4.35, 3.0, .28], [-2.9, 3.15, -.5]]) { const m = TR(x, .32, z, 0, ry, .04); B.add('steel', box(1.84, .05, .17, { tile: 1, bevel: .01 }), m); B.add('steelLit', new THREE.CylinderGeometry(.02, .02, 1.6, 10).rotateZ(PI / 2), m.clone().multiply(TR(0, .05, 0))); }
    for (const [x, z, ry, k] of [[-3.75, -1.55, .4, 0], [5.9, .1, -.5, 0], [4.0, 1.3, 1.2, 1]]) B.add('paint', box(1.42, .07, 1.22, { tile: TILE.paint, bevel: .014, uo: [R(), R()] }), TR(x, .2 + .1 * k, z, .1, ry, .08));
    for (let i = 0; i < 120; i++) { const a = R() * TAU, q = 3.12 + Math.pow(R(), 1.5) * 4.6, x = Math.cos(a) * q * 1.12, z = Math.sin(a) * q * .8; if (Math.hypot(x, z) < 3.08) continue; const s = .10 + .50 * Math.pow(R(), 3); B.slab(rubble(900 + i, s, { sub: s > .3 ? 5 : 3 }), TR(x, s * .16, z, P2 + (R() - .5), R() * TAU, (R() - .5)), i % 3 ? 'conc' : 'concDark'); }
    B.mesh(M, S); const L = this.key = new THREE.SpotLight(0xffffff, 0, 0, Math.atan(PIT.r / 60), .012, 0); L.color = lin(.86, .96, 1); L.position.set(0, 60, 0); L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.camera.near = 50; L.shadow.camera.far = 62; L.shadow.bias = -.0005; S.add(L, L.target); this.b = new THREE.PointLight(0xffffff, 0, 9, 1.5); this.b.color = lin(.74, .90, 1); this.b.position.set(0, 1.5, 0); S.add(this.b); this.hemi = new THREE.HemisphereLight(0x9fb4bf, 0x040506, .1); S.add(this.hemi); this.castG = new THREE.Group(); S.add(this.castG);
    // 卡片落在地上的软影
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), q = x.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(0,0,0,.95)'); q.addColorStop(.45, 'rgba(0,0,0,.72)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128); const bt = new THREE.CanvasTexture(c); this.blobs = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(P2), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthTest: false, depthWrite: false })); m.renderOrder = 4; m.visible = false; S.add(m); return m; });
  }
  /** casts 里的 gs:[宽,深,浓度,dx,dz] = 贴地软影 */
  render(g, cam, { k = 1, bounce = 1, amb = 1, casts = [] } = {}, o = {}) { let nb = 0; for (const m of this.blobs) m.visible = false; for (const a of casts) if (a?.gs) { const m = this.blobs[nb++], [w, d, al, dx = .12, dz = .16] = a.gs; m.visible = true; m.position.set(a.p[0] + dx, .3, a.p[2] + dz); m.rotation.y = a.roll || 0; m.scale.set(w, 1, d); m.material.opacity = al; } this.key.intensity = 5 * k; this.b.intensity = 5 * bounce; this.hemi.intensity = .10 * amb; this.scene.environmentIntensity = .10 * amb; this.castG.children.length = 0; for (const a of casts) if (a) this.castG.add(a.c.set(cam, a)); g.scene3d(this.scene, cam, { bg: [.001, .0014, .0018], ao: { r: .5, k: 1.5 }, bloom: { k: .22, thr: 1 }, exp: 1.2, con: 1.08, ...o }); }
}
export const pit = g => g._pit ||= new Pit(g);

// ---------- 悬停的长廊残段（J11，放进 ruin 的 extra） ----------
/** 每件：[种类, x,y,z, rx,ry,rz, 缩放, 下沉速度, 自转]。种类 0 模板缝墙板+护板 1 肋柱 2 熄灯管 3 顶板 4 大碎块 5 细长断板 */
const HUNG = [
  [0, -4.75, 3.25, -1.7, -.30, .42, .30, 1.1, .13, .05], [3, -2.75, 4.15, -3.2, .55, -.3, -.42, 1.1, .10, -.04], [1, -.55, 3.95, -3.0, .12, .5, .42, 1.0, .11, .05], [2, -1.45, 1.12, 1.7, .3, -.5, -.30, 1.0, .16, -.08],
  [5, 1.25, 3.95, 3.2, .8, .5, -.35, 1.0, .12, .06], [0, -3.05, 4.25, 6.1, -.75, -.5, -.35, 1.0, .10, -.05], [1, 1.95, 3.7, 5.2, .55, .7, -.55, .95, .12, .06], [4, -1.30, 3.35, 3.4, .5, .9, .2, .62, .15, .11], [4, 1.35, 1.10, 3.2, .2, .4, .9, .36, .17, -.14],
  [3, 2.35, 2.25, 4.6, -.6, .35, .5, .78, .12, .05], [2, .15, 3.75, .4, -.2, .7, .5, 1.0, .11, .07], [4, -2.05, 1.05, 3.9, .7, .2, .4, .44, .16, .12], [5, -4.6, 2.35, -.6, .3, .9, .55, 1.0, .11, -.05], [4, -4.1, 1.45, 1.9, .3, 1.3, .1, .72, .12, .08], [4, -.75, 3.1, 5.4, .3, 1.3, .1, .34, .14, .10], [1, -5.4, 3.3, -4.6, .3, .2, -.5, 1.1, .09, .03],
];
class Hang {
  constructor(g) {
    const G = this.group = new THREE.Group(), M = ruinMats(g), R = rng(717), it = this.items = [];
    HUNG.forEach(([k, x, y, z, rx, ry, rz, s, v, w], i) => {
      const o = new THREE.Group(), B = new Bag(), uo = [R(), R()], bars = (n, a, b, L = .4) => { for (let j = 0; j < n; j++) { const q = R() * TAU, c = Math.cos(q), e = Math.sin(q); B.add('bar', rebar(3000 + i * 17 + j, [c * a, e * b, (R() - .5) * .1], [c, e, (R() - .5) * .6], L * (.7 + R() * .8), .011, .55)); } };
      if (k === 0) { B.slab(fractured(800 + i, [[-.95, -.72], [.35, -.9], [.98, -.4], [.90, .55], [.2, .92], [-.98, .70]], [1, 1, 1, 1, 1, 0], .2, { amp: .12, step: .06, uo })); B.add('paint', box(1.18, 1.05, .07, { tile: TILE.paint, bevel: .014, uo }), TR(-.12, -.05, .155, .05, 0, .05)); B.add('steel', box(.05, 1.5, .05, { tile: 1, swap: true }), TR(.56, .05, .13)); bars(8, .82, .70); }
      if (k === 1) { B.add('steel', box(2.9, .2, .2, { tile: 1, bevel: .015, uo })); B.add('steelLit', box(2.7, .05, .012, { tile: 1 }), TR(0, 0, .105)); B.add('steelLit', box(2.7, .012, .05, { tile: 1 }), TR(0, .105, 0)); B.slab(rubble(840 + i, .55, { sub: 5 }), TR(1.42, .02, 0, 0, .4, 0)); B.slab(rubble(860 + i, .40, { sub: 5 }), TR(-1.46, 0, .02, .3, 0, 0)); bars(3, 1.6, .05, .35); }
      if (k === 2) { B.add('steel', box(1.84, .05, .17, { tile: 1, bevel: .01, uo })); B.add('steelLit', new THREE.CylinderGeometry(.021, .021, 1.62, 10).rotateZ(PI / 2), TR(0, .055, 0)); for (const q of [-1, 1]) B.add('black', box(.06, .07, .07, { tile: 1 }), TR(q * .84, .055, 0)); B.add('bar', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V3(.9, 0, 0), new V3(1.35, .25, .1), new V3(1.25, .75, -.05)), 16, .009, 6)); B.add('bar', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V3(.9, .02, .04), new V3(1.2, .45, .0), new V3(1.5, .55, .12)), 16, .007, 6)); }
      if (k === 3) { B.slab(fractured(820 + i, [[-1.15, -.62], [.2, -.82], [1.12, -.62], [1.22, .22], [.55, .78], [-.6, .66], [-1.2, .28]], true, .2, { amp: .14, step: .06, uo }), null, 'concDark'); bars(11, 1.0, .62, .5); }
      if (k === 4) { B.slab(rubble(880 + i, 1.05, { sub: 9 })); bars(3, .32, .32, .22); }
      if (k === 5) { B.slab(fractured(900 + i, [[-1.0, -.30], [.1, -.42], [.95, -.22], [1.06, .16], [.25, .34], [-.9, .26]], [1, 1, 1, 1, 1, 0], .18, { amp: .09, step: .05, uo })); bars(6, .9, .28, .42); }
      B.mesh(M, o); G.add(o); it.push({ o, x, y, z, rx, ry, rz, s, v, w, d: R() * .035 });
    });
    // 悬着不落的小碎块
    this.sm = [0, 1, 2].map(k => { const f = rubble(960 + k * 5, 1, { sub: 4 }), n = 70, m = new THREE.InstancedMesh(mergeGeometries([f.face, f.frac]), M.frac, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.q = Array.from({ length: n }, () => { const a = R() * TAU, r = 1.0 + 4.6 * Math.sqrt(R()); return { x: Math.cos(a) * r * 1.05 - .5, z: 2.2 + Math.sin(a) * r, y: .35 + 4.4 * Math.pow(R(), .9), s: .035 + .24 * Math.pow(R(), 3.6), a: [R() * 6.28, R() * 6.28, R() * 6.28], w: [(R() - .5) * .5, (R() - .5) * .5], v: .07 + .10 * R() }; }); G.add(m); return m; }); this.castG = new THREE.Group(); G.add(this.castG);
  }
  /** u 自失去动能起的秒数：先急刹（τ≈.05 s），随后极缓沉降。返回统一位移函数，给卡片用 */
  static drop(u, v = .12, d = 0) { const q = Math.max(0, u - d); return .30 * Math.exp(-q / .055) - v * q; }
  set(cam, u, casts = []) {
    const e = new EU(), q = new Q4(), m = new M4(), p = new V3(), s = new V3(), br = Math.exp(-Math.max(0, u) / .06);
    for (const i of this.items) { i.o.position.set(i.x, i.y + Hang.drop(u, i.v, i.d), i.z); i.o.rotation.set(i.rx + i.w * u - .10 * br, i.ry + i.w * .7 * u, i.rz - i.w * .8 * u + .07 * br); i.o.scale.setScalar(i.s); }
    for (const k of this.sm) { k.userData.q.forEach((a, i) => { e.set(a.a[0] + a.w[0] * u, a.a[1] + a.w[1] * u, a.a[2]); m.compose(p.set(a.x, a.y + Hang.drop(u, a.v), a.z), q.setFromEuler(e), s.setScalar(a.s)); k.setMatrixAt(i, m); }); k.instanceMatrix.needsUpdate = true; }
    this.castG.children.length = 0; for (const a of casts) if (a) this.castG.add(a.c.set(cam, a)); return this.group;
  }
}
export const hang = g => g._hang ||= new Hang(g); export const hangDrop = Hang.drop;

/** 井中浮尘 / 光丝。vel 相对镜头的世界速度 m/s，len 拖尾秒数，rb 只在此半径的光柱里亮（0=处处亮） */
export function motes(g, cam, t, { n = 900, k = 1, vel = [0, 0, 0], len = 0, box: b = [7, 7, 7], rb = SH.rb, size = 1, fall = .12, near = .5, c = [.70, .86, .94], f = 5, blur = 1 } = {}) {
  let M = g._motes; if (!M) { const N = 2400, R = rng(909), p = new Float32Array(N * 12), a = new Float32Array(N * 16), q = new Float32Array(N * 8), id = []; for (let i = 0; i < N; i++) { const x = [R(), R(), R()], y = [R(), R(), R(), R()]; for (let j = 0; j < 4; j++) { p.set(x, (i * 4 + j) * 3); a.set(y, (i * 4 + j) * 4); q.set([j & 1 ? 1 : -1, j & 2 ? 1 : 0], (i * 4 + j) * 2); } id.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(p, 3)); G.setAttribute('ra', new THREE.BufferAttribute(a, 4)); G.setAttribute('co', new THREE.BufferAttribute(q, 2)); G.setIndex(id);
    const mt = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { tD: { value: null }, uB: { value: new V3() }, uC: { value: new V3() }, uV: { value: new V3() }, uD: { value: new V3() }, uK: { value: new THREE.Vector4() }, uF: { value: new THREE.Vector4() }, uCol: { value: new V3() }, uT: { value: 0 } },
      vertexShader: `attribute vec4 ra; attribute vec2 co; uniform vec3 uB,uC,uV,uD; uniform vec4 uK,uF; uniform float uT; varying vec2 vQ; varying float vA,vZ,vR; void main(){ vec3 q=fract(position+uD*(.5+ra.x)/uB-uC/uB)-.5; vec3 w=uC+q*uB; w.xz+=vec2(sin(uT*(.2+.3*ra.y)+ra.z*6.28),cos(uT*(.17+.3*ra.w)+ra.x*6.28))*.12; vec4 m0=viewMatrix*vec4(w,1.),m1=viewMatrix*vec4(w+uV*uK.w,1.); vZ=-m0.z; vec4 a=projectionMatrix*m0,b=projectionMatrix*m1; vec2 pa=a.xy/a.w*vec2(960.,540.),pb=b.xy/b.w*vec2(960.,540.); vec2 dr=pb-pa; float L=length(dr); dr=L>.01?dr/L:vec2(0.,1.); vec2 nr=vec2(-dr.y,dr.x);
       float px=(.0024+.0052*ra.x*ra.x)*uK.z*projectionMatrix[1][1]*540./max(vZ,.05); float bl=abs(vZ-uF.x)/max(vZ,.2)*uF.y*2.6; float r=max(px+bl,1.); r=min(r,42.); vec2 pp=(co.y<.5?pa-dr*r:pb+dr*r)+nr*co.x*r; vQ=vec2(co.x,co.y<.5?-1.:1.+L/r); vR=L/r; vec4 cl=co.y<.5?a:b; gl_Position=vec4(pp/vec2(960.,540.)*cl.w,cl.z,cl.w); if(vZ<.06||-m1.z<.06)gl_Position=vec4(2.,2.,2.,1.);
       float ed=smoothstep(.5,.36,max(abs(q.x),max(abs(q.y),abs(q.z)))); float lr=length(w.xz); float bm=uF.w>0.?.06+.94*smoothstep(uF.w,uF.w*.8,lr):1.; vA=ed*bm*(.3+.7*ra.y)*min(1.,(px*px+.3)/(r*r))/(1.+vR*.22)*smoothstep(uF.z,uF.z+.6,vZ)*uK.x; }`,
      fragmentShader: `varying vec2 vQ; varying float vA,vZ,vR; uniform sampler2D tD; uniform mat4 projectionMatrix; uniform vec3 uCol; void main(){ float y=vQ.y<0.?vQ.y:max(vQ.y-vR,0.); float d=length(vec2(vQ.x,y)); if(d>1.)discard; float z=texture2D(tD,gl_FragCoord.xy/vec2(1920.,1080.)).r*2.-1.; if(projectionMatrix[3][2]/(z+projectionMatrix[2][2])<vZ)discard; gl_FragColor=vec4(uCol*vA*smoothstep(1.,.35,d),0.); }` });
    const S = new THREE.Scene(), m = new THREE.Mesh(G, mt); m.frustumCulled = false; S.add(m); M = g._motes = { S, m, mt }; }
  const U = M.mt.uniforms, cp = new V3().setFromMatrixPosition(cam.matrixWorld), fw = new V3(0, 0, -1).transformDirection(cam.matrixWorld); U.tD.value = g.s3.main.depthTexture; U.uB.value.set(...b); U.uC.value.copy(cp).addScaledVector(fw, b[2] * .42); U.uD.value.set(0, fall * t, 0); U.uV.value.set(...vel); U.uK.value.set(k, 1, size, len); U.uF.value.set(f, blur, near, rb); U.uCol.value.set(...c); U.uT.value = t; M.m.geometry.setDrawRange(0, Math.min(2400, n) * 6); g.r.setRenderTarget(g.cur); g.r.render(M.S, cam);
}
