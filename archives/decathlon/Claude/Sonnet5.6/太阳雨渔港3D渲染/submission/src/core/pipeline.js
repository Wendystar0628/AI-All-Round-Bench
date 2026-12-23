// 渲染管线：阴影 → 平面反射×2 → G-buffer → 描边/天空合成 → 透明层 → 泛光与调色
import * as THREE from 'three';
import { U, pickU } from './materials.js';
import { NOISE, ENV } from './glsl.js';
import { SUN, QUAY_Y, HALF, BASE_Y, PLINTH_H } from '../config.js';

const SHADOW_SIZE = 4096;
const NEAR_SIZE = 2048;

const FSQ_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function pass(fragmentShader, uniforms, o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: FSQ_VERT,
    fragmentShader: 'layout(location = 0) out highp vec4 oColor;\n' + fragmentShader,
    depthTest: !!o.depth,
    depthWrite: !!o.depth,
    depthFunc: THREE.AlwaysDepth,
  });
}

const COMPOSITE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor, tNormal, tDepth;
uniform mat4 uInvProj, uCamWorld;
uniform vec3 uCamPos;
uniform vec2 uTexel;
uniform float uLine, uNear, uFar, uAspect;
${NOISE}
${ENV}

float distAt(vec2 uv){ float d = texture(tDepth, uv).r; return (uNear * uFar) / (uFar - d * (uFar - uNear)); }

// 背景：淡青白的晴雨天空 + 薄云 + 底座落在“台面”上的柔影
vec3 background(vec2 uv){
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(mat3(uCamWorld) * (v.xyz / v.w));
  float az = atan(dir.x, -dir.z);
  float e = dir.y + 0.405;
  vec3 top = vec3(0.585, 0.800, 0.890);
  vec3 mid = vec3(0.775, 0.910, 0.935);
  vec3 low = vec3(0.915, 0.968, 0.962);
  vec3 c = mix(low, mid, smoothstep(0.02, 0.26, e));
  c = mix(c, top, smoothstep(0.24, 0.85, e));
  // 高处薄云丝：横向拉得很长
  vec2 wp = vec2(az * 1.35 + uTime * 0.005, e * 17.0 - az * 0.8);
  wp.y += (vnoise(vec2(az * 3.0 + 4.0, e * 5.0)) - 0.5) * 2.2;
  float w = fbm2(wp);
  float wisp = smoothstep(0.585, 0.600, w) * smoothstep(0.10, 0.28, e);
  c = mix(c, vec3(0.975, 0.995, 0.99), wisp * 0.62 + smoothstep(0.52, 0.585, w) * smoothstep(0.10, 0.28, e) * 0.16);
  float w2 = fbm2(vec2(az * 3.0 - uTime * 0.004 + 9.0, e * 30.0 + az * 1.3));
  c = mix(c, vec3(1.0, 0.995, 0.965), smoothstep(0.66, 0.672, w2) * smoothstep(0.16, 0.4, e) * 0.5);
  // 地平线处的积云：平底、圆团叠成，两层深浅
  const float CW = 6.2831853 / 11.0;
  float drift = az + uTime * 0.0035;
  float cell = floor(drift / CW);
  for (int n = -1; n <= 1; n++) {
    float id = mod(cell + float(n), 11.0);
    float h0 = hash12(vec2(id, 3.7)), h1 = hash12(vec2(id, 9.1));
    float center = (cell + float(n) + 0.5 + (h0 - 0.5) * 0.45) * CW;
    float size = 0.75 + h1 * 1.05;
    vec2 q = vec2(drift - center, e - (-0.004 + h0 * 0.024)) / size;
    float d = 1e3, dHi = 1e3;
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      float mid01 = 1.0 - abs(fi - 3.0) / 3.0;
      float hk = hash12(vec2(id + 0.5, fi * 1.7));
      vec2 cc = vec2((fi - 3.0) * 0.047 + (hk - 0.5) * 0.02, 0.008 + 0.052 * mid01 * hash12(vec2(fi, id + 2.0)));
      float rr = 0.020 + 0.032 * mid01 + hk * 0.010;
      d = min(d, length(q - cc) - rr);
      dHi = min(dHi, length(q - cc - vec2(-0.006, 0.010)) - rr * 0.80);
    }
    d = max(d, -q.y);
    float aa = 0.0022 / size;
    float body = 1.0 - smoothstep(-aa, aa, d);
    float hi = (1.0 - smoothstep(-aa, aa, dHi)) * smoothstep(0.012, 0.030, q.y);
    vec3 cloudC = mix(vec3(0.885, 0.953, 0.964), vec3(1.0, 1.0, 0.985), hi);
    c = mix(c, cloudC, body * 0.88);
  }
  // 地平线以下：远处泛着天光的海面薄霭
  if (e < 0.0) {
    float d = clamp(-e * 1.9, 0.0, 1.0);
    vec3 sea = mix(vec3(0.835, 0.935, 0.940), vec3(0.585, 0.765, 0.815), d);
    float st = vnoise(vec2(az * 9.0 + uTime * 0.02, e * 90.0 / (0.4 - e)));
    sea = mix(sea, vec3(0.955, 0.99, 0.985), step(0.72, st) * (1.0 - d) * 0.65);
    c = mix(c, sea, smoothstep(0.0, -0.012, e));
  }
  // 底座投在台面上的柔影
  float yb = ${(BASE_Y - PLINTH_H - 0.05).toFixed(2)};
  if (dir.y < -0.02 && uCamPos.y > yb) {
    vec3 p = uCamPos + dir * ((yb - uCamPos.y) / dir.y);
    vec2 q = abs(p.xz - vec2(-2.4, -2.6)) - vec2(${HALF.toFixed(1)});
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float s = 1.0 - smoothstep(-1.5, 7.0, sd);
    c *= mix(vec3(1.0), vec3(0.76, 0.85, 0.89), s * 0.85);
    float contact = 1.0 - smoothstep(-0.2, 1.4, length(max(abs(p.xz) - vec2(${HALF.toFixed(1)}), 0.0)));
    c *= mix(vec3(1.0), vec3(0.80, 0.87, 0.90), contact * 0.7);
  }
  // 云隙暖光
  float glow = 1.0 - smoothstep(0.0, 1.15, length((uv - vec2(0.86, 1.06)) * vec2(uAspect, 1.0)));
  c += vec3(0.11, 0.075, 0.0) * glow * glow * (1.0 - uDark);
  c *= mix(vec3(1.0), vec3(0.62, 0.71, 0.84), uDark);
  c *= mix(vec3(1.0), vec3(0.93, 0.955, 0.975), cloudShade(vec2(0.0)));
  return c;
}

