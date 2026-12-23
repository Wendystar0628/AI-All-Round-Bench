/**
 * 整幅冷灰玻璃（B1）：玻璃后的东西先画好，再依次叠这三层。
 *   plate(g,{mask,frost,band,shift,hot,mist:{x,y,rx,ry,k},rect})  读底图：mask 处蚀刻磨砂（底图散射虚化 + 左上亮右下暗的细浮雕边）、
 *         两道斜向冷白反光带（细划痕只在带内亮起，斜角与 kit/window.js 同向）、呵气、压框内投影。rect=[x0,y0,x1,y1] 玻璃净范围
 *   swell(g,waves,{c})  整块玻璃上的大圈折射波：前沿一线冷青，后面数道渐弱尾波；真实弯折底图并带受光明暗。waves≤4：{x,y,t0,v,amp,len,tail,k}
 *   rivetFrame(g,{rect,out})  深色细金属压框，四角与各边中点各嵌一枚铆钉
 */
import { hex, THREE } from '../core/gfx.js';
const col = c => typeof c === 'string' ? hex(c) : c, V4 = (...a) => new THREE.Vector4(...a);

export function plate(g, { mask, frost = 1, band = 1, shift = 0, hot = 0, mist = null, rect = [28, 154, 1892, 926] }) {
  g.pass(`uniform sampler2D uMk; uniform vec4 uK,uMi,uMj,uR; float mk(vec2 p){return texture(uMk,p/vec2(1920.,1080.)).a;}
   float scr1(vec2 p,float n,float sd){float r=0.;for(int k=0;k<3;k++){vec2 q=p*n+float(k)*3.7+sd;vec2 c=floor(q);for(int j=0;j<4;j++){vec2 id=c+vec2(float(j%2),float(j/2));float h=h21(id+sd*9.);if(h>.40){vec2 d=q-id-(vec2(h21(id+1.3),h21(id+4.7))-.5)*.7;float a=(h21(id+2.1)-.5)*2.2+.5;d=mat2(cos(a),-sin(a),sin(a),cos(a))*d;d.y+=d.x*d.x*(h21(id+6.)-.5)*.6;float L=.10+.38*h21(id+3.9);r=max(r,S(.0072,.0012,abs(d.y))*S(L,L*.55,abs(d.x))*(.35+.65*h21(id+8.)));}}}return r;}
   void main(){vec2 p=P;float m=mk(p)*uK.x;vec3 b=src(p).rgb;float mi=0.;if(uMj.x>0.){vec2 q=(p-uMi.xy)/uMi.zw;float n=fbm(p*.011+3.);mi=uMj.x*S(1.,.15,length(q)+(n-.5)*.9);}
    float w=max(m,mi);vec3 c=b;float g1=vn(p*.85)*.55+vn(p*2.1)*.45;
    if(w>.004){float a0=h21(p+3.)*6.2832;float R=mix(12.,27.,m);vec3 s=vec3(0.);for(int i=0;i<16;i++){float f=float(i)+.5;float a=f*2.39996+a0;s+=src(p+vec2(cos(a),sin(a))*sqrt(f/16.)*R).rgb;}s/=16.;
      float tl=S(1150.,120.,p.x+p.y*.5);vec3 f=s*.72+vec3(.82,.95,1.)*(.205+.115*tl+.080*(g1-.5));vec3 fm=s*.88+vec3(.80,.94,1.)*(.070+.05*(g1-.5));c=mix(c,fm,mi);c=mix(c,f,m);}
    float k=p.x*.86-p.y*.52-uK.w;float n0=fbm(p*vec2(.0045,.006)+11.);float b1=S(0.,16.,k-150.)*S(330.,262.,k-150.);float b2=S(0.,8.,k-1052.)*S(74.,58.,k-1052.)*.9;float bd=(b1*(.70+.50*n0)+b2)*uK.y;
    c+=vec3(.70,.88,.95)*bd*.118*(1.+.55*m);vec2 q=(p-vec2(960.,540.))/900.;float sc=scr1(q,5.2,1.)*.9+scr1(q,12.5,5.)*.6;c+=vec3(.82,.96,1.)*sc*bd*(.50+.45*uK.z);
    // 蚀刻的浮雕边：左上受光，右下背光
    if(uK.x>0.){vec2 d=vec2(2.0,2.2);float e=mk(p+d)-mk(p-d);float e2=mk(p+d*.45)-mk(p-d*.45);c+=vec3(.86,.98,1.)*(max(e,0.)*.30+max(e2,0.)*.42)*uK.x*(.75+.6*bd+.5*uK.z);c*=1.-(max(-e,0.)*.46+max(-e2,0.)*.34)*uK.x;}
    float ed=min(min(p.x-uR.x,uR.z-p.x),min(p.y-uR.y,uR.w-p.y));c*=1.-.62*exp(-max(ed,0.)/20.)-.16*exp(-max(ed,0.)/90.);c+=vec3(.55,.70,.76)*S(1.6,.4,abs(ed-9.))*.10;
    o=vec4(c,1.);}`, { uMk: mask, uK: [frost, band, hot, shift], uMi: mist ? [mist.x, mist.y, mist.rx, mist.ry] : [0, 0, 1, 1], uMj: [mist ? mist.k : 0, 0, 0, 0], uR: rect }, 'gl.plate');
}

