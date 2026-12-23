// 全屏着色：噪声预计算、环境光遮蔽、延迟光照、体积云与光柱、合成、抗锯齿、泛光与调色
import { GLOBALS, NOISE2, SKY, GOBO, FOG } from './glsl.js';

// ------------------------------------------------------------ 预计算纹理
/** 128³ 云噪声：R Perlin-Worley，G 粗 Worley fbm，B 细 Worley fbm，A Perlin fbm */
export const NOISE3D = `in vec2 vUV; layout(location=0) out vec4 o; uniform float uZ;
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float wo(vec3 x,float p){ vec3 i=floor(x),f=fract(x); float d=1.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 g=vec3(a,b,c),r=g+h33(mod(i+g,p)+1.7)-f; d=min(d,dot(r,r)); } return 1.-sqrt(d); }
float gr(vec3 x,float p){ vec3 i=floor(x),f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
 #define G(a,b,c) dot(h33(mod(i+vec3(a,b,c),p)+9.1)*2.-1.,f-vec3(a,b,c))
 return mix(mix(mix(G(0,0,0),G(1,0,0),u.x),mix(G(0,1,0),G(1,1,0),u.x),u.y),mix(mix(G(0,0,1),G(1,0,1),u.x),mix(G(0,1,1),G(1,1,1),u.x),u.y),u.z); }
void main(){ vec3 p=vec3(vUV,uZ); float a=0.,w=.5,f=4.; for(int i=0;i<5;i++){ a+=w*gr(p*f,f); f*=2.; w*=.5; } a=clamp(a*1.05+.5,0.,1.);
 float w1=wo(p*4.,4.),w2=wo(p*8.,8.),w3=wo(p*16.,16.),w4=wo(p*32.,32.); float g=w1*.58+w2*.28+w3*.14,b=w2*.55+w3*.3+w4*.15; o=vec4(clamp((a-(1.-g))/max(g,.01)*.5+.5,0.,1.),g,b,a); }`;
/** 云影图：R/G 为云量，B 为光柱图案 */
export const GOBO_GEN = `in vec2 vUV; layout(location=0) out vec4 o; ${NOISE2} void main(){ float a=fb(vUV+.13,5.,5),b=fb(vUV+.57,12.,4); vec2 q=vUV+(vec2(fb(vUV,6.,3),fb(vUV+.4,6.,3))-.5)*.05; vec3 w=wor(q*24.,24.),v=wor(q*13.+3.,13.); o=vec4(a,b,clamp(max(1.-w.x*1.05,(1.-v.x*1.15)*.96),0.,1.),fb(vUV+.8,9.,5)); }`;

// ------------------------------------------------------------ 解码
const GB = `uniform sampler2D gA,gN,gM,gZ;
vec3 unoct(vec2 e){ vec3 n=vec3(e.x,1.-abs(e.x)-abs(e.y),e.y); if(n.y<0.) n.xz=(1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.); return normalize(n); }`;

export const AO = GLOBALS + GB + `in vec2 vUV; layout(location=0) out vec4 o; uniform vec2 uTan; uniform mat3 uVR; uniform vec2 uAO;
vec3 vp(vec2 u){ float z=textureLod(gZ,u,0.).r; if(z<=0.) z=1e5; return vec3((u*2.-1.)*uTan*z,-z); }
void main(){ float z=textureLod(gZ,vUV,0.).r; if(z<=0.){ o=vec4(1.); return; } vec3 P=vp(vUV)*.9994,V=normalize(-P),N=normalize(uVR*unoct(textureLod(gN,vUV,0.).xy));
 float R=clamp(z*uAO.x,.9,uAO.y),sr=R/(z*uTan.y)*.5; sr=min(sr,.22); float asp=uTan.y/uTan.x,vis=0.,n0=dith(gl_FragCoord.xy),n1=fract(ign(gl_FragCoord.yx+17.)+uSeed*.7548);
 for(int s=0;s<2;s++){ float ph=(float(s)+n0)*PI*.5; vec2 w=vec2(cos(ph),sin(ph)); vec3 D=vec3(w,0.),O=D-dot(D,V)*V,ax=normalize(cross(D,V)),pN=N-ax*dot(N,ax); float ln=length(pN)+1e-5,sg=sign(dot(O,pN)),cn=clamp(dot(pN,V)/ln,0.,1.),n=sg*acos(cn);
  vec2 c=vec2(-1.); for(int k=0;k<2;k++){ float sd=float(k)*2.-1.; for(int j=0;j<5;j++){ float t=(float(j)+n1)/5.; t=t*t*.96+.04; vec2 u=vUV+sd*w*vec2(asp,1.)*sr*t; vec3 d=vp(u)-P; float l=length(d),f=clamp(1.-l*l/(R*R),0.,1.),ch=dot(d,V)/max(l,1e-4); c[k]=max(c[k],mix(-1.,ch,f)); } }
  float h1=n+clamp(-acos(c.x)-n,-PI*.5,PI*.5),h2=n+clamp(acos(c.y)-n,-PI*.5,PI*.5); vis+=ln*.25*((cn+2.*h1*sin(n)-cos(2.*h1-n))+(cn+2.*h2*sin(n)-cos(2.*h2-n))); }
 o=vec4(clamp(vis*.5,0.,1.)); }`;
