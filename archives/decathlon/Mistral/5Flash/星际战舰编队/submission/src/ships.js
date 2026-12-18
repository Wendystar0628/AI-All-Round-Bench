// ships.js — flagship builder: exterior hull, weapons, and the four interior spaces.
// Local frame: +X starboard, +Y up, -Z forward (bow at negative z). One voxel = 1 unit.
import { VoxelGrid, rng } from './voxel.js';
import { M } from './materials.js';

// hull slabs: [z0, z1, halfWidth, y0, y1]
const SLABS = [
  [-460, -380, 48, -40, 48],
  [-380, -300, 88, -62, 72],
  [-300, -220, 118, -78, 88],
  [-220, -120, 148, -102, 108],
  [-120, 40, 162, -102, 112],
  [40, 180, 162, -102, 112],
  [180, 300, 156, -100, 104],
  [300, 420, 150, -100, 92],
  [420, 520, 142, -100, 80],
  [520, 565, 108, -74, 64],
  [565, 590, 78, -64, 48],
];

function slabAt(z) {
  for (const s of SLABS) if (z >= s[0] && z < s[1]) return s;
  return SLABS[SLABS.length - 1];
}

// ---------- small helpers ----------
function trimEdges(g, z0, z1, w, y0, y1, mat) {
  // discontinuous subtle trim (dashed) — avoids building-facade grid read
  for (let z = z0; z <= z1; z++) {
    if ((z - z0) % 7 < 4) {
      g.set(w, y1, z, mat); g.set(-w, y1, z, mat);
      g.set(w, y0, z, mat); g.set(-w, y0, z, mat);
    }
  }
}

function platesOnTop(g, z0, z1, w, y, rand, density, matA, matB) {
  let z = z0 + 2;
  while (z < z1 - 2) {
    const len = 6 + Math.floor(rand() * 22);
    if (rand() < density) {
      const pw = 4 + Math.floor(rand() * (w * 1.4));
      const px = Math.floor((rand() * 2 - 1) * (w - pw));
      const m = rand() < 0.5 ? matA : matB;
      g.box(px, y + 1, z, px + pw, y + 1, Math.min(z + len, z1 - 1), m);
    }
    z += len + 2 + Math.floor(rand() * 8);
  }
}

function platesOnSide(g, z0, z1, x, y0, y1, rand, density, side, matA, matB) {
  let z = z0 + 2;
  while (z < z1 - 2) {
    const len = 6 + Math.floor(rand() * 20);
    if (rand() < density) {
      const ph = 3 + Math.floor(rand() * ((y1 - y0) * 0.3));
      const py = y0 + Math.floor(rand() * (y1 - y0 - ph));
      const m = rand() < 0.5 ? matA : matB;
      const xx = side > 0 ? x + 1 : x - 1;
      g.box(Math.min(xx, x), py, z, Math.max(xx, x), py + ph, Math.min(z + len, z1 - 1), m);
    }
    z += len + 2 + Math.floor(rand() * 8);
  }
}

function grooveSide(g, z0, z1, w, y0, y1, side, depth = 3) {
  const x0 = side > 0 ? w - depth + 1 : -w;
  const x1 = side > 0 ? w : -w + depth - 1;
  g.clearBox(Math.min(x0, x1), y0, z0, Math.max(x0, x1), y1, z1);
  const xf = side > 0 ? w - depth : -w + depth;
  g.box(xf, y0, z0, xf, y1, z1, M.HULL_D);
}

function grooveTop(g, z0, z1, w, y, xc, halfW, depth = 2) {
  g.clearBox(xc - halfW, y - depth + 1, z0, xc + halfW, y, z1);
  g.box(xc - halfW, y - depth, z0, xc + halfW, y - depth, z1, M.DEEP);
}

// scatter small 3D details on a side face at x=±w (pipes, vents, boxes, antennas)
function greebleSide(g, z0, z1, w, y0, y1, side, rand, density) {
  let z = z0;
  while (z < z1 - 4) {
    if (rand() < density) {
      const kind = rand();
      const len = 3 + Math.floor(rand() * 9);
      const h = 2 + Math.floor(rand() * 5);
      const y = y0 + 2 + Math.floor(rand() * Math.max(1, (y1 - y0 - h - 4)));
      const x = side > 0 ? w : -w;
      if (kind < 0.38) {
        const d = 1 + Math.floor(rand() * 3);
        g.box(side > 0 ? x : x - d, y, z, side > 0 ? x + d : x, y + h, Math.min(z + len, z1 - 1), rand() < 0.5 ? M.HULL_M : M.HULL_D);
        if (rand() < 0.3) g.set(side * (x + (side > 0 ? d : -d)), y + h, z + 1, M.GLOW_C);
      } else if (kind < 0.68) {
        const py = y;
        const l2 = Math.min(len * 2, z1 - 1 - z);
        g.box(side > 0 ? x : x - 2, py, z, side > 0 ? x + 2 : x, py + 2, z + l2, M.METAL);
        for (let zz = z + 2; zz < z + l2; zz += 7) g.set(side * (x + (side > 0 ? 2 : -2)), py + 1, zz, M.HULL_D);
      } else if (kind < 0.86) {
        g.box(side > 0 ? x - 1 : x, y, z, side > 0 ? x : x + 1, y + h, Math.min(z + len, z1 - 1), M.DEEP);
        for (let zz = z + 1; zz < Math.min(z + len, z1 - 1); zz += 3) g.set(side * x, y + (h >> 1), zz, M.METAL);
      } else {
        g.box(side > 0 ? x : x - 1, y, z, side > 0 ? x + 1 : x, y + h + 3, z + 1, M.METAL);
        g.set(side * (x + (side > 0 ? 1 : -1)), y + h + 4, z, M.GLOW_C);
      }
    }
    z += 5 + Math.floor(rand() * 13);
  }
}

// scatter details on a top face at y
function greebleTop(g, z0, z1, w, y, rand, density) {
  let z = z0;
  while (z < z1 - 4) {
    if (rand() < density) {
      const kind = rand();
      const len = 3 + Math.floor(rand() * 8);
      const wd = 2 + Math.floor(rand() * 6);
      const x = Math.floor((rand() * 2 - 1) * (w - wd - 2));
      if (kind < 0.45) {
        const h = 1 + Math.floor(rand() * 3);
        g.box(x, y + 1, z, x + wd, y + h, Math.min(z + len, z1 - 1), rand() < 0.5 ? M.HULL_M : M.HULL_D);
      } else if (kind < 0.75) {
        const l2 = Math.min(len * 2, z1 - 1 - z);
        g.box(x, y + 1, z, x + 2, y + 2, z + l2, M.METAL);
      } else {
        g.box(x, y + 1, z, x + wd, y + 1, Math.min(z + len, z1 - 1), M.DEEP);
        for (let xx = x + 1; xx < x + wd; xx += 3) g.set(xx, y + 1, z + (len >> 1), M.METAL);
      }
    }
    z += 5 + Math.floor(rand() * 12);
  }
}

// shell collar: layered ring plate wrapping top+sides at a slab boundary
function collar(g, z, w, y0, y1, opts = {}) {
  const t = 6, out = 9;
  const skipStarboardLow = opts.skipStarboardLow || false;
  // top plate
  g.box(-w - out, y1 - 1, z - t / 2, w + out, y1 + 5, z + t / 2, M.HULL_M);
  g.box(-w - out, y1 + 5, z - t / 2, w + out, y1 + 6, z + t / 2, M.METAL);
  for (let x = -w - out + 4; x < w + out; x += 12) g.set(x, y1 + 7, z, M.GLOW_A);
  // side plates
  for (const side of [1, -1]) {
    const yb = (side > 0 && skipStarboardLow) ? Math.max(y0 + 10, -38) : y0 + 10;
    g.box(side > 0 ? w - 1 : -w - out, yb, z - t / 2, side > 0 ? w + out : -w + 1, y1 + 5, z + t / 2, M.HULL_M);
    g.box(side > 0 ? w + out : -w - out, yb, z - t / 2, side > 0 ? w + out + 1 : -w - out - 1, y1 + 5, z + t / 2, M.METAL);
    for (let y = yb + 6; y < y1; y += 14) g.set(side * (w + out + 1), y, z, M.GLOW_C);
    // dark recess under the collar
    g.box(side > 0 ? w - 3 : -w, yb - 4, z - t / 2 - 2, side > 0 ? w : -w + 3, yb, z + t / 2 + 2, M.DEEP);
  }
}

