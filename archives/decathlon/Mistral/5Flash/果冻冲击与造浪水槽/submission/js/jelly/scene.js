// Scene 1: heavy balls impacting jellies on a stage.
import { M4, V3, makeRNG } from '../engine/math.js';
import { boxMesh, sphereMesh, cylinderMesh, planeMesh } from '../engine/meshes.js';
import { Jelly, sdRoundBox, sdDome, sdCylinder } from './sim.js';

const TABLE_TOP = 0.75;
const TABLE_MIN = [-2.3, -1.4];
const TABLE_MAX = [2.3, 1.4];

export class JellyScene {
  constructor(renderer, audio) {
    this.renderer = renderer;
    this.audio = audio;
    this.events = [];
    this.time = 0;
    this.params = { softness: 0.45, toughness: 0.55, ballMass: 0.5, dropHeight: 0.55 };
    this.targetJelly = 0;
    this.paused = false;
    this.slowmo = false;
    this.rng = makeRNG(20240601);
    this._buildStage();
    this.reset();
  }

  _buildStage() {
    const R = this.renderer;
    this.floorMesh = R.getMesh('floor', () => planeMesh(90, 90, 1, 1));
    this.boxMesh = R.getMesh('box', () => boxMesh(1, 1, 1));
    this.sphereMesh = R.getMesh('sphere', () => sphereMesh(1, 28, 40));
    this.cylMesh = R.getMesh('cyl', () => cylinderMesh(1, 1, 20));
    this.tableTopMesh = R.getMesh('tabletop', () => boxMesh(4.6, 0.12, 2.8, [0, TABLE_TOP - 0.06, 0]));
    this.legMesh = R.getMesh('leg', () => cylinderMesh(0.07, TABLE_TOP - 0.12, 16, [0, (TABLE_TOP - 0.12) / 2, 0]));
    this.identity = M4.create();
  }

  _makeJellies() {
    const defs = [
      {
        name: 'A', origin: [-1.25, TABLE_TOP, 0.1], res: 12, seed: 11,
        sdf: (x, y, z) => sdRoundBox(x, y - 0.32, z, 0.52, 0.32, 0.40, 0.14),
        bounds: { min: [-0.53, 0, -0.41], max: [0.53, 0.65, 0.41] },
        color: [0.92, 0.22, 0.30], softMul: 1.1, toughMul: 0.5, density: 400,
      },
      {
        name: 'B', origin: [0.2, TABLE_TOP, 0.3], res: 12, seed: 22,
        sdf: (x, y, z) => sdDome(x, y, z, 0.52),
        bounds: { min: [-0.53, 0, -0.53], max: [0.53, 0.53, 0.53] },
        color: [0.25, 0.48, 0.92], softMul: 1.0, toughMul: 1.05, density: 400,
      },
      {
        name: 'C', origin: [1.5, TABLE_TOP, -0.25], res: 10, seed: 33,
        sdf: (x, y, z) => sdCylinder(x, y - 0.26, z, 0.32, 0.26),
        bounds: { min: [-0.33, 0, -0.33], max: [0.33, 0.53, 0.33] },
        color: [0.65, 0.85, 0.25], softMul: 0.5, toughMul: 1.8, density: 400,
      },
    ];
    this.jellies = defs.map((d) => {
      const j = new Jelly(d);
      j.setMaterial(this.params);
      j.onFracture = (t, wp) => {
        this.events.push({ type: 'crack', pos: wp, strength: 1 });
      };
      return j;
    });
    // dynamic render meshes (generous capacity for fracture growth)
    this.jellyMeshes = this.jellies.map((j) => this.renderer.createDynamicMesh(
      Math.max(60000, Math.ceil(j.rVertexCount * 4)), Math.max(200000, Math.ceil(j.rIndexCount * 4)), 'jelly-' + j.name));
  }

  reset() {
    this._makeJellies();
    this.balls = [];
    for (let i = 0; i < 10; i++) {
      this.balls.push({
        pos: [0, -10, 0], prevPos: [0, -10, 0], vel: [0, 0, 0],
        radius: 0.15, mass: 2, invMass: 0.5, active: false,
        type: 'metal', restitution: 0.32, contactImpulse: 0, spin: 0,
      });
    }
    this.pendingSpawns = [];
    this.time = 0;
    this.events.length = 0;
  }

  setParams(p) {
    Object.assign(this.params, p);
    for (const j of this.jellies) j.setMaterial(this.params);
  }

  jellyTopY(j) {
    return j.origin[1] + j.bounds.max[1];
  }

