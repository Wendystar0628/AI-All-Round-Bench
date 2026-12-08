// 屏幕空间流体渲染：粒子球面深度 → 双边平滑 → 法线重建；厚度与白水累加；
// 合成时做折射、菲涅耳反射、吸收染色、高光与白水。
import * as THREE from 'three';

const quadVS = /* glsl */`
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class FluidRenderer {
  constructor(renderer, maxParticles) {
    this.renderer = renderer;
    this.size = new THREE.Vector2(2, 2);
    const mk = (opts) => new THREE.WebGLRenderTarget(2, 2, Object.assign({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }, opts));
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.sceneRT.depthTexture = new THREE.DepthTexture(2, 2, THREE.FloatType);
    this.depthRT = mk({ type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: true });
    this.blurA = mk({ type: THREE.FloatType, format: THREE.RedFormat });
    this.blurB = mk({ type: THREE.FloatType, format: THREE.RedFormat });
    this.thickRT = mk({ type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.foamRT = mk({ type: THREE.HalfFloatType });

    this.geom = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(maxParticles * 4), 4);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geom.setAttribute('position', this.posAttr);
    this.geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    this.common = {
      uRadius: { value: 0.0138 },
      uScreen: { value: new THREE.Vector2(1, 1) },
      uSceneDepth: { value: this.sceneRT.depthTexture },
      uNear: { value: 0.05 }, uFar: { value: 60 },
      uWorld: { value: new THREE.Matrix4() },
    };
    const spriteVS = /* glsl */`
      precision highp float;
      in vec4 position;
      uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform mat4 uWorld;
      uniform float uRadius; uniform vec2 uScreen; uniform float uScale;
      out vec3 vView; out float vFoam; out float vRad;
      void main(){
        vec4 w = uWorld * vec4(position.xyz, 1.0);
        vec4 vp = modelViewMatrix * w;
        vView = vp.xyz; vFoam = position.w;
        gl_Position = projectionMatrix * vp;
        float rs = uScale * mix(1.0, 0.62, smoothstep(0.35, 1.0, position.w));
        vRad = uRadius * rs / uScale;
        gl_PointSize = rs * uRadius * projectionMatrix[1][1] * uScreen.y / max(-vp.z, 0.01);
      }`;
    const depthCheck = /* glsl */`
      uniform sampler2D uSceneDepth; uniform float uNear; uniform float uFar; uniform vec2 uScreen;
      float sceneViewDepth(vec2 uv){
        float d = texture(uSceneDepth, uv).r;
        float z = d * 2.0 - 1.0;
        return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
      }`;
    this.depthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: Object.assign({ uScale: { value: 1.0 } }, this.common),
      vertexShader: spriteVS,
      fragmentShader: /* glsl */`
        precision highp float;
        in vec3 vView; in float vFoam; in float vRad;
        uniform mat4 projectionMatrix; uniform float uRadius;
        ${depthCheck}
        out vec4 outC;
        void main(){
          vec2 c = gl_PointCoord * 2.0 - 1.0; c.y = -c.y;
          float r2 = dot(c, c); if (r2 > 1.0) discard;
          vec3 p = vView + vec3(0.0, 0.0, sqrt(1.0 - r2) * vRad);
          float d = -p.z;
          if (d > sceneViewDepth(gl_FragCoord.xy / uScreen) + 0.002) discard;
          vec4 clip = projectionMatrix * vec4(p, 1.0);
          gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
          outC = vec4(d, 0.0, 0.0, 1.0);
        }`,
    });
    this.thickMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: Object.assign({ uScale: { value: 2.2 } }, this.common),
      vertexShader: spriteVS,
      fragmentShader: /* glsl */`
        precision highp float;
        in vec3 vView; in float vFoam; in float vRad; uniform float uRadius;
        ${depthCheck}
        out vec4 outC;
        void main(){
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c); if (r2 > 1.0) discard;
          if (-vView.z - uRadius > sceneViewDepth(gl_FragCoord.xy / uScreen)) discard;
          // 按粒子体积归一：放大的精灵相互重叠，系数使累积厚度≈真实水深
          float t = sqrt(1.0 - r2) * uRadius * 2.0 * 0.042;
          float fw = exp(-r2 * 2.5);
          outC = vec4(t, vFoam * fw, fw, 0.0);
        }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, transparent: true,
    });
    // 白水单独一遍：每个带白水的粒子画成一颗小而清晰的白色泡沫/飞沫；
    // 位于水面以下的画成更小更淡的气泡，被水染色，不再把整个水体糊成灰雾。
    this.foamMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: Object.assign({ uWaterDepth: { value: null }, uLightDirV: { value: new THREE.Vector3(0, 1, 0) }, uHeights: { value: null }, uGrid: { value: new THREE.Vector2(1, 1) }, uLayer: { value: 0 } }, this.common),
      vertexShader: /* glsl */`
        precision highp float;
        in vec4 position;
        uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform mat4 uWorld;
        uniform float uRadius; uniform vec2 uScreen; uniform sampler2D uHeights; uniform vec2 uGrid; uniform float uLayer;
        out vec3 vView; out float vFoam; out float vRad; out float vHash; out float vBelow;
        void main(){
          float f = position.w;
          float sid = float(gl_VertexID) + uLayer * 7919.0;
          vHash = fract(sin(sid * 12.9898) * 43758.5453);
          vec3 jit = (fract(sin(vec3(sid * 1.31, sid * 2.17, sid * 3.73)) * 43758.5453) - 0.5) * 0.95;
          if (f < 0.1) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vView = vec3(0.0); vFoam = 0.0; vRad = 0.0; vBelow = 0.0; return; }
          // 用模拟的水面高度场判断这颗粒子在水面以下多深（格单位 → 米由 uWorld 的缩放给出）
          float hs = texture(uHeights, (position.xz + 0.5) / uGrid).r;
          vBelow = (hs - position.y) * uWorld[0][0];
          vec4 vp = modelViewMatrix * (uWorld * vec4(position.xyz + jit, 1.0));
          vView = vp.xyz; vFoam = f;
          float r = uRadius * mix(0.16, 0.42, vHash * vHash) * (0.7 + 0.5 * f);
          vRad = r;
          gl_Position = projectionMatrix * vp;
          gl_PointSize = max(1.5, 2.0 * r * projectionMatrix[1][1] * uScreen.y * 0.5 / max(-vp.z, 0.01));
        }`,
      fragmentShader: /* glsl */`
        precision highp float;
        in vec3 vView; in float vFoam; in float vRad; in float vHash; in float vBelow;
        uniform sampler2D uWaterDepth; uniform vec3 uLightDirV;
        ${depthCheck}
        out vec4 outC;
        void main(){
          vec2 c = gl_PointCoord * 2.0 - 1.0; c.y = -c.y;
          float r2 = dot(c, c); if (r2 > 1.0) discard;
          vec3 n = vec3(c, sqrt(1.0 - r2));
          vec2 uv = gl_FragCoord.xy / uScreen;
          float dp = -vView.z - n.z * vRad;
          if (dp > sceneViewDepth(uv) + 0.004) discard;
          float lam = max(dot(n, normalize(uLightDirV)), 0.0);
          vec3 col = vec3(0.96, 0.98, 1.0) * (0.95 + 0.3 * lam);
          float a = clamp(vFoam * 1.3, 0.0, 0.9) * exp(-r2 * 2.4) * mix(0.55, 1.0, vHash);
          float below = vBelow;
          if (below > 0.02) {
            // 水下：只剩中心的小气泡，越深越淡，并带水色
            if (r2 > 0.3) discard;
            a *= 0.28 * exp(-below * 10.0);
            col *= vec3(0.72, 0.9, 0.95);
          }
          if (a < 0.01) discard;
          outC = vec4(col * a, a);
        }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthTest: false, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(this.geom, this.depthMat);
    this.points.frustumCulled = false;
    this.pScene = new THREE.Scene();
    this.pScene.add(this.points);

    // 全屏三角形
    this.quadGeo = new THREE.BufferGeometry();
    this.quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: null }, uDir: { value: new THREE.Vector2() }, uScreen: this.common.uScreen, uWorldR: { value: 0.03 }, uProjY: { value: 1 } },
      vertexShader: quadVS,
      fragmentShader: /* glsl */`
        in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; uniform vec2 uScreen; uniform float uWorldR; uniform float uProjY;
        void main(){
          float d0 = texture(uTex, vUv).r;
          if (d0 <= 0.0) { gl_FragColor = vec4(0.0); return; }
          float rad = clamp(uWorldR * uProjY * uScreen.y * 0.5 / d0, 1.0, 40.0);
          float sig = rad * 0.5;
          float sum = 0.0, wsum = 0.0;
          float dz = 0.012 + 0.006 * d0;
          for (int i = -20; i <= 20; i++) {
            float fi = float(i) * rad / 20.0;
            float d = texture(uTex, vUv + uDir * fi / uScreen).r;
            if (d <= 0.0) continue;
            float w = exp(-fi * fi / (2.0 * sig * sig));
            float dd = (d - d0) / dz;
            w *= exp(-dd * dd);
            sum += d * w; wsum += w;
          }
          gl_FragColor = vec4(sum / max(wsum, 1e-5));
        }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: this.sceneRT.texture }, uSceneDepth: { value: this.sceneRT.depthTexture },
        uDepth: { value: null }, uThick: { value: this.thickRT.texture }, uFoam: { value: this.foamRT.texture },
        uScreen: this.common.uScreen, uNear: this.common.uNear, uFar: this.common.uFar,
        uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
        uLightDir: { value: new THREE.Vector3(0.3, 1, 0.2).normalize() },
        uTime: { value: 0 },
        uAbsorb: { value: new THREE.Vector3(1.25, 0.34, 0.24) },
        uDeep: { value: new THREE.Color(0.03, 0.15, 0.18) },
        uDebug: { value: 0 },
      },
      vertexShader: quadVS,
      fragmentShader: /* glsl */`
        in vec2 vUv;
        uniform sampler2D uScene, uSceneDepth, uDepth, uThick, uFoam;
        uniform vec2 uScreen; uniform float uNear, uFar; uniform mat4 uProj, uProjInv, uViewInv;
        uniform vec3 uLightDir; uniform float uTime; uniform vec3 uAbsorb; uniform vec3 uDeep; uniform int uDebug;
        vec3 viewPos(vec2 uv, float d){
          vec2 ndc = uv * 2.0 - 1.0;
          return vec3(ndc.x * d / uProj[0][0], ndc.y * d / uProj[1][1], -d);
        }
        float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        vec3 envColor(vec3 r){
          // 统一的影棚环境：上方大柔光箱 + 侧面条形灯 + 暗色渐变
          float up = r.y;
          vec3 c = mix(vec3(0.035, 0.04, 0.05), vec3(0.16, 0.18, 0.21), smoothstep(-0.2, 0.9, up));
          float box = smoothstep(0.78, 0.86, up) * (0.6 + 0.4 * smoothstep(0.5, 0.0, abs(r.x)));
          c += vec3(2.4, 2.35, 2.25) * box;
          float strip = smoothstep(0.92, 0.97, abs(r.x)) * smoothstep(-0.1, 0.25, r.y) * smoothstep(0.75, 0.4, r.y);
          c += vec3(1.1, 1.25, 1.45) * strip;
          return c;
        }
        void main(){
          vec3 sc = texture(uScene, vUv).rgb;
          float sd = texture(uSceneDepth, vUv).r;
          float d = texture(uDepth, vUv).r;
          float sceneLin = lin(sd);
          if (d <= 0.0 || d > sceneLin) {
            vec4 fo0 = texture(uFoam, vUv);
            gl_FragColor = vec4(sc * (1.0 - fo0.a) + fo0.rgb, 1.0);
            gl_FragDepth = sd;
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
          vec2 px = 1.0 / uScreen;
          vec3 P = viewPos(vUv, d);
          float dr = texture(uDepth, vUv + vec2(px.x, 0.0)).r, dl = texture(uDepth, vUv - vec2(px.x, 0.0)).r;
          float du = texture(uDepth, vUv + vec2(0.0, px.y)).r, dd = texture(uDepth, vUv - vec2(0.0, px.y)).r;
          vec3 ddx = viewPos(vUv + vec2(px.x, 0.0), dr) - P; vec3 ddx2 = P - viewPos(vUv - vec2(px.x, 0.0), dl);
          if (abs(ddx2.z) < abs(ddx.z) || dr <= 0.0) ddx = ddx2;
          vec3 ddy = viewPos(vUv + vec2(0.0, px.y), du) - P; vec3 ddy2 = P - viewPos(vUv - vec2(0.0, px.y), dd);
          if (abs(ddy2.z) < abs(ddy.z) || du <= 0.0) ddy = ddy2;
          vec3 N = normalize(cross(ddx, ddy));
          vec3 V = normalize(-P);
          if (dot(N, V) < 0.0) N = -N;
          vec4 th = texture(uThick, vUv);
          float thick = th.r;
          float foam = clamp(th.g / max(th.b, 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.6, th.b);
          // 折射
          vec2 off = N.xy * 0.03 * clamp(thick * 12.0, 0.0, 1.0) * (1.0 - 0.7 * abs(N.z));
          vec2 ruv = clamp(vUv - off, 0.001, 0.999);
          float rsd = lin(texture(uSceneDepth, ruv).r);
          if (rsd < d) ruv = vUv;
          vec3 refr = texture(uScene, ruv).rgb;
          float pathLen = thick * 1.15 + 0.01;
          vec3 T = exp(-uAbsorb * pathLen);
          vec3 col = refr * T + uDeep * (1.0 - T) * 1.2;
          // 反射
          vec3 R = reflect(-V, N);
          vec3 Rw = normalize(mat3(uViewInv) * R);
          float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          col = mix(col, envColor(Rw), F);
          vec3 L = normalize(uLightDir);
          vec3 H = normalize(L + V);
          col += vec3(1.0, 0.97, 0.92) * (pow(max(dot(N, H), 0.0), 380.0) * 6.0 + pow(max(dot(N, H), 0.0), 40.0) * 0.08);
          // 白水
          float lam = 0.55 + 0.45 * max(dot(N, L), 0.0);
          vec3 foamC = vec3(0.92, 0.95, 0.97) * lam * 0.9 + envColor(vec3(0.0, 1.0, 0.0)) * 0.05;
          // 水体本身只带一点乳白（夹气），浪花和飞沫由白水层给出
          col = mix(col, foamC, clamp(foam * 0.18, 0.0, 0.15));
          vec4 fo = texture(uFoam, vUv);
          col = col * (1.0 - fo.a) + fo.rgb;
          gl_FragColor = vec4(col, 1.0);
          if (uDebug == 1) gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
          if (uDebug == 2) gl_FragColor = vec4(vec3(thick * 2.0), 1.0);
          if (uDebug == 3) gl_FragColor = vec4(vec3(foam), 1.0);
          if (uDebug == 4) gl_FragColor = vec4(vec3(fract(d * 4.0)), 1.0);
          if (uDebug == 5) gl_FragColor = vec4(refr, 1.0);
          if (uDebug == 6) gl_FragColor = vec4(envColor(Rw) * F, 1.0);
          if (uDebug == 7) gl_FragColor = vec4(vec3(F), 1.0);
          vec4 clip = uProj * vec4(P, 1.0);
          gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: true,
    });
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { uScene: { value: this.sceneRT.texture }, uSceneDepth: { value: this.sceneRT.depthTexture } },
      vertexShader: quadVS,
      fragmentShader: `in vec2 vUv; uniform sampler2D uScene, uSceneDepth; void main(){ gl_FragColor = vec4(texture(uScene, vUv).rgb, 1.0); gl_FragDepth = texture(uSceneDepth, vUv).r;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: true,
    });
    this.quad = new THREE.Mesh(this.quadGeo, this.compMat);
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene();
    this.qScene.add(this.quad);
  }

  setSize(w, h) {
    this.size.set(w, h);
    this.sceneRT.setSize(w, h);
    this.depthRT.setSize(w, h);
    this.blurA.setSize(w, h);
    this.blurB.setSize(w, h);
    this.thickRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.foamRT.setSize(w, h);
    this.common.uScreen.value.set(w, h);
  }

  setParticles(arr, n, worldMatrix) {
    this.posAttr.array.set(arr.subarray(0, n * 4));
    this.posAttr.clearUpdateRanges();
    this.posAttr.addUpdateRange(0, n * 4);
    this.posAttr.needsUpdate = true;
    this.geom.setDrawRange(0, n);
    this.common.uWorld.value.copy(worldMatrix);
  }

  render(scene, camera, glassScene, opts = {}) {
    const r = this.renderer;
    const w = this.size.x, h = this.size.y;
    this.common.uNear.value = camera.near; this.common.uFar.value = camera.far;
    const oldClear = r.getClearColor(new THREE.Color()); const oldAlpha = r.getClearAlpha();
    // 1 场景
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);
    // 2 水深度
    this.points.material = this.depthMat;
    this.common.uScreen.value.set(w, h);
    r.setRenderTarget(this.depthRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(this.pScene, camera);
    // 3 双边平滑（两轮可分离）
    this.quad.material = this.blurMat;
    const proj = camera.projectionMatrix.elements;
    this.blurMat.uniforms.uProjY.value = proj[5];
    this.blurMat.uniforms.uWorldR.value = opts.blurRadius ?? 0.045;
    let src = this.depthRT, dst = this.blurA;
    const passes = [[1, 0], [0, 1], [1, 0], [0, 1]];
    for (let i = 0; i < passes.length; i++) {
      this.blurMat.uniforms.uTex.value = src.texture;
      this.blurMat.uniforms.uDir.value.set(passes[i][0], passes[i][1]);
      this.blurMat.uniforms.uWorldR.value = (opts.blurRadius ?? 0.045) * (i < 2 ? 1.0 : 0.5);
      r.setRenderTarget(dst);
      r.render(this.qScene, this.quadCam);
      src = dst; dst = dst === this.blurA ? this.blurB : this.blurA;
    }
    const smooth = src;
    // 4 厚度与白水（半分辨率）
    this.points.material = this.thickMat;
    this.common.uScreen.value.set(w >> 1, h >> 1);
    r.setRenderTarget(this.thickRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(this.pScene, camera);
    this.common.uScreen.value.set(w, h);
    // 4b 白水层（全分辨率）
    this.points.material = this.foamMat;
    this.foamMat.uniforms.uWaterDepth.value = smooth.texture;
    if (opts.lightDirWorld) this.foamMat.uniforms.uLightDirV.value.copy(opts.lightDirWorld).transformDirection(camera.matrixWorldInverse);
    r.setRenderTarget(this.foamRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    const ac = r.autoClear; r.autoClear = false;
    for (let L = 0; L < 3; L++) { this.foamMat.uniforms.uLayer.value = L; r.render(this.pScene, camera); }
    r.autoClear = ac;
    // 5 合成到屏幕
    r.setRenderTarget(null);
    r.setClearColor(oldClear, oldAlpha);
    r.clear();
    const cu = this.compMat.uniforms;
    cu.uDepth.value = smooth.texture;
    cu.uProj.value.copy(camera.projectionMatrix);
    cu.uProjInv.value.copy(camera.projectionMatrixInverse);
    cu.uViewInv.value.copy(camera.matrixWorld);
    if (opts.lightDirWorld) cu.uLightDir.value.copy(opts.lightDirWorld).transformDirection(camera.matrixWorldInverse);
    cu.uTime.value = opts.time || 0;
    this.quad.material = this.compMat;
    r.render(this.qScene, this.quadCam);
    // 6 前侧玻璃
    if (glassScene) {
      const ac = r.autoClear; r.autoClear = false;
      r.render(glassScene, camera);
      r.autoClear = ac;
    }
  }
}
