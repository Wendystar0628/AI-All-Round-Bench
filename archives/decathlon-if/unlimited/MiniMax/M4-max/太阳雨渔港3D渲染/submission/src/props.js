// props.js — quay furniture: bollards, lamp posts, wires, fish boxes, net racks, crane, buoys, vending machine,
// signs, windsock, flags, instrument cases, umbrella, tetrapods, wall growth, far breakwater dressing
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch, rng, tint, gridGeo, subUV, swapUV } from './geo.js';
import { toonMat, LAYER } from './core.js';
import { L, seabedY, MOUNDS } from './layout.js';
import { C, fishBox, crate, bucket, coil, bollard, bollardWrap, lampPost } from './parts.js';
import { BOAT_SPECS, hullOutline } from './boats.js';

export function addPropMaterials(M, T) {
  T.rope.repeat.set(22, 1);
  M.rope = toonMat({ vertexColors: true, map: T.rope, wet: 1.9 });
  M.rust = toonMat({ vertexColors: true, defines: { STAIN: 1, WASH: 1 }, stainCol: 0x7a4526, stain: 0.9 });
  M.net = toonMat({ vertexColors: true, map: T.net, defines: { NET: 1, WIND: 1 }, side: THREE.DoubleSide, transparent: true, depthWrite: false, swayAmp: 0.30, swayFreq: 1.9, wet: 0 });
  M.seaweed = toonMat({ vertexColors: true, defines: { SEAWEED: 1 }, side: THREE.DoubleSide, wet: 0 });
  M.umb = toonMat({ color: 0xeaf7f9, transparent: true, opacity: 0.2, side: THREE.DoubleSide, defines: { GLASS: 1 }, wet: 0 });
  M.bead = toonMat({ vertexColors: true, emissive: 0xffe2a0, spec: 1.0, shin: 30, wet: 0 });
  M.signPort = toonMat({ map: T.signPort, wet: 0 });
  M.vend = toonMat({ map: T.vending, emissiveMap: T.vendingGlow, emissiveAmt: 0.5, wet: 0 });
  M.buoy = toonMat({ map: T.buoys, wet: 1.3 });
  M.lampGlow = toonMat({ vertexColors: true, emissive: 0x9a8a66, wet: 0 });
  M.stickers = toonMat({ map: T.stickers, wet: 0, spec: 0.3 });
  M.plate = toonMat({ map: T.plate, spec: 1.0, shin: 40, wet: 0 });
}

function tetrapodGeo(s) {
  const parts = [];
  for (const d of [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]) {
    const g = new THREE.CylinderGeometry(0.24 * s, 0.37 * s, 0.8 * s, 8, 1, false); g.translate(0, 0.4 * s, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(d[0], d[1], d[2]).normalize()));
    parts.push(g);
  }
  parts.push(new THREE.SphereGeometry(0.42 * s, 8, 6));
  return mergeGeometries(parts);
}

function colorize(g, hex) {
  const n = g.attributes.position.count, arr = new Float32Array(n * 3), c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function setUV(g, w, ph) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, w, ph); return g; }

function netMesh(M, w, h, col) {
  const g = gridGeo(18, 8, (i, j) => [(i / 18 - 0.5) * w, -j / 8 * h, Math.sin(i / 18 * Math.PI * 6) * 0.09 * (j / 8) + Math.sin(i / 18 * Math.PI) * 0.14 * (j / 8)]);
  swapUV(g); colorize(g, col);
  return new THREE.Mesh(g, M.net);
}
// rope with floats that sways in the wind (uv.x = sway weight)
function floatString(M, a, b, sag, n, R) {
  const parts = [], pts = [];
  const P = (t) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t);
  const seg = 24, rad = 0.02, pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = P(t), w = Math.sin(t * Math.PI);
    for (let k = 0; k < 5; k++) { const an = k / 5 * Math.PI * 2; pos.push(p.x, p.y + Math.cos(an) * rad, p.z + Math.sin(an) * rad); uv.push(w, t); }
    if (i > 0) for (let k = 0; k < 5; k++) { const a0 = (i - 1) * 5 + k, a1 = (i - 1) * 5 + (k + 1) % 5, b0 = i * 5 + k, b1 = i * 5 + (k + 1) % 5; idx.push(a0, b0, a1, a1, b0, b1); }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
  parts.push(colorize(tg.toNonIndexed(), C.ROPE2));
  const cols = [0xf47a2a, 0xf6c62a, 0xf4f1e6, 0xf47a2a, 0x3f86b3];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.7) / (n + 0.4), p = P(t);
    const sg = new THREE.SphereGeometry(0.085, 8, 6).toNonIndexed(); sg.deleteAttribute('uv');
    sg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count * 2).fill(0).map((v, k) => (k % 2 ? t : Math.sin(t * Math.PI))), 2));
    sg.translate(p.x, p.y - 0.05, p.z);
    parts.push(colorize(sg, cols[i % cols.length]));
  }
  const g = mergeGeometries(parts);
  const m = new THREE.Mesh(g, M.sway);
  return m;
}

