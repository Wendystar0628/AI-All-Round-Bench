// Deterministic helicopter simulation shared by the runtime and the flight
// scene authoring tools.  Nothing in this module touches the DOM or timers.
// Fixed physics step: 1/60 s.  FX is sampled at 1/30 s.

export const SIM_DT = 1 / 60;
export const FX_DT = 1 / 30;
export const GRAVITY = 9.81;
export const MAX_THRUST = 17.2;
export const GROUND_CLEAR = 1.42;
export const INSTABILITY = 5.2;
export const CYCLIC_AUTHORITY = 8.5;
export const ATT_DAMPING = 0.9;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createRng(seed) {
  return { state: (seed >>> 0) || 1 };
}
export function rngNext(r) {
  // mulberry32, state stored as a plain integer so it survives snapshots.
  let s = (r.state + 0x6D2B79F5) >>> 0;
  r.state = s;
  let t = Math.imul(s ^ (s >>> 15), s | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function rngRange(r, a, b) { return a + (b - a) * rngNext(r); }

export function terrainHeight(scene, x, z) {
  const t = scene.terrain || {};
  const base = t.base ?? 0;
  let h = base;
  for (const hill of (t.hills || [])) {
    const dx = x - hill.x, dz = z - hill.z;
    const d2 = dx * dx + dz * dz;
    h += (hill.h || 0) * Math.exp(-d2 / (2 * (hill.r || 10) * (hill.r || 10)));
  }
  // Level landing pads and blend them smoothly into the terrain.
  for (const pad of (scene.helipads || [])) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    const inner = (pad.radius || 7) * 1.02;
    const outside = (pad.radius || 7) * 2.1;
    if (d < outside) {
      const w = 1 - smoothstep(inner, outside, d);
      const py = pad.y ?? base;
      h = lerp(h, py, w);
    }
  }
  return h;
}

export function nearestPad(scene, x, z) {
  let best = null, bestD = Infinity;
  for (const p of (scene.helipads || [])) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < (p.radius || 7) * 0.92 && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

export function getPad(scene, id) {
  return (scene.helipads || []).find(p => p.id === id) || (scene.helipads || [])[0];
}

export function initialSim(scene, opts = {}) {
  const pad = getPad(scene, opts.pad || 'A') || { x: 0, z: 0, y: 0, radius: 7 };
  const gy = pad.y ?? terrainHeight(scene, pad.x, pad.z);
  const env = scene.environment || {};
  const wind = env.wind || { x: 0, z: 0 };
  return {
    t: opts.startTime || 0,
    pos: { x: pad.x, y: gy + GROUND_CLEAR, z: pad.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: opts.yaw ?? pad.yaw ?? 0,
    roll: 0, pitch: 0,
    rollRate: 0, pitchRate: 0, yawRate: 0,
    rotor: 0, rotorAngle: 0, tailAngle: 0,
    control: { c: 0.08, roll: 0, pitch: 0, yaw: 0 },
    controlSeq: 0,
    fault: opts.fault || 'none',
    health: { body: 1, tailRotor: 1, mainRotor: 1, engine: 1 },
    onGround: true, crashed: false, crashCount: 0,
    landed: false, landedPad: null,
    lastCrash: null,
    airTime: 0, maxAlt: 0,
    wind: { x: wind.x || 0, z: wind.z || 0 },
    targetHeading: opts.targetHeading ?? (pad.yaw || 0),
    reason: '',
    eventCount: 0,
  };
}

export function faultActive(s, name) {
  return s.fault === name;
}

export function setFault(s, name) {
  if (!name || name === 'none' || name === 'clear') { s.fault = 'none'; return; }
  s.fault = name;
  s.eventCount = (s.eventCount || 0) + 1;
}

function triggerCrash(scene, s, reason) {
  if (s.crashed) return;
  const gy = terrainHeight(scene, s.pos.x, s.pos.z);
  s.crashed = true;
  s.crashCount += 1;
  s.onGround = false;
  s.landed = false;
  s.reason = reason;
  s.health.body = Math.max(0.1, s.health.body - 0.55);
  s.health.tailRotor = Math.max(0.05, s.health.tailRotor - 0.4);
  s.health.mainRotor = Math.max(0.05, s.health.mainRotor - 0.45);
  s.health.engine = Math.max(0.05, s.health.engine - 0.35);
  s.health.skids = 0.2;
  s.lastCrash = {
    count: s.crashCount,
    t: s.t,
    x: s.pos.x, y: s.pos.y, z: s.pos.z,
    vx: s.vel.x, vy: s.vel.y, vz: s.vel.z,
    roll: s.roll, pitch: s.pitch, yaw: s.yaw,
    groundY: gy,
    reason,
  };
  // A small crash bounce and an uncontrolled tumble.
  s.vel.y = Math.max(s.vel.y * -0.28, 1.4);
  s.vel.x *= 0.72; s.vel.z *= 0.72;
  s.rollRate += (reason === 'obstacle' ? -1.2 : 1.7) + (s.roll > 0 ? -0.8 : 0.8);
  s.pitchRate += 1.3;
  s.yawRate += 1.8;
  s.eventCount += 1;
}

export function stepSim(scene, s, dt, opts = {}) {
  const prevT = s.t;
  s.t += dt;
  const show = scene.show || {};

  // Apply pre-authored show controls / fault events at their recorded times.
  if (opts.autoShow) {
    const rec = show.recording || {};
    const controls = rec.controls || [];
    for (let i = controls.length - 1; i >= 0; i--) {
      const c = controls[i];
      const ct = Array.isArray(c) ? c[0] : c.t;
      if (ct <= prevT + 1e-7) {
        if (Array.isArray(c)) {
          s.control = { c: c[1], roll: c[2], pitch: c[3], yaw: c[4] };
        } else {
          s.control = { c: c.c, roll: c.roll, pitch: c.pitch, yaw: c.yaw };
        }
        break;
      }
    }
    for (const f of (show.faults || [])) {
      // Apply at the start of the step whose timestamp matches the fault, so
      // the recorded show and the authoring pilot share the same timeline.
      if (f.t > prevT - dt - 1e-7 && f.t <= prevT + 1e-7) setFault(s, f.part || 'tailRotor');
    }
  }

  const wind = s.wind || { x: 0, z: 0 };
  const windMag = Math.hypot(wind.x, wind.z);
  const collect = clamp(s.control.c, 0, 1.25);
  let mainFactor = s.health.mainRotor;
  let engineFactor = s.health.engine;
  let tailFactor = s.health.tailRotor;
  if (faultActive(s, 'mainRotor')) { mainFactor *= 0.46; }
  if (faultActive(s, 'engine')) { engineFactor *= 0.18; }
  if (faultActive(s, 'tailRotor')) { tailFactor *= 0.10; }
  if (s.crashed) { mainFactor *= 0.12; engineFactor *= 0.2; }

  let rotorTarget = clamp(0.16 + 1.36 * collect, 0, 1.08) * engineFactor * (0.4 + 0.6 * mainFactor);
  if (s.crashed) rotorTarget *= 0.25;
  if (s.onGround && !s.crashed && collect < 0.2) rotorTarget = Math.min(rotorTarget, 0.28);
  s.rotor += (rotorTarget - s.rotor) * Math.min(1, 1.55 * dt);
  s.rotor = clamp(s.rotor, 0, 1.12);
  s.rotorAngle += s.rotor * 46 * dt;
  s.tailAngle += s.rotor * tailFactor * 78 * dt;
  s.controlSeq = s.controlSeq || 0;

  const fwdX = Math.sin(s.yaw), fwdZ = Math.cos(s.yaw);
  const rightX = Math.cos(s.yaw), rightZ = -Math.sin(s.yaw);
  const thrust = MAX_THRUST * s.rotor * collect * mainFactor * engineFactor;
  const cosTilt = Math.cos(s.roll) * Math.cos(s.pitch);

  const gy = terrainHeight(scene, s.pos.x, s.pos.z);
  const groundY = gy + GROUND_CLEAR;
  const agl = s.pos.y - groundY;

  // ------------------------------------------------------------------
  // Crashed wreck: ballistic pieces settle on the visible terrain.
  // ------------------------------------------------------------------
  if (s.crashed) {
    const drag = 0.16;
    s.vel.x += (-s.vel.x * drag + wind.x * 0.012) * dt;
    s.vel.z += (-s.vel.z * drag + wind.z * 0.012) * dt;
    s.vel.y -= GRAVITY * dt;
    s.pos.x += s.vel.x * dt;
    s.pos.y += s.vel.y * dt;
    s.pos.z += s.vel.z * dt;
    s.roll += s.rollRate * dt;
    s.pitch += s.pitchRate * dt;
    s.yaw += s.yawRate * dt;
    s.rollRate *= Math.exp(-0.45 * dt);
    s.pitchRate *= Math.exp(-0.45 * dt);
    s.yawRate *= Math.exp(-0.65 * dt);
    const g2 = terrainHeight(scene, s.pos.x, s.pos.z) + GROUND_CLEAR - 0.28;
    if (s.pos.y <= g2) {
      s.pos.y = g2;
      if (s.vel.y < -0.5) {
        s.vel.y = -s.vel.y * 0.30;
        s.rollRate += (s.vel.x * 0.1);
        s.pitchRate += (s.vel.z * 0.1);
      } else {
        s.vel.y = 0;
      }
      const fr = Math.exp(-5.5 * dt);
      s.vel.x *= fr; s.vel.z *= fr;
      s.rollRate *= Math.exp(-3.8 * dt);
      s.pitchRate *= Math.exp(-3.8 * dt);
      s.yawRate *= Math.exp(-2.6 * dt);
      s.onGround = true;
    }
    s.airTime += dt;
    return;
  }

  // ------------------------------------------------------------------
  // Attitude dynamics: an inverted pendulum held up by the flight computer.
  // ------------------------------------------------------------------
  const cy = clamp(s.control.roll, -1, 1);
  const cp = clamp(s.control.pitch, -1, 1);
  const cyaw = clamp(s.control.yaw, -1, 1);
  const gustPhase = s.t * 2.3;
  const gustRoll = Math.sin(gustPhase * 1.7 + 0.3) * 0.22 + Math.sin(gustPhase * 0.61) * 0.14;
  const gustPitch = Math.sin(gustPhase * 1.3 + 1.1) * 0.2 + Math.cos(gustPhase * 0.47) * 0.12;
  const windTiltX = wind.x * 0.018 + gustRoll * (0.15 + 0.08 * (windMag / 4)) * (0.35 + 0.65 * s.rotor);
  const windTiltZ = wind.z * 0.018 + gustPitch * (0.15 + 0.08 * (windMag / 4)) * (0.35 + 0.65 * s.rotor);
  let rollAcc = INSTABILITY * Math.sin(s.roll) + CYCLIC_AUTHORITY * cy - ATT_DAMPING * s.rollRate + windTiltX;
  let pitchAcc = INSTABILITY * Math.sin(s.pitch) + CYCLIC_AUTHORITY * cp - ATT_DAMPING * s.pitchRate + windTiltZ;
  let yawAcc = 6.5 * cyaw * (0.25 + 0.75 * tailFactor) - 3.0 * s.yawRate;
  if (faultActive(s, 'tailRotor')) {
    yawAcc += 2.2 + 0.55 * Math.sin(s.t * 4.1 + 0.5);
    rollAcc += 0.034 * s.yawRate;
    pitchAcc += 0.022 * Math.sin(s.t * 3.0) * (0.5 + s.rotor);
  }
  if (faultActive(s, 'mainRotor')) {
    rollAcc += 0.95 + 0.35 * Math.sin(s.t * 6.7);
    pitchAcc += 0.52 * Math.cos(s.t * 5.1);
  }
  if (faultActive(s, 'engine')) {
    rollAcc += 0.45 * Math.sin(s.t * 3.3);
  }
  // Rotor downwash / forward speed gives a mild weathervane yaw stability.
  yawAcc += -Math.sin(s.yaw - s.targetHeading) * 0.06 * (s.rotor > 0.4 ? 1 : 0);

  if (s.onGround) {
    // While the skids rest on the pad, ground reaction keeps attitude level.
    const hold = Math.exp(-12 * dt);
    s.rollRate = s.rollRate * hold - s.roll * 12 * dt;
    s.pitchRate = s.pitchRate * hold - s.pitch * 12 * dt;
    s.yawRate *= Math.exp(-8 * dt);
    s.roll *= Math.exp(-10 * dt);
    s.pitch *= Math.exp(-10 * dt);
    s.rollRate = clamp(s.rollRate, -2, 2);
    s.pitchRate = clamp(s.pitchRate, -2, 2);
    s.yawAcc = 0;
  }
  s.rollRate = clamp(s.rollRate + rollAcc * dt, -4.2, 4.2);
  s.pitchRate = clamp(s.pitchRate + pitchAcc * dt, -4.2, 4.2);
  s.yawRate = clamp(s.yawRate + yawAcc * dt, -5.2, 5.2);
  if (!s.onGround || !s.crashed) {
    s.roll += s.rollRate * dt;
    s.pitch += s.pitchRate * dt;
    s.yaw += s.yawRate * dt;
  }
  // Prevent full loops from producing odd sing() behavior while wrecking.
  if (s.onGround && thrust < GRAVITY * 0.98) {
    s.roll = 0; s.pitch = 0;
  }

  // ------------------------------------------------------------------
  // Forces & integration
  // ------------------------------------------------------------------
  const cosR = Math.cos(s.roll), sinR = Math.sin(s.roll);
  const cosP = Math.cos(s.pitch), sinP = Math.sin(s.pitch);
  const verticalThrust = thrust * cosTilt;
  const horizFwd = thrust * sinP * cosR;
  const horizRight = thrust * sinR;
  let ax = horizFwd * fwdX + horizRight * rightX;
  let az = horizFwd * fwdZ + horizRight * rightZ;
  let ay = verticalThrust - GRAVITY;

  const dragH = 0.16 + 0.01 * Math.hypot(s.vel.x, s.vel.z);
  ax += -s.vel.x * dragH + wind.x * 0.055 * (0.25 + 0.75 * Math.min(1, s.rotor));
  az += -s.vel.z * dragH + wind.z * 0.055 * (0.25 + 0.75 * Math.min(1, s.rotor));
  const airDensity = 0.02;
  ay += -s.vel.y * (0.26 + airDensity * s.rotor);

  // On the pad before liftoff: normal force cancels downward motion.
  if (s.onGround && ay < 0) { ay = 0; }

  s.vel.x += ax * dt;
  s.vel.y += ay * dt;
  s.vel.z += az * dt;
  s.pos.x += s.vel.x * dt;
  s.pos.y += s.vel.y * dt;
  s.pos.z += s.vel.z * dt;

  // Stay within the authored play field.
  const limit = (scene.terrain?.size || 240) * 0.46;
  s.pos.x = clamp(s.pos.x, -limit, limit);
  s.pos.z = clamp(s.pos.z, -limit, limit);

  // ------------------------------------------------------------------
  // Obstacles (hangar, tower, containers) are actual collision volumes.
  // ------------------------------------------------------------------
  for (const ob of (scene.obstacles || [])) {
    if (!ob.collide && ob.collide !== undefined) continue;
    const baseY = terrainHeight(scene, ob.x, ob.z);
    const halfW = (ob.w || 6) * 0.5 + 1.15;
    const halfD = (ob.d || 6) * 0.5 + 1.15;
    const top = baseY + (ob.h || 5) + 0.4;
    if (Math.abs(s.pos.x - ob.x) < halfW && Math.abs(s.pos.z - ob.z) < halfD &&
        s.pos.y > baseY - 1.0 && s.pos.y < top + GROUND_CLEAR) {
      const spd = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
      if (agl < 0.7 || spd > 3.2) {
        triggerCrash(scene, s, 'obstacle');
        s.vel.x = -s.vel.x * 0.35; s.vel.z = -s.vel.z * 0.35;
        s.pos.x -= Math.sign(s.pos.x - ob.x) * 0.4;
        s.pos.z -= Math.sign(s.pos.z - ob.z) * 0.4;
        return;
      }
    }
  }

  if (!s.onGround) s.airTime += dt;
  s.maxAlt = Math.max(s.maxAlt || 0, Math.max(0, s.pos.y - groundY));

  // ------------------------------------------------------------------
  // Ground contact, soft landing, hard crash.
  // ------------------------------------------------------------------
  const gy2 = terrainHeight(scene, s.pos.x, s.pos.z);
  const groundY2 = gy2 + GROUND_CLEAR;
  if (s.pos.y <= groundY2) {
    const wasAirborne = !s.onGround;
    const vy = s.vel.y;
    const hSpeed = Math.hypot(s.vel.x, s.vel.z);
    const tilt = Math.max(Math.abs(s.roll), Math.abs(s.pitch));
    s.pos.y = groundY2;
    if (wasAirborne) {
      if (vy < -3.4 || hSpeed > 8.5 || tilt > 0.62) {
        triggerCrash(scene, s, 'ground');
        return;
      }
      // A controlled touchdown.
      s.vel.y = 0;
      s.onGround = true;
      const fr = Math.exp(-5.0 * dt);
      s.vel.x *= fr; s.vel.z *= fr;
      s.rollRate *= 0.35; s.pitchRate *= 0.35; s.yawRate *= 0.55;
      const pad = nearestPad(scene, s.pos.x, s.pos.z);
      if (pad && pad.id !== 'A' && hSpeed < 3.6 && tilt < 0.32) {
        s.landed = true;
        s.landedPad = pad.id;
      }
    } else {
      s.vel.y = 0;
      if (thrust * cosTilt < GRAVITY * 0.99) {
        const fr = Math.exp(-7.0 * dt);
        s.vel.x *= fr; s.vel.z *= fr;
      }
    }
    // Liftoff when vertical thrust exceeds weight.
    if (verticalThrust > GRAVITY * 1.015 && s.rotor > 0.5) {
      s.onGround = false;
      s.vel.y = Math.max(s.vel.y, 0.25);
      s.landed = false;
      s.landedPad = null;
    }
  } else if (s.onGround) {
    s.onGround = false;
  }
}

// ---------------------------------------------------------------------------
// FX (owned by the FX service process in the runtime)
// ---------------------------------------------------------------------------

export function initialFx(scene, seed = 240024) {
  return {
    time: 0,
    rng: createRng(seed),
    particles: [],
    debris: [],
    lastCrashCount: 0,
    crashSpawned: false,
    emitAcc: { dust: 0, smoke: 0, fire: 0, spark: 0 },
    nextId: 1,
    burstDone: false,
  };
}

export function fxSummaryFromSim(s) {
  return {
    t: s.t,
    x: s.pos.x, y: s.pos.y, z: s.pos.z,
    vx: s.vel.x, vy: s.vel.y, vz: s.vel.z,
    roll: s.roll, pitch: s.pitch, yaw: s.yaw,
    rotor: s.rotor,
    onGround: s.onGround,
    crashed: s.crashed,
    crashCount: s.crashCount,
    landed: s.landed,
    fault: s.fault,
    lastCrash: s.lastCrash ? { ...s.lastCrash } : null,
  };
}

function addParticle(fx, p) {
  if (fx.particles.length > 360) {
    // Drop the oldest ambient particle but never the freshest crash effects.
    let idx = fx.particles.findIndex(q => q.kind === 'smoke' || q.kind === 'fire');
    if (idx < 0) idx = 0;
    fx.particles.splice(idx, 1);
  }
  p.id = fx.nextId++;
  fx.particles.push(p);
}

function spawnCrashFx(scene, sum, fx) {
  const r = fx.rng;
  const c = sum.lastCrash || { x: sum.x, y: sum.y - GROUND_CLEAR, z: sum.z, y: 0, roll: sum.roll, pitch: sum.pitch, yaw: sum.yaw };
  const gy = terrainHeight(scene, c.x, c.z);
  const baseY = (c.groundY ?? gy) + 0.55;
  // Thick, independently tumbling debris pieces.
  const palettes = [
    ['fuselage', 0.9, 0.34, 0.56, '#5a2ec9'],
    ['fuselage', 0.65, 0.25, 0.42, '#6a3be0'],
    ['cowling', 0.72, 0.3, 0.5, '#ffc533'],
    ['tailBoom', 1.15, 0.2, 0.22, '#4a22b5'],
    ['fin', 0.38, 0.75, 0.12, '#ffc533'],
    ['rotorBlade', 1.3, 0.09, 0.26, '#2b2140'],
    ['rotorBlade', 1.3, 0.09, 0.26, '#2b2140'],
    ['rotorBlade', 1.1, 0.09, 0.24, '#2b2140'],
    ['rotorBlade', 1.0, 0.09, 0.24, '#2b2140'],
    ['skid', 1.25, 0.1, 0.12, '#c9c6d9'],
    ['skid', 1.1, 0.1, 0.12, '#c9c6d9'],
    ['panel', 0.52, 0.32, 0.08, '#7650f0'],
    ['panel', 0.42, 0.22, 0.1, '#ffd65a'],
    ['numberPlate', 0.56, 0.4, 0.06, '#ffd451'],
  ];
  for (let i = 0; i < palettes.length; i++) {
    const [part, w, h, d, color] = palettes[i];
    const ang = rngRange(r, 0, Math.PI * 2);
    const rad = rngRange(r, 0.4, 2.4);
    fx.debris.push({
      id: i + 1,
      part, color,
      size: [w, h, d],
      x: c.x + Math.cos(ang) * 0.3,
      y: Math.max(baseY + 0.2, c.y - 0.2) + rngRange(r, 0.1, 1.0),
      z: c.z + Math.sin(ang) * 0.3,
      vx: (sum.vx || 0) * rngRange(r, 0.15, 0.55) + Math.cos(ang) * rngRange(r, 1.8, 5.8),
      vy: rngRange(r, 2.6, 6.8) + Math.max(0, (sum.vy || 0) * 0.16),
      vz: (sum.vz || 0) * rngRange(r, 0.15, 0.55) + Math.sin(ang) * rngRange(r, 1.8, 5.8),
      rx: rngRange(r, 0, 6.28), ry: rngRange(r, 0, 6.28), rz: rngRange(r, 0, 6.28),
      wx: rngRange(r, -6.5, 6.5), wy: rngRange(r, -5.2, 5.2), wz: rngRange(r, -6.5, 6.5),
      asleep: false, rest: 0,
    });
  }
  // Initial fireball and smoke column.
  for (let i = 0; i < 24; i++) {
    addParticle(fx, {
      kind: 'fire', t: sum.t,
      x: c.x + rngRange(r, -1.2, 1.2), y: baseY + rngRange(r, 0.1, 1.5), z: c.z + rngRange(r, -1.2, 1.2),
      vx: rngRange(r, -2.6, 2.6), vy: rngRange(r, 2.4, 6.5), vz: rngRange(r, -2.6, 2.6),
      life: rngRange(r, 0.5, 1.35), maxLife: 1.35, size: rngRange(r, 1.0, 2.5),
      seed: rngNext(r), drag: 0.5,
    });
  }
  for (let i = 0; i < 16; i++) {
    addParticle(fx, {
      kind: 'spark', t: sum.t,
      x: c.x, y: baseY + 0.3, z: c.z,
      vx: rngRange(r, -7, 7), vy: rngRange(r, 2, 8.5), vz: rngRange(r, -7, 7),
      life: rngRange(r, 0.35, 0.9), maxLife: 0.9, size: rngRange(r, 0.1, 0.22),
      seed: rngNext(r), drag: 0.2,
    });
  }
  for (let i = 0; i < 18; i++) {
    addParticle(fx, {
      kind: 'smoke', t: sum.t,
      x: c.x + rngRange(r, -1.4, 1.4), y: baseY + rngRange(r, 0.8, 3.2), z: c.z + rngRange(r, -1.4, 1.4),
      vx: rngRange(r, -0.9, 0.9), vy: rngRange(r, 1.1, 2.7), vz: rngRange(r, -0.9, 0.9),
      life: rngRange(r, 2.0, 4.2), maxLife: 4.2, size: rngRange(r, 1.2, 2.9),
      seed: rngNext(r), drag: 0.35,
    });
  }
  fx.crashSpawned = true;
}

export function fxStep(scene, sum, fx, dt) {
  fx.time = sum.t;
  const r = fx.rng;
  // Spawn crash effects once per crash.
  if (sum.crashCount > fx.lastCrashCount) {
    fx.lastCrashCount = sum.crashCount;
    spawnCrashFx(scene, sum, fx);
  }
  const gy = terrainHeight(scene, sum.x, sum.z);
  const groundY = gy + GROUND_CLEAR - 0.25;
  const agl = sum.y - (gy + GROUND_CLEAR);
  const wind = scene.environment?.wind || { x: 0, z: 0 };

  // Rotor downwash lifts dust and blows it outward.
  if (!sum.crashed && sum.rotor > 0.28 && agl < 12 && agl > -0.5 && !sum.onGround) {
    const strength = sum.rotor * (1 - clamp(agl / 12, 0, 1)) * 0.9 + 0.15;
    fx.emitAcc.dust += dt * (15 + 24 * strength);
    while (fx.emitAcc.dust >= 1) {
      fx.emitAcc.dust -= 1;
      const a = rngRange(r, 0, Math.PI * 2);
      const rad = rngRange(r, 1.6, 5.0) * (0.7 + 0.5 * strength);
      const px = sum.x + Math.cos(a) * rad;
      const pz = sum.z + Math.sin(a) * rad;
      const py = terrainHeight(scene, px, pz) + rngRange(r, 0.15, 0.65);
      addParticle(fx, {
        kind: 'dust', t: sum.t,
        x: px, y: py, z: pz,
        vx: Math.cos(a) * rngRange(r, 2.4, 6.2) * strength + wind.x * 0.15,
        vy: rngRange(r, 0.3, 1.3),
        vz: Math.sin(a) * rngRange(r, 2.4, 6.2) * strength + wind.z * 0.15,
        life: rngRange(r, 0.9, 1.9), maxLife: 1.9, size: rngRange(r, 0.7, 1.6),
        seed: rngNext(r), drag: 1.6,
      });
    }
  }

  // Pre-crash fault omens: thin smoke from the tail gearbox and pulsing
  // sparks from a damaged main rotor.  These never advance the physics.
  if (!sum.crashed && sum.fault && sum.fault !== 'none' && sum.fault !== 'clear') {
    const fwdX = Math.sin(sum.yaw), fwdZ = Math.cos(sum.yaw);
    if (sum.fault === 'tailRotor' || sum.fault === 'tailBoom') {
      fx.emitAcc.fire += dt * 7.5;
      while (fx.emitAcc.fire >= 1) {
        fx.emitAcc.fire -= 1;
        addParticle(fx, {
          kind: 'smoke', t: sum.t,
          x: sum.x - fwdX * 5.0 + rngRange(r, -0.25, 0.25),
          y: sum.y + 1.0 + rngRange(r, -0.15, 0.25),
          z: sum.z - fwdZ * 5.0 + rngRange(r, -0.25, 0.25),
          vx: rngRange(r, -0.3, 0.3) + wind.x * 0.12,
          vy: rngRange(r, 0.4, 1.2),
          vz: rngRange(r, -0.3, 0.3) + wind.z * 0.12,
          life: rngRange(r, 0.55, 1.25), maxLife: 1.25, size: rngRange(r, 0.28, 0.7),
          seed: rngNext(r), drag: 1.0,
        });
      }
    }
    if (sum.fault === 'mainRotor' || sum.fault === 'engine') {
      fx.emitAcc.smoke += dt * 9;
      while (fx.emitAcc.smoke >= 1) {
        fx.emitAcc.smoke -= 1;
        addParticle(fx, {
          kind: 'smoke', t: sum.t,
          x: sum.x + rngRange(r, -0.6, 0.6),
          y: sum.y + 0.6 + rngRange(r, -0.2, 0.4),
          z: sum.z + rngRange(r, -0.6, 0.6),
          vx: rngRange(r, -1.2, 1.2) + wind.x * 0.2,
          vy: rngRange(r, 1.4, 3.4),
          vz: rngRange(r, -1.2, 1.2) + wind.z * 0.2,
          life: rngRange(r, 0.8, 1.8), maxLife: 1.8, size: rngRange(r, 0.45, 1.1),
          seed: rngNext(r), drag: 0.7,
        });
      }
      fx.emitAcc.spark = (fx.emitAcc.spark || 0) + dt * 12;
      while (fx.emitAcc.spark >= 1) {
        fx.emitAcc.spark -= 1;
        addParticle(fx, {
          kind: 'spark', t: sum.t,
          x: sum.x + rngRange(r, -0.5, 0.5), y: sum.y + 0.9, z: sum.z + rngRange(r, -0.5, 0.5),
          vx: rngRange(r, -3.5, 3.5) + sum.vx * 0.5, vy: rngRange(r, 0.5, 3.5), vz: rngRange(r, -3.5, 3.5) + sum.vz * 0.5,
          life: rngRange(r, 0.25, 0.7), maxLife: 0.7, size: rngRange(r, 0.06, 0.16),
          seed: rngNext(r), drag: 0.4,
        });
      }
    }
  }

  // Persistent fire + smoke column at the crash site.
  if (sum.crashed && sum.lastCrash) {
    const age = sum.t - sum.lastCrash.t;
    const c = sum.lastCrash;
    const baseY = (c.groundY ?? terrainHeight(scene, c.x, c.z)) + 0.55;
    if (age < 7.5) {
      const fade = smoothstep(7.5, 4.2, age);
      fx.emitAcc.fire += dt * (11 * fade + 2);
      while (fx.emitAcc.fire >= 1) {
        fx.emitAcc.fire -= 1;
        addParticle(fx, {
          kind: 'fire', t: sum.t,
          x: c.x + rngRange(r, -1.4, 1.4), y: baseY + rngRange(r, 0.0, 0.8), z: c.z + rngRange(r, -1.4, 1.4),
          vx: rngRange(r, -0.6, 0.6), vy: rngRange(r, 1.9, 3.9), vz: rngRange(r, -0.6, 0.6),
          life: rngRange(r, 0.35, 0.85), maxLife: 0.85, size: rngRange(r, 0.6, 1.7),
          seed: rngNext(r), drag: 0.45,
        });
      }
      fx.emitAcc.smoke += dt * (8 * fade + 1.5);
      while (fx.emitAcc.smoke >= 1) {
        fx.emitAcc.smoke -= 1;
        addParticle(fx, {
          kind: 'smoke', t: sum.t,
          x: c.x + rngRange(r, -1.0, 1.0), y: baseY + rngRange(r, 1.0, 2.8), z: c.z + rngRange(r, -1.0, 1.0),
          vx: rngRange(r, -0.5, 0.5) + wind.x * 0.05 + 0.25, vy: rngRange(r, 1.2, 2.8), vz: rngRange(r, -0.5, 0.5) + wind.z * 0.05,
          life: rngRange(r, 2.6, 5.4), maxLife: 5.4, size: rngRange(r, 1.0, 2.6),
          seed: rngNext(r), drag: 0.3,
        });
      }
    }
  }

  // Update ambient particle pool.
  const out = [];
  for (const p of fx.particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    const k = Math.exp(-(p.drag || 0.3) * dt);
    p.vx *= k; p.vz *= k;
    if (p.kind === 'fire') p.vy += 1.8 * dt;
    else if (p.kind === 'spark') p.vy -= GRAVITY * dt;
    else if (p.kind === 'smoke') { p.vy *= k; p.vy += 0.25 * dt; }
    else if (p.kind === 'dust') { p.vy *= k; p.vy += 0.05 * dt; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.kind === 'dust') {
      const h = terrainHeight(scene, p.x, p.z) + 0.08;
      if (p.y < h) { p.y = h; p.vy = Math.abs(p.vy) * 0.15; }
    }
    out.push(p);
  }
  fx.particles = out;

  // Update tumbling, thick debris pieces.
  for (const d of fx.debris) {
    if (d.asleep) continue;
    d.vy -= GRAVITY * 0.82 * dt;
    const k = Math.exp(-0.22 * dt);
    d.vx *= k; d.vz *= k;
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
    const floor = terrainHeight(scene, d.x, d.z) + Math.min(d.size[0], d.size[1], d.size[2]) * 0.5 + 0.05;
    if (d.y <= floor) {
      d.y = floor;
      if (d.vy < -0.7) {
        d.vy = -d.vy * 0.27;
        d.wx *= 0.62; d.wy *= 0.62; d.wz *= 0.62;
        d.vx *= 0.64; d.vz *= 0.64;
      } else {
        d.vy = 0;
        const fr = Math.exp(-6.0 * dt);
        d.vx *= fr; d.vz *= fr;
        d.wx *= Math.exp(-5.5 * dt); d.wy *= Math.exp(-5.5 * dt); d.wz *= Math.exp(-5.5 * dt);
        d.rest += dt;
        if (Math.hypot(d.vx, d.vz) < 0.08 && Math.hypot(d.wx, d.wy, d.wz) < 0.12 && d.rest > 0.35) {
          d.asleep = true;
          d.vx = d.vy = d.vz = 0;
          d.wx = d.wy = d.wz = 0;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Sensors exposed to the flight control program
// ---------------------------------------------------------------------------

export function getSensors(scene, s) {
  const gy = terrainHeight(scene, s.pos.x, s.pos.z);
  const alt = Math.max(0, s.pos.y - (gy + GROUND_CLEAR));
  const padA = getPad(scene, 'A') || { x: 0, z: 0, y: 0, radius: 7 };
  const padB = getPad(scene, 'B') || padA;
  const groundSpeed = Math.hypot(s.vel.x, s.vel.z);
  let yawErr = s.targetHeading - s.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;
  return {
    time: s.t,
    x: s.pos.x, y: s.pos.y, z: s.pos.z, alt,
    vx: s.vel.x, vy: s.vel.y, vz: s.vel.z, groundSpeed,
    roll: s.roll, pitch: s.pitch, yaw: s.yaw,
    rollRate: s.rollRate, pitchRate: s.pitchRate, yawRate: s.yawRate,
    headingError: yawErr,
    rotor: s.rotor,
    collective: s.control.c,
    onGround: s.onGround, crashed: s.crashed, landed: s.landed, landedPad: s.landedPad || '',
    fault: s.fault,
    healthBody: s.health.body, healthTail: s.health.tailRotor,
    healthMain: s.health.mainRotor, healthEngine: s.health.engine,
    windX: s.wind.x, windZ: s.wind.z,
    targetHeading: s.targetHeading,
    padA: { x: padA.x, y: padA.y ?? 0, z: padA.z, radius: padA.radius || 7 },
    padB: { x: padB.x, y: padB.y ?? 0, z: padB.z, radius: padB.radius || 7 },
    cruiseAlt: 11.5,
  };
}

// Start position / target for the stock controller; also used by docs.
export function getShowDuration(scene) {
  return scene.show?.duration || scene.duration || 15;
}

export function simulateShowTo(scene, target, startState = null) {
  const s = startState ? deepClone(startState) : initialSim(scene, { pad: 'A' });
  const f = initialFx(scene);
  const steps = Math.max(0, Math.round(target / SIM_DT));
  let nextFx = 1;
  for (let i = 0; i < steps; i++) {
    const tBefore = s.t;
    stepSim(scene, s, SIM_DT, { autoShow: true });
    while (nextFx * FX_DT <= s.t + 1e-7) {
      fxStep(scene, fxSummaryFromSim(s), f, FX_DT);
      nextFx++;
    }
  }
  return { sim: s, fx: f };
}

export function deepClone(o) {
  return o == null ? o : JSON.parse(JSON.stringify(o));
}

// Deterministic reconstruction of a recorded rehearsal. `record` contains
// initialSim, initialFx, startPosition, events[], controls[], checkpoints[].
export function rehearsalReplayAt(scene, record, target, wantFx = true) {
  let ckpt = null;
  for (const c of (record.checkpoints || [])) {
    if (c.t <= target + 1e-6) ckpt = c;
  }
  let s, f, time, evIdx = 0, ctlIdx = 0;
  if (ckpt) {
    s = deepClone(ckpt.sim); f = deepClone(ckpt.fx); time = ckpt.t;
    if (ckpt.control) s.control = { ...ckpt.control };
    evIdx = ckpt.evIdx ?? 0;
    ctlIdx = ckpt.ctlIdx ?? 0;
  } else {
    s = deepClone(record.initialSim);
    f = record.initialFx ? deepClone(record.initialFx) : initialFx(scene);
    time = record.startPosition ?? s.t;
    s.t = time;
    evIdx = 0; ctlIdx = 0;
    f.time = time;
  }
  const events = (record.events || []).slice().sort((a, b) => a.t - b.t);
  const controls = (record.controls || []).slice().sort((a, b) => a.t - b.t);
  const tEnd = target;
  let nextFx = Math.floor(time / FX_DT + 1e-6) + 1;
  while (s.t + SIM_DT <= tEnd + 1e-6) {
    // Apply due events and control writes at the current step time.
    while (evIdx < events.length && events[evIdx].t <= s.t + 1e-6) {
      applyRehearsalEvent(scene, s, events[evIdx]);
      evIdx++;
    }
    while (ctlIdx < controls.length && controls[ctlIdx].t <= s.t + 1e-6) {
      const w = controls[ctlIdx++];
      s.control = { c: w.c, roll: w.roll, pitch: w.pitch, yaw: w.yaw };
      s.controlSeq = (s.controlSeq || 0) + 1;
    }
    stepSim(scene, s, SIM_DT, { autoShow: false });
    if (wantFx) {
      while (nextFx * FX_DT <= s.t + 1e-6) {
        fxStep(scene, fxSummaryFromSim(s), f, FX_DT);
        nextFx++;
      }
    }
  }
  f.time = s.t;
  return { sim: s, fx: f, evIdx, ctlIdx };
}

export function applyRehearsalEvent(scene, s, e) {
  if (!e) return;
  if (e.type === 'wind') {
    const v = e.value || { x: 0, z: 0 };
    s.wind = { x: v.x || 0, z: v.z || 0 };
  } else if (e.type === 'heading') {
    s.targetHeading = e.value || 0;
  } else if (e.type === 'fault') {
    s.fault = e.value || 'none';
    s.eventCount = (s.eventCount || 0) + 1;
  }
}
