// 半透明层：玻璃、光柱、雨丝、溅花、滴水、水珠、泡沫、航迹
import { COMMON } from './glsl.js';
const ZT = /* glsl */`uniform sampler2D uZ; float sceneZ(){return texture(uZ,gl_FragCoord.xy/vec2(textureSize(uZ,0))).r;}`;
const OUT = /* glsl */`layout(location=0) out vec4 oCol;`;

export const glassVS = /* glsl */`
in vec4 aCol; out vec3 vW,vN; out vec2 vU; out vec4 vC; out float vZ;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vU=uv; vC=aCol; vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v; }`;
export const glassFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec3 vW,vN; in vec2 vU; in vec4 vC; in float vZ;
void main(){ if(vZ>sceneZ()+.004) discard; vec3 N=normalize(vN),V=normalize(uCam-vW); if(dot(N,V)<0.) N=-N; float fr=pow(1.-sat(dot(N,V)),2.4); float cv=sunVis(vW);
  float umb=step(.75,vC.a); // 伞面
  vec3 R=reflect(-V,N); vec3 sk=skyBase(normalize(vec3(R.x,abs(R.y),R.z)),0.); vec3 c=mix(vC.rgb,sk,.65); float a=mix(.055,.17,umb)+fr*mix(.46,.70,umb); if(umb>.5){ float w8=texture(uNoise,vU*vec2(.35,.9)).r; c=mix(c,vec3(1.,1.03,1.),smoothstep(.52,.54,w8)*.6); a+=smoothstep(.52,.54,w8)*.14; }
  // 斜向玻璃反光带
  float s=vU.x+vU.y*.62; float n=texture(uNoise,vec2(s*.10,.4)).r; float st=smoothstep(.548,.556,n)*(1.-umb); a=max(a,st*(.17+.12*fr)); c=mix(c,vec3(1.,1.,.985),st*.8);
  // 雨珠与流痕
  if(vC.a>.2){ float sc=mix(5.2,15.,umb); vec2 q=vU*sc,g=floor(q); vec2 h=hash22(g+floor(vC.a*17.)); float per=5.+h.x*9.; float t=fract(uTime/per+h.y); vec2 f=fract(q)-.5-(h-.5)*.5; float r=(.05+.13*h.x*h.x)*mix(1.,1.4,umb)*smoothstep(0.,.35,t)*(1.-smoothstep(.93,1.,t))*step(h.y,mix(.40,.62,umb)); float dd=length(f*vec2(1.,.88)); float fw=fwidth(q.x)+.001; float dm=(1.-smoothstep(r-fw,r+fw,dd))*smoothstep(.5,.18,fw); 
    float rimd=(1.-smoothstep(0.,fw+.03,abs(dd-r*.8)))*dm; float gl=1.-smoothstep(r*.28,r*.28+fw,length(f-vec2(-.32,.34)*r)); a=max(a,dm*mix(.24,.34,umb)); c=mix(c,vec3(.93,.985,.98),dm*.5); c=mix(c,vec3(.52,.70,.74),rimd*.6); c=mix(c,vec3(1.25,1.18,.98),gl*dm*(.35+.65*cv)); a=max(a,gl*dm*mix(.62,.95,umb)*smoothstep(.22,.06,fw));
    if(umb<.5){ vec2 q2=vec2(vU.x*4.2,vU.y*.9+uTime*(.05+.12*hash11(floor(vU.x*4.2)))); float h3=hash11(floor(q2.x)+floor(q2.y)*17.); float tx=abs(fract(q2.x)-.5-(h3-.5)*.5+.05*sin(vU.y*14.+h3*9.)); float ty=fract(q2.y); float tr=step(.62,h3)*(1.-smoothstep(.022,.045,tx))*smoothstep(.0,.6,ty)*(1.-smoothstep(.6,.64,ty)); a=max(a,tr*.30); c=mix(c,vec3(.97,1.,.99),tr*.7); } }
  if(umb>.5){ float seg=abs(fract(vU.x/1.0)-.5); }
  vec3 Hh=normalize(uSun+V); float sp=pow(sat(dot(N,Hh)),mix(260.,110.,umb)); float hs=smoothstep(.35,.6,sp); hs*=mix(1.,.42*smoothstep(.44,.50,texture(uNoise,vU*vec2(.9,.22)+.3).r),umb); c=mix(c,vec3(1.3,1.24,1.06),hs*cv); a=max(a,hs*.85*cv);
  oCol=vec4(mood(c),sat(a)); }`;

// 光柱：仿射变形的盒体，在局部坐标里求视线穿过的厚度
export const shaftVS = /* glsl */`
in vec4 aInst; flat out vec4 vI; out vec3 vL,vW; flat out vec3 vCL; out float vZ; flat out mat4 vIM;
void main(){ mat4 M=modelMatrix*instanceMatrix; vIM=inverse(M); vI=aInst; vec4 w=M*vec4(position,1.); vL=position; vW=w.xyz; vCL=(vIM*vec4(cameraPosition,1.)).xyz; vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v; }`;
export const shaftFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
flat in vec4 vI; in vec3 vL,vW; flat in vec3 vCL; in float vZ; flat in mat4 vIM; uniform vec3 uCamF;
void main(){ vec3 V=normalize(vW-uCam); float zS=sceneZ()/max(dot(V,uCamF),.05); vec3 dl=(vIM*vec4(V,0.)).xyz; vec3 o=vCL;
  vec3 a=(vec3(-.5)-o)/dl,b=(vec3(.5)-o)/dl; vec3 mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,zS)); if(t1<=t0) discard;
  float s=0.; float big=step(.5,vI.w); const int NS=7; 
  for(int i=0;i<NS;i++){ float t=mix(t0,t1,(float(i)+.5)/float(NS)); vec3 q=o+dl*t; vec2 e=.5-abs(q.xz); float ed=mix(smoothstep(0.,.05,min(e.x,e.y)),smoothstep(0.,.32,e.x)*smoothstep(0.,.32,e.y),big); float st=texture(uNoise,vec2(q.x*.33+q.z*.21+vI.x,vI.x*3.7)).r; st=mix(.62+.5*smoothstep(.44,.54,st),smoothstep(.36,.60,st),big); s+=ed*st*mix(1.,smoothstep(-.5,.1,q.y),0.)*mix(smoothstep(-.52,-.30,q.y),smoothstep(-.5,-.15,q.y)*smoothstep(.5,.2,q.y),big); }
  s/=float(NS); float th=(t1-t0); vec3 wm=uCam+V*mix(t0,t1,.5); float cv=sunVis(wm);
  float al=(1.-exp(-th*vI.z))*s*vI.y*cv; al=mix(al,floor(al*14.+.5)/14.,.35);
  // 光柱里闪烁的微尘/雨星
  vec3 c=vec3(1.,.935,.735); if(big<.5){ al=min(al*2.1,.60)*mix(.45,1.,smoothstep(.3,3.2,(t0+t1)*.5)); oCol=vec4(vec3(1.02,.93,.68)*al,al*.90); return; } // 室内光柱：重叠时收敛到淡金色，不冲成死白
  oCol=vec4(c*al,al*.18); }`;

