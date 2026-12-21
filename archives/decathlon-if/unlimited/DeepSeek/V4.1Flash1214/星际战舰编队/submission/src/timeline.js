// Global 78 second timeline: shots, cameras, fleet choreography, weapon events and
// deterministic event tables. Everything here is a pure function of time T in [0,78).
import {
  TAU, clamp, lerp, smoothstep, smootherstep, easeOutCubic, easeInOut, pulse, RNG, hash1,
  V, m4T, m4Rx, m4Ry, m4Rz, m4TRS, m4Chain, m4TransformPoint, m4TransformDir, sampleCatmull,
  bezier3, bezier3Deriv, yawPitchForDir, C,
} from './math.js';
import { ASTEROID_DEFS, FLEET_LAYOUT, PAL } from './models.js';

export const DURATION = 78.0;

// ---------------------------------------------------------------------------
// Shots
// ---------------------------------------------------------------------------
export const SHOTS = [
  { id: 'reveal', start: 0.0, end: 17.8, scene: 'exterior' },
  { id: 'bridge', start: 17.8, end: 24.2, scene: 'bridge' },
  { id: 'core', start: 24.2, end: 31.8, scene: 'core' },
  { id: 'hangar', start: 31.8, end: 37.8, scene: 'hangar' },
  { id: 'corridor', start: 37.8, end: 43.8, scene: 'corridor' },
  { id: 'battleA', start: 43.8, end: 49.2, scene: 'exterior' },
  { id: 'battleB', start: 49.2, end: 56.0, scene: 'exterior' },
  { id: 'battleC', start: 56.0, end: 62.0, scene: 'exterior' },
  { id: 'shields', start: 62.0, end: 70.0, scene: 'exterior' },
  { id: 'accel', start: 70.0, end: 78.0, scene: 'exterior' },
];

export function getShot(T) {
  const t = ((T % DURATION) + DURATION) % DURATION;
  for (const s of SHOTS) if (t >= s.start && t < s.end) return s;
  return SHOTS[SHOTS.length - 1];
}

export function loopPhase(T) {
  return ((T % DURATION) / DURATION) * TAU;
}
export function loopU(T) {
  return ((T % DURATION) + DURATION) % DURATION / DURATION;
}