export function swell(g, waves, { c = '#35e0e6', gain = 1 } = {}) {
  const A = [], B = []; for (const w of waves) { const dt = g.t - w.t0; if (dt < 0 || A.length > 3) continue; const R = (w.v ?? 640) * dt; if (R - (w.tail ?? 170) * 3.4 > 1500) continue; A.push(V4(w.x, w.y, R, (w.k ?? 1) * (w.fade ? w.fade(dt) : 1))); B.push(V4(w.amp ?? 22, w.len ?? 84, w.tail ?? 170, 0)); }
  if (!A.length) return; while (A.length < 4) { A.push(V4(0, 0, -1e5, 0)); B.push(V4(0, 1, 1, 0)); }
  g.pass(`uniform vec4 uA[4],uB[4]; uniform vec3 uC; void main(){vec2 p=P,of=vec2(0.);float lt=0.,ln=0.,gl=0.;for(int i=0;i<4;i++){vec2 d=p-uA[i].xy;float l=length(d)+1e-3;vec2 n=d/l;float x=uA[i].z-l;float e=S(-uB[i].y*.30,uB[i].y*.12,x)*exp(-max(x,0.)/uB[i].z)*uA[i].w;float s=sin(x*6.2832/uB[i].y+.35);of+=n*s*e*uB[i].x;lt+=s*e*dot(n,vec2(-.55,-.835));ln+=exp(-x*x/3.2)*uA[i].w;gl+=exp(-pow((x-6.)/20.,2.))*uA[i].w;for(int j=1;j<4;j++)ln+=exp(-pow((x-uB[i].y*float(j))/1.6,2.))*uA[i].w*.34*exp(-float(j)*uB[i].y/uB[i].z);}
   vec2 q=p-of;vec2 ca=of*.10;vec3 b=vec3(src(q-ca).r,src(q).g,src(q+ca).b);float a=length(of);float hs=1.-.86*S(.42,.95,luma(b));b*=1.+lt*.54*mix(1.,hs,step(0.,lt));b+=vec3(.75,.93,1.)*pow(max(lt,0.),1.6)*.17*hs;b+=uC*(ln*.86*mix(.46,1.,hs)+gl*.20*hs);o=vec4(b,1.);}`, { uA: A, uB: B, uC: col(c).map(v => v * gain) }, 'gl.swell');
}

export function rivetFrame(g, { rect = [28, 154, 1892, 926], out = [0, 128, 1920, 952] } = {}) {
  g.gen(`uniform vec4 uR,uO; void main(){vec2 p=P;vec2 cn=(uR.xy+uR.zw)*.5,hs=(uR.zw-uR.xy)*.5;vec2 q=abs(p-cn)-hs;float d=max(q.x,q.y);if(d<-1.5){o=vec4(0.);return;}bool side=q.x>q.y;float br=side?vn(vec2(p.x*.95,p.y*.018))*.6+vn(vec2(p.x*2.3,p.y*.05))*.4:vn(vec2(p.x*.018,p.y*.95))*.6+vn(vec2(p.x*.05,p.y*2.3))*.4;
   float lx=side?S(1500.,-200.,p.y)*.5+.35:S(2100.,-300.,p.x)*.6+.30;vec3 c=vec3(.060,.072,.080)*(.62+.85*br)*(.65+lx);c+=vec3(.050,.062,.069)*S(.55,1.,br)*lx;
   // 内缘倒角：朝左上的一侧亮（下框、右框），另一侧暗；再压一道内线
   float up=side?step(cn.x,p.x):step(cn.y,p.y);float bev=S(4.2,.8,abs(d-1.8));c=mix(c,mix(vec3(.018,.022,.026),vec3(.40,.50,.55),up),bev*.85);c*=1.-.55*S(1.6,.4,abs(d-9.));c+=vec3(.12,.15,.165)*S(1.2,.3,abs(d-10.4))*.5;
   float al=S(-1.2,.2,d);
   for(int i=0;i<8;i++){vec2 k=i==0?vec2(-1.,-1.):i==1?vec2(0.,-1.):i==2?vec2(1.,-1.):i==3?vec2(-1.,0.):i==4?vec2(1.,0.):i==5?vec2(-1.,1.):i==6?vec2(0.,1.):vec2(1.,1.);vec2 pc=vec2(k.x<0.?(uO.x+uR.x)*.5:k.x>0.?(uO.z+uR.z)*.5:cn.x,k.y<0.?(uO.y+uR.y)*.5:k.y>0.?(uO.w+uR.w)*.5:cn.y);vec2 r=p-pc;float l=length(r);if(l<13.){float sh=S(12.5,7.,length(r-vec2(1.4,2.)));c*=1.-.6*sh;vec3 n=normalize(vec3(r/9.,sqrt(max(1.-dot(r,r)/68.,0.05))));float df=max(dot(n,normalize(vec3(-.55,-.70,.55))),0.);vec3 h=vec3(.055,.066,.074)+vec3(.30,.37,.41)*df+vec3(.9,1.,1.05)*pow(df,18.)*.75;h*=1.-.5*S(.8,0.,abs(l-6.9));c=mix(c,h,S(8.3,7.3,l));}}
   o=vec4(c*al,al);}`, { uR: rect, uO: out }, 'over', 'gl.frame');
}
