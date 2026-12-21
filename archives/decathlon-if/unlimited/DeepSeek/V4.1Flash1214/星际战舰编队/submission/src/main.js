// Interstellar Battle Fleet — self-running voxel fleet film.
// Auto-plays a 78 second loop and exposes the deterministic videoExport interface.
import {
  TAU, clamp, lerp, smoothstep, easeOutCubic, easeInOut, pulse, RNG, hash1, C, mixC,
  V, m4Identity, m4T, m4Rx, m4Ry, m4Rz, m4TRS, m4Chain, m4Mul, m4TransformPoint, m4TransformDir,
  yawPitchForDir, bezier3, bezier3Deriv, sampleCatmull,
} from './math.js';
import { Engine, MeshBuilder, DynBatch, FXBatch, makeCamera } from './engine.js';
import {
  PAL, ASTEROID_DEFS, FLEET_LAYOUT, setModelEngine, buildFlagship, buildGuard, buildVanguard,
  buildShuttle, buildMissile, buildTurretModel, buildCiwsModel, buildAsteroid,
} from './models.js';
import {
  buildBridge, buildCore, buildCoreRing, buildHangar, buildCorridor,
} from './interiors.js';
import {
  DURATION, SHOTS, EVENTS, AST_BY_KEY, AST_SPLIT, AST_HIT_LOCAL, cameraFor, loopPhase, loopU,
  fleetAdvance, outerBoostAt, innerBoostAt, surgeAt, preSpreadAt, shipPose, shipShieldState,
  astPointWorld, chunkPointWorld, chunkMatrix, chunkForLocal, nearSurfacePoint, turretAimTarget,
  defaultTurretTarget, prepareTimeline, activeExplosionPos,
} from './timeline.js';

const canvas = document.getElementById('view');
const engine = new Engine(canvas);
setModelEngine(engine);

// ---------------------------------------------------------------------------
// Build every mesh once.
// ---------------------------------------------------------------------------
function buildAssets() {
  const flagship = buildFlagship();
  const guard = buildGuard();
  const vanguard = buildVanguard();
  const shuttle = buildShuttle();
  const missile = buildMissile();
  const turret = buildTurretModel();
  const ciws = buildCiwsModel();
  const asteroids = {};
  for (const def of ASTEROID_DEFS) asteroids[def.key] = buildAsteroid(def);
  const bridge = buildBridge();
  const core = buildCore();
  const hangar = buildHangar();
  const corridor = buildCorridor();
  const rings = [
    { mesh: buildCoreRing(50, 6.2, 4, 1).mesh, y: -58, tilt: 0.24, speed: 2, phase: 0.4 },
    { mesh: buildCoreRing(61, 5.2, 5, 2).mesh, y: 3, tilt: -0.30, speed: -3, phase: 1.7 },
    { mesh: buildCoreRing(70, 4.6, 3, 3).mesh, y: 64, tilt: 0.17, speed: 1, phase: 3.0 },
  ];
  return { flagship, guard, vanguard, shuttle, missile, turret, ciws, asteroids, bridge, core, hangar, corridor, rings };
}

const A = buildAssets();
prepareTimeline(A);

const BRIDGE_FLEET = [
  { key: 'flag', pos: [410, -30, 2260], yaw: 0.66, pitch: 0.02 },
  { key: 'guard', pos: [-500, 40, 1580], yaw: 0.44, pitch: 0.0 },
  { key: 'guard', pos: [-70, -240, 1650], yaw: 0.52, pitch: 0.02 },
  { key: 'guard', pos: [760, 110, 1830], yaw: 0.42, pitch: -0.01 },
  { key: 'guard', pos: [-150, 190, 2030], yaw: 0.48, pitch: 0.01 },
  { key: 'guard', pos: [900, -190, 1480], yaw: 0.36, pitch: -0.01 },
  { key: 'vanguard', pos: [-1060, 120, 2340], yaw: 0.28, pitch: 0.0 },
  { key: 'vanguard', pos: [1160, 230, 2560], yaw: 0.48, pitch: 0.0 },
  { key: 'vanguard', pos: [-710, -260, 1960], yaw: 0.34, pitch: 0.02 },
  { key: 'vanguard', pos: [610, -320, 1540], yaw: 0.44, pitch: -0.01 },
  { key: 'vanguard', pos: [-40, 250, 2740], yaw: 0.56, pitch: 0.0 },
];

const IDENTITY = m4Identity();
const SHIELD_RGB = C('#36e2ff');
const SHIELD_RGB2 = C('#ffb058');
const SUN_DIR = V.norm([-0.45, 0.62, 0.64]);
const FILL_DIR = V.norm([-0.42, 0.28, -0.82]);
// The bridge looks forward, so the distant fleet is keyed from front-left: the
// ships' camera-facing port flanks catch cool starlight while the engine glows read strongly.
const SUN_DIR_DISTANT = V.norm([-0.55, 0.50, 0.66]);
const DUST = [];
{
  const r = new RNG(123456);
  for (let i = 0; i < 150; i++) {
    DUST.push({
      x: r.next(), y: r.next(), z0: r.next() * 780, r: r.next(), c: r.next(), l: 0.6 + r.next() * 2.0,
    });
  }
}

// ---------------------------------------------------------------------------
// Environments, light helpers, small FX helpers
// ---------------------------------------------------------------------------
const ENV = {
  exterior: () => ({
    sunDir: SUN_DIR,
    sunColor: [1.48, 1.06, 0.73],
    fillDir: FILL_DIR,
    fillColor: [0.48, 0.68, 0.96],
    skyColor: [0.052, 0.084, 0.132],
    groundColor: [0.010, 0.015, 0.026],
    fogColor: [0.010, 0.022, 0.042],
    fogDensity: 0.000018,
    ambientScale: 0.9, emitScale: 1.75, rimScale: 0.8,
  }),
  exteriorDistant: () => ({
    sunDir: SUN_DIR_DISTANT,
    sunColor: [2.05, 1.52, 1.08],
    fillDir: FILL_DIR,
    fillColor: [0.10, 0.15, 0.24],
    skyColor: [0.17, 0.23, 0.33],
    groundColor: [0.034, 0.044, 0.066],
    fogColor: [0.010, 0.020, 0.038],
    fogDensity: 0.000003,
    ambientScale: 1.35, emitScale: 1.7, rimScale: 1.0,
  }),
  bridge: () => ({
    sunDir: SUN_DIR,
    sunColor: [0.55, 0.44, 0.32],
    skyColor: [0.060, 0.086, 0.135],
    groundColor: [0.017, 0.024, 0.038],
    fogColor: [0.010, 0.024, 0.042],
    fogDensity: 0.0012,
    ambientScale: 1.05, emitScale: 1.38, rimScale: 0.7,
  }),
  core: () => ({
    sunDir: SUN_DIR,
    sunColor: [0.07, 0.095, 0.14],
    skyColor: [0.028, 0.044, 0.070],
    groundColor: [0.010, 0.016, 0.026],
    fogColor: [0.009, 0.028, 0.045],
    fogDensity: 0.0013,
    ambientScale: 0.85, emitScale: 1.22, rimScale: 0.65,
  }),
  hangar: () => ({
    sunDir: SUN_DIR,
    sunColor: [0.20, 0.24, 0.30],
    skyColor: [0.072, 0.098, 0.14],
    groundColor: [0.022, 0.032, 0.048],
    fogColor: [0.012, 0.030, 0.046],
    fogDensity: 0.0015,
    ambientScale: 1.25, emitScale: 1.28, rimScale: 0.85,
  }),
  corridor: () => ({
    sunDir: SUN_DIR,
    sunColor: [0.075, 0.10, 0.145],
    skyColor: [0.030, 0.047, 0.073],
    groundColor: [0.011, 0.017, 0.028],
    fogColor: [0.010, 0.032, 0.048],
    fogDensity: 0.0018,
    ambientScale: 0.85, emitScale: 1.08, rimScale: 0.7,
  }),
};

function envWithPhase(env, T, starGain = 1.0) {
  return { ...env, phase: loopPhase(T), starGain };
}

function pushL(lights, pos, color, radius, power) {
  lights.push({ pos, color, radius, power });
}
function capLights(lights) {
  lights.sort((a, b) => b.power - a.power);
  return lights.slice(0, 12);
}
const col = (rgb, a = 1, mul = 1) => [rgb[0] * mul, rgb[1] * mul, rgb[2] * mul, a];
function sstepLin(a, b, x) { return smoothstep(a, b, x); }

// Give every draw batch access to the current frame helpers.
let FR = null;

function sp(pos, size, color, mode = 1, param = 1.6, angle = 0) {
  FR.fx.sprite(FR.camera, pos, size, size, color, mode, param, angle);
}
function spXY(pos, sx, sy, color, mode = 1, param = 1.6, angle = 0) {
  FR.fx.sprite(FR.camera, pos, sx, sy, color, mode, param, angle);
}
function rib(a, b, wa, wb, ca, cb, mode = 0, param = 1.5) {
  FR.fx.ribbon(FR.camera.eye, a, b, wa, wb, ca, cb, mode, param);
}
function addOpaque(mesh, model, list = FR.opaque) {
  list.push({ mesh, model });
}

// ---------------------------------------------------------------------------
// Exterior: fleet, turrets, asteroids, missiles, debris
// ---------------------------------------------------------------------------
function addEngineTrails(ship, meta, pose, T, fx, lights) {
  const lp = loopPhase(T);
  const inB = innerBoostAt(T);
  const outB = outerBoostAt(T);
  const isFlag = ship.type === 'flag';
  const isGuard = ship.type === 'guard';
  const baseLen = isFlag ? 238 : (isGuard ? 108 : 116);
  const outF = 0.42 + 0.58 * outB;
  const inF = 0.28 + 0.42 * inB;
  const M = pose.matrix;
  const dir = V.norm(m4TransformDir(M, [0, 0, -1]));
  const right = m4TransformDir(M, [1, 0, 0]);
  const up = m4TransformDir(M, [0, 1, 0]);
  const nozzles = meta.nozzles || [];
  for (let ni = 0; ni < nozzles.length; ni++) {
    const nz = nozzles[ni];
    const pos = m4TransformPoint(M, nz.pos);
    const wRef = nz.w || 24;
    const w0 = wRef * 0.42;
    const sizeFac = isFlag ? (0.72 + 0.28 * clamp(wRef / 110, 0.3, 1)) : 1;
    const L = baseLen * outF * sizeFac * (0.95 + 0.05 * Math.sin(ship.phase * 3.1 + ni));
    const fl = 0.88 + 0.12 * Math.sin(lp * (13 + (ni % 4) * 3) + ship.phase * 7.3 + ni * 1.9);
    const base = (f) => [
      pos[0] + dir[0] * f + right[0] * Math.sin(lp * (7 + ni) + ship.phase + f * 0.0042) * w0 * 0.22 * (f / Math.max(1, L))
        + up[0] * Math.cos(lp * (5 + ni) + ship.phase * 1.3 + f * 0.0031) * w0 * 0.18 * (f / Math.max(1, L)),
      pos[1] + dir[1] * f + right[1] * Math.sin(lp * (7 + ni) + ship.phase + f * 0.0042) * w0 * 0.22 * (f / Math.max(1, L))
        + up[1] * Math.cos(lp * (5 + ni) + ship.phase * 1.3 + f * 0.0031) * w0 * 0.18 * (f / Math.max(1, L)),
      pos[2] + dir[2] * f + right[2] * Math.sin(lp * (7 + ni) + ship.phase + f * 0.0042) * w0 * 0.22 * (f / Math.max(1, L))
        + up[2] * Math.cos(lp * (5 + ni) + ship.phase * 1.3 + f * 0.0031) * w0 * 0.18 * (f / Math.max(1, L)),
    ];
    const layers = [
      { len: L * 1.04, w0: w0 * 1.9, w1: w0 * 0.3, rgb: [1.35, 0.46, 0.15], alpha: 0.13 * fl, seg: 3, fade: 1.2 },
      { len: L, w0: w0 * 1.12, w1: w0 * 0.18, rgb: [1.85, 0.72, 0.24], alpha: 0.38 * fl, seg: 4, fade: 1.35 },
      { len: L * 0.80, w0: w0 * 0.52, w1: w0 * 0.08, rgb: [2.5, 1.42, 0.68], alpha: 0.92 * fl, seg: 3, fade: 1.3 },
      { len: L * inF, w0: w0 * 0.26, w1: w0 * 0.035, rgb: [1.15, 2.2, 2.85], alpha: 0.88 * (0.55 + 0.45 * inB), seg: 3, fade: 1.2 },
    ];
    for (const ly of layers) {
      for (let j = 0; j < ly.seg; j++) {
        const f0 = j / ly.seg, f1 = (j + 1) / ly.seg;
        const a0 = base(ly.len * f0), a1 = base(ly.len * f1);
        const wa = lerp(ly.w0, ly.w1, Math.pow(f0, 0.85)) * fl;
        const wb = lerp(ly.w0, ly.w1, Math.pow(f1, 0.85)) * fl;
        const al0 = ly.alpha * Math.pow(Math.max(0, 1 - f0), ly.fade) * (0.5 + 0.5 * Math.min(1, f0 * 5 + 0.5));
        const al1 = ly.alpha * Math.pow(Math.max(0, 1 - f1), ly.fade) * (0.5 + 0.5 * Math.min(1, f1 * 5 + 0.5));
        fx.ribbon(FR.camera.eye, a0, a1, wa, wb, col(ly.rgb, al0), col(ly.rgb, al1), 0, 1.45);
      }
    }
    // Nozzle core glow and a pair of embers.
    const gp = [pos[0] + dir[0] * 4, pos[1] + dir[1] * 4, pos[2] + dir[2] * 4];
    sp(gp, w0 * 2.05 * (0.8 + 0.35 * outB), col([1.9, 0.9, 0.38], 0.30 + 0.20 * outB), 1, 2.2);
    sp(gp, w0 * 0.92, col([2.8, 2.2, 1.55], 0.78), 4, 1.5);
    for (let e = 0; e < 2; e++) {
      const ef = 0.35 + 0.35 * e + 0.15 * Math.sin(lp * (9 + e * 4) + ship.phase * 3 + ni);
      const ep = base(L * ef);
      const r = 0.18 + 0.2 * hash1(ni * 3.1 + e * 7.7 + ship.phase);
      sp(ep, w0 * (0.28 + r * 0.25), col([2.2, 1.15, 0.5], 0.55 * (1 - ef * 0.4)), 5, 1.3);
    }
  }
}

