'use strict';
/* WebGL2 渲染器：阴影（两级级联，背面投射）、HDR MSAA 主通道、体素着色、光效、护盾、后期（辉光 + ACES） */
SF.Renderer = function (canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 unavailable');
  const extCBF = gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const HDR = !!extCBF;
  const R = { gl, HDR, canvas };
  const NL = 16;

  /* ---------- 着色器工具 ---------- */
  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); console.error(log, '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); throw new Error('shader: ' + log); }
    return s;
  };
  const program = (vs, fs, name) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link ' + name + ': ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const nm = info.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, info.name); }
    return { p, u, name };
  };

  /* ---------- 体素着色 ---------- */
  const VOX_VS = `#version 300 es
layout(location=0) in vec4 aPos;
layout(location=1) in vec4 aUV;
layout(location=2) in vec4 aInfo;
layout(location=3) in vec4 aLight;
uniform mat4 uModel, uVP;
out vec3 vW; out vec3 vL; out vec3 vNw;
flat out int vAO; flat out int vEdge; flat out int vMat; flat out int vZone; flat out int vHot;
out vec4 vUV; out vec3 vLight; out float vHeat;
const vec3 NRM[6] = vec3[6](vec3(1.,0.,0.),vec3(-1.,0.,0.),vec3(0.,1.,0.),vec3(0.,-1.,0.),vec3(0.,0.,1.),vec3(0.,0.,-1.));
const vec3 TANU[6] = vec3[6](vec3(0.,1.,0.),vec3(0.,0.,1.),vec3(0.,0.,1.),vec3(1.,0.,0.),vec3(1.,0.,0.),vec3(0.,1.,0.));
const vec3 TANV[6] = vec3[6](vec3(0.,0.,1.),vec3(0.,1.,0.),vec3(1.,0.,0.),vec3(0.,0.,1.),vec3(0.,1.,0.),vec3(1.,0.,0.));
void main(){
  int ni = int(aInfo.x + 0.5);
  // 四边略向外扩，消除贪心合并产生的 T 形接缝漏光
  vec2 eo = vec2(aUV.x - aPos.w * 0.5, aUV.y - aUV.z * 0.5);
  eo = vec2(eo.x < 0.0 ? -0.012 : 0.012, eo.y < 0.0 ? -0.012 : 0.012);
  vec3 lp = aPos.xyz + TANU[ni] * eo.x + TANV[ni] * eo.y;
  vec4 w = uModel * vec4(lp, 1.0);
  vW = w.xyz; vL = lp;
  int info = int(aInfo.y + 0.5);
  vAO = info & 3; vZone = (info >> 2) & 3; vHot = (info >> 4) & 1;
  vEdge = int(aInfo.z + 0.5); vMat = int(aInfo.w + 0.5);
  vUV = vec4(aUV.x, aUV.y, aPos.w, aUV.z);
  vLight = aLight.xyz * (4.0 / 255.0);
  vHeat = aLight.w;
  vNw = normalize(mat3(uModel) * NRM[int(aInfo.x + 0.5)]);
  gl_Position = uVP * w;
}`;
  const VOX_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
