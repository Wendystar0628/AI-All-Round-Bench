// 海面：解析长涌 + 两级可平铺碎浪（每帧在 GPU 上直接求和）+ 泡沫 + 平面倒影
import * as THREE from 'three';
import { U, raw, Pass, RT } from '../render/core.js';
import { MATH, ATMO, LIGHTS, BRDF, ENV, NL } from '../render/glsl.js';
import { pick } from '../render/mech.js';
import { rng } from '../geo/math.js';
import { SWELL, STEEP, BIG, LEGS, bigWave, SHIP } from './world.js';

const NW = 56;
/** 从风浪谱里抽样可平铺的波 */
function waves(L, lmin, lmax, sigma, seed, spread) {
  const R = rng(seed), out = [], used = new Set(); let e = 0;
  for (let i = 0; i < 4000 && out.length < NW; i++) {
    const u = R(), l = lmin * Math.pow(lmax / lmin, u), a = (R() + R() + R() - 1.5) / 1.5 * spread, k = L / l, nx = Math.round(Math.sin(a) * k), nz = Math.round(-Math.cos(a) * k); const id = nx + ',' + nz; if ((!nx && !nz) || used.has(id)) continue; used.add(id);
    const q = Math.hypot(nx, nz) * 2 * Math.PI / L, ll = 2 * Math.PI / q, amp = Math.pow(ll, 1.12) * (0.55 + 0.9 * R()) * Math.pow(Math.cos(a * 0.5), 2); out.push([nx, nz, amp, R() * 6.2832]); e += amp * amp / 2; }
  const s = sigma / Math.sqrt(e); return out.map(w => new THREE.Vector4(w[0], w[1], w[2] * s, w[3]));
}
const CASC = [{ L: 71, w: waves(71, 4.2, 23, 0.30, 11, 1.25), q: 0.95 }, { L: 13.7, w: waves(13.7, 0.42, 4.2, 0.052, 23, 1.7), q: 0.8 }];

const SWELL_GLSL = `
uniform vec4 uBig; // x 振幅 y 浪峰 z
const int NS=${SWELL.length};
const vec4 SA[NS]=vec4[NS](${SWELL.map(s => `vec4(${(s.k * s.dx).toFixed(6)},${(s.k * s.dz).toFixed(6)},${s.a.toFixed(4)},${s.ph.toFixed(4)})`).join(',')});
const vec4 SB[NS]=vec4[NS](${SWELL.map(s => `vec4(${s.dx.toFixed(5)},${s.dz.toFixed(5)},${s.w.toFixed(6)},${s.k.toFixed(6)})`).join(',')});
/* 靠岸处收住振幅，不淹过码头 */
float shoal(vec2 p){ return mix(.42,1.,smoothstep(-64.,-46.,p.y)); }
void swell(vec2 p,out vec3 d,out vec2 g,out float J){ d=vec3(0.); g=vec2(0.); float jx=0.,jz=0.; for(int i=0;i<NS;i++){ float a=SA[i].z,f=dot(SA[i].xy,p)-SB[i].z*uT+SA[i].w,c=cos(f),s=sin(f); d.y+=a*c; d.xz-=SB[i].xy*(${STEEP.toFixed(2)}*a*s); g-=SA[i].xy*(a*s); jx-=${STEEP.toFixed(2)}*a*c*SA[i].x*SB[i].x; jz-=${STEEP.toFixed(2)}*a*c*SA[i].y*SB[i].y; }
  float k=shoal(p); d*=k; g*=k; J=1.+(jx+jz)*k;
  if(uBig.x>.01){ float s=(p.y-uBig.y-.00077*p.x*p.x)/${BIG.w.toFixed(1)}; float f=s<0.?1.45:.8; float q=uBig.x*exp(-s*s*f); d.y+=q; float ds=-2.*s*f*q/${BIG.w.toFixed(1)}; g.y+=ds; d.z+=ds*3.2; J-=.55*smoothstep(1.5,5.,uBig.x)*exp(-pow((s+.18)*2.2,2.)); } }
`;
const WAVE_FS = MATH + `in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform float uT,uL,uQ; uniform vec4 uW[${NW}];
void main(){ vec2 p=vUv; vec3 d=vec3(0.); vec2 g=vec2(0.); vec3 j0=vec3(0.),j1=vec3(0.),j2=vec3(0.),j3=vec3(0.); float k0=6.2831853/uL;
  for(int i=0;i<${NW};i++){ vec4 w=uW[i]; float n=length(w.xy),k=n*k0,om=sqrt(9.81*k); vec2 u=w.xy/n; float f=6.2831853*dot(w.xy,p)+w.w-om*uT; float c=cos(f),s=sin(f),a=w.z; d.z+=a*c; d.xy-=u*(uQ*a*s); g-=u*(k*a*s); vec3 m=vec3(u.x*u.x,u.y*u.y,u.x*u.y)*(uQ*a*k); j0-=m*c; j1-=m*cos(f+om*.45); j2-=m*cos(f+om*1.0); j3-=m*cos(f+om*1.8); }
  #define JJ(j) ((1.+j.x)*(1.+j.y)-j.z*j.z)
  float J=JJ(j0); float fo=max(max(sat((.62-J)*2.6),sat((.60-JJ(j1))*2.4)*.8),max(sat((.58-JJ(j2))*2.2)*.6,sat((.56-JJ(j3))*2.)*.4)); o0=vec4(d,fo); o1=vec4(g,J,1.); }`;

