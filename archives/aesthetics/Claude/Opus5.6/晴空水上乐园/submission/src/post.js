// 渲染管线：不透明 → 复制颜色/深度 → 水面 → 透明与粒子 → 光晕、边缘光、调色。
// samples>1 时做子像素抖动累积，视频导出用它换取干净稳定的边缘。
import * as THREE from '../vendor/three/three.module.js';
import { FULLTRI } from './sky.js';
const FSV = /* glsl */`out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const H = 'precision highp float; in vec2 vUv;';
const LIN = 'uniform vec2 uNF; float linZ(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }';
const pass = (frag, uniforms, opt = {}) => { const m = new THREE.Mesh(FULLTRI, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FSV, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...opt })); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); s.u = uniforms; return s; };
const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const HALTON = Array.from({ length: 16 }, (_, i) => { const h = (n, b) => { let f = 1, r = 0; while (n > 0) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r; }; return [h(i + 1, 2) - 0.5, h(i + 1, 3) - 0.5]; });

export class Pipeline {
  constructor(renderer, shared) {
    this.r = renderer; this.shared = shared; this.w = this.h = 0; const v2 = () => ({ value: new THREE.Vector2() }), tx = () => ({ value: null }); this.nf = v2();
    this.copy = pass(`${H} ${LIN} uniform sampler2D tC, tD; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); a = vec4(texelFetch(tC, p, 0).rgb, 1.0); b = vec4(linZ(texelFetch(tD, p, 0).r), 0.0, 0.0, 1.0); }`, { tC: tx(), tD: tx(), uNF: this.nf });
    const down = first => pass(`${H} uniform sampler2D t; uniform vec2 px; out vec4 o; vec3 s(float x, float y){ vec3 c = min(texture(t, vUv + vec2(x, y) * px).rgb, vec3(6.0)); ${first ? 'float l = max(c.r, max(c.g, c.b)); float k = max(l - 0.92, 0.0); c *= (k * k / (k + 0.45)) / max(l, 1e-4);' : ''} return c; } void main(){ vec3 a = s(0.,0.) * 0.125 + (s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) * 0.125 + (s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.)) * 0.0625 + (s(-2.,-2.) + s(2.,-2.) + s(-2.,2.) + s(2.,2.)) * 0.03125; o = vec4(a, 1.0); }`, { t: tx(), px: v2() });
    this.d0 = down(true); this.d1 = down(false);
    this.up = pass(`${H} uniform sampler2D t; uniform vec2 px; uniform float k; out vec4 o; void main(){ vec3 c = texture(t, vUv).rgb * 0.25; c += (texture(t, vUv + vec2(px.x, 0.)).rgb + texture(t, vUv - vec2(px.x, 0.)).rgb + texture(t, vUv + vec2(0., px.y)).rgb + texture(t, vUv - vec2(0., px.y)).rgb) * 0.125; c += (texture(t, vUv + px).rgb + texture(t, vUv - px).rgb + texture(t, vUv + vec2(px.x, -px.y)).rgb + texture(t, vUv + vec2(-px.x, px.y)).rgb) * 0.0625; o = vec4(c * k, 1.0); }`, { t: tx(), px: v2(), k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.final = pass(`${H} ${LIN} uniform sampler2D tC, tD, tB; uniform vec2 px; uniform float uPx, uBloom, uW; out vec4 o;
      vec3 tone(vec3 c){ const float a = 0.72; vec3 x = max(c - a, 0.0); vec3 s = a + (1.0 - a) * (1.0 - exp(-x / (1.0 - a) * 0.92)); vec3 r = mix(c, s, step(a, c)); float m = max(c.r, max(c.g, c.b)); return mix(r, vec3(max(r.r, max(r.g, r.b))), smoothstep(1.35, 3.4, m) * 0.85); }
      void main(){ vec3 c = texture(tC, vUv).rgb; float d = linZ(texture(tD, vUv).r);
        // 边缘光：朝天空/阳光一侧，邻近像素明显更远时提亮
        float w = 1.35 * uPx; float th = 0.6 + d * 0.022; float r = 0.0; vec2 dir[4]; dir[0] = vec2(0.35, 1.0); dir[1] = vec2(-0.45, 0.9); dir[2] = vec2(0.95, 0.35); dir[3] = vec2(0.0, 1.7);
        for (int i = 0; i < 4; i++) { float q = linZ(texture(tD, vUv + dir[i] * w * px).r); r += smoothstep(th, th * 2.2, q - d); }
        r = clamp(r * 0.36, 0.0, 1.0) * (1.0 - smoothstep(260.0, 620.0, d)); c += (c * 0.42 + vec3(0.13, 0.145, 0.155)) * r;
        vec3 b = texture(tB, vUv).rgb; c += b * uBloom; c = tone(c * 1.02);
        float l = dot(c, vec3(0.299, 0.587, 0.114)); c = max(mix(vec3(l), c, 1.10), 0.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.10); c = c * 0.985 + vec3(0.010, 0.013, 0.018);
        o = vec4(clamp(c, 0.0, 1.0) * uW, uW); }`, { tC: tx(), tD: tx(), tB: tx(), px: v2(), uPx: shared.uPx, uNF: this.nf, uBloom: { value: 0.52 }, uW: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.out = pass(`${H} uniform sampler2D t; out vec4 o; float ig(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); } void main(){ vec3 c = texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb; c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); o = vec4(c + (ig(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`, { t: tx() });
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.dispose(); const HF = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const dt = new THREE.DepthTexture(w, h, THREE.FloatType); dt.minFilter = dt.magFilter = THREE.NearestFilter; this.main = new THREE.WebGLRenderTarget(w, h, { ...HF, samples: 4, depthTexture: dt, depthBuffer: true });
    this.cp = new THREE.WebGLRenderTarget(w, h, { ...HF, count: 2, depthBuffer: false }); const z = this.cp.textures[1]; z.type = THREE.FloatType; z.format = THREE.RedFormat; z.minFilter = z.magFilter = THREE.NearestFilter;
    this.acc = new THREE.WebGLRenderTarget(w, h, { ...HF, depthBuffer: false }); this.blooms = []; let a = w, b = h; for (let i = 0; i < 7; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.blooms.push(new THREE.WebGLRenderTarget(a, b, { ...HF, depthBuffer: false })); }
    this.shared.uRes.value.set(w, h); this.shared.uPx.value = h / 1080;
  }
  dispose() { for (const t of [this.main, this.cp, this.acc, ...(this.blooms || [])]) t?.dispose(); this.main?.depthTexture?.dispose(); }
  fs(p, target) { this.r.setRenderTarget(target); this.r.render(p, cam0); }
  // scenes: { opaque, water, trans }
  render(scenes, cam, samples = 1) {
    const r = this.r; r.autoClear = false; this.nf.value.set(cam.near, cam.far); r.setRenderTarget(this.acc); r.setClearColor(0, 0); r.clear(true, false, false); const px = this.shared;
    for (let i = 0; i < samples; i++) {
      if (samples > 1) cam.setViewOffset(this.w, this.h, HALTON[i][0], HALTON[i][1], this.w, this.h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); px.uJit.value = i;
      r.setRenderTarget(this.main); r.clear(true, true, false); r.render(scenes.opaque, cam);
      if (scenes.water) { this.copy.u.tC.value = this.main.texture; this.copy.u.tD.value = this.main.depthTexture; this.fs(this.copy, this.cp); px.uSceneC.value = this.cp.textures[0]; px.uSceneD.value = this.cp.textures[1]; r.setRenderTarget(this.main); r.render(scenes.water, cam); }
      if (scenes.trans) { r.setRenderTarget(this.main); r.render(scenes.trans, cam); }
      let src = this.main; this.blooms.forEach((b, k) => { const p = k ? this.d1 : this.d0; p.u.t.value = src.texture; p.u.px.value.set(1 / src.width, 1 / src.height); r.setRenderTarget(b); r.render(p, cam0); src = b; });
      const wt = [0.55, 0.62, 0.72, 0.80, 0.85, 0.85]; for (let k = this.blooms.length - 1; k > 0; k--) { this.up.u.t.value = this.blooms[k].texture; this.up.u.px.value.set(1 / this.blooms[k].width, 1 / this.blooms[k].height); this.up.u.k.value = wt[k - 1]; r.setRenderTarget(this.blooms[k - 1]); r.render(this.up, cam0); }
      const f = this.final.u; f.tC.value = this.main.texture; f.tD.value = this.main.depthTexture; f.tB.value = this.blooms[0].texture; f.px.value.set(1 / this.w, 1 / this.h); f.uW.value = 1 / samples; this.fs(this.final, this.acc);
    }
    cam.clearViewOffset(); this.out.u.t.value = this.acc.texture; this.fs(this.out, null);
  }
}
// 平行光阴影：全园静态一张（只画一次），动态物体一张小范围的
export class SunShadow {
  constructor(renderer, size, type) { const dt = new THREE.DepthTexture(size, size, type); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; this.size = size; this.r = renderer; this.rt = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: dt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000); this.m = new THREE.Matrix4(); }
  fit(sun, box) { // 把盒子的八个角投到光空间取紧包围
    const c = box.getCenter(new THREE.Vector3()); this.cam.position.copy(c).addScaledVector(sun, 400); this.cam.up.set(0, 0, -1); this.cam.lookAt(c); this.cam.updateMatrixWorld(); const b = new THREE.Box3(), p = new THREE.Vector3(); for (let i = 0; i < 8; i++) { p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(this.cam.matrixWorldInverse); b.expandByPoint(p); }
    Object.assign(this.cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: -b.max.z - 5, far: -b.min.z + 5 }); this.cam.updateProjectionMatrix(); this.m.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
  }
  focus(sun, c, half) { // 动态阴影：以关注点为中心，按纹素对齐避免闪烁
    this.cam.position.set(0, 0, 0).addScaledVector(sun, 200); this.cam.up.set(0, 0, -1); this.cam.lookAt(0, 0, 0); this.cam.updateMatrixWorld(); const p = c.clone().applyMatrix4(this.cam.matrixWorldInverse), t = 2 * half / this.size, x = Math.round(p.x / t) * t, y = Math.round(p.y / t) * t; Object.assign(this.cam, { left: x - half, right: x + half, bottom: y - half, top: y + half, near: -p.z - 160, far: -p.z + 160 }); this.cam.updateProjectionMatrix(); this.m.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
  }
  draw(scene) { const r = this.r; r.setRenderTarget(this.rt); r.setClearColor(0xffffff, 1); r.clear(true, true, false); r.render(scene, this.cam); r.setClearColor(0, 0); }
}
