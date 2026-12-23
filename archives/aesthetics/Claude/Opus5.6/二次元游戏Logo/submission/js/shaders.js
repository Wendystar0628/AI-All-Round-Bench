// 三枚各自的背景，以及贴图层的着色器
const NOISE = `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
const mat2 RT=mat2(.8,.6,-.6,.8);
float fbm(vec2 p,int o){ float s=0.,a=.5,n=0.; for(int i=0;i<o;i++){ s+=a*vn(p); n+=a; a*=.5; p=RT*p*2.03+17.3; } return s/n; }
`;

const BG_HEAD = `#version 300 es
precision highp float;
uniform vec4 uRect;      // 视口：x y 宽 高（像素，左下原点）
uniform vec2 uAnchor;    // 母题落点（像素）
uniform float uT, uZoom, uCalm, uPulse, uFade;
uniform vec4 uCalmR;     // 上色时颜色从落点往外回来：圆心 xy、半径、软边
out vec4 o;
${NOISE}
`;

// 每个主题写 vec3 scene(vec2 q, vec2 p)：q 屏幕坐标（中心 0，高 1），p 以母题落点为原点
const BG_MAIN = `
void main(){
  vec2 fc=gl_FragCoord.xy;
  vec2 q=(fc-uRect.xy-uRect.zw*.5)/uRect.w;
  vec2 p=(fc-uAnchor)/uRect.w/uZoom;
  vec3 c=scene(q,p);
  float l=dot(c,vec3(.299,.587,.114));
  vec3 g=mix(vec3(.300,.313,.326),vec3(l*.62),.16);
  g*=1.-.34*smoothstep(.35,1.05,length(q*vec2(.8,1.)));
  float k=uCalm;
  if(uCalmR.z>=0.) k*=smoothstep(uCalmR.z-uCalmR.w,uCalmR.z,length(fc-uCalmR.xy)+(fbm(q*5.,3)-.5)*uCalmR.w*.8);
  c=mix(c,g,k);
  c*=uFade;
  c+=(h21(fc+fract(uT)*61.)-.5)/255.*1.6;
  o=vec4(c,1.);
}`;

