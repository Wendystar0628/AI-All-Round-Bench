// timeline.js — the whole film as a pure function of time t (0..78).
// Camera shots, weapon schedules, asteroid drift/fracture, shields, effects assembly.
import { T_LOOP, FLEET, CRAFT, shipState, flagshipState, craftState, spreadAmt, fleetSpeed, drift, smoothstep, cyclicSin } from './fleet.js';
import { rng } from './voxel.js';
import { quatFromAxisAngle, quatMul, quatToMat4, quatFromUnitVectors } from './glutil.js';

const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
};

// ---------------- camera shots ----------------
// keys: [t, px,py,pz, tx,ty,tz, fov]
const SHOTS = [
  { name: 'flank', t0: 0, t1: 10, keys: [
    // bow-first approach: camera ahead of the fleet looking back (+Z) as the
    // accelerated fleet bears down through the vanguard screen gap, then swings
    // alongside as the bow passes. Frame 0 is identical to 'shields' last frame.
    [0, -400, 320, -2000, 0, 80, -400, 46],
    [2, -450, 240, -1750, 0, 60, -350, 50],
    [4, -400, 140, -1400, -150, 40, -300, 52],
    [6, -250, 60, -950, -200, 40, -450, 52],
    [8, -350, 20, -500, -200, 35, -650, 50],
    [10, -250, 35, 130, 0, 40, -480, 48],
  ]},
  { name: 'approach', t0: 10, t1: 30, keys: [
    [10, -250, 35, 130, 0, 40, -480, 48],
    [12, -215, 5, -160, -40, 25, -520, 55],
    [14.5, -150, 55, -470, 10, 35, -590, 60],
    [16.5, 40, 95, -640, 0, 30, -420, 60],
    [19, 290, 30, -380, 140, -10, 60, 55],
    [21.5, 330, -50, 180, 140, -70, 380, 55],
    [23.5, 280, -70, 360, 60, -70, 365, 58],
    [25, 150, -70, 375, -30, -70, 368, 60],
    [27.5, 92, -70, 290, 92, -70, 80, 60],
    [30, 96, -69, 150, 98, -70, -80, 60],
  ]},
  { name: 'corridor', t0: 30, t1: 38, keys: [
    [30, 96, -69, 150, 98, -70, -80, 60],
    [32.5, 100, -70, -60, 110, -68, -190, 62],
    [34.5, 98, -70, -150, 125, -66, -200, 64],
    [36, 92, -66, -190, 0, 85, -95, 66],
    [37.2, 80, -30, -172, 40, 50, -130, 66],
    [38, 72, 12, -168, 0, 85, -95, 62],
  ]},
  { name: 'atrium', t0: 38, t1: 49, keys: [
    [38, 72, 12, -168, 0, 85, -95, 62],
    [40, 105, 40, -160, 0, 85, -95, 60],
    [42, 95, 75, -30, 0, 90, -95, 58],
    [44, 30, 105, 15, 0, 95, -95, 58],
    [46, -60, 130, 20, 0, 100, -95, 56],
    [47.5, -100, 170, -60, 0, 110, -95, 56],
    [48.6, 0, 140, -205, 0, 120, -260, 55],
    [49, 0, 122, -225, 0, 120, -300, 55],
  ]},
  { name: 'bridge', t0: 49, t1: 56, keys: [
    [49, 0, 122, -225, 0, 120, -300, 55],
    [50.5, 0, 120, -255, 10, 118, -340, 58],
    [52.5, 18, 118, -290, 0, 115, -380, 60],
    [54.5, 22, 116, -340, -10, 120, -325, 55],
    [56, 10, 116, -352, 0, 100, -520, 58],
  ]},
  { name: 'attack', t0: 56, t1: 69, keys: [
    [56, -560, 140, -560, 200, 30, -540, 55],
    [58.5, -480, 120, -500, 500, 20, -900, 55],
    [59.8, -380, 100, -460, 900, 10, -1200, 52],
    [62, -260, 120, -620, 1800, 0, -1500, 50],
    [64.5, 500, 100, -700, 2700, 0, -1500, 50],
    [66.5, 1400, 160, -800, 3300, 0, -1400, 55],
    [68.5, 2000, 240, -600, 3700, 0, -1200, 58],
    [69, 2400, 280, -400, 3900, 0, -1000, 55],
  ]},
  { name: 'shields', t0: 69, t1: 78, keys: [
    [69, 2400, 280, -400, 3900, 0, -1000, 55],
    [70.5, 1400, 260, 200, 3100, 0, -1000, 55],
    [72, 420, 280, 700, 200, 0, -500, 52],
    [74, 0, 300, 1400, 0, 0, -300, 50],
    // surge ahead of the accelerating fleet and look back at the bow-first
    // formation under shields — matches shot 'flank' frame 0 exactly.
    [76, -300, 280, -1500, 0, 60, -200, 48],
    [78, -400, 320, -2000, 0, 80, -400, 46],
  ]},
];

function catmull(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

export function cameraAt(t) {
  t = Math.max(0, Math.min(T_LOOP - 1e-6, t));
  let shot = SHOTS[0];
  for (const s of SHOTS) if (t >= s.t0 && t < s.t1) { shot = s; break; }
  if (t >= SHOTS[SHOTS.length - 1].t1) shot = SHOTS[SHOTS.length - 1];
  const keys = shot.keys;
  const n = keys.length;
  let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= t) i++;
  if (i >= n - 1) i = n - 2;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const span = Math.max(0.001, k2[0] - k1[0]);
  let u = Math.max(0, Math.min(1, (t - k1[0]) / span));
  u = u * u * (3 - 2 * u); // ease within segment for weight
  const pos = [0, 1, 2].map(j => catmull(k0[1 + j], k1[1 + j], k2[1 + j], k3[1 + j], u));
  const tgt = [0, 1, 2].map(j => catmull(k0[4 + j], k1[4 + j], k2[4 + j], k3[4 + j], u));
  const fov = k1[7] + (k2[7] - k1[7]) * u;
  return { pos, target: tgt, fov, shot: shot.name };
}

// ---------------- weapon / event schedule ----------------
export const EV = {
  chargeStart: 55.0,
  beamFire: 59.5,
  beamEnd: 65.0,
  beamCease: 66.5,
  a1Split: 62.5,
  pulseStart: 60.0,
  pulseEnd: 66.0,
  ciwsStart: 62.0,
  ciwsEnd: 67.5,
  missileStart: 61.5,
  shieldFlag: 69.5,
};

// field A center at t=0 (world). Drifts +Z with fleet drift. Positioned so the
// flagship hull occludes it in the opening frame (loop reset happens off-screen).
export const FIELD_A = [3600, 0, -4200];

export class Timeline {
  constructor(assets) {
    this.a = assets; // { flagMeta, escortMeta, vanguardMeta, asteroids, ... }
    this.rand = rng(424242);
    this._buildAsteroidField();
    this._buildWeaponSchedule();
    this._buildImpactEvents();
  }

  // ----- asteroid field -----
  _buildAsteroidField() {
    const A = this.a.asteroids; // prebuilt meshes+grids from main
    this.fieldA = A.fieldA;   // [{mesh, grid, bounds, r, offset:[x,y,z], splitT, chunks:[{mesh, center, vel, axis, angVel}], hotMesh?}]
    this.fieldB = A.fieldB;
    this.debris = A.debris;   // fast CIWS targets
    // assign split times
    // A1 (index 0): beam target
    this.fieldA[0].splitT = EV.a1Split;
    this.fieldA[0].splitType = 'beam';
    // A2, A3: missile targets — splitT set from missile schedule later
    // A4, A5: pulse targets
  }

