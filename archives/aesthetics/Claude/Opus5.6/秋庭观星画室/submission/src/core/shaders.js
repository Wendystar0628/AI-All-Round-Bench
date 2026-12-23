// 全场共用的着色代码。颜色在显示空间里调和，受光/背光各有固定的色阶。
export const LAMPS = 10;
export const RIPPLES = 10;

// ---------------- 顶点与片元都要用的部分：时间、风、云 ----------------
export const ENV = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
uniform float uTime;
uniform vec3 uSun;
uniform vec4 uGust;    // 起风后的秒数, 强度, 传播速度, 随机相位
uniform vec4 uCloud;   // 云带中心, 半宽, 边缘宽, 浓度
uniform sampler2D uBrush;
const vec2 WIND = vec2(-0.894, -0.447);
float gustAt(vec3 p){
  float t = uGust.x - dot(p.xz - vec2(11.0, 11.0), WIND) / uGust.z;
  return uGust.y * smoothstep(0.0, 0.9, t) * (1.0 - smoothstep(2.4, 7.0, t));
}
// 返回水平位移（米/单位权重）
vec3 windAt(vec3 p, float ph){
  float g = gustAt(p), k = dot(p.xz, WIND);
  float b = sin(uTime*1.15 + ph*6.283 - k*0.5)*0.5 + sin(uTime*1.9 + ph*17.0 - k*0.8)*0.28;
  float f = sin(uTime*6.3 + ph*41.0)*0.32 + sin(uTime*9.7 + ph*23.0)*0.18;
  vec2 d = WIND*(b*0.30 + g*(1.0 + f)) + vec2(-WIND.y, WIND.x)*(b*0.12 + g*f*0.5);
  return vec3(d.x, -0.22*g*(1.0+f), d.y);
}
`;

export const COMMON = /* glsl */ `
#define PI 3.14159265
uniform vec3 uEye;
uniform mat4 uShM; uniform vec3 uShExt; uniform vec3 uShX, uShY;
uniform sampler2DShadow uShMap; uniform sampler2D uShDep;
uniform vec3 uSunCol, uShadeLo, uShadeHi;
uniform vec4 uLampP[${LAMPS}]; uniform vec4 uLampC[${LAMPS}];
uniform vec4 uGlobe; uniform mat3 uStarM; uniform vec2 uStarI; uniform sampler2D uStarTex;
uniform vec4 uPond;          // cx, cz, 半径, 水面高
uniform vec4 uWedge;         // 切角方向 cos,sin, 半角 cos,sin
uniform vec3 uSlice;         // 被抽出的那一角的位移
uniform float uClipY;
uniform vec4 uRipple[${RIPPLES}];  // x, z, 年龄, 强度

const vec2 DSK[16] = vec2[16](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),
  vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598),vec2(.05,.12),vec2(-.30,.05),vec2(.18,.42),vec2(-.05,-.35));

