// Original fleet designs: all hard structures are assembled from cuboids on one
// integer voxel grid (1 unit = 1 voxel). Light effects live in the FX system.
import { MeshBuilder, DynBatch } from './engine.js';
import { C, mixC, clamp, lerp, smoothstep, RNG, hash1, V, m4T, m4Rx, m4Ry, m4Rz, m4TRS, m4Chain, m4Mul, TAU } from './math.js';

export const PAL = {
  shell: C('#7e97aa'),
  shellHi: C('#a8bdcb'),
  shell2: C('#587286'),
  steel: C('#3c5569'),
  steelDark: C('#293e51'),
  deep: C('#152434'),
  deep2: C('#0a131d'),
  black: C('#070e16'),
  gold: C('#b58346'),
  goldHi: C('#d8ac6a'),
  goldDark: C('#614a2d'),
  amber: C('#ff983d'),
  amberHi: C('#ffd79a'),
  cyan: C('#55e8ff'),
  cyanSoft: C('#9befff'),
  cyanDeep: C('#1d8fb8'),
  white: C('#e9f3f6'),
  red: C('#ff5b43'),
  violet: C('#9b85ff'),
  windowWarm: C('#ffc982'),
  glass: C('#143242'),
  rockA: C('#585d63'),
  rockB: C('#6c5f53'),
  rockC: C('#7e776e'),
  rockD: C('#434d58'),
  rockLight: C('#998d7e'),
  rockDeep: C('#2a3139'),
  interiorWall: C('#1b2b3c'),
  interiorMid: C('#31495e'),
  interiorLight: C('#6f8da3'),
  interiorFloor: C('#162432'),
};

