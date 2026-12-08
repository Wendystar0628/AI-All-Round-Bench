// 场景二：多密度球与造浪水槽
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MPMSim, terrainHeightCells } from './mpm.js';
import { makeTankConfig } from './tankConfig.js';
import { FluidRenderer } from './fluidRenderer.js';
import { buildStage, buildPedestal, sharedTextures } from '../stage.js';
import { keyCam } from '../demos.js';

export const GROUPS = [
  { name: '轻球', density: 0.32, color: '#ffd21f' },
  { name: '半浸球', density: 0.72, color: '#ff4a2e' },
  { name: '中性球', density: 1.0, color: '#f4f6f8' },
  { name: '微沉球', density: 1.45, color: '#e23df0' },
  { name: '重球', density: 2.7, color: '#26282c' },
];
const PER_GROUP = 8;

function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 水下焦散与吸收：注入到标准材质
function patchUnderwater(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = `varying vec3 vWPos;
      uniform sampler2D uHeights; uniform vec2 uGrid; uniform float uDx; uniform vec2 uTankLW; uniform float uTime; uniform vec3 uSun;
      float causticPat(vec2 uv, float t){
        vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
        vec2 i = p; float c = 1.0; float inten = 0.005;
        for (int n = 0; n < 4; n++) {
          float tt = t * (1.0 - (3.5 / float(n + 1)));
          i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
          c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
        }
        c /= 4.0; c = 1.17 - pow(c, 1.4);
        return clamp(pow(abs(c), 8.0), 0.0, 1.6);
      }
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      {
        vec2 gc = vec2((vWPos.x + uTankLW.x * 0.5) / uDx + 2.0, (vWPos.z + uTankLW.y * 0.5) / uDx + 2.0);
        vec2 huv = (gc + 0.5) / uGrid;
        float hc = texture(uHeights, huv).r;
        float inTank = step(abs(vWPos.x), uTankLW.x * 0.5 + 0.004) * step(abs(vWPos.z), uTankLW.y * 0.5 + 0.004);
        float hW = (hc - 2.0) * uDx;
        float below = hW - vWPos.y;
        if (inTank > 0.5 && hc > 2.5 && below > 0.0) {
          vec2 e = 1.0 / uGrid;
          float hl = texture(uHeights, huv - vec2(e.x, 0.0)).r, hr = texture(uHeights, huv + vec2(e.x, 0.0)).r;
          float hd = texture(uHeights, huv - vec2(0.0, e.y)).r, hu = texture(uHeights, huv + vec2(0.0, e.y)).r;
          float lap = hl + hr + hd + hu - 4.0 * hc;
          vec2 grad = vec2(hr - hl, hu - hd) * 0.5;
          float focus = clamp(1.0 - lap * 1.6, 0.25, 2.6);
          float cp = causticPat(vWPos.xz * 1.6 + grad * 0.25, uTime * 0.9 + 23.0) * 0.7 + 0.45 * causticPat(vWPos.xz * 2.7 - grad * 0.35, uTime * 1.1 + 7.0);
          vec3 att = exp(-vec3(2.3, 0.65, 0.42) * below * 1.3);
          float fade = smoothstep(0.0, 0.025, below);
          outgoingLight = mix(outgoingLight, outgoingLight * att * (0.62 + 0.38 * focus), fade);
          outgoingLight += diffuseColor.rgb * uSun * att * cp * focus * 0.65 * fade;
        }
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'uw';
}

export class TankScene {
  static async create(app) {
    const cfg = makeTankConfig();
    const sim = await MPMSim.create(cfg);
    return new TankScene(app, cfg, sim);
  }

  constructor(app, cfg, sim) {
    this.app = app; this.cfg = cfg; this.sim = sim;
    this.groups = GROUPS.map((g) => Object.assign({}, g));
    this.scene = new THREE.Scene();
    this.glassScene = new THREE.Scene();
    const st = buildStage(this.scene, app.renderer, { floorY: -0.82, shadowExtent: 2.2 });
    st.key.position.set(1.4, 3.6, 2.2);
    this.stage = st;
    this.home = { pos: new THREE.Vector3(1.55, 1.05, 2.35), target: new THREE.Vector3(0.12, 0.12, 0), fov: 36 };
    this.fluid = new FluidRenderer(app.renderer, cfg.MAXP);
    this._foamHeights = true;
    this.time = 0;
    this.busy = false;
    this.events = [];
    this.wave = { running: false, amp: 0.05, freq: 0.75, env: 0, phase: 0, X: 0, V: 0, absX: 0 };
    this.U = {
      uHeights: { value: null }, uGrid: { value: new THREE.Vector2(cfg.GX, cfg.GZ) }, uDx: { value: cfg.dx },
      uTankLW: { value: new THREE.Vector2(cfg.L, cfg.W) }, uTime: { value: 0 }, uSun: { value: new THREE.Color(1.0, 0.96, 0.88).multiplyScalar(1.6) },
    };
    this.heightTex = new THREE.DataTexture(new Float32Array(cfg.GX * cfg.GZ), cfg.GX, cfg.GZ, THREE.RedFormat, THREE.FloatType);
    this.heightTex.magFilter = THREE.LinearFilter; this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
    this.U.uHeights.value = this.heightTex;
    this.fluid.foamMat.uniforms.uHeights.value = this.heightTex;
    this.fluid.foamMat.uniforms.uGrid.value.set(cfg.GX, cfg.GZ);
    this._buildTank();
    this._buildBalls();
    this._buildBubbles();
    this.worldMatrix = new THREE.Matrix4().makeTranslation(-2 * cfg.dx - cfg.L / 2, -2 * cfg.dx, -2 * cfg.dx - cfg.W / 2).multiply(new THREE.Matrix4().makeScale(cfg.dx, cfg.dx, cfg.dx));
    this.setSize(app.renderer);
    this.reset();
  }

  setSize(renderer) {
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.fluid.setSize(v.x, v.y);
  }

  // ---------- 构建 ----------
  _buildTank() {
    const { L, W, Hwall, dx } = this.cfg;
    const T = sharedTextures();
    const base = buildPedestal(L + 0.5, W + 0.5, -0.03, -0.82, {});
    this.scene.add(base);
    // 地形网格
    const nxs = 240, nzs = 48;
    const g = new THREE.PlaneGeometry(L, W, nxs, nzs);
    g.rotateX(-Math.PI / 2);
    const pa = g.attributes.position;
    const cols = new Float32Array(pa.count * 3);
    const sand = new THREE.Color('#c9b48a'), rock = new THREE.Color('#6f6a62'), dark = new THREE.Color('#8d7f63');
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i);
      const [gx, , gz] = this.cfg.toGrid(x, 0, z);
      const h = (terrainHeightCells(this.cfg, gx, gz) - 2) * dx;
      const n = 0.004 * Math.sin(x * 41 + z * 13) * Math.cos(z * 37 - x * 7);
      pa.setY(i, h + (h > 0.01 ? n * 2.5 : n * 0.4) - 0.003);
      const k = Math.min(1, h / 0.12);
      const c = sand.clone().lerp(dark, 0.3 * (0.5 + 0.5 * Math.sin(x * 9 + z * 21))).lerp(rock, k);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const sandTex = T.sand.clone(); sandTex.needsUpdate = true; sandTex.repeat.set(6, 1.2);
    const terrMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTex, roughness: 0.92, metalness: 0 });
    patchUnderwater(terrMat, this.U);
    const terr = new THREE.Mesh(g, terrMat);
    terr.receiveShadow = true;
    this.scene.add(terr);
    // 玻璃
    const glassMat = (side) => new THREE.ShaderMaterial({
      side, transparent: true, depthWrite: false,
      uniforms: { uTint: { value: new THREE.Color(0.62, 0.8, 0.86) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uTint; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){ vec3 n = normalize(vN); vec3 v = normalize(vV); float c = abs(dot(n, v));
          float f = 0.04 + 0.96 * pow(1.0 - c, 5.0);
          vec3 r = reflect(-v, n);
          float sky = smoothstep(0.1, 0.9, r.y);
          float strip = smoothstep(0.86, 0.98, r.y) * 2.5;
          vec3 col = uTint * (0.25 + 0.6 * sky) + vec3(strip);
          float a = clamp(0.035 + f * 0.9 + strip * f * 0.3, 0.0, 0.75);
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const H = Hwall;
    const panels = [
      { s: [L, H, 0.01], p: [0, H / 2, W / 2 + 0.005] },
      { s: [L, H, 0.01], p: [0, H / 2, -W / 2 - 0.005] },
      { s: [0.01, H, W], p: [L / 2 + 0.005, H / 2, 0] },
      { s: [0.01, H, W], p: [-L / 2 - 0.005, H / 2, 0] },
    ];
    for (const pnl of panels) {
      const geo = new THREE.BoxGeometry(...pnl.s);
      const back = new THREE.Mesh(geo, glassMat(THREE.BackSide)); back.position.set(...pnl.p); back.renderOrder = 2;
      this.scene.add(back);
      const front = new THREE.Mesh(geo, glassMat(THREE.FrontSide)); front.position.set(...pnl.p); front.renderOrder = 3;
      this.glassScene.add(front);
    }
    // 玻璃棱边高光（淡青色）与铝框
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xc8fff0, emissive: 0x48b098, emissiveIntensity: 0.55, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.8 });
    const alu = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 1, roughness: 0.28 });
    const e = 0.009;
    const addEdge = (sx, sy, sz, x, y, z, mat, sc) => { const m = new THREE.Mesh(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(sx, sy, sz) * 0.45), mat); m.position.set(x, y, z); m.castShadow = mat === alu; (sc || this.scene).add(m); return m; };
    // 顶边（玻璃厚度的亮边）
    addEdge(L + 0.02, e, e, 0, H, W / 2 + 0.005, edgeMat, this.glassScene);
    addEdge(L + 0.02, e, e, 0, H, -W / 2 - 0.005, edgeMat, this.glassScene);
    addEdge(e, e, W + 0.02, L / 2 + 0.005, H, 0, edgeMat, this.glassScene);
    addEdge(e, e, W + 0.02, -L / 2 - 0.005, H, 0, edgeMat, this.glassScene);
    // 竖直棱
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addEdge(0.022, H + 0.03, 0.022, sx * (L / 2 + 0.008), H / 2, sz * (W / 2 + 0.008), alu);
    // 底框
    addEdge(L + 0.05, 0.045, 0.03, 0, 0.0, W / 2 + 0.018, alu);
    addEdge(L + 0.05, 0.045, 0.03, 0, 0.0, -W / 2 - 0.018, alu);
    addEdge(0.03, 0.045, W + 0.05, L / 2 + 0.018, 0.0, 0, alu);
    addEdge(0.03, 0.045, W + 0.05, -L / 2 - 0.018, 0.0, 0, alu);
    // 水位刻度尺（后壁内侧）
    const rc = document.createElement('canvas'); rc.width = 64; rc.height = 512;
    const g2 = rc.getContext('2d');
    g2.fillStyle = 'rgba(255,255,255,0.0)'; g2.fillRect(0, 0, 64, 512);
    g2.strokeStyle = 'rgba(255,255,255,0.9)'; g2.fillStyle = 'rgba(255,255,255,0.9)'; g2.font = '20px sans-serif';
    for (let i = 0; i <= 50; i++) {
      const y = 512 - i * 512 / 50;
      const big = i % 5 === 0;
      g2.lineWidth = big ? 3 : 1.5;
      g2.beginPath(); g2.moveTo(0, y); g2.lineTo(big ? 34 : 18, y); g2.stroke();
      if (big && i > 0 && i < 50) g2.fillText(String(i), 38, y + 7);
    }
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace;
    const ruler = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.5), new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85 }));
    ruler.position.set(0.55, 0.25, -W / 2 + 0.003);
    this.scene.add(ruler);
    // 造浪板 + 推杆 + 电机箱
    const paddleMat = new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.45, metalness: 0.05 });
    const pg = new THREE.Group();
    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.024, H - 0.02, W - 0.006, 2, 0.006), paddleMat);
    plate.position.y = (H - 0.02) / 2 + 0.005; plate.castShadow = true;
    pg.add(plate);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffa21f, roughness: 0.5 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.03, W - 0.004), stripeMat); stripe.position.y = H - 0.03; pg.add(stripe);
    const rodMat = new THREE.MeshStandardMaterial({ color: 0xd0d5da, metalness: 1, roughness: 0.2 });
    for (const zz of [-W * 0.25, W * 0.25]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 16), rodMat);
      rod.rotation.z = Math.PI / 2; rod.position.set(-0.3, H * 0.82, zz); pg.add(rod);
    }
    this.scene.add(pg);
    this.paddle = pg;
    const motor = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.22, W * 0.8, 3, 0.02), new THREE.MeshStandardMaterial({ color: 0x30363d, roughness: 0.5, metalness: 0.4 }));
    motor.position.set(-L / 2 - 0.2, H * 0.82, 0); motor.castShadow = true;
    this.scene.add(motor);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), new THREE.MeshBasicMaterial({ color: 0x33ff88, toneMapped: false }));
    lamp.position.set(-L / 2 - 0.2, H * 0.82 + 0.06, W * 0.4 + 0.001); this.scene.add(lamp);
    this.lamp = lamp;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, H * 0.82, 0.08), new THREE.MeshStandardMaterial({ color: 0x30363d, roughness: 0.6 }));
    stand.position.set(-L / 2 - 0.2, H * 0.41 - 0.03, 0); this.scene.add(stand);
  }

  _buildBalls() {
    const n = GROUPS.length * PER_GROUP;
    this.nBalls = n;
    const geo = new THREE.SphereGeometry(this.cfg.ballRadius, 40, 24);
    // 赤道色带，便于看出滚动
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(0, 56, 256, 16);
    g.fillRect(60, 0, 10, 128); g.fillRect(188, 0, 10, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.32, metalness: 0.0 });
    patchUnderwater(mat, this.U);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) mesh.setColorAt(i, new THREE.Color(GROUPS[Math.floor(i / PER_GROUP)].color));
    this.scene.add(mesh);
    this.ballMesh = mesh;
    this.ballState = new Float32Array(this.cfg.MAXB * 16);
    this.ballParams = new Float32Array(this.cfg.MAXB * 4);
    this.prevSub = new Float32Array(n);
  }

  _buildBubbles() {
    this.bubbleMax = 700;
    this.bub = [];
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.32, envMapIntensity: 1.6, depthWrite: false });
    this.bubbleMesh = new THREE.InstancedMesh(geo, mat, this.bubbleMax);
    this.bubbleMesh.count = 0; this.bubbleMesh.frustumCulled = false;
    this.scene.add(this.bubbleMesh);
    this.rng = mulberry(7);
  }

  // ---------- 状态 ----------
  _initParticles() {
    const cfg = this.cfg;
    const rnd = mulberry(12345);
    const arr = this._pinit || (this._pinit = new Float32Array(cfg.MAXP * 4));
    let n = 0;
    const top = 2 + (cfg.depth / cfg.dx) * 1.035;
    for (let x = cfg.paddleRest + 0.5; x < cfg.GX - 2; x += 0.5) for (let z = 2.25; z < cfg.GZ - 2; z += 0.5) for (let y = 2.25; y < top; y += 0.5) {
      if (y < terrainHeightCells(cfg, x, z) + 0.2) continue;
      if (n >= cfg.MAXP) break;
      arr[n * 4] = x + (rnd() - 0.5) * 0.25; arr[n * 4 + 1] = y + (rnd() - 0.5) * 0.25; arr[n * 4 + 2] = z + (rnd() - 0.5) * 0.25; arr[n * 4 + 3] = 0;
      n++;
    }
    this.sim.uploadParticles(arr, n);
    this.np = n;
  }

  _placeBalls(mode, seed = 1) {
    // mode: 'rest' 全部停在槽外不激活；'drop' 从水面上方释放
    const cfg = this.cfg, dx = cfg.dx;
    const rnd = mulberry(seed * 7919 + 3);
    const S = this.ballState, P = this.ballParams;
    S.fill(0); P.fill(0);
    const r = cfg.ballRadius / dx;
    const n = this.nBalls;
    for (let i = 0; i < n; i++) {
      const gi = Math.floor(i / PER_GROUP), k = i % PER_GROUP;
      // 每组在槽中段排成一簇，各组沿槽长错开
      const xw = -0.85 + gi * 0.33 + (k % 2) * 0.13 + (rnd() - 0.5) * 0.04;
      const zw = -0.21 + Math.floor(k / 2) * 0.14 + (rnd() - 0.5) * 0.03;
      const yw = cfg.depth + 0.16 + (k % 3) * 0.07 + gi * 0.03 + rnd() * 0.04;
      const [gx, gy, gz] = cfg.toGrid(xw, yw, zw);
      S[i * 16] = gx; S[i * 16 + 1] = gy; S[i * 16 + 2] = gz; S[i * 16 + 3] = r;
      S[i * 16 + 5] = -(1.2 + rnd() * 0.6) / dx;
      S[i * 16 + 15] = 1; // 四元数 w
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
      S[i * 16 + 12] = q.x; S[i * 16 + 13] = q.y; S[i * 16 + 14] = q.z; S[i * 16 + 15] = q.w;
      P[i * 4] = r; P[i * 4 + 1] = this.groups[gi].density; P[i * 4 + 2] = mode === 'drop' ? 1 : 0; P[i * 4 + 3] = gi;
    }
    this.sim.uploadBalls(S, P, n);
    this.prevSub.fill(0);
    if (this._pairCool) this._pairCool.fill(0);
  }

  reset() {
    this.time = 0;
    this.wave = Object.assign(this.wave, { running: false, env: 0, phase: 0, X: 0, V: 0, absX: 0, absV: 0, everRan: false });
    this._damp = 0;
    this.pending = [];
    this.bub.length = 0;
    this._bubT = 0;
    // 所有跨帧状态清零：同一个演示每次 begin 都从完全相同的初态开始
    this._etaNearPaddle = 0; this.foamRate = 0; this._dataReady = false;
    this.rng = mulberry(7);
    this._initParticles();
    this._placeBalls('drop', 1);
    this.events = [];
    this._dataReady = true;
    this.releaseCount = 0;
    this.foamTotal = 0;
  }

  setGroupDensity(i, v) {
    this.groups[i].density = v;
    for (let b = i * PER_GROUP; b < (i + 1) * PER_GROUP; b++) this.ballParams[b * 4 + 1] = v;
    this.sim.uploadBallParams(this.ballParams, this.nBalls);
  }

  setWave(key, v) { this.wave[key] = v; }

  action(act) {
    if (act === 'release') this.releaseBalls();
    else if (act === 'waveStart') this.wave.running = true;
    else if (act === 'waveStop') this.wave.running = false;
  }

  releaseBalls() {
    this.releaseCount++;
    // 用最新回读的球状态做基础，未激活或已在水中的都重新从上方放下
    this._placeBalls('drop', this.releaseCount + 1);
  }

  // ---------- 造浪板运动（每子步） ----------
  _paddleStep(dt) {
    const w = this.wave, cfg = this.cfg;
    const target = w.running ? 1 : 0;
    if (w.running) w.everRan = true;
    // 停机后水体逐渐平息（消波）：网格速度阻尼缓慢加大
    const dTarget = (!w.running && w.everRan) ? 1.7 : 0.0;
    this._damp = (this._damp || 0) + (dTarget - (this._damp || 0)) * Math.min(1, dt / 1.5);
    const rate = 1 / 1.6;
    if (w.env < target) w.env = Math.min(target, w.env + rate * dt); else w.env = Math.max(target, w.env - rate * 1.3 * dt);
    w.phase += 2 * Math.PI * w.freq * dt;
    const Xw = w.env * w.amp * Math.sin(w.phase);
    const Vw = w.env * w.amp * 2 * Math.PI * w.freq * Math.cos(w.phase);
    // 停机后主动消波：按板前水位推动造浪板吸收反射波，并缓慢回中
    let Va = 0;
    if (w.env < 0.98) {
      const eta = this._etaNearPaddle || 0;
      const c = Math.sqrt(9.81 * cfg.depth);
      Va = (-eta * c / cfg.depth * 1.0 * (1 - w.env)) * cfg.depth - w.absX * 0.8;
    }
    w.absX += Va * dt;
    w.absX = Math.max(-0.1, Math.min(0.1, w.absX));
    const X = Math.max(-0.13, Math.min(0.14, Xw + w.absX));
    w.V = (X - w.X) / dt;
    w.X = X;
    void Vw;
    return { paddleX: cfg.paddleRest + X / cfg.dx, paddleV: w.V / cfg.dx };
  }

  // ---------- 推进 ----------
  isBusy() { return this.busy; }
  async awaitIdle() { while (this.busy) await new Promise((r) => setTimeout(r, 4)); }
  async flush() { this.busy = true; try { await this.sim.readback(); this._applyReadback(); } finally { this.busy = false; } }

  requestAdvance(simT) {
    if (this.busy) return;
    this.busy = true;
    this.advanceToAsync(simT).finally(() => { this.busy = false; });
  }

  async advanceToAsync(simT) {
    const cfg = this.cfg;
    const steps = [];
    let t = this.time;
    const maxSteps = 600;
    while (t + cfg.dt * 0.5 < simT) {
      if (steps.length >= maxSteps) { await this.sim.run(steps.splice(0), cfg.phys); this._applyReadback(); }
      // 定时事件
      while (this.pending.length && this.pending[0].t <= t + 1e-9) {
        if (steps.length) { await this.sim.run(steps.splice(0), cfg.phys); this._applyReadback(); }
        this.pending.shift().fn();
      }
      t += cfg.dt;
      const p = this._paddleStep(cfg.dt);
      steps.push({ dt: cfg.dt, paddleX: p.paddleX, paddleV: p.paddleV, time: t, damp: this._damp });
      this.time = t;
    }
    while (this.pending.length && this.pending[0].t <= t + 1e-9) {
      if (steps.length) { await this.sim.run(steps.splice(0), cfg.phys); this._applyReadback(); }
      this.pending.shift().fn();
    }
    if (steps.length) { await this.sim.run(steps, cfg.phys); this._applyReadback(); }
  }

  _applyReadback() {
    const out = this.sim.out, cfg = this.cfg;
    // 高度场 → 焦散纹理
    this.heightTex.image.data.set(out.heights);
    this.heightTex.needsUpdate = true;
    // 造浪板前水位
    let s = 0, c = 0;
    const x0 = Math.round(cfg.paddleRest + this.wave.X / cfg.dx) + 3;
    for (let z = 4; z < cfg.GZ - 4; z++) for (let x = x0; x < x0 + 3; x++) { const h = out.heights[z * cfg.GX + x]; if (h > 2) { s += h; c++; } }
    if (c) this._etaNearPaddle = ((s / c) - 2) * cfg.dx - this._meanLevel();
    // 白水总量（用于浪声）
    let foam = 0;
    const P = out.pos;
    for (let i = 3; i < this.np * 4; i += 64) foam += P[i];
    const ft = foam * 16 / 2000;
    this.foamRate = Math.max(0, ft - (this.foamTotal || 0)) * 30;
    this.foamTotal = ft;
    // 入水事件与球-球碰撞
    const B = out.balls;
    for (let i = 0; i < this.nBalls; i++) {
      if (this.ballParams[i * 4 + 2] < 0.5) continue;
      const sub = B[i * 16 + 7];
      const vy = B[i * 16 + 5] * cfg.dx;
      if (this.prevSub[i] < 0.05 && sub > 0.08 && vy < -0.5) {
        const m = this.ballParams[i * 4 + 1];
        this.events.push({ type: 'splash', strength: Math.min(1.5, -vy * 0.35 * Math.sqrt(m)), pos: cfg.toWorld(B[i * 16], B[i * 16 + 1], B[i * 16 + 2]) });
        for (let k = 0; k < 14; k++) this._spawnBubble(i, 1.2);
      }
      const sp = Math.hypot(B[i * 16 + 4], B[i * 16 + 5], B[i * 16 + 6]) * cfg.dx;
      if (sub > 0.5 && sp > 0.5) for (let k = 0; k < Math.min(4, sp * 2); k++) this._spawnBubble(i, 0.5);
      this.prevSub[i] = sub;
    }
    // 球-球碰撞的声音事件（由回读的位置与速度判断相互接近的接触对）
    const r2 = 2 * cfg.ballRadius / cfg.dx + 0.15;
    const pc = this._pairCool || (this._pairCool = new Float32Array(this.nBalls * this.nBalls));
    for (let i = 0; i < this.nBalls; i++) {
      if (this.ballParams[i * 4 + 2] < 0.5) continue;
      for (let j = i + 1; j < this.nBalls; j++) {
        if (this.ballParams[j * 4 + 2] < 0.5) continue;
        const dx = B[i * 16] - B[j * 16], dy = B[i * 16 + 1] - B[j * 16 + 1], dz = B[i * 16 + 2] - B[j * 16 + 2];
        const d = Math.hypot(dx, dy, dz);
        const k = i * this.nBalls + j;
        if (d < r2) {
          const vn = ((B[i * 16 + 4] - B[j * 16 + 4]) * dx + (B[i * 16 + 5] - B[j * 16 + 5]) * dy + (B[i * 16 + 6] - B[j * 16 + 6]) * dz) / d * cfg.dx;
          if (pc[k] <= this.time && vn < -0.25) {
            this.events.push({ type: 'clack', strength: Math.min(1, -vn * 0.6), pos: cfg.toWorld(B[i * 16], B[i * 16 + 1], B[i * 16 + 2]) });
            pc[k] = this.time + 0.25;
          }
        }
      }
    }
    this._dataReady = true;
  }

  _meanLevel() { return this.cfg.depth; }

  _spawnBubble(bi, spread) {
    if (this.bub.length >= this.bubbleMax) return;
    const B = this.sim.out.balls, cfg = this.cfg, rnd = this.rng;
    const [x, y, z] = cfg.toWorld(B[bi * 16], B[bi * 16 + 1], B[bi * 16 + 2]);
    const vx = B[bi * 16 + 4] * cfg.dx, vy = B[bi * 16 + 5] * cfg.dx, vz = B[bi * 16 + 6] * cfg.dx;
    const sp = Math.hypot(vx, vy, vz) || 1;
    const r = cfg.ballRadius;
    // 球后方（尾流）生成
    const bx = x - vx / sp * r * 1.05 + (rnd() - 0.5) * r * spread, by = y - vy / sp * r * 1.05 + (rnd() - 0.5) * r * spread, bz = z - vz / sp * r * 1.05 + (rnd() - 0.5) * r * spread;
    this.bub.push({ x: bx, y: by, z: bz, vx: vx * 0.35, vy: vy * 0.35, vz: vz * 0.35, r: 0.0015 + rnd() * rnd() * 0.004, ph: rnd() * 6, life: 0 });
  }

  _stepBubbles(dt) {
    const cfg = this.cfg, H = this.sim.out.heights;
    const keep = [];
    for (const b of this.bub) {
      b.life += dt;
      b.vy += (4.5 - b.vy * 3.0) * dt;
      b.vx -= b.vx * 3.0 * dt; b.vz -= b.vz * 3.0 * dt;
      b.x += (b.vx + 0.04 * Math.sin(b.life * 18 + b.ph)) * dt; b.y += b.vy * dt; b.z += (b.vz + 0.04 * Math.cos(b.life * 15 + b.ph)) * dt;
      const [gx, , gz] = cfg.toGrid(b.x, 0, b.z);
      const ix = Math.max(0, Math.min(cfg.GX - 1, Math.round(gx))), iz = Math.max(0, Math.min(cfg.GZ - 1, Math.round(gz)));
      const surf = (H[iz * cfg.GX + ix] - 2) * cfg.dx;
      if (b.y < surf - 0.004 && b.life < 6) keep.push(b);
    }
    this.bub = keep;
    const m = this.bubbleMesh, mat = new THREE.Matrix4();
    m.count = keep.length;
    for (let i = 0; i < keep.length; i++) {
      const b = keep[i];
      mat.makeScale(b.r, b.r * 0.85, b.r).setPosition(b.x, b.y, b.z);
      m.setMatrixAt(i, mat);
    }
    m.instanceMatrix.needsUpdate = true;
  }

  // ---------- 演示 ----------
  setupFullDemo() {
    this.reset();
    this.groups.forEach((g, i) => { g.density = GROUPS[i].density; if (g.slider) g.slider._set(g.density); this.ballParams; });
    this.wave.amp = 0.016; this.wave.freq = 0.8;
    this._placeBalls('drop', 1);
    // 一开始就在落：把球放得离水面很近
    const S = this.ballState, cfg = this.cfg;
    for (let i = 0; i < this.nBalls; i++) {
      const gi = Math.floor(i / PER_GROUP);
      S[i * 16 + 1] = 2 + (cfg.depth + 0.07 + gi * 0.035 + (i % 3) * 0.03) / cfg.dx;
      S[i * 16 + 5] = -(1.6 + 0.25 * gi) / cfg.dx;
    }
    this.sim.uploadBalls(S, this.ballParams, this.nBalls);
    const P = (t, fn) => this.pending.push({ t, fn });
    P(1.3, () => { this.wave.running = true; this.wave.amp = 0.02; });
    P(3.3, () => { this.wave.amp = 0.042; });
    P(5.0, () => { this.wave.amp = 0.066; });
    P(6.6, () => { this.wave.amp = 0.108; });
    P(10.2, () => { this.wave.running = false; });
    this.pending.sort((a, b) => a.t - b.t);
    this.demoCamera = keyCam([
      { t: 0, pos: [0.5, 0.78, 1.22], target: [-0.18, 0.22, 0], fov: 38 },
      { t: 2.6, pos: [0.45, 0.7, 1.25], target: [-0.12, 0.2, 0], fov: 38 },
      { t: 4.4, pos: [0.75, 1.3, 2.75], target: [0.15, 0.1, 0], fov: 38 },
      { t: 6.6, pos: [0.85, 0.9, 2.0], target: [0.05, 0.18, 0], fov: 38 },
      { t: 8.5, pos: [0.55, 0.62, 1.45], target: [-0.1, 0.22, -0.04], fov: 38 },
      { t: 10.75, pos: [0.75, 0.55, 1.3], target: [0.2, 0.22, -0.04], fov: 38 },
      // 切到远端槽壁：来浪从左侧涌来，沿玻璃爬升、拍击、回落（慢放）
      { t: 10.77, pos: [1.0, 0.47, 0.74], target: [1.47, 0.34, -0.22], fov: 36 },
      { t: 12.55, pos: [1.04, 0.49, 0.78], target: [1.47, 0.34, -0.22], fov: 36 },
      // 拉远：反射浪往回走，与下一道来浪相遇
      { t: 14.1, pos: [1.55, 0.85, 1.85], target: [0.55, 0.24, 0], fov: 38 },
      { t: 15.3, pos: [0.15, 0.25, 1.45], target: [0.2, 0.17, 0], fov: 40 },
      { t: 17.5, pos: [0.2, 0.26, 1.5], target: [0.2, 0.16, 0], fov: 40 },
      { t: 19.85, pos: [0.65, 1.05, 2.55], target: [0.1, 0.12, 0], fov: 38 },    ]);
  }

  demoCamera(vt, simT, sc) { return { pos: this.home.pos, target: this.home.target, fov: 36 }; }

  // ---------- 显示 ----------
  syncVisuals() {
    if (!this._dataReady) return;
    this._dataReady = false;
    const out = this.sim.out, cfg = this.cfg;
    this.fluid.setParticles(out.pos, this.np, this.worldMatrix);
    const B = out.balls, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < this.nBalls; i++) {
      const active = this.ballParams[i * 4 + 2] > 0.5;
      const [x, y, z] = cfg.toWorld(B[i * 16], B[i * 16 + 1], B[i * 16 + 2]);
      p.set(x, y, z);
      q.set(B[i * 16 + 12], B[i * 16 + 13], B[i * 16 + 14], B[i * 16 + 15]);
      if (!(q.lengthSq() > 0.5)) q.set(0, 0, 0, 1);
      s.setScalar(active ? 1 : 0.0001);
      m.compose(p, q, s);
      this.ballMesh.setMatrixAt(i, m);
    }
    this.ballMesh.instanceMatrix.needsUpdate = true;
    this.paddle.position.x = -cfg.L / 2 + (cfg.paddleRest - 2) * cfg.dx + this.wave.X - 0.012;
    this.lamp.material.color.set(this.wave.running ? 0x33ff88 : 0x553322);
    this.U.uTime.value = this.time;
    const bdt = Math.max(0, Math.min(0.05, this.time - (this._bubT ?? this.time)));
    this._bubT = this.time;
    if (bdt > 0) this._stepBubbles(bdt);
  }

  render(renderer, camera) {
    const L = this.stage.key.position.clone().normalize();
    this.fluid.render(this.scene, camera, this.glassScene, { lightDirWorld: L, time: this.time, blurRadius: 0.04 });
  }

  drainEvents() { const e = this.events; this.events = []; return e; }

  ambient() {
    return { motor: this.wave.env * Math.min(1, Math.abs(this.wave.V) / 0.3), surf: Math.min(1, (this.foamRate || 0) / 40 + (this.foamTotal || 0) / 400) };
  }
}
