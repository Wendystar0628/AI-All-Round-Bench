// Scene 2: multi-density balls in a transparent wave tank with a piston wave maker.
import { M4, V3, makeRNG } from '../engine/math.js';
import { boxMesh, sphereMesh, cylinderMesh, planeMesh, heightfieldMesh, mergeMeshes } from '../engine/meshes.js';
import { FlipSim, TANK, terrainH, MAX_BALLS } from './flip.js';

export const BALL_GROUPS = [
  { name: '橙组', density: 350, color: [1.0, 0.60, 0.24] },
  { name: '黄组', density: 850, color: [1.0, 0.85, 0.29] },
  { name: '青组', density: 1000, color: [0.29, 0.85, 1.0] },
  { name: '紫组', density: 2400, color: [0.78, 0.49, 1.0] },
];
const BALL_R = 0.11;
const BALL_VOL = (4 / 3) * Math.PI * Math.pow(BALL_R, 3);
const RAIL_Y = 1.88;

export class TankScene {
  static async create(renderer, audio) {
    const flip = await FlipSim.create(renderer.device);
    return new TankScene(renderer, audio, flip);
  }

  constructor(renderer, audio, flip) {
    this.renderer = renderer;
    this.audio = audio;
    this.flip = flip;
    this.events = [];
    this.time = 0;
    this.paused = false;
    this.slowmo = false;
    this.rng = makeRNG(90210);
    this.waveEnergy = 0;
    this.params = { amp: 0.35, freq: 0.4, densities: BALL_GROUPS.map(g => g.density) };
    this.pendingReleases = [];
    this._buildMeshes();
    this.balls = [];
    for (let i = 0; i < 24; i++) {
      const g = i % 4;
      this.balls.push({
        pos: [0, -5, 0], vel: [0, 0, 0], radius: BALL_R,
        density: this.params.densities[g], color: BALL_GROUPS[g].color,
        active: false, held: false, group: g,
        mass: this.params.densities[g] * BALL_VOL, rough: 0.25, metal: 0.15,
        prevY: 0,
      });
    }
    this.storageBG = renderer.createStorageBG(flip.getBallBuffer(), flip.getParticleBuffer());
    renderer.setBallMesh(this.sphereMesh, MAX_BALLS);
    this.reset('interactive');
  }