export function buildProps(scene, M, T) {
  const B = new Batch('props'), BL = new Batch('lamps'), BS = new Batch('shore');
  const R = rng(4242);
  const QY = L.QY;
  const out = { buoys: [], drips: [], lampTops: [], nets: [], mapShapes: [] };

  // ---------- bollards ----------
  const BOLL = [[-11.75, 3.15], [-11.75, 0.15], [-11.75, -3.15], [-11.75, -6.4], [-11.75, -9.3], [-6, 8.75], [0.5, 8.75], [6.6, 8.75], [15.5, 8.75], [-4.6, -10.75], [2.2, -10.75], [-8.5, -10.75]];
  BOLL.forEach(([x, z], i) => {
    bollard(B, x, QY, z, i * 0.7);
    const hang = (i === 4 || i === 5 || i === 7 || i === 8 || i === 11);
    if (hang) {
      // slack line over the edge, trailing into the water
      const ex = x < -11.2 ? [x + 0.72, z + 0.12] : (z > 8 ? [x + 0.15, z - 0.72] : [x + 0.1, z + 0.72]);
      const nx = x < -11.2 ? 0.17 : (z > 8 ? 0 : 0), nz = x < -11.2 ? 0 : (z > 8 ? -0.17 : 0.17);
      bollardWrap(B, x, QY, z, 3, [ex[0], QY + 0.3, ex[1]]);
      B.tube([[ex[0], QY + 0.3, ex[1]], [ex[0] + nx * 0.3, QY + 0.27, ex[1] + nz * 0.3], [ex[0] + nx * 1.5, QY - 0.1, ex[1] + nz * 1.5], [ex[0] + nx * 1.7, 0.4, ex[1] + nz * 1.7], [ex[0] + nx * 1.75, -0.9, ex[1] + nz * 1.75]], 0.036, { c: i % 2 ? C.ROPE : C.ROPE2, k: 'rope', seg: 40, rs: 6 });
    }
  });
  out.bollards = BOLL.map(([x, z]) => new THREE.Vector3(x, QY + 0.36, z));

  // ---------- lamp posts + wires ----------
  const LAMPS = [[-12.15, 1.65, 0], [-12.15, -6.0, 0], [-3.5, 9.25, Math.PI / 2], [5.5, 9.25, Math.PI / 2], [15.2, 9.25, Math.PI / 2], [-7.5, -11.55, -Math.PI / 2]];
  const tops = [];
  LAMPS.forEach(([x, z, ry]) => {
    const lp = lampPost(BL, x, QY, z, ry);
    out.drips.push(...lp.drips.map(p => ({ p, kind: 'lamp' })));
    tops.push(lp.top); out.lampTops.push(lp.top);
  });
  // utility pole at the far corner
  BL.cyl(0.09, 0.13, 6.6, 8, { p: [18.4, QY + 3.3, 18.4], k: 'conc', c: 0xb9bfbd });
  BL.box(1.5, 0.09, 0.09, { p: [18.4, QY + 6.1, 18.4], ry: 0.6, c: 0x8a9298, k: 'matte' });
  BL.box(1.1, 0.08, 0.08, { p: [18.4, QY + 5.6, 18.4], ry: 0.6, c: 0x8a9298, k: 'matte' });
  BL.cyl(0.2, 0.2, 0.55, 10, { p: [18.52, QY + 5.0, 18.3], c: 0x9aa3a8, k: 'matte' });
  for (const s of [-0.6, 0, 0.6]) BL.cyl(0.035, 0.045, 0.12, 6, { p: [18.4 + Math.cos(0.6) * s, QY + 6.2, 18.4 - Math.sin(0.6) * s], c: 0xf4f1e6, k: 'gloss' });
  const pole = [18.4, QY + 6.25, 18.4];
  const wire = (a, b, sag) => B.rope(a, b, sag, 0.011, { c: 0x2f3a40, k: 'matte', seg: 14, rs: 4 });
  wire(tops[0].toArray(), tops[1].toArray(), 0.45);
  wire(tops[0].toArray(), [-15.6, 4.35, 5.6], 0.22);
  wire(tops[1].toArray(), tops[5].toArray(), 0.38);
  wire(tops[2].toArray(), tops[3].toArray(), 0.5);
  wire(tops[3].toArray(), tops[4].toArray(), 0.5);
  wire(tops[4].toArray(), pole, 0.55);
  wire(pole, tops[2].toArray(), 0.95);
  wire(tops[2].toArray(), [-13.6, 5.05, 9.0], 0.3);
  wire(tops[5].toArray(), [2.7, QY + 4.9, -11.3], 0.3);

  // ---------- fish boxes & crates ----------
  const stack = (x, z, n, o = {}) => { for (let i = 0; i < n; i++) fishBox(B, x + (R() - 0.5) * 0.04, QY + i * 0.335, z + (R() - 0.5) * 0.04, (o.ry || 0) + (R() - 0.5) * 0.16); };
  const crates = (x, z, n, ry = 0) => { for (let i = 0; i < n; i++) crate(B, x + (R() - 0.5) * 0.03, QY + i * 0.3, z + (R() - 0.5) * 0.03, ry + (R() - 0.5) * 0.14); };
  stack(-12.55, 9.15, 3, { ry: 0.1 }); fishBox(B, -12.5, QY, 9.85, -0.3, { open: true }); crates(-12.55, 10.55, 2, 0.1);
  stack(-12.95, -2.25, 2, { ry: 1.5 }); crate(B, -13.0, QY, -3.0, 1.4); fishBox(B, -13.75, QY, -2.6, 0.4, { open: true });
  stack(-13.3, 6.5, 3, { ry: 0.05 }); crate(B, -13.4, QY, 5.3, 0.3);
  stack(6.9, 9.7, 2, { ry: 0.2 }); fishBox(B, 6.85, QY, 10.45, -0.15, { open: true }); crate(B, 6.1, QY, 9.9, 0.5);
  crates(3.2, 17.7, 3, 0.2); fishBox(B, 3.95, QY, 17.75, -0.2);
  stack(-9.4, -11.25, 2, { ry: 0.0 }); fishBox(B, -8.65, QY, -11.2, 0.3, { open: true });
  stack(16.2, 10.4, 2, { ry: 1.3 }); crate(B, 16.3, QY, 11.2, 1.2);
  // loose gear on the quay
  bucket(B, -12.2, QY, 8.5, 0x3f86b3, 1.0); bucket(B, 7.4, QY, 9.2, 0xf6c62a, 1.0);
  coil(B, -12.4, QY, -7.4, C.ROPE, 1.2); coil(B, 14.4, QY, 9.5, C.ROPE2, 1.1); coil(B, -13.6, QY, 3.0, C.ROPE, 1.0);

  // ---------- net drying racks ----------
  const rack = (cx, cz, alongX, w, h, col) => {
    const dx = alongX ? w / 2 : 0, dz = alongX ? 0 : w / 2;
    for (const s of [-1, 1]) {
      B.cyl(0.035, 0.035, h, 6, { p: [cx + s * dx, QY + h / 2, cz + s * dz], c: 0x8a6a55, k: 'rust' });
      B.rods([[cx + s * dx, QY + h * 0.7, cz + s * dz], [cx + s * dx * 1.25, QY, cz + s * dz * 1.25]], 0.025, { c: 0x8a6a55, k: 'rust' });
    }
    B.rods([[cx - dx, QY + h, cz - dz], [cx + dx, QY + h, cz + dz]], 0.03, { c: 0x8a6a55, k: 'rust' });
    B.rods([[cx - dx, QY + h * 0.42, cz - dz], [cx + dx, QY + h * 0.42, cz + dz]], 0.022, { c: 0x8a6a55, k: 'rust' });
    const net = netMesh(M, w, h * 0.78, col);
    net.position.set(cx, QY + h - 0.02, cz); net.rotation.y = alongX ? 0 : Math.PI / 2;
    net.layers.enable(LAYER.SHADOW); scene.add(net); out.nets.push(net);
    for (let i = 0; i <= 8; i++) { const t = i / 8 - 0.5; B.sph(0.06, { p: [cx + t * w * alongX, QY + h + 0.03, cz + t * w * (!alongX)], c: i % 2 ? 0xf47a2a : 0xf6c62a }); }
    return [cx - dx, QY + h * 0.42, cz - dz, cx + dx, QY + h * 0.42, cz + dz];
  };
  const r1 = rack(-16.3, -5.6, false, 3.2, 2.25, 0x2f6b5e);
  const r2 = rack(1.4, 17.1, true, 3.0, 2.15, 0x3a7a6a);
  const fs1 = floatString(M, [r1[0], r1[1], r1[2]], [r1[3], r1[4], r1[5]], 0.28, 11, R); scene.add(fs1); out.nets.push(fs1);
  B.cyl(0.03, 0.03, 1.0, 5, { p: [-8.6, QY + 0.5, 16.6], c: 0x8a6a55, k: 'rust' }); B.cyl(0.03, 0.03, 1.0, 5, { p: [-5.4, QY + 0.5, 16.6], c: 0x8a6a55, k: 'rust' });
  const fs2 = floatString(M, [-8.6, QY + 0.96, 16.6], [-5.4, QY + 0.96, 16.6], 0.3, 12, R); scene.add(fs2); out.nets.push(fs2);
  const fs3 = floatString(M, [r2[0], r2[1], r2[2]], [r2[3], r2[4], r2[5]], 0.26, 10, R); scene.add(fs3); out.nets.push(fs3);

  // ---------- hand winch + small jib crane ----------
  {
    const cx = -12.2, cz = 7.2, PC = 0xd9823a;
    B.cyl(0.3, 0.36, 0.14, 10, { p: [cx, QY + 0.07, cz], c: 0x6a7076, k: 'rust' });
    B.cyl(0.1, 0.13, 3.3, 10, { p: [cx, QY + 1.65, cz], c: PC, k: 'rust' });
    const tip = [cx + 2.9, QY + 3.75, cz - 0.5];
    B.rods([[cx, QY + 2.3, cz], tip], 0.06, { c: PC, k: 'rust', rs: 6 });
    B.rods([[cx, QY + 3.25, cz], [cx + 1.5, QY + 3.05, cz - 0.26]], 0.03, { c: PC, k: 'rust' });
    B.tor(0.1, 0.03, { p: tip, ry: Math.PI / 2, c: 0x5a646b, k: 'metal' });
    B.rods([tip, [tip[0], QY + 1.5, tip[2]]], 0.012, { c: 0x2f3a40, k: 'matte' });
    B.tor(0.07, 0.018, { p: [tip[0], QY + 1.42, tip[2]], c: 0x5a646b, k: 'metal', arc: Math.PI * 1.4, r: [0, 0, -2.3] });
    B.cyl(0.012, 0.012, 0.16, 5, { p: [tip[0], QY + 1.3, tip[2]], c: 0x5a646b, k: 'metal' });
    // winch: drum, frame, crank
    B.cyl(0.17, 0.17, 0.44, 12, { p: [cx - 0.38, QY + 0.62, cz + 0.1], r: [Math.PI / 2, 0, 0], c: 0x8a5a34, k: 'rust' });
    for (const s of [-1, 1]) B.box(0.5, 0.62, 0.05, { p: [cx - 0.38, QY + 0.31, cz + 0.1 + s * 0.27], c: 0x5a6a70, k: 'rust' });
    B.cyl(0.26, 0.26, 0.04, 14, { p: [cx - 0.38, QY + 0.62, cz + 0.4], r: [Math.PI / 2, 0, 0], c: 0x5a646b, k: 'metal' });
    B.rods([[cx - 0.38, QY + 0.62, cz + 0.42], [cx - 0.38, QY + 0.62, cz + 0.55], [cx - 0.14, QY + 0.86, cz + 0.55], [cx - 0.14, QY + 0.86, cz + 0.68]], 0.02, { c: 0x39424a, k: 'matte' });
    B.rope([cx - 0.38, QY + 0.78, cz + 0.1], [cx, QY + 2.3, cz], 0.02, 0.014, { c: C.ROPE2, k: 'rope' });
    for (let i = 0; i < 4; i++) B.tor(0.18, 0.03, { p: [cx - 0.38, QY + 0.62, cz - 0.08 + i * 0.11], c: C.ROPE2, k: 'rope', rs: 5, ts: 14 });
  }

  // ---------- mooring buoys ----------
  const BUOYS = [[0.6, 3.3, 0], [6.6, -1.3, 1], [12.9, -5.3, 2], [12.6, 2.5, 3]];
  BUOYS.forEach(([x, z, cell]) => {
    const g = new THREE.Group();
    const bb = new Batch('buoy');
    const body = new THREE.CylinderGeometry(0.3, 0.36, 0.62, 14, 1, true); subUV(body, cell, 0, 4, 1); body.translate(0, 0.12, 0);
    bb.add(body, { k: 'buoy', uv: true });
    bb.cone(0.3, 0.26, 14, { p: [0, 0.56, 0], c: 0xe2683a, k: 'gloss' });
    bb.cyl(0.36, 0.36, 0.06, 14, { p: [0, -0.19, 0], c: 0x3a4046 });
    bb.tor(0.07, 0.016, { p: [0, 0.74, 0], c: 0x5a646b, k: 'metal' });
    bb.build(g, M, { puddle: false });
    g.position.set(x, 0, z); g.rotation.y = R() * 6; scene.add(g);
    B.rods([[x, -0.2, z], [x + 0.15, seabedY(x + 0.15, z) + 0.02, z + 0.1]], 0.018, { c: 0x4a4f52, k: 'matte' });
    B.box(0.4, 0.14, 0.4, { p: [x + 0.15, seabedY(x + 0.15, z) + 0.05, z + 0.1], c: 0x6a7076, k: 'conc' });
    out.buoys.push({ group: g, x, z, ph: R() * 6.28 });
    out.mapShapes.push({ type: 'circle', x, z, r: 0.34 });
  });

  // ---------- landing net + bucket against the warehouse wall ----------
  B.rods([[-13.22, QY + 0.02, 8.55], [-13.46, QY + 2.45, 8.62]], 0.02, { c: 0xc9a877, k: 'toon' });
  B.tor(0.24, 0.014, { p: [-13.47, QY + 2.68, 8.63], r: [0, Math.PI / 2, 0.12], c: 0x8a9298, k: 'metal' });
  { const g = new THREE.ConeGeometry(0.24, 0.5, 10, 1, true); g.rotateZ(-Math.PI / 2); g.translate(-13.2, QY + 2.66, 8.63); B.add(g, { k: 'net', c: 0x2f6b5e, uv: true }); }
  bucket(B, -13.2, QY, 8.98, 0x3f86b3, 1.0);

  // ---------- vending machine with rusty canopy ----------
  {
    const vx = -13.13, vz = 14.2;
    B.box(0.7, 1.83, 0.9, { p: [vx, QY + 0.915, vz], c: 0xe9eeec, k: 'gloss' });
    B.plane(0.9, 1.83, { p: [vx + 0.356, QY + 0.915, vz], ry: Math.PI / 2, k: 'vend', uv: true });
    B.box(1.12, 0.035, 1.3, { p: [vx + 0.12, QY + 2.02, vz], r: [0, 0, -0.17], c: 0x9a6a4a, k: 'rust' });
    for (const s of [-1, 1]) B.rods([[vx - 0.33, QY + 1.75, vz + s * 0.55], [vx + 0.6, QY + 1.93, vz + s * 0.55]], 0.016, { c: 0x6a5a4a, k: 'rust' });
    B.box(0.36, 0.7, 0.36, { p: [vx + 0.05, QY + 0.35, vz + 0.75], c: 0x3f86b3, k: 'gloss' });
    B.cyl(0.1, 0.1, 0.02, 10, { p: [vx + 0.05, QY + 0.705, vz + 0.75], c: 0x1b262e });
  }

  // ---------- harbour sign ----------
  {
    const sx = -9.4, sz = 10.8, yaw = 0.35, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const k of [-1, 1]) B.cyl(0.04, 0.045, 2.3, 6, { p: [sx + k * 0.72 * c, QY + 1.15, sz - k * 0.72 * s], c: 0x8a9298, k: 'rust' });
    B.box(1.62, 1.14, 0.05, { p: [sx, QY + 1.62, sz], ry: yaw, c: 0xdfe3df, k: 'toon' });
    B.plane(1.58, 1.1, { p: [sx + s * 0.03, QY + 1.62, sz + c * 0.03], ry: yaw, k: 'signPort', uv: true });
  }

  // ---------- windsock pole (the sock itself is a separate swaying mesh) ----------
  {
    const px = -12.7, pz = -8.8, h = 3.7, lean = 0.09;
    B.cyl(0.035, 0.05, h, 6, { p: [px + Math.sin(lean) * h / 2, QY + Math.cos(lean) * h / 2, pz], r: [0, 0, -lean], c: 0xe9ece8, k: 'gloss' });
    B.cyl(0.1, 0.13, 0.16, 8, { p: [px, QY + 0.08, pz], c: 0x8a9298, k: 'conc' });
    const top = [px + Math.sin(lean) * h, QY + Math.cos(lean) * h, pz];
    const sock = new THREE.Group();
    const sg = gridGeo(10, 8, (i, j) => { const t = i / 10, r = 0.3 - 0.19 * t, a = j / 8 * Math.PI * 2; return [t * 1.5, Math.cos(a) * r, Math.sin(a) * r]; });
    const n = sg.attributes.position.count, arr = new Float32Array(n * 3), uv = sg.attributes.uv;
    const co = new THREE.Color(0xf47a2a), cw = new THREE.Color(0xf7f8f3);
    for (let i = 0; i < n; i++) { const t = uv.getX(i); const cc = Math.floor(t * 5) % 2 ? cw : co; arr[i * 3] = cc.r; arr[i * 3 + 1] = cc.g; arr[i * 3 + 2] = cc.b; uv.setXY(i, t, uv.getY(i) * 0.2); }
    sg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    const sm = new THREE.Mesh(sg, M.sway); sock.add(sm);
    sock.rotation.order = 'YZX'; sock.position.set(top[0], top[1] - 0.32, top[2]);
    scene.add(sock);
    B.tor(0.3, 0.014, { p: [top[0], top[1] - 0.32, top[2]], ry: Math.PI / 2, c: 0x8a9298, k: 'metal' });
    B.rods([[top[0], top[1], top[2]], [top[0], top[1] - 0.05, top[2]]], 0.012, { c: 0x8a9298 });
    out.windsock = sock;
  }

  // ---------- pennant flags strung between two lamp posts ----------
  {
    const a = [-3.5, QY + 2.85, 9.25], b = [5.5, QY + 2.85, 9.25], sag = 0.42, n = 16;
    const P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] - sag * 4 * t * (1 - t), a[2]];
    B.tube(Array.from({ length: 13 }, (_, i) => P(i / 12)), 0.008, { c: 0x2f3a40, k: 'matte', seg: 24, rs: 4 });
    const pos = [], uv = [], col = [], nor = [];
    const cols = [0x3f86b3, 0xf7f8f3, 0xd8402f, 0xf6c62a, 0x2f9aa0, 0xf7f8f3];
    const cc = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t0 = (i + 0.15) / n, t1 = (i + 0.85) / n, tm = (t0 + t1) / 2, p0 = P(t0), p1 = P(t1), pm = P(tm);
      pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], pm[0], pm[1] - 0.44, pm[2]);
      uv.push(0, i * 0.37, 0, i * 0.37, 1, i * 0.37);
      cc.setHex(cols[i % cols.length]);
      for (let k = 0; k < 3; k++) { col.push(cc.r, cc.g, cc.b); nor.push(0, 0, 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(g, M.sway); m.layers.enable(LAYER.SHADOW); scene.add(m); out.flags = m;
  }

  // ---------- instrument cases + transparent umbrella ----------
  {
    const sh = new THREE.Shape();
    const pts = [[-0.52, 0], [-0.5, 0.12], [-0.4, 0.2], [-0.26, 0.2], [-0.14, 0.135], [-0.02, 0.14], [0.1, 0.165], [0.2, 0.13], [0.26, 0.075], [0.48, 0.07], [0.54, 0.085], [0.56, 0], [0.54, -0.085], [0.48, -0.07], [0.26, -0.075], [0.2, -0.13], [0.1, -0.165], [-0.02, -0.14], [-0.14, -0.135], [-0.26, -0.2], [-0.4, -0.2], [-0.5, -0.12]];
    sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
    const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 8 });
    gg.rotateX(-Math.PI / 2);   // lie flat, extrude up
    const m1 = new THREE.Matrix4().makeTranslation(-12.3, QY + 0.02, 4.02).multiply(new THREE.Matrix4().makeRotationY(0.18));
    B.add(gg, { m: m1, c: 0xc3c9cc, k: 'metal' });
    const add1 = (g, c, k = 'metal') => B.add(g, { m: m1, c, k });
    add1(new THREE.BoxGeometry(1.1, 0.012, 0.012).translate(0, 0.062, 0.205), 0x8f979c);
    for (const x of [-0.36, 0.02, 0.4]) add1(new THREE.BoxGeometry(0.06, 0.03, 0.025).translate(x, 0.06, 0.19), 0x6f777c);
    add1(new THREE.BoxGeometry(0.16, 0.025, 0.04).translate(-0.1, 0.06, -0.215), 0x2a2e33, 'matte');
    { const g = subUV(new THREE.PlaneGeometry(0.13, 0.13), 0, 1, 2, 2); g.rotateX(-Math.PI / 2); g.rotateY(0.3); g.translate(-0.33, 0.142, 0.02); add1(g, 0xffffff, 'stickers'); }
    { const g = subUV(new THREE.PlaneGeometry(0.11, 0.11), 1, 1, 2, 2); g.rotateX(-Math.PI / 2); g.rotateY(-0.2); g.translate(0.08, 0.142, -0.03); add1(g, 0xffffff, 'stickers'); }
    { const g = subUV(new THREE.PlaneGeometry(0.1, 0.1), 3, 0, 2, 2); g.rotateX(-Math.PI / 2); g.rotateY(0.1); g.translate(0.42, 0.142, 0.0); add1(g, 0xffffff, 'stickers'); }
    // violin case
    const sh2 = new THREE.Shape();
    sh2.moveTo(-0.39, -0.1); sh2.lineTo(-0.36, -0.13); sh2.lineTo(0.3, -0.13); sh2.quadraticCurveTo(0.41, -0.12, 0.41, 0); sh2.quadraticCurveTo(0.41, 0.12, 0.3, 0.13); sh2.lineTo(-0.36, 0.13); sh2.lineTo(-0.39, 0.1); sh2.closePath();
    const vg = new THREE.ExtrudeGeometry(sh2, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 8 });
    vg.rotateX(-Math.PI / 2);
    const m2 = new THREE.Matrix4().makeTranslation(-12.36, QY + 0.02, 4.72).multiply(new THREE.Matrix4().makeRotationY(-0.1));
    B.add(vg, { m: m2, c: 0xcfd4d6, k: 'metal' });
    const add2 = (g, c, k = 'metal') => B.add(g, { m: m2, c, k });
    add2(new THREE.BoxGeometry(0.8, 0.012, 0.012).translate(0, 0.056, 0.135), 0x8f979c);
    for (const x of [-0.25, 0.22]) add2(new THREE.BoxGeometry(0.05, 0.028, 0.022).translate(x, 0.055, 0.125), 0x6f777c);
    add2(new THREE.BoxGeometry(0.14, 0.024, 0.035).translate(0.0, 0.055, -0.145), 0x2a2e33, 'matte');
    { const g = subUV(new THREE.PlaneGeometry(0.12, 0.12), 2, 0, 2, 2); g.rotateX(-Math.PI / 2); g.rotateY(-0.15); g.translate(-0.14, 0.132, 0.0); add2(g, 0xffffff, 'stickers'); }
    // rain beads on the cases
    for (let i = 0; i < 26; i++) { const mm = (i % 2 ? m2 : m1); const p = new THREE.Vector3((R() - 0.5) * 0.7, 0.145, (R() - 0.5) * 0.16).applyMatrix4(mm); B.sph(0.011 + R() * 0.008, { p: [p.x, p.y, p.z], c: 0xffffff, k: 'bead', ws: 6, hs: 4 }); }

    // umbrella
    const U = new THREE.Group();
    const UB = new Batch('umbrella');
    const Rr = 0.62, th = 0.997, cy = 0.8 - Rr;
    UB.add(new THREE.SphereGeometry(Rr, 16, 5, 0, Math.PI * 2, 0, th).translate(0, cy, 0), { k: 'umb' });
    UB.cyl(0.009, 0.009, 0.78, 5, { p: [0, 0.43, 0], c: 0xf4f4ee, k: 'gloss' });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, pts2 = [];
      for (let k = 0; k <= 5; k++) { const t = th * k / 5; pts2.push([Rr * Math.sin(t) * Math.cos(a), cy + Rr * Math.cos(t), Rr * Math.sin(t) * Math.sin(a)]); }
      UB.tube(pts2, 0.006, { c: 0xf4f4ee, k: 'gloss', seg: 8, rs: 4 });
      UB.sph(0.012, { p: [pts2[5][0], pts2[5][1], pts2[5][2]], c: 0xf4f4ee, k: 'gloss', ws: 6, hs: 4 });
    }
    UB.cone(0.014, 0.08, 6, { p: [0, 0.84, 0], c: 0xf4f4ee, k: 'gloss' });
    UB.tube([[0, 0.06, 0], [0, 0.0, 0], [0.03, -0.045, 0], [0.075, -0.03, 0], [0.085, 0.01, 0]], 0.013, { c: 0xf4f4ee, k: 'gloss', seg: 12, rs: 5 });
    for (let i = 0; i < 30; i++) { const a = R() * 6.28, t = R() * th * 0.95; UB.sph(0.01 + R() * 0.007, { p: [(Rr + 0.004) * Math.sin(t) * Math.cos(a), cy + (Rr + 0.004) * Math.cos(t), (Rr + 0.004) * Math.sin(t) * Math.sin(a)], c: 0xffffff, k: 'bead', ws: 6, hs: 4 }); }
    UB.build(U, M, { puddle: true });
    U.position.set(-11.74, QY + 0.05, 5.8); U.rotation.set(0.0, 0.25, -0.42);
    scene.add(U);
    out.umbrella = U;
    U.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; const p = new THREE.Vector3(Rr * Math.sin(th) * Math.cos(a), cy + Rr * Math.cos(th) - 0.01, Rr * Math.sin(th) * Math.sin(a)).applyMatrix4(U.matrixWorld); out.drips.push({ p: [p.x, p.y, p.z], kind: 'umbrella' }); }
  }

  // ---------- tetrapods ----------
  const TG = tetrapodGeo(1);
  const tetra = (x, y, z, s, k = 'conc') => B.add(s === 1 ? TG : tetrapodGeo(s), { p: [x, y, z], r: [R() * 6.28, R() * 6.28, R() * 6.28], c: tint(0xdde2df, 0.05, R), k });
  const pile = (cx, cz, rad, n, xmax, zmax) => {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, r = rad * Math.sqrt(R()) * 0.86;
      const x = Math.min(xmax, cx + Math.cos(a) * r), z = Math.min(zmax, cz + Math.sin(a) * r);
      const y = Math.max(seabedY(x, z), MOUNDS.find(m => m[0] === cx && m[1] === cz)[3] - 3.2 * (r / rad) * (r / rad)) + 0.3 + (1 - r / rad) * R() * 0.95;
      tetra(x, y, z, 1);
    }
    out.mapShapes.push({ type: 'circle', x: cx, z: cz, r: rad * 0.9, foam: true, foamR: 2.2 });
  };
  pile(17.3, 4.6, 3.4, 27, 19.25, 7.55);
  pile(5.0, -11.2, 2.1, 15, 5.75, 99);
  for (let x = -9.6; x < 2.6; x += 0.92) tetra(x + (R() - 0.5) * 0.3, 0.02 + R() * 0.3, -13.05 - R() * 0.4, 1);
  out.mapShapes.push({ type: 'box', x0: -10.2, x1: 3.2, z0: -13.9, z1: -12.4, foam: true, foamR: 1.6 });
  for (let x = -10.2; x < 19.4; x += 1.25) tetra(x + (R() - 0.5) * 0.3, 0.35 + R() * 0.12, -18.98 - R() * 0.1, 0.34, 'far');
  B.cyl(0.14, 0.18, 1.3, 8, { p: [19.3, 1.55, -18.3], c: 0xe9ece8, k: 'far' });
  B.cyl(0.15, 0.15, 0.3, 8, { p: [19.3, 2.25, -18.3], c: 0xd8402f, k: 'far' });
  B.sph(0.1, { p: [19.3, 2.45, -18.3], c: 0xf4f1e6, k: 'far' });

  // ---------- mooring rings + rusty ladder ----------
  for (const z of [-0.8, -4.0, -7.4]) { B.box(0.05, 0.24, 0.24, { p: [L.PX + 0.16, 0.98, z], c: 0x8a5a34, k: 'rust' }); B.tor(0.1, 0.022, { p: [L.PX + 0.21, 0.86, z], ry: Math.PI / 2, c: 0x8a5a34, k: 'rust', rs: 5, ts: 12 }); }
  for (const x of [-4, 3, 16.5]) { B.box(0.24, 0.24, 0.05, { p: [x, 0.98, L.EZ - 0.16], c: 0x8a5a34, k: 'rust' }); B.tor(0.1, 0.022, { p: [x, 0.86, L.EZ - 0.21], c: 0x8a5a34, k: 'rust', rs: 5, ts: 12 }); }
  {
    const z = -8.75, x = L.PX + 0.2;
    for (const s of [-1, 1]) B.rods([[x - 0.5, QY + 0.3, z + s * 0.22], [x - 0.12, QY + 0.34, z + s * 0.22], [x, QY + 0.05, z + s * 0.22], [x, -1.7, z + s * 0.22]], 0.022, { c: 0x8a4a2a, k: 'rust' });
    for (let y = QY - 0.1; y > -1.6; y -= 0.3) B.rods([[x, y, z - 0.22], [x, y, z + 0.22]], 0.016, { c: 0x8a4a2a, k: 'rust' });
  }

  // ---------- barnacles, oysters, seaweed on the walls ----------
  const walls = [[L.PX, -10, L.PX, L.PLZ0, 1, 0], [L.PX, L.PLZ1, L.PX, L.EZ, 1, 0], [L.PLX1, L.PLZ0, L.PLX1, L.PLZ1, 1, 0], [L.PLX0, L.PLZ0, L.PLX1, L.PLZ0, 0, -1],
    [L.PX, L.EZ, L.SLX0, L.EZ, 0, -1], [L.SLX1, L.EZ, 20, L.EZ, 0, -1], [L.PX, L.BWZ1, L.BWX1, L.BWZ1, 0, 1], [L.PX, L.BWZ0, L.BWX1, L.BWZ0, 0, -1], [L.BWX1, L.BWZ0, L.BWX1, L.BWZ1, 1, 0]];
  const wallPt = (w, t, off) => [w[0] + (w[2] - w[0]) * t + w[4] * off, w[1] + (w[3] - w[1]) * t + w[5] * off];
  for (const w of walls) {
    const len = Math.hypot(w[2] - w[0], w[3] - w[1]);
    const nb = Math.round(len * 15);
    for (let i = 0; i < nb; i++) {
      const p = wallPt(w, R(), 0.15 + R() * 0.05), y = -0.22 + Math.pow(R(), 1.4) * 0.62;
      BS.cone(0.028 + R() * 0.022, 0.045 + R() * 0.03, 5, { p: [p[0], y, p[1]], r: [w[5] * 1.57, 0, -w[4] * 1.57], c: R() > 0.3 ? 0xe6e6dc : 0xbfc4bb, k: 'matte' });
    }
    const no = Math.round(len * 2.2);
    for (let i = 0; i < no; i++) {
      const p = wallPt(w, R(), 0.16 + R() * 0.05), y = -0.35 + R() * 0.5;
      BS.ico(0.07 + R() * 0.05, 0, { p: [p[0], y, p[1]], s: [0.45 + R() * 0.3, 1, 1 + R() * 0.4], r: [R(), R() * 6, R()], c: R() > 0.5 ? 0xcfd2c6 : 0x9aa39c, k: 'matte' });
    }
    const ns = Math.round(len * 2.6);
    for (let i = 0; i < ns; i++) {
      const p = wallPt(w, R(), 0.17 + R() * 0.04), len2 = 0.45 + R() * 0.9, wd = 0.07 + R() * 0.08;
      const g = swapUV(gridGeo(1, 5, (a, b) => [(a - 0.5) * wd * (1 - b / 5 * 0.6), -b / 5 * len2, 0]));
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, R());
      g.rotateY(w[4] ? Math.PI / 2 : 0); g.translate(p[0], 0.12 + R() * 0.15, p[1]);
      BS.add(g, { k: 'seaweed', c: R() > 0.5 ? 0x4f8a52 : 0x6a8f3a, uv: true });
    }
  }
  // seaweed clumps on the seabed
  for (let i = 0; i < 46; i++) {
    const x = -9.5 + R() * 28, z = -19 + R() * 26, y = seabedY(x, z);
    if (y > -1.6) continue;
    const n = 3 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) {
      const len2 = 0.5 + R() * 0.8, wd = 0.08 + R() * 0.07;
      const g = swapUV(gridGeo(1, 5, (a, b) => [(a - 0.5) * wd * (1 - b / 5 * 0.7), b / 5 * len2, 0]));
      const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setY(q, R());
      g.rotateY(R() * 6.28); g.translate(x + (R() - 0.5) * 0.3, y - 0.03, z + (R() - 0.5) * 0.3);
      BS.add(g, { k: 'seaweed', c: R() > 0.4 ? 0x3f8f5a : 0x5f9a3a, uv: true });
    }
  }

  // ---------- puddles ----------
  const PUD = [[-13.35, 5.95, 1.25, 1], [-6.2, 12.6, 1.6, 1], [-1.4, 15.6, 1.3, 1], [3.6, 11.6, 1.1, 1], [9.6, 15.3, 1.7, 1], [15.6, 12.3, 1.2, 1], [16.6, 17.0, 1.0, 1],
    [-13.6, -2.6, 1.0, 1], [-14.2, -7.2, 0.9, 1], [-17.0, 17.6, 1.2, 1], [-12.7, 1.1, 0.7, 1], [5.0, 17.6, 0.9, 1]];
  PUD.forEach((p, i) => U_PUD(M, i, p));
  out.puddles = PUD;

  // moored hulls for the water map (foam rings)
  for (const t of ['A', 'B', 'C']) { const S = BOAT_SPECS[t]; out.mapShapes.push({ type: 'poly', pts: hullOutline(S.P).map(([x, z]) => [S.pos[0] + x, S.pos[1] + z]) }); }

  B.build(scene, M, { puddle: true });
  BL.build(scene, M, { puddle: true });
  BS.build(scene, M, { puddle: false });
  return out;
}

import { U } from './core.js';
function U_PUD(M, i, p) { U.uPuddle.value[i].set(p[0], p[1], p[2], p[3]); }
