// post.js — render pipeline: shadow map, planar reflections (water / puddles), MRT main pass
// (colour + normal), bloom and the toon composite (edge lines from depth + normal discontinuities).
import * as THREE from 'three';
import { U, LAYER, lin } from './core.js';

const FS_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function fsMat(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}

const COMPOSITE_FS = /* glsl */`
uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth; uniform sampler2D tBloom;
uniform vec2 uTexel; uniform float uNear; uniform float uFar; uniform vec3 uLineCol; uniform float uLineW;
uniform float uLineAlpha; uniform float uBloomAmt; uniform float uExposure; uniform float uFade; uniform int uDebug;
varying vec2 vUv;
float linZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  vec2 o = uTexel * uLineW;
  vec4 n0 = texture2D(tNormal, vUv);
  float d0 = texture2D(tDepth, vUv).r;
  float dl = texture2D(tDepth, vUv - vec2(o.x, 0.0)).r;
  float dr = texture2D(tDepth, vUv + vec2(o.x, 0.0)).r;
  float du = texture2D(tDepth, vUv + vec2(0.0, o.y)).r;
  float dd = texture2D(tDepth, vUv - vec2(0.0, o.y)).r;
  float z0 = linZ(d0);
  float lap = abs(dl + dr - 2.0 * d0) + abs(du + dd - 2.0 * d0);
  float eD = lap * z0 * z0 / uNear;
  vec3 nc = n0.xyz * 2.0 - 1.0;
  float eN = 0.0; float wmax = n0.a;
  vec4 n1 = texture2D(tNormal, vUv - vec2(o.x, 0.0)); eN = max(eN, 1.0 - dot(nc, n1.xyz * 2.0 - 1.0)); wmax = max(wmax, n1.a);
  vec4 n2 = texture2D(tNormal, vUv + vec2(o.x, 0.0)); eN = max(eN, 1.0 - dot(nc, n2.xyz * 2.0 - 1.0)); wmax = max(wmax, n2.a);
  vec4 n3 = texture2D(tNormal, vUv + vec2(0.0, o.y)); eN = max(eN, 1.0 - dot(nc, n3.xyz * 2.0 - 1.0)); wmax = max(wmax, n3.a);
  vec4 n4 = texture2D(tNormal, vUv - vec2(0.0, o.y)); eN = max(eN, 1.0 - dot(nc, n4.xyz * 2.0 - 1.0)); wmax = max(wmax, n4.a);
  float edgeD = smoothstep(0.07, 0.24, eD);
  float edgeN = smoothstep(0.34, 0.62, eN);
  float edge = max(edgeD, edgeN * 0.82) * wmax;
  float fade = mix(1.0, 0.42, smoothstep(75.0, 210.0, z0));
  vec3 lineCol = mix(uLineCol, col * 0.35, 0.25);
  col = mix(col, lineCol, edge * uLineAlpha * fade);
  vec3 bl = texture2D(tBloom, vUv).rgb;
  col += bl * uBloomAmt;
  col *= uExposure;
  // gentle shoulder so sunlit whites stay soft
  col = col / (1.0 + max(col - 0.82, 0.0) * 0.55);
  if (uDebug == 1) col = n0.xyz;
  if (uDebug == 2) col = vec3(fract(z0 * 0.1));
  col = mix(col, vec3(1.0), uFade);
  vec3 s = mix(12.92 * col, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  s += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(s, 1.0);
}`;


// FXAA (compact): smooths the stair-steps of the ink lines and of geometry edges that MSAA cannot reach
const FXAA_FS = /* glsl */`
uniform sampler2D tColor; uniform vec2 uTexel; varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 m = texture2D(tColor, vUv).rgb;
  vec3 nw = texture2D(tColor, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 ne = texture2D(tColor, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  vec3 sw = texture2D(tColor, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  vec3 se = texture2D(tColor, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  float lM = luma(m), lNW = luma(nw), lNE = luma(ne), lSW = luma(sw), lSE = luma(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.04, lMax * 0.09)) { gl_FragColor = vec4(m, 1.0); return; }
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uTexel;
  vec3 a = 0.5 * (texture2D(tColor, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tColor, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tColor, vUv - dir * 0.5).rgb + texture2D(tColor, vUv + dir * 0.5).rgb);
  float lB = luma(b);
  gl_FragColor = vec4((lB < lMin || lB > lMax) ? a : b, 1.0);
}`;

