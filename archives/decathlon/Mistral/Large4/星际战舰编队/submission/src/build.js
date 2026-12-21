// build.js — all voxel models on one shared 1-unit grid.
// Instance layout (12 floats): ox oy oz | r g b | emissive | flashPos.xyz | flashT | flashAmp
import { h1, h3, vnoise3, fbm3 } from './util.js';

// global detail knob (fill fractions scale with this)
export const DETAIL = 0.85;

export const PAL = {
  hullTop:  [0.56, 0.62, 0.71],
  hullSide: [0.58, 0.64, 0.74],
  hullBot:  [0.30, 0.34, 0.42],
  dark:     [0.12, 0.15, 0.20],
  mid:      [0.38, 0.43, 0.51],
  cyan:     [0.30, 0.85, 1.00],
  warm:     [1.00, 0.72, 0.35],
  rock:     [0.52, 0.47, 0.41],
  rockHi:   [0.64, 0.58, 0.50],
  rockDark: [0.37, 0.33, 0.29],
  intFloor: [0.27, 0.30, 0.37],
  intWall:  [0.37, 0.41, 0.49],
  intDark:  [0.09, 0.11, 0.15],
  intTrim:  [0.44, 0.49, 0.57],
};

export class Vox {
  constructor() { this.map = new Map(); }
  static key(x, y, z) { return (x + 4000) * 1e8 + (y + 4000) * 1e4 + (z + 4000); }
  set(x, y, z, c, e = 0, fl = null) {
    this.map.set(Vox.key(x, y, z), [x + 0.5, y + 0.5, z + 0.5, c[0], c[1], c[2], e,
      fl ? fl[0] : 0, fl ? fl[1] : 0, fl ? fl[2] : 0, fl ? fl[3] : -10, fl ? fl[4] : 0]);
  }
  del(x0, y0, z0, x1, y1, z1) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++)
      this.map.delete(Vox.key(x, y, z));
  }
  box(x0, y0, z0, x1, y1, z1, c, e = 0, fill = 1) {
    fill *= 1; // fill already includes DETAIL at call sites
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      if (fill < 1 && h3(x * 3 + 11, y * 5 + 7, z * 7 + 3) > fill) continue;
      this.set(x, y, z, c, e);
    }
  }
  // hollow box shell; per>1 leaves a 1-voxel panel seam every `per` voxels on each face
  shell(x0, y0, z0, x1, y1, z1, c, e = 0, per = 0, edgeC = null, fill = 1) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const onX = x === x0 || x === x1, onY = y === y0 || y === y1, onZ = z === z0 || z === z1;
      if (!(onX || onY || onZ)) continue;
      if (fill < 1 && h3(x * 3 + 5, y * 5 + 1, z * 7 + 11) > fill) continue;
      if (per > 1) {
        if (onY && !onX && !onZ) { if (x % per === per - 1 || z % per === per - 1) continue; }
        else if (onZ && !onX && !onY) { if (x % per === per - 1 || y % per === per - 1) continue; }
        else if (onX && !onY && !onZ) { if (y % per === per - 1 || z % per === per - 1) continue; }
      }
      const edge = (onX + onY + onZ) >= 2;
      this.set(x, y, z, edge && edgeC ? edgeC : c, e);
    }
  }
  // cylinder shell along Y; sparse>1 keeps every n-th voxel (deterministic)
  cyl(cx, cz, r, y0, y1, c, e = 0, yStep = 1, fill = 1, sparse = 1) {
    const R = Math.ceil(r);
    for (let y = y0; y <= y1; y += yStep)
      for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
        const d = Math.hypot(x, z);
        if (d > r || d < r - 1.6) continue;
        if (sparse > 1 && ((x * 31 + z * 17 + y * 7) % sparse) !== 0) continue;
        if (fill < 1 && h3(x + cx, y, z + cz) > fill) continue;
        this.set(cx + x, y, cz + z, c, e);
      }
  }
  disc(cx, cz, r, y, c, e = 0, r0 = 0, fill = 1) {
    const R = Math.ceil(r);
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
      const d = Math.hypot(x, z);
      if (d > r || d < r0) continue;
      if (fill < 1 && h3(x + cx, 3, z + cz) > fill) continue;
      this.set(cx + x, y, cz + z, c, e);
    }
  }
  merge(other, dx, dy, dz) {
    for (const v of other.map.values()) {
      const x = Math.round(v[0] - 0.5 + dx), y = Math.round(v[1] - 0.5 + dy), z = Math.round(v[2] - 0.5 + dz);
      this.map.set(Vox.key(x, y, z), [x + 0.5, y + 0.5, z + 0.5, v[3], v[4], v[5], v[6], v[7] + dx, v[8] + dy, v[9] + dz, v[10], v[11]]);
    }
  }
  count() { return this.map.size; }
  toArray() {
    const a = new Float32Array(this.map.size * 12);
    let i = 0;
    for (const v of this.map.values()) for (let k = 0; k < 12; k++) a[i++] = v[k];
    return a;
  }
}