// ---------------------------------------------------------------------------
// Camera keys (time is local to the shot)
// ---------------------------------------------------------------------------
const CAM = {
  reveal: [
    { t: 0.0, p: [-700, 210, 1220], q: [20, 12, 40], f: 46 },
    { t: 1.0, p: [-722, 207, 1282], q: [20, 12, 58], f: 46.5 },
    { t: 2.6, p: [-760, 190, 1120], q: [0, 12, 70], f: 48 },
    { t: 4.8, p: [-640, 130, 850], q: [-30, 12, 120], f: 50 },
    { t: 7.4, p: [-455, 86, 540], q: [-70, 12, 150], f: 50 },
    { t: 9.4, p: [-390, 68, 270], q: [-85, 8, 140], f: 52 },
    { t: 11.4, p: [-300, 40, -15], q: [-105, 6, -75], f: 54 },
    { t: 14.0, p: [-385, 112, -380], q: [-60, 8, -40], f: 52 },
    { t: 17.8, p: [-700, 300, -950], q: [40, 0, 260], f: 46 },
  ],
  bridge: [
    { t: 0.0, p: [-38, 9, -46], q: [4, 2, 160], f: 62 },
    { t: 1.8, p: [-28, 7, -22], q: [2, 2, 220], f: 62 },
    { t: 3.7, p: [-27, 6, 12], q: [3, 3, 260], f: 61 },
    { t: 5.2, p: [-24, 10, 19], q: [2, 4, 250], f: 61 },
    { t: 6.4, p: [-16, 11, 26], q: [3, 2, 250], f: 59 },
  ],
  core: [
    { t: 0.0, p: [44, -70, 114], q: [0, -4, 0], f: 66 },
    { t: 2.0, p: [29, -30, 100], q: [0, 10, 0], f: 68 },
    { t: 4.4, p: [30, 22, 94], q: [0, 32, 0], f: 68 },
    { t: 6.0, p: [22, 50, 98], q: [0, 44, 0], f: 68 },
    { t: 7.6, p: [16, 94, 102], q: [0, 58, 0], f: 66 },
  ],
  hangar: [
    { t: 0.0, p: [15, 4, 362], q: [0, -2, 80], f: 55 },
    { t: 1.5, p: [11, 2, 224], q: [0, -1, 40], f: 59 },
    { t: 2.8, p: [6, 0.5, 120], q: [0, -1, -40], f: 62 },
    { t: 4.4, p: [4, -1, -8], q: [0, 0, -150], f: 62 },
    { t: 6.0, p: [-2, 1, -58], q: [0, 0, -178], f: 62 },
  ],
  corridor: [
    { t: 0.0, p: [-12, 4, 178], q: [1, 0, -70], f: 64 },
    { t: 1.6, p: [-7, 2, 140], q: [0, -1, -110], f: 64 },
    { t: 3.2, p: [8, -1, 88], q: [-2, 0, -130], f: 64 },
    { t: 4.8, p: [4, 4, 18], q: [0, 0, -160], f: 64 },
    { t: 6.0, p: [-2, 2, -68], q: [0, 0, -184], f: 62 },
  ],
  battleA: [
    { t: 0.0, p: [-750, 225, -30], q: [70, 20, 1050], f: 54 },
    { t: 1.9, p: [-710, 188, 70], q: [125, 38, 1420], f: 52 },
    { t: 3.0, p: [-695, 172, 165], q: [152, 48, 1700], f: 50 },
    { t: 5.4, p: [-705, 176, 240], q: [182, 58, 1900], f: 47 },
  ],
  battleB: [
    { t: 0.0, p: [-620, 300, -470], q: [140, 66, 1530], f: 54 },
    { t: 1.6, p: [-760, 310, -230], q: [190, 76, 1660], f: 54 },
    { t: 2.8, p: [-870, 290, 110], q: [280, 88, 1830], f: 55 },
    { t: 4.2, p: [-930, 240, 660], q: [430, 100, 2020], f: 55 },
    { t: 5.2, p: [-860, 212, 1120], q: [500, 106, 2200], f: 54 },
    { t: 6.0, p: [-650, 198, 1400], q: [505, 102, 2280], f: 53 },
    { t: 6.8, p: [-460, 190, 1580], q: [500, 100, 2320], f: 52 },
  ],
  battleC: [
    { t: 0.0, p: [-1000, 260, 1380], q: [480, 110, 2250], f: 54 },
    { t: 2.6, p: [-1180, 340, 1240], q: [330, 85, 2140], f: 52 },
    { t: 6.0, p: [-1220, 360, 920], q: [150, 40, 1750], f: 50 },
  ],
  shields: [
    { t: 0.0, p: [-650, 280, -420], q: [0, 10, 40], f: 54 },
    { t: 3.0, p: [-760, 310, -330], q: [0, 5, 40], f: 54 },
    { t: 6.0, p: [-830, 300, -520], q: [0, 5, 80], f: 53 },
    { t: 8.0, p: [-720, 260, -600], q: [0, 10, 260], f: 53 },
  ],
  accel: [
    { t: 0.0, p: [-720, 260, -600], q: [0, 10, 260], f: 53 },
    { t: 2.0, p: [-760, 262, 100], q: [0, 10, 180], f: 53 },
    { t: 4.0, p: [-700, 280, 650], q: [0, 20, 160], f: 52 },
    { t: 5.8, p: [-560, 235, 1000], q: [0, 20, 80], f: 50 },
    { t: 6.8, p: [-650, 218, 1120], q: [12, 15, 55], f: 48 },
    { t: 8.0, p: [-700, 210, 1220], q: [20, 12, 40], f: 46 },
  ],
};

export function cameraFor(T, aspect) {
  const shot = getShot(T);
  const local = (((T % DURATION) + DURATION) % DURATION) - shot.start;
  const keys = CAM[shot.id];
  const kp = keys.map((k) => ({ t: k.t, v: k.p }));
  const kq = keys.map((k) => ({ t: k.t, v: k.q }));
  const kf = keys.map((k) => ({ t: k.t, v: k.f }));
  const p = [0, 1, 2].map((i) => sampleCatmull(kp.map((k) => ({ t: k.t, v: k.v[i] })), local));
  const q = [0, 1, 2].map((i) => sampleCatmull(kq.map((k) => ({ t: k.t, v: k.v[i] })), local));
  const fov = sampleCatmull(kf, local);
  let near = 4.5, far = 34000;
  if (shot.scene === 'bridge') { near = 0.9; far = 26000; }
  else if (shot.scene === 'core') { near = 0.7; far = 900; }
  else if (shot.scene === 'hangar') { near = 0.7; far = 1200; }
  else if (shot.scene === 'corridor') { near = 0.6; far = 800; }
  return { shot, local, eye: p, target: q, fovDeg: fov, aspect, near, far };
}

