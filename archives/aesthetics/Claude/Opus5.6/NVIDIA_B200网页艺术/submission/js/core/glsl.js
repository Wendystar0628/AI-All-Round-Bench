// 全片共用的着色语言：一套颜色、一套灯、一道分界面。
// 「缝」是世界里的一个平面：一侧是昼（石绿），一侧是夜（石青），所有材质都用同一个函数读它。

export const COMMON = /* glsl */`
#define PI 3.14159265
uniform float uTime;
uniform vec2 uRes;
uniform vec4 uSeam;      // xyz 法线, w 偏移；>0 为夜侧
uniform float uSeamGlow; // 分界面与物体相交处的亮线
uniform float uExpo;
uniform vec3 uKeyDir;
uniform float uGlobalNight; // 整体压暗（0 白天, 1 入夜），与分界面取较大者
uniform float uSoft;         // 柔光箱强弱
uniform vec4 uEnvC;          // 影棚中心与半径：灯离物体不远，平面上也有反光的渐变

// —— 色（线性空间）——
const vec3 GOLD   = vec3(1.000, 0.690, 0.270);
const vec3 GOLDD  = vec3(0.780, 0.430, 0.110);
const vec3 COPPER = vec3(0.960, 0.440, 0.220);
const vec3 MALA   = vec3(0.036, 0.176, 0.116);  // 石绿
const vec3 MALAL  = vec3(0.160, 0.420, 0.300);
const vec3 AZUR   = vec3(0.012, 0.040, 0.135);  // 石青
const vec3 AZURL  = vec3(0.060, 0.200, 0.560);
const vec3 INK    = vec3(0.0060, 0.0085, 0.0180);
const vec3 SILK   = vec3(0.905, 0.830, 0.660);  // 月白
const vec3 GLOW   = vec3(0.420, 1.000, 0.180);  // 萤绿
const vec3 CINN   = vec3(0.900, 0.110, 0.030);  // 朱砂

float sat(float x){ return clamp(x, 0.0, 1.0); }
float hash11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
vec3 hash31(float p){ vec3 p3 = fract(vec3(p)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03+17.1; a *= .5; } return s; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// 抗锯齿的线：d 为到线中心的距离，w 为半宽（同一单位）
float aaLine(float d, float w){ float f = fwidth(d)+1e-6; return sat((w - abs(d))/f + .5); }
float aaStep(float e, float x){ float f = fwidth(x)+1e-6; return sat((x-e)/f + .5); }
// 重复线：周期 1，半宽 w（周期单位）；过密时自动化为均值
float grid1(float x, float w){ float f = fwidth(x); float d = abs(fract(x-.5)-.5); float l = sat((w-d)/max(f,1e-6)+.5); return mix(l, 2.0*w, smoothstep(.35,.9,f)); }

float seamSide(vec3 P){ return dot(P, uSeam.xyz) - uSeam.w; }
float nightAt(vec3 P){ float s = seamSide(P); float f = fwidth(s)+1e-6; return max(uGlobalNight, sat(s/f+.5)); }
`;