export const AOBLUR = GLOBALS + `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tA,gZ; uniform vec2 uDir;
void main(){ float z=textureLod(gZ,vUV,0.).r,s=0.,w=0.; if(z<=0.){ o=vec4(1.); return; } for(int i=-3;i<=3;i++){ vec2 u=vUV+uDir*float(i); float q=textureLod(gZ,u,0.).r,k=exp(-abs(q-z)/(z*.006+.05))*exp(-float(i*i)*.12); s+=textureLod(tA,u,0.).r*k; w+=k; } o=vec4(s/max(w,1e-4)); }`;

// ------------------------------------------------------------ 光照
export const SHADOW = `uniform sampler2DShadow sMain,sWorld,sDyn; uniform mat4 mMain,mWorld,mDyn;
const vec2 PD[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
bool inb(vec3 s){ return all(greaterThan(s,vec3(.002)))&&all(lessThan(s,vec3(.998))); }
float sunVis(vec3 P,vec3 N,float rnd,float soft){ float nl=dot(N,uSun),sl=1.-clamp(nl,0.,1.); vec3 s=(mMain*vec4(P+N*(.05+.13*sl),1.)).xyz; float a=rnd*6.2832,v=0.; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 r; bool m=inb(s);
  if(m){ r=vec2(.26/432.,.26/672.)*soft; for(int i=0;i<12;i++) v+=textureLod(sMain,vec3(s.xy+R*PD[i]*r,s.z-.00006),0.); }
  else { s=(mWorld*vec4(P+N*(.12+.30*sl),1.)).xyz; if(!inb(s)) return 1.; r=vec2(.40/1272.,.40/1040.)*soft; for(int i=0;i<12;i++) v+=textureLod(sWorld,vec3(s.xy+R*PD[i]*r,s.z-.00007),0.); }
  v/=12.; vec3 d=(mDyn*vec4(P+N*.06,1.)).xyz; if(inb(d)){ float q=0.; for(int i=0;i<6;i++) q+=textureLod(sDyn,vec3(d.xy+R*PD[i*2]*.0011*soft,d.z-.0004),0.); v=min(v,q/6.); } return v; }`;
export const GI = `uniform sampler3D gi0,gi1,gi2,gw0,gw1,gw2; uniform vec3 giMin,giSize,gwMin,gwSize;
vec3 giE(vec3 P,vec3 N,out vec3 avg){ vec3 p=(P+N*1.7-giMin)/giSize,q=(P+N*3.6-gwMin)/gwSize; vec3 e=min(p,1.-p); float k=smoothstep(0.,.03,min(e.x,min(e.y,e.z))); vec4 r=vec4(0.),g=r,b=r;
  if(k>0.){ r=textureLod(gi0,p,0.)*k; g=textureLod(gi1,p,0.)*k; b=textureLod(gi2,p,0.)*k; } if(k<1.){ r+=textureLod(gw0,q,0.)*(1.-k); g+=textureLod(gw1,q,0.)*(1.-k); b+=textureLod(gw2,q,0.)*(1.-k); }
  avg=vec3(r.x,g.x,b.x); return max(avg+2.*vec3(dot(r.yzw,N),dot(g.yzw,N),dot(b.yzw,N)),avg*.12); }`;