// chamfer the 4 long edges of a slab into a 2-step octagonal section
function chamferSlab(g, z0, z1, w, y0, y1, mat, c = 7, skipBottomStarboard = false) {
  const h = Math.floor(c / 2);
  for (let z = z0; z < z1; z++) {
    g.clearBox(-w, y1 - c, z, -w + c, y1, z);
    g.box(-w + c, y1 - c, z, -w + c + h, y1 - h, z, mat);
    g.clearBox(w - c, y1 - c, z, w, y1, z);
    g.box(w - c - h, y1 - c, z, w - c, y1 - h, z, mat);
    g.clearBox(-w, y0, z, -w + c, y0 + c, z);
    g.box(-w + c, y0 + h, z, -w + c + h, y0 + c, z, mat);
    if (!skipBottomStarboard) {
      g.clearBox(w - c, y0, z, w, y0 + c, z);
      g.box(w - c - h, y0 + h, z, w - c, y0 + c, z, mat);
    }
  }
}

// ============================================================
export function buildFlagship() {
  const g = new VoxelGrid();
  const rand = rng(20240607);
  const meta = { engines: [], turrets: [], beamSegments: [] };

  // ---------- main hull slabs ----------
  for (let i = 0; i < SLABS.length; i++) {
    const [z0, z1, w, y0, y1] = SLABS[i];
    const mat = i % 3 === 1 ? M.HULL_M : M.HULL_L;
    g.box(-w, y0, z0, w, y1, z1 - 1, mat);
    chamferSlab(g, z0, z1 - 1, w, y0, y1, mat, 7, z0 >= 180);
    trimEdges(g, z0, z1 - 1, w, y0, y1, M.METAL);
    for (const side of [1, -1]) {
      platesOnSide(g, z0, z1 - 1, side * w, y0 + 2, y1 - 2, rand, 0.6, side, M.HULL_M, M.HULL_D);
      if (y1 - y0 > 60) {
        const gy = y0 + Math.floor((y1 - y0) * 0.60);
        grooveSide(g, z0 + 6, z1 - 7, w, gy, gy + 5, side, 3);
        for (let z = z0 + 14; z < z1 - 10; z += 34) {
          const xb = side > 0 ? w - 4 : -w;
          g.box(side > 0 ? xb : xb, gy - 1, z, side > 0 ? w + 1 : xb + 4, gy + 6, z + 2, M.METAL);
        }
        if (i % 3 === 0) {
          const xf = side > 0 ? w - 3 : -w + 3;
          for (let z = z0 + 8; z < z1 - 8; z += 12) g.set(xf, gy + 2, z, M.GLOW_A);
        }
        // second upper trench with pipes
        const gy2 = y0 + Math.floor((y1 - y0) * 0.30);
        grooveSide(g, z0 + 10, z1 - 11, w, gy2, gy2 + 3, side, 2);
        for (let z = z0 + 12; z < z1 - 12; z += 9) {
          g.set(side * (w - 1), gy2 + 1, z, M.METAL);
        }
      }
    }
    platesOnTop(g, z0, z1 - 1, w, y1, rand, 0.55, M.HULL_M, M.HULL_D);
    greebleSide(g, z0 + 2, z1 - 3, w, y0 + 4, y1 - 4, 1, rand, 0.75);
    greebleSide(g, z0 + 2, z1 - 3, w, y0 + 4, y1 - 4, -1, rand, 0.75);
    greebleTop(g, z0 + 2, z1 - 3, w, y1, rand, 0.5);
    // long pipe runs along the hull at mid height (read at close range)
    for (const side of [1, -1]) {
      const py = y0 + Math.floor((y1 - y0) * 0.45);
      g.box(side > 0 ? w : -w - 3, py, z0 + 4, side > 0 ? w + 3 : -w, py + 3, z1 - 5, M.METAL);
      for (let z = z0 + 10; z < z1 - 8; z += 16) g.box(side > 0 ? w : -w - 4, py - 1, z, side > 0 ? w + 4 : -w, py + 4, z + 3, M.HULL_D);
      const py2 = y0 + Math.floor((y1 - y0) * 0.75);
      g.box(side > 0 ? w : -w - 2, py2, z0 + 8, side > 0 ? w + 2 : -w, py2 + 2, z1 - 9, M.HULL_D);
    }
    if (w > 100) {
      grooveTop(g, z0 + 8, z1 - 9, w, y1, Math.floor(w * 0.45), 4, 2);
      grooveTop(g, z0 + 8, z1 - 9, w, y1, -Math.floor(w * 0.45), 4, 2);
    }
    platesOnTop(g, z0, z1 - 1, w, y0 - 1, rand, 0.35, M.HULL_D, M.HULL_M);
  }

  // ---------- shell collars at slab boundaries ----------
  collar(g, -380, 88, -62, 72);
  collar(g, -220, 148, -98, 108);
  collar(g, -120, 162, -102, 112);
  collar(g, 40, 162, -102, 112);
  collar(g, 180, 156, -100, 104);
  collar(g, 300, 148, -92, 92, { skipStarboardLow: true });
  collar(g, 420, 138, -86, 80, { skipStarboardLow: true });
  collar(g, 520, 108, -74, 64, { skipStarboardLow: true });

  // ---------- longitudinal blade fins on upper sides ----------
  const finRuns = [[-340, -240], [-180, -60], [60, 160], [200, 280], [330, 400]];
  for (const [z0, z1] of finRuns) {
    for (const side of [1, -1]) {
      const s = slabAt((z0 + z1) / 2);
      const w = s[2], y1 = s[4];
      const yb = y1 - 34;
      g.box(side > 0 ? w : -w - 10, yb, z0, side > 0 ? w + 10 : -w, yb + 7, z1, M.HULL_M);
      g.box(side > 0 ? w + 9 : -w - 11, yb, z0, side > 0 ? w + 11 : -w - 9, yb + 7, z1, M.METAL);
      for (let z = z0 + 6; z < z1 - 4; z += 10) g.set(side * (w + 10), yb + 8, z, M.GLOW_A);
      // support struts
      for (let z = z0 + 10; z < z1; z += 30) {
        g.line(side * w, yb - 8, z, side * (w + 9), yb, z, M.HULL_D, 1);
      }
    }
  }

  // ---------- bow fork + beam cannon ----------
  // prongs: long, terraced, clear central slot; tips extend past the muzzle
  for (const side of [1, -1]) {
    const bands = [
      [-600, -568, 30, 46, -22, 14],
      [-568, -536, 26, 52, -24, 16],
      [-536, -504, 22, 58, -26, 18],
      [-504, -472, 20, 62, -28, 20],
      [-472, -440, 18, 66, -30, 22],
      [-440, -410, 18, 66, -30, 22],
    ];
    for (const [z0, z1, xi, xo, yb, yt] of bands) {
      const a = side > 0 ? xi : -xo, b = side > 0 ? xo : -xi;
      g.box(a, yb, z0, b, yt, z1 - 1, M.HULL_L);
      g.box(a, yt, z0, b, yt + 3, z1 - 1, M.HULL_D);
      for (let z = z0; z < z1; z++) {
        g.set(side > 0 ? b : a, yt + 3, z, M.METAL);
        g.set(side > 0 ? b : a, yb, z, M.METAL);
      }
      // inner face groove + thin glow line
      const xIn = side > 0 ? a : b;
      g.box(xIn, yb + 6, z0, xIn, yt - 6, z1 - 1, M.DEEP);
      for (let z = z0 + 4; z < z1 - 2; z += 8) g.set(xIn, Math.round((yb + yt) / 2), z, M.GLOW_A);
      // outer terraces
      g.box(side > 0 ? b - 4 : a, yb + 4, z0, side > 0 ? b : a + 4, yt - 4, z0 + 6, M.HULL_D);
      platesOnTop(g, z0, z1 - 1, Math.max(Math.abs(a), Math.abs(b)), yt + 3, rand, 0.6, M.HULL_M, M.HULL_D);
    }
    // prong tip: small glow dots + metal cap
    const tipX = side > 0 ? 38 : -38;
    g.box(tipX - 6, -14, -603, tipX + 6, 8, -600, M.METAL);
    g.box(tipX - 2, -6, -604, tipX + 2, 2, -603, M.GLOW_A);
  }
  // central slot floor between prongs
  g.box(-18, -34, -580, 18, -30, -430, M.HULL_D);
  for (let z = -576; z < -434; z += 10) g.box(-14, -30, z, 14, -28, z + 4, M.DEEP);
  // chin block under cannon
  g.box(-24, -30, -520, 24, -12, -440, M.HULL_D);
  for (let z = -514; z < -442; z += 10) g.box(-20, -30, z, 20, -28, z + 3, M.DEEP);
  // cannon base (massive)
  g.box(-36, -12, -470, 36, 78, -386, M.HULL_M);
  g.box(-30, 78, -466, 30, 86, -390, M.HULL_D);
  trimEdges(g, -470, -386, 36, -12, 78, M.METAL);
  for (let z = -466; z < -388; z += 12) {
    g.box(-36, 30, z, -31, 62, z + 4, M.DEEP);
    g.box(31, 30, z, 36, 62, z + 4, M.DEEP);
    g.set(-33, 46, z + 2, M.GLOW_A); g.set(33, 46, z + 2, M.GLOW_A);
  }
  // barrel: dark housing with metal ribs, raised above prongs
  g.box(-22, 20, -578, 22, 62, -470, M.HULL_D);
  g.box(-22, 62, -578, 22, 65, -470, M.HULL_M);
  for (let z = -574; z < -470;) {
    const gap = 20 + Math.floor(rand() * 22);
    g.box(-24, 18, z, 24, 67, z + 2, M.HULL_M);
    z += gap;
  }
  // barrel top groove with charge segments
  g.clearBox(-8, 60, -574, 8, 65, -472);
  g.box(-8, 59, -574, 8, 59, -472, M.DEEP);
  for (let s = 0; s < 5; s++) {
    const z0 = -570 + s * 19, z1 = z0 + 14;
    g.box(-6, 60, z0, 6, 61, z1, M.GLOW_A);
    meta.beamSegments.push({ pos: [0, 64, (z0 + z1) / 2], z0, z1 });
  }
  // barrel side glow slots (dashed energy conduits)
  for (const side of [1, -1]) {
    g.box(side > 0 ? 22 : -24, 34, -560, side > 0 ? 24 : -22, 44, -472, M.DEEP);
    for (let z = -558; z < -474;) {
      const seg = 6 + Math.floor(rand() * 10);
      const gap = 3 + Math.floor(rand() * 6);
      g.box(side > 0 ? 23 : -24, 37, z, side > 0 ? 24 : -23, 41, Math.min(z + seg, -474), M.GLOW_A);
      z += seg + gap;
    }
  }
  // muzzle assembly
  g.box(-28, 14, -588, 28, 68, -578, M.METAL);
  g.clearBox(-16, 25, -589, 16, 57, -577);
  g.box(-14, 27, -587, 14, 55, -579, M.GLOW_AH);
  g.box(-28, 14, -589, 28, 68, -588, M.HULL_D);
  for (let a = 0; a < 12; a++) {
    const ang = a / 12 * Math.PI * 2;
    g.set(Math.round(Math.cos(ang) * 24), Math.round(41 + Math.sin(ang) * 24), -589, M.GLOW_A);
  }
  meta.beamMuzzle = [0, 41, -589];
  meta.beamDir = [0, 0, -1];

  // ---------- bridge superstructure ----------
  g.box(-75, 55, -400, 75, 165, -250, M.HULL_L);
  g.box(-60, 165, -380, 60, 180, -270, M.HULL_M);
  trimEdges(g, -400, -250, 75, 55, 165, M.METAL);
  platesOnSide(g, -400, -250, 75, 60, 160, rand, 0.7, 1, M.HULL_M, M.HULL_D);
  platesOnSide(g, -400, -250, -75, 60, 160, rand, 0.7, -1, M.HULL_M, M.HULL_D);
  greebleSide(g, -398, -252, 75, 60, 160, 1, rand, 0.45);
  greebleSide(g, -398, -252, 75, 60, 160, -1, rand, 0.45);
  platesOnTop(g, -400, -250, 75, 165, rand, 0.6, M.HULL_M, M.HULL_D);
  greebleTop(g, -398, -252, 75, 165, rand, 0.5);
  // window frame
  g.box(-62, 92, -402, 62, 148, -400, M.HULL_D);
  // side glass strips
  for (const side of [1, -1]) {
    g.box(side > 0 ? 74 : -76, 110, -360, side > 0 ? 76 : -74, 130, -280, M.GLASS);
    for (let z = -356; z < -282; z += 16) g.box(side > 0 ? 73 : -77, 108, z, side > 0 ? 77 : -73, 132, z + 2, M.METAL);
  }
  // masts + antenna cluster
  g.box(-2, 180, -332, 2, 215, -328, M.METAL);
  g.box(-1, 215, -331, 1, 222, -329, M.GLOW_C);
  for (const side of [1, -1]) {
    g.box(side * 40 - 1, 180, -302, side * 40 + 1, 202, -300, M.METAL);
    g.set(side * 40, 203, -301, M.GLOW_C);
    g.box(side * 55 - 1, 180, -350, side * 55 + 1, 196, -348, M.METAL);
    g.set(side * 55, 197, -349, M.GLOW_A);
  }
  // sensor domes on bridge roof
  for (const [dx, dz] of [[-30, -300], [30, -300], [0, -360]]) {
    g.sphere(dx, 182, dz, 5, M.HULL_W);
    g.set(dx, 187, dz, M.GLOW_C);
  }

  // ---------- reactor tower ----------
  g.box(-140, 108, -230, 140, 235, 40, M.HULL_M);
  g.box(-120, 235, -210, 120, 245, 20, M.HULL_L);
  trimEdges(g, -230, 40, 140, 110, 235, M.METAL);
  for (let z = -220; z < 40; z += 26) {
    for (const side of [1, -1]) {
      // irregular buttress fins (vary height/spacing — avoids colonnade read)
      const hh = 90 + Math.floor(rand() * 70);
      const zz = z + Math.floor(rand() * 10);
      g.box(side > 0 ? 140 : -146, 115, zz, side > 0 ? 146 : -140, 115 + hh, zz + 4 + Math.floor(rand() * 4), M.HULL_D);
      if (rand() < 0.6) g.set(side * 143, 117 + hh, zz + 2, M.GLOW_C);
    }
  }
  platesOnSide(g, -230, 40, 140, 115, 230, rand, 0.5, 1, M.HULL_L, M.HULL_D);
  platesOnSide(g, -230, 40, -140, 115, 230, rand, 0.5, -1, M.HULL_L, M.HULL_D);
  greebleSide(g, -228, 38, 140, 115, 230, 1, rand, 0.4);
  greebleSide(g, -228, 38, 140, 115, 230, -1, rand, 0.4);
  // tower top detail: vents, ribs, mast, glow strips
  platesOnTop(g, -230, 40, 120, 245, rand, 0.6, M.HULL_M, M.HULL_D);
  for (let z = -200; z < 20; z += 22) {
    g.box(-110, 245, z, -70, 250, z + 8, M.HULL_D);
    g.box(70, 245, z, 110, 250, z + 8, M.HULL_D);
    for (let x = -106; x < -74; x += 6) g.set(x, 251, z + 4, M.DEEP);
    for (let x = 74; x < 106; x += 6) g.set(x, 251, z + 4, M.DEEP);
  }
  g.box(-100, 245, -214, 100, 247, -210, M.METAL);
  g.box(-100, 245, 16, 100, 247, 20, M.METAL);
  for (let x = -96; x < 100; x += 12) { g.set(x, 248, -212, M.GLOW_A); g.set(x, 248, 18, M.GLOW_A); }
  g.box(-3, 245, -100, 3, 285, -94, M.METAL);
  g.box(-2, 285, -99, 2, 292, -95, M.GLOW_C);
  g.box(-40, 245, -60, -36, 262, -56, M.METAL);
  g.box(36, 245, -60, 40, 262, -56, M.METAL);
  g.set(-38, 263, -58, M.GLOW_A); g.set(38, 263, -58, M.GLOW_A);
  // tower side glass bands
  for (const side of [1, -1]) {
    for (let z = -200; z < 20; z += 44) {
      g.box(side > 0 ? 139 : -141, 150, z, side > 0 ? 141 : -139, 200, z + 26, M.GLASS);
      g.box(side > 0 ? 138 : -142, 148, z - 2, side > 0 ? 142 : -138, 202, z, M.METAL);
      g.box(side > 0 ? 138 : -142, 148, z + 26, side > 0 ? 142 : -138, 202, z + 28, M.METAL);
    }
  }
  // atrium bulkheads
  g.box(-132, -40, -232, 132, 108, -219, M.HULL_M);
  g.box(-132, -40, 29, 132, 112, 40, M.HULL_M);

  // ---------- dorsal spine ----------
  g.box(-14, 110, -200, 14, 128, 300, M.HULL_M);
  for (let z = -196; z < 300; z += 50) g.box(-14, 110, z, 14, 128, z + 4, M.DEEP);
  for (let z = -200; z <= 300; z++) { g.set(14, 128, z, M.METAL); g.set(-14, 128, z, M.METAL); }
  for (let z = -190; z < 300; z += 25) g.set(0, 129, z, M.GLOW_A);

  // ---------- sponsons + pulse turrets ----------
  const sponsonZ = [-100, 60, 220];
  for (const zc of sponsonZ) {
    const s = slabAt(zc);
    const w = s[2];
    for (const side of [1, -1]) {
      g.box(side > 0 ? w : -w - 28, -10, zc - 20, side > 0 ? w + 28 : -w, 25, zc + 20, M.HULL_D);
      trimEdges(g, zc - 20, zc + 20, side > 0 ? w + 28 : w, -10, 25, M.METAL);
      for (let z = zc - 16; z < zc + 18; z += 8) g.set(side * (w + 27), 24, z, M.GLOW_C);
      // blended fairing under the sponson (avoids box-on-pole read)
      for (let k = 0; k < 10; k++) {
        const xx = side * (w + 2 + k * 2.6);
        const yb = -10 - k * 1.6;
        g.box(Math.min(xx, side * (w + 4 + k * 2.6)), yb, zc - 18 + k, Math.max(xx, side * (w + 4 + k * 2.6)), -8, zc + 18 - k, M.HULL_M);
      }
    }
  }
  function turret(x, y, z, dx, dy, dz, scale = 1) {
    const r = Math.round(9 * scale);
    g.cylY(x, z, y, y + Math.round(4 * scale), r, M.HULL_D);
    g.box(x - r + 2, y + 4 * scale, z - r + 2, x + r - 2, y + 10 * scale, z + r - 2, M.HULL_M);
    const len = Math.round(16 * scale);
    const px = -dz, pz = dx;
    const pl = Math.hypot(px, pz) || 1;
    for (const s of [1, -1]) {
      const ox = Math.round(px / pl * 3 * s), oz = Math.round(pz / pl * 3 * s);
      for (let i = 0; i <= len; i++) {
        const t = i / len;
        const bx = Math.round(x + ox + dx * len * t);
        const by = Math.round(y + 8 * scale + dy * len * t);
        const bz = Math.round(z + oz + dz * len * t);
        g.box(bx - 1, by - 1, bz - 1, bx + 1, by + 1, bz + 1, M.HULL_L);
        if (i >= len - 2) g.set(bx, by, bz, M.GLOW_A);
      }
    }
    const mz = [x + dx * (len + 4), y + 8 * scale + dy * (len + 4), z + dz * (len + 4)];
    meta.turrets.push({ muzzle: mz, dir: [dx, dy, dz], base: [x, y + 6, z] });
  }
  for (const z of [-150, -50, 50, 150, 250]) {
    const d = norm3(0, 0.22, -1);
    turret(0, 128, z, d[0], d[1], d[2], 1.0);
  }
  for (const zc of sponsonZ) {
    const s = slabAt(zc);
    const w = s[2];
    for (const side of [1, -1]) {
      const d = norm3(side * 0.55, 0.18, -1);
      turret(side * (w + 14), 25, zc, d[0], d[1], d[2], 0.9);
    }
  }

  // ---------- ventral keel + ribs ----------
  g.box(-16, -148, -60, 16, -100, 280, M.HULL_M);
  g.box(-10, -148, -60, 10, -140, 280, M.HULL_D);
  for (let z = -56; z < 280; z += 40) g.box(-16, -148, z, 16, -144, z + 5, M.DEEP);
  for (let z = -60; z <= 280; z++) { g.set(16, -100, z, M.METAL); g.set(-16, -100, z, M.METAL); }
  for (let z = -50; z < 280; z += 20) g.set(0, -149, z, M.GLOW_C);
  for (let z = -180; z <= 480; z += 56) {
    const s = slabAt(z);
    const w = s[2], y0 = s[3];
    g.line(-w + 12, y0, z, -w * 0.4, y0 - 22, z, M.METAL, 1);
    g.line(-w * 0.4, y0 - 22, z, w * 0.4, y0 - 22, z, M.METAL, 1);
    g.line(w * 0.4, y0 - 22, z, w - 12, y0, z, M.METAL, 1);
    g.box(-6, y0 - 24, z - 1, 6, y0 - 20, z + 1, M.HULL_D);
    g.set(0, y0 - 25, z, M.GLOW_C);
  }
  // ventral recessed panels between ribs (carved into the hull bottom)
  for (let z = -160; z < 470; z += 56) {
    const s = slabAt(z + 28);
    const w = s[2], y0 = s[3];
    g.clearBox(-w * 0.5, y0, z + 6, w * 0.5, y0 + 3, z + 44);
    g.box(-w * 0.5, y0 + 3, z + 6, w * 0.5, y0 + 3, z + 44, M.DEEP);
    g.box(-w * 0.3, y0 + 1, z + 14, w * 0.3, y0 + 2, z + 36, M.HULL_D);
  }

  // ---------- stern engine block (terraced) ----------
  // stepped terraces receding toward the engine face
  const terraces = [
    [520, 545, 108, -74, 64],
    [545, 562, 96, -66, 56],
    [562, 575, 84, -58, 48],
    [575, 590, 72, -50, 40],
  ];
  for (const [z0, z1, w, y0, y1] of terraces) {
    g.box(-w, y0, z0, w, y1, z1 - 1, M.HULL_D);
    trimEdges(g, z0, z1 - 1, w, y0, y1, M.METAL);
    for (let x = -w + 6; x < w; x += 14) g.set(x, y1 + 1, z0 + 2, M.GLOW_C);
    // dark vent slots on the terrace faces
    for (let x = -w + 10; x < w - 6; x += 18) g.box(x, y0 + 6, z1 - 2, x + 8, y1 - 6, z1 - 1, M.DEEP);
  }
  const nozzles = [
    { x: 0, y: -5, r: 26, z0: 540, zf: 590 },
    { x: 56, y: 16, r: 16, z0: 552, zf: 584 }, { x: -56, y: 16, r: 16, z0: 552, zf: 584 },
    { x: 88, y: -34, r: 10, z0: 562, zf: 578 }, { x: -88, y: -34, r: 10, z0: 562, zf: 578 },
  ];
  for (const n of nozzles) {
    // housing ring protruding from terrace
    g.cylZ(n.x, n.y, n.z0 - 10, n.zf - 1, n.r + 7, M.HULL_D, n.r + 1);
    g.cylZ(n.x, n.y, n.z0 - 10, n.z0 - 4, n.r + 10, M.HULL_M, n.r + 5);
    // deep cavity
    g.cylZ(n.x, n.y, n.z0, n.zf - 1, n.r, M.DEEP, n.r - 5);
    // glow rings deep inside the cavity
    g.cylZ(n.x, n.y, n.zf - 24, n.zf - 18, n.r - 5, M.GLOW_A, n.r - 11);
    g.cylZ(n.x, n.y, n.z0 + 4, n.z0 + 8, n.r - 5, M.GLOW_A, n.r - 11);
    g.cylZ(n.x, n.y, n.z0 + 14, n.z0 + 17, n.r - 5, M.GLOW_A, n.r - 11);
    // rim
    g.cylZ(n.x, n.y, n.zf - 3, n.zf, n.r + 1, M.METAL, n.r - 5);
    meta.engines.push({ pos: [n.x, n.y, n.zf + 1], r: n.r - 5 });
  }
  // stern rim lights
  for (let x = -66; x <= 66; x += 12) g.set(x, 41, 589, M.GLOW_C);
  // tail fin + stern stabilizers (break the flat stern face)
  g.box(-6, -70, 560, 6, 90, 645, M.HULL_M);
  g.box(-3, 90, 575, 3, 110, 635, M.HULL_D);
  g.box(-1, 110, 590, 1, 118, 625, M.METAL);
  g.set(0, 119, 608, M.GLOW_C);
  for (let z = 566; z < 644; z += 8) { g.set(6, 60, z, M.GLOW_A); g.set(-6, 60, z, M.GLOW_A); }

  // ---------- running lights along hull edges ----------
  for (let z = -440; z < 560; z += 30) {
    const s = slabAt(z);
    g.set(s[2], s[4], z, M.GLOW_C);
    g.set(-s[2], s[4], z, M.GLOW_C);
  }
  // pipe runs along lower hull sides
  for (const side of [1, -1]) {
    for (let z = -400; z < 500; z += 60) {
      const s = slabAt(z + 30);
      const w = s[2], y0 = s[3];
      g.box(side > 0 ? w : -w - 3, y0 + 8, z, side > 0 ? w + 3 : -w, y0 + 11, z + 50, M.METAL);
      for (let zz = z + 6; zz < z + 48; zz += 12) g.set(side * (w + 3), y0 + 9, zz, M.HULL_D);
    }
  }

  // ============================================================
  // ---------- INTERIORS (carve voids, then furnish) ----------
  // ---------- hangar void ----------
  g.clearBox(41, -98, 182, 137, -42, 518);
  // side opening tunnel
  g.clearBox(137, -95, 250, 170, -45, 480);
  // opening frame lips
  for (const zf of [240, 480]) g.box(137, -100, zf, 172, -40, zf + 10, M.HULL_D);
  g.box(137, -45, 250, 172, -40, 480, M.HULL_D);
  g.box(137, -100, 250, 172, -95, 480, M.HULL_D);
  for (let z = 256; z < 478; z += 12) { g.set(170, -43, z, M.GLOW_A); g.set(170, -97, z, M.GLOW_A); }
  // hangar floor / ceiling / walls
  g.box(41, -100, 182, 137, -95, 518, M.IN_FLOOR);
  g.box(41, -44, 182, 137, -42, 518, M.IN_DARK);
  g.box(41, -95, 182, 43, -44, 518, M.IN_WALL);
  for (let z = 186; z < 516; z += 4) { g.set(70, -95, z, M.IN_GLOW_W); g.set(110, -95, z, M.IN_GLOW_W); }
  for (let z = 186; z < 516; z += 6) g.box(88, -44, z, 92, -43, z + 2, M.IN_GLOW_W);
  // port wall alcoves (docking bays)
  const alcoveZ = [200, 260, 320, 380, 440];
  for (const z0 of alcoveZ) {
    g.clearBox(29, -90, z0, 43, -50, z0 + 40);
    g.box(29, -90, z0, 30, -50, z0 + 40, M.IN_DARK);
    g.box(29, -90, z0, 41, -89, z0 + 40, M.IN_FLOOR);
    g.box(29, -51, z0, 41, -50, z0 + 40, M.IN_DARK);
    g.box(29, -90, z0, 41, -50, z0 + 1, M.IN_DARK);
    g.box(29, -90, z0 + 39, 41, -50, z0 + 40, M.IN_DARK);
    for (let z = z0 + 4; z < z0 + 38; z += 6) g.set(31, -52, z, M.IN_GLOW_W);
    g.box(30, -80, z0 + 10, 31, -60, z0 + 30, M.SCREEN);
    g.box(33, -70, z0 + 8, 36, -64, z0 + 12, M.IN_METAL);
    g.box(33, -70, z0 + 28, 36, -64, z0 + 32, M.IN_METAL);
  }
  // starboard wall segments with alcoves
  g.box(137, -95, 182, 139, -44, 250, M.IN_WALL);
  g.box(137, -95, 480, 139, -44, 518, M.IN_WALL);
  for (const z0 of [190, 488]) {
    g.clearBox(137, -88, z0, 149, -52, z0 + 24);
    g.box(149, -88, z0, 150, -52, z0 + 24, M.IN_DARK);
    for (let z = z0 + 3; z < z0 + 22; z += 5) g.set(148, -54, z, M.IN_GLOW_W);
  }
  for (const zf of [250, 470]) g.box(135, -95, zf, 139, -44, zf + 10, M.IN_METAL);
  // gantries across the hangar
  for (const zg of [230, 310, 390, 470]) {
    g.box(43, -56, zg, 135, -46, zg + 8, M.IN_METAL);
    g.box(43, -57, zg + 3, 135, -56, zg + 5, M.IN_GLOW_W);
    for (let x = 50; x < 133; x += 14) g.box(x, -46, zg + 3, x + 2, -42, zg + 5, M.IN_METAL);
  }
  // abstract maintenance frameworks on the walls between alcoves (spec 2.8)
  // port wall is solid along the bay; starboard wall exists only fore/aft of the opening
  const maintZ = [[245, 305, 365, 425, 485], [200, 500]];
  for (const side of [1, -1]) {
    const xw = side > 0 ? 139 : 41;
    const dir = side > 0 ? -1 : 1;
    for (const zm of (side > 0 ? maintZ[1] : maintZ[0])) {
      // angled arm reaching into the bay
      g.line(xw, -62, zm, xw + dir * 16, -55, zm + 6, M.IN_METAL, 1);
      g.line(xw, -78, zm + 10, xw + dir * 12, -70, zm + 14, M.IN_METAL, 1);
      g.box(xw + dir * 16 - 1, -57, zm + 5, xw + dir * 16 + 1, -53, zm + 7, M.IN_DARK);
      g.set(xw + dir * 16, -55, zm + 6, M.IN_GLOW_A);
      g.set(xw + dir * 12, -70, zm + 14, M.IN_GLOW_C);
      // wall mounting plate (kept flush to the wall, clear of the opening)
      g.box(side > 0 ? xw - 1 : xw - 2, -84, zm - 2, side > 0 ? xw + 1 : xw + 1, -52, zm + 16, M.IN_DARK);
    }
  }
  // hangar wall strip lights: sparse short segments at mid height
  for (const side of [1, -1]) {
    const xw = side > 0 ? 137 : 43;
    for (let z = 190; z < 512; z += 24) {
      g.box(xw, -71, z, xw, -69, z + 5, M.IN_GLOW_W);
    }
  }
  // far wall (to corridor) with opening
  g.box(41, -98, 178, 137, -42, 182, M.IN_WALL);
  g.clearBox(61, -95, 177, 137, -45, 183);
  g.box(59, -97, 177, 61, -43, 183, M.IN_METAL);
  g.box(61, -45, 177, 137, -43, 183, M.IN_GLOW_A);
  // aft inner door
  g.box(41, -98, 518, 137, -42, 522, M.IN_DARK);
  g.box(70, -85, 517, 110, -55, 518, M.IN_GLOW_A);
  g.box(66, -89, 517, 70, -51, 518, M.IN_METAL);
  g.box(110, -89, 517, 114, -51, 518, M.IN_METAL);

  // ---------- corridor void ----------
  g.clearBox(61, -98, -218, 139, -42, 178);
  // far cavity (wide glowing chamber at the forward end, inside slab D)
  g.clearBox(51, -95, -214, 143, -38, -180);
  g.box(51, -102, -214, 143, -95, -180, M.IN_FLOOR);
  g.box(51, -95, -214, 53, -38, -180, M.IN_DARK);
  g.box(141, -95, -214, 143, -38, -180, M.IN_DARK);
  g.box(51, -95, -214, 143, -38, -212, M.IN_DARK);
  // far cavity glow panels + core (offset to starboard wall, clear of the camera path)
  g.box(53, -90, -212, 55, -45, -182, M.IN_GLOW_A);
  g.box(139, -90, -212, 141, -45, -182, M.IN_GLOW_A);
  g.sphere(125, -66, -200, 11, M.CORE_GLOW);
  g.cylY(125, -200, -70, -62, 15, M.IN_METAL, 12);
  // corridor floor / ceiling / walls
  g.box(61, -102, -218, 139, -95, 178, M.IN_FLOOR);
  g.box(61, -44, -218, 139, -42, 178, M.IN_DARK);
  g.box(61, -95, -218, 63, -44, 178, M.IN_WALL);
  g.box(137, -95, -218, 139, -44, 178, M.IN_WALL);
  for (let z = -176; z < 176; z += 4) { g.set(80, -94, z, M.IN_GLOW_A); g.set(120, -94, z, M.IN_GLOW_A); }
  // charging columns + energy slots
  meta.corridorColumns = [];
  for (let z = -160; z < 170; z += 36) {
    for (const side of [0, 1]) {
      const x0 = side === 0 ? 63 : 123;
      g.box(x0, -94, z, x0 + 14, -45, z + 8, M.IN_DARK);
      // glowing core slot carved into the inner face
      if (side === 0) {
        g.clearBox(74, -88, z + 2, 77, -52, z + 6);
        g.box(73, -88, z + 2, 74, -52, z + 6, M.IN_GLOW_A);
      } else {
        g.clearBox(123, -88, z + 2, 126, -52, z + 6);
        g.box(126, -88, z + 2, 127, -52, z + 6, M.IN_GLOW_A);
      }
      g.box(x0, -94, z, x0 + 14, -92, z + 8, M.IN_METAL);
      g.box(x0, -47, z, x0 + 14, -45, z + 8, M.IN_METAL);
      meta.corridorColumns.push({ x: x0 + 7, z: z + 4, side });
    }
    g.box(64, -72, z + 10, 66, -66, z + 34, M.IN_DARK);
    g.box(134, -72, z + 10, 136, -66, z + 34, M.IN_DARK);
  }
  // cross frames
  meta.corridorFrames = [];
  for (let z = -150; z < 170; z += 44) {
    g.box(63, -94, z, 69, -42, z + 5, M.IN_METAL);
    g.box(131, -94, z, 137, -42, z + 5, M.IN_METAL);
    g.box(63, -50, z, 137, -42, z + 5, M.IN_METAL);
    g.box(69, -51, z + 1, 131, -50, z + 4, M.IN_GLOW_W);
    meta.corridorFrames.push(z + 2);
  }
  meta.riseOpening = { x0: 65, x1: 95, z0: -198, z1: -162 };

  // ---------- reactor atrium void ----------
  g.clearBox(-124, -38, -218, 124, 208, 28);
  g.box(-124, -38, -218, 124, -36, 28, M.IN_FLOOR);
  // rise opening through the floor (from the corridor cavity below)
  g.clearBox(65, -45, -198, 95, -35, -162);
  g.box(63, -45, -200, 65, -35, -160, M.IN_METAL);
  g.box(95, -45, -200, 97, -35, -160, M.IN_METAL);
  g.box(63, -45, -200, 97, -35, -198, M.IN_METAL);
  g.box(63, -45, -162, 97, -35, -160, M.IN_METAL);
  g.box(-124, 206, -218, 124, 208, 28, M.IN_DARK);
  for (let a = 0; a < 64; a++) {
    const ang = a / 64 * Math.PI * 2;
    g.set(Math.round(Math.cos(ang) * 40), -35, Math.round(-95 + Math.sin(ang) * 40), M.IN_GLOW_A);
  }
  for (let z = -212; z < 28; z += 24) {
    for (const side of [1, -1]) {
      g.box(side > 0 ? 120 : -124, -36, z, side > 0 ? 124 : -120, 206, z + 4, M.IN_DARK);
      g.set(side * 119, 100, z + 2, M.IN_GLOW_A);
      g.set(side * 119, 160, z + 2, M.IN_GLOW_C);
    }
  }
  for (let x = -120; x < 124; x += 24) {
    g.box(x, -36, -218, x + 4, 206, -214, M.IN_DARK);
    g.box(x, -36, 24, x + 4, 206, 28, M.IN_DARK);
  }
  for (const y of [20, 70, 130, 180]) {
    for (const side of [1, -1]) {
      g.box(side > 0 ? 117 : -121, y, -214, side > 0 ? 121 : -117, y + 3, 24, M.IN_METAL);
    }
  }
  // core: rib cage outer frame + visible glowing inner layers
  for (let a = 0; a < 12; a++) {
    const ang = a / 12 * Math.PI * 2;
    const rx = Math.round(Math.cos(ang) * 27), rz = Math.round(-95 + Math.sin(ang) * 27);
    g.box(rx - 2, -20, rz - 2, rx + 2, 190, rz + 2, M.IN_WALL);
    if (a % 3 === 0) g.box(rx - 1, -20, rz - 1, rx + 1, 190, rz + 1, M.IN_GLOW_A);
  }
  for (let y = -20; y <= 190; y += 30) {
    g.cylY(0, -95, y, y + 3, 30, M.IN_METAL, 24);
  }
  g.cylY(0, -95, -15, 185, 20, M.CORE_GLOW);
  g.cylY(0, -95, -10, 180, 10, M.IN_GLOW_W);
  // horizontal bands breaking up the glow column
  for (let y = -10; y <= 180; y += 20) {
    g.cylY(0, -95, y, y + 2, 22, M.IN_METAL, 19);
  }
  g.cylY(0, -95, 185, 192, 24, M.IN_METAL);
  g.cylY(0, -95, -24, -18, 24, M.IN_METAL);
  meta.coreCenter = [0, 85, -95];
  // platforms (5 levels)
  const levels = [-30, 30, 90, 150, 200];
  for (const y of levels) {
    const t = 4;
    g.box(-124, y, -218, 124, y + t - 1, -188, M.IN_FLOOR);
    g.box(-124, y, -2, 124, y + t - 1, 28, M.IN_FLOOR);
    if (y === -30) {
      g.box(-124, y, -188, -94, y + t - 1, -2, M.IN_FLOOR);
      g.box(100, y, -188, 124, y + t - 1, -2, M.IN_FLOOR);
    } else {
      g.box(-124, y, -188, -94, y + t - 1, -2, M.IN_FLOOR);
      g.box(94, y, -188, 124, y + t - 1, -2, M.IN_FLOOR);
    }
    g.box(-124, y - 1, -218, 124, y - 1, -188, M.IN_DARK);
    g.box(-124, y - 1, -2, 124, y - 1, 28, M.IN_DARK);
    for (let x = -120; x < 124; x++) {
      g.set(x, y + t, -189, M.IN_GLOW_W);
      g.set(x, y + t, -1, M.IN_GLOW_W);
    }
    for (let z = -186; z < 0; z++) {
      g.set(-95, y + t, z, M.IN_GLOW_W);
      g.set(95, y + t, z, M.IN_GLOW_W);
    }
    for (let x = -120; x < 124; x += 16) {
      g.box(x, y + t, -190, x + 1, y + t + 6, -189, M.IN_DARK);
      g.box(x, y + t, -2, x + 1, y + t + 6, -1, M.IN_DARK);
    }
    for (let z = -186; z < 0; z += 16) {
      g.box(-96, y + t, z, -95, y + t + 6, z + 1, M.IN_DARK);
      g.box(95, y + t, z, 96, y + t + 6, z + 1, M.IN_DARK);
    }
  }
  // supports
  const supports = [
    [[-124, 30, -218], [-34, 30, -120]], [[124, 30, -218], [34, 30, -120]],
    [[-124, 90, 28], [-34, 90, -70]], [[124, 90, 28], [34, 90, -70]],
    [[-124, 150, -218], [-34, 150, -120]], [[124, 150, -218], [34, 150, -120]],
    [[-124, 200, 28], [-30, 200, -70]], [[124, 200, 28], [30, 200, -70]],
  ];
    for (const [a, b] of supports) {
    g.line(a[0], a[1], a[2], b[0], b[1], b[2], M.IN_DARK, 2);
    g.box(a[0] - 4, a[1] - 4, a[2] - 4, a[0] + 4, a[1] + 4, a[2] + 4, M.IN_METAL);
    g.box(b[0] - 2, b[1] - 2, b[2] - 2, b[0] + 2, b[1] + 2, b[2] + 2, M.IN_DARK);
    g.set(b[0], b[1] + 4, b[2], M.IN_GLOW_A);
  }
  meta.supports = supports;
  // forward wall opening to bridge passage
  g.clearBox(-29, 91, -232, 29, 149, -218);
  g.box(-33, 87, -234, -29, 153, -216, M.IN_METAL);
  g.box(29, 87, -234, 33, 153, -216, M.IN_METAL);
  g.box(-33, 149, -234, 33, 153, -216, M.IN_METAL);
  g.box(-33, 87, -234, 33, 91, -216, M.IN_METAL);

  // ---------- bridge passage tube ----------
  g.box(-38, 83, -262, 38, 157, -218, M.HULL_M);
  g.clearBox(-29, 91, -262, 29, 149, -218);
  g.box(-29, 91, -262, 29, 93, -218, M.IN_FLOOR);
  g.box(-29, 147, -262, 29, 149, -218, M.IN_DARK);
  g.box(-29, 93, -262, -27, 147, -218, M.IN_WALL);
  g.box(27, 93, -262, 29, 147, -218, M.IN_WALL);
  for (let z = -258; z < -218; z += 10) {
    g.box(-38, 83, z, 38, 87, z + 3, M.METAL);
    g.box(-30, 145, z, 30, 147, z + 2, M.IN_GLOW_W);
  }

  // ---------- bridge void ----------
  g.clearBox(-65, 90, -388, 65, 150, -262);
  g.box(-65, 90, -388, 65, 92, -262, M.IN_FLOOR);
  g.box(-65, 148, -388, 65, 150, -262, M.IN_DARK);
  for (let z = -384; z < -264; z += 4) { g.set(-10, 93, z, M.IN_GLOW_W); g.set(10, 93, z, M.IN_GLOW_W); }
  for (let z = -384; z < -262; z += 16) g.box(-65, 144, z, 65, 148, z + 3, M.IN_METAL);
  for (let z = -384; z < -264; z += 6) {
    g.box(-32, 147, z, -28, 148, z + 2, M.IN_GLOW_W);
    g.box(28, 147, z, 32, 148, z + 2, M.IN_GLOW_W);
  }
  g.box(-65, 92, -388, -63, 148, -262, M.IN_WALL);
  g.box(63, 92, -388, 65, 148, -262, M.IN_WALL);
  for (let z = -380; z < -266; z += 24) {
    for (const side of [1, -1]) {
      g.box(side > 0 ? 61 : -63, 110, z, side > 0 ? 63 : -61, 134, z + 14, M.IN_DARK);
      const scr = (z / 24) % 2 === 0 ? M.SCREEN : M.IN_DARK;
      g.box(side > 0 ? 60 : -62, 112, z + 2, side > 0 ? 61 : -60, 132, z + 12, scr);
    }
  }
  for (let z = -378; z < -268; z += 16) {
    for (const side of [1, -1]) {
      const x0 = side > 0 ? 44 : -64;
      g.box(x0, 92, z, x0 + 20, 100, z + 12, M.IN_DARK);
      g.box(x0 + 2, 100, z + 1, x0 + 18, 101, z + 11, M.SCREEN);
      g.box(x0, 100, z, x0 + 20, 102, z + 1, M.IN_METAL);
    }
  }
  for (let z = -372; z < -268; z += 32) {
    for (const side of [1, -1]) {
      const x0 = side > 0 ? 46 : -62;
      g.box(x0, 124, z, x0 + 16, 142, z + 2, M.IN_DARK);
      g.box(x0 + 2, 127, z + 2, x0 + 14, 139, z + 3, M.SCREEN);
      g.box(x0 + 6, 142, z, x0 + 8, 148, z + 2, M.IN_METAL);
    }
  }
  // command center dais
  g.cylY(0, -325, 92, 95, 26, M.IN_DARK);
  g.cylY(0, -325, 95, 98, 18, M.IN_METAL);
  g.cylY(0, -325, 98, 103, 10, M.IN_DARK);
  g.cylY(0, -325, 103, 104, 9, M.SCREEN, 6);
  meta.holoCenter = [0, 106, -325];
  // window opening through the front wall (open observation blister)
  g.clearBox(-58, 95, -403, 58, 145, -387);
  // window interior frame + mullions
  g.box(-65, 90, -390, 65, 95, -388, M.IN_METAL);
  g.box(-65, 145, -390, 65, 150, -388, M.IN_METAL);
  for (let x = -58; x <= 58; x += 16) g.box(x, 95, -392, x + 2, 145, -388, M.IN_METAL);
  g.box(-58, 143, -392, 58, 145, -388, M.IN_METAL);
  // aft wall with passage opening
  g.box(-65, 90, -262, 65, 150, -260, M.IN_WALL);
  g.clearBox(-29, 91, -263, 29, 149, -259);
  g.box(-33, 87, -264, -29, 153, -258, M.IN_METAL);
  g.box(29, 87, -264, 33, 153, -258, M.IN_METAL);
  g.box(-33, 149, -264, 33, 153, -258, M.IN_METAL);

  // ---------- meta ----------
  meta.shield = { center: [0, 45, 0], radii: [235, 245, 645] };
  meta.length = 1180;
  meta.hangarOpening = { center: [153, -70, 365], inside: [90, -70, 400] };
  meta.bridgeWindow = [0, 120, -389];
  // interior volumes (for indoor lighting flag on exposed hull faces)
  meta.interiorBoxes = [
    [39, -102, 180, 139, -40, 520],
    [59, -102, -220, 141, -40, 180],
    [49, -102, -216, 145, -36, -178],
    [-126, -40, -220, 126, 210, 30],
    [-31, 89, -264, 31, 151, -216],
    [-67, 88, -392, 67, 152, -260],
  ];

  return { grid: g, meta };
}

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

