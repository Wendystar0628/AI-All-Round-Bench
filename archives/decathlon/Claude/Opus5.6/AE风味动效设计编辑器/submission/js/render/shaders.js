export const VQ = `in vec2 aP;out vec2 uv;void main(){uv=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}`;
export const VQF = `in vec2 aP;out vec2 uv;void main(){uv=vec2(aP.x*.5+.5,.5-aP.y*.5);gl_Position=vec4(aP,0.,1.);}`;
const HSL = `vec3 rgb2hsl(vec3 c){float a=max(max(c.r,c.g),c.b),b=min(min(c.r,c.g),c.b),l=(a+b)*.5,d=a-b;if(d<1e-5)return vec3(0.,0.,l);float s=l>.5?d/max(2.-a-b,1e-5):d/max(a+b,1e-5),h=a==c.r?(c.g-c.b)/d+(c.g<c.b?6.:0.):a==c.g?(c.b-c.r)/d+2.:(c.r-c.g)/d+4.;return vec3(h/6.,s,l);}
float h2r(float p,float q,float t){t=fract(t);return t<1./6.?p+(q-p)*6.*t:t<.5?q:t<2./3.?p+(q-p)*(2./3.-t)*6.:p;}vec3 hsl2rgb(vec3 c){if(c.y<=0.)return vec3(c.z);float q=c.z<.5?c.z*(1.+c.y):c.z+c.y-c.z*c.y,p=2.*c.z-q;return vec3(h2r(p,q,c.x+1./3.),h2r(p,q,c.x),h2r(p,q,c.x-1./3.));}`;
const F = b => `in vec2 uv;out vec4 o;uniform sampler2D T;uniform vec2 px;${b}`;
const pix = (u, b, pre = '') => F(`${u}${pre}void main(){vec4 t=texture(T,uv);float a=t.a;vec3 c=a>1e-5?t.rgb/a:vec3(0.);${b}o=vec4(c*a,a);}`);
export const FS = {
  copy: F(`uniform float k;void main(){o=texture(T,uv)*k;}`),
  sub: F(`uniform vec4 r;void main(){vec2 q=r.xy+uv*r.zw;o=texture(T,q)*float(q.x>=0.&&q.y>=0.&&q.x<=1.&&q.y<=1.);}`), // 取子区域
  blend: F(`uniform sampler2D B;uniform vec4 r;uniform float op;uniform int m;void main(){vec4 b=texture(B,uv);vec2 q=(uv-r.xy)/r.zw;vec4 s=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?vec4(0.):texture(T,q)*op;
    vec3 cs=s.a>1e-5?s.rgb/s.a:vec3(0.),cb=b.a>1e-5?b.rgb/b.a:vec3(0.),B1=cs;if(m==1)B1=min(vec3(max(1.,max(max(cb.r,cb.g),cb.b))),cb+cs);else if(m==2)B1=cb+cs-cb*cs;else if(m==3)B1=cb*cs;else if(m==4)B1=mix(2.*cb*cs,1.-2.*(1.-cb)*(1.-cs),step(.5,cb));
    o=vec4(s.rgb*(1.-b.a)+b.rgb*(1.-s.a)+s.a*b.a*B1,s.a+b.a-s.a*b.a);}`),
  mask: F(`uniform sampler2D M;void main(){o=texture(T,uv)*texture(M,uv).r;}`),
  maskOp: F(`uniform sampler2D M;uniform int m;uniform float op;uniform bool inv;void main(){float a=texture(T,uv).r,k=clamp(texture(M,uv).a,0.,1.);if(inv)k=1.-k;k*=op;o=vec4(m==0?a+k-a*k:m==1?a*(1.-k):a*k);}`),
  matte: F(`uniform sampler2D M;uniform vec4 r;uniform int m;void main(){vec4 t=texture(T,uv),k=texture(M,r.xy+uv*r.zw);float v=m<2?k.a:dot(k.rgb,vec3(.2126,.7152,.0722));if(m==1||m==3)v=1.-v;o=t*clamp(v,0.,1.);}`),
  adjust: F(`uniform sampler2D X,M;uniform float op;uniform vec4 r;void main(){float k=texture(M,uv).r*op;o=mix(texture(T,uv),texture(X,uv),k);}`),
  gauss: F(`uniform vec2 d;uniform float s;void main(){vec4 a=texture(T,uv);float w=1.;int n=int(ceil(s*3.));for(int i=1;i<=n;i+=2){float x=float(i),y=x+1.,g0=exp(-x*x/(2.*s*s)),g1=y>float(n)+.5?0.:exp(-y*y/(2.*s*s)),g=g0+g1,q=(x*g0+y*g1)/g;a+=(texture(T,uv+d*q)+texture(T,uv-d*q))*g;w+=2.*g;}o=a/w;}`),
  bright: F(`uniform float th;uniform vec3 tint;void main(){vec4 t=texture(T,uv);float m=max(max(t.r,t.g),t.b);float k=th<=0.?1.:smoothstep(th*.8,min(1.,th*1.15)+.02,m);o=vec4(t.rgb*tint*k,t.a*k);}`),
  glowAdd: F(`uniform sampler2D G,G2;uniform float k;void main(){vec4 t=texture(T,uv);vec3 g=(texture(G,uv).rgb*.6+texture(G2,uv).rgb*.4)*k;float ga=clamp(max(max(g.r,g.g),g.b),0.,1.);vec3 q=t.rgb+g*(1.-clamp(t.rgb,0.,1.)*.55);o=vec4(q,max(t.a,ga+t.a*(1.-ga)));}`),
  shadow: F(`uniform sampler2D G;uniform vec2 off;uniform vec4 col;uniform bool only;void main(){vec4 t=texture(T,uv);float a=texture(G,uv-off).a*col.a;vec4 s=vec4(col.rgb*a,a);o=only?s:t+s*(1.-t.a);}`),
  hsl: pix(`uniform vec3 v;uniform bool col;`, `vec3 h=rgb2hsl(clamp(c,0.,1.));if(col){h.x=fract(v.x/360.);h.y=clamp(.25+v.y/200.,0.,1.);}else{h.x=fract(h.x+v.x/360.);h.y=clamp(v.y>0.?h.y+(1.-h.y)*0.+h.y*v.y/50.:h.y*(1.+v.y/100.),0.,1.);}c=hsl2rgb(h);float L=v.z/100.;c=L>0.?mix(c,vec3(1.),L):c*(1.+L);`, HSL),
  expo: pix(`uniform vec3 v;`, `c*=exp2(v.x);c=(c-.5)*(1.+v.y/100.*(v.y>0.?2.:1.))+.5;c=pow(max(c,0.),vec3(1./v.z));`),
  tint: pix(`uniform vec3 A,B;uniform float k;`, `float l=dot(c,vec3(.2126,.7152,.0722));c=mix(c,mix(A,B,clamp(l,0.,1.)),k);`),
  fill: pix(`uniform vec3 A;uniform float k;`, `c=mix(c,A,k);`),
  dirblur: F(`uniform vec2 d;void main(){vec4 a=vec4(0.);for(int i=-24;i<=24;i++)a+=texture(T,uv+d*float(i)/48.);o=a/49.;}`),
  vignette: F(`uniform vec3 v;uniform vec4 r;void main(){vec4 t=texture(T,uv);vec2 q=(uv*r.zw+r.xy-.5)*2.;float d=length(q)/1.414,s=v.y*.9+.1;float k=1.-v.x*smoothstep(s*(1.-v.z),s+v.z*.5+.001,d);o=vec4(t.rgb*k,t.a);}`),
  grain: F(`uniform vec3 v;uniform vec2 sz;float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}void main(){vec4 t=texture(T,uv);vec2 q=floor(uv*sz/max(v.y,.5));float n=h(vec3(q,v.z))+h(vec3(q+71.,v.z+3.))-1.;float l=dot(t.rgb,vec3(.33));o=vec4(max(t.rgb+n*v.x*.5*(.35+.65*(1.-abs(l*2.-1.)))*t.a,0.),t.a);}`),
  chroma: F(`uniform vec2 d;void main(){vec2 e=(uv-.5)*2.;vec4 a=texture(T,uv+d*e),b=texture(T,uv),c=texture(T,uv-d*e);o=vec4(a.r,b.g,c.b,max(b.a,max(a.a,c.a)));}`),
  displace: F(`uniform vec4 v;uniform vec2 sz;float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}float n(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}void main(){vec3 p=vec3(uv*sz/v.y,v.z);vec2 q=vec2(n(p)+.5*n(p*2.1)-.75,n(p+37.)+.5*n(p*2.1+19.)-.75);o=texture(T,uv+q*v.x*2.*px);}`),
  present: F(`uniform vec4 r;uniform vec3 bg;uniform bool chk;uniform vec2 sz;void main(){vec4 t=texture(T,uv);vec3 b=bg;if(chk){vec2 q=floor(uv*sz/9.);b=vec3(mod(q.x+q.y,2.)<1.?.17:.23);}o=vec4(t.rgb+b*(1.-t.a),1.);}`),
};
// 2D 图形填充
export const V2D = `in vec2 aP;uniform vec4 A;uniform vec2 B;uniform vec2 sz;void main(){vec2 p=mat2(A.xy,A.zw)*aP+B;gl_Position=vec4(p/sz*2.-1.,0.,1.);}`;
export const F2D = `out vec4 o;uniform vec4 col;void main(){o=col;}`;
export const V2M = `in vec3 aP;in vec3 aC;uniform vec4 A;uniform vec2 B;uniform vec2 sz;uniform bool hasC;uniform vec4 col;out vec4 c;void main(){vec2 p=mat2(A.xy,A.zw)*aP.xy+B;gl_Position=vec4(p/sz*2.-1.,0.,1.);c=hasC&&aC.r>=0.?vec4(aC*col.a,col.a):vec4(col.rgb*col.a,col.a);}`;
export const F2M = `in vec4 c;out vec4 o;void main(){o=c;}`;
export const V2T = `in vec2 aP;uniform vec4 A;uniform vec2 B;uniform vec2 sz;uniform vec4 box;uniform vec2 tz;out vec2 uv;void main(){vec2 q=aP*.5+.5,l=box.xy+q*box.zw;uv=l*tz;vec2 p=mat2(A.xy,A.zw)*l+B;gl_Position=vec4(p/sz*2.-1.,0.,1.);}`;
export const F2T = `in vec2 uv;out vec4 o;uniform sampler2D T;void main(){o=texture(T,uv);}`;

