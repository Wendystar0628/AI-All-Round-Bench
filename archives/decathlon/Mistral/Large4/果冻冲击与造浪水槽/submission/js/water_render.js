// ============================================================================
// 水面渲染：粒子深度 -> 屏幕空间平滑 -> 折射(采样水下场景) + 反射 + 白水泡沫
// ============================================================================
import * as THREE from '../lib/three.module.js';

const VERT_POINTS = /* glsl */`
uniform float uProjScale;
uniform float uSize;
attribute float foam;
varying float vDepth;
varying float vFoam;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  vFoam = foam;
  gl_PointSize = clamp(uSize * uProjScale / max(vDepth, 0.05), 1.0, 90.0);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG_POINTS = /* glsl */`
varying float vDepth;
varying float vFoam;
void main() {
  vec2 dc = gl_PointCoord - 0.5;
  if (dot(dc, dc) > 0.25) discard;
  gl_FragColor = vec4(vDepth, vFoam, 0.0, 1.0);
}`;

const VERT_FS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG_BLUR = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uDir; // (1/w,0) 或 (0,1/h)
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv) * 0.227027;
  vec2 o1 = uDir * 1.3846, o2 = uDir * 3.2308;
  c += (texture2D(tSrc, vUv + o1) + texture2D(tSrc, vUv - o1)) * 0.3162162;
  c += (texture2D(tSrc, vUv + o2) + texture2D(tSrc, vUv - o2)) * 0.0702703;
  gl_FragColor = c;
}`;

const FRAG_WATER = /* glsl */`
uniform sampler2D tDepth;   // 原始粒子深度+泡沫
uniform sampler2D tBlur;    // 平滑后的深度+泡沫
uniform sampler2D tScene;   // 水面以下的场景
uniform mat4 uInvProj;
uniform mat3 uCamRot;       // view -> world 旋转
uniform vec3 uCamPos;
uniform vec2 uViewport;
uniform vec3 uLightDir;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform float uTime;
varying vec2 vUv;

const float FAR = 40000.0;

vec3 viewPos(vec2 uv, float depth) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vec4 vp = uInvProj * ndc;
  vec3 p = vp.xyz / vp.w;
  return p * (depth / max(-p.z, 1e-4));
}
void main() {
  vec4 raw = texture2D(tDepth, vUv);
  vec3 sceneCol = texture2D(tScene, vUv).rgb;
  if (raw.x > FAR) { gl_FragColor = vec4(sceneCol, 1.0); return; }
  vec4 bl = texture2D(tBlur, vUv);
  float blurD = bl.x;
  if (blurD > FAR) { gl_FragColor = vec4(sceneCol, 1.0); return; }
  float thickness = max(raw.x - blurD, 0.0);
  // 由平滑深度梯度估计法线（view 空间）
  vec2 px = 1.0 / uViewport;
  float dR = texture2D(tBlur, vUv + vec2(px.x, 0.0)).x;
  float dU = texture2D(tBlur, vUv + vec2(0.0, px.y)).x;
  vec3 pC = viewPos(vUv, blurD);
  vec3 pR = viewPos(vUv + vec2(px.x, 0.0), dR);
  vec3 pU = viewPos(vUv + vec2(0.0, px.y), dU);
  vec3 nView = normalize(cross(pR - pC, pU - pC));
  if (nView.z < 0.0) nView = -nView;
  vec3 nWorld = normalize(uCamRot * nView);
  vec3 worldPos = uCamRot * pC + uCamPos;
  vec3 viewDir = normalize(uCamPos - worldPos);
  // 折射：采样水下场景
  vec2 refrUv = vUv + nView.xy * (0.06 + 0.25 * min(thickness, 0.5));
  refrUv = clamp(refrUv, vec2(0.001), vec2(0.999));
  vec3 refrCol = texture2D(tScene, refrUv).rgb;
  // 水体吸收染色
  vec3 absorb = exp(-thickness * vec3(1.6, 0.55, 0.35));
  vec3 bodyCol = mix(uShallowColor, uDeepColor, clamp(thickness * 2.2, 0.0, 1.0));
  vec3 col = refrCol * absorb * 1.05 + bodyCol * 0.35 * (1.0 - absorb);
  // 反射（天空渐变 + 主光镜面）
  vec3 reflDir = reflect(-viewDir, nWorld);
  float ry = clamp(reflDir.y, -1.0, 1.0);
  vec3 skyCol = mix(vec3(0.10, 0.13, 0.19), vec3(0.55, 0.65, 0.82), pow(clamp(ry * 0.5 + 0.5, 0.0, 1.0), 1.4));
  float fres = pow(1.0 - max(dot(viewDir, nWorld), 0.0), 5.0);
  fres = mix(0.04, 1.0, fres);
  vec3 spec = vec3(1.0, 0.95, 0.85) * pow(max(dot(reflDir, uLightDir), 0.0), 120.0) * 1.6
            + vec3(0.5, 0.9, 0.8) * pow(max(dot(reflDir, normalize(vec3(-0.3, 0.6, -0.7))), 0.0), 32.0) * 0.25;
  col = mix(col, skyCol, fres * 0.35) + spec;
  // 白水泡沫
  float foam = clamp(bl.y * 1.2, 0.0, 1.0);
  col = mix(col, vec3(0.93, 0.97, 1.0), foam * 0.85);
  gl_FragColor = vec4(col, 1.0);
}`;

