// 战场视图：实时渲染的三维场景（地形、网络设施、环境、塔与敌人的表现、路线标记、特效、镜头与拾取）。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CELL, TOWERS, ENTRANCE_COLORS, EXIT_COLORS } from './data.js';
import { FLY_Y } from './game.js';
import {
  buildTower, buildEnemy, buildBoss, buildNode, buildEntrance, buildExit, buildRack, buildCabinet, buildTank,
  buildIsolator, buildShieldBubble, buildEncryptCage, textSprite, textures, box, tor, oct, cone,
} from './models.js';
import { Particles, Rings, Beams, Bar, merge, at } from './fx.js';

export const THEMES = {
  corp: {
    bg0: 0x040912, bg1: 0x0d2a4a, fog: 0x06101c, fogD: 0.011, tile: 0x234a72, tileLine: 0x2fb8e8, platform: 0x2f5a8a,
    accent: 0x35d0ff, old: 0xb98050, key: 0xe6f4ff, keyI: 2.3, sky: 0x9cc8ff, ground: 0x0a1420, ambI: 1.0, rim: 0x35d0ff, rimI: 1.0, exposure: 1.12,
  },
  backbone: {
    bg0: 0x08061a, bg1: 0x2a1658, fog: 0x0c0920, fogD: 0.011, tile: 0x3a2f72, tileLine: 0x9a6cff, platform: 0x4a3c8c,
    accent: 0xa77bff, old: 0xc98a4b, key: 0xf3e8ff, keyI: 2.3, sky: 0xc0a8ff, ground: 0x120a26, ambI: 1.0, rim: 0xff8a3d, rimI: 1.0, exposure: 1.14,
  },
  airgap: {
    bg0: 0x030d0a, bg1: 0x123a2c, fog: 0x05130e, fogD: 0.011, tile: 0x24564a, tileLine: 0x3fe89a, platform: 0x2f6a58,
    accent: 0x4dffa6, old: 0xc98a4b, key: 0xfff1d2, keyI: 2.4, sky: 0xa8ffd6, ground: 0x081410, ambI: 1.0, rim: 0xffc24d, rimI: 1.0, exposure: 1.12,
  },
};

