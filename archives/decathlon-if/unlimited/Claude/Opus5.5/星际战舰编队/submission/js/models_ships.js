'use strict';
// ---------------------------------------------------------------------------
// Fleet design language: "split prow + stepped shell plates".
// Every hull reaches forward in a forked prow, its body is wrapped by stacked
// plate bands that step back from each other, deep slate structure shows in the
// grooves between bands and a few cyan seams tie muzzles, engines and slots
// together.  Grid axes: x = width, y = up, z = forward (bow at high z).
// ---------------------------------------------------------------------------

// helpers for symmetric modelling on the right half (dx >= 0); mirrored at the end
function SymModel(nx, ny, nz) {
  const g = new Grid(nx, ny, nz); const CX = nx >> 1;
  const X = (dx) => CX + dx;
  const R_ = Math.round;
  const B = (dx0, y0, z0, dx1, y1, z1, m) => g.box(X(dx0), y0, z0, X(dx1), y1, z1, m);
  const L = (z0, z1, fn, m) => g.loftZ(z0, z1, (z) => { const s = fn(z); if (!s) return null; const c = s.c || 0; return { x0: X(Math.round(c - s.hw)), x1: X(Math.round(c + s.hw) - 1), y0: s.y0, y1: s.y1, ch: s.ch, m: s.m }; }, m);
  // ---- armour band: plate with flared rear lip, stepped front bevel and a dark ribbed collar
  // sec(z) -> {c, hw, y0, y1, ch}
  const band = (a, b, sec, o) => {
    o = o || {};
    const lip = o.lip || 6, fl = o.flare === undefined ? 3 : o.flare, gap = o.gap === undefined ? 10 : o.gap, ins = o.inset || 8;
    const m = o.m || MAT.HULL, side = o.side === undefined ? 1 : o.side;
    if (gap > 0) {
      L(b - gap, b, (z) => { const s = sec(z); return { c: s.c, hw: s.hw - ins, y0: s.y0 + ins * 0.8, y1: s.y1 - ins * 0.8, ch: s.ch }; }, MAT.DEEP);
      const s = sec(b - gap * 0.5); const c = s.c || 0;
      // ribs across the collar (side + top) and small glowing nodes
      for (let yy = R_(s.y0 + 12); yy < s.y1 - 12; yy += 15) {
        if (side > 0) B(c + s.hw - ins - 1, yy, b - gap + 1, c + s.hw - 3, yy + 3, b - 2, MAT.HULL2);
        if (o.inner) B(c - s.hw + 2, yy, b - gap + 1, c - s.hw + ins + 1, yy + 3, b - 2, MAT.HULL2);
      }
      for (let xx = R_(c - s.hw + ins + 4); xx < c + s.hw - ins - 4; xx += 17) B(xx, s.y1 - ins - 1, b - gap + 1, xx + 3, s.y1 - 3, b - 2, MAT.HULL2);
      if (side > 0) B(c + s.hw - ins, R_((s.y0 + s.y1) / 2) - 2, b - gap + 3, c + s.hw - ins, R_((s.y0 + s.y1) / 2) + 2, b - 3, MAT.GLOW_DIM);
    }
    const e0 = b - gap;
    L(a, e0, (z) => { const s = sec(z); const e = z > e0 - 3 ? 4 : z > e0 - 6 ? 2 : 0; return { c: s.c, hw: s.hw - e, y0: s.y0 + e, y1: s.y1 - e, ch: s.ch }; }, m);
    if (fl > 0) {
      L(a, a + lip, () => { const s = sec(a); return { c: s.c, hw: s.hw + fl, y0: s.y0 - fl, y1: s.y1 + fl, ch: s.ch + fl }; }, MAT.HULL3);
      L(a + lip, a + lip + 1, () => { const s = sec(a); return { c: s.c, hw: s.hw + fl - 1, y0: s.y0 - fl + 1, y1: s.y1 + fl - 1, ch: s.ch + fl }; }, MAT.TRIM);
    }
  };

  return {
    g, CX, X, band,
    B: (dx0, y0, z0, dx1, y1, z1, m) => g.box(X(dx0), y0, z0, X(dx1), y1, z1, m),
    C: (dx0, y0, z0, dx1, y1, z1) => g.box(X(dx0), y0, z0, X(dx1), y1, z1, 0),
    P: (dx0, y0, z0, dx1, y1, z1, m, only) => g.paint(X(dx0), y0, z0, X(dx1), y1, z1, m, only),
    E: (dx0, y0, z0, dx1, y1, z1, m) => g.boxE(X(dx0), y0, z0, X(dx1), y1, z1, m),
    // loft with octagonal section centred at dx=c: fn(z) -> {c, hw, y0, y1, ch, m}
    L: (z0, z1, fn, m) => g.loftZ(z0, z1, (z) => { const s = fn(z); if (!s) return null; const c = s.c || 0; return { x0: X(Math.round(c - s.hw)), x1: X(Math.round(c + s.hw) - 1), y0: s.y0, y1: s.y1, ch: s.ch, m: s.m }; }, m),
    // nozzle cavity with stepped lips, axis -z, opening at z0 (rear face) going in to depth
    nozzle(dx, cy, r, z0, depth, lips) {
      const cx = dx === 0 ? CX - 0.5 : X(dx);
      const L = lips || 3;
      // housing
      g.cyl('z', cx, cy, r + L * 2 + 2, z0 + 2 * L, z0 + depth + 6, MAT.HULL2);
      for (let i = 0; i < L; i++) g.cyl('z', cx, cy, r + (L - i) * 2, z0 + i * 2, z0 + i * 2 + 1, i % 2 ? MAT.TRIM : MAT.HULL3);
      g.cyl('z', cx, cy, r + 1, z0, z0 + depth + 4, MAT.DEEP);
      g.cyl('z', cx, cy, r, z0 - 1, z0 + depth, 0);
      // inner rings (inner glowing layer)
      for (let k = 0; k < 3; k++) {
        const zz = z0 + Math.round(depth * (0.35 + k * 0.22));
        g.cyl('z', cx, cy, r, zz, zz + 1, MAT.DEEP2); g.cyl('z', cx, cy, r - 2 - k, zz, zz + 1, 0);
        g.cyl('z', cx, cy, r - 2 - k, zz, zz, MAT.ENGINE); g.cyl('z', cx, cy, r - 3 - k, zz, zz, 0);
      }
      g.cyl('z', cx, cy, r, z0 + depth, z0 + depth + 2, MAT.ENGINE);
      g.cyl('z', cx, cy, r * 0.45, z0 + depth - 3, z0 + depth, MAT.ENGINE);
    },
  };
}

