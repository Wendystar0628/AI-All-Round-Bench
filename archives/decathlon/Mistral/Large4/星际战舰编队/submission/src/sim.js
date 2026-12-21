// sim.js — one global timeline, D seconds, looped. Every visual is a pure function of t.
import { h1, h3, clamp, lerp, sstep, vSub, vAdd, vScale, vNorm, vLen, vDot, vCross, vLerp, mCompose, mPoint } from './util.js';

export const D = 78;

// ---------------- fleet layout (fleet frame, flagship at origin, bow +X) ----------------
export const GUARD_POS = [
  [-320, 130, 150], [-320, -110, -140], [-180, 150, -170], [-180, -140, 160],
  [-430, 60, -190], [-430, -70, 180], [60, 170, 120], [60, -160, -130],
  [500, 60, -420], [350, -20, -480],
];
export const VANG_POS = [
  [750, 20, 260], [800, -40, -280], [900, 80, 420], [950, -90, -450], [1050, 30, 180],
  [1100, 120, -200], [1200, -60, 550], [1250, 60, -600], [1350, 0, 300], [1400, 100, -350],
  [700, 150, -150], [1150, -140, 650],
];
export const FAR_POS = [
  [1750, 60, 420], [1900, -80, -520], [2050, 140, 300], [2200, -120, -300], [2350, 40, 650], [2500, -60, -450],
];

export const SHIP_DEFS = [];
{
  let seed = 1;
  const mk = (kind, pos) => SHIP_DEFS.push({
    kind, pos, yaw: (h1(seed * 3 + 1) - 0.5) * 0.14 + (h1(seed * 7) - 0.5) * 0.1, seed: seed++,
  });
  GUARD_POS.forEach(p => mk('guard', p));
  VANG_POS.forEach(p => mk('vang', p));
  FAR_POS.forEach(p => mk('far', p));
}

// ---------------- asteroids ----------------
// [center, radius, seed, breakTime (-1 = never)]
export const ASTEROID_DEFS = [
  { c: [700, 55, -690], r: 58, seed: 11, tb: 51.5 },
  { c: [600, 10, -620], r: 44, seed: 23, tb: 54.6 },
  { c: [810, 100, -770], r: 50, seed: 37, tb: 59.0 },
  { c: [640, 120, -640], r: 27, seed: 45, tb: -1 },
  { c: [760, -30, -740], r: 19, seed: 53, tb: -1 },
  { c: [560, -60, -700], r: 14, seed: 61, tb: -1 },
  { c: [880, 30, -640], r: 33, seed: 71, tb: 55.6 },
];

// impact events: [worldPos, time, amp, flashRadius, chipCount]
export const IMPACTS = [
  [664, 6, -630, 48.7, 3.0, 26, 6],   // beam first contact A1
  [668, 14, -648, 50.2, 3.2, 30, 4],
  [660, 0, -660, 51.8, 3.4, 34, 6],   // beam deep cut
  [600, 12, -566, 50.6, 2.6, 20, 4],  // pulse hits A2
  [585, 4, -590, 51.4, 2.6, 20, 4],
  [615, 20, -600, 52.2, 2.6, 20, 3],
  [590, -6, -615, 53.0, 2.6, 20, 4],
  [880, 34, -596, 52.4, 2.4, 18, 4],  // ciws A7
  [862, 22, -620, 53.2, 2.4, 18, 4],
  [895, 44, -610, 54.0, 2.4, 18, 3],
  [810, 96, -712, 57.9, 3.4, 30, 8],  // missiles A3
  [790, 110, -730, 58.7, 3.4, 30, 6],
  [830, 88, -740, 59.4, 3.6, 34, 8],
  [640, 118, -600, 52.8, 2.2, 16, 3], // pulse splash A4
  [760, -28, -712, 54.4, 2.2, 14, 3], // splash A5
];