// ---------------------------------------------------------------------------
// Ship builders
// ---------------------------------------------------------------------------
export function buildFlagship() {
  const m = new MeshBuilder();
  const P = PAL;

  // Stern engine housing and main structural core.
  m.box(0, 2, -445, 176, 82, 122, P.deep, 0, 0.55, 0.42);
  m.box(0, 12, -430, 184, 62, 96, P.shell2, 0, 0.5, 0.48);
  m.box(0, 40, -440, 136, 16, 80, P.shell, 0, 0.4, 0.5);
  m.box(0, 4, -502, 190, 92, 38, P.deep2, 0, 0.6, 0.4);
  m.box(0, 6, -522, 150, 76, 14, P.steelDark, 0, 0.55, 0.42);
  m.box(0, -2, -90, 132, 70, 790, P.deep2, 0, 0.55, 0.46);
  m.box(0, 26, -105, 96, 22, 720, P.steelDark, 0, 0.5, 0.46);
  // Stern horizontal armor blade fins.
  for (const s of [-1, 1]) {
    m.box(s * 100, 32, -430, 24, 52, 104, P.shell2, 0, 0.45, 0.5);
    m.box(s * 116, 50, -446, 14, 28, 68, P.shell, 0, 0.4, 0.5);
    m.box(s * 112, -36, -444, 26, 18, 118, P.steel, 0, 0.55, 0.44);
    m.box(s * 128, -38, -470, 12, 10, 62, P.goldDark, 0, 0.65, 0.4);
    m.box(s * 135, 28, -440, 4, 3, 58, P.cyan, 0.55, 0.1, 0.4);
    m.box(s * 108, 60, -452, 3, 10, 26, P.amber, 0.8, 0.1, 0.4);
    // Tall swept-back antenna blades above the engines.
    m.box(s * 72, 68, -440, 7, 42, 34, P.steel, 0, 0.6, 0.4);
    m.box(s * 72, 91, -447, 5, 14, 18, P.shell2, 0, 0.5, 0.45);
    m.box(s * 72, 101, -451, 3, 5, 6, P.amber, 1, 0.05, 0.4);
    // Grey panel breaks along the upper stern shoulders.
    m.box(s * 78, 48, -396, 28, 7, 38, P.shell, 0, 0.4, 0.52);
    m.box(s * 82, 36, -362, 15, 20, 26, P.deep, 0, 0.6, 0.42);
    m.box(s * 90, 36, -360, 2.4, 2.2, 18, P.gold, 0.15, 0.7, 0.3);
  }

  // Main armour segments (dark core + layered top/side/bottom shell plates).
  const segs = [
    { z: -396, len: 72, w: 114, h: 52, y: 2, top: P.shell2 },
    { z: -326, len: 68, w: 140, h: 64, y: 2, top: P.shell },
    { z: -256, len: 68, w: 158, h: 74, y: 2, top: P.shell2 },
    { z: -184, len: 70, w: 174, h: 80, y: 3, top: P.shell },
    { z: -110, len: 72, w: 184, h: 85, y: 3, top: P.shell },
    { z: -35, len: 74, w: 188, h: 88, y: 3, top: P.shell2 },
    { z: 41, len: 74, w: 180, h: 84, y: 2, top: P.shell },
    { z: 115, len: 72, w: 160, h: 74, y: 1, top: P.shell2 },
    { z: 186, len: 68, w: 132, h: 62, y: 0, top: P.shell },
    { z: 252, len: 62, w: 106, h: 50, y: 0, top: P.shell2 },
    { z: 310, len: 54, w: 86, h: 42, y: 0, top: P.shell },
  ];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const dark = i % 2 ? P.deep : P.steelDark;
    m.box(0, s.y, s.z, s.w * 0.92, s.h * 0.86, s.len, dark, 0, 0.55, 0.44);
    // Broad crown plate with a narrower upper tier.
    m.box(0, s.y + s.h * 0.35, s.z, s.w * 0.96, s.h * 0.27, s.len - 4, s.top, 0, 0.34, 0.52);
    m.box(0, s.y + s.h * 0.5, s.z + 1, s.w * 0.76, s.h * 0.12, s.len - 16, P.shell, 0, 0.33, 0.5);
    m.box(0, s.y + s.h * 0.5 + 5, s.z + 2, s.w * 0.44, 3.5, s.len - 26, P.shellHi, 0, 0.4, 0.44);
    // Side plates, inset channels, gold trim, window slits.
    for (const sg of [-1, 1]) {
      m.box(sg * s.w * 0.445, s.y + s.h * 0.08, s.z, s.w * 0.11, s.h * 0.54, s.len - 6, s.top, 0, 0.38, 0.52);
      m.box(sg * (s.w * 0.5 + 0.9), s.y + s.h * 0.05, s.z, 2.8, s.h * 0.2, s.len - 18, P.deep2, 0, 0.6, 0.4);
      m.box(sg * (s.w * 0.5 + 1.6), s.y + s.h * 0.24, s.z, 2.2, 2.4, s.len - 12, P.gold, 0.1, 0.7, 0.32);
      m.box(sg * (s.w * 0.5 + 2.0), s.y - s.h * 0.07, s.z, 1.8, s.h * 0.22, s.len - 28, P.deep, 0, 0.62, 0.4);
      // Dark recessed strips break up the broad crown plates and side armour.
      m.box(sg * s.w * 0.30, s.y + s.h * 0.5 + 6.0, s.z + 2, s.w * 0.11, 2.4, s.len * 0.56, P.steelDark, 0, 0.5, 0.44);
      m.box(sg * s.w * 0.30, s.y + s.h * 0.5 + 7.3, s.z + 2, s.w * 0.055, 1.0, s.len * 0.38, P.deep, 0, 0.56, 0.4);
      m.box(sg * (s.w * 0.5 + 2.5), s.y + s.h * 0.02, s.z - s.len * 0.16, 2.2, s.h * 0.3, s.len * 0.36, P.deep, 0, 0.56, 0.42);
      m.box(sg * (s.w * 0.5 + 3.7), s.y + s.h * 0.05, s.z - s.len * 0.16, 1.4, 2.2, s.len * 0.22, P.gold, 0.08, 0.7, 0.34);
      // Navigation / interior window lights.
      const nWin = 2 + (i % 3);
      for (let k = 0; k < nWin; k++) {
        const wz = s.z - (s.len * 0.32) + (k * s.len * 0.64) / Math.max(1, nWin - 1);
        m.box(sg * (s.w * 0.5 + 2.9), s.y + s.h * 0.12, wz, 1.7, 2.3, 5.5 + (k % 2) * 2, (i + k) % 4 === 0 ? P.amber : P.cyan, 0.85, 0.05, 0.4);
      }
      // Lower shoulder blocks add thickness to the silhouette.
      m.box(sg * s.w * 0.36, s.y - s.h * 0.39, s.z, s.w * 0.19, s.h * 0.2, s.len - 10, P.steel, 0, 0.5, 0.48);
      m.box(sg * s.w * 0.33, s.y - s.h * 0.49, s.z, s.w * 0.28, 5, s.len - 18, P.shell2, 0, 0.42, 0.5);
    }
    // Bottom armour.
    m.box(0, s.y - s.h * 0.43, s.z, s.w * 0.72, s.h * 0.15, s.len - 8, P.steelDark, 0, 0.55, 0.46);
    m.box(0, s.y - s.h * 0.52, s.z, s.w * 0.4, s.h * 0.1, s.len - 16, P.shell2, 0, 0.4, 0.52);
    // Cross seam and warm accent between segments.
    m.box(0, s.y + s.h * 0.5 + 7, s.z + s.len * 0.5 + 4, s.w * 0.56, 2.6, 2.8, P.gold, 0.15, 0.72, 0.3);
    m.box(0, s.y + s.h * 0.34, s.z + s.len * 0.5 + 3.6, s.w * 0.64, 4.2, 2.2, P.deep2, 0, 0.55, 0.4);
    if (i === 4 || i === 6 || i === 8) {
      // Dorsal armor slabs with angled leading edge (stepped).
      m.box(0, s.y + s.h * 0.5 + 9, s.z + 6, s.w * 0.38, 5, s.len * 0.55, P.steel, 0, 0.42, 0.5);
      m.box(0, s.y + s.h * 0.5 + 14, s.z + 13, s.w * 0.25, 4.5, s.len * 0.32, P.shell, 0, 0.36, 0.52);
    }
  }

  // Ventral keel, ribs and exposed understructure.
  m.box(0, -53, -70, 56, 22, 640, P.deep, 0, 0.55, 0.42);
  m.box(0, -60, -80, 28, 10, 590, P.steelDark, 0, 0.55, 0.42);
  for (let z = -370; z <= 280; z += 52) {
    const t = (z + 370) / 650;
    const w = 86 + 56 * Math.sin(t * Math.PI);
    m.box(0, -48, z, w, 8, 11, P.steel, 0, 0.5, 0.46);
    m.box(0, -54, z + 12, w * 0.68, 11, 7, P.deep2, 0, 0.58, 0.42);
    if (Math.round((z + 370) / 52) % 2 === 0) {
      m.box(0, -59, z + 12, w * 0.26, 4, 7, P.goldDark, 0, 0.65, 0.4);
      m.box(0, -63, z + 12, 10, 1.8, 20, P.cyan, 0.6, 0.1, 0.4);
    }
    for (const sg of [-1, 1]) {
      m.box(sg * w * 0.4, -46, z, 7, 14, 24, P.deep, 0, 0.55, 0.42);
    }
  }
  // Ventral long trench rails.
  for (const sg of [-1, 1]) {
    m.box(sg * 68, -39, -66, 10, 15, 470, P.steelDark, 0, 0.5, 0.46);
    m.box(sg * 74, -40, -66, 3, 3, 440, P.gold, 0.08, 0.7, 0.34);
    m.box(sg * 59, -34, -66, 3, 4, 420, P.cyan, 0.45, 0.1, 0.4);
  }

  // Layered crescent side shells (the fleet motif).
  const petals = [
    { z: -304, baseX: 90, y: 17, len: 78, out: 34, lift: 13 },
    { z: -196, baseX: 99, y: 20, len: 86, out: 44, lift: 16 },
    { z: -88, baseX: 103, y: 22, len: 90, out: 50, lift: 18 },
    { z: 32, baseX: 98, y: 20, len: 86, out: 48, lift: 17 },
    { z: 236, baseX: 63, y: 12, len: 68, out: 36, lift: 12 },
    { z: 291, baseX: 43, y: 8, len: 44, out: 24, lift: 9 },
  ];
  for (const pt of petals) {
    for (const sg of [-1, 1]) {
      const s = sg;
      // Mounting body deep inside the hull.
      m.box(s * (pt.baseX + 2), pt.y - 11, pt.z, 24, 26, pt.len * 0.9, P.deep, 0, 0.58, 0.42);
      m.box(s * (pt.baseX + 8), pt.y - 15, pt.z + 2, 20, 11, pt.len * 0.72, P.deep2, 0, 0.6, 0.4);
      // Three overlapping shell plates, each stepped out and lifted.
      m.box(s * (pt.baseX + pt.out * 0.30), pt.y, pt.z + 3, 28, 12, pt.len, P.shell2, 0, 0.4, 0.5);
      m.box(s * (pt.baseX + pt.out * 0.62), pt.y + pt.lift * 0.55, pt.z + 8, 24, 9, pt.len * 0.8, P.shell, 0, 0.36, 0.5);
      m.box(s * (pt.baseX + pt.out * 0.9), pt.y + pt.lift, pt.z + 12, 16, 7, pt.len * 0.58, P.shellHi, 0, 0.36, 0.46);
      // Dark underside and gold leading trim.
      m.box(s * (pt.baseX + pt.out * 0.46), pt.y - 8, pt.z + 4, 34, 5, pt.len * 0.94, P.deep, 0, 0.6, 0.4);
      m.box(s * (pt.baseX + pt.out * 0.3 + 14.6), pt.y - 7, pt.z + 6, 2.6, 2.8, pt.len * 0.8, P.gold, 0.08, 0.72, 0.32);
      m.box(s * (pt.baseX + pt.out * 0.62 + 12.6), pt.y + pt.lift * 0.55 - 4.6, pt.z + 9, 2.2, 2.4, pt.len * 0.62, P.gold, 0.08, 0.72, 0.32);
      // Glowing exhaust/vent slit along the outer blade.
      m.box(s * (pt.baseX + pt.out * 0.62 + 9.2), pt.y + pt.lift * 0.55 + 4.2, pt.z + 12, 2.0, 2.2, pt.len * 0.42, P.cyan, 0.7, 0.05, 0.4);
      m.box(s * (pt.baseX + pt.out * 0.9 + 4.4), pt.y + pt.lift + 4, pt.z + 18, 10, 4, pt.len * 0.26, P.steel, 0, 0.5, 0.45);
      // Aft end-cap block.
      m.box(s * (pt.baseX + pt.out * 0.42), pt.y + 2, pt.z - pt.len * 0.45, 22, 18, 9, P.steel, 0, 0.5, 0.45);
      m.box(s * (pt.baseX + pt.out * 0.42), pt.y + 2, pt.z - pt.len * 0.45 - 4.2, 9, 4, 2.4, P.amber, 0.85, 0.05, 0.4);
    }
  }

  // Flagship bridge tower (dorsal citadel).
  m.box(0, 53, -22, 92, 13, 154, P.shell2, 0, 0.38, 0.5);
  m.box(0, 50, -22, 98, 7, 166, P.steelDark, 0, 0.52, 0.44);
  m.box(0, 65, -28, 70, 13, 120, P.shell, 0, 0.35, 0.5);
  m.box(0, 77, -34, 50, 12, 90, P.shell2, 0, 0.36, 0.5);
  m.box(0, 88, -38, 32, 10, 62, P.steel, 0, 0.42, 0.46);
  m.box(0, 97, -42, 18, 8, 36, P.deep, 0, 0.5, 0.42);
  m.box(0, 104, -47, 8, 7, 18, P.shell2, 0, 0.4, 0.46);
  // Citadel stepped prow cheeks.
  for (const sg of [-1, 1]) {
    m.box(sg * 32, 58, 58, 26, 10, 24, P.shell, 0, 0.36, 0.5);
    m.box(sg * 23, 69, 31, 22, 10, 20, P.goldDark, 0, 0.6, 0.4);
    m.box(sg * 18, 78, 10, 15, 8, 18, P.shell2, 0, 0.38, 0.48);
    // Window bands.
    m.box(sg * 35.4, 64, -48, 2.4, 3.0, 54, P.cyan, 0.85, 0.05, 0.38);
    m.box(sg * 25.4, 76, -56, 2.2, 2.6, 40, P.amber, 0.8, 0.05, 0.38);
    m.box(sg * 16.3, 87, -60, 2.0, 2.4, 24, P.cyan, 0.85, 0.05, 0.38);
    m.box(sg * 44, 56, -22, 5, 7, 116, P.deep, 0, 0.56, 0.42);
    // Buttress ribs to the deck.
    m.box(sg * 48, 44, -56, 16, 13, 22, P.steel, 0, 0.48, 0.46);
    m.box(sg * 53, 39, -76, 11, 18, 18, P.deep, 0, 0.56, 0.42);
    m.box(sg * 41, 48, 15, 12, 12, 18, P.goldDark, 0, 0.62, 0.4);
    // Sensor masts and beacons.
    m.box(sg * 13, 107, -44, 3.4, 24, 4, P.steel, 0, 0.55, 0.4);
    m.box(sg * 13, 120, -45, 5.5, 4, 5.5, P.shell2, 0, 0.45, 0.42);
    m.box(sg * 13, 124, -45, 2.8, 3, 2.8, P.amber, 1, 0.05, 0.4);
    m.box(sg * 22, 102, -58, 2.5, 16, 3, P.steel, 0, 0.55, 0.42);
    m.box(sg * 22, 111, -58, 3.2, 2.6, 3.2, P.cyan, 1, 0.05, 0.4);
  }
  // Bridge front panoramic slit and crown plate.
  m.box(0, 92, -8, 40, 4, 3, P.cyan, 0.95, 0.05, 0.38);
  m.box(0, 83, -2, 52, 8, 14, P.shell, 0, 0.35, 0.5);
  m.box(0, 60, 54, 48, 7, 18, P.shell2, 0, 0.38, 0.48);
  m.box(0, 55, 60, 60, 5, 6, P.gold, 0.12, 0.7, 0.32);

  // Dorsal stepped ridge modules along the spine.
  const ridges = [
    { z: -320, w: 62, h: 15, l: 56, c: P.shell2 },
    { z: -235, w: 52, h: 12, l: 46, c: P.shell },
    { z: 150, w: 56, h: 13, l: 48, c: P.shell2 },
    { z: 215, w: 44, h: 11, l: 38, c: P.steel },
    { z: 270, w: 34, h: 9, l: 30, c: P.shell },
  ];
  for (const r of ridges) {
    m.box(0, 48, r.z, r.w, 7, r.l, P.deep, 0, 0.55, 0.42);
    m.box(0, 48 + 5 + r.h * 0.5, r.z + 2, r.w * 0.84, r.h, r.l * 0.82, r.c, 0, 0.37, 0.5);
    m.box(0, 48 + 5 + r.h + 3, r.z + 4, r.w * 0.45, 4.5, r.l * 0.48, P.shellHi, 0, 0.36, 0.48);
    m.box(0, 48 + 5 + r.h * 0.5, r.z + 3, 3.0, 2.4, r.l * 0.66, P.cyan, 0.62, 0.05, 0.4);
    for (const sg of [-1, 1]) {
      m.box(sg * r.w * 0.42, 48 + 4 + r.h * 0.35, r.z, 4.5, 5, r.l * 0.7, P.steelDark, 0, 0.52, 0.44);
      m.box(sg * (r.w * 0.42 + 2.5), 48 + 4 + r.h * 0.35, r.z, 1.9, 2.1, r.l * 0.5, P.gold, 0.05, 0.7, 0.32);
    }
  }

  // Split bow prongs, stepped outward into a crescent fork.
  const prong = [
    { x: 62, y: 0, z: 338, sx: 62, sy: 46, sz: 58, c: P.shell2 },
    { x: 80, y: 2, z: 386, sx: 58, sy: 44, sz: 58, c: P.shell },
    { x: 97, y: 5, z: 432, sx: 52, sy: 40, sz: 54, c: P.shell2 },
    { x: 115, y: 8, z: 474, sx: 44, sy: 34, sz: 48, c: P.shell },
    { x: 133, y: 12, z: 511, sx: 34, sy: 27, sz: 38, c: P.shell2 },
    { x: 149, y: 16, z: 540, sx: 24, sy: 20, sz: 28, c: P.shell },
    { x: 162, y: 19, z: 559, sx: 15, sy: 12, sz: 17, c: P.steel },
    { x: 171, y: 21, z: 571, sx: 8, sy: 6, sz: 8, c: P.goldHi },
  ];
  for (const sg of [-1, 1]) {
    for (let i = 0; i < prong.length; i++) {
      const p = prong[i];
      const px = sg * p.x;
      // Core, top shell, underside.
      m.box(px, p.y, p.z, p.sx, p.sy, p.sz, p.c, 0, 0.4, 0.5);
      m.box(px, p.y + p.sy * 0.5 + 2, p.z + 2, p.sx * 0.82, 6, p.sz * 0.86, i % 2 ? P.shell : P.shellHi, 0, 0.35, 0.5);
      m.box(px, p.y - p.sy * 0.5 - 2, p.z, p.sx * 0.82, 5, p.sz * 0.9, P.deep, 0, 0.58, 0.42);
      // Inner gold spar and outer dark channel.
      m.box(sg * (p.x - p.sx * 0.44), p.y + 1, p.z, 4, p.sy * 0.56, p.sz * 0.88, P.gold, 0.08, 0.72, 0.32);
      m.box(sg * (p.x - p.sx * 0.47), p.y - 3, p.z, 2.2, p.sy * 0.2, p.sz * 0.68, P.deep2, 0, 0.6, 0.4);
      m.box(sg * (p.x + p.sx * 0.43), p.y - 2, p.z, 5, p.sy * 0.44, p.sz * 0.8, P.shell2, 0, 0.42, 0.48);
      m.box(sg * (p.x + p.sx * 0.5 + 1.0), p.y + 1, p.z, 2.2, 2.3, p.sz * 0.7, P.cyan, 0.75, 0.05, 0.38);
      if (i < 5) {
        // Secondary stepped blade lifting above the main prong.
        m.box(sg * (p.x + p.sx * 0.38 + 6), p.y + p.sy * 0.5 + 10, p.z + 5, 14 - i, 10, p.sz * 0.72, P.shell2, 0, 0.4, 0.48);
        m.box(sg * (p.x + p.sx * 0.38 + 7), p.y + p.sy * 0.5 + 16, p.z + 8, 9 - i, 4, p.sz * 0.46, P.shell, 0, 0.38, 0.48);
      }
      if (i >= 2 && i <= 4) {
        m.box(sg * (p.x - p.sx * 0.35), p.y + p.sy * 0.5 + 5.5, p.z + 1, 6, 3.2, p.sz * 0.5, P.amber, 0.82, 0.05, 0.4);
      }
    }
    // Shoulder root fairing joining the prongs to the main hull.
    m.box(sg * 70, 5, 318, 78, 58, 78, P.shell2, 0, 0.4, 0.5);
    m.box(sg * 74, 34, 322, 58, 12, 66, P.shell, 0, 0.35, 0.5);
    // Layered crown armor, dark service pockets and trim over the forward shoulder.
    m.box(sg * 68, 42.5, 320, 40, 5, 48, P.shell2, 0, 0.36, 0.5);
    m.box(sg * 68, 46.5, 322, 21, 4, 30, P.steelDark, 0, 0.5, 0.44);
    m.box(sg * 68, 49.0, 324, 8, 2.4, 18, P.gold, 0.1, 0.7, 0.34);
    m.box(sg * 90, 38.5, 322, 11, 5, 34, P.steel, 0, 0.46, 0.44);
    m.box(sg * 70, 13, 291, 82, 11, 5, P.steelDark, 0, 0.48, 0.44);
    m.box(sg * 70, 9, 345, 82, 8, 5, P.deep, 0, 0.54, 0.42);
    m.box(sg * 110.8, 9, 316, 2.4, 26, 42, P.deep, 0, 0.56, 0.42);
    m.box(sg * 112.0, 20, 316, 1.8, 2.4, 33, P.cyan, 0.62, 0.05, 0.4);
    m.box(sg * 112.0, 3, 316, 1.6, 2.0, 25, P.gold, 0.08, 0.7, 0.34);
    m.box(sg * 81, 0, 316, 54, 44, 48, P.deep, 0, 0.55, 0.42);
    m.box(sg * 92, 22, 338, 28, 8, 42, P.steel, 0, 0.5, 0.45);
    m.box(sg * 92, 27, 340, 11, 4, 28, P.gold, 0.08, 0.7, 0.32);
    m.box(sg * 102, 38, 352, 10, 6, 24, P.shell, 0, 0.4, 0.48);
    m.box(sg * 86, -29, 350, 42, 8, 44, P.steelDark, 0, 0.55, 0.44);
    m.box(sg * 108, 8, 378, 5, 5, 30, P.cyan, 0.6, 0.05, 0.4);
  }

  // Central beam cannon: broad root, long segmented barrel, stepped muzzle.
  m.box(0, 2, 316, 94, 58, 64, P.deep, 0, 0.58, 0.42);
  m.box(0, 29, 318, 76, 12, 56, P.shell2, 0, 0.4, 0.48);
  m.box(0, 2, 360, 70, 48, 48, P.steel, 0, 0.5, 0.44);
  m.box(0, 26, 362, 58, 8, 40, P.shell, 0, 0.36, 0.48);
  for (const sg of [-1, 1]) {
    m.box(sg * 44, 2, 348, 22, 30, 34, P.goldDark, 0, 0.62, 0.4);
    m.box(sg * 54, 2, 346, 7, 14, 30, P.shell2, 0, 0.4, 0.48);
    m.box(sg * 48, 15, 362, 3, 3, 38, P.gold, 0.08, 0.72, 0.3);
    m.box(sg * 36, 13, 385, 3, 5, 20, P.amber, 0.75, 0.05, 0.4);
  }
  const barrel = [
    { z: 421, len: 38, w: 52, h: 42, c: P.shell2 },
    { z: 457, len: 30, w: 46, h: 38, c: P.steel },
    { z: 487, len: 30, w: 40, h: 35, c: P.shell2 },
    { z: 517, len: 30, w: 36, h: 32, c: P.steel },
    { z: 546, len: 28, w: 32, h: 29, c: P.shell2 },
    { z: 572, len: 24, w: 29, h: 27, c: P.deep },
    { z: 598, len: 24, w: 26, h: 24, c: P.steel },
  ];
  for (let i = 0; i < barrel.length; i++) {
    const b = barrel[i];
    m.box(0, 0, b.z, b.w, b.h, b.len, b.c, 0, 0.46, 0.46);
    m.box(0, b.h * 0.5 + 2, b.z, b.w * 0.72, 4.4, b.len - 5, i % 2 ? P.shell : P.shellHi, 0, 0.35, 0.48);
    m.box(0, -b.h * 0.5 - 1.6, b.z, b.w * 0.7, 4, b.len - 5, P.deep, 0, 0.58, 0.42);
    // Recessed glow rails and stepped gold collars.
    m.box(0, b.h * 0.5 + 4.8, b.z, 9, 2.6, b.len * 0.64, P.cyan, 0.78, 0.05, 0.38);
    m.box(b.w * 0.5 + 1.6, 0, b.z, 2.4, 5.0, b.len * 0.62, P.cyan, 0.62, 0.05, 0.4);
    m.box(-b.w * 0.5 - 1.6, 0, b.z, 2.4, 5.0, b.len * 0.62, P.cyan, 0.62, 0.05, 0.4);
    if (i < barrel.length - 1) {
      const n = barrel[i + 1];
      m.box(0, 0, b.z + b.len * 0.5 + 1.6, b.w * 0.9, b.h * 0.86, 4.2, P.gold, 0.1, 0.72, 0.32);
      m.box(0, b.h * 0.5 + 3.5, b.z + b.len * 0.5, 12, 8, 9, P.deep, 0, 0.55, 0.42);
    }
  }
  // Accent side rails/fins on the cannon.
  for (const sg of [-1, 1]) {
    m.box(sg * 28, 22, 500, 10, 6, 190, P.shell2, 0, 0.42, 0.46);
    m.box(sg * 31, 26, 506, 5, 4, 164, P.gold, 0.08, 0.7, 0.34);
    m.box(sg * 30, -23, 502, 9, 6, 182, P.steel, 0, 0.48, 0.44);
    m.box(sg * 18, 27, 445, 8, 5, 36, P.deep, 0, 0.55, 0.42);
    m.box(sg * 18, 30, 448, 4, 2.5, 24, P.amber, 0.75, 0.05, 0.4);
  }
  // Stepped muzzle assembly.
  const rings = [
    { z: 617, w: 42, h: 38, t: 6.5, c: P.steel },
    { z: 624.5, w: 38, h: 34, t: 6.0, c: P.shell2 },
    { z: 631, w: 34, h: 30, t: 5.6, c: P.deep },
    { z: 637, w: 30, h: 26, t: 5.0, c: P.goldDark },
  ];
  for (const r of rings) {
    m.box(0, r.h * 0.5 - r.t * 0.5, r.z, r.w, r.t, 9, r.c, 0, 0.52, 0.42);
    m.box(0, -r.h * 0.5 + r.t * 0.5, r.z, r.w, r.t, 9, r.c, 0, 0.52, 0.42);
    m.box(r.w * 0.5 - r.t * 0.5, 0, r.z, r.t, r.h - r.t * 2, 9, r.c, 0, 0.52, 0.42);
    m.box(-r.w * 0.5 + r.t * 0.5, 0, r.z, r.t, r.h - r.t * 2, 9, r.c, 0, 0.52, 0.42);
  }
  m.box(0, 0, 641, 18, 15, 5, P.cyan, 1.0, 0.02, 0.35);
  m.box(0, 0, 644, 10, 8, 3, P.white, 1.0, 0.0, 0.3);
  m.box(0, 17, 636, 14, 4, 12, P.gold, 0.2, 0.72, 0.32);
  m.box(0, -17, 636, 14, 4, 12, P.gold, 0.2, 0.72, 0.32);
  for (const sg of [-1, 1]) {
    m.box(sg * 17, 0, 636, 4, 12, 12, P.cyan, 0.85, 0.05, 0.38);
    m.box(sg * 24, 0, 618, 2.5, 4, 28, P.amber, 0.65, 0.05, 0.4);
  }

  // Side hangar mouths: stepped frame, dark throat, guide lights, a tucked shuttle.
  for (const sg of [-1, 1]) {
    const hz = 130;
    const hx = sg * 81.5;
    m.box(hx, 11, hz, 6, 28, 86, P.deep2, 0, 0.6, 0.36);
    m.box(hx + sg * 2.2, 11, hz, 2.2, 20, 68, P.black, 0, 0.6, 0.35);
    m.box(sg * 85, 27, hz, 9, 8, 98, P.shell2, 0, 0.4, 0.48);
    m.box(sg * 86, -6, hz, 8, 7, 98, P.steel, 0, 0.5, 0.44);
    m.box(sg * 86, 11, hz - 47, 9, 38, 8, P.shell2, 0, 0.4, 0.48);
    m.box(sg * 86, 11, hz + 47, 9, 38, 8, P.shell2, 0, 0.4, 0.48);
    m.box(sg * 91, 24, hz, 2.4, 2.8, 76, P.gold, 0.08, 0.72, 0.32);
    m.box(sg * 88, 29, hz, 4, 3.6, 74, P.cyan, 0.9, 0.05, 0.38);
    m.box(sg * 88, -3, hz, 4, 2.8, 68, P.amber, 0.7, 0.05, 0.4);
    // Oversized sliding armor jaws.
    m.box(sg * 89, 36, hz - 22, 12, 6, 34, P.shell, 0, 0.36, 0.5);
    m.box(sg * 92, 38, hz + 24, 8, 5, 26, P.shell2, 0, 0.38, 0.48);
    m.box(sg * 86, -17, hz + 10, 13, 6, 44, P.deep, 0, 0.55, 0.42);
    // Tiny tender parked in the throat.
    m.box(sg * 87, 11, hz - 8, 6, 7, 23, P.shell2, 0, 0.36, 0.48);
    m.box(sg * 89, 12, hz + 5, 5, 5, 10, P.shell, 0, 0.35, 0.48);
    m.box(sg * 90.5, 13, hz + 10, 3.5, 2.2, 6, P.cyan, 0.9, 0.05, 0.38);
    m.box(sg * 84, 6, hz - 5, 10, 2.5, 10, P.steel, 0, 0.5, 0.44);
    m.box(sg * 91, 10, hz - 18, 2.5, 3, 3, P.amber, 0.9, 0.05, 0.4);
  }

  // Small greebles and hatch clusters on quiet shell areas.
  for (const sg of [-1, 1]) {
    for (const [gz, gy] of [[-150, 52], [82, 54], [-245, 48], [212, 38]]) {
      m.box(sg * 36, gy, gz, 18, 4, 24, P.steelDark, 0, 0.5, 0.44);
      m.box(sg * 36, gy + 2.5, gz, 12, 2.6, 16, P.shell2, 0, 0.38, 0.48);
      m.box(sg * 36, gy + 4.2, gz - 3, 6, 1.6, 7, P.amber, 0.7, 0.05, 0.4);
    }
  }

  // Nozzles: 5 grouped recessed-rim engines.
  const nozzles = [];
  const addNozzle = (cx, cy, zStart, w, h, depth) => {
    // Sleeve tube (4 bars) and three stepped outer rings around a dark interior.
    const sleeve = (zc, len, ww, hh, t, col) => {
      m.box(cx, cy + hh * 0.5 - t * 0.5, zc, ww, t, len, col, 0, 0.54, 0.42);
      m.box(cx, cy - hh * 0.5 + t * 0.5, zc, ww, t, len, col, 0, 0.54, 0.42);
      m.box(cx + ww * 0.5 - t * 0.5, cy, zc, t, hh - t * 2, len, col, 0, 0.54, 0.42);
      m.box(cx - ww * 0.5 + t * 0.5, cy, zc, t, hh - t * 2, len, col, 0, 0.54, 0.42);
    };
    // Outer flared cooling petals around the nozzle root.
    for (const s of [-1, 1]) {
      m.box(cx + s * (w * 0.5 + 5), cy + 2, zStart + 4, 9, h * 0.62, depth * 0.55, P.shell2, 0, 0.42, 0.48);
      m.box(cx + s * (w * 0.5 + 9), cy + h * 0.28, zStart + 9, 6, 8, depth * 0.42, P.shell, 0, 0.38, 0.48);
    }
    m.box(cx, cy + h * 0.5 + 4, zStart + 4, w * 0.74, 7, depth * 0.52, P.shell, 0, 0.4, 0.48);
    m.box(cx, cy - h * 0.5 - 3, zStart + 4, w * 0.74, 6, depth * 0.52, P.steel, 0, 0.5, 0.44);
    sleeve(zStart - depth * 0.2, depth * 0.62, w * 0.98, h * 0.98, Math.max(7, w * 0.13), P.deep);
    const steps = [
      { f: 0.0, s: 1.0, col: P.steel },
      { f: 0.3, s: 0.915, col: P.shell2 },
      { f: 0.6, s: 0.82, col: P.deep },
      { f: 0.86, s: 0.72, col: P.steelDark },
    ];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const ww = w * st.s, hh = h * st.s;
      const t = Math.max(4.2, w * 0.105 * (1 - i * 0.08));
      const zc = zStart - depth * st.f - 4;
      const len = 9;
      m.box(cx, cy + hh * 0.5 - t * 0.5, zc, ww, t, len, st.col, 0, 0.5, 0.42);
      m.box(cx, cy - hh * 0.5 + t * 0.5, zc, ww, t, len, st.col, 0, 0.5, 0.42);
      m.box(cx + ww * 0.5 - t * 0.5, cy, zc, t, hh - t * 2, len, st.col, 0, 0.5, 0.42);
      m.box(cx - ww * 0.5 + t * 0.5, cy, zc, t, hh - t * 2, len, st.col, 0, 0.5, 0.42);
      // Gold notches and cyan inner rim lights.
      m.box(cx + ww * 0.5 + 1.2, cy + hh * 0.28, zc, 2.4, 4.0, 7, P.gold, 0.08, 0.7, 0.32);
      m.box(cx - ww * 0.5 - 1.2, cy + hh * 0.28, zc, 2.4, 4.0, 7, P.gold, 0.08, 0.7, 0.32);
      if (i === 1 || i === 2) {
        m.box(cx, cy + hh * 0.5 - t - 2.0, zc - 1, ww * 0.36, 2.4, 5, P.cyan, 0.65, 0.05, 0.4);
      }
    }
    const zEmit = zStart - depth - 2.5;
    m.box(cx, cy, zEmit, w * 0.54, h * 0.52, 5, P.amber, 0.95, 0.05, 0.38);
    m.box(cx, cy, zEmit - 2.4, w * 0.32, h * 0.3, 3, P.amberHi, 1.0, 0.0, 0.34);
    m.box(cx, cy, zEmit - 5.2, w * 0.16, h * 0.15, 2.5, P.white, 1.0, 0.0, 0.3);
    nozzles.push({ pos: [cx, cy, zStart - depth - 7], w, h });
  };
  addNozzle(0, 4, -500, 110, 78, 48);
  addNozzle(-92, 5, -492, 60, 56, 42);
  addNozzle(92, 5, -492, 60, 56, 42);
  addNozzle(-52, 57, -480, 44, 32, 36);
  addNozzle(52, 57, -480, 44, 32, 36);
  // Gold / dark armor framing between engine clusters.
  m.box(0, 39, -490, 46, 14, 30, P.goldDark, 0, 0.65, 0.4);
  m.box(0, 39, -508, 22, 7, 6, P.gold, 0.12, 0.7, 0.32);
  for (const sg of [-1, 1]) {
    m.box(sg * 88, 36, -476, 8, 20, 26, P.shell2, 0, 0.4, 0.46);
    m.box(sg * 134, 4, -488, 8, 42, 18, P.shell, 0, 0.4, 0.48);
    m.box(sg * 139, 4, -488, 3, 20, 12, P.cyan, 0.65, 0.05, 0.4);
  }

  return {
    mesh: uploadBuilder(m),
    nozzles,
    gunMuzzle: [0, 0, 646],
    turretMounts: [
      { pos: [-60, 41, 190], target: 'B' },
      { pos: [60, 41, 190], target: 'B' },
      { pos: [-67, 55, 78], target: 'C' },
      { pos: [67, 55, 78], target: 'C' },
      { pos: [-75, 52, -70], target: 'B' },
      { pos: [75, 52, -70], target: 'C' },
      { pos: [-63, 47, -270], target: 'C' },
      { pos: [63, 47, -270], target: 'B' },
    ],
    shieldRadii: [208, 128, 640],
    length: 1184,
  };
}

