// ============ Three.js 3D 渲染 ============
import * as THREE from '../lib/three.module.js';

const CELL = 1;
const COL = {
  link: 0x0d2237, linkE: 0x14406b, old: 0x3a2c10, oldE: 0x8a6420,
  node: 0x0f3a4a, nodeIso: 0x5a1220, platform: 0x14343f, obstacle: 0x11151d,
  base: 0x070b14,
};

export function cellToWorld(sim, x, z) {
  return new THREE.Vector3(x - sim.W / 2 + 0.5, 0, z - sim.H / 2 + 0.5);
}

function textSprite(text, color = '#bfe8ff', size = 42) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  g.font = `bold ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 18;
  g.fillStyle = color;
  g.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(3.2, 0.8, 1);
  return sp;
}

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070e);
    this.scene.fog = new THREE.Fog(0x04070e, 45, 110);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
    // 相机控制(中键环绕 / Shift+中键平移 / 滚轮缩放)
    this.cam = { theta: -Math.PI / 2, phi: 0.9, dist: 26, tx: 0, tz: 0 };
    this.defaultCam = { theta: -Math.PI / 2, phi: 0.9, dist: 26, tx: 0, tz: 0 };
    this.towerMeshes = new Map();
    this.enemyMeshes = new Map();
    this.effectMeshes = new Map();
    this.routeLines = {}; this.routePackets = {};
    this.previewLine = null; this.previewValid = true;
    this.rangeRing = null; this.hoverCell = null;
    this.time = 0;
    this.routeVersion = -1;
    this.cellMeshes = [];
    this._buildLights();
    this._buildBackground();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.resize();
  }

  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x88bbff, 0x0a0f1c, 0.85));
    const dl = new THREE.DirectionalLight(0xfff2dd, 1.6);
    dl.position.set(18, 30, 12);
    dl.castShadow = true;
    dl.shadow.mapSize.set(2048, 2048);
    dl.shadow.camera.left = -25; dl.shadow.camera.right = 25;
    dl.shadow.camera.top = 25; dl.shadow.camera.bottom = -25;
    dl.shadow.camera.far = 80;
    dl.shadow.bias = -0.0005;
    this.scene.add(dl);
    this.dirLight = dl;
    this.amb = new THREE.AmbientLight(0x224466, 0.5);
    this.scene.add(this.amb);
  }

  _buildBackground() {
    // 协议层: 悬浮网格逐层向下
    this.protoLayers = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const g = new THREE.GridHelper(90, 45, 0x1a4a6a, 0x0e2a40);
      g.position.y = -1.6 - i * 1.6;
      g.material.transparent = true;
      g.material.opacity = 0.5 - i * 0.13;
      this.protoLayers.add(g);
    }
    this.scene.add(this.protoLayers);
    // 远景网络集群
    this.clusters = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c1a2a, emissive: 0x1a5a8a, emissiveIntensity: 0.7, roughness: 0.6 });
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Mesh(boxGeo, mat);
      const a = Math.random() * Math.PI * 2, r = 42 + Math.random() * 45;
      m.position.set(Math.cos(a) * r, -2 + Math.random() * 14, Math.sin(a) * r);
      m.scale.set(1.5 + Math.random() * 4, 1 + Math.random() * 8, 1.5 + Math.random() * 4);
      m.rotation.y = Math.random() * Math.PI;
      this.clusters.add(m);
    }
    this.scene.add(this.clusters);
    // 数据流粒子
    const n = 420;
    this.streamPos = new Float32Array(n * 3);
    this.streamVel = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 55;
      this.streamPos[i * 3] = Math.cos(a) * r;
      this.streamPos[i * 3 + 1] = -6 + Math.random() * 22;
      this.streamPos[i * 3 + 2] = Math.sin(a) * r;
      this.streamVel.push({ a: a + (Math.random() - 0.5) * 0.15, r, y: 0.2 + Math.random() * 0.8, sp: 0.1 + Math.random() * 0.3 });
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.streamPos, 3));
    this.streams = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x35e0ff, size: 0.14, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(this.streams);
  }

  // ---------- 地图静态场景 ----------
  loadMap(sim) {
    this.sim = sim;
    // 每张图的氛围色调
    const tint = new THREE.Color(sim.mapDef.accent).multiplyScalar(0.10);
    const bg = new THREE.Color(0x04070e).add(tint);
    this.scene.background = bg;
    this.scene.fog.color.copy(bg);
    this.scene.fog.far = sim.mapDef.id === 'map3' ? 95 : 110;
    if (this.mapGroup) { this.scene.remove(this.mapGroup); disposeGroup(this.mapGroup); }
    this.mapGroup = new THREE.Group();
    this.cellMeshes = [];
    this.entRings = [];
    const W = sim.W, H = sim.H;
    // 底座
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(W + 6, 1.2, H + 6),
      new THREE.MeshStandardMaterial({ color: COL.base, roughness: 0.85, metalness: 0.3 })
    );
    base.position.y = -0.75;
    base.receiveShadow = true;
    this.mapGroup.add(base);
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(W + 6.4, 0.18, H + 6.4),
      new THREE.MeshStandardMaterial({ color: 0x0a1a2c, emissive: 0x1a5a8a, emissiveIntensity: 0.6, roughness: 0.4 })
    );
    edge.position.y = -0.12;
    this.mapGroup.add(edge);

    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const c = sim.cell(x, z);
      const p = cellToWorld(sim, x, z);
      const t = c.type;
      let mesh = null;
      if (t === '.' || t === 'o' || 'ABCXY'.includes(t)) {
        const isOld = t === 'o';
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.94, 0.14, 0.94),
          new THREE.MeshStandardMaterial({ color: isOld ? COL.old : COL.link, emissive: isOld ? COL.oldE : COL.linkE, emissiveIntensity: isOld ? 0.35 : 0.5, roughness: 0.7 })
        );
        mesh.position.set(p.x, 0.07, p.z);
        mesh.receiveShadow = true;
      } else if (t === 'N') {
        mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.5, 0.3, 6),
          new THREE.MeshStandardMaterial({ color: COL.node, emissive: 0x2ad4ff, emissiveIntensity: 0.8, roughness: 0.4, metalness: 0.4 })
        );
        mesh.position.set(p.x, 0.15, p.z);
        mesh.castShadow = true;
        c._nodeMesh = mesh;
      } else if (t === 'P') {
        const grp = new THREE.Group();
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 8),
          new THREE.MeshStandardMaterial({ color: COL.platform, emissive: 0x2a8a6a, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.5 }));
        pad.position.y = 0.08; pad.castShadow = true; grp.add(pad);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 6),
          new THREE.MeshStandardMaterial({ color: 0x2a4a5a, metalness: 0.7, roughness: 0.3 }));
        pole.position.y = 0.4; grp.add(pole);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.7),
          new THREE.MeshStandardMaterial({ color: 0x1a3a4a, emissive: 0x35e0ff, emissiveIntensity: 0.35, roughness: 0.5 }));
        top.position.y = 0.68; top.castShadow = true; grp.add(top);
        grp.position.set(p.x, 0, p.z);
        mesh = grp;
      } else if (t === '#') {
        const h = 0.5 + ((x * 7 + z * 13) % 5) * 0.12;
        const mapId = sim.mapDef.id;
        // 主题化障碍: 企业楼宇 / 数据中心机柜 / 工控设施
        let mat;
        if (mapId === 'map1') {
          mat = new THREE.MeshStandardMaterial({ color: 0x1a2432, emissive: 0x2a4a6a, emissiveIntensity: 0.35, roughness: 0.8 });
        } else if (mapId === 'map2') {
          mat = new THREE.MeshStandardMaterial({ color: 0x141a26, emissive: 0x1a5a8a, emissiveIntensity: 0.5, roughness: 0.7, metalness: 0.4 });
        } else {
          mat = new THREE.MeshStandardMaterial({ color: 0x1c1a12, emissive: 0x6a5a1a, emissiveIntensity: 0.45, roughness: 0.85 });
        }
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.9), mat);
        mesh.position.set(p.x, h / 2, p.z);
        mesh.castShadow = true; mesh.receiveShadow = true;
        // 顶部装饰条
        const stripeCol = mapId === 'map3' ? 0xaa8822 : mapId === 'map2' ? 0x2a8a5a : 0x664422;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.92),
          new THREE.MeshStandardMaterial({ color: 0x222a38, emissive: stripeCol, emissiveIntensity: 0.6 }));
        stripe.position.set(p.x, h + 0.03, p.z);
        this.mapGroup.add(stripe);
        // map2 公网流警示红带 / map3 气隙黄黑警示
        if ((mapId === 'map2' && (z === 7 || z === 8)) || (mapId === 'map3' && x >= 8 && x <= 15 && z >= 4 && z <= 10)) {
          const warn = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.07, 0.94),
            new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xff3322, emissiveIntensity: 0.9 }));
          warn.position.set(p.x, h + 0.08, p.z);
          this.mapGroup.add(warn);
        }
        // map1 楼宇窗户灯 / map2 机柜指示灯
        if (mapId === 'map1' && (x * 13 + z * 7) % 3 === 0) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.02),
            new THREE.MeshBasicMaterial({ color: 0x9fd4ff }));
          win.position.set(p.x + ((x + z) % 3 - 1) * 0.25, h * 0.6, p.z + 0.46);
          this.mapGroup.add(win);
        }
        // 顶部小设施(天线/指示灯), 增加近看细节
        const hh = (x * 31 + z * 17) % 7;
        if (hh < 3) {
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.3 + hh * 0.08, 4),
            new THREE.MeshStandardMaterial({ color: 0x2a3648, metalness: 0.7, roughness: 0.4 }));
          ant.position.set(p.x - 0.25, h + 0.2 + hh * 0.04, p.z + 0.2);
          this.mapGroup.add(ant);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6),
            new THREE.MeshBasicMaterial({ color: hh === 0 ? 0xff5544 : hh === 1 ? 0xffc857 : 0x35e0ff }));
          lamp.position.set(p.x - 0.25, h + 0.38 + hh * 0.08, p.z + 0.2);
          this.mapGroup.add(lamp);
        } else if (hh < 5) {
          const vent = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.14),
            new THREE.MeshStandardMaterial({ color: 0x1a2230, emissive: 0x223344, emissiveIntensity: 0.8 }));
          vent.position.set(p.x + 0.2, h + 0.06, p.z - 0.15);
          this.mapGroup.add(vent);
        }
      }
      if (mesh) { this.mapGroup.add(mesh); this.cellMeshes.push({ c, mesh }); }
      // 入口 / 出口标识
      if ('ABC'.includes(t)) {
        const e = sim.mapDef.entrances[t];
        const arch = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: e.color, emissiveIntensity: 1.2 });
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.6, 0.18), mat); p1.position.set(-0.7, 0.8, 0);
        const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.6, 0.18), mat); p2.position.set(0.7, 0.8, 0);
        const beam = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.2), mat); beam.position.set(0, 1.62, 0);
        arch.add(p1, p2, beam);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24),
          new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.position.y = 0.9;
        arch.add(ring);
        arch.position.set(p.x, 0, p.z);
        this.mapGroup.add(arch);
        (this.entRings = this.entRings || []).push(ring);
        const lbl = textSprite(`${t} · ${e.name}`, '#' + e.color.toString(16).padStart(6, '0'));
        lbl.position.set(p.x, 2.3, p.z);
        this.mapGroup.add(lbl);
      }
      if ('XY'.includes(t)) {
        const e = sim.mapDef.exits[t];
        const grp = new THREE.Group();
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.1, 8),
          new THREE.MeshStandardMaterial({ color: 0x0a2a1a, emissive: 0x4dffa6, emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.5 }));
        core.position.y = 0.55; core.castShadow = true; grp.add(core);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 32),
          new THREE.MeshStandardMaterial({ color: 0x0a2a1a, emissive: 0x4dffa6, emissiveIntensity: 1.4 }));
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.25; grp.add(ring);
        grp.position.set(p.x, 0, p.z);
        this.mapGroup.add(grp);
        c._exit = grp; c._exitRing = ring;
        const lbl = textSprite(`出口 ${e.name}`, '#7dffc4');
        lbl.position.set(p.x, 2.1, p.z);
        this.mapGroup.add(lbl);
        const pl = new THREE.PointLight(0x4dffa6, 12, 12);
        pl.position.set(p.x, 2, p.z);
        this.mapGroup.add(pl);
      }
    }
    // 节点隔离屏障(初始隐藏)
    this.isoBarriers = {};
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (sim.cell(x, z).type === 'N') {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 6, 1, true),
          new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0xff2244, emissiveIntensity: 1.2, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }));
        const p = cellToWorld(sim, x, z);
        b.position.set(p.x, 0.8, p.z);
        this.mapGroup.add(b);
        this.isoBarriers[x + ',' + z] = b;
      }
    }
    this.scene.add(this.mapGroup);
    // 路线
    this._buildRouteLines(sim);
    // 默认相机
    this.defaultCam = { theta: -Math.PI / 2, phi: 0.82, dist: Math.max(W, H) * 1.02 + 5, tx: 0, tz: 0.5 };
    this.resetCamera();
  }

  _buildRouteLines(sim) {
    if (this.routeGroup) { this.scene.remove(this.routeGroup); disposeGroup(this.routeGroup); }
    this.routeGroup = new THREE.Group();
    this.routeLines = {}; this.routePackets = {};
    for (const e of sim.entrances) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 256), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: sim.mapDef.entrances[e.ch].color, transparent: true, opacity: 0.85 }));
      line.frustumCulled = false;
      this.routeGroup.add(line);
      this.routeLines[e.ch] = line;
      const pk = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8),
          new THREE.MeshBasicMaterial({ color: sim.mapDef.entrances[e.ch].color }));
        this.routeGroup.add(m); pk.push(m);
      }
      this.routePackets[e.ch] = pk;
    }
    // 预览线
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 256), 3));
    this.previewLine = new THREE.Line(pg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.95 }));
    this.previewLine.frustumCulled = false;
    this.previewLine.visible = false;
    this.scene.add(this.previewLine);
    // 范围环
    this.rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);
    this.scene.add(this.routeGroup);
  }

  setPreview(routes, valid) {
    if (!routes) { this.previewLine.visible = false; return; }
    this.previewValid = valid;
    this.previewLine.material.color.set(valid ? 0x7dffc4 : 0xff5470);
    for (const ch in routes) {
      const line = this.routeLines[ch];
      if (!line) continue;
    }
    // 画所有入口的预览路线为一条合并虚线
    const pts = [];
    for (const ch in routes) {
      const r = routes[ch];
      if (!r) continue;
      for (const p of r) { const w = cellToWorld(this.sim, p.x, p.z); pts.push(w.x, 0.16, w.z); }
    }
    const arr = this.previewLine.geometry.attributes.position;
    for (let i = 0; i < pts.length / 3; i++) arr.setXYZ(i, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
    arr.needsUpdate = true;
    this.previewLine.geometry.setDrawRange(0, pts.length / 3);
    this.previewLine.computeLineDistances();
    this.previewLine.visible = true;
  }
  hidePreview() { if (this.previewLine) this.previewLine.visible = false; if (this.rangeRing) this.rangeRing.visible = false; }
  showRange(x, z, r, color = 0x35e0ff) {
    const w = cellToWorld(this.sim, x, z);
    this.rangeRing.position.set(w.x, 0.1, w.z);
    this.rangeRing.scale.set(r, r, 1);
    this.rangeRing.material.color.set(color);
    this.rangeRing.visible = true;
  }

  // ---------- 塔 / 敌人模型 ----------
  buildTowerMesh(t) {
    const g = new THREE.Group();
    const p = cellToWorld(this.sim, t.x, t.z);
    const y0 = t.cell.type === 'P' ? 0.73 : 0.14;
    g.position.set(p.x, y0, p.z);
    const lv2 = t.level >= 2;
    const mat = (c, e, ei = 0.6) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: ei, roughness: 0.45, metalness: 0.55 });
    if (t.type === 'firewall') {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.9, lv2 ? 0.85 : 0.62, 0.3), mat(0x8a2a2a, 0xff5533, 0.5));
      wall.position.y = (lv2 ? 0.85 : 0.62) / 2; wall.castShadow = true; g.add(wall);
      for (let i = -1; i <= 1; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.32), mat(0xaa3a3a, 0xff6644, 0.6));
        c.position.set(i * 0.28, (lv2 ? 0.85 : 0.62) + 0.07, 0); g.add(c);
      }
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffaa66 }));
      eye.position.set(0, 0.35, 0.17); g.add(eye);
      g.userData.eye = eye;
    } else if (t.type === 'honeypot') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), mat(0xb8862a, 0xffc857, 0.7));
      body.scale.y = 0.85; body.position.y = 0.3; body.castShadow = true; g.add(body);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.1, 10), mat(0xd8a84a, 0xffd877, 0.8));
      lid.position.y = 0.58; g.add(lid);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 5), mat(0x888888, 0xffffff, 0.4));
      ant.position.y = 0.8; g.add(ant);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffc857 }));
      tip.position.y = 1.02; g.add(tip); g.userData.tip = tip;
      if (lv2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.8 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; g.add(ring); }
    } else if (t.type === 'gateway') {
      const m = mat(0x3a5a8a, 0x66ccff, 0.7);
      const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), m); f1.position.set(-0.35, 0.4, 0); g.add(f1);
      const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), m); f2.position.set(0.35, 0.4, 0); g.add(f2);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 0.1), m); bar.position.y = 0.78; g.add(bar);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: 0x88e0ff }));
      core.position.y = 0.45; g.add(core); g.userData.core = core;
      if (lv2) { const shield = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 24), new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.7 })); shield.rotation.x = Math.PI / 2; shield.position.y = 0.1; g.add(shield); }
    } else if (t.type === 'interceptor') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.25, 10), mat(0x2a4a6a, 0x35e0ff, 0.5));
      base.position.y = 0.12; base.castShadow = true; g.add(base);
      const head = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat(0x3a6a9a, 0x66e0ff, 0.7));
      dome.scale.y = 0.7; head.add(dome);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.55, 8), mat(0x1a3a5a, 0x35e0ff, 0.9));
      barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.05, 0.35); head.add(barrel);
      head.position.y = 0.32; g.add(head);
      g.userData.head = head;
      if (lv2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 20), new THREE.MeshBasicMaterial({ color: t.branch === 'pierce' ? 0xffaa55 : 0x88ddff })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; g.add(ring); }
    } else if (t.type === 'sandbox') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), mat(0x6a4a9a, 0xb98bff, 0.6));
      box.position.y = 0.25; box.castShadow = true; g.add(box);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x88bbff, emissive: 0xb98bff, emissiveIntensity: 0.5, transparent: true, opacity: 0.35, roughness: 0.2 }));
      dome.position.y = 0.5; g.add(dome);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xd8b8ff }));
      eye.position.y = 0.56; g.add(eye); g.userData.eye = eye;
      if (lv2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 8, 24), new THREE.MeshBasicMaterial({ color: 0xb98bff, transparent: true, opacity: 0.75 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.08; g.add(ring); }
    } else if (t.type === 'fixer') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.2, 10), mat(0x2a6a4a, 0x4dffa6, 0.5));
      base.position.y = 0.1; base.castShadow = true; g.add(base);
      const cross = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color: 0x7dffc4 });
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.16), m);
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), m);
      cross.add(h, v); cross.position.y = 0.5; g.add(cross);
      g.userData.cross = cross;
      if (lv2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 8, 24), new THREE.MeshBasicMaterial({ color: 0x4dffa6, transparent: true, opacity: 0.7 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.09; g.add(ring); }
    }
    // 血条
    const hb = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x220000, depthTest: false, transparent: true }));
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x4dffa6, depthTest: false, transparent: true }));
    fg.position.z = 0.001;
    hb.add(bg, fg); hb.position.y = 1.25; hb.userData = { fg };
    g.add(hb);
    g.userData.hpBar = hb;
    return g;
  }

  buildEnemyMesh(e) {
    const g = new THREE.Group();
    const def = e.def;
    const s = e.boss ? 2.1 : 1;
    const mat = (c, e2, ei) => new THREE.MeshStandardMaterial({ color: c, emissive: e2, emissiveIntensity: ei, roughness: 0.5, metalness: 0.4 });
    if (e.type === 'worm') {
      g.userData.segs = [];
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(0.16 - i * 0.02, 8, 8), mat(i === 0 ? 0x7a4aff : 0x5a2adf, 0x8a5aff, 0.7));
        g.add(seg); g.userData.segs.push(seg);
      }
    } else if (e.type === 'flood') {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mat(0x2a6adf, 0x5a9aff, 0.7));
      blob.position.y = 0.3; g.add(blob); g.userData.blob = blob;
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mat(0x3a7adf, 0x6ab0ff, 0.8));
        b.position.set(Math.cos(i * 2.1) * 0.3, 0.5 + (i % 2) * 0.15, Math.sin(i * 2.1) * 0.3);
        g.add(b);
      }
    } else if (e.type === 'trojan') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), mat(0x9aa8b8, 0xcccccc, 0.3));
      box.position.y = 0.25; g.add(box); g.userData.box = box;
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0x88ffaa, transparent: true, opacity: 0.9 }));
      tag.position.set(0, 0.5, 0.26); g.add(tag);
    } else if (e.type === 'ransom') {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 8), mat(0x3a1a2a, 0xaa2244, 0.6));
      body.position.y = 0.4; g.add(body); g.userData.body = body;
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.12), new THREE.MeshBasicMaterial({ color: 0xff5588 }));
      lock.position.set(0, 0.45, 0.25); g.add(lock);
      const sh = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), new THREE.MeshBasicMaterial({ color: 0xff5588 }));
      sh.position.set(0, 0.58, 0.25); g.add(sh);
    } else if (e.type === 'hotspot') {
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), mat(0xaaaaaa, 0xffffff, 0.8));
      d.position.y = 0.9; g.add(d); g.userData.drone = d;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffee88 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.9; g.add(ring); g.userData.ring = ring;
    } else if (e.type === 'sheller') {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), mat(0x2a8a6a, 0x4dffa6, 0.7));
      core.position.y = 0.35; g.add(core); g.userData.core = core;
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), new THREE.MeshStandardMaterial({ color: 0x88ffcc, transparent: true, opacity: 0.25, emissive: 0x4dffa6, emissiveIntensity: 0.6 }));
      shell.position.y = 0.35; g.add(shell); g.userData.shell = shell;
    } else { // boss
      g.scale.setScalar(s);
      if (e.type === 'boss1') {
        const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), mat(0x6a1a3a, 0xff3366, 0.8));
        body.position.y = 0.6; g.add(body); g.userData.body = body;
        for (let i = 0; i < 6; i++) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5588 }));
          const a = i / 6 * Math.PI * 2;
          eye.position.set(Math.cos(a) * 0.4, 0.7 + (i % 2) * 0.15, Math.sin(a) * 0.4);
          g.add(eye);
        }
      } else if (e.type === 'boss2') {
        const body = new THREE.Mesh(new THREE.TorusKnotGeometry(0.4, 0.13, 64, 10), mat(0x4a3a8a, 0xb98bff, 0.9));
        body.position.y = 0.7; g.add(body); g.userData.body = body;
      } else {
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 6), mat(0x1a3a2a, 0x44ffcc, 0.8));
        body.position.y = 0.65; g.add(body); g.userData.body = body;
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0x66ffee }));
        crown.position.y = 1.35; g.add(crown); g.userData.crown = crown;
      }
    }
    // 血条
    const hb = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(e.boss ? 1.6 : 0.7, e.boss ? 0.14 : 0.08), new THREE.MeshBasicMaterial({ color: 0x330000, depthTest: false, transparent: true }));
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(e.boss ? 1.6 : 0.7, e.boss ? 0.14 : 0.08), new THREE.MeshBasicMaterial({ color: 0xff5470, depthTest: false, transparent: true }));
    fg.position.z = 0.001;
    hb.add(bg, fg); hb.position.y = e.boss ? 1.9 : 1.0; hb.userData = { fg };
    g.add(hb); g.userData.hpBar = hb;
    // 护盾罩
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.62 * (e.boss ? 2.1 : 1), 14, 10),
      new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.18, emissive: 0x66aaff, emissiveIntensity: 0.8 }));
    sh.position.y = 0.35; sh.visible = false;
    g.add(sh); g.userData.shield = sh;
    return g;
  }

  // ---------- 每帧同步 ----------
  sync(sim, dtReal) {
    this.time += dtReal;
    this.sim = sim;
    // 相机
    const c = this.cam;
    const sp = Math.sin(c.phi), cp = Math.cos(c.phi);
    this.camera.position.set(
      c.tx + c.dist * sp * Math.sin(c.theta),
      c.dist * cp,
      c.tz + c.dist * sp * Math.cos(c.theta)
    );
    this.camera.lookAt(c.tx, 0.5, c.tz);
    // 背景动态
    this.protoLayers.children.forEach((g, i) => { g.position.x = Math.sin(this.time * 0.1 + i) * 2; g.rotation.y = this.time * 0.02 * (i + 1); });
    if (this.entRings) for (const r of this.entRings) { r.rotation.z = this.time * 1.5; r.rotation.x = Math.sin(this.time) * 0.3; }
    this.clusters.rotation.y = this.time * 0.008;
    for (let i = 0; i < this.streamVel.length; i++) {
      const v = this.streamVel[i];
      v.a += v.sp * dtReal * 0.3;
      this.streamPos[i * 3] = Math.cos(v.a) * v.r;
      this.streamPos[i * 3 + 1] += v.y * dtReal * 0.5;
      if (this.streamPos[i * 3 + 1] > 18) this.streamPos[i * 3 + 1] = -6;
      this.streamPos[i * 3 + 2] = Math.sin(v.a) * v.r;
    }
    this.streams.geometry.attributes.position.needsUpdate = true;
    // 格子状态
    for (const { c, mesh } of this.cellMeshes) {
      if (c.type === 'N' && c._nodeMesh) {
        const iso = c.isolated;
        c._nodeMesh.material.emissive.set(iso ? 0xff2244 : (c.reCd > 0 ? 0x888888 : 0x2ad4ff));
        c._nodeMesh.material.emissiveIntensity = iso ? 1.4 : 0.8;
        const b = this.isoBarriers[c.x + ',' + c.z];
        if (b) b.material.opacity += ((iso ? 0.4 : 0) - b.material.opacity) * Math.min(1, dtReal * 6);
      }
      if ((c.type === '.' || c.type === 'o' || 'ABCXY'.includes(c.type)) && mesh) {
        const dg = c.downgrade > 0;
        if (c.blackhole > 0) { mesh.material.emissive.set(0x000000); mesh.material.color.set(0x050508); mesh.material.emissiveIntensity = 1; }
        else if (c.lock > 0) { mesh.material.emissive.set(0xff2244); mesh.material.emissiveIntensity = 1.2; mesh.material.color.set(COL.link); }
        else {
          const rc = this._routeCellColor && this._routeCellColor[c.x + ',' + c.z];
          if (rc) {
            mesh.material.emissive.set(rc);
            mesh.material.emissiveIntensity = 0.55 + 0.35 * Math.sin(this.time * 4);
            mesh.material.color.set(c.type === 'o' || dg ? COL.old : COL.link);
          } else {
            mesh.material.emissive.set(c.type === 'o' || dg ? COL.oldE : COL.linkE);
            const baseI = dg ? 0.9 : (c.type === 'o' ? 0.35 : 0.5);
            mesh.material.emissiveIntensity = baseI + 0.12 * Math.sin(this.time * 2 + c.x * 0.7 + c.z * 1.3);
            mesh.material.color.set(c.type === 'o' || dg ? COL.old : COL.link);
          }
        }
      }
      if (c._exitRing) { c._exitRing.rotation.z = this.time * 0.8; c._exit.position.y = Math.sin(this.time * 2) * 0.06; }
    }
    // 路线
    if (this._routeVer !== sim._routeVer) {
      this._routeVer = sim._routeVer;
      for (const ch in this.routeLines) {
        const r = sim.routes[ch];
        const line = this.routeLines[ch];
        const arr = line.geometry.attributes.position;
        let n = 0;
        if (r) for (const p of r) { const w = cellToWorld(sim, p.x, p.z); arr.setXYZ(n++, w.x, 0.13, w.z); }
        arr.needsUpdate = true;
        line.geometry.setDrawRange(0, n);
        line.material.opacity = sim.routeFlash.some(f => f.ch === ch) ? 1 : 0.7;
      }
    }
    // 路线格子染色
    this._routeCellColor = {};
    for (const ch in sim.routes) {
      const r = sim.routes[ch];
      if (!r) continue;
      const col = sim.mapDef.entrances[ch] ? sim.mapDef.entrances[ch].color : 0xffffff;
      for (const p of r) this._routeCellColor[p.x + ',' + p.z] = col;
    }
    for (const ch in this.routePackets) {
      const r = sim.routes[ch];
      const pks = this.routePackets[ch];
      if (!r || r.length < 2) { pks.forEach(p => p.visible = false); continue; }
      pks.forEach((pk, i) => {
        pk.visible = true;
        const f = ((this.time * 0.35 + i / pks.length) % 1) * (r.length - 1);
        const i0 = Math.floor(f), i1 = Math.min(r.length - 1, i0 + 1), t = f - i0;
        const a = cellToWorld(sim, r[i0].x, r[i0].z), b = cellToWorld(sim, r[i1].x, r[i1].z);
        pk.position.set(a.x + (b.x - a.x) * t, 0.2, a.z + (b.z - a.z) * t);
      });
    }
    // 塔
    const seenT = new Set();
    for (const t of sim.towers) {
      seenT.add(t.id);
      let m = this.towerMeshes.get(t.id);
      if (!m || m.userData.lv !== t.level || m.userData.branch !== t.branch) {
        if (m) { this.scene.remove(m); }
        m = this.buildTowerMesh(t);
        m.userData.lv = t.level; m.userData.branch = t.branch;
        this.towerMeshes.set(t.id, m);
        this.scene.add(m);
      }
      m.position.x = cellToWorld(sim, t.x, t.z).x;
      m.position.z = cellToWorld(sim, t.x, t.z).z;
      if (t.encrypt > 0) m.position.y = (t.cell.type === 'P' ? 0.73 : 0.14) + Math.sin(this.time * 30) * 0.02;
      else m.position.y = t.cell.type === 'P' ? 0.73 : 0.14;
      if (t.type === 'interceptor' && m.userData.head) m.userData.head.rotation.y = t.facing - Math.PI / 2 + Math.sin(this.time * 2) * 0.05;
      if (m.userData.cross) m.userData.cross.rotation.y = this.time * 2;
      if (m.userData.core) m.userData.core.rotation.y = this.time * 3;
      if (m.userData.tip) m.userData.tip.material.color.set(this.time % 1 < 0.5 ? 0xffc857 : 0xff8833);
      const hb = m.userData.hpBar;
      if (hb) {
        hb.userData.fg.scale.x = Math.max(0.001, t.hp / t.maxHp);
        hb.userData.fg.position.x = -(1 - t.hp / t.maxHp) * 0.4;
        hb.userData.fg.material.color.set(t.hp / t.maxHp > 0.4 ? 0x4dffa6 : 0xff5470);
        hb.lookAt(this.camera.position);
      }
      // 加密特效
      m.traverse(o => { if (o.material && o.material.emissive !== undefined) { /* 保持 */ } });
      if (t.encrypt > 0 && !m.userData.encFx) {
        const fx = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xb98bff, transparent: true, opacity: 0.25, wireframe: true }));
        m.add(fx); m.userData.encFx = fx;
      } else if (t.encrypt <= 0 && m.userData.encFx) { m.remove(m.userData.encFx); m.userData.encFx = null; }
    }
    for (const [id, m] of this.towerMeshes) if (!seenT.has(id)) { this.scene.remove(m); this.towerMeshes.delete(id); }
    // 敌人
    const seenE = new Set();
    for (const e of sim.enemies) {
      seenE.add(e.id);
      let m = this.enemyMeshes.get(e.id);
      if (!m) { m = this.buildEnemyMesh(e); this.enemyMeshes.set(e.id, m); this.scene.add(m); }
      const w = cellToWorld(sim, e.px, e.pz);
      const flying = e.flying;
      if (e.dead) {
        // 退场动画: 缩小下沉
        const k = Math.max(0.01, (e.deadT || 0) / 0.55);
        const bs = e.boss ? 2.1 : 1;
        m.scale.set(bs * k, bs * k * k, bs * k);
        m.position.set(w.x, -0.4 * (1 - k), w.z);
        continue;
      }
      m.position.set(w.x, flying ? 0.95 + Math.sin(this.time * 3 + e.id) * 0.08 : 0, w.z);
      // 朝向
      if (e.path && e.seg < e.path.length - 1) {
        const b = e.path[Math.min(e.seg + 1, e.path.length - 1)];
        const dx = b.x - e.px, dz = b.z - e.pz;
        if (Math.hypot(dx, dz) > 0.01) m.rotation.y = Math.atan2(dx, dz);
      }
      // 动画
      const ph = this.time * 8 + e.id;
      if (m.userData.segs) m.userData.segs.forEach((s, i) => { s.position.set(Math.sin(ph + i * 0.9) * 0.12 * (3 - i) * 0.3, 0.22 + Math.abs(Math.sin(ph + i)) * 0.06, -i * 0.14); });
      if (m.userData.blob) { m.userData.blob.scale.setScalar(1 + Math.sin(ph) * 0.08); m.userData.blob.rotation.y = ph * 0.5; }
      if (m.userData.body) m.userData.body.rotation.y = ph * 0.7;
      if (m.userData.drone) { m.userData.drone.rotation.y = ph; m.userData.drone.rotation.x = ph * 0.6; m.userData.ring.rotation.z = ph; }
      if (m.userData.core) m.userData.core.rotation.y = ph;
      if (m.userData.shell) m.userData.shell.scale.setScalar(1 + Math.sin(ph) * 0.05);
      if (m.userData.crown) m.userData.crown.rotation.y = ph * 2;
      // 木马伪装: 未显形半透明
      if (e.type === 'trojan' && m.userData.box) {
        m.userData.box.material.transparent = !e.revealed;
        m.userData.box.material.opacity = e.revealed ? 1 : 0.45;
        m.userData.box.material.emissive.set(e.revealed ? 0xaa2222 : 0xcccccc);
      }
      // boss 阶段染色
      if (e.boss && m.userData.body) {
        if (e.type === 'boss3') m.userData.body.material.emissive.set(e.phase === 0 ? 0x1a5a4a : e.phase === 1 ? 0x8a4a1a : 0xff2244);
      }
      // 血条 / 护盾 / 状态
      const hb = m.userData.hpBar;
      if (hb) {
        hb.userData.fg.scale.x = Math.max(0.001, e.hp / e.maxHp);
        hb.userData.fg.position.x = -(1 - e.hp / e.maxHp) * (e.boss ? 0.8 : 0.35);
        hb.lookAt(this.camera.position);
      }
      if (m.userData.shield) m.userData.shield.visible = e.shield > 0;
      if (e.slowF > 0) m.scale.y = 0.8;
      if (e.trapped > 0 && !m.userData.trapFx) {
        const fx = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffc857 }));
        fx.rotation.x = Math.PI / 2; fx.position.y = 0.1; m.add(fx); m.userData.trapFx = fx;
      } else if (e.trapped <= 0 && m.userData.trapFx) { m.remove(m.userData.trapFx); m.userData.trapFx = null; }
    }
    for (const [id, m] of this.enemyMeshes) if (!seenE.has(id)) { this.scene.remove(m); this.enemyMeshes.delete(id); }
    // 特效
    const seenF = new Set();
    for (const f of sim.effects) {
      if (f.kind === '__delay') continue;
      seenF.add(f);
      let m = this.effectMeshes.get(f);
      if (!m) { m = this.buildEffect(f); if (m) { this.effectMeshes.set(f, m); this.scene.add(m); } }
      if (m) this.updateEffect(f, m);
    }
    for (const [f, m] of this.effectMeshes) if (!seenF.has(f)) { this.scene.remove(m); this.effectMeshes.delete(f); }
  }

  buildEffect(f) {
    const p = cellToWorld(this.sim, f.x, f.z);
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.position.set(p.x, 0.5, p.z); return m; };
    switch (f.kind) {
      case 'shoot': {
        const g = new THREE.Group();
        const a = new THREE.Vector3(p.x, 0.6, p.z), b = new THREE.Vector3(f.tx - this.sim.W / 2 + 0.5, 0.4, f.tz - this.sim.H / 2 + 0.5);
        const dir = b.clone().sub(a); const len = dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 5), new THREE.MeshBasicMaterial({ color: f.c || 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.lookAt(b); m.rotateX(Math.PI / 2);
        g.add(m); g.position.set(0, 0, 0);
        return g;
      }
      case 'pierce': {
        const len = f.range;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5), new THREE.MeshBasicMaterial({ color: 0xffaa55, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.set(p.x, 0.55, p.z);
        m.rotation.z = Math.PI / 2; m.rotation.y = -f.ang;
        m.translateZ(len / 2);
        return m;
      }
      case 'hit': return mk(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'boom': {
        const m = mk(new THREE.IcosahedronGeometry(f.boss ? 1.2 : 0.4, 0), new THREE.MeshBasicMaterial({ color: f.boss ? 0xff6688 : 0xffaa55, transparent: true, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.y = f.boss ? 1.2 : 0.5;
        return m;
      }
      case 'aoe': { const m = mk(new THREE.CylinderGeometry(f.range, f.range, 0.3, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xb98bff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); m.position.y = 0.3; return m; }
      case 'melee': case 'ransom': {
        const g = new THREE.Group();
        const a = new THREE.Vector3(p.x, 0.5, p.z), b = new THREE.Vector3(f.tx - this.sim.W / 2 + 0.5, 0.7, f.tz - this.sim.H / 2 + 0.5);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, a.distanceTo(b)), new THREE.MeshBasicMaterial({ color: f.kind === 'ransom' ? 0xff5588 : 0xffaa33, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.copy(a).lerp(b, 0.5); m.lookAt(b); m.rotateX(Math.PI / 2);
        g.add(m); return g;
      }
      case 'deploy': case 'upgrade': return mk(new THREE.RingGeometry(0.2, 0.7, 24), new THREE.MeshBasicMaterial({ color: f.kind === 'upgrade' ? 0x7dffc4 : 0x35e0ff, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'heal': case 'healTick': return mk(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0x4dffa6, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'reveal': return mk(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'shieldBreak': return mk(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0x88ccff, transparent: true, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'trap': return mk(new THREE.TorusGeometry(0.7, 0.06, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'failover': return mk(new THREE.SphereGeometry(f.range || 4, 20, 14), new THREE.MeshBasicMaterial({ color: 0x4dffa6, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'isolateFx': return mk(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xff5566, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
      case 'downgradeFx': return mk(new THREE.BoxGeometry(0.94, 0.2, 0.94), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'telegraph': return mk(new THREE.RingGeometry(0.3, 0.8, 24), new THREE.MeshBasicMaterial({ color: f.red ? 0xff3344 : 0xffaa00, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'floodPeak': return mk(new THREE.SphereGeometry(1.2, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff6644, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'blackhole': {
        const g = new THREE.Group();
        const bh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 }));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 8, 24), new THREE.MeshBasicMaterial({ color: 0xb98bff, blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.rotation.x = Math.PI / 2;
        g.add(bh, ring); g.position.set(p.x, 0.6, p.z);
        return g;
      }
      case 'lockFx': return mk(new THREE.BoxGeometry(0.9, 1.2, 0.9), new THREE.MeshBasicMaterial({ color: 0xff3344, transparent: true, opacity: 0.3, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'storm': return mk(new THREE.SphereGeometry(2.2, 14, 10), new THREE.MeshBasicMaterial({ color: 0xb98bff, transparent: true, opacity: 0.4, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'phase': return mk(new THREE.SphereGeometry(1.4, 14, 10), new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'payload': return mk(new THREE.SphereGeometry(f.range || 2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'leak': return mk(new THREE.SphereGeometry(0.8, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff5470, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'hitTower': return mk(new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.MeshBasicMaterial({ color: 0xff8855, transparent: true, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      case 'routeFlash': {
        const g = new THREE.Group();
        const col = this.sim.mapDef.entrances[f.ch] ? this.sim.mapDef.entrances[f.ch].color : 0xffffff;
        for (const k of f.cells.slice(0, 40)) {
          const [x, z] = k.split(',').map(Number);
          const w = cellToWorld(this.sim, x, z);
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 16),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(w.x, 0.18, w.z);
          g.add(ring);
        }
        return g;
      }
      default: return null;
    }
  }
  updateEffect(f, m) {
    const k = f.t / f.ttl;
    if (f.kind === 'shoot' || f.kind === 'melee' || f.kind === 'ransom' || f.kind === 'pierce') {
      m.traverse(o => { if (o.material) o.material.opacity = 1 - k; });
    } else {
      const sc = f.kind === 'boom' || f.kind === 'leak' ? 1 + k * (f.boss ? 4 : 2.5) : 1 + k * 1.6;
      m.scale.setScalar(sc);
      m.traverse(o => { if (o.material && o.material.transparent) o.material.opacity = (o.material.opacity || 1) * (1 - k) * 1.6; });
      if (f.kind === 'blackhole') m.children[1].rotation.z = this.time * 5;
      m.rotation.y = this.time * 3;
    }
  }

  // ---------- 相机与拾取 ----------
  resetCamera() { Object.assign(this.cam, this.defaultCam); }
  rotateCam(dx, dy) { this.cam.theta -= dx * 0.005; this.cam.phi = Math.min(1.45, Math.max(0.25, this.cam.phi - dy * 0.005)); }
  panCam(dx, dy) {
    const s = this.cam.dist * 0.0016;
    const sin = Math.sin(this.cam.theta), cos = Math.cos(this.cam.theta);
    this.cam.tx += (-dx * cos - dy * sin) * s;
    this.cam.tz += (dx * sin - dy * cos) * s;
    this.cam.tx = Math.max(-this.sim.W / 2 - 4, Math.min(this.sim.W / 2 + 4, this.cam.tx));
    this.cam.tz = Math.max(-this.sim.H / 2 - 4, Math.min(this.sim.H / 2 + 4, this.cam.tz));
  }
  zoomCam(f) { this.cam.dist = Math.min(60, Math.max(7, this.cam.dist * f)); }
  screenToCell(mx, my) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((mx - r.left) / r.width) * 2 - 1;
    const ny = -((my - r.top) / r.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const pt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, pt)) return null;
    const sim = this.sim;
    const x = Math.floor(pt.x + sim.W / 2);
    const z = Math.floor(pt.z + sim.H / 2);
    if (x < 0 || x >= sim.W || z < 0 || z >= sim.H) return null;
    return { x, z };
  }
  // 世界格 → 屏幕归一化坐标 [0..1]
  projectCell(x, z) {
    const w = cellToWorld(this.sim, x, z);
    const v = w.clone().project(this.camera);
    return [(v.x + 1) / 2, (1 - v.y) / 2];
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  render() { this.renderer.render(this.scene, this.camera); }
}

function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }
  });
}
