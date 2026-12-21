// boats.js — hull generator, wheelhouse with a fully furnished interior, four moored boats, the upturned dinghy
import * as THREE from 'three';
import { Batch, rng, tint, gridGeo, fixWinding, subUV } from './geo.js';
import { toonMat, lin } from './core.js';
import { L, sstep, slipY } from './layout.js';
import { C, fishBox, crate, bucket, coil, tire, lifebuoy, cleat } from './parts.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function addBoatMaterials(M, T) {
  const hull = (bottom, stripe, y0 = 0.07, y1 = 0.17) => {
    const m = toonMat({ vertexColors: true, defines: { STAIN: 1, HULLPAINT: 1 }, spec: 0.3, shin: 50, sheen: 0.10, stainCol: 0xa8623a, stain: 0.75 });
    m.uniforms.uBootCol.value.copy(lin(bottom)); m.uniforms.uStripeCol.value.copy(lin(stripe)); m.uniforms.uBootY.value.set(y0, y1);
    return m;
  };
  M.hullA = hull(0x3a8f96, 0x2f5f86); M.hullB = hull(0xc0563f, 0x2f5f86); M.hullC = hull(0x2f6f9a, 0x1f3d52); M.hullD = hull(0x3a8f96, 0xe8552d);
  M.cabin = toonMat({ vertexColors: true, defines: { WASH: 1 }, spec: 0.35, shin: 50, fill: 0.05, wet: 0.6 });
  M.cabinIn = toonMat({ noCloud: true, vertexColors: true, fill: 0.22, wet: 0 });
  M.cloth = toonMat({ vertexColors: true, side: THREE.DoubleSide, wet: 0 });
  M.wood = toonMat({ vertexColors: true, map: T.planks, defines: { WASH: 1 } });
  M.radar = toonMat({ noCloud: true, color: 0x0a1410, map: T.radar, emissiveMap: T.radar, emissiveAmt: 1.25, wet: 0, fill: 0.1 });
  M.fish = toonMat({ noCloud: true, color: 0x0a1018, map: T.fishfinder, emissiveMap: T.fishfinder, emissiveAmt: 1.2, wet: 0, fill: 0.1 });
  M.radio = toonMat({ noCloud: true, color: 0x222222, map: T.radio, emissiveMap: T.radio, emissiveAmt: 0.9, wet: 0 });
  M.chart = toonMat({ noCloud: true, map: T.chart, wet: 0, fill: 0.15 });
  M.tide = toonMat({ noCloud: true, map: T.tide, wet: 0, fill: 0.15 });
  M.amulet = toonMat({ noCloud: true, map: T.amulet, wet: 0, fill: 0.15 });
  M.photos = toonMat({ noCloud: true, map: T.photos, wet: 0, fill: 0.15 });
  M.names = toonMat({ map: T.boatNames, wet: 0, spec: 0.2 });
  M.sway = toonMat({ vertexColors: true, defines: { WIND: 1 }, side: THREE.DoubleSide, swayAmp: 0.34, swayFreq: 3.0, wet: 0 });
}

