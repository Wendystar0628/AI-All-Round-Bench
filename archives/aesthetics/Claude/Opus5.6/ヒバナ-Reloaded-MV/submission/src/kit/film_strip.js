// 三维电影胶卷：炭黑片基、透着褪色电光青的齿孔、逐格片窗、片边码、柔光箱反光；可走片、可扭、可绕主轴盘旋；失焦层走圆斑虚化。
//   const fs = films(g);  fs.bake(g,'M03', draw)  把一格画面烘成贴图（draw 里用 g.art，画布 1920×960 对应 2:1 片窗）
//   fs.set('main', { w 片宽, o:[x,y,z], yaw, slant, off 走片(格), vel(格/帧，拖影), twist:[基角,每单位,幅,相位], bend:[幅,频,相,竖幅], swirl:[角,每单位], fog, asp 片窗宽比, frame 贴图, dash })
//   fs.draw(g, cam, ['main'])                 清晰层（MSAA），返回纹理（.texture 可作遮罩）并合成
//   fs.soft(g, cam, ['back'], { r 虚化像素, a, mul })   失焦层
//   fs.shadow(g, cam, [...], { x, y, r, a })   把这些胶卷的影子糊在背板上
import { THREE } from '../core/gfx.js';
import { mono } from '../core/type.js';
export const FM = { WH: .64, ASP: 2, GAP: .06, NAMES: 12 };
const VS = `uniform float uLen,uW,uCup; uniform vec3 uO,uDx,uDy,uDz,uAx; uniform vec4 uTw,uBd,uSw; varying float vS,vV; varying vec3 vN,vP;
vec3 ra(vec3 p,vec3 k,float a){float c=cos(a),s=sin(a);return p*c+cross(k,p)*s+k*dot(k,p)*(1.-c);}
void main(){ float s=position.x*uLen,v=position.y; float tw=uTw.x+uTw.y*s+uTw.z*sin(s*1.55+uTw.w); vec3 cr=vec3(0.,cos(tw),sin(tw)),nr=vec3(0.,-sin(tw),cos(tw)); float cp=uCup*(1.-4.*v*v)*uW*.05;
 vec3 l=vec3(s,uBd.w*sin(s*uBd.y*.8+uBd.z*1.3),uBd.x*sin(s*uBd.y+uBd.z))+cr*(v*uW)+nr*cp; vec3 n=normalize(nr+cr*(8.*v*uCup*.05)-vec3(uBd.x*uBd.y*cos(s*uBd.y+uBd.z),0.,0.)*cos(tw));
 vec3 p=uO+uDx*l.x+uDy*l.y+uDz*l.z,w=uDx*n.x+uDy*n.y+uDz*n.z; float a=uSw.x+uSw.y*dot(p,uAx); if(a!=0.){p=ra(p,uAx,a);w=ra(w,uAx,a);} vS=s;vV=v;vN=w;vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FS = `uniform sampler2D tF,tC; uniform float uW,uOff,uVel,uAsp,uFog,uDash,uCode; uniform vec3 uCam,uTint,uBg; uniform float uFlat; varying float vS,vV; varying vec3 vN,vP;
