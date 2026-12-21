// parts.js — small reusable props (fish boxes, crates, buckets, bollards, lamp posts, fenders ...)
import * as THREE from 'three';
import { tint } from './geo.js';

export const C = {
  WHITE: 0xf7f8f3, NAVY: 0x2f5f86, RUBBER: 0x2b3136, ORANGE: 0xf47a2a, RUST: 0x9a5a34, IRON: 0x26292c,
  ROPE: 0xe8552d, ROPE2: 0xd9c9a0, BLUE: 0x3f86b3, STEEL: 0xc3c9cc, YELLOW: 0xf6c62a,
};
const M4 = (x, y, z, ry = 0) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(ry));

export function fishGeo(len) {
  const g = new THREE.SphereGeometry(1, 8, 6); g.scale(len * 0.5, len * 0.11, len * 0.2);
  const t = new THREE.ConeGeometry(len * 0.16, len * 0.22, 4); t.rotateZ(Math.PI / 2); t.scale(1, 1, 0.25); t.translate(len * 0.52, 0, 0);
  return [g, t];
}

export function fishBox(B, x, y, z, ry = 0, o = {}) {
  const m = M4(x, y, z, ry), add = (g, c, k = 'gloss') => B.add(g, { m, c, k });
  const col = o.col ?? 0xf4f5f0;
  add(new THREE.BoxGeometry(0.62, 0.30, 0.42).translate(0, 0.15, 0), col);
  add(new THREE.BoxGeometry(0.66, 0.05, 0.46).translate(0, 0.31, 0), col);
  add(new THREE.BoxGeometry(0.626, 0.07, 0.426).translate(0, 0.17, 0), o.band ?? 0x3f86b3);
  if (o.open) {
    add(new THREE.BoxGeometry(0.56, 0.05, 0.36).translate(0, 0.335, 0), 0xeaf4f6);
    const cols = [0x9fb4c2, 0xd98a8a, 0x8fa9b8];
    for (let i = 0; i < 3; i++) {
      const [fg, ft] = fishGeo(0.3);
      const mm = m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.02 + (i - 1) * 0.05, 0.375, -0.1 + i * 0.1)).multiply(new THREE.Matrix4().makeRotationY(0.25 * (i - 1)));
      B.add(fg, { m: mm, c: cols[i], k: 'gloss' }); B.add(ft, { m: mm, c: cols[i], k: 'gloss' });
    }
  }
  return 0.335;
}

export function crate(B, x, y, z, ry = 0, o = {}) {
  const m = M4(x, y, z, ry), add = (g, c, k = 'gloss') => B.add(g, { m, c, k });
  const col = o.col ?? 0x2f6fb5;
  add(new THREE.BoxGeometry(0.56, 0.28, 0.38).translate(0, 0.14, 0), col);
  add(new THREE.BoxGeometry(0.6, 0.04, 0.42).translate(0, 0.28, 0), col);
  add(new THREE.BoxGeometry(0.5, 0.03, 0.32).translate(0, 0.292, 0), 0x1c4a80);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.06, 0.16).translate(s * 0.285, 0.2, 0), 0x1c4a80);
  return 0.3;
}

export function bucket(B, x, y, z, col = 0x3f86b3, s = 1) {
  const m = M4(x, y, z).multiply(new THREE.Matrix4().makeScale(s, s, s));
  B.add(new THREE.LatheGeometry([[0.001, 0], [0.125, 0], [0.16, 0.27], [0.172, 0.27], [0.172, 0.295], [0.15, 0.295], [0.118, 0.03], [0.001, 0.03]].map(p => new THREE.Vector2(p[0], p[1])), 12), { m, c: col, k: 'gloss' });
  B.add(new THREE.TorusGeometry(0.165, 0.008, 4, 12, Math.PI).rotateY(Math.PI / 2).translate(0, 0.27, 0), { m, c: 0x8a9298, k: 'metal' });
}

export function coil(B, x, y, z, col = C.ROPE2, s = 1) {
  for (let i = 0; i < 3; i++) B.tor((0.22 - i * 0.035) * s, 0.036 * s, { p: [x, y + 0.036 * s + i * 0.062 * s, z], r: [Math.PI / 2, 0, i * 0.7], c: tint(col, 0.03, Math.random), k: 'rope', rs: 6, ts: 16 });
}

export function bollard(B, x, y, z, ry = 0) {
  const m = M4(x, y, z, ry), add = (g, c = C.IRON) => B.add(g, { m, c, k: 'matte' });
  add(new THREE.CylinderGeometry(0.3, 0.33, 0.07, 14).translate(0, 0.035, 0));
  add(new THREE.CylinderGeometry(0.15, 0.2, 0.5, 12).translate(0, 0.32, 0));
  add(new THREE.SphereGeometry(0.25, 14, 8).scale(1, 0.5, 1).translate(0, 0.6, 0));
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 8).rotateZ(Math.PI / 2).translate(0, 0.42, 0));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; add(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 6).translate(Math.cos(a) * 0.25, 0.09, Math.sin(a) * 0.25), 0x3a3d40); }
}

