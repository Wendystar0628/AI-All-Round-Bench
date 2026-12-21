// layout.js — shared layout constants, analytic terrain functions (seabed, hill), small noise helpers
export const L = {
  HALF: 20, QY: 1.6, BOT: -5.2, PLINTH: -6.0,
  PX: -11,            // pier arm east face
  EZ: 8,              // embankment north face
  HZ: -10,            // pier arm north end / hill south edge
  BWZ0: -12.5, BWZ1: -10, BWX1: 4, BWY: 1.6,
  FBZ0: -18.7, FBZ1: -17.9, FBX1: 20,
  SLX0: 8, SLX1: 13, SLZ0: 4.6, SLZ1: 12.5, SLY0: -1.35,
  PLX0: -11, PLX1: -8.5, PLZ0: 3.6, PLZ1: 8.0, PLY: 0.5,
};

function h2(x, y) { let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm2(x, y) { return noise2(x, y) * 0.6 + noise2(x * 2.1 + 5, y * 2.1 + 9) * 0.3 + noise2(x * 4.3 + 1, y * 4.3 + 4) * 0.1; }
export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

function sdBox(x, z, x0, z0, x1, z1) {
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}
export function slipY(z) { return L.QY + (L.SLY0 - L.QY) * (L.SLZ1 - z) / (L.SLZ1 - L.SLZ0); }

// tetrapod / rubble mounds: [cx, cz, radius, topY]
export const MOUNDS = [
  [17.3, 4.6, 3.6, -0.35],
  [5.0, -11.2, 2.3, -0.5],
];

export function seabedY(x, z) {
  let d = 1e9;
  if (z > L.HZ - 0.5) d = Math.min(d, x - L.PX);
  d = Math.min(d, L.EZ - z);
  d = Math.min(d, sdBox(x, z, L.PX, L.BWZ0, L.BWX1, L.BWZ1));
  d = Math.min(d, sdBox(x, z, L.PX, L.FBZ0, L.FBX1, L.FBZ1));
  d = Math.max(d, 0);
  let y = -3.85 + 1.3 * Math.exp(-d / 1.5) + 0.34 * (noise2(x * 0.3 + 2, z * 0.3 + 5) - 0.5) + 0.14 * (noise2(x * 1.2, z * 1.2) - 0.5);
  y -= 0.5 * sstep(-8.5, -15, z) * sstep(3, 9, x);
  for (const m of MOUNDS) {
    const r = Math.hypot(x - m[0], z - m[1]) / m[2];
    y += (m[3] + 3.2 - y) * sstep(1.35, 0.25, r) * 0.92;
  }
  // slipway foot
  if (x > L.SLX0 - 0.5 && x < L.SLX1 + 0.5 && z > L.SLZ0 - 2.5 && z < L.EZ) {
    const side = Math.max(L.SLX0 - x, 0, x - L.SLX1, 0);
    y = Math.max(y, slipY(z) - 0.15 - side * 2.2);
  }
  return Math.max(y, L.BOT + 0.6);
}

export function hillH(x, z) {
  const u = clamp((-11 - x) / 9, 0, 1), v = clamp((-10 - z) / 10, 0, 1);
  const t = 0.55 * u + 0.45 * v;
  const S = t * t * (3 - 2 * t);
  const e = Math.min(1, Math.min(u, v) * 6);
  return 1.6 + 7.6 * S + e * 0.9 * (noise2(x * 0.33 + 3, z * 0.33 + 7) - 0.5);
}
