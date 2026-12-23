/**
 * B9 踩拍顶近的高墙。两面竖直混凝土墙逐像素求交（不走三维场景），左墙上的「坏せない壁」是真凹进去的模板字（浮雕步进 + 内沿阴影）。
 * 单位米；相机在原点朝 +z，画面高对应 34°；她站在 z=3。左墙 x=XL−.819u, z=3−.574u（u 越大越靠近镜头），右墙 x=1.359−.8(z−3)。
 *   edgeX(xl)  左墙在她那个深度上的画面 x（她从这条线往左被吃掉）      cornerX(xl)  两墙相交的墙角 x
 *   walls(g,{xl,focus,to,zoom,blade:{a,b,k},lip,sweep:[5],glow:[5],hits:[[dt,k]…],key,cast})   focus/to/zoom：以基画面点 focus 为心放大 zoom 倍并落到 to；cast=0 不刻字
 *   air(g,{blade,lip,focus,to,zoom,k})  光刃穿过空气的那一层（叠在人物上面）
 *   slit(g,{x,y,ang,hw,red,amb})   读底图：全暗只留一道斜缝；red 0..1 整幅转暗血红
 *   conc9(g) → {al,pk}   近看用的清水混凝土贴图（B6 的背墙也用它）
 *   whipLine(g,t,at,{k})   纯黑里的一条暗血红线，at(t)=>{x,y,a,hw,len0,len1}，子帧累积成拖影
 */
import { hex, THREE } from '../core/gfx.js';
import { glyph } from '../core/type.js';
import { bake } from './mat.js';
const F = 1766, KR = .8, XR = 1.359;
/** [字, 起 u, 止 u, 字高 m]；底线统一在 v=-.5，「壁」最大 */
export const CAST = [['坏', 1.07, .71, .68], ['せ', .685, .475, .40], ['な', .46, .265, .39], ['い', .25, .085, .38], ['壁', .035, -.505, 1.0]];
// 与走廊同一套模板分格（1.5 m 见方、对拉螺栓孔），近看用：气孔更少更细，多了浇筑层与孔下水痕
const CC = `vec4 cc(vec2 u,out vec3 al){float big=pf(u,vec2(3.)),md=pf(u+.31,vec2(11.)),fi=pf(u+.7,vec2(120.)),gr=pf(u+.17,vec2(420.));vec2 q=abs(fract(u*2.+.5)-.5)/2.*3.;float e=min(q.x,q.y);float seam=S(.0058,.0020,e),lip=S(.026,.006,e)*(1.-seam);
 vec2 pid=floor(u*2.);float pt=h21(mod(pid,2.)+3.)-.5;vec2 b0=(fract(u*2.)-.5)/2.*3.,b=abs(b0)-vec2(.47);float bl=length(b);float hole=S(.0195,.0170,bl),cup=S(.031,.020,bl);
 float pin=0.;{vec2 c=floor(u*300.),f=fract(u*300.)-.5;float r=h21(mod(c,300.)+5.);pin=r>.9935?S(.44,.18,length(f+(h22(c)-.5)*.4)):0.;vec2 c2=floor(u*96.),f2=fract(u*96.)-.5;float r2=h21(mod(c2,96.)+15.);pin=max(pin,r2>.9972?S(.36,.18,length(f2*vec2(1.,1.25)+(h22(c2)-.5)*.5)):0.);}
 float lay=pf(u*vec2(1.,1.)+vec2(.4,.1),vec2(3.,26.));float st=pf(u+vec2(0.,.2),vec2(44.,2.));float streak=S(.50,.80,st)*S(.30,.72,pf(u+.05,vec2(4.,2.)));float lime=S(.58,.80,pf(u+.13,vec2(6.)));
 float ht=big*.30+md*.20+fi*.11+gr*.05+lay*.06-seam*.9-hole*1.7-cup*.28-pin*.55+lip*.12;float a=.30*(.66+.40*big+.34*md+.20*(fi-.5)+.10*(gr-.5)+.16*(lay-.5)+pt*.20);a*=1.-streak*.30;a+=lime*.040;a*=1.-seam*.66;a*=1.-hole*.86;a*=1.-pin*.50;
 al=a*mix(vec3(.94,.985,1.),vec3(1.,.985,.96),lime*.4+streak*.3);return vec4(ht,0.,0.,1.);}`;
