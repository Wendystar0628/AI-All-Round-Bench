// 三维共用材质：GPU 烘焙的混凝土 / 拉丝钢 / 涂装护板 / 湿地纹理、摄影棚环境反射、湿地面平面倒影、带倒角的盒体。
import { THREE } from '../core/gfx.js';
import { RoundedBoxGeometry } from '../../lib/three/addons/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from '../../lib/three/addons/RectAreaLightUniformsLib.js';
const PN = `uniform float uSeed; float ph(vec2 i,vec2 q){return h21(mod(i,q)+uSeed*17.);} float pv(vec2 p,vec2 q){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ph(i,q),ph(i+vec2(1,0),q),f.x),mix(ph(i+vec2(0,1),q),ph(i+vec2(1,1),q),f.x),f.y);}
float pf(vec2 u,vec2 q){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*pv(u*q,q);q*=2.;a*=.5;}return s;} float ln(vec2 u,float a,float c,float w){float d=abs(dot(u,vec2(cos(a),sin(a)))-c);return S(w,0.,d);}\n`;
/** 烘焙一张可平铺纹理（含 mip）。frag 输出 o（线性值） */
export function bake(g, key, w, h, frag, { seed = 1, half = true } = {}) {
  const c = g.cached.get('bake:' + key); if (c) return c;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 12 });
  rt.texture.colorSpace = THREE.NoColorSpace; const save = g.cur; g.cur = rt; g._draw('bake:' + key, PN + frag, 'none', { uM: [1, 0, 0, 0, 1, 0, 0, 0, 1], uQ: [1920, 1080], uSeed: seed }); g.cur = save; g.cached.set('bake:' + key, rt.texture); return rt.texture;
}
// ---- 纹理（均以“一张 = 几米见方”记，见 TILE） ----
export const TILE = { concrete: 3, steel: 1, paint: 1.5, floor: 3.6 };
const CONC = `vec4 conc(vec2 u,out vec3 al){float big=pf(u,vec2(3.)),md=pf(u+.31,vec2(11.)),fi=pf(u+.7,vec2(90.)); vec2 q=abs(fract(u*2.+.5)-.5)/2.*3.;float e=min(q.x,q.y);float seam=S(.0055,.002,e);float lip=S(.02,.006,e)*(1.-seam);
 vec2 pid=floor(u*2.);float pt=h21(pid+3.)-.5;vec2 b=(abs(fract(u*2.)-.5))/2.*3.-vec2(.47,.47);float bl=length(b);float hole=S(.021,.018,bl);float cup=S(.03,.021,bl);
 vec2 c=floor(u*230.),f=fract(u*230.)-.5;float r=h21(mod(c,230.)+5.);float pin=r>.983?S(.46,.2,length(f+(h22(c)-.5)*.4)):0.;vec2 c2=floor(u*70.),f2=fract(u*70.)-.5;float r2=h21(mod(c2,70.)+15.);pin=max(pin,r2>.988?S(.34,.2,length(f2+(h22(c2)-.5)*.5)):0.);
 float st=pf(u*vec2(1.,1.)+vec2(0.,.2),vec2(38.,2.));float streak=S(.52,.78,st)*S(.35,.7,pf(u,vec2(4.,2.)));float lime=S(.60,.80,pf(u+.13,vec2(6.)));
 float ht=big*.35+md*.22+fi*.10-seam*.9-hole*1.6-cup*.25-pin*.55+lip*.10; float a=.30*(.72+.34*big+.30*md+.16*(fi-.5)+pt*.10);a*=1.-streak*.26;a+=lime*.035;a*=1.-seam*.62;a*=1.-hole*.8;a*=1.-pin*.45;
 al=a*mix(vec3(.94,.985,1.),vec3(1.,.985,.96),lime*.4+streak*.3);float ro=.74+.18*(md-.5)+.12*(fi-.5)-streak*.10;return vec4(ht,sat(ro),0.,1.);}`;
