// Demo scripts (4 runs) + DemoRunner (timeline, slow-mo, scripted camera) + videoExport interface.
import { V3 } from './engine/math.js';

export const FIXED_DT = 1 / 120;
const TABLE_TOP = 0.75;

// Camera keyframe interpolation (smoothstep between keys)
function sampleCamera(keys, t) {
  if (t <= keys[0].t) return { pos: keys[0].pos, target: keys[0].target };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { pos: last.pos, target: last.target };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t >= a.t && t < b.t) {
      let u = (t - a.t) / (b.t - a.t);
      u = u * u * (3 - 2 * u);
      const pos = [0, 0, 0], target = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        pos[c] = a.pos[c] + (b.pos[c] - a.pos[c]) * u;
        target[c] = a.target[c] + (b.target[c] - a.target[c]) * u;
      }
      return { pos, target };
    }
  }
  return { pos: last.pos, target: last.target };
}

export const DEMOS = {
  'jelly-center': {
    scene: 'jelly', duration: 7.0, resetMode: 'interactive',
    params: { softness: 0.6, toughness: 1.0, ballMass: 0.45, dropHeight: 0.5 },
    events: [
      { t: 0, fn: (scene) => {
        const j = scene.jellies[1];
        const top = scene.jellyTopY(j);
        scene._spawnBall({
          pos: [j.origin[0], top + 0.55, j.origin[2]],
          vel: [0, -1.2, 0], type: 'metal', massMul: 0.5,
        });
      } },
    ],
    slowmo: [{ t0: 0.28, t1: 1.95, scale: 0.35 }],
    camera: [
      { t: 0.0, pos: [2.3, 1.75, 3.1], target: [0.2, 1.15, 0.3] },
      { t: 0.45, pos: [1.45, 1.42, 2.15], target: [0.2, 1.08, 0.3] },
      { t: 2.1, pos: [1.6, 1.5, 2.4], target: [0.2, 1.02, 0.3] },
      { t: 4.6, pos: [3.1, 2.25, 4.1], target: [0.0, 1.0, 0.0] },
      { t: 7.0, pos: [3.3, 2.35, 4.3], target: [0.0, 1.0, 0.0] },
    ],
  },

  'jelly-multi': {
    scene: 'jelly', duration: 9.5, resetMode: 'interactive',
    params: { softness: 0.6, toughness: 0.94, ballMass: 0.6, dropHeight: 0.6 },
    events: [
      { t: 0, fn: (scene) => {
        const j = scene.jellies[1];
        const top = scene.jellyTopY(j);
        scene._spawnBall({ pos: [j.origin[0] - 0.12, top + 0.5, j.origin[2]], vel: [0, -1.5, 0], type: 'metal', massMul: 0.3 });
      } },
      { t: 0.95, fn: (scene) => {
        const j = scene.jellies[1];
        const top = scene.jellyTopY(j);
        scene._spawnBall({ pos: [j.origin[0] + 0.15, top + 0.7, j.origin[2] + 0.08], vel: [0, -1.5, 0], type: 'metal', massMul: 0.5 });
      } },
      { t: 1.9, fn: (scene) => {
        const j = scene.jellies[1];
        const top = scene.jellyTopY(j);
        scene._spawnBall({ pos: [j.origin[0], top + 0.95, j.origin[2] - 0.06], vel: [0, -1.5, 0], type: 'metal', massMul: 0.7 });
      } },
    ],
    slowmo: [{ t0: 2.15, t1: 3.7, scale: 0.4 }],
    camera: [
      { t: 0.0, pos: [2.3, 1.8, 3.2], target: [0.2, 1.1, 0.3] },
      { t: 1.2, pos: [1.6, 1.55, 2.5], target: [0.2, 1.05, 0.3] },
      { t: 2.6, pos: [1.3, 1.45, 2.1], target: [0.2, 1.0, 0.3] },
      { t: 4.5, pos: [2.2, 1.9, 3.4], target: [0.2, 0.95, 0.3] },
      { t: 9.5, pos: [2.8, 2.1, 3.9], target: [0.2, 0.95, 0.3] },
    ],
  },

  'jelly-offset': {
    scene: 'jelly', duration: 7.5, resetMode: 'interactive',
    params: { softness: 0.5, toughness: 0.9, ballMass: 0.5, dropHeight: 0.5 },
    events: [
      { t: 0, fn: (scene) => {
        // a stone ball resting on the table for the rolling ball to hit
        scene._spawnBall({ pos: [2.35, TABLE_TOP + 0.19, 0.55], vel: [0, 0, 0], type: 'stone', massMul: 0.8 });
        // offset impact ball: off-center, angled velocity toward jelly C
        const j = scene.jellies[2];
        const top = scene.jellyTopY(j);
        scene._spawnBall({
          pos: [j.origin[0] - 0.75, top + 0.55, j.origin[2] + 0.5],
          vel: [1.7, -1.4, -0.9], type: 'metal', massMul: 0.45,
        });
      } },
    ],
    slowmo: [{ t0: 0.30, t1: 1.60, scale: 0.4 }],
    camera: [
      { t: 0.0, pos: [3.4, 1.6, 2.6], target: [1.5, 1.0, -0.2] },
      { t: 0.5, pos: [2.9, 1.4, 2.0], target: [1.5, 0.95, -0.2] },
      { t: 2.2, pos: [3.1, 1.45, 2.3], target: [1.7, 0.9, -0.1] },
      { t: 4.5, pos: [3.6, 1.8, 3.0], target: [1.6, 0.9, -0.1] },
      { t: 7.5, pos: [3.8, 1.9, 3.2], target: [1.6, 0.9, -0.1] },
    ],
  },

  'tank-full': {
    scene: 'tank', duration: 19.5, resetMode: 'demo',
    events: [
      { t: 0.3, fn: (scene) => scene.releaseAll() },
      { t: 5.0, fn: (scene) => scene.setPaddle(true, 0.05, 0.5) },
      { t: 8.0, fn: (scene) => scene.setPaddle(true, 0.09, 0.55) },
      { t: 11.0, fn: (scene) => scene.setPaddle(true, 0.13, 0.62) },
      { t: 13.2, fn: (scene) => scene.setPaddle(true, 0.155, 0.72) },
      { t: 14.6, fn: (scene) => scene.setPaddle(false) },
    ],
    slowmo: [{ t0: 10.6, t1: 12.6, scale: 0.5 }],
    camera: [
      { t: 0.0, pos: [5.2, 3.2, 6.6], target: [2.4, 0.9, 0.9] },
      { t: 3.5, pos: [4.6, 2.6, 5.6], target: [2.4, 0.95, 0.9] },
      { t: 7.0, pos: [3.6, 1.7, 4.4], target: [2.6, 1.0, 0.9] },
      { t: 10.5, pos: [4.4, 1.5, 3.6], target: [3.4, 1.05, 0.9] },
      { t: 13.5, pos: [5.9, 1.9, 3.4], target: [4.0, 1.1, 0.9] },
      { t: 16.5, pos: [5.0, 2.6, 5.8], target: [2.6, 1.0, 0.9] },
      { t: 19.5, pos: [4.8, 2.9, 6.2], target: [2.4, 0.95, 0.9] },
    ],
  },
};