export const BG = {
  // 终末地：一座露天矿坑，台地绕着落点一圈圈挖下去，冷雾压在上面
  endfield: `
float ht(vec2 p){ float n=fbm(p*1.35+vec2(3.1,7.7),5)-.5; return length(p*vec2(.60,1.))*1.28+n*.62; }
float tr(float h){ float k=h*9.; float f=fract(k); return (floor(k)+smoothstep(0.,.20,f)+f*.10)/9.; }
vec3 scene(vec2 q,vec2 p){
  float h=ht(p), e=.0032;
  float a=tr(h), b=tr(ht(p+vec2(e,0.))), c=tr(ht(p+vec2(0.,e)));
  vec2 g=vec2(b-a,c-a)/e;
  float lit=dot(normalize(vec3(-g*.42,1.)),normalize(vec3(-.55,.62,.62)));
  float k=h*9.; float fw=fwidth(k)+1e-4; float f=fract(k);
  vec3 col=mix(vec3(.350,.375,.372),vec3(.845,.855,.835),smoothstep(.12,1.0,lit));
  col*=.86+.22*smoothstep(-.05,1.1,h);
  float mid=1.-smoothstep(0.,1.6,abs(f-.56)/fw);
  col=mix(col,vec3(.36,.38,.375),mid*.26);
  // 落桩时荡开的一圈，平时每隔一阵缓慢走一次
  float w=uPulse>=0.? uPulse*1.5 : fract(uT*.055)*2.6-.4;
  float ring=exp(-pow((h-w)/.085,2.))*(uPulse>=0.?exp(-uPulse*1.1)*1.0:.34);
  col+=vec3(.95,.78,.20)*ring*(.10+.9*(1.-smoothstep(0.,2.2,abs(f-.10)/fw)));
  // 测量十字和标点
  vec2 gp=p/.215; vec2 id=floor(gp+.5); vec2 gd=(gp-id)*.215*uRect.w*uZoom; float u=uRect.w/1080.;
  float cr=min(max(abs(gd.x)-6.*u,abs(gd.y)-.7*u),max(abs(gd.y)-6.*u,abs(gd.x)-.7*u));
  col=mix(col,vec3(.20,.22,.22),(1.-smoothstep(0.,1.*u,cr))*.42);
  float hh=h21(id+7.); vec2 off=(h22(id+3.)-.5)*.13*uRect.w*uZoom; float dd=length(gd-off);
  if(hh>.80){ float bl=.55+.45*sin(uT*1.3+hh*60.); col=mix(col,vec3(.98,.78,.08),(1.-smoothstep(2.2*u,3.4*u,dd))*.95); col+=vec3(.9,.65,.1)*exp(-dd/(9.*u))*.35*bl; }
  // 雾和左上的光
  float fog=fbm(q*1.15+vec2(uT*.012,-uT*.004),5);
  col=mix(col,vec3(.835,.850,.842),smoothstep(.38,.80,fog)*.62);
  col=mix(col,vec3(.955,.955,.935),exp(-length((q-vec2(-.62,.52))*vec2(.8,1.))*1.7)*.55);
  float sh=fbm(q*.8+vec2(-uT*.016,uT*.006)+40.,3); col*=.90+.16*smoothstep(.35,.65,sh);
  col*=1.-.30*smoothstep(.45,1.15,length(q*vec2(.82,1.)));
  return col;
}`,

  // 星穹铁道：将亮未亮的天，星轨绕着那颗星转，远处是一颗行星的弧线
  starrail: `
float star(vec2 q,float s,float dens,float seed,float tw){
  vec2 g=q*s, i=floor(g), f=fract(g)-.5; vec2 r=h22(i+seed); float m=h21(i*1.7+seed);
  if(m>dens) return 0.; vec2 d=f-(r-.5)*.7; float b=h21(i+seed+5.); float R=length(d)*uRect.w/s;
  float u=uRect.w/1080.; float tk=.72+.28*sin(uT*tw*(.6+b)+b*40.);
  return (exp(-pow(R/((.65+1.25*b*b)*u),2.))+.06*exp(-R/(4.*u)))*(.25+.75*b*b)*tk; }
vec3 scene(vec2 q,vec2 p){
  float y=q.y;
  vec3 col=mix(vec3(.930,.640,.540),vec3(.610,.400,.640),smoothstep(-.52,-.16,y));
  col=mix(col,vec3(.330,.260,.590),smoothstep(-.26,.12,y));
  col=mix(col,vec3(.115,.100,.300),smoothstep(-.02,.56,y));
  vec2 w=vec2(fbm(q*1.6+vec2(uT*.010,2.),4),fbm(q*1.6+vec2(5.,uT*.008),4));
  float n=fbm(q*2.0+w*1.7+vec2(uT*.006,0.),6);
  float band=exp(-pow((q.y-q.x*.36-.10)/.30,2.));
  col+=vec3(.34,.23,.50)*smoothstep(.46,.92,n)*(.22+.75*band)*smoothstep(-.42,.05,y);
  col+=vec3(.80,.42,.50)*smoothstep(.52,.92,fbm(q*2.6-w*1.3+9.,5))*band*.42;
  float up=smoothstep(-.34,.10,y);
  float st=star(q,34.,.20,1.,1.6)*.95+star(q*RT,64.,.16,9.,2.3)*.60+star(q,120.,.12,21.,3.)*.38;
  col+=vec3(1.,.95,.90)*st*up*(1.+band*.6);
  // 星轨：绕着「星」头顶那颗星缓慢转动的长弧
  float r=length(p), a=atan(p.y,p.x); float u=1./uRect.w/uZoom;
  float N=64.; float k=r*N; float id=floor(k); float rr=(id+.5+.34*(h21(vec2(id,3.))-.5))/N;
  float hs=h21(vec2(id,11.)); float sp=(uT*.010+hs*6.283);
  float aa=mod(a-sp,6.2832); float len=.5+1.9*h21(vec2(id,17.));
  float seg_=smoothstep(0.,.02,aa)*smoothstep(len,len*.25,aa);
  float ln=1.-smoothstep(.55*u,1.5*u,abs(r-rr));
  float on=step(.42,h21(vec2(id,23.)))*smoothstep(.10,.24,r)*smoothstep(1.9,.5,r);
  col+=mix(vec3(1.,.80,.56),vec3(.86,.84,1.),hs)*ln*seg_*on*(.17+.36*hs)*smoothstep(-.42,-.02,y);
  // 行星的弧线：贴着画面下沿
  float R=2.35; vec2 pc=vec2(.34,-2.35-.395); float pd=length(q-pc)-R; float px=1./uRect.w;
  vec3 land=mix(vec3(.140,.085,.230),vec3(.300,.170,.330),smoothstep(-.18,.0,pd))+.05*(fbm(q*vec2(5.,14.),4)-.5);
  col+=vec3(1.,.62,.42)*exp(-max(pd,0.)*13.)*.34;
  col=mix(col,land,smoothstep(px,-px,pd));
  col+=vec3(1.,.78,.58)*exp(-pow(pd/(.0032),2.))*.80*(.45+.55*smoothstep(-.9,.5,q.x));
  col*=1.-.26*smoothstep(.5,1.15,length(q*vec2(.80,1.)));
  return col;
}`,

  // 鸣潮：天和海换了位置。海面压在头顶往远处铺，雨从下往上落
  wuthering: `
float wv(vec2 s){ float n=fbm(s*vec2(1.,1.)+vec2(uT*.05,uT*.10),4); float m=fbm(RT*s*1.9-vec2(uT*.07,-uT*.05),4); return (1.-abs(2.*n-1.))*.62+(1.-abs(2.*m-1.))*.38; }
vec3 scene(vec2 q,vec2 p){
  float hz=.085;
  float y=q.y;
  // 下面是天：雾
  float cl=fbm(vec2(q.x*1.1+uT*.010,y*2.6-uT*.012),6);
  vec3 sky=mix(vec3(.420,.545,.560),vec3(.800,.862,.850),smoothstep(-.62,hz,y));
  sky=mix(sky,vec3(.900,.935,.922),smoothstep(.44,.80,cl)*.55*smoothstep(-.7,-.1,y));
  sky*=.94+.10*fbm(q*vec2(2.,5.)+9.,3);
  vec3 col=sky;
  if(y>hz-.004){
    float d=max(y-hz,.0008); float z=.115/d;                         // 倒过来的海面，越靠上越近
    vec2 s=vec2(q.x*z*1.25,z*1.9);
    float e=.05+.02*z*.1;
    float h0=wv(s), hx=wv(s+vec2(e,0.)), hy=wv(s+vec2(0.,e));
    vec2 g=vec2(hx-h0,hy-h0)/e; float fade=smoothstep(9.,1.2,z);
    float sl=g.y*.55+g.x*.18;
    vec3 deep=vec3(.050,.205,.235), mid=vec3(.170,.430,.460), hi=vec3(.820,.930,.915);
    vec3 sea=mix(deep,mid,clamp(.52+sl*.62*fade,0.,1.));
    sea+=hi*pow(clamp(.27+sl*.78,0.,1.),5.)*fade*.72;
    sea=mix(sea,vec3(.760,.835,.825),exp(-d*9.5)*.96);                // 远处融进雾里
    col=mix(col,sea,smoothstep(hz-.004,hz+.012,y));
  }
  // 往上落的雨
  float rn=0.; float u=uRect.w/1080.;
  for(int i=0;i<3;i++){ float fi=float(i); float sc=26.+22.*fi; vec2 r=vec2(q.x-q.y*.115,q.y); r.x*=sc; float c=floor(r.x); float hs=h21(vec2(c,fi*7.+1.));
    float v=r.y*(1.05+.35*fi)-uT*(.34+.30*hs)*(1.+.3*fi)+hs*9.; float seg_=fract(v); float ln=.10+.16*h21(vec2(c,floor(v)+fi));
    float x=abs(fract(r.x)-.5)/sc*uRect.w; float on=step(.55,h21(vec2(c*1.3,floor(v)*2.1+fi)));
    rn+=(1.-smoothstep(.35*u,1.15*u,x))*smoothstep(1.-ln,1.,seg_)*smoothstep(1.,.985,seg_)*on*(.55-.13*fi); }
  col=mix(col,vec3(.975,1.,.995),rn*.60*smoothstep(hz+.10,hz-.04,y));
  col=mix(col,vec3(.70,.90,.90),rn*.30*smoothstep(hz-.02,hz+.10,y));
  // 从鸟的眼睛荡出去的声圈
  float r=length(p*vec2(1.,1.12)); float w=uPulse>=0.?uPulse*.95:fract(uT*.075)*1.7; float px=1.2/uRect.w;
  for(int i=0;i<4;i++){ float R=w-float(i)*.052; if(R>0.) col+=vec3(.9,1.,1.)*(1.-smoothstep(px*.4,px*1.6,abs(r-R)))*(uPulse>=0.?.8:.42)*exp(-R*1.5)*(1.-float(i)*.22); }
  col*=1.-.30*smoothstep(.45,1.15,length(q*vec2(.80,1.)));
  return col;
}`,
};

