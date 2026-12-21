/* 动态路由塔防 —— 三维场景：环境、地图瓦片、设施、路线、状态表现 */
window.G = window.G || {};
(function () {
  'use strict';
  const T = window.THREE, M = G.Models, S = G.Sim, CELL = S.CELL, LAYER_H = S.LAYER_H;
  const WALK = { path: 1, old: 1, node: 1, entry: 1, exit: 1 };
  // 入口配色（路线带、入口门、图例统一）
  const ENTRY_COLOR = { A: 0x3ad0ff, B: 0xffb03a, C: 0xff5fd0 };

  const THEMES = {
    corp: { bg: 0x02050c, fog: 0x061020, horizon: 0x0c3568, accent: 0x36d0ff, accent2: 0x9fe8ff, tile: 0x0b1524, tileEdge: 0x36d0ff, old: 0x2a1d0e, oldEdge: 0xffb040, plat: 0x8ea6c4, node: 0x3a5f92, key: 0xfff2dc, hemiSky: 0x3f8cff, hemiGround: 0x04080f, building: [0x0a1220, 0x0e1a2c, 0x08101c], window: 0x7fd8ff, river: 0x3ad0ff, label: '#bfe9ff', windowEmissive: 1.0 },
    backbone: { bg: 0x03030b, fog: 0x080818, horizon: 0x2a1c6a, accent: 0xb48cff, accent2: 0xe4d6ff, tile: 0x0e0c1e, tileEdge: 0xa884ff, old: 0x2e2012, oldEdge: 0xe09a4a, plat: 0x9a94c0, node: 0x5a4a92, key: 0xe8e0ff, hemiSky: 0x6a5cff, hemiGround: 0x05050c, building: [0x0c0a1c, 0x141028, 0x080614], window: 0xc8b0ff, river: 0x4ff0ff, label: '#d8ccff', windowEmissive: 1.0 },
    ics: { bg: 0x060403, fog: 0x140c06, horizon: 0x6a3a12, accent: 0xffb040, accent2: 0xffe0a0, tile: 0x1a1612, tileEdge: 0xffb040, old: 0x2a1e10, oldEdge: 0xd8903a, plat: 0xb09a80, node: 0x7a5c3a, key: 0xffe8c8, hemiSky: 0xff9040, hemiGround: 0x0a0603, building: [0x1a1410, 0x241c14, 0x120e0a], window: 0xffc070, river: 0xffb040, label: '#ffe4bf', windowEmissive: 1.0 }
  };

  // ---------- 程序化贴图 ----------
  function tex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; } return t;
  }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }
  function noise(x, w, h, alpha, n) { for (let i = 0; i < n; i++) { x.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (Math.random() * alpha).toFixed(3) + ')'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }
  // 链路顶面：深色基板 + 电路走线 + 焊点
  function panelTex(th, kind, seed) {
    return tex(256, 256, (x, w, h) => {
      const rng = mulberry(seed);
      const base = kind === 'old' ? th.old : kind === 'plat' ? hex(th.plat) : hex(th.tile);
      x.fillStyle = base; x.fillRect(0, 0, w, h);
      noise(x, w, h, 0.07, 700);
      if (kind === 'old') {
        x.strokeStyle = 'rgba(0,0,0,0.4)'; x.lineWidth = 3; for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(rng() * w, 0); x.lineTo(rng() * w, h); x.stroke(); }
        x.fillStyle = 'rgba(0,0,0,0.3)'; for (let i = 0; i < 16; i++) x.fillRect(rng() * w, rng() * h, 6 + rng() * 24, 3 + rng() * 8);
        x.strokeStyle = hex(th.oldEdge); x.lineWidth = 2; x.setLineDash([12, 10]); x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); x.setLineDash([]);
        x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 3; x.strokeRect(3, 3, w - 6, h - 6);
        x.fillStyle = 'rgba(255,176,64,0.35)'; x.font = 'bold 14px monospace'; x.fillText('LEGACY v1', 14, 30);
      } else {
        // 电路走线
        x.strokeStyle = kind === 'plat' ? 'rgba(20,30,45,0.5)' : 'rgba(90,190,255,0.22)'; x.lineWidth = 2;
        for (let i = 0; i < 9; i++) { let px = rng() * w, py = rng() * h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 3; k++) { if (rng() < 0.5) px = rng() * w; else py = rng() * h; x.lineTo(px, py); } x.stroke(); x.fillStyle = kind === 'plat' ? 'rgba(20,30,45,0.6)' : 'rgba(120,210,255,0.5)'; x.fillRect(px - 3, py - 3, 6, 6); }
        x.strokeStyle = kind === 'plat' ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.06)'; x.lineWidth = 1; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4, h); x.stroke(); x.beginPath(); x.moveTo(0, i * h / 4); x.lineTo(w, i * h / 4); x.stroke(); }
        x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4);
        if (kind === 'plat') {
          x.strokeStyle = 'rgba(10,20,30,0.55)'; x.lineWidth = 3; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(w / 2, h / 2, 28 + i * 36, 0, Math.PI * 2); x.stroke(); }
          x.fillStyle = 'rgba(10,20,30,0.75)'; x.font = 'bold 20px monospace'; x.textAlign = 'center'; x.fillText('DEPLOY', w / 2, h / 2 + 7);
          x.fillStyle = 'rgba(10,20,30,0.6)'; x.font = '12px monospace'; x.fillText('SLOT-' + (seed % 97), w / 2, h / 2 + 28);
        } else {
          x.fillStyle = 'rgba(120,210,255,0.45)'; x.font = '12px monospace'; x.textAlign = 'left'; x.fillText('0x' + Math.floor(rng() * 0xffff).toString(16).toUpperCase().padStart(4, '0'), 14, 26);
        }
      }
    });
  }
  function buildingTex(th) {
    return tex(128, 256, (x, w, h) => {
      x.fillStyle = hex(th.building[2]); x.fillRect(0, 0, w, h);
      const wc = hex(th.window);
      for (let j = 0; j < 16; j++) for (let i = 0; i < 6; i++) { const on = Math.random() < 0.5; x.fillStyle = on ? wc : 'rgba(0,0,0,0.7)'; x.globalAlpha = on ? 0.35 + Math.random() * 0.65 : 1; x.fillRect(6 + i * 20, 8 + j * 15, 12, 8); }
      x.globalAlpha = 1;
    });
  }

  // ---------- 场景管理 ----------
  const View = {
    init(container) {
      const th = THEMES.corp;
      this.th = th;
      this.renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.setSize(container.clientWidth, container.clientHeight);
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
      this.renderer.outputColorSpace = T.SRGBColorSpace;
      container.appendChild(this.renderer.domElement);
      this.container = container;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.5, 700);
      this.cam = { target: new T.Vector3(0, 0, 0), yaw: 0, pitch: 0.95, dist: 60, tYaw: 0, tPitch: 0.95, tDist: 60, tTarget: new T.Vector3(0, 0, 0), anim: null };
      this.clock = 0;
      this.root = new T.Group(); this.scene.add(this.root); // 当前地图
      this.fx = new T.Group(); this.scene.add(this.fx);
      this.units = new T.Group(); this.scene.add(this.units);
      this.highlights = new T.Group(); this.scene.add(this.highlights);
      this.env = null; this.mapGroup = null; this.routes = null;
      try {
        const rt = new T.WebGLRenderTarget(Math.max(2, container.clientWidth), Math.max(2, container.clientHeight), { type: T.UnsignedByteType, samples: 4 });
        const composer = new T.EffectComposer(this.renderer, rt);
        composer.addPass(new T.RenderPass(this.scene, this.camera));
        this.bloomPass = new T.UnrealBloomPass(new T.Vector2(container.clientWidth, container.clientHeight), 0.7, 0.5, 0.45);
        composer.addPass(this.bloomPass); composer.addPass(new T.OutputPass());
        this.composer = composer;
      } catch (e) { console.warn('bloom unavailable', e); this.composer = null; }
      this.bloomOn = true;
      this.unitMap = new Map(); this.projMap = new Map();
      window.addEventListener('resize', () => this.resize());
      this.resize();
    },
    resize() {
      const c = this.container; if (!c) return; const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
      this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      if (this.composer) this.composer.setSize(w, h);
    },
    setTheme(theme) {
      this.th = THEMES[theme] || THEMES.corp;
      const th = this.th;
      this.scene.background = new T.Color(th.bg);
      this.scene.fog = new T.FogExp2(th.fog, 0.0032);
      if (this.env) { this.scene.remove(this.env); disposeGroup(this.env); }
      this.env = buildEnvironment(th);
      this.scene.add(this.env);
    },
    clearMap() {
      if (this.mapGroup) { this.root.remove(this.mapGroup); disposeGroup(this.mapGroup); }
      if (this.routes) { this.root.remove(this.routes.group); disposeGroup(this.routes.group); this.routes = null; }
      for (const [, u] of this.unitMap) { this.units.remove(u.group); disposeGroup(u.group); } this.unitMap.clear();
      for (const [, p] of this.projMap) { this.units.remove(p); disposeGroup(p); } this.projMap.clear();
      this.highlights.clear();
      this.terrainFx = null; this.traffic = null;
    },
    // 构建地图
    buildMap(game) {
      this.clearMap(); this.game = game;
      const M_ = game.M, th = this.th;
      this.setTheme(game.def.theme);
      const g = new T.Group(); this.mapGroup = g; this.root.add(g);
      const texPath = panelTex(th, 'path', 11), texOld = panelTex(th, 'old', 5), texPlat = panelTex(th, 'plat', 3), texB = buildingTex(th);
      this.textures = { path: texPath, old: texOld, plat: texPlat, b: texB };
      const edgeMat = new T.LineBasicMaterial({ color: th.tileEdge, transparent: true, opacity: 0.95 });
      const oldEdgeMat = new T.LineBasicMaterial({ color: th.oldEdge, transparent: true, opacity: 0.9 });
      const sideMat = new T.MeshStandardMaterial({ color: 0x060a12, roughness: 0.8, metalness: 0.3 });
      const sideMatOld = new T.MeshStandardMaterial({ color: 0x120c06, roughness: 0.9, metalness: 0.2 });
      const sideMatPlat = new T.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.6, metalness: 0.5 });
      const topPath = new T.MeshStandardMaterial({ map: texPath, roughness: 0.55, metalness: 0.4, emissive: th.tileEdge, emissiveIntensity: 0.10, emissiveMap: texPath });
      const topOld = new T.MeshStandardMaterial({ map: texOld, roughness: 0.85, metalness: 0.2, emissive: th.oldEdge, emissiveIntensity: 0.16, emissiveMap: texOld });
      const topPlat = new T.MeshStandardMaterial({ map: texPlat, roughness: 0.5, metalness: 0.55, emissive: th.accent, emissiveIntensity: 0.18, emissiveMap: texPlat });
      this.mats = { sideMat, sideMatOld, sideMatPlat, topPath, topOld, topPlat, edgeMat, oldEdgeMat };
      const tileGeo = new T.BoxGeometry(3.86, 0.5, 3.86);
      const edges = [], oldEdges = [];
      for (const c of M_.cells) {
        if (c.type === 'path' || c.type === 'old') {
          const m = new T.Mesh(tileGeo, [c.type === 'old' ? sideMatOld : sideMat, c.type === 'old' ? sideMatOld : sideMat, c.type === 'old' ? topOld : topPath, sideMat, c.type === 'old' ? sideMatOld : sideMat, c.type === 'old' ? sideMatOld : sideMat]);
          m.position.set(c.wx, c.wy - 0.25, c.wz); m.receiveShadow = true; g.add(m);
          const dx = [[0, -1], [1, 0], [0, 1], [-1, 0]]; const dirs = [[[-1.9, -1.9], [1.9, -1.9]], [[1.9, -1.9], [1.9, 1.9]], [[1.9, 1.9], [-1.9, 1.9]], [[-1.9, 1.9], [-1.9, -1.9]]];
          for (let k = 0; k < 4; k++) { const nb = M_.byKey.get(c.L + ':' + (c.x + dx[k][0]) + ':' + (c.z + dx[k][1])); if (nb && WALK[nb.type] && nb.type !== 'node') continue; const s = dirs[k]; (c.type === 'old' ? oldEdges : edges).push(c.wx + s[0][0], c.wy + 0.02, c.wz + s[0][1], c.wx + s[1][0], c.wy + 0.02, c.wz + s[1][1]); }
        } else if (c.type === 'plat') {
          g.add(buildPlatform(c, th, sideMatPlat, topPlat));
        } else if (c.type === 'node') {
          g.add(buildNode(c, th));
        } else if (c.type === 'obst') {
          g.add(buildBuilding(c, th, texB));
        } else if (c.type === 'entry') {
          g.add(buildGate(c, th, true));
        } else if (c.type === 'exit') {
          g.add(buildCore(c, th));
        }
      }
      const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.Float32BufferAttribute(edges, 3)); const el = new T.LineSegments(eg, edgeMat); el.renderOrder = 2; g.add(el);
      const og = new T.BufferGeometry(); og.setAttribute('position', new T.Float32BufferAttribute(oldEdges, 3)); g.add(new T.LineSegments(og, oldEdgeMat));
      // 电路走线网络（链路中心到相邻可通行格的发光细条）
      g.add(buildTraceNetwork(M_, th));
      if (M_.rivers.length) g.add(buildRiver(M_, th));
      if (M_.gaps.length) g.add(buildGap(M_, th));
      for (const c of M_.cells) if (c.L === 1) g.add(buildBridge(c, th));
      for (const r of (game.def.ramps || [])) g.add(buildRamp(r, M_, th));
      g.add(buildUnderGrid(M_, th));
      // 底板：地图悬于协议层之上，加一块深色基座投影面
      // 路线条带
      this.routes = new Routes(this, game);
      // 节点状态组
      this.nodeFx = new Map();
      for (const n of M_.nodes) { const fx = buildNodeFx(n, th); g.add(fx.group); this.nodeFx.set(n.id, fx); }
      this.cellHover = new T.Mesh(new T.PlaneGeometry(3.9, 3.9), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })); this.cellHover.rotation.x = -Math.PI / 2; this.cellHover.visible = false; this.highlights.add(this.cellHover);
      this.rangeRing = makeRing(1, 0xff8a3d, 0.55); this.highlights.add(this.rangeRing);
      this.rangeDisc = makeDisc(1, 0xff8a3d, 0.08); this.highlights.add(this.rangeDisc);
      this.arc = makeArc(1, Math.PI / 2, 0xffd36a); this.highlights.add(this.arc);
      this.aoeCells = new T.InstancedMesh(new T.PlaneGeometry(3.9, 3.9), new T.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.35, depthWrite: false }), 64); this.aoeCells.count = 0; this.highlights.add(this.aoeCells);
      this.selRing = makeRing(2.1, 0xffffff, 0.9); this.highlights.add(this.selRing);
      this.cellBad = new T.Mesh(new T.PlaneGeometry(3.9, 3.9), new T.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.5, depthWrite: false })); this.cellBad.rotation.x = -Math.PI / 2; this.cellBad.visible = false; this.highlights.add(this.cellBad);
      this.traffic = buildTraffic(M_, th);
      g.add(this.traffic.points);
      this.defaultCam();
    },
    defaultCam() {
      const M_ = this.game.M;
      const w = M_.w * CELL, d = M_.d * CELL; const dist = Math.max(w, d * 1.3) * 1.12;
      this.cam.tTarget.set(0, 0, 1.5); this.cam.tYaw = 0; this.cam.tPitch = 0.9; this.cam.tDist = dist;
      if (!this.cam.userMoved) { this.cam.target.copy(this.cam.tTarget); this.cam.yaw = 0; this.cam.pitch = 0.9; this.cam.dist = dist; }
    },
    focus(point, dist, yaw, pitch, instant) {
      const c = this.cam; c.tTarget.set(point.x, point.y || 0, point.z); c.tDist = dist; if (yaw != null) c.tYaw = yaw; if (pitch != null) c.tPitch = pitch; if (instant) { c.target.copy(c.tTarget); c.dist = dist; c.yaw = c.tYaw; c.pitch = c.tPitch; }
    },
    updateCamera(dt) {
      const c = this.cam; const k = 1 - Math.pow(0.001, dt);
      c.target.lerp(c.tTarget, k); c.yaw += (c.tYaw - c.yaw) * k; c.pitch += (c.tPitch - c.pitch) * k; c.dist += (c.tDist - c.dist) * k;
      const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      this.camera.position.set(c.target.x + Math.sin(c.yaw) * cp * c.dist, c.target.y + sp * c.dist, c.target.z + Math.cos(c.yaw) * cp * c.dist);
      this.camera.lookAt(c.target.x, c.target.y, c.target.z);
    },
    screenRay(x, y) {
      const r = this.renderer.domElement.getBoundingClientRect();
      const nx = ((x - r.left) / r.width) * 2 - 1, ny = -((y - r.top) / r.height) * 2 + 1;
      const rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(nx, ny), this.camera); return rc;
    },
    groundPoint(x, y) {
      const rc = this.screenRay(x, y); const pl = new T.Plane(new T.Vector3(0, 1, 0), 0); const p = new T.Vector3(); if (rc.ray.intersectPlane(pl, p)) return p; return null;
    },
    cellAtScreen(x, y) {
      const p = this.groundPoint(x, y); if (!p || !this.game) return null; const M_ = this.game.M;
      const cx = Math.round(p.x / CELL + (M_.w - 1) / 2), cz = Math.round(p.z / CELL + (M_.d - 1) / 2);
      const c = M_.byKey.get('0:' + cx + ':' + cz); if (c && c.type === 'plat') return c; return c;
    },
    pick(x, y) {
      const rc = this.screenRay(x, y); const objs = []; for (const [, u] of this.unitMap) objs.push(u.group); const hits = rc.intersectObjects(objs, true);
      if (hits.length) { let o = hits[0].object; while (o && !o.userData.unit) o = o.parent; if (o) return o.userData.unit; }
      return null;
    },
    worldToScreen(p) { const v = new T.Vector3(p.x, p.y, p.z).project(this.camera); const r = this.renderer.domElement.getBoundingClientRect(); return { x: (v.x + 1) / 2 * r.width + r.left, y: (1 - v.y) / 2 * r.height + r.top, visible: v.z < 1 }; }
  };

  function disposeGroup(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const arr = Array.isArray(o.material) ? o.material : [o.material]; for (const m of arr) { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); } } }); }

  // ---------- 环境 ----------
  function buildEnvironment(th) {
    const g = new T.Group();
    // 天空
    const sky = new T.Mesh(new T.SphereGeometry(460, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { top: { value: new T.Color(th.bg) }, hor: { value: new T.Color(th.horizon) }, accent: { value: new T.Color(th.accent) } }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 accent; varying vec3 vP; float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); } void main(){ float h = normalize(vP).y; vec3 c = mix(hor, top, smoothstep(-0.05, 0.55, h)); float glow = exp(-abs(h)*7.0)*0.6; c += accent*glow*0.22; vec2 sp = vP.xz*0.09 + vP.y*0.3; float s = step(0.992, hash(floor(sp)))*smoothstep(0.05,0.4,h)*0.9; c += vec3(s)*0.8; gl_FragColor = vec4(c,1.0); }' })); g.add(sky);
    // 灯光
    const hemi = new T.HemisphereLight(th.hemiSky, th.hemiGround, 0.75); g.add(hemi);
    const key = new T.DirectionalLight(th.key, 2.6); key.position.set(-34, 60, 30); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 5; key.shadow.camera.far = 220; key.shadow.camera.left = -52; key.shadow.camera.right = 52; key.shadow.camera.top = 52; key.shadow.camera.bottom = -52; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; g.add(key);
    const rim = new T.DirectionalLight(th.accent, 1.1); rim.position.set(40, 22, -50); g.add(rim);
    const fill = new T.PointLight(th.accent2, 45, 120, 1.6); fill.position.set(0, 14, 0); g.add(fill);
    // 协议层
    const layers = new T.Group();
    for (let i = 0; i < 4; i++) {
      const y = -8 - i * 8; const size = 180 + i * 70;
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { color: { value: new T.Color(th.accent) }, time: { value: 0 }, opacity: { value: 0.17 - i * 0.03 }, scale: { value: 1 / (11 + i * 4) }, speed: { value: 0.03 + i * 0.02 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'uniform vec3 color; uniform float time; uniform float opacity; uniform float scale; uniform float speed; varying vec2 vUv; void main(){ vec2 p = vUv*scale + vec2(time*speed, time*speed*0.3); vec2 f = abs(fract(p)-0.5); float line = smoothstep(0.47,0.5,max(f.x,f.y)); float cell = step(0.965, fract(p.x*7.0+p.y*3.0+time*0.1)); float a = (line*0.8 + cell*0.6)*opacity; gl_FragColor = vec4(color, a*(1.0-smoothstep(0.3,0.5,distance(vUv,vec2(0.5))))); }' });
      const plane = new T.Mesh(new T.PlaneGeometry(size, size), m); plane.rotation.x = -Math.PI / 2; plane.position.y = y; plane.userData.layerMat = m; layers.add(plane);
    }
    g.add(layers); g.userData.layers = layers;
    // 远景网络：成群的塔楼与连线
    const far = new T.Group();
    const bmat = new T.MeshStandardMaterial({ color: th.building[0], roughness: 0.7, metalness: 0.4, emissive: th.window, emissiveIntensity: 0.1 });
    const wmat = new T.MeshBasicMaterial({ color: th.window });
    const rng = mulberry(7);
    const towers = [];
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2, r = 70 + rng() * 130; const x = Math.cos(a) * r, z = Math.sin(a) * r; const h = 5 + rng() * 30;
      const b = new T.Mesh(new T.BoxGeometry(3 + rng() * 6, h, 3 + rng() * 6), bmat); b.position.set(x, h / 2 - 14 - rng() * 12, z); far.add(b);
      const w = new T.Mesh(new T.BoxGeometry(3.4 + rng() * 6, 0.35, 3.4 + rng() * 6), wmat); w.position.set(x, h - 14 - rng() * 12, z); far.add(w);
      towers.push({ x, z, y: h - 14 - rng() * 12 });
      if (rng() < 0.35) { const l = new T.Mesh(new T.SphereGeometry(0.5, 8, 6), M.glow(0xff4060)); l.position.set(x, h - 12 - rng() * 12, z); far.add(l); }
    }
    // 远景连线 + 往来的数据流
    const pts = []; for (let i = 0; i < 110; i++) { const a = towers[Math.floor(rng() * towers.length)], b = towers[Math.floor(rng() * towers.length)]; if (a === b) continue; pts.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); far.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: th.accent, transparent: true, opacity: 0.22 })));
    // 数据流：沿连线往返的亮点
    const FN = 160; const fpos = new Float32Array(FN * 3); const fdat = [];
    for (let i = 0; i < FN; i++) { const a = towers[Math.floor(rng() * towers.length)], b = towers[Math.floor(rng() * towers.length)]; fdat.push({ a, b, p: rng(), s: 0.15 + rng() * 0.4 }); }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(fpos, 3));
    const fpts = new T.Points(fg, new T.PointsMaterial({ color: th.accent2, size: 0.9, transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending })); fpts.frustumCulled = false; far.add(fpts); g.userData.flows = { pts: fpts, dat: fdat, pos: fpos };
    g.add(far); g.userData.far = far;
    // 漂浮粒子
    const n = 700; const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = (rng() - 0.5) * 180; pos[i * 3 + 1] = -24 + rng() * 44; pos[i * 3 + 2] = (rng() - 0.5) * 180; }
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pm = new T.PointsMaterial({ color: th.accent2, size: 0.3, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending }); const pts3 = new T.Points(pg, pm); g.add(pts3); g.userData.dust = pts3;
    return g;
  }

  // ---------- 地图元素 ----------
  // 链路中心的发光走线：每个可通行格向相邻可通行格伸出细条
  function buildTraceNetwork(M_, th) {
    const g = new T.Group();
    const pos = [], col = [];
    const cA = new T.Color(th.accent), cO = new T.Color(th.oldEdge);
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const hw = 0.09;
    for (const c of M_.cells) {
      if (c.L !== 0 || !(c.type === 'path' || c.type === 'old' || c.type === 'node' || c.type === 'entry' || c.type === 'exit')) continue;
      const col_ = c.type === 'old' ? cO : cA;
      for (const d of dirs) {
        const nb = M_.byKey.get('0:' + (c.x + d[0]) + ':' + (c.z + d[1])); if (!nb || !WALK[nb.type]) continue;
        const ex = c.wx + d[0] * CELL / 2, ez = c.wz + d[1] * CELL / 2; const sx = c.wx, sz = c.wz;
        const px = -d[1], pz = d[0]; // 垂直
        const y = c.wy + 0.035;
        pos.push(sx + px * hw, y, sz + pz * hw, ex + px * hw, y, ez + pz * hw, sx - px * hw, y, sz - pz * hw, sx - px * hw, y, sz - pz * hw, ex + px * hw, y, ez + pz * hw, ex - px * hw, y, ez - pz * hw);
        for (let k = 0; k < 6; k++) col.push(col_.r, col_.g, col_.b);
      }
      // 焊点
      const s = 0.16; const y2 = c.wy + 0.036;
      pos.push(c.wx - s, y2, c.wz - s, c.wx + s, y2, c.wz - s, c.wx - s, y2, c.wz + s, c.wx + s, y2, c.wz - s, c.wx + s, y2, c.wz + s, c.wx - s, y2, c.wz + s);
      for (let k = 0; k < 6; k++) col.push(col_.r * 1.6, col_.g * 1.6, col_.b * 1.6);
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const m = new T.Mesh(geo, mat); m.renderOrder = 3; g.add(m); return g;
  }
  // 正常业务流量：沿链路网络游走的小亮点
  function buildTraffic(M_, th) {
    const N = 140; const cells = M_.cells.filter(c => c.L === 0 && WALK[c.type]);
    const pos = new Float32Array(N * 3); const dat = [];
    const rng = mulberry(21);
    for (let i = 0; i < N; i++) { const c = cells[Math.floor(rng() * cells.length)]; dat.push({ cell: c, to: null, p: rng(), speed: 0.6 + rng() * 1.2, dir: null }); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ color: 0xffffff, size: 0.42, transparent: true, opacity: 0.85, depthWrite: false, blending: T.AdditiveBlending })); pts.frustumCulled = false; pts.renderOrder = 4;
    const traffic = { points: pts, dat, pos, N, cells };
    traffic.update = function (dt, time) {
      for (let i = 0; i < N; i++) {
        const d = dat[i]; let to = d.to ? M_.byId.get(d.to) : null;
        if (!to || !WALK[to.type]) { const opts = []; for (const [nb] of M_.adj.get(d.cell.id)) { const c = M_.byId.get(nb); if (c && WALK[c.type]) opts.push(nb); } if (!opts.length) { d.p = 0; continue; } d.to = opts[Math.floor(Math.random() * opts.length)]; to = M_.byId.get(d.to); }
        d.p += dt * d.speed / 2.2; if (d.p >= 1) { d.p -= 1; d.cell = to; d.to = null; to = d.cell; }
        const a = d.cell, b = to; const t = Math.min(1, d.p);
        pos[i * 3] = a.wx + (b.wx - a.wx) * t; pos[i * 3 + 1] = a.wy + (b.wy - a.wy) * t + 0.25; pos[i * 3 + 2] = a.wz + (b.wz - a.wz) * t;
      }
      pts.geometry.attributes.position.needsUpdate = true;
    };
    return traffic;
  }
  function buildPlatform(c, th, sideMat, topMat) {
    const g = M.grp(c.wx, c.wy, c.wz);
    const pad = new T.Mesh(new T.CylinderGeometry(1.9, 1.55, 0.36, 6), [sideMat, topMat, sideMat]); pad.position.y = -0.18; pad.receiveShadow = true; pad.castShadow = true; g.add(pad);
    const rim = new T.Mesh(new T.TorusGeometry(1.78, 0.05, 6, 6), M.glow(th.accent)); rim.rotation.x = Math.PI / 2; rim.position.y = -0.02; g.add(rim); g.userData.ring = rim;
    const strut = new T.Mesh(new T.CylinderGeometry(0.22, 0.42, 2.6, 6), sideMat); strut.position.y = -1.6; g.add(strut);
    const light = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 0.08, 12), M.glow(th.accent2)); light.position.y = -1.4; g.add(light);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; const p = M.mesh(M.box(0.18, 0.25, 0.18), M.std(0x2a3a4e, { metal: 0.7 }), Math.cos(a) * 1.5, 0.12, Math.sin(a) * 1.5); g.add(p); }
    return g;
  }
  function buildNode(c, th) {
    const g = M.grp(c.wx, c.wy, c.wz);
    const pad = new T.Mesh(new T.CylinderGeometry(2.0, 2.15, 0.5, 8), [M.std(0x0a1018, { metal: 0.6, rough: 0.4 }), M.std(th.node, { metal: 0.5, rough: 0.4, emissive: th.accent, ei: 0.25 }), M.std(0x0a1018)]); pad.position.y = 0.25; pad.receiveShadow = true; pad.castShadow = true; g.add(pad);
    const ring = new T.Mesh(new T.TorusGeometry(1.8, 0.08, 8, 8), M.glow(th.accent)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.52; g.add(ring); g.userData.ring = ring;
    const dev = M.grp(0, 0.5, 0);
    dev.add(M.mesh(M.box(1.4, 0.6, 1.4), M.std(0x2a3a52, { metal: 0.7, rough: 0.3, emissive: th.accent, ei: 0.25 }), 0, 0.3, 0));
    dev.add(M.mesh(M.box(1.0, 0.4, 1.0), M.std(0x16202e, { metal: 0.8, rough: 0.25 }), 0, 0.8, 0));
    const ant = M.mesh(M.cyl(0.04, 0.04, 1.0, 5), M.std(0x8aa6c4, { metal: 0.8 }), 0, 1.45, 0); dev.add(ant);
    const lamp = M.glowMesh(M.sph(0.12, 8), th.accent2, 0, 1.95, 0); dev.add(lamp); dev.userData.lamp = lamp;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; dev.add(M.glowMesh(M.box(0.16, 0.06, 0.16), th.accent, Math.cos(a) * 0.55, 0.64, Math.sin(a) * 0.55)); }
    g.add(dev); g.userData.dev = dev;
    return g;
  }
  function buildNodeFx(n, th) {
    const g = M.grp(n.wx, n.wy, n.wz);
    const barrier = new T.Group();
    const wallMat = new T.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false });
    for (let i = 0; i < 4; i++) { const w = new T.Mesh(new T.PlaneGeometry(3.4, 2.6), wallMat.clone()); const a = i * Math.PI / 2; w.position.set(Math.sin(a) * 1.75, 1.5, Math.cos(a) * 1.75); w.rotation.y = a; barrier.add(w); }
    const top = new T.Mesh(new T.PlaneGeometry(3.5, 3.5), new T.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.18, side: T.DoubleSide, depthWrite: false })); top.rotation.x = -Math.PI / 2; top.position.y = 2.8; barrier.add(top);
    const isoRing = makeRing(2.3, 0xff4a3a, 0.9); isoRing.position.y = 0.5; barrier.add(isoRing);
    const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(3.5, 2.6, 3.5)), new T.LineBasicMaterial({ color: 0xff7a5a })); edges.position.y = 1.5; barrier.add(edges);
    barrier.visible = false; g.add(barrier);
    const cd = makeRing(2.2, 0xffc040, 0.9); cd.position.y = 0.5; cd.visible = false; g.add(cd);
    const open = makeRing(2.0, th.accent, 0.35); open.position.y = 0.5; g.add(open);
    const label = makeLabel(n.name, th, 1.5, 'bold'); label.position.set(0, 3.6, 0); g.add(label);
    return { group: g, barrier, cd, open, label };
  }
  function buildBuilding(c, th, texB) {
    const g = M.grp(c.wx, c.wy, c.wz); const rng = mulberry(c.x * 131 + c.z * 7 + 3);
    const h = 3 + rng() * 5; const w = 2.6 + rng() * 1.2;
    const mat = new T.MeshStandardMaterial({ map: texB, color: th.building[Math.floor(rng() * th.building.length)], roughness: 0.6, metalness: 0.35, emissive: th.window, emissiveIntensity: th.windowEmissive, emissiveMap: texB });
    const sideDark = M.std(0x050a10, { metal: 0.6, rough: 0.4 });
    const topMat = M.std(th.building[1], { metal: 0.7, rough: 0.35, emissive: th.accent, ei: 0.15 });
    const b = new T.Mesh(new T.BoxGeometry(w, h, w), [mat, mat, topMat, sideDark, mat, mat]); b.position.y = h / 2 - 0.1; b.castShadow = true; b.receiveShadow = true; g.add(b);
    const base = new T.Mesh(new T.BoxGeometry(w + 0.5, 0.4, w + 0.5), M.std(0x0a121c, { metal: 0.6, rough: 0.4 })); base.position.y = 0.1; g.add(base);
    const top = new T.Mesh(new T.BoxGeometry(w * 0.6, 0.5, w * 0.6), M.std(0x2a3e56, { metal: 0.7, rough: 0.3 })); top.position.y = h + 0.2; g.add(top);
    const vent = new T.Mesh(new T.BoxGeometry(w * 0.3, 0.3, w * 0.3), M.std(0x0a121c, { metal: 0.6, rough: 0.5 })); vent.position.set(w * 0.25, h + 0.15, -w * 0.25); g.add(vent);
    const ant = new T.Mesh(new T.CylinderGeometry(0.04, 0.06, 1.6, 5), M.std(0x8aa6c4, { metal: 0.8 })); ant.position.y = h + 1.1; g.add(ant);
    const lamp = M.glowMesh(M.sph(0.14, 8), 0xff5050, 0, h + 1.9, 0); g.add(lamp); g.userData.lamp = lamp;
    const edge = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, w)), new T.LineBasicMaterial({ color: th.accent, transparent: true, opacity: 0.5 })); edge.position.y = h / 2 - 0.1; g.add(edge);
    return g;
  }
  function buildGate(c, th, isEntry) {
    const g = M.grp(c.wx, c.wy, c.wz);
    const col = isEntry ? ENTRY_COLOR[c.entryId] : th.accent2;
    const pad = new T.Mesh(new T.CylinderGeometry(2.2, 2.3, 0.34, 8), M.std(0x0a1018, { metal: 0.6, rough: 0.4 })); pad.position.y = 0.17; pad.receiveShadow = true; g.add(pad);
    for (const sgn of [-1, 1]) { const p = M.mesh(M.box(0.55, 3.6, 0.55), M.std(0x1a2636, { metal: 0.7, rough: 0.3, emissive: col, ei: 0.35 }), sgn * 1.7, 1.95, -1.7); g.add(p); const l = M.glowMesh(M.box(0.12, 2.9, 0.12), col, sgn * 1.7, 2.0, -1.4); g.add(l); }
    const arch = new T.Mesh(new T.TorusGeometry(1.7, 0.14, 8, 24, Math.PI), M.glow(col)); arch.position.set(0, 3.75, -1.7); g.add(arch);
    const ring = makeRing(1.9, col, 0.7); ring.position.y = 0.36; g.add(ring); g.userData.ring = ring;
    const label = makeLabel(c.entryId + ' · ' + c.name, th, 1.5, 'bold', hex(col)); label.position.set(0, 4.9, -1.7); g.add(label);
    // 入口旋涡
    const vortex = new T.Mesh(new T.RingGeometry(0.4, 1.5, 32), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); vortex.rotation.x = -Math.PI / 2; vortex.position.y = 0.4; g.add(vortex); g.userData.vortex = vortex;
    return g;
  }
  function buildCore(c, th) {
    const g = M.grp(c.wx, c.wy, c.wz);
    const base = new T.Mesh(new T.CylinderGeometry(2.3, 2.5, 0.45, 8), M.std(0x0a121c, { metal: 0.7, rough: 0.35 })); base.position.y = 0.22; base.receiveShadow = true; g.add(base);
    const coreMat = new T.MeshStandardMaterial({ color: 0x10303a, metalness: 0.6, roughness: 0.25, emissive: th.accent2, emissiveIntensity: 1.1 });
    const core = new T.Mesh(new T.OctahedronGeometry(1.4, 0), coreMat); core.position.y = 2.4; core.castShadow = true; g.add(core); g.userData.core = core;
    for (let i = 0; i < 3; i++) { const r = new T.Mesh(new T.TorusGeometry(1.8 + i * 0.3, 0.07, 8, 40), M.glow(th.accent)); r.position.y = 2.4; r.rotation.x = Math.PI / 2 + i * 0.4; g.add(r); g.userData['r' + i] = r; }
    const light = new T.PointLight(th.accent2, 28, 24, 1.8); light.position.set(0, 3.2, 0); g.add(light);
    const label = makeLabel('出口 ' + c.name, th, 1.5, 'bold', '#d0fff0'); label.position.set(0, 5.4, 0); g.add(label);
    return g;
  }
  function buildRiver(M_, th) {
    const g = new T.Group();
    const xs = M_.rivers.map(c => c.x); const minX = Math.min(...xs) - 1, maxX = Math.max(...xs) + 2; const z = M_.rivers[0].z;
    const w = (maxX - minX) * CELL; const cx = ((minX + maxX) / 2 - 0.5 - (M_.w - 1) / 2) * CELL; const cz = (z - (M_.d - 1) / 2) * CELL;
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, color: { value: new T.Color(th.river) }, color2: { value: new T.Color(0xffffff) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'uniform float time; uniform vec3 color; uniform vec3 color2; varying vec2 vUv; void main(){ float x = vUv.x*40.0; float wave = sin(x*1.5 + time*2.0 + sin(vUv.y*20.0+time)*2.0)*0.5+0.5; float streak = smoothstep(0.75,1.0, sin(x*0.7 - time*3.0 + vUv.y*30.0)*0.5+0.5); float edge = smoothstep(0.0,0.15,vUv.y)*smoothstep(1.0,0.85,vUv.y); float a = (0.16 + wave*0.12 + streak*0.3)*edge; vec3 c = mix(color*0.7, color2, streak*0.2); gl_FragColor = vec4(c, a*0.6); }' });
    const plane = new T.Mesh(new T.PlaneGeometry(w, CELL * 1.6), mat); plane.rotation.x = -Math.PI / 2; plane.position.set(cx, -0.55, cz); g.add(plane); g.userData.river = plane;
    for (const sgn of [-1, 1]) { const rail = new T.Mesh(new T.BoxGeometry(w, 0.3, 0.25), M.std(0x1a2a3e, { metal: 0.6, rough: 0.4, emissive: th.river, ei: 0.35 })); rail.position.set(cx, 0.05, cz + sgn * CELL * 0.78); g.add(rail); }
    return g;
  }
  function buildGap(M_, th) {
    const g = new T.Group(); const xs = M_.gaps.map(c => c.x), zs = M_.gaps.map(c => c.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const w = (maxX - minX + 1) * CELL, d = (maxZ - minZ + 1) * CELL; const cx = ((minX + maxX) / 2 - (M_.w - 1) / 2) * CELL, cz = ((minZ + maxZ) / 2 - (M_.d - 1) / 2) * CELL;
    const block = new T.Mesh(new T.BoxGeometry(w, 1.2, d), M.std(0x0a0704, { metal: 0.5, rough: 0.7, emissive: 0xff3010, ei: 0.3 })); block.position.set(cx, -0.5, cz); block.receiveShadow = true; g.add(block);
    const stripeTex = tex(128, 16, (x) => { x.fillStyle = '#1a1208'; x.fillRect(0, 0, 128, 16); x.fillStyle = '#ffb020'; for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 16, 16); x.lineTo(i * 16 + 8, 0); x.lineTo(i * 16 + 16, 0); x.lineTo(i * 16 + 8, 16); x.fill(); } }, true); stripeTex.repeat.set(6, 1);
    const stripe = new T.Mesh(new T.BoxGeometry(w + 0.1, 0.3, d + 0.1), new T.MeshStandardMaterial({ map: stripeTex, roughness: 0.6, metalness: 0.3, emissive: 0xffb020, emissiveIntensity: 0.5 })); stripe.position.set(cx, 0.1, cz); g.add(stripe);
    const inner = new T.Mesh(new T.BoxGeometry(w * 0.8, 0.4, d * 0.8), new T.MeshStandardMaterial({ color: 0x000000, metalness: 0.9, roughness: 0.1 })); inner.position.set(cx, 0.35, cz); g.add(inner);
    const shimmer = new T.Mesh(new T.PlaneGeometry(w, d), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform float time; varying vec2 vUv; void main(){ float a = (sin(vUv.x*30.0+time*2.0)*0.5+0.5)*(sin(vUv.y*24.0-time*1.5)*0.5+0.5)*0.3; gl_FragColor=vec4(0.5,0.08,0.0,a);}' })); shimmer.rotation.x = -Math.PI / 2; shimmer.position.set(cx, 0.6, cz); g.add(shimmer); g.userData.shimmer = shimmer;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = M.glowMesh(M.sph(0.16, 8), 0xff4020, cx + sx * (w / 2 - 0.3), 0.5, cz + sz * (d / 2 - 0.3)); g.add(l); g.userData['lamp' + sx + '' + sz] = l; }
    return g;
  }
  function buildBridge(c, th) {
    const g = M.grp(c.wx, c.wy, c.wz);
    const deck = new T.Mesh(new T.BoxGeometry(3.86, 0.4, 3.86), [M.std(0x0a1018, { metal: 0.5 }), M.std(0x0a1018, { metal: 0.5 }), new T.MeshStandardMaterial({ map: View.textures.path, roughness: 0.55, metalness: 0.4, emissive: th.tileEdge, emissiveIntensity: 0.1, emissiveMap: View.textures.path }), M.std(0x0a1018, { metal: 0.5 }), M.std(0x0a1018, { metal: 0.5 })]); deck.position.y = -0.2; deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
    for (const sgn of [-1, 1]) { const rail = new T.Mesh(new T.BoxGeometry(0.12, 0.8, 3.9), M.std(0x1a2636, { metal: 0.7, rough: 0.3, emissive: th.accent, ei: 0.5 })); rail.position.set(sgn * 1.9, 0.4, 0); g.add(rail); const glowL = M.glowMesh(M.box(0.06, 0.06, 3.9), th.accent, sgn * 1.9, 0.82, 0); g.add(glowL); }
    const pillar = new T.Mesh(new T.CylinderGeometry(0.25, 0.4, LAYER_H + 1, 6), M.std(0x060a12, { metal: 0.6, rough: 0.4 })); pillar.position.set(0, -LAYER_H / 2 - 0.3, 0); g.add(pillar);
    return g;
  }
  function buildRamp(r, M_, th) {
    const c = M_.byKey.get(r[2] + ':' + r[0] + ':' + r[1]); const d = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[r[3]]; const low = M_.byKey.get((r[2] - 1) + ':' + (r[0] + d[0]) + ':' + (r[1] + d[1]));
    if (!c || !low) return new T.Group();
    const g = new T.Group(); const len = Math.hypot(CELL, LAYER_H); const ang = Math.atan2(LAYER_H, CELL);
    const slope = new T.Mesh(new T.BoxGeometry(3.86, 0.3, len), [M.std(0x0a1018, { metal: 0.5 }), M.std(0x0a1018, { metal: 0.5 }), new T.MeshStandardMaterial({ map: View.textures.path, roughness: 0.55, metalness: 0.4, emissive: th.tileEdge, emissiveIntensity: 0.1, emissiveMap: View.textures.path }), M.std(0x0a1018, { metal: 0.5 }), M.std(0x0a1018, { metal: 0.5 })]);
    const mx = (c.wx + low.wx) / 2, mz = (c.wz + low.wz) / 2, my = (c.wy + low.wy) / 2;
    slope.position.set(mx, my - 0.15, mz); slope.rotation.x = d[1] !== 0 ? (d[1] > 0 ? ang : -ang) : 0; slope.rotation.z = d[0] !== 0 ? (d[0] > 0 ? ang : -ang) : 0; if (d[0] !== 0) slope.rotation.y = Math.PI / 2;
    slope.castShadow = true; slope.receiveShadow = true; g.add(slope);
    for (const sgn of [-1, 1]) { const rail = new T.Mesh(new T.BoxGeometry(0.1, 0.6, len), M.std(0x1a2636, { metal: 0.7, emissive: th.accent, ei: 0.4 })); rail.position.set(mx + (d[0] !== 0 ? 0 : sgn * 1.9), my + 0.3, mz + (d[0] !== 0 ? sgn * 1.9 : 0)); rail.rotation.copy(slope.rotation); g.add(rail); }
    return g;
  }
  function buildUnderGrid(M_, th) {
    const g = new T.Group(); const w = (M_.w + 16) * CELL, d = (M_.d + 16) * CELL;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { color: { value: new T.Color(th.accent) }, time: { value: 0 }, opacity: { value: 0.1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform vec3 color; uniform float time; uniform float opacity; varying vec2 vUv; void main(){ vec2 p = vUv*' + ((M_.w + 16) * 0.5).toFixed(1) + '; vec2 f = abs(fract(p)-0.5); float line = smoothstep(0.46,0.5,max(f.x,f.y)); float a = line*opacity*(1.0-smoothstep(0.25,0.5,distance(vUv,vec2(0.5)))); gl_FragColor=vec4(color,a);}' });
    const plane = new T.Mesh(new T.PlaneGeometry(w, d), m); plane.rotation.x = -Math.PI / 2; plane.position.y = -3.4; g.add(plane); g.userData.mat = m; return g;
  }

  // ---------- 标签 ----------
  const labelCache = new Map();
  function makeLabel(text, th, size, weight, color) {
    const key = text + '|' + color; let t = labelCache.get(key);
    if (!t) { const c = document.createElement('canvas'); c.width = 640; c.height = 112; const x = c.getContext('2d'); x.font = (weight === 'bold' ? 'bold ' : '') + '48px "Microsoft YaHei UI","Microsoft YaHei","Noto Sans SC",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,0.95)'; x.shadowBlur = 12; x.fillStyle = color || th.label; x.fillText(text, 320, 56); t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; labelCache.set(key, t); }
    const sp = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false })); sp.scale.set((size || 1.6) * 640 / 112, size || 1.6, 1); sp.renderOrder = 30; return sp;
  }
  function makeRing(r, color, opacity) { const m = new T.Mesh(new T.RingGeometry(r - 0.08, r, 56), new T.MeshBasicMaterial({ color, transparent: true, opacity: opacity != null ? opacity : 0.8, side: T.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; return m; }
  function makeDisc(r, color, opacity) { const m = new T.Mesh(new T.CircleGeometry(r, 56), new T.MeshBasicMaterial({ color, transparent: true, opacity: opacity != null ? opacity : 0.1, side: T.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.05; return m; }
  function makeArc(r, arc, color) {
    const g = new T.RingGeometry(0.5, r, 32, 1, -arc / 2, arc); const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.07; m.renderOrder = 5; return m;
  }

  // ---------- 路线条带 ----------
  const routeVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  // 底带常亮 + 沿行进方向流动的箭头 + 两侧亮边
  const routeFrag = 'uniform vec3 color; uniform float time; uniform float opacity; uniform float flow; uniform float pulse; uniform float preview; varying vec2 vUv; void main(){ float edge = smoothstep(0.0,0.06,vUv.y)*smoothstep(1.0,0.94,vUv.y); float inner = smoothstep(0.14,0.24,vUv.y)*smoothstep(0.86,0.76,vUv.y); float u = vUv.x*0.9 - time*flow; float f = fract(u); float ay = abs(vUv.y-0.5)*2.0; float chev = step(ay, (0.78-f)*1.7) * step(0.2, f) * step(f, 0.78); float band = preview>0.5 ? (step(0.45, fract(u*2.0))*0.95) : 0.38; vec3 col = mix(color, vec3(1.0), chev*0.5) * (1.0 + pulse*0.8); vec3 c = mix(vec3(0.02,0.05,0.1), col, inner); float a = mix(0.8, band + chev*0.5, inner)*edge*opacity*(0.9+pulse*0.5); gl_FragColor = vec4(c, a); }';
  function Routes(view, game) {
    this.view = view; this.game = game; this.group = new T.Group(); this.lanes = []; this.M_ = game.M;
    this.colors = { A: new T.Color(ENTRY_COLOR.A), B: new T.Color(ENTRY_COLOR.B), C: new T.Color(ENTRY_COLOR.C) };
    const entries = game.M.entryIds;
    entries.forEach((id, i) => {
      const off = (i - (entries.length - 1) / 2) * 0.9;
      const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { color: { value: this.colors[id].clone() }, time: { value: 0 }, opacity: { value: 0.92 }, flow: { value: 0.45 }, pulse: { value: 0 }, preview: { value: 0 } }, vertexShader: routeVert, fragmentShader: routeFrag });
      const mesh = new T.Mesh(new T.BufferGeometry(), mat); mesh.renderOrder = 6; mesh.frustumCulled = false; this.group.add(mesh);
      const pm = mat.clone(); pm.uniforms.color.value = new T.Color(0xffffff); pm.uniforms.opacity.value = 0.0; pm.uniforms.flow.value = 1.4; pm.uniforms.preview.value = 1; pm.blending = T.NormalBlending;
      const pmesh = new T.Mesh(new T.BufferGeometry(), pm); pmesh.renderOrder = 7; pmesh.frustumCulled = false; this.group.add(pmesh);
      this.lanes.push({ id, off, mesh, mat, pmesh, pm, pulse: 0, last: null });
    });
    view.root.add(this.group);
    this.rebuildAll();
  }
  Routes.prototype.geometry = function (cells, off, y) {
    const M_ = this.M_; if (!cells || cells.length < 2) return null;
    const pts = cells.map(id => { const c = M_.byId.get(id); return new T.Vector3(c.wx, c.wy + (y || 0.34), c.wz); });
    const P = []; for (let i = 0; i < pts.length; i++) { const p = pts[i].clone(); if (i > 0 && i < pts.length - 1) { const a = pts[i - 1], b = pts[i + 1]; const d = new T.Vector3().subVectors(b, a); d.y = 0; if (d.lengthSq() > 1e-6) { d.normalize(); p.x += -d.z * off; p.z += d.x * off; } } else { const o = i === 0 ? pts[1] : pts[i - 1]; const d = new T.Vector3().subVectors(p, o); d.y = 0; if (d.lengthSq() > 1e-6) { d.normalize(); p.x += -d.z * off; p.z += d.x * off; } } P.push(p); }
    const S = []; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; const n = 4; for (let k = 0; k < n; k++) S.push(new T.Vector3().lerpVectors(a, b, k / n)); } S.push(P[P.length - 1]);
    // 拐角圆滑
    for (let i = 1; i < S.length - 1; i++) { S[i].lerp(new T.Vector3().addVectors(S[i - 1], S[i + 1]).multiplyScalar(0.5), 0.25); }
    const w = 0.36; const pos = [], uv = []; let u = 0;
    for (let i = 0; i < S.length; i++) {
      const p = S[i]; const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; const d = new T.Vector3().subVectors(b, a); d.y = 0; if (d.lengthSq() < 1e-8) d.set(0, 0, 1); d.normalize();
      if (i > 0) u += p.distanceTo(S[i - 1]) / 3.0;
      const nx = -d.z, nz = d.x;
      pos.push(p.x + nx * w, p.y, p.z + nz * w, p.x - nx * w, p.y, p.z - nz * w); uv.push(u, 0, u, 1);
    }
    const idx = []; for (let i = 0; i < S.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
  };
  Routes.prototype.rebuildAll = function () {
    const g = this.game; for (const L of this.lanes) { const cells = g.routes.byEntry[L.id]; const geo = this.geometry(cells, L.off); L.mesh.geometry.dispose(); L.mesh.geometry = geo || new T.BufferGeometry(); L.last = cells ? cells.join(',') : ''; }
  };
  Routes.prototype.setPreview = function (routes) {
    for (const L of this.lanes) { if (routes && routes[L.id]) { const geo = this.geometry(routes[L.id], L.off, 0.42); L.pmesh.geometry.dispose(); L.pmesh.geometry = geo || new T.BufferGeometry(); L.pm.uniforms.opacity.value = 0.9; } else L.pm.uniforms.opacity.value = 0; }
  };
  Routes.prototype.flash = function (entries) { for (const L of this.lanes) if (!entries || entries.has(L.id)) L.pulse = 1; };
  Routes.prototype.update = function (dt, time) {
    const g = this.game;
    for (const L of this.lanes) {
      const cells = g.routes.byEntry[L.id]; const key = cells ? cells.join(',') : '';
      if (key !== L.last) { const geo = this.geometry(cells, L.off); L.mesh.geometry.dispose(); L.mesh.geometry = geo || new T.BufferGeometry(); L.last = key; }
      L.mat.uniforms.time.value = time; L.pm.uniforms.time.value = time; L.pulse = Math.max(0, L.pulse - dt * 0.6); L.mat.uniforms.pulse.value = L.pulse; L.pm.uniforms.pulse.value = 0.5 + Math.sin(time * 6) * 0.3;
    }
  };

  // ---------- 单位同步 ----------
  View.syncUnits = function (game, dt, time) {
    const seen = new Set();
    for (const e of game.enemies) {
      if (e.dead) continue; seen.add('e' + e.id); let u = this.unitMap.get('e' + e.id);
      if (!u) {
        const g = M.enemy(e.type); g.userData.unit = { kind: 'enemy', ref: e }; this.units.add(g); const bar = M.healthBar(e.def.boss ? 3.2 : 1.4, e.def.boss ? 0xff5050 : e.fly ? 0xffd84a : 0xff6a5a); g.add(bar); u = { group: g, bar, kind: 'enemy', ref: e }; this.unitMap.set('e' + e.id, u);
        if (e.def.boss) { const lb = makeLabel(e.def.name + ' · ' + (e.def.title || ''), this.th, 1.4, 'bold', '#ffb0b0'); lb.position.y = 6.8; g.add(lb); u.bossLabel = lb; }
        if (!e.fly) { const ring = new T.Mesh(new T.RingGeometry(0.75, 0.95, 32), new T.MeshBasicMaterial({ color: e.def.boss ? 0xff2030 : 0xff5a3a, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring); u.ring = ring; }
      }
      e.moving = !(e.mode === 'blocked' || e.mode === 'siegeAttack' || e.trapUntil > time);
      u.group.position.set(e.x, e.y, e.z); M.animateEnemy(u.group, e, time, dt);
      const ratio = e.hp / e.maxHp; const sr = e.maxShield > 0 ? e.shield / e.maxShield : 0; M.setBar(u.bar, ratio, sr); u.bar.visible = ratio < 0.999 || sr > 0;
      u.bar.quaternion.copy(this.camera.quaternion); u.bar.position.set(0, (e.def.boss ? 5.8 : e.fly ? 1.4 : 1.6), 0); u.bar.scale.setScalar(e.def.boss ? 1 : 0.9);
      if (u.bossLabel) { u.bossLabel.material.opacity = 0.9; const ph = e.bossPhase; if (e.type === 'boss_zhe') u.bossLabel.material.color.setHex(ph === 'destroy' ? 0xff6060 : ph === 'escalate' ? 0xffc060 : 0xc0c0ff); }
      if (e.type === 'trojan') { u.group.traverse(o => { if (o.material && o.material.emissive && o.material.isMeshStandardMaterial) { const t = e.revealed ? 0xff4a4a : 0x4ad2ff; if (o.userData.disguiseTint !== t) { o.userData.disguiseTint = t; o.material.emissive.setHex(t); o.material.emissiveIntensity = 0.35; } } }); }
    }
    for (const t of game.towers) {
      if (t.dead) continue; seen.add('t' + t.id); let u = this.unitMap.get('t' + t.id);
      if (!u) {
        const g = M.tower(t.type === 'isolator' ? 'isolator' : t.type, t.level, t.branch); g.userData.unit = { kind: 'tower', ref: t }; g.rotation.y = -t.facing; g.scale.setScalar(1.2); this.units.add(g); const bar = M.healthBar(1.8, 0x7cff5e); g.add(bar); u = { group: g, bar, kind: 'tower', ref: t }; this.unitMap.set('t' + t.id, u);
        if (t.type === 'honeypot' || t.type === 'sandbox' || t.type === 'repair') { const ring = makeRing(towerRange(t), 0xffffff, 0.0); ring.position.y = 0.05; g.add(ring); u.rangeRing = ring; }
        if (t.onNode) { const gate = new T.Mesh(new T.TorusGeometry(2.0, 0.08, 8, 8), M.glow(t.type === 'gate' ? 0xff4a3a : 0xff8a3d)); gate.rotation.x = Math.PI / 2; gate.position.y = 0.55; g.add(gate); }
        // 友方标识：底座下的青绿色光环
        const ally = new T.Mesh(new T.RingGeometry(1.55, 1.85, 40), new T.MeshBasicMaterial({ color: 0x7dffb2, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false })); ally.rotation.x = -Math.PI / 2; ally.position.y = 0.04; g.add(ally); u.ally = ally;
        const lock = new T.Group(); const lm = M.std(0x2a1a3a, { emissive: 0xb96bff, ei: 1.2 }); lock.add(M.mesh(M.box(0.5, 0.45, 0.3), lm, 0, 0, 0)); const sh = new T.Mesh(new T.TorusGeometry(0.18, 0.05, 8, 16, Math.PI), lm); sh.position.y = 0.25; lock.add(sh); lock.position.y = 3.0; lock.visible = false; g.add(lock); u.lock = lock;
        const bubble = new T.Mesh(new T.SphereGeometry(1.7, 16, 12), new T.MeshBasicMaterial({ color: 0x8ad0ff, transparent: true, opacity: 0.12, depthWrite: false })); bubble.position.y = 1.2; bubble.visible = false; g.add(bubble); u.bubble = bubble;
        const storm = new T.Mesh(new T.SphereGeometry(1.9, 16, 12), new T.MeshBasicMaterial({ color: 0xb48cff, transparent: true, opacity: 0.1, depthWrite: false, wireframe: true })); storm.position.y = 1.2; storm.visible = false; g.add(storm); u.storm = storm;
      }
      const g = u.group; g.position.set(t.x, t.y, t.z); g.rotation.y = -t.facing; M.animateTower(g, t, t, time);
      const ratio = t.hp / t.maxHp; const sr = t.maxShield > 0 && t.shield > 0 ? t.shield / t.maxShield : (t.shield > 0 ? 1 : 0); M.setBar(u.bar, ratio, sr); u.bar.visible = ratio < 0.999 || t.shield > 0; u.bar.quaternion.copy(this.camera.quaternion); u.bar.position.set(0, 3.4, 0);
      if (u.rangeRing) { const r = towerRange(t); u.rangeRing.scale.setScalar(r); u.rangeRing.material.opacity = (this.selected === t || this.hoverTower === t) ? 0.5 : 0.0; }
      if (u.lock) { u.lock.visible = t.encUntil > time; if (u.lock.visible) u.lock.rotation.y = time * 2; }
      if (u.bubble) { u.bubble.visible = t.shield > 0; if (u.bubble.visible) u.bubble.material.opacity = 0.08 + Math.sin(time * 4) * 0.04; }
      if (u.storm) { u.storm.visible = t.stormUntil > time; if (u.storm.visible) u.storm.rotation.y = time * 0.8; }
      if (u.ally) u.ally.material.opacity = 0.35 + Math.sin(time * 2.5 + t.id) * 0.12;
      seen.add('t' + t.id);
    }
    for (const [k, u] of this.unitMap) { if (!seen.has(k)) { this.units.remove(u.group); disposeGroup(u.group); this.unitMap.delete(k); } }
    // 选中环
    const sel = this.selected; if (sel && sel.x != null && (sel.hp != null)) { this.selRing.visible = true; this.selRing.position.set(sel.x, sel.y + 0.08, sel.z); this.selRing.material.opacity = 0.6 + Math.sin(time * 5) * 0.3; this.selRing.scale.setScalar(sel.def && sel.def.boss ? 2.6 : 1); } else this.selRing.visible = false;
    // 投射物
    const pseen = new Set();
    for (const p of game.projectiles) { pseen.add(p.id); let m = this.projMap.get(p.id); if (!m) { m = new T.Mesh(new T.SphereGeometry(p.kind === 'pulse' ? 0.18 : 0.22, 8, 6), M.glow(p.kind === 'pulse' ? 0xffe08a : 0xfff0c0)); this.units.add(m); const trail = new T.Mesh(new T.ConeGeometry(0.16, 1.0, 6), new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.6, depthWrite: false })); m.add(trail); trail.rotation.x = -Math.PI / 2; trail.position.z = -0.55; this.projMap.set(p.id, m); } m.position.set(p.x, p.y, p.z); m.lookAt(p.target.x, p.target.y + 0.6, p.target.z); }
    for (const [k, m] of this.projMap) if (!pseen.has(k)) { this.units.remove(m); disposeGroup(m); this.projMap.delete(k); }
  };
  function towerRange(t) { const d = S.towerDef(t); return (d.lure || d.range || 1) * CELL; }

  // ---------- 场地状态表现 ----------
  View.syncField = function (game, dt, time) {
    const th = this.th;
    if (this.traffic) this.traffic.update(dt, time);
    // 节点
    if (this.nodeFx) for (const [id, fx] of this.nodeFx) {
      const n = game.M.byId.get(id); const iso = !!n.iso; const cd = game.t < n.reopenAt;
      fx.barrier.visible = iso; if (iso) { fx.barrier.children.forEach((c, i) => { if (c.material && c.material.opacity != null && i < 4) c.material.opacity = 0.16 + Math.sin(time * 4 + i) * 0.06; }); fx.barrier.rotation.y = time * 0.15; }
      fx.cd.visible = cd && !iso; if (fx.cd.visible) fx.cd.material.opacity = 0.5 + Math.sin(time * 6) * 0.3;
      fx.open.visible = !iso && !cd; fx.open.material.opacity = 0.25 + Math.sin(time * 2 + n.x) * 0.1;
      const dev = fx.group.children[0].userData.dev; if (dev && dev.userData.lamp) dev.userData.lamp.material.color.setHex(iso ? 0xff4a3a : cd ? 0xffc040 : th.accent2);
    }
    // 警告与封锁
    if (!this.terrainFx) this.terrainFx = new Map();
    const wanted = new Set();
    for (const w of game.terrain.warnings) for (const cid of w.cells) wanted.add('w' + cid);
    for (const [cid] of game.terrain.blockedUntil) wanted.add('b' + cid);
    for (const [cid] of game.terrain.oldUntil) wanted.add('o' + cid);
    for (const [k, obj] of this.terrainFx) if (!wanted.has(k)) { this.highlights.remove(obj); disposeGroup(obj); this.terrainFx.delete(k); }
    for (const w of game.terrain.warnings) for (const cid of w.cells) { const k = 'w' + cid; if (this.terrainFx.has(k)) continue; const c = game.M.byId.get(cid); const g = new T.Group(); const ring = makeRing(2.0, 0xff3030, 0.9); g.add(ring); const disc = makeDisc(1.95, 0xff3030, 0.3); g.add(disc); const bx = new T.Mesh(new T.BoxGeometry(3.8, 0.15, 3.8), new T.MeshBasicMaterial({ color: 0xff2020, wireframe: true, transparent: true, opacity: 0.9 })); bx.position.y = 0.4; g.add(bx); g.position.set(c.wx, c.wy + 0.05, c.wz); g.userData.warn = w; this.highlights.add(g); this.terrainFx.set(k, g); }
    for (const [cid, until] of game.terrain.blockedUntil) { const k = 'b' + cid; if (this.terrainFx.has(k)) continue; const c = game.M.byId.get(cid); const g = new T.Group(); const kind = game.terrain.blockedKind.get(cid) || 'blackhole';
      if (kind === 'blackhole') { const sph = new T.Mesh(new T.SphereGeometry(1.5, 20, 14), new T.MeshBasicMaterial({ color: 0x05010c })); sph.position.y = 1.3; g.add(sph); const halo = new T.Mesh(new T.TorusGeometry(1.7, 0.1, 8, 40), M.glow(0xb48cff)); halo.position.y = 1.3; g.add(halo); g.userData.halo = halo; const base = makeRing(1.9, 0xb48cff, 0.8); g.add(base); }
      else {
        const wallMat = new T.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false });
        for (let i = 0; i < 4; i++) { const w = new T.Mesh(new T.PlaneGeometry(3.8, 2.4), wallMat.clone()); const a = i * Math.PI / 2; w.position.set(Math.sin(a) * 1.9, 1.2, Math.cos(a) * 1.9); w.rotation.y = a; g.add(w); }
        const box = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(3.8, 2.4, 3.8)), new T.LineBasicMaterial({ color: 0xff6060 })); box.position.y = 1.2; g.add(box);
        const base = makeRing(2.0, 0xff3030, 0.85); g.add(base); g.userData.lockWalls = g.children.slice(0, 4);
      }
      g.position.set(c.wx, c.wy, c.wz); this.highlights.add(g); this.terrainFx.set(k, g); }
    for (const [cid, until] of game.terrain.oldUntil) { const k = 'o' + cid; if (this.terrainFx.has(k)) continue; const c = game.M.byId.get(cid); const g = new T.Group(); const plane = new T.Mesh(new T.PlaneGeometry(3.9, 3.9), new T.MeshBasicMaterial({ color: 0xc89a3a, transparent: true, opacity: 0.28, depthWrite: false })); plane.rotation.x = -Math.PI / 2; g.add(plane); const ring = makeRing(2.0, 0xffc040, 0.7); g.add(ring); g.position.set(c.wx, c.wy + 0.03, c.wz); this.highlights.add(g); this.terrainFx.set(k, g); }
    for (const [k, g] of this.terrainFx) { if (k[0] === 'w') { const s = 1 + Math.sin(time * 10) * 0.08; g.scale.set(s, 1, s); g.children[0].material.opacity = 0.5 + Math.sin(time * 10) * 0.4; g.children[1].material.opacity = 0.18 + Math.sin(time * 10) * 0.12; } if (k[0] === 'b' && g.userData.halo) { g.userData.halo.rotation.y = time * 2; g.userData.halo.rotation.x = Math.sin(time) * 0.6; } if (k[0] === 'b' && g.userData.lockWalls) g.userData.lockWalls.forEach((w, i) => { w.material.opacity = 0.2 + Math.sin(time * 5 + i) * 0.08; }); if (k[0] === 'o') g.children[1].material.opacity = 0.4 + Math.sin(time * 3) * 0.25; }
    // 环境动画
    if (this.env) { const E = this.env.userData; E.layers.children.forEach(p => { p.userData.layerMat.uniforms.time.value = time; }); E.far.rotation.y = time * 0.004; E.dust.rotation.y = time * 0.01; if (E.flows) { const F = E.flows; for (let i = 0; i < F.dat.length; i++) { const d = F.dat[i]; d.p += dt * d.s; if (d.p > 1) d.p -= 1; F.pos[i * 3] = d.a.x + (d.b.x - d.a.x) * d.p; F.pos[i * 3 + 1] = d.a.y + (d.b.y - d.a.y) * d.p; F.pos[i * 3 + 2] = d.a.z + (d.b.z - d.a.z) * d.p; } F.pts.geometry.attributes.position.needsUpdate = true; } }
    if (this.mapGroup) { this.mapGroup.traverse(o => { const u = o.userData; if (!u) return; if (u.ring) u.ring.rotation.z = time; if (u.core) { u.core.rotation.y = time * 0.8; u.core.position.y = 2.4 + Math.sin(time * 1.5) * 0.15; } if (u.r1 != null) { } if (u.river) u.river.material.uniforms.time.value = time; if (u.shimmer) u.shimmer.material.uniforms.time.value = time; if (u.vortex) { u.vortex.rotation.z = time * 1.5; u.vortex.material.opacity = 0.3 + Math.sin(time * 3) * 0.12; } if (u.mat) u.mat.uniforms.time.value = time; }); }
    if (this.routes) this.routes.update(dt, time);
  };

  View.render = function (dt, time) {
    this.updateCamera(dt);
    if (this.composer && this.bloomOn) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  };

  View.THEMES = THEMES; View.ENTRY_COLOR = ENTRY_COLOR; View.makeLabel = makeLabel; View.makeRing = makeRing; View.makeDisc = makeDisc; View.makeArc = makeArc;
  G.View = View;
})();
