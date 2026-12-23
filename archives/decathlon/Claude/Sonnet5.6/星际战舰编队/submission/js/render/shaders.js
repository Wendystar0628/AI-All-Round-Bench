// 全部 GLSL 源码
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2DShadow;
precision highp samplerCube;
`;

const NOISE = `
float h13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x), mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x), mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x), f.y), f.z); }
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
`;

// ── 体素 ──────────────────────────────────────────────
const VOXEL_DECODE = `
layout(location=0) in uvec4 a0;
layout(location=1) in uvec2 a1;
uniform mat4 uModel;
uniform vec3 uOrigin;
vec3 axisV(int a){ return a==0 ? vec3(1,0,0) : a==1 ? vec3(0,1,0) : vec3(0,0,1); }
`;

export const VOXEL_VS = HEAD + VOXEL_DECODE + `
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vGrid;
out vec2 vUV;
flat out vec2 vSize;
flat out int vMat;
flat out int vFlags;
flat out vec3 vN;
flat out vec3 vT;
flat out vec3 vB;
flat out vec3 vNL;
out float vAO;
void main(){
  int nm = int(a0.w);
  int dir = nm & 255; vMat = nm >> 8;
  int w = int(a1.x) & 255, h = int(a1.x) >> 8;
  int aof = int(a1.y);
  int ao = aof & 255; vFlags = aof >> 8;
  int a = dir >> 1; int ua = (a+1)%3; int va = (a+2)%3;
  bool neg = (dir & 1) == 1;
  float c00 = float(ao & 3), c10 = float((ao>>2)&3), c01 = float((ao>>4)&3), c11 = float((ao>>6)&3);
  bool diag = c00 + c11 > c10 + c01;
  int id = gl_VertexID & 3;
  ivec2 c;
  if (diag) c = id==0 ? ivec2(1,0) : id==1 ? ivec2(1,1) : id==2 ? ivec2(0,0) : ivec2(0,1);
  else c = id==0 ? ivec2(0,0) : id==1 ? ivec2(1,0) : id==2 ? ivec2(0,1) : ivec2(1,1);
  if (neg) c = c.yx;
  float aoV = c.x==0 ? (c.y==0 ? c00 : c01) : (c.y==0 ? c10 : c11);
  vAO = aoV / 3.0;
  vec3 p = vec3(a0.xyz);
  p[a] += neg ? 0.0 : 1.0;
  p[ua] += float(c.x * w);
  p[va] += float(c.y * h);
  vGrid = p;
  vUV = vec2(c) * vec2(w, h);
  vSize = vec2(w, h);
  vec3 nl = axisV(a) * (neg ? -1.0 : 1.0);
  mat3 m = mat3(uModel);
  vNL = nl;
  vN = normalize(m * nl);
  vT = normalize(m * axisV(ua));
  vB = normalize(m * axisV(va));
  vec4 wp = uModel * vec4(p + uOrigin, 1.0);
  vWorld = wp.xyz;
  gl_Position = uViewProj * wp;
}`;

export const SHADOW_VS = HEAD + VOXEL_DECODE + `
uniform mat4 uLightVP;
void main(){
  int nm = int(a0.w);
  int dir = nm & 255;
  int w = int(a1.x) & 255, h = int(a1.x) >> 8;
  int a = dir >> 1; int ua = (a+1)%3; int va = (a+2)%3;
  bool neg = (dir & 1) == 1;
  int id = gl_VertexID & 3;
  ivec2 c = id==0 ? ivec2(0,0) : id==1 ? ivec2(1,0) : id==2 ? ivec2(0,1) : ivec2(1,1);
  if (neg) c = c.yx;
  vec3 p = vec3(a0.xyz);
  p[a] += neg ? 0.0 : 1.0;
  p[ua] += float(c.x * w);
  p[va] += float(c.y * h);
  gl_Position = uLightVP * (uModel * vec4(p + uOrigin, 1.0));
}`;

export const EMPTY_FS = HEAD + `void main(){}`;

export const VOXEL_FS = HEAD + NOISE + `
in vec3 vWorld;
in vec3 vGrid;
in vec2 vUV;
flat in vec2 vSize;
flat in int vMat;
flat in int vFlags;
flat in vec3 vN;
flat in vec3 vT;
flat in vec3 vB;
flat in vec3 vNL;
in float vAO;
layout(location=0) out vec4 outColor;

uniform vec4 uAlb[32];
uniform vec4 uEm[32];
uniform vec4 uMet[32];
uniform vec3 uCam;
uniform float uTime;
uniform vec3 uOrigin;
// 环境
uniform vec3 uSunDir, uSunColor, uFillDir, uFillColor, uRimColor, uAmbSky, uAmbGround;
uniform vec4 uFog;            // rgb, density
uniform float uInterior;      // 1 = 舱内（无阳光）
// 占据体（大尺度遮蔽）
uniform sampler3D uOcc;
uniform vec3 uOccScale;       // 1 / (dims*scale)
uniform float uOccCell;
uniform float uOccStrength;
// 阴影
uniform sampler2DShadow uShadow0, uShadow1;
uniform mat4 uShadowM0, uShadowM1;
uniform float uShadowOn;
uniform float uShadowLift;
// 动态光
uniform int uNumLights;
uniform vec4 uLightP[16];
uniform vec3 uLightC[16];
// 材质动画
uniform float uEngine;        // 引擎增压
uniform vec4 uCharge;         // 进度, 强度, z0, z1（格坐标）
uniform float uMuzzle;
uniform float uBreath;
uniform float uEmit;          // 单次绘制的自发光倍率
uniform float uFlowSpeed;
// 特殊
uniform vec4 uShield;         // rgb, 波前局部 z
uniform float uShieldAmt;
uniform vec4 uCrack;          // 中心(格), 半径
uniform float uHeat;          // 断面余热
uniform vec4 uHot;            // 受击加热中心(格), 半径
uniform float uHotAmt;
uniform float uHolo;          // 全息模式透明度
uniform sampler2D uDepth;     // 仅全息模式
uniform vec2 uRes;
uniform vec2 uNearFar;

float shadowPCF(sampler2DShadow sm, vec3 p, float texel){
  float s = 0.0;
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s += texture(sm, vec3(p.xy + vec2(i,j)*texel, p.z));
  return s/9.0;
}
float sunShadow(vec3 wp, vec3 n){
  if (uShadowOn < 0.5) return 1.0;
  vec4 a = uShadowM0 * vec4(wp + n*0.6, 1.0);
  vec3 q = a.xyz/a.w*0.5+0.5;
  if (all(greaterThan(q.xy, vec2(0.02))) && all(lessThan(q.xy, vec2(0.98))) && q.z < 1.0)
    return shadowPCF(uShadow0, vec3(q.xy, q.z - 0.0006), 1.0/4096.0);
  vec4 b = uShadowM1 * vec4(wp + n*1.8, 1.0);
  vec3 r = b.xyz/b.w*0.5+0.5;
  if (all(greaterThan(r.xy, vec2(0.0))) && all(lessThan(r.xy, vec2(1.0))) && r.z < 1.0)
    return shadowPCF(uShadow1, vec3(r.xy, r.z - 0.0008), 1.0/4096.0);
  return 1.0;
}
float occAt(vec3 g){ return texture(uOcc, (g + uOccCell) * uOccScale).r; }

