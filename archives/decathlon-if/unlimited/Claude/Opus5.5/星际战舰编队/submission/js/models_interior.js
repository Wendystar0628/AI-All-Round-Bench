'use strict';
// ---------------------------------------------------------------------------
// Interior halls that live in their own pockets: the power-core atrium and the
// energy loading gallery.  (Bridge and hangar are carved into the flagship.)
// ---------------------------------------------------------------------------

// POWER CORE ATRIUM ~250 wide x ~260 high.  Centre at (C, *, C).
// Three stacked core lenses inside a voxel cage, five platform rings with forked
// spurs, heavy diagonal struts carrying outward-flowing light, dark ribbed walls.
function buildCoreAtrium() {
  const N = 272, H = 264, C = N / 2;
  const g = new Grid(N, H, N); const d = g.d;
  const rnd = U.rng(4242);
  const RW = 124;
  const TAU_ = Math.PI * 2;
  const oct = (x, z) => { const ax = Math.abs(x), az = Math.abs(z); return Math.max(ax, az, (ax + az) * 0.7071); };
  const levels = [40, 84, 128, 172, 216];
  const lensY = [80, 142, 204];
  const coreR = (y) => { let r = 12; for (const yc of lensY) r = Math.max(r, 12 + 20 * Math.max(0, 1 - Math.pow((y - yc) / 28, 2))); return r; };
  const idx = (x, y, z) => x + N * (y + H * z);
  const spurA = levels.map((ly, li) => { const n = li % 2 ? 3 : 4; const o = li * 0.37; const a = []; for (let k = 0; k < n; k++) a.push(o + (k / n) * TAU_); return a; });
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const px = x - C + 0.5, pz = z - C + 0.5; const r = oct(px, pz), rc = Math.hypot(px, pz);
    const ang = Math.atan2(pz, px);
    const ph24 = ((ang / TAU_) * 24 + 48) % 1;
    // ---- walls: solid dark outer skin, ribs + ledges + lit panel rows on the inner layer
    if (r >= RW && r < RW + 7) {
      const rib = Math.abs(ph24 - 0.5) < 0.075;
      for (let y = 0; y < H; y++) {
        let m = 0;
        if (r >= RW + 3) m = MAT.IWALL;
        else {
          const st = y % 44; // storey phase (levels every 44 from 40)
          if (rib) m = MAT.HULL2;
          else if (st >= 34 && st < 41) m = r < RW + 1.5 ? MAT.HULL2 : MAT.DEEP;
          else if (r >= RW + 1.5 && st > 6 && st < 30) m = (st === 18 && (x + z) % 3 === 0) ? MAT.WINDOW : MAT.IPANEL;
          else if (r >= RW + 1.5 && st === 41) m = MAT.LAMP_DIM;
        }
        if (m) d[idx(x, y, z)] = m;
      }
    }
    if (r < RW + 7) {
      // floor (sunken ring around the core base) and ceiling
      for (let y = 0; y < 5; y++) d[idx(x, y, z)] = MAT.FLOOR;
      if (Math.round(rc) % 18 === 0 && rc > 70) d[idx(x, 4, z)] = MAT.GLOW_DIM;
      if (Math.abs(ph24 - 0.5) < 0.03 && rc > 72) d[idx(x, 5, z)] = MAT.DEEP;
      for (let y = H - 7; y < H; y++) d[idx(x, y, z)] = MAT.IWALL;
      if (Math.abs(ph24 - 0.5) < 0.05 && rc > 50) for (let y = H - 13; y < H - 7; y++) d[idx(x, y, z)] = MAT.DEEP;
      if (Math.round(rc) % 24 < 3 && rc > 64) d[idx(x, H - 8, z)] = MAT.HULL2;
    }
    // ---- platforms: rings with railing, glowing under-edge, radial underside ribs, forked spurs
    for (let li = 0; li < levels.length; li++) {
      const ly = levels[li]; const rin = li % 2 ? 94 : 84;
      let on = r >= rin && r < RW;
      let node = false, prong = false;
      for (const a of spurA[li]) {
        const al = px * Math.cos(a) + pz * Math.sin(a), pe = Math.abs(px * Math.sin(a) - pz * Math.cos(a));
        if (al > 46 && al < rin + 2 && pe >= 3 && pe < 10) { on = true; prong = true; }
        if (al > 44 && al < 56 && pe < 12) { node = true; }
      }
      if (node) {
        for (let y = ly - 7; y <= ly + 3; y++) d[idx(x, y, z)] = y === ly + 3 ? MAT.TRIM : (y < ly - 4 ? MAT.DEEP : MAT.HULL3);
        if (rc < 47) for (let y = ly - 5; y <= ly; y++) d[idx(x, y, z)] = MAT.FLOW_R;
        continue;
      }
      if (!on) continue;
      for (let y = ly - 4; y <= ly; y++) d[idx(x, y, z)] = y === ly ? MAT.FLOOR : (y === ly - 4 ? MAT.DEEP : MAT.IPANEL);
      const edge = (!prong && r < rin + 2) || (prong && false);
      if (edge) { d[idx(x, ly + 1, z)] = MAT.TRIM; d[idx(x, ly + 2, z)] = MAT.HULL2; d[idx(x, ly - 5, z)] = MAT.GLOW_DIM; }
      if (prong) { d[idx(x, ly - 5, z)] = MAT.DEEP; if (Math.round(rc) % 6 === 0) d[idx(x, ly + 1, z)] = MAT.HULL2; }
      if (!prong && Math.abs(ph24 - 0.5) < 0.04 && r > rin + 2) for (let y = ly - 10; y < ly - 4; y++) d[idx(x, y, z)] = MAT.DEEP;
      if (!prong && r > rin + 6 && r < rin + 8) d[idx(x, ly, z)] = MAT.DEEP;
    }
    // ---- core: pedestal, glowing lenses behind glass, cage of bars and hoops, top cap
    if (rc < 66) {
      for (let k = 0; k < 7; k++) { const rr = 64 - k * 4.5; if (rc < rr) for (let y = 4 + k * 3; y < 7 + k * 3; y++) d[idx(x, y, z)] = k === 6 ? MAT.GLOW_DIM : (rc > rr - 1.2 ? MAT.HULL3 : (k % 2 ? MAT.DEEP : MAT.IPANEL)); }
      for (let k = 0; k < 6; k++) { const rr = 62 - k * 5; if (rc < rr) for (let y = H - 10 - k * 4; y < H - 7 - k * 4; y++) d[idx(x, y, z)] = rc > rr - 1.2 ? MAT.HULL3 : (k % 2 ? MAT.DEEP : MAT.IPANEL); }
      const ph16 = ((ang / TAU_) * 16 + 32) % 1;
      for (let y = 25; y < H - 30; y++) {
        const cr = coreR(y);
        if (rc < cr - 3) d[idx(x, y, z)] = (rc > cr - 6 && (y % 5 === 0 || ((ang / TAU_) * 32 + 64) % 1 < 0.12)) ? MAT.CORE_SHELL : MAT.CORE2;
        else if (rc < cr) d[idx(x, y, z)] = MAT.CORE_GLASS;
        else if (rc < cr + 3) {
          const bar = ph16 < 0.2, hoop = (y % 14) < 2;
          if (bar || hoop) d[idx(x, y, z)] = MAT.CORE_SHELL;
        }
      }
      // collars on the necks where the struts meet
      for (const yy of [111, 173]) if (rc < 28 && rc >= 12) for (let y = yy - 7; y <= yy + 7; y++) d[idx(x, y, z)] = Math.abs(y - yy) === 1 && rc > 26 ? MAT.GLOW : (rc > 25 ? MAT.HULL3 : MAT.HULL);
      // base collar ring of light
      if (rc > 33 && rc < 36) d[idx(x, 26, z)] = MAT.GLOW;
    }
  }
  // ---- heavy horizontal struts: wall -> neck collars, outward-flowing light on top
  for (const [yy, a0] of [[111, 0.0], [173, Math.PI / 4]]) {
    for (let k = 0; k < 4; k++) {
      const an = a0 + (k / 4) * TAU_; const dx = Math.cos(an), dz = Math.sin(an);
      const px = -dz, pz = dx; // perpendicular
      for (let r = 26; r < RW + 3; r += 0.5) {
        const w = r < 36 ? 8 : 6;
        for (let s = -w; s <= w; s += 0.5) {
          const x = Math.round(C + dx * r + px * s), z = Math.round(C + dz * r + pz * s); if (x < 0 || z < 0 || x >= N || z >= N) continue;
          const as = Math.abs(s);
          for (let y = yy - 7; y <= yy + 5; y++) {
            let m = MAT.IPANEL;
            if (y === yy + 5) m = as < 2 ? MAT.FLOW_R : MAT.HULL2;
            else if (y >= yy - 1 && y <= yy && as > w - 1) m = MAT.DEEP;
            else if (y === yy - 7) m = MAT.DEEP;
            if (Math.round(r) % 24 < 3) m = y === yy + 5 && as < 2 ? MAT.FLOW_R : MAT.HULL3;
            d[idx(x, y, z)] = m;
          }
          if (as > w - 1.5) for (let y = yy - 9; y < yy - 7; y++) d[idx(x, y, z)] = MAT.HULL2;
        }
      }
      // wall anchor block
      const xw = C + dx * (RW - 6), zw = C + dz * (RW - 6);
      g.box(xw - 10, yy - 16, zw - 10, xw + 10, yy + 9, zw + 10, MAT.HULL2);
      g.box(xw - 11, yy - 2, zw - 11, xw + 11, yy, zw + 11, MAT.DEEP);
      g.box(xw - 6, yy - 18, zw - 6, xw + 6, yy - 16, zw + 6, MAT.GLOW_DIM);
    }
  }
  // ---- vertical conduits on the walls carrying light up
  for (let k = 0; k < 8; k++) {
    const an = (k / 8) * TAU_ + 0.2; const x = C + Math.cos(an) * (RW - 3), z = C + Math.sin(an) * (RW - 3);
    g.box(x - 3, 5, z - 3, x + 3, H - 8, z + 3, MAT.DEEP);
    g.box(x - 1, 5, z - 1, x + 1, H - 8, z + 1, MAT.FLOW_Y);
    for (let y = 20; y < H - 20; y += 22) g.box(x - 4, y, z - 4, x + 4, y + 3, z + 4, MAT.HULL2);
  }
  // ---- consoles / machinery blocks on the platforms
  for (let li = 0; li < levels.length; li++) {
    const ly = levels[li];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU_ + li * 0.3; const rr = 104 + rnd() * 12;
      const x = C + Math.cos(a) * rr, z = C + Math.sin(a) * rr; const h = 4 + Math.floor(rnd() * 7);
      g.box(x - 3, ly + 1, z - 3, x + 3, ly + h, z + 3, rnd() > 0.5 ? MAT.GUN : MAT.HULL2);
      g.box(x - 2, ly + h + 1, z - 2, x + 2, ly + h + 1, z + 2, k % 3 ? MAT.SCREEN : MAT.SCREEN2);
    }
  }
  // ---- suspended pods hanging from the ceiling
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU_ + 0.5; const x = C + Math.cos(a) * 96, z = C + Math.sin(a) * 96;
    g.box(x - 1, 232, z - 1, x + 1, H - 8, z + 1, MAT.DEEP);
    g.box(x - 7, 224, z - 7, x + 7, 232, z + 7, MAT.HULL2);
    g.box(x - 5, 222, z - 5, x + 5, 223, z + 5, MAT.LAMP_DIM);
    g.box(x - 8, 228, z - 8, x + 8, 229, z + 8, MAT.TRIM);
  }
  // ---- lift shaft: a sector cut through every platform near the wall (camera rises through it)
  const SA = 3.6, SW = 0.15;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const px = x - C + 0.5, pz = z - C + 0.5; const rc = Math.hypot(px, pz); if (rc < 86 || rc > 119) continue;
    let da = Math.atan2(pz, px) - SA; da = Math.atan2(Math.sin(da), Math.cos(da)); const ad = Math.abs(da);
    if (ad < SW) { for (let y = 6; y < H - 14; y++) d[idx(x, y, z)] = 0; }
    else if (ad < SW + 0.025) for (const ly of levels) { d[idx(x, ly + 1, z)] = MAT.TRIM; d[idx(x, ly + 2, z)] = MAT.HULL3; d[idx(x, ly - 5, z)] = MAT.GLOW_DIM; }
  }
  // lift rails on the wall behind the shaft
  for (const s of [-1, 1]) { const a = SA + s * 0.09; const x = C + Math.cos(a) * 120, z = C + Math.sin(a) * 120; g.box(x - 2, 5, z - 2, x + 2, H - 8, z + 2, MAT.GUN); for (let y = 10; y < H - 10; y += 16) g.box(x - 2.5, y, z - 2.5, x + 2.5, y, z + 2.5, MAT.GLOW_DIM); }
  return { grid: g, origin: [C, 0, C], levels, H, RW, lensY, shaftA: SA };
}

