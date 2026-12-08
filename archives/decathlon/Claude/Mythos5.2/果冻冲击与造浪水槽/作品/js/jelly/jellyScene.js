// 场景一：重球冲击果冻
import * as THREE from 'three';
import { SoftWorld } from './softbody.js';
import { buildStage, buildPedestal, makeBallMaterials } from '../stage.js';

const SUB_DT = 1 / 900;          // 软体子步
const STEEL = 7850, STONE = 2650;

export const JELLY_DEFS = [
  {
    key: 'A', name: '草莓软冻', color: '#ff3f62', E: 2600, toughness: 1.1, nu: 0.46, damping: 2.2, density: 1040,
    nx: 10, ny: 6, nz: 10, pos: [-0.52, 0, 0.08],
    shape: (u, v, w) => { const U = 2 * u - 1, W = 2 * w - 1; const r = 0.155 - 0.04 * v; return [U * Math.sqrt(1 - W * W / 2) * r, v * 0.17, W * Math.sqrt(1 - U * U / 2) * r]; },
  },
  {
    key: 'B', name: '芒果果冻', color: '#ffae1f', E: 7000, toughness: 1.15, nu: 0.47, damping: 1.6, density: 1050,
    nx: 10, ny: 7, nz: 10, pos: [0.0, 0, -0.02],
    shape: (u, v, w) => { const U = 2 * u - 1, W = 2 * w - 1; const s = 1 - 0.07 * Math.pow(v, 3) * (U * U + W * W) * 0.5; return [U * 0.15 * s, v * 0.2, W * 0.15 * s]; },
  },
  {
    key: 'C', name: '青柠高冻', color: '#7fdc4f', E: 15000, toughness: 1.12, nu: 0.47, damping: 1.4, density: 1060,
    nx: 5, ny: 10, nz: 5, pos: [0.48, 0, -0.06],
    shape: (u, v, w) => { const U = 2 * u - 1, W = 2 * w - 1; const r = 0.082; return [U * Math.sqrt(1 - W * W / 2) * r, v * 0.29, W * Math.sqrt(1 - U * U / 2) * r]; },
  },
];

export class JellyScene {
  constructor(app) {
    this.app = app;
    this.scene = new THREE.Scene();
    this.stage = buildStage(this.scene, app.renderer, { floorY: -0.82, shadowExtent: 1.3 });
    this.stage.key.position.set(1.2, 3.0, 1.7);
    this.scene.add(buildPedestal(2.2, 1.46, 0, -0.82, { rim: 0.032 }));
    this.ballMats = makeBallMaterials();
    this.ballGeo = new THREE.SphereGeometry(1, 64, 40);
    this.params = { softness: 1.0, toughness: 1.0, mass: 4.0, height: 0.45, kind: 'steel', target: 1 };
    this.home = { pos: new THREE.Vector3(0.05, 0.62, 1.55), target: new THREE.Vector3(0, 0.08, 0) };
    this.pending = [];
    this.reset();
  }

  reset(overrides = {}) {
    if (this.world) for (const b of this.world.balls) this.scene.remove(b.mesh);
    if (this.meshes) for (const m of this.meshes) this.scene.remove(m);
    const W = new SoftWorld({ nodeCap: 16000 });
    W.table = { y: 0, hx: 1.1 - 0.018, hz: 0.73 - 0.018, mu: 0.6 };
    W.contactR = 0.016;
    this.world = W;
    this.defs = JELLY_DEFS.map((d) => Object.assign({}, d, overrides[d.key] || {}));
    for (const d of this.defs) {
      W.addBody({ nx: d.nx, ny: d.ny, nz: d.nz, shape: d.shape, offset: d.pos, density: d.density, E: d.E, nu: d.nu, toughness: d.toughness, damping: d.damping });
    }
    this.applyMaterial();
    W.updateBBoxes();
    this._buildMeshes();
    this.pending = [];
    this.time = 0;
    this.events = [];
  }

  applyMaterial() {
    const p = this.params;
    this.defs.forEach((d, i) => {
      // softness>1 更软
      this.world.setMaterial(i, d.E / p.softness, d.toughness * p.toughness, d.nu);
    });
  }