function profFn(points) {
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, p0] = points[i], [x1, p1] = points[i + 1];
      if (x <= x1) {
        const t = (x - x0) / (x1 - x0);
        return { w: p0.w + (p1.w - p0.w) * t, h: p0.h + (p1.h - p0.h) * t };
      }
    }
    return points[points.length - 1][1];
  };
}

// ship hull shell along +X. fill = kept fraction of surface voxels (panel seams read as deep slots)
function hullShell(v, x0, x1, prof, _fill, panelPer, opts = {}) {
  for (let x = x0; x <= x1; x++) {
    const { w, h } = prof(x);
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    for (let z = -W; z <= W; z++) for (let y = -H; y <= H; y++) {
      const onY = y === -H || y === H, onZ = z === -W || z === W;
      if (!onY && !onZ && x !== x0 && x !== x1) continue;
      let seam = false;
      if (panelPer > 1) {
        if (onY && z !== -W && z !== W) seam = x % panelPer === panelPer - 1 || z % panelPer === panelPer - 1;
        else if (onZ && y !== -H && y !== H) seam = x % panelPer === panelPer - 1 || y % panelPer === panelPer - 1;
      }
      if (seam) { v.set(x, y, z, PAL.dark); continue; }
      let c;
      if (y === H) c = PAL.hullTop; else if (y === -H) c = PAL.hullBot; else c = PAL.hullSide;
      if (Math.abs(z) === W && Math.abs(y) === H) c = PAL.mid;
      if (opts.bowSplit && x > opts.bowSplit) {
        const keep = Math.abs(z) > W * 0.5 || (Math.abs(z) < W * 0.34 && Math.abs(y) < H * 0.34);
        if (!keep) continue;
      }
      v.set(x, y, z, c);
    }
  }
}

function addEngines(v, xStern, nozzles, rOut, rIn) {
  for (let x = xStern; x > xStern - 20; x--) {
    const t = (xStern - x) / 20;
    const W = Math.round(24 * (1 - t * 0.4)), H = Math.round(18 * (1 - t * 0.4));
    for (let z = -W; z <= W; z++) for (let y = -H; y <= H; y++)
      if (Math.abs(z) === W || Math.abs(y) === H) v.set(x, y, z, PAL.mid);
  }
  for (const [ny, nz] of nozzles) {
    const cx = xStern - 20, cy = ny, cz = nz;
    for (let x = cx; x >= cx - 3; x--)
      for (let a = 0; a < 20; a++) {
        const th = a / 20 * Math.PI * 2;
        v.set(x, Math.round(cy + Math.cos(th) * rOut), Math.round(cz + Math.sin(th) * rOut), PAL.dark);
      }
    for (let x = cx - 4; x >= cx - 6; x--)
      for (let a = 0; a < 20; a++) {
        const th = a / 20 * Math.PI * 2;
        v.set(x, Math.round(cy + Math.cos(th) * rIn), Math.round(cz + Math.sin(th) * rIn), PAL.warm, 3.2);
      }
  }
}