function addHullShuttles(T, fx, lights) {
  const lp = loopPhase(T);
  const specs = [
    { x: () => -240 - 22 * Math.sin(lp * 2 + 0.4), y: () => 26 + 26 * Math.sin(lp * 3 + 0.7), z: () => 40 + 500 * Math.sin(lp + 1.0), bank: 0.22 },
    { x: () => 244 + 20 * Math.sin(lp * 2 + 2.1), y: () => 44 + 24 * Math.sin(lp * 3 + 1.2), z: () => -20 + 480 * Math.sin(lp + 3.2), bank: -0.2 },
    { x: () => -238 - 36 * Math.cos(lp + 0.5), y: () => -66 - 17 * Math.sin(lp * 2 + 0.3), z: () => -40 + 420 * Math.sin(lp * 2 + 1.4), bank: 0.3 },
    { x: () => 236 + 44 * Math.cos(lp + 2.6), y: () => 94 + 20 * Math.sin(lp * 2 + 0.8), z: () => 30 + 430 * Math.sin(lp * 2 + 2.4), bank: -0.25 },
  ];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const p = [s.x(), s.y(), s.z()];
    const p0 = [s.x(), s.y(), s.z()];
    const dt = 0.05;
    const T0 = T - dt, T1 = T + dt;
    const lp0 = loopPhase(T0), lp1 = loopPhase(T1);
    const pA = [s.x(), s.y(), s.z()];
    // finite-difference orientation using a tiny analytical step
    const xFn = s.x, yFn = s.y, zFn = s.z;
    const eps = 0.02;
    // sample at T+eps and T-eps (periodic definitions, so safe at the loop seam)
    const lpA = loopPhase(T - eps), lpB = loopPhase(T + eps);
    // recompute via hash-free inline formulas:
    let ax, ay, az, bx, by, bz;
    if (i === 0) {
      ax = -240 - 22 * Math.sin(lpA * 2 + 0.4); bx = -240 - 22 * Math.sin(lpB * 2 + 0.4);
      ay = 26 + 26 * Math.sin(lpA * 3 + 0.7); by = 26 + 26 * Math.sin(lpB * 3 + 0.7);
      az = 40 + 500 * Math.sin(lpA + 1.0); bz = 40 + 500 * Math.sin(lpB + 1.0);
    } else if (i === 1) {
      ax = 244 + 20 * Math.sin(lpA * 2 + 2.1); bx = 244 + 20 * Math.sin(lpB * 2 + 2.1);
      ay = 44 + 24 * Math.sin(lpA * 3 + 1.2); by = 44 + 24 * Math.sin(lpB * 3 + 1.2);
      az = -20 + 480 * Math.sin(lpA + 3.2); bz = -20 + 480 * Math.sin(lpB + 3.2);
    } else if (i === 2) {
      ax = -238 - 36 * Math.cos(lpA + 0.5); bx = -238 - 36 * Math.cos(lpB + 0.5);
      ay = -66 - 17 * Math.sin(lpA * 2 + 0.3); by = -66 - 17 * Math.sin(lpB * 2 + 0.3);
      az = -40 + 420 * Math.sin(lpA * 2 + 1.4); bz = -40 + 420 * Math.sin(lpB * 2 + 1.4);
    } else {
      ax = 236 + 44 * Math.cos(lpA + 2.6); bx = 236 + 44 * Math.cos(lpB + 2.6);
      ay = 94 + 20 * Math.sin(lpA * 2 + 0.8); by = 94 + 20 * Math.sin(lpB * 2 + 0.8);
      az = 30 + 430 * Math.sin(lpA * 2 + 2.4); bz = 30 + 430 * Math.sin(lpB * 2 + 2.4);
    }
    const vel = [(bx - ax) / (2 * eps), (by - ay) / (2 * eps), (bz - az) / (2 * eps)];
    const speed = Math.max(0.001, Math.hypot(vel[0], vel[1], vel[2]));
    const yaw = Math.atan2(vel[0], vel[2]);
    const pitch = -Math.asin(clamp(vel[1] / speed, -0.7, 0.7));
    const bank = s.bank * Math.sin(lp * 2 + i * 1.1);
    const model = m4Chain(m4T(p[0], p[1], p[2]), m4Ry(yaw), m4Rx(pitch), m4Rz(bank));
    addOpaque(A.shuttle.mesh, model);
    // Twin tiny engine glows and short trails.
    const dir = V.norm([vel[0], vel[1], vel[2]]);
    for (const nz of A.shuttle.nozzles) {
      const np = m4TransformPoint(model, nz.pos);
      const tail = [np[0] - dir[0] * 20, np[1] - dir[1] * 20, np[2] - dir[2] * 20];
      const tail2 = [np[0] - dir[0] * 46, np[1] - dir[1] * 46, np[2] - dir[2] * 46];
      rib(np, tail, 5.2, 2.4, col([2.2, 1.2, 0.5], 0.55), col([1.8, 0.72, 0.25], 0.26), 0, 1.5);
      rib(tail, tail2, 2.6, 0.4, col([1.8, 0.72, 0.25], 0.28), col([1.2, 0.4, 0.14], 0.0), 0, 1.5);
      sp(np, 15, col([2.4, 1.4, 0.62], 0.6), 1, 2.2);
      sp(np, 6, col([3.0, 2.5, 1.8], 0.9), 4, 1.4);
    }
    if (i === 0) pushL(lights, p, col([1.2, 0.66, 0.32], 1).slice(0, 3), 75, 0.12);
  }
}

function addDebris(T, dyn) {
  const adv = fleetAdvance(T);
  for (const g of EVENTS.debrisGroups) {
    const dt = T - g.t0;
    if (dt < 0) continue;
    for (const p of g.parts) {
      const x = g.origin[0] + p.ox + p.vx * dt;
      const y = g.origin[1] + p.oy + p.vy * dt;
      const z = g.origin[2] + p.oz + p.vz * dt - adv;
      let colr = p.color;
      let em = 0;
      if (p.hot > 0.01) {
        const hotF = p.hot * Math.exp(-dt * 1.9) * (0.75 + 0.25 * Math.sin(T * 17 + p.size * 9));
        if (hotF > 0.04) {
          em = Math.min(1, hotF);
          colr = mixC(colr, PAL.amberHi, clamp(hotF, 0, 1));
        }
      }
      dyn.add(x, y, z, p.size, p.size * (0.72 + 0.3 * p.life), p.size * (0.8 + 0.35 * (1 - p.life)), colr, em, 0.08, 0.84, 0.6);
    }
  }
}

// Voxel ice / rock shards scattered through the acceleration lane. They are
// world-fixed so the camera's forward sweep makes them rush past and slip behind.
const ACCEL_SHARDS = [];
{
  const r = new RNG(9091);
  for (let i = 0; i < 58; i++) {
    const icy = r.next() < 0.34;
    ACCEL_SHARDS.push({
      x: -980 + r.next() * 560,
      y: 128 + r.next() * 270,
      z: -160 + r.next() * 1520,
      s: 2.2 + 4.4 * r.next() * r.next() + 1.6 * r.next(),
      h: 0.62 + 0.5 * r.next(),
      c: icy ? mixC(PAL.rockC, PAL.cyanSoft, 0.34) : (r.next() < 0.5 ? PAL.rockD : PAL.rockC),
      e: icy ? 0.16 : 0.0,
    });
  }
}

function addAccelShards(T, dyn) {
  if (T < 69.85 || T > 77.95) return;
  const tf = smoothstep(69.85, 70.9, T) * (1 - smoothstep(76.9, 77.9, T));
  if (tf <= 0.01) return;
  const eye = FR.camera.eye;
  for (const sh of ACCEL_SHARDS) {
    if (Math.hypot(eye[0] - sh.x, eye[1] - sh.y, eye[2] - sh.z) < 26) continue;
    const sz = sh.s * tf;
    dyn.add(sh.x, sh.y, sh.z, sz, sz * sh.h, sz * (0.75 + 0.25 * sh.h), sh.c, sh.e * tf, 0.08, 0.72, 0.7);
  }
}

function asteroidHitPoint(key, T) {
  const def = AST_BY_KEY[key];
  return astPointWorld(def, AST_HIT_LOCAL[key], T);
}

function addBeamAndCharge(T, flagPose, lights) {
  const defA = AST_BY_KEY.A;
  if (T < 44.1 || T > 56.4) return;
  const muzzle = m4TransformPoint(flagPose.matrix, A.flagship.gunMuzzle);
  const target = astPointWorld(defA, AST_HIT_LOCAL.A, T);
  const dir = V.norm(V.sub(target, muzzle));
  const charge = smoothstep(44.25, 46.0, T);
  const fireIn = smoothstep(45.98, 46.10, T);
  const fireOut = 1 - smoothstep(54.0, 54.85, T);
  const beamOn = fireIn * fireOut;
  const after = 1 - smoothstep(54.0, 56.1, T);
  const orbPos = [muzzle[0] + dir[0] * 12, muzzle[1] + dir[1] * 12, muzzle[2] + dir[2] * 12];
  const U = loopPhase(T);

  // Cannon coil slots light progressively while charging and burn during fire.
  if (T < 55.2) {
    const slots = 7;
    const lit = charge * slots + fireIn * (1 - smoothstep(54.0, 55.0, T)) * slots;
    for (let k = 0; k < slots; k++) {
      if (k > lit + 0.4) break;
      const on = clamp(lit - k, 0, 1);
      const lz = 424 + k * 22;
      const s = 1.6 + 2.6 * on + 1.2 * fireIn;
      const cc = mixC(PAL.cyan, PAL.white, 0.25 + 0.65 * on * fireIn);
      FR.dyn.addAt(flagPose.matrix, 0, 25.5, lz, 11, s, 18, cc, 0.85 + 0.15 * on, 0.05, 0.36);
      FR.dyn.addAt(flagPose.matrix, 27.5, 0, lz, s, 5, 16, mixC(PAL.cyan, PAL.white, 0.4 * on), 0.75 + 0.2 * on, 0.05, 0.36);
      FR.dyn.addAt(flagPose.matrix, -27.5, 0, lz, s, 5, 16, mixC(PAL.cyan, PAL.white, 0.4 * on), 0.75 + 0.2 * on, 0.05, 0.36);
      if (on > 0.15) {
        const wp = m4TransformPoint(flagPose.matrix, [0, 27, lz]);
        sp(wp, 18 + 18 * on, col([0.42, 1.55, 2.05], 0.4 * on), 1, 2.0);
      }
    }
  }
  // Charge orb: converging motes, hard voxel core, layered glows.
  if (charge > 0.002 && T < 46.45) {
    const orbSize = 14 + 86 * charge * charge;
    const orbFade = 1 - smoothstep(46.05, 46.42, T);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + U * 2 + charge * 3.0;
      const rr = (1 - charge * 0.86) * 90 + 6 + 12 * Math.sin(i * 2.4 + T * 5);
      const tx = Math.sin(a * 1.7 + i) * rr * 0.5;
      const ty = Math.cos(a * 1.3 + i * 1.7) * rr * 0.42;
      const tz = Math.cos(a + i * 0.7) * rr * 0.5;
      const p = [orbPos[0] + tx, orbPos[1] + ty, orbPos[2] + tz];
      rib(p, orbPos, 1.0, 3.2, col([0.55, 1.8, 2.2], 0.22 * charge), col([2.2, 2.8, 3.0], 0.7 * charge), 0, 1.4);
      sp(p, 4 + 6 * charge, col([1.6, 2.6, 3.0], 0.8 * charge), 5, 1.3);
    }
    sp(orbPos, orbSize * 3.2, col([0.35, 1.35, 1.85], 0.32 * orbFade), 1, 2.2);
    sp(orbPos, orbSize * 1.6, col([0.8, 2.2, 2.8], 0.72 * orbFade), 1, 1.8);
    sp(orbPos, orbSize * 1.05, col([2.6, 3.1, 3.3], 0.95 * orbFade), 4, 1.5);
    sp(orbPos, orbSize * 0.55, col([4.0, 4.1, 4.0], 1.0 * orbFade), 1, 1.2);
    FR.dyn.add(orbPos[0], orbPos[1], orbPos[2], orbSize * 0.52, orbSize * 0.52, orbSize * 0.52, mixC(PAL.cyan, PAL.white, 0.45 + 0.4 * charge), 0.95, 0.05, 0.36);
    for (let r = 0; r < 3; r++) {
      const cyc = ((T * (0.7 + r * 0.22) + r * 0.31) % 1 + 1) % 1;
      sp(orbPos, orbSize * (1.2 + 2.2 * cyc), col([0.5, 1.8, 2.3], 0.34 * (1 - cyc) * orbFade), 2, 1.0);
    }
    pushL(lights, orbPos, [0.5 * (0.3 + charge), 1.6 * (0.3 + charge), 2.2 * (0.3 + charge)], 520, 0.4 + 1.5 * charge);
  }

  // Firing beam.
  if (beamOn > 0.002) {
    const cut = clamp((1 - fireOut) * 0.62, 0, 0.62) * clamp((1 - fireIn) * 2.0, 0, 1);
    const start = V.lerp(muzzle, target, cut);
    const pulseW = 1 + 0.07 * Math.sin(T * 38) + 0.045 * Math.sin(T * 21.7 + 1.0);
    const layers = [
      { w: 48, rgb: [0.30, 1.10, 1.75], a: 0.105 },
      { w: 27, rgb: [0.60, 1.85, 2.35], a: 0.25 },
      { w: 11.5, rgb: [1.55, 2.85, 3.15], a: 0.80 },
      { w: 4.6, rgb: [3.4, 4.1, 4.0], a: 0.96 },
    ];
    const N = 14;
    for (const ly of layers) {
      for (let s = 0; s < N; s++) {
        const f0 = s / N, f1 = (s + 1) / N;
        const p0 = V.lerp(start, target, f0), p1 = V.lerp(start, target, f1);
        const wob0 = 1 + 0.12 * Math.sin(f0 * 17 - T * 26) + 0.05 * Math.sin(f0 * 43 + T * 19);
        const wob1 = 1 + 0.12 * Math.sin(f1 * 17 - T * 26) + 0.05 * Math.sin(f1 * 43 + T * 19);
        const al = beamOn * ly.a * (0.8 + 0.2 * Math.sin(f0 * 31 - T * 37));
        rib(p0, p1, ly.w * pulseW * wob0, ly.w * pulseW * wob1, col(ly.rgb, al), col(ly.rgb, al * (0.88 + 0.12 * Math.sin(f1 * 29 - T * 41))), 0, 1.35);
      }
    }
    // Helical filaments.
    let perp1 = V.norm(V.cross(dir, FR.camera.fwd));
    if (V.len(perp1) < 0.05) perp1 = V.norm(V.cross(dir, FR.camera.up));
    const perp2 = V.cross(dir, perp1);
    for (let k = 0; k < 3; k++) {
      let prev = null;
      for (let s = 0; s <= 16; s++) {
        const f = s / 16;
        const ang = f * TAU * 2.4 + T * (5 + k * 1.3) + k * TAU / 3;
        const rad = (5.5 + 5.5 * Math.sin(f * 9 + T * 4 + k)) * (0.45 + 0.55 * beamOn);
        const p = [
          lerp(start[0], target[0], f) + (perp1[0] * Math.cos(ang) + perp2[0] * Math.sin(ang)) * rad,
          lerp(start[1], target[1], f) + (perp1[1] * Math.cos(ang) + perp2[1] * Math.sin(ang)) * rad,
          lerp(start[2], target[2], f) + (perp1[2] * Math.cos(ang) + perp2[2] * Math.sin(ang)) * rad,
        ];
        if (prev) rib(prev, p, 2.8, 2.8, col([1.5 + k * 0.3, 2.4, 2.8], 0.55 * beamOn), col([1.5 + k * 0.3, 2.4, 2.8], 0.55 * beamOn), 0, 1.2);
        prev = p;
      }
    }
    // Energy knots traveling down the beam.
    for (let k = 0; k < 10; k++) {
      const f = ((T * 0.62 + k / 10) % 1 + 1) % 1;
      const p = V.lerp(start, target, f);
      sp(p, 40 + 12 * Math.sin(k * 2.1 + T * 12), col([0.8, 2.1, 2.75], 0.34 * beamOn), 1, 2.0);
      sp(p, 15, col([2.8, 3.4, 3.35], 0.86 * beamOn), 4, 1.3);
      const pt = V.lerp(start, target, Math.max(0, f - 0.035));
      rib(pt, p, 12, 15, col([1.2, 2.4, 3.0], 0.0), col([2.4, 3.2, 3.4], 0.6 * beamOn), 0, 1.4);
    }
    // Muzzle rings and corona.
    for (let r = 0; r < 2; r++) {
      const cyc = ((T * (2.0 + r * 0.4) + r * 0.5) % 1 + 1) % 1;
      const pp = [muzzle[0] + dir[0] * (6 + cyc * 16), muzzle[1] + dir[1] * (6 + cyc * 16), muzzle[2] + dir[2] * (6 + cyc * 16)];
      sp(pp, 54 + 105 * cyc, col([1.8, 2.6, 3.0], 0.5 * (1 - cyc) * beamOn), 2, 1.0);
    }
    sp(muzzle, 112, col([1.5, 2.3, 2.9], 0.46 * beamOn), 3, 1.6);
    sp(orbPos, 70, col([2.7, 3.4, 3.7], 0.78 * beamOn), 4, 1.5);
    sp(orbPos, 160, col([0.78, 2.05, 2.7], 0.24 * beamOn), 1, 2.1);
    pushL(lights, orbPos, [0.9 * beamOn, 2.2 * beamOn, 2.8 * beamOn], 680, 1.5 * beamOn);

    // Impact on rock A.
    const fl = 0.78 + 0.22 * Math.sin(T * 29) * Math.sin(T * 11.3 + 1);
    sp(target, 235, col([0.42, 1.55, 2.1], 0.18 * beamOn * fl), 1, 2.2);
    sp(target, 152 * fl, col([1.1, 2.35, 2.9], 0.46 * beamOn), 3, 1.6);
    sp(target, 62, col([2.8, 3.4, 3.45], 0.82 * beamOn), 4, 1.5);
    for (let r = 0; r < 2; r++) {
      const cyc = ((T * (1.4 + r * 0.5) + r * 0.37) % 1 + 1) % 1;
      sp(target, 80 + 190 * cyc, col([0.8, 2.0, 2.5], 0.46 * (1 - cyc) * beamOn), 2, 1.0);
    }
    for (let i = 0; i < 16; i++) {
      const a = i * 2.399 + 0.3;
      const r = 20 + 115 * hash1(i * 3.7 + 1.0) * (0.4 + 0.6 * ((T * 0.9 + i * 0.13) % 1));
      const b = (hash1(i * 7.1 + 3.0) - 0.5) * 2.0;
      const pp = [target[0] + Math.cos(a) * r, target[1] + Math.sin(a) * r * 0.7 + b * 18, target[2] + Math.sin(a) * r * 0.55 + 12];
      sp(pp, 8 + 14 * hash1(i * 1.7), col(i % 3 === 0 ? [3.0, 2.1, 1.2] : [1.4, 2.4, 2.8], 0.75 * beamOn), 5, 1.2);
    }
    // Light the nearby rock faces with the impact flare.
    pushL(lights, [target[0], target[1] + 10, target[2] - 25], [0.55 * beamOn * fl, 1.8 * beamOn * fl, 2.25 * beamOn * fl], 900, 2.3 * beamOn + 0.4);
    // Impact shock ring on the rock.
    const ringCyc = ((T * 1.1) % 1 + 1) % 1;
    sp(target, 150 + 260 * ringCyc, col([0.7, 1.8, 2.2], 0.35 * (1 - ringCyc) * beamOn), 2, 1.0);
  }

  // Lingering afterglow and drifting motes along the ray after the shot stops.
  if (T > 54.0 && after > 0.002) {
    const k = 1 - after;
    sp(target, 150 + 90 * k, col([0.55, 1.5, 2.0], 0.30 * after), 1, 2.2);
    sp(target, 90, col([2.2, 2.3, 2.1], 0.5 * after * after), 4, 1.4);
    for (let i = 0; i < 22; i++) {
      const f = ((i / 22 + k * 0.5 + 0.1) % 1);
      const jitter = hash1(i * 4.7 + 9);
      const spd = 0.6 + 0.4 * hash1(i * 9.1);
      const pp = [
        lerp(muzzle[0], target[0], f) + (hash1(i + 3) - 0.5) * 22,
        lerp(muzzle[1], target[1], f) + (hash1(i + 5) - 0.5) * 22,
        lerp(muzzle[2], target[2], f) + (hash1(i + 7) - 0.5) * 22,
      ];
      sp(pp, 7 + 12 * jitter, col(i % 4 === 0 ? [3.0, 1.9, 1.0] : [1.3, 2.2, 2.6], 0.7 * after * spd), 5, 1.2);
    }
    pushL(lights, target, [0.4 * after, 1.1 * after, 1.4 * after], 760, 1.2 * after);
  }
}

