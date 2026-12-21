// The two demonstration laboratories: tetrahedral jelly impact stage and GPU wave tank.
import {
  mat4Identity, mat4Translation, mat4FromPosQuatScale, sampleKeyframes, clamp, lerp, smoothstep,
} from './math.js';
import {
  createCylinder, createDisc, createGroundQuad, createBox, createTerrainMesh, createGlassPanels,
} from './geometry.js';
import { TANK, DENSITY_GROUPS, terrainH } from './config.js';
import { JellyWorld, JELLY_DEFS, TABLE_Y } from './jelly.js';
import { WaterSim } from './water.js';

export const RUN_ORDER = ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'];
export const RUN_INFO = {
  'jelly-center': { title: '正中单击', en: 'DEAD-CENTER DROP', desc: '重球正中砸落，果冻包裹回弹', duration: 7, scene: 'jelly' },
  'jelly-multi': { title: '连击', en: 'TRIPLE STRIKE', desc: '三连重击叠加，最后一击砸裂', duration: 9, scene: 'jelly' },
  'jelly-offset': { title: '偏击', en: 'OFFSET HIT', desc: '偏心撞击，倾斜滑移后滚落', duration: 7, scene: 'jelly' },
  'tank-full': { title: '风浪', en: 'RISING SWELL', desc: '多密度球入水，造浪直至破碎', duration: 20, scene: 'tank' },
};

export class TimeWarp {
  constructor(duration, segments) {
    this.duration = duration;
    this.segments = segments;
    this.totalSim = this.simAt(duration);
  }
  simAt(t) {
    t = clamp(t, 0, this.duration);
    let sim = 0;
    for (const [t0, t1, scale] of this.segments) {
      if (t <= t0) break;
      sim += (Math.min(t, t1) - t0) * scale;
      if (t <= t1) break;
    }
    return sim;
  }
}

const IDENTITY = mat4Identity();

function modelT(x, y, z) { return mat4Translation(x, y, z); }

// ---------------------------------------------------------------------------
//  Scene 1: heavy balls vs. volumetric jellies
// ---------------------------------------------------------------------------
const JELLY_CENTER_CAMERA = [
  [0, { yaw: 0.22, pitch: 0.21, dist: 5.1, fov: 33, target: [-1.07, 1.32, 0.03] }],
  [0.36, { yaw: 0.28, pitch: 0.18, dist: 4.3, fov: 33, target: [-1.07, 1.05, 0.03] }],
  [0.62, { yaw: 0.34, pitch: 0.14, dist: 3.25, fov: 33, target: [-1.07, 0.80, 0.03] }],
  [1.02, { yaw: 0.40, pitch: 0.12, dist: 2.98, fov: 33, target: [-1.07, 0.72, 0.03] }],
  [1.65, { yaw: 0.43, pitch: 0.15, dist: 3.35, fov: 33, target: [-1.06, 0.93, 0.03] }],
  [2.55, { yaw: 0.40, pitch: 0.20, dist: 4.35, fov: 33, target: [-1.0, 1.02, 0.02] }],
  [3.85, { yaw: 0.32, pitch: 0.26, dist: 5.6, fov: 33, target: [-0.55, 0.86, 0.02] }],
  [5.72, { yaw: 0.28, pitch: 0.27, dist: 6.7, fov: 33, target: [-0.18, 0.82, 0.01] }],
];

const JELLY_MULTI_CAMERA = [
  [0, { yaw: 0.30, pitch: 0.22, dist: 5.9, fov: 33, target: [0.88, 1.24, 0.06] }],
  [0.46, { yaw: 0.34, pitch: 0.18, dist: 4.6, fov: 33, target: [1.09, 1.02, 0.07] }],
  [0.85, { yaw: 0.38, pitch: 0.15, dist: 4.0, fov: 33, target: [1.09, 0.88, 0.07] }],
  [1.22, { yaw: 0.43, pitch: 0.12, dist: 3.45, fov: 33, target: [1.09, 0.78, 0.07] }],
  [1.72, { yaw: 0.40, pitch: 0.17, dist: 3.85, fov: 33, target: [1.07, 0.7, 0.07] }],
  [2.8, { yaw: 0.34, pitch: 0.24, dist: 4.8, fov: 33, target: [0.99, 0.6, 0.06] }],
  [4.8, { yaw: 0.30, pitch: 0.27, dist: 5.9, fov: 33, target: [0.76, 0.6, 0.05] }],
  [7.43, { yaw: 0.26, pitch: 0.28, dist: 6.9, fov: 33, target: [0.48, 0.6, 0.04] }],
];

