// tour.js — the built-in 60 s camera sequence ("tour"): eleven shots, cuts between them.
import * as THREE from 'three';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// pos: [from, to]. tgt: [from, to] for a fixed look-at, or ['boat' | 'gull' | 'cat', [x,y,z]?, k?, lift?] to follow a
// moving subject (optionally biased k toward a fixed point, lifted by `lift` metres).
export const SHOTS = [
  { t0: 0.0, t1: 6.5, name: '远景・港外から', pos: [[54, 36, 64], [42, 26, 48]], tgt: [[-2, 0, -3], [-3, 0.5, -3]] },
  { t0: 6.5, t1: 11.5, name: '中景・堤岸を横移動', pos: [[3.2, 4.5, 8.3], [-3.2, 3.9, 7.7]], tgt: [[-7.2, 1.0, -1.2], [-8.6, 1.0, -3.2]] },
  { t0: 11.5, t1: 17.0, name: '特写・係船柱のウミネコ', pos: [[-8.6, 2.95, 5.4], [-9.7, 2.7, 4.5]], tgt: ['gull', null, 0, 0.05], lag: 0.16 },
  { t0: 17.0, t1: 21.5, name: '中景・楽器ケースと傘', pos: [[-9.2, 3.0, 6.6], [-10.0, 2.5, 5.6]], tgt: [[-12.3, 1.85, 5.0], [-12.3, 1.8, 5.0]] },
  { t0: 21.5, t1: 24.0, name: '特写・操舵室（海図・雨具）', pos: [[-6.75, 1.85, 0.45], [-6.8, 1.75, 0.2]], tgt: [[-6.9, 1.3, -2.0], [-6.85, 1.3, -2.05]] },
  { t0: 24.0, t1: 27.0, name: '特写・操舵室（操舵席）', pos: [[-8.5, 1.82, -1.25], [-8.0, 1.78, -1.6]], tgt: [[-5.6, 1.3, -1.5], [-5.6, 1.3, -1.5]] },
  { t0: 27.0, t1: 33.0, name: '特写・舢板の下の猫', pos: [[11.6, 1.75, 12.1], [12.9, 2.1, 14.9]], tgt: ['cat', null, 0, 0.14], lag: 0.3, ease: [0.5, 1.0] },
  { t0: 33.0, t1: 38.5, name: '中景・海からの風', pos: [[7.6, 4.7, 21.2], [5.6, 4.3, 20.2]], tgt: [[-6, 2.6, 3], [-7, 2.6, 2]] },
  { t0: 38.5, t1: 43.5, name: '中景・倉庫のシャッター', pos: [[-8.3, 3.0, 13.3], [-10.3, 2.85, 12.7]], tgt: [[-16, 2.6, 11.2], [-17, 2.7, 11.0]] },
  { t0: 43.5, t1: 48.0, name: '中景・待合室のガラス', pos: [[-11.4, 3.4, 5.9], [-11.7, 3.3, 0.5]], tgt: [[-18, 2.6, 3.3], [-18, 2.6, 1.5]] },
  { t0: 48.0, t1: 53.5, name: '中景・岸壁の断面', pos: [[27, 2.6, -0.5], [25.5, -1.5, -3.2]], tgt: [[10, 0.3, -2.5], [10, -2.5, -4]] },
  { t0: 53.5, t1: 60.0, name: '遠景・出港する漁船', pos: [[13, 6.5, -1.5], [30, 20, 14]], tgt: ['boat', [2.75, 3.2, -11.25], 0.32], lag: 0.35 },
];
export const TOUR_DURATION = 60;

const _t = new THREE.Vector3(), _f = new THREE.Vector3();
export function tourCamera(t, camera, ctx) {
  let sh = SHOTS[SHOTS.length - 1];
  for (const s of SHOTS) if (t >= s.t0 && t < s.t1) { sh = s; break; }
  const u = Math.min(1, Math.max(0, (t - sh.t0) / (sh.t1 - sh.t0)));
  const e = sh.ease ? sstep(sh.ease[0], sh.ease[1], u) : 0.5 * u + 0.5 * sstep(0, 1, u);
  const L = (a, b) => a + (b - a) * e;
  camera.position.set(L(sh.pos[0][0], sh.pos[1][0]), L(sh.pos[0][1], sh.pos[1][1]), L(sh.pos[0][2], sh.pos[1][2]));
  if (typeof sh.tgt[0] === 'string') {
    _t.copy(ctx[sh.tgt[0]]);
    if (sh.tgt[1]) _t.lerp(_f.set(sh.tgt[1][0], sh.tgt[1][1], sh.tgt[1][2]), sh.tgt[2]);
    if (sh.tgt[3]) _t.y += sh.tgt[3];
  } else {
    _t.set(L(sh.tgt[0][0], sh.tgt[1][0]), L(sh.tgt[0][1], sh.tgt[1][1]), L(sh.tgt[0][2], sh.tgt[1][2]));
  }
  // damped follow expressed in time, so every frame rate gives the same framing
  const st = tourCamera._st || (tourCamera._st = { t: -1, sh: null, v: new THREE.Vector3() });
  if (st.t < 0 || t < st.t || t - st.t > 1.0 || sh !== st.sh) st.v.copy(_t);
  else st.v.lerp(_t, 1 - Math.exp(-(t - st.t) / (sh.lag ?? 0.05)));
  st.t = t; st.sh = sh;
  camera.lookAt(st.v);
  tourCamera._look = st.v;
  camera.updateMatrixWorld(true);
}
export function resetTour() { tourCamera._st = null; }
