// 场景装配：把 Worker 传回的网格变成 three.js 对象，并提供 G-buffer / 深度两套材质。
import * as THREE from 'three';
import { HEAD } from './pass.js';
import { GLOBALS } from './glsl.js';
import { SCALE } from './materials.js';
import { L } from '../geo/builder.js';

/** 顶点阶段的公共变换与风 */
const VERT = `precision highp float; precision highp int;
in vec3 position; in vec4 normal; in vec2 uv; in vec4 color; in vec4 mat;
#ifdef INST
in vec4 i0,i1,i2,i3;
#endif
uniform mat4 modelMatrix,viewMatrix,projectionMatrix; uniform float uTime; uniform vec4 uGust;
out vec3 vP; out vec3 vN; out vec2 vUV; out vec3 vC; flat out vec4 vM; out vec2 vE; out vec3 vL;
DECL
// 阵风：波前沿风向推进，返回 0..1 的强度
float gustAt(vec3 p){ if(uGust.w<=0.) return 0.; float s=(uGust.z-dot(p.xz,uGust.xy))/150.; return uGust.w*smoothstep(0.,.35,s)*smoothstep(4.2,1.4,s); }
void main(){
  vec3 p=position,n=normal.xyz,t=color.rgb*1.9921875; vM=mat; vUV=uv; vE=vec2(normal.w,0.); vL=position;
#ifdef INST
  vE.y=i3.w; t*=mix(vec3(1.),i3.rgb*2.,color.a);
#endif
  PRE
#ifdef INST
  vec3 s2=vec3(dot(vec3(i0.x,i1.x,i2.x),vec3(i0.x,i1.x,i2.x)),dot(vec3(i0.y,i1.y,i2.y),vec3(i0.y,i1.y,i2.y)),dot(vec3(i0.z,i1.z,i2.z),vec3(i0.z,i1.z,i2.z)));
  n/=max(s2,vec3(1e-8)); vec4 q=vec4(p,1.); p=vec3(dot(i0,q),dot(i1,q),dot(i2,q)); n=vec3(dot(i0.xyz,n),dot(i1.xyz,n),dot(i2.xyz,n));
#endif
  vec4 w=modelMatrix*vec4(p,1.); n=mat3(modelMatrix)*n; float sw=mat.w/255.;
  if(sw>0.){ float g=1.+3.*gustAt(w.xyz),ph=dot(w.xyz,vec3(.13,.07,.11)); vec2 d=vec2(sin(uTime*1.3+ph)+.5*sin(uTime*2.9+ph*2.3),cos(uTime*1.1+ph*1.2)*.6+.4*sin(uTime*3.7+ph*3.1)); w.xz+=(d*.055*g+vec2(.16,.05)*(g-1.)*.33)*sw*4.; w.y-=abs(d.x)*.02*sw*g; }
  POST
  vC=t; vN=n; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const FS_OUT = `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out float o3;
vec2 oct(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); vec2 e=n.y>=0.?n.xz:(1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.); return e; }
`;
const FRAG = HEAD + GLOBALS + FS_OUT + `
in vec3 vP; in vec3 vN; in vec2 vUV; in vec3 vC; flat in vec4 vM; in vec2 vE; in vec3 vL;
uniform sampler2DArray uA,uB; uniform sampler3D uN3; uniform mat4 viewMatrix; uniform float uPulse;
const float SC[${SCALE.length}]=float[${SCALE.length}](${SCALE.map(s => s.toFixed(5)).join(',')});
mat3 frame(vec3 N,vec3 p1,vec3 p2,vec2 u1,vec2 u2){ vec3 a=cross(p2,N),b=cross(N,p1); vec3 T=a*u1.x+b*u2.x,B=a*u1.y+b*u2.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20)); return mat3(T*i,B*i,N); }
void tri3(vec3 p,vec3 dx,vec3 dy,vec3 N,float l,float s,out vec4 A,out vec4 B,out vec3 nn){
  vec3 w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; vec2 a=p.zy*s,b=p.xz*s+.37,c=p.xy*s+.71;
  vec4 A1=textureGrad(uA,vec3(a,l),dx.zy*s,dy.zy*s),A2=textureGrad(uA,vec3(b,l),dx.xz*s,dy.xz*s),A3=textureGrad(uA,vec3(c,l),dx.xy*s,dy.xy*s);
  vec4 B1=textureGrad(uB,vec3(a,l),dx.zy*s,dy.zy*s),B2=textureGrad(uB,vec3(b,l),dx.xz*s,dy.xz*s),B3=textureGrad(uB,vec3(c,l),dx.xy*s,dy.xy*s);
  A1.rgb*=A1.rgb; A2.rgb*=A2.rgb; A3.rgb*=A3.rgb; A=A1*w.x+A2*w.y+A3*w.z; B=B1*w.x+B2*w.y+B3*w.z; vec2 n1=B1.xy*2.-1.,n2=B2.xy*2.-1.,n3=B3.xy*2.-1.;
  nn=normalize(N+w.x*vec3(0.,n1.y,n1.x)+w.y*vec3(n2.x,0.,n2.y)+w.z*vec3(n3.x,n3.y,0.)); }