// ---------------------------------------------------------------------------
// Fleet choreography
// ---------------------------------------------------------------------------
export function fleetAdvance(T) {
  if (T < 69.0) return 0;
  const u = clamp((T - 69.0) / 8.4, 0, 1);
  return 330 * u * u;
}
export function surgeAt(T) {
  if (T < 16.0) return 1 - smoothstep(1.2, 13.8, T);
  if (T < 69.2) return 0;
  return smoothstep(69.2, 77.4, T);
}
export function preSpreadAt(T) {
  // Escorts visibly fan outward during the charge-up beat of the first firing
  // shot, then close back into a forward column as the impacts fade.
  return smoothstep(43.8, 46.0, T) * (1 - smoothstep(57.4, 63.4, T));
}
export function innerBoostAt(T) {
  if (T < 18.0) return 1 - 0.87 * smoothstep(1.0, 14.0, T);
  if (T < 65.5) return 0.13;
  if (T < 77.5) return 0.13 + 0.87 * smoothstep(65.5, 74.0, T);
  return 1.0;
}
export function outerBoostAt(T) {
  if (T < 18.0) return 1 - 0.90 * smoothstep(2.5, 16.0, T);
  if (T < 66.0) return 0.10;
  if (T < 78.0) return 0.10 + 0.90 * smoothstep(66.0, 75.8, T);
  return 1.0;
}

export function buildFleetData() {
  const out = [];
  let g = 0, v = 0;
  FLEET_LAYOUT.forEach((s, i) => {
    const o = { ...s, index: i, type: s.type };
    if (s.type === 'guard') o.ordinal = g++;
    else if (s.type === 'vanguard') o.ordinal = v++;
    else o.ordinal = 0;
    out.push(o);
  });
  return out;
}

export function shipPose(ship, T) {
  const lp = loopPhase(T);
  const surge = surgeAt(T);
  const spread = preSpreadAt(T);
  const type = ship.type;
  let x = ship.pos[0], y = ship.pos[1], z = ship.pos[2];
  if (type !== 'flag') {
    const radial = clamp(Math.hypot(x, y) / 520, 0.3, 1.4);
    const ex = spread * (type === 'vanguard' ? 0.085 : 0.06) * radial;
    x *= 1 + ex;
    y *= 1 + ex * 0.72;
    z += Math.sin(ship.phase * 2.1) * spread * (type === 'vanguard' ? 26 : 16);
    const reform = smoothstep(57.2, 64.0, T);
    z += reform * (1 - spread) * 14 * Math.sin(ship.phase * 1.3);
    z += surge * (z * 0.055 + Math.sign(z || 1) * 28 * clamp(Math.abs(z) / 900, 0.25, 1));
    x *= 1 - 0.025 * surge;
  }
  // Stationkeeping micro-motion, periodic across the loop boundary.
  x += 3.0 * Math.sin(lp * 2 + ship.phase * 3);
  y += 2.2 * Math.sin(lp * 3 + ship.phase * 2 + 1.1);
  z += 1.5 * Math.sin(lp * 2 + ship.phase);
  let yaw = 0.016 * Math.sin(lp * 2 + ship.phase * 2.3 + 0.4);
  let pitch = 0.006 * Math.sin(lp * 3 + ship.phase * 1.7);
  let roll = 0.008 * Math.sin(lp * 2 + ship.phase * 1.1);
  if (type !== 'flag') {
    yaw += Math.sign(x || 1) * spread * (type === 'vanguard' ? 0.12 : 0.07);
    roll += -Math.sign(x || 1) * spread * 0.055;
  }
  return {
    pos: [x, y, z], yaw, pitch, roll,
    matrix: m4Chain(m4T(x, y, z), m4Ry(yaw), m4Rx(pitch), m4Rz(roll)),
  };
}

export function shipShieldState(ship, T) {
  let act = 0, opacity = 0;
  if (T >= 62.0) {
    // flagship first, then guards, then vanguards rippling outward.
    const startT = 62.12 + ship.shieldDelay;
    act = clamp((T - startT) / 1.7, 0, 1);
    opacity = smoothstep(0, 0.22, act) * (0.78 + 0.22 * act);
  } else if (T < 18.0) {
    act = 1;
    // The lingering shield veil thins a little faster so the opening hero hull
    // becomes readable early while the cool afterglow light still drains away.
    opacity = 1 - smoothstep(0.0, 2.3, T);
  }
  return { act, opacity };
}