// ---------------- weapon schedules ----------------
const BEAM = { charge0: 46.8, t0: 48.5, t1: 53.5, from: [664, 0, 0], hit: [664, 4, -626] };
const PULSE_T0 = 50.2, PULSE_N = 6, PULSE_SHOTS = 3, PULSE_GAP = 0.13, PULSE_SPEED = 820;
const PULSE_TARGETS = [[600, 10, -620], [585, 4, -590], [615, 20, -600], [590, -6, -615], [640, 118, -600], [700, 55, -690]];
const CIWS_T0 = 52.0, CIWS_T1 = 56.0, CIWS_GAP = 0.11;
const CIWS_TARGETS = [[880, 30, -640], [862, 22, -620], [895, 44, -610], [820, 60, -680], [760, -28, -712]];
const MISSILE_T0 = 53.6, MISSILE_N = 8, MISSILE_GAP = 0.5, MISSILE_DUR = 4.3;
const MISSILE_TARGET = [810, 100, -770];

// ---------------- camera keys: [t, pos, look] ----------------
const CAM_KEYS = [
  [0.0, [820, 30, 360], [1500, 60, 0]],
  [3.5, [560, 70, 400], [300, 20, 0]],
  [7.0, [260, 100, 400], [-80, 0, -60]],
  [10.0, [520, 80, 260], [600, 15, 0]],
  [13.0, [800, 70, 150], [620, 20, 0]],
  [14.2, [400, 40, 180], [0, 0, -40]],
  [15.5, [-40, -5, -200], [-330, -6, -70]],
  [18.0, [-380, -6, -75], [-468, -6, -53]],
  [21.0, [-430, -9, -62], [-250, -8, -53]],
  [24.0, [-455, -9, -56], [-471, -6, -53]],
  [25.0, [330, 55, 45], [385, 48, 0]],
  [27.5, [380, 62, -20], [445, 56, -15]],
  [30.0, [435, 70, -38], [365, 46, 8]],
  [31.0, [10, -195, 55], [50, -110, 0]],
  [33.5, [60, -140, -50], [50, -95, 0]],
  [36.0, [95, -30, -60], [50, -90, 0]],
  [37.0, [-445, -102, 0], [-200, -100, 0]],
  [39.5, [-320, -100, -14], [-160, -100, 0]],
  [42.0, [-180, -100, 8], [-130, -100, 10]],
  [43.0, [-320, -5, -160], [650, 40, -680]],
  [47.0, [-60, 60, -330], [560, 25, -560]],
  [54.0, [150, 90, -430], [610, 45, -620]],
  [62.0, [260, 130, -490], [420, 35, -540]],
  [68.0, [-150, 180, -620], [600, 40, -300]],
  [78.0, [830, 40, 370], [1500, 70, 0]],
];
// fullscreen wipe transitions (dark structure sweeping across)
const WIPES = [[24.0, 0.9], [30.0, 0.9], [36.0, 0.9], [42.0, 0.9]];

function camAt(t) {
  let i = 0;
  while (i < CAM_KEYS.length - 2 && CAM_KEYS[i + 1][0] <= t) i++;
  const [t0, p0, l0] = CAM_KEYS[i], [t1, p1, l1] = CAM_KEYS[i + 1];
  const u = sstep(t0, t1, t);
  return { pos: vLerp(p0, p1, u), look: vLerp(l0, l1, u) };
}

export function thrustAt(t) {
  if (t < 8) return 0.35 + 0.65 * Math.exp(-t / 2.0);
  if (t < 64) return 0.38;
  return lerp(0.38, 1.0, sstep(64, 68, t));
}
export function expandAt(t) {
  return sstep(44, 47, t) * (1 - sstep(60, 64, t));
}
function shieldAlpha(t, i) {
  const on0 = 62 + i * 0.16, onDur = 1.4;
  const tt = t < 3 ? t + D : t;
  const off0 = 76 + i * 0.16, offDur = 4.5;
  const aOn = sstep(on0, on0 + onDur, t);
  const aOff = 1 - sstep(off0, off0 + offDur, tt);
  return clamp(aOn * aOff, 0, 1);
}

// craft D (launcher) keyframes
const CRAFT_D_KEYS = [
  [0, [-420, -12, -62]], [13, [-420, -12, -62]],
  [16.5, [-260, -6, -150]], [24, [-40, 10, -190]], [32, [200, 40, -170]],
  [40, [420, 20, -120]], [44, [60, -5, -170]], [45.5, [-180, -6, -160]],
  [46.5, [-320, -8, -90]], [47.5, [-420, -12, -62]], [78, [-420, -12, -62]],
];
function keysAt(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[i + 1];
  return vLerp(p0, p1, sstep(t0, t1, t));
}

