/**
 * 黑墙与光柱（L15 夹字成缝 → L16 劈成光柱）。两面纯黑混凝土巨墙夹着一片白热：L15 往中间压，L16 往两边劈开，同一对墙、同一条缝。
 *   import { naField, walls, column, GAP } from '../kit/press.js';
 *   naField(g,{ hg, rows:[6 个出字时刻], ero 0..1 蚀字, hot 0..1, drift })   白场 + 六排粗黑「na」，随 hg（半宽 px）横向压扁
 *   walls(g,{ hg, heat 0..1.5 烧边与掠光强度, flare 冲击亮度, thick .10 内侧面厚度比, relief 1 墙面肌理, jit 缝抖动 px })   两面墙（不透明），带猩红烧边、白热内侧面、被掠光刮亮的浇筑面
 *   slit(g,{ x, w, k, q })     只剩一线时的白热竖缝
 *   column(g,{ hg, k, top })   光柱内部：自上而下的强光、尘、丝
 */
import { THREE } from '../core/gfx.js';
import { glyph } from '../core/type.js';
import { texs } from './mat.js';
import { glyphW } from './glyph3d.js';

const EM = 300, PITCH = 180;                                   // 字号 / 行距（px）
const naTex = g => { const k = 'press.na', had = g.cached.get(k); if (had) return had; const wn = glyphW('n') * .92, wa = glyphW('a') * .92, per = (wn + wa - .05) * EM, N = 4, W = 2048, sc = W / (per * N), H = Math.round(PITCH * sc), t = g.still(k, W, H, c => { c.scale(sc, sc); c.fillStyle = '#fff'; for (let i = -1; i <= N; i++) { const x = i * per; for (const [ch, cx] of [['n', x + wn * EM / 2], ['a', x + (wn - .025 + wa / 2) * EM]]) { c.save(); c.translate(cx, PITCH / 2 - EM * .385 + EM * .283); glyph(c, ch, EM, { weight: 900, sx: .92 }); c.restore(); } } }); t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; t.per = per * N; t.one = per; return t; };

export function naField(g, { hg = 960, rows = [], ero = 0, hot = 0, drift = 0 }) {
  const tex = naTex(g), R = [0, 1, 2, 3, 4, 5].map(i => g.t - (rows[i] ?? -1e3)), k = Math.max(.002, hg / 960);
  g.gen(`uniform sampler2D tNa; uniform vec4 uK,uG; uniform vec3 uR0,uR1; void main(){vec2 p=P;float d=abs(p.x-960.);float e=(uK.x-d);vec3 bg=mix(vec3(1.62,1.60,1.60),vec3(1.62,1.22,1.20),uK.z*S(260.,0.,e)*.75);bg-=vec3(0.,.30,.30)*exp(-max(e,0.)/38.)*uK.z;
    float row=clamp(floor(p.y/180.),0.,5.),v=fract(p.y/180.);float dt=row<.5?uR0.x:row<1.5?uR0.y:row<2.5?uR0.z:row<3.5?uR1.x:row<4.5?uR1.y:uR1.z;float sg=mod(row,2.)<.5?1.:-1.;
    float fx=(p.x-960.)/uK.y+sg*(uG.z*26.+row*97.);float cell=floor(fx/uG.y);float cx=fract(fx/uG.y);float del=abs((cell+.5)*uG.y-sg*(uG.z*26.+row*97.))/960.*.10;float q=dt-del;if(q<-.05){o=vec4(bg,1.);return;}
    float wob=(vn(vec2(p.y*.05,uT*3.))-.5)*uK.w*.012;vec2 u=vec2(fx/uG.x+wob,v);float a=textureLod(tNa,u,0.).a;if(uK.y<1.)a=texture(tNa,u,-1.).a;float b=textureLod(tNa,u,3.6).a;float b2=textureLod(tNa,u,2.4).a;
    float n=fbm(vec2(fx*.021,p.y*.024+row*5.));float th=mix(.02,1.02,uK.w)+(n-.5)*.5*uK.w;float core=a*S(th-.05,th+.07,b*.75+b2*.25);float ring=a*S(th-.05,th+.03,b*.75+b2*.25)*S(th+.30,th+.04,b*.75+b2*.25)*S(.03,.25,uK.w);
    vec3 ink=vec3(.022,.024,.028);if(q<.034){float bx=step(.012,cx)*step(cx,.988)*step(.03,v)*step(v,.97);core=q<0.?0.:bx*(1.-a);ring=0.;}
    float fr=0.;if(q<.30){float z=q<0.?1.+(-q)*3.:1.;vec2 c=(vec2(cx,v)-.5)*vec2(uG.y*uK.y,180.);vec2 h=vec2(uG.y*uK.y*.488,87.)*z;vec2 dd=abs(c)-h;float ed=max(dd.x,dd.y);float ln=S(2.2,1.,abs(ed))*step(max(dd.x,dd.y),2.);float m=S(.0,.22,q);ln*=mix(1.,step(h.x*(1.-.24),abs(c.x))*step(h.y*(1.-.34),abs(c.y)),step(.02,q));fr=ln*(1.-m*m);}
    vec3 col=mix(bg,ink,core);col=mix(col,vec3(1.05,.05,.11),ring*(.75+.25*uK.z));col=mix(col,ink,fr*.9);o=vec4(col,1.);}`,
    { tNa: tex, uK: [hg, k, hot, ero], uG: [tex.per, tex.one, drift, 0], uR0: R.slice(0, 3), uR1: R.slice(3) }, 'none', 'press.na');
}

