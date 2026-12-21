// hill.js — wooded slope with tiled-roof houses; underwater.js — seabed dressing (rubble, tyres, anchor chain)
import * as THREE from 'three';
import { Batch, rng, tint } from './geo.js';
import { toonMat } from './core.js';
import { L, hillH, seabedY, noise2, sstep } from './layout.js';

export function addHillMaterials(M) {
  M.tree = toonMat({ vertexColors: true, defines: { WIND: 1, WASH: 1 }, swayAmp: 0.2, swayFreq: 1.5, wet: 0 });
  M.tile = toonMat({ vertexColors: true, defines: { WASH: 1 }, spec: 0.3, shin: 40, wet: 0 });
}

export function buildHill(scene, M) {
  const B = new Batch('hill'), TB = new Batch('trees');
  const R = rng(31337);

  const house = (x, z, yaw, w, d, h, o) => {
    const y = hillH(x, z);
    const m = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(yaw));
    const add = (g, c, k = 'toon') => B.add(g, { m, c, k });
    add(new THREE.BoxGeometry(w + 0.1, 2.0, d + 0.1).translate(0, -0.7, 0), 0xa9b0ad, 'stone');
    {
      // dry-stone base built from real blocks
      const c = [[-w / 2 - 0.1, -d / 2 - 0.1], [w / 2 + 0.1, -d / 2 - 0.1], [w / 2 + 0.1, d / 2 + 0.1], [-w / 2 - 0.1, d / 2 + 0.1]].map(p => new THREE.Vector3(p[0], 0, p[1]).applyMatrix4(m));
      const nrm = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4], n = new THREE.Vector3(nrm[i][0], 0, nrm[i][1]).transformDirection(m);
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
        for (let yy = y - 1.7; yy < y + 0.3 - 0.05; yy += 0.5) {
          let t = -R() * 1.1;
          while (t < len) {
            const bl = 1.1 * (0.7 + R() * 0.6), s0 = Math.max(t, 0), s1 = Math.min(t + bl, len); t += bl;
            if (s1 - s0 < 0.15) continue;
            const mid = (s0 + s1) / 2, wd = s1 - s0 - 0.035, hh = Math.min(y + 0.3, yy + 0.5) - yy - 0.035;
            B.box(Math.abs(ux) > 0.5 ? wd : 0.16, hh, Math.abs(ux) > 0.5 ? 0.16 : wd, { p: [a.x + ux * mid + n.x * 0.06, yy + hh / 2 + 0.0175, a.z + uz * mid + n.z * 0.06], c: tint(0xb9c0bd, 0.1, R), k: 'stone' });
          }
        }
      }
    }
    add(new THREE.BoxGeometry(w, h, d).translate(0, 0.3 + h / 2, 0), o.wall);
    add(new THREE.BoxGeometry(w + 0.04, 0.5, d + 0.04).translate(0, 0.55, 0), o.base ?? 0x8a8f8a);
    const rh = o.rh ?? 1.25, top = 0.3 + h;
    B.prism([[-w / 2 - 0.42, 0], [w / 2 + 0.42, 0], [0, rh]], d + 0.75, { m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, top, 0)), c: o.roof, k: 'tile' });
    add(new THREE.BoxGeometry(0.22, 0.14, d + 0.8).translate(0, top + rh + 0.02, 0), 0x3f5560, 'tile');
    add(new THREE.BoxGeometry(w + 0.86, 0.07, 0.07).translate(0, top + 0.02, d / 2 + 0.38), 0x6a5a4a);
    add(new THREE.BoxGeometry(w + 0.86, 0.07, 0.07).translate(0, top + 0.02, -d / 2 - 0.38), 0x6a5a4a);
    // front (+x): windows, door, small eave roof
    const fx = w / 2 + 0.01;
    const win = (zc, yc, ww = 0.8, wh = 0.75) => {
      add(new THREE.BoxGeometry(0.06, wh + 0.12, ww + 0.12).translate(fx, yc, zc), 0xf4f1e6);
      add(new THREE.BoxGeometry(0.07, wh, ww).translate(fx + 0.01, yc, zc), 0x44606e, 'gloss');
      add(new THREE.BoxGeometry(0.08, wh, 0.035).translate(fx + 0.015, yc, zc), 0xf4f1e6);
      add(new THREE.BoxGeometry(0.08, 0.035, ww).translate(fx + 0.015, yc, zc), 0xf4f1e6);
    };
    win(-d * 0.28, 1.35); win(d * 0.28, 1.35);
    if (h > 3.5) { win(-d * 0.28, 3.55, 0.8, 0.7); win(0, 3.55, 0.8, 0.7); win(d * 0.28, 3.55, 0.8, 0.7); }
    add(new THREE.BoxGeometry(0.07, 1.55, 0.8).translate(fx, 1.08, 0), 0x7a5630);
    add(new THREE.BoxGeometry(0.08, 0.6, 0.5).translate(fx + 0.005, 1.3, 0), 0x44606e, 'gloss');
    add(new THREE.BoxGeometry(0.7, 0.06, 1.3).translate(fx + 0.3, 2.05, 0).rotateZ(-0.2), o.roof, 'tile');
    if (o.engawa) {
      add(new THREE.BoxGeometry(0.8, 0.08, d - 0.6).translate(fx + 0.4, 0.42, 0), 0xb98a5a);
      for (const zc of [-d * 0.4, 0, d * 0.4]) add(new THREE.BoxGeometry(0.08, 0.42, 0.08).translate(fx + 0.7, 0.2, zc), 0x8a6a45);
    }
    // side window
    add(new THREE.BoxGeometry(0.7, 0.7, 0.06).translate(0, 1.35, d / 2 + 0.01), 0xf4f1e6);
    add(new THREE.BoxGeometry(0.58, 0.58, 0.07).translate(0, 1.35, d / 2 + 0.015), 0x44606e, 'gloss');
    // roof clutter
    add(new THREE.BoxGeometry(0.5, 0.4, 0.5).translate(-w * 0.2, top + rh * 0.62, -d * 0.25), 0xd9dedb);
    add(new THREE.CylinderGeometry(0.012, 0.012, 1.3, 4).translate(w * 0.1, top + rh + 0.65, d * 0.3), 0x8a9298, 'matte');
    add(new THREE.BoxGeometry(0.6, 0.02, 0.02).translate(w * 0.1, top + rh + 1.2, d * 0.3), 0x8a9298, 'matte');
    return { x, z, r: Math.max(w, d) * 0.62 };
  };
  const hs = [
    house(-16.9, -13.0, 0.12, 3.4, 4.6, 4.7, { wall: 0xf2ead6, roof: 0x5d7f93, base: 0x8a8f8a }),
    house(-18.3, -17.0, -0.55, 2.9, 3.8, 2.5, { wall: 0xe6e1d2, roof: 0x4a6f7a, engawa: true }),
    house(-14.3, -17.4, 0.2, 3.0, 3.6, 2.5, { wall: 0xdcd6c4, roof: 0x6a8a9a }),
  ];
  const near = (x, z) => hs.some(h => Math.hypot(x - h.x, z - h.z) < h.r + 0.5);
  const pathX = (z) => -12.6 - 5.2 * sstep(0, 1, (-10 - z) / 9) + Math.sin(z * 0.9) * 0.5;

  // trees
  const greens = [[0x7fc66a, 0x5fae5a], [0x6fb860, 0x4f9a55], [0x93cf6e, 0x6fb85e], [0x5fae5a, 0x3f8f4f]];
  let placed = 0;
  for (let i = 0; i < 400 && placed < 19; i++) {
    const x = -19.3 + R() * 7.7, z = -19.3 + R() * 8.7;
    if (near(x, z) || Math.abs(x - pathX(z)) < 0.9) continue;
    if (x > -12.2 && z > -12.6) continue;
    placed++;
    const s = 0.85 + R() * 0.55, y = hillH(x, z);
    const pink = placed === 4 || placed === 11;
    const gc = pink ? [0xf7cfd6, 0xf2b6c4] : greens[Math.floor(R() * greens.length)];
    B.cyl(0.07 * s, 0.12 * s, 1.2 * s, 6, { p: [x, y + 0.5 * s, z], c: 0x8a6a4a });
    const n = 2 + Math.floor(R() * 2);
    for (let k = 0; k < n; k++) {
      const r = (0.62 + R() * 0.3) * s;
      const g = new THREE.IcosahedronGeometry(r, 1); g.deleteAttribute('uv');
      g.scale(1, 0.82, 1); g.translate(x + (R() - 0.5) * 0.7 * s, y + (1.3 + R() * 0.5) * s, z + (R() - 0.5) * 0.7 * s);
      const nv = g.attributes.position.count, uv = new Float32Array(nv * 2), ph = R();
      for (let q = 0; q < nv; q++) { uv[q * 2] = Math.min(1, Math.max(0, (g.attributes.position.getY(q) - y) / (2.2 * s))); uv[q * 2 + 1] = ph; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const o = R() * 10;
      TB.add(g, { k: 'tree', uv: true, c: (px, py, pz) => (noise2(px * 1.4 + pz * 0.8 + o, py * 1.4 + pz * 0.5) > 0.5 ? gc[0] : gc[1]) });
    }
  }
  // shrubs
  for (let i = 0; i < 26; i++) {
    const x = -19.6 + R() * 8.2, z = -19.6 + R() * 9.2;
    if (near(x, z) || Math.abs(x - pathX(z)) < 0.6) continue;
    const g = new THREE.IcosahedronGeometry(0.28 + R() * 0.2, 1); g.deleteAttribute('uv');
    const y = hillH(x, z); g.scale(1.2, 0.7, 1.2); g.translate(x, y + 0.14, z);
    TB.add(g, { k: 'tree', uv: true, c: R() > 0.5 ? 0x6fb860 : 0x4f9a55 });
  }
  // stone steps along the path, stone lantern, utility pole
  for (let z = -10.4; z > -15.6; z -= 0.62) B.box(0.95, 0.14, 0.42, { p: [pathX(z), hillH(pathX(z), z) + 0.03, z], ry: 0.1, c: tint(0xc4c9c4, 0.06, R), k: 'stone' });
  {
    const x = -13.4, z = -11.5, y = hillH(x, z);
    B.cyl(0.2, 0.26, 0.14, 6, { p: [x, y + 0.07, z], c: 0xb9c0bd, k: 'stone' });
    B.cyl(0.08, 0.1, 0.55, 6, { p: [x, y + 0.4, z], c: 0xb9c0bd, k: 'stone' });
    B.box(0.3, 0.26, 0.3, { p: [x, y + 0.8, z], c: 0xc4c9c4, k: 'stone' });
    B.box(0.2, 0.14, 0.31, { p: [x, y + 0.8, z], c: 0xfff0c0, k: 'lampGlow' });
    B.cone(0.34, 0.22, 6, { p: [x, y + 1.04, z], c: 0xa9b0ad, k: 'stone' });
    B.sph(0.06, { p: [x, y + 1.18, z], c: 0xa9b0ad, k: 'stone' });
  }
  B.cyl(0.08, 0.11, 6.0, 8, { p: [-13.0, hillH(-13.0, -12.2) + 2.9, -12.2], c: 0xb9bfbd, k: 'conc' });
  B.box(1.2, 0.08, 0.08, { p: [-13.0, hillH(-13.0, -12.2) + 5.6, -12.2], ry: 0.5, c: 0x8a9298, k: 'matte' });
  const pt = [-13.0, hillH(-13.0, -12.2) + 5.7, -12.2];
  B.rope(pt, [-15.6, L.QY + 3.3, 5.2], 0.5, 0.011, { c: 0x2f3a40, k: 'matte', seg: 14, rs: 4 });
  B.rope(pt, [-14.2, L.QY + 5.4, 9.0], 0.35, 0.011, { c: 0x2f3a40, k: 'matte', seg: 14, rs: 4 });

  B.build(scene, M, { puddle: true });
  TB.build(scene, M, { puddle: false });
  return { houses: hs, pathX };
}