in vec3 vW; in vec3 vL; in vec3 vNw;
flat in int vAO; flat in int vEdge; flat in int vMat; flat in int vZone; flat in int vHot;
in vec4 vUV; in vec3 vLight; in float vHeat;
uniform sampler2D uPal;
uniform sampler2DShadow uSh0; uniform sampler2DShadow uSh1;
uniform mat4 uShM0; uniform mat4 uShM1; uniform vec2 uShTex;
uniform vec3 uCam, uSunDir, uSunCol, uAmbTop, uAmbBot, uFillDir, uFillCol, uIntAmb;
uniform vec4 uLPos[${NL}]; uniform vec3 uLCol[${NL}]; uniform int uNL;
uniform float uGain[32]; uniform float uTime; uniform float uBaked;
uniform vec4 uHeatP; uniform float uAlpha;
out vec4 o;
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float pcf9(sampler2DShadow s, vec3 c, float tx){
  float r = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) r += texture(s, vec3(c.xy + vec2(float(x), float(y)) * tx, c.z));
  return r / 9.0;
}
float pcf4(sampler2DShadow s, vec3 c, float tx){
  float r = texture(s, vec3(c.xy + vec2(-0.5, -0.5) * tx, c.z)) + texture(s, vec3(c.xy + vec2(0.5, -0.5) * tx, c.z))
          + texture(s, vec3(c.xy + vec2(-0.5, 0.5) * tx, c.z)) + texture(s, vec3(c.xy + vec2(0.5, 0.5) * tx, c.z));
  return r * 0.25;
}
float sh1(vec3 p){
  vec4 s = uShM1 * vec4(p, 1.0); vec3 c = s.xyz * 0.5 + 0.5;
  if (c.x < 0.01 || c.x > 0.99 || c.y < 0.01 || c.y > 0.99 || c.z > 1.0 || c.z < 0.0) return 1.0;
  return pcf4(uSh1, vec3(c.xy, c.z - 0.0004), uShTex.y);
}
float shadow(vec3 P, vec3 N){
  vec3 p = P + N * 0.4;
  vec4 s = uShM0 * vec4(p, 1.0); vec3 c = s.xyz * 0.5 + 0.5;
  vec2 e = abs(c.xy - 0.5); float m = max(e.x, e.y);
  if (m < 0.49 && c.z < 1.0 && c.z > 0.0) {
    float a = pcf9(uSh0, vec3(c.xy, c.z - 0.00012), uShTex.x);
    if (m > 0.43) return mix(a, sh1(p), (m - 0.43) / 0.06);
    return a;
  }
  return sh1(p);
}
void main(){
  vec4 m0 = texelFetch(uPal, ivec2(vMat, 0), 0);
  vec4 m1 = texelFetch(uPal, ivec2(vMat, 1), 0);
  vec4 m2 = texelFetch(uPal, ivec2(vMat, 2), 0);
  vec3 albedo = pow(m0.rgb, vec3(2.2));
  float rough = m0.a, metal = m1.a;
  vec3 emis = m1.rgb * 6.0;
  int grp = int(m2.r * 255.0 / 8.0 + 0.5);
  int flow = int(m2.g * 255.0 / 85.0 + 0.5);
  vec3 N = normalize(vNw);
  vec3 V = normalize(uCam - vW);
  // 体素颗粒：逐格明度微差 + 格线（近看可辨同尺寸方块，远处淡出避免摩尔纹）
  vec3 q = vL - N * 0.5;
  float hsh = hash13(floor(q) + 0.5);
  albedo *= 0.925 + 0.15 * hsh;
  vec3 g = abs(fract(q) - 0.5) + abs(N) * 2.0;
  float gl = min(g.x, min(g.y, g.z));
  float fw = max(fwidth(q.x), max(fwidth(q.y), fwidth(q.z)));
  float line = (1.0 - smoothstep(0.0, 0.075, gl)) * (1.0 - smoothstep(0.10, 0.45, fw));
  albedo *= 1.0 - 0.24 * line;
  float ao = mix(0.36, 1.0, float(vAO) / 3.0);
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = ndl > 0.0 ? shadow(vW, N) : 0.0;
  vec3 sun = uSunCol * ndl * sh;
  vec3 amb = vZone == 1 ? uIntAmb : (mix(uAmbBot, uAmbTop, N.y * 0.5 + 0.5) + uFillCol * max(dot(N, uFillDir), 0.0));
  vec3 baked = vLight * uBaked;
  vec3 dyn = vec3(0.0);
  for (int i = 0; i < ${NL}; i++) {
    if (i >= uNL) break;
    vec4 lp = uLPos[i]; vec3 d = lp.xyz - vW; float d2 = dot(d, d);
    float att = max(0.0, 1.0 - d2 / (lp.w * lp.w)); att *= att;
    float nl = max(dot(N, d) * inversesqrt(d2 + 0.01), 0.0);
    dyn += uLCol[i] * att * (0.22 + 0.78 * nl);
  }
  vec3 diff = albedo * (sun * mix(1.0, ao, 0.55) + (amb + baked) * ao + dyn * mix(0.5, 1.0, ao));
  // 高光：主壳面宽柔反光，金属窄而锐
  vec3 H = normalize(uSunDir + V);
  float ndh = max(dot(N, H), 0.0);
  float shin = mix(110.0, 9.0, rough);
  float spec = pow(ndh, shin) * (shin + 8.0) * 0.0398;
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  float fres = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 4.0);
  vec3 Rr = reflect(-V, N);
  vec3 env = vZone == 1 ? amb * 2.0 : (uAmbTop * (0.6 + 0.8 * smoothstep(-0.3, 0.7, Rr.y)) + uSunCol * 0.06 * pow(max(dot(Rr, uSunDir), 0.0), 5.0));
  vec3 specC = F0 * (uSunCol * spec * ndl * sh + (amb * 0.5 + baked * 0.45 + dyn * 0.5) * (0.25 + shin * 0.03) + env * (1.0 - rough * 0.75) * (0.2 + 0.8 * fres));
  // 凸棱一线高光
  vec2 duv = vec2(min(vUV.x, vUV.z - vUV.x), min(vUV.y, vUV.w - vUV.y));
  float ed = 1e3;
  if ((vEdge & 1) != 0) ed = min(ed, duv.x); if ((vEdge & 2) != 0) ed = min(ed, duv.x);
  if ((vEdge & 4) != 0) ed = min(ed, duv.y); if ((vEdge & 8) != 0) ed = min(ed, duv.y);
  float el = (1.0 - smoothstep(0.0, 0.17, ed)) * (1.0 - smoothstep(0.08, 0.5, fw));
  vec3 edgeC = (sun * 1.5 + (amb + baked) * 0.45 + dyn * 0.5) * el * (0.35 + 0.65 * metal);
  vec3 col = diff * (1.0 - metal * 0.55) + specC + edgeC;
  // 自发光（可按组调制；流光材质沿轴向流动）
  float gn = uGain[grp] * uHeatP.w;
  if (flow > 0) {
    float c = flow == 1 ? vL.x : (flow == 2 ? vL.y : vL.z);
    float ph = c * 0.16 - uTime * 3.2;
    float w = 0.5 + 0.5 * sin(ph);
    gn *= 0.42 + 0.8 * w * w + 0.6 * pow(0.5 + 0.5 * sin(ph * 0.31 + 1.7), 8.0);
  }
  vec3 em = emis * gn;
  // 陨石受热与热裂面
  if (uHeatP.x > 0.0) {
    float hg = uHeatP.x * (1.0 - smoothstep(uHeatP.y * 0.15, uHeatP.y, vHeat));
    float near = 1.0 - smoothstep(uHeatP.y * 0.25, uHeatP.y * 1.5, vHeat);
    // 热裂面：近撞击点更亮，冷却时按体素逐块熄灭
    float cool = clamp(uHeatP.z * 1.6 - (1.0 - near) * 0.6 - hsh * 0.5, 0.0, 1.0);
    vec3 hc = mix(vec3(1.0, 0.15, 0.02), vec3(1.0, 0.62, 0.26), clamp(uHeatP.x * hg * 1.1, 0.0, 1.0));
    vec3 hk = mix(vec3(0.75, 0.07, 0.01), vec3(1.0, 0.50, 0.14), cool * cool);
    em += hc * hg * 0.95 + hk * (float(vHot) * cool * 1.05 * (1.0 - 0.3 * line));
  }
  if (uAlpha > 0.5) o = vec4(col + em, 1.0);
  else { float a = m2.b; o = vec4(col * a + em, a); }
}`;
  const SH_VS = `#version 300 es
