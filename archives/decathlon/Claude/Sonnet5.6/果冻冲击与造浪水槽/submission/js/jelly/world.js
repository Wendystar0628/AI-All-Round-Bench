// Scene 1: heavy balls hitting jellies on a stone tray.
import { SoftBodies } from './softbody.js';
import { mulberry32 } from './mesh.js';
import { resolveBallSoft, SoftContacts } from './contacts.js';

export const STAGE = { half: [0.74, 0.5], rim: 0.036 };
export const DT = 1 / 960;
const GRAVITY = -9.81;

export const BALL_TYPES = {
  steel: { radius: 0.052, mass: 3.0, restitution: 0.32, friction: 0.45, material: 0, label: '钢球' },
  stone: { radius: 0.066, mass: 3.6, restitution: 0.18, friction: 0.7, material: 1, label: '花岗岩球' },
  brass: { radius: 0.042, mass: 1.8, restitution: 0.3, friction: 0.45, material: 2, label: '黄铜球' },
  iron: { radius: 0.074, mass: 7.0, restitution: 0.14, friction: 0.55, material: 3, label: '铸铁球' },
};

// Base materials of the three jellies; the UI scales stiffness and toughness.
export const JELLIES = [
  {
    key: 'berry', label: '覆盆子方冻', shape: 'box', size: [0.25, 0.17, 0.25], cells: [16, 11, 16],
    position: [0, 0, 0], yaw: 0, seed: 11,
    material: { mu: 4200, lambda: 120000, density: 1040, damping: 0.0011, fractureStrain: 1.75 },
    color: [0.80, 0.045, 0.13],
  },
  {
    key: 'mango', label: '芒果布丁', shape: 'pudding', radiusBottom: 0.132, radiusTop: 0.092, height: 0.15, dome: 0.016,
    rings: 7, layers: 9, position: [-0.40, 0, 0.055], yaw: 0.3, seed: 23,
    material: { mu: 2700, lambda: 90000, density: 1030, damping: 0.0012, fractureStrain: 2.5 },
    color: [0.98, 0.50, 0.03],
  },
  {
    key: 'lime', label: '青柠冻柱', shape: 'cylinder', radius: 0.084, height: 0.205, rings: 5, layers: 13,
    position: [0.40, 0, -0.045], yaw: 0, seed: 37,
    material: { mu: 7600, lambda: 190000, density: 1050, damping: 0.001, fractureStrain: 2.3 },
    color: [0.24, 0.72, 0.10],
  },
];

export class JellyWorld {
  constructor(kernel, params = {}) {
    this.params = { softness: 1, toughness: 1, ...params };
    const specs = JELLIES.map((j) => ({ ...j, material: { ...j.material } }));
    this.soft = new SoftBodies(specs, kernel, 7);
    this.contacts = new SoftContacts(this.soft);
    this.balls = [];
    this.events = [];
    this.stepCount = 0;
    this.time = 0;
    this.activeUntil = [0, 0, 0];
    this.rand = mulberry32(99);
    this.applyParams(this.params);
  }

  // Let the bodies sag under their own weight before anything happens, so the
  // opening frame is perfectly still.
  settle(steps = 520) {
    const soft = this.soft;
    for (let i = 0; i < steps; i++) {
      soft.predict(DT, GRAVITY);
      soft.solveElements(DT, i & 1);
      soft.solveGround(0, STAGE.half);
      soft.updateVelocities(DT);
      const damp = i < steps * 0.8 ? 0.985 : 0.95;
      const v = soft.v;
      for (let k = 0; k < soft.nv * 4; k++) v[k] *= damp;
    }
    soft.freeze();
    soft.updateBounds();
  }

  snapshot() {
    return this.soft.x.slice(0, this.soft.nv * 4);
  }

  restore(state) {
    this.soft.x.set(state);
    this.soft.freeze();
    this.soft.updateBounds();
  }

  // softness > 1 makes the gel softer, toughness > 1 makes it harder to break
  applyParams(params) {
    Object.assign(this.params, params);
    const { softness, toughness } = this.params;
    this.soft.bodies.forEach((b, i) => {
      const base = JELLIES[i].material;
      const k = 1 / Math.max(0.1, softness);
      b.material.mu = base.mu * k;
      b.material.lambda = base.lambda * Math.pow(k, 0.6);
      b.material.fractureStrain = base.fractureStrain * toughness;
      b.material.damping = base.damping * (softness < 1 ? 0.85 : 1);
    });
    this.soft.updateMaterials();
  }

