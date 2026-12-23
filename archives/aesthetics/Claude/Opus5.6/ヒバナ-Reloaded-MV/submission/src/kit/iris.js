/**
 * 机械光阑（A1–A2 / L4–L6 同一只；K8 用它的线稿版）。
 *   iris(g,{r 孔径px(0..470,<0 合死), phi 叶片附加转角, ring 外环转角, cx,cy,s 位置缩放, light 孔光强, tint 孔光颜色, active 当前光圈数下标, burst 炸开 0..1+, dim 金属明度, a})
 * 孔内透明（只有叶片落影），先画孔后的版面再叠它。APER 光圈档；apEdge(r,ang) 给出孔沿半径，供火花/光圈对位。
 */
import { TAU, clamp } from '../core/time.js';
import { hex } from '../core/gfx.js';
import { font, MONO, SERIF, arc } from '../core/type.js';
import { ticks } from './ui.js';
export const FN = ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16', '22'], APER = [455, 372, 302, 238, 186, 144, 116, 94, 78], NB = 9, RB = 760, PHI = r => (455 - r) / 455 * 1.2;
/** 孔沿在方向 ang（画面角度）的半径 */
export function apEdge(r, ang, phi = 0) { let m = 1e9; for (let i = 0; i < NB; i++) { const d = ang - (i / NB * TAU + PHI(r) + phi), q = RB - r, s = Math.sin(d) * q; m = Math.min(m, -q * Math.cos(d) + Math.sqrt(Math.max(0, RB * RB - s * s))); } return m; }
function marks(g) {
  return g.still('iris.marks', 1536, 1536, (c, w) => { // 1px = 1px；中心 768。R=白(刻线) ，机床雕刻效果由着色器给
    c.translate(w / 2, w / 2); c.strokeStyle = c.fillStyle = '#fff'; ticks(c, 0, 0, 546, { n: 180, major: 10, s: 9, l: 20, w: 1.6, inn: false }); ticks(c, 0, 0, 546, { n: 18, major: 1, l: 20, w: 3, inn: false });
    c.save(); FN.concat(FN).forEach((f, i) => { arc(c, f, 0, 0, 588, i / 18 * TAU - Math.PI / 2, { size: 30, fam: SERIF, weight: 900, track: .02, align: 'c' }); }); c.restore();
    for (let i = 0; i < 18; i++) arc(c, ['DEPTH OF FIELD', 'IRIS Nº 0262', 'f = 50 mm', 'APERTURE'][i % 4], 0, 0, 528, (i + .5) / 18 * TAU - Math.PI / 2, { size: 10.5, fam: MONO, track: .14, align: 'c' });
    c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, 515, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, 616, 0, TAU); c.stroke();
  }, false);
}
const FRAG = `uniform vec4 uC,uA,uB; uniform vec3 uTint; uniform sampler2D tMk; const float N=9.,RB=760.; const vec3 L1=normalize(vec3(-.62,-.70,.55)),L2=normalize(vec3(.85,.25,.42));
float an(vec2 T,vec3 L,vec3 V,float n){vec3 H=normalize(L+V);float d=dot(T,H.xy);return pow(max(1.-d*d,0.),n);}
vec3 metal(vec2 p,vec2 T,vec2 nr,float br,float base,float gl){vec3 V=normalize(vec3(-p/1500.,1.));float d1=max(dot(normalize(vec3(nr,1.)),L1),0.),d2=max(dot(normalize(vec3(nr,1.)),L2),0.);float s=an(T,normalize(L1+vec3(nr*1.4,0.)),V,gl)*.95+an(T,normalize(L2+vec3(nr*1.4,0.)),V,gl*.7)*.55;vec3 c=vec3(.86,.96,1.)*base*(.30+.55*d1+.25*d2);c+=vec3(.80,.93,1.)*s*base*1.9*br;return c*(.80+.40*br);}
void main(){ vec2 p=(P-uC.xy)/uC.z; float rh=length(p),th=atan(p.y,p.x); vec4 col=vec4(0.);
 float r=uA.x; float q=RB-r; float ph=(455.-r)/455.*1.2+uA.y; float D=TAU/N; float burst=uB.x;
 if(burst<=0.){
  // 孔内落影
  vec2 ps=p+vec2(9.,13.); float ds=1e5; float dh=1e5; for(int i=0;i<9;i++){float a=float(i)*D+ph;vec2 c=-q*vec2(cos(a),sin(a));ds=min(ds,RB-length(ps-c));dh=min(dh,RB-length(p-c));}
  float inh=S(-.8,.8,dh); col=vec4(0.,0.,0.,(.72*exp(-max(ds,0.)/15.)+.40*exp(-max(ds,0.)/60.))*inh);
  // 叶片：从 δ 最小（最底）到最大（最上）
  float best=-1.,bi=0.,under=0.; vec2 bc=vec2(0.);
  // 自上而下找第一片覆盖的叶片；未覆盖的上层叶片给它投影
  float sh=0.;bool hit=false;
  for(int j=0;j<9;j++){float dlt=PI*.62-float(j)*D;float i=floor((th-ph-dlt)/D+1.);float a=i*D+ph;float dl=th-a;if(dl<-PI*.75)continue;vec2 c=-q*vec2(cos(a),sin(a));float sd=length(p-c)-RB;if(!hit){if(sd>-.8){hit=true;best=sd;bi=i;bc=c;}else{float dd=length(p+vec2(5.,8.)-c)-RB;sh=max(sh,.80*exp(min(dd,0.)/10.)+.35*exp(min(dd,0.)/46.));}}else if(sd>0.)under=1.;}
  if(under>.5)col=vec4(.010,.012,.014,1.);
  if(hit){vec2 e=p-bc;float R=length(e);vec2 rd=e/R,T=vec2(-rd.y,rd.x);float a=bi*D+ph;vec2 u=vec2(cos(a),sin(a));float s=atan(dot(e,vec2(-u.y,u.x)),dot(e,u))*R;float id=mod(bi,N);
   float br=vn(vec2(s*.018+id*7.,R*1.5))*.55+vn(vec2(s*.05+id*3.,R*.52))*.45; vec2 nr=vec2(-u.y,u.x)*.20+u*.05; float base=.205+.035*sin(id*2.4); vec3 c=metal(p,T,nr,br,base,26.);
   c*=1.-.22*S(1.6,.4,abs(best-22.))+0.; c+=vec3(.8,.95,1.)*.10*S(1.6,.4,abs(best-23.6)); float sl=abs(best-64.);c*=1.-.10*S(12.,9.,sl);
   float bev=S(3.4,1.2,best); vec3 bc3=vec3(.84,.95,1.)*(.24+.95*pow(max(dot(-rd,normalize(L1.xy)),0.),2.)+.40*pow(max(dot(-rd,normalize(L2.xy)),0.),3.)); c=mix(c,bc3,bev); c+=vec3(.9,1.,1.)*.45*S(1.1,.2,abs(best-3.6));
   float edgeLight=exp(-best/34.)*exp(-max(rh-r,0.)/70.)*uA.w; c+=uTint*edgeLight*.75+uTint*bev*uA.w*exp(-max(rh-r,0.)/90.)*1.2; c*=1.-sat(sh); c*=1.-.45*S(420.,505.,rh); float al=S(-.8,.8,best); col=mix(col,vec4(c*uB.y,1.),al);}
 } else { // 炸开：每片单独平移、旋转、放大，自带外缘
  for(int j=0;j<9;j++){float i=float(j);float a=i*D+ph;vec2 u=vec2(cos(a),sin(a));float hh=h11(i+3.);float z=1.+burst*(.9+1.6*hh);vec2 o1=u*burst*(520.+700.*hh)+vec2(-u.y,u.x)*burst*260.*(hh-.3);vec2 pp=rot(burst*(1.6*(hh-.35)))*((p-o1)/z);vec2 c=-q*u;vec2 e=pp-c;float R=length(e);float sd=R-RB;float a2=atan(pp.y,pp.x)-a;a2=mod(a2+PI,TAU)-PI;float ob=min(505.-length(pp),min((a2+.55)*220.,(1.75-a2)*220.));float cv=min(sd,ob);if(cv>-1.){vec2 rd=e/R,T=vec2(-rd.y,rd.x);float s=a2*R;float br=vn(vec2(s*.018+i*7.,R*1.5))*.55+vn(vec2(s*.05+i*3.,R*.52))*.45;vec3 c3=metal(p,T,vec2(-u.y,u.x)*(.2+burst*.5)+u*.1,br,.22,18.);float bev=S(4.,1.4,cv);c3=mix(c3,vec3(.85,.96,1.)*.8,bev);c3+=uTint*exp(-length(p)/520.)*uA.w*(.25+bev*1.3);col=mix(col,vec4(c3*uB.y,1.),S(-1.,1.,cv*z));}}
 }
 // 车削环 500–640 / 滚花 648–748 / 机身
 float zr=1.+burst*1.5; vec2 pr=p/zr; rh=length(pr); th=atan(pr.y,pr.x);
 if(rh>498.){ float rr=uA.z; vec2 rd=pr/rh,T=vec2(-rd.y,rd.x); vec3 c; float al=S(498.,499.6,rh);
  if(rh<641.){ float br=vn(vec2(th*3.,rh*2.6))*.6+vn(vec2(th*9.,rh*.9))*.4; vec2 nr=vec2(0.); nr-=rd*.55*S(512.,500.,rh); nr+=rd*.6*S(630.,640.,rh); nr+=rd*.5*S(2.,0.,abs(rh-572.))*sign(rh-572.); c=metal(pr,T,nr,br,.23,40.); c*=1.-.35*S(4.,0.,abs(rh-572.));
   vec2 mp=rot(rr)*pr; vec2 uv=mp/1536.+.5; float m=texture(tMk,uv).a; float m2=texture(tMk,uv+rot(rr)*vec2(1.3,1.6)/1536.).a; float m3=texture(tMk,uv-rot(rr)*vec2(1.3,1.6)/1536.).a; c*=1.-.55*sat(m2-m*.4)*.8; c+=vec3(.7,.85,.9)*.16*sat(m3-m); float ma=atan(mp.y,mp.x)+PI*.5; float idn=floor(ma/(TAU/18.)+.5); idn=mod(idn,9.); float isA=step(abs(idn-uB.z),.1)*step(565.,rh)*step(rh,612.); vec3 ink=mix(vec3(.80,.87,.90),vec3(1.25,.09,.17),isA); c=mix(c,ink*(.75+.25*br),m*.92);
   float sa=mod(ma+PI/18.+TAU/36.*0.,TAU/6.)-TAU/12.; vec2 sp=vec2(sa*592.,rh-592.); float sr=length(sp); if(sr<19.){vec2 w=vec2(dot(rd,vec2(1.,0.)),0.);float cs=S(19.,17.4,sr);vec3 sc=vec3(.86,.96,1.)*(.10+.32*sat(.5-sp.y/36.+sp.x/60.));sc*=.8+.4*vn(vec2(sr*1.7,3.));vec2 hx=abs(sp);float hd=max(hx.x*.866+hx.y*.5,hx.y);sc=mix(sc,vec3(.012),S(8.6,7.6,hd));sc+=vec3(.5)*S(1.,.2,abs(hd-8.6))*step(sp.y,0.);sc*=1.-.7*S(1.8,.3,abs(sr-17.8));c=mix(c,sc,cs);} }
  else if(rh<648.){c=vec3(.010);} else if(rh<750.){ float u=(th+rr*1.)*700./15.5,v=rh/15.5; vec2 k=vec2(u+v,u-v); vec2 f=abs(fract(k)-.5)*2.; vec2 sg=sign(fract(k)-.5); vec2 g2=vec2(0.); float top=max(f.x,f.y); vec2 dn=f.x>f.y?vec2(sg.x,0.):vec2(0.,sg.y); vec2 nl=(T*(dn.x+dn.y)+rd*(dn.x-dn.y))*.62; float lam=max(dot(normalize(vec3(nl,1.)),L1),0.),sp=pow(max(dot(normalize(vec3(nl,1.)),normalize(L1+vec3(0.,0.,1.))),0.),22.); c=vec3(.85,.95,1.)*(.05+.16*lam*lam+sp*.38); c*=.5+.5*S(1.,.72,top); c*=S(648.,662.,rh)*S(750.,738.,rh)*.85+.15; }
  else { float br=vn(vec2(th*4.,rh*1.6)); c=metal(pr,T,vec2(0.),br,.070,12.); c*=.55+.45*S(750.,790.,rh); c*=1.-.8*S(1.6,.3,abs(rh-812.)); c+=vec3(.7,.9,1.)*.05*S(1.4,.2,abs(rh-814.)); }
  c+=uTint*uA.w*.05*exp(-(rh-500.)/90.); c*=1.-.62*S(560.,1040.,length(p)); float sh2=.55*exp(-max(rh-641.,0.)/9.)*step(641.,rh); c*=1.-sh2; col=mix(col,vec4(c*uB.y,1.),al);
  }
 o=col*uC.w; }`;