  asteroidPos(ast, t) {
    // field A drifts with fleet; field B static; debris fast
    if (ast.kind === 'A') return [ast.offset[0] + FIELD_A[0], ast.offset[1] + FIELD_A[1], ast.offset[2] + FIELD_A[2] + drift(t)];
    if (ast.kind === 'B') return ast.offset;
    // debris: fast extra drift
    return [ast.offset[0], ast.offset[1], ast.offset[2] + drift(t) + ast.extra * t];
  }

  _buildWeaponSchedule() {
    const rand = this.rand;
    const flagMeta = this.a.flagMeta;
    this.beamMuzzle = flagMeta.beamMuzzle; // [0,41,-589]
    // --- pulse turret schedule ---
    this.pulseShots = [];
    const turrets = flagMeta.turrets;
    const pulseTargets = [this.fieldA[3], this.fieldA[4], this.fieldA[0], this.fieldA[1]];
    for (let i = 0; i < turrets.length; i++) {
      const t0 = EV.pulseStart + (i % 6) * 0.28 + Math.floor(i / 6) * 0.14;
      const nShots = 5 + Math.floor(rand() * 3);
      for (let k = 0; k < nShots; k++) {
        const tFire = t0 + k * 0.55;
        if (tFire > EV.pulseEnd) break;
        const tgt = pulseTargets[Math.floor(rand() * pulseTargets.length)];
        // aim at target position at estimated impact time (one refinement pass)
        const muzzle = turrets[i].muzzle;
        const speed = 1250;
        let tp = this.asteroidPos(tgt, tFire + 3.5);
        let dist = V3.len(V3.sub(tp, muzzle));
        let tImpact = tFire + dist / speed;
        tp = this.asteroidPos(tgt, tImpact);
        dist = V3.len(V3.sub(tp, muzzle));
        tImpact = tFire + dist / speed;
        const jitter = [(rand() - 0.5) * tgt.r * 1.2, (rand() - 0.5) * tgt.r * 1.2, (rand() - 0.5) * tgt.r * 1.2];
        const target = V3.add(tp, jitter);
        this.pulseShots.push({ tFire, tImpact, muzzle, target, speed, turret: i, targetAst: tgt });
      }
    }
    this.pulseShots.sort((a, b) => a.tFire - b.tFire);
    // --- CIWS schedule ---
    this.ciwsShots = [];
    const escorts = FLEET.map((s, i) => ({ s, i })).filter(o => o.s.cls === 'escort');
    let mountIdx = 0;
    for (const { s, i } of escorts) {
      const st0 = shipState(s, 0);
      const meta = this.a.escortMeta;
      for (let m = 0; m < meta.turrets.length; m++) {
        const t0 = EV.ciwsStart + (mountIdx % 8) * 0.15 + Math.floor(mountIdx / 8) * 0.4;
        for (let b = 0; b < 3; b++) {
          const tBurst = t0 + b * 1.15;
          if (tBurst > EV.ciwsEnd) break;
          for (let k = 0; k < 9; k++) {
            const tFire = tBurst + k * 0.085;
            if (tFire > EV.ciwsEnd) break;
            // target a debris rock near the fleet at impact time
            const deb = this.debris[Math.floor(rand() * this.debris.length)];
            const est = tFire + 0.5;
            const dp = this.asteroidPos(deb, est);
            const jitter = [(rand() - 0.5) * 30, (rand() - 0.5) * 30, (rand() - 0.5) * 30];
            const target = V3.add(dp, jitter);
            // muzzle world pos at fire time
            const st = shipState(s, tFire);
            const local = meta.turrets[m].muzzle;
            const muzzle = this.shipLocalToWorld(st, local);
            const dist = V3.len(V3.sub(target, muzzle));
            const speed = 1600;
            this.ciwsShots.push({ tFire, tImpact: tFire + dist / speed, muzzle, target, speed, mount: mountIdx, debris: deb });
          }
        }
        mountIdx++;
      }
    }
    this.ciwsShots.sort((a, b) => a.tFire - b.tFire);
    // per-mount shot lists for turret aiming
    this.ciwsByMount = [];
    for (const s of this.ciwsShots) {
      if (!this.ciwsByMount[s.mount]) this.ciwsByMount[s.mount] = [];
      this.ciwsByMount[s.mount].push(s);
    }
    // --- missile schedule ---
    this.missiles = [];
    const vanguardIdx = FLEET.map((s, i) => ({ s, i })).filter(o => o.s.cls === 'vanguard' && o.s.pos[0] > 0);
    const missileTargets = [this.fieldA[1], this.fieldA[2], this.fieldA[0]];
    let mi = 0;
    for (const { s } of vanguardIdx) {
      const meta = this.a.vanguardMeta;
      const tubes = meta.missileTubes;
      for (let ti = 0; ti < tubes.length && mi < 12; ti += 2) {
        const t0 = EV.missileStart + mi * 0.35;
        const tgt = missileTargets[mi % missileTargets.length];
        const flightTime = 3.6 + rand() * 1.2;
        const tImpact = t0 + flightTime;
        const st = shipState(s, t0);
        const launch = this.shipLocalToWorld(st, tubes[ti].pos);
        const impactPoint = V3.add(this.asteroidPos(tgt, tImpact), [(rand() - 0.5) * 40, (rand() - 0.5) * 40, (rand() - 0.5) * 40]);
        // arc control point
        const mid = V3.lerp(launch, impactPoint, 0.5);
        const ctrl = [mid[0] + (rand() - 0.5) * 300, mid[1] + 260 + rand() * 200, mid[2] + (rand() - 0.5) * 300];
        this.missiles.push({ t0, tImpact, launch, ctrl, impactPoint, target: tgt, idx: mi });
        // set split time of missile targets to first impact
        if (tgt.splitT === undefined || tImpact < tgt.splitT) { tgt.splitT = tImpact; tgt.splitType = 'missile'; }
        mi++;
      }
    }
    this.missiles.sort((a, b) => a.t0 - b.t0);
    // pulse targets split at last pulse impact
    for (const ast of [this.fieldA[3], this.fieldA[4]]) {
      let last = 0;
      for (const s of this.pulseShots) if (s.targetAst === ast) last = Math.max(last, s.tImpact);
      if (last > 0) { ast.splitT = last; ast.splitType = 'pulse'; }
      else { ast.splitT = 66.5; ast.splitType = 'pulse'; }
    }
    // A1 also gets pulse/missile hits after beam split — keep beam split time
  }

  shipLocalToWorld(st, local) {
    // yaw around Y then pitch around X (matches instance quat)
    const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
    const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
    // pitch around X
    let x = local[0], y = local[1] * cp - local[2] * sp, z = local[1] * sp + local[2] * cp;
    // yaw around Y
    const x2 = x * cy + z * sy, z2 = -x * sy + z * cy;
    return [st.pos[0] + x2, st.pos[1] + y, st.pos[2] + z2];
  }

