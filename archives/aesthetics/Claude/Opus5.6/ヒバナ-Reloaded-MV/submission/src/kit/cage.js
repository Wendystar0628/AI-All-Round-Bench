// 表盘时间鸟笼：60 根笼条＝60 分钟（整点更粗），顶圈是表圈，圈槽里走进度弧；一扇内开的门。笼影由解析式算出，随笼转动落在地面和她身上。
//   const cg = cage(g);  cg.render(g, { rot, door(弧度,0=关), prog:[起,止] 0..1, ghost:[0..1,透明], warm, face:[x,y,rx,ry], cam:{x,d}, cx, hy, A(插画) })
//   cg.floor(g, 同一状态)  先铺底：灰白无缝棚 + 地面与笼影
import { THREE } from '../core/gfx.js';
import { mono } from '../core/type.js';
const TAU = Math.PI * 2, D6 = TAU / 60;
export const CG = { K: 480, F: 2640, EYE: .594, HR: 1.462, HB: .138, RO: 1.03, RI: .95, DOOR: [-9, -3], S: 1143, HEAD: 1.448, LT: [-.56, .255, .80] };   // 1 单位＝笼半径；DOOR＝门占的分钟号；S＝每单位插画像素
const COM = `uniform vec3 uCam,uHp; uniform float uWarm; varying vec3 vW,vN; varying vec2 vU; float S(float a,float b,float x){return smoothstep(a,b,x);} float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 warmth(vec3 w,float k){vec3 e=w-uHp;float d=length(e);return vec3(1.,.50,.44)*uWarm*exp(-d*d*4.6)*k;}`;
const VS = `uniform float uSide; varying vec3 vW,vN; varying vec2 vU; void main(){ mat4 M=modelMatrix;
#ifdef USE_INSTANCING
 M=modelMatrix*instanceMatrix;
#endif
 vec4 w=M*vec4(position,1.); vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; vW=w.xyz; vN=mat3(M)*normal; vU=uv; gl_Position=projectionMatrix*viewMatrix*w; if(uSide*c.z<0.)gl_Position=vec4(3.,3.,3.,1.);}`;
const BAR = COM + `uniform vec4 uFace; uniform float uFar; void main(){vec3 V=normalize(uCam-vW),N=normalize(vN),sd=normalize(cross(vec3(0.,1.,0.),V)); float s=dot(N,sd),f=max(dot(N,V),0.);
 float v=.055+.075*f+.86*S(.20,.03,abs(s+.50))+.30*pow(max(s,0.),4.)+.12*pow(max(-s,0.),9.); v*=.74+.30*S(.1,1.4,vW.y); float fr=S(.25,-1.05,vW.z); vec3 c=mix(vec3(v),vec3(uFar),fr*.62);
 c+=warmth(vW,(vW.z>0.?2.6:.4)*(.34+.60*pow(1.-f,1.5)+1.2*S(.40,.0,abs(s-.28))));
 vec2 p=vec2(gl_FragCoord.x,1080.-gl_FragCoord.y); float m=vW.z>0.?S(1.25,.55,length((p-uFace.xy)/uFace.zw)):0.; gl_FragColor=vec4(c,1.-.80*m);}`;
