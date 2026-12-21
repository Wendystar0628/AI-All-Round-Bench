/* Three.js 实时渲染器：场景同步、镜头、路线、预览、特效与图鉴预览 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const T = global.THREE;
  if (!T) return;
  const C = CG.CONFIG, MM = CG.Models, WORLD = CG.WORLD, PI = Math.PI;
  function M(geo, material, x, y, z) { const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); return m; }
  Object.assign(M, MM);
  const CELL = WORLD.CELL;

  function lerpAngle(a, b, t) {
    let d = ((b - a + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI;
    return a + d * t;
  }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function v3(gx, gz, W, H, y) { const p = CG.gridToWorld(gx, gz, W, H); return new T.Vector3(p.x, y == null ? WORLD.Y_LANE : y, p.z); }

  function cellsMapFromDef(mapDef) {
    const map = new Map(); const rows = mapDef.rows;
    for (let z = 0; z < rows.length; z++) for (let x = 0; x < rows[z].length; x++) {
      const ch = rows[z][x]; let type = null;
      if (ch === 'L') type = 'lane'; else if (ch === 'O') type = 'old'; else if (ch === 'N') type = 'node'; else if (ch === 'P') type = 'platform';
      else if ('ABC'.includes(ch)) type = 'entrance'; else if ('XY'.includes(ch)) type = 'exit';
      if (!type) continue;
      const key = x + ',' + z;
      map.set(key, { x: x, z: z, key: key, ch: ch, type: type, id: 'ABCXY'.includes(ch) ? ch : null, nodeName: mapDef.nodeNames ? mapDef.nodeNames[key] || '' : '' });
    }
    return map;
  }

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.2;
      this.renderer.outputColorSpace = T.SRGBColorSpace;
      this.scene = new T.Scene();
      this.scene.background = new T.Color(0x050912);
      this.scene.fog = new T.FogExp2(0x050912, 0.011);
      this.camera = new T.PerspectiveCamera(40, 16 / 9, 0.1, 180);
      this.camera.position.set(0, 20, 24); this.camera.lookAt(0, 0, 0);
      this.mapView = new CG.MapView();
      this.scene.add(this.mapView.root);
      this.dynamicRoot = new T.Group(); this.scene.add(this.dynamicRoot);
      this.entityRoot = new T.Group(); this.dynamicRoot.add(this.entityRoot);
      this.blockRoot = new T.Group(); this.dynamicRoot.add(this.blockRoot);
      this.teleRoot = new T.Group(); this.dynamicRoot.add(this.teleRoot);
      this.dgRoot = new T.Group(); this.dynamicRoot.add(this.dgRoot);
      this.relationRoot = new T.Group(); this.dynamicRoot.add(this.relationRoot);
      this.routeRoot = new T.Group(); this.dynamicRoot.add(this.routeRoot);
      this.previewRoot = new T.Group(); this.dynamicRoot.add(this.previewRoot);
      this.rangeRoot = new T.Group(); this.dynamicRoot.add(this.rangeRoot);
      this.selRingRoot = new T.Group(); this.dynamicRoot.add(this.selRingRoot);
      this.fxRoot = new T.Group(); this.dynamicRoot.add(this.fxRoot);
      this.overlayRoot = new T.Group(); this.dynamicRoot.add(this.overlayRoot);

      this.raycaster = new T.Raycaster(); this.pointer = new T.Vector2();
      this.mode = 'menu'; this.state = null; this.engine = null; this.mapDef = null;
      this.towerViews = new Map(); this.enemyViews = new Map(); this.isoViews = new Map();
      this.dgViews = new Map(); this.bbViews = new Map(); this.tgViews = new Map();
      this.effects = []; this.ghosts = [];
      this.lastEventSeq = 0; this.lastRouteVersion = -1;
      this.routeViz = []; this.previewRouteViz = []; this.routePreview = null; this.routePreviewKey = null;
      this.previewSpec = null; this.previewKey = null; this.previewSig = null;
      this.selected = null; this.rangeSig = null;
      this.orbit = { tx: 0, ty: 0, tz: 0, az: -0.28, elev: 0.93, dist: 24, gx: 0, gz: 0 };
      this.orbitGoal = Object.assign({}, this.orbit);
      this.cameraMode = 'orbit';
      this.cineGoal = null;
      this.currentPose = { target: new T.Vector3(), az: -0.28, elev: 0.93, dist: 24 };
      this.previewRangeGroup = null; this.selectedRangeGroup = null;
      this.timeReal = 0; this.timeMenu = 0;
      this.aspect = 16 / 9;
      this.exportMode = false;
      this._tmpColor = new T.Color();

      // relation lines buffer
      this.relMax = 320;
      this.relPos = new Float32Array(this.relMax * 6);
      this.relCol = new Float32Array(this.relMax * 6);
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.BufferAttribute(this.relPos, 3).setUsage(T.DynamicDrawUsage));
      rg.setAttribute('color', new T.BufferAttribute(this.relCol, 3).setUsage(T.DynamicDrawUsage));
      this.relGeo = rg;
      this.relMat = new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthTest: false, depthWrite: false });
      this.relLines = new T.LineSegments(rg, this.relMat); this.relLines.frustumCulled = false; this.relLines.renderOrder = 25; this.relationRoot.add(this.relLines);

      // shared unit geometries for FX
      this.fxGeo = {
        sphere: new T.SphereGeometry(0.1, 10, 8),
        quad: new T.PlaneGeometry(1, 1),
        ring: new T.RingGeometry(0.955, 1.0, 64),
        ringThin: new T.RingGeometry(0.992, 1.0, 96),
        disc: new T.CircleGeometry(1, 48),
        cyl: new T.CylinderGeometry(1, 1, 1, 10, 1, true),
        box: new T.BoxGeometry(1, 1, 1),
        cone: new T.ConeGeometry(1, 1, 12)
      };
      this.resize();
    }

    resize() {
      const w = global.innerWidth || 1280, h = global.innerHeight || 720;
      this.aspect = w / h;
      const dpr = this.exportMode ? Math.min(global.devicePixelRatio || 1, 1.5) : Math.min(global.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      if (this.mapView) { this.mapView.aspect = w / h; if (this.mapDef) { const d = this.mapView.computeDefaultPose(); this.mapView.defaultPose = d; } }
      this.width = w; this.height = h;
    }

    /* ================================================================ */
    /* Scene / map management                                            */
    /* ================================================================ */
    setMap(mapDef, state) {
      this.mapDef = mapDef; this.state = state;
      const cells = state ? state.cells : cellsMapFromDef(mapDef);
      this.mapView.aspect = this.aspect;
      this.mapView.build(mapDef, cells);
      this.scene.background = new T.Color(mapDef.palette.fog);
      this.scene.fog = new T.FogExp2(mapDef.palette.fog, 0.0075);
      this.renderer.toneMappingExposure = mapDef.environment === 'industrial' ? 1.26 : 1.22;
      this.resetDynamic();
      const d = this.mapView.defaultPose;
      this.orbit = { gx: d.gx, gz: d.gz, az: d.az, elev: d.elev, dist: d.dist };
      this.setOrbitFromPoseDirect(d);
      this.lastRouteVersion = -1;
      this.lastEventSeq = 0;
      this.rebuildStaticOverlay();
    }

    rebuildStaticOverlay() {
      // reset block/tele/dg/fx/overlay groups completely (done in resetDynamic)
      this.ensureRelation();
    }
    ensureRelation() {
      if (!this.relLines.parent) this.relationRoot.add(this.relLines);
    }

    clearGroupKeep(group, keepSet) {
      for (const ch of Array.from(group.children)) {
        if (keepSet && keepSet.has(ch)) continue;
        group.remove(ch); M.disposeRoot(ch);
      }
    }

    resetDynamic() {
      for (const ch of Array.from(this.dynamicRoot.children)) {
        for (const c of Array.from(ch.children)) { ch.remove(c); M.disposeRoot(c); }
      }
      this.ensureRelation();
      this.towerViews.clear(); this.enemyViews.clear(); this.isoViews.clear();
      this.dgViews.clear(); this.bbViews.clear(); this.tgViews.clear();
      this.effects = []; this.ghosts = [];
      this.routeViz = []; this.previewRouteViz = []; this.routePreview = null; this.routePreviewKey = null;
      this.previewSpec = null; this.previewKey = null; this.previewSig = null; this.rangeSig = null;
      this.selected = null; this.selRingObj = null;
      this.pendingFx = [];
      this.pendingGhosts = [];
      this.lastRouteVersion = -1;
      this.bbSig = ''; this.tgSig = '';
      if (this.relGeo) this.relGeo.setDrawRange(0, 0);
    }

    setBattle(engine, opts) {
      opts = opts || {};
      this.engine = engine; this.state = engine.state; this.mode = 'battle';
      if (!this.mapDef || this.mapDef.id !== engine.state.mapId || opts.forceMap) this.setMap(engine.state.mapDef, engine.state);
      else { this.resetDynamic(); this.scene.background = new T.Color(engine.state.mapDef.palette.fog); }
      this.lastEventSeq = engine.events.length ? engine.events[engine.events.length - 1].seq : 0;
      this.lastRouteVersion = -1;
      const d = this.mapView.computeDefaultPose(); this.mapView.defaultPose = d;
      this.cameraMode = 'orbit';
      this.setOrbitFromPoseDirect(d);
      this.lastSyncSim = engine.state.simTime;
    }

    enterMenu(mapDef) {
      this.mode = 'menu'; this.engine = null; this.state = null;
      this.selected = null; this.routePreview = null; this.previewSpec = null;
      if (!this.mapDef || this.mapDef.id !== mapDef.id) this.setMap(mapDef, null);
      const d = this.mapView.computeDefaultPose();
      d.az = -0.42; d.elev = 0.92; d.dist = Math.max(23, d.dist + 1.5); d.gx += 1.8;
      this.cameraMode = 'menu'; this.menuBase = d;
      this.setOrbitFromPoseDirect(d);
    }

    /* ================================================================ */
    /* Camera                                                            */
    /* ================================================================ */
    poseToTarget(pose) {
      const W = this.mapDef ? this.mapView.W : 15, H = this.mapDef ? this.mapView.H : 11;
      const p = CG.gridToWorld(pose.gx, pose.gz, W, H);
      return new T.Vector3(p.x, pose.ty != null ? pose.ty : 0, p.z);
    }
    setOrbitFromPoseDirect(pose) {
      const target = this.poseToTarget(pose);
      this.orbit = { tx: target.x, ty: target.y, tz: target.z, az: pose.az, elev: pose.elev, dist: pose.dist, gx: pose.gx, gz: pose.gz };
      this.orbitGoal = Object.assign({}, this.orbit);
      this.currentPose = { target: target.clone(), az: pose.az, elev: pose.elev, dist: pose.dist };
    }
    resetCamera() {
      const d = this.mapView.defaultPose;
      this.orbitGoal = { tx: this.poseToTarget(d).x, ty: 0, tz: this.poseToTarget(d).z, az: d.az, elev: d.elev, dist: d.dist, gx: d.gx, gz: d.gz };
    }
    orbitBy(dx, dy) {
      if (this.mode !== 'battle' || this.cameraMode !== 'orbit') return;
      this.orbitGoal.az -= dx * 0.0062;
      this.orbitGoal.elev = Math.max(0.32, Math.min(1.42, this.orbitGoal.elev + dy * 0.0048));
    }
    panBy(dx, dy) {
      if (this.mode !== 'battle' || this.cameraMode !== 'orbit') return;
      const scale = this.orbitGoal.dist * 0.00125;
      const az = this.orbitGoal.az;
      const rx = Math.cos(az), rz = -Math.sin(az);
      const fx = -Math.sin(az), fz = -Math.cos(az);
      this.orbitGoal.tx += (-dx * rx + dy * fx) * scale;
      this.orbitGoal.tz += (-dx * rz + dy * fz) * scale;
      const W = this.mapView.W, H = this.mapView.H;
      const maxX = (W / 2) * CELL + 1, maxZ = (H / 2) * CELL + 1;
      this.orbitGoal.tx = Math.max(-maxX, Math.min(maxX, this.orbitGoal.tx));
      this.orbitGoal.tz = Math.max(-maxZ, Math.min(maxZ, this.orbitGoal.tz));
    }
    zoomBy(delta) {
      if (this.mode !== 'battle' || this.cameraMode !== 'orbit') return;
      this.orbitGoal.dist = Math.max(8, Math.min(40, this.orbitGoal.dist * (1 + Math.max(-1, Math.min(1, delta * 0.0011)))));
    }
    setCinePose(pose) {
      this.cameraMode = 'cine';
      this.pendingCinePose = pose;
    }
    updateCamera(dt) {
      dt = Math.max(0, Math.min(dt, 0.1));
      if (this.cameraMode === 'cine' && this.pendingCinePose) {
        const p = this.pendingCinePose;
        this.currentPose.target.copy(this.poseToTarget(p)); this.currentPose.az = p.az; this.currentPose.elev = p.elev; this.currentPose.dist = p.dist;
        this.pendingCinePose = null;
      } else if (this.cameraMode === 'cine') {
        // hold the pose set by the demo / export runner
      } else if (this.cameraMode === 'menu') {
        this.timeMenu += dt;
        const b = this.menuBase || this.mapView.defaultPose;
        const target = this.poseToTarget(b);
        const az = b.az + Math.sin(this.timeMenu * 0.12) * 0.22;
        this.orbit.tx = target.x; this.orbit.ty = 0; this.orbit.tz = target.z; this.orbit.az = az; this.orbit.elev = b.elev; this.orbit.dist = b.dist;
        this.currentPose.target.set(this.orbit.tx, 0, this.orbit.tz); this.currentPose.az = az; this.currentPose.elev = b.elev; this.currentPose.dist = b.dist;
      } else {
        const k = 1 - Math.exp(-dt * 10);
        if (k > 0) {
          this.orbit.tx += (this.orbitGoal.tx - this.orbit.tx) * k; this.orbit.ty += (this.orbitGoal.ty - this.orbit.ty) * k; this.orbit.tz += (this.orbitGoal.tz - this.orbit.tz) * k;
          this.orbit.az += (this.orbitGoal.az - this.orbit.az) * k; this.orbit.elev += (this.orbitGoal.elev - this.orbit.elev) * k; this.orbit.dist += (this.orbitGoal.dist - this.orbit.dist) * k;
        }
        this.currentPose.target.set(this.orbit.tx, this.orbit.ty, this.orbit.tz); this.currentPose.az = this.orbit.az; this.currentPose.elev = this.orbit.elev; this.currentPose.dist = this.orbit.dist;
      }
      const p = this.currentPose, a = p.az, e = p.elev, d = p.dist;
      const cx = p.target.x + Math.sin(a) * Math.cos(e) * d, cy = p.target.y + Math.sin(e) * d, cz = p.target.z + Math.cos(a) * Math.cos(e) * d;
      this.camera.position.set(cx, cy, cz); this.camera.lookAt(p.target.x, p.target.y, p.target.z);
      this.camera.updateMatrixWorld();
    }
    projectWorld(vec3) {
      const v = vec3.clone().project(this.camera);
      const rect = this.canvas.getBoundingClientRect();
      return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height, nx: v.x, ny: v.y, nz: v.z, visible: v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 };
    }
    projectGrid(gx, gz, y) {
      return this.projectWorld(v3(gx, gz, this.mapView.W, this.mapView.H, y == null ? WORLD.Y_LANE + 0.2 : y));
    }
    pointerRay(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.pointer.set(nx, ny); this.raycaster.setFromCamera(this.pointer, this.camera);
      return this.raycaster;
    }
    pickCellAt(clientX, clientY) {
      if (!this.mapView.pickMeshes.length) return null;
      const ray = this.pointerRay(clientX, clientY);
      const hits = ray.intersectObjects(this.mapView.pickMeshes, false);
      if (hits.length) return hits[0].object.userData.pickCell;
      return null;
    }
    groundPoint(clientX, clientY, y) {
      const ray = this.pointerRay(clientX, clientY);
      const plane = new T.Plane(new T.Vector3(0, 1, 0), -(y == null ? WORLD.Y_LANE + 0.15 : y));
      const out = new T.Vector3();
      return ray.ray.intersectPlane(plane, out) ? out : null;
    }
    pickAt(clientX, clientY) {
      if (!this.state) return null;
      const W = this.mapView.W, H = this.mapView.H;
      // nearest enemy/tower by screen projection
      let best = null, bestD = 30;
      if (this.engine) {
        for (const e of this.state.enemies.values()) {
          if (e.dead) continue;
          const p = this.projectGrid(e.x, e.z, e.flying ? WORLD.FLY_Y : (e.boss ? WORLD.Y_LANE + 0.5 : WORLD.Y_LANE + 0.28));
          if (!p.visible) continue;
          const d = Math.hypot(p.x - clientX, p.y - clientY);
          const threshold = e.boss ? 70 : (e.def && e.def.scale > 1.15 ? 38 : 28);
          if (d < threshold && d < bestD + 14) { if (!best || best.kind !== 'enemy' || d < bestD) { best = { kind: 'enemy', id: e.id, dist: d }; bestD = d; } }
        }
        for (const t of this.state.towers.values()) {
          if (!t.alive) continue;
          const p = this.projectGrid(t.gx, t.gz, this.towerBaseY(t) + 0.5);
          if (!p.visible) continue;
          const d = Math.hypot(p.x - clientX, p.y - clientY);
          if (d < 34 && (!best || d < bestD - 8)) { best = { kind: 'tower', id: t.id, dist: d }; bestD = d; }
        }
        for (const iso of this.state.isolators.values()) {
          if (!iso.alive) continue;
          const p = this.projectGrid(iso.gx, iso.gz, WORLD.Y_NODE + 0.45);
          if (!p.visible) continue;
          const d = Math.hypot(p.x - clientX, p.y - clientY);
          if (d < 30 && !best) { best = { kind: 'isolator', id: iso.id, dist: d }; bestD = d; }
        }
      }
      if (best) return best;
      const key = this.pickCellAt(clientX, clientY);
      if (key) return { kind: 'cell', key: key };
      return null;
    }

    towerBaseY(t) { return CG.gridY(t.cellType); }

    /* ================================================================ */
    /* Event processing & FX                                             */
    /* ================================================================ */
    gw(gx, gz, y) { return v3(gx, gz, this.mapView.W, this.mapView.H, y); }
    eventWorld(ev, y) { return this.gw(ev.gx, ev.gz, y == null ? WORLD.Y_LANE + 0.3 : y); }

    consumeEvents(now) {
      const evs = this.engine.events;
      if (!evs || !evs.length) return;
      let last = this.lastEventSeq;
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        if (ev.seq <= last) continue;
        last = ev.seq;
        if (ev.type === 'log' || ev.type === 'waveStart' || ev.type === 'waveClear' || ev.type === 'prepStart' || ev.type === 'battleEnd') continue;
        this.onEvent(ev, now);
      }
      this.lastEventSeq = last;
    }

    addEffect(eff) {
      eff.root.userData.isEffect = true;
      this.fxRoot.add(eff.root);
      this.effects.push(eff);
      return eff;
    }
    spawnBurst(pos, color, opts) {
      opts = opts || {};
      const count = opts.count || 12, speed = opts.speed || 2.6, life = opts.life || 0.55, size = opts.size || 0.13, grav = opts.gravity == null ? 2.6 : opts.gravity;
      const seed = opts.seed || 1;
      const arr = new Float32Array(count * 3);
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const mat = new T.PointsMaterial({ color: color, size: size, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
      const pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 15;
      const root = new T.Group(); root.add(pts);
      const vel = [];
      for (let i = 0; i < count; i++) {
        const a = ((seed * 9301 + i * 49297) % 233280) / 233280 * PI * 2;
        const a2 = ((seed * 7907 + i * 104729) % 233280) / 233280 * PI - PI / 2;
        const sp = speed * (0.35 + 0.65 * (((seed * 31337 + i * 173) % 100) / 100));
        vel.push({ x: Math.cos(a) * Math.cos(a2) * sp, y: Math.abs(Math.sin(a2)) * sp * (opts.up == null ? 1.0 : opts.up), z: Math.sin(a) * Math.cos(a2) * sp });
      }
      const t0 = opts.t0 != null ? opts.t0 : this.state.simTime;
      return this.addEffect({
        root: root, t0: t0, dur: life,
        update: (now, dt) => {
          const t = Math.max(0, now - t0);
          for (let i = 0; i < count; i++) {
            const v = vel[i]; arr[i * 3] = pos.x + v.x * t; arr[i * 3 + 1] = pos.y + v.y * t - 0.5 * grav * t * t; arr[i * 3 + 2] = pos.z + v.z * t;
          }
          geo.attributes.position.needsUpdate = true;
          mat.opacity = Math.max(0, 1 - t / life);
        }
      });
    }
    spawnRing(pos, color, opts) {
      opts = opts || {};
      const r0 = opts.r0 == null ? 0.2 : opts.r0, r1 = opts.r1 == null ? 2.2 : opts.r1, life = opts.life || 0.55;
      const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opts.opacity == null ? 0.9 : opts.opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const m = new T.Mesh(this.fxGeo.ringThin, mat); m.rotation.x = -PI / 2; m.position.set(pos.x, (pos.y || 0) + (opts.y == null ? 0.045 : opts.y), pos.z); m.renderOrder = 14;
      const root = new T.Group(); root.add(m);
      if (opts.fill) { const fm = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.12, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }); const f = new T.Mesh(this.fxGeo.disc, fm); f.rotation.x = -PI / 2; f.position.copy(m.position); root.add(f); }
      const t0 = opts.t0 != null ? opts.t0 : this.state.simTime;
      const self = this;
      return this.addEffect({
        root: root, t0: t0, dur: life,
        update: (now) => {
          const k = Math.min(1, Math.max(0, (now - t0) / life)), e = 1 - Math.pow(1 - k, 2.2);
          const r = r0 + (r1 - r0) * e; m.scale.set(r, r, 1);
          mat.opacity = (opts.opacity == null ? 0.9 : opts.opacity) * (1 - k * k);
          root.children.forEach((c) => { if (c.material && c !== m) { c.scale.set(r * 0.96, r * 0.96, 1); c.material.opacity = 0.12 * (1 - k); } });
        }
      });
    }
    spawnRingVertical(pos, color, opts) {
      opts = opts || {};
      const life = opts.life || 0.55, r0 = opts.r0 || 0.2, r1 = opts.r1 || 1.6;
      const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opts.opacity == null ? 0.85 : opts.opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const m = new T.Mesh(this.fxGeo.ring, mat); m.position.copy(pos); m.renderOrder = 16;
      const root = new T.Group(); root.add(m);
      const t0 = opts.t0 != null ? opts.t0 : this.state.simTime;
      const cam = this.camera;
      return this.addEffect({
        root: root, t0: t0, dur: life, update: (now) => { const k = Math.max(0, Math.min(1, (now - t0) / life)); const r = r0 + (r1 - r0) * (1 - Math.pow(1 - k, 2)); m.scale.set(r, r, 1); m.quaternion.copy(cam.quaternion); mat.opacity = (opts.opacity == null ? 0.85 : opts.opacity) * (1 - k); }
      });
    }
    spawnBeam(a, b, color, radius, life, opts) {
      opts = opts || {};
      const dir = b.clone().sub(a); const len = dir.length(); if (len < 0.001) return null;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opts.opacity == null ? 0.9 : opts.opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const m = new T.Mesh(this.fxGeo.cyl, mat); m.position.copy(mid); m.scale.set(radius, len, radius);
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize()); m.renderOrder = 15;
      const root = new T.Group(); root.add(m);
      const t0 = opts.t0 != null ? opts.t0 : this.state.simTime;
      return this.addEffect({
        root: root, t0: t0, dur: life, update: (now) => { const k = Math.max(0, Math.min(1, (now - t0) / life)); mat.opacity = (opts.opacity == null ? 0.9 : opts.opacity) * Math.pow(1 - k, 1.3); m.scale.x = m.scale.z = radius * (opts.taper ? (1 - k * 0.6) : 1); }
      });
    }
    spawnTracer(a, b, color, opts) {
      opts = opts || {};
      const life = opts.life || 0.16, size = opts.size || 0.11;
      const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false });
      const m = new T.Mesh(this.fxGeo.sphere, mat); m.renderOrder = 15; m.scale.setScalar(size / 0.1);
      const haloMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false });
      const halo = new T.Mesh(this.fxGeo.sphere, haloMat); halo.scale.setScalar(2.0); m.add(halo);
      const root = new T.Group(); root.add(m);
      const t0 = opts.t0 != null ? opts.t0 : this.state.simTime;
      const trailColor = opts.trail || color;
      // trail beam faint
      const dir = b.clone().sub(a); const len = dir.length();
      let trail = null;
      if (len > 0.02) {
        const tm = new T.MeshBasicMaterial({ color: trailColor, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false });
        trail = new T.Mesh(this.fxGeo.cyl, tm); trail.scale.set(size * 0.22, len * 0.86, size * 0.22); trail.position.copy(a.clone().lerp(b, 0.57)); trail.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize()); root.add(trail);
      }
      let arrived = false;
      return this.addEffect({
        root: root, t0: t0, dur: life + 0.03,
        update: (now) => {
          const k = Math.max(0, Math.min(1, (now - t0) / life));
          const p = a.clone().lerp(b, k); m.position.copy(p);
          mat.opacity = k < 0.9 ? 1 : (1 - (k - 0.9) / 0.1);
          if (trail) { trail.material.opacity = 0.2 * (1 - k * 0.7); trail.scale.x = trail.scale.z = size * 0.22 * (1 - k * 0.5); }
          if (k >= 1 && !arrived) {
            arrived = true;
            if (opts.onArrive) opts.onArrive();
          }
        }
      });
    }
    spawnFlash(pos, color, intensity, life) {
      const light = new T.PointLight(color, intensity, 7, 2); light.position.copy(pos);
      const root = new T.Group(); root.add(light);
      const t0 = this.state.simTime;
      return this.addEffect({ root: root, t0: t0, dur: life || 0.35, update: (now) => { const k = Math.max(0, Math.min(1, (now - t0) / (life || 0.35))); light.intensity = intensity * (1 - k); } });
    }
    spawnExplosion(pos, color, opts) {
      opts = opts || {};
      const seed = opts.seed || 7;
      this.spawnBurst(pos, color, { count: opts.count || 18, speed: opts.speed || 3.2, life: 0.72, size: opts.size || 0.17, seed: seed, t0: opts.t0 });
      this.spawnRing(pos, color, { r0: 0.2, r1: opts.ring || 2.4, life: 0.6, opacity: 0.9, t0: opts.t0, y: opts.ringY });
      this.spawnFlash(pos.clone().add(new T.Vector3(0, 0.4, 0)), color, opts.flash || 20, 0.4);
    }
    addGhost(model, pos, life, opts) {
      opts = opts || {};
      const root = new T.Group(); root.position.copy(pos); root.add(model);
      if (opts.scale) model.scale.multiplyScalar(opts.scale);
      root.rotation.y = opts.rotY || 0;
      this.fxRoot.add(root);
      const mats = [];
      model.traverse((o) => { if ((o.isMesh) && o.material) { const arr = Array.isArray(o.material) ? o.material : [o.material]; for (const m of arr) { if (!m.userData._ghost) { m.userData._ghost = true; m.userData._op = m.opacity; m.userData._tr = m.transparent; m.transparent = true; mats.push(m); } } } });
      const t0 = this.state.simTime;
      const g = {
        root: root, t0: t0, dur: life,
        update: (now, dt) => {
          const k = Math.max(0, Math.min(1, (now - t0) / life));
          const e = ease(k);
          if (opts.rig && model.userData.rig) opts.rig(model.userData.rig, now, dt, k);
          root.position.y = pos.y + (opts.rise == null ? 0.3 : opts.rise) * e;
          root.scale.setScalar(1 + (opts.grow == null ? 0.25 : opts.grow) * e);
          root.rotation.y += dt * (opts.spin == null ? 0.6 : opts.spin);
          for (const m of mats) m.opacity = (m.userData._op == null ? 1 : m.userData._op) * (1 - e);
        }
      };
      this.ghosts.push(g);
      this.addEffect({ root: root, t0: t0, dur: life, update: (now, dt) => g.update(now, dt) });
      return g;
    }

    onEvent(ev, now) {
      const W = this.mapView.W, H = this.mapView.H;
      const t0 = ev.t != null ? ev.t : now;
      switch (ev.type) {
        case 'towerDeploy': {
          const p = this.gw(ev.gx, ev.gz, CG.gridY(ev.cellType) + 0.03);
          this.spawnRing(p, ev.cellType === 'node' ? 0xffa64a : 0x5fe7ff, { r0: 0.25, r1: 1.5, life: 0.55, t0: t0 });
          this.spawnBurst(p.clone().add(new T.Vector3(0, 0.25, 0)), 0x8fe9ff, { count: 10, speed: 1.8, life: 0.45, size: 0.11, seed: ev.seq, t0: t0 });
          break;
        }
        case 'towerUpgrade': {
          const p = this.gw(ev.gx, ev.gz, CG.gridY(this.state.towers.get(ev.towerId) ? this.state.towers.get(ev.towerId).cellType : 'lane') + 0.2);
          this.spawnRing(p, 0xffe08a, { r0: 0.3, r1: 2.0, life: 0.65, t0: t0 });
          this.spawnBeam(p.clone().setY(p.y + 1.6), p, 0xffe08a, 0.09, 0.55, { t0: t0, taper: true, opacity: 0.7 });
          this.spawnBurst(p.clone().add(new T.Vector3(0, 0.4, 0)), 0xffe08a, { count: 16, speed: 2.0, life: 0.6, size: 0.13, seed: ev.seq, t0: t0 });
          break;
        }
        case 'towerSell':
        case 'towerRemove': {
          if (!ev.destroyed) {
            const p = this.gw(ev.gx, ev.gz, CG.gridY(this.cellTypeAtKey(ev.key)) + 0.25);
            this.spawnRing(p, 0x9fb9d6, { r0: 0.25, r1: 1.2, life: 0.4, t0: t0 });
            this.spawnBurst(p, 0xb9d6ee, { count: 8, speed: 1.5, life: 0.4, size: 0.1, seed: ev.seq, t0: t0 });
          }
          break;
        }
        case 'towerDestroy': {
          const cellType = this.cellTypeAtKey(ev.key);
          const p = this.gw(ev.gx, ev.gz, CG.gridY(cellType) + 0.22);
          this.spawnExplosion(p, 0xff8a4a, { count: 24, speed: 3.8, ring: 2.8, size: 0.19, seed: ev.seq, t0: t0, flash: 28 });
          try {
            const gm = M.buildTowerModel(ev.kind, 1, null);
            this.addGhost(gm, this.gw(ev.gx, ev.gz, CG.gridY(cellType)), 0.7, { scale: 1, rise: 0.5, grow: 0.15, spin: 2.4 });
          } catch (e) { /* ignore */ }
          break;
        }
        case 'towerHit': {
          const cellType = this.cellTypeAtKey(ev.key);
          const p = this.gw(ev.gx, ev.gz, CG.gridY(cellType) + 0.55);
          if (ev.shield) { this.spawnRingVertical(p, 0x6fd8ff, { r0: 0.55, r1: 0.95, life: 0.32, opacity: 0.85, t0: t0 }); this.spawnBurst(p, 0x7fe2ff, { count: 7, speed: 1.8, life: 0.32, size: 0.1, seed: ev.seq, t0: t0 }); }
          else { this.spawnBurst(p, 0xffb066, { count: 8, speed: 2.2, life: 0.34, size: 0.11, seed: ev.seq, t0: t0 }); }
          break;
        }
        case 'towerShield':
        case 'towerShieldEnd':
        case 'towerShieldBreak': {
          const cellType = this.cellTypeAtKey(ev.key);
          const p = this.gw(ev.gx, ev.gz, CG.gridY(cellType) + 0.5);
          const color = ev.type === 'towerShield' ? 0x6fd8ff : 0x8fdcff;
          this.spawnRing(p, 0x6fd8ff, { r0: 0.3, r1: 1.8, life: 0.5, t0: t0, y: 0.12 });
          this.spawnRingVertical(p, color, { r0: 0.55, r1: 1.0, life: 0.45, t0: t0 });
          this.spawnBurst(p, color, { count: 12, speed: 2.0, life: 0.5, size: 0.12, seed: ev.seq, t0: t0 });
          if (ev.type === 'towerShield') { const v = this.towerViews.get(ev.sourceId || ''); if (v) v.skillGlowUntil = now + 1.4; }
          break;
        }
        case 'towerEncrypted': {
          const cellType = this.cellTypeAtKey(ev.key);
          const p = this.gw(ev.gx, ev.gz, CG.gridY(cellType) + 0.5);
          this.spawnRingVertical(p, 0xd66bff, { r0: 0.35, r1: 1.05, life: 0.5, t0: t0 });
          this.spawnBurst(p, 0xd66bff, { count: 12, speed: 2.2, life: 0.55, size: 0.12, seed: ev.seq, t0: t0 });
          break;
        }
        case 'towerDecrypted': {
          const cellType = this.cellTypeAtKey(ev.key);
          const p = this.gw(ev.gx, ev.gz, CG.gridY(cellType) + 0.5);
          this.spawnRingVertical(p, 0x7dffaf, { r0: 0.4, r1: 1.0, life: 0.45, t0: t0 });
          this.spawnBurst(p, 0x7dffaf, { count: 10, speed: 2.0, life: 0.45, size: 0.11, seed: ev.seq, t0: t0 });
          break;
        }
        case 'towerShoot': {
          this.handleTowerShoot(ev, now);
          break;
        }
        case 'towerHeal': {
          const tv = this.towerViews.get(ev.towerId);
          const a = this.gw(ev.gx, ev.gz, CG.gridY(tv && tv.cellType || 'platform') + 0.55);
          for (const id of (ev.targets || [])) {
            const t = this.state.towers.get(id); if (!t) continue;
            const b = this.gw(t.gx, t.gz, CG.gridY(t.cellType) + 0.5);
            this.spawnBeam(a, b, 0x7dffaf, 0.03, 0.34, { t0: t0, opacity: 0.55 });
            this.spawnBurst(b, 0x8dffb8, { count: 5, speed: 1.1, life: 0.4, size: 0.085, seed: ev.seq + id.length, t0: t0, gravity: -0.6 });
          }
          break;
        }
        case 'skill': {
          const cellType = this.cellTypeAtKey(ev.key || (this.state.towers.get(ev.towerId) || {}).key);
          const tv = this.towerViews.get(ev.towerId); if (tv) tv.skillGlowUntil = now + 1.5;
          const p = this.gw(ev.gx, ev.gz, CG.gridY(tv ? tv.cellType : 'lane') + 0.05);
          if (ev.kind === 'honeypot') {
            this.spawnRing(p, 0xffd45a, { r0: 0.4, r1: (ev.radius || 4) * CELL * 1.15, life: 0.8, opacity: 0.9, t0: t0 });
            this.spawnRing(p, 0xfff2b0, { r0: 0.2, r1: (ev.radius || 4) * CELL, life: 0.55, opacity: 0.8, t0: t0 });
            this.spawnBurst(p.clone().add(new T.Vector3(0, 0.4, 0)), 0xffd45a, { count: 22, speed: 2.6, life: 0.75, size: 0.13, seed: ev.seq, t0: t0 });
          } else {
            this.spawnRing(p, 0x7dffaf, { r0: 0.3, r1: (ev.radius || 3.8) * CELL, life: 0.75, opacity: 0.85, t0: t0 });
            this.spawnRing(p, 0xb8ffd6, { r0: 0.2, r1: (ev.radius || 3.8) * CELL * 0.7, life: 0.6, opacity: 0.75, t0: t0 });
            this.spawnBurst(p.clone().add(new T.Vector3(0, 0.5, 0)), 0x7dffaf, { count: 24, speed: 2.4, life: 0.8, size: 0.12, seed: ev.seq, t0: t0 });
          }
          break;
        }
        case 'enemySpawn': {
          const p = this.gw(ev.gx, ev.gz, ev.flying ? WORLD.FLY_Y : WORLD.Y_LANE + 0.05);
          if (ev.boss) {
            this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.05), 0xff4a5e, { r0: 0.3, r1: 4.0, life: 1.0, opacity: 0.95, t0: t0 });
            this.spawnBeam(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.1), this.gw(ev.gx, ev.gz, 6.0), 0xff4a5e, 0.25, 0.9, { t0: t0, opacity: 0.5, taper: true });
            this.spawnBurst(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.7), 0xff4a5e, { count: 34, speed: 3.6, life: 0.9, size: 0.18, seed: ev.seq, t0: t0 });
          } else {
            this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.05), 0xff6e5a, { r0: 0.15, r1: 0.75, life: 0.4, opacity: 0.55, t0: t0 });
          }
          break;
        }
        case 'blocked': {
          // persistent relation line; small link flash
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.35);
          this.spawnRingVertical(p, 0xffa64a, { r0: 0.12, r1: 0.42, life: 0.3, t0: t0, opacity: 0.7 });
          break;
        }
        case 'enemyHit': {
          const p = this.gw(ev.gx, ev.gz, ev.boss ? WORLD.Y_LANE + 0.7 : (ev.kind === 'hotspot' ? WORLD.FLY_Y + 0.1 : WORLD.Y_LANE + 0.32));
          this.spawnBurst(p, ev.shield ? 0xffc45c : 0xffb37a, { count: 5, speed: 1.8, life: 0.3, size: 0.085, seed: ev.seq + (ev.enemyId ? ev.enemyId.length : 0), t0: t0 });
          break;
        }
        case 'reveal': {
          const e = this.state.enemies.get(ev.enemyId);
          const p = e ? this.gw(e.x, e.z, e.flying ? WORLD.FLY_Y : WORLD.Y_LANE + 0.3) : this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.3);
          this.spawnRing(p, 0x7fe9ff, { r0: 0.2, r1: 1.5, life: 0.55, opacity: 0.9, t0: t0, y: 0.08 });
          this.spawnRingVertical(p, 0xaeeeff, { r0: 0.3, r1: 1.0, life: 0.45, t0: t0 });
          this.spawnBurst(p, 0xaeeeff, { count: 10, speed: 1.8, life: 0.5, size: 0.1, seed: ev.seq, t0: t0 });
          break;
        }
        case 'enemyLured': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.3), q = this.gw(ev.tx, ev.tz, WORLD.Y_LANE + 0.45);
          this.spawnRing(p, 0xffd45a, { r0: 0.12, r1: 0.6, life: 0.35, t0: t0 });
          break;
        }
        case 'clone': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.28);
          this.spawnRing(p, 0xff7a6a, { r0: 0.15, r1: 0.75, life: 0.45, t0: t0 });
          this.spawnBurst(p, 0xff7a6a, { count: 8, speed: 1.6, life: 0.42, size: 0.1, seed: ev.seq, t0: t0 });
          break;
        }
        case 'enemyAttack': {
          const v = this.enemyViews.get(ev.enemyId); if (v) v.attackUntil = now + 0.32;
          const from = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.34);
          let to;
          if (ev.tx != null) to = this.gw(ev.tx, ev.tz, ev.kind === 'node' ? WORLD.Y_NODE + 0.55 : WORLD.Y_LANE + 0.55);
          else { const tv = this.towerViews.get(ev.towerId); to = tv ? this.gw(tv.data.gx, tv.data.gz, CG.gridY(tv.cellType) + 0.55) : from.clone(); }
          if (ev.kind === 'node') {
            this.spawnRing(this.gw(ev.tx, ev.tz, WORLD.Y_NODE + 0.06), 0xff6a4a, { r0: 0.2, r1: 1.4, life: 0.45, opacity: 0.85, t0: t0 });
            this.spawnBurst(to, 0xff7a4a, { count: 14, speed: 2.8, life: 0.5, size: 0.13, seed: ev.seq, t0: t0 });
          } else {
            this.spawnRingVertical(to, 0xff9a5a, { r0: 0.15, r1: 0.6, life: 0.28, t0: t0, opacity: 0.8 });
            this.spawnBurst(to, 0xffb07a, { count: 8, speed: 2.0, life: 0.35, size: 0.1, seed: ev.seq, t0: t0 });
          }
          break;
        }
        case 'enemyRanged': {
          const v = this.enemyViews.get(ev.enemyId); if (v) v.attackUntil = now + 0.32;
          const from = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.55), to = this.gw(ev.tx, ev.tz, WORLD.Y_LANE + 0.55);
          this.spawnTracer(from, to, 0xd66bff, { size: 0.13, life: 0.17, t0: t0, trail: 0x9a4dff, onArrive: () => { this.spawnRingVertical(to, 0xd66bff, { r0: 0.15, r1: 0.72, life: 0.35, t0: t0 + 0.17 }); this.spawnBurst(to, 0xd66bff, { count: 9, speed: 2.2, life: 0.4, size: 0.11, seed: ev.seq, t0: t0 + 0.17 }); } });
          break;
        }
        case 'enemyShield': {
          const e = this.state.enemies.get(ev.enemyId); if (!e) break;
          const p = this.gw(e.x, e.z, WORLD.Y_LANE + 0.35);
          this.spawnRingVertical(p, 0xffb955, { r0: 0.25, r1: 0.72, life: 0.4, t0: t0, opacity: 0.75 });
          break;
        }
        case 'enemyShieldBreak':
        case 'enemyShieldHit': {
          const e = this.state.enemies.get(ev.enemyId); if (!e) break;
          const p = this.gw(e.x, e.z, WORLD.Y_LANE + 0.35);
          this.spawnBurst(p, 0xffc45c, { count: ev.type === 'enemyShieldBreak' ? 12 : 5, speed: 2.2, life: 0.4, size: 0.1, seed: ev.seq, t0: t0 });
          if (ev.type === 'enemyShieldBreak') this.spawnRingVertical(p, 0xffc45c, { r0: 0.35, r1: 0.9, life: 0.4, t0: t0 });
          break;
        }
        case 'slowed': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.25);
          this.spawnRing(p, 0x7dffcf, { r0: 0.25, r1: 0.65, life: 0.35, t0: t0, opacity: 0.7 });
          break;
        }
        case 'enemyDeath': {
          this.handleEnemyDeath(ev, now);
          break;
        }
        case 'enemyLeak': {
          const p = this.gw(ev.gx, ev.gz, ev.flying ? WORLD.FLY_Y : WORLD.Y_LANE + 0.3);
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), 0xff3a4e, { r0: 0.2, r1: ev.boss ? 4.5 : 1.8, life: 0.7, opacity: 0.9, t0: t0 });
          this.spawnBurst(p, 0xff4a5e, { count: 14, speed: 2.6, life: 0.6, size: 0.14, seed: ev.seq, t0: t0 });
          break;
        }
        case 'payload': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.35);
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), 0xd66bff, { r0: 0.25, r1: (ev.radius || 1.75) * CELL, life: 0.65, opacity: 0.9, t0: t0 });
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), 0xff8a3c, { r0: 0.15, r1: (ev.radius || 1.75) * CELL * 0.7, life: 0.45, opacity: 0.85, t0: t0 });
          this.spawnBurst(p, 0xd66bff, { count: 22, speed: 3.0, life: 0.65, size: 0.15, seed: ev.seq, t0: t0 });
          this.spawnFlash(p, 0xd66bff, 22, 0.35);
          break;
        }
        case 'itemUse': {
          break;
        }
        case 'itemApplied': {
          this.handleItemApplied(ev, now);
          break;
        }
        case 'itemExpire': {
          if (ev.cells) {
            const c = ev.cells[0] ? this.state.cells.get(ev.cells[0]) : null;
            if (c) this.spawnRing(this.gw(c.x, c.z, 0.05), 0xffb35c, { r0: 0.3, r1: 2.2, life: 0.6, t0: t0 });
          }
          break;
        }
        case 'nodeIsolated': {
          const c = this.state ? this.state.cells.get(ev.key) : null;
          if (c) {
            const p = this.gw(c.x, c.z, WORLD.Y_NODE + 0.15);
            this.spawnRing(this.gw(c.x, c.z, WORLD.Y_LANE + 0.08), 0xff9a4a, { r0: 0.35, r1: 2.1, life: 0.65, opacity: 0.9, t0: t0 });
            this.spawnRingVertical(p, 0xffa64a, { r0: 0.35, r1: 1.1, life: 0.5, t0: t0 });
            this.spawnBurst(p, 0xffa64a, { count: 12, speed: 2.2, life: 0.5, size: 0.11, seed: ev.seq, t0: t0 });
          }
          break;
        }
        case 'nodeCooldown': {
          break;
        }
        case 'isolatorRemove': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_NODE + 0.25);
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), ev.reason === 'destroyed' ? 0xff5a4a : 0xffb35c, { r0: 0.25, r1: 1.7, life: 0.55, t0: t0 });
          if (ev.reason === 'destroyed') this.spawnExplosion(p, 0xff7a4a, { count: 16, speed: 3.0, ring: 1.8, seed: ev.seq, t0: t0 });
          break;
        }
        case 'isolatorHit': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_NODE + 0.25);
          this.spawnBurst(p, 0xffb36a, { count: 7, speed: 2.0, life: 0.35, size: 0.1, seed: ev.seq, t0: t0 });
          break;
        }
        case 'enemyShieldBreak':
          break;
        case 'routeChange': {
          // pulse at changed entrance starts & exits, handled when routes rebuild
          if (ev.changed) for (const ch of ev.changed) {
            const p = ch.path && ch.path.length ? ch.path[Math.min(ch.path.length - 1, Math.floor(ch.path.length / 2))] : null;
            if (p) { const c = this.state.cells.get(p); if (c) { this.spawnRing(this.gw(c.x, c.z, WORLD.Y_LANE + 0.05), 0x8fe9ff, { r0: 0.3, r1: 1.5, life: 0.6, opacity: 0.8, t0: t0 }); } }
          }
          break;
        }
        case 'bossPhase': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.5);
          const color = ev.kind === 'boss_zheying' ? (ev.phase >= 2 ? 0xff3a4e : 0xffb14a) : (ev.kind === 'boss_shenlou' ? 0xc46bff : 0xff4a5e);
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), color, { r0: 0.4, r1: 5.0, life: 0.9, opacity: 0.95, t0: t0 });
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), 0xffffff, { r0: 0.2, r1: 2.6, life: 0.6, opacity: 0.75, t0: t0 });
          this.spawnBurst(p, color, { count: 34, speed: 4.0, life: 0.9, size: 0.17, seed: ev.seq, t0: t0 });
          this.spawnFlash(p, color, 38, 0.6);
          break;
        }
        case 'bossSummon': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.4);
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), ev.kind === 'trojan' ? 0xc46bff : 0xff6a4a, { r0: 0.3, r1: 3.4, life: 0.65, opacity: 0.85, t0: t0 });
          this.spawnBurst(p, ev.kind === 'trojan' ? 0xc46bff : 0xff6a4a, { count: 20, speed: 2.8, life: 0.6, size: 0.13, seed: ev.seq, t0: t0 });
          break;
        }
        case 'bossStrike': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_NODE + 0.3);
          this.spawnBeam(this.gw(ev.gx, ev.gz, 6.5), p, 0xff5a3c, 0.28, 0.75, { t0: t0, opacity: 0.75, taper: true });
          this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), 0xff5a3c, { r0: 0.3, r1: 3.2, life: 0.8, opacity: 0.95, t0: t0 });
          this.spawnExplosion(p, 0xff6a3c, { count: 30, speed: 4.4, ring: 2.8, seed: ev.seq, t0: t0, flash: 36 });
          break;
        }
        case 'bossBlockAppear': {
          const mid = ev.cells && ev.cells.length ? this.avgGrid(ev.cells) : { x: ev.x, z: ev.z };
          const p = this.gw(mid.x, mid.z, WORLD.Y_LANE + 0.25);
          this.spawnRing(this.gw(mid.x, mid.z, WORLD.Y_LANE + 0.08), ev.kind === 'blackhole' ? 0xa45cff : 0xff4a4a, { r0: 0.3, r1: 3.0, life: 0.7, opacity: 0.9, t0: t0 });
          this.spawnBurst(p, ev.kind === 'blackhole' ? 0xa45cff : 0xff4a4a, { count: 22, speed: 3.2, life: 0.7, size: 0.15, seed: ev.seq, t0: t0 });
          this.spawnFlash(p, ev.kind === 'blackhole' ? 0xa45cff : 0xff4a4a, 28, 0.55);
          break;
        }
        case 'bossBlockGone': {
          const mid = ev.cells && ev.cells.length ? this.avgGrid(ev.cells) : { x: ev.gx, z: ev.gz };
          this.spawnRing(this.gw(mid.x, mid.z, WORLD.Y_LANE + 0.08), 0x9fe8ff, { r0: 0.4, r1: 2.4, life: 0.6, opacity: 0.7, t0: t0 });
          break;
        }
        case 'bossStormWarn': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.1);
          this.spawnRing(p, 0xc46bff, { r0: 0.4, r1: (ev.radius || 5.5) * CELL, life: ev.until - t0, opacity: 0.55, t0: t0 });
          break;
        }
        case 'routeStorm': {
          const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08);
          this.spawnRing(p, 0xd06bff, { r0: 0.4, r1: (ev.radius || 5.5) * CELL * 1.15, life: 0.85, opacity: 0.95, t0: t0 });
          this.spawnRing(p, 0x6fd8ff, { r0: 0.3, r1: (ev.radius || 5.5) * CELL * 0.8, life: 0.65, opacity: 0.8, t0: t0 });
          this.spawnBurst(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.6), 0xd06bff, { count: 36, speed: 4.6, life: 0.9, size: 0.16, seed: ev.seq, t0: t0 });
          this.spawnFlash(p.clone().setY(p.y + 1), 0xd06bff, 42, 0.6);
          break;
        }
        case 'telegraph': {
          // persistent view handled in syncTelegraphs
          break;
        }
      }
    }

    avgGrid(cells) {
      let x = 0, z = 0, n = 0;
      for (const k of cells) { const c = this.state.cells.get(k); if (c) { x += c.x; z += c.z; n++; } }
      return n ? { x: x / n, z: z / n } : { x: 0, z: 0 };
    }
    cellTypeAtKey(key) {
      if (this.state && this.state.cells.get(key)) return this.state.cells.get(key).type;
      const c = this.mapView.cells && this.mapView.cells.get(key); return c ? c.type : 'lane';
    }

    handleTowerShoot(ev, now) {
      const W = this.mapView.W, H = this.mapView.H;
      const t = this.state.towers.get(ev.towerId);
      const cellType = t ? t.cellType : 'platform';
      const baseY = CG.gridY(cellType);
      const from = this.gw(ev.gx, ev.gz, baseY + (ev.kind === 'interceptor' ? 0.56 : (ev.kind === 'sandbox' ? 0.5 : 0.66)));
      if (ev.style === 'pierce') {
        const fx = Math.cos(ev.facing), fz = Math.sin(ev.facing);
        const len = (ev.range || 5) * CELL + 0.25;
        const end = new T.Vector3(from.x + fx * len, baseY + 0.56, from.z + fz * len);
        this.spawnBeam(from, end, 0x8ff2ff, 0.085, 0.22, { opacity: 0.95 });
        this.spawnBeam(from, end, 0xffc26a, 0.03, 0.16, { opacity: 0.95 });
        this.spawnFlash(from, 0x8ff2ff, 22, 0.18);
        for (const id of (ev.targetIds || [])) {
          const e = this.state.enemies.get(id); if (!e) continue;
          const p = this.gw(e.x, e.z, e.flying ? WORLD.FLY_Y + 0.15 : WORLD.Y_LANE + 0.36);
          this.spawnBurst(p, 0xffd27a, { count: 11, speed: 2.8, life: 0.45, size: 0.12, seed: ev.seq + id.length, t0: now });
          this.spawnRingVertical(p, 0xffc26a, { r0: 0.15, r1: 0.55, life: 0.25, t0: now });
        }
      } else if (ev.style === 'interceptor' || ev.style === 'suppress') {
        const tx = t ? t.gx : ev.gx, tz = t ? t.gz : ev.gz;
        const faceDir = t ? { x: Math.cos(t.facing), z: Math.sin(t.facing) } : { x: 0, z: 1 };
        const muzzle = new T.Vector3(from.x + faceDir.x * 0.38, from.y, from.z + faceDir.z * 0.38);
        const e = ev.targetId ? this.state.enemies.get(ev.targetId) : null;
        const to = e ? this.gw(e.x, e.z, e.flying ? WORLD.FLY_Y + 0.1 : WORLD.Y_LANE + 0.34) : new T.Vector3(ev.tx ? (ev.tx - (W - 1) / 2) * CELL : 0, baseY + 0.5, 0);
        if (ev.style === 'suppress') {
          for (let k = 0; k < 3; k++) { const off = (k - 1) * 0.04; this.spawnTracer(muzzle.clone().add(new T.Vector3(0, off, 0)), to, 0x8dffd6, { size: 0.075, life: 0.1 + k * 0.018, t0: now, onArrive: k === 2 ? () => { this.spawnRingVertical(to, 0x8dffd6, { r0: 0.12, r1: 0.5, life: 0.25, t0: now + 0.14 }); } : null }); }
        } else {
          this.spawnTracer(muzzle, to, 0x8ff2ff, { size: 0.12, life: 0.13, t0: now, trail: 0x5fe7ff, onArrive: () => { this.spawnRingVertical(to, 0x8ff2ff, { r0: 0.12, r1: 0.55, life: 0.26, t0: now + 0.13 }); this.spawnBurst(to, 0x8ff2ff, { count: 8, speed: 2.2, life: 0.35, size: 0.1, seed: ev.seq, t0: now + 0.13 }); } });
        }
        this.spawnFlash(muzzle, 0x8ff2ff, 18, 0.15);
      } else if (ev.style === 'sandbox') {
        const c = this.gw(ev.gx, ev.gz, baseY + 0.05);
        this.spawnRing(c, 0xc08cff, { r0: 0.15, r1: (ev.radius || 2.5) * CELL, life: 0.62, opacity: 0.85, t0: now, y: 0.07 });
        this.spawnRing(c, 0x8fe9ff, { r0: 0.1, r1: (ev.radius || 2.5) * CELL * 0.72, life: 0.48, opacity: 0.7, t0: now, y: 0.07 });
        this.spawnRingVertical(from, 0xc08cff, { r0: 0.25, r1: 1.1, life: 0.42, t0: now });
        for (const id of (ev.targets || [])) {
          const e = this.state.enemies.get(id); if (!e) continue;
          const p = this.gw(e.x, e.z, WORLD.Y_LANE + 0.34);
          this.spawnTracer(from, p, 0xd0a0ff, { size: 0.07, life: 0.11, t0: now, onArrive: () => this.spawnBurst(p, 0xd0a0ff, { count: 5, speed: 1.6, life: 0.28, size: 0.08, seed: ev.seq + id.length, t0: now + 0.11 }) });
        }
      } else {
        // firewall
        const e = ev.targetId ? this.state.enemies.get(ev.targetId) : null;
        const to = e ? this.gw(e.x, e.z, WORLD.Y_LANE + 0.34) : new T.Vector3(from.x, from.y, from.z + 0.5);
        this.spawnTracer(from, to, 0xffb066, { size: 0.12, life: 0.11, t0: now, trail: 0xff8a3c, onArrive: () => { this.spawnBurst(to, 0xffb066, { count: 7, speed: 2.2, life: 0.32, size: 0.1, seed: ev.seq, t0: now + 0.11 }); this.spawnRingVertical(to, 0xffb066, { r0: 0.12, r1: 0.52, life: 0.24, t0: now + 0.11 }); } });
        this.spawnFlash(from, 0xffb066, 16, 0.14);
      }
    }
    handleEnemyDeath(ev, now) {
      const W = this.mapView.W, H = this.mapView.H;
      const y = ev.flying ? WORLD.FLY_Y : WORLD.Y_LANE;
      const pos = this.gw(ev.gx, ev.gz, y + (ev.boss ? 0.2 : 0.02));
      const def = C.ENEMY_TYPES[ev.kind];
      const color = ev.boss ? 0xff4a5e : (ev.kind === 'hotspot' ? 0x6fe8ff : (ev.kind === 'packer' ? 0xffb14a : 0xff6a6a));
      try {
        const model = M.buildEnemyModel(ev.kind);
        model.scale.setScalar((def.scale || 1) * (ev.boss ? 1.25 : 1));
        if (model.userData.rig) model.userData.rig.animate(now, { hidden: !!ev.hidden, phase: ev.phase || 0, frozen: false, moving: false, attacking: false }, 0);
        this.addGhost(model, pos, ev.boss ? 1.4 : 0.62, {
          scale: 1, rise: ev.boss ? 1.1 : 0.45, grow: ev.boss ? 0.35 : 0.22, spin: ev.boss ? 0.5 : 1.6,
          rig: (rig, n, dt, k) => { if (rig.animate) rig.animate(n, { hidden: !!ev.hidden, phase: ev.phase || 0, frozen: true, moving: false, attacking: false }, dt); }
        });
      } catch (e) { /* ignore ghost errors */ }
      if (ev.boss) {
        this.spawnExplosion(pos.clone().add(new T.Vector3(0, 0.5, 0)), color, { count: 60, speed: 5.8, ring: 6.0, size: 0.24, seed: ev.seq, t0: now, flash: 50 });
        this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), 0xffd36b, { r0: 0.4, r1: 7.5, life: 1.2, opacity: 0.9, t0: now });
        this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), 0xffffff, { r0: 0.3, r1: 4.5, life: 0.8, opacity: 0.8, t0: now });
      } else {
        this.spawnBurst(pos, color, { count: ev.kind === 'flood' ? 22 : 14, speed: ev.kind === 'flood' ? 3.2 : 2.6, life: 0.55, size: 0.13, seed: ev.seq, t0: now });
        this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.07), color, { r0: 0.15, r1: ev.kind === 'flood' ? 1.6 : 0.95, life: 0.42, opacity: 0.7, t0: now });
      }
      if (ev.bounty) {
        const p = this.gw(ev.gx, ev.gz, y + 0.35);
        this.spawnBurst(p, 0x7dffcf, { count: 5, speed: 1.2, life: 0.55, size: 0.09, seed: ev.seq, t0: now, gravity: -0.4 });
      }
    }
    handleItemApplied(ev, now) {
      if (ev.itemId === 'emergency_isolator') {
        const p = this.gw(ev.gx, ev.gz, WORLD.Y_NODE + 0.2);
        this.spawnRing(this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08), 0xffa64a, { r0: 0.3, r1: 2.4, life: 0.65, opacity: 0.9, t0: now });
        this.spawnRingVertical(p, 0xffa64a, { r0: 0.3, r1: 1.2, life: 0.5, t0: now });
        this.spawnBurst(p, 0xffa64a, { count: 14, speed: 2.4, life: 0.5, size: 0.12, seed: ev.seq, t0: now });
      } else if (ev.itemId === 'protocol_downgrade') {
        const p = this.gw(ev.gx, ev.gz, WORLD.Y_LANE + 0.08);
        this.spawnRing(p, 0xffb35c, { r0: 0.3, r1: (ev.radius || 2.25) * CELL, life: 0.75, opacity: 0.95, t0: now });
        this.spawnRing(p, 0xfff0c0, { r0: 0.2, r1: (ev.radius || 2.25) * CELL * 0.72, life: 0.55, opacity: 0.75, t0: now });
        this.spawnBurst(p.clone().add(new T.Vector3(0, 0.45, 0)), 0xffb35c, { count: 26, speed: 2.8, life: 0.8, size: 0.13, seed: ev.seq, t0: now });
        this.spawnFlash(p, 0xffb35c, 26, 0.5);
      } else if (ev.itemId === 'backup_restore') {
        const t = this.state.towers.get(ev.target); const c = t ? t : (this.state.towers.get(ev.targetId) || null);
        if (!t) {
          // target is towerId; lookup via towerViews if removed
          const tv = this.towerViews.get(ev.target);
          if (tv) this.backupFx(tv.data.gx, tv.data.gz, tv.cellType, ev, now);
          else if (ev.gx != null) this.backupFx(ev.gx, ev.gz, 'lane', ev, now);
        } else this.backupFx(t.gx, t.gz, t.cellType, ev, now);
      }
    }
    backupFx(gx, gz, cellType, ev, now) {
      const p = this.gw(gx, gz, CG.gridY(cellType) + 0.05);
      this.spawnRing(p, 0x7dffaf, { r0: 0.2, r1: 1.7, life: 0.65, opacity: 0.9, t0: now });
      this.spawnBeam(p.clone().setY(p.y + 2.0), p.clone().setY(p.y + 0.2), 0x7dffaf, 0.1, 0.65, { t0: now, opacity: 0.6, taper: true });
      this.spawnBurst(p.clone().add(new T.Vector3(0, 0.5, 0)), 0x7dffaf, { count: 18, speed: 2.0, life: 0.65, size: 0.11, seed: ev.seq, t0: now, gravity: -1.4 });
    }

    /* ================================================================ */
    /* Battle sync                                                       */
    /* ================================================================ */
    sync(engine, opts) {
      opts = opts || {};
      const state = engine.state; this.engine = engine; this.state = state;
      const now = state.simTime;
      if (this.lastSyncSim == null || now < this.lastSyncSim - 0.01) this.lastSyncSim = now;
      let dtSim = now - this.lastSyncSim; this.lastSyncSim = now;
      if (dtSim < 0) dtSim = 0;
      this.syncDt = dtSim;
      this.consumeEvents(now);
      this.mapView.update(now, dtSim, state);
      this.syncTowers(state, now, dtSim);
      this.syncEnemies(state, now, dtSim);
      this.syncIsolators(state, now, dtSim);
      this.syncDowngrades(state, now, dtSim);
      this.syncBossBlocks(state, now, dtSim);
      this.syncTelegraphs(state, now, dtSim);
      this.syncNodes(state, now, dtSim);
      this.syncRoutes(state, now, dtSim);
      this.syncSelection(state, now, dtSim);
      this.syncRelations(state, now, dtSim);
      this.updateEffects(now, dtSim);
      this.updateCamera(opts.realDt != null ? opts.realDt : dtSim);
      this.syncBillboards();
    }

    towerBarHeight(type, level, cellType) {
      const base = { firewall: 1.02, honeypot: 1.28, gateway: 1.16, interceptor: 1.16, sandbox: 1.16, repair: 1.38 };
      return (base[type] || 1.2) + (level >= 2 ? 0.12 : 0);
    }

    syncTowers(state, now, dt) {
      const W = this.mapView.W, H = this.mapView.H;
      const seen = new Set();
      for (const t of state.towers.values()) {
        if (!t.alive) continue;
        seen.add(t.id);
        let v = this.towerViews.get(t.id);
        const cellType = t.cellType;
        const baseY = CG.gridY(cellType);
        if (!v) {
          const root = new T.Group(); this.entityRoot.add(root);
          const bar = M.createHealthBar(0.98, { friend: true }); bar.visible = true; this.overlayRoot.add(bar);
          v = { root: root, model: null, data: t, type: t.type, level: -1, branch: null, cellType: cellType, bar: bar, shield: null, encGroup: null, trapGlowUntil: 0, skillGlowUntil: 0 };
          this.towerViews.set(t.id, v);
        }
        v.data = t; v.cellType = cellType;
        const wp = CG.gridToWorld(t.gx, t.gz, W, H);
        v.root.position.set(wp.x, baseY, wp.z);
        const rot = t.type === 'interceptor' ? -t.facing : (PI / 2 - t.facing);
        v.root.rotation.y = rot;
        if (!v.model || v.level !== t.level || v.branch !== t.branch) {
          if (v.model) { v.root.remove(v.model); M.disposeRoot(v.model); }
          v.model = M.buildTowerModel(t.type, t.level, t.branch);
          v.root.add(v.model);
          v.level = t.level; v.branch = t.branch;
        }
        if (!v.shield) {
          v.shield = M.makeShieldDome(0.58, 0x6fd8ff); v.shield.position.y = 0.42; v.shield.scale.y = 0.82; v.root.add(v.shield);
        }
        if (!v.encGroup) {
          const eg = new T.Group(); eg.position.y = 0.55;
          for (let i = 0; i < 2; i++) {
            const tor = new T.Mesh(M.geoms.gTorus(0.42 + i * 0.08, 0.025, 6, 24), new T.MeshBasicMaterial({ color: i ? 0xff58b0 : 0xb966ff, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
            tor.rotation.x = 1.05 + i * 0.55; tor.rotation.y = i * 0.7; tor.userData.i = i; eg.add(tor);
          }
          for (let i = 0; i < 3; i++) {
            const a = i / 3 * PI * 2;
            const cube = new T.Mesh(M.geoms.gBox(0.1, 0.12, 0.06), new T.MeshBasicMaterial({ color: 0xf2c1ff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false })); cube.position.set(Math.cos(a) * 0.38, 0.1 + Math.sin(a * 2) * 0.12, Math.sin(a) * 0.38); eg.add(cube);
          }
          v.encGroup = eg; v.root.add(eg);
        }
        const enc = this.engine.isTowerEncrypted(t);
        v.shield.visible = t.shield > 0.5 && t.shieldUntil > now;
        if (v.shield.visible) { v.shield.rotation.y += dt * 0.5; v.shield.material.opacity = 0.42 + 0.12 * Math.sin(now * 3 + t.gx); v.shield.scale.setScalar(1 + 0.02 * Math.sin(now * 2.4)); }
        v.encGroup.visible = enc;
        if (enc) { for (const ch of v.encGroup.children) { if (ch.userData.i != null) { ch.rotation.z += dt * (0.8 + ch.userData.i * 0.5); } else { ch.rotation.y += dt * 1.4; } } }
        if (v.model.userData.rig) {
          const anyTrap = v.type === 'honeypot' && Array.from(state.enemies.values()).some((e) => !e.dead && e.trappedBy === t.id && e.trapUntil > now);
          v.model.userData.rig.animate(now, { recoilUntil: t.recoilUntil || 0, encrypted: enc, trapGlow: anyTrap, skillGlow: v.skillGlowUntil > now }, dt);
        }
        // bar
        v.bar.position.set(wp.x, baseY + this.towerBarHeight(t.type, t.level, cellType), wp.z);
        v.bar.userData.bar.set(t.hp / t.maxHp, t.shield / t.maxHp, v.shield.visible);
        v.bar.visible = true;
      }
      for (const [id, v] of Array.from(this.towerViews.entries())) {
        if (seen.has(id)) continue;
        this.overlayRoot.remove(v.bar); M.disposeRoot(v.bar);
        this.entityRoot.remove(v.root); M.disposeRoot(v.root);
        this.towerViews.delete(id);
      }
    }

    enemyBarHeight(e) {
      const map = { worm: 0.62, flood: 0.86, trojan: 0.72, ransomware: 1.08, hotspot: 0.76, packer: 0.92 };
      if (e.boss) return e.kind === 'boss_zheying' ? 1.85 : (e.kind === 'boss_shenlou' ? 1.45 : 1.65);
      return (map[e.kind] || 0.8) * (e.def.scale || 1) * 0.92 + (e.flying ? 0.1 : 0);
    }

    applyGhostOpacity(model, hidden) {
      const flag = hidden ? 'ghostHidden' : 'ghostVisible';
      if (model.userData._ghostState === flag) return;
      model.userData._ghostState = flag;
      model.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (o.userData.noGhost) continue;
          if (m.userData._baseOp == null) { m.userData._baseOp = m.opacity; m.userData._baseTr = m.transparent; m.userData._baseDW = m.depthWrite; }
          if (hidden) { m.transparent = true; m.opacity = Math.min(m.userData._baseOp, 0.32); m.depthWrite = false; }
          else { m.transparent = m.userData._baseTr; m.opacity = m.userData._baseOp; m.depthWrite = m.userData._baseDW !== false; }
        }
      });
    }

    syncEnemies(state, now, dt) {
      const W = this.mapView.W, H = this.mapView.H;
      const seen = new Set();
      // decide a limited set of enemy health bars to keep the battlefield readable
      const barShow = new Set();
      const cands = [];
      for (const e of state.enemies.values()) {
        if (e.dead) continue;
        const sel = this._enemySelected(e.id);
        if (e.boss || sel) { barShow.add(e.id); continue; }
        if (e.hp >= e.maxHp - 0.5 && e.shield <= 0.5 && now - (e.lastHitAt || -10) > 1.6) continue;
        let pr = 10;
        if (e.blockedBy) pr += 40;
        if (e.mode === 'lured' || e.mode === 'assault') pr += 30;
        if (e.trapUntil > now) pr += 25;
        if (e.shield > 0.5) pr += 8;
        if ((e.killPriority || 0) > 0) pr += 1;
        pr += Math.max(0, 12 - Math.min(12, (now - (e.lastHitAt || -10)) * 4));
        cands.push({ id: e.id, pr: pr, last: e.lastHitAt || -10 });
      }
      cands.sort((a, b) => b.pr - a.pr || b.last - a.last);
      for (let i = 0; i < cands.length && i < 9; i++) barShow.add(cands[i].id);
      for (const e of state.enemies.values()) {
        if (e.dead) continue;
        seen.add(e.id);
        let v = this.enemyViews.get(e.id);
        const def = e.def;
        if (!v) {
          const root = new T.Group(); this.entityRoot.add(root);
          const model = M.buildEnemyModel(e.kind); model.scale.setScalar(def.scale || 1);
          root.add(model);
          const boss = !!e.boss;
          const shieldR = boss ? 0.95 : (e.kind === 'flood' ? 0.66 : (e.kind === 'packer' ? 0.56 : 0.45));
          const shield = M.makeShieldDome(shieldR, 0xffc45c); shield.position.y = 0.32; shield.scale.y = 0.8; shield.visible = false; root.add(shield);
          const bar = M.createHealthBar(boss ? 2.05 : (e.kind === 'flood' ? 0.9 : 0.7), { boss: boss }); bar.visible = false; this.overlayRoot.add(bar);
          // trap ring
          const trap = new T.Group(); trap.visible = false;
          const trMat = new T.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false });
          const tr = new T.Mesh(M.geoms.gRing(0.48, 0.6, 28), trMat); tr.rotation.x = -PI / 2; tr.position.y = 0.04; trap.add(tr);
          for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2; const post = new T.Mesh(M.geoms.gBox(0.035, 0.5, 0.035), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false })); post.position.set(Math.cos(a) * 0.42, 0.25, Math.sin(a) * 0.42); trap.add(post); }
          root.add(trap);
          v = { root: root, model: model, data: e, kind: e.kind, def: def, bar: bar, shield: shield, trap: trap, attackUntil: -1, hidden: null, lastPhase: -1, rotInit: false };
          this.enemyViews.set(e.id, v);
        }
        v.data = e;
        const laneOff = e.flying ? 0 : (e.boss ? 0.1 : 0.34) * (((e.flankSeed % 100) / 100) - 0.5);
        const vx = e.x + (-(e.dirZ || 0)) * laneOff, vz = e.z + (e.dirX || 0) * laneOff;
        const wp = CG.gridToWorld(vx, vz, W, H);
        const baseY = e.flying ? WORLD.FLY_Y : WORLD.Y_LANE;
        v.root.position.set(wp.x, baseY, wp.z);
        const targetRot = Math.atan2(e.dirX || 0, e.dirZ || 1);
        if (!v.rotInit) { v.root.rotation.y = targetRot; v.rotInit = true; }
        else if (dt > 0) v.root.rotation.y = lerpAngle(v.root.rotation.y, targetRot, 1 - Math.exp(-dt * 9));
        const frozen = e.trapUntil > now;
        const hidden = this.engine.isEnemyHidden(e);
        let phase = e.bossPhase || 0;
        if (v.kind === 'boss_zheying') {
          this.applyGhostOpacity(v.model, hidden);
        }
        const slow = (e.slowUntil > now) || this.engine.isEnemyOnOld(e, this.engine.getOldSet());
        const moving = e.mode === 'route' || e.mode === 'returning' || e.mode === 'lured' || e.mode === 'assault';
        if (v.model.userData.rig) v.model.userData.rig.animate(now, { hidden: hidden, phase: phase, frozen: frozen, moving: moving && !e.blockedBy, attacking: now < v.attackUntil, slow: slow }, dt);
        v.shield.visible = e.shield > 0.5;
        if (v.shield.visible) { v.shield.rotation.y += dt * 0.7; v.shield.material.opacity = 0.3 + 0.14 * Math.sin(now * 4 + e.flankSeed); }
        v.trap.visible = frozen;
        if (frozen) { v.trap.rotation.y += dt * 1.2; const s = 1 + 0.04 * Math.sin(now * 6); v.trap.scale.setScalar(s); }
        // health bar
        const showBar = barShow.has(e.id);
        v.bar.visible = showBar;
        if (showBar) {
          const topY = baseY + this.enemyBarHeight(e);
          v.bar.position.set(wp.x, topY, wp.z);
          v.bar.userData.bar.set(e.hp / e.maxHp, e.shieldMax > 0 ? e.shield / e.shieldMax : 0, e.shield > 0.5);
        }
      }
      for (const [id, v] of Array.from(this.enemyViews.entries())) {
        if (seen.has(id)) continue;
        this.overlayRoot.remove(v.bar); M.disposeRoot(v.bar);
        this.entityRoot.remove(v.root); M.disposeRoot(v.root);
        this.enemyViews.delete(id);
      }
    }
    _enemySelected(id) { return this.selected && this.selected.kind === 'enemy' && this.selected.id === id; }

    syncIsolators(state, now, dt) {
      const W = this.mapView.W, H = this.mapView.H;
      const seen = new Set();
      for (const iso of state.isolators.values()) {
        if (!iso.alive) continue; seen.add(iso.id);
        let v = this.isoViews.get(iso.id);
        if (!v) {
          const root = new T.Group(); this.entityRoot.add(root);
          const dark = M.mat(0x2a2d38, { metalness: 0.7, roughness: 0.32 }), orange = M.glowMat(0xffa43c, 2.3);
          root.add(M.M(M.geoms.gCyl(0.24, 0.28, 0.2, 8), M.mat(0x3c4250, { metalness: 0.7, roughness: 0.3 }), 0, 0.1, 0));
          root.add(M.M(M.geoms.gCyl(0.14, 0.18, 0.32, 8), dark, 0, 0.35, 0));
          root.add(M.M(M.geoms.gTorus(0.26, 0.025, 6, 24), orange, 0, 0.25, 0).rotateX(PI / 2));
          root.add(M.M(M.geoms.gTorus(0.18, 0.016, 6, 22), orange, 0, 0.42, 0).rotateX(PI / 2));
          const beacon = M.M(M.geoms.gOcta(0.1, 0), M.glowMat(0xffd27a, 2.5), 0, 0.66, 0); root.add(beacon);
          // vertical scan beam
          const beamMat = new T.MeshBasicMaterial({ color: 0xffa43c, transparent: true, opacity: 0.14, blending: T.AdditiveBlending, depthWrite: false });
          const beam = M.M(M.geoms.gCyl(0.16, 0.08, 0.8, 12), beamMat, 0, 1.05, 0); root.add(beam);
          const dome = M.makeShieldDome(0.5, 0xffa43c); dome.position.y = 0.16; dome.scale.y = 0.8; dome.material.opacity = 0.28; root.add(dome);
          const bar = M.createHealthBar(0.86, { friend: true }); this.overlayRoot.add(bar);
          v = { root: root, bar: bar, beacon: beacon, dome: dome, beam: beam, iso: iso };
          this.isoViews.set(iso.id, v);
        }
        const wp = CG.gridToWorld(iso.gx, iso.gz, W, H);
        v.root.position.set(wp.x, WORLD.Y_NODE, wp.z);
        v.beacon.rotation.y += dt * 1.6; v.beacon.position.y = 0.66 + Math.sin(now * 2.8) * 0.03;
        v.dome.rotation.y += dt * 0.6; v.beam.material.opacity = 0.1 + 0.07 * (0.5 + 0.5 * Math.sin(now * 3.2));
        const remaining = Math.max(0, iso.expiresAt - now);
        v.bar.position.set(wp.x, WORLD.Y_NODE + 1.1, wp.z);
        v.bar.userData.bar.set(iso.hp / iso.maxHp, remaining / C.ITEM_TYPES.emergency_isolator.duration, true);
      }
      for (const [id, v] of Array.from(this.isoViews.entries())) {
        if (seen.has(id)) continue;
        this.overlayRoot.remove(v.bar); M.disposeRoot(v.bar);
        this.entityRoot.remove(v.root); M.disposeRoot(v.root);
        this.isoViews.delete(id);
      }
    }

    makeDowngradeField(radius, color, opacity) {
      const r = radius * CELL;
      const g = new T.Group();
      const R = 256, cv = document.createElement('canvas'); cv.width = cv.height = R; const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, R, R);
      const grd = ctx.createRadialGradient(R / 2, R / 2, R * 0.1, R / 2, R / 2, R / 2);
      grd.addColorStop(0, 'rgba(255,170,80,0.20)'); grd.addColorStop(0.72, 'rgba(255,140,60,0.32)'); grd.addColorStop(1, 'rgba(255,170,80,0.0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(R / 2, R / 2, R / 2 - 2, 0, PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,100,.85)'; ctx.lineWidth = 2;
      for (let ring = 0; ring < 3; ring++) { const rr = R * (0.2 + ring * 0.14); ctx.setLineDash([10 + ring * 4, 8 + ring * 3]); ctx.beginPath(); ctx.arc(R / 2, R / 2, rr, 0, PI * 2); ctx.stroke(); }
      ctx.setLineDash([]);
      // hexes
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        const cx = 28 + x * 25 + (y % 2 ? 12 : 0), cy = 28 + y * 25; if (Math.hypot(cx - R / 2, cy - R / 2) > R / 2 - 18) continue;
        ctx.strokeStyle = 'rgba(255,170,80,.32)'; ctx.lineWidth = 1.5; ctx.beginPath();
        for (let i = 0; i < 6; i++) { const a = PI / 3 * i; const px = cx + Math.cos(a) * 9, py = cy + Math.sin(a) * 9; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.closePath(); ctx.stroke();
      }
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: opacity == null ? 0.9 : opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const plane = new T.Mesh(this.fxGeo.quad, mat); plane.rotation.x = -PI / 2; plane.scale.set(r * 2, r * 2, 1); plane.position.y = 0.04; plane.renderOrder = 9; g.add(plane);
      const ringMat = new T.MeshBasicMaterial({ color: color || 0xffb35c, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const ring = new T.Mesh(this.fxGeo.ringThin, ringMat); ring.rotation.x = -PI / 2; ring.scale.set(r, r, 1); ring.position.y = 0.05; ring.renderOrder = 10; g.add(ring);
      // vertical edge glow posts
      const postMat = new T.MeshBasicMaterial({ color: 0xffc06b, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false });
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; const post = new T.Mesh(this.fxGeo.cyl, postMat); post.scale.set(0.025, 0.34, 0.025); post.position.set(Math.cos(a) * r * 0.93, 0.2, Math.sin(a) * r * 0.93); g.add(post); }
      g.userData = { plane: plane, ring: ring, planeMat: mat, ringMat: ringMat };
      return g;
    }

    syncDowngrades(state, now, dt) {
      const W = this.mapView.W, H = this.mapView.H, seen = new Set();
      for (const d of state.downgrades.values()) {
        if (!d.alive) continue; seen.add(d.id);
        let v = this.dgViews.get(d.id);
        if (!v) {
          const wp = CG.gridToWorld(d.gx, d.gz, W, H);
          const g = this.makeDowngradeField(d.radius, 0xffb35c, 0.9); g.position.set(wp.x, WORLD.Y_LANE + 0.07, wp.z);
          this.dgRoot.add(g); v = { group: g, data: d }; this.dgViews.set(d.id, v);
        }
        const t = now - d.created, rem = d.expiresAt - now;
        const ud = v.group.userData;
        v.group.rotation.y = t * 0.18;
        ud.planeMat.opacity = 0.75 + 0.16 * Math.sin(now * 3.1 + d.gx);
        ud.ringMat.opacity = (0.65 + 0.25 * Math.sin(now * 4.2)) * Math.min(1, rem / 2.0);
        ud.plane.rotation.z = 0;
        if (rem < 2.2) { v.group.scale.setScalar(0.85 + 0.15 * (rem / 2.2)); }
      }
      for (const [id, v] of Array.from(this.dgViews.entries())) {
        if (seen.has(id)) continue;
        this.dgRoot.remove(v.group); M.disposeRoot(v.group); this.dgViews.delete(id);
      }
    }

    syncBossBlocks(state, now, dt) {
      const sig = Array.from(state.bossBlocks.values()).filter((b) => b.alive).map((b) => b.id + ':' + b.cells.join('|')).join(';');
      if (sig !== this.bbSig) {
        for (const ch of Array.from(this.blockRoot.children)) { this.blockRoot.remove(ch); M.disposeRoot(ch); }
        this.bbViews.clear(); this.bbSig = sig;
        for (const b of state.bossBlocks.values()) {
          if (!b.alive) continue;
          const g = new T.Group(); this.blockRoot.add(g);
          const isBH = b.kind === 'blackhole';
          const color = isBH ? 0x9b5cff : 0xff4a4a;
          const cells = b.cells.map((k) => state.cells.get(k)).filter(Boolean);
          // merge center for visual
          let cx = 0, cz = 0; for (const c of cells) { cx += c.x; cz += c.z; } cx /= cells.length; cz /= cells.length;
          const wp = CG.v3 ? null : CG.gridToWorld(cx, cz, this.mapView.W, this.mapView.H);
          g.position.set(wp.x, 0, wp.z);
          const parts = [];
          for (const c of cells) {
            const cp = CG.gridToWorld(c.x, c.z, this.mapView.W, this.mapView.H);
            const local = new T.Group(); local.position.set(cp.x - wp.x, 0, cp.z - wp.z); g.add(local);
            // ground hazard pad
            const padMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            const pad = new T.Mesh(this.fxGeo.quad, padMat); pad.rotation.x = -PI / 2; pad.scale.set(CELL * 0.92, CELL * 0.92, 1); pad.position.y = 0.12; local.add(pad);
            if (isBH) {
              // swirling dark orb with purple rings
              const orb = new T.Mesh(this.fxGeo.sphere, new T.MeshBasicMaterial({ color: 0x12061f })); orb.scale.setScalar(0.75); orb.position.y = 0.55; local.add(orb);
              const orbGlow = new T.Mesh(this.fxGeo.sphere, new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.42, blending: T.AdditiveBlending, depthWrite: false })); orbGlow.scale.setScalar(1.05); local.add(orbGlow);
              for (let r = 0; r < 2; r++) { const ringM = new T.Mesh(M.geoms.gTorus(0.48, 0.035, 6, 24), new T.MeshBasicMaterial({ color: r ? 0xff6bff : color, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false })); ringM.position.y = 0.5 + r * 0.15; ringM.rotation.x = 1.1 + r * 0.5; ringM.userData.i = r; local.add(ringM); parts.push(ringM); }
              for (let k = 0; k < 4; k++) { const a = k / 4 * PI * 2; const spike = new T.Mesh(this.fxGeo.cone, new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false })); spike.scale.set(0.08, 0.7, 0.08); spike.position.set(Math.cos(a) * 0.4, 0.45, Math.sin(a) * 0.4); spike.rotation.z = Math.cos(a) * 0.5; spike.rotation.x = -Math.sin(a) * 0.5; local.add(spike); }
            } else {
              // ring lock: red barrier cage
              const boxMat = new T.MeshBasicMaterial({ color: 0xff4a5a, transparent: true, opacity: 0.26, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
              const cube = new T.Mesh(M.geoms.gBox(CELL * 0.82, 0.95, CELL * 0.82), boxMat); cube.position.y = 0.5; local.add(cube);
              const frame = new T.LineSegments(new T.EdgesGeometry(M.geoms.gBox(CELL * 0.84, 0.96, CELL * 0.84)), new T.LineBasicMaterial({ color: 0xff6a6a, transparent: true, opacity: 0.9 })); frame.position.y = 0.5; local.add(frame);
              const glyph = new T.Group(); glyph.position.y = 0.95; glyph.add(new T.Mesh(M.geoms.gBox(0.24, 0.2, 0.08), M.glowMat(0xff5a5a, 2.2))); const sh = new T.Mesh(M.geoms.gTorus(0.1, 0.035, 6, 18, PI), M.glowMat(0xff5a5a, 2.0)); sh.position.y = 0.12; glyph.add(sh); local.add(glyph);
              parts.push(cube);
            }
          }
          this.bbViews.set(b.id, { group: g, kind: b.kind, parts: parts, block: b });
        }
      }
      for (const v of this.bbViews.values()) {
        if (!v.block.alive || v.block.expiresAt <= now) { v.group.visible = false; continue; }
        v.group.visible = true;
        const pulse = 0.5 + 0.5 * Math.sin(now * 5.5 + v.block.cells.length);
        if (v.kind === 'blackhole') {
          v.group.rotation.y = now * 1.2;
          v.group.children.forEach((local, idx) => {
            local.children.forEach((ch, ci) => {
              if (ch.userData && ch.userData.i != null) { ch.rotation.z = now * (1.2 + ci * 0.4) * (ci ? -1 : 1); ch.scale.setScalar(1 + 0.15 * Math.sin(now * 5 + ci)); }
              if (ch.material && ch.material.color && ch.material.color.getHex() === 0x9b5cff) ch.rotation.y += dt * 1.2;
            });
          });
        } else {
          const rem = v.block.expiresAt - now;
          v.group.children.forEach((local) => { local.children.forEach((ch) => { if (ch.isMesh && ch.material && ch.material.transparent) ch.material.opacity = 0.18 + 0.18 * pulse + (rem < 1.5 ? 0.15 : 0); }); });
        }
      }
    }

    syncTelegraphs(state, now, dt) {
      const sig = state.telegraphs.map((tg) => tg.id + ':' + tg.kind + ':' + (tg.cells || []).join('|')).join(';');
      if (sig !== this.tgSig) {
        for (const ch of Array.from(this.teleRoot.children)) { this.teleRoot.remove(ch); M.disposeRoot(ch); }
        this.tgViews.clear(); this.tgSig = sig;
        for (const tg of state.telegraphs) {
          const g = new T.Group(); this.teleRoot.add(g);
          const color = new T.Color(tg.color || '#ff5a4a').getHex();
          const cells = (tg.cells || []).map((k) => state.cells.get(k)).filter(Boolean);
          const parts = [];
          if (cells.length) for (const c of cells) {
            const cp = CG.gridToWorld(c.x, c.z, this.mapView.W, this.mapView.H);
            const local = new T.Group(); local.position.set(cp.x, 0, cp.z); g.add(local);
            // ground hazard marker: diamond + shrinking square + ring
            const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            const sq = new T.Mesh(this.fxGeo.quad, mat); sq.rotation.x = -PI / 2; sq.rotation.z = PI / 4; sq.position.y = 0.14; local.add(sq);
            const ringMat = new T.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            const ring = new T.Mesh(this.fxGeo.ring, ringMat); ring.rotation.x = -PI / 2; ring.position.y = 0.15; local.add(ring);
            const pillarMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            const pillar = new T.Mesh(this.fxGeo.cyl, pillarMat); pillar.scale.set(0.42, 2.0, 0.42); pillar.position.y = 1.1; local.add(pillar);
            const ex = new T.Group(); ex.position.y = 0.8; for (let i = 0; i < 2; i++) { const bar = new T.Mesh(this.fxGeo.box, M.glowMat(0xffe08a, 2.4)); bar.scale.set(0.11, 0.5, 0.11); bar.rotation.z = i ? 0.6 : -0.6; ex.add(bar); } ex.position.y = 1.25; local.add(ex);
            parts.push({ local: local, sq: sq, ring: ring, pillar: pillar, mat: mat, ringMat: ringMat, ex: ex, cell: true });
          }
          if (tg.radius) {
            const cp = CG.gridToWorld(tg.gx, tg.gz, this.mapView.W, this.mapView.H);
            const local = new T.Group(); local.position.set(cp.x, 0, cp.z); g.add(local);
            const ringMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            const ring = new T.Mesh(this.fxGeo.ringThin, ringMat); ring.rotation.x = -PI / 2; ring.position.y = 0.16; ring.scale.setScalar(tg.radius * CELL); local.add(ring);
            parts.push({ local: local, ring: ring, ringMat: ringMat, radius: true });
          }
          const center = cells.length ? this.avgGrid(tg.cells) : { x: tg.gx, z: tg.gz };
          const cp = CG.gridToWorld(center.x, center.z, this.mapView.W, this.mapView.H);
          const label = M.makeLabelSprite(tg.label || '预警', { color: tg.color || '#ff6a4a', scale: 1.75 });
          label.position.set(cp.x, 2.15, cp.z); g.add(label);
          this.tgViews.set(tg.id, { group: g, parts: parts, label: label, tg: tg });
        }
      }
      for (const [id, v] of this.tgViews.entries()) {
        const tg = v.tg;
        if (!state.telegraphs.includes(tg)) { v.group.visible = false; continue; }
        const dur = Math.max(0.1, tg.until - tg.start), rem = Math.max(0, tg.until - now), p = 1 - rem / dur;
        v.group.visible = true;
        for (const part of v.parts) {
          if (part.cell) {
            const pulse = 0.5 + 0.5 * Math.sin(now * (8 + p * 14));
            const s = CELL * (0.72 + 0.18 * pulse);
            part.sq.scale.set(s, s, 1); part.sq.material.opacity = 0.32 + 0.35 * pulse;
            part.ring.scale.setScalar(0.35 + 0.35 * p + 0.05 * pulse); part.ringMat.opacity = 0.6 + 0.35 * pulse;
            part.pillar.material.opacity = 0.08 + 0.16 * pulse + 0.1 * p; part.pillar.scale.y = 2.0 + 0.5 * p;
            part.ex.rotation.y = now * 2.2; part.ex.scale.setScalar(1 + 0.12 * pulse);
          } else if (part.radius) {
            part.ringMat.opacity = 0.32 + 0.3 * (0.5 + 0.5 * Math.sin(now * 8)); part.ring.scale.setScalar(tg.radius * CELL * (0.75 + 0.25 * p + 0.02 * Math.sin(now * 7)));
          }
        }
        v.label.position.y = 2.15 + Math.sin(now * 4) * 0.05;
      }
    }

    syncNodes(state, now, dt) {
      for (const nv of this.mapView.nodeViews.values()) {
        const key = nv.key;
        const cell = nv.cell;
        const tower = this.engine.towerAt(key);
        const iso = this.engine.isolatorAt(key);
        const playerIso = !!this.engine.playerIsolationSource(key);
        const bossBlocked = this.engine.isNodeBossBlocked(key);
        const isolated = playerIso || bossBlocked;
        const cooldown = this.engine.getNodeCooldown(key);
        const occupied = !!(tower || iso);
        nv.coreGroup.visible = !occupied && !isolated;
        nv.dome.visible = isolated;
        nv.lock.visible = isolated && playerIso;
        nv.cage.visible = bossBlocked;
        nv.cdRing.visible = cooldown > 0.01 && !isolated;
        const baseCol = isolated ? (bossBlocked ? 0xff3a4a : 0xff9a3c) : (cooldown > 0.01 ? 0xffb14a : (cell.id === nv.key ? 0x5fe7ff : 0x5fe7ff));
        nv.ringMat.color.setHex(baseCol); nv.ringMat.emissive.setHex(baseCol);
        const pulse = 0.5 + 0.5 * Math.sin(now * (isolated ? 5.5 : 2.2) + nv.pos.x);
        nv.ringMat.emissiveIntensity = isolated ? 2.4 + pulse * 1.0 : (cooldown > 0.01 ? 1.4 + pulse * 0.8 : 1.7 + pulse * 0.4);
        nv.socketMat.color.setHex(baseCol); nv.socketMat.emissive.setHex(baseCol); nv.socketMat.emissiveIntensity = isolated ? 2.6 : 1.4;
        if (nv.dome.visible) {
          nv.dome.material.color.setHex(bossBlocked ? 0xff3a4a : 0xff9a3c);
          nv.dome.material.opacity = 0.22 + 0.1 * pulse;
          nv.dome.rotation.y += dt * 0.5;
          nv.dome.scale.set(1 + 0.02 * Math.sin(now * 4), 0.82, 1 + 0.02 * Math.sin(now * 4));
        }
        if (nv.cdRing.visible) {
          nv.cdMat.opacity = 0.45 + 0.35 * pulse;
          nv.cdRing.rotation.z += dt * 0.9;
          const total = C.NODE_COOLDOWN; const k = Math.min(1, cooldown / total);
          nv.cdRing.scale.setScalar(0.85 + 0.15 * k);
        }
        if (nv.lock.visible) { nv.lock.rotation.y = Math.sin(now * 2) * 0.25; nv.lock.position.y = 0.68 + Math.sin(now * 3 + nv.pos.x) * 0.04; }
        if (nv.cage.visible) { nv.cage.rotation.y += dt * 0.8; nv.cage.scale.setScalar(1 + 0.04 * Math.sin(now * 6)); }
        nv._direct = true;
        if (isolated) { nv.ringA.rotation.z -= dt * 1.4; nv.ringB.rotation.z += dt * 1.1; }
      }
    }

    /* ---------------- Routes ---------------- */
    routePoints(path, offset) {
      const pts = [];
      for (let i = 0; i < path.length; i++) {
        const c = this.state.cells.get(path[i]); if (!c) continue;
        const p = CG.gridToWorld(c.x, c.z, this.mapView.W, this.mapView.H);
        pts.push(new T.Vector3(p.x, WORLD.Y_LANE + 0.125 + offset, p.z));
      }
      return pts;
    }
    makeRouteCurve(pts) {
      if (pts.length < 2) return null;
      return new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.08);
    }
    buildRouteLayer(path, color, opts) {
      opts = opts || {};
      const pts = this.routePoints(path, opts.offset || 0);
      if (pts.length < 2) return null;
      const curve = this.makeRouteCurve(pts);
      const segs = Math.max(20, pts.length * 7);
      const geo = new T.TubeGeometry(curve, segs, opts.radius || 0.032, 5, false);
      const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opts.opacity == null ? 0.6 : opts.opacity, blending: T.AdditiveBlending, depthWrite: false });
      const tube = new T.Mesh(geo, mat); tube.renderOrder = 6;
      const root = new T.Group(); root.add(tube);
      let halo = null, line = null, chevrons = [];
      if (opts.halo) {
        const hgeo = new T.TubeGeometry(curve, segs, (opts.radius || 0.032) * 2.1, 5, false);
        const hmat = new T.MeshBasicMaterial({ color: opts.halo, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false });
        halo = new T.Mesh(hgeo, hmat); halo.renderOrder = 5; root.add(halo);
      }
      if (opts.dashed) {
        const lgeo = new T.BufferGeometry().setFromPoints(pts.map((p) => new T.Vector3(p.x, p.y + 0.02, p.z)));
        const lmat = new T.LineDashedMaterial({ color: opts.dashColor || 0xffe09a, transparent: true, opacity: 0.92, dashSize: 0.28, gapSize: 0.2, depthTest: false, depthWrite: false });
        line = new T.Line(lgeo, lmat); line.computeLineDistances(); line.renderOrder = 8; root.add(line);
      }
      if (opts.chevrons) {
        const cgeom = new T.ConeGeometry(0.065, 0.19, 5);
        const cmat = new T.MeshBasicMaterial({ color: opts.chevronColor || color, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false });
        for (let i = 0; i < (opts.chevronCount || 4); i++) {
          const m = new T.Mesh(cgeom, cmat); m.renderOrder = 9; root.add(m); chevrons.push(m);
        }
      }
      return { root: root, tube: tube, halo: halo, line: line, curve: curve, chevrons: chevrons, mat: mat, haloMat: halo ? halo.material : null, len: curve.getLength() };
    }
    clearRouteViz(group, vizArr) {
      for (const v of vizArr) { group.remove(v.root); M.disposeRoot(v.root); if (v.curve) { /* geometry disposed by disposeRoot */ } }
      vizArr.length = 0;
    }
    syncRoutes(state, now, dt) {
      const W = this.mapView.W, H = this.mapView.H;
      if (this.lastRouteVersion !== state.routeVersion || !this.routeViz.length) {
        this.lastRouteVersion = state.routeVersion;
        // clear current route viz
        for (const ch of Array.from(this.routeRoot.children)) {
          if (ch.userData.layer === 'preview') continue;
          this.routeRoot.remove(ch); M.disposeRoot(ch);
        }
        this.routeViz = [];
        const dim = !!this.routePreview;
        const entranceOrder = ['A', 'B', 'C'];
        for (let i = 0; i < state.entrances.length; i++) {
          const ent = state.entrances[i]; const route = state.routes[ent.id]; if (!route) continue;
          const color = C.ENTRY_COLORS[ent.id] || 0x5fe7ff;
          const viz = this.buildRouteLayer(route.path, color, { offset: (entranceOrder.indexOf(ent.id) + 1) * 0.012, radius: 0.03, opacity: dim ? 0.2 : 0.5, chevrons: true, chevronCount: 4, chevronColor: 0xdff8ff });
          if (!viz) continue;
          viz.root.userData.layer = 'current'; viz.entrance = ent.id; viz.exitId = route.exitId; viz.speed = 0.065; viz.color = color;
          this.routeRoot.add(viz.root); this.routeViz.push(viz);
        }
      }
      // animate chevrons along current routes
      for (const viz of this.routeViz) {
        if (!viz.curve) continue;
        const len = viz.len || 1;
        for (let i = 0; i < viz.chevrons.length; i++) {
          const t = ((now * viz.speed * 2.6 + i / viz.chevrons.length + (viz.entrance === 'B' ? 0.18 : (viz.entrance === 'C' ? 0.36 : 0))) % 1 + 1) % 1;
          const p = viz.curve.getPointAt(t), tan = viz.curve.getTangentAt(t);
          const m = viz.chevrons[i]; m.position.copy(p); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tan); m.rotateX(PI / 2);
        }
      }
      // preview routes animation
      for (const viz of this.previewRouteViz) {
        if (!viz.curve) continue;
        for (let i = 0; i < viz.chevrons.length; i++) {
          const t = ((now * 0.16 + i / viz.chevrons.length) % 1 + 1) % 1;
          const p = viz.curve.getPointAt(t), tan = viz.curve.getTangentAt(t);
          const m = viz.chevrons[i]; m.position.copy(p); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tan); m.rotateX(PI / 2);
        }
      }
    }
    setRoutePreview(result) {
      // result: evalRes from engine.evaluateChange (or null)
      const key = result ? result.changes.map((c) => c.entrance + ':' + c.changed + ':' + c.path.join('>')).join(';') : '';
      if (key === this.routePreviewKey) return;
      this.routePreviewKey = key;
      this.routePreview = result || null;
      for (const ch of Array.from(this.routeRoot.children)) {
        if (ch.userData.layer === 'preview') { this.routeRoot.remove(ch); M.disposeRoot(ch); }
      }
      this.previewRouteViz = [];
      // dim current
      for (const viz of this.routeViz) { if (viz.mat) viz.mat.opacity = result ? 0.16 : 0.5; viz.root.visible = true; }
      if (!result || !result.changes) return;
      const W = this.mapView.W, H = this.mapView.H;
      let idx = 0;
      for (const ch of result.changes) {
        if (!ch.path) continue;
        const color = ch.changed ? (C.ENTRY_COLORS[ch.entrance] || 0xffd36b) : 0x86a4bd;
        const opts = ch.changed
          ? { offset: 0.055 + idx * 0.016, radius: 0.046, opacity: 0.95, halo: 0xffe08a, dashed: true, dashColor: 0xffe6a8, chevrons: true, chevronCount: 5, chevronColor: 0xfff2c4 }
          : { offset: 0.045 + idx * 0.012, radius: 0.022, opacity: 0.24, chevrons: false };
        const viz = this.buildRouteLayer(ch.path, color, opts);
        if (!viz) continue;
        viz.root.userData.layer = 'preview'; viz.entrance = ch.entrance; viz.changed = ch.changed; viz.exitId = ch.exitId; viz.path = ch.path;
        this.routeRoot.add(viz.root); this.previewRouteViz.push(viz);
        idx++;
      }
    }
    clearRoutePreview() { this.setRoutePreview(null); }

    /* ---------------- Selection / Range ---------------- */
    buildRangeViz(spec) {
      // spec: {gx,gz,type,radius (cells),cone(deg),facing,color,y}
      const g = new T.Group();
      const p = CG.gridToWorld(spec.gx, spec.gz, this.mapView.W, this.mapView.H);
      g.position.set(p.x, spec.y != null ? spec.y : WORLD.Y_LANE + 0.035, p.z);
      const color = spec.color != null ? spec.color : 0x5fe7ff;
      const half = ((spec.cone || 33) * PI / 180);
      const r = (spec.radius || 1) * CELL;
      if (spec.type === 'cone') {
        const segs = 28; const verts = [];
        const f = spec.facing || 0;
        for (let i = 0; i < segs; i++) {
          const a0 = f - half + (i / segs) * half * 2, a1 = f - half + ((i + 1) / segs) * half * 2;
          verts.push(0, 0, 0, Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
        }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(verts), 3)); geo.computeVertexNormals();
        const mat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        g.add(new T.Mesh(geo, mat));
        // border lines
        const lp = [new T.Vector3(0, 0.01, 0), new T.Vector3(Math.cos(f - half) * r, 0.01, Math.sin(f - half) * r), new T.Vector3(Math.cos(f + half) * r, 0.01, Math.sin(f + half) * r), new T.Vector3(0, 0.01, 0)];
        for (let i = 0; i < 20; i++) { const a0 = f - half + i / 20 * half * 2, a1 = f - half + (i + 1) / 20 * half * 2; const l = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(Math.cos(a0) * r, 0.012, Math.sin(a0) * r), new T.Vector3(Math.cos(a1) * r, 0.012, Math.sin(a1) * r)]), new T.LineBasicMaterial({ color: color, transparent: true, opacity: 0.85, depthTest: false })); g.add(l); }
        for (const a of [f - half, f + half]) g.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0.012, 0), new T.Vector3(Math.cos(a) * r, 0.012, Math.sin(a) * r)]), new T.LineBasicMaterial({ color: color, transparent: true, opacity: 0.85, depthTest: false })));
      } else {
        const discMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.04, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const disc = new T.Mesh(this.fxGeo.disc, discMat); disc.rotation.x = -PI / 2; disc.scale.set(r, r, 1); disc.position.y = 0.0; g.add(disc);
        const ringMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const ring = new T.Mesh(this.fxGeo.ringThin, ringMat); ring.rotation.x = -PI / 2; ring.scale.set(r, r, 1); ring.position.y = 0.012; g.add(ring);
        // inner dashed ring
        const innerMat = new T.LineDashedMaterial({ color: color, transparent: true, opacity: 0.4, dashSize: 0.28, gapSize: 0.24, depthTest: false });
        const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * PI * 2; pts.push(new T.Vector3(Math.cos(a) * r * 0.6, 0.018, Math.sin(a) * r * 0.6)); }
        const l = new T.Line(new T.BufferGeometry().setFromPoints(pts), innerMat); l.computeLineDistances(); g.add(l);
      }
      g.userData.spec = spec;
      return g;
    }
    setSelected(sel) { this.selected = sel || null; }
    syncSelection(state, now, dt) {
      // selected range & ring
      let desired = null, selRing = null;
      const sel = this.selected;
      if (sel) {
        if (sel.kind === 'tower') {
          const t = state.towers.get(sel.id);
          if (t && t.alive) {
            const st = this.engine.getTowerStats(t);
            if (t.type === 'interceptor') desired = { key: 't:' + t.id, spec: { gx: t.gx, gz: t.gz, type: 'cone', radius: st.range, cone: st.cone, facing: t.facing, color: 0x6fe7ff, y: CG.gridY(t.cellType) + 0.03 } };
            else if (t.type === 'sandbox') desired = { key: 't:' + t.id, spec: { gx: t.gx, gz: t.gz, type: 'circle', radius: st.range, color: 0xc08cff } };
            else if (t.type === 'repair') desired = { key: 't:' + t.id, spec: { gx: t.gx, gz: t.gz, type: 'circle', radius: st.range, color: 0x7dffaf } };
            else if (t.type === 'honeypot') desired = { key: 't:' + t.id, spec: { gx: t.gx, gz: t.gz, type: 'circle', radius: st.lureRadius, color: 0xffd45a } };
            else if (t.type === 'firewall' && t.cellType === 'node') desired = { key: 't:' + t.id, spec: { gx: t.gx, gz: t.gz, type: 'circle', radius: C.TOWER_TYPES.firewall.nodeRange, color: 0xffa64a } };
            selRing = { key: t.key, gx: t.gx, gz: t.gz, y: CG.gridY(t.cellType) + 0.03, color: 0x9fefff, r: 0.44 };
          }
        } else if (sel.kind === 'cell') {
          const c = state.cells.get(sel.key);
          if (c) selRing = { key: sel.key, gx: c.x, gz: c.z, y: CG.gridY(c.type) + 0.028, color: 0xffe08a, r: 0.46 };
        } else if (sel.kind === 'enemy') {
          const e = state.enemies.get(sel.id);
          if (!e || e.dead) { this.selected = null; }
          else selRing = { key: e.id, gx: e.x, gz: e.z, y: e.flying ? WORLD.Y_LANE + 0.03 : WORLD.Y_LANE + 0.03, color: 0xff6a7a, r: e.boss ? 0.95 : 0.5, dynamic: true };
        } else if (sel.kind === 'isolator') {
          selRing = { key: sel.id, gx: sel.gx, gz: sel.gz, y: WORLD.Y_NODE + 0.025, color: 0xffb35c, r: 0.46 };
        }
      }
      const sig = desired ? desired.key + JSON.stringify(desired.spec) : '';
      if (sig !== this.rangeSig) {
        this.rangeSig = sig;
        for (const ch of Array.from(this.rangeRoot.children)) { this.rangeRoot.remove(ch); M.disposeRoot(ch); }
        this.selectedRangeGroup = desired ? this.buildRangeViz(desired.spec) : null;
        if (this.selectedRangeGroup) this.rangeRoot.add(this.selectedRangeGroup);
      }
      // selection ring separate small group rebuilt when key changes
      const ringSig = selRing ? selRing.key + ':' + selRing.gx.toFixed(2) + ':' + selRing.gz.toFixed(2) + ':' + selRing.color : '';
      if (!this.selRingObj) {
        const rg = new T.Group();
        const mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const ring = new T.Mesh(this.fxGeo.ring, mat); ring.rotation.x = -PI / 2; ring.position.y = 0.02; rg.add(ring);
        for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + PI / 4; const tick = new T.Mesh(this.fxGeo.box, mat); tick.scale.set(0.05, 0.02, 0.16); tick.position.set(Math.cos(a) * 1.04, 0.02, Math.sin(a) * 1.04); tick.rotation.y = -a; rg.add(tick); }
        rg.visible = false; this.selRingRoot.add(rg); this.selRingObj = { group: rg, mat: mat, ring: ring, ticks: rg.children.slice(1), sig: null };
      }
      const sr = this.selRingObj;
      if (selRing && (ringSig !== sr.sig || selRing.dynamic)) {
        sr.sig = ringSig;
        const wp = CG.gridToWorld(selRing.gx, selRing.gz, this.mapView.W, this.mapView.H);
        sr.group.visible = true; sr.group.position.set(wp.x, selRing.y, wp.z); sr.mat.color.setHex(selRing.color);
        const r = (selRing.r || 0.46) + 0.2; sr.ring.scale.set(r, r, 1);
        sr.ticks.forEach((t, i) => { const a = i / 4 * PI * 2 + PI / 4; t.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r); });
      } else if (!selRing) sr.group.visible = false;
      if (sr.group.visible) { const s = 1 + 0.03 * Math.sin(now * 4); sr.ring.material.opacity = 0.65 + 0.25 * Math.sin(now * 5); sr.group.rotation.y = now * 0.35; }
    }

    syncRelations(state, now, dt) {
      let n = 0; const pos = this.relPos, col = this.relCol;
      const W = this.mapView.W, H = this.mapView.H;
      const addLine = (ax, ay, az, bx, by, bz, r, g, b) => {
        if (n >= this.relMax) return; const i = n * 6;
        pos[i] = ax; pos[i + 1] = ay; pos[i + 2] = az; pos[i + 3] = bx; pos[i + 4] = by; pos[i + 5] = bz;
        col[i] = r; col[i + 1] = g; col[i + 2] = b; col[i + 3] = r; col[i + 4] = g; col[i + 5] = b; n++;
      };
      const wpz = (gx, gz, y) => { const p = CG.gridToWorld(gx, gz, W, H); return [p.x, y, p.z]; };
      // blocking / lure / assault
      for (const e of state.enemies.values()) {
        if (e.dead) continue;
        const ey = e.flying ? WORLD.FLY_Y + 0.15 : WORLD.Y_LANE + 0.34;
        const ea = wpz(e.x, e.z, ey);
        if (e.blockedBy) {
          const t = state.towers.get(e.blockedBy);
          if (t) { const tb = CG.gridToWorld(t.gx, t.gz, W, H); const ty = CG.gridY(t.cellType) + 0.48; addLine(ea[0], ea[1], ea[2], tb.x, ty, tb.z, 1.0, 0.6, 0.25); }
        }
        if (e.mode === 'lured' && e.luredBy) {
          const t = state.towers.get(e.luredBy);
          if (t) { const tb = CG.gridToWorld(t.gx, t.gz, W, H); const ty = CG.gridY(t.cellType) + 0.5; addLine(ea[0], ea[1], ea[2], tb.x, ty, tb.z, 1.0, 0.82, 0.35); }
        }
        if (e.mode === 'assault' && e.assault) {
          const c = state.cells.get(e.assault.nodeKey);
          if (c) { const nb = CG.gridToWorld(c.x, c.z, W, H); addLine(ea[0], ea[1], ea[2], nb.x, WORLD.Y_NODE + 0.4, nb.z, 1.0, 0.32, 0.25); }
        }
        if (e.shieldOwnerId) {
          const pk = state.enemies.get(e.shieldOwnerId);
          if (pk && !pk.dead) { const pa = wpz(pk.x, pk.z, WORLD.Y_LANE + 0.38); addLine(pa[0], pa[1], pa[2], ea[0], ea[1], ea[2], 0.85, 0.62, 0.25); }
        }
      }
      // repair heal links (for damaged towers in range, if not encrypted)
      for (const t of state.towers.values()) {
        if (!t.alive || t.type !== 'repair') continue;
        const stats = this.engine.getTowerStats(t); const r2 = stats.range * stats.range;
        const a = wpz(t.gx, t.gz, CG.gridY(t.cellType) + 0.58);
        for (const ally of state.towers.values()) {
          if (!ally.alive || ally.id === t.id) continue;
          if (ally.hp >= ally.maxHp - 0.01) continue;
          const d2 = (ally.gx - t.gx) * (ally.gx - t.gx) + (ally.gz - t.gz) * (ally.gz - t.gz);
          if (d2 > r2) continue;
          const b = wpz(ally.gx, ally.gz, CG.gridY(ally.cellType) + 0.5);
          if (!this.engine.isTowerEncrypted(t)) addLine(a[0], a[1], a[2], b[0], b[1], b[2], 0.28, 0.95, 0.52);
        }
      }
      this.relGeo.attributes.position.needsUpdate = true; this.relGeo.attributes.color.needsUpdate = true;
      this.relGeo.setDrawRange(0, n * 2);
      this.relGeo.computeBoundingSphere && (this.relGeo.boundingSphere = new T.Sphere(new T.Vector3(), 999));
    }

    /* ---------------- Preview ---------------- */
    setPreview(spec) {
      this.previewSpec = spec || null;
      const key = spec ? JSON.stringify({ kind: spec.kind, towerType: spec.towerType, level: spec.level, branch: spec.branch, key: spec.key, facing: spec.facing != null ? Math.round(spec.facing * 1000) : null, valid: spec.valid, itemId: spec.itemId, radius: spec.radius, x: spec.x, z: spec.z, cells: spec.cells ? spec.cells.length : 0 }) : '';
      if (key === this.previewKey) return;
      this.previewKey = key;
      for (const ch of Array.from(this.previewRoot.children)) { this.previewRoot.remove(ch); M.disposeRoot(ch); }
      this.previewRangeGroup = null;
      if (!spec) return;
      const W = this.mapView.W, H = this.mapView.H, state = this.state;
      const color = spec.valid === false ? 0xff4a4a : (spec.color || 0x6fe7ff);
      if (spec.kind === 'tower') {
        const c = state.cells.get(spec.key); if (!c) return;
        const wp = CG.gridToWorld(c.x, c.z, W, H);
        const baseY = CG.gridY(c.type) + 0.02;
        try {
          const model = M.buildTowerModel(spec.towerType, spec.level || 1, spec.branch || null);
          model.position.set(wp.x, baseY, wp.z);
          model.rotation.y = spec.towerType === 'interceptor' ? -(spec.facing || 0) : (PI / 2 - (spec.facing || tFacingToCenter(c, W, H)));
          model.traverse((o) => { if (o.isMesh) { o.castShadow = false; const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) { m.transparent = true; m.opacity = Math.min(0.62, m.opacity == null ? 0.62 : m.opacity); m.depthWrite = false; if (spec.valid === false) { if (m.color) m.color.multiply(new T.Color(0.9, 0.35, 0.35)); } else { if (m.color) m.color.lerp(new T.Color(0x9fefff), 0.12); m.emissiveIntensity = (m.emissiveIntensity || 0) * 1.2; } } } });
          this.previewRoot.add(model);
          // facing arrow for interceptor
          if (spec.towerType === 'interceptor') {
            const dir = spec.facing || 0;
            const arrowMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false, depthTest: false });
            const arrow = new T.Mesh(this.fxGeo.cone, arrowMat); arrow.scale.set(0.12, 0.34, 0.12); arrow.position.set(wp.x + Math.cos(dir) * (0.62), baseY + 0.16, wp.z + Math.sin(dir) * 0.62); arrow.rotation.z = -PI / 2; arrow.rotation.y = -dir; arrow.renderOrder = 20; this.previewRoot.add(arrow);
          }
        } catch (e) { /* ignore */ }
        if (spec.range) {
          const rg = this.buildRangeViz({ gx: c.x, gz: c.z, type: spec.cone ? 'cone' : 'circle', radius: spec.range, cone: spec.cone, facing: spec.facing || 0, color: color, y: 0.04 });
          this.previewRangeGroup = rg; this.previewRoot.add(rg);
        }
        if (spec.valid === false && spec.blockedCells) this.addPreviewBlocked(spec.blockedCells);
      } else if (spec.kind === 'downgrade') {
        const c = state.cells.get(spec.key); if (!c) return;
        const wp = CG.gridToWorld(c.x, c.z, W, H);
        const radius = spec.radius || C.ITEM_TYPES.protocol_downgrade.radius;
        const fld = this.makeDowngradeField(radius, spec.valid === false ? 0xff4a4a : 0xffc45c, 0.85); fld.position.set(wp.x, WORLD.Y_LANE + 0.07, wp.z); this.previewRoot.add(fld);
        const rg = this.buildRangeViz({ gx: c.x, gz: c.z, type: 'circle', radius: radius, color: color, y: 0.045 }); this.previewRoot.add(rg); this.previewRangeGroup = rg;
        // marker crosshair
        const mk = new T.Group(); const markMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false, depthTest: false });
        const m1 = new T.Mesh(this.fxGeo.box, markMat); m1.scale.set(0.06, 0.02, 0.5); m1.position.y = 0.16; mk.add(m1);
        const m2 = new T.Mesh(this.fxGeo.box, markMat); m2.scale.set(0.5, 0.02, 0.06); m2.position.y = 0.16; mk.add(m2);
        const dr = new T.Mesh(this.fxGeo.ring, markMat); dr.rotation.x = -PI / 2; dr.scale.set(0.26, 0.26, 1); dr.position.y = 0.17; mk.add(dr);
        mk.position.set(wp.x, 0, wp.z); this.previewRoot.add(mk);
        if (spec.valid === false && spec.blockedCells) this.addPreviewBlocked(spec.blockedCells);
      } else if (spec.kind === 'isolator') {
        const c = state.cells.get(spec.key); if (!c) return;
        const wp = CG.gridToWorld(c.x, c.z, W, H);
        const dark = M.mat(0x2a2d38, { metalness: 0.7, roughness: 0.32, transparent: true, opacity: 0.65 }), orange = M.glowMat(spec.valid === false ? 0xff4a4a : 0xffa43c, 2.2, { transparent: true, opacity: 0.75 });
        const g = new T.Group(); g.position.set(wp.x, WORLD.Y_NODE, wp.z);
        g.add(M.M(M.geoms.gCyl(0.24, 0.28, 0.2, 8), dark, 0, 0.1, 0)); g.add(M.M(M.geoms.gCyl(0.14, 0.18, 0.32, 8), dark, 0, 0.35, 0)); g.add(M.M(M.geoms.gTorus(0.26, 0.025, 6, 24), orange, 0, 0.25, 0)); g.add(M.M(M.geoms.gOcta(0.1, 0), orange, 0, 0.66, 0));
        this.previewRoot.add(g);
        const rg = this.buildRangeViz({ gx: c.x, gz: c.z, type: 'circle', radius: 1.25, color: color, y: 0.045 }); this.previewRoot.add(rg); this.previewRangeGroup = rg;
        if (spec.valid === false && spec.blockedCells) this.addPreviewBlocked(spec.blockedCells);
      } else if (spec.kind === 'backup') {
        const t = spec.towerId ? state.towers.get(spec.towerId) : null;
        if (t) {
          const rg = this.buildRangeViz({ gx: t.gx, gz: t.gz, type: 'circle', radius: 0.7, color: spec.valid === false ? 0xff4a4a : 0x7dffaf, y: 0.045 }); this.previewRoot.add(rg); this.previewRangeGroup = rg;
          const beam = new T.Mesh(this.fxGeo.cyl, new T.MeshBasicMaterial({ color: spec.valid === false ? 0xff4a4a : 0x7dffaf, transparent: true, opacity: 0.25, blending: T.AdditiveBlending, depthWrite: false }));
          const wp = CG.gridToWorld(t.gx, t.gz, W, H); beam.position.set(wp.x, CG.gridY(t.cellType) + 1.1, wp.z); beam.scale.set(0.34, 1.8, 0.34); this.previewRoot.add(beam);
        }
      }
    }
    addPreviewBlocked(keys) {
      const W = this.mapView.W, H = this.mapView.H;
      for (const key of keys) {
        const c = this.state.cells.get(key); if (!c) continue;
        const wp = CG.gridToWorld(c.x, c.z, W, H);
        const mat = new T.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, side: T.DoubleSide });
        const ring = new T.Mesh(this.fxGeo.ring, mat); ring.rotation.x = -PI / 2; ring.scale.set(0.55, 0.55, 1); ring.position.set(wp.x, 0.22, wp.z); ring.renderOrder = 30; this.previewRoot.add(ring);
        const xg = new T.Group(); xg.position.set(wp.x, 0.26, wp.z);
        for (const r of [PI / 4, -PI / 4]) { const bar = new T.Mesh(this.fxGeo.box, mat); bar.scale.set(0.55, 0.04, 0.08); bar.rotation.y = r; xg.add(bar); }
        this.previewRoot.add(xg);
      }
    }
    clearPreview() { this.setPreview(null); }

    /* ---------------- FX & ghost update ---------------- */
    updateEffects(now, dt) {
      // effects
      let write = 0;
      for (let i = 0; i < this.effects.length; i++) {
        const e = this.effects[i];
        if (now > e.t0 + e.dur + 0.02) { this.fxRoot.remove(e.root); M.disposeRoot(e.root); continue; }
        try { e.update(now, dt); } catch (err) { /* ignore per-effect errors */ }
        this.effects[write++] = e;
      }
      this.effects.length = write;
      // ghosts (they are effects as well)
    }

    /* ---------------- Billboards & overlays ---------------- */
    syncBillboards() {
      const q = this.camera.quaternion;
      for (const v of this.towerViews.values()) { if (v.bar.visible) v.bar.quaternion.copy(q); }
      for (const v of this.enemyViews.values()) { if (v.bar.visible) v.bar.quaternion.copy(q); }
      for (const v of this.isoViews.values()) { if (v.bar.visible) v.bar.quaternion.copy(q); }
    }

    update(dt) {
      if (this.mode === 'menu') {
        this.mapView.update(this.timeMenu, dt, null);
        this.updateCamera(dt);
        return;
      }
      if (this.mode === 'battle' && this.engine) {
        this.sync(this.engine, { realDt: dt });
      }
    }

    render() { this.renderer.render(this.scene, this.camera); }

    /* ---------------- FX helpers used by ghosts ---------------- */
    dispose() { this.resetDynamic(); }
  }

  function tFacingToCenter(c, W, H) { return Math.atan2((H - 1) / 2 - c.z, (W - 1) / 2 - c.x); }

  /* ================================================================== */
  /* Codex 3D preview                                                   */
  /* ================================================================== */
  class CodexPreview {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.renderer.outputColorSpace = T.SRGBColorSpace; this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(34, 1.2, 0.1, 30); this.camera.position.set(1.8, 1.5, 3.4); this.camera.lookAt(0, 0.5, 0);
      this.scene.add(new T.HemisphereLight(0xd9f3ff, 0x0a1420, 1.3));
      const key = new T.DirectionalLight(0xffffff, 2.6); key.position.set(2.5, 4, 3); this.scene.add(key);
      const rim = new T.DirectionalLight(0x6fd8ff, 1.8); rim.position.set(-3, 2, -3); this.scene.add(rim);
      const warm = new T.PointLight(0xffb66a, 16, 9, 2); warm.position.set(-1.5, 1.6, 2); this.scene.add(warm);
      this.group = new T.Group(); this.scene.add(this.group);
      // pedestal ring
      const disc = new T.Mesh(new T.CylinderGeometry(0.82, 0.92, 0.08, 32), new T.MeshStandardMaterial({ color: 0x112033, metalness: 0.7, roughness: 0.35 })); disc.position.y = -0.05; this.group.add(disc);
      const ringMat = new T.MeshStandardMaterial({ color: 0x5fe7ff, emissive: 0x5fe7ff, emissiveIntensity: 1.8, metalness: 0.3, roughness: 0.3 });
      const ring = new T.Mesh(new T.TorusGeometry(0.86, 0.018, 8, 48), ringMat); ring.rotation.x = PI / 2; ring.position.y = 0.0; this.group.add(ring);
      this.ring = ring; this.ringMat = ringMat;
      this.model = null; this.kind = null; this.time = 0; this.visible = false; this.phase = 0; this.hidden = false;
    }
    setSize() {
      const r = this.canvas.getBoundingClientRect(); const w = Math.max(160, r.width || 360), h = Math.max(160, r.height || 360);
      this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }
    setModel(kind, opts) {
      opts = opts || {};
      if (this.model) { this.group.remove(this.model); M.disposeRoot(this.model); this.model = null; }
      this.kind = kind;
      if (!kind) return;
      this.phase = opts.phase || 0;
      this.hidden = kind === 'trojan' ? opts.hidden !== false : (kind === 'boss_zheying' && this.phase === 0);
      let model;
      if (C.TOWER_TYPES[kind]) { model = M.buildTowerModel(kind, opts.level || (opts.level2 ? 2 : 1), opts.branch || null); }
      else { model = M.buildEnemyModel(kind); }
      const isEnemy = !C.TOWER_TYPES[kind];
      const boss = isEnemy && C.ENEMY_TYPES[kind] && C.ENEMY_TYPES[kind].boss;
      const scale = isEnemy ? (boss ? 0.64 : Math.min(1.6, 0.82 / (C.ENEMY_TYPES[kind].scale || 1) * 1.0)) : 1.0;
      model.scale.setScalar(scale);
      model.position.y = 0.02;
      this.baseRot = isEnemy ? 0 : PI / 4;
      model.rotation.y = this.baseRot;
      this.group.add(model); this.model = model;
      if (kind === 'boss_zheying') this.applyGhost(model, this.phase === 0);
      const col = C.TOWER_TYPES[kind] ? new T.Color(C.TOWER_TYPES[kind].accentHex) : new T.Color(boss ? 0xff4a6a : 0xff7a8a);
      this.ringMat.color.copy(col); this.ringMat.emissive.copy(col);
    }
    render(dt, kindOverride) {
      if (!this.visible) return;
      this.time += dt;
      this.setSize();
      if (this.model) {
        this.model.rotation.y = this.baseRot + Math.sin(this.time * 0.5) * 0.35;
        this.model.position.y = 0.02 + Math.sin(this.time * 1.4) * 0.025;
        if (this.model.userData.rig) this.model.userData.rig.animate(this.time, { recoilUntil: 0, encrypted: false, trapGlow: false, skillGlow: false, hidden: this.kind === 'trojan' ? this.hidden : false, phase: this.phase || 0, frozen: false, moving: false, attacking: false }, dt);
      }
      this.ring.rotation.z += dt * 0.5;
      this.camera.position.set(Math.sin(this.time * 0.18) * 0.55 + 0.25, 1.35, 3.45); this.camera.lookAt(0, 0.42, 0);
      this.renderer.render(this.scene, this.camera);
    }
    dispose() { if (this.model) { this.group.remove(this.model); M.disposeRoot(this.model); this.model = null; } }
    applyGhost(model, hidden) {
      model.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m.userData._baseOp == null) { m.userData._baseOp = m.opacity; m.userData._baseTr = m.transparent; m.userData._baseDW = m.depthWrite; }
          if (hidden) { m.transparent = true; m.opacity = Math.min(m.userData._baseOp, 0.34); m.depthWrite = false; }
          else { m.transparent = m.userData._baseTr; m.opacity = m.userData._baseOp; m.depthWrite = m.userData._baseDW !== false; }
        }
      });
    }
  }

  CG.GameRenderer = GameRenderer;
  CG.CodexPreview = CodexPreview;
})(typeof window !== 'undefined' ? window : globalThis);
