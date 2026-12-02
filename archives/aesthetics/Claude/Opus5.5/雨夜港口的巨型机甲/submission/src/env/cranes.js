// Ship-to-shore container cranes (merged geometry), lamps and aviation lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

export function boxG(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  _q.setFromEuler(new THREE.Euler(rx, ry, rz));
  _m.compose(_v.set(x, y, z), _q, _s);
  g.applyMatrix4(_m);
  return g;
}
// beam between two points with square section s
export function beam(a, b, s, s2 = s) {
  const d = new THREE.Vector3().subVectors(b, a);
  const L = d.length();
  const g = new THREE.BoxGeometry(s, L, s2);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, _s));
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Build one crane in local coords (origin = quay level at waterside rail centre; +z seaward)
// boomAngle: 0 = lowered (horizontal), negative raises
export function buildCrane({ boomAngle = 0, trolleyZ = 28, hoistY = 14, withBox = false, boxColor = 0x8a2a1c } = {}) {
  const steel = [], dark = [], glass = [], lampsEm = [], red = [], white = [];
  const floods = []; // {p, dir}
  const aviation = [];
  const H = 45;      // girder underside height above quay
  const gx = 9.5;    // leg half spacing (x)
  // legs
  for (const x of [-gx, gx]) for (const z of [0, -30]) {
    steel.push(boxG(2.6, H + 1, 2.6, x, (H + 1) / 2, z));
    dark.push(boxG(5.5, 2.2, 3.4, x, 1.1, z)); // bogie
    for (const dz of [-1.2, 1.2]) dark.push(boxG(1.0, 1.0, 1.0, x, 0.5, z + dz));
  }
  // sill beams + side frame beams + braces
  for (const x of [-gx, gx]) {
    steel.push(boxG(1.8, 2.4, 32, x, 2.8, -15));
    steel.push(boxG(2.0, 2.6, 32.6, x, H - 1.5, -15));
    steel.push(boxG(1.6, 1.8, 30, x, 22, -15));
    steel.push(beam(V(x, 22, 0), V(x, H - 2.5, -15), 1.3));
    steel.push(beam(V(x, 22, -30), V(x, H - 2.5, -15), 1.3));
    steel.push(beam(V(x, 4, 0), V(x, 21, -15), 1.1));
    steel.push(beam(V(x, 4, -30), V(x, 21, -15), 1.1));
  }
  // portal cross beams (along x)
  steel.push(boxG(2 * gx + 2.6, 3.0, 2.4, 0, H - 1.5, 0));
  steel.push(boxG(2 * gx + 2.6, 3.0, 2.4, 0, H - 1.5, -30));
  steel.push(boxG(2 * gx + 2.6, 2.0, 1.8, 0, 26, -30));
  // main girders (backreach part, fixed) z: -56 .. 2
  for (const x of [-4.4, 4.4]) {
    steel.push(boxG(1.8, 3.4, 58, x, H + 1.7, -27));
    dark.push(boxG(0.3, 0.3, 58, x + (x > 0 ? -0.9 : 0.9), H + 3.5, -27)); // rails
  }
  for (let z = -54; z <= 0; z += 9) steel.push(boxG(8.8, 1.0, 1.0, 0, H + 2.9, z));
  // walkway railings
  for (const x of [-5.6, 5.6]) { dark.push(boxG(0.1, 0.1, 58, x, H + 4.6, -27)); dark.push(boxG(0.08, 1.1, 0.08, x, H + 4.0, -27)); }
  // machinery house
  steel.push(boxG(13, 8, 16, 0, H + 7.5, -45));
  white.push(boxG(13.2, 0.6, 16.2, 0, H + 11.8, -45));
  for (let i = 0; i < 4; i++) glass.push(boxG(0.1, 1.0, 1.8, 6.56, H + 7, -51 + i * 3.6));
  // apex A-frame
  const apexY = 84, apexZ = -11;
  for (const s of [-1, 1]) {
    steel.push(beam(V(s * 4.6, H + 3.4, 1.5), V(s * 3.2, apexY, apexZ), 1.7));
    steel.push(beam(V(s * 4.6, H + 3.4, -24), V(s * 3.2, apexY, apexZ), 1.7));
    steel.push(beam(V(s * 4.6, H + 15, -4.5), V(s * 4.3, H + 15, -18), 0.9));
  }
  steel.push(boxG(8.4, 2.0, 2.2, 0, apexY, apexZ));
  aviation.push(V(0, apexY + 1.6, apexZ));
  // backstays
  for (const s of [-1, 1]) steel.push(beam(V(s * 3.2, apexY, apexZ), V(s * 4.4, H + 3.4, -55), 0.7));
  // boom (pivot at y=H+1.7, z=2)
  const boom = [];
  const boomDark = [];
  const boomLen = 60;
  for (const x of [-4.4, 4.4]) boom.push(boxG(1.8, 3.2, boomLen, x, 0, boomLen / 2));
  for (let z = 4; z <= boomLen - 2; z += 8) boom.push(boxG(8.8, 1.0, 1.0, 0, 1.0, z));
  boomDark.push(boxG(0.3, 0.3, boomLen, -3.5, 1.8, boomLen / 2), boxG(0.3, 0.3, boomLen, 3.5, 1.8, boomLen / 2));
  // red/white boom tip bands
  const tipBands = [];
  for (let i = 0; i < 4; i++) tipBands.push(boxG(9.2, 3.4, 1.4, 0, 0, boomLen - 1 - i * 1.4));
  const pivot = V(0, H + 1.7, 2);
  const rot = new THREE.Matrix4().makeRotationX(boomAngle);
  const toWorld = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(rot);
  for (const g of boom) { g.applyMatrix4(toWorld); steel.push(g); }
  for (const g of boomDark) { g.applyMatrix4(toWorld); dark.push(g); }
  tipBands.forEach((g, i) => { g.applyMatrix4(toWorld); (i % 2 ? white : red).push(g); });
  const boomPt = (z, y = 0) => new THREE.Vector3(0, y, z).applyMatrix4(toWorld);
  // forestays from apex to boom
  for (const s of [-1, 1]) {
    steel.push(beam(V(s * 3.2, apexY, apexZ), boomPt(24).add(V(s * 4.4, 1.5, 0)), 0.6));
    steel.push(beam(V(s * 3.2, apexY, apexZ), boomPt(boomLen - 2).add(V(s * 4.4, 1.5, 0)), 0.6));
  }
  aviation.push(boomPt(boomLen + 0.2, 2.2));
  // floodlights under the boom and portal
  const floodLocal = [];
  if (boomAngle > -0.3) {
    for (const z of [14, 32, 50]) floodLocal.push({ p: boomPt(z, -2.2), dir: V(0, -1, 0.05).normalize() });
  } else {
    floodLocal.push({ p: V(0, H - 3.5, 3.5), dir: V(0, -0.9, 0.4).normalize() });
  }
  floodLocal.push({ p: V(-gx, H - 3.5, -31.6), dir: V(0, -0.9, -0.35).normalize() });
  floodLocal.push({ p: V(gx, H - 3.5, -31.6), dir: V(0, -0.9, -0.35).normalize() });
  floodLocal.push({ p: V(0, H - 0.5, -15), dir: V(0, -1, 0) });
  for (const f of floodLocal) {
    lampsEm.push(boxG(1.6, 0.35, 1.0, f.p.x, f.p.y, f.p.z));
    dark.push(boxG(1.9, 0.6, 1.3, f.p.x, f.p.y + 0.4, f.p.z));
    floods.push(f);
  }
  // trolley + cabin + spreader (only when boom lowered)
  let spreaderTop = null;
  if (boomAngle > -0.3) {
    const tp = boomPt(trolleyZ, -1.0);
    dark.push(boxG(10, 3.2, 8, tp.x, tp.y, tp.z));
    steel.push(boxG(3.4, 3.4, 4.2, tp.x + 2.2, tp.y - 4.4, tp.z + 1.0));
    glass.push(boxG(3.5, 1.6, 4.3, tp.x + 2.2, tp.y - 4.6, tp.z + 1.0));
    const sy = hoistY;
    for (const dx of [-3.5, 3.5]) for (const dz of [-0.9, 0.9]) dark.push(beam(V(tp.x + dx * 0.6, tp.y - 1.5, tp.z + dz), V(tp.x + dx, sy + 1.2, tp.z + dz), 0.12));
    dark.push(boxG(12.4, 0.9, 2.7, tp.x, sy + 0.5, tp.z));
    spreaderTop = { p: V(tp.x, sy, tp.z), withBox };
  }
  // stairs suggestion on one leg (zig-zag)
  for (let i = 0; i < 8; i++) {
    const y = 4 + i * 5;
    steel.push(beam(V(gx + 2.0, y, -1.5 - (i % 2) * 2.5), V(gx + 2.0, y + 5, -1.5 - ((i + 1) % 2) * 2.5), 0.25, 1.1));
  }
  const merge = (arr) => arr.length ? mergeGeometries(arr.map(g => g.index ? g.toNonIndexed() : g)) : null;
  return {
    steel: merge(steel), dark: merge(dark), glass: merge(glass), lamps: merge(lampsEm), red: merge(red), white: merge(white),
    floods, aviation, spreaderTop,
  };
}