// ---------------------------------------------------------------------------
// Turrets, pulse bolts, CIWS, missiles
// ---------------------------------------------------------------------------
function addPulseWeapons(T, flagPose, lights) {
  // Flagship turret heads are drawn separately in animateTurretObjects().
  if (T < 46.5 || T > 54.8) return;
  const bolts = EVENTS.pulseBolts;
  for (const b of bolts) {
    if (T < b.t0 - 0.02 || T > b.hitT + 0.46) continue;
    if (T >= b.t0 && T <= b.hitT) {
      const p = clamp((T - b.t0) / b.dur, 0, 1);
      const pos = V.lerp(b.start, b.end, p);
      const tailP = Math.max(0, p - 0.05);
      const tail2P = Math.max(0, p - 0.10);
      const tail = V.lerp(b.start, b.end, tailP);
      const tail2 = V.lerp(b.start, b.end, tail2P);
      const fl = 0.88 + 0.12 * Math.sin(T * 47 + b.seed * 30);
      rib(tail, pos, 8.0 * fl, 10.5 * fl, col([0.30, 1.2, 1.75], 0.22), col([0.66, 1.85, 2.35], 0.42), 0, 1.5);
      rib(tail2, pos, 3.0, 4.4, col([1.1, 2.2, 2.65], 0.0), col([2.25, 3.0, 3.2], 0.92), 0, 1.25);
      sp(pos, 38, col([0.35, 1.45, 2.0], 0.28), 1, 2.2);
      sp(pos, 18, col([1.8, 2.65, 3.05], 0.88), 5, 1.55);
      sp(pos, 8.5, col([3.4, 3.9, 3.9], 0.95), 4, 1.3);
      // Thin secondary streak trailing the bolt.
      const midP = Math.max(0, p - 0.025);
      const mid = V.lerp(b.start, b.end, midP);
      sp([mid[0], mid[1] - 2, mid[2]], 13, col([0.9, 2.0, 2.5], 0.55), 5, 1.2);
      // Muzzle flash at launch.
      if (T - b.t0 < 0.085) {
        const age = T - b.t0;
        sp(b.start, 34 + 45 * (1 - age / 0.085), col([2.2, 2.5, 2.3], 0.8 * (1 - age / 0.085) + 0.15), 3, 1.6);
        sp(b.start, 44, col([0.8, 1.8, 2.2], 0.42), 1, 2.1);
        // Brief firing bloom picks out the nearby deck plates and turret collar.
        pushL(lights, b.start, [0.6, 1.5, 1.9], 300, 0.65 * (1 - age / 0.085) + 0.2);
      }
    } else if (T > b.hitT) {
      const age = T - b.hitT;
      if (age > 0.44) continue;
      const k = age / 0.44;
      const end = b.end;
      sp(end, 58 + 115 * k, col([1.0, 2.15, 2.55], 0.72 * (1 - k) * (1 - k)), 1, 2.0);
      sp(end, 36 + 62 * k, col([2.6, 2.0, 1.15], 0.82 * (1 - k)), 3, 1.55);
      sp(end, 46 + 70 * k, col([0.5, 1.65, 2.2], 0.5 * (1 - k)), 2, 1.0);
      sp(end, 17, col([3.4, 3.5, 3.2], 0.85 * (1 - k)), 4, 1.35);
      // Small deterministic sparks.
      for (let i = 0; i < 3; i++) {
        const a = (b.seed * 31 + i * 2.1) % TAU;
        const r = 14 + 68 * k * (0.45 + hash1(b.seed * 7 + i));
        const pp = [end[0] + Math.cos(a) * r, end[1] + Math.sin(a) * r * 0.7, end[2] + Math.sin(a * 1.7) * r * 0.5 - 8];
        sp(pp, 8 + 6 * (1 - k), col(i === 0 ? [2.8, 1.6, 0.8] : [1.1, 2.2, 2.6], 0.78 * (1 - k)), 5, 1.2);
      }
      if (age < 0.16) pushL(lights, end, [0.6 * (1 - k), 1.45 * (1 - k), 1.75 * (1 - k)], 300 + 160 * k, 0.9 * (1 - k) + 0.1);
    }
  }
}

const CIWS_MOUNTS = [[-37, 29.5, 6], [37, 29.5, 6], [0, 42, -20]];
const CIWS_BARREL = [[-4.7, 3.5, 26.8], [4.7, 3.5, 26.8]];

function ciwsTargetFor(spec, T) {
  const ship = EVENTS.fleet[spec.shipIndex];
  const def = spec.def;
  const local = [-def.radii[0] * 0.10, def.radii[1] * 0.06, -def.radii[2] * 0.84];
  const ci = chunkForLocal(def, local);
  const baseTarget = chunkPointWorld(def, ci, local, T);
  return [baseTarget[0], baseTarget[1], baseTarget[2] - 4];
}

// Aim a CIWS head from its mount toward a world-space target. The mount base
// stays planted on the guard hull while the head yaws and pitches.
function ciwsAimModel(pose, mount, target) {
  const base = m4TransformPoint(pose.matrix, mount);
  const pivot = m4TransformPoint(pose.matrix, [mount[0], mount[1] + 3.5, mount[2]]);
  const dx = target[0] - pivot[0], dy = target[1] - pivot[1], dz = target[2] - pivot[2];
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  return m4Chain(m4T(base[0], base[1], base[2]), m4Ry(yaw), m4Rx(pitch));
}

function addCiws(T, lights) {
  if (T < 47.8 || T > 54.75) return;
  const fleet = EVENTS.fleet;
  for (let si = 0; si < EVENTS.ciws.length; si++) {
    const spec = EVENTS.ciws[si];
    if (T < spec.tStart - 0.02 || T > spec.tEnd + 0.35) continue;
    const ship = fleet[spec.shipIndex];
    const pose = shipPose(ship, T);
    const target = ciwsTargetFor(spec, T);
    // The six tracer origins follow the three aimed turret heads.
    const aimModels = CIWS_MOUNTS.map((mount) => ciwsAimModel(pose, mount, target));
    const active = T >= spec.tStart && T <= spec.tEnd;
    for (let j = 0; j < spec.muzzles.length; j++) {
      const tm = aimModels[Math.floor(j / 2) % 3];
      const ml = CIWS_BARREL[j % 2];
      const start = m4TransformPoint(tm, ml);
      const dist = Math.max(20, V.dist(start, target));
      const travel = dist / 2350 + 0.03;
      // Slight per-barrel aim wobble around the impact point.
      const wob = j * 1.31 + si * 0.77;
      const tgt = [target[0] + Math.sin(T * 5 + wob) * 6, target[1] + Math.cos(T * 4.3 + wob) * 5, target[2] + Math.cos(T * 5.7 + wob) * 3];
      // Each barrel fires 6-round bursts with a half-beat stagger between barrels,
      // so the six guns ripple across the mount instead of firing as one wall.
      const bOff = j * 0.017;
      if (active) {
        const kMax = Math.floor((T - spec.tStart - bOff) / spec.interval);
        const kMin = Math.max(0, Math.ceil((T - travel - spec.tStart - bOff) / spec.interval));
        for (let k = kMin; k <= kMax; k++) {
          if (k % 7 === 6) continue; // short cooling gap between bursts
          const t0 = spec.tStart + bOff + k * spec.interval;
          const age = T - t0;
          if (age < 0 || age > travel + 0.045) continue;
          const p = clamp(age / travel, 0, 1.02);
          const head = [lerp(start[0], tgt[0], p), lerp(start[1], tgt[1], p), lerp(start[2], tgt[2], p)];
          const tailP = Math.max(0, p - 0.042);
          const tail = [lerp(start[0], tgt[0], tailP), lerp(start[1], tgt[1], tailP), lerp(start[2], tgt[2], tailP)];
          const fadeEnd = 1 - smoothstep(0.96, 1.02, p);
          rib(tail, head, 1.35, 1.9, col([1.45, 1.9, 1.6], 0.0), col([2.2, 2.85, 2.2], 0.62 * fadeEnd), 0, 1.0);
          const midP = Math.max(0, p - 0.018);
          const mid = [lerp(start[0], tgt[0], midP), lerp(start[1], tgt[1], midP), lerp(start[2], tgt[2], midP)];
          rib(mid, head, 0.65, 0.85, col([2.5, 2.45, 1.9], 0.28 * fadeEnd), col([3.4, 3.2, 2.5], 0.9 * fadeEnd), 0, 1.1);
        }
        const localShift = T - spec.tStart - bOff;
        const kNow = Math.floor(localShift / spec.interval);
        const la = ((localShift % spec.interval) + spec.interval) % spec.interval;
        if (localShift >= 0 && kNow % 7 !== 6 && la < 0.06) {
          const ff = 1 - la / 0.06;
          sp(start, 15 + 22 * ff, col([2.5, 1.9, 1.05], 0.82 * ff), 3, 1.6);
          sp(start, 20, col([2.0, 1.2, 0.5], 0.4 * ff), 1, 2.0);
          pushL(lights, start, [1.55, 1.18, 0.7], 130, 0.5 * ff + 0.08);
        }
      }
      // Impact flashes tick at the same cadence, independent of current position.
      const sinceStart = T - spec.tStart - bOff - travel;
      const hitAgeRaw = ((sinceStart % spec.interval) + spec.interval) % spec.interval;
      if (sinceStart > 0 && T < spec.tEnd + 0.3 && hitAgeRaw < 0.075) {
        const hf = 1 - hitAgeRaw / 0.075;
        const hitIdx = Math.floor(sinceStart / spec.interval);
        if (hitIdx % 7 === 6) continue;
        const hj = hash1(hitIdx * 3.7 + j * 9.1 + si * 4.3);
        const hp = [tgt[0] + (hj - 0.5) * 16, tgt[1] + (hash1(hj * 31 + 2) - 0.5) * 14, tgt[2] - 4];
        sp(hp, 18 + 22 * hf, col([2.6, 2.05, 1.25], 0.78 * hf), 3, 1.6);
        sp(hp, 22, col([2.0, 1.18, 0.48], 0.42 * hf), 1, 2.0);
        sp(hp, 8.5, col([3.4, 2.9, 2.0], 0.8 * hf), 5, 1.2);
        if (hj > 0.6) sp(hp, 26 + 22 * hf, col([1.5, 1.9, 1.4], 0.45 * hf), 2, 1.0);
        if (hitAgeRaw < 0.055) pushL(lights, hp, [1.6, 1.25, 0.8], 190, 0.35);
      }
    }
  }
}