const JELLY_OFFSET_CAMERA = [
  [0, { yaw: 0.34, pitch: 0.22, dist: 5.2, fov: 33, target: [0.06, 1.18, -0.05] }],
  [0.42, { yaw: 0.37, pitch: 0.18, dist: 4.25, fov: 33, target: [0.08, 0.98, 0.0] }],
  [0.66, { yaw: 0.41, pitch: 0.15, dist: 3.65, fov: 33, target: [0.10, 0.82, 0.04] }],
  [0.98, { yaw: 0.44, pitch: 0.16, dist: 3.85, fov: 33, target: [-0.10, 0.64, 0.02] }],
  [1.36, { yaw: 0.44, pitch: 0.18, dist: 3.8, fov: 33, target: [-0.34, 0.48, -0.05] }],
  [1.95, { yaw: 0.43, pitch: 0.21, dist: 4.3, fov: 33, target: [-0.38, 0.42, -0.08] }],
  [3.15, { yaw: 0.39, pitch: 0.23, dist: 4.9, fov: 33, target: [-0.25, 0.46, -0.02] }],
  [6.08, { yaw: 0.32, pitch: 0.26, dist: 5.8, fov: 33, target: [-0.08, 0.58, 0.04] }],
];

export const JELLY_RUNS = {
  'jelly-center': {
    duration: 7,
    segments: [[0, 0.25, 1.0], [0.25, 2.4, 0.4], [2.4, 7, 1.0]],
    overrides: { amber: { softness: 0.28, toughness: 0.97 } },
    drops: [{ at: 0, body: 0, mass: 9.0, height: 1.55, ox: 0.04, oz: 0.02, vx: 0.22, vz: 0.10 }],
    targetBody: 0,
    camera: JELLY_CENTER_CAMERA,
  },
  'jelly-multi': {
    duration: 9,
    segments: [[0, 0.46, 1.0], [0.46, 3.0, 0.38], [3.0, 9, 1.0]],
    overrides: { berry: { softness: 0.70, toughness: 0.55 } },
    drops: [
      { at: 0, body: 2, mass: 4.0, height: 1.1 },
      { at: 0.32, body: 2, mass: 6.5, height: 1.3, ox: 0.02, oz: -0.015 },
      { at: 0.64, body: 2, mass: 10.0, height: 1.65, ox: -0.015, oz: 0.02 },
    ],
    targetBody: 2,
    camera: JELLY_MULTI_CAMERA,
  },
  'jelly-offset': {
    duration: 7,
    segments: [[0, 0.30, 1.0], [0.30, 1.9, 0.42], [1.9, 7, 1.0]],
    overrides: { lime: { softness: 0.36, toughness: 1.0 } },
    drops: [{ at: 0, body: 1, mass: 8.0, height: 1.45, ox: 0.29, oz: 0.20, vx: 0.30, vz: 0.14 }],
    targetBody: 1,
    camera: JELLY_OFFSET_CAMERA,
  },
};

function massToRadius(mass) {
  return clamp(0.118 + 0.062 * Math.cbrt(mass / 8), 0.145, 0.235);
}

export class JellyScene {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'jelly';
    this.audio = ctx.audio;
    const r = ctx.renderer;
    r.registerMesh('jellyFloor', createGroundQuad(70, 70, -0.62));
    r.registerMesh('jellyTableTop', createCylinder(2.85, 2.85, 0.16, 104, true, true));
    r.registerMesh('jellyTableRim', createCylinder(2.84, 2.84, 0.06, 104, false, true));
    r.registerMesh('jellyPedestal', createCylinder(1.68, 1.96, 0.44, 80, true, true));
    r.registerMesh('jellyCoaster', createDisc(0.79, 80));