export const LIGHT = /* glsl */`
// 影棚：全部灯具都是方向空间里的柔边矩形，粗糙度越大边越软
float sbox(vec3 d, vec3 L, vec2 h, float b){
  float c = dot(d, L); if (c <= 0.02) return 0.0;
  vec3 U = normalize(cross(vec3(0.0,1.0,0.001), L)), W = cross(L, U);
  vec2 q = vec2(dot(d,U), dot(d,W))/c;
  vec2 e = vec2(.02) + b*vec2(1.6);
  vec2 m = smoothstep(h+e, h-e, abs(q));
  float norm_ = (h.x*h.y)/((h.x+e.x*.8)*(h.y+e.y*.8));
  return m.x*m.y*mix(1.0, norm_, .85);
}
vec3 near_(vec3 P, vec3 R){ vec3 p = (P-uEnvC.xyz)/uEnvC.w; float l = length(p); p *= min(1., .93/max(l,1e-4)); float b = dot(p,R); return normalize(p + R*(-b + sqrt(max(0., b*b + 1. - dot(p,p))))); }
vec3 envDay(vec3 d, float r){
  float b = r*r;
  vec3 c = mix(vec3(.20,.27,.22), vec3(.52,.60,.54), smoothstep(-.05-b, .95, d.y));
  c = mix(c, vec3(.016,.046,.034), smoothstep(.10+b*.5, -.30-b*.6, d.y));
  c += uSoft*6.2*vec3(1.0,.95,.86)*sbox(d, normalize(vec3(-.55,.80,-.42)), vec2(.42,.26), b);
  c += mix(1.,uSoft,.5)*2.6*vec3(1.0,.97,.90)*sbox(d, normalize(vec3(.62,.72,.22)), vec2(.10,.62), b);
  c += mix(1.,uSoft,.5)*3.0*vec3(1.0,.97,.90)*sbox(d, normalize(vec3(.86,.26,-.46)), vec2(.06,.70), b);
  c += 1.5*vec3(.92,1.0,.96)*sbox(d, normalize(vec3(-.90,.22,.36)), vec2(.10,.60), b);
  c *= 1.0 - .72*sbox(d, normalize(vec3(.05,.80,.60)), vec2(.70,.16), b);
  return c;
}
vec3 envNight(vec3 d, float r){
  float b = r*r;
  vec3 c = mix(vec3(.018,.036,.098), vec3(.026,.050,.140), smoothstep(-.1, .9, d.y));
  c = mix(c, vec3(.003,.006,.016), smoothstep(.08+b*.5, -.30-b*.5, d.y));
  c += 1.10*vec3(1.0,.72,.38)*sbox(d, normalize(vec3(.70,.70,-.30)), vec2(.07,.60), b);
  c += .95*vec3(1.0,.70,.34)*sbox(d, normalize(vec3(.86,.22,-.46)), vec2(.06,.75), b);
  c += .55*vec3(.35,.58,1.0)*sbox(d, normalize(vec3(-.45,.85,-.34)), vec2(.40,.14), b);
  c += .42*vec3(.45,.65,1.0)*sbox(d, normalize(vec3(.05,.35,.93)), vec2(.75,.05), b);
  return c;
}
vec3 envAt(vec3 d, float r, float n){ return n<=0. ? envDay(d,r) : n>=1. ? envNight(d,r) : mix(envDay(d,r), envNight(d,r), n); }

vec3 irrDay(vec3 n){ return mix(vec3(.050,.105,.080), vec3(.50,.56,.52), n.y*.5+.5); }
vec3 irrNight(vec3 n){ return mix(vec3(.004,.008,.022), vec3(.020,.036,.090), n.y*.5+.5); }

vec3 envBRDF(vec3 f0, float r, float nv){
  const vec4 c0 = vec4(-1.,-.0275,-.572,.022), c1 = vec4(1.,.0425,1.04,-.04);
  vec4 k = r*c0+c1; float a = min(k.x*k.x, exp2(-9.28*nv))*k.x+k.y; vec2 ab = vec2(-1.04,1.04)*a+k.zw;
  return f0*ab.x + ab.y;
}
float ggx(vec3 N, vec3 V, vec3 L, float r){
  vec3 H = normalize(V+L); float a = r*r, a2 = max(a*a,1e-4), nh = sat(dot(N,H)), nl = sat(dot(N,L)), nv = sat(dot(N,V))+1e-3, vh = sat(dot(V,H));
  float d = nh*nh*(a2-1.)+1.; float D = a2/(PI*d*d); float k = a*.5+.0005; float G = 1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); return D*G*nl;
}
// 薄膜：膜厚 h(微米) 与掠射角决定的相位；色带收在本作的色盘里（石绿 – 金 – 赤铜 – 石青）
vec3 filmColor(float h, float nv){
  float ph = 2.0*h*sqrt(max(0., 1.46*1.46 - (1.-nv*nv)));
  float t = fract(ph*1.55);
  vec3 a = vec3(.06,.52,.34), b = vec3(1.0,.70,.20), c = vec3(.90,.24,.16), d = vec3(.14,.22,.86);
  t *= 4.; return t<1.? mix(a,b,smoothstep(0.,1.,t)) : t<2.? mix(b,c,smoothstep(0.,1.,t-1.)) : t<3.? mix(c,d,smoothstep(0.,1.,t-2.)) : mix(d,a,smoothstep(0.,1.,t-3.));
}
`;