// greeble scatter in a box region on a given face direction
function greebles(g, rnd, x0, y0, z0, x1, y1, z1, n, mats, maxS) {
  for (let i = 0; i < n; i++) {
    const x = Math.round(x0 + rnd() * (x1 - x0)), y = Math.round(y0 + rnd() * (y1 - y0)), z = Math.round(z0 + rnd() * (z1 - z0));
    const sx = 1 + Math.floor(rnd() * maxS), sy = 1 + Math.floor(rnd() * maxS * 0.6), sz = 1 + Math.floor(rnd() * maxS * 1.5);
    g.box(x, y, z, x + sx, y + sy, z + sz, mats[Math.floor(rnd() * mats.length)]);
  }
}


// procedural plating on hull surfaces of the right half (applied before mirroring):
// seams (grooves), inset panels, vent slits, window rows, raised plates, deck hatches, belly ribs
function hullDetail(g, CX, o) {
  const { nx, ny, nz, d } = g; const nxy = nx * ny;
  const isHull = (m) => m === MAT.HULL || m === MAT.HULL2 || m === MAT.HULL3;
  const H = U.hash3; const PZ = o.pz || 26, PY = o.py || 12, PX = o.px || 18, PZ2 = o.pz2 || 30;
  const dens = o.dens || (() => 1);
  const skip = o.skip || (() => false);
  const set = [];
  for (let z = 2; z < nz - 2; z++) {
    const dz = dens(z);
    for (let y = 2; y < ny - 2; y++) for (let x = CX; x < nx - 2; x++) {
      const i = x + nx * y + nxy * z; const m = d[i]; if (!isHull(m)) continue;
      if (!d[i + 1] && d[i - 1] && d[i - 2]) { // side face (+x)
        if (skip(x, y, z)) continue;
        const pz = Math.floor(z / PZ), off = (pz % 2) * (PY >> 1), py = Math.floor((y + off) / PY);
        const h = H(pz, py, 7);
        const sz = z % PZ === 0, sy = (y + off) % PY === 0;
        if (sz || sy) { if (h < 0.3 * dz + 0.12) { set.push(i, 0, i - 1, MAT.DEEP); } else if (h < 0.8) set.push(i, MAT.DEEP); continue; }
        const ly = (y + off) % PY, lz = z % PZ;
        if (h < 0.16 * dz) { set.push(i, 0, i - 1, h < 0.08 ? MAT.DEEP : MAT.HULL2); }
        else if (h < 0.24 * dz) { if (ly === (PY >> 1) && lz > 2 && lz < PZ - 2 && z % 2 === 0) set.push(i, MAT.WINDOW); }
        else if (h < 0.30 * dz) { if (z % 3 === 0 && ly > 2 && ly < PY - 2) set.push(i, 0, i - 1, MAT.DEEP2); }
        else if (h < 0.36 * dz) { if (lz > 1 && lz < PZ - 1 && ly > 1 && ly < PY - 1) set.push(i + 1, MAT.HULL3); }
        else if (h < 0.39 * dz) { if (lz > 3 && lz < PZ - 3 && ly === 2) set.push(i, MAT.ACCENT); }
        else if (h > 0.82) set.push(i, MAT.HULL2);
      } else if (!d[i + nx] && d[i - nx]) { // top face (+y)
        if (skip(x, y, z)) continue;
        const px = Math.floor((x - CX) / PX), pz = Math.floor((z + (px % 2) * (PZ2 >> 1)) / PZ2);
        const h = H(px, pz, 13);
        const sx = (x - CX) % PX === 0, szz = (z + (px % 2) * (PZ2 >> 1)) % PZ2 === 0;
        const lx = (x - CX) % PX, lz = (z + (px % 2) * (PZ2 >> 1)) % PZ2;
        if (sx || szz) { set.push(i, MAT.DEEP); continue; }
        if (h < 0.10 * dz) { if (lx > 2 && lx < PX - 2 && lz > 3 && lz < PZ2 - 3) { const rim = lx === 3 || lx === PX - 3 || lz === 4 || lz === PZ2 - 4; set.push(i + nx, rim ? MAT.TRIM : MAT.HULL2); } }
        else if (h < 0.17 * dz) { if (lx % 4 === 2 && lz > 4 && lz < PZ2 - 4) set.push(i, MAT.GLOW_DIM); }
        else if (h < 0.24 * dz) { if (lx > 1 && lx < PX - 1 && lz > 1 && lz < PZ2 - 1 && d[i - nx]) set.push(i, 0, i - nx, MAT.DEEP); }
        else if (h < 0.30 * dz) { if (lx > 4 && lx < 9 && lz > 5 && lz < 12) { set.push(i + nx, MAT.HULL3); if (lx > 5 && lx < 8 && lz > 6 && lz < 11) set.push(i + 2 * nx, MAT.GUN); } }
        else if (h > 0.84) set.push(i, MAT.HULL2);
      } else if (!d[i - nx] && d[i + nx]) { // bottom face
        if (skip(x, y, z)) continue;
        if (z % 14 < 2 && (x - CX) % 30 > 3) set.push(i - nx, MAT.HULL2);
        else if (z % 14 === 7 && (x - CX) % 9 === 0) set.push(i, MAT.GLOW_DIM);
      }
    }
  }
  for (let k = 0; k < set.length; k += 2) { const i = set[k]; if (i >= 0 && i < d.length) { if (set[k + 1] === 0 || !d[i] || isHull(d[i])) d[i] = set[k + 1]; } }
}


