// 三维阶段：HDR + MSAA 渲染 → 环境光遮蔽/雾 → 相机运动模糊 → 景深 → 泛光与调色 → 合成进二维图层。
import * as THREE from '../../lib/three/three.module.min.js';
import { Gfx } from './gfx.js';
const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1], Q = [1920, 1080];
const DEPTH = `uniform sampler2D tDepth; uniform mat4 uPI; 
vec3 vpos(vec2 u){float d=texture(tDepth,u).r; vec4 p=uPI*vec4(u*2.-1.,d*2.-1.,1.); return p.xyz/p.w;}
#define UV vec2(vUv.x,1.-vUv.y)
`;
const AO = DEPTH + `uniform float uR,uPy; void main(){vec2 u=UV; float d0=texture(tDepth,u).r; if(d0>=1.){o=vec4(1.);return;} vec3 p=vpos(u); vec2 e=1./uRes;
 vec3 a=vpos(u+vec2(e.x,0.))-p,b=p-vpos(u-vec2(e.x,0.)),c=vpos(u+vec2(0.,e.y))-p,d=p-vpos(u-vec2(0.,e.y)); vec3 dx=abs(a.z)<abs(b.z)?a:b,dy=abs(c.z)<abs(d.z)?c:d; vec3 n=normalize(cross(dx,dy));
 float rr=uR*uPy/max(-p.z,.05)*.5; rr=min(rr,.22); float oc=0.; float j=h21(gl_FragCoord.xy)*TAU;
 for(int i=0;i<18;i++){float f=(float(i)+.5)/18.;float an=j+float(i)*2.39996;vec2 q=u+vec2(cos(an),sin(an))*sqrt(f)*rr*vec2(uRes.y/uRes.x,1.); vec3 v=vpos(q)-p; float l=length(v); oc+=max(dot(v,n)/(l+1e-4)-.06,0.)*S(uR,uR*.15,l);}
 o=vec4(vec3(sat(1.-oc*2./18.)),1.);}`;
const AOB = DEPTH + `uniform sampler2D tSrc; uniform vec2 uDir; void main(){vec2 u=UV; float z=vpos(u).z; float s=0.,w=0.; for(int i=-4;i<=4;i++){vec2 q=u+uDir*float(i)/uRes; float zz=vpos(q).z; float g=exp(-float(i*i)*.09)*exp(-abs(zz-z)*7.); s+=texture(tSrc,q).r*g; w+=g;} o=vec4(vec3(s/w),1.);}`;
const LIT = DEPTH + `uniform sampler2D tSrc,tAO; uniform float uK,uFogD,uFogH; uniform vec3 uFogC; uniform mat4 uCW; void main(){vec2 u=UV; vec4 c=texture(tSrc,u); float d=texture(tDepth,u).r;
 if(uK>0.){float a=pow(texture(tAO,u).r,uK); c.rgb*=mix(a,1.,sat(luma(c.rgb)*.5-.2));} if(uFogD>0.&&d<1.){vec3 p=vpos(u); vec3 w=(uCW*vec4(p,1.)).xyz; float f=1.-exp(-length(p)*uFogD*exp(-max(w.y,0.)*uFogH)); c.rgb=mix(c.rgb,uFogC*c.a,f);} o=c;}`;
const MB = DEPTH + `uniform sampler2D tSrc; uniform mat4 uCW,uPrev; uniform float uK; void main(){vec2 u=UV; float d=texture(tDepth,u).r; vec4 p=uPI*vec4(u*2.-1.,min(d,.99999)*2.-1.,1.); p/=p.w; vec4 q=uPrev*(uCW*p); vec2 v=(u-(q.xy/q.w*.5+.5))*uK; float L=length(v*vec2(1920.,1080.)); if(L>140.)v*=140./L; if(L<.6){o=texture(tSrc,u);return;}
 float j=h21(gl_FragCoord.xy+uT); vec4 s=vec4(0.); for(int i=0;i<16;i++){float k=(float(i)+j)/16.-.5; s+=texture(tSrc,clamp(u+v*k,vec2(.001),vec2(.999)));} o=s/16.;}`;