export const rainVS = /* glsl */`
${COMMON}
in vec4 aSeed; uniform sampler2D uHeight; uniform vec4 uHeightR; uniform vec3 uRainBox; uniform vec3 uRainC; uniform float uNear,uResY; out vec2 vQ; out float vA; out float vZ; out float vWarm;
void main(){ vec3 q=aSeed.xyz; float sp=mix(12.5,16.,aSeed.w); vec3 B=uRainBox; vec3 c=uRainC;
  float y=mod(q.y*B.y-uTime*sp-c.y+B.y*.5,B.y)+c.y-B.y*.5; vec2 xz=mod(q.xz*B.xz-c.xz+B.xz*.5,B.xz)+c.xz-B.xz*.5;
  float g=windAt(xz); vec2 sl=uGustDir*(.16+.34*min(g,1.5)); vec2 xz2=xz-sl*(y-2.);
  vec3 p=vec3(xz2.x,y,xz2.y); float hm=textureLod(uHeight,(p.xz-uHeightR.xy)*uHeightR.zw,0.).r; bool inB=abs(p.x)<24.6&&abs(p.z)<24.6; float gnd=inB?max(hm,0.):-9.;
  vec3 dir=normalize(vec3(-sl.x,1.,-sl.y)); float L=mix(.42,.92,fract(aSeed.w*7.3))*mix(1.,.62,uNear);
  float vis=step(fract(aSeed.w*13.7),mix(.10,1.,uRain))*step(gnd,p.y); 
  vec3 vd=normalize(p-uCam); vec3 side=normalize(cross(dir,vd)); float dz=dot(p-uCam,-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])); float px=dz/(projectionMatrix[1][1]*uResY*.5); float w=max(mix(.0085,.0032,uNear),px*.62); 
  vec3 P=p+dir*(position.y+.5)*L+side*position.x*w; vQ=vec2(position.x,position.y+.5); float cv=sunVis(p); float gl=texture(uNoise,p.xz*.021+vec2(p.y*.013,uTime*.01)).r; float beam=smoothstep(.50,.60,gl);
  vA=vis*mix(.30,.62,beam)*mix(.62,1.,cv)*clamp(mix(.0085,.0032,uNear)/w+.30,0.,1.)*mix(smoothstep(2.2,6.5,dz),smoothstep(.7,2.6,dz),uNear)*(1.-smoothstep(70.,130.,dz)); vWarm=mix(.35,1.,beam)*cv; vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; gl_Position=projectionMatrix*v; if(vA<.01) gl_Position=vec4(2.,2.,2.,1.); }`;
