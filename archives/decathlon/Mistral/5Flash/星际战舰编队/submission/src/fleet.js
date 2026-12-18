// fleet.js — fleet composition, formation motion, small craft schedules.
// World frame: fleet flies toward -Z. Flagship at origin. All motion is a pure function of t.
import { rng } from './voxel.js';

export const T_LOOP = 78;

// cyclic helper: value noise-ish smooth oscillation with integer cycles per loop
export function cyclicSin(t, cycles, phase) {
  return Math.sin((t / T_LOOP) * Math.PI * 2 * cycles + phase);
}

export function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// formation spread amount: 0 -> 1 (50-56s) -> hold -> 0 (66-73s); continuous at wrap
export function spreadAmt(t) {
  return smoothstep(50, 56, t) * (1 - smoothstep(66, 73, t));
}

// fleet speed (world drift rate). Continuous at wrap: v(0)=v(78)=high, settles to cruise.
export function fleetSpeed(t) {
  const accel = smoothstep(68, 76, t);
  const settle = 1 - smoothstep(0, 6, t);
  return 42 + 63 * Math.max(accel, settle);
}

// integral of fleetSpeed from 0 to t (precomputed table)
let _stable = null;
export function driftTable() {
  if (_stable) return _stable;
  const dt = 0.02;
  const n = Math.ceil(T_LOOP / dt) + 2;
  const S = new Float32Array(n);
  let acc = 0;
  for (let i = 1; i < n; i++) {
    acc += fleetSpeed((i - 0.5) * dt) * dt;
    S[i] = acc;
  }
  _stable = { S, dt, total: acc };
  return _stable;
}
export function drift(t) {
  const { S, dt } = driftTable();
  const f = Math.max(0, Math.min(T_LOOP, t)) / dt;
  const i = Math.floor(f);
  const frac = f - i;
  return S[i] * (1 - frac) + S[Math.min(i + 1, S.length - 1)] * frac;
}