// rope wound round a bollard: n turns then a tail to `tail` ([x,y,z])
export function bollardWrap(B, x, y, z, n, tail, rad = 0.036, col = C.ROPE) {
  const pts = [];
  for (let i = 0; i <= n * 10; i++) { const a = i / 10 * Math.PI * 2; pts.push([x + Math.cos(a) * 0.215, y + 0.2 + i / (n * 10) * 0.17, z + Math.sin(a) * 0.215]); }
  const last = pts[pts.length - 1];
  pts.push([last[0] + (tail[0] - last[0]) * 0.35, last[1] + 0.03, last[2] + (tail[2] - last[2]) * 0.35]);
  pts.push(tail);
  B.tube(pts, rad, { c: col, k: 'rope', seg: n * 14 + 10, rs: 6 });
}

export function lampPost(B, x, y, z, ry = 0, h = 4.0) {
  const m = M4(x, y, z, ry), add = (g, c, k = 'gloss') => B.add(g, { m, c, k });
  const PC = 0x40606a;
  add(new THREE.CylinderGeometry(0.13, 0.16, 0.3, 10).translate(0, 0.15, 0), PC);
  add(new THREE.CylinderGeometry(0.045, 0.07, h, 8).translate(0, h / 2, 0), PC);
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 8).translate(0, h * 0.62, 0), PC);
  // arm
  const arm = [[0, h - 0.05, 0], [0.12, h + 0.22, 0], [0.45, h + 0.36, 0], [0.78, h + 0.3, 0], [0.9, h + 0.1, 0]];
  B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arm.map(p => new THREE.Vector3(p[0], p[1], p[2]))), 14, 0.032, 6), { m, c: PC, k: 'gloss' });
  // ring shade
  const ry0 = h - 0.22;
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5).translate(0.9, h - 0.04, 0), PC);
  add(new THREE.TorusGeometry(0.3, 0.05, 8, 22).rotateX(Math.PI / 2).translate(0.9, ry0, 0), 0xf2f3ee);
  add(new THREE.TorusGeometry(0.3, 0.022, 6, 22).rotateX(Math.PI / 2).translate(0.9, ry0 + 0.05, 0), PC);
  add(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 18).translate(0.9, ry0 - 0.01, 0), 0xfff6dc, 'lampGlow');
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; add(new THREE.CylinderGeometry(0.008, 0.008, 0.29, 4).rotateZ(Math.PI / 2).rotateY(a).translate(0.9 + Math.cos(a) * 0.15, ry0 + 0.02, -Math.sin(a) * 0.15), PC); }
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.07, 8).translate(0.9, ry0 + 0.05, 0), PC);
  const drips = [];
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; const p = new THREE.Vector3(0.9 + Math.cos(a) * 0.3, ry0 - 0.05, Math.sin(a) * 0.3).applyMatrix4(m); drips.push([p.x, p.y, p.z]); }
  return { drips, top: new THREE.Vector3(0, h + 0.36, 0).applyMatrix4(m), ring: new THREE.Vector3(0.9, ry0, 0).applyMatrix4(m) };
}

export function tire(B, x, y, z, ry = 0, s = 1) {
  B.tor(0.19 * s, 0.075 * s, { p: [x, y, z], ry, c: 0x2e3336, rs: 7, ts: 14 });
  B.tor(0.19 * s, 0.02 * s, { p: [x, y, z + 0.06 * s * Math.cos(ry)], ry, c: 0x3b4146, rs: 4, ts: 14 });
}

export function lifebuoy(B, x, y, z, ry = 0, s = 1) {
  const vert = Math.abs(Math.sin(ry)) > 0.5;
  B.tor(0.25 * s, 0.062 * s, {
    p: [x, y, z], ry, rs: 8, ts: 22, k: 'gloss',
    c: (px, py, pz) => { const a = vert ? Math.atan2(pz - z, px - x) : Math.atan2(py - y, px - x); return Math.abs(Math.sin(a * 2)) < 0.55 ? 0xf7f8f3 : C.ORANGE; },
  });
}

export function cleat(B, x, y, z, ry = 0) {
  const m = M4(x, y, z, ry), add = (g, c = 0xb9c0c4) => B.add(g, { m, c, k: 'metal' });
  add(new THREE.BoxGeometry(0.06, 0.05, 0.05).translate(0, 0.025, 0));
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 5).rotateZ(Math.PI / 2).translate(0, 0.07, 0));
}
