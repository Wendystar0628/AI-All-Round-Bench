// 帧管线：阴影 → 倒影 → 主场景(MSAA HDR) → 遮蔽与体积光(半分辨率) → 雨与水花 → 泛光 → 调色
import * as THREE from 'three';
import { U, raw, Pass, RT } from './core.js';
import { MATH, ATMO, LIGHTS } from './glsl.js';
import { pick } from './mech.js';

const NB = 12, NG = 56;
const DEPTH = `uniform sampler2D uDepth; uniform vec4 uPj; uniform mat4 uVInv;
float lin(float d){ return uPj.w/(d*2.-1.+uPj.z); } vec3 vpos(vec2 uv,float z){ return vec3((uv*2.-1.)*uPj.xy*z,-z); }`;

/** 半分辨率：rgb = 雾中散射光，a = 近场遮蔽 */
const VOL_FS = MATH + ATMO + LIGHTS + DEPTH + `
in vec2 vUv; out vec4 o; uniform vec4 uBP[${NB}],uBD[${NB}],uBC[${NB}],uBE[${NB}],uGP[${NG}],uGC[${NG}]; uniform int uNB,uNG; uniform vec2 uHalf; uniform float uAoK;
float sh1(int i,vec3 p){ vec4 q=uSM[i]*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(q.w<0.||s.x<.003||s.x>.997||s.y<.003||s.y>.997) return 1.; return textureLod(uShadow,vec3((s.x+float(i))/3.,s.y,s.z-.0004),0.); }
void main(){
  float dz=textureLod(uDepth,vUv,0.).r; float z=lin(dz); vec3 P=vpos(vUv,min(z,3000.)); vec3 wd=mat3(uVInv)*P; float T=min(length(wd),1500.); vec3 d=normalize(wd); if(dz>=1.) T=1500.;
  float jt=ign(gl_FragCoord.xy); vec3 acc=vec3(0.);
  for(int b=0;b<uNB;b++){ vec3 A=uBP[b].xyz,D=uBD[b].xyz; float len=uBP[b].w,c=uBD[b].w; vec3 q=uCam-A; float dD=dot(d,D),qD=dot(q,D),dq=dot(d,q),qq=dot(q,q),c2=c*c; float a=dD*dD-c2,h=dD*qD-dq*c2,k=qD*qD-qq*c2; float disc=h*h-a*k; float t0,t1;
    if(disc<0.){ if(a>0.) { t0=0.; t1=T; } else continue; } else { float s=sqrt(disc); float r0=(-h-s)/a,r1=(-h+s)/a; if(r0>r1){ float t=r0; r0=r1; r1=t; } if(a<0.){ t0=r0; t1=r1; if(qD+(r0+r1)*.5*dD<0.) continue; } else if(dD>0.){ t0=r1; t1=T; } else { t0=0.; t1=r0; } }
    // 截到光束长度内
    vec4 X=uBE[b]; if(abs(dD)>1e-4){ float s0=(X.x-qD)/dD,s1=(len-qD)/dD; if(s0>s1){ float t=s0; s0=s1; s1=t; } t0=max(t0,s0); t1=min(t1,s1); } else if(qD<X.x||qD>len) continue;
    t0=max(t0,0.); t1=min(t1,T); if(t1<=t0) continue; float st=(t1-t0)/11.; vec3 C=uBC[b].xyz; int si=int(uBC[b].w); float e=0.; float hg=.62+1.35*pow(sat(-dD),4.)-.30*smoothstep(.55,1.,dD);
    for(int i=0;i<11;i++){ float t=t0+(float(i)+jt)*st; vec3 p=uCam+d*t; vec3 r=p-A; float L=length(r),ca=dot(r,D)/L; float w=sat((ca-c)/(1.-c)); w=w*w*(3.-2.*w); float n=textureLod(uNoise,p.xy*.017+vec2(uT*.05,uT*.09),0.).r+textureLod(uNoise,p.zy*.043+vec2(-uT*.08,uT*.16),0.).r-.5; float v=w*w*(.35+1.3*sat(n))*pow((X.x+X.y)/(L+X.y),X.z)*smoothstep(len,len*.5,dot(r,D))*smoothstep(-1.,3.,p.y); if(si>=0&&v>.0001) v*=sh1(si,p); e+=v*exp(-t*.0045); }
    acc+=C*e*st*hg*.034; }
  // 点光在雾里的光晕：闭式积分
  for(int i=0;i<uNG;i++){ vec3 q=uGP[i].xyz-uCam; float b=dot(q,d),h2=max(dot(q,q)-b*b,.0),r=uGP[i].w; float h=sqrt(h2+r*r); float v=(atan((T-b)/h)+atan(b/h))/h; float n=.75+.5*textureLod(uNoise,(uCam.xy+d.xy*b)*.05+vec2(uT*.04,uT*.1),0.).r; acc+=uGC[i].xyz*v*exp(-max(b,0.)*.0045)*exp(-h*uGC[i].w)*n*.0125; }
  // 近场遮蔽
  float ao=1.; if(dz<1.&&z<420.){ vec2 px=1./uHalf; float zl=lin(textureLod(uDepth,vUv-vec2(px.x,0.),0.).r),zr=lin(textureLod(uDepth,vUv+vec2(px.x,0.),0.).r),zb=lin(textureLod(uDepth,vUv-vec2(0.,px.y),0.).r),zt=lin(textureLod(uDepth,vUv+vec2(0.,px.y),0.).r);
    vec3 ex=abs(zl-z)<abs(zr-z)?P-vpos(vUv-vec2(px.x,0.),zl):vpos(vUv+vec2(px.x,0.),zr)-P; vec3 ey=abs(zb-z)<abs(zt-z)?P-vpos(vUv-vec2(0.,px.y),zb):vpos(vUv+vec2(0.,px.y),zt)-P; vec3 n=normalize(cross(ex,ey));
    float R=clamp(z*.05,.55,2.4); float pr=clamp(R/(z*uPj.y*2.)*uHalf.y,3.,90.); float s=0.; float ph=jt*6.2832; for(int i=0;i<14;i++){ float f=(float(i)+.5+jt*.5)/14.5; float an=ph+float(i)*2.39996; vec2 uv=vUv+vec2(cos(an),sin(an))*pr*f*px; float zs=lin(textureLod(uDepth,uv,0.).r); vec3 v=vpos(uv,zs)-P; float vv=dot(v,v); s+=max(0.,dot(v,n)-.012*z*.12-.01)/(vv+.02*R)*sat(1.-vv/(R*R*1.6))*R*.6; } ao=max(0.,1.-s*uAoK/14.*2.2); ao=mix(ao,1.,smoothstep(260.,420.,z)); }
  o=vec4(acc,ao);
}`;
const BLUR_FS = MATH + DEPTH + `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uD; void main(){ float z=lin(textureLod(uDepth,vUv,0.).r); vec4 s=vec4(0.); float w=0.; vec4 c0=textureLod(t,vUv,0.); vec3 v=vec3(0.); float vw=0.; for(int i=-3;i<=3;i++){ vec2 uv=vUv+uD*float(i); vec4 c=textureLod(t,uv,0.); float g=exp(-float(i*i)*.16); float zz=lin(textureLod(uDepth,uv,0.).r); float k=g*exp(-abs(zz-z)/(z*.012+.05)); s+=c*k; w+=k; float kv=g*(.05+exp(-abs(zz-z)/(z*.10+1.))); v+=c.rgb*kv; vw+=kv; } o=vec4(v/vw,s.a/w); }`;
/** 合成：遮蔽、体积光、雨幕 */
const COMP_FS = MATH + ATMO + DEPTH + `in vec2 vUv; out vec4 o; uniform sampler2D uHdr,uVol; uniform vec2 uHalf; uniform vec4 uSlant;
void main(){ vec3 c=textureLod(uHdr,vUv,0.).rgb; float dz=textureLod(uDepth,vUv,0.).r,z=lin(dz); vec2 f=vUv*uHalf-.5,i=floor(f),r=f-i; vec4 s=vec4(0.); float w=0.; for(int k=0;k<4;k++){ vec2 g=vec2(k&1,k>>1); vec2 uv=(i+g+.5)/uHalf; float zz=lin(textureLod(uDepth,uv,0.).r); vec2 bb=mix(1.-r,r,g); float q=bb.x*bb.y*(.002+exp(-abs(zz-z)/(z*.02+.05)))+1e-5; s+=textureLod(uVol,uv,0.)*q; w+=q; } s/=w;
  float l=lum(c); float ao=mix(s.a,1.,smoothstep(.5,3.,l)); c*=mix(1.,ao,.92);
  // 远处的雨幕：贴着雨势方向滚动的细丝
  vec3 P=vpos(vUv,min(z,2500.)); float D=min(length(P),1600.); float cv=1.-exp(-D*.0042); vec2 asp=vec2(uHalf.x/uHalf.y,1.); vec2 q=(vUv-.5)*asp; q.x+=q.y*uSlant.x; float st=0.; for(int k=0;k<3;k++){ float fk=float(k); vec2 u=vec2(q.x*(3.2+fk*2.3)+fk*.37+uSlant.z,q.y*(.085+.03*fk)+uT*(.62-.09*fk)); float a=textureLod(uNoise,u,0.).g; st+=smoothstep(.50,.80,a)*(.5-.12*fk); } st*=.34;
  float sh=.72+.9*textureLod(uNoise,vec2(q.x*.22-uT*.021,q.y*.10+uT*.02),0.).r; vec3 vl=s.rgb; c=c*(1.-cv*.05*sh)+vl*(.80+.55*st*cv); c+=(fogTint(normalize(mat3(uVInv)*P))*1.25+flashFog(normalize(mat3(uVInv)*P))*1.2)*st*cv*(.42+uGust*.45)*sh;
  o=vec4(c,1.); }`;