const VS = MATH + ATMO + SWELL_GLSL + `
in vec3 position; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D uC0a,uC1a; uniform vec2 uCen; uniform float uSc;
out vec3 vP; out vec2 vG; out float vH;
void main(){ float r=position.z; vec2 p=uCen+position.xy*r*uSc; float sp=max(r*uSc*.0095,.02); // 网格步长决定取哪级细节，避免闪动
  vec3 d; vec2 g; float J; swell(p,d,g,J); float k=shoal(p); vec4 a=textureLod(uC0a,p/${CASC[0].L.toFixed(1)},max(0.,log2(sp/.277)+1.)),b=textureLod(uC1a,p/${CASC[1].L.toFixed(1)},max(0.,log2(sp/.0535)+1.)); d+=vec3(a.x,a.z,a.y)*k+vec3(b.x,b.z,b.y)*k; vG=p; vH=d.y;
  float land=smoothstep(-60.5,-62.5,p.y); d.y=mix(d.y,min(d.y,2.2),land); d*=1.-smoothstep(500.,1400.,r*uSc);
  vP=vec3(p.x+d.x,d.y,p.y+d.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

const FS = MATH + ATMO + LIGHTS + BRDF + ENV + SWELL_GLSL + `
in vec3 vP; in vec2 vG; in float vH; out vec4 o; uniform sampler2D uC0a,uC0b,uC1a,uC1b,uRefl,uFoam; uniform vec2 uRes; uniform float uRain,uPulse; uniform vec4 uImp[4];
/* 腿边的泡沫环与尾流：x 覆盖 y 亮度 */
float legFoam(vec2 p,vec3 L,float imp,out float fresh){ vec2 v=p-L.xy; float d=length(v)-L.z; float ang=atan(v.y,v.x); vec2 fl=vec2(0.,-1.); float s=dot(v,fl),c=abs(v.x-.09*max(s,0.)*sign(L.x)*0.);
  float n=texture(uFoam,p*.043+vec2(0.,uT*.021)).b,n2=texture(uFoam,p*.11+vec2(uT*.01,uT*.05)).b; fresh=0.;
  float near=exp(-max(d,0.)*.55)*(.95+.9*imp); float ph=d*.52-uT*.62+n*3.4; float ring=pow(.5+.5*sin(ph*2.4),3.)*exp(-max(d,0.)*.13)*.62*(.4+n2);
  float w=3.0+.17*max(s,0.)+(n-.5)*3.5; float wk=smoothstep(w,w*.35,c)*smoothstep(-1.,3.,s)*exp(-max(s,0.)*.030)*(.32+.75*n); float edge=smoothstep(1.6,0.,abs(c-w*.9))*smoothstep(1.,6.,s)*exp(-max(s,0.)*.04)*.55*(.5+n2);
  fresh=near; return max(max(near,ring),max(wk*.85,edge)); }
