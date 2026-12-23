// 三维场景：不透明(MSAA) → 阴影 → 深度剥离透明 → 与深度分段的相加层/粒子合成
import { VS_FULL } from './gl.js';
import { Environment, SPEC_MIPS } from './env.js';
import { sub3, norm3, dot3, cross3, len3, m3normal, m4ident, m4point } from '../core/math.js';
import { meshBounds } from '../geom/mesh.js';

const MAXL = 6;
const PEEL = 4;

const VS_MESH = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in float aHeat; layout(location=3) in vec2 aUV;
uniform mat4 uVP, uModel; uniform mat3 uNrmMat;
out vec3 vW, vN, vL; out float vHeat; out vec2 vUV; out float vFace;
void main(){
  vec4 w = uModel*vec4(aPos,1.0);
  vW = w.xyz; vN = uNrmMat*aNrm; vL = aPos; vHeat = aHeat; vUV = aUV; vFace = abs(aNrm.z);
  gl_Position = uVP*w;
}`;

const SLAB = `
uniform sampler2D uDepthLo, uDepthHi, uDepthOpq; uniform int uClip; uniform bool uUseLo, uUseHi;
void depthClip(){
  if(uClip == 0) return;
  ivec2 px = ivec2(gl_FragCoord.xy); float z = gl_FragCoord.z;
  if(z > texelFetch(uDepthOpq, px, 0).r + 1e-6) discard;
  if(uUseLo && z <= texelFetch(uDepthLo, px, 0).r + 2e-7) discard;
  if(uUseHi && z > texelFetch(uDepthHi, px, 0).r + 2e-7) discard;
}
`;

const FS_MESH = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW, vN, vL; in float vHeat; in vec2 vUV; in float vFace;
out vec4 o;
uniform vec3 uEye; uniform vec3 uBase; uniform float uMetal, uRough, uOpacity, uTexAmt, uHeatAmt, uSideCool;
uniform vec3 uEmissive; uniform int uShade; uniform bool uUseMap, uReceive; uniform sampler2D uMap;
uniform int uNumL; uniform vec4 uLPos[${MAXL}]; uniform vec3 uLCol[${MAXL}]; uniform float uLRange[${MAXL}];
uniform sampler2DShadow uShadowDir; uniform mat4 uShadowMat; uniform int uDirShadow; uniform float uSoft, uTexel;
uniform samplerCube uShadowCube; uniform int uPointShadow; uniform float uCubeRange;
uniform samplerCube uEnvSpec, uEnvIrr; uniform sampler2D uLUT; uniform float uEnvInt, uEnvRot;
${SLAB}
const float PI = 3.14159265359;
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,0.0), vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float hash3(vec3 p){ p = fract(p*0.3183099+vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y), f.z);
}
float fbm(vec3 p){ return vnoise(p)*0.55 + vnoise(p*2.13)*0.3 + vnoise(p*4.7)*0.15; }
vec3 rotY(vec3 d, float a){ float c=cos(a), s=sin(a); return vec3(c*d.x+s*d.z, d.y, -s*d.x+c*d.z); }
float dirShadow(vec3 N, vec3 L){
  vec4 q = uShadowMat * vec4(vW + N*2.2 + L*1.0, 1.0);
  vec3 p = q.xyz/q.w*0.5+0.5;
  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float bias = 0.0006 + 0.0022*(1.0-clamp(dot(N,L),0.0,1.0));
  float s = 0.0;
  float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)*6.2831;
  for(int i=0;i<12;i++){
    float r = sqrt((float(i)+0.5)/12.0), a = float(i)*2.39996 + ang;
    vec2 off = vec2(cos(a), sin(a))*r*uSoft*uTexel;
    s += texture(uShadowDir, vec3(p.xy+off, p.z-bias));
  }
  return s/12.0;
}
float pointShadow(vec3 lp, vec3 N){
  vec3 d = vW + N*2.5 - lp; float dist = length(d)/uCubeRange;
  float s = 0.0;
  vec3 t = normalize(cross(d, vec3(0.3,0.9,0.2))), b = normalize(cross(d,t));
  float r = length(d)*0.004*uSoft;
  for(int i=0;i<8;i++){
    float a = float(i)*2.39996, k = sqrt((float(i)+0.5)/8.0)*r;
    vec3 q = d + t*cos(a)*k + b*sin(a)*k;
    s += dist - 0.004 > texture(uShadowCube, q).r ? 0.0 : 1.0;
  }
  return s/8.0;
}
void main(){
  depthClip();
  vec4 tex = vec4(1.0);
  if(uUseMap){ tex = texture(uMap, vUV); if(tex.a < 0.003) discard; }
  if(uShade == 0){
    vec3 c = uUseMap ? (tex.rgb/max(tex.a,1e-5)) : uBase;
    float a = tex.a * uOpacity;
    o = vec4(c*a, a); return;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vW);
  if(dot(N,V) < 0.0 && !gl_FrontFacing) N = -N;
  if(uShade == 2 && dot(N,V) < 0.0) N = -N;
  vec3 base = uUseMap ? toLin(tex.rgb/max(tex.a,1e-5)) : toLin(uBase);
  float rough = uRough, metal = uMetal;
  float grime = 1.0;
  if(uTexAmt > 0.001){
    float n1 = fbm(vL*0.018), n2 = fbm(vL*0.075 + 11.0), n3 = vnoise(vL*0.42);
    vec3 g = vec3(fbm(vL*0.06+vec3(3.1,0,0)), fbm(vL*0.06+vec3(0,5.7,0)), fbm(vL*0.06+vec3(0,0,9.2))) - 0.5;
    N = normalize(N + g*uTexAmt*0.55);
    rough = clamp(rough + (n2-0.5)*uTexAmt*0.55 + (n3-0.5)*uTexAmt*0.2, 0.03, 1.0);
    grime = 1.0 + (n1-0.5)*uTexAmt*1.1 + (n3-0.5)*uTexAmt*0.25;
    base *= grime;
  }
  rough = max(rough, 0.045);
  float NoV = clamp(dot(N,V), 1e-3, 1.0);
  vec3 F0 = mix(vec3(0.04), base, metal);
  float a = rough*rough, a2 = a*a, k = (rough+1.0)*(rough+1.0)/8.0;
  vec3 col = vec3(0.0);
  for(int i=0;i<${MAXL};i++){
    if(i >= uNumL) break;
    vec3 L; float att = 1.0;
    if(uLPos[i].w < 0.5) L = normalize(uLPos[i].xyz);
    else { vec3 d = uLPos[i].xyz - vW; float len = length(d); L = d/max(len,1e-3); float x = len/uLRange[i]; att = 1.0/(1.0+x*x*4.0); att *= clamp(1.0 - pow(x/2.5, 4.0), 0.0, 1.0); }
    float NoL = dot(N,L);
    if(NoL <= 0.0) continue;
    float sh = 1.0;
    if(uReceive){
      if(i == uDirShadow) sh = dirShadow(normalize(vN)*(dot(vN,V)<0.0?-1.0:1.0), L);
      else if(i == uPointShadow) sh = pointShadow(uLPos[i].xyz, N);
    }
    if(sh <= 0.0) continue;
    vec3 H = normalize(L+V);
    float NoH = max(dot(N,H),0.0), VoH = max(dot(V,H),0.0);
    float dn = NoH*NoH*(a2-1.0)+1.0;
    float D = a2/(PI*dn*dn);
    float G = (NoL/(NoL*(1.0-k)+k))*(NoV/(NoV*(1.0-k)+k));
    vec3 F = F0 + (1.0-F0)*pow(1.0-VoH,5.0);
    vec3 spec = D*G*F/max(4.0*NoV*NoL, 1e-4);
    vec3 diff = (1.0-F)*(1.0-metal)*base/PI;
    col += (diff+spec)*uLCol[i]*NoL*att*sh;
  }
  vec3 R = reflect(-V, N);
  vec3 irr = texture(uEnvIrr, rotY(N, uEnvRot)).rgb;
  vec3 pre = textureLod(uEnvSpec, rotY(R, uEnvRot), rough*float(${SPEC_MIPS - 1})).rgb;
  vec2 lut = texture(uLUT, vec2(NoV, rough)).rg;
  vec3 F = F0 + (max(vec3(1.0-rough),F0)-F0)*pow(1.0-NoV,5.0);
  vec3 ibl = irr*base*(1.0-metal)*(1.0-F) + pre*(F0*lut.x + lut.y);
  col += ibl*uEnvInt;
  float heat = mix(1.0, vHeat, uHeatAmt);
  if(uShade == 2 && !uUseMap) heat = 1.0;
  vec3 em = uEmissive * heat;
  if(uTexAmt > 0.001 && dot(em, vec3(1.0)) > 0.0) em *= mix(1.0, 0.45 + 1.1*fbm(vL*0.022+2.0), min(1.0,uTexAmt*1.6));
  // 边缘略暗，使炽热表面保持体积感
  em *= 0.5 + 0.5*pow(NoV, 0.6);
  // 侧壁降温：偏离挤出轴的面发光减弱并转红
  float cool = uSideCool*(1.0 - smoothstep(0.25, 0.95, vFace));
  em *= vec3(1.0 - cool*0.55, 1.0 - cool*0.86, 1.0 - cool*0.92);
  col *= 1.0 - cool*0.35*step(0.001, dot(uEmissive, vec3(1.0)));
  col += em;
  vec3 mapped = toSrgb(aces(col*0.92));
  float alpha = tex.a*uOpacity;
  o = vec4(mapped*alpha, alpha);
}`;

