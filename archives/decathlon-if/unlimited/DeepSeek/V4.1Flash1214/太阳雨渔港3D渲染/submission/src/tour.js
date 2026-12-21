import * as THREE from '../vendor/three/three.module.min.js';
import { TAU, clamp, lerp, smooth01, easeInOut, easeOut, mod } from './utils.js';
import { catSample, rampYAt } from './life.js';

export const TOUR_DURATION = 60.0;

const GULL_TAKE = 12.5;
const GULL_PERCH = new THREE.Vector3(3.82, 2.025, 4.42);
const GULL_ORBIT = { cx: 2.5, cz: 2.9, rx: 2.9, rz: 2.4, y: 4.0, speed: 0.42, dir: 1, phase: 1.0, bob: 0.35 };

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function orbitPosJS(st, t, out) {
  const a = st.phase + st.dir * st.speed * t;
  const cx = st.cx + Math.sin(t * 0.07 + st.phase) * 0.9;
  const cz = st.cz + Math.cos(t * 0.055 + st.phase * 1.3) * 0.8;
  out.set(
    cx + Math.cos(a) * st.rx,
    st.y + Math.sin(t * 0.45 + st.phase * 2.1) * st.bob + Math.sin(a * 2.0 + st.phase) * 0.25,
    cz + Math.sin(a) * st.rz
  );
  return out;
}

function gullPosAt(t, out) {
  const perch = _v2.copy(GULL_PERCH);
  perch.y += Math.sin(t * 1.15 + 0.3) * 0.03 * 0.0; // (kept steady; tiny mismatch invisible)
  if (t <= GULL_TAKE) return out.copy(perch);
  const k = easeOut(clamp((t - GULL_TAKE) / 1.9, 0, 1));
  orbitPosJS(GULL_ORBIT, t, out);
  out.y += Math.sin(k * Math.PI) * 1.15 + k * 0.2;
  out.x = lerp(perch.x, out.x, k);
  out.z = lerp(perch.z, out.z, k);
  return out;
}

