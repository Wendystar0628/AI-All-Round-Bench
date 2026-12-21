// 渲染管线：平面反射 → 主色通道(MSAA) → 法线/深度通道 → 描边合成
import * as THREE from 'three';
import { U, MESHES, nvOf } from './toon.js';

const _n = new THREE.Vector3(0, 1, 0), _rp = new THREE.Vector3(), _cp = new THREE.Vector3(), _view = new THREE.Vector3();
const _look = new THREE.Vector3(), _target = new THREE.Vector3(), _rot = new THREE.Matrix4(), _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4();

/** 平面反射（镜像相机 + 斜裁剪近平面） */
export class PlanarReflection {
  constructor(y, scale = 0.5) {
    this.y = y; this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    this.rt.texture.minFilter = THREE.LinearFilter; this.rt.texture.magFilter = THREE.LinearFilter;
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(0); this.cam.layers.enable(3);
    this.matrix = new THREE.Matrix4();
    this.valid = false;
  }
  setSize(w, h) { this.rt.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale))); }
  render(renderer, scene, camera) {
    _rp.set(0, this.y, 0);
    _cp.setFromMatrixPosition(camera.matrixWorld);
    _view.subVectors(_rp, _cp);
    if (_view.dot(_n) > 0) { this.valid = false; return; }
    _view.reflect(_n).negate().add(_rp);
    _rot.extractRotation(camera.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_cp);
    _target.subVectors(_rp, _look).reflect(_n).negate().add(_rp);
    const vc = this.cam;
    vc.position.copy(_view);
    vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n);
    vc.lookAt(_target);
    vc.near = camera.near; vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    vc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    // 斜裁剪
    _plane.setFromNormalAndCoplanarPoint(_n, _rp).applyMatrix4(vc.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const pm = vc.projectionMatrix.elements;
    _q.x = (Math.sign(_clip.x) + pm[8]) / pm[0];
    _q.y = (Math.sign(_clip.y) + pm[9]) / pm[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm[10]) / pm[14];
    _clip.multiplyScalar(2.0 / _clip.dot(_q));
    pm[2] = _clip.x; pm[6] = _clip.y; pm[10] = _clip.z + 1.0 - 0.003; pm[14] = _clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prev);
    this.valid = true;
  }
}

