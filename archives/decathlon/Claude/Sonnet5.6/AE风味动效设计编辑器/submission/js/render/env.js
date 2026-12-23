// 程序化环境：环境函数 → 预滤波高光立方图、漫反射立方图、BRDF 查找表
import { VS_FULL } from './gl.js';

export const ENV_PRESETS = { forge: '锻造炉', studio: '柔光棚', sunset: '黄昏', night: '冷夜' };
const IDS = { forge: 0, studio: 1, sunset: 2, night: 3 };

// 世界坐标沿用合成坐标系：x 右、y 下、z 向内
const ENV_GLSL = `
uniform int uPreset;
float softbox(vec3 d, vec3 c, float w, float h, float soft){
  c = normalize(c);
  float f = dot(d, c);
  if(f <= 0.0) return 0.0;
  vec3 up = abs(c.y) > 0.95 ? vec3(0.0,0.0,1.0) : vec3(0.0,1.0,0.0);
  vec3 r = normalize(cross(up, c)), u = cross(c, r);
  vec2 q = vec2(dot(d, r), dot(d, u)) / f;
  vec2 a = abs(q) / vec2(w, h);
  float m = max(a.x, a.y);
  return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, m);
}
vec3 envColor(vec3 d){
  d = normalize(d);
  float up = -d.y;
  vec3 c;
  if(uPreset == 0){
    c = mix(vec3(0.050,0.028,0.018), vec3(0.018,0.022,0.035), smoothstep(-0.25,0.55,up));
    c += vec3(1.9,0.62,0.16) * pow(max(dot(d, normalize(vec3(-0.75,0.62,-0.2))),0.0), 7.0);
    c += vec3(0.9,0.22,0.05) * pow(max(dot(d, normalize(vec3(0.35,0.9,0.1))),0.0), 4.0) * 0.6;
    c += vec3(0.35,0.62,1.1) * softbox(d, vec3(0.85,-0.45,0.15), 0.34, 0.7, 0.35) * 2.0;
    c += vec3(1.0,0.93,0.84) * softbox(d, vec3(-0.45,-0.62,-0.66), 0.42, 0.26, 0.5) * 2.6;
    c += vec3(0.75,0.8,0.9) * softbox(d, vec3(0.15,-0.2,-0.97), 0.75, 0.07, 0.8) * 0.9;
    c += vec3(1.0,0.5,0.2) * softbox(d, vec3(-0.98,0.05,0.1), 0.12, 0.9, 0.4) * 1.3;
  } else if(uPreset == 1){
    c = mix(vec3(0.22,0.2,0.19), vec3(0.55,0.6,0.68), smoothstep(-0.2,0.8,up));
    c += vec3(1.0,0.98,0.95) * softbox(d, vec3(-0.5,-0.6,-0.62), 0.5, 0.35, 0.35) * 3.2;
    c += vec3(0.9,0.95,1.0) * softbox(d, vec3(0.8,-0.3,-0.3), 0.18, 0.8, 0.3) * 1.8;
    c += vec3(1.0) * softbox(d, vec3(0.0,-1.0,0.0), 0.8, 0.8, 0.5) * 1.2;
  } else if(uPreset == 2){
    c = mix(vec3(0.09,0.05,0.06), vec3(0.12,0.16,0.34), smoothstep(-0.05,0.6,up));
    c += vec3(2.6,1.05,0.35) * exp(-abs(up - 0.04)*14.0) * pow(max(dot(d, normalize(vec3(-0.7,0.0,-0.5))),0.0), 3.0);
    c += vec3(1.0,0.5,0.55) * exp(-abs(up - 0.12)*6.0) * 0.35;
    c += vec3(0.7,0.8,1.2) * softbox(d, vec3(0.6,-0.7,-0.2), 0.3, 0.3, 0.6);
  } else {
    c = mix(vec3(0.012,0.014,0.02), vec3(0.035,0.055,0.11), smoothstep(-0.1,0.9,up));
    c += vec3(0.55,0.7,1.1) * softbox(d, vec3(0.55,-0.7,-0.45), 0.14, 0.14, 0.5) * 5.0;
    c += vec3(0.2,0.3,0.6) * softbox(d, vec3(-0.9,-0.1,0.2), 0.2, 0.8, 0.6);
  }
  return c;
}
`;