layout(location=0) in vec4 aPos;
layout(location=1) in vec4 aUV;
layout(location=2) in vec4 aInfo;
uniform mat4 uModel, uVP;
const vec3 TANU[6] = vec3[6](vec3(0.,1.,0.),vec3(0.,0.,1.),vec3(0.,0.,1.),vec3(1.,0.,0.),vec3(1.,0.,0.),vec3(0.,1.,0.));
const vec3 TANV[6] = vec3[6](vec3(0.,0.,1.),vec3(0.,1.,0.),vec3(1.,0.,0.),vec3(0.,0.,1.),vec3(0.,1.,0.),vec3(1.,0.,0.));
void main(){
  int ni = int(aInfo.x + 0.5);
  vec2 eo = vec2(aUV.x - aPos.w * 0.5, aUV.y - aUV.z * 0.5);
  eo = vec2(eo.x < 0.0 ? -0.012 : 0.012, eo.y < 0.0 ? -0.012 : 0.012);
  gl_Position = uVP * uModel * vec4(aPos.xyz + TANU[ni] * eo.x + TANV[ni] * eo.y, 1.0);
}`;
  const SH_FS = `#version 300 es
precision mediump float;
void main(){}`;

  /* ---------- 天空 ---------- */
  const FS_VS = `#version 300 es
out vec2 vUV; out vec2 vNdc;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUV = p; vNdc = p * 2.0 - 1.0; gl_Position = vec4(vNdc, 0.0, 1.0); }`;
  const SKY_FS = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 vNdc;
uniform mat4 uInvVP; uniform vec3 uCam, uSunDir, uPlanetDir; uniform sampler3D uNoise;
out vec4 o;
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * texture(uNoise, p).r; p = p * 2.03 + vec3(0.17, 0.31, 0.23); a *= 0.5; } return s; }
vec3 hash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 starLayer(vec3 d, float scale, float thresh, float bright, float pa){
  vec3 p = d * scale; vec3 ip = floor(p); vec3 fp = fract(p);
  vec3 h = hash33(ip);
  if (h.x > thresh) return vec3(0.0);
  vec3 sp = 0.25 + 0.5 * hash33(ip + 19.19);
  float dist = length(fp - sp);
  float r = max(0.06, pa * scale * 1.3);
  float s = smoothstep(r, 0.0, dist);
  float b = (0.12 + 0.88 * pow(h.y, 5.0)) * bright * 0.0036 / (r * r);
  vec3 tint = mix(vec3(1.0, 0.82, 0.66), vec3(0.68, 0.84, 1.0), h.z);
  return tint * s * s * b;
}
void main(){
  vec4 p = uInvVP * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize(p.xyz / p.w - uCam);
  float pa = max(length(fwidth(d)), 1e-5);
  vec3 galN = normalize(vec3(0.25, 0.9, -0.35));
  float bg = dot(d, galN) / 0.42; float band = exp(-bg * bg);
  float n1 = fbm3(d * 0.26 + vec3(0.3, 0.1, 0.7));
  float n2 = fbm3(d * 0.55 + vec3(0.71, 0.13, 0.37));
  float n3 = fbm3(d * 1.4 + vec3(0.11, 0.57, 0.93));
  vec3 col = vec3(0.006, 0.010, 0.022) * (0.3 + 1.2 * n1);
  col += vec3(0.085, 0.022, 0.11) * pow(n2, 2.4) * (0.15 + 1.3 * band);
  col += vec3(0.012, 0.085, 0.10) * pow(n1 * n3 * 2.0, 2.0) * (0.4 + 0.8 * band);
  col += vec3(0.95, 0.42, 0.16) * 0.12 * pow(n3, 5.0) * band;
  col *= smoothstep(0.28, 0.60, n1 + 0.3 * n2);
  col += vec3(0.03, 0.045, 0.08) * band * 0.3 * n2;
  // 恒星
  float dens = 0.05 * band + 0.03 * n2;
  col += starLayer(d, 46.0, 0.986 - dens, 2.6, pa);
  col += starLayer(d, 105.0, 0.962 - dens * 1.6, 1.2, pa);
  col += starLayer(d, 220.0, 0.93 - dens * 2.2, 0.55, pa);
  // 天体弧面
  float cosA = dot(d, uPlanetDir);
  float ang = acos(clamp(cosA, -1.0, 1.0));
  float rho = 0.42;
  float sd = dot(d, uSunDir);
  if (ang < rho) {
    float Rp = sin(rho);
    float t = cosA - sqrt(max(cosA * cosA - (1.0 - Rp * Rp), 0.0));
    vec3 n = normalize(d * t - uPlanetDir);
    float ndl = dot(n, uSunDir);
    float day = smoothstep(-0.10, 0.40, ndl);
    float lat = dot(n, normalize(vec3(0.3, 0.92, 0.2)));
    float bn = fbm3(n * vec3(1.6, 7.0, 1.6) + 3.0);
    vec3 base = mix(vec3(0.07, 0.13, 0.24), vec3(0.34, 0.27, 0.22), smoothstep(0.34, 0.68, bn + 0.22 * sin(lat * 15.0)));
    base = mix(base, vec3(0.42, 0.40, 0.38), smoothstep(0.62, 0.8, bn) * 0.6);
    vec3 pc = base * day * 0.75 + vec3(0.003, 0.005, 0.012);
    float rim = pow(1.0 - clamp(dot(n, -d), 0.0, 1.0), 3.0);
    pc += vec3(0.22, 0.52, 0.95) * rim * (0.10 + 1.0 * smoothstep(-0.3, 0.45, ndl));
    col = mix(col, pc, smoothstep(rho, rho - 0.004, ang));
  }
  float halo = exp(-max(ang - rho, 0.0) / 0.018) * step(rho, ang);
  col += vec3(0.16, 0.42, 0.85) * halo * 0.5 * smoothstep(-0.2, 0.6, dot(normalize(d - uPlanetDir * cosA + 1e-5), uSunDir) * 0.5 + 0.5 * cosA);
  // 主光天体
  col += vec3(1.0, 0.93, 0.80) * (smoothstep(0.99988, 0.99996, sd) * 40.0 + pow(max(sd, 0.0), 900.0) * 4.0 + pow(max(sd, 0.0), 60.0) * 0.22 + pow(max(sd, 0.0), 8.0) * 0.035);
  o = vec4(col, 1.0);
}`;

  /* ---------- 光效（实例化） ---------- */
  const FX_VS = `#version 300 es
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; layout(location=3) in vec4 iD;
uniform mat4 uVP; uniform vec3 uCam, uCamRight, uCamUp;
out vec2 vUV; flat out int vType; out vec4 vColor; flat out vec4 vP; flat out float vLen;
void main(){
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec3 ctr = iA.xyz; int type = int(iA.w + 0.5); vec3 wp;
  vLen = 0.0;
  if (type == 1 || type == 2 || type == 3 || type == 8) {
    vec3 ax = iB.xyz; vLen = length(ax);
    vec3 side = cross(ax, ctr - uCam); float sl = length(side);
    if (sl < 0.14 * vLen) wp = ctr + (uCamRight * c.x + uCamUp * c.y) * iC.x;
    else wp = ctr + ax * c.y + (side / sl) * c.x * iC.x;
  } else if (type == 5 || type == 10 || type == 11) {
    vec3 n = normalize(iB.xyz);
    vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(n, t1);
    wp = ctr + t1 * c.x * iC.x + t2 * c.y * iC.y;
  } else {
    wp = ctr + uCamRight * c.x * iC.x + uCamUp * c.y * iC.y;
  }
  vUV = c; vType = type; vColor = iD; vP = vec4(iC.z, iB.w, iC.w, 0.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;
  const FX_FS = `#version 300 es
