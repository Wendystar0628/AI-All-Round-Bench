// Scene 2 Controller: Wave Tank, Controls, and Deterministic 'tank-full' Demo Choreography

import { OrbitCamera, clamp, easeInOutCubic, lerp } from '../core/math.js';
import { TANK_GRID } from './shaders.js';
import { TankRenderer } from './renderer.js';
import { TankSimulator } from './sim.js';

export const TANK_DEMO_DURATION = 19.2; // <= 20s limit!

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

// Smooth slow-mo curve for 'tank-full': slow around initial plunge splash & peak breaking crest,
// brisk during wind-down calm settling so every second packs rich motion!
const TANK_SLOW_MO = [
  { t0: 0.00, t1: 0.18, s0: 1.0, s1: 1.0 },
  { t0: 0.18, t1: 1.35, s0: 0.42, s1: 0.56 },
  { t0: 1.35, t1: 2.95, s0: 1.08, s1: 1.18 },
  { t0: 2.95, t1: 7.40, s0: 1.10, s1: 1.10 },
  { t0: 7.40, t1: 10.60, s0: 0.48, s1: 0.60 },
  { t0: 10.60, t1: 13.80, s0: 1.15, s1: 1.30 },
  { t0: 13.80, t1: 19.20, s0: 1.75, s1: 2.35 },
];

