// ============================================================================
// 04_ships_weapons.js
// Procedural 1x1x1 Voxel Builders for Flagship (1120), Aegis Guard (176),
// Lance Vanguard (208), Dart Shuttle (28), and All 4 Physical Weapon Systems.
// Design Language: "Stepped Ceramic Laminae x Cantilevered Twin-Tine Jaws x Recessed Abyssal Canyons"
// ============================================================================
(function (global) {
  'use strict';

  const SF = (global.StarFleet = global.StarFleet || {});
  const { ChunkVoxelGrid, meshVoxelGrid } = SF.Voxel;
  const M = SF.MAT;

  // Helper: build a deeply detailed stepped rectangular thruster nozzle chamber facing -Z
  function buildSteppedNozzle(g, cx, cy, zRim, zFront, halfW, halfH, wallT, emitMat) {
    const x0 = Math.round(cx - halfW), x1 = Math.round(cx + halfW);
    const y0 = Math.round(cy - halfH), y1 = Math.round(cy + halfH);

    // Outer stepped primary ceramic cowling (2-stage terrace)
    g.shellBox(x0 - 5, y0 - 5, zRim + 12, x1 + 5, y1 + 5, zFront, 4, M.HULL_PRIMARY);
    g.shellBox(x0 - 3, y0 - 3, zRim + 6,  x1 + 3, y1 + 3, zFront - 3, 3, M.HULL_MID);
    // Stepped mid gunmetal actuator collar
    g.shellBox(x0 - 2, y0 - 2, zRim + 3,  x1 + 2, y1 + 2, zFront - 6, 3, M.STRUCT_DARK);
    // Inner forged nozzle lip extending to zRim
    g.shellBox(x0, y0, zRim, x1, y1, zRim + 18, wallT, M.WEAPON_BODY);

    // Crisp recessed ochre & silver mechanical corner clamps (set back 2 voxels from rim tip)
    const cw = Math.min(6, Math.max(3, Math.floor(halfW * 0.32)));
    const ch = Math.min(4, Math.max(2, Math.floor(halfH * 0.25)));
    g.fillBox(x0 - 1, y1 - ch, zRim + 2, x0 + cw, y1 + 1, zRim + 5, M.TRIM_OCHRE);
    g.fillBox(x1 - cw, y1 - ch, zRim + 2, x1 + 1, y1 + 1, zRim + 5, M.TRIM_OCHRE);
    g.fillBox(x0 - 1, y0 - 1, zRim + 2, x0 + cw, y0 + ch, zRim + 5, M.TRIM_OCHRE);
    g.fillBox(x1 - cw, y0 - 1, zRim + 2, x1 + 1, y0 + ch, zRim + 5, M.TRIM_OCHRE);

    // External cooling ribs along top/bottom of nozzle barrel
    for (let z = zRim + 7; z <= zFront - 6; z += 6) {
      g.fillBox(cx - Math.max(2, halfW - 4), y1 + 1, z, cx + Math.max(2, halfW - 4), y1 + 3, z + 2, M.RIB_STEEL);
      g.fillBox(cx - Math.max(2, halfW - 4), y0 - 3, z, cx + Math.max(2, halfW - 4), y0 - 1, z + 2, M.RIB_STEEL);
    }

    // Carve deep dark chamber interior
    const cavDepth = Math.min(46, Math.max(12, zFront - zRim - 7));
    g.carveBox(x0 + wallT, y0 + wallT, zRim, x1 - wallT, y1 - wallT, zRim + cavDepth);

    // Line inner chamber walls with alternating abyssal dark & steel vectoring vanes
    for (let z = zRim + 4; z < zRim + cavDepth - 4; z += 5) {
      const ribMat = ((z - zRim) % 10 === 4) ? M.RIB_STEEL : M.TRENCH_ABYSS;
      g.shellBox(x0 + wallT, y0 + wallT, z, x1 - wallT, y1 - wallT, z + 2, 2, ribMat);
    }

    // Glowing plasma injector throat deep inside chamber
    const zThroat = zRim + cavDepth - 3;
    g.fillBox(x0 + wallT, y0 + wallT, zThroat, x1 - wallT, y1 - wallT, zThroat + 3, emitMat || M.EMIT_CYAN_BRIGHT);

    // Bright white-cyan center injector bars
    const coreW = Math.max(2, Math.floor((halfW - wallT) * 0.56));
    const coreH = Math.max(2, Math.floor((halfH - wallT) * 0.56));
    g.fillBox(cx - coreW, cy - coreH, zThroat - 1, cx + coreW, cy + coreH, zThroat + 2, M.EMIT_WHITE_CYAN);

    // Twin-chamber splitter vane & cross-bar for massive capital nozzles
    if (halfW >= 18) {
      g.fillBox(cx - 2, y0 + wallT, zRim + 4, cx + 2, y1 - wallT, zThroat + 2, M.STRUCT_DARK);
      g.fillBox(cx - 1, y0 + wallT + 3, zRim + 6, cx + 1, y1 - wallT - 3, zRim + 10, M.EMIT_CYAN_SOFT);
    }
    if (halfW >= 28) {
      g.fillBox(x0 + wallT, cy - 1, zRim + 8, x1 - wallT, cy + 1, zThroat + 1, M.RIB_STEEL);
    }
  }

  // Helper: fill a segmented glowing conduit trench (avoids overly long flat cyan bars!)
  function fillSegmentedConduitZ(g, x0, y0, x1, y1, zStart, zEnd, segLen, gapLen, emitMat, symX) {
    for (let z = zStart; z <= zEnd - 3; z += (segLen + gapLen)) {
      const ze = Math.min(zEnd, z + segLen - 1);
      if (symX) {
        g.fillSymX(x0, y0, z, x1, y1, ze, emitMat);
        if (ze + 1 <= zEnd) {
          g.fillSymX(x0, y0 - 1, ze + 1, x1 + 1, y1 + 1, Math.min(zEnd, ze + gapLen), M.RIB_STEEL);
        }
      } else {
        g.fillBox(x0, y0, z, x1, y1, ze, emitMat);
        if (ze + 1 <= zEnd) {
          g.fillBox(x0 - 1, y0 - 1, ze + 1, x1, y1 + 1, Math.min(zEnd, ze + gapLen), M.RIB_STEEL);
        }
      }
    }
  }

  // ==========================================================================
  // 1. FLAGSHIP ("Sovereign Cantilever", 1120 voxels long: Z = -560 .. +560)
  // ==========================================================================
  function buildFlagship() {
    const g = new ChunkVoxelGrid();
    const thrusters = [];
    const pulseMounts = [];
    const floatingPodMounts = [];

    // ------------------------------------------------------------------------
    // A. CENTRAL STRUCTURAL SPINE & CORE TRUSS (Z = -478 .. +250)
    // ------------------------------------------------------------------------
    g.shellBox(-18, -30, -475, 34, 34, 246, 5, M.STRUCT_DARK);
    // Deep recessed dark longitudinal spine channels (starboard side full, port side clears hangar X=-117..-20)
    g.shellBox(34, -22, -460, 50, 24, 218, 4, M.TRENCH_ABYSS);
    g.shellBox(-50, -22, -460, -34, 24, -316, 4, M.TRENCH_ABYSS);
    g.shellBox(-50, -22, 130, -34, 24, 218, 4, M.TRENCH_ABYSS);

    // Exposed structural diagonal/vertical rib frames & subtle deep conduit nodes along spine
    for (let z = -442; z <= 198; z += 24) {
      g.fillBox(46, -20, z, 52, 22, z + 5, M.RIB_STEEL);
      g.fillBox(48, -3, z + 8, 50, 3, z + 18, M.EMIT_CYAN_SOFT);
      if (z < -326 || z > 132) {
        g.fillBox(-52, -20, z, -46, 22, z + 5, M.RIB_STEEL);
        g.fillBox(-50, -3, z + 8, -48, 3, z + 18, M.EMIT_CYAN_SOFT);
      }
      g.fillSymX(24, 34, z, 28, 36, z + 12, M.EMIT_CYAN_SOFT);
    }

    // ------------------------------------------------------------------------
    // B. THREE TECTONIC STEPPED ARMOR DISTRICTS (separated by deep truss canyons)
    //    Port Longitudinal Hangar occupies X = -116..-20, Y = -22..+40, Z = -308..+128
    //    and opens to space through Port Side Mouth at X = -146..-116, Y = -18..+24, Z = -286..-154!
    // ------------------------------------------------------------------------
    // --- District 1: Fore-Mid Cantilevered Shoulders (Z = +82 .. +228) ---
    g.fillSymSteppedLoftZ(82, 228, 4, 30, -28, 112, 38, 24, -22, 84, 32, M.HULL_PRIMARY, 4);
    g.fillSymSteppedLoftZ(86, 222, 5, 18, 36, 94, 47, 16, 30, 68, 41, M.HULL_LIGHT, 4);
    // Stepped outer cheek armor plates with calm expanse + recessed technical groove
    g.fillSymSteppedLoftZ(88, 214, 5, 88, -14, 122, 23, 70, -9, 94, 18, M.HULL_MID, 4);
    // Carve dark mid-cheek shadow slot & segmented cyan conduit seam
    g.carveSymX(82, 1, 94, 124, 8, 206);
    g.fillSymX(80, 1, 94, 86, 8, 206, M.TRENCH_ABYSS);
    fillSegmentedConduitZ(g, 85, 3, 88, 5, 98, 200, 18, 6, M.EMIT_CYAN_SOFT, true);
    // Recessed ochre structural collar bands (not protruding bricks!)
    g.fillSymX(64, 33, 214, 82, 39, 220, M.TRIM_OCHRE);
    g.fillSymX(78, 39, 84, 96, 45, 90, M.TRIM_OCHRE);
    // Dorsal armor relief panels & dark expansion joints on District 1 (visible from Bridge window!)
    for (let z = 106; z <= 202; z += 32) {
      g.fillSymX(34, 44, z, 72, 48, z + 22, M.HULL_LIGHT);
      g.fillSymX(36, 43, z + 23, 70, 46, z + 28, M.STRUCT_DARK);
    }

    // Deep Structural Canyon #1 (Z = +72 .. +82): exposed girder bridgework between District 1 & 2!
    for (let y = -26; y <= 34; y += 15) {
      g.fillBox(26, y, 74, 102, y + 5, 80, M.RIB_STEEL);
      g.fillBox(-130, y, 74, -118, y + 5, 80, M.RIB_STEEL);
    }
    g.fillSymX(52, -24, 75, 58, 38, 79, M.STRUCT_DARK);
    g.fillBox(58, -10, 76, 61, 18, 78, M.EMIT_AZURE_DEEP);

    // --- District 2: Mid-Hull Longitudinal Hangar Wing Section (Z = -314 .. +72) ---
    // Upper armored roof deck over Hangar (Y = +41 .. +52, clears Hangar ceiling Y = +40!)
    g.fillSymSteppedLoftZ(-314, 72, 6, 20, 41, 140, 49, 20, 41, 130, 48, M.HULL_PRIMARY, 4);
    // Broad calm dorsal armor slabs broken by transverse dark expansion trenches every 76 voxels
    for (let z = -296; z <= 42; z += 76) {
      g.fillSymX(34, 48, z, 118, 53, Math.min(64, z + 64), M.HULL_LIGHT, 3);
      if (z + 65 < 66) {
        g.fillSymX(32, 46, z + 65, 122, 50, z + 74, M.STRUCT_DARK);
        g.fillSymX(86, 49, z + 67, 108, 51, z + 72, M.TRIM_OCHRE);
      }
    }
    // Lower armored belly slab under Hangar (Y = -37 .. -23, clears Hangar floor Y = -22!)
    g.fillSymSteppedLoftZ(-314, 72, 6, 20, -37, 142, -23, 20, -37, 134, -23, M.HULL_PRIMARY, 4);

    // Port Outer Hull Flank forward of Port Hangar Mouth (Z = -154 .. +72, X = -144 .. -116)
    g.shellBox(-136, -24, -154, -116, 42, 72, 4, M.HULL_MID);
    // Multi-layered stepped ceramic armor laminae with calm plates + deep dark technical canyon at Z=-56..-34!
    g.fillSteppedLoftZ(-146, -58, 6, -143, 10, -134, 39, -142, 12, -134, 38, M.HULL_PRIMARY, 3);
    g.fillSteppedLoftZ( -32,  64, 6, -142, 10, -134, 39, -139, 12, -132, 36, M.HULL_PRIMARY, 3);
    g.fillSteppedLoftZ(-142, -56, 6, -142, -22, -134, -2, -141, -20, -134, -2, M.HULL_LIGHT, 3);
    g.fillSteppedLoftZ( -30,  60, 6, -141, -22, -134, -2, -138, -20, -132, -2, M.HULL_LIGHT, 3);

    // Deep Vertical Technical Bay at Z = -56..-32 on Port Flank (pipes, steel trusses, ochre clamps)
    g.fillBox(-137, -22, -57, -131, 40, -31, M.TRENCH_ABYSS);
    for (let y = -18; y <= 32; y += 12) {
      g.fillBox(-141, y, -54, -132, y + 4, -34, M.RIB_STEEL);
    }
    g.fillBox(-139, -16, -47, -135, 34, -41, M.STRUCT_DARK);
    g.fillBox(-140, 14, -48, -136, 26, -40, M.TRIM_OCHRE);
    g.fillBox(-136, -12, -45, -134, 10, -43, M.EMIT_AZURE_DEEP);

    // Recessed horizontal dark conduit channel with segmented glowing cyan slits
    g.carveBox(-145, 2, -142, -132, 8, 60);
    g.fillBox(-135, 2, -142, -131, 8, 60, M.TRENCH_ABYSS);
    fillSegmentedConduitZ(g, -135, 4, -133, 6, -138, -62, 16, 6, M.EMIT_CYAN_SOFT, false);
    fillSegmentedConduitZ(g, -135, 4, -133, 6,  -26,  54, 16, 6, M.EMIT_CYAN_SOFT, false);

    // Port Outer Hull Wall aft of Port Hangar Mouth (Z = -314 .. -286)
    g.shellBox(-140, -24, -314, -116, 42, -286, 4, M.HULL_MID);
    g.fillBox(-143, -12, -310, -136, 30, -290, M.HULL_PRIMARY);

    // Monumental Port Hangar Mouth Framing (Z = -286 .. -154, Y = -18 .. +24 — 132 wide x 42 high open aperture!)
    // Cantilevered upper armored blast-brow & landing control gallery
    g.fillBox(-145, 24, -292, -116, 41, -148, M.HULL_PRIMARY);
    g.fillBox(-148, 28, -284, -142, 37, -156, M.HULL_LIGHT);
    // Extended lower flight-deck landing apron lip
    g.fillBox(-148, -24, -292, -116, -18, -148, M.DECK_DARK);
    g.fillBox(-150, -22, -284, -145, -19, -156, M.RIB_STEEL);
    // Stepped armored pilaster jambs & ochre docking collars at fore/aft mouth edges
    g.fillBox(-146, -24, -155, -132, 36, -147, M.STRUCT_DARK);
    g.fillBox(-146, -24, -293, -132, 36, -285, M.STRUCT_DARK);
    g.fillBox(-147, -18, -153, -138, 26, -149, M.TRIM_OCHRE);
    g.fillBox(-147, -18, -291, -138, 26, -287, M.TRIM_OCHRE);
    // Segmented overhead landing beacons & amber apron edge strobes
    fillSegmentedConduitZ(g, -146, 25, -142, 27, -280, -160, 14, 6, M.EMIT_CYAN_BRIGHT, false);
    fillSegmentedConduitZ(g, -149, -19, -146, -18, -278, -162, 10, 8, M.EMIT_AMBER_SOFT, false);
    for (let z = -270; z <= -172; z += 26) {
      g.fillBox(-146, -18, z, -116, -17, z + 4, M.EMIT_AZURE_DEEP);
    }

    // Starboard Symmetrical Exterior Armor & Recessed Auxiliary Tender Bay (X = +48 .. +144, Z = -314 .. +72)
    g.shellBox(48, -24, -154, 136, 41, 72, 4, M.HULL_MID);
    g.fillSteppedLoftZ(-146, -58, 6, 134, 10, 143, 39, 134, 12, 142, 38, M.HULL_PRIMARY, 3);
    g.fillSteppedLoftZ( -32,  64, 6, 134, 10, 142, 39, 132, 12, 139, 36, M.HULL_PRIMARY, 3);
    g.fillSteppedLoftZ(-142, -56, 6, 134, -22, 142, -2, 134, -20, 141, -2, M.HULL_LIGHT, 3);
    g.fillSteppedLoftZ( -30,  60, 6, 134, -22, 141, -2, 132, -20, 138, -2, M.HULL_LIGHT, 3);
    for (let y = -18; y <= 32; y += 12) {
      g.fillBox(132, y, -54, 141, y + 4, -34, M.RIB_STEEL);
    }
    g.carveBox(132, 2, -142, 145, 8, 60);
    fillSegmentedConduitZ(g, 133, 4, 135, 6, -138, -62, 16, 6, M.EMIT_CYAN_SOFT, false);
    fillSegmentedConduitZ(g, 133, 4, 135, 6,  -26,  54, 16, 6, M.EMIT_CYAN_SOFT, false);

    g.shellBox(48, -24, -314, 138, 41, -286, 4, M.HULL_MID);
    // Starboard recessed visual bay pocket (Z = -286 .. -154, X = +88 .. +144)
    g.fillBox(84, -22, -288, 90, 38, -152, M.STRUCT_DARK);
    g.fillBox(88, -24, -288, 145, -18, -152, M.DECK_DARK);
    g.fillBox(88, 24, -288, 144, 41, -152, M.HULL_PRIMARY);
    g.fillBox(136, -20, -154, 145, 28, -148, M.TRIM_OCHRE);
    g.fillBox(136, -20, -292, 145, 28, -286, M.TRIM_OCHRE);
    fillSegmentedConduitZ(g, 140, 25, 144, 27, -280, -160, 14, 6, M.EMIT_CYAN_BRIGHT, false);
    for (let z = -268; z <= -172; z += 32) {
      g.fillBox(89, -12, z, 92, 16, z + 16, M.EMIT_AZURE_DEEP);
      g.fillBox(92, -18, z + 6, 140, -17, z + 10, M.EMIT_CYAN_SOFT);
    }

    // Deep Structural Canyon #2 (Z = -326 .. -314): exposed heavy reactor trusses!
    for (let y = -28; y <= 36; y += 16) {
      g.fillSymX(28, y, -324, 122, y + 5, -316, M.RIB_STEEL);
    }
    g.fillSymX(74, -26, -323, 82, 38, -317, M.STRUCT_DARK);

    // --- District 3: Aft Broad Reactor & Drive Shoulders (Z = -456 .. -326) ---
    g.fillSymSteppedLoftZ(-456, -326, 5, 28, -33, 134, 35, 30, -33, 128, 45, M.HULL_PRIMARY, 4);
    g.fillSymSteppedLoftZ(-436, -328, 6, 40, 35, 120, 46, 36, 43, 114, 51, M.HULL_LIGHT, 4);
    g.fillSymSteppedLoftZ(-472, -328, 5, 92, -16, 140, 25, 100, -13, 146, 23, M.HULL_MID, 4);
    // Recessed aft radiator heat-exchanger louvers on outer drive shoulders
    g.carveSymX(136, -2, -452, 148, 14, -338);
    g.fillSymX(133, -2, -452, 138, 14, -338, M.TRENCH_ABYSS);
    for (let z = -446; z <= -344; z += 12) {
      g.fillSymX(137, -1, z, 144, 13, z + 4, M.RIB_STEEL);
      g.fillSymX(136, 4, z + 5, 139, 8, z + 10, M.EMIT_CYAN_SOFT);
    }
    g.fillSymX(118, 24, -464, 138, 30, -454, M.TRIM_OCHRE);

    // ------------------------------------------------------------------------
    // C. ELEVATED DORSAL SPINE & MULTI-TIERED COMMAND CITADEL (Y = +34 .. +114)
    // ------------------------------------------------------------------------
    // Forward Dorsal Spine Ridge (Z = -72 .. +218, Y = +36 .. +62)
    g.fillSteppedLoftZ(-72, 218, 5, -28, 36, 28, 62, -18, 34, 18, 50, M.HULL_PRIMARY, 4);
    g.fillSteppedLoftZ(-64, 210, 6, -18, 56, 18, 65, -12, 46, 12, 53, M.HULL_LIGHT, 3);
    // Recessed dark dorsal heat-sink spinal channel with steel ribs & azure glow
    g.carveBox(-9, 50, -52, 9, 66, 198);
    for (let z = -44; z <= 190; z += 12) {
      g.fillBox(-11, 50, z, 11, 59, z + 4, M.RIB_STEEL);
      g.fillBox(-5, 49, z + 5, 5, 52, z + 10, M.EMIT_CYAN_SOFT);
    }

    // Command Citadel Base & Multi-Terraced Superstructure (Z = -312 .. -74, Y = +42 .. +114)
    g.shellBox(-52, 42, -308, 52, 70, -78, 4, M.HULL_MID);
    g.fillSteppedLoftZ(-292, -84, 5, -42, 68, 42, 86, -46, 68, 46, 82, M.HULL_PRIMARY, 4);
    // Aft Citadel Stepped Reactor Mast & Cooling Vanes (Z = -302 .. -215)
    g.fillSteppedLoftZ(-300, -218, 5, -30, 84, 30, 100, -24, 84, 24, 96, M.STRUCT_DARK, 3);
    for (let z = -292; z <= -228; z += 14) {
      g.fillBox(-32, 86, z, 32, 98, z + 5, M.HULL_MID);
      g.fillSymX(28, 88, z + 6, 31, 95, z + 11, M.EMIT_AZURE_DEEP);
    }

    // Wide Cantilevered Twin-Wing Bridge Deck (X = -78 .. +78, Y = +80 .. +97)
    g.fillSymSteppedLoftZ(-202, -88, 4, 16, 80, 78, 96, 12, 82, 62, 94, M.HULL_LIGHT, 3);
    g.fillSymX(62, 84, -196, 78, 92, -188, M.TRIM_OCHRE);
    g.shellBox(-26, 80, -214, 26, 99, -88, 3, M.HULL_LIGHT);

    // Recessed Panoramic Bridge Observation Gallery at Z = -88 (with fine mullions)
    g.carveBox(-48, 84, -95, 48, 92, -87);
    g.fillBox(-46, 85, -95, 46, 91, -92, M.EMIT_CYAN_BRIGHT);
    for (let x = -36; x <= 36; x += 12) {
      g.fillBox(x - 1, 84, -94, x + 1, 92, -88, M.RIB_STEEL);
    }
    g.fillBox(-52, 93, -97, 52, 96, -89, M.TRIM_OCHRE);

    // Twin Forward-Swept Cantilevered Sensor Towers atop Citadel (Y = +96 .. +114)
    g.fillSymSteppedLoftZ(-206, -116, 5, 18, 96, 27, 106, 18, 96, 24, 102, M.HULL_PRIMARY, 0);
    g.fillSymSteppedLoftZ(-178, -104, 4, 20, 106, 25, 114, 20, 106, 23, 111, M.HULL_LIGHT, 0);
    g.fillSymX(19, 108, -110, 24, 112, -102, M.TRIM_OCHRE);
    g.fillSymX(20, 109, -182, 24, 113, -176, M.EMIT_AMBER_SOFT);

    // ------------------------------------------------------------------------
    // D. VENTRAL KEEL, 14 REACTOR RIB-CAGE ARCHES & BELLY SKEGS (Y = -30 .. -90)
    // ------------------------------------------------------------------------
    g.fillSteppedLoftZ(-435, 198, 6, -26, -65, 26, -28, -18, -55, 18, -24, M.STRUCT_DARK, 4);
    // Deep Ventral Reactor Canyon & Glowing Cylindrical Azure Core Conduit!
    g.carveBox(-11, -66, -396, 11, -42, 166);
    g.fillCylinder('z', -388, 158, 0, -48, 6, 0, M.EMIT_AZURE_DEEP);
    g.fillCylinder('z', -386, 156, 0, -48, 3, 0, M.EMIT_CYAN_BRIGHT);

    // Longitudinal Ventral Catwalk Girders tying all 14 Rib Arches together
    g.fillSymX(38, -50, -380, 44, -44, 152, M.STRUCT_DARK);
    g.fillSymX(64, -40, -376, 70, -35, 148, M.RIB_STEEL);

    // 14 Heavy Stepped Ventral Rib Arches spanning the reactor canyon & belly flanks!
    for (let z = -375; z <= 145; z += 40) {
      // Lower arch bridge across central reactor conduit
      g.fillBox(-28, -67, z, 28, -57, z + 11, M.HULL_MID);
      g.fillBox(-22, -69, z + 2, 22, -66, z + 9, M.HULL_LIGHT);
      // Lateral stepped diagonal rib struts climbing into belly armor
      g.fillSymX(24, -59, z + 1, 50, -42, z + 10, M.RIB_STEEL);
      g.fillSymX(46, -46, z + 1, 76, -33, z + 10, M.RIB_STEEL);
      g.fillSymX(72, -38, z + 1, 98, -26, z + 9, M.STRUCT_DARK);
      // Ochre clamping shoes & subtle cyan status node on alternating ribs
      g.fillSymX(64, -42, z + 2, 72, -36, z + 8, M.TRIM_OCHRE);
      if (((z + 375) / 40) % 2 === 0) {
        g.fillBox(-6, -68, z + 4, 6, -67, z + 7, M.EMIT_CYAN_SOFT);
      }
    }

    // Twin Cantilevered Ventral Stabilizer Skegs (Z = -405 .. -210, Y = -90 .. -50)
    g.fillSymSteppedLoftZ(-405, -210, 5, 22, -90, 35, -50, 18, -76, 28, -48, M.HULL_PRIMARY, 3);
    g.fillSymX(24, -84, -396, 33, -78, -382, M.TRIM_OCHRE);
    g.fillSymX(19, -74, -226, 27, -69, -214, M.TRIM_OCHRE);
    fillSegmentedConduitZ(g, 33, -72, 35, -69, -380, -236, 18, 8, M.EMIT_CYAN_SOFT, true);

    // ------------------------------------------------------------------------
    // E. TWIN-TINE 4-JAW CANTILEVERED BOW & COLOSSAL MAIN BEAM CANNON
    //    Bow spans Z = +215 .. +560 (345 voxels of iconic forward silhouette!)
    // ------------------------------------------------------------------------
    // 1. Upper Stepped Twin Tines (Z = +215 .. +560, X = +-18 .. +-86, Y = +12 .. +45)
    g.fillSymSteppedLoftZ(215, 390, 4, 25, 12, 86, 42, 22, 14, 58, 37, M.HULL_PRIMARY, 4);
    g.fillSymSteppedLoftZ(390, 540, 4, 22, 14, 58, 37, 18, 17, 34, 30, M.HULL_LIGHT, 3);

    // Dorsal Armored Spine Ridge & Flush Tapered Expansion Joints along Upper Tines
    g.fillSymSteppedLoftZ(225, 515, 6, 34, 41, 66, 46, 20, 29, 30, 33, M.HULL_LIGHT, 0);
    for (let z = 248; z <= 496; z += 36) {
      const tn = (z - 225) / 290.0;
      const xIn  = Math.round(34 + (20 - 34) * tn);
      const xOut = Math.round(65 + (30 - 65) * tn);
      const yTop = Math.round(45 + (32 - 45) * tn);
      g.carveSymX(xIn, yTop - 1, z, xOut + 1, yTop + 2, z + 3);
      g.fillSymX(xIn, yTop - 3, z, xOut, yTop - 1, z + 3, M.STRUCT_DARK);
      g.fillSymX(21, 16, z + 14, 24, Math.max(22, yTop - 6), z + 21, M.RIB_STEEL);
    }

    // Recessed dark slot along outer face of upper tines + segmented cyan conduit seam
    g.carveSymX(45, 22, 246, 88, 28, 468);
    g.fillSymX(42, 22, 246, 46, 28, 468, M.TRENCH_ABYSS);
    fillSegmentedConduitZ(g, 45, 24, 48, 26, 254, 458, 20, 7, M.EMIT_CYAN_SOFT, true);

    // Sculpted Beveled Spearhead Prow Tips at Z = +532 .. +560 (NO blunt flat brown wall!)
    g.fillSymX(18, 17, 532, 34, 30, 538, M.STRUCT_DARK);
    g.fillSymX(17, 16, 534, 35, 31, 537, M.TRIM_OCHRE); // Crisp recessed collar band
    g.fillSymSteppedLoftZ(538, 556, 3, 18, 17, 33, 29, 19, 19, 28, 26, M.HULL_LIGHT, 0);
    g.fillSymX(19, 20, 556, 26, 25, 560, M.TRIM_SILVER);
    g.carveSymX(21, 21, 546, 29, 24, 555);
    g.fillSymX(21, 22, 548, 24, 23, 553, M.EMIT_CYAN_BRIGHT);

    // 2. Lower Cantilevered Chin Tines (Z = +195 .. +512, X = +-18 .. +-70, Y = -37 .. -10)
    g.fillSymSteppedLoftZ(195, 360, 4, 24, -37, 70, -10, 22, -32, 50, -12, M.HULL_MID, 4);
    g.fillSymSteppedLoftZ(360, 492, 4, 22, -32, 50, -12, 18, -25, 32, -15, M.HULL_PRIMARY, 3);
    // Recessed ochre collar & beveled ceramic-silver chin tip (Z = +488 .. +512)
    g.fillSymX(17, -26, 488, 33, -14, 492, M.TRIM_OCHRE);
    g.fillSymSteppedLoftZ(492, 509, 3, 18, -25, 31, -15, 19, -23, 26, -17, M.HULL_LIGHT, 0);
    g.fillSymX(19, -22, 509, 25, -18, 512, M.TRIM_SILVER);

    // 3. Through-Void Structural Tie-Trusses between Upper & Lower Tines (preserving open space between!)
    for (const tz of [256, 344, 428]) {
      g.fillSymX(27, -12, tz, 44, 14, tz + 12, M.STRUCT_DARK);
      g.carveSymX(31, -8, tz - 1, 40, 10, tz + 13); // True through-cavity inside tie-brace!
      g.fillSymX(27, -12, tz + 2, 31, 14, tz + 10, M.RIB_STEEL);
      g.fillSymX(40, -12, tz + 2, 44, 14, tz + 10, M.RIB_STEEL);
      g.fillSymX(29, -4, tz + 4, 31, 6, tz + 8, M.EMIT_CYAN_SOFT);
    }

    // 4. COLOSSAL MAIN BEAM CANNON (Z = +125 .. +490, centered at X=0, Y=0!)
    // Massive Forged Receiver Base Block (Z = +125 .. +252, X = -28..+28, Y = -22..+25)
    g.shellBox(-28, -22, 125, 28, 25, 252, 5, M.WEAPON_BODY);
    g.fillSymX(24, -17, 142, 33, 19, 238, M.RIB_STEEL);
    g.fillBox(-22, 23, 152, 22, 29, 242, M.HULL_MID);
    for (let z = 158; z <= 230; z += 18) {
      g.fillBox(-25, 25, z, 25, 31, z + 6, M.STRUCT_DARK);
    }
    g.fillBox(-27, -21, 244, 27, 23, 251, M.TRIM_OCHRE);

    // Heavy Segmented Twin-Rail Cannon Barrel (Z = +252 .. +456, X = -19..+19, Y = -16..+16)
    g.shellBox(-19, -16, 252, 19, 16, 456, 4, M.WEAPON_BODY);
    // Stepped upper & lower ceramic-titanium barrel rails
    g.fillBox(-14, 15, 256, 14, 21, 448, M.HULL_PRIMARY);
    g.fillBox(-10, 21, 260, 10, 23, 442, M.HULL_LIGHT);
    g.fillBox(-14, -21, 256, 14, -15, 448, M.HULL_PRIMARY);
    g.fillBox(-10, -23, 260, 10, -21, 442, M.HULL_LIGHT);

    // Carve central plasma bore & 10 recessed sequential capacitor chambers along Z = +262 .. +442!
    g.carveBox(-9, -9, 260, 9, 9, 492);
    for (let i = 0; i < 10; i++) {
      const sz = 262 + i * 18;
      // Heavy forged barrel clamping ring
      g.shellBox(-21, -21, sz, 21, 21, sz + 5, 3, M.RIB_STEEL);
      // Carve recessed capacitor windows on top, bottom & flanks (shallow 2-voxel lip so all 10 read clearly along grazing bow views!)
      g.carveBox(-9, 19, sz + 6, 9, 24, sz + 16);
      g.carveBox(-9, -24, sz + 6, 9, -19, sz + 16);
      g.carveSymX(16, -9, sz + 6, 20, 9, sz + 16);
      // Nested glowing capacitor coils (dormant dark-teal during cruise; ignite sequentially 1..10 during charge!)
      g.fillBox(-8, 19, sz + 7, 8, 21, sz + 15, M.EMIT_CYAN_BRIGHT);
      g.fillBox(-8, -21, sz + 7, 8, -19, sz + 15, M.EMIT_CYAN_BRIGHT);
      g.fillSymX(16, -7, sz + 7, 18, 7, sz + 15, M.EMIT_CYAN_BRIGHT);
      // Sleek longitudinal center spine bar (never blocks grazing forward sightline!)
      g.fillBox(-1, 20, sz + 6, 1, 22, sz + 16, M.STRUCT_DARK);
      g.fillBox(-1, -22, sz + 6, 1, -20, sz + 16, M.STRUCT_DARK);
      g.fillSymX(18, -1, sz + 6, 19, 1, sz + 16, M.STRUCT_DARK);
    }

    // Terraced Emitter Maw (Z = +450 .. +490)
    g.shellBox(-23, -20, 450, 23, 20, 474, 4, M.STRUCT_DARK);
    g.shellBox(-19, -16, 470, 19, 16, 490, 3, M.WEAPON_BODY);
    g.shellBox(-20, -17, 481, 20, 17, 485, 2, M.TRIM_OCHRE);
    g.shellBox(-18, -15, 487, 18, 15, 490, 2, M.HULL_LIGHT);
    g.carveBox(-12, -10, 452, 12, 10, 492);
    // 4 Inner magnetic focusing vanes inside the emitter throat
    g.fillSymX(10, -2, 460, 13, 2, 486, M.RIB_STEEL);
    g.fillBox(-2, 8, 460, 2, 11, 486, M.RIB_STEEL);
    g.fillBox(-2, -11, 460, 2, -8, 486, M.RIB_STEEL);
    // Deep glowing focal plasma lens inside cannon maw at Z = +453..+459
    g.fillBox(-11, -9, 453, 11, 9, 459, M.EMIT_WHITE_CYAN);
    g.fillSymX(11, -6, 464, 13, 6, 480, M.EMIT_CYAN_BRIGHT);

    // ------------------------------------------------------------------------
    // F. TERRACED 7-NOZZLE STERN & OVERHANGING DRIVE COWLINGS (Z = -560 .. -435)
    // ------------------------------------------------------------------------
    // Upper & Lower Cantilevered Drive Cowlings framing the 7 nozzles
    g.fillSteppedLoftZ(-518, -435, 6, -78, 32, 78, 44, -96, 36, 96, 49, M.HULL_PRIMARY, 4);
    g.fillSteppedLoftZ(-506, -435, 6, -68, -48, 68, -34, -90, -42, 90, -30, M.HULL_MID, 4);
    g.shellBox(-92, -36, -496, 92, 38, -435, 5, M.STRUCT_DARK);
    g.shellBox(-54, -44, -526, 54, 42, -475, 5, M.TRENCH_ABYSS);

    // Vertical armored splitter fins between main & flanking nozzles
    g.fillSymX(37, -34, -536, 43, 34, -468, M.RIB_STEEL);
    g.fillSymX(87, -20, -514, 93, 26, -452, M.RIB_STEEL);
    g.fillSymX(38, 24, -532, 42, 32, -524, M.TRIM_OCHRE);

    // 1. Central Colossal Twin-Chamber Main Nozzle (Z = -560)
    buildSteppedNozzle(g, 0, 0, -560, -482, 32, 24, 4, M.EMIT_CYAN_BRIGHT);
    thrusters.push({ pos: [0, 0, -558], radiusX: 30, radiusY: 22, length: 235 });

    // 2 & 3. Heavy Inner Flanking Nozzles (X = +-64, Y = +2, Z = -540)
    buildSteppedNozzle(g, -64, 2, -540, -470, 20, 19, 3, M.EMIT_CYAN_BRIGHT);
    buildSteppedNozzle(g,  64, 2, -540, -470, 20, 19, 3, M.EMIT_CYAN_BRIGHT);
    thrusters.push({ pos: [-64, 2, -538], radiusX: 18, radiusY: 17, length: 175 });
    thrusters.push({ pos: [ 64, 2, -538], radiusX: 18, radiusY: 17, length: 175 });

    // 4 & 5. Lower Ventral Auxiliary Nozzles (X = +-40, Y = -42, Z = -520)
    buildSteppedNozzle(g, -40, -42, -520, -458, 16, 13, 3, M.EMIT_CYAN_SOFT);
    buildSteppedNozzle(g,  40, -42, -520, -458, 16, 13, 3, M.EMIT_CYAN_SOFT);
    thrusters.push({ pos: [-40, -42, -518], radiusX: 14, radiusY: 11, length: 145 });
    thrusters.push({ pos: [ 40, -42, -518], radiusX: 14, radiusY: 11, length: 145 });

    // 6 & 7. Outer Cantilever Wing Nozzles (X = +-114, Y = +5, Z = -498)
    buildSteppedNozzle(g, -114, 5, -498, -444, 16, 13, 3, M.EMIT_CYAN_BRIGHT);
    buildSteppedNozzle(g,  114, 5, -498, -444, 16, 13, 3, M.EMIT_CYAN_BRIGHT);
    thrusters.push({ pos: [-114, 5, -496], radiusX: 14, radiusY: 11, length: 150 });
    thrusters.push({ pos: [ 114, 5, -496], radiusX: 14, radiusY: 11, length: 150 });

    // ------------------------------------------------------------------------
    // G. FINAL HANGAR VOLUME CARVE & PULSE TURRET BARBETTE PEDESTALS
    // ------------------------------------------------------------------------
    // Guarantee 100% clear interior volume for the 436-voxel Longitudinal Hangar (-308..+128) & Port Mouth!
    g.carveBox(-117, -22, -308, -20, 40, 76);
    g.carveBox(-104, -21,   54, -32, 32, 130);
    g.carveBox(-152, -17, -285, -115, 24, -155);

    const dorsalTurretCoords = [
      [-52, 47, 168], [52, 47, 168],
      [-62, 51,  62], [62, 51,  62],
      [-72, 51, -56], [72, 51, -56],
      [-66, 49, -250], [66, 49, -250]
    ];
    const cheekTurretCoords = [
      [-94, 23, 134], [94, 23, 134],
      [-56, 37, 268], [56, 37, 268]
    ];

    for (const [tx, ty, tz] of dorsalTurretCoords.concat(cheekTurretCoords)) {
      // Stepped octagonal voxel barbette pedestal on hull
      g.fillBox(tx - 12, ty - 7, tz - 10, tx + 12, ty + 1, tz + 10, M.STRUCT_DARK);
      g.fillBox(tx - 10, ty - 7, tz - 12, tx + 10, ty + 1, tz + 12, M.STRUCT_DARK);
      g.fillBox(tx - 10, ty + 1, tz - 10, tx + 10, ty + 3, tz + 10, M.RIB_STEEL);
      g.fillBox(tx - 8,  ty + 3, tz - 8,  tx + 8,  ty + 4, tz + 8,  M.TRIM_OCHRE);
      pulseMounts.push({ pos: [tx, ty + 4, tz], side: Math.sign(tx) });
    }

    // 4 Floating Outrigger Pulse Pods hovering in architectural formation around upper shoulders
    floatingPodMounts.push(
      { pos: [-128, 64,  98], side: -1 },
      { pos: [ 128, 64,  98], side:  1 },
      { pos: [-120, 70, -72], side: -1 },
      { pos: [ 120, 70, -72], side:  1 }
    );

    return {
      mesh: meshVoxelGrid(g),
      thrusters,
      pulseMounts,
      floatingPodMounts,
      mainBeamMuzzle: [0, 2, 496],
      mainBeamStartZ: 260,
      portHangarMouth: { x: -144, y: 2, z: -220, widthZ: 132, heightY: 42 },
      hangarOrigin: [-68, 0, 0],
      bridgeOrigin: [0, 76, 42]
    };
  }

  // ==========================================================================
  // 1B. FLAGSHIP PULSE TURRET HEAD & FLOATING OUTRIGGER PULSE POD (voxelSize=1)
  // ==========================================================================
  function buildPulseTurretHead() {
    const g = new ChunkVoxelGrid();
    // Sculpted stepped turret housing (X = -9..+9, Y = 0..12, Z = -12..+9)
    g.fillBox(-8, 0, -11, 8, 8, 8, M.HULL_PRIMARY);
    g.fillBox(-10, 2, -9, 10, 7, 4, M.STRUCT_DARK);
    g.fillBox(-7, 8, -9, 7, 11, 6, M.HULL_LIGHT);
    // Twin-tine rear counter-weight & ochre collar cheek tabs
    g.fillSymX(4, 3, -14, 8, 8, -10, M.HULL_MID);
    g.fillSymX(8, 3, -7, 10, 6, -2, M.TRIM_OCHRE);
    // Optical rangefinder hood on turret crown
    g.fillBox(-3, 11, -3, 3, 13, 4, M.STRUCT_DARK);
    g.fillBox(-2, 11, 4, 2, 12, 5, M.EMIT_CYAN_SOFT);

    // Twin stepped heavy pulse barrels jutting forward along +Z (Z = +7 .. +26)
    g.fillSymX(3, 3, 7, 6, 7, 24, M.WEAPON_BODY);
    g.fillSymX(3, 7, 8, 6, 9, 19, M.HULL_MID);
    g.fillSymX(2, 4, 13, 7, 6, 16, M.RIB_STEEL);
    // Glowing recessed cyan emitter muzzles & side capacitor coils
    g.carveSymX(4, 4, 22, 5, 6, 25);
    g.fillSymX(4, 4, 20, 5, 6, 22, M.EMIT_CYAN_BRIGHT);
    g.fillSymX(6, 4, 9, 7, 6, 18, M.EMIT_CYAN_SOFT);

    return {
      mesh: meshVoxelGrid(g),
      muzzles: [[-4.5, 5, 25], [4.5, 5, 25]]
    };
  }

  function buildFloatingPulsePod() {
    const g = new ChunkVoxelGrid();
    // Sleek cantilevered twin-tine floating outrigger platform (X = -15..+15, Y = -8..+6, Z = -30..+32)
    g.fillSymSteppedLoftZ(-26, 32, 4, 4, -5, 15, 4, 3, -3, 8, 3, M.HULL_PRIMARY, 0);
    g.fillSymX(3, -3, 26, 8, 3, 29, M.TRIM_OCHRE);
    g.fillSymX(4, -2, 29, 7, 2, 32, M.HULL_LIGHT);
    g.fillBox(-6, -6, -25, 6, 5, 18, M.STRUCT_DARK);
    g.fillBox(-9, 4, -14, 9, 6, 10, M.RIB_STEEL);
    g.fillBox(-7, 5, -8, 7, 7, 6, M.TRIM_OCHRE);
    // Hover grav-field underside glow bars & stepped aft micro-nozzle
    g.fillSymX(6, -6, -16, 10, -5, 14, M.EMIT_CYAN_SOFT);
    buildSteppedNozzle(g, 0, -1, -30, -20, 5, 4, 1, M.EMIT_CYAN_BRIGHT);
    return {
      mesh: meshVoxelGrid(g),
      turretMount: [0, 7, -1],
      thruster: { pos: [0, -1, -30], radiusX: 4, radiusY: 3, length: 30 }
    };
  }

  // ==========================================================================
  // 2. CLOSE-DEFENSE ESCORT: "AEGIS GUARD" (176 voxels long: Z = -88 .. +88)
  //    Compact, thick interlocking carapace + 6 Raised CIWS Sponson Mounts
  // ==========================================================================
  function buildAegisGuard() {
    const g = new ChunkVoxelGrid();

    // Heavy central dark structural core (Z = -74 .. +62, X = -17..+17, Y = -15..+15)
    g.shellBox(-17, -15, -74, 17, 15, 62, 4, M.STRUCT_DARK);

    // Thick interlocking dorsal & ventral ceramic carapace plates with stepped chine bevels
    g.fillSteppedLoftZ(-66, 54, 4, -23, 10, 23, 22, -16, 8, 16, 18, M.HULL_PRIMARY, 4);
    g.fillSteppedLoftZ(-60, 48, 4, -21, -22, 21, -9, -14, -17, 14, -8, M.HULL_MID, 4);

    // Transverse dark carapace seam slots (interlocking armor plate look!)
    for (const sz of [-36, 2]) {
      g.carveBox(-24, 17, sz, 24, 23, sz + 4);
      g.fillBox(-20, 15, sz, 20, 18, sz + 4, M.RIB_STEEL);
    }

    // Raised armored dorsal citadel & command visor at Z = +28
    g.fillSteppedLoftZ(-44, 30, 4, -12, 21, 12, 26, -9, 20, 9, 24, M.HULL_LIGHT, 0);
    g.fillBox(-13, 19, 20, 13, 23, 25, M.TRIM_OCHRE);
    g.fillBox(-8, 19, 29, 8, 21, 32, M.EMIT_CYAN_BRIGHT);
    g.fillBox(-2, 18, 29, 2, 22, 33, M.RIB_STEEL);

    // Sculpted Blunt Twin-Jaw Armored Ram Bow (Z = +46 .. +88) — beveled ceramic tips + recessed ochre collar!
    g.fillSymSteppedLoftZ(46, 76, 4, 5, -13, 21, 14, 4, -10, 15, 11, M.HULL_PRIMARY, 3);
    // Recessed gunmetal & ochre collar band at Z = +76 .. +80
    g.fillSymX(4, -10, 76, 15, 11, 79, M.STRUCT_DARK);
    g.fillSymX(4, -9,  77, 16, 10, 80, M.TRIM_OCHRE);
    // Tapered light-ceramic beveled ram jaws at Z = +80 .. +88 (NO flat brown wall!)
    g.fillSymSteppedLoftZ(80, 87, 2, 4, -9, 14, 10, 5, -6, 11, 7, M.HULL_LIGHT, 0);
    g.fillSymX(5, -4, 87, 10, 5, 88, M.TRIM_SILVER);
    // Deep recessed dark jaw intake grille & glowing bow sensor slit between jaws
    g.fillBox(-5, -8, 46, 5, 9, 68, M.TRENCH_ABYSS);
    for (let y = -5; y <= 6; y += 4) {
      g.fillBox(-6, y, 62, 6, y + 1, 67, M.RIB_STEEL);
    }
    g.fillBox(-3, -1, 66, 3, 3, 69, M.EMIT_CYAN_SOFT);

    // Stubby thick lateral armor shields / short wings (X = +-17 .. +-36, Z = -50 .. +34)
    g.fillSymSteppedLoftZ(-50, 34, 4, 17, -12, 36, 12, 17, -8, 29, 9, M.HULL_MID, 4);
    g.fillSymSteppedLoftZ(-44, 26, 5, 22, 11, 33, 15, 20, 8, 27, 12, M.HULL_PRIMARY, 0);
    // Segmented recessed lateral conduit slot
    g.carveSymX(29, -3, -40, 37, 4, 24);
    g.fillSymX(27, -3, -40, 31, 4, 24, M.TRENCH_ABYSS);
    fillSegmentedConduitZ(g, 30, -1, 32, 2, -36, 20, 14, 6, M.EMIT_CYAN_SOFT, true);

    // Ventral armored keel skids
    g.fillSymX(7, -25, -48, 13, -20, 26, M.STRUCT_DARK);
    g.fillBox(-4, -22, -44, 4, -19, 22, M.EMIT_AZURE_DEEP);

    // 6 Prominent Raised CIWS Point-Defense Sponson Barbettes
    const ciwsMounts = [
      { pos: [-18, 20,  32], up:  1 },
      { pos: [ 18, 20,  32], up:  1 },
      { pos: [-28, 14, -14], up:  1 },
      { pos: [ 28, 14, -14], up:  1 },
      { pos: [-16, -20, 14], up: -1 },
      { pos: [ 16, -20, 14], up: -1 }
    ];
    for (const m of ciwsMounts) {
      const [mx, my, mz] = m.pos;
      const sy = m.up > 0 ? my - 5 : my;
      g.fillBox(mx - 7, sy, mz - 7, mx + 7, sy + 5, mz + 7, M.STRUCT_DARK);
      g.fillBox(mx - 6, m.up > 0 ? my - 2 : my + 1, mz - 6, mx + 6, m.up > 0 ? my : my + 3, M.RIB_STEEL);
      g.fillBox(mx - 5, my - 1, mz - 5, mx + 5, my + 1, mz + 5, M.TRIM_OCHRE);
    }

    // Stout twin-nozzle stepped stern (Z = -88 .. -62)
    g.shellBox(-25, -17, -78, 25, 17, -60, 4, M.STRUCT_DARK);
    g.fillBox(-22, 15, -76, 22, 20, -60, M.HULL_PRIMARY);
    buildSteppedNozzle(g, -12, 0, -88, -65, 9, 10, 2, M.EMIT_CYAN_BRIGHT);
    buildSteppedNozzle(g,  12, 0, -88, -65, 9, 10, 2, M.EMIT_CYAN_BRIGHT);

    return {
      mesh: meshVoxelGrid(g),
      ciwsMounts,
      thrusters: [
        { pos: [-12, 0, -87], radiusX: 8, radiusY: 9, length: 68 },
        { pos: [ 12, 0, -87], radiusX: 8, radiusY: 9, length: 68 }
      ]
    };
  }

  // Articulating Rapid-Fire CIWS Turret (1x1x1 voxel grid)
  function buildCIWSTurret() {
    const g = new ChunkVoxelGrid();
    g.fillBox(-4, 0, -5, 4, 5, 4, M.STRUCT_DARK);
    g.fillBox(-5, 1, -4, 5, 4, 2, M.HULL_MID);
    g.fillBox(-3, 5, -4, 3, 7, 3, M.HULL_LIGHT);
    // Radar tracking dome / visor
    g.fillBox(-2, 6, 1, 2, 8, 4, M.TRIM_OCHRE);
    g.set(0, 7, 4, M.EMIT_CYAN_BRIGHT);
    // Twin rapid-fire stepped barrels jutting cleanly forward from housing (Z = +4 .. +16)
    g.fillSymX(2, 2, 4, 3, 4, 14, M.WEAPON_BODY);
    g.fillSymX(2, 3, 14, 3, 4, 16, M.TRIM_SILVER);
    g.fillSymX(1, 2, 7, 4, 5, 10, M.RIB_STEEL);
    return {
      mesh: meshVoxelGrid(g),
      muzzles: [[-2.5, 3.5, 16.5], [2.5, 3.5, 16.5]]
    };
  }

  // ==========================================================================
  // 3. VANGUARD MISSILE CRUISER: "LANCE VANGUARD" (208 voxels: Z = -104 .. +104)
  //    Elongated twin-tine spearhead + Wide Cantilevered 16-Cell Missile Wings
  // ==========================================================================
  function buildLanceVanguard() {
    const g = new ChunkVoxelGrid();
    const launchCells = [];

    // Slender elongated central fuselage (Z = -88 .. +46, X = -15..+15, Y = -12..+14)
    g.shellBox(-15, -12, -88, 15, 14, 46, 3, M.STRUCT_DARK);
    g.fillSteppedLoftZ(-80, 50, 5, -17, 10, 17, 18, -11, 8, 11, 15, M.HULL_PRIMARY, 3);
    g.fillSteppedLoftZ(-74, 38, 5, -14, -16, 14, -9, -9, -13, 9, -8, M.HULL_MID, 3);

    // Sleek forward-raked dorsal sensor bridge & mast
    g.fillSteppedLoftZ(-34, 18, 4, -8, 17, 8, 23, -5, 16, 5, 20, M.HULL_LIGHT, 0);
    g.fillBox(-6, 18, 17, 6, 20, 20, M.EMIT_CYAN_BRIGHT);
    g.fillBox(-2, 22, -30, 2, 27, -12, M.HULL_PRIMARY);
    g.fillBox(-2, 24, -14, 2, 26, -10, M.TRIM_OCHRE);

    // Ventral sensor keel fin (gives distinct side silhouette from Aegis Guard!)
    g.fillSteppedLoftZ(-56, 22, 5, -3, -23, 3, -14, -2, -19, 2, -12, M.HULL_MID, 0);
    g.fillBox(-2, -22, -50, 2, -20, -40, M.TRIM_OCHRE);

    // Long graceful forward twin-tine needle prow (Z = +36 .. +104, 68 voxels of reach!)
    g.fillSymSteppedLoftZ(36, 90, 4, 4, -6, 17, 10, 3, -4, 10, 5, M.HULL_LIGHT, 0);
    // Recessed ochre collar at Z = +90..+94 + silver-ceramic needle tips at Z = +94..+104!
    g.fillSymX(3, -4, 90, 10, 5, 93, M.TRIM_OCHRE);
    g.fillSymSteppedLoftZ(93, 102, 3, 3, -3, 9, 4, 3, -2, 6, 3, M.HULL_LIGHT, 0);
    g.fillSymX(3, -1, 102, 5, 2, 104, M.TRIM_SILVER);
    // Glowing central rail & tie-bar between forward tines
    g.fillBox(-3, -3, 34, 3, 4, 66, M.TRENCH_ABYSS);
    g.fillBox(-1, 0, 38, 1, 2, 64, M.EMIT_CYAN_SOFT);
    g.fillBox(-5, -2, 56, 5, 3, 60, M.RIB_STEEL);

    // Wide Swept-Outward Cantilevered Missile Launch Wings (X = +-15 .. +-52, Z = -56 .. +36)
    g.fillSymSteppedLoftZ(-56, 36, 4, 15, -7, 50, 8, 15, -5, 43, 7, M.HULL_PRIMARY, 3);
    // Forward-cantilevered outer wingtip twin-prongs (echoing fleet motif on wingtips!)
    g.fillSymSteppedLoftZ(-50, 44, 4, 44, -3, 53, 5, 46, -2, 51, 3, M.HULL_MID, 0);
    g.fillSymX(46, -2, 38, 51, 3, 42, M.TRIM_OCHRE);
    fillSegmentedConduitZ(g, 50, 0, 53, 2, -44, 30, 14, 6, M.EMIT_CYAN_SOFT, true);
    g.fillSymX(20, 7, 28, 42, 9, 34, M.HULL_LIGHT);

    // Carve 2x4 = 8 Directional Repeating Missile Silo Cells on EACH wing (16 total!)
    const cellXs = [23, 35];
    const cellZs = [18, 2, -14, -30];
    for (const side of [-1, 1]) {
      // Raised dark armored VLS launch deck coaming
      const wx0 = side > 0 ? 18 : -41;
      const wx1 = side > 0 ? 41 : -18;
      g.fillBox(wx0, 7, -38, wx1, 10, 26, M.RIB_STEEL);

      for (const cxAbs of cellXs) {
        for (const cz of cellZs) {
          const cx = side * cxAbs;
          // Deep gunmetal silo tube & open armored hatch lip
          g.fillBox(cx - 4, -5, cz - 5, cx + 4, 10, cz + 5, M.STRUCT_DARK);
          g.carveBox(cx - 3, -3, cz - 3, cx + 3, 11, cz + 3);
          // Raised blast-deflector hatch cover on outboard/aft edge + ochre collar
          g.fillBox(cx - 4, 9, cz - 5, cx + 4, 11, cz - 4, M.TRIM_OCHRE);
          g.fillBox(cx - 4, 9, cz + 4, cx + 4, 10, cz + 5, M.HULL_LIGHT);
          // Visible seated voxel missile warhead peeking inside silo!
          g.fillBox(cx - 1, 2, cz - 1, cx + 1, 7, cz + 1, M.HULL_LIGHT);
          g.fillBox(cx - 1, 7, cz - 1, cx + 1, 8, cz + 1, M.EMIT_AMBER_HOT);
          launchCells.push({ pos: [cx, 10, cz], side });
        }
      }
    }

    // Wide Low-Profile 3-Nozzle Terraced Stern (Z = -104 .. -78)
    g.shellBox(-32, -10, -94, 32, 12, -78, 3, M.STRUCT_DARK);
    g.fillBox(-28, 11, -90, 28, 14, -76, M.HULL_PRIMARY);
    buildSteppedNozzle(g,   0, 0, -104, -82, 8, 8, 2, M.EMIT_CYAN_BRIGHT);
    buildSteppedNozzle(g, -21, 0, -100, -80, 7, 6, 2, M.EMIT_CYAN_SOFT);
    buildSteppedNozzle(g,  21, 0, -100, -80, 7, 6, 2, M.EMIT_CYAN_SOFT);

    return {
      mesh: meshVoxelGrid(g),
      launchCells,
      thrusters: [
        { pos: [  0, 0, -103], radiusX: 7, radiusY: 7, length: 82 },
        { pos: [-21, 0,  -99], radiusX: 6, radiusY: 5, length: 62 },
        { pos: [ 21, 0,  -99], radiusX: 6, radiusY: 5, length: 62 }
      ]
    };
  }

  // Physical Voxel Missile (18 voxels long: Z = -9 .. +9, X = -2..+2, Y = -2..+2, voxelSize = 1.0!)
  function buildVoxelMissile() {
    const g = new ChunkVoxelGrid();
    g.fillBox(-1, -1, -7, 1, 1, 6, M.HULL_LIGHT);
    g.fillBox(-1, -1, 1, 1, 1, 3, M.TRIM_OCHRE);
    g.fillBox(-1, -1, 6, 1, 1, 7, M.EMIT_AMBER_SOFT);
    g.fillBox(0, 0, 7, 0, 0, 9, M.EMIT_AMBER_HOT);
    // 4 Cruciform tail fins (-Z) & forward steering strakes
    g.fillBox(-2, 0, -8, 2, 0, -4, M.WEAPON_BODY);
    g.fillBox(0, -2, -8, 0, 2, -4, M.WEAPON_BODY);
    g.fillBox(-2, 0, 3, 2, 0, 5, M.STRUCT_DARK);
    g.fillBox(0, -2, 3, 0, 2, 5, M.STRUCT_DARK);
    g.fillBox(-1, -1, -9, 1, 1, -8, M.EMIT_CYAN_BRIGHT);
    return {
      mesh: meshVoxelGrid(g, { ao: false })
    };
  }

  // ==========================================================================
  // 4. FLEET SHUTTLE: "DART TENDER" (28 voxels long: Z = -14 .. +14, 17 wide, 9 tall)
  //    Distills the fleet's twin-tine motif into a crisp 1/40th-scale craft!
  // ==========================================================================
  function buildDartShuttle() {
    const g = new ChunkVoxelGrid();
    // Main stepped fuselage (Z = -12 .. +8, X = -3..+3, Y = -2..+2)
    g.fillBox(-3, -2, -11, 3, 2, 7, M.HULL_PRIMARY);
    g.fillBox(-2, 2, -9, 2, 3, 4, M.HULL_LIGHT);
    g.fillBox(-1, 3, -8, 1, 4, -1, M.HULL_MID); // Dorsal spine fin
    // Twin-tine notched prow (Z = +7 .. +14, X = +-1..+-3) with crisp 1-voxel ochre collar!
    g.fillSymX(1, -1, 7, 3, 1, 11, M.HULL_LIGHT);
    g.fillSymX(2, -1, 11, 3, 1, 12, M.TRIM_OCHRE);
    g.fillSymX(2,  0, 12, 3, 1, 14, M.HULL_LIGHT);
    // Dark recessed canopy frame & soft cyan cockpit visor
    g.fillBox(-2, 2, 3, 2, 3, 7, M.STRUCT_DARK);
    g.fillBox(-1, 2, 5, 1, 3, 7, M.EMIT_CYAN_SOFT);
    // Cantilevered swept winglets (X = +-4..+-8, Z = -10 .. +2)
    g.fillSymX(4, -1, -9, 6, 1, 2, M.HULL_MID);
    g.fillSymX(7,  0, -10, 8, 1, 0, M.HULL_PRIMARY);
    g.fillSymX(8,  0, -9, 8, 1, -7, M.TRIM_OCHRE);
    // Underside landing skids
    g.fillSymX(2, -3, -8, 3, -2, 4, M.STRUCT_DARK);
    // Twin rear thruster nozzles at Z = -14 .. -11
    g.fillSymX(1, -1, -14, 3, 1, -11, M.WEAPON_BODY);
    g.fillSymX(2,  0, -14, 2, 0, -13, M.EMIT_CYAN_BRIGHT);

    return {
      mesh: meshVoxelGrid(g),
      thrusters: [
        { pos: [-2, 0, -14], radiusX: 1.4, radiusY: 1.4, length: 16 },
        { pos: [ 2, 0, -14], radiusX: 1.4, radiusY: 1.4, length: 16 }
      ]
    };
  }

  SF.Ships = {
    buildFlagship,
    buildPulseTurretHead,
    buildFloatingPulsePod,
    buildAegisGuard,
    buildCIWSTurret,
    buildLanceVanguard,
    buildVoxelMissile,
    buildDartShuttle
  };
})(window);