const ENEMY_H = { worm: 0.42, swarm: 0.55, trojan: 0.55, ransom: 0.8, hotspot: 0.3, packer: 0.8, wankui: 2.1, mirage: 2.2, zheying: 1.4 };
const ENEMY_COL = { worm: 0xff3048, swarm: 0xff7a2a, trojan: 0xff3048, ransom: 0xff4ae0, hotspot: 0xff4ab0, packer: 0xff5aa0, wankui: 0xff3040, mirage: 0x40d0ff, zheying: 0xb040ff };
const ENEMY_SIZE = { worm: 1, swarm: 1.15, trojan: 1, ransom: 1, hotspot: 1, packer: 1.1, wankui: 1, mirage: 1, zheying: 1 };
const ROUTE_OFF = { A: -0.17, B: 0, C: 0.17 };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function ribbonGeometry(game, cells, off, y, width) {
  const pos = [], uv = [], idx = [];
  const hw = width / 2;
  for (let i = 0; i < cells.length - 1; i++) {
    const a = cells[i], b = cells[i + 1];
    const ax = game.cx(a), az = game.cz(a), bx = game.cx(b), bz = game.cz(b);
    const dx = bx - ax, dz = bz - az;
    const nx = -dz, nz = dx;
    const ox = nx * off, oz = nz * off;
    const base = pos.length / 3;
    pos.push(ax + ox + nx * hw, y, az + oz + nz * hw, ax + ox - nx * hw, y, az + oz - nz * hw,
      bx + ox + nx * hw, y, bz + oz + nz * hw, bx + ox - nx * hw, y, bz + oz - nz * hw);
    uv.push(i, 0, i, 1, i + 1, 0, i + 1, 1);
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function sectorGeometry(half, seg = 28) {
  const pos = [0, 0, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI / 2 - half + (2 * half * i) / seg;
    pos.push(Math.cos(a), 0, Math.sin(a));
    if (i > 0) idx.push(0, i, i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// 塔在战场上的显示比例（模型按 1 格宽设计，略放大以便在俯视镜头下看清）
const TOWER_SCALE = 1.2;
// 各威胁的主色（与 models.js 中的造型配色对应），用于出生 / 死亡 / 命中特效
const ENEMY_COLORS = {
  worm: 0xff3355, swarm: 0xff6a2a, trojan: 0x35ff9a, ransom: 0xd040ff, hotspot: 0xff5aa0, packer: 0xff8a5a,
  wankui: 0xff3040, shenlou: 0x40d0ff, zheying: 0xb040ff,
};

function routeMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uAlpha: { value: 1 }, uFlash: { value: 0 }, uDash: { value: 2.2 }, uSpeed: { value: 1.3 }, uChev: { value: 0.4 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uAlpha; uniform float uFlash; uniform float uDash; uniform float uSpeed; uniform float uChev; varying vec2 vUv;
      void main(){
        float d = fract(vUv.x * uDash - uTime * uSpeed + abs(vUv.y - 0.5) * uChev);
        float a = smoothstep(0.0, 0.05, d) * (1.0 - smoothstep(0.48, 0.54, d));
        a = max(a, 0.2);
        float e = clamp(1.0 - abs(vUv.y - 0.5) * 2.0, 0.0, 1.0);
        vec3 c = mix(uColor, vec3(1.0, 0.95, 0.6), uFlash * 0.7);
        gl_FragColor = vec4(c * (1.25 + uFlash * 1.6), a * sqrt(e) * uAlpha);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// 场景通道：先把场景画进一张多重采样（MSAA）目标，再拷贝到后期链。
// 这样做是因为 three r160 在解析（resolve）后会作废多重采样缓冲，泛光通道若再向同一张
// 多重采样目标叠加混合，起点内容未定义，在部分显卡上会整屏变黑。
class SceneMSAAPass extends Pass {
  constructor(scene, camera, samples) {
    super();
    this.scene = scene; this.camera = camera; this.samples = samples;
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    this.copy = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // 软压高光：叠加型特效（粒子、光束）在重叠处会累加出很高的亮度，
      // 不加限制的话泛光会把整片区域烧成白色。2.0 以上逐渐压缩，上限约 4.0。
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float m = max(max(c.r, c.g), c.b);
          if (m > 2.0) { float k = m - 2.0; c *= (2.0 + k / (1.0 + k * 0.5)) / m; }
          gl_FragColor = vec4(c, 1.0); }`,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.copy);
  }
  setSize(w, h) { this.target.setSize(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.copy.uniforms.tDiffuse.value = this.target.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.target.dispose(); this.copy.dispose(); this.quad.dispose(); }
}

export class Battlefield {
  constructor(canvas, floaterRoot) {
    this.canvas = canvas;
    this.floaterRoot = floaterRoot;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 600);
    this.cam = { target: new THREE.Vector3(), yaw: 0, pitch: 0.98, dist: 26 };
    this.camGoal = { target: new THREE.Vector3(), yaw: 0, pitch: 0.98, dist: 26 };
    this.camDefault = true;
    this.insets = { l: 0, r: 0, t: 0, b: 0 };
    this.viewW = 1280; this.viewH = 720;
    this.vt = 0;
    this.game = null;
    this.levelRoot = null;
    this.towerViews = new Map();
    this.enemyViews = new Map();
    this.dying = [];
    this.floaters = [];
    this.nodeViews = new Map();
    this.entViews = []; this.exitViews = new Map();
    this.routeMeshes = {}; this.routeTags = {}; this.previewMeshes = {}; this.routeFlash = {};
    this.zoneViews = new Map(); this.hazardViews = new Map(); this.blockViews = new Map(); this.isoViews = new Map();
    this.sel = null;
    this.ray = new THREE.Raycaster();
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._m4 = new THREE.Matrix4();
    this._buildEnvironment();
    this._buildOverlays();
    this.particles = new Particles();
    this.rings = new Rings();
    this.beams = new Beams();
    this.scene.add(this.particles.points, this.rings.group, this.beams.group);
    this.bars = new THREE.Group(); this.scene.add(this.bars);
    this._buildComposer();
  }

  // ------------------------------------------------------------ 后期
  _buildComposer() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.composer) {
      this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose();
      this.composer.passes.forEach((p) => p.dispose && p.dispose());
    }
    const samples = size.x > 2700 ? 0 : 4;
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new SceneMSAAPass(this.scene, this.camera, samples));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.62, 0.6, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize(w, h) {
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._buildComposer();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const scale = (size.y / 2) / Math.tan((this.camera.fov * Math.PI) / 360);
    this.particles.mat.uniforms.uScale.value = scale;
    if (this.env) { this.env.flows.material.uniforms.uScale.value = scale; this.env.dust.material.uniforms.uScale.value = scale; }
    if (this.game && this.camDefault) this.resetCamera(true);
  }

  // ------------------------------------------------------------ 环境：天空、协议层、远景网络、数据流
  _buildEnvironment() {
    const env = this.env = {};
    const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uTop; uniform vec3 uBot; uniform vec3 uGlow; varying vec3 vD;
        void main(){ float h = vD.y; vec3 c = mix(uBot, uTop, smoothstep(-0.35, 0.75, h));
          float hq = (h + 0.04) * 4.5;
          c += uGlow * exp(-hq * hq) * 0.3;
          vec2 q = floor(vD.xz / max(0.2, abs(vD.y) + 0.35) * 70.0);
          float n = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
          c += step(0.9965, n) * (0.4 + 0.6 * fract(n * 91.7)) * smoothstep(-0.05, 0.5, h);
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -10;
    this.scene.add(sky);
    env.sky = sky;

    // 协议层
    env.layers = [];
    const names = ['应用层', '表示层', '会话层', '传输层', '网络层', '数据链路层', '物理层'];
    for (let i = 0; i < 7; i++) {
      const size = 70 + i * 12;
      const m = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uAlpha: { value: 0.6 - i * 0.065 }, uOffset: { value: new THREE.Vector2(i * 3.1, i * 1.7) }, uCell: { value: 2 }, uPulse: { value: 0 } },
        vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uAlpha; uniform vec2 uOffset; uniform float uCell; uniform float uPulse; varying vec2 vW;
          void main(){
            vec2 p = vW + uOffset;
            vec2 a = abs(fract(p / uCell - 0.5) - 0.5) / max(fwidth(p / uCell), vec2(1e-5));
            float line = 1.0 - min(min(a.x, a.y), 1.0);
            vec2 b = abs(fract(p / (uCell * 5.0) - 0.5) - 0.5) / max(fwidth(p / (uCell * 5.0)), vec2(1e-5));
            float major = 1.0 - min(min(b.x, b.y), 1.0);
            float d = length(vW);
            float fade = smoothstep(46.0, 6.0, d);
            float wq = (d - uPulse) * 0.35;
            float wave = exp(-wq * wq);
            float al = (line * 0.16 + major * 0.42 + wave * 0.35) * fade * uAlpha;
            gl_FragColor = vec4(uColor * (1.0 + wave), al);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
      plane.rotation.x = -Math.PI / 2;
      plane.position.y = -1.9 - i * 2.2 - i * i * 0.14;
      plane.renderOrder = -5;
      this.scene.add(plane);
      // 层名（平铺在层上）
      const c = document.createElement('canvas'); c.width = 512; c.height = 96;
      const x = c.getContext('2d');
      x.font = '600 50px "Microsoft YaHei","PingFang SC",sans-serif'; x.fillStyle = '#fff'; x.textBaseline = 'middle';
      x.fillText(names[i], 8, 34);
      x.font = '500 22px Consolas,"Courier New",monospace'; x.fillText('LAYER ' + (7 - i) + ' / ' + ['APPLICATION', 'PRESENTATION', 'SESSION', 'TRANSPORT', 'NETWORK', 'DATA LINK', 'PHYSICAL'][i], 10, 78);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const lm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55 - i * 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(9, 9 * 96 / 512), lm);
      lab.rotation.x = -Math.PI / 2;
      lab.position.set(-size / 2 + 7, plane.position.y + 0.02, size / 2 - 2.5);
      this.scene.add(lab);
      env.layers.push({ plane, m, lm });
    }

    // 远景网络集群
    const far = env.far = new THREE.Group();
    this.scene.add(far);
    const rnd = (() => { let a = 99; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
    const pts = [], lines = [], centers = [];
    for (let c = 0; c < 16; c++) {
      const ang = (c / 16) * Math.PI * 2 + rnd() * 0.3;
      const rad = 36 + rnd() * 38;
      const cx = Math.cos(ang) * rad * 1.3, cz = Math.sin(ang) * rad * 0.85 - 10, cy = -8 + rnd() * 20;
      centers.push(new THREE.Vector3(cx, cy, cz));
      const k = 6 + Math.floor(rnd() * 10);
      const local = [];
      for (let i = 0; i < k; i++) local.push(new THREE.Vector3(cx + (rnd() - 0.5) * 11, cy + (rnd() - 0.5) * 7, cz + (rnd() - 0.5) * 11));
      for (let i = 0; i < k; i++) {
        pts.push(local[i]);
        for (let j = i + 1; j < k; j++) if (local[i].distanceTo(local[j]) < 6 && rnd() < 0.5) lines.push(local[i], local[j]);
      }
    }
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.34, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), pts.length);
    const m4 = new THREE.Matrix4();
    pts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m4); });
    far.add(im);
    env.farNodes = im;
    const back = [];
    for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) {
      if (centers[i].distanceTo(centers[j]) < 62 && rnd() < 0.6) back.push(centers[i], centers[j]);
    }
    env.farLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    env.backLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(back), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }));
    far.add(env.farLines, env.backLines);
    const T = textures();
    env.halos = [];
    for (const c of centers) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.1 }));
      s.position.copy(c); s.scale.setScalar(16 + rnd() * 12);
      far.add(s); env.halos.push(s);
    }
    // 集群之间的数据流
    const N = 360;
    const st = new Float32Array(N * 3), en = new Float32Array(N * 3), off = new Float32Array(N), spd = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.floor(rnd() * centers.length);
      let b = Math.floor(rnd() * centers.length);
      if (b === a) b = (b + 1) % centers.length;
      st.set([centers[a].x + (rnd() - 0.5) * 6, centers[a].y + (rnd() - 0.5) * 4, centers[a].z + (rnd() - 0.5) * 6], i * 3);
      en.set([centers[b].x + (rnd() - 0.5) * 6, centers[b].y + (rnd() - 0.5) * 4, centers[b].z + (rnd() - 0.5) * 6], i * 3);
      off[i] = rnd(); spd[i] = 0.035 + rnd() * 0.07;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(st, 3));
    fg.setAttribute('aEnd', new THREE.BufferAttribute(en, 3));
    fg.setAttribute('aOff', new THREE.BufferAttribute(off, 1));
    fg.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));
    const flows = env.flows = new THREE.Points(fg, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uMap: { value: T.glow }, uColor: { value: new THREE.Color() } },
      vertexShader: `attribute vec3 aEnd; attribute float aOff; attribute float aSpeed; uniform float uTime; uniform float uScale; varying float vA;
        void main(){ float k = fract(uTime * aSpeed + aOff); vec3 p = mix(position, aEnd, k); vA = sin(k * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = 0.3 * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * 1.3, texture2D(uMap, gl_PointCoord).a * vA * 0.8); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    flows.frustumCulled = false;
    far.add(flows);
    // 战场附近的浮尘
    const D = 260;
    const dp = new Float32Array(D * 3), ds = new Float32Array(D);
    for (let i = 0; i < D; i++) { dp.set([(rnd() - 0.5) * 40, rnd() * 9 - 3, (rnd() - 0.5) * 30], i * 3); ds[i] = rnd(); }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
    const dust = env.dust = new THREE.Points(dg, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uMap: { value: T.glow }, uColor: { value: new THREE.Color() } },
      vertexShader: `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y + uTime * (0.12 + aSeed * 0.2) + 3.0, 9.0) - 3.0;
          p.x += sin(uTime * 0.3 + aSeed * 20.0) * 0.6; vA = 0.35 + 0.65 * aSeed;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (0.05 + aSeed * 0.07) * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, texture2D(uMap, gl_PointCoord).a * vA * 0.6); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    dust.frustumCulled = false;
    this.scene.add(dust);

    // 灯光
    env.hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
    env.key = new THREE.DirectionalLight(0xffffff, 2.2);
    env.key.position.set(-9, 17, 8);
    env.key.castShadow = true;
    env.key.shadow.mapSize.set(2048, 2048);
    const sc = env.key.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 10; sc.bottom = -10; sc.near = 2; sc.far = 50;
    env.key.shadow.bias = -0.0004; env.key.shadow.normalBias = 0.03;
    env.rim = new THREE.DirectionalLight(0xffffff, 1);
    env.rim.position.set(9, 7, -13);
    this.scene.add(env.hemi, env.key, env.key.target, env.rim, env.rim.target);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.011);
  }

  _applyTheme(th) {
    const env = this.env;
    env.sky.material.uniforms.uTop.value.setHex(th.bg1);
    env.sky.material.uniforms.uBot.value.setHex(th.bg0);
    env.sky.material.uniforms.uGlow.value.setHex(th.accent);
    this.scene.fog.color.setHex(th.fog); this.scene.fog.density = th.fogD;
    env.hemi.color.setHex(th.sky); env.hemi.groundColor.setHex(th.ground); env.hemi.intensity = th.ambI;
    env.key.color.setHex(th.key); env.key.intensity = th.keyI;
    env.rim.color.setHex(th.rim); env.rim.intensity = th.rimI;
    this.renderer.toneMappingExposure = th.exposure;
    for (const l of env.layers) { l.m.uniforms.uColor.value.setHex(th.accent); l.lm.color.setHex(th.accent); }
    env.farLines.material.color.setHex(th.accent);
    env.backLines.material.color.setHex(th.accent);
    env.farNodes.material.color.setHex(th.sky);
    for (const h of env.halos) h.material.color.setHex(th.accent);
    env.flows.material.uniforms.uColor.value.setHex(th.sky);
    env.dust.material.uniforms.uColor.value.setHex(th.accent);
  }

  // ------------------------------------------------------------ 覆盖层（部署预览、范围、路线预览、选中）
  _buildOverlays() {
    const o = this.ov = {};
    o.root = new THREE.Group(); this.scene.add(o.root);
    const quad = new THREE.PlaneGeometry(0.9, 0.9); quad.rotateX(-Math.PI / 2);
    o.valid = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }), 260);
    o.valid.count = 0; o.valid.frustumCulled = false; o.valid.renderOrder = 12;
    o.hover = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ color: 0x5dff9a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    o.hover.visible = false; o.hover.renderOrder = 13;
    o.cells = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }), 80);
    o.cells.count = 0; o.cells.frustumCulled = false; o.cells.renderOrder = 12;
    const ring = new THREE.RingGeometry(0.975, 1, 96); ring.rotateX(-Math.PI / 2);
    const mkRange = () => {
      const g = new THREE.Group();
      const r = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const f = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const s = new THREE.Mesh(sectorGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      g.add(r, f, s); g.visible = false; g.renderOrder = 14;
      o.root.add(g);
      return { g, r, f, s };
    };
    o.rangeHover = mkRange(); o.rangeSel = mkRange();
    o.selRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    o.selRing.visible = false; o.selRing.renderOrder = 15;
    o.seal = new THREE.Group();
    const sx = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    o.seal.add(sx);
    o.seal.visible = false; o.seal.renderOrder = 70;
    o.root.add(o.valid, o.hover, o.cells, o.selRing, o.seal);
    o.ghosts = {};
    // 弹道与连线对象池
    o.shots = [];
    for (let i = 0; i < 48; i++) {
      const bolt = new THREE.Mesh(box(0.05, 0.05, 0.36), new THREE.MeshBasicMaterial({ color: 0x9ff4ff }));
      const lock = new THREE.Mesh(oct(0.075), new THREE.MeshBasicMaterial({ color: 0xff4ae0 }));
      bolt.visible = lock.visible = false;
      o.root.add(bolt, lock);
      o.shots.push({ bolt, lock });
    }
    o.links = [];
    const lg = new THREE.BoxGeometry(1, 1, 1); lg.translate(0, 0, 0.5);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false; m.renderOrder = 24;
      o.root.add(m); o.links.push(m);
    }
    this._linkCur = 0;
  }

  _link(x0, y0, z0, x1, y1, z1, color, w = 0.02, alpha = 0.8) {
    if (this._linkCur >= this.ov.links.length) return;
    const m = this.ov.links[this._linkCur++];
    m.position.set(x0, y0, z0);
    this._v.set(x1, y1, z1);
    m.lookAt(this._v);
    m.scale.set(w, w, Math.max(0.001, this._v.distanceTo(m.position)));
    m.material.color.set(color);
    m.material.opacity = alpha;
    m.visible = true;
  }

  // ------------------------------------------------------------ 关卡加载
  loadLevel(game) {
    if (this.levelRoot) {
      this.scene.remove(this.levelRoot);
      this.levelRoot.traverse((obj) => {
        if (obj.material) { if (obj.material.map && obj.isSprite) obj.material.map.dispose(); obj.material.dispose(); }
        if (obj.isInstancedMesh) obj.dispose();
      });
    }
    for (const v of this.towerViews.values()) { if (v.bar) this.bars.remove(v.bar.group, v.sbar.group); }
    for (const v of this.enemyViews.values()) { if (v.bar) this.bars.remove(v.bar.group, v.sbar.group); }
    for (const v of this.dying) if (v.bar) this.bars.remove(v.bar.group, v.sbar.group);
    this.towerViews.clear(); this.enemyViews.clear(); this.dying.length = 0;
    this.nodeViews.clear(); this.exitViews.clear(); this.entViews.length = 0;
    this.zoneViews.clear(); this.hazardViews.clear(); this.blockViews.clear(); this.isoViews.clear();
    this.sel = null;
    this.routeFlash = {};
    for (const f of this.floaters) f.el.remove();
    this.floaters.length = 0;
    this.game = game;
    const th = this.theme = THEMES[game.map.theme];
    this._applyTheme(th);
    this.levelRoot = new THREE.Group();
    this.scene.add(this.levelRoot);
    this._buildTerrain();
    this._buildRoutes();
    this.setRoutePreview(null); this.setSeal(null); this.setHover(null); this.showValid(null); this.setCells(null); this.setSelection(null);
    this.camDefault = true;
    this.resetCamera(true);
  }

  cellTop(i) {
    const t = this.game.type[i];
    return t === CELL.PLATFORM ? 0.5 : 0;
  }

  _buildTerrain() {
    const g = this.game, th = this.theme, T = textures(), root = this.levelRoot;
    const L = { link: [], old: [], plat: [], node: [], ent: [], exit: [], fac: [], flow: [], gap: [] };
    for (let i = 0; i < g.n; i++) {
      const t = g.type[i];
      if (t === CELL.LINK) L.link.push(i); else if (t === CELL.OLD) L.old.push(i); else if (t === CELL.PLATFORM) L.plat.push(i);
      else if (t === CELL.NODE) L.node.push(i); else if (t === CELL.ENTRANCE) L.ent.push(i); else if (t === CELL.EXIT) L.exit.push(i);
      else if (t === CELL.FACILITY) L.fac.push(i); else if (t === CELL.FLOW) L.flow.push(i); else if (t === CELL.GAP) L.gap.push(i);
    }
    const inst = (geo, mat, list, y, cast = true, recv = true) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      const m4 = this._m4;
      list.forEach((idx, k) => { m4.makeTranslation(g.cx(idx), y, g.cz(idx)); im.setMatrixAt(k, m4); });
      im.count = list.length;
      im.castShadow = cast; im.receiveShadow = recv;
      root.add(im);
      return im;
    };
    const linkM = new THREE.MeshStandardMaterial({ map: T.link, color: th.tile, metalness: 0.6, roughness: 0.34 });
    const oldM = new THREE.MeshStandardMaterial({ map: T.old, color: th.old, metalness: 0.75, roughness: 0.46 });
    const platM = new THREE.MeshStandardMaterial({ map: T.platform, color: th.platform, metalness: 0.55, roughness: 0.36 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x131b27, metalness: 0.8, roughness: 0.4 });
    const edgeM = new THREE.MeshBasicMaterial({ color: th.tileLine });
    const oldEdgeM = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    const tipM = new THREE.MeshBasicMaterial({ color: th.accent });
    const slab = box(0.98, 0.14, 0.98);
    const frame = merge([at(box(0.98, 0.02, 0.025), 0, 0, 0.4775), at(box(0.98, 0.02, 0.025), 0, 0, -0.4775), at(box(0.025, 0.02, 0.95), 0.4775, 0, 0), at(box(0.025, 0.02, 0.95), -0.4775, 0, 0)]);
    const road = [...L.link, ...L.node, ...L.ent, ...L.exit];
    inst(slab, linkM, road, -0.07);
    inst(frame, edgeM, road, 0.0, false, false);
    inst(slab, oldM, L.old, -0.07);
    inst(frame, oldEdgeM, L.old, 0.0, false, false);
    inst(box(0.1, 0.5, 0.1), darkM, road, -0.39, false, false);
    inst(box(0.09, 0.05, 0.09), tipM, road, -0.66, false, false);
    inst(box(0.1, 0.5, 0.1), darkM, L.old, -0.39, false, false);
    inst(box(0.09, 0.05, 0.09), oldEdgeM, L.old, -0.66, false, false);
    // 设备平台：明显高于链路
    inst(box(0.88, 0.44, 0.88), darkM, L.plat, 0.22);
    inst(box(0.96, 0.06, 0.96), platM, L.plat, 0.47);
    inst(tor(0.3, 0.014, 6, 6), tipM, L.plat, 0.505, false, false).rotation.x = 0;
    inst(box(0.5, 0.12, 0.5), darkM, L.plat, -0.06, false, false);
    inst(box(0.14, 0.5, 0.14), darkM, L.plat, -0.37, false, false);
    inst(box(0.1, 0.05, 0.1), tipM, L.plat, -0.64, false, false);
    for (const im of root.children) if (im.isInstancedMesh && im.geometry.type === 'TorusGeometry') {
      const m4 = this._m4, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      for (let k = 0; k < im.count; k++) { m4.compose(new THREE.Vector3(g.cx(L.plat[k]), 0.505, g.cz(L.plat[k])), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); }
    }
    // 战场边框
    const bw = g.cols + 0.5, bd = g.rows + 0.5;
    const fm = new THREE.MeshBasicMaterial({ color: th.accent, transparent: true, opacity: 0.5 });
    for (const [w, d, x, z] of [[bw, 0.04, 0, -bd / 2], [bw, 0.04, 0, bd / 2], [0.04, bd, -bw / 2, 0], [0.04, bd, bw / 2, 0]]) {
      const m = new THREE.Mesh(box(w, 0.04, d), fm); m.position.set(x, -0.2, z); root.add(m);
    }

    // 交换节点
    for (const node of g.nodes) {
      const rig = buildNode(th.accent);
      const x = g.cx(node.idx), z = g.cz(node.idx);
      rig.group.position.set(x, 0, z);
      const label = textSprite(node.name, { height: 0.36, border: '#9fe8ff', size: 40 });
      label.position.set(x, 1.5, z);
      root.add(rig.group, label);
      this.nodeViews.set(node.id, { rig, label, state: null, stateSprite: null, x, z });
    }
    // 入口
    for (const k of g.entranceKeys) {
      const e = g.entrances[k];
      const rig = buildEntrance(ENTRANCE_COLORS[k]);
      const x = g.cx(e.idx), z = g.cz(e.idx);
      rig.group.position.set(x, 0, z);
      const cells = g.routes[k].cells;
      if (cells && cells.length > 1) {
        const dx = g.cx(cells[1]) - x, dz = g.cz(cells[1]) - z;
        rig.group.rotation.y = Math.atan2(dx, dz);
      }
      const label = textSprite(`${k} · ${e.name}`, { height: 0.46, border: ENTRANCE_COLORS[k], color: '#ffffff', sub: '入口' });
      label.position.set(x, 1.62, z);
      const pl = new THREE.PointLight(ENTRANCE_COLORS[k], 8, 5, 2);
      pl.position.set(x, 0.9, z);
      root.add(rig.group, label, pl);
      this.entViews.push(rig);
    }
    // 出口
    for (const k of g.exitKeys) {
      const e = g.exits[k];
      const rig = buildExit(EXIT_COLORS[k]);
      const x = g.cx(e.idx), z = g.cz(e.idx);
      rig.group.position.set(x, 0, z);
      const label = textSprite(`${k} · ${e.name}`, { height: 0.46, border: EXIT_COLORS[k], sub: '出口 · 中枢' });
      label.position.set(x, 1.7, z);
      const pl = new THREE.PointLight(EXIT_COLORS[k], 6, 5, 2);
      pl.position.set(x, 1.1, z);
      root.add(rig.group, label, pl);
      this.exitViews.set(k, { rig, x, z, idx: e.idx });
    }
    // 障碍设施
    for (const i of L.fac) {
      const h = 0.85 + hash(i) * 0.75;
      const rig = g.map.theme === 'airgap' ? (hash(i + 7) < 0.5 ? buildCabinet(h, th.accent) : buildTank(h, 0xffc24d)) : buildRack(h, th.accent);
      rig.group.position.set(g.cx(i), -0.1, g.cz(i));
      rig.group.rotation.y = Math.floor(hash(i + 3) * 4) * Math.PI / 2;
      root.add(rig.group);
    }
    // 公网流
    if (L.flow.length) {
      let c0 = 99, c1 = -1, r0 = 99, r1 = -1;
      for (const i of L.flow) { const c = i % g.cols, r = (i / g.cols) | 0; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
      const w = c1 - c0 + 1, d = r1 - r0 + 1;
      const cx = (c0 + c1) / 2 - (g.cols - 1) / 2, cz = (r0 + r1) / 2 - (g.rows - 1) / 2;
      const fm2 = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: T.flow }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0xff8a3d) }, uSize: { value: new THREE.Vector2(w, d) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform sampler2D uMap; uniform float uTime; uniform vec3 uColor; uniform vec2 uSize; varying vec2 vUv;
          void main(){ vec2 p = vUv * uSize * vec2(0.5, 1.0);
            float a = texture2D(uMap, vec2(p.x * 0.35 - uTime * 0.35, p.y * 0.9)).r;
            float b = texture2D(uMap, vec2(p.x * 0.22 - uTime * 0.2 + 0.37, p.y * 0.6 + 0.3)).r;
            float edge = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
            float al = (a * 0.7 + b * 0.5) * edge;
            gl_FragColor = vec4(uColor * (0.5 + al * 1.6), 0.3 + al * 0.7); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), fm2);
      plane.rotation.x = -Math.PI / 2; plane.position.set(cx, -0.3, cz);
      root.add(plane);
      this.flowPlane = plane;
      const pk = new THREE.InstancedMesh(box(0.16, 0.07, 0.1), new THREE.MeshBasicMaterial({ color: 0xffc890 }), 70);
      pk.userData = { c0, c1, r0, r1, cx, cz, w, d };
      root.add(pk);
      this.flowPackets = pk;
    } else { this.flowPlane = null; this.flowPackets = null; }
    // 气隙
    if (L.gap.length) {
      let c0 = 99, c1 = -1, r0 = 99, r1 = -1;
      for (const i of L.gap) { const c = i % g.cols, r = (i / g.cols) | 0; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
      const w = c1 - c0 + 1, d = r1 - r0 + 1;
      const cx = (c0 + c1) / 2 - (g.cols - 1) / 2, cz = (r0 + r1) / 2 - (g.rows - 1) / 2;
      const gm = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSize: { value: new THREE.Vector2(w, d) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uTime; uniform vec2 uSize; varying vec2 vUv;
          void main(){ vec2 p = vUv * uSize; vec2 a = abs(fract(p - 0.5) - 0.5) / fwidth(p);
            float line = 1.0 - min(min(a.x, a.y), 1.0);
            float sweep = 0.5 + 0.5 * sin(p.x * 1.3 + p.y * 0.9 - uTime * 1.6);
            vec3 c = mix(vec3(0.9, 0.12, 0.1), vec3(1.0, 0.55, 0.2), sweep);
            gl_FragColor = vec4(c * 1.4, line * (0.25 + 0.5 * sweep)); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const pit = new THREE.Mesh(new THREE.PlaneGeometry(w, d), gm);
      pit.rotation.x = -Math.PI / 2; pit.position.set(cx, -1.5, cz);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0x020403 }));
      back.rotation.x = -Math.PI / 2; back.position.set(cx, -1.52, cz);
      root.add(back, pit);
      this.gapPlane = pit;
      const strip = new THREE.MeshBasicMaterial({ color: 0xff4030 });
      const stripGeo = box(1, 0.05, 0.05);
      const edges = [];
      for (const i of L.gap) {
        const c = i % g.cols, r = (i / g.cols) | 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = c + dc, nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
          const j = nr * g.cols + nc;
          if (g.type[j] !== CELL.GAP && g.type[j] !== CELL.OLD) edges.push({ x: g.cx(i) + dc * 0.5, z: g.cz(i) + dr * 0.5, horiz: dc === 0 });
        }
      }
      const sm = new THREE.InstancedMesh(stripGeo, strip, edges.length);
      const m4 = this._m4, q = new THREE.Quaternion(), q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      edges.forEach((e, k) => { m4.compose(new THREE.Vector3(e.x, -0.02, e.z), e.horiz ? q2 : q, new THREE.Vector3(1, 1, 1)); sm.setMatrixAt(k, m4); });
      root.add(sm);
      this.gapEdges = { edges, mat: strip };
    } else { this.gapPlane = null; this.gapEdges = null; }
  }

  // ------------------------------------------------------------ 路线标记
  _buildRoutes() {
    const g = this.game;
    for (const k of g.entranceKeys) {
      if (this.routeMeshes[k]) { this.levelRoot.remove(this.routeMeshes[k]); this.routeMeshes[k].geometry.dispose(); this.routeMeshes[k].material.dispose(); }
      if (this.routeTags[k]) { this.levelRoot.remove(this.routeTags[k]); this.routeTags[k].material.map.dispose(); this.routeTags[k].material.dispose(); }
      const r = g.routes[k];
      const mesh = new THREE.Mesh(ribbonGeometry(g, r.cells, ROUTE_OFF[k], 0.035, 0.13), routeMaterial(ENTRANCE_COLORS[k]));
      mesh.renderOrder = 10; mesh.frustumCulled = false;
      this.levelRoot.add(mesh);
      this.routeMeshes[k] = mesh;
      const ex = this.exitViews.get(r.exit);
      const tag = textSprite(`${k} → ${r.exit}`, { height: 0.3, border: ENTRANCE_COLORS[k], size: 40, pad: 12 });
      const n = g.entranceKeys.indexOf(k);
      if (ex) tag.position.set(ex.x + 0.95, 0.35 + n * 0.36, ex.z - 0.1);
      this.levelRoot.add(tag);
      this.routeTags[k] = tag;
    }
  }

  setRoutePreview(pv) {
    const g = this.game;
    for (const k of Object.keys(this.previewMeshes)) {
      const m = this.previewMeshes[k];
      this.levelRoot.remove(m); m.geometry.dispose(); m.material.dispose();
      delete this.previewMeshes[k];
    }
    this.ov.root.visible = true;
    const dim = pv ? 0.35 : 1;
    for (const k of g.entranceKeys) this.routeMeshes[k].material.uniforms.uAlpha.value = dim;
    if (!pv) return;
    for (const k of pv.changed || []) {
      const cells = pv.routes[k].cells;
      if (!cells) continue;
      const mat = routeMaterial(0xffe14d);
      mat.uniforms.uDash.value = 1.4; mat.uniforms.uSpeed.value = 0.9; mat.uniforms.uChev.value = 0;
      const mesh = new THREE.Mesh(ribbonGeometry(g, cells, ROUTE_OFF[k] * 0.6, 0.075, 0.2), mat);
      mesh.renderOrder = 11; mesh.frustumCulled = false;
      this.levelRoot.add(mesh);
      this.previewMeshes[k] = mesh;
    }
  }

  setSeal(seal) {
    if (!seal) { this.ov.seal.visible = false; return; }
    const g = this.game;
    this.ov.seal.position.set(g.cx(seal.idx), this.cellTop(seal.idx) + 0.1, g.cz(seal.idx));
    this.ov.seal.visible = true;
  }

  // ------------------------------------------------------------ 部署预览
  static placeable(g, type, i) {
    const t = g.type[i];
    const def = TOWERS[type];
    if (def) {
      if (def.place === 'platform') return t === CELL.PLATFORM;
      if (def.place === 'node') return t === CELL.NODE;
      return t === CELL.LINK || t === CELL.OLD || (t === CELL.NODE && type === 'firewall');
    }
    if (type === 'isolator') return t === CELL.NODE;
    if (type === 'downgrade') return t === CELL.LINK || t === CELL.OLD;
    return false;
  }

  showValid(type) {
    const g = this.game, o = this.ov;
    if (!type) { o.valid.count = 0; return; }
    let n = 0;
    const m4 = this._m4;
    for (let i = 0; i < g.n && n < 260; i++) {
      if (!Battlefield.placeable(g, type, i)) continue;
      m4.makeTranslation(g.cx(i), this.cellTop(i) + 0.02 + (g.type[i] === CELL.NODE ? 0.32 : 0), g.cz(i));
      o.valid.setMatrixAt(n++, m4);
    }
    o.valid.count = n;
    o.valid.instanceMatrix.needsUpdate = true;
    const col = type === 'downgrade' || type === 'isolator' ? 0xffa53a : 0x35d0ff;
    o.valid.material.color.set(col);
  }

  setHover(h) {
    const o = this.ov, g = this.game;
    for (const k of Object.keys(o.ghosts)) o.ghosts[k].group.visible = false;
    if (!h || h.idx < 0) { o.hover.visible = false; return; }
    const top = this.cellTop(h.idx) + (g.type[h.idx] === CELL.NODE ? 0.32 : 0);
    o.hover.position.set(g.cx(h.idx), top + 0.03, g.cz(h.idx));
    o.hover.material.color.set(h.ok ? 0x5dff9a : 0xff3040);
    o.hover.visible = true;
    if (h.type && TOWERS[h.type]) {
      let rig = o.ghosts[h.type];
      if (!rig) { rig = buildTower(h.type); rig.group.scale.setScalar(TOWER_SCALE); o.root.add(rig.group); o.ghosts[h.type] = rig; }
      rig.group.visible = true;
      rig.group.position.set(g.cx(h.idx), this.cellTop(h.idx) + (g.type[h.idx] === CELL.NODE ? 0.3 : 0), g.cz(h.idx));
      rig.group.rotation.y = this.towerYaw(h.type, h.idx, h.facing);
      rig.update(0, this.vt, { aiming: false, aimYaw: 0, atk: 9, hit: 9, active: true });
    }
  }

  setCells(list, color = 0xffa53a) {
    const o = this.ov, g = this.game;
    if (!list) { o.cells.count = 0; return; }
    let n = 0;
    for (const i of list) {
      if (n >= 80) break;
      this._m4.makeTranslation(g.cx(i), this.cellTop(i) + 0.05, g.cz(i));
      o.cells.setMatrixAt(n++, this._m4);
    }
    o.cells.count = n; o.cells.instanceMatrix.needsUpdate = true;
    o.cells.material.color.set(color);
  }

  _setRange(rv, r) {
    if (!r) { rv.g.visible = false; return; }
    rv.g.visible = true;
    rv.g.position.set(r.x, r.y + 0.06, r.z);
    rv.r.material.color.set(r.color); rv.f.material.color.set(r.color); rv.s.material.color.set(r.color);
    if (r.half != null) {
      rv.r.visible = false; rv.f.visible = false; rv.s.visible = true;
      rv.s.geometry.dispose();
      rv.s.geometry = sectorGeometry(r.half);
      rv.s.scale.setScalar(r.r);
      rv.s.rotation.y = r.facing || 0;
    } else {
      rv.r.visible = true; rv.f.visible = true; rv.s.visible = false;
      rv.r.scale.setScalar(r.r); rv.f.scale.setScalar(r.r);
    }
  }

  setRangeHover(r) { this._setRange(this.ov.rangeHover, r); }

  towerYaw(type, idx, facing) {
    const g = this.game;
    if (type === 'interceptor') return facing || 0;
    if (type === 'firewall' && g.type[idx] !== CELL.NODE) {
      const c = idx % g.cols, r = (idx / g.cols) | 0;
      const w = (cc, rr) => cc >= 0 && rr >= 0 && cc < g.cols && rr < g.rows && g.walk[rr * g.cols + cc];
      const ew = w(c - 1, r) || w(c + 1, r), ns = w(c, r - 1) || w(c, r + 1);
      if (ew && !ns) return Math.PI / 2;
    }
    return 0;
  }

  setSelection(sel) {
    this.sel = sel;
    if (!sel) { this.ov.selRing.visible = false; this._setRange(this.ov.rangeSel, null); }
  }

  // ------------------------------------------------------------ 拾取与投影
  project(x, y, z) {
    this._v.set(x, y, z).project(this.camera);
    return { x: (this._v.x * 0.5 + 0.5) * this.viewW, y: (-this._v.y * 0.5 + 0.5) * this.viewH, behind: this._v.z > 1 };
  }

  cellScreen(idx, y) {
    return this.project(this.game.cx(idx), y ?? this.cellTop(idx), this.game.cz(idx));
  }

  pickCell(px, py, planeY = 0) {
    const g = this.game;
    const nx = (px / this.viewW) * 2 - 1, ny = -(py / this.viewH) * 2 + 1;
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-6) return -1;
    const t = (planeY - o.y) / d.y;
    if (t <= 0) return -1;
    const x = o.x + d.x * t, z = o.z + d.z * t;
    const c = Math.round(x + (g.cols - 1) / 2), r = Math.round(z + (g.rows - 1) / 2);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
    return r * g.cols + c;
  }

  // 屏幕附近最近的敌人或塔
  entityAt(px, py, radius = 34) {
    const g = this.game;
    let best = null, bd = radius * radius;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const y = e.flying ? FLY_Y : (ENEMY_H[e.type] || 0.5) * 0.5;
      const s = this.project(e.x, y, e.z);
      const d = (s.x - px) * (s.x - px) + (s.y - py) * (s.y - py);
      if (d < bd) { bd = d; best = { kind: 'enemy', id: e.id }; }
    }
    for (const t of g.towers) {
      const s = this.project(t.x, this.cellTop(t.idx) + 0.45, t.z);
      const d = (s.x - px) * (s.x - px) + (s.y - py) * (s.y - py);
      if (d < bd) { bd = d; best = { kind: 'tower', id: t.id }; }
    }
    return best;
  }

  // ------------------------------------------------------------ 镜头（与 Blender 视图操作一致）
  _applyCam(c) {
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    this.camera.position.set(c.target.x + Math.sin(c.yaw) * cp * c.dist, c.target.y + sp * c.dist, c.target.z + Math.cos(c.yaw) * cp * c.dist);
    this.camera.lookAt(c.target);
    this.camera.updateMatrixWorld();
  }

  getCamera() { return { target: this.camGoal.target.clone(), yaw: this.camGoal.yaw, pitch: this.camGoal.pitch, dist: this.camGoal.dist }; }

  setCamera(v, instant = false) {
    const c = this.camGoal;
    if (v.target) c.target.copy(v.target);
    if (v.yaw != null) c.yaw = v.yaw;
    if (v.pitch != null) c.pitch = v.pitch;
    if (v.dist != null) c.dist = v.dist;
    this.camDefault = false;
    if (instant) { this.cam.target.copy(c.target); this.cam.yaw = c.yaw; this.cam.pitch = c.pitch; this.cam.dist = c.dist; this._applyCam(this.cam); }
  }

  resetCamera(instant = false) {
    const g = this.game;
    if (!g) return;
    const w = this.viewW, h = this.viewH, ins = this.insets;
    const pitch = 0.98, yaw = 0;
    const corners = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 1.7]) corners.push(new THREE.Vector3(sx * g.cols / 2, y, sz * g.rows / 2));
    const tmp = { target: new THREE.Vector3(), yaw, pitch, dist: 20 };
    const fits = (dist) => {
      tmp.dist = dist; this._applyCam(tmp);
      for (const c of corners) {
        const p = this.project(c.x, c.y, c.z);
        if (p.x < ins.l || p.x > w - ins.r || p.y < ins.t || p.y > h - ins.b) return false;
      }
      return true;
    };
    let lo = 6, hi = 120;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    // 地图四角都是空域，可以略微超出安全区，让棋盘更大
    hi *= 0.9;
    tmp.dist = hi;
    this._applyCam(tmp);
    // 让地图中心对准安全区中心
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const c of corners) { const p = this.project(c.x, c.y, c.z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const dx = (x0 + x1) / 2 - (ins.l + w - ins.r) / 2, dy = (y0 + y1) / 2 - (ins.t + h - ins.b) / 2;
    const wp = (2 * hi * Math.tan((this.camera.fov * Math.PI) / 360)) / h;
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch));
    // 镜头向右 / 上移动，画面中的地图就向左 / 下移动
    tmp.target.addScaledVector(right, dx * wp).addScaledVector(up, -dy * wp);
    this.camGoal.target.copy(tmp.target); this.camGoal.yaw = yaw; this.camGoal.pitch = pitch; this.camGoal.dist = hi;
    this.defaultCam = { target: tmp.target.clone(), yaw, pitch, dist: hi };
    this.camDefault = true;
    if (instant) { this.cam.target.copy(tmp.target); this.cam.yaw = yaw; this.cam.pitch = pitch; this.cam.dist = hi; this._applyCam(this.cam); }
  }

  orbitBy(dx, dy) {
    this.camGoal.yaw -= dx * 0.006;
    this.camGoal.pitch = Math.min(1.5, Math.max(0.25, this.camGoal.pitch + dy * 0.005));
    this.camDefault = false;
  }

  panBy(dx, dy) {
    const c = this.camGoal;
    const k = c.dist * 0.0017;
    const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    c.target.x += (-dx * rx + dy * fx) * k;
    c.target.z += (-dx * rz + dy * fz) * k;
    this._clampTarget();
    this.camDefault = false;
  }

  zoomBy(delta, px, py) {
    const c = this.camGoal;
    const old = c.dist;
    const nd = Math.min(70, Math.max(4.5, old * Math.exp(delta * 0.0011)));
    // 朝光标所在的地面点缩放
    const nx = (px / this.viewW) * 2 - 1, ny = -(py / this.viewH) * 2 + 1;
    this._applyCam(this.cam);
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) > 1e-5) {
      const t = -o.y / d.y;
      if (t > 0) {
        const gx = o.x + d.x * t, gz = o.z + d.z * t;
        const f = 1 - nd / old;
        c.target.x += (gx - c.target.x) * f;
        c.target.z += (gz - c.target.z) * f;
      }
    }
    c.dist = nd;
    this._clampTarget();
    this.camDefault = false;
  }

  _clampTarget() {
    const g = this.game, c = this.camGoal;
    if (!g) return;
    c.target.x = Math.max(-g.cols / 2 - 2, Math.min(g.cols / 2 + 2, c.target.x));
    c.target.z = Math.max(-g.rows / 2 - 2, Math.min(g.rows / 2 + 2, c.target.z));
    c.target.y = 0;
  }

  // ------------------------------------------------------------ 实体视图
  _addTowerView(t) {
    const g = this.game;
    const rig = buildTower(t.type);
    const y = this.cellTop(t.idx) + (g.type[t.idx] === CELL.NODE ? 0.3 : 0);
    rig.group.position.set(t.x, y, t.z);
    rig.group.rotation.y = this.towerYaw(t.type, t.idx, t.facing);
    this.levelRoot.add(rig.group);
    const v = { rig, y, bar: new Bar(0.62, 0.07), sbar: new Bar(0.62, 0.035, 's'), bubble: null, cage: null, atkT: 9, hitT: 9, level: 0, branch: null, buildT: 0 };
    this.bars.add(v.bar.group, v.sbar.group);
    this.towerViews.set(t.id, v);
  }

  _updateTowerView(v, t, dt) {
    if (v.level !== t.level || v.branch !== t.branch) { v.rig.setLevel(t.level, t.branch); v.level = t.level; v.branch = t.branch; }
    v.atkT += dt; v.hitT += dt; v.buildT += dt;
    const k = Math.min(1, v.buildT / 0.35);
    const e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
    v.rig.group.scale.setScalar(Math.max(0.01, e) * TOWER_SCALE);
    let aimYaw = 0, aiming = false;
    if (t.aim && t.targetId) { aimYaw = Math.atan2(t.aim.x - t.x, t.aim.z - t.z) - v.rig.group.rotation.y; aiming = true; }
    v.rig.update(dt, this.vt, { aiming, aimYaw, idleYaw: 0, atk: v.atkT, hit: v.hitT, active: t.encrypted <= 0 });
    if (t.encrypted > 0 && !v.cage) { v.cage = buildEncryptCage(0.44, 0.9); v.rig.group.add(v.cage); }
    else if (t.encrypted <= 0 && v.cage) { v.rig.group.remove(v.cage); v.cage = null; }
    if (v.cage) v.cage.userData.update(this.vt);
    if (t.shield > 0 && !v.bubble) { v.bubble = buildShieldBubble(0.6, 0x5dff9a); v.bubble.position.y = 0.45; v.rig.group.add(v.bubble); }
    if (v.bubble) { v.bubble.visible = t.shield > 0; v.bubble.material.uniforms.uTime.value = this.vt; }
    const show = t.hp < t.maxHp || t.shield > 0 || (this.sel && this.sel.kind === 'tower' && this.sel.id === t.id);
    v.bar.set(t.hp / t.maxHp);
    v.bar.group.visible = show;
    v.bar.group.position.set(t.x, v.y + 1.08, t.z);
    v.bar.group.quaternion.copy(this.camera.quaternion);
    v.sbar.set(Math.min(1, t.shield / 140));
    v.sbar.group.visible = t.shield > 0;
    v.sbar.group.position.set(t.x, v.y + 1.16, t.z);
    v.sbar.group.quaternion.copy(this.camera.quaternion);
  }

  _addEnemyView(e) {
    const rig = e.isBoss ? buildBoss(e.type) : buildEnemy(e.type);
    rig.group.position.set(e.x, e.flying ? FLY_Y : 0, e.z);
    // 让成群敌人不完全重叠
    const v = { rig, jx: (hash(e.id) - 0.5) * 0.16, jz: (hash(e.id * 3 + 1) - 0.5) * 0.16, yaw: e.yaw, bar: null, sbar: null, bubble: null, stun: null, slow: null, mark: null, scan: null, type: e.type, size: ENEMY_SIZE[e.type] || 1 };
    if (!e.isBoss) {
      v.bar = new Bar(0.46, 0.055); v.sbar = new Bar(0.46, 0.03, 's');
      this.bars.add(v.bar.group, v.sbar.group);
    }
    this.levelRoot.add(rig.group);
    this.enemyViews.set(e.id, v);
    return v;
  }

  _updateEnemyView(v, e, dt) {
    const g = v.rig.group;
    const y = e.flying ? FLY_Y : 0;
    g.position.set(e.x + v.jx, y, e.z + v.jz);
    let d = e.yaw - v.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    v.yaw += d * Math.min(1, dt * 10);
    g.rotation.y = v.yaw;
    const sc = e.spawnT > 0 ? 1 - e.spawnT / 0.35 : 1;
    g.scale.setScalar(Math.max(0.05, sc) * v.size);
    const moving = !e.blockedBy && e.stunT <= 0 && !(e.assault && e.atAssault);
    v.rig.update(dt, this.vt, { moving, moved: e.moved, atk: e.anim.atk, hit: e.anim.hit, revealed: e.revealed, stage: e.boss ? e.boss.stage : 0 });
    v.rig.setFlash(Math.max(0, 1 - e.anim.hit / 0.16) * 0.9);
    // 状态
    const H = ENEMY_H[e.type] || 0.6;
    if (e.shield > 0 && !v.bubble) { v.bubble = buildShieldBubble(0.42 * v.size, 0x6fd8ff); v.bubble.position.y = H * 0.5; g.add(v.bubble); }
    if (v.bubble) { v.bubble.visible = e.shield > 0; v.bubble.material.uniforms.uTime.value = this.vt; v.bubble.material.uniforms.uHit.value = Math.max(0, 1 - e.anim.hit / 0.2); }
    if (e.stunT > 0 && !v.stun) {
      v.stun = new THREE.Mesh(tor(0.2, 0.022, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffc24d }));
      g.add(v.stun);
    }
    if (v.stun) { v.stun.visible = e.stunT > 0; v.stun.position.y = H + 0.12; v.stun.rotation.set(Math.PI / 2 + 0.3 * Math.sin(this.vt * 5), 0, this.vt * 6); }
    if (e.slowT > 0 && !v.slow) {
      v.slow = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.33, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4ab8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.add(v.slow);
    }
    if (v.slow) { v.slow.visible = e.slowT > 0; v.slow.position.y = 0.04; v.slow.rotation.y = this.vt * 2; }
    if (e.markT > 0 && !v.mark) { v.mark = new THREE.Mesh(oct(0.07), new THREE.MeshBasicMaterial({ color: 0xffe14d })); g.add(v.mark); }
    if (v.mark) { v.mark.visible = e.markT > 0; v.mark.position.y = H + 0.3; v.mark.rotation.y = this.vt * 4; }
    if (!e.revealed && e.scan > 0 && !v.scan) {
      v.scan = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.34, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb08cff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.add(v.scan);
    }
    if (v.scan) { v.scan.visible = !e.revealed && e.scan > 0; v.scan.position.y = 0.05; v.scan.scale.setScalar(0.4 + e.scan * 0.8); }
    if (v.bar) {
      const by = (e.flying ? FLY_Y : 0) + H + 0.2;
      v.bar.set(e.hp / e.maxHp);
      v.bar.group.visible = true;
      v.bar.group.position.set(e.x + v.jx, by, e.z + v.jz);
      v.bar.group.quaternion.copy(this.camera.quaternion);
      v.sbar.set(Math.min(1, e.shield / 40));
      v.sbar.group.visible = e.shield > 0;
      v.sbar.group.position.set(e.x + v.jx, by + 0.07, e.z + v.jz);
      v.sbar.group.quaternion.copy(this.camera.quaternion);
    }
  }

  _killEnemyView(v, e) {
    this.enemyViews.delete(e.id);
    v.deadT = 0;
    v.x = e.x; v.z = e.z; v.y0 = v.rig.group.position.y;
    if (v.bar) { v.bar.group.visible = false; v.sbar.group.visible = false; }
    if (v.bubble) v.bubble.visible = false;
    if (v.stun) v.stun.visible = false;
    if (v.slow) v.slow.visible = false;
    if (v.mark) v.mark.visible = false;
    if (v.scan) v.scan.visible = false;
    v.rig.setFlash(1);
    this.dying.push(v);
  }

  _removeEnemyView(v) {
    this.levelRoot.remove(v.rig.group);
    if (v.bar) this.bars.remove(v.bar.group, v.sbar.group);
  }

  floater(x, y, z, text, cls = '') {
    if (!this.floaterRoot || this.floaters.length > 46) return;
    const el = document.createElement('div');
    el.className = 'floater ' + cls;
    el.textContent = text;
    this.floaterRoot.appendChild(el);
    this.floaters.push({ el, x, y, z, t: 0, dur: 1.1 });
  }

  // ------------------------------------------------------------ 事件 → 特效
  _onEvent(ev) {
    const g = this.game, P = this.particles, R = this.rings, B = this.beams;
    switch (ev.type) {
      case 'spawn': {
        const e = ev.enemy;
        const col = e.isBoss ? 0xff3040 : ENEMY_COLORS[e.type];
        R.spawn(e.x, 0.1, e.z, 0.1, e.isBoss ? 2.4 : 0.6, col, e.isBoss ? 1.0 : 0.45, e.isBoss);
        if (e.isBoss) { this.floater(e.x, 2.6, e.z, `Boss · ${e.def.name}`, 'boss'); this.shake = 0.5; }
        break;
      }
      case 'death': {
        const e = ev.enemy;
        const col = ENEMY_COLORS[e.type];
        const y = e.flying ? FLY_Y : 0.3;
        P.burst(e.x, y, e.z, col, e.isBoss ? 90 : 16, e.isBoss ? 4 : 1.8, e.isBoss ? 0.3 : 0.14, e.isBoss ? 1.4 : 0.7, 2.5, 0.8);
        P.burst(e.x, y, e.z, 0xffffff, e.isBoss ? 40 : 5, 1.2, 0.09, 0.5, 1, 0.5);
        R.spawn(e.x, y, e.z, 0.1, e.isBoss ? 3.5 : 0.55, col, e.isBoss ? 0.9 : 0.35, e.isBoss);
        const v = this.enemyViews.get(e.id);
        if (v) this._killEnemyView(v, e);
        if (ev.reward) this.floater(e.x, y + 0.4, e.z, `+${ev.reward}`, 'gain');
        break;
      }
      case 'leak': {
        const e = ev.enemy;
        const ex = this.exitViews.get(ev.exit);
        if (ex) { ex.rig.hit = 0; R.spawn(ex.x, 0.5, ex.z, 0.2, 1.6, 0xff3040, 0.6, true); P.burst(ex.x, 0.7, ex.z, 0xff3040, 26, 2.4, 0.16, 0.8, 1.5); }
        this.floater(e.x, 1.2, e.z, `中枢 -${ev.dmg}`, 'bad');
        this.shake = Math.max(this.shake || 0, 0.18);
        break;
      }
      case 'towerHit': {
        const t = ev.tower;
        const v = this.towerViews.get(t.id);
        if (v) v.hitT = 0;
        const y = this.cellTop(t.idx) + 0.5;
        P.burst(t.x, y, t.z, 0xff7a3a, 5, 1.3, 0.08, 0.35, 2);
        if (ev.src && ev.src.x != null) B.spawn(ev.src.x, ev.src.flying ? FLY_Y : 0.3, ev.src.z, t.x, y, t.z, 0xff5a3a, 0.03, 0.18, 0.9);
        if (ev.dmg >= 3) this.floater(t.x + (Math.random() - 0.5) * 0.3, y + 0.5, t.z, `-${Math.round(ev.dmg)}`, 'dmg');
        break;
      }
      case 'towerDown': {
        const t = ev.tower;
        const y = this.cellTop(t.idx) + 0.4;
        P.burst(t.x, y, t.z, 0xffa040, 34, 2.6, 0.17, 0.9, 3);
        P.burst(t.x, y, t.z, 0x9fb4c8, 14, 2.0, 0.12, 0.8, 4);
        R.spawn(t.x, y, t.z, 0.2, 1.3, 0xff7a3a, 0.55, true);
        this.floater(t.x, y + 0.6, t.z, `${t.def.name}损毁`, 'bad');
        this.shake = Math.max(this.shake || 0, 0.15);
        break;
      }
      case 'deploy': {
        const t = ev.tower;
        const y = this.cellTop(t.idx) + 0.05;
        R.spawn(t.x, y, t.z, 0.1, 0.8, 0x5dff9a, 0.5);
        P.burst(t.x, y + 0.2, t.z, 0x9fffe0, 14, 1.4, 0.09, 0.5, -1.5, 0.4);
        break;
      }
      case 'upgrade': {
        const t = ev.tower;
        const y = this.cellTop(t.idx);
        R.spawn(t.x, y + 0.1, t.z, 0.2, 0.9, 0xffe14d, 0.6);
        R.spawn(t.x, y + 0.6, t.z, 0.2, 0.9, 0xffffff, 0.7);
        P.burst(t.x, y + 0.5, t.z, 0xffe14d, 22, 1.6, 0.1, 0.7, -2, 0.5);
        this.floater(t.x, y + 1.3, t.z, t.branch ? `${t.def.branches[t.branch].name}` : '升级 Lv.2', 'good');
        break;
      }
      case 'remove': {
        const t = ev.tower;
        R.spawn(t.x, this.cellTop(t.idx) + 0.1, t.z, 0.7, 0.1, 0x9fb4c8, 0.35);
        this.floater(t.x, 1.0, t.z, `+${ev.refund} 算力`, 'gain');
        break;
      }
      case 'melee': {
        const t = ev.tower, e = ev.enemy;
        const v = this.towerViews.get(t.id);
        if (v) v.atkT = 0;
        B.spawn(t.x, this.cellTop(t.idx) + 0.55, t.z, e.x, 0.25, e.z, 0x7fc8ff, 0.05, 0.16);
        P.burst(e.x, 0.3, e.z, 0x9fd8ff, 5, 1.2, 0.08, 0.3, 1);
        break;
      }
      case 'shot': {
        if (ev.kind === 'bolt') {
          const v = this.towerViews.get(ev.tower.id);
          if (v) v.atkT = 0;
          P.burst(ev.tower.x, this.cellTop(ev.tower.idx) + 0.42, ev.tower.z, 0x9ff4ff, 4, 0.9, 0.08, 0.2, 0);
        } else {
          P.burst(ev.enemy.x, 0.45, ev.enemy.z, 0xff4ae0, 6, 1.0, 0.09, 0.3, 0);
        }
        break;
      }
      case 'shotHit': {
        P.burst(ev.x, ev.y, ev.z, ev.kind === 'bolt' ? 0x9ff4ff : 0xff4ae0, 8, 1.4, 0.09, 0.35, 1);
        R.spawn(ev.x, ev.y, ev.z, 0.05, 0.3, ev.kind === 'bolt' ? 0x9ff4ff : 0xff4ae0, 0.22);
        break;
      }
      case 'pierce': {
        const t = ev.tower;
        const v = this.towerViews.get(t.id);
        if (v) v.atkT = 0;
        const y = this.cellTop(t.idx) + 0.42;
        B.spawn(t.x, y, t.z, ev.x1, 0.3, ev.z1, 0xdffcff, 0.07, 0.3);
        B.spawn(t.x, y, t.z, ev.x1, 0.3, ev.z1, 0x3fe0ff, 0.16, 0.22, 0.5);
        for (const id of ev.hits) { const e = g.enemyById.get(id); if (e) P.burst(e.x, 0.3, e.z, 0xdffcff, 8, 1.6, 0.1, 0.35, 1); }
        break;
      }
      case 'pulse': {
        const t = ev.tower;
        const v = this.towerViews.get(t.id);
        if (v) v.atkT = 0;
        R.spawn(t.x, this.cellTop(t.idx) + 0.1, t.z, 0.2, t.stats.range, 0xb08cff, 0.5, true, 0.8);
        break;
      }
      case 'skill': {
        const t = ev.tower;
        const y = this.cellTop(t.idx);
        if (ev.kind === 'trap') {
          R.spawn(t.x, y + 0.15, t.z, 0.2, 1.6, 0xffb347, 0.6, true);
          if (ev.burst) { P.burst(t.x, y + 0.4, t.z, 0xff6a3a, 40, 3, 0.18, 0.8, 2); this.shake = Math.max(this.shake || 0, 0.12); }
          this.floater(t.x, y + 1.2, t.z, '诱捕', 'good');
        } else {
          R.spawn(t.x, y + 0.3, t.z, 0.2, t.stats.range, 0x5dff9a, 0.7, true);
          for (const id of ev.victims) { const o = g.towerById.get(id); if (o) { R.spawn(o.x, this.cellTop(o.idx) + 0.4, o.z, 0.1, 0.7, 0x5dff9a, 0.5); } }
          this.floater(t.x, y + 1.2, t.z, '冗余切换', 'good');
        }
        break;
      }
      case 'stun': R.spawn(ev.enemy.x, 0.3, ev.enemy.z, 0.5, 0.15, 0xffc24d, 0.3); break;
      case 'reveal': {
        const e = ev.enemy;
        R.spawn(e.x, 0.3, e.z, 0.1, 0.7, 0xff3048, 0.4);
        this.floater(e.x, 0.9, e.z, e.cloakable ? '潜伏暴露' : '显形', 'warn');
        break;
      }
      case 'payload': {
        R.spawn(ev.x, 0.3, ev.z, 0.2, ev.r, 0xff7a2a, 0.55, true);
        P.burst(ev.x, 0.4, ev.z, 0xff7a2a, 36, 2.8, 0.17, 0.8, 2);
        this.floater(ev.x, 1.0, ev.z, '载荷释放', 'bad');
        this.shake = Math.max(this.shake || 0, 0.14);
        break;
      }
      case 'node': {
        const nd = ev.node, x = g.cx(nd.idx), z = g.cz(nd.idx);
        if (ev.isolated) {
          R.spawn(x, 0.1, z, 0.2, 1.5, 0xffa53a, 0.7, true);
          B.spawn(x, 0, z, x, 4, z, 0xffa53a, 0.12, 0.6, 0.7);
          this.floater(x, 1.4, z, '节点隔离', 'warn');
        } else {
          R.spawn(x, 0.1, z, 1.4, 0.2, 0x5dff9a, 0.6, true);
          P.burst(x, 0.4, z, 0x5dff9a, 20, 2, 0.1, 0.6, 2);
          this.floater(x, 1.4, z, '恢复直通', 'good');
        }
        break;
      }
      case 'routes': {
        this._buildRoutes();
        for (const k of ev.changed) {
          const r = g.routes[k];
          const p = this.project(g.cx(r.cells[Math.min(2, r.cells.length - 1)]), 0.6, g.cz(r.cells[Math.min(2, r.cells.length - 1)]));
          void p;
          const c = r.cells[Math.min(3, r.cells.length - 1)];
          this.floater(g.cx(c), 0.9, g.cz(c), `${k} 改道 → ${r.exit}`, 'route');
          this.routeFlash[k] = 4;
        }
        if (this._pv) { const pv = this._pv; this._pv = null; this.setRoutePreview(pv); }
        break;
      }
      case 'wormCopy': R.spawn(ev.src.x, 0.3, ev.src.z, 0.1, 0.6, 0xff6080, 0.4); this.floater(ev.src.x, 0.8, ev.src.z, '复制', 'warn'); break;
      case 'assault': {
        R.spawn(ev.x, 0.3, ev.z, 0.2, 1.2, 0xff7a2a, 0.45, true);
        P.burst(ev.x, 0.5, ev.z, 0xffa040, 16, 2.2, 0.12, 0.5, 3);
        B.spawn(ev.enemy.x, 0.4, ev.enemy.z, ev.x, 0.5, ev.z, 0xff7a2a, 0.08, 0.25);
        this.shake = Math.max(this.shake || 0, 0.1);
        break;
      }
      case 'assaultStart': this.floater(ev.enemy.x, 0.9, ev.enemy.z, '冲击节点', 'warn'); break;
      case 'lure': B.spawn(ev.tower.x, 0.5, ev.tower.z, ev.enemy.x, 0.3, ev.enemy.z, 0xffb347, 0.03, 0.5); this.floater(ev.enemy.x, 0.9, ev.enemy.z, '被诱骗', 'warn'); break;
      case 'shield': R.spawn(ev.enemy.x, 0.3, ev.enemy.z, 0.1, 0.5, 0x6fd8ff, 0.35); break;
      case 'aura': R.spawn(ev.enemy.x, 0.2, ev.enemy.z, 0.2, ev.enemy.def.aura.r, 0xff5aa0, 0.6); break;
      case 'shieldBreak': {
        const o = ev.enemy || ev.tower;
        if (o) { P.burst(o.x, 0.4, o.z, 0x6fd8ff, 12, 1.8, 0.08, 0.4, 2); }
        break;
      }
      case 'encrypt': {
        const t = ev.tower;
        R.spawn(t.x, this.cellTop(t.idx) + 0.4, t.z, 0.8, 0.2, 0xff3050, 0.4);
        this.floater(t.x, 1.3, t.z, '被加密', 'bad');
        break;
      }
      case 'cleanse': { const t = ev.tower; R.spawn(t.x, this.cellTop(t.idx) + 0.4, t.z, 0.1, 0.8, 0x5dff9a, 0.5); this.floater(t.x, 1.3, t.z, '已解密', 'good'); break; }
      case 'flood': {
        R.spawn(ev.x, 0.3, ev.z, 0.3, 2.6, 0xff5a3a, 0.8, true);
        R.spawn(ev.x, 0.3, ev.z, 0.2, 1.6, 0xffc080, 0.5, true);
        P.burst(ev.x, 0.5, ev.z, 0xff7a3a, 60, 3.6, 0.2, 1.0, 3);
        this.shake = Math.max(this.shake || 0, 0.3);
        this.floater(ev.x, 1.6, ev.z, '洪峰', 'bad');
        break;
      }
      case 'storm': {
        R.spawn(ev.x, 0.4, ev.z, 0.4, ev.r, 0xb070ff, 0.8, true);
        R.spawn(ev.x, 0.4, ev.z, 0.2, ev.r * 0.7, 0xffffff, 0.6);
        for (const t of g.towers) if (Math.hypot(t.x - ev.x, t.z - ev.z) <= ev.r) B.spawn(ev.x, 1.4, ev.z, t.x, 0.6, t.z, 0xc090ff, 0.06, 0.35);
        this.shake = Math.max(this.shake || 0, 0.2);
        break;
      }
      case 'bossPhase': {
        const e = ev.enemy;
        R.spawn(e.x, 0.4, e.z, 0.3, 3.2, 0xff3050, 0.9, true);
        P.burst(e.x, 1.0, e.z, 0xff5070, 50, 3, 0.2, 1, 1);
        this.floater(e.x, 2.8, e.z, `${e.def.name} · ${ev.name}`, 'boss');
        this.shake = Math.max(this.shake || 0, 0.25);
        break;
      }
      case 'bossSpawn': this.floater(ev.enemy.x, 2.2, ev.enemy.z, `释放 ${ev.n} 个${ev.type === 'worm' ? '蠕虫' : '木马'}`, 'warn'); break;
      case 'bossDown': this.shake = 0.6; break;
      case 'terrain': {
        for (const c of ev.cells) {
          const x = g.cx(c), z = g.cz(c);
          R.spawn(x, 0.2, z, 0.2, 1.1, ev.kind === 'lock' ? 0xff3050 : 0xb070ff, 0.6, true);
        }
        const c = ev.cells[0];
        if (ev.on) {
          this.floater(g.cx(c), 1.3, g.cz(c), ev.kind === 'lock' ? '运维环锁死' : '路由黑洞', 'bad');
          this.shake = Math.max(this.shake || 0, 0.15);
        } else this.floater(g.cx(c), 1.3, g.cz(c), ev.kind === 'lock' ? '锁死解除' : '黑洞消退', 'good');
        break;
      }
      case 'item': {
        if (ev.kind === 'isolator') { const x = g.cx(ev.node.idx), z = g.cz(ev.node.idx); R.spawn(x, 0.3, z, 0.2, 1.2, 0xffa53a, 0.5, true); this.floater(x, 1.5, z, '应急隔离', 'warn'); }
        else if (ev.kind === 'downgrade') { for (const c of ev.cells) R.spawn(g.cx(c), 0.1, g.cz(c), 0.1, 0.6, 0xffa53a, 0.5); this.floater(g.cx(ev.cells[0]), 1.0, g.cz(ev.cells[0]), '协议降级', 'warn'); }
        else { const t = ev.tower; R.spawn(t.x, this.cellTop(t.idx) + 0.4, t.z, 0.1, 0.9, 0x5dff9a, 0.6, true); P.burst(t.x, 0.8, t.z, 0x5dff9a, 20, 1.2, 0.1, 0.7, -2); this.floater(t.x, 1.3, t.z, '备份还原', 'good'); }
        break;
      }
      case 'isolatorHit': { const x = g.cx(ev.node.idx), z = g.cz(ev.node.idx); P.burst(x, 0.6, z, 0xffa53a, 10, 1.8, 0.1, 0.4, 2); this.floater(x, 1.2, z, `-${Math.round(ev.dmg)}`, 'dmg'); break; }
      case 'isolatorDown': { const x = g.cx(ev.node.idx), z = g.cz(ev.node.idx); P.burst(x, 0.6, z, 0xffa53a, 30, 2.6, 0.15, 0.8, 3); this.floater(x, 1.5, z, ev.src ? '隔离器被冲毁' : '隔离器失效', 'bad'); break; }
      case 'intel': {
        if (ev.node) this.floater(g.cx(ev.node.idx), 1.7, g.cz(ev.node.idx), '+1 情报 · 守住节点', 'intel');
        else if (ev.enemy) this.floater(ev.enemy.x, 1.0, ev.enemy.z, '+1 情报', 'intel');
        break;
      }
      case 'denied': {
        if (ev.idx >= 0 && ev.idx < g.n) { const x = g.cx(ev.idx), z = g.cz(ev.idx); R.spawn(x, this.cellTop(ev.idx) + 0.1, z, 0.2, 0.7, 0xff3040, 0.4); }
        break;
      }
      default: break;
    }
  }

  // ------------------------------------------------------------ 每帧更新
  update(dt) {
    const g = this.game;
    if (!g) return;
    this.vt += dt;
    const vt = this.vt;
    // 镜头
    const c = this.cam, cg = this.camGoal;
    const k = Math.min(1, dt * 14 + (dt === 0 ? 0 : 0));
    if (dt > 0) {
      c.target.lerp(cg.target, k); c.yaw += (cg.yaw - c.yaw) * k; c.pitch += (cg.pitch - c.pitch) * k; c.dist += (cg.dist - c.dist) * k;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
    this._applyCam(c);
    if (this.shake > 0) {
      const s = this.shake * 0.12;
      this.camera.position.x += Math.sin(vt * 61) * s; this.camera.position.y += Math.sin(vt * 47 + 1) * s;
      this.camera.updateMatrixWorld();
    }

    for (const ev of g.events) this._onEvent(ev);

    // 塔
    for (const t of g.towers) {
      if (!this.towerViews.has(t.id)) this._addTowerView(t);
      this._updateTowerView(this.towerViews.get(t.id), t, dt);
    }
    for (const [id, v] of this.towerViews) {
      if (!g.towerById.has(id)) { this.levelRoot.remove(v.rig.group); this.bars.remove(v.bar.group, v.sbar.group); this.towerViews.delete(id); }
    }
    // 敌人
    this._linkCur = 0;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const v = this.enemyViews.get(e.id) || this._addEnemyView(e);
      this._updateEnemyView(v, e, dt);
      // 阻挡 / 冲击 / 诱骗关系连线
      if (e.blockedBy) {
        const t = g.towerById.get(e.blockedBy);
        if (t) this._link(e.x, 0.28, e.z, t.x, this.cellTop(t.idx) + 0.45, t.z, 0xffc24d, 0.022, 0.85);
      } else if (e.assault && e.atAssault && e.assault.node.device) {
        const nd = e.assault.node;
        this._link(e.x, 0.35, e.z, g.cx(nd.idx), 0.45, g.cz(nd.idx), 0xff7a2a, 0.04, 0.9);
      } else if (e.luredBy) {
        const t = g.towerById.get(e.luredBy);
        if (t) this._link(e.x, 0.25, e.z, t.x, 0.4, t.z, 0xffb347, 0.015, 0.7);
      }
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const v = this.dying[i];
      v.deadT += dt;
      const kk = Math.min(1, v.deadT / 0.4);
      v.rig.group.scale.setScalar(Math.max(0.01, (1 - kk) * v.size));
      v.rig.group.position.y = v.y0 + kk * 0.25;
      v.rig.group.rotation.y += dt * 9;
      v.rig.setFlash(1 - kk);
      if (kk >= 1) { this._removeEnemyView(v); this.dying.splice(i, 1); }
    }
    for (let i = this._linkCur; i < this.ov.links.length; i++) this.ov.links[i].visible = false;
    // 攻击 / 治疗目标连线
    for (const t of g.towers) {
      const y = this.cellTop(t.idx);
      if (t.type === 'repair' && t.healIds.length) {
        for (const id of t.healIds) { const o = g.towerById.get(id); if (o) this._link(t.x, y + 0.5, t.z, o.x, this.cellTop(o.idx) + 0.5, o.z, 0x5dff9a, 0.035, 0.85); }
      } else if (t.type === 'interceptor' && t.targetId && t.encrypted <= 0) {
        const e = g.enemyById.get(t.targetId);
        if (e && !e.dead) this._link(t.x, y + 0.42, t.z, e.x, e.flying ? FLY_Y : 0.25, e.z, 0x3fe0ff, 0.012, 0.45);
      }
    }
    for (let i = this._linkCur; i < this.ov.links.length; i++) this.ov.links[i].visible = false;

    // 弹道
    for (let i = 0; i < this.ov.shots.length; i++) {
      const s = g.shots[i], o = this.ov.shots[i];
      if (!s) { o.bolt.visible = o.lock.visible = false; continue; }
      const bolt = s.kind === 'bolt';
      o.bolt.visible = bolt; o.lock.visible = !bolt;
      const m = bolt ? o.bolt : o.lock;
      m.position.set(s.x, s.y, s.z);
      if (bolt) {
        const e = g.enemyById.get(s.target);
        if (e) { this._v.set(e.x, e.flying ? FLY_Y : 0.3, e.z); m.lookAt(this._v); }
      } else { m.rotation.set(vt * 9, vt * 7, 0); }
      if (dt > 0) this.particles.spawn(s.x, s.y, s.z, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, bolt ? 0x3fe0ff : 0xff4ae0, 0.07, 0.22, 0, 1);
    }

    // 节点状态
    for (const nd of g.nodes) {
      const nv = this.nodeViews.get(nd.id);
      nv.rig.setIsolated(!!nd.device);
      nv.rig.update(dt, vt);
      const st = nd.device ? 'isolated' : (nd.relock > 0 ? 'relock' : 'open');
      const text = st === 'isolated' ? '隔离中' : (st === 'relock' ? `再次隔离 ${Math.ceil(nd.relock)}s` : '直通');
      if (nv.state !== text) {
        nv.state = text;
        if (nv.stateSprite) { this.levelRoot.remove(nv.stateSprite); nv.stateSprite.material.map.dispose(); nv.stateSprite.material.dispose(); }
        nv.stateSprite = textSprite(text, { height: 0.25, size: 36, pad: 10, border: st === 'isolated' ? '#ffa53a' : (st === 'relock' ? '#8a94a3' : '#5dff9a'), color: st === 'isolated' ? '#ffd9a0' : (st === 'relock' ? '#c0c8d4' : '#c8ffe0') });
        nv.stateSprite.position.set(nv.x, 1.16, nv.z);
        this.levelRoot.add(nv.stateSprite);
      }
      // 守点进度环
      if (nd.device && nd.device.kind === 'tower' && nd.hold > 0 && g.state === 'running') {
        if (!nv.hold) { nv.hold = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.6, 32, 1, 0, Math.PI * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc58bff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); this.levelRoot.add(nv.hold); }
        nv.hold.visible = true;
        nv.hold.position.set(nv.x, 0.08, nv.z);
        nv.hold.geometry.dispose();
        nv.hold.geometry = new THREE.RingGeometry(0.56, 0.6, 32, 1, 0, Math.PI * 2 * Math.min(1, nd.hold / 16)).rotateX(-Math.PI / 2);
      } else if (nv.hold) nv.hold.visible = false;
    }
    // 入口 / 出口
    for (const r of this.entViews) r.update(dt, vt);
    for (const ex of this.exitViews.values()) ex.rig.update(dt, vt);

    // 协议降级区域
    const seen = new Set();
    for (const z of g.zones) {
      seen.add(z.id);
      if (!this.zoneViews.has(z.id)) {
        const grp = new THREE.Group();
        const q = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
        const im = new THREE.InstancedMesh(q, new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }), z.cells.length);
        z.cells.forEach((c, k) => { this._m4.makeTranslation(g.cx(c), 0.045, g.cz(c)); im.setMatrixAt(k, this._m4); });
        grp.add(im);
        const lab = textSprite('旧协议', { height: 0.22, size: 34, pad: 8, border: '#ffa53a', color: '#ffe0b0' });
        lab.position.set(g.cx(z.cells[0]), 0.5, g.cz(z.cells[0]));
        grp.add(lab);
        this.levelRoot.add(grp);
        this.zoneViews.set(z.id, { grp, im });
      }
      const zv = this.zoneViews.get(z.id);
      zv.im.material.opacity = 0.28 + 0.14 * Math.sin(vt * 6);
    }
    for (const [id, zv] of this.zoneViews) if (!seen.has(id)) { this.levelRoot.remove(zv.grp); zv.im.material.dispose(); zv.grp.children[1].material.map.dispose(); zv.grp.children[1].material.dispose(); this.zoneViews.delete(id); }

    // Boss 预警
    seen.clear();
    for (const hz of g.hazards) {
      seen.add(hz.id);
      let hv = this.hazardViews.get(hz.id);
      if (!hv) {
        const grp = new THREE.Group();
        const cells = hz.cells || [hz.node ? hz.node.idx : hz.tower.idx];
        const q = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
        const im = new THREE.InstancedMesh(q, new THREE.MeshBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }), cells.length);
        cells.forEach((c, k) => { this._m4.makeTranslation(g.cx(c), 0.06, g.cz(c)); im.setMatrixAt(k, this._m4); });
        grp.add(im);
        const lab = textSprite(hz.kind === 'flood' ? '⚠ 洪峰' : (hz.kind === 'lock' ? '⚠ 即将锁死' : '⚠ 路由黑洞'), { height: 0.3, size: 38, pad: 10, border: '#ff3040', color: '#ffd0d0' });
        lab.position.set(g.cx(cells[0]), 1.0, g.cz(cells[0]));
        grp.add(lab);
        this.levelRoot.add(grp);
        hv = { grp, im };
        this.hazardViews.set(hz.id, hv);
      }
      const k = 1 - Math.max(0, hz.t) / (hz.kind === 'flood' ? 2.2 : 2.6);
      hv.im.material.opacity = 0.25 + 0.45 * Math.abs(Math.sin(vt * (6 + k * 14)));
    }
    for (const [id, hv] of this.hazardViews) if (!seen.has(id)) { this.levelRoot.remove(hv.grp); hv.im.material.dispose(); hv.grp.children[1].material.map.dispose(); hv.grp.children[1].material.dispose(); this.hazardViews.delete(id); }

    // 黑洞 / 锁死段
    seen.clear();
    for (const b of g.tempBlocks) {
      seen.add(b.id);
      let bv = this.blockViews.get(b.id);
      if (!bv) {
        const grp = new THREE.Group();
        const lock = b.kind === 'lock';
        for (const c of b.cells) {
          const x = g.cx(c), z = g.cz(c);
          if (lock) {
            for (const s of [-0.25, 0.25]) {
              const bar = new THREE.Mesh(box(1.0, 0.09, 0.09), new THREE.MeshBasicMaterial({ color: 0xff3050 }));
              bar.position.set(x, 0.4, z + s); bar.rotation.y = 0;
              const bar2 = new THREE.Mesh(box(0.09, 0.09, 1.0), new THREE.MeshBasicMaterial({ color: 0xff3050 }));
              bar2.position.set(x + s, 0.4, z);
              grp.add(bar, bar2);
            }
            const lk = new THREE.Mesh(oct(0.16), new THREE.MeshBasicMaterial({ color: 0xff6070 }));
            lk.position.set(x, 0.75, z);
            grp.add(lk);
          } else {
            const disc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x05010a }));
            disc.position.set(x, 0.03, z);
            const rg = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
            rg.position.set(x, 0.05, z);
            grp.add(disc, rg);
          }
        }
        const lab = textSprite(lock ? '锁死' : '路由黑洞', { height: 0.28, size: 38, pad: 10, border: lock ? '#ff3050' : '#b070ff', color: '#ffffff' });
        lab.position.set(g.cx(b.cells[1] || b.cells[0]), 1.25, g.cz(b.cells[1] || b.cells[0]));
        grp.add(lab);
        this.levelRoot.add(grp);
        bv = { grp, lock, t: 0 };
        this.blockViews.set(b.id, bv);
      }
      bv.t += dt;
      const fade = Math.min(1, b.t / 0.6, bv.t / 0.3);
      bv.grp.scale.set(1, fade, 1);
      if (!bv.lock) for (const ch of bv.grp.children) if (ch.geometry.type === 'RingGeometry') ch.rotation.y = vt * 3;
    }
    for (const [id, bv] of this.blockViews) if (!seen.has(id)) { this.levelRoot.remove(bv.grp); this.blockViews.delete(id); }

    // 应急隔离器
    seen.clear();
    for (const iso of g.isolators) {
      seen.add(iso.id);
      if (!this.isoViews.has(iso.id)) {
        const rig = buildIsolator();
        rig.group.position.set(g.cx(iso.node.idx), 0.3, g.cz(iso.node.idx));
        this.levelRoot.add(rig.group);
        this.isoViews.set(iso.id, rig);
      }
      const rig = this.isoViews.get(iso.id);
      rig.update(dt, vt);
      rig.group.scale.setScalar(1 + 0.06 * Math.sin(vt * 8));
    }
    for (const [id, rig] of this.isoViews) if (!seen.has(id)) { this.levelRoot.remove(rig.group); this.isoViews.delete(id); }

    // 路线
    for (const k of g.entranceKeys) {
      const m = this.routeMeshes[k];
      if (!m) continue;
      const u = m.material.uniforms;
      u.uTime.value = vt;
      const f = this.routeFlash[k] || 0;
      if (f > 0) this.routeFlash[k] = f - dt;
      u.uFlash.value = f > 0 ? Math.min(1, f / 1.5) * (0.6 + 0.4 * Math.sin(vt * 14)) : 0;
      const pm = this.previewMeshes[k];
      if (pm) { pm.material.uniforms.uTime.value = vt; pm.material.uniforms.uAlpha.value = 0.75 + 0.25 * Math.sin(vt * 8); }
    }

    // 选中标记
    const sel = this.sel;
    if (sel) {
      const o = this.ov;
      let x = 0, z = 0, y = 0, ok = false, range = null;
      if (sel.kind === 'tower') {
        const t = g.towerById.get(sel.id);
        if (t) {
          ok = true; x = t.x; z = t.z; y = this.cellTop(t.idx);
          const col = t.type === 'honeypot' ? 0xffb347 : (t.type === 'repair' ? 0x5dff9a : (t.type === 'sandbox' ? 0xb08cff : 0x3fe0ff));
          if (t.stats.range) range = { x, z, y, r: t.stats.range, color: col, half: t.type === 'interceptor' ? t.stats.half * Math.PI / 180 : null, facing: t.facing };
          else if (t.stats.lure) range = { x, z, y, r: t.stats.lure, color: col };
        }
      } else if (sel.kind === 'enemy') {
        const e = g.enemyById.get(sel.id);
        if (e && !e.dead) { ok = true; x = e.x; z = e.z; y = e.flying ? FLY_Y : 0; o.selRing.scale.setScalar(e.isBoss ? 3 : 1.2); }
      } else if (sel.kind === 'cell') {
        ok = true; x = g.cx(sel.idx); z = g.cz(sel.idx); y = this.cellTop(sel.idx) + (g.type[sel.idx] === CELL.NODE ? 0.3 : 0);
      }
      if (ok) {
        o.selRing.visible = true;
        o.selRing.position.set(x, y + 0.07, z);
        o.selRing.rotation.y = vt * 1.2;
      } else { o.selRing.visible = false; this.sel = null; }
      this._setRange(o.rangeSel, range);
    }
    if (this.ov.seal.visible) { this.ov.seal.rotation.y = vt * 3; this.ov.seal.scale.setScalar(1 + 0.2 * Math.sin(vt * 9)); }
    this.ov.valid.material.opacity = 0.16 + 0.08 * Math.sin(vt * 4);

    // 环境
    const env = this.env;
    env.flows.material.uniforms.uTime.value = vt;
    env.dust.material.uniforms.uTime.value = vt;
    env.far.rotation.y = vt * 0.004;
    for (let i = 0; i < env.layers.length; i++) {
      const l = env.layers[i];
      l.m.uniforms.uTime.value = vt;
      l.m.uniforms.uOffset.value.x = i * 3.1 + vt * 0.05 * (i % 2 ? 1 : -1);
      l.m.uniforms.uPulse.value = ((vt * 5 + i * 7) % 60);
    }
    if (this.flowPlane) {
      this.flowPlane.material.uniforms.uTime.value = vt;
      const pk = this.flowPackets, u = pk.userData, m4 = this._m4;
      for (let i = 0; i < pk.count; i++) {
        const sp = 0.9 + hash(i) * 1.6;
        const x = ((hash(i + 50) * (u.w + 6) + vt * sp) % (u.w + 6)) - (u.w + 6) / 2 + u.cx;
        const z = (hash(i + 90) - 0.5) * u.d + u.cz;
        m4.makeTranslation(x, -0.2 + 0.05 * Math.sin(vt * 2 + i), z);
        pk.setMatrixAt(i, m4);
      }
      pk.instanceMatrix.needsUpdate = true;
    }
    if (this.gapPlane) {
      this.gapPlane.material.uniforms.uTime.value = vt;
      this.gapEdges.mat.color.setHex(0xff4030).multiplyScalar(0.6 + 0.4 * Math.sin(vt * 3));
    }

    // 特效
    this.particles.update(dt);
    this.rings.update(dt);
    this.beams.update(dt);
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const kk = f.t / f.dur;
      if (kk >= 1) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      const p = this.project(f.x, f.y + kk * 0.5, f.z);
      f.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + 0.25 * Math.sin(Math.min(1, kk * 5) * Math.PI)).toFixed(3)})`;
      f.el.style.opacity = (kk < 0.7 ? 1 : (1 - kk) / 0.3).toFixed(2);
    }
  }

  render() {
    this.composer.render();
  }
}