    this.world = new JellyWorld();
    this.world.onEvent = (evt) => this._onEvent(evt);
    this.silent = false;
    this.bodyParams = {};
    for (const b of this.world.bodies) this.bodyParams[b.id] = { softness: b.baseSoftness, toughness: b.baseToughness };
    this.selected = 0;
    this.ballMass = 9.0;
    this.dropHeight = 1.55;
    this.orbit = { target: [-0.12, 0.76, 0.02], dist: 8.9, yaw: 0.30, pitch: 0.255, fov: 33 };
    this.defaultOrbit = { ...this.orbit, target: [...this.orbit.target] };
    this.runMode = null;
    this.warp = null;
    this.demoTime = 0;
    this.viewTime = 0;
    this.ticks = 0;
    this.acc = 0;
    this.pendingDrops = [];
    this.runDuration = 0;
    this._cachedModels = {
      table: modelT(0, -0.08, 0),
      tableRim: modelT(0, 0.03, 0),
      pedestal: modelT(0, -0.39, 0),
      floors: IDENTITY,
    };
    this.coasterModels = JELLY_DEFS.map((d) => modelT(d.x, TABLE_Y - 0.003, d.z));
    this.light = {
      dir: [-0.42, 0.84, 0.50], target: [-0.05, 0.55, 0.03], extent: 3.55,
      keyColor: [1.0, 0.82, 0.62], keyIntensity: 4.9,
      fillDir: [0.72, 0.34, -0.46], fillColor: [0.24, 0.62, 1.0], fillIntensity: 1.8,
      rimDir: [-0.55, 0.24, -0.80], rimColor: [0.40, 0.48, 1.0], rimIntensity: 1.85,
      skyZenith: [0.012, 0.022, 0.040], skyHorizon: [0.032, 0.056, 0.080], skyGround: [0.004, 0.007, 0.011],
    };
    this.post = { exposure: 1.12, bloom: 0.32, vignette: 0.36 };
    this.resetInteractive();
  }

  _chromeMaterial() {
    return { color: [0.84, 0.86, 0.90], metallic: 1.0, roughness: 0.12, kind: 0, extra: [0, 0, 0, 0] };
  }

  _addProps() {
    this.world.addBall({
      x: 0.45, y: TABLE_Y + 0.145, z: 0.56, radius: 0.145, mass: 2.8, isProp: true,
      material: { color: [1.0, 0.67, 0.25], metallic: 1.0, roughness: 0.17, kind: 0, extra: [0, 0, 0, 0] },
    });
    this.world.addBall({
      x: -1.82, y: TABLE_Y + 0.135, z: 0.56, radius: 0.135, mass: 2.4, isProp: true,
      material: { color: [0.10, 0.12, 0.15], metallic: 0.55, roughness: 0.24, kind: 0, extra: [0, 0, 0, 0] },
    });
  }

  _setSelectedVisual(idx) {
    for (let i = 0; i < this.world.bodies.length; i++) this.world.bodies[i].selected = i === idx;
  }

  resetInteractive() {
    this.runMode = null;
    this.warp = null;
    this.silent = false;
    this.world.resetBodies(this.bodyParams);
    this.world.time = 0;
    this.ticks = 0; this.acc = 0;
    this.pendingDrops = [];
    this.demoTime = 0; this.viewTime = 0;
    this._addProps();
    this._setSelectedVisual(this.selected);
  }

  resetCamera() {
    this.orbit = { ...this.defaultOrbit, target: [...this.defaultOrbit.target] };
  }

  selectBody(i) {
    if (this.runMode) return;
    this.selected = clamp(i, 0, this.world.bodies.length - 1);
    this._setSelectedVisual(this.selected);
  }

  setSoftness(v) {
    const b = this.world.bodies[this.selected];
    b.setSoftness(v);
    this.bodyParams[b.id].softness = b.softness;
  }
  setToughness(v) {
    const b = this.world.bodies[this.selected];
    b.setToughness(v);
    this.bodyParams[b.id].toughness = b.toughness;
  }
  setBallMass(v) { this.ballMass = clamp(v, 2, 28); }
  setDropHeight(v) { this.dropHeight = clamp(v, 0.6, 3.4); }

  prepareRun(runId) {
    const run = JELLY_RUNS[runId];
    if (!run) throw new Error('Unknown jelly run: ' + runId);
    this.runMode = runId;
    this.warp = new TimeWarp(run.duration, run.segments);
    this.runDuration = run.duration;
    this.world.resetBodies(run.overrides || {});
    this.world.time = 0;
    this.ticks = 0; this.acc = 0;
    this.pendingDrops = run.drops.map((d) => ({ ...d }));
    this.pendingDrops.sort((a, b) => a.at - b.at);
    this._addProps();
    this.demoTime = 0; this.viewTime = 0;
    this._setSelectedVisual(run.targetBody);
    this._flushPendingDrops();
  }

  endRun() {
    this.runMode = null;
    this.warp = null;
    this.pendingDrops = [];
  }

  _getTop(body) {
    // largest surviving piece
    let best = body.pieces[0];
    for (const p of body.pieces) if (p.radius * p.radius > best.radius * best.radius) best = p;
    let maxY = -Infinity;
    const bnd = best.boundaryIdx;
    for (let j = 0; j < bnd.length; j++) maxY = Math.max(maxY, best.pos[bnd[j] * 3 + 1]);
    let sx = 0, sz = 0, n = 0;
    for (let j = 0; j < bnd.length; j++) {
      const i = bnd[j] * 3;
      if (best.pos[i + 1] > maxY - 0.10) { sx += best.pos[i]; sz += best.pos[i + 2]; n++; }
    }
    if (n === 0) return { x: body.homeX, y: maxY, z: body.homeZ };
    return { x: sx / n, y: maxY, z: sz / n };
  }

  _spawnDrop(spec) {
    const body = this.world.bodies[spec.body ?? this.selected];
    const top = this._getTop(body);
    const mass = spec.mass ?? this.ballMass;
    const height = spec.height ?? this.dropHeight;
    const radius = spec.radius ?? massToRadius(mass);
    this.world.addBall({
      x: top.x + (spec.ox || 0),
      y: top.y + height + radius,
      z: top.z + (spec.oz || 0),
      vx: spec.vx || 0, vy: 0, vz: spec.vz || 0,
      radius, mass, material: this._chromeMaterial(), isProp: false,
    });
  }

  _flushPendingDrops() {
    while (this.pendingDrops.length && this.pendingDrops[0].at <= this.world.time + 1e-5) {
      this._spawnDrop(this.pendingDrops.shift());
    }
  }

  triggerImpact(mode) {
    if (this.runMode) return;
    const bodyIdx = this.selected;
    this.pendingDrops = [];
    this.world.balls = this.world.balls.filter((b) => b.isProp);
    const now = this.world.time;
    if (mode === 'center') {
      this.pendingDrops.push({ at: now, body: bodyIdx, mass: this.ballMass, height: this.dropHeight });
    } else if (mode === 'offset') {
      this.pendingDrops.push({ at: now, body: bodyIdx, mass: this.ballMass, height: this.dropHeight, ox: 0.30, oz: 0.20, vx: 0.30, vz: 0.14 });
    } else {
      const m = this.ballMass, h = this.dropHeight;
      this.pendingDrops.push(
        { at: now, body: bodyIdx, mass: m * 0.8, height: h * 0.82, ox: 0.0, oz: 0.0 },
        { at: now + 0.34, body: bodyIdx, mass: m * 1.0, height: h * 1.0, ox: 0.04, oz: -0.02 },
        { at: now + 0.68, body: bodyIdx, mass: m * 1.22, height: h * 1.16, ox: -0.03, oz: 0.03 },
      );
    }
    this._flushPendingDrops();
  }

  tick() {
    this._flushPendingDrops();
    this.world.step(1 / 120);
    this.ticks++;
  }

  advanceInteractive(dtSim) {
    if (this.runMode) return;
    this.acc += dtSim;
    const h = 1 / 120;
    let n = 0;
    while (this.acc >= h && n < 10) { this.tick(); this.acc -= h; n++; }
    if (this.acc > h * 6) this.acc = 0;
  }

  setDemoTime(t) {
    if (!this.runMode) return;
    this.demoTime = t;
    const simT = this.warp.simAt(t);
    this.viewTime = simT;
    const targetTicks = Math.floor(simT * 120 + 1e-6);
    let guard = 0;
    while (this.ticks < targetTicks && guard < 12000) { this.tick(); guard++; }
  }

  getRenderTime() { return this.runMode ? this.viewTime : this.world.time; }

  getCameraOrbit(aspect) {
    if (this.runMode) {
      const k = sampleKeyframes(JELLY_RUNS[this.runMode].camera, this.viewTime);
      return { ...k, target: [...k.target], aspect };
    }
    return { ...this.orbit, target: [...this.orbit.target], aspect };
  }

  getDraws() {
    const draws = [];
    draws.push({ meshKey: 'jellyFloor', model: IDENTITY, color: [0.035, 0.048, 0.068, 1], material: [0.0, 0.38, 5, 0], castShadow: false });
    draws.push({ meshKey: 'jellyPedestal', model: this._cachedModels.pedestal, color: [0.05, 0.065, 0.09, 1], material: [0.68, 0.27, 0, 0], castShadow: true });
    draws.push({ meshKey: 'jellyTableTop', model: this._cachedModels.table, color: [0.052, 0.067, 0.092, 1], material: [0.56, 0.15, 4, 0], castShadow: true });
    draws.push({ meshKey: 'jellyTableRim', model: this._cachedModels.tableRim, color: [0.12, 0.11, 0.10, 1], material: [0.8, 0.26, 0, 0], castShadow: false });
    const bodies = this.world.bodies;
    for (let bi = 0; bi < bodies.length; bi++) {
      const b = bodies[bi];
      draws.push({
        meshKey: 'jellyCoaster', model: this.coasterModels[bi], color: [...b.color, 1],
        material: [0.1, 0.35, 1, b.selected ? 1.65 : 0.85], castShadow: false,
      });
      for (const piece of b.pieces) {
        draws.push({
          piece, layer: 'jelly', color: [...b.color, 1], material: [0.1, 0.2, 0, 0],
          extra: [b.softness, b.seed * 0.1, 0, b.selected ? 1 : 0], castShadow: true,
        });
      }
    }
    for (const ball of this.world.balls) {
      if (!ball.active) continue;
      draws.push({
        meshKey: 'unitSphere', model: mat4FromPosQuatScale(ball.pos, ball.quat, ball.radius),
        color: [...ball.material.color, 1], material: [ball.material.metallic, ball.material.roughness, ball.material.kind || 0, 0],
        extra: ball.material.extra || [0, 0, 0, 0], castShadow: true,
      });
    }
    return draws;
  }

  _onEvent(evt) {
    if (this.silent || !this.audio) return;
    const pan = clamp((evt.point ? evt.point[0] : 0) / 2.2 * 0.5, -0.55, 0.55);
    if (evt.type === 'impact') {
      this.audio.trigger('impact', { strength: clamp(0.45 + evt.score * 0.34, 0.4, 1.5), pan });
      if (evt.score > 0.3) this.audio.trigger('boing', { strength: clamp(evt.score * 0.55, 0.25, 1.0), pan });
    } else if (evt.type === 'crack') {
      this.audio.trigger('crack', { severity: evt.severity, pan });
      this.audio.trigger('boing', { strength: 0.8, pan });
    } else if (evt.type === 'ballTable') {
      this.audio.trigger('ballTable', { strength: evt.speed, pan });
    } else if (evt.type === 'ballBall') {
      this.audio.trigger('ballBall', { strength: evt.speed, pan });
    }
  }

  // export / debug helpers
  getJellySurfaceInfo() {
    return this.world.bodies.map((b) => ({
      id: b.id, pieces: b.pieces.length, cracked: b.cracked, softness: b.softness, toughness: b.toughness,
      damage: b.damage,
      centers: b.pieces.map((p) => p.center.map((x) => +x.toFixed(3))),
    }));
  }
}