export const rainFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec2 vQ; in float vA; in float vZ; in float vWarm;
void main(){ if(vZ>sceneZ()) discard; float a=smoothstep(1.,.2,abs(vQ.x)*2.)*smoothstep(0.,.10,vQ.y)*smoothstep(1.,.35,vQ.y); vec3 c=mix(vec3(.93,.985,.99),vec3(1.16,1.06,.76),vWarm); oCol=vec4(mood(c),a*vA*(1.-.5*uDark)); }`;

// 溅花 + 地面小圆环
export const splashVS = /* glsl */`
${COMMON}
in vec4 aSeed; uniform sampler2D uHeight; uniform vec4 uHeightR; out vec2 vQ; out float vT,vZ,vCv; flat out float vK; flat out vec2 vH; uniform vec3 uRainC;
void main(){ float per=.55+aSeed.w*.5; float t=uTime/per+aSeed.z*9.; float cyc=floor(t); t=fract(t); vec2 h=hash22(aSeed.xy*531.+cyc*7.13); vH=h; vec2 xz=h*48.-24.; if(aSeed.w>.62) { xz=uRainC.xz+(h-.5)*13.; }
  float y=textureLod(uHeight,(xz-uHeightR.xy)*uHeightR.zw,0.).r; float vis=step(hash21(aSeed.xy*91.+cyc),mix(.12,1.,uRain))*step(.25,y)*step(max(abs(xz.x),abs(xz.y)),24.)*step(y,9.);
  for(int i=0;i<4;i++){ vec2 o=vec2(i<2?.13:0.,i<2?0.:.13)*((i&1)==0?1.:-1.); vis*=step(abs(textureLod(uHeight,(xz+o-uHeightR.xy)*uHeightR.zw,0.).r-y),.12); } // 只落在平整的面上，不挂在电线、栏杆、飞鸟上
  vK=step(.5,position.z); float s=mix(.058,.088,aSeed.w); vec3 P; vec3 b=vec3(xz.x,y+.006,xz.y);
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); if(vK>.5) P=b+vec3(position.x*s*2.1,.004,position.y*s*2.1); else P=b+R*position.x*s*1.55+vec3(0.,(position.y+.5)*s*1.35,0.);
  vQ=position.xy; vT=t; vCv=sunVis(b); vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; gl_Position=projectionMatrix*v; if(vis<.5||vZ>38.) gl_Position=vec4(2.,2.,2.,1.); }`;
export const splashFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec2 vQ; in float vT,vZ,vCv; flat in float vK; flat in vec2 vH;
void main(){ if(vZ>sceneZ()+.03) discard; float a=0.; float t=vT*2.2; if(t>1.) discard; if(vK>.5){ float d=length(vQ)*2.; float f=fwidth(d); a=(1.-smoothstep(0.,f+.10,abs(d-t*.9)))*(1.-t)*.55; }
  else { vec2 q=vQ+vec2(0.,.5); float f=fwidth(q.x)*.7+.004; for(int i=0;i<4;i++){ float h=hash11(float(i)*5.3+vH.x*91.+vH.y*37.); if(i==3&&h>.5) break; float an=(float(i)-1.35)*.58+(h-.5)*.45; vec2 dr=vec2(sin(an),cos(an)); float len=mix(.34,.80,fract(h*7.7))*mix(1.,.72,abs(an)); float r1=len*(1.-(1.-t)*(1.-t)),r0=r1*smoothstep(.05,.95,t); vec2 g=q-vec2(dr.x*.10,.02); float s=dot(g,dr); float d=abs(dot(g,vec2(dr.y,-dr.x))+.06*s*s*sign(an)); float u=(s-r0)/max(r1-r0,.001); float w=.030*sat(u*1.4+.25)*(1.-.5*t)*smoothstep(1.02,.90,u); a=max(a,(1.-smoothstep(w,w+f,d))*step(0.,u)*step(u,1.02)); } a*=.70*(1.-t*t*t); } // 细而快的水冠：三四道收尖的笔触
  oCol=vec4(mood(mix(vec3(.95,.99,.99),vec3(1.2,1.12,.90),vCv*.7)),a); }`;