/* Camera shot list. Each shot has keyed positions/targets interpolated smoothly. */
const SHOTS = [
  {
    name: 'wide-harbor', t0: 0.0, t1: 5.8,
    keys: [
      { u: 0.0, pos: [18.6, 14.2, 22.4], target: [-0.4, 1.0, -0.8], fov: 36 },
      { u: 1.0, pos: [14.2, 10.9, 17.6], target: [0.3, 1.15, -0.9], fov: 36 },
    ],
  },
  {
    name: 'quay-dolly', t0: 5.8, t1: 11.3,
    keys: [
      { u: 0.0, pos: [9.6, 3.35, 9.1], target: [2.3, 1.35, 1.0], fov: 39 },
      { u: 0.5, pos: [6.1, 3.0, 8.3], target: [0.2, 1.3, 0.2], fov: 39 },
      { u: 1.0, pos: [2.55, 2.72, 7.55], target: [-1.9, 1.25, -0.3], fov: 39 },
    ],
  },
  {
    name: 'gull-closeup', t0: 11.3, t1: 16.0, followGull: true,
    keys: [
      { u: 0.0, pos: [6.95, 2.72, 7.05], fov: 33 },
      { u: 0.36, pos: [5.82, 2.36, 5.95], fov: 32 },
      { u: 0.44, pos: [5.88, 3.3, 6.2], fov: 33 },
      { u: 0.52, pos: [6.15, 4.35, 6.45], fov: 33.5 },
      { u: 0.74, pos: [6.7, 4.55, 6.8], fov: 35 },
      { u: 1.0, pos: [7.2, 4.7, 7.0], fov: 36 },
    ],
  },
  {
    name: 'cases-umbrella', t0: 16.0, t1: 21.0,
    keys: [
      { u: 0.0, pos: [-0.25, 2.72, 12.8], target: [1.15, 1.25, 6.3], fov: 35 },
      { u: 0.5, pos: [0.0, 2.46, 11.9], target: [1.3, 1.18, 6.1], fov: 34.5 },
      { u: 1.0, pos: [0.25, 2.22, 11.05], target: [1.4, 1.12, 5.95], fov: 33.5 },
    ],
  },
  {
    name: 'cat-closeup', t0: 21.0, t1: 25.4, followCat: true,
    keys: [
      { u: 0.0, off: [2.05, 0.58, 1.9], look: [0.0, 0.24, 0.0], fov: 33 },
      { u: 0.45, off: [1.62, 0.48, 1.48], look: [0.0, 0.25, 0.0], fov: 32 },
      { u: 1.0, off: [2.05, 0.65, 1.92], look: [0.0, 0.24, 0.0], fov: 33 },
    ],
  },
  {
    name: 'gust-pan', t0: 25.4, t1: 31.5,
    keys: [
      { u: 0.0, pos: [11.4, 4.6, 11.0], target: [7.9, 4.0, 6.6], fov: 38 },
      { u: 0.36, pos: [8.8, 4.3, 11.2], target: [3.4, 3.0, 6.9], fov: 38 },
      { u: 0.66, pos: [2.6, 3.75, 9.6], target: [-2.8, 3.0, 7.0], fov: 39 },
      { u: 0.84, pos: [-0.95, 3.05, 6.95], target: [-7.15, 2.92, 6.72], fov: 41.5 },
      { u: 1.0, pos: [-0.95, 3.05, 6.95], target: [-7.15, 2.92, 6.72], fov: 41.5 },
    ],
  },
  {
    name: 'cabin-closeup', t0: 31.5, t1: 36.4,
    keys: [
      { u: 0.0, pos: [9.0, 2.0, 2.92], target: [5.4, 1.27, 2.95], fov: 35 },
      { u: 0.5, pos: [8.4, 1.65, 2.94], target: [5.05, 1.12, 2.94], fov: 33 },
      { u: 1.0, pos: [7.95, 1.4, 2.98], target: [4.72, 1.03, 2.95], fov: 30.5 },
    ],
  },
  {
    name: 'warehouse-interior', t0: 36.4, t1: 41.4,
    keys: [
      { u: 0.0, pos: [-4.02, 2.68, -1.02], target: [-7.8, 2.3, -3.1], fov: 46 },
      { u: 0.5, pos: [-4.16, 2.45, -2.05], target: [-7.7, 2.22, -3.1], fov: 46 },
      { u: 1.0, pos: [-4.2, 2.28, -2.92], target: [-7.45, 2.12, -3.15], fov: 45 },
    ],
  },
  {
    name: 'waiting-glass', t0: 41.4, t1: 45.9,
    keys: [
      { u: 0.0, pos: [-3.35, 2.34, 1.72], target: [-8.8, 2.16, 1.95], fov: 40 },
      { u: 0.5, pos: [-3.45, 2.23, 2.14], target: [-8.8, 2.1, 2.0], fov: 40 },
      { u: 1.0, pos: [-3.55, 2.14, 2.56], target: [-8.4, 2.08, 2.15], fov: 39 },
    ],
  },
  {
    name: 'underwater-section', t0: 45.9, t1: 50.0,
    keys: [
      { u: 0.0, pos: [15.6, 2.5, 5.4], target: [9.7, -0.45, -0.7], fov: 35 },
      { u: 0.55, pos: [13.6, 0.55, 3.9], target: [9.7, -0.8, 0.1], fov: 37 },
      { u: 1.0, pos: [12.25, -0.28, 3.15], target: [9.5, -0.9, 0.35], fov: 38 },
    ],
  },
  {
    name: 'lighthouse', t0: 50.0, t1: 54.5,
    keys: [
      { u: 0.0, pos: [6.8, 4.2, 1.4], target: [-1.1, 2.55, -6.2], fov: 37.5 },
      { u: 0.5, pos: [5.6, 3.55, 0.2], target: [-1.35, 2.55, -6.35], fov: 37.5 },
      { u: 1.0, pos: [4.45, 3.0, -0.8], target: [-1.45, 2.5, -6.4], fov: 37 },
    ],
  },
  {
    name: 'tour-boat-wide', t0: 54.5, t1: 60.0, followBoat: true,
    keys: [
      { u: 0.0, pos: [13.3, 4.6, 7.1], off: [0.2, 1.0, 0.1], fov: 38 },
      { u: 0.38, pos: [13.15, 5.7, 7.55], off: [0.3, 0.95, 0.0], fov: 38 },
      { u: 0.72, pos: [12.9, 7.4, 8.2], off: [0.45, 0.8, -0.35], fov: 38.5 },
      { u: 1.0, pos: [12.6, 9.3, 8.8], off: [0.5, 0.65, -0.6], fov: 39 },
    ],
  },
];