  _buildMeshes() {
    const R = this.renderer;
    this.floorMesh = R.getMesh('floor', () => planeMesh(90, 90, 1, 1));
    this.sphereMesh = R.getMesh('ballSphere', () => sphereMesh(1, 20, 28));
    this.boxMesh = R.getMesh('box', () => boxMesh(1, 1, 1));
    this.cylMesh = R.getMesh('cyl', () => cylinderMesh(1, 1, 20));
    // terrain
    this.terrainMesh = R.getMesh('terrain', () => heightfieldMesh(TANK.Lx, TANK.Lz, 96, 36, terrainH, [TANK.Lx / 2, 0, TANK.Lz / 2]));
    // glass panes
    const t = 0.03;
    this.paneMeshes = [
      R.getMesh('pane-z0', () => boxMesh(TANK.Lx + 0.06, TANK.Ly + 0.06, t, [TANK.Lx / 2, TANK.Ly / 2, -t / 2])),
      R.getMesh('pane-z1', () => boxMesh(TANK.Lx + 0.06, TANK.Ly + 0.06, t, [TANK.Lx / 2, TANK.Ly / 2, TANK.Lz + t / 2])),
      R.getMesh('pane-x0', () => boxMesh(t, TANK.Ly + 0.06, TANK.Lz, [-t / 2, TANK.Ly / 2, TANK.Lz / 2])),
      R.getMesh('pane-x1', () => boxMesh(t, TANK.Ly + 0.06, TANK.Lz, [TANK.Lx + t / 2, TANK.Ly / 2, TANK.Lz / 2])),
      R.getMesh('pane-bottom', () => boxMesh(TANK.Lx + 0.06, t, TANK.Lz + 0.06, [TANK.Lx / 2, -t / 2, TANK.Lz / 2])),
    ];
    // frame edges: 4 vertical posts + 8 horizontal bars
    const e = 0.045;
    const parts = [];
    const transforms = [];
    const bar = (sx, sy, sz, cx, cy, cz) => {
      parts.push(boxMesh(sx, sy, sz));
      transforms.push(M4.translation(M4.create(), cx, cy, cz));
    };
    for (const x of [0, TANK.Lx]) for (const z of [0, TANK.Lz]) bar(e, TANK.Ly + e, e, x, TANK.Ly / 2, z);
    for (const y of [0, TANK.Ly]) {
      for (const z of [0, TANK.Lz]) bar(TANK.Lx + e, e, e, TANK.Lx / 2, y, z);
      for (const x of [0, TANK.Lx]) bar(e, e, TANK.Lz + e, x, y, TANK.Lz / 2);
    }
    this.frameMesh = R.getMesh('frame', () => mergeMeshes(parts, transforms));
    // paddle + rod
    this.paddleMesh = R.getMesh('paddle', () => boxMesh(0.12, 1.72, TANK.Lz - 0.04, [0, 0.86, TANK.Lz / 2]));
    this.rodMesh = R.getMesh('rod', () => cylinderMesh(0.045, 0.5, 12));
    // rail
    const railParts = [];
    const railT = [];
    railParts.push(cylinderMesh(0.035, 3.9, 12));
    railT.push(M4.multiply(M4.create(), M4.translation(M4.create(), 2.4, 2.04, TANK.Lz / 2), M4.create()));
    // rotate cylinder to lie along x: build via transform with rotation
    const rotZ = M4.create();
    rotZ[0] = 0; rotZ[1] = 1; rotZ[4] = -1; rotZ[5] = 0; // 90deg about z: y->x
    railT[0] = M4.multiply(M4.create(), M4.translation(M4.create(), 2.4, 2.04, TANK.Lz / 2), rotZ);
    for (const x of [0.55, 4.25]) {
      railParts.push(cylinderMesh(0.03, 0.26, 10));
      railT.push(M4.translation(M4.create(), x, 1.93, TANK.Lz / 2));
    }
    this.railMesh = R.getMesh('rail', () => mergeMeshes(railParts, railT));
    this.clampMesh = R.getMesh('clamp', () => cylinderMesh(0.032, 0.12, 10));
    this.identity = M4.create();
  }

  _railPos(i) {
    const row = i % 2;
    const col = Math.floor(i / 2);
    const x = 0.75 + col * (3.5 / 11);
    const z = row === 0 ? TANK.Lz / 2 - 0.35 : TANK.Lz / 2 + 0.35;
    return [x, RAIL_Y, z];
  }