// 滴水：积聚 → 拉长 → 落下 → 小水花；emitter: 位置 + 落点高
export const dripVS = /* glsl */`
${COMMON}
in vec4 aEm; in vec2 aPh; out vec2 vQ; out float vA,vZ,vK; 
void main(){ vec3 e=(modelMatrix*vec4(aEm.xyz,1.)).xyz; float H=max(e.y-aEm.w,.05); float per=mix(2.2,6.5,aPh.x)/mix(.55,1.35,uRain); float tt=uTime/per+aPh.y; float cyc=floor(tt); float t=fract(tt)*per; float hang=per*.72; float fall=sqrt(2.*H/9.8); vec3 p=e; float sz=.011; vec2 st=vec2(1.); vA=1.; vK=0.;
  if(t<hang){ float a=t/hang; sz=mix(.003,.013,smoothstep(0.,1.,a)); st=vec2(1.,1.+.45*smoothstep(.8,1.,a)); p.y-=sz*.6; }
  else { float f=t-hang; if(f<fall){ p.y-=4.9*f*f; st=vec2(.72,1.5+f*2.6); sz=.0115; } else { float g=(f-fall)/.32; if(g>1.) vA=0.; p.y=aEm.w+.012; vK=1.; sz=.02+.11*g; vA=(1.-g)*.9; } }
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 P=vK>.5?p+vec3(position.x,0.,position.y)*sz*2.:p+(R*position.x*st.x+vec3(0.,1.,0.)*position.y*st.y)*sz*2.;
  vQ=position.xy*2.; vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; float px=vZ*.0007; if(vZ>34.) vA=0.; gl_Position=projectionMatrix*v; if(vA<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
export const dripFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec2 vQ; in float vA,vZ,vK;
void main(){ if(vZ>sceneZ()+.02) discard; float d=length(vQ); float f=fwidth(d); if(vK>.5){ float a=1.-smoothstep(.0,.12+f,abs(d-.82)); oCol=vec4(mood(vec3(.97,1.,1.)),a*vA*.7); return; }
  float a=1.-smoothstep(1.-f*1.5,1.,d); vec3 c=mix(vec3(.80,.93,.95),vec3(.50,.70,.76),smoothstep(.45,.95,d)); float g=1.-smoothstep(.26,.26+f*1.5,length(vQ-vec2(-.28,.34))); c=mix(c,vec3(1.35,1.24,.98),g); oCol=vec4(mood(c),a*vA*mix(.78,1.,g)); }`;

