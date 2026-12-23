// 全片共用的 GLSL 片段
export const HEAD = `precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 o; uniform float uT; uniform vec2 uRes;
#define P (vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y)*(1920./uRes.x))
#define S smoothstep
#define sat(x) clamp(x,0.,1.)
#define TAU 6.28318530718
#define PI 3.14159265359
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){s+=a*vn(p);p=m*p+17.3;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn3(p);p=p*2.03+vec3(11.3,7.7,5.1);a*=.5;}return s;}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sdBox(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float sdSeg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,e=b-a;return length(q-e*sat(dot(q,e)/dot(e,e)));}
vec3 satu(vec3 c,float s){return mix(vec3(luma(c)),c,s);}
`;
export const VS = `precision highp float; in vec3 position; in vec2 uv; uniform mat3 uM; uniform vec2 uQ; out vec2 vUv;
void main(){vUv=uv; vec3 p=uM*vec3(uv*uQ,1.); gl_Position=vec4(p.x/960.-p.z, p.z-p.y/540., 0., p.z);}`;

// 插画着色器：调色、印法、轮廓光、裁切、溶解……__UV__ / __FX__ 处可插入自定义片段
export const ART = `
uniform sampler2D tMap; uniform sampler2D tMask; uniform vec2 uSz; uniform vec4 uCrop; uniform float uA,uSat,uKeep,uGam,uCon,uExp,uLift; uniform vec3 uMul; 
uniform vec3 uD0,uD1; uniform float uDA; uniform vec4 uFill; uniform vec3 uR1c,uR2c; uniform vec4 uR1,uR2;
uniform vec4 uGp; uniform vec3 uGa,uGb; uniform float uGk; uniform vec4 uFade,uC1,uC2; uniform int uMode; uniform vec4 uPr; uniform vec3 uP0,uP1; uniform float uPk,uMaskOn,uLod,uShp,uGain;
__UNI__
float aAt(vec2 u,float l){return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:textureLod(tMap,u,l).a;}
float rimOf(vec2 u,vec4 r){vec2 d=r.zw*r.x/uSz;float s=0.;for(int i=1;i<=5;i++)s+=1.-aAt(u+d*float(i)*.2,float(i)*.45);s*=.2;return s*s*r.y;}
void main(){
 vec2 uv=mix(uCrop.xy,uCrop.zw,vUv); vec2 px=uv*uSz; vec2 scr=P;
 __UV__
 vec4 t=texture(tMap,uv,uLod); if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)t=vec4(0.);
 float a=t.a; vec3 c=a>.002?t.rgb/a:vec3(0.);
 if(uShp>0.){vec4 b=texture(tMap,uv,uLod+1.6); vec3 bc=b.a>.02?b.rgb/b.a:c; c=max(c+(c-bc)*uShp*a,0.);}
 float l=luma(c); float red=S(.18,.5,(c.r-max(c.g,c.b))/max(c.r,.06));
 c=mix(vec3(l),c,mix(uSat,max(uSat,1.),red*uKeep));
 c=pow(max(c,0.),vec3(uGam)); c=(c-.5)*uCon+.5; c=max(c,0.)*uExp*uMul+uLift;
 if(uDA>0.){float q=sat(pow(l,uGam)*uCon+(1.-uCon)*.5)*uExp; vec3 d=mix(uD0,uD1,sat(q)); c=mix(c,mix(d,c,red*uKeep),uDA);}
 if(uMode==1){ // 网点
  vec2 q=rot(uPr.y)*scr/uPr.x; vec2 f=fract(q)-.5; float r=sqrt(sat(1.-luma(c)*1.05))*.74; float d=S(r+uPr.z,r-uPr.z,length(f)); c=mix(c,mix(uP1,uP0,d),uPk);}
 else if(uMode==2){ // 线网
  float q=(rot(uPr.y)*scr).y/uPr.x; float r=(1.-luma(c))*.5; float d=S(r+uPr.z,r-uPr.z,abs(fract(q)-.5)); c=mix(c,mix(uP1,uP0,d),uPk);}
 else if(uMode==3){c=mix(c,mix(uP1,uP0,luma(c)),uPk);} // 负片双色
 else if(uMode==4){c=mix(c,mix(uP0,uP1,S(uPr.x-uPr.z,uPr.x+uPr.z,luma(c))),uPk);} // 硬阈值
 if(uGk>0.){vec2 e=uGp.zw-uGp.xy;float k=sat(dot(scr-uGp.xy,e)/dot(e,e));c*=mix(vec3(1.),mix(uGa,uGb,k),uGk);}
 c=mix(c,uFill.rgb,uFill.a);
 if(uR1.y>0.)c+=uR1c*rimOf(uv,uR1); if(uR2.y>0.)c+=uR2c*rimOf(uv,uR2);
 if(uFade.x>0.)a*=S(0.,uFade.x,uv.x); if(uFade.y>0.)a*=S(0.,uFade.y,1.-uv.x); if(uFade.z>0.)a*=S(0.,uFade.z,uv.y); if(uFade.w>0.)a*=S(0.,uFade.w,1.-uv.y);
 if(uC1.w>0.)a*=sat((dot(uC1.xy,scr)-uC1.z)/uC1.w+.5); if(uC2.w>0.)a*=sat((dot(uC2.xy,scr)-uC2.z)/uC2.w+.5);
 if(uMaskOn>.5)a*=texture(tMask,vec2(scr.x/1920.,scr.y/1080.)).a;
 __FX__
 o=vec4(c*uGain*a,a)*uA;
}`;