float sat(float x){ return clamp(x, 0.0, 1.0); }
float cloudSun(vec3 p){
  vec2 q = p.xz - uSun.xz/uSun.y*p.y;
  float s = dot(q, vec2(0.86, 0.51)) - uCloud.x + (texture(uBrush, q*0.019).r - 0.5)*9.0;
  float m = smoothstep(-uCloud.y - uCloud.z, -uCloud.y, s)*(1.0 - smoothstep(uCloud.y, uCloud.y + uCloud.z, s));
  return 1.0 - m*uCloud.w;
}
// 半影随遮挡物距离变宽：贴地处利落，树影柔成一块块圆斑
float shadowAt(vec3 P, vec3 N, float soft){
  vec3 s = (uShM*vec4(P + N*0.012, 1.0)).xyz;
  if (s.x < 0.002 || s.y < 0.002 || s.x > 0.998 || s.y > 0.998) return 1.0;
  float nz = max(dot(N, uSun), 0.22);
  vec2 slope = vec2(dot(N, uShX), dot(N, uShY))/(nz*uShExt.z);
  float bias = 0.018/uShExt.z, sum = 0.0, cnt = 0.0;
  for (int i = 0; i < 6; i++){
    vec2 o = DSK[i]*0.085; float d = texture(uShDep, s.xy + o/uShExt.xy).r, r = s.z + dot(slope, o) - bias*2.0;
    if (d < r){ sum += r - d; cnt += 1.0; }
  }
  if (cnt < 0.5) { return textureLod(uShMap, vec3(s.xy, s.z - bias), 0.0); }
  float rad = clamp(sum/cnt*uShExt.z*0.013, 0.007, 0.085)*soft, a = 0.0;
  for (int i = 0; i < 12; i++){ vec2 o = DSK[i]*rad; a += textureLod(uShMap, vec3(s.xy + o/uShExt.xy, s.z + dot(slope, o) - bias), 0.0); }
  return a/12.0;
}
float shadow1(vec3 P){
  vec3 s = (uShM*vec4(P, 1.0)).xyz;
  if (s.x < 0.002 || s.y < 0.002 || s.x > 0.998 || s.y > 0.998) return 1.0;
  return textureLod(uShMap, vec3(s.xy, s.z - 0.0006), 0.0);
}
vec4 tri(sampler2D t, vec3 p, vec3 n, float s){
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  return texture(t, p.zy*s)*w.x + texture(t, p.xz*s)*w.y + texture(t, p.xy*s)*w.z;
}
float roomMask(vec3 p){
  float x = smoothstep(-12.6, -11.7, p.x)*(1.0 - smoothstep(-5.34, -5.22, p.x));
  float z = smoothstep(-8.9, -8.75, p.z)*(1.0 - smoothstep(-2.5, -1.6, p.z));
  float y = smoothstep(0.86, 0.93, p.y)*(1.0 - smoothstep(4.6, 5.6, p.y));
  return x*y*z;
}
// 概括成几块颜色的环境：上半天光、地平暖色树影、下半苔地
vec3 envCol(vec3 r, float j){
  float y = r.y + j*0.10;
  vec3 sky = mix(vec3(0.93,0.96,0.97), vec3(0.60,0.80,0.93), smoothstep(0.20, 0.62, y));
  vec3 c = mix(vec3(0.40,0.36,0.40), vec3(0.88,0.58,0.30), smoothstep(-0.16,-0.11, y));
  c = mix(c, sky, smoothstep(0.10, 0.15, y));
  return c + vec3(1.0,0.86,0.58)*smoothstep(0.955, 0.965, dot(r, uSun))*0.9;
}
// 水的波光：两层流动的网纹取交，压成利落的亮线
float caustic(vec2 p){
  vec2 q = p*0.55 + (texture(uBrush, p*0.05 + uTime*0.006).rg - 0.5)*0.55;
  float a = texture(uBrush, q*0.33 + vec2(uTime*0.0135, uTime*0.008)).a;
  float b = texture(uBrush, q*0.41 - vec2(uTime*0.011, -uTime*0.0125) + 0.37).a;
  return smoothstep(0.10, 0.03, abs(a - b)*0.9 + (a + b)*0.10);
}
// 1 在池水里，2 在被抽出的那一角里
float inPond(vec3 p){
  vec2 d = p.xz - uPond.xy; float r = length(d);
  if (p.y < uPond.w && r < uPond.z && p.z < 12.02 && dot(d, uWedge.xy) < r*uWedge.z + 0.002) return 1.0;
  p -= uSlice; d = p.xz - uPond.xy; r = length(d);
  return (p.y < uPond.w && p.y > -1.25 && r < uPond.z && dot(d, uWedge.xy) > r*uWedge.z - 0.002) ? 2.0 : 0.0;
}
// 果冻池水：按视线在水里走过的长度着色
vec3 underPond(vec3 c, vec3 P, vec3 V){
  float sl = step(1.5, inPond(P)); vec3 W = P; P -= uSlice*sl;
  float ty = V.y > 0.002 ? (uPond.w - P.y)/V.y : 60.0, tz = V.z > 0.002 && sl < 0.5 ? (12.0 - P.z)/V.z : 60.0;
  float L = min(min(ty, tz), 7.0);
  vec2 d = P.xz - uPond.xy;
  for (int i = 0; i < 2; i++){
    float s = i == 0 ? 1.0 : -1.0;
    vec2 e = vec2(uWedge.x*uWedge.z - s*uWedge.y*uWedge.w, uWedge.y*uWedge.z + s*uWedge.x*uWedge.w);
    vec2 n = vec2(-e.y, e.x)*s;
    float o = dot(d, n), v = dot(V.xz, n);
    if (sl > 0.5) { if (v > 0.001) L = min(L, max(0.0, -o)/v); }
    else if (o > 0.0 && v < -0.001){ float t = -o/v; if (dot(d + V.xz*t, e) > 0.05) L = min(L, t); }
  }
  float k = 1.0 - exp(-L*0.36);
  float dep = sat((uPond.w - P.y)/1.2);
  vec3 w = mix(vec3(0.45,0.86,0.93), vec3(0.13,0.55,0.80), smoothstep(0.15, 3.2, L));
  c *= mix(vec3(1.0), vec3(0.74,0.95,1.02), smoothstep(0.0, 0.5, L));
  c += vec3(0.42,0.46,0.34)*caustic(P.xz*1.25 + P.y*0.4)*(0.55 - 0.35*dep)*cloudSun(W)*smoothstep(0.02, 0.25, L);
  return mix(c, w, k*0.86);
}
float ripples(vec2 p, out vec2 g){
  float h = 0.0; g = vec2(0.0);
  for (int i = 0; i < ${RIPPLES}; i++){
    vec4 r = uRipple[i]; if (r.w <= 0.0) continue;
    vec2 d = p - r.xy; float l = length(d) + 1e-4, R = r.z*0.42, x = (l - R)*13.0;
    float a = exp(-x*x*0.32)*r.w*exp(-r.z*0.75)*smoothstep(0.0, 0.15, r.z);
    h += cos(x*2.2)*a; g += d/l*sin(x*2.2)*a;
  }
  return h;
}
float mistAt(vec3 p){
  float z = smoothstep(-8.6, -11.4, p.z), y = p.y - (p.x > -2.3 ? 2.8 : 0.0);
  float n = texture(uBrush, vec2(p.x*0.045 + uTime*0.0035, p.y*0.11)).r;
  return z*smoothstep(3.4, 0.0, y + (n - 0.5)*3.2)*0.72;
}