function interpKeys(keys, u) {
  if (u <= keys[0].u) return { a: keys[0], b: keys[0], k: 0 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (u <= b.u) return { a, b, k: smooth01((u - a.u) / (b.u - a.u)) };
  }
  const last = keys[keys.length - 1];
  return { a: last, b: last, k: 0 };
}

/**
 * Evaluate the tour camera at internal time t (seconds).
 * S is used only for the tour boat's analytic route.
 */
export function tourCamera(t, S, out) {
  t = clamp(t, 0, TOUR_DURATION - 1e-6);
  let shot = SHOTS[SHOTS.length - 1];
  for (const s of SHOTS) { if (t >= s.t0 && t < s.t1) { shot = s; break; } }
  const u = clamp((t - shot.t0) / (shot.t1 - shot.t0), 0, 1);
  const pos = out.pos, target = out.target;
  let fov = 36;
  const r = interpKeys(shot.keys, u);
  if (shot.followCat) {
    const smpCat = catSample(t);
    const cp = _v1.set(smpCat.x, (smpCat.z >= 4.04 ? 1.2 : rampYAt(smpCat.z)) + 0.012, smpCat.z);
    pos.set(cp.x + lerp(r.a.off[0], r.b.off[0], r.k), cp.y + lerp(r.a.off[1], r.b.off[1], r.k), cp.z + lerp(r.a.off[2], r.b.off[2], r.k));
    target.set(cp.x + lerp(r.a.look[0], r.b.look[0], r.k), cp.y + lerp(r.a.look[1], r.b.look[1], r.k), cp.z + lerp(r.a.look[2], r.b.look[2], r.k));
    fov = lerp(r.a.fov, r.b.fov, r.k);
  } else if (shot.followGull) {
    pos.set(lerp(r.a.pos[0], r.b.pos[0], r.k), lerp(r.a.pos[1], r.b.pos[1], r.k), lerp(r.a.pos[2], r.b.pos[2], r.k));
    gullPosAt(t, target);
    // gentle target blend to keep the bollard framed before take-off
    fov = lerp(r.a.fov, r.b.fov, r.k);
  } else if (shot.followBoat) {
    const info = S.boatOut ? S.boatOut.voyage.at(t) : null;
    const bp = info && info.active ? info.pos : _v2.set(5.4, 0, 2.95);
    pos.set(lerp(r.a.pos[0], r.b.pos[0], r.k), lerp(r.a.pos[1], r.b.pos[1], r.k), lerp(r.a.pos[2], r.b.pos[2], r.k));
    target.set(bp.x + lerp(r.a.off[0], r.b.off[0], r.k), bp.y + lerp(r.a.off[1], r.b.off[1], r.k), bp.z + lerp(r.a.off[2], r.b.off[2], r.k));
    fov = lerp(r.a.fov, r.b.fov, r.k);
  } else {
    pos.set(lerp(r.a.pos[0], r.b.pos[0], r.k), lerp(r.a.pos[1], r.b.pos[1], r.k), lerp(r.a.pos[2], r.b.pos[2], r.k));
    target.set(lerp(r.a.target[0], r.b.target[0], r.k), lerp(r.a.target[1], r.b.target[1], r.k), lerp(r.a.target[2], r.b.target[2], r.k));
    fov = lerp(r.a.fov, r.b.fov, r.k);
  }
  out.pos.copy(pos); out.target.copy(target); out.fov = fov;
  return out;
}

export { SHOTS };