// ---------------------------------------------------------------------------
// GUARD (近卫) ~170 long (1/6.6): compact, thick wedge; three armour bands with
// flared lips, short swept wings carrying CIWS barbettes, dorsal hump, short
// forked beak, heavy stern with one big and four small nozzles.
// ---------------------------------------------------------------------------
function buildGuard() {
  const S = SymModel(128, 88, 170); const { g, B, C, P, L, X, CX, band } = S;
  const lerp = U.lerp, sm = U.smooth; const rnd = U.rng(77); const R_ = Math.round;
  const hw = (z) => lerp(22, 34, sm(4, 44, z)) - 26 * sm(110, 166, z);
  const y0 = (z) => lerp(22, 12, sm(4, 44, z)) + 17 * sm(112, 166, z);
  const y1 = (z) => lerp(56, 64, sm(4, 44, z)) - 17 * sm(104, 166, z);
  const sec = (z) => ({ c: 0, hw: hw(z), y0: y0(z), y1: y1(z), ch: 11 });
  L(6, 162, (z) => ({ hw: hw(z) - 5, y0: y0(z) + 5, y1: y1(z) - 5, ch: 9 }), MAT.DEEP);
  band(10, 58, sec, { m: MAT.HULL, gap: 6, inset: 5, flare: 3, lip: 4 });
  band(58, 104, sec, { m: MAT.HULL, gap: 6, inset: 5, flare: 3, lip: 4 });
  band(104, 144, sec, { m: MAT.HULL2, gap: 5, inset: 4, flare: 2, lip: 4 });
  band(144, 160, sec, { m: MAT.HULL, gap: 0, flare: 2, lip: 3 });
  // side shell plates (overlapping, proud at the rear), dark belt between them
  L(22, 100, (z) => ({ hw: hw(z) + 4 - 3 * sm(22, 100, z), y0: 34, y1: 50, ch: 5 }), MAT.HULL2);
  L(24, 98, () => ({ hw: 36, y0: 41, y1: 43, ch: 1 }), MAT.DEEP);
  B(R_(hw(30)) + 3, 26, 26, R_(hw(30)) + 4, 32, 90, MAT.DEEP);
  // short swept wings (thick), stepped top plate
  const wHW = (z) => 33 + 30 * sm(54, 68, z) * (1 - sm(92, 112, z));
  L(52, 114, (z) => ({ hw: wHW(z), y0: 28, y1: 38, ch: 4 }), MAT.HULL2);
  L(58, 106, (z) => ({ hw: wHW(z) - 4, y0: 38, y1: 42, ch: 3 }), MAT.HULL3);
  L(60, 104, (z) => ({ hw: wHW(z) - 10, y0: 42, y1: 44, ch: 2 }), MAT.HULL);
  for (let z = 62; z < 104; z += 7) B(36, 27, z, 58, 27, z + 3, MAT.DEEP);
  B(58, 30, 62, 62, 36, 96, MAT.DEEP); B(62, 32, 66, 62, 34, 92, MAT.GLOW_DIM);
  // CIWS barbettes on the wing tops (protruding drums)
  const mounts = [];
  for (const z of [68, 92]) {
    g.cyl('y', X(50), z, 7, 44, 47, MAT.HULL3); g.cyl('y', X(50), z, 5, 48, 48, MAT.TRIM); g.cyl('y', X(50), z, 8, 44, 44, MAT.DEEP);
    B(44, 40, z - 3, 56, 44, z + 3, MAT.HULL2);
    mounts.push([X(50), 49, z], [127 - X(50), 49, z]);
  }
  // dorsal hump with stacked plates and the dorsal barbette
  L(38, 122, (z) => ({ hw: 22 - 7 * sm(100, 122, z), y0: y1(z) - 3, y1: 70 - 5 * sm(98, 122, z), ch: 6 }), MAT.HULL);
  L(46, 112, () => ({ hw: 24, y0: 66, y1: 68, ch: 6 }), MAT.DEEP);
  L(52, 106, (z) => ({ hw: 14 - 3 * sm(96, 106, z), y0: 70, y1: 76, ch: 4 }), MAT.HULL3);
  L(58, 72, () => ({ hw: 16, y0: 70, y1: 77, ch: 5 }), MAT.HULL2);
  for (let z = 50; z < 110; z += 10) B(14, 66, z, 22, 68, z + 5, MAT.HULL2);
  g.cyl('y', CX - 0.5, 88, 7, 76, 79, MAT.HULL2); g.cyl('y', CX - 0.5, 88, 5, 80, 80, MAT.TRIM);
  mounts.push([CX - 0.5, 81, 88]);
  // ventral keel and barbette
  L(36, 124, (z) => ({ hw: 12 - 4 * sm(100, 124, z), y0: 6, y1: 14, ch: 4 }), MAT.HULL2);
  for (let z = 40; z < 120; z += 9) B(0, 5, z, 13, 6, z + 3, MAT.DEEP);
  g.cyl('y', CX - 0.5, 80, 6, 3, 6, MAT.HULL3);
  mounts.push([CX - 0.5, 3, 80]);
  // forked beak: two jaws around a dark glowing slot
  L(136, 169, (z) => ({ c: 9, hw: lerp(9, 4, sm(136, 169, z)), y0: lerp(26, 33, sm(136, 169, z)), y1: lerp(50, 41, sm(136, 169, z)), ch: 3 }), MAT.HULL);
  L(140, 164, (z) => ({ c: 11, hw: 3, y0: lerp(48, 41, sm(140, 164, z)), y1: lerp(51, 44, sm(140, 164, z)), ch: 1 }), MAT.HULL3);
  C(0, 28, 146, 4, 48, 169);
  B(0, 29, 140, 4, 47, 146, MAT.DEEP2);
  B(0, 33, 142, 2, 43, 146, MAT.GLOW);
  B(6, 37, 152, 6, 38, 164, MAT.GLOW_DIM);
  P(14, 30, 120, 30, 34, 128, MAT.ACCENT);
  // stern: heavy engine block, receding frames
  L(0, 14, () => ({ hw: 27, y0: 18, y1: 56, ch: 9 }), MAT.HULL2);
  L(4, 6, () => ({ hw: 29, y0: 16, y1: 58, ch: 10 }), MAT.TRIM);
  S.nozzle(0, 37, 11, 0, 14, 2);
  S.nozzle(20, 26, 5, 2, 9, 1);
  S.nozzle(20, 48, 5, 2, 9, 1);
  // windows (scale cue), greebles, plating
  for (let z = 40; z < 130; z += 3) if (z % 30 < 20) B(R_(hw(z)) - 1, 52, z, R_(hw(z)) - 1, 52, z, MAT.WINDOW);
  greebles(g, rnd, X(10), 76, 56, X(16), 78, 104, 10, [MAT.HULL2, MAT.DEEP, MAT.TRIM], 2);
  hullDetail(g, CX, { pz: 14, py: 8, px: 9, pz2: 16, dens: () => 0.75 });
  g.mirrorX();
  const origin = [CX, 38, 84];
  const L2 = (p) => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  return {
    grid: g, origin,
    meta: {
      nozzles: [{ p: L2([CX - 0.5, 37, 0]), r: 11 }, { p: L2([X(20), 26, 2]), r: 5 }, { p: L2([127 - X(20), 26, 2]), r: 5 }, { p: L2([X(20), 48, 2]), r: 5 }, { p: L2([127 - X(20), 48, 2]), r: 5 }],
      mounts: mounts.map(L2), shield: { c: [0, 4, 0], r: [76, 50, 112] }, length: 170,
    },
  };
}

