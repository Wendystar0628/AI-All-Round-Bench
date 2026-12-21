// world.js — base slab, quay solids, masonry walls, embankment, steps, slipway, breakwater, seabed, hill terrain
import * as THREE from 'three';
import { Batch, rng, tint } from './geo.js';
import { L, seabedY, hillH, noise2, fbm2, slipY } from './layout.js';
import { toonMat, lin, LAYER } from './core.js';

const CONC = 0xd3d9d6, CONC_D = 0xbfc8c6, STONE = 0xb9c0bd, SAND = 0xd9cfa8;

// vertical strip following a top profile; uv = (distance along, depth below the top)
export function profileStrip(pts, bottom, flip, bottoms) {
  const pos = [], uv = [], idx = []; let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
    const b = bottoms ? bottoms[i] : bottom;
    pos.push(pts[i][0], pts[i][1], pts[i][2], pts[i][0], b, pts[i][2]);
    uv.push(dist, 0, dist, pts[i][1] - b);
    if (i > 0) { const a = (i - 1) * 2; if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function masonry(B, a, b, n, y0, y1, o = {}) {
  const R = o.rng, ch = o.ch || 0.5, bl0 = o.bl || 2.0;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const depth = o.depth ?? 0.14;
  for (let y = y0; y < y1 - 0.05; y += ch) {
    let t = -R() * bl0;
    while (t < len) {
      const bl = bl0 * (0.7 + R() * 0.6);
      const s0 = Math.max(t, 0), s1 = Math.min(t + bl, len);
      t += bl;
      if (s1 - s0 < 0.15) continue;
      const mid = (s0 + s1) / 2;
      let top = y + ch;
      if (o.topFn) top = Math.min(top, o.topFn(a[0] + ux * mid, a[1] + uz * mid));
      if (top - y < 0.14) continue;
      const h = top - y - 0.035, w = s1 - s0 - 0.035;
      const off = depth * 0.5 - 0.03 + R() * 0.035;
      const cx = a[0] + ux * mid + n[0] * off, cz = a[1] + uz * mid + n[1] * off;
      const sx = Math.abs(ux) > 0.5 ? w : depth, sz = Math.abs(ux) > 0.5 ? depth : w;
      B.box(sx, h, sz, { p: [cx, y + h / 2 + 0.0175, cz], c: tint(o.color ?? CONC, o.vary ?? 0.07, R), k: o.k || 'wall' });
    }
  }
}

export function buildWorld(scene, M) {
  const B = new Batch('world');
  const R = rng(1234);
  const QY = L.QY, BOT = L.BOT;

  // ---------- land solids (wall backing) ----------
  const solid = (x0, x1, z0, z1, y0, y1, k = 'conc', c = CONC_D) => B.box(x1 - x0, y1 - y0, z1 - z0, { p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], k, c });
  solid(-19.97, L.PX, L.HZ, 19.97, BOT, QY - 0.1);
  solid(L.PX, L.SLX0, L.EZ + 0.03, 19.97, BOT, QY - 0.1);
  solid(L.SLX1, 19.97, L.EZ + 0.03, 19.97, BOT, QY - 0.1);
  solid(L.SLX0, L.SLX1, L.SLZ1, 19.97, BOT, QY - 0.1);
  // breakwater + parapet
  solid(L.PX, L.BWX1, L.BWZ0, L.BWZ1, BOT, QY - 0.1);
  B.box(L.BWX1 - L.PX - 0.9, 0.72, 0.42, { p: [(L.PX + L.BWX1 - 0.9) / 2, QY + 0.36, L.BWZ0 + 0.21], k: 'conc', c: CONC });
  // landing platform + steps
  solid(L.PLX0, L.PLX1, L.PLZ0, L.PLZ1, BOT, L.PLY, 'wall', CONC);
  for (let i = 0; i < 4; i++) {
    const top = QY - 0.22 * (i + 1);
    B.box(0.3, top - L.PLY, 1.8, { p: [L.PLX0 + 0.15 + 0.3 * i, (top + L.PLY) / 2, 4.5], k: 'conc', c: tint(CONC, 0.04, R) });
  }
  // far breakwater (pale, in the mist)
  B.box(L.FBX1 - L.PX, 0.95 - BOT, L.FBZ1 - L.FBZ0, { p: [(L.PX + L.FBX1) / 2, (0.95 + BOT) / 2, (L.FBZ0 + L.FBZ1) / 2], k: 'far', c: 0xdfe6e4 });

  // ---------- top surfaces ----------
  const top = (x0, x1, z0, z1, k = 'ground', y = QY) => B.plane(x1 - x0, z1 - z0, { p: [(x0 + x1) / 2, y, (z0 + z1) / 2], r: [-Math.PI / 2, 0, 0], k, c: 0xd7ddda });
  top(-20, L.PX, L.HZ, 20);
  top(L.PX, L.SLX0, L.EZ, 20);
  top(L.SLX1, 20, L.EZ, 20);
  top(L.SLX0, L.SLX1, L.SLZ1, 20);
  top(L.PX, L.BWX1, L.BWZ0, L.BWZ1);
  top(L.PLX0, L.PLX1, L.PLZ0, L.PLZ1, 'conc', L.PLY + 0.002);

  // ---------- curbs with worn hazard stripes ----------
  const curb = (x0, x1, z0, z1) => B.box(x1 - x0, 0.36, z1 - z0, { p: [(x0 + x1) / 2, QY + 0.04, (z0 + z1) / 2], k: Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 'curbX' : 'curbZ', c: 0xffffff });
  curb(L.PX - 0.32, L.PX, L.HZ, L.PLZ0);
  curb(L.PX - 0.32, L.PX, 5.4, L.EZ);
  curb(L.PX, L.SLX0 - 0.32, L.EZ, L.EZ + 0.32);
  curb(L.SLX1 + 0.32, 20, L.EZ, L.EZ + 0.32);
  curb(L.SLX0 - 0.32, L.SLX0, L.EZ + 0.32, L.SLZ1);
  curb(L.SLX1, L.SLX1 + 0.32, L.EZ + 0.32, L.SLZ1);
  curb(L.PX, L.BWX1 - 0.6, L.BWZ1 - 0.3, L.BWZ1);

  // ---------- masonry quay walls ----------
  const Y0 = -3.4, Y1 = QY - 0.1;
  masonry(B, [L.PX, L.HZ], [L.PX, L.PLZ0], [1, 0], Y0, Y1, { rng: R });
  masonry(B, [L.PX, L.PLZ0], [L.PX, L.PLZ1], [1, 0], Y0, L.PLY, { rng: R });
  masonry(B, [L.PX, L.PLZ1], [L.PX, L.EZ], [1, 0], Y0, Y1, { rng: R });
  masonry(B, [L.PLX1, L.PLZ0], [L.PLX1, L.PLZ1], [1, 0], Y0, L.PLY, { rng: R });
  masonry(B, [L.PLX0, L.PLZ0], [L.PLX1, L.PLZ0], [0, -1], Y0, L.PLY, { rng: R });
  masonry(B, [L.PX, L.EZ], [L.SLX0, L.EZ], [0, -1], Y0, Y1, { rng: R });
  masonry(B, [L.SLX1, L.EZ], [20, L.EZ], [0, -1], Y0, Y1, { rng: R });
  masonry(B, [L.PX, L.BWZ1], [L.BWX1, L.BWZ1], [0, 1], Y0, Y1, { rng: R });
  masonry(B, [L.PX, L.BWZ0], [L.BWX1, L.BWZ0], [0, -1], Y0, Y1, { rng: R });
  masonry(B, [L.BWX1, L.BWZ0], [L.BWX1, L.BWZ1], [1, 0], Y0, Y1, { rng: R });
  // hill retaining walls (stone)
  masonry(B, [L.PX, L.HZ], [L.PX, -20], [1, 0], Y0, 9.5, { rng: R, ch: 0.55, bl: 1.25, color: STONE, k: 'stone', vary: 0.12, depth: 0.2, topFn: (x, z) => hillH(x, z) + 0.32 });
  masonry(B, [-20, L.HZ], [L.PX, L.HZ], [0, 1], QY, 9.5, { rng: R, ch: 0.55, bl: 1.25, color: STONE, k: 'stone', vary: 0.12, depth: 0.2, topFn: (x, z) => hillH(x, z) + 0.32 });
  // wall copings following the hill top
  for (let z = -19.9; z < L.HZ - 0.2; z += 1.0) B.box(0.5, 0.26, 1.02, { p: [L.PX - 0.08, hillH(L.PX, z + 0.5) + 0.42, z + 0.5], k: 'conc', c: tint(CONC, 0.04, R) });
  for (let x = -19.9; x < L.PX - 0.2; x += 1.0) B.box(1.02, 0.26, 0.5, { p: [x + 0.5, hillH(x + 0.5, L.HZ) + 0.42, L.HZ + 0.08], k: 'conc', c: tint(CONC, 0.04, R) });

  // ---------- slipway ----------
  {
    const prof = [[L.SLZ1, QY], [L.SLZ0, L.SLY0], [L.SLZ0, BOT], [L.SLZ1, BOT]];
    B.prism(prof, L.SLX1 - L.SLX0, { p: [(L.SLX0 + L.SLX1) / 2, 0, 0], r: [0, -Math.PI / 2, 0], k: 'wall', c: CONC });
    const ang = Math.atan2(QY - L.SLY0, L.SLZ1 - L.SLZ0);
    for (let z = L.SLZ1 - 0.5; z > L.SLZ0 + 0.2; z -= 0.62) {
      B.box(L.SLX1 - L.SLX0 - 0.5, 0.05, 0.11, { p: [(L.SLX0 + L.SLX1) / 2, slipY(z) + 0.015, z], r: [-ang, 0, 0], k: 'conc', c: 0xb4bfbd });
    }
  }

  // ---------- base cross-section faces ----------
  B.plane(40, QY - BOT, { p: [0, (QY + BOT) / 2, 20], k: 'section', c: CONC });
  B.plane(30, QY - BOT, { p: [-20, (QY + BOT) / 2, 5], ry: -Math.PI / 2, k: 'section', c: CONC });
  B.plane(12, QY - BOT, { p: [20, (QY + BOT) / 2, 14], ry: Math.PI / 2, k: 'section', c: CONC });
  // sediment under the seabed (north + east faces)
  const sed = [];
  for (let x = L.PX; x <= 20.001; x += 0.5) sed.push([x, seabedY(x, -20), -20]);
  B.add(profileStrip(sed, BOT, true), { k: 'strata', c: SAND, uv: true });
  const sed2 = [];
  for (let z = -20; z <= L.EZ + 0.001; z += 0.5) sed2.push([20, seabedY(20, z), z]);
  B.add(profileStrip(sed2, BOT, true), { k: 'strata', c: SAND, uv: true });
  // hill strata (north + west faces)
  const hs = [];
  for (let x = -20; x <= L.PX + 0.001; x += 0.5) hs.push([x, hillH(x, -20), -20]);
  B.add(profileStrip(hs, BOT, true), { k: 'strata', c: 0x7a6248, uv: true });
  const hs2 = [];
  for (let z = -20; z <= L.HZ + 0.001; z += 0.5) hs2.push([-20, hillH(-20, z), z]);
  B.add(profileStrip(hs2, BOT, false), { k: 'strata', c: 0x7a6248, uv: true });

  // ---------- seabed ----------
  {
    const nx = 110, nz = 80, x0 = L.PX, x1 = 20, z0 = -20, z1 = L.EZ;
    const pos = [], col = [], idx = [];
    const cA = new THREE.Color(0xcfd3b4), cB = new THREE.Color(0xa9b8a6), cC = new THREE.Color(0x86ab9f), cD = new THREE.Color(0x93a6a6);
    const c = new THREE.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, y = seabedY(x, z);
      pos.push(x, y, z);
      const n = fbm2(x * 0.35, z * 0.35), n2 = noise2(x * 1.7, z * 1.7);
      c.copy(cA).lerp(cB, n > 0.52 ? 1 : 0);
      if (n2 > 0.66) c.lerp(cC, 0.7);
      if (y > -3.1) c.lerp(cD, 0.8);
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, cc = a + nx + 1, d = cc + 1;
      idx.push(a, cc, b, b, cc, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    B.add(g, { k: 'seabed' });
  }

  // ---------- hill terrain ----------
  {
    const nx = 44, nz = 48, x0 = -20, x1 = L.PX, z0 = -20, z1 = L.HZ;
    const pos = [], col = [], idx = [];
    const gA = new THREE.Color(0x9bd07a), gB = new THREE.Color(0x7dbb66), gC = new THREE.Color(0x63a85e), path = new THREE.Color(0xdccfa6), c = new THREE.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, y = hillH(x, z);
      pos.push(x, y, z);
      const n = fbm2(x * 0.5 + 9, z * 0.5 + 2), n2 = noise2(x * 1.9, z * 1.9);
      c.copy(gA).lerp(gB, n > 0.5 ? 1 : 0);
      if (n2 > 0.62) c.lerp(gC, 0.8);
      // winding path up the slope
      const px = -12.6 - 5.2 * sstep01((-10 - z) / 9) + Math.sin(z * 0.9) * 0.5;
      if (Math.abs(x - px) < 0.42 && z > -18.5) c.lerp(path, 0.9);
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, cc = a + nx + 1, d = cc + 1;
      idx.push(a, cc, b, b, cc, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    B.add(g, { k: 'grass' });
  }

  // ---------- plinth ----------
  B.box(40.9, 0.5, 40.9, { p: [0, -5.55, 0], k: 'plinth', c: 0xffffff });
  B.box(41.5, 0.42, 41.5, { p: [0, -5.86, 0], k: 'plinth', c: 0xffffff });
  B.box(41.0, 0.07, 41.0, { p: [0, -5.33, 0], k: 'brass', c: 0xffffff });

  B.build(scene, M, { puddle: false });
  return B;
}
function sstep01(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }
