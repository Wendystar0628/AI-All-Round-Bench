// buildings.js — fishery co-op warehouse (half-raised shutter, furnished interior, light shafts),
// waiting room (floor-to-ceiling glass), lighthouse, and the sun-beam volumes
import * as THREE from 'three';
import { Batch, rng, tint, subUV } from './geo.js';
import { toonMat, LAYER, GLSL_COMMON, sharedUniforms, lin } from './core.js';
import { L } from './layout.js';
import { C, fishBox, crate, bucket, coil } from './parts.js';

export function addBuildingMaterials(M, T) {
  T.siding.repeat.set(7, 1);
  M.siding = toonMat({ vertexColors: true, map: T.siding, defines: { STAIN: 1 }, stainCol: 0x9a7a60, stain: 0.13, wet: 0 });
  M.roof = toonMat({ vertexColors: true, defines: { STAIN: 1, WASH: 1 }, stainCol: 0x8a5234, stain: 0.5, wet: 0, spec: 0.25, shin: 30 });
  M.whFloor = toonMat({ noCloud: true, vertexColors: true, defines: { GROUND: 1, FLOOR: 1, NUM_PUDDLES: 12 }, wet: 0, fog: 0.6 });
  M.whCeil = toonMat({ noCloud: true, vertexColors: true, defines: { CAUSTIC: 1 }, localCaustic: 0.6, wet: 0 });
  M.whSign = toonMat({ map: T.whSign, wet: 0 });
  M.waitSign = toonMat({ map: T.waitSign, wet: 0 });
  M.blackboard = toonMat({ noCloud: true, map: T.blackboard, wet: 0, fill: 0.12 });
  M.timetable = toonMat({ noCloud: true, map: T.timetable, wet: 0, fill: 0.1 });
  M.posters = toonMat({ noCloud: true, map: T.posters, wet: 0, fill: 0.1 });
  M.calendar = toonMat({ noCloud: true, map: T.calendar, wet: 0, fill: 0.1 });
  M.dial = toonMat({ noCloud: true, map: T.dial, wet: 0, fill: 0.1 });
  M.clock = toonMat({ noCloud: true, map: T.clock, wet: 0, fill: 0.1 });
  M.inside = toonMat({ noCloud: true, vertexColors: true, fill: 0.2, wet: 0 });
  M.lhLamp = toonMat({ color: 0xfff2c8, emissive: 0x000000, wet: 0 });
  M.lhGlass = toonMat({ color: 0xd8f0f2, transparent: true, opacity: 0.2, side: THREE.DoubleSide, defines: { GLASS: 1 }, wet: 0, depthWrite: false });
}

// wall along an axis with rectangular openings; y values are absolute
function wallOpen(B, axis, fixed, a0, a1, y0, y1, t, ops, k, c, glassK = 'glass') {
  const mk = (u0, u1, v0, v1, cc = c) => {
    if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return;
    const len = u1 - u0, h = v1 - v0;
    B.box(axis === 'x' ? len : t, h, axis === 'x' ? t : len, { p: axis === 'x' ? [(u0 + u1) / 2, (v0 + v1) / 2, fixed] : [fixed, (v0 + v1) / 2, (u0 + u1) / 2], c: cc, k });
  };
  let cur = a0;
  for (const o of ops.slice().sort((p, q) => p.a0 - q.a0)) {
    mk(cur, o.a0, y0, y1);
    mk(o.a0, o.a1, y0, o.y0); mk(o.a0, o.a1, o.y1, y1);
    if (o.glass) B.plane(o.a1 - o.a0, o.y1 - o.y0, { p: axis === 'x' ? [(o.a0 + o.a1) / 2, (o.y0 + o.y1) / 2, fixed] : [fixed, (o.y0 + o.y1) / 2, (o.a0 + o.a1) / 2], ry: axis === 'x' ? 0 : Math.PI / 2, k: glassK });
    if (o.frame) { mk(o.a0, o.a1, o.y0, o.y0 + 0.05, o.frame); mk(o.a0, o.a1, o.y1 - 0.05, o.y1, o.frame); }
    cur = o.a1;
  }
  mk(cur, a1, y0, y1);
}

