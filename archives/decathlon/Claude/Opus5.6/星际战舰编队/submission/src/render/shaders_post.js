import { TAU_T, HASH } from './shaders_voxel.js';
export const quadVS = `out vec2 vUV;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
// 烘焙进立方体的星云（低频，HDR）
export const skyBakeFS = `
${TAU_T}${HASH}
in vec2 vUV;uniform mat4 uFace;uniform vec3 uSunD;layout(location=0) out vec4 o;
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p,int n){float a=.5,s=0.;for(int i=0;i<n;i++){s+=a*vn(p);p=p*2.03+vec3(11.3,7.1,3.7);a*=.5;}return s;}
void main(){
 vec3 d=normalize(mat3(uFace)*vec3(vUV*2.-1.,1.));
 vec3 q=vec3(fbm(d*1.7+3.,5),fbm(d*1.7+17.,5),fbm(d*1.7+31.,5))-.5;
 float a=fbm(d*2.1+q*2.4,8),b=fbm(d*3.6+q*3.2+9.,8),c=fbm(d*1.1+q*1.2+21.,6);
 vec3 gp=normalize(vec3(.34,.86,-.30));float pl=dot(d,gp)+.18*(c-.5);float band=exp(-pl*pl*7.);
 float sun=max(dot(d,uSunD),0.);
 float cl=smoothstep(.36,.74,a)*(.25+.95*band),fil=pow(smoothstep(.40,.72,b),2.)*band,dust=smoothstep(.46,.66,fbm(d*3.1+q*2.1+40.,7))*band;
 vec3 col=vec3(.0026,.0046,.0095)+vec3(.003,.009,.014)*smoothstep(-.6,.8,d.y+q.x);
 col+=vec3(.009,.046,.060)*cl*.95;                                  // 青绿大色层
 col+=vec3(.030,.020,.062)*smoothstep(.42,.8,c)*.75;                    // 靛紫过渡
 col+=vec3(.190,.082,.036)*fil*(.25+1.7*pow(sun,2.5));                  // 近日侧暖色丝缕
 col+=vec3(.30,.15,.07)*pow(sun,7.)*.32*(.5+cl);                        // 主星照亮的云
 col+=vec3(.06,.17,.19)*pow(smoothstep(.56,.90,a*b*2.05),2.)*.8;
 col*=1.-.80*dust;
 o=vec4(col*1.15,1.);
}`;
export const SKY = `
uniform samplerCube uSky;uniform vec3 uSunD,uSunC,uPlD,uPlAx;uniform float uPlR;uniform sampler3D uNoise;
vec3 planet(vec3 d,vec3 bg,float pix){
 // 环
 vec3 C=uPlD;float R=sin(uPlR);float b=dot(d,C),disc=b*b-(1.-R*R);vec3 col=bg;
 float tS=disc>0.?b-sqrt(disc):1e9;
 float rim=sqrt(max(1.-b*b,0.))/R; // 1 在边缘
 if(b>0.){float gl=exp(-max(rim-1.,0.)*26.);vec3 lp=normalize(d-C*b);float lit=smoothstep(-.35,.75,dot(lp,uSunD)+.12);col+=vec3(.10,.42,.56)*gl*lit*.85;col*=mix(1.,.55,smoothstep(1.02,1.,rim));}
 if(disc>0.&&b>0.){vec3 n=normalize(d*tS-C);float la=dot(n,uPlAx);vec3 e1=normalize(cross(uPlAx,vec3(.3,1.,.2))),e2=cross(uPlAx,e1);float lo=atan(dot(n,e2),dot(n,e1));
  vec3 s=n*1.3;float w1=texture(uNoise,s*.55+vec3(0,la*.3,0)).r,w2=texture(uNoise,s*vec3(1.4)+w1*.25).r;
  float w3=texture(uNoise,s*vec3(3.1,7.5,3.1)+vec3(w2*.42,w1*.2,-w2*.3)).r,w4=texture(uNoise,s*vec3(8.,21.,8.)+vec3(w3*.35,0.,w3*.25)).r;
  float bd=la*9.+w1*2.2+w2*.8+(w3-.5)*1.1+(w4-.5)*.35;float t1=.5+.5*sin(bd*2.1),t2=.5+.5*sin(bd*5.3+1.7),t3=texture(uNoise,vec3(la*3.1,la*1.3,.4)+w2*.06).r;
  vec3 a=mix(vec3(.022,.082,.115),vec3(.36,.30,.22),smoothstep(.15,.95,t1*.72+t3*.38));a=mix(a,vec3(.40,.135,.060),t2*.55*smoothstep(.40,.68,t3));a*=(.72+.5*w2)*(.72+.38*w3+.18*w4);a=mix(a,vec3(.46,.42,.35),smoothstep(.60,.80,w3*.7+w4*.35)*.32*smoothstep(-.2,.5,sin(bd*1.3+.6)));
  float nl=dot(n,uSunD);float df=smoothstep(-.10,.55,nl);float fr=pow(1.-max(dot(n,-d),0.),3.);
  vec3 c=a*df*.50+vec3(.07,.30,.40)*fr*smoothstep(-.25,.5,nl)*.95+a*vec3(.010,.016,.022);
  float aa=smoothstep(1.,1.-pix/R*1.5,rim);col=mix(col,c,aa);}
 // 环带：两组叶片状光环
 float dn=dot(d,uPlAx),t=dot(C,uPlAx)/dn;if(t>0.&&t<tS){vec3 p=d*t-C;float r=length(p)/R;if(r>1.25&&r<2.45){float n=texture(uNoise,vec3(r*2.3,.31,.77)).r*.6+texture(uNoise,vec3(r*9.1,.63,.12)).r*.4;
  // 细环纹：越细的层级在像素跟不上时先淡出，远处不闪
  float pr=pix*t/(R*max(abs(dn),.05));vec3 q=normalize(p),ea=normalize(cross(uPlAx,vec3(.3,1.,.2)));float az=dot(q,ea);
  float n1=texture(uNoise,vec3(r*3.7,.21,.49)).r,n2=texture(uNoise,vec3(r*11.3,.83,.27)).r,n3=texture(uNoise,vec3(r*31.7,.47,.91)).r,n4=texture(uNoise,p/R*5.3).r;
  float k2=1.-smoothstep(.004,.016,pr),k3=1.-smoothstep(.0012,.005,pr);
  float fine=1.+k2*(1.0*smoothstep(.28,.74,n2)-.50)+k3*(0.8*smoothstep(.32,.70,n3)-.40);
  float gap=(1.-.94*smoothstep(.052,.040,abs(r-1.86)))*(1.-.8*smoothstep(.016,.010,abs(r-2.13)))*(1.-.7*smoothstep(.012,.007,abs(r-1.52)));
  float dens=smoothstep(1.25,1.30,r)*smoothstep(2.45,2.40,r)*gap*smoothstep(.20,.60,n*.75+n1*.25)*fine*(.86+.28*n4)*.62;dens=clamp(dens,0.,1.);
  float bb=dot(p,uSunD);float sh=length(p-uSunD*bb)/R;float shade=bb<0.?smoothstep(.97,1.03,sh):1.;
  vec3 rc=mix(vec3(.37,.30,.23),vec3(.20,.28,.30),smoothstep(.30,.66,n1))*(.75+.35*fine)*(.03+.50*shade)*(1.+.9*pow(max(dot(d,uSunD),0.),6.));col=mix(col,rc,dens*.82);}}
 return col;}