const STEEL = `vec4 steel(vec2 u,out vec3 al){float a=pv(u*vec2(6.,1400.),vec2(6.,1400.)),b=pv(u*vec2(18.,620.)+.3,vec2(18.,620.)),c=pv(u*vec2(3.,240.),vec2(3.,240.));float br=a*.5+b*.32+c*.18;float sm=pf(u,vec2(3.)),sm2=pf(u+.4,vec2(12.));
 float sc=0.;for(int i=0;i<14;i++){float fi=float(i);vec2 o1=vec2(h11(fi*1.7+2.),h11(fi*2.9+7.));vec2 d=fract(u-o1+.5)-.5;float an=(h11(fi*5.1)-.5)*1.1;d=rot(an)*d;d.y+=d.x*d.x*(h11(fi*8.3)-.5)*1.2;float len=.05+.22*h11(fi*3.3);sc=max(sc,S(.00075,.0002,abs(d.y))*S(len,len*.6,abs(d.x))*(.4+.6*h11(fi*9.7)));}
 float ht=br*.10+sm*.05-sc*.35;al=vec3(.44,.468,.49)*(.86+.20*br+.10*(sm-.5));al*=1.+sc*.35;float ro=.31+.20*(br-.5)+.13*(sm-.45)+.07*(sm2-.5)+sc*.12;return vec4(ht,clamp(ro,.14,.7),1.,1.);}`;
const PAINT = `vec4 paint(vec2 u,out vec3 al){float big=pf(u,vec2(4.)),fi=pf(u+.2,vec2(120.)),op=pf(u+.6,vec2(300.));float dr=pf(u,vec2(30.,2.));float sc=0.;for(int i=0;i<18;i++){float k=float(i);vec2 d=fract(u-vec2(h11(k*1.3),h11(k*4.1+3.))+.5)-.5;d=rot((h11(k*7.7)-.5)*2.4)*d;float len=.02+.12*h11(k*2.2);sc=max(sc,S(.0011,.0003,abs(d.y+d.x*d.x*.6))*S(len,len*.5,abs(d.x))*h11(k*6.1));}
 float chip=S(.735,.75,pf(u+.9,vec2(26.)));al=vec3(.112,.126,.138)*(.80+.34*big+.14*(fi-.5));al*=1.-S(.5,.8,dr)*.22;al=mix(al,vec3(.30,.32,.33),max(sc*.6,chip*.5));float ht=op*.16+big*.06-sc*.3-chip*.35;float ro=.46+.16*(big-.5)+.10*(fi-.5)-S(.5,.8,dr)*.08;return vec4(ht,sat(ro),max(sc,chip)*.8,1.);}`;
const FLOOR = `vec4 flr(vec2 u,out vec3 al){float big=pf(u,vec2(3.)),md=pf(u+.3,vec2(9.)),fi=pf(u+.7,vec2(110.));float wet=S(.26,.62,big*.62+md*.36+fi*.06);vec2 c=floor(u*190.),f=fract(u*190.)-.5;float r=h21(mod(c,190.)+5.);float pin=r>.975?S(.45,.2,length(f)):0.;float drag=S(.6,.85,pf(u,vec2(60.,3.)))*S(.4,.7,pf(u+.5,vec2(3.)));
 al=vec3(.088,.096,.103)*(.70+.40*md+.22*(fi-.5));al*=1.-wet*.24;al*=1.-pin*.4*(1.-wet);al+=drag*.012;float ht=(md*.25+fi*.16-pin*.4)*(1.-wet*.93);float ro=mix(.44+.14*(fi-.5),.045+.07*md,pow(wet,1.3));return vec4(ht,sat(ro),wet,1.);}`;