function addMissiles(T, lights) {
  if (T < 47.6 || T > 60.2) return;
  const missiles = EVENTS.missiles;
  let activeLights = 0;
  for (const m of missiles) {
    // Launch-cell charge-up: a small amber glow gathers at the pod mouth in the
    // half second before the missile leaves, cueing each sequential launch.
    if (T > m.t0 - 0.55 && T <= m.t0) {
      const k = clamp((T - (m.t0 - 0.55)) / 0.55, 0, 1);
      sp(m.p0, 8 + 18 * k * k, col([2.2, 1.25, 0.55], 0.24 + 0.42 * k), 1, 2.1);
      sp(m.p0, 3.6, col([3.0, 2.1, 1.2], 0.3 + 0.5 * k), 4, 1.4);
    }
    // Launch pod flash.
    if (T >= m.t0 - 0.12 && T < m.t0 + 0.32) {
      const la = T - m.t0;
      const f = la < 0 ? 0.25 : 1 - la / 0.32;
      sp(m.p0, 34 + 42 * f, col([2.65, 1.9, 1.05], 0.85 * f), 3, 1.6);
      sp(m.p0, 48, col([2.0, 1.05, 0.4], 0.42 * f), 1, 2.0);
      if (la > -0.12 && la < 0.05) sp(m.p0, 26, col([2.7, 2.4, 2.0], 0.75 * f), 4, 1.4);
      // Launch flare briefly lights the launch pod rails and nearby hull plating.
      pushL(lights, m.p0, [1.25, 0.66, 0.3], 240, 0.35 + 0.4 * f);
    }
    if (T < m.t0 || T > m.hitT + 2.4) continue;
    const inFlight = T < m.hitT;
    const p = clamp((T - m.t0) / m.dur, 0, 1);
    if (inFlight) {
      const u = Math.pow(p, 1.36);
      const pos = bezier3(m.p0, m.p1, m.p2, m.p3, u);
      const u2 = Math.min(1, u + 0.012);
      const pos2 = bezier3(m.p0, m.p1, m.p2, m.p3, u2);
      let dir;
      if (V.dist(pos, pos2) < 0.01) dir = V.norm(bezier3Deriv(m.p0, m.p1, m.p2, m.p3, Math.min(0.999, u + 0.01)));
      else dir = V.norm(V.sub(pos2, pos));
      const [yaw, pitch] = yawPitchForDir(dir);
      const model = m4Chain(m4T(pos[0], pos[1], pos[2]), m4Ry(yaw), m4Rx(pitch));
      addOpaque(A.missile.mesh, model);
      // Engine ignition builds after launch ("拉开间距后尾部亮起").
      const ignition = smoothstep(0.015, 0.18, p);
      const exPos = m4TransformPoint(model, [0, 0, -15.8]);
      sp(exPos, 18 + 20 * ignition, col([2.4, 1.45, 0.6], 0.45 + 0.35 * ignition), 1, 2.1);
      sp(exPos, 7 + 8 * ignition, col([3.4, 2.7, 1.7], 0.85 * ignition), 4, 1.35);
      // Long two-layer trail sampled along the curved path.
      const trailU0 = Math.max(0, u - (0.22 + 0.07 * ignition));
      const steps = 11;
      for (let s = 0; s < steps; s++) {
        const fa = s / steps, fb = (s + 1) / steps;
        const ua = lerp(trailU0, u, fa), ub = lerp(trailU0, u, fb);
        const pa = bezier3(m.p0, m.p1, m.p2, m.p3, ua);
        const pb = bezier3(m.p0, m.p1, m.p2, m.p3, ub);
        const wOuter = lerp(17, 5.0, fa);
        const wCore = lerp(8.0, 1.8, fa);
        const aOuter = ignition * lerp(0.0, 0.32, Math.pow(fa, 1.2));
        const aCore = ignition * lerp(0.0, 0.86, Math.pow(fa, 1.45));
        rib(pa, pb, wOuter, lerp(17, 5.0, fb), col([1.75, 0.68, 0.26], aOuter), col([1.8, 0.74, 0.3], aOuter * 0.9), 0, 1.55);
        rib(pa, pb, wCore, lerp(8.0, 1.8, fb), col([2.7, 1.7, 0.95], aCore), col([2.9, 1.95, 1.15], aCore * 0.9), 0, 1.25);
        if (s % 3 === 1) {
          rib(pa, pb, wOuter * 1.65, wOuter * 1.4, col([0.75, 0.36, 0.16], aOuter * 0.22), col([0.75, 0.36, 0.16], aOuter * 0.2), 0, 1.8);
        }
      }
      // Sparks shed around the trail.
      for (let e = 0; e < 4; e++) {
        const ue = Math.max(0, u - 0.06 - 0.055 * e);
        const pe = bezier3(m.p0, m.p1, m.p2, m.p3, ue);
        const j1 = (hash1(m.seed * 23 + e * 5.1 + Math.floor(T * 9)) - 0.5) * 22;
        const j2 = (hash1(m.seed * 37 + e * 7.3 + Math.floor(T * 11)) - 0.5) * 22;
        sp([pe[0] + j1, pe[1] + j2, pe[2]], 5 + 7 * hash1(e + m.seed * 9), col(e % 2 ? [2.8, 1.5, 0.65] : [3.1, 2.2, 1.2], 0.72 * ignition), 5, 1.25);
      }
      if (p < 0.22 && activeLights < 3) {
        pushL(lights, exPos, [1.1, 0.56, 0.24], 170, 0.45);
        activeLights++;
      }
    } else {
      // Trail lingering after impact, drifting, spreading and fading.
      const age = T - m.hitT;
      const fade = Math.pow(1 - age / 2.4, 2.0);
      if (fade > 0.005) {
        const uA = 0.70, uB = 1.0;
        const steps = 8;
        for (let s = 0; s < steps; s++) {
          const fa = s / steps, fb = (s + 1) / steps;
          const ua = lerp(uA, uB, fa), ub = lerp(uA, uB, fb);
          const pa = bezier3(m.p0, m.p1, m.p2, m.p3, ua);
          const pb = bezier3(m.p0, m.p1, m.p2, m.p3, ub);
          // The ghost trail spreads and sags a little.
          const sag = age * 6;
          const wob = Math.sin(T * 1.3 + s * 2.2 + m.seed * 8) * age * 5;
          const pa2 = [pa[0] + wob, pa[1] - sag * fa, pa[2]];
          const pb2 = [pb[0] - wob * 0.6, pb[1] - sag * fb, pb[2]];
          rib(pa2, pb2, lerp(18, 7, fa) + age * 7, lerp(18, 7, fb) + age * 7, col([1.55, 0.66, 0.3], 0.30 * fade * (0.35 + fa)), col([1.55, 0.66, 0.3], 0.30 * fade * (0.35 + fb)), 0, 1.6);
          rib(pa2, pb2, lerp(8, 2.4, fa) + age * 2.2, lerp(8, 2.4, fb) + age * 2.2, col([2.4, 1.5, 0.85], 0.5 * fade * fa), col([2.4, 1.5, 0.85], 0.5 * fade * fb), 0, 1.35);
          if (s % 2 === 0) sp([pa2[0], pa2[1] + 4, pa2[2]], 8 + 5 * (1 - fade), col([2.4, 1.35, 0.6], 0.46 * fade), 5, 1.3);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Explosions, split glows, dust
// ---------------------------------------------------------------------------
function addExplosions(T, lights) {
  if (T < 46.0 || T > 62.5) return;
  for (const exp of EVENTS.explosions) {
    const age = T - exp.t;
    if (age < 0 || age > 2.6) continue;
    const pos = activeExplosionPos(exp, T);
    const power = exp.power;
    const k = clamp(age / 2.3, 0, 1);
    const fade = Math.pow(1 - k, 2.15);
    const warm = exp.hue === 0;
    const c1 = warm ? [2.55, 1.42, 0.62] : [0.9, 2.2, 2.6];
    const c2 = warm ? [1.85, 0.85, 0.34] : [0.5, 1.45, 2.1];
    const c3 = warm ? [3.3, 2.4, 1.45] : [2.4, 2.7, 2.8];
    const base = (78 + 205 * Math.sqrt(k)) * (0.62 + 0.55 * power);
    sp(pos, base * 1.25, col(c2, 0.23 * fade * power), 1, 2.2);
    sp(pos, base * 0.7, col(c1, 0.62 * fade), 3, 1.55);
    sp(pos, base * 0.38, col(c3, 0.72 * fade), 1, 1.8);
    sp(pos, base * 0.17, col([3.6, 3.45, 3.1], 0.88 * fade * fade), 4, 1.4);
    // Expanding shock rings.
    for (let r = 0; r < 2; r++) {
      const rk = clamp(k * (1.2 + r * 0.25) - r * 0.12, 0, 1);
      sp(pos, base * (0.46 + 0.76 * rk), col(r === 0 ? c2 : [1.8, 1.55, 1.0], 0.14 * (1 - rk) * power), 2, 1.0);
    }
    // Splintering sparks.
    for (let i = 0; i < 11; i++) {
      const a = i * 2.399 + exp.t * 7.1;
      const b = (hash1(i * 5.1 + exp.t * 3.7) - 0.5) * 2;
      const rr = (18 + 170 * Math.sqrt(k)) * (0.45 + 0.55 * hash1(i * 1.9 + exp.t));
      const pp = [
        pos[0] + Math.cos(a) * rr,
        pos[1] + Math.sin(a) * rr * 0.72 + b * 22 - k * k * 24,
        pos[2] + Math.sin(a * 1.3) * rr * 0.5 - k * 14,
      ];
      sp(pp, (8 + 13 * hash1(i + 3.3)) * (1 - 0.45 * k), col(i % 3 === 0 ? [3.2, 2.0, 1.05] : (warm ? [2.7, 1.5, 0.65] : [1.2, 2.3, 2.7]), 0.85 * fade), 5, 1.2);
    }
    // A brighter rebirth flare shortly after the initial pop.
    if (age > 0.16 && age < 0.95) {
      const f = pulse(age, 0.42, 0.36);
      sp(pos, base * 0.95, col(c1, 0.55 * f * power), 3, 1.5);
      sp(pos, base * 0.5, col([3.8, 3.55, 3.1], 0.72 * f * power), 1, 1.6);
    }
    // Voxel fireball blocks bursting out of the flash, keeping the blast in the same
    // chunky grid language as the disrupted rock.
    if (age < 1.25) {
      const nVox = 4 + Math.round(power * 3.5);
      const shrink = 1 - age / 1.55;
      for (let i = 0; i < nVox; i++) {
        const h1 = hash1(exp.t * 3.7 + i * 5.13 + 1.3);
        const h2 = hash1(exp.t * 7.1 + i * 2.71 + 4.1);
        const h3 = hash1(exp.t * 1.9 + i * 9.37 + 2.2);
        const a = i * 2.399 + exp.t * 4.1;
        const b = (h1 - 0.5) * 2.0;
        const rr = (12 + 64 * Math.sqrt(age) * (0.45 + 0.55 * h2)) * power;
        const ox = Math.cos(a) * rr;
        const oy = Math.sin(a) * rr * 0.65 + b * 16 - age * 8;
        const oz = Math.sin(a * 1.3 + 0.7) * rr * 0.55 - age * 5;
        const sz = (4.2 + 7.5 * h3) * (0.35 + 0.65 * power) * shrink;
        const warmVox = warm ? mixC(PAL.amber, PAL.white, 0.2 + 0.6 * h2) : mixC(PAL.cyan, PAL.white, 0.35 + 0.5 * h2);
        FR.dyn.add(pos[0] + ox, pos[1] + oy, pos[2] + oz, sz, sz * (0.75 + 0.4 * h1), sz * (0.8 + 0.35 * h2), warmVox, 0.7 * shrink, 0.05, 0.42);
      }
    }
    if (age < 1.35) {
      const lp = power * Math.max(0, 1 - age / 1.35);
      const lc = warm ? [1.85, 1.05, 0.48] : [0.48, 1.45, 1.75];
      pushL(lights, pos, [lc[0] * lp, lc[1] * lp, lc[2] * lp], 360 + 560 * power, 1.3 * lp + 0.2);
    }
  }
}

function addCrackGlows(T) {
  for (const key of Object.keys(AST_SPLIT)) {
    const cfg = AST_SPLIT[key];
    const def = AST_BY_KEY[key];
    const dt = T - (cfg.start + cfg.delay);
    if (dt <= 0 || dt > 14.0) continue;
    const hloc = AST_HIT_LOCAL[key];
    const ci = chunkForLocal(def, hloc);
    const p = chunkPointWorld(def, ci, [hloc[0] + 2, hloc[1] + 2, hloc[2] + 10], T);
    const fl = 0.65 + 0.35 * Math.sin(T * 16 + def.seed);
    const fade = Math.pow(clamp(1 - dt / 14.0, 0, 1), 1.25);
    const warm = def.target === 'missile' || def.target === 'ciws';
    sp(p, 58 + 26 * Math.sin(T * 5 + def.seed), col(warm ? [2.2, 1.05, 0.45] : [0.65, 1.9, 2.3], 0.46 * fade * fl), 1, 2.1);
    sp(p, 30, col(warm ? [3.0, 1.8, 0.95] : [2.0, 2.7, 2.9], 0.62 * fade * fl), 5, 1.3);
    // Small delayed embers popping along the fracture keep the aftermath alive
    // without competing with the main impacts.
    const pop = pulse(dt, 1.7, 0.5) + 0.7 * pulse(dt, 3.8, 0.45) + 0.45 * pulse(dt, 6.1, 0.42);
    if (pop > 0.01) {
      sp(p, 34 + 20 * pop, col(warm ? [2.2, 1.05, 0.45] : [0.65, 1.9, 2.3], 0.28 * pop * fade), 2, 1.05);
      sp(p, 8 + 3 * pop, col([3.2, 2.9, 2.2], 0.42 * pop * fade), 5, 1.3);
    }
  }
}

function addDust(T, lights) {
  const cam = FR.camera;
  if (!cam) return;
  const outB = outerBoostAt(T);
  const sf = 0.35 + 0.65 * outB;
  const L = 780;
  const speed = 300; // 30 exact wraps over 78s → periodic at the loop seam
  // The final acceleration adds one extra full wrap (780 units). Because 780 is the
  // wrap length itself, the dust pattern is identical across the loop seam while the
  // near-field streaks rush visibly faster during the acceleration.
  const accelShift = 780 * smoothstep(68.0, 76.0, T);
  // Battle light briefly picks out nearby motes, then they sink back into the dark.
  const battleLit = smoothstep(45.5, 48.0, T) * (1 - smoothstep(57.0, 62.0, T));
  const burstLit = pulse(T, 45.8, 1.2) + 0.7 * pulse(T, 50.0, 1.5) + 0.8 * pulse(T, 54.8, 2.0);
  const lit = clamp(battleLit * 0.35 + burstLit * 0.65, 0, 1);
  for (let i = 0; i < DUST.length; i++) {
    const d = DUST[i];
    const z = ((d.z0 - speed * T - accelShift) % L + L) % L - 270;
    const w = [cam.eye[0] + (d.x - 0.5) * 1150, cam.eye[1] + (d.y - 0.5) * 660, cam.eye[2] + z];
    const len = (7 + 18 * d.l) * (0.5 + 1.15 * sf);
    const tail = [w[0], w[1], w[2] - len];
    const baseIc = d.c < 0.22 ? [2.6, 2.1, 1.3] : (d.c < 0.55 ? [1.2, 2.1, 2.6] : [1.7, 2.0, 2.1]);
    const ic = lit > 0 ? mixC(baseIc, [2.65, 1.45, 0.7], 0.28 * lit) : baseIc;
    const alpha = (0.07 + 0.12 * d.r) * (0.5 + 0.55 * sf) * (1 + 0.85 * lit);
    rib(w, tail, (0.7 + 1.0 * d.r) * (1 + 0.22 * lit), 0.25, col(ic, alpha, 1.0), col(ic, 0.0, 1.0), 0, 1.1);
    if (i % 7 === 0) sp(w, 3.2 + 3.2 * d.r, col(ic, 0.55 * (0.5 + 0.5 * sf)), 5, 1.35);
  }
  // Larger soft ice-like particles drifting close to the lens.
  for (let i = 0; i < 18; i++) {
    const h1 = hash1(i * 3.1 + 4.7), h2 = hash1(i * 5.9 + 1.3);
    const z = ((h1 * L - speed * 0.62 * T - accelShift) % L + L) % L - 250;
    const w = [cam.eye[0] + (h2 - 0.5) * 780, cam.eye[1] + (hash1(i * 8.3 + 2.2) - 0.5) * 480, cam.eye[2] + z];
    sp(w, 2.4 + 4.0 * h1, col(lit > 0 ? mixC([1.2, 1.9, 2.1], [2.6, 1.5, 0.78], 0.32 * lit) : [1.2, 1.9, 2.1], 0.24 * (0.5 + 0.5 * sf) * (1 + 0.55 * lit)), 1, 2.0);
  }
}

// ---------------------------------------------------------------------------
// Exterior scene assembly
// ---------------------------------------------------------------------------
function drawExterior(T, camera) {
  const env = envWithPhase(ENV.exterior(), T, 1.0);
  // The smouldering impact field acts as a broad warm bounce during the aftermath,
  // keeping the separated chunks and their glowing fracture faces readable.
  const aft = smoothstep(55.2, 57.6, T) * (1 - smoothstep(59.8, 62.0, T));
  if (aft > 0) {
    env.fillColor = mixC(env.fillColor, [0.95, 0.78, 0.58], 0.65 * aft);
    env.skyColor = mixC(env.skyColor, [0.085, 0.068, 0.055], 0.5 * aft);
    env.sunColor = mixC(env.sunColor, [1.72, 1.17, 0.72], 0.35 * aft);
    env.ambientScale += 0.32 * aft;
  }
  // Exterior scenes must always restore their own environment. Without this,
  // FR.env would still hold the last interior room's fog/ambient values after a
  // cut back outside, making lighting depend on previous render history.
  FR.env = env;
  const flag = EVENTS.fleet[0];
  const flagPose = shipPose(flag, T);
  const boostIn = innerBoostAt(T), boostOut = outerBoostAt(T);

  // Fleet hulls.
  for (const ship of EVENTS.fleet) {
    const pose = shipPose(ship, T);
    let meta, mesh;
    if (ship.type === 'flag') { meta = A.flagship; mesh = A.flagship.mesh; }
    else if (ship.type === 'guard') { meta = A.guard; mesh = A.guard.mesh; }
    else { meta = A.vanguard; mesh = A.vanguard.mesh; }
    addOpaque(mesh, pose.matrix);
    FR.fx && addEngineTrails(ship, meta, pose, T, FR.fx, FR.lights);
  }

  // Flagship pulse turrets: base, head and barrels rotate toward their assigned targets.
  const aimBlend = smoothstep(43.0, 44.5, T) * (1 - smoothstep(56.2, 59.0, T));
  for (let ti = 0; ti < EVENTS.turrets.length; ti++) {
    const mount = EVENTS.turrets[ti];
    const baseM = m4Chain(flagPose.matrix, m4T(mount.pos[0], mount.pos[1], mount.pos[2]));
    let model = baseM;
    if (aimBlend > 0.002) {
      const target = turretAimTarget(ti, T);
      const origin = m4TransformPoint(baseM, [0, 0, 0]);
      const dir = V.norm(V.sub(target, origin));
      const [yaw, pitch] = yawPitchForDir(dir);
      // Short recoil kick along the aimed barrel when one of this turret's bolts leaves.
      let recoil = 0;
      for (const b of EVENTS.pulseBolts) {
        if (b.ti !== ti) continue;
        const age = T - b.t0;
        if (age >= 0 && age < 0.11) recoil = Math.max(recoil, 4.8 * Math.pow(1 - age / 0.11, 2));
      }
      model = m4Chain(baseM, m4Ry(yaw * aimBlend), m4Rx(pitch * aimBlend), m4T(0, 0, -recoil));
      // Subtle red/amber targeting sensor while on alert.
      const sensor = m4TransformPoint(model, [0, 22.5, -9]);
      sp(sensor, 11 + 7 * aimBlend, col([2.9, 1.45, 0.55], 0.72 * aimBlend), 1, 2.0);
    }
    addOpaque(A.turret.mesh, model);
  }

  // Near guards: three CIWS turrets per ship, tracking nearby rocks and broken
  // chunks while the engagement window is open and resting forward otherwise.
  const ciwsSpecByShip = new Map();
  for (const spec of EVENTS.ciws) ciwsSpecByShip.set(spec.shipIndex, spec);
  for (const ship of EVENTS.fleet) {
    if (ship.type !== 'guard') continue;
    const pose = shipPose(ship, T);
    const spec = ciwsSpecByShip.get(ship.index);
    let target;
    if (spec && T >= spec.tStart - 1.0 && T <= spec.tEnd + 0.8) {
      target = ciwsTargetFor(spec, Math.min(T, spec.tEnd + 0.15));
    } else {
      target = m4TransformPoint(pose.matrix, [0, 42, 520]);
    }
    for (let mi = 0; mi < CIWS_MOUNTS.length; mi++) {
      addOpaque(A.ciws.mesh, ciwsAimModel(pose, CIWS_MOUNTS[mi], target));
    }
  }

  // Asteroids and their separated chunks.
  for (const def of ASTEROID_DEFS) {
    const built = A.asteroids[def.key];
    if (!built) continue;
    for (let ci = 0; ci < built.chunks.length; ci++) {
      const ch = built.chunks[ci];
      addOpaque(ch.mesh, chunkMatrix(def, ci, T));
    }
  }

  // Active missiles and debris.
  addMissiles(T, FR.lights);
  addDebris(T, FR.dyn);
  addAccelShards(T, FR.dyn);
  addHullShuttles(T, FR.fx, FR.lights);

  // Weapon FX.
  addBeamAndCharge(T, flagPose, FR.lights);
  addPulseWeapons(T, flagPose, FR.lights);
  addCiws(T, FR.lights);
  addExplosions(T, FR.lights);
  addCrackGlows(T);
  addDust(T, FR.lights);

  // Ship engine / interaction lights.
  const sternPos = m4TransformPoint(flagPose.matrix, [0, 14, -540]);
  const eb = 0.45 + 0.85 * boostOut;
  pushL(FR.lights, sternPos, [1.55 * eb, 0.72 * eb, 0.3 * eb], 760, 1.0 + 0.9 * boostOut);
  // Mid-rear engines read on the stern architecture and nearby guards.
  pushL(FR.lights, m4TransformPoint(flagPose.matrix, [-95, 6, -530]), [1.0 * eb, 0.5 * eb, 0.24 * eb], 460, 0.5 + 0.5 * boostOut);
  pushL(FR.lights, m4TransformPoint(flagPose.matrix, [95, 6, -530]), [1.0 * eb, 0.5 * eb, 0.24 * eb], 460, 0.5 + 0.5 * boostOut);
  // Two nearest operational guards' engines add depth to the fleet.
  if (T < 62 || T > 62) {
    for (const gi of [0, 7]) {
      const sh = EVENTS.fleet.filter((s) => s.type === 'guard')[gi];
      if (!sh) continue;
      const p = shipPose(sh, T);
      pushL(FR.lights, m4TransformPoint(p.matrix, [0, 2, -108]), [1.25 * eb, 0.6 * eb, 0.28 * eb], 360, 0.45 + 0.45 * boostOut);
    }
  }
  // Lingering fireball glow over the asteroid field: lights up tumbling chunks and
  // drifting debris during the aftermath so the broken field stays readable.
  if (T >= 45.5 && T <= 62.5) {
    const ag = smoothstep(45.5, 50.0, T) * (1 - 0.38 * smoothstep(58.0, 62.5, T));
    const flick = 0.86 + 0.14 * Math.sin(T * 9.7) * Math.sin(T * 5.3 + 1.0);
    pushL(FR.lights, [320, 160, 2080], [1.2 * ag * flick, 0.74 * ag * flick, 0.40 * ag * flick], 1900, 0.95 * ag);
  }

  // Shields (activation, full state, and fading afterglow opening the loop).
  for (const ship of EVENTS.fleet) {
    const st = shipShieldState(ship, T);
    if (st.opacity <= 0.002) continue;
    const pose = shipPose(ship, T);
    const isFlag = ship.type === 'flag';
    const meta = isFlag ? A.flagship : (ship.type === 'guard' ? A.guard : A.vanguard);
    const radii = meta.shieldRadii;
    const off = isFlag ? [0, 8, 10] : (ship.type === 'guard' ? [0, 4, -4] : [0, 2, -6]);
    const model = m4Chain(m4T(pose.pos[0], pose.pos[1], pose.pos[2]), m4Ry(pose.yaw), m4Rx(pose.pitch), m4Rz(pose.roll), m4T(off[0], off[1], off[2]));
    FR.shields.push({
      model, radii,
      color: SHIELD_RGB, color2: SHIELD_RGB2,
      phase: loopPhase(T), act: st.act, opacity: st.opacity,
      seed: ship.index * 0.371 + 1.37,
    });
  }
  // Shield activation events cast cool light on surrounding hulls.
  if (T >= 62.0 && T < 71.5) {
    const flagSt = shipShieldState(flag, T);
    const waveZ = (1.32 - 2.64 * flagSt.act) * A.flagship.shieldRadii[2];
    const wp = m4TransformPoint(flagPose.matrix, [0, 10, waveZ]);
    const intensity = 0.25 + 1.15 * Math.sin(Math.min(1, flagSt.act) * Math.PI) + 0.55 * smoothstep(69.0, 71.0, T) * (1 - smoothstep(69.0, 71.5, T));
    pushL(FR.lights, wp, [0.32 * intensity, 1.25 * intensity, 1.6 * intensity], 1250, 2.2 * intensity);
    // Two near guards contribute travelling shield light.
    for (const gi of [0, 7]) {
      const sh = EVENTS.fleet.filter((s) => s.type === 'guard')[gi];
      const st = shipShieldState(sh, T);
      if (st.act > 0.01 && st.act < 0.999) {
        const shp = shipPose(sh, T);
        const wz = (1.32 - 2.64 * st.act) * A.guard.shieldRadii[2];
        const gp = m4TransformPoint(shp.matrix, [0, 6, wz]);
        pushL(FR.lights, gp, [0.25, 1.0, 1.35], 440, 1.2);
      }
    }
  }
  if (T < 4.5) {
    // Thin afterglow of the previous loop's fleet shield, fading naturally.
    const res = 1 - smoothstep(0.0, 2.9, T);
    pushL(FR.lights, [0, 30, 40], [0.35 * res, 1.1 * res, 1.45 * res], 1600, 1.7 * res + 0.05);
  }
  if (T >= 68.0) {
    // As the shields settle in and the fleet accelerates, their combined glow becomes
    // a broad cyan fill light. It reaches exactly the same strength at T=78 as the
    // fading afterglow has at T=0, keeping the loop seam free of lighting pops.
    const up = smoothstep(68.0, 76.0, T);
    pushL(FR.lights, [0, 30, 40], [0.35 * up, 1.1 * up, 1.45 * up], 1600, 1.7 * up + 0.05);
  }
}

// ---------------------------------------------------------------------------
// Interior scenes
// ---------------------------------------------------------------------------
function addInteriorMotes(T, fx, center, extents, colorA, colorB, count, seed = 1) {
  const lp = loopPhase(T);
  const r = new RNG(seed * 991 + 7);
  for (let i = 0; i < count; i++) {
    const ph = r.next() * TAU;
    const k1 = 1 + (i % 2), k2 = 2 + (i % 3), k3 = 1 + ((i + 1) % 2);
    const rx = r.range(0.3, 1.0), ry = r.range(0.25, 0.9), rz = r.range(0.3, 1.0);
    const x = center[0] + Math.sin(lp * k1 + ph) * extents[0] * rx;
    const y = center[1] + Math.sin(lp * k2 + ph * 1.7 + 0.8) * extents[1] * ry;
    const z = center[2] + Math.cos(lp * k3 + ph * 0.8) * extents[2] * rz;
    // Never let a drifting mote brush the lens: near-camera sprites would turn into
    // huge soft streaks and obscure the architecture.
    const dcam = Math.hypot(x - FR.camera.eye[0], y - FR.camera.eye[1], z - FR.camera.eye[2]);
    if (dcam < 11) continue;
    const size = 1.2 + 2.2 * r.next();
    const c = r.next() < 0.22 ? colorB : colorA;
    const a = 0.24 + 0.42 * r.next();
    sp([x, y, z], size, col(c, a), 1, 2.2);
    if (i % 5 === 0 && dcam > 55) {
      const back = [x - Math.cos(lp * k3 + ph * 0.8) * 9, y - Math.sin(lp * k2 + ph * 1.7 + 0.8) * 9, z + Math.sin(lp * k3 + ph * 0.8) * 9];
      rib(back, [x, y, z], 1.6, 1.4, col(c, a * 0.25), col(c, a * 0.75), 0, 1.3);
    }
  }
}

// ---- Bridge -----------------------------------------------------------------
function bridgeEnvAtT(T) {
  return envWithPhase(ENV.bridge(), T, 0.85);
}

function addBridgeLights(T, lights) {
  const U = loopPhase(T);
  const fl = (f, ph = 0) => 0.88 + 0.12 * Math.sin(U * f + ph);
  pushL(lights, [0, -1.5, 4], [0.28 * 1.8, 1.25 * 1.8, 1.65 * 1.8], 46, 1.65 * fl(6));
  pushL(lights, [0, -16, 4], [0.18, 0.8, 1.1], 32, 1.2);
  pushL(lights, [-45, -11, 10], [1.5, 0.8, 0.32], 40, 1.7 * fl(4, 1.0));
  pushL(lights, [45, -11, 10], [0.28, 1.2, 1.6], 40, 1.85 * fl(5, 2.0));
  pushL(lights, [-59, 2, -20], [1.15, 0.62, 0.26], 38, 1.2 * fl(7, 0.4));
  pushL(lights, [59, 2, -20], [0.22, 1.0, 1.35], 38, 1.35 * fl(6, 0.9));
  pushL(lights, [0, 7, 56], [0.65, 0.85, 1.08], 80, 1.45);
  pushL(lights, [0, 8, -55], [0.2, 0.85, 1.15], 54, 1.7 * fl(5, 0.3));
  pushL(lights, [-38, -18, 50], [1.2, 0.68, 0.3], 32, 0.9);
  pushL(lights, [38, -18, 50], [0.26, 1.05, 1.35], 32, 0.9);
  pushL(lights, [0, 18, -8], [0.2, 0.78, 1.02], 44, 1.25 * fl(4, 1.5));
  pushL(lights, [0, -21, -40], [1.1, 0.6, 0.28], 34, 0.7);
  // Practical ceiling light that lifts the overhead coffers out of black.
  pushL(lights, [0, 19, 32], [0.42, 0.74, 0.98], 86, 2.35 * fl(5, 2.4));
  pushL(lights, [-38, 20, 12], [1.0, 0.68, 0.36], 55, 1.1 * fl(4, 0.9));
  pushL(lights, [38, 20, 12], [0.3, 0.82, 1.05], 55, 1.15 * fl(4, 1.9));
}

function addBridgeFX(T, fx, dyn, lights, distant) {
  const lp = loopPhase(T);
  const center = [0, 1.0, 4];
  // Hologram projection fan.
  const emitY = -8.9;
  const topY = -4.2;
  const rng = new RNG(5151);
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 === 0 ? -1 : 1, sz = i < 2 ? -1 : 1;
    const a = [sx * 5.0, emitY, 4 + sz * 5.0];
    const b = [sx * 12.0, topY, 4 + sz * 9.0];
    rib(a, b, 2.0, 4.6, col([0.35, 1.35, 1.75], 0.04), col([0.35, 1.45, 1.85], 0.14), 0, 1.7);
  }
  // Elliptical hologram rings.
  for (let r = 0; r < 3; r++) {
    const yy = -4.3 + r * 2.35;
    const rx = 11.8 - r * 0.8, rz = 8.8 - r * 0.4;
    const segs = 32;
    let prev = null;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU + lp * (r % 2 === 0 ? 1 : -1) * 0.3;
      const p = [Math.cos(a) * rx, yy + 0.22 * Math.sin(a * 3 + lp * 2 + r), 4 + Math.sin(a) * rz];
      const alpha = (s % 5 === 0 || s === segs) ? 0.0 : 0.27;
      if (prev) rib(prev, p, 1.9, 1.9, col(r === 1 ? [2.2, 1.45, 0.72] : [0.42, 1.6, 2.05], alpha * 0.75), col(r === 1 ? [2.2, 1.45, 0.72] : [0.42, 1.6, 2.05], alpha * 0.75), 0, 1.2);
      prev = p;
    }
  }
  // Hologram fleet markers made of tiny voxel cuboids.
  const markers = [];
  const flagM = [Math.sin(lp * 2) * 0.9, 0.75 + 0.4 * Math.sin(lp * 3 + 0.4), 4 + Math.sin(lp + 0.3) * 1.4];
  markers.push({ p: flagM, s: 1.1, c: PAL.cyanSoft, big: true });
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + lp * 0.7 + 0.3;
    const rr = 8.4 + 2.8 * hash1(i * 3.1 + 1);
    let zz = 4 + Math.sin(a) * rr * 0.82;
    const xx = Math.cos(a) * rr * 1.05;
    let yy = -1.6 + 2.2 * Math.sin(lp * 2 + i * 1.23 + a * 0.4);
    if (i === 4) { // flagship escort pair
      zz += 1.8;
    }
    markers.push({ p: [xx, yy, zz], s: 0.62 + 0.16 * hash1(i * 7.7 + 2), c: i % 3 === 0 ? PAL.goldHi : (i % 3 === 1 ? PAL.cyan : PAL.cyanSoft), big: false });
  }
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    const p = m.p;
    const sz = m.s;
    // Layered voxel craft symbol with a bright bow and tiny sail-fins.
    dyn.add(center[0] + p[0], p[1], p[2], 1.7 * sz, 0.85 * sz, 5.4 * sz, m.c, 0.48, 0.08, 0.36);
    dyn.add(center[0] + p[0], p[1] + 0.1, p[2] + 2.6 * sz, 0.85 * sz, 0.6 * sz, 1.6 * sz, PAL.white, 0.62, 0.05, 0.34);
    if (m.big) {
      for (const s of [-1, 1]) {
        dyn.add(center[0] + p[0] + s * 1.6 * sz, p[1], p[2] - 0.7 * sz, 1.6 * sz, 0.55 * sz, 3.1 * sz, m.c, 0.44, 0.08, 0.36);
        dyn.add(center[0] + p[0] + s * 2.6 * sz, p[1] + 0.1, p[2] - 1.8 * sz, 0.9 * sz, 0.45 * sz, 1.7 * sz, PAL.goldHi, 0.58, 0.08, 0.36);
      }
    }
    // Trail ribbon in hologram cyan.
    const trailLen = (m.big ? 8.5 : 3.8) * sz;
    const tr = [center[0] + p[0], p[1] + 0.25, p[2] - 2.4 * sz - trailLen];
    rib([center[0] + p[0], p[1] + 0.15, p[2] - 2.1 * sz], tr, 0.75 * sz, 1.9 * sz, col(m.big ? [0.45, 1.55, 1.95] : [0.28, 1.15, 1.55], 0.46), col([0.25, 0.9, 1.3], 0.0), 0, 1.5);
    sp([center[0] + p[0], p[1] + 0.1, p[2]], (m.big ? 3.6 : 2.1), col([0.35, 1.45, 1.9], 0.24), 1, 2.1);
    sp([center[0] + p[0], p[1] + 0.2, p[2] + 1.9 * sz], 1.4 + (m.big ? 1.2 : 0), col([2.4, 2.7, 2.65], 0.9), 4, 1.3);
  }
  // Flag-link data ribbons to nearby markers.
  for (const idx of [1, 2, 5, 7, 9]) {
    const p = markers[idx].p;
    rib([center[0] + flagM[0], flagM[1] + 0.4, flagM[2]], [center[0] + p[0], p[1] + 0.4, p[2]], 1.0, 0.7, col([2.0, 1.5, 0.8], 0.0), col([2.0, 1.5, 0.8], 0.22), 0, 1.2);
  }
  // Beam of light rising through the hub.
  rib([center[0], -8.8, 4], [center[0], -4.4, 4], 3.0, 5.2, col([0.5, 1.75, 2.2], 0.08), col([0.5, 1.75, 2.2], 0.025), 0, 1.6);
  sp([0, -5.6, 4], 12, col([0.35, 1.5, 1.95], 0.2), 1, 2.2);
  sp([0, -9.0, 4], 5.6, col([2.2, 2.6, 2.6], 0.75), 4, 1.4);

  addInteriorMotes(T, fx, [0, 2, 0], [55, 25, 55], [0.35, 1.35, 1.75], [2.0, 1.25, 0.62], 50, 3);

  // Distant fleet seen through the panoramic window (plus its engine glow).
  for (const bf of distant.items) {
    const meta = bf.meshKey === 'flag' ? A.flagship : (bf.meshKey === 'guard' ? A.guard : A.vanguard);
    const model = m4Chain(m4T(bf.pos[0], bf.pos[1], bf.pos[2]), m4Ry(bf.yaw), m4Rx(bf.pitch));
    bf.model = model;
  }
}

function addBridgeDistantFX(T, fx) {
  const lp = loopPhase(T);
  for (const bf of BRIDGE_FLEET) {
    const meta = bf.key === 'flag' ? A.flagship : (bf.key === 'guard' ? A.guard : A.vanguard);
    const model = m4Chain(m4T(bf.pos[0], bf.pos[1], bf.pos[2]), m4Ry(bf.yaw), m4Rx(bf.pitch));
    const isFlag = bf.key === 'flag';
    for (let ni = 0; ni < meta.nozzles.length; ni++) {
      const nz = meta.nozzles[ni];
      const p = m4TransformPoint(model, nz.pos);
      const wRef = nz.w || (isFlag ? 60 : 24);
      const size = (isFlag ? 66 : 42) * (0.7 + 0.5 * clamp(wRef / (isFlag ? 110 : 40), 0.3, 1.2));
      sp(p, size * 1.7, col([1.6, 0.72, 0.3], 0.19), 1, 2.2);
      sp(p, size * 0.82, col([2.6, 1.65, 0.88], 0.58), 1, 1.7);
      sp(p, size * 0.3, col([3.3, 2.9, 2.25], 0.76), 4, 1.5);
      const len = isFlag ? 300 : 170;
      const fl = 0.82 + 0.18 * Math.sin(lp * (9 + ni * 2) + bf.yaw * 7 + ni);
      const a = [p[0], p[1], p[2]];
      const b = [p[0], p[1] - 4, p[2] - len * fl];
      rib(a, b, size * 0.52, size * 0.12, col([2.0, 1.05, 0.44], 0.34), col([1.35, 0.55, 0.24], 0.0), 0, 1.5);
      rib(a, [p[0], p[1], p[2] - len * 0.5 * fl], size * 0.22, size * 0.06, col([2.8, 1.9, 1.2], 0.62), col([1.8, 0.9, 0.4], 0.0), 0, 1.3);
    }
  }
}

function buildBridgeScene(T) {
  const env = bridgeEnvAtT(T);
  FR.env = env;
  const envDistant = envWithPhase(ENV.exteriorDistant(), T, 1.0);
  addOpaque(A.bridge.mesh, IDENTITY);
  addBridgeLights(T, FR.lights);
  const distant = { env: envDistant, items: BRIDGE_FLEET.map((bf) => {
    const meta = bf.key === 'flag' ? A.flagship : (bf.key === 'guard' ? A.guard : A.vanguard);
    return { ...bf, mesh: meta.mesh, meshKey: bf.key, model: null };
  }) };
  addBridgeFX(T, FR.fx, FR.dyn, FR.lights, distant);
  addBridgeDistantFX(T, FR.fx);
  FR.distant = distant;
}

// ---- Core atrium -----------------------------------------------------------
function addCoreLights(T, lights) {
  const lp = loopPhase(T);
  const coreYs = [-88, -44, 2, 48, 94];
  for (let i = 0; i < coreYs.length; i++) {
    const y = coreYs[i];
    const breath = 0.72 + 0.28 * Math.sin(lp * 6 - i * 1.1 + 0.5);
    const pos = [0, y + 3 * Math.sin(lp * 2 + i), 0];
    const isWarm = i === 1 || i === 3;
    pushL(lights, pos, isWarm ? [0.24 * 2.6, 1.15 * 2.6, 1.5 * 2.6] : [0.32 * 2.9, 1.32 * 2.9, 1.72 * 2.9], 128, 2.5 * breath);
  }
  const fl = (f, ph = 0) => 0.85 + 0.15 * Math.sin(lp * f + ph);
  pushL(lights, [-78, -38, -20], [1.35, 0.74, 0.3], 58, 1.0 * fl(5, 0.2));
  pushL(lights, [78, 6, -26], [0.25, 1.05, 1.35], 58, 1.0 * fl(4, 1.2));
  pushL(lights, [-72, 50, -12], [1.15, 0.62, 0.26], 55, 0.82 * fl(6, 0.6));
  pushL(lights, [74, 92, -20], [0.22, 0.95, 1.25], 55, 0.85 * fl(5, 2.0));
  pushL(lights, [18, 15, 96], [0.5, 0.7, 0.95], 110, 0.85);
  pushL(lights, [0, 35, -84], [0.22, 0.85, 1.15], 90, 0.85);
}

function addCoreEffects(T, camera) {
  const lp = loopPhase(T);
  // Animated cage rings.
  for (let i = 0; i < A.rings.length; i++) {
    const r = A.rings[i];
    const ang = lp * r.speed + r.phase;
    const y = r.y + 2.5 * Math.sin(lp * 3 + i * 1.7);
    const model = m4Chain(m4T(0, y, 0), m4Ry(ang), m4Rx(r.tilt), m4Rz(0.12 * Math.sin(lp * 2 + i)));
    addOpaque(r.mesh, model);
    // Glow marks riding the rings.
    for (let k = 0; k < 4; k++) {
      const a = ang + k * TAU / 4 + 0.3;
      const rad = i === 0 ? 50 : (i === 1 ? 61 : 70);
      const p = m4TransformPoint(model, [Math.cos(a) * rad, 2.7, Math.sin(a) * rad]);
      sp(p, 22, col(i === 1 ? [2.3, 1.45, 0.7] : [0.55, 1.7, 2.15], 0.34), 1, 2.1);
      sp(p, 5.5, col([2.4, 2.8, 2.9], 0.85), 5, 1.3);
    }
  }
  // Rising luminous voxel energy blocks in the cage grooves.
  for (let i = 0; i < 12; i++) {
    const cycles = i % 2 ? 2 : 3;
    const frac = (((i / 12) + cycles * T / DURATION) % 1 + 1) % 1;
    const y = -109 + 224 * frac;
    const ang = i * 0.93 + T * 0.35 * (i % 2 ? 1 : -1);
    const rad = 20 + (i % 3) * 2.8;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    const sz = 3.6 + (i % 3) * 1.2;
    const cc = i % 4 === 0 ? PAL.amberHi : (i % 4 === 1 ? PAL.cyan : (i % 4 === 2 ? PAL.white : PAL.cyanSoft));
    FR.dyn.add(x, y, z, sz, sz * 1.35, sz, cc, 0.95, 0.04, 0.36);
    sp([x, y, z], 16 + 7 * Math.sin(lp * 4 + i), col(i % 4 === 0 ? [2.6, 1.6, 0.85] : [0.65, 1.9, 2.35], 0.36), 1, 2.1);
  }
  // Core volumetric glow placed toward the camera so it stays in front of the core shell.
  for (const y of [-86, -44, -4, 38, 80]) {
    const c = [0, y, 0];
    const dir = V.norm(V.sub(camera.eye, c));
    const p = [c[0] + dir[0] * 19, c[1] + dir[1] * 19, c[2] + dir[2] * 19];
    const breath = 0.78 + 0.22 * Math.sin(lp * 6 + y * 0.035 + 0.7);
    sp(p, (68 + 16 * Math.sin(y * 0.09 + lp * 5)) * breath, col([0.32, 1.28, 1.72], 0.16), 1, 2.2);
    const p2 = [c[0] + dir[0] * 22, c[1] + dir[1] * 22, c[2] + dir[2] * 22];
    sp(p2, 16 * breath, col([1.45, 2.15, 2.45], 0.34), 1, 1.7);
    sp(p2, 6.2, col([2.8, 3.1, 3.05], 0.56), 4, 1.4);
  }
  // Spiralling energy motes around the core.
  const rng = new RNG(31337);
  for (let i = 0; i < 54; i++) {
    const ph = rng.next() * TAU;
    const cycles = 2 + (i % 3);
    const frac = (((i / 54) + cycles * T / DURATION) % 1 + 1) % 1;
    const y = -112 + 226 * frac;
    const revs = (i % 2 ? 1 : -1) * (1 + (i % 3));
    const ang = ph + lp * revs;
    const rr = 24 + 28 * ((i * 0.379) % 1) + 4 * Math.sin(lp * 3 + i);
    const x = Math.cos(ang) * rr, z = Math.sin(ang) * rr;
    const c = i % 5 === 0 ? [2.5, 1.55, 0.78] : (i % 3 === 0 ? [2.2, 2.6, 2.75] : [0.55, 1.75, 2.2]);
    const sz = 2.2 + 4.0 * ((i * 0.713) % 1);
    sp([x, y, z], sz * 2.3, col(c, 0.42), 1, 2.1);
    sp([x, y, z], sz * 0.8, col(c, 0.88), 5, 1.3);
    // Short orbit-aligned tail.
    const ang2 = ang - revs * 0.08;
    rib([Math.cos(ang2) * rr, y - 5, Math.sin(ang2) * rr], [x, y, z], sz * 0.75, sz * 0.2, col(c, 0.0), col(c, 0.65), 0, 1.3);
  }
  // Energy arcs from the core to the surrounding platforms, with moving pulses.
  const arcs = [
    [[-27, -90, 0], [-104, -88, 0]], [[-27, -45, 0], [-104, -43, 0]],
    [[-27, 0, 0], [-104, 2, 0]], [[-27, 45, 0], [-104, 47, 0]],
    [[27, -45, 0], [104, -43, 0]], [[27, 0, 0], [104, 2, 0]],
    [[27, 45, 0], [104, 47, 0]], [[0, 90, -27], [0, 95, -104]],
    [[0, -90, -27], [0, -88, -104]], [[0, 45, -27], [0, 47, -104]],
  ];
  for (let i = 0; i < arcs.length; i++) {
    const [a, b] = arcs[i];
    const fl = 0.55 + 0.45 * Math.sin(lp * 5 + i * 1.3);
    rib(a, b, 4.2, 2.2, col([0.45, 1.55, 1.95], 0.20 * fl), col([1.8, 1.25, 0.62], 0.22 * fl), 0, 1.6);
    for (let k = 0; k < 2; k++) {
      const f = (((T / DURATION) * 5 + i * 0.37 + k * 0.5) % 1 + 1) % 1;
      const f2 = Math.min(1, f + 0.12);
      const pa = V.lerp(a, b, f), pb = V.lerp(a, b, f2);
      rib(pa, pb, 5.0, 2.4, col([2.4, 1.5, 0.78], 0.55), col([2.4, 1.5, 0.78], 0.0), 0, 1.4);
      sp(pa, 13, col([2.4, 2.2, 1.6], 0.6), 1, 2.0);
    }
  }
  addInteriorMotes(T, FR.fx, [0, 0, 24], [86, 105, 78], [0.32, 1.25, 1.7], [2.1, 1.25, 0.62], 60, 11);
}

function buildCoreScene(T) {
  FR.env = envWithPhase(ENV.core(), T, 0.8);
  addOpaque(A.core.mesh, IDENTITY);
  addCoreLights(T, FR.lights);
  addCoreEffects(T, FR.camera);
}

// ---- Hangar ----------------------------------------------------------------
function sampleHangarReturn(T) {
  const keys = [
    { t: 31.8, v: [56, 10, 302] },
    { t: 32.8, v: [44, 6, 235] },
    { t: 34.0, v: [36, 0, 160] },
    { t: 35.2, v: [35, -5, 125] },
    { t: 36.2, v: [38.5, -10, 106] },
    { t: 36.9, v: [36.8, -12.4, 97] },
    { t: 37.8, v: [36.8, -12.4, 96] },
  ];
  const pos = [0, 1, 2].map((i) => sampleCatmull(keys.map((k) => ({ t: k.t, v: k.v[i] })), T));
  return pos;
}
function sampleHangarLaunch(T) {
  // Pull out of the empty left rear berth, then accelerate down the aisle and out.
  const t0 = 31.2, t1 = 32.5;
  if (T <= t0) return { pos: [-36.8, -12.2, -84], yaw: 0, pitch: 0, mode: 'park' };
  if (T < t1) {
    const u = smoothstep(t0, t1, T);
    return {
      pos: [lerp(-36.8, -17.5, u), lerp(-12.2, 0.6, u), lerp(-84, -58, u)],
      yaw: 0, pitch: 0, mode: 'pull',
    };
  }
  const dt = T - t1;
  const z = -58 + 55 * dt + 32 * dt * dt;
  return { pos: [-17.5, 0.6 + 0.2 * Math.sin(dt * 2.0), z], yaw: 0, pitch: 0, mode: 'fly' };
}

function shuttleModelAt(pos, yaw, pitch = 0, roll = 0) {
  return m4Chain(m4T(pos[0], pos[1], pos[2]), m4Ry(yaw), m4Rx(pitch), m4Rz(roll));
}

function addShuttleEngineFX(T, model, scale, fx, alpha = 1) {
  const lp = loopPhase(T);
  for (let ni = 0; ni < 2; ni++) {
    const nz = A.shuttle.nozzles[ni];
    const p = m4TransformPoint(model, nz.pos);
    const dir = V.norm(m4TransformDir(model, [0, 0, -1]));
    const w = 5.4 * scale;
    const L = 20 * scale;
    sp(p, w * 3.4, col([2.1, 0.96, 0.42], 0.42 * alpha), 1, 2.2);
    sp(p, w * 1.15, col([3.0, 2.4, 1.7], 0.85 * alpha), 4, 1.4);
    const tail = [p[0] + dir[0] * L, p[1] + dir[1] * L, p[2] + dir[2] * L];
    const tail2 = [p[0] + dir[0] * L * 1.9, p[1] + dir[1] * L * 1.9, p[2] + dir[2] * L * 1.9];
    rib(p, tail, w * 1.5, w * 0.55, col([2.35, 1.18, 0.5], 0.62 * alpha), col([1.7, 0.65, 0.24], 0.26 * alpha), 0, 1.5);
    rib(tail, tail2, w * 0.55, w * 0.12, col([1.7, 0.65, 0.24], 0.26 * alpha), col([1.2, 0.38, 0.12], 0.0), 0, 1.5);
  }
}

function addHangarLights(T, lights) {
  const lp = loopPhase(T);
  const fl = (f, ph = 0) => 0.86 + 0.14 * Math.sin(lp * f + ph);
  pushL(lights, [0, 8, 200], [0.55, 0.8, 1.02], 95, 1.2);
  pushL(lights, [0, 13, 134], [0.26, 1.02, 1.34], 75, 1.45 * fl(5));
  pushL(lights, [-30, 14, 72], [1.25, 0.72, 0.32], 58, 1.0 * fl(4, 0.4));
  pushL(lights, [30, 14, 72], [0.24, 1.0, 1.32], 58, 1.0 * fl(4, 1.1));
  pushL(lights, [0, 12, 6], [0.28, 1.05, 1.36], 72, 1.35 * fl(6, 0.2));
  pushL(lights, [-28, 12, -64], [1.25, 0.72, 0.32], 56, 0.95 * fl(5, 1.3));
  pushL(lights, [28, 12, -64], [0.24, 1.0, 1.32], 56, 0.95 * fl(5, 0.7));
  pushL(lights, [0, 9, -132], [0.26, 1.05, 1.38], 72, 1.4 * fl(4, 1.8));
  pushL(lights, [0, 2, -174], [0.76, 1.25, 1.55], 58, 1.55);
  pushL(lights, [0, -1, -186], [0.55, 1.05, 1.35], 50, 1.05);
  pushL(lights, [-45, -9, 158], [1.2, 0.7, 0.3], 30, 0.7);
  pushL(lights, [45, -9, 38], [1.2, 0.7, 0.3], 30, 0.7);
  // Berth and shuttle dock fill lights keep the parked craft readable.
  pushL(lights, [-38, -5, 38], [0.36, 1.05, 1.4], 58, 1.75 * fl(4, 0.7));
  pushL(lights, [38, -5, 38], [1.28, 0.86, 0.44], 58, 1.75 * fl(4, 1.7));
  pushL(lights, [-38, -5, -24], [1.24, 0.8, 0.4], 58, 1.55 * fl(5, 1.2));
  pushL(lights, [38, -5, -24], [0.36, 1.05, 1.4], 58, 1.55 * fl(5, 2.2));
  pushL(lights, [-38, -5, -84], [0.36, 1.05, 1.4], 55, 1.25);
  pushL(lights, [38, -5, -84], [1.24, 0.8, 0.4], 55, 1.25);
}

function addHangarFX(T, fx, dyn, lights) {
  const lp = loopPhase(T);
  const H = A.hangar;
  // Empty bays: launch bay (left, z=-82), return bay (right, z=98).
  const emptyLeft = 3; // bayZ index 3 = -82
  const emptyRight = 1; // bayZ index 1 = 98
  // Parked shuttles in the other berths.
  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const s = sIdx === 0 ? -1 : 1;
    for (let bi = 0; bi < H.bayZ.length; bi++) {
      if (sIdx === 0 && bi === emptyLeft) continue;
      if (sIdx === 1 && bi === emptyRight) continue;
      const z = H.bayZ[bi];
      const model = shuttleModelAt([s * 36.8, -12.3, z - 2.0], -s * 0.28, 0, 0);
      addOpaque(A.shuttle.mesh, model);
      // Soft dock glow and a barely pulsing idle beacon.
      const ep = m4TransformPoint(model, [0, -0.5, -17.5]);
      sp(ep, 13, col([1.7, 0.85, 0.36], 0.32 + 0.08 * Math.sin(lp * 3 + bi + s)), 1, 2.1);
      sp(ep, 4.2, col([2.8, 2.2, 1.5], 0.72), 4, 1.4);
      const dock = [s * 49.0, 5.0, z + 25.2];
      sp(dock, 6.5, col([2.4, 1.25, 0.55], 0.55), 4, 1.35);
    }
  }
  // Launching shuttle: pull out of berth, accelerate down the aisle, exit the mouth.
  const L = sampleHangarLaunch(T);
  let lYaw = L.yaw, lPitch = 0;
  if (L.mode === 'pull') {
    lYaw = 0;
  } else if (L.mode === 'fly') {
    lYaw = 0;
    lPitch = 0.03 * Math.sin((T - 32.5) * 1.8) + 0.012;
  }
  const lRoll = L.mode === 'pull' ? -0.22 : (L.mode === 'fly' ? 0.05 * Math.sin((T - 32.5) * 1.5) + 0.04 : 0);
  const lModel = shuttleModelAt(L.pos, lYaw, lPitch, lRoll);
  addOpaque(A.shuttle.mesh, lModel);
  addShuttleEngineFX(T, lModel, 1.0, fx, 1.0);
  // Launch bay clamps / floor streak under it.
  if (T > 31.15 && T < 35.2) {
    const t = T - 31.15;
    const g = clamp(1 - t / 4.2, 0, 1);
    sp([L.pos[0], -20.5, L.pos[2] - 6], 24 + 12 * Math.sin(T * 12), col([0.45, 1.5, 1.9], 0.26 * g), 1, 2.1);
  }
  // Returning shuttle: descends from outside into the right forward berth.
  const rPos = sampleHangarReturn(T);
  const d = 0.06;
  const rAhead = sampleHangarReturn(Math.min(37.8, T + d));
  const rBehind = sampleHangarReturn(Math.max(31.8, T - d));
  const rv = V.sub(rAhead, rBehind);
  const rSpeed = V.len(rv);
  let rYaw = 0, rPitch = 0, rRoll = 0;
  if (T < 36.55 && rSpeed > 0.5) {
    rYaw = Math.atan2(rv[0], rv[2]);
    rPitch = -Math.asin(clamp(rv[1] / rSpeed, -0.7, 0.7));
    rRoll = clamp(-rv[0] * 0.02, -0.35, 0.35);
    const dockBlend = smoothstep(35.6, 36.6, T);
    rYaw = lerp(rYaw, 0, dockBlend);
    rPitch *= 1 - dockBlend;
    rRoll *= 1 - dockBlend;
  }
  const rModel = shuttleModelAt(rPos, rYaw, rPitch, rRoll);
  addOpaque(A.shuttle.mesh, rModel);
  addShuttleEngineFX(T, rModel, 1.0, fx, 1.0);
  if (T > 32.4 && T < 36.8) {
    const lgt = [rPos[0], rPos[1] - 2, rPos[2]];
    pushL(lights, lgt, [1.05, 0.55, 0.25], 28, 0.7);
  }
  // Deep portal bloom and layered light shafts.
  const portal = [0, 0.5, -182.8];
  sp(portal, 104 + 9 * Math.sin(T * 2.2), col([0.42, 1.45, 1.85], 0.10 + 0.025 * Math.sin(T * 3.1)), 1, 2.2);
  sp(portal, 60, col([0.72, 1.95, 2.3], 0.12), 1, 1.9);
  sp(portal, 38, col([1.9, 2.5, 2.7], 0.18), 4, 1.5);
  sp(portal, 16, col([3.2, 3.3, 3.15], 0.34), 1, 1.3);
  for (let i = 0; i < 3; i++) {
    const cyc = ((T * (1.1 + i * 0.27) + i * 0.31) % 1 + 1) % 1;
    sp(portal, 56 + 72 * cyc, col([0.6, 1.8, 2.2], 0.12 * (1 - cyc)), 2, 1.0);
  }
  // Guide pulses crawling along the floor lanes toward the deep hatch.
  for (let i = 0; i < 14; i++) {
    const z = 192 - ((((T - 31.8) * 26 + i * 31.0) % 392) + 392) % 392;
    if (z < -176) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const p = [side * 7.2, -22.6, z];
    sp(p, 12 + 8 * Math.sin(lp * 6 + i), col(side > 0 ? [0.45, 1.55, 1.95] : [2.1, 1.25, 0.6], 0.55), 1, 2.1);
    sp(p, 2.8, col([2.6, 2.7, 2.4], 0.75), 5, 1.3);
  }
  addInteriorMotes(T, fx, [0, 2, 0], [42, 23, 185], [0.34, 1.2, 1.62], [2.0, 1.2, 0.62], 56, 23);
  // Entrance mouth spill / atmospheric haze.
  sp([0, 4, 202], 130, col([0.45, 1.25, 1.7], 0.10), 1, 2.2);
}