function addTurret(v, x, y, z, dir, big = false) {
  const b = big ? 7 : 5;
  v.box(x - b, y - b + 2, z - b, x + b, y + b + 2, z + b, PAL.mid);
  v.box(x - b + 2, y - b + 4, z - b + 2, x + b - 2, y + b, z + b - 2, PAL.dark);
  const L = big ? 22 : 14;
  if (dir === 'up') { v.box(x - 2, y + b, z - 2, x + 2, y + b + L, z + 2, PAL.hullSide); v.set(x, y + b + L, z, PAL.cyan, 2.6); }
  else if (dir === 'dn') { v.box(x - 2, y - b - L, z - 2, x + 2, y - b, z + 2, PAL.hullSide); v.set(x, y - b - L, z, PAL.cyan, 2.6); }
  else if (dir === 'zp') { v.box(x - 2, y - 2, z + b, x + 2, y + 2, z + b + L, PAL.hullSide); v.set(x, y, z + b + L, PAL.cyan, 2.6); }
  else { v.box(x - 2, y - 2, z - b - L, x + 2, y + 2, z - b, PAL.hullSide); v.set(x, y, z - b - L, PAL.cyan, 2.6); }
}

// ============ FLAGSHIP (local frame: bow +X, x in [-500,500], ~1000 long) ============
export const FLAG_PROFILE = profFn([
  [-500, { w: 22, h: 16 }], [-440, { w: 31, h: 23 }], [-340, { w: 41, h: 31 }],
  [-150, { w: 47, h: 37 }], [50, { w: 50, h: 40 }], [250, { w: 46, h: 38 }],
  [380, { w: 60, h: 51 }], [450, { w: 55, h: 64 }], [490, { w: 20, h: 27 }], [500, { w: 6, h: 9 }],
]);

