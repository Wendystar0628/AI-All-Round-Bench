// Scene 1 Controller: Jelly Impact Stage, 3 Trigger Modes, and 3 Deterministic Preset Demos
// ('jelly-center', 'jelly-multi', 'jelly-offset')

import { OrbitCamera, clamp, easeInOutCubic, lerp } from '../core/math.js';
import { JellyWorld } from './physics.js';
import { JellyRenderer } from './renderer.js';

export const JELLY_DEMO_DURATIONS = {
  'jelly-center': 7.2,
  'jelly-multi': 9.4,
  'jelly-offset': 7.2,
};

function interpolateKeyframes(keys, t) {
  if (t <= keys[0].t) return { target: keys[0].target, eye: keys[0].eye, fov: keys[0].fov };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) {
      const k = easeInOutCubic((t - a.t) / Math.max(1e-5, b.t - a.t));
      return {
        target: [lerp(a.target[0], b.target[0], k), lerp(a.target[1], b.target[1], k), lerp(a.target[2], b.target[2], k)],
        eye: [lerp(a.eye[0], b.eye[0], k), lerp(a.eye[1], b.eye[1], k), lerp(a.eye[2], b.eye[2], k)],
        fov: lerp(a.fov, b.fov, k),
      };
    }
  }
  const last = keys[keys.length - 1];
  return { target: last.target, eye: last.eye, fov: last.fov };
}

function evalTimeScale(segments, t) {
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (t >= s.t0 && t < s.t1) {
      return lerp(s.s0, s.s1, (t - s.t0) / Math.max(1e-5, s.t1 - s.t0));
    }
  }
  return 1.0;
}

// Compute exact integral of piecewise-linear slow-mo curve from 0..demoTime
function integrateDemoSimTime(segments, demoTime) {
  let simT = 0;
  let t = 0;
  while (t < demoTime) {
    let nextT = demoTime;
    let scale = 1.0;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (t >= s.t0 && t < s.t1) {
        nextT = Math.min(demoTime, s.t1);
        const f0 = (t - s.t0) / (s.t1 - s.t0);
        const f1 = (nextT - s.t0) / (s.t1 - s.t0);
        scale = lerp(lerp(s.s0, s.s1, f0), lerp(s.s0, s.s1, f1), 0.5);
        break;
      } else if (s.t0 > t && s.t0 < nextT) {
        nextT = s.t0;
      }
    }
    simT += (nextT - t) * scale;
    t = nextT;
  }
  return simT;
}

export class JellyScene {
  constructor(device, sound) {
    this.device = device;
    this.sound = sound;
    this.world = new JellyWorld(sound);
    this.renderer = new JellyRenderer(device);
    this.camera = new OrbitCamera({
      target: [0.85, 0.56, 0.0],
      yaw: 0.22,
      pitch: 0.27,
      distance: 7.85,
      fov: 40 * Math.PI / 180,
      minDistance: 2.2,
      maxDistance: 14.0,
    });

    this.activeEvents = []; // queued triggers { atSimTime, fired, fn }
    this.targetJellyIdx = 0; // 0=hero ruby dome, 1=amber cube, 2=mint tall cylinder
    this.demoRunId = null;
    this.demoTime = 0;
    this.demoSimAccum = 0;
    this.demoConfig = null;
  }

  async init() {
    await this.renderer.init();
    this.world.resetStage();
    // Spawn a dramatic resting brass ball poised above the center so first view looks inviting
    this.triggerCenter(true);
  }

  reset(clearQueued = true) {
    this.world.resetStage();
    if (clearQueued) this.activeEvents = [];
    this.demoRunId = null;
    this.demoConfig = null;
    this.demoTime = 0;
    this.demoSimAccum = 0;
  }

  setParams(p) {
    Object.assign(this.world.params, p);
  }

  setTargetJelly(idx) {
    this.targetJellyIdx = clamp(Math.floor(idx), 0, 2);
  }

  _getTargetXZ() {
    const j = this.world.jellies[this.targetJellyIdx];
    if (!j) return [0, 0];
    const ch = j.getCenterAndHeight();
    return [ch.x, ch.z];
  }