// ---------------------------------------------------------------------------
// VANGUARD (前卫) ~212 long: slender, long split prow, missile outriggers
// ---------------------------------------------------------------------------
function buildVanguard() {
  const S = SymModel(132, 52, 212); const { g, B, C, P, L, X, CX } = S;
  const lerp = U.lerp, sm = U.smooth; const rnd = U.rng(99);
  const hw = (z) => lerp(12, 17, sm(4, 60, z)) - 5 * sm(130, 170, z);
  L(4, 172, (z) => ({ hw: hw(z) - 2, y0: 14, y1: 33, ch: 5 }), MAT.DEEP);
  [[4, 56], [60, 112], [116, 172]].forEach(([a, b], i) => L(a, b, (z) => ({ hw: hw(z) + (i % 2), y0: 12 + (i % 2), y1: 34 - 2 * sm(140, 172, z), ch: 6 }), i % 2 ? MAT.HULL2 : MAT.HULL));
  // long split prow
  L(150, 211, (z) => ({ c: 10, hw: lerp(6, 3, sm(150, 211, z)), y0: lerp(14, 20, sm(150, 211, z)), y1: lerp(32, 26, sm(150, 211, z)), ch: 2 }), MAT.HULL);
  L(160, 205, (z) => ({ c: 13, hw: 2, y0: 24, y1: 28, ch: 0 }), MAT.HULL3);
  C(0, 15, 172, 5, 31, 211);
  B(0, 20, 168, 4, 26, 172, MAT.GLOW);
  B(9, 21, 175, 10, 22, 205, MAT.GLOW_DIM);
  // dorsal fin
  L(36, 126, (z) => ({ hw: 3, y0: 34, y1: lerp(38, 44, sm(36, 100, z)) - 6 * sm(100, 126, z), ch: 0 }), MAT.HULL3);
  // outrigger arms
  for (const [a, b] of [[70, 84], [118, 128]]) { B(16, 20, a, 44, 25, b, MAT.HULL2); B(16, 22, a + 2, 44, 23, b - 2, MAT.DEEP); }
  // missile pods with launch slot rows
  L(46, 156, (z) => ({ c: 53, hw: lerp(5, 9, sm(46, 60, z)) - 4 * sm(140, 156, z), y0: lerp(20, 13, sm(46, 64, z)), y1: lerp(28, 33, sm(46, 64, z)) - 5 * sm(136, 156, z), ch: 3 }), MAT.HULL);
  L(52, 150, (z) => ({ c: 53, hw: 10, y0: 18, y1: 22, ch: 1 }), MAT.HULL2);
  const slots = [];
  for (let z = 62; z <= 136; z += 9) {
    for (const dx of [49, 56]) {
      B(dx - 1, 28, z - 1, dx + 1, 33, z + 1, 0);
      B(dx - 1, 28, z - 1, dx + 1, 28, z + 1, MAT.DEEP2);
      B(dx, 29, z, dx, 30, z, MAT.WARN);
      slots.push([X(dx), 33, z], [131 - X(dx), 33, z]);
    }
    B(46, 33, z - 2, 60, 33, z - 2, MAT.DEEP);
  }
  B(62, 22, 60, 62, 24, 140, MAT.GLOW_DIM);
  S.nozzle(53, 23, 4, 40, 6, 1);
  // stern engines
  L(0, 8, (z) => ({ hw: 18, y0: 12, y1: 34, ch: 5 }), MAT.HULL2);
  S.nozzle(8, 23, 6, 0, 10, 1);
  for (let z = 20; z < 150; z += 3) if (z % 24 < 14) B(hw(z), 28, z, hw(z) + 1, 28, z, MAT.WINDOW);
  P(14, 24, 100, 18, 30, 106, MAT.ACCENT);
  greebles(g, rnd, X(6), 33, 16, X(14), 35, 140, 16, [MAT.HULL2, MAT.DEEP, MAT.TRIM], 2);
  hullDetail(g, CX, { pz: 16, py: 7, px: 8, pz2: 18, dens: () => 0.7 });
  g.mirrorX();
  const origin = [CX, 24, 106];
  const L2 = (p) => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  return {
    grid: g, origin,
    meta: {
      nozzles: [{ p: L2([X(8), 23, 0]), r: 6 }, { p: L2([131 - X(8), 23, 0]), r: 6 }, { p: L2([X(53), 23, 40]), r: 4 }, { p: L2([131 - X(53), 23, 40]), r: 4 }],
      slots: slots.map(L2), shield: { c: [0, 2, 4], r: [76, 34, 130] }, length: 212,
    },
  };
}