// The build functions need the engine to upload buffers. This indirection keeps
// the model definitions usable without gl until buildFleet(engine) is called.
let _engine = null;
export function setModelEngine(engine) {
  _engine = engine;
}
function engineOrNull() {
  if (!_engine) throw new Error('Model engine not set');
  return _engine;
}
export function uploadBuilder(builder) {
  return builder.build(_engine);
}

export function buildTurretModel() {
  const m = new MeshBuilder();
  const P = PAL;
  m.box(0, -4, 0, 30, 9, 34, P.deep, 0, 0.56, 0.42);
  m.box(0, 1, 0, 23, 7, 26, P.steel, 0, 0.5, 0.44);
  m.box(0, 6, 0, 19, 5, 21, P.shell2, 0, 0.38, 0.48);
  m.box(0, 11, 0, 21, 10, 24, P.shell, 0, 0.36, 0.48);
  m.box(0, 16, -1, 13, 4, 17, P.shell2, 0, 0.36, 0.48);
  m.box(0, 12, 10, 15, 5, 9, P.deep, 0, 0.54, 0.42);
  m.box(0, 20, -8, 8, 4, 9, P.gold, 0.08, 0.7, 0.32);
  m.box(0, 22, -9, 4, 2.5, 4, P.cyan, 0.9, 0.05, 0.38);
  for (const s of [-1, 1]) {
    m.box(s * 6.5, 12, 26, 5.4, 5.4, 36, P.steelDark, 0, 0.62, 0.38);
    m.box(s * 6.5, 12.4, 43, 4.2, 4.2, 5, P.gold, 0.1, 0.7, 0.32);
    m.box(s * 6.5, 12.4, 46.2, 3.8, 3.8, 2.2, P.cyan, 0.85, 0.05, 0.38);
    m.box(s * 10.8, 11, 9, 3.2, 9, 16, P.shell2, 0, 0.4, 0.46);
    m.box(s * 11.4, 8, -2, 1.8, 2.4, 11, P.gold, 0.08, 0.7, 0.34);
  }
  m.box(0, 7, 20, 10, 6, 18, P.deep, 0, 0.55, 0.42);
  // return metadata via static property
  return { mesh: uploadBuilder(m) };
}

