/* 动态路由塔防 · 三维场景：渲染器、镜头、环境、地图、路线、单位视图与场上信息 */
(function (g) {
  'use strict';
  var TD = g.TD, THREE = g.THREE, MU = TD.ModelUtil, Models = TD.Models;
  var PLAT_Y = 0.5, NODE_Y = 0.14, FLY_Y = 1.55, MAXBAR = 260;
  var ENTRY_COL = { A: 0x3fe3ff, B: 0xffb23e, C: 0xff62d6 };
  var ENTRY_CSS = { A: '#3fe3ff', B: '#ffb23e', C: '#ff62d6' };
  var EXIT_COL = { X: 0x7dffb0, Y: 0xc9a2ff };

  function World(container, labelEl) {
    this.container = container; this.labelEl = labelEl;
    var r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.04;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);
    this.canvas = r.domElement;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 400);
    this.quality = 2;
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.rig = new Rig(this.camera);
    this.fx = new TD.FX(this.scene);
    this.labels = new Labels(labelEl);
    this.floats = [];
    this.tviews = {}; this.eviews = {}; this.nviews = {}; this.hviews = {}; this.isoViews = {};
    this.ribbons = {}; this.previews = {}; this.ghosts = {};
    this.time = 0; this.sim = null;
    this.onEvent = null;
    this.hover = -1; this.sel = null; this.facing = null;
    this._initComposer();
    this._initLights();
    this._initOverlays();
    this._initInput();
    this.resize();
  }
  World.PLAT_Y = PLAT_Y; World.NODE_Y = NODE_Y; World.FLY_Y = FLY_Y;

  /* ───────────── 镜头（Blender 式：中键环绕，Shift+中键平移，滚轮缩放） ───────────── */
  function Rig(cam) {
    this.cam = cam;
    this.cur = { target: new THREE.Vector3(), yaw: 0, pitch: 0.95, dist: 20 };
    this.goal = { target: new THREE.Vector3(), yaw: 0, pitch: 0.95, dist: 20 };
    this.def = { target: new THREE.Vector3(), yaw: 0, pitch: 0.95, dist: 20 };
    this.follow = null; this.k = 5; this.limits = { minD: 5, maxD: 70 };
  }
  Rig.prototype.apply = function () {
    var c = this.cur, cp = Math.cos(c.pitch);
    this.cam.position.set(c.target.x + c.dist * cp * Math.sin(c.yaw), c.target.y + c.dist * Math.sin(c.pitch), c.target.z + c.dist * cp * Math.cos(c.yaw));
    this.cam.lookAt(c.target);
    this.cam.updateMatrixWorld();
  };
  Rig.prototype.set = function (o, snap) {
    if (o.target) this.goal.target.copy(o.target);
    if (o.yaw != null) this.goal.yaw = o.yaw;
    if (o.pitch != null) this.goal.pitch = o.pitch;
    if (o.dist != null) this.goal.dist = TD.clamp(o.dist, this.limits.minD, this.limits.maxD);
    if (snap) { this.cur.target.copy(this.goal.target); this.cur.yaw = this.goal.yaw; this.cur.pitch = this.goal.pitch; this.cur.dist = this.goal.dist; }
  };
  Rig.prototype.reset = function (snap) { this.follow = null; this.set(this.def, snap); };
  Rig.prototype.isAtDef = function () {
    var c = this.cur, g = this.goal, d = this.def;
    return !this.follow && c.target.distanceTo(d.target) < 0.02 && g.target.distanceTo(d.target) < 0.02 && Math.abs(c.yaw - d.yaw) < 0.004 && Math.abs(c.pitch - d.pitch) < 0.004 && Math.abs(c.dist - d.dist) < 0.05 && Math.abs(g.dist - d.dist) < 0.05;
  };
  Rig.prototype.orbit = function (dx, dy) { this.goal.yaw -= dx * 0.0055; this.goal.pitch = TD.clamp(this.goal.pitch + dy * 0.0055, 0.3, 1.5); };
  Rig.prototype.pan = function (dx, dy) {
    var c = this.goal, s = c.dist * 0.0016;
    var rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    c.target.x += (-dx * rx + dy * fx) * s; c.target.z += (-dx * rz + dy * fz) * s;
    if (this.bounds) { c.target.x = TD.clamp(c.target.x, -this.bounds.x, this.bounds.x); c.target.z = TD.clamp(c.target.z, -this.bounds.z, this.bounds.z); }
  };
  Rig.prototype.zoom = function (d) { this.goal.dist = TD.clamp(this.goal.dist * Math.exp(d * 0.0011), this.limits.minD, this.limits.maxD); };
  Rig.prototype.update = function (dt) {
    var c = this.cur, gl = this.goal, a = 1 - Math.exp(-dt * this.k);
    if (this.follow) { gl.target.lerp(this.follow, 1 - Math.exp(-dt * 2.2)); }
    c.target.lerp(gl.target, a);
    c.yaw += TD.angDiff(c.yaw, gl.yaw) * a; c.pitch += (gl.pitch - c.pitch) * a; c.dist += (gl.dist - c.dist) * a;
    this.apply();
  };

  World.prototype._initComposer = function () {
    var r = this.renderer;
    this.composer = new THREE.EffectComposer(r);
    this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new THREE.OutputPass());
  };
  World.prototype._initLights = function () {
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x0c1014, 0.75); this.scene.add(this.hemi);
    var key = this.key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(-7, 15, 7); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
    this.scene.add(key); this.scene.add(key.target);
    this.rim = new THREE.DirectionalLight(0x66ccff, 0.7); this.rim.position.set(8, 6, -12); this.scene.add(this.rim);
  };
  World.prototype._initInput = function () {
    var self = this, el = this.canvas, drag = null;
    el.addEventListener('mousedown', function (e) {
      if (e.button === 1) { drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey }; self.rig.follow = null; e.preventDefault(); }
    });
    window.addEventListener('mousemove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan || e.shiftKey) self.rig.pan(dx, dy); else self.rig.orbit(dx, dy);
    });
    window.addEventListener('mouseup', function (e) { if (e.button === 1) drag = null; });
    el.addEventListener('auxclick', function (e) { if (e.button === 1) e.preventDefault(); });
    el.addEventListener('wheel', function (e) { self.rig.zoom(e.deltaY); e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };
  World.prototype.setInsets = function (ins) { for (var k in ins) this.insets[k] = ins[k]; this._applyViewOffset(); };
  World.prototype._applyViewOffset = function () {
    var i = this.insets, w = this.w, h = this.h;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, (i.right - i.left) / 2, (i.top - i.bottom) / 2, w, h);
    this.camera.updateProjectionMatrix();
  };
  World.prototype.resize = function () {
    var w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    var changed = (w !== this.w || h !== this.h);
    this.w = w; this.h = h;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this._applyViewOffset();
    // 尺寸变化时重新计算默认视角；只有镜头本来就停在默认视角时才直接复位
    if (this.sim && changed && !this.lockCamera) this.fit(this.rig.isAtDef());
  };
  World.prototype.setQuality = function (q) {
    this.quality = q;
    this.bloom.enabled = q >= 2;
    this.renderer.shadowMap.enabled = q >= 1; this.key.castShadow = q >= 1;
    this.renderer.setPixelRatio(q >= 2 ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    this.resize();
  };

  /* ───────────── 坐标与拾取 ───────────── */
  World.prototype.X = function (x) { return x + this.ox; };
  World.prototype.Z = function (z) { return z + this.oz; };
  World.prototype.cellY = function (idx) {
    var t = this.sim.grid.type[idx];
    return t === 'platform' ? PLAT_Y : (t === 'node' ? NODE_Y : 0);
  };
  World.prototype.cellPos = function (idx, out) {
    var c = this.sim.grid.cells[idx];
    out = out || new THREE.Vector3();
    return out.set(this.X(c.x), this.cellY(idx), this.Z(c.z));
  };
  World.prototype.groundAt = function (cx, cy, y) {
    var rect = this.canvas.getBoundingClientRect(), nx = ((cx - rect.left) / rect.width) * 2 - 1, ny = -((cy - rect.top) / rect.height) * 2 + 1;
    var ray = (this._ray || (this._ray = new THREE.Raycaster()));
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    var o = ray.ray.origin, d = ray.ray.direction, t = (y - o.y) / (d.y || -1e-6);
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  };
  World.prototype.cellScreen = function (idx, dy) {
    var p = this.cellPos(idx, this._v1 || (this._v1 = new THREE.Vector3()));
    p.y += dy || 0;
    return this.project(p.x, p.y, p.z);
  };
  World.prototype.project = function (x, y, z) {
    var v = (this._v2 || (this._v2 = new THREE.Vector3())).set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, behind: v.z > 1 };
  };
  World.prototype.pick = function (cx, cy) {
    if (!this.sim) return null;
    var rect = this.canvas.getBoundingClientRect(), nx = ((cx - rect.left) / rect.width) * 2 - 1, ny = -((cy - rect.top) / rect.height) * 2 + 1;
    var ray = (this._ray || (this._ray = new THREE.Raycaster()));
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    var o = ray.ray.origin, d = ray.ray.direction, grid = this.sim.grid, cell = null, t, y;
    if (Math.abs(d.y) > 1e-4) {
      t = (PLAT_Y - o.y) / d.y; if (t > 0) { var px = o.x + d.x * t, pz = o.z + d.z * t; var c = grid.cellAt(Math.round(px - this.ox), Math.round(pz - this.oz)); if (c && c.type === 'platform') cell = c; }
      if (!cell) { y = 0.04; t = (y - o.y) / d.y; if (t > 0) { var px2 = o.x + d.x * t, pz2 = o.z + d.z * t; cell = grid.cellAt(Math.round(px2 - this.ox), Math.round(pz2 - this.oz)); } }
    }
    // 敌人：屏幕空间就近拾取（半径随缩放变化，约 0.55 格）
    var g0 = this.project(0, 0, 0), g1 = this.project(1, 0, 0);
    var rad = Math.max(30, Math.min(72, Math.hypot(g1.x - g0.x, g1.y - g0.y) * 0.55));
    var best = null, bd = rad * rad, es = this.sim.enemies, i, sp;
    for (i = 0; i < es.length; i++) {
      var e = es[i];
      sp = this.project(this.X(e.x), e.flying ? FLY_Y : 0.2, this.Z(e.z));
      var dd = (sp.x - (cx - rect.left)) * (sp.x - (cx - rect.left)) + (sp.y - (cy - rect.top)) * (sp.y - (cy - rect.top));
      if (dd < bd && !(e.type === 'trojan' && !e.revealed)) { bd = dd; best = e; }
    }
    var tower = null;
    if (cell) tower = this.sim.towerAt[cell.idx];
    return { cell: cell, idx: cell ? cell.idx : -1, tower: tower, enemy: tower ? null : best, node: cell ? cell.node : null };
  };

  /* ───────────── 画布纹理 ───────────── */
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function linkTex(old) {
    return canvasTex(128, 128, function (x) {
      x.fillStyle = old ? '#1c120a' : '#0a141b'; x.fillRect(0, 0, 128, 128);
      x.strokeStyle = old ? 'rgba(255,170,90,0.20)' : 'rgba(120,210,255,0.16)'; x.lineWidth = 1;
      for (var i = 16; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); }
      x.strokeStyle = old ? 'rgba(255,170,90,0.5)' : 'rgba(120,210,255,0.42)'; x.lineWidth = 2;
      x.strokeRect(5, 5, 118, 118);
      x.fillStyle = old ? 'rgba(255,180,100,0.55)' : 'rgba(140,220,255,0.5)';
      [[10, 10], [118, 10], [10, 118], [118, 118]].forEach(function (p) { x.fillRect(p[0] - 3, p[1] - 3, 6, 6); });
      if (old) { x.strokeStyle = 'rgba(255,150,70,0.35)'; x.lineWidth = 3; for (var k = -128; k < 128; k += 20) { x.beginPath(); x.moveTo(k, 128); x.lineTo(k + 128, 0); x.stroke(); } }
      else { x.fillStyle = 'rgba(140,220,255,0.22)'; x.beginPath(); x.moveTo(64, 50); x.lineTo(78, 64); x.lineTo(64, 78); x.lineTo(50, 64); x.closePath(); x.fill(); }
    });
  }
  function layerTex(names) {
    return canvasTex(512, 512, function (x) {
      x.clearRect(0, 0, 512, 512);
      x.strokeStyle = 'rgba(255,255,255,0.30)'; x.lineWidth = 1;
      for (var i = 0; i <= 512; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
      x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2;
      for (var j = 0; j <= 512; j += 128) { x.beginPath(); x.moveTo(j, 0); x.lineTo(j, 512); x.stroke(); x.beginPath(); x.moveTo(0, j); x.lineTo(512, j); x.stroke(); }
      x.fillStyle = 'rgba(255,255,255,0.6)'; x.font = '600 13px "Microsoft YaHei UI","Noto Sans SC",sans-serif'; x.textBaseline = 'top';
      for (var k = 0; k < names.length; k++) { x.fillText(names[k], 10 + (k % 2) * 256, 10 + ((k / 2) | 0) * 256); x.fillRect(10 + (k % 2) * 256, 40 + ((k / 2) | 0) * 256, 90, 3); }
    });
  }

  /* ───────────── 环境：协议层、远景网络集群、数据流 ───────────── */
  World.prototype.buildEnv = function (pal) {
    var env = this.env = new THREE.Group(); this.scene.add(env);
    var self = this, names = ['应用层 HTTP / DNS', '传输层 TCP / UDP', '网络层 IP / ICMP', '链路层 以太网 / 交换'];
    this.layerTexs = [];
    for (var i = 0; i < 4; i++) {
      var tex = layerTex([names[i]]); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 5);
      var m = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(pal.layer).multiplyScalar(2.2 - i * 0.3), transparent: true, opacity: 0.62 - i * 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = -3.2 - i * 3.6; m.renderOrder = -10 + i; env.add(m);
      this.layerTexs.push(tex);
    }
    // 各层流动的数据帧
    var pn = 4 * 22;
    this.lpack = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.05, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(1.5), transparent: true, opacity: 0.75 }), pn);
    this.lpack.frustumCulled = false; env.add(this.lpack);
    this.lp = [];
    var rng = TD.RNG(pal.far + 7);
    for (var k = 0; k < pn; k++) this.lp.push({ x: rng.range(-70, 70), z: rng.range(-70, 70), y: -3.1 - ((k / 22) | 0) * 3.6, v: rng.range(2, 7) * (k % 2 ? 1 : -1) });
    // 远景集群
    this.clusters = [];
    var lc = new THREE.Color(pal.far);
    var farMat = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(1.5) });
    var lineMat = new THREE.LineBasicMaterial({ color: lc.clone().multiplyScalar(1.1), transparent: true, opacity: 0.55 });
    var geoN = new THREE.IcosahedronGeometry(1, 0), pts = [];
    for (var c = 0; c < 12; c++) {
      var ang = (c / 12) * Math.PI * 2 + rng.range(-0.2, 0.2), rad = rng.range(34, 62);
      var cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad;
      if (cz > 14 && Math.abs(cx) < 30) { cz = -Math.abs(cz) - 6; }
      var cg = new THREE.Group(); cg.position.set(cx, rng.range(-7, 3), cz);
      var nodes = [], geos = [];
      var nn = rng.int(6, 11);
      for (var n = 0; n < nn; n++) { var p = new THREE.Vector3(rng.range(-5, 5), rng.range(-1.5, 2.5), rng.range(-5, 5)); nodes.push(p); var gg = geoN.clone(); var sc = rng.range(0.35, 1.0); gg.scale(sc, sc, sc); gg.translate(p.x, p.y, p.z); geos.push(gg); }
      cg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(geos), farMat));
      for (var a = 0; a < nn; a++) for (var b2 = a + 1; b2 < nn; b2++) if (nodes[a].distanceTo(nodes[b2]) < 5.2) pts.push(nodes[a].x, nodes[a].y, nodes[a].z, nodes[b2].x, nodes[b2].y, nodes[b2].z);
      var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pts = [];
      cg.add(new THREE.LineSegments(lg, lineMat));
      var base = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 5.2, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x0c1218, metalness: 0.7, roughness: 0.4, emissive: pal.far, emissiveIntensity: 0.06 }));
      base.position.y = -2.2; cg.add(base);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.05, 4, 6), farMat); ring.rotation.x = Math.PI / 2; ring.position.y = -2.05; cg.add(ring);
      env.add(cg); this.clusters.push({ g: cg, v: rng.range(-0.06, 0.06) });
    }
    // 集群之间的数据流
    var sn = 36;
    this.streams = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.09, 0.09), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(1.8) }), sn);
    this.streams.frustumCulled = false; env.add(this.streams);
    this.st = [];
    for (var s = 0; s < sn; s++) {
      var A = this.clusters[rng.int(0, 11)].g.position, B = this.clusters[rng.int(0, 11)].g.position;
      this.st.push({ a: A.clone(), b: B.clone(), t: rng(), v: rng.range(0.05, 0.16) });
    }
    // 悬浮微粒
    var dp = [];
    for (var d = 0; d < 1100; d++) dp.push(rng.range(-80, 80), rng.range(-16, 14), rng.range(-80, 80));
    var dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: pal.glow, size: 0.16, sizeAttenuation: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    env.add(this.dust);
    this.envRng = rng;
    this._dummy = new THREE.Object3D();
  };

  /* ───────────── 地图 ───────────── */
  World.prototype.loadMap = function (sim) {
    var self = this;
    this.clear();
    this.sim = sim;
    var grid = sim.grid, pal = sim.map.palette, W = grid.W, H = grid.H;
    this.ox = -(W - 1) / 2; this.oz = -(H - 1) / 2;
    this.scene.background = new THREE.Color(pal.bg);
    this.scene.fog = new THREE.FogExp2(pal.fog, 0.0105);
    this.hemi.color.set(pal.glow).lerp(new THREE.Color(0xffffff), 0.6); this.hemi.groundColor.set(pal.bg);
    this.rim.color.set(pal.accent);
    var half = Math.max(W, H) / 2 + 3, sc = this.key.shadow.camera;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 60; sc.updateProjectionMatrix();
    this.buildEnv(pal);
    var mg = this.mapGroup = new THREE.Group(); this.scene.add(mg);
    var rng = TD.RNG(sim.map.seed + 5), cells = grid.cells, i, c;
    var linkPos = [], oldPos = [], platPos = [], dPos = [], fCells = [], gCells = [], pyl = [];
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      if (c.type === 'void') continue;
      var wx = this.X(c.x), wz = this.Z(c.z);
      pyl.push([wx, wz, c.type === 'platform' ? 0 : 0.5]);
      if (c.type === 'link' || c.type === 'entry' || c.type === 'exit') linkPos.push([wx, wz]);
      else if (c.type === 'old') oldPos.push([wx, wz]);
      else if (c.type === 'platform') platPos.push([wx, wz]);
      else if (c.type === 'obstacle') { if (c.variant === 'F') fCells.push(c); else if (c.variant === 'G') gCells.push(c); else dPos.push([wx, wz, c]); }
    }
    var dummy = this._dummy;
    function inst(geo, mat, list, y, shadow) {
      var im = new THREE.InstancedMesh(geo, mat, list.length);
      for (var k = 0; k < list.length; k++) { dummy.position.set(list[k][0], y, list[k][1]); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); }
      im.castShadow = !!shadow; im.receiveShadow = true; mg.add(im); return im;
    }
    // 链路路面
    var lt = linkTex(false), ot = linkTex(true);
    var linkMat = new THREE.MeshStandardMaterial({ map: lt, emissive: pal.link, emissiveMap: lt, emissiveIntensity: 1.15, metalness: 0.55, roughness: 0.32 });
    var oldMat = new THREE.MeshStandardMaterial({ map: ot, emissive: 0x9a4a18, emissiveMap: ot, emissiveIntensity: 1.0, metalness: 0.6, roughness: 0.45 });
    var slab = new THREE.BoxGeometry(1.0, 0.14, 1.0);
    inst(slab, linkMat, linkPos, -0.07, false);
    inst(slab, oldMat, oldPos, -0.07, false);
    // 路面描边：沿可通行区域的边界
    var edgeN = [], edgeO = [], dirs = TD.DIRS;
    function edge(list, x, z, d, color) {
      var nx = x + d[0], nz = z + d[1];
      if (grid.inb(nx, nz) && grid.walk[grid.idx(nx, nz)]) return;
      var geo = new THREE.BoxGeometry(d[0] ? 0.05 : 1.0, 0.03, d[0] ? 1.0 : 0.05);
      geo.translate(this.X(x) + d[0] * 0.475, 0.016, this.Z(z) + d[1] * 0.475);
      list.push(geo);
    }
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      if (!grid.walk[i]) continue;
      for (var d = 0; d < 4; d++) edge.call(this, c.type === 'old' ? edgeO : edgeN, c.x, c.z, dirs[d]);
    }
    if (edgeN.length) mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(edgeN), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(1.12) })));
    if (edgeO.length) mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(edgeO), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(1.12) })));
    // 设备平台
    inst(new THREE.BoxGeometry(0.8, 0.44, 0.8), MU.std('steel'), platPos, 0.22, true);
    inst(new THREE.BoxGeometry(0.9, 0.06, 0.9), MU.std('steel', { color: 0x2f3d4a, roughness: 0.78, metalness: 0.35 }), platPos, 0.47, true);
    var frame = [];
    [[0, 0.42, 0.9, 0.04], [0, -0.42, 0.9, 0.04], [0.42, 0, 0.04, 0.9], [-0.42, 0, 0.04, 0.9]].forEach(function (f) { var gg = new THREE.BoxGeometry(f[2], 0.02, f[3]); gg.translate(f[0], 0, f[1]); frame.push(gg); });
    inst(THREE.BufferGeometryUtils.mergeGeometries(frame), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(0.75) }), platPos, 0.505, false);
    // 支柱
    var pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.035, 3.2, 6), MU.std('dark'), pyl.length);
    for (i = 0; i < pyl.length; i++) { dummy.position.set(pyl[i][0], -1.6 - pyl[i][2] * 0.5, pyl[i][1]); dummy.scale.set(1, 1 + pyl[i][2] * 0.3, 1); dummy.updateMatrix(); pm.setMatrixAt(i, dummy.matrix); }
    mg.add(pm);
    // 数据设施（障碍）
    var racks = [], bases = [], ledA = [], ledB = [];
    for (i = 0; i < dPos.length; i++) {
      var p = dPos[i], hgt = rng.range(0.5, 1.15), w = rng.range(0.34, 0.5), dd = rng.range(0.34, 0.6), ox = rng.range(-0.12, 0.12), oz = rng.range(-0.1, 0.1);
      var b = new THREE.BoxGeometry(0.94, 0.1, 0.94); b.translate(p[0], 0.0, p[1]); bases.push(b);
      var r = new THREE.BoxGeometry(w, hgt, dd); r.translate(p[0] + ox, hgt / 2 + 0.05, p[1] + oz); racks.push(r);
      var top = new THREE.BoxGeometry(w * 0.7, 0.05, dd * 0.7); top.translate(p[0] + ox, hgt + 0.07, p[1] + oz); racks.push(top);
      for (var l = 0; l < 4; l++) {
        var lg = new THREE.BoxGeometry(0.03, 0.035, dd * 0.6);
        lg.translate(p[0] + ox + (l % 2 ? 1 : -1) * (w / 2 + 0.012), 0.2 + ((l / 2) | 0) * hgt * 0.42, p[1] + oz);
        (l % 3 === 0 ? ledB : ledA).push(lg);
      }
    }
    if (bases.length) {
      mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(bases), MU.std('dark')));
      var rk = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(racks), MU.std('steel', { color: 0x1b2530, roughness: 0.4 })); rk.castShadow = true; rk.receiveShadow = true; mg.add(rk);
      mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(ledA), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(2) })));
      mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(ledB), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb23e).multiplyScalar(2) })));
    }
    // 公网流（障碍）：横贯战场的流量带
    if (fCells.length) {
      var zmin = 1e9, zmax = -1e9; fCells.forEach(function (c) { zmin = Math.min(zmin, c.z); zmax = Math.max(zmax, c.z); });
      var zc = this.Z((zmin + zmax) / 2), depth = (zmax - zmin + 1);
      var trough = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, depth), new THREE.MeshStandardMaterial({ color: 0x0a0a20, metalness: 0.8, roughness: 0.2, emissive: pal.layer, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 }));
      trough.position.set(0, -0.32, zc); trough.receiveShadow = true; mg.add(trough);
      [zc - depth / 2 + 0.03, zc + depth / 2 - 0.03].forEach(function (z) { var e = new THREE.Mesh(new THREE.BoxGeometry(W, 0.04, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.far).multiplyScalar(1.6) })); e.position.set(0, 0.0, z); mg.add(e); });
      this.flowN = 150; this.flowZ = [zc, depth];
      this.flow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.045, 0.09), new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.far).multiplyScalar(1.9) }), this.flowN);
      this.flow.frustumCulled = false; mg.add(this.flow);
      this.flowP = [];
      for (i = 0; i < this.flowN; i++) this.flowP.push({ x: rng.range(-W / 2, W / 2), z: zc + rng.range(-depth / 2 + 0.1, depth / 2 - 0.1), y: rng.range(-0.16, 0.12), v: rng.range(1.2, 3.6) });
      this.flowLabel = { x: 0, y: 0.3, z: zc };
    } else this.flow = null;
    // 气隙（障碍）：下沉禁区 + 隔离围栏
    if (gCells.length) {
      var x0 = 1e9, x1 = -1e9, gz0 = 1e9, gz1 = -1e9; gCells.forEach(function (c) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); gz0 = Math.min(gz0, c.z); gz1 = Math.max(gz1, c.z); });
      var gw = x1 - x0 + 1, gd = gz1 - gz0 + 1, gcx = this.X((x0 + x1) / 2), gcz = this.Z((gz0 + gz1) / 2);
      var pit = new THREE.Mesh(new THREE.BoxGeometry(gw - 0.1, 0.1, gd - 0.1), new THREE.MeshStandardMaterial({ color: 0x050403, metalness: 0.9, roughness: 0.25, emissive: 0x401a08, emissiveIntensity: 0.6 }));
      pit.position.set(gcx, -0.5, gcz); mg.add(pit);
      var fence = [], col = new THREE.Color(0xff7a3e).multiplyScalar(1.7), fmat = new THREE.MeshBasicMaterial({ color: col });
      for (var fx = 0; fx < gw; fx += 0.5) { [-1, 1].forEach(function (s) { var gg = new THREE.BoxGeometry(0.26, 0.03, 0.04); gg.translate(gcx - gw / 2 + fx + 0.25, 0.02, gcz + s * (gd / 2 - 0.04)); fence.push(gg); }); }
      for (var fz = 0; fz < gd; fz += 0.5) { [-1, 1].forEach(function (s) { var gg2 = new THREE.BoxGeometry(0.04, 0.03, 0.26); gg2.translate(gcx + s * (gw / 2 - 0.04), 0.02, gcz - gd / 2 + fz + 0.25); fence.push(gg2); }); }
      mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(fence), fmat));
      var posts = [];
      [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]].forEach(function (q) { var pg = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6); pg.translate(gcx + q[0] * (gw / 2 - 0.05), 0.3, gcz + q[1] * (gd / 2 - 0.05)); posts.push(pg); });
      mg.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(posts), fmat));
      this.gapLabel = { x: gcx, y: 0.1, z: gcz };
      this.gapShimmer = new THREE.Mesh(new THREE.PlaneGeometry(gw - 0.2, gd - 0.2), new THREE.MeshBasicMaterial({ color: 0xff7a3e, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.gapShimmer.rotation.x = -Math.PI / 2; this.gapShimmer.position.set(gcx, -0.42, gcz); mg.add(this.gapShimmer);
    }
    // 交换节点
    this.nviews = {};
    for (i = 0; i < grid.nodes.length; i++) this._buildNode(grid.nodes[i]);
    // 入口与出口
    this.ports = [];
    for (i = 0; i < grid.entries.length; i++) this._buildEntry(grid.entries[i], sim);
    for (i = 0; i < grid.exits.length; i++) this._buildExit(grid.exits[i]);
    this._initRoutes();
    this.rig.bounds = { x: W / 2, z: H / 2 };
    this.rig.def.target.set(0, 0, 0.35); this.rig.def.yaw = -0.3; this.rig.def.pitch = 0.93;
    this.rig.reset(true);
    this.fit(true);
  };
  World.prototype.clear = function () {
    var self = this;
    ['mapGroup', 'env'].forEach(function (k) { if (self[k]) { self.scene.remove(self[k]); self[k].traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); self[k] = null; } });
    var rm = function (o) { if (o && o.model) self.scene.remove(o.model.root); };
    for (var k1 in this.tviews) rm(this.tviews[k1]);
    for (var k2 in this.eviews) rm(this.eviews[k2]);
    for (var k3 in this.isoViews) this.scene.remove(this.isoViews[k3].root);
    for (var k4 in this.hviews) this.scene.remove(this.hviews[k4].g);
    this.dying = [];
    this.tviews = {}; this.eviews = {}; this.nviews = {}; this.hviews = {}; this.isoViews = {};
    this.ribbons = {}; this.previews = {}; this.ghosts = {}; this.ports = [];
    this.fx.clear(); this.labels.clear();
    for (var fi = 0; fi < this.floats.length; fi++) this.floats[fi].el.remove();
    this.floats = [];
    this.sel = null; this.hover = -1; this.exitFeeds = {}; this.setGhost(null); this.setPreview(null);
    this.dying = [];
    if (this.flow) { this.flow = null; }
    this.gapLabel = null; this.flowLabel = null; this.gapShimmer = null;
  };
  World.prototype.fit = function (snap) {
    if (!this.sim) return;
    var grid = this.sim.grid, w = this.w, h = this.h, ins = this.insets, pad = 30;
    var hw = grid.W / 2, hh = grid.H / 2;
    var pts = [[-hw, 0, -hh], [hw, 0, -hh], [-hw, 0, hh], [hw, 0, hh], [-hw, 1.3, -hh], [hw, 1.3, -hh], [0, 1.1, hh]];
    var rig = this.rig, keep = { target: rig.cur.target.clone(), yaw: rig.cur.yaw, pitch: rig.cur.pitch, dist: rig.cur.dist };
    var yaw = -0.3, pitch = 0.93, tgt = new THREE.Vector3(0, 0, 0.35), self = this;
    function bounds(dist) {
      rig.cur.target.copy(tgt); rig.cur.yaw = yaw; rig.cur.pitch = pitch; rig.cur.dist = dist; rig.apply();
      var b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
      for (var i = 0; i < pts.length; i++) { var p = self.project(pts[i][0], pts[i][1], pts[i][2]); b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y); }
      return b;
    }
    var lo, hi, mid, it, bb, cx = ins.left + (w - ins.left - ins.right) / 2, cy = ins.top + (h - ins.top - ins.bottom) / 2;
    for (var iter = 0; iter < 5; iter++) {
      lo = 5; hi = 90;
      for (it = 0; it < 18; it++) {
        mid = (lo + hi) / 2; bb = bounds(mid);
        if (bb.x0 >= ins.left + pad && bb.x1 <= w - ins.right - pad && bb.y0 >= ins.top + pad && bb.y1 <= h - ins.bottom - pad) hi = mid; else lo = mid;
      }
      bb = bounds(hi);
      var dx = (bb.x0 + bb.x1) / 2 - cx, dy = (bb.y0 + bb.y1) / 2 - cy;
      var s = 2 * hi * Math.tan(this.camera.fov * Math.PI / 360) / h, sp = Math.sin(pitch);
      tgt.x += Math.cos(yaw) * dx * s + Math.sin(yaw) * dy * s / sp;
      tgt.z += -Math.sin(yaw) * dx * s + Math.cos(yaw) * dy * s / sp;
    }
    rig.def.target.copy(tgt); rig.def.yaw = yaw; rig.def.pitch = pitch; rig.def.dist = hi;
    // snap=false 时只更新“默认视角”，不打断玩家（或演示）当前的镜头
    if (snap) { rig.reset(true); } else { rig.cur.target.copy(keep.target); rig.cur.yaw = keep.yaw; rig.cur.pitch = keep.pitch; rig.cur.dist = keep.dist; rig.apply(); }
  };

  World.prototype._buildNode = function (nd) {
    var grp = new THREE.Group(); grp.position.set(this.X(nd.x), 0, this.Z(nd.z)); this.mapGroup.add(grp);
    var base = MU.M(MU.cylG(0.47, 0.5, NODE_Y, 8), MU.std('steel'), 0, NODE_Y / 2, 0, grp); base.receiveShadow = true;
    MU.M(MU.cylG(0.3, 0.3, 0.03, 6), MU.std('steelLight'), 0, NODE_Y + 0.012, 0, grp);
    var ringMat = new THREE.MeshBasicMaterial({ color: 0x7dffb0 });
    var ring = MU.M(MU.torG(0.4, 0.028, 6, 28), ringMat, 0, NODE_Y + 0.02, 0, grp, false); ring.rotation.x = Math.PI / 2;
    var ports = [];
    var nb = this.sim.grid.nb[nd.idx], cells = this.sim.grid.cells;
    for (var k = 0; k < nb.length; k++) {
      var dx = cells[nb[k]].x - nd.x, dz = cells[nb[k]].z - nd.z;
      var pm = MU.M(MU.boxG(dx ? 0.1 : 0.26, 0.035, dx ? 0.26 : 0.1), ringMat, dx * 0.43, NODE_Y + 0.012, dz * 0.43, grp, false);
      ports.push(pm);
    }
    var bm = MU.ownGlass(0xffa53e, 0.0, 1.5); bm.map = MU.getScanTex(); bm.alphaMap = MU.getScanTex();
    var barrier = MU.M(new THREE.CylinderGeometry(0.47, 0.47, 0.95, 24, 1, true), bm, 0, NODE_Y + 0.47, 0, grp, false); barrier.visible = false; barrier.renderOrder = 30;
    var dome = MU.M(MU.sphG(0.47, 16, 8, Math.PI / 2), MU.ownGlass(0xffa53e, 0.0, 1.2), 0, NODE_Y + 0.95, 0, grp, false); dome.visible = false;
    var warn = MU.M(MU.torG(0.55, 0.03, 6, 32), MU.ownGlass(0xff3030, 0.0, 2.2), 0, NODE_Y + 0.06, 0, grp, false); warn.rotation.x = Math.PI / 2;
    var v = { node: nd, g: grp, ring: ring, ringMat: ringMat, barrier: barrier, bm: bm, dome: dome, warn: warn, k: 0, warnT: 0, ports: ports };
    this.nviews[nd.id] = v;
  };
  World.prototype._buildEntry = function (en, sim) {
    var grp = new THREE.Group(); grp.position.set(this.X(en.x), 0, this.Z(en.z)); this.mapGroup.add(grp);
    var col = ENTRY_COL[en.id], rt = sim.routes[en.id], nxt = rt && rt.cells.length > 1 ? sim.grid.cells[rt.cells[1]] : null;
    var dx = nxt ? nxt.x - en.x : 0, dz = nxt ? nxt.z - en.z : 1;
    var yaw = new THREE.Group(); yaw.rotation.y = Math.atan2(-dz, dx); grp.add(yaw);
    var gl = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.9) });
    [-1, 1].forEach(function (s) { MU.M(MU.boxG(0.16, 1.05, 0.16), MU.std('steel'), 0, 0.52, s * 0.43, yaw); MU.M(MU.boxG(0.04, 0.9, 0.04), gl, 0.09, 0.52, s * 0.43, yaw, false); });
    var arch = MU.M(MU.torG(0.43, 0.045, 6, 18, Math.PI), gl, 0, 1.05, 0, yaw, false); arch.rotation.y = Math.PI / 2;
    var disc = MU.M(new THREE.CircleGeometry(0.4, 28), MU.ownGlass(col, 0.3, 1.4), 0, 0.55, 0, yaw, false); disc.rotation.y = Math.PI / 2;
    var spin = new THREE.Group(); spin.position.set(0, 0.55, 0); yaw.add(spin);
    for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2; MU.M(MU.boxG(0.03, 0.1, 0.05), gl, 0, Math.sin(a) * 0.3, Math.cos(a) * 0.3, spin, false); }
    this.ports.push({ kind: 'entry', ref: en, g: grp, spin: spin, disc: disc, x: this.X(en.x), z: this.Z(en.z), col: col });
  };
  World.prototype._buildExit = function (ex) {
    var grp = new THREE.Group(); grp.position.set(this.X(ex.x), 0, this.Z(ex.z)); this.mapGroup.add(grp);
    var col = EXIT_COL[ex.id] || 0x7dffb0;
    MU.M(MU.cylG(0.47, 0.5, 0.1, 8), MU.std('steel'), 0, 0.05, 0, grp);
    for (var i = 0; i < 3; i++) { var a = i / 3 * Math.PI * 2; MU.M(MU.boxG(0.09, 0.62, 0.09), MU.std('steelLight'), Math.cos(a) * 0.38, 0.36, Math.sin(a) * 0.38, grp); }
    var cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2) });
    var crystal = MU.M(MU.octG(0.24), cm, 0, 0.82, 0, grp, false); crystal.scale.set(0.8, 1.5, 0.8);
    var r1 = MU.M(MU.torG(0.4, 0.014, 6, 28), cm, 0, 0.82, 0, grp, false), r2 = MU.M(MU.torG(0.46, 0.014, 6, 28), cm, 0, 0.82, 0, grp, false);
    var halo = MU.M(MU.torG(0.5, 0.03, 6, 32), cm, 0, 0.11, 0, grp, false); halo.rotation.x = Math.PI / 2;
    this.ports.push({ kind: 'exit', ref: ex, g: grp, crystal: crystal, r1: r1, r2: r2, cm: cm, col: col, x: this.X(ex.x), z: this.Z(ex.z), flash: 0 });
  };

  /* ───────────── 路线丝带 ───────────── */
  World.prototype.ribbonGeometry = function (cells, off, y, w) {
    var grid = this.sim.grid, n = cells.length, pos = [], uv = [], idx = [], P = [], i, len = 0;
    for (i = 0; i < n; i++) { var c = grid.cells[cells[i]]; P.push([this.X(c.x), this.Z(c.z)]); }
    for (i = 0; i < n; i++) {
      var tx = 0, tz = 0;
      if (i > 0) { var ax = P[i][0] - P[i - 1][0], az = P[i][1] - P[i - 1][1], al = Math.hypot(ax, az) || 1; tx += ax / al; tz += az / al; }
      if (i < n - 1) { var bx = P[i + 1][0] - P[i][0], bz = P[i + 1][1] - P[i][1], bl = Math.hypot(bx, bz) || 1; tx += bx / bl; tz += bz / bl; }
      var tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (i > 0) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      var px = -tz, pz = tx;
      pos.push(P[i][0] + px * (off + w / 2), y, P[i][1] + pz * (off + w / 2), P[i][0] + px * (off - w / 2), y, P[i][1] + pz * (off - w / 2));
      uv.push(len, 0, len, 1);
      if (i < n - 1) { var b0 = i * 2; idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  };
  World.prototype.ribbonMat = function (color, preview) {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uFlash: { value: 0 }, uPreview: { value: preview ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; uniform vec3 uColor; uniform float uAlpha; uniform float uFlash; uniform float uPreview; varying vec2 vUv;\n' +
        'void main(){ float x = vUv.x; float edge = 1.0 - abs(vUv.y - 0.5) * 2.0; float a;\n' +
        ' if (uPreview > 0.5) { float d = fract(x * 2.0 - uTime * 2.4); a = smoothstep(0.0, 0.08, d) * (1.0 - smoothstep(0.56, 0.64, d)); a = 0.35 + 0.65 * a; }\n' +
        ' else { float d = fract(x * 1.5 - uTime * 0.85); a = smoothstep(0.0, 0.1, d) * (1.0 - smoothstep(0.42, 0.52, d)); a = 0.3 + 0.7 * a; }\n' +
        ' a *= smoothstep(0.0, 0.4, edge); vec3 col = uColor * (1.25 + uFlash * 2.6); col = mix(col, vec3(1.0), uFlash * 0.35 + uPreview * 0.3);\n' +
        ' gl_FragColor = vec4(col * a * uAlpha, a * uAlpha); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
    });
  };
  World.prototype._initRoutes = function () {
    var ids = Object.keys(this.sim.routes), n = ids.length, self = this;
    ids.forEach(function (id, i) {
      var off = (i - (n - 1) / 2) * 0.17;
      var mat = self.ribbonMat(ENTRY_COL[id], false);
      var mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.renderOrder = 20; self.mapGroup.add(mesh);
      self.ribbons[id] = { mesh: mesh, mat: mat, off: off, cells: null, flash: 0 };
      var pm = self.ribbonMat(ENTRY_COL[id], true);
      var pmesh = new THREE.Mesh(new THREE.BufferGeometry(), pm); pmesh.frustumCulled = false; pmesh.renderOrder = 22; pmesh.visible = false; self.mapGroup.add(pmesh);
      self.previews[id] = { mesh: pmesh, mat: pm, off: off };
    });
  };
  World.prototype.syncRoutes = function () {
    var sim = this.sim, self = this;
    Object.keys(sim.routes).forEach(function (id) {
      var r = sim.routes[id], rb = self.ribbons[id];
      if (!rb) return;
      if (rb.cells && rb.cells.length === r.cells.length) { var same = true; for (var i = 0; i < r.cells.length; i++) if (rb.cells[i] !== r.cells[i]) { same = false; break; } if (same) return; }
      rb.cells = r.cells.slice();
      rb.mesh.geometry.dispose(); rb.mesh.geometry = self.ribbonGeometry(r.cells, rb.off, 0.035, 0.12);
    });
  };
  /* 预览：routes 为 sim.diffRoutes 的结果；只画发生变化的入口 */
  World.prototype.setPreview = function (routes) {
    var self = this;
    Object.keys(this.previews).forEach(function (id) {
      var p = this.previews[id];
      if (!routes || !routes[id] || !routes[id].changed) { p.mesh.visible = false; return; }
      p.mesh.geometry.dispose(); p.mesh.geometry = this.ribbonGeometry(routes[id].cells, p.off, 0.05, 0.15); p.mesh.visible = true;
    }, this);
    this.previewRoutes = routes;
    if (this.sim) this._updateRouteLabels();
  };
  World.prototype.flashRoutes = function (changed, cause) {
    var sim = this.sim, self = this;
    changed.forEach(function (id) {
      var rb = self.ribbons[id]; if (!rb) return;
      rb.flash = 1;
      var old = sim.routes[id].prev, r = sim.routes[id];
      if (old && cause !== 'init') {
        var g = self.ghosts[id];
        if (!g) { var m = self.ribbonMat(0x8a97a5, false); var mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); mesh.frustumCulled = false; mesh.renderOrder = 19; self.mapGroup.add(mesh); g = self.ghosts[id] = { mesh: mesh, mat: m, t: 0 }; }
        g.mesh.geometry.dispose(); g.mesh.geometry = self.ribbonGeometry(old, rb.off, 0.03, 0.07); g.mesh.visible = true; g.t = 3.2; g.mat.uniforms.uAlpha.value = 0.7;
        // 分岔点
        var k = 0; while (k < old.length && k < r.cells.length && old[k] === r.cells[k]) k++;
        var c = sim.grid.cells[r.cells[Math.min(k, r.cells.length - 1)]];
        self.floatText(self.X(c.x), 0.7, self.Z(c.z), id + ' 改道' + (cause === 'hazard' ? '' : ''), 'rt-' + id, 3.4);
      }
    });
    this._updateRouteLabels();
  };
  World.prototype._updateRouteLabels = function () {
    var sim = this.sim, self = this;
    sim.grid.exits.forEach(function (ex) {
      var ids = Object.keys(sim.routes).filter(function (id) { return sim.routes[id].exit === ex.id; });
      self.exitFeeds = self.exitFeeds || {}; self.exitFeeds[ex.id] = ids;
    });
  };

  /* ───────────── 叠加指示：选中、范围、悬停、幽灵、合法格、血条 ───────────── */
  World.prototype._initOverlays = function () {
    var s = this.scene, o = this.ov = {};
    o.selRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.02, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff })); o.selRing.rotation.x = Math.PI / 2; o.selRing.visible = false; o.selRing.renderOrder = 60; s.add(o.selRing);
    o.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 56), new THREE.MeshBasicMaterial({ color: 0x58e6ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); o.disc.rotation.x = -Math.PI / 2; o.disc.visible = false; o.disc.renderOrder = 25; s.add(o.disc);
    o.discEdge = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 64), new THREE.MeshBasicMaterial({ color: 0x58e6ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); o.discEdge.rotation.x = -Math.PI / 2; o.discEdge.visible = false; o.discEdge.renderOrder = 26; s.add(o.discEdge);
    o.sector = new THREE.Mesh(new THREE.CircleGeometry(1, 40, -1.22, 2.44), new THREE.MeshBasicMaterial({ color: 0x58e6ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); o.sector.rotation.x = -Math.PI / 2; o.sector.visible = false; o.sector.renderOrder = 25; s.add(o.sector);
    o.sectorEdge = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 40, 1, -1.22, 2.44), new THREE.MeshBasicMaterial({ color: 0x58e6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); o.sectorEdge.rotation.x = -Math.PI / 2; o.sectorEdge.visible = false; o.sectorEdge.renderOrder = 26; s.add(o.sectorEdge);
    var fr = [];
    [[0, 0.47, 1.0, 0.05], [0, -0.47, 1.0, 0.05], [0.47, 0, 0.05, 1.0], [-0.47, 0, 0.05, 1.0]].forEach(function (f) { var gg = new THREE.BoxGeometry(f[2], 0.025, f[3]); gg.translate(f[0], 0, f[1]); fr.push(gg); });
    o.hover = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(fr), new THREE.MeshBasicMaterial({ color: 0xffffff })); o.hover.visible = false; o.hover.renderOrder = 61; s.add(o.hover);
    o.valid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0x5dff9c, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), 120); o.valid.count = 0; o.valid.frustumCulled = false; o.valid.renderOrder = 24; s.add(o.valid);
    o.validBad = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), 60); o.validBad.count = 0; o.validBad.frustumCulled = false; o.validBad.renderOrder = 24; s.add(o.validBad);
    o.ghost = null; o.ghostType = null;
    // 血条
    var base = new THREE.PlaneGeometry(1, 1), bg = new THREE.InstancedBufferGeometry();
    bg.index = base.index; bg.setAttribute('position', base.attributes.position); bg.setAttribute('uv', base.attributes.uv);
    o.bPos = new Float32Array(MAXBAR * 3); o.bSize = new Float32Array(MAXBAR * 2); o.bData = new Float32Array(MAXBAR * 4); o.bFlag = new Float32Array(MAXBAR);
    bg.setAttribute('iPos', new THREE.InstancedBufferAttribute(o.bPos, 3)); bg.setAttribute('iSize', new THREE.InstancedBufferAttribute(o.bSize, 2));
    bg.setAttribute('iData', new THREE.InstancedBufferAttribute(o.bData, 4)); bg.setAttribute('iFlag', new THREE.InstancedBufferAttribute(o.bFlag, 1));
    bg.instanceCount = 0;
    var bm = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec3 iPos; attribute vec2 iSize; attribute vec4 iData; attribute float iFlag; varying vec2 vUv; varying float vFrac; varying vec3 vColor; varying float vFlag;\n' +
        'void main(){ vUv = uv; vFrac = iData.x; vColor = iData.yzw; vFlag = iFlag; vec4 mv = modelViewMatrix * vec4(iPos, 1.0); mv.xy += position.xy * iSize; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vUv; varying float vFrac; varying vec3 vColor; varying float vFlag;\n' +
        'void main(){ vec2 p = vUv; float bx = 0.045; float by = 0.16; bool border = p.x < bx || p.x > 1.0 - bx || p.y < by || p.y > 1.0 - by;\n' +
        ' vec3 col = vec3(0.01, 0.015, 0.02); float a = 0.82;\n' +
        ' if (!border) { float f = (p.x - bx) / (1.0 - 2.0 * bx); col = f < vFrac ? vColor : vec3(0.06, 0.07, 0.08); a = 0.92; }\n' +
        ' else if (vFlag > 0.5 && vFlag < 1.5) { col = vec3(0.55, 0.9, 1.0); a = 1.0; }\n' +
        ' else if (vFlag > 1.5) { col = vec3(1.0, 0.75, 0.2); a = 1.0; }\n' +
        ' gl_FragColor = vec4(col, a); }',
      transparent: true, depthTest: false, depthWrite: false
    });
    o.bars = new THREE.Mesh(bg, bm); o.bars.frustumCulled = false; o.bars.renderOrder = 900; s.add(o.bars); o.bn = 0;
  };
  World.prototype.bar = function (x, y, z, w, h, frac, r, gg, b, flag) {
    var n = this.ov.bn; if (n >= MAXBAR) return;
    this.ov.bPos[n * 3] = x; this.ov.bPos[n * 3 + 1] = y; this.ov.bPos[n * 3 + 2] = z;
    this.ov.bSize[n * 2] = w; this.ov.bSize[n * 2 + 1] = h;
    this.ov.bData[n * 4] = TD.clamp(frac, 0, 1); this.ov.bData[n * 4 + 1] = r; this.ov.bData[n * 4 + 2] = gg; this.ov.bData[n * 4 + 3] = b;
    this.ov.bFlag[n] = flag || 0;
    this.ov.bn = n + 1;
  };
  World.prototype.setHover = function (idx, ok) {
    this.hover = idx;
    var h = this.ov.hover;
    if (idx == null || idx < 0 || !this.sim) { h.visible = false; return; }
    this.cellPos(idx, h.position); h.position.y += 0.03; h.visible = true;
    h.material.color.set(ok == null ? 0xffffff : (ok ? 0x5dff9c : 0xff4a4a));
  };
  World.prototype.setValidCells = function (good, bad) {
    var o = this.ov, d = this._dummy, i, k = 0;
    good = good || []; bad = bad || [];
    for (i = 0; i < good.length && k < 120; i++) { this.cellPos(good[i], d.position); d.position.y += 0.03; d.rotation.set(-Math.PI / 2, 0, 0); d.updateMatrix(); o.valid.setMatrixAt(k++, d.matrix); }
    o.valid.count = k; o.valid.instanceMatrix.needsUpdate = true; k = 0;
    for (i = 0; i < bad.length && k < 60; i++) { this.cellPos(bad[i], d.position); d.position.y += 0.03; d.rotation.set(-Math.PI / 2, 0, 0); d.updateMatrix(); o.validBad.setMatrixAt(k++, d.matrix); }
    o.validBad.count = k; o.validBad.instanceMatrix.needsUpdate = true;
  };
  World.prototype.setGhost = function (type, idx, facing) {
    var o = this.ov;
    if (!type) { if (o.ghost) o.ghost.visible = false; o.ghostType = null; this.setRange(null); return; }
    if (o.ghostType !== type) {
      if (o.ghost) this.scene.remove(o.ghost);
      var v = Models.tower(type, 1, null);
      v.root.traverse(function (m) { if (m.isMesh && m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = Math.min(m.material.opacity, 0.6); m.material.depthWrite = false; m.castShadow = false; } });
      o.ghost = v.root; o.ghostType = type; this.scene.add(o.ghost);
    }
    o.ghost.visible = true;
    if (idx != null && idx >= 0 && this.sim) {
      var c = this.sim.grid.cells[idx];
      this.cellPos(idx, o.ghost.position);
      if (type === 'firewall' && c.type === 'link') o.ghost.rotation.y = this._roadYaw(c);
      else o.ghost.rotation.y = 0;
      this.setRange({ type: type, x: c.x, z: c.z, idx: idx, facing: facing });
    }
  };
  World.prototype._roadYaw = function (c) {
    var g = this.sim.grid, ns = (g.inb(c.x, c.z + 1) && g.walk[g.idx(c.x, c.z + 1)]) || (g.inb(c.x, c.z - 1) && g.walk[g.idx(c.x, c.z - 1)]);
    return ns ? 0 : Math.PI / 2;
  };
  /* 范围指示：{type,x,z,idx,facing} 或 {r, sector, facing, color} */
  World.prototype.setRange = function (r) {
    var o = this.ov;
    o.disc.visible = o.discEdge.visible = o.sector.visible = o.sectorEdge.visible = false;
    if (!r || !this.sim) return;
    var x = this.X(r.x), z = this.Z(r.z), y = r.idx != null ? this.cellY(r.idx) + 0.04 : 0.06;
    var st = TD.TOWERS[r.type] ? this.sim.towerStats(r.type, 1, null) : null;
    var range = r.r != null ? r.r : (st && (st.range || st.taunt)) || 0;
    var sector = r.sector != null ? r.sector : (r.type === 'interceptor');
    var col = r.color != null ? r.color : (TD.TOWERS[r.type] ? new THREE.Color(TD.TOWERS[r.type].color) : new THREE.Color(0x58e6ff));
    if (sector) {
      var half = ((st && st.half) || 70) * Math.PI / 180;
      var sc = range / Math.cos(0) ;
      o.sector.visible = o.sectorEdge.visible = true;
      o.sector.position.set(x, y, z); o.sectorEdge.position.set(x, y + 0.005, z);
      o.sector.rotation.z = -(r.facing || 0); o.sectorEdge.rotation.z = -(r.facing || 0);
      o.sector.scale.setScalar(range); o.sectorEdge.scale.setScalar(range);
      o.sector.material.color.copy(col); o.sectorEdge.material.color.copy(col);
    } else if (range > 0) {
      o.disc.visible = o.discEdge.visible = true;
      o.disc.position.set(x, y, z); o.discEdge.position.set(x, y + 0.005, z);
      o.disc.scale.setScalar(range); o.discEdge.scale.setScalar(range);
      o.disc.material.color.copy(col); o.discEdge.material.color.copy(col);
    }
  };
  World.prototype.setSelection = function (sel) { this.sel = sel; if (!sel) this.setRange(null); };
  World.prototype.showReject = function (sealed) {
    for (var i = 0; i < sealed.length; i++) {
      var s = sealed[i], x = this.X(s.x), z = this.Z(s.z);
      this.fx.ring(x, 0.1, z, { color: 0xff3030, r0: 0.2, r1: 1.1, life: 0.9, opacity: 1.4 });
      this.fx.burst(x, 0.3, z, { n: 14, color: 0xff4040, speed: 1.6, life: 0.6, size: 0.12 });
      this.floatText(x, 0.9, z, '✕ 无路可走', 'reject', 2.4);
    }
  };
  World.prototype.floatText = function (x, y, z, text, cls, life) {
    var el = document.createElement('div'); el.className = 'float ' + (cls || ''); el.textContent = text;
    this.labelEl.appendChild(el);
    this.floats.push({ el: el, x: x, y: y, z: z, t: 0, life: life || 1.2 });
  };

  /* ───────────── 单位视图 ───────────── */
  World.prototype.towerPos = function (T, out) {
    var c = this.sim.grid.cells[T.cell];
    return out.set(this.X(c.x), this.cellY(T.cell), this.Z(c.z));
  };
  World.prototype.sync = function (dt) {
    var sim = this.sim, self = this, i, T, e, v, p = this._v3 || (this._v3 = new THREE.Vector3());
    if (!sim) return;
    this.ov.bn = 0;
    // 塔
    for (i = 0; i < sim.towers.length; i++) {
      T = sim.towers[i]; v = this.tviews[T.id];
      if (!v || v.level !== T.level || v.branch !== T.branch) {
        if (v) this.scene.remove(v.model.root);
        var m = Models.tower(T.type, T.level, T.branch);
        m.level = T.level; m.branch = T.branch; m.born = 0;
        this.scene.add(m.root);
        var c = sim.grid.cells[T.cell];
        if (T.type === 'firewall' && c.type === 'link') m.root.rotation.y = this._roadYaw(c);
        v = this.tviews[T.id] = { model: m, T: T, enc: null, sh: null, jam: 0 };
        // 状态特效
        var em = MU.ownGlass(0xff3b5a, 0.85, 2.0);
        v.enc = new THREE.Group();
        for (var k = 0; k < 2; k++) { var r = new THREE.Mesh(MU.torG(0.42 + k * 0.06, 0.016, 6, 30), em); r.rotation.x = Math.PI / 2; v.enc.add(r); }
        var lk = new THREE.Mesh(MU.boxG(0.14, 0.12, 0.06), em); lk.position.y = 0.95; v.enc.add(lk);
        var lk2 = new THREE.Mesh(MU.torG(0.05, 0.016, 6, 12, Math.PI), em); lk2.position.y = 1.01; v.enc.add(lk2);
        v.enc.visible = false; m.root.add(v.enc);
        v.sh = new THREE.Mesh(MU.icoG(0.62, 1), MU.ownGlass(0x7fe8ff, 0.22, 1.5)); v.sh.position.y = 0.4; v.sh.visible = false; m.root.add(v.sh);
      }
      this.towerPos(T, v.model.root.position);
      v.born = Math.min(1, (v.born || 0) + dt * 3.5);
      var b = 1 - Math.pow(1 - v.born, 3);
      v.model.root.scale.setScalar(0.3 + 0.7 * b);
      var lured = false;
      for (var q = 0; q < sim.enemies.length; q++) if (sim.enemies[q].lure === T) { lured = true; break; }
      v.model.update(dt, { atk: sim.time - T.atkT, hit: sim.time - T.hitT, facing: T.facing, aim: T.aim, hasTarget: !!T.target, luring: lured || T.blocked.length > 0 });
      v.enc.visible = T.encT > 0;
      if (v.enc.visible) { v.enc.rotation.y += dt * 2.2; v.enc.children[0].rotation.z += dt * 1.5; v.enc.children[1].rotation.z -= dt * 2; }
      v.sh.visible = T.shield > 0;
      if (v.sh.visible) { v.sh.rotation.y += dt * 0.8; v.sh.material.opacity = 0.16 + 0.1 * Math.sin(this.time * 5); }
      if (T.jamT > 0 && Math.random() < dt * 8) this.fx.burst(p.x, p.y + 0.6, p.z, { n: 2, color: 0xb98cff, speed: 0.8, life: 0.3, size: 0.09, gravity: 0 });
      var hp = T.hp / T.maxHp, hy = p.y + (v.model.height || 0.7) + 0.16;
      var col = hp > 0.5 ? [0.25, 0.95, 0.5] : (hp > 0.25 ? [1.0, 0.75, 0.2] : [1.0, 0.25, 0.25]);
      this.bar(p.x, hy, p.z, 0.62, 0.085, hp, col[0], col[1], col[2], T.shield > 0 ? 1 : 0);
    }
    for (var id in this.tviews) { var tv = this.tviews[id]; if (tv.T.dead && !tv.dying) { tv.dying = 0.5; tv.dieT = 0; this.dying.push({ kind: 'tower', v: tv }); } }
    // 应急隔离器
    for (i = 0; i < sim.nodes.length; i++) {
      var nd = sim.nodes[i], iso = nd.isolator;
      if (iso) {
        var iv = this.isoViews[nd.id];
        if (!iv) { iv = this.isoViews[nd.id] = Models.isolator(); this.scene.add(iv.root); iv.root.position.set(this.X(nd.x), NODE_Y, this.Z(nd.z)); }
        iv.update(dt);
        this.bar(this.X(nd.x), 0.95, this.Z(nd.z), 0.5, 0.07, iso.hp / iso.maxHp, 1.0, 0.55, 0.3, 0);
      } else if (this.isoViews[nd.id]) { this.scene.remove(this.isoViews[nd.id].root); delete this.isoViews[nd.id]; }
    }
    // 敌人
    for (i = 0; i < sim.enemies.length; i++) {
      e = sim.enemies[i]; v = this.eviews[e.id];
      if (!v) {
        var em2 = Models.enemy(e.type);
        em2.root.position.set(this.X(e.x), e.flying ? FLY_Y : 0, this.Z(e.z));
        this.scene.add(em2.root);
        var sm = MU.ownGlass(0x7fe8ff, 0.3, 1.5);
        var sh = new THREE.Mesh(MU.icoG(e.boss ? 1.0 : 0.3, 1), sm); sh.position.y = e.boss ? 0.8 : 0.2; sh.visible = false; em2.root.add(sh);
        v = this.eviews[e.id] = { model: em2, e: e, sh: sh, yaw: Math.atan2(-e.dirZ, e.dirX), born: e.isCopy || e.boss ? 0 : 1, slow: null, stun: null };
        if (e.type === 'trojan') v.model.open = e.revealed ? 1 : 0;
        if (e.boss) { v.model.phase = e.phase; }
      }
      var root = v.model.root;
      root.position.x = this.X(e.x); root.position.z = this.Z(e.z);
      root.position.y = e.flying ? FLY_Y : 0;
      var want = Math.atan2(-e.dirZ, e.dirX);
      v.yaw += TD.angDiff(v.yaw, want) * Math.min(1, dt * 9);
      v.model.body.rotation.y = v.yaw;
      v.born = Math.min(1, v.born + dt * 3);
      var bs = v.born * v.born * (3 - 2 * v.born);
      root.scale.setScalar(0.2 + 0.8 * bs);
      v.model.update(dt, { atk: sim.time - e.atkT, hit: sim.time - e.hitT, moving: e.moving, revealed: e.revealed });
      if (e.boss) v.model.phase = e.phase;
      v.sh.visible = e.shield > 0;
      if (v.sh.visible) { v.sh.rotation.y += dt * 2; v.sh.material.opacity = 0.22 + 0.12 * Math.sin(this.time * 7); }
      if (e.stunT > 0) {
        if (!v.stun) { v.stun = new THREE.Group(); for (var s2 = 0; s2 < 3; s2++) { var tr = new THREE.Mesh(MU.torG(0.26, 0.014, 5, 20), MU.ownGlass(0xffc23e, 0.9, 2.0)); tr.rotation.x = Math.PI / 2; tr.position.y = 0.12 + s2 * 0.14; v.stun.add(tr); } v.model.body.add(v.stun); }
        v.stun.visible = true; v.stun.rotation.y += dt * 3;
      } else if (v.stun) v.stun.visible = false;
      if (e.slowT > 0 && !e.flying) {
        if (!v.slow) { v.slow = new THREE.Mesh(MU.torG(0.22, 0.012, 5, 20), MU.ownGlass(0x6fa8ff, 0.8, 1.8)); v.slow.rotation.x = Math.PI / 2; v.slow.position.y = 0.03; v.model.root.add(v.slow); }
        v.slow.visible = true;
      } else if (v.slow) v.slow.visible = false;
      // 血条（伪装的木马不显示）
      if (!(e.type === 'trojan' && !e.revealed)) {
        var by = (e.flying ? FLY_Y + 0.42 : (v.model.height || 0.45) + 0.12), bw = e.boss ? 1.3 : (e.block >= 3 ? 0.62 : 0.44);
        var bc = e.shield > 0 ? [0.45, 0.9, 1.0] : (e.boss ? [1.0, 0.35, 0.3] : [1.0, 0.32, 0.38]);
        this.bar(root.position.x, by, root.position.z, bw, e.boss ? 0.12 : 0.07, e.hp / e.maxHp, bc[0], bc[1], bc[2], e.shield > 0 ? 1 : 0);
        if (e.shield > 0) this.bar(root.position.x, by + 0.09, root.position.z, bw * 0.8, 0.045, e.shield / (e.maxHp * 0.6), 0.6, 0.95, 1.0, 1);
      }
    }
    for (var eid in this.eviews) { var ev = this.eviews[eid]; if (ev.e.dead && !ev.dying) { ev.dying = ev.e.cause === 'leak' ? 0.25 : 0.5; ev.dieT = 0; this.dying.push({ kind: 'enemy', v: ev }); } }
    // 退场动画
    for (i = this.dying.length - 1; i >= 0; i--) {
      var d = this.dying[i];
      d.v.dieT += dt;
      var k = Math.min(1, d.v.dieT / d.v.dying);
      if (d.kind === 'enemy') {
        if (d.v.e.cause === 'leak') { d.v.model.root.scale.setScalar(1 - k); d.v.model.root.position.y += dt * 2; }
        else { Models.shatter(d.v.model, k, d.v.e.id); if (d.v.sh) d.v.sh.visible = false; if (d.v.stun) d.v.stun.visible = false; if (d.v.slow) d.v.slow.visible = false; d.v.model.body.rotation.y += dt * 6; }
      } else {
        d.v.model.root.scale.set(1 + k * 0.3, Math.max(0.01, 1 - k), 1 + k * 0.3);
        d.v.enc.visible = false; d.v.sh.visible = false;
      }
      if (k >= 1) {
        this.scene.remove(d.v.model.root);
        if (d.kind === 'enemy') delete this.eviews[d.v.e.id]; else delete this.tviews[d.v.T.id];
        this.dying.splice(i, 1);
      }
    }
    // 节点状态
    for (i = 0; i < sim.nodes.length; i++) {
      var n = sim.nodes[i], nv = this.nviews[n.id];
      if (!nv) continue;
      nv.k += ((n.isolated ? 1 : 0) - nv.k) * Math.min(1, dt * 7);
      var warnOn = nv.warnT > 0;
      nv.barrier.visible = nv.dome.visible = nv.k > 0.02;
      nv.barrier.scale.set(1, Math.max(0.01, nv.k), 1); nv.barrier.position.y = NODE_Y + 0.475 * nv.k;
      nv.dome.scale.setScalar(Math.max(0.01, nv.k)); nv.dome.position.y = NODE_Y + 0.95 * nv.k;
      nv.bm.opacity = (0.4 + 0.12 * Math.sin(this.time * 6)) * nv.k; nv.dome.material.opacity = 0.16 * nv.k;
      var rc = n.isolated ? 0xffa53e : (n.cooldown > 0 ? 0x6b7a88 : 0x7dffb0);
      nv.ringMat.color.setHex(rc).multiplyScalar(n.cooldown > 0 && !n.isolated ? 0.9 : 1.7);
      nv.ring.rotation.z += dt * (n.isolated ? 0 : 0.8);
      nv.warnT = Math.max(0, nv.warnT - dt);
      nv.warn.visible = warnOn;
      if (warnOn) { var wk = 1 - (nv.warnT % 0.6) / 0.6; nv.warn.scale.setScalar(0.8 + wk * 1.4); nv.warn.material.opacity = (1 - wk) * 1.2; }
      if (n.isolated && Math.random() < dt * 5) this.fx.burst(this.X(n.x), NODE_Y + 0.3, this.Z(n.z), { n: 1, color: 0xffa53e, speed: 0.5, life: 0.5, size: 0.08, gravity: -0.5 });
    }
    this.syncRoutes();
    // 路线与端口动画
    for (var rid in this.ribbons) {
      var rb = this.ribbons[rid]; rb.mat.uniforms.uTime.value = this.time;
      rb.flash = Math.max(0, rb.flash - dt * 0.45); rb.mat.uniforms.uFlash.value = rb.flash;
      var pv = this.previews[rid]; if (pv) pv.mat.uniforms.uTime.value = this.time;
    }
    for (var gid in this.ghosts) { var gh = this.ghosts[gid]; gh.t -= dt; gh.mat.uniforms.uAlpha.value = Math.max(0, Math.min(0.7, gh.t * 0.4)); gh.mat.uniforms.uTime.value = this.time; if (gh.t <= 0) gh.mesh.visible = false; }
    for (i = 0; i < this.ports.length; i++) {
      var po = this.ports[i];
      if (po.kind === 'entry') { po.spin.rotation.x += dt * 2.2; po.disc.material.opacity = 0.22 + 0.1 * Math.sin(this.time * 3 + i); }
      else {
        var integ = sim.integrity / sim.maxIntegrity;
        po.crystal.rotation.y += dt * 1.2; po.crystal.position.y = 0.82 + 0.05 * Math.sin(this.time * 2 + i);
        po.r1.rotation.x += dt * 0.9; po.r1.rotation.y += dt * 0.5; po.r2.rotation.z += dt * 0.7; po.r2.rotation.x -= dt * 0.4;
        po.flash = Math.max(0, po.flash - dt * 1.5);
        po.cm.color.setHex(po.col).multiplyScalar(0.9 + integ * 1.4 + po.flash * 3);
        po.crystal.scale.set(0.8 * (0.6 + 0.4 * integ), 1.5 * (0.6 + 0.4 * integ), 0.8 * (0.6 + 0.4 * integ));
      }
    }
    this._syncHazards(dt);
    this._syncSelection(dt);
    this._syncEnv(dt);
    var o = this.ov, bg = o.bars.geometry;
    bg.instanceCount = o.bn;
    bg.attributes.iPos.needsUpdate = bg.attributes.iSize.needsUpdate = bg.attributes.iData.needsUpdate = bg.attributes.iFlag.needsUpdate = true;
    o.bars.visible = o.bn > 0;
  };

  World.prototype._syncEnv = function (dt) {
    var d = this._dummy, i, t = this.time;
    if (!this.env) return;
    for (i = 0; i < this.layerTexs.length; i++) { this.layerTexs[i].offset.x = t * 0.006 * (i + 1); this.layerTexs[i].offset.y = t * 0.004 * (i % 2 ? 1 : -1); }
    for (i = 0; i < this.lp.length; i++) {
      var p = this.lp[i]; p.x += p.v * dt; if (p.x > 75) p.x = -75; if (p.x < -75) p.x = 75;
      d.position.set(p.x, p.y, p.z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); this.lpack.setMatrixAt(i, d.matrix);
    }
    this.lpack.instanceMatrix.needsUpdate = true;
    for (i = 0; i < this.clusters.length; i++) this.clusters[i].g.rotation.y += this.clusters[i].v * dt;
    for (i = 0; i < this.st.length; i++) {
      var s = this.st[i]; s.t += s.v * dt; if (s.t > 1) s.t -= 1;
      d.position.lerpVectors(s.a, s.b, s.t); d.position.y += 1.5 + Math.sin(s.t * Math.PI) * 3;
      d.lookAt(s.b.x, s.b.y + 1.5, s.b.z); d.scale.set(1, 1, 1); d.updateMatrix(); this.streams.setMatrixAt(i, d.matrix);
    }
    this.streams.instanceMatrix.needsUpdate = true;
    this.dust.rotation.y += dt * 0.006;
    if (this.flow) {
      var hw = this.sim.grid.W / 2 + 0.5;
      for (i = 0; i < this.flowN; i++) {
        var f = this.flowP[i]; f.x += f.v * dt; if (f.x > hw) f.x = -hw;
        d.position.set(f.x, f.y + Math.sin(t * 2 + i) * 0.03, f.z); d.rotation.set(0, 0, 0); d.scale.set(0.6 + f.v * 0.5, 1, 1); d.updateMatrix(); this.flow.setMatrixAt(i, d.matrix);
      }
      this.flow.instanceMatrix.needsUpdate = true;
    }
    if (this.gapShimmer) this.gapShimmer.material.opacity = 0.04 + 0.03 * Math.sin(t * 1.3);
  };

  /* ───────────── Boss 临时地形 ───────────── */
  World.prototype._syncHazards = function (dt) {
    var sim = this.sim, self = this, seen = {};
    for (var i = 0; i < sim.hazards.length; i++) {
      var h = sim.hazards[i]; seen[h.id] = 1;
      var v = this.hviews[h.id];
      if (!v) v = this._buildHazard(h);
      v.t += dt;
      var pulseK = 0.5 + 0.5 * Math.sin(v.t * (h.active ? 5 : 11));
      if (h.kind === 'blackhole') {
        v.warn.visible = !h.active; v.core.visible = h.active;
        if (!h.active) { v.warn.scale.setScalar(0.8 + pulseK * 0.35); v.label = '路由黑洞 ' + h.warn.toFixed(1) + 's'; }
        else {
          v.core.rotation.y += dt * 4; v.core.children[0].rotation.x += dt * 7; v.core.scale.setScalar(Math.min(1, v.t * 1.2) * (1 + 0.06 * pulseK));
          if (Math.random() < dt * 30) this.fx.burst(v.x, 0.3, v.z, { n: 1, color: 0xb98cff, speed: 0.9, life: 0.5, size: 0.1, gravity: -0.3 });
          v.label = '路由黑洞';
        }
      } else if (h.kind === 'lock') {
        v.warn.visible = !h.active; v.walls.visible = h.active;
        if (!h.active) { v.warn.children.forEach(function (c) { c.material.opacity = 0.3 + pulseK * 0.7; }); v.label = '锁死预警 ' + h.warn.toFixed(1) + 's'; }
        else { v.walls.children.forEach(function (c, k) { c.material.opacity = 0.45 + 0.2 * Math.sin(v.t * 6 + k); c.position.y = 0.45 + Math.sin(v.t * 3 + k) * 0.03; }); v.label = '运维环锁死'; }
      } else if (h.kind === 'downgrade') {
        v.mat.opacity = 0.28 + 0.12 * pulseK; v.label = '旧协议 ' + Math.ceil(h.t) + 's';
      } else if (h.kind === 'flood') {
        var nv = this.nviews[h.node.id]; if (nv) nv.warnT = Math.max(nv.warnT, 0.2);
        v.warn.scale.setScalar(0.7 + pulseK * 1.2); v.warn.material.opacity = (1 - pulseK) * 1.2 + 0.2;
        v.label = '洪峰预警 ' + h.warn.toFixed(1) + 's';
      }
      v.labelY = v.labelY || 1.25;
    }
    for (var id in this.hviews) if (!seen[id]) { var hv = this.hviews[id]; this.scene.remove(hv.g); this.labels.remove('hz' + id); delete this.hviews[id]; }
  };
  World.prototype._buildHazard = function (h) {
    var g = new THREE.Group(), self = this, cells = this.sim.grid.cells, v = { g: g, t: 0, kind: h.kind, labelY: 1.25 }, c, i;
    function cellQuad(list, color, op, y) {
      var geos = [];
      list.forEach(function (ci) { var q = new THREE.PlaneGeometry(0.94, 0.94); q.rotateX(-Math.PI / 2); q.translate(self.X(cells[ci].x), y, self.Z(cells[ci].z)); geos.push(q); });
      return new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(geos), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    }
    if (h.kind === 'blackhole') {
      c = cells[h.cells[0]]; v.x = this.X(c.x); v.z = this.Z(c.z);
      v.warn = cellQuad(h.cells, 0xff4fd8, 0.6, 0.04); g.add(v.warn);
      v.core = new THREE.Group(); v.core.position.set(v.x, 0.45, v.z);
      v.core.add(new THREE.Mesh(MU.sphG(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: 0x020108 })));
      var acc = new THREE.Mesh(MU.torG(0.46, 0.035, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb98cff).multiplyScalar(2.4) })); acc.rotation.x = Math.PI / 2.3; v.core.add(acc);
      var acc2 = new THREE.Mesh(MU.torG(0.6, 0.012, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4fd8).multiplyScalar(2) })); acc2.rotation.x = Math.PI / 1.7; v.core.add(acc2);
      g.add(v.core);
    } else if (h.kind === 'lock') {
      v.warn = new THREE.Group();
      h.cells.forEach(function (ci) { v.warn.add(cellQuad([ci], 0xff3030, 0.6, 0.04)); });
      g.add(v.warn);
      v.walls = new THREE.Group();
      h.cells.forEach(function (ci, k) {
        var m = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.9, 0.92), MU.ownGlass(0xff3030, 0.5, 1.4)); m.material.map = MU.getScanTex(); m.material.alphaMap = MU.getScanTex();
        m.position.set(self.X(cells[ci].x), 0.45, self.Z(cells[ci].z)); v.walls.add(m);
      });
      g.add(v.walls);
      c = cells[h.cells[h.cells.length >> 1]]; v.x = this.X(c.x); v.z = this.Z(c.z);
    } else if (h.kind === 'downgrade') {
      v.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa53e).multiplyScalar(1.3), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
      v.mesh = cellQuad(h.cells, 0xffa53e, 0.3, 0.025); g.add(v.mesh); v.mesh.material = v.mat;
      v.x = this.X(h.cx); v.z = this.Z(h.cz); v.labelY = 0.8;
      this.fx.ring(v.x, 0.08, v.z, { color: 0xffa53e, r0: 0.2, r1: h.r, life: 0.7 });
    } else if (h.kind === 'flood') {
      v.x = this.X(h.node.x); v.z = this.Z(h.node.z);
      v.warn = new THREE.Mesh(MU.torG(0.6, 0.04, 6, 32), MU.ownGlass(0xff3030, 0.8, 2.4)); v.warn.rotation.x = Math.PI / 2; v.warn.position.set(v.x, NODE_Y + 0.1, v.z); g.add(v.warn);
      v.labelY = 1.5;
    }
    this.scene.add(g);
    this.hviews[h.id] = v;
    return v;
  };

  World.prototype._syncSelection = function (dt) {
    var o = this.ov, s = this.sel, sim = this.sim;
    o.selRing.visible = false;
    if (!s || !sim) return;
    var p = this._v3;
    if (s.type === 'tower' && s.ref && !s.ref.dead) {
      this.towerPos(s.ref, p); o.selRing.visible = true; o.selRing.position.set(p.x, p.y + 0.05, p.z); o.selRing.scale.setScalar(0.95 + 0.05 * Math.sin(this.time * 6));
      o.selRing.material.color.set(s.ref.def.color);
      this.setRange({ type: s.ref.type, x: s.ref.x, z: s.ref.z, idx: s.ref.cell, facing: s.ref.facing });
    } else if (s.type === 'enemy' && s.ref && !s.ref.dead) {
      var e = s.ref; o.selRing.visible = true; o.selRing.position.set(this.X(e.x), e.flying ? FLY_Y - 0.3 : 0.05, this.Z(e.z)); o.selRing.scale.setScalar(e.boss ? 1.6 : 0.8);
      o.selRing.material.color.set(0xff5a6e);
    } else if (s.type === 'cell' && s.idx >= 0) {
      this.cellPos(s.idx, p); o.selRing.visible = true; o.selRing.position.set(p.x, p.y + 0.05, p.z); o.selRing.scale.setScalar(0.9); o.selRing.material.color.set(0xffffff);
    }
  };

  /* ───────────── 场上标签（HTML 叠加） ───────────── */
  function Labels(el) { this.el = el; this.map = {}; }
  Labels.prototype.set = function (id, html, x, y, cls, visible) {
    var o = this.map[id];
    if (!o) { o = document.createElement('div'); this.el.appendChild(o); this.map[id] = o; o._h = null; o._c = null; }
    if (o._h !== html) { o.innerHTML = html; o._h = html; }
    if (o._c !== cls) { o.className = cls; o._c = cls; }
    if (visible) { o.style.display = ''; o.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; }
    else o.style.display = 'none';
  };
  Labels.prototype.remove = function (id) { var o = this.map[id]; if (o) { o.remove(); delete this.map[id]; } };
  Labels.prototype.clear = function () { for (var k in this.map) this.map[k].remove(); this.map = {}; };

  World.prototype._syncLabels = function (dt) {
    var sim = this.sim, L = this.labels, i, p, self = this;
    if (!sim) return;
    var showInfo = this.showLabels !== false;
    for (i = 0; i < this.ports.length; i++) {
      var po = this.ports[i];
      p = this.project(po.x, po.kind === 'entry' ? 1.5 : 1.45, po.z);
      if (po.kind === 'entry') {
        var f = sim.forecast(Math.min(sim.wave + (sim.phase === 'prep' ? 0 : 0), sim.totalWaves - 1));
        L.set('port' + po.ref.id, '<b style="color:' + ENTRY_CSS[po.ref.id] + '">入口 ' + po.ref.id + '</b> ' + po.ref.name, p.x, p.y, 'lbl lbl-entry', showInfo && !p.behind);
      } else {
        var feeds = (this.exitFeeds && this.exitFeeds[po.ref.id]) || [];
        var chips = feeds.map(function (id) { return '<i style="background:' + ENTRY_CSS[id] + '">' + id + '</i>'; }).join('');
        L.set('port' + po.ref.id, '<b style="color:#' + po.col.toString(16).padStart(6, '0') + '">出口 ' + po.ref.id + '</b> ' + po.ref.name + '<span class="feeds">' + chips + '</span>', p.x, p.y, 'lbl lbl-exit', showInfo && !p.behind);
      }
    }
    for (i = 0; i < sim.nodes.length; i++) {
      var n = sim.nodes[i];
      p = this.project(this.X(n.x), 0.0, this.Z(n.z) + 0.56);
      var st = n.isolated ? '<em class="st iso">隔离</em>' : (n.cooldown > 0 ? '<em class="st cd">直通 · ' + Math.ceil(n.cooldown) + 's 后可再隔离</em>' : '<em class="st thru">直通</em>');
      L.set('node' + n.id, '<b>' + n.name + '</b>' + st, p.x, p.y, 'lbl lbl-node' + (n.isolated ? ' is-iso' : ''), showInfo && !p.behind);
    }
    if (this.gapLabel) { p = this.project(this.gapLabel.x, this.gapLabel.y, this.gapLabel.z); L.set('gap', '气 隙 · 物 理 隔 离 区', p.x, p.y, 'lbl lbl-zone', showInfo && !p.behind); }
    if (this.flowLabel) { p = this.project(this.flowLabel.x - sim.grid.W / 2 + 1.6, this.flowLabel.y, this.flowLabel.z); L.set('flow', '公 网 流', p.x, p.y, 'lbl lbl-zone', showInfo && !p.behind); }
    for (var id in this.hviews) { var h = this.hviews[id]; p = this.project(h.x, h.labelY, h.z); L.set('hz' + id, h.label || '', p.x, p.y, 'lbl lbl-hz hz-' + h.kind, !p.behind); }
    for (i = this.floats.length - 1; i >= 0; i--) {
      var f = this.floats[i]; f.t += dt;
      var k = f.t / f.life;
      if (k >= 1) { f.el.remove(); this.floats.splice(i, 1); continue; }
      p = this.project(f.x, f.y + k * 0.5, f.z);
      f.el.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px)';
      f.el.style.opacity = k < 0.7 ? 1 : (1 - (k - 0.7) / 0.3);
    }
  };

  /* ───────────── 事件 → 特效 ───────────── */
  World.prototype.handleEvents = function (events) {
    var sim = this.sim, self = this, fx = this.fx;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i], T, e, x, z, y, k, tx, tz, ty;
      switch (ev.t) {
        case 'shot':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = this.cellY(T.cell) + 0.3;
          if (ev.kind === 'bolt' || ev.kind === 'suppress' || ev.kind === 'pierce') {
            var mz = (this.tviews[T.id] && this.tviews[T.id].model.muzzle) || 0.5;
            var ax = x + Math.cos(ev.aim) * mz, az = z + Math.sin(ev.aim) * mz;
            if (ev.kind === 'pierce') {
              var L = T.stats.range + 1.0;
              fx.beam(ax, y + 0.12, az, x + Math.cos(ev.aim) * L, y + 0.12, z + Math.sin(ev.aim) * L, { color: 0xdff8ff, width: 0.09, life: 0.28, bright: 3 });
              fx.beam(ax, y + 0.12, az, x + Math.cos(ev.aim) * L, y + 0.12, z + Math.sin(ev.aim) * L, { color: 0x58e6ff, width: 0.22, life: 0.4, bright: 1.2, opacity: 0.6 });
              ev.targets.forEach(function (t) { fx.burst(self.X(t.x), t.flying ? FLY_Y : 0.25, self.Z(t.z), { n: 8, color: 0xbff4ff, speed: 2, life: 0.35, size: 0.1 }); });
              fx.burst(ax, y + 0.12, az, { n: 6, color: 0xbff4ff, speed: 1.5, life: 0.2, size: 0.1, gravity: 0 });
            } else {
              var col = ev.kind === 'suppress' ? 0x8fa8ff : 0x58e6ff;
              ev.targets.forEach(function (t) {
                var ty2 = t.flying ? FLY_Y : 0.22;
                fx.bolt(ax, y + 0.12, az, self.X(t.x), ty2, self.Z(t.z), { color: col, speed: 22, size: 0.05, len: 0.34, trail: 1, onHit: function (hx, hy, hz) {
                  fx.burst(hx, hy, hz, { n: 7, color: col, speed: 1.8, life: 0.3, size: 0.1 });
                  if (ev.kind === 'suppress') fx.ring(hx, 0.06, hz, { color: 0x8fa8ff, r0: 0.1, r1: 0.5, life: 0.4 });
                } });
              });
              fx.burst(ax, y + 0.12, az, { n: 4, color: col, speed: 1.2, life: 0.15, size: 0.09, gravity: 0 });
            }
          } else if (ev.kind === 'firewall') {
            ev.targets.forEach(function (t) { fx.beam(x, y + 0.15, z, self.X(t.x), 0.25, self.Z(t.z), { color: 0xff9a4a, width: 0.05, life: 0.2 }); fx.burst(self.X(t.x), 0.25, self.Z(t.z), { n: 5, color: 0xff9a4a, speed: 1.4, life: 0.25, size: 0.09 }); });
          } else if (ev.kind === 'sandbox') {
            fx.ring(x, this.cellY(T.cell) + 0.06, z, { color: 0xb98cff, r0: 0.3, r1: T.stats.range, life: 0.55, opacity: 1.3 });
            fx.ring(x, this.cellY(T.cell) + 0.3, z, { color: 0xe2d0ff, r0: 0.2, r1: T.stats.range * 0.6, life: 0.35, opacity: 0.8 });
            ev.targets.forEach(function (t) { fx.burst(self.X(t.x), 0.2, self.Z(t.z), { n: 4, color: 0xb98cff, speed: 1.0, life: 0.3, size: 0.08 }); });
          }
          break;
        case 'heal':
          T = ev.tower; tx = this.X(ev.target.x); tz = this.Z(ev.target.z);
          fx.beam(this.X(T.x), this.cellY(T.cell) + 0.5, this.Z(T.z), tx, 0.35, tz, { color: 0x5dff9c, width: 0.035, life: 0.45, opacity: 0.8 });
          fx.burst(tx, 0.4, tz, { n: 4, color: 0x5dff9c, speed: 0.6, life: 0.6, size: 0.09, gravity: -0.8 });
          break;
        case 'eAtk':
          e = ev.e; tx = this.X(ev.target.x); tz = this.Z(ev.target.z); ty = (ev.target.isIsolator ? NODE_Y : this.cellY(ev.target.cell)) + 0.3;
          if (ev.kind === 'ransom') {
            fx.bolt(this.X(e.x), 0.4, this.Z(e.z), tx, ty, tz, { color: 0xff4fd8, speed: 14, size: 0.06, len: 0.3, trail: 1, onHit: function (hx, hy, hz) { fx.burst(hx, hy, hz, { n: 8, color: 0xff4fd8, speed: 1.4, life: 0.35, size: 0.1 }); } });
          } else if (ev.kind === 'strike' || ev.kind === 'slam') {
            fx.ring(tx, ty - 0.2, tz, { color: 0xff9a3c, r0: 0.15, r1: ev.kind === 'slam' ? 1.2 : 0.8, life: 0.4, opacity: 1.3 });
            fx.burst(tx, ty, tz, { n: ev.kind === 'slam' ? 22 : 14, color: 0xffb060, speed: 2.4, life: 0.45, size: 0.13 });
          } else {
            fx.burst(tx, ty, tz, { n: 6, color: 0xff6a5a, speed: 1.6, life: 0.28, size: 0.09 });
          }
          break;
        case 'towerHit':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = (T.isIsolator ? NODE_Y : this.cellY(T.cell)) + 0.5;
          if (!ev.absorbed) { if (this._dmgThrottle == null || this.time - this._dmgThrottle > 0.12) { this.floatText(x + (Math.random() - 0.5) * 0.3, y, z, '-' + Math.round(ev.dmg), 'dmg', 0.9); this._dmgThrottle = this.time; } }
          else if (Math.random() < 0.5) this.floatText(x, y, z, '护盾', 'shield', 0.7);
          break;
        case 'towerDown':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = this.cellY(T.cell) + 0.3;
          fx.burst(x, y, z, { n: 34, color: new THREE.Color(T.def.color).getHex(), speed: 3, life: 0.8, size: 0.16 });
          fx.burst(x, y, z, { n: 14, color: 0xffffff, speed: 1.5, life: 0.4, size: 0.1 });
          fx.ring(x, y - 0.2, z, { color: 0xff7a4a, r0: 0.2, r1: 1.3, life: 0.6 });
          break;
        case 'placed':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = this.cellY(T.cell);
          fx.ring(x, y + 0.05, z, { color: new THREE.Color(T.def.color).getHex(), r0: 0.2, r1: 0.9, life: 0.5 });
          fx.burst(x, y + 0.2, z, { n: 12, color: new THREE.Color(T.def.color).getHex(), speed: 1.5, life: 0.5, size: 0.1, gravity: -0.5 });
          break;
        case 'up':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = this.cellY(T.cell);
          fx.ring(x, y + 0.05, z, { color: 0xffffff, r0: 0.2, r1: 1.0, life: 0.6 });
          fx.burst(x, y + 0.3, z, { n: 24, color: new THREE.Color(T.def.color).getHex(), speed: 2, life: 0.8, size: 0.11, gravity: -1.2 });
          this.floatText(x, y + 0.9, z, T.branch ? T.def.branches[T.branch].name : 'Lv.2', 'up', 1.4);
          break;
        case 'sold':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z);
          fx.burst(x, this.cellY(T.cell) + 0.3, z, { n: 14, color: 0x9fb4c4, speed: 1.2, life: 0.5, size: 0.1 });
          this.floatText(x, this.cellY(T.cell) + 0.8, z, '+' + ev.refund + ' 算力', 'gain', 1.3);
          break;
        case 'node':
          x = this.X(ev.node.x); z = this.Z(ev.node.z);
          fx.ring(x, NODE_Y + 0.05, z, { color: ev.isolated ? 0xffa53e : 0x7dffb0, r0: 0.3, r1: 1.4, life: 0.7, opacity: 1.3 });
          fx.burst(x, 0.4, z, { n: 20, color: ev.isolated ? 0xffa53e : 0x7dffb0, speed: 2, life: 0.6, size: 0.11 });
          if (!ev.isolated) this.floatText(x, 1.0, z, '旁路直通', 'open', 1.6);
          break;
        case 'routes': this.flashRoutes(ev.changed, ev.cause); break;
        case 'intel':
          this.floatText(this.X(ev.x), 0.9, this.Z(ev.z), '+' + ev.n + ' 情报', 'intel', 1.3);
          break;
        case 'skill':
          T = ev.tower; x = this.X(T.x); z = this.Z(T.z); y = this.cellY(T.cell);
          if (ev.kind === 'trap') {
            fx.ring(x, y + 0.06, z, { color: 0xffc23e, r0: 0.3, r1: 1.9, life: 0.6, opacity: 1.4 });
            ev.targets.forEach(function (t) { fx.burst(self.X(t.x), 0.3, self.Z(t.z), { n: 8, color: 0xffc23e, speed: 0.8, life: 0.5, size: 0.1, gravity: -0.5 }); });
            this.floatText(x, y + 0.9, z, '诱捕', 'skill', 1.2);
          } else {
            fx.ring(x, y + 0.06, z, { color: 0x5dff9c, r0: 0.3, r1: T.stats.range, life: 0.8, opacity: 1.5 });
            fx.ring(x, y + 0.3, z, { color: 0xb8ffd6, r0: 0.2, r1: T.stats.range * 0.7, life: 0.5, opacity: 1 });
            ev.targets.forEach(function (t) { fx.burst(self.X(t.x), self.cellY(t.cell) + 0.4, self.Z(t.z), { n: 10, color: 0x7fe8ff, speed: 1.2, life: 0.6, size: 0.1, gravity: -0.6 }); });
            this.floatText(x, y + 1.0, z, '冗余切换', 'skill', 1.4);
          }
          break;
        case 'shield': if (ev.cleansed) this.floatText(this.X(ev.tower.x), this.cellY(ev.tower.cell) + 0.9, this.Z(ev.tower.z), '已解密', 'clean', 1.2); break;
        case 'shieldBreak':
          if (ev.tower) { fx.burst(this.X(ev.tower.x), this.cellY(ev.tower.cell) + 0.4, this.Z(ev.tower.z), { n: 18, color: 0x7fe8ff, speed: 2.2, life: 0.4, size: 0.1 }); this.floatText(this.X(ev.tower.x), 1.0, this.Z(ev.tower.z), '护盾破碎', 'dmg', 1.0); }
          else if (ev.e) fx.burst(this.X(ev.e.x), 0.25, this.Z(ev.e.z), { n: 10, color: 0x7fe8ff, speed: 1.8, life: 0.3, size: 0.08 });
          break;
        case 'encrypt': this.floatText(this.X(ev.tower.x), this.cellY(ev.tower.cell) + 0.9, this.Z(ev.tower.z), '被加密', 'enc', 1.1); break;
        case 'jam': this.floatText(this.X(ev.tower.x), this.cellY(ev.tower.cell) + 0.9, this.Z(ev.tower.z), '干扰', 'enc', 1.2); fx.burst(this.X(ev.tower.x), this.cellY(ev.tower.cell) + 0.4, this.Z(ev.tower.z), { n: 12, color: 0xb98cff, speed: 1.6, life: 0.5, size: 0.1 }); break;
        case 'boom':
          x = this.X(ev.x); z = this.Z(ev.z);
          fx.ring(x, 0.08, z, { color: ev.kind === 'payload' ? 0xff3030 : 0xffc23e, r0: 0.2, r1: ev.r, life: 0.55, opacity: 1.6 });
          fx.burst(x, 0.3, z, { n: ev.kind === 'payload' ? 30 : 40, color: ev.kind === 'payload' ? 0xff4040 : 0xffc23e, speed: 3.2, life: 0.7, size: 0.15 });
          if (ev.kind === 'payload') this.floatText(x, 0.8, z, '载荷释放', 'dmg', 1.4);
          break;
        case 'packShield':
          e = ev.e; ev.targets.forEach(function (t) { fx.beam(self.X(e.x), 0.4, self.Z(e.z), self.X(t.x), t.flying ? FLY_Y : 0.25, self.Z(t.z), { color: 0xffe08a, width: 0.04, life: 0.4 }); });
          fx.ring(this.X(e.x), 0.06, this.Z(e.z), { color: 0xffe08a, r0: 0.2, r1: e.def.aura.r, life: 0.5 });
          break;
        case 'reveal':
          e = ev.e; x = this.X(e.x); z = this.Z(e.z);
          fx.burst(x, 0.3, z, { n: 16, color: 0xfff07a, speed: 2, life: 0.5, size: 0.1 });
          fx.ring(x, 0.06, z, { color: 0xfff07a, r0: 0.1, r1: 0.7, life: 0.4 });
          this.floatText(x, 0.75, z, '显形', 'reveal', 1.1);
          break;
        case 'copy':
          x = this.X(ev.node.x); z = this.Z(ev.node.z);
          fx.ring(x, 0.1, z, { color: 0xff5a6e, r0: 0.1, r1: 0.7, life: 0.4 });
          fx.burst(x, 0.3, z, { n: 8, color: 0xff5a6e, speed: 1.4, life: 0.4, size: 0.09 });
          break;
        case 'die':
          e = ev.e; x = this.X(e.x); z = this.Z(e.z); y = e.flying ? FLY_Y : 0.25;
          fx.burst(x, y, z, { n: e.boss ? 120 : 12, color: new THREE.Color(e.def.color).getHex(), speed: e.boss ? 5 : 2.2, life: e.boss ? 1.4 : 0.5, size: e.boss ? 0.22 : 0.11 });
          if (e.boss) { fx.ring(x, 0.1, z, { color: 0xffffff, r0: 0.3, r1: 5, life: 1.2, opacity: 1.6 }); fx.ring(x, 0.4, z, { color: 0xff5a4a, r0: 0.2, r1: 3.2, life: 0.9 }); }
          if (e.rewardI) { /* intel float handled by 'intel' event */ }
          break;
        case 'leak':
          e = ev.e; x = this.X(e.x); z = this.Z(e.z);
          fx.ring(x, 0.1, z, { color: 0xff3030, r0: 0.2, r1: 1.5, life: 0.6, opacity: 1.6 });
          fx.burst(x, 0.6, z, { n: 26, color: 0xff3030, speed: 2.6, life: 0.7, size: 0.14 });
          this.ports.forEach(function (p) { if (p.kind === 'exit' && p.ref.idx === e.cell) p.flash = 1; });
          this.floatText(x, 1.3, z, '完整度 -' + ev.dmg, 'dmg big', 1.6);
          break;
        case 'item':
          x = this.X(sim.grid.cells[ev.cell].x); z = this.Z(sim.grid.cells[ev.cell].z);
          if (ev.id === 'restore') { fx.ring(x, this.cellY(ev.cell) + 0.06, z, { color: 0x5dff9c, r0: 0.2, r1: 1.0, life: 0.6 }); fx.burst(x, this.cellY(ev.cell) + 0.4, z, { n: 20, color: 0x5dff9c, speed: 1.4, life: 0.8, size: 0.1, gravity: -1 }); this.floatText(x, this.cellY(ev.cell) + 1.0, z, '备份还原' + (ev.cleansed ? ' · 已解密' : ''), 'skill', 1.4); }
          else if (ev.id === 'isolator') { fx.ring(x, NODE_Y + 0.06, z, { color: 0xff5a4a, r0: 0.2, r1: 1.2, life: 0.6 }); }
          break;
        case 'bossSkill':
          e = ev.e; x = this.X(e.x); z = this.Z(e.z);
          if (ev.name === '洪峰') {
            var nx = this.X(ev.node.x), nz = this.Z(ev.node.z);
            fx.ring(nx, 0.2, nz, { color: 0xff5a3c, r0: 0.3, r1: 2.6, life: 0.9, opacity: 1.8 });
            fx.burst(nx, 0.5, nz, { n: 80, color: 0xff8a4a, speed: 4.5, life: 1.0, size: 0.2 });
            fx.beam(x, 0.8, z, nx, 0.5, nz, { color: 0xff5a3c, width: 0.3, life: 0.5, opacity: 0.8 });
          } else if (ev.name === '路由风暴') {
            fx.ring(x, 0.15, z, { color: 0xb98cff, r0: 0.4, r1: 4.6, life: 1.0, opacity: 1.8 });
            fx.ring(x, 0.5, z, { color: 0xff4fd8, r0: 0.3, r1: 3.4, life: 0.7, opacity: 1.2 });
            fx.burst(x, 0.9, z, { n: 70, color: 0xb98cff, speed: 5, life: 0.9, size: 0.16, flat: true });
          } else {
            fx.ring(x, 0.15, z, { color: e.def.color, r0: 0.3, r1: 1.8, life: 0.7, opacity: 1.5 });
            fx.burst(x, 0.6, z, { n: 30, color: e.def.color, speed: 2.6, life: 0.7, size: 0.14 });
          }
          this.floatText(x, 1.9, z, ev.name, 'boss', 1.8);
          break;
        case 'bossPhase':
          e = ev.e; x = this.X(e.x); z = this.Z(e.z);
          fx.ring(x, 0.15, z, { color: 0xffffff, r0: 0.3, r1: 3.2, life: 1.0, opacity: 1.6 });
          fx.ring(x, 0.6, z, { color: 0xff3030, r0: 0.2, r1: 2.2, life: 0.8 });
          fx.burst(x, 0.9, z, { n: 60, color: 0xff5a4a, speed: 4, life: 1.0, size: 0.18 });
          this.floatText(x, 2.1, z, '阶段 ' + ev.phase + ' · ' + (ev.phase === 2 ? '提权' : '破坏'), 'boss', 2.2);
          break;
        case 'boss':
          e = ev.e; this.floatText(this.X(e.x), 2.0, this.Z(e.z), 'BOSS · ' + e.def.name, 'boss', 3);
          break;
        case 'isolatorDown':
          x = this.X(ev.node.x); z = this.Z(ev.node.z);
          fx.burst(x, 0.4, z, { n: 30, color: 0xff5a4a, speed: 3, life: 0.7, size: 0.15 });
          break;
        case 'reject':
          if (ev.sealed) this.showReject(ev.sealed);
          break;
      }
      if (this.onEvent) this.onEvent(ev);
    }
  };

  /* ───────────── 每帧 ───────────── */
  World.prototype.update = function (dt) {
    this.time += dt;
    this.rig.update(dt);
    if (this.sim) {
      try { this.sync(dt); } catch (err) { if (!this._err) { this._err = true; console.error('sync error', err); } }
      this._syncLabels(dt);
    }
    this.fx.update(dt, this.h / (2 * Math.tan(this.camera.fov * Math.PI / 360)) * this.renderer.getPixelRatio());
  };
  World.prototype.render = function () {
    if (this.quality >= 2) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  };
  World.prototype.frame = function (dt) { this.update(dt); this.render(); };

  TD.World = World;
  TD.ENTRY_CSS = ENTRY_CSS; TD.ENTRY_COL = ENTRY_COL;
})(window);