function buildHangarScene(T) {
  FR.env = envWithPhase(ENV.hangar(), T, 0.78);
  addOpaque(A.hangar.mesh, IDENTITY);
  addHangarLights(T, FR.lights);
  addHangarFX(T, FR.fx, FR.dyn, FR.lights);
}

// ---- Energy loading corridor ------------------------------------------------
function addCorridorLights(T, lights) {
  const lp = loopPhase(T);
  const fl = (f, ph = 0) => 0.84 + 0.16 * Math.sin(lp * f + ph);
  const portalZ = [140, 48, -44, -136];
  for (let i = 0; i < portalZ.length; i++) {
    const z = portalZ[i];
    const cy = i % 2 === 0;
    pushL(lights, [0, 18, z], cy ? [0.24, 1.05, 1.42] : [1.32, 0.74, 0.32], 72, 1.15 * fl(5, i * 1.1));
  }
  pushL(lights, [-34, -4, 117], [0.24, 1.05, 1.4], 46, 0.72 * fl(5, 0.4));
  pushL(lights, [34, -4, 71], [1.28, 0.7, 0.3], 46, 0.72 * fl(5, 1.4));
  pushL(lights, [-34, -4, 25], [0.24, 1.05, 1.4], 46, 0.68 * fl(4, 0.8));
  pushL(lights, [34, -4, -21], [1.28, 0.7, 0.3], 46, 0.68 * fl(4, 2.1));
  pushL(lights, [-34, -4, -67], [0.24, 1.05, 1.4], 48, 0.68 * fl(5, 0.2));
  pushL(lights, [0, 4, -180], [0.7, 1.5, 1.85], 100, 1.9);
  pushL(lights, [0, 12, 168], [0.5, 0.72, 0.98], 100, 0.72);
  pushL(lights, [0, 12, 54], [0.42, 0.62, 0.86], 80, 0.46);
  pushL(lights, [0, 10, -78], [0.42, 0.66, 0.9], 82, 0.48);
}