precision highp float;
in vec2 vUV; flat in int vType; in vec4 vColor; flat in vec4 vP; flat in float vLen;
uniform sampler2D uNoise; uniform float uTime;
out vec4 o;
void main(){
  float r = length(vUV); vec3 col = vColor.rgb; float alpha = 0.0;
  int type = vType; float life = vP.x, seed = vP.y, extra = vP.z;
  if (type == 0) { float a = exp(-r * r * 4.5) - 0.011; col *= max(a, 0.0); }
  else if (type == 1) {
    float w = exp(-vUV.x * vUV.x * 16.0);
    float l = smoothstep(-1.0, 0.5, vUV.y) * (1.0 - smoothstep(0.8, 1.0, vUV.y));
    col *= w * l;
  } else if (type == 2) {
    float y = clamp(vUV.y * 0.5 + 0.5, 0.0, 1.0);
    float sp = mix(1.4, 2.6, extra);
    float n = texture(uNoise, vec2(vUV.x * 0.22 + seed * 7.0, y * 0.9 - uTime * sp * 0.35 + seed * 13.0)).r;
    float n2 = texture(uNoise, vec2(vUV.x * 0.5 + seed * 3.0, y * 2.2 - uTime * sp * 0.6 + seed * 5.0)).g;
    float width = mix(0.92, 0.10, pow(y, 0.75)) * (0.72 + 0.56 * n);
    float cq = vUV.x / (width * 0.42); float core = exp(-cq * cq);
    float bq = vUV.x / width; float body = exp(-bq * bq * 1.5) * smoothstep(1.0, 0.85, abs(vUV.x));
    float fade = pow(1.0 - y, 1.25);
    vec3 hot = mix(col, vec3(1.0, 0.97, 0.9), 0.75);
    col = col * body * fade * (0.45 + 0.9 * n2) * 0.9 + hot * core * fade * fade * (0.7 + 0.9 * extra);
  } else if (type == 3) {
    float s = (vUV.y * 0.5 + 0.5) * 2.0 * vLen;
    float n = texture(uNoise, vec2(s * 0.010 - uTime * 2.4, vUV.x * 0.22 + seed)).r;
    float n2 = texture(uNoise, vec2(s * 0.04 - uTime * 6.0, vUV.x * 0.8 + seed * 3.0)).g;
    float pulse = 1.0 + 0.10 * sin(uTime * 31.0) + 0.07 * sin(uTime * 53.0 + s * 0.02);
    float q1 = vUV.x / (0.15 * pulse); float core = exp(-q1 * q1);
    float q2 = vUV.x / (0.42 * pulse); float mid = exp(-q2 * q2);
    float halo = pow(max(1.0 - abs(vUV.x), 0.0), 2.4);
    float ends = smoothstep(-1.0, -0.96, vUV.y) * (1.0 - smoothstep(0.94, 1.0, vUV.y));
    col = col * vec3(1.5, 1.45, 1.38) * core * 5.5 + col * mid * (0.7 + 1.3 * n) + col * vec3(0.3, 0.5, 1.0) * halo * (0.35 + 1.4 * pow(n2, 3.0));
    col *= ends * extra;
  } else if (type == 4 || type == 5) {
    float w = 0.07 + 0.10 * life;
    float a = smoothstep(1.0, 1.0 - w, r) * smoothstep(1.0 - 2.6 * w, 1.0 - w, r);
    col *= a;
  } else if (type == 6) {
    float n = texture(uNoise, vUV * 0.21 + seed * vec2(3.1, 7.7)).r;
    float n2 = texture(uNoise, vUV * 0.55 + seed * vec2(1.3, 2.9)).g;
    float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.7 + (n2 - 0.5) * 0.3);
    alpha = a * vColor.a; col *= alpha;
  } else if (type == 7) {
    float g = exp(-r * r * 7.0);
    float sp = exp(-abs(vUV.x) * 16.0) * exp(-abs(vUV.y) * 2.4) + exp(-abs(vUV.y) * 16.0) * exp(-abs(vUV.x) * 2.4);
    col *= g * 1.2 + sp * 0.55 * smoothstep(1.0, 0.6, r);
  } else if (type == 8) {
    float w = exp(-vUV.x * vUV.x * 4.5) * smoothstep(1.0, 0.7, abs(vUV.x));
    float l = 1.0 - smoothstep(0.75, 1.0, abs(vUV.y));
    float n = texture(uNoise, vec2(seed * 3.0 + vUV.x * 0.1, vUV.y * 0.25 + seed * 9.0)).r;
    float a = w * l * (0.45 + 0.75 * n);
    col *= a; alpha = a * vColor.a;
  } else if (type == 9) {
    col *= smoothstep(1.0, 0.55, r);
  } else if (type == 10) {
    vec2 u = vUV;
    float border = smoothstep(0.90, 0.96, max(abs(u.x), abs(u.y)));
    vec2 cell = floor(vec2(u.x * 6.0 + seed * 40.0, u.y * 4.0 + floor(uTime * 1.5 + seed * 7.0) * 3.0));
    float hh = fract(sin(dot(cell + seed * 13.0, vec2(12.9898, 78.233))) * 43758.5453);
    float glyph = step(0.45, hh) * step(abs(fract(u.x * 6.0 + seed * 40.0) - 0.5), 0.38) * step(abs(fract(u.y * 4.0 + floor(uTime * 1.5 + seed * 7.0) * 3.0) - 0.5), 0.32);
    float scan = 0.75 + 0.25 * sin(u.y * 60.0 + uTime * 6.0);
    float a = (0.16 + 0.55 * glyph + 0.9 * border) * scan * smoothstep(1.0, 0.97, max(abs(u.x), abs(u.y)));
    col *= a;
  } else if (type == 11) {
    float a = exp(-r * r * 3.5) - 0.03; col *= max(a, 0.0);
  }
  o = vec4(col, alpha);
}`;

  /* ---------- 护盾 ---------- */
  const SHIELD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uModel, uVP; uniform vec3 uScale; uniform float uExpand, uShape; uniform vec3 uCam;
out vec3 vW; out vec3 vN; out vec3 vS;
void main(){
  vec3 p = aPos;
  vec3 sp = sign(p) * pow(abs(p), vec3(uShape));
  vec3 lp = sp * uScale * uExpand;
  vec4 w = uModel * vec4(lp, 1.0);
  vW = w.xyz; vS = p;
  vN = normalize(mat3(uModel) * (sign(p) * pow(abs(p), vec3(2.0 - uShape)) / uScale));
  gl_Position = uVP * w;
}`;
  const SHIELD_FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec3 vS;