// ---------------------------------------------------------------------------
// Asteroids: base rotation, chunk splits and point queries
// ---------------------------------------------------------------------------
export const AST_SPLIT = {
  A: { start: 47.2, delay: 0.55, dur: 5.6 },
  B: { start: 51.3, delay: 0.25, dur: 2.6 },
  C: { start: 51.9, delay: 0.25, dur: 2.6 },
  D: { start: 53.4, delay: 0.25, dur: 2.4 },
  E: { start: 53.85, delay: 0.25, dur: 2.4 },
  F: { start: 54.25, delay: 0.25, dur: 2.4 },
  S1: { start: 50.0, delay: 0.1, dur: 1.35 },
  S2: { start: 50.7, delay: 0.1, dur: 1.35 },
  S3: { start: 51.5, delay: 0.1, dur: 1.35 },
  S4: { start: 52.3, delay: 0.1, dur: 1.35 },
  S5: { start: 53.0, delay: 0.1, dur: 1.35 },
};
export const AST_BY_KEY = {};
for (const d of ASTEROID_DEFS) AST_BY_KEY[d.key] = d;

export const AST_HIT_LOCAL = {
  A: [-22, 6, -113],
  B: [-14, 8, -87],
  C: [-18, -6, -92],
  D: [-18, 8, -115],
  E: [-14, 10, -103],
  F: [-16, 8, -94],
  S1: [-4, 3, -31],
  S2: [3, 4, -33],
  S3: [-5, 4, -36],
  S4: [4, 4, -36],
  S5: [-3, 3, -31],
};

export function astPos(def, T) {
  return [def.pos[0], def.pos[1], def.pos[2] - fleetAdvance(T)];
}
export function astBaseMatrix(def, T) {
  const lp = loopPhase(T);
  const yaw = def.seed * 0.71 + 0.14 * Math.sin(lp + def.seed * 0.37);
  const tilt = 0.07 * Math.sin(lp * 2 + def.seed * 0.61);
  const p = astPos(def, T);
  return m4Chain(m4T(p[0], p[1], p[2]), m4Ry(yaw), m4Rx(tilt));
}
export function astPointWorld(def, local, T) {
  return m4TransformPoint(astBaseMatrix(def, T), local);
}

export function chunkSep(def, ci) {
  const [rx, ry, rz] = def.radii;
  if (def.mode === 'quad') {
    const sx = (ci & 1) ? 1 : -1;
    const sy = (ci & 2) ? 1 : -1;
    return {
      sep: [sx * rx * 0.62, sy * ry * 0.50, (sx * sy) * 12 + (ci === 1 ? 8 : 0)],
      spin: [0.64 * sy + 0.2, 0.52 * sx, 0.78 * sx * sy],
    };
  }
  if (def.mode === 'tri') {
    if (ci === 0) return { sep: [-rx * 0.57, ry * 0.10, 10], spin: [0.36, 0.55, 0.30] };
    if (ci === 1) return { sep: [rx * 0.32, ry * 0.56, 15], spin: [0.62, 0.45, -0.40] };
    return { sep: [rx * 0.38, -ry * 0.50, 8], spin: [-0.50, 0.35, 0.50] };
  }
  if (def.mode === 'x') {
    if (ci === 0) return { sep: [-rx * 0.46, ry * 0.10, 4], spin: [0.55, 0.4, 0.5] };
    return { sep: [rx * 0.46, -ry * 0.10, 4], spin: [-0.4, 0.6, -0.5] };
  }
  return { sep: [0, 0, 0], spin: [0, 0, 0] };
}

export function chunkSplitState(def, ci, T) {
  const cfg = AST_SPLIT[def.key];
  if (!cfg || def.mode === 'none') return { prog: 0, spinT: 0 };
  const dt = T - (cfg.start + cfg.delay);
  if (dt <= 0) return { prog: 0, spinT: 0 };
  const prog = easeOutCubic(clamp(dt / cfg.dur, 0, 1)) + 0.055 * Math.max(0, dt - cfg.dur);
  const spinT = (1 - Math.exp(-dt * 0.5)) * 2.35;
  return { prog, spinT };
}

// Point on a particular chunk (local is in asteroid space, pre-split).
export function chunkPointWorld(def, ci, local, T) {
  const centers = EVENTS.chunkCenters[def.key];
  const base = astBaseMatrix(def, T);
  if (!centers || centers[ci] === undefined) return m4TransformPoint(base, local);
  const c = centers[ci];
  const st = chunkSplitState(def, ci, T);
  const sp = chunkSep(def, ci);
  const dx = local[0] - c[0], dy = local[1] - c[1], dz = local[2] - c[2];
  const spinM = m4Chain(m4Ry(sp.spin[1] * st.spinT), m4Rx(sp.spin[0] * st.spinT), m4Rz(sp.spin[2] * st.spinT));
  const r = m4TransformDir(spinM, [dx, dy, dz]);
  const lp = [
    c[0] + sp.sep[0] * st.prog + r[0],
    c[1] + sp.sep[1] * st.prog + r[1],
    c[2] + sp.sep[2] * st.prog + r[2],
  ];
  return m4TransformPoint(base, lp);
}