  _buildImpactEvents() {
    this.impacts = [];
    // beam impact handled continuously; add discrete events:
    for (const s of this.pulseShots) {
      this.impacts.push({ t: s.tImpact, pos: s.target, size: 14, type: 'pulse' });
    }
    for (const s of this.ciwsShots) {
      if (s.tImpact < EV.ciwsEnd + 1.5)
        this.impacts.push({ t: s.tImpact, pos: s.target, size: 5, type: 'ciws' });
    }
    for (const m of this.missiles) {
      this.impacts.push({ t: m.tImpact, pos: m.impactPoint, size: 42, type: 'missile' });
    }
    // beam split event
    this.impacts.push({ t: EV.a1Split, pos: null, size: 60, type: 'split', ast: this.fieldA[0] });
    this.impacts.sort((a, b) => a.t - b.t);
    // pulse chain flashes: consecutive hits on the same rock within a short window
    this.pulseChains = [];
    const byAst = new Map();
    for (const s of this.pulseShots) {
      if (!byAst.has(s.targetAst)) byAst.set(s.targetAst, []);
      byAst.get(s.targetAst).push(s);
    }
    for (const [ast, shots] of byAst) {
      shots.sort((a, b) => a.tImpact - b.tImpact);
      for (let i = 1; i < shots.length; i++) {
        const a = shots[i - 1], b = shots[i];
        if (b.tImpact - a.tImpact < 0.9) {
          this.pulseChains.push({ t0: a.tImpact, t1: b.tImpact, p0: a.target, p1: b.target });
        }
      }
    }
    // precompute spark velocities per impact (seeded)
    const rand = rng(9191);
    for (const im of this.impacts) {
      im.sparks = [];
      const n = im.type === 'ciws' ? 3 : im.type === 'pulse' ? 10 : 36;
      for (let i = 0; i < n; i++) {
        const dir = V3.norm([rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);
        const sp = (im.type === 'ciws' ? 30 : im.type === 'pulse' ? 60 : 130) * (0.3 + rand());
        im.sparks.push({ dir, sp, life: 0.8 + rand() * 1.6, size: 1.5 + rand() * 2.5 });
      }
    }
    // chip voxels for ciws/pulse impacts
    const crand = rng(5150);
    for (const im of this.impacts) {
      if (im.type !== 'ciws' && im.type !== 'pulse') continue;
      if (crand() > (im.type === 'ciws' ? 0.3 : 0.75)) continue;
      im.chips = [];
      const n = im.type === 'ciws' ? 2 : 4;
      for (let i = 0; i < n; i++) {
        const ax = [crand() - 0.5, crand() - 0.5, crand() - 0.5];
        const al = Math.hypot(...ax) || 1;
        im.chips.push({
          vel: [(crand() - 0.5) * 70, (crand() - 0.5) * 70, (crand() - 0.5) * 70 + 25],
          axis: [ax[0] / al, ax[1] / al, ax[2] / al],
          angVel: (crand() - 0.5) * 9,
          life: 0.8 + crand() * 1.3,
          scale: 0.6 + crand() * 0.9,
          meshIdx: Math.floor(crand() * 4),
        });
      }
    }
  }

  // ----- shields -----
  shieldList(t) {
    // returns array of {center, radii, actT, intensity, seed}
    const out = [];
    const loopFade = 1 - smoothstep(1.5, 5.0, t); // fade residual shields at loop start
    const env = (actT) => {
      if (t < actT) return 0;
      const base = smoothstep(actT, actT + 0.45, t) * 0.42;
      return base * (t < 6 ? loopFade : 1);
    };
    // flagship
    const fs = flagshipState(t);
    const fm = this.a.flagMeta.shield;
    out.push({
      center: V3.add(fs.pos, fm.center), radii: fm.radii,
      actT: EV.shieldFlag, intensity: env(EV.shieldFlag), seed: 0.13, wave: 1.6,
    });
    // fleet ships
    for (let i = 0; i < FLEET.length; i++) {
      const s = FLEET[i];
      const st = shipState(s, t);
      const meta = s.cls.startsWith('escort') ? this.a.escortMeta : this.a.vanguardMeta;
      const sh = meta.shield;
      // rotate shield center by yaw
      const c = this.shipLocalToWorld(st, sh.center);
      let actT;
      if (s.cls === 'escort') actT = 70.3 + (i % 8) * 0.3;
      else if (s.cls === 'vanguard') actT = 71.8 + (i % 10) * 0.25;
      else actT = 73.0 + (i % 14) * 0.2;
      out.push({
        center: c, radii: sh.radii, actT,
        intensity: env(actT), seed: (i * 0.37) % 1, wave: 2.2,
      });
    }
    return out;
  }

  // ----- engine trails -----
  trailList(t) {
    const out = [];
    const v = fleetSpeed(t);
    const vNorm = Math.max(0, Math.min(1.4, (v - 42) / 63));
    const push = (pos, quat, r, baseLen, seed, intensityScale = 1) => {
      const len = baseLen * (0.75 + 0.85 * vNorm);
      const inten = (0.35 + 0.65 * vNorm) * intensityScale;
      out.push({ pos, quat, r: r * 0.6, len, inten, seed });
      // inner hot core trail
      out.push({ pos, quat, r: r * 0.28, len: len * 0.5, inten: inten * 1.4, seed: seed + 0.5 });
    };
    // flagship engines
    const fs = flagshipState(t);
    const fq = quatFromAxisAngle(0, 1, 0, fs.yaw);
    for (let i = 0; i < this.a.flagMeta.engines.length; i++) {
      const e = this.a.flagMeta.engines[i];
      const wp = V3.add(fs.pos, e.pos);
      push(wp, fq, e.r, 70 + e.r * 1.6, i * 0.17, 0.85);
    }
    // fleet ships
    for (let i = 0; i < FLEET.length; i++) {
      const s = FLEET[i];
      const st = shipState(s, t);
      const meta = s.cls.startsWith('escort') ? this.a.escortMeta : this.a.vanguardMeta;
      const q = quatMul(quatFromAxisAngle(0, 1, 0, st.yaw), quatFromAxisAngle(1, 0, 0, st.pitch));
      const lod = s.cls.endsWith('LOD');
      for (let j = 0; j < meta.engines.length; j++) {
        const e = meta.engines[j];
        const wp = this.shipLocalToWorld(st, e.pos);
        push(wp, q, e.r, (lod ? 40 : 55) + e.r * 2.2, (i * 0.31 + j * 0.13) % 1, lod ? 0.7 : 1.0);
      }
    }
    // craft engines
    for (let i = 0; i < CRAFT.length; i++) {
      const cs = craftState(CRAFT[i], t);
      const q = quatMul(quatFromAxisAngle(0, 1, 0, cs.yaw), quatFromAxisAngle(1, 0, 0, cs.pitch));
      const wp = V3.add(cs.pos, [0, 0, 14]);
      push(wp, q, 1.6, 18, (i * 0.23) % 1, 0.9);
    }
    return out;
  }

  // ----- beam state -----
  beamState(t) {
    if (t < EV.chargeStart || t > EV.beamCease) return null;
    const a1 = this.fieldA[0];
    const c = this.asteroidPos(a1, t);
    const m = this.beamMuzzle;
    const dir = V3.norm(V3.sub(c, m));
    const impact = V3.sub(c, V3.scale(dir, a1.r * 0.92));
    const out = { muzzle: m, impact, dir, charge: 0, fire: 0, cease: 0 };
    if (t < EV.beamFire) {
      out.charge = smoothstep(EV.chargeStart, EV.beamFire, t);
    } else if (t < EV.beamEnd) {
      out.fire = smoothstep(EV.beamFire, EV.beamFire + 0.25, t) * (1 - smoothstep(EV.beamEnd - 0.4, EV.beamEnd, t) * 0.55);
    } else {
      out.cease = 1 - smoothstep(EV.beamEnd, EV.beamCease, t);
      out.fire = out.cease * 0.45;
    }
    return out;
  }

  // ----- missile state at time t -----
  missileState(m, t) {
    if (t < m.t0 || t > m.tImpact + 0.1) return null;
    const u = Math.max(0, Math.min(1, (t - m.t0) / (m.tImpact - m.t0)));
    const ue = Math.pow(u, 1.35); // accelerate
    const pos = bezier(m.launch, m.ctrl, m.impactPoint, ue);
    const pos2 = bezier(m.launch, m.ctrl, m.impactPoint, Math.min(1, ue + 0.02));
    const dir = V3.norm(V3.sub(pos2, pos));
    return { pos, dir, u };
  }

  // ----- full frame state -----
  frame(t, billboards, camBasis) {
    const cam = cameraAt(t);
    const st = {
      time: t,
      camPos: cam.pos, camTarget: cam.target, fov: cam.fov,
      sunDir: V3.norm([-0.32, 0.82, -0.47]), sunColor: [0.52, 0.55, 0.62],
      ambColor: [0.13, 0.16, 0.23],
      fogColor: [0.008, 0.012, 0.025], fogDensity: 0.000035,
      planetDir: V3.norm([0.55, 0.15, -0.82]),
      exposure: 0.62,
      bloomStrength: 0.4, bloomThreshold: 1.0,
      voxelDraws: [], pointLights: [], beams: [],
      shields: { data: new Float32Array(1024 * 10), count: 0 },
      trails: { data: new Float32Array(4096 * 11), count: 0 },
      billboards: { data: billboards.data, count: 0 },
    };
    billboards.reset();
    const B = billboards;
    const basis = camBasis;
    const lights = [];
    const addLight = (pos, color, radius, intensity, prio) => {
      if (intensity <= 0.01) return;
      lights.push({ pos, color, radius, intensity, prio });
    };

    // ===== flagship =====
    const fs = flagshipState(t);
    const fModel = quatToMat4(quatFromAxisAngle(0, 1, 0, fs.yaw), fs.pos, 1);
    st.voxelDraws.push({ mesh: this.a.flagMesh, model: fModel });

    // ===== fleet ships (instanced per class) =====
    const byClass = { escort: [], vanguard: [], escortLOD: [], vanguardLOD: [] };
    for (let i = 0; i < FLEET.length; i++) {
      const s = FLEET[i];
      const stt = shipState(s, t);
      const q = quatMul(quatFromAxisAngle(0, 1, 0, stt.yaw), quatFromAxisAngle(1, 0, 0, stt.pitch));
      byClass[s.cls].push({ pos: stt.pos, q });
    }
    for (const cls of Object.keys(byClass)) {
      const list = byClass[cls];
      if (!list.length) continue;
      const mesh = this.a.classMeshes[cls];
      const data = new Float32Array(list.length * 12);
      list.forEach((o, i) => {
        data[i * 12] = o.pos[0]; data[i * 12 + 1] = o.pos[1]; data[i * 12 + 2] = o.pos[2];
        data[i * 12 + 3] = o.q[0]; data[i * 12 + 4] = o.q[1]; data[i * 12 + 5] = o.q[2]; data[i * 12 + 6] = o.q[3];
        data[i * 12 + 7] = 1;
        data[i * 12 + 8] = 0; data[i * 12 + 9] = 1; data[i * 12 + 10] = 1; data[i * 12 + 11] = 1;
      });
      st.voxelDraws.push({ mesh, instances: data, count: list.length });
    }

    // ===== small craft =====
    {
      const data = new Float32Array(CRAFT.length * 12);
      CRAFT.forEach((c, i) => {
        const cs = craftState(c, t);
        const q = quatMul(quatFromAxisAngle(0, 1, 0, cs.yaw), quatFromAxisAngle(1, 0, 0, cs.pitch));
        data[i * 12] = cs.pos[0]; data[i * 12 + 1] = cs.pos[1]; data[i * 12 + 2] = cs.pos[2];
        data[i * 12 + 3] = q[0]; data[i * 12 + 4] = q[1]; data[i * 12 + 5] = q[2]; data[i * 12 + 6] = q[3];
        data[i * 12 + 7] = 1;
        data[i * 12 + 8] = 0; data[i * 12 + 9] = 1; data[i * 12 + 10] = 1; data[i * 12 + 11] = 1;
        // craft engine glow
        const ep = V3.add(cs.pos, V3.scale(cs.dir, -16));
        B.glow(ep, 2.6, [1.0, 0.6, 0.25], 0.5, basis, 0);
        addLight(ep, [1.0, 0.6, 0.25], 40, 0.35, 4);
      });
      st.voxelDraws.push({ mesh: this.a.craftMesh, instances: data, count: CRAFT.length });
    }

    // ===== traversing CIWS turrets on close escorts (spec 2.5: barrels turn to targets) =====
    {
      const turretData = [];
      let escortIdx = 0;
      for (let i = 0; i < FLEET.length; i++) {
        const s = FLEET[i];
        if (s.cls !== 'escort') continue;
        const stt = shipState(s, t);
        const shipQ = quatMul(quatFromAxisAngle(0, 1, 0, stt.yaw), quatFromAxisAngle(1, 0, 0, stt.pitch));
        const mounts = this.a.escortMeta.turrets;
        for (let m = 0; m < mounts.length; m++) {
          const mountIdx = escortIdx * mounts.length + m;
          const base = mounts[m].base;
          // find latest fired shot for this mount to aim at
          let aimTarget = null;
          const shots = this.ciwsByMount[mountIdx];
          if (shots) {
            for (let k = shots.length - 1; k >= 0; k--) {
              if (shots[k].tFire <= t) { if (t < shots[k].tImpact + 0.6) aimTarget = shots[k].target; break; }
            }
          }
          let localQ = [0, 0, 0, 1];
          if (aimTarget) {
            // world target -> ship local
            const dx = aimTarget[0] - stt.pos[0], dy = aimTarget[1] - stt.pos[1], dz = aimTarget[2] - stt.pos[2];
            const cy = Math.cos(-stt.yaw), sy = Math.sin(-stt.yaw);
            let lx = dx * cy + dz * sy, lz = -dx * sy + dz * cy, ly = dy;
            const cp = Math.cos(-stt.pitch), sp = Math.sin(-stt.pitch);
            const ly2 = ly * cp - lz * sp, lz2 = ly * sp + lz * cp;
            const d = V3.norm([lx - base[0], ly2 - base[1], lz2 - base[2]]);
            localQ = quatFromUnitVectors([0, 0, -1], d);
          }
          const q = quatMul(shipQ, localQ);
          const wp = this.shipLocalToWorld(stt, base);
          turretData.push({ pos: wp, q });
        }
        escortIdx++;
      }
      if (turretData.length) {
        const data = new Float32Array(turretData.length * 12);
        turretData.forEach((o, i) => {
          data[i * 12] = o.pos[0]; data[i * 12 + 1] = o.pos[1]; data[i * 12 + 2] = o.pos[2];
          data[i * 12 + 3] = o.q[0]; data[i * 12 + 4] = o.q[1]; data[i * 12 + 5] = o.q[2]; data[i * 12 + 6] = o.q[3];
          data[i * 12 + 7] = 1; data[i * 12 + 8] = 0; data[i * 12 + 9] = 1; data[i * 12 + 10] = 1; data[i * 12 + 11] = 1;
        });
        st.voxelDraws.push({ mesh: this.a.ciwsTurretMesh, instances: data, count: turretData.length });
      }
    }

    // ===== asteroids =====
    for (const ast of [...this.fieldA, ...this.fieldB, ...this.debris]) {
      const pos = this.asteroidPos(ast, t);
      if (ast.splitT !== undefined && t >= ast.splitT) {
        // draw chunks
        const tau = t - ast.splitT;
        for (const ch of ast.chunks) {
          const heat = Math.exp(-tau / 2.8) * 0.6;
          const off = V3.add(V3.scale(ch.vel, tau), [0, 0, 0]);
          const cp = V3.add(V3.add(pos, ch.center), off);
          const ang = ch.angVel * tau;
          const q = quatFromAxisAngle(ch.axis[0], ch.axis[1], ch.axis[2], ang);
          const data = new Float32Array(12);
          data[0] = cp[0]; data[1] = cp[1]; data[2] = cp[2];
          data[3] = q[0]; data[4] = q[1]; data[5] = q[2]; data[6] = q[3];
          data[7] = 1;
          data[8] = heat; data[9] = 1; data[10] = 1; data[11] = 1;
          st.voxelDraws.push({ mesh: ch.mesh, instances: data, count: 1 });
        }
      } else {
        const m = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, pos[0], pos[1], pos[2], 1]);
        st.voxelDraws.push({ mesh: ast.mesh, model: m });
      }
    }