  addBall({ type = 'steel', position, velocity = [0, 0, 0], mass, radius }) {
    const t = BALL_TYPES[type];
    if (this.balls.length >= 10) this.balls.shift();
    const q = [this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5];
    const n = Math.hypot(...q);
    const ball = {
      type, radius: radius ?? t.radius, mass: mass ?? t.mass, restitution: t.restitution, friction: t.friction, material: t.material,
      x: position[0], y: position[1], z: position[2],
      px: position[0], py: position[1], pz: position[2],
      vx: velocity[0], vy: velocity[1], vz: velocity[2],
      wx: 0, wy: 0, wz: 0,
      q: q.map((v) => v / n),
      touchTime: -1, jellyContact: false, groundContact: false,
      pre: [0, 0, 0],
    };
    this.balls.push(ball);
    return ball;
  }

  emit(type, data) {
    if (this.events.length < 64) this.events.push({ type, time: this.time, ...data });
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  step() {
    const dt = DT;
    const soft = this.soft;
    this.time += dt;
    this.stepCount++;

    soft.predict(dt, GRAVITY);
    for (const b of this.balls) {
      b.vy += GRAVITY * dt;
      b.pre[0] = b.vx; b.pre[1] = b.vy; b.pre[2] = b.vz;
      b.px = b.x; b.py = b.y; b.pz = b.z;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.groundContact = false;
      b.wasContact = b.jellyContact;
      b.jellyContact = false;
    }

    soft.solveElements(dt, this.stepCount & 1);

    for (const b of this.balls) {
      const hit = resolveBallSoft(soft, b, dt);
      if (hit >= 0) {
        b.jellyContact = true;
        if (this.time - b.touchTime > 0.09) {
          const speed = Math.hypot(b.pre[0], b.pre[1], b.pre[2]);
          if (speed > 0.35) this.emit('impact', { speed, mass: b.mass, jelly: hit, x: b.x });
        }
        b.touchTime = this.time;
        b.lastJelly = hit;
        this.activeUntil[hit] = this.time + 0.45;
      }
    }

    if (this.stepCount % 12 === 1) this.contacts.broadPhase();
    this.contacts.solve(dt);

    soft.solveGround(0, STAGE.half);
    this._ballStage();
    this._ballBall();

    soft.updateVelocities(dt);
    this._ballVelocities(dt);

    // only bodies that were hit recently (or are still flying about) can tear
    const active = this.activeUntil.map((t) => (t > this.time ? 1 : 0));
    if (this.stepCount % 4 === 0 && active.some((v) => v)) {
      const faces = soft.findBreakingFaces(DT * 4, active);
      if (faces.length) {
        // a running crack keeps its body active
        for (const f of faces) { const bi = soft.tbody[soft.fA[f]]; this.activeUntil[bi] = Math.max(this.activeUntil[bi], this.time + 0.25); }
        const before = soft.componentCount;
        soft.applyFracture(faces);
        this.contacts.invalidate();
        this.emit('crack', { count: faces.length, pieces: soft.componentCount - before });
      }
    }
    if (this.stepCount % 4 === 2) soft.updateBounds();
  }

  _ballStage() {
    const [hx, hz] = STAGE.half;
    for (const b of this.balls) {
      const r = b.radius;
      if (b.y - r < 0 && Math.abs(b.x) < hx + 0.03 && Math.abs(b.z) < hz + 0.03) {
        b.y = r;
        b.groundContact = true;
      }
      if (b.y - r < STAGE.rim && b.y > -0.02) {
        if (b.x > hx - r) { b.x = hx - r; b.wallX = -1; } else if (b.x < -hx + r) { b.x = -hx + r; b.wallX = 1; }
        if (b.z > hz - r) { b.z = hz - r; b.wallZ = -1; } else if (b.z < -hz + r) { b.z = -hz + r; b.wallZ = 1; }
      }
    }
  }

  _ballBall() {
    const list = this.balls;
    this._pairs = this._pairs || [];
    this._pairs.length = 0;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const rr = a.radius + b.radius;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-12) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const wa = 1 / a.mass, wb = 1 / b.mass;
        const s = (rr - d) / (wa + wb);
        a.x -= nx * s * wa; a.y -= ny * s * wa; a.z -= nz * s * wa;
        b.x += nx * s * wb; b.y += ny * s * wb; b.z += nz * s * wb;
        this._pairs.push([a, b, nx, ny, nz]);
      }
    }
  }

  _ballVelocities(dt) {
    const inv = 1 / dt;
    for (const b of this.balls) {
      b.vx = (b.x - b.px) * inv; b.vy = (b.y - b.py) * inv; b.vz = (b.z - b.pz) * inv;
    }
    // restitution between balls
    for (const [a, b, nx, ny, nz] of this._pairs) {
      const before = (b.pre[0] - a.pre[0]) * nx + (b.pre[1] - a.pre[1]) * ny + (b.pre[2] - a.pre[2]) * nz;
      if (before > -0.12) continue;
      const after = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
      const target = -0.6 * before;
      const wa = 1 / a.mass, wb = 1 / b.mass;
      const imp = (target - after) / (wa + wb);
      a.vx -= nx * imp * wa; a.vy -= ny * imp * wa; a.vz -= nz * imp * wa;
      b.vx += nx * imp * wb; b.vy += ny * imp * wb; b.vz += nz * imp * wb;
      if (before < -0.3 && this.time - (a.clackTime || -1) > 0.08) {
        a.clackTime = this.time;
        this.emit('clack', { speed: -before, x: a.x });
      }
    }
    for (const b of this.balls) {
      const r = b.radius;
      if (b.groundContact) {
        const vn = b.pre[1];
        let dvn = Math.max(0, b.vy - vn);
        if (vn < -0.3) {
          b.vy = -vn * b.restitution;
          dvn = b.vy - vn;
          if (vn < -0.55) this.emit('thud', { speed: -vn, mass: b.mass, x: b.x });
        }
        // Coulomb friction at the contact point drives rolling
        const ux = b.vx + b.wz * r;
        const uz = b.vz - b.wx * r;
        const u = Math.hypot(ux, uz);
        if (u > 1e-6) {
          const j = Math.min(u / 3.5, b.friction * dvn + 0.0009);
          const tx = ux / u, tz = uz / u;
          b.vx -= tx * j; b.vz -= tz * j;
          const k = j / (0.4 * r);
          b.wz -= tx * k; b.wx += tz * k;
        }
        const roll = 1 - 0.55 * dt;
        b.vx *= roll; b.vz *= roll; b.wx *= roll; b.wz *= roll; b.wy *= 1 - 2 * dt;
        const sp = Math.hypot(b.vx, b.vz);
        if (sp < 0.05) { const k = Math.max(0, sp - 0.06 * dt) / (sp || 1); b.vx *= k; b.vz *= k; b.wx *= k; b.wz *= k; }
      }
      if (b.wallX) {
        if (b.pre[0] * b.wallX < -0.15) { b.vx = -b.pre[0] * 0.55; this.emit('clack', { speed: Math.abs(b.pre[0]), x: b.x }); }
        b.wallX = 0;
      }
      if (b.wallZ) {
        if (b.pre[2] * b.wallZ < -0.15) { b.vz = -b.pre[2] * 0.55; this.emit('clack', { speed: Math.abs(b.pre[2]), x: b.x }); }
        b.wallZ = 0;
      }
      if (b.wasContact && !b.jellyContact && b.vy > 0.45 && this.time - (b.bounceTime || -1) > 0.25) {
        b.bounceTime = this.time;
        this.emit('bounce', { speed: b.vy, jelly: b.lastJelly, x: b.x });
      }
      // integrate orientation
      const [qx, qy, qz, qw] = b.q;
      const hx = 0.5 * dt * b.wx, hy = 0.5 * dt * b.wy, hz = 0.5 * dt * b.wz;
      const nx = qx + hx * qw + hy * qz - hz * qy;
      const ny = qy + hy * qw + hz * qx - hx * qz;
      const nz = qz + hz * qw + hx * qy - hy * qx;
      const nw = qw - hx * qx - hy * qy - hz * qz;
      const l = Math.hypot(nx, ny, nz, nw);
      b.q[0] = nx / l; b.q[1] = ny / l; b.q[2] = nz / l; b.q[3] = nw / l;
    }
    // balls that left the tray for good
    for (let i = this.balls.length - 1; i >= 0; i--) if (this.balls[i].y < -1.5) this.balls.splice(i, 1);
  }
}
