// 港口装配：岸桥、货轮、堆场、灯、直升机，以及它们的着色器
import * as THREE from 'three';
import { Kit } from '../geo/mesh.js';
import { T, Ry, rng } from '../geo/math.js';
import { U, raw } from '../render/core.js';
import { pick } from '../render/mech.js';
import { MATH, ATMO, LIGHTS, BRDF, ENV } from '../render/glsl.js';
import * as G from './harborgeo.js';
import { QUAY_Y, QUAY_Z, SHIP, ship, heli, HELIS, gust, sm } from './world.js';

const NHL = 48;
const COMMON = MATH + ATMO + LIGHTS + BRDF + ENV + `
uniform vec4 uHP[${NHL}],uHC[${NHL}]; uniform int uHN; uniform float uClipY; uniform vec4 uRC; uniform vec3 uRCc;
/* 港口众灯：漫反射累加，顺带给湿面高光 */
void harborLight(vec3 p,vec3 N,vec3 V,float a,out vec3 df,out vec3 sp){ df=vec3(0.); sp=vec3(0.); float nv=max(dot(N,V),.03); for(int i=0;i<uHN;i++){ vec3 v=uHP[i].xyz-p; float d2=dot(v,v); if(d2>26000.) continue; vec3 L=v*inversesqrt(d2); float k=uHP[i].w/(d2+9.)*mix(smoothstep(-.02,.30,L.y),1.,uHC[i].w)*smoothstep(26000.,9000.,d2); float nl=sat(dot(N,L)); vec3 E=uHC[i].xyz*k; df+=E*nl; vec3 H=normalize(L+V); float nh=sat(dot(N,H)),lh=sat(dot(L,H)); sp+=E*nl*min(D_ggx(a*a,nh),30.)*V_ggx(a,nv,nl)*(.04+.96*pow(1.-lh,5.)); }
  vec3 L; vec3 E; for(int i=0;i<uNL-11;i++){ E=lightAt(i,p,L); float nl=sat(dot(N,L)); if(nl>0.&&E.x>1e-4){ E*=shadow1(i,p,N); df+=E*nl; vec3 H=normalize(L+V); sp+=E*nl*min(D_ggx(a*a,sat(dot(N,H))),30.)*V_ggx(a,nv,nl)*(.04+.96*pow(1.-sat(dot(L,H)),5.)); } }
  L=uRC.xyz-p; float d2=dot(L,L); L*=inversesqrt(d2); df+=uRCc*sat(dot(N,L))/(d2+40.); float fl=sat(dot(N,uFlash.xyz)*.8+.2); df+=FLASHC*uFlash.w*fl*2.4; }
`;
const VS = MATH + `in vec3 position; in vec4 normal; in uvec4 att; uniform mat4 modelMatrix,viewMatrix,projectionMatrix;
#ifdef INST
in vec4 iP; in vec4 iC; flat out vec4 vC;
#endif
out vec3 vP,vN,vL,vLN; flat out ivec4 vA;
void main(){ vec3 p=position,n=normal.xyz;
#ifdef INST
  p.x*=iC.w; vC=iC; vL=p; vLN=n; float c=cos(iP.w),s=sin(iP.w); p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)+iP.xyz; n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
#else
  vL=p; vLN=n;
#endif
  vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=mat3(modelMatrix)*n; vA=ivec4(att); gl_Position=projectionMatrix*viewMatrix*w; }`;