    // ===== reactor rings =====
    const coreC = this.a.flagMeta.coreCenter;
    const ringDefs = [
      { mesh: this.a.ringMeshes[0], y: 10, r: 52, k: 1 },
      { mesh: this.a.ringMeshes[1], y: 85, r: 64, k: -2 },
      { mesh: this.a.ringMeshes[2], y: 160, r: 44, k: 3 },
    ];
    for (const rd of ringDefs) {
      const ang = (t / T_LOOP) * Math.PI * 2 * rd.k;
      const q = quatFromAxisAngle(0, 1, 0, ang);
      const pos = [coreC[0] + fs.pos[0], rd.y + fs.pos[1], coreC[2] + fs.pos[2]];
      st.voxelDraws.push({ mesh: rd.mesh, model: quatToMat4(q, pos, 1) });
    }
    // core light + energy flow billboards
    const corePulse = 0.75 + 0.25 * Math.sin(t * 1.7) * Math.sin(t * 0.53 + 1.2);
    addLight([coreC[0], 85, coreC[2]], [1.0, 0.62, 0.30], 300, 0.5 * corePulse, 10);
    for (let i = 0; i < 44; i++) {
      const ph = (i / 44 + t * 0.06) % 1;
      const y = -10 + ph * 190;
      const ang = i * 2.4 + t * 0.8;
      const rr = 12 + 6 * Math.sin(i * 1.7 + t);
      const p = [coreC[0] + Math.cos(ang) * rr, y, coreC[2] + Math.sin(ang) * rr];
      B.glow(p, 3 + 2 * Math.sin(i + t * 3), [1.0, 0.72, 0.35], 0.75 * corePulse * (1 - ph * 0.5), basis, 0);
    }
    // flowing light along the support structures (spec 2.7)
    const sups = this.a.flagMeta.supports || [];
    sups.forEach((sp, si) => {
      for (let k = 0; k < 2; k++) {
        const s = ((t / T_LOOP) * 2 + si * 0.13 + k * 0.5) % 1;
        const p = [sp[0][0] + (sp[1][0] - sp[0][0]) * s, sp[0][1] + (sp[1][1] - sp[0][1]) * s, sp[0][2] + (sp[1][2] - sp[0][2]) * s];
        B.glow(p, 2.6, [1.0, 0.7, 0.35], 0.8 * (1 - s * 0.6), basis, 4);
      }
    });

