'use strict';
/* ---------------------------------------------------------------------------
   Demos: four scripted runs.
   - every run is driven by *demo time*; the simulation advances by
     demoDt * speed(t), so slow motion simply stretches a moment in the video
   - the same code path is used for live playback and for frame-by-frame export,
     which makes the exported frames independent of machine speed
--------------------------------------------------------------------------- */

const DEMO_SPEED_EPS = 1e-6;

function smooth(t) { return t * t * (3 - 2 * t); }

/* interpolate a camera track: [{t, pos, target, fov}] */
function trackAt(keys, t) {
  if (t <= keys[0].t) return keys[0];
  const last = keys[keys.length - 1];
  if (t >= last.t) return last;
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t < t) i++;
  const a = keys[i], b = keys[i + 1];
  const u = smooth(clamp((t - a.t) / Math.max(b.t - a.t, 1e-5), 0, 1));
  const pos = [0, 0, 0], target = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    pos[k] = a.pos[k] + (b.pos[k] - a.pos[k]) * u;
    target[k] = a.target[k] + (b.target[k] - a.target[k]) * u;
  }
  return { pos, target, fov: lerp(a.fov !== undefined ? a.fov : 0.7, b.fov !== undefined ? b.fov : 0.7, u) };
}

/* piecewise speed: [[t0, t1, speed], ...] with 1.0 outside */
function speedAt(segs, t) {
  for (const s of segs) {
    if (t >= s[0] && t < s[1]) {
      // ease in/out over 0.12 s at the borders so the ramp is not visible
      const e = 0.12;
      let k = s[2];
      if (t < s[0] + e) k = lerp(1, s[2], smooth((t - s[0]) / e));
      else if (t > s[1] - e) k = lerp(s[2], 1, smooth((s[1] - t) / e));
      return k;
    }
  }
  return 1;
}

const DEMO_RUNS = {
  'jelly-center': {
    scene: 1,
    duration: 8.0,
    speed: [[0.55, 1.75, 0.30]],
    cam: [
      { t: 0.00, pos: [2.60, 1.85, 3.35], target: [-0.45, 0.70, 0.10], fov: 0.62 },
      { t: 0.35, pos: [1.75, 1.50, 2.75], target: [-0.78, 0.66, 0.12], fov: 0.56 },
      { t: 0.70, pos: [1.20, 1.32, 2.35], target: [-0.86, 0.56, 0.12], fov: 0.52 },
      { t: 1.80, pos: [0.80, 1.18, 2.05], target: [-0.88, 0.44, 0.12], fov: 0.52 },
      { t: 4.00, pos: [0.15, 1.22, 2.10], target: [-0.88, 0.38, 0.12], fov: 0.55 },
      { t: 8.00, pos: [-0.50, 1.60, 2.75], target: [-0.86, 0.32, 0.12], fov: 0.62 },
    ],
  },
  'jelly-multi': {
    scene: 1,
    duration: 10.0,
    speed: [[0.85, 2.1, 0.32], [3.35, 4.3, 0.55], [6.55, 8.3, 0.28]],
    cam: [
      { t: 0.0, pos: [2.15, 1.55, 2.85], target: [-0.72, 0.60, 0.12], fov: 0.60 },
      { t: 0.9, pos: [1.30, 1.25, 2.30], target: [-0.86, 0.56, 0.12], fov: 0.54 },
      { t: 2.2, pos: [0.70, 1.12, 1.95], target: [-0.86, 0.48, 0.12], fov: 0.52 },
      { t: 4.0, pos: [0.35, 1.22, 2.10], target: [-0.86, 0.44, 0.12], fov: 0.54 },
      { t: 6.6, pos: [0.65, 1.10, 1.90], target: [-0.86, 0.44, 0.12], fov: 0.50 },
      { t: 8.4, pos: [0.05, 1.20, 2.10], target: [-0.86, 0.38, 0.12], fov: 0.56 },
      { t: 10.0, pos: [-0.55, 1.50, 2.70], target: [-0.86, 0.32, 0.12], fov: 0.62 },
    ],
  },
  'jelly-offset': {
    scene: 1,
    duration: 8.0,
    speed: [[0.95, 2.3, 0.34], [3.2, 4.2, 0.55]],
    cam: [
      { t: 0.00, pos: [2.45, 1.58, 2.70], target: [0.25, 0.60, -0.30], fov: 0.60 },
      { t: 0.50, pos: [1.70, 1.22, 2.10], target: [0.38, 0.55, -0.42], fov: 0.52 },
      { t: 1.20, pos: [1.42, 1.06, 1.85], target: [0.60, 0.44, -0.30], fov: 0.50 },
      { t: 2.40, pos: [1.68, 1.06, 1.95], target: [1.02, 0.30, 0.04], fov: 0.52 },
      { t: 5.00, pos: [2.05, 1.22, 2.20], target: [1.05, 0.26, 0.22], fov: 0.56 },
      { t: 8.00, pos: [2.55, 1.52, 2.60], target: [0.80, 0.34, 0.05], fov: 0.62 },
    ],
  },
  'tank-full': {
    scene: 2,
    duration: 20.0,
    speed: [],
    cam: [
      { t: 0.0, pos: [2.60, 2.20, 3.95], target: [1.00, 0.35, 0.43], fov: 0.52 },
      { t: 2.4, pos: [2.20, 1.95, 3.55], target: [1.00, 0.38, 0.43], fov: 0.48 },
      { t: 4.6, pos: [1.95, 1.80, 3.35], target: [0.95, 0.40, 0.43], fov: 0.46 },
      { t: 7.4, pos: [1.65, 1.78, 3.30], target: [0.95, 0.42, 0.43], fov: 0.48 },
      { t: 10.4, pos: [1.25, 1.85, 3.40], target: [0.95, 0.42, 0.43], fov: 0.50 },
      { t: 13.6, pos: [0.80, 1.75, 3.25], target: [0.90, 0.40, 0.43], fov: 0.48 },
      { t: 16.4, pos: [1.50, 1.95, 3.55], target: [1.00, 0.38, 0.43], fov: 0.50 },
      { t: 20.0, pos: [2.40, 2.15, 3.95], target: [1.00, 0.36, 0.43], fov: 0.53 },
    ],
  },
};

