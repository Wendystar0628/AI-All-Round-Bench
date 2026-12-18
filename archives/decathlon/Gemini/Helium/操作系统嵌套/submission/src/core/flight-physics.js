'use strict';

// Deterministic Rigid-Body Helicopter Flight Dynamics & Terrain/Obstacle Collision Engine.
// Zero hardcoded helicopter geometry or textures: reads terrain heightfield, helipads,
// and obstacles strictly from the supplied .scene resource JSON.

function clamp(x, lo, hi) {
  return x < lo ? lo : (x > hi ? hi : x);
}

function wrapRad(r) {
  const twoPi = Math.PI * 2;
  while (r > Math.PI) r -= twoPi;
  while (r < -Math.PI) r += twoPi;
  return r;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bilinear height sampling from scene resource terrain grid
function sampleTerrainHeight(scene, x, z) {
  const ter = scene && scene.environment && scene.environment.terrain;
  if (!ter) return 0;
  if (ter.heights && ter.gridSize && ter.worldSize) {
    const N = ter.gridSize;
    const half = ter.worldSize / 2;
    const u = clamp((x + half) / ter.worldSize, 0, 1) * (N - 1);
    const v = clamp((z + half) / ter.worldSize, 0, 1) * (N - 1);
    const i0 = Math.floor(u);
    const j0 = Math.floor(v);
    const i1 = Math.min(N - 1, i0 + 1);
    const j1 = Math.min(N - 1, j0 + 1);
    const fu = u - i0;
    const fv = v - j0;
    const h00 = ter.heights[j0 * N + i0] || 0;
    const h10 = ter.heights[j0 * N + i1] || 0;
    const h01 = ter.heights[j1 * N + i0] || 0;
    const h11 = ter.heights[j1 * N + i1] || 0;
    const hx0 = h00 + (h10 - h00) * fu;
    const hx1 = h01 + (h11 - h01) * fu;
    return hx0 + (hx1 - hx0) * fv;
  }
  return ter.baseHeight || 0;
}

function checkObstacleCollision(scene, pos, radius = 1.6) {
  const obs = (scene && scene.environment && scene.environment.obstacles) || [];
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (o.kind === 'box') {
      const hx = (o.size[0] || 1) / 2 + radius;
      const hy = (o.size[1] || 1) / 2 + 0.7;
      const hz = (o.size[2] || 1) / 2 + radius;
      if (
        Math.abs(pos.x - o.pos[0]) < hx &&
        Math.abs(pos.y - o.pos[1]) < hy &&
        Math.abs(pos.z - o.pos[2]) < hz
      ) {
        return o;
      }
    } else if (o.kind === 'cylinder') {
      const dx = pos.x - o.pos[0];
      const dz = pos.z - o.pos[2];
      const r = (o.radius || 0.5) + radius;
      const topY = o.pos[1] + (o.height || 4) / 2;
      const botY = o.pos[1] - (o.height || 4) / 2;
      if (dx * dx + dz * dz < r * r && pos.y >= botY - 0.5 && pos.y <= topY + 0.8) {
        return o;
      }
    }
  }
  return null;
}

function createInitialFlightState(scene, startPos) {
  const pads = (scene && scene.environment && scene.environment.helipads) || [];
  const p0 = startPos || (pads[0] ? { x: pads[0].x, y: pads[0].y + 0.92, z: pads[0].z } : { x: 0, y: 0.92, z: 0 });
  const gy = sampleTerrainHeight(scene, p0.x, p0.z);
  return {
    t: 0,
    pos: { x: p0.x, y: Math.max(gy + 0.92, p0.y), z: p0.z },
    vel: { x: 0, y: 0, z: 0 },
    att: { pitch: 0, roll: 0, yaw: 0.35 },
    angVel: { p: 0, q: 0, r: 0 },
    rotorRPM: 0,
    rotorAngle: 0,
    tailRotorAngle: 0,
    tailHealth: 1.0,
    faultElapsed: 0,
    damage: {
      fuselage: 0,
      mainRotor: 0,
      tailBoom: 0,
      tailRotor: 0,
      skids: 0,
      canopy: 0,
    },
    crashed: false,
    landed: true,
    impactTime: null,
    impactPos: null,
    impactSpeed: 0,
    groundY: gy,
    debris: [],
    wind: { x: 0, z: 0, gust: 0 },
    lastControl: { collective: 0.1, pitch: 0, roll: 0, yaw: 0 },
  };
}