void main(){
  vec4 col = texture(tColor, vUv);
  vec4 nc = texture(tNormal, vUv);
  float dr = texture(tDepth, vUv).r;
  bool sky = dr >= 0.9999999;
  float zc = distAt(vUv);
  vec2 o = uTexel * uLine;
  vec2 uL = vUv - vec2(o.x, 0.0), uR = vUv + vec2(o.x, 0.0), uD = vUv - vec2(0.0, o.y), uU = vUv + vec2(0.0, o.y);
  float zl = distAt(uL), zr = distAt(uR), zd = distAt(uD), zu = distAt(uU);
  if (sky) col = vec4(background(vUv), 1.0);

  // 轮廓线画在较远一侧（细物件保留本色，外缘描边）
  float wc = 1.0 / zc, wl = 1.0 / zl, wr = 1.0 / zr, wd = 1.0 / zd, wu = 1.0 / zu;
  float wmax = max(wc, max(max(wl, wr), max(wd, wu)));
  float lap = max(wl + wr - 2.0 * wc, wd + wu - 2.0 * wc) / wmax;
  float sil = smoothstep(0.0030, 0.0075, lap);
  float outline = 0.0;
  vec3 lineSrc = col.rgb;
  if (sil > 0.0) {
    vec2 near = uL; float zm = zl;
    if (zr < zm) { zm = zr; near = uR; }
    if (zd < zm) { zm = zd; near = uD; }
    if (zu < zm) { zm = zu; near = uU; }
    float lw = texture(tNormal, near).a;
    outline = sil * lw;
    lineSrc = texture(tColor, near).rgb;
    zc = zm;
  }
  // 棱线：法线突变
  if (!sky && outline < 0.5) {
    vec3 n0 = nc.xyz * 2.0 - 1.0;
    float dn = 0.0;
    if (abs(zr - zc) < 0.02 * zc) dn = max(dn, 1.0 - dot(n0, texture(tNormal, uR).xyz * 2.0 - 1.0));
    if (abs(zd - zc) < 0.02 * zc) dn = max(dn, 1.0 - dot(n0, texture(tNormal, uD).xyz * 2.0 - 1.0));
    float en = smoothstep(0.20, 0.45, dn) * nc.a * 0.62;
    if (en > outline) { outline = en; lineSrc = col.rgb; }
  }
  float fade = mix(1.0, 0.42, smoothstep(24.0, 85.0, zc));
  vec3 lc = min(lineSrc, vec3(1.0)) * vec3(0.30, 0.42, 0.52) + vec3(0.0, 0.015, 0.03);
  col.rgb = mix(col.rgb, lc, clamp(outline * fade, 0.0, 1.0) * 0.9);

  oColor = vec4(col.rgb, 1.0);
  gl_FragDepth = dr;
}
`;

const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel;
void main(){
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1) * 2.0 - 1.0, float(i >> 1) * 2.0 - 1.0);
    vec3 c = texture(tSrc, vUv + o * uTexel).rgb;
    float m = max(c.r, max(c.g, c.b));
    acc += c * max(m - 0.995, 0.0) / max(m, 0.001);
  }
  oColor = vec4(acc * 0.25 * 2.2, 1.0);
}
`;

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec3 c = texture(tSrc, vUv).rgb * 0.227;
  c += (texture(tSrc, vUv + uDir * 1.385).rgb + texture(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture(tSrc, vUv + uDir * 3.231).rgb + texture(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
  oColor = vec4(c, 1.0);
}
`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene, tBloomA, tBloomB;
uniform vec2 uTexel, uOut;
uniform float uScale, uAspect;
${NOISE}
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 fxaa(vec2 uv){
  vec3 m = texture(tScene, uv).rgb;
  float lM = lum(m);
  float lNW = lum(texture(tScene, uv + uTexel * vec2(-0.6, 0.6)).rgb), lNE = lum(texture(tScene, uv + uTexel * vec2(0.6, 0.6)).rgb);
  float lSW = lum(texture(tScene, uv + uTexel * vec2(-0.6, -0.6)).rgb), lSE = lum(texture(tScene, uv + uTexel * vec2(0.6, -0.6)).rgb);
  float mn = min(lM, min(min(lNW, lNE), min(lSW, lSE))), mx = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (mx - mn < 0.06) return m;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + 0.02), -3.0, 3.0) * uTexel;
  vec3 a = 0.5 * (texture(tScene, uv - dir / 6.0).rgb + texture(tScene, uv + dir / 6.0).rgb);
  return mix(m, a, 0.8);
}
void main(){
  vec3 c;
  if (uScale > 1.12) {
    // 超采样缩小
    c = texture(tScene, vUv + uOut * vec2(-0.125, -0.375)).rgb + texture(tScene, vUv + uOut * vec2(0.375, -0.125)).rgb
      + texture(tScene, vUv + uOut * vec2(0.125, 0.375)).rgb + texture(tScene, vUv + uOut * vec2(-0.375, 0.125)).rgb;
    c *= 0.25;
  } else c = fxaa(vUv);
  vec3 bloom = texture(tBloomA, vUv).rgb * 0.45 + texture(tBloomB, vUv).rgb * 0.55;
  c += bloom * vec3(1.0, 0.94, 0.82);
  // 高调水彩化：暗部抬起偏青、亮部偏暖、轻微增饱和
  float l = lum(c);
  c = mix(vec3(l), c, 1.09);
  c += vec3(0.004, 0.026, 0.036) * (1.0 - smoothstep(0.1, 0.65, l));
  c += vec3(0.014, 0.006, -0.012) * smoothstep(0.62, 1.0, l);
  c = (c - 0.5) * 1.035 + 0.512;
  // 高光肩部压缩
  vec3 over = max(c - 0.92, 0.0);
  c = min(c, 0.92) + 0.08 * (1.0 - exp(-over / 0.08));
  // 纸面颗粒与浅色晕边
  float g = hash12(floor(vUv / uOut / 1.0) + 13.0) - 0.5;
  float g2 = vnoise(vUv / uOut / 3.5) - 0.5;
  c += (g * 0.012 + g2 * 0.014) * (1.0 - smoothstep(0.85, 1.0, l));
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  float v = smoothstep(0.55, 1.15, length(q));
  c = mix(c, vec3(0.90, 0.965, 0.968), v * 0.14);
  oColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

export class Pipeline {
  constructor(renderer, scene, camera, water) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.water = water;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mirror = new THREE.PerspectiveCamera();
    this.size = new THREE.Vector2(1, 1);
    this.scale = 1;

    // ── 阴影 ──
    scene.traverse((o) => {
      if (o.isMesh && o.userData.castShadow && o.layers.mask === 1) o.layers.enable(2);
    });
    const sun = new THREE.Vector3(...SUN);
    const sc = new THREE.OrthographicCamera();
    sc.position.copy(sun).multiplyScalar(60);
    sc.lookAt(0, 0, 0);
    sc.updateMatrixWorld();
    const inv = sc.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    for (const x of [-HALF - 0.3, HALF + 0.3]) for (const y of [BASE_Y, 9.5]) for (const z of [-HALF - 0.3, HALF + 0.3]) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(inv));
    sc.left = box.min.x;
    sc.right = box.max.x;
    sc.bottom = box.min.y;
    sc.top = box.max.y;
    sc.near = -box.max.z - 1;
    sc.far = -box.min.z + 1;
    sc.updateProjectionMatrix();
    sc.layers.set(2);
    this.shadowCam = sc;
    const depthTarget = (size) => {
      const rt = new THREE.WebGLRenderTarget(size, size);
      rt.depthTexture = new THREE.DepthTexture(size, size);
      rt.depthTexture.compareFunction = THREE.LessEqualCompare;
      rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter;
      return rt;
    };
    this.shadowRT = depthTarget(SHADOW_SIZE);
    this.nearRT = depthTarget(NEAR_SIZE);
    this.lightInv = inv;
    this.nearCam = sc.clone();
    this.shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    U.uShadowTexel.value = 1 / SHADOW_SIZE;
    U.uShadowMatrix.value.copy(BIAS).multiply(sc.projectionMatrix).multiply(inv);
    U.uShadowMap.value = this.shadowRT.depthTexture;
    U.uShadowMapN.value = this.nearRT.depthTexture;

    this.dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.dummy.needsUpdate = true;

    this.compositeMat = pass(
      COMPOSITE,
      {
        ...pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain'),
        tColor: { value: null },
        tNormal: { value: null },
        tDepth: { value: null },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uTexel: { value: new THREE.Vector2() },
        uLine: { value: 1 },
        uNear: { value: 0.1 },
        uFar: { value: 100 },
        uAspect: { value: 1 },
      },
      { depth: true }
    );
    this.brightMat = pass(BRIGHT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.blurMat = pass(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.finalMat = pass(FINAL, {
      tScene: { value: null },
      tBloomA: { value: null },
      tBloomB: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uOut: { value: new THREE.Vector2() },
      uScale: { value: 1 },
      uAspect: { value: 1 },
    });
  }

  resize(outW, outH) {
    if (outW === this.size.x && outH === this.size.y && this.gRT) return;
    this.size.set(outW, outH);
    const scale = Math.min(2, Math.max(1, Math.sqrt(6.2e6 / (outW * outH))));
    this.scale = scale;
    const w = Math.round(outW * scale), h = Math.round(outH * scale);
    this.rw = w;
    this.rh = h;
    for (const rt of [this.gRT, this.sceneRT, this.reflRT, this.quayRT, ...(this.bloom ?? [])]) rt?.dispose();
    const HF = THREE.HalfFloatType;
    this.gRT = new THREE.WebGLRenderTarget(w, h, { count: 2, type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.gRT.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: HF });
    this.reflRT = new THREE.WebGLRenderTarget(Math.round(w * 0.5), Math.round(h * 0.5), { type: HF });
    this.quayRT = new THREE.WebGLRenderTarget(Math.round(w * 0.45), Math.round(h * 0.45), { type: HF });
    const bw = Math.max(1, Math.round(outW / 4)), bh = Math.max(1, Math.round(outH / 4));
    this.bloom = [
      new THREE.WebGLRenderTarget(bw, bh, { type: HF }),
      new THREE.WebGLRenderTarget(bw, bh, { type: HF }),
      new THREE.WebGLRenderTarget(Math.max(1, bw >> 1), Math.max(1, bh >> 1), { type: HF }),
      new THREE.WebGLRenderTarget(Math.max(1, bw >> 1), Math.max(1, bh >> 1), { type: HF }),
    ];
  }

  // 近景阴影框：以视线落点为中心、随距离缩放，并对齐到纹素避免闪动
  fitNearShadow() {
    const e = this.camera.matrixWorld.elements;
    const pos = new THREE.Vector3(e[12], e[13], e[14]);
    const fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
    let d = fwd.y < -0.03 ? (1.7 - pos.y) / fwd.y : 14;
    d = THREE.MathUtils.clamp(d, 1.2, 40);
    const span = THREE.MathUtils.clamp(d * 1.1, 5, 24);
    const focus = pos.addScaledVector(fwd, d).applyMatrix4(this.lightInv);
    const texel = span / NEAR_SIZE;
    const cx = Math.round(focus.x / texel) * texel, cy = Math.round(focus.y / texel) * texel;
    const c = this.nearCam;
    c.left = cx - span / 2;
    c.right = cx + span / 2;
    c.bottom = cy - span / 2;
    c.top = cy + span / 2;
    c.updateProjectionMatrix();
    U.uShadowSpanN.value = span;
    U.uShadowMatrixN.value.copy(BIAS).multiply(c.projectionMatrix).multiply(this.lightInv);
  }

  draw(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  // 以水平面 y = h 为镜面布置反射相机
  setMirror(h) {
    const cam = this.camera, m = this.mirror;
    const e = cam.matrixWorld.elements;
    const pos = new THREE.Vector3(e[12], e[13], e[14]);
    const fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
    const up = new THREE.Vector3(e[4], e[5], e[6]);
    const target = pos.clone().add(fwd);
    m.position.set(pos.x, 2 * h - pos.y, pos.z);
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(target.x, 2 * h - target.y, target.z);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(cam.projectionMatrix);
    m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    m.layers.set(0);
  }

  render() {
    const { renderer, scene, camera } = this;
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    renderer.autoClear = true;

    // 1 阴影
    scene.overrideMaterial = this.shadowMat;
    renderer.setRenderTarget(this.shadowRT);
    renderer.clear();
    renderer.render(scene, this.shadowCam);
    this.fitNearShadow();
    renderer.setRenderTarget(this.nearRT);
    renderer.clear();
    renderer.render(scene, this.nearCam);
    scene.overrideMaterial = null;

    // 2 水面反射  3 湿地面反射
    renderer.setClearColor(0x000000, 0);
    U.uReflQuay.value = this.dummy;
    this.setMirror(0);
    U.uClipY.value = 0.0;
    renderer.setRenderTarget(this.reflRT);
    renderer.render(scene, this.mirror);
    this.water.uniforms.uReflMat.value.copy(BIAS).multiply(this.mirror.projectionMatrix).multiply(this.mirror.matrixWorldInverse);

    this.setMirror(QUAY_Y);
    U.uClipY.value = QUAY_Y + 0.02;
    renderer.setRenderTarget(this.quayRT);
    renderer.render(scene, this.mirror);
    U.uReflQuayMat.value.copy(BIAS).multiply(this.mirror.projectionMatrix).multiply(this.mirror.matrixWorldInverse);
    U.uReflQuay.value = this.quayRT.texture;
    U.uClipY.value = -1000;
    this.water.uniforms.uRefl.value = this.reflRT.texture;

    // 4 G-buffer
    camera.layers.set(0);
    renderer.setRenderTarget(this.gRT);
    renderer.render(scene, camera);

    // 5 描边与天空合成
    const cu = this.compositeMat.uniforms;
    cu.tColor.value = this.gRT.textures[0];
    cu.tNormal.value = this.gRT.textures[1];
    cu.tDepth.value = this.gRT.depthTexture;
    cu.uInvProj.value.copy(camera.projectionMatrixInverse);
    cu.uCamWorld.value.copy(camera.matrixWorld);
    cu.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    cu.uTexel.value.set(1 / this.rw, 1 / this.rh);
    cu.uLine.value = Math.max(1, this.rh / 1250);
    cu.uNear.value = camera.near;
    cu.uFar.value = camera.far;
    cu.uAspect.value = camera.aspect;
    this.draw(this.compositeMat, this.sceneRT);

    // 6 透明层
    renderer.autoClear = false;
    camera.layers.set(1);
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.autoClear = true;

    // 7 泛光
    const [a, b, c, d] = this.bloom;
    this.brightMat.uniforms.tSrc.value = this.sceneRT.texture;
    this.brightMat.uniforms.uTexel.value.set(1 / this.rw, 1 / this.rh);
    this.draw(this.brightMat, a);
    const blur = (src, dst, x, y) => {
      this.blurMat.uniforms.tSrc.value = src.texture;
      this.blurMat.uniforms.uDir.value.set(x / src.width, y / src.height);
      this.draw(this.blurMat, dst);
    };
    blur(a, b, 1, 0);
    blur(b, a, 0, 1);
    blur(a, c, 2, 0);
    blur(c, d, 0, 1.6);
    blur(d, c, 1.6, 0);

    // 8 调色输出
    const fu = this.finalMat.uniforms;
    fu.tScene.value = this.sceneRT.texture;
    fu.tBloomA.value = a.texture;
    fu.tBloomB.value = c.texture;
    fu.uTexel.value.set(1 / this.rw, 1 / this.rh);
    fu.uOut.value.set(1 / this.size.x, 1 / this.size.y);
    fu.uScale.value = this.scale;
    fu.uAspect.value = camera.aspect;
    this.draw(this.finalMat, null);
    scene.matrixWorldAutoUpdate = true;
  }
}