const BRIGHT_FS = /* glsl */`
uniform sampler2D tColor; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  c *= smoothstep(0.80, 1.15, l);
  gl_FragColor = vec4(min(c, vec3(4.0)), 1.0);
}`;
const BLUR_FS = /* glsl */`
uniform sampler2D tColor; uniform vec2 uDir; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb * 0.227;
  c += texture2D(tColor, vUv + uDir * 1.385).rgb * 0.316;
  c += texture2D(tColor, vUv - uDir * 1.385).rgb * 0.316;
  c += texture2D(tColor, vUv + uDir * 3.231).rgb * 0.070;
  c += texture2D(tColor, vUv - uDir * 3.231).rgb * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`;

const DEPTH_VS = /* glsl */`
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * p;
}`;
const DEPTH_FS = /* glsl */`void main() { gl_FragColor = vec4(1.0); }`;

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4();
const _up = new THREE.Vector3(0, 1, 0);

export class Pipeline {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    this.debug = 0; this.fade = 0;
    const gl = renderer.getContext();
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.texType = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const maxTex = renderer.capabilities.maxTextureSize;
    const smSize = Math.min(3072, maxTex);
    this.shadowRT = new THREE.WebGLRenderTarget(smSize, smSize, { depthBuffer: true });
    const dt = new THREE.DepthTexture(smSize, smSize);
    dt.type = THREE.UnsignedIntType;
    dt.compareFunction = THREE.LessEqualCompare;
    dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.shadowRT.depthTexture = dt;
    U.uShadowMap.value = dt; U.uShadowTexel.value = 1 / smSize;
    this.shadowCam = new THREE.OrthographicCamera(-32, 32, 32, -32, 10, 260);
    this.shadowCam.layers.set(LAYER.SHADOW);
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
    this.fitShadow();

