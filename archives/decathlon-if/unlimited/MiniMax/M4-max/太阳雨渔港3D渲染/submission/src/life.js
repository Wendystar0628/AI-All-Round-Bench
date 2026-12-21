// life.js — everything that moves: boats, mooring lines, wake, buoys, windsock, gulls, the harbour cat,
// fish schools, the distant boat. Stateless where possible; the few stateful bits (cat trips, gull take-offs,
// fish scatter) are stepped deterministically and reset for video export.
import * as THREE from 'three';
import { Batch, rng } from './geo.js';
import { U, LAYER } from './core.js';
import { L, seabedY } from './layout.js';
import { Beam } from './buildings.js';
import { rainAt, LOOP } from './weather.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ---------------- dynamic mooring line ----------------
class DynRope {
  constructor(scene, M, a, boat, cleatLocal, sag0) {
    this.a = a.clone(); this.boat = boat; this.cleat = cleatLocal.clone(); this.sag0 = sag0;
    this.NS = 18; this.RS = 6; this.rad = 0.034;
    const n = (this.NS + 1) * this.RS;
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= this.NS; i++) for (let k = 0; k < this.RS; k++) { uv[(i * this.RS + k) * 2] = i / this.NS; uv[(i * this.RS + k) * 2 + 1] = k / this.RS; }
    for (let i = 0; i < this.NS; i++) for (let k = 0; k < this.RS; k++) { const a0 = i * this.RS + k, a1 = i * this.RS + (k + 1) % this.RS, b0 = a0 + this.RS, b1 = a1 + this.RS; idx.push(a0, b0, a1, a1, b0, b1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const col = new Float32Array(n * 3); const c = new THREE.Color(0xe8552d); for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.Mesh(g, M.rope); this.mesh.frustumCulled = false; this.mesh.layers.enable(LAYER.SHADOW);
    scene.add(this.mesh);
    this.b = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.attach = 1;
    this.rest = null;
  }
  update() {
    const A = this.a;
    this.boat.group.updateMatrixWorld(true);
    this.b.copy(this.cleat).applyMatrix4(this.boat.group.matrixWorld);
    if (this.attach < 1) { this.tmp.copy(A).add(new THREE.Vector3(0.25, 0.02, 0)); this.b.lerpVectors(this.tmp, this.b, this.attach); }
    const d = A.distanceTo(this.b);
    if (this.rest === null) this.rest = d;
    const sag = clamp(this.sag0 + 1.4 * (this.rest - d), 0.03, 1.2) * (0.35 + 0.65 * this.attach);
    const cx = (A.x + this.b.x) / 2, cy = (A.y + this.b.y) / 2 - 2 * sag, cz = (A.z + this.b.z) / 2;
    const P = (t, out) => { const u = 1 - t; out.set(u * u * A.x + 2 * u * t * cx + t * t * this.b.x, Math.max(0.035, u * u * A.y + 2 * u * t * cy + t * t * this.b.y), u * u * A.z + 2 * u * t * cz + t * t * this.b.z); return out; };
    const p = new THREE.Vector3(), q = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i <= this.NS; i++) {
      const t = i / this.NS;
      P(t, p); P(Math.min(1, t + 0.02), q); if (t > 0.98) { P(t - 0.02, q); tan.subVectors(p, q); } else tan.subVectors(q, p);
      tan.normalize();
      side.crossVectors(tan, new THREE.Vector3(0, 1, 0)); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
      up.crossVectors(side, tan).normalize();
      for (let k = 0; k < this.RS; k++) {
        const an = k / this.RS * TAU, cs = Math.cos(an), sn = Math.sin(an), o = (i * this.RS + k) * 3;
        const nx = side.x * cs + up.x * sn, ny = side.y * cs + up.y * sn, nz = side.z * cs + up.z * sn;
        this.pos[o] = p.x + nx * this.rad; this.pos[o + 1] = p.y + ny * this.rad; this.pos[o + 2] = p.z + nz * this.rad;
        this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
    this.mesh.visible = this.attach > 0.02;
  }
}

// ---------------- gull ----------------
function makeGull(scene, M) {
  const g = new THREE.Group();
  const B = new Batch('gull');
  B.sph(1, { s: [0.2, 0.085, 0.09], c: 0xf7f8f3, ws: 10, hs: 8 });
  B.sph(0.062, { p: [0.19, 0.045, 0], c: 0xf7f8f3, ws: 8, hs: 6 });
  B.cone(0.02, 0.08, 6, { p: [0.275, 0.035, 0], r: [0, 0, -Math.PI / 2], c: 0xf2b23a });
  B.box(0.12, 0.012, 0.1, { p: [-0.25, 0.0, 0], c: 0xdfe3e6 });
  B.sph(0.012, { p: [0.225, 0.062, 0.045], c: 0x1b2428, ws: 5, hs: 4 }); B.sph(0.012, { p: [0.225, 0.062, -0.045], c: 0x1b2428, ws: 5, hs: 4 });
  const legs = [];
  for (const s of [-1, 1]) legs.push(B.cyl(0.006, 0.006, 0.1, 4, { p: [0.0, -0.12, s * 0.03], c: 0xf2a23a }));
  B.build(g, M, { puddle: true });
  const wings = [];
  for (const side of [1, -1]) {
    const inner = new THREE.Group(); inner.position.set(0.03, 0.045, side * 0.06);
    // tapered wing panels laid flat: shape (x = chord, y = span) rotated so the span runs along +-z
    const flat = new THREE.Matrix4().makeRotationX(side * Math.PI / 2);
    const ib = new Batch('wi'); ib.prism([[-0.075, 0], [0.085, 0], [0.07, 0.3], [-0.06, 0.3]], 0.014, { m: flat, c: 0xd6dce0 }); ib.build(inner, M, { puddle: true });
    const outer = new THREE.Group(); outer.position.set(0, 0, side * 0.3);
    const ob = new Batch('wo');
    ob.prism([[-0.06, 0], [0.07, 0], [0.015, 0.3], [-0.085, 0.33]], 0.012, { m: flat, c: 0xc6ced4 });
    ob.prism([[-0.085, 0.33], [0.015, 0.3], [-0.04, 0.43], [-0.115, 0.42]], 0.012, { m: flat, c: 0x2a2e33 });
    ob.build(outer, M, { puddle: true });
    inner.add(outer); g.add(inner);
    wings.push({ inner, outer, side });
  }
  g.scale.setScalar(1.35);
  g.rotation.order = 'YZX';
  scene.add(g);
  return { g, wings };
}

// ---------------- cat ----------------
function makeCat(scene, M) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const R = rng(77);
  const B = new Batch('cat');
  const patch = (px, py, pz) => { const n = Math.sin(px * 37.1 + py * 17.3 + pz * 51.7) * 43758.5; const f = n - Math.floor(n); return f > 0.62 ? 0xe8964a : (f < 0.22 ? 0x3a3a3e : 0xf7f4ec); };
  B.sph(1, { s: [0.215, 0.105, 0.1], c: patch, ws: 14, hs: 10 });
  const torso = B.build(body, M, { puddle: true })[0];
  const head = new THREE.Group(); head.position.set(0.2, 0.07, 0); head.rotation.order = 'YZX'; body.add(head);
  const HB = new Batch('cathead');
  HB.sph(0.083, { s: [1, 0.92, 1], c: (x, y, z) => (z > 0.02 && y > -0.02 ? 0xe8964a : (z < -0.025 && y > 0.0 ? 0x3a3a3e : 0xf7f4ec)), ws: 12, hs: 10 });
  HB.cone(0.032, 0.06, 4, { p: [0.0, 0.085, 0.046], r: [0.25, 0, 0], c: 0xe8964a });
  HB.cone(0.032, 0.06, 4, { p: [0.0, 0.085, -0.046], r: [-0.25, 0, 0], c: 0x3a3a3e });
  for (const s of [-1, 1]) { HB.sph(0.016, { p: [0.068, 0.014, s * 0.033], c: 0xd8e86a, ws: 6, hs: 5 }); HB.sph(0.008, { p: [0.081, 0.014, s * 0.033], c: 0x1b2428, ws: 5, hs: 4 }); }
  HB.sph(0.036, { p: [0.058, -0.022, 0], s: [1, 0.8, 1.15], c: 0xf7f4ec, ws: 8, hs: 6 });
  HB.sph(0.011, { p: [0.092, -0.012, 0], c: 0xe89aa0, ws: 5, hs: 4 });
  for (const s of [-1, 1]) for (const d of [-0.012, 0.012]) HB.rods([[0.085, -0.022, s * 0.02], [0.07, -0.03 + d * 2.2, s * 0.1]], 0.0022, { c: 0xf7f4ec, rs: 3 });
  HB.build(head, M, { puddle: true });
  const legs = [];
  for (const [x, z, front] of [[0.125, 0.055, 1], [0.125, -0.055, 1], [-0.125, 0.06, 0], [-0.125, -0.06, 0]]) {
    const lg = new THREE.Group(); lg.position.set(x, -0.035, z); body.add(lg);
    const LB = new Batch('catleg'); LB.cyl(0.021, 0.018, 0.13, 6, { p: [0, -0.065, 0], c: 0xf7f4ec }); LB.sph(0.024, { p: [0.006, -0.13, 0], s: [1.2, 0.7, 1], c: 0xf7f4ec, ws: 6, hs: 5 });
    LB.build(lg, M, { puddle: true });
    legs.push({ g: lg, front });
  }
  const tail = []; let parent = body, px = -0.2, py = 0.03;
  for (let i = 0; i < 6; i++) {
    const tg = new THREE.Group(); tg.position.set(i === 0 ? px : -0.055, i === 0 ? py : 0, 0); parent.add(tg);
    const TB = new Batch('cattail'); TB.cyl(0.017 - i * 0.0012, 0.018 - i * 0.0012, 0.06, 6, { p: [-0.028, 0, 0], r: [0, 0, Math.PI / 2], c: i % 2 ? 0x3a3a3e : 0xe8964a });
    TB.build(tg, M, { puddle: true });
    tail.push(tg); parent = tg;
  }
  scene.add(root);
  return { root, body, head, legs, tail };
}

// ---------------- fish ----------------
function fishGeo() {
  const b = new THREE.SphereGeometry(1, 8, 6); b.scale(0.15, 0.055, 0.034);
  const t = new THREE.ConeGeometry(0.06, 0.1, 4); t.rotateZ(-Math.PI / 2); t.scale(1, 1, 0.25); t.translate(-0.17, 0, 0);
  const parts = [b, t].map(g => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; });
  const pos = [], nor = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export function createLife(scene, M, T, ctx) {
  const { boats, props, bld, dinghy } = ctx;
  const life = { drips: [] };
  const sunTravel = U.uSunDir.value.clone().multiplyScalar(-1);

  // ================= boat D: the trip out of the harbour =================
  const RP = [[-0.8, -8.47], [4.6, -8.4], [9.2, -9.3], [11.6, -12.2], [12.6, -14.6], [10.2, -16.2], [7.9, -15.4], [7.7, -12.3], [7.0, -9.9], [3.0, -8.5]];
  const route = new THREE.CatmullRomCurve3(RP.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'catmullrom', 0.5);
  const routeLen = route.getLength();
  const T0 = 52.5, TRIP = 20;
  const NS = 400, easeT = new Float32Array(NS + 1);
  { let acc = 0; const v = (t) => sstep(0, 0.16, t) * sstep(1.0, 0.84, t); for (let i = 1; i <= NS; i++) { acc += v((i - 0.5) / NS) / NS; easeT[i] = acc; } for (let i = 0; i <= NS; i++) easeT[i] /= acc; }
  const ease = (t) => { t = clamp(t, 0, 1); const f = t * NS, i = Math.min(NS - 1, Math.floor(f)); return easeT[i] + (easeT[i + 1] - easeT[i]) * (f - i); };
  const _p = new THREE.Vector3(), _t = new THREE.Vector3();
  // seconds since the boat cast off, wrapped so the trip repeats once per weather loop (and only once inside the 60 s tour)
  const sinceCastOff = (w) => (((w - T0) % LOOP) + LOOP) % LOOP;
  function boatD(w) {
    const tau = sinceCastOff(w) / TRIP;
    if (tau >= 1) return { x: RP[0][0], z: RP[0][1], yaw: 0, u: 1, speed: 0, away: false, tau };
    const u = ease(tau);
    route.getPointAt(u, _p); route.getTangentAt(u, _t);
    let yaw = Math.atan2(-_t.z, _t.x);
    const b = sstep(0, 0.07, tau) * sstep(1, 0.93, tau);
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * b;
    const speed = (ease(tau + 0.004) - ease(tau - 0.004)) / 0.008 * routeLen / TRIP;
    return { x: _p.x, z: _p.z, yaw, u, speed, away: true, tau };
  }
  life.boatD = boatD; life.T0 = T0; life.TRIP = TRIP;

  const wakePts = [];
  function wakeAt(x, z) {
    let s = 0;
    for (const p of wakePts) { if (p.amp <= 0) continue; const d = Math.hypot(x - p.x, z - p.z), rad = p.age * 1.9 + 0.25; s += p.amp * Math.exp(-Math.pow((d - rad) / 0.6, 2)) * Math.exp(-p.age * 0.2); }
    return Math.min(1.5, s);
  }
  life.wakeAt = wakeAt;

  // ================= mooring lines =================
  const boll = props.bollards;
  const ropes = [
    new DynRope(scene, M, boll[0], boats.A, boats.A.cleats.sr, 0.22), new DynRope(scene, M, boll[1], boats.A, boats.A.cleats.bow, 0.5),
    new DynRope(scene, M, boll[1], boats.B, boats.B.cleats.sr, 0.2), new DynRope(scene, M, boll[2], boats.B, boats.B.cleats.bow, 0.5),
    new DynRope(scene, M, boll[2], boats.C, boats.C.cleats.sr, 0.2), new DynRope(scene, M, boll[3], boats.C, boats.C.cleats.bow, 0.55),
    new DynRope(scene, M, boll[9], boats.D, boats.D.cleats.sl, 0.2), new DynRope(scene, M, boll[10], boats.D, boats.D.cleats.bow, 0.22),
  ];
  // cabin sun beams + gunwale drips for the moored boats
  const cabinBeams = [];
  for (const t of ['B', 'C', 'D']) {
    const b = boats[t], P = b.P, y0 = P.deckY, h = t === 'B' ? 1.72 : (t === 'C' ? 1.95 : 1.85), w = t === 'B' ? 0.82 : (t === 'C' ? 1.05 : 0.92), x1 = t === 'B' ? 1.95 : (t === 'C' ? 2.2 : 2.1), x0 = t === 'B' ? 0.9 : (t === 'C' ? 0.45 : 0.9);
    const beam = new Beam([[x0, y0 + 0.88, w], [x1 - 0.1, y0 + 0.88, w], [x1 - 0.1, y0 + h - 0.22, w], [x0, y0 + h - 0.22, w]], sunTravel, y0, 0.075);
    b.group.add(beam.mesh); cabinBeams.push({ beam, boat: b });
  }
  for (const t of ['A', 'B', 'C']) {
    const b = boats[t], P = b.P, g = b.group;
    for (const s of [0.22, 0.42, 0.62, 0.82]) {
      const p = new THREE.Vector3((s - 0.5) * P.L, 0, P.B / 2 * (s < 0.3 ? 0.9 : Math.pow(Math.cos((s - 0.3) / 0.7 * Math.PI / 2), 0.72)) + 0.02);
      p.x += g.position.x; p.z += g.position.z; p.y = P.F + (P.bowRise || 0) * Math.pow(s, 2.2) - 0.02;
      life.drips.push({ p: [p.x, p.y, p.z], ground: 0 });
    }
  }
  // eaves, canopy, sign
  for (const x of [-18.2, -16.0, -14.2]) life.drips.push({ p: [x, L.QY + 3.98, 15.32], ground: L.QY });
  for (const z of [13.7, 14.7]) life.drips.push({ p: [-12.5, L.QY + 1.93, z], ground: L.QY });
  for (const z of [0.5, 2.5, 4.5]) life.drips.push({ p: [-15.05, L.QY + 2.95, z], ground: L.QY });
  life.drips.push({ p: [-9.2, L.QY + 2.2, 10.95], ground: L.QY });

  // ================= gulls =================
  const GULLS = [
    { perch: 'bollard', o: { c: [-3, -3], rx: 12, rz: 9, h: 7.5, w: 0.40, ph: 0.5 }, Pd: 16, Fd: 22, off: 31.5 },
    { perch: 'boatC', o: { c: [3, -5], rx: 13, rz: 10, h: 9.0, w: -0.34, ph: 2.0 }, Pd: 14, Fd: 26, off: 38 },
    { perch: 'water', o: { c: [6, -8], rx: 10, rz: 8, h: 6.5, w: 0.46, ph: 4.0 }, Pd: 15, Fd: 24, off: 28 },
    { perch: 'boatD', o: { c: [8, -12], rx: 9, rz: 7, h: 8.0, w: -0.42, ph: 1.0 }, Pd: 12, Fd: 25, off: 17 },
    { perch: null, o: { c: [-2, 2], rx: 14, rz: 11, h: 10.5, w: 0.30, ph: 5.2 }, dip: 1.2 },
    { perch: null, o: { c: [10, -4], rx: 8, rz: 12, h: 8.5, w: -0.38, ph: 3.3 }, dip: 4.0 },
    { perch: null, o: { c: [2, -10], rx: 15, rz: 6, h: 11.5, w: 0.27, ph: 0.9 } },
  ];
  const gulls = GULLS.map((G, i) => ({ ...G, i, m: makeGull(scene, M), off0: G.off || 0, off: G.off || 0 }));
  const site = new THREE.Vector3();
  function perchPos(G, w, out) {
    if (G.perch === 'bollard') return out.set(-11.75, L.QY + 0.9, 3.15);
    if (G.perch === 'boatC') { boats.C.group.updateMatrixWorld(true); return out.set(0.55, 0.5 + 1.95 + 0.07 + 0.4 + 1.55 + 0.16, 0).applyMatrix4(boats.C.group.matrixWorld); }
    if (G.perch === 'boatD') { boats.D.group.updateMatrixWorld(true); return out.set(1.25, 0.4 + 1.85 + 0.07 + 0.16, 0.25).applyMatrix4(boats.D.group.matrixWorld); }
    return out.set(4.2, 0.13 + 0.025 * Math.sin(w * 1.3), 0.8);
  }
  function orbitPos(G, w, out) {
    const o = G.o, i = G.i;
    const th = o.ph + w * o.w + 0.4 * Math.sin(w * 0.31 + i * 1.3);
    let y = o.h + 1.0 * Math.sin(w * 0.53 + i) + 0.5 * Math.sin(w * 1.1 + i * 2);
    if (G.dip !== undefined) y -= (y - 0.45) * Math.exp(-Math.pow(angDiff(th, G.dip) / 0.3, 2));
    return out.set(o.c[0] + o.rx * Math.cos(th), y, o.c[1] + o.rz * Math.sin(th));
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  function gullPos(G, w, out) {
    if (G.perch === null) return orbitPos(G, w, out);
    const T = G.Pd + G.Fd, tau = (((w + G.off) % T) + T) % T;
    if (tau < G.Pd) return perchPos(G, w, out);
    const u = (tau - G.Pd) / G.Fd;
    const b = u < 0.20 ? 1 - sstep(0, 0.20, u) : (u < 0.80 ? 0 : sstep(0.80, 0.95, u));
    orbitPos(G, w, out); perchPos(G, w, site);
    if (u < 0.2) site.y += 1.5 * sstep(0, 0.14, u);
    return out.lerp(site, b);
  }
  function forceTakeoff(G, w) { const T = G.Pd + G.Fd; G.off = (((G.Pd - w) % T) + T) % T; }

  // ================= cat =================
  const cat = makeCat(scene, M);
  life.catRoot = cat.root;
  const NODES = { E: [11.7, 13.3], A: [6.2, 13.6], B: [0.6, 13.9], C: [-5.0, 14.3], D: [-9.2, 13.4], F: [3.4, 15.6], G: [-2.6, 17.7], H: [9.6, 16.4], I: [15.2, 14.9], J: [14.6, 17.9], K: [-7.6, 17.4] };
  const EDGES = [['E', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'D'], ['A', 'F'], ['B', 'G'], ['G', 'C'], ['B', 'F'], ['A', 'H'], ['H', 'I'], ['I', 'J'], ['J', 'H'], ['H', 'E'], ['D', 'K'], ['K', 'G']];
  const ADJ = {}; for (const k in NODES) ADJ[k] = []; for (const [a, b] of EDGES) { ADJ[a].push(b); ADJ[b].push(a); }
  function shortest(a, b) { const prev = { [a]: null }, q = [a]; while (q.length) { const n = q.shift(); if (n === b) break; for (const m of ADJ[n]) if (!(m in prev)) { prev[m] = n; q.push(m); } } const path = []; let n = b; while (n) { path.unshift(n); n = prev[n]; } return path; }
  const SHELTER = [dinghy.shelter[0], dinghy.shelter[2]];
  const catS = { mode: 'rest', x: SHELTER[0], z: SHELTER[1], yaw: 0.6, path: [], seg: 0, t: 0, sitT: 0, wait: 0, rng: rng(2024), pose: 0, look: 0 };
  function catReset() { Object.assign(catS, { mode: 'rest', x: SHELTER[0], z: SHELTER[1], yaw: -1.1, path: [], seg: 0, t: 0, sitT: 0, wait: 0, rng: rng(2024), pose: 0, look: 0 }); }
  function catStartTrip() {
    const r = catS.rng; let cur = 'E', prev = null; const path = [];
    const n = 5 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) { const opts = ADJ[cur].filter(k => k !== prev && k !== 'E'); const nx = opts[Math.floor(r() * opts.length)]; path.push(nx); prev = cur; cur = nx; }
    Object.assign(catS, { mode: 'walk', path: ['E', ...path], seg: 0, t: 0 });
  }
  function catStep(dt, w) {
    const R = rainAt(((w % LOOP) + LOOP) % LOOP), r = catS.rng;
    const goTo = (x, z, speed) => { const dx = x - catS.x, dz = z - catS.z, d = Math.hypot(dx, dz); const step = speed * dt; if (d <= step) { catS.x = x; catS.z = z; return true; } catS.x += dx / d * step; catS.z += dz / d * step; const ty = Math.atan2(-dz, dx); catS.yaw += angDiff(ty, catS.yaw) * Math.min(1, dt * 7); return false; };
    if (catS.mode === 'rest') { if (R < 0.36) { catS.wait += dt; if (catS.wait > 0.8) { catS.wait = 0; catStartTrip(); } } else catS.wait = 0; }
    else if (catS.mode === 'walk') {
      if (R > 0.46) { catS.mode = 'run'; catS.path = shortest(catS.path[catS.seg], 'E'); catS.seg = 0; catS.t = 0; return; }
      if (catS.sitT > 0) { catS.sitT -= dt; return; }
      const a = catS.seg === 0 ? SHELTER : NODES[catS.path[catS.seg - 1]], b = NODES[catS.path[catS.seg]];
      if (goTo(b[0], b[1], 0.95)) { catS.seg++; if (catS.seg >= catS.path.length) { catS.mode = 'run'; catS.path = shortest(catS.path[catS.path.length - 1], 'E'); catS.seg = 0; } else if (r() < 0.4) catS.sitT = 1.4 + r() * 2.2; }
    } else if (catS.mode === 'run') {
      const last = catS.seg >= catS.path.length;
      const b = last ? SHELTER : NODES[catS.path[catS.seg]];
      if (goTo(b[0], b[1], last ? 1.6 : 2.7)) { if (last) { catS.mode = 'rest'; catS.wait = 0; } else catS.seg++; }
    }
  }

  // ================= fish =================
  const SCHOOLS = [
    { pts: [[6, -1.5, -2.2], [12, -1.2, 0.5], [15, -2.0, -4], [10, -1.6, -7.5], [5, -2.2, -5]], sp: 0.9, n: 19, cols: [0xa9c4d4, 0xa9c4d4, 0xe8703a, 0xbfd4de] },
    { pts: [[-7.5, -2.4, 5.6], [-4, -2.0, 6.6], [0.5, -1.8, 4.6], [2.5, -2.2, 0.5], [-2, -2.5, -2.5], [-7.5, -2.6, -7.6], [-9.3, -2.3, -8.6]], sp: 0.75, n: 16, cols: [0x9fb8c8, 0xb9d0dc] },
    { pts: [[9, -2.6, -14.2], [14, -2.2, -15.6], [17, -2.8, -13], [13, -2.4, -9.6], [8, -2.6, -8.2]], sp: 1.0, n: 17, cols: [0xa9c4d4, 0xf2c14a] },
  ];
  const fishMesh = new THREE.InstancedMesh(fishGeo(), M.fishMat, SCHOOLS.reduce((a, s) => a + s.n, 0));
  fishMesh.frustumCulled = false; fishMesh.layers.set(LAYER.NOREFL);
  scene.add(fishMesh);
  const fish = [];
  const fr = rng(99);
  SCHOOLS.forEach((S, si) => {
    S.curve = new THREE.CatmullRomCurve3(S.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), true);
    S.len = S.curve.getLength(); S.scatterT = -100; S.center = new THREE.Vector3();
    for (let i = 0; i < S.n; i++) {
      fish.push({ S, ox: (fr() - 0.5) * 1.5, oy: (fr() - 0.5) * 0.6, oz: (fr() - 0.5) * 1.5, lag: (fr() - 0.5) * 0.05, ph: fr() * 6.28, sc: 1.25 + fr() * 0.7, col: S.cols[Math.floor(fr() * S.cols.length)] });
    }
  });
  let fishIdx = 0;
  for (const f of fish) { fishMesh.setColorAt(fishIdx, new THREE.Color(f.col)); fishIdx++; }
  fishMesh.instanceColor.needsUpdate = true;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _s = new THREE.Vector3(), _f = new THREE.Vector3(), _tg = new THREE.Vector3();