uniform vec3 uCam, uColor; uniform float uTime, uDeploy, uAlpha; uniform sampler2D uNoise;
out vec4 o;
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);
  float ndv = abs(dot(N, V));
  float fres = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.8);
  float u = vS.x;
  float phi = atan(vS.z, vS.y + 1e-5);
  float k = 14.0;
  float a1 = fract(phi * k / 6.2831853 + u * 4.5 + uTime * 0.035);
  float a2 = fract(phi * k / 6.2831853 - u * 4.5 - uTime * 0.035);
  float l1 = min(a1, 1.0 - a1), l2 = min(a2, 1.0 - a2);
  float lines = 1.0 - smoothstep(0.0, 0.04, min(l1, l2));
  float arcs = 1.0 - smoothstep(0.0, 0.035, abs(fract(u * 8.0 + 0.5) - 0.5));
  float f = mix(1.3, -1.4, uDeploy);
  float swept = smoothstep(f - 0.02, f + 0.14, u);
  float bq = (u - f) / 0.10; float band = exp(-bq * bq) * (1.0 - smoothstep(0.96, 1.0, uDeploy));
  float rip = pow(clamp(0.5 + 0.5 * sin((1.0 - u) * 15.0 - uTime * 3.0), 0.0, 1.0), 6.0);
  float sl = fract(uTime * 0.09 + 0.35);
  float sq = (u - (sl * 2.8 - 1.4)) / 0.06; float sband = exp(-sq * sq);
  float n = texture(uNoise, vec2(phi * 0.5, u * 1.3 - uTime * 0.04)).r;
  float I = fres * 0.85 + lines * (0.05 + 0.34 * fres) + arcs * 0.06 + band * 1.7 + rip * 0.07 * (0.35 + fres) + sband * 0.3 * (0.3 + fres);
  I *= swept * (0.7 + 0.6 * n);
  o = vec4(uColor * I * uAlpha, 0.0);
}`;

  /* ---------- 近处漂浮物 ---------- */
  const DUST_VS = `#version 300 es