// rotating rings around the core (separate meshes)
function buildCoreRing(rIn, rOut, th, segs, seed) {
  const N = Math.ceil(rOut * 2) + 4, C = N / 2; const g = new Grid(N, th + 4, N); const rnd = U.rng(seed);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const px = x - C + 0.5, pz = z - C + 0.5; const r = Math.hypot(px, pz); const a = Math.atan2(pz, px);
    if (r < rIn || r > rOut) continue;
    const s = ((a / (Math.PI * 2)) * segs + 64) % 1;
    if (s < 0.08) continue; // gaps between segments
    const lip = r > rOut - 2.5 || r < rIn + 1.5;
    for (let y = 2; y < th + 2; y++) {
      let m = lip ? MAT.HULL3 : MAT.CORE_SHELL;
      if (!lip && (y === 2 || y === th + 1)) m = MAT.HULL2;
      if (!lip && y === Math.floor(th / 2) + 2 && s > 0.2 && s < 0.9) m = MAT.GLOW;
      g.d[g.idx(x, y, z)] = m;
    }
    if (s > 0.42 && s < 0.58 && r > rOut - 4) { g.d[g.idx(x, 0, z)] = MAT.HULL2; g.d[g.idx(x, 1, z)] = MAT.HULL2; g.d[g.idx(x, th + 2, z)] = MAT.HULL2; g.d[g.idx(x, th + 3, z)] = MAT.TRIM; }
  }
  return { grid: g, origin: [C, (th + 4) / 2, C] };
}