// ---------------- main state ----------------
// S = state. ctx holds prebuilt voxel objects (set by main.js)
export function stateAt(t, ctx) {
  const S = { t, sprites: [], tracers: [], flames: [], shields: [], voxDraws: [], beam: null, beamGlow: null, wipe: null };
  const cam = camAt(t);
  S.camPos = cam.pos; S.camLook = cam.look;
  const cam2 = camAt(Math.min(t + 0.12, D));
  S.streak = clamp(vLen(vSub(cam2.pos, cam.pos)) / 0.12 / 320, 0, 1) * 0.85 + thrustAt(t) * 0.15;

  const thr = thrustAt(t);
  const exp = expandAt(t);
  const flagM = mCompose(0, 0, 0, 0, 0.006 * Math.sin(t * 0.4), 0);
  S.voxDraws.push({ obj: ctx.flagship, model: flagM });

  // ships
  S.ships = [];
  SHIP_DEFS.forEach((sd, i) => {
    const e = exp * (sd.kind === 'far' ? 0.3 : 1);
    const pos = [sd.pos[0], sd.pos[1] * (1 + e * 0.5), sd.pos[2] * (1 + e * 0.5) + Math.sin(t * 0.3 + sd.seed) * 3];
    const yaw = sd.yaw + 0.012 * Math.sin(t * 0.4 + sd.seed * 2);
    const m = mCompose(pos[0], pos[1], pos[2], 0, yaw, 0);
    const dims = sd.kind === 'guard' ? { sx: 100, sy: 36, sz: 42, noz: [[-88, 7, 7], [-88, -7, -7]] }
      : { sx: 118, sy: 32, sz: 38, noz: [[-103, 6, 6], [-103, -6, -6]] };
    S.voxDraws.push({ obj: sd.kind === 'guard' ? ctx.guardian : ctx.vanguard, model: m });
    // flames
    for (const n of dims.noz) {
      const p0 = mPoint(m, n);
      const back = mPoint(m, [n[0] - 10, n[1], n[2]]);
      const dir = vNorm(vSub(back, p0));
      const len = 26 + thr * 110;
      S.flames.push({ p0, p1: vAdd(p0, vScale(dir, len)), r: 5 + thr * 7.5, inten: 0.45 + thr * 0.8 });
    }
    const sa = shieldAlpha(t, i + 1);
    if (sa > 0.01) S.shields.push({ model: mCompose(pos[0], pos[1], pos[2], 0, yaw, 0, dims.sx, dims.sy, dims.sz), alpha: sa });
    S.ships.push({ m, sd, thrust: thr });
  });
  // flagship shield + flames
  {
    const sa = shieldAlpha(t, 0);
    if (sa > 0.01) S.shields.push({ model: mCompose(0, 0, 0, 0, 0, 0, 585, 118, 105), alpha: sa });
    for (const n of [[-546, 14, 14], [-546, 14, -14], [-546, -14, 14], [-546, -14, -14]]) {
      const p0 = mPoint(flagM, n);
      const back = mPoint(flagM, [n[0] - 10, n[1], n[2]]);
      const dir = vNorm(vSub(back, p0));
      const len = 42 + thr * 160;
      S.flames.push({ p0, p1: vAdd(p0, vScale(dir, len)), r: 8 + thr * 11, inten: 0.5 + thr * 0.9 });
    }
  }

  // small craft
  const craftPaths = [
    (t) => { const a = t / 26 * Math.PI * 2; return [[Math.cos(a) * 330, 25 + 45 * Math.sin(a * 2), Math.sin(a) * 270], a + Math.PI / 2]; },
    (t) => { const a = t / 39 * Math.PI * 2 + 2; return [[Math.cos(a) * 230 - 60, -25 + 30 * Math.sin(a), Math.sin(a) * 190 + 40], a + Math.PI / 2]; },
    (t) => { const a = t / D * Math.PI * 2; return [[Math.cos(a) * 420 + 150, 60 * Math.sin(a * 2), Math.sin(a) * 330 - 60], a + Math.PI / 2]; },
    (t) => { const p = keysAt(CRAFT_D_KEYS, t); const p2 = keysAt(CRAFT_D_KEYS, Math.min(t + 0.3, D)); const d = vSub(p2, p); const yaw = Math.atan2(-d[2], d[0]); return [p, yaw]; },
  ];
  craftPaths.forEach((f, i) => {
    const [p, yaw] = f(t);
    S.voxDraws.push({ obj: ctx.craft, model: mCompose(p[0], p[1], p[2], 0, yaw, 0) });
    const p0 = [p[0] - Math.cos(yaw) * 12, p[1], p[2] + Math.sin(yaw) * 12];
    S.flames.push({ p0, p1: vAdd(p0, [-Math.cos(yaw), 0, Math.sin(yaw)].map((v, k) => v * (14 + thr * 10))), r: 2.2, inten: 0.7 });
  });

  // asteroids & chunks
  S.asteroids = ctx.asteroids.map((a, ai) => {
    const def = ASTEROID_DEFS[ai];
    return a.chunks.map((ch, ci) => {
      let m;
      if (def.tb > 0 && t > def.tb) {
        const dt = t - def.tb;
        const sp = ch.speed;
        const off = vScale(ch.vel, dt * sp);
        m = mCompose(def.c[0] + off[0], def.c[1] + off[1] + ch.rise * dt * dt * 0.5, def.c[2] + off[2],
          ch.rot[0] * dt, ch.rot[1] * dt, ch.rot[2] * dt);
      } else {
        m = mCompose(def.c[0], def.c[1], def.c[2], 0, 0, 0);
      }
      S.voxDraws.push({ obj: ch.obj, model: m });
      return m;
    });
  });

  // chips (voxel fragments)
  for (const chip of ctx.chips) {
    if (t < chip.t0 || t > chip.t0 + chip.life) continue;
    const dt = t - chip.t0;
    const sc = t > chip.t0 + chip.life - 0.4 ? Math.max(0, (chip.t0 + chip.life - t) / 0.4) : 1;
    const p = vAdd(chip.p0, vScale(chip.vel, dt));
    S.voxDraws.push({ obj: chip.obj, model: mCompose(p[0], p[1], p[2], chip.rot[0] * dt, chip.rot[1] * dt, chip.rot[2] * dt, sc, sc, sc) });
  }

  // interior dynamics
  S.voxDraws.push({ obj: ctx.holo, model: mCompose(385, 56, 0, 0, t * 0.9, 0) });
  const ringY = [-182, -132, -82];
  for (let i = 0; i < 3; i++)
    S.voxDraws.push({ obj: ctx.coreRings[i], model: mCompose(50, ringY[i], 0, 0, t * (0.35 + i * 0.22) * (i % 2 ? -1 : 1), 0.06 * Math.sin(t * 0.5 + i)) });
  for (let i = 0; i < 6; i++) {
    const x = -450 + ((t * 34 + i * 53) % 300);
    S.voxDraws.push({ obj: ctx.corrBlock, model: mCompose(x, -127, 0, 0, 0, 0) });
  }
  for (let i = 0; i < 2; i++) {
    const ang = 0.55 * Math.sin(t * 0.8 + i * 2.1);
    S.voxDraws.push({ obj: ctx.corrArm, model: mCompose(-300 + i * 80, -128, i ? 20 : -20, 0, 0, ang) });
    S.voxDraws.push({ obj: ctx.corrArm, model: mCompose(-300 + i * 80, -128, i ? -20 : 20, 0, 0, -ang) });
  }

  // ---------------- weapons ----------------
  // beam main gun
  if (t >= BEAM.charge0 && t < BEAM.t1) {
    const ch = clamp((t - BEAM.charge0) / (BEAM.t0 - BEAM.charge0), 0, 1);
    S.beamGlow = { pos: mPoint(flagM, BEAM.from), s: 5 + ch * 18, a: 0.35 + ch * 1.3, color: [0.5, 0.85, 1.0] };
    if (t >= BEAM.t0) {
      const to = BEAM.hit;
      S.beam = { from: mPoint(flagM, BEAM.from), to, r: 4.2, inten: 1.0 };
      // continuous impact glow
      S.sprites.push({ pos: to, size: 30, color: [0.5, 0.85, 1.0], alpha: 1.3, type: 0 });
      S.sprites.push({ pos: to, size: 58, color: [0.3, 0.6, 1.0], alpha: 0.55, type: 1 });
    }
  }
  // pulse bolts
  const turrets = ctx.turrets;
  for (let i = 0; i < PULSE_N; i++) {
    const t0 = PULSE_T0 + i * 0.45;
    for (let s = 0; s < PULSE_SHOTS; s++) {
      const ts = t0 + s * PULSE_GAP;
      if (t < ts || t > ts + 2.2) continue;
      const mzl = turrets[i].muzzle;
      const from = mPoint(flagM, mzl);
      const tgt = PULSE_TARGETS[(i + s) % PULSE_TARGETS.length];
      const dir = vNorm(vSub(tgt, from));
      const hitT = ts + vLen(vSub(tgt, from)) / PULSE_SPEED;
      if (t > hitT + 0.5) continue;
      if (t <= hitT) {
        const p = vAdd(from, vScale(dir, PULSE_SPEED * (t - ts)));
        S.sprites.push({ pos: p, size: 9, color: [0.55, 0.9, 1.0], alpha: 2.2, type: 0 });
        for (let k = 1; k <= 4; k++) {
          const pt = vAdd(from, vScale(dir, PULSE_SPEED * (t - ts - k * 0.016)));
          if (t - ts - k * 0.016 > 0) S.sprites.push({ pos: pt, size: 6, color: [0.35, 0.75, 1.0], alpha: 1.4 - k * 0.3, type: 0 });
        }
        S.sprites.push({ pos: from, size: 12 + h1(i * 9 + s) * 6, color: [0.6, 0.9, 1.0], alpha: 1.8, type: 0 });
      } else {
        S.sprites.push({ pos: tgt, size: 22, color: [0.6, 0.9, 1.0], alpha: (hitT + 0.5 - t) * 3, type: 0 });
      }
    }
  }
  // CIWS tracers
  const ciwsShips = [SHIP_DEFS[8], SHIP_DEFS[9]]; // G9, G10
  for (let k = 0; k < 40; k++) {
    const ts = CIWS_T0 + k * CIWS_GAP;
    if (t < ts || t > ts + 0.14) continue;
    const sd = ciwsShips[k % 2];
    const m = S.ships[8 + (k % 2)].m;
    const from = mPoint(m, [0, 10, k % 4 < 2 ? 50 : -50]);
    const tgt = CIWS_TARGETS[k % CIWS_TARGETS.length];
    const jitter = [ (h1(k * 31) - 0.5) * 26, (h1(k * 57) - 0.5) * 26, (h1(k * 83) - 0.5) * 26 ];
    const to = vAdd(tgt, jitter);
    S.tracers.push({ p0: from, p1: to, a: (1 - (t - ts) / 0.14) * 2.0, color: [1.0, 0.85, 0.5] });
    if (k % 3 === 0) S.sprites.push({ pos: to, size: 10, color: [1.0, 0.8, 0.45], alpha: 1.6, type: 0 });
  }
  // missiles
  const launchers = [SHIP_DEFS[1], SHIP_DEFS[7]]; // V2, V8
  for (let k = 0; k < MISSILE_N; k++) {
    const ts = MISSILE_T0 + k * MISSILE_GAP;
    if (t < ts) continue;
    const shipIdx = k % 2 === 0 ? 11 : 17; // V2=11, V8=17 in SHIP_DEFS
    const sm = S.ships[shipIdx].m;
    const p0 = mPoint(sm, [0, 7, k % 2 === 0 ? 34 : -34]);
    const tgt = vAdd(MISSILE_TARGET, [(h1(k * 17) - 0.5) * 60, (h1(k * 29) - 0.5) * 50, (h1(k * 43) - 0.5) * 60]);
    const ctrl = [(p0[0] + tgt[0]) / 2, Math.max(p0[1], tgt[1]) + 130, (p0[2] + tgt[2]) / 2];
    const s = clamp((t - ts) / MISSILE_DUR, 0, 1);
    const se = Math.pow(s, 1.7);
    const bez = (a, b, c) => vAdd(vAdd(vScale(a, (1 - se) * (1 - se)), vScale(b, 2 * (1 - se) * se)), vScale(c, se * se));
    const p = bez(p0, ctrl, tgt);
    if (s < 1) {
      // missile body (small elongated sprite cross) + trail
      S.sprites.push({ pos: p, size: 7, color: [1.0, 0.9, 0.6], alpha: 2.4, type: 0 });
      for (let j = 1; j <= 8; j++) {
        const sj = clamp((t - ts - j * 0.05) / MISSILE_DUR, 0, 1);
        if (sj <= 0 || sj >= 1) continue;
        const sej = Math.pow(sj, 1.7);
        const pjj = vAdd(vAdd(vScale(p0, (1 - sej) * (1 - sej)), vScale(ctrl, 2 * (1 - sej) * sej)), vScale(tgt, sej * sej));
        S.sprites.push({ pos: pjj, size: 10 - j, color: [1.0, 0.7, 0.35], alpha: 0.5 * (1 - j / 9), type: 0 });
      }
    } else if (t < ts + MISSILE_DUR + 0.8) {
      S.sprites.push({ pos: tgt, size: 42, color: [1.0, 0.7, 0.38], alpha: (ts + MISSILE_DUR + 0.8 - t) * 1.9, type: 0 });
      S.sprites.push({ pos: tgt, size: 80, color: [1.0, 0.5, 0.25], alpha: (ts + MISSILE_DUR + 0.8 - t) * 0.9, type: 1 });
    }
  }
  // explosion sprites at scripted impacts + chunk breaks
  for (const [pos, ti, amp, fr, nc] of IMPACTS) {
    if (t >= ti && t < ti + 1.2) {
      const u = (t - ti) / 1.2;
      S.sprites.push({ pos, size: 14 + amp * 13 * (1 + u), color: [1.0, 0.72, 0.4], alpha: amp * (1.0 - u), type: 0 });
      S.sprites.push({ pos, size: 26 + amp * 17 * u, color: [1.0, 0.5, 0.25], alpha: amp * 0.28 * (1 - u), type: 1 });
    }
  }
  for (const def of ASTEROID_DEFS) {
    if (def.tb > 0 && t >= def.tb && t < def.tb + 1.6) {
      const u = (t - def.tb) / 1.6;
      S.sprites.push({ pos: def.c, size: def.r * (1.1 + u * 0.7), color: [1.0, 0.8, 0.55], alpha: 1.7 * (1 - u), type: 0 });
      S.sprites.push({ pos: def.c, size: def.r * (1.6 + u * 1.6), color: [0.9, 0.55, 0.35], alpha: 0.7 * (1 - u), type: 1 });
    }
  }
  // engine glow sprites at nozzles
  for (const f of S.flames) {
    if (f.inten > 0.05) S.sprites.push({ pos: f.p0, size: f.r * 1.9, color: [0.4, 0.75, 1.0], alpha: 0.38 * f.inten, type: 0 });
  }
  // drifting debris motes around camera
  for (let i = 0; i < 110; i++) {
    const bx = (h1(i * 3 + 1) - 0.5) * 700, by = (h1(i * 5 + 2) - 0.5) * 320, bz = (h1(i * 7 + 3) - 0.5) * 700;
    const drift = vScale(vSub(S.camPos, camAt(0).pos), 1.0);
    let x = bx - drift[0], y = by - drift[1], z = bz - drift[2];
    x = ((x % 700) + 700) % 700 - 350; y = ((y % 320) + 320) % 320 - 160; z = ((z % 700) + 700) % 700 - 350;
    const p = [S.camPos[0] + x, S.camPos[1] + y, S.camPos[2] + z];
    if (vLen(vSub(p, S.camPos)) < 6) continue;
    S.sprites.push({ pos: p, size: 0.8 + h1(i * 11) * 1.6, color: [0.35, 0.42, 0.55], alpha: 0.35, type: 2 });
  }

  // wipes
  for (const [w0, wdur] of WIPES) {
    if (t >= w0 - 0.45 && t <= w0 + wdur - 0.45 + 0.9) {
      const u = (t - (w0 - 0.45)) / (wdur + 0.9 - 0.45 + 0.45);
      if (u > 0 && u < 1) S.wipe = { u };
    }
  }
  return S;
}