// ============================================================
// Escort (close guard): compact, thick, layered blades. ~171 long.
export function buildEscort(lod = false) {
  const g = new VoxelGrid();
  const rand = rng(777 + (lod ? 1 : 0));
  const meta = { engines: [], turrets: [] };
  g.box(-20, -16, -70, 20, 16, 70, M.HULL_L);
  g.box(-16, 16, -64, 16, 22, 60, M.HULL_M);
  for (const z of [-60, -30, 0, 30, 60]) {
    g.box(-26, -20, z - 2, 26, 20, z + 2, M.HULL_M);
    g.box(-26, 20, z - 2, 26, 23, z + 2, M.HULL_D);
    for (let x = -24; x <= 24; x += 8) g.set(x, 23, z, M.METAL);
    // blade tips extend past the hull sides
    for (const side of [1, -1]) {
      g.box(side > 0 ? 26 : -30, -14, z - 1, side > 0 ? 30 : -26, 14, z + 1, M.HULL_D);
      g.set(side * 29, 14, z, M.GLOW_C);
    }
  }
  for (const side of [1, -1]) {
    g.box(side > 0 ? 6 : -16, -8, -95, side > 0 ? 16 : -6, 8, -70, M.HULL_L);
    g.box(side > 0 ? 8 : -14, 8, -92, side > 0 ? 14 : -8, 10, -70, M.HULL_M);
    g.set(side * 11, 0, -96, M.GLOW_A);
    g.set(side * 11, 0, -95, M.GLOW_A);
  }
  g.box(-6, -6, -88, 6, 6, -70, M.DEEP);
  for (let z = -86; z < -72; z += 4) g.set(0, 0, z, M.GLOW_A);
  for (const z of [-30, 25]) {
    g.cylY(0, z, 22, 26, 6, M.HULL_D);
    g.box(-5, 26, z - 5, 5, 31, z + 5, M.HULL_M);
    // barrels are a separate traversing mesh (buildCiwsTurret); keep mount + meta
    for (const side of [1, -1]) {
      meta.turrets.push({ muzzle: [side * 2.5, 31, z - 18], dir: norm3(side * 0.08, 0.12, -1), base: [0, 26, z], mount: true });
    }
    g.set(0, 32, z, M.GLOW_C);
  }
  for (const side of [1, -1]) {
    g.box(side > 0 ? 20 : -30, -6, -20, side > 0 ? 30 : -20, 6, 20, M.HULL_D);
    for (let z = -16; z < 20; z += 6) g.set(side * 29, 5, z, M.GLOW_C);
  }
  g.box(-6, -26, -40, 6, -16, 40, M.HULL_M);
  g.box(-3, -26, -36, 3, -22, 36, M.HULL_D);
  // ---- sculpted stern: tapered engine block with housings and fins ----
  g.box(-20, -16, 70, 20, 16, 76, M.HULL_M);           // stern plate
  g.box(-14, -10, 76, 14, 10, 82, M.HULL_D);           // tapered tail
  g.box(-8, -6, 82, 8, 6, 86, M.HULL_M);
  for (const side of [1, -1]) {
    // tail fins sweeping back
    g.box(side > 0 ? 14 : -22, -2, 66, side > 0 ? 22 : -14, 2, 84, M.HULL_D);
    g.box(side > 0 ? 20 : -24, -1, 74, side > 0 ? 24 : -20, 1, 86, M.METAL);
    g.set(side * 22, 2, 84, M.GLOW_C);
    // engine housings protruding from the stern plate
    const x = side * 10;
    g.cylZ(x, 0, 74, 84, 8, M.HULL_D, 5);
    g.cylZ(x, 0, 82, 85, 9, M.METAL, 5);
    g.cylZ(x, 0, 80, 84, 5, M.DEEP, 2.5);
    g.cylZ(x, 0, 83, 85, 4, M.GLOW_AH, 1.5);
    meta.engines.push({ pos: [x, 0, 86], r: 4 });
  }
  // stern rim lights + panel lines
  for (let x = -18; x <= 18; x += 6) g.set(x, 16, 76, M.GLOW_C);
  g.box(-20, -16, 75, 20, -14, 76, M.DEEP);
  // dorsal tail fin between the engines (breaks rear symmetry)
  g.box(-3, 16, 58, 3, 30, 86, M.HULL_M);
  g.box(-1, 30, 62, 1, 36, 84, M.METAL);
  g.set(0, 37, 83, M.GLOW_C);
  for (let z = 62; z < 86; z += 6) g.set(3, 24, z, M.GLOW_A);
  if (!lod) {
    platesOnSide(g, -70, 70, 20, -14, 14, rand, 0.5, 1, M.HULL_M, M.HULL_D);
    platesOnSide(g, -70, 70, -20, -14, 14, rand, 0.5, -1, M.HULL_M, M.HULL_D);
    platesOnTop(g, -64, 60, 16, 22, rand, 0.5, M.HULL_L, M.HULL_D);
  }
  for (let z = -60; z <= 60; z += 40) { g.set(20, 16, z, M.GLOW_C); g.set(-20, 16, z, M.GLOW_C); }
  meta.shield = { center: [0, 0, -10], radii: [42, 36, 100] };
  meta.length = 171;
  return { grid: g, meta };
}

