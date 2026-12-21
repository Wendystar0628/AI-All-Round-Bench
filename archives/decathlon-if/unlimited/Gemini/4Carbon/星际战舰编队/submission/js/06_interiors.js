// ============================================================================
// 06_interiors.js
// Procedural 1x1x1 Voxel Builders for the 4 Flagship Conceptual Interiors:
//   1. Through-Deck Shuttle Hangar (436 x 96 x 62) + Abstract Maintenance Rigs
//   2. Power Core Atrium (264 x 280 x 264) + Exoskeletal Veined Core & 4 Rotating Rings
//   3. Energy Loading & Conduction Corridor (384 x 108 x 78) + Open-Cored Towers, Jaws & Blocks
//   4. Wide Command Bridge (138 x 140 x 64) + Live 3D Voxel Fleet Tactical Hologram
// ============================================================================
(function (global) {
  'use strict';

  const SF = (global.StarFleet = global.StarFleet || {});
  const { ChunkVoxelGrid, meshVoxelGrid } = SF.Voxel;
  const M = SF.MAT;

  // ==========================================================================
  // 1. THROUGH-DECK SHUTTLE HANGAR (Length = 436 along Z: Z = -308 .. +128,
  //    Width = 96 along X: X = -48 .. +48, Height = 62 along Y: Y = -22 .. +40)
  //    Embedded directly inside the Flagship at (-68, 0, 0) so X_local = -48
  //    (Flagship X = -116) opens straight out the 132-wide Port Hangar Mouth
  //    (Z = -286 .. -154) into space!
  // ==========================================================================
  function buildThroughHangar() {
    const g = new ChunkVoxelGrid();
    const berths = [];
    const maintMountCoords = [];

    // Main Bay Floor Deck (Y = -22 .. -18, Z = -308 .. +62, X = -48 .. +48)
    g.fillBox(-48, -22, -308, 48, -18, 62, M.DECK_DARK);

    // Central recessed flight runway & converging longitudinal guide strips along Z!
    g.fillBox(-16, -18, -302, 16, -17, 58, M.STRUCT_DARK);
    g.fillBox(-18, -18, -300, -16, -17, 56, M.DECK_MARK);
    g.fillBox( 16, -18, -300,  18, -17, 56, M.DECK_MARK);
    // Segmented runway edge guide lights converging into deep space
    for (let z = -298; z <= 48; z += 14) {
      g.fillBox(-15, -17, z, -13, -17, z + 9, M.EMIT_CYAN_SOFT);
      g.fillBox( 13, -17, z,  15, -17, z + 9, M.EMIT_CYAN_SOFT);
    }
    // Runway centerline chevrons pointing toward +Z secondary bay
    for (let z = -292; z <= 44; z += 22) {
      g.fillBox(-2, -17, z, 2, -17, z + 8, M.EMIT_AZURE_DEEP);
      g.fillSymX(2, -17, z - 3, 4, -17, z + 2, M.EMIT_AZURE_DEEP);
    }
    // Transverse approach strips leading from the Port Side Mouth (X = -48, Z = -286..-154) onto runway!
    for (let z = -270; z <= -172; z += 24) {
      g.fillBox(-48, -17, z, -16, -17, z + 3, M.EMIT_CYAN_BRIGHT);
      g.fillBox(-48, -18, z - 2, -16, -17, z - 1, M.DECK_MARK);
    }

    // Dark Vaulted Upper Ceiling, Transverse Roof Trusses & Crane Monorails (Y = +26 .. +40)
    g.fillBox(-48, 36, -308, 48, 40, 60, M.TRENCH_ABYSS);
    g.fillBox(-48, 31, -152, -28, 36, 58, M.STRUCT_DARK);
    g.fillBox( 28, 31, -308,  48, 36, 58, M.STRUCT_DARK);
    // Longitudinal overhead maintenance monorails
    g.fillBox(-26, 27, -300, -23, 30, 44, M.RIB_STEEL);
    g.fillBox( 23, 27, -300,  26, 30, 44, M.RIB_STEEL);

    for (let z = -296; z <= 42; z += 28) {
      // Pierced transverse roof truss
      g.fillBox(-46, 30, z - 3, 46, 36, z + 3, M.RIB_STEEL);
      g.carveSymX(8, 32, z - 4, 18, 35, z + 4);
      g.fillBox(-18, 29, z - 1, 18, 30, z + 1, M.EMIT_CYAN_SOFT);
      // Recessed glowing clerestory panels along upper inner wall
      g.fillBox( 43, 23, z + 7, 47, 30, z + 20, M.HULL_MID);
      g.fillBox( 42, 25, z + 9, 43, 28, z + 18, M.EMIT_AZURE_DEEP);
      if (z > -150) {
        g.fillBox(-47, 23, z + 7, -43, 30, z + 20, M.HULL_MID);
        g.fillBox(-43, 25, z + 9, -42, 28, z + 18, M.EMIT_AZURE_DEEP);
      }
    }

    // Aft End Bulkhead (Z = -310 .. -304) with recessed armored blast doors
    g.fillBox(-48, -18, -310, 48, 38, -304, M.STRUCT_DARK);
    g.fillBox(-26, -16, -304, 26, 22, -301, M.HULL_MID);
    g.carveBox(-18, -16, -303, 18, 16, -300);
    g.fillBox(-17, -15, -304, -2, 15, -302, M.WEAPON_BODY);
    g.fillBox(  2, -15, -304, 17, 15, -302, M.WEAPON_BODY);
    g.fillBox(-1, -12, -304, 1, 12, -302, M.EMIT_AZURE_DEEP);
    g.fillBox(-20, 17, -302, 20, 19, -300, M.TRIM_OCHRE);

    // Starboard inner wall (+X = +45..+48) & Port outer wall (-X = -48..-45, open across Z = -286..-154!)
    g.fillBox(45, -18, -308, 48, 38, 60, M.STRUCT_DARK);
    g.fillBox(-48, -18, -308, -45, 38, -286, M.STRUCT_DARK);
    g.fillBox(-48, -18, -154, -45, 38,   60, M.STRUCT_DARK);

    // Sculpted Architectural Docking Alcoves along BOTH sides:
    for (let i = 0; i <= 7; i++) {
      const pz = -300 + i * 48;

      // Helper for stepped, recessed architectural docking pier
      // +X pier
      g.fillBox(24, -17, pz - 5, 45, 24, pz + 5, M.HULL_PRIMARY);
      g.fillBox(22, -17, pz - 6, 30, -10, pz + 6, M.HULL_MID);    // Stepped lower plinth
      g.fillBox(21,  16, pz - 5, 32,  24, pz + 5, M.HULL_LIGHT);  // Cantilevered upper crane corbel
      // Recessed dark service niche on inward-facing pier nose
      g.carveBox(23, -8, pz - 3, 27, 14, pz + 3);
      g.fillBox(25, -8, pz - 3, 28, 14, pz + 3, M.STRUCT_DARK);
      g.fillBox(23, -10, pz - 4, 25, -8, pz + 4, M.TRIM_OCHRE);
      g.fillBox(23,  14, pz - 4, 25, 16, pz + 4, M.TRIM_OCHRE);
      g.fillBox(25, -5, pz - 1, 26, 11, pz + 1, M.EMIT_CYAN_SOFT);

      // -X pier (forward of Port Side Mouth: pz >= -154)
      if (pz >= -154) {
        g.fillBox(-45, -17, pz - 5, -24, 24, pz + 5, M.HULL_PRIMARY);
        g.fillBox(-30, -17, pz - 6, -22, -10, pz + 6, M.HULL_MID);
        g.fillBox(-32,  16, pz - 5, -21,  24, pz + 5, M.HULL_LIGHT);
        g.carveBox(-27, -8, pz - 3, -23, 14, pz + 3);
        g.fillBox(-28, -8, pz - 3, -25, 14, pz + 3, M.STRUCT_DARK);
        g.fillBox(-25, -10, pz - 4, -23, -8, pz + 4, M.TRIM_OCHRE);
        g.fillBox(-25,  14, pz - 4, -23, 16, pz + 4, M.TRIM_OCHRE);
        g.fillBox(-26, -5, pz - 1, -25, 11, pz + 1, M.EMIT_CYAN_SOFT);
      }

      if (i < 7) {
        const bz = pz + 24;
        // +X recessed docking berth pad & backwall service manifold
        g.fillBox(26, -17, bz - 15, 43, -16, bz + 15, M.STRUCT_DARK);
        g.fillBox(26, -16, bz - 15, 43, -16, bz - 13, M.DECK_MARK);
        g.fillBox(26, -16, bz + 13, 43, -16, bz + 15, M.DECK_MARK);
        g.fillBox(27, -16, bz - 10, 28, -16, bz + 10, M.EMIT_AMBER_SOFT);
        g.fillBox(42, -14, bz - 12, 45, 10, bz + 12, M.RIB_STEEL);
        g.fillBox(42, -6,  bz - 8,  44,  4, bz + 8,  M.EMIT_AZURE_DEEP);
        berths.push({ pos: [34, -13, bz], side: 1, index: i });
        if (i % 2 === 1 || i === 4) maintMountCoords.push({ pos: [29, 13, bz], side: 1 });

        // -X recessed docking berth pad (forward of Port Mouth: bz > -140)
        if (bz > -140) {
          g.fillBox(-43, -17, bz - 15, -26, -16, bz + 15, M.STRUCT_DARK);
          g.fillBox(-43, -16, bz - 15, -26, -16, bz - 13, M.DECK_MARK);
          g.fillBox(-43, -16, bz + 13, -26, -16, bz + 15, M.DECK_MARK);
          g.fillBox(-28, -16, bz - 10, -27, -16, bz + 10, M.EMIT_AMBER_SOFT);
          g.fillBox(-45, -14, bz - 12, -42, 10, bz + 12, M.RIB_STEEL);
          g.fillBox(-44, -6,  bz - 8,  -42,  4, bz + 8,  M.EMIT_AZURE_DEEP);
          berths.push({ pos: [-34, -13, bz], side: -1, index: i });
          if (i % 2 === 0 || i === 5) maintMountCoords.push({ pos: [-29, 13, bz], side: -1 });
        }
      }
    }

    // 3 Spanning Overhead Open-Truss Gantry Bridges (Y = +14 .. +24; flight lane Y = -16..+12 is 100% clear!)
    for (const gz of [-195, -96, -4]) {
      g.fillBox(-44, 15, gz - 6, 44, 23, gz + 6, M.HULL_MID);
      g.fillBox(-36, 17, gz - 8, 36, 22, gz + 8, M.STRUCT_DARK);
      // Carve open truss windows through gantry web for rich architectural silhouette!
      for (let tx = -26; tx <= 18; tx += 14) {
        g.carveBox(tx, 18, gz - 9, tx + 8, 21, gz + 9);
      }
      // Twin-tine lower clearance arch over central flight lane
      g.carveBox(-15, 14, gz - 8, 15, 17, gz + 8);
      g.fillBox(-18, 17, gz - 5, 18, 18, gz + 5, M.TRIM_OCHRE);
      g.fillBox(-13, 16, gz - 2, 13, 17, gz + 2, M.EMIT_CYAN_BRIGHT);
      // Upper catwalk parapet rails
      g.fillBox(-38, 23, gz - 6, 38, 25, gz - 5, M.HULL_LIGHT);
      g.fillBox(-38, 23, gz + 5, 38, 25, gz + 6, M.HULL_LIGHT);
    }

    // Monumental Secondary Inner Portal Frame (Z = +42 .. +56) & Extended Deep Third Bay (Z = +56 .. +128)!
    // Portal Opening spans X = -20 .. +20 (40 wide), Y = -17 .. +19 (36 tall)
    g.fillSymX(20, -17, 42, 46, 36, 56, M.HULL_PRIMARY);
    g.fillBox(-20,  19, 42, 20, 36, 56, M.HULL_PRIMARY);
    // Stepped dark frame chamfer & ochre collar around Second Portal
    g.fillSymX(18, -17, 40, 22, 21, 56, M.STRUCT_DARK);
    g.fillBox(-22,  18, 40, 22, 22, 56, M.STRUCT_DARK);
    g.fillSymX(19, -15, 40, 21, 19, 43, M.TRIM_OCHRE);
    g.fillBox(-21,  19, 40, 21, 21, 43, M.TRIM_OCHRE);

    // Deep Continuation Bay beyond Second Portal (Z = +56 .. +128, X = -34..+34, Y = -21..+30)
    // Creates dramatic receding architectural perspective & distant bay lighting (NOT a flat white wall!)
    g.shellBox(-35, -21, 56, 35, 31, 128, 3, M.STRUCT_DARK);
    g.carveBox(-31, -17, 54, 31, 27, 124);
    g.fillBox(-32, -20, 56, 32, -17, 125, M.DECK_DARK);

    // 5 Receding Structural Rib Arches & Distant Alcoves inside Deep Bay (Z = 62 .. 116)
    for (let z = 62; z <= 114; z += 13) {
      g.fillSymX(25, -17, z, 31, 26, z + 4, M.RIB_STEEL);
      g.fillBox(-31, 22, z, 31, 27, z + 4, M.RIB_STEEL);
      g.fillSymX(27, -12, z + 5, 30, 18, z + 9, M.EMIT_AZURE_DEEP);
      g.fillBox(-15, 23, z + 5, 15, 25, z + 8, M.EMIT_CYAN_SOFT);
    }
    // Two distant shuttle alcoves at Z = +86 inside the deep bay for extreme depth scale!
    berths.push({ pos: [ 21, -13, 86], side:  1, index: 8 });
    berths.push({ pos: [-21, -13, 86], side: -1, index: 9 });

    // Converging runway lights continuing all the way to Z = +122
    g.fillBox(-12, -17, 56, -10, -16, 120, M.EMIT_CYAN_SOFT);
    g.fillBox( 10, -17, 56,  12, -16, 120, M.EMIT_CYAN_SOFT);
    for (let z = 60; z <= 112; z += 16) {
      g.fillBox(-2, -17, z, 2, -16, z + 8, M.EMIT_AMBER_SOFT);
    }

    // Far Stepped Armored Pressure Bulkhead at Z = +123..+127 (layered architectural doors + warm/cool portal slits!)
    g.fillBox(-30, -17, 123, 30, 26, 127, M.HULL_MID);
    g.fillBox(-20, -15, 121, 20, 18, 124, M.STRUCT_DARK);
    g.fillSymX(16, -13, 120, 19, 15, 122, M.TRIM_OCHRE);
    g.fillSymX( 6, -11, 120, 12, 12, 122, M.EMIT_CYAN_BRIGHT);
    g.fillBox( -3,  -9, 120,  3, 10, 122, M.EMIT_AMBER_HOT);

    return {
      mesh: meshVoxelGrid(g),
      berths,
      maintMountCoords
    };
  }

  // Abstract Non-Humanoid Voxel Maintenance Rig (articulating geometric twin-tine clamp, voxelSize = 1.0)
  function buildHangarMaintArm() {
    const g = new ChunkVoxelGrid();
    g.fillBox(-5, -2, -6, 5, 4, 6, M.STRUCT_DARK);
    g.fillBox(-4,  0, -7, 4, 3, 7, M.TRIM_OCHRE);
    // Stepped telescopic carriage & cantilevered twin-prong geometric cradle (strictly non-humanoid!)
    g.fillBox(-2, -13, -3, 2, -2, 3, M.RIB_STEEL);
    g.fillBox(-6, -17, -5, -2, -11, 5, M.HULL_PRIMARY);
    g.fillBox( 2, -17, -5,  6, -11, 5, M.HULL_PRIMARY);
    g.fillBox(-6, -18, -2, -4, -15, 2, M.TRIM_OCHRE);
    g.fillBox( 4, -18, -2,  6, -15, 2, M.TRIM_OCHRE);
    g.fillBox(-2, -15, -1,  2, -14, 1, M.EMIT_AMBER_HOT);
    return { mesh: meshVoxelGrid(g) };
  }

  // ==========================================================================
  // 2. POWER CORE ATRIUM (264 wide x 280 high x 264 deep:
  //    X = -132..+132, Y = -140..+140, Z = -132..+132)
  //    Wide 40+ voxel abyssal void between Core Rings (R<=50) and 6 Stacked
  //    Ring/Forked Galleries (R=90..126, forks jutting to R=74)!
  // ==========================================================================
  function buildPowerCoreAtrium() {
    const g = new ChunkVoxelGrid();

    // 1. Monumental Octagonal Outer Enclosing Atrium Walls (R_wall ~ 124..132)
    g.shellBox(-132, -140, -132, 132, 140, 132, 4, M.TRENCH_ABYSS);
    // Stepped corner chamfer piers forming octagonal chamber
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const w0 = 80 + i * 8;
          const d0 = 130 - i * 8;
          g.fillBox(
            sx > 0 ? w0 : -130, -138, sz > 0 ? d0 - 8 : -d0,
            sx > 0 ? 130 : -w0,  138, sz > 0 ? d0 : -d0 + 8,
            M.STRUCT_DARK
          );
        }
      }
    }
    // Towering vertical wall pilasters & recessed glowing azure risers along outer walls
    for (const c of [-66, 0, 66]) {
      g.fillSymX(121, -136, c - 8, 129, 136, c + 8, M.RIB_STEEL);
      g.fillSymX(124, -128, c - 2, 126, 128, c + 2, M.EMIT_AZURE_DEEP);
      g.fillBox(c - 8, -136, -129, c + 8, 136, -121, M.RIB_STEEL);
      g.fillBox(c - 8, -136,  121, c + 8, 136,  129, M.RIB_STEEL);
      g.fillBox(c - 2, -128, -126, c + 2, 128, -124, M.EMIT_AZURE_DEEP);
      g.fillBox(c - 2, -128,  124, c + 2, 128,  126, M.EMIT_AZURE_DEEP);
    }

    // 2. Six Stacked Multi-Level Ring & Twin-Tine Forked Galleries!
    //    Y = -105, -63, -21, +21, +63, +105
    //    Inner perimeter at R = 88..94 -> leaves huge open chasm around Core Rings (R <= 50)!
    const levelYs = [-105, -63, -21, 21, 63, 105];
    for (let li = 0; li < levelYs.length; li++) {
      const py = levelYs[li];
      const innerR = 88 + (li % 2) * 5;

      // Perimeter ring deck around all 4 walls
      g.fillSymX(innerR, py - 4, -126, 126, py + 1, 126, M.HULL_PRIMARY);
      g.fillBox(-innerR, py - 4, -126, innerR, py + 1, -innerR, M.HULL_PRIMARY);
      g.fillBox(-innerR, py - 4,  innerR, innerR, py + 1,  126, M.HULL_PRIMARY);

      // Stepped dark underside structural coffer ribs (catch upward breathing glow from Core!)
      g.fillSymX(innerR + 3, py - 8, -122, 122, py - 4, 122, M.STRUCT_DARK);
      g.fillBox(-innerR, py - 8, -122, innerR, py - 4, -innerR - 3, M.STRUCT_DARK);
      g.fillBox(-innerR, py - 8,  innerR + 3, innerR, py - 4,  122, M.STRUCT_DARK);
      for (let k = -72; k <= 72; k += 36) {
        g.fillSymX(innerR + 1, py - 10, k - 4, 120, py - 4, k + 4, M.RIB_STEEL);
        g.fillBox(k - 4, py - 10, -120, k + 4, py - 4, -innerR - 1, M.RIB_STEEL);
        g.fillBox(k - 4, py - 10,  innerR + 1, k + 4, py - 4,  120, M.RIB_STEEL);
      }

      // Crisp inner parapet rim & subtle cyan safety edge
      g.fillSymX(innerR - 2, py - 2, -innerR, innerR, py + 3, innerR, M.HULL_LIGHT);
      g.fillBox(-innerR, py - 2, -innerR, innerR, py + 3, -innerR + 2, M.HULL_LIGHT);
      g.fillBox(-innerR, py - 2, innerR - 2, innerR, py + 3, innerR, M.HULL_LIGHT);
      g.fillSymX(innerR - 3, py - 1, -innerR + 14, innerR - 2, py, innerR - 14, M.EMIT_CYAN_SOFT);
      g.fillBox(-innerR + 14, py - 1, -innerR + 2, innerR - 14, py, -innerR + 3, M.EMIT_CYAN_SOFT);
      g.fillBox(-innerR + 14, py - 1,  innerR - 3, innerR - 14, py,  innerR - 2, M.EMIT_CYAN_SOFT);

      // Cantilevered Twin-Tine Observation Forks jutting from R=innerR inward to R=73 (staggered per floor!)
      const forkOffsets = (li % 2 === 0) ? [-38, 38] : [0];
      for (const fo of forkOffsets) {
        // X-axis twin-tine forks
        g.fillSymX(73, py - 3, fo - 14, innerR, py + 1, fo - 4, M.HULL_LIGHT);
        g.fillSymX(73, py - 3, fo + 4,  innerR, py + 1, fo + 14, M.HULL_LIGHT);
        g.fillSymX(72, py - 2, fo - 13, 75, py + 2, fo - 5, M.TRIM_OCHRE);
        g.fillSymX(72, py - 2, fo + 5,  75, py + 2, fo + 13, M.TRIM_OCHRE);
        // Z-axis twin-tine forks
        for (const sz of [-1, 1]) {
          const zMin = sz < 0 ? -innerR : 73;
          const zMax = sz < 0 ? -73 : innerR;
          const ozMin = sz < 0 ? -75 : 72;
          const ozMax = sz < 0 ? -72 : 75;
          g.fillBox(fo - 14, py - 3, zMin, fo - 4, py + 1, zMax, M.HULL_MID);
          g.fillBox(fo + 4,  py - 3, zMin, fo + 14, py + 1, zMax, M.HULL_MID);
          g.fillBox(fo - 13, py - 2, ozMin, fo - 5, py + 2, ozMax, M.TRIM_OCHRE);
          g.fillBox(fo + 5,  py - 2, ozMin, fo + 13, py + 2, ozMax, M.TRIM_OCHRE);
        }
      }
    }

    // 3. Eight Monumental Radial Buttress Struts spanning outer walls to Core Collars!
    //    Positioned at Y = -84 (X & Z), Y = -2 (Z), Y = +42 (X), Y = +86 (X & Z) — clear of rotating rings!
    const buttressSpecs = [
      [-84, 'x'], [-84, 'z'],
      [ -2, 'z'],
      [ 42, 'x'],
      [ 86, 'x'], [ 86, 'z']
    ];
    for (const [by, axis] of buttressSpecs) {
      if (axis === 'x') {
        g.fillSymX(22, by - 6, -10, 126, by + 6, 10, M.STRUCT_DARK, 3);
        g.fillSymX(28, by + 6,  -7, 120, by + 9,  7, M.HULL_PRIMARY);
        g.fillSymX(28, by - 9,  -7, 120, by - 6,  7, M.RIB_STEEL);
        // Glowing outward conduction channels along strut sides
        g.fillSymX(24, by - 2, -11, 122, by + 2, -9, M.EMIT_CYAN_BRIGHT);
        g.fillSymX(24, by - 2,   9, 122, by + 2, 11, M.EMIT_CYAN_BRIGHT);
        g.fillSymX(20, by - 8, -12,  26, by + 8, 12, M.TRIM_OCHRE);
      } else {
        for (const sz of [-1, 1]) {
          const z0 = sz < 0 ? -126 : 22;
          const z1 = sz < 0 ? -22 : 126;
          g.shellBox(-10, by - 6, z0, 10, by + 6, z1, 3, M.STRUCT_DARK);
          g.fillBox(-7, by + 6, z0 + 4, 7, by + 9, z1 - 4, M.HULL_PRIMARY);
          g.fillBox(-7, by - 9, z0 + 4, 7, by - 6, z1 - 4, M.RIB_STEEL);
          g.fillBox(-11, by - 2, z0 + 2, -9, by + 2, z1 - 2, M.EMIT_CYAN_BRIGHT);
          g.fillBox(  9, by - 2, z0 + 2, 11, by + 2, z1 - 2, M.EMIT_CYAN_BRIGHT);
          const cz = sz < 0 ? -26 : 20;
          g.fillBox(-12, by - 8, cz, 12, by + 8, cz + 6, M.TRIM_OCHRE);
        }
      }
    }

    // 4. Central Power Core Column: Heavy Voxel Exoskeletal Frame + Veined Breathing Inner Core!
    //    Upper & lower stepped magnetic containment bells
    g.fillCylinder('y', -140, -92, 0, 0, 28, 13, M.STRUCT_DARK);
    g.fillCylinder('y',   92, 140, 0, 0, 28, 13, M.STRUCT_DARK);
    g.fillCylinder('y', -94, -86, 0, 0, 23, 14, M.TRIM_OCHRE);
    g.fillCylinder('y',  86,  94, 0, 0, 23, 14, M.TRIM_OCHRE);

    // Dark Core Substrate Column (R = 8) so glowing veins stand out with high-contrast voxel relief!
    g.fillCylinder('y', -126, 126, 0, 0, 8, 0, M.TRENCH_ABYSS);

    // Veined Glowing Inner Energy Lattice (stepped helical & vertical energy veins along Y = -124..+124!)
    for (let y = -122; y <= 122; y += 2) {
      const ang = y * 0.11;
      const vx1 = Math.round(Math.cos(ang) * 8);
      const vz1 = Math.round(Math.sin(ang) * 8);
      const vx2 = Math.round(Math.cos(ang + Math.PI * 0.5) * 8);
      const vz2 = Math.round(Math.sin(ang + Math.PI * 0.5) * 8);
      const veinMat = (Math.abs(y) < 32 && (Math.abs(y) % 14 < 4)) ? M.EMIT_WHITE_CYAN : M.EMIT_CYAN_BRIGHT;
      g.fillBox(vx1 - 1, y, vz1 - 1, vx1 + 1, y + 1, vz1 + 1, veinMat);
      g.fillBox(-vx1 - 1, y, -vz1 - 1, -vx1 + 1, y + 1, -vz1 + 1, veinMat);
      g.fillBox(vx2 - 1, y, vz2 - 1, vx2 + 1, y + 1, vz2 + 1, M.EMIT_AZURE_DEEP);
      g.fillBox(-vx2 - 1, y, -vz2 - 1, -vx2 + 1, y + 1, -vz2 + 1, M.EMIT_AZURE_DEEP);
    }
    // Central Core Heart Chamber (Y = -44 .. +44): stepped glowing energy rings + amber plasma nodes
    for (let y = -40; y <= 40; y += 10) {
      const isAmber = (Math.abs(y) === 20);
      g.fillCylinder('y', y - 2, y + 2, 0, 0, 11, 7, isAmber ? M.EMIT_AMBER_HOT : M.EMIT_CYAN_BRIGHT);
    }
    // Translucent 1x1x1 Crystalline Voxel Containment Jacket around core heart (R = 11..13)
    g.fillCylinder('y', -46, 46, 0, 0, 13, 11, M.TRANS_CORE_CRYSTAL);

    // 8-Ribbed Heavy Voxel Exoskeletal Outer Frame around R = 14..18 (Y = -92 .. +92)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        // 4 Corner diagonal exoskeletal pillars
        g.fillBox(sx * 11, -92, sz * 11, sx * 15, 92, sz * 15, M.WEAPON_BODY);
        for (let y = -76; y <= 76; y += 19) {
          g.fillBox(sx * 10, y - 2, sz * 10, sx * 16, y + 2, sz * 16, M.TRIM_OCHRE);
        }
      }
    }
    // Horizontal exoskeletal cage hoops tying the 4 corner pillars together while leaving wide open windows
    for (const hy of [-76, -38, 0, 38, 76]) {
      g.fillCylinder('y', hy - 2, hy + 2, 0, 0, 17, 13, M.RIB_STEEL);
    }

    return {
      mesh: meshVoxelGrid(g)
    };
  }

  // Build the 4 Counter-Rotating & Precessing Voxel Core Rings / Segmented Sleeves (R = 20 .. 50, voxelSize = 1.0!)
  function buildPowerCoreRings() {
    const ringSpecs = [
      { rIn: 20, rOut: 26, h:  9, yOff: -22, segGap: false, emitMat: M.EMIT_CYAN_BRIGHT },
      { rIn: 27, rOut: 34, h: 15, yOff:  14, segGap: true,  emitMat: M.EMIT_AMBER_SOFT },
      { rIn: 35, rOut: 42, h:  9, yOff: -16, segGap: false, emitMat: M.EMIT_CYAN_SOFT },
      { rIn: 43, rOut: 50, h: 13, yOff:  20, segGap: true,  emitMat: M.EMIT_CYAN_BRIGHT }
    ];

    return ringSpecs.map((sp, idx) => {
      const g = new ChunkVoxelGrid();
      const hh = Math.floor(sp.h / 2);
      g.fillCylinder('y', -hh, hh, 0, 0, sp.rOut, sp.rIn, idx % 2 === 0 ? M.HULL_PRIMARY : M.STRUCT_DARK);
      // Stepped upper & lower collar lips (up close: bold voxel rims!)
      g.fillCylinder('y',  hh - 1,  hh + 1, 0, 0, sp.rOut + 1, sp.rOut - 2, M.HULL_LIGHT);
      g.fillCylinder('y', -hh - 1, -hh + 1, 0, 0, sp.rOut + 1, sp.rOut - 2, M.HULL_LIGHT);
      // Inner glowing energy liner
      g.fillCylinder('y', -hh + 2, hh - 2, 0, 0, sp.rIn + 2, sp.rIn - 1, sp.emitMat);

      // 4 Heavy coupling nodes & twin-tine ochre collars at cardinal axes
      for (let k = 0; k < 4; k++) {
        const isX = (k % 2 === 0);
        const s = k < 2 ? 1 : -1;
        if (isX) {
          const x0 = s > 0 ? sp.rIn - 2 : -sp.rOut - 4;
          const x1 = s > 0 ? sp.rOut + 4 : -sp.rIn + 2;
          g.fillBox(x0, -hh - 2, -6, x1, hh + 2, 6, M.RIB_STEEL);
          g.fillBox(x0 + 1, -hh - 3, -5, x1 - 1, hh + 3, -2, M.TRIM_OCHRE);
          g.fillBox(x0 + 1, -hh - 3,  2, x1 - 1, hh + 3,  5, M.TRIM_OCHRE);
        } else {
          const z0 = s > 0 ? sp.rIn - 2 : -sp.rOut - 4;
          const z1 = s > 0 ? sp.rOut + 4 : -sp.rIn + 2;
          g.fillBox(-6, -hh - 2, z0, 6, hh + 2, z1, M.RIB_STEEL);
          g.fillBox(-5, -hh - 3, z0 + 1, -2, hh + 3, z1 - 1, M.TRIM_OCHRE);
          g.fillBox( 2, -hh - 3, z0 + 1,  5, hh + 3, z1 - 1, M.TRIM_OCHRE);
        }
      }
      // Segmented gaps so counter-rotating sleeves reveal glowing core layers behind!
      if (sp.segGap) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const c = Math.round(sp.rOut * 0.68);
            g.carveBox(sx * c - 8, -hh - 4, sz * c - 8, sx * c + 8, hh + 4, sz * c + 8);
          }
        }
      }
      return {
        gpuRaw: meshVoxelGrid(g),
        yOff: sp.yOff
      };
    });
  }

  // ==========================================================================
  // 3. ENERGY LOADING & CONDUCTION CORRIDOR (384 long x 108 wide x 78 high:
  //    Z = -188..+196, X = -54..+54, Y = -37..+41)
  // ==========================================================================
  function buildEnergyCorridor() {
    const g = new ChunkVoxelGrid();
    const loaderJawAnchors = [];

    // Enclosing outer floor, ceiling, and deep side shells
    g.fillBox(-54, -38, -188, 54, -32, 160, M.DECK_DARK);
    g.fillBox(-54,  37, -188, 54,  42, 160, M.TRENCH_ABYSS);
    g.fillSymX(50, -33, -188, 55, 38, 160, M.TRENCH_ABYSS);

    // Lower central abyssal power trench (X = -10..+10, Y = -32..-21) with flowing conduit bars
    g.fillSymX(10, -32, -184, 18, -20, 156, M.HULL_MID);
    g.fillBox(-6, -31, -182, 6, -29, 166, M.EMIT_AZURE_DEEP);
    g.fillBox(-2, -30, -182, 2, -28, 166, M.EMIT_CYAN_SOFT);
    for (let z = -176; z <= 152; z += 16) {
      g.fillBox(-12, -23, z, 12, -21, z + 5, M.RIB_STEEL);
    }

    // Dual Longitudinal Energy Rail Troughs along X = +-22, Y = -20 .. -13
    g.fillSymX(17, -20, -182, 28, -13, 156, M.STRUCT_DARK);
    g.fillSymX(17, -14, -182, 19, -12, 156, M.TRIM_OCHRE);
    g.fillSymX(20, -14, -180, 24, -13, 154, M.EMIT_CYAN_SOFT);

    // Overhead Suspended Conduction Spine & Hanging Twin-Tine Blades (Y = +19 .. +35, X = -15..+15)
    // Leaves central camera flight channel X = -14..+14, Y = -14..+17 unobstructed!
    g.fillSymX(7, 24, -182, 15, 34, 156, M.HULL_PRIMARY);
    g.fillBox(-7, 28, -182, 7, 36, 156, M.STRUCT_DARK);
    for (let z = -174; z <= 148; z += 18) {
      // Suspended twin-tine conduction yoke hanging from upper spine
      g.fillSymX(9, 19, z, 15, 25, z + 6, M.HULL_LIGHT);
      g.fillBox(-15, 23, z, 15, 26, z + 6, M.TRIM_OCHRE);
      g.fillBox(-4, 25, z + 7, 4, 28, z + 15, M.EMIT_CYAN_BRIGHT);
      g.fillSymX(11, 20, z + 8, 13, 23, z + 15, M.EMIT_AZURE_DEEP);
    }

    // 8 Monumental Portal Frames & 7 Pairs of Open-Cored Towering Lateral Loading Apparatus!
    for (let i = 0; i < 8; i++) {
      const fz = -162 + i * 44;
      // Heavy Stepped Portal Frame spanning floor-to-ceiling around the central void
      g.fillSymX(28, -32, fz - 6, 50, 37, fz + 6, M.HULL_PRIMARY);
      g.fillSymX(25,  14, fz - 5, 30, 30, fz + 5, M.HULL_LIGHT); // Cantilevered upper shoulder
      g.fillBox(-50, 24, fz - 5, 50, 37, fz + 5, M.HULL_MID);
      g.fillSymX(26, -20, fz - 3, 29, 16, fz + 3, M.TRIM_OCHRE);
      // Exposed vertical flowing conduit channel on inward face of portal pillar (connects bottom to top!)
      g.carveSymX(27, -26, fz - 1, 30, 26, fz + 1);
      g.fillSymX(28, -26, fz - 1, 30, 26, fz + 1, M.EMIT_CYAN_BRIGHT);

      // Towering Columnar Energy Loader Unit between portal frames (fz + 9 .. fz + 35)
      if (i < 7) {
        const uz0 = fz + 9, uz1 = fz + 35;
        // 1. Heavy Ceramic Outer Frame (top hood, bottom plinth, side cheeks)
        g.fillSymX(31,  14, uz0, 49, 31, uz1, M.HULL_LIGHT);
        g.fillSymX(31, -29, uz0, 49, -15, uz1, M.HULL_PRIMARY);
        g.fillSymX(32, -15, uz0, 49, 14, uz0 + 4, M.HULL_MID);
        g.fillSymX(32, -15, uz1 - 4, 49, 14, uz1, M.HULL_MID);
        // 2. Deep Dark Recessed Interlayer Housing (X = 34..49, Y = -15..+14) — OPEN toward central aisle!
        g.fillSymX(35, -15, uz0 + 4, 49, 14, uz1 - 4, M.STRUCT_DARK);
        g.carveSymX(30, -13, uz0 + 5, 41, 12, uz1 - 5);
        g.fillSymX(41, -14, uz0 + 4, 46, 13, uz1 - 4, M.TRENCH_ABYSS);
        // 3. Blazing Inner Capacitor Core & Crystalline Jacket clearly visible inside open dark cavity!
        g.fillSymX(38, -11, uz0 + 7, 41, 10, uz1 - 7, M.EMIT_CYAN_BRIGHT);
        g.fillSymX(37,  -4, uz0 + 10, 39, 3, uz1 - 10, M.EMIT_WHITE_CYAN);
        g.fillSymX(35,  -9, uz0 + 8, 37,  8, uz1 - 8, M.TRANS_CORE_CRYSTAL);
        // Gunmetal retaining ribs & ochre collar tabs across the open core window
        g.fillSymX(33,  4, uz0 + 5, 36,  6, uz1 - 5, M.RIB_STEEL);
        g.fillSymX(33, -7, uz0 + 5, 36, -5, uz1 - 5, M.RIB_STEEL);
        g.fillSymX(31, 13, uz0 + 6, 35, 15, uz1 - 6, M.TRIM_OCHRE);
        g.fillSymX(31,-16, uz0 + 6, 35,-14, uz1 - 6, M.TRIM_OCHRE);
        // Upper & lower vertical feeder pipes transferring glowing energy between core, rail trough & ceiling spine!
        g.fillSymX(33, 15, uz0 + 11, 36, 28, uz1 - 11, M.EMIT_AZURE_DEEP);
        g.fillSymX(30,-26, uz0 + 11, 33,-15, uz1 - 11, M.EMIT_AZURE_DEEP);

        loaderJawAnchors.push({ z: (uz0 + uz1) * 0.5, index: i });
      }
    }

    // Wide Blazing Multi-Ringed Weapon Convergence Cavity at Far End (Z = +152 .. +228)!
    g.shellBox(-54, -37, 152, 54, 41, 228, 4, M.STRUCT_DARK);
    g.carveBox(-49, -32, 150, 49, 36, 222);
    g.fillCylinder('z', 156, 176, 0, 2, 46, 34, M.HULL_PRIMARY);
    g.fillCylinder('z', 166, 172, 0, 2, 37, 31, M.TRIM_OCHRE);
    g.fillCylinder('z', 176, 202, 0, 2, 40, 26, M.WEAPON_BODY);
    g.fillCylinder('z', 186, 196, 0, 2, 30, 24, M.EMIT_CYAN_BRIGHT);
    g.fillCylinder('z', 202, 220, 0, 2, 28, 15, M.STRUCT_DARK);
    // 4 Stepped Radial Conduction Blades converging into the focal lens!
    g.fillSymX(16, -2, 162, 36, 6, 214, M.RIB_STEEL);
    g.fillSymX(17,  1, 166, 34, 3, 210, M.EMIT_CYAN_BRIGHT);
    g.fillBox(-3, 17, 162, 3, 35, 214, M.RIB_STEEL);
    g.fillBox(-1, 18, 166, 1, 33, 210, M.EMIT_CYAN_SOFT);
    g.fillBox(-3, -31, 162, 3, -13, 214, M.RIB_STEEL);
    // Deep blazing focal emitter ring & heart at Z = +212 .. +222!
    g.fillCylinder('z', 212, 218, 0, 2, 19, 10, M.EMIT_AMBER_HOT);
    g.fillCylinder('z', 216, 222, 0, 2, 11,  0, M.EMIT_WHITE_CYAN);

    return {
      mesh: meshVoxelGrid(g),
      loaderJawAnchors
    };
  }

  // Dynamic Voxel Energy Cartridge Block & Clamping Loader Jaw (voxelSize = 1.0!)
  function buildCorridorDynamicParts() {
    // 1. Glowing Voxel Energy Block (9 x 8 x 15 voxels, dark frame + blazing plasma & crystal core)
    const gb = new ChunkVoxelGrid();
    gb.fillBox(-3, -3, -7, 3, 3, 7, M.WEAPON_BODY);
    gb.fillBox(-4, -2, -5, 4, 2, 5, M.EMIT_CYAN_BRIGHT);
    gb.fillBox(-2,  2, -5, 2, 4, 5, M.EMIT_WHITE_CYAN);
    gb.fillBox(-4, -3, -2, 4, 3, 2, M.RIB_STEEL);
    gb.fillBox(-3, -1,  5, 3, 1, 7, M.EMIT_AMBER_HOT);

    // 2. Abstract Twin-Tine Clamping Loader Jaw (strictly non-humanoid stepped mechanical clamp)
    const gj = new ChunkVoxelGrid();
    gj.fillBox(-4, -7, -6, 6, 7, 6, M.HULL_PRIMARY);
    gj.fillBox(-5, -5, -4, 5, 5, 4, M.STRUCT_DARK);
    // Upper & lower cantilevered twin-tine clamp jaws reaching inward (-X)
    gj.fillBox(-11,  3, -5, -4,  7, -1, M.RIB_STEEL);
    gj.fillBox(-11,  3,  1, -4,  7,  5, M.RIB_STEEL);
    gj.fillBox(-11, -7, -5, -4, -3, -1, M.RIB_STEEL);
    gj.fillBox(-11, -7,  1, -4, -3,  5, M.RIB_STEEL);
    gj.fillBox(-12,  3, -4, -10, 6, -2, M.TRIM_OCHRE);
    gj.fillBox(-12,  3,  2, -10, 6,  4, M.TRIM_OCHRE);
    gj.fillBox(-12, -6, -4, -10,-3, -2, M.TRIM_OCHRE);
    gj.fillBox(-12, -6,  2, -10,-3,  4, M.TRIM_OCHRE);
    gj.fillBox(-6,  -2, -2, -4,  2,  2, M.EMIT_AMBER_SOFT);

    return {
      energyBlockMesh: meshVoxelGrid(gb),
      loaderJawMesh: meshVoxelGrid(gj)
    };
  }

  // ==========================================================================
  // 4. WIDE COMMAND BRIDGE (138 wide x 140 deep x 64 high:
  //    X = -69..+69, Y = -18..+46, Z = -70..+70)
  //    Panoramic Forward Observation Opening at Z = +62..+70 (110 wide x 36 tall)
  //    reveals the live sailing Fleet, Flagship Twin-Tine Bow & Asteroid Field!
  // ==========================================================================
  function buildCommandBridge() {
    const g = new ChunkVoxelGrid();

    // 1. Stepped Multi-Level Bridge Deck, Side Walls, Rear Bulkhead & Spanning Arch Vault
    g.fillBox(-69, -20, -70, 69, -16, 70, M.DECK_DARK);
    // Wide central sunken command amphitheater floor (X = -26..+26, Z = -40..+38)
    g.fillBox(-26, -16, -40, 26, -15, 38, M.STRUCT_DARK);
    // Recessed dark perimeter seam framing subtle glowing floor guide lines
    g.fillSymX(24, -15, -38, 25, -15, 36, M.EMIT_CYAN_SOFT);
    g.fillBox(-24, -15, 36, 24, -15, 37, M.EMIT_CYAN_SOFT);
    g.fillBox(-24, -15, -39, 24, -15, -38, M.EMIT_AZURE_DEEP);
    // Fore & aft stepped access walkways into the nexus well
    g.fillBox(-6, -15, -52, 6, -14, -38, M.DECK_MARK);

    // Side Enclosing Armored Walls (X = +-66..+-70) & Rear Command Bulkhead (Z = -72..-66)
    g.fillSymX(66, -18, -70, 70, 44, 70, M.STRUCT_DARK);
    g.fillBox(-69, -18, -72, 69, 44, -66, M.STRUCT_DARK);
    // Rear strategic status wall bays with translucent tactical boards
    for (let x = -48; x <= 48; x += 24) {
      g.fillBox(x - 9, -6, -66, x + 9, 20, -64, M.HULL_MID);
      g.carveBox(x - 7, -3, -65, x + 7, 17, -63);
      g.fillBox(x - 6, -1, -64, x + 6, 15, -63, (x === 0) ? M.TRANS_AMBER_HOLO : M.TRANS_CYAN_HOLO);
    }

    // Vaulted Stepped Ceiling & 4 Spanning Overhead Arch-Trusses (Y = +31 .. +46)
    g.fillBox(-69, 42, -70, 69, 46, 68, M.TRENCH_ABYSS);
    g.fillSymX(42, 36, -70, 69, 42, 68, M.HULL_MID);
    for (const az of [-46, -12, 22, 52]) {
      g.fillBox(-67, 33, az - 4, 67, 42, az + 4, M.HULL_PRIMARY);
      g.fillSymX(53, -16, az - 4, 67, 34, az + 4, M.HULL_PRIMARY);
      g.fillSymX(51,  18, az - 3, 54, 33, az + 3, M.RIB_STEEL);
      g.fillBox(-46, 31, az - 2, 46, 33, az + 2, M.RIB_STEEL);
      g.fillBox(-30, 30, az - 1, 30, 31, az + 1, M.EMIT_CYAN_SOFT);
    }

    // 2. Three Stepped Lateral Control Platform Tiers (X = +-26 .. +-65) + Elevated Mezzanine!
    const tiers = [
      { x0: 26, x1: 39, y: -13, zStart: -58, zEnd: 48 },
      { x0: 40, x1: 52, y:  -8, zStart: -60, zEnd: 44 },
      { x0: 53, x1: 65, y:  -2, zStart: -62, zEnd: 38 }
    ];

    for (let ti = 0; ti < tiers.length; ti++) {
      const T = tiers[ti];
      g.fillSymX(T.x0, -16, T.zStart, T.x1, T.y, T.zEnd, M.DECK_DARK);
      g.fillSymX(T.x0, T.y, T.zStart, T.x0 + 1, T.y + 2, T.zEnd, M.HULL_MID); // Low parapet curb
      g.fillSymX(T.x0 - 1, T.y - 1, T.zStart + 4, T.x0, T.y, T.zEnd - 4, M.EMIT_AZURE_DEEP);

      // Grouped Console Stations + Multi-Layer Floating Translucent Display Panels!
      for (let cz = T.zStart + 8; cz <= T.zEnd - 8; cz += 15) {
        const cx0 = T.x0 + 3, cx1 = T.x0 + 9;
        // Dark gunmetal console base with recessed dark shadow seam & bright ceramic rim catching screen glow!
        g.fillSymX(cx0, T.y + 1, cz - 5, cx1, T.y + 4, cz + 5, M.STRUCT_DARK);
        g.fillSymX(cx0 + 1, T.y + 1, cz - 4, cx1 - 1, T.y + 2, cz + 4, M.TRENCH_ABYSS);
        g.fillSymX(cx0, T.y + 4, cz - 5, cx0 + 1, T.y + 5, cz + 5, M.HULL_LIGHT);
        g.fillSymX(cx0 + 2, T.y + 4, cz - 4, cx1 - 1, T.y + 5, cz + 4,
          ((cz + ti * 7) % 3 === 0) ? M.EMIT_AMBER_SOFT : M.EMIT_CYAN_BRIGHT);

        // Overhead suspended translucent voxel display boards & secondary offset projection layer!
        const dispH = (ti === 1 && (Math.abs(cz) < 25)) ? 8 : 5;
        const holoMat = ((cz + ti) % 4 === 0) ? M.TRANS_AMBER_HOLO : M.TRANS_CYAN_HOLO;
        g.fillSymX(cx0 + 2, T.y + 7, cz - 5, cx0 + 2, T.y + 7 + dispH, cz + 5, holoMat);
        if (dispH >= 7) {
          // Second layered sub-projection pane floating 2 voxels inward!
          g.fillSymX(cx0, T.y + 9, cz - 3, cx0, T.y + 13, cz + 3, M.TRANS_CYAN_HOLO);
        }
        // Dark stanchion brackets holding the display frame
        g.fillSymX(cx0 + 2, T.y + 5, cz - 5, cx0 + 3, T.y + 7, cz - 5, M.RIB_STEEL);
        g.fillSymX(cx0 + 2, T.y + 5, cz + 5, cx0 + 3, T.y + 7, cz + 5, M.RIB_STEEL);
      }
    }

    // Elevated Upper Mezzanine Galleries along X = +-48..+-65, Y = +14..+17
    g.fillSymX(48, 14, -64, 65, 17, 34, M.HULL_MID);
    g.fillSymX(47, 17, -62, 49, 20, 32, M.HULL_PRIMARY);
    g.fillSymX(47, 19, -62, 48, 20, 32, M.TRIM_OCHRE);
    g.fillSymX(47, 15, -60, 47, 16, 30, M.EMIT_CYAN_SOFT);
    for (let cz = -50; cz <= 20; cz += 18) {
      g.fillSymX(52, 18, cz - 5, 58, 21, cz + 5, M.STRUCT_DARK);
      g.fillSymX(53, 21, cz - 4, 57, 22, cz + 4, M.EMIT_CYAN_SOFT);
      g.fillSymX(51, 24, cz - 5, 51, 30, cz + 5, M.TRANS_CYAN_HOLO);
    }

    // 3. Central Command Nexus (centered at X = 0, Z = -4)
    //    Stepped Plinth Base + 4 Cantilevered Twin-Tine Console Arms + Suspended Projection Crown!
    g.fillCylinder('y', -15, -12, 0, -4, 18, 0, M.HULL_PRIMARY);
    g.fillCylinder('y', -12,  -9, 0, -4, 14, 0, M.STRUCT_DARK);
    g.fillCylinder('y',  -9,  -7, 0, -4, 11, 7, M.TRIM_OCHRE);
    g.fillCylinder('y',  -8,  -6, 0, -4,  7, 0, M.EMIT_CYAN_BRIGHT);
    // 4 Radial Command Desks around Nexus plinth with dark shadow seams & bright bevel rims
    for (const [nx, nz] of [[-15, -4], [15, -4], [0, -19], [0, 11]]) {
      g.fillBox(nx - 4, -12, nz - 4, nx + 4, -8, nz + 4, M.STRUCT_DARK);
      g.fillBox(nx - 4,  -8, nz - 4, nx + 4, -7, nz + 4, M.HULL_LIGHT);
      g.fillBox(nx - 3,  -8, nz - 3, nx + 3, -7, nz + 3, M.EMIT_CYAN_SOFT);
    }

    // Overhead Suspended Projection Crown (hanging at Y = +19 .. +32, X = 0, Z = -4)
    g.fillCylinder('y', 26, 32, 0, -4, 16, 9, M.HULL_PRIMARY);
    g.fillCylinder('y', 21, 26, 0, -4, 12, 7, M.STRUCT_DARK);
    g.fillCylinder('y', 19, 21, 0, -4, 10, 6, M.TRIM_OCHRE);
    g.fillCylinder('y', 20, 22, 0, -4,  6, 0, M.EMIT_CYAN_BRIGHT);
    // 4 Cantilevered Holo-Frame Fins & Translucent Tactical Ring around upper crown
    g.fillSymX(12, 20, -7, 19, 27, -1, M.HULL_LIGHT);
    g.fillBox(-3, 20, -23, 3, 27, -16, M.HULL_LIGHT);
    g.fillBox(-3, 20,   8, 3, 27,  15, M.HULL_LIGHT);
    g.fillCylinder('y', 17, 19, 0, -4, 15, 14, M.TRANS_CYAN_HOLO);

    // 4. Massive Panoramic Forward Observation Opening (Z = +60 .. +70)
    //    Opening spans X = -55 .. +55 (110 voxels wide!), Y = -8 .. +28 (36 voxels tall!)
    g.fillBox(-68, -18, 58, 68, -8, 70, M.HULL_PRIMARY);
    g.fillBox(-58,  -9, 57, 58, -7, 63, M.STRUCT_DARK);
    g.fillBox(-56,  -8, 60, 56, -7, 65, M.TRIM_OCHRE);
    g.fillBox(-68,  28, 58, 68, 44, 70, M.HULL_PRIMARY);
    g.fillBox(-58,  27, 57, 58, 29, 63, M.STRUCT_DARK);
    g.fillBox(-56,  26, 60, 56, 28, 65, M.TRIM_OCHRE);
    // Lateral stepped framing piers (with subtle inner edge highlight)
    g.fillSymX(55, -8, 58, 68, 28, 70, M.HULL_PRIMARY);
    g.fillSymX(54, -8, 59, 56, 28, 66, M.STRUCT_DARK);
    // Two sleek dark structural mullions at X = +-28 (NOT bright solid cyan bars — dark steel catching display light!)
    g.fillSymX(27, -8, 63, 30, 28, 68, M.STRUCT_DARK);
    g.fillSymX(28, -8, 61, 29, 28, 63, M.RIB_STEEL);
    // Tiny subtle 2-voxel horizon tick marks on mullions
    g.fillSymX(28,  9, 61, 29, 11, 62, M.EMIT_AZURE_DEEP);

    return {
      mesh: meshVoxelGrid(g),
      nexusCenter: [0, 5, -4]
    };
  }

  // Live 3D Voxel Tactical Hologram Elements inside the Bridge Nexus (voxelSize = 1.0!)
  function buildBridgeHoloElements() {
    // 1. Miniature Translucent Voxel Flagship Silhouette (28 voxels long x 9 wide x 5 tall)
    const gf = new ChunkVoxelGrid();
    gf.fillBox(-2, -1, -13, 2, 1, 6, M.TRANS_CYAN_HOLO);
    gf.fillSymX(3, 0, -9, 4, 1, 3, M.TRANS_CYAN_HOLO);
    gf.fillSymX(1, 0, 6, 3, 1, 14, M.EMIT_CYAN_BRIGHT);
    gf.fillBox(-1, 2, -6, 1, 3, 0, M.EMIT_WHITE_CYAN);
    // Tactical holo range ring + cross-ticks around miniature flagship
    gf.fillCylinder('y', -4, -4, 0, 0, 17, 16, M.TRANS_CYAN_HOLO);
    gf.fillCylinder('y', -4, -4, 0, 0,  9,  8, M.TRANS_CYAN_HOLO);

    // 2. Miniature Voxel Escort Blip (3x1x5)
    const ge = new ChunkVoxelGrid();
    ge.fillBox(-1, 0, -2, 1, 0, 1, M.TRANS_CYAN_HOLO);
    ge.set(-1, 0, 2, M.EMIT_CYAN_BRIGHT);
    ge.set( 1, 0, 2, M.EMIT_CYAN_BRIGHT);

    // 3. Miniature Voxel Asteroid Target Cluster Marker (amber translucent voxel cluster + target ring)
    const ga = new ChunkVoxelGrid();
    ga.fillBox(-2, -1, -2, 2, 1, 2, M.TRANS_AMBER_HOLO);
    ga.fillBox(-1,  0,  0, 2, 2, 2, M.EMIT_AMBER_HOT);
    ga.fillCylinder('y', -2, -2, 0, 0, 6, 5, M.EMIT_AMBER_SOFT);

    // 4. Voxel Trajectory Waypoint Ribbon Segment (1x1x4)
    const gr = new ChunkVoxelGrid();
    gr.fillBox(0, 0, -2, 0, 0, 1, M.TRANS_CYAN_HOLO);
    gr.set(0, 0, 2, M.EMIT_CYAN_BRIGHT);

    return {
      holoFlagship: meshVoxelGrid(gf, { ao: false }),
      holoEscort: meshVoxelGrid(ge, { ao: false }),
      holoTarget: meshVoxelGrid(ga, { ao: false }),
      holoLineSeg: meshVoxelGrid(gr, { ao: false })
    };
  }

  SF.Interiors = {
    buildThroughHangar,
    buildHangarMaintArm,
    buildPowerCoreAtrium,
    buildPowerCoreRings,
    buildEnergyCorridor,
    buildCorridorDynamicParts,
    buildCommandBridge,
    buildBridgeHoloElements
  };
})(window);