export function buildFlagship() {
  const v = new Vox();
  const prof = FLAG_PROFILE;
  const F = DETAIL;
  hullShell(v, -500, 500, prof, 8, 8, { bowSplit: 452 });
  // dark band rings (panel seams)
  for (const bx of [-440, -340, -150, 50, 250, 380, 450]) {
    const { w, h } = prof(bx);
    const W = Math.round(w) - 2, H = Math.round(h) - 2;
    for (let z = -W; z <= W; z++) for (let y = -H; y <= H; y++)
      if (Math.abs(z) === W || Math.abs(y) === H) v.set(bx, y, z, PAL.dark);
  }
  // dorsal spine blocks (shells)
  v.box(-100, 56, -10, 200, 64, 10, PAL.mid, 0, 0.45);
  v.box(-40, 64, -6, 140, 71, 6, PAL.hullTop, 0, 0.45);
  v.box(300, 70, -14, 420, 78, 14, PAL.mid, 0, 0.45);
  for (let x = -100; x <= 210; x += 8) v.set(x, 67, 0, PAL.cyan, 1.4);
  // ---- main beam gun (bow) ----
  v.shell(396, -18, -18, 468, 18, 18, PAL.mid);
  v.shell(404, -12, -12, 460, 12, 12, PAL.dark);
  v.shell(468, -9, -9, 616, 9, 9, PAL.hullSide);
  v.box(468, -6, -6, 616, 6, 6, PAL.dark, 0, 0.4);
  for (let x = 476; x <= 608; x += 8) { v.set(x, 9, 0, PAL.cyan, 1.6); v.set(x, -9, 0, PAL.cyan, 1.2); }
  v.box(616, -12, -12, 628, 12, 12, PAL.dark);
  v.box(622, -6, -6, 628, 6, 6, PAL.warm, 3.4);
  // ---- engines ----
  addEngines(v, -500, [[14, 14], [14, -14], [-14, 14], [-14, -14]], 11, 6.5);
  // ---- pulse turrets ----
  const turrets = [];
  const tdef = [[-260, 'up'], [20, 'up'], [280, 'up'], [-120, 'zp'], [180, 'zn'], [-380, 'up']];
  for (const [tx, dir] of tdef) {
    const { w, h } = prof(tx);
    let ty, tz;
    if (dir === 'up') { ty = Math.round(h) - 4; tz = 0; }
    else if (dir === 'zp') { ty = 0; tz = Math.round(w) - 4; }
    else { ty = 0; tz = -Math.round(w) + 4; }
    addTurret(v, tx, ty, tz, dir, true);
    const muzzle = [tx, ty + (dir === 'up' ? 36 : 0), tz + (dir === 'zp' ? 36 : dir === 'zn' ? -36 : 0)];
    turrets.push({ pos: [tx, ty, tz], dir, muzzle });
  }

  // ================= HANGAR (port side) =================
  v.del(-462, -38, -95, -188, 18, -40);
  v.box(-470, -42, -80, -180, -42, -26, PAL.intFloor, 0, 1);
  v.box(-470, 22, -80, -180, 22, -26, PAL.intWall, 0, 1);
  v.box(-470, -42, -26, -180, 22, -26, PAL.intWall, 0, 1);
  v.box(-470, -42, -80, -470, 22, -26, PAL.intWall, 0, 1);
  v.box(-180, -42, -80, -180, 22, -26, PAL.intWall, 0, 1);
  v.del(-470, -30, -62, -470, 8, -44); // far door
  v.box(-470, -32, -64, -470, 10, -66, PAL.intTrim); v.box(-470, -32, -42, -470, 10, -44, PAL.intTrim);
  v.box(-470, 10, -66, -470, 12, -42, PAL.intTrim); v.box(-470, -34, -66, -470, -32, -42, PAL.intTrim);
  for (let x = -472; x <= -178; x += 6) { v.set(x, -34, -70, PAL.intTrim); v.set(x, 12, -70, PAL.intTrim); }
  for (let y = -34; y <= 12; y += 6) { v.set(-472, y, -70, PAL.intTrim); v.set(-178, y, -70, PAL.intTrim); }
  for (const tx of [-420, -320, -230]) {
    v.box(tx, 14, -80, tx + 4, 22, -26, PAL.intTrim, 0, 0.9);
  }
  for (let x = -462; x <= -188; x += 12) for (let z = -76; z <= -30; z += 11) v.set(x, 22, z, PAL.cyan, 1.7);
  for (let x = -460; x <= -190; x += 10) { v.set(x, -41, -53, PAL.cyan, 1.2); v.set(x, -41, -66, PAL.warm, 0.9); v.set(x, -41, -40, PAL.warm, 0.9); }
  for (let x = -450; x <= -210; x += 60) {
    v.box(x, -38, -78, x + 26, -14, -74, PAL.intDark, 0, 0.8);
    v.box(x, -38, -36, x + 26, -14, -32, PAL.intDark, 0, 0.8);
  }
  for (const [px, pz] of [[-436, -70], [-340, -70], [-244, -70], [-436, -34]]) {
    v.merge(buildCraft(), px, -30, pz);
  }

  // ================= BRIDGE (x 320..450, y 30..90, z -65..65) =================
  v.box(320, 30, -62, 450, 30, 62, PAL.intFloor, 0, 1);
  v.box(320, 86, -62, 450, 86, 62, PAL.intWall, 0, 1);
  v.box(320, 30, -62, 450, 86, -62, PAL.intWall, 0, 1);
  v.box(320, 30, 62, 450, 86, 62, PAL.intWall, 0, 1);
  v.box(320, 30, -62, 320, 86, 62, PAL.intWall, 0, 1);
  v.box(450, 30, -62, 450, 86, 62, PAL.intWall, 0, 1);
  v.del(450, 36, -42, 450, 80, 42);   // window opening
  v.del(451, 28, -60, 505, 88, 60);   // hollow the bow ahead of the window
  for (let z = -46; z <= 46; z += 4) { v.set(450, 32, z, PAL.intTrim); v.set(450, 84, z, PAL.intTrim); }
  for (let y = 32; y <= 84; y += 4) { v.set(450, y, -46, PAL.intTrim); v.set(450, y, 46, PAL.intTrim); }
  for (const mz of [-22, 0, 22]) for (let y = 36; y <= 80; y += 2) v.set(450, y, mz, PAL.intDark);
  // center platform
  v.box(372, 30, -12, 398, 38, 12, PAL.intTrim, 0, 0.95);
  v.box(378, 38, -7, 392, 45, 7, PAL.intWall, 0, 1);
  v.box(382, 45, -4, 388, 50, 4, PAL.intTrim);
  // consoles
  for (let x = 332; x <= 436; x += 26) {
    for (const s of [-1, 1]) {
      v.box(x, 30, s * 30, x + 8, 37, s * 50, PAL.intWall, 0, 1);
      v.box(x + 1, 37, s * 31, x + 7, 38, s * 44, PAL.cyan, 1.5);
    }
  }
  // upper side platforms + hanging displays
  for (let x = 328; x <= 442; x += 16) {
    for (const s of [-1, 1]) {
      v.box(x, 68, s * 54, x + 6, 72, s * 62, PAL.intWall, 0, 1);
      v.box(x, 76, s * 56, x + 5, 84, s * 60, PAL.cyan, 0.9);
    }
  }
  for (const bx of [345, 395, 440]) v.box(bx, 82, -62, bx + 4, 86, 62, PAL.intDark);
  for (let x = 326; x <= 444; x += 12) { v.set(x, 30, 0, PAL.cyan, 0.8); v.set(x, 30, -20, PAL.warm, 0.7); v.set(x, 30, 20, PAL.warm, 0.7); }

  // ================= CORE ATRIUM (center 50,0; floor y=-250, ~250 wide/tall) =================
  v.del(-62, -75, -76, 162, -30, 76);
  const AC = [50, 0];
  v.disc(AC[0], AC[1], 125, -250, PAL.intFloor, 0, 90, 1);
  v.cyl(AC[0], AC[1], 128, -250, -16, PAL.intWall, 0, 5, 1, 5);
  for (let k = 0; k < 8; k++) {
    const th = k / 8 * Math.PI * 2;
    const px = Math.round(AC[0] + Math.cos(th) * 118), pz = Math.round(AC[1] + Math.sin(th) * 118);
    v.box(px, -250, pz, px + 1, -20, pz + 1, PAL.intTrim, 0, 1);
  }
  for (const ry of [-210, -160, -110, -60]) {
    for (let a = 0; a < 360; a += 4) {
      const th = a * Math.PI / 180;
      for (let r = 80; r <= 100; r += 8) {
        v.set(Math.round(AC[0] + Math.cos(th) * r), ry, Math.round(AC[1] + Math.sin(th) * r), PAL.intWall);
        v.set(Math.round(AC[0] + Math.cos(th) * r), ry + 3, Math.round(AC[1] + Math.sin(th) * r), PAL.intDark);
      }
    }
    for (let a = 0; a < 360; a += 30) {
      const th = a * Math.PI / 180;
      v.set(Math.round(AC[0] + Math.cos(th) * 100), ry, Math.round(AC[1] + Math.sin(th) * 100), PAL.cyan, 0.9);
    }
  }
  v.cyl(AC[0], AC[1], 26, -200, -20, PAL.intTrim, 0, 3, 1, 3);
  for (let y = -196; y <= -24; y += 4) v.cyl(AC[0], AC[1], 15, y, y, PAL.warm, 0.9, 1, 1, 2);
  for (let y = -200; y <= -20; y += 8) v.cyl(AC[0], AC[1], 26, y, y, PAL.cyan, 1.0, 1, 0.9, 2);
  for (let k = 0; k < 4; k++) {
    const th = k / 4 * Math.PI * 2 + 0.4;
    const x1 = AC[0] + Math.cos(th) * 24, z1 = AC[1] + Math.sin(th) * 24;
    const x2 = AC[0] + Math.cos(th) * 118, z2 = AC[1] + Math.sin(th) * 118;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const y = -110 + Math.sin(t * Math.PI) * 60;
      v.set(Math.round(x1 + (x2 - x1) * t), Math.round(y), Math.round(z1 + (z2 - z1) * t), PAL.cyan, 1.8);
    }
  }

  // ================= ENERGY CORRIDOR (x -460..-140, z -40..40, y -130..-70) =================
  v.del(-452, -75, -38, -148, -30, 38);
  v.box(-460, -130, -40, -140, -130, 40, PAL.intFloor, 0, 1);
  v.box(-460, -60, -40, -140, -60, 40, PAL.intWall, 0, 1);
  v.box(-460, -130, -40, -140, -55, -40, PAL.intWall, 0, 1, 1);
  v.box(-460, -130, 40, -140, -55, 40, PAL.intWall, 0, 1, 1);
  v.box(-140, -130, -40, -140, -40, 40, PAL.intWall, 0, 1, 1);
  v.del(-460, -118, -18, -460, -82, 18);
  v.box(-460, -120, -20, -460, -80, 20, PAL.warm, 1.8);
  for (let z = -24; z <= 24; z += 6) v.set(-460, -124, z, PAL.intTrim);
  for (let y = -124; y <= -76; y += 6) { v.set(-460, y, -24, PAL.intTrim); v.set(-460, y, 24, PAL.intTrim); }
  for (let x = -448; x <= -168; x += 80) {
    for (const s of [-1, 1]) {
      v.shell(x, -128, s * 28, x + 18, -92, s * 38, PAL.intTrim, 0, 0, null, 0.85);
      for (let yy = -122; yy <= -96; yy += 8) v.box(x + 4, yy, s * 30, x + 14, yy + 3, s * 36, PAL.cyan, 1.7);
    }
  }
  for (const fx of [-430, -340, -250, -160]) {
    v.box(fx, -130, -37, fx + 5, -44, -33, PAL.intTrim);
    v.box(fx, -130, 33, fx + 5, -44, 37, PAL.intTrim);
    v.box(fx, -48, -37, fx + 5, -44, 37, PAL.intTrim);
  }
  for (let x = -450; x <= -150; x += 10) v.set(x, -129, 0, PAL.cyan, 0.5);

  return { vox: v, turrets };
}

