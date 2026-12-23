// 体素材质与静态世界：每个合并面是一个实例，顶点着色器里解包。
import * as THREE from '../vendor/three/three.module.js';
import { COMMON, VOXEL_DECODE, MATID } from './glsl.js';
import { M } from '../shared/palette.js';

const VARY = d => /* glsl */`
${d} vec3 vW; ${d} vec3 vCell; flat ${d} vec3 vN; flat ${d} vec3 vL; flat ${d} vec3 vNs; flat ${d} int vMat; flat ${d} vec4 vAO; ${d} vec2 vSt; flat ${d} vec3 vCA; flat ${d} vec3 vCB; flat ${d} int vSeed; flat ${d} float vFade;
`;
// 风与摆动（uSway：1 棕榈 2 灌木/树冠 3 伞 4 旗 5 帘幔 6 风向袋）
export const SWAY = /* glsl */`
uniform int uSway; uniform vec4 uPivot;
vec3 sway(vec3 p, vec3 base, float ph){
  if (uSway == 0) return p; vec3 d = p - uPivot.xyz; float t = uTime + ph * 7.0; float gust = 0.65 + 0.35 * sin(uTime * 0.37 + base.x * 0.03 + base.z * 0.021);
  if (uSway == 1) { float h = sat(p.y / max(uPivot.y, 1.0)); float bend = h * h * (0.16 + 0.10 * gust) ; vec3 o = vec3(sin(t * 0.9) * bend + 0.10 * h * h, 0.0, cos(t * 0.73 + 1.3) * bend * 0.7); float r = length(d.xz); if (p.y > uPivot.y - 4.5) { float a = atan(d.z, d.x); float w = min(r, 5.0) * 0.055 * gust; o.y += sin(t * 2.1 + a * 2.0) * w - 0.02 * r * gust; o.xz += vec2(sin(t * 1.7 + a), cos(t * 1.5 + a)) * w * 0.5; } return p + o; }
  if (uSway == 2) { float h = max(p.y - uPivot.y, 0.0); return p + vec3(sin(t * 1.5 + p.y) , 0.0, cos(t * 1.25 + p.x * 0.7)) * h * 0.022 * gust; }
  if (uSway == 3) { float r = length(d.xz), h = sat(p.y / max(uPivot.y, 0.5)); return p + vec3(sin(t * 1.1) * 0.05 * h, sin(t * 2.3 + atan(d.z, d.x) * 3.0) * 0.045 * r * step(uPivot.y - 1.2, p.y), cos(t * 0.9) * 0.04 * h); }
  if (uSway == 4) { float x = max(d.x, 0.0); return p + vec3(0.0, sin(t * 5.0 - x * 3.2) * 0.05 * x, sin(t * 5.6 - x * 2.6) * 0.16 * min(x, 1.6) * gust); }
  if (uSway == 5) { float h = max(-d.y, 0.0); return p + vec3(sin(t * 1.6 + p.z * 1.7) * 0.035 * h, 0.0, sin(t * 1.9 + p.x * 1.9) * 0.05 * h) * gust; }
  if (uSway == 6) { float x = max(d.x, 0.0); return p + vec3(0.0, sin(t * 3.1 - x * 1.1) * 0.06 * x - 0.035 * x * x * (1.2 - gust), sin(t * 2.3 - x * 0.9) * 0.10 * x); }
  return p;
}`;
export const QROT = /* glsl */`vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;

const VERT_STATIC = /* glsl */`
${COMMON} ${VOXEL_DECODE} ${VARY('out')}
in uvec3 aQ;
void main(){
  vec3 org = modelMatrix[3].xyz; vec3 rough = org + vec3(float(aQ.x & 511u), float((aQ.x >> 18) & 1023u), float((aQ.x >> 9) & 511u)) * uVS;
  float dist = length(rough - cameraPosition); Quad q = unpackQuad(aQ, position.xy, dist * 0.00028 / uVS);
  vW = org + q.pos * uVS; vCell = q.cell; vN = q.n; vL = q.n; vNs = q.ns; vMat = q.mat; vAO = q.ao; vSt = q.st; vCA = vCB = vec3(1.0); vSeed = int(org.x) * 5 + int(org.z) * 3; vFade = 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
// 实例化小模型：iP 位置+缩放，iR 四元数，iC 颜色A(rgb)+相位，iD 颜色B(rgb)+淡入
const VERT_MODEL = /* glsl */`
${COMMON} ${VOXEL_DECODE} ${SWAY} ${QROT} ${VARY('out')}
uniform vec3 uOrg; in uvec3 aQ; in vec4 iP; in vec4 iR; in vec4 iC; in vec4 iD;
void main(){
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)); float dist = length(iP.xyz - cameraPosition);
  Quad q = unpackQuad(aQ, c, dist * 0.00028 / uVS); vec3 lp = (q.pos + uOrg) * uVS; lp = sway(lp, iP.xyz, iC.a);
  vW = iP.xyz + qrot(iR, lp * iP.w); vCell = q.cell + uOrg; vL = q.n; vN = qrot(iR, q.n); vNs = qrot(iR, q.ns); vMat = q.mat; vAO = q.ao; vSt = q.st; vCA = iC.rgb; vCB = iD.rgb; vSeed = int(iC.a * 977.0); vFade = iD.a;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const FRAG = /* glsl */`
${COMMON} ${MATID} ${VARY('in')}
uniform float uVS, uJit; uniform sampler2D uPal; uniform vec3 uEmit; out vec4 oCol;
float gridLine(vec2 uv, float px, float w){ vec2 g = 0.5 - abs(fract(uv) - 0.5); float e = min(g.x, g.y); return 1.0 - smoothstep(w, w + max(px, 0.001) * 1.1, e); }
float checker(vec2 uv, float px){ vec2 w = max(vec2(px), 0.001); vec2 i = 2.0 * (abs(fract((uv - 0.5 * w) * 0.5) - 0.5) - abs(fract((uv + 0.5 * w) * 0.5) - 0.5)) / w; return 0.5 - 0.5 * i.x * i.y; }
void main(){
  vec4 P0 = texelFetch(uPal, ivec2(vMat, 0), 0), P1 = texelFetch(uPal, ivec2(vMat, 1), 0); int ty = int(P0.a + 0.5); vec3 alb = P0.rgb; float jit = P1.r, spk = P1.g;
  if (ty == 14) { alb = (vMat == M_slotB || vMat == M_slotBcloth) ? vCB : vMat == M_slotC ? mix(vCA, vec3(1.0), 0.55) : vCA; if (spk > 0.5) ty = 1; else ty = 11; }
  vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist, N = vN; vec3 an = abs(vL);
#ifdef PLANT // 枝叶贴近镜头时化开，不糊住画面
  if (dist < 3.6 && fract(52.9829189 * fract(dot(gl_FragCoord.xy + uJit * 7.31, vec2(0.06711056, 0.00583715)))) > smoothstep(1.1, 3.6, dist)) discard;
#endif
  vec2 uv = an.x > 0.5 ? vCell.zy : an.y > 0.5 ? vCell.xz : vCell.xy; vec2 fw = fwidth(uv); float px = max(fw.x, fw.y); float det = 1.0 - smoothstep(0.32, 1.0, px);
  ivec3 ci = ivec3(floor(vCell - vL * 0.5)) + ivec3(vSeed, 0, vSeed * 7); vec3 h3 = hash3(ci); float hv = h3.x - 0.5;
  float seam = gridLine(uv, px, 0.012) * det; vec2 g2 = 0.5 - abs(fract(uv) - 0.5); float e2 = min(g2.x, g2.y); float soft = (1.0 - smoothstep(0.0, 0.17, e2)) * det;
  float shade = 1.0 + hv * 2.0 * jit * det; float wet = 0.0; vec3 emit = vec3(0.0); float nj = 0.0;
  // 水岸信息：焦散、湿边
  vec4 wi = waterInfo(vW.xz + N.xz * 0.2); float under = 0.0; if (wi.w > 0.5 && vW.y < wi.y - 0.01) under = wi.y - vW.y;
  if (under <= 0.0 && wi.y > -50.0 && vW.y > wi.y - 0.3 && vW.y < wi.y + 0.9) wet = smoothstep(-1.5, -0.2, wi.x + (h3.y - 0.5) * 0.7 * det) * (1.0 - smoothstep(0.35, 0.9, vW.y - wi.y));
  if (ty == 3) { // 草：大片明暗 + 每格色差 + 细分草丛
    vec4 n = texture(uNoise, vW.xz / 96.0), m = texture(uNoise, vW.xz / 37.0 + 0.3); vec3 a = vec3(0.200, 0.480, 0.085), b = vec3(0.125, 0.395, 0.105), c = vec3(0.315, 0.575, 0.105);
    alb = mix(mix(b, a, smoothstep(0.30, 0.66, n.r)), c, smoothstep(0.50, 0.80, m.g) * 0.7) * (vMat == M_moss ? vec3(0.95, 0.9, 1.1) : vec3(1.0)); float sub = hash(ivec3(floor(uv * 2.0), 5 + ci.y)) - 0.5; shade += sub * 0.09 * (1.0 - smoothstep(0.12, 0.5, px)) ; if (an.y < 0.5) alb = mix(alb, vec3(0.50, 0.33, 0.19), 0.35);
  } else if (ty == 4) { // 沙粒
    float m = texture(uNoise, vW.xz / 21.0).g; if (vMat != M_sandWet) alb = mix(alb, alb * vec3(0.965, 0.93, 0.86), smoothstep(0.42, 0.62, m)); float s4 = hash(ivec3(floor(uv * 4.0), 9)) - 0.5, s2 = hash(ivec3(floor(uv * 2.0), 3)) - 0.5; shade += s4 * 0.10 * (1.0 - smoothstep(0.08, 0.28, px)) + s2 * 0.05 * (1.0 - smoothstep(0.15, 0.55, px));
  } else if (ty == 12) { // 铺地：1m 双色砖 + 半米砖缝
    if (vMat == M_tileA) alb = mix(alb, alb * vec3(0.955, 0.94, 0.90), checker(uv / 4.0, px / 4.0)); float gl = gridLine(uv / 2.0, px / 2.0, 0.012) * (1.0 - smoothstep(0.35, 0.9, px / 2.0)); shade -= gl * 0.10; nj = 0.012;
  } else if (ty == 2) { // 釉面砖：亮砖缝
    if (vMat == M_poolA) alb = mix(alb, alb * vec3(1.10, 1.03, 1.0), checker(uv / 2.0, px / 2.0)); alb = mix(alb, vec3(0.96, 0.995, 1.0), seam * 0.42); nj = 0.02;
  } else if (ty == 6) { // 木板：板条错缝
    vec2 w = an.y > 0.5 ? vec2(vCell.x, vCell.z) : an.x > 0.5 ? vec2(vCell.z, vCell.y) : vec2(vCell.x, vCell.y); if (vMat == M_trunk || vMat == M_trunk2) { shade += (hash(ivec3(0, int(floor(vCell.y / 2.0)), vSeed)) - 0.5) * 0.16; }
    else { float row = floor(w.y), off = hash(ivec3(int(row), 3, 1)) * 12.0; float id = floor((w.x + off) / 12.0); float t = hash(ivec3(int(row), int(id), 7)); alb = mix(alb, alb * vec3(0.90, 0.85, 0.78), t * 0.55); float gr = texture(uNoise, vec2(w.x * 0.012, w.y * 0.19 + t)).b - 0.5; shade += gr * 0.10 * det; float g = 0.5 - abs(fract(w.y) - 0.5); shade -= (1.0 - smoothstep(0.02, 0.05 + px, g)) * 0.13 * det; }
  } else if (ty == 5) { float s2 = hash(ivec3(floor(uv * 2.0), ci.y)) - 0.5; shade += s2 * 0.045 * (1.0 - smoothstep(0.2, 0.6, px)); nj = 0.05; float mo = texture(uNoise, vW.xz / 24.0 + vW.y * 0.02).r; alb = mix(alb, alb * vec3(1.05, 1.0, 0.93), mo - 0.5); if (an.y > 0.5 && N.y > 0.5) alb *= 1.04; }
  else if (ty == 7) { shade += (h3.z - 0.5) * 0.05 * det; alb = mix(alb, alb * vec3(1.14, 1.05, 0.80), sat(vNs.y * 0.6 + hv * 0.5)); alb = mix(alb, alb * vec3(0.80, 0.97, 1.16), sat(-dot(vNs, SUN) * 0.7)); }
  else if (ty == 9) { emit = alb * 0.9; }
  else if (ty == 16) { alb = mix(vec3(0.42, 0.55, 0.70), vCA, 0.35 + 0.65 * sat(vFade)); emit = vCA * vFade * 1.25; }
  else if (ty == 15) { float st = step(0.935, h3.x) * (0.55 + 0.45 * sin(uTime * (1.0 + h3.y * 2.0) + h3.z * 6.28)); vec3 sc = h3.y > 0.66 ? vec3(0.55, 0.95, 1.0) : h3.y > 0.33 ? vec3(1.0, 0.93, 0.6) : vec3(1.0, 0.7, 0.92); emit = sc * st * 1.1; }
  if (ty != 2) { shade -= soft * 0.050 + seam * 0.035; }
  alb *= shade * mix(1.0, 0.84, wet); spk = mix(spk, 1.0, wet * 0.8); if (wet > 0.0) nj += 0.012;
  // 明暗
  float ao = mix(mix(vAO.x, vAO.y, vSt.x), mix(vAO.z, vAO.w, vSt.x), vSt.y); ao = ao * (1.6 - 0.6 * ao);
  float kS = ty == 1 || ty == 15 ? 0.62 : ty == 7 ? 0.55 : 0.4; vec3 nl = normalize(mix(N, vNs, kS)); float ndl = dot(nl, SUN), dif = max(0.0, (ndl + 0.10) / 1.10);
  float vis = 0.0, cld = cloudShadow(vW); if (dif > 0.0) vis = sunVis(vW, normalize(N + vNs * 0.5)); vis *= mix(0.90, 1.0, ao);
  if (N.y > 0.5 && (ty == 3 || ty == 4 || ty == 12 || ty == 6)) { vec2 gu = (vW.xz - WMIN) / WSIZE; if (gu.x > 0.0 && gu.y > 0.0 && gu.x < 1.0 && gu.y < 1.0) ao *= texture(uWaterB, gu).b; }
  vec3 amb = ambientAt(vW, nl) * mix(vec3(0.60, 0.66, 0.80), vec3(1.0), ao); vec3 sun = SUN_E * vis * cld;
  vec3 col = alb * (sun * dif + amb);
  if (ty == 7 || ty == 11) col += alb * SUN_E * cld * (0.08 + 0.16 * vis) * sat(-ndl + 0.25) * vec3(1.05, 1.0, 0.75); // 叶与布的透光
  // 高光
  vec3 ns = normalize(mix(N, vNs, 0.85) + (h3 - 0.5) * nj); vec3 H = normalize(V + SUN); float nh = max(dot(ns, H), 0.0), fr = pow(1.0 - max(dot(ns, V), 0.0), 4.0);
  if (spk > 0.03 && under <= 0.0) {
    float gl = ty == 1 || ty == 15 || ty == 2 || wet > 0.3 ? 1.0 : 0.45; float hi = pow(nh, 130.0) * 1.9 + pow(nh, 26.0) * 0.24 * gl; col += SUN_E * vis * cld * hi * spk * 1.5;
    vec3 env = skyReflect(reflect(-V, ns), 4.0); col = mix(col, env, sat((0.035 + 0.50 * fr) * spk * (0.45 + 0.55 * gl) * mix(0.55, 1.0, ao)));
  }
  if (ty == 13) { // 玻璃窗：映天空 + 斜向高光带
    vec2 wc = floor(uv / 4.0); vec3 wn = normalize(N + (vec3(hashf(wc), hashf(wc + 7.0), hashf(wc + 13.0)) - 0.5) * 0.05); vec3 env = skyReflect(reflect(-V, wn), 2.0); float band = smoothstep(0.80, 0.83, fract((vW.x + vW.z + vW.y * 1.3) * 0.085)) * (1.0 - smoothstep(0.95, 0.98, fract((vW.x + vW.z + vW.y * 1.3) * 0.085)));
    col = mix(col, env * vec3(0.94, 1.0, 1.02), 0.34 + 0.4 * fr); col += vec3(0.16, 0.18, 0.19) * band * (0.4 + 0.6 * vis); }
  if (ty == 10) { vec3 env = skyReflect(reflect(-V, ns), 3.0); col = mix(col, env * mix(vec3(1.0), alb, 0.5), 0.30 + 0.35 * fr); }
  if (under > 0.0) { col += alb * SUN_E * vis * cld * max(N.y, 0.28) * (caustic(vW.xz + vW.y * SUN.xz, under) - 0.32 * sat(under)) * 0.95; }
  col += emit + uEmit;
  col = aerial(col, vW, cameraPosition); oCol = vec4(min(col, vec3(6.0)), 1.0);
}`;
// 透明管壁
const FRAG_GLASS = /* glsl */`
${COMMON} ${MATID} ${VARY('in')}
uniform float uVS; uniform sampler2D uPal; uniform vec3 uEmit; out vec4 oCol;
void main(){
  vec3 alb = texelFetch(uPal, ivec2(vMat, 0), 0).rgb; vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist, N = vN, ns = normalize(mix(N, vNs, 0.9)); vec3 an = abs(vL);
  vec2 uv = an.x > 0.5 ? vCell.zy : an.y > 0.5 ? vCell.xz : vCell.xy; float px = max(fwidth(uv).x, fwidth(uv).y), det = 1.0 - smoothstep(0.35, 1.0, px); vec2 g = 0.5 - abs(fract(uv) - 0.5); float e = 1.0 - smoothstep(0.02, 0.05 + px, min(g.x, g.y));
  float vis = sunVis(vW, N) * cloudShadow(vW); vec3 H = normalize(V + SUN); float nh = max(dot(ns, H), 0.0), fr = pow(1.0 - max(dot(ns, V), 0.0), 2.5);
  vec3 env = skyReflect(reflect(-V, ns), 3.0); vec3 lit = alb * (SUN_E * vis * max(dot(ns, SUN), 0.0) + ambientAt(vW, ns)); float hi = pow(nh, 120.0) * 1.7 + pow(nh, 18.0) * 0.10;
  float a = 0.13 + 0.38 * fr + 0.10 * e * det; vec3 c = mix(lit, env, 0.35 + 0.4 * fr); vec3 add = SUN_E * vis * hi * 1.5; a = sat(a + lum(add) * 0.6);
  c = aerial(c, vW, cameraPosition); oCol = vec4(c * a + add, a);
}`;
const FRAG_DEPTH = /* glsl */`precision highp float; out vec4 o; void main(){ o = vec4(1.0); }`;
const VERT_STATIC_D = /* glsl */`precision highp float; precision highp int; ${VOXEL_DECODE} in uvec3 aQ; void main(){ Quad q = unpackQuad(aQ, position.xy, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(modelMatrix[3].xyz + q.pos * uVS, 1.0); }`;
const VERT_MODEL_D = /* glsl */`${COMMON} ${VOXEL_DECODE} ${SWAY} ${QROT} uniform vec3 uOrg; in uvec3 aQ; in vec4 iP; in vec4 iR; in vec4 iC; void main(){ vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)); Quad q = unpackQuad(aQ, c, 0.0); vec3 lp = sway((q.pos + uOrg) * uVS, iP.xyz, iC.a); gl_Position = projectionMatrix * viewMatrix * vec4(iP.xyz + qrot(iR, lp * iP.w), 1.0); }`;

export class VoxelLib {
  constructor(shared) { this.u = shared; this.cache = {}; }
  mat(kind, vs, extra = {}) { // kind: static | model | staticGlass | modelGlass | 以及 *D（仅深度）
    const stat = kind.startsWith('static'), glass = kind.includes('Glass'), depth = kind.endsWith('D');
    return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: depth ? (stat ? VERT_STATIC_D : VERT_MODEL_D) : stat ? VERT_STATIC : VERT_MODEL, fragmentShader: depth ? FRAG_DEPTH : glass ? FRAG_GLASS : FRAG, uniforms: { ...this.u, uVS: { value: vs }, uSway: { value: 0 }, uPivot: { value: new THREE.Vector4() }, uOrg: { value: new THREE.Vector3() }, uEmit: { value: new THREE.Vector3() }, ...extra },
      ...(glass && !depth ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } : {}) });
  }
  // 静态世界：每个 32m 区块一个实例化网格
  buildWorld(info, data) {
    const n = info.n, corner = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
    const mats = {}; for (const f of [0, 1]) { const vs = f ? 0.125 : 0.25; mats['s' + f] = this.mat('static', vs); mats['g' + f] = this.mat('staticGlass', vs); mats['d' + f] = this.mat('staticD', vs); }
    const solid = new THREE.Group(), glass = new THREE.Group(), shadow = new THREE.Group();
    for (const t of info.tiles) {
      const a = new Uint32Array(t.n * 3); for (let i = 0, o = t.o; i < t.n; i++, o++) { a[i * 3] = data[o]; a[i * 3 + 1] = data[n + o]; a[i * 3 + 2] = data[2 * n + o]; }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', corner); g.setIndex(index); g.setAttribute('aQ', new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = t.n;
      const s = 32, cy = (t.y0 + t.y1) / 2 - t.y, hy = (t.y1 - t.y0) / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(s / 2, cy, s / 2), Math.hypot(s / 2, s / 2, hy) + 0.5);
      const m = new THREE.Mesh(g, mats[(t.g ? 'g' : 's') + t.f]); m.position.set(t.x, t.y, t.z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; (t.g ? glass : solid).add(m);
      if (!t.g) { const d = new THREE.Mesh(g, mats['d' + t.f]); d.position.copy(m.position); d.updateMatrixWorld(); d.matrixAutoUpdate = false; shadow.add(d); }
    }
    return { solid, glass, shadow };
  }
  modelMat(model, kind, org, sway, piv) { const k = (model.mats ||= {}); if (!k[kind]) { const m = k[kind] = this.mat(kind, model.vs); m.uniforms.uOrg.value = org; m.uniforms.uSway.value = sway; m.uniforms.uPivot.value = piv; if (kind === 'model' && (sway === 1 || sway === 2 || sway === 5)) m.defines = { PLANT: 1 }; } return k[kind]; }
  // 小模型几何（共享）：quads 为 Uint32Array(3n)
  modelGeo(quads) { // 同一模型的顶点数据只上传一次，各批共用
    let c = (this.geo ||= new Map()).get(quads); if (!c) {
      const n = quads.length / 3, a = new Uint32Array(n * 12); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) a.set([quads[i * 3], quads[i * 3 + 1], quads[i * 3 + 2]], (i * 4 + k) * 3);
      const ix = new Uint32Array(n * 6); for (let i = 0; i < n; i++) { const b = i * 4; ix.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6); }
      this.geo.set(quads, c = { p: new THREE.BufferAttribute(new Float32Array(n * 12), 3), q: new THREE.BufferAttribute(a, 3), i: new THREE.BufferAttribute(ix, 1) });
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', c.p); g.setAttribute('aQ', c.q); g.setIndex(c.i); return g;
  }
}
// 一批同模型实例。count 上限固定，动态实例每帧改写数组即可
export class Batch {
  constructor(lib, model, count, { sway = model.sway || 0, pivot = null, dynamic = false } = {}) {
    this.n = count; this.dynamic = dynamic; const mk = () => new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); this.P = mk(); this.R = mk(); this.C = mk(); this.D = mk(); this.attrs = [this.P, this.R, this.C, this.D];
    for (let i = 0; i < count; i++) { this.R.array[i * 4 + 3] = 1; this.D.array[i * 4 + 3] = 1; } if (dynamic) for (const a of this.attrs) a.setUsage(THREE.DynamicDrawUsage);
    this.meshes = []; this.shadow = null; const org = new THREE.Vector3(...model.o), piv = new THREE.Vector4(...(pivot || model.pivot || [0, 0, 0]), 0);
    for (const kind of ['solid', 'glass']) { if (!model[kind] || !model[kind].length) continue; const g = lib.modelGeo(model[kind]); g.setAttribute('iP', this.P); g.setAttribute('iR', this.R); g.setAttribute('iC', this.C); g.setAttribute('iD', this.D); g.instanceCount = count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      const m = lib.modelMat(model, kind === 'glass' ? 'modelGlass' : 'model', org, sway, piv), me = new THREE.Mesh(g, m); me.matrixAutoUpdate = false; me.frustumCulled = false; me.userData.glass = kind === 'glass'; this.meshes.push(me);
      if (kind === 'solid') { const s = new THREE.Mesh(g, lib.modelMat(model, 'modelD', org, sway, piv)); s.matrixAutoUpdate = false; s.frustumCulled = false; this.shadow = s; } }
  }
  set(i, x, y, z, s = 1, q = null, ca = null, ph = 0, cb = null, fade = 1) { const p = this.P.array, r = this.R.array, c = this.C.array, d = this.D.array, k = i * 4; p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = s; if (q) { r[k] = q[0]; r[k + 1] = q[1]; r[k + 2] = q[2]; r[k + 3] = q[3]; } if (ca) { c[k] = ca[0]; c[k + 1] = ca[1]; c[k + 2] = ca[2]; } c[k + 3] = ph; if (cb) { d[k] = cb[0]; d[k + 1] = cb[1]; d[k + 2] = cb[2]; } d[k + 3] = fade; }
  move(i, x, y, z, s, q) { const p = this.P.array, r = this.R.array, k = i * 4; p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = s; r[k] = q[0]; r[k + 1] = q[1]; r[k + 2] = q[2]; r[k + 3] = q[3]; }
  // 静态批次：给出包围球以便按视锥剔除
  bound(r) { const p = this.P.array, b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < this.n; i++) b.expandByPoint(v.set(p[i * 4], p[i * 4 + 1], p[i * 4 + 2])); const s = b.getBoundingSphere(new THREE.Sphere()); s.radius += r; for (const m of this.meshes) { m.geometry.boundingSphere = s; m.frustumCulled = true; } return this; }
  // 动态批次：begin → add… → end，只画用到的个数
  begin() { this.k = 0; } add(p, q, s, ca, ph = 0, fade = 1) { if (this.k < this.n) this.set(this.k++, p[0], p[1], p[2], s, q, ca, ph, null, fade); }
  end() { for (const m of [...this.meshes, this.shadow]) if (m) { m.geometry.instanceCount = this.k; m.visible = this.k > 0; } this.touch(true); }
  touch(all = false) { this.P.needsUpdate = this.R.needsUpdate = true; if (all) this.C.needsUpdate = this.D.needsUpdate = true; }
}
export const quarter = q => [0, Math.sin(q * Math.PI / 4), 0, Math.cos(q * Math.PI / 4)];
