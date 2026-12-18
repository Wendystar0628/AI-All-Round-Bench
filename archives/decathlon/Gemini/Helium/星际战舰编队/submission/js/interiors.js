(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const { VoxelGrid } = App.Voxel;
  const { MAT } = App.Palette;
  const { hash3 } = App.Math;

  /**
   * 1. COMMAND BRIDGE HALL (宽阔的舰桥)
   * Approx dimensions: 136 wide (X: -68..+68) x 136 deep (Z: -68..+68) x 62 tall (Y: -8..+54)
   * Open panoramic forward viewport at Z = +65..+68 shows the LIVE cosmic armada outside!
   */
  function buildBridge() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    // ---------------------------------------------------------
    // Main vaulted floor & deep recessed glowing conduit trenches
    // ---------------------------------------------------------
    for (let z = -68; z <= 66; z++) {
      const halfW = z > 18 ? Math.round(68 - (z - 18) * 0.24) : 68;
      // Floor slab
      g.box(0, -4, z, halfW, -1, z, MAT.SLATE_FLOOR);
      // Recessed glowing central amber spine trench leading straight to Command Dais & window!
      if (z > -62 && z < 60) {
        g.box(0, -3, z, 3, -1, z, MAT.OBS_DEEP);
        if ((z % 6) < 4) g.box(1, -2, z, 2, -2, z, MAT.EMIS_AMBER_SOFT);
        g.box(0, -1, z, 4, -1, z, MAT.GLASS_BLUE);
      }
      // Subtle floor tile ribs & side platform steps
      if (z % 16 === 0) {
        g.box(0, -1, z, halfW, -1, z, MAT.OBS_RIB);
      }
      // Outer angled ceramic hull side walls
      g.box(halfW - 2, -4, z, halfW + 2, 52, z, MAT.ARMOR_PANEL_DARK);
      if (z % 22 < 6) {
        // Massive stepped inward-cantilevered ceiling arch buttresses
        g.box(halfW - 14, -1, z, halfW, 50, z + 1, MAT.OBS_DARK);
        g.box(halfW - 11, 22, z, halfW - 3, 46, z + 1, MAT.ARMOR_MAIN);
        g.box(halfW - 15, 16, z, halfW - 12, 34, z + 1, MAT.BRONZE_DARK);
        // Sweeping overhead cross-span arched truss beam across entire hall!
        const archY = Math.round(44 + 8 * Math.sin((1 - Math.abs(z) / 72) * 0.6 + 0.5));
        g.box(0, archY, z, halfW - 8, 52, z + 1, MAT.OBS_RIB);
        g.box(0, archY - 2, z, halfW - 16, archY, z + 1, MAT.ARMOR_MAIN);
        if (z % 44 < 6) {
          g.box(14, archY - 3, z, 36, archY - 2, z + 1, MAT.EMIS_WHITE_WARM);
        }
      } else {
        // Deep recessed coffered ceiling dark bays above the arches
        g.box(0, 50, z, halfW, 54, z, MAT.OBS_DEEP);
        if (z % 22 === 12) {
          g.box(12, 49, z, halfW - 18, 50, z + 1, MAT.EMIS_CYAN_SOFT);
        }
      }
    }

    // Rear bulkhead wall (Z = -68) with monumental tiered emblem arch & glowing corridor doors
    g.box(0, -4, -69, 68, 54, -66, MAT.OBS_DARK);
    g.box(0, 4, -66, 52, 42, -64, MAT.ARMOR_PANEL_DARK);
    g.box(0, 0, -65, 16, 20, -63, MAT.OBS_DEEP);
    g.box(0, 1, -64, 12, 16, -63, MAT.EMIS_AMBER_SOFT);
    g.box(16, 0, -65, 22, 24, -63, MAT.BRONZE);

    // ---------------------------------------------------------
    // TOWERING PANORAMIC FORWARD VIEWPORT (Z = +64 .. +68)
    // Open sky-void framed by dramatic split-cantilevered mullions!
    // ---------------------------------------------------------
    // Lower armored prow coaming sill
    g.box(0, -4, 62, 58, 4, 68, MAT.OBS_DARK);
    g.box(0, 4, 61, 56, 6, 67, MAT.ARMOR_MAIN);
    g.box(0, 6, 62, 55, 7, 65, MAT.BRONZE);
    g.box(0, 5, 60, 52, 6, 60, MAT.EMIS_CYAN_SOFT);
    // Upper cantilevered brow overhang
    g.box(0, 42, 60, 60, 54, 68, MAT.OBS_DARK);
    g.box(0, 39, 61, 58, 43, 66, MAT.ARMOR_MAIN);
    g.box(0, 38, 62, 52, 39, 64, MAT.BRONZE_DARK);
    // Oblique stepped window mullions (leaves HUGE crystal-clear cosmic view open!)
    const mullionXs = [22, 46];
    for (const mx of mullionXs) {
      g.beam3([mx, 5, 65], [mx + 6, 40, 64], 2.0, MAT.OBS_RIB);
      g.beam3([mx, 5, 64], [mx + 5, 40, 63], 0.9, MAT.BRONZE_DARK);
    }

    // ---------------------------------------------------------
    // CENTRAL TIERED COMMAND DAIS (Z = +4 .. +26)
    // Centerpiece beneath floating 3D holographic fleet projection!
    // ---------------------------------------------------------
    g.cylY(0, 14, 0, 2, 20, 20, MAT.OBS_DARK);
    g.cylY(0, 14, 2, 4, 17, 17, MAT.ARMOR_MAIN);
    g.cylY(0, 14, 4, 5, 14, 14, MAT.BRONZE);
    g.cylY(0, 14, 5, 6, 11, 11, MAT.OBS_DEEP);
    // Glowing holoprojector well ring
    g.cylY(0, 14, 5, 6, 9, 9, MAT.EMIS_CONSOLE_CYAN, 6, 6);
    g.cylY(0, 14, 4, 6, 3, 3, MAT.EMIS_AMBER_CORE);
    // Access ramp steps leading from rear onto dais
    for (let s = 0; s < 4; s++) {
      g.box(0, s, -12 + s * 3, 7 - Math.floor(s * 0.5), s, -9 + s * 3, MAT.SLATE_TECH);
    }
    // Floating overhead architectural sensor halo ring framing the hologram
    g.cylY(0, 14, 34, 37, 22, 22, MAT.OBS_RIB, 18, 18);
    g.cylY(0, 14, 33, 34, 20, 20, MAT.BRONZE, 19, 19);
    g.cylY(0, 14, 33, 34, 18, 18, MAT.EMIS_CYAN_SOFT, 17, 17);
    // Thin vertical suspension struts holding halo ring up to ceiling arch
    g.box(19, 36, 13, 21, 50, 15, MAT.OBS_DARK);

    // ---------------------------------------------------------
    // MULTI-TIERED SIDE CONTROL GALLERIES & CONSOLE BANKS
    // (Zero crew/humanoids — pure sleek architectural consoles & floating displays!)
    // ---------------------------------------------------------
    // Mid Mezzanine Gallery Deck (Y = 12) + Upper Command Balcony (Y = 26)
    for (let z = -54; z <= 44; z++) {
      // Mid deck cantilevered inward over lower pit
      const midIn = z > 18 ? 40 : 34;
      const upIn = 46;
      g.box(midIn, 11, z, 66, 13, z, MAT.ARMOR_MID);
      g.box(midIn - 1, 13, z, midIn, 15, z, MAT.OBS_RIB);
      if (z % 14 < 8) g.box(midIn - 1, 11, z, midIn - 1, 12, z, MAT.EMIS_AMBER_SOFT);
      // Upper balcony
      g.box(upIn, 25, z, 66, 27, z, MAT.ARMOR_MAIN);
      g.box(upIn - 1, 27, z, upIn, 29, z, MAT.BRONZE_DARK);
      if (z % 12 < 7) g.box(upIn - 1, 25, z, upIn - 1, 26, z, MAT.EMIS_CYAN_SOFT);
    }

    // Console clusters arranged along lower floor, mezzanine, AND upper balcony!
    function placeConsole(x, y, z, angleOut, amber) {
      g.box(x, y, z - 4, x + 5, y + 3, z + 4, MAT.OBS_DARK);
      g.box(x - 1, y + 3, z - 5, x + 5, y + 5, z + 5, MAT.ARMOR_MAIN);
      // Glowing sloped readout screen
      g.box(x - 1, y + 4, z - 3, x + 1, y + 5, z + 3, amber ? MAT.EMIS_CONSOLE_AMBER : MAT.EMIS_CONSOLE_CYAN);
      // Floating holo-display frame rising behind console (pure geometric voxel frame!)
      g.box(x + 2, y + 7, z - 5, x + 2, y + 12, z + 5, MAT.HOLO_VOXEL);
      g.box(x + 2, y + 12, z - 5, x + 3, y + 13, z + 5, MAT.BRONZE_DARK);
      if (angleOut) g.box(x + 3, y + 7, z - 1, x + 4, y + 12, z + 1, MAT.OBS_RIB);
    }

    // Lower forward & flanking consoles (creates stunning foreground parallax silhouettes!)
    placeConsole(22, 0, 38, true, false);
    placeConsole(28, 0, 18, true, true);
    placeConsole(28, 0, -6, true, false);
    placeConsole(26, 0, -30, true, true);
    // Mezzanine console rows
    placeConsole(40, 13, 30, true, true);
    placeConsole(42, 13, 6, true, false);
    placeConsole(42, 13, -18, true, true);
    placeConsole(42, 13, -40, true, false);
    // Upper balcony console rows
    placeConsole(52, 27, 20, false, false);
    placeConsole(52, 27, -8, false, true);
    placeConsole(52, 27, -34, false, false);

    // Tall freestanding diagnostic obelisks framing foreground/midground!
    for (const tz of [-22, 28]) {
      g.box(32, 0, tz - 2, 35, 34, tz + 2, MAT.OBS_RIB);
      g.box(31, 6, tz - 1, 31, 24, tz + 1, MAT.EMIS_AMBER_SOFT);
    }

    // Subtle glowing floor docking chevron dots marching into dais
    for (let z = -34; z <= 48; z += 12) {
      g.box(10, 0, z, 11, 0, z + 2, MAT.EMIS_AMBER_SOFT);
    }
    // Floating overhead architectural diagnostic holo-plates framing Command Dais (widened clear of halo ring!)
    for (let fz = -2; fz <= 30; fz += 16) {
      g.box(22, 24, fz, 31, 24, fz + 8, MAT.BRONZE_DARK);
      g.box(23, 23, fz + 1, 30, 23, fz + 7, MAT.HOLO_VOXEL);
    }

    return {
      meshData: g.buildMesh(),
      holoAnchor: [0, 16, 14],
      windowZ: 66
    };
  }

  /**
   * 2. POWER CORE ATRIUM (动力核心中庭)
   * Monumental vertical hollow cylinder-octagon: ~256 wide x 256 tall x 256 deep!
   * 5 staggered cantilevered annular galleries, 8 huge radial bridge-struts,
   * breathing solar-amber voxel reactor core + 3 counter-rotating gimbal rings!
   */
  function buildPowerCoreAtrium() {
    const outer = new VoxelGrid();
    outer.mirrorX = true;

    const R = 122; // inner wall radius ~114..122 -> diameter ~244..256 voxels!
    // Outer enclosing faceted octagonal atrium shaft (Y = -126 .. +126)
    for (let y = -126; y <= 126; y += 2) {
      const isBand = ((y + 140) % 48) < 6;
      const isGlowRing = ((y + 140) % 48) === 24;
      for (let ang = 0; ang <= 180; ang += 1.4) {
        const rad = ang * Math.PI / 180;
        const px = Math.round(Math.sin(rad) * R);
        const pz = Math.round(Math.cos(rad) * R);
        if (px < 0) continue;
        // Ribbed faceted recess modulation
        const rib = ((Math.round(ang) % 45) < 6);
        const mat = rib
          ? MAT.OBS_DARK
          : isBand
            ? MAT.ARMOR_MID
            : isGlowRing
              ? MAT.EMIS_AMBER_SOFT
              : (hash3(Math.floor(px / 12), Math.floor(y / 12), Math.floor(pz / 12), 42) > 0.7 ? MAT.ARMOR_PANEL_DARK : MAT.OBS_DEEP);
        outer.box(px, y, pz, px + 3, y + 1, pz + 3, mat);
        // Protruding vertical structural pilasters every 45 degrees
        if ((Math.round(ang) % 45) < 3) {
          const ix = Math.round(Math.sin(rad) * (R - 14));
          const iz = Math.round(Math.cos(rad) * (R - 14));
          outer.box(Math.min(px, ix), y, Math.min(pz, iz), Math.max(px, ix), y + 1, Math.max(pz, iz), (y % 24 < 4) ? MAT.BRONZE_DARK : MAT.OBS_RIB);
          if ((y % 18) < 8) {
            const gx = Math.round(Math.sin(rad) * (R - 16));
            const gz = Math.round(Math.cos(rad) * (R - 16));
            outer.box(gx, y, gz, gx + 1, y + 1, gz + 1, MAT.EMIS_AMBER_CORE);
          }
        }
      }
    }

    // Top crown dome & bottom abyss containment pit (keeps tall shaft dramatically enclosed!)
    outer.cylY(0, 0, 122, 128, R + 6, R + 6, MAT.OBS_DEEP);
    outer.cylY(0, 0, 118, 122, 72, 72, MAT.ARMOR_PANEL_DARK, 34, 34);
    outer.cylY(0, 0, 118, 121, 34, 34, MAT.EMIS_AMBER_CORE);
    outer.cylY(0, 0, -128, -122, R + 6, R + 6, MAT.OBS_DEEP);
    outer.cylY(0, 0, -122, -118, 76, 76, MAT.SLATE_FLOOR, 36, 36);
    outer.cylY(0, 0, -121, -118, 36, 36, MAT.EMIS_AMBER_CORE);

    // 5 Staggered Cantilevered Annular Gallery Platforms (vast open air gap around core & gimbal rings!)
    const galleryYs = [-88, -44, 0, 44, 88];
    for (let gi = 0; gi < galleryYs.length; gi++) {
      const gy = galleryYs[gi];
      const innerR = (gi % 2 === 0) ? 98 : 104;
      const outerR = R - 2;
      outer.cylY(0, 0, gy - 4, gy, outerR, outerR, MAT.OBS_DARK, innerR, innerR);
      outer.cylY(0, 0, gy, gy + 1, outerR, outerR, MAT.SLATE_FLOOR, innerR, innerR);
      outer.cylY(0, 0, gy - 2, gy + 1, innerR + 3, innerR + 3, MAT.ARMOR_MAIN, innerR - 1, innerR - 1);
      outer.cylY(0, 0, gy + 1, gy + 3, innerR + 1, innerR + 1, MAT.BRONZE, innerR - 1, innerR - 1);
      // Warm amber walkway beacon edge ring!
      outer.cylY(0, 0, gy - 4, gy - 3, innerR + 2, innerR + 2, MAT.EMIS_AMBER_SOFT, innerR, innerR);
    }

    // 8 Colossal Radial Bridge-Struts connecting perimeter shaft to central core cradle!
    const strutYs = [-66, -18, 30, 74];
    for (let si = 0; si < strutYs.length; si++) {
      const sy = strutYs[si];
      const phaseAng = (si % 2) * (Math.PI / 4);
      for (let k = 0; k < 4; k++) {
        const a = phaseAng + k * (Math.PI / 2);
        const sx = Math.sin(a), sz = Math.cos(a);
        const pWall = [sx * (R - 2), sy + (si % 2 === 0 ? 8 : -8), sz * (R - 2)];
        const pCore = [sx * 40, sy, sz * 40];
        outer.beam3(pWall, pCore, 4.5, MAT.OBS_RIB);
        // Illuminated amber energy conduit piping along top/bottom of strut!
        outer.beam3([pWall[0], pWall[1] + 5, pWall[2]], [pCore[0], pCore[1] + 5, pCore[2]], 1.2, MAT.EMIS_AMBER_CORE);
        outer.beam3([pWall[0], pWall[1] - 5, pWall[2]], [pCore[0], pCore[1] - 5, pCore[2]], 1.0, MAT.BRONZE);
      }
    }

    // ---------------------------------------------------------
    // Central Breathing Reactor Core Column (separate mesh for pulsing!)
    // ---------------------------------------------------------
    const core = new VoxelGrid();
    core.mirrorX = true;
    // Tall incandescent solar-amber core spindle spanning Y = -118 .. +118
    for (let y = -116; y <= 116; y += 2) {
      const bulge = 1.0 + 0.55 * Math.pow(Math.cos((y / 116) * Math.PI * 0.5), 1.4);
      const rCore = Math.round(14 * bulge);
      const rCage = rCore + 8;
      core.cylY(0, 0, y, y + 1, rCore, rCore, (Math.abs(y) < 36) ? MAT.CORE_CRYSTAL : MAT.EMIS_AMBER_CORE);
      // Banded crystalline lattice core so center reads rich sculpted voxel facets instead of flat white!
      const coreCore = ((y + 120) % 10 < 5) ? MAT.EMIS_AMBER_WHITE : MAT.EMIS_AMBER_CORE;
      core.cylY(0, 0, y, y + 1, Math.max(4, Math.floor(rCore * 0.52)), Math.max(4, Math.floor(rCore * 0.52)), coreCore);
      // Stepped dark obsidian outer containment ribs curving around crystal glow!
      if ((y + 120) % 24 < 6) {
        core.cylY(0, 0, y, y + 2, rCage, rCage, MAT.OBS_DARK, rCore + 2, rCore + 2);
        core.cylY(0, 0, y + 1, y + 2, rCage + 1, rCage + 1, MAT.BRONZE, rCage - 1, rCage - 1);
      }
    }
    // Vertical containment spine blades holding the core
    for (let k = 0; k < 4; k++) {
      const a = k * (Math.PI * 0.5) + Math.PI * 0.25;
      const dx = Math.round(Math.sin(a) * 32);
      const dz = Math.round(Math.cos(a) * 32);
      core.box(dx - 3, -114, dz - 3, dx + 3, 114, dz + 3, MAT.ARMOR_PANEL_DARK);
      core.box(dx - 1, -108, dz - 1, dx + 1, 108, dz + 1, MAT.EMIS_CYAN_SOFT);
    }

    // ---------------------------------------------------------
    // 3 Massive Counter-Rotating Segmented Voxel Gimbal Rings!
    // ---------------------------------------------------------
    function buildGimbalRing(radius, thickness, height, accentMat) {
      const rg = new VoxelGrid();
      for (let ang = 0; ang < 360; ang += 2.2) {
        // Segmented open gaps echo the fleet's split-blade design language!
        if ((ang % 90) > 76) continue;
        const rad = ang * Math.PI / 180;
        const cx = Math.round(Math.cos(rad) * radius);
        const cz = Math.round(Math.sin(rad) * radius);
        rg.box(cx - thickness, -height, cz - thickness, cx + thickness, height, cz + thickness, (ang % 45 < 10) ? MAT.OBS_DARK : MAT.ARMOR_MAIN);
        rg.box(cx - thickness, height, cz - thickness, cx + thickness, height + 1, cz + thickness, MAT.BRONZE);
        // Inner cooling teeth glowing amber/cyan!
        const ix = Math.round(Math.cos(rad) * (radius - thickness - 2));
        const iz = Math.round(Math.sin(rad) * (radius - thickness - 2));
        if ((Math.round(ang) % 12) < 6) {
          rg.box(ix - 1, -2, iz - 1, ix + 1, 2, iz + 1, accentMat);
        }
      }
      return rg.buildMesh();
    }

    return {
      atriumMesh: outer.buildMesh(),
      coreMesh: core.buildMesh(),
      rings: [
        { meshData: buildGimbalRing(44, 4, 4, MAT.EMIS_AMBER_CORE), tiltX: 0.35, tiltZ: 0.15, speed: 0.28 },
        { meshData: buildGimbalRing(54, 4, 3, MAT.EMIS_CYAN_CORE),  tiltX: -0.42, tiltZ: 0.28, speed: -0.21 },
        { meshData: buildGimbalRing(64, 4, 4, MAT.EMIS_AMBER_SOFT), tiltX: 0.12, tiltZ: -0.52, speed: 0.15 }
      ]
    };
  }

  /**
   * 3. THROUGH-DECK SHUTTLE HANGAR (贯通式小艇机库)
   * Exact length: 384 voxels (Z: -192 .. +192, ~1/3 of 1120 flagship!)
   * Width: 116 voxels (X: -58 .. +58), Height: 68 voxels (Y: -4 .. +64)
   * Open cosmic exit bay at Z = +192 shows live stars & cruising escorts!
   */
  function buildHangar() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    for (let z = -192; z <= 192; z += 2) {
      // Wide main flight deck floor
      g.box(0, -4, z, 58, -1, z + 1, MAT.SLATE_FLOOR);
      // Recessed central landing track strips marching toward open cosmic exit!
      if ((z + 200) % 18 < 10) {
        g.box(16, -1, z, 18, -1, z + 1, MAT.EMIS_GUIDE_STRIP);
        g.box(2, -1, z, 4, -1, z + 1, MAT.EMIS_CYAN_SOFT);
      }
      g.box(14, -1, z, 15, -1, z + 1, MAT.OBS_DEEP);
      g.box(34, -1, z, 36, -1, z + 1, MAT.BAND_GOLD);

      // Outer stepped armored bay walls with recessed docking alcoves every 56 voxels!
      const inAlcove = ((z + 190) % 56) >= 12 && ((z + 190) % 56) <= 44 && z > -168 && z < 164;
      const wallInX = inAlcove ? 56 : 44;
      g.box(wallInX, 0, z, 60, 62, z + 1, inAlcove ? MAT.OBS_DEEP : MAT.ARMOR_PANEL_DARK);
      if (!inAlcove) {
        g.box(41, 0, z, 44, 62, z + 1, MAT.OBS_RIB);
        g.box(40, 26, z, 43, 38, z + 1, MAT.BRONZE_DARK);
        if ((z + 200) % 56 < 6) {
          g.box(40, 6, z, 40, 18, z + 1, MAT.EMIS_AMBER_SOFT);
        }
      } else {
        // Raised berth lip + docking pad lights inside each recessed shuttle bay!
        g.box(38, -1, z, 56, 1, z + 1, MAT.DECK_GRATE);
        if (((z + 190) % 56) === 28) {
          g.box(55, 7, z - 6, 56, 21, z + 6, MAT.OBS_RIB);
          g.box(55, 9, z - 4, 56, 19, z - 3, MAT.EMIS_AMBER_SOFT);
          g.box(55, 9, z + 3, 56, 19, z + 4, MAT.EMIS_AMBER_SOFT);
          g.box(55, 19, z - 3, 56, 20, z + 3, MAT.EMIS_WHITE_WARM);
          g.box(40, 1, z - 8, 54, 1, z + 8, MAT.EMIS_GUIDE_STRIP);
        }
      }

      // Vaulted coffered roof + skylight light bars receding down 384-voxel tunnel!
      g.box(0, 60, z, 60, 65, z + 1, MAT.OBS_DEEP);
      if (((z + 200) % 36) < 12) {
        g.box(12, 59, z, 34, 60, z + 1, MAT.EMIS_WHITE_WARM);
        // Sculpted diagonal ceiling skylight louver ribs
        g.box(22, 58, z, 24, 59, z + 1, MAT.OBS_RIB);
      }
      // 4 massive cantilevered framing ribs dividing the long tunnel into monumental bays
      const isTruss = z === -128 || z === -42 || z === 44 || z === 130;
      if (isTruss) {
        g.box(0, 40, z - 4, 44, 60, z + 4, MAT.OBS_DARK);
        g.box(0, 38, z - 3, 42, 41, z + 3, MAT.ARMOR_MAIN);
        g.box(0, 36, z - 2, 38, 38, z + 2, MAT.BRONZE);
        // Amber downward safety beacon strips on bridge cross-beam underside
        g.box(14, 36, z - 1, 22, 36, z + 1, MAT.EMIS_AMBER_CORE);
        // Massive side buttress legs framing the spanning bridge truss!
        g.box(38, 0, z - 4, 45, 42, z + 4, MAT.OBS_RIB);
      }
    }

    // Colossal Open Cosmic Exit Portal Jaws (Z = +184 .. +196)
    g.box(0, 50, 184, 62, 66, 194, MAT.OBS_DARK);
    g.box(0, 46, 186, 56, 51, 194, MAT.ARMOR_MAIN);
    g.box(0, 44, 188, 52, 46, 193, MAT.BAND_VERMILION);
    g.box(44, -4, 184, 62, 52, 194, MAT.ARMOR_MAIN);
    g.box(42, 0, 188, 44, 46, 194, MAT.BRONZE);
    g.box(41, 8, 192, 42, 40, 193, MAT.EMIS_CYAN_CORE);

    // Secondary deep inner bulkhead arch at Z = -192 (glowing deep inner chamber portal!)
    g.box(0, -4, -196, 62, 66, -190, MAT.OBS_DARK);
    g.box(0, 0, -191, 26, 36, -189, MAT.OBS_DEEP);
    g.box(0, 2, -190, 22, 32, -189, MAT.EMIS_AMBER_SOFT);
    g.box(24, 0, -191, 30, 38, -188, MAT.BRONZE_DARK);

    // Record exact docking bay anchor spots (12 bays: 6 starboard + 6 port)
    const bayPositions = [];
    for (let i = 0; i < 6; i++) {
      const bz = -142 + i * 56;
      bayPositions.push({ pos: [47, 5, bz], rotY: -Math.PI * 0.5, side: 1, index: i });
      bayPositions.push({ pos: [-47, 5, bz], rotY: Math.PI * 0.5, side: -1, index: i });
    }

    // Abstract Geometric Maintenance Gantry Arm (sleek slim industrial boom, zero humanoid features!)
    const arm = new VoxelGrid();
    arm.box(-2, -1, -2, 2, 1, 14, MAT.OBS_RIB);
    arm.box(-1, 0, 12, 1, 2, 21, MAT.ARMOR_MAIN);
    arm.box(-3, 0, 19, -2, 1, 23, MAT.BRONZE);
    arm.box(2, 0, 19, 3, 1, 23, MAT.BRONZE);
    arm.box(0, 1, 20, 0, 1, 22, MAT.EMIS_AMBER_CORE);

    return {
      hangarMesh: g.buildMesh(),
      armMesh: arm.buildMesh(),
      bayPositions
    };
  }

  /**
   * 4. ENERGY LOADING & CONDUIT CORRIDOR (能量装填与导能长廊)
   * Dimensions: 352 long (Z: -176 .. +176) x 104 wide (X: -52 .. +52) x 72 tall (Y: -36 .. +36)
   * 7 giant rhythmic stepped frame bays, towering capacitor columns, glowing upper/lower conduit streams,
   * animated batches of voxel energy slugs advancing toward the blazing weapon chamber maw at Z=+176!
   */
  function buildEnergyCorridor() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    for (let z = -176; z <= 176; z += 2) {
      // Deep central abyss channel below floating loading tracks!
      g.box(0, -38, z, 52, -34, z + 1, MAT.OBS_DEEP);
      g.box(12, -34, z, 28, -28, z + 1, MAT.SLATE_FLOOR);
      // Lower flowing glowing accelerator conduit strips + secondary wave strips!
      g.box(0, -34, z, 3, -32, z + 1, MAT.EMIS_AMBER_CORE);
      g.box(18, -28, z, 20, -28, z + 1, MAT.EMIS_CYAN_SOFT);
      if (((z + 200) % 16) < 8) g.box(9, -32, z, 11, -31, z + 1, MAT.EMIS_GUIDE_STRIP);

      // Upper ceiling vaulted dark trench + glowing upper conduit stream
      g.box(0, 34, z, 52, 38, z + 1, MAT.OBS_DEEP);
      g.box(0, 32, z, 4, 34, z + 1, MAT.EMIS_AMBER_CORE);
      if (((z + 200) % 16) < 8) g.box(9, 31, z, 11, 32, z + 1, MAT.EMIS_GUIDE_STRIP);
      g.box(16, 32, z, 19, 33, z + 1, MAT.BRONZE_DARK);

      // Outer armored enclosing canyon wall
      g.box(46, -38, z, 54, 38, z + 1, MAT.OBS_DARK);

      // 7 colossal rhythmic frame bays every 50 voxels!
      const bayMod = (z + 176) % 50;
      const isFrame = bayMod < 10;
      const isCapacitor = bayMod >= 18 && bayMod <= 38;
      if (isFrame) {
        g.box(28, -36, z, 48, 36, z + 1, MAT.OBS_RIB);
        g.box(25, -24, z, 34, 24, z + 1, MAT.ARMOR_MAIN);
        g.box(24, -18, z, 28, 18, z + 1, MAT.BRONZE);
        // Spanning top & bottom stepped arch headers with crisp bronze bevel studs!
        g.box(0, 24, z, 36, 36, z + 1, MAT.ARMOR_PANEL_DARK);
        g.box(0, -36, z, 36, -24, z + 1, MAT.ARMOR_PANEL_DARK);
        if (bayMod < 4) {
          g.box(10, 23, z, 22, 25, z + 1, MAT.BRONZE_DARK);
          g.box(10, -25, z, 22, -23, z + 1, MAT.BRONZE_DARK);
        }
      } else if (isCapacitor) {
        // Tall recessed voxel capacitor towers flanking central accelerator lane!
        g.box(34, -26, z, 46, 26, z + 1, MAT.SLATE_TECH);
        g.box(32, -20, z, 35, 20, z + 1, MAT.COPPER_COIL);
        g.box(31, -14, z, 32, 14, z + 1, MAT.EMIS_AMBER_SOFT);
        // Horizontal magnetic guide rails flanking floating energy slug path!
        g.box(20, -6, z, 24, -3, z + 1, MAT.BRONZE_DARK);
        g.box(20, 3, z, 24, 6, z + 1, MAT.BRONZE_DARK);
      }
    }

    // Far-End Radiant Weapon Discharge Chamber Maw (Z = +168 .. +180)
    // Massive glowing stepped iris portal opening toward the flagship bow cannon!
    g.box(0, -38, 174, 54, 38, 182, MAT.OBS_DARK);
    g.cylZ(0, 0, 166, 176, 34, 28, MAT.EMPTY);
    g.cylZ(0, 0, 168, 176, 36, 30, MAT.BRONZE, 26, 22);
    g.cylZ(0, 0, 172, 178, 28, 24, MAT.EMIS_AMBER_CORE);
    g.cylZ(0, 0, 174, 179, 18, 15, MAT.EMIS_AMBER_WHITE);

    // Rear closing bulkhead (Z = -178)
    g.box(0, -38, -180, 54, 38, -174, MAT.OBS_DEEP);

    // Animated Voxel Energy Slug / Block — blazing crystalline amber core framed in sleek bronze cage!
    const slug = new VoxelGrid();
    slug.mirrorX = true;
    // Layered translucent amber crystal core with narrow glowing heart (keeps golden->white gradient!)
    slug.box(0, -4, -9, 6, 4, 9, MAT.CORE_CRYSTAL);
    slug.box(0, -2, -7, 3, 2, 7, MAT.EMIS_AMBER_CORE);
    slug.box(0, -1, -5, 1, 1, 5, MAT.EMIS_AMBER_WHITE);
    // Thin sculpted obsidian-bronze magnetic clamp rails framing edges
    slug.box(6, -5, -9, 8, 5, -6, MAT.OBS_DARK);
    slug.box(6, -5, 6, 8, 5, 9, MAT.OBS_DARK);
    slug.box(0, -5, -8, 7, -4, -6, MAT.BRONZE);
    slug.box(0, 4, -8, 7, 5, -6, MAT.BRONZE);
    slug.box(0, -5, 6, 7, -4, 8, MAT.BRONZE);
    slug.box(0, 4, 6, 7, 5, 8, MAT.BRONZE);
    slug.box(6, -6, -8, 8, -4, 8, MAT.BRONZE);
    slug.box(6, 4, -8, 8, 6, 8, MAT.BRONZE);

    // Animated Abstract Articulated Clamp Jaw (anchored to frame bay walls via telescoping pistons!)
    const jaw = new VoxelGrid();
    jaw.box(0, -14, -4, 10, 14, 4, MAT.ARMOR_MAIN);
    jaw.box(-3, -10, -3, 1, 10, 3, MAT.BRONZE);
    jaw.box(-4, -5, -2, -2, 5, 2, MAT.EMIS_CYAN_CORE);
    jaw.box(8, -18, -5, 16, 18, 5, MAT.OBS_RIB);
    // Twin heavy telescoping hydraulic guide rails connecting jaw back into outer bay pillars (x=28..48)
    jaw.box(14, -12, -3, 35, -8, 3, MAT.OBS_DARK);
    jaw.box(14, 8, -3, 35, 12, 3, MAT.OBS_DARK);
    jaw.box(16, -11, -2, 33, -9, 2, MAT.BRONZE_DARK);
    jaw.box(16, 9, -2, 33, 11, 2, MAT.BRONZE_DARK);
    jaw.box(16, -3, -2, 35, 3, 2, MAT.STEEL_TRIM);

    return {
      corridorMesh: g.buildMesh(),
      slugMesh: slug.buildMesh(),
      jawMesh: jaw.buildMesh()
    };
  }

  App.Interiors = {
    buildBridge,
    buildPowerCoreAtrium,
    buildHangar,
    buildEnergyCorridor
  };
})(window);
