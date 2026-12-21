// 底座、岸壁剖面、水体（平面反射 + 色块化倒影）、水下环境、消波块与浪花
import * as THREE from 'three';
import { makeCanvas, mulberry32, toonMat, addOutline, box, cyl, sph, clamp, lerp } from './util.js';
import { gustBand } from './sky.js';

export const BASE = 120;          // 底座边长
export const BASE_H = 16;         // 底座厚度
export const QUAY_X = 0;          // 码头/水域分界 x
export const WATER_Y = -2.6;      // 水面高度

// ---------- 平面反射（移植自 Reflector 思路，带裁剪平面） ----------
export class PlanarReflector extends THREE.Mesh {
  constructor(geometry, { textureWidth = 512, textureHeight = 512, clipBias = 0.003 } = {}) {
    super(geometry, new THREE.MeshBasicMaterial({ visible: false }));
    this.isReflector = true;
    this.renderTarget = new THREE.WebGLRenderTarget(textureWidth, textureHeight, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    });
    this.texture = this.renderTarget.texture;
    this.texture.matrixAutoUpdate = false;
    this.virtualCamera = new THREE.PerspectiveCamera();
    this.clipBias = clipBias;
    this._normal = new THREE.Vector3();
    this._reflectorWorldPosition = new THREE.Vector3();
    this._cameraWorldPosition = new THREE.Vector3();
    this._rotationMatrix = new THREE.Matrix4();
    this._lookAtPosition = new THREE.Vector3();
    this._clipPlane = new THREE.Vector4();
    this._view = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._q = new THREE.Vector4();
    this._reflectorPlane = new THREE.Plane();
    this._textureMatrix = new THREE.Matrix4();
  }
  update(renderer, scene, camera, hideList) {
    const r = this;
    if (hideList) for (const m of hideList) m.visible = false;
    const reflectorWorldPosition = r._reflectorWorldPosition.setFromMatrixPosition(r.matrixWorld);
    const cameraWorldPosition = r._cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    const rotationMatrix = r._rotationMatrix.extractRotation(r.matrixWorld);
    const normal = r._normal.set(0, 0, 1).applyMatrix4(rotationMatrix);
    const view = r._view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate();
    view.add(reflectorWorldPosition);
    rotationMatrix.extractRotation(camera.matrixWorld);
    const lookAtPosition = r._lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
    const target = r._target.subVectors(reflectorWorldPosition, lookAtPosition);
    target.reflect(normal).negate();
    target.add(reflectorWorldPosition);
    const virtualCamera = r.virtualCamera;
    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.near = camera.near; virtualCamera.far = camera.far;
    virtualCamera.fov = camera.fov; virtualCamera.aspect = camera.aspect;
    virtualCamera.updateMatrixWorld();
    virtualCamera.matrixWorldInverse.copy(virtualCamera.matrixWorld).invert();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);
    // 纹理矩阵
    const textureMatrix = r._textureMatrix.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1);
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);
    textureMatrix.multiply(r.matrixWorld);
    r.texture.matrix.copy(textureMatrix);
    // oblique 近平面裁剪
    const reflectorPlane = r._reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    const clipPlane = r._clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);
    const projectionMatrix = virtualCamera.projectionMatrix;
    const q = r._q;
    q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
    q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
    q.z = -1.0;
    q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    projectionMatrix.elements[2] = clipPlane.x;
    projectionMatrix.elements[6] = clipPlane.y;
    projectionMatrix.elements[10] = clipPlane.z + 1.0 - r.clipBias;
    projectionMatrix.elements[14] = clipPlane.w;

    r.visible = false;
    const gl = renderer;
    const currentRT = gl.getRenderTarget();
    const currentXr = gl.xr.enabled; gl.xr.enabled = false;
    const currentShadow = gl.shadowMap.enabled; gl.shadowMap.enabled = false;
    gl.setRenderTarget(r.renderTarget);
    gl.clear();
    gl.render(scene, virtualCamera);
    gl.setRenderTarget(currentRT);
    gl.xr.enabled = currentXr;
    gl.shadowMap.enabled = currentShadow;
    r.visible = true;
    if (hideList) for (const m of hideList) m.visible = true;
  }
}

