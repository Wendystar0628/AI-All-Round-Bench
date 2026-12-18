(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const { VoxelGrid } = App.Voxel;
  const { MAT } = App.Palette;
  const { clamp, lerp, hash3 } = App.Math;

  function pickArmor(x, y, z, preferWarm) {
    const h = hash3(Math.floor(x / 10), Math.floor(y / 6), Math.floor(z / 14), 17);
    if (preferWarm && h > 0.72) return MAT.ARMOR_WARM;
    if (h > 0.82) return MAT.ARMOR_LIGHT;
    if (h < 0.16) return MAT.ARMOR_MID;
    if (h < 0.05) return MAT.ARMOR_PANEL_DARK;
    return MAT.ARMOR_MAIN;
  }

  /**
   * Build the Colossal Flagship "Aurelia-Cleft / 曜骨号"
   * Exact length: 1120 voxels (Z from -560 to +559). Width ~392. Height ~216.
   * Design motif: Forward-cantilevered split ceramic blades framing deep obsidian trenches,
   * bronze collar trim, solar-amber weapon/reactor seams, ion-cyan propulsion throats.
   * Returns { meshData, thrusters, pulseMounts, hangarDoor, beamMuzzle }
   */
  function buildFlagship() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    // ------------------------------------------------------------------
    // 1. CORE SPINE & STRUCTURAL KEEL (Z: -510 .. +290)
    // ------------------------------------------------------------------
    for (let z = -510; z <= 290; z += 2) {
      const zn = (z + 510) / 800; // 0 aft -> 1 fore
      // Waist tapers gently aft and swells majestically mid-ship
      const hw = Math.round(58 + 38 * Math.sin(clamp(zn, 0, 1) * Math.PI * 0.92) + (z < -260 ? (z + 260) * 0.08 : 0));
      const topY = Math.round(44 + 18 * Math.sin(clamp(zn, 0, 1) * Math.PI * 0.85));
      const botY = Math.round(-44 - 18 * Math.sin(clamp(zn * 1.1, 0, 1) * Math.PI));

      // Keep central inner hull hollow-ish where unseen, build thick outer frame
      // Top armor skin + deep obsidian structural backing
      for (let x = 0; x <= hw; x++) {
        const drop = x > hw - 16 ? Math.floor((x - (hw - 16)) * 0.7) : 0;
        const slope = x > hw - 6 ? Math.floor((x - (hw - 6)) * 1.1) : 0;
        const ty = topY - drop;
        const by = botY + slope + Math.floor(x * 0.14);

        // Broader, calmer armored carapace rhythm (every 84v instead of 64v) for colossal scale!
        const inTrenchZ = ((z + 600) % 84) < 4 && z > -420 && z < 230;
        const inRibZ = ((z + 600) % 84) === 2;
        const isHullEdge = x >= hw - 3;

        if (x === hw || x === hw - 1 || isHullEdge) {
          // Outer armor side skirt (thick stepped layers)
          for (let y = by; y <= ty; y += 2) {
            const sideSlot = (y > -10 && y < 12) && ((z + 600) % 48) < 10 && x >= hw - 2;
            const mat = sideSlot
              ? MAT.OBS_DEEP
              : inTrenchZ
                ? (inRibZ ? MAT.BRONZE_DARK : MAT.OBS_DARK)
                : (Math.abs(y) < 3 ? MAT.OBS_RIB : pickArmor(x, y, z, true));
            g.set(x, y, z, mat);
            g.set(x, y, z + 1, mat);
            g.set(x, y + 1, z, mat);
            g.set(x, y + 1, z + 1, mat);
          }
        } else {
          // Top carapace shell (only top 3-4 voxels + deep trench floor)
          const tMat = inTrenchZ
            ? (inRibZ ? MAT.BRONZE : MAT.OBS_DARK)
            : (x < 10 ? MAT.ARMOR_PANEL_DARK : pickArmor(x, ty, z, x > 40));
          const groove = inTrenchZ ? 4 : 0;
          g.set(x, ty - groove, z, tMat);
          g.set(x, ty - groove, z + 1, tMat);
          g.set(x, ty - groove - 1, z, MAT.OBS_DARK);
          g.set(x, ty - groove - 1, z + 1, MAT.OBS_DARK);
          if (groove > 0 && x % 12 < 2) {
            g.set(x, ty - groove + 1, z, MAT.EMIS_AMBER_SOFT);
          }
          // Step wall along trench lip
          if (!inTrenchZ && (((z + 600) % 64) === 5 || ((z + 600) % 64) === 63)) {
            for (let dy = 0; dy < 4; dy++) {
              g.set(x, ty - dy, z, MAT.OBS_RIB);
            }
          }
          // Ventral armor skin (thick stepped underside!)
          const bMat = inTrenchZ ? MAT.OBS_DARK : pickArmor(x, by, z, false);
          const vGroove = inTrenchZ ? 3 : 0;
          g.set(x, by + vGroove, z, bMat);
          g.set(x, by + vGroove, z + 1, bMat);
          g.set(x, by + vGroove + 1, z, MAT.OBS_DEEP);
          g.set(x, by + vGroove + 1, z + 1, MAT.OBS_DEEP);
          if (inRibZ && x > 14 && x < hw - 10) {
            g.set(x, by + 2, z, MAT.BRONZE_DARK);
          }
        }
      }

      // Close solid bevel edges at z boundaries when hw changes
      if (z === -510 || z === 290) {
        g.box(0, botY, z, hw, topY, z + 1, MAT.OBS_DARK);
      }
    }

    // ------------------------------------------------------------------
    // 2. DRAMATIC CANTILEVERED DORSAL ARMOR PLATES (Layered ceramic carapace!)
    //    Quiet calm broad plates separated by deep obsidian shadow gaps & amber conduits
    // ------------------------------------------------------------------
    const dorsalPlates = [
      { z0: -250, z1: -110, x0: 26, x1: 88, y0: 44, y1: 60, bevel: 10 },
      { z0: -92,  z1: 88,   x0: 32, x1: 104, y0: 48, y1: 68, bevel: 12 },
      { z0: 106,  z1: 238,  x0: 38, x1: 96,  y0: 44, y1: 64, bevel: 11 },
      { z0: -415, z1: -270, x0: 22, x1: 76,  y0: 42, y1: 58, bevel: 8 }
    ];
    for (const p of dorsalPlates) {
      // Standoff dark structural struts beneath plate so it floats slightly over the seam
      for (let sz = p.z0 + 12; sz <= p.z1 - 12; sz += 28) {
        g.box(p.x0 + 6, p.y0 - 10, sz, p.x1 - 12, p.y0, sz + 6, MAT.OBS_RIB);
      }
      for (let z = p.z0; z <= p.z1; z += 2) {
        const edgeZ = Math.min(z - p.z0, p.z1 - z);
        const taper = edgeZ < 16 ? Math.floor((16 - edgeZ) * 0.9) : 0;
        const xEnd = p.x1 - taper;
        for (let x = p.x0; x <= xEnd; x++) {
          const drop = x > xEnd - p.bevel ? Math.floor((x - (xEnd - p.bevel)) * 0.85) : 0;
          const h = p.y1 - drop;
          const isLead = z <= p.z0 + 4 || z >= p.z1 - 4;
          const isTrim = (x === xEnd || x === xEnd - 1) && z > p.z0 + 14 && z < p.z1 - 14;
          const m = isTrim ? MAT.BRONZE : isLead ? MAT.ARMOR_LIGHT : pickArmor(x, h, z, true);
          g.box(x, p.y0, z, x, h, z + 1, m);
        }
      }
      // Subtle recessed amber seam glowing inside gap along inner edge
      g.box(p.x0 - 2, p.y0 + 2, p.z0 + 14, p.x0 - 1, p.y0 + 4, p.z1 - 14, MAT.EMIS_AMBER_SOFT);
      // Fleet gold insignia stripe across mid-plate
      const midZ = Math.floor((p.z0 + p.z1) * 0.5);
      g.paintBox(p.x0 + 4, p.y0 + 6, midZ - 5, p.x1 - 16, p.y1 + 2, midZ + 5, MAT.BAND_GOLD, MAT.ARMOR_MAIN);
      g.paintBox(p.x0 + 4, p.y0 + 6, midZ - 5, p.x1 - 16, p.y1 + 2, midZ + 5, MAT.BAND_GOLD, MAT.ARMOR_LIGHT);
      g.paintBox(p.x0 + 4, p.y0 + 6, midZ - 5, p.x1 - 16, p.y1 + 2, midZ + 5, MAT.BAND_GOLD, MAT.ARMOR_WARM);
    }

    // ------------------------------------------------------------------
    // 3. SPLIT CANTILEVERED BOW BLADES (Z: +165 .. +559) — Signature Silhouette!
    //    Twin colossal forward prongs flanking the spine siege beam cannon
    //    Exact bow tip reaches Z = +559 (total length = 559 - (-560) + 1 = 1120 voxels!)
    // ------------------------------------------------------------------
    for (let z = 165; z <= 559; z += 2) {
      const t = (z - 165) / 394; // 0 shoulder -> 1 bow tip
      // Inner edge flares gently then narrows around the giant beam muzzle gap
      const innerX = Math.round(36 + 14 * Math.sin(t * Math.PI * 0.9) - 10 * t);
      // Outer edge sweeps forward into dramatic razor-stepped prow
      const outerX = Math.round(138 - 84 * Math.pow(t, 1.25));
      const bladeW = Math.max(10, outerX - innerX);

      // Upper jaw blade (sweeps gently downward forward)
      const upTop = Math.round(62 - 38 * Math.pow(t, 1.15));
      const upBot = Math.round(14 - 8 * t);
      // Lower jaw blade (sweeps gently upward forward — creates iconic open side slit!)
      const loTop = Math.round(-12 + 4 * t);
      const loBot = Math.round(-56 + 34 * Math.pow(t, 1.18));

      // Vertical stepped chamfer profile (calmer 56v panel rhythm + bronze seam accent!)
      const ribZone = (z % 56) < 2;
      const slitGap = z > 230 && z < 505;
      // Side armored radiator/coil viewing windows letting amber cannon coils glint through bow flanks!
      const coilView = z > 250 && z < 475 && (z % 44) >= 12 && (z % 44) <= 32;

      // Upper blade shell
      for (let x = innerX; x <= outerX; x++) {
        const edgeFrac = (x - innerX) / Math.max(1, bladeW);
        const stepDown = edgeFrac > 0.65 ? Math.floor((edgeFrac - 0.65) * 44) : 0;
        const innerLip = edgeFrac < 0.14 ? 4 : 0;
        const ty = upTop - stepDown - innerLip;
        const by = upBot;
        if (ty < by) continue;

        const mTop = ribZone
          ? MAT.BRONZE_DARK
          : (edgeFrac < 0.18 && z > 210 ? MAT.BRONZE : pickArmor(x, ty, z, edgeFrac < 0.5));
        g.box(x, ty - 3, z, x, ty, z + 1, mTop);
        g.box(x, by, z, x, by + 3, z + 1, MAT.OBS_DARK);
        if (x === outerX || x === outerX - 1 || x === innerX || x === innerX + 1) {
          g.box(x, by, z, x, ty, z + 1, x <= innerX + 1 ? MAT.BRONZE_DARK : (ribZone ? MAT.BRONZE_DARK : MAT.ARMOR_MID));
          if (coilView && x === outerX) {
            const cTop = Math.min(ty - 4, by + 11);
            g.box(x, by + 4, z, x, cTop, z + 1, ((z % 44) >= 18 && (z % 44) <= 26) ? MAT.EMIS_AMBER_CORE : MAT.OBS_DEEP);
          }
        }
        // Subtle recessed glowing amber channel along inner cheek facing beam cannon!
        if (x === innerX && z > 200 && z < 525 && (z % 16) < 10) {
          g.box(x, by + 4, z, x, by + 6, z + 1, MAT.EMIS_AMBER_CORE);
        }
      }

      // Lower blade shell (separate cantilevered prong!)
      for (let x = innerX + 2; x <= outerX - 4; x++) {
        const edgeFrac = (x - innerX) / Math.max(1, bladeW);
        const stepUp = edgeFrac > 0.6 ? Math.floor((edgeFrac - 0.6) * 36) : 0;
        const by = loBot + stepUp;
        const ty = loTop;
        if (ty < by) continue;
        const mBot = ribZone ? MAT.OBS_RIB : pickArmor(x, by, z, false);
        g.box(x, by, z, x, by + 3, z + 1, mBot);
        g.box(x, ty - 3, z, x, ty, z + 1, MAT.OBS_DARK);
        if (x >= outerX - 5 || x <= innerX + 3) {
          g.box(x, by, z, x, ty, z + 1, x <= innerX + 3 ? MAT.OBS_RIB : MAT.ARMOR_MID);
        }
      }

      // Vertical bridging struts between upper & lower jaw blade (leaving stars visible through the bow slit!)
      if (!slitGap || (z % 52) < 10) {
        g.box(innerX + 8, loTop, z, innerX + 22, upBot, z + 1, z % 52 < 4 ? MAT.BRONZE_DARK : MAT.OBS_RIB);
      }

      // Crisp forward bronze/gold leading accent tips + subtle amber bow beacon pips at prow!
      if (z > 495) {
        g.paintBox(innerX, loBot, z, outerX, upTop, z + 1, MAT.ARMOR_LIGHT, MAT.ARMOR_MAIN);
        if (z >= 546) {
          g.box(innerX + 2, upBot + 1, z, outerX - 4, upBot + 3, z + 1, MAT.BAND_GOLD);
        }
        if (z >= 556) {
          g.box(innerX + 4, upBot + 4, z, innerX + 6, upBot + 6, z + 1, MAT.EMIS_AMBER_CORE);
        }
      }
      // Subtle teal tactical band near bow shoulders
      if (z >= 290 && z <= 304) {
        g.paintBox(innerX + 8, upBot, z, outerX, upTop + 2, z + 1, MAT.BAND_TEAL, MAT.ARMOR_MAIN);
      }
    }

    // ------------------------------------------------------------------
    // 4. COLOSSAL SPINE BEAM CANNON (Z: +160 .. +524) — Largest Weapon on Ship!
    //    Armored breech collar, stepped longitudinal rails, glowing amber plasma coils,
    //    concentric focus rings & deep blazing throat cavern.
    // ------------------------------------------------------------------
    // Breech collar housing (deep armored cradle)
    g.box(0, -26, 152, 42, 38, 224, MAT.OBS_DARK);
    g.box(0, -18, 160, 48, 30, 212, MAT.SLATE_TECH);
    g.box(0, 28, 168, 36, 44, 216, MAT.ARMOR_MAIN);
    g.box(0, 32, 174, 32, 46, 206, MAT.BRONZE);
    // Twin massive stepped accelerator rails extending out to Z = +524
    for (let z = 200; z <= 524; z += 2) {
      const bt = (z - 200) / 324;
      const rx = Math.round(28 - 8 * bt);
      // Four corner rail jaws enclosing a glowing open plasma bore!
      g.box(rx - 10, 8, z, rx, 22, z + 1, (z % 24 < 6) ? MAT.BRONZE : MAT.SLATE_TECH);
      g.box(rx - 10, -22, z, rx, -8, z + 1, (z % 24 < 6) ? MAT.BRONZE : MAT.SLATE_TECH);
      g.box(rx - 6, -8, z, rx + 2, 8, z + 1, (z % 18 < 6) ? MAT.OBS_RIB : MAT.OBS_DEEP);

      // Glowing amber core coil segments visible INSIDE the rails!
      const isCoil = (z % 20) < 12;
      if (isCoil) {
        g.box(rx - 13, 10, z, rx - 11, 18, z + 1, MAT.EMIS_AMBER_CORE);
        g.box(rx - 13, -18, z, rx - 11, -10, z + 1, MAT.EMIS_AMBER_CORE);
        // Inner lower/upper accelerator floor strip
        g.box(0, 12, z, rx - 14, 15, z + 1, MAT.EMIS_AMBER_SOFT);
        g.box(0, -15, z, rx - 14, -12, z + 1, MAT.EMIS_AMBER_SOFT);
      }

      // Exposed radiator fins along upper crown
      if ((z % 16) < 4 && z > 220 && z < 490) {
        g.box(rx - 8, 22, z, rx - 2, 30, z + 1, MAT.ARMOR_PANEL_DARK);
        g.box(rx - 7, 29, z, rx - 3, 31, z + 1, MAT.BRONZE);
      }
    }
    // 3 concentric stepped focus muzzle rings framing the cavern throat!
    const ringZs = [330, 422, 502];
    for (let ri = 0; ri < ringZs.length; ri++) {
      const rz = ringZs[ri];
      const rad = 29 - ri * 4;
      g.box(0, rad - 4, rz, rad, rad + 4, rz + 10, MAT.BRONZE);
      g.box(0, -rad - 4, rz, rad, -rad + 4, rz + 10, MAT.BRONZE);
      g.box(rad - 5, -rad, rz, rad + 5, rad, rz + 10, MAT.TITANIUM_BRIGHT);
      g.box(0, rad - 6, rz + 3, rad - 5, rad - 4, rz + 7, MAT.EMIS_AMBER_WHITE);
      g.box(0, -rad + 4, rz + 3, rad - 5, -rad + 6, rz + 7, MAT.EMIS_AMBER_WHITE);
    }
    // Deep recessed blazing emitter cavity (Z = 180..255)
    g.box(0, -14, 195, 16, 14, 240, MAT.EMIS_AMBER_CORE);
    g.box(0, -9, 238, 10, 9, 246, MAT.EMIS_AMBER_WHITE);

    // ------------------------------------------------------------------
    // 5. LATERAL OUTRIGGER SPONSORS & STEPPED SIDE WING BLADES (Width ~392!)
    //    Dramatic side breadth with hollow vertical gaps between core hull & wings
    // ------------------------------------------------------------------
    for (let z = -340; z <= 185; z += 2) {
      const wt = (z + 340) / 525; // 0 aft -> 1 fore
      // Wing expands boldly mid-aft then sweeps forward tapering
      const inner = 86 + (z > 40 ? Math.floor((z - 40) * 0.14) : 0);
      const outer = Math.round(138 + 58 * Math.sin(clamp(wt * 1.15, 0, 1) * Math.PI) + (z < -120 ? 18 : 0));
      if (outer <= inner + 8) continue;

      const thickTop = Math.round(28 - 10 * Math.abs(wt - 0.45));
      const thickBot = Math.round(-26 + 8 * Math.abs(wt - 0.45));
      const isStrutZ = ((z + 400) % 58) < 12;

      // Cross-connection cantilevered box ribs spanning the negative-space slot!
      if (isStrutZ) {
        g.box(inner - 24, -12, z, inner + 14, 14, z + 1, MAT.OBS_RIB);
        g.box(inner - 22, -6, z, inner + 10, 6, z + 1, MAT.BRONZE_DARK);
        g.box(inner - 14, 14, z, inner + 4, 19, z + 1, MAT.ARMOR_MAIN);
      }

      // Outer armored sponsor wing blade (carved open mid-wing docking approach notch for Hangar Portal!)
      const inHangarNotch = (z >= -108 && z <= 48);
      if (!inHangarNotch) {
        for (let x = inner; x <= outer; x++) {
          const ef = (x - inner) / Math.max(1, outer - inner);
          const top = thickTop - Math.floor(ef * 12);
          const bot = thickBot + Math.floor(ef * 10);
          const notch = ((z + 400) % 58) < 3;
          const m = notch ? MAT.OBS_DARK : (ef > 0.85 ? MAT.ARMOR_LIGHT : pickArmor(x, top, z, ef < 0.35));
          g.box(x, top - 3, z, x, top, z + 1, m);
          g.box(x, bot, z, x, bot + 3, z + 1, m);
          if (x === outer || x === outer - 1 || x === inner || x === inner + 1) {
            g.box(x, bot, z, x, top, z + 1, x >= outer - 1 ? MAT.BRONZE_DARK : MAT.OBS_DARK);
          }
          // Continuous side cyan-slate ion accent line along mid-outer edge!
          if (x === outer && z > -260 && z < 110 && (z % 12) < 8) {
            g.box(x, -1, z, x, 1, z + 1, MAT.EMIS_CYAN_SOFT);
          }
        }
      } else {
        // Sleek lower approach beacon lip bridging beneath the open Hangar Bay sightline!
        g.box(inner + 8, -28, z, inner + 32, -23, z + 1, MAT.OBS_RIB);
        if ((z + 120) % 20 < 10) g.box(inner + 22, -22, z, inner + 24, -22, z + 1, MAT.EMIS_GUIDE_STRIP);
      }
      // Upper stepped shoulder fin on lateral blade
      if (z > -200 && z < 50) {
        g.box(inner + 12, thickTop + 1, z, inner + 32, thickTop + 9, z + 1, (z % 30 < 4) ? MAT.BRONZE : MAT.ARMOR_MID);
      }
      if (z >= -100 && z <= -86) {
        g.paintBox(inner, thickBot, z, outer, thickTop + 2, z + 1, MAT.BAND_GOLD, MAT.ARMOR_MAIN);
      }
    }

    // ------------------------------------------------------------------
    // 6. CARVED RECESSED FLANK HANGAR PORTALS (Starboard & Port!)
    //    Matches the 384-voxel Through-Deck Hangar interior opening!
    //    Deep cavernous recess with landing lights, bulkhead columns, catwalks & docked silhouettes
    // ------------------------------------------------------------------
    const prevMirror = g.mirrorX;
    g.mirrorX = true; // carves both flanks symmetrically for grand balance
    for (let z = -196; z <= 136; z += 2) {
      // Carve deep inward slot inside outer hull flank
      g.box(74, -22, z, 118, 18, z + 1, MAT.EMPTY);
      // Interior dark back wall + stepped steel bulkhead ribbing & mid-height catwalk!
      const isCol = ((z + 200) % 44) < 6;
      g.box(72, -22, z, 74, 18, z + 1, isCol ? MAT.SLATE_TECH : MAT.OBS_DEEP);
      if (isCol) {
        g.box(74, -22, z, 82, 18, z + 1, MAT.OBS_RIB);
        g.box(80, 2, z, 84, 5, z + 1, MAT.BRONZE_DARK);
      }
      g.box(74, 4, z, 81, 6, z + 1, MAT.DECK_GRATE);
      if (z % 24 < 6) g.box(81, 6, z, 81, 6, z + 1, MAT.EMIS_CYAN_SOFT);
      g.box(74, -23, z, 116, -22, z + 1, MAT.SLATE_FLOOR);
      // Amber guide strips marching deep along hangar mouth!
      if (z % 16 < 8) {
        g.box(106, -22, z, 108, -22, z + 1, MAT.EMIS_GUIDE_STRIP);
        g.box(88, 18, z, 90, 18, z + 1, MAT.EMIS_WHITE_WARM);
      }
      // Overhead stepped arch ribs framing the colossal opening
      if (((z + 200) % 44) < 6) {
        g.box(82, 14, z, 116, 18, z + 1, MAT.OBS_RIB);
        g.box(114, -22, z, 118, 18, z + 1, MAT.BRONZE_DARK);
      }
      // Glowing recessed dock bays + detailed miniature parked voxel shuttles inside portal!
      if (((z + 200) % 44) === 22) {
        g.box(74, -10, z - 6, 75, 4, z + 6, MAT.EMIS_AMBER_SOFT);
        // Dark landing pad rim
        g.box(82, -22, z - 8, 106, -22, z + 8, MAT.OBS_DARK);
        // Parked shuttle facing outward (+X): fuselage, swept stub-wings, canopy, bronze stern & cyan nozzles
        g.box(83, -21, z - 3, 103, -17, z + 3, MAT.ARMOR_MAIN);
        g.box(85, -17, z - 2, 99, -16, z + 2, MAT.ARMOR_LIGHT);
        g.box(86, -20, z - 7, 94, -19, z + 7, MAT.ARMOR_MID);
        g.box(88, -20, z - 8, 92, -19, z - 7, MAT.OBS_RIB);
        g.box(88, -20, z + 7, 92, -19, z + 8, MAT.OBS_RIB);
        g.box(100, -18, z - 2, 104, -16, z + 2, MAT.GLASS_BLUE);
        g.box(103, -20, z - 1, 105, -18, z + 1, MAT.ARMOR_LIGHT);
        g.box(82, -21, z - 3, 84, -17, z + 3, MAT.BRONZE_DARK);
        g.box(82, -20, z - 2, 82, -19, z - 1, MAT.EMIS_CYAN_SOFT);
        g.box(82, -20, z + 1, 82, -19, z + 2, MAT.EMIS_CYAN_SOFT);
      }
    }
    // Framed armored collar around hangar opening lip
    g.box(112, 18, -200, 122, 24, 140, MAT.ARMOR_PANEL_DARK);
    g.box(112, -28, -200, 122, -22, 140, MAT.ARMOR_PANEL_DARK);
    g.box(114, 18, -198, 123, 21, 138, MAT.BAND_VERMILION);
    g.box(114, -25, -198, 123, -22, 138, MAT.BAND_VERMILION);
    g.mirrorX = prevMirror;

    // ------------------------------------------------------------------
    // 7. ELEVATED COMMAND BRIDGE CITADEL (Z: -58 .. +78, Y: +52 .. +119)
    //    Dramatic stepped pyramidal superstructure crowning the spine!
    // ------------------------------------------------------------------
    // Stepped neck pedestal
    g.box(0, 44, -68, 34, 68, 66, MAT.OBS_DARK);
    g.box(0, 56, -56, 30, 82, 54, MAT.ARMOR_MID);
    // Flanking buttresses sweeping down to main carapace
    for (let s = 0; s < 4; s++) {
      const sz = -44 + s * 28;
      g.box(26, 48, sz, 44, 72 - s * 2, sz + 10, MAT.OBS_RIB);
      g.box(28, 60, sz + 2, 42, 74 - s * 2, sz + 8, MAT.ARMOR_MAIN);
    }
    // Broad cantilevered Bridge Crown Deck (matches 130-wide interior concept!)
    g.box(0, 78, -44, 54, 98, 42, MAT.ARMOR_MAIN);
    g.box(0, 96, -38, 44, 108, 30, MAT.ARMOR_LIGHT);
    // Detailed side armor ribbing, bronze corner trim & recessed observation slits on Bridge Tower!
    for (let sz = -34; sz <= 28; sz += 18) {
      g.box(52, 79, sz, 55, 97, sz + 4, MAT.OBS_RIB);
    }
    g.box(53, 84, -36, 55, 89, 34, MAT.OBS_DEEP);
    for (let sz = -28; sz <= 26; sz += 14) {
      g.box(54, 85, sz, 55, 88, sz + 7, MAT.GLASS_BLUE);
      g.box(53, 86, sz + 1, 53, 87, sz + 6, MAT.EMIS_CONSOLE_CYAN);
    }
    g.box(43, 98, -32, 45, 106, 26, MAT.BRONZE_DARK);
    g.box(44, 101, -24, 45, 103, 18, MAT.EMIS_AMBER_SOFT);
    g.box(0, 96, -39, 45, 99, -37, MAT.BRONZE);
    // Stepped top dorsal command fin & sensor spire
    g.box(0, 108, -32, 16, 116, 14, MAT.OBS_RIB);
    g.box(0, 108, -28, 6, 119, 4, MAT.TITANIUM_BRIGHT);
    g.box(0, 117, -24, 2, 119, -22, MAT.EMIS_RED_BEACON);
    // Recessed Panoramic Forward Bridge Viewport (illuminated cyan interior hint!)
    g.box(0, 83, 39, 44, 92, 42, MAT.EMPTY);
    g.box(0, 83, 38, 44, 92, 39, MAT.GLASS_BLUE);
    g.box(0, 86, 37, 40, 89, 37, MAT.EMIS_CONSOLE_CYAN);
    // Oblique armored mullion ribs across panoramic viewport
    for (let mx = 0; mx <= 40; mx += 14) {
      g.box(mx, 82, 40, mx + 2, 93, 43, MAT.OBS_DARK);
    }
    g.box(0, 93, 38, 48, 97, 45, MAT.BRONZE);

    // ------------------------------------------------------------------
    // 8. VENTRAL KEEL, REACTOR BELLY & STRUCTURAL RIB CAGE (Y: -98 .. -42)
    //    Ensures underside fly-bys reveal rich architectural drama!
    // ------------------------------------------------------------------
    for (let z = -380; z <= 210; z += 2) {
      const vt = (z + 380) / 590;
      const depth = Math.round(28 + 20 * Math.sin(vt * Math.PI));
      const halfW = Math.round(24 + 26 * Math.sin(vt * Math.PI));
      const isRib = ((z + 400) % 36) < 6;
      const isGlowSlot = ((z + 400) % 36) === 18 && z > -240 && z < 80;
      // Twin recessed ventral keel skegs with dark central canyon
      g.box(10, -44 - depth, z, halfW, -42, z + 1, isRib ? MAT.OBS_RIB : MAT.ARMOR_MID);
      if (isRib) {
        g.box(0, -44 - Math.floor(depth * 0.7), z, halfW + 4, -42, z + 1, MAT.BRONZE_DARK);
      }
      if (isGlowSlot) {
        // Warm amber cooling vents hinting at the colossal Power Core Atrium inside!
        g.box(0, -46 - Math.floor(depth * 0.5), z, 12, -44, z + 4, MAT.EMIS_AMBER_CORE);
      }
    }
    // Exposed ventral cooling drum belly (reflects Power Core location!)
    g.cylY(0, -75, -96, -54, 46, 46, MAT.OBS_DARK, 34, 34);
    g.cylY(0, -75, -94, -56, 35, 35, MAT.BRONZE_DARK, 28, 28);
    g.cylY(0, -75, -90, -72, 27, 27, MAT.EMIS_AMBER_CORE);

    // ------------------------------------------------------------------
    // 9. TWIN CANTILEVERED AFT DORSAL TAIL FINS (Swept Calm Ceramic + Bronze Lead!)
    // ------------------------------------------------------------------
    for (let y = 44; y <= 116; y += 2) {
      const ft = (y - 44) / 72;
      const xIn = Math.round(40 + ft * 32);
      const xOut = Math.round(xIn + 14 - ft * 6);
      const zBack = Math.round(-448 - ft * 62);
      const zFront = Math.round(-286 - ft * 92);
      g.box(xIn, y, zBack, xOut, y + 1, zFront, (y % 36 < 2) ? MAT.OBS_RIB : MAT.ARMOR_MAIN);
      g.box(xIn, y, zBack, xOut, y + 1, zBack + 7, MAT.BRONZE_DARK);
      if (ft > 0.72) {
        g.box(xIn, y, zFront - 12, xOut, y + 1, zFront, MAT.BAND_GOLD);
      }
      if (y === 68 || y === 92) {
        g.box(xOut + 1, y, zFront - 5, xOut + 1, y + 2, zFront - 2, MAT.EMIS_AMBER_SOFT);
      }
    }
    // Subtle cyan running beacon at dorsal fin tip
    g.box(74, 114, -508, 76, 116, -496, MAT.EMIS_CYAN_CORE);

    // ------------------------------------------------------------------
    // 10. AFT ENGINE SUPERSTRUCTURE & 10 RECESSED THRUSTER NOZZLES
    //     Reaches exact Z = -560! Deep cavernous throats + stepped bronze lips!
    // ------------------------------------------------------------------
    // Massive aft engine housing block wrapping nozzles — deep dark recessed bulkhead behind bronze throats!
    g.box(0, -54, -544, 128, 56, -340, MAT.OBS_DARK);
    g.box(0, -48, -552, 118, 50, -370, MAT.OBS_DEEP);
    // Vertical structural rib dividers separating primary vs outer vs auxiliary thruster bays
    g.box(0, -48, -553, 6, 50, -544, MAT.OBS_RIB);
    g.box(72, -48, -553, 76, 50, -544, MAT.OBS_RIB);
    g.box(0, -4, -553, 118, 4, -548, MAT.OBS_DARK);
    // Protective outer armored cowling petals receding back around nozzles
    g.box(0, 48, -556, 122, 62, -390, MAT.ARMOR_MAIN);
    g.box(0, -60, -554, 122, -48, -390, MAT.ARMOR_MID);
    g.box(114, -52, -558, 134, 52, -380, MAT.ARMOR_MAIN);
    g.box(122, -44, -560, 136, 44, -420, MAT.BRONZE_DARK);
    // Carve architectural stepped side armor louvers + cyan conduit strip along engine cowling!
    for (let z = -542; z <= -436; z += 18) {
      g.box(134, -36, z, 137, 36, z + 6, MAT.OBS_DEEP);
      g.box(135, -34, z + 1, 136, 34, z + 5, MAT.ARMOR_MID);
      if (z > -520 && z < -450) {
        g.box(136, -12, z + 8, 137, 12, z + 14, MAT.EMIS_CYAN_SOFT);
      }
    }
    g.box(134, -44, -554, 137, -38, -426, MAT.BAND_GOLD);
    g.box(134, 38, -554, 137, 44, -426, MAT.BAND_GOLD);
    // Ensure exact aft voxel coordinate -560 exists!
    g.box(0, 52, -560, 84, 58, -555, MAT.ARMOR_LIGHT);

    // Define exact thruster nozzles (half-list mirrored to full 10 nozzles — all flush & recessed cleanly!)
    const thrusterDefs = [
      // 2 Colossal primary drives
      { x: 42,  y: 0,   z: -556, r: 28, len: 260, power: 1.0 },
      // 4 Large outer flank drives (upper & lower staggered)
      { x: 96,  y: 26,  z: -552, r: 17, len: 185, power: 0.85 },
      { x: 96,  y: -26, z: -552, r: 17, len: 185, power: 0.85 },
      // 4 Auxiliary upper/lower core drives (pulled cleanly flush outside -552 bulkhead!)
      { x: 20,  y: 40,  z: -554, r: 11, len: 130, power: 0.72 },
      { x: 20,  y: -40, z: -554, r: 11, len: 130, power: 0.72 }
    ];

    const thrusters = [];
    for (const td of thrusterDefs) {
      // Carve deep recessed throat chamber
      g.cylZ(td.x, td.y, td.z - 6, td.z + 32, td.r - 2, td.r - 2, MAT.EMPTY);
      // Outer stepped nozzle collar ring (bronze + dark obsidian)
      g.cylZ(td.x, td.y, td.z - 4, td.z + 10, td.r + 5, td.r + 5, MAT.OBS_DEEP, td.r - 1, td.r - 1);
      g.cylZ(td.x, td.y, td.z - 6, td.z + 2,  td.r + 3, td.r + 3, MAT.BRONZE,   td.r - 2, td.r - 2);
      // Inner layered glowing liner ring
      g.cylZ(td.x, td.y, td.z + 8, td.z + 22, td.r - 1, td.r - 1, MAT.EMIS_CYAN_SOFT, td.r - 4, td.r - 4);
      // Blazing back throat emitter plate (brightest inside!)
      g.cylZ(td.x, td.y, td.z + 24, td.z + 30, td.r - 2, td.r - 2, MAT.EMIS_CYAN_CORE);
      g.cylZ(td.x, td.y, td.z + 25, td.z + 29, td.r * 0.52, td.r * 0.52, MAT.EMIS_CYAN_WHITE);
      // Cross-vane deflector bars framing thruster depth!
      if (td.r >= 16) {
        g.box(td.x - td.r + 3, td.y - 1, td.z + 4, td.x + td.r - 3, td.y + 1, td.z + 7, MAT.OBS_DARK);
        g.box(td.x - 1, td.y - td.r + 3, td.z + 4, td.x + 1, td.y + td.r - 3, td.z + 7, MAT.OBS_DARK);
      }
      // Push both starboard (+x) and port (-x) thruster world anchors
      thrusters.push({ pos: [td.x, td.y, td.z], radius: td.r * 0.92, length: td.len, power: td.power });
      thrusters.push({ pos: [-td.x, td.y, td.z], radius: td.r * 0.92, length: td.len, power: td.power });
    }

    // ------------------------------------------------------------------
    // 11. PULSE TURRET MOUNTING POINTS (8 hull-mounted + 6 floating pylons!)
    // ------------------------------------------------------------------
    const pulseMounts = [
      // Dorsal hull mounts
      { pos: [66, 68, 172],  floating: false, side: 1,  phase: 0.0 },
      { pos: [-66, 68, 172], floating: false, side: -1, phase: 0.5 },
      { pos: [78, 66, 20],   floating: false, side: 1,  phase: 0.25 },
      { pos: [-78, 66, 20],  floating: false, side: -1, phase: 0.75 },
      // Lateral/Ventral mounts (seated flush on solid aft armored wing blade, clear of hangar notch!)
      { pos: [148, 22, -142], floating: false, side: 1,  phase: 0.15 },
      { pos: [-148, 22, -142],floating: false, side: -1, phase: 0.65 },
      { pos: [60, -56, 130], floating: false, side: 1,  phase: 0.4 },
      { pos: [-60, -56, 130],floating: false, side: -1, phase: 0.9 },
      // 6 Iconic Floating Pylon Pulse Batteries hovering beside dorsal flanks!
      { pos: [152, 86, 118],  floating: true, side: 1,  phase: 0.1 },
      { pos: [-152, 86, 118], floating: true, side: -1, phase: 0.6 },
      { pos: [188, 68, -110], floating: true, side: 1,  phase: 0.35 },
      { pos: [-188, 68, -110],floating: true, side: -1, phase: 0.85 },
      { pos: [132, -62, 16],  floating: true, side: 1,  phase: 0.2 },
      { pos: [-132, -62, 16], floating: true, side: -1, phase: 0.7 }
    ];

    // Add armored circular plinth pedestals under hull-mounted batteries
    for (const pm of pulseMounts) {
      if (!pm.floating && pm.pos[0] > 0) {
        const ySign = pm.pos[1] > 0 ? 1 : -1;
        g.cylY(pm.pos[0], pm.pos[2], pm.pos[1] - ySign * 8, pm.pos[1], 14, 14, MAT.OBS_DARK);
        g.cylY(pm.pos[0], pm.pos[2], pm.pos[1] - ySign * 3, pm.pos[1], 11, 11, MAT.BRONZE_DARK);
      }
    }

    // Subtle dorsal glow beacons running along bow-to-stern axis
    for (let z = -340; z <= 140; z += 48) {
      g.box(10, 62, z, 12, 64, z + 3, MAT.EMIS_AMBER_SOFT);
    }

    return {
      meshData: g.buildMesh(),
      thrusters,
      pulseMounts,
      beamMuzzle: [0, 0, 512],
      hangarDoor: [118, -2, -30],
      boundsRadius: 620
    };
  }

  /**
   * Flagship Heavy Pulse Turret (both hull-mounted & floating pylon head!)
   * Separate base cradle + slewing dual-barrel turret head on exact 1.0 grid.
   */
  function buildPulseTurret(floating) {
    const base = new VoxelGrid();
    base.mirrorX = true;
    if (floating) {
      // Sculpted open magnetic levitation chevron cradle hovering freely
      base.box(3, -10, -13, 12, -6, 11, MAT.OBS_DARK);
      base.box(0, -10, -6, 3, -7, 6, MAT.BRONZE_DARK);
      base.box(12, -8, -10, 17, 4, 8, MAT.ARMOR_MAIN);
      base.box(11, -12, -6, 15, -8, 6, MAT.BRONZE);
      base.box(16, -2, -8, 18, 2, 6, MAT.OBS_RIB);
      base.box(16, 0, -5, 18, 0, 3, MAT.EMIS_AMBER_SOFT);
      base.box(5, -11, -5, 8, -10, 5, MAT.EMIS_CYAN_CORE);
      base.box(0, -11, -3, 2, -10, 3, MAT.EMIS_CYAN_WHITE);
    } else {
      base.cylY(0, 0, 0, 6, 11, 11, MAT.OBS_RIB);
      base.cylY(0, 0, 6, 8, 9, 9, MAT.BRONZE);
    }

    const head = new VoxelGrid();
    head.mirrorX = true;
    // Armored turret cheek housing
    head.box(0, 0, -11, 11, 10, 11, MAT.ARMOR_MAIN);
    head.box(0, 2, -13, 9, 9, 12, MAT.ARMOR_LIGHT);
    head.box(0, 10, -8, 8, 12, 6, MAT.OBS_RIB);
    head.box(8, 2, -9, 12, 8, 7, MAT.BRONZE_DARK);
    // Twin heavy pulse barrels pointing +Z
    head.box(4, 3, 10, 8, 7, 30, MAT.SLATE_TECH);
    head.box(5, 4, 14, 7, 6, 33, MAT.TITANIUM_BRIGHT);
    head.box(4, 2, 16, 8, 3, 28, MAT.OBS_DARK);
    // Glowing cyan barrel slit & emitter core
    head.box(5, 5, 22, 7, 5, 34, MAT.EMIS_CYAN_CORE);
    head.box(5, 4, 33, 7, 6, 34, MAT.EMIS_CYAN_WHITE);
    // Recoil radiator vents
    head.box(10, 4, -3, 12, 6, 2, MAT.EMIS_AMBER_SOFT);

    return {
      baseMesh: base.buildMesh(),
      headMesh: head.buildMesh(),
      muzzleOffset: [0, 5, 34]
    };
  }

  /**
   * Close Escort / Near-Guard (近卫舰) — Stout, compact, heavily armored brawler!
   * Exact length: 184 voxels (Z = -92 .. +91) -> 1120 / 184 = 6.09 (center of 1/5..1/7!)
   * Width ~108, Height ~62. Carries 6 CIWS turret mounts & 4 thick thrusters.
   */
  function buildCloseEscort() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    // ------------------------------------------------------------------
    // CLOSE ESCORT — Architectural Upgrade: beveled forward cheek blades,
    // angular shoulder fins & recessed amber cleft vents (sheds rounded capsule look!)
    // ------------------------------------------------------------------
    for (let z = -92; z <= 91; z += 2) {
      const t = (z + 92) / 183; // 0 aft -> 1 fore
      const hw = Math.round(28 + 18 * Math.sin(clamp(t * 1.1, 0, 1) * Math.PI));
      const topY = Math.round(18 + 9 * Math.sin(t * Math.PI * 0.9));
      const botY = Math.round(-17 - 7 * Math.sin(t * Math.PI));
      const isTrench = ((z + 120) % 42) < 2 && z > -70 && z < 70;

      for (let x = 0; x <= hw; x++) {
        // Sharper chamfered faceted silhouette instead of rounded pill!
        const drop = x > hw - 14 ? Math.floor((x - (hw - 14)) * 1.25) : 0;
        const m = isTrench ? MAT.BRONZE_DARK : pickArmor(x, topY, z, true);
        g.box(x, botY + Math.floor(drop * 0.65), z, x, topY - drop, z + 1, m);
      }
      if (isTrench) {
        g.box(6, topY - 1, z, hw - 10, topY, z + 1, MAT.OBS_RIB);
      }
    }
    // Crisp sculpted dorsal armor keel crest running aft-to-fore
    g.box(0, 24, -64, 12, 31, 44, MAT.ARMOR_PANEL_DARK);
    g.box(0, 28, -56, 8, 32, 36, MAT.ARMOR_LIGHT);
    g.box(0, 24, -74, 4, 34, -54, MAT.BRONZE_DARK);

    // Signature split armored prow jaws (sharper aggressive wedge!)
    for (let z = 40; z <= 91; z += 2) {
      const pt = (z - 40) / 51;
      g.box(0, -10, z, 10, 10, z + 1, MAT.EMPTY); // central hollow cleft
      g.box(10, -12 + Math.floor(pt * 5), z, 32 - Math.floor(pt * 16), 14 - Math.floor(pt * 7), z + 1, MAT.ARMOR_LIGHT);
      g.box(10, -2, z, 12, 2, z + 1, MAT.BRONZE);
      if (z > 58) {
        g.box(9, -3, z, 9, 3, z + 1, MAT.EMIS_AMBER_CORE);
      }
    }

    // Thick interlocking angular shoulder armor wings & CIWS sponsons
    for (let z = -58; z <= 42; z += 2) {
      const wt = (z + 58) / 100;
      const outer = Math.round(46 + 14 * Math.sin(wt * Math.PI));
      g.box(24, -10, z, outer, 12, z + 1, (z % 34 < 3) ? MAT.OBS_RIB : MAT.ARMOR_MAIN);
      g.box(28, 12, z, outer - 8, 18, z + 1, MAT.ARMOR_MID);
      // Angular stepped leading shoulder fin blades
      if (z > -48 && z < -22) {
        g.box(outer - 4, 10, z, outer + 4, 22, z + 1, MAT.BRONZE_DARK);
      }
      if (z > -20 && z < 8) {
        g.paintBox(26, -12, z, outer, 18, z + 1, MAT.BAND_GOLD, MAT.ARMOR_MAIN);
      }
      // Side obsidian slot with crisp cyan running strip
      g.box(outer, -3, z, outer + 1, 2, z + 1, MAT.OBS_DEEP);
      if (z % 12 < 7) g.box(outer, -1, z, outer, 0, z + 1, MAT.EMIS_CYAN_SOFT);
    }

    // Compact elevated bridge hump
    g.box(0, 26, -24, 16, 36, 16, MAT.ARMOR_MAIN);
    g.box(0, 29, 14, 12, 33, 17, MAT.GLASS_BLUE);
    g.box(0, 30, 13, 10, 32, 13, MAT.EMIS_CONSOLE_CYAN);
    g.box(0, 36, -20, 4, 41, -8, MAT.OBS_RIB);

    // 4 Stout Recessed Aft Thrusters (sealed front caps prevent forward light leak!)
    const tDefs = [
      { x: 18, y: 4,  z: -91, r: 10, len: 74, power: 0.9 },
      { x: 34, y: -6, z: -87, r: 7,  len: 52, power: 0.72 }
    ];
    const thrusters = [];
    for (const td of tDefs) {
      g.cylZ(td.x, td.y, td.z - 2, td.z + 12, td.r - 1, td.r - 1, MAT.EMPTY);
      g.cylZ(td.x, td.y, td.z - 3, td.z + 8,  td.r + 3, td.r + 3, MAT.OBS_DEEP, td.r - 1, td.r - 1);
      g.cylZ(td.x, td.y, td.z - 4, td.z + 1,  td.r + 2, td.r + 2, MAT.BRONZE, td.r - 1, td.r - 1);
      // Solid front nacelle cowling cap sealing inner cyan emitter plate from leaking forward!
      g.cylZ(td.x, td.y, td.z + 12, td.z + 17, td.r + 2, td.r + 2, MAT.OBS_DARK);
      g.cylZ(td.x, td.y, td.z + 9, td.z + 11, td.r - 1, td.r - 1, MAT.EMIS_CYAN_CORE);
      g.cylZ(td.x, td.y, td.z + 9, td.z + 10, td.r * 0.5, td.r * 0.5, MAT.EMIS_CYAN_WHITE);
      thrusters.push({ pos: [td.x, td.y, td.z], radius: td.r * 0.9, length: td.len, power: td.power });
      thrusters.push({ pos: [-td.x, td.y, td.z], radius: td.r * 0.9, length: td.len, power: td.power });
    }

    // 6 CIWS Mount Anchors (2 dorsal fore, 2 shoulder lateral, 2 ventral aft)
    const ciwsMounts = [
      { pos: [18, 28, 36],   side: 1 },
      { pos: [-18, 28, 36],  side: -1 },
      { pos: [44, 18, -8],   side: 1 },
      { pos: [-44, 18, -8],  side: -1 },
      { pos: [20, -24, 14],  side: 1 },
      { pos: [-20, -24, 14], side: -1 }
    ];
    for (const cm of ciwsMounts) {
      if (cm.pos[0] > 0) {
        g.box(cm.pos[0] - 5, cm.pos[1] - 6, cm.pos[2] - 5, cm.pos[0] + 5, cm.pos[1], cm.pos[2] + 5, MAT.OBS_RIB);
      }
    }

    return {
      meshData: g.buildMesh(),
      thrusters,
      ciwsMounts,
      boundsRadius: 112
    };
  }

  /**
   * Close Escort Rapid-Fire CIWS Turret (18x14x14 voxels, twin protruding barrels!)
   */
  function buildCIWSTurret() {
    const g = new VoxelGrid();
    g.mirrorX = true;
    g.box(0, 0, -5, 5, 7, 5, MAT.OBS_DARK);
    g.box(0, 2, -4, 6, 6, 4, MAT.BRONZE_DARK);
    g.box(2, 3, 4, 4, 5, 16, MAT.TITANIUM_BRIGHT);
    g.box(2, 3, 15, 4, 5, 16, MAT.EMIS_CYAN_CORE);
    g.box(0, 7, -3, 3, 9, 2, MAT.ARMOR_LIGHT);
    return {
      meshData: g.buildMesh(),
      muzzleOffset: [0, 4, 16]
    };
  }

  /**
   * Forward Escort / Outrider Missile Frigate (前卫舰) — Sleek, wide, outstretched!
   * Exact length: 212 voxels (Z = -106 .. +105) -> 1120 / 212 = 5.28 (inside 1/5..1/7!)
   * Width ~156 (wide splayed cantilevered missile outriggers!), Height ~46.
   */
  function buildForwardEscort() {
    const g = new VoxelGrid();
    g.mirrorX = true;

    // Slender streamlined central spine extending far forward into a razor fork!
    for (let z = -106; z <= 105; z += 2) {
      const t = (z + 106) / 211;
      const hw = Math.round(22 - 10 * t + 10 * Math.sin(t * Math.PI));
      const topY = Math.round(14 + 6 * Math.sin(t * Math.PI * 0.8) - 4 * t);
      const botY = Math.round(-12 - 4 * Math.sin(t * Math.PI));
      for (let x = 0; x <= hw; x++) {
        const drop = x > hw - 6 ? Math.floor((x - (hw - 6)) * 1.1) : 0;
        const m = ((z + 120) % 32 < 3) ? MAT.OBS_DARK : pickArmor(x, topY, z, false);
        g.box(x, botY + Math.floor(drop * 0.5), z, x, topY - drop, z + 1, m);
      }
    }
    // Tuning-fork split nose prongs
    for (let z = 36; z <= 105; z += 2) {
      g.box(0, -10, z, 6, 12, z + 1, MAT.EMPTY);
      const pt = (z - 36) / 69;
      g.box(7, -6 + Math.floor(pt * 3), z, 18 - Math.floor(pt * 8), 8 - Math.floor(pt * 4), z + 1, MAT.ARMOR_LIGHT);
      if (z > 60) g.box(6, -1, z, 6, 1, z + 1, MAT.EMIS_CYAN_SOFT);
    }

    // Swept skeletal cross-spars holding outrigger missile pods (wide open negative space!)
    g.beam3([18, 0, -24], [58, 0, 12], 4.2, MAT.OBS_RIB);
    g.beam3([18, 2, 16],  [58, 2, 42], 3.2, MAT.ARMOR_MID);
    g.beam3([18, -3, -52],[54, -2, -26], 3.6, MAT.BRONZE_DARK);

    // Wide Outstretched Cantilevered Missile Outrigger Pods (X = 50 .. 78, Z = -58 .. +78)
    for (let z = -58; z <= 78; z += 2) {
      const mt = (z + 58) / 136;
      const inX = 50;
      const outX = Math.round(78 - 10 * Math.pow(Math.max(0, mt - 0.55) * 2.1, 1.5));
      g.box(inX, -9, z, outX, 9, z + 1, (z % 18 < 3) ? MAT.OBS_RIB : MAT.ARMOR_MAIN);
      g.box(inX + 2, -11, z, outX - 3, -9, z + 1, MAT.BRONZE_DARK);
      g.box(inX + 2, 9, z, outX - 3, 12, z + 1, MAT.ARMOR_LIGHT);
      if (z >= 40 && z <= 50) {
        g.paintBox(inX, -9, z, outX, 12, z + 1, MAT.BAND_TEAL, MAT.ARMOR_MAIN);
      }
      // Subtle ember-vermilion bay safety frame along dorsal rack lip
      if (z >= -40 && z <= 62) {
        g.box(inX + 4, 12, z, inX + 6, 12, z + 1, MAT.BAND_VERMILION);
      }
      // Sculpted lateral recessed trench + cyan conduit line + bronze collar trim along outrigger flank!
      g.box(outX, -2, z, outX + 1, 2, z + 1, MAT.OBS_DEEP);
      if (z > -44 && z < 60 && (z % 14) < 8) {
        g.box(outX, -1, z, outX, 0, z + 1, MAT.EMIS_CYAN_SOFT);
      }
      if (z === -56 || z === 10 || z === 68) {
        g.box(outX - 1, -10, z, outX + 1, 10, z + 2, MAT.BRONZE);
      }
    }

    // 10 Visible Recessed Vertical/Angled Missile Cells per side (20 cells total!)
    const missileCells = [];
    for (let side of [1, -1]) {
      for (let i = 0; i < 6; i++) {
        const mz = -34 + i * 16;
        if (side > 0) {
          g.box(55, 2, mz - 4, 71, 12, mz + 4, MAT.EMPTY);
          g.box(55, -2, mz - 4, 71, 1, mz + 4, MAT.OBS_DEEP);
          g.box(54, 11, mz - 5, 72, 12, mz - 4, MAT.BRONZE_DARK);
          g.box(54, 11, mz + 4, 72, 12, mz + 5, MAT.BRONZE_DARK);
          // Visible recessed waiting missile warhead tip inside open cell!
          g.box(61, 4, mz - 2, 65, 8, mz + 2, MAT.MSL_BODY);
          g.box(62, 9, mz - 1, 64, 11, mz + 1, MAT.MSL_NOSE);
        }
        missileCells.push({ pos: [side * 63, 11, mz], side });
      }
    }

    // Sleek low-profile dorsal command ridge
    g.box(0, 14, -44, 10, 24, 10, MAT.ARMOR_MAIN);
    g.box(0, 17, 8, 8, 21, 11, MAT.GLASS_BLUE);
    g.box(0, 18, 7, 6, 20, 7, MAT.EMIS_CONSOLE_CYAN);

    // Sculpted rear splayed stabilizer fins
    g.beam3([18, 4, -84], [46, 22, -104], 2.2, MAT.ARMOR_MAIN);
    g.box(43, 21, -105, 47, 23, -98, MAT.EMIS_CYAN_SOFT);

    // 2 Long sleek primary aft drives + 2 pod micro-drives
    const tDefs = [
      { x: 14, y: 0, z: -105, r: 9, len: 92, power: 0.92 },
      { x: 64, y: 0, z: -58,  r: 5, len: 48, power: 0.65 }
    ];
    const thrusters = [];
    for (const td of tDefs) {
      g.cylZ(td.x, td.y, td.z - 2, td.z + 10, td.r - 1, td.r - 1, MAT.EMPTY);
      g.cylZ(td.x, td.y, td.z - 3, td.z + 5,  td.r + 3, td.r + 3, MAT.OBS_DEEP, td.r - 1, td.r - 1);
      g.cylZ(td.x, td.y, td.z - 4, td.z + 1,  td.r + 2, td.r + 2, MAT.BRONZE, td.r - 1, td.r - 1);
      g.cylZ(td.x, td.y, td.z + 9, td.z + 13, td.r - 1, td.r - 1, MAT.EMIS_CYAN_CORE);
      g.cylZ(td.x, td.y, td.z + 9, td.z + 12, td.r * 0.5, td.r * 0.5, MAT.EMIS_CYAN_WHITE);
      thrusters.push({ pos: [td.x, td.y, td.z], radius: td.r * 0.92, length: td.len, power: td.power });
      thrusters.push({ pos: [-td.x, td.y, td.z], radius: td.r * 0.92, length: td.len, power: td.power });
    }

    return {
      meshData: g.buildMesh(),
      thrusters,
      missileCells,
      boundsRadius: 132
    };
  }

  /**
   * Voxel Missile Entity (14 x 4 x 4 voxels on exact 1.0 grid!)
   */
  function buildMissile() {
    const g = new VoxelGrid();
    g.mirrorX = true;
    g.box(0, -1, -6, 1, 1, 4, MAT.MSL_BODY);
    g.box(0, 0, 5, 1, 0, 7, MAT.MSL_NOSE);
    g.box(2, 0, -6, 3, 0, -2, MAT.MSL_FIN);
    g.box(0, 2, -6, 0, 3, -3, MAT.MSL_FIN);
    g.box(0, -3, -6, 0, -2, -3, MAT.MSL_FIN);
    g.box(0, 0, -7, 0, 0, -7, MAT.MSL_THRUST);
    return {
      meshData: g.buildMesh()
    };
  }

  /**
   * Fleet Small Craft / Shuttle (小艇) — Exact 28 voxels long (1120 / 28 = 40!)
   * Mini echo of split cantilevered ivory prongs, dark core, cyan rear micro-drives.
   */
  function buildShuttle() {
    const g = new VoxelGrid();
    g.mirrorX = true;
    // Main fuselage core
    g.box(0, -3, -12, 4, 2, 6, MAT.ARMOR_MAIN);
    g.box(0, 2, -8, 3, 4, 2, MAT.ARMOR_LIGHT);
    // Split cantilevered nose pincers
    g.box(2, -2, 5, 4, 1, 13, MAT.ARMOR_LIGHT);
    g.box(0, -1, 5, 1, 1, 13, MAT.EMPTY);
    // Tinted glass canopy strip
    g.box(0, 2, 2, 2, 3, 6, MAT.GLASS_BLUE);
    g.box(0, 1, 3, 1, 2, 5, MAT.EMIS_CONSOLE_CYAN);
    // Swept mini wing blades
    g.box(4, -2, -9, 8, 0, -1, MAT.ARMOR_MID);
    g.box(6, -1, -11, 8, 1, -7, MAT.OBS_RIB);
    g.box(8, 0, -10, 8, 0, -8, MAT.EMIS_AMBER_SOFT);
    // Stepped bronze rear thruster cowlings & recessed twin cyan micro-thrusters!
    g.box(0, -3, -13, 5, 2, -12, MAT.OBS_DARK);
    g.box(0, -2, -14, 1, 2, -12, MAT.OBS_RIB);
    g.box(2, -2, -14, 4, 2, -14, MAT.BRONZE_DARK);
    g.box(2, -1, -13, 3, 1, -12, MAT.EMIS_CYAN_WHITE);
    g.box(3, 0, -14, 3, 0, -13, MAT.EMIS_CYAN_CORE);
    g.box(0, 2, -12, 2, 3, -9, MAT.BRONZE);
    g.box(0, -3, -6, 3, -2, 2, MAT.OBS_RIB);
    return {
      meshData: g.buildMesh(),
      thrusters: [
        { pos: [2.8, 0, -14], radius: 1.15, length: 14, power: 0.45 },
        { pos: [-2.8, 0, -14], radius: 1.15, length: 14, power: 0.45 }
      ]
    };
  }

  App.Ships = {
    buildFlagship,
    buildPulseTurret,
    buildCloseEscort,
    buildCIWSTurret,
    buildForwardEscort,
    buildMissile,
    buildShuttle
  };
})(window);