vec3 specGGX(vec3 N, vec3 V, vec3 L, float rough, vec3 F0){
  vec3 H = normalize(V+L);
  float nh = max(dot(N,H),0.0), nv = max(dot(N,V),1e-3), nl = max(dot(N,L),0.0), vh = max(dot(V,H),0.0);
  float a = rough*rough; float a2 = a*a;
  float d = nh*nh*(a2-1.0)+1.0;
  float D = a2/(3.14159*d*d+1e-5);
  float k = (rough+1.0); k = k*k/8.0;
  float G = (nl/(nl*(1.0-k)+k))*(nv/(nv*(1.0-k)+k));
  vec3 F = F0 + (1.0-F0)*pow(1.0-vh,5.0);
  return D*G*F/(4.0*nl*nv+1e-3) * nl;
}

void main(){
  vec4 ma = uAlb[vMat]; vec4 me = uEm[vMat];
  vec3 albedo = ma.rgb; float rough = ma.a; float metal = uMet[vMat].x;
  vec3 V = uCam - vWorld; float dist = length(V); V /= dist;
  vec3 N = vN;

  // 体素格线与倒角：让每个方块清晰可辨，远处淡出避免摩尔纹
  vec2 fw = fwidth(vUV);
  float fwm = max(fw.x, fw.y);
  float detail = clamp(1.0 - (fwm - 0.12) / 0.34, 0.0, 1.0);
  vec2 f = fract(vUV);
  vec2 cellEdge = min(f, 1.0 - f);
  float bw = 0.085;
  vec2 aa = max(fw, vec2(0.012));
  vec2 lineV = 1.0 - smoothstep(vec2(bw) - aa, vec2(bw) + aa, cellEdge);
  vec2 sgn = vec2(f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0);
  vec3 bevelN = normalize(N + (vT * sgn.x * lineV.x + vB * sgn.y * lineV.y) * 0.85 * detail);

  // 凸棱金属高光边
  float edge = 0.0; vec3 edgeDir = vec3(0.0);
  float ew = max(0.16, fwm * 0.9);
  if ((vFlags & 1) != 0) { float e = 1.0 - smoothstep(ew*0.6, ew, vUV.x); edge = max(edge, e); edgeDir -= vT*e; }
  if ((vFlags & 2) != 0) { float e = 1.0 - smoothstep(ew*0.6, ew, vSize.x - vUV.x); edge = max(edge, e); edgeDir += vT*e; }
  if ((vFlags & 4) != 0) { float e = 1.0 - smoothstep(ew*0.6, ew, vUV.y); edge = max(edge, e); edgeDir -= vB*e; }
  if ((vFlags & 8) != 0) { float e = 1.0 - smoothstep(ew*0.6, ew, vSize.y - vUV.y); edge = max(edge, e); edgeDir += vB*e; }
  float edgeFade = clamp(1.0 - (fwm - 0.3)/1.2, 0.25, 1.0);
  if (edge > 0.0) bevelN = normalize(bevelN + edgeDir * 0.9 * edgeFade);

  // 每个体素细微明度差
  vec3 cell = floor(vGrid - vNL * 0.5);
  float vh = h13(cell + 0.37);
  albedo *= 1.0 + (vh - 0.5) * 0.11 * clamp(1.0 - (fwm - 0.4), 0.0, 1.0);
  albedo *= 1.0 - (1.0 - (1.0-lineV.x)*(1.0-lineV.y)) * 0.14 * detail;
  albedo = mix(albedo, albedo * 1.55 + 0.012, edge * 0.55 * edgeFade * (1.0 - step(0.5, me.a) * 0.0));

  // 遮蔽
  float ao = mix(0.30, 1.0, pow(vAO, 1.0));
  float occ = 0.0;
  if (uOccStrength > 0.0) {
    occ = occAt(vGrid + vNL*3.0)*0.50 + occAt(vGrid + vNL*7.5)*0.34 + occAt(vGrid + vNL*17.0)*0.30;
  }
  float big = 1.0 - clamp(occ * uOccStrength, 0.0, 0.86);

  vec3 F0 = mix(vec3(0.04), albedo*1.2 + 0.05, metal);
  vec3 diffC = albedo * (1.0 - metal*0.6);
  vec3 col = vec3(0.0);
  if (uInterior < 0.5) {
    // 阴影里保留少量主光，避免被友舰遮挡的整艘船沉成黑影
    float sh = mix(uShadowLift, 1.0, sunShadow(vWorld, N));
    float nl =max(dot(bevelN, uSunDir), 0.0) * step(0.0, dot(N, uSunDir) + 0.02);
    col += diffC * uSunColor * nl * sh;
    col += specGGX(bevelN, V, uSunDir, rough, F0) * uSunColor * sh * 1.6;
    col += specGGX(bevelN, V, uSunDir, 0.16, F0) * uSunColor * sh * edge * 0.7 * edgeFade;
    float nf = max(dot(bevelN, uFillDir), 0.0);
    col += diffC * uFillColor * nf * mix(0.55, 1.0, big);
    col += specGGX(bevelN, V, uFillDir, rough, F0) * uFillColor;
  }
  vec3 amb = mix(uAmbGround, uAmbSky, bevelN.y*0.5+0.5);
  col += diffC * amb * ao * big;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += uRimColor * rim * (0.25 + 0.75*edge) * big * (0.3 + albedo);
  // 金属/漆面环境反射
  vec3 R = reflect(-V, bevelN);
  col += mix(uAmbGround, uAmbSky, R.y*0.5+0.5) * F0 * (1.0 - rough) * 1.4 * big * ao;

  // 动态点光
  for (int i = 0; i < 16; i++) {
    if (i >= uNumLights) break;
    vec3 L = uLightP[i].xyz - vWorld;
    float r = uLightP[i].w;
    float d2 = dot(L, L);
    if (d2 > r*r) continue;
    float d = sqrt(d2); L /= max(d, 1e-3);
    float fall = clamp(1.0 - d2/(r*r), 0.0, 1.0); fall = fall*fall / (1.0 + d2/(r*r)*10.0);
    float nl = max(dot(bevelN, L), 0.0);
    col += uLightC[i] * fall * (diffC * (nl*0.9 + 0.1*ao) + specGGX(bevelN, V, L, max(rough, 0.3), F0)*0.8) * mix(1.0, ao, 0.5) * mix(1.0, big, 0.35);
  }
  col *= mix(1.0, ao, 0.35);

  // 发光材质
  int mode = int(me.a + 0.5);
  vec3 em = me.rgb;
  float k = 0.0;
  if (mode == 0) k = 1.0;
  else if (mode == 1) k = uEngine * (0.9 + 0.1*sin(uTime*23.0 + cell.x*1.7 + cell.y*2.3));
  else if (mode == 2) {
    float s = clamp((vGrid.z - uCharge.z) / max(uCharge.w - uCharge.z, 1.0), 0.0, 1.0);
    float lit = smoothstep(s - 0.03, s + 0.03, uCharge.x * 1.06 - 0.02);
    float front = exp(-pow((s - uCharge.x)*22.0, 2.0)) * step(0.001, uCharge.x) * step(uCharge.x, 0.999);
    k = 0.10 + lit * uCharge.y * (0.85 + 0.15*sin(uTime*18.0 - vGrid.z*0.25)) + front * 2.0;
  }
  else if (mode == 3) k = 0.12 + uMuzzle * 1.6;
  else if (mode == 4) {
    float ph = fract((vGrid.z + abs(vGrid.y - 40.0)*0.6 + abs(vGrid.x)*0.3) / 44.0 - uTime * uFlowSpeed);
    k = 0.28 + 1.25 * smoothstep(0.0, 0.08, ph) * smoothstep(0.55, 0.08, ph);
  }
  else if (mode == 5) {
    float ph = sin(vGrid.y*0.16 - uTime*5.0 + sin(vGrid.x*0.3 + vGrid.z*0.3)*1.5);
    float vein = smoothstep(0.55, 0.95, vn(vec3(vGrid.x*0.22, vGrid.y*0.09 - uTime*1.6, vGrid.z*0.22)));
    k = uBreath * (0.22 + 0.34*max(ph,0.0) + 1.35*vein);
  }
  else if (mode == 6) {
    float tick = floor(uTime*3.0 + h13(floor(cell*0.5))*9.0);
    k = 0.55 + 0.65 * step(0.35, h13(floor(cell*0.5) + tick*0.173));
  }
  else if (mode == 7) k = 0.75 + 0.35*sin(uTime*6.0 + vWorld.z*0.12);
  else if (mode == 8) k = 0.45 + 0.75 * step(0.3, h13(cell*1.31 + 4.0));
  float emShape = 1.0 - (1.0 - (1.0-lineV.x)*(1.0-lineV.y)) * 0.45 * detail;
  col += em * k * emShape * mix(0.75, 1.0, ao) * uEmit;

  // 受击加热
  if (uHotAmt > 0.0) {
    float d = distance(vGrid, uHot.xyz);
    float g = exp(-pow(d / max(uHot.w, 1.0), 2.0));
    float nn = vn(vGrid*0.13 + vec3(0, uTime*3.0, 0));
    col += vec3(1.0, 0.45, 0.12) * uHotAmt * g * (0.35 + nn*nn*1.5) * 1.5 + vec3(0.7,1.0,1.0) * uHotAmt * pow(g, 4.0) * 3.2;
  }
  // 裂纹扩展与断面余热
  if ((vFlags & 32) != 0 && uCrack.w > 0.0) {
    float d = distance(vGrid, uCrack.xyz);
    float reach = smoothstep(uCrack.w, uCrack.w - 14.0, d);
    float front = exp(-pow((d - uCrack.w + 6.0)/9.0, 2.0));
    col += (vec3(1.0, 0.38, 0.08)*2.6 + vec3(1.0,0.9,0.6)*front*3.0) * reach * uHeat;
  }
  if ((vFlags & 16) != 0 && uHeat > 0.0) {
    // 余热集中在脊状裂脉和零星炽块上，其余断面保持暗色与体素阶面
    float n1 = vn(cell*0.12), n2 = vn(cell*0.29 + 9.0);
    float vein = smoothstep(0.90 - 0.14*uHeat, 0.99, 1.0 - abs(n1*2.0 - 1.0) - (n2 - 0.5)*0.18);
    float ember = step(0.965 - 0.07*uHeat, h13(cell*0.77 + 3.0));
    float hot = max(vein, ember*0.7);
    col += mix(vec3(0.62, 0.09, 0.015), vec3(1.0, 0.56, 0.16), hot) * uHeat * (0.035 + n2*n2*0.09 + hot*1.7) * emShape * mix(0.45, 1.0, ao)
         * (0.55 + 0.9*vh*vh) * (1.0 - (1.0 - (1.0-lineV.x)*(1.0-lineV.y)) * 0.65);
  }
  // 护盾展开亮波在舰壳上的反光
  if (uShieldAmt > 0.0) {
    float zz = (uOrigin.z + vGrid.z);
    float band = exp(-pow((zz - uShield.w)/26.0, 2.0));
    col += uShield.rgb * uShieldAmt * (band * (0.20 + 0.5*edge + 0.3*rim) + 0.035*rim + 0.012) * (0.35 + albedo);
  }
  // 舱内雾气层次
  if (uFog.a > 0.0) {
    float fg = 1.0 - exp(-max(dist - 20.0, 0.0) * uFog.a);
    col = mix(col, uFog.rgb, fg);
  }
  if (uHolo > 0.0) {
    ivec2 px = ivec2(gl_FragCoord.xy);
    float dz = texelFetch(uDepth, px, 0).r;
    if (gl_FragCoord.z > dz + 1e-6) discard;
    float fres = 0.35 + 0.65*pow(1.0 - abs(dot(N,V)), 1.5);
    float grid = 0.55 + 0.9 * (1.0 - (1.0-lineV.x)*(1.0-lineV.y)) * detail;
    float scan = 0.8 + 0.2*sin(vWorld.y*5.0 - uTime*9.0);
    outColor = vec4(em * k * uHolo * grid * scan * (0.3 + 0.5*fres), 0.0);
    return;
  }
  outColor = vec4(col, 1.0);
}`;

// ── 全屏三角 ──────────────────────────────────────────
export const FULL_VS = HEAD + `
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  vUv = p;
  gl_Position = vec4(p*2.0-1.0, 0.0, 1.0);
}`;

// 星云立方体贴图生成
export const NEBULA_FS = HEAD + NOISE + `
in vec2 vUv;
out vec4 o;
uniform int uFace;
float fbm6(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<7;i++){ s+=a*vn(p); p = p*2.02 + vec3(1.3,7.1,3.7); a*=0.52; } return s; }
float ridge(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<6;i++){ float n = 1.0 - abs(vn(p)*2.0-1.0); s += a*n*n; p = p*2.1 + 3.1; a*=0.5; } return s; }
void main(){
  vec2 uv = vUv*2.0-1.0;
  vec3 d;
  if(uFace==0) d=vec3(1,-uv.y,-uv.x); else if(uFace==1) d=vec3(-1,-uv.y,uv.x);
  else if(uFace==2) d=vec3(uv.x,1,uv.y); else if(uFace==3) d=vec3(uv.x,-1,-uv.y);
  else if(uFace==4) d=vec3(uv.x,-uv.y,1); else d=vec3(-uv.x,-uv.y,-1);
  d = normalize(d);
  // 深空底色
  vec3 col = mix(vec3(0.0045,0.0065,0.016), vec3(0.010,0.008,0.024), smoothstep(-0.5,0.8,d.y));
  vec3 q = d*2.2;
  vec3 w = vec3(fbm6(q + 11.0), fbm6(q + 23.0), fbm6(q + 37.0)) - 0.5;
  // 主星云带：沿倾斜大圆
  vec3 bandN = normalize(vec3(0.25, 0.92, -0.30));
  float band = exp(-pow((dot(d, bandN) + w.x*0.55 - 0.08)*3.0, 2.0));
  float n1 = fbm6(q*1.5 + w*2.6);
  float cloud = smoothstep(0.42, 0.80, n1) * band;
  float fil = pow(ridge(q*2.4 + w*3.0), 3.0) * band;
  vec3 teal = vec3(0.018, 0.120, 0.150), violet = vec3(0.090, 0.030, 0.140), rose = vec3(0.190, 0.052, 0.072), gold = vec3(0.30, 0.15, 0.055);
  float hueA = smoothstep(0.35, 0.65, fbm6(q*0.8 + 5.0));
  vec3 base = mix(teal, violet, hueA);
  base = mix(base, rose, smoothstep(0.55, 0.75, fbm6(q*1.1 + 41.0)));
  col += base * cloud * 1.35;
  col += gold * fil * smoothstep(0.45, 0.7, n1) * 0.55;
  // 尘埃暗带
  float dust = smoothstep(0.50, 0.72, fbm6(q*2.8 + w*3.4 + 19.0));
  col *= 1.0 - dust * band * 0.78;
  // 远处第二团
  vec3 c2 = normalize(vec3(-0.75, 0.25, -0.6));
  float g2 = exp(-pow(distance(d, c2)*1.9, 2.0));
  col += vec3(0.02,0.075,0.14) * g2 * smoothstep(0.35, 0.8, fbm6(q*3.0 + w*2.0)) * 1.3;
  vec3 c3 = normalize(vec3(0.55, -0.15, 0.82));
  float g3 = exp(-pow(distance(d, c3)*2.3, 2.0));
  col += vec3(0.11,0.055,0.04) * g3 * smoothstep(0.3, 0.85, fbm6(q*2.6 - w*2.0 + 3.0));
  // 微星尘
  float st = h13(floor(d*620.0));
  col += vec3(0.55,0.65,0.8) * step(0.9982, st) * (0.05 + 0.3*h13(floor(d*620.0)+3.0)) * (0.5 + band);
  o = vec4(col, 1.0);
}`;

export const SKY_FS = HEAD + NOISE + `
in vec2 vUv;
out vec4 o;
uniform samplerCube uNeb;
uniform mat4 uInvVP;
uniform vec3 uSunDir;
uniform vec3 uPlanetDir;
uniform float uPlanetAng;
uniform float uTime;
uniform float uSkyGain;
void main(){
  vec4 far = uInvVP * vec4(vUv*2.0-1.0, 1.0, 1.0);
  vec3 d = normalize(far.xyz/far.w);
  vec3 col = texture(uNeb, d).rgb * uSkyGain;
  // 恒星
  float cs = dot(d, uSunDir);
  col += vec3(1.0,0.86,0.66) * (smoothstep(0.99985, 0.99994, cs)*14.0 + pow(max(cs,0.0), 900.0)*1.4 + pow(max(cs,0.0), 40.0)*0.12);
  // 气态巨行星弧面
  vec3 P = normalize(uPlanetDir);
  float R = sin(uPlanetAng);
  float b = dot(d, P);
  vec3 ringN = normalize(vec3(0.34, 0.90, 0.26));
  float disc = b*b - (1.0 - R*R);
  float tP = 1e9;
  vec3 planetCol = vec3(0.0); float cover = 0.0;
  float aaA = fwidth(b) * 1.5;
  float limb = sqrt(max(1.0 - R*R, 0.0));
  float inside = smoothstep(limb - aaA, limb + aaA, b);
  if (inside > 0.0) {
    float t = b - sqrt(max(disc, 0.0));
    tP = t;
    vec3 n = normalize(d*t - P);
    float lat = dot(n, ringN);
    vec3 pn = n*3.0;
    float warp = fbm3(pn*2.0 + vec3(uTime*0.004,0,0));
    float bands = fbm3(vec3(lat*13.0 + warp*2.4, warp*1.5, 0.5));
    float fine = fbm3(vec3(lat*46.0 + warp*5.0, n.x*4.0, n.z*4.0));
    vec3 c1 = vec3(0.16,0.10,0.085), c2 = vec3(0.36,0.27,0.20), c3 = vec3(0.075,0.11,0.16);
    vec3 surf = mix(c1, c2, smoothstep(0.30, 0.62, bands));
    surf = mix(surf, c3, smoothstep(0.52, 0.70, fbm3(vec3(lat*6.0 + warp, 2.0, 1.0))));
    surf *= 0.75 + 0.5*fine;
    float nl = dot(n, uSunDir);
    float day = smoothstep(-0.12, 0.55, nl);
    planetCol = surf * (day*0.82 + 0.008);
    // 大气边缘
    float mu = max(dot(-d, n), 0.0);
    planetCol += vec3(0.11,0.30,0.55) * pow(1.0-mu, 3.0) * (smoothstep(-0.25,0.4,nl)*0.9 + 0.03);
    cover = inside;
  }
  col = mix(col, planetCol, cover);
  // 大气辉光外圈
  float ang = acos(clamp(b, -1.0, 1.0));
  float gl = exp(-max(ang - uPlanetAng, 0.0) * 42.0) * (1.0 - cover);
  vec3 nedge = normalize(d - P*b);
  col += vec3(0.05,0.17,0.34) * gl * smoothstep(-0.5, 0.6, dot(nedge, uSunDir)) * 0.8;
  // 行星环
  float denom = dot(d, ringN);
  if (abs(denom) > 1e-4) {
    float t = dot(P, ringN) / denom;
    if (t > 0.0 && !(cover > 0.5 && t > tP)) {
      vec3 q = d*t - P;
      float rr = length(q) / R;
      if (rr > 1.35 && rr < 2.25) {
        float dens = smoothstep(1.35,1.45,rr)*smoothstep(2.25,2.05,rr);
        dens *= 0.35 + 0.65*fbm3(vec3(rr*38.0, 0.3, 0.7));
        dens *= 1.0 - 0.8*smoothstep(0.03,0.0,abs(rr-1.86));
        // 行星投影
        float s = dot(q, uSunDir); float perp = length(q - uSunDir*s);
        float lit = (s < 0.0 && perp < R) ? 0.08 : 1.0;
        vec3 rc = vec3(0.21,0.18,0.15) * lit;
        col = mix(col, rc, dens*0.62);
      }
    }
  }
  o = vec4(col, 1.0);
}`;

export const STAR_VS = HEAD + `
layout(location=0) in vec4 aDir;   // xyz, 亮度
layout(location=1) in vec4 aCol;   // rgb, 尺寸
uniform mat4 uVPRot;
uniform float uScale;
uniform float uTime;
uniform vec3 uPlanetDir; uniform float uPlanetAng;
out vec3 vC;
void main(){
  vec4 p = uVPRot * vec4(aDir.xyz, 1.0);
  gl_Position = p.xyww;
  float tw = 0.88 + 0.12*sin(uTime*2.3 + aDir.w*37.0 + aDir.x*91.0);
  vC = aCol.rgb * aDir.w * tw;
  if (dot(normalize(aDir.xyz), normalize(uPlanetDir)) > cos(uPlanetAng)) vC = vec3(0.0);
  gl_PointSize = max(1.0, aCol.a * uScale);
}`;
export const STAR_FS = HEAD + `
in vec3 vC;
out vec4 o;
void main(){
  vec2 q = gl_PointCoord*2.0-1.0;
  float d = dot(q,q);
  float a = exp(-d*3.0);
  o = vec4(vC*a, 0.0);
}`;

// ── 胶囊辉光（光束 / 弹丸 / 曳光 / 流星线）──────────────
export const CAPSULE_VS = HEAD + `
layout(location=0) in vec4 iA;     // 起点, 核半径
layout(location=1) in vec4 iB;     // 终点, 晕半径
layout(location=2) in vec4 iC;     // 颜色, 核强度
layout(location=3) in vec4 iD;     // 晕强度, 噪声量, 种子, 尾部衰减
uniform mat4 uView, uProj;
out vec3 vPos;
flat out vec3 vA;
flat out vec3 vB;
flat out vec4 vC;
flat out vec4 vD;
flat out vec2 vR;
void main(){
  vec3 a = (uView * vec4(iA.xyz,1.0)).xyz;
  vec3 b = (uView * vec4(iB.xyz,1.0)).xyz;
  // 裁剪到近平面前方
  float nz = -0.6;
  if (a.z > nz && b.z > nz) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  vec3 ca = a, cb = b;
  if (ca.z > nz) ca = mix(cb, ca, (nz - cb.z)/(ca.z - cb.z));
  if (cb.z > nz) cb = mix(ca, cb, (nz - ca.z)/(cb.z - ca.z));
  float R = max(iB.w*3.2, iA.w*3.0);
  int id = gl_VertexID & 3;
  float along = (id==0||id==1) ? 0.0 : 1.0;
  float side = (id==0||id==2) ? -1.0 : 1.0;
  vec3 axis = cb - ca; float L = length(axis); axis = L > 1e-4 ? axis/L : vec3(1,0,0);
  vec3 mid = mix(ca, cb, along);
  vec3 toCam = normalize(-mid);
  vec3 s = cross(axis, toCam);
  float sl = length(s);
  s = sl > 1e-3 ? s/sl : vec3(1,0,0);
  vec3 ext = axis * (along==0.0 ? -R : R);
  // 近似端视时加大覆盖
  float endOn = 1.0 - clamp(sl*2.0, 0.0, 1.0);
  vec3 up2 = cross(toCam, s);
  vec3 p = mid + ext * (1.0 - endOn) + s*side*R*(1.0+endOn) + up2 * (along*2.0-1.0) * R * endOn;
  p += toCam * min(R*0.6, max(0.0, -p.z - 1.0));
  vPos = p; vA = ca; vB = cb; vC = iC; vD = iD; vR = vec2(iA.w, iB.w);
  gl_Position = uProj * vec4(p,1.0);
}`;

export const CAPSULE_FS = HEAD + NOISE + `
in vec3 vPos;
flat in vec3 vA;
flat in vec3 vB;
flat in vec4 vC;
flat in vec4 vD;
flat in vec2 vR;
out vec4 o;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
uniform float uTime;
float sceneDist(vec3 rd){
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  float vz = 2.0*n*f/(f+n - (z*2.0-1.0)*(f-n));
  return vz / max(-rd.z, 1e-3);
}
void main(){
  vec3 rd = normalize(vPos);
  vec3 u = vB - vA; float L2 = dot(u,u);
  // 射线与线段最近点
  vec3 w0 = -vA;
  float b = dot(rd, u), d = dot(rd, w0), e = dot(u, w0);
  float den = L2 - b*b;
  float s = den > 1e-4 ? clamp((e - b*d)/den, 0.0, 1.0) : 0.0;
  vec3 q = vA + u*s;
  float t = max(dot(q, rd), 0.0);
  float dist = length(rd*t - q);
  float sd = sceneDist(rd);
  float soft = max(vR.y*1.2, 1.0);
  float vis = clamp((sd - t)/soft + 0.6, 0.0, 1.0);
  if (vis <= 0.0) discard;
  float rc = vR.x, rg = vR.y;
  float along = s * sqrt(L2);
  float noise = 1.0, noiseCore = 1.0;
  if (vD.y > 0.0) {
    float n1 = vn(vec3(along*0.045 - uTime*22.0, vD.z, uTime*3.0));
    float n2 = vn(vec3(along*0.17 - uTime*46.0, vD.z+5.0, 1.0));
    noise = 1.0 + vD.y*((n1-0.5)*1.6 + (n2-0.5)*0.9);
    noiseCore = 1.0 + vD.y*(n2-0.5)*0.5;
  }
  float taper = mix(1.0, s*s*(3.0-2.0*s), vD.w);
  float core = exp(-pow(dist/max(rc*noiseCore,1e-3), 4.0));
  float glow = exp(-pow(dist/max(rg*noise,1e-3), 1.35)*2.2);
  float ends = 1.0;
  vec3 col = vC.rgb * glow * vD.x * noise + mix(vC.rgb, vec3(1.0), 0.72) * core * vC.a;
  o = vec4(col * taper * vis * ends, 0.0);
}`;

// ── 广告牌精灵（闪光 / 环 / 火球 / 尘烟）────────────────
export const SPRITE_VS = HEAD + `
layout(location=0) in vec4 iP;   // 中心, 尺寸
layout(location=1) in vec4 iC;   // rgb, alpha
layout(location=2) in vec4 iD;   // 类型, 种子, 年龄, 旋转
uniform mat4 uView, uProj;
out vec2 vQ;
out vec3 vPos;
flat out vec4 vC;
flat out vec4 vD;
flat out float vS;
void main(){
  vec3 c = (uView*vec4(iP.xyz,1.0)).xyz;
  int id = gl_VertexID & 3;
  vec2 q = vec2((id==1||id==3)?1.0:-1.0, (id>=2)?1.0:-1.0);
  float cr = cos(iD.w), sr = sin(iD.w);
  vec2 rq = vec2(cr*q.x - sr*q.y, sr*q.x + cr*q.y);
  // 略向相机提前，避免与表面相交时被截断
  float len = max(length(c), 1.0);
  float pull = min(iP.w*0.5, max(0.0, len - 3.0)*0.5);
  float k = (len - pull)/len;
  vec3 p = (c + vec3(rq*iP.w, 0.0))*k;
  vQ = q; vPos = p; vC = iC; vD = iD; vS = iP.w;
  gl_Position = uProj*vec4(p,1.0);
}`;

export const SPRITE_FS = HEAD + NOISE + `
in vec2 vQ;
in vec3 vPos;
flat in vec4 vC;
flat in vec4 vD;
flat in float vS;
out vec4 o;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
uniform float uTime;
void main(){
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  float vz = 2.0*n*f/(f+n - (z*2.0-1.0)*(f-n));
  float soft = clamp((vz - (-vPos.z))/max(vS*0.45, 1.0) + 0.35, 0.0, 1.0);
  if (soft <= 0.0) discard;
  int type = int(vD.x + 0.5);
  float r = length(vQ);
  float age = vD.z, seed = vD.y;
  vec3 col = vec3(0.0); float alpha = 0.0;
  if (type == 0) {            // 柔光球
    float a = exp(-r*r*5.0)*0.75 + exp(-r*r*40.0);
    col = vC.rgb*a*max(0.0, 1.0 - r);
    col += vec3(1.0)*exp(-r*r*70.0)*dot(vC.rgb, vec3(0.3));
  } else if (type == 1) {     // 星芒闪光
    float core = exp(-r*r*18.0);
    float a = atan(vQ.y, vQ.x);
    float spikes = pow(abs(cos(a*2.0 + seed)), 40.0)*exp(-r*3.2) + pow(abs(cos(a*3.0 + seed*2.3)), 70.0)*exp(-r*4.5)*0.6;
    col = vC.rgb*(core*1.4 + spikes + exp(-r*r*4.0)*0.25)*max(0.0, 1.0-r) + vec3(1.0)*exp(-r*r*60.0)*1.5*dot(vC.rgb, vec3(0.25));
  } else if (type == 2) {     // 冲击环
    float w = 0.04 + age*0.05;
    float ring = exp(-pow((r - 0.82)/w, 2.0));
    float nn = 0.6 + 0.8*vn(vec3(vQ*7.0, seed));
    col = vC.rgb*ring*nn + vC.rgb*exp(-pow((r-0.7)/0.18,2.0))*0.18;
  } else if (type == 3) {     // 火球（伪体积）
    float zz = sqrt(max(0.0, 1.0 - r*r));
    vec3 p = vec3(vQ*(1.6 - zz*0.3), zz);
    float nz = fbm3(p*2.6 + vec3(seed*7.0, seed*3.0 - age*1.5, age*2.0));
    float nz2 = fbm3(p*6.0 + vec3(seed, -age*4.0, 3.0));
    float body = smoothstep(1.0, 0.25, r + (0.55 - nz)*1.25);
    float temp = clamp(body*(1.25 - age*1.15) + (nz2-0.5)*0.9, 0.0, 1.0);
    vec3 hot = mix(vec3(0.55,0.06,0.01), vec3(1.0,0.42,0.07), smoothstep(0.05,0.45,temp));
    hot = mix(hot, vec3(1.0,0.88,0.6), smoothstep(0.45,0.8,temp));
    hot = mix(hot, vec3(0.85,1.0,1.0), smoothstep(0.8,1.0,temp));
    float fade = 1.0 - smoothstep(0.45, 1.0, age);
    col = vC.rgb*hot*body*(0.2 + temp*temp*3.6)*fade;
    float smoke = body*smoothstep(0.2, 0.75, age)*fade*0.55;
    alpha = smoke*(0.5+nz2);
  } else {                    // 尘烟（预乘遮挡）
    float nz = fbm3(vec3(vQ*2.2 + seed*9.0, seed + age*0.8));
    float body = smoothstep(1.0, 0.1, r + (0.5-nz)*1.4);
    alpha = clamp(body*vC.a, 0.0, 0.92);
    float lit = clamp(0.55 + dot(vQ, vec2(0.6,0.55))*0.55 + (nz-0.5), 0.0, 1.2);
    col = vC.rgb*lit*alpha;
  }
  if (type != 4) col *= vC.a;
  o = vec4(col*soft, alpha*soft);
}`;

// ── 引擎尾焰（包围盒内步进）─────────────────────────────
export const PLUME_VS = HEAD + `
layout(location=0) in vec3 aPos;    // 单位立方 [-1,1]
layout(location=1) in vec4 iP;      // 喷口, 半径
layout(location=2) in vec4 iQ;      // 长度, 强度, 种子, 增压
uniform mat4 uViewProj;
out vec3 vW;
flat out vec4 vP;
flat out vec4 vQ;
void main(){
  float r = iP.w*2.5;
  float L = iQ.x;
  vec3 mn = iP.xyz + vec3(-r, -r, -L);
  vec3 mx = iP.xyz + vec3( r,  r, iP.w*0.6);
  vec3 w = mix(mn, mx, aPos*0.5+0.5);
  vW = w; vP = iP; vQ = iQ;
  gl_Position = uViewProj*vec4(w,1.0);
}`;
export const PLUME_FS = HEAD + NOISE + `
in vec3 vW;
flat in vec4 vP;
flat in vec4 vQ;
out vec4 o;
uniform vec3 uCam;
uniform vec3 uCamFwd;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
uniform float uTime;
void main(){
  vec3 rd = normalize(vW - uCam);
  float r = vP.w*2.5, L = vQ.x;
  vec3 mn = vP.xyz + vec3(-r,-r,-L), mx = vP.xyz + vec3(r,r,vP.w*0.6);
  vec3 inv = 1.0/rd;
  vec3 t0 = (mn - uCam)*inv, t1 = (mx - uCam)*inv;
  vec3 tmin = min(t0,t1), tmax = max(t0,t1);
  float a = max(max(tmin.x, max(tmin.y, tmin.z)), 0.0);
  float b = min(tmax.x, min(tmax.y, tmax.z));
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  float vz = 2.0*n*f/(f+n - (z*2.0-1.0)*(f-n));
  float sd = vz / max(dot(rd, uCamFwd), 1e-3);
  b = min(b, sd);
  if (b <= a) discard;
  const int N = 22;
  float dt = (b - a)/float(N);
  float jit = h12(gl_FragCoord.xy);
  vec3 acc = vec3(0.0);
  float boost = vQ.w;
  for (int i = 0; i < N; i++) {
    vec3 p = uCam + rd*(a + dt*(float(i) + jit));
    float s = (vP.z - p.z)/L;           // 0 = 喷口, 1 = 尾端
    if (s < -0.02 || s > 1.0) continue;
    s = max(s, 0.0);
    vec2 q = p.xy - vP.xy;
    float rad = length(q)/vP.w;
    float wob = vn(vec3(q*0.11, (p.z)*0.035 + uTime*(5.0+boost*4.0) + vQ.z));
    float fil = vn(vec3(q*0.34 + vQ.z, p.z*0.02 + uTime*9.0));
    float wc = 0.62 - 0.30*s;
    float core = exp(-pow(rad/wc, 4.0)) * exp(-s*5.0);
    float body = exp(-pow(rad/(0.82 + s*0.55 + (wob-0.5)*0.5), 2.0)*1.7) * pow(1.0 - s, 1.7) * (0.45 + 1.1*wob);
    float halo = exp(-pow(rad/(1.5 + s*0.9), 2.0)) * (1.0 - s)*(1.0 - s) * 0.12;
    float streak = smoothstep(0.62, 0.92, fil) * exp(-pow((rad - 0.9 - s*0.9)/0.45, 2.0)) * (1.0-s) * 0.55;
    float diamonds = 1.0 + 0.55*boost*max(0.0, sin(s*34.0 - uTime*21.0))*exp(-s*3.5);
    vec3 cCore = vec3(0.86, 1.0, 1.0), cBody = mix(vec3(0.10,0.72,0.95), vec3(0.09,0.22,0.85), smoothstep(0.1,0.75,s));
    // 喷口处留出通透段，层叠口沿与深内腔不被尾焰盖白
    float mouth = mix(0.16, 1.0, smoothstep(0.1, 2.4, (vP.z - p.z)/vP.w));
    acc += (cCore*core*3.2 + cBody*(body*1.25 + halo + streak)) * diamonds * mouth * dt;
  }
  // 沿轴线方向观察时路径很长：软压缩保持颜色层次
  vec3 c = acc * vQ.y / vP.w * 0.34;
  vec3 cap = vec3(1.6, 3.0, 4.2) * (1.0+boost*0.25);
  c = cap * (1.0 - exp(-c / cap));
  o = vec4(c, 0.0);
}`;

// ── 能量护盾 ──────────────────────────────────────────
export const SHIELD_VS = HEAD + `
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj, uModel;
uniform vec3 uRadii, uCenter;
uniform float uScale;
out vec3 vL;
out vec3 vW;
out vec3 vN;
void main(){
  vec3 d = normalize(aPos);
  // 超椭球：贴合长舰体
  vec3 a = abs(d);
  float p = 2.6;
  float k = pow(pow(a.x,p) + pow(a.y,p) + pow(a.z,2.0)*1.0, 1.0/p);
  vec3 s = d / max(k, 1e-3);
  float taper = 1.0 - 0.22*smoothstep(0.1, 1.0, s.z) - 0.06*smoothstep(0.3,1.0,-s.z);
  vec3 lp = vec3(s.x*uRadii.x*taper, s.y*uRadii.y*taper, s.z*uRadii.z) * uScale;
  vL = vec3(s.x, s.y, s.z);
  vec3 n = vec3(s.x/uRadii.x, s.y/uRadii.y, s.z/uRadii.z);
  vN = normalize(mat3(uModel)*n);
  vec4 w = uModel*vec4(lp + uCenter, 1.0);
  vW = w.xyz;
  gl_Position = uViewProj*w;
}`;
export const SHIELD_FS = HEAD + NOISE + `
in vec3 vL;
in vec3 vW;
in vec3 vN;
out vec4 o;
uniform vec3 uCam;
uniform vec3 uTint;
uniform float uProg;    // 展开进度 0..1
uniform float uAlpha;   // 整体强度
uniform float uThin;    // 变薄
uniform float uTime, uSeed;
uniform vec3 uRadii;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
void main(){
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  float vz = 2.0*n*f/(f+n - (z*2.0-1.0)*(f-n));
  float fz = 2.0*n*f/(f+n - (gl_FragCoord.z*2.0-1.0)*(f-n));
  if (fz > vz + 1.5) discard;
  float inter = 1.0 - clamp((vz - fz)/14.0, 0.0, 1.0);
  vec3 V = normalize(uCam - vW);
  vec3 N = normalize(vN);
  float ndv = abs(dot(N, V));
  float fres = pow(1.0 - ndv, 2.6);
  float ang = atan(vL.x, vL.y);                 // 绕舰轴
  float zc = vL.z;                               // -1 艉, 1 艏
  // 分锋母题：阶梯状人字双刃线（两道细线夹一条能量间隙），沿艏向排列
  float aa = abs(ang)/3.14159;
  float aaq = (floor(aa*16.0) + 0.5)/16.0;               // 阶梯化
  float zs = zc*uRadii.z/58.0;
  float u1 = zs + aaq*3.0 - uTime*0.35;
  float g1 = abs(fract(u1) - 0.5);
  float fw1 = fwidth(zs)*1.2 + 0.010;
  float chev = 1.0 - smoothstep(0.012, 0.012 + fw1, abs(g1 - 0.075));
  chev += (1.0 - smoothstep(0.02, 0.06, g1)) * 0.22;
  float u2 = ang/3.14159*9.0;
  float g2 = abs(fract(u2) - 0.5);
  float fw2 = fwidth(u2)*1.2 + 0.01;
  float longi = (1.0 - smoothstep(0.008, 0.008 + fw2, g2)) * step(0.35, fract(zc*uRadii.z/116.0 + floor(u2)*0.37));
  float flow = fbm3(vec3(vL.x*3.0, vL.y*3.0, zc*uRadii.z*0.018 + uTime*0.7 + uSeed));
  float cells = smoothstep(0.55, 0.75, fbm3(vec3(ang*2.2, zc*uRadii.z*0.03 - uTime*0.5, uSeed)));
  // 展开：细弧线先行，亮波由艏向艉扫过
  float front = 1.0 - uProg*2.7 + 0.15*sin(ang*3.0)*0.2;   // 波前 zc
  float reached = smoothstep(front - 0.02, front + 0.06, zc);
  float wave = exp(-pow((zc - front)/0.045, 2.0)) * step(uProg, 0.999);
  float fill = smoothstep(0.30, 0.85, uProg);
  // 稳定后的周期波纹
  float rip = exp(-pow((fract(-zc*0.5 - uTime*0.23 + uSeed) - 0.5)/0.025, 2.0));
  float thinMask = mix(1.0, smoothstep(uThin - 0.15, uThin + 0.15, flow*1.25), step(0.001, uThin));
  float lines = (chev*0.55 + longi*0.28) * (0.35 + 0.9*flow);
  float surf = (0.005 + cells*0.022*flow) * fill + fres*(0.20 + 0.20*flow) * max(fill, 0.25);
  // 展开时波前附近的细碎光片
  vec3 cid = floor(vL*uRadii/5.0);
  float shard = step(0.83, h13(cid + floor(uTime*9.0 + h13(cid)*7.0))) * exp(-pow((zc - front)/0.16, 2.0)) * step(uProg, 0.999) * (1.0 - 0.5*uProg);
  // 变薄时沿溶解边界留下细亮纹
  float rim = (1.0 - smoothstep(0.0, 0.035, abs(flow*1.25 - uThin - 0.10))) * step(0.001, uThin) * step(uThin, 0.98);
  float I = lines*(0.12 + 0.42*fres + wave*1.6) * reached + surf*reached*0.85 + wave*(0.18 + 0.6*fres) + rip*0.07*fill*reached*(0.3+fres) + inter*0.12*fill*reached + shard*0.55;
  vec3 col = mix(uTint, vec3(0.75, 1.0, 1.0), clamp(wave + rip*0.4 + fres*0.25, 0.0, 1.0)) * I;
  float face = gl_FrontFacing ? 1.0 : 0.30;
  o = vec4(col * uAlpha * face * thinMask + mix(uTint, vec3(0.75,1.0,1.0), 0.35) * rim * uAlpha * face * (0.05 + 0.14*fres), 0.0);
}`;

// ── 导弹尾迹带 ────────────────────────────────────────
export const RIBBON_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aUV;    // across(-1..1), age, along, seed
uniform mat4 uViewProj, uView;
out vec4 vUV;
out vec3 vView;
void main(){
  vUV = aUV;
  vView = (uView*vec4(aPos,1.0)).xyz;
  gl_Position = uViewProj*vec4(aPos,1.0);
}`;
export const RIBBON_FS = HEAD + NOISE + `
in vec4 vUV;
in vec3 vView;
out vec4 o;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
uniform float uTime;
void main(){
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  float vz = 2.0*n*f/(f+n - (z*2.0-1.0)*(f-n));
  float soft = clamp((vz + vView.z)/6.0 + 0.2, 0.0, 1.0);
  if (soft <= 0.0) discard;
  float across = vUV.x, age = vUV.y, along = vUV.z, seed = vUV.w;
  float nz = fbm3(vec3(along*0.05 + seed*13.0, across*1.3, age*0.9));
  float body = smoothstep(1.0, 0.05, abs(across) + (0.52 - nz)*1.5*clamp(age*1.4,0.0,1.0));
  float fade = smoothstep(4.4, 0.6, age);
  // 灼热近端 -> 冷烟
  vec3 hot = mix(vec3(1.0,0.82,0.55), vec3(1.0,0.34,0.06), smoothstep(0.0,0.18,age)) * exp(-age*7.0)*3.4;
  float core = exp(-across*across*9.0);
  vec3 smoke = mix(vec3(0.30,0.27,0.27), vec3(0.15,0.17,0.22), smoothstep(0.2,2.4,age));
  float alpha = body*fade*mix(0.74, 0.48, clamp(age,0.0,1.0))*smoothstep(0.0,0.03,age);
  alpha *= 0.55 + 0.9*nz;
  alpha = clamp(alpha, 0.0, 0.9);
  vec3 col = smoke*alpha*(0.8 + 0.6*nz) + hot*(core + body*0.25)*fade;
  o = vec4(col*soft, alpha*soft);
}`;