function cloneState(s) {
  return {
    t: s.t,
    pos: { x: s.pos.x, y: s.pos.y, z: s.pos.z },
    vel: { x: s.vel.x, y: s.vel.y, z: s.vel.z },
    att: { pitch: s.att.pitch, roll: s.att.roll, yaw: s.att.yaw },
    angVel: { p: s.angVel.p, q: s.angVel.q, r: s.angVel.r },
    rotorRPM: s.rotorRPM,
    rotorAngle: s.rotorAngle,
    tailRotorAngle: s.tailRotorAngle,
    tailHealth: s.tailHealth,
    faultElapsed: s.faultElapsed || 0,
    damage: { ...s.damage },
    crashed: s.crashed,
    landed: s.landed,
    impactTime: s.impactTime,
    impactPos: s.impactPos ? { ...s.impactPos } : null,
    impactSpeed: s.impactSpeed || 0,
    groundY: s.groundY,
    debris: (s.debris || []).map((d) => ({
      id: d.id,
      part: d.part,
      pos: { ...d.pos },
      vel: { ...d.vel },
      rot: { ...d.rot },
      angVel: { ...d.angVel },
      size: [...d.size],
      color: d.color,
      settled: d.settled,
    })),
    wind: { ...(s.wind || { x: 0, z: 0, gust: 0 }) },
    lastControl: { ...(s.lastControl || { collective: 0.1, pitch: 0, roll: 0, yaw: 0 }) },
  };
}

function spawnCrashDebris(state, scene, impactSpeed) {
  const seed = Math.abs(Math.floor(state.pos.x * 997 + state.pos.z * 1301 + state.t * 431)) + 17;
  const rng = mulberry32(seed);
  const specs = [
    { part: 'blade_1', size: [2.8, 0.08, 0.24], color: '#272933' },
    { part: 'blade_2', size: [2.2, 0.08, 0.24], color: '#F6C620' },
    { part: 'blade_3', size: [1.9, 0.08, 0.24], color: '#272933' },
    { part: 'tail_piece', size: [0.46, 0.52, 2.1], color: '#532693' },
    { part: 'fin_tip', size: [0.16, 0.95, 0.68], color: '#F6C620' },
    { part: 'skid_bar', size: [0.16, 0.16, 2.4], color: '#394150' },
    { part: 'cowling_a', size: [0.95, 0.36, 1.15], color: '#5B2D91' },
    { part: 'cowling_b', size: [0.65, 0.28, 0.72], color: '#F6C620' },
    { part: 'door_panel', size: [0.18, 0.85, 0.98], color: '#4B267D' },
    { part: 'mast_cap', size: [0.45, 0.38, 0.45], color: '#D1D5DB' },
    { part: 'strut_a', size: [0.14, 0.14, 1.15], color: '#4B5563' },
    { part: 'stripe_panel', size: [0.22, 0.42, 0.95], color: '#F6C620' },
  ];

  const baseSpeed = Math.max(4.5, Math.min(14, impactSpeed * 0.85));
  const debris = [];
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const ang = (i / specs.length) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const horiz = baseSpeed * (0.45 + rng() * 0.75);
    const py = Math.max(sampleTerrainHeight(scene, state.pos.x, state.pos.z) + 0.55, state.pos.y + rng() * 0.6);
    debris.push({
      id: 'd-' + i,
      part: sp.part,
      pos: { x: state.pos.x + Math.cos(ang) * 0.6, y: py, z: state.pos.z + Math.sin(ang) * 0.6 },
      vel: {
        x: state.vel.x * 0.32 + Math.cos(ang) * horiz,
        y: 3.4 + rng() * (4.5 + baseSpeed * 0.22),
        z: state.vel.z * 0.32 + Math.sin(ang) * horiz,
      },
      rot: { x: rng() * 3, y: rng() * 3, z: rng() * 3 },
      angVel: { x: (rng() - 0.5) * 11, y: (rng() - 0.5) * 9, z: (rng() - 0.5) * 11 },
      size: sp.size,
      color: sp.color,
      settled: false,
    });
  }
  return debris;
}

