// 元素特效：全部用硬边色阶（赛璐珞式）画，和平涂的帆布放在一起不打架
// 约定：uK0..uK3 = 暗 / 主 / 亮 / 白；uP 进度，uA 不透明度，uC 中心（uv，y 向上）；输出预乘 alpha
const HEAD = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform float uAsp,uT,uP,uA; uniform vec2 uRes,uC; uniform vec3 uK0,uK1,uK2,uK3;
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float vnp(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=mod(i.x,n),b=mod(i.x+1.,n); return mix(mix(h21(vec2(a,i.y)),h21(vec2(b,i.y)),f.x),mix(h21(vec2(a,i.y+1.)),h21(vec2(b,i.y+1.)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
float fbmP(vec2 p,float n){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnp(p,n); p=p*2.+vec2(0.,5.1); n*=2.; a*=.5; } return s; }
float st(float e,float x){ float w=fwidth(x)*.8+1e-4; return smoothstep(e-w,e+w,x); }
void emit(vec3 c,float a){ a=clamp(a,0.,1.)*uA; o=vec4(c*a,a); }
vec3 ramp(float x,vec4 e){ vec3 c=mix(uK0,uK1,st(e.x,x)); c=mix(c,uK2,st(e.y,x)); return mix(c,uK3,st(e.z,x)); }
`;
export const FX_SHADERS = {
  // 风：自中心张开的旋流，臂状长条带
  wind: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); float r=length(q)+1e-4,a=atan(q.y,q.x)/6.28318+.5,lr=log(r*3.+.08);
  float R=mix(.12,2.3,1.-pow(1.-uP,3.));
  float u=a*5.+lr*1.9-uT*1.25;
  float n=fbmP(vec2(u,lr*.9-uT*.5),5.);
  float n2=fbmP(vec2(a*20.+lr*7.6-uT*5.+n*2.,lr*.8-uT*1.2),20.);
  float f=n*.60+n2*.46;
  f+=smoothstep(.34,.0,r)*.30-smoothstep(R*.5,R,r)*.34;
  vec3 c=ramp(f,vec4(.44,.54,.64,0.));
  // 三道掠过的刃光
  for(int i=0;i<3;i++){ float k=float(i); float an=-.42+k*.5+.12*sin(k*9.); vec2 d=vec2(cos(an),sin(an)); float x=dot(q,d),y=dot(q,vec2(-d.y,d.x))-(.03+.05*sin(k*4.))-x*x*(.10-.10*k); float pr=clamp(uP*2.6-k*.28,0.,1.); float fr=mix(-1.7,2.6,pr); float w=.034*(1.-smoothstep(.3,1.7,abs(x)))*smoothstep(0.,.9,fr-x)*smoothstep(2.4,.8,fr-x); if(w>.0016)c=mix(c,uK3,smoothstep(0.,.004,w-abs(y))); }
  emit(c,smoothstep(R*1.04,R*.66,r)*(.90+.10*st(.44,f)));
}`,
  // 火：自左下贯向右上的焰枪
  fire: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); vec2 d=normalize(vec2(.88,.47)); float x=dot(q,d),y=dot(q,vec2(-d.y,d.x));
  float F=mix(-1.6,2.2,1.-pow(1.-uP,2.6));
  float n=fbm(vec2(x*2.1-uT*4.2,y*4.6+3.)); float n2=fbm(vec2(x*4.6-uT*7.5,y*10.));
  float w=.15+.17*smoothstep(-1.2,.9,x)+.05*sin(uT*9.); float tip=smoothstep(F+.04,F-.75,x);
  float jet=1.05-abs(y+.05*sin(x*5.-uT*6.))/(w*tip+.004)+(n-.5)*1.5*(.35+.65*tip)+(n2-.5)*.7*tip; jet=x<F?jet:-1.;
  float r=length(q),a=atan(q.y,q.x)/6.28318+.5; float n3=fbm(q*4.4-normalize(q+1e-4)*uT*2.6*.0+vec2(uT*1.7,-uT*2.3));
  float bl=.98-r/mix(.02,.82,smoothstep(.22,.8,uP))+(n3-.5)*1.7;
  float gy=v.y*2.6+.10; float n4=fbm(vec2(v.x*uAsp*2.6,v.y*2.6-uT*2.1)); float gr=1.-gy/mix(.2,1.25,uP)+(n4-.5)*1.7;
  float f=max(max(jet,bl),gr*.92); float s=st(.10,f);
  vec3 c=ramp(f,vec4(.30,.66,1.02,0.));
  c=mix(uK0*.55,c,s); emit(c,max(s,.80*smoothstep(0.,.16,uP)));
}`,
  // 水：满月当空，三重浪自下涌起
  water: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); float e=1.-pow(1.-uP,3.);
  vec3 c=mix(uK0,uK0*.55,v.y); float r=length(q-vec2(0.,mix(-.35,.10,e))); float R=.335*mix(.4,1.,e);
  float halo=fbmP(vec2((atan(q.y,q.x)/6.28318+.5)*24.,r*2.-uT*.4),24.);
  c=mix(c,mix(uK0,uK1,.62),st(0.,R*1.9-r+(halo-.5)*.10)); c=mix(c,uK1,st(0.,R*1.42-r+(halo-.5)*.06));
  c=mix(c,uK3,st(0.,R-r)); c=mix(c,mix(uK3,uK2,.35),st(.54,fbm(q*5.+4.))*st(0.,R*.96-r)*.75);
  for(int i=0;i<4;i++){ float k=float(i); float x=v.x*uAsp; float b=mix(-.30,.50-.145*k,smoothstep(k*.07,.55+k*.09,uP));
    float s=x*(1.5+k*.35)-uT*(1.1+k*.45)+k*2.1; float cr=pow(.5+.5*sin(s*2.),2.4); float h=b+cr*(.15-.012*k)+.025*sin(s*5.1+1.)+(vn(vec2(s*6.,k))-.5)*.024;
    float dd=h-v.y; float m=st(0.,dd); vec3 cc=mix(mix(uK2,uK1,.35),mix(uK1,uK0,.62),clamp(k*.26+dd*1.15,0.,1.));
    float foam=st(0.,.020+.030*cr-dd)+st(.63,vn(vec2(s*5.-dd*9.,dd*24.+k*7.)))*st(0.,.15*cr+.04-dd); cc=mix(cc,uK3,clamp(foam,0.,1.));
    float ln=st(.90,sin(dd*46.+sin(s*3.)*1.6)*.5+.5)*step(.10,dd); cc=mix(cc,uK2,ln*.38); c=mix(c,cc,m); }
  vec2 g=q*9.; g.y-=uT*-1.4*2.; vec2 gi=floor(g); float hh=h21(gi); float dr=length((fract(g)-.5-(vec2(h21(gi+2.),h21(gi+5.))-.5)*.6)*vec2(1.3,.8)); c=mix(c,uK3,st(0.,.11*step(.86,hh)-dr)*smoothstep(.05,.3,uP));
  emit(c,smoothstep(0.,.10,uP));
}`,
  // 土：地裂金光，岩刺成排突起
  earth: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); float e=1.-pow(1.-uP,4.);
  float r=length(q),a=atan(q.y,q.x)/6.28318+.5; float ray=vnp(vec2(a*26.+vn(vec2(r*5.,2.))*.9,3.),26.);
  vec3 c=mix(uK0,uK0*.45,smoothstep(.1,1.1,r)); c=mix(c,mix(uK0,uK1,.55),st(.62,ray+(.18-r*.16))); c=mix(c,uK2,st(.84,ray+(.16-r*.20))*st(0.,e*1.6-r));
  c=mix(c,uK3,st(0.,.10*e-r*(.7+.6*ray)));
  for(int i=0;i<3;i++){ float k=float(i); float sc=2.1+k*.9; float x=v.x*uAsp*sc+k*3.7; float rise=1.-pow(1.-clamp(uP*2.4-k*.16,0.,1.),4.);
    for(int j=-1;j<=1;j++){ float id=floor(x)+float(j); float rn=h11(id+k*31.); float cx=id+.5+(rn-.5)*.5; float H=(.30+.62*h11(id*3.+k*7.))*mix(.92,.42,k*.5)*rise; float lean=(h11(id*5.+k)-.5)*.5+.18; float yy=v.y/max(H,.001); float xx=(x-cx)/sc*1.0-lean*v.y*.34;
      float w=(.24+.20*h11(id+9.))/sc*1.9*(1.-pow(clamp(yy,0.,1.),1.25)); float d=w-abs(xx); float m=st(0.,d)*step(v.y,H);
      float fac=xx/max(w,.0001); vec3 cc=fac<-.12+.2*(rn-.5)?mix(uK2,uK1,.35+k*.2):mix(uK1,uK0,.55+k*.12); cc=mix(cc,mix(cc,uK0,.55),st(.5,sin(yy*9.+rn*20.+fac*2.))*.35); cc=mix(cc,uK3,st(0.,.012-d)*step(fac,0.)*.8); c=mix(c,cc,m); } }
  vec2 g=q*5.5+vec2(0.,-uP*5.+uP*uP*4.); vec2 gi=floor(g),gf=fract(g)-.5; float hh=h21(gi); float an=hh*30.+uT*(3.*hh-1.5); gf=mat2(cos(an),-sin(an),sin(an),cos(an))*gf; float tri=max(abs(gf.x)*1.7+gf.y,-gf.y*1.6); c=mix(c,gf.x>0.?uK1:uK2,st(0.,.20*step(.72,hh)-tri)*smoothstep(0.,.2,uP));
  emit(c,smoothstep(0.,.08,uP));
}`,
  // 光：八芒星与放射的光带
  light: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); float e=1.-pow(1.-uP,3.); float r=length(q)+1e-4,a=atan(q.y,q.x)/6.28318+.5;
  float ray=vnp(vec2(a*36.+uT*.6,1.),36.)*.6+vnp(vec2(a*14.-uT*.4,7.),14.)*.5; vec3 c=mix(uK1,uK0,smoothstep(.0,1.3,r)); c=mix(c,uK2,st(.55,ray)); c=mix(c,uK3,st(.74,ray-r*.05));
  float an=(a-.5)*6.28318+uT*.12; float s4=abs(cos(an*2.)),s8=abs(sin(an*2.)); float R=e*(.10+.95*pow(s4,16.)+.52*pow(s8,16.)); c=mix(c,uK1,st(0.,R*1.12+.02-r)); c=mix(c,uK3,st(0.,R-r));
  for(int i=0;i<3;i++){ float rr=(.30+.26*float(i))*e*1.3; c=mix(c,i==1?uK3:uK1,st(0.,.008-abs(r-rr))*st(.3,vnp(vec2(a*24.+uT*(float(i)-1.),float(i)),24.))); }
  emit(c,smoothstep(0.,.1,uP));
}`,
  // 暗：黑日与千重刃影
  dark: HEAD + `
void main(){
  vec2 q=(v-uC)*vec2(uAsp,1.); float e=1.-pow(1.-uP,3.); float r=length(q)+1e-4,a=atan(q.y,q.x)/6.28318+.5;
  float n=fbmP(vec2(a*10.+r*3.+uT*.7,log(r+.1)*2.+uT*1.3),10.); vec3 c=mix(uK0*.5,uK0,n); c=mix(c,mix(uK0,uK1,.7),st(.56,n+.12-r*.1));
  float R=.27*e; c=mix(c,uK1,st(0.,R*1.6-r+(n-.5)*.42)); c=mix(c,uK2,st(0.,R*1.28-r+(n-.5)*.26)); c=mix(c,uK3,st(0.,R*1.06-r)); c=mix(c,uK0*.25,st(0.,R-length(q-vec2(.012,.008))));
  for(int i=0;i<14;i++){ float k=float(i),h=h11(k+3.),h2=h11(k*7.+1.); float pr=clamp(uP*3.2-k*.13,0.,1.); if(pr<=0.||pr>=1.)continue; float an=h*6.28318; vec2 d=vec2(cos(an),sin(an)); vec2 p=q-vec2(h2-.5,h11(k*3.)-.5)*vec2(1.5,.8); float x=dot(p,d),y=dot(p,vec2(-d.y,d.x))-x*x*(h2-.5)*.9; float L=.62; float w=.022*(1.-pow(min(abs(x)/L,1.),2.))*sin(pr*3.1416); float m=st(0.,w-abs(y)); c=mix(c,h2>.5?uK3:uK2,m); }
  emit(c,smoothstep(0.,.1,uP));
}`,
  // 裂云：阴云被一刀划开，露出后面的天
  rift: HEAD + `
uniform vec3 uE0,uE1;
void main(){
  float L=(v.y-.5)-(v.x-.5)*.34; float x=v.x*uAsp; float px=smoothstep(v.x-.10,v.x+.34,uP*2.1); float open=px*(pow(clamp(uP*1.25,0.,1.),1.35)*1.45+.012);
  float n=fbm(vec2(x*2.0-uT*2.6,L*5.+v.x)); float n2=fbm(vec2(x*5.-uT*5.2,L*11.));
  float d=abs(L)-open*(.62+.5*n)-(n2-.5)*.10*px; d=mix(1.,d,smoothstep(0.,.03,px));
  float body=fbm(vec2(x*1.6-L*2.-uT*1.1,L*3.4+uT*.2)); vec3 c=mix(uK0,uK1,smoothstep(.30,.72,body)); c=mix(c,uK2,st(.60,body+n2*.12)*.55);
  float ew=.12+.88*px; c=mix(uE0,c,st(.055*ew,d)); c=mix(uE1,c,st(.022*ew,d)); c=mix(uK3,c,st(.006*ew,d)); emit(c,st(0.,d));
}`,
  // 连携时刻：四色流光自边缘向内，中央留空
  linkt: HEAD + `
uniform vec3 uL0,uL1,uL2,uL3;
void main(){
  vec2 q=(v-.5)*vec2(uAsp,1.); float r=length((v-.5)*vec2(1.10,1.)*2.),a=atan(q.y,q.x)/6.28318+.5;
  float n=vnp(vec2(a*64.,floor(uT*0.)+r*.7-uT*1.4),64.)*.6+vnp(vec2(a*150.,r*.9-uT*2.4),150.)*.5;
  float edge=smoothstep(.80,1.42,r+ (n-.5)*.26); float f=n*.72+edge*.62;
  float k=fract(a+.125+uT*.02)*4.; vec3 c=k<1.?uL0:k<2.?uL1:k<3.?uL2:uL3; vec3 c2=mix(c,vec3(1.),.72);
  float s1=st(.70,f),s2=st(.88,f); vec3 cc=mix(c,c2,s2); float al=max(s1*.85*edge,edge*edge*.45); emit(cc,al);
}`,
  // 超载：画面边缘燃起火舌
  over: HEAD + `
void main(){
  vec2 q=v*vec2(uAsp,1.); float bx=min(v.x,1.-v.x)*uAsp; float b=min(min(v.y*1.0,bx*1.25),(1.-v.y)*2.2); float n=fbm(vec2(q.x*2.6+sin(q.y*3.)*.2,q.y*2.4-uT*1.7)); float n2=fbm(vec2(q.x*6.,q.y*5.-uT*3.4));
  float f=.62-b/mix(.10,.34,uP)+(n-.5)*1.35+(n2-.5)*.55; float s=st(.12,f); vec3 c=ramp(f,vec4(.30,.62,9.,0.)); c=mix(c,mix(uK2,uK3,.42),st(1.16,f)); emit(c,s*.94);
}`,
  // 余烬：缓缓上升的火星
  ember: HEAD + `
void main(){
  vec2 q=v*vec2(uAsp,1.); vec3 c=vec3(0.); float A=0.;
  for(int i=0;i<4;i++){ float k=float(i),sc=5.+k*3.2; vec2 p=q*sc; p.y-=uT*(.9+k*.35)*(.7+uP*1.4); p.x+=sin(p.y*.8+k*3.)*.5-uT*(.35+.2*k); vec2 g=floor(p),f=fract(p)-.5; float h=h21(g+k*17.); if(h<.80)continue; vec2 o2=(vec2(h21(g+3.),h21(g+7.))-.5)*.7; float r=.05+.06*h21(g+11.); float d=length((f-o2)*vec2(1.,.72)); float tw=.6+.4*sin(uT*7.*h+h*40.); float m=smoothstep(r,r*.25,d)*tw*smoothstep(1.,.35,v.y); c+=mix(uK1,uK2,h21(g+5.))*m; A+=m; }
  o=vec4(c*uA,clamp(A*.25,0.,1.)*uA);
}`,
};
