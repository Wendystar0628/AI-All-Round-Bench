/* 地图静态场景搭建：悬浮网络战场、协议层、设施与环境氛围 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const T = global.THREE;
  if (!T) return;
  const MM = CG.Models;
  function M(geo, material, x, y, z) { const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); return m; }
  Object.assign(M, MM);
  const PI = Math.PI;
  const WORLD = CG.WORLD = { CELL: 1.08, Y_LANE: 0.112, Y_NODE: 0.222, Y_PLATFORM: 0.322, FLY_Y: 2.72 };

  function gridToWorld(gx, gz, W, H) {
    return { x: (gx - (W - 1) / 2) * WORLD.CELL, z: (gz - (H - 1) / 2) * WORLD.CELL };
  }
  function gridY(cellType) {
    if (cellType === 'platform') return WORLD.Y_PLATFORM;
    if (cellType === 'node') return WORLD.Y_NODE;
    return WORLD.Y_LANE;
  }
  CG.gridToWorld = gridToWorld; CG.gridY = gridY;

  function cloneMat(m) { return m.clone(); }
  function meshBox(w, h, d, color, opts) { return M.geoms.gBox(w, h, d); }

  function makeProtocolTexture(layer, mapDef) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);
    const palette = mapDef.palette;
    const c = new T.Color(layer % 2 ? palette.rim : palette.accent);
    const col = '#' + c.getHexString();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke(); }
    ctx.globalAlpha = 0.6; ctx.lineWidth = 2;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if ((x * 3 + y * 5 + layer) % 5 === 0) {
        const cx = x * 64 + 32, cy = y * 64 + 32; ctx.beginPath();
        for (let i = 0; i < 6; i++) { const a = PI / 3 * i; const px = cx + Math.cos(a) * 15, py = cy + Math.sin(a) * 15; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.closePath(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 0.75; ctx.fillStyle = col; ctx.font = '600 18px Consolas, monospace';
    ctx.fillText(layer === 0 ? 'L7  APPLICATION // 应用协议层' : (layer === 1 ? 'L4  TRANSPORT // 传输协议层' : 'L3  ROUTING // 网络路由层'), 20, 30);
    ctx.globalAlpha = 0.35; ctx.fillRect(20, 42, 180 + layer * 40, 2);
    const tex = new T.CanvasTexture(cv); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(2, 2); tex.colorSpace = T.SRGBColorSpace; return tex;
  }
  function makeHazardTexture(colorA, colorB) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const ctx = cv.getContext('2d');
    ctx.fillStyle = '#1a0e09'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = colorA; ctx.globalAlpha = 0.58; ctx.lineWidth = 3;
    for (let i = -256; i < 256; i += 28) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke(); }
    ctx.globalAlpha = 0.55; ctx.strokeStyle = colorB; ctx.lineWidth = 1.5;
    for (let i = 0; i <= 256; i += 64) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke(); }
    ctx.globalAlpha = 0.32; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { ctx.strokeRect(16 + i * 60, 22, 38, 38); }
    const tex = new T.CanvasTexture(cv); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(2, 4); tex.colorSpace = T.SRGBColorSpace; return tex;
  }
  function makeStreamMaterial() {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uA: { value: new T.Color(0x5cecff) }, uB: { value: new T.Color(0x7d68ff) }, uC: { value: new T.Color(0xff74df) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          float bands = sin((uv.y * 32.0 + sin(uv.x * 8.0 + uTime * 0.7) * 1.2) + uTime * 1.6);
          float streak = smoothstep(0.62, 1.0, sin(uv.y * 120.0 - uTime * 5.0 + sin(uv.x * 20.0 + uTime) * 2.0) * 0.5 + 0.5);
          float flow = smoothstep(0.55, 1.0, sin(uv.x * 28.0 - uTime * 2.6 + uv.y * 12.0) * 0.5 + 0.5);
          float edge = smoothstep(0.0, 0.22, uv.y) * smoothstep(1.0, 0.78, uv.y);
          vec3 col = mix(uA, uB, uv.y + 0.25 * sin(uv.x * 10.0 + uTime));
          col = mix(col, uC, flow * 0.45);
          float alpha = (0.38 + 0.34 * bands + 0.75 * streak + 0.55 * flow) * edge * (0.62 + 0.28 * hash(floor(uv * 12.0)));
          gl_FragColor = vec4(col * (0.86 + 0.9 * flow), min(1.0, alpha * 1.22));
        }`
    });
  }

  class MapView {
    constructor() {
      this.root = new T.Group();
      this.envAnims = [];
      this.nodeViews = new Map();
      this.entranceViews = new Map();
      this.exitViews = new Map();
      this.pickMeshes = [];
      this.labels = [];
      this.streamMat = null;
      this.layers = [];
      this.decor = [];
      this.time = 0;
      this._mergedGeos = [];
    }

    dispose() {
      M.disposeRoot(this.root);
      this.root.clear();
      this.envAnims = []; this.nodeViews.clear(); this.entranceViews.clear(); this.exitViews.clear();
      this.pickMeshes = []; this.labels = []; this.layers = []; this.decor = []; this.streamMat = null;
      if (this._mergedGeos) { for (const g of this._mergedGeos) { try { g.dispose(); } catch (e) {} } }
      this._mergedGeos = [];
    }

    worldPos(gx, gz) { return gridToWorld(gx, gz, this.W, this.H); }

    build(mapDef, mapCells) {
      this.dispose();
      this.mapDef = mapDef; this.W = mapDef.rows[0].length; this.H = mapDef.rows.length;
      this.cells = mapCells;
      const pal = mapDef.palette;
      this.pal = pal;
      const W = this.W, H = this.H;
      const totalW = W * WORLD.CELL, totalD = H * WORLD.CELL;
      const root = this.root;
      const seed = CG.engineUtil.hashKey(mapDef.id + 'env');
      const rng = CG.engineUtil.makeRng(seed);
      this.rng = rng;

      /* ---------- base & protocol layers ---------- */
      this.buildBackdrop(pal, mapDef);
      this.buildWirelessPaths(pal);
      const baseGroup = new T.Group(); root.add(baseGroup);
      const baseMat = new T.MeshStandardMaterial({ color: pal.base, metalness: 0.78, roughness: 0.36, emissive: 0x030912, emissiveIntensity: 0.4 });
      const baseMat2 = new T.MeshStandardMaterial({ color: 0x0a1524, metalness: 0.7, roughness: 0.42 });
      const rimMat = M.glowMat(pal.accent, 1.6, { transparent: true, opacity: 0.75 });
      const slabTop = M.geoms.gRounded(totalW + 1.5, totalD + 1.5, 0.52, 0.55); slabTop.translate(0, 0, 0);
      const slab = new T.Mesh(slabTop, baseMat); slab.position.y = -0.56; slab.receiveShadow = true; baseGroup.add(slab);
      const slab2 = new T.Mesh(M.geoms.gRounded(totalW + 3.4, totalD + 3.0, 0.5, 0.8), baseMat2); slab2.position.y = -1.12; baseGroup.add(slab2);
      const slab3 = new T.Mesh(M.geoms.gRounded(totalW + 6.0, totalD + 5.2, 0.42, 1.0), new T.MeshStandardMaterial({ color: 0x060d18, metalness: 0.6, roughness: 0.5 })); slab3.position.y = -1.66; baseGroup.add(slab3);
      // rim light strips around top slab
      const rw = totalW + 1.5, rd = totalD + 1.5;
      for (const [sx, sz, lx, lz] of [[0, rd / 2, rw, 0.035], [0, -rd / 2, rw, 0.035], [rw / 2, 0, 0.035, rd], [-rw / 2, 0, 0.035, rd]]) {
        const strip = M.geoms.gBox(lx, 0.035, lz);
        const sm = new T.Mesh(strip, rimMat); sm.position.set(sx, -0.6, sz); baseGroup.add(sm);
      }
      // corner anchors & underside supports
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const corner = M(M.geoms.gBox(0.95, 0.2, 0.95), new T.MeshStandardMaterial({ color: 0x3b5678, metalness: 0.7, roughness: 0.3 }), sx * (rw / 2 - 0.18), -0.61, sz * (rd / 2 - 0.18)); baseGroup.add(corner);
        baseGroup.add(M(M.geoms.gSphere(0.06, 8, 6), rimMat, sx * (rw / 2 - 0.18), -0.5, sz * (rd / 2 - 0.18)));
      }
      // underside glowing conduits
      for (let i = -2; i <= 2; i++) {
        const bar = new T.Mesh(M.geoms.gBox(totalW * 0.55, 0.06, 0.06), new T.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.25, blending: T.AdditiveBlending })); bar.position.set(0, -1.94, i * (totalD * 0.13)); baseGroup.add(bar);
      }
      // protocol layers
      const layerYs = [-0.95, -1.55, -2.15];
      layerYs.forEach((ly, i) => {
        const tex = makeProtocolTexture(i, mapDef);
        const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: i === 0 ? 0.5 : 0.38, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const mesh = new T.Mesh(M.geoms.gPlane(1, 1), mat); mesh.scale.set(totalW + 11 - i * 1.5, totalD + 9 - i * 1.2, 1); mesh.rotation.x = -PI / 2; mesh.position.y = ly; mesh.renderOrder = 1; root.add(mesh);
        this.layers.push({ mesh: mesh, tex: tex, speed: (i % 2 ? -1 : 1) * (0.008 + i * 0.004) });
      });
      // vertical data columns beneath the board
      const colMat = new T.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.12, blending: T.AdditiveBlending, depthWrite: false });
      this.columns = [];
      for (let i = 0; i < 12; i++) {
        const gx = 1 + rng() * (W - 2), gz = 1 + rng() * (H - 2);
        const p = this.worldPos(gx, gz);
        const h = 1.2 + rng() * 2.2;
        const c = new T.Mesh(M.geoms.gCyl(0.035 + rng() * 0.045, 0.08, h, 6), colMat); c.position.set(p.x, -1.0 - h / 2, p.z); root.add(c);
        this.columns.push({ mesh: c, baseY: c.position.y, h: h, phase: rng() * 6.28 });
      }

      /* ---------- far networks / backdrop ---------- */
      this.buildFarNetworks(pal, rng, mapDef);
      this.buildStarfield(pal, rng);
      this.buildFloatingPackets(pal, rng);

      /* ---------- map-specific environment ---------- */
      const envRoot = new T.Group(); root.add(envRoot); this.envRoot = envRoot;
      if (mapDef.environment === 'corporate') this.buildEnvCorporate(envRoot, pal, rng);
      else if (mapDef.environment === 'backbone') this.buildEnvBackbone(envRoot, pal, rng);
      else this.buildEnvIndustrial(envRoot, pal, rng);

      /* ---------- cells ---------- */
      this.cellGroup = new T.Group(); root.add(this.cellGroup);
      this.laneTiles = [];
      this.buildCells(mapDef, mapCells);

      /* ---------- entrances, exits, nodes, props ---------- */
      this.buildEntrancesAndExits(mapDef, mapCells);
      this.buildNodes(mapDef, mapCells);
      this.buildProps(mapDef, mapCells);
      this.buildPickMeshes(mapDef, mapCells);

      /* ---------- key lights ---------- */
      this.lights = new T.Group(); root.add(this.lights);
      const hemi = new T.HemisphereLight(pal.key, 0x0c1626, 1.38); this.lights.add(hemi);
      const key = new T.DirectionalLight(pal.key, 2.75); key.position.set(-8, 17, 10); key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -13; key.shadow.camera.right = 13; key.shadow.camera.top = 13; key.shadow.camera.bottom = -13; key.shadow.camera.near = 1; key.shadow.camera.far = 50; key.shadow.bias = -0.0007; key.shadow.normalBias = 0.035;
      this.lights.add(key); this.keyLight = key;
      const rim = new T.DirectionalLight(pal.rim, 1.55); rim.position.set(10, 8, -12); this.lights.add(rim);
      const fill = new T.PointLight(pal.warm, 58, 24, 2); fill.position.set(-totalW * 0.25, 5, totalD * 0.18); this.lights.add(fill);
      const fill2 = new T.PointLight(pal.accent, 46, 24, 2); fill2.position.set(totalW * 0.3, 4.5, -totalD * 0.2); this.lights.add(fill2);
      const fill3 = new T.PointLight(pal.key, 34, 22, 2); fill3.position.set(0, 6, 0); this.lights.add(fill3);
      this.mapLights = { hemi: hemi, key: key, rim: rim, fill: fill, fill2: fill2 };
      this.mergeStaticMap();
      this.defaultPose = this.computeDefaultPose();
      return this;
    }

    // Combine static meshes that share a material into a single draw call.
    // Animated groups (nodes, gates, exits, far clusters), pick planes and glass shells stay separate.
    mergeStaticMap() {
      const root = this.root;
      root.updateMatrixWorld(true);
      const keep = new Set();
      for (const v of this.nodeViews.values()) if (v.group) keep.add(v.group);
      for (const v of this.entranceViews.values()) if (v.group) keep.add(v.group);
      for (const v of this.exitViews.values()) if (v.group) keep.add(v.group);
      for (const fc of (this.farClusters || [])) if (fc.group) keep.add(fc.group);
      for (const m of this.pickMeshes) keep.add(m);
      for (const d of (this.decor || [])) if (d.group) keep.add(d.group);
      const isKept = (o) => { let p = o; while (p && p !== root) { if (keep.has(p)) return true; p = p.parent; } return false; };
      const buckets = new Map();
      root.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
        const mat = o.material;
        if (mat.isShaderMaterial || mat.isSpriteMaterial) return;
        if (mat.transparent && mat.blending !== T.AdditiveBlending) return;
        if (isKept(o)) return;
        const g = o.geometry;
        if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return;
        if (!g.attributes.position.count) return;
        const key = mat.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + (o.renderOrder || 0);
        let b = buckets.get(key);
        if (!b) { b = { mat: mat, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder || 0, parts: [] }; buckets.set(key, b); }
        b.parts.push(o);
      });
      const v3 = new T.Vector3(), n3 = new T.Vector3(), nm = new T.Matrix3();
      for (const b of buckets.values()) {
        if (b.parts.length < 2) continue;
        let vCount = 0, iCount = 0;
        for (const mesh of b.parts) {
          const g = mesh.geometry; vCount += g.attributes.position.count;
          iCount += g.index ? g.index.count : g.attributes.position.count;
        }
        const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
        const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
        let vo = 0, io = 0;
        for (const mesh of b.parts) {
          const g = mesh.geometry; const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
          nm.getNormalMatrix(mesh.matrixWorld);
          for (let i = 0; i < pa.count; i++) {
            v3.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld);
            pos[(vo + i) * 3] = v3.x; pos[(vo + i) * 3 + 1] = v3.y; pos[(vo + i) * 3 + 2] = v3.z;
            n3.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
            nor[(vo + i) * 3] = n3.x; nor[(vo + i) * 3 + 1] = n3.y; nor[(vo + i) * 3 + 2] = n3.z;
            uv[(vo + i) * 2] = ua.getX(i); uv[(vo + i) * 2 + 1] = ua.getY(i);
          }
          if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo; }
          else { for (let i = 0; i < pa.count; i++) idx[io++] = vo + i; }
          vo += pa.count;
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
        geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        geo.setIndex(new T.BufferAttribute(idx, 1));
        geo.computeBoundingSphere(); geo.computeBoundingBox();
        const merged = new T.Mesh(geo, b.mat);
        merged.castShadow = !!b.castShadow; merged.receiveShadow = !!b.receiveShadow; merged.renderOrder = b.renderOrder;
        merged.matrixAutoUpdate = false;
        root.add(merged);
        this._mergedGeos.push(geo);
        for (const mesh of b.parts) {
          if (mesh.parent) mesh.parent.remove(mesh);
        }
      }
    }

    computeDefaultPose() {
      const aspect = this.aspect || 16 / 9;
      const fitW = (this.W * WORLD.CELL + 3.2);
      const fitD = (this.H * WORLD.CELL + 3.2);
      const fov = 40 * PI / 180;
      const dW = fitW / (2 * Math.tan(fov / 2) * aspect) * 0.88;
      const dD = fitD / (2 * Math.tan(fov / 2)) * 0.8 / Math.sin(0.92);
      const dist = Math.max(19, dW, dD * 0.75);
      const extra = Math.max(0, Math.max(this.W, this.H * 0.9) - 14) * 1.1;
      // shift the composition up/left a little so the default view clears the right column and bottom dock
      return { gx: (this.W - 1) / 2 + 0.65, gz: (this.H - 1) / 2 + 0.67, az: -0.30, elev: 0.88, dist: Math.min(40, dist * 1.12 + 4.48 + extra) };
    }

    buildBackdrop(pal, mapDef) {
      const fog = new T.Color(pal.fog), rim = new T.Color(pal.rim), acc = new T.Color(pal.accent);
      const top = fog.clone().lerp(new T.Color(0x02050c), 0.35);
      const bottom = fog.clone().lerp(new T.Color(0x02040a), 0.42);
      const horizon = fog.clone().lerp(rim, 0.55).lerp(acc, 0.14);
      const horizon2 = fog.clone().lerp(acc, 0.42);
      const mat = new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
        uniforms: {
          uTime: { value: 0 }, uTop: { value: top }, uHorizon: { value: horizon }, uHorizon2: { value: horizon2 }, uBottom: { value: bottom }
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vDir; uniform float uTime; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uHorizon2; uniform vec3 uBottom;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
          void main(){
            vec3 d = normalize(vDir);
            float h = d.y;
            vec3 col = mix(uBottom, uHorizon, smoothstep(-0.55, 0.05, h));
            col = mix(col, uHorizon2, smoothstep(0.0, 0.16, h) * (1.0 - smoothstep(0.16, 0.5, h)) * 0.42);
            col = mix(col, uTop, smoothstep(0.1, 0.85, h));
            // soft aurora ribbons near the horizon
            float ang = atan(d.z, d.x);
            float ribbon = 0.5 + 0.5 * sin(ang * 3.0 + d.y * 9.0 + uTime * 0.06 + noise(d.xz * 2.0 + uTime * 0.02) * 2.2);
            ribbon = pow(ribbon, 4.0) * exp(-abs(h - 0.18) * 5.2);
            col += mix(uHorizon, uHorizon2, 0.5) * ribbon * 0.5;
            // nebula clouds
            float n = noise(d.xz * 3.0 + vec2(uTime * 0.008, -uTime * 0.005)) * noise(d.xz * 7.0 - vec2(0.0, uTime * 0.01));
            col += uHorizon2 * pow(n, 2.2) * 0.32 * smoothstep(-0.8, 0.3, h) * (1.0 - smoothstep(0.45, 0.95, h));
            // crisp stars
            vec2 sp = vec2(atan(d.z, d.x) * 110.0, d.y * 190.0);
            float st = hash(floor(sp));
            float star = smoothstep(0.995, 1.0, st) * (0.35 + 0.65 * hash(floor(sp * 2.17)));
            col += vec3(0.72, 0.88, 1.0) * star * smoothstep(-0.8, 0.15, h) * 0.8;
            gl_FragColor = vec4(col, 1.0);
          }`
      });
      const dome = new T.Mesh(new T.SphereGeometry(66, 32, 20), mat); dome.renderOrder = -20; dome.frustumCulled = false; this.root.add(dome);
      this.backdropMat = mat;
    }

    buildWirelessPaths(pal) {
      const ent = Array.from(this.cells.values()).filter(c => c.type === 'entrance');
      const ex = Array.from(this.cells.values()).filter(c => c.type === 'exit');
      const mat = new T.LineDashedMaterial({ color: pal.accent, transparent: true, opacity: 0.32, dashSize: 0.46, gapSize: 0.5, depthWrite: false, blending: T.AdditiveBlending });
      const group = new T.Group(); group.renderOrder = 4;
      for (const a of ent) for (const b of ex) {
        const pa = this.worldPos(a.x, a.z), pb = this.worldPos(b.x, b.z);
        const geo = new T.BufferGeometry().setFromPoints([new T.Vector3(pa.x, 2.72, pa.z), new T.Vector3(pb.x, 2.72, pb.z)]);
        const line = new T.Line(geo, mat); line.computeLineDistances(); group.add(line);
      }
      this.root.add(group); this.wirelessGroup = group;
    }

    buildFarNetworks(pal, rng, mapDef) {
      const far = new T.Group(); this.farGroup = far; this.root.add(far);
      const accent = new T.Color(pal.accent), rim = new T.Color(pal.rim);
      const matDark = new T.MeshStandardMaterial({ color: 0x071020, metalness: 0.6, roughness: 0.45 });
      const matRim = new T.MeshBasicMaterial({ color: rim, transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false });
      const matAcc = new T.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false });
      const lineMat = new T.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.22, blending: T.AdditiveBlending });
      this.farClusters = [];
      const industrial = mapDef.environment === 'industrial';
      const backbone = mapDef.environment === 'backbone';
      const count = 14;
      for (let i = 0; i < count; i++) {
        const ang = i / count * PI * 2 + rng() * 0.4;
        const radius = 25 + rng() * 15;
        const cx = Math.cos(ang) * radius, cz = Math.sin(ang) * radius * 0.82;
        const cy = -4 + rng() * 8;
        const size = 1.5 + rng() * 2.6;
        const cl = new T.Group(); cl.position.set(cx, cy, cz); far.add(cl);
        const nodeCount = 2 + Math.floor(rng() * 4);
        const pts = [];
        for (let k = 0; k < nodeCount; k++) {
          const w = size * (0.5 + rng() * 0.6), h = size * (0.35 + rng() * (industrial ? 1.5 : 1.0)), d = size * (0.5 + rng() * 0.7);
          const bx = (rng() - 0.5) * size * 2.4, bz = (rng() - 0.5) * size * 2.0, by = (rng() - 0.5) * size * 0.7;
          let b;
          if (industrial) { b = M(M.geoms.gCyl(w * 0.3, w * 0.4, h, 8), matDark, bx, by, bz); }
          else if (backbone && k % 2 === 0) { b = M(M.geoms.gCyl(w * 0.22, w * 0.5, h, 6), matDark, bx, by, bz); }
          else { b = M(M.geoms.gBox(w, h, d), matDark, bx, by, bz); }
          cl.add(b);
          const capY = by + h / 2;
          const glow = M(M.geoms.gBox(w * 0.7, 0.035, d * 0.7), k % 2 ? matRim : matAcc, bx, capY + 0.01, bz); cl.add(glow);
          const beacon = M(M.geoms.gSphere(0.07 + rng() * 0.06, 6, 5), k % 2 ? matAcc : matRim, bx, capY + 0.1, bz); cl.add(beacon);
          pts.push(new T.Vector3(bx, capY, bz));
        }
        // connecting arcs
        for (let k = 0; k < pts.length - 1; k++) {
          const mid = pts[k].clone().add(pts[k + 1]).multiplyScalar(0.5); mid.y += 0.7 + rng() * 0.8;
          const curve = new T.QuadraticBezierCurve3(pts[k], mid, pts[k + 1]);
          const geo = new T.BufferGeometry().setFromPoints(curve.getPoints(14));
          cl.add(new T.Line(geo, lineMat));
        }
        cl.rotation.y = rng() * PI;
        this.farClusters.push({ group: cl, baseY: cy, phase: rng() * 6.28, spin: (rng() - 0.5) * 0.05 });
      }
    }

    buildStarfield(pal, rng) {
      const n = 520; const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = rng() * PI * 2, r = 28 + rng() * 48, y = (rng() - 0.25) * 38;
        arr[i * 3] = Math.cos(a) * r; arr[i * 3 + 1] = y; arr[i * 3 + 2] = Math.sin(a) * r;
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const mat = new T.PointsMaterial({ color: pal.key, size: 0.09, transparent: true, opacity: 0.7, sizeAttenuation: true, depthWrite: false, blending: T.AdditiveBlending });
      const pts = new T.Points(geo, mat); this.stars = pts; this.root.add(pts);
    }

    buildFloatingPackets(pal, rng) {
      const n = 180; const arr = new Float32Array(n * 3); const seeds = [];
      for (let i = 0; i < n; i++) {
        const x = (rng() - 0.5) * (this.W * WORLD.CELL + 16);
        const z = (rng() - 0.5) * (this.H * WORLD.CELL + 14);
        const y = -2.2 + rng() * 7.5;
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
        seeds.push({ x: x, y: y, z: z, sp: 0.15 + rng() * 0.45, ph: rng() * 6.28, amp: 0.4 + rng() * 1.1 });
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const mat = new T.PointsMaterial({ color: pal.accent, size: 0.075, transparent: true, opacity: 0.7, depthWrite: false, blending: T.AdditiveBlending });
      const pts = new T.Points(geo, mat); pts.frustumCulled = false; this.packets = pts; this.packetSeeds = seeds; this.root.add(pts);
    }

    /* ================================================================ */
    /* Environment: corporate                                            */
    /* ================================================================ */
    addHoloTower(group, wx, wz, w, h, d, color, rot) {
      const g = new T.Group(); g.position.set(wx, 0, wz); group.add(g);
      const c = new T.Color(color);
      const mat = new T.MeshStandardMaterial({ color: 0x0a192c, metalness: 0.55, roughness: 0.26, transparent: true, opacity: 0.62, emissive: c.getHex(), emissiveIntensity: 0.16 });
      const matDark = new T.MeshStandardMaterial({ color: 0x071526, metalness: 0.65, roughness: 0.3, transparent: true, opacity: 0.78 });
      const glowMat = new T.MeshBasicMaterial({ color: c.clone().lerp(new T.Color(0xffffff), 0.25), transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false });
      const edgeMat = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.4, blending: T.AdditiveBlending });
      const baseY = -1.8;
      // tiered silhouette
      const h1 = h * 0.58, h2 = h * 0.3, h3 = h * 0.12;
      const b1 = M(M.geoms.gBox(w, h1, d), matDark, 0, baseY + h1 / 2 + 0.6, 0); g.add(b1);
      const b2 = M(M.geoms.gBox(w * 0.74, h2, d * 0.76), mat, 0, baseY + 0.6 + h1 + h2 / 2, 0); g.add(b2);
      const b3 = M(M.geoms.gBox(w * 0.42, h3, d * 0.44), matDark, 0, baseY + 0.6 + h1 + h2 + h3 / 2, 0); g.add(b3);
      // glowing window ledges
      const ledges = Math.max(3, Math.floor(h1 / 0.42));
      for (let i = 0; i < ledges; i++) {
        const yy = baseY + 0.6 + 0.28 + i * (h1 / ledges) * 0.88;
        if (i % 2 === 0) g.add(M(M.geoms.gBox(w * 1.01, 0.035, d * 1.01), edgeMat, 0, yy, 0));
        else g.add(M(M.geoms.gBox(w * 0.78, 0.085, d * 0.78), glowMat, 0, yy, 0));
        // lit window columns
        for (const sx of [-0.28, 0.22]) {
          const win = M(M.geoms.gBox(w * 0.1, 0.14, 0.02), new T.MeshBasicMaterial({ color: 0x9fe9ff, transparent: true, opacity: 0.35 + 0.25 * ((i + (sx > 0 ? 1 : 0)) % 2), blending: T.AdditiveBlending, depthWrite: false }), sx * w, yy + 0.07, d / 2 + 0.012); g.add(win);
        }
      }
      g.add(M(M.geoms.gBox(w * 0.76, 0.04, d * 0.78), edgeMat, 0, baseY + 0.6 + h1 - 0.02, 0));
      g.add(M(M.geoms.gBox(w * 0.58, 0.28, d * 0.6), glowMat, 0, baseY + 0.6 + h1 + h2 * 0.45, 0));
      // spire + beacon
      const spire = M(M.geoms.gCyl(0.025, 0.08, h3 + 0.55, 6), matDark, 0, baseY + 0.6 + h1 + h2 + h3 + 0.25, 0); g.add(spire);
      const beacon = M(M.geoms.gSphere(0.09, 8, 6), M.glowMat(color, 2.4), 0, baseY + 0.6 + h1 + h2 + h3 + 0.58, 0); g.add(beacon);
      const beaco2 = M(M.geoms.gOcta(0.16, 0), glowMat, 0, baseY + 0.6 + h1 + h2 + h3 + 0.78, 0); g.add(beaco2);
      // crisp holographic edges
      const holoEdge = new T.LineSegments(new T.EdgesGeometry(M.geoms.gBox(w, h1, d)), new T.LineBasicMaterial({ color: color, transparent: true, opacity: 0.5 })); holoEdge.position.y = baseY + h1 / 2 + 0.6; g.add(holoEdge);
      // base pedestal
      g.add(M(M.geoms.gCyl(w * 0.7, w * 0.84, 0.16, 8), matDark, 0, baseY + 0.52, 0));
      g.add(M(M.geoms.gBox(w * 0.86, 0.035, d * 0.86), edgeMat, 0, baseY + 0.6, 0));
      g.rotation.y = rot || 0;
      g.userData.beacon = beaco2;
      return g;
    }
    addVoidServer(group, gx, gz, w, h, d, color, accent) {
      const p = this.worldPos(gx, gz);
      const g = new T.Group(); g.position.set(p.x, -0.02, p.z); group.add(g);
      const env = this.mapDef.environment;
      const bodyColor = env === 'industrial' ? 0x1d2c28 : (env === 'backbone' ? 0x16294a : 0x102235);
      const rack = M.buildServerRack(h, color, accent, bodyColor); rack.scale.set(w / 0.34, 1, d / 0.3); g.add(rack);
      return g;
    }
    addVoidDesk(group, gx, gz, rot, color) {
      const p = this.worldPos(gx, gz); const g = new T.Group(); g.position.set(p.x, -0.02, p.z); g.rotation.y = rot || 0; group.add(g);
      const top = M(M.geoms.gBox(0.7, 0.05, 0.5), M.mat(0x3e5c7a, { metalness: 0.55, roughness: 0.35 }), 0, 0.34, 0); g.add(top);
      for (const [sx, sz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) g.add(M(M.geoms.gBox(0.05, 0.34, 0.05), M.mat(0x162a42), sx, 0.17, sz));
      const mon = M(M.geoms.gBox(0.3, 0.24, 0.035), M.mat(0x0a1830, { emissive: color, emissiveIntensity: 0.8 }), 0, 0.55, -0.1); mon.rotation.x = -0.15; g.add(mon);
      const scr = M(M.geoms.gBox(0.24, 0.17, 0.02), M.glowMat(color, 1.6), 0, 0.55, -0.075); scr.rotation.x = -0.15; g.add(scr);
      const keyb = M(M.geoms.gBox(0.36, 0.025, 0.14), M.mat(0x1d3554), 0, 0.38, 0.14); g.add(keyb);
      // glass partition
      const glassMat = new T.MeshStandardMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.16, metalness: 0.1, roughness: 0.1, depthWrite: false });
      g.add(M(M.geoms.gBox(0.04, 0.6, 0.72), glassMat, 0.42, 0.4, 0));
      return g;
    }
    addTank(group, gx, gz, r, h, color) {
      const p = this.worldPos(gx, gz); const g = new T.Group(); g.position.set(p.x, -0.02, p.z); group.add(g);
      g.add(M(M.geoms.gCyl(r, r, h, 12), M.mat(0x27435f, { metalness: 0.65, roughness: 0.32 }), 0, h / 2, 0));
      g.add(M(M.geoms.gCyl(r * 0.82, r * 0.82, 0.035, 12), M.glowMat(color, 1.6), 0, h * 0.72, 0));
      const dome = M(M.geoms.gSphere(r, 12, 8, 0, PI * 2, 0, PI / 2), M.mat(0x3c6288, { metalness: 0.65, roughness: 0.32 }), 0, h, 0); g.add(dome);
      g.add(M(M.geoms.gCyl(r * 0.16, r * 0.2, 0.14, 8), M.mat(0x9db6cf), 0, h + r * 0.55, 0));
      return g;
    }
    buildEnvCorporate(envRoot, pal, rng) {
      const W = this.W, H = this.H;
      const halfW = (W - 1) / 2 * WORLD.CELL, halfD = (H - 1) / 2 * WORLD.CELL;
      // outer holographic campus skyline
      const sky = new T.Group(); envRoot.add(sky);
      const towers = [
        [-halfW - 0.8, -halfD * 0.72, 1.25, 4.6, 1.2, 0x45c9ff], [-halfW - 1.5, halfD * 0.28, 1.05, 3.2, 1.1, 0x3a87ff],
        [halfW + 0.9, -halfD * 0.62, 1.3, 5.0, 1.3, 0x55d6ff], [halfW + 1.7, halfD * 0.48, 1.0, 2.8, 1.0, 0x4d7dff],
        [-halfW * 0.45, -halfD - 1.1, 1.1, 3.0, 1.0, 0x42b9ff], [halfW * 0.42, -halfD - 1.3, 1.3, 3.6, 1.1, 0x6fa8ff]
      ];
      for (const t of towers) this.addHoloTower(sky, t[0], t[1], t[2], t[3], t[4], t[5], rng() * 0.6 - 0.3);
      // DMZ rack row at top center
      for (let x = 5; x <= 9; x++) this.addVoidServer(envRoot, x, 0, 0.82, 0.52 + (x % 2) * 0.08, 0.76, 0x3f9cff, 0x5fe7ff);
      // office cubicles on left flank
      this.addVoidDesk(envRoot, 0, 2, 0.5, 0x5fe7ff);
      this.addVoidDesk(envRoot, 1, 3, -0.4, 0x6be0ff);
      this.addVoidDesk(envRoot, 0, 4, 0.8, 0x4bb5ff);
      this.addVoidDesk(envRoot, 1, 5, 0.2, 0x5fe7ff);
      // business cluster right flank
      this.addVoidServer(envRoot, 13, 2, 0.78, 0.62, 0.72, 0x3f8dff, 0xffb14a);
      this.addVoidServer(envRoot, 14, 3, 0.78, 0.5, 0.72, 0x3f8dff, 0x5fe7ff);
      this.addVoidDesk(envRoot, 13, 4, -0.6, 0xffb14a);
      this.addVoidDesk(envRoot, 14, 5, 0.3, 0x5fe7ff);
      // HVAC units and racks in gaps
      for (const [gx, gz, h, c] of [[4, 6, 0.36, 0x5fe7ff], [5, 6, 0.44, 0x506eff], [9, 6, 0.42, 0x5fe7ff], [10, 6, 0.36, 0x506eff], [4, 5, 0.34, 0x4f8fff], [10, 5, 0.34, 0x4f8fff]]) {
        this.addVoidServer(envRoot, gx, gz, 0.78, h, 0.78, 0x3e8fff, c);
      }
      for (const [gx, gz] of [[5, 9], [6, 9], [8, 9], [9, 9]]) this.addVoidDesk(envRoot, gx, gz, (gx + gz) * 0.7, 0x5fe7ff);
      // DR backup tanks at bottom corners
      this.addTank(envRoot, 0, 8, 0.32, 0.42, 0x5fe7ff); this.addTank(envRoot, 1, 9, 0.3, 0.5, 0x5fe7ff);
      this.addTank(envRoot, 0, 10, 0.3, 0.36, 0xffb14a); this.addTank(envRoot, 14, 8, 0.32, 0.44, 0x5fe7ff);
      this.addTank(envRoot, 13, 9, 0.3, 0.5, 0x5fe7ff); this.addTank(envRoot, 14, 10, 0.3, 0.38, 0xffb14a);
      // decorative pipes / cable trays along edges
      const pipeCol = 0x3d6b92;
      for (const [gx, gz, rot] of [[0, 6.6, 0.2], [14, 6.6, -0.2]]) {
        const p = this.worldPos(gx, gz); const pipe = M.buildPipe(1.8, 0.05, pipeCol); pipe.position.set(p.x, 0.05, p.z); pipe.rotation.y = PI / 2 + rot; envRoot.add(pipe);
      }
      // amber old-system glow strips on side old towers
      for (const [gx, gz] of [[0, 3], [14, 3], [0, 7], [14, 7]]) {
        const p = this.worldPos(gx, gz); envRoot.add(M(M.geoms.gBox(0.05, 0.02, 0.8), M.glowMat(0xff9a4a, 1.4, { transparent: true, opacity: 0.6 }), p.x, 0.02, p.z));
      }
      // Zone labels
      this.addZoneLabel(envRoot, 7, 1.05, 0.62, 'DMZ 互联区', '#5fe7ff', 1.55);
      this.addZoneLabel(envRoot, 0.2, 5.15, 0.35, '旧系统网段', '#ffb14a', 1.5);
      this.addZoneLabel(envRoot, 7, 9.82, 0.2, '灾备环', '#5fe7ff', 1.35);
    }
    addZoneLabel(parent, gx, gz, y, text, color, scale) {
      const p = this.worldPos(gx, gz);
      const sp = M.makeLabelSprite(text, { color: color, scale: (scale || 1.7) * 0.9, textColor: color });
      sp.material.opacity = 0.82; sp.position.set(p.x, y + 0.15, p.z); parent.add(sp); this.labels.push(sp);
      return sp;
    }

    /* ================================================================ */
    /* Environment: backbone                                             */
    /* ================================================================ */
    buildEnvBackbone(envRoot, pal, rng) {
      const W = this.W, H = this.H;
      const halfW = (W - 1) / 2 * WORLD.CELL, halfD = (H - 1) / 2 * WORLD.CELL;
      // public stream band across rows 4-5
      const center = this.worldPos(0, 4.5);
      const streamMat = makeStreamMaterial(); this.streamMat = streamMat;
      const sw = W * WORLD.CELL + 12, sd = 2.45 * WORLD.CELL;
      const streamGlow = M(M.geoms.gPlane(1, 1), new T.MeshBasicMaterial({ color: 0x3b78ff, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false }), 0, -0.048, center.z);
      streamGlow.scale.set(sw, sd * 1.32, 1); streamGlow.rotation.x = -PI / 2; streamGlow.renderOrder = 2; envRoot.add(streamGlow);
      const stream = M(M.geoms.gPlane(1, 1), streamMat, 0, -0.035, center.z); stream.scale.set(sw, sd, 1); stream.rotation.x = -PI / 2; stream.renderOrder = 3; envRoot.add(stream);
      // glow borders along stream
      for (const sz of [-1, 1]) {
        const border = M(M.geoms.gBox(sw, 0.035, 0.05), M.glowMat(0x58e5ff, 1.8, { transparent: true, opacity: 0.65 }), 0, 0.0, center.z + sz * sd / 2); envRoot.add(border);
      }
      this.streamPts = [];
      const n = 150; const arr = new Float32Array(n * 3); const seeds = [];
      for (let i = 0; i < n; i++) {
        seeds.push({ x: (rng() - 0.5) * sw, off: (rng() - 0.5) * sd * 0.86, sp: 1.6 + rng() * 3.2, ph: rng() * 6.28, hue: rng() });
        arr[i * 3] = seeds[i].x; arr[i * 3 + 1] = 0.02; arr[i * 3 + 2] = center.z + seeds[i].off;
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const pm = new T.PointsMaterial({ color: 0xc4f9ff, size: 0.11, transparent: true, opacity: 1.0, blending: T.AdditiveBlending, depthWrite: false });
      const pts = new T.Points(geo, pm); pts.frustumCulled = false; envRoot.add(pts); this.streamPoints = { pts: pts, geo: geo, seeds: seeds, sw: sw, cz: center.z, sd: sd };

      // tunnel at col 4 rows 3..6
      const tx = this.worldPos(4, 0).x;
      const zA = this.worldPos(4, 3.35).z, zB = this.worldPos(4, 6.2).z;
      const tunnel = new T.Group(); envRoot.add(tunnel);
      const ribMat = M.mat(0x2a4a72, { metalness: 0.75, roughness: 0.28, emissive: 0x081d33, emissiveIntensity: 0.6 });
      const ribGlow = M.glowMat(0x5fe7ff, 2.6);
      const canopyMat = new T.MeshBasicMaterial({ color: 0x62d8ff, transparent: true, opacity: 0.085, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      for (let i = 0; i <= 4; i++) {
        const z = zA + (zB - zA) * i / 4;
        const rib = new T.Mesh(M.geoms.gTorus(0.48, 0.046, 8, 28, PI), ribMat); rib.position.set(tx, 0.09, z); tunnel.add(rib);
        const arcGlow = new T.Mesh(M.geoms.gTorus(0.455, 0.014, 6, 28, PI), ribGlow); arcGlow.position.set(tx, 0.09, z); tunnel.add(arcGlow);
        for (const sx of [-0.44, 0.44]) {
          tunnel.add(M(M.geoms.gBox(0.14, 0.24, 0.14), ribMat, tx + sx, 0.12, z));
          tunnel.add(M(M.geoms.gSphere(0.032, 6, 5), M.glowMat(0x8ff2ff, 2.6), tx + sx, 0.25, z));
        }
        tunnel.add(M(M.geoms.gBox(0.09, 0.045, 0.09), M.glowMat(0x5fe7ff, 2.2), tx, 0.59, z));
      }
      // translucent canopy strips over the tunnel
      const canopy = M(M.geoms.gBox(0.52, 0.015, zB - zA - 0.25), canopyMat, tx, 0.57, (zA + zB) / 2); tunnel.add(canopy);
      const topLine = M(M.geoms.gBox(0.04, 0.03, zB - zA - 0.2), M.glowMat(0x7fe9ff, 1.9), tx, 0.6, (zA + zB) / 2); tunnel.add(topLine);
      // side glass rails
      for (const sx of [-1, 1]) {
        const rail = M(M.geoms.gBox(0.05, 0.065, zB - zA), M.glowMat(0x5fe7ff, 2.2, { transparent: true, opacity: 0.9 }), tx + sx * 0.41, 0.16, (zA + zB) / 2); tunnel.add(rail);
      }
      // old dedicated line at col 12 rows 3..6
      const ox = this.worldPos(12, 0).x;
      const oldLine = new T.Group(); envRoot.add(oldLine);
      for (const sx of [-1, 1]) {
        oldLine.add(M(M.geoms.gBox(0.07, 0.22, zB - zA), M.mat(0x50321d, { metalness: 0.7, roughness: 0.36 }), ox + sx * 0.4, 0.1, (zA + zB) / 2));
        oldLine.add(M(M.geoms.gBox(0.035, 0.035, zB - zA - 0.2), M.glowMat(0xff9a3c, 1.9, { transparent: true, opacity: 0.85 }), ox + sx * 0.4, 0.225, (zA + zB) / 2));
        for (let i = 0; i <= 5; i++) {
          oldLine.add(M(M.geoms.gBox(0.11, 0.3, 0.11), M.mat(0x8a5a2d, { metalness: 0.65, roughness: 0.35 }), ox + sx * 0.4, 0.15, zA + (zB - zA) * i / 5));
        }
      }
      for (let i = 0; i < 6; i++) {
        const z = zA + (zB - zA) * (i + 0.5) / 6;
        oldLine.add(M(M.geoms.gBox(0.72, 0.025, 0.05), M.glowMat(0xffa64a, 1.5), ox, 0.23, z));
      }
      // data center side modules (left & right bottom)
      const addDC = (xExit, side) => {
        const tx0 = this.worldPos(xExit, 0).x;
        const sideX = tx0 + side * (this.worldPos(6, 0).x - this.worldPos(5, 0).x) * 1.5;
        // cooling tanks & racks on void cells near bottom corners
        const cellsLeft = xExit === 4 ? [[0, 8], [1, 8], [0, 9], [1, 9], [0, 10], [1, 10]] : [[15, 8], [16, 8], [15, 9], [16, 9], [15, 10], [16, 10]];
        cellsLeft.forEach((cc, i) => {
          const p = this.worldPos(cc[0], cc[1]);
          if (i % 2 === 0) { const t = this.addTank(envRoot, cc[0], cc[1], 0.3, 0.42 + (i % 3) * 0.08, 0x5fe7ff); }
          else this.addVoidServer(envRoot, cc[0], cc[1], 0.76, 0.58 + (i % 3) * 0.06, 0.72, 0x4a7bff, 0x5fe7ff);
        });
        // offboard cooling stack (floating just outside the slab at bottom)
        for (let k = 0; k < 2; k++) {
          const wx = tx0 + (k === 0 ? -0.8 : 0.8);
          const wz = this.worldPos(0, H - 0.1).z + 0.95 + k * 0.35;
          const g = new T.Group(); g.position.set(wx, -0.15, wz); envRoot.add(g);
          g.add(M(M.geoms.gCyl(0.28, 0.36, 1.2, 12), M.mat(0x213a5d, { metalness: 0.68, roughness: 0.32 }), 0, 0.6, 0));
          g.add(M(M.geoms.gCyl(0.32, 0.32, 0.06, 12), M.glowMat(0x5fe7ff, 1.6), 0, 1.08, 0));
          g.add(M(M.geoms.gTorus(0.33, 0.025, 6, 20), M.glowMat(0x4e8aff, 1.8), 0, 1.2, 0).rotateX(PI / 2));
          const cap = M(M.geoms.gCyl(0.2, 0.28, 0.3, 12), M.mat(0x2c4b71, { metalness: 0.65, roughness: 0.3 }), 0, 1.4, 0); g.add(cap);
        }
      };
      addDC(4, -1); addDC(12, 1);
      // relay pylons at corners and top
      const pylonCells = [[0, 0], [16, 0], [0, 6], [16, 6], [7, 0], [9, 0]];
      for (const [gx, gz] of pylonCells) {
        const p = this.worldPos(gx, gz); const g = new T.Group(); g.position.set(p.x, -0.02, p.z); envRoot.add(g);
        g.add(M(M.geoms.gCyl(0.035, 0.07, 0.95, 6), M.mat(0x2d4a70, { metalness: 0.7, roughness: 0.3 }), 0, 0.48, 0));
        g.add(M(M.geoms.gTorus(0.17, 0.02, 6, 20), M.glowMat(0x5fe7ff, 1.8), 0, 0.86, 0));
        g.add(M(M.geoms.gTorus(0.11, 0.016, 6, 18), M.glowMat(0xff67d8, 1.8), 0, 0.72, 0));
        g.add(M(M.geoms.gSphere(0.055, 8, 6), M.glowMat(0xff8b5a, 2.6), 0, 1.04, 0));
        this.decor.push({ type: 'pylon', group: g, phase: rng() * 6.28 });
      }
      // outer holo data centers
      const sky = new T.Group(); envRoot.add(sky);
      this.addHoloTower(sky, -halfW - 1.0, -halfD * 0.72, 1.4, 4.8, 1.3, 0x6a7dff, 0.3);
      this.addHoloTower(sky, halfW + 0.9, -halfD * 0.66, 1.5, 5.4, 1.4, 0x4bd8ff, -0.3);
      this.addHoloTower(sky, -halfW - 1.6, halfD * 0.46, 1.2, 3.3, 1.1, 0x8b6bff, -0.2);
      this.addHoloTower(sky, halfW + 1.7, halfD * 0.48, 1.2, 3.7, 1.1, 0x5f8cff, 0.15);
      // zone labels
      this.addZoneLabel(envRoot, 4, 3.55, 0.7, '专线隧道', '#5fe7ff', 1.35);
      this.addZoneLabel(envRoot, 12, 3.55, 0.7, '旧专线', '#ffb14a', 1.3);
      this.addZoneLabel(envRoot, 1.5, 4.12, 0.22, '公网流', '#67d8ff', 1.4);
    }

    /* ================================================================ */
    /* Environment: industrial                                           */
    /* ================================================================ */
    buildEnvIndustrial(envRoot, pal, rng) {
      const W = this.W, H = this.H;
      const halfW = (W - 1) / 2 * WORLD.CELL, halfD = (H - 1) / 2 * WORLD.CELL;
      // hazard planes over air-gap void regions (x5-7 and x9-11, z3-6)
      const hazardTex = makeHazardTexture('#ff7a3c', '#4de8ff');
      const gapMat = new T.MeshBasicMaterial({ map: hazardTex, color: 0xffffff, transparent: true, opacity: 0.9 });
      const regions = [{ x0: 5, x1: 7, z0: 3, z1: 6 }, { x0: 9, x1: 11, z0: 3, z1: 6 }];
      for (const rg of regions) {
        const a = this.worldPos(rg.x0 - 0.5, rg.z0 - 0.5), b = this.worldPos(rg.x1 + 0.5, rg.z1 + 0.5);
        const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, w = b.x - a.x, d = b.z - a.z;
        const plane = new T.Mesh(M.geoms.gPlane(1, 1), gapMat); plane.scale.set(w, d, 1); plane.rotation.x = -PI / 2; plane.position.set(cx, 0.004, cz); plane.renderOrder = 2; envRoot.add(plane);
        // inner furnace glow
        const coreGlow = new T.Mesh(M.geoms.gPlane(1, 1), new T.MeshBasicMaterial({ color: 0xff7a2e, transparent: true, opacity: 0.26, blending: T.AdditiveBlending, depthWrite: false }));
        coreGlow.scale.set(w * 0.72, d * 0.78, 1); coreGlow.rotation.x = -PI / 2; coreGlow.position.set(cx, 0.012, cz); coreGlow.renderOrder = 3; envRoot.add(coreGlow);
        const gapLight = new T.PointLight(0xff7a3c, 34, 7.5, 2); gapLight.position.set(cx, 0.8, cz); envRoot.add(gapLight);
        // glowing hazard rim
        const rimM = M.glowMat(0xff8a3c, 2.4, { transparent: true, opacity: 0.92 });
        for (const [sx, sz, lx, lz] of [[0, d / 2, w, 0.06], [0, -d / 2, w, 0.06], [w / 2, 0, 0.06, d], [-w / 2, 0, 0.06, d]]) {
          envRoot.add(M(M.geoms.gBox(lx, 0.035, lz), rimM, cx + sx, 0.02, cz + sz));
        }
        // faint inner grid cross
        envRoot.add(M(M.geoms.gBox(0.035, 0.024, d * 0.86), M.glowMat(0x4de8ff, 1.7, { transparent: true, opacity: 0.62 }), cx, 0.022, cz));
        envRoot.add(M(M.geoms.gBox(w * 0.86, 0.024, 0.035), M.glowMat(0x4de8ff, 1.7, { transparent: true, opacity: 0.62 }), cx, 0.022, cz));
        // hazard corner posts
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          envRoot.add(M(M.geoms.gCyl(0.045, 0.06, 0.28, 6), M.mat(0x2a3338, { metalness: 0.6, roughness: 0.4 }), cx + sx * w * 0.47, 0.11, cz + sz * d * 0.47));
          envRoot.add(M(M.geoms.gBox(0.028, 0.18, 0.028), M.glowMat(0xffb14a, 2.4), cx + sx * w * 0.47, 0.27, cz + sz * d * 0.47));
          envRoot.add(M(M.geoms.gSphere(0.045, 6, 5), M.glowMat(0xffd27a, 3.0), cx + sx * w * 0.47, 0.38, cz + sz * d * 0.47));
        }
      }
      // rising ember particles from the gap
      const n = 190; const arr = new Float32Array(n * 3); const seeds = [];
      for (let i = 0; i < n; i++) {
        const reg = regions[i % 2]; const gx = reg.x0 + rng() * (reg.x1 - reg.x0), gz = reg.z0 + rng() * (reg.z1 - reg.z0);
        const p = this.worldPos(gx, gz);
        arr[i * 3] = p.x; arr[i * 3 + 1] = 0; arr[i * 3 + 2] = p.z;
        seeds.push({ x: p.x, z: p.z, y0: -0.1 + rng() * 1.8, sp: 0.12 + rng() * 0.28, ph: rng() * 6.28, sw: 0.12 + rng() * 0.28 });
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      const gm = new T.PointsMaterial({ color: 0xffae52, size: 0.1, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false });
      const pts = new T.Points(geo, gm); pts.frustumCulled = false; envRoot.add(pts); this.emberPoints = { pts: pts, geo: geo, seeds: seeds };
      // old industrial bus at col 8 rows 3..6: heavy conduit housing
      const bx = this.worldPos(8, 0).x;
      const bus = new T.Group(); envRoot.add(bus);
      const zA = this.worldPos(0, 2.55).z, zB = this.worldPos(0, 6.45).z;
      for (const sx of [-1, 1]) {
        bus.add(M(M.geoms.gBox(0.14, 0.18, zB - zA), M.mat(0x3d2a1b, { metalness: 0.7, roughness: 0.38 }), bx + sx * 0.39, 0.06, (zA + zB) / 2));
        bus.add(M(M.geoms.gBox(0.035, 0.035, zB - zA), M.glowMat(0xff9a3c, 2.0, { transparent: true, opacity: 0.86 }), bx + sx * 0.39, 0.16, (zA + zB) / 2));
        for (let i = 0; i <= 8; i++) {
          bus.add(M(M.geoms.gBox(0.18, 0.22, 0.1), M.mat(0x6d4a28, { metalness: 0.65, roughness: 0.35 }), bx + sx * 0.39, 0.1, zA + (zB - zA) * i / 8));
          bus.add(M(M.geoms.gSphere(0.028, 6, 5), M.glowMat(i % 2 ? 0xffb14a : 0x4de8ff, 2.4), bx + sx * 0.39, 0.215, zA + (zB - zA) * i / 8));
        }
        // heavy conduit cable sagging between posts
        for (let i = 0; i < 4; i++) {
          const z0 = zA + (zB - zA) * i / 4, z1 = zA + (zB - zA) * (i + 1) / 4;
          for (let k = 0; k < 2; k++) {
            const cable = M(M.geoms.gCyl(0.03, 0.03, 0.5, 6), M.mat(k ? 0x2a1a12 : 0x55351d, { metalness: 0.4, roughness: 0.5 }), bx + sx * 0.49, 0.19, (z0 + z1) / 2);
            cable.rotation.x = PI / 2; cable.rotation.z = (k ? 0.08 : -0.08); bus.add(cable);
          }
        }
      }
      // bus junction boxes
      for (let i = 0; i < 4; i++) {
        const z = zA + (zB - zA) * i / 3;
        const box = M(M.geoms.gBox(0.56, 0.12, 0.16), M.mat(0x4d3724, { metalness: 0.65, roughness: 0.35 }), bx, 0.24, z); bus.add(box);
        bus.add(M(M.geoms.gBox(0.4, 0.025, 0.12), M.glowMat(0xffb14a, 2.1), bx, 0.31, z));
      }
      // passage railings along x4 and x12
      for (const col of [4, 12]) {
        const rx = this.worldPos(col, 0).x;
        for (const sx of [-1, 1]) {
          const railMat = M.mat(0x3b4b4e, { metalness: 0.72, roughness: 0.34 });
          for (let i = 0; i < 5; i++) {
            const z = zA + (zB - zA) * i / 4;
            envRoot.add(M(M.geoms.gCyl(0.026, 0.034, 0.26, 6), railMat, rx + sx * 0.48, 0.11, z));
            envRoot.add(M(M.geoms.gBox(0.028, 0.032, zB - zA), railMat, rx + sx * 0.48, 0.2, (zA + zB) / 2));
            if (i % 2 === 0) envRoot.add(M(M.geoms.gSphere(0.03, 6, 5), M.glowMat(0xffb14a, 2.8), rx + sx * 0.48, 0.255, z));
          }
          envRoot.add(M(M.geoms.gBox(0.034, 0.018, zB - zA), M.glowMat(0xffb14a, 1.6, { transparent: true, opacity: 0.7 }), rx + sx * 0.48, 0.226, (zA + zB) / 2));
        }
      }
      // industrial props on void cells
      for (const [gx, gz, h] of [[2, 3, 0.55], [1, 4, 0.48], [0, 5, 0.62], [15, 3, 0.55], [14, 4, 0.5], [15, 5, 0.6]]) this.addVoidServer(envRoot, gx, gz, 0.78, h, 0.76, 0x3b8f7a, 0xffb14a);
      for (const [gx, gz, h] of [[3, 0, 0.42], [13, 0, 0.42], [5, 0, 0.36], [11, 0, 0.36]]) this.addVoidServer(envRoot, gx, gz, 0.76, h, 0.76, 0x3e8a76, 0x4de8ff);
      // valves & tanks corners
      for (const [gx, gz, r, h] of [[0, 8, 0.26, 0.42], [1, 9, 0.24, 0.36], [0, 10, 0.28, 0.48], [16, 8, 0.26, 0.42], [15, 9, 0.24, 0.36], [16, 10, 0.28, 0.48]]) this.addTank(envRoot, gx, gz, r, h, 0xff9a4c);
      // pipes across bottom void
      const pipeCells = [[7, 10, 0x8a5c32], [9, 10, 0x8a5c32], [6, 9, 0x44667a], [10, 9, 0x44667a]];
      for (const [gx, gz, col] of pipeCells) {
        const p = this.worldPos(gx, gz); const pipe = M.buildPipe(0.9, 0.075, col); pipe.position.set(p.x, 0.06, p.z); if (gx === 7 || gx === 9) pipe.rotation.y = 0; else pipe.rotation.y = PI / 2; envRoot.add(pipe);
      }
      // vent steam columns on a couple of void cells
      const ventPos = [this.worldPos(2, 7), this.worldPos(14, 7)];
      const steamGeo = new T.BufferGeometry(); const sn = 60; const sarr = new Float32Array(sn * 3); const sseeds = [];
      for (let i = 0; i < sn; i++) { const base = ventPos[i % 2]; sseeds.push({ x: base.x + (rng() - 0.5) * 0.25, z: base.z + (rng() - 0.5) * 0.25, y0: rng() * 1.4, sp: 0.2 + rng() * 0.25, ph: rng() * 6.28 }); }
      steamGeo.setAttribute('position', new T.BufferAttribute(sarr, 3));
      const steamMat = new T.PointsMaterial({ color: 0xbfeee2, size: 0.1, transparent: true, opacity: 0.28, depthWrite: false, blending: T.AdditiveBlending });
      const steam = new T.Points(steamGeo, steamMat); steam.frustumCulled = false; envRoot.add(steam); this.steamPoints = { pts: steam, geo: steamGeo, seeds: sseeds };
      for (const base of ventPos) { envRoot.add(M(M.geoms.gBox(0.28, 0.35, 0.28), M.mat(0x334345, { metalness: 0.6, roughness: 0.4 }), base.x, 0.16, base.z)); envRoot.add(M(M.geoms.gCyl(0.12, 0.15, 0.12, 8), M.mat(0x51666a, { metalness: 0.6, roughness: 0.35 }), base.x, 0.4, base.z)); }
      // offboard industrial smoke stacks / factory silhouettes
      const sky = new T.Group(); envRoot.add(sky);
      this.addHoloTower(sky, -halfW - 1.1, -halfD * 0.7, 1.5, 4.0, 1.4, 0x4bbf9e, 0.2);
      this.addHoloTower(sky, halfW + 0.9, -halfD * 0.62, 1.6, 4.8, 1.4, 0x57c7a5, -0.25);
      for (const [wx, wz, h] of [[-halfW - 1.2, halfD * 0.45, 4.8], [halfW + 1.1, halfD * 0.4, 4.4]]) {
        const g = new T.Group(); g.position.set(wx, 1.0, wz); sky.add(g);
        g.add(M(M.geoms.gCyl(0.34, 0.52, h, 10), M.mat(0x1a2c2d, { metalness: 0.6, roughness: 0.45 }), 0, h / 2, 0));
        g.add(M(M.geoms.gTorus(0.38, 0.05, 6, 16), M.glowMat(0xff8a3c, 2.0), 0, h * 0.82, 0).rotateX(PI / 2));
        g.add(M(M.geoms.gCyl(0.4, 0.4, 0.08, 10), M.glowMat(0x4de8ff, 1.5), 0, h * 0.45, 0));
      }
      // zone labels
      this.addZoneLabel(envRoot, 6, 5.1, 0.18, '中央气隙 // AIR GAP', '#ff9a4c', 1.75);
      this.addZoneLabel(envRoot, 8, 4.55, 0.95, '老工控总线', '#ffb14a', 1.35);
      this.addZoneLabel(envRoot, 2.5, 2.2, 0.45, '运维环西通道', '#4de8ff', 1.3);
      this.addZoneLabel(envRoot, 13.5, 2.2, 0.45, '运维环东通道', '#4de8ff', 1.3);
    }

    /* ================================================================ */
    /* Cells: lanes, old lanes, platforms                                */
    /* ================================================================ */
    buildCells(mapDef, cells) {
      const pal = this.pal;
      const laneMatBase = new T.MeshStandardMaterial({ color: 0x254768, metalness: 0.66, roughness: 0.3, emissive: 0x081d33, emissiveIntensity: 0.65 });
      const laneMatAlt = new T.MeshStandardMaterial({ color: 0x2b547a, metalness: 0.64, roughness: 0.28, emissive: 0x0a2542, emissiveIntensity: 0.75 });
      const oldMatBase = new T.MeshStandardMaterial({ color: 0x5c3821, metalness: 0.5, roughness: 0.46, emissive: 0x3c1a07, emissiveIntensity: 0.8 });
      const stripMats = {
        lane: new T.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false }),
        laneAlt: new T.MeshBasicMaterial({ color: 0x6cb8ff, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false }),
        old: new T.MeshBasicMaterial({ color: 0xffa143, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }),
        node: new T.MeshBasicMaterial({ color: 0xaee6ff, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false }),
        exit: new T.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }),
        platform: new T.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false })
      };
      const frameMats = {
        lane: new T.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false }),
        old: new T.MeshBasicMaterial({ color: 0xffa143, transparent: true, opacity: 0.46, blending: T.AdditiveBlending, depthWrite: false }),
        node: new T.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }),
        exit: new T.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.56, blending: T.AdditiveBlending, depthWrite: false })
      };
      this.stripMats = stripMats;
      const edgeMat = new T.MeshStandardMaterial({ color: 0x34567d, metalness: 0.75, roughness: 0.3 });
      const tileTop = 0.105, oldTop = 0.078;
      const cellsArr = Array.from(cells.values());
      for (const c of cellsArr) {
        const p = this.worldPos(c.x, c.z);
        const g = new T.Group(); g.position.set(p.x, 0, p.z); this.cellGroup.add(g);
        const isOld = c.type === 'old';
        const isNode = c.type === 'node';
        const isLane = c.type === 'lane' || c.type === 'entrance' || c.type === 'exit' || isNode;
        if (c.type === 'platform') {
          // platform pads are built in the block below; do not create a lane tile
        } else if (isOld) {
          const m = new T.Mesh(M.geoms.gRounded(WORLD.CELL * 0.86, WORLD.CELL * 0.86, 0.085, 0.06), oldMatBase); m.position.y = -0.007; m.receiveShadow = true; g.add(m);
          this.addTileFrame(g, frameMats.old, oldTop + 0.004);
          // twin old rails
          for (const sx of [-0.2, 0.2]) {
            const rail = M(M.geoms.gBox(0.035, 0.018, WORLD.CELL * 0.66), stripMats.old, sx, oldTop + 0.004, 0); g.add(rail);
          }
          // chevrons
          for (let k = p.z > 0 ? 0 : 0, i = 0; i < 3; i++) {
            const z = -0.3 + i * 0.3; const ch = M(M.geoms.gBox(0.2, 0.012, 0.04), stripMats.old, 0, oldTop + 0.26, 0); // not used
            const chev = M(M.geoms.gBox(0.055, 0.018, 0.24), stripMats.old, 0, oldTop + 0.006, z); chev.rotation.y = 0.7; g.add(chev);
            const chev2 = M(M.geoms.gBox(0.055, 0.018, 0.24), stripMats.old, 0, oldTop + 0.006, z); chev2.rotation.y = -0.7; g.add(chev2);
          }
          // side rivets
          for (const [sx, sz] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) g.add(M(M.geoms.gCyl(0.035, 0.035, 0.022, 6), edgeMat, sx, oldTop + 0.005, sz));
        } else {
          const mat = (c.x + c.z) % 2 ? laneMatBase : laneMatAlt;
          const m = new T.Mesh(M.geoms.gRounded(WORLD.CELL * 0.86, WORLD.CELL * 0.86, 0.1, 0.07), mat); m.position.y = -0.007; m.receiveShadow = true; g.add(m);
          this.addTileFrame(g, c.type === 'exit' ? frameMats.exit : (isNode ? frameMats.node : frameMats.lane), tileTop + 0.004);
          const sm = (c.type === 'exit') ? stripMats.exit : (isNode ? stripMats.node : ((c.x + c.z) % 3 === 0 ? stripMats.laneAlt : stripMats.lane));
          // directional strips based on neighbors
          const hasNS = cells.has((c.x) + ',' + (c.z - 1)) || cells.has((c.x) + ',' + (c.z + 1));
          const hasEW = cells.has((c.x - 1) + ',' + (c.z)) || cells.has((c.x + 1) + ',' + (c.z));
          const len = WORLD.CELL * 0.6;
          if (hasEW || (!hasNS && !hasEW)) { const s = M(M.geoms.gBox(len, 0.014, 0.035), sm, 0, tileTop + 0.004, 0); g.add(s); }
          if (hasNS) { const s = M(M.geoms.gBox(0.035, 0.014, len), sm, 0, tileTop + 0.004, 0); g.add(s); }
          if (c.type === 'lane') {
            const dot = M(M.geoms.gBox(0.085, 0.018, 0.085), sm, 0, tileTop + 0.006, 0); dot.rotation.y = PI / 4; g.add(dot);
          }
          // tiny corner marks
          for (const [sx, sz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) {
            g.add(M(M.geoms.gBox(0.055, 0.016, 0.022), edgeMat, sx, tileTop + 0.002, sz));
          }
        }
        // platform cells
        if (c.type === 'platform') {
          const pg = new T.Group(); pg.position.set(p.x, 0, p.z); this.cellGroup.add(pg);
          // support stem
          pg.add(M(M.geoms.gCyl(0.26, 0.36, 0.24, 8), M.mat(0x1c3a58, { metalness: 0.65, roughness: 0.34, emissive: 0x061726, emissiveIntensity: 0.5 }), 0, 0.14, 0));
          const pad = M(M.geoms.gCyl(0.42, 0.47, 0.14, 8), M.mat(0x2b537a, { metalness: 0.64, roughness: 0.3, emissive: 0x0a243c, emissiveIntensity: 0.6 }), 0, 0.24, 0); pad.receiveShadow = true; pg.add(pad);
          // top inner pad
          pg.add(M(M.geoms.gCyl(0.33, 0.35, 0.025, 8), M.mat(0x37628b, { metalness: 0.62, roughness: 0.28, emissive: 0x0b2b48, emissiveIntensity: 0.7 }), 0, 0.318, 0));
          const rim = M(M.geoms.gTorus(0.36, 0.024, 6, 28), M.glowMat(pal.accent, 2.5), 0, 0.324, 0); rim.rotation.x = PI / 2; pg.add(rim);
          const rim2 = M(M.geoms.gTorus(0.42, 0.013, 5, 28), M.glowMat(0xcff2ff, 1.6, { transparent: true, opacity: 0.72 }), 0, 0.17, 0); rim2.rotation.x = PI / 2; pg.add(rim2);
          // center deployment reticle
          const retMat = M.glowMat(pal.accent, 1.5, { transparent: true, opacity: 0.72 });
          const ret1 = M(M.geoms.gTorus(0.2, 0.012, 5, 24), retMat, 0, 0.334, 0); ret1.rotation.x = PI / 2; pg.add(ret1);
          for (const rot of [0, PI / 2]) { const bar = M(M.geoms.gBox(0.3, 0.012, 0.022), retMat, 0, 0.334, 0); bar.rotation.y = rot; pg.add(bar); }
          for (let k = 0; k < 4; k++) { const a = k / 4 * PI * 2 + PI / 4; const bar = M(M.geoms.gBox(0.055, 0.014, 0.11), M.glowMat(pal.accent, 1.8), Math.cos(a) * 0.285, 0.333, Math.sin(a) * 0.285); bar.rotation.y = -a; pg.add(bar); }
          // corner clamps
          for (let i = 0; i < 4; i++) {
            const a = i / 4 * PI * 2 + PI / 4;
            pg.add(M(M.geoms.gBox(0.11, 0.06, 0.11), M.mat(0x426387, { metalness: 0.68, roughness: 0.3 }), Math.cos(a) * 0.39, 0.2, Math.sin(a) * 0.39));
            pg.add(M(M.geoms.gSphere(0.022, 6, 5), M.glowMat(pal.accent, 2.2), Math.cos(a) * 0.4, 0.24, Math.sin(a) * 0.4));
          }
          // under-pad struts to slab
          for (let i = 0; i < 4; i++) {
            const a = i / 4 * PI * 2;
            const strut = M(M.geoms.gCyl(0.025, 0.035, 0.2, 5), M.mat(0x3b5577, { metalness: 0.7, roughness: 0.3 }), Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3); strut.rotation.z = Math.cos(a) * 0.3; strut.rotation.x = -Math.sin(a) * 0.3; pg.add(strut);
          }
        }
      }
    }

    addTileFrame(g, mat, y) {
      const L = WORLD.CELL * 0.8, off = WORLD.CELL * 0.405;
      for (const s of [-1, 1]) {
        g.add(M(M.geoms.gBox(L, 0.012, 0.024), mat, 0, y, s * off));
        g.add(M(M.geoms.gBox(0.024, 0.012, L), mat, s * off, y, 0));
      }
      // tiny corner brackets
      const bm = mat;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(M(M.geoms.gBox(0.1, 0.016, 0.034), bm, sx * (off - 0.04), y + 0.002, sz * (off - 0.01)));
      }
    }

    buildEntrancesAndExits(mapDef, cells) {
      const pal = this.pal, W = this.W, H = this.H;
      for (const c of cells.values()) {
        const p = this.worldPos(c.x, c.z);
        if (c.type === 'entrance') {
          const colorHex = CG.CONFIG.ENTRY_COLORS[c.id] || 0x5fe7ff;
          const css = CG.CONFIG.ENTRY_CSS[c.id] || '#5fe7ff';
          const g = new T.Group(); g.position.set(p.x, 0, p.z); this.root.add(g);
          const gateZ = -WORLD.CELL * 0.44;
          const dark = M.mat(0x172940, { metalness: 0.72, roughness: 0.32 });
          const glow = M.glowMat(colorHex, 2.1);
          const ringMat = M.glowMat(colorHex, 2.6, { transparent: true, opacity: 0.9 });
          for (const sx of [-0.4, 0.4]) {
            const pil = M(M.geoms.gBox(0.13, 0.92, 0.16), dark, sx, 0.46, gateZ); g.add(pil);
            g.add(M(M.geoms.gBox(0.17, 0.06, 0.2), M.mat(0x45658a, { metalness: 0.65, roughness: 0.3 }), sx, 0.93, gateZ));
            g.add(M(M.geoms.gBox(0.045, 0.72, 0.025), glow, sx, 0.47, gateZ + 0.085));
            g.add(M(M.geoms.gCyl(0.2, 0.24, 0.07, 8), M.mat(0x3c6088, { metalness: 0.65, roughness: 0.3 }), sx, 0.035, gateZ));
          }
          g.add(M(M.geoms.gBox(0.96, 0.12, 0.18), dark, 0, 0.94, gateZ));
          g.add(M(M.geoms.gBox(0.74, 0.035, 0.19), glow, 0, 0.94, gateZ));
          // vertical portal ring facing south
          const ring = M(M.geoms.gTorus(0.27, 0.032, 8, 32), ringMat, 0, 0.47, gateZ + 0.02); g.add(ring);
          const ring2 = M(M.geoms.gTorus(0.32, 0.012, 6, 32), M.glowMat(0xffffff, 1.5, { transparent: true, opacity: 0.55 }), 0, 0.47, gateZ + 0.02); g.add(ring2);
          // arrow pointing into map (+Z)
          const arrow = M(M.geoms.gCone(0.09, 0.22, 4), M.glowMat(colorHex, 2.0, { transparent: true, opacity: 0.85 }), 0, 0.47, gateZ + 0.18); arrow.rotation.x = PI / 2; g.add(arrow);
          // spawn landing ring on tile
          const land = M(M.geoms.gTorus(0.32, 0.018, 6, 28), M.glowMat(colorHex, 1.8, { transparent: true, opacity: 0.7 }), 0, WORLD.Y_LANE + 0.03, 0.05); land.rotation.x = PI / 2; g.add(land);
          // label
          const label = M.makeLabelSprite('入口 ' + c.id + ' · ' + (mapDef.entrances[c.id] || ''), { color: css, scale: 2.08 });
          label.position.set(0, 1.38, gateZ); g.add(label); this.labels.push(label);
          this.entranceViews.set(c.id, { group: g, ring: ring, ring2: ring2, arrow: arrow, land: land, colorHex: colorHex, pos: p, cell: c });
        } else if (c.type === 'exit') {
          const g = this.buildExitBeacon(c, mapDef, p); this.root.add(g);
          this.exitViews.set(c.id, { group: g, pos: p, cell: c, id: c.id });
        }
      }
    }

    buildExitBeacon(c, mapDef, p) {
      const g = new T.Group(); g.position.set(p.x, 0, p.z);
      const pal = this.pal, env = mapDef.environment;
      const gold = 0xffcc66, cyan = 0x5fe7ff;
      const primary = env === 'industrial' ? 0xffb14a : (env === 'backbone' ? 0x7fe9ff : 0xffd36b);
      const dark = M.mat(0x172940, { metalness: 0.72, roughness: 0.3 });
      // base ring flush on exit tile
      const base = M(M.geoms.gCyl(0.3, 0.35, 0.05, 12), M.glowMat(primary, 1.7, { transparent: true, opacity: 0.9 }), 0, WORLD.Y_LANE + 0.025, 0); g.add(base);
      const ring0 = M(M.geoms.gTorus(0.37, 0.022, 6, 30), M.glowMat(primary, 2.0), 0, WORLD.Y_LANE + 0.04, 0); ring0.rotation.x = PI / 2; g.add(ring0);
      // low pedestal (kept low so enemies visually enter beam)
      const ped = M(M.geoms.gCyl(0.2, 0.27, 0.08, 8), dark, 0, WORLD.Y_LANE + 0.04, 0); g.add(ped);
      // floating core / landmark
      const core = new T.Group(); core.position.y = 0.95; g.add(core);
      if (env === 'industrial') {
        // safety interlock reactor: armillary rings + orange core
        core.add(M(M.geoms.gOcta(0.17, 0), M.glowMat(0xffb14a, 2.6), 0, 0, 0));
        for (let i = 0; i < 3; i++) {
          const r = M(M.geoms.gTorus(0.26 + i * 0.05, 0.022, 6, 28), i === 1 ? M.glowMat(0x9fffe3, 1.8) : M.glowMat(0xff9a3c, 1.8), 0, 0, 0);
          r.rotation.x = 0.5 + i * 0.6; r.rotation.y = i * 0.8; r.userData.i = i; core.add(r);
        }
        for (const sx of [-1, 1]) {
          const pillar = M(M.geoms.gBox(0.11, 0.82, 0.13), dark, sx * 0.36, 0.47, 0); pillar.rotation.z = sx * -0.12; g.add(pillar);
          g.add(M(M.geoms.gBox(0.03, 0.56, 0.142), M.glowMat(0xff9a3c, 1.8), sx * 0.36, 0.45, 0).rotateZ(sx * -0.12));
        }
      } else if (env === 'backbone') {
        // twin data-center core: stacked crystalline slabs + orbit rings
        for (let i = 0; i < 3; i++) {
          const slab = M(M.geoms.gBox(0.42 - i * 0.07, 0.07, 0.42 - i * 0.07), i === 0 ? M.mat(0x2b5d85, { metalness: 0.7, roughness: 0.25 }) : M.glowMat(primary, 1.8), 0, (i - 1) * 0.16, 0);
          slab.rotation.y = i * 0.5; core.add(slab);
        }
        core.add(M(M.geoms.gOcta(0.15, 0), M.glowMat(primary, 2.8), 0, 0.02, 0));
        for (let i = 0; i < 2; i++) { const r = M(M.geoms.gTorus(0.29 + i * 0.07, 0.018, 6, 28), M.glowMat(i ? 0xff7ee0 : primary, 1.8), 0, 0, 0); r.rotation.x = 0.4 + i * 0.7; r.rotation.y = i * 0.9; r.userData.i = i; core.add(r); }
        for (const sx of [-1, 1]) {
          g.add(M(M.geoms.gBox(0.16, 0.68, 0.16), dark, sx * 0.38, 0.49, -0.06));
          g.add(M(M.geoms.gBox(0.03, 0.5, 0.17), M.glowMat(primary, 1.6), sx * 0.38, 0.52, -0.06));
        }
      } else {
        // corporate core database: stacked "data archive" monolith + halo rings
        for (let i = 0; i < 4; i++) {
          const slab = M(M.geoms.gBox(0.34, 0.08, 0.34), i === 1 ? M.glowMat(0xffd36b, 1.8) : M.mat(0x2c4f74, { metalness: 0.7, roughness: 0.28 }), 0, (i - 1.5) * 0.13, 0); slab.rotation.y = i * 0.4; core.add(slab);
        }
        core.add(M(M.geoms.gOcta(0.14, 0), M.glowMat(0x5fe7ff, 2.7), 0, 0, 0.02));
        const r = M(M.geoms.gTorus(0.33, 0.022, 6, 30), M.glowMat(0xffd36b, 1.8), 0, 0, 0); r.rotation.x = 0.6; r.rotation.y = 0.3; r.userData.i = 0; core.add(r);
        const r2 = M(M.geoms.gTorus(0.26, 0.015, 6, 28), M.glowMat(0x5fe7ff, 1.9), 0, 0, 0); r2.rotation.x = 1.1; r2.rotation.y = 0.8; r2.userData.i = 1; core.add(r2);
        for (const sx of [-1, 1]) g.add(M(M.geoms.gBox(0.1, 0.56, 0.12), dark, sx * 0.35, 0.43, -0.08));
      }
      // vertical beam from tile to core
      const beamMat = new T.MeshBasicMaterial({ color: primary, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false });
      const beam = M(M.geoms.gCyl(0.2, 0.11, 0.82, 16), beamMat, 0, 0.55, 0); g.add(beam);
      // label
      const css = env === 'backbone' ? (c.id === 'X' ? '#5fe7ff' : '#ff8a6b') : (env === 'industrial' ? '#ffbf6b' : '#ffd36b');
      const label = M.makeLabelSprite('出口 ' + c.id + ' · ' + (mapDef.exits[c.id] || ''), { color: css, scale: 2.08 });
      label.position.set(0, 1.62, 0); g.add(label); this.labels.push(label);
      g.userData.exitRig = { core: core, rings: core.children.filter((o) => o.userData && o.userData.i != null), beamMat: beamMat, primary: primary };
      this.decor.push({ type: 'exit', group: g, rig: g.userData.exitRig, phase: p.x * 0.2 });
      return g;
    }

    buildNodes(mapDef, cells) {
      const pal = this.pal;
      const baseMat = M.mat(0x16283f, { metalness: 0.74, roughness: 0.32 });
      const trimMat = M.mat(0x3e6088, { metalness: 0.7, roughness: 0.28 });
      const socketMat = M.glowMat(0x5fe7ff, 1.4);
      for (const c of cells.values()) {
        if (c.type !== 'node') continue;
        const p = this.worldPos(c.x, c.z);
        const g = new T.Group(); g.position.set(p.x, 0, p.z); g.userData.nodeKey = c.key; this.root.add(g);
        // hex hub base
        g.add(M(M.geoms.gCyl(0.46, 0.5, 0.13, 6), baseMat, 0, 0.07, 0));
        const top = M(M.geoms.gCyl(0.4, 0.43, 0.07, 6), trimMat, 0, 0.165, 0); top.receiveShadow = true; g.add(top);
        // top socket pattern
        g.add(M(M.geoms.gCyl(0.27, 0.3, 0.03, 6), M.mat(0x102035, { metalness: 0.7, roughness: 0.3 }), 0, 0.207, 0));
        const socket = M(M.geoms.gTorus(0.24, 0.022, 6, 24), socketMat, 0, WORLD.Y_NODE + 0.008, 0); socket.rotation.x = PI / 2; g.add(socket);
        // outer rotating ring
        const ringCol = pal.accent;
        const ringMat = new T.MeshStandardMaterial({ color: ringCol, emissive: ringCol, emissiveIntensity: 2.0, metalness: 0.3, roughness: 0.3, transparent: true, opacity: 0.95 });
        const ringA = M(M.geoms.gTorus(0.41, 0.026, 8, 32), ringMat, 0, 0.21, 0); ringA.rotation.x = PI / 2; g.add(ringA);
        const ringB = M(M.geoms.gTorus(0.33, 0.018, 6, 28), ringMat, 0, 0.235, 0); ringB.rotation.x = PI / 2; g.add(ringB);
        // corner diodes
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * PI * 2 + PI / 6;
          g.add(M(M.geoms.gBox(0.07, 0.035, 0.11), M.mat(0x48698e, { metalness: 0.7, roughness: 0.3 }), Math.cos(a) * 0.38, 0.19, Math.sin(a) * 0.38).rotateY(-a));
          const dot = M(M.geoms.gSphere(0.025, 6, 5), socketMat, Math.cos(a) * 0.44, 0.15, Math.sin(a) * 0.44); g.add(dot);
        }
        // floating core when empty
        const coreGroup = new T.Group(); coreGroup.position.y = 0.54; g.add(coreGroup);
        const coreMat = new T.MeshStandardMaterial({ color: 0x59d8ff, emissive: 0x39c4ff, emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.25 });
        coreGroup.add(M(M.geoms.gOcta(0.12, 0), coreMat, 0, 0, 0));
        const coreRing = M(M.geoms.gTorus(0.18, 0.014, 6, 24), M.glowMat(0x9eeaff, 1.8), 0, 0, 0); coreRing.rotation.x = PI / 2 + 0.3; coreGroup.add(coreRing);
        // isolation dome
        const dome = M.makeShieldDome(0.5, 0xff8a3c); dome.position.y = 0.2; dome.scale.y = 0.82; dome.visible = false; dome.material.opacity = 0.32; g.add(dome);
        // cooldown ring (progress arc rendered by scaling)
        const cdMat = new T.MeshBasicMaterial({ color: 0xffa24a, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const cdRing = M(M.geoms.gRing(0.47, 0.54, 36), cdMat, 0, 0.19, 0); cdRing.rotation.x = -PI / 2; cdRing.visible = false; g.add(cdRing);
        // lock glyph
        const lock = new T.Group(); lock.position.y = 0.68; lock.visible = false; g.add(lock);
        lock.add(M(M.geoms.gBox(0.15, 0.13, 0.08), M.glowMat(0xff9a3c, 2.4), 0, 0, 0));
        const sh = M(M.geoms.gTorus(0.065, 0.022, 6, 16, PI), M.glowMat(0xff9a3c, 2.2), 0, 0.075, 0); lock.add(sh);
        // boss block cage ring
        const cage = M(M.geoms.gTorus(0.47, 0.02, 6, 8), M.glowMat(0xff4a5a, 2.2, { transparent: true, opacity: 0.8 }), 0, 0.34, 0); cage.rotation.x = PI / 2; cage.visible = false; g.add(cage);
        this.nodeViews.set(c.key, {
          key: c.key, cell: c, group: g, pos: p, baseMat: baseMat, trimMat: trimMat, ringA: ringA, ringB: ringB, ringMat: ringMat, socketMat: socketMat,
          coreGroup: coreGroup, coreMat: coreMat, dome: dome, cdRing: cdRing, cdMat: cdMat, lock: lock, cage: cage
        });
      }
    }

    buildProps(mapDef, cells) {
      // extra small tech deco scattered on seams, kept away from cells
      const pal = this.pal;
      const edgeMat = M.glowMat(pal.accent, 1.2, { transparent: true, opacity: 0.55 });
      // floor guide lights between cells at every 3rd grid line
      for (let x = 0; x < this.W; x += 3) for (let z = 0; z < this.H; z += 3) {
        const k = x + ',' + z; if (cells.has(k)) continue;
        const p = this.worldPos(x, z);
        // tiny pedestal only if there's space
        if (x === 0 || z === 0) continue;
        const dot = M(M.geoms.gSphere(0.035, 6, 5), edgeMat, p.x, 0.02, p.z); this.envRoot.add(dot);
      }
    }

    buildPickMeshes(mapDef, cells) {
      const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
      const geo = M.geoms.gBox(WORLD.CELL, 0.55, WORLD.CELL);
      for (const c of cells.values()) {
        const p = this.worldPos(c.x, c.z);
        const m = new T.Mesh(geo, mat); const top = c.type === 'platform' ? 0.42 : (c.type === 'node' ? 0.28 : 0.2);
        m.position.set(p.x, top - 0.275, p.z); m.userData = { pickCell: c.key, cellType: c.type }; m.updateMatrixWorld(); this.root.add(m); this.pickMeshes.push(m);
      }
    }

    update(t, dt, state) {
      this.time = t;
      if (this.backdropMat) this.backdropMat.uniforms.uTime.value = t;
      // environment motion
      for (const l of this.layers) { l.tex.offset.x = (t * l.speed) % 1; l.tex.offset.y = (t * l.speed * 0.6) % 1; }
      if (this.streamMat) this.streamMat.uniforms.uTime.value = t;
      if (this.streamPoints) {
        const arr = this.streamPoints.geo.attributes.position.array;
        for (let i = 0; i < this.streamPoints.seeds.length; i++) {
          const s = this.streamPoints.seeds[i];
          let x = ((s.x + t * s.sp + this.streamPoints.sw * 10) % this.streamPoints.sw) - this.streamPoints.sw / 2;
          arr[i * 3] = x; arr[i * 3 + 1] = 0.035 + 0.02 * Math.sin(t * 4 + s.ph); arr[i * 3 + 2] = this.streamPoints.cz + s.off + Math.sin(t * 2 + s.ph) * 0.06;
        }
        this.streamPoints.geo.attributes.position.needsUpdate = true;
      }
      if (this.packets) {
        const arr = this.packets.geometry.attributes.position.array;
        for (let i = 0; i < this.packetSeeds.length; i++) {
          const s = this.packetSeeds[i];
          arr[i * 3] = s.x + Math.sin(t * s.sp + s.ph) * s.amp;
          arr[i * 3 + 1] = s.y + Math.sin(t * s.sp * 0.7 + s.ph * 1.3) * 0.35;
          arr[i * 3 + 2] = s.z + Math.cos(t * s.sp * 0.6 + s.ph) * s.amp;
        }
        this.packets.geometry.attributes.position.needsUpdate = true;
      }
      if (this.emberPoints) {
        const arr = this.emberPoints.geo.attributes.position.array;
        for (let i = 0; i < this.emberPoints.seeds.length; i++) {
          const s = this.emberPoints.seeds[i];
          arr[i * 3] = s.x + Math.sin(t * s.sp * 2 + s.ph) * s.sw;
          arr[i * 3 + 1] = ((s.y0 + t * s.sp) % 2.1);
          arr[i * 3 + 2] = s.z + Math.cos(t * s.sp * 2 + s.ph) * s.sw;
        }
        this.emberPoints.geo.attributes.position.needsUpdate = true;
      }
      if (this.steamPoints) {
        const arr = this.steamPoints.geo.attributes.position.array;
        for (let i = 0; i < this.steamPoints.seeds.length; i++) {
          const s = this.steamPoints.seeds[i];
          const y = (s.y0 + t * s.sp) % 1.5;
          arr[i * 3] = s.x + Math.sin(t * 1.2 + s.ph) * 0.12 * (y / 1.5 + 0.2);
          arr[i * 3 + 1] = 0.42 + y;
          arr[i * 3 + 2] = s.z + Math.cos(t * 1.1 + s.ph) * 0.12;
        }
        this.steamPoints.geo.attributes.position.needsUpdate = true;
      }
      if (this.farClusters) for (const c of this.farClusters) { c.group.position.y = c.baseY + Math.sin(t * 0.35 + c.phase) * 0.35; c.group.rotation.y += dt * c.spin; }
      if (this.columns) for (const c of this.columns) { c.mesh.position.y = c.baseY + Math.sin(t * 0.8 + c.phase) * 0.2; }
      // node idle rotation (colors/visibility managed by renderer)
      for (const nv of this.nodeViews.values()) {
        if (nv._direct !== false) { nv.ringA.rotation.z += dt * 0.35; nv.ringB.rotation.z -= dt * 0.5; }
        nv.coreGroup.rotation.y += dt * 0.9; nv.coreGroup.position.y = 0.54 + Math.sin(t * 2.0 + nv.pos.x) * 0.03;
        nv.coreGroup.rotation.x = Math.sin(t * 1.2 + nv.pos.z) * 0.15;
      }
      // entrances portal rings
      for (const ev of this.entranceViews.values()) {
        ev.ring.rotation.z += dt * 0.6;
        ev.ring2.rotation.z -= dt * 0.4;
        ev.arrow.position.z = -WORLD.CELL * 0.44 + 0.18 + Math.sin(t * 2.6) * 0.03;
        ev.land.scale.setScalar(1 + Math.sin(t * 2.2 + ev.pos.x) * 0.05);
      }
      // decor exits / pylons
      for (const d of this.decor) {
        if (d.type === 'exit' && d.rig) {
          d.rig.core.rotation.y += dt * 0.35; d.rig.core.position.y = 0.95 + Math.sin(t * 1.6 + d.phase) * 0.04;
          for (const r of d.rig.rings) { r.rotation.z += dt * (0.35 + r.userData.i * 0.25); r.rotation.x += dt * 0.12; }
          d.rig.beamMat.opacity = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(t * 2.4 + d.phase));
        } else if (d.type === 'pylon') {
          d.group.rotation.y = Math.sin(t * 0.5 + d.phase) * 0.06;
        }
      }
      // map-specific light breathing
      if (this.mapLights) {
        this.mapLights.fill.intensity = 52 + Math.sin(t * 1.7) * 7;
        this.mapLights.fill2.intensity = 42 + Math.cos(t * 1.3) * 6;
      }
    }
  }

  CG.MapView = MapView;
  CG.MapTextures = { makeProtocolTexture, makeHazardTexture, makeStreamMaterial };
})(typeof window !== 'undefined' ? window : globalThis);