    // ===== corridor energy blocks + mech arms =====
    {
      const blocks = [];
      for (let i = 0; i < 14; i++) {
        const side = i % 2;
        const phase = (i * 0.37) % 1;
        const speed = 330 * 2 / T_LOOP; // 2 crossings per loop
        const z = 170 - ((phase * 330 + speed * t) % 330);
        const x = side === 0 ? 65 : 135;
        blocks.push({ pos: [x, -69, z], q: [0, 0, 0, 1] });
        B.glow([x, -69, z], 4, [1.0, 0.65, 0.3], 0.7, basis, 0);
      }
      const data = new Float32Array(blocks.length * 12);
      blocks.forEach((b, i) => {
        data[i * 12] = b.pos[0]; data[i * 12 + 1] = b.pos[1]; data[i * 12 + 2] = b.pos[2];
        data[i * 12 + 3] = 0; data[i * 12 + 4] = 0; data[i * 12 + 5] = 0; data[i * 12 + 6] = 1;
        data[i * 12 + 7] = 1; data[i * 12 + 8] = 0.6; data[i * 12 + 9] = 1; data[i * 12 + 10] = 1; data[i * 12 + 11] = 1;
      });
      st.voxelDraws.push({ mesh: this.a.energyBlockMesh, instances: data, count: blocks.length });
      // flowing light along the cross-frame connections (spec 2.8)
      const framesZ = this.a.flagMeta.corridorFrames || [];
      framesZ.forEach((zf, fi) => {
        for (let k = 0; k < 2; k++) {
          const s = ((t / T_LOOP) * 3 + fi * 0.11 + k * 0.5) % 1;
          const L1 = 48, L2 = 68, total = L1 + L2 + 48;
          let d = s * total, px, py;
          const pz = zf;
          if (d < L1) { px = 66; py = -94 + d; }
          else if (d < L1 + L2) { px = 66 + (d - L1); py = -46; }
          else { px = 134; py = -46 - (d - L1 - L2); }
          B.glow([px, py, pz], 2.2, [1.0, 0.9, 0.7], 0.7, basis, 4);
        }
      });
      // mech arms
      const arms = [];
      for (let i = 0; i < 8; i++) {
        const side = i % 2;
        const z = -140 + Math.floor(i / 2) * 72;
        const open = 0.5 + 0.5 * Math.sin((t / T_LOOP) * Math.PI * 2 * 6 + i * 1.3);
        const ang = (side === 0 ? 1 : -1) * (0.25 + open * 0.85);
        const q = quatFromAxisAngle(0, 0, 1, ang);
        const base = side === 0 ? [64, -60, z] : [136, -60, z];
        const qq = side === 0 ? q : quatMul(quatFromAxisAngle(0, 1, 0, Math.PI), q);
        arms.push({ pos: base, q: qq });
      }
      const adata = new Float32Array(arms.length * 12);
      arms.forEach((a, i) => {
        adata[i * 12] = a.pos[0]; adata[i * 12 + 1] = a.pos[1]; adata[i * 12 + 2] = a.pos[2];
        adata[i * 12 + 3] = a.q[0]; adata[i * 12 + 4] = a.q[1]; adata[i * 12 + 5] = a.q[2]; adata[i * 12 + 6] = a.q[3];
        adata[i * 12 + 7] = 1; adata[i * 12 + 8] = 0; adata[i * 12 + 9] = 1; adata[i * 12 + 10] = 1; adata[i * 12 + 11] = 1;
      });
      st.voxelDraws.push({ mesh: this.a.mechArmMesh, instances: adata, count: arms.length });
      // corridor lights
      addLight([100, -70, 0], [1.0, 0.75, 0.5], 150, 0.35, 7);
      addLight([125, -66, -200], [1.0, 0.78, 0.5], 110, 0.4, 8);
      addLight([90, -70, 250], [1.0, 0.88, 0.72], 190, 0.25, 7);
      addLight([90, -70, 450], [1.0, 0.88, 0.72], 190, 0.25, 7);
      addLight([0, 30, -95], [0.75, 0.85, 1.0], 200, 0.20, 8);
      addLight([0, 150, -95], [0.75, 0.85, 1.0], 200, 0.20, 8);
    }

    // ===== bridge hologram =====
    {
      const hc = this.a.flagMeta.holoCenter; // [0,106,-325]
      const cyan = [0.45, 0.85, 1.0];
      B.glow([hc[0], hc[1] - 1, hc[2]], 7, cyan, 0.15, basis, 3);
      const rot = (t / T_LOOP) * Math.PI * 2 * 2;
      // fleet dots
      for (let i = 0; i < 22; i++) {
        const ang = i * 2.39996 + rot;
        const rr = 6 + (i % 5) * 4.5;
        const y = hc[1] + 14 + (i % 3) * 6 + Math.sin(t * 1.3 + i) * 1.5;
        const p = [hc[0] + Math.cos(ang) * rr, y, hc[2] + Math.sin(ang) * rr * 1.6];
        B.glow(p, 1.6, cyan, 0.85, basis, 4);
        const p2 = [hc[0] + Math.cos(ang - 0.25) * rr, y, hc[2] + Math.sin(ang - 0.25) * rr * 1.6];
        B.streak(p2, p, 0.5, cyan, 0.35, basis);
        // projection line down to emitter
        if (i % 4 === 0) B.streak([hc[0] + Math.cos(ang) * 8, hc[1], hc[2] + Math.sin(ang) * 8], p, 0.25, cyan, 0.12, basis);
      }
      // outer rotating ring
      for (let i = 0; i < 40; i++) {
        const a0 = (i / 40) * Math.PI * 2 + rot * 0.5;
        const a1 = ((i + 1) / 40) * Math.PI * 2 + rot * 0.5;
        const r = 30;
        B.streak(
          [hc[0] + Math.cos(a0) * r, hc[1] + 30, hc[2] + Math.sin(a0) * r],
          [hc[0] + Math.cos(a1) * r, hc[1] + 30, hc[2] + Math.sin(a1) * r],
          0.6, cyan, 0.4, basis);
      }
      addLight([hc[0], hc[1] + 20, hc[2]], [0.5, 0.8, 1.0], 90, 0.35, 7);
      addLight([0, 120, -330], [0.6, 0.8, 1.0], 130, 0.3, 6);
    }