void main(){ vec3 p=vP,V=normalize(uCam-p); float dist=length(uCam-p); vec3 dx=dFdx(p),dy=dFdy(p); float fp=max(length(dx.xz),length(dy.xz));
  vec3 d; vec2 g; float J; swell(vG,d,g,J); float k=shoal(vG); vec2 u0=vG/${CASC[0].L.toFixed(1)},u1=vG/${CASC[1].L.toFixed(1)}; vec4 a0=texture(uC0a,u0),b0=texture(uC0b,u0),a1=texture(uC1a,u1),b1=texture(uC1b,u1);
  vec2 sl=g+(b0.xy+b1.xy*1.15)*k; float fine=smoothstep(.35,.03,fp); vec2 r1=texture(uNoise,p.xz*.33+vec2(.03,-.05)*uT).rg-.5,r2=texture(uNoise,p.xz*.71-vec2(.04,.03)*uT).gr-.5; sl+=(r1+r2)*.34*fine;
  // 雨点砸出的小环与毛刺
  if(fp<.10){ for(int i=0;i<2;i++){ float c=i==0?.62:.41; vec2 q=p.xz/c+float(i)*7.3,ii=floor(q),f=fract(q)-.5; float h=hash12(ii+float(i)*31.),tt=uT*1.5+h*9.,n=floor(tt); f-=(hash22(ii+n*1.7)-.5)*.5; float s=fract(tt),l=length(f),R=s*.42; float w=(l-R)*26.; sl+=f/max(l,.02)*sin(w)*exp(-w*w*.35)*(1.-s)*(1.-s)*1.5*smoothstep(.10,.03,fp)*uRain; } }
  float sp=texture(uNoise,p.xz*.9+hash22(vec2(floor(uT*24.),5.))).g-.5; sl+=vec2(sp,-sp)*.55*smoothstep(.5,.05,fp)*uRain;
  float jj=J+(b0.z-1.)*.9; vec3 N=normalize(vec3(-sl.x/max(.35,jj),1.,-sl.y/max(.35,jj))); if(dot(N,V)<.02) N=normalize(N+V*(.02-dot(N,V)+.02));
  // —— 泡沫 ——
  float pt=texture(uFoam,p.xz*.0125+vec2(uT*.0016,uT*.003)).b,pt2=texture(uFoam,vec2(p.x*.021+p.z*.006,p.z*.052)+vec2(0.,uT*.006)).b; float cap=smoothstep(.975,.86,J)*smoothstep(-.2,1.5,vH)*smoothstep(.30,.60,pt+uGust*.12); float cov=sat(a0.w*1.05+a1.w*.32+sat((.60-J)*1.7)+(cap*.50+cap*cap*cap*.42)*(.42+1.05*texture(uFoam,vec2(p.x*.031,p.z*.066)+a0.xy*.03).b)); cov*=smoothstep(-.7,1.1,vH)*.9+.18; cov=max(cov,smoothstep(.44,.72,pt2)*(.30+.26*smoothstep(-1.2,1.2,vH))); float fr0=0.,fr1;
  for(int i=0;i<2;i++){ vec3 L=i==0?vec3(${LEGS[0].map(v => v.toFixed(2)).join(',')}):vec3(${LEGS[1].map(v => v.toFixed(2)).join(',')}); if(abs(vG.x-L.x)<30.&&vG.y<26.&&vG.y>-64.){ cov=max(cov,legFoam(p.xz,L,uImp[i].x,fr1)); fr0=max(fr0,fr1); } }
  { float dq=p.z+60.; float n=texture(uFoam,p.xz*.05).b; if(p.x<${(SHIP.x0 + 14).toFixed(1)}) cov=max(cov,exp(-max(dq,0.)*.17)*(.35+1.0*n)); vec2 h=abs(vec2(p.x-${(SHIP.x0 + SHIP.len / 2).toFixed(1)},p.z-(${SHIP.z.toFixed(1)})))-vec2(${(SHIP.len / 2 - 6).toFixed(1)},${(SHIP.beam / 2).toFixed(1)}); float ds=length(max(h,0.)); cov=max(cov,exp(-ds*.26)*(.25+.95*n)*step(0.,p.x)); }
  cov=max(cov,sat(uBig.x*.22-.25)*exp(-pow((p.z-uBig.y+1.5)*.18,2.))*(.4+.9*texture(uFoam,p.xz*.06).b));
  vec4 f0=texture(uFoam,p.xz*.071+a0.xy*.02),f1=texture(uFoam,p.xz*.23+vec2(.3,.1)); float pat=mix(f0.r*.62+f1.r*.38,f0.g*.4+f1.g*.6,smoothstep(.45,1.1,cov)); float fm=smoothstep(1.02-cov,1.42-cov*.95,pat+.36*f0.b); fm*=smoothstep(.02,.22,cov); fm=mix(fm,cov*.55,smoothstep(.25,1.6,fp));
  // —— 光照 ——
  float rough=mix(.115,.36,smoothstep(.015,.55,fp)); float a2=rough*rough; float nv=max(dot(N,V),.02); float F=.02+.98*pow(1.-nv,5.)*mix(1.,.72,rough*2.);
  vec3 R=reflect(-V,N); R.y=abs(R.y)+.015; vec3 env=envSpec(normalize(R),rough*.8+.05)*uEnvK+flashFog(R)*1.6;
  vec2 su=gl_FragCoord.xy/uRes; vec2 off=N.xz*vec2(.34,.42)*(12./(dist+14.)+.055); off.y=off.y*1.0; vec4 rf=vec4(0.); float jt=ign(gl_FragCoord.xy); for(int i=0;i<5;i++){ float q=(float(i)-2.+jt-.5)*.018*(1.+rough*4.); vec2 uvr=vec2(1.-0.,1.)*su+off+vec2(q*.12,q+abs(q)*.4); uvr=clamp(uvr,.002,.998); rf+=textureLod(uRefl,uvr,0.); } rf*=.2; env=mix(env,rf.rgb/max(rf.a,1e-3),rf.a*smoothstep(-.05,.15,R.y));
  vec3 body=vec3(.0035,.0105,.0155); vec3 col=env*F; vec3 sc=vec3(0.),df=vec3(0.),sss=vec3(0.); float rot=jt; vec3 up=vec3(0.,1.,0.); vec3 sv=vec3(shadowAt(0,p,up,rot),shadowAt(1,p,up,rot),shadowAt(2,p,up,rot));
  for(int i=0;i<uNL;i++){ vec3 L; vec3 E=lightAt(i,p,L); if(E.x+E.y+E.z<1e-4) continue; if(i<3) E*=dot(sv,vec3(equal(ivec3(i),ivec3(0,1,2)))); float nl=sat(dot(N,L)); vec3 H=normalize(L+V); float nh=sat(dot(N,H)),lh=sat(dot(L,H)); sc+=E*nl*min(D_ggx(a2*a2,nh),40.)*V_ggx(a2,nv,nl)*(.02+.98*pow(1.-lh,5.)); df+=E*(nl*.75+.25*sat(L.y+.3)); sss+=E*pow(sat(dot(-V,normalize(L+N*.5))),3.); }
  float crest=smoothstep(-.4,3.2,vH)*sat(1.-J*.55); vec3 ambd=envDiff(N)*uEnvK+FLASHC*uFlash.w*.16; body+=vec3(.010,.060,.062)*(ambd*1.4+sss*.05+df*.022)*(.25+2.6*crest); col=col+body*(1.-F)+sc;
  vec3 fa=vec3(.50,.545,.56)*(.55+.55*(f1.g*.6+f0.g*.4))*(ambd*1.75+df/PI); col=mix(col,fa,sat(fm)*.93);
  o=vec4(fog(col,p),1.); }`;

export const SEA_SRC = [VS, FS], WAVE_SRC = WAVE_FS;
export function createSea(R) {
  const tgt = CASC.map(() => new THREE.WebGLRenderTarget(256, 256, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 4 }));
  const pass = CASC.map(c => new Pass(WAVE_FS, { uT: U.uT, uL: { value: c.L }, uQ: { value: c.q }, uW: { value: c.w } }));
  // 以镜头为心的极坐标网格：position.xy 为方向，z 为半径
  const NA = 720, rs = [0]; for (let r = 0.35; r < 2600; r *= 1.0098) rs.push(r); const NR = rs.length, pos = new Float32Array(NA * NR * 3), idx = new Uint32Array(NA * (NR - 1) * 6); let q = 0;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = i / NA * 2 * Math.PI + (j & 1) * Math.PI / NA, o = (j * NA + i) * 3; pos[o] = Math.cos(a); pos[o + 1] = Math.sin(a); pos[o + 2] = rs[j]; }
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA, c = a + NA, d = b + NA; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const un = { ...pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise', 'uNL', 'uLP', 'uLD', 'uLC', 'uLS', 'uSM', 'uShadow', 'uShTexel', 'uEnv', 'uSH', 'uEnvK', 'uFoam', 'uRes', 'uRain', 'uPulse']), uC0a: { value: tgt[0].textures[0] }, uC0b: { value: tgt[0].textures[1] }, uC1a: { value: tgt[1].textures[0] }, uC1b: { value: tgt[1].textures[1] }, uRefl: { value: null }, uBig: { value: new THREE.Vector4() }, uCen: { value: new THREE.Vector2() }, uSc: { value: 1 }, uImp: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } };
  const m = raw(VS, FS, un, { side: THREE.DoubleSide }), mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false;
  return { mesh, u: un, tgt, update(t, cam, imp) { const b = bigWave(t); un.uBig.value.set(b[0], b[1], 0, 0); un.uCen.value.set(cam.x, cam.z); un.uSc.value = Math.max(1, Math.min(6, cam.y / 14)); if (imp) imp.forEach((v, i) => un.uImp.value[i].set(v, 0, 0, 0)); pass.forEach((p, i) => p.render(R, tgt[i])); } };
}
