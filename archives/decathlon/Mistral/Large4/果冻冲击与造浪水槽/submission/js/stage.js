// ============================================================================
// 场景一：重球冲击果冻（舞台 + 多块不同软硬/形状的果冻 + 金属重球）
// ============================================================================
import * as THREE from '../lib/three.module.js';
import { JellyBody } from './jelly.js';
import { addLights } from './common.js';

export class StageScene {
  constructor(hooks) {
    this.hooks = hooks;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e14);
    this.lights = addLights(this.scene);
    this.lights.key.shadow.camera.left = -3.5; this.lights.key.shadow.camera.right = 3.5;
    this.lights.key.shadow.camera.top = 3.5; this.lights.key.shadow.camera.bottom = -3.5;
    this.floorY = 0;
    this.params = { soft: 0.5, tough: 0.5, mass: 0.5, height: 0.5 };
    this.balls = [];
    this.pending = []; // 延时落球 {t, spec}
    this.time = 0;
    this._buildStage();
    this._buildJellies();
    this._buildBallPool();
  }

  _buildStage() {
    const tex = this._gridTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0x9aa4b8, roughness: 0.5, metalness: 0.4 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.24, 3.8), mat);
    table.position.y = -0.12;
    table.receiveShadow = true;
    this.scene.add(table);
    // 背景墙
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 8),
      new THREE.MeshStandardMaterial({ color: 0x11161f, roughness: 0.95 })
    );
    wall.position.set(0, 3.4, -3.4);
    this.scene.add(wall);
    this.table = table;
  }

  _gridTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#2a3140'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(140,170,220,0.25)'; g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 3);
    return t;
  }

  _jellySpecs() {
    return [
      { w: 0.56, h: 0.42, d: 0.56, cx: -0.62, cy: 0, cz: 0.05, res: 6, color: 0x59e08c, base: 1.0, name: '绿果冻' },
      { w: 0.46, h: 0.30, d: 0.46, cx: 0.55, cy: 0, cz: -0.28, res: 6, color: 0xff7ab0, base: 0.6, name: '粉果冻' },
      { w: 0.72, h: 0.20, d: 0.72, cx: 0.15, cy: 0, cz: 0.52, res: 7, color: 0xffb14d, base: 1.5, name: '橙果冻' },
    ];
  }

  _buildJellies() {
    if (this.jellies) for (const j of this.jellies) this._removeJellyMeshes(j);
    this.jellies = this._jellySpecs().map(s => {
      const j = new JellyBody({ ...s, soft: this._effSoft(s.base), tough: this._effTough(s.base) });
      j.initComponents();
      j.spec = s;
      this._syncJellyMeshes(j);
      return j;
    });
  }

  _effSoft(base) { return Math.min(1, Math.max(0.05, this.params.soft * (1.6 - base * 0.6))); }
  _effTough(base) { return Math.min(1, Math.max(0.05, this.params.tough * 0.7 + base * 0.3 - 0.15)); }

  _jellyMaterial(color) {
    return new THREE.MeshPhysicalMaterial({
      color, transparent: true, opacity: 0.88, roughness: 0.12, metalness: 0,
      side: THREE.FrontSide, depthWrite: true,
      clearcoat: 1, clearcoatRoughness: 0.15, specularIntensity: 1.2,
      envMapIntensity: 1.5, ior: 1.35, transmission: 0.3,
      emissive: new THREE.Color(color).multiplyScalar(0.18),
      attenuationColor: new THREE.Color(color), attenuationDistance: 0.9, thickness: 0.6
    });
  }

  _syncJellyMeshes(j) {
    if (j.meshes) for (const m of j.meshes) this.scene.remove(m);
    j.meshes = [];
    for (const comp of j.components) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(j.n * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (const f of comp.faces) idx.push(f[0], f[1], f[2]);
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this._jellyMaterial(j.color));
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.comp = comp;
      this.scene.add(mesh);
      j.meshes.push(mesh);
    }
  }

  _removeJellyMeshes(j) {
    if (j.meshes) for (const m of j.meshes) { this.scene.remove(m); m.geometry.dispose(); }
  }

  _buildBallPool() {
    this.ballMeshes = [];
    const mk = (color, rough) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 24),
        new THREE.MeshStandardMaterial({ color, metalness: 0.95, roughness: rough })
      );
      m.castShadow = true;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.ballMeshes.push(mk(0xb8c4d4, 0.22)); // 钢球
    this.ballMeshes.push(mk(0x6a6f78, 0.5));  // 石球
    for (let i = 0; i < 4; i++) this.ballMeshes.push(mk(0xb8c4d4, 0.22));
  }

  _spawnBall(spec) {
    const mesh = this.ballMeshes[this.balls.length % this.ballMeshes.length];
    const b = {
      x: spec.x, y: spec.y, z: spec.z,
      vx: spec.vx || 0, vy: spec.vy || 0, vz: spec.vz || 0,
      r: spec.r, m: spec.m, invMass: 1 / spec.m, mesh
    };
    mesh.scale.setScalar(b.r);
    mesh.visible = true;
    this.balls.push(b);
    return b;
  }

  ballMass() { return 6 + this.params.mass * 54; }   // 6..60 kg
  dropHeight(jelly) { return jelly.spec.h + 0.45 + this.params.height * 1.6; }

  impactCenter() {
    const j = this.jellies[0];
    this._spawnBall({
      x: j.opts.cx, y: this.dropHeight(j), z: j.opts.cz,
      r: 0.16, m: this.ballMass()
    });
  }
  impactOffset() {
    const j = this.jellies[1];
    this._spawnBall({
      x: j.opts.cx + j.opts.w * 0.32, y: this.dropHeight(j) * 0.85, z: j.opts.cz + j.opts.d * 0.18,
      vx: -1.5, vz: 0.6, r: 0.14, m: this.ballMass() * 0.8
    });
  }
  impactMulti() {
    const j = this.jellies[0];
    const m0 = this.ballMass();
    this.pending.push({ t: 0.0, spec: { x: j.opts.cx - 0.06, y: this.dropHeight(j), z: j.opts.cz, r: 0.12, m: m0 * 0.6 } });
    this.pending.push({ t: 1.0, spec: { x: j.opts.cx + 0.08, y: this.dropHeight(j) * 1.05, z: j.opts.cz - 0.05, r: 0.14, m: m0 * 0.9 } });
    this.pending.push({ t: 2.0, spec: { x: j.opts.cx, y: this.dropHeight(j) * 1.1, z: j.opts.cz + 0.04, r: 0.17, m: m0 * 1.6 } });
  }
  dropBall() { this.impactCenter(); }

  setSoft(v) { this.params.soft = v; for (const j of this.jellies) { j.soft = this._effSoft(j.spec.base); } }
  setTough(v) { this.params.tough = v; for (const j of this.jellies) { j.tough = this._effTough(j.spec.base); } }
  setMass(v) { this.params.mass = v; }
  setHeight(v) { this.params.height = v; }

  reset() {
    this.time = 0;
    this.balls = [];
    this.pending = [];
    for (const m of this.ballMeshes) m.visible = false;
    this._buildJellies();
  }

  async step(dt) {
    const events = [];
    // 延时落球
    for (const p of this.pending) p.t -= dt;
    const due = this.pending.filter(p => p.t <= 0);
    this.pending = this.pending.filter(p => p.t > 0);
    for (const p of due) this._spawnBall(p.spec);
    const world = { floorY: this.floorY, balls: this.balls, events };
    for (const j of this.jellies) j.step(dt, world);
    // 果冻之间碰撞
    for (let i = 0; i < this.jellies.length; i++)
      for (let k = i + 1; k < this.jellies.length; k++)
        this.jellies[i].collideWith(this.jellies[k]);
    // 球积分与碰撞
    const g = -9.8;
    for (const b of this.balls) {
      b.vy += g * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y - b.r < this.floorY) {
        b.y = this.floorY + b.r;
        if (b.vy < 0) { events.push({ type: 'thud', strength: Math.min(1, -b.vy / 9), x: b.x, y: b.y, z: b.z }); b.vy = -b.vy * 0.35; }
        b.vx *= 0.9; b.vz *= 0.9;
        if (Math.abs(b.vy) < 0.4 && Math.abs(b.vx) < 0.2) { b.vy = 0; }
      }
    }
    for (let i = 0; i < this.balls.length; i++) for (let k = i + 1; k < this.balls.length; k++) {
      const a = this.balls[i], b = this.balls[k];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const rr = a.r + b.r, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr && d2 > 1e-12) {
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const overlap = rr - d;
        a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5; a.z -= nz * overlap * 0.5;
        b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5; b.z += nz * overlap * 0.5;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (vn < 0) {
          const e = 0.5, imp = -(1 + e) * vn / (a.invMass + b.invMass);
          a.vx -= imp * a.invMass * nx; a.vy -= imp * a.invMass * ny; a.vz -= imp * a.invMass * nz;
          b.vx += imp * b.invMass * nx; b.vy += imp * b.invMass * ny; b.vz += imp * b.invMass * nz;
          events.push({ type: 'clack', strength: Math.min(1, -vn / 6) });
        }
      }
    }
    // 果冻事件（开裂）
    const newComps = [];
    for (const j of this.jellies) {
      for (const e of j.events) events.push(e);
      j.events = [];
      // 检测分量变化 -> 重建网格
      if (j.components && j._meshComps !== j.components.length) {
        j._meshComps = j.components.length;
        this._syncJellyMeshes(j);
        newComps.push(j);
      }
      if (!j.components) j.initComponents();
    }
    this.time += dt;
    // 同步网格
    for (const j of this.jellies) {
      for (const mesh of j.meshes) {
        const pos = mesh.geometry.attributes.position.array;
        for (let i = 0; i < j.n; i++) { pos[i * 3] = j.x[i]; pos[i * 3 + 1] = j.y[i]; pos[i * 3 + 2] = j.z[i]; }
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
    }
    for (const b of this.balls) b.mesh.position.set(b.x, b.y, b.z);
    // 事件去重：每帧同类事件只留最强的
    const out = [];
    let bestThud = null, bestClack = null;
    for (const e of events) {
      if (e.type === 'thud') { if (!bestThud || e.strength > bestThud.strength) bestThud = e; }
      else if (e.type === 'clack') { if (!bestClack || e.strength > bestClack.strength) bestClack = e; }
      else out.push(e);
    }
    if (bestThud) out.push(bestThud);
    if (bestClack) out.push(bestClack);
    return out;
  }

  render(renderer, camera) {
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.scene.background, 1);
    renderer.clear();
    renderer.render(this.scene, camera);
  }
}