const DOF = DEPTH + `uniform sampler2D tSrc; uniform float uF,uAp,uMax; float coc(float z){return clamp(uAp*abs(z-uF)/max(z,.02),0.,uMax);} 
void main(){vec2 u=UV; float z=-vpos(u).z; float cs=coc(z); vec4 col=texture(tSrc,u); float tot=1.; float st=uMax/13.; float r=st; float a0=h21(gl_FragCoord.xy)*1.2; 
 for(int i=0;i<96;i++){ if(r>uMax)break; float an=float(i)*2.39996+a0; vec2 q=u+vec2(cos(an),sin(an))*r/vec2(1920.,1080.); vec4 s=texture(tSrc,q); float sz=-vpos(q).z; float sc=coc(sz); if(sz>z)sc=min(sc,cs*2.); float m=S(r-st*.6,r+st*.6,sc); col+=mix(col/tot,s,m); tot+=1.; r+=st/ (r/st);} o=col/tot;}`;
// 虚化第二遍：按弥散圆大小做一次小核平滑，去掉抖动采样留在高光边缘的颗粒
const DOFB = DEPTH + `uniform sampler2D tSrc; uniform float uF,uAp,uMax; float coc(float z){return clamp(uAp*abs(z-uF)/max(z,.02),0.,uMax);} void main(){vec2 u=UV; float c0=coc(-vpos(u).z); vec4 m=texture(tSrc,u); float cm=c0; for(int i=0;i<4;i++){float a=float(i)*1.5708+.6; cm=max(cm,coc(-vpos(u+vec2(cos(a),sin(a))*7./uRes).z)*.8);} float r=min(cm*.34,3.2); if(r<.45){o=m;return;} vec4 s=m; float w=1.; for(int i=0;i<12;i++){float a=float(i)*2.39996+.3,q=r*sqrt((float(i)+.8)/12.); vec2 p=u+vec2(cos(a),sin(a))*q/vec2(1920.,1080.); float g=S(0.,1.,coc(-vpos(p).z)/max(r,.5))*.9+.1; s+=texture(tSrc,p)*g; w+=g;} o=s/w;}`;
const GRADE = `uniform sampler2D tSrc,tBloom; uniform float uBk,uExp,uCon,uSat,uA,uGam; uniform vec3 uLift,uGain; void main(){vec2 u=vec2(vUv.x,1.-vUv.y); vec4 s=texture(tSrc,u); float a=s.a; vec3 c=max(s.rgb,0.)+texture(tBloom,u).rgb*uBk; c*=uExp*uGain;
 float pk=max(c.r,max(c.g,c.b)); const float st=.62; if(pk>st){float d=1.-st; float np=1.-d*d/(pk+d-st); c*=np/pk; float g=1.-1./(.12*(pk-np)+1.); c=mix(c,vec3(np),g);} 
 c=pow(max(c,0.),vec3(1./2.2)); c=(c-.5)*uCon+.5; c=max(c+uLift,0.); c=pow(c,vec3(uGam)); c=satu(c,uSat); a=max(a,sat(luma(texture(tBloom,u).rgb*uBk*uExp))*step(a,.999)); o=vec4(c*mix(1.,1.,a),a)*uA;}`;

Gfx.prototype._stage = function () {
  if (this.s3) return this.s3; const R = (w, h) => this._rt(w, h);
  const main = new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false, depthTexture: new THREE.DepthTexture(1920, 1080, THREE.UnsignedIntType) }); main.texture.colorSpace = THREE.NoColorSpace;
  return this.s3 = { main, a: R(960, 540), b: R(960, 540) };
};
/**
 * 渲染一个 three 场景并合成到当前图层。
 * opts: bg:[r,g,b] 线性底色（省略=透明）；ao:{r,k}；fog:{c,d,h}；mb:{cam,k}（上一瞬相机）；dof:{f,a,max}；
 *       bloom:{k,thr}；exp,con,sat,gam,lift,gain；a,blend；before(renderer)
 */