const FS = COMMON + `in vec3 vP,vN,vL,vLN; flat in ivec4 vA;
#ifdef INST
flat in vec4 vC;
#endif
out vec4 o; uniform sampler2D uPort; uniform float uSeedM;
const vec3 HC[22]=vec3[22](vec3(.36,.375,.38),vec3(.34,.045,.022),vec3(.155,.165,.17),vec3(.030,.033,.037),vec3(.105,.105,.10),vec3(.012),vec3(.46,.265,.028),vec3(.018,.036,.066),vec3(.16,.022,.015),vec3(.44,.45,.44),vec3(.095,.033,.022),vec3(.010,.014,.018),vec3(1.,.70,.36),vec3(1.,.95,.86),vec3(1.,.47,.12),vec3(1.,.05,.025),vec3(.020,.070,.16),vec3(.02),vec3(.08,1.,.3),vec3(.72,.90,1.),vec3(1.,.48,.05),vec3(.012,.014,.018));
const vec3 CC[12]=vec3[12](vec3(.32,.026,.018),vec3(.018,.070,.210),vec3(.46,.115,.014),vec3(.018,.130,.062),vec3(.46,.46,.44),vec3(.150,.158,.165),vec3(.014,.150,.175),vec3(.170,.018,.020),vec3(.030,.040,.085),vec3(.50,.300,.030),vec3(.26,.085,.040),vec3(.080,.155,.240));
vec4 tr(vec3 p,vec3 n,float s){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture(uNoise,p.zy*s)*w.x+texture(uNoise,p.xz*s)*w.y+texture(uNoise,p.xy*s)*w.z; }
void main(){ if(vP.y<uClipY) discard; int id=vA.x,ex=vA.w; vec3 p=vP,V=normalize(uCam-p),N=normalize(vN); float dist=length(uCam-p),fp=max(length(dFdx(vP)),length(dFdy(vP))); float tint=float(vA.y)/255.;
  if(id==21){ // 城市
    vec2 q=abs(N.x)>.5?p.zy:p.xy; vec2 c=q/vec2(2.9,3.5),i=floor(c),f=fract(c); float h=hash12(i+tint*517.),h2=hash12(i*.37+tint*91.+7.); float fl=hash12(vec2(floor(c.y),tint*71.)); float on=step(h,mix(.10,.34,tint)*(.45+.9*step(.42,fl))); float bl=.20+.24*smoothstep(500.,1500.,dist); float w=on*smoothstep(.10,.10+bl,f.x)*smoothstep(.90,.90-bl,f.x)*smoothstep(.12,.12+bl,f.y)*smoothstep(.90,.90-bl,f.y)*(.18+1.5*h2*h2*h2+.5*step(.93,h2)); w=mix(w,on*.20,.35+.65*smoothstep(.45,1.7,fp)); w=mix(w,.10*mix(.10,.34,tint)*1.6,smoothstep(3.,7.,fp)); vec3 col=mix(vec3(1.,.62,.29),vec3(.84,.90,1.),step(.80,h2))*w*(1.1+2.2*h2)*step(.5,1.-abs(N.y)); if(tint<.004) col=vec3(1.,.06,.03)*6.*pow(sat(sin(uT*1.7+p.x)),6.)*step(.95,fract(p.y*.05)); { vec2 g=q/vec2(15.,18.)+tint*61.,gi=floor(g),gf=fract(g); gf=gf*gf*(3.-2.*gf); float gw=mix(mix(hash12(gi),hash12(gi+vec2(1.,0.)),gf.x),mix(hash12(gi+vec2(0.,1.)),hash12(gi+1.),gf.x),gf.y); col=col*.62+vec3(1.,.66,.36)*.055*gw*gw*step(.5,1.-abs(N.y)); } float hz=exp(-p.y*.013); vec3 vd=-V; vec3 bk=fogTint(vd); vec3 body=mix(bk*.72,bk,sat(1.-exp(-dist*.0009)))+vec3(.030,.017,.008)*hz*.55; float tw=exp(-dist*.00165)*(1.-uGust*.45); o=vec4(body+flashFog(vd)*.55+col*2.5*tw,1.); return; }
  if(id>=12&&id!=16&&id!=17){ vec3 e=HC[id]; float k=id==12?.7+3.2*fract(tint*7.3):id==13?(ex==9?30.*step(.94,fract(uT*.9)):19.):id==14?17.:id==15?(ex==255?7.:.5+17.*pow(sat(.5+.5*sin(uT*2.35+floor(p.x*.021)*2.)),7.)):id==18?6.:id==19?.34+.30*smoothstep(.2,.8,fract(vL.y*.37)):9.*pow(sat(.5+.5*sin(uT*6.+p.x)),4.); o=vec4(fog(e*k,p),1.); return; }
  vec3 alb=HC[id]; float ro=.42,met=0.,wet=.8; vec4 n0=tr(vL,vLN,.037),n1=tr(vL,vLN,.29); vec3 n=N; float ao=1.; vec3 emi=vec3(0.);
#ifdef INST
  { int ci=int(vC.x+.5); alb=id==1?vec3(.11,.115,.12):CC[ci]*(.75+.5*fract(vC.z*7.7)); float side=sign(vLN.z); if(ex==1||ex==4||ex==2){ // 波纹板
      float u=ex==1?vL.x/vC.w*vC.w:ex==2?vL.x:vL.z; float per=ex==2?.209:.278; float x=fract(u/per+.25); float k=smoothstep(.10,.028,fp); float s=(smoothstep(.0,.09,x)-smoothstep(.30,.39,x)); float g=(smoothstep(.02,.05,x)*(1.-smoothstep(.10,.13,x))-smoothstep(.30,.33,x)*(1.-smoothstep(.40,.43,x))); vec3 ax=abs(vLN.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.); float cy=cos(0.); vec3 wx=normalize(dFdx(vP)*dFdy(dot(vL,ax))-dFdy(vP)*dFdx(dot(vL,ax))+1e-9); vec3 T=normalize(cross(N,cross(vec3(0.,1.,0.),N))+1e-6); vec3 D=abs(N.y)>.5?vec3(0.):normalize(cross(vec3(0.,1.,0.),N))*(abs(vLN.x)>.5?-sign(vLN.x):sign(vLN.z)); n=normalize(N-D*g*.62*k); ao*=mix(.90,mix(.62,1.,s),k); alb*=mix(1.,.86+.2*s,k); }
    if(ex==3){ float sm2=smoothstep(.016,.008,abs(abs(vL.z)-.0)-.0)*step(fp,.05); alb*=1.-.6*sm2; }
    // 喷字：公司名与箱号
    float lg=vC.y; if(lg>=0.&&(ex==1||ex==4||ex==3)){ float hx=(ex==1?vL.x*side:vL.z*-sign(vLN.x)); float w2=ex==1?min(4.1,5.2*vC.w):1.; vec2 q=vec2(hx/w2*.5+.5,(vL.y-(ex==1?1.38:1.95))/(w2*.25)+.5); if(ex==1&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float c=mod(lg,2.),r=floor(lg/2.); float m=texture(uPort,vec2((q.x+c)*.5,1.-(r+1.-q.y)/16.)).r; float wr=smoothstep(.28,.45,n1.a*.6+n0.r*.4+.1); alb=mix(alb,lum(CC[ci])>.25?vec3(.03,.07,.20):vec3(.62,.62,.60),m*wr*.92); }
      vec2 q2=ex==1?vec2((hx-(6.095*vC.w-2.15))/1.75,(vL.y-2.02)/.44):vec2((hx-.12)/.95,(vL.y-1.95)/.24); if(q2.x>0.&&q2.x<1.&&q2.y>0.&&q2.y<1.){ float r=floor(vC.z*8.); float m=texture(uPort,vec2((q2.x+mod(r,4.))*.25,1.-(13.+floor(r/4.)+1.-q2.y)/16.)).r; alb=mix(alb,vec3(.62),m*.85); } }
    float rs=smoothstep(.58,.75,n1.r*.5+n0.a*.5+.16*vC.z)*(id==1?1.:.8); alb=mix(alb,vec3(.10,.038,.014),rs*.8); ro=mix(.36,.7,rs); }
#else
  if(id==7){ float y=vL.y; alb=y<1.35+.25*(n0.r-.5)?vec3(.135,.020,.014):mix(vec3(.013,.028,.055),vec3(.022,.040,.066),n0.r); alb=mix(alb,vec3(.44),smoothstep(.03,.0,abs(y-12.75)-.28)); alb=mix(alb,vec3(.05,.045,.03),smoothstep(1.9,1.35,y)*step(1.35,y)*.8);
    if(ex==1){ float hx=vLN.z>0.?vL.x:-vL.x; vec2 q=vLN.z>0.?vec2((vL.x-92.)/112.,(y-4.2)/7.):vec2((204.-vL.x)/112.,(y-4.2)/7.); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.) alb=mix(alb,vec3(.46,.47,.46),texture(uPort,vec2(q.x,1.-(12.+1.-q.y)/16.)).r*smoothstep(.3,.5,n1.a*.5+n0.r*.5+.12)); vec2 r=vLN.z>0.?vec2((vL.x-19.)/27.,(y-8.6)/3.4):vec2((46.-vL.x)/27.,(y-8.6)/3.4); if(r.x>0.&&r.x<1.&&r.y>0.&&r.y<1.) alb=mix(alb,vec3(.5),texture(uPort,vec2(r.x*.5,1.-(15.+1.-r.y)/16.)).r); }
    float st=texture(uNoise,vec2(vL.x*.21,vL.y*.021)).r; float rs=smoothstep(.55,.72,st*.7+n1.r*.35)*smoothstep(12.,3.,y); alb=mix(alb,vec3(.115,.042,.016),rs*.75); ro=.38; float bl=fract(vL.x/9.),sl=smoothstep(.012,.0,abs(bl-.5)-.0)+smoothstep(.014,.0,abs(fract(y/2.6)-.5)); alb*=1.-.22*sat(sl)*step(fp,.3); }
  else { float rs=smoothstep(.60,.76,n1.r*.45+n0.a*.55); if(id!=5&&id!=11&&id!=4) alb=mix(alb,vec3(.10,.036,.014),rs*.62); float st=texture(uNoise,vec2((vL.x+vL.z)*.33,vL.y*.03)).r; alb*=1.-.45*smoothstep(.5,.72,st)*step(abs(vLN.y),.6); alb*=.75+.5*n0.r; if(id==6&&tint<.3) alb=vec3(.02); if(id==2||id==3||id==17){ met=.7; ro=.42; } if(id==3&&ex==7){ // 直升机机身：灰蓝漆、舱门缝、尾梁白带
      float z=vL.z; alb=mix(vec3(.052,.062,.076),vec3(.030,.036,.045),step(vL.y,-.35))*(.8+.4*n0.r); alb=mix(alb,vec3(.42),smoothstep(.03,.0,abs(z+7.0)-.42)); float sm3=min(min(abs(z-3.75),abs(z-1.55)),min(abs(z+.95),abs(z+4.4))); alb*=1.-.65*smoothstep(.030,.012,sm3)*step(fp,.12); met=.05; ro=.27; }
    if(id==11){ ro=.08; alb=vec3(.004); } if(id==4) ro=.5; }
#endif
  // 湿膜
  vec2 rp=texture(uNoise,vec2((abs(vN.x)>abs(vN.z)?p.z:p.x)*.9,p.y*.14+uT*.35)).rg-.5; n=normalize(n+vec3(rp.x,rp.y*.3,rp.x)*.16*smoothstep(.4,.05,fp)); alb*=.74; ro=clamp(ro*.62,.12,.6); vec3 nx=dFdx(N),ny=dFdy(N); ro=sqrt(sqrt(ro*ro*ro*ro+min(.2,(dot(nx,nx)+dot(ny,ny))*.3)));
  vec3 df,sp; harborLight(p,n,V,ro*ro,df,sp); float nv=sat(dot(n,V))+.02; vec3 f0=mix(vec3(.035),alb*2.,met); vec3 col=alb*(1.-met)*(df/PI+envDiff(n)*uEnvK*ao*.9)+sp*mix(vec3(1.),alb*14.,met)*ao; vec3 R=reflect(-V,n); col+=(envSpec(R,ro)*uEnvK+flashFog(R))*envBRDF(f0,ro,nv)*ao+emi;
#ifdef HELI
  // 被自己的灯雾和港口灯光勾出的轮廓
  { float rm=pow(1.-min(1.,nv),2.6); col+=vec3(.115,.150,.185)*rm*(.55+.45*n.y)+(vec3(.050,.060,.070)+alb*1.2)*sat(-n.y*.8+.25)*(.35+.65*sat(vL.z*.18+.5)); }
#endif
  o=vec4(fog(col,p),1.); }`;