export const RUN_ORDER = ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'];

export class DemoRunner {
  constructor(app) {
    this.app = app;
    this.demo = null;
    this.runId = null;
    this.demoTime = 0;
    this.eventIdx = 0;
    this.scene = null;
    this.active = false;
  }

  start(runId) {
    const demo = DEMOS[runId];
    if (!demo) throw new Error('unknown demo: ' + runId);
    this.demo = demo;
    this.runId = runId;
    this.demoTime = 0;
    this.eventIdx = 0;
    this.scene = this.app.scenes[demo.scene];
    this.scene.paused = false;
    this.scene.slowmo = false;
    this.scene.reset(demo.resetMode || 'demo');
    if (demo.params && this.scene.setParams) this.scene.setParams(demo.params);
    this.active = true;
    this._fireEvents(0);
    this._updateCamera();
  }

  stop() {
    this.active = false;
    this.demo = null;
  }

  _timeScale() {
    const windows = this.demo.slowmo || [];
    for (const w of windows) {
      if (this.demoTime >= w.t0 && this.demoTime < w.t1) return w.scale;
    }
    return 1.0;
  }

  _fireEvents(upTo) {
    const evs = this.demo.events || [];
    while (this.eventIdx < evs.length && evs[this.eventIdx].t <= upTo + 1e-9) {
      evs[this.eventIdx].fn(this.scene, this);
      this.eventIdx++;
    }
  }

  step() {
    const scale = this._timeScale();
    this.scene.step(FIXED_DT);
    this.demoTime += FIXED_DT / scale;
    this._fireEvents(this.demoTime);
    this._updateCamera();
  }

  advanceTo(target) {
    let guard = 0;
    while (this.demoTime < target - 1e-9 && guard++ < 200000) this.step();
  }

  updateRealtime(realDt) {
    if (!this.active) return;
    if (this.scene.resetting) return;
    let remaining = realDt;
    let guard = 0;
    while (remaining > 1e-9 && guard++ < 2000) {
      const scale = this._timeScale();
      const dtVideo = Math.min(remaining, FIXED_DT / scale);
      this.step();
      remaining -= dtVideo;
      if (this.demoTime >= this.demo.duration) break;
    }
    if (this.demoTime >= this.demo.duration) {
      this.app.endDemoPlayback();
    }
  }

  _updateCamera() {
    if (!this.demo || !this.demo.camera) return;
    const cam = this.app.camera;
    const { pos, target } = sampleCamera(this.demo.camera, this.demoTime);
    cam.setFrom(pos, target);
    cam.update(0, this.app.getAspect());
  }
}