// ---------------------------------------------------------------------------
//  Scene 2: multi-density balls + GPU FLIP wave tank
// ---------------------------------------------------------------------------
const TANK_CAMERA = [
  [0, { yaw: 0.44, pitch: 0.24, dist: 7.4, fov: 34, target: [-0.15, 1.12, 0] }],
  [0.95, { yaw: 0.43, pitch: 0.20, dist: 6.25, fov: 34, target: [-0.22, 0.96, 0] }],
  [1.75, { yaw: 0.45, pitch: 0.17, dist: 5.9, fov: 34, target: [-0.10, 0.84, 0] }],
  [3.2, { yaw: 0.47, pitch: 0.21, dist: 6.7, fov: 34, target: [0.05, 0.74, 0] }],
  [5.6, { yaw: 0.44, pitch: 0.22, dist: 7.1, fov: 34, target: [0.2, 0.74, 0] }],
  [8.2, { yaw: 0.36, pitch: 0.21, dist: 6.7, fov: 34, target: [0.22, 0.75, 0] }],
  [10.3, { yaw: 0.30, pitch: 0.18, dist: 6.0, fov: 34, target: [0.18, 0.77, 0] }],
  [12.2, { yaw: 0.23, pitch: 0.16, dist: 5.8, fov: 34, target: [0.16, 0.78, 0] }],
  [14.4, { yaw: 0.33, pitch: 0.21, dist: 6.8, fov: 34, target: [0.08, 0.74, 0] }],
  [16.8, { yaw: 0.42, pitch: 0.23, dist: 7.4, fov: 34, target: [-0.05, 0.73, 0] }],
  [18.6, { yaw: 0.46, pitch: 0.23, dist: 7.6, fov: 34, target: [0.0, 0.73, 0] }],
];