  triggerCenter(gentleIntro = false) {
    const m = gentleIntro ? 14.0 : this.world.params.ballMass;
    const h = gentleIntro ? 2.45 : this.world.params.ballHeight;
    const [tx, tz] = gentleIntro ? [0, 0] : this._getTargetXZ();
    this.world.addBall({
      id: `center-${this.world.balls.length}`,
      radius: 0.36 + clamp((m - 6) * 0.004, 0, 0.14),
      mass: m,
      material: m > 22 ? 'iron' : 'brass',
      pos: [tx, h, tz],
      vel: [0, -0.6, 0],
      restitution: 0.42,
    });
  }

  triggerOffset() {
    const m = this.world.params.ballMass;
    const h = this.world.params.ballHeight;
    const [tx, tz] = this._getTargetXZ();
    this.world.addBall({
      id: `offset-${this.world.balls.length}`,
      radius: 0.37 + clamp((m - 6) * 0.003, 0, 0.12),
      mass: m * 1.05,
      material: 'granite',
      pos: [tx - 0.55, h * 0.86, tz + 0.18],
      vel: [3.35, -2.4, -0.22],
      restitution: 0.48,
    });
  }

  triggerMulti() {
    const baseT = this.world.simTime;
    const m = this.world.params.ballMass;
    const h = this.world.params.ballHeight;
    const [tx, tz] = this._getTargetXZ();
    // Hit 1: granite medium hit (deep squash & ring)
    this.world.addBall({
      id: `multi-1-${this.world.balls.length}`,
      radius: 0.34,
      mass: Math.max(8, m * 0.85),
      material: 'granite',
      pos: [tx + 0.05, h * 0.82, tz + 0.04],
      vel: [-0.15, -1.8, 0],
      restitution: 0.45,
    });
    // Hit 2: heavier brass hit catching the rebound crest
    this.activeEvents.push({
      at: baseT + 0.92,
      fired: false,
      fn: () => {
        this.world.addBall({
          id: `multi-2-${this.world.balls.length}`,
          radius: 0.39,
          mass: Math.max(16, m * 1.35),
          material: 'brass',
          pos: [tx - 0.08, h * 0.96, tz - 0.05],
          vel: [0.18, -2.8, 0.10],
          restitution: 0.38,
        });
      },
    });
    // Hit 3: massive cast-iron wrecking ball shattering weakened oscillating jelly!
    this.activeEvents.push({
      at: baseT + 1.88,
      fired: false,
      fn: () => {
        this.world.addBall({
          id: `multi-3-${this.world.balls.length}`,
          radius: 0.46,
          mass: Math.max(36, m * 2.55),
          material: 'iron',
          pos: [tx + 0.02, h * 1.06, tz + 0.02],
          vel: [0.0, -5.2, 0.0],
          restitution: 0.32,
        });
      },
    });
  }