// ============================================================
// Vanguard: long, sleek, missile pods. ~221 long.
export function buildVanguard(lod = false) {
  const g = new VoxelGrid();
  const rand = rng(999 + (lod ? 1 : 0));
  const meta = { engines: [], missileTubes: [] };
  g.box(-12, -10, -90, 12, 10, 90, M.HULL_L);
  g.box(-8, 10, -84, 8, 15, 80, M.HULL_M);
  for (const side of [1, -1]) {
    g.box(side > 0 ? 3 : -10, -5, -125, side > 0 ? 10 : -3, 5, -90, M.HULL_L);
    g.box(side > 0 ? 5 : -8, 5, -120, side > 0 ? 8 : -5, 7, -90, M.HULL_M);
    g.set(side * 6, 0, -126, M.GLOW_A);
  }
  g.box(-3, -3, -118, 3, 3, -90, M.DEEP);
  for (let z = -116; z < -92; z += 4) g.set(0, 0, z, M.GLOW_A);
  for (const side of [1, -1]) {
    for (const zc of [-10, 40]) {
      const x0 = side > 0 ? 14 : -30, x1 = side > 0 ? 30 : -14;
      g.box(x0, -8, zc - 20, x1, 8, zc + 20, M.HULL_M);
      g.box(x0, 8, zc - 20, x1, 11, zc + 20, M.HULL_D);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        const tx = side > 0 ? 18 + c * 5 : -22 - c * 5;
        const ty = -4 + r * 7;
        g.box(tx - 1, ty - 1, zc - 22, tx + 1, ty + 1, zc - 20, M.DEEP);
        g.set(tx, ty, zc - 21, M.GLOW_A);
        meta.missileTubes.push({ pos: [tx, ty, zc - 22], dir: norm3(side * 0.25, 0.05, -1) });
      }
      g.box(side > 0 ? 30 : -34, -2, zc - 6, side > 0 ? 34 : -30, 2, zc + 34, M.HULL_D);
      for (let z = zc; z < zc + 32; z += 8) g.set(side * 33, 2, z, M.GLOW_C);
    }
  }
  g.box(-4, 15, -60, 4, 20, 60, M.HULL_M);
  for (let z = -56; z < 60; z += 16) g.set(0, 21, z, M.GLOW_C);
  g.cylZ(0, 0, 84, 94, 10, M.HULL_D, 6);
  g.cylZ(0, 0, 90, 94, 6, M.GLOW_AH, 3);
  g.cylZ(0, 0, 93, 95, 10, M.METAL, 6);
  meta.engines.push({ pos: [0, 0, 96], r: 6 });
  for (const side of [1, -1]) {
    g.cylZ(side * 8, -6, 86, 92, 5, M.HULL_D, 2.5);
    g.cylZ(side * 8, -6, 90, 92, 2.5, M.GLOW_A, 1);
    meta.engines.push({ pos: [side * 8, -6, 93], r: 2.5 });
  }
  if (!lod) {
    platesOnSide(g, -90, 90, 12, -8, 8, rand, 0.45, 1, M.HULL_M, M.HULL_D);
    platesOnSide(g, -90, 90, -12, -8, 8, rand, 0.45, -1, M.HULL_M, M.HULL_D);
    platesOnTop(g, -84, 80, 8, 15, rand, 0.4, M.HULL_L, M.HULL_D);
  }
  for (let z = -80; z <= 80; z += 20) { g.set(12, 10, z, M.GLOW_C); g.set(-12, 10, z, M.GLOW_C); }
  meta.shield = { center: [0, 0, -15], radii: [48, 30, 125] };
  meta.length = 221;
  return { grid: g, meta };
}