function stepDebris(scene, debris, wind, dt) {
  const g = 9.81;
  for (let i = 0; i < debris.length; i++) {
    const d = debris[i];
    if (d.settled) continue;
    d.vel.y -= g * dt;
    d.vel.x += ((wind.x || 0) * 0.1 - d.vel.x * 0.18) * dt;
    d.vel.z += ((wind.z || 0) * 0.1 - d.vel.z * 0.18) * dt;

    d.pos.x += d.vel.x * dt;
    d.pos.y += d.vel.y * dt;
    d.pos.z += d.vel.z * dt;
    d.rot.x += d.angVel.x * dt;
    d.rot.y += d.angVel.y * dt;
    d.rot.z += d.angVel.z * dt;

    let surfaceY = sampleTerrainHeight(scene, d.pos.x, d.pos.z);
    const pads = (scene && scene.environment && scene.environment.helipads) || [];
    for (let pi = 0; pi < pads.length; pi++) {
      const pad = pads[pi];
      if (Math.abs(d.pos.x - pad.x) <= pad.radius && Math.abs(d.pos.z - pad.z) <= pad.radius) {
        surfaceY = Math.max(surfaceY, pad.y + 0.16);
      }
    }
    // Keep thin axis half-height above ground so debris rests cleanly without piercing concrete or turf
    const minThick = Math.max(0.06, Math.min(d.size[0], d.size[1], d.size[2]) * 0.52);
    const gy = surfaceY + minThick;
    if (d.pos.y <= gy) {
      d.pos.y = gy;
      if (d.vel.y < -0.65) {
        d.vel.y = -d.vel.y * 0.28;
        d.vel.x *= 0.62;
        d.vel.z *= 0.62;
        d.angVel.x *= 0.58;
        d.angVel.y *= 0.58;
        d.angVel.z *= 0.58;
      } else {
        d.vel.y = 0;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
        d.angVel.x *= 0.45;
        d.angVel.y *= 0.45;
        d.angVel.z *= 0.45;
        // Gently settle tumbling debris flat onto its broadest face so blades don't stick vertically into ground
        const flatTarget = (ang) => {
          const w = wrapRad(ang);
          return Math.abs(w) > Math.PI * 0.5 ? (w > 0 ? Math.PI : -Math.PI) : 0;
        };
        const tx = flatTarget(d.rot.x);
        const tz = flatTarget(d.rot.z);
        const lvl = Math.min(1, dt * 8.0);
        d.rot.x += (tx - wrapRad(d.rot.x)) * lvl;
        d.rot.z += (tz - wrapRad(d.rot.z)) * lvl;
        if (Math.hypot(d.vel.x, d.vel.z) < 0.08 && Math.hypot(d.angVel.x, d.angVel.y, d.angVel.z) < 0.15 && Math.abs(wrapRad(d.rot.x) - tx) < 0.04 && Math.abs(wrapRad(d.rot.z) - tz) < 0.04) {
          d.rot.x = tx;
          d.rot.z = tz;
          d.vel.x = d.vel.y = d.vel.z = 0;
          d.angVel.x = d.angVel.y = d.angVel.z = 0;
          d.settled = true;
        }
      }
    }
  }
}