/** 高空破碎云层（天空背景） */
export const SKYBG = SKY + `
vec3 skyBg(vec3 rd,vec3 ro){ vec3 c=skyCol(rd); float m=max(dot(rd,uSun),0.); if(rd.y>.004){ float t=(1750.-ro.y)/rd.y; vec3 p=ro+rd*t; vec2 u=p.xz/5200.+uGoboOff.xy-uSun.xz/uSun.y*1750./5200.; float lod=clamp(log2(t/2600.),0.,5.);
   float a=textureLod(uGobo,u,lod).r,b=textureLod(uGobo,u*2.3-uGoboOff.xy*2.3+uGoboOff.zw,lod).g,d=(1.-smoothstep(.30,.60,a*.78+b*.22+(textureLod(uGobo,u*5.1,lod).a-.5)*.16))*smoothstep(7600.,3600.,t); vec2 su=uSun.xz*.022; float a2=textureLod(uGobo,u+su,lod).r,d2=1.-smoothstep(.30,.60,a2*.78+b*.22);
   float lit=exp(-d2*1.7)*.85+.15; vec3 k=mix(vec3(.50,.55,.78),uSunCol*.50+vec3(.16,.17,.22),lit)*(1.+1.6*pow(m,14.)*(1.-d*.7)); float f=exp(-t/11000.); c=mix(c,k,d*.88*smoothstep(.0,.55,f*1.6));
   vec2 v=rd.xz/(rd.y+.17)*.115,D=vec2(.33,-.944),k2=vec2(dot(v,D),dot(v,vec2(-D.y,D.x))); float wv=textureLod(uGobo,k2*vec2(.9,1.3)+.2,1.).a-.5,ms=textureLod(uGobo,k2*.8+uGoboOff.xy*.15+.6,2.).r,ci=textureLod(uGobo,vec2(k2.x*.55,k2.y*2.3+wv*.22)+uGoboOff.xy*.10,.5).a*.62+textureLod(uGobo,vec2(k2.x*1.3+.3,k2.y*5.2+wv*.6),.8).g*.38; c=mix(c,mix(vec3(.98,.95,.98),vec3(1.22,1.02,.82),pow(m,2.)),smoothstep(.50,.74,ci)*smoothstep(.40,.62,ms)*.62*smoothstep(.0,.07,rd.y)); }
 return c; }`;