// ============================================================
// Small craft: dart with notched fork nose. ~35 long.
export function buildCraft() {
  const g = new VoxelGrid();
  const meta = { engines: [] };
  g.box(-4, -3, -12, 4, 3, 12, M.CRAFT_L);
  g.box(-3, 3, -8, 3, 5, 6, M.CRAFT_D);
  for (const side of [1, -1]) {
    g.box(side > 0 ? 1 : -4, -2, -18, side > 0 ? 4 : -1, 2, -12, M.CRAFT_L);
    g.set(side * 2, 0, -19, M.GLOW_A);
  }
  g.box(-1, -1, -16, 1, 1, -12, M.DEEP);
  g.box(-2, 3, -6, 2, 4, -2, M.GLOW_C);
  for (const side of [1, -1]) {
    g.box(side > 0 ? 4 : -9, -1, -2, side > 0 ? 9 : -4, 1, 6, M.CRAFT_D);
    g.set(side * 8, 1, 5, M.GLOW_C);
    g.set(side * 8, 1, -1, M.GLOW_C);
  }
  g.box(-2, -2, 12, 2, 2, 14, M.CRAFT_D);
  g.box(-1, -1, 14, 1, 1, 15, M.GLOW_AH);
  meta.engines.push({ pos: [0, 0, 16], r: 1.5 });
  meta.shield = { center: [0, 0, 0], radii: [12, 8, 20] };
  meta.length = 35;
  return { grid: g, meta };
}

