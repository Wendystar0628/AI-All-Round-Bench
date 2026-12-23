/**
 * B8 走廊假笑的四件东西（全部画面坐标，纯函数）：
 *   guardWall(g,{ox,cut,open,hit})  正面看的深灰横拉丝金属护板墙：宽窄相间的竖缝、角部螺栓；cut={n:[x,y],d,f} 为硬斜影（n 侧受光）
 *   reel(g,{x,y,w,h,rot,cells,roll,vel,hot,a})  斜框老虎机转轮：cells 四格 M21 原图局部（插画像素矩形），roll 当前格（可为小数），vel 每帧滚动格数（竖向拖影）
 *   smile(g,{y,depth,w,k,dir,seed})  一道猩红宽笔触笑弧：中间粗、两头尖、比画面更宽；k 行笔进度，dir=1 左→右；smileAt(o,u) 取弧上的点与切角
 *   post(g,x0,x1,{soft0,soft1})  前景纯黑垂直门柱（擦屏用）
 */
import { getArt } from '../core/assets.js';

export function guardWall(g, { ox = 0, cut, open = 1, hit = 0 }) {
  g.gen(`uniform vec4 uO,uD; void main(){vec2 p=P,w=vec2(p.x-uO.x,p.y);
   // 竖缝宽窄相间：996 / 428；横缝上下各一道
   float f=mod(w.x-572.,1424.),id=floor((w.x-572.)/1424.)*2.;vec2 q,sz;if(f<996.){q.x=f;sz.x=996.;}else{q.x=f-996.;sz.x=428.;id+=1.;}
   float row;if(p.y<172.){q.y=p.y+240.;sz.y=412.;row=0.;}else if(p.y<866.){q.y=p.y-172.;sz.y=694.;row=1.;}else{q.y=p.y-866.;sz.y=420.;row=2.;}
   float sd=h21(vec2(id,row)+3.7);vec2 dd=min(q,sz-q);float ed=min(dd.x,dd.y);vec2 sg=vec2(q.x<sz.x*.5?1.:-1.,q.y<sz.y*.5?1.:-1.);vec2 nE=dd.x<dd.y?vec2(-sg.x,0.):vec2(0.,-sg.y);
   vec2 u=w+sd*vec2(913.,377.);float br=vn(vec2(u.x*.010,u.y*1.25))*.40+vn(vec2(u.x*.028,u.y*2.9))*.32+vn(vec2(u.x*.0035,u.y*.42))*.28;float sc=0.;{vec2 v=vec2(u.x/210.,u.y/9.);vec2 c=floor(v),r=fract(v);float h=h21(c+sd*9.);sc=step(.93,h)*S(.10,.0,abs(r.y-.5))*S(0.,.2,r.x)*S(1.,.6,r.x);}float gr=fbm(u*.0042+7.);
   // 受光面：横拉丝把高光拉成竖向的宽带，带子停在原地、纹理从它下面滑过
   float a1=exp(-pow((p.x-1180.+(br-.5)*240.)/300.,2.)),a2=exp(-pow((p.x-1790.+(br-.5)*150.)/120.,2.));float L=(.40+.26*a1+.17*a2+.05*(sd-.5))*(.80+.40*br)*(.90+.24*(gr-.5))+sc*.10;L*=1.-.18*S(500.,128.,p.y)*S(900.,1900.,p.x);vec3 lt=vec3(.90,.975,1.)*L;
   // 影里：只剩一点冷青的环境反光
   float b1=exp(-pow((p.x-300.+(br-.5)*160.)/210.,2.));vec3 dk=vec3(.046,.057,.064)*(.70+.62*br)*(.86+.3*gr)+vec3(.010,.030,.034)*b1*(.6+.8*br)+sc*.012;
   float s=dot(uD.xy,p)-uD.z;float fw=uD.w*(1.+1.6*S(1920.,0.,p.x));float li=S(-fw,fw,s-uO.z);float gv=S(19.,21.5,s-uO.z)*S(31.5,29.,s-uO.z);li*=1.-.42*gv;li=clamp(li,0.,1.);
   vec3 c=mix(dk,lt*(1.+.5*uO.w),li);c+=vec3(.75,.94,1.)*exp(-pow((s-uO.z-3.)/2.4,2.))*.10;
   // 倒角与缝：朝右上的边吃光
   float be=dot(nE,vec2(.62,-.78));c*=1.+S(8.5,3.5,ed)*(be>0.?.62*be:.55*be)*mix(.8,1.,li);c+=vec3(.9,1.,1.05)*S(1.5,.4,abs(ed-4.6))*max(be,0.)*mix(.03,.30,li);c*=1.-.93*S(4.2,2.8,ed);
   // 角部内六角螺栓
   vec2 r=(dd-40.)*sg;float l=length(r);if(l<30.){float sh=S(24.,9.,length(r+vec2(6.,-7.)));c*=1.-.62*sh*mix(.5,1.,li);float ws=S(15.6,14.4,l);vec3 wc=mix(vec3(.040,.050,.056),vec3(.52,.57,.60),li)*(.75+.5*sat(dot(r/15.,vec2(.6,-.7))*.5+.5));c=mix(c,wc,ws);c*=1.-.45*S(1.6,.4,abs(l-14.6));vec3 n=normalize(vec3(r/10.5,sqrt(max(1.-dot(r,r)/110.,.06))));float df=sat(dot(n,normalize(vec3(.55,-.66,.52))));vec3 hc=mix(vec3(.030,.038,.044)+vec3(.05,.10,.11)*df,vec3(.20,.225,.24)+vec3(.62,.66,.68)*df+vec3(1.)*pow(df,22.)*.6,li);c=mix(c,hc,S(10.6,9.4,l));vec2 hx=abs(r);float hd=max(hx.x*.866+hx.y*.5,hx.y);c=mix(c,vec3(.012,.015,.018),S(5.2,4.2,hd));}
   o=vec4(c,1.);}`, { uO: [ox, 0, open, hit], uD: [cut.n[0], cut.n[1], cut.d, cut.f ?? 1.4] }, 'none', 'gn.wall');
}