// ---------------------------------------------------------------------------
// Near guard: compact, thick, twin stub bow, short crescent shells, 2 nozzles.
// ---------------------------------------------------------------------------
export function buildGuard() {
  const m = new MeshBuilder();
  const P = PAL;
  // Core and stern housing.
  m.box(0, 0, -8, 50, 32, 126, P.deep, 0, 0.55, 0.44);
  m.box(0, 0, -70, 68, 42, 38, P.deep2, 0, 0.56, 0.42);
  m.box(0, 14, -64, 62, 16, 44, P.shell2, 0, 0.4, 0.5);
  // Layered central hull segments.
  const segs = [
    { z: -44, len: 34, w: 62, h: 38, y: 0, c: P.shell2 },
    { z: -8, len: 34, w: 72, h: 46, y: 1, c: P.shell },
    { z: 29, len: 34, w: 66, h: 42, y: 1, c: P.shell2 },
    { z: 62, len: 28, w: 48, h: 32, y: 0, c: P.shell },
  ];
  for (const s of segs) {
    m.box(0, s.y, s.z, s.w * 0.9, s.h * 0.86, s.len, P.steelDark, 0, 0.52, 0.46);
    m.box(0, s.y + s.h * 0.34, s.z, s.w * 0.96, s.h * 0.3, s.len - 3, s.c, 0, 0.36, 0.5);
    m.box(0, s.y + s.h * 0.5 + 1.5, s.z + 1, s.w * 0.64, 5.5, s.len - 10, P.shellHi, 0, 0.36, 0.48);
    m.box(0, s.y - s.h * 0.43, s.z, s.w * 0.72, 7, s.len - 5, P.deep, 0, 0.58, 0.42);
    m.box(0, s.y - s.h * 0.54, s.z, s.w * 0.4, 4.5, s.len - 12, P.steel, 0, 0.5, 0.46);
    for (const sg of [-1, 1]) {
      m.box(sg * s.w * 0.46, s.y + 2, s.z, s.w * 0.12, s.h * 0.5, s.len - 5, s.c, 0, 0.38, 0.5);
      m.box(sg * (s.w * 0.52 + 0.5), s.y + 6, s.z, 2.6, 4.5, s.len - 13, P.deep2, 0, 0.6, 0.4);
      m.box(sg * (s.w * 0.52 + 1.7), s.y + 12, s.z, 2.0, 2.2, s.len - 9, P.gold, 0.08, 0.72, 0.32);
      m.box(sg * (s.w * 0.52 + 2.3), s.y + 2, s.z, 1.8, 2.6, 9, P.cyan, 0.85, 0.05, 0.38);
    }
  }
  // Short thick crescent side shells.
  const petals = [
    { z: -20, baseX: 36, y: 6, len: 58, out: 20, lift: 10 },
    { z: 34, baseX: 30, y: 5, len: 42, out: 16, lift: 8 },
  ];
  for (const pt of petals) {
    for (const s of [-1, 1]) {
      m.box(s * (pt.baseX + 2), pt.y - 7, pt.z, 16, 23, pt.len * 0.9, P.deep, 0, 0.58, 0.42);
      m.box(s * (pt.baseX + pt.out * 0.34), pt.y, pt.z + 2, 21, 10, pt.len, P.shell2, 0, 0.4, 0.5);
      m.box(s * (pt.baseX + pt.out * 0.8), pt.y + pt.lift, pt.z + 5, 16, 8, pt.len * 0.7, P.shell, 0, 0.36, 0.5);
      m.box(s * (pt.baseX + pt.out - 2), pt.y + pt.lift + 4.5, pt.z + 7, 10, 4, pt.len * 0.44, P.shellHi, 0, 0.36, 0.46);
      m.box(s * (pt.baseX + pt.out * 0.55), pt.y - 6, pt.z + 3, 26, 4, pt.len * 0.9, P.deep2, 0, 0.6, 0.4);
      m.box(s * (pt.baseX + pt.out * 0.34 + 10.8), pt.y + 1, pt.z + 2, 2.2, 2.8, pt.len * 0.78, P.gold, 0.08, 0.72, 0.32);
      m.box(s * (pt.baseX + pt.out * 0.8 + 8.4), pt.y + pt.lift - 2, pt.z + 7, 2.0, 2.2, pt.len * 0.5, P.cyan, 0.65, 0.05, 0.4);
      m.box(s * (pt.baseX + pt.out * 0.34), pt.y - 10, pt.z - 2, 12, 4, 18, P.steel, 0, 0.5, 0.44);
      m.box(s * (pt.baseX + pt.out * 0.8 + 7.6), pt.y + pt.lift - 6, pt.z + 7, 2.0, 2.0, pt.len * 0.3, P.amber, 0.8, 0.05, 0.4);
    }
  }
  // Twin stub bow prongs with an open central notch.
  for (const s of [-1, 1]) {
    m.box(s * 16, 2, 62, 22, 26, 30, P.shell2, 0, 0.4, 0.5);
    m.box(s * 22, 4, 80, 18, 22, 22, P.shell, 0, 0.36, 0.5);
    m.box(s * 27, 6, 93, 12, 15, 12, P.shell2, 0, 0.36, 0.48);
    m.box(s * 30, 7, 99, 7, 8, 6, P.steel, 0, 0.45, 0.45);
    m.box(s * 16, 17, 64, 16, 5, 24, P.shellHi, 0, 0.35, 0.48);
    m.box(s * 22, 17, 81, 12, 4, 16, P.gold, 0.08, 0.7, 0.32);
    m.box(s * 9, 5, 74, 4, 4, 34, P.cyan, 0.72, 0.05, 0.4);
    m.box(s * 14, -12, 68, 16, 6, 26, P.deep, 0, 0.58, 0.42);
    m.box(s * 31, 8, 85, 5, 5, 16, P.goldDark, 0, 0.65, 0.4);
  }
  m.box(0, 2, 73, 15, 20, 28, P.deep, 0, 0.56, 0.42);
  m.box(0, 6, 86, 10, 12, 12, P.steel, 0, 0.5, 0.44);
  m.box(0, 9, 93, 5, 5, 5, P.cyan, 0.85, 0.05, 0.38);
  // Dorsal hump / bridge.
  m.box(0, 25, -10, 46, 12, 58, P.shell2, 0, 0.38, 0.5);
  m.box(0, 34, -16, 30, 10, 38, P.shell, 0, 0.36, 0.5);
  m.box(0, 41, -22, 16, 7, 20, P.steel, 0, 0.44, 0.46);
  m.box(0, 37, 6, 22, 3.4, 3, P.cyan, 0.9, 0.05, 0.38);
  m.box(0, 32, -35, 28, 3.6, 3, P.amber, 0.82, 0.05, 0.4);
  for (const s of [-1, 1]) {
    m.box(s * 16, 36, -16, 2.4, 2.8, 28, P.cyan, 0.78, 0.05, 0.4);
    m.box(s * 14, 45, -24, 2.6, 16, 3, P.steel, 0, 0.55, 0.42);
    m.box(s * 14, 54, -24, 4.2, 3.2, 4.2, P.amber, 1.0, 0.05, 0.38);
    m.box(s * 22, 22, 22, 12, 7, 18, P.goldDark, 0, 0.62, 0.4);
    m.box(s * 24, 27, 28, 8, 6, 12, P.steel, 0, 0.5, 0.44);
    m.box(s * 25, 31, 32, 5.4, 5.4, 26, P.deep, 0, 0.6, 0.4);
    m.box(s * 28, 33, 45, 3.2, 3.2, 5, P.cyan, 0.85, 0.05, 0.38);
    // Small side fins.
    m.box(s * 45, 10, -26, 10, 7, 30, P.steel, 0, 0.48, 0.46);
    m.box(s * 51, 11, -32, 8, 5, 18, P.shell2, 0, 0.38, 0.48);
    m.box(s * 55, 12, -38, 3, 3, 6, P.amber, 0.9, 0.05, 0.4);
  }
  // A short heavy nose spine accent.
  m.box(0, 23, 18, 16, 5, 16, P.gold, 0.08, 0.7, 0.32);
  m.box(0, 9, -45, 32, 20, 22, P.deep, 0, 0.55, 0.42);
  // Underbelly ribs.
  for (const z of [-34, -4, 26]) {
    m.box(0, -26, z, 44, 7, 10, P.steel, 0, 0.5, 0.44);
    m.box(0, -31, z + 5, 22, 6, 7, P.deep2, 0, 0.58, 0.4);
  }
  // Twin compact nozzles.
  const nozzles = [];
  const guardNozzle = (cx, zStart, w, h, depth) => {
    for (const s of [-1, 1]) m.box(cx + s * (w * 0.5 + 2), 0, zStart + 4, 5, h * 0.7, depth * 0.55, P.steel, 0, 0.54, 0.42);
    for (const st of [{ f: 0, s: 1, c: P.steel }, { f: 0.42, s: 0.88, c: P.shell2 }, { f: 0.8, s: 0.74, c: P.deep }]) {
      const ww = w * st.s, hh = h * st.s, t = 5.5 * (0.8 + st.s * 0.2);
      const zc = zStart - depth * st.f;
      m.box(cx, hh * 0.5 - t * 0.5 + 0, zc - 4, ww, t, 8, st.c, 0, 0.52, 0.42);
      m.box(cx, -hh * 0.5 + t * 0.5, zc - 4, ww, t, 8, st.c, 0, 0.52, 0.42);
      m.box(cx + ww * 0.5 - t * 0.5, 0, zc - 4, t, hh - t * 2, 8, st.c, 0, 0.52, 0.42);
      m.box(cx - ww * 0.5 + t * 0.5, 0, zc - 4, t, hh - t * 2, 8, st.c, 0, 0.52, 0.42);
    }
    m.box(cx, 0, zStart - depth - 6, w * 0.5, h * 0.5, 4, P.amber, 0.95, 0.05, 0.38);
    m.box(cx, 0, zStart - depth - 8.5, w * 0.26, h * 0.26, 3, P.white, 1.0, 0, 0.3);
    nozzles.push({ pos: [cx, 0, zStart - depth - 11], w, h });
  };
  guardNozzle(-16, -86, 30, 28, 22);
  guardNozzle(16, -86, 30, 28, 22);
  m.box(0, 22, -79, 58, 14, 12, P.steel, 0, 0.5, 0.44);
  m.box(0, 31, -80, 22, 4, 7, P.gold, 0.1, 0.7, 0.32);

  const guard = {
    mesh: uploadBuilder(m),
    nozzles,
    ciws: [
      { pos: [-37, 29.5, 6], muzzles: [[-41.6, 33, 35], [-32.4, 33, 35]] },
      { pos: [37, 29.5, 6], muzzles: [[32.4, 33, 35], [41.6, 33, 35]] },
      { pos: [0, 42, -20], muzzles: [[-4.6, 45.5, 9], [4.6, 45.5, 9]] },
    ],
    shieldRadii: [66, 54, 122],
    length: 196,
  };
  return guard;
}