const FS_VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COMPOSITE_FS = /* glsl */`
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth;
uniform vec2 uPx; uniform float uThick; uniform vec3 uLineColor; uniform float uLineAlpha; uniform float uNear; uniform vec3 uFog;
uniform float uTime; uniform float uGrain;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float edgeAt(vec2 uv, vec2 o){
  float d0 = texture2D(tDepth, uv).x;
  vec4 n0 = texture2D(tNormal, uv);
  vec4 nl = texture2D(tNormal, uv - vec2(o.x, 0.0)), nr = texture2D(tNormal, uv + vec2(o.x, 0.0));
  vec4 nu = texture2D(tNormal, uv + vec2(0.0, o.y)), nd = texture2D(tNormal, uv - vec2(0.0, o.y));
  float dl = texture2D(tDepth, uv - vec2(o.x, 0.0)).x, dr = texture2D(tDepth, uv + vec2(o.x, 0.0)).x;
  float du = texture2D(tDepth, uv + vec2(0.0, o.y)).x, dd = texture2D(tDepth, uv - vec2(0.0, o.y)).x;
  float lap = abs(dl + dr - 2.0 * d0) + abs(du + dd - 2.0 * d0);
  float rel = lap / max(1.0 - d0, 1e-5);
  float eD = smoothstep(0.0030, 0.0070, rel);
  vec3 c = n0.xyz * 2.0 - 1.0;
  float ndiff = max(max(1.0 - dot(c, nl.xyz * 2.0 - 1.0), 1.0 - dot(c, nr.xyz * 2.0 - 1.0)), max(1.0 - dot(c, nu.xyz * 2.0 - 1.0), 1.0 - dot(c, nd.xyz * 2.0 - 1.0)));
  float eN = smoothstep(0.28, 0.52, ndiff);
  float w = max(max(n0.a, nl.a), max(max(nr.a, nu.a), nd.a));
  return max(eD, eN) * w;
}
void main(){
  vec3 col = texture2D(tColor, vUv).rgb;
  vec2 o = uPx * uThick;
  vec2 h = o * 0.25;
  float e = 0.25 * (edgeAt(vUv + h, o) + edgeAt(vUv - h, o) + edgeAt(vUv + vec2(h.x, -h.y), o) + edgeAt(vUv + vec2(-h.x, h.y), o));
  float d0 = texture2D(tDepth, vUv).x;
  float zv = uNear / max(1.0 - d0, 1e-5);
  float fogF = smoothstep(uFog.x, uFog.y, zv) * uFog.z;
  vec3 line = mix(uLineColor, col * 0.62, clamp(fogF * 1.3, 0.0, 0.85));
  col = mix(col, line, e * uLineAlpha * (1.0 - fogF * 0.45));
  // 淡水彩纸纹
  float g = hash(floor(gl_FragCoord.xy / max(uThick, 1.0)) + floor(uTime * 0.0));
  col *= 1.0 - uGrain * g;
  col = mix(col, vec3(1.0), 0.015);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export class Pipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    const gl = renderer.getContext();
    const hf = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    this.type = hf ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: this.type, samples: 4, depthBuffer: true });
    this.main.texture.minFilter = THREE.LinearFilter; this.main.texture.magFilter = THREE.LinearFilter;
    const dt = new THREE.DepthTexture(4, 4);
    dt.type = THREE.FloatType; dt.minFilter = THREE.NearestFilter; dt.magFilter = THREE.NearestFilter;
    this.normal = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: true, depthTexture: dt });
    this.normal.texture.minFilter = THREE.NearestFilter; this.normal.texture.magFilter = THREE.NearestFilter;
    this.reflWater = new PlanarReflection(U.uWaterY.value, 0.5);
    this.reflGround = new PlanarReflection(0.0, 0.5);
    U.uReflGround.value = this.reflGround.rt.texture;
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.main.texture }, tNormal: { value: this.normal.texture }, tDepth: { value: dt },
        uPx: { value: new THREE.Vector2() }, uThick: { value: 1 }, uLineColor: { value: new THREE.Color(0.07, 0.19, 0.25) },
        uLineAlpha: { value: 0.82 }, uNear: { value: camera.near }, uFog: U.uFog, uTime: U.uTime, uGrain: { value: 0.022 },
      },
      vertexShader: FS_VS, fragmentShader: COMPOSITE_FS, depthTest: false, depthWrite: false,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.fsMesh = new THREE.Mesh(tri, this.compMat); this.fsMesh.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.fsMesh);
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.hideInRefl = [];
    this.hideInGroundRefl = [];
    this.w = 4; this.h = 4;
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    this.main.setSize(w, h); this.normal.setSize(w, h);
    this.reflWater.setSize(w, h); this.reflGround.setSize(w, h);
    this.compMat.uniforms.uPx.value.set(1 / w, 1 / h);
    this.compMat.uniforms.uThick.value = Math.max(1, h / 1000);
  }
  render() {
    const r = this.renderer, cam = this.camera;
    cam.updateMatrixWorld();
    r.shadowMap.needsUpdate = true;
    // 反射
    for (const o of this.hideInRefl) o.visible = false;
    this.reflWater.render(r, this.scene, cam);
    for (const o of this.hideInGroundRefl) o.visible = false;
    this.reflGround.render(r, this.scene, cam);
    for (const o of this.hideInGroundRefl) o.visible = true;
    for (const o of this.hideInRefl) o.visible = true;
    U.uReflGroundM.value.copy(this.reflGround.matrix);
    // 主色
    cam.layers.set(0); cam.layers.enable(1); cam.layers.enable(3);
    r.setRenderTarget(this.main);
    r.setClearColor(U.uFogColor.value, 1);
    r.clear();
    r.render(this.scene, cam);
    // 法线/深度
    for (let i = 0; i < MESHES.length; i++) { const m = MESHES[i]; m.userData._m = m.material; m.material = nvOf(m.material); }
    cam.layers.set(0);
    r.setRenderTarget(this.normal);
    r.setClearColor(0x8080ff, 0);
    r.clear();
    r.render(this.scene, cam);
    for (let i = 0; i < MESHES.length; i++) { const m = MESHES[i]; m.material = m.userData._m; }
    cam.layers.set(0); cam.layers.enable(1); cam.layers.enable(3);
    // 合成
    this.compMat.uniforms.uNear.value = cam.near;
    r.setRenderTarget(null);
    r.render(this.fsScene, this.fsCam);
  }
}
