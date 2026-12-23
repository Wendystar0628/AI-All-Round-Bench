// 共享 GLSL：全局 uniform、噪声、天空、雾、云影
export const NOISE2 = `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 h32(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float vn(vec2 x,float p){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h12(mod(i,p)),h12(mod(i+vec2(1,0),p)),f.x),mix(h12(mod(i+vec2(0,1),p)),h12(mod(i+vec2(1,1),p)),f.x),f.y); }
float vn2(vec2 x,vec2 p){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h12(mod(i,p)),h12(mod(i+vec2(1,0),p)),f.x),mix(h12(mod(i+vec2(0,1),p)),h12(mod(i+vec2(1,1),p)),f.x),f.y); }
float fb(vec2 uv,float p,int o){ float s=0.,a=.5; for(int i=0;i<o;i++){ s+=a*vn(uv*p+float(i)*7.,p); p*=2.; a*=.5; } return s/(1.-a*2.+1e-4)*1.; }
float fb2(vec2 uv,vec2 p,int o){ float s=0.,a=.5; for(int i=0;i<o;i++){ s+=a*vn2(uv*p+float(i)*7.,p); p*=2.; a*=.5; } return s; }
vec3 wor(vec2 x,float p){ vec2 i=floor(x),f=fract(x); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int k=-1;k<=1;k++){ vec2 g=vec2(k,y),c=mod(i+g,p),o=h22(c+3.1); vec2 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h12(c+17.7);}else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
`;
/** 主场景通用 uniform 声明 */
export const GLOBALS = `
uniform vec3 uCam,uSun,uSunCol; uniform vec4 uRes; uniform float uTime,uSeed; uniform mat4 uVP;
uniform vec3 uRay0,uRayX,uRayY;
const float PI=3.14159265;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float dith(vec2 p){ return fract(ign(p)+uSeed*.61803399); }
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 rayAt(vec2 uv){ return uRay0+uRayX*uv.x+uRayY*uv.y; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`;
/** 天空：顶蓝、地平线奶金，向阳侧更暖 */
export const SKY = `
vec3 skyCol(vec3 d){
  float y=max(d.y,0.),mu=dot(d,uSun),az=dot(normalize(d.xz+1e-4),normalize(uSun.xz))*.5+.5;
  vec3 zen=vec3(.070,.190,.50),mid=vec3(.215,.420,.80),hor=mix(vec3(.60,.67,.90),vec3(1.14,.88,.66),smoothstep(.25,1.,az));
  vec3 c=mix(hor,mid,1.-exp(-y*(7.5-2.5*az))); c=mix(c,zen,1.-exp(-y*1.35));
  float m=max(mu,0.); c+=vec3(1.,.72,.42)*(.10*pow(m,6.)+.22*pow(m,40.)+1.2*pow(m,900.));
  return c; }
vec3 envCol(vec3 d){ // 反射与环境：地平线以下为受光云海
  vec3 s=skyCol(vec3(d.x,abs(d.y)*.9+.02,d.z)); float az=dot(normalize(d.xz+1e-4),normalize(uSun.xz))*.5+.5;
  vec3 c=mix(vec3(.60,.60,.78),vec3(1.05,.88,.74),az*.7+.15)*.92; return mix(c,s,smoothstep(-.12,.06,d.y)); }
`;
/** 云影：高空云层投影到场景的遮光（0..1），以及光柱用的强对比版本 */
export const GOBO = `
uniform sampler2D uGobo; uniform vec4 uGoboOff; uniform vec4 uSweep; uniform float uShaft; uniform vec4 uShafts[7];
vec2 sunXZ(vec3 p){ return p.xz-uSun.xz/uSun.y*p.y; } // 沿阳光投到 y=0 平面
vec2 goboUV(vec3 p){ return sunXZ(p)/5200.; }
/** 云隙漏下的几道光：落点更亮 */
float shaftSpot(vec3 p){ vec2 q=sunXZ(p); float s=0.; for(int i=0;i<7;i++){ vec2 d=q-uShafts[i].xy; s+=uShafts[i].w*exp(-dot(d,d)/(uShafts[i].z*uShafts[i].z)); } return s; }
float sweepShade(vec3 p){ // 一片明确的云影沿 uSweep.xy 方向扫过；z 为前沿位置，w 为宽度（0 关闭）
  if(uSweep.w<=0.) return 1.; vec2 q=p.xz-uSun.xz/uSun.y*p.y; float s=dot(q,uSweep.xy)-uSweep.z; s+=sin(dot(q,vec2(-uSweep.y,uSweep.x))*.006)*40.;
  return 1.-.86*smoothstep(-90.,60.,s)*(1.-smoothstep(uSweep.w-60.,uSweep.w+110.,s)); }
float cloudOpen(vec3 p){ vec2 u=goboUV(p); float a=textureLod(uGobo,u+uGoboOff.xy,1.).r,b=textureLod(uGobo,u*2.3+uGoboOff.zw,1.).g; return smoothstep(.32,.56,a*.78+b*.22); }
float cloudShade(vec3 p){ return min(mix(.30,1.,cloudOpen(p))+.55*shaftSpot(p),1.35)*sweepShade(p); }
`;
/** 大气：近处通透、远处迅速淡去；贴近云海更浓 */
export const FOG = `
float fogT(float d,float y0,float y1){ // 视线两端高度的平均密度
  float a=exp(-max(y0+235.,0.)/190.),b=exp(-max(y1+235.,0.)/190.); float g=(a+b+4.*exp(-max((y0+y1)*.5+235.,0.)/190.))/6.;
  return exp(-(d*(4.2e-5+2.1e-4*g)+d*d*(4.6e-8+3.2e-8*g))); }
vec3 fogCol(vec3 rd){ float az=dot(normalize(rd.xz+1e-4),normalize(uSun.xz))*.5+.5; vec3 c=mix(vec3(.56,.64,.88),vec3(1.05,.86,.68),smoothstep(.2,1.,az)); return c*mix(.84,1.,smoothstep(-.4,.1,rd.y)); }
`;