  // ================= distant boat beyond the far breakwater =================
  const farB = new THREE.Group();
  {
    const B = new Batch('farboat');
    B.box(1.5, 0.22, 0.42, { p: [0, 0.06, 0], c: 0xe9eeec, k: 'far' });
    B.box(0.42, 0.26, 0.3, { p: [-0.25, 0.3, 0], c: 0xdfe6e4, k: 'far' });
    B.cyl(0.012, 0.012, 0.5, 4, { p: [-0.25, 0.66, 0], c: 0xdfe6e4, k: 'far' });
    B.box(1.9, 0.02, 0.5, { p: [-0.2, 0.01, 0], c: 0xf4fbfa, k: 'far' });
    B.build(farB, M, { puddle: false });
    farB.scale.setScalar(0.85);
    life.farBoat = farB;
    scene.add(farB);
  }

  // ================= update =================
  const cam = new THREE.Vector3();
  life.gullPos = (i, w, out) => gullPos(gulls[i], w, out);
  life.reset = () => { catReset(); for (const G of gulls) G.off = G.off0; for (const S of SCHOOLS) S.scatterT = -100; };
  life.update = (w, dt, camera) => {
    cam.copy(camera.position);
    // ---- boat D + wake ----
    const d = boatD(w);
    wakePts.length = 0;
    for (let i = 0; i < 16; i++) {
      const age = 0.5 * i + 0.3, st = boatD(w - age);
      const amp = st.away ? clamp(st.speed / 3.2, 0, 1) * (age < 9.5 ? 1 : 0) : 0;
      wakePts.push({ x: st.x - Math.cos(st.yaw) * 3.0, z: st.z + Math.sin(st.yaw) * 3.0, age, amp });
      U.uWake.value[i].set(st.x - Math.cos(st.yaw) * 3.0, st.z + Math.sin(st.yaw) * 3.0, age, amp);
    }
    const tw = sinceCastOff(w);
    const attach = 1 - sstep(-2.6, -0.4, tw) + sstep(TRIP + 0.4, TRIP + 2.6, tw);
    ropes[6].attach = attach; ropes[7].attach = attach;
    // ---- boats ----
    const order = ['A', 'B', 'C', 'D'];
    order.forEach((t, i) => {
      const b = boats[t], g = b.group;
      const g0 = U.uGust.value, gu = g0.w * sstep(-1.5, 2.0, g0.z - (g.position.x * g0.x + g.position.z * g0.y)) * sstep(42.0, 9.0, g0.z - (g.position.x * g0.x + g.position.z * g0.y));
      const wk = wakeAt(g.position.x, g.position.z);
      let roll = (0.034 + 0.012 * Math.sin(w * 0.23 + i)) * Math.sin(w * (1.45 + i * 0.13) + i * 1.7) + 0.012 * Math.sin(w * 2.3 + i * 0.6);
      let pitch = 0.015 * Math.sin(w * (1.1 + i * 0.17) + i * 2.3) + 0.007 * Math.sin(w * 1.9 + i);
      let heave = 0.03 * Math.sin(w * (1.3 + i * 0.11) + i);
      roll += gu * 0.035 + wk * 0.05 * Math.sin(w * 3.1 + i); heave += wk * 0.06 * Math.sin(w * 2.6 + i * 2); pitch += wk * 0.02 * Math.sin(w * 2.2 + i);
      let x = b.spec.pos[0], z = b.spec.pos[1], yaw = 0;
      if (t === 'D') {
        x = d.x; z = d.z; yaw = d.yaw;
        if (d.away) {
          const d2 = boatD(w + 0.15), turn = angDiff(d2.yaw, d.yaw) / 0.15;
          roll = -clamp(turn * 0.22, -0.12, 0.12) + 0.02 * Math.sin(w * 1.9) * (d.speed / 3);
          pitch = 0.028 * clamp(d.speed / 3, 0, 1) + 0.008 * Math.sin(w * 2.4);
          heave = 0.02 * Math.sin(w * 2.0) + 0.012 * clamp(d.speed / 3, 0, 1);
        } else { x += 0.04 * Math.sin(w * 0.8); }
      } else { x += 0.05 * Math.sin(w * 0.8 + i * 2.1) + wk * 0.05; }
      g.position.set(x, heave, z); g.rotation.set(roll, yaw, pitch);
      if (b.flag) b.flag.rotation.y = Math.atan2(-U.uWindDir.value.y, U.uWindDir.value.x) - yaw;
      g.updateMatrixWorld(true);
    });
    for (const r of ropes) r.update();
    for (const cb of cabinBeams) cb.beam.syncWorldDir(sunTravel, cb.boat.group.matrixWorld);
    // ---- buoys ----
    for (const b of props.buoys) {
      const wk = wakeAt(b.x, b.z);
      b.group.position.y = 0.025 * Math.sin(w * 1.6 + b.ph) + 0.05 * wk * Math.sin(w * 2.8 + b.ph);
      b.group.rotation.x = 0.06 * Math.sin(w * 1.2 + b.ph) + 0.22 * wk * Math.sin(w * 2.4 + b.ph);
      b.group.rotation.z = 0.06 * Math.sin(w * 1.0 + b.ph * 2) + 0.18 * wk * Math.cos(w * 2.1 + b.ph);
    }
    // ---- windsock ----
    {
      const ws = props.windsock, p = ws.position;
      const g0 = U.uGust.value, along = p.x * g0.x + p.z * g0.y, dd = g0.z - along;
      const gu = g0.w * sstep(-1.5, 2.0, dd) * sstep(42.0, 9.0, dd);
      const wind = U.uWindBase.value + gu * 1.0 + 0.05 * Math.sin(w * 2.3);
      const droop = 1.05 - 0.98 * clamp(wind, 0, 1) + 0.05 * Math.sin(w * 3.1);
      ws.rotation.set(0, Math.atan2(-U.uWindDir.value.y, U.uWindDir.value.x) + 0.12 * Math.sin(w * 1.3) * (1 - gu), -droop);
    }
    // ---- gulls ----
    for (const G of gulls) {
      const T = G.Pd ? G.Pd + G.Fd : 1;
      let tau = G.perch ? (((w + G.off) % T) + T) % T : 0;
      let perched = G.perch && tau < G.Pd;
      if (perched && tau > 1.3) {
        perchPos(G, w, site);
        let go = site.distanceTo(cam) < 3.3;
        if (G.perch === 'boatD' && d.away) go = true;
        if (G.perch === 'water' && wakeAt(site.x, site.z) > 0.25) go = true;
        if (go) { forceTakeoff(G, w); tau = G.Pd; perched = false; }
      }
      const m = G.m;
      gullPos(G, w, _a); gullPos(G, w + 0.06, _b); gullPos(G, w - 0.06, _c);
      const vx = _b.x - _c.x, vy = _b.y - _c.y, vz = _b.z - _c.z, sp = Math.hypot(vx, vz);
      let yaw, pitch = 0, bank = 0, fold = 0, flap = 0;
      if (perched || sp < 1e-4) { yaw = G.perch === 'bollard' ? 0.9 : (G.perch === 'water' ? 2.2 : 0.4); fold = 1; }
      else {
        yaw = Math.atan2(-vz, vx); pitch = clamp(Math.atan2(vy, sp), -0.7, 0.7);
        gullPos(G, w + 0.3, _b); gullPos(G, w - 0.3, _c);
        bank = clamp(-angDiff(Math.atan2(-(_b.z - _c.z), _b.x - _c.x), yaw) * 1.6, -0.6, 0.6);
        let u = 0; if (G.perch) u = (tau - G.Pd) / G.Fd;
        const near = G.perch ? Math.max(1 - sstep(0, 0.2, u), sstep(0.78, 0.95, u)) : 0;
        fold = G.perch ? sstep(0.93, 0.99, u) : 0;
        const glide = sstep(-0.2, 0.5, Math.sin(w * 0.8 + G.i * 2.1));
        flap = (0.28 + 0.5 * glide) * (1 - fold) + near * 0.5;
        if (G.perch && u < 0.2) flap = 1.0 * (1 - fold);
      }
      m.g.position.copy(_a);
      m.g.rotation.set(bank * (1 - fold), yaw, pitch * (1 - fold));
      const ph = w * TAU * 2.7 + G.i * 1.9;
      for (const wg of m.wings) {
        const s = wg.side;
        wg.inner.rotation.set(s * ((flap * 0.75 * Math.sin(ph) + 0.14) * (1 - fold) - 0.5 * fold), s * (-1.42 * fold), 0);
        wg.outer.rotation.set(s * ((flap * 0.6 * Math.sin(ph - 1.0) - 0.12) * (1 - fold)), s * (-0.25 * fold), 0);
        wg.outer.scale.z = 1 - 0.6 * fold;
      }
    }
    // ---- cat ----
    catStep(dt, w);
    {
      const c = cat, st = catS;
      const resting = st.mode === 'rest', sitting = st.sitT > 0 && st.mode === 'walk', running = st.mode === 'run';
      const target = resting ? 0 : (sitting ? 2 : (running ? 3 : 1));
      st.pose += (target - st.pose) * Math.min(1, dt * 6);
      const walk = clamp(1 - Math.abs(st.pose - 1), 0, 1), sit = clamp(1 - Math.abs(st.pose - 2), 0, 1), run = clamp(1 - Math.abs(st.pose - 3), 0, 1), rest = clamp(1 - st.pose, 0, 1);
      const cyc = w * (running ? 17 : 8.5);
      c.root.position.set(st.x, dinghy.shelter[1] * rest + (L.QY) * (1 - rest), st.z);
      c.root.rotation.y = st.yaw;
      c.body.position.y = 0.1 * rest + 0.19 * (1 - rest) - 0.02 * sit + 0.012 * Math.sin(cyc * 2) * (walk + run);
      c.body.rotation.z = 0.5 * sit + 0.05 * Math.sin(cyc) * run;
      c.legs.forEach((lg, k) => {
        const diag = (k === 0 || k === 3) ? 0 : Math.PI;
        const sw = Math.sin(cyc + diag) * (0.5 * walk + 0.75 * run);
        lg.g.rotation.z = sw * (1 - sit) + (lg.front ? -0.5 * sit : 0.9 * sit) * 1;
        lg.g.scale.y = 1 - 0.85 * rest - (lg.front ? 0 : 0.7 * sit);
      });
      c.tail.forEach((tg, k) => {
        tg.rotation.z = (k < 3 ? 0.42 : 0.1) * (walk + run) * (1 - rest) - 0.06 * rest - 0.1 * sit;
        tg.rotation.y = (0.28 * rest) + 0.14 * Math.sin(w * 2.1 - k * 0.7) * (1 - rest) + 0.2 * sit;
      });
      // head: look at the camera when it comes close, otherwise idle glances
      c.root.updateMatrixWorld(true);
      c.head.getWorldPosition(_a);
      const dx = cam.x - _a.x, dy = cam.y - _a.y, dz = cam.z - _a.z, dist = Math.hypot(dx, dy, dz);
      const k = sstep(11, 6, dist) * (resting ? 1 : 0.75);
      const ly = Math.atan2(-dz, dx) - st.yaw, lp = Math.atan2(dy, Math.hypot(dx, dz));
      const idleY = 0.35 * Math.sin(w * 0.6) + 0.2 * Math.sin(w * 1.7 + 1.0), idleP = 0.12 + 0.1 * Math.sin(w * 0.9);
      const yawH = clamp(Math.atan2(Math.sin(ly), Math.cos(ly)), -1.25, 1.25), pitH = clamp(lp - c.body.rotation.z, -0.3, 0.95);
      st.look += (k - st.look) * Math.min(1, dt * 4);
      c.head.rotation.set(0, idleY * (1 - st.look) + yawH * st.look, (resting ? 0.1 : 0.0) + idleP * (1 - st.look) + pitH * st.look);
    }
    // ---- fish ----
    fishIdx = 0;
    for (const S of SCHOOLS) {
      const u0 = ((w * S.sp / S.len) % 1 + 1) % 1;
      S.curve.getPointAt(u0, S.center);
      const ts = w - S.scatterT;
      if (ts > 9 && S.center.distanceTo(cam) < 17 && cam.y < 4.5) S.scatterT = w;
      const a = sstep(0, 0.35, ts) * (1 - sstep(4.0, 7.5, ts));
      for (let i = 0; i < S.n; i++) {
        const f = fish[fishIdx++];
        const u = ((u0 + f.lag + 0.004 * Math.sin(w * 1.3 + f.ph)) % 1 + 1) % 1;
        S.curve.getPointAt(u, _f); S.curve.getTangentAt(u, _tg);
        const sx = f.ox + 0.12 * Math.sin(w * 1.1 + f.ph), sy = f.oy + 0.06 * Math.sin(w * 0.9 + f.ph * 2), sz = f.oz + 0.12 * Math.cos(w * 1.0 + f.ph);
        const ol = Math.hypot(f.ox, f.oz) || 1, push = a * (1.3 + 0.9 * Math.sin(f.ph * 3.0));
        _f.x += sx + f.ox / ol * push; _f.y += sy + a * 0.35 * Math.sin(f.ph * 5.0); _f.z += sz + f.oz / ol * push;
        _f.y = Math.min(_f.y, -0.45); _f.y = Math.max(_f.y, seabedY(_f.x, _f.z) + 0.3);
        _e.set(0, Math.atan2(-_tg.z, _tg.x) + 0.15 * Math.sin(w * 2.3 + f.ph) + a * 0.5 * Math.sin(f.ph * 4.0), 0);
        _q.setFromEuler(_e); _s.setScalar(f.sc);
        _m.compose(_f, _q, _s);
        fishMesh.setMatrixAt(fishIdx - 1, _m);
      }
    }
    fishMesh.instanceMatrix.needsUpdate = true;
    // ---- distant boat ----
    {
      const wl = ((w % LOOP) + LOOP) % LOOP;
      let x = null;
      for (const st of [8, 120, 228]) if (wl >= st && wl < st + 54) x = -10.5 + (wl - st) * 0.55;
      farB.visible = x !== null;
      if (x !== null) { farB.position.set(x, 0.02 * Math.sin(w * 1.4), -19.35); farB.rotation.y = 0; }
    }
  };
  return life;
}
