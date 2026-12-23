// 浓烟（死水段共用）。先把「厚度场」画进一张半分辨率贴图，主画面再按受光方向做起伏与自阴影；图纸、字缘读同一张贴图，烟到哪里就糊到哪里。
//   const mk = murk(g);
//   mk.field({ t, level, slope, puffs:[{x,y,r,k}], white:[k,gx,gy], hole:{x,y,rx,ry} });   // 每帧一次
//   mk.lit({ w:[远,中,近,白], light:[x,y], c0, c1, beam:{x,y,ang,half,k}, amb, a });          // 可多次，插在人物前后
//   MK 片段 + u:{tD:mk.tex} 让别的图层读厚度：mk(p) → vec4(远雾, 中景烟幕, 近景烟丝, 开合白烟)，用 1.-exp(-k*厚度) 换成遮挡
import { hex } from '../core/gfx.js';
import { chunk4 } from './fx.js';
export const MK = 'uniform sampler2D tD; vec4 mk(vec2 p){p=clamp(p,vec2(1.),vec2(1919.,1079.));return textureLod(tD,vec2(p.x/1920.,1.-p.y/1080.),0.);}';
const col = c => typeof c === 'string' ? hex(c) : c;
const FIELD = `uniform vec4 uA,uW,uH; uniform vec4 uPf[8];
void main(){vec2 p=P; float t=uA.x; vec2 q=p*vec2(.00270,.00205);
 vec2 w=vec2(fbm(q*1.2+vec2(0.,t*.30)),fbm(q*1.2+vec2(7.3,t*.26)))-.5;
 vec2 r=vec2(fbm(q*2.0+w*2.3+vec2(1.7,t*.62)),fbm(q*2.0+w*2.3+vec2(9.2,t*.56)))-.5;
 float n=fbm(q*1.5+r*1.55+vec2(0.,t*.50)), m=fbm(q*4.3+r*3.1+vec2(3.,t*1.35)); float f=(n*.78+m*.22-.5)*1.25+.5;
 float h=(p.y-128.)/824.; float cov=uA.y+(h-1.)*uA.z; float pf=0.;
 for(int i=0;i<8;i++){vec2 e=(p-uPf[i].xy)/uPf[i].z+w*.7+r*.75; pf=max(pf,uPf[i].w*S(1.12,.05,length(e)));}
 float mid=max(0.,f-(1.-max(cov,pf))*.90)*1.35;
 float far=max(0.,fbm(q*.8+w*1.3+vec2(4.,t*.14))-.33)*S(-.35,1.,h)*sat(uA.y+.4);
 vec2 z=vec2(p.x*.0020,p.y*.00075)+w*1.0; float nr=fbm(z*2.0+vec2(2.,t*.5)); float near=max(0.,nr+.10*(h-.5)-.53)*3.4;
 vec2 hh=(p-uH.xy)/uH.zw+w*.7; near*=S(.55,1.4,length(hh));
 float wc=uW.x+dot((p-vec2(960.,540.))/960.,uW.yz); float wh=max(0.,f-(1.-wc)*.90)*1.35+max(0.,wc-1.05)*.8;
 o=vec4(far,mid,near,wh);}`;
const LIT = `uniform vec4 uWt,uB,uK; uniform vec3 uL,uC0,uC1; ${MK}
float hh(vec2 p){return dot(mk(p),uWt);}
float bm(vec2 p){vec2 q=p-uB.xy;float a=atan(q.y,q.x);float s=S(1.,.45,abs((a-uB.z)/uB.w))*(.80+.20*vn(vec2(a*60.,3.)))*(.84+.16*vn(vec2(a*170.,9.)));return mix(1.,s,step(uB.w,50.))*exp(-length(q)*uL.z);}
void main(){vec2 p=P; float d=hh(p); float al=1.-exp(-d*uK.w); float j=h21(p); float tau=0.;
 for(int i=0;i<9;i++){float s=10.+(float(i)+j)*(float(i)+j)*5.2; tau+=hh(p+uL.xy*s);} tau/=9.;
 vec2 e=vec2(12.,0.),E=vec2(46.,0.); vec2 gr=vec2(hh(p+e.xy)-hh(p-e.xy),hh(p+e.yx)-hh(p-e.yx))*.8+vec2(hh(p+E.xy)-hh(p-E.xy),hh(p+E.yx)-hh(p-E.yx))*.9;
 float nl=dot(normalize(vec3(-gr*2.2,.62)),normalize(vec3(uL.xy,.55))); float df=pow(sat(nl*.6+.4),1.5);
 float sh=exp(-tau*uK.z); float up=hh(p+vec2(0.,-60.)); float ao=.40+.60*exp(-up*1.7); float B=bm(p); float thin=exp(-d*3.2);
 vec3 c=uC0+uC1*(uK.y*ao*(.45+.55*df)+uK.x*B*(sh*df*1.55+thin*.30)); c*=.95+.10*vn(p*.45); o=vec4(c*al,al);}`;
class Murk {
  constructor(g) { this.g = g; this.rt = g._rt(960, 540); this.tex = this.rt.texture; }
  field({ t = 0, level = .5, slope = .8, puffs = [], white = [-2, 0, 0], hole = null } = {}) {
    const a = []; for (let i = 0; i < 8; i++) { const q = puffs[i]; q ? a.push(q.x, q.y, Math.max(1, q.r), q.k ?? 1) : a.push(0, 0, 1, 0); }
    const g = this.g, s = g.cur; g.cur = this.rt; g.gen(FIELD, { uA: [t, level, slope, 0], uW: [white[0], white[1], white[2], 0], uH: hole ? [hole.x, hole.y, hole.rx, hole.ry] : [-9e3, 0, 1, 1], uPf: chunk4(a) }, 'none', 'mk.field'); g.cur = s;
  }
  /** abs 自阴影强度；dens 遮挡强度；amb 环境光；beam 省略 x 则为均匀受光 */
  lit({ w = [0, 1, 0, 0], light = [.72, -.69], c0 = '#060606', c1 = '#d8d8d8', beam = null, amb = .12, abs = 2.4, dens = 5, a = 1, blend = 'over', fall = .0004 } = {}) {
    const l = Math.hypot(...light); this.g.gen(LIT, { tD: this.tex, uWt: w, uB: beam && beam.x != null ? [beam.x, beam.y, beam.ang, beam.half] : [0, 0, 0, 99], uK: [beam ? beam.k ?? 1 : 0, amb, abs, dens], uL: [light[0] / l, light[1] / l, beam && beam.x != null ? fall : 0], uC0: col(c0), uC1: col(c1) }, blend, 'mk.lit');
  }
}
export const murk = g => g._murk ||= new Murk(g);