float rb(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;} float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){ float WH=${FM.WH},WW=WH*uAsp,PT=WW+${FM.GAP}; float s0=vS/uW,y=vV; float ay=fwidth(vV)*.75,ax=fwidth(s0)*.75,aa=max(ax,ay);
 if(uDash>.5){ float d=fract(s0*uDash*.1)-.5; float k=uDash>1.5?smoothstep(.30,.26,abs(d)):1.; vec3 c=mix(uTint,uBg,uFog); gl_FragColor=vec4(c,k); if(uFlat>.5)gl_FragColor=vec4(vec3(0.),k); return; }
 float win=0.,pf=0.,cd=0.,pg=0.; vec3 im=vec3(0.); float W=0.;
 for(int i=0;i<7;i++){ float f=(float(i)/6.-.5)*uVel; if(uVel==0.&&i!=3)continue; float q=(s0/PT)+uOff+f,fi=floor(q+.5),x=(q-fi)*PT; win+=smoothstep(aa,-aa,rb(vec2(x,y),vec2(WW,WH)*.5,.020)); float P=PT/${FM.NAMES}.; float px=(fract(q*${FM.NAMES}.)-.5)*P; float dp=rb(vec2(px,abs(y)-.4545),vec2(.0245,.0265),.0095); pf+=smoothstep(aa,-aa,dp); pg+=exp(-max(dp,0.)*58.);
  vec2 u=vec2(x/(WH*2.)+.5,.5+y/WH); im+=texture2D(tF,clamp(u,.002,.998),-.5).rgb; float yy=(abs(y)-.335)/.080; if(yy>0.&&yy<1.){float r=y>0.?0.:.5; cd+=texture2D(tC,vec2(clamp(q-fi+.5,.001,.999),r+(y>0.?1.-yy:yy)*.5),-.4).a;} W+=1.; }
 win/=W;pf/=W;cd/=W;pg/=W;im/=W; if(uFlat>.5){gl_FragColor=vec4(vec3(0.),1.-pf*.85);return;}
 vec3 V=normalize(uCam-vP),N=normalize(vN);if(dot(N,V)<0.)N=-N; vec3 R=reflect(-V,N); float fr=.22+.78*pow(1.-max(dot(N,V),0.),3.);
 float sb=smoothstep(.40,.12,abs(R.x+.28+R.y*.22))*smoothstep(-.35,.25,R.y)*.75+smoothstep(.055,.02,abs(R.x-.34+R.y*.22))*.9+smoothstep(.02,.006,abs(R.x-.43+R.y*.22))*.6+.10*smoothstep(-.5,.9,R.y); float gl=sb*fr;
 float gn=vn(vec2(s0*90.,y*900.)),br=vn(vec2(s0*3.,y*60.)); vec3 base=vec3(.070,.078,.086)*(.85+.3*br)+.012*gn; base+=vec3(.92,.97,1.)*gl*.46;
 float ed=smoothstep(.5,.4945,abs(y)); base+=vec3(.66,.72,.75)*(1.-ed)*(y>0.?1.:.42); base+=vec3(.42,.80,.84)*pg*.30; base=mix(base,vec3(.60,.65,.67)*(.80+.5*gl),cd*uCode*.95);
 float sc=smoothstep(.9965,1.,h(vec2(floor(y*560.),floor(s0*.21))))*step(.35,vn(vec2(s0*1.7,floor(y*560.)))); vec3 fi=im*(1.+.05*(gn-.5))+vec3(.92,.98,1.)*gl*.17+sc*.10; float eg=rb(vec2((fract(s0/PT+uOff+.5)-.5)*PT,y),vec2(WW,WH)*.5,.020); fi*=.80+.20*smoothstep(0.,-.09,eg); fi+=vec3(.16)*smoothstep(-.006,-.001,eg);
 vec3 c=mix(base,fi,win); vec3 hol=vec3(.60,.86,.885)*1.03; c=mix(c,hol,pf); c=mix(c,uBg,uFog); gl_FragColor=vec4(c,1.-pf*.10);}`;
/** 片边码：每格完全一样（一格走过又一格，号码不变） */
const codeTex = g => g.still('film.code', 2048, 256, x => {
  x.fillStyle = x.strokeStyle = '#fff'; const T = (s, X, Y, o = {}) => mono(x, s, X, Y, { size: 74, weight: 700, color: '#fff', track: .10, ...o });
  T('HB 5201', 90, 92); x.beginPath(); x.moveTo(690, 38); x.lineTo(736, 64); x.lineTo(690, 90); x.fill(); T('08', 770, 92); for (let i = 0; i < 26; i++) { const w = [6, 14, 6, 6, 20, 6, 14][i % 7]; x.fillRect(1090 + i * 22, 34, w, 60); } T('08A', 1790, 92);
  T('SAFETY', 1240, 220, { a: .9 }); T('08', 90, 220); x.beginPath(); x.moveTo(250, 166); x.lineTo(296, 192); x.lineTo(250, 218); x.fill(); for (let i = 0; i < 18; i++) x.fillRect(420 + i * 30, 164, [10, 18, 8][i % 3], 56); T('08', 1800, 220);
});
const BOKEH = `uniform sampler2D tA; uniform vec4 uB,uMu; void main(){vec4 s=vec4(0.);float j=h21(gl_FragCoord.xy)*6.28;for(int i=0;i<44;i++){float f=float(i)+.5;float a=f*2.39996+j*.35;vec2 p=P-uB.xy+vec2(cos(a),sin(a))*sqrt(f/44.)*uB.z;s+=texture(tA,vec2(p.x/1920.,1.-p.y/1080.));}s/=44.;o=vec4(s.rgb*uMu.rgb,s.a)*uB.w;}`;
class Films {
  constructor(g) {
    this.scene = new THREE.Scene(); this.S = {}; const N = 220, pos = [], idx = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= 8; j++) pos.push(i / N - .5, j / 8 - .5, 0); for (let i = 0; i < N; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j; idx.push(a, a + 9, a + 1, a + 1, a + 9, a + 10); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.geo.setIndex(idx); this.code = codeTex(g); this.lo = [g._rt(960, 540, { depthBuffer: true }), g._rt(480, 270, { depthBuffer: true }), g._rt(960, 540), g._rt(480, 270)]; this.fr = {};
  }
  strip(n) {
    if (this.S[n]) return this.S[n]; const v = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), f = (x = 0) => ({ value: x }), q = () => ({ value: new THREE.Vector4() });
    const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, transparent: true, depthWrite: true, uniforms: { uLen: f(16), uW: f(1), uCup: f(1), uO: v(), uDx: v(1), uDy: v(0, 1), uDz: v(0, 0, 1), uAx: v(1), uTw: q(), uBd: q(), uSw: q(), tF: { value: null }, tC: { value: this.code }, uOff: f(), uVel: f(), uAsp: f(2), uFog: f(), uDash: f(), uCode: f(1), uCam: v(), uTint: v(.3, .33, .35), uBg: v(.78, .80, .81), uFlat: f() } })); m.frustumCulled = false; this.scene.add(m); return this.S[n] = m;
  }
  /** 片基坐标系：yaw 右端向远处转，slant 右端向上抬 */
  axes(yaw, slant) { const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(slant), b = Math.sin(slant), r = (x, y, z) => new THREE.Vector3(x * a - y * b, x * b + y * a, z); return [r(c, 0, -s), r(0, 1, 0), r(s, 0, c)]; }
  set(n, q) {
    const m = this.strip(n), U = m.material.uniforms, [dx, dy, dz] = this.axes(q.yaw || 0, q.slant || 0); U.uDx.value.copy(dx); U.uDy.value.copy(dy); U.uDz.value.copy(dz); U.uW.value = q.w ?? 1; U.uLen.value = q.len ?? 16; U.uO.value.set(...(q.o || [0, 0, 0])); U.uCup.value = q.cup ?? 1; U.uOff.value = q.off ?? 0; U.uVel.value = Math.abs(q.vel || 0) < .002 ? 0 : q.vel; U.uAsp.value = q.asp ?? 2; U.uFog.value = q.fog ?? 0; U.uDash.value = q.dash ?? 0; U.uCode.value = q.code ?? 1;
    U.uTw.value.set(...(q.twist || [0, 0, 0, 0])); U.uBd.value.set(...(q.bend || [0, 1, 0, 0])); U.uSw.value.set(...(q.swirl || [0, 0]), 0, 0); if (q.axis) U.uAx.value.copy(q.axis); if (q.frame) U.tF.value = q.frame; if (q.tint) U.uTint.value.set(...q.tint); if (q.bg) U.uBg.value.set(...q.bg); return { dx, dy, dz };
  }
  bake(g, id, fn, w = 1536, h = 768) { if (this.fr[id]) return this.fr[id].texture; const rt = g._rt(w, h, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), s = g.cur, m = g.m; g.cur = rt; g.m = [1, 0, 0, 1080 / 960, 0, 0]; const ok = fn(); g.m = m; g.cur = s; if (ok === false) { rt.dispose(); return null; } rt.texture.isFrame = 1; g.r.setRenderTarget(null); this.fr[id] = rt; return rt.texture; }
  _go(g, cam, names, rt, flat) { for (const k in this.S) { const m = this.S[k], on = names.includes(k); m.visible = on; if (on) { m.material.uniforms.uFlat.value = flat ? 1 : 0; m.material.uniforms.uCam.value.copy(cam.position); m.renderOrder = names.indexOf(k); } } const r = g.r; r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(true, true, true); r.render(this.scene, cam); }
  draw(g, cam, names, q = {}) { const save = g.cur, S3 = g._stage(); this._go(g, cam, names, S3.main); g.cur = save; if (q.keep !== true) g.tex(S3.main.texture, q); return S3.main; }
  _blur(g, k, r, mul, q) { const s = g.cur; g.cur = this.lo[k + 2]; g.gen(BOKEH, { tA: this.lo[k].texture, uB: [0, 0, r, 1], uMu: [...mul, 1] }, 'none', 'film.bokeh'); g.cur = s; g.tex(this.lo[k + 2].texture, { x: 960 + (q.x || 0), y: 540 + (q.y || 0), a: q.a ?? 1 }); }
  soft(g, cam, names, { r = 16, mul = [1, 1, 1], ...q } = {}) { const s = g.cur; this._go(g, cam, names, this.lo[0]); g.cur = s; this._blur(g, 0, r, mul, q); }
  shadow(g, cam, names, { x = 40, y = 60, r = 46, a = .4, c = [0, 0, 0] } = {}) { const s = g.cur; this._go(g, cam, names, this.lo[1], 1); g.cur = s; this._blur(g, 1, r, c, { x, y, a }); }
}
export const films = g => g._films ||= new Films(g);
