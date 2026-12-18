// 3D 场景：战场构建、实体视图同步、特效、路线渲染、镜头控制。
import * as THREE from '../lib/three.module.js';
import { CELL } from './util.js';
import { createTowerModel, createEnemyModel, animateTowerModel, animateEnemyModel, mat } from './models.js';

export const ENTRANCE_COLORS = { A: 0x4fd8ff, B: 0xffb054, C: 0xff5ad8 };
const EXIT_COLORS = { X: 0x5aff9a, Y: 0xffc84a };

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.raycaster = new THREE.Raycaster();
    this.clock = 0;
    // 镜头状态（Blender 式环绕）
    this.cam = { target: new THREE.Vector3(0, 0, 0), radius: 40, theta: 0.30, phi: 0.62, tween: null };
    this.views = { towers: new Map(), enemies: new Map(), projectiles: new Map() };
    this.fx = [];
    this.dying = [];
    this.tethers = new Map();
    this.cellMeshes = [];
    this.mapGroup = null;
    this.routeGroup = null;
    this.previewGroup = null;
    this.rangeGroup = null;
    this.selectionRing = null;
    this.game = null;
    this.onEvent = null; // 音效回调
    this._buildLights();
    this._buildSky();
    this.resize();
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0x9ac8ff, 0x2a2a3a, 1.05);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff0dd, 2.1);
    dir.position.set(18, 34, 14);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.left = -40; dir.shadow.camera.right = 40;
    dir.shadow.camera.top = 40; dir.shadow.camera.bottom = -40;
    dir.shadow.camera.near = 1; dir.shadow.camera.far = 120;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);
    this.dirLight = dir;
    const p1 = new THREE.PointLight(0x4fd8ff, 30, 60, 2);
    p1.position.set(-14, 8, -10);
    this.scene.add(p1);
    const p2 = new THREE.PointLight(0xff8a4a, 22, 60, 2);
    p2.position.set(16, 6, 12);
    this.scene.add(p2);
  }

  _buildSky() {
    // 星空
    const N = 900;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const r = 180 + Math.random() * 60;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.6 + 10;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9ab8ff, size: 0.7, transparent: true, opacity: 0.8, sizeAttenuation: true }));
    this.scene.add(this.stars);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ================= 地图构建 =================
  buildMap(game) {
    this.game = game;
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      this.mapGroup.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
        }
      });
    }
    if (this.routeGroup) { this.scene.remove(this.routeGroup); this._disposeGroup(this.routeGroup); }
    this.views.towers.clear(); this.views.enemies.clear(); this.views.projectiles.clear();
    this.fx.length = 0;
    this.dying.length = 0;
    this.tethers.clear();
    this.bizPackets = [];
    if (this.slowRings) this.slowRings.clear();
    this._shake = null;
    this.cellMeshes = [];
    const def = game.def, grid = game.grid, theme = def.theme;
    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.fog, 70, 190);
    const mg = new THREE.Group();
    this.mapGroup = mg;
    this.scene.add(mg);
    const W = grid.W, H = grid.H;

    // 链路纹理
    const linkTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1a2636'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(90,160,220,0.25)'; ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = 'rgba(120,190,255,0.10)';
      for (let i = 0; i < 6; i++) ctx.fillRect(16 + i * 18, 16, 6, h - 32);
    });
    linkTex.repeat.set(1, 1);
    const oldTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#2e2418'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,180,84,0.35)'; ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,180,84,0.18)';
      ctx.strokeRect(4, 4, w - 8, h - 8);
    });
    const pubTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#2a1030'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = `rgba(255,90,216,${0.10 + (i % 3) * 0.06})`;
        ctx.fillRect(0, i * 16, w, 7);
      }
    });
    this.pubTex = pubTex;

    const linkMat = new THREE.MeshStandardMaterial({ color: theme.link, map: linkTex, roughness: 0.7, metalness: 0.3, emissive: theme.linkEdge, emissiveIntensity: 0.22 });
    const oldMat = new THREE.MeshStandardMaterial({ color: theme.old, map: oldTex, roughness: 0.8, metalness: 0.2, emissive: theme.oldEdge, emissiveIntensity: 0.22 });
    const platMat = new THREE.MeshStandardMaterial({ color: theme.platform, roughness: 0.5, metalness: 0.5, emissive: theme.platformEdge, emissiveIntensity: 0.15 });
    const nodeMat = new THREE.MeshStandardMaterial({ color: theme.node, roughness: 0.45, metalness: 0.6, emissive: theme.nodeEdge, emissiveIntensity: 0.25 });
    const obsMat = new THREE.MeshStandardMaterial({ color: theme.obstacle, roughness: 0.6, metalness: 0.4, emissive: theme.obstacleEdge, emissiveIntensity: 0.10 });
    const pubMat = new THREE.MeshStandardMaterial({ color: theme.public ?? 0x3a1a4a, map: pubTex, transparent: true, opacity: 0.72, roughness: 0.45, emissive: theme.publicEdge ?? 0xff5ad8, emissiveIntensity: 0.22 });
    this.mats = { linkMat, oldMat, platMat, nodeMat, obsMat, pubMat };

    const cellGeo = new THREE.BoxGeometry(CELL * 0.96, 0.4, CELL * 0.96);
    const platGeo = new THREE.BoxGeometry(CELL * 0.96, 1.7, CELL * 0.96);
    const nodeGeo = new THREE.BoxGeometry(CELL * 0.96, 0.7, CELL * 0.96);
    const obsGeo = new THREE.BoxGeometry(CELL * 0.9, 2.4, CELL * 0.9);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = grid.at(x, y);
        if (c === '.') continue;
        const w = grid.cellToWorld(x, y);
        let m = null, topY = 0;
        if (c === '#' || c === 'A' || c === 'B' || c === 'C' || c === 'X' || c === 'Y') {
          m = new THREE.Mesh(cellGeo, linkMat); m.position.set(w.x, -0.2, w.z); topY = 0;
        } else if (c === '=') {
          m = new THREE.Mesh(cellGeo, oldMat); m.position.set(w.x, -0.2, w.z); topY = 0;
        } else if (c === 'N') {
          m = new THREE.Mesh(nodeGeo, nodeMat); m.position.set(w.x, 0.0, w.z); topY = 0.35;
          // 节点天线
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.9, 6), mat(0xc08cff, { emissive: 0x9a5aff, ei: 1.4 }));
          ant.position.set(w.x + 0.6, 0.8, w.z - 0.6);
          mg.add(ant);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8), mat(0xff5a5a, { emissive: 0xff2a2a, ei: 2 }));
          tip.position.set(w.x + 0.6, 1.28, w.z - 0.6);
          mg.add(tip);
          m.userData.tip = tip;
        } else if (c === 'P') {
          m = new THREE.Mesh(platGeo, platMat); m.position.set(w.x, 0.25, w.z); topY = 1.1;
          // 支撑柱
          for (const [dx, dz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 6), mat(0x2a3a4a, { metal: 0.7 }));
            leg.position.set(w.x + dx, -0.5, w.z + dz);
            mg.add(leg);
          }
        } else if (c === 'O') {
          m = new THREE.Mesh(obsGeo, obsMat); m.position.set(w.x, 0.9, w.z); topY = 2.1;
          // 数据设施灯带
          const strip = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.92, 0.08, 0.1), mat(theme.obstacleEdge, { emissive: theme.obstacleEdge, ei: 1.6 }));
          strip.position.set(w.x, 1.6, w.z + CELL * 0.46);
          mg.add(strip);
        } else if (c === 'G') {
          // 气隙：深坑 + 边缘警示条
          const pit = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 0.96, CELL * 0.96), new THREE.MeshBasicMaterial({ color: 0x020204 }));
          pit.rotation.x = -Math.PI / 2;
          pit.position.set(w.x, -3.2, w.z);
          mg.add(pit);
          // 仅在与非气隙相邻的边缘绘制警示条
          const edgeMat = new THREE.MeshStandardMaterial({ color: 0x2a0808, emissive: 0xff2a2a, emissiveIntensity: 1.1, roughness: 0.5 });
          // [dx, dy, ox, oz, sx, sz]
          const dirs = [
            [1, 0, CELL / 2, 0, 0.08, CELL],
            [-1, 0, -CELL / 2, 0, 0.08, CELL],
            [0, 1, 0, CELL / 2, CELL, 0.08],
            [0, -1, 0, -CELL / 2, CELL, 0.08],
          ];
          for (const [dx, dy, ox, oz, sx, sz] of dirs) {
            if (grid.at(x + dx, y + dy) === 'G') continue;
            const strip = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.1, sz), edgeMat);
            strip.position.set(w.x + ox, 0.02, w.z + oz);
            mg.add(strip);
          }
          m = null;
        } else if (c === '~') {
          m = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.96, 1.1, CELL * 0.96), pubMat);
          m.position.set(w.x, 0.35, w.z); topY = 0.9;
          m.userData.public = true;
        }
        if (m) {
          m.receiveShadow = true;
          m.userData.cell = { x, y, c, topY };
          mg.add(m);
          this.cellMeshes.push(m);
        }
      }
    }

    // 入口门户与出口核心
    for (const [k, e] of Object.entries(grid.entrances)) {
      const w = grid.cellToWorld(e.x, e.y);
      const col = ENTRANCE_COLORS[k] ?? 0xffffff;
      const gate = new THREE.Group();
      gate.position.set(w.x, 0, w.z);
      const gm = mat(col, { emissive: col, ei: 1.2, metal: 0.6, rough: 0.3 });
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.6, 8), gm);
        post.position.set(s * 0.85, 1.3, 0);
        post.castShadow = true;
        gate.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.16), gm);
      beam.position.y = 2.6;
      gate.add(beam);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), gm);
      ring.position.y = 1.5;
      gate.add(ring);
      gate.userData.ring = ring;
      mg.add(gate);
      (this.gates = this.gates || []).push(gate);
    }
    for (const [k, e] of Object.entries(grid.exits)) {
      const w = grid.cellToWorld(e.x, e.y);
      const col = EXIT_COLORS[k] ?? 0x5aff9a;
      const core = new THREE.Group();
      core.position.set(w.x, 0, w.z);
      const cm = mat(col, { emissive: col, ei: 1.4, metal: 0.7, rough: 0.25 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.4, 10), mat(0x1a2a22, { metal: 0.6 }));
      base.position.y = 0.2; core.add(base);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 10), cm);
      pillar.position.y = 1.2; pillar.castShadow = true; core.add(pillar);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mat(col, { emissive: col, ei: 2.2, transparent: true, opacity: 0.9 }));
      orb.position.y = 2.3; core.add(orb);
      core.userData.orb = orb;
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 8, 28), cm);
      ring1.position.y = 2.3; ring1.rotation.x = Math.PI / 2; core.add(ring1);
      core.userData.ring = ring1;
      mg.add(core);
      (this.cores = this.cores || []).push(core);
    }

    this._buildSkyDome(game);
    this._buildLabels(game);
    this._buildEnvProps(game);
    this._buildBizTraffic(game);
    this._buildProtocolLayer(game);
    this._buildDistant(game);
    this._buildRoutes(game);
    this._buildSelectionRing();
    this._lastCamTime = 0;
    this.setDefaultView(true);
  }

  _buildSkyDome(game) {
    // 渐变天空穹顶：天顶深空、地平线主题辉光
    if (this.skyDome) { this.scene.remove(this.skyDome); this.skyDome.geometry.dispose(); this.skyDome.material.map.dispose(); this.skyDome.material.dispose(); }
    const theme = game.def.theme;
    const cv = document.createElement('canvas');
    cv.width = 4; cv.height = 256;
    const ctx = cv.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    const top = new THREE.Color(theme.sky).multiplyScalar(0.25);
    const mid = new THREE.Color(theme.sky).multiplyScalar(0.7);
    const horizon = new THREE.Color(theme.accent).multiplyScalar(0.035);
    grad.addColorStop(0, '#' + top.getHexString());
    grad.addColorStop(0.5, '#' + mid.getHexString());
    grad.addColorStop(0.72, '#' + horizon.getHexString());
    grad.addColorStop(1, '#010204');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    dome.renderOrder = -10;
    this.scene.add(dome);
    this.skyDome = dome;
  }

  _buildBizTraffic(game) {
    // 正常业务流量：沿各入口当前路线循环流动的小型白色数据包（纯表现层）
    this.bizPackets = [];
    const geo = new THREE.BoxGeometry(0.2, 0.1, 0.28);
    const rnd = mulberry32local(777);
    for (const k of Object.keys(game.grid.entrances)) {
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.8, depthWrite: false }));
        m.userData = { entrance: k, offset: rnd(), speed: 0.045 + rnd() * 0.03 };
        this.mapGroup.add(m);
        this.bizPackets.push(m);
      }
    }
  }

  _updateBizTraffic(simTime) {
    const white = new THREE.Color(0xffffff);
    for (const p of this.bizPackets || []) {
      const rl = this.routeLines && this.routeLines[p.userData.entrance];
      if (!rl || rl.pts.length < 2) { p.visible = false; continue; }
      p.visible = true;
      const total = rl.pts.length - 1;
      const t = ((simTime * p.userData.speed + p.userData.offset) % 1 + 1) % 1;
      const ft = t * total;
      const i = Math.min(Math.floor(ft), total - 1);
      const f = ft - i;
      p.position.lerpVectors(rl.pts[i], rl.pts[i + 1], f);
      p.position.y = 0.32;
      const dx = rl.pts[i + 1].x - rl.pts[i].x, dz = rl.pts[i + 1].z - rl.pts[i].z;
      p.rotation.y = Math.atan2(dx, dz);
      // 首尾淡入淡出，避免循环跳变
      p.material.opacity = 0.75 * Math.sin(Math.PI * t);
    }
  }

  _buildEnvProps(game) {
    // 各地图差异化环境设施（装饰性，置于空置格，带浮空底座）
    this.envProps = [];
    this.envBlinkers = [];
    const props = (game.def.env && game.def.env.props) || [];
    const theme = game.def.theme;
    const rnd = mulberry32local(4242);
    const blink = (mesh, speed) => {
      mesh.material = mesh.material.clone();
      mesh.material.userData.baseEi = mesh.material.emissiveIntensity ?? 1;
      this.envBlinkers.push({ mesh, phase: rnd() * 6.28, speed: speed ?? (1.5 + rnd() * 2) });
    };
    for (const p of props) {
      if (game.grid.at(p.x, p.y) !== '.') continue; // 仅空置格
      const w = game.grid.cellToWorld(p.x, p.y);
      const g = new THREE.Group();
      g.position.set(w.x, 0, w.z);
      g.rotation.y = p.r ?? rnd() * Math.PI * 2;
      // 浮空底座
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 1.7), mat(0x141c28, { metal: 0.5, rough: 0.6, emissive: theme.accent, ei: 0.08 }));
      base.position.y = -0.09; base.receiveShadow = true; g.add(base);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 1.74), new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.22 }));
      edge.position.y = 0.01; g.add(edge);
      const dark = mat(0x1c2432, { metal: 0.55, rough: 0.5 });
      const metal = mat(0x3a4454, { metal: 0.75, rough: 0.35 });
      switch (p.k) {
        case 'rack': { // 服务器机柜
          const h = 1.5 + rnd() * 0.5;
          const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 0.8), dark);
          body.position.y = h / 2 + 0.05; body.castShadow = true; g.add(body);
          for (let i = 0; i < 4; i++) {
            const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), mat(i % 2 ? 0x5aff9a : 0x4fd8ff, { emissive: i % 2 ? 0x3aff8a : 0x2ab8ff, ei: 2 }));
            led.position.set(-0.35 + i * 0.23, h * 0.75, 0.42);
            g.add(led); blink(led);
          }
          const strip = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.82), mat(theme.accent, { emissive: theme.accent, ei: 1.2 }));
          strip.position.y = h + 0.08; g.add(strip);
          break;
        }
        case 'desk': { // 办公桌 + 显示器
          const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.7), mat(0x4a3a2a, { rough: 0.7 }));
          top.position.y = 0.55; top.castShadow = true; g.add(top);
          for (const sx of [-0.55, 0.55]) for (const sz of [-0.25, 0.25]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), metal);
            leg.position.set(sx, 0.3, sz); g.add(leg);
          }
          const mon = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.05), mat(0x0a1420, { emissive: 0x2a6a8a, ei: 1.1 }));
          mon.position.set(0, 0.82, -0.1); mon.rotation.x = -0.15; g.add(mon); blink(mon, 0.6);
          break;
        }
        case 'dish': { // 卫星天线
          const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.5, 8), metal);
          base2.position.y = 0.3; base2.castShadow = true; g.add(base2);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6), metal);
          arm.position.y = 0.95; arm.rotation.z = 0.5; g.add(arm);
          const dish = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI / 3), mat(0x8a94a8, { metal: 0.8, rough: 0.3, side: THREE.DoubleSide }));
          dish.position.set(0.42, 1.42, 0); dish.rotation.z = -1.0; dish.rotation.x = 0.3; dish.castShadow = true; g.add(dish);
          const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), mat(0xffb054, { emissive: 0xff8a2a, ei: 1.4 }));
          feed.position.set(0.62, 1.62, 0); feed.rotation.z = -1.0; g.add(feed); blink(feed, 2.2);
          break;
        }
        case 'mast': { // 信号桅杆
          const h = 2.6 + rnd() * 1.2;
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, h, 6), metal);
          pole.position.y = h / 2 + 0.05; pole.castShadow = true; g.add(pole);
          for (let i = 0; i < 3; i++) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7 - i * 0.15, 0.04, 0.04), metal);
            bar.position.y = h * (0.45 + i * 0.2); g.add(bar);
          }
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8), mat(0xff3a3a, { emissive: 0xff1a1a, ei: 2.4 }));
          tip.position.y = h + 0.12; g.add(tip); blink(tip, 2.6);
          break;
        }
        case 'spool': { // 光纤盘
          const core = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 10), mat(0x2a3a4a, { metal: 0.6 }));
          core.rotation.z = Math.PI / 2; core.position.y = 0.45; g.add(core);
          for (const sx of [-0.26, 0.26]) {
            const flange = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 18), mat(0x4a5a6a, { metal: 0.7, rough: 0.4 }));
            flange.rotation.y = Math.PI / 2; flange.position.set(sx, 0.45, 0); flange.castShadow = true; g.add(flange);
          }
          const fiber = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 8, 18), mat(0x4fd8ff, { emissive: 0x2ab8ff, ei: 0.9, transparent: true, opacity: 0.85 }));
          fiber.rotation.y = Math.PI / 2; fiber.position.y = 0.45; g.add(fiber);
          break;
        }
        case 'pipe': { // 工艺管道
          const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.9, 10), mat(0x6a5a3a, { metal: 0.7, rough: 0.45 }));
          pipe.rotation.x = Math.PI / 2; pipe.position.y = 0.42; pipe.castShadow = true; g.add(pipe);
          for (const sz of [-0.7, 0.7]) {
            const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10), metal);
            flange.rotation.x = Math.PI / 2; flange.position.set(0, 0.42, sz); g.add(flange);
          }
          const valve = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 6, 12), mat(0xff8a3a, { emissive: 0xff6a1a, ei: 1.2 }));
          valve.position.set(0, 0.62, 0); valve.rotation.x = Math.PI / 2; g.add(valve);
          break;
        }
        case 'tank': { // 储罐
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.3, 14), mat(0x5a6a4a, { metal: 0.6, rough: 0.5 }));
          body.position.y = 0.75; body.castShadow = true; g.add(body);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x6a7a5a, { metal: 0.6, rough: 0.5 }));
          dome.position.y = 1.4; g.add(dome);
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.12, 14), mat(0xffc04a, { emissive: 0xff8a1a, ei: 1.3 }));
          band.position.y = 0.9; g.add(band); blink(band, 1.2);
          break;
        }
        case 'chimney': { // 烟囱
          const h = 2.8 + rnd() * 1.0;
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, h, 10), mat(0x4a3a2e, { rough: 0.8, metal: 0.3 }));
          stack.position.y = h / 2 + 0.05; stack.castShadow = true; g.add(stack);
          for (let i = 0; i < 3; i++) {
            const ring2 = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), mat(0x2a1e14, { rough: 0.9 }));
            ring2.position.y = h * (0.3 + i * 0.25); g.add(ring2);
          }
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8), mat(0xffc04a, { emissive: 0xff8a1a, ei: 2.2 }));
          lamp.position.y = h + 0.1; g.add(lamp); blink(lamp, 1.8);
          break;
        }
        case 'crate': { // 货箱
          const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), mat(0x6a4a2a, { rough: 0.8 }));
          box2.position.y = 0.5; box2.castShadow = true; g.add(box2);
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 0.94), mat(0x2a2a32, { metal: 0.6 }));
          strap.position.y = 0.5; g.add(strap);
          break;
        }
        default: break;
      }
      this.mapGroup.add(g);
      this.envProps.push(g);
    }
  }

  _buildLabels(game) {
    // 出入口名称标签（画布精灵，始终面向镜头）
    this.labels = [];
    const makeLabel = (text, color, worldX, worldY, worldZ, scale = 1) => {
      const cv = document.createElement('canvas');
      cv.width = 512; cv.height = 128;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, 512, 128);
      ctx.font = 'bold 56px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(4,10,20,0.9)';
      ctx.strokeText(text, 256, 64);
      ctx.fillStyle = color;
      ctx.fillText(text, 256, 64);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
      spr.position.set(worldX, worldY, worldZ);
      spr.scale.set(6.4 * scale, 1.6 * scale, 1);
      spr.renderOrder = 10;
      this.mapGroup.add(spr);
      this.labels.push(spr);
      return spr;
    };
    const hex = (n) => '#' + n.toString(16).padStart(6, '0');
    for (const [k, e] of Object.entries(game.grid.entrances)) {
      const w = game.grid.cellToWorld(e.x, e.y);
      const col = hex(ENTRANCE_COLORS[k] ?? 0xffffff);
      makeLabel(`${k} · ${e.name}`, col, w.x, 3.6, w.z, 0.9);
    }
    for (const [k, e] of Object.entries(game.grid.exits)) {
      const w = game.grid.cellToWorld(e.x, e.y);
      const col = hex(EXIT_COLORS[k] ?? 0x5aff9a);
      makeLabel(`${k} · ${e.name}`, col, w.x, 4.2, w.z, 1.0);
    }
  }

  _buildProtocolLayer(game) {
    const { grid, def } = game;
    const theme = def.theme;
    const tex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(80,140,220,0.20)'; ctx.lineWidth = 1;
      for (let i = 0; i <= 32; i++) {
        ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * 16); ctx.lineTo(w, i * 16); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(90,200,255,0.35)'; ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        const y = Math.random() * h;
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + (Math.random() - 0.5) * 40);
        ctx.stroke();
      }
    });
    tex.repeat.set(6, 6);
    this.protocolTex = tex;
    const geo = new THREE.PlaneGeometry(grid.W * CELL * 2.6, grid.H * CELL * 2.6);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, color: theme.protocolHue }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = -6.5;
    this.mapGroup.add(m);
    this.protocolPlane = m;
    // 协议层数据包
    this.protocolPackets = [];
    const pkGeo = new THREE.BoxGeometry(0.3, 0.12, 0.5);
    const pkMat = mat(0x6ad8ff, { emissive: 0x4ac8ff, ei: 1.6, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 26; i++) {
      const p = new THREE.Mesh(pkGeo, pkMat);
      p.userData = { x: (Math.random() - 0.5) * grid.W * CELL * 2.2, z: (Math.random() - 0.5) * grid.H * CELL * 2.2, sp: 2 + Math.random() * 4, dir: Math.random() * Math.PI * 2 };
      p.position.y = -6.2;
      this.mapGroup.add(p);
      this.protocolPackets.push(p);
    }
    // 战场下方的辉光
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(grid.W * CELL * 1.15, grid.H * CELL * 1.15),
      new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -3.4;
    this.mapGroup.add(glow);
  }

  _buildDistant(game) {
    const { grid, def } = game;
    const n = def.env.clusters;
    this.distant = new THREE.Group();
    const rnd = mulberry32local(999);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
      const r = 62 + rnd() * 30;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const cluster = new THREE.Group();
      cluster.position.set(cx, -4 - rnd() * 6, cz);
      const nb = 4 + Math.floor(rnd() * 5);
      for (let j = 0; j < nb; j++) {
        const h = 3 + rnd() * 9;
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.6 + rnd() * 2, h, 1.6 + rnd() * 2),
          mat(0x141c2e, { emissive: def.theme.accent, ei: 0.05, rough: 0.8 }));
        b.position.set((rnd() - 0.5) * 8, h / 2, (rnd() - 0.5) * 8);
        cluster.add(b);
        // 窗口灯
        for (let k = 0; k < 3; k++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12),
            mat(rnd() > 0.5 ? def.theme.accent : def.theme.accent2, { emissive: def.theme.accent, ei: 2 }));
          win.position.set(b.position.x + (rnd() - 0.5) * 1.4, rnd() * h, b.position.z + (rnd() - 0.5) * 1.4 + 1);
          cluster.add(win);
        }
      }
      this.distant.add(cluster);
    }
    this.mapGroup.add(this.distant);
    // 往来的数据流
    this.streams = [];
    const streamMat = new THREE.LineBasicMaterial({ color: def.theme.accent, transparent: true, opacity: 0.25 });
    for (let i = 0; i < def.env.traffic; i++) {
      const a = rnd() * Math.PI * 2;
      const r1 = 30 + rnd() * 20, r2 = 55 + rnd() * 35;
      const y1 = -2 + rnd() * 8, y2 = -4 + rnd() * 10;
      const pts = [new THREE.Vector3(Math.cos(a) * r1, y1, Math.sin(a) * r1), new THREE.Vector3(Math.cos(a + 0.3) * r2, y2, Math.sin(a + 0.3) * r2)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), streamMat);
      this.mapGroup.add(line);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6), mat(def.theme.accent, { emissive: def.theme.accent, ei: 2 }));
      dot.userData = { pts, t: rnd(), sp: 0.1 + rnd() * 0.2 };
      this.mapGroup.add(dot);
      this.streams.push(dot);
    }
  }

  _buildSelectionRing() {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    this.scene.add(ring);
    this.selectionRing = ring;
  }

  // ================= 路线 =================
  _buildRoutes(game) {
    if (this.routeGroup) { this.scene.remove(this.routeGroup); this._disposeGroup(this.routeGroup); }
    const rg = new THREE.Group();
    this.routeGroup = rg;
    this.scene.add(rg);
    this.routeLines = {};
    this.routeDots = {};
    this.routeVersion = -1;
    this.updateRoutes(game);
  }

  updateRoutes(game) {
    if (!this.routeGroup) return;
    if (this.routeVersion === game.routeVersion) return;
    // 记录变化的入口，用于改道高亮
    const prevSig = this._routeSig || {};
    const newSig = {};
    for (const [k, r] of Object.entries(game.routes)) {
      newSig[k] = r ? r.path.map(p => p.x + ',' + p.y).join(';') : 'null';
    }
    const changed = new Set();
    for (const k of Object.keys(newSig)) {
      if (prevSig[k] !== undefined && prevSig[k] !== newSig[k]) changed.add(k);
    }
    this._routeSig = newSig;
    if (changed.size) this.routeFlash = { until: game.time + 1.6, keys: changed };
    this.routeVersion = game.routeVersion;
    // 清除旧路线
    for (const k of Object.keys(this.routeLines)) {
      this.routeGroup.remove(this.routeLines[k].line);
      this.routeLines[k].line.geometry.dispose();
      for (const d of this.routeDots[k]) this.routeGroup.remove(d);
    }
    this.routeLines = {}; this.routeDots = {};
    for (const [k, r] of Object.entries(game.routes)) {
      if (!r) continue;
      const col = ENTRANCE_COLORS[k] ?? 0xffffff;
      const pts = r.path.map(p => {
        const w = game.grid.cellToWorld(p.x, p.y);
        return new THREE.Vector3(w.x, 0.14, w.z);
      });
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
      this.routeGroup.add(line);
      this.routeLines[k] = { line, pts, color: col, baseColor: new THREE.Color(col) };
      // 流动光点
      const dots = [];
      const nDots = Math.max(3, Math.floor(r.path.length / 3));
      for (let i = 0; i < nDots; i++) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6), mat(col, { emissive: col, ei: 2.2 }));
        d.userData.offset = i / nDots;
        this.routeGroup.add(d);
        dots.push(d);
      }
      this.routeDots[k] = dots;
    }
    this.routeFlash = 1.2; // 改道高亮
  }

  // 预览路线（隔离操作确认前）
  setPreview(game, previewRoutes, changedEntrances) {
    if (this.previewGroup) { this.scene.remove(this.previewGroup); this._disposeGroup(this.previewGroup); }
    if (!previewRoutes) { this.previewGroup = null; return; }
    const pg = new THREE.Group();
    this.previewGroup = pg;
    this.scene.add(pg);
    for (const [k, r] of Object.entries(previewRoutes)) {
      if (!r) continue;
      const changed = changedEntrances && changedEntrances.includes(k);
      const col = changed ? 0xffffff : (ENTRANCE_COLORS[k] ?? 0xffffff);
      const pts = r.path.map(p => {
        const w = game.grid.cellToWorld(p.x, p.y);
        return new THREE.Vector3(w.x, 0.2, w.z);
      });
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: col, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: changed ? 0.95 : 0.4 }));
      line.computeLineDistances();
      pg.add(line);
    }
  }

  // 作用范围预览
  showRange(game, x, y, radiusCells, facing = null, fov = null, color = 0x4fd8ff) {
    this.hideRange();
    const rg = new THREE.Group();
    const w = game.grid.cellToWorld(x, y);
    const topY = this.groundHeight(game, x, y);
    if (facing === null) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radiusCells * CELL - 0.12, radiusCells * CELL, 48),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(w.x, topY + 0.06, w.z);
      rg.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(radiusCells * CELL, 48),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(w.x, topY + 0.05, w.z);
      rg.add(disc);
    } else {
      // 扇形
      const seg = 24;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      for (let i = 0; i <= seg; i++) {
        const a = facing - fov / 2 + (fov * i) / seg;
        shape.lineTo(Math.sin(a) * radiusCells * CELL, Math.cos(a) * radiusCells * CELL);
      }
      shape.lineTo(0, 0);
      const geo = new THREE.ShapeGeometry(shape);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(w.x, topY + 0.06, w.z);
      rg.add(mesh);
      const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.5 }));
      edge.rotation.x = Math.PI / 2;
      edge.position.set(w.x, topY + 0.07, w.z);
      rg.add(edge);
    }
    this.scene.add(rg);
    this.rangeGroup = rg;
  }
  hideRange() {
    if (this.rangeGroup) { this.scene.remove(this.rangeGroup); this._disposeGroup(this.rangeGroup); this.rangeGroup = null; }
  }

  groundHeight(game, x, y) {
    const c = game.grid.at(x, y);
    if (c === 'P') return 1.1;
    if (c === 'N') return 0.35;
    if (c === 'O') return 2.1;
    if (c === '~') return 0.9;
    return 0;
  }

  setSelection(game, sel) {
    if (!sel) { this.selectionRing.visible = false; return; }
    const w = game.grid.cellToWorld(sel.x, sel.y);
    this.selectionRing.position.set(w.x, this.groundHeight(game, sel.x, sel.y) + 0.08, w.z);
    this.selectionRing.visible = true;
  }

  // ================= 实体同步 =================
  sync(game, simTime, dt) {
    this.game = game;
    this.clock = simTime;
    this.updateRoutes(game);
    this._syncTowers(game, simTime, dt);
    this._syncEnemies(game, simTime, dt);
    this._syncProjectiles(game);
    this._syncTethers(game);
    this._syncSlowRings(game);
    this._updateDying(dt);
    this._syncNodes(game, simTime);
    this._consumeEvents(game, simTime);
    this._updateFx(simTime, dt);
    this._updateAmbient(game, simTime, dt);
    this.updateCamera(simTime);
  }

  _syncTowers(game, simTime, dt) {
    const seen = new Set();
    for (const t of game.towers) {
      seen.add(t.id);
      let v = this.views.towers.get(t.id);
      if (!v) {
        const model = createTowerModel(t.type, t.level, t.branch);
        const w = game.grid.cellToWorld(t.x, t.y);
        model.group.position.set(w.x, this.groundHeight(game, t.x, t.y), w.z);
        if (t.type === 'interceptor') model.group.rotation.y = 0;
        this.mapGroup.add(model.group);
        // 血条
        const hp = this._makeHpBar(1.6);
        model.group.add(hp.group);
        hp.group.position.y = 2.6;
        // 状态图标
        const shield = new THREE.Mesh(this._cachedGeo('shieldT', () => new THREE.SphereGeometry(1.15, 12, 8)), new THREE.MeshBasicMaterial({ color: 0x6ad8ff, transparent: true, opacity: 0.18, depthWrite: false }));
        shield.position.y = 0.9; shield.visible = false;
        model.group.add(shield);
        const encRing = new THREE.Mesh(this._cachedGeo('encRing', () => new THREE.TorusGeometry(0.9, 0.06, 8, 20)), mat(0xff3a5a, { emissive: 0xff1a3a, ei: 2 }));
        encRing.rotation.x = Math.PI / 2; encRing.position.y = 2.1; encRing.visible = false;
        model.group.add(encRing);
        v = { model, hp, shield, encRing, level: t.level, branch: t.branch, type: t.type };
        this.views.towers.set(t.id, v);
      }
      if (v.level !== t.level || v.branch !== t.branch) {
        // 升级/分支后重建模型
        this.mapGroup.remove(v.model.group);
        const model = createTowerModel(t.type, t.level, t.branch);
        const w = game.grid.cellToWorld(t.x, t.y);
        model.group.position.set(w.x, this.groundHeight(game, t.x, t.y), w.z);
        const hp = this._makeHpBar(1.6);
        model.group.add(hp.group);
        hp.group.position.y = 2.6;
        const shield = new THREE.Mesh(this._cachedGeo('shieldT', () => new THREE.SphereGeometry(1.15, 12, 8)), new THREE.MeshBasicMaterial({ color: 0x6ad8ff, transparent: true, opacity: 0.18, depthWrite: false }));
        shield.position.y = 0.9; shield.visible = false;
        model.group.add(shield);
        const encRing = new THREE.Mesh(this._cachedGeo('encRing', () => new THREE.TorusGeometry(0.9, 0.06, 8, 20)), mat(0xff3a5a, { emissive: 0xff1a3a, ei: 2 }));
        encRing.rotation.x = Math.PI / 2; encRing.position.y = 2.1; encRing.visible = false;
        model.group.add(encRing);
        this.mapGroup.add(model.group);
        v = { model, hp, shield, encRing, level: t.level, branch: t.branch, type: t.type };
        this.views.towers.set(t.id, v);
      }
      animateTowerModel(v.model, t, simTime, { isolated: game.grid.at(t.x, t.y) === 'N' }, dt);
      v.hp.set(t.hp / t.maxHp, t.hp / t.maxHp > 0.5 ? 0x5aff9a : t.hp / t.maxHp > 0.25 ? 0xffc84a : 0xff5a5a);
      v.hp.group.visible = t.hp < t.maxHp - 0.01;
      v.hp.group.quaternion.copy(this.camera.quaternion);
      v.shield.visible = t.shield > 0;
      if (v.shield.visible) v.shield.material.opacity = 0.12 + Math.min(0.2, t.shield / 800);
      v.encRing.visible = t.encrypted > 0;
      if (v.encRing.visible) v.encRing.rotation.z = simTime * 3;
      if (t.healFlash > 0) v.hp.group.visible = true;
    }
    for (const [id, v] of this.views.towers) {
      if (!seen.has(id)) {
        this.dying.push({ group: v.model.group, t: 0, dur: 0.45, base: Math.max(0.2, v.model.group.scale.x), spin: (Math.random() - 0.5) * 5, sink: 1.6 });
        this.views.towers.delete(id);
      }
    }
  }

  _syncEnemies(game, simTime, dt) {
    const seen = new Set();
    for (const e of game.enemies) {
      seen.add(e.id);
      let v = this.views.enemies.get(e.id);
      if (!v) {
        const model = createEnemyModel(e.type);
        model.group.scale.setScalar(e.scale || 1);
        this.mapGroup.add(model.group);
        const hp = this._makeHpBar(e.boss ? 3.2 : 1.1);
        model.group.add(hp.group);
        hp.group.position.y = e.boss ? 3.4 : 1.35;
        const shield = new THREE.Mesh(this._cachedGeo('shieldE' + (e.boss ? 'B' : 'N'), () => new THREE.SphereGeometry(e.boss ? 1.6 : 0.75, 10, 8)), new THREE.MeshBasicMaterial({ color: 0xffc84a, transparent: true, opacity: 0.16, depthWrite: false }));
        shield.position.y = e.boss ? 1.4 : 0.5; shield.visible = false;
        model.group.add(shield);
        v = { model, hp, shield };
        this.views.enemies.set(e.id, v);
        // 登场动画
        model.group.scale.setScalar(0.01);
        v.spawnT = 0;
      }
      if (v.spawnT < 1) {
        v.spawnT = Math.min(1, v.spawnT + 0.08);
        model_scale(v.model.group, (e.scale || 1) * easeOut(v.spawnT));
      }
      v.model.group.position.x = e.x;
      v.model.group.position.z = e.z;
      if (!e.flying) v.model.group.position.y = 0;
      if (e.facing !== undefined && e.type !== 'fakeap') {
        // 平滑转向
        const cur = v.model.group.rotation.y;
        let diff = ((e.facing - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        v.model.group.rotation.y = cur + diff * Math.min(1, (dt || 0.016) * 12);
      }
      animateEnemyModel(v.model, e, simTime, dt);
      if (v.spawnT >= 1) model_scale(v.model.group, e.scale || 1);
      const frac = e.hp / e.maxHp;
      v.hp.set(frac, frac > 0.5 ? 0x5aff9a : frac > 0.25 ? 0xffc84a : 0xff5a5a);
      v.hp.group.visible = e.boss || frac < 0.999;
      v.hp.group.quaternion.copy(this.camera.quaternion);
      v.shield.visible = e.shield > 0;
      // 木马伪装透明度
      if (e.type === 'trojan' && v.model.parts.disguise) {
        v.model.parts.disguise.traverse(o => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = e.disguised ? 0.75 : 1; } });
      }
      // 蛰影阶段表现：潜伏半透明，提权/破坏光环变色增强
      if (e.type === 'zhieying') {
        v.model.group.traverse(o => { if (o.isMesh && o.material) { o.material.transparent = true; o.material.opacity = (e.phase === 1 && !e.revealed) ? 0.45 : 1; } });
        const aura = v.model.parts.aura;
        if (aura && aura.material) {
          if (e.phase === 3) { aura.material.color.setHex(0xff1a3a); if (aura.material.emissive) aura.material.emissive.setHex(0xff1a3a); }
          else if (e.phase === 2) { aura.material.color.setHex(0xff8a3a); if (aura.material.emissive) aura.material.emissive.setHex(0xff6a1a); }
          else { aura.material.color.setHex(0xff3a5a); if (aura.material.emissive) aura.material.emissive.setHex(0xff3a5a); }
        }
      }
    }
    for (const [id, v] of this.views.enemies) {
      if (!seen.has(id)) {
        // 退场动画：爆炸 + 模型下沉旋转缩小
        this._spawnDeathFx(v.model.group.position, v.model.group.scale.x);
        this.dying.push({ group: v.model.group, t: 0, dur: 0.5, base: Math.max(0.2, v.model.group.scale.x), spin: (Math.random() - 0.5) * 8, sink: 2.2 });
        this.views.enemies.delete(id);
      }
    }
  }

  _updateDying(dt) {
    for (const d of this.dying) {
      d.t += dt;
      const k = Math.min(1, d.t / d.dur);
      d.group.scale.setScalar(Math.max(0.01, d.base * (1 - k)));
      d.group.position.y -= d.sink * dt;
      d.group.rotation.y += d.spin * dt;
      if (k >= 1) {
        this.mapGroup.remove(d.group);
        d.group.traverse(o => {
          if (o.geometry && o.geometry.userData.unique) o.geometry.dispose();
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) m.dispose(); // 实体组内材质均为每实例独占，不含共享贴图释放
          }
        });
        d.dead = true;
      }
    }
    this.dying = this.dying.filter(d => !d.dead);
  }

  _syncProjectiles(game) {
    const seen = new Set();
    for (const p of game.projectiles) {
      seen.add(p.id);
      let m = this.views.projectiles.get(p.id);
      if (!m) {
        const color = p.color ?? 0x4fd8ff;
        m = new THREE.Mesh(new THREE.SphereGeometry(p.from === 'enemy' ? 0.16 : 0.12, 8),
          mat(color, { emissive: color, ei: 2.4 }));
        this.mapGroup.add(m);
        this.views.projectiles.set(p.id, m);
      }
      m.position.set(p.x, p.y ?? 1, p.z);
      // 弹道拖尾：沿速度方向拉伸
      const ddx = (p.tx ?? p.x) - p.x, ddz = (p.tz ?? p.z) - p.z;
      const dl = Math.hypot(ddx, ddz);
      if (dl > 0.01) {
        m.rotation.y = Math.atan2(ddx, ddz);
        m.scale.set(1, 1, p.kind === 'bolt' ? 3.2 : 2.2);
      }
    }
    for (const [id, m] of this.views.projectiles) {
      if (!seen.has(id)) { this.mapGroup.remove(m); this.views.projectiles.delete(id); }
    }
  }

  _syncNodes(game, simTime) {
    if (!this.nodeVisuals) this.nodeVisuals = new Map();
    for (const n of game.grid.nodes) {
      const st = game.nodeState.get(n.key);
      let v = this.nodeVisuals.get(n.key);
      if (!v) {
        const w = game.grid.cellToWorld(n.x, n.y);
        const cage = new THREE.Mesh(new THREE.CylinderGeometry(CELL * 0.62, CELL * 0.62, 2.2, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xff3a5a, wireframe: true, transparent: true, opacity: 0.55 }));
        cage.position.set(w.x, 1.1, w.z);
        cage.visible = false;
        this.mapGroup.add(cage);
        const cdRing = new THREE.Mesh(new THREE.RingGeometry(CELL * 0.55, CELL * 0.7, 24),
          new THREE.MeshBasicMaterial({ color: 0xffc84a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
        cdRing.rotation.x = -Math.PI / 2;
        cdRing.position.set(w.x, 0.42, w.z);
        cdRing.visible = false;
        this.mapGroup.add(cdRing);
        v = { cage, cdRing };
        this.nodeVisuals.set(n.key, v);
      }
      v.cage.visible = st.isolated;
      if (st.isolated) v.cage.rotation.y = simTime * 0.8;
      const inCd = !st.isolated && game.time < st.cooldownUntil;
      v.cdRing.visible = inCd;
      if (inCd) v.cdRing.material.opacity = 0.35 + Math.sin(simTime * 6) * 0.25;
    }
    // 黑洞与锁定
    if (!this.tempVisuals) this.tempVisuals = new Map();
    const tempKeys = new Set([...(game.blackholes?.keys() ?? []), ...(game.locks?.keys() ?? [])]);
    for (const key of tempKeys) {
      let m = this.tempVisuals.get(key);
      if (!m) {
        const [x, y] = key.split(',').map(Number);
        const w = game.grid.cellToWorld(x, y);
        const isLock = game.locks?.has(key);
        m = new THREE.Mesh(new THREE.SphereGeometry(CELL * 0.55, 12, 10),
          new THREE.MeshBasicMaterial({ color: isLock ? 0xff3a5a : 0x1a0a2a, transparent: true, opacity: 0.75, wireframe: isLock }));
        m.position.set(w.x, 0.9, w.z);
        this.mapGroup.add(m);
        this.tempVisuals.set(key, m);
      }
      m.rotation.y = simTime * 2;
    }
    for (const [key, m] of this.tempVisuals) {
      if (!tempKeys.has(key)) { this.mapGroup.remove(m); this.tempVisuals.delete(key); }
    }
  }

  _syncSlowRings(game) {
    if (!this.slowRings) this.slowRings = new Map();
    const seen = new Set();
    for (const e of game.enemies) {
      if (e.dead || e.flying) continue;
      const c = game.grid.at(e.cell.x, e.cell.y);
      const slowed = c === '=' || game.slowCells.has(e.cell.x + ',' + e.cell.y) || e.slowT > 0;
      if (!slowed) continue;
      seen.add(e.id);
      let ring = this.slowRings.get(e.id);
      if (!ring) {
        ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.5, 20),
          new THREE.MeshBasicMaterial({ color: 0xffb054, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        this.mapGroup.add(ring);
        this.slowRings.set(e.id, ring);
      }
      ring.position.set(e.x, 0.07, e.z);
      ring.material.opacity = 0.35 + Math.abs(Math.sin((this._camSimTime ?? 0) * 5)) * 0.3;
    }
    for (const [id, ring] of this.slowRings) {
      if (!seen.has(id)) { this.mapGroup.remove(ring); ring.geometry.dispose(); this.slowRings.delete(id); }
    }
  }

  _syncTethers(game) {
    const seen = new Set();
    for (const e of game.enemies) {
      if (e.dead) continue;
      let target = null, color = 0xff3a3a;
      if (e.blockedBy) {
        const t = game.towers.find(t => t.id === e.blockedBy);
        if (t) { target = t; color = 0xff3a3a; }
      } else if (e.tauntTarget) {
        const t = game.towers.find(t => t.id === e.tauntTarget);
        if (t) { target = t; color = 0xffc84a; }
      }
      if (!target) continue;
      seen.add(e.id);
      let line = this.tethers.get(e.id);
      if (!line) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
        line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }));
        line.frustumCulled = false;
        this.mapGroup.add(line);
        this.tethers.set(e.id, line);
      }
      line.material.color.setHex(color);
      const tw = game.grid.cellToWorld(target.x, target.y);
      const pos = line.geometry.attributes.position;
      pos.setXYZ(0, e.x, e.flying ? (e.y || 2.6) : 0.55, e.z);
      pos.setXYZ(1, tw.x, this.groundHeight(game, target.x, target.y) + 0.9, tw.z);
      pos.needsUpdate = true;
    }
    for (const [id, line] of this.tethers) {
      if (!seen.has(id)) {
        this.mapGroup.remove(line);
        line.geometry.dispose();
        this.tethers.delete(id);
      }
    }
  }

  _lineFx(x1, y1, z1, x2, y2, z2, color, dur) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x1, y1, z1, x2, y2, z2]), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    line.frustumCulled = false;
    this.mapGroup.add(line);
    this.fx.push({ mesh: line, ttl: dur, max: dur, fade: true });
  }

  _cachedGeo(key, make) {
    if (!this._geoCache) this._geoCache = new Map();
    if (!this._geoCache.has(key)) this._geoCache.set(key, make());
    return this._geoCache.get(key);
  }

  _makeHpBar(width) {
    const group = new THREE.Group();
    const bg = new THREE.Mesh(this._cachedGeo('hpbg' + width, () => new THREE.PlaneGeometry(width, 0.14)), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    const fill = new THREE.Mesh(this._cachedGeo('hpfill' + width, () => new THREE.PlaneGeometry(width, 0.1)), new THREE.MeshBasicMaterial({ color: 0x5aff9a, depthWrite: false }));
    fill.position.z = 0.001;
    group.add(bg); group.add(fill);
    group.userData.fill = fill;
    group.userData.width = width;
    return {
      group,
      set(frac, color) {
        frac = Math.max(0, Math.min(1, frac));
        fill.scale.x = Math.max(0.001, frac);
        fill.position.x = -(width * (1 - frac)) / 2;
        fill.material.color.setHex(color);
      },
    };
  }

  // ================= 事件 → 特效 =================
  _consumeEvents(game, simTime) {
    for (const ev of game.events) {
      if (this.onEvent) this.onEvent(ev);
      switch (ev.type) {
        case 'towerAttack': {
          if (ev.kind === 'melee' && ev.enemyId) {
            const e = game.enemies.find(x => x.id === ev.enemyId);
            if (e) {
              const tw = game.grid.cellToWorld(ev.x, ev.y);
              this._lineFx(tw.x, this.groundHeight(game, ev.x, ev.y) + 0.9, tw.z, e.x, 0.55, e.z, 0x4fd8ff, 0.18);
            }
          }
          if (ev.kind === 'bolt') {
            const tw = game.grid.cellToWorld(ev.x, ev.y);
            this._sparkFx(tw.x, this.groundHeight(game, ev.x, ev.y) + 1.5, tw.z, 0x9ae8ff, 0.8);
          }
          if (ev.kind === 'pulse') {
            const w = game.grid.cellToWorld(ev.x, ev.y);
            this._ringFx(w.x, this.groundHeight(game, ev.x, ev.y) + 0.1, w.z, ev.range, 0x36e0c8, 0.5);
          } else if (ev.kind === 'pierce') {
            const w = game.grid.cellToWorld(ev.x, ev.y);
            const len = ev.range;
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, len),
              mat(0x4fd8ff, { emissive: 0x4fd8ff, ei: 3, transparent: true, opacity: 0.9 }));
            beam.position.set(w.x + Math.sin(ev.facing) * len / 2, 1.0, w.z + Math.cos(ev.facing) * len / 2);
            beam.rotation.y = ev.facing;
            this.mapGroup.add(beam);
            this.fx.push({ mesh: beam, ttl: 0.18, max: 0.18, fade: true });
          } else if (ev.kind === 'melee') {
            const tw = game.grid.cellToWorld(ev.x, ev.y);
            this._sparkFx(tw.x, 1.0, tw.z, 0xffb054);
          }
          break;
        }
        case 'projectileHit': {
          this._sparkFx(ev.x, 1.0, ev.z, ev.color ?? 0x4fd8ff);
          break;
        }
        case 'enemyHit': {
          if (Math.random() < 0.5) this._sparkFx(ev.x, 0.7, ev.z, 0xffffff, 0.5);
          break;
        }
        case 'enemyDeath': {
          this._explosionFx(ev.x, 0.6, ev.z, ev.boss ? 0xc08cff : 0xffa04a, ev.boss ? 3 : 1);
          break;
        }
        case 'towerDestroyed': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._explosionFx(w.x, 1.0, w.z, 0xff5a3a, 1.6);
          break;
        }
        case 'leak': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 0.3, w.z, 3.5, 0xff3a3a, 0.7);
          this._explosionFx(w.x, 1.5, w.z, 0xff3a3a, 1.4);
          break;
        }
        case 'isolate': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 0.4, w.z, 2.6, 0xff3a5a, 0.6);
          break;
        }
        case 'unisolate': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 0.4, w.z, 2.6, 0x5aff9a, 0.6);
          break;
        }
        case 'reroute': {
          this.routeFlash = 1.2;
          break;
        }
        case 'heal': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._plusFx(w.x, 1.2, w.z);
          if (ev.from) {
            const t = game.towers.find(x => x.id === ev.from);
            if (t) {
              const tw = game.grid.cellToWorld(t.x, t.y);
              this._lineFx(tw.x, this.groundHeight(game, t.x, t.y) + 1.0, tw.z, w.x, 1.0, w.z, 0x5aff9a, 0.35);
            }
          }
          break;
        }
        case 'shieldUp': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 1.0, w.z, 1.8, 0x6ad8ff, 0.5);
          break;
        }
        case 'enemyAttack': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e) {
            const tw = game.grid.cellToWorld(ev.x, ev.y);
            this._lineFx(e.x, e.flying ? (e.y || 2.6) : 0.55, e.z, tw.x, this.groundHeight(game, ev.x, ev.y) + 0.9, tw.z, ev.heavy ? 0xff8a3a : 0xff3a5a, ev.heavy ? 0.3 : 0.2);
          }
          break;
        }
        case 'burn': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e && Math.random() < 0.6) this._sparkFx(e.x + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.4, e.z + (Math.random() - 0.5) * 0.4, 0xff8a3a, 0.6);
          break;
        }
        case 'encryptBlocked': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 1.2, w.z, 1.4, 0xffc84a, 0.4);
          break;
        }
        case 'encrypt': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._sparkFx(w.x, 1.6, w.z, 0xff3a5a);
          break;
        }
        case 'reveal': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e) this._ringFx(e.x, 0.5, e.z, 1.6, 0xffd24a, 0.5);
          break;
        }
        case 'payload': {
          this._explosionFx(ev.x, 0.8, ev.z, 0xff7a3a, 2.2);
          this._ringFx(ev.x, 0.2, ev.z, ev.r * CELL, 0xff7a3a, 0.6);
          break;
        }
        case 'bossWarn': {
          const cells = ev.cells ?? [{ x: ev.x, y: ev.y }];
          for (const c of cells) {
            const w = game.grid.cellToWorld(c.x, c.y);
            this._warnFx(w.x, w.z, ev.dur ?? 2, ev.kind === 'lock' ? 0xff3a5a : 0xff5ad8);
          }
          break;
        }
        case 'blackhole': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._explosionFx(w.x, 1.0, w.z, 0x9a5aff, 1.6);
          break;
        }
        case 'lock': {
          for (const c of ev.cells) {
            const w = game.grid.cellToWorld(c.x, c.y);
            this._explosionFx(w.x, 0.8, w.z, 0xff3a5a, 1.2);
          }
          break;
        }
        case 'floodpeak': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._explosionFx(w.x, 1.2, w.z, 0xc08cff, 2.6);
          this._ringFx(w.x, 0.3, w.z, 4, 0xc08cff, 0.8);
          break;
        }
        case 'bossStorm': {
          this._ringFx(ev.x, 0.5, ev.z, 11, 0x5ad8ff, 1.0);
          break;
        }
        case 'bossPhase': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e) this._ringFx(e.x, 0.5, e.z, 4, 0xff3a5a, 0.9);
          break;
        }
        case 'bossSpawn': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e) this._ringFx(e.x, 0.5, e.z, 5, 0xff3a5a, 1.2);
          break;
        }
        case 'spawn': {
          // 入口门户脉冲
          const w = game.grid.cellToWorld(ev.x, ev.y);
          for (const gate of this.gates || []) {
            if (Math.abs(gate.position.x - w.x) < 0.1 && Math.abs(gate.position.z - w.z) < 0.1) {
              gate.userData.pulse = 1;
            }
          }
          break;
        }
        case 'deploy': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, this.groundHeight(game, ev.x, ev.y) + 0.1, w.z, 1.8, 0x5aff9a, 0.5);
          break;
        }
        case 'upgrade': {
          const t = game.towers.find(x => x.id === ev.towerId);
          if (t) { const w = game.grid.cellToWorld(t.x, t.y); this._ringFx(w.x, 1.0, w.z, 2.2, 0xffd24a, 0.6); }
          break;
        }
        case 'item': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 0.3, w.z, (ev.r ?? 2) * CELL, 0xffb054, 0.7);
          break;
        }
        case 'root': {
          const e = game.enemies.find(x => x.id === ev.enemyId);
          if (e) this._ringFx(e.x, 0.3, e.z, 1.2, 0xffc84a, 0.5);
          break;
        }
        case 'smashStart': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._warnFx(w.x, w.z, 1.2, 0xff5a3a);
          break;
        }
        case 'replicate': {
          const w = game.grid.cellToWorld(ev.x, ev.y);
          this._ringFx(w.x, 0.3, w.z, 1.6, 0x5aff9a, 0.5);
          break;
        }
        case 'aura': {
          this._ringFx(ev.x, 0.15, ev.z, ev.r * CELL, 0xffa04a, 0.45);
          break;
        }
      }
    }
    game.events.length = 0;
  }

  _sparkFx(x, y, z, color, scale = 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 6), mat(color, { emissive: color, ei: 3, transparent: true }));
    m.position.set(x, y, z);
    this.mapGroup.add(m);
    this.fx.push({ mesh: m, ttl: 0.22, max: 0.22, fade: true, grow: 2.5 });
  }
  _ringFx(x, y, z, radius, color, dur) {
    const m = new THREE.Mesh(new THREE.RingGeometry(radius * 0.82, radius, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.mapGroup.add(m);
    this.fx.push({ mesh: m, ttl: dur, max: dur, fade: true, grow: 1.6 });
  }
  _explosionFx(x, y, z, color, scale = 1) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3 * scale, 1),
      mat(color, { emissive: color, ei: 2.5, transparent: true, opacity: 0.95, flat: true }));
    m.position.set(x, y, z);
    this.mapGroup.add(m);
    this.fx.push({ mesh: m, ttl: 0.45, max: 0.45, fade: true, grow: 3.2 * scale });
    for (let i = 0; i < 6 * scale; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), mat(color, { emissive: color, ei: 2.5, transparent: true }));
      p.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
      p.userData.vel = { x: Math.cos(a) * sp, y: 2 + Math.random() * 3, z: Math.sin(a) * sp };
      this.mapGroup.add(p);
      this.fx.push({ mesh: p, ttl: 0.6, max: 0.6, fade: true, gravity: true });
    }
  }
  _plusFx(x, y, z) {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), mat(0x5aff9a, { emissive: 0x3aff8a, ei: 2, transparent: true }));
      m.position.set(x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8);
      m.userData.vel = { x: 0, y: 1.6, z: 0 };
      this.mapGroup.add(m);
      this.fx.push({ mesh: m, ttl: 0.7, max: 0.7, fade: true });
    }
  }
  _warnFx(x, z, dur, color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(CELL * 0.42, CELL * 0.55, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.25, z);
    this.mapGroup.add(m);
    this.fx.push({ mesh: m, ttl: dur, max: dur, fade: false, pulse: true });
  }
  _spawnDeathFx(pos, scale) {
    this._explosionFx(pos.x, pos.y + 0.5, pos.z, 0xffa04a, Math.min(1.5, scale));
  }

  _updateFx(simTime, dt) {
    for (const f of this.fx) {
      f.ttl -= dt;
      const k = Math.max(0, f.ttl / f.max);
      if (f.fade) {
        f.mesh.material.transparent = true;
        f.mesh.material.opacity = k;
      }
      if (f.grow) f.mesh.scale.setScalar(1 + (1 - k) * f.grow);
      if (f.pulse) f.mesh.material.opacity = 0.4 + Math.abs(Math.sin(simTime * 8)) * 0.6;
      if (f.gravity && f.mesh.userData.vel) {
        const v = f.mesh.userData.vel;
        f.mesh.position.x += v.x * dt; f.mesh.position.y += v.y * dt; f.mesh.position.z += v.z * dt;
        v.y -= 9.8 * dt;
      } else if (f.mesh.userData.vel) {
        const v = f.mesh.userData.vel;
        f.mesh.position.x += v.x * dt; f.mesh.position.y += v.y * dt; f.mesh.position.z += v.z * dt;
      }
      if (f.ttl <= 0) {
        this.mapGroup.remove(f.mesh);
        f.mesh.geometry?.dispose?.();
        f.dead = true;
      }
    }
    this.fx = this.fx.filter(f => !f.dead);
  }

  _updateAmbient(game, simTime, dt) {
    // 公网流纹理滚动
    if (this.pubTex) this.pubTex.offset.y = (simTime * 0.35) % 1;
    // 协议层滚动与数据包
    if (this.protocolTex) {
      this.protocolTex.offset.x = (simTime * 0.01) % 1;
      this.protocolTex.offset.y = (simTime * 0.016) % 1;
    }
    for (const p of this.protocolPackets || []) {
      const u = p.userData;
      u.x += Math.cos(u.dir) * u.sp * dt;
      u.z += Math.sin(u.dir) * u.sp * dt;
      const W = game.grid.W * CELL * 1.1, H = game.grid.H * CELL * 1.1;
      if (Math.abs(u.x) > W) u.dir = Math.PI - u.dir;
      if (Math.abs(u.z) > H) u.dir = -u.dir;
      p.position.x = u.x; p.position.z = u.z;
      p.rotation.y = -u.dir;
    }
    // 数据流光点
    for (const d of this.streams || []) {
      const u = d.userData;
      u.t = (u.t + u.sp * dt) % 1;
      const [a, b] = u.pts;
      d.position.lerpVectors(a, b, u.t);
    }
    // 出入口动画
    for (const g of this.gates || []) {
      if (g.userData.ring) {
        g.userData.ring.rotation.z = simTime * 1.5;
        if (g.userData.pulse > 0) {
          g.userData.pulse = Math.max(0, g.userData.pulse - dt * 2.2);
          g.userData.ring.scale.setScalar(1 + g.userData.pulse * 0.9);
        } else {
          g.userData.ring.scale.setScalar(1);
        }
      }
    }
    for (const c of this.cores || []) {
      if (c.userData.orb) { c.userData.orb.rotation.y = simTime * 0.8; c.userData.orb.position.y = 2.3 + Math.sin(simTime * 2) * 0.1; }
      if (c.userData.ring) c.userData.ring.rotation.z = simTime * 1.2;
    }
    // 路线流动光点
    if (this.routeLines) {
      for (const [k, dots] of Object.entries(this.routeDots)) {
        const rl = this.routeLines[k];
        if (!rl) continue;
        const total = rl.pts.length - 1;
        for (const d of dots) {
          const t = ((simTime * 0.22 + d.userData.offset) % 1) * total;
          const i = Math.floor(t), f = t - i;
          const a = rl.pts[Math.min(i, total)], b = rl.pts[Math.min(i + 1, total)];
          d.position.lerpVectors(a, b, f);
          d.position.y = 0.2;
        }
        // 改道高亮：仅闪烁发生变化的路线
        const flash = this.routeFlash && simTime < this.routeFlash.until && this.routeFlash.keys.has(k);
        if (flash) {
          const pulse = Math.abs(Math.sin(simTime * 9));
          rl.line.material.color.copy(rl.baseColor).lerp(new THREE.Color(0xffffff), 0.35 + pulse * 0.55);
          rl.line.material.opacity = 0.85 + pulse * 0.15;
        } else {
          rl.line.material.color.copy(rl.baseColor);
          rl.line.material.opacity = 0.8;
        }
      }
    }
    this._updateBizTraffic(simTime);
    // 环境设施指示灯闪烁
    for (const b of this.envBlinkers || []) {
      if (b.mesh.material.emissive) {
        b.mesh.material.emissiveIntensity = (b.mesh.material.userData.baseEi ?? 1) * (0.35 + 0.65 * Math.abs(Math.sin(simTime * b.speed + b.phase)));
      }
    }
    // 星空缓慢旋转
    if (this.stars) this.stars.rotation.y = simTime * 0.004;
  }

  // ================= 镜头 =================
  setDefaultView(instant = false) {
    const g = this.game;
    if (!g) return;
    const W = g.grid.W * CELL, H = g.grid.H * CELL;
    const radius = Math.max(W, H) * 0.78 + 14;
    const to = { target: new THREE.Vector3(0, 0, 0), radius, theta: 0.30, phi: 0.62 };
    if (instant) {
      this.cam.target.copy(to.target);
      this.cam.radius = to.radius; this.cam.theta = to.theta; this.cam.phi = to.phi;
      this.cam.tween = null;
    } else {
      this.cam.tween = { t: 0, dur: 0.8, from: { target: this.cam.target.clone(), radius: this.cam.radius, theta: this.cam.theta, phi: this.cam.phi }, to };
    }
  }

  focusOn(wx, wz, radius = 16, dur = 1.0) {
    this.cam.tween = {
      t: 0, dur,
      from: { target: this.cam.target.clone(), radius: this.cam.radius, theta: this.cam.theta, phi: this.cam.phi },
      to: { target: new THREE.Vector3(wx, 0, wz), radius, theta: this.cam.theta, phi: Math.min(this.cam.phi, 1.0) },
    };
  }

  orbit(dx, dy) {
    this.cam.tween = null;
    this.cam.theta -= dx * 0.005;
    this.cam.phi = Math.max(0.12, Math.min(1.45, this.cam.phi - dy * 0.005));
  }
  pan(dx, dy) {
    this.cam.tween = null;
    const scale = this.cam.radius * 0.0016;
    const right = new THREE.Vector3(Math.cos(this.cam.theta), 0, -Math.sin(this.cam.theta));
    const fwd = new THREE.Vector3(Math.sin(this.cam.theta), 0, Math.cos(this.cam.theta));
    this.cam.target.addScaledVector(right, -dx * scale);
    this.cam.target.addScaledVector(fwd, dy * scale * 1.4);
  }
  zoom(dz) {
    this.cam.tween = null;
    this.cam.radius = Math.max(7, Math.min(130, this.cam.radius * Math.exp(dz * 0.0012)));
  }

  // 按模拟时间幂等推进镜头：同一 simTime 重复调用不重复推进
  updateCamera(simTime) {
    this._camSimTime = simTime;
    if (this._lastCamTime === undefined) this._lastCamTime = simTime;
    const dt = Math.max(0, simTime - this._lastCamTime);
    this._lastCamTime = simTime;
    if (dt > 0) this._updateCamera(dt);
    else this._applyCamera();
  }

  addShake(amp, dur) {
    this._shake = { amp: Math.max(this._shake ? this._shake.amp : 0, amp), until: (this._camSimTime ?? 0) + dur, dur };
  }

  _applyCamera() {
    const c = this.cam;
    const sp = Math.sin(c.phi), cp = Math.cos(c.phi);
    this.camera.position.set(
      c.target.x + c.radius * sp * Math.sin(c.theta),
      c.target.y + c.radius * cp,
      c.target.z + c.radius * sp * Math.cos(c.theta),
    );
    this.camera.lookAt(c.target);
    // 镜头震动（按模拟时间衰减，确定性）
    const sh = this._shake;
    const st = this._camSimTime ?? 0;
    if (sh && st < sh.until) {
      const k = (sh.until - st) / sh.dur;
      const a = sh.amp * k * k;
      this.camera.position.x += Math.sin(st * 47.3) * a;
      this.camera.position.y += Math.sin(st * 53.7 + 1.3) * a * 0.6;
      this.camera.position.z += Math.sin(st * 41.1 + 2.1) * a;
    }
  }

  _updateCamera(dt) {
    const c = this.cam;
    if (c.tween) {
      c.tween.t += dt;
      const k = Math.min(1, c.tween.t / c.tween.dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      c.target.lerpVectors(c.tween.from.target, c.tween.to.target, e);
      c.radius = c.tween.from.radius + (c.tween.to.radius - c.tween.from.radius) * e;
      c.theta = c.tween.from.theta + (c.tween.to.theta - c.tween.from.theta) * e;
      c.phi = c.tween.from.phi + (c.tween.to.phi - c.tween.from.phi) * e;
      if (k >= 1) c.tween = null;
    }
    this._applyCamera();
  }

  // 拾取格子
  pickCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.cellMeshes, false);
    if (hits.length) {
      const c = hits[0].object.userData.cell;
      return c ? { x: c.x, y: c.y } : null;
    }
    // 回退：与 y=0 平面求交
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(plane, pt) && this.game) {
      const cell = this.game.grid.worldToCell(pt.x, pt.z);
      if (cell.x >= 0 && cell.y >= 0 && cell.x < this.game.grid.W && cell.y < this.game.grid.H) return cell;
    }
    return null;
  }

  worldToScreen(wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      visible: v.z < 1,
    };
  }

  render() { this.renderer.render(this.scene, this.camera); }

  _disposeGroup(g) {
    g.traverse(o => {
      if (o.geometry) o.geometry.dispose?.();
      // 材质缓存共享，不 dispose
    });
  }
}

function model_scale(g, s) { g.scale.setScalar(s); }
function easeOut(k) { return 1 - Math.pow(1 - k, 3); }
function mulberry32local(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