  _spawnBall(opts) {
    const ball = this.balls.find((b) => !b.active) || this.balls[0];
    const factor = 0.25 + this.params.ballMass * 1.35;
    ball.active = true;
    ball.type = opts.type || 'metal';
    ball.radius = opts.radius ?? (ball.type === 'stone' ? 0.19 : 0.15);
    // realistic densities: steel ~7800, stone ~2500 kg/m^3
    const density = ball.type === 'stone' ? 2500 : 7800;
    const baseMass = density * (4 / 3) * Math.PI * Math.pow(ball.radius, 3);
    ball.mass = (opts.mass ?? baseMass * factor * (opts.massMul ?? 1));
    ball.invMass = 1 / ball.mass;
    ball.restitution = ball.type === 'stone' ? 0.22 : 0.38;
    ball.pos = opts.pos.slice();
    ball.prevPos = opts.pos.slice();
    ball.vel = (opts.vel || [0, 0, 0]).slice();
    ball.contactImpulse = 0;
    ball.spin = 0;
    for (const j of this.jellies) j.wake();
    return ball;
  }

  triggerCenter(jellyIdx = this.targetJelly) {
    const j = this.jellies[jellyIdx];
    const h = 0.4 + this.params.dropHeight * 2.2;
    const top = this.jellyTopY(j);
    const cx = j.origin[0], cz = j.origin[2];
    this._spawnBall({
      pos: [cx, top + h + 0.15, cz],
      vel: [0, -0.5, 0],
      type: this.rng() > 0.5 ? 'metal' : 'stone',
    });
    this.events.push({ type: 'whoosh', strength: 0.4 });
  }

  triggerOffset(jellyIdx = this.targetJelly) {
    const j = this.jellies[jellyIdx];
    const h = 0.35 + this.params.dropHeight * 1.8;
    const top = this.jellyTopY(j);
    const side = this.rng() > 0.5 ? 1 : -1;
    const ox = j.origin[0] + side * (j.bounds.max[0] * 0.75);
    const oz = j.origin[2] + (this.rng() - 0.5) * j.bounds.max[2];
    this._spawnBall({
      pos: [ox + side * 0.55, top + h + 0.1, oz + 0.25],
      vel: [-side * 1.6, -0.8, -0.5],
      type: 'metal',
    });
    this.events.push({ type: 'whoosh', strength: 0.4 });
  }

  triggerMulti(jellyIdx = this.targetJelly) {
    const j = this.jellies[jellyIdx];
    const top = this.jellyTopY(j);
    const cx = j.origin[0], cz = j.origin[2];
    const heights = [1.5, 1.9, 2.3];
    for (let i = 0; i < 3; i++) {
      this.pendingSpawns.push({
        t: this.time + i * 0.62,
        opts: {
          pos: [cx + (i - 1) * 0.12, top + heights[i] * (0.5 + this.params.dropHeight), cz + (i % 2) * 0.1],
          vel: [0, -0.5, 0],
          massMul: 1 + i * 0.5,
          type: i === 2 ? 'stone' : 'metal',
          radius: i === 2 ? 0.19 : 0.15,
        },
      });
    }
  }

