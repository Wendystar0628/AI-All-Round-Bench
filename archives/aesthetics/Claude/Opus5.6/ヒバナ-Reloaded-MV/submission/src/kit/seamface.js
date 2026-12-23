/**
 * 光缝扫脸（L13）：两张同构图立绘以画面中线对半拼合，中线是一道炽白光缝；光缝横扫全幅（出画缘再从对侧接回中线），扫过的列即时翻面。
 *   import { sweepAt, seamFace, seamLight, FLIP } from '../kit/seamface.js';
 *   const sw = sweepAt(t, [[t0, dir(+1 右 / -1 左), dur], …]);   // {n 已完成次数, on 扫动中, dir, p 已扫过的像素 0..1920, k, x 光缝画面 x, v 速度比}
 *   seamFace(g, sw, { a:'Q01', b:'Q02', pin, x, y, s });          // 底 + 两张脸（静止时左 a 右 b，每扫完一次左右对调）+ 被光缝照亮
 *   seamLight(g, sw, { k, res });                                 // 拖影与热浪（读底图）→ 光缝本体（白芯 / 暖白晕 / 猩红外沿）→ 中线暗余痕
 *   FLIP：GLSL 片段，给任意 g.tex/g.art 的 fx 用（u:{uS:sw.u}），得到 fp = 该列翻过奇数次则 1
 */