const RING = COM + `uniform sampler2D tR; uniform float uIn,uK; uniform vec4 uP; uniform float uGh,uFar; void main(){vec3 V=normalize(uCam-vW),N=normalize(vN)*(uIn>.5?-1.:1.); vec3 L=normalize(vec3(-.42,.35,.84)); float ph=atan(vW.z,-vW.x)/6.2831853; ph=ph<0.?ph+1.:ph; float v,g;
 if(uIn<1.5){ vec4 t=texture2D(tR,vec2(vU.x,(uIn>.5?.5:0.)+(1.-vU.y)*.5),-.6); float an=pow(max(dot(N,normalize(L+V)),0.),26.); float hz=pow(max(dot(N,normalize(vec3(.72,.2,.66)+V)),0.),60.); v=.075+.10*vU.y+.50*an+.26*hz; if(uIn>.5)v=.10+.05*vU.y+.34*max(dot(N,L),0.)*S(-.6,.8,vW.x);
  v*=.93+.14*h(vec2(floor(vU.y*46.),3.)); v=mix(v,.90,t.a*.95); v+=.75*(S(.955,.975,vU.y)*S(1.,.985,vU.y))+.5*S(.032,.012,vU.y); g=S(.055,.07,vU.y)*S(.262,.247,vU.y); v=mix(v,.016,g); g*=S(.085,.10,vU.y)*S(.232,.217,vU.y); }
 else { float r=length(vW.xz); float q=(r-${CG.RI})/${(CG.RO - CG.RI).toFixed(3)}; float a=atan(vW.x,vW.z)-uK; float m=a/${D6.toFixed(7)},i=floor(m+.5),dm=abs(m-i)*${D6.toFixed(7)}; float hr=step(abs(i-5.*floor(i/5.+.5)),.1); v=.10+.05*S(-1.,1.,-vW.x); v=mix(v,.85,S(.0045+.004*hr,.0025+.004*hr,dm)*S(.54,.58,q)*S(.94,.90,q)*(.55+.45*hr)); v+=.45*S(.05,.0,q)+.5*S(.95,1.,q); g=S(.16,.20,q)*S(.44,.40,q); v=mix(v,.018,g); g*=S(.20,.23,q)*S(.40,.37,q);}
 float on=S(uP.y+.0006,uP.y-.0006,ph)*S(uP.x-.0006,uP.x+.0006,ph); float hd=S(.012,.0,abs(ph-uP.y))*step(.001,uP.y); float fr=S(.25,-1.05,vW.z); vec3 c=mix(vec3(v),vec3(uFar),fr*.42); c+=vec3(g)*(on*(1.12+.8*hd)+uGh*.30*step(ph,uP.z)); c+=warmth(vW,.6); gl_FragColor=vec4(c,1.);}`;
const SHD = `uniform vec4 uL; uniform vec2 uC; uniform vec4 uD[8];
float bars(vec3 p,float s,vec2 l,float kp){ if(s<=0.)return 0.; float ht=p.y+s*uL.w; if(ht>uC.y+.02)return 0.; vec2 q=p.xz+l*s; float m=(atan(q.x,q.y)-uC.x)/${D6.toFixed(7)}; float i=floor(m+.5); float mi=mod(i+30.,60.)-30.; if(uD[7].x>.5&&mi>${CG.DOOR[0] - .5}&&mi<${CG.DOOR[1] + .5})return 0.; float dist=abs(m-i)*${D6.toFixed(7)}*abs(dot(q,l)); float hr=step(abs(i-5.*floor(i/5.+.5)),.1); float rb=mix(.0052,.0120,hr),w=.004+s*kp; float gz=abs(dot(q,l)); return mix(.62,clamp(rb*1.6/w,0.,1.)*smoothstep(rb+w,max(rb-w,0.),dist),smoothstep(.02,.26,gz));}
float band(vec3 p,float s,float kp){ if(s<=0.)return 0.; float h=p.y+s*uL.w-uC.y,w=.006+s*kp*.30; return smoothstep(-w,w,h)*smoothstep(w,-w,h-${CG.HB});}
float shade(vec3 p,float kp){ vec2 l=normalize(uL.xz); float b=dot(p.xz,l),c=dot(p.xz,p.xz)-1.,q=b*b-c; float sh=0.; if(q>0.){q=sqrt(q); sh=max(bars(p,-b-q,l,kp),bars(p,-b+q,l,kp)); sh=max(sh,max(band(p,-b-q,kp),band(p,-b+q,kp)));}
 if(uD[7].x>.5)for(int i=0;i<7;i++){vec2 e=uD[i].xy-p.xz;float s=dot(e,l);if(s>0.&&p.y+s*uL.w<uC.y){float d=abs(e.x*l.y-e.y*l.x);float w=.004+s*kp;sh=max(sh,clamp(uD[i].z*1.6/w,0.,1.)*smoothstep(uD[i].z+w,max(uD[i].z-w,0.),d));}} return sh;}`;