// Small twin-barrel close-in weapon system: base ring, armoured head, twin
// barrels with gold bands and amber tips. Its origin sits on the mount base so
// the whole head can yaw and pitch toward small targets during the battle.
export function buildCiwsModel() {
  const m = new MeshBuilder();
  const P = PAL;
  m.box(0, -3.2, 0, 15, 3.6, 17, P.steel, 0, 0.5, 0.44);
  m.box(0, -1.2, 0, 11.5, 2.4, 13.5, P.steelDark, 0, 0.54, 0.42);
  m.box(0, 1.4, 0, 8.4, 3.4, 10.5, P.shell2, 0, 0.38, 0.48);
  m.box(0, 3.4, 0.5, 5.6, 5.0, 12.0, P.shell, 0, 0.36, 0.48);
  m.box(0, 5.8, -1.0, 6.8, 1.8, 6.5, P.deep, 0, 0.56, 0.42);
  m.box(0, 6.8, 0.4, 4.6, 1.4, 4.8, P.cyan, 0.85, 0.05, 0.38);
  for (const s of [-1, 1]) {
    // Barrel sleeves, long barrels, muzzle brake and glowing bore.
    m.box(s * 4.7, 3.5, 4.5, 4.6, 3.9, 18, P.shell, 0, 0.38, 0.48);
    m.box(s * 4.7, 3.5, 15.5, 2.2, 2.2, 15, P.deep, 0, 0.6, 0.4);
    m.box(s * 4.7, 3.5, 23.2, 2.6, 2.6, 2.4, P.goldDark, 0, 0.64, 0.38);
    m.box(s * 4.7, 3.5, 25.0, 1.7, 1.7, 2.0, P.steelDark, 0, 0.56, 0.42);
    m.box(s * 4.7, 3.5, 26.3, 1.2, 1.2, 0.8, P.amber, 0.95, 0.05, 0.36);
    // Cheek armour and gold side stripe.
    m.box(s * 7.4, 3.2, 0.5, 1.6, 5.2, 9.0, P.shell2, 0, 0.38, 0.48);
    m.box(s * 8.3, 3.5, 0.5, 0.9, 1.8, 6.6, P.gold, 0.08, 0.7, 0.34);
  }
  return { mesh: uploadBuilder(m) };
}

