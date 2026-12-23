import { TAU_T, HASH } from './shaders_voxel.js';
import { NL, LIGHTS } from './shaders_post.js';
const VIEW = `uniform mat4 uVP;uniform vec3 uCam,uRx,uUy,uFwd;uniform vec2 uTan,uRes;uniform float uT,uLoop,uFrame;uniform sampler2D uGD;uniform sampler3D uNoise;`;
const SCD = `float scene(){float z=texelFetch(uGD,ivec2(gl_FragCoord.xy),0).r;return z<=0.?1e7:z;}`;
/* 发光线段：弹迹、光弹、光束、火花、投影线。D.x 类型：0 普通 1 主炮光束 2 脉冲弹 3 尾迹 */
export const lineVS = `
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec4 aC;layout(location=3) in vec4 aD;${VIEW}
out vec2 vP;flat out vec4 vC,vD;flat out float vLen,vW;out float vZ;out vec3 vWp;
void main(){vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));vec3 a=aA.xyz,b=aB.xyz;vec3 F=normalize(cross(uRx,uUy))*-1.;
 float za=dot(a-uCam,F),zb=dot(b-uCam,F),nz=1.5;if(za<nz&&zb<nz){gl_Position=vec4(2.,2.,2.,1.);return;}float ta=0.,tb=1.;if(za<nz)ta=(nz-za)/(zb-za);if(zb<nz)tb=(nz-za)/(zb-za);
 float t=mix(ta,tb,c.x);vec3 p=mix(a,b,t);vec3 d=normalize(b-a+vec3(1e-5));vec3 V=normalize(uCam-p);vec3 s=cross(d,V);float sl=length(s);s=sl>1e-3?s/sl:uRx;
 float w=mix(aA.w,aB.w,t);float zz=dot(p-uCam,F);float mw=zz*uTan.y/uRes.y*1.6;float k=w<mw?w/mw:1.;w=max(w,mw);
 float cap=aD.x>2.5?0.:w;p+=s*(c.y*2.-1.)*w+d*(c.x*2.-1.)*cap*step(ta,0.)*step(1.,tb);
 vP=vec2(t,c.y*2.-1.);vC=vec4(aC.rgb*k,aC.a);vD=aD;vLen=distance(a,b);vW=w;vZ=zz;vWp=p;gl_Position=uVP*vec4(p,1.);}`;
export const lineFS = `${TAU_T}${HASH}${VIEW}${SCD}
in vec2 vP;flat in vec4 vC,vD;flat in float vLen,vW;in float vZ;in vec3 vWp;layout(location=0) out vec4 o;
void main(){float sc=scene();float f=smoothstep(-.6,.35,(sc-vZ)/max(vW,1.));if(f<=0.)discard;float x=vP.y,ax=abs(x),t=vP.x;int ty=int(vD.x+.5);vec3 c;
 float edge=1.-ax;edge=clamp(edge,0.,1.);
 if(ty==1){ // 主炮：亮核 + 透明外晕 + 沿射向流动的细纹 + 起射环
  float s=t*vLen;float n=texture(uNoise,vec3(s*.0042-uT*3.1,x*.35+vD.y,uT*.55)).r,n2=texture(uNoise,vec3(s*.016-uT*7.,x*.8+.3,uT*1.1)).r;
  float wob=1.+.16*sin(s*.045-uT*46.)+.10*sin(s*.11-uT*71.);float core=exp(-pow(ax/(.088*wob*vD.z),2.));float sh=exp(-pow(ax/(.30*wob),2.));float hal=exp(-ax*ax*7.5)*edge;
  float fil=smoothstep(.56,.74,n)*exp(-pow(ax/.44,2.))+.8*smoothstep(.62,.8,n2)*exp(-pow(ax/.24,2.));
  float hel=0.;for(int k=0;k<3;k++){float q=sin(s*.036-uT*21.+float(k)*2.094)*.36;hel+=exp(-pow((x-q)/.020,2.))*(.4+.6*n);}
  c=vec3(1.,.90,.72)*core*13.+vec3(1.,.40,.09)*sh*1.9+vec3(1.,.22,.035)*hal*.62+vec3(1.,.44,.12)*(fil*2.4+hel*2.2);c*=vC.rgb*mix(1.,smoothstep(1.,.80,t),step(vD.w,.5));o=vec4(c*f,0.);return;}
 if(ty==2){float h=t;float core=exp(-pow(ax/.20,2.))*smoothstep(.0,.75,h);float hal=exp(-ax*ax*6.)*edge*pow(h,1.6);c=vC.rgb*(hal*1.15)+mix(vC.rgb,vec3(max(vC.b,vC.r))*.6,.75)*core*pow(h,1.5)*5.5;o=vec4(c*f,0.);return;}
 if(ty==3){float n=texture(uNoise,vWp*.009+vec3(vD.y)).r;float a=exp(-ax*ax*3.6)*edge*mix(vC.a,vD.w,t)*smoothstep(vD.z*.75,vD.z*.75+.35,n+.12);o=vec4(vC.rgb*a*f,a*f*.72);return;}
 float core=exp(-pow(ax/.26,2.)),hal=exp(-ax*ax*5.)*edge;float fd=mix(vD.z,vD.w,t);float mx=max(vC.r,max(vC.g,vC.b));c=(vC.rgb*hal*.65+mix(vC.rgb,vec3(min(mx,1.7)),.45*vC.a)*core*1.6)*fd;o=vec4(c*f,0.);}`;