function integrateTankSimTime(demoTime) {
  let simT = 0;
  let t = 0;
  while (t < demoTime) {
    let nextT = demoTime;
    let scale = 1.0;
    for (let i = 0; i < TANK_SLOW_MO.length; i++) {
      const s = TANK_SLOW_MO[i];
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

const TANK_CAM_KEYS = [
  // Phase 1: Establish full wave flume + plunging multi-density spheres + splash crowns & bubbles
  { t: 0.0, target: [3.20, 0.88, 0.86], eye: [2.85, 2.02, 7.45], fov: 39 * Math.PI / 180 },
  { t: 3.1, target: [3.08, 0.84, 0.86], eye: [2.78, 1.58, 6.95], fov: 39 * Math.PI / 180 },
  // Phase 2: Glide closer yet wide enough to keep BOTH breaking crest AND dynamic 3-layer spheres framed!
  { t: 7.0, target: [3.45, 0.96, 0.84], eye: [3.05, 1.56, 6.20], fov: 39 * Math.PI / 180 },
  { t: 10.2, target: [3.65, 0.96, 0.84], eye: [3.35, 1.60, 6.35], fov: 39 * Math.PI / 180 },
  // Phase 3: Pull back cleanly to capture far-wall slap, reflection interference & return flow
  { t: 13.6, target: [3.35, 0.86, 0.86], eye: [2.95, 1.88, 7.35], fov: 39 * Math.PI / 180 },
  // Phase 4: Serene wide view settling into glassy calm tank with stratified density groups
  { t: 19.2, target: [3.20, 0.84, 0.86], eye: [2.85, 1.82, 7.25], fov: 39 * Math.PI / 180 },
];

export class TankScene {
  constructor(device, sound) {
    this.device = device;
    this.sound = sound;
    this.sim = new TankSimulator(device, sound);
    this.renderer = new TankRenderer(device);
    this.camera = new OrbitCamera({
      target: [4.05, 0.82, 0.86],
      yaw: 0.08,
      pitch: 0.17,
      distance: 9.45,
      fov: 39 * Math.PI / 180,
      minDistance: 2.5,
      maxDistance: 16.0,
    });

    this.demoRunId = null;
    this.demoTime = 0;
    this.demoSimAccum = 0;
  }

  async init() {
    await this.sim.init();
    await this.renderer.init(this.sim);
  }

  reset() {
    this.demoRunId = null;
    this.sim.waveStrengthOverride = null;
    this.sim.reset('drop-above');
  }

  dropSpheres() {
    this.sim.dropSpheres();
  }

  setWaveEnabled(on) {
    this.sim.params.waveEnabled = !!on;
  }

  setWaveAmp(v) {
    this.sim.params.waveAmp = clamp(v, 0.08, 1.0);
  }

  setWaveFreq(v) {
    this.sim.params.waveFreq = clamp(v, 0.28, 1.25);
  }

  setGroupDensity(groupIdx, v) {
    if (groupIdx >= 0 && groupIdx < 5) {
      this.sim.params.densities[groupIdx] = clamp(v, 0.10, 3.20);
    }
  }

  startDemo() {
    this.demoRunId = 'tank-full';
    this.demoTime = 0;
    this.demoSimAccum = 0;
    // Reset to calm water with all 35 spheres already falling into frame 0!
    // Lower frequency progressive wave train grows cleanly from paddle & breaks right over the reef mound!
    this.sim.params.waveFreq = 0.62;
    this.sim.params.waveAmp = 0.94;
    this.sim.params.densities = [0.22, 0.58, 1.00, 1.48, 2.90];
    this.sim.waveStrengthOverride = 0.0;
    this.sim.reset('drop-above');
    const pose = interpolateKeyframes(TANK_CAM_KEYS, 0);
    this.camera.setPose(pose.target, pose.eye, pose.fov);
    return { duration: TANK_DEMO_DURATION };
  }

  stopDemo() {
    this.demoRunId = null;
    this.sim.waveStrengthOverride = null;
  }

  seekDemoTime(targetDemoTime) {
    if (!this.demoRunId) return;
    if (targetDemoTime < this.demoTime - 1e-6) {
      this.startDemo();
    }
    this.demoTime = clamp(targetDemoTime, 0, TANK_DEMO_DURATION);
    const targetSim = integrateTankSimTime(this.demoTime);
    const FIXED = 1 / 60;
    while (this.demoSimAccum + 1e-5 < targetSim) {
      const stepDt = Math.min(FIXED, targetSim - this.demoSimAccum);
      // Choreograph wavemaker amplitude smoothly over simTime:
      // 0..1.9s dramatic plunge splash & stratification -> 1.9..3.4s smooth ramp -> 3.4..8.6s shoaling breaking waves -> 8.6..9.5s stop -> glassy calm!
      const st = this.sim.simTime;
      let amp = 0.0;
      if (st >= 1.9 && st < 3.4) {
        amp = easeInOutCubic((st - 1.9) / 1.5) * 0.94;
      } else if (st >= 3.4 && st < 8.6) {
        amp = 0.94 + 0.05 * Math.sin((st - 3.4) * 1.1);
      } else if (st >= 8.6 && st < 9.5) {
        amp = (1.0 - easeInOutCubic((st - 8.6) / 0.9)) * 0.94;
      }
      this.sim.waveStrengthOverride = amp;
      this.sim.step(null, stepDt, 2);
      this.demoSimAccum += stepDt;
    }

    const pose = interpolateKeyframes(TANK_CAM_KEYS, this.demoTime);
    this.camera.setPose(pose.target, pose.eye, pose.fov);
  }

  step(dt) {
    if (this.demoRunId) {
      this.seekDemoTime(this.demoTime + dt);
      return this.demoTime >= TANK_DEMO_DURATION;
    }
    this.sim.step(null, clamp(dt, 0.001, 1 / 40), 2);
    return false;
  }

  render(encoder, width, height, hdrTex, hdrView) {
    this.renderer.ensureSize(width, height);
    this.camera.update(width / Math.max(1, height));
    this.renderer.renderToHDR(encoder, this.camera, this.sim, hdrTex, hdrView);
  }

  getTelemetry() {
    return {
      main: `FLIP ${(this.sim.waterCount / 1000).toFixed(0)}k · ${TANK_GRID.NX}×${TANK_GRID.NY}×${TANK_GRID.NZ}`,
      sub: this.sim.ampSmoothed > 0.05 ? `浪强 ${(this.sim.ampSmoothed * 100).toFixed(0)}%` : '静水',
    };
  }
}