// ---------------------------------------------------------------------------
// Vanguard: long, low, split rail bow, side missile pods, 4 nozzles.
// ---------------------------------------------------------------------------
export function buildVanguard() {
  const m = new MeshBuilder();
  const P = PAL;
  // Slender central fuselage.
  m.box(0, 0, -14, 34, 25, 196, P.deep, 0, 0.56, 0.44);
  m.box(0, 0, -76, 46, 30, 34, P.deep2, 0, 0.56, 0.42);
  const segs = [
    { z: -86, len: 28, w: 44, h: 30, c: P.shell2 },
    { z: -54, len: 34, w: 52, h: 34, c: P.shell },
    { z: -18, len: 36, w: 48, h: 32, c: P.shell2 },
    { z: 20, len: 36, w: 40, h: 28, c: P.shell },
    { z: 55, len: 32, w: 32, h: 23, c: P.shell2 },
    { z: 84, len: 28, w: 25, h: 19, c: P.steel },
  ];
  for (const s of segs) {
    m.box(0, 0, s.z, s.w * 0.9, s.h * 0.86, s.len, P.steelDark, 0, 0.52, 0.46);
    m.box(0, s.h * 0.34, s.z, s.w * 0.96, s.h * 0.28, s.len - 3, s.c, 0, 0.36, 0.5);
    m.box(0, s.h * 0.5 + 1.8, s.z + 1, s.w * 0.62, 5, s.len - 10, P.shellHi, 0, 0.36, 0.48);
    m.box(0, -s.h * 0.44, s.z, s.w * 0.7, 6, s.len - 5, P.deep, 0, 0.58, 0.42);
    for (const sg of [-1, 1]) {
      m.box(sg * s.w * 0.46, 1, s.z, s.w * 0.12, s.h * 0.46, s.len - 5, s.c, 0, 0.38, 0.5);
      m.box(sg * (s.w * 0.52 + 1.2), 6, s.z, 2.0, 2.2, s.len - 10, P.gold, 0.08, 0.72, 0.32);
      m.box(sg * (s.w * 0.52 + 1.8), 0, s.z, 1.7, 2.4, s.len * 0.5, P.cyan, 0.78, 0.05, 0.4);
    }
  }
  // Raised dorsal spine and low bridge blister.
  m.box(0, 20, 8, 16, 8, 126, P.shell2, 0, 0.38, 0.48);
  m.box(0, 25, -2, 10, 5, 78, P.shell, 0, 0.35, 0.48);
  m.box(0, 28, 8, 2.6, 2.0, 64, P.cyan, 0.78, 0.05, 0.4);
  m.box(0, 26, -48, 24, 9, 26, P.shell, 0, 0.36, 0.48);
  m.box(0, 32, -52, 15, 6, 17, P.steel, 0, 0.44, 0.44);
  m.box(0, 30, -38, 18, 2.8, 2.6, P.amber, 0.85, 0.05, 0.4);
  m.box(0, 36, -58, 3, 17, 3, P.steel, 0, 0.55, 0.42);
  m.box(0, 46, -58, 4, 3, 4, P.amber, 1.0, 0.05, 0.38);
  // Slender twin bow rails, split around a needle sensor.
  for (const s of [-1, 1]) {
    m.box(s * 10, 0, 88, 11, 13, 30, P.shell2, 0, 0.4, 0.5);
    m.box(s * 15, 1, 107, 8, 10, 22, P.shell, 0, 0.36, 0.5);
    m.box(s * 20, 2, 120, 6, 7, 15, P.shell2, 0, 0.36, 0.48);
    m.box(s * 24, 3, 128, 3.4, 4, 8, P.gold, 0.1, 0.7, 0.34);
    m.box(s * 5, 4, 108, 2.8, 3.2, 38, P.cyan, 0.72, 0.05, 0.4);
    m.box(s * 10, 12, 90, 8, 4, 24, P.shellHi, 0, 0.35, 0.48);
    m.box(s * 11, -7, 90, 8, 4, 22, P.deep, 0, 0.58, 0.42);
  }
  m.box(0, 0, 98, 5, 6, 74, P.steel, 0, 0.5, 0.44);
  m.box(0, 0, 134, 3.5, 4, 10, P.goldHi, 0, 0.65, 0.35);
  // Side missile pods with launch cells.
  const launchCells = [];
  for (const s of [-1, 1]) {
    const px = s * 36;
    m.box(px, 0, -12, 24, 24, 96, P.deep, 0, 0.56, 0.42);
    m.box(px, 10, -12, 26, 8, 96, P.shell2, 0, 0.4, 0.5);
    m.box(px, 14.8, 8, 20, 3.8, 68, P.shell, 0, 0.36, 0.48);
    m.box(px + s * 9, 4, -12, 7, 18, 94, P.shell, 0, 0.38, 0.48);
    m.box(px, -13.5, -12, 20, 6, 92, P.deep2, 0, 0.58, 0.4);
    m.box(px + s * 14.8, 8, -12, 2.4, 3.0, 86, P.gold, 0.08, 0.72, 0.32);
    m.box(px + s * 15.2, 0, -12, 1.9, 2.6, 62, P.cyan, 0.72, 0.05, 0.4);
    m.box(px, 18.8, 8, 15, 2.8, 62, P.deep2, 0, 0.6, 0.4);
    // Two rows of 5 launch cells, visible from above and from the bow side.
    for (let r = 0; r < 2; r++) {
      for (let k = 0; k < 5; k++) {
        const cz = 27 - k * 14 - r * 2;
        const cx = px + (r === 0 ? -5 : 5);
        m.box(cx, 20.5, cz, 7.4, 2.4, 8.6, P.deep2, 0, 0.58, 0.36);
        m.box(cx, 21.2, cz + 0.8, 6.2, 1.8, 6.2, P.black, 0, 0.6, 0.36);
        m.box(cx, 22.2, cz + 1.4, 2.6, 2.0, 2.6, (k + r) % 3 === 0 ? P.amber : P.goldHi, 0.35, 0.5, 0.4);
        m.box(cx - 3.7, 20.2, cz, 1.3, 2.2, 8.6, P.gold, 0.06, 0.7, 0.34);
        m.box(cx + 3.7, 20.2, cz, 1.3, 2.2, 8.6, P.gold, 0.06, 0.7, 0.34);
        if (k === 1 || k === 3) {
          launchCells.push({ pos: [cx, 23.2, cz + 2], side: s, z: cz });
        }
      }
    }
    // Pod front cap with four carved ports.
    m.box(px, 3, 39, 22, 19, 9, P.steel, 0, 0.5, 0.44);
    m.box(px, 13, 40, 18, 5, 7, P.shell, 0, 0.36, 0.48);
    for (let k = -1; k <= 1; k += 2) {
      m.box(px + k * 5, 3, 44, 5, 5, 2.4, P.amber, 0.75, 0.05, 0.4);
    }
    // Long rear fins and blade.
    m.box(s * 29, 3, -52, 10, 7, 62, P.steel, 0, 0.5, 0.46);
    m.box(s * 37, 4, -66, 12, 6, 48, P.shell2, 0, 0.38, 0.48);
    m.box(s * 46, 5, -80, 10, 5, 28, P.shell, 0, 0.36, 0.48);
    m.box(s * 43, 6, -84, 2.6, 2.8, 22, P.gold, 0.08, 0.72, 0.32);
    m.box(s * 50, 6, -90, 5, 3.4, 10, P.steel, 0, 0.48, 0.44);
    m.box(s * 52, 7, -94, 2.8, 2.8, 4, P.amber, 0.85, 0.05, 0.4);
    // Underside ribbing.
    m.box(s * 20, -15, -44, 14, 5, 54, P.steel, 0, 0.5, 0.44);
    m.box(s * 27, -14, 26, 14, 6, 26, P.deep, 0, 0.56, 0.42);
  }
  // Four engines: twin main + twin outboard.
  const nozzles = [];
  const vNozzle = (cx, cy, zStart, w, h, depth) => {
    for (const st of [{ f: 0, s: 1, c: P.steel }, { f: 0.45, s: 0.84, c: P.shell2 }, { f: 0.82, s: 0.68, c: P.deep }]) {
      const ww = w * st.s, hh = h * st.s, t = 4.2 * (0.8 + st.s * 0.2);
      const zc = zStart - depth * st.f;
      m.box(cx, cy + hh * 0.5 - t * 0.5, zc, ww, t, 7, st.c, 0, 0.52, 0.42);
      m.box(cx, cy - hh * 0.5 + t * 0.5, zc, ww, t, 7, st.c, 0, 0.52, 0.42);
      m.box(cx + ww * 0.5 - t * 0.5, cy, zc, t, hh - t * 2, 7, st.c, 0, 0.52, 0.42);
      m.box(cx - ww * 0.5 + t * 0.5, cy, zc, t, hh - t * 2, 7, st.c, 0, 0.52, 0.42);
    }
    m.box(cx, cy, zStart - depth - 4, w * 0.5, h * 0.5, 3.6, P.amber, 0.95, 0.05, 0.38);
    m.box(cx, cy, zStart - depth - 6.4, w * 0.24, h * 0.24, 2.6, P.white, 1.0, 0, 0.3);
    nozzles.push({ pos: [cx, cy, zStart - depth - 8], w, h });
  };
  vNozzle(-9, 0, -96, 22, 21, 19);
  vNozzle(9, 0, -96, 22, 21, 19);
  vNozzle(-29, 2, -72, 15, 14, 15);
  vNozzle(29, 2, -72, 15, 14, 15);
  m.box(0, 14, -76, 48, 10, 22, P.shell2, 0, 0.4, 0.48);
  m.box(0, 21, -82, 18, 4, 10, P.gold, 0.1, 0.7, 0.32);
  m.box(0, 0, -97, 10, 22, 10, P.deep, 0, 0.56, 0.42);

  return {
    mesh: uploadBuilder(m),
    nozzles,
    launchCells,
    shieldRadii: [66, 42, 146],
    length: 224,
  };
}