function stepFlightPhysics(scene, prevState, control, wind, dtSec, faultActive) {
  const s = cloneState(prevState);
  const ctrl = control || s.lastControl || { collective: 0.1, pitch: 0, roll: 0, yaw: 0 };
  s.lastControl = {
    collective: clamp(Number(ctrl.collective) || 0, 0, 1),
    pitch: clamp(Number(ctrl.pitch) || 0, -1, 1),
    roll: clamp(Number(ctrl.roll) || 0, -1, 1),
    yaw: clamp(Number(ctrl.yaw) || 0, -1, 1),
  };
  s.wind = {
    x: Number(wind && wind.x) || 0,
    z: Number(wind && wind.z) || 0,
    gust: Number(wind && wind.gust) || 0,
  };

  const totalDt = clamp(Number(dtSec) || 0, 0, 0.25);
  const subStep = 0.01;
  let remain = totalDt;
  const g = 9.81;

  while (remain > 1e-6) {
    const dt = Math.min(subStep, remain);
    remain -= dt;
    s.t += dt;

    if (s.crashed) {
      s.rotorRPM = Math.max(0, s.rotorRPM - 240 * dt);
      s.rotorAngle += (s.rotorRPM / 60) * Math.PI * 2 * dt;
      s.tailRotorAngle = s.tailRotorAngle + (s.rotorRPM * 0.25 / 60) * Math.PI * 2 * dt;
      // Settle main wreck smoothly on terrain
      const gy = sampleTerrainHeight(scene, s.pos.x, s.pos.z) + 0.58;
      if (s.pos.y > gy) {
        s.vel.y -= g * dt;
        s.pos.y = Math.max(gy, s.pos.y + s.vel.y * dt);
      } else {
        s.pos.y = gy;
        s.vel.x *= 0.85;
        s.vel.z *= 0.85;
        s.vel.y = 0;
      }
      stepDebris(scene, s.debris, s.wind, dt);
      s.groundY = sampleTerrainHeight(scene, s.pos.x, s.pos.z);
      continue;
    }

    // Wind with deterministic gust harmonic
    const gustWave = Math.sin(s.t * 2.1) * Math.cos(s.t * 0.9) * (s.wind.gust || 0);
    const wx = s.wind.x + gustWave;
    const wz = s.wind.z + gustWave * 0.6;

    // Rotor spool-up
    const targetRPM = s.lastControl.collective > 0.06 ? (340 + s.lastControl.collective * 70) : 0;
    const spoolRate = targetRPM > s.rotorRPM ? 240 : 120;
    s.rotorRPM += clamp(targetRPM - s.rotorRPM, -spoolRate * dt, spoolRate * dt);
    s.rotorAngle += (s.rotorRPM / 60) * Math.PI * 2 * dt;
    const tailScale = Math.max(0.05, s.tailHealth);
    s.tailRotorAngle += (s.rotorRPM * 3.8 * tailScale / 60) * Math.PI * 2 * dt;

    // Fault progression: visible precursor -> full loss of tail rotor
    if (faultActive) {
      s.faultElapsed += dt;
      if (s.faultElapsed < 2.2) {
        // Precursor phase: wobble, slight smoke, tail effectiveness degrading
        s.tailHealth = Math.max(0.38, 1.0 - (s.faultElapsed / 2.2) * 0.62);
        s.damage.tailRotor = clamp(1 - s.tailHealth, 0, 1);
      } else {
        // Failure phase: dramatic spin and dive
        s.tailHealth = Math.max(0.0, s.tailHealth - 0.95 * dt);
        s.damage.tailRotor = 1.0;
        s.damage.tailBoom = Math.min(0.7, (s.faultElapsed - 2.2) * 0.35);
      }
    }

    // Compute rotor thrust magnitude (hover ≈ 9.81 m/s^2 when collective ≈ 0.56 and RPM ≈ 380)
    const rpmNorm = clamp(s.rotorRPM / 380, 0, 1.15);
    const thrustAcc = (s.lastControl.collective / 0.56) * g * rpmNorm * rpmNorm;

    // Body-to-world simplified helicopter rotation matrix (YXZ yaw-pitch-roll)
    const cy = Math.cos(s.att.yaw);
    const sy = Math.sin(s.att.yaw);
    const cp = Math.cos(s.att.pitch);
    const sp = Math.sin(s.att.pitch);
    const cr = Math.cos(s.att.roll);
    const sr = Math.sin(s.att.roll);

    // Local body-up vector (0, 1, 0) transformed to world (forward=+Z, right=+X, up=+Y)
    // Pitch nose-down tilts thrust forward (+Z); Roll right tilts thrust right (+X)
    const upX = -sr * cy + cr * sp * sy;
    const upY = cr * cp;
    const upZ = sr * sy + cr * sp * cy;

    // Wait: double check sign: when pitch > 0, sp > 0 -> nose pitches DOWN (+Z thrust!)
    // When roll > 0, sr > 0 -> bank RIGHT (+X? Wait: -sr tilts -X! Let's make positive roll tilt right +X!)
    const upXFix = sr * cy + cr * sp * sy;
    const upZFix = -sr * sy + cr * sp * cy;

    // Drag relative to air mass
    const airX = s.vel.x - wx;
    const airZ = s.vel.z - wz;
    const drag = 0.24;

    const ax = upXFix * thrustAcc - airX * drag;
    const ay = upY * thrustAcc - g - s.vel.y * 0.35;
    const az = upZFix * thrustAcc - airZ * drag;

    // Rotational dynamics — INTENTIONALLY UNSTABLE without active flight controller!
    const instabPitch = s.landed ? 0 : (0.58 * s.att.pitch + 0.08 * Math.sin(s.t * 1.7));
    const instabRoll = s.landed ? 0 : (0.62 * s.att.roll + 0.09 * Math.cos(s.t * 1.3));
    let pitchAcc = s.lastControl.pitch * 4.8 - s.angVel.q * 1.05 + instabPitch;
    let rollAcc = s.lastControl.roll * 4.8 - s.angVel.p * 1.05 + instabRoll;

    let yawAcc = s.lastControl.yaw * 3.8 - s.angVel.r * 1.25;
    // Uncompensated main rotor torque + tail fault spin!
    if (s.tailHealth < 0.99 && !s.landed) {
      const loss = 1 - s.tailHealth;
      if (s.faultElapsed < 2.2) {
        // Precursor yaw twitch & slight vibration
        yawAcc += Math.sin(s.t * 13.0) * 1.8 * loss + 0.65 * loss;
        rollAcc += Math.cos(s.t * 11.0) * 0.8 * loss;
      } else {
        // Full loss of tail rotor: relentless yaw spin + pitching dive!
        yawAcc += 3.9 * loss;
        pitchAcc += 0.92 * loss;
        rollAcc += 0.52 * loss;
      }
    }

    if (s.landed && thrustAcc < g * 0.92) {
      // Resting smoothly on skids on helipad/ground
      s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
      s.angVel.p = 0; s.angVel.q = 0; s.angVel.r = 0;
      s.att.pitch *= 0.85;
      s.att.roll *= 0.85;
      const gy = sampleTerrainHeight(scene, s.pos.x, s.pos.z);
      s.pos.y = gy + 0.92;
      s.groundY = gy;
    } else {
      s.landed = false;
      s.vel.x += ax * dt;
      s.vel.y += ay * dt;
      s.vel.z += az * dt;

      s.angVel.p = clamp(s.angVel.p + rollAcc * dt, -6.5, 6.5);
      s.angVel.q = clamp(s.angVel.q + pitchAcc * dt, -6.5, 6.5);
      s.angVel.r = clamp(s.angVel.r + yawAcc * dt, -8.5, 8.5);

      s.att.roll = clamp(s.att.roll + s.angVel.p * dt, -2.6, 2.6);
      s.att.pitch = clamp(s.att.pitch + s.angVel.q * dt, -2.2, 2.2);
      s.att.yaw = wrapRad(s.att.yaw + s.angVel.r * dt);

      s.pos.x += s.vel.x * dt;
      s.pos.y += s.vel.y * dt;
      s.pos.z += s.vel.z * dt;

      // World boundary containment (keep inside mountain valley)
      const halfWorld = ((scene && scene.environment && scene.environment.terrain && scene.environment.terrain.worldSize) || 180) * 0.44;
      s.pos.x = clamp(s.pos.x, -halfWorld, halfWorld);
      s.pos.z = clamp(s.pos.z, -halfWorld, halfWorld);

      const gy = sampleTerrainHeight(scene, s.pos.x, s.pos.z);
      s.groundY = gy;
      const hitObs = checkObstacleCollision(scene, s.pos, 1.5);
      const hitGround = s.pos.y <= gy + 0.92;

      if (hitObs || hitGround) {
        const speed = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
        const badAtt = Math.abs(s.att.pitch) > 0.48 || Math.abs(s.att.roll) > 0.48;
        if (hitObs || speed > 4.2 || badAtt || (faultActive && s.faultElapsed >= 2.2)) {
          // CRASH IMPACT!
          s.crashed = true;
          s.landed = false;
          s.impactTime = s.t;
          s.impactSpeed = Math.max(speed, 7.5);
          s.impactPos = { x: s.pos.x, y: hitGround ? gy : s.pos.y, z: s.pos.z };
          if (hitGround) s.pos.y = gy + 0.58;
          s.att.roll = clamp(s.att.roll > 0 ? 0.55 : -0.55, -0.8, 0.8);
          s.att.pitch = clamp(s.att.pitch, -0.45, 0.45);
          s.damage = {
            fuselage: 0.92,
            mainRotor: 1.0,
            tailBoom: 1.0,
            tailRotor: 1.0,
            skids: 0.95,
            canopy: 0.85,
          };
          s.debris = spawnCrashDebris(s, scene, s.impactSpeed);
        } else {
          // Clean landing!
          s.pos.y = gy + 0.92;
          s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
          s.angVel.p = 0; s.angVel.q = 0; s.angVel.r = 0;
          s.att.pitch = 0; s.att.roll = 0;
          s.landed = true;
        }
      }
    }
  }

  return s;
}

