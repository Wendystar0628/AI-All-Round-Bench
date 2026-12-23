// 二维图像处理：拷贝、模糊、发光、投影、色彩、蒙版合并、轨道遮罩、混合模式
import { VS_FULL } from './gl.js';

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
`;

const FS_BLIT = `${HEAD}
uniform sampler2D uTex; uniform float uOpacity;
void main(){ o = texture(uTex, vUv) * uOpacity; }`;

const FS_BLUR = `${HEAD}
uniform sampler2D uTex; uniform vec2 uDir; uniform float uSigma; uniform int uRadius;
vec4 samp(vec2 uv){ if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) return vec4(0.0); return texture(uTex, uv); }
void main(){
  vec4 sum = texture(uTex, vUv); float ws = 1.0;
  float k = -0.5/(uSigma*uSigma);
  for(int i=1;i<=uRadius;i++){
    float w = exp(k*float(i*i));
    sum += (samp(vUv+uDir*float(i)) + samp(vUv-uDir*float(i))) * w;
    ws += 2.0*w;
  }
  o = sum/ws;
}`;

const FS_THRESH = `${HEAD}
uniform sampler2D uTex; uniform float uTh;
void main(){ vec4 c = texture(uTex, vUv); float m = max(c.r, max(c.g, c.b)); o = c * smoothstep(uTh-0.1, uTh+0.12, m); }`;

const FS_GLOW = `${HEAD}
uniform sampler2D uSrc; uniform sampler2D uGlow; uniform float uIntensity; uniform vec3 uTint;
void main(){
  vec4 s = texture(uSrc, vUv); vec4 g = texture(uGlow, vUv);
  vec3 gc = g.rgb * uIntensity * uTint;
  float ga = clamp(max(gc.r, max(gc.g, gc.b)), 0.0, 1.0);
  o = vec4(s.rgb + gc, clamp(s.a + (1.0 - s.a) * ga * 0.6, 0.0, 1.0));
}`;

const FS_SHADOW = `${HEAD}
uniform sampler2D uSrc; uniform sampler2D uBlur; uniform vec2 uOff; uniform vec3 uColor; uniform float uOpacity;
void main(){
  vec4 s = texture(uSrc, vUv);
  vec2 uv = vUv - uOff;
  float a = (uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) ? 0.0 : texture(uBlur, uv).a * uOpacity;
  o = s + vec4(uColor * a, a) * (1.0 - s.a);
}`;

const FS_COLOR = `${HEAD}
uniform sampler2D uTex; uniform int uMode; uniform vec3 uA; uniform vec3 uColor; uniform float uSeed; uniform vec2 uSize;
vec3 rgb2hsl(vec3 c){
  float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), l=(mx+mn)*0.5, d=mx-mn;
  if(d<1e-5) return vec3(0.0,0.0,l);
  float s = d/(1.0-abs(2.0*l-1.0)+1e-5);
  float h = mx==c.r ? mod((c.g-c.b)/d,6.0) : mx==c.g ? (c.b-c.r)/d+2.0 : (c.r-c.g)/d+4.0;
  return vec3(h/6.0, clamp(s,0.0,1.0), l);
}
vec3 hsl2rgb(vec3 c){
  vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0, 0.0, 1.0);
  return c.z + c.y*(rgb-0.5)*(1.0-abs(2.0*c.z-1.0));
}
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  vec4 t = texture(uTex, vUv);
  vec3 c = t.a > 1e-5 ? t.rgb / t.a : t.rgb;
  float a = t.a;
  if(uMode==0){
    vec3 h = rgb2hsl(clamp(c,0.0,1.0));
    h.x = fract(h.x + uA.x/360.0);
    h.y = clamp(h.y*(1.0+uA.y/100.0), 0.0, 1.0);
    h.z = uA.z>0.0 ? mix(h.z,1.0,uA.z/100.0) : h.z*(1.0+uA.z/100.0);
    c = hsl2rgb(h);
  } else if(uMode==1){
    float k = uA.y/100.0;
    c = (c-0.5)*(k>=0.0 ? 1.0+k*1.6 : 1.0+k) + 0.5 + uA.x/100.0;
    c = max(c, vec3(0.0));
  } else if(uMode==2){
    c = mix(c, uColor, uA.x/100.0);
  } else if(uMode==3){
    float n = hash(floor(vUv*uSize) + uSeed*17.0) - 0.5;
    c = max(c + n*uA.x/100.0, vec3(0.0));
  }
  o = vec4(c*a, a);
}`;

const FS_MASKCOMB = `${HEAD}
uniform sampler2D uPrev; uniform sampler2D uMask; uniform int uMode; uniform bool uInv; uniform float uOpacity; uniform float uInit;
void main(){
  float p = uInit >= 0.0 ? uInit : texture(uPrev, vUv).a;
  float m = texture(uMask, vUv).a;
  if(uInv) m = 1.0 - m;
  m *= uOpacity;
  float r = uMode==0 ? p + m - p*m : uMode==1 ? p*(1.0-m) : uMode==2 ? p*m : abs(p-m);
  o = vec4(r);
}`;

const FS_MATTE = `${HEAD}
uniform sampler2D uTex; uniform sampler2D uMatte; uniform int uMode;
void main(){
  vec4 c = texture(uTex, vUv); vec4 m = texture(uMatte, vUv);
  float lum = dot(m.rgb, vec3(0.2126,0.7152,0.0722)); // 预乘亮度 = 亮度*alpha
  float k = uMode==0 ? m.a : uMode==1 ? 1.0-m.a : uMode==2 ? clamp(lum,0.0,1.0) : uMode==3 ? 1.0-clamp(lum,0.0,1.0) : m.a;
  o = c * k;
}`;

const FS_BLEND = `${HEAD}
uniform sampler2D uSrc; uniform sampler2D uDst; uniform int uMode; uniform float uOpacity;
vec3 blendf(vec3 b, vec3 s){
  if(uMode==1) return min(b + s, vec3(1.0));
  if(uMode==2) return b + s - b*s;
  if(uMode==3) return b * s;
  if(uMode==4) return mix(2.0*b*s, 1.0 - 2.0*(1.0-b)*(1.0-s), step(0.5, b));
  return s;
}
void main(){
  vec4 s = texture(uSrc, vUv) * uOpacity; vec4 d = texture(uDst, vUv);
  vec3 cs = s.a>1e-5 ? clamp(s.rgb/s.a, 0.0, 1.0) : vec3(0.0);
  vec3 cb = d.a>1e-5 ? clamp(d.rgb/d.a, 0.0, 1.0) : vec3(0.0);
  vec3 co = s.rgb*(1.0-d.a) + d.rgb*(1.0-s.a) + s.a*d.a*blendf(cb, cs);
  // alpha 为零而带颜色的像素按相加处理（发光边缘）
  if(s.a<=1e-5) co = d.rgb + s.rgb;
  o = vec4(co, s.a + d.a*(1.0-s.a));
}`;

const FS_MIX = `${HEAD}
uniform sampler2D uA; uniform sampler2D uB; uniform sampler2D uMask; uniform bool uUseMask; uniform float uK;
void main(){
  float k = uK * (uUseMask ? texture(uMask, vUv).a : 1.0);
  o = mix(texture(uA, vUv), texture(uB, vUv), k);
}`;

const FS_PRESENT = `${HEAD}
uniform sampler2D uTex; uniform float uChecker; uniform vec2 uSize;
void main(){
  vec4 c = texture(uTex, vUv);
  vec2 q = floor(vUv*uSize/12.0);
  vec3 bg = mod(q.x+q.y,2.0)<1.0 ? vec3(0.23) : vec3(0.31);
  if(uChecker < 0.5) bg = vec3(0.0);
  vec3 rgb = c.rgb + bg*(1.0-c.a);
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
  o = vec4(rgb + (n-0.5)/255.0, 1.0);
}`;

export const BLEND_IDS = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };

export class Filters {
  constructor(kit) {
    this.kit = kit;
  }
  prog(name, fs) { return this.kit.program(name, VS_FULL, fs); }
  pass(name, fs, out, setup, clear = true) {
    const { kit } = this;
    const gl = kit.gl;
    const p = this.prog(name, fs);
    kit.bind(out, clear ? [0, 0, 0, 0] : null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(p.prog);
    setup(p.u, gl);
    kit.full();
  }
  copy(src, out, opacity = 1, blend = null) {
    this.kit.blend(blend);
    this.pass('blit', FS_BLIT, out, (u, gl) => { this.kit.tex(0, src.tex, u.uTex); gl.uniform1f(u.uOpacity, opacity); }, !blend);
    this.kit.blend(null);
    return out;
  }
  clone(src) { const t = this.kit.target(src.w, src.h); return this.copy(src, t); }
  // 高斯模糊，sigma 以像素计
  blur(src, sigma) {
    const { kit } = this;
    if (sigma < 0.3) return this.clone(src);
    let f = 1;
    while (sigma / f > 5.5 && f < 32) f *= 2;
    let cur = src;
    const temps = [];
    for (let k = 2; k <= f; k *= 2) {
      const t = kit.target(Math.ceil(src.w / k), Math.ceil(src.h / k));
      this.copy(cur, t);
      temps.push(t);
      cur = t;
    }
    const s = sigma / f, radius = Math.min(18, Math.ceil(s * 3));
    const w = cur.w, h = cur.h;
    const a = kit.target(w, h), b = kit.target(w, h);
    const run = (from, to, dx, dy) => this.pass('blur', FS_BLUR, to, (u, gl) => {
      kit.tex(0, from.tex, u.uTex);
      gl.uniform2f(u.uDir, dx, dy); gl.uniform1f(u.uSigma, s); gl.uniform1i(u.uRadius, radius);
    });
    run(cur, a, 1 / w, 0);
    run(a, b, 0, 1 / h);
    kit.release(a);
    temps.forEach((t) => kit.release(t));
    if (f === 1) return b;
    const out = kit.target(src.w, src.h);
    this.copy(b, out);
    kit.release(b);
    return out;
  }
  // 依次应用效果。input 会被释放，返回新目标
  effects(input, list, scale, seed = 0) {
    const { kit } = this;
    let cur = input;
    for (const e of list) {
      let out = null;
      if (e.type === 'blur') {
        if (e.radius <= 0.05) continue;
        out = this.blur(cur, (e.radius * scale) / 2);
      } else if (e.type === 'glow') {
        if (e.intensity <= 0) continue;
        const th = kit.target(cur.w, cur.h);
        this.pass('thresh', FS_THRESH, th, (u, gl) => { kit.tex(0, cur.tex, u.uTex); gl.uniform1f(u.uTh, e.threshold / 100); });
        const b1 = this.blur(th, (e.radius * scale) / 2);
        const b2 = this.blur(th, (e.radius * scale) / 7);
        this.copy(b2, b1, 0.8, 'add');
        out = kit.target(cur.w, cur.h);
        this.pass('glow', FS_GLOW, out, (u, gl) => {
          kit.tex(0, cur.tex, u.uSrc); kit.tex(1, b1.tex, u.uGlow);
          gl.uniform1f(u.uIntensity, (e.intensity / 100) * 0.8); gl.uniform3f(u.uTint, e.tint[0], e.tint[1], e.tint[2]);
        });
        kit.release(th); kit.release(b1); kit.release(b2);
      } else if (e.type === 'shadow') {
        const b = this.blur(cur, (e.softness * scale) / 2);
        out = kit.target(cur.w, cur.h);
        const a = (e.angle * Math.PI) / 180;
        this.pass('shadow', FS_SHADOW, out, (u, gl) => {
          kit.tex(0, cur.tex, u.uSrc); kit.tex(1, b.tex, u.uBlur);
          gl.uniform2f(u.uOff, (Math.sin(a) * e.distance * scale) / cur.w, (Math.cos(a) * e.distance * scale) / cur.h);
          gl.uniform3f(u.uColor, e.color[0], e.color[1], e.color[2]); gl.uniform1f(u.uOpacity, e.opacity / 100);
        });
        kit.release(b);
      } else if (e.type === 'hsl' || e.type === 'brightness' || e.type === 'fill' || e.type === 'noise') {
        const mode = { hsl: 0, brightness: 1, fill: 2, noise: 3 }[e.type];
        const A = e.type === 'hsl' ? [e.hue, e.saturation, e.lightness] : e.type === 'brightness' ? [e.brightness, e.contrast, 0] : [e.amount, 0, 0];
        out = kit.target(cur.w, cur.h);
        this.pass('color', FS_COLOR, out, (u, gl) => {
          kit.tex(0, cur.tex, u.uTex); gl.uniform1i(u.uMode, mode); gl.uniform3f(u.uA, A[0], A[1], A[2]);
          const c = e.color || [0, 0, 0];
          gl.uniform3f(u.uColor, c[0], c[1], c[2]); gl.uniform1f(u.uSeed, seed); gl.uniform2f(u.uSize, cur.w, cur.h);
        });
      } else continue;
      kit.release(cur);
      cur = out;
    }
    return cur;
  }
  maskCombine(prev, mask, mode, inverted, opacity, init) {
    const out = this.kit.target(mask.w, mask.h);
    const ids = { add: 0, subtract: 1, intersect: 2, difference: 3 };
    this.pass('maskcomb', FS_MASKCOMB, out, (u, gl) => {
      this.kit.tex(0, (prev || mask).tex, u.uPrev); this.kit.tex(1, mask.tex, u.uMask);
      gl.uniform1i(u.uMode, ids[mode] ?? 0); gl.uniform1i(u.uInv, inverted ? 1 : 0); gl.uniform1f(u.uOpacity, opacity); gl.uniform1f(u.uInit, init);
    });
    return out;
  }
  matte(src, matte, mode) {
    const out = this.kit.target(src.w, src.h);
    const ids = { alpha: 0, alphaInv: 1, luma: 2, lumaInv: 3 };
    this.pass('matte', FS_MATTE, out, (u, gl) => { this.kit.tex(0, src.tex, u.uTex); this.kit.tex(1, matte.tex, u.uMatte); gl.uniform1i(u.uMode, ids[mode] ?? 0); });
    return out;
  }
  blendModes(src, dst, mode, opacity) {
    const out = this.kit.target(dst.w, dst.h);
    this.pass('blend', FS_BLEND, out, (u, gl) => { this.kit.tex(0, src.tex, u.uSrc); this.kit.tex(1, dst.tex, u.uDst); gl.uniform1i(u.uMode, BLEND_IDS[mode] || 0); gl.uniform1f(u.uOpacity, opacity); });
    return out;
  }
  mix(a, b, k, mask) {
    const out = this.kit.target(a.w, a.h);
    this.pass('mix', FS_MIX, out, (u, gl) => {
      this.kit.tex(0, a.tex, u.uA); this.kit.tex(1, b.tex, u.uB); this.kit.tex(2, (mask || a).tex, u.uMask);
      gl.uniform1i(u.uUseMask, mask ? 1 : 0); gl.uniform1f(u.uK, k);
    });
    return out;
  }
  present(src, checker) {
    const gl = this.kit.gl;
    const p = this.prog('present', FS_PRESENT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p.prog);
    this.kit.tex(0, src.tex, p.u.uTex);
    gl.uniform1f(p.u.uChecker, checker ? 1 : 0);
    gl.uniform2f(p.u.uSize, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.kit.full();
  }
}