export function iris(g, { r = 300, phi = 0, ring = 0, cx = 960, cy = 540, s = 1, light = 1, tint = '#e8f6fa', active = 0, burst = 0, dim = 1, a = 1 } = {}) {
  const c = typeof tint === 'string' ? hex(tint) : tint; g.gen(FRAG, { uC: [cx, cy, s, a], uA: [r, phi, ring, light], uB: [burst, dim, active, 0], uTint: c, tMk: marks(g) }, 'over', 'kit.iris');
}
/** 光阑线稿（K8）：叶片刃线 + 外环刻线 */
export function irisLines(c, { r, phi = 0, cx = 960, cy = 540, col = '#dfe9ed', w = 1.5, rOut = 520, ring = 0, a = 1 }) {
  c.save(); c.translate(cx, cy); c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; const q = RB - r, ph = PHI(r) + phi, D = TAU / NB;
  for (let i = 0; i < NB; i++) { const al = i * D + ph; c.beginPath(); let on = false; for (let k = 0; k <= 60; k++) { const d = -D / 2 + (Math.PI * .62 + D / 2) * k / 60, rho = -q * Math.cos(d) + Math.sqrt(Math.max(0, RB * RB - (q * Math.sin(d)) ** 2)); if (rho > rOut) break; const x = Math.cos(al + d) * rho, y = Math.sin(al + d) * rho; on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; } c.stroke(); }
  c.beginPath(); c.arc(0, 0, rOut, 0, TAU); c.stroke(); ticks(c, 0, 0, rOut, { n: 180, major: 10, s: 8, l: 18, w: Math.max(1, w * .7), inn: false, a0: ring }); c.restore();
}