const FACE = `
uniform int uFace; uniform float uSize;
vec3 faceDir(){
  vec2 st = gl_FragCoord.xy / uSize; float u = st.x*2.0-1.0, v = st.y*2.0-1.0;
  if(uFace==0) return vec3(1.0,-v,-u);
  if(uFace==1) return vec3(-1.0,-v,u);
  if(uFace==2) return vec3(u,1.0,v);
  if(uFace==3) return vec3(u,-1.0,-v);
  if(uFace==4) return vec3(u,-v,1.0);
  return vec3(-u,-v,-1.0);
}
`;
const HAMMERSLEY = `
float radicalInverse(uint b){ b=(b<<16u)|(b>>16u); b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u); b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u); b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u); b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u); return float(b)*2.3283064365386963e-10; }
vec3 ggxSample(vec2 xi, vec3 N, float a){
  float phi = 6.28318530718*xi.x;
  float ct = sqrt((1.0-xi.y)/(1.0+(a*a-1.0)*xi.y)), st = sqrt(1.0-ct*ct);
  vec3 H = vec3(cos(phi)*st, sin(phi)*st, ct);
  vec3 up = abs(N.z)<0.99 ? vec3(0.0,0.0,1.0) : vec3(1.0,0.0,0.0);
  vec3 T = normalize(cross(up,N)), B = cross(N,T);
  return T*H.x + B*H.y + N*H.z;
}
`;
const FS_PREFILTER = `#version 300 es
precision highp float; out vec4 o;
uniform float uRough;
${ENV_GLSL}${FACE}${HAMMERSLEY}
void main(){
  vec3 N = normalize(faceDir());
  if(uRough < 0.02){ o = vec4(envColor(N), 1.0); return; }
  float a = uRough*uRough;
  vec3 sum = vec3(0.0); float w = 0.0;
  const uint CNT = 256u;
  for(uint i=0u;i<CNT;i++){
    vec3 H = ggxSample(vec2(float(i)/float(CNT), radicalInverse(i)), N, a);
    vec3 L = 2.0*dot(N,H)*H - N;
    float nl = dot(N,L);
    if(nl>0.0){ sum += envColor(L)*nl; w += nl; }
  }
  o = vec4(sum/max(w,1e-4), 1.0);
}`;
const FS_IRR = `#version 300 es
precision highp float; out vec4 o;
${ENV_GLSL}${FACE}${HAMMERSLEY}
void main(){
  vec3 N = normalize(faceDir());
  vec3 up = abs(N.z)<0.99 ? vec3(0.0,0.0,1.0) : vec3(1.0,0.0,0.0);
  vec3 T = normalize(cross(up,N)), B = cross(N,T);
  vec3 sum = vec3(0.0);
  const uint CNT = 512u;
  for(uint i=0u;i<CNT;i++){
    float r = sqrt(float(i)/float(CNT) + 0.5/float(CNT)), phi = 6.28318530718*radicalInverse(i);
    vec3 L = T*(r*cos(phi)) + B*(r*sin(phi)) + N*sqrt(max(0.0,1.0-r*r));
    sum += envColor(L);
  }
  o = vec4(sum/float(CNT), 1.0);
}`;
const FS_LUT = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
${HAMMERSLEY}
float G1(float c, float k){ return c/(c*(1.0-k)+k); }
void main(){
  float NoV = max(vUv.x, 0.004), rough = vUv.y;
  vec3 V = vec3(sqrt(1.0-NoV*NoV), 0.0, NoV), N = vec3(0.0,0.0,1.0);
  float A = 0.0, B = 0.0, a = rough*rough, k = a/2.0;
  const uint CNT = 512u;
  for(uint i=0u;i<CNT;i++){
    vec3 H = ggxSample(vec2(float(i)/float(CNT), radicalInverse(i)), N, a);
    vec3 L = 2.0*dot(V,H)*H - V;
    float NoL = L.z, NoH = max(H.z,0.0), VoH = max(dot(V,H),0.0);
    if(NoL>0.0){
      float G = G1(NoL,k)*G1(NoV,k);
      float Gv = G*VoH/max(NoH*NoV,1e-5);
      float Fc = pow(1.0-VoH, 5.0);
      A += (1.0-Fc)*Gv; B += Fc*Gv;
    }
  }
  o = vec4(A/float(CNT), B/float(CNT), 0.0, 1.0);
}`;

export const SPEC_MIPS = 6;

export class Environment {
  constructor(kit) {
    this.kit = kit;
    this.cache = new Map();
    this.lut = null;
  }
  cube(size, mips) {
    const gl = this.kit.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, mips, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  renderCube(tex, prog, size, mip, preset, extra) {
    const gl = this.kit.gl;
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.useProgram(prog.prog);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.viewport(0, 0, size, size);
    gl.uniform1i(prog.u.uPreset, preset);
    gl.uniform1f(prog.u.uSize, size);
    if (extra) extra(prog.u);
    for (let f = 0; f < 6; f++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, tex, mip);
      gl.uniform1i(prog.u.uFace, f);
      this.kit.full();
    }
    gl.deleteFramebuffer(fbo);
  }
  get(name) {
    let e = this.cache.get(name);
    if (e) return e;
    const gl = this.kit.gl;
    const preset = IDS[name] ?? 1;
    const spec = this.cube(128, SPEC_MIPS);
    const pf = this.kit.program('prefilter', VS_FULL, FS_PREFILTER);
    for (let m = 0; m < SPEC_MIPS; m++) this.renderCube(spec, pf, 128 >> m, m, preset, (u) => gl.uniform1f(u.uRough, m / (SPEC_MIPS - 1)));
    const irr = this.cube(32, 1);
    this.renderCube(irr, this.kit.program('irradiance', VS_FULL, FS_IRR), 32, 0, preset);
    e = { spec, irr };
    this.cache.set(name, e);
    return e;
  }
  brdfLUT() {
    if (this.lut) return this.lut;
    const t = this.kit.target(128, 128, 'color');
    const p = this.kit.program('brdflut', VS_FULL, FS_LUT);
    const gl = this.kit.gl;
    this.kit.bind(t, [0, 0, 0, 0]);
    gl.disable(gl.BLEND);
    gl.useProgram(p.prog);
    this.kit.full();
    this.lut = t.tex;
    return this.lut;
  }
}
