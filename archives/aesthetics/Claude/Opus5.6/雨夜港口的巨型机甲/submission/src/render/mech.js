// 机甲：装载、遮蔽烘焙、湿甲着色器
import * as THREE from 'three';
import { U, raw, Pass, RT } from './core.js';
import { MATH, ATMO, LIGHTS, BRDF, ENV, NL } from './glsl.js';
import { reactorFrame, BLADES } from '../mech/index.js';
import { SEA } from '../mech/pack.js';

const JOBS = [['arm', 'rotor'], ['torso'], ['shin', 'shoulder'], ['leg', 'pelvis', 'head']];
export async function buildParts() {
  const url = new URL('../mech/worker.js', import.meta.url);
  const res = await Promise.all(JOBS.map(j => new Promise((ok, no) => { const w = new Worker(url, { type: 'module' }); w.onmessage = e => { ok(e.data); w.terminate(); }; w.onerror = e => no(new Error(e.message || 'worker')); w.postMessage(j); })));
  return res.flat();
}

/** 合并成一份顶点缓冲（gl_VertexID 可直接索引遮蔽纹理），各层只换索引 */
function merge(parts, layers) {
  let nv = 0; const ni = {}; for (const l of layers) ni[l] = 0;
  for (const p of parts) for (const l of layers) { const s = p.sinks[l]; if (s) { nv += s.nv; ni[l] += s.ni; } }
  const pos = new Float32Array(nv * 3), nrm = new Int16Array(nv * 4), att = new Uint8Array(nv * 4), uv = new Float32Array(nv * 2), idx = {}; for (const l of layers) idx[l] = new Uint32Array(ni[l]);
  const o = {}; for (const l of layers) o[l] = 0; let b = 0;
  for (const p of parts) for (const l of layers) { const s = p.sinks[l]; if (!s) continue; pos.set(s.pos, b * 3); nrm.set(s.nrm, b * 4); att.set(s.att, b * 4); if (s.uv) uv.set(s.uv, b * 2); const d = idx[l], q = o[l]; for (let i = 0; i < s.ni; i++) d[q + i] = s.idx[i] + b; o[l] += s.ni; b += s.nv; }
  const A = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nrm, 4, true), att: new THREE.BufferAttribute(att, 4), uv: new THREE.BufferAttribute(uv, 2) }, geo = {};
  A.att.gpuType = THREE.IntType;
  for (const l of layers) { const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]); g.setIndex(new THREE.BufferAttribute(idx[l], 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 23, 0), 48); geo[l] = g; }
  return { nv, pos, nrm, att, geo };
}

const VS = MATH + `
in vec3 position; in vec4 normal; in uvec4 att; in vec2 uv; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; uniform sampler2D uAO; uniform float uLocal;
out vec3 vP,vN; out vec4 vAO; out vec2 vUv; out float vE; flat out ivec4 vA;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal.xyz; vUv=uv; vA=ivec4(att); vE=float(att.z)/255.;
  vAO=uLocal>.5?vec4(vN,1.):texelFetch(uAO,ivec2(gl_VertexID&2047,gl_VertexID>>11),0); gl_Position=projectionMatrix*viewMatrix*w; }`;

