/**
 * 亮度阶梯门框（L19）：八级「门」沿开场走廊的一点透视一层层落向真正的门位，最里一层与 L20 走廊里那扇门的投影完全重合。
 *   import { GATES, ladder, WIDE } from '../kit/ladder.js';
 * WIDE()               开场长廊最广一档机位（A3 / L20 开镜 / L23 同一台）
 * GATES()              八级门框的画面矩形 [x0,y0,x1,y1]（0 级为整幅；1..7 级由大到小；7 级 = 门面）
 * ladder(g,{ beats:[8 个落位时刻], z 整幅推近倍率, spill 0..1 最内白光外溢 })      画到当前层（不透明）；返回当前级别 n 与它的矩形
 */
import { chunk4 } from './fx.js';
import { makeCam, project } from '../core/stage3d.js';
import { DOOR } from './corridor.js';
import { clamp, E, idx, kick } from '../core/time.js';

const D7 = 19 - .125, RT = .711;
export const WIDE = (tz = 0) => makeCam([0, 1.55, 19 - tz], [0, 1.8, 0], 62);
let R;
export const GATES = () => R ||= (() => { const cam = WIDE(), out = [[-420, -300, 2340, 1420]]; for (let k = 1; k <= 7; k++) { const z = 19 - D7 * Math.pow(RT, 7 - k), a = project(cam, [-DOOR.w / 2, DOOR.h, z]), b = project(cam, [DOOR.w / 2, 0, z]); out.push([a[0], a[1], b[0], b[1]]); } return out; })();
/** 门心（画面推近的锚点） */
export const DOORC = () => { const r = GATES()[7]; return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; };