    this.reflCam = new THREE.PerspectiveCamera();
    this.reflCam.layers.set(0);
    this.pudCam = new THREE.PerspectiveCamera();
    this.pudCam.layers.set(LAYER.PUDDLE);
    this.reflRT = null; this.pudRT = null; this.mrt = null; this.bloomA = null; this.bloomB = null; this.postRT = null;

    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.fsMesh = new THREE.Mesh(g, null); this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
    this.compMat = fsMat(COMPOSITE_FS, {
      tColor: { value: null }, tNormal: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uTexel: { value: new THREE.Vector2() }, uNear: { value: camera.near }, uFar: { value: camera.far },
      uLineCol: { value: lin(0x1f4a5c) }, uLineW: { value: 1 }, uLineAlpha: { value: 0.86 }, uBloomAmt: { value: 0.32 },
      uExposure: { value: 1.0 }, uFade: { value: 0 }, uDebug: { value: 0 },
    });
    this.brightMat = fsMat(BRIGHT_FS, { tColor: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.blurMat = fsMat(BLUR_FS, { tColor: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.fxaaMat = fsMat(FXAA_FS, { tColor: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.w = 0; this.h = 0;
  }
  fitShadow() {
    const sun = U.uSunDir.value;
    const c = new THREE.Vector3(0, 1, 0);
    this.shadowCam.position.copy(c).addScaledVector(sun, 110);
    this.shadowCam.up.set(0, 1, 0);
    this.shadowCam.lookAt(c);
    this.shadowCam.updateMatrixWorld();
    const inv = this.shadowCam.matrixWorldInverse.copy(this.shadowCam.matrixWorld).invert();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const x of [-24, 24]) for (const z of [-24, 24]) for (const y of [-6.2, 12]) {
      _v1.set(x, y, z).applyMatrix4(inv);
      minX = Math.min(minX, _v1.x); maxX = Math.max(maxX, _v1.x); minY = Math.min(minY, _v1.y); maxY = Math.max(maxY, _v1.y);
      minZ = Math.min(minZ, _v1.z); maxZ = Math.max(maxZ, _v1.z);
    }
    const sc = this.shadowCam;
    sc.left = minX; sc.right = maxX; sc.bottom = minY; sc.top = maxY; sc.near = Math.max(1, -maxZ - 5); sc.far = -minZ + 5;
    sc.updateProjectionMatrix();
    U.uShadowMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(sc.projectionMatrix).multiply(sc.matrixWorldInverse);
  }
  setSize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    for (const t of [this.reflRT, this.pudRT, this.mrt, this.bloomA, this.bloomB, this.postRT]) if (t) t.dispose();
    const px = w * h;
    const samples = px <= 2.8e6 ? 4 : (px <= 8.6e6 ? 2 : 0);
    this.mrt = new THREE.WebGLRenderTarget(w, h, { count: 2, samples, type: this.texType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mrt.textures[1].type = THREE.UnsignedByteType;
    this.mrt.textures[1].minFilter = this.mrt.textures[1].magFilter = THREE.LinearFilter;
    const dtex = new THREE.DepthTexture(w, h); dtex.type = THREE.UnsignedIntType;
    dtex.minFilter = dtex.magFilter = THREE.NearestFilter;
    this.mrt.depthTexture = dtex;
    const rw = Math.max(64, Math.round(w * 0.5)), rh = Math.max(64, Math.round(h * 0.5));
    this.reflRT = new THREE.WebGLRenderTarget(rw, rh, { type: this.texType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const pw = Math.min(1024, Math.max(64, Math.round(w * 0.4))), ph = Math.min(1024, Math.max(64, Math.round(h * 0.4)));
    this.pudRT = new THREE.WebGLRenderTarget(pw, ph, { type: this.texType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    U.uPudRefl.value = this.pudRT.texture;
    const bw = Math.max(32, Math.round(w / 4)), bh = Math.max(32, Math.round(h / 4));
    this.bloomA = new THREE.WebGLRenderTarget(bw, bh, { type: this.texType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.bloomB = new THREE.WebGLRenderTarget(bw, bh, { type: this.texType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.postRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.compMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.compMat.uniforms.uLineW.value = Math.max(0.8, h / 900);
  }
  setupMirror(v, cam, planeY, texM, clipBias) {
    cam.updateMatrixWorld();
    const cp = _v1.setFromMatrixPosition(cam.matrixWorld);
    v.position.set(cp.x, 2 * planeY - cp.y, cp.z);
    _m1.extractRotation(cam.matrixWorld);
    const look = _v2.set(0, 0, -1).applyMatrix4(_m1); look.y = -look.y;
    const up = _v3.set(0, 1, 0).applyMatrix4(_m1); up.y = -up.y;
    v.up.copy(up);
    v.lookAt(_v4.copy(v.position).add(look));
    v.near = cam.near; v.far = cam.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix);
    texM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    _plane.setFromNormalAndCoplanarPoint(_up, _v5.set(0, planeY, 0));
    _plane.applyMatrix4(v.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const pm = v.projectionMatrix.elements;
    _q.x = (Math.sign(_clip.x) + pm[8]) / pm[0];
    _q.y = (Math.sign(_clip.y) + pm[9]) / pm[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm[10]) / pm[14];
    _clip.multiplyScalar(2.0 / _clip.dot(_q));
    pm[2] = _clip.x; pm[6] = _clip.y; pm[10] = _clip.z + 1.0 - clipBias; pm[14] = _clip.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
  }
  pass(mat, target) {
    this.fsMesh.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.fsScene, this.fsCam);
  }
  render() {
    const r = this.r, scene = this.scene, cam = this.camera;
    // 1. shadow map
    scene.overrideMaterial = this.depthMat;
    r.setRenderTarget(this.shadowRT); r.clear();
    r.render(scene, this.shadowCam);
    scene.overrideMaterial = null;
    // 2. planar reflections
    this.reflMatrix = this.reflMatrix || new THREE.Matrix4();
    this.setupMirror(this.reflCam, cam, 0.0, this.reflMatrix, 0.003);
    r.setRenderTarget(this.reflRT); r.clear();
    r.render(scene, this.reflCam);
    this.setupMirror(this.pudCam, cam, 1.6, U.uPudMatrix.value, 0.003);
    r.setRenderTarget(this.pudRT); r.clear();
    r.render(scene, this.pudCam);
    // 3. main pass
    r.setRenderTarget(this.mrt); r.clear();
    r.render(scene, cam);
    // 4. bloom
    this.brightMat.uniforms.tColor.value = this.mrt.textures[0];
    this.brightMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.pass(this.brightMat, this.bloomA);
    for (let i = 0; i < 2; i++) {
      this.blurMat.uniforms.tColor.value = this.bloomA.texture;
      this.blurMat.uniforms.uDir.value.set((1 + i) / this.bloomA.width, 0);
      this.pass(this.blurMat, this.bloomB);
      this.blurMat.uniforms.tColor.value = this.bloomB.texture;
      this.blurMat.uniforms.uDir.value.set(0, (1 + i) / this.bloomA.height);
      this.pass(this.blurMat, this.bloomA);
    }
    // 5. composite
    const cu = this.compMat.uniforms;
    cu.tColor.value = this.mrt.textures[0]; cu.tNormal.value = this.mrt.textures[1]; cu.tDepth.value = this.mrt.depthTexture;
    cu.tBloom.value = this.bloomA.texture; cu.uNear.value = cam.near; cu.uFar.value = cam.far; cu.uDebug.value = this.debug; cu.uFade.value = this.fade;
    this.pass(this.compMat, this.postRT);
    this.fxaaMat.uniforms.tColor.value = this.postRT.texture;
    this.fxaaMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.pass(this.fxaaMat, null);
  }
}