// 统一受光。a 固有色，N 法线，b 笔触噪声 0..1，tr 透光，返回颜色与边光许可
vec4 toon(vec3 a, vec3 N, vec3 P, vec3 V, float b, float tr, float soft){
  float nl = dot(N, uSun), cl = cloudSun(P), j = (b - 0.5);
  float sh = (nl > -0.12 || tr > 0.0) ? shadowAt(P, N, soft) : 0.0;
  float k = smoothstep(0.00, 0.13, nl + j*0.24), s = smoothstep(0.30, 0.62, sh + j*0.26*step(0.02, sh)*step(sh, 0.98));
  float lit = k*s, rm = roomMask(P);
  float hemi = N.y*0.5 + 0.5 + j*0.22;
  vec3 shc = mix(uShadeLo, uShadeHi, smoothstep(0.36, 0.44, hemi)*0.55 + smoothstep(0.74, 0.82, hemi)*0.45);
  shc *= mix(vec3(1.0), vec3(0.70, 0.66, 0.76), rm);
  vec3 dark = a*shc; float lum = dot(a, vec3(0.3, 0.55, 0.15));
  dark = mix(vec3(dot(dark, vec3(0.3,0.55,0.15))), dark, 1.02 + 0.10*(1.0 - lum));
  vec3 sun = a*uSunCol*(0.95 + 0.11*smoothstep(0.52, 0.60, nl + j*0.2));
  if (tr > 0.0){
    float back = smoothstep(0.10, -0.55, nl)*s, vs = pow(sat(dot(-V, uSun)*0.5 + 0.5), 2.0);
    vec3 thru = a*a*(vec3(1.05,0.98,0.72)*0.7) + a*vec3(0.62,0.48,0.30);
    dark = mix(dark, min(thru*(0.85 + 0.45*vs), vec3(1.0,0.945,0.80) + a*vec3(0.02,0.02,0.10)), back*tr*cl);
  }
  vec3 c = mix(dark, sun, lit*cl);
  c += a*vec3(0.20, 0.03, -0.05)*(lit*(1.0 - lit)*4.0)*cl;
  // 灯：几级台阶的暖光圈，云影里更显；离灯很近时收住，墙面留得住颜色
  vec3 lam = vec3(0.0);
  for (int i = 0; i < ${LAMPS}; i++){
    vec4 L = uLampP[i]; if (L.w <= 0.0) continue;
    vec3 d = L.xyz - P; float D = length(d); if (D > L.w) continue;
    float x = pow(1.0 - D/L.w, 1.6)*(dot(N, d/D)*0.45 + 0.55);
    x = mix(x, floor(x*5.0 + 0.5 + j*0.9)/5.0, 0.75);
    lam += uLampC[i].rgb*x;
  }
  { float m = max(lam.r, max(lam.g, lam.b)); if (m > 0.34) lam *= (0.34 + (m - 0.34)/(1.0 + (m - 0.34)*2.4))/m; c += (a*0.92 + 0.05)*lam*(1.0 - 0.55*lit*cl); }
  if (rm > 0.0){
    vec3 d = uGlobe.xyz - P; float D = length(d); vec3 dn = d/D;
    float x = pow(sat(1.0 - D/4.6), 1.35)*(dot(N, dn)*0.5 + 0.5);
    x = mix(x, floor(x*5.0 + 0.5 + j)/5.0, 0.7);
    vec3 gc = mix(vec3(0.24,0.46,1.0), vec3(0.72,0.90,1.0), smoothstep(0.15, 0.65, x));
    gc = mix(gc, vec3(1.0,0.90,0.66), smoothstep(0.62, 0.9, x)*0.6);
    c += (a*0.85 + 0.07)*gc*x*uGlobe.w*rm*(1.0 - 0.6*lit*cl);
    vec3 q = uStarM*(-dn);
    vec2 uv = vec2(atan(q.z, q.x)/(2.0*PI) + 0.5, acos(clamp(q.y, -1.0, 1.0))/PI);
    vec4 st = textureLod(uStarTex, uv, 0.0);
    float si = (st.r*uStarI.x + st.g*uStarI.x*0.35)*smoothstep(0.55, 1.4, D)*sat(dot(N, dn)*1.6)*(1.0 - 0.85*lit*cl);
    c += mix(vec3(0.62,0.84,1.0), vec3(1.0,0.88,0.58), st.b)*si*rm;
  }
  // 池面波光映到塔皮岸边、檐廊下和天花板
  float wm = 0.0; vec2 pd = P.xz - uPond.xy; float pr = length(pd);
  if (P.y > uPond.w - 0.02){
    wm = smoothstep(uPond.z + 1.0, uPond.z - 0.2, pr)*smoothstep(1.1, 0.1, P.y)*0.55*step(P.z, 12.05);
    if (P.x < -3.9 && P.z > -4.4 && P.z < -0.2) wm = max(wm, (P.y < 0.93 ? 0.6 : (P.y > 3.0 ? 0.55*smoothstep(0.2, -0.3, N.y) : 0.0))*smoothstep(-4.4, -2.2, P.z));
    if (wm > 0.0) c += a*vec3(0.75,0.88,0.78)*caustic(P.xz*0.8 + vec2(P.y*0.7, P.y*0.5))*wm*cl*(1.0 - 0.5*lit);
  }
  float rim = shadow1(P + uSun*0.28)*cl*(1.0 - rm*0.7);
  return vec4(c, rim);
}
vec2 octE(vec3 n){ n /= (abs(n.x) + abs(n.y) + abs(n.z)); vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx))*vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return e*0.5 + 0.5; }
vec3 faceN(vec3 P, vec3 V){ vec3 f = cross(dFdx(P), dFdy(P)); float l = length(f); f = l > 1e-12 ? f/l : V; return dot(f, V) < 0.0 ? -f : f; }
`;

// ---------------- 通用构件材质 ----------------
export const UBER_VS = /* glsl */ `
${ENV}
in vec4 color; in vec4 aux;
#ifdef SWAY
in vec4 sway;
#endif
#ifdef INST
in mat4 iM; in vec4 iTint;
#endif
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vUv; flat out vec4 vA; out vec3 vL;
#ifdef BEND
in vec4 iBend;
#endif
void main(){
  vec3 p = position, n = normal; vL = p;
#ifdef BEND
  { float z = p.z, k = clamp((0.30 - z)/0.62, 0.0, 1.0), a = iBend.y*k*k, th = z*8.5 + iBend.x, tn = iBend.z*z*z; p.x += a*sin(th) + tn; float s = a*8.5*cos(th) - 2.0*iBend.y*k/0.62*sin(th) + 2.0*iBend.z*z; n.z -= s*n.x; n = normalize(n); }
#endif
#ifdef INST
  p = (iM*vec4(p, 1.0)).xyz; n = mat3(iM)*n;
#endif
  vec4 w = modelMatrix*vec4(p, 1.0); vec3 nn = mat3(modelMatrix)*n;
#ifdef SWAY
  if (sway.x > 0.0) w.xyz += windAt(w.xyz, sway.y)*sway.x;
#endif
  vP = w.xyz; vN = nn/max(length(nn), 1e-6); vC = color; vUv = uv; vA = aux;
#ifdef INST
  vC.rgb *= iTint.rgb; vC.a = fract(vC.a + iTint.a);
#endif
  gl_Position = projectionMatrix*viewMatrix*w;
}
`;

export const SURFACE = /* glsl */ `
uniform sampler2D uAtlas;
struct Surf { vec3 a; float b; float gloss; float metal; float tr; vec3 emi; float env; };
Surf surface(int pat, vec3 col, float par, vec3 P, vec3 L, vec3 N, vec2 uv, float px){
  Surf s; s.a = col; s.gloss = 0.0; s.metal = 0.0; s.tr = 0.0; s.emi = vec3(0.0); s.env = 0.0; s.b = 0.5;
  if (pat == 1 || pat == 18){                       // 木：顺纹的长笔触
    vec4 g = texture(uBrush, vec2(uv.x*0.16, uv.y*1.9)), h = texture(uBrush, vec2(uv.x*0.55, uv.y*6.0) + 0.3);
    float r = g.g*0.65 + h.g*0.35; s.b = r;
    s.a *= 0.86 + 0.30*smoothstep(0.30, 0.70, r);
    s.a = mix(s.a, s.a*vec3(0.66,0.58,0.60), smoothstep(0.62, 0.70, h.g)*0.5*smoothstep(0.012, 0.002, px));
    s.gloss = pat == 18 ? par*0.45 : par; s.env = pat == 18 ? par : 0.0;
  } else if (pat == 2){                             // 石：斑驳、水渍、向阳面长苔
    vec4 g = tri(uBrush, P, N, 0.42), h = tri(uBrush, P + 3.1, N, 1.9);
    s.b = g.g*0.6 + h.r*0.4;
    s.a *= 0.84 + 0.30*smoothstep(0.35, 0.65, g.r) ;
    s.a = mix(s.a, s.a*vec3(0.74,0.74,0.82), smoothstep(0.55, 0.62, h.g)*0.55);
    s.a = mix(s.a, s.a*1.16 + 0.03, smoothstep(0.66, 0.72, h.b)*0.5*smoothstep(0.02, 0.004, px));
    float m = smoothstep(0.50, 0.60, N.y*0.62 + (g.r - 0.5)*1.5 + (h.g - 0.5)*0.5 + par*0.95 - 0.35);
    s.a = mix(s.a, mix(vec3(0.38,0.46,0.20), vec3(0.62,0.66,0.26), smoothstep(0.4, 0.6, h.r)), m*step(0.02, par));
  } else if (pat == 3){                             // 朱漆：褪色、磨边
    vec4 g = tri(uBrush, P, N, 0.30), h = tri(uBrush, P + 1.7, N, 1.4);
    s.b = g.g;
    s.a = mix(s.a, s.a*vec3(1.05,1.22,1.18) + vec3(0.02,0.05,0.04), smoothstep(0.52, 0.66, g.r)*0.7);
    s.a *= 0.93 + 0.12*smoothstep(0.4, 0.6, h.g);
    float w = smoothstep(0.735, 0.775, h.g*0.55 + g.r*0.5 + par*0.20); s.a = mix(s.a, mix(vec3(dot(s.a, vec3(0.3,0.6,0.1))), s.a, 0.62)*1.22 + vec3(0.05,0.035,0.03), w*0.72);
    s.gloss = 0.35*(1.0 - w);
  } else if (pat == 4){ s.metal = 1.0; s.gloss = par; s.b = texture(uBrush, uv*0.8).g; }
  else if (pat == 5 || pat == 16){                  // 和纸、灰泥
    vec4 g = tri(uBrush, L, N, pat == 5 ? 1.5 : 0.5); s.b = g.g*0.5 + g.r*0.5;
    s.a *= 0.955 + 0.075*g.g; s.a = mix(s.a, s.a*vec3(0.92,0.90,0.88), smoothstep(0.60, 0.70, g.r)*0.5);
    s.tr = pat == 5 ? 0.8 : 0.0;
  } else if (pat == 6){                             // 榻榻米：细密草编
    float w = sin(uv.y*2.0*PI/0.011)*0.5 + 0.5, k = smoothstep(0.004, 0.0012, px);
    vec4 g = texture(uBrush, uv*vec2(0.5, 1.6)); s.b = g.g;
    s.a *= 0.92 + 0.15*g.g; s.a *= 1.0 - 0.16*k*smoothstep(0.35, 0.2, w);
    s.a *= 1.0 - 0.10*k*step(0.92, fract(uv.x/0.07 + step(0.5, fract(uv.y/0.022))*0.5));
    s.gloss = 0.10;
  } else if (pat == 7){                             // 塔皮：烤色深浅、酥孔
    vec4 g = tri(uBrush, P, N, 0.55), h = tri(uBrush, P + 5.0, N, 2.6);
    s.b = g.g*0.5 + h.r*0.5;
    s.a = mix(s.a, vec3(0.66,0.36,0.16), smoothstep(0.52, 0.72, g.r)*0.55);
    s.a = mix(s.a, vec3(1.0,0.84,0.52), smoothstep(0.50, 0.34, g.r)*0.45);
    s.a = mix(s.a, s.a*vec3(0.70,0.56,0.46), smoothstep(0.66, 0.72, h.a)*0.7*smoothstep(0.03, 0.008, px));
    s.a = mix(s.a, s.a*1.14, smoothstep(0.62, 0.70, h.g)*0.6); s.gloss = 0.12;
  } else if (pat == 8){ vec4 g = tri(uBrush, P, N, 0.6); s.b = g.g; s.a *= 0.86 + 0.28*smoothstep(0.35, 0.65, g.r); s.gloss = 0.55; s.env = 0.26; }
  else if (pat == 9){ vec4 t = texture(uAtlas, uv); s.a = t.rgb*col; s.b = tri(uBrush, L, N, 1.2).g; s.a *= 0.97 + 0.05*s.b; s.tr = par > 0.5 ? 0.8 : 0.0; }
  else if (pat == 10){                              // 布
    vec4 g = tri(uBrush, L, N, 1.1); s.b = g.g; s.a *= 0.93 + 0.13*smoothstep(0.35, 0.65, g.r);
    s.a *= 1.0 - 0.07*smoothstep(0.004, 0.001, px)*step(0.5, fract(uv.x/0.006 + floor(uv.y/0.006)*0.5));
  } else if (pat == 11){                            // 树皮：竖向裂纹
    vec4 g = texture(uBrush, vec2(uv.x*0.22, uv.y*1.1)), h = texture(uBrush, vec2(uv.x*0.7, uv.y*3.1) + 0.2);
    s.b = g.g*0.5 + h.g*0.5; s.a *= 0.76 + 0.44*smoothstep(0.30, 0.68, s.b);
    s.a = mix(s.a, vec3(0.44,0.50,0.24), smoothstep(0.54, 0.64, g.r + N.y*0.24 + par*0.5 - 0.2)*0.8*step(0.02, par));
  } else if (pat == 12){ vec4 g = tri(uBrush, L, N, 1.6); s.b = g.g; s.a *= 0.94 + 0.12*g.r; s.gloss = par*0.92; s.tr = 0.45; }
  else if (pat == 13){ vec4 g = texture(uBrush, uv*vec2(1.2, 3.0)); s.b = g.g; s.a *= 0.92 + 0.15*g.g; s.tr = 0.85; }
  else if (pat == 14){ vec4 g = tri(uBrush, P, N, 0.35), h = tri(uBrush, P + 9.0, N, 1.7); s.b = g.r*0.5 + h.r*0.5; s.a *= 0.86 + 0.24*smoothstep(0.34, 0.66, s.b); s.a = mix(s.a, s.a*0.80, smoothstep(0.62, 0.70, tri(uBrush, P*vec3(1.0,2.2,1.0) + 4.0, N, 0.8).r)*0.6); s.a = mix(s.a, s.a*1.30 + 0.02, smoothstep(0.16, 0.10, h.a)*0.55*smoothstep(0.02, 0.005, px)); }
  else if (pat == 17){ vec4 g = tri(uBrush, P, N, 0.9), h = tri(uBrush, P, N, 3.6); s.b = h.r*0.6 + g.g*0.4; s.a = mix(s.a*0.72, s.a*1.18, smoothstep(0.36, 0.64, s.b)); s.tr = 0.25; }
  else { vec4 g = tri(uBrush, L, N, 0.9); s.b = g.g*0.6 + g.r*0.4; s.a *= 0.94 + 0.11*smoothstep(0.35, 0.65, s.b); s.gloss = par; if (pat == 19) s.env = 0.30; }
  return s;
}
// 高光、金属反射、自发光
vec3 polish(vec3 c, Surf s, vec3 N, vec3 P, vec3 V, float par){
  vec3 R = reflect(-V, N), H = normalize(uSun + V); float j = s.b - 0.5, cl = cloudSun(P), rm = roomMask(P);
  if (s.metal > 0.5){
    vec3 e = envCol(R, j)*mix(vec3(1.0), vec3(0.62,0.60,0.72), rm);
    float t = smoothstep(0.34, 0.40, dot(e, vec3(0.333)) + j*0.12), hi = smoothstep(0.70, 0.74, dot(e, vec3(0.333)) + j*0.10);
    vec3 m = s.a*mix(vec3(0.50,0.44,0.56), vec3(1.02,0.98,0.90), t); m = mix(m, s.a*0.35 + vec3(0.72,0.68,0.58), hi*(0.45 + 0.4*par));
    c = mix(c, m, 0.72);
    c += vec3(1.0,0.92,0.72)*smoothstep(0.93, 0.95, dot(N, H))*0.55*cl;
  } else {
    if (s.env > 0.0){ float f = pow(1.0 - sat(dot(N, V)), 2.5); c = mix(c, envCol(R, j)*mix(1.0, 0.62, rm), s.env*(0.22 + 0.78*f)); }
    if (s.gloss > 0.02){
      float h = dot(N, H), w = mix(0.90, 0.985, s.gloss), k = smoothstep(w, w + 0.012, h + j*0.02);
      c += (s.a*0.4 + 0.5)*vec3(1.0,0.94,0.80)*k*s.gloss*0.55*shadow1(P + N*0.03)*cl;
      float up = smoothstep(0.62, 0.70, N.y*0.7 + dot(R, normalize(vec3(-0.2,0.9,0.4)))*0.4 + j*0.2);
      c += vec3(0.60,0.72,0.86)*up*s.gloss*0.10;
    }
  }
  return c;
}
`;

export const UBER_FS = /* glsl */ `
${ENV}${COMMON}${SURFACE}
in vec3 vP; in vec3 vN; in vec4 vC; in vec2 vUv; flat in vec4 vA; in vec3 vL;
layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oG;
uniform float uGlow, uFade; uniform vec3 uTint;
uniform mat4 uViewM;
void main(){
  if (vP.y < uClipY) discard;
  vec3 V = normalize(uEye - vP), N = normalize(vN), F = faceN(vP, V);
  if (dot(N, F) < -0.08) N = -N;
  float px = length(uEye - vP)*uShExt.x*0.0 + length(vec2(length(dFdx(vP)), length(dFdy(vP))))*0.7;
  int pat = int(vA.x*255.0 + 0.5);
  Surf s = surface(pat, vC.rgb*uTint, vA.y, vP, vL, N, vUv, px);
  vec4 t = toon(s.a, N, vP, V, s.b, s.tr, 1.0);
  vec3 c = polish(t.rgb, s, N, vP, V, vA.y);
  float e = vA.z*uGlow; if (e > 0.0){ vec3 g = pat == 9 ? s.a : vC.rgb*uTint; c = mix(c, g*(0.72 + 0.62*e) + vec3(0.22,0.14,0.05)*e, min(1.0, e*1.25)); }
  if (inPond(vP) > 0.5) { c = underPond(c, vP, V); t.a = 0.0; }
  float m = mistAt(vP); c = mix(c, vec3(0.90,0.90,0.88), m);
  oC = vec4(c, t.a);
  oG = vec4(octE(normalize(mat3(uViewM)*N)), vC.a, vA.w*(1.0 - m));
}
`;

// ---------------- 阴影深度 ----------------
export const DEPTH_FS = /* glsl */ `
precision highp float; out vec4 o; void main(){ o = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0); }
`;

// ---------------- 叶片（实例化） ----------------
export const LEAF_VS = /* glsl */ `
${ENV}
in vec4 iA; in vec4 iB; in vec4 iC; in vec4 iD;   // 位置+大小, 四元数, 颜色+随机, 团法线+柔度
uniform float uFlex, uCast, uFlut;
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vUv; out vec3 vPuff; out float vAir;   // uFlex 为 0 时 iD.w 表示“当空”的程度
vec3 rot(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){
  vec3 l = position*iA.w; float r = iC.w;
  float g = gustAt(iA.xyz), a = (sin(uTime*(1.7 + r*1.5) + r*40.0)*0.16 + sin(uTime*(6.0 + r*5.0) + r*90.0)*0.42*g)*uFlut;
  float ca = cos(a), sa = sin(a); l.yz = mat2(ca, sa, -sa, ca)*l.yz;
  vec3 w = iA.xyz + rot(iB, l) + windAt(iA.xyz, fract(r*3.7))*iD.w*uFlex;
#ifdef CASTER
  if (r > uCast) w = vec3(0.0, -90.0, 0.0);
#endif
  vP = w; vN = rot(iB, normal); vC = iC; vUv = uv; vPuff = iD.xyz; vAir = uFlex > 0.0 ? 0.0 : iD.w;
  gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
}
`;
export const LEAF_FS = /* glsl */ `
${ENV}${COMMON}
in vec3 vP; in vec3 vN; in vec4 vC; in vec2 vUv; in vec3 vPuff; in float vAir;
layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oG;
uniform mat4 uViewM; uniform float uLine, uPuff;
uniform vec3 uLeafDk, uLeafHi;
void main(){
  if (vP.y < uClipY) discard;
  vec3 V = normalize(uEye - vP), F = faceN(vP, V), N = normalize(vN); if (dot(N, F) < 0.0) N = -N;
  vec3 M = normalize(mix(N, vPuff, uPuff));
  float r = vC.a, j = fract(r*7.31) - 0.5, cl = cloudSun(vP), D = distance(uEye, vP);
  float sh = shadowAt(vP, normalize(vPuff + uSun*0.6), 1.3), nl = dot(M, uSun);
  vec3 a = vC.rgb;
  float vein = smoothstep(0.045, 0.015, abs(vUv.x)); a *= 1.0 - 0.10*vein*smoothstep(14.0, 5.0, D);
  // 三级：暗部偏冷、中间是固有色、受光偏金；背光时整片透亮
  float t = nl*0.5 + 0.5 + j*0.26;
  float s = max(smoothstep(0.25, 0.60, sh), vAir*0.8);
  float k1 = smoothstep(0.34, 0.44, t)*mix(0.45, 1.0, s), k2 = smoothstep(0.70, 0.78, t)*s;
  vec3 dk = a*uLeafDk, md = a*vec3(0.98,0.94,0.90), hi = a*uLeafHi + vec3(0.05,0.035,0.0);
  vec3 c = mix(dk, md, k1); c = mix(c, hi, k2);
  float vs = sat(dot(-V, uSun)), th = smoothstep(0.35, 0.95, vs + j*0.25)*mix(0.25, 1.0, s);
  c = mix(c, a*vec3(1.22,1.06,0.72) + a*a*0.28, max(th*0.78, vAir*(0.62 + 0.5*j)));
  c = mix(c*mix(vec3(0.78,0.80,0.98), vec3(1.0), cl), c, 0.25 + 0.75*cl);
  float m = mistAt(vP); c = mix(c, vec3(0.90,0.90,0.88), m);
  if (inPond(vP) > 0.5) c = underPond(c, vP, V);
  oC = vec4(c, s*cl*0.8);
  oG = vec4(octE(normalize(mat3(uViewM)*N)), fract(r*13.7)*0.98 + 0.01, uLine*smoothstep(11.0, 3.0, D)*(1.0 - m));
}
`;