const DOWN_FS = `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; vec3 S(vec2 d){ vec3 c=min(textureLod(t,vUv+d*uPx,0.).rgb,vec3(400.)); return c; } float K(vec3 c){ return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))*.35):1.; }
void main(){ vec3 a=S(vec2(-1.,-1.)),b=S(vec2(1.,-1.)),c=S(vec2(-1.,1.)),d=S(vec2(1.,1.)),e=S(vec2(0.)),f=S(vec2(-2.,0.)),g=S(vec2(2.,0.)),h=S(vec2(0.,-2.)),i=S(vec2(0.,2.)); vec3 s=vec3(0.); float w=0.,k;
#define A(x,q) k=q*K(x); s+=x*k; w+=k;
A(a,.125) A(b,.125) A(c,.125) A(d,.125) A(e,.16) A(f,.085) A(g,.085) A(h,.085) A(i,.085) o=vec4(s/w,1.); }`;
const UP_FS = `in vec2 vUv; out vec4 o; uniform sampler2D t,tb; uniform vec2 uPx; uniform float uK; void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; s+=textureLod(t,vUv+vec2(x,y)*uPx,0.).rgb*w; } o=vec4(textureLod(tb,vUv,0.).rgb+s*uK,1.); }`;
/** 调色：胶片曲线、冷影暖灯、暗角 */
const FIN_FS = MATH + `in vec2 vUv; out vec4 o; uniform sampler2D t,tb; uniform float uExp,uBl,uFade,uLin; uniform vec2 uRes; uniform float uSeed;
vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){ vec3 c=textureLod(t,vUv,0.).rgb; vec3 b=textureLod(tb,vUv,0.).rgb; c=mix(c,b,uBl); vec2 q=(vUv-.5)*vec2(uRes.x/uRes.y,1.); float vg=1.-.34*smoothstep(.35,1.15,length(q)); c*=uExp*vg;
  float l=lum(c); c=mix(vec3(l),c,1.06); c=mix(c*vec3(.90,.985,1.10),c,smoothstep(.0,.55,l)); c=aces(c); c=mix(c,c*c*(3.-2.*c),.18); c*=uFade; o=vec4(c,1.); }`;