export const TANK_RUN = {
  duration: 20,
  segments: [[0, 0.8, 1.0], [0.8, 1.9, 0.7], [1.9, 10.6, 1.0], [10.6, 13.4, 0.6], [13.4, 20, 1.0]],
  camera: TANK_CAMERA,
};

function tankWaveTarget(t) {
  if (t < 2.0) return 0.0;
  if (t < 3.6) return lerp(0.04, 0.34, smoothstep(2.0, 3.6, t));
  if (t < 5.4) return 0.34;
  if (t < 7.3) return lerp(0.34, 1.0, smoothstep(5.4, 7.3, t));
  if (t < 14.2) return 1.0;
  if (t < 14.9) return lerp(1.0, 0.0, smoothstep(14.2, 14.9, t));
  return 0.0;
}

export class TankScene {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'tank';
    this.hasWater = true;
    this.audio = ctx.audio;
    const r = ctx.renderer;
    const L = TANK.xmax - TANK.xmin, D = TANK.zmax - TANK.zmin, H = TANK.ymax - TANK.ymin;
    this.L = L; this.D = D; this.H = H;
    r.registerMesh('tankFloor', createGroundQuad(70, 70, -0.33));
    r.registerMesh('tankBase', createBox(L + 0.28, 0.272, D + 0.28));
    r.registerMesh('tankBaseSkirt', createBox(L + 0.40, 0.055, D + 0.40));
    r.registerMesh('tankBaseInlay', createBox(L + 0.30, 0.016, 0.018));
    r.registerMesh('tankPost', createBox(0.062, 1.41, 0.062));
    r.registerMesh('tankRailX', createBox(L + 0.135, 0.055, 0.066));
    r.registerMesh('tankRailZ', createBox(0.066, 0.055, D + 0.135));
    r.registerMesh('tankClamp', createBox(0.088, 0.088, 0.088));
    r.registerMesh('tankTerrain', createTerrainMesh());
    r.registerMesh('tankGlass', createGlassPanels());
    r.registerMesh('wmPaddle', createBox(0.075, 1.05, 1.46));
    r.registerMesh('wmTopStrip', createBox(0.087, 0.026, 1.46));
    r.registerMesh('wmStrut', createBox(0.058, 0.34, 0.10));
    r.registerMesh('wmCarriage', createBox(0.18, 0.10, 0.19));
    r.registerMesh('wmRail', createBox(1.62, 0.058, 0.074));
    r.registerMesh('wmTower', createBox(0.078, 1.24, 0.11));
    r.registerMesh('wmHousing', createBox(0.34, 0.58, 0.56));
    r.registerMesh('wmHousingCap', createBox(0.36, 0.04, 0.58));