// ---------------------------------------------------------------------------
// small craft ~30 long (1/37 of the flagship)
function buildCraft() {
  const S = SymModel(24, 12, 32); const { g, B, C } = S;
  B(0, 2, 3, 3, 6, 22, MAT.HULL2);                 // central body
  B(0, 7, 6, 2, 7, 18, MAT.HULL);                  // top plate
  B(0, 7, 5, 3, 7, 6, MAT.HULL3);                  // stepped lip at its rear
  B(0, 8, 12, 1, 8, 18, MAT.GLASS);                // canopy
  B(0, 7, 18, 1, 8, 19, MAT.TRIM);
  B(4, 3, 5, 4, 5, 20, MAT.DEEP);                  // side groove
  B(0, 1, 6, 2, 1, 18, MAT.HULL2);                 // belly plate
  // forked nose: two jaws around a glowing slot
  B(1, 2, 22, 3, 6, 31, MAT.HULL); B(2, 6, 22, 3, 6, 29, MAT.HULL3); B(3, 3, 26, 3, 5, 30, MAT.HULL2);
  C(0, 3, 23, 0, 5, 31); B(0, 3, 22, 0, 5, 22, MAT.GLOW);
  // swept side pods, stepped back toward the stern
  B(4, 2, 4, 7, 4, 15, MAT.HULL2);
  B(7, 1, 3, 10, 5, 11, MAT.HULL);
  B(7, 5, 4, 9, 5, 9, MAT.HULL3);
  B(10, 2, 4, 10, 4, 8, MAT.DEEP);
  B(8, 5, 9, 9, 5, 10, MAT.ACCENT);
  B(10, 3, 10, 11, 3, 12, MAT.GLOW);
  // engines
  B(1, 1, 0, 4, 6, 3, MAT.DEEP);
  B(2, 2, 0, 3, 5, 0, MAT.ENGINE);
  B(8, 2, 0, 9, 4, 2, MAT.DEEP); B(8, 3, 0, 8, 3, 0, MAT.ENGINE);
  g.mirrorX();
  return { grid: g, origin: [12, 4, 16], meta: { nozzles: [{ p: [3, 0, -16], r: 1.6 }, { p: [-3, 0, -16], r: 1.6 }] } };
}