  step(dt) {
    this.time += dt;
    // pending spawns
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      if (this.time >= this.pendingSpawns[i].t) {
        this._spawnBall(this.pendingSpawns[i].opts);
        this.pendingSpawns.splice(i, 1);
      }
    }
    const g = -9.81;
    // integrate balls
    for (const b of this.balls) {
      if (!b.active) continue;
      b.prevPos[0] = b.pos[0]; b.prevPos[1] = b.pos[1]; b.prevPos[2] = b.pos[2];
      b.vel[1] += g * dt;
      b.pos[0] += b.vel[0] * dt; b.pos[1] += b.vel[1] * dt; b.pos[2] += b.vel[2] * dt;
      b.contactImpulse = 0;
      b.hitTable = false;
    }
    // jelly simulation with ball colliders
    const colliders = {
      tableY: TABLE_TOP, tableMin: TABLE_MIN, tableMax: TABLE_MAX,
      floorY: 0.0,
      bounds: { min: [-6, 0, -6], max: [6, 6, 6] },
      balls: this.balls,
    };
    for (const j of this.jellies) j.step(dt, colliders);
    // ball post-step: velocity from positions, collisions
    for (const b of this.balls) {
      if (!b.active) continue;
      b.vel[0] = (b.pos[0] - b.prevPos[0]) / dt;
      b.vel[1] = (b.pos[1] - b.prevPos[1]) / dt;
      b.vel[2] = (b.pos[2] - b.prevPos[2]) / dt;
      if (b.contactImpulse > 0.0005) {
        this.events.push({ type: 'impact', strength: Math.min(1, b.contactImpulse * 40), pos: b.pos.slice() });
      }
      // table / floor
      const onTable = b.pos[0] > TABLE_MIN[0] && b.pos[0] < TABLE_MAX[0] && b.pos[2] > TABLE_MIN[1] && b.pos[2] < TABLE_MAX[1];
      const groundY = onTable ? TABLE_TOP : 0.0;
      if (b.pos[1] - b.radius < groundY) {
        b.pos[1] = groundY + b.radius;
        if (b.vel[1] < 0) {
          const impactV = -b.vel[1];
          b.vel[1] = -b.vel[1] * b.restitution;
          if (impactV > 0.8) this.events.push({ type: 'bounce', strength: Math.min(1, impactV / 6), pos: b.pos.slice() });
        }
        b.vel[0] *= 0.92; b.vel[2] *= 0.92;
        b.hitTable = true;
      }
      // walls of the world
      if (b.pos[0] < -7) { b.pos[0] = -7; b.vel[0] = Math.abs(b.vel[0]) * 0.4; }
      if (b.pos[0] > 7) { b.pos[0] = 7; b.vel[0] = -Math.abs(b.vel[0]) * 0.4; }
      if (b.pos[2] < -7) { b.pos[2] = -7; b.vel[2] = Math.abs(b.vel[2]) * 0.4; }
      if (b.pos[2] > 7) { b.pos[2] = 7; b.vel[2] = -Math.abs(b.vel[2]) * 0.4; }
      if (b.pos[1] < -3) { b.active = false; b.pos[1] = -10; }
    }
    // ball-ball collisions
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (!a.active) continue;
      for (let k = i + 1; k < this.balls.length; k++) {
        const b = this.balls[k];
        if (!b.active) continue;
        const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const rsum = a.radius + b.radius;
        if (d2 < rsum * rsum && d2 > 1e-9) {
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d, nz = dz / d;
          const pen = rsum - d;
          const wa = a.invMass, wb = b.invMass;
          const wsum = wa + wb;
          a.pos[0] -= nx * pen * (wa / wsum); a.pos[1] -= ny * pen * (wa / wsum); a.pos[2] -= nz * pen * (wa / wsum);
          b.pos[0] += nx * pen * (wb / wsum); b.pos[1] += ny * pen * (wb / wsum); b.pos[2] += nz * pen * (wb / wsum);
          const rvx = b.vel[0] - a.vel[0], rvy = b.vel[1] - a.vel[1], rvz = b.vel[2] - a.vel[2];
          const vn = rvx * nx + rvy * ny + rvz * nz;
          if (vn < 0) {
            const e = 0.45;
            const j = -(1 + e) * vn / wsum;
            a.vel[0] -= nx * j * wa; a.vel[1] -= ny * j * wa; a.vel[2] -= nz * j * wa;
            b.vel[0] += nx * j * wb; b.vel[1] += ny * j * wb; b.vel[2] += nz * j * wb;
            if (-vn > 0.7) this.events.push({ type: 'click', strength: Math.min(1, -vn / 5), pos: a.pos.slice() });
          }
        }
      }
    }
  }

  render(camera, time) {
    const R = this.renderer;
    R.beginFrame(camera, {
      shadowCenter: [0, 0.9, 0], shadowRadius: 4.2,
      waterLevel: -100, reflection: false,
    }, time);
    R.sky();
    // floor
    R.mesh(this.floorMesh, this.identity, { color: [0.30, 0.29, 0.27, 1], rough: 0.93 }, { pass: 'opaque' });
    // table
    const woodMat = { color: [0.36, 0.24, 0.15, 1], rough: 0.55 };
    R.mesh(this.tableTopMesh, this.identity, woodMat, { pass: 'opaque', shadow: true });
    for (const [lx, lz] of [[-2.05, -1.15], [2.05, -1.15], [-2.05, 1.15], [2.05, 1.15]]) {
      const m = M4.translation(M4.create(), lx, 0, lz);
      R.mesh(this.legMesh, m, woodMat, { pass: 'opaque', shadow: true });
    }
    // jellies
    for (let i = 0; i < this.jellies.length; i++) {
      const j = this.jellies[i];
      const dm = this.jellyMeshes[i];
      if (j.awake || j.meshDirty) {
        j.updateRenderMesh();
        dm.update(j.rVertices, j.rIndices, j.rVertexCount, j.rIndexCount);
        j.meshDirty = false;
      }
      const mat = {
        color: [j.color[0], j.color[1], j.color[2], 0.48],
        rough: 0.22, metal: 0.0, specBoost: 1.0,
        fresnelAlpha: 0.42, rimPower: 2.6,
        wrap: 0.22, shadowStrength: 0.85, shadowBiasMul: 3.0,
        flags: { refraction: true },
        refractStrength: 0.022, tintMix: 0.55,
      };
      R.mesh(dm, this.identity, mat, { pass: 'shadow' });
      R.mesh(dm, this.identity, mat, { pass: 'post', cullFront: true });
      R.mesh(dm, this.identity, mat, { pass: 'post' });
    }
    // balls
    for (const b of this.balls) {
      if (!b.active) continue;
      const m = M4.fromTRS(M4.create(), b.pos, [0, 0, 0, 1], [b.radius, b.radius, b.radius]);
      const mat = b.type === 'metal'
        ? { color: [0.92, 0.93, 0.96, 1], rough: 0.14, metal: 1.0 }
        : { color: [0.52, 0.49, 0.46, 1], rough: 0.88, metal: 0.0 };
      R.mesh(this.sphereMesh, m, mat, { pass: 'opaque', shadow: true });
    }
    R.endFrame();
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