function addCorridorFX(T, fx, dyn, lights) {
  const P = PAL;
  const lp = loopPhase(T);
  // Energy blocks advancing in batches along the twin floor rails.
  for (let rail = 0; rail < 2; rail++) {
    const x = rail === 0 ? -11.5 : 11.5;
    const batchZ = [0, 44, 88, 132, 206, 250, 294];
    for (let i = 0; i < 7; i++) {
      const z = 190 - ((((T * 34 + rail * 17 + batchZ[i]) % 406) + 406) % 406);
      if (z < -168) continue;
      const cy = rail === 0 ? P.cyan : P.amber;
      const flash = 0.82 + 0.18 * Math.sin(lp * 9 + i * 2.1 + rail);
      const sz = 8.2 + 2.4 * Math.sin(lp * 4 + i + rail);
      dyn.add(x, -18.4, z, sz, 4.6, sz * 1.25, mixC(cy, PAL.white, 0.22), 0.78, 0.05, 0.36);
      dyn.add(x, -18.4, z + 6.5, sz * 0.52, 2.2, sz * 0.62, cy, 0.76, 0.05, 0.36);
      sp([x, -18.4, z], 19 + 5 * flash, col(rail === 0 ? [0.45, 1.65, 2.05] : [2.4, 1.38, 0.65], 0.19), 1, 2.2);
      sp([x, -18.4, z], 4.6, col([3.2, 3.2, 2.8], 0.62), 4, 1.3);
      // Short streaming tail to imply forward travel toward the iris.
      rib([x, -18.4, z + 6], [x, -18.4, z + 26], 7.5, 1.6, col(rail === 0 ? [0.5, 1.6, 2.0] : [2.2, 1.25, 0.58], 0.18), col([1.0, 1.0, 1.0], 0.0), 0, 1.5);
    }
  }
  // Vertical charge pulses inside the pylon slots.
  const pylZ = [163, 117, 71, 25, -21, -67, -113, -156];
  for (let pi = 0; pi < pylZ.length; pi++) {
    const z = pylZ[pi];
    for (const s of [-1, 1]) {
      const accent = ((pi + (s > 0 ? 1 : 0)) % 2) ? PAL.amber : PAL.cyan;
      // Three moving cells per pylon slot.
      for (let k = 0; k < 3; k++) {
        const cyc = ((((T * 0.22 + pi * 0.13 + s * 0.21 + k / 3) % 1) + 1) % 1);
        const y = -23 + 42 * cyc;
        dyn.add(s * 29.8, y, z, 2.6, 5.6, 6.8, mixC(accent, PAL.white, 0.3), 0.95, 0.04, 0.36);
        sp([s * 29.4, y, z], 12, col(s > 0 && pi % 2 === 0 ? [2.3, 1.35, 0.62] : [0.5, 1.7, 2.1], 0.2), 1, 2.15);
      }
      // Static slot bloom.
      sp([s * 31.2, 1, z], 26, col(pi % 2 === 0 ? [0.4, 1.5, 1.9] : [2.0, 1.15, 0.52], 0.1), 1, 2.2);
    }
  }
  // Two pairs of abstract clamp jaws slowly closing and opening around the aisle.
  for (let ci = 0; ci < 2; ci++) {
    // Placed in front of the fly-through path so both pairs are seen working
    // as the camera passes under their ceiling rails.
    const z = ci === 0 ? 42 : -58;
    const y = ci === 0 ? 7.8 : 7.2;
    const close = 0.5 + 0.5 * Math.sin(lp * 4 + ci * 1.9 + 0.4);
    for (const s of [-1, 1]) {
      const baseX = s * (22.5 - 8.6 * close);
      const colA = ci === 0 ? PAL.steel : PAL.shell2;
      const accent = ci === 0 ? PAL.cyan : PAL.amber;
      dyn.add(baseX, y, z, 9.0, 5.2, 11.0, colA, 0, 0.46, 0.46);
      dyn.add(baseX + s * 6.2, y, z, 4.6, 3.8, 7.2, PAL.steelDark, 0, 0.5, 0.44);
      dyn.add(baseX + s * 9.4, y - 0.8, z, 2.8, 2.8, 4.2, PAL.goldDark, 0, 0.64, 0.38);
      dyn.add(baseX + s * 11.4, y - 1.2, z, 1.7, 1.8, 2.4, accent, 0.9, 0.04, 0.36);
      sp([baseX + s * 11.8, y - 1.2, z], 9.5, col(ci === 0 ? [0.45, 1.65, 2.05] : [2.3, 1.35, 0.62], 0.26), 1, 2.1);
    }
    // Rail from the ceiling that these clamp jaws hang from.
    dyn.add(0, 23.2, z, 38, 1.6, 5.2, PAL.steelDark, 0, 0.5, 0.42);
    dyn.add(0, 21.2, z, 7.0, 4.0, 6.0, PAL.deep, 0, 0.54, 0.42);
    dyn.add(0, 16.8, z, 3.2, 9.0, 4.2, PAL.steel, 0, 0.48, 0.44);
  }
  // End iris glow placed in front of the aperture geometry.
  const iris = [0, 0, -183.6];
  sp(iris, 112, col([0.38, 1.35, 1.78], 0.085 + 0.015 * Math.sin(T * 2.4)), 1, 2.2);
  sp(iris, 70, col([0.55, 1.7, 2.05], 0.10), 1, 1.9);
  sp(iris, 43, col([1.7, 2.3, 2.5], 0.125), 1, 1.65);
  sp(iris, 24, col([2.4, 2.7, 2.65], 0.18), 4, 1.5);
  sp(iris, 11, col([3.0, 3.1, 3.0], 0.25), 1, 1.3);
  for (let r = 0; r < 4; r++) {
    const cyc = ((T * (0.8 + r * 0.2) + r * 0.27) % 1 + 1) % 1;
    sp([0, 0, -181.5], 62 + 108 * cyc, col(r % 2 === 0 ? [0.45, 1.6, 2.05] : [2.2, 1.35, 0.65], 0.12 * (1 - cyc)), 2, 1.0);
  }
  // Slow energy pulses traveling along the central channel.
  for (let i = 0; i < 9; i++) {
    const cyc = ((((T * 0.23 + i / 9) % 1) + 1) % 1);
    const z = 178 - 350 * cyc;
    const x = Math.sin(i * 2.3) * 4.5;
    const p = [x, -20.2, z];
    sp(p, 16, col(i % 2 === 0 ? [0.45, 1.65, 2.05] : [2.3, 1.35, 0.62], 0.23), 1, 2.15);
    sp(p, 4.8, col([3.0, 3.1, 2.8], 0.62), 5, 1.3);
    rib([x, -20.2, z + 9], [x, -20.2, z + 34], 7.0, 1.4, col([0.55, 1.65, 2.0], 0.14), col([0.5, 1.2, 1.5], 0.0), 0, 1.5);
  }
  // Luminous coolant pulses running along the upper and lower wall conduits.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const cyc = ((((T * 0.19 + k / 3 + (s > 0 ? 0.17 : 0)) % 1) + 1) % 1);
      const z = 178 - 350 * cyc;
      const cc = s > 0 ? [0.45, 1.65, 2.05] : [2.3, 1.35, 0.62];
      rib([s * 44, 27.3, z + 34], [s * 44, 27.3, z], 5.2, 1.4, col(cc, 0.0), col(cc, 0.42), 0, 1.5);
      sp([s * 44, 27.3, z], 17, col(cc, 0.36), 1, 2.1);
      sp([s * 44, 27.3, z], 4.6, col([2.6, 2.7, 2.5], 0.58), 5, 1.3);
    }
    for (let k = 0; k < 2; k++) {
      const cyc = ((((T * 0.13 + k / 2 + (s > 0 ? 0.31 : 0)) % 1) + 1) % 1);
      const z = 170 - 330 * cyc;
      const cc = s > 0 ? [2.3, 1.35, 0.62] : [0.45, 1.65, 2.05];
      rib([s * 41, -29.2, z + 26], [s * 41, -29.2, z], 4.2, 1.2, col(cc, 0.0), col(cc, 0.33), 0, 1.5);
      sp([s * 41, -29.2, z], 11, col(cc, 0.28), 1, 2.1);
    }
  }
  addInteriorMotes(T, fx, [0, 0, 24], [46, 32, 156], [0.34, 1.2, 1.64], [2.05, 1.22, 0.62], 56, 37);
}