// dynamic interior pieces
export function buildHolo() {
  const v = new Vox();
  v.cyl(0, 0, 12, 0, 1, PAL.intTrim);
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2;
    v.set(Math.round(Math.cos(a) * 9), 2, Math.round(Math.sin(a) * 9), PAL.cyan, 1.0);
  }
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.3;
    const r = 4 + h1(i * 7) * 5;
    v.set(Math.round(Math.cos(a) * r), 2 + Math.round(h1(i * 13) * 4), Math.round(Math.sin(a) * r), PAL.warm, 1.3);
  }
  for (let y = 3; y <= 6; y++) v.cyl(0, 0, 3, y, y, PAL.cyan, 0.8, 1, 0.8);
  return v;
}
export function buildCoreRing(r, thick) {
  const v = new Vox();
  for (let a = 0; a < 360; a += 3) {
    const th = a * Math.PI / 180;
    for (let rr = r; rr < r + thick; rr += 2)
      for (const y of [0, 2]) {
        v.set(Math.round(Math.cos(th) * rr), y, Math.round(Math.sin(th) * rr), PAL.intTrim);
        if (a % 30 === 0) v.set(Math.round(Math.cos(th) * rr), y, Math.round(Math.sin(th) * rr), PAL.cyan, 2.0);
      }
  }
  return v;
}
export function buildCorridorBlock() {
  const v = new Vox();
  v.box(-2, -2, -2, 2, 2, 2, PAL.cyan, 2.6);
  v.box(-1, -1, -1, 1, 1, 1, PAL.warm, 3.2);
  return v;
}
export function buildCorridorArm() {
  const v = new Vox();
  v.box(-2, 0, -1, 14, 3, 1, PAL.intTrim);
  v.box(12, 0, -3, 16, 5, 3, PAL.dark);
  v.set(14, 2, 0, PAL.cyan, 2.0);
  return v;
}