/* 软粒：0 辉光 1 烟尘 2 冲击环 3 爆闪 4 炮口叉焰 */
export const sprVS = `
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec4 aC;${VIEW}
out vec2 vP;flat out vec4 vB,vC;out float vZ;flat out float vS;out vec3 vWp;
void main(){vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;float cs=cos(aC.y),sn=sin(aC.y);vec2 q=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs);vec3 p=aA.xyz+(uRx*q.x+uUy*q.y)*aA.w;vec3 F=normalize(cross(uRx,uUy))*-1.;vZ=dot(aA.xyz-uCam,F);vP=c;vB=aB;vC=aC;vS=aA.w;vWp=p;gl_Position=vZ<1.?vec4(2.,2.,2.,1.):uVP*vec4(p,1.);}`;
export const sprFS = `${TAU_T}${HASH}${VIEW}${SCD}
in vec2 vP;flat in vec4 vB,vC;in float vZ;flat in float vS;in vec3 vWp;layout(location=0) out vec4 o;
void main(){float r=length(vP);if(r>1.)discard;float f=clamp((scene()-vZ+vS*.25)/(vS*.5),0.,1.)*smoothstep(1.,1.+min(vS*.4,30.),vZ);if(f<=0.)discard;int ty=int(vC.x+.5);float e=1.-r;
 if(ty==0){float g=exp(-r*r*5.5)*smoothstep(0.,.3,e);o=vec4(vB.rgb*g*f,0.);return;}
 if(ty==1){vec3 q=vec3(vP*.36,vC.z*7.)+vC.z*3.;float n=texture(uNoise,q+vec3(0,0,uT*.02)).r*.65+texture(uNoise,q*2.4+vec3(.3,0,uT*.03)).r*.35;float a=smoothstep(vC.w,vC.w+.34,n*(1.15-r*r*.8)+.06)*smoothstep(0.,.45,e)*vB.a*f;float hl=.6+.7*smoothstep(.3,.8,n);o=vec4(vB.rgb*hl*a,a);return;}
 if(ty==2){float w=vC.w;float g=exp(-pow((r-.82)/w,2.))+.35*exp(-pow((r-.82)/(w*3.),2.))*step(r,.82);float n=texture(uNoise,vec3(vP*.7,vC.z*5.)).r;o=vec4(vB.rgb*g*(.35+1.1*n)*f*smoothstep(0.,.1,e),0.);return;}
 float an=atan(vP.y,vP.x);float n=texture(uNoise,vec3(cos(an)*.7+vC.z*3.,sin(an)*.7,vC.z*7.)).r;float ray=pow(max(0.,1.-r/(.32+.75*n)),2.);float n2=texture(uNoise,vec3(vP*.8,vC.z*5.+uT*.2)).r;float body=smoothstep(.72,.0,r+(n2-.5)*.7);float core=exp(-r*r*26.);
 float mx=max(vB.r,max(vB.g,vB.b));vec3 c=mix(vB.rgb,vec3(1.,.90,.74)*min(mx,2.2),clamp(core*1.6,0.,1.))*(core*3.4+ray*1.5+body*1.0);o=vec4(c*f,0.);}`;