    // ===== engine trails =====
    const trails = this.trailList(t);
    const tdata = st.trails.data;
    trails.forEach((tr, i) => {
      if (i >= 4096) return;
      const o = i * 11;
      tdata[o] = tr.pos[0]; tdata[o + 1] = tr.pos[1]; tdata[o + 2] = tr.pos[2];
      tdata[o + 3] = tr.quat[0]; tdata[o + 4] = tr.quat[1]; tdata[o + 5] = tr.quat[2]; tdata[o + 6] = tr.quat[3];
      tdata[o + 7] = tr.r; tdata[o + 8] = tr.len; tdata[o + 9] = tr.inten; tdata[o + 10] = tr.seed;
      // engine glow billboard at nozzle + edge sparks (spec 2.2: fine streams and motes scatter at the outer edge)
      if (i % 2 === 0) {
        B.glow(tr.pos, tr.r * 0.8, [1.0, 0.62, 0.28], 0.15 * tr.inten, basis, 0);
        const frac = (tr.seed * 7.13 + t * 0.4) % 1;
        const back = tr.len * frac;
        const lat = Math.sin(tr.seed * 31.7 + t * 2.3) * tr.r * 3.5;
        const lat2 = Math.cos(tr.seed * 17.3 + t * 1.7) * tr.r * 3.5;
        // rotate local offset (lat, lat2, back) by trail quat
        const q = tr.quat;
        const qrot = (v) => {
          const [x, y, z] = v; const [qx, qy, qz, qw] = q;
          const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
          return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
        };
        const off = qrot([lat, lat2, back]);
        B.glow([tr.pos[0] + off[0], tr.pos[1] + off[1], tr.pos[2] + off[2]], 0.6 + frac * 0.8, [1.0, 0.55, 0.22], 0.3 * (1 - frac) * tr.inten, basis, 0);
      }
    });
    st.trails.count = Math.min(trails.length, 4096);
    // engine lights (flagship + nearest escorts)
    for (let i = 0; i < this.a.flagMeta.engines.length; i++) {
      const e = this.a.flagMeta.engines[i];
      addLight(V3.add(fs.pos, e.pos), [1.0, 0.55, 0.22], e.r * 4, 0.5 + 0.2 * Math.max(0, (fleetSpeed(t) - 42) / 63), 8);
    }

    // ===== shields =====
    const shields = this.shieldList(t);
    const sdata = st.shields.data;
    shields.forEach((s, i) => {
      if (i >= 1024 || s.intensity <= 0.001) return;
      const o = i * 10;
      sdata[o] = s.center[0]; sdata[o + 1] = s.center[1]; sdata[o + 2] = s.center[2];
      sdata[o + 3] = s.radii[0]; sdata[o + 4] = s.radii[1]; sdata[o + 5] = s.radii[2];
      sdata[o + 6] = s.actT; sdata[o + 7] = s.intensity; sdata[o + 8] = s.seed; sdata[o + 9] = s.wave;
    });
    st.shields.count = Math.min(shields.length, 1024);
    // flagship hull catches the shield activation light (spec 2.9)
    if (t > EV.shieldFlag && t < EV.shieldFlag + 2.5) {
      const k = 1 - (t - EV.shieldFlag) / 2.5;
      addLight([fs.pos[0], 45, fs.pos[2]], [0.4, 0.8, 1.0], 420, 0.9 * k, 11);
    }

    // ===== weapons =====
    this._weaponsFrame(t, st, B, basis, addLight);

    // ===== impacts & explosions =====
    this._impactsFrame(t, st, B, basis, addLight);

    // ===== dust =====
    this._dustFrame(t, B, basis);

    // ===== point lights: pick top 12 by priority =====
    lights.sort((a, b) => b.prio - a.prio);
    st.pointLights = lights.slice(0, 12).map(l => ({ pos: l.pos, color: l.color, radius: l.radius, intensity: l.intensity }));