// ---------------- fleet composition ----------------
// class: 'escort' | 'vanguard' | 'escortLOD' | 'vanguardLOD'
export const FLEET = [
  // close escorts (8)
  { cls: 'escort', pos: [-330, -40, 250], yaw: 0.06, bob: 5, ph: 0.0, k: 2, spread: [-1, 0.1, 0.2] },
  { cls: 'escort', pos: [-360, 60, -250], yaw: -0.04, bob: 4, ph: 1.3, k: 3, spread: [-1, 0.2, -0.3] },
  { cls: 'escort', pos: [340, -20, 150], yaw: -0.05, bob: 5, ph: 2.1, k: 2, spread: [1, 0.1, 0.1] },
  { cls: 'escort', pos: [380, 80, -350], yaw: 0.03, bob: 4, ph: 3.2, k: 3, spread: [1, 0.3, -0.2] },
  { cls: 'escort', pos: [-280, 100, 700], yaw: 0.08, bob: 6, ph: 4.0, k: 2, spread: [-0.8, 0.3, 0.5] },
  { cls: 'escort', pos: [300, -80, 750], yaw: -0.06, bob: 5, ph: 5.1, k: 3, spread: [0.8, -0.2, 0.5] },
  { cls: 'escort', pos: [0, 190, 950], yaw: 0.0, bob: 6, ph: 0.7, k: 2, spread: [0, 1, 0.4] },
  { cls: 'escort', pos: [-430, -120, -50], yaw: 0.05, bob: 4, ph: 2.7, k: 3, spread: [-1, -0.3, 0] },
  // vanguards (10)
  { cls: 'vanguard', pos: [-500, 0, -900], yaw: 0.04, bob: 6, ph: 0.4, k: 2, spread: [-0.6, 0, -1] },
  { cls: 'vanguard', pos: [0, 130, -1000], yaw: 0.0, bob: 5, ph: 1.9, k: 3, spread: [0, 0.4, -1] },
  { cls: 'vanguard', pos: [500, -60, -950], yaw: -0.05, bob: 6, ph: 3.3, k: 2, spread: [0.6, 0, -1] },
  { cls: 'vanguard', pos: [-250, -150, -1100], yaw: 0.02, bob: 5, ph: 4.4, k: 3, spread: [-0.3, -0.4, -1] },
  { cls: 'vanguard', pos: [250, 210, -1400], yaw: -0.03, bob: 7, ph: 5.5, k: 2, spread: [0.3, 0.5, -1] },
  { cls: 'vanguard', pos: [-600, 150, -1500], yaw: 0.06, bob: 6, ph: 0.9, k: 3, spread: [-0.7, 0.3, -1] },
  { cls: 'vanguard', pos: [700, 40, -400], yaw: -0.08, bob: 5, ph: 2.4, k: 2, spread: [1, 0, -0.4] },
  { cls: 'vanguard', pos: [-750, -60, -600], yaw: 0.07, bob: 5, ph: 3.8, k: 3, spread: [-1, 0, -0.4] },
  { cls: 'vanguard', pos: [600, 130, 900], yaw: -0.04, bob: 6, ph: 5.9, k: 2, spread: [0.8, 0.2, 0.6] },
  { cls: 'vanguard', pos: [-650, 40, 1100], yaw: 0.05, bob: 6, ph: 1.1, k: 3, spread: [-0.8, 0.1, 0.6] },
  // distant column (14, LOD)
  { cls: 'escortLOD', pos: [-900, 200, 1600], yaw: 0.1, bob: 8, ph: 0.2, k: 1, spread: [-0.5, 0.2, 0.4] },
  { cls: 'vanguardLOD', pos: [950, -150, 1800], yaw: -0.1, bob: 8, ph: 1.5, k: 2, spread: [0.5, -0.2, 0.4] },
  { cls: 'escortLOD', pos: [200, 320, 2200], yaw: 0.0, bob: 9, ph: 2.8, k: 1, spread: [0, 0.4, 0.5] },
  { cls: 'vanguardLOD', pos: [-400, -260, 2600], yaw: 0.05, bob: 8, ph: 4.1, k: 2, spread: [-0.2, -0.4, 0.5] },
  { cls: 'escortLOD', pos: [1300, 100, 3000], yaw: -0.08, bob: 9, ph: 5.3, k: 1, spread: [0.6, 0.1, 0.5] },
  { cls: 'vanguardLOD', pos: [-1400, 250, 3400], yaw: 0.09, bob: 8, ph: 0.6, k: 2, spread: [-0.6, 0.3, 0.5] },
  { cls: 'escortLOD', pos: [600, -300, 4000], yaw: 0.03, bob: 9, ph: 1.8, k: 1, spread: [0.3, -0.4, 0.6] },
  { cls: 'vanguardLOD', pos: [-800, -100, -2200], yaw: -0.06, bob: 8, ph: 3.0, k: 2, spread: [-0.4, 0, -0.8] },
  { cls: 'escortLOD', pos: [1100, 280, -2600], yaw: 0.07, bob: 9, ph: 4.3, k: 1, spread: [0.5, 0.3, -0.8] },
  { cls: 'vanguardLOD', pos: [-1200, -200, -3000], yaw: -0.05, bob: 8, ph: 5.6, k: 2, spread: [-0.5, -0.2, -0.8] },
  { cls: 'escortLOD', pos: [300, 380, -3400], yaw: 0.02, bob: 9, ph: 0.8, k: 1, spread: [0.1, 0.5, -0.8] },
  { cls: 'vanguardLOD', pos: [-300, -350, -3800], yaw: 0.04, bob: 8, ph: 2.2, k: 2, spread: [-0.1, -0.5, -0.8] },
  { cls: 'escortLOD', pos: [1600, 50, 4600], yaw: -0.09, bob: 9, ph: 3.5, k: 1, spread: [0.7, 0, 0.6] },
  { cls: 'vanguardLOD', pos: [-1700, 150, 5000], yaw: 0.08, bob: 8, ph: 4.8, k: 2, spread: [-0.7, 0.2, 0.6] },
];

// ship world state at time t: {pos, yaw, pitch}
export function shipState(ship, t) {
  const sp = spreadAmt(t);
  const bobX = cyclicSin(t, ship.k, ship.ph) * ship.bob;
  const bobY = cyclicSin(t, ship.k + 1, ship.ph * 1.7) * ship.bob * 0.6;
  const bobZ = cyclicSin(t, ship.k, ship.ph * 0.6 + 2.0) * ship.bob * 0.5;
  const yaw = ship.yaw + cyclicSin(t, ship.k, ship.ph + 1.0) * 0.012 + sp * ship.spread[0] * 0.05;
  const pitch = cyclicSin(t, ship.k + 2, ship.ph) * 0.008;
  const pos = [
    ship.pos[0] + bobX + sp * ship.spread[0] * 130,
    ship.pos[1] + bobY + sp * ship.spread[1] * 90,
    ship.pos[2] + bobZ + sp * ship.spread[2] * 110,
  ];
  return { pos, yaw, pitch };
}