  reset(mode = 'interactive') {
    this.time = 0;
    this.waveEnergy = 0;
    this.pendingReleases = [];
    this.events.length = 0;
    this.flip.params.paddleEnabled = 0;
    this.flip.params.paddleAmp = 0;
    // reset balls
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      b.vel = [0, 0, 0];
      b.active = false; b.held = false;
      b.density = this.params.densities[b.group];
      b.mass = b.density * BALL_VOL;
    }
    if (mode === 'interactive') {
      // 8 balls pre-placed in the water at equilibrium-ish spots
      for (let g = 0; g < 4; g++) {
        for (let k = 0; k < 2; k++) {
          const i = g * 2 + k;
          const b = this.balls[i];
          const x = 1.1 + g * 0.85 + k * 0.3;
          const z = TANK.Lz / 2 + (k === 0 ? -0.3 : 0.3);
          let y;
          if (b.density < 700) y = TANK.waterLevel - 0.03;
          else if (b.density < 950) y = TANK.waterLevel - 0.22;
          else if (b.density < 1500) y = 0.65;
          else y = terrainH(x, z) + BALL_R + 0.02;
          b.pos = [x, y, z];
          b.active = true; b.held = false;
        }
      }
      for (let i = 8; i < 24; i++) {
        const b = this.balls[i];
        b.pos = this._railPos(i);
        b.held = true;
      }
    } else {
      // demo: all balls held on the rail
      for (let i = 0; i < 24; i++) {
        const b = this.balls[i];
        b.pos = this._railPos(i);
        b.held = true;
      }
    }
    this._syncBalls();
    // reset fluid (async); callers that need determinism await this.resetPromise
    this.resetting = true;
    this.resetPromise = this.flip.reset().then(() => { this.resetting = false; });
  }

  _syncBalls() {
    const list = this.balls.map((b) => ({
      pos: b.pos, vel: b.vel, radius: b.radius, density: b.density,
      color: b.color, active: b.active || b.held, group: b.group,
      mass: b.mass, rough: b.rough, metal: b.metal,
      // active flag encoding: 1 = simulated, 2 = held
      _state: b.held ? 2 : (b.active ? 1 : 0),
    }));
    // custom write to encode held state in color.w
    const data = this.flip.ballData;
    data.fill(0);
    let count = 0;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const o = i * 16;
      data[o] = b.pos[0]; data[o + 1] = b.pos[1]; data[o + 2] = b.pos[2]; data[o + 3] = b.radius;
      data[o + 4] = b.vel[0]; data[o + 5] = b.vel[1]; data[o + 6] = b.vel[2]; data[o + 7] = b.density;
      data[o + 8] = b.color[0]; data[o + 9] = b.color[1]; data[o + 10] = b.color[2];
      data[o + 11] = b._state;
      data[o + 12] = b.group; data[o + 13] = b.mass; data[o + 14] = b.rough; data[o + 15] = b.metal;
      if (b._state > 0) count = i + 1;
    }
    this.flip.params.ballCount = count;
    this.flip.device.queue.writeBuffer(this.flip.ballBuffer, 0, data);
  }

  releaseBalls(count = 8) {
    let released = 0;
    for (let i = 0; i < this.balls.length && released < count; i++) {
      const b = this.balls[i];
      if (!b.held) continue;
      this.pendingReleases.push({ t: this.time + released * 0.14, i });
      released++;
    }
    if (released > 0) this.events.push({ type: 'whoosh', strength: 0.3 });
  }

  releaseAll() {
    this.releaseBalls(24);
  }

  setPaddle(enabled, amp, freq) {
    this.flip.params.paddleEnabled = enabled ? 1 : 0;
    if (amp !== undefined) this.flip.params.paddleAmp = amp;
    if (freq !== undefined) this.flip.params.paddleFreq = freq;
    this.params.amp = this.flip.params.paddleAmp;
    this.params.freq = this.flip.params.paddleFreq;
    this.events.push({ type: enabled ? 'waveStart' : 'waveStop', strength: 0.5 });
  }

  setDensity(group, density) {
    this.params.densities[group] = density;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (b.group !== group) continue;
      b.density = density;
      b.mass = density * BALL_VOL;
      this.flip.writeBallDensity(i, density, b.mass);
    }
  }

  step(dt) {
    this.time += dt;
    // pending releases
    for (let i = this.pendingReleases.length - 1; i >= 0; i--) {
      const r = this.pendingReleases[i];
      if (this.time >= r.t) {
        const b = this.balls[r.i];
        b.held = false; b.active = true;
        b.vel = [(this.rng() - 0.5) * 0.3, -0.6, (this.rng() - 0.5) * 0.3];
        this.flip.releaseBall(r.i, b.vel);
        this.pendingReleases.splice(i, 1);
      }
    }
    this.flip.step(dt);
    // wave energy envelope
    const target = this.flip.params.paddleEnabled > 0.5
      ? Math.min(1, this.flip.params.paddleAmp * 2.2 + this.flip.params.paddleFreq * 0.25) : 0;
    this.waveEnergy += (target - this.waveEnergy) * Math.min(1, dt * 1.2);
  }

  render(camera, time) {
    const R = this.renderer;
    const flip = this.flip;
    // extract surface mesh (own submit, before render passes)
    flip.extractSurface();
    R.setStorage(this.storageBG);
    R.beginFrame(camera, {
      shadowCenter: [TANK.Lx / 2, 0.8, TANK.Lz / 2], shadowRadius: 3.4,
      waterLevel: TANK.waterLevel, waveEnergy: this.waveEnergy,
      reflection: true, underwaterFog: 2.2, reflStrength: 0.85,
    }, time);
    R.sky();
    // floor
    const floorM = M4.translation(M4.create(), 0, -0.012, 0);
    R.mesh(this.floorMesh, floorM, { color: [0.30, 0.29, 0.27, 1], rough: 0.93 }, { pass: 'opaque' });
    // terrain
    R.mesh(this.terrainMesh, this.identity, {
      color: [0.72, 0.66, 0.52, 1], rough: 0.92,
      flags: { underwater: true, caustics: true },
    }, { pass: 'opaque', shadow: true });
    // frame edges
    R.mesh(this.frameMesh, this.identity, { color: [0.72, 0.76, 0.80, 1], rough: 0.32, metal: 0.85 }, { pass: 'opaque', shadow: true });
    // glass panes (pre pass: included in refraction copy)
    const glassMat = {
      color: [0.75, 0.88, 0.92, 0.05], rough: 0.06, specBoost: 2.2,
      fresnelAlpha: 0.42, rimPower: 3.2, shadowStrength: 0.0,
    };
    for (const pane of this.paneMeshes) {
      R.mesh(pane, this.identity, glassMat, { pass: 'pre', doubleSided: true });
    }
    // paddle + rod
    const px = flip.params.paddleX;
    const paddleM = M4.translation(M4.create(), px - 0.16, 0, 0);
    R.mesh(this.paddleMesh, paddleM, { color: [0.52, 0.60, 0.68, 1], rough: 0.3, metal: 0.75 }, { pass: 'opaque', shadow: true });
    const rodM = M4.multiply(M4.create(), M4.translation(M4.create(), px - 0.16 - 0.25, 0.86, TANK.Lz / 2), (() => {
      const m = M4.create(); m[0] = 0; m[1] = 1; m[4] = -1; m[5] = 0; return m;
    })());
    R.mesh(this.rodMesh, rodM, { color: [0.6, 0.64, 0.7, 1], rough: 0.3, metal: 0.8 }, { pass: 'opaque', shadow: true });
    // rail + clamps for held balls
    R.mesh(this.railMesh, this.identity, { color: [0.35, 0.38, 0.42, 1], rough: 0.4, metal: 0.7 }, { pass: 'opaque', shadow: true });
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.held) continue;
      const m = M4.translation(M4.create(), b.pos[0], b.pos[1] + BALL_R + 0.06, b.pos[2]);
      R.mesh(this.clampMesh, m, { color: [0.4, 0.43, 0.48, 1], rough: 0.4, metal: 0.7 }, { pass: 'opaque', shadow: true });
    }
    // balls (GPU storage)
    R.balls({ pass: 'opaque', shadow: true, material: { flags: { underwater: true } } });
    // water surface
    R.water(flip.getWaterHandle(), {});
    // bubbles (pre pass, underwater) and spray (post pass)
    R.billboards({
      pass: 'pre', count: flip.getParticleCount(),
      material: { filterMode: 2, color: [0.72, 0.88, 1.0, 0.16], sizeScale: 0.012 },
    });
    R.billboards({
      pass: 'post', count: flip.getParticleCount(),
      material: { filterMode: 1, color: [0.93, 0.96, 1.0, 0.5], sizeScale: 0.014 },
    });
    // front glass sheen (post pass; depth test keeps only panes in front of water)
    const sheenMat = {
      color: [0.8, 0.9, 0.95, 0.03], rough: 0.05, specBoost: 2.5,
      fresnelAlpha: 0.30, rimPower: 3.0, shadowStrength: 0.0,
    };
    for (const pane of this.paneMeshes) {
      R.mesh(pane, this.identity, sheenMat, { pass: 'post', doubleSided: true });
    }
    R.endFrame();
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
