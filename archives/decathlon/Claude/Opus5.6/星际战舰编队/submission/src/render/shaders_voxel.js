export const TAU_T = 'const float TAU=6.28318530718;const float PI=3.14159265359;';
export const HASH = `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ign(vec2 p,float k){p+=5.588238*k;return fract(52.9829189*fract(.06711056*p.x+.00583715*p.y));}
`;
const INST = `
uniform sampler2D uInst;uniform int uBase;uniform float uMirror;uniform vec3 uO,uPivot;uniform mat4 uVP;uniform vec3 uCam;
vec4 I(int k){int i=uBase+gl_InstanceID;return texelFetch(uInst,ivec2((i&127)*8+k,i>>7),0);}
`;
const DECODE = `
 vec3 m=vec3(float(aP.x&1023u),float((aP.x>>10)&1023u),float(aP.x>>20))+uO;
 int face=int((aP.y>>8)&7u),ax=face>>1,ua=(ax+1)%3,va=(ax+2)%3;
 vec4 r0=I(0),r1=I(1),r2=I(2);
 vec3 l=m-uPivot;l.x*=uMirror;vec3 w=vec3(dot(r0,vec4(l,1.)),dot(r1,vec4(l,1.)),dot(r2,vec4(l,1.)));
 float eps=distance(w,uCam)*5e-5;vec3 off=vec3(0.);off[ua]=(float((aP.y>>11)&1u)*2.-1.)*eps;off[va]=(float((aP.y>>12)&1u)*2.-1.)*eps;off.x*=uMirror;
 w+=vec3(dot(r0.xyz,off),dot(r1.xyz,off),dot(r2.xyz,off));
`;
export const voxVS = `
layout(location=0) in uvec2 aP;
${INST}
uniform mat4 uHost;uniform int uVolMode;
out vec3 vM,vW,vV;flat out vec3 vN,vNM;flat out int vMat;flat out vec4 vA,vB,vC;flat out vec3 vR0,vR1,vR2,vT1,vT2;
invariant gl_Position;
void main(){
${DECODE}
 float s=(face&1)==0?1.:-1.;vec3 n=vec3(0.);n[ax]=s;vNM=n;vec3 nl=n;nl.x*=uMirror;
 vN=vec3(dot(r0.xyz,nl),dot(r1.xyz,nl),dot(r2.xyz,nl));
 vec3 a1=vec3(0.),a2=vec3(0.);a1[ua]=1.;a2[va]=1.;a1.x*=uMirror;a2.x*=uMirror;vT1=vec3(dot(r0.xyz,a1),dot(r1.xyz,a1),dot(r2.xyz,a1));vT2=vec3(dot(r0.xyz,a2),dot(r1.xyz,a2),dot(r2.xyz,a2));
 vM=m;vW=w;vMat=int(aP.y&255u);vA=I(3);vB=I(4);vC=I(5);
 if(uVolMode==2){vV=(uHost*vec4(w,1.)).xyz;vR0=vec3(uHost[0][0],uHost[1][0],uHost[2][0]);vR1=vec3(uHost[0][1],uHost[1][1],uHost[2][1]);vR2=vec3(uHost[0][2],uHost[1][2],uHost[2][2]);}
 else{vV=vec3(l.x,l.yz)+uPivot;vR0=vec3(r0.x,r1.x,r2.x);vR1=vec3(r0.y,r1.y,r2.y);vR2=vec3(r0.z,r1.z,r2.z);}
 gl_Position=uVP*vec4(w,1.);
}`;
export const depthVS = `
layout(location=0) in uvec2 aP;
${INST}
invariant gl_Position;out float vMz;
void main(){
${DECODE}
 vMz=m.z;gl_Position=uVP*vec4(w,1.);
}`;
export const depthFS = `in float vMz;uniform float uClipZ;void main(){if(vMz<uClipZ)discard;}`;