/** 近看用的清水混凝土：al 反照率、pk.r 起伏；一张 = 3 m 见方，可平铺 */
export const conc9 = g => g._conc9 ||= { al: bake(g, 'sqA', 2048, 2048, CC + 'void main(){vec3 a;vec4 q=cc(vUv,a);o=vec4(a,1.);}', { seed: 1 }), pk: bake(g, 'sqP', 2048, 2048, CC + 'void main(){vec3 a;vec4 q=cc(vUv,a);o=q;}', { seed: 1 }) };
const BASE = -.5, U0 = 1.35, UW = 2.1, VH = 1.6, PPM = 975;
export const edgeX = xl => 960 + F * xl / 3;
export const cornerX = xl => { const a = (XR - xl) / (.819 + KR * .574); return 960 + F * (xl + .819 * a) / (3 + .574 * a); };
const maskTex = g => g.still('sq.mask', 2048, 1560, c => { c.fillStyle = '#fff'; for (const [ch, a, b, h] of CAST) { const w = (a - b) * PPM, H = h * PPM; c.save(); c.translate((U0 - (a + b) / 2) * PPM, (VH / 2 - BASE - h / 2) * PPM); glyph(c, ch, H * 1.04, { weight: 900, sx: w / H / .98 }); c.restore(); } });
export const prepare = g => { maskTex(g); conc9(g); };
const HEADS = `uniform vec4 uF,uG,uB; uniform vec2 uLp; vec2 base(){return uF.xy+(P-uG.xy)/uF.z;} float band(vec2 q,float s){float v=dot(q-uLp,vec2(.7944,.6074));return S(uB.x-s,uB.x+s,v)*S(uB.y+s,uB.y-s,v);}`;