// ---------- sun beams ----------
const BEAM_VS = /* glsl */`
varying float vT; varying vec3 vWp;
uniform vec3 uBeamDir;
void main() {
  vec3 lp = position + uBeamDir * uv.y * uv.x;
  vec4 wp = modelMatrix * vec4(lp, 1.0);
  vWp = wp.xyz; vT = uv.x;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BEAM_FS = /* glsl */`
layout(location = 1) out highp vec4 gNormal;
varying float vT; varying vec3 vWp;
uniform vec3 uColor; uniform float uAmt; uniform float uFadeIn;
${GLSL_COMMON}
void main() {
  float cl = cloudShadow(vWp);
  float a = uAmt * (1.0 - 0.5 * vT) * uSunVis * (1.0 - 0.75 * cl) * uFadeIn;
  gl_FragColor = vec4(uColor, a);
  gNormal = vec4(0.0);
}`;
const _bd = new THREE.Vector3();
export class Beam {
  // corners: 4 window corners (world or local), dir: light travel direction (same space), floorY: where the beam ends
  constructor(corners, dir, floorY, amt = 0.085, col = 0xffe6a8) {
    const pos = [], uv = [], idx = [];
    const d = dir.clone().normalize();
    const end = corners.map(c => { const t = (c[1] - floorY) / Math.max(1e-3, -d.y); return [c[0] + d.x * t, floorY, c[2] + d.z * t]; });
    const len = corners.map((c, i) => Math.hypot(end[i][0] - c[0], end[i][1] - c[1], end[i][2] - c[2]));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, b = i * 4;
      pos.push(...corners[i], ...corners[j], ...end[j], ...end[i]);
      uv.push(0, len[i], 0, len[j], 1, len[j], 1, len[i]);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.dirLocal = d.clone();
    this.mat = new THREE.ShaderMaterial({
      uniforms: sharedUniforms({ uBeamDir: { value: d.clone() }, uColor: { value: lin(col) }, uAmt: { value: amt }, uFadeIn: { value: 1 } }),
      vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.layers.set(LAYER.NOREFL); this.mesh.renderOrder = 4; this.mesh.frustumCulled = false;
  }
  // keep the beam pointing along the (world) sun direction when its parent rotates
  syncWorldDir(worldDir, parentMatrixWorld) {
    _bd.copy(worldDir).transformDirection(new THREE.Matrix4().copy(parentMatrixWorld).invert());
    this.mat.uniforms.uBeamDir.value.copy(_bd);
  }
}

export function buildBuildings(scene, M, T) {
  const B = new Batch('buildings');
  const R = rng(9001);
  const beams = [];
  const sunTravel = U_SUN_TRAVEL();
  const F = L.QY + 0.03;

  // ================= warehouse =================
  {
    const X0 = -19.95, X1 = -13.5, Z0 = 8.0, Z1 = 15.0, EH = 4.0, RH = 5.5, t = 0.12, WC = 0xc7d9da, BASE = 0x7f9aa6;
    const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    B.plane(X1 - X0, Z1 - Z0, { p: [cx, F, cz], r: [-Math.PI / 2, 0, 0], k: 'whFloor', c: 0xc2cbc8 });
    const wy0 = F, wy1 = F + EH;
    // walls
    wallOpen(B, 'z', X1 - t / 2, Z0, Z1, wy0, wy1, t, [{ a0: 9.4, a1: 13.4, y0: F, y1: F + 3.3 }], 'siding', WC);
    wallOpen(B, 'x', Z1 - t / 2, X0, X1, wy0, wy1, t, [
      { a0: -18.9, a1: -16.6, y0: F, y1: F + 2.5 }, { a0: -19.4, a1: -18.2, y0: F + 2.85, y1: F + 3.45, glass: true },
      { a0: -17.5, a1: -16.3, y0: F + 2.85, y1: F + 3.45, glass: true }, { a0: -15.6, a1: -14.4, y0: F + 2.85, y1: F + 3.45, glass: true }], 'siding', WC);
    wallOpen(B, 'z', X0 + t / 2, Z0, Z1, wy0, wy1, t, [{ a0: 9.3, a1: 10.7, y0: F + 2.85, y1: F + 3.45, glass: true }, { a0: 12.3, a1: 13.7, y0: F + 2.85, y1: F + 3.45, glass: true }], 'siding', WC);
    wallOpen(B, 'x', Z0 + t / 2, X0, X1, wy0, wy1, t, [{ a0: -17.6, a1: -16.4, y0: F + 1.3, y1: F + 2.3, glass: true }], 'siding', WC);
    // base band
    B.box(0.03, 0.9, 1.4, { p: [X1 + 0.015, F + 0.45, Z0 + 0.7], c: BASE, k: 'siding' });
    B.box(0.03, 0.9, 1.6, { p: [X1 + 0.015, F + 0.45, Z1 - 0.8], c: BASE, k: 'siding' });
    // gables
    for (const gx of [X1 - t / 2, X0 + t / 2]) B.prism([[Z0, wy1], [Z1, wy1], [cz, F + RH]], t, { p: [gx, 0, 0], r: [0, -Math.PI / 2, 0], k: 'siding', c: WC });
    // roof slabs + inner ceilings with caustics
    const th = Math.atan2(RH - EH, 3.5), sl = Math.hypot(3.85, (RH - EH) * 3.85 / 3.5);
    for (const s of [1, -1]) {
      B.box(X1 - X0 + 0.6, 0.1, sl, { p: [cx, F + EH + (RH - EH) / 2 - 0.06, cz + s * 1.925], r: [s * th, 0, 0], k: 'roof', c: 0x6f9ab0 });
      B.plane(X1 - X0 - 0.1, 3.45, { p: [cx, F + EH + (RH - EH) / 2 - 0.13, cz + s * 1.75], r: [Math.PI / 2 + s * th, 0, 0], k: 'whCeil', c: 0xd9e2e0 });
    }
    B.box(X1 - X0 + 0.66, 0.14, 0.34, { p: [cx, F + RH + 0.02, cz], k: 'roof', c: 0x5f879c });
    // roof beams
    for (const z of [9.6, 11.5, 13.4]) B.box(X1 - X0 - 0.2, 0.16, 0.12, { p: [cx, F + EH + 0.1, z], c: 0x8a9298, k: 'matte' });
    // half-raised shutter
    for (let i = 0; i < 13; i++) B.box(0.05, 0.115, 4.0, { p: [X1 - 0.05, F + 1.76 + i * 0.122, 11.4], c: i % 2 ? 0xc9d2d4 : 0xbfc9cc, k: 'metal' });
    B.box(0.09, 0.1, 4.06, { p: [X1 - 0.05, F + 1.68, 11.4], c: 0x8a9298, k: 'metal' });
    for (const z of [9.4, 13.4]) B.box(0.1, 3.3, 0.1, { p: [X1 - 0.02, F + 1.65, z], c: 0x8a9298, k: 'metal' });
    B.box(0.3, 0.3, 4.3, { p: [X1 - 0.05, F + 3.42, 11.4], c: 0x8a9298, k: 'metal' });
    // sign over the door + lamp
    B.plane(4.0, 0.56, { p: [X1 + 0.012, F + 3.72, 11.4], ry: Math.PI / 2, k: 'whSign', uv: true });
    B.box(0.1, 0.1, 0.3, { p: [X1 + 0.1, F + 3.25, 9.0], c: 0x8a9298, k: 'matte' });
    B.sph(0.07, { p: [X1 + 0.2, F + 3.2, 9.0], c: 0xfff6dc, k: 'lampGlow' });
    // sliding door on the south wall (slid open) + rail
    B.box(2.75, 2.6, 0.06, { p: [-15.15, F + 1.3, Z1 + 0.05], c: 0x9fbccb, k: 'siding' });
    B.box(2.8, 0.08, 0.1, { p: [-16.6, F + 2.62, Z1 + 0.05], c: 0x8a9298, k: 'metal' });
    for (const x of [-17.75, -15.15]) B.box(0.08, 2.5, 0.08, { p: [x, F + 1.25, Z1 + 0.1], c: 0x6f8794, k: 'metal' });
    // ---- interior ----
    const I = 'inside';
    // fish box stacks along the walls and in the middle
    const st = (x, z, n, ry = 0, open = false) => { for (let i = 0; i < n; i++) fishBox(B, x + (R() - 0.5) * 0.03, F + i * 0.335, z + (R() - 0.5) * 0.03, ry + (R() - 0.5) * 0.12, i === n - 1 && open ? { open: true } : {}); };
    st(-19.2, 9.0, 4); st(-18.5, 9.0, 3, 0, true); st(-19.2, 9.7, 2); st(-17.8, 9.05, 2, 0.1);
    st(-19.2, 13.9, 3); st(-18.5, 13.95, 4, 0, true); st(-19.2, 14.6, 2); st(-17.8, 14.5, 3, -0.1);
    st(-16.2, 9.2, 2); st(-15.5, 9.15, 3, 0.1, true); st(-14.8, 9.2, 1, 0.2);
    st(-16.4, 13.4, 3, 0.3); st(-15.6, 13.9, 2, -0.2); st(-16.9, 12.2, 1, 0.5, true);
    for (let i = 0; i < 3; i++) crate(B, -14.6, F + i * 0.3, 14.3, 0.1 * i);
    for (let i = 0; i < 2; i++) crate(B, -15.25, F + i * 0.3, 14.4, -0.1);
    // chest freezer
    B.box(1.5, 0.8, 0.7, { p: [-18.4, F + 0.4, 8.5], c: 0xf2f4f1, k: 'gloss' });
    B.box(1.56, 0.08, 0.76, { p: [-18.4, F + 0.84, 8.5], c: 0xdfe5e3, k: 'gloss' });
    B.box(1.52, 0.1, 0.72, { p: [-18.4, F + 0.3, 8.5], c: 0x3f86b3, k: 'gloss' });
    B.box(0.3, 0.04, 0.05, { p: [-18.4, F + 0.8, 8.9], c: 0x8a9298, k: 'metal' });
    // platform scale near the door
    B.box(0.62, 0.08, 0.62, { p: [-14.6, F + 0.04, 11.2], c: 0x8a9298, k: 'metal' });
    B.cyl(0.04, 0.05, 0.95, 8, { p: [-14.6, F + 0.5, 10.92], c: 0x8a9298, k: 'metal' });
    B.box(0.34, 0.34, 0.12, { p: [-14.6, F + 1.05, 10.92], c: 0x5a6a70, k: 'gloss' });
    B.plane(0.28, 0.28, { p: [-14.6, F + 1.05, 10.985], k: 'dial', uv: true });
    fishBox(B, -14.6, F + 0.08, 11.2, 0.2, { open: true });
    // blackboard with auction prices on the north wall (seen through the shutter door)
    B.box(2.0, 1.42, 0.04, { p: [-15.6, F + 1.75, Z0 + t + 0.02], c: 0x8a6a45, k: I });
    B.plane(1.9, 1.32, { p: [-15.6, F + 1.75, Z0 + t + 0.045], k: 'blackboard', uv: true });
    B.box(1.9, 0.05, 0.08, { p: [-15.6, F + 1.05, Z0 + t + 0.07], c: 0x8a6a45, k: I });
    // rain boots on pegs
    const boots = [[-18.9, 0xf6c62a], [-18.55, 0xf6c62a], [-18.1, 0x3f8f5a], [-17.75, 0x3f8f5a], [-17.3, 0x2f4f7a], [-16.95, 0x2f4f7a]];
    B.box(2.4, 0.07, 0.05, { p: [-17.9, F + 1.55, Z0 + t + 0.03], c: 0x8a6a45, k: I });
    for (const [x, c] of boots) {
      B.cyl(0.06, 0.055, 0.32, 8, { p: [x, F + 1.33, Z0 + t + 0.1], c, k: 'gloss' });
      B.box(0.11, 0.09, 0.22, { p: [x, F + 1.16, Z0 + t + 0.15], c, k: 'gloss' });
      B.box(0.125, 0.025, 0.125, { p: [x, F + 1.5, Z0 + t + 0.1], c: 0x2a2e33, k: I });
    }
    // calendar, hand truck, hose, broom, extinguisher, lamps
    B.plane(0.42, 0.52, { p: [-14.3, F + 1.7, Z0 + t + 0.012], k: 'calendar', uv: true });
    B.box(0.5, 0.04, 0.36, { p: [-17.3, F + 0.16, 11.4], ry: 0.3, c: 0x3f86b3, k: 'gloss' });
    for (const [dx, dz] of [[-0.2, -0.14], [0.2, -0.14], [-0.2, 0.14], [0.2, 0.14]]) B.cyl(0.05, 0.05, 0.04, 8, { p: [-17.3 + dx * 0.95, F + 0.05, 11.4 + dz * 0.95 + dx * 0.3], r: [Math.PI / 2, 0, 0.3], c: 0x2a2e33, k: I });
    B.rods([[-17.55, F + 0.18, 11.55], [-17.62, F + 0.95, 11.6]], 0.016, { c: 0x8a9298, k: 'metal' });
    coil(B, -19.3, F, 11.6, 0x3fae5a, 1.5);
    B.rods([[-19.6, F + 0.05, 12.3], [-19.72, F + 1.45, 12.3]], 0.016, { c: 0xc9a877, k: I });
    B.box(0.3, 0.06, 0.08, { p: [-19.6, F + 0.04, 12.3], c: 0x8a6a45, k: I });
    B.cyl(0.07, 0.07, 0.36, 8, { p: [-13.85, F + 0.18, 13.1], c: 0xd8402f, k: 'gloss' });
    bucket(B, -14.1, F, 13.0, 0x3f86b3, 1.1);
    for (const z of [10.0, 13.0]) { B.box(1.3, 0.05, 0.1, { p: [-16.7, F + 3.62, z], c: 0xf4f4ee, k: 'lampGlow' }); B.rods([[-17.2, F + 3.64, z], [-17.2, F + 4.2, z]], 0.006, { c: 0x2a2e33, k: I }); B.rods([[-16.2, F + 3.64, z], [-16.2, F + 4.2, z]], 0.006, { c: 0x2a2e33, k: I }); }
    // scattered ice on the floor
    for (let i = 0; i < 46; i++) { const x = -19.3 + R() * 5.4, z = 8.5 + R() * 6.0; B.box(0.04 + R() * 0.05, 0.03 + R() * 0.03, 0.04 + R() * 0.05, { p: [x, F + 0.02, z], ry: R() * 3, c: 0xeef8fb, k: 'bead' }); }
    // light shafts: south sliding door, south clerestory, west clerestory
    const zS = Z1 - t, xW = X0 + t;
    beams.push(new Beam([[-18.9, F, zS], [-16.6, F, zS], [-16.6, F + 2.5, zS], [-18.9, F + 2.5, zS]], sunTravel, F, 0.075));
    for (const [a, b] of [[-19.4, -18.2], [-17.5, -16.3], [-15.6, -14.4]]) beams.push(new Beam([[a, F + 2.85, zS], [b, F + 2.85, zS], [b, F + 3.45, zS], [a, F + 3.45, zS]], sunTravel, F, 0.075));
    for (const [a, b] of [[9.3, 10.7], [12.3, 13.7]]) beams.push(new Beam([[xW, F + 2.85, a], [xW, F + 2.85, b], [xW, F + 3.45, b], [xW, F + 3.45, a]], sunTravel, F, 0.075));
  }

  // ================= waiting room =================
  {
    const X0 = -19.95, X1 = -15.5, Z0 = -1.0, Z1 = 6.0, H = 2.9, t = 0.1, F2 = L.QY + 0.06, WC = 0xf1ece0;
    const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    B.box(X1 - X0, 0.06, Z1 - Z0, { p: [cx, F2 - 0.03, cz], c: 0xbfc8c4, k: 'conc' });
    B.plane(X1 - X0 - 0.1, Z1 - Z0 - 0.1, { p: [cx, F2 + 0.004, cz], r: [-Math.PI / 2, 0, 0], k: 'inside', c: 0xc9d6cc });
    const y0 = F2, y1 = F2 + H;
    const pane = (a0, a1, g = true) => ({ a0, a1, y0: F2 + 0.14, y1: F2 + 2.62, glass: g, frame: 0x8a9298 });
    wallOpen(B, 'z', X1 - t / 2, Z0, Z1, y0, y1, t, [pane(-0.82, 0.85), pane(0.93, 2.6), pane(2.68, 4.35), pane(4.43, 5.82)], 'inside', WC);
    wallOpen(B, 'x', Z1 - t / 2, X0, X1, y0, y1, t, [pane(-19.4, -17.9), pane(-17.82, -16.3)], 'inside', WC);
    wallOpen(B, 'x', Z0 + t / 2, X0, X1, y0, y1, t, [], 'inside', WC);
    wallOpen(B, 'z', X0 + t / 2, Z0, Z1, y0, y1, t, [], 'inside', WC);
    // roof slab with fascia
    B.box(X1 - X0 + 0.9, 0.24, Z1 - Z0 + 0.9, { p: [cx + 0.1, y1 + 0.12, cz], c: 0xd9dedb, k: 'conc' });
    B.box(X1 - X0 + 0.94, 0.1, Z1 - Z0 + 0.94, { p: [cx + 0.1, y1 + 0.26, cz], c: 0x6f9ab0, k: 'roof' });
    B.box(0.5, 0.5, 0.9, { p: [cx - 0.6, y1 + 0.52, cz - 1.0], c: 0xd9dedb, k: 'conc' });
    B.plane(1.5, 0.44, { p: [X1 + 0.012, y1 - 0.18, 2.5], ry: Math.PI / 2, k: 'waitSign', uv: true });
    // wooden bench along the west wall
    const bx = X0 + 0.5;
    for (let i = 0; i < 3; i++) B.box(0.13, 0.035, 4.3, { p: [bx - 0.14 + i * 0.14, F2 + 0.44, 2.4], c: 0xb98a5a, k: 'inside' });
    for (let i = 0; i < 2; i++) B.box(0.035, 0.13, 4.3, { p: [X0 + 0.15, F2 + 0.66 + i * 0.17, 2.4], c: 0xb98a5a, k: 'inside' });
    for (const z of [0.45, 2.4, 4.35]) { B.box(0.42, 0.42, 0.05, { p: [bx, F2 + 0.21, z], c: 0x6f777c, k: 'inside' }); B.box(0.05, 0.5, 0.05, { p: [X0 + 0.14, F2 + 0.62, z], c: 0x6f777c, k: 'inside' }); }
    // timetable, crooked clock, posters (north + west walls)
    B.plane(1.0, 1.25, { p: [-18.0, F2 + 1.6, Z0 + t + 0.012], k: 'timetable', uv: true });
    B.box(1.04, 1.29, 0.015, { p: [-18.0, F2 + 1.6, Z0 + t + 0.004], c: 0x8a6a45, k: 'inside' });
  { const g = new THREE.CircleGeometry(0.25, 28); g.rotateZ(0.14); g.translate(-16.5, F2 + 2.15, Z0 + t + 0.018); B.add(g, { k: 'clock', uv: true }); }
  B.cyl(0.265, 0.265, 0.03, 24, { p: [-16.5, F2 + 2.15, Z0 + t + 0.002], r: [Math.PI / 2, 0, 0], c: 0x5a4634, k: 'inside' });
    B.plane(0.8, 1.6, { p: [X0 + t + 0.012, F2 + 1.75, 1.3], ry: Math.PI / 2, k: 'posters', uv: true });
    // low table with the old radio + kettle, pothos in the corner
    B.box(0.62, 0.04, 0.9, { p: [-19.35, F2 + 0.5, 5.25], c: 0xa98a5e, k: 'inside' });
    for (const [dx, dz] of [[-0.26, -0.4], [0.26, -0.4], [-0.26, 0.4], [0.26, 0.4]]) B.box(0.05, 0.5, 0.05, { p: [-19.35 + dx, F2 + 0.25, 5.25 + dz], c: 0x8a6a45, k: 'inside' });
    B.box(0.16, 0.24, 0.4, { p: [-19.42, F2 + 0.64, 5.42], c: 0x8a5a34, k: 'inside' });
    B.plane(0.12, 0.06, { p: [-19.335, F2 + 0.69, 5.42], ry: Math.PI / 2, k: 'radio', uv: true });
    B.plane(0.26, 0.13, { p: [-19.335, F2 + 0.6, 5.42], ry: Math.PI / 2, c: 0x4a3a2a, k: 'inside' });
    B.cyl(0.012, 0.012, 0.03, 6, { p: [-19.33, F2 + 0.6, 5.56], r: [0, 0, Math.PI / 2], c: 0xd9dcd8, k: 'inside' });
    B.cyl(0.012, 0.012, 0.03, 6, { p: [-19.33, F2 + 0.6, 5.28], r: [0, 0, Math.PI / 2], c: 0xd9dcd8, k: 'inside' });
    B.rods([[-19.46, F2 + 0.76, 5.3], [-19.62, F2 + 1.25, 5.2]], 0.005, { c: 0xc3c9cc, k: 'metal' });
    B.tube([[-19.5, F2 + 0.77, 5.3], [-19.5, F2 + 0.84, 5.3], [-19.42, F2 + 0.85, 5.3], [-19.34, F2 + 0.77, 5.3]], 0.01, { c: 0x2a2e33, k: 'inside', seg: 10, rs: 4 });
    // kettle
    B.cyl(0.085, 0.1, 0.2, 12, { p: [-19.3, F2 + 0.62, 5.0], c: 0xf2f4f1, k: 'gloss' });
    B.cyl(0.1, 0.1, 0.03, 12, { p: [-19.3, F2 + 0.535, 5.0], c: 0x39424a, k: 'inside' });
    B.cone(0.07, 0.05, 12, { p: [-19.3, F2 + 0.745, 5.0], c: 0xdfe5e3, k: 'gloss' });
    B.cyl(0.018, 0.03, 0.12, 6, { p: [-19.3, F2 + 0.66, 4.9], r: [-0.9, 0, 0], c: 0xf2f4f1, k: 'gloss' });
    B.tube([[-19.3, F2 + 0.74, 5.08], [-19.3, F2 + 0.82, 5.13], [-19.3, F2 + 0.72, 5.17], [-19.3, F2 + 0.58, 5.12]], 0.012, { c: 0x39424a, k: 'inside', seg: 10, rs: 4 });
    B.cyl(0.05, 0.04, 0.08, 8, { p: [-19.12, F2 + 0.56, 5.08], c: 0xf4f4ee, k: 'gloss' });
    // pothos
    B.cyl(0.17, 0.12, 0.26, 12, { p: [-19.45, F2 + 0.13, 4.6], c: 0xf2ece0, k: 'gloss' });
    B.cyl(0.19, 0.19, 0.03, 12, { p: [-19.45, F2 + 0.27, 4.6], c: 0x6a5a4a, k: 'inside' });
    for (let i = 0; i < 16; i++) { const a = R() * 6.28, r = R() * 0.2; B.ico(0.08 + R() * 0.05, 0, { p: [-19.45 + Math.cos(a) * r, F2 + 0.34 + R() * 0.22, 4.6 + Math.sin(a) * r], s: [1, 0.55, 1], r: [R(), R() * 6, R()], c: R() > 0.5 ? 0x5fae5a : 0x3f8f4f, k: 'inside' }); }
    for (const [dx, dz, len] of [[0.2, 0.1, 0.7], [0.1, -0.2, 0.55], [-0.05, 0.22, 0.8]]) for (let i = 0; i < 5; i++) B.ico(0.06, 0, { p: [-19.45 + dx * (1 + i * 0.25), F2 + 0.3 - i * len / 5, 4.6 + dz * (1 + i * 0.25)], s: [1, 0.5, 1], r: [R(), R() * 6, R()], c: i % 2 ? 0x5fae5a : 0x4a9a4f, k: 'inside' });
    // umbrella stand with two umbrellas, floor mat, bin, ceiling lamp
    B.cyl(0.15, 0.13, 0.5, 10, { p: [-15.95, F2 + 0.25, -0.45], c: 0x8a9298, k: 'metal' });
    B.cyl(0.03, 0.012, 0.85, 6, { p: [-15.98, F2 + 0.5, -0.42], r: [0.1, 0, 0.12], c: 0x3f86b3, k: 'gloss' });
    B.cyl(0.03, 0.012, 0.8, 6, { p: [-15.9, F2 + 0.5, -0.5], r: [-0.12, 0, -0.1], c: 0xd8402f, k: 'gloss' });
    B.box(0.9, 0.02, 0.6, { p: [-16.4, F2 + 0.012, 3.5], c: 0x6a8f7a, k: 'inside' });
    B.box(0.3, 0.45, 0.3, { p: [-16.0, F2 + 0.225, 5.6], c: 0x8a9298, k: 'metal' });
    B.box(1.2, 0.05, 0.12, { p: [cx, y1 - 0.06, 2.5], c: 0xf4f4ee, k: 'lampGlow' });
    // sun through the south glass
    const zS = Z1 - t;
    beams.push(new Beam([[-19.4, F2 + 0.14, zS], [-17.9, F2 + 0.14, zS], [-17.9, F2 + 2.62, zS], [-19.4, F2 + 2.62, zS]], sunTravel, F2, 0.065));
    beams.push(new Beam([[-17.82, F2 + 0.14, zS], [-16.3, F2 + 0.14, zS], [-16.3, F2 + 2.62, zS], [-17.82, F2 + 2.62, zS]], sunTravel, F2, 0.065));
  }

  // ================= lighthouse =================
  const lh = { x: 2.75, z: -11.25 };
  {
    const x = lh.x, z = lh.z, y = L.QY;
    B.cyl(1.0, 1.1, 0.5, 20, { p: [x, y + 0.25, z], c: 0xe9ece8, k: 'conc' });
    const n = 5, h = 0.84;
    for (let i = 0; i < n; i++) { const r0 = 0.74 - i * 0.04, r1 = 0.74 - (i + 1) * 0.04; B.cyl(r1, r0, h, 20, { p: [x, y + 0.5 + h * (i + 0.5), z], c: i % 2 ? 0xf7f8f3 : 0xe0453a, k: 'gloss' }); }
    const yg = y + 0.5 + n * h;
    B.cyl(0.92, 0.86, 0.12, 20, { p: [x, yg + 0.06, z], c: 0xe9ece8, k: 'gloss' });
    B.tor(0.88, 0.018, { p: [x, yg + 0.62, z], r: [Math.PI / 2, 0, 0], c: 0x39424a, k: 'metal', rs: 4, ts: 24 });
    B.tor(0.88, 0.012, { p: [x, yg + 0.36, z], r: [Math.PI / 2, 0, 0], c: 0x39424a, k: 'metal', rs: 4, ts: 24 });
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; B.cyl(0.014, 0.014, 0.5, 4, { p: [x + Math.cos(a) * 0.88, yg + 0.37, z + Math.sin(a) * 0.88], c: 0x39424a, k: 'metal' }); }
    B.cyl(0.44, 0.44, 0.14, 14, { p: [x, yg + 0.19, z], c: 0xe0453a, k: 'gloss' });
    B.cyl(0.4, 0.4, 0.72, 14, { p: [x, yg + 0.62, z], k: 'lhGlass' });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; B.box(0.035, 0.72, 0.035, { p: [x + Math.cos(a) * 0.4, yg + 0.62, z + Math.sin(a) * 0.4], c: 0x39424a, k: 'metal' }); }
    B.sph(0.2, { p: [x, yg + 0.58, z], k: 'lhLamp', ws: 12, hs: 8 });
    B.cyl(0.16, 0.2, 0.2, 10, { p: [x, yg + 0.36, z], c: 0x8a9298, k: 'metal' });
    B.cone(0.56, 0.5, 14, { p: [x, yg + 1.23, z], c: 0xe0453a, k: 'gloss' });
    B.sph(0.07, { p: [x, yg + 1.52, z], c: 0xf6c62a, k: 'brass' });
    B.cyl(0.008, 0.008, 0.4, 4, { p: [x, yg + 1.72, z], c: 0x39424a, k: 'metal' });
    B.box(0.5, 0.9, 0.08, { p: [x - 0.72, y + 0.95, z], ry: Math.PI / 2, c: 0x2f5f86, k: 'gloss' });
    for (const hy of [2.4, 3.7]) B.box(0.06, 0.3, 0.2, { p: [x - 0.66 + (hy - 2.4) * 0.04, y + hy, z + 0.2], c: 0x2f4f6a, k: 'gloss' });
    lh.lampY = yg + 0.58;
  }

  B.build(scene, M, { puddle: true });
  for (const b of beams) scene.add(b.mesh);
  return { beams, lh };
}

import { U } from './core.js';
function U_SUN_TRAVEL() { return U.uSunDir.value.clone().multiplyScalar(-1); }