/* 推进尾焰：盒代理内光线步进 */
export const plumeVS = `
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec4 aC;${VIEW}
flat out vec3 vO,vX,vY,vD;flat out vec4 vC;flat out float vR,vL;out vec3 vWp;
void main(){int i=gl_VertexID;vec3 c=vec3(float((0x287a>>i)&1),float((0x02af>>i)&1),float((0x31e3>>i)&1));vec3 d=aB.xyz;vec3 x=normalize(cross(vec3(0,1,0),d)),y=cross(d,x);float R=aA.w,L=aB.w;float w=R*1.9;vec3 p=aA.xyz+x*(c.x*2.-1.)*w+y*(c.y*2.-1.)*w+d*(c.z*(L+R*.6)-R*.6);vO=aA.xyz;vX=x;vY=y;vD=d;vC=aC;vR=R;vL=L;vWp=p;gl_Position=uVP*vec4(p,1.);}`;
export const plumeFS = `${TAU_T}${HASH}${VIEW}${SCD}
flat in vec3 vO,vX,vY,vD;flat in vec4 vC;flat in float vR,vL;in vec3 vWp;layout(location=0) out vec4 o;
void main(){vec3 rd=vWp-uCam;float len=length(rd);rd/=len;vec3 F=normalize(uFwd);float sc=scene()/max(dot(rd,F),1e-3);vec3 q=uCam-vO;vec3 lo=vec3(dot(q,vX),dot(q,vY),dot(q,vD)),ld=vec3(dot(rd,vX),dot(rd,vY),dot(rd,vD));
 float w=vR*1.9;vec3 inv=1./(ld+vec3(1e-6));vec3 a=(vec3(-w,-w,-vR*.6)-lo)*inv,b=(vec3(w,w,vL)-lo)*inv;vec3 mn=min(a,b),mx=max(a,b);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,sc));if(t1<=t0)discard;
 float th=vC.x,bo=vC.y,sd=vC.z;const int N=14;float dt=(t1-t0)/float(N);float j=ign(gl_FragCoord.xy,uFrame);vec3 c=vec3(0.);
 for(int i=0;i<N;i++){vec3 p=lo+ld*(t0+(float(i)+j)*dt);float s=max(p.z,0.)/vL,r=length(p.xy)/vR;if(p.z<-vR*.6||s>1.)continue;
  vec3 np=vec3(p.xy/vR*.22,p.z/vR*.075-uT*(36./uLoop)*(1.+0.)*4.)+sd;float n=texture(uNoise,np).r,n2=texture(uNoise,np*2.3+.4).g;
  float wd=mix(.86,.50,smoothstep(0.,.25,s))*(1.-s*.55)*(1.+.12*(n-.5));float cw=.50*(1.-s*.75)+.02;
  float core=exp(-pow(r/cw,2.)*2.2)*exp(-s*mix(5.2,2.9,bo));float dia=1.+.55*cos(p.z/vR*2.6-1.)*exp(-p.z/vR*.22);
  float sheath=exp(-pow(r/wd,2.)*2.4)*exp(-s*3.3)*(.35+1.25*n);float fil=smoothstep(.55,.75,n2)*exp(-pow((r-wd*.72)/.26,2.))*exp(-s*2.4)*(1.-s);
  float en=smoothstep(-.6,.1,p.z/vR)*(1.-smoothstep(.75,1.,s));
  c+=(vec3(1.,.74,.40)*core*dia*(3.0+2.6*bo)+mix(vec3(1.,.40,.08),vec3(.95,.17,.035),smoothstep(.05,.6,s))*sheath*(1.7+1.0*bo)+vec3(1.,.34,.07)*fil*1.5)*en;}
 o=vec4(c*dt/vR*th*.62*vC.w,0.);}`;