export const LIGHT = GLOBALS + GB + SHADOW + GI + GOBO + SKYBG + `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tAO; uniform vec4 uPL[8]; uniform vec3 uPC[8]; uniform float uSoft;
float ao4(float z){ vec2 px=uRes.zw*2.; float s=0.,w=0.; for(int i=0;i<4;i++){ vec2 u=vUV+(vec2(float(i&1),float(i>>1))-.5)*px; float q=textureLod(gZ,u,0.).r,k=exp(-abs(q-z)/(z*.006+.04))+1e-4; s+=textureLod(tAO,u,0.).r*k; w+=k; } return s/w; }
void main(){ float z=textureLod(gZ,vUV,0.).r; vec3 r0=rayAt(vUV),rd=normalize(r0); if(z<=0.){ o=vec4(skyBg(rd,uCam),1.); return; }
  vec4 A=textureLod(gA,vUV,0.),B=textureLod(gN,vUV,0.),C=textureLod(gM,vUV,0.); vec3 P=uCam+r0*z,V=-rd,N=unoct(B.xy),al=A.rgb*A.rgb; float ro=max(B.z,.045),me=B.w,cav=A.a,tr=C.g; bool leaf=C.b>.15&&C.b<.35,cry=C.b>.4;
  float ao=ao4(z); ao=min(ao,mix(1.,.55+.45*cav,.8)); float nl=dot(N,uSun),cs=cloudShade(P),sh=1.; vec3 Ns=N; if(leaf||nl>0.) sh=sunVis(P,leaf?uSun:Ns,dith(gl_FragCoord.xy),uSoft*(leaf?1.6:1.)); vec3 sun=uSunCol*sh*cs;
  vec3 avg,E=giE(P,N,avg)*vec3(.93,.98,1.20); vec3 dif=al*(1.-me),F0=mix(vec3(.04),al,me),c;
  float d=leaf?mix(max(nl,0.),pow(nl*.5+.5,2.),.65):max(nl,0.); c=dif*sun*d;
  if(leaf) c+=dif*vec3(1.25,1.15,.55)*sun*tr*(.35*pow(max(dot(-V,uSun),0.),2.)+.22*max(-nl,0.));
  vec3 aoC=max(vec3(ao),((ao*2.0404-vec3(.3324)*.0-.35)*ao+.65)*ao*0.+pow(vec3(ao),1.-.45*dif)); // 多次反弹：亮材质的遮蔽更浅、更暖
  c+=dif*E*aoC;
  { vec3 H=normalize(V+uSun); float nv=max(dot(N,V),.02),nh=max(dot(N,H),0.),vh=max(dot(V,H),0.),a=ro*ro,a2=a*a,dn=nh*nh*(a2-1.)+1.,D=a2/(PI*dn*dn),k=(ro+1.)*(ro+1.)/8.,G=1./((nv*(1.-k)+k)*(max(nl,0.)*(1.-k)+k)*4.); vec3 F=F0+(1.-F0)*pow(1.-vh,5.); c+=sun*max(nl,0.)*min(D*G,28.)*F*PI*.55;
    vec3 R=reflect(-V,N),sp=mix(envCol(R),avg*1.15,clamp(ro*ro*1.25,0.,1.)); sp=mix(sp,vec3(1.16,.92,.62)*lum(sp)*1.35,me*.7); c+=al*me*sun*max(nl,0.)*.34; float oc=clamp(lum(avg+2.*0.)/.42,0.,1.); oc=mix(oc*oc,oc,ro)*mix(1.,ao,.8); vec4 q=vec4(-1.,-.0275,-.572,.022)*ro+vec4(1.,.0425,1.04,-.04); float e=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; vec2 ab=vec2(-1.04,1.04)*e+q.zw; c+=sp*(F0*ab.x+ab.y)*oc; }
  for(int i=0;i<8;i++){ if(uPL[i].w<=0.) continue; vec3 l=uPL[i].xyz-P; float d2=dot(l,l),r=uPL[i].w; float w=clamp(1.-d2/(r*r),0.,1.); if(w<=0.) continue; w*=w; c+=dif*uPC[i]*w/(1.+d2/(r*r*.03))*(max(dot(N,l/sqrt(d2)),0.)*.85+.15)*mix(1.,ao,.6); }
  float em=C.r; c+=cry?al*em*5.2:al*em*em*mix(9.,14.,em); o=vec4(min(c,vec3(60.)),1.); }`;

// ------------------------------------------------------------ 体积：云海、雾与光柱
export const CLOUDS = `uniform sampler3D uN3; uniform float uTop; float gH;
// 云海密度（大于 0 为云内）：近处是翻涌的云海，2–5 km 以外渐变成隆起的积云群；gH 为当地的厚度尺度
float seaD(vec3 p,float lod,bool fine,out float top){ vec3 w=p+vec3(uTime*3.4,0.,uTime*1.5); float r=length(p.xz),ext=smoothstep(2000.,5200.,r);
  float a=textureLod(uN3,vec3(w.x/1750.,.2+uTime*.0007,w.z/1750.),0.).a,b=textureLod(uN3,vec3(w.x,p.y*.22+uTime*1.6,w.z)/640.,0.).g; top=uTop+(a-.5)*120.+(b-.5)*96.; gH=34.;
  if(ext>0.){ float c=textureLod(uN3,vec3(w.x/9000.+.31,.4,w.z/9000.+.12),2.).a,q=textureLod(uN3,vec3(w.x/5600.+.7,.62,w.z/5600.),3.4).g,m=smoothstep(.47,.66,c)*ext*mix(.35,1.,smoothstep(14000.,7500.,r)); q=1.-(1.-q)*(1.-q); top+=m*(170.+1150.*smoothstep(.56,.90,q))+ext*(b-.5)*110.; gH=mix(mix(34.,70.,ext),230.,m); }
  float d=(top-p.y)/gH; if(d<-1.25) return d; vec3 q=w+vec3(0.,-uTime*2.2,0.); float k=smoothstep(40.,200.,gH),c1=textureLod(uN3,q/216.,lod).g; if(k>0.) c1=mix(c1,textureLod(uN3,q/1500.,lod).g*.68+textureLod(uN3,q/520.,lod).g*.32,k); d+=(c1-.56)*2.5;
  if(fine){ float e=textureLod(uN3,q/82.,lod).b; if(k>0.) e=mix(e,textureLod(uN3,q/300.,lod).b,k); d-=(1.-e)*1.15*exp(-max(d,0.)*.9)-.36; } return d; }`;