const FIG = COM + SHD + `uniform sampler2D tMap; uniform vec2 uSz; void main(){vec4 t=texture2D(tMap,vU,-.4); if(t.a<.01)discard; vec3 k=t.rgb/t.a; vec4 b=texture2D(tMap,vU,1.3); k=max(k+(k-b.rgb/max(b.a,.05))*.25*t.a,0.); float l=dot(k,vec3(.299,.587,.114)); vec2 px=vU*uSz;
 float g=pow(l,1.10)*.80+.012; float sh=shade(vW,.030); float fc=S(1.5,.5,length((px-vec2(790.,470.))/vec2(170.,190.))); g*=1.-sh*mix(.46,.26,fc); g*=mix(1.10,.74,S(300.,1300.,px.x))*mix(1.,.72,S(1000.,1700.,px.y)); g*=1.+fc*.34;
 float rm=0.;for(int i=1;i<=4;i++)rm+=1.-texture2D(tMap,vU+vec2(-.0024,-.0012)*float(i),float(i)*.5).a; g+=rm*rm*.0625*.42;
 vec2 hq=(px-vec2(940.,905.))/vec2(196.,205.); float m=S(1.06,.72,length(hq)); vec3 w=vec3(max(k.r,l),min(k.g,l*.90),min(k.b,l*.865)); w=mix(vec3(l),w,1.25); w=(w-.5)*1.10+.5; w=max(w,0.)*(.88+.22*uWarm)*vec3(1.04,.955,.955); w+=vec3(1.,.72,.70)*exp(-dot((px-vec2(985.,850.))/vec2(95.,88.),(px-vec2(985.,850.))/vec2(95.,88.)))*.34*uWarm;
 vec3 c=mix(vec3(g),w,m); float gl=exp(-dot(hq,hq)*.42); c+=(g*1.15+.03)*vec3(1.,.43,.37)*gl*uWarm*(1.-m)*.80; gl_FragColor=vec4(c,1.)*t.a;}`;
const ENV = `uniform vec4 uV,uG; ${SHD} uniform sampler2D tA; uniform float uAo; void main(){vec2 p=P; vec2 q=vec2(p.x-uV.x,uV.y-p.y)/uV.z; float n=fbm(p*.004)*.5+vn(p*.35)*.05; float wall=.80+.07*S(1500.,0.,length((p-vec2(250.,60.))*vec2(1.,1.3)))-.13*S(500.,1900.,p.x)-.03*S(300.,900.,p.y); vec3 c=vec3(wall+(n-.27)*.05);
 if(q.y<0.){float s=uG.x/-q.y; vec3 X=vec3(uV.w+q.x*s,0.,uG.y-s); float sh=shade(X,.0105); vec2 l=normalize(uL.xz); float sz=-X.z/l.y; if(uAo>.5&&sz>0.){vec2 f=vec2(X.x+l.x*sz,sz*uL.w); vec2 u=vec2((f.x*${CG.S}.+790.)/1536.,(66.+(${CG.HEAD}-f.y)*${CG.S}.)/1768.); if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)sh=max(sh,textureLod(tA,u,3.4+sz*.35).a*.92);}
  float fog=1.-exp(-max(s-3.,0.)*.040); float fl=.86-.10*S(700.,1900.,p.x)+(fbm(X.xz*3.)-.5)*.035+(vn(X.xz*vec2(40.,9.))-.5)*.014; float occ=exp(-abs(length(X.xz)-1.)*5.)*.12; fl*=1.-occ; fl*=1.-sh*.60; c=mix(vec3(fl),c,fog*.93);
  float gl=exp(-dot(X.xz-vec2(.15,.35),X.xz-vec2(.15,.35))*1.6); c+=vec3(.10,.035,.025)*gl*uG.z;}
 o=vec4(c,1.);}`;