export function chunkMatrix(def, ci, T) {
  const centers = EVENTS.chunkCenters[def.key];
  const base = astBaseMatrix(def, T);
  const c = centers[ci];
  const st = chunkSplitState(def, ci, T);
  const sp = chunkSep(def, ci);
  return m4Chain(
    base,
    m4T(c[0] + sp.sep[0] * st.prog, c[1] + sp.sep[1] * st.prog, c[2] + sp.sep[2] * st.prog),
    m4Ry(sp.spin[1] * st.spinT), m4Rx(sp.spin[0] * st.spinT), m4Rz(sp.spin[2] * st.spinT)
  );
}

export function chunkForLocal(def, local) {
  const cx = def.crackX || 0, cy = def.crackY || 0;
  if (def.mode === 'quad') return (local[0] > cx ? 1 : 0) + (local[1] > cy ? 2 : 0);
  if (def.mode === 'tri') return local[0] < cx ? 0 : (local[1] > cy ? 1 : 2);
  if (def.mode === 'x') return local[0] < cx ? 0 : 1;
  return 0;
}

// Surface point on the near (-Z) face at local x,y.
export function nearSurfacePoint(def, fx, fy) {
  const [rx, ry, rz] = def.radii;
  const x = clamp(fx, -0.8, 0.8) * rx;
  const y = clamp(fy, -0.66, 0.66) * ry;
  const q = clamp(1 - (x / rx) * (x / rx) - (y / ry) * (y / ry), 0.08, 1);
  return [x, y, -rz * Math.sqrt(q) * 0.93];
}

// ---------------------------------------------------------------------------
// Event tables (filled by prepareTimeline after models are uploaded)
// ---------------------------------------------------------------------------
export const EVENTS = {
  fleet: [],
  chunkCenters: {},
  turrets: [],
  pulseBolts: [],
  missiles: [],
  explosions: [],
  debrisGroups: [],
  ciws: [],
};

function makeBolts(assets, fleet) {
  const mounts = assets.flagship.turretMounts;
  const flag = fleet[0];
  const bolts = [];
  const targets = {
    B: { def: AST_BY_KEY.B, base: [-0.18, 0.10] },
    C: { def: AST_BY_KEY.C, base: [-0.22, -0.06] },
  };
  const rng = new RNG(4177);
  // Per-turret stagger: pairs fire half a beat apart, groups offset further.
  for (let ti = 0; ti < mounts.length; ti++) {
    const mount = mounts[ti];
    const key = mount.target;
    const def = targets[key].def;
    const baseStart = 46.82 + (ti % 4) * 0.115 + (ti % 2) * 0.46 + Math.floor(ti / 4) * 0.06;
    for (let k = 0; k < 6; k++) {
      const volleyT = baseStart + k * 1.16;
      if (volleyT > 52.75) break;
      for (let b = 0; b < 3; b++) {
        const t0 = volleyT + b * 0.135;
        const dur = 1.26 + 0.15 * (ti % 3) + 0.04 * b;
        const hitT = t0 + dur;
        // Surface point, pushed across the rock a little as the volley walks.
        let fx = targets[key].base[0] + (rng.next() - 0.5) * 0.52;
        let fy = targets[key].base[1] + (rng.next() - 0.5) * 0.44;
        // Later volleys walk outward toward the split faces.
        if (hitT > 48.8) { fx += (rng.next() - 0.5) * 0.1; fy += (rng.next() - 0.5) * 0.1; }
        const local = nearSurfacePoint(def, fx, fy);
        const ci = chunkForLocal(def, local);
        const end = chunkPointWorld(def, ci, local, hitT);
        const endAtFire = end;
        // Muzzle computed at firing time with turret aimed at this bolt's end.
        const shipPoseAtT = shipPose(flag, t0);
        const baseM = m4Chain(shipPoseAtT.matrix, m4T(mount.pos[0], mount.pos[1], mount.pos[2]));
        const basePos = m4TransformPoint(baseM, [0, 0, 0]);
        const dir = V.norm(V.sub(endAtFire, basePos));
        const [yaw, pitch] = yawPitchForDir(dir);
        const turretM = m4Chain(baseM, m4Ry(yaw), m4Rx(pitch));
        const barrelX = b % 2 === 0 ? -6.5 : 6.5;
        const start = m4TransformPoint(turretM, [barrelX, 12.4, 47]);
        bolts.push({
          ti, key, t0, dur, hitT, start, end, seed: rng.next(), b, localEnd: local, ci, volley: k,
        });
      }
    }
  }
  bolts.sort((a, b) => a.t0 - b.t0);
  return bolts;
}