// ============================================================
// CIWS turret (separate mesh so it can traverse). Built at origin, barrels toward -Z.
export function buildCiwsTurret() {
  const g = new VoxelGrid();
  g.cylY(0, 0, -3, 1, 6, M.HULL_D);            // base ring
  g.box(-5, 1, -5, 5, 6, 5, M.HULL_M);          // cup
  g.box(-4, 6, -4, 4, 8, 4, M.HULL_D);          // top plate
  for (const side of [1, -1]) {
    // twin barrels toward -Z
    for (let i = 0; i <= 14; i++) {
      const bz = -5 - i;
      g.box(side * 2 - 1, 4, bz, side * 2 + 1, 6, bz, M.METAL);
    }
    g.box(side * 2 - 1, 4, -20, side * 2 + 1, 6, -19, M.GLOW_A); // muzzle glow
  }
  g.set(0, 9, 0, M.GLOW_C);
  return { grid: g, meta: { muzzleLocal: [[2, 5, -20], [-2, 5, -20]] } };
}

// ============================================================
// Missile: small cylinder with fins. ~16 long.
export function buildMissile() {
  const g = new VoxelGrid();
  g.cylZ(0, 0, -7, 5, 2, M.MISSILE);
  g.box(-1, -1, 5, 1, 1, 7, M.GLOW_AH);
  g.box(-3, -1, -7, 3, 1, -5, M.HULL_D);
  g.box(-1, -3, -7, 1, 3, -5, M.HULL_D);
  g.set(0, 0, -8, M.GLOW_C);
  return { grid: g, meta: { length: 16 } };
}