vec3 skyCol(vec3 d,float pix){vec3 c=textureLod(uSky,d,0.).rgb;c*=.86+.28*texture(uNoise,d*2.7).r;
 float s=dot(d,uSunD);c=planet(d,c,pix);
 float ang=acos(clamp(s,-1.,1.));float disc=smoothstep(.0135,.0120,ang);c+=uSunC*(disc*26.+exp(-ang*34.)*.55+exp(-ang*7.)*.055);return c;}
`;
export const NL = 40;
export const LIGHTS = `
uniform vec4 uL0[${NL}],uL1[${NL}],uL2[${NL}];uniform int uNL;
vec3 lightAt(int i,vec3 P,out vec3 L){vec3 a=uL0[i].xyz,b=uL1[i].xyz,ab=b-a;float t=clamp(dot(P-a,ab)/max(dot(ab,ab),1e-4),0.,1.);vec3 q=a+ab*t-P;float d2=dot(q,q);float R=uL0[i].w;float w=clamp(1.-d2*d2/(R*R*R*R),0.,1.);w*=w;L=q/sqrt(d2+1e-4);return uL2[i].rgb*w/(d2+uL1[i].w);}
`;
export const lightFS = `
${TAU_T}${HASH}${SKY}${LIGHTS}
in vec2 vUV;layout(location=0) out vec4 o;
uniform sampler2D uG0,uG1,uG2,uGD;uniform sampler2DArrayShadow uSh;uniform mat4 uShM[3];uniform vec4 uShS;uniform vec3 uCam,uRx,uUy,uFwd;uniform vec2 uTan;uniform vec2 uRes;uniform float uFrame,uSunOn,uHaze,uAOR,uAOK,uClouds;
float shadow(vec3 P,vec3 N,float vz,float j){
 int c=vz<uShS.x?0:vz<uShS.y?1:2;if(c==2&&vz>uShS.z)return 1.;
 for(int k=c;k<3;k++){float tx=k==0?uShS.w:k==1?uShS.w*uShS.y/uShS.x:uShS.w*uShS.z/uShS.x;vec4 q=uShM[k]*vec4(P+N*(1.0+tx*1.6),1.);vec3 s=q.xyz*.5+.5;
  if(any(lessThan(s.xy,vec2(.004)))||any(greaterThan(s.xy,vec2(.996))))continue;
  float r=0.;float rad=k==0?2.2:1.4;float a=j*TAU;for(int i=0;i<6;i++){float fi=(float(i)+.5)/6.;vec2 o=vec2(cos(a+float(i)*2.399963),sin(a+float(i)*2.399963))*sqrt(fi)*rad/float(textureSize(uSh,0).x);r+=texture(uSh,vec4(s.xy+o,float(k),s.z-.00012));}return r/6.;}
 return 1.;}