// ============ GUARDIAN escort (~160 long, compact & thick) ============
export function buildGuardian() {
  const v = new Vox();
  const F = DETAIL;
  const prof = profFn([
    [-80, { w: 10, h: 8 }], [-55, { w: 19, h: 14 }], [-15, { w: 24, h: 19 }],
    [30, { w: 23, h: 18 }], [65, { w: 15, h: 12 }], [80, { w: 5, h: 5 }],
  ]);
  hullShell(v, -80, 80, prof, 6, 6);
  for (const s of [-1, 1]) {
    v.box(-25, -4, s * 24, 25, 4, s * 36, PAL.mid, 0, 0.26);   // short wings
    v.box(-25, -2, s * 35, 5, 2, s * 45, PAL.hullSide, 0, 0.35);
  }
  for (let x = -65; x <= 65; x += 6) for (const s of [-1, 1]) v.set(x, 2, s * 24, PAL.cyan, 1.3);
  for (const [tx, ty, tz, d] of [[-50, 14, 8, 'up'], [40, 14, -8, 'up'], [-50, -14, -8, 'dn'], [40, -14, 8, 'dn']])
    addTurret(v, tx, ty, tz, d);
  addTurret(v, 0, 7, 25, 'zp'); addTurret(v, 0, -7, -25, 'zn');
  addEngines(v, -80, [[6, 6], [-6, -6]], 6, 3.4);
  return v;
}