// 发光动态：返回 0..n 的倍率
export const EMISS = `
uniform float uT,uLoop;uniform sampler3D uNoise;
float gPx=1.;float per(float f){return f/uLoop;} // f 为整数 → 每轮整周期
float emMode(int mode,vec3 M,vec3 cell,vec4 A,vec4 B,vec4 C,vec3 mw){
 float w=TAU/uLoop;
 if(mode==0)return 1.;
 if(mode==1){float s=.5+.5*sin(M.z*.045-uT*w*28.);return .45+1.1*pow(s,6.);}
 if(mode==2){float s=.5+.5*sin(M.y*.07-uT*w*24.+h12(floor(M.xz/9.))*6.);return .35+1.4*pow(s,5.);}
 if(mode==3){vec2 c=vec2(dot(cell,vec3(1.,0.,1.)),cell.y);float row=floor(c.y/2.),k=floor(uT*3.+h11(row)*9.);float b=step(.42,h13(vec3(floor(c.x/2.),row,floor(h11(row+7.)*3.)+floor(k/6.))));float sc=pow(.5+.5*sin(cell.y*.35-uT*w*30.+cell.x*.05),8.);return .25+.95*b+.7*sc;}
 if(mode==4){float f=mix(540.,1090.,A.y);float on=smoothstep(f+6.,f-14.,M.z);float e=exp(-abs(M.z-f)*.03)*step(.001,A.y);return .05+on*(.75+.35*sin(M.z*.12-uT*18.))+1.5*e*step(A.y,.995)*step(M.z,f+10.);}
 if(mode==5){float n=texture(uNoise,vec3(M.xy*.03,uT*per(120.))).r;return .7+.6*n;}
 if(mode==6)return 1.;
 if(mode==7){float r=length(M.xz-mw.xz);float s=.5+.5*sin(r*.075-uT*w*26.+floor(M.y/40.)*1.7);return .30+1.5*pow(s,6.);}
 if(mode==8){float n=texture(uNoise,vec3(M.x*.012,M.y*.009-uT*per(36.),M.z*.012)).r;float s=.5+.5*sin(M.y*.05+n*7.-uT*w*22.);return .35+1.1*smoothstep(.35,.75,n)+.8*pow(s,4.);}
 if(mode==9){float s=fract(M.z*.0085-uT*per(56.));return .30+1.7*pow(1.-abs(s*2.-1.),8.);}
 if(mode==10){float h=B.w,hh=min(h,1.),n=texture(uNoise,M*.0075+.3).r,n2=texture(uNoise,M*.0105+n*.16).r,n3=texture(uNoise,M*.055).r; // 断面：大块熔池由内向外收缩，冷下来的暗红壳上只剩几道长裂
  float rg=1.-abs(n2*2.-1.),v=smoothstep(.955-.10*hh,1.,rg+.07*(n3-.5)),pool=smoothstep(.74-.40*hh,1.02-.38*hh,n+.20*(n3-.5));
  return h*(.062+.85*v+2.1*pool*smoothstep(.10,.8,h));}
 if(mode==11){float d=distance(M,C.xyz)+18.*(texture(uNoise,M*.03).r-.5);float f=smoothstep(C.w,C.w-14.,d);float ed=exp(-abs(d-C.w)*.09)*step(.5,C.w);return (f*.9+ed*2.)*max(B.w,.0);}
 if(mode==12){float ln=.5+.5*cos((M.y*2.-uT*per(40.))*TAU),s=fract(M.z*.0145-uT*per(18.)),b=pow(1.-abs(s*2.-1.),14.); // 投影：细扫描线缓缓上行，一道光带沿舰身掠过
  return .55+.75*mix(.5,ln*ln,1.-smoothstep(.05,.16,gPx))+2.4*b;}
 return 1.;
}`;
export const VCT = `
uniform sampler3D uVol;uniform vec3 uVolO,uVolS;uniform float uVolF,uVolMir;uniform vec3 uG0,uG1,uG2;
vec4 cone(vec3 p,vec3 d,float tn,float maxD,float t0,vec3 gm,vec3 g0,vec3 g1,vec3 g2){
 float t=t0;vec3 c=vec3(0.);float a=0.;
 for(int i=0;i<11;i++){
  float dm=max(uVolF,2.*tn*t);float lod=log2(dm/uVolF);vec3 q=p+d*t;if(uVolMir>.5)q.x=abs(q.x);q=(q-uVolO)*uVolS;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))break;
  vec4 s=textureLod(uVol,q,lod);float gn=pow(2.,lod*.75)*1.25;
  vec3 e=s.rgb*gm*gn;c+=(1.-a)*(e.x*g0+e.y*g1+e.z*g2);
  a+=(1.-a)*min(1.,s.a*1.15);t+=dm*.72;if(a>.97||t>maxD)break;
 }
 return vec4(c,a);
}`;
export const voxFS = `
${TAU_T}${HASH}
in vec3 vM,vW,vV;flat in vec3 vN,vNM;flat in int vMat;flat in vec4 vA,vB,vC;flat in vec3 vR0,vR1,vR2,vT1,vT2;
uniform vec3 uCam,uFwd;uniform sampler2D uMat;uniform samplerCube uSky;uniform int uVolMode;uniform float uEnv,uFrame,uEmis,uClipZ,uAmb,uUnder;uniform vec3 uAmbCol,uShCol,uCoreP;uniform float uTint;
${EMISS}
${VCT}
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;layout(location=3) out float o3;
void main(){
 if(vM.z<uClipZ)discard;
 vec4 m0=texelFetch(uMat,ivec2(vMat,0),0),m1=texelFetch(uMat,ivec2(vMat,1),0),m2=texelFetch(uMat,ivec2(vMat,2),0);
 vec3 cell=floor(vM-vNM*.5+1e-3),f=vM-cell;
 vec3 aN=abs(vNM);vec2 uv=aN.x>.5?f.yz:aN.y>.5?f.zx:f.xy;
 float px=length(fwidth(vW))*.7;gPx=px;float fade=1.-smoothstep(.18,.62,px);
 float hs=h13(cell),hb=h13(floor(cell/7.)+3.);
 vec2 e=min(uv,1.-uv);float bw=.075+px*.6;vec2 g=smoothstep(bw,0.,e)*sign(uv-.5);
 vec3 nW=normalize(vN+(vT1*g.x+vT2*g.y)*.42*fade);
 float edge=max(abs(g.x),abs(g.y))*fade;
 vec3 V=normalize(uCam-vW);
 vec3 alb=m0.rgb*(1.+(hs-.5)*.13*mix(.35,1.,fade)+(hb-.5)*.07)*(1.-.16*edge*(1.-m2.x));alb*=mix(vec3(1.),vec3(1.02,.985,.95),uTint*(vA.z-.5));
 float rough=clamp(m0.a+(hs-.5)*.10,.12,1.),metal=m2.x;
 vec3 gm=vB.xyz;vec3 em=vec3(0.);if(vA.y>=0.&&vM.z>530.){float fz=mix(540.,1090.,vA.y);gm.z=.05+1.5*smoothstep(fz+20.,fz-60.,vM.z)*step(.001,vA.y);}
 if(m1.a>0.){int gi=int(m2.y+.5);float gv=gi==0?gm.x:gi==1?gm.y:gm.z;int md=int(m2.z+.5);float k=emMode(md,vM,cell,vA,vB,vC,uCoreP);vec3 bbd=vec3(1.);if(md>=10||md==4)gv=1.;if(md==10||md==11)bbd=mix(vec3(.92,.56,.34),vec3(1.),smoothstep(.04,.60,k));
  em=m1.rgb*bbd*m1.a*gv*k*uEmis*(.84+.32*hs*fade)*(1.-.42*edge);}
 // 间接光
 vec3 E=vec3(0.);vec3 spec=vec3(0.);float ao=1.;vec3 R=reflect(-V,nW);float NoV=max(dot(nW,V),.02);
 vec3 F0=mix(vec3(.045),alb,metal);vec3 F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-NoV,5.);
 float j=ign(gl_FragCoord.xy,uFrame);
 if(uVolMode==1||uVolMode==2){
  mat3 W2V=mat3(vec3(vR0.x,vR1.x,vR2.x),vec3(vR0.y,vR1.y,vR2.y),vec3(vR0.z,vR1.z,vR2.z));
  vec3 nV=W2V*vN;vec3 p=vV+nV*(uVolF*.9);
  vec3 up=abs(vN.y)<.9?vec3(0,1,0):vec3(1,0,0);vec3 tx=normalize(cross(up,vN)),ty=cross(vN,tx);
  float ph=j*TAU/5.;ao=0.;
  for(int i=0;i<6;i++){vec3 dW;float wt;if(i==0){dW=vN;wt=.25;}else{float a=ph+float(i)*TAU/5.;dW=normalize(vN*.55+(tx*cos(a)+ty*sin(a))*.835);wt=.15;}
   vec4 c=cone(p,W2V*dW,.55,420.,uVolF*(1.+j*.5),gm,uG0,uG1,uG2);
   E+=wt*(c.rgb+(1.-c.a)*textureLod(uSky,dW,6.).rgb*uEnv);ao+=wt*(1.-c.a);}
  float tn=clamp(rough*rough*1.1,.035,.8);vec4 s=cone(p,W2V*R,tn,600.,uVolF*(1.2+j*.8),gm,uG0,uG1,uG2);
  spec=s.rgb+(1.-s.a)*textureLod(uSky,R,1.+rough*6.).rgb*uEnv;
 }else{
  E=textureLod(uSky,nW,6.).rgb*uEnv*.75;spec=textureLod(uSky,R,1.+rough*6.).rgb*uEnv*.6;
 }
 E+=uAmbCol*uAmb*(.35+.65*ao);
 if(uUnder>0.){float pb=max(0.,dot(nW,vec3(-.521,-.661,.541))*.78+.22); // 行星与光环是一整片面光源：自左下前方托起舰腹与背阴面
  E+=mix(vec3(.40,.80,1.),vec3(1.,.90,.74),smoothstep(.25,.95,dot(nW,vec3(-.694,-.193,.694))))*uUnder*(.18+.82*ao)*pb*(.35+1.9*pb);}
 // 护盾展开亮波映上附近壳层：vA.w 为波前（模型 z），vC.w 复用为强度（仅舰船）
 vec3 ind=alb*(1.-metal)*E+spec*F*mix(1.,.6,rough);
 if(uShCol.x+uShCol.y>0.){float d=vM.z-vA.w;float wv=exp(-abs(d)*vC.z)*vC.y+vC.x;float fr=.35+.65*pow(1.-NoV,1.5);em+=uShCol*wv*fr*(alb*1.3+.05);}
 o0=vec4(alb,rough);o1=vec4(nW,metal);
 float li=dot(ind,vec3(.3,.6,.1)),le=dot(em,vec3(.3,.6,.1));
 o2=vec4(em+ind,li/(li+le+1e-5));o3=dot(vW-uCam,uFwd);
}`;