// ── 体素碎块（实例化立方体）──────────────────────────────
export const DEBRIS_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iP;   // 起点, 出生时刻
layout(location=3) in vec4 iV;   // 速度, 尺寸
layout(location=4) in vec4 iR;   // 旋转轴, 角速度
layout(location=5) in vec4 iM;   // 材质, 寿命, 热度, 阻尼
uniform mat4 uViewProj;
uniform vec3 uOffset;
uniform float uTime;
out vec3 vW;
out vec3 vN;
out vec3 vL;
flat out int vMat;
out float vHeat;
mat3 rot(vec3 a, float t){ float c = cos(t), s = sin(t), ic = 1.0-c;
  return mat3(c + a.x*a.x*ic, a.y*a.x*ic + a.z*s, a.z*a.x*ic - a.y*s,
              a.x*a.y*ic - a.z*s, c + a.y*a.y*ic, a.z*a.y*ic + a.x*s,
              a.x*a.z*ic + a.y*s, a.y*a.z*ic - a.x*s, c + a.z*a.z*ic); }
void main(){
  float age = uTime - iP.w;
  if (age < 0.0 || age > iM.y) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  float k = max(iM.w, 0.001);
  vec3 p = iP.xyz + iV.xyz * ((1.0 - exp(-k*age))/k*0.55 + age*0.45) + uOffset;
  mat3 R = rot(normalize(iR.xyz), iR.w*age + iR.w*3.0);
  float s = iV.w * (1.0 - smoothstep(0.85, 1.0, age/iM.y));
  vec3 w = p + R*(aPos*s);
  vW = w; vN = R*aNrm; vL = aPos + 0.5;
  vMat = int(iM.x + 0.5);
  vHeat = iM.z * exp(-age*1.1);
  gl_Position = uViewProj*vec4(w,1.0);
}`;
export const DEBRIS_FS = HEAD + `
in vec3 vW;
in vec3 vN;
in vec3 vL;
flat in int vMat;
in float vHeat;
out vec4 o;
uniform vec4 uAlb[32];
uniform vec4 uEm[32];
uniform vec3 uCam, uSunDir, uSunColor, uFillDir, uFillColor, uAmbSky, uAmbGround;
uniform int uNumLights;
uniform vec4 uLightP[16];
uniform vec3 uLightC[16];
void main(){
  vec3 N = normalize(vN);
  vec3 alb = uAlb[vMat].rgb;
  vec3 col = alb*(uSunColor*max(dot(N,uSunDir),0.0) + uFillColor*max(dot(N,uFillDir),0.0) + mix(uAmbGround,uAmbSky,N.y*0.5+0.5));
  for (int i=0;i<16;i++){ if(i>=uNumLights) break;
    vec3 L = uLightP[i].xyz - vW; float r = uLightP[i].w; float d2 = dot(L,L); if (d2>r*r) continue;
    float fall = clamp(1.0-d2/(r*r),0.0,1.0); fall = fall*fall/(1.0+d2/(r*r)*10.0);
    col += alb*uLightC[i]*fall*(max(dot(N,normalize(L)),0.0)+0.15);
  }
  vec3 q = abs(vL - 0.5);
  float e = step(0.41, max(min(q.x,q.y), max(min(q.y,q.z), min(q.x,q.z))));
  col *= 1.0 - e*0.25;
  col += uEm[vMat].rgb;
  col += mix(vec3(1.0,0.22,0.03), vec3(1.0,0.75,0.35), clamp(vHeat-0.6,0.0,1.0)) * vHeat * 2.2 * (0.7 + e);
  o = vec4(col, 1.0);
}`;

// ── 舱内体积光散射 ────────────────────────────────────
export const VOLUME_FS = HEAD + NOISE + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uDepth;
uniform mat4 uInvProj, uInvView;
uniform vec3 uCam;
uniform vec2 uNearFar;
uniform int uCount;
uniform vec4 uP[24];   // 位置, 半径
uniform vec3 uC[24];
void main(){
  ivec2 px = ivec2(vUv * vec2(textureSize(uDepth,0)));
  float z = texelFetch(uDepth, px, 0).r;
  vec4 vp = uInvProj * vec4(vUv*2.0-1.0, z*2.0-1.0, 1.0);
  vp.xyz /= vp.w;
  vec3 wp = (uInvView*vec4(vp.xyz,1.0)).xyz;
  vec3 rd = wp - uCam; float tmax = length(rd); rd /= tmax;
  if (z >= 0.99999) tmax = 2000.0;
  vec3 acc = vec3(0.0);
  for (int i=0;i<24;i++){
    if (i >= uCount) break;
    vec3 q = uP[i].xyz - uCam;
    float tc = dot(q, rd);
    float h2 = max(dot(q,q) - tc*tc, 0.0);
    float R = uP[i].w;
    float h = sqrt(h2 + R*R*0.012);
    float integ = (atan((tmax - tc)/h) - atan(-tc/h))/h;
    float window = exp(-h2/(R*R));
    acc += uC[i] * integ * window * R * 0.18;
  }
  o = vec4(acc, 0.0);
}`;