function makeMissiles(assets, fleet) {
  const vans = fleet.filter((s) => s.type === 'vanguard');
  const targetDefs = { D: AST_BY_KEY.D, E: AST_BY_KEY.E, F: AST_BY_KEY.F };
  // target, vanguard ordinal, launch time, flight time, quadrant sign (x,y)
  const plans = [
    { key: 'D', vo: 8, t0: 48.2, dur: 5.2, sx: -1, sy: -1, cell: 0 },
    { key: 'E', vo: 14, t0: 48.8, dur: 5.0, sx: -1, sy: -1, cell: 1 },
    { key: 'F', vo: 4, t0: 49.4, dur: 4.8, sx: -1, sy: -1, cell: 2 },
    { key: 'D', vo: 9, t0: 50.0, dur: 5.5, sx: 1, sy: 1, cell: 3 },
    { key: 'E', vo: 11, t0: 50.6, dur: 4.8, sx: -1, sy: 1, cell: 0 },
    { key: 'F', vo: 7, t0: 51.2, dur: 5.0, sx: 1, sy: -1, cell: 1 },
    { key: 'D', vo: 10, t0: 51.8, dur: 5.2, sx: -1, sy: 1, cell: 2 },
    { key: 'E', vo: 13, t0: 52.4, dur: 4.8, sx: 1, sy: -1, cell: 3 },
    { key: 'F', vo: 6, t0: 53.0, dur: 4.6, sx: 1, sy: 1, cell: 0 },
  ];
  const rng = new RNG(9917);
  const missiles = [];
  for (let i = 0; i < plans.length; i++) {
    const pl = plans[i];
    const ship = vans[pl.vo];
    const def = targetDefs[pl.key];
    const pose = shipPose(ship, pl.t0);
    const cells = assets.vanguard.launchCells;
    const cell = cells[(pl.cell * 2 + pl.vo) % cells.length];
    const launchLocal = [cell.pos[0], cell.pos[1] + 2.5, cell.pos[2] + 2];
    const p0 = m4TransformPoint(pose.matrix, launchLocal);
    const lp = nearSurfacePoint(def, pl.sx * 0.40, pl.sy * 0.30);
    const ci = chunkForLocal(def, lp);
    const hitT = pl.t0 + pl.dur;
    const p3 = chunkPointWorld(def, ci, lp, hitT);
    const side = Math.sign(p3[0] - p0[0]) || 1;
    const p1 = [p0[0] + side * 210, p0[1] + 170 + (i % 3) * 40, p0[2] + 250];
    const p2 = [p3[0] - side * 240, p3[1] + 200 + (i % 2) * 70, p3[2] - 360];
    missiles.push({
      id: i, key: pl.key, vo: pl.vo, t0: pl.t0, dur: pl.dur, hitT, p0, p1, p2, p3, lp, ci,
      seed: rng.next(), side, cell,
    });
  }
  return missiles;
}

function makeCiws(assets, fleet) {
  const guards = fleet.filter((s) => s.type === 'guard');
  const plan = [
    { go: 0, key: 'S1', start: 47.9 },
    { go: 1, key: 'S2', start: 48.05 },
    { go: 4, key: 'S3', start: 48.25 },
    { go: 7, key: 'S1', start: 48.4 },
    { go: 8, key: 'S4', start: 48.55 },
    { go: 11, key: 'S5', start: 48.7 },
    { go: 2, key: 'S4', start: 48.9 },
    { go: 9, key: 'S5', start: 49.1 },
  ];
  const out = [];
  for (const p of plan) {
    const ship = guards[p.go];
    const def = AST_BY_KEY[p.key];
    const muzzles = [];
    for (const m of assets.guard.ciws) for (const q of m.muzzles) muzzles.push(q);
    out.push({
      ...p, shipIndex: ship.index, def, muzzles, tStart: p.start, tEnd: 54.55, interval: 0.108,
      chipCounter: 0,
    });
  }
  return out;
}