const OUT_FS = MATH + `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float uK,uSeed; void main(){ vec3 c=textureLod(t,vUv,0.).rgb*uK; c=mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c)); float n=hash12(gl_FragCoord.xy+uSeed*vec2(37.,91.))+hash12(gl_FragCoord.xy+uSeed*vec2(71.,13.)+9.)-1.; c+=n*(1.15+2.2*(1.-smoothstep(0.,.45,lum(c))))/255.; o=vec4(c,1.); }`;

export const PIPE_SRC = { VOL_FS, BLUR_FS, COMP_FS, FIN_FS };
export class Pipeline {
  constructor(R) {
    this.R = R; this.w = this.h = 0; const gl = R.getContext(); this.gl = gl;
    // 镜像渲染时翻转正反面
    const ff = gl.frontFace.bind(gl); let cur = gl.CCW, mir = false; const inv = m => m === gl.CW ? gl.CCW : gl.CW; gl.frontFace = m => { cur = m; ff(mir ? inv(m) : m); }; this.mirror = v => { mir = v; ff(mir ? inv(cur) : cur); };
    const S = 2048; this.shS = S; const sd = new THREE.DepthTexture(S * 3, S, THREE.UnsignedIntType); sd.compareFunction = THREE.LessEqualCompare; sd.minFilter = sd.magFilter = THREE.LinearFilter; this.sh = new THREE.WebGLRenderTarget(S * 3, S, { depthTexture: sd, type: THREE.UnsignedByteType }); U.uShadow.value = sd; U.uShTexel.value = 1 / S;
    this.shMat = raw(`in vec3 position; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`, `out vec4 o; void main(){ o=vec4(1.); }`, {}, { side: THREE.DoubleSide, colorWrite: false });
    const D = { uDepth: { value: null }, uPj: { value: new THREE.Vector4() }, uVInv: { value: new THREE.Matrix4() } }; this.D = D; const at = pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise']);
    const V4 = n => Array.from({ length: n }, () => new THREE.Vector4()); this.half = { value: new THREE.Vector2() };
    this.vol = new Pass(VOL_FS, { ...D, ...at, ...pick(['uNL', 'uLP', 'uLD', 'uLC', 'uLS', 'uSM', 'uShadow', 'uShTexel']), uBP: { value: V4(NB) }, uBD: { value: V4(NB) }, uBC: { value: V4(NB) }, uBE: { value: V4(NB) }, uGP: { value: V4(NG) }, uGC: { value: V4(NG) }, uNB: { value: 0 }, uNG: { value: 0 }, uHalf: this.half, uAoK: { value: 1 } });
    this.blur = new Pass(BLUR_FS, { ...D, t: { value: null }, uD: { value: new THREE.Vector2() } });
    this.comp = new Pass(COMP_FS, { ...D, ...at, uHdr: { value: null }, uVol: { value: null }, uHalf: this.half, uSlant: { value: new THREE.Vector4(.16, 0, 0, 0) } });
    this.down = new Pass(DOWN_FS, { t: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }); this.up = new Pass(UP_FS, { t: { value: null }, tb: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } });
    this.fin = new Pass(FIN_FS, { t: { value: null }, tb: { value: null }, uExp: { value: 1 }, uBl: { value: .085 }, uFade: { value: 1 }, uRes: U.uRes, uSeed: { value: 0 } });
    this.add = new Pass(`in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float uK; void main(){ o=vec4(textureLod(t,vUv,0.).rgb*uK,1.); }`, { t: { value: null }, uK: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.out = new Pass(OUT_FS, { t: { value: null }, uK: { value: 1 }, uSeed: { value: 0 } });
    this.shScene = new THREE.Scene(); this.mCam = new THREE.PerspectiveCamera(); this.mCam.matrixAutoUpdate = false; this.mCam.matrixWorldAutoUpdate = false; this.exposure = 1; this.fade = 1;
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; for (const k of ['hdr', 'hdr2', 'v0', 'v1', 'refl', 'acc', 'ldr']) this[k]?.dispose(); this.dt?.dispose(); (this.bl || []).forEach(b => b.dispose()); (this.bu || []).forEach(b => b.dispose());
    this.dt = new THREE.DepthTexture(w, h, THREE.FloatType); this.hdr = RT(w, h, { samples: 4, depthBuffer: true, depthTexture: this.dt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.hdr2 = RT(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); this.v0 = RT(hw, hh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.v1 = RT(hw, hh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.half.value.set(hw, hh);
    this.refl = RT(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: true }); this.ldr = RT(w, h); this.acc = null; this.bl = []; this.bu = []; let a = w, b = h; for (let i = 0; i < 7; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.bl.push(RT(a, b)); this.bu.push(RT(a, b)); }
    U.uRes.value.set(w, h);
  }
  shadows(cams, casters, which) {
    const R = this.R, S = this.shS; R.setRenderTarget(this.sh); if (!this._shInit) { R.clear(); this._shInit = 1; which = [0, 1, 2]; }
    this.shScene.children.length = 0; for (const c of casters) this.shScene.children.push(c); this.shScene.overrideMaterial = this.shMat; this.shScene.matrixWorldAutoUpdate = false; this.sh.scissorTest = true;
    for (const i of which) { this.sh.viewport.set(i * S, 0, S, S); this.sh.scissor.set(i * S, 0, S, S); R.setRenderTarget(this.sh); R.clear(false, true, false); R.render(this.shScene, cams[i]); }
    this.sh.viewport.set(0, 0, S * 3, S); this.sh.scissor.set(0, 0, S * 3, S);
  }
  /** 海面倒影：镜像到 y=0 之下 */
  reflect(cam, scene, clip = -.4) {
    const R = this.R, m = this.mCam, F = new THREE.Matrix4().makeScale(1, -1, 1), sv = U.uCam.value.clone(); m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse); m.matrixWorldInverse.multiplyMatrices(cam.matrixWorldInverse, F); m.matrixWorld.copy(m.matrixWorldInverse).invert();
    U.uCam.value.y *= -1; U.uClipY.value = clip; this.mirror(true); R.setRenderTarget(this.refl); R.setClearColor(0, 0); R.clear(); R.render(scene, m); this.mirror(false); U.uCam.value.copy(sv); U.uClipY.value = -1e4;
  }
  setView(cam) { const p = cam.projectionMatrix.elements; this.D.uPj.value.set(1 / p[0], 1 / p[5], p[10], p[14]); this.D.uVInv.value.copy(cam.matrixWorld); this.D.uDepth.value = this.dt; }
  /** soft：镜头贴近灯具时把光雾压淡到这个比例，免得近景发白 */
  setBeams(beams, glows, eye) {
    const near = b => { if (!b.soft) return 1; const d = b.p.distanceTo(eye), u = Math.min(1, Math.max(0, (d - 7) / 36)); return b.soft + (1 - b.soft) * u * u * (3 - 2 * u); };
    const u = this.vol.u; const n = Math.min(NB, beams.length); u.uNB.value = n; for (let i = 0; i < n; i++) { const b = beams[i]; u.uBP.value[i].set(b.p.x - b.d.x * b.st, b.p.y - b.d.y * b.st, b.p.z - b.d.z * b.st, b.len + b.st); u.uBD.value[i].set(b.d.x, b.d.y, b.d.z, b.co); const k = b.k * near(b); u.uBC.value[i].set(b.c[0] * k, b.c[1] * k, b.c[2] * k, b.sh); u.uBE.value[i].set(b.st, b.l0 ?? 14, b.pw ?? 1.5, 0); }
    const g = Math.min(NG, glows.length); u.uNG.value = g; for (let i = 0; i < g; i++) { const b = glows[i]; u.uGP.value[i].set(b.p.x, b.p.y, b.p.z, b.r ?? .35); const k = b.k * near(b); u.uGC.value[i].set(b.c[0] * k, b.c[1] * k, b.c[2] * k, b.fall ?? .05); }
  }
  main(cam, scenes) { const R = this.R; R.setRenderTarget(this.hdr); R.setClearColor(0, 1); R.clear(true, true, false); for (const s of scenes) R.render(s, cam); }
  post(cam, fx) {
    const R = this.R, hw = this.v0.width, hh = this.v0.height; this.setView(cam);
    this.vol.render(R, this.v0); const b = this.blur.u; b.t.value = this.v0.texture; b.uD.value.set(1 / hw, 0); this.blur.render(R, this.v1); b.t.value = this.v1.texture; b.uD.value.set(0, 1 / hh); this.blur.render(R, this.v0);
    this.comp.u.uHdr.value = this.hdr.texture; this.comp.u.uVol.value = this.v0.texture; this.comp.render(R, this.hdr2);
    if (fx) { R.setRenderTarget(this.hdr2); R.render(fx, cam); }
    let src = this.hdr2.texture, w = this.w, h = this.h; this.bl.forEach((t, i) => { this.down.u.t.value = src; this.down.u.uPx.value.set(1 / w, 1 / h); this.down.u.uFirst.value = i === 0 ? 1 : 0; this.down.render(R, t); src = t.texture; w = t.width; h = t.height; });
    const n = this.bl.length; let up = this.bl[n - 1].texture, uw = this.bl[n - 1].width, uh = this.bl[n - 1].height; for (let i = n - 2; i >= 0; i--) { this.up.u.t.value = up; this.up.u.tb.value = this.bl[i].texture; this.up.u.uPx.value.set(1 / uw, 1 / uh); this.up.u.uK.value = [.95, .95, .92, .88, .82, .75][i]; this.up.render(R, this.bu[i]); up = this.bu[i].texture; uw = this.bu[i].width; uh = this.bu[i].height; }
    this.fin.u.t.value = this.hdr2.texture; this.fin.u.tb.value = up; this.fin.u.uExp.value = this.exposure; this.fin.u.uFade.value = this.fade; this.fin.render(R, this.ldr);
  }
  accumulate(i, n) { const R = this.R; if (!this.acc) this.acc = RT(this.w, this.h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); if (i === 0) { R.setRenderTarget(this.acc); R.setClearColor(0, 1); R.clear(); } this.add.u.t.value = this.ldr.texture; this.add.u.uK.value = 1 / n; this.add.render(R, this.acc); }
  present(seed, acc = false) { this.out.u.t.value = acc ? this.acc.texture : this.ldr.texture; this.out.u.uSeed.value = seed; this.out.render(this.R, null); }
}

/** 机甲胸口处的环境立方体 + 二阶球谐 */
export function captureEnv(R, scene, pos, size = 256) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); const cc = new THREE.CubeCamera(1, 3000, rt); cc.position.copy(pos); cc.updateMatrixWorld(true);
  const sv = U.uCam.value.clone(); U.uCam.value.copy(pos); R.autoClear = true; R.setClearColor(0, 1); cc.update(R, scene); R.autoClear = false; U.uCam.value.copy(sv); U.uEnv.value = rt.texture;
  const N = 2048, P = new Pass(`uniform samplerCube e; uniform int uN; out vec4 o; in vec2 vUv; void main(){ int c=int(gl_FragCoord.x); vec3 s=vec3(0.); for(int i=0;i<uN;i++){ float y=1.-(float(i)+.5)/${N}.*2.,r=sqrt(1.-y*y),a=float(i)*2.399963; vec3 d=vec3(r*cos(a),y,r*sin(a)); float b=c==0?1.:c==1?d.y:c==2?d.z:c==3?d.x:c==4?d.x*d.y:c==5?d.y*d.z:c==6?3.*d.z*d.z-1.:c==7?d.x*d.z:d.x*d.x-d.y*d.y; s+=min(textureLod(e,d,3.).rgb,vec3(30.))*b; } o=vec4(s*${(4 * Math.PI / N).toFixed(8)},1.); }`, { e: { value: rt.texture }, uN: { value: N } });
  const q = RT(9, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); P.render(R, q); const b = new Float32Array(36); R.readRenderTargetPixels(q, 0, 0, 9, 1, b); const K = [.282095 ** 2, .488603 ** 2 * 2 / 3, .488603 ** 2 * 2 / 3, .488603 ** 2 * 2 / 3, 1.092548 ** 2 / 4, 1.092548 ** 2 / 4, .315392 ** 2 / 4, 1.092548 ** 2 / 4, .546274 ** 2 / 4]; for (let i = 0; i < 9; i++) U.uSH.value[i].set(b[i * 4] * K[i], b[i * 4 + 1] * K[i], b[i * 4 + 2] * K[i]); q.dispose(); P.m.dispose(); R.setRenderTarget(null); return rt;
}