export const VOLUME = GLOBALS + GOBO + SKY + FOG + CLOUDS + `in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 oz; uniform sampler2D gZ; uniform sampler2DShadow sWorld; uniform mat4 mWorld; uniform vec4 uBeamP,uBeamD,uGlow; uniform vec2 uSteps;
float shW(vec3 p){ vec3 s=(mWorld*vec4(p,1.)).xyz; if(any(lessThan(s,vec3(.002)))||any(greaterThan(s,vec3(.998)))) return 1.; return textureLod(sWorld,vec3(s.xy,s.z-.0004),0.); }
float hg(float m,float g){ float k=1.+g*g-2.*g*m; return (1.-g*g)/(k*sqrt(k)); }
void main(){ vec3 r0=rayAt(vUV); float rl=length(r0); vec3 rd=r0/rl; float z=textureLod(gZ,vUV,0.).r,tS=z<=0.?1e9:z*rl,nz=dith(gl_FragCoord.xy),mu=dot(rd,uSun);
  vec3 C=vec3(0.); float T=1.,tc=0.,tw=0.;
  // —— 云海
  float t,hi=uTop+118.; if(uCam.y<hi) t=0.; else if(rd.y<-.0008) t=(uCam.y-hi)/(-rd.y); else t=1e9; float far=2100.; if(t>far){ t=(uCam.y<900.||rd.y<0.)?far:1e9; if(rd.y>.35) t=1e9; }
  float tE=min(tS,19000.),ph1=hg(mu,.55)*.5+.5*hg(mu,-.12),ph2=mix(1.,ph1,.35); int N=int(uSteps.x); t+=nz*10.; float tp=t; bool inC=false; vec3 amb0=vec3(.335,.375,.70),amb1=vec3(.185,.180,.40);
  for(int i=0;i<N;i++){ if(t>=tE||T<.012) break; vec3 p=uCam+rd*t; if(rd.y>0.&&p.y>1700.) break; float top,lod=clamp(log2(t/900.),0.,3.),st=max(4.5,t*.0085); float d=seaD(p,lod,true,top),H=gH;
    if(d<=0.){ tp=t; inC=false; t+=max(st,min(-d*H*.62,t*.12+90.)); continue; }
    if(!inC){ inC=true; if(t-tp>st*.5){ float lo=tp,hi=t,x; for(int b=0;b<3;b++){ float m=.5*(lo+hi); if(seaD(uCam+rd*m,lod,true,x)>0.) hi=m; else lo=m; } t=hi+nz*st*.6; continue; } }
    float ext=smoothstep(2000.,5200.,length(p.xz)),kh=smoothstep(40.,220.,H),k=mix(1.,5.2,kh),sm=mix(.052,.012,kh),den=clamp(d*1.25,0.,1.),sg=sm*den,tau=0.,x; float ds=9.*k; vec3 q=p; for(int j=0;j<5;j++){ q+=uSun*ds; float dd=seaD(q,lod+1.,j<2,x); tau+=clamp(dd*1.1,0.,1.)*ds; ds*=1.95; } tau*=sm;
    float s=mix(shW(p),1.,ext)*mix(cloudShade(p),1.,ext*.7),hgt=clamp((top-p.y)/(110.*k),0.,1.); vec3 L=uSunCol*s*(.46*exp(-tau)*ph1+vec3(.21,.18,.17)*exp(-tau*.26)*ph2+vec3(.060,.056,.075)*exp(-tau*.06)); L*=.55+.45*(1.-exp(-d*2.4)); L+=mix(amb0,amb1,hgt); L*=mix(mix(.60,1.06,smoothstep(-78.,40.,top-uTop)),1.,ext); // 谷里暗、浪头亮
    if(uBeamP.w>0.){ vec3 e=p-uBeamP.xyz; float al=dot(e,uBeamD.xyz); if(al>0.){ float rr=length(e-uBeamD.xyz*al)/(al*uBeamD.w+3.); L+=vec3(1.,.86,.58)*uBeamP.w*5.5*exp(-rr*rr*2.2)*exp(-al/900.); } } { vec3 e=p-uGlow.xyz; L+=vec3(.20,.62,1.)*uGlow.w/(1.+dot(e,e)/900.); }
    float a=exp(-sg*st),f=exp(-pow(t/8600.,1.4)); vec3 fc=fogCol(rd); L=mix(fc*1.02,L,f); float w=T*(1.-a); C+=L*w; tc+=t*w; tw+=w; T*=a; t+=st; }
  if(tw>.001) tc/=tw; else tc=0.;
  // —— 雾与光柱
  float tG=tS<1e8?tS:0.,Tf=tG>0.?fogT(tG,uCam.y,uCam.y+rd.y*tG):1.; vec3 fc=fogCol(rd); vec3 F=fc*(1.-Tf);
  float tm=min(min(tS,tw>.4?tc:1e9),2500.); float sh=0.; int M=int(uSteps.y); float dt=tm/float(M); for(int i=0;i<M;i++){ vec3 p=uCam+rd*dt*(float(i)+nz); if(p.y>1500.) break; float dn=.28+.72*exp(-max(p.y+230.,0.)/240.); sh+=cloudOpen(p)*sweepShade(p)*shW(p)*dn; } sh*=dt;
  // 云隙光柱：斜圆柱对视线的解析积分，在最近点附近取三次阴影
  float ray=0.; { vec2 q0=sunXZ(uCam),qd=rd.xz-uSun.xz/uSun.y*rd.y; float l2=max(dot(qd,qd),1e-5),il=1./sqrt(l2); for(int i=0;i<7;i++){ vec4 a=uShafts[i]; if(a.w<=.003) continue; vec2 e=q0-a.xy; float s0=-dot(e,qd)/l2,sg=a.z*il,d2=dot(e,e)-s0*s0*l2; float g=exp(-d2/(a.z*a.z)); if(g<.01||s0<-sg) continue; float v=0.; for(int j=0;j<3;j++){ float s=max(s0+(float(j)-1.+nz-.5)*sg*.8,0.); vec3 p=uCam+rd*s; v+=step(s,tm+sg*.3)*shW(p)*exp(-max(p.y-260.,0.)/420.)*smoothstep(uTop-70.,uTop+60.,p.y); } ray+=a.w*g*min(sg*1.772,105.)*v/3.*smoothstep(-sg,sg*.6,s0); } }
  vec3 S=uSunCol*(uShaft*sh*(.62+.5*hg(mu,.42))+.0021*ray*min(.62+.5*hg(mu,.42),1.05)*smoothstep(1.15,.55,mu)); if(uBeamP.w>0.){ // 灯塔光束：对锥体做解析近似
    vec3 e=uCam-uBeamP.xyz; float b=dot(rd,uBeamD.xyz),d1=dot(e,rd),d2=dot(e,uBeamD.xyz),dn=1.-b*b,s=clamp((b*d2-d1)/max(dn,1e-3),0.,tm); vec3 p=uCam+rd*s; float al=max(dot(p-uBeamP.xyz,uBeamD.xyz),0.); s=clamp(al*b-d1+0.,0.,tm); p=uCam+rd*s; al=dot(p-uBeamP.xyz,uBeamD.xyz); if(al>0.){ float w=al*uBeamD.w+1.6,rr=length(p-uBeamP.xyz-uBeamD.xyz*al)/w; S+=vec3(1.,.84,.55)*uBeamP.w*.62*exp(-rr*rr*2.6)*exp(-al/620.)*min(1.,3.2/sqrt(max(dn,.02))*.5)*(w/(w+7.)*.6+.7); } }
  o=vec4(F*T+C+S*(1.-.35*(1.-T)),T*Tf); oz=vec4(tw>.25?tc/rl:0.,0.,0.,1.); }`;

