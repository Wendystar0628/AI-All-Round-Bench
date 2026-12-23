// 万用三渲二材质：一个着色器按顶点里的材质编号画出水泥、船漆、铸铁、缆绳、木、瓦、布、海藻……
import * as THREE from 'three';
import { COMMON, SHADOW, LIGHT, GBUF_OUT } from './glsl.js';

const VS = /* glsl */`
${COMMON}
in vec4 aCol; in vec4 aD; in float aSway; uniform float uResY;
#ifdef USE_INSTANCING
in vec4 aInst; // rgb 染色, a 相位
#endif
out vec3 vW,vN,vO,vON; out vec4 vC; out vec2 vU; flat out vec4 vD; out float vZ; out float vSw;
#ifdef SKINBEND
uniform vec4 uBend; 
#endif
void main(){
  vec3 p=position,n=normal; int k=int(aD.x+.5);
  vC=aCol; vU=uv; vD=aD; vO=p; vON=n; vSw=aSway;
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix; vC.rgb*=aInst.rgb; vD.y=mod(aD.y+floor(aInst.a*251.),250.)+4.; vO+=aInst.a*37.;
  #endif
  vec4 w=M*vec4(p,1.); vec3 wn=normalize(mat3(M)*n);
  if(aSway>0.){
    float g=windAt(w.xz),gu=gustAt(w.xz); vec3 dir=vec3(uGustDir.x,0.,uGustDir.y),per=vec3(-uGustDir.y,0.,uGustDir.x);
    float ph=w.x*1.3+w.z*1.7+w.y*.9;
    if(k==11){ w.xyz+=dir*aSway*(g*.34+.10*gu*sin(uTime*3.1+ph*.35))+vec3(sin(uTime*1.9+ph*2.),sin(uTime*2.3+ph*2.6)*.6,cos(uTime*1.7+ph*1.8))*aSway*(.014+.05*gu); }
    else if(k==26){ // 水下植物
      float a=aSway*aSway; w.x+=a*(.16*sin(uTime*.9+ph*.6)+.07*sin(uTime*1.7+ph)); w.z+=a*(.13*cos(uTime*.75+ph*.5)); }
    else if(k==31){ // 旗：aSway 为到旗杆的距离
      float s=sat(.30+g*.62), sl=sqrt(max(0.,1.-s*s)); 
      w.xyz-=dir*aSway*(1.-s); w.y-=aSway*sl*.92;
      w.xyz+=per*sin(aSway*5.2-uTime*(5.+4.*gu)+vD.y)*aSway*(.07+.13*g); w.y+=cos(aSway*4.2-uTime*(6.+4.*gu))*aSway*.05*g; }
    else { // 渔网、浮球绳串、雨衣等悬挂物
      w.xyz+=dir*aSway*(g*.42+.16*g*sin(uTime*(1.8+.5*sin(vD.y))+ph*.55))+per*aSway*.10*g*sin(uTime*2.3+ph*.8); w.y+=aSway*g*.10; }
  }
  #ifndef DEPTH_PASS
  if(k==32){ float dz=-(viewMatrix*w).z; w.xyz+=wn*max(0.,dz/(projectionMatrix[1][1]*uResY*.5)*.72-.013); } // 细电线：远看保持最小线宽
  #endif
  vW=w.xyz; vN=wn; vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v;
}`;