const mk = (g, k, src, fn, n, seed) => ({ al: bake(g, k + 'A', n, n, src + `void main(){vec3 a;vec4 q=${fn}(vUv,a);o=vec4(a,1.);}`, { seed }), pk: bake(g, k + 'P', n, n, src + `void main(){vec3 a;vec4 q=${fn}(vUv,a);o=q;}`, { seed }) });
export const texs = g => g._texs ||= { concrete: mk(g, 'conc', CONC, 'conc', 2048, 1), steel: mk(g, 'steel', STEEL, 'steel', 2048, 2), paint: mk(g, 'paint', PAINT, 'paint', 1024, 3), floor: mk(g, 'floor', FLOOR, 'flr', 2048, 4) };

/** 标准材质。kind: concrete|steel|paint；o 覆盖 color/rough/metal/bump/env */
export function std(g, kind, o = {}) {
  const T = texs(g)[kind], m = new THREE.MeshStandardMaterial({ map: T.al, roughnessMap: T.pk, bumpMap: T.pk, color: new THREE.Color(o.color ?? 0xffffff), roughness: o.rough ?? 1, metalness: o.metal ?? (kind === 'steel' ? 1 : kind === 'paint' ? .35 : 0), bumpScale: (o.bump ?? 1) * (kind === 'concrete' ? 2.6 : kind === 'steel' ? .7 : 1.1), envMapIntensity: o.env ?? 1 });
  return m;
}
/** 摄影棚/走廊环境反射（PMREM）。kind 'hall' 顶部长条灯 + 暗地；'studio' 两侧大柔光；'dark' 只有一条冷光边 */
export function env(g, kind = 'hall') {
  const k = 'env:' + kind; if (g.cached.get(k)) return g.cached.get(k);
  const s = new THREE.Scene(), add = (w, h, x, y, z, v, c = [1, 1, 1]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0] * v, c[1] * v, c[2] * v, THREE.LinearSRGBColorSpace), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  const room = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 v; void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 v; void main(){float u=v.y*.5+.5; vec3 c=mix(vec3(.010,.012,.014),vec3(.055,.066,.074),u); gl_FragColor=vec4(c${kind === 'dark' ? '*.4' : ''},1.);}` })); s.add(room);
  if (kind === 'hall') { for (const z of [-9, -4, 1, 6]) add(9, .5, 0, 7, z, 9, [.86, .97, 1]); add(.5, 9, -9, 0, 2, .7, [.6, .85, .9]); add(.5, 9, 9, 0, -3, .7, [.6, .85, .9]); }
  if (kind === 'studio') { add(6, 9, -10, 3, 5, 5, [.9, .97, 1]); add(2, 10, 10, 1, 2, 7, [.75, .93, 1]); add(12, 3, 0, 11, 0, 4); }
  if (kind === 'dark') { add(.6, 12, -9, 2, 3, 6, [.7, .92, 1]); add(10, .5, 0, 9, -4, 3); }
  const pm = new THREE.PMREMGenerator(g.r), rt = g.r.getRenderTarget(), t = pm.fromScene(s, .02, .1, 100).texture; g.r.setRenderTarget(rt); g.cached.set(k, t); return t;
}
export const rectLights = () => RectAreaLightUniformsLib.init();
/** 盒体：米制 UV（tile=纹理边长米），bevel>0 用圆角盒。uo 纹理偏移 */
export function box(w, h, d, { tile = 1, bevel = 0, uo = [0, 0], swap = false } = {}) {
  const geo = bevel > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(bevel, w * .49, h * .49, d * .49)) : new THREE.BoxGeometry(w, h, d), p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v; if (az >= ax && az >= ay) { u = p.getX(i); v = p.getY(i); } else if (ax >= ay) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getZ(i); } if (swap) [u, v] = [v, u]; uv.setXY(i, u / tile + uo[0], v / tile + uo[1]); }
  return geo;
}
/**
 * 湿地面平面倒影。const mir=new Mirror(g,y); mat=mir.material(); 渲染前 mir.capture(scene,cam,[要隐藏的网格])。
 * wet 0..1 整体湿度，puddle 纹理本身带水洼；tint 倒影染色
 */
export class Mirror {
  constructor(g, { y = 0, w = 1152, h = 648 } = {}) { this.g = g; this.y = y; this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 }); this.rt.texture.colorSpace = THREE.NoColorSpace; this.cam = new THREE.PerspectiveCamera(); this.U = { uRt: { value: this.rt.texture }, uRm: { value: new THREE.Matrix4() }, uRk: { value: 1 }, uWet: { value: 0 }, uRb: { value: 1 } }; }
  material(o = {}) {
    const T = texs(this.g).floor, m = new THREE.MeshStandardMaterial({ map: o.map ?? T.al, roughnessMap: o.pack ?? T.pk, bumpMap: o.pack ?? T.pk, color: new THREE.Color(o.color ?? 0xffffff), roughness: 1, metalness: 0, bumpScale: o.bump ?? 1.5, envMapIntensity: o.env ?? .25 }), U = this.U;
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRm; varying vec4 vRf;').replace('#include <project_vertex>', '#include <project_vertex>\n vec4 rw=modelMatrix*vec4(transformed,1.);vRf=uRm*rw;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRt; uniform float uRk,uWet,uRb; varying vec4 vRf;').replace('#include <opaque_fragment>', `{ float rr=clamp(roughnessFactor-uWet*.5,.02,1.); vec2 ru=vRf.xy/vRf.w; vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); ru+=nv.xz*vec2(.05,.10); float cs=clamp(dot(normalize(vViewPosition),normal),0.,1.); float fr=.035+.965*pow(1.-cs,5.); fr=mix(fr,fr*.55+.10,.45); float lod=rr*7.5*uRb; vec3 rc=vec3(0.); float ws=0.; for(int i=0;i<5;i++){ float k=float(i)-2.; vec2 q=ru+vec2(0.,k*.010*rr*uRb*3.); float w=exp(-k*k*.4); rc+=min(textureLod(uRt,q,lod).rgb,vec3(12.))*w; ws+=w; } rc/=ws; outgoingLight+=rc*fr*uRk*mix(1.,.30,smoothstep(.12,.65,rr)); }\n#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'mirror'; return m;
  }
  capture(scene, cam, hide = []) {
    const v = this.cam, y = this.y, r = this.g.r; cam.updateMatrixWorld(true); const cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    v.position.set(cp.x, 2 * y - cp.y, cp.z); v.up.set(up.x, -up.y, up.z); v.lookAt(cp.x + d.x, 2 * y - cp.y - d.y, cp.z + d.z); v.near = cam.near; v.far = cam.far; v.projectionMatrix.copy(cam.projectionMatrix); v.updateMatrixWorld(true);
    // 镜像相机的左右与原相机相反，贴图矩阵把 x 翻回来
    this.U.uRm.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + .004), old = r.clippingPlanes, vis = hide.map(m => m.visible); hide.forEach(m => m.visible = false); r.clippingPlanes = [pl]; const rt = r.getRenderTarget(); r.setRenderTarget(this.rt); r.setClearColor(0x000000, 1); r.clear(true, true, true); r.render(scene, v); r.setRenderTarget(rt); r.clippingPlanes = old; hide.forEach((m, i) => m.visible = vis[i]);
  }
}
/**
 * 把插画立成场景里的一块平面（写深度、可进倒影/景深/雾）。单位米。
 * new Figure(id,{h:画布高米, pin:[px,py] 落在 position 的插画像素点}); set({exp,mul,rim:{c,w,k,dir},grad:{y0,y1,a,b},a}) 每帧调光
 */