const FRAG = `uniform vec4 uGr[8]; uniform vec4 uGl[2]; uniform vec4 uGk,uGc;
const vec3 K[8]=vec3[8](vec3(.0065,.0075,.009),vec3(.120,.009,.021),vec3(.270,.014,.033),vec3(.50,.024,.056),vec3(.93,.064,.155),vec3(.80,.83,.85),vec3(1.22,1.25,1.27),vec3(2.4,2.36,2.34));
vec4 rc(int i){vec4 r=uGr[i];float s=i<4?uGl[0][i]:uGl[1][i-4];vec2 c=(r.xy+r.zw)*.5;return vec4(c+(r.xy-c)*s,c+(r.zw-c)*s);}
float ld(int i){return i<4?uGl[0][i]:uGl[1][i-4];}
float ins(vec2 p,vec4 r){return min(min(p.x-r.x,r.z-p.x),min(p.y-r.y,r.w-p.y));}
void main(){vec2 p=(P-uGc.xy)/uGk.x+uGc.xy;float px=1./uGk.x;int top=0;for(int i=1;i<8;i++){if(ld(i)>0.&&ins(p,rc(i))>0.)top=i;}
 vec4 a=rc(top);bool nx=top<7&&ld(top+1)>0.;float l7=ld(7)>0.?1.:0.;vec3 base=K[top],c;if(top==6)base=mix(base,vec3(.74,.60,.61),l7*(1.-.6*uGk.y));if(top==5)base=mix(base,vec3(.60,.50,.51),l7*(1.-.6*uGk.y));float w=a.z-a.x,h=a.w-a.y;float e=ins(p,a);
 if(nx){vec4 b=rc(top+1);float sl=(p.x-a.x)/max(b.x-a.x,.01),sr=(a.z-p.x)/max(a.z-b.z,.01),st=(p.y-a.y)/max(b.y-a.y,.01),sb=(a.w-p.y)/max(a.w-b.w,.01);float s=sat(min(min(sl,sr),min(st,sb)));sl=max(sl,0.);sr=max(sr,0.);st=max(st,0.);sb=max(sb,0.);s=min(min(sl,sr),min(st,sb));vec4 m=mix(a,b,s);
  bool ver=s==sl||s==sr;float v=ver?(p.y-m.y)/(m.w-m.y):(p.x-m.x)/(m.z-m.x);float dep=1./mix(1.,1.4065,s);
  float f=s==sb?1.32:s==st?.58:s==sl?.84:.94;vec3 inr=min(K[top+1],vec3(1.3));if(top<5)inr*=vec3(1.07,.93,.90);if(top>3)inr*=mix(1.,.30,l7*(1.-uGk.y));float nl=pow(s,1.8);
  float tx=fbm(vec2(v*7.+float(top)*5.3,dep*26.));float fine=vn(vec2(v*240.,dep*900.))*.5+vn(vec2(v*60.,dep*1400.))*.5;
  c=base*f*(.70+.42*nl)*(.76+.48*tx)*(.92+.16*fine)+inr*(nl*.30+pow(s,7.)*.30)*(s==sb?1.4:s==st?.55:1.)*(.8+.4*tx);
  float jn=S(px*1.6,px*.3,min(abs(fract(v*2.+.5)-.5)/2.*(ver?h:w)*mix(1.,.711,s),1e3));c*=1.-.42*jn*(ver?1.:.0);
  float cr=min(abs(sl-sb),min(abs(sr-sb),min(abs(sl-st),abs(sr-st))));c*=1.-.45*exp(-cr*22.);
  if(s==sb)c+=inr*exp(-pow((v-.5)*3.6,2.))*(.10+.32*s)*.8;if(top==0){int hi=1;for(int i=1;i<8;i++)if(ld(i)>0.)hi=i;vec3 lt=min(K[hi],vec3(1.1));float fl=s==sb?1.:s==st?.16:.34;c+=lt*fl*pow(s,1.6)*(.05+.030*float(hi))*(.55+.9*tx)*(.8+.4*fine);}}
 else{float yy=(p.y-a.y)/h;float g0=fbm(p*.006+float(top)*3.);c=base*(top>5?1.:mix(1.12,.80,yy)*(.90+.22*g0));c*=1.+uGk.z*(top<5?1.5:.25);}
 float rw=max(2.*px,w*.013);float rim=S(rw,rw-px*1.4,e)*step(1.,float(top));float hl=S(px*2.,px*.5,abs(e-rw));float ed=S(px*2.6,px*.8,e)*step(1.,float(top));
 vec3 rmc=top<4?base*2.2+vec3(.05,.004,.008):top<5?vec3(1.,.20,.28):vec3(1.25);c=mix(c,rmc,rim*.72);c+=(top<5?vec3(.80,.10,.16)*(.25+.2*float(top)):vec3(.6))*hl*step(1.,float(top))*.55;c=mix(c,vec3(.0),ed*(top<6?.45:0.));
 // 亮层把光泼到外面几圈墙上：猩红 → 灰白 → 纯白
 for(int j=4;j<8;j++){if(ld(j)<=0.||j<=top)continue;vec4 r=rc(j);vec2 q=max(max(r.xy-p,p-r.zw),0.);float d=length(q);float rw2=r.z-r.x;float k=j==4?.24:j==5?.34*(1.-.6*l7):j==6?.60*(1.-.72*l7*(1.-uGk.y)):mix(.30,1.05,uGk.y);vec3 lc=j==4?vec3(1.,.05,.13):j==5?vec3(1.02,.92,.91):j==6?vec3(1.05,1.07,1.1):vec3(1.12,1.04,1.04);
  c+=lc*k*(exp(-d/(rw2*.22))*.55+exp(-d/(rw2*.95))*.32*(j>5?1.35:1.)+(j>5?exp(-d/560.)*(j==7?.42:.17):0.));}
 if(ld(7)>0.){vec4 r=rc(7);float i7=ins(p,r);vec2 q=max(max(r.xy-p,p-r.zw),0.);float d=length(q);vec2 cc=(r.xy+r.zw)*.5,dd=p-cc;float R0=length(dd);vec2 un=dd/max(R0,1.);
  float ln=S(5.4,3.6,abs(i7+2.2));c=mix(c,vec3(1.35,.05,.13),ln*step(top<7?0.:-1.,0.)*(1.-S(0.,1.,uGk.y)*.35));c+=vec3(1.,.05,.12)*exp(-d/13.)*1.0*step(.01,d)+vec3(1.,.10,.16)*exp(-d/90.)*.30*step(.01,d);
  float ry=pow(vn(un*8.+2.),6.)*3.+pow(vn(un*27.+5.),8.)*3.2;c+=vec3(1.25,1.1,1.1)*ry*exp(-R0/(120.+520.*uGk.y))*S(40.,130.,R0)*(.10+.95*uGk.y);c+=vec3(1.3,1.22,1.22)*uGk.y*(exp(-d/(40.+250.*uGk.y))*.9+.10*uGk.y);}
 o=vec4(c,1.);}`;

export function ladder(g, { beats, z = 1, spill = 0 } = {}) {
  const t = g.t, n = idx(t, beats), G = GATES(), C = DOORC(), L = beats.map((b, i) => t < b ? 0 : i ? 1 + .46 * (1 - E.outExpo(clamp((t - b) / .10))) : 1);
  g.gen(FRAG, { uGr: chunk4(G.flat()), uGl: chunk4(L), uGk: [z, spill, kick(t, beats[n], .12, 1.6), 0], uGc: [...C, 0, 0] }, 'none', 'ladder');
  return { n, r: G[Math.max(0, n)], C };
}