// 纹理/图层合成
export const LAYER = `uniform sampler2D tMap; uniform sampler2D tMask; uniform float uA,uGain,uFlip,uMaskOn,uMaskInv,uMaskFlip,uInv,uBlur; uniform vec4 uMul4,uFill,uC1,uC2; uniform vec2 uBd;
__UNI__
vec4 tx(vec2 u){return texture(tMap,vec2(u.x,mix(u.y,1.-u.y,uFlip)));}
void main(){ vec2 uv=vUv; vec2 scr=P;
 __UV__
 vec4 t; if(uBlur>0.){t=vec4(0.);float w=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)*.045);t+=tx(uv+uBd*float(i)/7.)*g;w+=g;}t/=w;} else t=tx(uv);
 float a=t.a; vec3 c=t.rgb;
 if(uInv>0.)c=mix(c,vec3(a)-c,uInv);
 c=mix(c,uFill.rgb*a,uFill.a); c*=uMul4.rgb*uGain; 
 float m=1.; if(uMaskOn>.5){m=texture(tMask,vec2(scr.x/1920.,mix(scr.y/1080.,1.-scr.y/1080.,uMaskFlip))).a; if(uMaskInv>.5)m=1.-m;}
 if(uC1.w>0.)m*=sat((dot(uC1.xy,scr)-uC1.z)/uC1.w+.5); if(uC2.w>0.)m*=sat((dot(uC2.xy,scr)-uC2.z)/uC2.w+.5);
 __FX__
 o=vec4(c,a)*m*uA;
}`;

export const BRIGHT = `uniform sampler2D tSrc; uniform float uThr,uKnee; uniform vec2 uPx;
void main(){vec3 s=vec3(0.);for(int y=-1;y<=1;y+=2)for(int x=-1;x<=1;x+=2)s+=min(texture(tSrc,vUv2+vec2(x,y)*uPx).rgb,vec3(6.));s*=.25;
 float b=max(s.r,max(s.g,s.b)); float k=sat((b-uThr+uKnee)/(2.*uKnee+1e-4)); k=k*k*uKnee; float w=max(b-uThr,k)/max(b,1e-4); o=vec4(s*w,1.);}`.replace(/vUv2/g, 'vec2(vUv.x,1.-vUv.y)');
export const DOWN = `uniform sampler2D tSrc; uniform vec2 uPx;
void main(){vec2 u=vec2(vUv.x,1.-vUv.y);vec3 s=texture(tSrc,u).rgb*4.;
 s+=texture(tSrc,u+uPx*vec2(-1,-1)).rgb+texture(tSrc,u+uPx*vec2(1,-1)).rgb+texture(tSrc,u+uPx*vec2(-1,1)).rgb+texture(tSrc,u+uPx*vec2(1,1)).rgb; o=vec4(s/8.,1.);}`;