export function reel(g, { x, y, w = 470, h = 196, rot = -.1, cells, roll = 0, vel = 0, hot = 0, a = 1 }) {
  const A = getArt('M21'); if (!A.ready || a <= 0) return; const W = w + 200, H = h + 150;
  g.tex(g.blank, { x, y, w: W, h: H, rot, a, u: { uArt: A.tex, uSz: [w, h, W, H], uAz: [A.w, A.h], uR: [roll, vel, hot], uE0: cells[0], uE1: cells[1], uE2: cells[2], uE3: cells[3] }, fx: `
   vec2 q=(uv-.5)*uSz.zw,hw=uSz.xy*.5;c=vec3(0.);a=0.;m=1.;
   {float d=sdBox(q-vec2(-10.,20.),hw+vec2(24.,18.));a=.66*exp(-max(d,0.)*max(d,0.)/900.);}
   float od=sdBox(q,hw+vec2(26.,17.)-5.)-5.;float sm=vn(vec2(q.x*.02,q.y*1.4))*.6+vn(vec2(q.x*.05,q.y*3.1))*.4;
   vec3 bd=vec3(.050,.060,.068)*(.70+.65*sm);float up=S(.9,-1.,q.y/(hw.y+17.));bd*=.62+.95*up;bd+=vec3(.52,.62,.66)*S(1.5,.3,abs(od+2.))*(q.y<0.?.85:.18);bd*=1.-.8*S(1.4,.3,abs(od+6.5));
   // 两侧定位刻
   float sx=abs(q.x)-hw.x;if(sx>3.&&sx<24.){float ty=abs(fract(q.y/14.+.5)-.5)*14.;float mj=step(abs(fract(q.y/70.+.5)-.5)*70.,3.);bd=mix(bd,vec3(.62,.70,.74),S(1.2,.5,ty)*S(5.,6.,sx)*S(mj>.5?18.:12.,mj>.5?17.:11.,sx)*step(abs(q.y),hw.y-6.));}
   c=mix(c,bd,S(.8,-.8,od));a=max(a,S(.8,-.8,od));
   // 窗内：滚筒
   float wd=sdBox(q,hw);if(wd<1.5){float v=q.y/hw.y;float th=asin(clamp(v*.93,-1.,1.));float s=uR.x+th*.62;vec3 k=vec3(0.);float n=uR.y>.02?11.:1.;for(float i=0.;i<n;i++){float ss=s+(n>1.?(i/(n-1.)-.5)*uR.y:0.);float id=floor(ss+.5);float lv=ss-id+.5;int j=int(mod(id+8.,4.));vec4 E=j==0?uE0:j==1?uE1:j==2?uE2:uE3;vec2 ap=mix(E.xy,E.zw,vec2(uv.x*uSz.z/uSz.x-(uSz.z-uSz.x)*.5/uSz.x,lv));vec4 t=texture(uArt,ap/uAz,-.5);vec3 tc=t.a>.01?t.rgb/t.a:vec3(0.);float l=luma(tc);float red=S(.16,.45,(tc.r-max(tc.g,tc.b))/max(tc.r,.06));vec3 gc=mix(vec3(l)*vec3(.93,1.,1.03),tc,mix(.42,1.,red));gc=max((gc-.45)*1.26+.41,0.);gc=min(gc,vec3(.74)+.22*gc);gc=mix(gc,vec3(gc.r*1.1,gc.g*.42,gc.b*.52),red);vec3 bg=mix(vec3(.17,.205,.225),vec3(.055,.068,.077),lv);vec3 cc=mix(bg,gc,t.a);cc*=1.-.88*S(.022,.008,abs(lv-.0))-.88*S(.022,.008,abs(lv-1.));k+=cc;}k/=n;
     float sh=cos(th);k*=.20+.80*pow(sh,1.15);k*=.93+.07*sin(q.y*2.1);k+=vec3(.60,.80,.86)*exp(-pow((th+.62)/.13,2.))*.13;
     float gb=q.x*.92+q.y*1.15;k+=vec3(.75,.93,1.)*(S(0.,2.,gb-40.)*S(96.,92.,gb-40.)*.055+S(0.,2.,gb-150.)*S(20.,17.,gb-150.)*.05);k*=1.-.72*exp(-max(-wd,0.)/7.);k*=1.+.55*uR.z;
     float in1=S(.8,-.8,wd);c=mix(c,k,in1);a=max(a,in1);}
   c+=vec3(.70,.86,.92)*S(1.3,.3,abs(wd-1.6))*.38*S(.8,-.8,od);
   // 中线指针：停格那一下亮红
   {vec2 t=vec2(abs(q.x)-hw.x+1.,q.y);float tr=max(abs(t.y)*.9-(t.x+15.)*.62,-t.x-15.);tr=max(tr,t.x-1.);float ps=S(.8,-.8,max(abs(t.y)-(t.x+15.)*.5,t.x-.5))*step(-15.,t.x);c=mix(c,mix(vec3(.72,.05,.11),vec3(1.5,.22,.30),uR.z),ps);}
   c*=a;` });
}