// ---------- 三维 ----------
export const V3 = `in vec3 aP;in vec3 aN;in vec3 aR;in float aX;in vec3 aC;uniform mat4 W,VP;uniform mat3 NM;uniform bool hasH,hasC;out vec3 wp,wn,rp,vc;out float heat;out vec2 uv;uniform vec4 box;uniform bool plane;
void main(){vec4 w=W*vec4(aP,1.);wp=w.xyz;wn=NM*aN;rp=aR;heat=hasH?aX:1.;vc=hasC?aC:vec3(-1.);uv=plane?(aP.xy-box.xy)/box.zw:vec2(0.);gl_Position=VP*w;}`;
export const FDEPTH = `in vec2 uv;uniform bool plane;uniform sampler2D T;uniform float cut;out vec4 o;void main(){if(plane&&texture(T,uv).a<cut)discard;o=vec4(1.);}`;
const NOISE = `float h1(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.5+vn(p*2.03+7.)*.27+vn(p*4.1+3.)*.15+vn(p*8.3)*.08;}
vec3 dimple(vec3 p){vec3 b=floor(p),f=p-b,g=vec3(0.);float W=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){vec3 q=vec3(i,j,k),r=q+h3(b+q)*.85-f;float w=exp(-10.*dot(r,r));g+=r*w;W+=w;}return -2.*g/W;}`;
const ENV = `uniform vec3 eSky,eGnd,eKey;uniform vec4 eP;/*强度,灯箱,旋转,遮蔽*/
float bx(vec3 d,vec3 c,vec3 r,vec2 h,float w){float z=dot(d,c);if(z<=.02)return 0.;vec3 u=cross(c,r);float x=abs(dot(d,r)/z)/h.x,y=abs(dot(d,u)/z)/h.y;return smoothstep(1.+w,max(1.-w,0.),x)*smoothstep(1.+w,max(1.-w,0.),y);}
vec3 env(vec3 d,float r){float c=cos(eP.z),s=sin(eP.z);d=vec3(c*d.x-s*d.z,d.y,s*d.x+c*d.z);float u=-d.y;float hz=.12+r*.9;vec3 b=mix(eGnd,eSky,smoothstep(-hz,hz,u));b*=mix(1.,.55,smoothstep(.2,1.,abs(u))*(1.-r));b+=eSky*.35*exp(-pow(u/(.16+r*.5),2.));
float w=.12+r*1.6,n=1./(1.+r*1.4);vec3 L=vec3(0.);L+=eKey*3.2*bx(d,normalize(vec3(-.55,-.62,-.56)),normalize(vec3(.71,0.,-.70)),vec2(.62,.42),w);L+=mix(eKey,eSky,.6)*2.2*bx(d,normalize(vec3(.86,-.12,-.5)),normalize(vec3(.5,0.,.86)),vec2(.13,.95),w);L+=eKey*1.6*bx(d,normalize(vec3(.12,-.97,.2)),vec3(1.,0.,0.),vec2(1.1,.3),w);L+=mix(eKey,eSky,.8)*1.4*bx(d,normalize(vec3(.35,-.3,.88)),normalize(vec3(-.93,0.,.37)),vec2(.8,.12),w);L+=mix(eKey,eGnd,.5)*.7*bx(d,normalize(vec3(-.3,.75,-.6)),normalize(vec3(.9,0.,-.45)),vec2(.9,.1),w);
return (b+L*eP.y*n)*eP.x;}`;
export const LMAX = 6;
export const F3 = `in vec3 wp,wn,rp,vc;in float heat;in vec2 uv;out vec4 o;
uniform bool plane,lit,recv,hold,onlySoft,onlyHard,hasL;uniform sampler2D T,pD,oD;uniform bool peel;uniform vec2 sz;
uniform vec3 eye,vdir;uniform float ortho;uniform vec3 base,emit;uniform vec4 mr;/*metal,rough,emitI,emitVar*/uniform vec4 bs;/*bump,bumpScale,scaleOx,opacity*/uniform float lop;
uniform int nL;uniform vec4 lP[${LMAX}];uniform vec4 lD[${LMAX}];uniform vec4 lC[${LMAX}];uniform vec4 lS[${LMAX}];uniform vec4 lX[${LMAX}];uniform mat4 sM[16];uniform sampler2DArrayShadow SM;uniform float sR;uniform int aoL;uniform vec3 aoD,aoA;
${NOISE}${ENV}
float shd(int L,vec4 q,float r){vec3 p=q.xyz/q.w*.5+.5;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 1.;p.z=min(p.z,1.);float s=0.;float a=h1(vec3(gl_FragCoord.xy,3.))*6.283;vec2 e=vec2(cos(a),sin(a))*r;s+=texture(SM,vec4(p.xy+e,float(L),p.z));s+=texture(SM,vec4(p.xy-e,float(L),p.z));e=vec2(-e.y,e.x)*.6;s+=texture(SM,vec4(p.xy+e,float(L),p.z));s+=texture(SM,vec4(p.xy-e,float(L),p.z));return s*.25;}
int face(vec3 d){vec3 a=abs(d);return a.x>=a.y&&a.x>=a.z?(d.x>0.?0:1):a.y>=a.z?(d.y>0.?2:3):(d.z>0.?4:5);}
vec3 neutral(vec3 c){float x=min(c.r,min(c.g,c.b)),f=x<.08?x-6.25*x*x:.04;c-=f;float p=max(c.r,max(c.g,c.b));if(p<.76)return c;float d=.24,n=1.-d*d/(p+d-.76);c*=n/p;float g=1.-1./(.07*(p-n)+1.);return mix(c,vec3(n),g);}
vec3 enc(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}vec3 dec(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
void main(){
 float al=1.;vec3 alb;vec4 t=vec4(1.);if(plane){t=texture(T,uv);al=t.a*lop;if(al<.002)discard;alb=t.a>1e-5?t.rgb/t.a:vec3(0.);}else{alb=vc.r>=0.?dec(vc):base;al=bs.w*lop;if(al<.002)discard;}
 if(onlyHard&&al<.995)discard;if(onlySoft&&al>=.995)discard;
 if(peel){vec2 q=gl_FragCoord.xy/sz;if(gl_FragCoord.z<=texture(pD,q).r+4e-7||gl_FragCoord.z>=texture(oD,q).r)discard;}
 if(hold){o=vec4(0.);return;}
 if(plane&&(!lit||!hasL)){o=vec4(alb*al,al);return;}
 if(plane)alb=dec(alb);
 vec3 N=normalize(wn),VV=ortho>.5?-vdir:normalize(eye-wp);if(dot(N,VV)<0.)N=-N;vec3 Ng=N;float metal=mr.x,rough=mr.y;vec3 em=vec3(0.);
 vec3 P=rp;
 if(bs.x>0.){float k=1./bs.y;vec3 g=dimple(P*k)+dimple(P*k*2.3+9.)*.4;vec3 gg=vec3(vn(P*k*9.),vn(P*k*9.+31.),vn(P*k*9.+67.))-.5;g+=gg*.35;g-=N*dot(g,N);N=normalize(N-g*bs.x*.34);rough=clamp(rough+(vn(P*k*3.)-.5)*.35*bs.x,.05,1.);}
 float ox=0.,hot=0.;if(bs.z>0.){float f=fbm(P/110.),f2=fbm(P/31.+4.);ox=smoothstep(1.02-bs.z*.75,1.12-bs.z*.62,f*.75+f2*.55);alb=mix(alb,vec3(.028,.030,.036)*(1.+f2),ox*.92);metal=mix(metal,.35,ox);rough=mix(rough,.72,ox);}
 if(mr.z>0.){float v=mix(1.,mix(.12,1.7,smoothstep(.25,.72,fbm(P/72.+11.)))*mix(.7,1.2,vn(P/14.)),mr.w);float h=mr.z*heat*v*(1.-ox*.55);h*=mix(.5,1.12,pow(max(dot(N,VV),0.),.75));vec3 ec=pow(emit,vec3(1.+.7*clamp(1.-h,0.,1.)));if(emit.r>=emit.g&&emit.g>=emit.b)ec.g*=1.+.42*clamp(h-1.,0.,1.8);em=ec*h;hot=smoothstep(.05,1.,h);}
 rough=clamp(rough,.045,1.);float nv=max(dot(N,VV),1e-3);vec3 f0=mix(vec3(.04),alb,metal);vec3 dif=alb*(1.-metal);float a=rough*rough;vec3 Lo=vec3(0.);
 for(int i=0;i<nL;i++){int kd=int(lP[i].w);vec3 L;float at=1.;if(kd==0)L=-lD[i].xyz;else{vec3 d=lP[i].xyz-wp;float D=length(d);L=d/D;if(lC[i].w>0.){float x=clamp(1.-D/lC[i].w,0.,1.);at=x*x*(1.+2.*(1.-x)*.5);}if(kd==2){float c=dot(-L,lD[i].xyz);at*=smoothstep(lX[i].x,lX[i].y,c);}}
  float nl=dot(N,L);if(nl<=0.||at<=0.)continue;float s=1.;int si=int(lS[i].x);if(si>=0&&recv){float bias=lS[i].y;vec3 q=wp+Ng*bias*(1.+2.*(1.-max(dot(Ng,L),0.)));int li=si;if(kd==1)li+=face(q-lX[i].xyz);s=mix(1.,shd(li,sM[li]*vec4(q,1.),sR),lS[i].z);if(dot(Ng,L)<=0.)s*=1.-lS[i].z;}
  vec3 H=normalize(L+VV);float nh=max(dot(N,H),0.),vh=max(dot(VV,H),0.);float a2=a*a,q=nh*nh*(a2-1.)+1.;float D=a2/(3.14159*q*q);float G=.5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),1e-4);vec3 Fr=f0+(1.-f0)*pow(1.-vh,5.);Lo+=(dif*(1.-Fr)+min(D*G,60.)*Fr*3.14159)*lC[i].rgb*lD[i].w*nl*at*s;}
 float ao=1.;if(aoL>=0){vec3 q=wp+Ng*lS[0].w;float v=shd(aoL,sM[aoL]*vec4(q,1.),sR*2.);ao=1.-eP.w*(1.-v)*clamp(dot(Ng,aoD)/max(dot(aoA,aoD),.05),0.,1.6);ao=max(ao,0.);}
 vec3 R=reflect(-VV,N);R=normalize(mix(R,N,rough*rough*.6));vec3 E=env(R,rough),I=env(N,1.);vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04),r4=rough*c0+c1;float a4=min(r4.x*r4.x,exp2(-9.28*nv))*r4.x+r4.y;vec2 AB=vec2(-1.04,1.04)*a4+r4.zw;float hor=clamp(1.+dot(R,Ng)*1.6,0.,1.);
 Lo+=dif*I*.75*ao+E*(f0*AB.x+AB.y)*mix(1.,ao,.75)*hor;Lo=Lo*(1.-.86*hot)+em*mix(.62,1.,ao);o=vec4(enc(neutral(Lo))*al,al);}`;
