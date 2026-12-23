/**
 * 碎镜拼廊（E1 首用）：把防爆走廊的端墙、两侧墙、地、顶切成几百片带斜边厚度的暗镜，满屏失重翻滚，再沿透视线退回、翻平落位，严丝合缝拼成 corridor.js 的那条走廊。
 *   const rf = reform(g, { seed, zc:t=>镜头 z, land:(face,x,y,z,r)=>落位时刻, len:走廊取多长(m), cell, view:[半宽,半高 正切] })   // init 里建一次；face 0 端墙 1 左 2 右 3 地 4 顶
 *   rf.render(g, cam, t, 走廊成片纹理, { world:镜里照出的走廊(静态图), heat:0..1 红热, rings:[≤4 {z,w,k,c:[r,g,b]}] 沿纵深走的一圈光, far:[r,g,b] 走廊尽头照过来的光, void:[[中心色],[边缘色]], vp:[x,y] 灭点像素, dof, exp })
 * 每片落位后显示的就是走廊成片里它自己那块画面（按原位投影取样），所以拼齐后与成片逐像素相同；飞行中则是反着红光与灯条的暗镜。
 */
import { THREE } from '../core/gfx.js';
import { rng, clamp, lerp, TAU } from '../core/time.js';
import { voronoi } from './shards.js';
const HX = 1.8, HY = 4.2, FACE = [[[-HX, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-HX, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]], [[HX, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[-HX, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-HX, HY, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]]];
const COM = `precision highp float; uniform sampler2D tFull; uniform vec4 uRg[4]; uniform vec4 uRc[4]; uniform vec2 uRes2;
#define S smoothstep
vec3 un(vec3 d){vec3 v=pow(max(d,0.),vec3(2.2));float pk=max(v.r,max(v.g,v.b));if(pk>.62){float x=.1444/(1.-min(pk,.985))+.24;v*=x/pk;}return v;}
float luma0(vec3 c){return dot(c,vec3(.3,.59,.11));}
float ringAt(float z,vec4 r){return exp(-pow((z-r.x)/r.y,2.))*r.z;}\n`;
const VS = `attribute vec4 aC,aL,aX,aE; attribute vec3 aN; uniform float uNow,uFront; uniform vec3 uCam; varying vec4 vH; varying vec3 vN,vW,vP; varying vec4 vK; varying float vR;
mat3 rt(vec3 a,float t){float c=cos(t),s=sin(t),o=1.-c;return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c);}
void main(){ float d=aC.w-uNow,u=clamp(1.-d/aL.w,0.,1.),chip=step(1.5,aE.w),pre=max(d-aL.w,0.),sn=-d; if(chip>.5?u>.985:(sn>.34&&aC.z+.66<uFront)){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec3 dv=fract(vec3(aE.z*13.7,aE.z*91.3,aE.z*47.1))-.5; vec3 L=aL.xyz-dv*pre*vec3(.9,.7,1.4); L.xy=vec2(0.,2.)+(L.xy-vec2(0.,2.))*(1.+min(pre,2.2)*.34); float k=1.-pow(1.-pow(u,1.55),2.7);
 float kw=1.-pow(1.-smoothstep(0.,.62,u),1.6); vec3 p=vec3(mix(L.xy,aC.xy,kw),mix(L.z,aC.z,k))+aN*(.55*(1.-smoothstep(.62,1.,u))*smoothstep(0.,.3,u));
 float zd=uCam.z-p.z,fz=clamp(zd/uCam.z,0.,1.); vec2 ax=vec2(0.,mix(uCam.y,2.25,fz)),qx=p.xy-ax; float rl=length(qx)+1e-3,rm=1.72*fz+.50*(1.-fz*.55)+.27*fract(aE.z*31.7),wc=(1.-smoothstep(.62,.95,u))*step(.05,aC.z)*step(.07,fract(aE.z*57.3)); if(zd>0.)p.xy=ax+qx/rl*mix(rl,max(rl,rm),wc); vec3 q=position; float dc=length(uCam-p); float sc=mix(smoothstep(.7,2.2,dc),1.,k)*mix(1.,.978,step(0.,d))*(1.-.022*exp(-max(sn,0.)*16.)*step(0.,sn))*(chip>.5?1.-smoothstep(.86,.98,u):1.);
 mat3 R=rt(aX.xyz,d>0.?aX.w*d*(1.+.6*(1.-smoothstep(0.,.5,d))):0.); vec3 w=p+R*(q*sc); vN=R*normal; vW=w; vec4 h=projectionMatrix*viewMatrix*vec4(aC.xyz+position,1.); vH=h; vP=aC.xyz+position; vK=vec4(aE.x,aE.w,u,sn); vR=aE.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const FS = COM + `uniform sampler2D tWorld; uniform float uHeat; uniform vec3 uCam,uFar,uFarC; varying vec4 vH; varying vec3 vN,vW,vP; varying vec4 vK; varying float vR;
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vno(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
// 镜里的世界：朝身后的面照着还没凉透的内心剧场（几道硬边的暗血红追光 + 猩红细线），朝前的面照着正在拼回来的那条走廊
vec3 world(vec3 p,vec3 r){ vec2 d=r.xy/(abs(r.z)+.42); if(r.z<0.){ vec2 u=.5+d*vec2(.30,.46)+(p.xy-vec2(0.,2.1))*vec2(.045,.080)+vec2(vR*.6,vR*.23); u=abs(fract(u*.5)*2.-1.); vec3 k=un(texture2D(tWorld,u).rgb); float kl=min(luma0(k),1.5); return kl*vec3(.87,1.,1.05)*(.42+2.3*min(kl,.8)); }
 vec2 q=d*2.3+(p.xy-vec2(0.,2.1))*.55+vec2(vR-.5,fract(vR*7.)-.5)*1.4; vec3 c=vec3(0.); float y=q.y+3.4;
 for(int i=0;i<3;i++){ float f=float(i),x=q.x-(f-1.)*2.1+(f-1.)*.34*y+.4*(vR-.5); float hw=.10+.17*y; float b=S(.0,.05+.03*y,hw-abs(x)); c+=vec3(.36,.0050,.016)*b*max(1.35-.17*y,.0)*(f==1.?1.5:.8)*(.65+.35*S(hw,0.,abs(x))); }
 float l=S(.040,.012,abs(q.y*.92+q.x*.39-.62))+S(.030,.009,abs(q.y*.80-q.x*.60+1.05))*.9+S(.022,.007,abs(q.y+q.x*.14-1.42))*.8+S(.018,.006,abs(q.x*.96-q.y*.22+1.25))*.7; c+=vec3(2.6,.07,.15)*l; c*=uHeat; float t2=S(.09,.06,abs(q.y-2.1))*S(3.6,1.6,abs(q.x))+S(.045,.028,abs(q.y-1.78))*S(3.0,1.2,abs(q.x))*.5; c+=vec3(.55,.72,.80)*t2*mix(1.,.55,uHeat); return c+vec3(.010,.014,.016)*S(-1.5,2.,q.y); }
void main(){ vec3 V=normalize(uCam-vW),N=normalize(vN); if(dot(N,V)<0.)N=-N; float kind=mod(floor(vK.y+.5),2.),e=max(vK.x,0.),u=vK.z,sn=vK.w; vec2 hu=vH.xy/max(vH.w,.05)*.5+.5; float ok=step(.05,vH.w);
 vec3 pic=un(texture2D(tFull,clamp(hu,.0005,.9995)).rgb)*ok; if(sn>=0.){ float f=exp(-sn*13.),ew=max(fwidth(e),.002),ln=S(ew*1.9,ew*.3,e)+kind; vec3 c=pic+vec3(.80,.97,1.05)*f*(ln*1.7+exp(-e/.04)*.30+.03); for(int i=0;i<4;i++)c+=uRc[i].rgb*ringAt(vW.z,uRg[i])*(.02+.55*luma0(pic)); gl_FragColor=vec4(c,1.); return; }
 float ds=length(uCam-vW); vec3 L=uFar-vW; float ld=length(L); L/=ld; vec2 q=vec2(vP.x+vP.z,vP.y+vP.z*.37); vec3 r=reflect(-V,N); float nv=max(dot(N,V),0.),fr=.16+.84*pow(1.-nv,3.6);
 float sm=vno(q*2.6+vR*9.)*.6+vno(q*9.+3.)*.4,smg=.45+.75*S(.18,.72,sm); float hair=S(.982,1.,vno(vec2(q.x*2.+q.y*64.,q.y*9.-q.x*120.))); vec3 w=world(vW,r);
 vec3 c=vec3(.0022,.0030,.0038)+w*(.42+.58*fr)*smg*(.55+.65*vR)+pic*.62*S(.74,1.,u); c+=hair*(w*.8+.012)*.6;
 float at=1./(1.+ld*.040),ew=max(fwidth(e),.0012),brk=S(.30,.72,vno(q*13.+vR*50.)); vec3 lc=mix(uFarC,vec3(2.1,.045,.10),uHeat*.80); float lit=pow(max(dot(N,L),0.),1.2);
 if(kind>.5) c=vec3(.002)+lc*at*(.012+1.6*lit*(.25+.75*brk))+w*.45*(.2+.8*brk); else { float ln=S(ew*1.15,ew*.1,e),chp=S(.016,.0,e-.010*brk)*brk; c+=lc*at*(ln*(.022+1.5*lit+.45*fr*brk)+chp*(.03+.60*lit)); }
 for(int i=0;i<4;i++){float g=ringAt(vW.z,uRg[i]);c+=uRc[i].rgb*g*(.04+S(ew*1.4,0.,e)*1.1+.5*fr);}
 c+=vec3(.7,.95,1.)*S(.92,1.,u)*(S(ew*1.4,0.,e)*.9+.03); c*=mix(exp(-max(ds-3.,0.)*.050),1.,S(.7,1.,u)); gl_FragColor=vec4(c,1.); }`;
/** 几何：每片=内缩正面+斜边+侧壁+背面；aE=(离边距离, 斜边或侧壁=1 / 碎屑+2, 随机, …) */
class Reform {
  constructor(g, { seed = 5, zc, land, len = 19, cell = .74, view = [.80, .45], n: chips = 300 } = {}) {
    const R = rng(seed), I = [], P = [], N = [], C = [], L = [], X = [], Ed = [], list = this.list = []; const add = (p, n, s, e, kd) => { P.push(...p); N.push(...n); I.push(...s.n); C.push(...s.C, s.T); L.push(...s.L, s.dur); X.push(...s.ax, s.w); Ed.push(e, kd, s.r, s.chip ? 2 + kd : kd); };
    const mk = (f, c, poly, chip) => { // poly：离中心的 [u,v] 米
      const [o, U, W, n] = FACE[f], ctr = [0, 1, 2].map(i => o[i] + U[i] * c[0] + W[i] * c[1]), r = [R(), R(), R(), R(), R(), R(), R(), R()], T = land(f, ctr[0], ctr[1], ctr[2], r[0]), dur = lerp(.72, 1.30, r[1]), tl = T - dur, z0 = zc(tl);
      const back = r[2] < .08, near1 = r[2] > .92, dl = back ? lerp(.5, 2.2, r[3]) : near1 ? lerp(1.7, 3, r[3]) : lerp(3.4, 12.5, Math.pow(r[3], .9)), sideA = f === 0 ? r[4] * TAU : Math.atan2(ctr[1] - 2.1, ctr[0]) + (r[4] - .5) * (r[5] < .75 ? 1.7 : 6.2), rad = back ? lerp(1.3, 1.9, r[6]) : near1 ? lerp(.95, 1.35, r[6]) : f === 0 ? lerp(.30, 1.15, Math.pow(r[6], .8)) : lerp(.74, 1.30, r[6]), Lp = [Math.cos(sideA) * rad * view[0] * dl * 1.12, 2.0 + Math.sin(sideA) * rad * view[1] * dl * 1.12, z0 - (back ? -dl * .5 : dl)];
      const ta = R() * TAU, tilt = (R() - .5) * .9, ax = [0, 1, 2].map(i => (U[i] * Math.cos(ta) + W[i] * Math.sin(ta)) * Math.cos(tilt) + n[i] * Math.sin(tilt)), w = lerp(1.5, 4.6, Math.pow(R(), 1.3)) * (R() < .5 ? -1 : 1), s = { C: ctr, T, L: Lp, dur, ax, w, r: r[7], chip, n }; if (!chip) list.push({ z: ctr[2] + Math.max(...poly.map(q => f === 0 ? 0 : Math.abs(f < 3 ? q[0] : q[1]))), z0: ctr[2] - .6, T, f });
      const m = poly.length, th = chip ? .008 : .020, bv = chip ? 0 : .007, wp = (q, h) => [0, 1, 2].map(i => U[i] * q[0] + W[i] * q[1] + n[i] * h), inn = poly.map(q => { const l = Math.hypot(...q) || 1; return [q[0] * (1 - bv / l), q[1] * (1 - bv / l)]; }), bn = n.map(v => -v);
      for (let i = 0; i < m; i++) { const a = poly[i], b = poly[(i + 1) % m], ia = inn[i], ib = inn[(i + 1) % m], ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1, h = Math.abs(a[0] * ey - a[1] * ex) / el; const sn = [0, 1, 2].map(k => U[k] * ey / el + W[k] * -ex / el), sg = (sn[0] * wp(a, 0)[0] + sn[1] * wp(a, 0)[1] + sn[2] * wp(a, 0)[2]) < 0 ? -1 : 1, so = sn.map(v => v * sg), bvn = so.map((v, k) => (v + n[k]) * .7071);
        add([0, 0, 0], n, s, h, 0); add(wp(ia, 0), n, s, bv, 0); add(wp(ib, 0), n, s, bv, 0); if (bv) { add(wp(ia, 0), bvn, s, bv, 0); add(wp(a, -bv), bvn, s, 0, 0); add(wp(b, -bv), bvn, s, 0, 0); add(wp(ia, 0), bvn, s, bv, 0); add(wp(b, -bv), bvn, s, 0, 0); add(wp(ib, 0), bvn, s, bv, 0); }
        add(wp(a, -bv), so, s, 0, 1); add(wp(a, -th), so, s, 0, 1); add(wp(b, -th), so, s, 0, 1); add(wp(a, -bv), so, s, 0, 1); add(wp(b, -th), so, s, 0, 1); add(wp(b, -bv), so, s, 0, 1); add(wp([0, 0], -th), bn, s, h, 0); add(wp(a, -th), bn, s, 0, 0); add(wp(b, -th), bn, s, 0, 0); }
    };
    for (let f = 0; f < 5; f++) { const w = f === 0 || f > 2 ? HX * 2 : len, h = f === 0 ? HY : f < 3 ? HY : len, cs = f === 0 ? .52 : cell; for (const q of voronoi(seed * 7 + f, Math.round(w * h / cs / cs), { w: w * 100, h: h * 100, jitter: 1.35 })) mk(f, [q.c[0] / 100, q.c[1] / 100], q.poly.map(p => [(p[0] - q.c[0]) / 100, (p[1] - q.c[1]) / 100]), false); }
    for (let i = 0; i < chips; i++) { const f = i % 5, w = f === 0 || f > 2 ? HX * 2 : len, h = f === 0 ? HY : f < 3 ? HY : len, m = 3 + (R() * 3 | 0), s = lerp(.02, .10, Math.pow(R(), 2)), a0 = R() * TAU, poly = Array.from({ length: m }, (_, j) => { const a = a0 + (j + R() * .5) / m * TAU, q = s * lerp(.55, 1.25, R()); return [Math.cos(a) * q, Math.sin(a) * q]; }); mk(f, [R() * w, R() * h], poly, true); }
    const geo = new THREE.BufferGeometry(), A = (n, a, k) => geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); A('position', P, 3); A('normal', N, 3); A('aC', C, 4); A('aL', L, 4); A('aX', X, 4); const E4 = []; for (let i = 0; i < Ed.length; i += 4) E4.push(Ed[i], Ed[i + 1], Ed[i + 2], Ed[i + 3]); A('aE', E4, 4); A('aN', I, 3);
    this.U = { tFull: { value: null }, tWorld: { value: null }, uNow: { value: 0 }, uCam: { value: new THREE.Vector3() }, uHeat: { value: 1 }, uRg: { value: [0, 0, 0, 0].map(() => new THREE.Vector4(0, 1, 0, 0)) }, uRc: { value: [0, 0, 0, 0].map(() => new THREE.Vector4()) }, uRes2: { value: new THREE.Vector2(1920, 1080) }, uFront: { value: 0 }, uEnd: { value: 0 }, uV0: { value: new THREE.Vector3() }, uV1: { value: new THREE.Vector3() }, uVp: { value: new THREE.Vector2(960, 540) }, uFar: { value: new THREE.Vector3(0, 2.75, 1.2) }, uFarC: { value: new THREE.Vector3(1, 1, 1) } };
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide })); m.frustumCulled = false; this.scene.add(m); this.len = len;
    // 已拼好的部分：四壁 + 端墙，稍稍外移，直接贴走廊成片
    const box = new THREE.BoxGeometry(HX * 2 + .05, HY + .05, len + .05); this.base = new THREE.Mesh(box, new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.BackSide, vertexShader: 'varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: COM + 'uniform float uFront,uEnd; varying vec3 vW; void main(){if(vW.z<.01?uEnd<.5:vW.z>uFront)discard;vec3 c=un(texture2D(tFull,gl_FragCoord.xy/uRes2).rgb);for(int i=0;i<4;i++)c+=uRc[i].rgb*ringAt(vW.z,uRg[i])*(.02+.55*dot(c,vec3(.3,.59,.11)));gl_FragColor=vec4(c,1.);}' })); this.base.position.set(0, HY / 2, len / 2); this.base.frustumCulled = false; this.scene.add(this.base);
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.U, depthWrite: false, depthTest: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,.9999,1.);}', fragmentShader: 'precision highp float; uniform vec3 uV0,uV1; uniform vec2 uVp,uRes2; float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){vec2 p=vec2(gl_FragCoord.x,uRes2.y-gl_FragCoord.y)-uVp;float r=length(p*vec2(.82,1.))/900.;float a=atan(p.y,p.x);float s=n(vec2(a*5.,r*1.4))*.5+n(vec2(a*13.,r*2.+4.))*.3+.35;float k=exp(-r*r*4.2)*.75+exp(-r*2.1)*.35;vec3 c=mix(uV1,uV0,clamp(k*s,0.,1.));gl_FragColor=vec4(c,1.);}' })); bg.frustumCulled = false; bg.renderOrder = -10; this.scene.add(bg);
  }
  /** t 时刻已完全拼好的纵深（m）与端墙是否落定 */
  front(t) { let z = this.len, e = 1; for (const s of this.list) if (s.T + .33 > t) { if (s.f === 0) e = 0; else z = Math.min(z, s.z0); } return [e ? z : 0, e]; }
  render(g, cam, t, tex, { world, heat = 1, rings = [], void: v = [[.02, .004, .006], [.002, .002, .003]], vp = [960, 540], far = [.6, .8, .88], dof, exp = 1, bloom = { k: .30, thr: 1 }, mb } = {}) {
    const U = this.U, [z, e] = this.front(t); U.tFull.value = tex; U.tWorld.value = world || tex; U.uNow.value = t; U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uHeat.value = heat; U.uFarC.value.set(...far); U.uFront.value = z; U.uEnd.value = e; U.uV0.value.set(...v[0]); U.uV1.value.set(...v[1]); U.uVp.value.set(...vp);
    for (let i = 0; i < 4; i++) { const r = rings[i]; U.uRg.value[i].set(r ? r.z : 0, r ? r.w : 1, r ? r.k : 0, 0); U.uRc.value[i].set(...(r ? r.c : [0, 0, 0]), 0); }
    g.scene3d(this.scene, cam, { bg: [0, 0, 0], bloom, dof, exp, mb });
  }
}
export const reform = (g, o) => new Reform(g, o);