export function sweepAt(t, list) {
  let n = 0, s = { on: false, dir: 1, p: 0, k: 0, x: 960, v: 0 };
  for (const [t0, dir, dur] of list) { if (t < t0) break; const k = (t - t0) / dur; if (k >= 1) { n++; s = { on: false, dir, p: 0, k: 0, x: 960, v: 0, done: t - t0 - dur }; continue; } const pw = dur > .2 ? 1.75 : 1.15, p = 1920 * (1 - Math.pow(1 - k, pw)); let x = 960 + dir * p; if (x > 1920) x -= 1920; if (x < 0) x += 1920; s = { on: true, dir, p, k, x, v: Math.pow(1 - k, pw - 1), t0, dur }; }
  s.n = n; s.u = [s.on ? s.dir : 0, s.p, n % 2, s.x]; return s;
}
export const FLIP = 'float al_=uS.x>0.?(scr.x>=960.?scr.x-960.:scr.x+960.):(scr.x<960.?960.-scr.x:2880.-scr.x);float fp=uS.z;if(abs(uS.x)>.5&&al_<uS.y)fp=1.-fp;';
const LIT = `float dl=abs(scr.x-uS.w);dl=min(dl,abs(scr.x-uS.w+1920.)+200.);dl=min(dl,abs(scr.x-uS.w-1920.)+200.);float near_=exp(-dl/330.),hot_=exp(-dl/30.);`;
export function seamFace(g, sw, q) {
  const { a = 'Q01', b = 'Q02', k = 1 } = q, base = { pin: q.pin, x: q.x, y: q.y, s: q.s, sat: 0, sharp: .5 };
  g.gen(`uniform vec4 uS; uniform float uK; void main(){vec2 scr=P;${FLIP}${LIT} float q2=abs(step(960.,scr.x)-fp);float n=fbm(scr*.0034+4.)-.5,m=vn(scr*vec2(.08,.9))-.5;
   vec3 sm=vec3(.42,.475,.50)*(1.+n*.30+m*.07)*(.42+.85*near_);vec3 cr=vec3(.052,.066,.077)*(1.+n*.9+m*.16)*(.55+1.6*near_);cr*=1.-.20*step(.5,fract((scr.x+scr.y)/7.));vec3 c=mix(sm,cr,q2);c+=vec3(1.,.88,.84)*hot_*.22*uK;c*=mix(1.,.62,S(250.,1080.,scr.y)*.8);o=vec4(c,1.);}`, { uS: sw.u, uK: k }, 'none', 'sf.bg');
  const HAT = 'float hs=S(.46,.14,luma(c));';
  const light = `vec3 al0=c;c*=(.40+.62*near_);c+=al0*vec3(1.12,.96,.92)*hot_*.42*uK;c+=vec3(.70,.02,.06)*exp(-dl/58.)*.24*uK*(.25+al0.r);`;
  g.art(a, { ...base, con: 1.12, exp: 1.16, mul: [.95, 1.0, 1.03], fx: `${FLIP}${LIT}a*=1.-abs(step(960.,scr.x)-fp);${HAT}float hl=S(.36,.16,abs(fract((scr.x*.5+scr.y)/6.)-.5));c*=1.-hs*hl*.10;${light}`, u: { uS: sw.u, uK: k } });
  g.art(b, { ...base, con: 1.34, exp: .84, gam: 1.04, mul: [.86, .955, 1.04], fx: `${FLIP}${LIT}a*=abs(step(960.,scr.x)-fp);${HAT}float hl=S(.40,.14,abs(fract((scr.x*.62+scr.y)/5.)-.5));c*=1.-hs*hl*.38;${light}`, u: { uS: sw.u, uK: k } });
}
export function seamLight(g, sw, { k = 1, res = 0, w = 5, flare = 0 } = {}) {
  // 拖影（顺着来路往回抹）+ 贴缝处的热浪折射
  g.pass(`uniform vec4 uS,uK; void main(){vec2 p=P;float dx=p.x-uS.w;float d=abs(dx);float hz=exp(-d/64.)*uK.x;vec2 of=vec2((vn(vec2(p.y*.030-uT*3.4,uT*1.3+p.x*.02))-.5)*15.+(vn(vec2(p.y*.11-uT*7.,3.))-.5)*6.,(vn(vec2(p.x*.05,p.y*.02-uT*2.))-.5)*7.)*hz;vec3 c;
    float back=-uS.x*dx;if(abs(uS.x)>.5&&back>0.&&back<520.){float w=exp(-back/210.)*uK.y;vec3 s=vec3(0.);float j=h21(p+.5);for(int i=0;i<12;i++){float f=(float(i)+j)/12.;s+=src(p+vec2(uS.x*back*f*.96,0.)).rgb;}s/=12.;c=mix(src(p+of).rgb,s,sat(w*1.15));float st=vn(vec2(p.y*.21,uS.w*.01))*.55+vn(vec2(p.y*.9,3.))*.45;c+=vec3(1.,.95,.92)*pow(st,3.)*exp(-back/150.)*uK.y*.72+vec3(.9,.05,.12)*pow(vn(vec2(p.y*.35,9.)),7.)*exp(-back/300.)*uK.y*1.6;}
    else c=src(p+of).rgb;o=vec4(c,1.);}`, { uS: sw.u, uK: [k, sw.on ? .35 + .65 * sw.v : 0, 0, 0] }, 'sf.smear');
  g.gen(`uniform vec4 uS,uK; float ln(float x,float w){return exp(-pow(x/w,2.));} void main(){vec2 p=P;vec3 c=vec3(0.);float al=0.;for(int s=-1;s<=1;s++){float X=uS.w+float(s)*1920.;float dx=p.x-X;float d=abs(dx);if(d>620.)continue;
     float wb=(vn(vec2(p.y*.045,uT*.9))-.5)*3.2+(vn(vec2(p.y*.19-uT*2.,5.))-.5)*1.8;float hw=uK.y+wb*.55;float fl=.86+.28*vn(vec2(p.y*.012,uT*5.));
     float core=S(hw+1.1,hw-.8,d);float edge=ln(d-hw-3.2-wb*.4,1.5)+.55*ln(d-hw-9.5-wb*1.3,1.1)*step(.30,vn(vec2(p.y*.03,2.+uT*.2)));
     float h1=exp(-d/7.)*.62,h2=exp(-d/38.)*.17*fl,h3=exp(-d/210.)*.050*fl;c+=vec3(1.,.975,.95)*core*1.9+vec3(1.,.86,.80)*(h1+h2)+vec3(.98,.80,.78)*h3+vec3(1.,.04,.10)*(edge*1.5+exp(-d/24.)*.26);al=max(al,core);
     float dust=pow(vn(vec2(p.x*.42+sin(p.y*.02+uT*3.)*1.2,p.y*.21+uT*5.)),16.)*exp(-d/52.)*2.6;c+=vec3(1.,.50,.50)*dust;float an=exp(-abs(p.y-430.)/2.6)*exp(-d/uK.w)*uK.z;c+=vec3(1.,.93,.92)*an;}
    float rd=abs(p.x-960.);c+=(vec3(1.,.07,.12)*(ln(rd,1.7)*.85+exp(-rd/16.)*.20)*(.55+.6*vn(vec2(p.y*.05,uT*2.))))*uS.y*0.;
    o=vec4(c*uK.x,al*sat(uK.x));}`, { uS: sw.u, uK: [k, w, flare, 300] }, 'over', 'sf.seam');
  if (res > 0) g.gen('uniform float uK; void main(){float d=abs(P.x-960.);float n=.45+.75*vn(vec2(P.y*.045,uT*1.4));o=vec4(vec3(.92,.06,.11)*(exp(-pow(d/1.6,2.))*1.1+exp(-d/14.)*.22)*n*uK+vec3(.35,.01,.03)*exp(-d/60.)*.25*uK,0.);}', { uK: res }, 'add', 'sf.res');
}