export class Figure {
  constructor(id, { h = 1.84, pin, self = 0 } = {}) { this.id = id; this.hm = h; this.pin = pin; this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide, uniforms: { tMap: { value: null }, uSz: { value: new THREE.Vector2(1, 1) }, uE: { value: 1 }, uMul: { value: new THREE.Vector3(1, 1, 1) }, uR: { value: new THREE.Vector4() }, uRc: { value: new THREE.Vector3() }, uR2: { value: new THREE.Vector4() }, uR2c: { value: new THREE.Vector3() }, uG: { value: new THREE.Vector2(0, 1) }, uGa: { value: new THREE.Vector3(1, 1, 1) }, uGb: { value: new THREE.Vector3(1, 1, 1) }, uA: { value: 1 }, uSat: { value: 1 }, uFill: { value: new THREE.Vector4() }, uCut: { value: .35 } },
    vertexShader: 'varying vec2 vU; void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vU; uniform sampler2D tMap; uniform vec2 uSz,uG; uniform float uE,uA,uSat,uCut; uniform vec3 uMul,uRc,uR2c,uGa,uGb; uniform vec4 uR,uR2,uFill; float al(vec2 u,float l){return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:textureLod(tMap,u,l).a;} float rim(vec4 r){vec2 d=r.zw*r.x/uSz;float s=0.;for(int i=1;i<=5;i++)s+=1.-al(vU+d*float(i)*.2,float(i)*.4);s*=.2;return s*s*r.y;}
     void main(){vec4 t=texture2D(tMap,vU,-.5);if(t.a<uCut*.12)discard;vec3 c=t.rgb/max(t.a,.01);float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,uSat);c=pow(max(c,0.),vec3(2.2));float k=clamp((vU.y-uG.x)/(uG.y-uG.x),0.,1.);c*=uE*uMul*mix(uGa,uGb,k);c=mix(c,uFill.rgb,uFill.a);if(uR.y>0.)c+=uRc*rim(uR);if(uR2.y>0.)c+=uR2c*rim(uR2);gl_FragColor=vec4(c,t.a*uA);}` }));
    this.mesh.renderOrder = 5; this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: .5, side: THREE.DoubleSide }); this.mesh.customDepthMaterial = this.depth; this.mesh.castShadow = true; }
  /** 每帧调用；A=getArt(id)。未就绪则隐藏 */
  set(A, q = {}) {
    const m = this.mesh, U = m.material.uniforms; m.visible = !!A?.ready && (q.a ?? 1) > 0; if (!m.visible) return; if (this.gid !== A.id + this.hm) { this.gid = A.id + this.hm; const s = this.hm / A.h, p = this.pin || [A.w / 2, A.h], x0 = -p[0] * s, y1 = p[1] * s, g = m.geometry; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y1, 0, x0 + A.w * s, y1, 0, x0 + A.w * s, y1 - this.hm, 0, x0, y1 - this.hm, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 2, 1, 0, 3, 2]); g.computeBoundingSphere(); }
    U.tMap.value = A.tex; if (m.material.map !== A.tex) { m.material.map = this.depth.map = A.tex; m.material.alphaTest = this.depth.alphaTest = .5; this.depth.needsUpdate = true; } U.uSz.value.set(A.w, A.h); U.uE.value = q.exp ?? 1; U.uMul.value.set(...(q.mul || [1, 1, 1])); U.uA.value = q.a ?? 1; U.uSat.value = q.sat ?? 1; U.uFill.value.set(...(q.fill || [0, 0, 0, 0]));
    const R = (r, u, c) => { if (!r) { U[u].value.set(0, 0, 0, 0); return; } const l = Math.hypot(...r.dir) || 1; U[u].value.set(r.w ?? 10, r.k ?? 1, r.dir[0] / l, r.dir[1] / l); U[c].value.set(...r.c); }; R(q.rim, 'uR', 'uRc'); R(q.rim2, 'uR2', 'uR2c');
    const G = q.grad; U.uG.value.set(G ? G.y0 : 0, G ? G.y1 : 1); U.uGa.value.set(...(G ? G.a : [1, 1, 1])); U.uGb.value.set(...(G ? G.b : [1, 1, 1]));
  }
}