// ENERGY LOADING GALLERY ~384 long x ~112 wide x ~74 high.  Entrance z=0, glowing aperture at the far end.
// Tall loader units with forked front blades framing stacked glowing cells, receding
// stepped portal frames, a sunken trench where light blocks advance in batches,
// catwalks above the loaders, suspended conductors and a stepped bright aperture.
function buildCorridor() {
  const NX = 124, NY = 86, NZ = 384, CX = NX / 2;
  const g = new Grid(NX, NY, NZ);
  const rnd = U.rng(777);
  const W0 = 5, W1 = NX - 6, F = 4, CEIL = 78, EZ = NZ - 34;
  const bx = (x0, y0, z0, x1, y1, z1, m) => g.box(x0, y0, z0, x1, y1, z1, m);
  // shell
  bx(0, 0, 0, NX - 1, F, NZ - 1, MAT.FLOOR);
  bx(0, CEIL, 0, NX - 1, NY - 1, NZ - 1, MAT.IWALL);
  bx(0, 0, 0, W0, NY - 1, NZ - 1, MAT.IWALL); bx(W1, 0, 0, NX - 1, NY - 1, NZ - 1, MAT.IWALL);
  bx(0, 0, 0, NX - 1, NY - 1, 2, MAT.IWALL);
  // wall ribs and ceiling coffers
  for (let z = 4; z < EZ; z += 8) { bx(W0 + 1, F, z, W0 + 2, CEIL, z + 1, MAT.HULL2); bx(W1 - 2, F, z, W1 - 1, CEIL, z + 1, MAT.HULL2); }
  for (let z = 6; z < EZ; z += 16) bx(W0, CEIL - 3, z, W1, CEIL - 1, z + 2, MAT.DEEP);
  for (let x = W0 + 8; x < W1; x += 18) bx(x, CEIL - 2, 3, x + 1, CEIL - 1, EZ, MAT.DEEP2);
  // central trench with two light-block grooves and chase lines on its lips
  const T0 = CX - 17, T1 = CX + 16;
  bx(T0, 1, 3, T1, F, EZ, 0); bx(T0, 0, 3, T1, 0, EZ, MAT.DEEP2);
  const tracks = [CX - 9, CX + 8];
  for (const tx of tracks) { bx(tx - 3, 1, 3, tx + 3, 1, EZ, MAT.DEEP); bx(tx - 4, 1, 3, tx - 4, 2, EZ, MAT.GUN); bx(tx + 4, 1, 3, tx + 4, 2, EZ, MAT.GUN); }
  bx(T0 - 1, 1, 3, T0 - 1, F + 1, EZ, MAT.HULL2); bx(T1 + 1, 1, 3, T1 + 1, F + 1, EZ, MAT.HULL2);
  bx(T0 - 1, F + 1, 3, T0 - 1, F + 1, EZ, MAT.CHASE); bx(T1 + 1, F + 1, 3, T1 + 1, F + 1, EZ, MAT.CHASE);
  for (let z = 8; z < EZ; z += 12) { bx(T0, 1, z, T0 + 2, 3, z + 3, MAT.HULL2); bx(T1 - 2, 1, z, T1, 3, z + 3, MAT.HULL2); }
  for (let z = 6; z < EZ; z += 6) { bx(T0 - 4, F, z, T0 - 2, F, z + 2, MAT.WARN); bx(T1 + 2, F, z, T1 + 4, F, z + 2, MAT.WARN); }
  // ceiling grooves for the upper light blocks
  for (const tx of [CX - 3, CX + 2]) { bx(tx - 2, CEIL, 3, tx + 2, CEIL + 2, EZ, 0); bx(tx - 2, CEIL + 3, 3, tx + 2, CEIL + 3, EZ, MAT.DEEP2); }
  // loader units on both sides
  const units = [];
  const LT = 56; // loader top
  for (let z = 16; z < EZ - 30; z += 44) {
    for (const s of [-1, 1]) {
      const xa = s < 0 ? W0 + 3 : CX + 22, xb = s < 0 ? CX - 23 : W1 - 3; const front = s < 0 ? xb : xa;
      const fx = (d) => front + s * d; // d voxels back from the front face (toward the wall)
      bx(xa, F + 1, z, xb, F + 5, z + 28, MAT.GUN);                          // plinth
      bx(xa, F + 1, z - 1, xb, F + 2, z + 29, MAT.DEEP);
      bx(xa, F + 6, z, xb, LT, z + 4, MAT.HULL2); bx(xa, F + 6, z + 24, xb, LT, z + 28, MAT.HULL2); // end columns
      bx(xa, LT, z - 1, xb, LT + 5, z + 29, MAT.HULL);                        // cap
      bx(xa, LT + 5, z + 1, xb, LT + 6, z + 27, MAT.HULL3);
      bx(s < 0 ? xa : fx(6), F + 6, z + 5, s < 0 ? fx(6) : xb, LT - 1, z + 23, MAT.DEEP);    // deep interlayer
      for (let k = 0; k < 4; k++) {                                          // stacked glowing cells
        const y = F + 9 + k * 11;
        bx(Math.min(fx(1), fx(14)), y, z + 7, Math.max(fx(1), fx(14)), y + 8, z + 21, MAT.GUN);
        bx(Math.min(fx(1), fx(12)), y + 1, z + 9, Math.max(fx(1), fx(12)), y + 7, z + 19, MAT.ENERGY);
        for (let yy = y + 2; yy < y + 7; yy += 2) bx(fx(1), yy, z + 9, fx(1), yy, z + 19, MAT.GUN);   // slats across the cell face
        bx(fx(1), y + 1, z + 13, fx(1), y + 7, z + 15, MAT.GUN);
        bx(fx(0), y + 4, z + 10, fx(0), y + 4, z + 18, MAT.CORE);
        bx(Math.min(fx(1), fx(14)), y + 9, z + 6, Math.max(fx(1), fx(14)), y + 9, z + 22, MAT.HULL2);
      }
      // forked front blades framing the cell column
      for (const zz of [z + 2, z + 22]) { bx(Math.min(fx(-3), fx(2)), F + 6, zz, Math.max(fx(-3), fx(2)), LT + 3, zz + 3, MAT.HULL); bx(Math.min(fx(-3), fx(-3)), F + 10, zz + 1, Math.max(fx(-3), fx(-3)), LT - 4, zz + 2, MAT.GLOW_DIM); }
      // conduit from the cells up to the catwalk / ceiling
      bx(Math.min(fx(4), fx(6)), LT + 6, z + 12, Math.max(fx(4), fx(6)), CEIL - 1, z + 16, MAT.DEEP);
      bx(fx(5), LT + 6, z + 13, fx(5), CEIL - 1, z + 15, MAT.FLOW_Y);
      units.push({ z: z + 14, s, x: front - CX + s * 2 });
    }
  }
  // catwalks above the loaders (upper level), railings and chase light
  for (const s of [-1, 1]) {
    const xa = s < 0 ? W0 + 1 : CX + 24, xb = s < 0 ? CX - 25 : W1 - 1; const edge = s < 0 ? xb : xa;
    bx(xa, 64, 4, xb, 65, EZ - 2, MAT.FLOOR); bx(xa, 63, 4, xb, 63, EZ - 2, MAT.DEEP);
    bx(edge, 66, 4, edge, 68, EZ - 2, MAT.TRIM); bx(edge, 63, 4, edge, 63, EZ - 2, MAT.CHASE);
    for (let z = 8; z < EZ; z += 10) bx(edge, 66, z, edge, 70, z, MAT.HULL2);
    for (let z = 12; z < EZ; z += 22) bx(edge - s * 1, 62, z, edge - s * 1, 62, z + 3, MAT.LAMP);
  }
  // portal frames: three receding stepped layers spanning walls + ceiling, threshold on the floor
  for (let z = 8; z < EZ - 10; z += 64) {
    for (let k = 0; k < 3; k++) {
      const ins = k * 4, zz = z + k * 4, m = k === 1 ? MAT.DEEP : k ? MAT.HULL2 : MAT.HULL;
      bx(W0, F, zz, W0 + 14 + ins, CEIL, zz + 3, m);
      bx(W1 - 14 - ins, F, zz, W1, CEIL, zz + 3, m);
      bx(W0, CEIL - 12 - ins, zz, W1, CEIL, zz + 3, m);
      bx(W0, F + 1, zz, T0 - 2, F + 1 + (k === 0 ? 2 : 1), zz + 3, m); bx(T1 + 2, F + 1, zz, W1, F + 1 + (k === 0 ? 2 : 1), zz + 3, m);
    }
    bx(W0 + 20, CEIL - 21, z + 9, W1 - 20, CEIL - 21, z + 10, MAT.GLOW);
    bx(W0 + 22, F + 6, z + 9, W0 + 22, CEIL - 22, z + 10, MAT.GLOW_DIM); bx(W1 - 22, F + 6, z + 9, W1 - 22, CEIL - 22, z + 10, MAT.GLOW_DIM);
    for (const xx of [W0 + 14, W1 - 18]) bx(xx, CEIL - 28, z + 1, xx + 4, CEIL - 12, z + 11, MAT.HULL3);
  }
  // suspended conductors along the centre line
  for (let z = 40; z < EZ - 20; z += 32) {
    bx(CX - 1, CEIL - 14, z, CX, CEIL - 1, z + 1, MAT.DEEP);
    bx(CX - 7, CEIL - 24, z - 5, CX + 6, CEIL - 15, z + 6, MAT.HULL2);
    bx(CX - 8, CEIL - 20, z - 6, CX + 7, CEIL - 19, z + 7, MAT.TRIM);
    bx(CX - 5, CEIL - 26, z - 3, CX + 4, CEIL - 23, z + 4, MAT.GLASS);
    bx(CX - 3, CEIL - 27, z - 1, CX + 2, CEIL - 25, z + 2, MAT.ENERGY);
    bx(CX - 1, CEIL - 29, z, CX, CEIL - 27, z + 1, MAT.CORE);
  }
  // end aperture: wider glowing cavity with stepped rims
  bx(W0, F, EZ, W1, CEIL, NZ - 1, MAT.HULL2);
  for (let k = 0; k < 6; k++) {
    const r = 40 - k * 3, z0 = EZ + k * 4;
    if (k > 0) g.cyl('z', CX - 0.5, 41, r + 2, z0, z0, k % 2 ? MAT.TRIM : MAT.HULL3);   // stepped rim face
    g.cyl('z', CX - 0.5, 41, r, z0, z0 + 3, 0);
  }
  g.cyl('z', CX - 0.5, 41, 25, EZ + 24, NZ - 6, 0);
  g.cyl('z', CX - 0.5, 41, 25, NZ - 6, NZ - 4, MAT.CORE);
  for (let z = EZ + 26; z < NZ - 8; z += 3) { g.cyl('z', CX - 0.5, 41, 27, z, z, MAT.GLOW); g.cyl('z', CX - 0.5, 41, 25, z, z, 0); }
  for (let a = 0; a < 6; a++) { const an = (a / 6) * Math.PI * 2 + Math.PI / 6; bx(CX + Math.cos(an) * 36 - 3, 41 + Math.sin(an) * 36 - 3, EZ - 5, CX + Math.cos(an) * 36 + 3, 41 + Math.sin(an) * 36 + 3, EZ, MAT.HULL); }
  bx(T0, 1, EZ, T1, F, EZ + 8, 0);
  return { grid: g, origin: [CX, 0, 0], units, tracks, NZ, CEIL, F, endZ: NZ - 5, EZ };
}

// clamp jaw (closes and opens across the trench); forked teeth with glowing inner edges
function buildClamp() {
  const g = new Grid(18, 20, 22);
  g.box(0, 0, 0, 9, 19, 21, MAT.HULL2);
  g.box(0, 0, 0, 3, 19, 21, MAT.GUN);
  g.box(10, 2, 1, 17, 8, 7, MAT.HULL); g.box(10, 2, 14, 17, 8, 20, MAT.HULL);   // lower teeth
  g.box(10, 12, 1, 17, 18, 7, MAT.HULL); g.box(10, 12, 14, 17, 18, 20, MAT.HULL); // upper teeth
  g.box(17, 3, 2, 17, 7, 6, MAT.GLOW); g.box(17, 3, 15, 17, 7, 19, MAT.GLOW);
  g.box(17, 13, 2, 17, 17, 6, MAT.GLOW); g.box(17, 13, 15, 17, 17, 19, MAT.GLOW);
  g.box(8, 9, 8, 12, 11, 13, MAT.DEEP); g.box(4, 19, 4, 8, 19, 17, MAT.HULL3);
  return { grid: g, origin: [0, 0, 11] };
}