// 粒子与拖尾：每实例一段 A→B（A==B 为粒子）
export const VP3 = `in vec2 aP;in vec4 aA,aB,aCA,aCB;in vec4 aS;uniform mat4 VP;uniform vec3 cr,cd,eye,vdir;uniform float pxk;/*世界→像素*/uniform float ortho;out vec2 q;out vec4 c;out float kind;out vec3 wp;
void main(){float g=length(aB.xyz-aA.xyz);vec3 p;q=aP;kind=aS.x;if(g<1e-4||aS.x<9.){float z=ortho>.5?1.:max(dot(aA.xyz-eye,vdir),1.);float r=aA.w*.5,m=.6*z/pxk;float f=r<m?r/m:1.;r=max(r,m);vec3 u=cr,v=cd;if(aS.y>0.){vec3 d=aB.xyz-aA.xyz;}p=aA.xyz+u*aP.x*r+v*aP.y*r;c=aCA*vec4(1.,1.,1.,1.);c*=f*f;}
else{float e=aP.x*.5+.5;vec3 m0=mix(aA.xyz,aB.xyz,e);vec3 V=ortho>.5?vdir:normalize(m0-eye);vec3 d=normalize(aB.xyz-aA.xyz),n=cross(V,d);float l=length(n);n=l<1e-4?cr:n/l;float z=ortho>.5?1.:max(dot(m0-eye,vdir),1.);float w=mix(aA.w,aB.w,e)*.5,mn=.55*z/pxk,f=w<mn?w/mn:1.;w=max(w,mn);p=m0+n*aP.y*w;c=mix(aCA,aCB,e)*f;}
wp=p;gl_Position=VP*vec4(p,1.);}`;
export const FP3 = `in vec2 q;in vec4 c;in float kind;in vec3 wp;out vec4 o;uniform sampler2D pD,nD,oD;uniform vec2 sz;uniform bool hasP,hasN;uniform vec3 cr,cd,vdir,l0,l0c;
void main(){vec2 u=gl_FragCoord.xy/sz;float z=gl_FragCoord.z;if(z>=texture(oD,u).r)discard;if(hasP&&z<=texture(pD,u).r)discard;if(hasN&&z>texture(nD,u).r)discard;int k=int(kind+.5);float a=1.;vec4 e=c;
if(k>=9){float y=abs(q.y);a=1.-smoothstep(.35,1.,y);}else{float d=length(q);if(k==0){if(d>1.)discard;a=exp(-d*d*3.2)*(1.-smoothstep(.8,1.,d));a*=1.3;}else if(k==1){float w=fwidth(d);a=1.-smoothstep(1.-w*1.5,1.,d);}else if(k==3){float w=fwidth(d);a=1.-smoothstep(1.-w*1.5,1.,d);if(d<1.){vec3 n=normalize(cr*q.x+cd*q.y-vdir*sqrt(1.-d*d));e.rgb*=.28+.35*max(-n.y*.5+.5,0.)+l0c*max(dot(n,-l0),0.);}}}
o=e*min(a,1.);if(o.a<.0005&&max(o.r,max(o.g,o.b))<.0005)discard;}`;