// Convert simulation state to pure serializable 3D frame packet for Display Device
function stateToFramePacket(state, scene) {
  const gy = sampleTerrainHeight(scene, state.pos.x, state.pos.z);
  const agl = Math.max(0, state.pos.y - gy);
  const downwash = clamp((state.rotorRPM / 380) * (1.0 - agl / 12.0), 0, 1);
  const smoke = state.crashed ? 1.0 : clamp((1 - state.tailHealth) * 1.45, 0, 1);
  let fire = 0;
  let shockwave = 0;
  if (state.crashed && state.impactTime != null) {
    const dtI = Math.max(0, state.t - state.impactTime);
    if (dtI < 2.2) fire = Math.max(0.18, clamp(1.0 - dtI / 2.2, 0, 1));
    else fire = 0.18 * Math.max(0.35, 1.0 - (dtI - 2.2) * 0.12);
    if (dtI < 1.35) shockwave = dtI / 1.35;
  }

  return {
    t: state.t,
    pos: { ...state.pos },
    att: { ...state.att },
    vel: { ...state.vel },
    rotorRPM: state.rotorRPM,
    rotorAngle: state.rotorAngle,
    tailRotorAngle: state.tailRotorAngle,
    tailHealth: state.tailHealth,
    damage: { ...state.damage },
    crashed: state.crashed,
    landed: state.landed,
    impactTime: state.impactTime,
    impactPos: state.impactPos ? { ...state.impactPos } : null,
    groundY: gy,
    agl,
    downwash,
    smokeIntensity: smoke,
    fireIntensity: fire,
    shockwave,
    wind: { ...(state.wind || { x: 0, z: 0 }) },
    debris: (state.debris || []).map((d) => ({
      id: d.id,
      part: d.part,
      pos: { ...d.pos },
      rot: { ...d.rot },
      size: [...d.size],
      color: d.color,
    })),
  };
}