/* 护盾：贴体亮弧先出现，再向外撑开；叶脉形流纹 */
export const shieldVS = `
layout(location=0) in vec3 aP;layout(location=1) in vec4 i0;layout(location=2) in vec4 i1;layout(location=3) in vec4 i2;layout(location=4) in vec4 i3;layout(location=5) in vec4 i4;${VIEW}
out vec3 vN,vWp,vS;flat out vec4 vA,vB;out float vZ;
void main(){vec3 rad=i3.xyz;vec3 k=mix(vec3(.82,.60,.93),vec3(1.),smoothstep(.27,.90,i4.x));vec3 q=aP;vec3 e=sign(q)*pow(abs(q),vec3(.80,.86,.92));float tail=smoothstep(.2,-1.,aP.z);e=vec3(sign(q.xy)*pow(abs(q.xy),vec2(.94,.98)),q.z);float nose=smoothstep(.0,1.,aP.z);vec3 l=e*rad*k*vec3(vec2(1.-.12*tail-.20*nose),1.);vec3 n=normalize(aP/rad);
 vec3 w=vec3(dot(i0,vec4(l,1.)),dot(i1,vec4(l,1.)),dot(i2,vec4(l,1.)));vN=vec3(dot(i0.xyz,n),dot(i1.xyz,n),dot(i2.xyz,n));vWp=w;vS=aP;vA=i4;vB=vec4(rad,i3.w);vZ=dot(w-uCam,normalize(cross(uRx,uUy))*-1.);gl_Position=uVP*vec4(w,1.);}`;