// ============ VANGUARD escort (~190 long, stretched, missile batteries) ============
export function buildVanguard() {
  const v = new Vox();
  const F = DETAIL;
  const prof = profFn([
    [-95, { w: 8, h: 6 }], [-65, { w: 16, h: 11 }], [-15, { w: 22, h: 15 }],
    [40, { w: 20, h: 14 }], [75, { w: 12, h: 9 }], [95, { w: 4, h: 4 }],
  ]);
  hullShell(v, -95, 95, prof, 6, 6);
  for (const s of [-1, 1]) {
    v.box(-45, -3, s * 22, 45, 6, s * 37, PAL.mid, 0, 0.24);   // stretched missile wings
    for (let x = -40; x <= 40; x += 20) {
      v.box(x, 2, s * 27, x + 8, 6, s * 35, PAL.dark);          // launch slot
      v.box(x + 2, 4, s * 30, x + 6, 6, s * 34, PAL.rockHi);    // missile tip
    }
  }
  for (let x = -55; x <= 55; x += 16) v.box(x, 15, -5, x + 9, 18, 5, PAL.dark);
  for (let x = -50; x <= 50; x += 16) v.set(x + 4, 16, 0, PAL.warm, 1.6);
  for (let x = -80; x <= 80; x += 7) for (const s of [-1, 1]) v.set(x, 0, s * 22, PAL.cyan, 1.2);
  addEngines(v, -95, [[5, 5], [-5, -5]], 5.5, 3);
  return v;
}

// ============ small craft (~26 long) ============
export function buildCraft() {
  const v = new Vox();
  v.box(-10, -2, -3, 8, 2, 3, PAL.hullSide);
  v.box(8, -1, -2, 12, 1, 2, PAL.hullTop);
  v.box(-2, 2, -2, 5, 4, 2, PAL.hullTop);
  v.box(-4, 0, -6, 2, 1, -3, PAL.mid);
  v.box(-4, 0, 3, 2, 1, 6, PAL.mid);
  v.box(-12, -1, -1, -10, 1, 1, PAL.dark);
  v.set(-12, 0, 0, PAL.cyan, 3.0);
  v.set(6, 3, 0, PAL.cyan, 1.8);
  return v;
}

// ============ asteroid: hollow chunked rock shell ============
export function buildAsteroid(cx, cy, cz, radius, seed) {
  const NC = 8;
  const cv = [];
  for (let i = 0; i < NC; i++) cv.push(new Vox());
  const R = radius;
  const thick = Math.min(4.2, Math.max(2.6, R * 0.07));
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
    const d = Math.hypot(x, y, z);
    if (d > R || d < R * 0.3) continue;
    const n = (fbm3(x * 0.11 + seed * 7, y * 0.11 + seed * 3, z * 0.11, 3) - 0.5) * R * 0.5;
    const s = d + n;
    if (s > R || s < R - thick) continue;
    // carve cracks / through-holes
    if (vnoise3(x * 0.23 + seed, y * 0.23, z * 0.23) > 0.9) continue;
    const jx = x + (h3(x, y, z + seed) - 0.5) * R * 0.3;
    const jy = y + (h3(x + 9, y, z + seed) - 0.5) * R * 0.3;
    const jz = z + (h3(x, y + 9, z + seed) - 0.5) * R * 0.3;
    const id = (jx > 0 ? 1 : 0) + (jy > 0 ? 2 : 0) + (jz > 0 ? 4 : 0);
    const c = h3(x * 3, y * 3, z * 3) > 0.72 ? PAL.rockHi : (s > R - 1.6 ? PAL.rock : PAL.rockDark);
    cv[id].set(x, y, z, c, s > R - 1.6 && h3(x, y, z + 5) > 0.94 ? 0.4 : 0);
  }
  const chunks = cv.filter(c => c.count() > 0);
  return { center: [cx, cy, cz], radius, chunks };
}

// tiny debris chip (voxel shard)
export function buildChip(seed) {
  const v = new Vox();
  const n = 3 + Math.floor(h1(seed) * 5);
  for (let i = 0; i < n; i++) {
    const x = Math.round((h1(seed * 31 + i * 7) - 0.5) * 4);
    const y = Math.round((h1(seed * 57 + i * 5) - 0.5) * 4);
    const z = Math.round((h1(seed * 91 + i * 3) - 0.5) * 4);
    v.set(x, y, z, h1(seed + i) > 0.5 ? PAL.rock : PAL.rockDark);
  }
  return v;
}