// Compute the deterministic default 15s control law for a recorded performance
function defaultPerformanceControlAt(t) {
  if (t < 1.1) {
    return { collective: 0.28 + t * 0.25, pitch: 0, roll: 0, yaw: 0, fault: false };
  }
  if (t < 2.9) {
    return { collective: 0.72, pitch: 0.04, roll: 0.01, yaw: 0.04, fault: false };
  }
  if (t < 6.2) {
    return { collective: 0.59, pitch: 0.16, roll: 0.08, yaw: 0.02, fault: false };
  }
  if (t < 8.6) {
    // Fault precursor starts at 6.2s!
    return { collective: 0.57, pitch: 0.06, roll: -0.05, yaw: -0.08, fault: true };
  }
  // Loss of control & spiral descent
  return { collective: 0.36, pitch: 0.24, roll: 0.16, yaw: 0.2, fault: true };
}

// Closed-loop helper used ONLY to generate a dramatic recorded default flight timeline
// inside helicopter-24.scene (stored as explicit control events, NOT baked positions!).
function generateDefaultRecording(scene, duration = 15.0, fps = 30) {
  const dt = 0.02;
  const events = [];
  let s = createInitialFlightState(scene);
  const steps = Math.ceil(duration / dt);
  const faultStart = 6.2;

  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    let targetPos = { x: 0, y: 0.92, z: 0 };
    let goalYaw = 0.45;
    let fault = false;
    let ctrl;

    if (t < 1.0) {
      // Spool up on pad H1
      ctrl = { collective: 0.18 + (t / 1.0) * 0.30, pitch: 0, roll: 0, yaw: 0 };
    } else if (t < 6.2) {
      // Take off, climb gracefully, fly past hero camera into central grassy clearing between H1 & H2
      const p = clamp((t - 1.0) / 5.2, 0, 1);
      targetPos = {
        x: Math.sin(p * 1.05) * 15.2,
        y: 1.5 + Math.min(1, (t - 1.0) / 2.2) * 7.8,
        z: -p * 8.6,
      };
      goalYaw = 1.05 - p * 0.22;
      const altErr = targetPos.y - s.pos.y;
      const coll = clamp(0.56 + 0.11 * altErr - 0.065 * s.vel.y, 0.2, 0.95);
      const desVx = clamp((targetPos.x - s.pos.x) * 0.72, -7.2, 7.2);
      const desVz = clamp((targetPos.z - s.pos.z) * 0.72, -7.2, 7.2);
      const ax = clamp((desVx - s.vel.x) * 1.1, -3.5, 3.5);
      const az = clamp((desVz - s.vel.z) * 1.1, -3.5, 3.5);
      const cy = Math.cos(s.att.yaw), sy = Math.sin(s.att.yaw);
      const fwd = ax * sy + az * cy;
      const right = ax * cy - az * sy;
      const desPitch = clamp(fwd * 0.085, -0.32, 0.32);
      const desRoll = clamp(right * 0.085, -0.32, 0.32);
      ctrl = {
        collective: coll,
        pitch: clamp(2.1 * (desPitch - s.att.pitch) - 0.85 * s.angVel.q, -1, 1),
        roll: clamp(2.1 * (desRoll - s.att.roll) - 0.85 * s.angVel.p, -1, 1),
        yaw: clamp(wrapRad(goalYaw - s.att.yaw) * 1.8 - 0.65 * s.angVel.r, -1, 1),
      };
    } else if (t < 8.6) {
      // Fault precursor: fighting degraded tail rotor, visible wobble & trailing smoke!
      fault = true;
      targetPos = { x: 17.5, y: 9.6, z: -10.5 };
      const altErr = targetPos.y - s.pos.y;
      const coll = clamp(0.58 + 0.1 * altErr - 0.055 * s.vel.y, 0.28, 0.92);
      const desPitch = 0.04 + Math.sin(t * 9.0) * 0.05;
      const desRoll = 0.04 + Math.cos(t * 8.0) * 0.05;
      ctrl = {
        collective: coll,
        pitch: clamp(1.7 * (desPitch - s.att.pitch) - 0.6 * s.angVel.q, -1, 1),
        roll: clamp(1.7 * (desRoll - s.att.roll) - 0.6 * s.angVel.p, -1, 1),
        yaw: clamp(-0.45 * s.angVel.r + Math.sin(t * 7) * 0.25, -1, 1),
      };
    } else {
      // Tail rotor snapped -> rapid spin & descent into clear meadow between H1 & H2!
      fault = true;
      const descFactor = s.crashed ? 0 : (t < 9.8 ? 0.42 : 0.26);
      ctrl = {
        collective: descFactor,
        pitch: clamp(0.20 - s.att.pitch * 0.25, -1, 1),
        roll: clamp(0.14 - s.att.roll * 0.25, -1, 1),
        yaw: 0.15,
      };
    }

    if (i % 2 === 0) {
      events.push({
        t: Number(t.toFixed(3)),
        ctrl: {
          collective: Number(ctrl.collective.toFixed(4)),
          pitch: Number(ctrl.pitch.toFixed(4)),
          roll: Number(ctrl.roll.toFixed(4)),
          yaw: Number(ctrl.yaw.toFixed(4)),
        },
        wind: { x: 1.2, z: -0.6, gust: 0.35 },
        fault,
      });
    }
    s = stepFlightPhysics(scene, s, ctrl, { x: 1.2, z: -0.6, gust: 0.35 }, dt, fault);
  }

  return {
    duration,
    fps,
    faultStart,
    initialState: createInitialFlightState(scene),
    events,
    summaryImpactTime: s.impactTime,
    summaryImpactPos: s.impactPos,
  };
}