export const UP = `uniform sampler2D tSrc,tAdd; uniform vec2 uPx; uniform float uW;
void main(){vec2 u=vec2(vUv.x,1.-vUv.y);vec3 s=vec3(0.);
 s+=texture(tSrc,u+uPx*vec2(-2,0)).rgb+texture(tSrc,u+uPx*vec2(2,0)).rgb+texture(tSrc,u+uPx*vec2(0,2)).rgb+texture(tSrc,u+uPx*vec2(0,-2)).rgb;
 s+=2.*(texture(tSrc,u+uPx*vec2(-1,1)).rgb+texture(tSrc,u+uPx*vec2(1,1)).rgb+texture(tSrc,u+uPx*vec2(-1,-1)).rgb+texture(tSrc,u+uPx*vec2(1,-1)).rgb);
 o=vec4(s/12.*uW+texture(tAdd,u).rgb,1.);}`;

// 全片统一的后期层：震动/推拉、方向与径向模糊、色差、故障横切、泛光、曝光调色、反相、暗角、颗粒、画幅黑边
export const POST = `uniform sampler2D tSrc,tBloom; uniform vec4 uCam,uZc; uniform vec2 uBlur; uniform float uRad,uCA,uBloom,uExp,uCon,uSat,uInv,uVig,uVigR,uGrain,uGt,uGs,uScan,uBar; uniform vec3 uTint,uLiftC; uniform vec4 uFlash,uLb,uGl;
vec2 cam(vec2 p){p-=uZc.xy+uCam.xy;p=rot(uCam.z)*p/uCam.w;return p+uZc.xy;}
vec3 S1(vec2 p){vec2 u=p/vec2(1920.,1080.);u=clamp(u,vec2(.0003),vec2(.9997));return texture(tSrc,vec2(u.x,1.-u.y)).rgb;}
vec3 S2(vec2 p){ if(uCA<=0.)return S1(p); vec2 d=(p-vec2(960.,540.))/960.*uCA; return vec3(S1(p+d).r,S1(p).g,S1(p-d).b);}
void main(){ vec2 s=P; vec2 p=cam(s);
 if(uGl.x>0.){float b=floor(s.y/uGl.y);float r=h21(vec2(b,uGl.z));float r2=h21(vec2(floor(s.y/(uGl.y*3.3)),uGl.z+7.));if(r<uGl.w)p.x+=(h21(vec2(b,uGl.z+3.))-.5)*2.*uGl.x;if(r2<uGl.w*.5)p.x+=(r2/uGl.w-.25)*4.*uGl.x;}
 vec3 c;
 if(uRad>0.){vec2 d=(p-uZc.zw);float j=h21(s+uGt);c=vec3(0.);for(int i=0;i<18;i++){float k=(float(i)+j)/18.;c+=S2(uZc.zw+d*(1.-uRad*k));}c/=18.;}
 else if(dot(uBlur,uBlur)>.25){float j=h21(s+uGt)-.5;c=vec3(0.);for(int i=0;i<22;i++){float k=(float(i)+.5+j)/22.-.5;c+=S2(p+uBlur*k);}c/=22.;}
 else c=S2(p);
 vec2 bu=p/vec2(1920.,1080.); c+=texture(tBloom,vec2(bu.x,1.-bu.y)).rgb*uBloom;
 c*=uExp; c=c*uTint+uLiftC; c=(c-.5)*uCon+.5; c=max(c,0.); c=mix(vec3(luma(c)),c,uSat);
 // 肩部软压，避免硬切过曝
 vec3 h=max(c-.86,0.); c=min(c,.86)+h/(1.+h*5.5);
 c=mix(c,uFlash.rgb,uFlash.a);
 if(uVig>0.){vec2 v=(s-vec2(960.,540.))/vec2(1100.,1100.);c*=1.-uVig*S(uVigR,uVigR+.62,length(v));}
 if(uScan>0.)c*=1.-uScan*(.5+.5*sin(s.y*PI/1.5));
 c=mix(c,1.-c,uInv);
 if(uGrain>0.){vec2 g=s/uGs+vec2(h11(uGt),h11(uGt+3.))*917.;float n=h21(floor(g))+h21(floor(g)+51.7)-1.;float n2=vn(g*.55)-.5;float l=luma(c);c+=(n*.7+n2*.9)*uGrain*(.35+1.1*sqrt(sat(l))*(1.15-l));}
 float m=step(uLb.x,s.y)*step(s.y,1080.-uLb.y)*step(uLb.z,s.x)*step(s.x,1920.-uLb.w); c*=m;
 c+=(h21(s+uT)-.5)/255.*m; o=vec4(c,1.);
}`;