function makeExplosionsAndDebris(assets, fleet, missiles, ciws) {
  const explosions = [];
  const debrisGroups = [];
  const rng = new RNG(77123);

  const pushExplosion = (t, pos, power, hue = 0) => explosions.push({ t, pos: pos.slice(), power, hue });
  const pushDebris = (t0, origin, count, opts = {}) => {
    const parts = [];
    const r = new RNG(Math.floor((origin[0] * 13.7 + origin[1] * 7.1 + origin[2] * 3.3 + t0 * 91 + count * 17) | 0) + 17);
    for (let i = 0; i < count; i++) {
      const a = r.range(0, TAU), b = r.range(-0.9, 0.9);
      const rr = Math.sqrt(Math.max(0, 1 - b * b));
      const speed = r.range(opts.speedMin || 22, opts.speedMax || 95);
      const off = r.range(0, opts.spread || 28);
      const oa = r.range(0, TAU), ob = r.range(-0.7, 0.7);
      const colbase = r.next();
      let col;
      if (colbase < 0.28) col = PAL.rockD;
      else if (colbase < 0.52) col = PAL.rockA;
      else if (colbase < 0.74) col = PAL.rockB;
      else if (colbase < 0.9) col = PAL.rockC;
      else col = PAL.rockLight;
      const hot = (opts.hot || 0) * (r.next() < 0.22 ? r.range(0.5, 1) : 0);
      if (hot > 0.3) col = r.next() < 0.5 ? PAL.amberHi : PAL.amber;
      parts.push({
        ox: Math.cos(oa) * Math.cos(ob) * off,
        oy: Math.sin(ob) * off * 0.8,
        oz: Math.sin(oa) * Math.cos(ob) * off,
        vx: Math.cos(a) * rr * speed + r.range(-12, 12),
        vy: Math.sin(b) * speed + r.range(-8, 16),
        vz: Math.sin(a) * rr * speed * 0.65 + r.range(-10, 20),
        size: r.range(opts.sizeMin || 1.6, opts.sizeMax || 5.6),
        color: col, hot,
        life: r.range(0, 1),
      });
    }
    debrisGroups.push({ t0, origin: origin.slice(), parts });
  };

  // Splitting target rocks: main burst plus a few secondary bursts along the opened gap.
  for (const key of Object.keys(AST_SPLIT)) {
    const def = AST_BY_KEY[key];
    const cfg = AST_SPLIT[key];
    const hloc = AST_HIT_LOCAL[key];
    const big = def.target === 'beam' || def.target === 'missile';
    const world = astPointWorld(def, hloc, cfg.start);
    const power = key === 'A' ? 1.35 : (def.target === 'missile' ? 1.15 : (def.target === 'pulse' ? 0.9 : 0.46));
    pushExplosion(cfg.start + cfg.delay * 0.5, world, power, key.charCodeAt(0) % 2);
    pushDebris(cfg.start + cfg.delay * 0.4, world, big ? 46 : (def.target === 'pulse' ? 30 : 18), {
      speedMin: big ? 26 : 18, speedMax: big ? 110 : 65, sizeMin: 1.5, sizeMax: big ? 6.0 : 3.4,
      spread: big ? 34 : 16, hot: 0.9,
    });
    if (big) {
      for (let j = 0; j < 3; j++) {
        const tt = cfg.start + 0.9 + j * 0.65;
        const ci = AST_BY_KEY[key].mode === 'quad' ? (j % 4) : Math.min(2, j % 3);
        const p = chunkPointWorld(def, ci, hloc, tt);
        pushExplosion(tt, p, 0.55 + 0.15 * j, j % 2);
        pushDebris(tt, p, 9, { speedMin: 24, speedMax: 78, sizeMin: 1.4, sizeMax: 4.4, spread: 18, hot: 0.8 });
      }
    }
    if (key === 'A') {
      // The beam keeps boring into the crack: additional fracture bursts.
      for (const dt of [1.1, 2.2, 3.3]) {
        const p = astPointWorld(def, [hloc[0] + rng.range(-20, 20), hloc[1] + rng.range(-16, 16), hloc[2] + 14], cfg.start + dt);
        pushExplosion(cfg.start + dt, p, 0.52, 0);
        pushDebris(cfg.start + dt, p, 8, { speedMin: 25, speedMax: 85, sizeMin: 1.5, sizeMax: 4.2, spread: 15, hot: 0.9 });
      }
    }
  }

  // Missile impacts and secondary bursts.
  for (const m of missiles) {
    pushExplosion(m.hitT, m.p3, 0.95, 1);
    pushDebris(m.hitT + 0.03, m.p3, 16, { speedMin: 30, speedMax: 120, sizeMin: 1.5, sizeMax: 5.2, spread: 20, hot: 0.95 });
    pushExplosion(m.hitT + 0.28, [m.p3[0] + 18 * m.side, m.p3[1] + 16, m.p3[2] + 10], 0.45, 0);
  }

  // CIWS chip bursts and the beam's continuous debris fountains.
  for (const spec of ciws) {
    for (let t = spec.tStart + 0.4; t < spec.tEnd; t += 0.36) {
      const def = spec.def;
      const local = nearSurfacePoint(def, -0.12 + rng.range(-0.3, 0.3), 0.06 + rng.range(-0.24, 0.24));
      const ci = chunkForLocal(def, local);
      const p = chunkPointWorld(def, ci, local, t);
      pushDebris(t, p, 3, { speedMin: 16, speedMax: 52, sizeMin: 1.0, sizeMax: 2.8, spread: 7, hot: 0.75 });
    }
  }
  {
    const def = AST_BY_KEY.A;
    for (let t = 46.15; t < 54.6; t += 0.31) {
      const local = [AST_HIT_LOCAL.A[0] + rng.range(-20, 20), AST_HIT_LOCAL.A[1] + rng.range(-16, 16), AST_HIT_LOCAL.A[2] + rng.range(0, 12)];
      const p = astPointWorld(def, local, Math.min(t, AST_SPLIT.A.start));
      pushDebris(t, p, 3, { speedMin: 22, speedMax: 74, sizeMin: 1.2, sizeMax: 3.6, spread: 9, hot: 0.95 });
    }
  }
  // Energy pulse chipping: small deterministic bursts from the B/C impact regions.
  for (let i = 0; i < 26; i++) {
    const def = AST_BY_KEY[i % 2 ? 'B' : 'C'];
    const t = 48.4 + i * 0.17;
    if (t > 53.6) break;
    const local = nearSurfacePoint(def, -0.15 + rng.range(-0.35, 0.35), 0.05 + rng.range(-0.28, 0.28));
    const ci = chunkForLocal(def, local);
    const p = chunkPointWorld(def, ci, local, Math.min(t, AST_SPLIT[def.key].start));
    pushDebris(t, p, 2, { speedMin: 18, speedMax: 58, sizeMin: 1.1, sizeMax: 3.0, spread: 7, hot: 0.7 });
  }
  explosions.sort((a, b) => a.t - b.t);
  return { explosions, debrisGroups };
}