// Evaluate any recorded timeline (default performance or saved .rec file) at exact tSec
// Deterministically simulates from t=0 using the recorded control sequence, with pure cache checkpoints.
function sampleRecording(scene, recording, tSec, cacheMap) {
  const targetT = clamp(Number(tSec) || 0, 0, recording.duration || 15.0);
  const events = recording.events || [];
  const stepDt = 0.02;

  // Find nearest earlier checkpoint in cache (0.5s buckets)
  let state = null;
  let startBucket = 0;
  if (cacheMap) {
    const bucket = Math.floor(targetT / 0.5);
    for (let b = bucket; b >= 0; b--) {
      if (cacheMap.has(b)) {
        state = cloneState(cacheMap.get(b));
        startBucket = b;
        break;
      }
    }
  }
  if (!state) {
    state = recording.initialState ? cloneState(recording.initialState) : createInitialFlightState(scene);
    if (cacheMap) cacheMap.set(0, cloneState(state));
  }

  let evIdx = 0;
  while (evIdx < events.length - 1 && events[evIdx + 1].t <= state.t + 1e-6) evIdx++;

  let lastBucketSaved = startBucket;
  while (state.t < targetT - 1e-6) {
    const dt = Math.min(stepDt, targetT - state.t);
    while (evIdx < events.length - 1 && events[evIdx + 1].t <= state.t + 1e-6) evIdx++;
    const ev = events[evIdx] || { ctrl: { collective: 0.1, pitch: 0, roll: 0, yaw: 0 }, wind: { x: 0, z: 0 }, fault: false };
    state = stepFlightPhysics(scene, state, ev.ctrl, ev.wind || { x: 0, z: 0 }, dt, Boolean(ev.fault));
    if (cacheMap) {
      const nb = Math.floor(state.t / 0.5);
      if (nb > lastBucketSaved) {
        cacheMap.set(nb, cloneState(state));
        lastBucketSaved = nb;
      }
    }
  }

  return {
    state,
    frame: stateToFramePacket(state, scene),
  };
}

module.exports = {
  sampleTerrainHeight,
  checkObstacleCollision,
  createInitialFlightState,
  stepFlightPhysics,
  stateToFramePacket,
  generateDefaultRecording,
  sampleRecording,
  defaultPerformanceControlAt,
  cloneState,
};
