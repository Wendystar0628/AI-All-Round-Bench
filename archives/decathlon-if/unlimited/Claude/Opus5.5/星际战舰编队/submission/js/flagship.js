'use strict';
// ---------------------------------------------------------------------------
// FLAGSHIP (1120 voxels bow to stern).
// Motif: telescoping armour bands whose rear lips flare out, separated by dark
// ribbed collars; the hull splits forward into two blade prongs (the fork) that
// cradle the beam cannon.  Grid: x width, y up, z forward (bow at high z).
// ---------------------------------------------------------------------------
function buildFlagship() {
  const NX = 340, NY = 320, NZ = 1120;
  const S = SymModel(NX, NY, NZ); const { g, B, C, P, L, X, CX } = S;
  const rnd = U.rng(1234);
  const lerp = U.lerp, sm = U.smooth, R_ = Math.round;

  const band = S.band;

  // ======================================================================
  // MAIN BODY: six telescoping bands, each smaller toward the bow
  const SEG = [[64, 178], [178, 292], [292, 404], [404, 516], [516, 626], [626, 738]];
  const secK = (k) => (z) => { const [a, b] = SEG[k]; const f = U.sat((z - a) / (b - a)); return { c: 0, hw: 112 - 7 * k - 7 * f, y0: 48 + 3 * k + 3 * f, y1: 176 - 2 * k - 3 * f, ch: 27 }; };
  const segOf = (z) => { for (let k = 0; k < SEG.length; k++) if (z < SEG[k][1]) return k; return SEG.length - 1; };
  const bodyS = (z) => secK(segOf(U.clamp(z, 64, 737)))(U.clamp(z, 64, 737));
  // inner deep structure (seen through every gap)
  L(40, 760, (z) => { const s = bodyS(z); return { hw: s.hw - 9, y0: s.y0 + 9, y1: s.y1 - 9, ch: 22 }; }, MAT.DEEP);
  SEG.forEach(([a, b], k) => {
    band(a, b, secK(k), { m: MAT.HULL, gap: 16, inset: 12, flare: 4, lip: 7 });
    // sawtooth shoulder plates (upper flank), each proud at its rear edge
    const s0 = secK(k);
    L(a + 9, b - 16, (z) => { const s = s0(z); const f = (z - a - 9) / (b - a - 25); return { hw: s.hw + 4 * (1 - f), y0: s.y1 - 36, y1: s.y1 - 7, ch: 7 }; }, MAT.HULL2);
    B(R_(s0(a + 9).hw) + 3, R_(s0(a).y1) - 24, a + 9, R_(s0(a + 9).hw) + 4, R_(s0(a).y1) - 20, a + 30, MAT.DEEP);
    // lower chine plates
    L(a + 9, b - 16, (z) => { const s = s0(z); const f = (z - a - 9) / (b - a - 25); return { hw: s.hw + 2 * (1 - f), y0: s.y0 + 6, y1: s.y0 + 22, ch: 8 }; }, MAT.HULL2);
  });
  // side trench (deep groove band) with crossing beams and a flowing conduit
  for (let z = 92; z < 730; z++) {
    const hw = R_(bodyS(z).hw); C(hw - 13, 100, z, hw + 6, 114, z); B(hw - 14, 100, z, hw - 13, 114, z, MAT.DEEP2);
    if (z % 32 < 5) B(hw - 13, 102, z, hw - 2, 112, z, MAT.HULL3);
    if (z % 32 === 2) B(hw - 13, 104, z, hw - 1, 110, z, MAT.TRIM);
    B(hw - 13, 100, z, hw - 10, 101, z, MAT.CHASE);
  }
  // upper side window rows (tiny warm lights = scale cue)
  for (let z = 186; z < 720; z += 4) { if ((z % 112) < 84 && (z % 112) > 14) { const hw = R_(bodyS(z).hw); B(hw - 7, 158, z, hw - 7, 158, z + 1, MAT.WINDOW); B(hw - 7, 152, z + 2, hw - 7, 152, z + 2, MAT.WINDOW); } }

  // ======================================================================
  // VENTRAL KEEL: blade deepest amidships, ribbed belly, blister pods
  const keelY0 = (z) => 46 - 40 * sm(250, 440, z) * (1 - sm(570, 724, z));
  L(236, 732, (z) => ({ hw: lerp(40, 18, sm(236, 732, z)), y0: keelY0(z) + 7, y1: 54, ch: 8 }), MAT.DEEP);
  for (let k = 0; k < 6; k++) { const a = 244 + k * 82; band(a, a + 76, (z) => ({ c: 0, hw: lerp(31, 14, sm(236, 732, z)), y0: keelY0(z), y1: 52, ch: 6 }), { m: MAT.HULL2, gap: 8, inset: 5, flare: 2, lip: 4 }); }
  for (let z = 270; z < 700; z += 60) B(0, R_(keelY0(z)) - 1, z, 5, R_(keelY0(z)), z + 30, MAT.GLOW_DIM);
  L(300, 624, (z) => ({ c: 68, hw: 22, y0: lerp(40, 32, sm(300, 380, z) - sm(560, 624, z)), y1: 54, ch: 7 }), MAT.HULL);
  for (let z = 310; z < 614; z += 26) B(48, 31, z, 89, 36, z + 4, MAT.DEEP);
  for (let z = 200; z < 716; z += 22) B(46, 42, z, R_(bodyS(z).hw) - 6, 54, z + 4, MAT.HULL3);
  for (let z = 211; z < 716; z += 22) B(48, 47, z, R_(bodyS(z).hw) - 8, 50, z + 9, MAT.DEEP);

  // ======================================================================
  // DORSAL TIERS rising to the crown (stepped ziggurat, gaps between plates)
  const t1Y1 = (z) => lerp(186, 194, sm(150, 640, z));
  L(150, 744, (z) => ({ hw: lerp(60, 78, sm(150, 260, z)) - 22 * sm(650, 744, z), y0: 168, y1: t1Y1(z), ch: 7 }), MAT.HULL);
  for (let z = 236; z < 730; z += 96) { C(0, t1Y1(z) - 6, z, 90, t1Y1(z) + 2, z + 5); B(0, t1Y1(z) - 7, z, 90, t1Y1(z) - 6, z + 5, MAT.DEEP); }
  const t2Y1 = (z) => lerp(206, 232, sm(220, 640, z));
  L(220, 734, (z) => ({ hw: 54 - 12 * sm(640, 734, z), y0: 186, y1: t2Y1(z) - 5, ch: 5 }), MAT.DEEP);
  for (let k = 0; k < 6; k++) { const z0 = 226 + k * 70; band(z0, z0 + 66, (z) => ({ c: 0, hw: 57 - 12 * sm(640, 734, z), y0: t2Y1(z) - 12, y1: t2Y1(z), ch: 5 }), { m: k % 2 ? MAT.HULL2 : MAT.HULL, gap: 8, inset: 5, flare: 2, lip: 4 }); }
  const spY1 = (z) => lerp(226, 262, sm(270, 630, z));
  L(270, 640, (z) => ({ hw: 22, y0: 204, y1: spY1(z) - 4, ch: 4 }), MAT.DEEP);
  L(270, 640, (z) => ({ hw: 25, y0: spY1(z) - 5, y1: spY1(z), ch: 3 }), MAT.HULL);
  // spine fins with through-gaps
  for (let z = 284; z < 630; z += 38) {
    const top = R_(spY1(z) + 15 - ((z / 38) % 2) * 6);
    B(0, R_(spY1(z)), z, 11, top, z + 15, MAT.HULL3);
    B(12, R_(spY1(z)) - 16, z + 2, 30, R_(spY1(z)) - 5, z + 13, MAT.HULL2);
    C(0, R_(spY1(z)) + 3, z + 4, 11, top - 4, z + 9);
    B(0, top, z, 3, top + 1, z + 15, MAT.TRIM);
  }
  B(0, 210, 270, 2, 212, 640, MAT.GLOW);
  // dorsal sensor blocks and vents on tier 1
  for (let z = 170; z < 640; z += 48) { B(62, R_(t1Y1(z)), z, 70, R_(t1Y1(z)) + 4, z + 20, MAT.HULL2); B(63, R_(t1Y1(z)) + 4, z + 2, 69, R_(t1Y1(z)) + 4, z + 18, MAT.DEEP); }

  // ======================================================================
  // CROWN (houses the command bridge): stepped block with visor and forked crest
  L(632, 804, (z) => ({ hw: 78 - 8 * sm(786, 804, z), y0: 182, y1: 266 - 8 * sm(774, 804, z), ch: 15 }), MAT.HULL);
  L(622, 648, () => ({ hw: 86, y0: 186, y1: 240, ch: 12 }), MAT.HULL3);
  L(648, 652, () => ({ hw: 84, y0: 190, y1: 236, ch: 11 }), MAT.TRIM);
  for (let k = 0; k < 4; k++) { const z0 = 656 + k * 34; B(72, 214, z0, 84 - k * 2, 256 - k * 7, z0 + 24, k % 2 ? MAT.HULL2 : MAT.HULL3); B(84 - k * 2, 226, z0 + 4, 85 - k * 2, 244 - k * 7, z0 + 20, MAT.DEEP); B(72, 210, z0 + 25, 80, 252, z0 + 33, MAT.DEEP); }
  // stepped mast tower on the crown roof (the silhouette's peak), dark gaps between tiers
  L(664, 776, (z) => ({ hw: 54 - 8 * sm(756, 776, z), y0: 262, y1: 280, ch: 10 }), MAT.HULL2);
  L(664, 668, () => ({ hw: 57, y0: 262, y1: 282, ch: 11 }), MAT.HULL3);
  L(672, 764, () => ({ hw: 40, y0: 280, y1: 283, ch: 8 }), MAT.DEEP);
  L(674, 762, (z) => ({ hw: 36 - 6 * sm(744, 762, z), y0: 283, y1: 298, ch: 8 }), MAT.HULL);
  L(674, 678, () => ({ hw: 39, y0: 283, y1: 300, ch: 9 }), MAT.HULL3);
  L(684, 748, () => ({ hw: 22, y0: 298, y1: 301, ch: 5 }), MAT.DEEP);
  L(686, 744, () => ({ hw: 18, y0: 301, y1: 310, ch: 5 }), MAT.HULL3);
  for (let z = 680; z < 770; z += 12) B(R_(54 - 8 * sm(756, 776, z)), 266, z, R_(54 - 8 * sm(756, 776, z)), 276, z + 6, MAT.DEEP);
  for (let z = 682; z < 760; z += 6) B(36, 288, z, 36, 288, z + 2, MAT.WINDOW);
  // forked crest fins on the tower top
  for (let k = 0; k < 2; k++) { B(6 + k * 14, 310, 694 + k * 10, 11 + k * 14, 318 - k * 4, 734 + k * 6, MAT.HULL2); B(6 + k * 14, 318 - k * 4, 698 + k * 10, 11 + k * 14, 318 - k * 4, 730 + k * 6, MAT.TRIM); B(11 + k * 14, 312, 704 + k * 10, 11 + k * 14, 315, 724 + k * 6, MAT.GLOW_DIM); }
  B(0, 310, 716, 2, 316, 728, MAT.TRIM);
  B(40, 262, 690, 58, 268, 756, MAT.HULL3);
  for (let k = 0; k < 3; k++) L(784 + k * 5, 792 + k * 5, () => ({ hw: 68 - k * 8, y0: 248 - k * 2, y1: 255 - k * 3, ch: 6 }), k % 2 ? MAT.HULL3 : MAT.HULL);
  // chin under the observation window
  for (let k = 0; k < 3; k++) L(786 + k * 6, 792 + k * 6, () => ({ hw: 70 - k * 9, y0: 182 + k * 2, y1: 193 - k * 4, ch: 8 }), k % 2 ? MAT.HULL2 : MAT.HULL3);
  C(-63, 194, 788, 62, 201, 808);
  for (let x = -60; x <= 56; x += 8) B(x, 194, 790, x + 2, 194, 791, MAT.GLOW_DIM);
  // forked crest fins
  for (let k = 0; k < 2; k++) { B(16 + k * 22, 269, 664 + k * 12, 22 + k * 22, 282 - k * 5, 712 + k * 10, MAT.HULL2); B(16 + k * 22, 282 - k * 5, 668 + k * 12, 22 + k * 22, 282 - k * 5, 708 + k * 10, MAT.TRIM); B(22 + k * 22, 272, 676 + k * 12, 22 + k * 22, 276, 700 + k * 10, MAT.GLOW_DIM); }
  B(0, 269, 700, 2, 274, 724, MAT.TRIM);

  // ======================================================================
  // SPONSONS (hangar wings) with their own plate bands
  const spZ0 = 238, spZ1 = 748;
  const spHW = (z) => lerp(150, 176, sm(spZ0, spZ0 + 40, z)) - 6 * sm(424, 432, z) - 6 * sm(578, 586, z) - 66 * sm(694, spZ1, z);
  L(spZ0, spZ1, (z) => ({ c: 0, hw: spHW(z), y0: 74 + 14 * sm(694, spZ1, z), y1: 146 - 12 * sm(694, spZ1, z), ch: 13 }), MAT.HULL);
  const spSec = (z) => ({ c: 0, hw: spHW(z) + 2, y0: 84, y1: 138, ch: 10 });
  for (const [a, b] of [[262, 345], [345, 428], [428, 505], [505, 582]]) band(a, b, spSec, { m: MAT.HULL2, gap: 8, inset: 6, flare: 3, lip: 5 });
  band(694, 744, (z) => ({ c: 0, hw: spHW(z) + 2, y0: 88, y1: 134, ch: 10 }), { m: MAT.HULL2, gap: 0, flare: 3, lip: 5 });
  // recessed gallery slot along the sponson flank: deep, with struts, a conduit and lit windows
  for (let z = 266; z < 584; z++) {
    const hw = R_(spHW(z)) + 2;
    C(hw - 9, 113, z, hw + 6, 130, z);
    B(hw - 10, 113, z, hw - 9, 130, z, MAT.DEEP2);
    B(hw - 9, 113, z, hw - 3, 113, z, MAT.DEEP); B(hw - 9, 130, z, hw - 4, 130, z, MAT.DEEP);
    if (z % 14 < 2) B(hw - 9, 114, z, hw - 3, 129, z, MAT.HULL2);
    if (z % 14 === 7) { B(hw - 9, 120, z, hw - 9, 121, z, MAT.WINDOW); B(hw - 9, 125, z - 1, hw - 9, 125, z + 1, MAT.WINDOW); }
    if (z % 14 === 3) B(hw - 8, 129, z, hw - 7, 129, z + 7, MAT.GLOW_DIM);
    B(hw - 9, 116, z, hw - 8, 116, z, MAT.CHASE);
  }
  // stepped buttress ribs between the band lips (above and below the gallery)
  for (let z = 296; z < 576; z += 41) {
    if ([345, 428, 505].some((lz) => Math.abs(z - lz) < 14)) continue;
    const hw = R_(spHW(z + 3)) + 2;
    B(hw - 2, 92, z, hw + 4, 112, z + 6, MAT.HULL3); B(hw - 2, 86, z + 1, hw + 2, 91, z + 5, MAT.HULL2);
    B(hw - 2, 131, z, hw + 3, 140, z + 6, MAT.HULL3);
    B(hw + 4, 94, z + 2, hw + 4, 110, z + 4, MAT.TRIM); B(hw + 3, 132, z + 2, hw + 3, 138, z + 4, MAT.GLOW_DIM);
  }
  // sponson under-skirt: recessed deep band with ribs
  for (let z = spZ0 + 8; z < 692; z++) {
    const hw = R_(spHW(z));
    C(hw - 7, 74, z, hw + 6, 89, z); B(hw - 8, 74, z, hw - 7, 89, z, MAT.DEEP);
    if (z % 16 < 3) B(hw - 7, 74, z, hw - 2, 89, z, MAT.HULL2);
    if (z % 16 === 9) B(hw - 7, 86, z, hw - 6, 86, z, MAT.GLOW_DIM);
  }
  // sponson top deck with turret pedestals
  L(spZ0 + 20, 698, () => ({ c: 128, hw: 33, y0: 146, y1: 150, ch: 2 }), MAT.HULL3);
  B(98, 146, spZ0 + 20, 102, 149, 698, MAT.DEEP);
  for (let z = spZ0 + 30; z < 690; z += 6) B(158, 150, z, 160, 150, z + 2, MAT.DEEP);
  const turretMounts = [];
  for (let i = 0; i < 8; i++) {
    const z = 292 + i * 56;
    g.cyl('y', X(130), z, 13, 150, 152, MAT.HULL2); g.cyl('y', X(130), z, 11, 153, 154, MAT.TRIM);
    g.cyl('y', X(130), z, 8, 150, 156, MAT.DEEP); g.cyl('y', X(130), z, 14, 150, 150, MAT.DEEP2);
    B(110, 150, z - 4, 114, 153, z + 4, MAT.HULL2); B(146, 150, z - 3, 150, 152, z + 3, MAT.GUN);
    turretMounts.push({ g: [X(130), 156, z], side: 1 }); turretMounts.push({ g: [NX - 1 - X(130), 156, z], side: -1 });
  }
  // dorsal turrets on tier 1
  for (const z of [200, 600]) {
    g.cyl('y', X(46), z, 12, 190, 196, MAT.HULL2); g.cyl('y', X(46), z, 8, 190, 197, MAT.DEEP);
    turretMounts.push({ g: [X(46), 197, z], side: 1 }); turretMounts.push({ g: [NX - 1 - X(46), 197, z], side: -1 });
  }
  // sponson rear: stepped tail with side engine
  L(spZ0 - 30, spZ0, (z) => ({ c: 132, hw: 26 - 8 * sm(spZ0 - 10, spZ0 - 30, z), y0: 84, y1: 136, ch: 10 }), MAT.HULL2);
  L(spZ0 - 4, spZ0 + 2, () => ({ c: 132, hw: 30, y0: 80, y1: 140, ch: 12 }), MAT.HULL3);
  S.nozzle(132, 110, 13, spZ0 - 30, 26, 2);
  // through gaps between body and wing at the root (open truss)
  for (let z = spZ0 + 6; z < spZ0 + 62; z += 14) C(104, 90, z, 118, 132, z + 8);

  // ---- HANGAR inside the sponson (both sides, camera uses the port one)
  const hg = { dx0: 70, dx1: 156, y0: 80, y1: 140, z0: 304, z1: 690, mouthZ0: 592, mouthZ1: 686 };
  buildHangarInto(S, hg, rnd);

  // ======================================================================
  // FORKED PROW: two blade prongs, wide gap, inward hook at the tips
  const prC = (z) => lerp(52, 96, sm(660, 1010, z)) - 18 * sm(1030, 1119, z);
  const prHW = (z) => lerp(34, 15, sm(660, 1060, z)) - 5 * sm(1080, 1119, z);
  const prY0 = (z) => lerp(54, 90, sm(680, 1119, z));
  const prY1 = (z) => lerp(196, 150, sm(680, 1119, z));
  const prS = (z) => ({ c: prC(z), hw: prHW(z), y0: prY0(z), y1: prY1(z), ch: 7 });
  L(650, 1119, (z) => { const s = prS(z); return { c: s.c, hw: s.hw - 6, y0: s.y0 + 6, y1: s.y1 - 6, ch: 8 }; }, MAT.DEEP);
  for (let k = 0; k < 7; k++) { const a = 676 + k * 62; band(a, Math.min(1119, a + 62), prS, { m: k % 2 ? MAT.HULL2 : MAT.HULL, gap: k < 6 ? 11 : 0, inset: 6, flare: 3, lip: 5, inner: true }); }
  // terraced top steps
  for (let k = 0; k < 6; k++) {
    const z0 = 712 + k * 58;
    L(z0, z0 + 40, (z) => ({ c: prC(z) + 3, hw: prHW(z) - 7, y0: prY1(z), y1: prY1(z) + 6 - k * 0.5, ch: 4 }), k % 2 ? MAT.HULL3 : MAT.HULL);
    L(z0 + 5, z0 + 34, (z) => ({ c: prC(z) + 3, hw: prHW(z) - 13, y0: prY1(z) + 6, y1: prY1(z) + 9, ch: 3 }), MAT.HULL2);
    B(R_(prC(z0 + 20)) - 2, R_(prY1(z0 + 20)) + 9, z0 + 8, R_(prC(z0 + 20)) + 6, R_(prY1(z0 + 20)) + 10, z0 + 30, MAT.TRIM);
  }
  // inner faces: deep slots with seam lights facing the cannon
  for (let z = 724; z < 1090; z += 26) {
    const ix = R_(prC(z) - prHW(z));
    B(ix - 1, 102, z, ix + 3, 136, z + 18, MAT.DEEP2);
    B(ix - 1, 104, z + 2, ix, 134, z + 16, MAT.GLOW_DIM);
    B(ix - 3, 98, z + 18, ix + 1, 140, z + 22, MAT.HULL3);
  }
  // through slot splitting each prong into upper and lower blades near the tip
  for (let z = 930; z < 1100; z++) { const c = prC(z), hw = prHW(z); C(R_(c - hw) - 4, 114, z, R_(c + hw) + 4, 124, z); }
  for (const z of [974, 1036]) { B(R_(prC(z) - prHW(z)) + 2, 112, z, R_(prC(z) + prHW(z)) - 2, 126, z + 6, MAT.HULL2); B(R_(prC(z) - prHW(z)) + 4, 118, z - 1, R_(prC(z) + prHW(z)) - 4, 120, z + 7, MAT.GLOW_DIM); }
  for (let z = 932; z < 1096; z += 3) B(R_(prC(z) + prHW(z)) - 6, 113, z, R_(prC(z) + prHW(z)) - 5, 113, z, MAT.GLOW_DIM);
  // hooked tips: stepped point
  for (let k = 0; k < 4; k++) L(1100 + k * 5, 1104 + k * 5, (z) => ({ c: prC(z) - 2 - k * 2, hw: prHW(z) - k * 2 + 2, y0: prY0(z) + 4 + k * 4, y1: prY1(z) - 4 - k * 4, ch: 5 }), k % 2 ? MAT.HULL3 : MAT.HULL);
  for (let z = 1030; z < 1086; z += 8) P(R_(prC(z) + prHW(z)) - 8, R_(prY1(z)) - 4, z, R_(prC(z) + prHW(z)) + 4, R_(prY1(z)) + 12, z + 3, MAT.ACCENT);
  // prong undersides: ribs
  for (let z = 760; z < 1090; z += 18) B(R_(prC(z) - prHW(z)) + 6, R_(prY0(z)) - 3, z, R_(prC(z) + prHW(z)) - 6, R_(prY0(z)), z + 4, MAT.HULL2);

  // ======================================================================
  // BEAM CANNON: grows from the body into the fork; base, barrel, emitter
  L(688, 842, (z) => ({ hw: lerp(48, 26, sm(700, 842, z)), y0: lerp(68, 94, sm(700, 842, z)), y1: lerp(168, 146, sm(700, 842, z)), ch: 14 }), MAT.GUN);
  for (let k = 0; k < 5; k++) L(724 + k * 22, 731 + k * 22, (z) => ({ hw: lerp(52, 30, sm(700, 842, z)), y0: lerp(64, 90, sm(700, 842, z)), y1: lerp(172, 150, sm(700, 842, z)), ch: 15 }), MAT.HULL3);
  for (let k = 0; k < 5; k++) { const z = 733 + k * 22; const yt = R_(lerp(168, 146, sm(700, 842, z))); B(0, yt + 1, z, 18, yt + 2, z + 11, MAT.CHARGE); B(R_(lerp(48, 26, sm(700, 842, z))) - 3, 110, z, R_(lerp(48, 26, sm(700, 842, z))), 128, z + 11, MAT.CHARGE); }
  L(820, 1082, (z) => ({ hw: lerp(22, 16, sm(820, 1082, z)), y0: lerp(96, 102, sm(820, 1082, z)), y1: lerp(140, 134, sm(820, 1082, z)), ch: 7 }), MAT.GUN);
  for (let z = 846; z < 1070; z += 42) {
    L(z, z + 8, (zz) => ({ hw: lerp(29, 23, sm(820, 1082, zz)), y0: lerp(89, 95, sm(820, 1082, zz)), y1: lerp(147, 141, sm(820, 1082, zz)), ch: 9 }), MAT.HULL);
    L(z + 8, z + 9, (zz) => ({ hw: lerp(27, 21, sm(820, 1082, zz)), y0: lerp(91, 97, sm(820, 1082, zz)), y1: lerp(145, 139, sm(820, 1082, zz)), ch: 9 }), MAT.TRIM);
  }
  for (let z = 822; z < 1076; z += 10) {
    const hw = R_(lerp(22, 16, sm(820, 1082, z)));
    B(hw - 1, 110, z, hw, 126, z + 6, MAT.CHARGE);
    B(0, R_(lerp(140, 134, sm(820, 1082, z))), z, 4, R_(lerp(140, 134, sm(820, 1082, z))), z + 6, MAT.CHARGE);
  }
  // muzzle: four-pronged emitter around a deep glowing bore
  L(1074, 1100, () => ({ hw: 21, y0: 93, y1: 143, ch: 9 }), MAT.GUN);
  C(-30, 110, 1086, 30, 126, 1101); C(4, 89, 1086, 30, 147, 1101);
  g.cyl('z', CX - 0.5, 118, 9, 1060, 1101, 0);
  g.cyl('z', CX - 0.5, 118, 11, 1058, 1062, MAT.MUZZLE);
  g.cyl('z', CX - 0.5, 118, 5, 1062, 1072, MAT.CORE);
  for (let z = 1066; z < 1098; z += 8) { g.cyl('z', CX - 0.5, 118, 10, z, z, MAT.CHARGE); g.cyl('z', CX - 0.5, 118, 9, z, z, 0); }
  // thin supports between barrel and prongs (the gap stays open)
  for (const z of [880, 1000]) { B(16, 114, z, R_(prC(z) - prHW(z)) + 2, 120, z + 6, MAT.HULL2); B(16, 116, z + 2, R_(prC(z) - prHW(z)), 117, z + 4, MAT.GLOW_DIM); }

  // ======================================================================
  // STERN ENGINE BLOCK: nozzles deep in receding frames
  L(20, 78, (z) => ({ hw: lerp(84, 98, sm(20, 78, z)), y0: lerp(62, 56, sm(20, 78, z)), y1: lerp(164, 170, sm(20, 78, z)), ch: 25 }), MAT.HULL2);
  L(8, 22, () => ({ hw: 78, y0: 70, y1: 156, ch: 22 }), MAT.DEEP);
  for (let z = 30; z < 76; z += 12) L(z, z + 6, () => ({ hw: 101, y0: 64, y1: 164, ch: 27 }), MAT.HULL);
  for (let z = 36; z < 76; z += 12) L(z, z + 1, () => ({ hw: 102, y0: 70, y1: 158, ch: 27 }), MAT.TRIM);
  S.nozzle(0, 112, 26, 0, 48, 3);
  S.nozzle(52, 148, 15, 4, 34, 2);
  S.nozzle(52, 78, 15, 4, 34, 2);
  S.nozzle(88, 112, 13, 10, 30, 2);
  for (const y of [40, 186]) L(20, 124, (z) => ({ c: 70, hw: 6, y0: y === 40 ? lerp(38, 58, sm(20, 124, z)) : 168, y1: y === 40 ? 64 : lerp(190, 172, sm(20, 124, z)), ch: 2 }), MAT.HULL3);
  for (const y of [40, 186]) B(69, y === 40 ? 44 : 176, 24, 70, y === 40 ? 52 : 184, 60, MAT.GLOW_DIM);

  // ======================================================================
  // detail scatter around transitions (quiet mid-flank)
  greebles(g, rnd, X(60), 190, 210, X(90), 194, 630, 50, [MAT.HULL2, MAT.DEEP, MAT.TRIM, MAT.HULL3], 4);
  greebles(g, rnd, X(30), 214, 230, X(52), 218, 640, 40, [MAT.HULL2, MAT.DEEP, MAT.HULL3], 3);
  greebles(g, rnd, X(70), 164, 40, X(100), 172, 170, 40, [MAT.HULL2, MAT.DEEP, MAT.TRIM], 4);
  greebles(g, rnd, X(34), 140, 830, X(54), 166, 900, 26, [MAT.HULL2, MAT.DEEP, MAT.GUN], 4);
  P(150, 120, 700, 172, 126, 760, MAT.ACCENT);
  const bmp = U.bump;
  hullDetail(g, CX, {
    pz: 34, py: 16, px: 22, pz2: 36,
    dens: (z) => 0.35 + 0.7 * Math.max(bmp(z, 20, 60, 170, 250), bmp(z, 560, 600, 700, 760), bmp(z, 730, 780, 880, 960), 0.45 * bmp(z, 250, 300, 520, 560)),
    skip: (x, y, z) => (x - CX >= hg.dx0 - 6 && x - CX <= hg.dx1 + 6 && y >= hg.y0 - 8 && y <= hg.y1 + 10 && z >= hg.z0 - 8 && z <= hg.z1 + 8) || (x - CX >= 150 && y >= 70 && y <= 150 && z >= 580 && z <= 700) || (y > 112 && y < 131 && x - CX > 150) || (y > 186 && z > 630 && z < 806 && x - CX < 80),
  });
  g.mirrorX();
  // asymmetric hull numbers (accent blocks on the port flank only)
  for (let i = 0; i < 5; i++) g.paint(CX - 170, 92, 470 + i * 7, CX - 160, 100, 473 + i * 7, i % 2 ? MAT.ACCENT : MAT.HULL3);
  // bridge interior (needs mirrored shell first)
  const br = buildBridgeInto(g, CX);
  const origin = [CX, 118, 560];
  const L2 = (p) => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  const nozzles = [
    { p: [CX - 0.5, 112, 0], r: 26 }, { p: [X(52), 148, 4], r: 15 }, { p: [NX - 1 - X(52), 148, 4], r: 15 },
    { p: [X(52), 78, 4], r: 15 }, { p: [NX - 1 - X(52), 78, 4], r: 15 }, { p: [X(88), 112, 10], r: 13 }, { p: [NX - 1 - X(88), 112, 10], r: 13 },
    { p: [X(132), 110, spZ0 - 30], r: 13 }, { p: [NX - 1 - X(132), 110, spZ0 - 30], r: 13 },
  ].map((n) => ({ p: L2(n.p), r: n.r }));
  return {
    grid: g, origin,
    meta: {
      nozzles, turretMounts: turretMounts.map((t) => ({ p: L2(t.g), side: t.side })),
      muzzle: L2([CX - 0.5, 118, 1100]), chargeAxis: [733, 1076, 28, 0],
      hangar: { x0: hg.dx0, x1: hg.dx1, y0: hg.y0 - origin[1], y1: hg.y1 - origin[1], z0: hg.z0 - origin[2], z1: hg.z1 - origin[2], mz0: hg.mouthZ0 - origin[2], mz1: hg.mouthZ1 - origin[2], outer: 168, berths: hg.berths.map(L2) },
      bridge: { min: L2(br.min), max: L2(br.max), hub: L2(br.hub), window: L2(br.window), consoles: br.consoles.map(L2) },
      shield: { c: [0, 12, 10], r: [215, 180, 640] },
      length: 1120,
    },
    classify: (x, y, z) => {
      if (x >= br.min[0] && x <= br.max[0] && y >= br.min[1] && y <= br.max[1] && z >= br.min[2] && z <= br.max[2]) return 1;
      const ax = Math.abs(x - CX + 0.5);
      if (ax >= hg.dx0 + 2 && ax <= hg.dx1 - 1 && y > hg.y0 && y < hg.y1 && z > hg.z0 && z < hg.z1) return 2;
      return 0;
    },
  };
}