// ---------------- hull ----------------
function section(P, s) {
  const t = Math.min(1, Math.max(0, (s - 0.30) / 0.70));
  const b = P.B / 2 * (s < 0.3 ? 0.86 + 0.14 * sstep(0, 0.3, s) : Math.pow(Math.cos(t * Math.PI / 2), 0.72));
  const h = P.F + (P.bowRise || 0) * Math.pow(s, 2.2) + (P.sternRise || 0) * Math.pow(1 - s, 3);
  const k = P.D * (1 - 0.92 * sstep(0.72, 1.0, s)) * (0.82 + 0.18 * sstep(0, 0.25, s));
  return { b, h, k };
}
function hullPt(P, s, u, side) {
  const { b, h, k } = section(P, s);
  const a = u * Math.PI / 2;
  const z = b * Math.pow(Math.sin(a), 0.62);
  const y = -k + (h + k) * (1 - Math.pow(Math.cos(a), 0.95));
  const x = (s - 0.5) * P.L + (P.rake || 0) * sstep(0.5, 1.0, s) * Math.pow(u, 1.6);
  return [x, y, z * side];
}
function uAt(P, s, y) {
  const { h, k } = section(P, s);
  const f = Math.min(1, Math.max(0, (y + k) / (h + k)));
  return Math.acos(Math.min(1, Math.pow(1 - f, 1 / 0.95))) / (Math.PI / 2);
}
function triGeo(tris) {
  const pos = [];
  for (const t of tris) for (const p of t) pos.push(p[0], p[1], p[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// waterline outline (local x/z) used for the foam ring in the water map
export function hullOutline(P, n = 20) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const s = i / n, p = hullPt(P, s, uAt(P, s, 0), 1); pts.push([p[0], p[2]]); }
  for (let i = n; i >= 0; i--) { const s = i / n, p = hullPt(P, s, uAt(P, s, 0), -1); pts.push([p[0], p[2]]); }
  return pts;
}

export function buildHull(B, P) {
  const NS = 26, NU = 10, yd = P.deckY, t = 0.045, k = P.k || 'hull';
  for (const side of [1, -1]) {
    const g = gridGeo(NS, NU, (i, j) => hullPt(P, i / NS, j / NU, side));
    fixWinding(g, V3(0, -P.D * 0.35, 0));
    B.add(g, { k, c: P.topCol, uv: P.uv });
  }
  const NSd = 22;
  const dg = gridGeo(NSd, 1, (i, j) => { const s = i / NSd; const p = hullPt(P, s, uAt(P, s, yd), 1); return [p[0], yd, (j * 2 - 1) * Math.max(0, p[2] - t)]; });
  fixWinding(dg, V3(0, -50, 0));
  B.add(dg, { k: P.deckK || 'toon', c: P.deckCol ?? 0xd9dcd6, uv: P.uv });
  for (const side of [1, -1]) {
    const ig = gridGeo(NSd, 1, (i, j) => { const s = i / NSd; const p = hullPt(P, s, j ? 1 : uAt(P, s, yd), side); return [p[0], p[1], p[2] - side * t]; });
    fixWinding(ig, V3(0, yd + 0.25, 0), true);
    B.add(ig, { k: P.innerK || 'toon', c: P.innerCol ?? P.topCol, uv: P.uv });
    const cg = gridGeo(NSd, 1, (i, j) => { const s = i / NSd; const p = hullPt(P, s, 1, side); return [p[0], p[1] + 0.012, p[2] + side * (0.02 - j * (t + 0.02))]; });
    fixWinding(cg, V3(0, -50, 0));
    B.add(cg, { k: 'toon', c: P.capCol ?? 0xe9ece8, uv: P.uv });
    const pts = [];
    for (let i = 0; i <= 18; i++) { const p = hullPt(P, i / 18, 1, side); pts.push([p[0], p[1] - 0.035, p[2] + side * 0.012]); }
    B.tube(pts, 0.034, { c: P.railCol ?? C.RUBBER, seg: 54, rs: 5 });
  }
  // transom (outer) and inner transom above the deck
  const tris = [], c0 = hullPt(P, 0, 0, 1), NUt = 8;
  for (let j = 0; j < NUt; j++) {
    tris.push([hullPt(P, 0, j / NUt, 1), hullPt(P, 0, (j + 1) / NUt, 1), c0]);
    tris.push([hullPt(P, 0, (j + 1) / NUt, -1), hullPt(P, 0, j / NUt, -1), c0]);
  }
  const tg = triGeo(tris); fixWinding(tg, V3(50, 0, 0));
  B.add(tg, { k, c: P.topCol, uv: P.uv });
  {
    const s0 = section(P, 0), x = -P.L / 2 + t, dh = Math.max(0, hullPt(P, 0, uAt(P, 0, yd), 1)[2] - t);
    const q = triGeo([[[x, yd, -dh], [x, yd, dh], [x, s0.h, s0.b - t]], [[x, yd, -dh], [x, s0.h, s0.b - t], [x, s0.h, -(s0.b - t)]]]);
    fixWinding(q, V3(-50, 0, 0));
    B.add(q, { k: P.innerK || 'toon', c: P.innerCol ?? P.topCol, uv: P.uv });
  }
  return {
    P, deckY: yd,
    sheer: (s, side = 1) => hullPt(P, s, 1, side),
    pt: (s, u, side = 1) => hullPt(P, s, u, side),
    half: (s) => section(P, s).b,
    hAt: (s) => section(P, s).h,
    deckHalf: (s) => Math.max(0, hullPt(P, s, uAt(P, s, yd), 1)[2] - t),
    sOf: (x) => x / P.L + 0.5,
  };
}

// ---------------- wheelhouse ----------------
function cabin(B, H, Cc) {
  const y0 = H.deckY, t = 0.05, w = Cc.w, h = Cc.h, x0 = Cc.x0, x1 = Cc.x1;
  const sill = Cc.sill ?? 0.86, head = Cc.head ?? (h - 0.2);
  const col = Cc.col ?? C.WHITE, kin = 'cabin';
  const wall = (x, y, z, sx, sy, sz, c = col) => B.box(sx, sy, sz, { p: [x, y0 + y, z], c, k: kin });
  for (const side of [1, -1]) {
    const z = side * (w - t / 2);
    const segs = (side === 1 && Cc.door) ? [[x0, Cc.doorX0, 'win'], [Cc.doorX0, Cc.doorX1, 'door'], [Cc.doorX1, x1, 'win']] : [[x0, x1, 'win']];
    for (const [a, b, kind] of segs) {
      const mx = (a + b) / 2, len = b - a;
      if (kind === 'door') { wall(mx, 1.66 + (h - 1.66) / 2, z, len, h - 1.66, t); continue; }
      wall(mx, sill / 2, z, len, sill, t);
      wall(mx, head + (h - head) / 2, z, len, h - head, t);
      const n = Math.max(1, Math.round(len / 0.85));
      for (let i = 0; i <= n; i++) wall(a + len * i / n, (sill + head) / 2, z, 0.07, head - sill, t);
      B.plane(len, head - sill, { p: [mx, y0 + (sill + head) / 2, z], k: 'glass' });
    }
  }
  const rake = Cc.rake || 0;
  const sh = new THREE.Matrix4().set(1, -rake / h, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const fbox = (y, z, sy, sz, c = col) => { const g = new THREE.BoxGeometry(t, sy, sz); g.translate(x1 - t / 2, y0 + y, z); g.applyMatrix4(sh); B.add(g, { c, k: kin }); };
  fbox(sill / 2, 0, sill, 2 * w); fbox(head + (h - head) / 2, 0, h - head, 2 * w);
  const np = w > 0.95 ? 3 : 2;
  for (let i = 0; i <= np; i++) fbox((sill + head) / 2, -w + 0.035 + (2 * w - 0.07) * i / np, head - sill, 0.07);
  { const g = new THREE.PlaneGeometry(2 * w, head - sill); g.rotateY(Math.PI / 2); g.translate(x1 - t / 2, y0 + (sill + head) / 2, 0); g.applyMatrix4(sh); B.add(g, { k: 'glass' }); }
  wall(x0 + t / 2, sill / 2, 0, t, sill, 2 * w); wall(x0 + t / 2, head + (h - head) / 2, 0, t, h - head, 2 * w);
  for (const z of [-w + 0.035, w - 0.035]) wall(x0 + t / 2, (sill + head) / 2, z, t, head - sill, 0.07);
  B.plane(2 * w, head - sill, { p: [x0 + t / 2, y0 + (sill + head) / 2, 0], ry: Math.PI / 2, k: 'glass' });
  // roof + visor trim
  B.box(x1 - x0 + 0.34 + rake, 0.07, 2 * w + 0.3, { p: [(x0 + x1) / 2 + 0.06 + rake * 0.5, y0 + h + 0.035, 0], c: Cc.roofCol ?? 0xf2f3ee, k: 'cabin' });
  B.box(0.1, 0.1, 2 * w + 0.32, { p: [x1 + 0.2 + rake, y0 + h, 0], c: Cc.trim ?? C.NAVY, k: 'cabin' });
  B.box(x1 - x0 + 0.3 + rake, 0.05, 0.05, { p: [(x0 + x1) / 2 + 0.06 + rake * 0.5, y0 + h + 0.02, w + 0.14], c: Cc.trim ?? C.NAVY, k: 'cabin' });
  B.box(x1 - x0 + 0.3 + rake, 0.05, 0.05, { p: [(x0 + x1) / 2 + 0.06 + rake * 0.5, y0 + h + 0.02, -w - 0.14], c: Cc.trim ?? C.NAVY, k: 'cabin' });
  if (Cc.door) {
    const dw = Cc.doorX1 - Cc.doorX0, dh = 1.62;
    const m = new THREE.Matrix4().makeTranslation(Cc.doorX1, y0, w).multiply(new THREE.Matrix4().makeRotationY(1.9));
    B.add(new THREE.BoxGeometry(dw, dh, 0.04).translate(-dw / 2, dh / 2 + 0.02, 0), { m, c: col, k: kin });
    B.add(new THREE.PlaneGeometry(dw - 0.16, 0.6).translate(-dw / 2, dh - 0.42, 0.022), { m, k: 'glass' });
    B.add(new THREE.BoxGeometry(0.04, 0.1, 0.05).translate(-dw + 0.08, dh * 0.48, 0.04), { m, c: 0x8a9298, k: 'metal' });
  }
}

function wheel(B, x, y, z, R, tilt = -0.35) {
  const base = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(tilt)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  const add = (g, c) => B.add(g, { m: base, c, k: 'cabinIn' });
  add(new THREE.TorusGeometry(R, R * 0.11, 6, 18), 0x3a3f44);
  add(new THREE.CylinderGeometry(R * 0.2, R * 0.2, R * 0.34, 8).rotateX(Math.PI / 2), 0x2a2e33);
  for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(R * 0.06, R * 0.06, R * 1.3, 5).translate(0, R * 0.62, 0).rotateZ(i * Math.PI * 2 / 5), 0x8a9298);
}

function interior(B, H, Cc) {
  const y0 = H.deckY, w = Cc.w, x0 = Cc.x0, x1 = Cc.x1, k = 'cabinIn', Z = w - 0.07;
  const sill = Cc.sill ?? 0.86;
  const box = (sx, sy, sz, p, c, kk = k) => B.box(sx, sy, sz, { p: [p[0], y0 + p[1], p[2]], c, k: kk });
  // console + instrument binnacle
  box(0.46, 0.84, 2 * Z, [x1 - 0.28, 0.42, 0], 0xdfe2dc);
  box(0.2, 0.32, 2 * Z - 0.1, [x1 - 0.2, 1.0, 0], 0x39424a);
  box(0.5, 0.03, 2 * Z, [x1 - 0.28, 0.855, 0], 0x8b949a);
  const scr = (key, z, sw, shh, y = 1.0) => {
    const g = new THREE.PlaneGeometry(sw, shh); g.rotateY(-Math.PI / 2);
    const m = new THREE.Matrix4().makeTranslation(x1 - 0.356, y0 + y, z).multiply(new THREE.Matrix4().makeRotationZ(-0.2));
    B.add(g, { m, k: key, uv: true });
    B.add(new THREE.BoxGeometry(0.02, shh + 0.04, sw + 0.04), { m: new THREE.Matrix4().makeTranslation(x1 - 0.338, y0 + y, z).multiply(new THREE.Matrix4().makeRotationZ(-0.2)), c: 0x1f262c, k });
  };
  scr('radar', -Math.min(0.3, Z * 0.4), 0.36, 0.26);
  scr('fish', Math.min(0.16, Z * 0.2), 0.25, 0.26);
  // switch panel + compass + VHF
  box(0.012, 0.1, 0.2, [x1 - 0.3, 0.93, Math.min(0.52, Z * 0.62)], 0x23292e);
  for (let i = 0; i < 4; i++) box(0.014, 0.022, 0.022, [x1 - 0.305, 0.93, Math.min(0.52, Z * 0.62) - 0.066 + i * 0.044], [0xd8402f, 0x3fae5a, 0xf6c62a, 0x3f86b3][i]);
  B.hemi(0.06, { p: [x1 - 0.2, y0 + 1.16, 0], c: 0x1f262c, k });
  box(0.16, 0.09, 0.2, [x1 - 0.2, 1.205, -Z + 0.16], 0x2a3138);
  { const g = new THREE.PlaneGeometry(0.15, 0.07); g.rotateY(-Math.PI / 2); g.translate(x1 - 0.282, y0 + 1.205, -Z + 0.16); B.add(g, { k: 'radio', uv: true }); }
  B.cyl(0.006, 0.006, 0.5, 4, { p: [x1 - 0.24, y0 + 1.5, -Z + 0.1], c: 0x2a3138, k });
  // helm
  const zw = Math.min(0.38, Z * 0.45);
  wheel(B, x1 - 0.54, y0 + 0.64, zw, 0.17);
  box(0.08, 0.1, 0.09, [x1 - 0.55, 0.82, zw - 0.26], 0x2a3138);
  B.cyl(0.01, 0.01, 0.14, 5, { p: [x1 - 0.57, y0 + 0.92, zw - 0.26], r: [0, 0, 0.4], c: 0x8a9298, k });
  B.sph(0.022, { p: [x1 - 0.6, y0 + 0.985, zw - 0.26], c: 0xd8402f, k });
  // seat
  B.cyl(0.045, 0.06, 0.42, 8, { p: [x1 - 1.02, y0 + 0.21, zw], c: 0x8a9298, k });
  box(0.38, 0.08, 0.38, [x1 - 1.02, 0.46, zw], 0x35566e);
  box(0.06, 0.38, 0.36, [x1 - 1.22, 0.68, zw], 0x35566e);
  // chart table on the port side
  const tx0 = x0 + 0.12, tx1 = x1 - 0.78, tz = -w + 0.25;
  box(tx1 - tx0, 0.7, 0.36, [(tx0 + tx1) / 2, 0.35, tz], 0xc9a877);
  box(tx1 - tx0 + 0.04, 0.03, 0.4, [(tx0 + tx1) / 2, 0.715, tz], 0xa98a5e);
  B.plane(0.46, 0.34, { p: [(tx0 + tx1) / 2 - 0.05, y0 + 0.735, tz], r: [-Math.PI / 2, 0, 0.1], k: 'chart', uv: true });
  B.plane(0.19, 0.28, { p: [(tx0 + tx1) / 2 + 0.33, y0 + 0.737, tz + 0.02], r: [-Math.PI / 2, 0, -0.2], k: 'tide', uv: true });
  B.cyl(0.007, 0.007, 0.17, 4, { p: [(tx0 + tx1) / 2 + 0.2, y0 + 0.745, tz - 0.12], r: [Math.PI / 2, 0, 0.6], c: 0xf6c62a, k });
  // clipboards with chart + tide table on the port wall
  const clip = (xc, key, wdt, hgt) => {
    box(wdt + 0.04, hgt + 0.05, 0.014, [xc, 1.18, -w + 0.058], 0x9a7650);
    B.plane(wdt, hgt, { p: [xc, y0 + 1.17, -w + 0.068], k: key, uv: true });
    box(0.1, 0.03, 0.022, [xc, 1.18 + hgt / 2 + 0.01, -w + 0.07], 0xc3c9cc, 'metal');
  };
  clip(x0 + 0.42, 'chart', 0.3, 0.4); clip(x0 + 0.82, 'tide', 0.22, 0.32);
  // shelf with thermos + enamel mug on the aft wall
  box(0.24, 0.03, 0.62, [x0 + 0.17, 0.95, 0.22], 0xa98a5e);
  B.cyl(0.05, 0.05, 0.28, 10, { p: [x0 + 0.17, y0 + 1.105, 0.05], c: 0xc8d0d4, k: 'metal' });
  B.cyl(0.052, 0.052, 0.07, 10, { p: [x0 + 0.17, y0 + 1.08, 0.05], c: 0xd8402f, k });
  B.cyl(0.044, 0.05, 0.06, 10, { p: [x0 + 0.17, y0 + 1.275, 0.05], c: 0x2a3138, k });
  B.cyl(0.045, 0.04, 0.09, 10, { p: [x0 + 0.17, y0 + 1.01, 0.36], c: 0xf4f4ee, k });
  B.tor(0.045, 0.006, { p: [x0 + 0.17, y0 + 1.055, 0.36], r: [Math.PI / 2, 0, 0], c: 0x2f6f9a, k, rs: 4, ts: 12 });
  B.tor(0.03, 0.008, { p: [x0 + 0.17, y0 + 1.01, 0.412], ry: Math.PI / 2, c: 0xf4f4ee, k, rs: 4, ts: 10, arc: Math.PI });
  // yellow raincoat on a hook (aft wall, port side)
  const zc = -Math.min(0.42, Z * 0.5), xc = x0 + 0.15;
  box(0.04, 0.05, 0.05, [x0 + 0.075, 1.56, zc], 0x8a9298, 'metal');
  B.cyl(0.09, 0.25, 0.98, 10, { p: [xc, y0 + 1.05, zc], s: [0.42, 1, 1], c: 0xf4c81c, k });
  B.sph(0.12, { p: [xc - 0.02, y0 + 1.57, zc], s: [0.5, 1, 1], c: 0xf4c81c, k });
  for (const s of [-1, 1]) B.cyl(0.04, 0.05, 0.62, 6, { p: [xc, y0 + 1.15, zc + s * 0.2], r: [s * 0.1, 0, 0], c: 0xe9b90f, k });
  box(0.012, 0.05, 0.36, [xc + 0.108, 1.2, zc], 0xc9d2d6);
  // amulet + catch photos at the starboard window
  B.plane(0.13, 0.19, { p: [x1 - 0.42, y0 + sill + 0.15, w - 0.035], k: 'amulet', uv: true });
  for (let i = 0; i < 2; i++) {
    const g = subUV(new THREE.PlaneGeometry(0.17, 0.17), i, 1 - i, 2, 2);
    g.rotateZ(i ? 0.08 : -0.06); g.translate(x1 - 0.66 - i * 0.22, y0 + sill + 0.13 + i * 0.02, w - 0.035);
    B.add(g, { k: 'photos', uv: true });
  }
  // extras
  B.cyl(0.06, 0.06, 0.3, 8, { p: [Cc.doorX1 + 0.13, y0 + 0.15, w - 0.15], c: 0xd8402f, k });
  B.hemi(0.08, { p: [(x0 + x1) / 2, y0 + Cc.h - 0.005, 0], r: [Math.PI, 0, 0], c: 0xfff6dc, k: 'lampGlow' });
  box(0.22, 0.02, 0.16, [x1 - 1.02, 0.51, zw + 0.03], 0xf2ead6);
}

function mast(B, x, y, z, h, o = {}) {
  B.cyl(0.026, 0.04, h, 6, { p: [x, y + h / 2, z], c: 0xe9ece8, k: 'gloss' });
  B.cyl(0.018, 0.018, 0.95, 5, { p: [x, y + h * 0.72, z], r: [Math.PI / 2, 0, 0], c: 0xe9ece8, k: 'gloss' });
  B.sph(0.05, { p: [x, y + h + 0.04, z], c: 0xf4f1e6, k: 'lampGlow' });
  B.cyl(0.006, 0.012, 1.5, 4, { p: [x - 0.06, y + h * 0.5 + 0.75, z + 0.36], c: 0x30363b });
  B.cyl(0.006, 0.012, 1.1, 4, { p: [x - 0.06, y + h * 0.5 + 0.55, z - 0.36], c: 0x30363b });
  if (o.bow) B.rods([[x, y + h * 0.92, z], o.bow], 0.006, { c: 0x3a4046 });
  if (o.stern) B.rods([[x, y + h * 0.92, z], o.stern], 0.006, { c: 0x3a4046 });
  return [x, y + h - 0.12, z];
}
function radarDome(B, x, y, z) {
  B.cyl(0.17, 0.2, 0.12, 10, { p: [x, y + 0.06, z], c: 0xd9dcd8, k: 'gloss' });
  B.hemi(0.27, { p: [x, y + 0.12, z], c: C.WHITE, k: 'gloss', ws: 16, hs: 6 });
  B.tor(0.27, 0.02, { p: [x, y + 0.125, z], r: [Math.PI / 2, 0, 0], c: 0xcfd4d0, k: 'gloss', rs: 4, ts: 18 });
}
function sunshade(B, x0, x1, zw, y0, h, colA, colB) {
  for (const [x, z] of [[x0, zw], [x0, -zw], [x1, zw], [x1, -zw]]) B.cyl(0.024, 0.024, h, 5, { p: [x, y0 + h / 2, z], c: 0xd9dcd8 });
  B.rods([[x0, y0 + h, zw], [x1, y0 + h, zw], [x1, y0 + h, -zw], [x0, y0 + h, -zw], [x0, y0 + h, zw]], 0.022, { c: 0xd9dcd8 });
  B.surf(8, 4, (u, v) => [x0 - 0.12 + (x1 - x0 + 0.24) * u, y0 + h + 0.03 - Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.13, (v * 2 - 1) * (zw + 0.12)], { c: (x) => (Math.floor((x - x0 + 0.12) / 0.3) % 2 ? colA : colB), k: 'cloth', uv: false });
}
function nameBoard(B, x, y, z, cell) {
  const g = subUV(new THREE.PlaneGeometry(0.82, 0.205), cell, 0, 4, 1); g.translate(x, y, z);
  B.add(g, { k: 'names', uv: true });
}
function sideTires(B, H, list) {
  for (const [s, side] of list) {
    const p = H.sheer(s, side);
    tire(B, p[0], p[1] - 0.36, p[2] + side * 0.1, 0);
    B.rods([[p[0], p[1] - 0.18, p[2] + side * 0.09], [p[0], p[1] + 0.02, p[2] - side * 0.02]], 0.012, { c: C.ROPE2, k: 'rope' });
  }
}
function flagMesh(M, col, w = 0.55, h = 0.34) {
  const g = gridGeo(6, 3, (i, j) => [i / 6 * w, (j - 0.5) * h * (1 - 0.8 * i / 6), 0]);
  const n = g.attributes.position.count, arr = new Float32Array(n * 3), c = new THREE.Color(col);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  const uv = g.attributes.uv; for (let i = 0; i < n; i++) uv.setY(i, uv.getY(i) * 0.25);
  return new THREE.Mesh(g, M.sway);
}

// ---------------- the four boats ----------------
export const BOAT_SPECS = {
  A: { P: { L: 5.4, B: 2.0, D: 0.34, F: 0.52, bowRise: 0.3, rake: 0.45, deckY: 0.08, topCol: C.WHITE, deckCol: 0xd9d2bd, k: 'hullA' }, pos: [L.PX + 0.55 + 2.7, 1.8], flag: 0xd8402f },
  B: { P: { L: 6.4, B: 2.3, D: 0.42, F: 0.68, bowRise: 0.34, rake: 0.5, deckY: 0.3, topCol: C.WHITE, deckCol: 0xc9d6d2, k: 'hullB' }, pos: [L.PX + 0.55 + 3.2, -1.5], flag: 0x3f86b3 },
  C: { P: { L: 7.6, B: 2.7, D: 0.55, F: 0.92, bowRise: 0.42, rake: 0.7, deckY: 0.5, topCol: C.WHITE, deckCol: 0xd3ddd9, k: 'hullC' }, pos: [L.PX + 0.55 + 3.8, -4.8], flag: 0xf6c62a },
  D: { P: { L: 7.0, B: 2.5, D: 0.5, F: 0.8, bowRise: 0.36, rake: 0.6, deckY: 0.4, topCol: C.WHITE, deckCol: 0xcfdcd6, k: 'hullD' }, pos: [-0.8, L.BWZ1 + 0.14 + 1.25 + 0.14], flag: 0xe8552d },
};

export function buildBoat(scene, M, type) {
  const S = BOAT_SPECS[type], P = S.P;
  const B = new Batch('boat' + type);
  const H = buildHull(B, P);
  const y0 = H.deckY, hl = P.L / 2;
  const R = rng(type.charCodeAt(0) * 7 + 3);
  let flagPos = null, flag = null;
  const cleats = { bow: V3(hl - 0.75, y0 + 0.06, 0), sl: V3(-hl + 0.3, y0 + 0.06, -0.6), sr: V3(-hl + 0.3, y0 + 0.06, 0.6) };
  // stern fender + name
  if (type !== 'D') tire(B, -hl - 0.13, 0.3, 0, Math.PI / 2);
  B.rods([[-hl - 0.1, 0.48, 0], [-hl + 0.02, H.hAt(0) + 0.02, 0]], 0.012, { c: C.ROPE2, k: 'rope' });

  if (type === 'A') {
    for (const x of [-1.25, 0.15, 1.45]) { const s = H.sOf(x); B.box(0.24, 0.045, 2 * H.deckHalf(s) - 0.02, { p: [x, y0 + 0.36, 0], c: 0xc9a877 }); }
    // outboard motor
    B.box(0.36, 0.34, 0.3, { p: [-hl - 0.16, H.hAt(0) + 0.24, 0], c: 0x4a5a66, k: 'gloss' });
    B.box(0.37, 0.05, 0.31, { p: [-hl - 0.16, H.hAt(0) + 0.3, 0], c: C.WHITE, k: 'gloss' });
    B.cyl(0.045, 0.045, 0.95, 6, { p: [-hl - 0.2, 0.05, 0], c: 0x39424a });
    B.box(0.2, 0.16, 0.2, { p: [-hl - 0.02, H.hAt(0) - 0.02, 0], c: 0x39424a });
    B.rods([[-hl - 0.02, H.hAt(0) + 0.3, 0.1], [-hl + 0.62, H.hAt(0) + 0.36, 0.22]], 0.02, { c: 0x2a2e33 });
    // small mast with flag
    B.cyl(0.025, 0.035, 1.9, 6, { p: [-0.95, y0 + 0.95, -0.45], c: 0xc9a877 });
    B.sph(0.045, { p: [-0.95, y0 + 1.93, -0.45], c: 0xf4f1e6, k: 'lampGlow' });
    flagPos = [-0.95, y0 + 1.62, -0.45];
    // gear
    fishBox(B, 0.75, y0, 0.12, 0.25, { open: true });
    bucket(B, 1.5, y0, -0.22, 0xf6c62a, 0.9);
    coil(B, -0.45, y0, 0.36, C.ROPE2, 0.9);
    B.box(0.3, 0.36, 0.16, { p: [-1.85, y0 + 0.18, -0.38], ry: 0.3, c: 0xd9583a, k: 'gloss' });
    for (const s of [-1, 1]) {
      B.rods([[-1.9, y0 + 0.44, s * 0.7], [1.25, y0 + 0.52, s * 0.52]], 0.022, { c: 0xc9a877 });
      B.box(0.5, 0.02, 0.13, { p: [-2.1, y0 + 0.44, s * 0.7], c: 0xb9965e });
    }
    lifebuoy(B, -0.95, y0 + 0.85, -0.37, 0, 0.9);
    // foredeck plate with cleat + anchor
    B.box(0.75, 0.04, 0.62, { p: [hl - 0.4, H.hAt(0.9) + 0.01, 0], c: C.WHITE, k: 'gloss' });
    cleat(B, hl - 0.5, H.hAt(0.9) + 0.03, 0, Math.PI / 2);
    cleats.bow.set(hl - 0.5, H.hAt(0.9) + 0.1, 0);
    sideTires(B, H, [[0.32, 1], [0.32, -1], [0.62, 1], [0.62, -1]]);
  } else {
    const Cc = type === 'B' ? { x0: 0.1, x1: 1.95, w: 0.82, h: 1.72, doorX0: 0.22, doorX1: 0.86, rake: 0.18, trim: 0x3f86b3 }
      : type === 'C' ? { x0: -0.5, x1: 2.2, w: 1.05, h: 1.95, doorX0: -0.38, doorX1: 0.3, rake: 0.3, trim: 0x2f5f86 }
        : { x0: 0.0, x1: 2.1, w: 0.92, h: 1.85, doorX0: 0.12, doorX1: 0.78, rake: 0.22, trim: 0x2f8f86 };
    cabin(B, H, Cc); interior(B, H, Cc);
    const yr = y0 + Cc.h + 0.07;
    lifebuoy(B, Cc.x1 - 0.42, y0 + 0.42, Cc.w + 0.045, 0, 0.95);
    nameBoard(B, Cc.x1 - 0.42, y0 + 0.8 - 0.02, Cc.w + 0.012, 'BCD'.indexOf(type));
    // nav lights + horn + searchlight
    B.box(0.08, 0.06, 0.05, { p: [Cc.x1 - 0.2, yr + 0.03, Cc.w + 0.1], c: 0x3fae5a, k: 'lampGlow' });
    B.box(0.08, 0.06, 0.05, { p: [Cc.x1 - 0.2, yr + 0.03, -Cc.w - 0.1], c: 0xd8402f, k: 'lampGlow' });
    B.cone(0.05, 0.2, 8, { p: [Cc.x1 - 0.5, yr + 0.07, 0.3], r: [0, 0, Math.PI / 2], c: 0xd9dcd8, k: 'gloss' });
    if (type !== 'C') {
      radarDome(B, Cc.x1 - 0.55, yr, 0);
      B.cyl(0.07, 0.09, 0.1, 8, { p: [Cc.x1 - 0.15, yr + 0.05, -0.3], c: 0x39424a });
      B.sph(0.075, { p: [Cc.x1 - 0.15, yr + 0.14, -0.3], c: 0xf4f1e6, k: 'lampGlow' });
      flagPos = mast(B, Cc.x0 + 0.5, yr, 0, 2.3, { bow: [hl - 0.5, H.hAt(0.93), 0], stern: [-hl + 0.2, H.hAt(0) + 0.05, 0] });
    }
    if (type === 'B') {
      B.ico(0.5, 1, { p: [-1.65, y0 + 0.16, 0.1], s: [1.3, 0.42, 1.0], c: 0x3d6b5c });
      for (let i = 0; i < 5; i++) B.sph(0.07, { p: [-2.0 + i * 0.2, y0 + 0.36, -0.2 + (i % 2) * 0.3], c: i % 2 ? 0xf47a2a : 0xf6c62a });
      fishBox(B, -0.72, y0, 0.45, 0.1); fishBox(B, -0.7, y0 + 0.335, 0.44, -0.06);
      fishBox(B, -0.78, y0, -0.42, -0.2, { open: true });
      B.cyl(0.13, 0.13, 0.42, 10, { p: [-2.5, y0 + 0.32, 0], r: [Math.PI / 2, 0, 0], c: 0x8a5a34, k: 'rust' });
      B.box(0.3, 0.3, 0.05, { p: [-2.5, y0 + 0.15, 0.26], c: 0x5a6a70 });
      B.box(0.3, 0.3, 0.05, { p: [-2.5, y0 + 0.15, -0.26], c: 0x5a6a70 });
      B.rods([[-2.5, y0 + 0.32, 0.26], [-2.5, y0 + 0.32, 0.4], [-2.32, y0 + 0.46, 0.4]], 0.016, { c: 0x39424a });
      coil(B, -1.25, y0, 0.72, C.ROPE2, 0.8);
      sunshade(B, -2.75, -0.15, 0.98, y0, 1.95, 0xe9e4d2, 0x6fa8c4);
      bucket(B, 0.75, y0, 0.55, 0x3f86b3, 0.8);
    }
    if (type === 'C') {
      // flybridge
      const fy = yr;
      B.box(1.7, 0.42, 1.8, { p: [0.55, fy + 0.21, 0], c: C.WHITE, k: 'cabin' });
      B.box(1.5, 0.03, 1.6, { p: [0.55, fy + 0.425, 0], c: 0x8fa3a8, k: 'cabin' });
      B.box(0.3, 0.55, 0.7, { p: [1.15, fy + 0.7, 0.2], c: 0xdfe2dc, k: 'cabin' });
      wheel(B, 0.96, fy + 0.82, 0.2, 0.15, -0.5);
      { const g = new THREE.PlaneGeometry(1.7, 0.45); g.rotateY(Math.PI / 2); g.rotateZ(0.35); g.translate(1.52, fy + 0.66, 0); B.add(g, { k: 'glass' }); }
      B.box(0.05, 0.5, 1.75, { p: [1.5, fy + 0.44, 0], r: [0, 0, 0.35], c: 0x2f5f86, k: 'cabin' });
      radarDome(B, 1.05, fy + 0.98, -0.45);
      flagPos = mast(B, -0.1, fy + 0.4, 0, 2.0, { stern: [-hl + 0.3, H.hAt(0) + 0.05, 0] });
      sunshade(B, -0.35, 1.6, 0.9, fy + 0.4, 1.55, 0x2f5f86, 0xe9e4d2);
      // aft deck: fighting chair, cooler, live well, rods
      B.cyl(0.06, 0.09, 0.5, 8, { p: [-2.2, y0 + 0.25, 0], c: 0xc3c9cc, k: 'metal' });
      B.box(0.46, 0.08, 0.46, { p: [-2.2, y0 + 0.54, 0], c: C.WHITE, k: 'gloss' });
      B.box(0.07, 0.5, 0.44, { p: [-2.42, y0 + 0.82, 0], c: C.WHITE, k: 'gloss' });
      B.box(0.07, 0.06, 0.5, { p: [-2.2, y0 + 0.72, 0.26], c: C.WHITE, k: 'gloss' }); B.box(0.07, 0.06, 0.5, { p: [-2.2, y0 + 0.72, -0.26], c: C.WHITE, k: 'gloss' });
      B.box(0.62, 0.36, 0.4, { p: [-1.15, y0 + 0.18, -0.62], c: C.WHITE, k: 'gloss' });
      B.box(0.66, 0.07, 0.44, { p: [-1.15, y0 + 0.39, -0.62], c: 0x3f86b3, k: 'gloss' });
      B.box(0.8, 0.5, 0.9, { p: [-3.15, y0 + 0.25, 0], c: C.WHITE, k: 'gloss' });
      B.box(0.7, 0.03, 0.8, { p: [-3.15, y0 + 0.51, 0], c: 0x4fb0c0, k: 'gloss' });
      for (const [z, a] of [[0.62, 0.22], [0.3, 0.08], [-0.3, -0.08], [-0.62, -0.22]]) {
        B.cyl(0.012, 0.016, 1.9, 5, { p: [-hl + 0.28, y0 + 1.25, z * 1.25], r: [-a * 1.2, 0, 0.5], c: 0x39424a });
        B.cyl(0.03, 0.03, 0.22, 6, { p: [-hl + 0.25, y0 + 0.48, z], r: [0, 0, 0.5], c: 0xc3c9cc, k: 'metal' });
      }
      bucket(B, -1.2, y0, 0.7, 0x3f86b3, 0.85);
      // bow pulpit
      const rail = [];
      for (let i = 0; i <= 6; i++) { const s = 0.66 + i * 0.052; const p = H.sheer(s, 1); rail.push([p[0], p[1] + 0.5, p[2] - 0.03]); if (i % 2 === 0) B.rods([[p[0], p[1], p[2] - 0.03], [p[0], p[1] + 0.5, p[2] - 0.03]], 0.016, { c: 0xc3c9cc, k: 'metal' }); }
      const rail2 = rail.map(p => [p[0], p[1], -p[2]]);
      B.tube(rail, 0.02, { c: 0xc3c9cc, k: 'metal', seg: 30, rs: 5 });
      B.tube(rail2, 0.02, { c: 0xc3c9cc, k: 'metal', seg: 30, rs: 5 });
      B.cyl(0.09, 0.11, 0.2, 8, { p: [hl - 1.0, y0 + 0.1, 0], c: 0x39424a });
      B.rods([[hl - 0.9, y0 + 0.14, 0], [hl - 0.25, H.hAt(0.97), 0]], 0.014, { c: 0x5a646b });
    }
    if (type === 'D') {
      fishBox(B, -0.95, y0, 0.5, 0.08); fishBox(B, -0.93, y0 + 0.335, 0.51, -0.05); fishBox(B, -0.96, y0 + 0.67, 0.49, 0.1);
      crate(B, -0.95, y0, -0.45, 0.1); crate(B, -0.94, y0 + 0.3, -0.46, -0.08);
      fishBox(B, -1.75, y0, 0.28, 0.3, { open: true });
      B.ico(0.55, 1, { p: [-2.45, y0 + 0.16, -0.25], s: [1.2, 0.42, 1.0], c: 0x3d6b5c });
      for (let i = 0; i < 6; i++) B.sph(0.07, { p: [-2.85 + i * 0.17, y0 + 0.37, -0.5 + (i % 2) * 0.35], c: i % 2 ? 0xf47a2a : 0xf6c62a });
      coil(B, -1.75, y0, -0.62, C.ROPE, 0.85);
      bucket(B, -1.5, y0, 0.8, 0xf6c62a, 0.85);
      sunshade(B, -3.05, -0.2, 1.05, y0, 1.95, 0xe9e4d2, 0x2f8f86);
      sideTires(B, H, [[0.16, -1], [0.46, -1], [0.76, -1], [0.3, 1], [0.62, 1]]);
      B.box(0.3, 0.3, 0.4, { p: [-hl + 0.35, y0 + 0.15, 0], c: 0x8a5a34, k: 'rust' });
    }
    cleat(B, cleats.bow.x, y0, 0, Math.PI / 2); cleat(B, cleats.sl.x, y0, cleats.sl.z, 0); cleat(B, cleats.sr.x, y0, cleats.sr.z, 0);
    if (type === 'B') sideTires(B, H, [[0.3, 1], [0.3, -1], [0.64, 1], [0.64, -1]]);
    if (type === 'C') sideTires(B, H, [[0.24, 1], [0.24, -1], [0.56, 1], [0.56, -1]]);
  }
  const group = new THREE.Group();
  group.name = 'boat' + type;
  B.build(group, M, { puddle: true });
  if (flagPos) {
    flag = flagMesh(M, S.flag);
    flag.position.set(flagPos[0], flagPos[1], flagPos[2]);
    flag.layers.enable(2);
    group.add(flag);
  }
  group.position.set(S.pos[0], 0, S.pos[1]);
  scene.add(group);
  return { group, flag, cleats, spec: S, P, type };
}

// ---------------- upturned wooden dinghy on the slipway ----------------
export function buildDinghy(scene, M) {
  const B = new Batch('dinghy');
  const P = { L: 3.1, B: 1.25, D: 0.36, F: 0.34, bowRise: 0.22, rake: 0.3, deckY: 0.0, topCol: 0xc99a66, deckCol: 0xb98a5a, innerCol: 0xa87c50, capCol: 0x8a6238, railCol: 0x7a5630, k: 'wood', deckK: 'wood', innerK: 'wood', uv: true };
  // local hull coords: +x bow. Flip upside down, roll so the east side is propped up, yaw so the bow points up the slipway (+z),
  // then pitch in world space so the keel line follows the ramp.
  const pitch = Math.atan2(L.QY - L.SLY0, L.SLZ1 - L.SLZ0);
  const zc = 10.9, yl = slipY(zc);
  const m = new THREE.Matrix4().makeTranslation(10.5, yl + 0.3, zc)
    .multiply(new THREE.Matrix4().makeRotationX(-pitch))
    .multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2))
    .multiply(new THREE.Matrix4().makeRotationX(Math.PI + 0.3));
  const sub = new Batch('d');
  const H = buildHull(sub, P);
  sub.box(0.05, 0.06, 2.9, { p: [0, -P.D - 0.02, 0], c: 0x7a5630, k: 'wood' });   // keel strip (now on top)
  const push = (k, g) => { if (!B.groups.has(k)) B.groups.set(k, []); B.groups.get(k).push(g); };
  for (const k of ['wood', 'toon']) for (const g of (sub.groups.get(k) || [])) { g.applyMatrix4(m); push(k, g); }
  // timber rails + a prop block on the high (east) side
  const ang = -pitch;
  for (const dz of [-0.8, 0.35]) B.box(1.7, 0.12, 0.14, { p: [10.5, slipY(zc + dz) + 0.06, zc + dz], r: [ang, 0, 0], c: 0xa87c50, k: 'wood' });
  B.box(0.36, 0.5, 0.3, { p: [11.2, slipY(zc - 1.0) + 0.28, zc - 1.0], r: [ang, 0.2, 0], c: 0xb9965e, k: 'wood' });
  B.box(0.36, 0.5, 0.3, { p: [11.24, slipY(zc - 1.42) + 0.28, zc - 1.42], r: [ang, -0.15, 0], c: 0xb9965e, k: 'wood' });
  // painter rope from the bow ring to a ring on the quay
  B.rope([10.5, yl + 0.6, zc + 1.45], [12.6, L.QY + 0.03, 13.6], 0.3, 0.025, { c: C.ROPE2, k: 'rope' });
  B.tor(0.07, 0.014, { p: [12.6, L.QY + 0.02, 13.6], r: [Math.PI / 2, 0, 0], c: 0x8a9298, k: 'metal' });
  B.build(scene, M, { puddle: true });
  return { x: 10.5, z: zc, y: yl, shelter: [11.12, yl + 0.02, zc - 0.1] };
}