export const VS_BG = `#version 300 es
layout(location=0) in vec2 aPos; void main(){ gl_Position=vec4(aPos,0.,1.); }`;
export const bgSource = k => BG_HEAD + BG[k] + BG_MAIN;

export const VS_LAYER = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in vec2 aUV; layout(location=2) in float aA;
uniform mat4 uM; out vec2 vL; out float vA;
void main(){ vL=aUV; vA=aA; gl_Position=uM*vec4(aPos,0.,1.); }`;

export const FS_LAYER = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform vec4 uRect;
uniform float uAlpha, uTone, uMono, uDim;
uniform vec4 uRA, uRB, uRC, uCA, uCB, uCC;   // 揭示、上色的两个场：A 起点和方向，B 方式/进度/软边/毛边，C 量程/分级/噪声大小
uniform vec3 uEdge; uniform vec3 uSweep;     // 上色前沿的颜色；扫光：位置 宽 强
uniform vec4 uSw;                            // 鸣潮底板：从声源往两边鼓起来（声源x, 前沿, 时间, 中线y）
in vec2 vL; in float vA; out vec4 o;
${NOISE}
float field(vec2 L,vec4 A,vec4 B,vec4 C,out float e){
  float f=0.;
  if(B.x<1.5) f=length((L-A.xy)*A.zw)/C.x;
  else if(B.x<2.5) f=dot(L-A.xy,A.zw)/C.x;
  else if(B.x<3.5) f=(A.w-atan((A.y-L.y)*A.z,L.x-A.x))/C.x;
  else f=abs(dot(L-A.xy,A.zw))/C.x;
  if(C.y>.5) f=(floor(f*C.y)+.35*fract(f*C.y))/C.y;
  f+=(fbm(L/C.z,4)-.5)*B.w;
  float v=B.y*(1.+B.z+B.w)-B.w*.5;
  float a=1.-smoothstep(v-B.z,v,f);
  e=B.y>0.&&B.y<1.? a*smoothstep(v-B.z*2.2-.03,v-B.z*.4,f):0.;
  return a;
}
void main(){
  vec2 L=vL;
  if(uSw.w>0.){ float d=abs(L.x-uSw.x); float g=smoothstep(0.,1.,(uSw.y-d)/460.);
    g*=1.+.34*sin(d*.020-uSw.z*9.)*exp(-max(0.,uSw.y-d)/560.); if(g<.012) discard; L.y=uSw.w+(L.y-uSw.w)/g; }
  vec2 uv=(L/uSize-uRect.xy)/(uRect.zw-uRect.xy);
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) discard;
  vec4 c=texture(uTex,uv,-.6);
  float a=uAlpha*vA, e=0.;
  if(uRB.x>.5) a*=field(L,uRA,uRB,uRC,e);
  if(a*c.a<.002) discard;
  float k=1.-uMono, e2=0.;
  if(uCB.x>.5) k=max(k,field(L,uCA,uCB,uCC,e2));
  vec3 col=mix(vec3(uTone)*c.a,c.rgb,k);
  col+=uEdge*(e2+e*.7)*c.a*.85;
  float lum=dot(c.rgb,vec3(.299,.587,.114));
  float s=(L.x+L.y*.42)/(uSize.x+uSize.y*.42);
  float b=exp(-pow((s-uSweep.x)/uSweep.y,2.))*uSweep.z;
  col+=b*(c.a*.10+lum*.55)*k;
  col=min(col,vec3(c.a)*1.0+col*0.);
  o=vec4(col*(1.-uDim),c.a)*a;
}`;