// ── 后期 ─────────────────────────────────────────────
export const BLOOM_DOWN_FS = HEAD + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
vec3 S(vec2 d){ vec3 c = texture(uTex, vUv + d*uTexel).rgb; return max(c, vec3(0.0)); }
float W(vec3 c){ return 1.0/(1.0 + max(c.r, max(c.g,c.b))*0.6); }
void main(){
  vec3 a=S(vec2(-2,2)), b=S(vec2(0,2)), c=S(vec2(2,2)), d=S(vec2(-2,0)), e=S(vec2(0,0)), f=S(vec2(2,0)), g=S(vec2(-2,-2)), h=S(vec2(0,-2)), i=S(vec2(2,-2));
  vec3 j=S(vec2(-1,1)), k=S(vec2(1,1)), l=S(vec2(-1,-1)), m=S(vec2(1,-1));
  if (uFirst > 0.5) {
    vec3 g0=(j+k+l+m)*0.25, g1=(a+b+d+e)*0.25, g2=(b+c+e+f)*0.25, g3=(d+e+g+h)*0.25, g4=(e+f+h+i)*0.25;
    float w0=W(g0)*0.5, w1=W(g1)*0.125, w2=W(g2)*0.125, w3=W(g3)*0.125, w4=W(g4)*0.125;
    vec3 col = (g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);
    float br = max(col.r, max(col.g,col.b));
    float soft = clamp(br - 0.55, 0.0, 1.2); soft = soft*soft/2.4;
    col *= max(soft, br - 1.15)/max(br, 1e-4);
    o = vec4(col, 1.0);
  } else {
    vec3 col = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
    o = vec4(col, 1.0);
  }
}`;
export const BLOOM_UP_FS = HEAD + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uWeight;
void main(){
  vec3 s = texture(uTex, vUv).rgb*4.0;
  s += (texture(uTex, vUv+vec2(-1,0)*uTexel).rgb + texture(uTex, vUv+vec2(1,0)*uTexel).rgb + texture(uTex, vUv+vec2(0,-1)*uTexel).rgb + texture(uTex, vUv+vec2(0,1)*uTexel).rgb)*2.0;
  s += texture(uTex, vUv+vec2(-1,-1)*uTexel).rgb + texture(uTex, vUv+vec2(1,-1)*uTexel).rgb + texture(uTex, vUv+vec2(-1,1)*uTexel).rgb + texture(uTex, vUv+vec2(1,1)*uTexel).rgb;
  o = vec4(s/16.0*uWeight, 1.0);
}`;

export const COMPOSITE_FS = HEAD + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex, uBloom;
uniform float uExposure, uBloomK, uVignette, uFlare;
uniform vec3 uLift;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  vec3 b = texture(uBloom, vUv).rgb;
  c += b*uBloomK;
  c *= uExposure;
  // 保色相色调映射：按最大通道压缩，与逐通道结果混合，强光保留颜色过渡
  float mx = max(c.r, max(c.g, c.b));
  vec3 per = aces(c);
  vec3 hue = mx > 1e-5 ? c * (aces(vec3(mx)).r / mx) : c;
  float wht = smoothstep(2.0, 14.0, mx);
  vec3 m = mix(mix(per, hue, 0.55), vec3(1.0), wht*0.65);
  m = max(m, 0.0);
  // 轻微暗部偏冷
  m += uLift*(1.0 - smoothstep(0.0, 0.35, m));
  vec2 q = vUv - 0.5;
  m *= 1.0 - uVignette*smoothstep(0.35, 0.9, length(q*vec2(1.1,1.0)));
  m = pow(m, vec3(1.0/2.2));
  float dn = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  m += (dn - 0.5)/255.0;
  o = vec4(m, 1.0);
}`;