  _buildMeshes() {
    const W = this.world;
    this.posAttr = new THREE.BufferAttribute(new Float32Array(W.NCAP * 3), 3);
    this.nrmAttr = new THREE.BufferAttribute(new Float32Array(W.NCAP * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage); this.nrmAttr.setUsage(THREE.DynamicDrawUsage);
    this.meshes = [];
    this.defs.forEach((d, i) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', this.posAttr);
      geo.setAttribute('normal', this.nrmAttr);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
      const col = new THREE.Color(d.color);
      const mat = new THREE.MeshPhysicalMaterial({
        color: col, transmission: 0.93, thickness: 0.2, roughness: 0.07, ior: 1.36,
        attenuationColor: col.clone().multiplyScalar(0.9), attenuationDistance: 0.24,
        clearcoat: 0.8, clearcoatRoughness: 0.06, specularIntensity: 1.0, sheen: 0.15, sheenColor: col.clone().lerp(new THREE.Color(1, 1, 1), 0.5),
      });
      const crack = new THREE.MeshPhysicalMaterial({
        // 裂面：同一种果冻的断口，略带雾感和湿润高光，而不是另一种颜色的薄片
        color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.08), transmission: 0.8, thickness: 0.14, roughness: 0.22, ior: 1.36,
        attenuationColor: col.clone().multiplyScalar(0.85), attenuationDistance: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, [mat, crack]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    });
    this._updateIndex();
    this._updateGeometry();
  }

  _updateIndex() {
    const W = this.world;
    W.bodies.forEach((b, i) => {
      const geo = this.meshes[i].geometry;
      const idx = new Uint32Array(b.faces.length + b.crackFaces.length);
      idx.set(b.faces, 0); idx.set(b.crackFaces, b.faces.length);
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.clearGroups();
      geo.addGroup(0, b.faces.length, 0);
      if (b.crackFaces.length) geo.addGroup(b.faces.length, b.crackFaces.length, 1);
    });
    W.dirty = false;
  }

  _updateGeometry() {
    const W = this.world;
    if (W.dirty) this._updateIndex();
    const P = this.posAttr.array, N = this.nrmAttr.array, x = W.x;
    const nn = W.nn;
    for (let i = 0; i < nn * 3; i++) P[i] = x[i];
    N.fill(0, 0, nn * 3);
    for (const b of W.bodies) {
      const t = b.tris;
      for (let k = 0; k < t.length; k += 3) {
        const a = t[k] * 3, bb = t[k + 1] * 3, c = t[k + 2] * 3;
        const e1x = P[bb] - P[a], e1y = P[bb + 1] - P[a + 1], e1z = P[bb + 2] - P[a + 2];
        const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[bb] += nx; N[bb + 1] += ny; N[bb + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
      }
    }
    for (let i = 0; i < nn; i++) { const o = i * 3; const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
    this.posAttr.clearUpdateRanges(); this.posAttr.addUpdateRange(0, nn * 3); this.posAttr.needsUpdate = true;
    this.nrmAttr.clearUpdateRanges(); this.nrmAttr.addUpdateRange(0, nn * 3); this.nrmAttr.needsUpdate = true;
    for (const b of W.balls) {
      b.mesh.position.set(b.x[0], b.x[1], b.x[2]);
      b.mesh.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    }
  }

  // ---- 发球 ----
  spawnBall({ pos, vel = [0, 0, 0], mass, kind }) {
    const rho = kind === 'stone' ? STONE : STEEL;
    const r = Math.cbrt(3 * mass / (4 * Math.PI * rho));
    const b = this.world.addBall({ pos, vel, r, m: mass, kind });
    const mesh = new THREE.Mesh(this.ballGeo, this.ballMats[kind]);
    mesh.scale.setScalar(r);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(...pos);
    this.scene.add(mesh);
    b.mesh = mesh;
    // 太多球时移除最早的
    while (this.world.balls.length > 9) {
      const old = this.world.balls.shift();
      this.scene.remove(old.mesh);
    }
    return b;
  }

  jellyTop(i) {
    const b = this.world.bodies[i];
    return b.bbox ? b.bbox[4] : 0.2;
  }

  jellyCenter(i) {
    const bb = this.world.bodies[i].bbox;
    return [(bb[0] + bb[3]) / 2, bb[4], (bb[2] + bb[5]) / 2, (bb[3] - bb[0]) / 2];
  }

  trigger(kind, opt = {}) {
    const p = Object.assign({}, this.params, opt);
    const [cx, top, cz, hw] = this.jellyCenter(p.target);
    const rho = p.kind === 'stone' ? STONE : STEEL;
    const r = Math.cbrt(3 * p.mass / (4 * Math.PI * rho));
    const t0 = this.world.time;
    if (kind === 'center') {
      this.spawnBall({ pos: [cx, top + r + p.height, cz], mass: p.mass, kind: p.kind });
    } else if (kind === 'offset') {
      this.spawnBall({ pos: [cx + hw * 0.62 + 0.35, top + r + p.height, cz + hw * 0.25], vel: [-1.35, 0, -0.2], mass: p.mass, kind: p.kind });
    } else if (kind === 'multi') {
      const ms = [0.45, 0.75, 1.0];
      ms.forEach((k, i) => this.pending.push({ t: t0 + i * 0.38, fn: () => this.spawnBall({ pos: [cx + (i - 1) * 0.012, top + r + p.height, cz], mass: p.mass * k, kind: i === 0 ? 'stone' : p.kind }) }));
    }
  }

  // ---- 推进 ----
  advanceTo(simT) {
    const W = this.world;
    let guard = 0;
    while (W.time + SUB_DT * 0.5 < simT && guard++ < 40000) {
      while (this.pending.length && this.pending[0].t <= W.time + 1e-9) { const e = this.pending.shift(); e.fn(); }
      W.updateBBoxes();
      W.step(SUB_DT, 1);
      if (W.events.length) { for (const e of W.events) this.events.push(e); W.events.length = 0; }
    }
    this.time = W.time;
    this.pending.sort((a, b) => a.t - b.t);
  }

  advance(dt) { this.advanceTo(this.world.time + dt); }

  syncVisuals() { this._updateGeometry(); }

  render(renderer, camera) {
    renderer.setRenderTarget(null);
    renderer.render(this.scene, camera);
  }

  drainEvents() { const e = this.events; this.events = []; return e; }

  // 统计：用于界面显示
  stats() {
    const W = this.world;
    return { pieces: W.bodies.map((b) => b.comps), balls: W.balls.length };
  }
}