function buildCorridorScene(T) {
  FR.env = envWithPhase(ENV.corridor(), T, 0.8);
  addOpaque(A.corridor.mesh, IDENTITY);
  addCorridorLights(T, FR.lights);
  addCorridorFX(T, FR.fx, FR.dyn, FR.lights);
}

// ---------------------------------------------------------------------------
// Renderer entry
// ---------------------------------------------------------------------------
function renderAt(T) {
  T = ((T % DURATION) + DURATION) % DURATION;
  const cssW = Math.max(2, window.innerWidth || 1280);
  const cssH = Math.max(2, window.innerHeight || 720);
  const info = engine.resize(cssW, cssH);
  const aspect = info.W / info.H;
  const camSpec = cameraFor(T, aspect);
  const camera = makeCamera(camSpec.eye, camSpec.target, camSpec.fovDeg, aspect, camSpec.near, camSpec.far, 0);
  // Persistent frame batches, created once.
  if (!FR) {
    FR = { fx: new FXBatch(), dyn: new DynBatch(16000), lights: [], opaque: [], shields: [], distant: null, camera: null, env: null };
  }
  FR.fx.reset();
  FR.dyn.reset();
  FR.lights.length = 0;
  FR.opaque = [];
  FR.shields = [];
  FR.distant = null;
  FR.camera = camera;

  const shot = camSpec.shot;
  if (shot.scene === 'exterior') drawExterior(T, camera);
  else if (shot.scene === 'bridge') buildBridgeScene(T);
  else if (shot.scene === 'core') buildCoreScene(T);
  else if (shot.scene === 'hangar') buildHangarScene(T);
  else buildCorridorScene(T);

  const env = FR.env || envWithPhase(ENV.exterior(), T, 1);
  const lights = capLights(FR.lights);
  engine.beginScene(camera, env);
  engine.setLights(lights);
  if (FR.distant) {
    // Distant fleet is drawn first under exterior lighting; interior geometry then
    // occludes it everywhere except through the panoramic window.
    engine.setVoxelEnvironment(FR.distant.env, []);
    for (const it of FR.distant.items) engine.drawMesh(it.mesh, it.model);
    engine.setVoxelEnvironment(env, lights);
  }
  for (const it of FR.opaque) engine.drawMesh(it.mesh, it.model);
  if (FR.dyn.count) engine.drawDynamic(FR.dyn);
  if (FR.shields.length) engine.drawShields(FR.shields);
  if (FR.fx.vcount) engine.drawFX(FR.fx);

  let post;
  if (shot.scene === 'exterior') {
    const battle = T >= 43.8 && T < 62.0;
    post = { bloom: battle ? 0.52 : 0.60, exposure: battle ? 0.96 : 0.97, vignette: 0.35, grain: 0.013, phase: loopPhase(T) };
  } else if (shot.scene === 'bridge') {
    post = { bloom: 0.58, exposure: 0.97, vignette: 0.38, grain: 0.013, phase: loopPhase(T) };
  } else if (shot.scene === 'core') {
    post = { bloom: 0.52, exposure: 0.93, vignette: 0.38, grain: 0.013, phase: loopPhase(T) };
  } else if (shot.scene === 'hangar') {
    post = { bloom: 0.58, exposure: 0.97, vignette: 0.39, grain: 0.013, phase: loopPhase(T) };
  } else {
    post = { bloom: 0.50, exposure: 0.92, vignette: 0.39, grain: 0.013, phase: loopPhase(T) };
  }
  engine.finishScene(post);
}