// ============================================================
// Reactor ring (separate mesh so it can rotate). Built centered at origin.
export function buildReactorRing(radius, tube, seed) {
  const g = new VoxelGrid();
  const seg = Math.max(32, Math.round(radius * 1.6));
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const steps = Math.max(3, Math.round((a1 - a0) * radius * 2.2));
    for (let s = 0; s <= steps; s++) {
      const a = a0 + (a1 - a0) * s / steps;
      const cx = Math.cos(a) * radius, cz = Math.sin(a) * radius;
      // dark metal torus with occasional bright energy segments
      const glow = (i % 4 === 0);
      g.sphere(cx, 0, cz, tube, glow ? M.CORE_GLOW : M.RING_BODY);
    }
  }
  // inner thin glow ring
  for (let i = 0; i < seg * 2; i++) {
    const a = i / (seg * 2) * Math.PI * 2;
    g.set(Math.round(Math.cos(a) * (radius - tube - 3)), 0, Math.round(Math.sin(a) * (radius - tube - 3)), M.IN_GLOW_W);
  }
  // connection nodes
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    g.box(Math.cos(a) * radius - 3, -4, Math.sin(a) * radius - 3, Math.cos(a) * radius + 3, 4, Math.sin(a) * radius + 3, M.RING_BODY);
    g.set(Math.round(Math.cos(a) * radius), 5, Math.round(Math.sin(a) * radius), M.IN_GLOW_W);
  }
  return { grid: g, meta: { radius } };
}

// ============================================================
// Corridor mechanism arm (animated open/close). Built at origin, extends +X.
export function buildMechArm() {
  const g = new VoxelGrid();
  g.box(0, -2, -2, 20, 2, 2, M.IN_METAL);
  g.box(0, -3, -3, 4, 3, 3, M.IN_DARK);
  g.box(8, -3, -3, 11, 3, 3, M.IN_DARK);
  g.box(20, -2, -2, 24, 2, 2, M.IN_GLOW_A);
  g.box(24, -1, -1, 26, 1, 1, M.IN_GLOW_W);
  return { grid: g, meta: { length: 26 } };
}

// ============================================================
// Energy block for corridor slots
export function buildEnergyBlock() {
  const g = new VoxelGrid();
  g.box(-2, -2, -3, 2, 2, 3, M.IN_METAL);
  g.box(-1, -1, -2, 1, 1, 2, M.IN_GLOW_A);
  return { grid: g, meta: {} };
}