class Demos {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.runId = null;
    this.t = 0;
    this.fps = 30;
    this.cameraOverride = true;
    this.exporting = false;
  }

  /* ------------------------------------------------------------ playback */
  play(id) {
    const def = DEMO_RUNS[id];
    if (!def) return;
    this.app.audio.ensure();
    if (this.app.sceneId !== def.scene) this.app.setScene(def.scene);
    this.runId = id;
    this.def = def;
    this.active = true;
    this.t = 0;
    this.app.paused = false;
    this.app.timeScale = 1;
    this.app.camMode = 'demo';
    this.cameraOverride = true;
    this.simT = 0;
    this.resetRun();
    if (this.app.ui) this.app.ui.setPlaying(id);
  }

  stop() {
    this.active = false;
    this.runId = null;
    this.cameraOverride = false;
    this.app.camMode = 'free';
    if (this.app.ui) this.app.ui.setPlaying(null);
  }

  resetRun() {
    const app = this.app;
    const id = this.runId;
    app.shakeAmt = 0;
    if (id.startsWith('jelly')) {
      const s = app.scene1;
      s.reset();
      s.params.mass = 6.0;
      s.params.height = 1.0;
      s.params.radius = 0.11;
      if (id === 'jelly-center') {
        s.setParam('softness', 0.55);
        s.setParam('toughness', 0.62);
        s.jellies[0].softness = 0.60;
        s.jellies[0].toughness = 0.62;
        this.ballPlan = [{ t: 0.05, jelly: 0, mass: 6.0, h: 1.50, ox: 0, oz: 0, vx: 0, vz: 0, r: 0.125 }];
      } else if (id === 'jelly-multi') {
        s.setParam('softness', 0.62);
        s.setParam('toughness', 0.26);
        s.jellies[0].softness = 0.64;
        s.jellies[0].toughness = 0.20;
        this.ballPlan = [
          { t: 0.15, jelly: 0, mass: 3.4, h: 0.95, ox: 0.02, oz: -0.02, vx: 0, vz: 0, r: 0.105 },
          { t: 3.05, jelly: 0, mass: 5.2, h: 1.15, ox: -0.03, oz: 0.03, vx: 0, vz: 0, r: 0.115 },
          { t: 6.25, jelly: 0, mass: 10.5, h: 1.45, ox: 0.01, oz: 0.0, vx: 0, vz: 0, r: 0.135 },
        ];
      } else {
        s.setParam('softness', 0.45);
        s.setParam('toughness', 0.70);
        s.jellies[1].softness = 0.58;
        s.jellies[1].toughness = 0.80;
        this.ballPlan = [{ t: 0.10, jelly: 1, mass: 5.4, px: -0.22, py: 0.62, pz: -0.40, vx: 2.15, vy: -0.25, vz: 0.30, r: 0.118 }];
      }
      this.spawned = 0;
      // put the camera at key 0 immediately
      const k = trackAt(this.def.cam, 0);
      app.R.cam.set(k.pos, k.target, k.fov);
      app.R.cam.snap();
    } else {
      const s = app.scene2;
      s.reset();
      s.setWaving(false);
      s.setWaveAmp(0.02);
      s.setWaveFreq(0.55);
      s.fluid.params.restLevel = 0.42;
      s.fluid.numBalls = 0;
      s.fluid.writeParams();
      this.ballPlan = null;
      const k = trackAt(this.def.cam, 0);
      app.R.cam.set(k.pos, k.target, k.fov);
      app.R.cam.snap();
    }
  }

  /* --------------------------------------------------------------- update */
  update(dtReal) {
    if (!this.active) return;
    this.t += Math.min(dtReal, 0.05);
    this.advanceTo(this.t, false);
    if (this.t >= this.def.duration) this.finish();
  }

  finish() {
    this.active = false;
    this.cameraOverride = false;
    this.app.camMode = 'free';
    if (this.app.ui) this.app.ui.setPlaying(null);
  }

  // advance the simulation from the current state to demo time `target`
  advanceTo(target, snapCam) {
    const def = this.def;
    // spawn balls whose time has come
    if (this.ballPlan) {
      for (; this.spawned < this.ballPlan.length; this.spawned++) {
        const b = this.ballPlan[this.spawned];
        if (b.t > target) break;
        this.spawnBall(b);
      }
    }
    let remaining = target - this.simT;
    if (!(remaining > 0)) { this.simT = target; return; }
    // integrate in fixed substeps so the result does not depend on frame rate
    const maxH = 1 / 120;
    let guard = 0;
    while (remaining > 1e-9 && guard++ < 400) {
      const td = this.simT;
      const sp = speedAt(def.speed, td);
      const h = Math.min(maxH, remaining);
      this.stepSim(h * sp);
      this.simT += h;
      remaining -= h;
    }
    this.simT = target;
    this.applyParams(target);
    this.applyCamera(target, snapCam);
  }

  stepSim(dt) {
    if (dt <= 0) return;
    this.app.scene.update(dt);
  }

  applyParams(t) {
    if (!this.def) return;
    if (this.runId === 'tank-full') {
      const s = this.app.scene2;
      // balls enter the water over the first ~2.6 s
      const n = clamp(Math.floor((t - 0.25) / 0.115), 0, 20);
      if (n !== s.fluid.numBalls) { s.fluid.numBalls = n; s.fluid.writeParams(); }
      // wave machine: gentle swell -> steep breaking waves -> calm
      let amp = 0.0, freq = 0.55, on = false;
      if (t > 2.6 && t < 16.2) {
        on = true;
        if (t < 5.0) { amp = lerp(0.018, 0.032, smooth((t - 2.6) / 2.4)); freq = 0.55; }
        else if (t < 9.0) { amp = lerp(0.032, 0.062, smooth((t - 5.0) / 4.0)); freq = lerp(0.55, 0.80, smooth((t - 5.0) / 4.0)); }
        else if (t < 13.5) { amp = lerp(0.062, 0.125, smooth((t - 9.0) / 4.5)); freq = lerp(0.80, 1.10, smooth((t - 9.0) / 4.5)); }
        else { amp = lerp(0.125, 0.060, smooth((t - 13.5) / 2.7)); freq = lerp(1.10, 0.85, smooth((t - 13.5) / 2.7)); }
      }
      s.fluid.params.waveAmp = amp;
      s.fluid.params.waveFreq = freq;
      s.fluid.params.waving = on;
      s.fluid.writeParams();
    }
  }

  applyCamera(t, snap) {
    const k = trackAt(this.def.cam, t);
    const cam = this.app.R.cam;
    if (snap) {
      V3.copy(cam.pos, k.pos);
      V3.copy(cam.target, k.target);
      cam.fov = k.fov;
      V3.copy(cam.desPos, k.pos);
      V3.copy(cam.desTarget, k.target);
      cam.desFov = k.fov;
    } else {
      cam.set(k.pos, k.target, k.fov);
      cam.smooth = 10.0;
    }
  }

  spawnBall(b) {
    const s = this.app.scene1;
    const jelly = s.jellies[b.jelly];
    const top = s.jellyTop(jelly);
    const pos = (b.px !== undefined)
      ? [b.px, b.py, b.pz]
      : [jelly.pos0[0] + (b.ox || 0), top + (b.h || 1.0), jelly.pos0[2] + (b.oz || 0)];
    const ball = new Ball({
      p: pos,
      v: [b.vx || 0, b.vy || 0, b.vz || 0],
      r: b.r || 0.11,
      density: (b.mass || 6) / ((4 / 3) * Math.PI * Math.pow(b.r || 0.11, 3)),
      color: b.color || [0.74, 0.76, 0.80],
    });
    ball.metal = 1.0;
    ball.rough = 0.22;
    s.balls.push(ball);
  }

  progress() { return this.active ? clamp(this.t / this.def.duration, 0, 1) : 1; }

  /* ------------------------------------------------------------- export API */
  get api() {
    const self = this;
    return {
      runs: ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'],
      async begin(runId, opts) {
        const def = DEMO_RUNS[runId];
        if (!def) throw new Error('unknown run ' + runId);
        const fps = Math.max(1, Math.round((opts && opts.fps) || 30));
        self.exporting = true;
        self.app.exporting = true;
        document.body.classList.add('exporting');
        self.fps = fps;
        self.runId = runId;
        self.def = def;
        self.active = true;
        self.t = 0;
        self.simT = 0;
        self.app.paused = false;
        self.app.timeScale = 1;
        if (self.app.sceneId !== def.scene) self.app.setScene(def.scene);
        self.resetRun();
        self.app.render();
        return { frames: Math.max(1, Math.round(def.duration * fps)) };
      },
      async frame(i) {
        const target = i / self.fps;
        self.t = target;
        self.advanceTo(target, true);
        self.app.render();
        await self.app.gfx.device.queue.onSubmittedWorkDone();
      },
      end() {
        self.exporting = false;
        self.app.exporting = false;
        document.body.classList.remove('exporting');
        self.active = false;
        self.cameraOverride = false;
        self.app.camMode = 'free';
        self.app.lastT = performance.now() * 0.001;
        if (self.app.ui) self.app.ui.setPlaying(null);
      },
    };
  }
}