export function prepareTimeline(assets) {
  EVENTS.fleet = buildFleetData();
  EVENTS.chunkCenters = {};
  for (const def of ASTEROID_DEFS) {
    const built = assets.asteroids[def.key];
    if (built) EVENTS.chunkCenters[def.key] = built.chunks.map((c) => c.center);
  }
  EVENTS.turrets = assets.flagship.turretMounts.map((m) => ({ ...m }));
  EVENTS.pulseBolts = makeBolts(assets, EVENTS.fleet);
  EVENTS.missiles = makeMissiles(assets, EVENTS.fleet);
  EVENTS.ciws = makeCiws(assets, EVENTS.fleet);
  const ed = makeExplosionsAndDebris(assets, EVENTS.fleet, EVENTS.missiles, EVENTS.ciws);
  EVENTS.explosions = ed.explosions;
  EVENTS.debrisGroups = ed.debrisGroups;
}

// Utilities used by both the renderer and FX builders.
export function turretBaseMatrix(mount, T) {
  const flag = EVENTS.fleet[0];
  const pose = shipPose(flag, T);
  return m4Chain(pose.matrix, m4T(mount.pos[0], mount.pos[1], mount.pos[2]));
}
export function turretAim(mount, targetWorld, T) {
  const baseM = turretBaseMatrix(mount, T);
  const origin = m4TransformPoint(baseM, [0, 0, 0]);
  const dir = V.norm(V.sub(targetWorld, origin));
  const [yaw, pitch] = yawPitchForDir(dir);
  return { baseM, yaw, pitch, matrix: m4Chain(baseM, m4Ry(yaw), m4Rx(pitch)) };
}
export function defaultTurretTarget(mount, T) {
  const key = mount.target;
  const def = AST_BY_KEY[key];
  return astPointWorld(def, AST_HIT_LOCAL[key], T);
}

// Targets for active/upcoming volleys, so the turret head visibly tracks the attack.
export function turretAimTarget(ti, T) {
  const mount = EVENTS.turrets[ti];
  const bolts = EVENTS.pulseBolts;
  let upcoming = null;
  let active = null;
  for (const b of bolts) {
    if (b.ti !== ti) continue;
    if (b.t0 <= T && T <= b.hitT + 0.05) { active = b.end; break; }
    if (b.t0 > T && (!upcoming || b.t0 < upcoming.t0)) upcoming = b;
  }
  if (active) return active;
  if (upcoming && upcoming.t0 - T < 1.2) return upcoming.end;
  return defaultTurretTarget(mount, T);
}

export function activeExplosionPos(exp, T) {
  return [exp.pos[0], exp.pos[1], exp.pos[2] - fleetAdvance(T)];
}