  _buildDemoConfig(runId) {
    if (runId === 'jelly-center') {
      return {
        duration: JELLY_DEMO_DURATIONS['jelly-center'],
        slowMo: [
          { t0: 0.00, t1: 0.14, s0: 1.0, s1: 1.0 },
          { t0: 0.14, t1: 0.24, s0: 1.0, s1: 0.26 },
          { t0: 0.24, t1: 2.25, s0: 0.26, s1: 0.34 },
          { t0: 2.25, t1: 2.75, s0: 0.34, s1: 1.05 },
          { t0: 2.75, t1: 7.20, s0: 1.05, s1: 1.15 },
        ],
        camKeys: [
          { t: 0.0, target: [0.0, 0.62, 0.0], eye: [1.55, 1.85, 5.15], fov: 39 * Math.PI / 180 },
          { t: 1.2, target: [0.0, 0.54, 0.0], eye: [1.05, 1.28, 3.60], fov: 37 * Math.PI / 180 },
          { t: 3.1, target: [0.0, 0.70, 0.0], eye: [1.85, 1.75, 4.95], fov: 40 * Math.PI / 180 },
          { t: 7.2, target: [0.0, 0.52, 0.0], eye: [2.05, 1.65, 5.20], fov: 39 * Math.PI / 180 },
        ],
        setup: () => {
          this.world.params = { stiffness: 1.0, toughness: 2.05, damping: 0.24, ballMass: 15.5, ballHeight: 2.05 };
          this.world.resetStage();
          this.world.addBall({
            id: 'demo-center-ball',
            radius: 0.41,
            mass: 16.5,
            material: 'brass',
            pos: [0.0, 1.92, 0.0],
            vel: [0.0, -2.8, 0.0],
            restitution: 0.48,
          });
        },
      };
    }

    if (runId === 'jelly-multi') {
      return {
        duration: JELLY_DEMO_DURATIONS['jelly-multi'],
        slowMo: [
          { t0: 0.00, t1: 1.05, s0: 0.95, s1: 0.95 },
          { t0: 1.05, t1: 1.85, s0: 0.55, s1: 0.65 },
          { t0: 1.85, t1: 2.35, s0: 0.92, s1: 0.92 },
          { t0: 2.35, t1: 5.55, s0: 0.28, s1: 0.34 },
          { t0: 5.55, t1: 6.20, s0: 0.34, s1: 1.05 },
          { t0: 6.20, t1: 9.40, s0: 1.05, s1: 1.15 },
        ],
        camKeys: [
          { t: 0.0, target: [0.0, 0.62, 0.0], eye: [1.45, 1.72, 4.90], fov: 39 * Math.PI / 180 },
          { t: 2.4, target: [0.0, 0.56, 0.0], eye: [0.96, 1.30, 3.55], fov: 37 * Math.PI / 180 },
          { t: 4.8, target: [0.0, 0.56, 0.0], eye: [-1.35, 1.66, 4.45], fov: 39 * Math.PI / 180 },
          { t: 9.4, target: [0.0, 0.42, 0.0], eye: [1.40, 2.02, 5.25], fov: 40 * Math.PI / 180 },
        ],
        setup: () => {
          // Calibrated 3-act fracture: Hit 1 dents (0 crack), Hit 2 fissures partway, Hit 3 cleaves into 2 sliding elastic halves!
          this.world.params = { stiffness: 0.96, toughness: 1.12, damping: 0.14, ballMass: 18.0, ballHeight: 2.2 };
          this.world.resetStage();
          this.world.addBall({
            id: 'multi-d1',
            radius: 0.34,
            mass: 10.5,
            material: 'granite',
            pos: [0.04, 1.62, 0.02],
            vel: [-0.06, -2.2, 0.0],
            restitution: 0.48,
          });
          this.activeEvents = [
            {
              at: 0.86,
              fired: false,
              fn: () => {
                this.world.addBall({
                  id: 'multi-d2',
                  radius: 0.39,
                  mass: 20.5,
                  material: 'brass',
                  pos: [-0.08, 1.98, -0.04],
                  vel: [0.16, -4.0, 0.06],
                  restitution: 0.40,
                });
              },
            },
            {
              at: 1.76,
              fired: false,
              fn: () => {
                this.world.addBall({
                  id: 'multi-d3',
                  radius: 0.47,
                  mass: 52.0,
                  material: 'iron',
                  pos: [0.02, 2.16, 0.03],
                  vel: [-0.28, -8.3, -0.06],
                  restitution: 0.25,
                });
              },
            },
          ];
        },
      };
    }

    // jelly-offset
    return {
      duration: JELLY_DEMO_DURATIONS['jelly-offset'],
      slowMo: [
        { t0: 0.00, t1: 0.16, s0: 1.0, s1: 1.0 },
        { t0: 0.16, t1: 0.32, s0: 1.0, s1: 0.34 },
        { t0: 0.32, t1: 2.15, s0: 0.34, s1: 0.40 },
        { t0: 2.15, t1: 2.65, s0: 0.40, s1: 1.05 },
        { t0: 2.65, t1: 7.20, s0: 1.05, s1: 1.15 },
      ],
      camKeys: [
        { t: 0.0, target: [0.35, 0.58, 0.0], eye: [-0.45, 1.70, 5.45], fov: 40 * Math.PI / 180 },
        { t: 1.8, target: [0.75, 0.54, 0.0], eye: [0.40, 1.48, 4.45], fov: 39 * Math.PI / 180 },
        { t: 4.1, target: [1.35, 0.54, 0.0], eye: [1.20, 1.68, 5.05], fov: 40 * Math.PI / 180 },
        { t: 7.2, target: [0.65, 0.50, 0.0], eye: [0.95, 1.85, 5.95], fov: 40 * Math.PI / 180 },
      ],
      setup: () => {
        this.world.params = { stiffness: 1.05, toughness: 2.15, damping: 0.22, ballMass: 21.0, ballHeight: 2.2 };
        this.world.resetStage();
        this.world.addBall({
          id: 'offset-demo-ball',
          radius: 0.38,
          mass: 21.0,
          material: 'granite',
          pos: [0.22, 1.58, 0.08],
          vel: [2.85, -4.6, -0.10],
          restitution: 0.50,
        });
      },
    };
  }