// pulse turret head (rotates), pivot at origin
function buildPulseTurret() {
  const S = SymModel(26, 16, 40); const { g, B, C, L, X } = S;
  L(0, 24, (z) => ({ hw: 11 - 3 * U.smooth(16, 24, z), y0: 0, y1: 9 - 2 * U.smooth(14, 24, z), ch: 3 }), MAT.HULL);
  B(0, 9, 4, 6, 11, 16, MAT.HULL3);
  B(0, 3, 0, 12, 5, 3, MAT.DEEP);
  for (const dx of [5]) {
    B(dx - 2, 3, 18, dx + 2, 7, 34, MAT.GUN);
    B(dx - 2, 3, 34, dx - 1, 7, 39, MAT.GUN); B(dx + 1, 3, 34, dx + 2, 7, 39, MAT.GUN);
    B(dx, 4, 33, dx, 6, 36, MAT.MUZZLE);
    B(dx - 3, 2, 22, dx + 3, 8, 25, MAT.HULL2);
    B(dx - 2, 8, 26, dx + 2, 8, 30, MAT.MUZZLE);
  }
  B(10, 4, 6, 11, 5, 14, MAT.GLOW_DIM);
  g.mirrorX();
  const CXp = 13;
  return { grid: g, origin: [CXp, 1, 10], meta: { muzzles: [[X(5) - CXp, 4, 29], [25 - X(5) - CXp, 4, 29]] } };
}