const VS_DEPTH = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uVP, uModel; out vec3 vW;
void main(){ vec4 w = uModel*vec4(aPos,1.0); vW = w.xyz; gl_Position = uVP*w; }`;
const FS_DEPTH = `#version 300 es
precision highp float; in vec3 vW; out vec4 o; uniform vec3 uLight; uniform float uRange;
void main(){ o = vec4(length(vW-uLight)/uRange, 0.0, 0.0, 1.0); }`;

const VS_SEG = `#version 300 es
layout(location=0) in vec3 aP0; layout(location=1) in vec3 aP1; layout(location=2) in vec2 aW;
layout(location=3) in vec4 aC0; layout(location=4) in vec4 aC1;
uniform mat4 uVP; uniform vec2 uView; uniform float uPx;
out vec2 vLocal; out float vLen; out vec2 vR; out vec4 vC0, vC1;
void main(){
  int id = gl_VertexID;
  float end = (id==1||id==2||id==4) ? 1.0 : 0.0;
  float side = (id==2||id==4||id==5) ? 1.0 : -1.0;
  vec4 c0 = uVP*vec4(aP0,1.0), c1 = uVP*vec4(aP1,1.0);
  if(c0.w < 5.0 || c1.w < 5.0){ gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  vec2 s0 = c0.xy/c0.w*0.5*uView, s1 = c1.xy/c1.w*0.5*uView;
  vec2 dv = s1 - s0; float len = length(dv);
  vec2 dir = len > 0.01 ? dv/len : vec2(1.0,0.0);
  vec2 n = vec2(-dir.y, dir.x);
  float r0 = max(0.55, aW.x*uPx/c0.w*0.5), r1 = max(0.2, aW.y*uPx/c1.w*0.5);
  float rm = max(r0,r1) + 1.0;
  vec2 pos = mix(s0, s1, end) + dir*(end>0.5?rm:-rm) + n*side*rm;
  vec4 c = end>0.5 ? c1 : c0;
  vLocal = vec2(dot(pos-s0, dir), dot(pos-s0, n)); vLen = len; vR = vec2(r0, r1); vC0 = aC0; vC1 = aC1;
  gl_Position = vec4(pos/(0.5*uView)*c.w, c.z, c.w);
}`;
const FS_SEG = `#version 300 es
precision highp float;
in vec2 vLocal; in float vLen; in vec2 vR; in vec4 vC0, vC1; out vec4 o;
uniform float uAdd;
${SLAB}
void main(){
  depthClip();
  float t = vLen > 0.01 ? clamp(vLocal.x/vLen, 0.0, 1.0) : 0.0;
  float d = length(vec2(vLocal.x - t*vLen, vLocal.y));
  float r = mix(vR.x, vR.y, t);
  float k = smoothstep(r+0.7, r*0.25, d);
  if(k <= 0.001) discard;
  vec4 c = mix(vC0, vC1, t);
  vec3 v = c.rgb;
  vec3 col = vec3(1.0) - exp(-v*1.5);
  float a = c.a*k;
  o = vec4(col*a, uAdd > 0.5 ? 0.0 : a);
}`;

const FS_PEELCOMP = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main(){ o = texture(uTex, vUv); }`;

export class Scene3D {
  constructor(kit) {
    this.kit = kit;
    this.env = new Environment(kit);
    this.gpu = new Map();
    this.shadowSize = 2048;
    this.cubeSize = 768;
    this.segBuf = null;
  }
  progs() {
    const k = this.kit;
    return {
      mesh: k.program('mesh3d', VS_MESH, FS_MESH),
      depth: k.program('depthonly', VS_DEPTH, FS_DEPTH),
      seg: k.program('segments', VS_SEG, FS_SEG),
      comp: k.program('peelcomp', VS_FULL, FS_PEELCOMP),
    };
  }
  geometry(mesh) {
    let g = this.gpu.get(mesh);
    if (g) { this.gpu.delete(mesh); this.gpu.set(mesh, g); return g; }
    const gl = this.kit.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers = [];
    const attr = (loc, data, size) => {
      const b = gl.createBuffer();
      buffers.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(0, mesh.pos, 3);
    if (mesh.nrm) attr(1, mesh.nrm, 3);
    if (mesh.heat) attr(2, mesh.heat, 1);
    if (mesh.uv) attr(3, mesh.uv, 2);
    const ib = gl.createBuffer();
    buffers.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    g = { vao, buffers, count: mesh.idx.length, hasHeat: !!mesh.heat, hasNrm: !!mesh.nrm, bounds: meshBounds(mesh.pos) };
    this.gpu.set(mesh, g);
    while (this.gpu.size > 180) {
      const [key, old] = this.gpu.entries().next().value;
      this.gpu.delete(key);
      gl.deleteVertexArray(old.vao);
      old.buffers.forEach((b) => gl.deleteBuffer(b));
    }
    return g;
  }
  dummy() {
    if (this._dummy) return this._dummy;
    const gl = this.kit.gl;
    const depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, new Uint32Array([0xffffffff]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const cube = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
    for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const white = this.kit.texture(1, 1, { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE });
    this._dummy = { depth, cube, white };
    return this._dummy;
  }
  shadowDirTarget() {
    if (this._sd) return this._sd;
    const gl = this.kit.gl, S = this.shadowSize;
    const tex = this.kit.texture(S, S, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    this._sd = { fbo, tex };
    return this._sd;
  }
  shadowCubeTarget() {
    if (this._sc) return this._sc;
    const gl = this.kit.gl, S = this.cubeSize;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.R16F, S, S);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, S, S);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    this._sc = { fbo, tex };
    return this._sc;
  }
  drawGeo(item) {
    const gl = this.kit.gl;
    const g = this.geometry(item.mesh);
    gl.bindVertexArray(g.vao);
    if (!g.hasHeat) gl.vertexAttrib1f(2, 1);
    if (!g.hasNrm) gl.vertexAttrib3f(1, 0, 0, -1);
    gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
  worldBounds(items) {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const it of items) {
      const b = this.geometry(it.mesh).bounds;
      for (let c = 0; c < 8; c++) {
        const p = m4point(it.model, [c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]]);
        for (let d = 0; d < 3; d++) { min[d] = Math.min(min[d], p[d]); max[d] = Math.max(max[d], p[d]); }
      }
    }
    return { min, max };
  }
  renderShadows(lights, casters, receivers) {
    const gl = this.kit.gl;
    const info = { dirIndex: -1, pointIndex: -1, matrix: m4ident(), texel: 1 / this.shadowSize, cubeRange: 1, soft: 2 };
    if (!casters.length) return info;
    const P = this.progs();
    const di = lights.findIndex((l) => l.castShadow && l.type === 'directional');
    const pi = lights.findIndex((l) => l.castShadow && l.type === 'point');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (di >= 0) {
      const L = lights[di];
      const f = norm3(L.dir);
      let r = cross3(f, [0, -1, 0]);
      if (len3(r) < 1e-4) r = cross3(f, [0, 0, 1]);
      r = norm3(r);
      const d = cross3(f, r);
      // 范围：投射体包围盒（xy），接收体深度
      const cb = this.worldBounds(casters);
      const rb = receivers.length ? this.worldBounds(receivers) : cb;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [bb, isCaster] of [[cb, true], [rb, false]]) {
        for (let c = 0; c < 8; c++) {
          const p = [c & 1 ? bb.max[0] : bb.min[0], c & 2 ? bb.max[1] : bb.min[1], c & 4 ? bb.max[2] : bb.min[2]];
          if (isCaster) { const x = dot3(p, r), y = dot3(p, d); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          const z = dot3(p, f); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        }
      }
      const pad = 30;
      x0 -= pad; x1 += pad; y0 -= pad; y1 += pad; z0 -= 50; z1 += 50;
      // 限制范围避免超大接收面拉低精度
      const hw = Math.min((x1 - x0) / 2, 2600), hh = Math.min((y1 - y0) / 2, 2600), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const rows = [
        [r[0] / hw, r[1] / hw, r[2] / hw, -cx / hw],
        [-d[0] / hh, -d[1] / hh, -d[2] / hh, cy / hh],
        [(2 * f[0]) / (z1 - z0), (2 * f[1]) / (z1 - z0), (2 * f[2]) / (z1 - z0), (-2 * z0) / (z1 - z0) - 1],
        [0, 0, 0, 1],
      ];
      const m = new Float32Array(16);
      rows.forEach((row, ri) => { for (let c = 0; c < 4; c++) m[c * 4 + ri] = row[c]; });
      const t = this.shadowDirTarget();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(P.depth.prog);
      gl.uniformMatrix4fv(P.depth.u.uVP, false, m);
      for (const it of casters) { gl.uniformMatrix4fv(P.depth.u.uModel, false, it.model); this.drawGeo(it); }
      info.dirIndex = di;
      info.matrix = m;
      info.soft = 1 + (L.softness ?? 3) * 1.4;
    }
    if (pi >= 0) {
      const L = lights[pi];
      const range = 6000;
      const t = this.shadowCubeTarget();
      const dirs = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, this.cubeSize, this.cubeSize);
      gl.useProgram(P.depth.prog);
      gl.uniform3fv(P.depth.u.uLight, L.pos);
      gl.uniform1f(P.depth.u.uRange, range);
      const n = 5, far = range;
      for (let face = 0; face < 6; face++) {
        const [f, up] = dirs[face];
        const s = norm3(cross3(f, up)), u = cross3(s, f);
        const e = L.pos;
        const A = -(far + n) / (far - n), B = (-2 * far * n) / (far - n);
        const rows = [
          [s[0], s[1], s[2], -dot3(s, e)],
          [u[0], u[1], u[2], -dot3(u, e)],
          [-f[0] * A, -f[1] * A, -f[2] * A, dot3(f, e) * A + B],
          [f[0], f[1], f[2], -dot3(f, e)],
        ];
        const m = new Float32Array(16);
        rows.forEach((row, ri) => { for (let c = 0; c < 4; c++) m[c * 4 + ri] = row[c]; });
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, t.tex, 0);
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(P.depth.u.uVP, false, m);
        for (const it of casters) { gl.uniformMatrix4fv(P.depth.u.uModel, false, it.model); this.drawGeo(it); }
      }
      info.pointIndex = pi;
      info.cubeRange = range;
    }
    return info;
  }
  setupLights(u, scene, shadows) {
    const gl = this.kit.gl;
    const L = scene.lights.slice(0, MAXL);
    const pos = new Float32Array(MAXL * 4), col = new Float32Array(MAXL * 3), rng = new Float32Array(MAXL);
    L.forEach((l, i) => {
      if (l.type === 'directional') pos.set([-l.dir[0], -l.dir[1], -l.dir[2], 0], i * 4);
      else pos.set([l.pos[0], l.pos[1], l.pos[2], 1], i * 4);
      const k = (l.intensity / 100) * (l.type === 'directional' ? 2.6 : 5.0);
      col.set([l.color[0] * k, l.color[1] * k, l.color[2] * k], i * 3);
      rng[i] = l.range || 1500;
    });
    gl.uniform1i(u.uNumL, L.length);
    gl.uniform4fv(u.uLPos, pos);
    gl.uniform3fv(u.uLCol, col);
    gl.uniform1fv(u.uLRange, rng);
    gl.uniform1i(u.uDirShadow, shadows.dirIndex);
    gl.uniform1i(u.uPointShadow, shadows.pointIndex);
    gl.uniformMatrix4fv(u.uShadowMat, false, shadows.matrix);
    gl.uniform1f(u.uSoft, shadows.soft);
    gl.uniform1f(u.uTexel, shadows.texel);
    gl.uniform1f(u.uCubeRange, shadows.cubeRange);
  }
  bindSamplers(u, scene, shadows) {
    const gl = this.kit.gl;
    const d = this.dummy();
    const env = this.env.get(scene.env.preset);
    this.kit.tex(1, shadows.dirIndex >= 0 ? this.shadowDirTarget().tex : d.depth, u.uShadowDir);
    this.kit.tex(2, shadows.pointIndex >= 0 ? this.shadowCubeTarget().tex : d.cube, u.uShadowCube, gl.TEXTURE_CUBE_MAP);
    this.kit.tex(3, env.spec, u.uEnvSpec, gl.TEXTURE_CUBE_MAP);
    this.kit.tex(4, env.irr, u.uEnvIrr, gl.TEXTURE_CUBE_MAP);
    this.kit.tex(5, this.env.brdfLUT(), u.uLUT);
    gl.uniform1f(u.uEnvInt, scene.env.intensity / 100);
    gl.uniform1f(u.uEnvRot, (scene.env.rotation * Math.PI) / 180);
  }
  // pass: {clip:0|1|2, lo, hi, opq}
  drawItems(items, scene, shadows, cams, pass) {
    if (!items.length) return;
    const gl = this.kit.gl;
    const P = this.progs().mesh;
    gl.useProgram(P.prog);
    const u = P.u;
    this.setupLights(u, scene, shadows);
    this.bindSamplers(u, scene, shadows);
    const d = this.dummy();
    gl.uniform1i(u.uClip, pass.clip);
    gl.uniform1i(u.uUseLo, pass.lo ? 1 : 0);
    gl.uniform1i(u.uUseHi, pass.hi ? 1 : 0);
    this.kit.tex(6, pass.lo || d.white, u.uDepthLo);
    this.kit.tex(7, pass.hi || d.white, u.uDepthHi);
    this.kit.tex(8, pass.opq || d.white, u.uDepthOpq);
    for (const it of items) {
      const cam = cams[it.cam || 0];
      gl.uniformMatrix4fv(u.uVP, false, cam.vp);
      gl.uniform3fv(u.uEye, cam.eye);
      gl.uniformMatrix4fv(u.uModel, false, it.model);
      gl.uniformMatrix3fv(u.uNrmMat, false, m3normal(it.model));
      const m = it.material;
      gl.uniform1i(u.uShade, it.unlit ? 0 : it.flat ? 2 : 1);
      gl.uniform3fv(u.uBase, m.base);
      gl.uniform1f(u.uMetal, m.metallic ?? 0);
      gl.uniform1f(u.uRough, m.roughness ?? 0.6);
      gl.uniform1f(u.uOpacity, m.opacity ?? 1);
      gl.uniform3fv(u.uEmissive, m.emissive || [0, 0, 0]);
      gl.uniform1f(u.uTexAmt, m.texture || 0);
      gl.uniform1f(u.uHeatAmt, it.mesh.heat ? m.heatAmount ?? 0 : 0);
      gl.uniform1f(u.uSideCool, m.sideCool ?? 0);
      gl.uniform1i(u.uReceive, it.receiveShadow === false ? 0 : 1);
      gl.uniform1i(u.uUseMap, it.texture ? 1 : 0);
      this.kit.tex(0, it.texture || d.white, u.uMap);
      this.drawGeo(it);
    }
  }
  drawSegments(batches, cams, W, H, pass) {
    if (!batches.length) return;
    const gl = this.kit.gl;
    const P = this.progs().seg;
    gl.useProgram(P.prog);
    const u = P.u;
    const d = this.dummy();
    gl.uniform1i(u.uClip, pass.clip);
    gl.uniform1i(u.uUseLo, pass.lo ? 1 : 0);
    gl.uniform1i(u.uUseHi, pass.hi ? 1 : 0);
    this.kit.tex(6, pass.lo || d.white, u.uDepthLo);
    this.kit.tex(7, pass.hi || d.white, u.uDepthHi);
    this.kit.tex(8, pass.opq || d.white, u.uDepthOpq);
    gl.uniform2f(u.uView, W, H);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const b of batches) {
      if (!b.count) continue;
      const cam = cams[b.cam || 0];
      gl.uniformMatrix4fv(u.uVP, false, cam.vp);
      gl.uniform1f(u.uPx, cam.zoom * (W / cam.compW));
      gl.uniform1f(u.uAdd, b.blend === 'add' ? 1 : 0);
      if (!this.segBuf) {
        this.segBuf = gl.createBuffer();
        this.segVao = gl.createVertexArray();
        gl.bindVertexArray(this.segVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
        const stride = 16 * 4;
        const at = (loc, size, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4); gl.vertexAttribDivisor(loc, 1); };
        at(0, 3, 0); at(1, 3, 3); at(2, 2, 6); at(3, 4, 8); at(4, 4, 12);
      }
      gl.bindVertexArray(this.segVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
      gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.count * 16), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b.count);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }
  /**
   * scene: {opaque, transparent, additive, casters, particles, lights, env, cams:[cam0,cam1]}
   * 返回预乘的 sRGB 图像
   */
  render(scene, W, H) {
    const kit = this.kit, gl = kit.gl;
    const P = this.progs();
    const receivers = scene.opaque.filter((i) => i.receiveShadow !== false && !i.unlit);
    const shadows = this.renderShadows(scene.lights, scene.casters, receivers);
    const ms = kit.target(W, H, 'msaaDepth');
    kit.bind(ms, [0, 0, 0, 0]);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    this.drawItems(scene.opaque, scene, shadows, scene.cams, { clip: 0 });
    const opaque = kit.resolve(ms, 'colorDepth');
    kit.release(ms);
    // 深度剥离
    const peels = [];
    const layers = scene.transparent.reduce((n, it) => n + (it.planar ? 1 : 2), 0);
    const K = Math.min(PEEL, layers);
    for (let k = 0; k < K; k++) {
      const t = kit.target(W, H, 'colorDepth');
      kit.bind(t, [0, 0, 0, 0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      this.drawItems(scene.transparent, scene, shadows, scene.cams, { clip: 1, lo: k ? peels[k - 1].depth : null, opq: opaque.depth });
      peels.push(t);
    }
    const out = kit.target(W, H);
    kit.bind(out, [0, 0, 0, 0]);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.comp.prog);
    kit.tex(0, opaque.tex, P.comp.u.uTex);
    kit.full();
    const hasSlabStuff = scene.additive.length || scene.particles.some((b) => b.count);
    for (let k = K; k >= 0; k--) {
      if (hasSlabStuff) {
        const pass = { clip: 2, lo: k > 0 ? peels[k - 1].depth : null, hi: k < K ? peels[k].depth : null, opq: opaque.depth };
        kit.bind(out);
        gl.disable(gl.DEPTH_TEST);
        if (scene.additive.length) {
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.FUNC_ADD);
          gl.blendFunc(gl.ONE, gl.ONE);
          this.drawItems(scene.additive, scene, shadows, scene.cams, pass);
          gl.disable(gl.BLEND);
        }
        this.drawSegments(scene.particles, scene.cams, W, H, pass);
      }
      if (k > 0) {
        kit.bind(out);
        gl.disable(gl.DEPTH_TEST);
        kit.blend('over');
        gl.useProgram(P.comp.prog);
        kit.tex(0, peels[k - 1].tex, P.comp.u.uTex);
        kit.full();
        kit.blend(null);
      }
    }
    peels.forEach((t) => kit.release(t));
    kit.release(opaque);
    return out;
  }
}
export { sub3 };