// ---------------------------------------------------------------------------
// Shuttle / missile
// ---------------------------------------------------------------------------
export function buildShuttle() {
  const m = new MeshBuilder();
  const P = PAL;
  m.box(0, 0, -1, 9, 7, 20, P.shell, 0, 0.38, 0.48);
  m.box(0, 0, 7, 7.5, 6, 11, P.shellHi, 0, 0.36, 0.48);
  m.box(0, 2.6, 1, 6.0, 2.8, 16, P.shellHi, 0, 0.35, 0.48);
  m.box(0, -4.0, -1, 7, 2.4, 19, P.deep, 0, 0.58, 0.42);
  m.box(0, 0.8, 6.5, 5.8, 3.2, 5.2, P.glass, 0.35, 0.25, 0.32);
  m.box(0, 1.4, 9.6, 5.0, 1.8, 3.2, P.cyan, 0.9, 0.05, 0.38);
  m.box(0, 3.6, 2.0, 2.6, 0.8, 12.0, P.gold, 0.12, 0.7, 0.34);
  m.box(0, 0.2, 11.4, 3.4, 2.6, 2.2, P.cyanSoft, 0.72, 0.05, 0.36);
  for (const s of [-1, 1]) {
    m.box(s * 3.4, 1.3, 13, 3.2, 4.6, 10, P.shell, 0, 0.38, 0.48);
    m.box(s * 5.0, 1.6, 16, 2.0, 3.0, 4, P.steel, 0, 0.5, 0.44);
    m.box(s * 2.0, 3.7, 15, 1.6, 1.8, 5, P.gold, 0.1, 0.7, 0.34);
    m.box(s * 8.2, -0.5, -3, 6.5, 2.2, 11, P.shell, 0, 0.44, 0.44);
    m.box(s * 10.5, -0.5, -5, 5, 2.8, 5, P.shell2, 0, 0.38, 0.48);
    m.box(s * 12.0, -0.5, -6, 2.0, 2.0, 2, P.amber, 0.9, 0.05, 0.4);
    m.box(s * 2.3, 2.4, -5, 1.8, 1.8, 13, P.gold, 0.08, 0.7, 0.34);
    m.box(s * 8.6, 1.3, -1, 1.4, 1.2, 10, P.cyan, 0.82, 0.05, 0.38);
    m.box(s * 6.2, -1.0, 1, 2.6, 1.4, 8, P.goldDark, 0, 0.64, 0.38);
    m.box(s * 2.2, -0.5, -16, 5.0, 5.0, 4.5, P.steel, 0, 0.52, 0.42);
    m.box(s * 2.2, -0.5, -18.4, 3.2, 3.2, 2.2, P.amber, 0.95, 0.05, 0.38);
    m.box(s * 2.2, -0.5, -19.4, 1.8, 1.8, 1.4, P.amberHi, 1.0, 0, 0.34);
  }
  m.box(0, 0, -12, 5.5, 5.2, 5, P.steel, 0, 0.5, 0.42);
  m.box(0, 4.3, -8, 3.6, 2.2, 10, P.steel, 0, 0.5, 0.42);
  m.box(0, 5.4, -9, 1.8, 1.4, 5, P.cyan, 0.75, 0.05, 0.4);
  return {
    mesh: uploadBuilder(m),
    nozzles: [{ pos: [-2.2, -0.5, -20.2] }, { pos: [2.2, -0.5, -20.2] }],
    length: 38.2,
  };
}

export function buildMissile() {
  const m = new MeshBuilder();
  const P = PAL;
  m.box(0, 0, 0, 7.0, 7.0, 23, P.shell, 0, 0.4, 0.46);
  m.box(0, 0, 6.5, 5.7, 5.7, 9, P.shell2, 0, 0.38, 0.46);
  m.box(0, 0, 13.5, 4.2, 4.2, 6.5, P.steel, 0, 0.45, 0.42);
  m.box(0, 0, 17.3, 2.8, 2.8, 3.6, P.amberHi, 0.9, 0.05, 0.36);
  m.box(0, 3.5, 2.6, 2.9, 2.3, 13, P.gold, 0.12, 0.7, 0.34);
  m.box(0, -3.5, 2.6, 2.2, 1.4, 11, P.deep, 0, 0.56, 0.4);
  m.box(0, 0, -5.2, 4.9, 4.9, 5.2, P.deep, 0, 0.56, 0.4);
  for (const s of [-1, 1]) {
    m.box(s * 4.7, 0, -7.2, 4.2, 1.3, 9.0, P.steel, 0, 0.5, 0.42);
    m.box(s * 6.0, 0, -10.4, 3.4, 1.3, 5.2, P.shell2, 0, 0.4, 0.46);
    m.box(s * 3.8, 0, 0, 1.6, 7.3, 6.5, P.steel, 0, 0.5, 0.42);
    m.box(s * 3.9, 2.6, 0, 1.0, 1.5, 17, P.goldHi, 0.1, 0.7, 0.34);
    m.box(s * 2.2, -3.8, 0, 1.5, 1.8, 20, P.deep, 0, 0.56, 0.4);
    m.box(s * 1.2, 0, -12.4, 1.8, 1.8, 3.9, P.amber, 0.95, 0.05, 0.36);
    m.box(s * 4.8, 0, -5.2, 1.5, 5.2, 4.2, P.shell, 0, 0.4, 0.46);
  }
  m.box(0, 0, -14.0, 2.6, 2.6, 2.6, P.amberHi, 1.0, 0, 0.32);
  return { mesh: uploadBuilder(m), length: 34 };
}

// ---------------------------------------------------------------------------
// Asteroid field building blocks: stepped, pitted voxel masses split along real
// crack volumes so the separated chunks leave an actual void behind.
// ---------------------------------------------------------------------------
export const ASTEROID_DEFS = [
  { key: 'A', pos: [260, 70, 2080], radii: [135, 102, 126], cell: 9, seed: 11, mode: 'tri', crackX: -12, crackY: 8, gap: 11, target: 'beam', hot: 1.0 },
  { key: 'B', pos: [620, 190, 2450], radii: [108, 86, 100], cell: 8, seed: 23, mode: 'tri', crackX: 3, crackY: 5, gap: 9, target: 'pulse', hot: 1.0 },
  { key: 'C', pos: [-30, -30, 2350], radii: [110, 82, 104], cell: 8, seed: 37, mode: 'tri', crackX: -2, crackY: -4, gap: 9, target: 'pulse', hot: 1.0 },
  { key: 'D', pos: [980, 60, 2800], radii: [146, 120, 132], cell: 10, seed: 41, mode: 'quad', crackX: 4, crackY: 2, gap: 11, target: 'missile', hot: 1.0 },
  { key: 'E', pos: [430, 260, 2950], radii: [124, 104, 118], cell: 9, seed: 53, mode: 'quad', crackX: -3, crackY: 4, gap: 10, target: 'missile', hot: 1.0 },
  { key: 'F', pos: [-520, 160, 2850], radii: [116, 96, 108], cell: 9, seed: 67, mode: 'quad', crackX: 2, crackY: -3, gap: 10, target: 'missile', hot: 1.0 },
  { key: 'S1', pos: [55, 128, 1900], radii: [36, 32, 38], cell: 6, seed: 71, mode: 'x', crackX: 0, gap: 5.5, target: 'ciws' },
  { key: 'S2', pos: [420, -92, 1960], radii: [40, 34, 40], cell: 6, seed: 73, mode: 'x', crackX: 2, gap: 5.5, target: 'ciws' },
  { key: 'S3', pos: [-270, 78, 2160], radii: [44, 38, 44], cell: 6, seed: 79, mode: 'x', crackX: -2, gap: 6.2, target: 'ciws' },
  { key: 'S4', pos: [820, -84, 2310], radii: [46, 40, 44], cell: 7, seed: 83, mode: 'x', crackX: 0, gap: 6.2, target: 'ciws' },
  { key: 'S5', pos: [640, 330, 2120], radii: [38, 34, 38], cell: 6, seed: 89, mode: 'x', crackX: 2, gap: 5.5, target: 'ciws' },
  // Non-target scenery around the battle cluster.
  { key: 'AB1', pos: [1680, 330, 3450], radii: [150, 118, 130], cell: 11, seed: 101, mode: 'none' },
  { key: 'AB2', pos: [-1280, 170, 3200], radii: [132, 108, 120], cell: 10, seed: 103, mode: 'none' },
  { key: 'AB3', pos: [170, -330, 3260], radii: [94, 76, 90], cell: 8, seed: 107, mode: 'none' },
  { key: 'AB4', pos: [-260, 430, 3400], radii: [70, 56, 68], cell: 7, seed: 109, mode: 'none' },
  { key: 'AB5', pos: [1260, -260, 3180], radii: [84, 68, 80], cell: 8, seed: 113, mode: 'none' },
  { key: 'AM1', pos: [320, 410, 2420], radii: [24, 22, 26], cell: 5, seed: 127, mode: 'none' },
  { key: 'AM2', pos: [-190, -150, 2460], radii: [28, 24, 28], cell: 5, seed: 131, mode: 'none' },
  { key: 'AM3', pos: [760, 290, 2700], radii: [32, 27, 30], cell: 6, seed: 137, mode: 'none' },
  { key: 'AM4', pos: [-520, -120, 2300], radii: [30, 25, 30], cell: 5, seed: 139, mode: 'none' },
  // A fresh rock lane ahead of the fleet, met again after the acceleration loop.
  { key: 'N1', pos: [-590, 180, 3820], radii: [146, 114, 130], cell: 10, seed: 151, mode: 'none' },
  { key: 'N2', pos: [730, -60, 4250], radii: [122, 98, 114], cell: 9, seed: 157, mode: 'none' },
  { key: 'N3', pos: [150, 350, 4580], radii: [132, 106, 118], cell: 10, seed: 163, mode: 'none' },
  { key: 'N4', pos: [1320, 170, 4110], radii: [104, 84, 96], cell: 9, seed: 167, mode: 'none' },
  { key: 'N5', pos: [-1120, -80, 4420], radii: [116, 94, 106], cell: 9, seed: 173, mode: 'none' },
  { key: 'NM1', pos: [-170, -240, 4020], radii: [46, 40, 44], cell: 6, seed: 179, mode: 'none' },
  { key: 'NM2', pos: [440, 470, 4000], radii: [40, 35, 38], cell: 6, seed: 181, mode: 'none' },
  { key: 'NM3', pos: [-900, 360, 4280], radii: [52, 44, 48], cell: 6, seed: 191, mode: 'none' },
  { key: 'NM4', pos: [1040, -190, 3880], radii: [40, 34, 40], cell: 6, seed: 193, mode: 'none' },
  { key: 'NM5', pos: [900, 300, 4560], radii: [54, 46, 48], cell: 7, seed: 197, mode: 'none' },
];