export const shieldFS = `${TAU_T}${HASH}${VIEW}${SCD}
in vec3 vN,vWp,vS;flat in vec4 vA,vB;in float vZ;layout(location=0) out vec4 o;
void main(){float sc=scene();float dz=sc-vZ;if(dz<0.)discard;vec3 V=normalize(uCam-vWp),N=normalize(vN);float nv=abs(dot(N,V));float fr=pow(1.-nv,4.2);float open=vA.x,str=vA.y,thin=vA.z,seed=vB.w;
 float z=vS.z,ph=atan(vS.y,vS.x)/TAU;float L=vB.z*2.;float per=max(6.,floor(vB.x/14.));
 float front=mix(1.15,-1.25,smoothstep(.25,.92,open));float lead=exp(-abs(z-front)*mix(7.,5.,open))*(1.-smoothstep(.9,1.,open));float vis=smoothstep(front-.02,front+.18,z);
 float u=z*L/(18.+vB.x*.20),v=ph*per;float row=floor(v),fv=abs(fract(v)-.5)*2.;float lf=fract(u*.5+(1.-fv*fv)*-.55+mod(row,2.)*.5-uT*(16./uLoop)); // 叶脉：错列的叉尖叶片向舰尾滑动
 float px=fwidth(u)*.5;float ln=smoothstep(.030+px,.0,min(lf,1.-lf));float ln2=exp(-lf*5.5)*.55+smoothstep(.05,.0,abs(fv-.985)-.01)*.5;
 float n=texture(uNoise,vec3(vS.xy*.55,z*.8-uT*(12./uLoop))+seed).r,n2=smoothstep(.34,.72,texture(uNoise,vec3(vS.xy*.8,z*1.1-uT*(28./uLoop))+seed*3.).r);
 float rip=0.;for(int k=0;k<3;k++){vec3 h=normalize(vec3(h11(seed*9.+float(k))*2.-1.,h11(seed*5.+float(k)*3.)*1.6-.8,h11(seed*7.+float(k)*2.)*2.-1.));float d=distance(vS,h);float q=fract(uT*(float(24+k*4)/uLoop)+h11(seed+float(k)*4.1));rip+=exp(-pow((d-q*2.2)/.045,2.))*(1.-q)*(1.-q);}
 float slide=pow(.5+.5*cos((z*.5+ph*2.+uT*(16./uLoop))*TAU),18.);
 float thinN=smoothstep(thin*1.25-.25,thin*1.25+.05,n);
 float pat=(ln*.60+ln2*.20)*(.10+1.25*n2)+rip*.45+slide*(.10+.45*fr);
 float touch=exp(-dz/ (3.+vZ*.004))*.7;
 vec3 ice=vec3(.07,.55,1.),hot=vec3(.50,.88,1.);
 vec3 c=ice*(fr*.95+.004+n*.010)+ice*pat*(.40+.85*pow(1.-nv,1.5))+hot*(pat*fr*.5+touch*.40);
 c*=vis*thinN*str;c+=hot*lead*(.55+1.6*ln+fr*1.4)*min(str,1.)*1.25*smoothstep(.22,.34,open);
 if(open<.8){ // 先贴着舰体亮起的叉形细弧：由舰首向舰尾逐道点亮，随后随护盾一同撑开
  float na=vB.x>200.?17.:8.,rz=(z*.5+.5)*na-abs(fract(ph*2.+.25)-.5)*1.5,ri=floor(rz),pw=fwidth(rz);float af=mix(1.12,-1.5,smoothstep(-.06,.36,open));float pass=(ri+.5)/na*2.-1.-af;
  float ang=fract(ph+h11(ri*1.7+seed*13.)),len=(.24+.34*h11(ri*2.3+seed*7.))*smoothstep(0.,.55,pass);float hw=vB.x>200.?.020:.022;float ar=smoothstep(hw+pw*1.2,hw,abs(fract(rz)-.5))*step(ang,len);
  float hd=exp(-(len-ang)*34.)*step(ang,len);c+=(ice*1.1+hot*(.35+2.2*hd))*ar*step(0.,pass)*(1.-smoothstep(.50,.84,open))*1.7;}
 float bk=dot(N,V)<0.?.45:1.;o=vec4(c*bk*vA.w,0.);}`;
/* 星点 */
export const starVS = `layout(location=0) in vec4 aP;layout(location=1) in vec4 aC;${VIEW}uniform vec3 uPlD;uniform float uPlR;out vec3 vC;
void main(){vec4 p=uVP*vec4(uCam+aP.xyz*9000.,1.);if(acos(clamp(dot(aP.xyz,uPlD),-1.,1.))<uPlR)p=vec4(2.,2.,2.,1.);gl_Position=vec4(p.xy,p.w*.9999,p.w);float s=aP.w*uRes.y/1080.;gl_PointSize=max(s*2.6,2.2);float tw=1.+.22*sin(uT*TAU_*floor(8.+aC.a*22.)/uLoop+aC.a*50.);vC=aC.rgb*tw*min(1.,s);}`.replace('TAU_', '6.2831853');
export const starFS = `uniform sampler2D uGD;in vec3 vC;layout(location=0) out vec4 o;void main(){if(texelFetch(uGD,ivec2(gl_FragCoord.xy),0).r>0.)discard;vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);o=vec4(vC*exp(-r*4.2)*step(r,1.),0.);}`;
/* 近处漂浮尘：环绕镜头循环的盒，受附近事件光照亮 */
export const dustVS = `${VIEW}${HASH}${LIGHTS}
uniform vec4 uDust;uniform vec3 uDustC,uDustV,uDustO;uniform float uSunK;out vec2 vP;out vec3 vC;out float vZ;
void main(){float id=float(gl_InstanceID);vec3 h=vec3(h11(id*1.37+.1),h11(id*2.11+3.7),h11(id*3.73+9.2));vec3 B=vec3(uDust.x);vec3 p=mod(h*B+uDustO-uCam,B)-B*.5+uCam;float d=distance(p,uCam);
 vec3 st=uDustV*uDust.y;vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));float hs=h11(id*5.1);float w=uDust.z*(.35+1.3*hs*hs);vec3 a=p-st*.5,b=p+st*.5;vec3 ax=length(st)>w?normalize(st):uRx;vec3 V=normalize(uCam-p);vec3 s=cross(ax,V);float sl=length(s);s=sl>1e-3?s/sl:uUy;
 float mw=d*uTan.y/uRes.y*1.1;float k=min(1.,w/mw);w=max(w,mw);vec3 q=mix(a,b,c.x)+ax*(c.x*2.-1.)*w+s*(c.y*2.-1.)*w;float ls=max(length(st)/w,1.);vP=c*2.-1.;
 vec3 l=uDustC*uSunK*(.4+.9*hs);for(int i=0;i<uNL;i++){vec3 L;l+=lightAt(i,p,L)*.10;}
 float fade=smoothstep(uDust.x*.5,uDust.x*.36,d)*smoothstep(3.,16.,d);vC=l*fade*k*k/pow(ls,.55);vZ=dot(p-uCam,normalize(cross(uRx,uUy))*-1.);gl_Position=vZ<1.?vec4(2.,2.,2.,1.):uVP*vec4(q,1.);}`;