    st.billboards.count = B.count;
    st.billboards.data = B.data;
    return st;
  }

  _weaponsFrame(t, st, B, basis, addLight) {
    const flagMeta = this.a.flagMeta;
    // ----- beam -----
    const beam = this.beamState(t);
    if (beam) {
      // charge: segment glows + muzzle buildup
      if (beam.charge > 0) {
        const segs = flagMeta.beamSegments;
        for (let i = 0; i < segs.length; i++) {
          const segT = EV.chargeStart + (i / segs.length) * (EV.beamFire - EV.chargeStart - 0.6);
          const on = smoothstep(segT, segT + 0.25, t);
          if (on > 0) {
            B.glow(segs[i].pos, 6 + 4 * on, [1.0, 0.7, 0.35], 0.9 * on * beam.charge, basis, 0);
          }
        }
        const mz = beam.muzzle;
        const cs = beam.charge;
        B.glow(mz, 5 + 14 * cs, [1.0, 0.85, 0.6], 0.9 * cs, basis, 0);
        B.glow(mz, 3 + 6 * cs, [1.0, 0.95, 0.85], 1.2 * cs, basis, 4);
        addLight(mz, [1.0, 0.8, 0.5], 100, 0.8 * cs, 11);
      }
      if (beam.fire > 0.01) {
        const f = beam.fire;
        const end = beam.impact;
        // ignition ring at the muzzle + ring travelling along the beam (spec 2.5)
        if (t < EV.beamFire + 0.7) {
          const age = t - EV.beamFire;
          B.glow(beam.muzzle, 6 + age * 70, [1.0, 0.9, 0.7], 1.1 * (1 - age / 0.7), basis, 3);
          const rp = V3.add(beam.muzzle, V3.scale(beam.dir, age * 900));
          B.glow(rp, 8 + age * 30, [1.0, 0.85, 0.6], 0.8 * (1 - age / 0.7), basis, 3);
        }
        // core + glow cylinders
        st.beams.push({ start: beam.muzzle, end, radius: 2.6 + 1.0 * f, intensity: 1.8 * f, colorCore: [1.0, 0.96, 0.88], colorGlow: [1.0, 0.6, 0.25], flow: 9, seed: 1.7 });
        st.beams.push({ start: beam.muzzle, end, radius: 7 + 3 * f, intensity: 0.32 * f, colorCore: [1.0, 0.8, 0.5], colorGlow: [1.0, 0.45, 0.15], flow: 5, seed: 4.2 });
        // bright core ribbon (camera-facing, readable from any angle)
        B.ribbon(beam.muzzle, end, 2.2 + 1.2 * f, [1.0, 0.97, 0.9], 1.5 * f, basis);
        B.ribbon(beam.muzzle, end, 6.5 + 3 * f, [1.0, 0.72, 0.35], 0.35 * f, basis);
        // muzzle flare
        B.glow(beam.muzzle, 8 + 5 * f, [1.0, 0.9, 0.7], 0.7 * f, basis, 0);
        B.glow(beam.muzzle, 4, [1.0, 0.98, 0.9], 1.0 * f, basis, 4);
        // impact flare
        const flick = 0.8 + 0.2 * Math.sin(t * 40) * Math.sin(t * 13.7);
        B.glow(end, 14 + 8 * f * flick, [1.0, 0.75, 0.4], 0.9 * f, basis, 0);
        B.glow(end, 6, [1.0, 0.95, 0.85], 1.2 * f * flick, basis, 4);
        B.glow(end, 26 + 14 * f, [1.0, 0.5, 0.2], 0.22 * f, basis, 3);
        addLight(beam.muzzle, [1.0, 0.85, 0.6], 120, 0.8 * f, 12);
        addLight(end, [1.0, 0.7, 0.35], 180, 1.6 * f * flick, 12);
        // crack glow on A1 before split
        const a1 = this.fieldA[0];
        if (t < EV.a1Split + 0.5) {
          const crack = smoothstep(EV.beamFire + 0.3, EV.a1Split, t);
          const c = this.asteroidPos(a1, t);
          for (let i = 0; i < 14; i++) {
            const ang = i * 0.9 + 0.3;
            const rr = a1.r * (0.3 + 0.6 * ((i * 0.37) % 1));
            const p = [c[0] + Math.cos(ang) * rr * 0.7, c[1] + Math.sin(ang * 1.3) * rr * 0.5, c[2] + Math.sin(ang) * rr * 0.7 - a1.r * 0.5];
            B.glow(p, 3 + 5 * crack, [1.0, 0.45, 0.15], 1.4 * crack * (0.6 + 0.4 * Math.sin(t * 9 + i)), basis, 0);
          }
        }
      }
      if (beam.cease > 0) {
        const ageC = t - EV.beamEnd;
        // detaching ring travels forward as the beam breaks (spec 2.5)
        const rp2 = V3.add(beam.muzzle, V3.scale(beam.dir, 40 + ageC * 500));
        B.glow(rp2, 10 + ageC * 40, [1.0, 0.8, 0.5], 0.7 * beam.cease, basis, 3);
        // residual glow particles flying forward
        const c = beam.cease;
        for (let i = 0; i < 18; i++) {
          const tau = (t - EV.beamEnd) - (i % 6) * 0.12;
          if (tau < 0) continue;
          const sp = 260 + (i % 5) * 60;
          const p = V3.add(beam.muzzle, V3.scale(beam.dir, sp * tau + 20));
          const jitter = [(i % 3 - 1) * 6, ((i * 7) % 3 - 1) * 6, 0];
          B.glow(V3.add(p, jitter), 3 + 4 * c, [1.0, 0.7, 0.35], 0.8 * c * Math.max(0, 1 - tau / 1.6), basis, 0);
        }
        B.glow(beam.muzzle, 10 * c + 4, [1.0, 0.8, 0.5], 1.2 * c, basis, 0);
      }
    }
    // ----- pulse bolts -----
    for (const s of this.pulseShots) {
      if (t < s.tFire || t > s.tImpact + 0.15) continue;
      const tau = t - s.tFire;
      const pos = V3.add(s.muzzle, V3.scale(V3.norm(V3.sub(s.target, s.muzzle)), s.speed * tau));
      const dir = V3.norm(V3.sub(s.target, s.muzzle));
      const tail = V3.sub(pos, V3.scale(dir, 26));
      B.streak(tail, pos, 2.2, [1.0, 0.75, 0.4], 0.9, basis);
      B.glow(pos, 4.5, [1.0, 0.85, 0.6], 1.4, basis, 0);
      B.glow(pos, 2, [1.0, 0.97, 0.9], 1.8, basis, 4);
      // muzzle flash
      const mf = t - s.tFire;
      if (mf < 0.12) {
        B.glow(s.muzzle, 7 * (1 - mf / 0.12) + 2, [1.0, 0.8, 0.5], 1.6 * (1 - mf / 0.12), basis, 0);
        addLight(s.muzzle, [1.0, 0.75, 0.45], 60, 1.2 * (1 - mf / 0.12), 8);
      }
    }
    // ----- CIWS tracers -----
    for (const s of this.ciwsShots) {
      if (t < s.tFire || t > s.tImpact + 0.1) continue;
      const tau = t - s.tFire;
      const dir = V3.norm(V3.sub(s.target, s.muzzle));
      const pos = V3.add(s.muzzle, V3.scale(dir, s.speed * tau));
      const tail = V3.sub(pos, V3.scale(dir, 55));
      B.streak(tail, pos, 1.1, [1.0, 0.85, 0.55], 0.85, basis);
      B.glow(pos, 1.8, [1.0, 0.9, 0.7], 1.2, basis, 4);
      const mf = t - s.tFire;
      if (mf < 0.07) B.glow(s.muzzle, 3.5, [1.0, 0.85, 0.6], 1.3 * (1 - mf / 0.07), basis, 0);
    }
    // ----- missiles -----
    const mdata = new Float32Array(this.missiles.length * 12);
    let mcount = 0;
    for (const m of this.missiles) {
      const ms = this.missileState(m, t);
      if (!ms) {
        // trail lingers in space after the flash, then loosens and fades (spec 2.5)
        if (t > m.tImpact && t < m.tImpact + 1.6) {
          const tau = t - m.tImpact;
          const fade = 1 - tau / 1.6;
          const dir = V3.norm(V3.sub(m.impactPoint, m.ctrl));
          const tailLen = 70 * fade + 10;
          B.streak(V3.sub(m.impactPoint, V3.scale(dir, tailLen)), m.impactPoint, 2.5 * fade + 0.5, [1.0, 0.6, 0.28], 0.5 * fade, basis);
          B.glow(m.impactPoint, 6 * fade + 2, [1.0, 0.7, 0.35], 0.5 * fade, basis, 0);
        }
        continue;
      }
      // orientation from dir (missile nose is -Z)
      const yaw = Math.atan2(-ms.dir[0], -ms.dir[2]);
      const pitch = Math.asin(Math.max(-1, Math.min(1, ms.dir[1])));
      const q = quatMul(quatFromAxisAngle(0, 1, 0, yaw), quatFromAxisAngle(1, 0, 0, pitch));
      const o = mcount * 12;
      mdata[o] = ms.pos[0]; mdata[o + 1] = ms.pos[1]; mdata[o + 2] = ms.pos[2];
      mdata[o + 3] = q[0]; mdata[o + 4] = q[1]; mdata[o + 5] = q[2]; mdata[o + 6] = q[3];
      mdata[o + 7] = 1; mdata[o + 8] = 0; mdata[o + 9] = 1; mdata[o + 10] = 1; mdata[o + 11] = 1;
      mcount++;
      // trail: sample path history
      const n = 20;
      let prev = null;
      for (let k = n; k >= 0; k--) {
        const tt = t - k * 0.022;
        if (tt < m.t0) { prev = null; continue; }
        const s2 = this.missileState(m, tt);
        if (!s2) { prev = null; continue; }
        if (prev) {
          const a = 1 - k / n;
          B.ribbon(prev, s2.pos, 2.0 + 2.4 * a, [1.0, 0.62, 0.28], 0.55 * a + 0.3, basis);
        }
        prev = s2.pos;
      }
      B.glow(ms.pos, 3.5, [1.0, 0.7, 0.35], 1.2, basis, 0);
      B.glow(V3.sub(ms.pos, V3.scale(ms.dir, 8)), 2.2, [1.0, 0.9, 0.7], 1.6, basis, 4);
      addLight(ms.pos, [1.0, 0.6, 0.3], 50, 0.7, 7);
      // launch flash
      const lf = t - m.t0;
      if (lf < 0.25) B.glow(m.launch, 10 * (1 - lf / 0.25) + 3, [1.0, 0.8, 0.5], 1.5 * (1 - lf / 0.25), basis, 0);
    }
    if (mcount > 0) st.voxelDraws.push({ mesh: this.a.missileMesh, instances: mdata, count: mcount });
  }

  _impactsFrame(t, st, B, basis, addLight) {
    const chipBatch = [[], [], [], []];
    // pulse chain flashes jumping along the rock notches (spec 2.5)
    for (const ch of this.pulseChains) {
      if (t < ch.t0 || t > ch.t1 + 0.3) continue;
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        const tc = ch.t0 + (ch.t1 - ch.t0) * f;
        const age = t - tc;
        if (age < 0 || age > 0.3) continue;
        const p = V3.lerp(ch.p0, ch.p1, f);
        B.glow(p, 5 + age * 20, [1.0, 0.8, 0.5], 0.9 * (1 - age / 0.3), basis, 0);
      }
    }
    for (const im of this.impacts) {
      const tau = t - im.t;
      if (tau < 0 || tau > 4.5) continue;
      let pos = im.pos;
      if (im.type === 'split' && im.ast) pos = this.asteroidPos(im.ast, im.t);
      if (!pos) continue;
      const big = im.type === 'missile' || im.type === 'split';
      const pulse = im.type === 'pulse';
      const ciws = im.type === 'ciws';
      // flash
      const flashLife = big ? 0.7 : pulse ? 0.3 : 0.15;
      if (tau < flashLife) {
        const f = 1 - tau / flashLife;
        const size = (big ? 60 : pulse ? 16 : 6) * (0.4 + 0.6 * f) * (1 + tau * 2);
        B.glow(pos, size, [1.0, 0.85, 0.6], (big ? 2.6 : 1.6) * f, basis, 0);
        B.glow(pos, size * 0.4, [1.0, 0.97, 0.9], (big ? 3.2 : 2.0) * f, basis, 4);
        addLight(pos, [1.0, 0.75, 0.45], big ? 400 : 90, (big ? 4.0 : 1.5) * f, 12);
      }
      // shockwave ring
      if (big && tau < 0.9) {
        const r = 15 + tau * 90;
        B.glow(pos, r, [1.0, 0.6, 0.3], 0.45 * (1 - tau / 0.9), basis, 3);
      }
      // sparks
      for (const sp of im.sparks) {
        if (tau > sp.life) continue;
        const k = 1.6;
        const d = (1 - Math.exp(-k * tau)) / k;
        const p = V3.add(pos, V3.scale(sp.dir, sp.sp * d));
        const fade = 1 - tau / sp.life;
        const vel = V3.scale(sp.dir, sp.sp * Math.exp(-k * tau));
        const tail = V3.sub(p, V3.scale(vel, 0.03));
        B.streak(tail, p, sp.size * 0.5, [1.0, 0.65, 0.3], 0.9 * fade, basis);
        B.glow(p, sp.size, [1.0, 0.8, 0.5], 1.1 * fade, basis, 4);
      }
      // dust cloud
      if (big || pulse) {
        const dlife = big ? 4.0 : 1.6;
        if (tau < dlife) {
          const f = tau / dlife;
          const size = (big ? 90 : 22) * (0.3 + f * 1.2);
          B.glow(pos, size, [0.55, 0.42, 0.32], (big ? 0.30 : 0.22) * (1 - f), basis, 1);
        }
      }
      // chip voxels for ciws/pulse hits (small debris bits), batched per mesh
      if ((ciws || pulse) && tau < 2.2 && im.chips) {
        for (const ch of im.chips) {
          if (tau > ch.life) continue;
          const p = V3.add(pos, V3.add(V3.scale(ch.vel, tau), [0, -8 * tau * tau, 0]));
          const q = quatFromAxisAngle(ch.axis[0], ch.axis[1], ch.axis[2], ch.angVel * tau);
          chipBatch[ch.meshIdx].push({ p, q, scale: ch.scale, heat: Math.exp(-tau / 1.2) * 1.2 });
        }
      }
    }
    // emit batched chip draws
    for (let m = 0; m < 4; m++) {
      const list = chipBatch[m];
      if (!list.length) continue;
      const data = new Float32Array(list.length * 12);
      list.forEach((c, i) => {
        const o = i * 12;
        data[o] = c.p[0]; data[o + 1] = c.p[1]; data[o + 2] = c.p[2];
        data[o + 3] = c.q[0]; data[o + 4] = c.q[1]; data[o + 5] = c.q[2]; data[o + 6] = c.q[3];
        data[o + 7] = c.scale; data[o + 8] = c.heat; data[o + 9] = 1; data[o + 10] = 1; data[o + 11] = 1;
      });
      st.voxelDraws.push({ mesh: this.a.chipMeshes[m], instances: data, count: list.length });
    }
  }

  _dustFrame(t, B, basis) {
    // two periodic dust layers (seamless at loop wrap)
    const camPos = basis.camPos;
    // far layer: slow
    const vFar = 4500 / T_LOOP;
    for (let i = 0; i < 220; i++) {
      const seed = i * 0.618033;
      const x = ((seed * 7919) % 1 - 0.5) * 5000;
      const y = ((seed * 104729) % 1 - 0.5) * 2400;
      const z0 = (seed * 1299709) % 4500;
      const z = -6500 + ((z0 + vFar * t) % 4500);
      const p = [x, y, z];
      const d = Math.hypot(p[0] - camPos[0], p[1] - camPos[1], p[2] - camPos[2]);
      if (d > 3500) continue;
      const a = 0.25 * (1 - d / 3500);
      B.glow(p, 1.2 + (i % 3) * 0.6, [0.7, 0.78, 0.9], a, basis, 0);
    }
    // near layer: fast streaks
    const vNear = 9000 / T_LOOP;
    for (let i = 0; i < 90; i++) {
      const seed = i * 0.754877 + 0.31;
      const x = ((seed * 7919) % 1 - 0.5) * 3600;
      const y = ((seed * 104729) % 1 - 0.5) * 1600;
      const z0 = (seed * 1299709) % 9000;
      const z = -7000 + ((z0 + vNear * t) % 9000);
      const p = [x, y, z];
      const d = Math.hypot(p[0] - camPos[0], p[1] - camPos[1], p[2] - camPos[2]);
      if (d > 2200 || d < 30) continue;
      const a = 0.4 * (1 - d / 2200);
      const tail = [p[0], p[1], p[2] + 26];
      B.streak(p, tail, 0.8, [0.75, 0.82, 0.95], a, basis);
    }
    // acceleration speed streaks along the fleet column
    const v = fleetSpeed(t);
    const accel = Math.max(0, Math.min(1, (v - 60) / 50));
    if (accel > 0.02) {
      for (let i = 0; i < 70; i++) {
        const seed = i * 0.569 + 0.11;
        const x = ((seed * 7919) % 1 - 0.5) * 2600;
        const y = ((seed * 104729) % 1 - 0.5) * 1200;
        const z0 = (seed * 1299709) % 9000;
        const z = -7000 + ((z0 + vNear * 1.6 * t) % 9000);
        const p = [x, y, z];
        const d = Math.hypot(p[0] - camPos[0], p[1] - camPos[1], p[2] - camPos[2]);
        if (d > 2600 || d < 40) continue;
        const a = 0.5 * accel * (1 - d / 2600);
        B.streak(p, [p[0], p[1], p[2] + 60 + 40 * accel], 1.0, [0.8, 0.86, 1.0], a, basis);
      }
    }
  }
}

function bezier(p0, p1, p2, u) {
  const iu = 1 - u;
  return [
    iu * iu * p0[0] + 2 * iu * u * p1[0] + u * u * p2[0],
    iu * iu * p0[1] + 2 * iu * u * p1[1] + u * u * p2[1],
    iu * iu * p0[2] + 2 * iu * u * p1[2] + u * u * p2[2],
  ];
}