  startDemo(runId) {
    this.demoRunId = runId;
    this.demoConfig = this._buildDemoConfig(runId);
    this.demoTime = 0;
    this.demoSimAccum = 0;
    this.activeEvents = [];
    this.demoConfig.setup();
    const pose = interpolateKeyframes(this.demoConfig.camKeys, 0);
    this.camera.setPose(pose.target, pose.eye, pose.fov);
    return { duration: this.demoConfig.duration };
  }

  stopDemo() {
    this.demoRunId = null;
    this.demoConfig = null;
    this.activeEvents = [];
  }

  // Deterministic frame-exact advance for videoExport (or interactive demo playback)
  seekDemoTime(targetDemoTime) {
    if (!this.demoConfig) return;
    if (targetDemoTime < this.demoTime - 1e-6) {
      // Restart cleanly if seeking backwards
      this.startDemo(this.demoRunId);
    }
    this.demoTime = clamp(targetDemoTime, 0, this.demoConfig.duration);
    const targetSim = integrateDemoSimTime(this.demoConfig.slowMo, this.demoTime);
    const FIXED = 1 / 60;
    while (this.demoSimAccum + 1e-5 < targetSim) {
      const stepDt = Math.min(FIXED, targetSim - this.demoSimAccum);
      this._stepWorldFixed(stepDt);
      this.demoSimAccum += stepDt;
    }
    const pose = interpolateKeyframes(this.demoConfig.camKeys, this.demoTime);
    this.camera.setPose(pose.target, pose.eye, pose.fov);
  }

  _stepWorldFixed(dt) {
    // Fire scheduled events deterministically by simTime
    for (let i = 0; i < this.activeEvents.length; i++) {
      const ev = this.activeEvents[i];
      if (!ev.fired && this.world.simTime >= ev.at) {
        ev.fired = true;
        ev.fn();
      }
    }
    this.world.step(dt, 14);
  }

  step(dt) {
    if (this.demoConfig) {
      this.seekDemoTime(this.demoTime + dt);
      return this.demoTime >= this.demoConfig.duration;
    }
    this._stepWorldFixed(clamp(dt, 0.001, 1 / 30));
    return false;
  }

  render(encoder, width, height, hdrTex, hdrView) {
    this.renderer.ensureSize(width, height);
    this.camera.update(width / Math.max(1, height));
    this.renderer.renderToHDR(encoder, this.camera, this.world, hdrTex, hdrView);
  }

  getTelemetry() {
    const hero = this.world.jellies[0];
    if (!hero) return { main: '四面体软体', sub: '--' };
    const totalTets = this.world.jellies.reduce((s, j) => s + j.tetCount, 0);
    const totalCracks = this.world.jellies.reduce((s, j) => s + j.brokenCount, 0);
    const chunks = this.world.jellies.reduce((s, j) => s + j.componentCount, 0);
    return {
      main: totalCracks > 0 ? `四面体 ${totalTets} · 碎块 ${chunks}` : `四面体 ${totalTets} · 体积保恒`,
      sub: totalCracks > 0 ? `裂面 ${totalCracks}` : `球体 ${this.world.balls.length}`,
    };
  }
}
