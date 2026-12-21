// js/models_interiors.js - Four Masterpiece True 1-Unit Voxel Monumental Interior Concept Spaces:
// 1) Wide Command Bridge (136 x 136 x 64) + Razor-Sharp 3D Holographic Fleet Display
// 2) Power Core Atrium (256 x 256 x 260) + 5 Ultra-Sleek Octagonal Counter-Rotating Gimbal Rings
// 3) Through-Going Shuttle Hangar (396 x 132 x 76) + Multi-Level Galleries, Open Trusses & Abstract Rigs
// 4) Energy Loading & Conduit Corridor (360 x 112 x 78) + Advancing Energy Cartridges & Intricate Abstract Clamps
window.App = window.App || {};

(function (App) {
  const VoxelGrid = App.VoxelGrid;
  const M = App.MAT;

  // =========================================================================
  // 1. WIDE COMMAND BRIDGE (136 wide x 136 deep x 64 high)
  //    x: [-68, +68], y: [0, 64], z: [-68, +68] (+Z = Panoramic Forward Viewport!)
  // =========================================================================
  function buildBridge() {
    const g = new VoxelGrid(true);

    // --- REFLECTIVE OBSIDIAN COMMAND DECK WITH RECESSED CONDUIT TRENCHES (y = 0..2) ---
    g.fillBox(0, 0, -68, 68, 2, 68, M.BRIDGE_DECK);
    // Recessed dark architectural deck expansion seams & slender gold inlaid walkways (NO blown-out floor glare!)
    for (let z = -60; z <= 56; z += 18) {
      g.fillBox(16, 2, z, 64, 2, z + 1, M.FRAME_DEEP);
    }
    g.fillBox(0, 2, -64, 2, 2, 60, M.FRAME_DEEP);
    g.fillBox(0, 2, -60, 0, 2, 56, M.EMIT_CYAN);    // Razor-thin 1-voxel central guidance light!
    g.fillBox(18, 2, -62, 19, 2, 56, M.METAL_GOLD); // Crisp golden aisle inlay!
    g.fillBox(26, 2, -60, 26, 2, 52, M.FRAME_DARK);

    // --- SCULPTED 3-TIER OCTAGONAL CENTRAL COMMAND NEXUS (x = 0, z = +6, y = 2..14) ---
    // Tier 1 dark obsidian dais + fine champagne-gold perimeter collar
    g.fillCylinderY(0, 6, 3, 5, 25, 0, M.ARMOR_DARK_SLATE, 0.88);
    g.fillCylinderY(0, 6, 5, 6, 26, 24, M.METAL_GOLD, 0.88);
    // Subtle recessed radial stairways on fore, aft & lateral axes
    g.fillBox(0, 3, -21, 5, 5, -16, M.ARMOR_SLATE);
    g.fillBox(0, 3,  28, 5, 5,  33, M.ARMOR_SLATE);
    g.fillBox(22, 3, 2, 27, 5, 10, M.ARMOR_SLATE);
    // Tier 2 dark bridge podium + slender 1-voxel cyan accent line (NOT wide glowing blob!)
    g.fillCylinderY(0, 6, 6, 8, 19, 0, M.BRIDGE_DECK, 0.88);
    g.fillCylinderY(0, 6, 7, 8, 20, 19, M.ARMOR_SLATE, 0.88);
    g.fillCylinderY(0, 6, 8, 8, 18, 17, M.EMIT_CYAN, 0.88);
    // Tier 3 central sculpted holo-projector pedestal & recessed dark emitter lens
    g.fillCylinderY(0, 6, 9, 12, 12, 0, M.FRAME_DARK, 0.88);
    g.fillCylinderY(0, 6, 11, 12, 13, 11, M.ARMOR_SLATE, 0.88);
    g.fillCylinderY(0, 6, 12, 13, 10, 8, M.METAL_GOLD, 0.88);
    g.fillCylinderY(0, 6, 12, 13, 7, 6, M.EMIT_CYAN, 0.88);
    g.fillCylinderY(0, 6, 12, 13, 6, 0, M.FRAME_DEEP, 0.88);
    // 4 Sculpted tactical command lectern stations perched symmetrically around the Nexus rim!
    for (const [lx, lz] of [[15, -8], [15, 20]]) {
      g.fillBox(lx - 2, 6, lz - 3, lx + 2, 10, lz + 3, M.FRAME_DARK);
      g.fillBox(lx - 2, 10, lz - 2, lx + 1, 11, lz + 2, M.ARMOR_SLATE);
      g.fillBox(lx - 2, 11, lz - 1, lx - 1, 11, lz + 1, M.EMIT_AMBER);
    }

    // --- SUSPENDED OVERHEAD ARCHITECTURAL CROWN HALO (y = 47..53, r = 24) ---
    g.fillCylinderY(0, 6, 47, 51, 25, 20, M.ARMOR_DARK_SLATE, 0.88);
    g.fillCylinderY(0, 6, 47, 48, 26, 22, M.METAL_GOLD, 0.88);
    g.fillCylinderY(0, 6, 46, 46, 21, 20, M.EMIT_CYAN, 0.88);
    // 4 Sweeping vaulted structural tension beams suspending the Nexus Halo from roof arches
    g.fillStrut([19, 49, -11], [44, 60, -30], 2, M.FRAME_DARK);
    g.fillStrut([19, 49,  23], [44, 60,  44], 2, M.FRAME_DARK);
    g.fillStrut([19, 48, -11], [44, 59, -30], 0, M.METAL_GOLD);
    g.fillStrut([19, 48,  23], [44, 59,  44], 0, M.METAL_GOLD);

    // --- THREE TERRACED SIDE CONTROL AMPHITHEATER GALLERIES (Port & Starboard) ---
    // Tier 1 (inner-low, x = 28..42, y = 3..6)
    g.fillBox(28, 3, -58, 43, 5, 50, M.ARMOR_DARK_SLATE);
    g.fillBox(28, 5, -58, 29, 6, 50, M.METAL_GOLD);
    g.fillBox(30, 5, -56, 42, 5, 48, M.BRIDGE_DECK);
    // Tier 2 (mid-platform, x = 42..58, y = 3..14)
    g.fillBox(42, 3, -62, 58, 13, 52, M.FRAME_DARK);
    g.fillBox(42, 13, -62, 43, 14, 52, M.METAL_GOLD);
    g.fillBox(44, 13, -60, 58, 14, 50, M.BRIDGE_DECK);
    g.fillBox(41, 11, -58, 42, 11, 48, M.EMIT_CYAN); // Crisp 1-voxel recessed under-lip edge light!
    // Tier 3 (upper cantilevered observation mezzanine, x = 52..66, y = 26..30)
    g.fillBox(52, 26, -62, 66, 29, 46, M.ARMOR_DARK_SLATE);
    g.fillBox(51, 28, -62, 52, 29, 46, M.METAL_GOLD);
    g.fillBox(51, 29, -62, 51, 32, 46, M.GLASS_CYAN); // Sleek 1-voxel translucent safety railing
    for (let bz = -58; bz <= 44; bz += 16) {
      g.fillBox(51, 26, bz, 52, 33, bz + 1, M.FRAME_DARK); // Vertical balustrade stanchions
      g.fillStrut([53, 25, bz], [65, 16, bz], 1, M.FRAME_DARK); // Cantilever support brackets!
    }

    // Refined Sculpted Voxel Control Stations + Sleek Thin Layered Floating Holographic Screens!
    // (Replaces chunky cyan boxes with crisp dark-framed thin holographic readouts & amber/cyan data bars!)
    const addConsoleBank = (cx, cy, cz, variant = 0) => {
      // Dark beveled console desk pedestal
      g.fillBox(cx, cy, cz - 7, cx + 6, cy + 4, cz + 7, M.FRAME_DARK);
      g.fillBox(cx + 1, cy + 4, cz - 6, cx + 5, cy + 5, cz + 6, M.ARMOR_SLATE);
      g.fillBox(cx, cy + 4, cz - 7, cx, cy + 5, cz + 7, M.METAL_GOLD);
      // Focused thin desktop keypads & amber status indicators
      g.fillBox(cx + 1, cy + 5, cz - 5, cx + 2, cy + 5, cz - 1, M.EMIT_CYAN);
      g.fillBox(cx + 1, cy + 5, cz + 1, cx + 2, cy + 5, cz + 4, M.EMIT_AMBER);
      // Sleek twin dark vertical micro-pylons holding thin translucent floating tactical display!
      const hx = cx - 1;
      g.fillBox(hx, cy + 5, cz - 6, hx, cy + 14, cz - 6, M.FRAME_DARK);
      g.fillBox(hx, cy + 5, cz + 6, hx, cy + 14, cz + 6, M.FRAME_DARK);
      g.fillBox(hx, cy + 8, cz - 5, hx, cy + 14, cz + 5, M.GLASS_CYAN); // Ultra-transparent dark-tinted glass backing!
      // Crisp 1-voxel holographic tactical bar-charts & vector lines inside the thin display!
      g.fillBox(hx, cy + 13, cz - 5, hx, cy + 13, cz + 5, M.HOLO_CYAN);
      g.fillBox(hx, cy + 9,  cz - 4, hx, cy + 11, cz - 2, variant % 2 === 0 ? M.HOLO_AMBER : M.HOLO_CYAN);
      g.fillBox(hx, cy + 10, cz,     hx, cy + 12, cz + 3, M.HOLO_CYAN);
      g.fillBox(hx, cy + 9,  cz + 2, hx, cy + 9,  cz + 4, M.HOLO_AMBER);
    };

    const zRows = [-46, -24, -2, 20, 40];
    for (let i = 0; i < zRows.length; i++) {
      addConsoleBank(31, 6, zRows[i], i);
      addConsoleBank(45, 14, zRows[i], i + 1);
    }
    const zUpper = [-42, -16, 10, 32];
    for (let i = 0; i < zUpper.length; i++) {
      addConsoleBank(56, 30, zUpper[i], i);
    }

    // --- OUTER SIDE BULKHEAD WALLS, VERTICAL BUTTRESSES & VAULTED RIBBED CEILING ---
    g.fillBox(65, 0, -68, 68, 64, 64, M.FRAME_DEEP);
    g.fillBox(0, 0, -68, 68, 64, -64, M.FRAME_DARK);
    // Aft grand armored bulkhead portal & recessed strategic status display wall
    g.fillBox(0, 6, -63, 40, 44, -62, M.ARMOR_DARK_SLATE);
    g.fillBox(6, 14, -62, 34, 34, -61, M.FRAME_DEEP);
    g.fillBox(8, 16, -61, 32, 32, -61, M.GLASS_CYAN);
    g.fillBox(10, 22, -61, 28, 24, -60, M.HOLO_CYAN);
    g.fillBox(14, 26, -61, 24, 27, -60, M.HOLO_AMBER);
    g.fillBox(6, 14, -61, 34, 15, -60, M.METAL_GOLD);

    // 6 Monumental Chamfered Vault Cross-Arches spanning ceiling & side walls (z = -56..+56)
    for (let az = -56; az <= 56; az += 22) {
      // Sculpted stepped wall buttress pier
      g.fillBox(60, 0, az - 3, 66, 56, az + 3, M.ARMOR_DARK_SLATE);
      g.fillBox(58, 14, az - 2, 60, 52, az + 2, M.ARMOR_SLATE);
      g.fillBox(57, 16, az - 1, 58, 50, az + 1, M.METAL_GOLD);
      // Sweeping diagonal vault haunch to roof truss
      g.fillStrut([60, 44, az], [38, 60, az], 3, M.ARMOR_SLATE);
      // Overhead sculpted bridge ceiling beam across full 136-voxel width!
      g.fillBox(0, 57, az - 3, 46, 63, az + 3, M.FRAME_DARK);
      g.fillBox(0, 55, az - 1, 44, 56, az + 1, M.METAL_GOLD);
      // Deep recessed dark ceiling coffers with delicate indirect cove light strips!
      if (az < 45) {
        g.fillBox(14, 62, az + 5, 44, 64, az + 17, M.FRAME_DEEP);
        g.fillBox(22, 61, az + 10, 36, 62, az + 12, M.EMIT_BLUE_SOFT);
        // Subtle recessed wall louver bays between buttresses
        g.fillBox(63, 34, az + 5, 65, 48, az + 17, M.FRAME_DARK);
        g.fillBox(64, 40, az + 7, 65, 42, az + 15, M.EMIT_BLUE_SOFT);
      }
    }
    g.fillBox(0, 62, -68, 68, 64, 62, M.FRAME_DEEP);

    // --- MONUMENTAL SCULPTED PANORAMIC FORWARD VIEWPORT (z = +61 .. +68) ---
    // Low sloped armored sill with integrated tactical readouts + overhanging chamfered brow hood!
    g.fillBox(0, 0, 61, 66, 9, 68, M.ARMOR_DARK_SLATE);
    g.fillBox(0, 9, 60, 64, 11, 67, M.ARMOR_SLATE);
    g.fillBox(0, 10, 60, 62, 11, 61, M.METAL_GOLD);
    g.fillBox(0, 51, 59, 66, 64, 68, M.ARMOR_DARK_SLATE);
    g.fillBox(0, 49, 61, 64, 51, 67, M.METAL_GOLD);
    g.fillBox(0, 50, 59, 60, 52, 60, M.FRAME_DARK);
    // Tapered Sculpted Architectural Window Mullions (beveled bases & capitals, slender center -> wide space panorama!)
    for (const mx of [25, 50, 65]) {
      // Main slender structural rib
      g.fillBox(mx - 1, 10, 62, mx + 1, 51, 68, M.FRAME_DARK);
      g.fillBox(mx, 11, 61, mx, 50, 62, M.METAL_GOLD); // Razor-crisp 1-voxel gold inner bevel catch!
      // Stepped wider armored capital & base haunch
      g.fillBox(mx - 3, 10, 62, mx + 3, 16, 67, M.ARMOR_DARK_SLATE);
      g.fillBox(mx - 3, 45, 62, mx + 3, 51, 67, M.ARMOR_DARK_SLATE);
    }
    // Ultra-clear 1-voxel translucent viewport glass panes
    g.fillBox(0, 11, 65, 63, 49, 65, M.GLASS_CYAN);
    // Re-stamp mullions cleanly through glass
    for (const mx of [25, 50]) {
      g.fillBox(mx - 1, 10, 62, mx + 1, 51, 68, M.FRAME_DARK);
    }

    return g.buildMesh();
  }

  // Animated 3D Holographic Fleet Tactical Display hovering over Bridge Nexus
  function buildBridgeHologram() {
    const g = new VoxelGrid(false);
    // Crisp detailed glowing translucent voxel Flagship silhouette at center (z = -7..+11)
    g.fillBox(-2, 0, -7, 2, 1, 3, M.HOLO_CYAN);
    g.fillBox(-3, 0, 2, -2, 1, 11, M.HOLO_CYAN); // Bifurcated twin lance prow!
    g.fillBox(2, 0, 2, 3, 1, 11, M.HOLO_CYAN);
    g.fillBox(-5, 0, -4, 5, 0, 2, M.HOLO_CYAN);  // Outrigger wings!
    g.fillBox(-1, 2, -3, 1, 2, 2, M.HOLO_AMBER); // Crisp amber command citadel beacon!

    // Surrounding multi-layered 3D hologram escort formation blips!
    const escorts = [
      [-9, 2, 8], [9, 2, 8], [-12, -2, 2], [12, -2, 2],
      [-7, 3, -6], [7, 3, -6], [-14, 1, -8], [14, 1, -8],
      [-5, -3, 12], [5, -3, 12], [0, 4, 14], [-10, -1, 14], [10, -1, 14],
      [-15, 0, -1], [15, 0, -1], [-8, -2, -11], [8, -2, -11],
      [-12, 3, 6], [12, 3, 6], [-4, 1, -13], [4, 1, -13],
    ];
    for (const [ex, ey, ez] of escorts) {
      g.fillBox(ex, ey, ez - 1, ex, ey, ez + 1, M.HOLO_CYAN);
    }
    // Approaching Asteroid Cluster amber threat markers ahead!
    const targets = [
      [2, 2, 18], [-4, -1, 20], [6, 0, 21], [-2, 3, 22], [4, -2, 19],
    ];
    for (const [tx, ty, tz] of targets) {
      g.fillBox(tx, ty, tz, tx + 1, ty + 1, tz + 1, M.HOLO_AMBER);
    }
    // Twin concentric crisp tactical range rings & cardinal crosshair ticks!
    g.fillCylinderY(0, 4, -3, -3, 18, 17, M.HOLO_CYAN, 0.85);
    g.fillCylinderY(0, 4, -3, -3, 11, 10, M.HOLO_CYAN, 0.85);
    g.fillBox(-19, -3, 4, -16, -3, 4, M.HOLO_AMBER);
    g.fillBox( 16, -3, 4,  19, -3, 4, M.HOLO_AMBER);
    g.fillBox(0, -3, -15, 0, -3, -12, M.HOLO_AMBER);
    g.fillBox(0, -3,  20, 0, -3,  23, M.HOLO_AMBER);
    return g.buildMesh({ skipAO: true });
  }

  // =========================================================================
  // 2. MULTI-TIER POWER CORE ATRIUM (256 wide x 256 deep x 260 high)
  //    x: [-128, +128], y: [-130, +130], z: [-128, +128]
  // =========================================================================
  function buildPowerCoreAtrium() {
    const g = new VoxelGrid(true);

    // --- DEEP OBSIDIAN OCTAGONAL CATHEDRAL WALLS (r = 116..126, y = -130..+130) ---
    g.fillCylinderY(0, 0, -130, 130, 126, 118, M.FRAME_DEEP, 0.88);
    g.fillCylinderY(0, 0, -130, -124, 126, 0, M.FRAME_DEEP, 0.88);
    g.fillCylinderY(0, 0, 124, 130, 126, 0, M.FRAME_DEEP, 0.88);

    // Horizontal recessed structural wall ribs ringing the outer abyss every 20 voxels
    for (let wy = -110; wy <= 110; wy += 20) {
      g.fillCylinderY(0, 0, wy - 2, wy + 2, 119, 114, M.FRAME_DARK, 0.88);
    }

    // 8 Colossal Stepped Vertical Wall Buttress Columns rising full 260 voxels!
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.round(Math.cos(ang) * 111);
      const pz = Math.round(Math.sin(ang) * 111);
      if (px < -6) continue;
      g.fillBox(px - 9, -126, pz - 9, px + 9, 126, pz + 9, M.ARMOR_DARK_SLATE);
      // Stepped inner spine with golden flange trim & pulsing vertical cyan energy conduit!
      const mx = Math.round(Math.cos(ang) * 104);
      const mz = Math.round(Math.sin(ang) * 104);
      g.fillBox(mx - 4, -124, mz - 4, mx + 4, 124, mz + 4, M.FRAME_DARK);
      const ix = Math.round(Math.cos(ang) * 100);
      const iz = Math.round(Math.sin(ang) * 100);
      g.fillBox(ix - 1, -120, iz - 1, ix + 1, 120, iz + 1, M.EMIT_CYAN);
      // Warm amber horizontal calibration nodes every 40 voxels up each buttress!
      for (let ny = -80; ny <= 80; ny += 40) {
        g.fillBox(mx - 5, ny - 2, mz - 5, mx + 5, ny + 2, mz + 5, M.METAL_GOLD);
        g.fillBox(ix - 2, ny - 1, iz - 2, ix + 2, ny + 1, iz + 2, M.EMIT_AMBER);
      }
    }

    // --- 6 STACKED AIRY OCTAGONAL GALLERY PLATFORMS (y = -100, -60, -20, +20, +60, +100) ---
    // Wide 184-voxel open cathedral void around central core (r < 90 completely unobstructed!)
    const tierYs = [-100, -60, -20, 20, 60, 100];
    for (let ti = 0; ti < tierYs.length; ti++) {
      const ty = tierYs[ti];
      const rIn = ti % 2 === 0 ? 90 : 98;
      // Sculpted dark deck & stepped armored underside coffer
      g.fillCylinderY(0, 0, ty, ty + 3, 118, rIn, M.ARMOR_DARK_SLATE, 0.88);
      g.fillCylinderY(0, 0, ty + 2, ty + 3, 114, rIn + 3, M.BRIDGE_DECK, 0.88);
      g.fillCylinderY(0, 0, ty - 4, ty - 1, 118, rIn + 6, M.FRAME_DARK, 0.88);
      // Crisp champagne-gold deck rim & thin recessed under-deck cyan glow line
      g.fillCylinderY(0, 0, ty + 3, ty + 4, rIn + 2, rIn, M.METAL_GOLD, 0.88);
      g.fillCylinderY(0, 0, ty - 2, ty - 2, rIn + 7, rIn + 6, M.EMIT_CYAN, 0.88);
      // Translucent 1-voxel safety glass balustrade
      g.fillCylinderY(0, 0, ty + 4, ty + 7, rIn + 1, rIn, M.GLASS_CYAN, 0.88);

      // Cantilevered inward observation balconies with dark console pedestals & amber tips!
      for (let b = 0; b < 4; b++) {
        const ang = (b * Math.PI) / 2 + (ti % 2) * (Math.PI / 4);
        const bx = Math.round(Math.cos(ang) * (rIn - 3));
        const bz = Math.round(Math.sin(ang) * (rIn - 3));
        if (bx < -10) continue;
        g.fillBox(bx - 9, ty - 3, bz - 9, bx + 9, ty + 3, bz + 9, M.ARMOR_SLATE);
        g.fillBox(bx - 8, ty + 3, bz - 8, bx + 8, ty + 4, bz + 8, M.METAL_GOLD);
        g.fillBox(bx - 4, ty - 5, bz - 4, bx + 4, ty - 3, bz + 4, M.FRAME_DARK);
        const tipX = Math.round(Math.cos(ang) * (rIn - 11));
        const tipZ = Math.round(Math.sin(ang) * (rIn - 11));
        if (tipX >= -2) {
          g.fillBox(tipX - 2, ty, tipZ - 2, tipX + 2, ty + 2, tipZ + 2, M.EMIT_AMBER);
        }
      }
    }

    // --- 8 COLOSSAL SCULPTED RADIAL SUPPORT PYLONS SPANNING THE VOID ---
    const pylonConfigs = [
      { yOut: -96, yIn: -58, ang: 0.35 },
      { yOut: -96, yIn: -58, ang: -0.35 },
      { yOut: -20, yIn: -46, ang: 1.15 },
      { yOut: -20, yIn: -46, ang: -1.15 },
      { yOut: 20,  yIn: 46,  ang: 0.55 },
      { yOut: 20,  yIn: 46,  ang: -0.55 },
      { yOut: 96,  yIn: 58,  ang: 1.25 },
      { yOut: 96,  yIn: 58,  ang: -1.25 },
    ];
    for (const p of pylonConfigs) {
      const x0 = Math.round(Math.cos(p.ang) * 114);
      const z0 = Math.round(Math.sin(p.ang) * 114);
      const x1 = Math.round(Math.cos(p.ang) * 28);
      const z1 = Math.round(Math.sin(p.ang) * 28);
      // Heavy stepped dark armored girder beam + crisp top gold spine + bottom streaming cyan power conduit!
      g.fillStrut([x0, p.yOut, z0], [x1, p.yIn, z1], 4, M.ARMOR_DARK_SLATE);
      g.fillStrut([x0, p.yOut + 5, z0], [x1, p.yIn + 5, z1], 1, M.METAL_GOLD);
      g.fillStrut([x0, p.yOut - 5, z0], [x1, p.yIn - 5, z1], 1, M.EMIT_CYAN);
      // Sculpted mid-span collar coupling sleeve on each radial pylon!
      const mx = Math.round((x0 + x1) * 0.5), my = Math.round((p.yOut + p.yIn) * 0.5), mz = Math.round((z0 + z1) * 0.5);
      if (mx >= -4) {
        g.fillBox(mx - 6, my - 6, mz - 6, mx + 6, my + 6, mz + 6, M.FRAME_DARK);
        g.fillBox(mx - 7, my - 2, mz - 7, mx + 7, my + 2, mz + 7, M.METAL_GOLD);
      }
    }

    // --- TOWERING SCULPTED CENTRAL POWER CORE (y = -126 .. +126) ---
    // Monumental stepped octagonal upper & lower armored reactor containment crowns
    for (const sign of [-1, 1]) {
      const yA = sign > 0 ? 84 : -126, yB = sign > 0 ? 126 : -84;
      g.fillCylinderY(0, 0, yA, yB, 38, 18, M.ARMOR_DARK_SLATE, 0.88);
      g.fillCylinderY(0, 0, sign > 0 ? 80 : -92, sign > 0 ? 92 : -80, 41, 30, M.HULL_MID, 0.88);
      g.fillCylinderY(0, 0, sign > 0 ? 78 : -82, sign > 0 ? 82 : -78, 42, 35, M.METAL_GOLD, 0.88);
      g.fillCylinderY(0, 0, sign > 0 ? 74 : -78, sign > 0 ? 78 : -74, 34, 24, M.FRAME_DARK, 0.88);
      g.fillCylinderY(0, 0, sign > 0 ? 73 : -74, sign > 0 ? 74 : -73, 30, 26, M.EMIT_AMBER, 0.88);
    }

    // Blazing breathing & spiraling plasma inner core column (y = -95 .. +95, r = 12)
    g.fillCylinderY(0, 0, -95, 95, 12, 0, M.EMIT_CYAN_HOT, 0.80);
    // Stepped dark armored equatorial stabilizer baffles & glowing induction coils dividing the core into dramatic chambers!
    for (let cy = -64; cy <= 64; cy += 32) {
      g.fillCylinderY(0, 0, cy - 4, cy + 4, 24, 14, M.FRAME_DARK, 0.88);
      g.fillCylinderY(0, 0, cy - 2, cy + 2, 26, 23, M.METAL_GOLD, 0.88);
      g.fillCylinderY(0, 0, cy - 1, cy + 1, 20, 13, M.EMIT_CYAN, 0.80);
    }
    // Translucent 1-voxel crystal containment sheath around plasma column (r = 18..20)
    g.fillCylinderY(0, 0, -82, 82, 20, 18, M.GLASS_CORE, 0.88);

    // 6 Sculpted Fluted Armored Core Exoskeleton Ribs (with stepped brackets & amber clamping nodes!)
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 + Math.PI / 6;
      const rx = Math.round(Math.cos(ang) * 26);
      const rz = Math.round(Math.sin(ang) * 26);
      if (rx < -4) continue;
      g.fillBox(rx - 3, -90, rz - 3, rx + 3, 90, rz + 3, M.FRAME_DARK);
      g.fillBox(rx - 2, -84, rz - 2, rx + 2, 84, rz + 2, M.ARMOR_DARK_SLATE);
      const gx = Math.round(Math.cos(ang) * 29);
      const gz = Math.round(Math.sin(ang) * 29);
      g.fillBox(gx - 1, -80, gz - 1, gx + 1, 80, gz + 1, M.METAL_GOLD);
      for (let ky = -48; ky <= 48; ky += 32) {
        g.fillBox(rx - 4, ky - 3, rz - 4, rx + 4, ky + 3, rz + 4, M.ARMOR_SLATE);
        g.fillBox(gx - 1, ky - 1, gz - 1, gx + 1, ky + 1, gz + 1, M.EMIT_AMBER_HOT);
      }
    }

    return g.buildMesh();
  }

  // Ultra-Sleek Octagonal-Faceted Counter-Rotating Gimbal Ring (CRISP architectural lines, ZERO jagged picket-fence teeth!)
  function buildCoreRing(radius = 44, thick = 5, height = 7) {
    const g = new VoxelGrid(false);
    const h2 = Math.floor(height / 2);
    // Clean continuous dark octagonal structural inner guide rail
    g.fillCylinderY(0, 0, -1, 1, radius + 2, radius, M.FRAME_DARK, 0.96);
    g.fillCylinderY(0, 0, 0, 0, radius, radius - 1, M.EMIT_CYAN, 0.96);

    // 4 Crisp Stepped Octagonal Armored Arcs with generous open luminous windows between them!
    const segs = 4;
    for (let s = 0; s < segs; s++) {
      const a0 = -Math.PI + (s * 2 * Math.PI) / segs + 0.28;
      const a1 = -Math.PI + ((s + 1) * 2 * Math.PI) / segs - 0.28;
      // Sleek dark-slate armored core beam + refined chamfered gold edge rails (zero diagonal stripe noise!)
      g.fillCylinderY(0, 0, -h2 + 1, h2 - 1, radius + thick, radius + 1, M.ARMOR_DARK_SLATE, 0.96, a0, a1);
      g.fillCylinderY(0, 0, -h2, -h2, radius + thick - 1, radius + 2, M.ARMOR_SLATE, 0.96, a0, a1);
      g.fillCylinderY(0, 0,  h2,  h2, radius + thick - 1, radius + 2, M.ARMOR_SLATE, 0.96, a0, a1);
      g.fillCylinderY(0, 0, -1, 1, radius + thick + 1, radius + thick, M.ARMOR_SLATE, 0.96, a0, a1);
      g.fillCylinderY(0, 0,  h2,  h2, radius + thick - 1, radius + thick - 2, M.METAL_GOLD, 0.96, a0, a1);
      g.fillCylinderY(0, 0, -h2, -h2, radius + thick - 1, radius + thick - 2, M.METAL_GOLD, 0.96, a0, a1);
      // Sculpted dark armored end-cap nodes with focused amber inductor core!
      for (const ae of [a0, a1]) {
        const nx = Math.round(Math.cos(ae) * (radius + thick * 0.55));
        const nz = Math.round(Math.sin(ae) * (radius + thick * 0.55));
        g.fillBox(nx - 3, -h2 - 1, nz - 3, nx + 3, h2 + 1, nz + 3, M.FRAME_DARK);
        g.fillBox(nx - 2, -h2 - 2, nz - 2, nx + 2, -h2 - 1, nz + 2, M.METAL_GOLD);
        g.fillBox(nx - 2,  h2 + 1, nz - 2, nx + 2,  h2 + 2, nz + 2, M.METAL_GOLD);
        g.fillBox(nx - 1, -1, nz - 1, nx + 1, 1, nz + 1, M.EMIT_AMBER_HOT);
      }
    }
    return g.buildMesh();
  }

  // =========================================================================
  // 3. THROUGH-GOING SHUTTLE HANGAR (396 long x 132 wide x 76 high)
  //    x: [-66, +66], y: [-36, +40], z: [-198, +198] (+Z = Open Space Launch Mouth!)
  // =========================================================================
  function buildHangar() {
    const g = new VoxelGrid(true);

    // --- SCULPTED REFLECTIVE FLIGHT DECK FLOOR (y = -36 .. -31, z = -198 .. +198) ---
    g.fillBox(0, -36, -198, 66, -31, 198, M.BRIDGE_DECK);
    // Recessed central dark launch trench with subtle thin cyan centerline & gold rail curbs!
    g.fillBox(0, -31, -192, 4, -31, 192, M.FRAME_DEEP);
    g.fillBox(0, -31, -190, 1, -31, 190, M.EMIT_CYAN);    // Sleek 2-voxel wide runway centerline (NOT huge glare strip!)
    g.fillBox(19, -31, -192, 21, -31, 192, M.METAL_GOLD); // Crisp golden taxi lane curbs
    g.fillBox(26, -31, -192, 28, -31, 192, M.FRAME_DARK);
    for (let z = -184; z <= 184; z += 22) {
      // Rhythmic glowing amber runway chevron bars & recessed deck tie-down plates
      g.fillBox(7, -31, z, 15, -31, z + 2, M.EMIT_AMBER);
      g.fillBox(22, -31, z + 8, 32, -31, z + 11, M.ARMOR_DARK_SLATE);
      g.fillBox(2, -31, z + 10, 4, -31, z + 12, M.FRAME_DARK);
    }

    // --- 6 PAIRS OF MULTI-LEVEL RECESSED DOCKING ALCOVES & CONTROL GALLERIES (x = 34..66) ---
    g.fillBox(62, -36, -198, 66, 40, 198, M.FRAME_DEEP);
    // 7 Colossal Chamfered Dividing Buttress Piers (spacing = 60 voxels!)
    for (let p = 0; p <= 6; p++) {
      const pz = -186 + p * 60;
      // Heavy stepped dark armored pier with diagonal upper flying buttress!
      g.fillBox(35, -31, pz - 6, 63, 36, pz + 6, M.ARMOR_DARK_SLATE);
      g.fillBox(32, -31, pz - 4, 36, 26, pz + 4, M.ARMOR_SLATE);
      g.fillBox(31, -24, pz - 2, 33, 18, pz + 2, M.HULL_MID);
      g.fillBox(30, -28, pz - 1, 31, 22, pz + 1, M.METAL_GOLD);
      // Diagonal structural haunch bracing pier -> overhead gantry!
      g.fillStrut([34, 14, pz], [16, 28, pz], 3, M.FRAME_DARK);
      g.fillStrut([33, 13, pz], [15, 27, pz], 0, M.METAL_GOLD);
      // Subtle vertical amber bay marker bars tucked on pier flanks
      g.fillBox(33, -24, pz - 5, 34, -8, pz - 4, M.EMIT_AMBER);
      g.fillBox(33, -24, pz + 4, 34, -8, pz + 5, M.EMIT_AMBER);

      // Inside each docking alcove (between piers): detailed docking cradle + mid-level windowed control gallery!
      if (p < 6) {
        const az = pz + 30;
        // Lower armored shuttle landing cradle pad & glowing guide brackets
        g.fillBox(34, -31, az - 21, 60, -29, az + 21, M.FRAME_DARK);
        g.fillBox(36, -29, az - 19, 58, -29, az + 19, M.BRIDGE_DECK);
        g.fillBox(35, -29, az - 19, 36, -29, az + 19, M.EMIT_AMBER);
        g.fillBox(37, -29, az - 19, 56, -29, az - 18, M.EMIT_CYAN);
        g.fillBox(37, -29, az + 18, 56, -29, az + 19, M.EMIT_CYAN);
        // Back wall recessed industrial machinery & service ribbing (ZERO flat grey walls!)
        g.fillLouverX(62, -1, -24, -4, az - 18, az + 18, 6, M.FRAME_DARK, M.FRAME_DEEP, M.ARMOR_DARK_SLATE, M.EMIT_CYAN);

        // Mid-Level Cantilevered Hangar Control Gallery & Catwalk Balcony (y = +4 .. +20)!
        g.fillBox(44, 3, az - 24, 62, 6, az + 24, M.ARMOR_DARK_SLATE);
        g.fillBox(43, 5, az - 24, 45, 6, az + 24, M.METAL_GOLD);
        g.fillBox(43, 6, az - 22, 44, 9, az + 22, M.GLASS_CYAN); // Gallery balcony safety glass!
        // Recessed illuminated hangar flight-control observation window behind catwalk!
        g.fillBox(54, 7, az - 18, 62, 18, az + 18, M.FRAME_DARK);
        g.fillBox(56, 9, az - 15, 60, 15, az + 15, M.EMIT_BLUE_SOFT);
        g.fillBox(53, 9, az - 15, 54, 15, az + 15, M.GLASS_CYAN);
        for (let wz = az - 10; wz <= az + 10; wz += 10) {
          g.fillBox(52, 8, wz, 55, 16, wz + 1, M.FRAME_DARK); // Window mullions
        }
        // Upper alcove service ceiling with warm focused work-light bar
        g.fillBox(36, 20, az - 23, 62, 24, az + 23, M.FRAME_DARK);
        g.fillBox(44, 19, az - 12, 48, 20, az + 12, M.EMIT_WHITE_SOFT);
      }

      // --- MONUMENTAL OPEN-LATTICE OVERHEAD SPANNING BRIDGE GANTRIES (y = +22 .. +38) ---
      g.fillBox(0, 22, pz - 5, 62, 34, pz + 5, M.FRAME_DARK);
      // Carve true open architectural truss bays right through each overhead bridge!
      g.carveBox(6, 25, pz - 6, 26, 31, pz + 6);
      g.carveBox(32, 25, pz - 6, 48, 31, pz + 6);
      // Diagonal truss webbing inside the carved bridge windows!
      g.fillStrut([6, 25, pz], [16, 31, pz], 1, M.ARMOR_SLATE);
      g.fillStrut([16, 31, pz], [26, 25, pz], 1, M.ARMOR_SLATE);
      g.fillStrut([32, 25, pz], [40, 31, pz], 1, M.ARMOR_SLATE);
      g.fillStrut([40, 31, pz], [48, 25, pz], 1, M.ARMOR_SLATE);
      // Crisp lower golden crane track & warm focused work-beacon lamps
      g.fillBox(0, 21, pz - 2, 38, 22, pz + 2, M.METAL_GOLD);
      g.fillBox(12, 20, pz - 1, 20, 21, pz + 1, M.EMIT_AMBER);
      g.fillBox(0, 23, pz + 5, 28, 26, pz + 5, M.GLASS_CYAN);
    }

    // Dark vaulted hangar ceiling roof trusses & longitudinal central crane spine (y = +34..+40)
    g.fillBox(0, 36, -198, 66, 40, 198, M.FRAME_DEEP);
    g.fillBox(0, 32, -198, 7, 36, 198, M.FRAME_DARK);
    g.fillBox(18, 33, -198, 22, 36, 198, M.ARMOR_DARK_SLATE);
    g.fillBox(3, 31, -190, 4, 32, 190, M.EMIT_CYAN);

    // --- SECOND INTERIOR ARMORED BLAST-DOOR PORTAL GATE (z = -66) ---
    // Sculpted chamfered armored bulkhead frame (NO plain flat grey wall slabs!)
    g.fillBox(26, -31, -73, 64, 36, -59, M.ARMOR_DARK_SLATE);
    g.fillBox(0, 15, -73, 64, 36, -59, M.ARMOR_DARK_SLATE);
    // Stepped vertical & horizontal rib relief across the gate bulkhead faces!
    for (let rx = 32; rx <= 56; rx += 8) {
      g.fillBox(rx, -28, -74, rx + 3, 18, -58, M.FRAME_DARK);
    }
    g.fillBox(26, -10, -75, 60, -6, -57, M.ARMOR_SLATE);
    g.fillBox(26,   6, -75, 60, 10, -57, M.ARMOR_SLATE);
    // Angled upper portal corner haunches + golden armored jamb & glowing docking strip!
    g.fillStrut([25, 4, -66], [14, 15, -66], 3, M.FRAME_DARK);
    g.fillBox(24, -31, -71, 27, 16, -61, M.METAL_GOLD);
    g.fillBox(0, 14, -71, 27, 16, -61, M.METAL_GOLD);
    g.fillBox(25, -24, -66, 26, 12, -65, M.EMIT_CYAN);

    // --- DEEP MULTI-LAYERED FAR-END SECONDARY CHAMBER (z = -198 .. -162) ---
    // Replaces flat glowing blue wall with receding dark silhouetted cathedral bay & layered light!
    g.fillBox(0, -36, -198, 66, 40, -193, M.FRAME_DEEP);
    // Recessed dark secondary chamber portal archway at z = -172
    g.fillBox(28, -31, -176, 62, 34, -168, M.FRAME_DARK);
    g.fillBox(0, 16, -176, 62, 34, -168, M.FRAME_DARK);
    g.fillBox(26, -30, -174, 28, 17, -170, M.METAL_GOLD);
    g.fillBox(0, 15, -174, 28, 17, -170, M.METAL_GOLD);
    // Recessed atmospheric backlight slots behind dark silhouetted vertical columns & cross-beams!
    g.fillBox(0, -24, -193, 28, 16, -191, M.EMIT_BLUE_SOFT);
    g.fillBox(0, -24, -189, 28, 16, -189, M.GLASS_CYAN);
    for (const cx of [8, 18, 27]) {
      g.fillBox(cx - 2, -31, -190, cx + 2, 22, -184, M.FRAME_DARK);
    }
    g.fillBox(0, -4, -189, 28, 0, -185, M.FRAME_DARK);
    g.fillBox(0, 8, -189, 28, 11, -185, M.FRAME_DARK);

    // --- FORWARD GRAND LAUNCH MOUTH FRAME (z = +184 .. +198, wide open to live space!) ---
    g.fillBox(44, -36, 184, 66, 40, 198, M.HULL_MID);
    g.fillBox(0, 26, 184, 66, 40, 198, M.HULL_MID);
    g.fillBox(42, -31, 190, 45, 27, 199, M.METAL_GOLD);
    g.fillBox(0, 24, 190, 44, 27, 199, M.METAL_GOLD);
    g.fillBox(43, -28, 195, 44, 22, 197, M.EMIT_AMBER_HOT);

    return g.buildMesh();
  }

  // Animated Abstract Mechanical Maintenance Rig (strictly non-humanoid overhead gantry crane!)
  function buildHangarRig() {
    const g = new VoxelGrid(false);
    g.fillBox(-6, 0, -7, 6, 4, 7, M.ARMOR_DARK_SLATE);
    g.fillBox(-5, -1, -5, 5, 0, 5, M.METAL_GOLD);
    // Twin angled hydraulic telescoping struts
    g.fillBox(-4, -14, -2, -2, 0, 2, M.FRAME_DARK);
    g.fillBox( 2, -14, -2,  4, 0, 2, M.FRAME_DARK);
    g.fillBox(-3, -12, -1,  3, -10, 1, M.METAL_STEEL);
    // Lower cantilevered scanner & geometric magnetic docking yoke
    g.fillBox(-10, -18, -3, 10, -13, 3, M.ARMOR_SLATE);
    g.fillBox(-9, -19, -1, 9, -18, 1, M.EMIT_AMBER_HOT);
    g.fillBox(-12, -17, -2, -10, -12, 2, M.METAL_STEEL);
    g.fillBox( 10, -17, -2,  12, -12, 2, M.METAL_STEEL);
    return g.buildMesh();
  }

  // =========================================================================
  // 4. ENERGY LOADING & CONDUIT CORRIDOR (360 long x 112 wide x 78 high)
  //    x: [-56, +56], y: [-39, +39], z: [-180, +180] (+Z = Sculpted Luminous Discharge Cavity!)
  // =========================================================================
  function buildConduitCorridor() {
    const g = new VoxelGrid(true);

    // Deep dark obsidian outer hull envelope (dramatic high-contrast backdrop for blazing energy cartridges!)
    g.fillBox(52, -39, -180, 56, 39, 156, M.FRAME_DEEP);
    g.fillBox(0, -39, -180, 56, -34, 160, M.FRAME_DEEP);
    g.fillBox(0, 34, -180, 56, 39, 160, M.FRAME_DEEP);
    g.fillBox(0, -39, -180, 56, 39, -176, M.FRAME_DEEP);

    // --- CENTRAL LOWER & UPPER ACCELERATOR CONDUIT SPINE CHANNELS (z = -176 .. +158) ---
    g.fillBox(0, -34, -176, 15, -28, 158, M.ARMOR_DARK_SLATE);
    g.fillBox(0, -28, -176, 3, -27, 158, M.EMIT_CYAN);
    g.fillBox(13, -28, -176, 15, -26, 158, M.METAL_GOLD);
    g.fillBox(0, 26, -176, 13, 34, 158, M.ARMOR_DARK_SLATE);
    g.fillBox(0, 25, -176, 3, 26, 158, M.EMIT_CYAN);
    g.fillBox(11, 26, -176, 13, 27, 158, M.METAL_GOLD);

    // --- 7 MONUMENTAL SCULPTED OCTAGONAL ARCHITECTURAL FRAME SPANS & CAPACITOR MONOLITHS ---
    for (let i = 0; i < 7; i++) {
      const fz = -152 + i * 50;
      // Colossal dark-sculpted stepped outer structural vault arch!
      g.fillBox(35, -34, fz - 6, 54, 34, fz + 6, M.ARMOR_DARK_SLATE);
      g.fillBox(31, -34, fz - 4, 36, 34, fz + 4, M.ARMOR_SLATE);
      g.fillBox(37, -26, fz - 2, 46, 26, fz + 2, M.HULL_MID);
      // Sweeping diagonal octagonal upper & lower frame haunches!
      g.fillStrut([35,  20, fz], [14,  34, fz], 4, M.ARMOR_DARK_SLATE);
      g.fillStrut([35, -20, fz], [14, -34, fz], 4, M.ARMOR_DARK_SLATE);
      g.fillStrut([33,  19, fz], [14,  32, fz], 1, M.METAL_GOLD);
      g.fillStrut([33, -19, fz], [14, -32, fz], 1, M.METAL_GOLD);
      // Crisp champagne-gold inner flange & thin vertical flowing cyan conduit groove
      g.fillBox(30, -24, fz - 1, 31, 24, fz + 1, M.METAL_GOLD);
      g.fillBox(33, -22, fz - 5, 34, 22, fz - 5, M.EMIT_CYAN);
      g.fillBox(33, -22, fz + 5, 34, 22, fz + 5, M.EMIT_CYAN);

      // Suspended thin chamfered octagonal magnetic focusing ring cantilevered from each frame!
      g.fillCylinderZ(0, 0, fz - 2, fz + 2, 27, 23, M.FRAME_DARK, 0.90);
      g.fillCylinderZ(0, 0, fz - 1, fz + 1, 24, 23, M.METAL_GOLD, 0.90);
      g.fillCylinderZ(0, 0, fz - 1, fz + 1, 23, 22, M.EMIT_CYAN, 0.90);
      // Clean wide central camera fly-through opening!
      g.carveBox(0, -19, fz - 3, 19, 19, fz + 3);

      // Between frames: Recessed Multi-Story Capacitor Monolith Towers & 4 Precision Slotted Rails!
      if (i < 6) {
        const mz = fz + 25;
        g.fillBox(40, -32, mz - 16, 53, 32, mz + 16, M.FRAME_DARK);
        // Sculpted dark armored vertical cooling ribs framing a recessed translucent cyan plasma core!
        g.fillBox(38, -24, mz - 10, 41, 24, mz + 10, M.FRAME_DEEP);
        g.fillBox(39, -20, mz - 4, 40, 20, mz + 4, M.EMIT_CYAN);
        g.fillBox(37, -20, mz - 6, 38, 20, mz + 6, M.GLASS_CYAN);
        for (let ry = -16; ry <= 16; ry += 8) {
          g.fillBox(37, ry, mz - 11, 41, ry + 1, mz + 11, M.ARMOR_DARK_SLATE);
        }
        // 4 Precision Brushed-Steel Slotted Conveyor Rails carrying batches of Energy Cartridges!
        for (const ry of [-16, 15]) {
          g.fillBox(25, ry - 2, mz - 22, 35, ry + 2, mz + 22, M.FRAME_DARK);
          g.fillBox(24, ry - 1, mz - 22, 26, ry + 1, mz + 22, M.METAL_STEEL);
          g.fillBox(28, ry + 2, mz - 20, 31, ry + 2, mz + 20, M.EMIT_AMBER);
        }
      }
    }

    // --- FAR-END WIDER SCULPTED LUMINOUS DISCHARGE CAVITY (z = +154 .. +212) ---
    // Receding concentric dark armored octagonal iris rings + radial stator vanes + focused electric-cyan plasma heart!
    // (ZERO flat blown-out white blob — every dark stepped ring & stator vane stays razor sharp!)
    g.fillCylinderZ(0, 0, 154, 210, 58, 46, M.FRAME_DARK, 0.90);
    g.fillCylinderZ(0, 0, 158, 166, 46, 35, M.ARMOR_DARK_SLATE, 0.90);
    g.fillCylinderZ(0, 0, 166, 170, 40, 35, M.METAL_GOLD, 0.90);
    g.fillCylinderZ(0, 0, 174, 181, 44, 30, M.FRAME_DARK, 0.90);
    g.fillCylinderZ(0, 0, 175, 178, 32, 30, M.EMIT_CYAN, 0.90);
    g.fillCylinderZ(0, 0, 184, 191, 38, 24, M.ARMOR_DARK_SLATE, 0.90);
    g.fillCylinderZ(0, 0, 185, 188, 26, 23, M.METAL_GOLD, 0.90);
    // Deep recessed obsidian chamber backing + layered iris aperture + rich cyan focal pupil!
    g.fillCylinderZ(0, 0, 202, 212, 52, 0, M.FRAME_DEEP, 0.90);
    g.fillCylinderZ(0, 0, 194, 200, 24, 16, M.GLASS_CORE, 0.90);
    g.fillCylinderZ(0, 0, 196, 199, 16, 14, M.EMIT_AMBER, 0.90);
    g.fillCylinderZ(0, 0, 198, 202, 10, 0, M.EMIT_CYAN_HOT, 0.85);
    // 6 Radial dark armored magnetic stator vanes framing the discharge core!
    g.fillBox(10, -3, 188, 38, 3, 200, M.FRAME_DARK);
    g.fillBox(12, -1, 187, 34, 1, 189, M.METAL_GOLD);
    g.fillBox(0, 10, 188, 3, 38, 200, M.FRAME_DARK);
    g.fillBox(0, -38, 188, 3, -10, 200, M.FRAME_DARK);
    g.fillStrut([9, 9, 192], [30, 30, 194], 2, M.FRAME_DARK);
    g.fillStrut([9, -9, 192], [30, -30, 194], 2, M.FRAME_DARK);

    return g.buildMesh();
  }

  // Animated Advancing Crystalline Voxel Energy Cartridge (glides in glowing batches down 4 rails!)
  function buildEnergyBlock() {
    const g = new VoxelGrid(false);
    // Heavy dark armored magnetic end-caps with gold locking collars
    g.fillBox(-4, -4, -10, 4, 4, -6, M.FRAME_DARK);
    g.fillBox(-4, -4,  6, 4, 4, 10, M.FRAME_DARK);
    g.fillBox(-5, -2, -9, 5, 2, -7, M.METAL_GOLD);
    g.fillBox(-5, -2,  7, 5, 2,  9, M.METAL_GOLD);
    // Dark longitudinal containment cage corner rods
    for (const sx of [-4, 4]) {
      for (const sy of [-4, 4]) {
        g.fillBox(sx, sy, -6, sx, sy, 6, M.ARMOR_DARK_SLATE);
      }
    }
    // Blazing crystalline cyan plasma core wrapped in translucent 1-voxel glass!
    g.fillBox(-3, -3, -6, 3, 3, 6, M.GLASS_CORE);
    g.fillBox(-2, -2, -5, 2, 2, 5, M.EMIT_CYAN_HOT);
    return g.buildMesh({ skipAO: true });
  }

  // Intricate Non-Humanoid Abstract Magnetic Focusing Clamp Arm (replaces plain blue blocks!)
  function buildConduitClamp() {
    const g = new VoxelGrid(false);
    // Heavy beveled dark-slate & obsidian mechanical housing
    g.fillBox(-4, -11, -5, 6, 11, 5, M.FRAME_DARK);
    g.fillBox(-6, -9, -4, -3, 9, 4, M.ARMOR_DARK_SLATE);
    // Sculpted split upper/lower emitter fork jaws (echoing fleet's split-lance motif!)
    g.fillBox(-11, 3, -3, -5, 8, 3, M.ARMOR_SLATE);
    g.fillBox(-11, -8, -3, -5, -3, 3, M.ARMOR_SLATE);
    g.fillBox(-12, 4, -2, -10, 7, 2, M.METAL_GOLD);
    g.fillBox(-12, -7, -2, -10, -4, 2, M.METAL_GOLD);
    // Recessed central magnetic emitter tip glowing warm amber-gold!
    g.fillBox(-9, -2, -2, -5, 2, 2, M.FRAME_DEEP);
    g.fillBox(-10, -1, -1, -8, 1, 1, M.EMIT_AMBER_HOT);
    // Brushed-steel twin hydraulic guide pistons retracting into corridor wall
    g.fillBox(6, -8, -2, 20, -5, 2, M.METAL_STEEL);
    g.fillBox(6,  5, -2, 20,  8, 2, M.METAL_STEEL);
    g.fillBox(6, -2, -1, 18,  2, 1, M.FRAME_DARK);
    return g.buildMesh();
  }

  App.InteriorModels = {
    buildAll() {
      const t0 = performance.now();
      const bridge = buildBridge();
      const bridgeHologram = buildBridgeHologram();
      const coreAtrium = buildPowerCoreAtrium();
      const coreRingA = buildCoreRing(39, 5, 6);
      const coreRingB = buildCoreRing(47, 5, 7);
      const coreRingC = buildCoreRing(32, 4, 5);
      const hangar = buildHangar();
      const hangarRig = buildHangarRig();
      const corridor = buildConduitCorridor();
      const energyBlock = buildEnergyBlock();
      const conduitClamp = buildConduitClamp();
      const dt = (performance.now() - t0).toFixed(1);
      console.log(`[InteriorModels] Built in ${dt}ms`, {
        bridge: bridge.stats,
        coreAtrium: coreAtrium.stats,
        hangar: hangar.stats,
        corridor: corridor.stats,
      });
      return {
        bridge,
        bridgeHologram,
        coreAtrium,
        coreRingA,
        coreRingB,
        coreRingC,
        hangar,
        hangarRig,
        corridor,
        energyBlock,
        conduitClamp,
      };
    },
  };
})(window.App);