// ---------- 纹理 ----------
function concreteTopTexture() {
  const rng = mulberry32(11);
  return makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#d7dbd8'; g.fillRect(0, 0, w, h);
    // 大块水渍
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, y = rng() * h, r = 30 + rng() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() > 0.5;
      grd.addColorStop(0, dark ? 'rgba(120,128,124,0.20)' : 'rgba(255,255,255,0.16)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    // 细噪点
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = `rgba(${rng() > 0.5 ? '90,98,96' : '235,238,236'},${0.05 + rng() * 0.09})`;
      g.fillRect(rng() * w, rng() * h, 1.6, 1.6);
    }
    // 混凝土板分缝（大网格）
    g.strokeStyle = 'rgba(105,112,110,0.35)'; g.lineWidth = 2.4;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke();
    }
    // 裂缝
    g.strokeStyle = 'rgba(100,108,106,0.25)'; g.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      g.beginPath(); let x = rng() * w, y = rng() * h; g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (rng() - 0.5) * 60; y += (rng() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  });
}
function concreteSideTexture() {
  const rng = mulberry32(23);
  return makeCanvas(512, 256, (g, w, h) => {
    g.fillStyle = '#c9cdc9'; g.fillRect(0, 0, w, h);
    // 砌块分缝
    g.strokeStyle = 'rgba(90,96,94,0.5)'; g.lineWidth = 2;
    const bh = h / 6;
    for (let r = 0; r <= 6; r++) { g.beginPath(); g.moveTo(0, r * bh); g.lineTo(w, r * bh); g.stroke(); }
    for (let r = 0; r < 6; r++) {
      const off = (r % 2) * 32;
      for (let c = -1; c < 9; c++) { g.beginPath(); g.moveTo(c * 64 + off, r * bh); g.lineTo(c * 64 + off, (r + 1) * bh); g.stroke(); }
    }
    // 潮位线（深浅不一的水痕）
    for (let i = 0; i < 5; i++) {
      const y = h * (0.35 + i * 0.12) + rng() * 8;
      g.fillStyle = `rgba(96,116,112,${0.16 + rng() * 0.14})`;
      g.fillRect(0, y, w, 3 + rng() * 5);
    }
    g.fillStyle = 'rgba(70,92,88,0.35)'; g.fillRect(0, h * 0.82, w, h * 0.18); // 底部深色浸水带
    for (let i = 0; i < 3800; i++) {
      g.fillStyle = `rgba(${rng() > 0.5 ? '80,88,86' : '225,228,225'},${0.05 + rng() * 0.08})`;
      g.fillRect(rng() * w, rng() * h, 1.5, 1.5);
    }
  });
}
function seabedTexture() {
  const rng = mulberry32(41);
  return makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8d8a72'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const s = rng();
      g.fillStyle = s > 0.6 ? 'rgba(70,70,58,0.5)' : s > 0.3 ? 'rgba(150,146,120,0.5)' : 'rgba(190,186,160,0.4)';
      g.beginPath(); g.arc(rng() * w, rng() * h, 1 + rng() * 3, 0, 7); g.fill();
    }
  });
}
export function foamTexture() {
  return makeCanvas(128, 128, (g, w, h) => {
    const rng = mulberry32(5);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = rng() * w, y = rng() * h, r = 2 + rng() * 8;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.85)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
}

// ---------- 消波块 ----------
function makeTetrapod(mat) {
  const g = new THREE.Group();
  const leg = new THREE.ConeGeometry(0.55, 2.6, 7);
  const dirs = [[0.7, 1, 0.2], [-0.7, 1, 0.25], [0.15, 1, -0.75], [-0.2, 1, 0.7]];
  for (const d of dirs) {
    const m = new THREE.Mesh(leg, mat);
    m.position.set(d[0] * 0.55, 1.0, d[2] * 0.55);
    m.rotation.set(d[2] * 0.55, 0, -d[0] * 0.55);
    g.add(m);
  }
  const core = sph(0.62, mat, 0, 1.15, 0); g.add(core);
  return g;
}

// ---------- 主构建 ----------
export function buildBase(scene, ctx) {
  const group = new THREE.Group();
  scene.add(group);
  const rng = mulberry32(99);

  const topTex = concreteTopTexture(); topTex.wrapS = topTex.wrapT = THREE.RepeatWrapping; topTex.repeat.set(6, 6);
  const sideTex = concreteSideTexture(); sideTex.wrapS = sideTex.wrapT = THREE.RepeatWrapping;

  // 陆域块（西半）
  const landMat = toonMat(0xc9cdc9, { map: sideTex });
  const land = box(BASE / 2, BASE_H, BASE, landMat, -BASE / 4, -BASE_H / 2, 0);
  land.castShadow = true; land.receiveShadow = true;
  group.add(land);
  // 码头顶面（湿水泥）
  const topMat = toonMat(0xdde1de, { map: topTex, gradient: 4 });
  const top = box(BASE / 2 + 0.4, 0.24, BASE + 0.4, topMat, -BASE / 4, -0.12, 0);
  top.receiveShadow = true;
  group.add(top);

  // 底板
  const bottom = box(BASE, 1.2, BASE, toonMat(0x9aa09c), 0, -BASE_H - 0.6, 0);
  group.add(bottom);

  // 东侧水体剖面墙（半透明青绿玻璃）
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0x4fb3ac, transparent: true, opacity: 0.42, shininess: 90,
    specular: 0xbfeef0, side: THREE.DoubleSide, depthWrite: false,
  });
  const eastWall = box(0.8, BASE_H, BASE, glassMat, BASE / 2, -BASE_H / 2, 0);
  eastWall.renderOrder = 6; group.add(eastWall);
  // 南北两侧的水体段
  const nWater = box(BASE / 2, BASE_H, 0.8, glassMat, BASE / 4, -BASE_H / 2, -BASE / 2);
  const sWater = box(BASE / 2, BASE_H, 0.8, glassMat, BASE / 4, -BASE_H / 2, BASE / 2);
  nWater.renderOrder = 6; sWater.renderOrder = 6;
  group.add(nWater, sWater);
  // 南北两侧的混凝土段
  const nLand = box(BASE / 2, BASE_H, 0.8, landMat, -BASE / 4, -BASE_H / 2, -BASE / 2);
  const sLand = box(BASE / 2, BASE_H, 0.8, landMat, -BASE / 4, -BASE_H / 2, BASE / 2);
  group.add(nLand, sLand);
  // 西墙
  const west = box(0.8, BASE_H, BASE, landMat, -BASE / 2, -BASE_H / 2, 0);
  group.add(west);
  // 泊船岸壁（x=0 面，面向水域）
  const berthWall = box(0.9, BASE_H, BASE, landMat, -0.45, -BASE_H / 2, 0);
  berthWall.castShadow = true;
  group.add(berthWall);

  // 水体体积（半透明）
  const waterVolMat = new THREE.MeshPhongMaterial({
    color: 0x3fa8a4, transparent: true, opacity: 0.34, shininess: 120,
    specular: 0xd8fffb, depthWrite: false,
  });
  const waterVol = box(BASE / 2 - 0.5, BASE_H - 2.6, BASE - 1, waterVolMat, BASE / 4 + 0.2, (-BASE_H + WATER_Y) / 2 - 0.1, 0);
  waterVol.renderOrder = 5;
  group.add(waterVol);

  // ---------- 水下环境 ----------
  const under = new THREE.Group();
  group.add(under);
  const bedTex = seabedTexture(); bedTex.wrapS = bedTex.wrapT = THREE.RepeatWrapping; bedTex.repeat.set(8, 8);
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(BASE / 2 - 1, BASE - 1), toonMat(0x8d8a72, { map: bedTex }));
  bed.rotation.x = -Math.PI / 2; bed.position.set(BASE / 4, -BASE_H + 0.6, 0);
  bed.receiveShadow = true;
  under.add(bed);
  // 碎石
  const rockMat = toonMat(0x7d7f76);
  for (let i = 0; i < 14; i++) {
    const r = 0.5 + rng() * 1.4;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
    rock.position.set(3 + rng() * (BASE / 2 - 8), -BASE_H + 0.6 + r * 0.5, -BASE / 2 + 4 + rng() * (BASE - 8));
    rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    under.add(rock);
  }
  // 沉底旧轮胎
  const tire = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.55, 8, 18), toonMat(0x2e2e2c));
  tire.position.set(38, -BASE_H + 1.1, 30); tire.rotation.x = Math.PI / 2; tire.rotation.z = 0.5;
  under.add(tire);
  // 锚链
  const chainMat = toonMat(0x4a4a48);
  const chainPts = [];
  for (let i = 0; i <= 16; i++) {
    const a = i / 16;
    chainPts.push(new THREE.Vector3(20 + a * 14, -BASE_H + 0.8 + Math.sin(a * Math.PI) * 0.7, -20 + a * 12));
  }
  const chainCurve = new THREE.CatmullRomCurve3(chainPts);
  for (let i = 0; i <= 22; i++) {
    const p = chainCurve.getPoint(i / 22);
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 5, 10), chainMat);
    link.position.copy(p);
    link.rotation.set(rng() * 3, rng() * 3, i * 0.7);
    under.add(link);
  }
  // 海草丛
  const weedMat = new THREE.MeshToonMaterial({ color: 0x3e8f5a, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
  weedMat.gradientMap = toonMat(0xffffff).gradientMap;
  ctx.weeds = [];
  const weedGeo = new THREE.PlaneGeometry(0.5, 2.6, 1, 6);
  weedGeo.translate(0, 1.3, 0);
  for (let i = 0; i < 22; i++) {
    const wm = new THREE.Mesh(weedGeo, weedMat);
    wm.position.set(2 + rng() * (BASE / 2 - 6), -BASE_H + 0.6, -BASE / 2 + 3 + rng() * (BASE - 6));
    wm.rotation.y = rng() * 6.3;
    wm.userData.ph = rng() * 6.3;
    wm.renderOrder = 7;
    under.add(wm);
    ctx.weeds.push(wm);
  }
  // 水下小鱼
  ctx.fish = [];
  const fishBody = new THREE.ConeGeometry(0.16, 0.9, 6); fishBody.rotateX(Math.PI / 2);
  const fishTail = new THREE.ConeGeometry(0.14, 0.4, 4); fishTail.rotateX(-Math.PI / 2); fishTail.translate(0, 0, -0.6);
  const fishMatA = toonMat(0xffe9a8), fishMatB = toonMat(0x9fd8e8);
  for (let i = 0; i < 10; i++) {
    const f = new THREE.Group();
    const b = new THREE.Mesh(fishBody, i % 3 ? fishMatA : fishMatB);
    const t = new THREE.Mesh(fishTail, b.material);
    f.add(b, t);
    f.userData = { seed: i * 13.7, r: 4 + hashR(i) * 16, y: -6 - hashR(i + 40) * 7, sp: 0.25 + hashR(i + 80) * 0.3, cx: 30, cz: 0 };
    under.add(f);
    ctx.fish.push(f);
  }
  function hashR(n) { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); }

  // ---------- 水面（反射 + 色块化 shader） ----------
  const reflGeo = new THREE.PlaneGeometry(1500, 1500, 96, 96);
  reflGeo.rotateX(-Math.PI / 2);
  const reflector = new PlanarReflector(reflGeo, { textureWidth: 640, textureHeight: 640 });
  reflector.position.y = WATER_Y;
  // 反射体不可见，由水面 shader 采样其纹理
  const foamTex = foamTexture();
  const zones = [];
  // 泡沫区域：岸壁沿线 + 消波块附近（x, z, 半径, 启用）
  for (let z = -56; z <= 56; z += 8) zones.push(new THREE.Vector4(0.5, z, 2.6, 1));
  const waterUniforms = {
    uRefl: { value: reflector.texture },
    uReflMatrix: { value: reflector.texture.matrix },
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uZones: { value: zones.map(z => z) },
    uFoamTex: { value: foamTex },
    uDeep: { value: new THREE.Color(0x2f8f96) },
    uShallow: { value: new THREE.Color(0x8fd8d2) },
    uSun: { value: new THREE.Vector3(0.55, 0.75, 0.35).normalize() },
    uGust: { value: new THREE.Vector4(0, 20, 0, 0) }, // 阵风波纹带 x, 宽, 强度
  };
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: waterUniforms,
    vertexShader: `
      uniform float uTime;
      uniform mat4 uReflMatrix;
      uniform vec4 uGust;
      varying vec4 vReflUv;
      varying vec3 vWorld;
      varying float vWave;
      void main(){
        vec3 p = position;
        float w = sin(p.x*0.35 + uTime*1.1)*0.5 + sin(p.z*0.42 - uTime*0.9)*0.5
                + sin((p.x+p.z)*0.21 + uTime*0.6)*0.6;
        // 阵风波纹带从海上推向码头
        float gd = p.x - uGust.x;
        w += uGust.z * sin(gd*1.1 - uTime*7.0) * exp(-gd*gd/(2.0*uGust.y*uGust.y)) * 1.6;
        p.y += w * 0.055;
        vWave = w;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vReflUv = uReflMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform sampler2D uRefl; uniform sampler2D uFoamTex;
      uniform float uTime; uniform vec3 uCam; uniform vec4 uZones[24];
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSun;
      varying vec4 vReflUv; varying vec3 vWorld; varying float vWave;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        // 波浪扭曲采样 → 倒影碎裂重组
        vec2 uv = vReflUv.xy / vReflUv.w;
        float d1 = sin(vWorld.x*0.8 + uTime*1.4) * 0.006 + sin(vWorld.z*1.1 - uTime*1.1)*0.006;
        float d2 = sin((vWorld.x - vWorld.z)*0.5 + uTime*0.8) * 0.005;
        vec3 refl = texture2D(uRefl, uv + vec2(d1, d2)).rgb;
        // 色块化（posterize）
        refl = floor(refl * 5.0 + hash(vWorld.xz*3.7 + floor(uTime*8.0)*0.13)) / 5.0;
        // 水体底色 + 视角混合
        vec3 viewDir = normalize(uCam - vWorld);
        float fres = pow(1.0 - max(viewDir.y, 0.0), 2.0);
        vec3 base = mix(uDeep, uShallow, clamp(vWave*0.5+0.5, 0.0, 1.0)*0.7 + fres*0.3);
        vec3 col = mix(base, refl, 0.55 + fres*0.35);
        // 暖金色粼光（稀疏、随视角增强）
        float gh = hash(vec2(floor(vWorld.x*0.30), floor(vWorld.z*0.95)) + floor(uTime*6.0)*0.37);
        float glint = smoothstep(0.993, 1.0, gh);
        col += vec3(1.0, 0.9, 0.6) * glint * (0.1 + fres*1.6);
        // 泡沫带
        float foam = 0.0;
        for (int i = 0; i < 24; i++) {
          vec4 z = uZones[i];
          if (z.w < 0.01) continue;
          float d = length(vWorld.xz - z.xy);
          float ring = smoothstep(z.z, z.z*0.4, d);
          float n = texture2D(uFoamTex, vWorld.xz*0.11 + uTime*0.02).r * 0.6 + 0.4;
          foam = max(foam, ring * n * (0.55 + 0.45*sin(uTime*2.2 + z.x*3.0 + z.y*1.7)));
        }
        col = mix(col, vec3(0.98, 1.0, 1.0), clamp(foam, 0.0, 1.0)*0.6);
        // 岸壁与防波堤的深青色水下阴影带
        float wallShade = mix(0.68, 1.0, smoothstep(0.5, 8.0, vWorld.x)) * mix(0.85, 1.0, smoothstep(-56.0, -46.0, vWorld.z));
        col *= wallShade;
        // 距离雾化，融入远景
        float dist = length(uCam - vWorld);
        col = mix(col, vec3(0.85, 0.93, 0.94), smoothstep(170.0, 560.0, dist));
        // 近岸处更通透，俯视可见水下鱼群与海床
        float alpha = mix(0.55, 0.93, smoothstep(1.0, 14.0, vWorld.x));
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const water = new THREE.Mesh(reflGeo, waterMat);
  water.position.y = WATER_Y;
  water.renderOrder = 8;
  water.frustumCulled = false;
  scene.add(water);
  // 反射体挂到场景（不可见网格，手动驱动 update）
  scene.add(reflector);
  ctx.reflector = reflector;
  ctx.waterUniforms = waterUniforms;

  // ---------- 消波块 + 浪花 ----------
  const tetMat = toonMat(0xd3d7d3);
  ctx.tetrapods = [];
  const spots = [[54, 52], [54, -52], [48, 57], [57, 44], [46, -57], [57, -40], [30, 56], [56, 20]];
  for (const [x, z] of spots) {
    const t = makeTetrapod(tetMat);
    t.position.set(x, WATER_Y + 0.8, z);
    t.rotation.y = rng() * 6.3;
    const s = 1.1 + rng() * 0.5; t.scale.setScalar(s);
    t.traverse(o => { o.castShadow = true; });
    const tetMeshes = [];
    t.traverse(o => { if (o.isMesh) tetMeshes.push(o); });
    for (const m of tetMeshes) addOutline(m, 0.04);
    group.add(t);
    ctx.tetrapods.push(t);
    zones.push(new THREE.Vector4(x, z, 4.2, 1));
  }
  // 消波块间的浪花片
  ctx.foamPatches = [];
  for (const [x, z] of spots) {
    const fm = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.55, depthWrite: false });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), fm);
    p.rotation.x = -Math.PI / 2; p.position.set(x, WATER_Y + 0.06, z);
    p.renderOrder = 9;
    scene.add(p);
    ctx.foamPatches.push({ mesh: p, mat: fm, ph: rng() * 6.3 });
  }
  // 补齐 uZones 数组到 24
  while (waterUniforms.uZones.value.length < 24) waterUniforms.uZones.value.push(new THREE.Vector4(0, 0, 0, 0));

  // ---------- 岸壁细节：系船环、锈梯、藤壶、水线海藻 ----------
  const ringMat = toonMat(0x5a4a3a);
  ctx.rings = [];
  for (let z = -50; z <= 50; z += 12.5) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 6, 14), ringMat);
    ring.position.set(0.06, -1.2, z);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    ctx.rings.push(ring);
  }
  // 锈蚀铁梯
  const ladderMat = toonMat(0x7a5a40);
  const ladder = new THREE.Group();
  for (const dz of [-0.45, 0.45]) {
    const rail = cyl(0.05, 0.05, 7, ladderMat, 0, -4.5, dz);
    ladder.add(rail);
  }
  for (let i = 0; i < 8; i++) ladder.add(cyl(0.04, 0.04, 0.9, ladderMat, 0, -1.2 - i * 0.85, 0).rotateZ(Math.PI / 2));
  ladder.position.set(0.1, 0, -30);
  group.add(ladder);
  // 藤壶/牡蛎壳（白色小点串）
  const barnMat = toonMat(0xe8e6da);
  for (let i = 0; i < 60; i++) {
    const b = sph(0.09 + rng() * 0.1, barnMat, 0.05 + rng() * 0.1, -2.6 - rng() * 3.5, -BASE / 2 + 2 + rng() * (BASE - 4), 5, 4);
    group.add(b);
  }
  // 水线处随水摆动的海藻
  const algaeMat = new THREE.MeshToonMaterial({ color: 0x4a9a62, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
  const algaeGeo = new THREE.PlaneGeometry(0.4, 1.8, 1, 5); algaeGeo.translate(0, 0.9, 0);
  ctx.algae = [];
  for (let i = 0; i < 26; i++) {
    const a = new THREE.Mesh(algaeGeo, algaeMat);
    a.position.set(0.12, WATER_Y - 0.7, -BASE / 2 + 2 + rng() * (BASE - 4));
    a.rotation.y = rng() * 6.3;
    a.userData.ph = rng() * 6.3;
    a.renderOrder = 7;
    group.add(a);
    ctx.algae.push(a);
  }

  // 反射通道中需要隐藏的物体（避免采样 own texture 的 feedback loop）
  ctx.reflHide = [water, ...ctx.foamPatches.map(f => f.mesh)];

  // ---------- 动画 ----------
  ctx.updaters.push((t, camPos) => {
    waterUniforms.uTime.value = t;
    waterUniforms.uCam.value.copy(camPos);
    const gb = gustBand(t);
    if (gb) waterUniforms.uGust.value.set(gb.x, gb.w, gb.s, 0);
    else waterUniforms.uGust.value.set(0, 20, 0, 0);
    reflector.update(ctx.renderer, scene, ctx.camera, ctx.reflHide || []);
    // 海草摆动
    for (const w of ctx.weeds) {
      w.rotation.z = Math.sin(t * 1.1 + w.userData.ph) * 0.22;
      w.rotation.x = Math.cos(t * 0.9 + w.userData.ph) * 0.16;
    }
    for (const a of ctx.algae) {
      a.rotation.z = Math.sin(t * 1.4 + a.userData.ph) * 0.3;
      a.rotation.x = Math.cos(t * 1.2 + a.userData.ph * 1.3) * 0.2;
    }
    // 小鱼游动（镜头靠近水面时散开）
    const nearWater = camPos.y < 6 && camPos.x > -10;
    for (const f of ctx.fish) {
      const u = f.userData;
      const a = t * u.sp + u.seed;
      const scatter = nearWater ? 6.0 : 0.0;
      const r = u.r + Math.sin(t * 0.7 + u.seed) * 1.5 + scatter * (0.5 + 0.5 * Math.sin(u.seed));
      const x = u.cx + Math.cos(a) * r;
      const z = u.cz + Math.sin(a) * r * 0.8;
      const y = u.y + Math.sin(t * 0.9 + u.seed * 2) * 0.6;
      f.position.set(x, y, z);
      f.rotation.y = -a + Math.PI / 2;
      f.rotation.z = Math.sin(t * 6 + u.seed) * 0.15;
    }
    // 浪花片呼吸
    for (const fp of ctx.foamPatches) {
      const s = 0.85 + 0.25 * Math.sin(t * 1.8 + fp.ph);
      fp.mesh.scale.set(s, s, 1);
      fp.mat.opacity = 0.3 + 0.22 * (0.5 + 0.5 * Math.sin(t * 2.4 + fp.ph * 2));
    }
  });

  return { group, water };
}