/** 地面：沥青与混凝土、积水、标线 */
const GVS = `in vec3 position; uniform mat4 viewMatrix,projectionMatrix; out vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const GFS = COMMON + `in vec3 vP; out vec4 o; uniform sampler2D uFoam; uniform vec4 uOver;
float ln(float d,float w,float f){ return 1.-smoothstep(w-f,w+f,abs(d)); }
void main(){ if(vP.y<uClipY) discard; vec3 p=vP,V=normalize(uCam-p); float fp=max(length(dFdx(p)),length(dFdy(p))),f=fp*.75+.004; vec2 q=p.xz; vec3 N=vec3(0.,1.,0.);
  if(p.y<3.98){ // 前沿立面
    vec4 a=texture(uNoise,p.xy*.05),b=texture(uNoise,p.xy*.31); vec3 alb=vec3(.085)*(.6+.8*a.r)*(.8+.4*b.g); alb*=mix(.35,1.,smoothstep(-.5,3.2,p.y+a.r)); alb=mix(alb,vec3(.018,.030,.014),smoothstep(1.6,-.6,p.y+(b.r-.5)*2.)); alb*=1.-.5*ln(fract(p.x/13.)-.5,.004,.004); vec3 df,sp; N=vec3(0.,0.,1.); harborLight(p,normalize(N+vec3((b.rg-.5)*.4,0.)),V,.09,df,sp); vec3 c=alb*(df/PI+envDiff(N)*uEnvK)+sp*.6; o=vec4(fog(c,p),1.); return; }
  vec4 a=texture(uNoise,q*.011),b=texture(uNoise,q*.083),c=texture(uNoise,q*.63); float apron=step(-104.,p.z); vec3 alb=mix(vec3(.030,.031,.033),vec3(.062,.061,.058),apron)*(.62+.76*b.r)*(.82+.36*c.g);
  { vec2 s=abs(fract(q/vec2(7.5,7.5))-.5); alb*=1.-.35*apron*max(ln(.5-s.x,.0026,f/7.5),ln(.5-s.y,.0026,f/7.5)); } alb*=1.-.35*smoothstep(.55,.72,texture(uNoise,vec2(q.x*.004,q.y*.09)).r);
  float yl=0.,wl=0.; yl=max(yl,ln(p.z+62.7,.17,f)); yl=max(yl,ln(p.z+61.95,.05,f)); float hz=step(-61.75,p.z)*step(p.z,-60.62); float st=smoothstep(.5-.02-f,.5+f,abs(fract((q.x+p.z)*.55)-.5)*2.); float rl=max(ln(p.z+64.,.07,f),ln(p.z+94.,.07,f)),rg=max(ln(p.z+64.,.22,f),ln(p.z+94.,.22,f));
  for(int i=0;i<5;i++){ float z=-68.5-float(i)*4.6; wl=max(wl,ln(p.z-z,.07,f)*step(.35,fract(q.x/6.))); } wl=max(wl,ln(p.z+100.,.09,f)); if(p.z<-112.){ float r=mod(-p.z-112.,60.); wl=max(wl,max(ln(r-1.,.08,f),ln(r-47.,.08,f))); yl=max(yl,ln(r-53.5,.09,f)*step(.5,fract(q.x/8.))); float g=mod(q.x,13.4); wl=max(wl,.5*ln(g-.35,.05,f)*step(2.,r)*step(r,46.)); }
  float wr=smoothstep(.30,.52,b.a*.55+c.r*.45+.06); alb=mix(alb,vec3(.40,.245,.022),yl*wr*.9); alb=mix(alb,vec3(.36),wl*wr*.75); alb=mix(alb,mix(vec3(.018),vec3(.42,.26,.022),st),hz*wr*.88); alb=mix(alb,vec3(.05,.045,.04),rg);
  float pud=smoothstep(.46,.60,a.r*.62+b.r*.38+.05*c.r-rg*.1); float fresh=exp(-max(0.,-60.-p.z)*.16)*uOver.x; pud=max(pud,smoothstep(.25,.6,fresh)); float ro=mix(.34,.055,pud); alb*=mix(.62,.40,pud); vec2 g=(c.rg-.5)*mix(.34,.02,pud);
  if(fp<.16){ for(int i=0;i<2;i++){ float s=i==0?.52:.33; vec2 u=q/s+float(i)*5.1,ii=floor(u),ff=fract(u)-.5; float h=hash12(ii),t=uT*1.7+h*7.,n=floor(t); ff-=(hash22(ii+n)-.5)*.5; float k=fract(t),l=length(ff),R=k*.42,w=(l-R)*28.; g+=ff/max(l,.02)*sin(w)*exp(-w*w*.3)*(1.-k)*(1.-k)*mix(.25,.8,pud)*smoothstep(.16,.05,fp); } }
  g+=(texture(uNoise,q*1.1+hash22(vec2(floor(uT*22.),2.))).rg-.5)*.10*smoothstep(.6,.08,fp); N=normalize(vec3(-g.x,1.,-g.y)); ro=sqrt(sqrt(ro*ro*ro*ro+.00012+.006*smoothstep(.1,1.,fp)));
  vec3 df,sp; harborLight(p,N,V,max(.035,ro*ro),df,sp); vec3 R=reflect(-V,N); R.y=abs(R.y); float F=.02+.98*pow(1.-sat(dot(N,V)),5.); vec3 col=alb*(df/PI+envDiff(N)*uEnvK)+sp+(envSpec(R,ro)*uEnvK+flashFog(R))*F*mix(.55,1.,pud);
  { float cv=fresh; vec4 f0=texture(uFoam,q*.11+vec2(0.,uT*.02)); float fm=smoothstep(1.05-cv,1.4-cv,f0.r*.7+f0.b*.5); col=mix(col,vec3(.5)*(df/PI+envDiff(N)*uEnvK),fm*.8); }
  o=vec4(fog(col,p),1.); }`;
/** 灯头光晕 */
const LVS = `in vec3 position; in vec4 iP; in vec4 iC; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uPxH,uClipY,uT; out vec2 vQ; out vec3 vC; void main(){ vec3 c=iP.xyz; vec3 v=uCam-c; float d=length(v); float s=iP.w*(1.+d*.0045); s=max(s,d*uPxH*2.5); c+=v/d*min(1.2,d*.2); vec4 q=viewMatrix*vec4(c,1.); q.xy+=position.xy*s; gl_Position=projectionMatrix*q; float k=iC.w<0.?pow(max(0.,.5+.5*sin(uT*2.35+floor(c.x*.021)*2.)),7.)*-iC.w:iC.w; vC=iC.xyz*k*exp(-d*.0021)*smoothstep(1.5,5.,d); if(iP.y<uClipY) gl_Position=vec4(2.); vQ=position.xy; }`;
const LFS = `in vec2 vQ; in vec3 vC; out vec4 o; void main(){ float r=length(vQ); if(r>1.) discard; float g=exp(-r*r*190.)*2.6+.030/(r+.045)*(1.-r)*(1.-r);  float s=exp(-abs(vQ.y)*60.)*exp(-abs(vQ.x)*5.)*.16+exp(-abs(vQ.x)*60.)*exp(-abs(vQ.y)*5.)*.10; o=vec4(vC*(g+s*(1.-r)),1.); }`;
/** 旋翼：桨叶扇形模糊 */
const RVS = `in vec3 position; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; out vec3 vL,vP; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const RFS = MATH + ATMO + `in vec3 vL,vP; out vec4 o; uniform float uRot,uNB,uR0,uR1; void main(){ float r=length(vL.xz); if(r>uR1||r<uR0) discard; float a=atan(vL.z,vL.x)-uRot; float s=fract(a/6.2831853*uNB); float w=.30+.05*uR1/max(r,.5); float b=exp(-min(s,1.-s)*min(s,1.-s)/(.045*.045)*.35); float tr=smoothstep(w,0.,s); float k=max(b*.75,tr*.33)+.10; k*=smoothstep(uR1,uR1*.985,r); vec3 c=vec3(.020,.028,.038)+vec3(.09,.12,.15)*exp(-min(s,1.-s)*30.)*smoothstep(uR1*.5,uR1,r); o=vec4(fog(c,vP),k*.8); }`;