// 附着水珠（伞、灯罩、船舷、鱼箱）
export const beadVS = /* glsl */`
${COMMON}
in vec4 aEm; in vec4 aNr; out vec2 vQ; out float vZ,vA,vTw;
void main(){ vec3 e=(modelMatrix*vec4(aEm.xyz,1.)).xyz; vec3 n=normalize(mat3(modelMatrix)*aNr.xyz); float h=aNr.w; float gr=fract(uTime*.045+h*7.); float sz=aEm.w*mix(.62,1.,smoothstep(0.,.8,gr))*(1.-smoothstep(.96,1.,gr)); vec3 V=normalize(uCam-e); vec3 X=normalize(cross(abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0),n)),Y=cross(n,X); vec3 P=e+n*sz*.35+(X*position.x+Y*position.y)*sz*2.; vQ=position.xy*2.; vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; vA=step(.06,dot(n,V))*smoothstep(26.,16.,vZ); vTw=.55+.45*sin(uTime*(1.+2.*h)+h*40.); vTw*=sunVis(e); gl_Position=projectionMatrix*v; if(vA<.01) gl_Position=vec4(2.,2.,2.,1.); }`;
export const beadFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec2 vQ; in float vZ,vA,vTw;
void main(){ if(vZ>sceneZ()+.02) discard; float d=length(vQ),f=fwidth(d); float a=1.-smoothstep(1.-f*1.5,1.,d); vec3 c=mix(vec3(.94,.99,.985),vec3(.58,.75,.80),smoothstep(.55,1.,d+vQ.y*-.15)); float g=1.-smoothstep(.30,.30+f*1.5,length(vQ-vec2(-.30,.34))); float k=max(1.-smoothstep(0.,.5,abs(vQ.x)+abs(vQ.y)*6.),1.-smoothstep(0.,.5,abs(vQ.y)+abs(vQ.x)*6.)); c=mix(c,vec3(1.45,1.32,1.),g*(.35+.65*vTw)); oCol=vec4(mood(c),a*vA*mix(.50,1.,g)); }`;

// 卡通浪花团：消波块、岸边、船尾
export const puffVS = /* glsl */`
${COMMON}
in vec4 aEm; in vec4 aNr; // 位置, 尺寸 ; 相位, 高度, 类型
uniform float uPuffK; out vec2 vQ; out float vZ,vT,vS; flat out float vSeed;
void main(){ float per=mix(3.4,6.,aNr.x); float t=fract(uTime/per+aNr.y); vec3 e=aEm.xyz; float en=.62+.38*sin(uTime*.35+aNr.y*20.)+uPuffK*.9; float up=sin(sat(t*2.1)*3.1416)*aNr.z*en; e.y+=waveH(e.xz)+up*.16; float s=aEm.w*en*smoothstep(0.,.16,t)*(1.-smoothstep(.42,.62,t)); vT=t; vS=s; vSeed=aNr.x*17.+aNr.y*5.; vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),U=normalize(mix(vec3(0.,1.,0.),vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]),.45)); vec3 P=e+(R*position.x*1.45+U*(position.y+.16)*(1.+up*1.25))*s*1.55; vQ=position.xy*3.; vec4 v=viewMatrix*vec4(P,1.); vZ=-v.z; gl_Position=projectionMatrix*v; if(s<.01) gl_Position=vec4(2.,2.,2.,1.); }`;
export const puffFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec2 vQ; in float vZ,vT,vS; flat in float vSeed;
void main(){ if(vZ>sceneZ()+.05) discard; vec2 q=vQ; float f=fwidth(q.x); vec2 h0=hash22(vec2(vSeed,vSeed*1.7+floor(vSeed)));
  float n=texture(uNoise,q*.10+vSeed*.37+vec2(0.,-vT*.10)).a-.5, n2=texture(uNoise,q*.27+vSeed).r-.5; q+=vec2(n,n2)*.16; float gone=smoothstep(.24,.60,vT); float a=0.,edge=0.; vec3 c=vec3(0.);
  for(int i=0;i<7;i++){ float fi=float(i); vec2 h=hash22(vec2(fi*3.1+vSeed*5.,vSeed+fi)); float k=(fi<4.?fi/3.:(fi-4.+.5)/3.)*2.-1.; float back=step(fi,3.5); // 后排四瓣高、前排三瓣低：一团“もくもく”的浪花
    float grow=sat(vT*7.-h.x*.7); grow*=1.-smoothstep(.10+.45*h.y,.55+.45*h.y,gone)*.95; vec2 ct=vec2(k*mix(.50,.62,back)+(h.x-.5)*.16,mix(-.26,.10+.20*(1.-k*k),back)+(h.y-.5)*.12); float r=mix(.25,.36,h.y)*mix(.95,1.15,back*(1.-k*k))*grow; vec2 d=q-ct; float l=length(d)-r; float m=1.-smoothstep(-f,f,l); if(m<=0.||r<.02) continue;
    float cres=smoothstep(-f*1.5,f*1.5,length(d-vec2(-.13,.17)*r*1.6)-r*.88); float core=smoothstep(-f*1.5,f*1.5,length(d-vec2(-.13,.17)*r*2.6)-r*1.02); vec3 lc=mix(vec3(1.,1.005,.985),vec3(.835,.94,.945),cres); lc=mix(lc,vec3(.70,.865,.885),core*cres); c=mix(c,lc,m); a=max(a,m); }
  float low=smoothstep(-.52,-.44,q.y+n*.35); a*=low; // 底边贴着水面收平
  for(int i=0;i<6;i++){ float fi=float(i); vec2 h=hash22(vec2(vSeed*3.+fi*7.,fi)); float t=vT*2.4; vec2 p=vec2((h.x-.5)*.5,.1)+vec2((h.x-.5)*2.5,1.25+h.y*1.1)*t+vec2(0.,-2.35)*t*t; float r=(.030+.045*h.y)*(1.-smoothstep(.75,1.05,t))*step(.12,vT*6.); float m=(1.-smoothstep(-f,f,length((vQ-p)*vec2(1.12,.92))-r))*step(-.5,p.y); c=mix(c,vec3(1.,1.005,.99),m*(1.-a)); a=max(a,m); }
  a*=step(gone*.95-.42,n+n2*.6+.02); if(a<.02) discard; oCol=vec4(mood(c),a*.96); }`;