// CIWS head: compact gun block with three short barrels
function buildCIWS() {
  const S = SymModel(14, 11, 27); const { g, B, X } = S;
  B(0, 0, 0, 5, 7, 10, MAT.GUN);
  B(0, 7, 1, 3, 8, 8, MAT.HULL3);
  B(5, 1, 2, 6, 6, 8, MAT.HULL2);
  B(0, 0, 0, 5, 1, 2, MAT.DEEP);
  // three barrels in a short cluster, shrouded at the root
  B(0, 1, 10, 3, 6, 13, MAT.HULL2);
  for (const [dx, y] of [[0, 2], [2, 4], [2, 1]]) { B(dx, y, 10, dx, y, 25, MAT.GUN); B(dx, y, 24, dx, y, 25, MAT.CIWS_GLOW); }
  B(0, 3, 18, 3, 4, 19, MAT.TRIM);
  B(4, 3, 3, 5, 4, 7, MAT.CIWS_GLOW);
  g.mirrorX();
  return { grid: g, origin: [7, 3, 5], meta: { muzzle: [0, 0, 20] } };
}

function buildMissile() {
  const g = new Grid(3, 3, 13);
  g.box(0, 0, 1, 2, 2, 10, MAT.MISSILE); g.box(1, 1, 11, 1, 1, 12, MAT.WARN); g.box(0, 1, 11, 2, 1, 11, MAT.MISSILE); g.box(1, 0, 11, 1, 2, 11, MAT.MISSILE);
  g.box(1, 1, 0, 1, 1, 0, MAT.ENGINE); g.box(0, 0, 2, 0, 0, 4, MAT.HULL2); g.box(2, 2, 2, 2, 2, 4, MAT.HULL2); g.box(1, 1, 6, 1, 1, 8, MAT.ACCENT);
  return { grid: g, origin: [1.5, 1.5, 6] };
}
