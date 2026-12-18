import * as THREE from '../../../node_modules/three/build/three.module.min.js';

// Singleton Shared WebGL 2 Display Device (Section 4.6: avoids Chromium ~16-context limit!)
// Renders ANY number of simultaneous 3D scenes & projections through ONE offscreen WebGLRenderer,
// blitting each deterministic frame packet cleanly onto the destination 2D canvas.
// Zero hardcoded helicopter data: builds strictly from supplied .scene JSON resources.

const TEX_BASE = '../../assets/textures/';

function makeSkyDome(skyCfg) {
  const geo = new THREE.SphereGeometry(240, 28, 18);
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, (skyCfg && skyCfg.zenith) || '#2B5B9E');
  g.addColorStop(0.46, (skyCfg && skyCfg.horizon) || '#F1C99B');
  g.addColorStop(0.54, (skyCfg && skyCfg.horizon) || '#E8C59A');
  g.addColorStop(1.0, (skyCfg && skyCfg.ground) || '#4B5542');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  return new THREE.Mesh(geo, mat);
}

function makeSoftParticleTex(inner, mid, outer) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, inner);
  g.addColorStop(0.5, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sampleTerrainLocal(ter, x, z) {
  if (!ter || !ter.heights) return ter && ter.baseHeight ? ter.baseHeight : 0;
  const N = ter.gridSize;
  const half = ter.worldSize / 2;
  const u = Math.max(0, Math.min(1, (x + half) / ter.worldSize)) * (N - 1);
  const v = Math.max(0, Math.min(1, (z + half) / ter.worldSize)) * (N - 1);
  const i0 = Math.floor(u), j0 = Math.floor(v);
  const i1 = Math.min(N - 1, i0 + 1), j1 = Math.min(N - 1, j0 + 1);
  const fu = u - i0, fv = v - j0;
  const h00 = ter.heights[j0 * N + i0];
  const h10 = ter.heights[j0 * N + i1];
  const h01 = ter.heights[j1 * N + i0];
  const h11 = ter.heights[j1 * N + i1];
  return (h00 + (h10 - h00) * fu) * (1 - fv) + (h01 + (h11 - h01) * fu) * fv;
}

function hashDet(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

class SharedWebGLDevice {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 360;
    this.renderer = null;
    this.contextLost = false;
    this.sceneCache = new Map(); // hash -> bundle
    this.textures = new Map();
    this.texLoader = new THREE.TextureLoader();
    this.raycaster = new THREE.Raycaster();
    this.smokeTex = makeSoftParticleTex('rgba(50,52,58,0.82)', 'rgba(42,44,50,0.42)', 'rgba(38,40,46,0)');
    this.dustTex = makeSoftParticleTex('rgba(218,196,158,0.68)', 'rgba(186,162,126,0.34)', 'rgba(160,138,104,0)');
    this.fireTex = makeSoftParticleTex('rgba(255,215,110,0.95)', 'rgba(255,104,18,0.78)', 'rgba(175,24,6,0)');
    this.shockTex = makeSoftParticleTex('rgba(232,208,168,0)', 'rgba(220,194,150,0.52)', 'rgba(200,175,135,0)');
    this.terrainDetailTex = this.makeTerrainDetailTex();
    this.renderEpoch = 0;
    this.initRenderer();
  }

  makeTerrainDetailTex() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#D8D8D8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const x = hashDet(i * 1.37) * 256;
      const y = hashDet(i * 2.91 + 7) * 256;
      const s = 1 + hashDet(i * 5.1) * 4;
      const v = 192 + Math.floor(hashDet(i * 3.7) * 58);
      ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
      ctx.fillRect(x, y, s, s);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  initRenderer() {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.contextLost = false;

      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.renderEpoch++;
        this.sceneCache.clear();
        this.textures.clear();
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.contextLost = false;
        this.renderEpoch++;
        this.sceneCache.clear();
        this.textures.clear();
        for (const tx of [this.smokeTex, this.dustTex, this.fireTex, this.shockTex, this.terrainDetailTex]) {
          if (tx) tx.needsUpdate = true;
        }
        try { if (this.renderer && this.renderer.resetState) this.renderer.resetState(); } catch {}
      });
    } catch (err) {
      this.contextLost = true;
      this.renderer = null;
    }
  }

  loadTex(filename) {
    if (!filename) return null;
    if (this.textures.has(filename)) return this.textures.get(filename);
    const tex = this.texLoader.load(TEX_BASE + filename);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.textures.set(filename, tex);
    return tex;
  }

  getOrBuildScene(hash, sceneJson) {
    if (this.sceneCache.has(hash)) return this.sceneCache.get(hash);
    const data = typeof sceneJson === 'string' ? JSON.parse(sceneJson) : sceneJson;
    const bundle = this.buildSceneBundle(data);
    this.sceneCache.set(hash, bundle);
    // Keep cache bounded
    if (this.sceneCache.size > 8) {
      const oldest = this.sceneCache.keys().next().value;
      if (oldest !== hash) this.sceneCache.delete(oldest);
    }
    return bundle;
  }

  buildSceneBundle(data) {
    const scene = new THREE.Scene();
    const skyCfg = (data.environment && data.environment.sky) || {};
    scene.add(makeSkyDome(skyCfg));
    if (skyCfg.fogColor) {
      scene.fog = new THREE.Fog(skyCfg.fogColor, skyCfg.fogNear || 52, skyCfg.fogFar || 175);
    }

    const camera = new THREE.PerspectiveCamera((data.cameras && data.cameras.fov) || 46, 16 / 9, 0.2, 420);

    // Lights strictly from resource
    let sunLight = null;
    for (const l of data.lights || []) {
      if (l.kind === 'directional') {
        const dl = new THREE.DirectionalLight(l.color || '#FFFFFF', l.intensity != null ? l.intensity : 2.0);
        dl.position.set(l.pos[0], l.pos[1], l.pos[2]);
        if (l.castShadow) {
          dl.castShadow = true;
          dl.shadow.mapSize.set(2048, 2048);
          dl.shadow.camera.near = 2;
          dl.shadow.camera.far = 160;
          const d = 52;
          dl.shadow.camera.left = -d;
          dl.shadow.camera.right = d;
          dl.shadow.camera.top = d;
          dl.shadow.camera.bottom = -d;
          dl.shadow.bias = -0.0005;
          sunLight = dl;
        }
        scene.add(dl);
      } else if (l.kind === 'hemisphere') {
        scene.add(new THREE.HemisphereLight(l.skyColor || '#A9C8F0', l.groundColor || '#695C46', l.intensity != null ? l.intensity : 1.0));
      }
    }

    // Materials strictly from resource
    const mats = {};
    for (const [k, m] of Object.entries(data.materials || {})) {
      const opts = {
        roughness: m.roughness != null ? m.roughness : 0.45,
        metalness: m.metalness != null ? m.metalness : 0.2,
      };
      if (m.texture) {
        opts.map = this.loadTex(m.texture);
      } else {
        opts.color = m.color || '#CCCCCC';
      }
      if (m.opacity != null && m.opacity < 1) {
        opts.transparent = true;
        opts.opacity = m.opacity;
      }
      mats[k] = new THREE.MeshStandardMaterial(opts);
    }

    // Terrain mesh strictly from scene heights (skip auto-meadow for generic pedestal scenes)
    let terrainMesh = null;
    const ter = data.environment && data.environment.terrain;
    const skipDefaultTerrain = data.meta && data.meta.kind === 'generic' && Array.isArray(data.primitives) && ter && ter.gridSize <= 2;
    if (ter && ter.heights && ter.gridSize && !skipDefaultTerrain) {
      const N = ter.gridSize;
      const geo = new THREE.PlaneGeometry(ter.worldSize, ter.worldSize, N - 1, N - 1);
      geo.rotateX(-Math.PI / 2);
      const posAttr = geo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const cLow = new THREE.Color('#5A7F46');
      const cMid = new THREE.Color('#7C8653');
      const cRock = new THREE.Color('#8D7F6F');
      const cPeak = new THREE.Color('#B4AC9E');
      const tmp = new THREE.Color();

      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const h = sampleTerrainLocal(ter, vx, vz);
        posAttr.setY(i, h);

        if (h < 1.8) tmp.copy(cLow).lerp(cMid, Math.max(0, (h + 1) / 3));
        else if (h < 7.5) tmp.copy(cMid).lerp(cRock, (h - 1.8) / 5.7);
        else tmp.copy(cRock).lerp(cPeak, Math.min(1, (h - 7.5) / 14));
        // Subtle natural variation
        const j = (hashDet(vx * 0.3 + vz * 0.7) - 0.5) * 0.08;
        colors[i * 3] = Math.max(0, Math.min(1, tmp.r + j));
        colors[i * 3 + 1] = Math.max(0, Math.min(1, tmp.g + j));
        colors[i * 3 + 2] = Math.max(0, Math.min(1, tmp.b + j));
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      terrainMesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          map: this.terrainDetailTex,
          roughness: 0.94,
          metalness: 0.02,
        })
      );
      terrainMesh.receiveShadow = true;
      terrainMesh.userData = { kind: 'ground', label: '起伏山谷地形' };
      scene.add(terrainMesh);
    }

    // Helipads
    for (const pad of (data.environment && data.environment.helipads) || []) {
      const pMat = new THREE.MeshStandardMaterial({
        map: pad.texture ? this.loadTex(pad.texture) : null,
        color: pad.texture ? '#FFFFFF' : '#64748B',
        roughness: 0.85,
        metalness: 0.08,
      });
      const pMesh = new THREE.Mesh(new THREE.BoxGeometry(pad.radius * 2, 0.28, pad.radius * 2), pMat);
      pMesh.position.set(pad.x, pad.y + 0.02, pad.z);
      pMesh.receiveShadow = true;
      pMesh.userData = { kind: 'ground', label: pad.label || pad.id };
      scene.add(pMesh);

      // Subtle perimeter lights
      const ringGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.28, 8);
      const lMat = new THREE.MeshStandardMaterial({ color: pad.id === 'H1' ? '#F6C620' : '#38BDF8', emissive: pad.id === 'H1' ? '#D97706' : '#0284C7', emissiveIntensity: 0.8 });
      for (let c = 0; c < 4; c++) {
        const sx = c % 2 === 0 ? -1 : 1;
        const sz = c < 2 ? -1 : 1;
        const post = new THREE.Mesh(ringGeo, lMat);
        post.position.set(pad.x + sx * (pad.radius - 0.3), pad.y + 0.15, pad.z + sz * (pad.radius - 0.3));
        scene.add(post);
      }
    }

    // Obstacles (detailed hangar, control tower, lattice radio mast)
    for (const o of (data.environment && data.environment.obstacles) || []) {
      if (o.hiddenCollision) continue;
      if (o.kind === 'box') {
        const bGroup = new THREE.Group();
        bGroup.position.set(o.pos[0], o.pos[1], o.pos[2]);
        const bMesh = new THREE.Mesh(
          new THREE.BoxGeometry(o.size[0], o.size[1], o.size[2]),
          new THREE.MeshStandardMaterial({ color: o.color || '#CBD5E1', roughness: 0.72, metalness: 0.15 })
        );
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        bMesh.userData = { kind: 'obstacle', label: o.label || o.id };
        bGroup.add(bMesh);
        if (o.roofColor) {
          const roof = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] + 0.7, 0.52, o.size[2] + 0.7),
            new THREE.MeshStandardMaterial({ color: o.roofColor, roughness: 0.55, metalness: 0.35 })
          );
          roof.position.y = o.size[1] / 2 + 0.22;
          roof.castShadow = true;
          bGroup.add(roof);
          const door = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] * 0.68, o.size[1] * 0.76, 0.18),
            new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.58, metalness: 0.45 })
          );
          door.position.set(0, -o.size[1] * 0.12, o.size[2] / 2 + 0.04);
          bGroup.add(door);
          for (let slat = -2; slat <= 2; slat++) {
            const bar = new THREE.Mesh(
              new THREE.BoxGeometry(o.size[0] * 0.66, 0.09, 0.22),
              new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.5 })
            );
            bar.position.set(0, -0.35 + slat * 0.62, o.size[2] / 2 + 0.05);
            bGroup.add(bar);
          }
          const lintel = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] * 0.74, 0.28, 0.26),
            new THREE.MeshStandardMaterial({ color: '#F5C518', roughness: 0.42, metalness: 0.2 })
          );
          lintel.position.set(0, o.size[1] * 0.29, o.size[2] / 2 + 0.05);
          bGroup.add(lintel);
          for (const vx of [-2.4, 2.4]) {
            const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.75, 10), new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.4, metalness: 0.6 }));
            vent.position.set(vx, o.size[1] / 2 + 0.72, -0.6);
            bGroup.add(vent);
          }
        }
        if (o.accentColor) {
          const collar = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] + 1.0, 0.48, o.size[2] + 1.0),
            new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.6, metalness: 0.3 })
          );
          collar.position.y = o.size[1] / 2 + 0.1;
          bGroup.add(collar);
          const cab = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] + 0.65, 1.9, o.size[2] + 0.65),
            new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.12, metalness: 0.88 })
          );
          cab.position.y = o.size[1] / 2 + 1.25;
          cab.castShadow = true;
          bGroup.add(cab);
          const cap = new THREE.Mesh(
            new THREE.BoxGeometry(o.size[0] + 1.35, 0.38, o.size[2] + 1.35),
            new THREE.MeshStandardMaterial({ color: o.accentColor, roughness: 0.38, metalness: 0.32 })
          );
          cap.position.y = o.size[1] / 2 + 2.35;
          bGroup.add(cap);
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 2.2, 8), new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.8, roughness: 0.2 }));
          ant.position.set(0.6, o.size[1] / 2 + 3.6, 0);
          bGroup.add(ant);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshBasicMaterial({ color: '#EF4444' }));
          tip.position.set(0.6, o.size[1] / 2 + 4.75, 0);
          bGroup.add(tip);
        }
        scene.add(bGroup);
      } else if (o.kind === 'cylinder') {
        const mGrp = new THREE.Group();
        mGrp.position.set(o.pos[0], o.pos[1], o.pos[2]);
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(o.radius * 0.42, o.radius * 0.92, o.height, 8),
          new THREE.MeshStandardMaterial({ color: o.color || '#DC2626', roughness: 0.48, metalness: 0.45 })
        );
        cyl.castShadow = true;
        mGrp.add(cyl);
        for (let b = -1; b <= 1; b++) {
          const band = new THREE.Mesh(
            new THREE.CylinderGeometry(o.radius * (0.68 - b * 0.12), o.radius * (0.72 - b * 0.12), 1.4, 8),
            new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.5 })
          );
          band.position.y = b * 3.4;
          mGrp.add(band);
        }
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: '#EF4444' }));
        tip.position.y = o.height / 2 + 0.22;
        mGrp.add(tip);
        scene.add(mGrp);
      }
    }

    // Volumetric Pine Trees
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5C4033', roughness: 0.95 });
    for (const tr of (data.environment && data.environment.trees) || []) {
      const grp = new THREE.Group();
      grp.position.set(tr.x, tr.y, tr.z);
      grp.scale.setScalar(tr.scale || 1);
      const tk = new THREE.Mesh(trunkGeo, trunkMat);
      tk.position.y = 1.1;
      tk.castShadow = true;
      grp.add(tk);
      const leafMat = new THREE.MeshStandardMaterial({ color: tr.tint || '#2F5D3A', roughness: 0.88 });
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 - tier * 0.45, 2.6 - tier * 0.3, 8), leafMat);
        cone.position.y = 2.6 + tier * 1.35;
        cone.castShadow = true;
        cone.receiveShadow = true;
        grp.add(cone);
      }
      scene.add(grp);
    }

    // Instanced Grass Blades reactive to rotor downwash!
    let grassInst = null;
    let grassMeta = [];
    const grassCount = (data.environment && data.environment.grassCount) || 0;
    if (grassCount > 0 && ter) {
      const bladeGeo = new THREE.ConeGeometry(0.06, 0.42, 4);
      bladeGeo.translate(0, 0.21, 0);
      const bladeMat = new THREE.MeshStandardMaterial({ color: '#588237', roughness: 0.94, metalness: 0 });
      grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
      grassInst.receiveShadow = true;
      for (let i = 0; i < grassCount; i++) {
        const a = hashDet(i * 1.7 + 3) * Math.PI * 2;
        const r = 9.0 + Math.sqrt(hashDet(i * 3.1 + 7)) * 34;
        const gx = Math.cos(a) * r + 8;
        const gz = Math.sin(a) * r - 6;
        if (Math.hypot(gx, gz) < 9.2) { grassMeta.push(null); continue; }
        if (Math.hypot(gx - 34, gz + 22) < 9.0) { grassMeta.push(null); continue; }
        const gy = sampleTerrainLocal(ter, gx, gz);
        grassMeta.push({ x: gx, y: gy, z: gz, h: 0.65 + hashDet(i * 5.3) * 0.55, yaw: hashDet(i * 2.9) * Math.PI * 2 });
      }
      scene.add(grassInst);
    }

    // Generic primitive scenes (e.g. /Demo/minimal.scene)
    const genericMeshes = [];
    if (Array.isArray(data.primitives)) {
      for (const pr of data.primitives) {
        let geo;
        if (pr.shape === 'sphere') geo = new THREE.SphereGeometry(pr.radius || 1, 24, 18);
        else if (pr.shape === 'cylinder') geo = new THREE.CylinderGeometry(pr.radius || 0.5, pr.radius || 0.5, pr.height || 2, 16);
        else geo = new THREE.BoxGeometry(pr.size ? pr.size[0] : 1, pr.size ? pr.size[1] : 1, pr.size ? pr.size[2] : 1);
        const mesh = new THREE.Mesh(geo, mats[pr.material] || new THREE.MeshStandardMaterial({ color: '#7C3AED' }));
        mesh.position.set(pr.pos[0], pr.pos[1], pr.pos[2]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { kind: 'part', partId: pr.id, label: pr.label || pr.id, damageKey: 'none' };
        scene.add(mesh);
        genericMeshes.push({ mesh, def: pr });
      }
    }

    // Articulated Vehicle / Helicopter built strictly from `data.parts`
    let vehicle = null;
    let pickableParts = [];
    if (Array.isArray(data.parts) && data.parts.length > 0) {
      vehicle = this.buildArticulatedVehicle(data.parts, mats);
      scene.add(vehicle.root);
      pickableParts = vehicle.pickables;
    }

    // Dynamic FX Pools (smoke, dust, fire, shockwave, tumbling debris)
    const debrisGroup = new THREE.Group();
    scene.add(debrisGroup);
    const debrisMeshes = [];

    const smokeSprites = [];
    for (let i = 0; i < 36; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      smokeSprites.push(sp);
    }

    const dustSprites = [];
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dustTex, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      dustSprites.push(sp);
    }

    const fireSprites = [];
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fireTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.visible = false;
      scene.add(sp);
      fireSprites.push(sp);
    }

    const shockRing = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 4.0),
      new THREE.MeshBasicMaterial({ map: this.shockTex, transparent: true, opacity: 0, depthWrite: false })
    );
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.visible = false;
    scene.add(shockRing);

    return {
      data,
      scene,
      camera,
      sunLight,
      terrainMesh,
      grassInst,
      grassMeta,
      genericMeshes,
      vehicle,
      pickableParts,
      debrisGroup,
      debrisMeshes,
      smokeSprites,
      dustSprites,
      fireSprites,
      shockRing,
    };
  }

  buildArticulatedVehicle(parts, mats) {
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    const pickables = [];
    let mainRotor = null;
    let rotorDisc = null;
    let tailRotor = null;
    let beaconMesh = null;
    let tailBoomGroup = null;
    const partNodes = {};

    const tag = (mesh, p, damageKey) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { kind: 'part', partId: p.id, label: p.label || p.id, damageKey };
      pickables.push(mesh);
      return mesh;
    };

    for (const p of parts) {
      const mat = mats[p.material] || new THREE.MeshStandardMaterial({ color: '#532693', roughness: 0.35 });
      if (p.kind === 'fuselage') {
        const g = new THREE.Group();
        g.position.set(p.pos[0], p.pos[1], p.pos[2]);

        const shape = new THREE.Shape();
        shape.moveTo(-2.05, -0.58);
        shape.quadraticCurveTo(-2.15, -0.05, -1.78, 0.56);
        shape.quadraticCurveTo(-1.15, 0.88, 0.25, 0.88);
        shape.quadraticCurveTo(1.38, 0.86, 2.02, 0.30);
        shape.quadraticCurveTo(2.42, -0.18, 2.15, -0.56);
        shape.quadraticCurveTo(1.25, -0.78, -0.25, -0.78);
        shape.quadraticCurveTo(-1.55, -0.78, -2.05, -0.58);

        const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
          depth: p.size[0] * 0.72,
          bevelEnabled: true,
          bevelSegments: 5,
          steps: 1,
          bevelSize: 0.16,
          bevelThickness: 0.22,
        });
        extrudeGeo.center();
        extrudeGeo.rotateY(-Math.PI / 2);
        const hull = new THREE.Mesh(extrudeGeo, mats.purplePaint || mat);
        hull.position.y = 0.14;
        tag(hull, p, 'fuselage');
        g.add(hull);

        const belly = new THREE.Mesh(new THREE.BoxGeometry(p.size[0] * 0.94, 0.12, p.size[2] * 0.84), mats.goldStripe || mat);
        belly.position.set(0, -p.size[1] * 0.18, -0.06);
        g.add(belly);

        const flankGeo = new THREE.PlaneGeometry(3.15, 1.18);
        const liveryMat = mats.fuselageLivery || mat;
        const leftFlank = new THREE.Mesh(flankGeo, liveryMat);
        leftFlank.position.set(-p.size[0] / 2 - 0.01, 0.16, -0.18);
        leftFlank.rotation.y = -Math.PI / 2;
        tag(leftFlank, p, 'fuselage');
        g.add(leftFlank);

        const rightFlank = new THREE.Mesh(flankGeo, liveryMat);
        rightFlank.position.set(p.size[0] / 2 + 0.01, 0.16, -0.18);
        rightFlank.rotation.y = Math.PI / 2;
        tag(rightFlank, p, 'fuselage');
        g.add(rightFlank);

        const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), mats.goldStripe || mat);
        noseTip.scale.set(0.95, 0.56, 0.85);
        noseTip.position.set(0, -0.08, p.size[2] / 2 + 0.20);
        tag(noseTip, p, 'fuselage');
        g.add(noseTip);

        root.add(g);
        partNodes[p.id] = g;
      } else if (p.kind === 'canopy') {
        const cGrp = new THREE.Group();
        const glass = new THREE.Mesh(new THREE.SphereGeometry(p.size[0] * 0.52, 20, 14), mats.canopyGlass || mat);
        glass.scale.set(0.98, 0.68, 1.14);
        glass.position.set(p.pos[0], p.pos[1] + 0.22, p.pos[2] - 0.20);
        tag(glass, p, 'canopy');
        cGrp.add(glass);
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.72), mats.skidMetal || mat);
        mullion.rotation.x = 0.72;
        mullion.position.set(0, p.pos[1] + 0.34, p.pos[2] - 0.02);
        cGrp.add(mullion);
        root.add(cGrp);
        partNodes[p.id] = cGrp;
      } else if (p.kind === 'cowling') {
        const g = new THREE.Group();
        g.position.set(p.pos[0], p.pos[1], p.pos[2]);
        const box = new THREE.Mesh(new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]), mats.purplePaint || mat);
        tag(box, p, 'fuselage');
        g.add(box);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(p.size[0] + 0.06, 0.12, p.size[2] * 0.95), mats.goldStripe || mat);
        trim.position.y = p.size[1] * 0.35;
        g.add(trim);
        // Twin exhaust nozzles
        const exMat = new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.6, metalness: 0.8 });
        for (const sx of [-0.36, 0.36]) {
          const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 10), exMat);
          ex.rotation.x = Math.PI / 2;
          ex.position.set(sx, 0.04, -p.size[2] / 2 - 0.18);
          g.add(ex);
        }
        root.add(g);
        partNodes[p.id] = g;
      } else if (p.kind === 'tail_boom') {
        tailBoomGroup = new THREE.Group();
        const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.44, p.size[2], 10), mats.purplePaint || mat);
        boom.rotation.x = Math.PI / 2;
        boom.position.set(p.pos[0], p.pos[1], p.pos[2]);
        tag(boom, p, 'tailBoom');
        tailBoomGroup.add(boom);

        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.48, 10), mats.goldStripe || mat);
        stripe.rotation.x = Math.PI / 2;
        stripe.position.set(0, p.pos[1], p.pos[2] + 0.65);
        tailBoomGroup.add(stripe);

        // Beacon light mounted atop tail boom
        beaconMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 10, 8),
          new THREE.MeshBasicMaterial({ color: '#EF4444' })
        );
        beaconMesh.position.set(0, p.pos[1] + 0.42, p.pos[2] - 0.8);
        tailBoomGroup.add(beaconMesh);

        root.add(tailBoomGroup);
        partNodes[p.id] = tailBoomGroup;
      } else if (p.kind === 'fin') {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]), mats.tailLivery || mat);
        fin.position.set(p.pos[0], p.pos[1], p.pos[2]);
        fin.rotation.x = -0.22;
        tag(fin, p, 'tailBoom');
        (tailBoomGroup || root).add(fin);
        partNodes[p.id] = fin;
      } else if (p.kind === 'stab') {
        const stab = new THREE.Mesh(new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]), mats.goldStripe || mat);
        stab.position.set(p.pos[0], p.pos[1], p.pos[2]);
        tag(stab, p, 'tailBoom');
        (tailBoomGroup || root).add(stab);
        partNodes[p.id] = stab;
      } else if (p.kind === 'main_rotor') {
        // Vertical mast
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.9, 10), mats.chrome || mat);
        mast.position.set(p.pos[0], p.pos[1] - 0.4, p.pos[2]);
        root.add(mast);

        mainRotor = new THREE.Group();
        mainRotor.position.set(p.pos[0], p.pos[1], p.pos[2]);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.24, 12), mats.chrome || mat);
        tag(hub, p, 'mainRotor');
        mainRotor.add(hub);

        const bLen = p.bladeLength || 4.2;
        const count = p.bladeCount || 4;
        for (let i = 0; i < count; i++) {
          const bGrp = new THREE.Group();
          bGrp.rotation.y = (i / count) * Math.PI * 2;
          const blade = new THREE.Mesh(new THREE.BoxGeometry(bLen, 0.055, 0.25), mats.rotorBlade || mat);
          blade.position.set(bLen / 2, 0.02, 0);
          tag(blade, p, 'mainRotor');
          bGrp.add(blade);
          const tip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.26), mats.bladeTip || mat);
          tip.position.set(bLen - 0.27, 0.02, 0);
          bGrp.add(tip);
          mainRotor.add(bGrp);
        }
        // Translucent high-RPM rotor blur disc
        rotorDisc = new THREE.Mesh(
          new THREE.CircleGeometry(bLen, 40),
          new THREE.MeshBasicMaterial({ color: '#E2E8F0', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
        );
        rotorDisc.rotation.x = -Math.PI / 2;
        rotorDisc.position.y = 0.03;
        mainRotor.add(rotorDisc);

        root.add(mainRotor);
        partNodes[p.id] = mainRotor;
      } else if (p.kind === 'tail_rotor') {
        tailRotor = new THREE.Group();
        tailRotor.position.set(p.pos[0], p.pos[1], p.pos[2]);
        const thub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10), mats.chrome || mat);
        thub.rotation.z = Math.PI / 2;
        tailRotor.add(thub);
        const tLen = p.bladeLength || 0.9;
        for (let i = 0; i < (p.bladeCount || 4); i++) {
          const bGrp = new THREE.Group();
          bGrp.rotation.x = (i / (p.bladeCount || 4)) * Math.PI * 2;
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, tLen, 0.12), mats.bladeTip || mat);
          b.position.y = tLen / 2;
          tag(b, p, 'tailRotor');
          bGrp.add(b);
          tailRotor.add(bGrp);
        }
        (tailBoomGroup || root).add(tailRotor);
        partNodes[p.id] = tailRotor;
      } else if (p.kind === 'skid') {
        const g = new THREE.Group();
        const skLen = p.length || 4.0;
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, skLen, 10), mats.skidMetal || mat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(p.pos[0], p.pos[1], p.pos[2]);
        tag(rail, p, 'skids');
        g.add(rail);
        const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.68, 10), mats.skidMetal || mat);
        toe.position.set(p.pos[0], p.pos[1] + 0.18, p.pos[2] + skLen / 2 + 0.24);
        toe.rotation.x = Math.PI / 2 - 0.58;
        tag(toe, p, 'skids');
        g.add(toe);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), mats.goldStripe || mat);
        tip.position.set(p.pos[0], p.pos[1] + 0.36, p.pos[2] + skLen / 2 + 0.52);
        g.add(tip);
        for (const zs of [-0.95, 0.95]) {
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.68, 8), mats.skidMetal || mat);
          strut.position.set(p.pos[0] * 0.78, p.pos[1] + 0.26, zs);
          strut.rotation.z = p.pos[0] < 0 ? -0.46 : 0.46;
          tag(strut, p, 'skids');
          g.add(strut);
          if (p.pos[0] < 0) {
            const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, Math.abs(p.pos[0]) * 1.4, 8), mats.skidMetal || mat);
            cross.rotation.z = Math.PI / 2;
            cross.position.set(0, p.pos[1] + 0.44, zs);
            g.add(cross);
          }
        }
        root.add(g);
        partNodes[p.id] = g;
      }
    }

    return { root, mainRotor, rotorDisc, tailRotor, beaconMesh, tailBoomGroup, partNodes, pickables };
  }

  applyFrameState(bundle, frame, fx, camMode, orbitCfg) {
    const t = (frame && frame.t) || 0;

    // Generic primitive scenes (e.g. minimal.scene)
    if (bundle.genericMeshes.length > 0 && !bundle.vehicle) {
      for (const gm of bundle.genericMeshes) {
        const kfs = gm.def.keyframes;
        if (Array.isArray(kfs) && kfs.length >= 2) {
          let a = kfs[0], b = kfs[kfs.length - 1];
          for (let i = 0; i < kfs.length - 1; i++) {
            if (t >= kfs[i].t && t <= kfs[i + 1].t) { a = kfs[i]; b = kfs[i + 1]; break; }
          }
          const span = Math.max(0.0001, b.t - a.t);
          const f = Math.max(0, Math.min(1, (t - a.t) / span));
          gm.mesh.position.set(
            a.pos[0] + (b.pos[0] - a.pos[0]) * f,
            a.pos[1] + (b.pos[1] - a.pos[1]) * f,
            a.pos[2] + (b.pos[2] - a.pos[2]) * f
          );
          if (a.rot && b.rot) {
            gm.mesh.rotation.set(
              a.rot[0] + (b.rot[0] - a.rot[0]) * f,
              a.rot[1] + (b.rot[1] - a.rot[1]) * f,
              a.rot[2] + (b.rot[2] - a.rot[2]) * f
            );
          }
        }
      }
      const orb = orbitCfg || (bundle.data.cameras && bundle.data.cameras.orbit) || { yaw: 0.7, pitch: 0.4, dist: 12 };
      bundle.camera.position.set(
        Math.sin(orb.yaw) * Math.cos(orb.pitch) * orb.dist,
        2.0 + Math.sin(orb.pitch) * orb.dist,
        Math.cos(orb.yaw) * Math.cos(orb.pitch) * orb.dist
      );
      bundle.camera.lookAt(0, 2.0, 0);
      return;
    }

    if (!bundle.vehicle || !frame || !frame.pos) return;
    const v = bundle.vehicle;
    v.root.position.set(frame.pos.x, frame.pos.y, frame.pos.z);
    v.root.rotation.set(frame.att.pitch || 0, frame.att.yaw || 0, frame.att.roll || 0);

    // Rotors & high-RPM disc blur
    if (v.mainRotor) {
      v.mainRotor.rotation.y = frame.rotorAngle || 0;
      v.mainRotor.visible = !frame.crashed;
    }
    if (v.rotorDisc) {
      const rpm = frame.rotorRPM || 0;
      v.rotorDisc.material.opacity = rpm > 140 ? Math.min(0.32, ((rpm - 140) / 260) * 0.30) : 0;
    }
    if (v.tailRotor) {
      v.tailRotor.rotation.x = frame.tailRotorAngle || 0;
      v.tailRotor.visible = !frame.crashed;
    }
    if (v.tailBoomGroup) {
      v.tailBoomGroup.visible = !frame.crashed;
    }
    if (v.beaconMesh) {
      const fast = (frame.tailHealth || 1) < 0.9;
      const blink = Math.sin(t * (fast ? 18 : 6)) > 0;
      v.beaconMesh.material.color.set(blink ? (fast ? '#FBBF24' : '#EF4444') : '#450A0A');
    }

    // Update shadow camera to track helicopter tightly for crisp shadows!
    if (bundle.sunLight) {
      bundle.sunLight.position.set(frame.pos.x + 36, frame.pos.y + 42, frame.pos.z + 30);
      bundle.sunLight.target.position.set(frame.pos.x, frame.pos.y - 2, frame.pos.z);
      bundle.sunLight.target.updateMatrixWorld();
    }

    // Instanced grass bending radially under rotor downwash!
    const effFx = fx && fx.downwash != null ? fx : frame;
    const dw = effFx.downwash || 0;
    if (bundle.grassInst) {
      const dummy = new THREE.Object3D();
      for (let i = 0; i < bundle.grassMeta.length; i++) {
        const g = bundle.grassMeta[i];
        if (!g) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          bundle.grassInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const dx = g.x - frame.pos.x;
        const dz = g.z - frame.pos.z;
        const dist = Math.hypot(dx, dz);
        const wash = dw * Math.max(0, 1 - dist / 11.5);
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, g.yaw, 0);
        if (wash > 0.02) {
          const outAng = Math.atan2(dx, dz);
          dummy.rotation.set(Math.cos(outAng) * wash * 1.15, g.yaw, -Math.sin(outAng) * wash * 1.15);
        } else {
          // Subtle ambient breeze
          dummy.rotation.x = Math.sin(t * 2.2 + g.x * 0.4) * 0.09;
        }
        dummy.scale.set(1, g.h, 1);
        dummy.updateMatrix();
        bundle.grassInst.setMatrixAt(i, dummy.matrix);
      }
      bundle.grassInst.instanceMatrix.needsUpdate = true;
    }

    // Deterministic tumbling debris pieces
    const debris = frame.debris || [];
    while (bundle.debrisMeshes.length < debris.length) {
      const dm = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: '#532693', roughness: 0.45, metalness: 0.35 })
      );
      dm.castShadow = true;
      dm.receiveShadow = true;
      bundle.debrisGroup.add(dm);
      bundle.debrisMeshes.push(dm);
    }
    for (let i = 0; i < bundle.debrisMeshes.length; i++) {
      const dm = bundle.debrisMeshes[i];
      if (i < debris.length) {
        const d = debris[i];
        dm.visible = true;
        dm.position.set(d.pos.x, d.pos.y, d.pos.z);
        dm.rotation.set(d.rot.x, d.rot.y, d.rot.z);
        dm.scale.set(d.size[0], d.size[1], d.size[2]);
        dm.material.color.set(d.color || '#532693');
      } else {
        dm.visible = false;
      }
    }

    // Deterministic 3D Smoke Plumes (engine precursor, failure trail, aftermath column)
    const smokeAmt = effFx.smokeIntensity || 0;
    const windX = (effFx.wind && effFx.wind.x) || 1.2;
    const windZ = (effFx.wind && effFx.wind.z) || -0.6;
    for (let i = 0; i < bundle.smokeSprites.length; i++) {
      const sp = bundle.smokeSprites[i];
      if (smokeAmt < 0.04) { sp.visible = false; continue; }
      const phase = ((t * 0.72 + i / bundle.smokeSprites.length) % 1.0);
      sp.visible = true;
      const ox = frame.crashed
        ? frame.pos.x + windX * phase * 4.5 + Math.sin(i * 2.1 + phase * 3) * (0.6 + phase * 2.2)
        : frame.pos.x - (frame.vel.x || 0) * phase * 0.9 + Math.sin(i * 1.7) * 0.45;
      const oy = frame.crashed
        ? frame.pos.y + 0.8 + phase * 11.5
        : frame.pos.y + 1.05 + phase * 2.4;
      const oz = frame.crashed
        ? frame.pos.z + windZ * phase * 4.5 + Math.cos(i * 2.3 + phase * 3) * (0.6 + phase * 2.2)
        : frame.pos.z - (frame.vel.z || 0) * phase * 0.9 + Math.cos(i * 1.9) * 0.45;
      sp.position.set(ox, oy, oz);
      const sz = frame.crashed ? (1.8 + phase * 6.8) : (0.9 + phase * 2.8) * (0.5 + smokeAmt * 0.7);
      sp.scale.set(sz, sz, 1);
      sp.material.opacity = Math.sin(phase * Math.PI) * smokeAmt * (frame.crashed ? 0.50 : 0.46);
    }

    // Deterministic Rotor Downwash Dust Ring
    for (let i = 0; i < bundle.dustSprites.length; i++) {
      const sp = bundle.dustSprites[i];
      if (dw < 0.06 || frame.crashed) { sp.visible = false; continue; }
      const phase = ((t * 1.35 + i / bundle.dustSprites.length) % 1.0);
      const ang = (i / bundle.dustSprites.length) * Math.PI * 2 + t * 1.6;
      const rad = 1.6 + phase * 7.8;
      sp.visible = true;
      sp.position.set(
        frame.pos.x + Math.cos(ang) * rad,
        (frame.groundY || 0) + 0.45 + phase * 1.45,
        frame.pos.z + Math.sin(ang) * rad
      );
      const sz = 1.8 + phase * 2.6;
      sp.scale.set(sz, sz, 1);
      sp.material.opacity = Math.sin(phase * Math.PI) * dw * 0.56;
    }

    // Deterministic Impact Fireball & Glowing Embers (rich orange-amber, doesn't wash out fuselage!)
    const fireAmt = effFx.fireIntensity || 0;
    for (let i = 0; i < bundle.fireSprites.length; i++) {
      const sp = bundle.fireSprites[i];
      if (!frame.crashed || fireAmt < 0.03) { sp.visible = false; continue; }
      const ph = ((t * 1.6 + i / bundle.fireSprites.length) % 1.0);
      const a = i * 2.399 + t * 0.6;
      const r = (0.35 + ph * (0.9 + fireAmt * 2.4));
      sp.visible = true;
      sp.position.set(
        frame.pos.x + Math.cos(a) * r,
        frame.pos.y + 0.75 + ph * (1.5 + fireAmt * 3.8),
        frame.pos.z + Math.sin(a) * r
      );
      const sz = (1.1 + fireAmt * 3.1) * (0.65 + (1 - ph) * 0.45);
      sp.scale.set(sz, sz, 1);
      sp.material.opacity = Math.sin(ph * Math.PI) * Math.min(0.85, fireAmt * 0.92);
    }

    // Soft Feathered Expanding Shockwave Dust Disc
    const sw = effFx.shockwave || 0;
    if (frame.crashed && sw > 0.01 && sw < 0.99) {
      bundle.shockRing.visible = true;
      bundle.shockRing.position.set(frame.pos.x, (frame.groundY || 0) + 0.35, frame.pos.z);
      const sc = 0.8 + sw * 6.5;
      bundle.shockRing.scale.set(sc, sc, 1);
      bundle.shockRing.material.opacity = (1 - sw) * 0.58;
    } else {
      bundle.shockRing.visible = false;
    }

    // Yaw-relative cinematic hero camera keeping #24 large AND flank "24" readable throughout flight!
    const cam = bundle.camera;
    const p = frame.pos;
    if (camMode === 'follow') {
      const yaw = frame.att.yaw || 0;
      cam.position.set(
        p.x - Math.sin(yaw) * 10.5 + Math.cos(yaw) * 6.5,
        p.y + 4.0,
        p.z - Math.cos(yaw) * 10.5 - Math.sin(yaw) * 6.5
      );
      cam.lookAt(p.x, p.y + 0.4, p.z);
    } else if (camMode === 'orbit') {
      const orb = orbitCfg || { yaw: 0.92, pitch: 0.30, dist: 16.5 };
      cam.position.set(
        p.x + Math.sin(orb.yaw) * Math.cos(orb.pitch) * orb.dist,
        p.y + 0.6 + Math.sin(orb.pitch) * orb.dist,
        p.z + Math.cos(orb.yaw) * Math.cos(orb.pitch) * orb.dist
      );
      cam.lookAt(p.x, p.y + 0.4, p.z);
    } else {
      const yaw = frame.att.yaw || 0;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const fxv = Math.sin(yaw), fzv = Math.cos(yaw);
      if (t < 2.2) {
        const u = t / 2.2;
        cam.position.set(
          p.x + rx * (10.2 - u * 0.6) + fxv * (3.2 - u * 0.5),
          p.y + 1.8 + u * 0.5,
          p.z + rz * (10.2 - u * 0.6) + fzv * (3.2 - u * 0.5)
        );
        cam.lookAt(p.x, p.y + 0.7, p.z);
      } else if (t < 6.4) {
        cam.position.set(
          p.x + rx * 10.4 + fxv * 1.6,
          p.y + 1.4,
          p.z + rz * 10.4 + fzv * 1.6
        );
        cam.lookAt(p.x, p.y + 0.5, p.z);
      } else if (t < 9.8) {
        cam.position.set(p.x + 12.2, Math.max((frame.groundY || 0) + 3.6, p.y + 1.6), p.z + 6.2);
        cam.lookAt(p.x, p.y + 0.2, p.z);
      } else if (!frame.crashed) {
        cam.position.set(p.x + 13.5, Math.max((frame.groundY || 0) + 4.2, p.y + 2.8), p.z + 8.5);
        cam.lookAt(p.x, p.y - 0.3, p.z);
      } else {
        const dtI = Math.min(3.5, Math.max(0, t - (frame.impactTime || t)));
        const angle = 0.62 + dtI * 0.14;
        const dist = 13.8 + dtI * 0.9;
        cam.position.set(
          p.x + Math.sin(angle) * dist,
          Math.max((frame.groundY || 0) + 3.8, p.y + 3.2 + dtI * 0.3),
          p.z + Math.cos(angle) * dist
        );
        cam.lookAt(p.x, p.y + 1.1, p.z);
      }
    }
  }

  renderToCanvas(targetCanvas, hash, sceneJson, frame, fx, camMode, orbitCfg) {
    if (!targetCanvas) return false;
    if (this.contextLost || !this.renderer) {
      // Do NOT re-instantiate WebGLRenderer while context is lost (Chromium fires webglcontextrestored automatically)
      const ctx = targetCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.fillStyle = '#FDE68A';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('图形上下文正在恢复中...', targetCanvas.width / 2, targetCanvas.height / 2);
      }
      return false;
    }

    const rect = targetCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.round(rect.width * dpr));
    const h = Math.max(100, Math.round(rect.height * dpr));
    if (targetCanvas.width !== w || targetCanvas.height !== h) {
      targetCanvas.width = w;
      targetCanvas.height = h;
    }

    // Resize shared offscreen WebGL canvas strictly to target aspect (no stretching!)
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.renderer.setSize(w, h, false);
    }

    const bundle = this.getOrBuildScene(hash, sceneJson);
    bundle.camera.aspect = w / h;
    bundle.camera.updateProjectionMatrix();
    this.applyFrameState(bundle, frame, fx, camMode || 'cinematic', orbitCfg);

    this.renderer.render(bundle.scene, bundle.camera);
    const ctx2d = targetCanvas.getContext('2d');
    if (ctx2d) {
      ctx2d.clearRect(0, 0, w, h);
      ctx2d.drawImage(this.canvas, 0, 0, w, h);
    }
    return true;
  }

  pick(hash, sceneJson, frame, fx, camMode, orbitCfg, normX, normY, aspect) {
    if (this.contextLost || !this.renderer) return null;
    const bundle = this.getOrBuildScene(hash, sceneJson);
    if (aspect && isFinite(aspect) && aspect > 0.05) {
      bundle.camera.aspect = aspect;
      bundle.camera.updateProjectionMatrix();
    }
    this.applyFrameState(bundle, frame, fx, camMode || 'cinematic', orbitCfg);
    bundle.scene.updateMatrixWorld(true);
    const ndc = new THREE.Vector2(normX * 2 - 1, -(normY * 2 - 1));
    this.raycaster.setFromCamera(ndc, bundle.camera);

    const targets = [];
    if (bundle.pickableParts.length) targets.push(...bundle.pickableParts);
    if (bundle.genericMeshes.length) targets.push(...bundle.genericMeshes.map((g) => g.mesh));
    if (bundle.terrainMesh) targets.push(bundle.terrainMesh);

    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const ud = hit.object.userData || {};
    if (ud.kind === 'part') {
      const dmg = frame && frame.damage && ud.damageKey ? (frame.damage[ud.damageKey] || 0) : 0;
      return {
        kind: 'part',
        partId: ud.partId,
        label: ud.label,
        damage: Number((dmg * 100).toFixed(0)),
        point: { x: Number(hit.point.x.toFixed(2)), y: Number(hit.point.y.toFixed(2)), z: Number(hit.point.z.toFixed(2)) },
      };
    }
    return {
      kind: 'ground',
      label: ud.label || '地面目标点',
      point: { x: Number(hit.point.x.toFixed(2)), y: Number(hit.point.y.toFixed(2)), z: Number(hit.point.z.toFixed(2)) },
    };
  }
}

export const sharedWebGL = new SharedWebGLDevice();