void main(){
  int ly=int(vM.x+.5); vec3 dx=dFdx(vP),dy=dFdy(vP),V=normalize(uCam-vP),Ng=normalize(cross(dx,dy)); if(dot(Ng,V)<0.) Ng=-Ng; vec3 N=normalize(vN+1e-6); if(dot(N,Ng)<0.) N=-N;
  float wth=vM.y/255.,glow=vM.z/255.,rough,metal,cav; vec3 alb,Nm; vec4 A,B; float mac=texture(uN3,vP*.0125).g,mic=texture(uN3,vP*.061).b;
  bool rk=ly==${L.ROCK}||ly==${L.MOSS},tri=vE.x<-.5; float l=float(ly);
  if(rk){
    vec3 q=vP; tri3(q,dx,dy,N,l,SC[ly],A,B,Nm); vec4 A2,B2; vec3 n2; tri3(q,dx,dy,N,l,SC[ly]*4.3,A2,B2,n2); alb=A.rgb*(.55+A2.rgb/max(lum(A2.rgb),.05)*.10+lum(A2.rgb)*1.15); Nm=normalize(Nm+n2*.7-N*.7); rough=A.a; metal=0.; cav=B.z*(.5+.5*B2.z);
    alb*=vC*(.72+.56*mac);
    if(ly==${L.ROCK}){ float up=N.y; float m=wth*1.35+(cav-.5)*.55+(mac-.5)*1.1+(mic-.5)*.5; m=smoothstep(.40,.66,m); if(m>.002){ vec4 C,D; vec3 mn; tri3(vP,dx,dy,N,${L.MOSS}.,SC[${L.MOSS}],C,D,mn); alb=mix(alb,C.rgb*(.75+.6*mac),m); Nm=normalize(mix(Nm,mn,m)); rough=mix(rough,1.,m); } alb*=mix(1.,.86,smoothstep(-.1,-.8,up)); }
  } else {
    if(tri){ tri3(vP,dx,dy,N,l,SC[ly],A,B,Nm); alb=A.rgb*vC; }
    else { vec2 u=vUV*SC[ly],ux=dFdx(u),uy=dFdy(u); A=textureGrad(uA,vec3(u,l),ux,uy); B=textureGrad(uB,vec3(u,l),ux,uy); alb=A.rgb*A.rgb*vC; vec2 nx=B.xy*2.-1.; mat3 F=frame(N,dx,dy,dFdx(vUV),dFdy(vUV)); Nm=normalize(F*vec3(nx,sqrt(max(0.,1.-dot(nx,nx))))); }
    rough=A.a; metal=B.w; cav=B.z; alb*=.84+.32*mac;
    if(wth>0.){ // 雨痕、背光处的苔痕与低处的水渍
      float st=texture(uN3,vec3(vP.x*.21,vP.y*.018,vP.z*.21)).g,sh=smoothstep(.35,-.55,dot(N,uSun)); bool stone=ly<=3||ly==8||ly==9||ly==24||ly==12;
      alb*=1.-wth*.75*smoothstep(.46,.78,st)*(1.-abs(N.y)); if(stone){ float g=wth*(.35+.9*sh)*smoothstep(.42,.72,mac*.55+mic*.35+(1.-cav)*.25); alb=mix(alb,vec3(.155,.175,.075)*(.6+.8*mic),clamp(g*1.25,0.,.8)); } }
    if(ly==${L.GRASS}){ vec4 A2=texture(uA,vec3(vUV.yx*SC[ly]*.31+.17,l)); float big=texture(uN3,vP*.0062).a,md=texture(uN3,vec3(vP.xz*.027,.3)).g; alb=mix(alb,A2.rgb*A2.rgb*vC,.42); alb*=mix(vec3(.74,.90,.70),vec3(1.42,1.20,.98),smoothstep(.28,.72,md*.62+big*.42))*(.86+.3*mic); }
  }
  float wet=max(vE.x,0.); if(wet>0.){ alb*=mix(1.,.42,wet); rough=mix(rough,.18,wet*.9); }
  if(ly==${L.CRYSTAL}){ // 晶体：菲涅耳边缘 + 内部雾状光
    float f=pow(1.-clamp(dot(N,V),0.,1.),2.5); vec3 R=refract(-V,Nm,.72); float in1=texture(uN3,vL*.05+R*.11).g; float k=clamp(in1*in1*.75+f*.75,0.,1.); alb=mix(vec3(.060,.200,.520)*vC,mix(vec3(.55,.80,1.),vC*.66,.35),k); glow*=(.55+.7*in1*in1+.9*f)*uPulse; rough=.07; metal=0.; }
  vec3 a1=dFdx(Nm),a2=dFdy(Nm); float vr=.25*(dot(a1,a1)+dot(a2,a2)); rough=sqrt(clamp(rough*rough+min(2.*vr,.2),0.,1.));
  o0=vec4(sqrt(clamp(alb,0.,1.)),cav); o1=vec4(oct(Nm),rough,metal); o2=vec4(glow,0.,ly==${L.CRYSTAL}?.5:0.,oct(N).x*.5+.5); o3=-(viewMatrix*vec4(vP,1.)).z;
}`;
const FRAG_LEAF = HEAD + GLOBALS + FS_OUT + `
in vec3 vP; in vec3 vN; in vec2 vUV; in vec3 vC; flat in vec4 vM; in vec2 vE; in vec3 vL; uniform sampler2DArray uLeaf; uniform sampler3D uN3; uniform mat4 viewMatrix;
void main(){ vec4 t=texture(uLeaf,vec3(vUV,vM.x)); vec2 g=fwidth(vUV)*256.; float lod=max(0.,.5*log2(max(dot(g,g),1.))); if(t.a*(1.+lod*.28)<.42) discard;
  float mac=texture(uN3,vP*.02).g; vec3 a=t.rgb*t.rgb; if(vM.x>3.5&&vM.x<4.5){ float w=clamp((t.b-.19)*1.75,0.,1.); a=mix(min(a,vec3(.10,.16,.045)),vC*(.55+.45*t.b),w); } else a*=vC;
  a*=.72+.56*mac; vec3 N=normalize(vN); o0=vec4(sqrt(clamp(a,0.,1.)),1.); o1=vec4(oct(N),.78,0.); o2=vec4(0.,vM.y/255.,.25,0.); o3=-(viewMatrix*vec4(vP,1.)).z; }`;
const FRAG_D = HEAD + `in vec3 vP; in vec2 vUV; flat in vec4 vM; in vec3 vN; in vec3 vC; in vec2 vE; in vec3 vL; layout(location=0) out vec4 o;
#ifdef LEAF
uniform sampler2DArray uLeaf;
#endif
void main(){
#ifdef LEAF
 if(textureLod(uLeaf,vec3(vUV,vM.x),1.).a<.42) discard;
#endif
 o=vec4(gl_FragCoord.z,0.,0.,1.); }`;

export class SceneGPU {
  constructor(G) { this.G = G; this.scene = new THREE.Scene(); this.scene.matrixAutoUpdate = false; this.meshes = []; this.mats = {}; this.protos = {}; this.leafProtos = new Set(); }
  material(kind, inst, o = {}) { // kind: solid / leaf；o.pre、o.post 注入顶点动画
    const key = kind + (inst ? 1 : 0) + (o.key || ''); if (this.mats[key]) return this.mats[key];
    const vs = VERT.replace('PRE', o.pre || '').replace('POST', o.post || '').replace('DECL', o.decl || ''), d = inst ? { INST: 1 } : {};
    const mk = (fs, extra = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.G, ...(o.uniforms || {}) }, side: THREE.DoubleSide, defines: { ...d, ...extra }, name: key });
    const m = { g: mk(o.frag ? HEAD + GLOBALS + FS_OUT + o.frag : kind === 'leaf' ? FRAG_LEAF : FRAG), d: mk(FRAG_D, kind === 'leaf' ? { LEAF: 1 } : {}) };
    return this.mats[key] = m;
  }
  geo(b) {
    const g = new THREE.BufferGeometry(), A = (n, a, s, nm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, nm));
    A('position', b.pos, 3); A('normal', b.nrm, 4, true); A('uv', b.uv, 2); A('color', b.col, 4, true); A('mat', b.mat, 4, false); g.setIndex(new THREE.BufferAttribute(b.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(b.sphere[0], b.sphere[1], b.sphere[2]), b.sphere[3]); return g;
  }
  mesh(geo, mats, info, matrix) {
    const m = new THREE.Mesh(geo, mats.g); m.userData = { ...info, g: mats.g, d: mats.d }; m.matrixAutoUpdate = false; if (matrix) { m.matrix.copy(matrix); m.matrixWorld.copy(matrix); }
    this.scene.add(m); this.meshes.push(m); return m;
  }
  /** 注册构件原型 */
  proto(name, part, o = {}) { this.protos[name] = { geo: this.geo(part), kind: o.leaf ? 'leaf' : 'solid', far: o.far ?? 1e9, near: o.near ?? 0, o, r: part.sphere[3] + Math.hypot(part.sphere[0], part.sphere[1], part.sphere[2]), tris: part.ni / 3 }; }
  /** 加入一个静态部件；mat 为部件的世界变换 */
  addPart(part, matrix, o = {}) {
    const out = [];
    if (part.base) out.push(this.mesh(this.geo(part.base), this.material('solid', false), { region: part.name, far: 1e9, dynamic: !!o.dynamic }, matrix));
    if (part.fine) out.push(this.mesh(this.geo(part.fine), this.material('solid', false), { region: part.name, far: o.fineFar ?? 620, dynamic: !!o.dynamic, fine: true }, matrix));
    if (part.leaf) out.push(this.mesh(this.geo(part.leaf), this.material('leaf', false), { region: part.name, far: 1e9, dynamic: !!o.dynamic }, matrix));
    for (const k in part.inst) { const m = this.addInst(k, part.inst[k], matrix, part.name, o); if (m) out.push(m); }
    return out;
  }
  addInst(name, data, matrix, region, o = {}) {
    const P = this.protos[name], Q = this.protos[name + '~']; if (Q) { const m = this.addInst(name + '~', data, matrix, region, o); if (!P) return m; } if (this.protos[name + '_lo']) this.addInst(name + '_lo', data, matrix, region, o); if (!P) { console.warn('缺少原型', name); return null; }
    const g = new THREE.InstancedBufferGeometry(); for (const k in P.geo.attributes) g.setAttribute(k, P.geo.attributes[k]); g.setIndex(P.geo.index);
    const ib = new THREE.InstancedInterleavedBuffer(data, 16, 1); for (let i = 0; i < 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)); g.instanceCount = data.length / 16;
    const c = new THREE.Vector3(), n = data.length / 16; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, sm = 0;
    for (let i = 0; i < n; i++) { const k = i * 16, x = data[k + 3], y = data[k + 7], z = data[k + 11]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); sm = Math.max(sm, Math.hypot(data[k], data[k + 4], data[k + 8]), Math.hypot(data[k + 1], data[k + 5], data[k + 9]), Math.hypot(data[k + 2], data[k + 6], data[k + 10])); }
    c.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.boundingSphere = new THREE.Sphere(c, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + P.r * sm + 1);
    if (P.o.fwd) { const m = new THREE.Mesh(g, P.o.fwd.mat); m.matrixAutoUpdate = false; m.matrix.copy(matrix); m.matrixWorld.copy(matrix); m.renderOrder = 1; P.o.fwd.scene.add(m); return null; } // 前向透明物
    return this.mesh(g, this.material(P.kind, true, P.o), { region, far: P.far, near: P.near, dynamic: !!(o.dynamic || P.o.dynamic), noShadow: P.o.noShadow, inst: true }, matrix);
  }
  setMode(depth) { for (const m of this.meshes) m.material = depth ? m.userData.d : m.userData.g; }
}
