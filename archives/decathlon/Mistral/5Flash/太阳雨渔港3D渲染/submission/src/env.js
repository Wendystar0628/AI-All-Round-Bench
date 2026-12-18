import { clamp, lerp, smoothstep, pulse, noise1, TAU } from './util.js';

// ---------------------------------------------------------------------------
// Global environment state, all pure functions of scene time T (seconds).
// Cycles are aligned so the 60s tour sees: light rain + rainbow near the
// start, a gust during the wind shot, the cat out for its closeup, and the
// boat departing for the finale.
// ---------------------------------------------------------------------------

export const CYCLES = {
  rain: 24,      // drizzle <-> slightly heavier
  gust: 20,      // wind gust from the sea
  cloud: 30,     // thin cloud passing the sun
  dim: 90,       // rare dim event, lighthouse lights up
  boat: 72,      // departure cycle of the outermost boat
  cat: 24,       // cat outings (aligned with rain)
  distantBoat: 26
};

// rain intensity 0..1 (never zero: it is a sunshower)
export function rainIntensity(t) {
  const s = 0.5 + 0.5 * Math.sin((t / CYCLES.rain) * TAU - Math.PI / 2);
  return 0.32 + 0.68 * s;
}

// rainbow visibility: appears when rain turns light
export function rainbowAlpha(t) {
  const r = rainIntensity(t);
  const light = smoothstep(0.55, 0.34, r);
  // slow breathe so it fades in and out
  const breathe = 0.75 + 0.25 * Math.sin(t * 0.35);
  return light * breathe * 0.8;
}

// gust envelope 0..1 and front travel (0..1 across the base)
export function gustState(t) {
  const local = ((t % CYCLES.gust) + CYCLES.gust) % CYCLES.gust;
  const env = pulse(t, CYCLES.gust, 2.2, 6.8, 1.1);
  // front travels from NW sea corner to SE over ~5s
  const front = clamp((local - 1.6) / 5.5, 0, 1);
  return { env, front, local };
}

// delay (seconds) for the gust front to reach a world position
export function gustDelay(x, z) {
  // front moves along direction (1, 0.55) normalized, from NW to SE
  const d = (x * 0.86 + z * 0.5);
  return clamp((d + 26) / 52, 0, 1) * 4.2;
}

// cloud cover over the sun 0..1
export function cloudCover(t) {
  return pulse(t, CYCLES.cloud, 7.5, 15.5, 2.8);
}

// rare dim event 0..1
export function dimEvent(t) {
  return pulse(t, CYCLES.dim, 70, 78, 2.2);
}

// overall sun multiplier
export function sunFactor(t) {
  return (1 - 0.38 * cloudCover(t)) * (1 - 0.45 * dimEvent(t));
}

// lighthouse lamp on?
export function lighthouseOn(t) {
  return dimEvent(t) > 0.25 ? 1 : 0;
}

// ---- departing boat schedule (period CYCLES.boat) ----
// returns { phase, u } where u in 0..1 is progress along the out-and-back path
export function boatSchedule(t) {
  const local = ((t % CYCLES.boat) + CYCLES.boat) % CYCLES.boat;
  // moored 0..50, outbound 50..58, loop 58..66, inbound 66..72
  if (local < 50) return { phase: 'moored', u: 0, local };
  if (local < 58) return { phase: 'out', u: (local - 50) / 8, local };
  if (local < 66) return { phase: 'loop', u: (local - 58) / 8, local };
  return { phase: 'back', u: (local - 66) / 6, local };
}

// ---- cat schedule ----
// out window: local in [22,24) u [0,6) of the 24s cycle (rain lightens then)
export function catSchedule(t) {
  const local = ((t % CYCLES.cat) + CYCLES.cat) % CYCLES.cat;
  const cycleIdx = Math.floor(t / CYCLES.cat);
  const out = local >= 22 || local < 6;
  // time since window start (window starts at local 22)
  const since = local >= 22 ? local - 22 : local + 2;
  return { out, since, cycleIdx, local };
}

// distant boat pass: returns x position or null
export function distantBoatState(t) {
  const local = ((t % CYCLES.distantBoat) + CYCLES.distantBoat) % CYCLES.distantBoat;
  if (local > 14) return null;
  return { u: local / 14, dir: Math.floor(t / CYCLES.distantBoat) % 2 === 0 ? 1 : -1 };
}

// ---- departing boat path (shared by boats.js and dock.js wake effects) ----
const BOAT_PATH = [
  [11.9, -12.2], [8, -13.6], [3, -14.4], [-1.5, -15.4], [-4.8, -17.0],
  [-6.5, -19.5], [-5, -22], [0, -23], [5.5, -21.8], [8.5, -19.8],
  [6, -18.9], [2, -19.2], [-2.5, -18.9], [-5.2, -17.4], [-3.5, -15.8],
  [1, -14.8], [6, -13.8], [11.9, -12.2]
];
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
export function boatPathAt(u) {
  const n = BOAT_PATH.length - 1;
  const f = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const p0 = BOAT_PATH[Math.max(0, i - 1)];
  const p1 = BOAT_PATH[i];
  const p2 = BOAT_PATH[i + 1];
  const p3 = BOAT_PATH[Math.min(n, i + 2)];
  return {
    x: catmull(p0[0], p1[0], p2[0], p3[0], t),
    z: catmull(p0[1], p1[1], p2[1], p3[1], t)
  };
}
export function boatPathTangent(u) {
  const e = 0.004;
  const a = boatPathAt(clamp(u - e, 0, 1));
  const b = boatPathAt(clamp(u + e, 0, 1));
  const dx = b.x - a.x, dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}
// signed wake rock influence of the departing boat at a world position
export function wakeRock(T, x, z) {
  const s = boatSchedule(T);
  if (s.phase === 'moored') return 0;
  const p = boatPathAt(s.u);
  const d = Math.hypot(p.x - x, p.z - z);
  const att = Math.exp(-d * 0.20);
  return att * (0.55 * Math.sin(T * 2.4 - d * 0.85) + 0.25);
}

// slow ambient sway helper
export function sway(t, freq, phase) {
  return Math.sin(t * freq + phase);
}