const FS = MATH + ATMO + LIGHTS + BRDF + ENV + `
in vec3 vP,vN; in vec4 vAO; in vec2 vUv; in float vE; flat in ivec4 vA; out vec4 o;
uniform float uClipY,uPulse,uRain; uniform mat4 uRInv; uniform sampler2D uAtlas; uniform float uLod;
// 底色（线性）/ 金属度 / 粗糙度
const vec3 BC[22]=vec3[22](vec3(.030,.062,.112),vec3(.030,.037,.047),vec3(.150,.142,.135),vec3(.52,.50,.475),vec3(.25,.165,.055),vec3(.33,.016,.012),vec3(.56,.555,.52),vec3(.011,.011,.012),vec3(.30,.32,.345),vec3(.006,.007,.009),vec3(.62,.41,.135),vec3(.58,.31,.025),vec3(.34,.335,.32),vec3(.013,.026,.052),vec3(.34,.155,.055),vec3(1.),vec3(.1,1.,.2),vec3(1.,.12,.05),vec3(.5,.36,.06),vec3(1.,.93,.78),vec3(.9,.3,.05),vec3(0.));
const vec2 MR[22]=vec2[22](vec2(.12,.46),vec2(.15,.52),vec2(.9,.42),vec2(1.,.24),vec2(.95,.40),vec2(0.,.42),vec2(0.,.48),vec2(0.,.5),vec2(.85,.36),vec2(.2,.6),vec2(1.,.27),vec2(0.,.46),vec2(1.,.30),vec2(.1,.46),vec2(.9,.42),vec2(0.),vec2(0.),vec2(0.),vec2(.4,.2),vec2(0.),vec2(0.,.3),vec2(0.));
vec4 tri(vec3 p,vec3 w,float s){ return texture(uNoise,p.zy*s)*w.x+texture(uNoise,p.xz*s+.37)*w.y+texture(uNoise,p.xy*s+.71)*w.z; }
/* 竖面水流：两层游走的水线，头部鼓起、身后拖尾 */
vec2 rivulet(vec2 q,float w,float seed,out float a){
  float c=floor(q.x/w),x=fract(q.x/w)-.5; vec2 h=hash22(vec2(c,seed)); float wob=(textureLod(uNoise,vec2(c*.137+seed*.31,q.y*.05),0.).r-.5)*1.6; x-=clamp(wob,-.32,.32);
  float sp=mix(1.2,3.6,h.x),LL=mix(4.,11.,h.y),s=fract((q.y-uT*sp)/LL+h.x*13.); float on=smoothstep(.1,1.,s)*(1.-smoothstep(.988,1.,s))*step(h.y,.8);
  float sg=.085+.10*smoothstep(.9,.985,s); a=on*exp(-x*x/(sg*sg)); return vec2(x/sg*a,-smoothstep(.93,.985,s)*a*.8);
}
vec3 beads(vec2 q,float cell,float dens){ vec2 i=floor(q/cell),f=q/cell-i,h=hash22(i),k=hash22(i+91.7); float R=mix(.14,.40,k.x*k.x)*step(k.y,dens); vec2 d=f-(.5+(h-.5)*.5); float l=length(d),m=1.-smoothstep(R*.75,R+1e-4,l); return vec3(d/(R+1e-3)*m,m); }
void main(){
  if(vP.y<uClipY) discard;
  int id=vA.x; vec3 p=vP,V=normalize(uCam-p),N=normalize(vN); float dist=length(uCam-p);
#ifdef FLIP
  if(!gl_FrontFacing) N=-N;
#endif
  vec3 dx=dFdx(vP),dy=dFdy(vP); float fp=max(length(dx),length(dy)); // 像素覆盖的尺度（米）
  if(id>=15&&id!=18&&id<20){ // 灯面
    vec3 e=id==15?vec3(.84,.93,1.)*13.:id==16?vec3(.06,1.,.22)*9.:id==17?vec3(1.,.07,.03)*10.:vec3(1.,.92,.72)*24.; float f=.35+.65*sat(dot(N,V)); o=vec4(fog(e*f,p),1.); return; }
  vec3 rl=(uRInv*vec4(p,1.)).xyz; float rr=length(rl.xy);
  if(id==20){ // 炉内：壁与曲叶
    float ex=float(vA.w)/255.,blade=float(vA.y)/255.; float q=sat(rr/2.95); vec3 hot=mix(vec3(1.,.80,.42),vec3(1.,.40,.075),smoothstep(.0,.42,q)); hot=mix(hot,vec3(.92,.070,.006),smoothstep(.30,.92,q));
    vec3 c; if(blade<.02){ float g=mix(3.1,.95,smoothstep(0.,.75,q))+1.15*smoothstep(.88,1.02,q); c=hot*g; }
    else { vec3 toC=normalize(vec3(0.,0.,-1.55)-rl); vec3 n=normalize(mat3(uRInv)*N); float w=ex; float nl=sat(dot(n,toC)*.6+.4),fall=1./(q*q*2.6+.16);
      float seam=mix(1.,.10,smoothstep(.42,.94,w)); vec3 vv=normalize(mat3(uRInv)*V); float sp=pow(sat(dot(reflect(-toC,n),vv)),18.),fr=pow(1.-sat(dot(n,vv)),3.);
      c=hot*(.085+.36*nl*fall*seam+.9*sp*fall*seam+.25*fr); c+=hot*vE*vE*(.35+1.1*(1.-q)); if(blade>.7&&blade<.9){ c*=1.55; } if(blade<.4) c=vec3(1.,.80,.45)*(blade>.2?13.:7.); vec3 R=reflect(-V,N); c+=envSpec(R,.22)*(.05+.4*fr); }
    o=vec4(fog(c*uPulse*1.25,p),1.); return; }

  vec3 w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; vec4 n0=tri(p,w,.043),n1=tri(p,w,.31); vec4 n2=mix(vec4(.5,.5,0.,.5),tri(p,w,1.35),smoothstep(.09,.02,fp));
  vec3 alb=BC[id]; float met=MR[id].x,ro=MR[id].y,tint=float(vA.y)/128.-1.,ex=float(vA.w)/255.; float ao=vAO.w; vec3 bent=normalize(vAO.xyz+N*.15);
  bool paint=id<=1||id==5||id==6||id==11||id==13; float edge=vE, alpha=1.;
#ifdef DECAL
  alpha=texture(uAtlas,vUv).r; alpha*=smoothstep(.30,.42,n1.a*.6+n0.r*.35+.12)*(.94-.35*n2.b); if(alpha<.02) discard; edge=0.;
#endif
  bool sideX=abs(N.x)>abs(N.z); vec3 ax=sideX?vec3(0.,0.,1.):vec3(1.,0.,0.); vec2 q=vec2(sideX?p.z:p.x,-p.y); float vert=smoothstep(.86,.55,abs(N.y)),up=smoothstep(.25,.7,N.y);
  float axb=smoothstep(.0,.22,abs(abs(N.x)-abs(N.z)));
  if(paint){
    alb*=1.+tint*.42; alb*=mix(.72,1.28,n0.r)*mix(.9,1.1,n1.g); if(id==0||id==13) alb=mix(alb,alb*vec3(.72,.94,1.16),sat((n0.a-.5)*1.4+ex*.4-.2)*.6);
    // 顺板缝垂下的污痕与锈迹
    vec2 sq=vec2(q.x*.62+ex*3.,q.y*.034); float st=texture(uNoise,sq).r,st2=texture(uNoise,sq*vec2(3.1,2.3)+.4).r; float str=vert*axb*smoothstep(.50,.72,st*.62+st2*.42);
    alb*=1.-.55*str*smoothstep(.35,.62,n0.r+.1); float grime=sat(edge*edge*.9)*smoothstep(.38,.66,n1.r)*.55+(1.-ao)*.45; alb*=1.-sat(grime)*.62;
    float rust=vert*axb*smoothstep(.60,.72,st2*.55+st*.35+n0.a*.12)*smoothstep(.50,.62,n0.r+n1.r*.18-.06)*(id==6?.8:.62); alb=mix(alb,vec3(.115,.040,.014)*(.6+n1.g),rust*.8); ro=mix(ro,.74,rust);
    // 棱边磨出银钢、零星划痕
    float e=edge*.86+(n1.a-.5)*.75+(n2.g-.5)*.35+(n0.r-.5)*.5; float chip=smoothstep(.60,.70,e)*step(.02,edge); float primer=smoothstep(.50,.60,e)*step(.02,edge)*(1.-chip);
    float sc=smoothstep(.35,.7,n1.b)*smoothstep(.50,.60,n0.r+.06)*.8+n2.b*smoothstep(.54,.62,n0.a)*.7; chip=max(chip,sat(sc)*(id==6||id==5?.5:.85)*smoothstep(.14,.04,fp));
    alb=mix(alb,alb*.45,primer*.7); alb=mix(alb,vec3(.40,.415,.43)*(.72+.5*n1.g),chip); met=mix(met,1.,chip); ro=mix(ro,.36,chip); ro+=(n1.g-.5)*.16;
  } else if(id==8){ float k=smoothstep(.36,.60,n1.a*.6+n0.r*.5+edge*.24); alb=mix(vec3(.040,.066,.100),alb,k); met=mix(.2,met,k); alb*=.8+.4*n1.g; ro+=(n1.g-.5)*.2; }
  else { float g=n1.r*.6+n0.r*.4; alb*=mix(.62,1.18,g); ro+=(n1.g-.5)*.18; alb=mix(alb,alb*vec3(1.35,1.2,1.05),edge*.6); float r2=smoothstep(.60,.72,n0.a*.5+n1.r*.5+(1.-ao)*.12); if(id==2||id==4||id==12||id==14){ alb=mix(alb,vec3(.10,.036,.013),r2*.55); met=mix(met,.2,r2*.5); ro=mix(ro,.7,r2*.6); } alb*=mix(1.,.55,(1.-ao)*.8); }
  // —— 水 ——
  float expo=sat(.25+.95*smoothstep(-.1,.7,bent.y*ao+.35*ao)); // 淋到的雨量
  vec3 g=vec3(0.); float bead=0.,lodR=smoothstep(.075,.018,fp),lodB=smoothstep(.05,.012,fp),film=0.;
  if(lodR>0.&&vert*axb>0.){ float a0,a1; vec2 r0=rivulet(q,.46,1.,a0),r1=rivulet(q+vec2(.21,3.),.21,7.,a1); vec2 r=(r0*1.0+r1*.75)*vert*axb*lodR*expo; g+=ax*r.x+vec3(0.,1.,0.)*r.y; film=max(a0,a1)*vert*axb*lodR*expo; }
  if(lodB>0.){ vec2 bq=N.y>.7?p.xz:q; vec3 b0=beads(bq,.15,.62*expo),b1=beads(bq+.07,.075,.5*expo); vec3 bx=N.y>.7?vec3(1.,0.,0.):ax,by=N.y>.7?vec3(0.,0.,1.):vec3(0.,-1.,0.); float k=lodB*(1.-film); g+=(bx*b0.x+by*b0.y)*k*1.25+(bx*b1.x+by*b1.y)*k*.8; bead=max(b0.z,b1.z)*k; }
  // 水膜起伏与雨点砸出的细碎闪动
  { vec4 a=texture(uNoise,p.xz*.55+vec2(uT*.013,0.)),b=texture(uNoise,vec2(q.x*.5,q.y*.21-uT*.16)); vec2 f1=mix(b.rg,a.rg,up)-.5; g+=(ax*f1.x+vec3(0.,1.,0.)*f1.y)*.20*smoothstep(.5,.1,fp);
    float tk=floor(uT*22.); vec2 j=hash22(vec2(tk,3.)); vec4 h=texture(uNoise,(up>.5?p.xz:q)*1.9+j); g+=(ax*(h.g-.5)+vec3(0.,0.,1.)*(h.r-.5))*(up*.85+.14)*expo*uRain*smoothstep(.22,.03,fp); }
  vec3 Nc=normalize(N-(g-N*dot(g,N))*.62); vec3 Nb=normalize(N-(g-N*dot(g,N))*.08);
  alb*=mix(1.,.66,expo*(1.-met)); // 湿漆更深
  // 法线方差 → 粗糙度，压住高光闪烁
  vec3 nx=dFdx(N),ny=dFdy(N); float kv=min(.22,(dot(nx,nx)+dot(ny,ny))*.35);
  float r1=sqrt(sat(ro*ro*ro*ro+kv)); r1=clamp(sqrt(r1),.16,1.); float a1=r1*r1; float rc=mix(.105,.17,1.-lodR)+.05*(1.-expo); rc=sqrt(sqrt(rc*rc*rc*rc+kv*.8)); float ac=rc*rc;
  vec3 f0=mix(vec3(.045),alb,met),dif=alb*(1.-met); float nv=sat(abs(dot(N,V)))+.02,nvc=sat(abs(dot(Nc,V)))+.02; float coat=(id==7?.5:1.)*mix(.55,1.,expo); float Fv=.032+.968*pow(1.-nvc,5.);
  float rot=ign(gl_FragCoord.xy); vec3 col=vec3(0.),cc=vec3(0.);
  vec3 sv=vec3(shadowAt(0,p,N,rot),shadowAt(1,p,N,rot),shadowAt(2,p,N,rot));
  for(int i=0;i<uNL;i++){ vec3 L; vec3 E=lightAt(i,p,L); float nl=dot(N,L),nlc=dot(Nc,L); if(nl<-.25||E.x+E.y+E.z<1e-4) continue; float oc=i<3?dot(sv,vec3(equal(ivec3(i),ivec3(0,1,2)))):smoothstep(-.35,.45,dot(bent,L)*(.35+.65*ao)+ao*.55-.35);
    vec3 H=normalize(L+V); float nh=sat(dot(N,H)),lh=sat(dot(L,H)),nhc=sat(dot(Nc,H)); nl=sat(nl); nlc=sat(nlc)*smoothstep(-.25,.05,dot(N,L));
    col+=E*oc*nl*(dif/PI+D_ggx(a1*a1,nh)*V_ggx(a1,nv,nl)*F_s(f0,lh)); cc+=E*oc*nlc*min(D_ggx(ac*ac,nhc),60.)*V_ggx(ac,nvc,nlc)*(.032+.968*pow(1.-lh,5.)); }
  // 闪电：整片天空的定向冷光
  { vec3 L=uFlash.xyz; float nl=sat(dot(N,L)*.8+.2); vec3 H=normalize(L+V); float nhc=sat(dot(Nc,H)); vec3 E=FLASHC*uFlash.w*smoothstep(-.2,.5,dot(bent,L)*ao+ao*.3); col+=E*dif*nl*1.1; cc+=E*(.4*pow(nhc,60.)+.12*pow(nhc,9.))*sat(dot(N,L)+.2); }
  // 环境
  float so=sat(pow(nv+ao,exp2(-16.*r1-1.))-1.+ao); vec3 R=reflect(-V,N),Rc=reflect(-V,Nc); float hz=sat(1.+1.4*dot(Rc,N)); float bo=smoothstep(-.4,.35,dot(Rc,bent)+ao-.55);
  vec3 amb=envDiff(normalize(bent+N))*uEnvK; col+=amb*dif*ao*1.05; col+=envSpec(R,r1)*envBRDF(f0,r1,nv)*so*bo*uEnvK; cc+=envSpec(Rc,rc)*Fv*hz*hz*mix(.35,1.,ao)*bo*uEnvK*1.25;
  col+=flashFog(R)*envBRDF(f0,r1,nv)*so*.6; cc+=flashFog(Rc)*Fv*ao*3.;
  // 炉光：炉口附近的湿甲
  col=col*(1.-Fv*coat*.6)+cc*coat;
  if(id==10){ float k=smoothstep(3.25,2.75,rr)*smoothstep(-1.4,.2,rl.z+.6); col+=vec3(1.,.30,.05)*k*.55*uPulse; }
  if(id==21){ // 炉罩：玻璃只留反光与雨珠。水珠像小透镜：背向炉心的一侧亮，朝向炉心的一侧暗
    vec3 bd=beads(rl.xy,.19,.46),b2=beads(rl.xy+.05,.085,.40); float k=smoothstep(.06,.012,fp); vec3 n=normalize(N+(transpose(mat3(uRInv))*vec3((bd.xy*1.2+b2.xy*.8)*k,0.))); float fr=.035+.965*pow(1.-sat(dot(n,V)),5.); vec3 rf=envSpec(reflect(-V,n),.05)*fr*1.6; vec2 tc=-normalize(rl.xy+1e-4); float s1=dot(bd.xy,tc)*bd.z,s2=dot(b2.xy,tc)*b2.z*.8,hi=(sat(-s1)+sat(-s2))*k,lo=(sat(s1)+sat(s2))*k; vec3 lit=cc*.55*(1.-.34*lo)+rf+vec3(1.,.50,.15)*hi*hi*.62*uPulse; o=vec4(lit*fogT(p),1.); return; }
  if(id==18){ // 面罩：六边形网纹后的暖金光
    vec2 h=vUv/.105; const vec2 s=vec2(1.,1.7320508); vec4 hc=floor(vec4(h,h-vec2(.5,1.))/s.xyxy)+.5; vec4 hh=vec4(h-hc.xy*s,h-(hc.zw+.5)*s); vec2 hp=dot(hh.xy,hh.xy)<dot(hh.zw,hh.zw)?hh.xy:hh.zw; hp=abs(hp); float hd=.5-max(dot(hp,s*.5),hp.x);
    float ln=smoothstep(.02,.09,hd); ln=mix(ln,.80,smoothstep(.03,.075,fp)); float gv=smoothstep(-.75,.85,vUv.y); vec2 ce=dot(hh.xy,hh.xy)<dot(hh.zw,hh.zw)?hc.xy:hc.zw+100.; float fl=hash12(ce); float glow=(.62+.55*exp(-pow((vUv.y-.12)*1.6,2.)))*(.86+.28*fl)*mix(.75,1.08,gv);
    float ex2=sat(vUv.x*.5+.5); float bar2=exp(-pow((vUv.y+.02)*2.3,2.)); float dp=pow(sat(dot(N,V)),2.2); vec3 c=mix(vec3(1.,.300,.022),vec3(1.,.60,.115),sat(bar2*.85+.15*fl))*ln*(.22+.80*bar2*dp+.22*glow)*1.15; c+=vec3(1.,.66,.20)*bar2*bar2*dp*.35*ln; col=c+cc*1.15+envSpec(Rc,.06)*Fv*1.5; }
  o=vec4(fog(col,p),alpha);
}`;