layout(location=0) in vec4 aSeed;
uniform mat4 uVP; uniform vec3 uCam, uEnvOff, uVel; uniform float uBox, uAlpha; uniform vec4 uLPos[4]; uniform vec3 uLCol[4]; uniform float uBase;
out vec3 vCol; out vec2 vUV;
void main(){
  vec3 base = aSeed.xyz * uBox;
  vec3 rel = mod(base - uEnvOff - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 wp = uCam + rel;
  vec3 vv = uVel * 0.016;
  float sp = length(vv);
  vec3 dir = sp > 1e-4 ? vv / sp : vec3(1.0, 0.0, 0.0);
  float size = (0.10 + 0.32 * fract(aSeed.w * 7.31)) * (1.0 + sp * 0.12);
  vec3 toCam = normalize(uCam - wp);
  vec3 side = normalize(cross(dir, toCam));
  wp += dir * ((gl_VertexID & 1) == 1 ? 1.0 : -1.0) * (size + sp * 0.5) + side * ((gl_VertexID >> 1) == 1 ? 1.0 : -1.0) * size;
  float dl = length(rel);
  float fade = smoothstep(uBox * 0.5, uBox * 0.32, dl) * smoothstep(2.0, 9.0, dl);
  vec3 c = vec3(uBase);
  for (int i = 0; i < 4; i++) { vec3 d = uLPos[i].xyz - (uCam + rel); float d2 = dot(d, d); float att = max(0.0, 1.0 - d2 / (uLPos[i].w * uLPos[i].w)); c += uLCol[i] * att * att * 0.5; }
  vCol = c * fade * uAlpha; vUV = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  gl_Position = uVP * vec4(wp, 1.0);
}`;
  const DUST_FS = `#version 300 es
precision mediump float;
in vec3 vCol; in vec2 vUV; out vec4 o;
void main(){ float a = exp(-dot(vUV, vUV) * 3.0); o = vec4(vCol * a, 0.0); }`;

  /* ---------- 后期 ---------- */
  const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uPre; out vec4 o;
void main(){
  vec3 s = texture(uTex, vUV).rgb * 4.0;
  s += texture(uTex, vUV + uTexel * vec2(-1.0, -1.0)).rgb + texture(uTex, vUV + uTexel * vec2(1.0, -1.0)).rgb + texture(uTex, vUV + uTexel * vec2(-1.0, 1.0)).rgb + texture(uTex, vUV + uTexel * vec2(1.0, 1.0)).rgb;
  s *= 0.125;
  if (uPre > 0.5) { s = min(s, vec3(24.0)); float br = max(s.r, max(s.g, s.b)); float soft = clamp(br - 1.0 + 0.5, 0.0, 1.0); soft = soft * soft / 2.0; s *= max(soft, br - 1.0) / max(br, 1e-4); }
  o = vec4(s, 1.0);
}`;
  const UP_FS = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 o;
void main(){
  vec3 s = texture(uTex, vUV + uTexel * vec2(-2.0, 0.0)).rgb + texture(uTex, vUV + uTexel * vec2(2.0, 0.0)).rgb + texture(uTex, vUV + uTexel * vec2(0.0, -2.0)).rgb + texture(uTex, vUV + uTexel * vec2(0.0, 2.0)).rgb;
  s += 2.0 * (texture(uTex, vUV + uTexel * vec2(-1.0, 1.0)).rgb + texture(uTex, vUV + uTexel * vec2(1.0, 1.0)).rgb + texture(uTex, vUV + uTexel * vec2(-1.0, -1.0)).rgb + texture(uTex, vUV + uTexel * vec2(1.0, -1.0)).rgb);
  o = vec4(s / 12.0, 1.0);
}`;
  const COMP_FS = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uScene, uBloom; uniform float uBloomK, uExposure, uFade; out vec4 o;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec3 c = texture(uScene, vUV).rgb + texture(uBloom, vUV).rgb * uBloomK;
  c *= uExposure;
  vec2 q = vUV - 0.5; c *= 1.0 - 0.32 * dot(q, q) * 1.6;
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(c * uFade, 1.0);
}`;

  const P = {
    vox: program(VOX_VS, VOX_FS, 'vox'), shadow: program(SH_VS, SH_FS, 'shadow'),
    sky: program(FS_VS, SKY_FS, 'sky'), fx: program(FX_VS, FX_FS, 'fx'), shield: program(SHIELD_VS, SHIELD_FS, 'shield'),
    dust: program(DUST_VS, DUST_FS, 'dust'), down: program(FS_VS, DOWN_FS, 'down'), up: program(FS_VS, UP_FS, 'up'), comp: program(FS_VS, COMP_FS, 'comp'),
  };

  /* ---------- 资源 ---------- */
  R.createMesh = (m) => {
    if (!m) return { vao: null, vb: null, ib: null, ni: 0, nv: 0, raw: null };
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.vbuf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.SHORT, false, 24, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 24, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 24, 20);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.ibuf, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vb, ib, ni: m.ni, nv: m.nv, raw: m };
  };
  // 调色板纹理
  const palTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, palTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, PAL_BYTES);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  // 3D 噪声
  const N3 = 32, n3 = new Uint8Array(N3 * N3 * N3 * 4), rn = mulberry32(777);
  for (let i = 0; i < n3.length; i++) n3[i] = (rn() * 256) | 0;
  const noise3 = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, noise3);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N3, N3, N3, 0, gl.RGBA, gl.UNSIGNED_BYTE, n3);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
  // 2D 噪声
  const N2 = 256, n2 = new Uint8Array(N2 * N2 * 4), rn2 = mulberry32(31337);
  const grids = [8, 16, 32, 64].map((p) => { const g = new Float32Array(p * p * 2); for (let i = 0; i < g.length; i++) g[i] = rn2(); return { p, g }; });
  for (let y = 0; y < N2; y++) for (let x = 0; x < N2; x++) for (let ch = 0; ch < 2; ch++) {
    let s = 0, a = 0.5, n = 0;
    for (const { p, g } of grids) {
      const fx = x / N2 * p, fy = y / N2 * p, x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const i00 = (y0 % p) * p * 2 + (x0 % p) * 2 + ch, i10 = (y0 % p) * p * 2 + ((x0 + 1) % p) * 2 + ch, i01 = ((y0 + 1) % p) * p * 2 + (x0 % p) * 2 + ch, i11 = ((y0 + 1) % p) * p * 2 + ((x0 + 1) % p) * 2 + ch;
      s += a * lerp(lerp(g[i00], g[i10], sx), lerp(g[i01], g[i11], sx), sy); n += a; a *= 0.55;
    }
    n2[(y * N2 + x) * 4 + ch] = clamp(s / n * 255, 0, 255);
  }
  for (let i = 0; i < N2 * N2; i++) { n2[i * 4 + 2] = n2[((i * 7 + 12345) % (N2 * N2)) * 4]; n2[i * 4 + 3] = n2[((i * 13 + 777) % (N2 * N2)) * 4 + 1]; }
  const noise2 = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, noise2);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N2, N2, 0, gl.RGBA, gl.UNSIGNED_BYTE, n2);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.generateMipmap(gl.TEXTURE_2D);

  // 护盾球
  const sph = (() => {
    const LON = 64, LAT = 32, v = [], idx = [];
    for (let j = 0; j <= LAT; j++) for (let i = 0; i <= LON; i++) {
      const th = j / LAT * Math.PI, ph = i / LON * TAU;
      v.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    }
    for (let j = 0; j < LAT; j++) for (let i = 0; i < LON; i++) { const a = j * (LON + 1) + i, b = a + LON + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, ni: idx.length };
  })();
  // 光效实例缓冲
  const FXCAP = 24000;
  const fxBuf = gl.createBuffer(), fxData = new Float32Array(FXCAP * 16);
  const fxVao = gl.createVertexArray(); gl.bindVertexArray(fxVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf); gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);
  // 漂浮物
  const DN = 2600, seeds = new Float32Array(DN * 4), rd = mulberry32(99);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rd();
  const dustVao = gl.createVertexArray(); gl.bindVertexArray(dustVao);
  const dustBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);
  const emptyVao = gl.createVertexArray();

  /* ---------- 帧缓冲 ---------- */
  let W = 0, H = 0, msaaFbo = null, msaaColor = null, msaaDepth = null, resFbo = null, resTex = null, bloom = [];
  const SH0 = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), SH1 = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const mkShadow = (size) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return { tex, fbo, size };
  };
  const sh0 = mkShadow(SH0), sh1 = mkShadow(SH1);
  const IFMT = HDR ? gl.RGBA16F : gl.RGBA8, ITYPE = HDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const mkTex = (w, h) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, IFMT, w, h, 0, gl.RGBA, ITYPE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  R.resize = (w, h) => {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0);
    if (w === W && h === H) return;
    W = w; H = h;
    if (msaaFbo) { gl.deleteFramebuffer(msaaFbo); gl.deleteRenderbuffer(msaaColor); gl.deleteRenderbuffer(msaaDepth); gl.deleteFramebuffer(resFbo); gl.deleteTexture(resTex); bloom.forEach((b) => { gl.deleteFramebuffer(b.fbo); gl.deleteTexture(b.tex); }); }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    msaaColor = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, IFMT, W, H);
    msaaDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    msaaFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepth);
    resTex = mkTex(W, H);
    resFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, resFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resTex, 0);
    bloom = [];
    let bw = W, bh = H;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
      const tex = mkTex(bw, bh), fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      bloom.push({ tex, fbo, w: bw, h: bh });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  /* ---------- 环境光 ---------- */
  const ENV = {
    sunDir: V3.norm([0.45, 0.60, 0.65]), sunCol: [1.25, 1.16, 1.02],
    ambTop: [0.15, 0.21, 0.33], ambBot: [0.065, 0.075, 0.125], fillDir: V3.norm([-0.5, -0.25, -0.8]), fillCol: [0.10, 0.08, 0.15],
    intAmb: [0.050, 0.062, 0.090], planetDir: V3.norm([0.52, -0.40, -0.75]),
  };
  R.ENV = ENV;

  const lp = new Float32Array(NL * 4), lc = new Float32Array(NL * 3);
  const ident = M4.ident();

  function drawList(prog, list, shadowPass) {
    const u = prog.u;
    let last = null;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (!d.mesh || !d.mesh.ni) continue;
      if (d.mesh !== last) { gl.bindVertexArray(d.mesh.vao); last = d.mesh; }
      gl.uniformMatrix4fv(u.uModel, false, d.model);
      if (!shadowPass) gl.uniform4f(u.uHeatP, d.heat || 0, d.heatR || 1, d.heatHot || 0, d.gain === undefined ? 1 : d.gain);
      gl.drawElements(gl.TRIANGLES, d.mesh.ni, gl.UNSIGNED_INT, 0);
    }
  }

  function shadowPass(sp, list, focus, ext, depth) {
    const L = ENV.sunDir;
    const up = Math.abs(L[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const right = V3.norm(V3.cross(up, L)), upv = V3.cross(L, right);
    const texel = 2 * ext / sp.size;
    let fx = V3.dot(focus, right), fy = V3.dot(focus, upv);
    fx = Math.round(fx / texel) * texel; fy = Math.round(fy / texel) * texel;
    const c = V3.add(V3.add(V3.mul(right, fx), V3.mul(upv, fy)), V3.mul(L, V3.dot(focus, L)));
    const eye = V3.mad(c, L, depth);
    const view = M4.lookAt(eye, c, upv);
    const proj = M4.ortho(-ext, ext, -ext, ext, 1, depth * 2);
    const vp = M4.mul(proj, view);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sp.fbo);
    gl.viewport(0, 0, sp.size, sp.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.shadow.p);
    gl.uniformMatrix4fv(P.shadow.u.uVP, false, vp);
    drawList(P.shadow, list, true);
    return vp;
  }

  R.render = (f) => {
    const cam = f.cam;
    // ---- 阴影 ----
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    gl.colorMask(false, false, false, false);
    const all = f.shadowDraws;
    const shM0 = shadowPass(sh0, all, f.shadowFocus, f.shadowExt, 2600);
    const shM1 = shadowPass(sh1, all, [0, 0, 0], 2300, 5200);
    gl.colorMask(true, true, true, true);
    gl.cullFace(gl.BACK);

    // ---- 主通道 ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(P.sky.p);
    gl.uniformMatrix4fv(P.sky.u.uInvVP, false, cam.invVP);
    gl.uniform3fv(P.sky.u.uCam, cam.pos); gl.uniform3fv(P.sky.u.uSunDir, ENV.sunDir); gl.uniform3fv(P.sky.u.uPlanetDir, ENV.planetDir);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, noise3); gl.uniform1i(P.sky.u.uNoise, 0);
    gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const u = P.vox.u;
    gl.useProgram(P.vox.p);
    gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    gl.uniform3fv(u.uCam, cam.pos); gl.uniform3fv(u.uSunDir, ENV.sunDir); gl.uniform3fv(u.uSunCol, ENV.sunCol);
    gl.uniform3fv(u.uAmbTop, ENV.ambTop); gl.uniform3fv(u.uAmbBot, ENV.ambBot); gl.uniform3fv(u.uFillDir, ENV.fillDir); gl.uniform3fv(u.uFillCol, ENV.fillCol); gl.uniform3fv(u.uIntAmb, ENV.intAmb);
    gl.uniformMatrix4fv(u.uShM0, false, shM0); gl.uniformMatrix4fv(u.uShM1, false, shM1);
    gl.uniform2f(u.uShTex, 1 / sh0.size, 1 / sh1.size);
    gl.uniform1f(u.uTime, f.t); gl.uniform1f(u.uBaked, f.baked === undefined ? 1.0 : f.baked);
    gl.uniform1fv(u.uGain, f.gains);
    const nl = Math.min(NL, f.lights.length);
    for (let i = 0; i < nl; i++) { const l = f.lights[i]; lp[i * 4] = l.p[0]; lp[i * 4 + 1] = l.p[1]; lp[i * 4 + 2] = l.p[2]; lp[i * 4 + 3] = l.r; lc[i * 3] = l.c[0]; lc[i * 3 + 1] = l.c[1]; lc[i * 3 + 2] = l.c[2]; }
    gl.uniform4fv(u.uLPos, lp); gl.uniform3fv(u.uLCol, lc); gl.uniform1i(u.uNL, nl);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, palTex); gl.uniform1i(u.uPal, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sh0.tex); gl.uniform1i(u.uSh0, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sh1.tex); gl.uniform1i(u.uSh1, 2);
    gl.uniform1f(u.uAlpha, 1.0);
    drawList(P.vox, f.draws, false);

    // 透明体素
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (f.drawsT.length) { gl.uniform1f(u.uAlpha, 0.0); drawList(P.vox, f.drawsT, false); }

    // 漂浮物
    if (f.dust.alpha > 0.001) {
      const d = P.dust.u;
      gl.useProgram(P.dust.p);
      gl.uniformMatrix4fv(d.uVP, false, cam.vp); gl.uniform3fv(d.uCam, cam.pos); gl.uniform3fv(d.uEnvOff, f.dust.envOff); gl.uniform3fv(d.uVel, f.dust.vel);
      gl.uniform1f(d.uBox, 520.0); gl.uniform1f(d.uAlpha, f.dust.alpha); gl.uniform1f(d.uBase, 0.10);
      const dl = new Float32Array(16), dc = new Float32Array(12);
      for (let i = 0; i < 4; i++) { const l = f.lights[i]; if (l) { dl[i * 4] = l.p[0]; dl[i * 4 + 1] = l.p[1]; dl[i * 4 + 2] = l.p[2]; dl[i * 4 + 3] = l.r; dc[i * 3] = l.c[0]; dc[i * 3 + 1] = l.c[1]; dc[i * 3 + 2] = l.c[2]; } else dl[i * 4 + 3] = 1; }
      gl.uniform4fv(d.uLPos, dl); gl.uniform3fv(d.uLCol, dc);
      gl.bindVertexArray(dustVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, DN);
    }

    // 光效
    if (f.fxN > 0) {
      const x = P.fx.u;
      gl.useProgram(P.fx.p);
      gl.uniformMatrix4fv(x.uVP, false, cam.vp); gl.uniform3fv(x.uCam, cam.pos); gl.uniform3fv(x.uCamRight, cam.right); gl.uniform3fv(x.uCamUp, cam.up);
      gl.uniform1f(x.uTime, f.t);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noise2); gl.uniform1i(x.uNoise, 0);
      gl.bindVertexArray(fxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxData, 0, f.fxN * 16);
      gl.disable(gl.CULL_FACE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.fxN);
    }

    // 护盾
    if (f.shields.length) {
      const s = P.shield.u;
      gl.useProgram(P.shield.p);
      gl.uniformMatrix4fv(s.uVP, false, cam.vp); gl.uniform3fv(s.uCam, cam.pos); gl.uniform1f(s.uTime, f.t);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noise2); gl.uniform1i(s.uNoise, 0);
      gl.bindVertexArray(sph.vao);
      for (const sh of f.shields) {
        gl.uniformMatrix4fv(s.uModel, false, sh.model); gl.uniform3fv(s.uScale, sh.scale); gl.uniform1f(s.uExpand, sh.expand);
        gl.uniform1f(s.uShape, sh.shape); gl.uniform3fv(s.uColor, sh.color); gl.uniform1f(s.uDeploy, sh.deploy); gl.uniform1f(s.uAlpha, sh.alpha);
        gl.drawElements(gl.TRIANGLES, sph.ni, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.disable(gl.BLEND); gl.depthMask(true);

    // ---- 解析 + 后期 ----
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resFbo);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(P.down.p);
    let src = resTex, sw = W, shh = H;
    for (let i = 0; i < bloom.length; i++) {
      const b = bloom[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo); gl.viewport(0, 0, b.w, b.h);
      gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(P.down.u.uTex, 0);
      gl.uniform2f(P.down.u.uTexel, 1 / sw, 1 / shh); gl.uniform1f(P.down.u.uPre, i === 0 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = b.tex; sw = b.w; shh = b.h;
    }
    gl.useProgram(P.up.p);
    gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 0.72); gl.blendFunc(gl.ONE, gl.CONSTANT_ALPHA);
    for (let i = bloom.length - 1; i > 0; i--) {
      const b = bloom[i], d = bloom[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo); gl.viewport(0, 0, d.w, d.h);
      gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1i(P.up.u.uTex, 0);
      gl.uniform2f(P.up.u.uTexel, 1 / b.w, 1 / b.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(P.comp.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, resTex); gl.uniform1i(P.comp.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloom[0].tex); gl.uniform1i(P.comp.u.uBloom, 1);
    gl.uniform1f(P.comp.u.uBloomK, 0.22); gl.uniform1f(P.comp.u.uExposure, 0.85); gl.uniform1f(P.comp.u.uFade, 1.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  };
  R.fxData = fxData; R.FXCAP = FXCAP;
  R.stats = { W: () => W, H: () => H };
  return R;
};