/** 半分辨率体积按深度回采并合成 */
export const COMPOSITE = GLOBALS + `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC,tV,gZ; uniform vec2 uVR2;
void main(){ float z=textureLod(gZ,vUV,0.).r; z=z<=0.?1e5:z; vec2 s=vUV*uVR2-.5,f=fract(s),b=(floor(s)+.5)/uVR2; vec4 a=vec4(0.); float w=0.; for(int i=0;i<4;i++){ vec2 e=vec2(float(i&1),float(i>>1)),u=b+e/uVR2; float q=textureLod(gZ,u,0.).r; q=q<=0.?1e5:q; float k=(e.x>0.?f.x:1.-f.x)*(e.y>0.?f.y:1.-f.y)*(1./(1e-3+abs(q-z)/(z*.02)+.02))+1e-6; a+=textureLod(tV,u,0.)*k; w+=k; } a/=w; o=vec4(textureLod(tC,vUV,0.).rgb*a.a+a.rgb,1.); }`;

// ------------------------------------------------------------ 时域抗锯齿 / 累积
export const TAA = GLOBALS + `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC,tH,gZ,tZ2; uniform mat4 uPVP; uniform float uBlend; uniform vec2 uJit;
vec3 tm(vec3 c){ return c/(1.+lum(c)); } vec3 im(vec3 c){ return c/max(1.-lum(c),1e-3); }
vec3 yc(vec3 c){ return vec3(.25*c.r+.5*c.g+.25*c.b,.5*c.r-.5*c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 cy(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
vec3 cat(sampler2D t,vec2 uv){ vec2 s=uv*uRes.xy,q=floor(s-.5)+.5,f=s-q,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,o=w2/w; vec2 a=(q-1.)*uRes.zw,b=(q+2.)*uRes.zw,c=(q+o)*uRes.zw;
 vec3 r=textureLod(t,vec2(c.x,a.y),0.).rgb*w.x*w0.y+textureLod(t,vec2(a.x,c.y),0.).rgb*w0.x*w.y+textureLod(t,c,0.).rgb*w.x*w.y+textureLod(t,vec2(b.x,c.y),0.).rgb*w3.x*w.y+textureLod(t,vec2(c.x,b.y),0.).rgb*w.x*w3.y; float k=w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y; return max(r/k,0.); }
void main(){ vec2 px=uRes.zw; float zb=1e6; vec2 ub=vUV; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 u=vUV+vec2(x,y)*px; float q=textureLod(gZ,u,0.).r; q=q<=0.?1e6:q; if(q<zb){ zb=q; ub=u; } } float zc=textureLod(tZ2,vUV,0.).r; if(zc>0.) zb=min(zb,zc); zb=min(zb,3e4);
  vec4 h=uPVP*vec4(uCam+rayAt(vUV)*zb,1.); vec2 pu=h.xy/h.w*.5+.5-uJit; vec3 c=yc(tm(textureLod(tC,vUV,0.).rgb)); vec3 m1=vec3(0.),m2=m1,mi=vec3(9.),ma=vec3(-9.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 s=yc(tm(textureLod(tC,vUV+vec2(x,y)*px,0.).rgb)); m1+=s; m2+=s*s; } m1/=9.; vec3 sd=sqrt(max(m2/9.-m1*m1,0.));
  bool off=any(lessThan(pu,vec2(0.)))||any(greaterThan(pu,vec2(1.))); vec3 H=yc(tm(cat(tH,pu))); vec3 lo=m1-sd*1.35-.0008,hi=m1+sd*1.35+.0008; vec3 ce=(lo+hi)*.5,ex=(hi-lo)*.5+1e-5,v=H-ce,a=abs(v/ex); float ma2=max(a.x,max(a.y,a.z)); if(ma2>1.) H=ce+v/ma2; float mv=length((pu-vUV)*uRes.xy),bl=off?1.:mix(uBlend,uBlend*1.8,clamp(mv/12.,0.,1.)); o=vec4(im(cy(mix(H,c,bl))),1.); }`;
