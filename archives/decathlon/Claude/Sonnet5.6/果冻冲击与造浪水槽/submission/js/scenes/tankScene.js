// Scene wrapper around the wave tank: ball groups, wavemaker drive, scripted
// timeline, fixed-step advance and the renderer.
import { TankSim } from '../water/sim.js';
import { TankView } from '../render/tankView.js';
import {
  DT, PADDLE, TANK, OFFSET, WATER_DEPTH, MAX_BALLS, BALL_RADIUS, GROUPS, PER_GROUP, terrainHeight,
} from '../water/params.js';
import { mulberry32 } from '../jelly/mesh.js';

export const TANK_DEFAULTS = { amp: 0.6, freq: 0.9 };

// where each density group is released (x along the tank), so that they can be told apart
const CLUSTER_X = [0.58, 0.98, 1.3, 0.78];

export class TankScene {
  constructor(device) {
    this.kind = 'tank';
    this.device = device;
    this.params = { ...TANK_DEFAULTS };
    this.groups = GROUPS.map((g) => ({ ...g }));
    this.dt = DT;
    this.stepBudget = 10;
    this.queue = [];
    this.balls = [];
    this.defaultPose = { target: [0.2, 0.14, 0.0], yaw: 0.14, pitch: 0.34, dist: 2.98, fov: 0.6 };
    this.exposure = 1.05;
    this._calm();
  }

  async init() {
    this.sim = new TankSim(this.device);
    await this.sim.init();
    this.view = new TankView(this.device, this.sim);
  }

  _calm() {
    this.time = 0;
    this.acc = 0;
    this.queue.length = 0;
    this.balls.length = 0;
    this.rng = mulberry32(7);
    this.waveOn = false;
    this.envelope = 0;
    this.freq = this.params.freq;
    this.phase = 0;
    this.paddleX = PADDLE.rest;
    this.paddleV = 0;
    this.stoppedAt = -100;
    this.motion = 0;
  }

  reset(params, demo) {
    if (demo) {
      this.saved = this.saved || { params: { ...this.params }, densities: this.groups.map((g) => g.density) };
      this.params = { ...TANK_DEFAULTS, ...params };
      this.groups.forEach((g, i) => { g.density = GROUPS[i].density; });
    }
    this._calm();
    this.sim.reset();
  }

  // give the visitor their own settings back after a demo
  endDemo() {
    if (!this.saved) return;
    this.params = this.saved.params;
    this.groups.forEach((g, i) => { g.density = this.saved.densities[i]; });
    this.balls.forEach((b) => this.sim.setDensity(b.index, this.groups[b.group].density));
    this.saved = null;
  }

  setParams(p) {
    Object.assign(this.params, p);
  }

  setWave(on) {
    if (this.waveOn && !on) this.stoppedAt = this.time;
    this.waveOn = on;
  }

  setDensity(group, density) {
    this.groups[group].density = density;
    for (const b of this.balls) if (b.group === group) this.sim.setDensity(b.index, density);
  }

  addBall(group, position, velocity = [0, 0, 0]) {
    if (this.balls.length >= MAX_BALLS) return false;
    const index = this.balls.length;
    const r = this.rng;
    const g = this.groups[group];
    this.sim.writeBall(index, {
      position, velocity, group, density: g.density, color: g.color,
      omega: [(r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 6],
    });
    this.balls.push({ index, group });
    return true;
  }

  // drop a fresh set of every density group into the tank
  release() {
    this.balls.length = 0;
    this.queue = this.queue.filter((q) => !q.ball);
    this.sim.clearBalls();
    const rng = mulberry32(99);
    const zs = [0.09, 0.2, 0.31, 0.42, 0.52];
    GROUPS.forEach((_, group) => {
      for (let n = 0; n < PER_GROUP; n++) {
        const x = CLUSTER_X[group] + ((n % 2) - 0.5) * 0.11 + (rng() - 0.5) * 0.03;
        const z = zs[(n + group) % zs.length] + (n >= zs.length ? 0.05 : 0) + (rng() - 0.5) * 0.03;
        const y = 0.5 + (n % 3) * 0.075 + rng() * 0.03;
        const delay = [0.0, 0.32, 0.64, 0.96][group] + n * 0.045;
        this.schedule(delay, () => this.addBall(group, [x, y, z], [(rng() - 0.5) * 0.15, -0.9, (rng() - 0.5) * 0.15]), true);
      }
    });
  }

  schedule(delay, fn, ball = false) {
    this.queue.push({ t: this.time + delay, fn, ball });
    this.queue.sort((a, b) => a.t - b.t);
  }

  // double click: one more ball where the pointer ray meets the still water level
  pick(app, eye, dir) {
    if (Math.abs(dir[1]) < 0.02) return;
    const t = (WATER_DEPTH - eye[1]) / dir[1];
    if (t < 0) return;
    const x = eye[0] + dir[0] * t - OFFSET[0], z = eye[2] + dir[2] * t - OFFSET[2];
    if (x < PADDLE.rest + 0.15 || x > TANK.length - BALL_RADIUS || z < BALL_RADIUS || z > TANK.width - BALL_RADIUS) return;
    const group = this.balls.length % GROUPS.length;
    this.addBall(group, [x, Math.max(0.55, terrainHeight(x, z) + 0.4), z], [0, -1.1, 0]);
  }

  step() {
    while (this.queue.length && this.queue[0].t <= this.time + DT * 0.5) this.queue.shift().fn(this);
    // the drive eases its stroke and frequency towards the settings
    const target = this.waveOn ? this.params.amp : 0;
    const rate = target > this.envelope ? 0.42 : 0.8;
    this.envelope += Math.max(-rate * DT, Math.min(rate * DT, target - this.envelope));
    this.freq += (this.params.freq - this.freq) * DT * 2;
    if (this.envelope > 0) this.phase += 2 * Math.PI * this.freq * DT;
    const x = PADDLE.rest + PADDLE.maxStroke * this.envelope * Math.sin(this.phase);
    this.paddleV = (x - this.paddleX) / DT;
    this.paddleX = x;
    // after the drive stops the beach and walls soak up the remaining energy
    const since = this.time - this.stoppedAt;
    const calming = !this.waveOn && since < 60 ? Math.min(1, Math.max(0, (since - 0.6) / 2.2)) : 0;
    this.sim.queueStep({ paddleX: x, paddleV: this.paddleV, damping: 0.00035 + 0.0042 * calming });
    this.time += DT;
  }

  advance(seconds, budget = 8) {
    this.acc += seconds;
    let n = 0;
    while (this.acc >= DT && n < budget) {
      this.step();
      this.acc -= DT;
      n++;
    }
    if (n === budget) this.acc = 0;
    if (n) this.flush();
    return n;
  }

  flush() {
    this.sim.submit();
    if (!this.reading) {
      this.reading = true;
      this.sim.readback().catch(() => {}).finally(() => { this.reading = false; });
    }
  }

  takeEvents() {
    return this.sim.takeEvents();
  }

  // continuous sources for the sound design
  soundState() {
    return {
      motor: Math.abs(this.paddleV),
      stroke: this.envelope,
      froth: this.sim.whiteRate,
    };
  }

  render(encoder, camera) {
    this.view.render(encoder, camera, {
      time: this.time,
      paddleX: this.paddleX,
      crankAngle: this.phase,
      crankRadius: PADDLE.maxStroke * this.envelope,
    });
  }

  resize(w, h) {
    this.view.resize(w, h);
  }

  get output() {
    return this.view.output;
  }
}