/** 表圈贴图：上行外圈、下行内圈（字就地镜像，从笼内看也是正字） */
const ringTex = g => g.still('cage.ring', 8192, 256, x => {
  for (let row = 0; row < 2; row++) for (let i = 0; i < 60; i++) { const X = (i + .5) / 60 * 8192, hr = i % 5 === 0, y = row * 128, m = ((i - 30) % 60 + 60) % 60; x.fillStyle = '#fff'; x.fillRect(X - (hr ? 5 : 1.6), y + 8, hr ? 10 : 3.2, hr ? 34 : 20); if (hr) { x.save(); x.translate(X, y + 92); if (row) x.scale(-1, 1); mono(x, String(m || 60).padStart(2, '0'), 0, 0, { size: 50, weight: 700, align: 'c', color: '#fff', track: .02 }); x.restore(); } }
});
class Cage {
  constructor(g) {
    this.scene = new THREE.Scene(); this.rotG = new THREE.Group(); this.scene.add(this.rotG); this.doorG = new THREE.Group(); this.rotG.add(this.doorG);
    this.U = { uCam: { value: new THREE.Vector3() }, uHp: { value: new THREE.Vector3(.131, 1.448 - (900 - 66) / CG.S, .10) }, uWarm: { value: 1 }, uFace: { value: new THREE.Vector4(0, 0, 1, 1) }, uFar: { value: .74 }, uP: { value: new THREE.Vector4() }, uGh: { value: 0 }, uK: { value: 0 }, tR: { value: ringTex(g) }, uL: { value: new THREE.Vector4() }, uC: { value: new THREE.Vector2(0, CG.HR) }, uD: { value: [...Array(8)].map(() => new THREE.Vector4()) }, tMap: { value: null }, uSz: { value: new THREE.Vector2(1536, 1768) } };
    const l = CG.LT, ln = Math.hypot(...l), h = Math.hypot(l[0], l[2]); this.U.uL.value.set(l[0] / ln, l[1] / ln, l[2] / ln, l[1] / h);
    const mat = (fs, side, o = {}, u = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: { ...this.U, uSide: { value: side }, ...u }, transparent: true, depthWrite: true, side: THREE.DoubleSide, ...o });
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true); cyl.translate(0, .5, 0);
    this.bars = [-1, 1].map(sd => { const m = new THREE.InstancedMesh(cyl, mat(BAR, sd), 60); m.frustumCulled = false; m.renderOrder = sd < 0 ? 1 : 4; this.rotG.add(m); return m; });
    // 门：单独一组，铰链在右侧那根
    const [d0, d1] = CG.DOOR, arc = (a0, a1, y, r = .0085, R = 1, seg = 40) => { const c = new THREE.CatmullRomCurve3([...Array(seg + 1)].map((_, i) => { const a = a0 + (a1 - a0) * i / seg; return new THREE.Vector3(Math.sin(a) * R, y, Math.cos(a) * R); })); return new THREE.TubeGeometry(c, seg, r, 8); };
    this.hinge = [Math.sin((d1 + .5) * D6), Math.cos((d1 + .5) * D6)]; this.dn = d1 - d0 + 1;
    this.dbar = new THREE.InstancedMesh(cyl, mat(BAR, 0), this.dn + 1); this.dbar.frustumCulled = false; this.dbar.renderOrder = 5; this.doorG.add(this.dbar);
    for (const y of [CG.HR - .055, .925, .13]) { const m = new THREE.Mesh(arc((d0 - .42) * D6, (d1 + .42) * D6, y, y === .925 ? .0105 : .008), mat(BAR, 0)); m.renderOrder = 5; m.position.set(-this.hinge[0], 0, -this.hinge[1]); this.doorG.add(m); }
    const lk = new THREE.Mesh(new THREE.BoxGeometry(.052, .085, .034), mat(BAR, 0)); lk.position.set(Math.sin((d0 - .1) * D6) - this.hinge[0], .925, Math.cos((d0 - .1) * D6) - this.hinge[1]); lk.rotation.y = (d0 - .1) * D6; lk.renderOrder = 6; this.doorG.add(lk);
    // 门框两侧立柱外的箍（整圈，绕开门洞）与底圈
    for (const [y, a0, a1, r] of [[.925, d1 + .9, d0 - .9 + 60, .0062], [.16, 0, 60, .0085]]) for (const sd of [-1, 1]) { const m = new THREE.Mesh(arc(a0 * D6, a1 * D6, y, r, 1, 160), mat(BAR, 0, { }, {})); m.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main(){', `void main(){if(vW.z*${sd}.<0.)discard;`); }; m.material.customProgramCacheKey = () => 'hoop' + sd; m.renderOrder = sd < 0 ? 1 : 4; this.rotG.add(m); }
    // 表圈三面
    const ring = (geo, k) => { for (const sd of [-1, 1]) { const m = new THREE.Mesh(geo, mat(RING, 0, { transparent: false, side: k === 0 ? THREE.FrontSide : k === 1 ? THREE.BackSide : THREE.DoubleSide }, { uIn: { value: k } })); m.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main(){', `void main(){if(vW.z*${sd}.<0.)discard;`); }; m.material.customProgramCacheKey = () => 'ring' + k + sd; m.renderOrder = sd < 0 ? 2 : 6; this.rotG.add(m); } };
    const out = new THREE.CylinderGeometry(CG.RO, CG.RO, CG.HB, 360, 1, true), inn = new THREE.CylinderGeometry(CG.RI, CG.RI, CG.HB, 360, 1, true), und = new THREE.RingGeometry(CG.RI, CG.RO, 360, 1); for (const q of [out, inn]) q.translate(0, CG.HR + CG.HB / 2, 0); und.rotateX(Math.PI / 2); und.translate(0, CG.HR, 0); ring(out, 0); ring(inn, 1); ring(und, 2);
    // 穹顶：十二根整点肋收向笼顶
    const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...Array(19)].map((_, i) => { const a = i / 18 * Math.PI / 2; return new THREE.Vector3(0, CG.HR + CG.HB + Math.sin(a) * .92, Math.cos(a) * .99); })), 40, .0095, 8); for (let i = 0; i < 12; i++) for (const sd of [-1, 1]) { if (Math.sign(Math.cos(i * TAU / 12) || 1) * sd < -.5 && 0) continue; const m = new THREE.Mesh(rib, mat(BAR, 0)); m.rotation.y = i * TAU / 12; m.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main(){', `void main(){if(vW.z*${sd}.<0.)discard;`); }; m.material.customProgramCacheKey = () => 'hoop' + sd; m.renderOrder = sd < 0 ? 1 : 4; this.rotG.add(m); }
    const pg = new THREE.PlaneGeometry(1536 / CG.S, 1768 / CG.S), uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); pg.translate((768 - 790) / CG.S, CG.HEAD - (884 - 66) / CG.S, 0);
    this.fig = new THREE.Mesh(pg, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FIG, uniforms: { ...this.U, uSide: { value: 0 } }, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide })); this.fig.renderOrder = 3; this.scene.add(this.fig);
    this.cam = new THREE.PerspectiveCamera(2 * Math.atan(540 / CG.F) * 180 / Math.PI, 16 / 9, .5, 60);
  }
  /** 每帧先算好状态：笼条矩阵、门、相机 */
  set(q) {
    const { rot = 0, door = 0, prog = [0, 0], ghost = [0, 0], warm = 1, face = [0, 0, 1, 1], x = 0, d = 5.5, cx = 830, hy = 700, sink = 0 } = q, U = this.U, M = new THREE.Matrix4(), [d0, d1] = CG.DOOR; this.q = { x, d, cx, hy };
    for (const b of this.bars) { for (let i = 0; i < 60; i++) { const k = ((i + 30) % 60) - 30, inD = k >= d0 && k <= d1, hr = i % 5 === 0, r = inD ? 0 : hr ? .0120 : .0052; M.makeScale(r || 1e-6, inD ? 1e-6 : CG.HR, r || 1e-6); M.setPosition(Math.sin(i * D6), 0, Math.cos(i * D6)); b.setMatrixAt(i, M); } b.instanceMatrix.needsUpdate = true; }
    const [hx, hz] = this.hinge, D = U.uD.value, c = Math.cos(door), s = Math.sin(door), cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= this.dn; i++) { const last = i === this.dn, a = last ? 0 : (d0 + i) * D6, r = last ? .0001 : (d0 + i) % 5 === 0 ? .0120 : .0052, X = last ? 0 : Math.sin(a) - hx, Z = last ? 0 : Math.cos(a) - hz; M.makeScale(r, CG.HR - .055, r); M.setPosition(X, .0, Z); this.dbar.setMatrixAt(i, M); if (i < 7) { const wx = hx + X * c + Z * s, wz = hz - X * s + Z * c; D[i].set(wx * cr + wz * sr, -wx * sr + wz * cr, r, 0); } }
    this.dbar.instanceMatrix.needsUpdate = true; D[7].set(Math.abs(door) > 1e-3 ? 1 : 0, 0, 0, 0); if (Math.abs(door) <= 1e-3) for (const b of this.bars) { for (let k = d0; k <= d1; k++) { const i = (k + 60) % 60, r = k % 5 === 0 ? .0120 : .0052; M.makeScale(r, CG.HR, r); M.setPosition(Math.sin(k * D6), 0, Math.cos(k * D6)); b.setMatrixAt(i, M); } } this.dbar.visible = Math.abs(door) > 1e-3;
    this.doorG.position.set(hx, 0, hz); this.doorG.rotation.y = door; this.rotG.rotation.y = rot; this.rotG.position.y = -sink; U.uK.value = rot; U.uC.value.x = rot; U.uP.value.set(prog[0], prog[1], ghost[0], 0); U.uGh.value = ghost[1]; U.uWarm.value = warm; U.uFace.value.set(...face); U.uCam.value.set(x, CG.EYE, d);
    const cam = this.cam; cam.position.set(x, CG.EYE, d); cam.rotation.set(0, 0, 0); cam.updateProjectionMatrix(); const e = cam.projectionMatrix.elements; e[8] = -2 * (cx - 960) / 1920; e[9] = 2 * (hy - 540) / 1080; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
  }
  px(X, Y, Z) { const { x, d, cx, hy } = this.q, k = CG.F / (d - Z); return [cx + (X - x) * k, hy - (Y - CG.EYE) * k, k]; }
  floor(g, A) { const { x, d, cx, hy } = this.q, U = this.U, D = U.uD.value; if (!this.fl) this.fl = new Float32Array(32); D.forEach((v, i) => { this.fl[i * 4] = v.x; this.fl[i * 4 + 1] = v.y; this.fl[i * 4 + 2] = v.z; this.fl[i * 4 + 3] = v.w; }); g.gen(ENV, { uV: [cx, hy, CG.F, x], uG: [CG.EYE, d, U.uWarm.value, 0], uL: U.uL.value.toArray(), uC: [U.uC.value.x, CG.HR], uD: this.fl, tA: A?.ready ? A.tex : g.blank, uAo: A?.ready ? 1 : 0 }, 'none', 'cage.env'); }
  render(g, A) {
    this.fig.visible = !!A?.ready; if (A?.ready) this.U.tMap.value = A.tex; const S3 = g._stage(), r = g.r, save = g.cur; r.setRenderTarget(S3.main); r.setClearColor(0x000000, 0); r.clear(true, true, true); r.render(this.scene, this.cam); g.cur = save; g.tex(S3.main.texture);
  }
}
export const cage = g => g._cage ||= new Cage(g);