export const HARBOR_SRC = { VS, FS, GVS, GFS };
function portAtlas() {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 2048; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 4096, 2048); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; const W = 2048, h = 128;
  const F = 'Impact, "Arial Black", sans-serif', B = 'Bahnschrift, "Microsoft YaHei", sans-serif', Z = '"Microsoft YaHei", SimHei, sans-serif';
  const L = [['HAIYUN', F], ['NORTHSEA LINE', B], ['TIDEWAY', F], ['ORIENT DELTA', B], ['KESTREL', F], ['长浪海运 LONGWAVE', Z], ['BLUEHARBOR', B], ['MERIDIAN', F], ['ANCHOR&STAR', B], ['北汐航运', Z], ['PELAGOS', F], ['SEVEN CAPES', B], ['GALE CARGO', F], ['HARBORLINK', B], ['ISLA LOGISTICS', B], ['远港 FARPORT', Z], ['KITTIWAKE', F], ['TRANSRIDGE', B], ['OCEAN LOOM', F], ['VESPER', B]];
  L.forEach(([t, f], i) => { const x = (i % 2) * W, y = Math.floor(i / 2) * h; g.save(); g.translate(x + W / 2, y + h / 2 + 4); let s = 118; g.font = `bold ${s}px ${f}`; g.letterSpacing = (i % 3) * 6 + 'px'; const w = g.measureText(t).width; const k = Math.min(3.4, (W - 120) / w); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); });
  g.save(); g.translate(2048, 12 * h + h / 2 + 4); g.font = `bold 122px ${F}`; g.letterSpacing = '20px'; const w = g.measureText('HAIYUN LINE').width; g.scale(3950 / w, 1); g.fillText('HAIYUN LINE', 0, 0); g.restore();
  const R = rng(5); for (let i = 0; i < 8; i++) { g.save(); g.translate((i % 4) * 1024 + 512, (13 + (i >> 2)) * h + 34); g.font = `62px ${B}`; const s = ['HYNU', 'NSLU', 'TDWU', 'ORDU'][i % 4] + ' ' + (100000 + R() * 899999 | 0) + ' ' + (R() * 9 | 0); g.scale(1.45, 1); g.fillText(s, 0, 0); g.fillText('45G1', 190, 62); g.restore(); }
  g.save(); g.translate(1024, 15 * h + h / 2 + 4); g.font = `bold 116px ${F}`; g.letterSpacing = '10px'; const w2 = g.measureText('NORTHERN TIDE').width; g.scale(1900 / w2, 1); g.fillText('NORTHERN TIDE', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

const toGeo = (K, l = 'main') => { const s = K[l], g = new THREE.BufferGeometry(), n = new Int16Array(s.nv * 4); for (let i = 0; i < s.nv; i++) for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round(s.nrm[i * 3 + k] * 32767); const a = new THREE.BufferAttribute(s.att.slice(0, s.nv * 4), 4); a.gpuType = THREE.IntType; g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(0, s.nv * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); g.setAttribute('att', a); g.setIndex(new THREE.BufferAttribute(s.idx.slice(0, s.ni), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };

export async function createHarbor(R) {
  const lamps = [], beacons = [], shipL = [], shipB = [], K = new Kit('port'); K.seed = 311;
  G.crane(K, -56, lamps, beacons, { trolley: 27, lift: 20 }); G.crane(K, 92, lamps, beacons, { trolley: 21, spreader: 29, side: 1 }); G.crane(K, 170, lamps, beacons, { trolley: 10, lift: 2 });
  const masts = []; for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) masts.push([-352 + i * 104 + (r % 2) * 44, -109 - r * 60, (i * 3 + r * 2) % 5 < 3]);
  masts.forEach(([x, z, s]) => G.mast(K, x, z, s, lamps));
  G.quayParts(K, -390, 500);
  const strL = []; for (const [x, z, a] of [[-24, -80, 0], [38, -139, 90], [-108, -78, 180], [128, -84, 0], [-70, -167, 0], [205, -140, 90], [12, -196, 0]]) { K.push(T(x, QUAY_Y, z), Ry(a)); G.straddle(K, strL); K.pop(); const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); for (const q of [-2.35, 2.35]) lamps.push({ p: [x + c * 5.6 + s * q, QUAY_Y + 11.2, z - s * 5.6 + c * q], d: [c, -.4, -s], c: [1, .95, .85], s: .55, small: 1 }); }
  const KC = new Kit('city'); G.city(KC); const KS = new Kit('ship'); KS.seed = 99; G.shipHull(KS); G.shipHouse(KS, shipL, shipB); const KP = new Kit('spr'); G.spreader(KP);
  const KH = new Kit('heli'); KH.seed = 5; G.heliBody(KH); const KR = new Kit('rotor'); G.heliRotor(KR); const C0 = new Kit('c0'); G.container(C0, 0); const C1 = new Kit('c1'); G.container(C1, 1);
  // —— 港口灯表：岸桥每台三组 + 高杆灯 ——
  const uHP = { value: Array.from({ length: NHL }, () => new THREE.Vector4(0, -999, 0, 0)) }, uHC = { value: Array.from({ length: NHL }, () => new THREE.Vector4()) }; let n = 0; const hl = (p, k, c, w = 0) => { if (n < NHL) { uHP.value[n].set(p[0], p[1], p[2], k); uHC.value[n].set(...c, w); n++; } }, om = (p, k, c) => hl(p, k, c, 1);
  for (const x of [-56, 92, 170]) { hl([x, 47, -50], 5200, [1, .95, .86]); hl([x, 47, -20], 3600, [1, .95, .87]); hl([x, 21, -78], 1300, [1, .84, .6]); om([x, 27, -79], 1250, [1, .88, .68]); om([x + 3, 66, -58], 900, [1, .95, .86]); } hl([271, 42, -39], 3000, [1, .9, .74]); hl([286, 41, -39], 900, [1, .9, .74]);
  masts.slice(0, 27).forEach(([x, z, s]) => hl([x, QUAY_Y + 34.9, z], s ? 7200 : 6200, s ? [1, .47, .13] : [1, .93, .82]));
  const uPort = { value: portAtlas() }, base = { ...pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise', 'uFoam', 'uNL', 'uLP', 'uLD', 'uLC', 'uLS', 'uSM', 'uShadow', 'uShTexel', 'uEnv', 'uSH', 'uEnvK', 'uClipY', 'uPxH']), uHP, uHC, uHN: { value: n }, uPort, uRC: { value: new THREE.Vector4(0, 45, 9, 1) }, uRCc: { value: new THREE.Vector3(110, 37, 7) } };
  const M = raw(VS, FS, base), MI = raw(VS, FS, base); MI.defines = { INST: 1 }; const MH = raw(VS, FS, base); MH.defines = { HELI: 1 }; const MG = raw(GVS, GFS, { ...base, uOver: { value: new THREE.Vector4() } });
  const group = new THREE.Group(), glow = new THREE.Group(), add = (g, m, p = group) => { const e = new THREE.Mesh(g, m); e.frustumCulled = false; p.add(e); return e; };
  add(toGeo(K), M); add(toGeo(KC), M); const shipG = new THREE.Group(); group.add(shipG); add(toGeo(KS), M, shipG);
  // 地面 + 前沿立面
  { const g = new THREE.BufferGeometry(), x0 = -1600, x1 = 1600, z1 = -1500, y = QUAY_Y, P = [x0, y, QUAY_Z, x1, y, QUAY_Z, x1, y, z1, x0, y, z1, x0, -8, QUAY_Z, x1, -8, QUAY_Z, x1, y - .021, QUAY_Z, x0, y - .021, QUAY_Z]; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); add(g, MG); }
  // —— 集装箱 ——
  const inst = (geo, list, m, parent) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4); list.forEach((q, i) => { a.set([q[0], q[1], q[2], q[3]], i * 4); b.set([q[4], q[5], q[6], q[7]], i * 4); }); g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = list.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return add(g, m, parent); };
  const RN = rng(2024), near = [], far = [], onShip = [], pal = [0, 0, 1, 1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11], ci = () => pal[RN() * pal.length | 0], one = (x, y, z, a, s = 1, c = ci(), l = null) => [x, y, z, a, c, l ?? (RN() < .82 ? RN() * 20 | 0 : -1), RN(), s];
  const busy = [[38, -139], [205, -140], [-70, -167], [12, -196]];
  for (let b = 0; b < 5; b++) { const zb = -114 - b * 60; for (let r = 0; r < 10; r++) { const z = zb - 2.6 - r * 4.55, lst = z > -236 ? near : far; for (let i = 0; i < 74; i++) { const x = -478 + i * 13.4 + 6.9; if (Math.abs(x + 6) < 8 && b < 2) continue; if (x > 520 || busy.some(q => Math.abs(q[0] - x) < 9 && Math.abs(q[1] - z) < 9)) continue; const blk = Math.sin(i * .53 + b * 2.1) + Math.sin(i * .21 + r * .35 + b) * .8; const h = Math.max(0, Math.min(b < 1 ? 3 : 4, Math.round(1.9 + blk * .95 + (RN() - .5) * 1.7))); const same = RN() < .45 ? ci() : null, lg = RN() * 20 | 0; if (RN() < .16) { for (let k = 0; k < Math.min(h, 2); k++) for (const q of [-3.08, 3.08]) lst.push(one(x + q, QUAY_Y + k * 2.6, z, RN() < .5 ? 0 : Math.PI, .497)); } else for (let k = 0; k < h; k++) lst.push(one(x + (RN() - .5) * .12, QUAY_Y + k * 2.6, z, RN() < .5 ? 0 : Math.PI, 1, same ?? undefined, same !== null ? lg : null)); } } }
  G.BAYS.forEach(([x, hm], b) => { for (let r = 0; r < 14; r++) { const z = (r - 6.5) * 2.52, e = Math.abs(r - 6.5); const h = Math.max(0, Math.round(hm + (RN() - .6) * 1.5 - (e > 5.5 ? 1 : 0) - (b === 6 && r > 6 ? 3 : 0))); const c = RN() < .5 ? ci() : null, lg = RN() * 20 | 0; for (let k = 0; k < h; k++) onShip.push(one(x, 15.7 + k * 2.6, z, RN() < .5 ? 0 : Math.PI, 1, RN() < .7 && c !== null ? c : undefined, c !== null ? lg : null)); } });
  const g0 = toGeo(C0), g1 = toGeo(C1); inst(g0, near, MI); inst(g1, far, MI); inst(g0, onShip, MI, shipG);
  const hang = new THREE.Group(); group.add(hang); add(toGeo(KP), M, hang); inst(g0, [[0, -2.62, 0, 0, 2, 5, .37, 1]], MI, hang);
  // —— 直升机 ——
  const hg = toGeo(KH), rg = toGeo(KR), helis = []; const dg = new THREE.CircleGeometry(1, 48); dg.rotateX(-Math.PI / 2);
  for (let i = 0; i < HELIS; i++) { const h = new THREE.Group(); group.add(h); add(hg, MH, h); const mk = (r0, r1, nb) => { const g = new THREE.CircleGeometry(r1, 56); g.rotateX(-Math.PI / 2); const m = raw(RVS, RFS, { ...pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise']), uRot: { value: 0 }, uNB: { value: nb }, uR0: { value: r0 }, uR1: { value: r1 } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }); const e = new THREE.Mesh(g, m); e.frustumCulled = false; return e; }; const d = mk(.5, 8.3, 4), t = mk(.15, 1.65, 4); const G2 = new THREE.Group(); glow.add(G2); d.position.set(0, 3.66, 0); t.position.set(.34, 3.7, -13.4); t.rotation.z = Math.PI / 2; G2.add(d, t); helis.push({ h, G2, d, t }); }
  // —— 灯头光晕 ——
  const sp = new THREE.InstancedBufferGeometry(); sp.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sp.setIndex([0, 1, 2, 0, 2, 3]);
  const sprites = (L, B, parent) => { const N = L.length + B.length, a = new Float32Array(N * 4), b = new Float32Array(N * 4); L.forEach((l, i) => { a.set([...l.p, (l.mast ? 6.4 : l.small ? 1.3 : 2.6) * Math.sqrt(l.s)], i * 4); b.set([...l.c, (l.mast ? 1.7 : l.small ? .7 : .95) * l.s], i * 4); }); B.forEach((p, j) => { const i = L.length + j; a.set([...p, 2.2], i * 4); b.set([1, .07, .03, -2.6], i * 4); }); const g = new THREE.InstancedBufferGeometry(); g.index = sp.index; g.setAttribute('position', sp.attributes.position); g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = N; const m = raw(LVS, LFS, pick(['uCam', 'uPxH', 'uClipY', 'uT']), { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); const e = new THREE.Mesh(g, m); e.frustumCulled = false; parent.add(e); return e; };
  sprites(lamps, beacons, glow); const shipGl = new THREE.Group(); glow.add(shipGl); sprites(shipL, shipB, shipGl);
  const glows = []; for (const x of [-56, 92, 170]) for (const z of [-54, -21]) glows.push({ p: new THREE.Vector3(x, 51, z), c: [1, .94, .85], k: 24, r: 2.2, fall: .022 }); masts.slice(0, 13).forEach(([x, z, s]) => glows.push({ p: new THREE.Vector3(x, QUAY_Y + 35, z), c: s ? [1, .46, .13] : [1, .93, .82], k: 30, r: 2.6, fall: .018 }));
  const tm = new THREE.Matrix4();
  return {
    group, glow, glows, hl: uHP, mats: [M, MI, MG], over: MG.uniforms.uOver,
    update(t, env) {
      const s = ship(t); shipG.position.set(SHIP.x0, s.y, SHIP.z); shipG.rotation.set(s.roll, 0, s.pitch); shipGl.position.copy(shipG.position); shipGl.rotation.copy(shipG.rotation);
      const g = gust(t), sw = .022 * Math.sin(t * .52) + g * .03 * Math.sin(t * .83); hang.position.set(92 + sw * 24, QUAY_Y + 29 - .4 + .25 * Math.sin(t * .2), QUAY_Z + 21 + 24 * .018 * Math.sin(t * .47 + 1)); hang.rotation.set(sw * .4, .04 * Math.sin(t * .31), sw);
      helis.forEach((o, i) => { const q = heli(i, t); for (const e of [o.h, o.G2]) { e.position.set(...q.pos); e.rotation.set(q.pitch, q.yaw, q.bank, 'YXZ'); } o.d.material.uniforms.uRot.value = q.rotor; o.t.material.uniforms.uRot.value = q.rotor * 4.1; });
    },
  };
}