export function buildUnderwater(scene, M) {
  const B = new Batch('underwater');
  const R = rng(555);
  const walls = [[L.PX, -10, L.PX, L.EZ, 1, 0], [L.PX, L.EZ, 20, L.EZ, 0, -1], [L.PX, L.BWZ1, L.BWX1, L.BWZ1, 0, 1], [L.PX, L.BWZ0, L.BWX1, L.BWZ0, 0, -1], [L.BWX1, L.BWZ0, L.BWX1, L.BWZ1, 1, 0], [L.PX, -20, L.PX, L.HZ, 1, 0]];
  for (let i = 0; i < 190; i++) {
    const w = walls[Math.floor(R() * walls.length)], t = R(), off = 0.35 + Math.pow(R(), 1.6) * 3.2;
    const x = Math.min(19.6, w[0] + (w[2] - w[0]) * t + w[4] * off), z = Math.max(-19.6, w[1] + (w[3] - w[1]) * t + w[5] * off);
    const y = seabedY(x, z); if (y > -1.2) continue;
    const r = 0.1 + R() * 0.22;
    B.ico(r, 0, { p: [x, y + r * 0.3, z], s: [1 + R() * 0.5, 0.55 + R() * 0.3, 1 + R() * 0.4], r: [R() * 3, R() * 6, R() * 3], c: tint(0xa9b4b0, 0.12, R) });
  }
  for (let i = 0; i < 70; i++) {
    const x = -9 + R() * 28, z = -19 + R() * 26, y = seabedY(x, z); if (y > -2.2) continue;
    const r = 0.07 + R() * 0.14;
    B.ico(r, 0, { p: [x, y + r * 0.3, z], s: [1 + R() * 0.5, 0.5 + R() * 0.3, 1 + R() * 0.3], r: [R() * 3, R() * 6, R() * 3], c: tint(0x9fb0aa, 0.12, R) });
  }
  // sunken tyres
  for (const [x, z, ry, tilt] of [[17.4, -2.6, 0.4, 0.25], [16.4, -3.6, 1.9, 0.05], [12.6, -14.2, 0.8, 0.3], [-6.4, -6.3, 2.2, 0.12], [18.2, -8.6, 1.1, 0.4]]) {
    const y = seabedY(x, z);
    B.tor(0.36, 0.14, { p: [x, y + 0.15, z], r: [Math.PI / 2 + tilt, 0, ry], c: 0x2e3336, k: 'matte', rs: 8, ts: 16 });
    B.tor(0.36, 0.05, { p: [x, y + 0.2, z], r: [Math.PI / 2 + tilt, 0, ry], c: 0x4f6b5a, k: 'matte', rs: 5, ts: 16 });
  }
  // anchor chain from a mooring ring on the pier wall, trailing to an anchor on the seabed
  const pts = [];
  const ax = -7.9, az = -2.9;
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    let x = L.PX + 0.26 + (ax - L.PX - 0.26) * Math.pow(t, 1.5), z = -4.0 + (az + 4.0) * t;
    let y = 0.8 - 3.2 * Math.pow(t, 0.55) * 1.25;
    y = Math.max(y, seabedY(x, z) + 0.05);
    pts.push([x, y, z]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    const m = new THREE.Matrix4().compose(new THREE.Vector3(mx, my, mz), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), i % 2 ? 1.57 : 0)), new THREE.Vector3(1, 1, 1));
    B.add(new THREE.TorusGeometry(0.065, 0.02, 5, 10).scale(1.35, 1, 1), { m, c: 0x7a4a2e, k: 'rust' });
  }
  const ay = seabedY(ax, az);
  B.cyl(0.035, 0.035, 0.95, 6, { p: [ax + 0.35, ay + 0.1, az + 0.1], r: [0, 0, 1.45], c: 0x6a5a52, k: 'rust' });
  B.cyl(0.025, 0.025, 0.5, 6, { p: [ax + 0.72, ay + 0.12, az + 0.1], r: [1.57, 0, 0], c: 0x6a5a52, k: 'rust' });
  for (const s of [-1, 1]) B.cone(0.07, 0.3, 5, { p: [ax - 0.1, ay + 0.12, az + 0.1 + s * 0.2], r: [s * 0.5, 0, 0.5], c: 0x6a5a52, k: 'rust' });
  B.tor(0.07, 0.018, { p: [ax + 0.82, ay + 0.14, az + 0.1], c: 0x6a5a52, k: 'rust', rs: 5, ts: 10 });
  B.build(scene, M, { puddle: false });
}