export function walls(g, { xl, focus = [960, 540], to = focus, zoom = 1, blade, lip, sweep, glow, hits = [], key = 1, cast = 1 }) {
  const T = conc9(g), h = i => hits[i] ? [hits[i][0], hits[i][1], hits[i][2] ?? i * 3.7, 0] : [9, 0, 0, 0];
  g.gen(`uniform sampler2D tA,tK,tM; uniform vec4 uS0,uE0,uH0,uH1,uH2; uniform vec3 uS1; ${HEADS}
   float mk(vec2 w,float l){vec2 t=vec2((1.35-w.x)/2.1,(.8-w.y)/1.6);if(uS1.z<.5||t.x<0.||t.x>1.||t.y<0.||t.y>1.)return 0.;return textureLod(tM,t,l).a;}
   const float DP=.062; float G(vec2 w){return DP*S(.20,.80,mk(w,1.7));}
   int li(float u){return u>.6975?0:u>.4675?1:u>.2575?2:u>.060?3:4;}
   vec3 conc(vec2 u,float ld,out vec3 n){float e=1.6/2048.;float k=textureLod(tK,u,ld).r;n=normalize(vec3(k-textureLod(tK,u+vec2(e,0.),ld).r,k-textureLod(tK,u+vec2(0.,e),ld).r,.115));return textureLod(tA,u,ld).rgb;}
   float dust(vec2 q,float ds,float seam,vec4 h,float cx){if(h.x>1.6||h.y<=0.)return 0.;float en=h.y*exp(-h.x*2.1)*S(0.,.025,h.x);float w=34.+250.*pow(h.x,.55);float n=fbm(vec2(q.x*.0085+h.z,q.y*.0062+h.z-h.x*.5))*.62+fbm(vec2(q.x*.024-h.z,q.y*.019+h.x*.8))*.5;float a=exp(-ds*ds/(w*w))*S(.30,.78,n);float w2=22.+210.*pow(h.x,.62);float b=exp(-pow(max(seam,0.)/w2,2.))*S(-12.,2.,seam)*S(.36,.84,n);return (a*1.25+b)*en;}
   void main(){vec2 q=base(),d=(q-vec2(960.,540.))/1766.;float ul=(uF.w-3.*d.x)/(.819-.574*d.x),zl=3.-.574*ul;float dr=d.x+.8;float zr=dr>.02?3.759/dr:1e5;bool L=zl<zr&&zl>.1;float cx=uG.z;vec3 c;float z,ds;float bd=band(q,1.3);float gl=0.;float seamY=0.;
    if(L){z=zl;vec2 w=vec2(ul,-d.y*zl);vec3 V=vec3(-.819*d.x-.574,-d.y,.574*d.x-.819);vec2 sl=V.xy/(-V.z);float hd=0.;vec2 p=w;vec3 gn=vec3(0.,0.,1.);
      float near=mk(w,5.);if(near>.002||mk(w+sl*DP,4.)>.002){float pv=0.;for(int i=1;i<=22;i++){float s=DP*float(i)/22.;vec2 pp=w+sl*s;float gg=G(pp);if(gg<=s){float a=pv,b=s;for(int j=0;j<4;j++){float m=(a+b)*.5;if(G(w+sl*m)<=m)b=m;else a=m;}hd=b;break;}pv=s;hd=s;}p=w+sl*hd;float e=.0042;gn=normalize(vec3(G(p+vec2(e,0.))-G(p-vec2(e,0.)),G(p+vec2(0.,e))-G(p-vec2(0.,e)),2.*e));}
      float ld=max(0.,log2(683.*z/(1766.*uF.z)));vec3 mn;vec3 al=conc(p/3.+vec2(-.2317,-.20),ld,mn);vec3 n=normalize(gn+vec3(mn.xy*1.0,0.));vec3 Ld=normalize(vec3(.52,.62,.58));
      float sh=1.;if(hd>.002){float bl=0.;for(int j=1;j<=18;j++){float s=hd*float(j)/18.5;vec2 pp=p+Ld.xy/Ld.z*s;bl=max(bl,(hd-s-DP*S(.12,.88,mk(pp,2.6)))/DP*2.6);}sh=1.-.95*S(0.,1.,sat(bl));}
      float df=max(dot(n,Ld),0.);float top=S(-.95,.85,w.y);float ky=mix(.13,1.26,pow(top,1.25))*mix(1.12,.62,S(.1,1.35,w.x))*uG.w;float ao=hd>.002?mix(1.,.52,sat(hd/DP)):1.;
      vec3 Lb=normalize(vec3(-.25,.78,.58));c=al*(vec3(.050,.066,.076)*ao+vec3(.88,.97,1.)*ky*df*sh*1.12);c+=al*vec3(.90,1.,1.05)*bd*uB.z*(max(dot(n,Lb),0.)*2.35+.06)*mix(.42,1.25,top)*(hd>.002?mix(1.,.30,sat(hd/DP)):1.);
      // 倒角受光：右下内沿一线亮
      float ed=mk(w,1.)-mk(w+vec2(-.0065,.0065),1.);c+=al*vec3(.9,1.,1.05)*max(-ed,0.)*(1.05+1.2*bd)*uG.w;c*=1.-.45*max(ed,0.);
      // 唱到的字：光从字头扫到字尾，凹槽里亮起、留余亮
      int k=li(w.x);float sw=k==0?uS0.x:k==1?uS0.y:k==2?uS0.z:k==3?uS0.w:uS1.x;float gw=k==0?uE0.x:k==1?uE0.y:k==2?uE0.z:k==3?uE0.w:uS1.y;float tp=k==0?.18:k==1?-.10:k==2?-.11:k==3?-.12:.50;
      if(gw>0.){float r=(tp-p.y)/(tp+.5);float on=S(sw+.03,sw-.10,r);float hot=exp(-pow((r-sw+.02)/.075,2.))*step(sw,1.18);float in1=S(.15,.9,hd/DP);float side=1.-gn.z;vec3 em=vec3(.74,.94,1.);gl=in1*(on*gw+hot*1.5);float cut=1.-.55*bd;c+=em*cut*(al*2.5*gl*(.80+.55*side)*mix(.80,1.12,al.g*3.4)+vec3(.26)*in1*hot+vec3(.085)*in1*on*gw);float ha=mk(w,5.6)*(1.-in1);c+=al*em*ha*(on*gw*.95+hot*1.2);}
      seamY=(.60-w.y)*1766./z;}
    else{z=zr;vec2 w=vec2((z-3.)*1.2806,-d.y*z);float ld=max(0.,log2(683.*z/(1766.*uF.z)));vec3 mn;vec3 al=conc(w/3.+vec2(.317,-.20),ld,mn);vec3 n=normalize(vec3(mn.xy,mn.z));vec3 Ld=normalize(vec3(.30,.74,.52));float df=max(dot(n,Ld),0.);float top=S(-.95,.80,w.y);
      c=al*(vec3(.046,.060,.070)+vec3(.86,.96,1.)*mix(.10,1.10,pow(top,1.2))*df*1.02*uG.w*mix(1.,.62,S(1450.,1920.,q.x)));c+=al*vec3(.90,1.,1.05)*bd*uB.z*(max(dot(n,normalize(vec3(.1,.8,.56))),0.)*2.2+.06)*mix(.42,1.25,top);seamY=(.60-w.y)*1766./z;}
    ds=q.x-cx;
    // 墙角：越往里越暗，正中一道黑缝
    c*=1.-.80*exp(-abs(ds)/62.)-.16*exp(-abs(ds)/220.);c*=1.-S(5.5,2.4,abs(ds)*uF.z);
    c=pow(max(c,0.),vec3(.4545));c=(c-.5)*1.10+.472;c=max(c,0.);
    float du=dust(q,ds,seamY,uH0,cx)+dust(q,ds,seamY,uH1,cx)+dust(q,ds,seamY,uH2,cx);c=mix(c,vec3(.47,.535,.57)*(.46+.72*S(900.,150.,q.y)+.8*bd),sat(du)*.86);
    o=vec4(c,1.);}`, { tA: T.al, tK: T.pk, tM: maskTex(g), uF: [focus[0], focus[1], zoom, xl], uG: [to[0], to[1], cornerX(xl), key], uB: [blade.a, blade.b, blade.k ?? 1, 0], uLp: lip, uS0: sweep.slice(0, 4), uE0: glow.slice(0, 4), uS1: [sweep[4], glow[4], cast], uH0: h(0), uH1: h(1), uH2: h(2) }, 'none', 'sq.walls');
}