export const MECH_SRC = [VS, FS];
const U_MECH = ['uCam', 'uT', 'uFlash', 'uGust', 'uNoise', 'uNL', 'uLP', 'uLD', 'uLC', 'uLS', 'uSM', 'uShadow', 'uShTexel', 'uEnv', 'uSH', 'uEnvK', 'uClipY', 'uPulse', 'uRain', 'uRInv', 'uAtlas'];
export const pick = names => Object.fromEntries(names.map(n => [n, U[n]]));

/** 128 个方向的可见性累加：环境遮蔽 + 平均开口方向，按顶点存进纹理 */
export function bakeAO(R, geo, M, N = 112) {
  const S = 1536, H = Math.ceil(M.nv / 2048), out = new THREE.WebGLRenderTarget(2048, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const dt = new THREE.DepthTexture(S, S, THREE.FloatType); dt.compareFunction = null; const dep = new THREE.WebGLRenderTarget(S, S, { depthTexture: dt, depthBuffer: true, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const dm = raw(`in vec3 position; uniform mat4 viewMatrix,projectionMatrix; void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, `out vec4 o; void main(){ o=vec4(1.); }`, {}, { side: THREE.DoubleSide, colorWrite: false });
  const ds = new THREE.Scene(); for (const l of ['main', 'detail']) { const m = new THREE.Mesh(geo[l], dm); m.frustumCulled = false; ds.add(m); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', geo.main.attributes.position); pg.setAttribute('normal', geo.main.attributes.normal); pg.setDrawRange(0, M.nv); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const pm = raw(`in vec3 position; in vec4 normal; uniform mat4 uVP; uniform vec3 uD; uniform vec2 uSz; uniform sampler2D uDep; out vec4 vC;
    void main(){ vec3 n=normalize(normal.xyz); float c=dot(n,uD); vec4 q=uVP*vec4(position+n*.10+uD*.05,1.); vec3 s=q.xyz*.5+.5; float v=0.; if(c>0.){ ivec2 z=textureSize(uDep,0); ivec2 t=ivec2(s.xy*vec2(z)); float d=0.; for(int y=0;y<2;y++) for(int x=0;x<2;x++) d+=step(s.z-.0006,texelFetch(uDep,clamp(t+ivec2(x,y),ivec2(0),z-1),0).r); v=d*.25*c; }
    vC=vec4(uD*v,v); int id=gl_VertexID; gl_Position=vec4((vec2(id&2047,id>>11)+.5)/uSz*2.-1.,0.,1.); gl_PointSize=1.; }`, `in vec4 vC; out vec4 o; void main(){ o=vC; }`,
    { uVP: { value: new THREE.Matrix4() }, uD: { value: new THREE.Vector3() }, uSz: { value: new THREE.Vector2(2048, H) }, uDep: { value: dt } }, { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  const ps = new THREE.Scene(), pts = new THREE.Points(pg, pm); pts.frustumCulled = false; ps.add(pts);
  const cam = new THREE.OrthographicCamera(-46, 46, 46, -46, 1, 120), c = new THREE.Vector3(0, 23, 0), ca = new THREE.Color(); R.getClearColor(ca); R.setClearColor(0, 0);
  R.setRenderTarget(out); R.clear();
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
    cam.up.set(0, Math.abs(y) > 0.95 ? 0 : 1, Math.abs(y) > 0.95 ? 1 : 0); cam.position.copy(c).addScaledVector(d, 60); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    R.setRenderTarget(dep); R.clear(); R.render(ds, cam); pm.uniforms.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); pm.uniforms.uD.value.copy(d); R.setRenderTarget(out); R.render(ps, cam);
  }
  // 归一：a → 遮蔽（余弦加权），xyz → 平均开口方向
  const fin = new THREE.WebGLRenderTarget(2048, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const P = new Pass(`in vec2 vUv; uniform sampler2D t; out vec4 o; void main(){ vec4 a=texelFetch(t,ivec2(gl_FragCoord.xy),0); float k=${(N / 4).toFixed(2)}; float v=clamp(a.w/k,0.,1.); o=vec4(a.xyz/max(length(a.xyz),1e-4),pow(v,1.25)); }`, { t: { value: out.texture } }); P.render(R, fin);
  R.setRenderTarget(null); R.setClearColor(ca, 1); out.dispose(); dep.dispose(); dt.dispose(); dm.dispose(); pm.dispose(); P.m.dispose();
  return fin.texture;
}

export function createMech(parts) {
  const body = merge(parts.filter(p => p.name !== 'rotor'), ['main', 'detail', 'over', 'decal', 'glass']), rot = merge(parts.filter(p => p.name === 'rotor'), ['main', 'detail']);
  const uAO = { value: null }, base = { ...pick(U_MECH), uAO, uLocal: { value: 0 } };
  const mat = (o = {}, def = {}, loc = 0) => { const m = raw(VS, FS, { ...base, uLocal: { value: loc } }, { ...o }); m.defines = def; return m; };
  const g = new THREE.Group(), gL = new THREE.Group(), gT = new THREE.Group(), mk = (geo, m, order = 0) => { const e = new THREE.Mesh(geo, m); e.frustumCulled = false; e.renderOrder = order; return e; };
  const mMain = mat(), mOver = mat({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), mDec = mat({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, transparent: true, depthWrite: false }, { DECAL: 1 });
  const mGl = mat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), mRot = mat({ side: THREE.DoubleSide }, {}, 1);
  // 面罩与炉罩同在 glass 层：按材质编号拆成不透明 / 叠加两份索引
  const gi = body.geo.glass.index.array, vi = [], ci = []; for (let i = 0; i < gi.length; i += 3) (body.att[gi[i] * 4] === 21 ? ci : vi).push(gi[i], gi[i + 1], gi[i + 2]);
  const sub = arr => { const q = new THREE.BufferGeometry(); for (const k in body.geo.glass.attributes) q.setAttribute(k, body.geo.glass.attributes[k]); q.setIndex(new THREE.BufferAttribute(new Uint32Array(arr), 1)); q.boundingSphere = body.geo.glass.boundingSphere; return q; };
  const main = mk(body.geo.main, mMain), det = mk(body.geo.detail, mMain), vis = mk(sub(vi), mat({ side: THREE.DoubleSide }));
  g.add(main); gL.add(det, mk(body.geo.over, mOver)); g.add(vis);
  const F = reactorFrame(), RM = new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.x), new THREE.Vector3(...F.y), new THREE.Vector3(...F.z)); RM.setPosition(F.c[0], F.c[1] - SEA, F.c[2]); U.uRInv.value.copy(RM).invert();
  const rotor = mk(rot.geo.main, mRot), rotD = mk(rot.geo.detail, mRot); for (const m of [rotor, rotD]) { m.matrixAutoUpdate = false; g.add(m); }
  gT.add(mk(body.geo.decal, mDec, 1), mk(sub(ci), mGl, 2));
  const rz = new THREE.Matrix4();
  return {
    solid: g, detail: gL, trans: gT, body, uAO, RM, geo: body.geo, lamps: parts.flatMap(p => p.lamps), drips: parts.flatMap(p => p.drips), tags: Object.assign({}, ...parts.map(p => p.tags)), core: new THREE.Vector3().setFromMatrixPosition(RM), fwd: new THREE.Vector3(...F.z),
    spin(t) { rz.makeRotationZ(-t * 1.15); rotor.matrix.multiplyMatrices(RM, rz); rotD.matrix.copy(rotor.matrix); rotor.matrixWorldNeedsUpdate = rotD.matrixWorldNeedsUpdate = true; },
  };
}