Gfx.prototype.scene3d = function (scene, cam, q = {}) {
  const S = this._stage(), r = this.r, save = this.cur; cam.updateMatrixWorld(); if (cam.parent == null) cam.updateMatrixWorld(true);
  q.before?.(r, cam);
  r.setRenderTarget(S.main); r.setClearColor(q.bg ? new THREE.Color().setRGB(...q.bg, THREE.LinearSRGBColorSpace) : 0x000000, q.bg ? 1 : 0); r.clear(true, true, true); r.render(scene, cam);
  const dep = { tDepth: S.main.depthTexture, uPI: cam.projectionMatrixInverse, uM: I9, uQ: Q }; let tex = S.main.texture, owned = null;
  const run = (key, frag, u) => { const d = this.get(); this.cur = d; this._draw(key, frag, 'none', { ...dep, ...u, tSrc: tex }); if (owned) this.free(owned); owned = d; tex = d.texture; };
  let ao = this.blank, ak = 0;
  if (q.ao) { this.cur = S.a; this._draw('s3ao', AO, 'none', { ...dep, uR: q.ao.r ?? .6, uPy: cam.projectionMatrix.elements[5] }); this.cur = S.b; this._draw('s3aob', AOB, 'none', { ...dep, tSrc: S.a.texture, uDir: [1, 0] }); this.cur = S.a; this._draw('s3aob', AOB, 'none', { ...dep, tSrc: S.b.texture, uDir: [0, 1] }); ao = S.a.texture; ak = q.ao.k ?? 1.4; }
  if (q.ao || q.fog) run('s3lit', LIT, { tAO: ao, uK: ak, uFogD: q.fog?.d ?? 0, uFogH: q.fog?.h ?? 0, uFogC: q.fog?.c ?? [0, 0, 0], uCW: cam.matrixWorld });
  if (q.mb) { const p = q.mb.cam; p.updateMatrixWorld(true); run('s3mb', MB, { uCW: cam.matrixWorld, uPrev: new THREE.Matrix4().multiplyMatrices(p.projectionMatrix, p.matrixWorldInverse), uK: q.mb.k ?? 1 }); }
  if (q.dof) { const U = { uF: q.dof.f, uAp: q.dof.a ?? 12, uMax: q.dof.max ?? 22 }; run('s3dof', DOF, U); run('s3dofb', DOFB, U); }
  let bt = this.blank, bk = 0; if (q.bloom !== false) { bk = q.bloom?.k ?? .35; bt = this.bloom(tex, q.bloom?.thr ?? .9, q.bloom?.knee ?? .3, q.bloom?.spread ?? 1); }
  this.cur = save; this._draw('s3grade', GRADE, q.blend || 'over', { uM: I9, uQ: Q, tSrc: tex, tBloom: bt, uBk: bk, uExp: q.exp ?? 1, uCon: q.con ?? 1, uSat: q.sat ?? 1, uGam: q.gam ?? 1, uLift: q.lift ?? [0, 0, 0], uGain: q.gain ?? [1, 1, 1], uA: q.a ?? 1 });
  if (owned) this.free(owned);
};
/** 透视相机：pos, target, fov, roll */
export function makeCam(pos, tgt, fov = 40, roll = 0, near = .05, far = 120) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, near, far); c.position.set(...pos); c.up.set(Math.sin(roll), Math.cos(roll), 0); c.lookAt(...tgt); c.updateMatrixWorld(true); return c;
}
/** 世界坐标 → 画面像素 [x,y,depth] */
export function project(cam, p) { const v = new THREE.Vector3(...p).project(cam); return [(v.x * .5 + .5) * 1920, (.5 - v.y * .5) * 1080, v.z]; }