export function buildAsteroid(def) {
  const { radii, cell, seed, mode = 'none', crackX = 0, crackY = 0, gap = 8 } = def;
  const [rx, ry, rz] = radii;
  const tmp = [];
  // Three broad, seeded cavities give every rock real negative space.
  const rng = new RNG(seed * 131 + 7);
  const cavities = [];
  for (let i = 0; i < 2; i++) {
    cavities.push({
      x: rng.range(-0.34, 0.34) * rx,
      y: rng.range(-0.28, 0.28) * ry,
      z: rng.range(-0.2, 0.2) * rz,
      r: [rng.range(0.15, 0.25) * rx, rng.range(0.15, 0.26) * ry, rng.range(0.22, 0.38) * rz],
    });
  }
  // A narrower through-tunnel near the waist for the larger rocks.
  if (rx > 55) {
    cavities.push({ x: rx * 0.18, y: -ry * 0.06, z: 0, r: [rx * 0.11, ry * 0.17, rz * 1.2] });
  }
  const nx = Math.ceil((rx * 1.22) / cell);
  const ny = Math.ceil((ry * 1.22) / cell);
  const nz = Math.ceil((rz * 1.22) / cell);
  const chunkCells = [[], [], [], []];
  for (let ix = -nx; ix <= nx; ix++) {
    for (let iy = -ny; iy <= ny; iy++) {
      for (let iz = -nz; iz <= nz; iz++) {
        const px = ix * cell, py = iy * cell, pz = iz * cell;
        const qx = px / rx, qy = py / ry, qz = pz / rz;
        const rr = Math.sqrt(qx * qx + qy * qy + qz * qz);
        const th = Math.atan2(pz, px);
        const ph = Math.asin(clamp(qy, -1, 1));
        const lump = 0.93
          + 0.075 * Math.sin(th * 3.0 + qy * 2.6 + seed * 0.37)
          + 0.05 * Math.sin(ph * 5.2 - th * 2.0 + seed * 0.71)
          + 0.045 * Math.sin(qx * 3.7 + qz * 2.9 + seed * 0.19)
          + 0.025 * Math.sin(qy * 9.0 + qx * 6.0 + seed);
        if (rr > lump) continue;
        // A few carved pockets reach the surface, but the bulk stays a single solid mass.
        let removed = false;
        for (const c of cavities) {
          const dx = (px - c.x) / c.r[0], dy = (py - c.y) / c.r[1], dz = (pz - c.z) / c.r[2];
          const cr = dx * dx + dy * dy + dz * dz;
          if (cr < 0.92 + 0.12 * Math.sin(px * 0.09 + py * 0.11 + iz)) { removed = true; break; }
        }
        if (removed) continue;
        let chunk = 0;
        if (mode === 'x') {
          if (Math.abs(px - crackX) < gap) continue;
          chunk = px < crackX ? 0 : 1;
        } else if (mode === 'tri') {
          if (Math.abs(px - crackX) < gap) continue;
          if (px > crackX && Math.abs(py - crackY) < gap) continue;
          chunk = px < crackX ? 0 : (py > crackY ? 1 : 2);
        } else if (mode === 'quad') {
          if (Math.abs(px - crackX) < gap || Math.abs(py - crackY) < gap) continue;
          chunk = (px > crackX ? 1 : 0) + (py > crackY ? 2 : 0);
        }
        // Cells lining the fracture planes carry exposed hot mineral faces, so the
        // split reveals luminous sections of the real crack surfaces as chunks part.
        const band = gap + cell * 1.08;
        let nearCrack = false;
        if (mode === 'x' || mode === 'tri') {
          if (Math.abs(px - crackX) < band) nearCrack = true;
          if (mode === 'tri' && px > crackX && Math.abs(py - crackY) < band) nearCrack = true;
        } else if (mode === 'quad') {
          if (Math.abs(px - crackX) < band || Math.abs(py - crackY) < band) nearCrack = true;
        }
        const h = hash1(px * 1.37 + py * 2.91 + pz * 4.13 + seed * 9.7);
        const h2 = hash1(px * 0.73 - py * 3.11 + pz * 1.57 + seed * 3.3);
        let col;
        if (h2 < 0.26) col = PAL.rockD;
        else if (h2 < 0.48) col = PAL.rockA;
        else if (h2 < 0.66) col = PAL.rockB;
        else if (h2 < 0.83) col = PAL.rockC;
        else col = PAL.rockLight;
        if (h < 0.12) col = PAL.rockDeep;
        // Slightly lighter weathered crust on the upper faces.
        if (qy > 0.30 && h > 0.35) col = mixC(col, PAL.rockLight, 0.25);
        let em = 0;
        if (h > 0.997) { col = PAL.amber; em = 0.72; }
        else if (h < 0.004) { col = PAL.cyan; em = 0.58; }
        if (nearCrack && h2 > 0.52) {
          const hotWarm = hash1(h * 91.7 + seed) > 0.42;
          col = mixC(col, hotWarm ? PAL.amberHi : PAL.cyanSoft, 0.52);
          em = Math.max(em, 0.13 + 0.22 * h);
        }
        chunkCells[chunk].push([px, py, pz, col, em]);
      }
    }
  }
  const chunks = [];
  let total = 0;
  for (let ci = 0; ci < 4; ci++) {
    const cells = chunkCells[ci];
    if (!cells.length) continue;
    let sx = 0, sy = 0, sz = 0;
    for (const c of cells) { sx += c[0]; sy += c[1]; sz += c[2]; }
    const cx = sx / cells.length, cy = sy / cells.length, cz = sz / cells.length;
    const mb = new MeshBuilder();
    for (const c of cells) {
      mb.box(c[0] - cx, c[1] - cy, c[2] - cz, cell, cell, cell, c[3], c[4], 0.05, 0.86, 1.0);
    }
    total += cells.length;
    chunks.push({ index: ci, mesh: uploadBuilder(mb), center: [cx, cy, cz], count: cells.length });
  }
  return { chunks, count: total, cell, radii, seed };
}

// Fleet formation: flagship centre, 14 near guards on both flanks and astern,
// 22 vanguards fanned ahead and toward the outer edges, with staggered heights.
export const FLEET_LAYOUT = [
  { type: 'flag', pos: [0, 0, 0], phase: 0.0, shieldDelay: 0.0 },
  // Near guards
  { type: 'guard', pos: [-255, -74, 250], phase: 0.7, shieldDelay: 0.55 },
  { type: 'guard', pos: [-346, -68, 42], phase: 1.9, shieldDelay: 1.35 },
  { type: 'guard', pos: [-545, 152, -302], phase: 2.6, shieldDelay: 1.9 },
  { type: 'guard', pos: [-448, 22, -132], phase: 0.4, shieldDelay: 1.05 },
  { type: 'guard', pos: [-438, 160, -38], phase: 3.1, shieldDelay: 0.85 },
  { type: 'guard', pos: [-392, -106, -458], phase: 4.2, shieldDelay: 2.45 },
  { type: 'guard', pos: [-182, 154, -642], phase: 5.0, shieldDelay: 2.0 },
  { type: 'guard', pos: [288, 26, 262], phase: 1.4, shieldDelay: 0.48 },
  { type: 'guard', pos: [348, -60, 44], phase: 2.2, shieldDelay: 1.28 },
  { type: 'guard', pos: [318, 104, -208], phase: 3.4, shieldDelay: 1.72 },
  { type: 'guard', pos: [454, 18, -134], phase: 0.9, shieldDelay: 0.98 },
  { type: 'guard', pos: [516, 136, 108], phase: 2.8, shieldDelay: 0.78 },
  { type: 'guard', pos: [394, -110, -470], phase: 4.6, shieldDelay: 2.38 },
  { type: 'guard', pos: [182, -144, -642], phase: 5.3, shieldDelay: 2.12 },
  // Vanguards
  { type: 'vanguard', pos: [-150, 28, 1080], phase: 0.3, shieldDelay: 1.55 },
  { type: 'vanguard', pos: [168, -38, 1140], phase: 1.2, shieldDelay: 1.62 },
  { type: 'vanguard', pos: [0, 128, 1302], phase: 2.4, shieldDelay: 1.45 },
  { type: 'vanguard', pos: [-24, -144, 932], phase: 3.3, shieldDelay: 2.2 },
  { type: 'vanguard', pos: [-726, 52, 1262], phase: 0.8, shieldDelay: 2.05 },
  { type: 'vanguard', pos: [-806, -86, 772], phase: 1.7, shieldDelay: 2.85 },
  { type: 'vanguard', pos: [-985, -62, 322], phase: 2.9, shieldDelay: 2.55 },
  { type: 'vanguard', pos: [-1080, 148, 522], phase: 4.0, shieldDelay: 2.5 },
  { type: 'vanguard', pos: [470, 270, 1030], phase: 5.1, shieldDelay: 2.72 },
  { type: 'vanguard', pos: [-930, -134, 1052], phase: 1.5, shieldDelay: 3.05 },
  { type: 'vanguard', pos: [728, 72, 1312], phase: 0.5, shieldDelay: 1.98 },
  { type: 'vanguard', pos: [826, -92, 806], phase: 2.0, shieldDelay: 2.78 },
  { type: 'vanguard', pos: [656, 22, 386], phase: 3.7, shieldDelay: 2.48 },
  { type: 'vanguard', pos: [886, 130, 452], phase: 4.4, shieldDelay: 2.43 },
  { type: 'vanguard', pos: [648, 182, 902], phase: 5.4, shieldDelay: 2.66 },
  { type: 'vanguard', pos: [946, -124, 1112], phase: 1.1, shieldDelay: 2.98 },
  { type: 'vanguard', pos: [-766, -110, -512], phase: 3.9, shieldDelay: 3.5 },
  { type: 'vanguard', pos: [768, -104, -532], phase: 2.6, shieldDelay: 3.42 },
  { type: 'vanguard', pos: [-606, -174, 72], phase: 4.8, shieldDelay: 3.32 },
  { type: 'vanguard', pos: [606, -164, 52], phase: 5.0, shieldDelay: 3.25 },
  { type: 'vanguard', pos: [334, 178, 1492], phase: 0.2, shieldDelay: 1.82 },
  { type: 'vanguard', pos: [-322, -194, 1512], phase: 2.1, shieldDelay: 1.9 },
];