void main(){
 vec2 nd=vUV*2.-1.;vec3 rd=uFwd+uRx*nd.x*uTan.x+uUy*nd.y*uTan.y;ivec2 pc=ivec2(gl_FragCoord.xy);
 float vz=texelFetch(uGD,pc,0).r;vec3 V=-normalize(rd);
 if(vz<=0.){o=vec4(uSunOn>.0||uClouds>.5?skyCol(-V,2.*uTan.y/uRes.y):vec3(0.),1.);return;}
 vec4 g0=texelFetch(uG0,pc,0),g1=texelFetch(uG1,pc,0),g2=texelFetch(uG2,pc,0);
 vec3 P=uCam+rd*vz,N=normalize(g1.xyz),alb=g0.rgb;float rough=g0.a,metal=g1.a;float j=ign(gl_FragCoord.xy,uFrame);
 // 屏幕空间小尺度遮蔽 + 凸棱
 float ao=0.;float rp=clamp(uAOR/(vz*uTan.y)*uRes.y*.5,3.,90.);float ang=j*TAU,convex=0.;
 for(int i=0;i<7;i++){float fr=(float(i)+fract(j*7.31+float(i)*.37))/7.;vec2 of=vec2(cos(ang),sin(ang))*(1.+fr*rp);ang+=2.399963;ivec2 q=clamp(pc+ivec2(of),ivec2(0),ivec2(uRes)-1);float z=texelFetch(uGD,q,0).r;if(z<=0.)continue;
  vec2 n2=(vec2(q)+.5)/uRes*2.-1.;vec3 S=uCam+(uFwd+uRx*n2.x*uTan.x+uUy*n2.y*uTan.y)*z-P;float d2=dot(S,S);ao+=max(0.,dot(S,N)-.25-vz*.0006)/(d2+.6+uAOR*.05)*smoothstep(uAOR*uAOR*4.,uAOR*uAOR*.5,d2);}
 ao=1./(1.+ao*uAOK*uAOR/7.*1.25);
 {float zx=texelFetch(uGD,pc+ivec2(1,0),0).r,zy=texelFetch(uGD,pc+ivec2(0,1),0).r,zx2=texelFetch(uGD,pc-ivec2(1,0),0).r,zy2=texelFetch(uGD,pc-ivec2(0,1),0).r;vec3 nx=texelFetch(uG1,pc+ivec2(1,0),0).xyz,ny=texelFetch(uG1,pc+ivec2(0,1),0).xyz;
  float dn=max(1.-dot(nx,N),1.-dot(ny,N));float near=step(abs(zx-vz),vz*.004+1.2)*step(abs(zy-vz),vz*.004+1.2);float cx=dot(nx-N,uRx)+dot(ny-N,uUy);convex=clamp(dn*1.4,0.,1.)*near*step(0.,cx);convex*=smoothstep(900.,120.,vz);}
 float li=g2.a;vec3 col=g2.rgb*mix(1.,ao,li);
 vec3 F0=mix(vec3(.045),alb,metal);float a=rough*rough,a2=a*a;float NoV=max(dot(N,V),.03);
 // 主星
 if(uSunOn>0.){float NoL=dot(N,uSunD);if(NoL>0.){float s=shadow(P,N,vz,j);if(s>0.){vec3 H=normalize(V+uSunD);float NoH=max(dot(N,H),0.),VoH=max(dot(V,H),0.);float dd=NoH*NoH*(a2-1.)+1.;float D=a2/(PI*dd*dd);float k=(rough+1.)*(rough+1.)/8.;float G=1./((NoL*(1.-k)+k)*(NoV*(1.-k)+k)*4.);vec3 F=F0+(1.-F0)*pow(1.-VoH,5.);
   col+=uSunC*uSunOn*s*NoL*(alb*(1.-metal)*(1.-F)/PI*2.4+min(D*G,14.)*F*1.6)*mix(1.,ao,.35);col+=uSunC*uSunOn*s*convex*(.10+.55*alb)*.55*NoL;}}}
 col*=1.+convex*.55*li;
 for(int i=0;i<uNL;i++){vec3 L;vec3 c=lightAt(i,P,L);if(c.r+c.g+c.b<1e-5)continue;float NoL=dot(N,L);float wr=max((NoL+.18)/1.18,0.);if(wr<=0.)continue;vec3 H=normalize(V+L);float NoH=max(dot(N,H),0.);float a3=max(a2,.012);float dd=NoH*NoH*(a3-1.)+1.;float D=a3/(PI*dd*dd);
  col+=c*(alb*(1.-metal)*wr+min(D*.25,4.)*F0*max(NoL,0.)*2.)*mix(1.,ao,.6);}
 if(uHaze>0.){float h=1.-exp(-max(vz-250.,0.)*uHaze);col=mix(col,textureLod(uSky,-V,4.).rgb*1.5+vec3(.002,.006,.009),h);}
 o=vec4(max(col,0.),1.);
}`;
// 舱内体积光：沿视线在光照体里累积散射
export const fogFS = `
${TAU_T}${HASH}
in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uGD;uniform vec3 uCam,uRx,uUy,uFwd;uniform vec2 uTan;uniform sampler3D uVol,uNoise;uniform vec3 uVolO,uVolS,uG0,uG1,uG2,uGm;uniform float uVolF,uVolMir,uDens,uFrame,uT,uLoop,uMax,uAbs;uniform mat4 uHost;uniform vec3 uFogC;
void main(){vec2 nd=vUV*2.-1.;vec3 rd=uFwd+uRx*nd.x*uTan.x+uUy*nd.y*uTan.y;float vz=texelFetch(uGD,ivec2(gl_FragCoord.xy),0).r;if(vz<=0.)vz=uMax;vz=min(vz,uMax);
 float l=length(rd);vec3 p0=(uHost*vec4(uCam,1.)).xyz,d=mat3(uHost)*rd;float j=ign(gl_FragCoord.xy,uFrame);const int N=26;vec3 c=vec3(0.);float tr=1.;float pt=0.;
 for(int i=0;i<N;i++){float k=(float(i)+j)/float(N);float t=vz*k*k*.4+vz*k*.6;float dt=(t-pt)*l;pt=t;vec3 p=p0+d*t;vec3 q=p;if(uVolMir>.5)q.x=abs(q.x);q=(q-uVolO)*uVolS;if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))continue;
  vec3 e=textureLod(uVol,q,2.4).rgb*2.2+textureLod(uVol,q,3.6).rgb*5.+textureLod(uVol,q,4.8).rgb*11.;e*=uGm;float n=.55+.9*texture(uNoise,p*.006+vec3(0.,-uT*.004,uT*.002)).r;
  float s=uDens*n;c+=tr*(e.x*uG0+e.y*uG1+e.z*uG2+uFogC)*s*dt;tr*=exp(-s*dt*uAbs);}
 o=vec4(c,1.-tr);}`;
export const copyFS = `in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex;uniform float uW;void main(){vec3 c=min(texture(uTex,vUV).rgb,vec3(400.));float w=1./(1.+max(c.r,max(c.g,c.b))*.35);o=vec4(c*w,w)*uW;}`;
export const resolveFS = `in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex;void main(){vec4 c=texture(uTex,vUV);o=vec4(c.rgb/max(c.a,1e-5),1.);}`;
export const downFS = `in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;uniform float uFirst;
vec3 s(vec2 d){vec3 c=texture(uTex,vUV+d*uPx).rgb;return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.02):c;}
void main(){vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2)),j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
 o=vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.);}`;
export const upFS = `in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;uniform float uK;vec3 s(vec2 d){return texture(uTex,vUV+d*uPx).rgb;}
void main(){vec3 c=s(vec2(0))*4.+(s(vec2(1,0))+s(vec2(-1,0))+s(vec2(0,1))+s(vec2(0,-1)))*2.+s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1));o=vec4(c/16.*uK,1.);}`;
export const gradeFS = `
${HASH}
in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex,uBloom;uniform float uExp,uBloomK,uAsp,uVig,uSat;uniform vec2 uCA;
vec3 agxC(vec3 x){vec3 x2=x*x,x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
vec3 agx(vec3 v){const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 v=m*v;v=clamp(log2(max(v,1e-10)),-12.47393,4.026069);v=(v+12.47393)/16.5;v=agxC(v);
 float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v,0.),vec3(1.30));l=dot(v,vec3(.2126,.7152,.0722));v=l+uSat*(v-l);
 const mat3 i=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return i*v;}