// ---------------------------------------------------------------------------
// Playback loop and deterministic export interface
// ---------------------------------------------------------------------------
let exportMode = false;
let exportFps = 60;
let exportStartT = 0;
let exportFrames = 0;
let exportLastT = 0;
let playbackBase = performance.now() / 1000;
let needsResize = true;

function autoT() {
  return ((performance.now() / 1000 - playbackBase) % DURATION + DURATION) % DURATION;
}

function rafLoop() {
  if (!exportMode) {
    if (needsResize) { needsResize = false; }
    const T = autoT();
    renderAt(T);
  }
  requestAnimationFrame(rafLoop);
}

window.addEventListener('resize', () => { needsResize = true; });
document.addEventListener('visibilitychange', () => {
  // Avoid a giant time jump after tab inactivity in normal playback; export mode is unaffected.
  if (!exportMode && document.visibilityState === 'visible') {
    playbackBase = performance.now() / 1000;
  }
});
window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    if (runId !== 'tour') throw new Error('unknown run ' + runId);
    exportMode = true;
    exportFps = Math.max(1, Math.min(120, Number(opts.fps) || 60));
    exportStartT = 0;
    exportFrames = Math.round(DURATION * exportFps);
    exportLastT = 0;
    if (FR) FR.env = null;
    return { frames: exportFrames };
  },
  async frame(i) {
    if (!exportMode) throw new Error('videoExport.begin must be called before frame()');
    const idx = clamp(Math.floor(Number(i) || 0), 0, exportFrames - 1);
    const T = exportStartT + idx / exportFps;
    exportLastT = T;
    renderAt(T);
    engine.gl.finish();
  },
  end() {
    exportMode = false;
    // Resume normal playback from the global timeline position where export stopped,
    // wrapped into the loop, instead of jumping back to the beginning.
    const resumeT = ((exportLastT % DURATION) + DURATION) % DURATION;
    playbackBase = performance.now() / 1000 - resumeT;
  },
};

// Expose a small debug hook (no UI) for property checks from the dev console.
window.__fleetDebug = {
  duration: DURATION,
  shots: SHOTS,
  events: EVENTS,
  assets: A,
  engine,
  renderAt: (t) => { renderAt(t); engine.gl.finish(); },
  get frame() { return FR; },
  get scene() { return FR ? FR.env : null; },
};

// First frame then automatic playback.
renderAt(0);
playbackBase = performance.now() / 1000;
requestAnimationFrame(rafLoop);
