// Shared 3D display device.  One WebGL 2 context renders every player and
// projection view into 2D canvases.  This keeps working with dozens of live
// 3D views (far beyond Chromium's WebGL context limit) and lets 2D canvases
// retain their last complete frame across context loss or occlusion.

import * as THREE from 'three';
import * as SIM from './sim.mjs';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function sRGBTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function makeSkyTexture(resource) {
  const env = resource.environment || {};
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, env.skyTop || '#080b24');
  g.addColorStop(0.42, env.skyMid || '#332966');
  g.addColorStop(0.58, env.skyHorizon || '#f59a62');
  g.addColorStop(0.68, env.skyHorizon || '#f59a62');
  g.addColorStop(0.75, '#2a2148');
  g.addColorStop(1.0, '#090b1b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
  // Sun / moon glow
  const sunX = 648, sunY = 236;
  const rg = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 150);
  rg.addColorStop(0, 'rgba(255,244,210,.95)');
  rg.addColorStop(0.1, 'rgba(255,214,138,.85)');
  rg.addColorStop(0.35, 'rgba(255,160,96,.32)');
  rg.addColorStop(1, 'rgba(255,140,90,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 60, 1024, 380);
  ctx.beginPath(); ctx.arc(sunX, sunY, 24, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,236,190,.95)'; ctx.fill();
  // Wispy clouds
  const clouds = [[230, 242, 190, 10, .22], [450, 286, 150, 8, .25], [820, 270, 180, 9, .2], [120, 300, 120, 7, .18], [590, 210, 130, 6, .16]];
  for (const [x, y, w, h, a] of clouds) {
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#ffd9bd';
    ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w * 0.35, y - h * 0.5, w * 0.5, h * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Stars
  let seed = 77;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 130; i++) {
    const x = rnd() * 1024, y = rnd() * 200, r = .5 + rnd() * 1.2;
    ctx.globalAlpha = .25 + rnd() * .65;
    ctx.fillStyle = '#fff5e0'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  return sRGBTexture(c);
}

function makePadTexture(pad) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  ctx.fillStyle = '#191b2d'; ctx.beginPath(); ctx.arc(256, 256, 240, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = pad.color || '#ffc42e'; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(256, 256, 214, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#f4e8ff'; ctx.globalAlpha = .24; ctx.lineWidth = 8;
  for (const r of [160, 110]) { ctx.beginPath(); ctx.arc(256, 256, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.save(); ctx.translate(256, 256); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = pad.color || '#ffc42e';
  ctx.fillRect(-122, -20, 244, 40); ctx.fillRect(-20, -122, 40, 244);
  ctx.restore();
  ctx.fillStyle = '#f5f1ff'; ctx.font = '900 120px "Arial Black", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#161422'; ctx.lineWidth = 18; ctx.strokeText(pad.id || 'H', 256, 258);
  ctx.fillText(pad.id || 'H', 256, 258);
  ctx.fillStyle = pad.color || '#ffc42e'; ctx.font = '700 30px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('NESTED AIRFIELD', 256, 398);
  return sRGBTexture(c);
}

function makeDecalTexture() {
  const c = makeCanvas(640, 384);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 640, 384);
  // yellow slash field behind the numbers
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#ffc42e';
  ctx.beginPath(); ctx.moveTo(30, 330); ctx.lineTo(110, 54); ctx.lineTo(600, 54); ctx.lineTo(580, 98); ctx.lineTo(130, 98); ctx.lineTo(70, 330); ctx.closePath(); ctx.fill();
  ctx.restore();
  // big 24 with layered stroke + gradient fill
  ctx.font = '900 258px "Arial Black", "Segoe UI Black", "Impact", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const text = '24';
  ctx.strokeStyle = 'rgba(15,10,32,.95)'; ctx.lineWidth = 34; ctx.strokeText(text, 304, 208);
  ctx.strokeStyle = '#ffc42e'; ctx.lineWidth = 18; ctx.strokeText(text, 304, 208);
  const grd = ctx.createLinearGradient(0, 80, 0, 330);
  grd.addColorStop(0, '#fff4b0'); grd.addColorStop(0.55, '#ffc42e'); grd.addColorStop(1, '#e89513');
  ctx.fillStyle = grd; ctx.fillText(text, 304, 208);
  // small unit mark
  ctx.font = '800 34px "Segoe UI", sans-serif'; ctx.fillStyle = '#fff4d0';
  ctx.fillText('RESCUE  ·  NESTED AIRFIELD', 300, 354);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

let decalTextureCache = null;
const RENDER_W = 960, RENDER_H = 540, RENDER_ASPECT = RENDER_W / RENDER_H;
function getDecalTexture() {
  if (!decalTextureCache) decalTextureCache = makeDecalTexture();
  return decalTextureCache;
}

function makeSoftCircleTexture() { return null; }

export class SceneDevice {
  constructor() {
    this.canvas = makeCanvas(960, 540);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(RENDER_W, RENDER_H, false);
    this._viewCache = new WeakMap();
    this.entries = new Map();
    this.contextLost = false;
    this.lostAt = 0;
    this.contextLossCount = 0;
    this.canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      this.contextLost = true; this.contextLossCount++;
      console.warn('[SceneDevice] WebGL context lost; canvases keep their last complete frames');
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this._viewCache = new WeakMap();
      console.info('[SceneDevice] WebGL context restored');
    });
  }
  // -------------------------------------------------------------------
  // Scene construction from a resource JSON
  // -------------------------------------------------------------------
  getEntry(resource) {
    let e = this.entries.get(resource);
    if (e) return e;
    e = this._buildEntry(resource);
    this.entries.set(resource, e);
    if (this.entries.size > 8) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== resource) {
        const old = this.entries.get(oldest);
        try { this._disposeEntry(old); } catch (err) { /* ignore */ }
        this.entries.delete(oldest);
      }
    }
    return e;
  }
  _disposeEntry(e) {
    if (!e) return;
    e.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map && m.map !== decalTextureCache) m.map.dispose(); m.dispose(); }
      }
    });
  }
  _makeMaterial(entry, key) {
    const defs = entry.resource.materials || {};
    const def = defs[key] || { color: '#888888' };
    const mat = new THREE.MeshStandardMaterial({
      color: def.color || '#888888',
      roughness: def.roughness ?? 0.5,
      metalness: def.metalness ?? 0.3,
      emissive: def.emissive || '#000000',
      emissiveIntensity: def.emissiveIntensity ?? 0,
      transparent: !!def.transparent, opacity: def.opacity ?? 1, envMapIntensity: 0.8,
    });
    return mat;
  }
  _buildEntry(resource) {
    const scene = new THREE.Scene();
    const env = resource.environment || {};
    scene.fog = new THREE.Fog(env.fogColor || '#352b58', env.fogNear ?? 70, env.fogFar ?? 220);
    const entry = {
      resource, scene, mats: {}, pivots: {}, heli: null, ground: null, grass: null,
      particles: null, debrisPool: [], fireLight: null, lights: [], selection: null,
      grassBase: [], fxCap: 420,
    };
    // Sky dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(320, 40, 24),
      new THREE.MeshBasicMaterial({ map: makeSkyTexture(resource), side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.renderOrder = -10;
    scene.add(sky);
    entry.sky = sky;

    // Terrain mesh from the resource height function
    const terrain = resource.terrain || { size: 120, segments: 64, hills: [], colors: {} };
    const size = terrain.size || 120, seg = terrain.segments || 64;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cLow = new THREE.Color(terrain.colors?.low || '#4a3f58');
    const cMid = new THREE.Color(terrain.colors?.mid || '#5e5a4a');
    const cHigh = new THREE.Color(terrain.colors?.high || '#8c7d68');
    const cRim = new THREE.Color(terrain.colors?.rim || '#ffb570');
    const tmpC = new THREE.Color();
    let seed = 918273;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i), z = posAttr.getZ(i);
      const y = SIM.terrainHeight(resource, x, z);
      posAttr.setY(i, y);
      const h = clamp(y / 14, 0, 1);
      tmpC.copy(cLow).lerp(cMid, clamp(h * 2.6, 0, 1)).lerp(cHigh, clamp((h - 0.35) * 1.9, 0, 1));
      const n = (rnd() - 0.5) * 0.12;
      const warm = clamp((y + 1) / 18, 0, 1) * 0.08;
      colors[i * 3] = clamp(tmpC.r + n * 0.5 + cRim.r * warm, 0, 1);
      colors[i * 3 + 1] = clamp(tmpC.g + n * 0.45 + cRim.g * warm * 0.6, 0, 1);
      colors[i * 3 + 2] = clamp(tmpC.b + n * 0.35 + cRim.b * warm * 0.3, 0, 1);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.02 });
    const ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = true;
    ground.name = 'terrain';
    scene.add(ground);
    entry.ground = ground;

    // Landing pads
    for (const pad of (resource.helipads || [])) {
      const gy = pad.y ?? SIM.terrainHeight(resource, pad.x, pad.z);
      const g = new THREE.Group();
      g.position.set(pad.x, gy, pad.z);
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry((pad.radius || 7) * 1.04, (pad.radius || 7) * 1.1, 0.16, 64),
        new THREE.MeshStandardMaterial({ color: '#1b1b2c', roughness: 0.82, metalness: 0.25 })
      );
      base.position.y = 0.05; base.receiveShadow = true; base.castShadow = true; g.add(base);
      const top = new THREE.Mesh(
        new THREE.CircleGeometry((pad.radius || 7) * 1.0, 64),
        new THREE.MeshStandardMaterial({ map: makePadTexture(pad), roughness: 0.62, metalness: 0.18, transparent: true })
      );
      top.rotation.x = -Math.PI / 2; top.position.y = 0.136; top.receiveShadow = true; g.add(top);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry((pad.radius || 7) * 1.01, 0.11, 8, 64),
        new THREE.MeshStandardMaterial({ color: pad.color || '#ffc42e', emissive: pad.color || '#ffc42e', emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.3 })
      );
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.15; g.add(ring);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 8, 6),
          new THREE.MeshStandardMaterial({ color: '#fff0be', emissive: '#ffd27a', emissiveIntensity: 2.2 })
        );
        b.position.set(Math.cos(a) * (pad.radius || 7) * 1.06, 0.18, Math.sin(a) * (pad.radius || 7) * 1.06);
        g.add(b);
      }
      scene.add(g);
      entry[`pad_${pad.id}`] = g;
    }

    // Obstacles / buildings
    for (const ob of (resource.obstacles || [])) {
      const gy = SIM.terrainHeight(resource, ob.x, ob.z);
      const g = new THREE.Group();
      g.position.set(ob.x, gy, ob.z);
      if (ob.rot) g.rotation.y = ob.rot;
      const mat = new THREE.MeshStandardMaterial({ color: ob.color || '#3f3760', roughness: 0.72, metalness: 0.25 });
      const roofMat = new THREE.MeshStandardMaterial({ color: ob.roof || '#29223f', roughness: 0.62, metalness: 0.35 });
      if (ob.type === 'hangar') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), mat);
        body.position.y = ob.h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(ob.d * 0.62, ob.d * 0.62, ob.w + 0.5, 3, 1), roofMat);
        roof.rotation.z = Math.PI / 2; roof.scale.set(0.62, 1, 1); roof.position.y = ob.h + ob.d * 0.14; roof.castShadow = true; g.add(roof);
        const door = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.52, ob.h * 0.72, 0.3), new THREE.MeshStandardMaterial({ color: '#161523', roughness: 0.55, metalness: 0.5 }));
        door.position.set(0, ob.h * 0.36, ob.d / 2 + 0.16); g.add(door);
        for (let i = -2; i <= 2; i++) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, ob.h * 0.72, 0.08), new THREE.MeshStandardMaterial({ color: '#ffc42e', emissive: '#ffb020', emissiveIntensity: 0.35, roughness: 0.4 }));
          strip.position.set(i * ob.w * 0.105, ob.h * 0.36, ob.d / 2 + 0.32); g.add(strip);
        }
        const sign = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.8, 0.16), new THREE.MeshStandardMaterial({ color: '#ffc42e', emissive: '#ffc42e', emissiveIntensity: 0.35, roughness: 0.45 }));
        sign.position.set(0, ob.h * 0.86, ob.d / 2 + 0.34); g.add(sign);
      } else if (ob.type === 'tower') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 1.15, ob.h * 0.34, ob.d * 1.15), mat);
        base.position.y = ob.h * 0.17; base.castShadow = true; base.receiveShadow = true; g.add(base);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(ob.w * 0.22, ob.w * 0.27, ob.h * 0.54, 12), new THREE.MeshStandardMaterial({ color: '#4d4770', roughness: 0.68, metalness: 0.35 }));
        shaft.position.y = ob.h * 0.42; shaft.castShadow = true; shaft.receiveShadow = true; g.add(shaft);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(ob.w * 0.7, ob.w * 0.78, ob.h * 0.2, 12), new THREE.MeshStandardMaterial({ color: '#ffd889', emissive: '#ffb54d', emissiveIntensity: 0.85, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.92 }));
        cab.position.y = ob.h * 0.78; cab.castShadow = true; g.add(cab);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(ob.w * 0.8, ob.w * 0.72, 0.35, 12), roofMat);
        cap.position.y = ob.h * 0.9; cap.castShadow = true; g.add(cap);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, ob.h * 0.25, 6), new THREE.MeshStandardMaterial({ color: '#a9a5c0', roughness: 0.4, metalness: 0.7 }));
        mast.position.y = ob.h * 1.02; g.add(mast);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff5566', emissive: '#ff3344', emissiveIntensity: 2.8 }));
        beacon.position.y = ob.h * 1.16; g.add(beacon);
        entry.towerBeacon = beacon;
      } else if (ob.type === 'tank') {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry((ob.w || 5) * 0.45, (ob.w || 5) * 0.45, ob.h, 24), new THREE.MeshStandardMaterial({ color: ob.color || '#b8b3c9', roughness: 0.36, metalness: 0.72 }));
        tank.position.y = ob.h / 2; tank.castShadow = true; tank.receiveShadow = true; g.add(tank);
        const dome = new THREE.Mesh(new THREE.SphereGeometry((ob.w || 5) * 0.45, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d1ccdf', roughness: 0.35, metalness: 0.65 }));
        dome.position.y = ob.h; dome.scale.y = 0.4; dome.castShadow = true; g.add(dome);
        for (const yy of [ob.h * 0.25, ob.h * 0.7]) {
          const band = new THREE.Mesh(new THREE.TorusGeometry((ob.w || 5) * 0.46, 0.07, 6, 24), new THREE.MeshStandardMaterial({ color: '#ffc42e', roughness: 0.4, metalness: 0.5 }));
          band.rotation.x = Math.PI / 2; band.position.y = yy; g.add(band);
        }
      } else {
        const body = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), mat);
        body.position.y = ob.h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
        for (let i = -3; i <= 3; i++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, ob.h * 0.9, 0.12), new THREE.MeshStandardMaterial({ color: '#252033', roughness: 0.4, metalness: 0.6 }));
          rib.position.set(i * ob.w * 0.12, ob.h / 2, ob.d / 2 + 0.07); g.add(rib);
        }
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.85, 0.3, 0.06), new THREE.MeshStandardMaterial({ color: '#ffc42e', roughness: 0.45, metalness: 0.35 }));
        stripe.position.set(0, ob.h * 0.62, ob.d / 2 + 0.1); g.add(stripe);
      }
      scene.add(g);
    }

    // Trees
    if ((resource.trees || []).length) {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.4, 6);
      const coneGeo = new THREE.ConeGeometry(1.35, 3.6, 8);
      const ballGeo = new THREE.IcosahedronGeometry(1.35, 1);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#3a2d32', roughness: 0.95 });
      const greens = ['#24443c', '#2c5440', '#355b3a', '#1f3b39', '#4a5c35'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }));
      for (const tr of resource.trees) {
        const gy = SIM.terrainHeight(resource, tr.x, tr.z);
        const g = new THREE.Group();
        g.position.set(tr.x, gy, tr.z);
        const sc = tr.scale || 1;
        g.scale.setScalar(sc);
        const trunk = new THREE.Mesh(trunkGeo, trunkMat); trunk.position.y = 1.2; trunk.castShadow = true; g.add(trunk);
        const mat = greens[Math.floor((tr.tone || 0.5) * greens.length) % greens.length];
        if (tr.kind === 'pine') {
          for (let i = 0; i < 3; i++) {
            const cone = new THREE.Mesh(coneGeo, mat);
            cone.position.y = 2.15 + i * 1.35; cone.scale.setScalar(1 - i * 0.2); cone.castShadow = true; g.add(cone);
          }
        } else {
          for (let i = 0; i < 3; i++) {
            const b = new THREE.Mesh(ballGeo, mat);
            const a = i * 2.1 + tr.x;
            b.position.set(Math.cos(a) * 0.7, 3.15 + (i === 0 ? 0.55 : 0), Math.sin(a) * 0.7);
            b.scale.set(1.0, 0.9, 1.0); b.castShadow = true; g.add(b);
          }
        }
        scene.add(g);
      }
    }

    // Distant mountain silhouettes
    for (const m of (resource.mountains || [])) {
      const geoM = new THREE.ConeGeometry(m.r || 70, m.h || 50, 7, 3);
      const matM = new THREE.MeshStandardMaterial({ color: m.color || '#2c2452', roughness: 1, metalness: 0, flatShading: true });
      const mesh = new THREE.Mesh(geoM, matM);
      mesh.position.set(m.x, (m.h || 50) * 0.42, m.z);
      mesh.rotation.y = (m.x * 0.031 + m.z * 0.017);
      scene.add(mesh);
    }

    // Material cache
    for (const key of Object.keys(resource.materials || {})) entry.mats[key] = this._makeMaterial(entry, key);
    entry.mats.__decal = new THREE.MeshStandardMaterial({
      map: getDecalTexture(), transparent: true, roughness: 0.42, metalness: 0.18,
      side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });

    // Grass tufts (real geometry; bent by rotor downwash each frame)
    const grassCount = 520;
    const tuftGeo = new THREE.ConeGeometry(0.075, 0.62, 3, 1);
    tuftGeo.translate(0, 0.31, 0);
    const grassMat = new THREE.MeshStandardMaterial({ color: '#56633f', roughness: 0.96, metalness: 0 });
    const grass = new THREE.InstancedMesh(tuftGeo, grassMat, grassCount);
    grass.castShadow = false; grass.receiveShadow = true; grass.frustumCulled = false;
    let gseed = 31337;
    const grnd = () => { gseed = (gseed * 1664525 + 1013904223) >>> 0; return gseed / 4294967296; };
    let placed = 0, guard = 0;
    while (placed < grassCount && guard++ < grassCount * 8) {
      const a = grnd() * Math.PI * 2;
      const r = 8 + Math.sqrt(grnd()) * 78;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
      if ((resource.helipads || []).some((p) => Math.hypot(x - p.x, z - p.z) < (p.radius || 7) + 1.5)) continue;
      if ((resource.obstacles || []).some((o) => Math.abs(x - o.x) < (o.w || 5) * 0.65 && Math.abs(z - o.z) < (o.d || 5) * 0.65)) continue;
      entry.grassBase.push({ x, z, y: SIM.terrainHeight(resource, x, z) - 0.02, s: 0.6 + grnd() * 1.1, ph: grnd() * 6.28, tone: grnd() });
      placed++;
    }
    grass.count = entry.grassBase.length;
    scene.add(grass);
    entry.grass = grass;

    // Build the model from resource.model.parts
    this._buildModel(entry, resource);

    // Lights
    const sunDir = new THREE.Vector3(...((env.sunDirection || [-0.55, 0.38, 0.65])));
    sunDir.normalize();
    const hemi = new THREE.HemisphereLight(env.skyHorizon || '#ffb680', '#2b2145', 0.95);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(env.sunColor || '#ffd7a0', 3.4);
    sun.position.set(sunDir.x * 86, Math.max(22, sunDir.y * 86), sunDir.z * 86);
    sun.target.position.set(8, 0, -8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -64; sun.shadow.camera.right = 64;
    sun.shadow.camera.top = 64; sun.shadow.camera.bottom = -64;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 220;
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.035;
    scene.add(sun); scene.add(sun.target);
    const rim = new THREE.DirectionalLight('#8a7cff', 0.95);
    rim.position.set(-50, 36, -40); scene.add(rim);
    entry.lights.push(hemi, sun, rim);

    // Particle systems (soft smoke/dust + additive fire/sparks)
    const cap = entry.fxCap;
    const makePoints = (additive) => {
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
      pg.setAttribute('pcolor', new THREE.BufferAttribute(new Float32Array(cap * 4), 4));
      pg.setAttribute('psize', new THREE.BufferAttribute(new Float32Array(cap), 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: true,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uScale: { value: 500 } },
        vertexShader: `
          attribute vec4 pcolor; attribute float psize; varying vec4 vColor; uniform float uScale;
          void main(){
            vColor = pcolor;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(psize * uScale / max(1.0, -mv.z), 1.0, 260.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          varying vec4 vColor;
          void main(){
            vec2 c = gl_PointCoord - vec2(0.5);
            float d = length(c);
            float a = smoothstep(0.5, 0.08, d);
            if (a <= 0.002) discard;
            gl_FragColor = vec4(vColor.rgb, vColor.a * a);
          }`,
      });
      const pts = new THREE.Points(pg, mat);
      pts.frustumCulled = false; pts.renderOrder = additive ? 6 : 5;
      scene.add(pts);
      return pts;
    };
    entry.particles = { soft: makePoints(false), fire: makePoints(true), cap };

    // Debris mesh pool
    const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(debrisGeo, new THREE.MeshStandardMaterial({ color: '#6a3be0', roughness: 0.45, metalness: 0.4 }));
      m.visible = false; m.castShadow = true; m.receiveShadow = true;
      scene.add(m); entry.debrisPool.push(m);
    }
    // Crash fire light
    entry.fireLight = new THREE.PointLight('#ff8b3d', 0, 44, 1.8);
    scene.add(entry.fireLight);
    return entry;
  }
  _buildModel(entry, resource) {
    const model = resource.model || { parts: [], pivots: {} };
    const root = new THREE.Group();
    root.name = 'aircraft';
    const body = new THREE.Group();
    const mainRotor = new THREE.Group();
    const tailRotor = new THREE.Group();
    const piv = model.pivots || {};
    mainRotor.position.set(...(piv.mainRotor || [0, 1.36, 0.28]));
    tailRotor.position.set(...(piv.tailRotor || [0.5, 1.12, -5.05]));
    root.add(body, mainRotor, tailRotor);
    const heli = { root, body, mainRotor, tailRotor, meshes: [], byDamage: {}, byLabel: {}, pivots: piv };
    for (const part of (model.parts || [])) {
      let geo, mat;
      const s = part.size || [1, 1, 1];
      if (part.shape === 'decal24') {
        const w = s[0] || 1.9, h = s[1] || 1.1;
        const nx = 10, ny = 6;
        const positions = [], uvs = [], indices = [];
        const side = part.side || 1;
        for (let j = 0; j <= ny; j++) {
          for (let i = 0; i <= nx; i++) {
            const u = (i / nx) * 2 - 1, v = (j / ny) * 2 - 1;
            const x = -side * (0.30 * u * u + 0.22 * v * v);
            positions.push(x, v * h * 0.5, u * w * 0.5);
            uvs.push((side > 0 ? -u : u) * 0.5 + 0.5, v * 0.5 + 0.5);
          }
        }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
          if (side > 0) indices.push(a, b, c, b, d, c); else indices.push(a, c, b, b, c, d);
        }
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        mat = entry.mats.__decal;
      } else if (part.shape === 'ellipsoid') {
        geo = new THREE.SphereGeometry(0.5, 28, 20); geo.scale(s[0] || 1, s[1] || 1, s[2] || 1);
        mat = entry.mats[part.mat] || entry.mats.purple;
      } else if (part.shape === 'sphere') {
        geo = new THREE.SphereGeometry(0.5, 18, 14); geo.scale(s[0] || 0.2, s[1] || s[0] || 0.2, s[2] || s[0] || 0.2);
        mat = entry.mats[part.mat];
      } else if (part.shape === 'box') {
        geo = new THREE.BoxGeometry(s[0] || 1, s[1] || 1, s[2] || 1);
        mat = entry.mats[part.mat];
      } else if (part.shape === 'cylinder') {
        geo = new THREE.CylinderGeometry(s[0] || 0.1, s[1] || s[0] || 0.1, s[2] || 1, Math.max(3, Math.floor(s[3] || 14)));
        mat = entry.mats[part.mat];
      } else if (part.shape === 'taperedCylinder') {
        geo = new THREE.CylinderGeometry(s[0] || 0.2, s[1] || 0.1, s[2] || 1, Math.max(3, Math.floor(s[3] || 14)));
        mat = entry.mats[part.mat];
      } else if (part.shape === 'capsule') {
        const r = ((s[0] || 0.08) + (s[1] || 0.08)) * 0.5;
        geo = new THREE.CapsuleGeometry(r, Math.max(0.05, (s[2] || 1) - r * 2), 4, 10);
        mat = entry.mats[part.mat];
      } else if (part.shape === 'torus') {
        geo = new THREE.TorusGeometry(s[0] || 0.4, s[1] || 0.08, 8, 24);
        mat = entry.mats[part.mat];
      } else {
        geo = new THREE.BoxGeometry(s[0] || 1, s[1] || 1, s[2] || 1);
        mat = entry.mats[part.mat];
      }
      const mesh = new THREE.Mesh(geo, mat || new THREE.MeshStandardMaterial({ color: '#888888' }));
      mesh.position.set(...(part.pos || [0, 0, 0]));
      if (part.rot) mesh.rotation.set(part.rot[0] || 0, part.rot[1] || 0, part.rot[2] || 0);
      mesh.castShadow = part.cast !== false && part.shape !== 'decal24';
      mesh.receiveShadow = part.shape !== 'decal24';
      mesh.userData.partName = part.label || part.name || '部件';
      mesh.userData.partKey = part.name || '';
      mesh.userData.damageKey = part.damage || 'body';
      mesh.userData.partGroup = part.group || 'body';
      const parent = part.group === 'mainRotor' ? mainRotor : part.group === 'tailRotor' ? tailRotor : body;
      parent.add(mesh);
      heli.meshes.push(mesh);
      const dk = mesh.userData.damageKey;
      if (!heli.byDamage[dk]) heli.byDamage[dk] = [];
      heli.byDamage[dk].push(mesh);
      heli.byLabel[mesh.userData.partName] = mesh;
    }
    if (model.scale && model.scale !== 1) root.scale.setScalar(model.scale);
    entry.scene.add(root);
    entry.heli = heli;
  }

  // -------------------------------------------------------------------
  // Cameras, state and drawing
  // -------------------------------------------------------------------
  _camera(entry, resource, sim, cameraMode, cameraState, aspect, t) {
    const env = resource.environment || {};
    const camCfg = resource.cameras || {};
    const camera = new THREE.PerspectiveCamera(45, aspect, 0.08, 650);
    const simulated = resource.simulated !== false && sim;
    if (!simulated) {
      const c = camCfg.show || camCfg.follow || { pos: [6, 4, 8], target: [0, 1, 0], fov: 42 };
      camera.fov = c.fov || 42;
      camera.position.set(...(c.pos || [6, 4, 8]));
      camera.lookAt(...(c.target || [0, 1, 0]));
      camera.updateProjectionMatrix();
      return camera;
    }
    const tc = t ?? sim.t;
    if (cameraMode === 'free') {
      const freeBase = (cameraState && cameraState.free) || camCfg.free || { radius: 17, azimuth: 2.42, elevation: 0.32, target: [0, 1.2, 0], fov: 45 };
      const a = freeBase.azimuth ?? 2.42, e = clamp(freeBase.elevation ?? 0.32, -0.08, 1.35);
      const rad = clamp(freeBase.radius ?? 17, 5, 95);
      const target = new THREE.Vector3(sim.pos.x + (freeBase.target?.[0] || 0), sim.pos.y + 0.8 + (freeBase.target?.[1] || 0), sim.pos.z + (freeBase.target?.[2] || 0));
      camera.fov = freeBase.fov || 45;
      camera.position.set(target.x + rad * Math.cos(e) * Math.sin(a), target.y + rad * Math.sin(e), target.z + rad * Math.cos(e) * Math.cos(a));
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      return camera;
    }
    if (cameraMode === 'follow') {
      const f = camCfg.follow || { offset: [7.8, 3.8, 8.2], fov: 46 };
      const off = f.offset || [7.8, 3.8, 8.2];
      camera.fov = f.fov || 46;
      camera.position.set(sim.pos.x + off[0], sim.pos.y + off[1], sim.pos.z + off[2]);
      camera.lookAt(sim.pos.x, sim.pos.y + 0.75, sim.pos.z);
      camera.updateProjectionMatrix();
      return camera;
    }
    // Show camera: authored path in the resource; falls back to static camera.
    const show = camCfg.show || {};
    const path = show.path || [];
    if (path.length) {
      let i = 0;
      while (i < path.length - 2 && path[i + 1].t <= tc) i++;
      const p0 = path[Math.max(0, i - 1)], p1 = path[i], p2 = path[Math.min(path.length - 1, i + 1)], p3 = path[Math.min(path.length - 1, i + 2)];
      const span = Math.max(1e-5, p2.t - p1.t);
      const u = clamp((tc - p1.t) / span, 0, 1);
      const pos = [0, 1, 2].map((k) => catmull(p0.pos[k], p1.pos[k], p2.pos[k], p3.pos[k], u));
      const target = [0, 1, 2].map((k) => catmull(p0.target[k], p1.target[k], p2.target[k], p3.target[k], u));
      camera.fov = lerp(p1.fov || 42, p2.fov || 42, u);
      camera.position.set(pos[0], pos[1], pos[2]);
      camera.lookAt(target[0], target[1], target[2]);
      camera.updateProjectionMatrix();
      return camera;
    }
    camera.fov = show.fov || 42;
    if (show.pos) {
      camera.position.set(...show.pos); camera.lookAt(...(show.target || [0, 1, 0]));
    } else {
      camera.position.set(sim.pos.x + 8, sim.pos.y + 4.2, sim.pos.z + 8.6); camera.lookAt(sim.pos.x, sim.pos.y + 0.7, sim.pos.z);
    }
    camera.updateProjectionMatrix();
    return camera;
  }
  _updateModel(entry, sim, t) {
    const heli = entry.heli;
    if (!heli) return;
    const resource = entry.resource;
    if (resource.simulated === false || !sim) {
      heli.root.position.set(0, 0, 0);
      heli.root.rotation.set(0, 0, 0);
      return;
    }
    heli.root.position.set(sim.pos.x, sim.pos.y, sim.pos.z);
    heli.root.rotation.order = 'YXZ';
    heli.root.rotation.y = sim.yaw || 0;
    heli.root.rotation.x = sim.pitch || 0;
    heli.root.rotation.z = -(sim.roll || 0);
    heli.mainRotor.rotation.y = -(sim.rotorAngle || 0);
    heli.tailRotor.rotation.x = sim.tailAngle || 0;
    // Visible damage: hide the tail rotor blades once the tail gearbox fails,
    // and sway the main rotor on its mast.
    const tailGone = sim.health && (sim.health.tailRotor < 0.55 || sim.fault === 'tailRotor');
    for (const m of heli.meshes) {
      const key = m.userData.partKey || '';
      if (tailGone && (key.startsWith('tailBlade') || key === 'tailHubCap')) m.visible = false;
      else if (key.startsWith('tailBlade') || key === 'tailHubCap') m.visible = true;
    }
    if (sim.fault === 'mainRotor' && !sim.crashed) {
      heli.mainRotor.rotation.z = Math.sin(t * 31) * 0.035;
      heli.mainRotor.rotation.x = Math.cos(t * 27) * 0.02;
    } else {
      heli.mainRotor.rotation.z = 0; heli.mainRotor.rotation.x = 0;
    }
  }
  _updateFx(entry, sim, fx, t, camera, renderH) {
    const soft = entry.particles.soft, fire = entry.particles.fire;
    const sp = soft.geometry.attributes.position.array, sc = soft.geometry.attributes.pcolor.array, ss = soft.geometry.attributes.psize.array;
    const fp = fire.geometry.attributes.position.array, fc = fire.geometry.attributes.pcolor.array, fs = fire.geometry.attributes.psize.array;
    let sn = 0, fn = 0;
    const particles = (fx && fx.particles) || [];
    for (const p of particles) {
      const k = clamp(p.life / (p.maxLife || 1), 0, 1);
      const fadeIn = clamp((1 - k) * 6, 0, 1);
      const h = (p.seed || 0) * 6.283;
      if (p.kind === 'smoke') {
        if (sn >= entry.fxCap) continue;
        const a = 0.34 * Math.pow(k, 0.8) * fadeIn;
        const shade = 0.14 + 0.12 * (p.seed || 0);
        sp[sn * 3] = p.x; sp[sn * 3 + 1] = p.y; sp[sn * 3 + 2] = p.z;
        sc[sn * 4] = shade + 0.18; sc[sn * 4 + 1] = shade + 0.08; sc[sn * 4 + 2] = shade + 0.16; sc[sn * 4 + 3] = a;
        ss[sn] = (p.size || 1.2) * (1.2 + (1 - k) * 3.3);
        sn++;
      } else if (p.kind === 'dust') {
        if (sn >= entry.fxCap) continue;
        const a = 0.38 * Math.pow(k, 0.7) * fadeIn;
        sp[sn * 3] = p.x; sp[sn * 3 + 1] = p.y; sp[sn * 3 + 2] = p.z;
        sc[sn * 4] = 0.74; sc[sn * 4 + 1] = 0.58; sc[sn * 4 + 2] = 0.43; sc[sn * 4 + 3] = a;
        ss[sn] = (p.size || 1.0) * (1.0 + (1 - k) * 2.7);
        sn++;
      } else if (p.kind === 'fire' || p.kind === 'spark') {
        if (fn >= entry.fxCap) continue;
        const add = p.kind === 'spark' ? 1.5 : 1.0;
        fp[fn * 3] = p.x; fp[fn * 3 + 1] = p.y; fp[fn * 3 + 2] = p.z;
        if (p.kind === 'spark') { fc[fn * 4] = 1.0; fc[fn * 4 + 1] = 0.78; fc[fn * 4 + 2] = 0.34; fc[fn * 4 + 3] = 1.8 * k; }
        else {
          fc[fn * 4] = 1.0; fc[fn * 4 + 1] = 0.36 + 0.45 * k; fc[fn * 4 + 2] = 0.08 + 0.2 * k; fc[fn * 4 + 3] = (0.95 * Math.pow(k, 0.5) + 0.2) * fadeIn * add;
        }
        fs[fn] = p.kind === 'spark' ? 0.25 : (p.size || 1.0) * (1.4 - k * 0.8);
        fn++;
      }
    }
    soft.geometry.setDrawRange(0, sn);
    fire.geometry.setDrawRange(0, fn);
    soft.geometry.attributes.position.needsUpdate = true; soft.geometry.attributes.pcolor.needsUpdate = true; soft.geometry.attributes.psize.needsUpdate = true;
    fire.geometry.attributes.position.needsUpdate = true; fire.geometry.attributes.pcolor.needsUpdate = true; fire.geometry.attributes.psize.needsUpdate = true;
    const scalePix = renderH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    soft.material.uniforms.uScale.value = scalePix;
    fire.material.uniforms.uScale.value = scalePix;

    // Debris pool
    const debris = (fx && fx.debris) || [];
    const pool = entry.debrisPool;
    for (let i = 0; i < pool.length; i++) {
      const m = pool[i]; const d = debris[i];
      if (!d) { m.visible = false; continue; }
      m.visible = true;
      m.position.set(d.x, d.y, d.z);
      m.rotation.set(d.rx, d.ry, d.rz);
      m.scale.set(d.size[0], d.size[1], d.size[2]);
      if (m.material.color.getHexString() !== (d.color || '#000000').replace('#', '')) m.material.color.set(d.color || '#6a3be0');
      m.material.emissive.set(d.part === 'panel' || d.part === 'numberPlate' ? '#4a2a00' : '#000000');
      m.material.needsUpdate = false;
    }
    // Crash fire light
    if (sim && sim.crashed && sim.lastCrash) {
      const age = Math.max(0, (sim.t || 0) - sim.lastCrash.t);
      const strength = Math.max(0, 1 - age / 8.5);
      entry.fireLight.position.set(sim.lastCrash.x, sim.lastCrash.y + 1.0, sim.lastCrash.z);
      entry.fireLight.intensity = (6 + 18 * strength) * (0.82 + 0.18 * Math.sin((sim.t || 0) * 17));
    } else {
      entry.fireLight.intensity = 0;
    }
    entry._fxCount = sn + fn; entry._debrisCount = debris.length;
  }
  _updateGrass(entry, sim, t) {
    const grass = entry.grass;
    if (!grass) return;
    const dummy = entry._dummy || (entry._dummy = new THREE.Object3D());
    const wind = entry.resource.environment?.wind || { x: 0, z: 0 };
    const windMag = Math.hypot(wind.x, wind.z);
    const simulated = entry.resource.simulated !== false && sim;
    for (let i = 0; i < entry.grassBase.length; i++) {
      const b = entry.grassBase[i];
      let rx = Math.sin(t * 1.7 + b.ph) * 0.06 * (0.5 + windMag * 0.4), rz = Math.cos(t * 1.3 + b.ph * 1.3) * 0.05 * (0.5 + windMag * 0.4);
      if (simulated && !sim.crashed && sim.rotor > 0.2) {
        const gy = SIM.terrainHeight(entry.resource, sim.pos.x, sim.pos.z);
        const alt = sim.pos.y - (gy + SIM.GROUND_CLEAR);
        if (alt < 9 && alt > -1) {
          const dx = b.x - sim.pos.x, dz = b.z - sim.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 220) {
            const strength = sim.rotor * (1 - clamp(alt / 9, 0, 1)) * (1 - Math.sqrt(d2) / 15);
            const push = Math.min(1.15, strength * 1.8 / Math.max(1.2, d2 * 0.12));
            const inv = 1 / Math.max(0.4, Math.sqrt(d2));
            rx += -dz * inv * push; rz += dx * inv * push;
          }
        }
      }
      rx += wind.z * 0.035; rz -= wind.x * 0.035;
      dummy.position.set(b.x, b.y + 0.02, b.z);
      dummy.rotation.set(rx, b.ph, rz);
      dummy.scale.set(b.s, b.s * (1.0 - 0.25 * Math.abs(rx)), b.s);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
    }
    grass.instanceMatrix.needsUpdate = true;
  }
  renderView({ canvas, resource, sim, fx, cameraMode = 'show', cameraState = null, t = null }) {
    if (!canvas || !resource) return false;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW < 2 || cssH < 2) return false;
    // Render offscreen at a bounded internal resolution; each view is
    // composited onto its own 2D canvas so many views can share one context.
    let w = Math.min(RENDER_W, Math.max(2, Math.round(cssW)));
    let h = Math.max(2, Math.round(w * cssH / cssW));
    if (h > RENDER_H) { h = RENDER_H; w = Math.max(2, Math.round(h * cssW / cssH)); }
    if (w < 2) w = 2; if (h < 2) h = 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const now = performance.now();
    const simForCam = sim || { t: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, rotor: 0, health: { tailRotor: 1 } };
    const tt = t ?? (sim ? sim.t : 0);
    const free = cameraState?.free || null;
    const freeSig = free ? `${free.azimuth}|${free.elevation}|${free.radius}|${free.target?.join(',') || ''}|${free.fov}` : '';
    const prev = this._viewCache.get(canvas);
    if (prev && prev.resource === resource && prev.sim === sim && prev.simT === (sim ? sim.t : null) &&
        prev.fx === fx && prev.fxT === (fx ? fx.time : null) && prev.cameraMode === cameraMode &&
        prev.freeSig === freeSig && prev.tt === tt && prev.cssW === cssW && prev.cssH === cssH &&
        prev.w === w && prev.h === h) {
      return true;
    }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (this.contextLost) return false;
    const entry = this.getEntry(resource);
    const renderer = this.renderer;
    // Always render into the same fixed back buffer; the matching central
    // crop is composited into this view's 2D canvas. This avoids reallocating
    // the WebGL drawing buffer whenever views of different aspect are drawn.
    const camera = this._camera(entry, resource, simForCam, cameraMode, cameraState, RENDER_ASPECT, tt);
    this._updateModel(entry, sim, tt);
    this._updateFx(entry, simForCam, fx, tt, camera, h);
    this._updateGrass(entry, simForCam, tt);
    // Keep the sky dome centered on the camera.
    entry.sky.position.copy(camera.position);
    // Keep the sun shadow box centered roughly over the action.
    renderer.render(entry.scene, camera);
    const srcAspect = RENDER_ASPECT, dstAspect = cssW / cssH;
    let sx = 0, sy = 0, sw = RENDER_W, sh = RENDER_H;
    if (dstAspect > srcAspect) { sh = sw / dstAspect; sy = (RENDER_H - sh) / 2; }
    else if (dstAspect < srcAspect) { sw = sh * dstAspect; sx = (RENDER_W - sw) / 2; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(renderer.domElement, sx, sy, sw, sh, 0, 0, w, h);
    entry.lastCameraSpec = { cameraMode, cameraState, aspect: dstAspect, t: tt };
    this._viewCache.set(canvas, {
      resource, sim, simT: sim ? sim.t : null, fx, fxT: fx ? fx.time : null, cameraMode, freeSig, tt, cssW, cssH, w, h,
    });
    return true;
  }
  pick({ resource, sim, cameraMode = 'show', cameraState = null, aspect = 16 / 9, nx = 0, ny = 0, t = null }) {
    if (!resource) return null;
    const entry = this.getEntry(resource);
    const simForCam = sim || { t: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, rotor: 0, health: { tailRotor: 1 } };
    const camera = this._camera(entry, resource, simForCam, cameraMode, cameraState, RENDER_ASPECT, t ?? simForCam.t);
    camera.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    // Map target-canvas NDC into the central crop of the fixed 16:9 buffer.
    let pnx = nx, pny = ny;
    const dstAspect = aspect || RENDER_ASPECT;
    if (dstAspect > RENDER_ASPECT) pny = ny * (RENDER_ASPECT / dstAspect);
    else if (dstAspect < RENDER_ASPECT) pnx = nx * (dstAspect / RENDER_ASPECT);
    ray.setFromCamera(new THREE.Vector2(pnx, pny), camera);
    // Test aircraft parts first
    const hits = ray.intersectObjects(entry.heli ? entry.heli.meshes : [], false);
    const visibleHits = hits.filter((h) => h.object.visible);
    if (visibleHits.length) {
      const hit = visibleHits[0];
      const dmgKey = hit.object.userData.damageKey;
      const health = sim && sim.health ? (dmgKey === 'body' ? (sim.health.body ?? 1) : (sim.health[dmgKey] ?? 1)) : 1;
      const pct = Math.round(clamp(health, 0, 1) * 100);
      return {
        type: 'part', part: hit.object.userData.partName, partKey: hit.object.userData.partKey, damageKey: dmgKey,
        damaged: !!(sim && (sim.crashed || health < 0.88)), healthPct: pct,
        statusText: sim && sim.crashed ? `损毁（结构完整度 ${pct}%）` : health < 0.88 ? `受损（完整度 ${pct}%）` : '完好',
        point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      };
    }
    // Ground pick (used by rehearsal to set a target heading)
    if (entry.ground) {
      const gh = ray.intersectObject(entry.ground, false);
      if (gh.length) return { type: 'ground', point: { x: gh[0].point.x, y: gh[0].point.y, z: gh[0].point.z } };
    }
    return null;
  }
  getDebugState(resource) {
    const entry = this.entries.get(resource);
    return entry ? { loaded: true, meshes: entry.heli ? entry.heli.meshes.length : 0, fx: entry._fxCount || 0, debris: entry._debrisCount || 0 } : { loaded: false };
  }
}

let sharedDevice = null;
export function getSceneDevice() {
  if (!sharedDevice) sharedDevice = new SceneDevice();
  return sharedDevice;
}