void main(){vec3 c=texture(uTex,vUV).rgb;vec3 b=texture(uBloom,vUV).rgb;c=mix(c,b,uBloomK*.35)+b*uBloomK*.65;
 vec2 q=(vUV-.5)*vec2(min(uAsp,1.9)/1.78,1.);float v=1.-uVig*smoothstep(.25,.95,length(q)*1.35);c*=v*uExp;c=agx(c);
 c=clamp(c,0.,1.);float n=(h12(gl_FragCoord.xy)+h12(gl_FragCoord.xy+37.7)-1.)/255.;o=vec4(c+n*.9,dot(c,vec3(.299,.587,.114)));}`;
// 轻量边缘平滑（FXAA 类）
export const aaFS = `in vec2 vUV;layout(location=0) out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;
void main(){vec3 rM=texture(uTex,vUV).rgb;vec3 l=vec3(.299,.587,.114);float M=dot(rM,l),NW=dot(texture(uTex,vUV+vec2(-1,-1)*uPx).rgb,l),NE=dot(texture(uTex,vUV+vec2(1,-1)*uPx).rgb,l),SW=dot(texture(uTex,vUV+vec2(-1,1)*uPx).rgb,l),SE=dot(texture(uTex,vUV+vec2(1,1)*uPx).rgb,l);
 float mn=min(M,min(min(NW,NE),min(SW,SE))),mx=max(M,max(max(NW,NE),max(SW,SE)));if(mx-mn<max(.045,mx*.13)){o=vec4(rM,1.);return;}
 vec2 d=vec2(-((NW+NE)-(SW+SE)),(NW+SW)-(NE+SE));float r=max((NW+NE+SW+SE)*.03125,.0078125);float k=1./(min(abs(d.x),abs(d.y))+r);d=clamp(d*k,-6.,6.)*uPx;
 vec3 A=.5*(texture(uTex,vUV+d*(1./3.-.5)).rgb+texture(uTex,vUV+d*(2./3.-.5)).rgb),B=A*.5+.25*(texture(uTex,vUV-d*.5).rgb+texture(uTex,vUV+d*.5).rgb);float lb=dot(B,l);o=vec4(mix(rM,(lb<mn||lb>mx)?A:B,.75),1.);}`;
// 光照体：把 8bit 占用/发光转为浮点，并注入一次反弹
export const volFS = `
${TAU_T}
in vec2 vUV;layout(location=0) out vec4 o;uniform sampler3D uVol;uniform float uZ,uBounce;uniform vec3 uS;
vec4 cn(vec3 p,vec3 d){float t=1.6;vec3 c=vec3(0.);float a=0.;for(int i=0;i<9;i++){float dm=max(1.,1.15*t);vec3 q=(p+d*t)*uS;if(uBounce>1.5)q.x=abs(q.x);if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))break;float l=log2(dm);vec4 s=textureLod(uVol,q,l);c+=(1.-a)*s.rgb*pow(2.,l*.75)*1.25;a+=(1.-a)*s.a;t+=dm*.75;if(a>.97)break;}return vec4(c,a);}
void main(){vec3 p=vec3(gl_FragCoord.xy,uZ+.5);vec4 s=texelFetch(uVol,ivec3(p),0);
 if(uBounce<.5){o=vec4(s.rgb*s.rgb/1.6,s.a);return;}
 vec3 e=s.rgb;if(s.a>.05){vec3 c=vec3(0.);float w=0.;
  for(int i=0;i<14;i++){vec3 d=i<8?normalize(vec3((i&1)==0?1.:-1.,(i&2)==0?1.:-1.,(i&4)==0?1.:-1.)):i==8?vec3(1,0,0):i==9?vec3(-1,0,0):i==10?vec3(0,1,0):i==11?vec3(0,-1,0):i==12?vec3(0,0,1):vec3(0,0,-1);
   vec3 q=(p+d*2.)*uS;if(uBounce>1.5)q.x=abs(q.x);if(textureLod(uVol,q,0.).a>.5)continue;vec4 k=cn(p,d);c+=k.rgb;w+=1.;}
  if(w>0.)e+=c/w*s.a*.34;}
 o=vec4(e,s.a);}`;