// 航迹泡沫带
export const ribbonVS = /* glsl */`
${COMMON}
in vec4 aR; out vec4 vR; out vec3 vW; out float vZ; void main(){ vec3 p=position; p.y=waveH(p.xz)+.018; vR=aR; vW=p; vec4 v=viewMatrix*vec4(p,1.); vZ=-v.z; gl_Position=projectionMatrix*v; }`;
export const ribbonFS = /* glsl */`
${COMMON}
${ZT}
${OUT}
in vec4 vR; in vec3 vW; in float vZ; // x 横向-1..1, y 年龄, z 类型, w 强度
void main(){ if(vZ>sceneZ()+.01) discard; vec2 p=vW.xz; if(max(abs(p.x),abs(p.y))>24.) discard; float n=texture(uNoise,p*.36+uTime*.006).r*.62+texture(uNoise,p*1.15).a*.38; float age=vR.y; float a; float x=abs(vR.x);
  if(vR.z<.5){ float th=mix(.34,.64,sat(age/16.))+x*x*.15; a=smoothstep(th,th+.02,n+.16*exp(-age*.9)); a=max(a*.95,smoothstep(1.,.45,x)*.36*exp(-age*.07)); a*=1.-smoothstep(13.,17.5,age); }
  else { float th=.35+.21*sat(age/10.); a=smoothstep(1.,.86,x)*smoothstep(th,th+.02,n+.10*(1.-x)); a=max(a*.92,smoothstep(1.,.0,x)*.26); a*=1.-smoothstep(7.,12.,age); }
  oCol=vec4(mood(vec3(.975,1.,.99)),a*min(1.,vR.w*1.25)); }`;