export function air(g, { blade, lip, focus = [960, 540], to = focus, zoom = 1, k = 1 }) {
  if (k <= 0) return;
  g.gen(`${HEADS} void main(){vec2 q=base();float v=dot(q-uLp,vec2(.7944,.6074)),s=dot(q-uLp,vec2(-.6074,.7944));float w=max(uB.y-uB.x,1.);float n=fbm(vec2(s*.0016-uT*.05,v*.011+3.))*.75+vn(vec2(s*.004,v*.05))*.25;float f=S(900.,-560.,s);float b=band(q,1.6);float rim=exp(-pow((v-uB.x)/2.2,2.))+exp(-pow((v-uB.y)/2.2,2.));float halo=exp(-pow(max(max(uB.x-v,v-uB.y),0.)/90.,1.2))*(1.-b);vec3 c=vec3(.72,.93,1.)*(b*(.075+.20*n)*(.25+1.1*f)+rim*.10*f+halo*.050*f)*uB.z;o=vec4(c*uG.w,0.);}`,
    { uF: [focus[0], focus[1], zoom, 0], uG: [to[0], to[1], 0, k], uB: [blade.a, blade.b, blade.k ?? 1, 0], uLp: lip }, 'add', 'sq.air');
}

export function slit(g, { x, y, ang, hw, red = 0, amb = .035, gain = 1 }) {
  g.pass(`uniform vec4 uA,uK; void main(){vec2 q=P-uA.xy;vec2 u=vec2(cos(uA.z),sin(uA.z));float v=dot(q,vec2(-u.y,u.x)),s=dot(q,u);float h=uA.w;float in1=S(1.4,-1.4,abs(v)-h);float e=max(abs(v)-h,0.);vec3 b=src(P).rgb;b*=mix(1.10,.70,S(60.,980.,abs(s+40.)));float l=luma(b);
    vec3 cold=b*(1.02+.40*uK.z)+vec3(.55,.72,.78)*.026;vec3 rd=mix(vec3(.085,.004,.013),vec3(.86,.075,.155),pow(sat(l*1.34),1.30))+vec3(1.,.42,.46)*pow(sat((l-.70)/.4),2.)*.35;vec3 lit=mix(cold,rd,uK.x);
    vec3 dk=mix(b*uK.y*vec3(.85,1.,1.08),vec3(l*uK.y*1.9+.030,l*uK.y*.10+.0010,l*uK.y*.18+.0035),uK.x);dk+=mix(vec3(.55,.80,.88),vec3(.95,.06,.13),uK.x)*(exp(-e/7.)*.060+exp(-e/60.)*.030);
    vec3 c=mix(dk,lit,in1);c+=mix(vec3(.7,.92,1.),vec3(1.,.10,.18),uK.x)*exp(-pow((abs(v)-h+1.5)/1.5,2.))*.22;o=vec4(c,1.);}`, { uA: [x, y, ang, hw], uK: [red, amb, gain, 0] }, 'sq.slit');
}

export function whipLine(g, t, at, { k = 1, c = '#a3142a', shutter = 1 / 60 } = {}) {
  const N = 20, A = [], B = []; for (let i = 0; i < N; i++) { const q = at(t - shutter * (.5 - (i + .5) / N)); A.push(new THREE.Vector4(q.x, q.y, Math.cos(q.a), Math.sin(q.a))); B.push(new THREE.Vector4(q.hw, q.len0, q.len1, 0)); }
  const p0 = at(t - shutter / 2), p1 = at(t + shutter / 2), mv = Math.abs(p1.a - p0.a), dc = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  g.gen(`uniform vec4 uA[${N}],uB[${N}],uK; uniform vec3 uC; void main(){float a=0.;for(int i=0;i<${N};i++){vec2 q=P-uA[i].xy;float v=abs(dot(q,vec2(-uA[i].w,uA[i].z))),s=abs(dot(q,uA[i].zw));float en=S(uB[i].z,uB[i].y,s),h=uB[i].x+(s*uK.z+uK.w)*.62,sf=.7+(s*uK.z+uK.w)*.75;a+=S(h+sf,h-sf,v)*en*min(1.,(uB[i].x+.35)/h);}a/=float(${N});float g1=1.-exp(-a*uK.y);vec3 c=uC*mix(1.,.82+.34*g1,uK.y>2.?1.:0.)*(uK.y>2.?g1:sat(a))*uK.x;o=vec4(c,0.);}`,
    { uA: A, uB: B, uK: [k, 1 + Math.min(16, mv * 90), mv / N, dc / N], uC: hex(c) }, 'add', 'sq.whip');
}
