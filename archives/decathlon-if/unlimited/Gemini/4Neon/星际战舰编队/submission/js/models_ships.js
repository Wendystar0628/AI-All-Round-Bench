// js/models_ships.js - Masterpiece True 1-Unit Voxel Fleet Models ("双戟叠曜" Split-Lance Lamellar Motif):
// Flagship (1128x384x234), Close-Escort (184x112x68), Vanguard Escort (216x144x48),
// Arrowhead Carrier Shuttle (30x20x10), Pulse Turrets, Hover Pylons, Quad CIWS Turrets, Voxel Missiles.
window.App = window.App || {};

(function (App) {
  const VoxelGrid = App.VoxelGrid;
  const M = App.MAT;

  // Helper: stepped sloped hull profile along Z using integer voxel slabs
  function addSteppedHullSlices(g, zStart, zEnd, stepZ, profileFn) {
    for (let z = zStart; z <= zEnd; z += stepZ) {
      const z1 = Math.min(zEnd, z + stepZ - 1);
      const t = (z - zStart) / Math.max(1, zEnd - zStart);
      profileFn(g, z, z1, t);
    }
  }

  // Helper: deeply recessed multi-stepped octagonal engine bell with internal baffle vanes & glowing reactor core
  function addEngineBell(g, cx, cy, zBack, depth, rOuter, rInner, hasGoldRing = true) {
    const zFront = zBack + depth;
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const frac0 = s / steps;
      const frac1 = (s + 1) / steps;
      const zb = Math.round(zBack + frac0 * depth);
      const zf = Math.round(zBack + frac1 * depth);
      const rO = rOuter - (steps - 1 - s) * Math.max(1, Math.round(rOuter * 0.065));
      const rI = Math.max(2, rInner - s * 0.55);
      const mat = s === 0 ? M.ARMOR_DARK_SLATE : (s <= 2 ? M.ARMOR_SLATE : M.HULL_MID);
      g.fillCylinderZ(cx, cy, zb, zf, rO, rI, mat, 0.78);
    }
    // Crisp metallic nozzle lip & sculpted exterior cooling fins at rear rim
    g.fillCylinderZ(cx, cy, zBack - 3, zBack + 1, rOuter * 0.94, rInner + 1, M.METAL_STEEL, 0.78);
    g.fillCylinderZ(cx, cy, zBack - 1, zBack + 1, rInner + 1.5, rInner - 0.5, M.FRAME_DEEP, 0.78);
    if (hasGoldRing) {
      g.fillCylinderZ(cx, cy, zBack + Math.round(depth * 0.24), zBack + Math.round(depth * 0.34), rOuter + 1.5, rOuter - 1, M.METAL_GOLD, 0.78);
      if (rOuter >= 16) {
        // 4 Radial external thruster mounting struts gripping the outer bell!
        const rz0 = zBack + Math.round(depth * 0.16), rz1 = zFront - 4;
        g.fillBox(cx - 2, cy + Math.round(rOuter * 0.85), rz0, cx + 2, cy + Math.round(rOuter + 4), rz1, M.FRAME_DARK);
        g.fillBox(cx - 2, cy - Math.round(rOuter + 4), rz0, cx + 2, cy - Math.round(rOuter * 0.85), rz1, M.FRAME_DARK);
        g.fillBox(cx + Math.round(rOuter * 0.85), cy - 2, rz0, cx + Math.round(rOuter + 4), cy + 2, rz1, M.FRAME_DARK);
      }
    }
    // Deep dark cavity wall lining
    g.fillCylinderZ(cx, cy, zBack + 2, zFront - 3, rInner + 1.5, rInner - 1.5, M.FRAME_DEEP, 0.78);
    // Radial interior thrust-vector baffle vanes
    const vaneLen = Math.max(2, Math.round(rInner * 0.48));
    const vz0 = zBack + 3, vz1 = zFront - 6;
    g.fillBox(cx - 1, cy + rInner - vaneLen, vz0, cx + 1, cy + rInner, vz1, M.FRAME_DARK);
    g.fillBox(cx - 1, cy - rInner, vz0, cx + 1, cy - rInner + vaneLen, vz1, M.FRAME_DARK);
    g.fillBox(cx + rInner - vaneLen, cy - 1, vz0, cx + rInner, cy + 1, vz1, M.FRAME_DARK);
    if (cx > rInner + 2) {
      g.fillBox(cx - rInner, cy - 1, vz0, cx - rInner + vaneLen, cy + 1, vz1, M.FRAME_DARK);
    }
    // Blazing deep thruster core plate + inner glowing plasma ring
    g.fillCylinderZ(cx, cy, zFront - 5, zFront, rInner - 0.5, 0, M.EMIT_CYAN_HOT, 0.72);
    g.fillCylinderZ(cx, cy, zBack + Math.round(depth * 0.42), zBack + Math.round(depth * 0.49), rInner, rInner - 2, M.EMIT_CYAN, 0.78);
    if (rInner >= 10) {
      // Dark reactor central spike cone inside giant primary engines
      g.fillCylinderZ(cx, cy, zFront - 16, zFront - 2, rInner * 0.30, 0, M.FRAME_DARK, 0.65);
      g.fillCylinderZ(cx, cy, zFront - 19, zFront - 14, rInner * 0.16, 0, M.METAL_GOLD, 0.65);
      g.fillCylinderZ(cx, cy, zFront - 21, zFront - 19, rInner * 0.10, 0, M.EMIT_CYAN_HOT, 0.65);
    }
  }

  // Helper: stamp a crisp architectural detail cluster (recessed hatch, vent slots & gold collar) on dorsal deck
  function addDeckDetailCluster(g, x0, x1, ySurf, z0, z1, hasGlow = true) {
    g.fillBox(x0, ySurf, z0, x1, ySurf + 2, z1, M.ARMOR_SLATE);
    g.fillBox(x0 + 2, ySurf + 1, z0 + 2, x1 - 2, ySurf + 3, z1 - 2, M.FRAME_DARK);
    for (let z = z0 + 4; z <= z1 - 4; z += 5) {
      g.fillBox(x0 + 3, ySurf + 2, z, x1 - 3, ySurf + 3, z + 2, M.ARMOR_DARK_SLATE);
    }
    g.fillBox(x0, ySurf + 2, z0, x1, ySurf + 3, z0 + 1, M.METAL_GOLD);
    g.fillBox(x0, ySurf + 2, z1 - 1, x1, ySurf + 3, z1, M.METAL_GOLD);
    if (hasGlow) {
      g.fillBox(x0 + 3, ySurf + 2, Math.round((z0 + z1) * 0.5) - 1, x1 - 3, ySurf + 2, Math.round((z0 + z1) * 0.5) + 1, M.EMIT_CYAN);
    }
  }

  // =========================================================================
  // 1. FLAGSHIP ("Aurelia-Class Dreadnought") — 1128 x 384 x 234 voxels
  //    z: [-560, +568] (+Z = Bow), x: [-192, +192] (mirrorX), y: [-90, +144]
  // =========================================================================
  function buildFlagship() {
    const g = new VoxelGrid(true);

    // --- A. SCULPTED SPLIT-LANCE BIFURCATED PROW (z = +170 .. +568) ---
    // 6 monumental chamfered lamellar armor terraces tapering gracefully to twin armored lance prongs!
    const prowTiers = [
      { z0: 170, z1: 244, xIn: 26, xOut: 104, yTop: 48, yBot: -38, bev: 7 },
      { z0: 248, z1: 326, xIn: 28, xOut:  94, yTop: 42, yBot: -33, bev: 6 },
      { z0: 330, z1: 404, xIn: 30, xOut:  82, yTop: 35, yBot: -27, bev: 6 },
      { z0: 408, z1: 472, xIn: 31, xOut:  68, yTop: 28, yBot: -21, bev: 5 },
      { z0: 476, z1: 532, xIn: 32, xOut:  54, yTop: 20, yBot: -15, bev: 4 },
      { z0: 534, z1: 562, xIn: 32, xOut:  43, yTop: 13, yBot:  -9, bev: 3 },
    ];
    for (let ti = 0; ti < prowTiers.length; ti++) {
      const p = prowTiers[ti];
      // Chamfered lamellar ceramic-titanium armored prow block (rich beveled silhouette, zero boxy cubes!)
      g.fillBevelBoxZ(p.xIn, p.yBot, p.z0, p.xOut, p.yTop, p.z1, p.bev, M.HULL_MAIN, 3);
      // Stepped upper bright ceramic terrace carapace (broad quiet top plane with crisp gold inner lip!)
      if (p.xOut - p.xIn > 16) {
        g.fillBox(p.xIn + p.bev, p.yTop + 1, p.z0 + 3, p.xOut - p.bev - 3, p.yTop + 4, p.z1 - 3, M.HULL_LIGHT);
        g.fillBox(p.xIn + 2, p.yTop - p.bev + 1, p.z0 + 1, p.xIn + 5, p.yTop - p.bev + 3, p.z1 - 1, M.METAL_GOLD);
      }
      // Sculpted lower dark-slate armored keel cheek & upper shoulder bevel belt
      g.fillBox(p.xOut - 3, p.yBot + p.bev, p.z0, p.xOut, p.yBot + p.bev + 7, p.z1, M.ARMOR_SLATE);
      g.fillBox(p.xOut - 3, p.yTop - p.bev - 5, p.z0, p.xOut, p.yTop - p.bev, p.z1, M.ARMOR_SLATE);

      // Recessed lateral conduit canyon with periodic armored clamp ribs!
      const midY = Math.round((p.yTop + p.yBot) * 0.5);
      g.carveBox(p.xOut - 3, midY - 4, p.z0 + 3, p.xOut + 1, midY + 4, p.z1 - 3);
      g.fillBox(p.xOut - 5, midY - 3, p.z0 + 3, p.xOut - 3, midY + 3, p.z1 - 3, M.FRAME_DEEP);
      g.fillBox(p.xOut - 4, midY, p.z0 + 5, p.xOut - 3, midY + 1, p.z1 - 5, M.EMIT_CYAN);
      for (let rz = p.z0 + 10; rz <= p.z1 - 10; rz += 18) {
        g.fillBox(p.xOut - 3, midY - 4, rz, p.xOut, midY + 4, rz + 3, M.ARMOR_DARK_SLATE);
        g.fillBox(p.xOut - 1, midY - 2, rz + 1, p.xOut + 1, midY + 2, rz + 2, M.METAL_GOLD);
      }

      // Inner canyon wall armor buttresses facing the Spinal Main Cannon!
      for (let rz = p.z0 + 8; rz <= p.z1 - 8; rz += 16) {
        g.fillBox(p.xIn - 2, p.yBot + p.bev + 3, rz, p.xIn + 2, p.yTop - p.bev - 2, rz + 5, M.FRAME_DARK);
        g.fillBox(p.xIn - 3, midY - 2, rz + 1, p.xIn - 1, midY + 2, rz + 4, M.METAL_GOLD);
      }
      g.fillBox(p.xIn - 1, midY, p.z0 + 4, p.xIn, midY + 1, p.z1 - 4, M.EMIT_CYAN);

      // Ventral stepped lower prow armor ridge
      g.fillBox(p.xIn + 5, p.yBot - 3, p.z0 + 3, p.xOut - p.bev - 4, p.yBot, p.z1 - 3, M.ARMOR_DARK_SLATE);

      // Deep dark recessed structural expansion channel between prow tiers!
      if (ti < prowTiers.length - 1) {
        const nz = prowTiers[ti + 1];
        g.fillBevelBoxZ(p.xIn + 2, nz.yBot + 3, p.z1 + 1, nz.xOut - 3, nz.yTop - 3, nz.z0 - 1, Math.max(2, nz.bev - 1), M.FRAME_DARK, 3);
        g.fillBox(p.xIn + 6, nz.yTop - 4, p.z1 + 1, nz.xOut - 8, nz.yTop - 2, nz.z0 - 1, M.EMIT_CYAN);
      }
    }

    // Razor-stepped twin forward lance spear-prongs (z = +548 .. +572) + outward prow blade fins!
    g.fillWedgeZ(33, 41, -5, 10, 34, 38, -2, 6, 556, 572, M.METAL_GOLD, 2);
    g.fillBox(34, 0, 548, 37, 3, 568, M.EMIT_CYAN);
    // Sleek cantilevered outboard prow blade fins (z = +320..+470) echoing the double-halberd motif!
    g.fillWedgeZ(86, 102, -4, 6, 70, 80, -2, 4, 326, 466, M.ARMOR_SLATE, 4);
    g.fillWedgeZ(98, 104, -1, 4, 78, 82, -1, 2, 336, 462, M.METAL_GOLD, 4);

    // Carve TWO huge see-through vertical apertures (贯通空隙) through each prow mandible!
    const prowHoles = [
      { z0: 254, z1: 318, x0: 46, x1: 78 },
      { z0: 364, z1: 422, x0: 44, x1: 68 },
    ];
    for (const h of prowHoles) {
      g.carveBox(h.x0, -48, h.z0, h.x1, 58, h.z1);
      g.fillHollowBox(h.x0 - 3, -24, h.z0 - 3, h.x1 + 3, 30, h.z1 + 3, 3, M.FRAME_DARK);
      g.carveBox(h.x0, -48, h.z0, h.x1, 58, h.z1);
      for (let gz = h.z0 + 12; gz < h.z1 - 6; gz += 16) {
        g.fillBox(h.x0 - 2, -6, gz, h.x1 + 2, 6, gz + 4, M.FRAME_DARK);
        g.fillBox(h.x0 - 1, -1, gz + 1, h.x1 + 1, 2, gz + 3, M.EMIT_CYAN);
      }
      g.fillBox(h.x0 - 3, 22, h.z0 - 3, h.x1 + 3, 26, h.z0 - 1, M.METAL_GOLD);
      g.fillBox(h.x0 - 3, 22, h.z1 + 1, h.x1 + 3, 26, h.z1 + 3, M.METAL_GOLD);
    }

    // Sweeping architectural prow canyon tie-arches (ventral heavy ties + sculpted rear dorsal yoke!)
    g.fillBox(0, 38, 246, 36, 47, 264, M.ARMOR_SLATE);
    g.fillBox(0, 47, 250, 34, 51, 260, M.METAL_GOLD);
    g.fillBox(0, -35, 252, 38, -25, 272, M.FRAME_DARK);
    g.fillBox(0, -31, 345, 36, -22, 364, M.FRAME_DARK);
    g.fillBox(0, -24, 430, 34, -17, 446, M.FRAME_DARK);

    // --- B. MONUMENTAL SPINAL BEAM MAIN CANNON (z = +98 .. +508, central spine x = 0..27) ---
    // Undisputed largest weapon mass on the Flagship! Sculpted cathedral accelerator barrel & emitter maw!
    g.fillBevelBoxZ(0, -30, 98, 27, 46, 232, 7, M.WEAPON_DARK, 4);
    // Towering sculpted capacitor breech housing with cooling fins & gold rails
    g.fillBevelBoxZ(0, 42, 118, 22, 60, 226, 4, M.ARMOR_SLATE, 0);
    g.fillBox(0, 58, 126, 13, 63, 220, M.HULL_MID);
    g.fillBox(0, 62, 132, 7, 65, 218, M.METAL_GOLD);
    g.fillBox(0, 48, 224, 15, 56, 236, M.EMIT_CHARGE);
    // Stepped breech radiator ribs & heavy lateral recoil buttresses bolted into prow mandibles
    for (let bz = 126; bz <= 216; bz += 18) {
      g.fillBox(15, -18, bz, 33, 30, bz + 8, M.FRAME_DARK);
      g.fillBox(18, 30, bz + 2, 30, 34, bz + 6, M.METAL_GOLD);
      g.fillBox(20, 42, bz + 1, 24, 55, bz + 5, M.FRAME_DARK);
    }
    // 4 Massive Sculpted Armored Accelerator Rail-Jaws extending to z = +498
    // Upper dorsal jaw pair (y = +14..+37) & lower ventral jaw pair (y = -21..-3)
    g.fillBevelBoxZ(8, 13, 232, 23, 36, 492, 3, M.WEAPON_DARK, 0);
    g.fillBevelBoxZ(8, -21, 232, 23, -3, 492, 3, M.WEAPON_DARK, 0);
    // Gleaming brushed-steel inner magnetic induction tracks
    g.fillBox(6, 14, 236, 10, 32, 498, M.METAL_STEEL);
    g.fillBox(6, -18, 236, 10, -4, 498, M.METAL_STEEL);
    // Sculpted gold top/bottom accelerator spine rails + outer armor rib guards
    g.fillBox(12, 36, 238, 19, 39, 488, M.METAL_GOLD);
    g.fillBox(12, -23, 238, 19, -20, 488, M.METAL_GOLD);
    // Deep recessed obsidian accelerator bore channel floor & roof
    g.fillBox(0, 29, 232, 11, 34, 464, M.FRAME_DEEP);
    g.fillBox(0, -20, 232, 11, -15, 464, M.FRAME_DEEP);
    // 11 Sequential Glowing Charge Coils (M.EMIT_CHARGE) clearly visible from dorsal, flank & 3/4 angles!
    for (let sz = 238; sz <= 478; sz += 24) {
      g.fillBox(6, -3, sz, 21, 13, sz + 11, M.FRAME_DARK);
      g.fillBox(9, 1, sz + 2, 22, 9, sz + 9, M.EMIT_CHARGE);       // Prominent lateral charge capacitor coils
      g.fillBox(0, 24, sz + 2, 13, 36, sz + 10, M.EMIT_CHARGE);    // Prominent dorsal sequential charge vents!
      g.fillBox(0, -16, sz + 2, 10, -11, sz + 9, M.EMIT_CHARGE);
      // Small diagonal yoke clamp flanking each coil
      g.fillBox(20, 12, sz + 3, 25, 28, sz + 8, M.ARMOR_DARK_SLATE);
      g.fillBox(23, 16, sz + 4, 26, 24, sz + 7, M.METAL_GOLD);
    }
    // 4 Monumental Open Octagonal Focusing Rings encircling the forward barrel!
    for (const rz of [286, 348, 410, 466]) {
      g.fillCylinderZ(0, 7, rz, rz + 9, 29, 21, M.ARMOR_DARK_SLATE, 0.80);
      g.fillCylinderZ(0, 7, rz + 2, rz + 7, 30, 26, M.METAL_GOLD, 0.80);
      g.fillCylinderZ(0, 7, rz + 3, rz + 6, 22, 20, M.EMIT_CHARGE, 0.80);
    }
    // Deep Recessed Layered Emitter Maw + Twin Forward Focusing Forks (z = +470 .. +510)
    g.fillCylinderZ(0, 7, 470, 500, 24, 14, M.WEAPON_DARK, 0.78);
    g.fillCylinderZ(0, 7, 474, 480, 14, 0, M.EMIT_CHARGE, 0.72); // Blazing deep discharge iris!
    g.fillCylinderZ(0, 7, 494, 502, 20, 15, M.METAL_GOLD, 0.78);
    g.fillBox(13, 1, 496, 19, 13, 510, M.ARMOR_SLATE);           // Twin forward focusing fork jaws!
    g.fillBox(15, 4, 504, 18, 10, 512, M.METAL_GOLD);

    // --- C. SCULPTED MID-HULL MAIN BODY, CHAMFERED ARMOR SECTIONS & DEEP CONDUIT TRENCHES (z = -280 .. +185) ---
    const midSections = [
      { z0:  118, z1:  185, xOut: 106, yTop: 58, yBot: -48, bev: 9 },
      { z0:    6, z1:  106, xOut: 112, yTop: 64, yBot: -54, bev: 10 },
      { z0: -112, z1:   -8, xOut: 112, yTop: 64, yBot: -54, bev: 10 },
      { z0: -222, z1: -124, xOut: 108, yTop: 60, yBot: -50, bev: 9 },
      { z0: -280, z1: -234, xOut: 102, yTop: 56, yBot: -46, bev: 9 },
    ];
    for (let si = 0; si < midSections.length; si++) {
      const s = midSections[si];
      // Sculpted chamfered octagonal main armor shell (breaks square shoebox corners cleanly!)
      g.fillBevelBoxZ(0, s.yBot, s.z0, s.xOut, s.yTop, s.z1, s.bev, M.HULL_MAIN, 3);
      // Quiet broad raised dorsal ceramic-titanium terrace + refined gold deck border rail
      g.fillBox(16, s.yTop + 1, s.z0 + 4, s.xOut - s.bev - 5, s.yTop + 5, s.z1 - 4, M.HULL_LIGHT);
      g.fillBox(s.xOut - s.bev - 5, s.yTop + 2, s.z0 + 3, s.xOut - s.bev - 2, s.yTop + 6, s.z1 - 3, M.METAL_GOLD);
      // Recessed upper/lower slate armor flank bands
      g.fillBox(s.xOut - 3, s.yBot + s.bev + 2, s.z0, s.xOut, s.yTop - s.bev - 2, s.z1, M.ARMOR_SLATE);
      // Concentrated mechanical radiator louver bays & structural ribs along mid-flank!
      const midZ = Math.round((s.z0 + s.z1) * 0.5);
      if (s.z1 - s.z0 > 50) {
        g.fillLouverX(s.xOut, 1, s.yTop - s.bev - 14, s.yTop - s.bev - 4, midZ - 18, midZ + 18, 5, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);
        // Sculpted flank armor rib frames fore & aft of the louver bay
        g.fillBox(s.xOut - 2, s.yBot + s.bev + 4, s.z0 + 6, s.xOut + 2, s.yTop - s.bev - 4, s.z0 + 12, M.ARMOR_DARK_SLATE);
        g.fillBox(s.xOut - 2, s.yBot + s.bev + 4, s.z1 - 12, s.xOut + 2, s.yTop - s.bev - 4, s.z1 - 6, M.ARMOR_DARK_SLATE);
        // Focused dorsal mechanical detail cluster near outer deck shoulder (leaves main deck quiet!)
        addDeckDetailCluster(g, s.xOut - s.bev - 22, s.xOut - s.bev - 9, s.yTop + 4, midZ - 10, midZ + 10, si % 2 === 0);
      }
      // Deep transverse structural expansion canyon with exposed ribs, cross-trusses & glowing cyan busbars!
      if (si < midSections.length - 1) {
        const ns = midSections[si + 1];
        const gz0 = ns.z1 + 1, gz1 = s.z0 - 1;
        g.fillBevelBoxZ(0, s.yBot + 6, gz0, s.xOut - 10, s.yTop - 6, gz1, s.bev - 2, M.FRAME_DARK, 3);
        for (let rx = 18; rx < s.xOut - 14; rx += 20) {
          g.fillBox(rx, s.yBot + 4, gz0 + 2, rx + 5, s.yTop - 4, gz1 - 2, M.ARMOR_DARK_SLATE);
          g.fillBox(rx + 1, s.yTop - 6, gz0 + 3, rx + 4, s.yTop - 2, gz1 - 3, M.METAL_GOLD);
        }
        g.fillBox(10, s.yTop - 7, gz0 + 2, s.xOut - 14, s.yTop - 5, gz1 - 2, M.EMIT_CYAN);
        g.fillBox(10, s.yBot + 5, gz0 + 2, s.xOut - 14, s.yBot + 7, gz1 - 2, M.EMIT_CYAN);
      }
    }

    // --- D. CATHEDRAL VENTRAL KEEL & BELLY ARCHITECTURE (y = -90 .. -38, z = -350 .. +310) ---
    // Rich multi-tier inverted-cathedral belly built specifically to awe during low ventral sweeps!
    addSteppedHullSlices(g, -348, 302, 10, (gr, z0, z1, t) => {
      const arch = Math.sin(t * Math.PI);
      const keelDepth = Math.round(-46 - arch * 44); // Sweeps down to y = -90 at midship!
      const keelWidth = Math.round(16 + arch * 30);
      // Outer stepped ventral armor terraces stepping cleanly down from main hull
      gr.fillBevelBoxZ(0, keelDepth + 10, z0, keelWidth + 24, -40, z1, 4, M.ARMOR_SLATE, 3);
      gr.fillBevelBoxZ(0, keelDepth, z0, keelWidth, keelDepth + 16, z1, 3, M.ARMOR_DARK_SLATE, 3);
      // Deep shadowed central split-keel reactor-cooling trench!
      gr.carveBox(0, keelDepth - 2, z0, 7, keelDepth + 14, z1);
      gr.fillBox(0, keelDepth + 12, z0, 8, keelDepth + 16, z1, M.FRAME_DEEP);
      gr.fillBox(6, keelDepth + 1, z0, 9, keelDepth + 7, z1, M.METAL_GOLD);
      gr.fillBox(0, keelDepth + 11, z0, 3, keelDepth + 12, z1, M.EMIT_CYAN);

      // Rhythmic heavy sculpted ventral cross-ribs, golden spine fins & recessed glowing cooling grilles!
      if ((Math.abs(z0) % 20) < 10) {
        // Transverse keel bridge rib spanning the central trench
        gr.fillBox(0, keelDepth + 4, z0 + 2, 10, keelDepth + 8, z0 + 6, M.FRAME_DARK);
        // Sculpted stepped outer flank ribs sweeping up into lower hull
        gr.fillBox(keelWidth - 2, keelDepth + 6, z0 + 1, keelWidth + 32, -38, z0 + 6, M.FRAME_DARK);
        gr.fillBox(keelWidth + 1, keelDepth + 5, z0 + 2, keelWidth + 28, keelDepth + 8, z0 + 5, M.METAL_GOLD);
        gr.fillBox(keelWidth + 6, keelDepth + 11, z0 + 2, keelWidth + 22, keelDepth + 14, z0 + 5, M.EMIT_CYAN);
      } else {
        // Recessed ventral radiator louver slats between ribs
        gr.fillBox(keelWidth + 4, keelDepth + 13, z0 + 2, keelWidth + 24, keelDepth + 17, z1 - 1, M.FRAME_DEEP);
      }
    });
    // Twin sculpted swept ventral aft stabilizer keels (z = -330..-160)
    g.fillWedgeZ(16, 24, -76, -42, 14, 20, -64, -42, -330, -170, M.ARMOR_DARK_SLATE, 4);
    g.fillWedgeZ(18, 22, -79, -75, 16, 18, -67, -63, -320, -180, M.METAL_GOLD, 4);

    // --- E. MAJESTIC MULTI-TIERED DORSAL COMMAND CITADEL & BRIDGE SPIRE (z = -218 .. +118, y = +54 .. +146) ---
    // Tier 1: Broad beveled citadel plinth
    g.fillBevelBoxZ(0, 54, -214, 72, 88, 112, 9, M.HULL_MID, 4);
    g.fillBox(14, 88, -196, 62, 94, 96, M.ARMOR_SLATE);
    g.fillBox(58, 92, -192, 62, 96, 92, M.METAL_GOLD);
    // Stepped armored citadel flank buttresses + louvered cooling bays
    for (let cz = -194; cz <= 62; cz += 26) {
      g.fillBox(56, 58, cz, 74, 86, cz + 7, M.ARMOR_DARK_SLATE);
      g.fillBox(69, 63, cz + 2, 75, 80, cz + 5, M.METAL_GOLD);
      if (cz < 44) {
        g.fillBox(66, 66, cz + 9, 71, 76, cz + 22, M.FRAME_DEEP);
        g.fillBox(69, 70, cz + 11, 71, 72, cz + 20, M.EMIT_CYAN);
      }
    }
    // Tier 1 aft terraced cascade & illuminated engineering bay
    g.fillBox(10, 62, -218, 56, 76, -212, M.FRAME_DARK);
    g.fillBox(16, 66, -219, 50, 71, -217, M.EMIT_CYAN);
    // Tier 2: Sculpted Command Bridge Tower (houses the 136x136x64 Bridge!)
    g.fillBevelBoxZ(0, 76, -152, 54, 116, 98, 7, M.HULL_MAIN, 4);
    g.fillLouverX(54, 1, 86, 102, -124, 42, 6, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_SLATE, M.EMIT_CYAN);
    g.fillBox(8, 86, -156, 42, 102, -150, M.FRAME_DARK);
    g.fillBox(14, 91, -157, 36, 96, -155, M.EMIT_BLUE_SOFT);
    // Sweeping Panoramic Forward Bridge Window Ribbon (z = +88 .. +104, y = +84 .. +105)
    g.carveBox(0, 84, 86, 47, 105, 104);
    g.fillBox(0, 85, 93, 45, 104, 95, M.GLASS_CYAN);
    for (let mx = 9; mx <= 45; mx += 12) {
      g.fillBox(mx, 83, 91, mx + 2, 106, 98, M.FRAME_DARK);
      g.fillBox(mx, 85, 98, mx + 2, 104, 99, M.METAL_GOLD);
    }
    // Overhanging beveled bridge armor brow hood
    g.fillWedgeZ(0, 50, 105, 113, 0, 44, 105, 110, 86, 109, M.HULL_LIGHT, 2);
    g.fillBox(0, 106, 106, 44, 109, 109, M.METAL_GOLD);
    g.fillBox(0, 86, 82, 36, 98, 86, M.EMIT_BLUE_SOFT);
    // Tier 3: Terraced dorsal crown + flanking sensor wings
    g.fillBevelBoxZ(0, 116, -142, 38, 128, 76, 4, M.HULL_LIGHT, 0);
    g.fillBox(0, 128, -118, 18, 134, 38, M.ARMOR_SLATE);
    g.fillBox(0, 132, -104, 6, 137, 22, M.METAL_GOLD);
    // Tier 4: Twin swept architectural sensor & communication blade-masts rising to y = +148!
    g.fillWedgeZ(22, 28, 116, 146, 23, 27, 116, 134, -126, -74, M.ARMOR_SLATE, 3);
    g.fillBox(24, 142, -122, 26, 148, -94, M.METAL_GOLD);
    g.fillBox(24, 136, -118, 26, 139, -82, M.EMIT_CYAN);
    // Center aft command telemetry spire
    g.fillBox(0, 134, -92, 3, 146, -84, M.FRAME_DARK);
    g.fillBox(0, 142, -90, 2, 147, -86, M.EMIT_AMBER);

    // --- F. CANTILEVERED OUTRIGGER WING-SPONSONS & HYPER-DETAILED HANGAR APPROACH ARCH ---
    // 3 Colossal open-truss structural cross-pylons tying main hull -> outer wing-blades
    for (const pz of [112, -94, -200]) {
      g.fillBox(82, -18, pz - 16, 134, 24, pz + 16, M.FRAME_DARK);
      g.carveBox(94, -10, pz - 10, 122, 14, pz + 10); // True open truss window through each pylon!
      g.fillStrut([92, -10, pz], [124, 14, pz], 2, M.ARMOR_DARK_SLATE);
      g.fillStrut([92, 14, pz], [124, -10, pz], 2, M.ARMOR_DARK_SLATE);
      g.fillBox(86, 20, pz - 13, 132, 27, pz + 13, M.ARMOR_SLATE);
      g.fillBox(88, 27, pz - 4, 130, 30, pz + 4, M.METAL_GOLD);
      g.fillBox(88, -2, pz - 17, 126, 3, pz - 15, M.EMIT_CYAN);
      g.fillBox(88, -2, pz + 15, 126, 3, pz + 17, M.EMIT_CYAN);
    }

    // Sweeping outer detached wing-blades sculpted with beveled armor slabs!
    const wingTiers = [
      { z0: -258, z1: -185, xIn: 134, xOut: 170, yTop: 24, yBot: -20, bev: 4 },
      { z0: -184, z1:  -62, xIn: 126, xOut: 186, yTop: 36, yBot: -28, bev: 5 },
      { z0:  -61, z1:   74, xIn: 124, xOut: 192, yTop: 40, yBot: -30, bev: 5 }, // Hosts Grand Wing Approach Arch!
      { z0:   75, z1:  126, xIn: 128, xOut: 180, yTop: 32, yBot: -24, bev: 4 },
      { z0:  127, z1:  166, xIn: 134, xOut: 164, yTop: 22, yBot: -16, bev: 4 },
    ];
    for (const wt of wingTiers) {
      g.fillBevelBoxZ(wt.xIn, wt.yBot, wt.z0, wt.xOut, wt.yTop, wt.z1, wt.bev, M.HULL_MAIN, 3);
      g.fillBox(wt.xOut - 3, wt.yBot + wt.bev, wt.z0, wt.xOut, wt.yTop - wt.bev, wt.z1, M.ARMOR_SLATE);
      g.fillBox(wt.xOut - 1, wt.yTop - wt.bev - 2, wt.z0, wt.xOut + 1, wt.yTop - wt.bev, wt.z1, M.METAL_GOLD);
      g.fillBox(wt.xIn - 2, -2, wt.z0, wt.xIn + 1, 2, wt.z1, M.EMIT_CYAN);
      if (wt.xOut - wt.xIn > 22) {
        g.fillBox(wt.xIn + 8, wt.yTop + 1, wt.z0 + 3, wt.xOut - 10, wt.yTop + 4, wt.z1 - 3, M.HULL_LIGHT);
      }
    }

    // Carve GRAND ARCHITECTURAL HANGAR APPROACH PORTAL ARCH right through outer wing (z = -56 .. +68)!
    // Leaves rich ribbed overhead trusses, beveled gold/slate arch jaws, approach chevrons & 100% open air for shuttles & camera!
    g.carveBox(114, -22, -56, 202, 26, 68);
    // Heavy sculpted upper arch bridge deck & underside lattice ribs!
    g.fillBox(124, 26, -62, 190, 38, 74, M.ARMOR_SLATE);
    g.fillBox(126, 24, -58, 188, 26, 70, M.FRAME_DARK);
    // Sculpted ceiling cross-girders spanning under the outer wing arch (eliminates flat grey ceiling!)
    for (let az = -46; az <= 58; az += 18) {
      g.fillBox(126, 21, az - 2, 188, 25, az + 2, M.FRAME_DARK);
      g.fillBox(132, 20, az - 1, 184, 21, az + 1, M.METAL_GOLD);
      g.fillBox(152, 20, az - 1, 164, 21, az + 1, M.EMIT_AMBER);
    }
    // Lower armored deck apron with sculpted dark service channels & crisp thin approach guide bars
    g.fillBox(126, -30, -62, 190, -21, 74, M.ARMOR_DARK_SLATE);
    g.fillBox(128, -22, -56, 186, -21, 68, M.BRIDGE_DECK);
    for (let az = -44; az <= 56; az += 20) {
      g.fillBox(134, -21, az, 180, -21, az + 3, M.FRAME_DARK);
      g.fillBox(148, -21, az + 1, 168, -21, az + 2, M.EMIT_AMBER); // Crisp narrow approach chevron lights!
    }
    g.fillBox(184, -21, -54, 186, -20, 66, M.EMIT_AMBER);
    g.fillBox(129, -21, -54, 131, -20, 66, M.EMIT_CYAN);
    // Beveled monumental portal jamb piers fore & aft of the arch with recessed vertical vents & gold edge flanges!
    for (const jz of [-62, 68]) {
      const zA = jz, zB = jz + 7;
      g.fillBox(124, -26, zA, 190, 34, zB, M.FRAME_DARK);
      g.fillBox(130, -20, zA - 1, 184, 24, zB + 1, M.ARMOR_DARK_SLATE);
      // Angled corner haunches softening the portal silhouette!
      const sign = jz < 0 ? 1 : -1;
      g.fillBox(126, 18, jz + (sign > 0 ? 7 : -6), 188, 26, jz + (sign > 0 ? 13 : 0), M.FRAME_DARK);
      g.fillBox(126, -22, jz + (sign > 0 ? 7 : -6), 188, -16, jz + (sign > 0 ? 13 : 0), M.FRAME_DARK);
      g.fillBox(186, -20, zA + 2, 189, 24, zB - 2, M.METAL_GOLD);
      g.fillBox(188, -16, jz + (sign > 0 ? 6 : 0), 190, 20, jz + (sign > 0 ? 7 : 1), M.EMIT_AMBER);
    }
    // Recessed louvered exterior flank bays flanking the arch
    for (const wz of [-152, -106, 86]) {
      g.fillLouverX(186, 1, -12, 16, wz, wz + 28, 5, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);
      g.fillBox(178, 17, wz + 2, 186, 20, wz + 26, M.METAL_GOLD);
    }

    // Forward wing-tip spear extensions (echoing the bifurcated split-prow motif!)
    g.fillWedgeZ(136, 156, -7, 13, 140, 150, -3, 7, 160, 224, M.HULL_LIGHT, 3);
    g.fillBox(141, 0, 212, 149, 6, 238, M.METAL_GOLD);
    g.fillBox(143, 2, 174, 147, 4, 230, M.EMIT_AMBER);

    // --- G. HYPER-DETAILED RECESSED FLANK HANGAR BAY MOUTH (x = 54..116, z = -142..+122, y = -28..+28) ---
    // Deep dramatic illuminated armored hangar cavity — NO flat grey walls or flat glowing blue blocks!
    g.carveBox(54, -24, -138, 118, 24, 118);
    // Heavy stepped armored hangar brow, blast-door track & deck apron lip
    g.fillBox(66, 24, -144, 116, 35, 124, M.ARMOR_SLATE);
    g.fillBox(108, 25, -142, 116, 30, 122, M.METAL_GOLD);
    g.fillBox(66, -33, -144, 116, -24, 124, M.ARMOR_DARK_SLATE);
    g.fillBox(54, -25, -138, 114, -24, 118, M.BRIDGE_DECK);
    // Overhead recessed hangar ceiling trusses visible right inside the mouth!
    g.fillBox(54, 22, -138, 112, 25, 118, M.FRAME_DEEP);
    for (let tz = -124; tz <= 104; tz += 22) {
      g.fillBox(56, 18, tz - 2, 110, 23, tz + 2, M.FRAME_DARK);
      g.fillBox(62, 17, tz - 1, 106, 18, tz + 1, M.METAL_GOLD);
      g.fillBox(78, 17, tz - 1, 92, 18, tz + 1, M.EMIT_AMBER);
    }
    // Monumental chamfered dividing bay pillars along outer mouth (leaving wide clear center at z = -34..+24!)
    for (const hz of [-136, -80, -34, 28, 76, 116]) {
      g.fillBox(96, -25, hz - 4, 113, 25, hz + 4, M.FRAME_DARK);
      g.fillBox(102, -22, hz - 3, 114, 22, hz + 3, M.ARMOR_DARK_SLATE);
      g.fillBox(112, -20, hz - 1, 115, 20, hz + 1, M.METAL_GOLD);
      g.fillBox(113, -18, hz - 2, 114, 18, hz - 2, M.EMIT_AMBER);
      g.fillBox(113, -18, hz + 2, 114, 18, hz + 2, M.EMIT_AMBER);
      // Angled upper/lower pillar haunches
      g.fillBox(94, 16, hz - 7, 111, 24, hz + 7, M.FRAME_DARK);
      g.fillBox(94, -24, hz - 7, 111, -18, hz + 7, M.FRAME_DARK);
    }
    // Crisp recessed runway guidance deck chevrons & narrow edge lights (no huge flat cyan tiles!)
    g.fillBox(70, -24, -134, 112, -24, -132, M.EMIT_AMBER);
    g.fillBox(70, -24, 112, 112, -24, 114, M.EMIT_AMBER);
    for (let rz = -114; rz <= 98; rz += 18) {
      g.fillBox(74, -24, rz, 108, -24, rz + 2, M.FRAME_DARK);
      g.fillBox(96, -24, rz, 108, -24, rz + 1, M.EMIT_CYAN);
      g.fillBox(78, -24, rz, 88, -24, rz + 1, M.EMIT_AMBER);
    }
    // Deep recessed interior hangar back-wall architecture (dark steel ribs, elevated observation gallery windows, recessed dock bays!)
    g.fillBox(50, -25, -140, 55, 25, 120, M.FRAME_DEEP);
    for (let bz = -126; bz <= 104; bz += 38) {
      // Heavy structural pier on interior back wall
      g.fillBox(54, -24, bz - 4, 65, 24, bz + 4, M.ARMOR_DARK_SLATE);
      g.fillBox(63, -20, bz - 1, 66, 20, bz + 1, M.METAL_GOLD);
      // Elevated windowed observation gallery bay between piers (sleek recessed ribbon window, NOT giant flat white rectangle!)
      if (bz < 86) {
        const az = bz + 19;
        g.fillBox(54, 4, az - 13, 62, 15, az + 13, M.FRAME_DARK);
        g.fillBox(55, 7, az - 10, 58, 12, az + 10, M.EMIT_BLUE_SOFT);
        g.fillBox(59, 7, az - 10, 60, 12, az + 10, M.GLASS_CYAN);
        // Dark docking alcove lower portal & subtle recessed guide strip
        g.fillBox(54, -24, az - 13, 61, 2, az - 11, M.ARMOR_DARK_SLATE);
        g.fillBox(54, -24, az + 11, 61, 2, az + 13, M.ARMOR_DARK_SLATE);
        g.fillBox(55, -23, az - 8, 57, -22, az + 8, M.EMIT_AMBER);
        // Subtle recessed inner tunnel glow strip
        g.fillBox(54, -12, az - 6, 56, -9, az + 6, M.EMIT_CYAN);
      }
    }

    // --- H. COLOSSAL RECESSED AFT PROPULSION COMPLEX (z = -560 .. -265) ---
    const aftTiers = [
      { z0: -335, z1: -265, xOut: 100, yTop: 55, yBot: -45, bev: 10 },
      { z0: -405, z1: -338, xOut: 92,  yTop: 49, yBot: -40, bev: 10 },
      { z0: -465, z1: -408, xOut: 84,  yTop: 43, yBot: -35, bev: 9  },
      { z0: -518, z1: -468, xOut: 76,  yTop: 37, yBot: -31, bev: 8  },
    ];
    for (let ai = 0; ai < aftTiers.length; ai++) {
      const a = aftTiers[ai];
      g.fillBevelBoxZ(0, a.yBot, a.z0, a.xOut, a.yTop, a.z1, a.bev, M.HULL_MID, 3);
      g.fillBox(0, a.yTop + 1, a.z0 + 3, a.xOut - a.bev - 10, a.yTop + 4, a.z1 - 3, M.HULL_MAIN);
      g.fillBox(a.xOut - 3, a.yBot + a.bev + 2, a.z0 + 5, a.xOut + 1, a.yTop - a.bev - 2, a.z1 - 5, M.ARMOR_SLATE);
      if (ai <= 2) {
        g.fillLouverX(a.xOut, 1, -8, 12, a.z0 + 10, a.z1 - 10, 5, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);
      }
      if (ai < aftTiers.length - 1) {
        const na = aftTiers[ai + 1];
        g.fillBevelBoxZ(0, na.yBot + 3, na.z1 + 1, na.xOut - 3, na.yTop - 3, a.z0 - 1, 8, M.FRAME_DARK, 3);
      }
    }
    // Sculpted dark aft exhaust shroud backing plate
    g.fillBevelBoxZ(0, -48, -518, 94, 54, -496, 14, M.FRAME_DARK, 0);

    // Swept, ribbed 3-tier dorsal stabilizer fin-keel
    const dorsalFinTiers = [
      { z0: -335, z1: -268, yTop: 88, xW: 11 },
      { z0: -408, z1: -336, yTop: 77, xW: 9  },
      { z0: -484, z1: -409, yTop: 66, xW: 7  },
    ];
    for (const ft of dorsalFinTiers) {
      g.fillBox(0, 44, ft.z0, ft.xW, ft.yTop, ft.z1, M.ARMOR_SLATE);
      g.fillBox(0, ft.yTop, ft.z0 + 4, Math.max(3, ft.xW - 4), ft.yTop + 4, ft.z1 - 4, M.HULL_MAIN);
      g.fillBox(0, ft.yTop + 4, ft.z0 + 8, 3, ft.yTop + 7, ft.z1 - 6, M.METAL_GOLD);
      g.fillBox(ft.xW - 2, 52, ft.z0 + 8, ft.xW + 1, ft.yTop - 8, ft.z1 - 8, M.FRAME_DARK);
      g.fillBox(ft.xW - 1, 56, ft.z0 + 12, ft.xW + 1, 58, ft.z1 - 12, M.EMIT_CYAN);
    }
    // Swept armored aft flank stabilizer wings & thrust deflector vanes
    g.fillWedgeZ(80, 106, -10, 11, 84, 120, -14, 15, -472, -278, M.ARMOR_SLATE, 6);
    g.fillWedgeZ(100, 108, -5, 5, 112, 122, -6, 6, -464, -286, M.METAL_GOLD, 6);
    g.fillBox(92, -6, -370, 114, 6, -304, M.FRAME_DARK);
    g.fillBox(96, -2, -362, 110, 2, -312, M.EMIT_CYAN);

    // Carve clean aft engine bay recess & stamp deep obsidian stern bulkhead with structural conduits
    g.carveBox(0, -56, -565, 94, 62, -440);
    g.fillBevelBoxZ(0, -44, -456, 86, 48, -438, 12, M.FRAME_DARK, 0);
    g.fillBox(16, -32, -458, 74, 34, -454, M.FRAME_DEEP);
    // Glowing radial conduit ribs feeding the 9 engine bells!
    g.fillBox(18, 2, -462, 62, 6, -456, M.METAL_STEEL);
    g.fillBox(22, 3, -463, 58, 5, -461, M.EMIT_CYAN);
    // 9 Deeply Recessed Multi-Stepped Octagonal Engine Bells:
    addEngineBell(g, 0, 4, -560, 56, 36, 25, true);    // Colossal Central Primary Bell
    addEngineBell(g, 66, -2, -528, 48, 27, 18, true);  // Twin Massive Flank Primary Bells
    addEngineBell(g, 46, 46, -478, 36, 15, 10, false); // Twin Dorsal Trim Bells
    addEngineBell(g, 38, -42, -492, 36, 14, 9, false); // Twin Ventral Trim Bells
    addEngineBell(g, 148, 4, -290, 40, 17, 11, true);  // Twin Outrigger Wing Vernier Bells

    // --- I. PULSE TURRET BARBETTE PEDESTALS ON FLAGSHIP DECK & WINGS ---
    const turretPedestals = [
      [56, 56, 165],
      [62, 60, 45],
      [66, 60, -75],
      [154, 38, 25],
      [156, 32, -115],
    ];
    for (const [px, py, pz] of turretPedestals) {
      g.fillCylinderY(px, pz, py - 5, py + 3, 15, 0, M.ARMOR_DARK_SLATE, 0.82);
      g.fillCylinderY(px, pz, py + 3, py + 7, 12, 0, M.FRAME_DARK, 0.82);
      g.fillCylinderY(px, pz, py + 1, py + 3, 16, 14, M.METAL_GOLD, 0.82);
      g.fillCylinderY(px, pz, py + 5, py + 6, 13, 12, M.EMIT_CYAN, 0.82);
    }

    return g.buildMesh();
  }

  // =========================================================================
  // 2. FLAGSHIP PULSE TURRET HEAD (Sculpted Twin-Barrel Armored Voxel Turret)
  //    28 x 18 x 38 voxels, pivot at (0, 0, 0)
  // =========================================================================
  function buildPulseTurret() {
    const g = new VoxelGrid(true);
    // Low-slung beveled lamellar armored turret cupola
    g.fillBevelBoxZ(0, 0, -15, 14, 14, 13, 4, M.HULL_MAIN, 0);
    g.fillBox(0, 12, -12, 10, 17, 9, M.ARMOR_SLATE);
    g.fillBox(0, 16, -8, 6, 18, 6, M.HULL_LIGHT);
    // Cantilevered armored side cheek plates with golden bevel rail & recessed vent
    g.fillBox(9, 2, -12, 15, 10, 9, M.ARMOR_DARK_SLATE);
    g.fillBox(12, 5, -10, 16, 7, 7, M.METAL_GOLD);
    g.fillBox(13, 2, -6, 16, 4, 4, M.EMIT_CYAN);
    // Recessed rear capacitor manifold
    g.fillBox(0, 6, -17, 7, 12, -13, M.FRAME_DARK);
    g.fillBox(1, 8, -18, 6, 11, -16, M.EMIT_AMBER);
    // Twin heavy armored accelerator pulse barrels extending forward (+Z)
    g.fillBevelBoxZ(4, 3, 11, 11, 11, 34, 1, M.WEAPON_DARK, 0);
    g.fillBox(6, 5, 13, 9, 9, 39, M.METAL_STEEL);
    // Sculpted cooling collar rings & glowing amber-cyan accelerator coils
    for (let bz = 14; bz <= 32; bz += 6) {
      g.fillBox(3, 3, bz, 12, 11, bz + 2, M.FRAME_DARK);
      g.fillBox(6, 6, bz + 2, 9, 8, bz + 4, M.EMIT_AMBER_HOT);
    }
    g.fillBox(5, 10, 14, 10, 11, 34, M.METAL_GOLD);
    g.fillBox(6, 6, 38, 9, 8, 40, M.EMIT_CYAN_HOT);
    return g.buildMesh();
  }

  // =========================================================================
  // 3. FLAGSHIP HOVERING PULSE PYLON (Suspended Split-Wing Tactical Turret Pod)
  //    24 x 36 x 46 voxels — floating alongside flagship hull for iconic silhouette!
  // =========================================================================
  function buildHoverPylon() {
    const g = new VoxelGrid(true);
    // Sculpted split-halberd vertical floating frame echoing the Flagship motif
    g.fillBevelBoxZ(0, -16, -20, 9, 16, 18, 3, M.HULL_MAIN, 0);
    g.fillBox(6, -20, -12, 12, 20, 12, M.ARMOR_SLATE);
    g.fillBox(9, -15, -7, 13, 15, 8, M.METAL_GOLD);
    // Open hollow central grav-core aperture with glowing floating orb & dark bezel
    g.carveBox(0, -7, -7, 8, 7, 7);
    g.fillCylinderX ? null : null;
    g.fillBox(0, -4, -4, 4, 4, 4, M.EMIT_CYAN_HOT);
    g.fillBox(0, -6, -6, 6, -5, 6, M.FRAME_DARK);
    g.fillBox(0, 5, -6, 6, 6, 6, M.FRAME_DARK);
    // Upper & lower forward twin pulse accelerator barrels
    for (const by of [-11, 9]) {
      g.fillBox(2, by - 2, 12, 8, by + 3, 36, M.WEAPON_DARK);
      g.fillBox(3, by - 1, 20, 7, by + 2, 42, M.METAL_STEEL);
      g.fillBox(3, by + 2, 16, 7, by + 3, 34, M.METAL_GOLD);
      g.fillBox(4, by, 40, 6, by + 1, 43, M.EMIT_AMBER_HOT);
    }
    return g.buildMesh();
  }

  // =========================================================================
  // 4. CLOSE-ESCORT FRIGATE ("Bastion-Class" 近卫舰) — 184 x 112 x 68 voxels
  //    Length = 184 (1/6.1 of flagship!), muscular chamfered bastion cruiser, 4 Quad-CIWS mounts
  // =========================================================================
  function buildCloseEscort() {
    const g = new VoxelGrid(true);

    // Sculpted 3-tier chamfered bifurcated bastion prow (sharp predatory silhouette!)
    const ceProwTiers = [
      { z0: 24, z1: 56, xIn: 7,  xOut: 40, yTop: 20, yBot: -18, bev: 6 },
      { z0: 57, z1: 80, xIn: 9,  xOut: 31, yTop: 15, yBot: -14, bev: 5 },
      { z0: 81, z1: 95, xIn: 10, xOut: 22, yTop: 10, yBot:  -9, bev: 3 },
    ];
    for (const p of ceProwTiers) {
      g.fillBevelBoxZ(p.xIn, p.yBot, p.z0, p.xOut, p.yTop, p.z1, p.bev, M.HULL_MAIN, 3);
      g.fillBox(p.xIn + 3, p.yTop + 1, p.z0 + 2, p.xOut - p.bev - 1, p.yTop + 3, p.z1 - 2, M.HULL_LIGHT);
      g.fillBox(p.xIn, p.yTop - p.bev + 1, p.z0 + 1, p.xIn + 2, p.yTop - p.bev + 3, p.z1 - 1, M.METAL_GOLD);
      g.fillBox(p.xOut - 3, p.yBot + p.bev, p.z0 + 3, p.xOut, p.yBot + p.bev + 5, p.z1 - 3, M.ARMOR_SLATE);
      g.fillBox(p.xOut - 2, -2, p.z0 + 4, p.xOut + 1, 2, p.z1 - 4, M.FRAME_DARK);
      g.fillBox(p.xIn - 2, -2, p.z0, p.xIn, 2, p.z1, M.EMIT_CYAN);
    }
    // Twin forward prow gold bumper tips & central recessed tactical sensor prow ram
    g.fillBox(11, -3, 92, 18, 4, 98, M.METAL_GOLD);
    g.fillBox(0, -11, 20, 8, 11, 74, M.FRAME_DARK);
    g.fillBox(0, -3, 66, 6, 3, 78, M.EMIT_CYAN);

    // Monumental chamfered octagonal main armored hull (quiet satin titanium carapace + deep seam!)
    g.fillBevelBoxZ(0, -22, -56, 45, 24, 30, 8, M.HULL_MAIN, 3);
    g.fillBox(10, 24, -48, 35, 27, 24, M.HULL_LIGHT);
    g.fillBox(35, 23, -46, 37, 26, 22, M.METAL_GOLD);
    // Clean recessed transverse armor expansion channel (z = -18..-11) with exposed dark ribs & cyan busbar
    g.fillBevelBoxZ(0, -20, -18, 43, 22, -11, 7, M.FRAME_DARK, 3);
    g.fillBox(8, 21, -17, 36, 23, -12, M.EMIT_CYAN);
    // Recessed flank radiator louvers on main hull shoulder
    g.fillLouverX(45, 1, -11, -4, -46, 18, 6, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);

    // Sculpted Cantilevered Side Armor Cheek Shields (x = 47..56) mounted on twin open dark pylons!
    for (const pz of [-30, 8]) {
      g.fillBox(38, -7, pz, 49, 8, pz + 10, M.FRAME_DARK);
      g.fillBox(40, 8, pz + 2, 48, 10, pz + 8, M.ARMOR_SLATE);
    }
    g.fillBevelBoxZ(47, -14, -38, 56, 15, 26, 4, M.ARMOR_SLATE, 0);
    g.fillBevelBoxZ(48, -9, 27, 54, 11, 44, 3, M.HULL_MAIN, 0);
    g.fillBox(50, -3, 42, 53, 4, 50, M.METAL_GOLD); // Forward shield lance-tip!
    g.fillLouverX(56, 1, -5, 6, -30, 18, 6, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);
    g.fillBox(51, 11, -34, 55, 13, 22, M.METAL_GOLD);
    g.fillBox(51, -12, -34, 55, -10, 22, M.METAL_GOLD);

    // Compact Stepped Dorsal Command Citadel & Panoramic Armored Bridge Slit (y = +24 .. +42)
    g.fillBevelBoxZ(0, 24, -44, 23, 38, 18, 5, M.HULL_MID, 0);
    g.fillBox(0, 31, 16, 16, 34, 20, M.EMIT_CYAN);
    g.fillBox(0, 35, 14, 18, 39, 22, M.HULL_LIGHT); // Overhanging armored bridge brow!
    g.fillBox(0, 38, -36, 9, 42, 8, M.ARMOR_SLATE);
    g.fillBox(0, 41, -32, 3, 44, 4, M.METAL_GOLD);
    // Twin dorsal comms blade fins
    g.fillBox(12, 34, -42, 14, 45, -30, M.ARMOR_SLATE);
    // Heavy Ventral Armored Keel Spine with ribs
    g.fillBevelBoxZ(0, -31, -52, 16, -20, 24, 4, M.ARMOR_DARK_SLATE, 0);
    g.fillBox(0, -33, -36, 3, -29, 12, M.METAL_GOLD);

    // 4 Raised Octagonal CIWS Sponson Barbettes resting flush on flat armored dorsal deck!
    for (const [cx, cy, cz] of [[24, 24, 28], [30, 24, -34]]) {
      g.fillCylinderY(cx, cz, cy - 2, cy + 2, 7, 0, M.ARMOR_DARK_SLATE, 0.85);
      g.fillCylinderY(cx, cz, cy + 2, cy + 3, 7, 5, M.METAL_GOLD, 0.85);
    }

    // Tapered 2-Step Chamfered Octagonal Aft Hull + Sculpted Flank Exhaust Cowlings + Swept Fins
    g.fillBevelBoxZ(0, -19, -70, 38, 20, -54, 7, M.HULL_MID, 3);
    g.fillBevelBoxZ(0, -16, -84, 32, 17, -70, 6, M.ARMOR_SLATE, 3);
    g.fillBevelBoxZ(32, -11, -68, 43, 11, -46, 3, M.ARMOR_DARK_SLATE, 0);
    g.fillBox(36, -3, -64, 44, 3, -52, M.FRAME_DEEP);
    g.fillBox(40, -1, -62, 44, 1, -54, M.EMIT_CYAN);
    g.fillBox(34, 10, -66, 41, 12, -48, M.METAL_GOLD);
    // Dark recessed stern bulkhead + swept dorsal/ventral stabilizer fins
    g.fillBevelBoxZ(0, -16, -86, 30, 16, -76, 6, M.FRAME_DARK, 0);
    g.fillWedgeZ(0, 5, 14, 24, 0, 6, 14, 32, -84, -54, M.ARMOR_SLATE, 4);
    g.fillBox(0, 29, -72, 2, 33, -56, M.METAL_GOLD);
    g.fillWedgeZ(0, 4, -27, -14, 0, 5, -22, -14, -82, -54, M.ARMOR_DARK_SLATE, 4);
    g.carveBox(0, -14, -94, 35, 14, -76);
    addEngineBell(g, 0, 0, -92, 22, 13, 9, true);
    addEngineBell(g, 24, 0, -88, 20, 9, 6, false);

    return g.buildMesh();
  }

  // =========================================================================
  // 5. CLOSE-ESCORT QUAD-BARREL CIWS TURRET (Articulated Point-Defense Gun!)
  //    16 x 12 x 24 voxels — chamfered shield dome + tracking pod + quad staggered steel barrels!
  // =========================================================================
  function buildCIWSTurret() {
    const g = new VoxelGrid(true);
    g.fillBevelBoxZ(0, 0, -7, 7, 9, 7, 2, M.ARMOR_DARK_SLATE, 0);
    g.fillBox(5, 1, -6, 8, 7, 5, M.HULL_LIGHT);
    g.fillBox(6, 3, -4, 9, 5, 3, M.METAL_GOLD); // Side ammo feed drum trim
    // Top optical tracking sensor dome
    g.fillBox(0, 9, -5, 4, 12, 4, M.ARMOR_SLATE);
    g.fillBox(0, 10, 4, 3, 11, 5, M.EMIT_CYAN);
    g.fillBox(0, 4, -8, 3, 6, -6, M.EMIT_AMBER);
    // Quad rapid-fire brushed-steel gun barrels (2 staggered pairs per side!)
    g.fillBox(2, 5, 6, 3, 6, 20, M.METAL_STEEL);
    g.fillBox(4, 3, 6, 5, 4, 18, M.METAL_STEEL);
    g.fillBox(1, 2, 8, 6, 7, 10, M.FRAME_DARK); // Cooling barrel shroud
    g.fillBox(2, 5, 20, 3, 6, 21, M.EMIT_AMBER_HOT);
    g.fillBox(4, 3, 18, 5, 4, 19, M.EMIT_AMBER_HOT);
    return g.buildMesh();
  }

  // =========================================================================
  // 6. VANGUARD MISSILE DESTROYER ("Lance-Class" 前卫舰) — 216 x 144 x 48 voxels
  //    Length = 216 (1/5.2 of flagship!), razor-sleek elongated spearhead + beveled 6-cell missile pods!
  // =========================================================================
  function buildVanguardEscort() {
    const g = new VoxelGrid(true);

    // Razor-sleek beveled 4-step twin bifurcated lance-prow (unmistakably long & agile!)
    const vgProwTiers = [
      { z0: 16, z1: 42, xIn:  7, xOut: 29, yTop: 15, yBot: -13, bev: 4 },
      { z0: 43, z1: 68, xIn:  9, xOut: 25, yTop: 12, yBot: -11, bev: 3 },
      { z0: 69, z1: 92, xIn: 10, xOut: 21, yTop:  9, yBot:  -8, bev: 2 },
      { z0: 93, z1:110, xIn: 11, xOut: 17, yTop:  5, yBot:  -4, bev: 1 },
    ];
    for (const p of vgProwTiers) {
      g.fillBevelBoxZ(p.xIn, p.yBot, p.z0, p.xOut, p.yTop, p.z1, p.bev, M.HULL_MAIN, 0);
      g.fillBox(p.xIn + 2, p.yTop + 1, p.z0 + 1, p.xOut - p.bev - 1, p.yTop + 2, p.z1 - 1, M.HULL_LIGHT);
      g.fillBox(p.xIn, p.yTop - p.bev + 1, p.z0, p.xIn + 1, p.yTop - p.bev + 2, p.z1, M.METAL_GOLD);
      g.fillBox(p.xIn - 1, -1, p.z0, p.xIn, 1, p.z1, M.EMIT_CYAN);
    }
    // Golden lance tips & cross-struts bridging the twin prow blades
    g.fillBox(12, -2, 108, 16, 3, 114, M.METAL_GOLD);
    for (const cz of [44, 74]) {
      g.fillBox(0, -3, cz, 12, 3, cz + 4, M.FRAME_DARK);
      g.fillBox(0, 1, cz + 1, 10, 2, cz + 3, M.METAL_GOLD);
    }

    // Sleek Low-Profile Chamfered Central Fuselage
    const vgMidTiers = [
      { z0: -12, z1:  24, xOut: 31, yTop: 19, yBot: -16, bev: 5 },
      { z0: -56, z1: -13, xOut: 33, yTop: 21, yBot: -17, bev: 5 },
      { z0: -92, z1: -57, xOut: 27, yTop: 16, yBot: -14, bev: 4 },
    ];
    for (const m of vgMidTiers) {
      g.fillBevelBoxZ(0, m.yBot, m.z0, m.xOut, m.yTop, m.z1, m.bev, M.HULL_MAIN, 3);
      g.fillBox(5, m.yTop + 1, m.z0 + 2, m.xOut - m.bev - 2, m.yTop + 3, m.z1 - 2, M.HULL_LIGHT);
      g.fillBox(0, m.yTop + 2, m.z0, 3, m.yTop + 4, m.z1, M.ARMOR_SLATE);
      g.fillBox(0, m.yTop + 4, m.z0, 1, m.yTop + 5, m.z1, M.EMIT_CYAN);
    }
    // Recessed dark expansion slot mid-fuselage + low streamlined command deck
    g.fillBox(0, 18, -38, 15, 25, 8, M.ARMOR_SLATE);
    g.fillBox(0, 20, 8, 12, 22, 10, M.EMIT_CYAN);
    g.fillBox(0, 25, -30, 6, 27, -2, M.METAL_GOLD);
    // Sleek canted twin dorsal stabilizer blades
    g.fillWedgeZ(12, 16, 18, 25, 14, 18, 18, 31, -86, -42, M.ARMOR_SLATE, 4);
    g.fillBox(15, 28, -82, 17, 32, -46, M.METAL_GOLD);

    // Swept Cantilevered Open-Truss Wing Struts connecting central body -> wide Outboard Missile Pods (x = 26..48)
    g.fillBox(24, -4, -30, 49, 5, -12, M.FRAME_DARK);
    g.fillBox(26, 5, -28, 47, 7, -14, M.ARMOR_SLATE);
    g.fillBox(24, -4, 16, 49, 5, 32, M.FRAME_DARK);
    g.fillBox(26, 5, 18, 47, 7, 30, M.ARMOR_SLATE);
    g.fillStrut([26, 0, -12], [46, 0, 16], 2, M.ARMOR_DARK_SLATE); // Diagonal structural bracing across open slot!
    g.fillBox(28, 0, -32, 46, 2, -30, M.EMIT_CYAN);

    // HYPER-DETAILED BEVELED OUTBOARD 6-CELL MISSILE LAUNCH PODS (x = 44..72 -> 144 wide!, z = -48..+64)
    g.fillBevelBoxZ(44, -14, -48, 70, 14, 62, 4, M.ARMOR_SLATE, 3);
    g.fillBox(46, 13, -44, 66, 16, 58, M.HULL_MAIN);
    // Sculpted outboard pod armor rib & louvered exhaust side-vents (eliminates smooth flat rectangular bar!)
    g.fillLouverX(70, 1, -8, 8, -36, 48, 7, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_AMBER);
    g.fillBox(66, 9, -42, 72, 12, 56, M.HULL_LIGHT);
    g.fillBox(68, 12, -38, 72, 14, 58, M.METAL_GOLD);
    g.fillBox(68, -11, -38, 72, -9, 52, M.METAL_GOLD);
    // Forward sleek stabilizer lance-spike on outer pod edge
    g.fillWedgeZ(56, 68, -5, 6, 60, 66, -2, 3, 62, 86, M.HULL_LIGHT, 3);
    g.fillBox(61, -1, 78, 65, 3, 96, M.METAL_GOLD);
    // Pod rear vernier exhaust recess
    g.fillBox(50, -7, -51, 64, 7, -47, M.FRAME_DARK);
    g.fillBox(53, -4, -52, 61, 4, -50, M.EMIT_CYAN);

    // Carve 6 Deep Repeating Recessed Missile Launch Silos along each pod!
    for (let i = 0; i < 6; i++) {
      const sz = -36 + i * 15;
      g.carveBox(48, 2, sz, 62, 18, sz + 10);
      // Raised armored blast-lip divider ribs with gold edge trim!
      g.fillBox(47, 1, sz - 2, 63, 16, sz, M.FRAME_DARK);
      g.fillBox(47, 1, sz + 10, 63, 16, sz + 12, M.FRAME_DARK);
      g.fillBox(48, 16, sz - 1, 62, 17, sz, M.METAL_GOLD);
      g.fillBox(48, 1, sz, 62, 3, sz + 10, M.FRAME_DEEP);
      // Clearly visible armed voxel missile peeking inside every launch cell!
      g.fillBox(52, 4, sz + 2, 57, 12, sz + 8, M.MISSILE_BODY);
      g.fillBox(53, 12, sz + 3, 56, 15, sz + 7, M.MISSILE_WARHEAD);
      // Glowing amber armed-bay status strip + recessed dorsal launch lip
      g.fillBox(63, 12, sz + 2, 65, 14, sz + 8, M.EMIT_AMBER);
    }

    // Swept aft tail fins & 3 recessed engine bells (z = -108 .. -82)
    g.fillWedgeZ(16, 38, -4, 4, 14, 28, -5, 5, -106, -74, M.ARMOR_SLATE, 4);
    g.fillBox(34, -8, -106, 38, 10, -82, M.METAL_GOLD);
    g.carveBox(0, -14, -110, 31, 14, -88);
    addEngineBell(g, 0, 0, -108, 20, 10, 7, true);
    addEngineBell(g, 21, 0, -102, 18, 8, 5, false);

    return g.buildMesh();
  }

  // =========================================================================
  // 7. ARROWHEAD CARRIER SHUTTLE ("Dart-Class" 小艇) — 30 x 20 x 10 voxels
  //    Length = 30 (1/37.6 of flagship!) — sleek split-lance mini-craft (ZERO boxy frog face!)
  // =========================================================================
  function buildShuttle() {
    const g = new VoxelGrid(true);
    // Sleek tapered twin split-lance nose blades (z = +5 .. +15)
    g.fillBox(2, -2, 5, 4, 1, 12, M.HULL_LIGHT);
    g.fillBox(2, -1, 12, 3, 1, 15, M.HULL_LIGHT);
    g.fillBox(2, 1, 7, 3, 2, 14, M.SHUTTLE_ACCENT);
    g.fillBox(3, 0, 13, 3, 1, 15, M.METAL_GOLD);
    // Sculpted chamfered fuselage body (z = -12 .. +8)
    g.fillBox(0, -3, -10, 4, 2, 7, M.HULL_MAIN);
    g.fillBox(0, -2, -13, 3, 2, -10, M.ARMOR_SLATE);
    g.fillBox(0, 2, -9, 3, 4, 3, M.ARMOR_SLATE);
    g.fillBox(0, 4, -10, 1, 6, -3, M.ARMOR_DARK_SLATE); // Crisp dorsal stabilizer fin!
    g.fillBox(0, 5, -9, 1, 6, -4, M.METAL_GOLD);
    // Sleek dark-framed glowing forward cockpit canopy
    g.fillBox(0, 1, 3, 2, 3, 8, M.FRAME_DARK);
    g.fillBox(0, 2, 4, 2, 3, 7, M.EMIT_CYAN);
    // Swept angled winglets with dark negative-space slot, slate outer armor & golden tips!
    g.fillBox(4, -2, -10, 7, 1, 3, M.ARMOR_SLATE);
    g.fillBox(7, -2, -11, 10, 0, -2, M.HULL_MAIN);
    g.fillBox(9, -2, -11, 10, 1, -1, M.METAL_GOLD);
    g.fillBox(4, 0, -6, 6, 1, 1, M.FRAME_DARK);
    g.fillBox(7, 0, -9, 8, 1, -4, M.SHUTTLE_ACCENT);
    // Sleek recessed dark chamfered twin thruster cowlings (looks sharp & aerodynamic from behind!)
    g.fillBox(1, -3, -15, 5, 1, -11, M.FRAME_DARK);
    g.fillBox(2, -3, -14, 4, 1, -13, M.METAL_STEEL);
    g.fillBox(2, -2, -15, 4, 0, -14, M.FRAME_DEEP);
    g.fillBox(3, -1, -15, 3, -1, -14, M.EMIT_CYAN_HOT); // Crisp twin pinpoint thruster throats!
    // Center aft docking spine light
    g.fillBox(0, 1, -14, 0, 2, -13, M.EMIT_AMBER);
    return g.buildMesh();
  }

  // =========================================================================
  // 8. VOXEL MISSILE ENTITY — 18 x 5 x 5 voxels (exact 1-unit voxel grid!)
  // =========================================================================
  function buildMissile() {
    const g = new VoxelGrid(false);
    g.fillBox(-1, -1, -8, 1, 1, 5, M.MISSILE_BODY);
    g.fillBox(-1, -1, -3, 1, 1, -1, M.ARMOR_DARK_SLATE);
    g.fillBox(-1, -1, 6, 1, 1, 7, M.MISSILE_WARHEAD);
    g.set(0, 0, 8, M.MISSILE_WARHEAD);
    g.set(0, 0, 9, M.EMIT_AMBER_HOT);
    // Cruciform brushed-steel stabilizer fins
    g.fillBox(-2, 0, -8, 2, 0, -5, M.METAL_STEEL);
    g.fillBox(0, -2, -8, 0, 2, -5, M.METAL_STEEL);
    g.fillBox(-1, -1, -9, 1, 1, -9, M.FRAME_DARK);
    g.set(0, 0, -9, M.EMIT_AMBER_HOT);
    return g.buildMesh({ skipAO: true });
  }

  App.ShipModels = {
    buildAll() {
      const t0 = performance.now();
      const flagship = buildFlagship();
      const pulseTurret = buildPulseTurret();
      const hoverPylon = buildHoverPylon();
      const closeEscort = buildCloseEscort();
      const ciwsTurret = buildCIWSTurret();
      const vanguardEscort = buildVanguardEscort();
      const shuttle = buildShuttle();
      const missile = buildMissile();
      const dt = (performance.now() - t0).toFixed(1);
      console.log(`[ShipModels] Built in ${dt}ms`, {
        flagship: flagship.stats,
        closeEscort: closeEscort.stats,
        vanguardEscort: vanguardEscort.stats,
        shuttle: shuttle.stats,
      });
      return {
        flagship,
        pulseTurret,
        hoverPylon,
        closeEscort,
        ciwsTurret,
        vanguardEscort,
        shuttle,
        missile,
      };
    },
  };
})(window.App);