    this.staticModels = {
      base: modelT(0, -0.148, 0),
      skirt: modelT(0, -0.255, 0),
      inlay: modelT(0, -0.078, (D + 0.28) / 2 + 0.006),
      railFixed: modelT(-2.03, 1.475, 0),
      tower: modelT(-2.72, 0.92, 0),
      housing: modelT(-2.62, -0.03, 0),
      housingCap: modelT(-2.62, 0.278, 0),
    };
    this.water = new WaterSim(ctx.device, ctx.queue);
    this.silent = false;
    this.densityValues = DENSITY_GROUPS.map((g) => g.density);
    this.userDensities = [...this.densityValues];
    this.waveAmpSlider = 0.58;
    this.waveFreqSlider = 0.65;
    this.waveOn = false;
    this.waveAmp = 0;
    this.wavePhase = 0;
    this.paddleX = TANK.paddleRest;
    this.paddleVel = 0;
    this.time = 0;
    this.ticks = 0;
    this.acc = 0;
    this.runMode = null;
    this.warp = null;
    this.demoTime = 0;
    this.viewTime = 0;
    this.runDuration = 0;
    this.splashQueue = [];
    this._lastCrashCycle = -1;
    this.orbit = { target: [0.0, 0.74, 0.0], dist: 8.9, yaw: 0.48, pitch: 0.225, fov: 34 };
    this.defaultOrbit = { ...this.orbit, target: [...this.orbit.target] };
    this.light = {
      dir: [-0.38, 0.86, 0.42], target: [0.0, 0.55, 0.0], extent: 3.95,
      keyColor: [1.0, 0.83, 0.64], keyIntensity: 4.8,
      fillDir: [0.72, 0.34, -0.46], fillColor: [0.24, 0.64, 1.0], fillIntensity: 1.9,
      rimDir: [-0.55, 0.26, -0.80], rimColor: [0.40, 0.50, 1.0], rimIntensity: 1.8,
      skyZenith: [0.012, 0.023, 0.041], skyHorizon: [0.031, 0.056, 0.081], skyGround: [0.004, 0.007, 0.011],
    };
    this.post = { exposure: 1.12, bloom: 0.34, vignette: 0.35 };
    this.waterLine = TANK.fill + 0.008;
    this.ready = false;
  }

  async init() {
    await this.water.init();
    this.ctx.renderer.setFluidParticles(this.water.particlesBuf, this.water.particleCount);
    this.ready = true;
    this.resetInteractive();
  }

  resetCamera() { this.orbit = { ...this.defaultOrbit, target: [...this.defaultOrbit.target] }; }

  resetInteractive() {
    this.runMode = null;
    this.warp = null;
    this.silent = false;
    this.time = 0; this.ticks = 0; this.acc = 0;
    this.demoTime = 0; this.viewTime = 0;
    this.waveOn = false; this.waveAmp = 0; this.wavePhase = 0;
    this.paddleX = TANK.paddleRest; this.paddleVel = 0;
    this.splashQueue = [];
    this._lastCrashCycle = -1;
    this.densityValues = [...this.userDensities];
    for (let g = 0; g < 4; g++) this.water.setDensity(g, this.userDensities[g]);
    this.water.resetAll(null);
  }

  setDensity(group, val) {
    val = clamp(val, 0.18, 3.2);
    this.densityValues[group] = val;
    this.userDensities[group] = val;
    this.water.setDensity(group, val);
  }

  setWaveAmp(v) { this.waveAmpSlider = clamp(v, 0, 1); }
  setWaveFreq(v) { this.waveFreqSlider = clamp(v, 0.4, 1.7); }
  setWaveOn(on) {
    this.waveOn = !!on;
    if (this.waveOn && this.waveAmp < 0.002) this.wavePhase = 0;
  }

  _scheduleSplashesFromProps() {
    this.splashQueue = [];
    for (let i = 0; i < this.water.ballCount; i++) {
      const rel = this.water.ballPropsCpu[i * 8 + 2];
      if (rel >= 1e8) continue;
      const y0 = this.water.ballInitCpu[i * 16 + 1];
      const r = this.water.ballInitCpu[i * 16 + 3];
      const targetY = TANK.fill + 0.01 + r * 0.35;
      const dy = y0 - targetY;
      const tf = Math.sqrt(Math.max(0.01, 2 * dy / 9.81));
      const density = this.water.ballPropsCpu[i * 8 + 0];
      const x = this.water.ballInitCpu[i * 16 + 0];
      this.splashQueue.push({
        at: rel + tf,
        x,
        strength: clamp(0.42 + density * 0.24 + (y0 - 1.5) * 0.22, 0.35, 1.15),
        density,
      });
    }
    this.splashQueue.sort((a, b) => a.at - b.at);
  }

  releaseBalls() {
    if (this.runMode) return;
    this.water.releaseBalls(this.time, 0.23);
    this._scheduleSplashesFromProps();
  }

  prepareRun(runId) {
    if (runId !== 'tank-full') throw new Error('Unknown tank run ' + runId);
    this.runMode = runId;
    this.warp = new TimeWarp(TANK_RUN.duration, TANK_RUN.segments);
    this.runDuration = TANK_RUN.duration;
    this.time = 0; this.ticks = 0; this.acc = 0;
    this.demoTime = 0; this.viewTime = 0;
    this.waveOn = true; this.waveAmp = 0; this.wavePhase = 0;
    this.paddleX = TANK.paddleRest; this.paddleVel = 0;
    this._lastCrashCycle = -1;
    for (let g = 0; g < 4; g++) {
      this.densityValues[g] = DENSITY_GROUPS[g].density;
      this.water.setDensity(g, DENSITY_GROUPS[g].density);
    }
    const times = [];
    for (let g = 0; g < 4; g++) {
      for (let lane = 0; lane < 3; lane++) {
        times[g * 3 + lane] = 0.05 + g * 0.30 + lane * 0.02;
      }
    }
    this.water.resetAll(times);
    this._scheduleSplashesFromProps();
  }

  endRun() { this.runMode = null; this.warp = null; }

  tick() {
    const dt = this.water.dt;
    let targetAmp, freq;
    if (this.runMode === 'tank-full') {
      targetAmp = tankWaveTarget(this.time);
      freq = 0.65;
    } else {
      targetAmp = this.waveOn ? this.waveAmpSlider : 0;
      freq = this.waveFreqSlider;
    }
    const rate = this.runMode === 'tank-full' ? 1.35 : 0.95;
    const dA = clamp(targetAmp - this.waveAmp, -rate * dt, rate * dt);
    this.waveAmp += dA;
    if (this.waveAmp > 0.0005 || targetAmp > 0.0005) {
      this.wavePhase += 2 * Math.PI * freq * dt;
    }
    const stroke = TANK.paddleStroke;
    // the paddle starts flush with the left glass wall and strokes inward only
    const px = TANK.paddleRest + stroke * this.waveAmp * 0.5 * (1 - Math.cos(this.wavePhase));
    this.paddleVel = (px - this.paddleX) / dt;
    this.paddleX = px;
    this.time += dt;
    this.ticks++;
    this.water.step({
      simTime: this.time, paddleX: this.paddleX, paddleVel: this.paddleVel,
      fill: TANK.fill, flip: 0.94, foamDecay: 0.8, maxSpeed: 5.2,
    });
    if (!this.silent && this.audio) {
      while (this.splashQueue.length && this.splashQueue[0].at <= this.time) {
        const s = this.splashQueue.shift();
        this.audio.trigger('splash', { strength: s.strength, pan: clamp(s.x / 2.2 * 0.5, -0.55, 0.55) });
      }
      const cyc = Math.floor(this.wavePhase / (2 * Math.PI));
      if (cyc > this._lastCrashCycle) {
        this._lastCrashCycle = cyc;
        if (this.waveAmp > 0.62) {
          this.audio.trigger('waveCrash', { strength: clamp((this.waveAmp - 0.5) * 1.5, 0.3, 1.1), pan: 0.3 });
        }
      }
    }
  }

  advanceInteractive(dtSim) {
    if (this.runMode) return;
    this.acc += dtSim;
    const h = this.water.dt;
    let n = 0;
    while (this.acc >= h && n < 8) { this.tick(); this.acc -= h; n++; }
    if (this.acc > h * 5) this.acc = 0;
  }

  setDemoTime(t) {
    if (!this.runMode) return;
    this.demoTime = t;
    const simT = this.warp.simAt(t);
    this.viewTime = simT;
    const targetTicks = Math.floor(simT * this.water.simHz + 1e-6);
    let guard = 0;
    while (this.ticks < targetTicks && guard < 12000) { this.tick(); guard++; }
  }

  getRenderTime() { return this.runMode ? this.viewTime : this.time; }

  getCameraOrbit(aspect) {
    if (this.runMode) {
      const k = sampleKeyframes(TANK_RUN.camera, this.viewTime);
      return { ...k, target: [...k.target], aspect };
    }
    return { ...this.orbit, target: [...this.orbit.target], aspect };
  }

  getInstancedBalls() {
    return { stateBuffer: this.water.ballsBuf, propsBuffer: this.water.propsBuf, count: this.water.ballCount };
  }

  getDraws() {
    const draws = [];
    const { L, D, H } = this;
    const S = this.staticModels;
    const gunmetal = [0.058, 0.072, 0.094, 1];
    const gmMat = [0.82, 0.27, 0, 0];
    const orange = [1.0, 0.36, 0.10, 1];
    const orangeMat = [0.35, 0.30, 0, 0];
    draws.push({ meshKey: 'tankFloor', model: IDENTITY, color: [0.033, 0.045, 0.064, 1], material: [0.0, 0.38, 5, 0], castShadow: false });
    draws.push({ meshKey: 'tankBaseSkirt', model: S.skirt, color: [0.032, 0.042, 0.058, 1], material: [0.82, 0.24, 0, 0], castShadow: true });
    draws.push({ meshKey: 'tankBase', model: S.base, color: [0.048, 0.063, 0.088, 1], material: [0.58, 0.27, 0, 0], castShadow: true });
    draws.push({ meshKey: 'tankBaseInlay', model: S.inlay, color: orange, material: orangeMat, castShadow: false });
    draws.push({ meshKey: 'tankTerrain', model: IDENTITY, color: [0.070, 0.112, 0.132, 1], material: [0.14, 0.30, 2, 0], castShadow: false });

    const px = this.paddleX - 0.0375;
    const postX = L / 2 + 0.033, postZ = D / 2 + 0.033;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      draws.push({ meshKey: 'tankPost', model: modelT(sx * postX, 0.69, sz * postZ), color: gunmetal, material: gmMat, castShadow: false });
      draws.push({ meshKey: 'tankClamp', model: modelT(sx * postX, 1.385, sz * postZ), color: orange, material: orangeMat, castShadow: false });
    }
    for (const sz of [-1, 1]) {
      draws.push({ meshKey: 'tankRailX', model: modelT(0, 1.38, sz * postZ), color: gunmetal, material: gmMat, castShadow: false });
    }
    for (const sx of [-1, 1]) {
      draws.push({ meshKey: 'tankRailZ', model: modelT(sx * postX, 1.38, 0), color: gunmetal, material: gmMat, castShadow: false });
    }
    // gantry + actuator (fixed)
    draws.push({ meshKey: 'wmRail', model: S.railFixed, color: [0.09, 0.11, 0.14, 1], material: [0.85, 0.26, 0, 0], castShadow: false });
    draws.push({ meshKey: 'wmTower', model: S.tower, color: [0.07, 0.085, 0.11, 1], material: [0.8, 0.28, 0, 0], castShadow: false });
    draws.push({ meshKey: 'wmHousing', model: S.housing, color: [0.05, 0.065, 0.09, 1], material: [0.65, 0.3, 0, 0], castShadow: true });
    draws.push({ meshKey: 'wmHousingCap', model: S.housingCap, color: orange, material: orangeMat, castShadow: false });
    // moving wave maker paddle
    draws.push({ meshKey: 'wmPaddle', model: modelT(px, 0.60, 0), color: [1.0, 0.16, 0.03, 1], material: [0.12, 0.42, 0, 0], castShadow: true });
    draws.push({ meshKey: 'wmTopStrip', model: modelT(px, 1.143, 0), color: [1.0, 0.88, 0.72, 1], material: [0.7, 0.22, 0, 0], castShadow: false });
    draws.push({ meshKey: 'wmStrut', model: modelT(px, 1.295, 0), color: gunmetal, material: gmMat, castShadow: false });
    draws.push({ meshKey: 'wmCarriage', model: modelT(px, 1.475, 0), color: orange, material: orangeMat, castShadow: false });
    // glass drawn after the fluid composite
    draws.push({ meshKey: 'tankGlass', layer: 'glass', model: IDENTITY, color: [0.72, 0.92, 1.0, 0.12], material: [0.0, 0.08, 0, 0], castShadow: false });
    return draws;
  }

  async debugReadBalls() { return this.water.readBalls(); }
}
