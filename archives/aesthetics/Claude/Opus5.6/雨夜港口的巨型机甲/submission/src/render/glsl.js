// 全部着色器共用的 GLSL 片段
export const NL = 14; // 主光源个数（含聚光、点光）

export const HEAD = `precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube; precision highp sampler2DShadow;
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
`;
export const MATH = `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 hash31(float p){ vec3 q=fract(vec3(p)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec4 hash41(float p){ vec4 q=fract(vec4(p)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
/** 大气：天空底色、雾 */
export const ATMO = `
uniform vec3 uCam; uniform float uT; uniform vec4 uFlash; // xyz 方向 w 强度
uniform float uGust; uniform sampler2D uNoise;
const vec3 FLASHC=vec3(.62,.78,1.25);
/* 雾色随方向变化：海面一侧冷蓝，港口一侧压着暗橙 */
vec3 fogTint(vec3 d){
  float up=sat(d.y*1.6+.12), port=smoothstep(.15,-.95,d.z/max(.2,length(d.xz)));
  vec3 c=mix(vec3(.0090,.0205,.0360),vec3(.0042,.0108,.0215),up);
  c+=vec3(.058,.027,.0085)*port*exp(-max(d.y,0.)*8.5)*.60;
  c+=vec3(.0060,.0170,.0285)*port*exp(-max(d.y,0.)*2.4);
  return c;
}
vec3 flashFog(vec3 d){ float k=sat(dot(d,uFlash.xyz)*.5+.5); return FLASHC*uFlash.w*(.030+.17*k*k*k); }
float fogDens(float y){ return .00315*(.45+.55*exp(-max(y,0.)*.016)); }
float fogT(vec3 p){ vec3 v=p-uCam; float L=length(v); float y=mix(uCam.y,p.y,.5); return exp(-L*(fogDens(y)+uGust*.0009)); }
vec3 fog(vec3 c,vec3 p){ vec3 v=p-uCam; float T=fogT(p); vec3 d=normalize(v); return c*T+(fogTint(d)+flashFog(d))*(1.-T); }
`;
/** 主光源表：聚光 / 点光，最多三张阴影图 */
export const LIGHTS = `
#define NL ${NL}
uniform int uNL; uniform vec4 uLP[NL]; uniform vec4 uLD[NL]; uniform vec4 uLC[NL]; uniform vec4 uLS[NL];
uniform mat4 uSM[3]; uniform sampler2DShadow uShadow; uniform float uShTexel;
/* 三张阴影图横排在一张图集里 */
float shadowAt(int i,vec3 p,vec3 n,float rot){
  vec3 L=normalize(uLP[i].xyz-p); p+=n*.11*(1.4-dot(n,L)); vec4 q=uSM[i]*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5;
  if(q.w<0.||s.x<.002||s.x>.998||s.y<.002||s.y>.998) return 1.;
  float r=0.,a=rot*6.283; vec2 k=vec2(cos(a),sin(a))*uShTexel*1.7; mat2 R=mat2(k.x,k.y,-k.y,k.x); s.z-=.00035;
  const vec2 P[6]=vec2[6](vec2(.2,.32),vec2(-.42,.18),vec2(.05,-.5),vec2(.8,-.25),vec2(-.62,-.7),vec2(-.35,.88));
  for(int j=0;j<6;j++){ vec2 o=R*P[j]; r+=textureLod(uShadow,vec3((sat(s.x+o.x)+float(i))/3.,s.y+o.y,s.z),0.); }
  return r/6.;
}
float shadow1(int i,vec3 p,vec3 n){ vec3 L=normalize(uLP[i].xyz-p); p+=n*.18; vec4 q=uSM[i]*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(q.w<0.||s.x<.003||s.x>.997||s.y<.003||s.y>.997) return 1.; return textureLod(uShadow,vec3((s.x+float(i))/3.,s.y,s.z-.0004),0.); }
/* 光照度（不含余弦项），L 输出方向 */
vec3 lightAt(int i,vec3 p,out vec3 L){
  vec3 v=uLP[i].xyz-p; float d2=dot(v,v),d=sqrt(d2); L=v/max(d,1e-4);
  float a=1./(d2+uLS[i].y*uLS[i].y); float rg=uLP[i].w; if(rg>0.){ float w=sat(1.-d2*d2/(rg*rg*rg*rg)); a*=w*w; }
  float co=uLD[i].w; if(co>-1.5){ float c=dot(-L,uLD[i].xyz); a*=smoothstep(co,uLC[i].w,c)*(.55+.45*smoothstep(uLC[i].w,1.,c))+uLS[i].z*smoothstep(co-.35,co,c); }
  return uLC[i].xyz*a;
}
`;
/** 微表面 */
export const BRDF = `
float D_ggx(float a2,float nh){ float d=(nh*a2-nh)*nh+1.; return a2/(PI*d*d); }
float V_ggx(float a,float nv,float nl){ return .5/(mix(2.*nl*nv,nl+nv,a)+1e-4); }
vec3 F_s(vec3 f0,float c){ float k=1.-c; k*=k*k*k*(1.-c); return f0+(1.-f0)*k; }
vec3 envBRDF(vec3 f0,float r,float nv){ vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04); vec4 q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; vec2 ab=vec2(-1.04,1.04)*a+q.zw; return f0*ab.x+ab.y; }
`;
export const ENV = `
uniform samplerCube uEnv; uniform vec3 uSH[9]; uniform float uEnvK;
vec3 envSpec(vec3 r,float rough){ return textureLod(uEnv,r,sqrt(rough)*5.6).rgb; }
vec3 envDiff(vec3 n){ return max(vec3(0.),uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y)); }
`;