export const ACCUM = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC; void main(){ vec3 c=min(textureLod(tC,vUV,0.).rgb,vec3(64.)); float w=1./(1.+dot(c,vec3(.2126,.7152,.0722))*.6); o=vec4(c*w,w); }`;
export const RESOLVE = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC; void main(){ vec4 c=textureLod(tC,vUV,0.); o=vec4(c.rgb/max(c.a,1e-5),1.); }`;
export const COPY = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC; void main(){ o=textureLod(tC,vUV,0.); }`;

// ------------------------------------------------------------ 泛光与调色
export const DOWN = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst;
vec3 S(vec2 d){ vec3 c=textureLod(tC,vUV+d*uPx,0.).rgb; return uFirst>0.?c/(1.+.35*dot(c,vec3(.2126,.7152,.0722))):c; }
void main(){ vec3 a=S(vec2(0.))*.125+(S(vec2(-1.,-1.))+S(vec2(1.,-1.))+S(vec2(-1.,1.))+S(vec2(1.,1.)))*.125+(S(vec2(-2.,0.))+S(vec2(2.,0.))+S(vec2(0.,-2.))+S(vec2(0.,2.)))*.0625+(S(vec2(-2.,-2.))+S(vec2(2.,-2.))+S(vec2(-2.,2.))+S(vec2(2.,2.)))*.03125; if(uFirst>0.){ float l=dot(a,vec3(.2126,.7152,.0722)); a*=smoothstep(.55,1.9,l)*.9+.10; } o=vec4(a,1.); }`;
export const UP = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC,tB; uniform vec2 uPx; uniform float uMix;
void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=textureLod(tC,vUV+vec2(x,y)*uPx,0.).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(mix(textureLod(tB,vUV,0.).rgb,s/16.,uMix),1.); }`;
export const FINAL = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D tC,tB; uniform vec4 uOut; uniform vec2 uSrc; uniform vec4 uGrade; uniform float uFade;
vec3 S(vec2 u){ return textureLod(tC,u,0.).rgb; }
vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){ vec2 px=1./uSrc; vec3 c=S(vUV),n=S(vUV+vec2(0.,px.y)),s=S(vUV-vec2(0.,px.y)),e=S(vUV+vec2(px.x,0.)),w=S(vUV-vec2(px.x,0.)); const vec3 LU=vec3(.2126,.7152,.0722);
  { vec3 q=(n+s+e+w)*.25; float a=dot(c,LU),b=dot(q,LU),mx=max(max(dot(n,LU),dot(s,LU)),max(dot(e,LU),dot(w,LU))),mi=min(min(dot(n,LU),dot(s,LU)),min(dot(e,LU),dot(w,LU))); float k=uGrade.w*(1.-clamp((mx-mi)/(mx+mi+.05),0.,1.)*.6); float t=clamp(a+(a-b)*k,min(mi,a)*.96,max(mx,a)*1.04); c*=t/max(a,1e-4); }
  c+=textureLod(tB,vUV,0.).rgb*uGrade.y; c*=uGrade.x;
  float l=dot(c,LU); c=mix(vec3(l),c,uGrade.z); vec3 t=aces(c); float lt=dot(t,LU); // 分离色调：暗部偏蓝紫，亮部偏暖
  t=mix(t,t*vec3(.955,.965,1.085)+vec3(.004,.004,.013),(1.-smoothstep(.0,.42,lt))*.75); t=mix(t,t*vec3(1.018,1.0,.962),smoothstep(.45,.95,lt)*.8);
  vec2 q=(vUV-.5)*vec2(1.,.92); t*=1.-dot(q,q)*.30; t=mix(t*12.92,1.055*pow(max(t,1e-5),vec3(1./2.4))-.055,step(vec3(.0031308),t));
  float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); o=vec4(t*uFade+(g-.5)/255.,1.); }`;