export const dustFS = `uniform sampler2D uGD;in vec2 vP;in vec3 vC;in float vZ;layout(location=0) out vec4 o;void main(){float z=texelFetch(uGD,ivec2(gl_FragCoord.xy),0).r;if(z>0.&&z<vZ)discard;float a=exp(-vP.y*vP.y*3.5)*smoothstep(1.,.4,abs(vP.x))*smoothstep(1.,.7,abs(vP.y));o=vec4(vC*a,0.);}`;
/* 透明体素（玻璃屏、投影板） */
export const glassFS = `
${TAU_T}${HASH}
in vec3 vM,vW,vV;flat in vec3 vN,vNM;flat in int vMat;flat in vec4 vA,vB,vC;flat in vec3 vR0,vR1,vR2,vT1,vT2;uniform vec3 uCam,uFwd;uniform sampler2D uMat,uGD;uniform float uEmis;uniform float uT,uLoop;layout(location=0) out vec4 o;
void main(){float z=dot(vW-uCam,uFwd);float sc=texelFetch(uGD,ivec2(gl_FragCoord.xy),0).r;if(sc>0.&&sc<z-.02)discard;vec4 m1=texelFetch(uMat,ivec2(vMat,1),0),m2=texelFetch(uMat,ivec2(vMat,2),0);vec3 cell=floor(vM-vNM*.5+1e-3),f=vM-cell;vec3 aN=abs(vNM);vec2 uv=aN.x>.5?f.yz:aN.y>.5?f.zx:f.xy;vec2 e=min(uv,1.-uv);float ed=smoothstep(.10,.02,min(e.x,e.y));
 vec3 V=normalize(uCam-vW);float fr=pow(1.-abs(dot(V,vN)),3.);float gv=m2.y<.5?vB.x:m2.y<1.5?vB.y:vB.z;float k=1.;if(m2.z>2.5&&m2.z<3.5){float col=cell.x+cell.z,row=cell.y;float bars=step(row*.0+h11(floor(col/2.)+floor(uT*1.5)*.0)*8.+2.*sin(uT*1.3+col*.35),mod(row,16.));float ln=step(.90,h13(vec3(floor(col/3.),row,floor(uT*2.5))));float scan=exp(-pow(fract(row*.06-uT*.22)-.5,2.)*60.);k=.22+.75*step(.55,h13(vec3(floor(col/4.),floor(row/3.),floor(uT*.7+h11(floor(row/3.))*4.))))+ln*1.2+scan*.6;}
 vec3 c=m1.rgb*m1.a*gv*k*uEmis*(.55+.6*ed)+m1.rgb*fr*.25;float a=clamp(m2.w+ed*.10+fr*.25,0.,1.);o=vec4(c,a);}`;