// flagship tiny bob
export function flagshipState(t) {
  return {
    pos: [cyclicSin(t, 1, 0.5) * 0.8, cyclicSin(t, 2, 1.2) * 0.6, 0],
    yaw: cyclicSin(t, 1, 2.2) * 0.0006,
    pitch: cyclicSin(t, 2, 0.3) * 0.0004,
  };
}

// ---------------- small craft ----------------
// cyclic keyframed paths in flagship-local space. keys: [t, x, y, z]
export const CRAFT = [
  { // C1: launches during hangar shot, escorts, returns
    keys: [
      [0, 36, -72, 220], [15, 36, -72, 220], [18, 62, -70, 245], [21, 115, -70, 310],
      [23, 165, -68, 362], [26, 265, -45, 330], [30, 330, 25, 140], [40, 310, 65, -180],
      [50, 285, 45, -330], [54, 210, -25, 90], [57, 150, -68, 300], [60, 90, -70, 390],
      [64, 52, -72, 300], [68, 36, -72, 220], [78, 36, -72, 220],
    ],
  },
  { // C2: escorting, returns during hangar shot, docked, relaunches at end
    keys: [
      [0, 350, 100, -400], [10, 390, 70, -150], [20, 360, 30, 120], [26, 300, -20, 260],
      [29, 180, -68, 350], [32, 95, -70, 430], [36, 36, -72, 340], [68, 36, -72, 340],
      [71, 90, -70, 380], [74, 190, -60, 330], [78, 350, 100, -400],
    ],
  },
  { // C3: docked during hangar shot, launches for attack, returns
    keys: [
      [0, 36, -72, 460], [42, 36, -72, 460], [45, 70, -70, 440], [48, 140, -68, 380],
      [50, 230, -40, 300], [53, 320, 10, 120], [60, 340, 50, -120], [68, 300, 30, -300],
      [72, 200, -30, 60], [75, 120, -68, 330], [78, 36, -72, 460],
    ],
  },
  { // C4: outside loop, starboard bow
    keys: [
      [0, 420, 90, -620], [13, 520, 130, -220], [26, 470, 70, 280], [39, 320, 110, 700],
      [52, 170, 150, 320], [65, 220, 130, -280], [78, 420, 90, -620],
    ],
  },
  { // C5: docked, launches mid hangar shot
    keys: [
      [0, 36, -72, 260], [20, 36, -72, 260], [23, 66, -70, 280], [26, 120, -70, 340],
      [28, 180, -66, 380], [31, 280, -30, 300], [36, 350, 40, 60], [48, 330, 70, -220],
      [56, 260, 20, -60], [60, 170, -60, 280], [63, 100, -70, 380], [66, 50, -72, 300],
      [70, 36, -72, 260], [78, 36, -72, 260],
    ],
  },
  { // C6: outside loop, port side far
    keys: [
      [0, -520, 160, -820], [13, -620, 110, -220], [26, -560, 190, 380], [39, -420, 130, 880],
      [52, -320, 210, 220], [65, -360, 170, -480], [78, -520, 160, -820],
    ],
  },
];

function catmull(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

// craft local position at time t (cyclic over T_LOOP)
export function craftPos(craft, t) {
  const keys = craft.keys;
  const n = keys.length;
  t = ((t % T_LOOP) + T_LOOP) % T_LOOP;
  // find segment
  let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= t) i++;
  if (i >= n - 1) i = n - 2;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const span = Math.max(0.001, k2[0] - k1[0]);
  const u = Math.max(0, Math.min(1, (t - k1[0]) / span));
  return [
    catmull(k0[1], k1[1], k2[1], k3[1], u),
    catmull(k0[2], k1[2], k2[2], k3[2], u),
    catmull(k0[3], k1[3], k2[3], k3[3], u),
  ];
}

export function craftState(craft, t) {
  const p = craftPos(craft, t);
  const p2 = craftPos(craft, t + 0.15);
  const p0 = craftPos(craft, t - 0.15);
  let dx = p2[0] - p0[0], dy = p2[1] - p0[1], dz = p2[2] - p0[2];
  const l = Math.hypot(dx, dy, dz);
  if (l < 0.01) { dx = 1; dy = 0; dz = 0; } else { dx /= l; dy /= l; dz /= l; }
  // yaw/pitch from direction (craft nose is -Z local)
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.asin(Math.max(-1, Math.min(1, dy)));
  return { pos: p, yaw, pitch, dir: [dx, dy, dz] };
}