const SY = `float cy(float x){float u=(x-uA.x)/(uA.y-uA.x)*2.-1.;return uA.z+uA.w*(1.-pow(abs(u),2.25));}`;
export const smileAt = (o, u) => { const { x0 = -70, x1 = 1990, y, depth } = o, f = v => y + depth * (1 - Math.pow(Math.abs(v * 2 - 1), 2.25)), e = .002; return [x0 + (x1 - x0) * u, f(u), Math.atan2(f(u + e) - f(u - e), 2 * e * (x1 - x0))]; };
export function smile(g, { x0 = -70, x1 = 1990, y, depth, w = 100, k = 1, dir = 1, seed = 1, a = 1, wet = 0 }) {
  if (k <= 0 || a <= 0) return;
  g.gen(`uniform vec4 uA,uB,uC; ${SY}
   float body(vec2 p,out float s,out float v,out float hw,out float br){float x=p.x,y0=cy(x),dy=(cy(x+3.)-cy(x-3.))/6.;float nv=(p.y-y0)/sqrt(1.+dy*dy);float u=clamp((x-uA.x)/(uA.y-uA.x),0.,1.);s=uB.z>0.?u:1.-u;hw=uB.x*.5*pow(max(sin(PI*pow(s,.92)),0.),.78)*(1.+.14*(vn(vec2(s*7.,uB.w))-.5))+.8;v=nv/hw+(vn(vec2(s*5.,uB.w+4.))-.5)*.10;float L=s*(uA.y-uA.x);br=vn(vec2(L*.0040+uB.w,v*13.+uB.w*3.))*.46+vn(vec2(L*.012,v*31.+uB.w))*.34+vn(vec2(L*.035+uB.w,v*70.))*.20;
     float ed=S(1.04,.88,abs(v)+(1.-br)*(.10+.34*S(.45,1.,s)));float dry=S(.52,1.,s)*.56+S(.50,1.,abs(v))*.16+.03;float ink=S(dry-.09,dry+.09,br*.86+.12);float hd=S(.0,.018,uB.y+(br-.5)*.10-s);return ed*mix(1.,ink,S(.02,.16,s))*hd*S(-.004,.012,s);}
   void main(){vec2 p=P;float s,v,hw,br;float al=body(p,s,v,hw,br);
     vec3 c=mix(vec3(.80,.045,.12),vec3(.93,.085,.175),br);c=mix(c,vec3(.27,.010,.030),S(.62,.98,abs(v)+(.5-br)*.26)*.94);c+=vec3(.42,.20,.22)*exp(-pow((v+.42+.1*(br-.5))/.13,2.))*S(.42,.75,br)*(.45+.9*uC.x);c*=.90+.16*vn(p*.85);c=mix(c,c*.62,S(.55,.2,br)*.55);
     // 飞溅：贴着弧边的颜料点，顺着行笔方向拉长；只在笔已经走过的地方出现
     float sp=0.;for(int i=0;i<3;i++){float g0=i==0?74.:i==1?31.:15.;vec2 id=floor(p/g0);for(int j=0;j<4;j++){vec2 c0=id+vec2(float(j%2),float(j/2));vec2 h=h22(c0+uB.w*7.+float(i)*31.);vec2 pc=(c0+(h-.5)*.8)*g0;float s2,v2,h2_,b2;float xx=pc.x,yy=cy(xx),d2=abs(pc.y-yy);float u2=clamp((xx-uA.x)/(uA.y-uA.x),0.,1.);s2=uB.z>0.?u2:1.-u2;h2_=uB.x*.5*pow(max(sin(PI*s2),0.),.78);float out1=d2-h2_;float pr=exp(-max(out1,0.)/(26.+46.*float(i==1)+30.*s2))*(i==0?.26:i==1?.34:.36)*(.25+1.0*s2);float hh=h21(c0*1.7+uB.w+float(i));if(hh<pr&&out1>-6.&&s2<uB.y){float r=g0*(.045+.15*pow(h21(c0+9.),4.))*(i==0?.78:1.);vec2 e=p-pc;float an=(cy(xx+4.)-cy(xx-4.))/8.;e=vec2(e.x+e.y*an,e.y-e.x*an);e.x/=1.+1.7*h21(c0+17.);float le=length(e)*(1.+.75*(vn(p*.9/sqrt(r)+c0*3.)-.5));sp=max(sp,S(r+.8,r-.8,le));}}}
     vec3 sc=mix(vec3(.62,.028,.085),vec3(.88,.06,.15),vn(p*.2));float oa=max(al,sp);vec3 oc=mix(sc,c,al);
     // 颜料投在墙面和她身上的窄影
     float s3,v3,h3,b3;float sh=body(p-vec2(-5.,11.),s3,v3,h3,b3)*.42*(1.-oa);o=vec4(oc*oa,oa+sh)*uC.y;}`,
    { uA: [x0, x1, y, depth], uB: [w, k * 1.06, dir, seed], uC: [wet, a, 0, 0] }, 'over', 'gn.smile');
}

/** 纯黑门柱，占 x0..x1（可出画）；soft0/soft1 左右边的运动拖影宽度 */
export function post(g, x0, x1, { soft0 = 2, soft1 = 2 } = {}) {
  g.gen('float a=S(uE.x-uE.z,uE.x,P.x)*S(uE.y+uE.w,uE.y,P.x);o=vec4(0.,0.,0.,clamp(a,0.,1.));', { uE: [x0, x1, soft0, soft1] }, 'over', 'gn.post');
}