const FS = /* glsl */`
${COMMON}
in vec3 vW,vN,vO,vON; in vec4 vC; in vec2 vU; flat in vec4 vD; in float vZ; in float vSw;
uniform sampler2D uAtlas,uLeaf;
uniform float uClipY,uClipS;
#ifdef DEPTH_PASS
layout(location=0) out vec4 oCol;
void netTest(){
  vec2 u=vU; float fw=max(fwidth(u.x),fwidth(u.y)); u/=exp2(max(0.,ceil(log2(fw*7.))));
  vec2 q=vec2(u.x+u.y,u.x-u.y),f=abs(fract(q)-.5); if(min(f.x,f.y)>.10) discard; }
void main(){
  int k=int(vD.x+.5); if(k==11&&texture(uLeaf,vU).a<.5) discard; if(k==19) netTest();
  oCol=vec4(vW.y,0.,0.,1.); }
#else
${SHADOW}
${LIGHT}
${GBUF_OUT}
uniform sampler2D uMirQ,uGround,uHeight; uniform mat4 uMirQM; uniform float uMirOn; uniform vec4 uHeightR;
uniform float uWake;
vec4 nz(vec2 p){return texture(uNoise,p);}
// 水彩式色块：阈值内为平涂，边缘有一圈颜料沉积
vec2 wc(float n,float th){float a=smoothstep(th,th+.018,n);float e=1.-smoothstep(0.,.030,abs(n-th-.012));return vec2(a,e);}
float line(float d,float w){float f=fwidth(d);return 1.-smoothstep(w-f*.5,w+f,abs(d));}
vec3 rustCol(float n){return n>.64?vec3(.60,.41,.31):n>.47?vec3(.745,.50,.36):vec3(.86,.655,.49);}
vec4 mirQ(vec3 w,vec2 off,float lod){vec4 c=uMirQM*vec4(w,1.);vec2 u=c.xy/c.w*.5+.5+off;return textureLod(uMirQ,u,lod);}
float ripples(vec2 p,float sc,float dens){ // 雨点同心涟漪
  float o=0.; p*=sc;
  for(int l=0;l<2;l++){ vec2 q=p+float(l)*vec2(3.7,8.1),c=floor(q),f=fract(q)-.5; float h=hash21(c+float(l)*19.); float per=1.5+h*1.4; float t=uTime/per+h*7.; float cyc=floor(t); t=fract(t);
    vec2 r=hash22(c+cyc*3.1+float(l)*7.)-.5; if(hash21(c+cyc*1.7+3.)>dens) continue; float d=length(f-r*.36); float R=t*.32; float fw=fwidth(d)*1.1+.008;
    float a=(1.-t); o+=a*(1.-smoothstep(0.,fw,abs(d-R)))+a*.6*(1.-smoothstep(0.,fw,abs(d-R*.55))); }
  return sat(o);
}
void main(){
  if((vW.y-uClipY)*uClipS<0.) discard;
  int k=int(vD.x+.5),fl=int(vD.w+.5); bool bNoN=(fl&1)!=0,bIn=(fl&2)!=0,bDry=(fl&4)!=0,bNoL=(fl&8)!=0,bThin=(fl&16)!=0;
  float em=vD.z/255.,par=vC.a,indoor=bIn?1.:0.; vec3 base=vC.rgb,N=normalize(vN),V=normalize(uCam-vW);
  if(!gl_FrontFacing) N=-N;
  vec3 an=abs(vON); vec2 tp=an.y>max(an.x,an.z)?vO.xz:an.x>an.z?vO.zy:vO.xy; bool top=vON.y>.7;
  float gloss=0.,gp=24.,rim=.10,alphaLine=1.,shMul=1.; vec3 add=vec3(0.); float lineA=bNoL?0.:bThin?.55:1.;
  vec4 n1=nz(tp*.093),n2=nz(tp*.41+.31),n3=nz(tp*1.9);
  bool rainOut=!bIn&&!bDry;
  float wetUp=rainOut?smoothstep(.55,.9,N.y):0.;
  if(k==9||k==10){ vec4 t=texture(uAtlas,vU); if(k==9&&par>.99&&t.r<.5+.25*n1.r) discard; base*=t.rgb; if(k==9){ base*=.97+.06*n2.r; gloss=.12; } }
  if(k==1||k==27||k==17||k==16||k==23){ // 水泥
    vec2 s=wc(n1.r,.55),s2=wc(n2.a,.60);
    base*=.965+.075*n1.a; base=mix(base,base*vec3(.895,.93,.935),s.x*.8); base*=1.-.055*s.y; base=mix(base,base*vec3(.945,.965,.965),s2.x*.7);
    float g=n3.b; base*=1.-.10*smoothstep(.70,.74,g)+.05*smoothstep(.27,.24,g);
    gloss=.16; gp=14.;
  }
  if(k==27||k==17){ // 岸壁：潮位线、湿痕、水垢
    vec2 q=an.x>an.z?vW.zy:vW.xy; float wv=(nz(vec2(q.x*.21,q.y*.05)).r-.5)*.62+(nz(q*.8).a-.5)*.14; float y=vW.y+wv;
    float dry=step(23.70,max(abs(vW.x),abs(vW.z)))*step(vW.x,16.); y=mix(y,max(y,.50+.62*(nz(q*vec2(.061,.10)+.37).r*.65+nz(q*vec2(.23,.31)).a*.35-.5)),dry); float run=smoothstep(.60,.66,nz(vec2(q.x*.33,q.y*.018+.4)).r); base=mix(base,base*vec3(.80,.83,.80),run*smoothstep(-.4,1.2,vW.y)*.65);
    base=mix(base,base*vec3(.85,.895,.895),smoothstep(1.06,1.03,y)); base=mix(base,base*vec3(.86,.93,.90),smoothstep(.68,.65,y));
    base*=1.+.10*smoothstep(.05,.0,abs(y-1.09));
    float tf=1.-.62*smoothstep(.5,.85,N.y); base=mix(base,base*vec3(.66,.79,.72),smoothstep(.34,.30,y)*tf); base=mix(base,vec3(.33,.47,.42),.62*tf*smoothstep(.12,.07,y)*smoothstep(-.85,-.35,y));
    base=mix(base,base*vec3(.80,.94,.90),smoothstep(-.5,-1.4,y)); gloss=mix(.10,.5,smoothstep(1.1,.2,y)*smoothstep(-.3,.1,vW.y)); gp=20.;
  }
  if(k==2){ // 白船漆：干净色面 + 局部磨损锈迹
    float a=par; float r=nz(tp*.36+vD.y*.013).r*.62+nz(vec2(tp.x*1.3,tp.y*.13)+vD.y*.017).a*.38; float th=.82-a*.17; vec2 s=wc(r,th);
    base*=.985+.03*n1.a; float drip=smoothstep(.62,.68,nz(vec2(tp.x*.9,tp.y*.045)+.17).r)*a; base=mix(base,base*vec3(.95,.92,.87),drip*.45*smoothstep(.2,-.2,N.y));
    base=mix(base,mix(vec3(.90,.76,.62),rustCol(n2.r),smoothstep(.0,.35,(r-th)*9.)),s.x); gloss=mix(.55,.05,s.x); gp=46.; rim=.16; }
  if(k==3){ float r=nz(tp*.55+vD.y*.011).r*.6+n2.a*.4; vec2 s=wc(r,.74-par*.52); base*=.96+.08*n1.a; base=mix(base,rustCol(nz(tp*.9).r+.05*(n3.b-.5)),s.x); base*=1.-.10*s.y; gloss=mix(.35,.06,s.x); gp=26.; }
  if(k==4){ base*=.90+.20*n2.a; base=mix(base,vec3(.40,.33,.30),smoothstep(.70,.72,n2.r)*.22); gloss=.0; rim=.30; }
  if(k==5){ vec2 q=par<.5?tp:tp.yx; float g=nz(vec2(q.x*.07,q.y*1.05)+vD.y*.031).r; vec2 s=wc(g,.52); base*=mix(1.05,.90,s.x)*(1.-.07*s.y); base*=1.-.16*smoothstep(.70,.735,nz(vec2(q.x*.16,q.y*2.4)+vD.y*.07).a); gloss=.14; }
  if(k==6){ base*=.90+.20*hash11(vD.y+floor(vU.x*0.)); base*=.95+.1*n2.r; gloss=.42; gp=30.; }
  if(k==7){ float tw=fract(vU.x*mix(5.,26.,par)+vU.y*1.); float f=smoothstep(.0,.16,tw)*smoothstep(1.,.80,tw); base*=mix(.76,1.05,f); base*=.93+.14*nz(vec2(vU.x*1.7,vU.y*.6)).b; 
    float wet=smoothstep(.34,.12,vW.y+(n2.r-.5)*.12); base=mix(base,base*vec3(.50,.50,.52),wet); gloss=.08+.3*wet; rim=.05; }
  if(k==8){ base*=.92+.16*n2.r; gloss=.25; gp=12.; rim=.2; }
  if(k==11){ vec4 t=texture(uLeaf,vU); if(t.a<.5) discard; base*=mix(.86,1.10,t.r); base*=.94+.12*n1.a; rim=.0; lineA=.0; gloss=.0; }
  if(k==12){ // 海床：粗砂 + 碎石
    vec4 a=nz(vW.xz*.12),b=nz(vW.xz*.9); base*=.90+.2*a.r; vec2 s=wc(a.a,.54); base=mix(base,base*vec3(.84,.90,.88),s.x); base*=1.-.18*smoothstep(.62,.66,b.b); base*=1.+.14*smoothstep(.30,.26,b.b); float rp=sin((vW.x+vW.z*.35+a.r*3.)*5.2); base*=1.-.05*smoothstep(.55,.75,rp); lineA=.0; }
  if(k==13){ vec2 s=wc(n1.r,.60); base=mix(base,base*vec3(.93,.945,.925),s.x); base*=1.-.03*s.y; base*=.98+.04*n2.a; }
  if(k==14){ gloss=.85; gp=60.; rim=.2; base*=.98+.04*n2.r; }
  if(k==16){ // 堤岸地面：接缝、裂纹、水渍、水洼与天光反射
    vec2 p=vW.xz; vec4 G=texture(uGround,(p+24.)/48.); 
    vec2 jt=abs(fract(vec2(p.x+1.,p.y)/vec2(4.,3.4))-.5); float jl=min((.5-jt.x)*4.,(.5-jt.y)*3.4); float j=line(jl,.018); base*=1.-.30*j; base*=1.-.08*smoothstep(.16,.02,jl);
    float slab=hash21(floor(vec2(p.x+1.,p.y)/vec2(4.,3.4))); base*=.965+.06*slab;
    float cr=nz(p*.045+7.).g; float ck=smoothstep(.975,.992,cr)*smoothstep(.50,.60,nz(p*.05).a); base*=1.-.30*ck;
    float wetn=nz(p*.052+.3).r*.72+nz(p*.21).a*.28; vec2 wt=wc(wetn,.47); base=mix(base,base*vec3(.825,.875,.89),wt.x*.80); base*=1.-.05*wt.y;
    base=mix(base,G.gba,step(.02,abs(G.g-G.b)+abs(G.b-G.a))*0.);
    float pd=G.r+(nz(p*.6).r-.5)*.10; float pud=smoothstep(.50,.515,pd); float edge=smoothstep(.40,.50,pd)*(1.-pud);
    base=mix(base,base*vec3(.80,.86,.88),edge*.9);
    float fr=pow(1.-sat(dot(N,V)),2.2); vec3 sk=skyBase(reflect(-V,vec3(0.,1.,0.)),0.);
    if(uMirOn>.5){
      vec2 d=vec2(nz(p*.35+uTime*.02).r-.5,nz(p*.31-uTime*.017).a-.5);
      vec4 soft=mirQ(vW,d*.03,4.2); vec3 sc=mix(sk,soft.rgb/max(soft.a,.02),sat(soft.a)); base=mix(base,sc*vec3(.90,.95,.955),(.17+.42*fr)*(.55+.45*wt.x));
      if(pud>0.){ float rp=ripples(p,2.6,.20+.55*uRain); vec4 m=mirQ(vW,d*.008+rp*.006,0.8); vec3 mc=mix(sk*vec3(.92,.975,.985),m.rgb*vec3(.86,.945,.96),smoothstep(.35,.6,m.a)); vec3 pc=mix(base*vec3(.70,.80,.83),mc,.60+.34*fr); pc+=rp*vec3(.20,.21,.20); base=mix(base,pc,pud); add+=pud*0.; }
    }
    gloss=mix(.24,.34,pud); gp=mix(22.,260.,pud); lineA=.0;
    shMul=mix(1.,.55+.45*1.,pud);
  }
  if(k==23){ // 仓库湿地面
    vec2 p=vW.xz; float w=nz(p*.11+.63).r*.7+nz(p*.4).a*.3; vec2 wt=wc(w,.47); base=mix(base,base*vec3(.80,.87,.89),wt.x*.8);
    float gr=line(abs(fract(p.x/2.7)-.5)*2.7,.03); base*=1.-.14*gr; float pud=smoothstep(.555,.57,w);
    if(uMirOn>.5){ vec2 d=vec2(nz(p*.4).r-.5,nz(p*.37).a-.5); vec4 m=mirQ(vW,d*.012,1.2); vec4 s2=mirQ(vW,d*.03,4.); base=mix(base,mix(vec3(.82,.92,.93),s2.rgb/max(s2.a,.02),sat(s2.a)),.22+.2*wt.x); base=mix(base,mix(vec3(.88,.95,.95),m.rgb,m.a)*.97,pud*.66); }
    gloss=.75; gp=50.; lineA=.0; }
  if(k==18){ // 护轮坎：黄黑斜纹 + 自然磨损
    float s=vO.x+vO.z+vO.y*1.0; float st=fract(s*1.18); float f=fwidth(s*1.18); float bk=smoothstep(.5-f,.5+f,st)*(1.-smoothstep(1.-f,1.,st)); vec3 yel=vec3(.965,.795,.30),blk=vec3(.24,.275,.29); vec3 pc=mix(yel,blk,bk);
    float w=nz(tp*.43+.7).r*.55+nz(tp*1.3).a*.45; float ed=0.; vec2 q=wc(w,.60); vec3 cc=vec3(.80,.83,.82)*(.94+.1*n1.a); base=mix(pc*(.96+.07*n2.a),cc,q.x); base*=1.-.07*q.y; gloss=.4; gp=30.; }
  if(k==19){ vec2 u=vU; float fw=max(fwidth(u.x),fwidth(u.y)); u/=exp2(max(0.,ceil(log2(fw*7.)))); vec2 q=vec2(u.x+u.y,u.x-u.y),f=abs(fract(q)-.5); if(min(f.x,f.y)>.10) discard; lineA=0.; gloss=.0; rim=0.; shMul=1.; if(!gl_FrontFacing) base*=.88; }
  if(k==20){ base*=.88+.24*vU.y; base*=.95+.1*n1.r; lineA=0.; }
  if(k==21){ // 底座剖面
    float y=vW.y; vec2 q=an.x>an.z?vW.zy:vW.xy; float w=(nz(vec2(q.x*.05,.2)).r-.5)*.9; float yy=y+w; vec3 c1=vec3(.80,.77,.67),c2=vec3(.69,.70,.64),c3=vec3(.58,.62,.60),c4=vec3(.50,.555,.56);
    base=yy>-5.1?c1:yy>-5.55?c2:yy>-6.15?c3:c4; vec4 a=nz(q*.55); base*=.95+.1*a.r; float pb=smoothstep(.60,.63,nz(q*vec2(.8,1.3)).a); if(yy<-5.1&&yy>-5.55) base=mix(base,vec3(.80,.82,.78),pb*.7); base*=1.-.12*line(yy+5.1,.02)-.12*line(yy+5.55,.02)-.1*line(yy+6.15,.02); base*=1.-.12*smoothstep(.68,.71,nz(q*1.6).b); }
  if(k==30){ float y=vW.y; vec2 q=an.x>an.z?vW.zy:vW.xy; float w=(nz(vec2(q.x*.045,.4)).r-.5)*1.6; float d=vU.y+w*.4; vec3 c=d<.35?vec3(.50,.60,.40):d<.9?vec3(.62,.54,.42):d<2.4?vec3(.76,.66,.51):vec3(.66,.63,.56); if(d>=2.4){ float b=(y+w*.8)*.62+nz(q*vec2(.03,.11)).a*.9; float f=fract(b),i=floor(b); float h=hash11(i+19.); c=h<.35?vec3(.70,.67,.585):h<.7?vec3(.645,.64,.58):vec3(.585,.605,.57); c*=1.-.13*smoothstep(.06,.0,min(f,1.-f)); c*=1.-.07*step(.52,nz(q*vec2(.10,.9)).r); }
    base=c*(.95+.1*nz(q*.4).r); float st=nz(q*vec2(.105,.14)+.2).g,sm=smoothstep(.54,.58,nz(q*.09+.6).a); float big=(1.-smoothstep(.20,.34,st))*sm*step(.9,d); base=mix(base,vec3(.80,.79,.73)*(.94+.1*nz(q*.8).r),big*.85); base*=1.-.22*smoothstep(.10,.0,abs(st-.30))*sm*step(.9,d); }
  if(k==22){ // 波纹板
    vec3 ax=an.y>.6?(par<.5?vec3(1,0,0):vec3(0,0,1)):(an.x>an.z?vec3(0,0,1):vec3(1,0,0)); float c=dot(vO,ax)*27.; float f=fwidth(c); float amp=sat(1.8-f*1.1); vec3 wax=normalize(mat3(1.)*ax); N=normalize(N+wax*cos(c)*.62*amp); base*=1.-.10*amp*smoothstep(.2,-.9,sin(c));
    float r=nz(tp*.21).r*.6+nz(vec2(dot(vO,ax)*.8,vO.y*.05)).a*.4; vec2 s=wc(r,.655+.10*smoothstep(-.3,2.6,vO.y-1.7)); base=mix(base,rustCol(n2.r)*1.05,s.x*.62); base*=.97+.06*n1.a; gloss=.3; gp=20.; lineA=min(lineA,.8); }
  if(k==24){ base=mix(base,vec3(1.03,1.05,1.05),smoothstep(.5,.6,n2.r)*.7); gloss=1.; gp=40.; add+=vec3(.03,.06,.06); }
  if(k==31&&vU.x+vU.y>.0001){ base*=texture(uAtlas,vU).rgb; } if(k==25||k==31){ base*=.96+.08*n2.r; }
  if(k==26){ base*=.80+.36*vU.y; }
  if(k==28||k==29){ base*=.985+.03*n2.r; rim=.14; }
  if(k==33){ vec2 q=tp*.62+vD.y*.07; vec3 b3=vec3(nz(q).r,nz(q+.37).a,nz(q*1.3+.71).r)-.5; N=normalize(N+b3*1.5); float lf=nz(tp*1.15+.13).g,l2=nz(tp*1.9+.4).g; float pt=smoothstep(.47,.50,nz(tp*.34+.2).a); base*=.90+.20*nz(tp*.5).r; base=mix(base,base*vec3(1.16,1.13,.98),(1.-smoothstep(.02,.10,lf))*pt); base=mix(base,base*vec3(.80,.90,.88),(1.-smoothstep(.02,.12,l2))*(1.-pt)*.8); lineA=0.; }
  if(k==15){ base*=.97+.05*n1.a; }
  // 台面湿润
  if(wetUp>0.&&k!=16&&k!=11&&k!=33&&k!=20&&k!=12&&k!=19){ float w=smoothstep(.44,.47,n1.r); base*=1.-.07*w*wetUp; gloss+=.25*wetUp; if(k==1||k==27) { gp=mix(gp,44.,wetUp); gloss*=mix(.55,1.,w); } }
  float lit,cv; vec3 c=toon(base,N,vW,indoor,shMul,lit,cv);
  if(k==11||k==33){ float t=sat(dot(N,uSun)*.5+.5); vec3 st=vec3(.42,.66,.64),lt=mix(vec3(.93,.98,.90),vec3(1.12,1.08,.88),smoothstep(.62,.70,t)); float s=lit; vec3 b=base; c=b*mix(mix(st,vec3(.66,.84,.78),smoothstep(.42,.5,t)),mix(vec3(.80,.90,.88),lt,cv),s); }
  if(k==5&&!bIn) c=mix(base*vec3(.655,.665,.70)*mix(.86,1.,cv),c,.42+.58*lit);
  if(k==19){ c=base*mix(vec3(.80,.90,.92),mix(vec3(.9,.95,.96),vec3(1.05,1.03,.98),cv),lit*.8+.2*cv); }
  // 水下：焦散与青绿浸染
  if(vW.y<.02&&max(abs(vW.x),abs(vW.z))<23.7){ float cs=caustic(vW.xz+vW.y*.55,uTime*1.5); float up=.35+.65*sat(N.y); float wall=1.-abs(N.y); up=mix(up,.95*exp(vW.y*.42),wall); c=mix(c,vec3(.30,.63,.65),.30*(1.-lit)); c+=smoothstep(.34,.56,cs)*vec3(.17,.24,.19)*up*cv*mix(.35+.65*lit,.75+.25*lit,wall)*smoothstep(-5.5,-1.,vW.y+1.2); }
  // 岸壁与船底的水面反光（近水处、朝侧/朝下的面）
  if(vW.y>0.&&vW.y<2.6&&!bIn&&N.y<.35&&max(abs(vW.x),abs(vW.z))<23.7){ float cs=caustic(vec2(vW.x+vW.z,vW.y*1.7+vW.x*.2),uTime*1.3); c+=smoothstep(.40,.60,cs)*vec3(.07,.11,.10)*smoothstep(2.4,.2,vW.y)*cv; }
  // 天花板的粼粼反光
  if(k==15||(bIn&&N.y<-.6)){ float cs=caustic(vW.xz*1.25+vec2(uTime*.05,0.),uTime*1.25); c+=(smoothstep(.36,.50,cs)*vec3(.20,.235,.19)+smoothstep(.2,.36,cs)*vec3(.035,.06,.055))*mix(.35,1.,sunVis(vW))*(k==15?1.:.5); }
  // 高光：硬边、偏暖
  vec3 Hh=normalize(uSun+V); float sp=pow(sat(dot(N,Hh)),gp); float hs=smoothstep(.42,.60,sp*(0.75+.5*gloss)); c+=hs*gloss*vec3(.42,.38,.27)*lit*cv*(1.-.62*smoothstep(.74,1.02,dot(c,vec3(.3,.55,.15))));
  if(gloss>.3&&k!=16){ float e=skyBase(reflect(-V,N),0.).g; float f2=pow(1.-sat(dot(N,V)),3.); c=mix(c,vec3(.93,.985,.99),f2*gloss*.38); }
  float fr2=pow(1.-sat(dot(N,V)),4.); c+=fr2*rim*vec3(.55,.70,.70)*(k==16?0.:1.)*(bIn?.35:1.);
  if(em>0.){ vec3 g=base*(1.05+em*.25); if(k==10){ float sw=0.; vec2 q=vU*vec2(4096.); g*=.92+.08*sin(uTime*9.+vD.y); g+=vec3(.10,.24,.18)*smoothstep(.985,1.,sin(atan(fract(vO.x*3.7)-.5,fract(vO.y*4.1)-.5)*1.-uTime*1.4)); } c=mix(c,g,em); }
  else c+=add*0.4;
  c=mood(c); if(em>0.) c=mix(c,base*(1.05+em*.25),em*uDark*.8);
  c+=uFlash*0.;
  oCol=vec4(c,1.); oNrm=vec4(octE(N),vD.y/255.,bNoN?lineA*.45:lineA); oZ=vec4(vZ,0.,0.,1.);
}
#endif`;

const cache = new Map();
export function makeUber(U, { inst = false, depth = false, side = THREE.FrontSide } = {}) {
  const key = `${depth ? 1 : 0}|${side}|${inst ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: U, side, defines: depth ? { DEPTH_PASS: 1 } : {} });
  m.uniformsNeedUpdate = true; cache.set(key, m); return m;
}