export const SHADOW = /* glsl */`
uniform highp sampler2D uShMap; uniform mat4 uShMat; uniform vec4 uShPar; // texel, 光源尺寸, 偏差, 开关
float shadowAt(vec3 P, vec3 N, vec2 frag){
  if (uShPar.w < .5) return 1.0;
  vec4 q = uShMat*vec4(P + N*uShPar.z*2.0, 1.0); vec3 s = q.xyz*.5+.5;
  if (s.x<.001||s.y<.001||s.x>.999||s.y>.999||s.z>1.) return 1.0;
  float a = ign(frag)*6.2832; float blk = 0., n = 0.;
  for (int i=0;i<12;i++){ float r = sqrt((float(i)+.5)/12.), t = a+float(i)*2.39996; vec2 o = vec2(cos(t),sin(t))*r*uShPar.y;
    float d = textureLod(uShMap, s.xy+o, 0.).r; if (d < s.z-uShPar.x*.0){ if (d < s.z - 1e-4){ blk += d; n += 1.; } } }
  if (n < .5) return 1.0;
  float pen = clamp((s.z - blk/n)*uShPar.x, uShPar.y*.04, uShPar.y*1.0);
  float lit = 0.;
  for (int i=0;i<26;i++){ float r = sqrt((float(i)+.5)/26.), t = a+float(i)*2.39996; vec2 o = vec2(cos(t),sin(t))*r*pen;
    lit += step(s.z-2e-4, textureLod(uShMap, s.xy+o, 0.).r); }
  return lit/26.;
}
`;

export const SHADE = /* glsl */`
struct Surf { vec3 alb; float metal; float rough; vec3 f0; vec3 emis; float ao; };
Surf surf(vec3 alb, float metal, float rough){ Surf s; s.alb = alb; s.metal = metal; s.rough = rough; s.f0 = mix(vec3(.04), alb, metal); s.emis = vec3(0.); s.ao = 1.; return s; }
vec3 shade(Surf s, vec3 P, vec3 N, vec3 V, float night, float sh){
  float nv = sat(abs(dot(N,V))); vec3 R = near_(P, reflect(-V, N)); float r = clamp(s.rough, .03, 1.);
  vec3 spec = envBRDF(s.f0, r, nv);
  vec3 dif = s.alb*(1.-s.metal);
  float occ = mix(1.0, sh, .55);
  vec3 day = vec3(0.), ngt = vec3(0.);
  if (night < 1.){
    vec3 Lc = vec3(1.0,.955,.87)*2.55;
    day = dif*(irrDay(N)*mix(.72,1.,sh) + Lc*sat(dot(N,uKeyDir))*sh*.62) + envDay(R,r)*spec*occ + Lc*s.f0*ggx(N,V,uKeyDir,max(r,.16))*sh*.35;
  }
  if (night > 0.){
    ngt = dif*(irrNight(N) + vec3(.030,.052,.120)*sat(dot(N,uKeyDir))*sh) + envNight(R,r)*spec;
  }
  return mix(day, ngt, night)*s.ao + s.emis;
}
`;

export const TONEMAP = /* glsl */`
vec3 neutralTM(vec3 c){ // 保住饱和度的产品摄影曲线
  const float sc = .8-.04, ds = .15; float x = min(c.r,min(c.g,c.b)); float o = x<.08 ? x-6.25*x*x : .04; c -= o;
  float p = max(c.r,max(c.g,c.b)); if (p < sc) return c; const float d = 1.-sc; float np = 1.-d*d/(p+d-sc); c *= np/p; float g = 1.-1./(ds*(p-np)+1.); return mix(c, vec3(np), g);
}
vec3 toSRGB(vec3 c){ c = max(c, 0.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
`;