export class WaterRenderer {
  constructor(renderer, camera) {
    this.renderer = renderer;
    this.camera = camera;
    this.enabled = true;
    const w = renderer.domElement.width, h = renderer.domElement.height;
    const opts = { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false };
    this.depthRT = new THREE.WebGLRenderTarget(w, h, opts);
    this.blurRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    this.blurRT2 = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true });

    // 粒子点云
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(0), 3).setUsage(THREE.DynamicDrawUsage);
    this.foamAttr = new THREE.BufferAttribute(new Float32Array(0), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('foam', this.foamAttr);
    this.pointsMat = new THREE.ShaderMaterial({
      vertexShader: VERT_POINTS, fragmentShader: FRAG_POINTS,
      uniforms: { uProjScale: { value: 1 }, uSize: { value: 0.075 } },
      depthWrite: true, depthTest: true
    });
    this.points = new THREE.Points(this.geo, this.pointsMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;

    // 全屏后处理
    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: VERT_FS, fragmentShader: FRAG_BLUR,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false
    });
    this.waterMat = new THREE.ShaderMaterial({
      vertexShader: VERT_FS, fragmentShader: FRAG_WATER,
      uniforms: {
        tDepth: { value: this.depthRT.texture }, tBlur: { value: this.blurRT.texture },
        tScene: { value: this.sceneRT.texture },
        uInvProj: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() },
        uCamPos: { value: new THREE.Vector3() }, uViewport: { value: new THREE.Vector2(w, h) },
        uLightDir: { value: new THREE.Vector3(0.45, 0.75, 0.32).normalize() },
        uDeepColor: { value: new THREE.Color(0x0d4d6e) },
        uShallowColor: { value: new THREE.Color(0x2fa8c9) },
        uTime: { value: 0 }
      },
      depthTest: false, depthWrite: false
    });
  }

  setSize(w, h) {
    for (const rt of [this.depthRT, this.blurRT, this.blurRT2, this.sceneRT]) rt.setSize(w, h);
    this.waterMat.uniforms.uViewport.value.set(w, h);
  }

  setParticles(pos /* Float32Array xyzfoam */, count) {
    if (this.posAttr.count !== count) {
      this.posAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.foamAttr = new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute('position', this.posAttr);
      this.geo.setAttribute('foam', this.foamAttr);
    }
    const p = this.posAttr.array, f = this.foamAttr.array;
    for (let i = 0; i < count; i++) {
      p[i * 3] = pos[i * 8]; p[i * 3 + 1] = pos[i * 8 + 1]; p[i * 3 + 2] = pos[i * 8 + 2];
      f[i] = pos[i * 8 + 3];
    }
    this.posAttr.needsUpdate = true;
    this.foamAttr.needsUpdate = true;
    this.geo.setDrawRange(0, count);
  }

  // 渲染粒子深度到 depthRT
  renderDepth() {
    const r = this.renderer;
    const h = r.domElement.height;
    const fov = this.camera.fov * Math.PI / 180;
    this.pointsMat.uniforms.uProjScale.value = h / (2 * Math.tan(fov / 2));
    r.setRenderTarget(this.depthRT);
    r.setClearColor(new THREE.Color(50000, 0, 0), 1); // far 大值（半浮点内）
    r.clear();
    r.render(this.fsScenePoints || this._pointsScene(), this.camera);
  }
  _pointsScene() {
    if (!this.fsScenePoints) {
      this.fsScenePoints = new THREE.Scene();
      this.fsScenePoints.add(this.points);
    }
    return this.fsScenePoints;
  }

  blur() {
    const r = this.renderer;
    const w = r.domElement.width, h = r.domElement.height;
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tSrc.value = this.depthRT.texture;
    this.blurMat.uniforms.uDir.value.set(4.0 / w, 0);
    r.setRenderTarget(this.blurRT); r.render(this.fsScene, this.fsCam);
    this.blurMat.uniforms.tSrc.value = this.blurRT.texture;
    this.blurMat.uniforms.uDir.value.set(0, 4.0 / h);
    r.setRenderTarget(this.blurRT2); r.render(this.fsScene, this.fsCam);
    this.blurRT.texture, this.blurRT2.texture;
    // 最终用 blurRT2
    this.waterMat.uniforms.tBlur.value = this.blurRT2.texture;
  }

  // 合成水面到屏幕（假定 sceneRT 已渲染好水下场景）
  composite(time) {
    const r = this.renderer;
    this.waterMat.uniforms.uInvProj.value.copy(this.camera.projectionMatrix).invert();
    const e = this.camera.matrixWorld.elements;
    this.waterMat.uniforms.uCamRot.value.set(
      e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]);
    this.waterMat.uniforms.uCamPos.value.copy(this.camera.position);
    this.waterMat.uniforms.uTime.value = time;
    this.quad.material = this.waterMat;
    r.setRenderTarget(null);
    r.render(this.fsScene, this.fsCam);
  }
}