export function walls(g, { hg, heat = 1, flare = 0, thick = .10, relief = 1, jit = 0, clean = 0 }) {
  const T = texs(g).concrete;
  g.gen(`uniform sampler2D tPk; uniform vec4 uK,uH; float ht(vec2 u){return texture(tPk,u).r;} void main(){vec2 p=P;float s=p.x<960.?-1.:1.;float x=abs(p.x-960.-uH.z);float xf=uK.x,xb=uK.x*(1.-uK.w);
    float jag=(vn(vec2(p.y*.035,s*3.))-.5)*2.2+(vn(vec2(p.y*.16,s*7.))-.5)*1.6;xf+=jag*min(1.,uK.x*.05);float aa=S(xb-.7,xb+.7,x);if(aa<=0.){o=vec4(0.);return;}
    vec3 c;float d=x-xf;if(d<0.){float v=1.-sat((x-xb)/max(xf-xb,.5));vec2 u=vec2(v*.10+s*.3,p.y/900.);float r=ht(u*vec2(3.,1.));float g1=.55+.9*vn(vec2(v*3.,p.y*.05))*.6+.5*vn(vec2(v*9.,p.y*.4))*.5;c=mix(vec3(.36,.012,.035),vec3(1.10,.20,.22),S(.05,.55,v));c=mix(c,vec3(1.60,1.32,1.28),S(.45,1.,v));c*=mix(.62+.6*g1*r*1.6,1.,S(.6,1.,v))*(.65+.5*uK.y);}
    else{vec2 u=vec2(s*(p.x-960.)/760.+s*.21,p.y/760.);float e=.0022;float h0=ht(u),hx=ht(u+vec2(e,0.)),hy=ht(u+vec2(0.,e*.6));float gz=(hx-h0)*26.;float rf=sat(.34+gz*uH.x)*(.65+.7*h0);
      float fm=abs(fract((p.y+40.)/360.)-.5)*360.;float ln=S(2.4,.6,abs(fm-1.));float hi=S(3.6,1.2,abs(fm-4.2));vec2 tq=vec2(mod(d+30.,300.)-150.,mod(p.y+40.,360.)-180.);float tr=length(tq);float hole=S(11.,9.5,tr);float lip=S(2.2,.4,abs(tr-11.))*step(0.,-tq.x);
      float L=exp(-d/64.)*1.0+exp(-d/250.)*.26*(1.+uK.z);L*=uK.y*(1.+1.6*uK.z);vec3 lit=mix(vec3(.86,.035,.085),vec3(1.15,.42,.42),exp(-d/18.));c=vec3(.0055,.0062,.0072);c+=lit*L*rf*(1.-ln*.8)*(1.-hole*.92)*.62*uH.w;c+=lit*L*(hi*.35+lip*.6)*uH.w;c+=vec3(1.,.05,.10)*exp(-d/15.)*.30*uK.y;}
    float ed=exp(-pow((d-.4)/1.9,2.));float ed2=exp(-abs(d)/6.);c+=vec3(1.5,.92,.90)*ed*(.55+.75*uK.y)*(1.+uK.z)+vec3(1.,.05,.11)*ed2*.75*(uK.y+uK.z*1.4);
    o=vec4(c*aa,aa);}`, { tPk: T.pk, uK: [Math.max(.01, hg), heat, flare, thick], uH: [relief, 0, jit, 1 - clean] }, 'over', 'press.walls');
}

export function slit(g, { x = 960, w = 3, k = 1, q = 0 }) {
  if (k <= 0) return;
  g.gen(`uniform vec4 uS; uniform float uJq; void main(){float wob=(vn(vec2(P.y*.02,uT*9.))-.5)*uJq*7.+(vn(vec2(P.y*.11,uT*17.))-.5)*uJq*5.;float d=abs(P.x-uS.x-wob);float w=uS.y*(.75+.5*vn(vec2(P.y*.013,uT*3.)));float core=S(w+1.,w-.6,d);float n=.8+.4*vn(vec2(P.y*.01,uT*4.));vec3 c=vec3(1.,.97,.95)*core*2.6+vec3(1.,.70,.68)*exp(-d/(5.+w))*.8+vec3(1.,.05,.11)*(exp(-pow((d-w-4.)/2.2,2.))*1.1+exp(-d/20.)*.55+exp(-d/110.)*.13*n);o=vec4(c*uS.z,core*sat(uS.z));}`, { uS: [x, w, k, 0], uJq: q }, 'over', 'press.slit');
}

export function column(g, { hg, k = 1, top = 1, cx = 960 }) {
  g.gen(`uniform vec4 uK; void main(){vec2 p=P;float d=abs(p.x-uK.w)/uK.x;float y=p.y/1080.;float n=fbm(vec2(p.x*.0055,p.y*.0012)+vec2(0.,-uT*.10));float st=vn(vec2(p.x*.050,p.y*.0012-uT*.12))*.6+vn(vec2(p.x*.16,p.y*.0021-uT*.2))*.4;
    float beam=mix(1.,.36,S(.05,1.05,y*uK.z));float I=beam*(.86+.34*(st-.5)+.30*(n-.5));I*=mix(1.12,.74,S(.25,1.,d));I+=.42*exp(-pow(length(vec2((p.x-uK.w)/1.5,p.y+60.))/330.,2.));
    vec3 c=mix(vec3(.60,.66,.69),vec3(1.34,1.35,1.35),S(.30,1.02,I))*mix(.55,1.,S(.1,.6,I));c=mix(c,vec3(1.5,1.12,1.08),S(.82,1.,d)*.7);float du=pow(vn(p*.055+vec2(uT*.6,-uT*1.1)),17.);c+=vec3(1.)*du*1.6;c*=uK.y;o=vec4(c,1.);}`, { uK: [hg, k, top, cx] }, 'none', 'press.col');
}
