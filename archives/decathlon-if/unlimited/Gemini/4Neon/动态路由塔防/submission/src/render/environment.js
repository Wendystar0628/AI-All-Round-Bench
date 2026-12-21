import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ENTRY_COLORS } from '../data/specs.js';
import { tileKey } from '../core/pathfinding.js';

export const TILE_SIZE = 2.0;

export function gridToWorld(map, gx, gy, y = 0) {
  const ox = (map.width - 1) * 0.5;
  const oz = (map.height - 1) * 0.5;
  return new THREE.Vector3((gx - ox) * TILE_SIZE, y, (gy - oz) * TILE_SIZE);
}

export function buildMapEnvironment(map, textures, pal) {
  const group = new THREE.Group();
  const pickables = [];
  const nodeVisuals = new Map();
  const animated = {
    spinners: [],
    torrentPlanes: [],
    streamPackets: [],
    protocolPlanes: [],
    coreRings: [],
    coreMats: [],
    laserDiodes: [],
    motes: null,
  };

  const boardW = map.width * TILE_SIZE;
  const boardD = map.height * TILE_SIZE;

  // ==================== 1. UNDER-DECK STRUCTURAL HULL & PERIMETER TRUSS ====================
  const hullColor = map.id === 'airgap' ? 0x151e1e : map.id === 'backbone' ? 0x0d1b2a : 0x0d1828;
  const chassisMat = new THREE.MeshStandardMaterial({
    color: hullColor,
    roughness: 0.55,
    metalness: 0.78,
  });
  const trimColor = new THREE.Color(map.theme.accentHex);
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    emissive: trimColor,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });

  const borderThickness = 0.72;
  const hullY = -0.46;
  const northBar = new THREE.Mesh(new RoundedBoxGeometry(boardW + 1.5, 0.58, borderThickness, 2, 0.05), chassisMat);
  northBar.position.set(0, hullY, -boardD / 2 - borderThickness / 2);
  const southBar = northBar.clone();
  southBar.position.z = boardD / 2 + borderThickness / 2;
  const westBar = new THREE.Mesh(new RoundedBoxGeometry(borderThickness, 0.58, boardD + 1.5, 2, 0.05), chassisMat);
  westBar.position.set(-boardW / 2 - borderThickness / 2, hullY, 0);
  const eastBar = westBar.clone();
  eastBar.position.x = boardW / 2 + borderThickness / 2;
  group.add(northBar, southBar, westBar, eastBar);

  // Corner heavy structural outrigger pylons anchoring the floating sector deck
  const outriggerGeo = new RoundedBoxGeometry(1.15, 1.35, 1.15, 2, 0.06);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * (boardW / 2 + borderThickness * 0.6);
      const cz = sz * (boardD / 2 + borderThickness * 0.6);
      const outrigger = new THREE.Mesh(outriggerGeo, chassisMat);
      outrigger.position.set(cx, -0.52, cz);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.9), trimMat);
      cap.position.set(cx, 0.18, cz);
      group.add(outrigger, cap);
    }
  }

  // Glowing perimeter fiber-trim rails (4 outer edge bars — never cuts across open chasms!)
  const trimBarMat = new THREE.MeshBasicMaterial({ color: trimColor, transparent: true, opacity: 0.62 });
  const tN = new THREE.Mesh(new THREE.BoxGeometry(boardW + 1.6, 0.07, 0.07), trimBarMat);
  tN.position.set(0, -0.18, -boardD / 2 - borderThickness);
  const tS = tN.clone();
  tS.position.z = boardD / 2 + borderThickness;
  const tW = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, boardD + 1.6), trimBarMat);
  tW.position.set(-boardW / 2 - borderThickness, -0.18, 0);
  const tE = tW.clone();
  tE.position.x = boardW / 2 + borderThickness;
  group.add(tN, tS, tW, tE);

  // Vertical fiber riser conduits dropping down into Protocol Layers with glowing data rings
  const riserGeo = new THREE.CylinderGeometry(0.16, 0.22, 16, 8);
  const riserMat = new THREE.MeshStandardMaterial({ color: 0x1a324a, metalness: 0.82, roughness: 0.36 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const rx = sx * (boardW * 0.48);
      const rz = sz * (boardD * 0.48);
      const riser = new THREE.Mesh(riserGeo, riserMat);
      riser.position.set(rx, -8.5, rz);
      group.add(riser);
      for (const ry of [-2.4, -5.8, -9.4]) {
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 12), trimBarMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.set(rx, ry, rz);
        group.add(collar);
      }
    }
  }

  // ==================== 2. SHARED MAP-THEMED TILE MATERIALS & GEOMETRIES ====================
  const linkTint = map.id === 'airgap' ? 0xd0e2dc : map.id === 'backbone' ? 0xd2f5ff : 0xe4f2ff;
  const linkMat = new THREE.MeshStandardMaterial({
    map: textures.linkMap,
    bumpMap: textures.linkBump,
    bumpScale: 0.055,
    color: linkTint,
    roughness: 0.38,
    metalness: 0.56,
  });
  const legacyMat = new THREE.MeshStandardMaterial({
    map: textures.legacyMap,
    bumpMap: textures.legacyBump,
    bumpScale: 0.075,
    emissive: 0x4d2606,
    emissiveIntensity: 0.35,
    roughness: 0.44,
    metalness: 0.62,
  });
  const platTint = map.id === 'airgap' ? 0xcde2d8 : map.id === 'backbone' ? 0xc8f0ff : 0xd8ecff;
  const platTopMat = new THREE.MeshStandardMaterial({
    map: textures.platformMap,
    bumpMap: textures.platformBump,
    bumpScale: 0.055,
    color: platTint,
    roughness: 0.3,
    metalness: 0.62,
  });
  const platSideMat = new THREE.MeshStandardMaterial({
    color: map.id === 'airgap' ? 0x1e3330 : 0x1a354e,
    emissive: map.id === 'airgap' ? 0x0c241f : 0x0b2a42,
    emissiveIntensity: 0.32,
    roughness: 0.42,
    metalness: 0.72,
  });
  const rackMat = new THREE.MeshStandardMaterial({
    map: textures.rackMap,
    bumpMap: textures.rackBump,
    bumpScale: 0.065,
    roughness: 0.34,
    metalness: 0.7,
  });
  const substationMat = new THREE.MeshStandardMaterial({
    map: textures.substationMap,
    bumpMap: textures.substationBump,
    bumpScale: 0.07,
    roughness: 0.36,
    metalness: 0.68,
  });
  const rackTopMat = new THREE.MeshStandardMaterial({
    color: map.id === 'airgap' ? 0x1c2928 : 0x172b3e,
    roughness: 0.42,
    metalness: 0.74,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.hazardMap,
    bumpMap: textures.hazardBump,
    bumpScale: 0.065,
    roughness: 0.42,
    metalness: 0.66,
  });

  const linkGeo = new RoundedBoxGeometry(TILE_SIZE - 0.06, 0.28, TILE_SIZE - 0.06, 2, 0.04);
  const platGeo = new RoundedBoxGeometry(TILE_SIZE - 0.1, 0.76, TILE_SIZE - 0.1, 2, 0.06);
  const legacyRailGeo = new THREE.BoxGeometry(TILE_SIZE - 0.22, 0.07, 0.09);
  const legacyRailMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.78,
  });
  const platCollarGeo = new THREE.BoxGeometry(TILE_SIZE - 0.05, 0.05, TILE_SIZE - 0.05);
  const platCollarMat = new THREE.MeshBasicMaterial({
    color: map.id === 'airgap' ? 0x3ce8b4 : 0x45d8ff,
    transparent: true,
    opacity: 0.42,
  });

  // ==================== 3. POPULATE GRID TILES ====================
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.grid[y][x];
      const pos = gridToWorld(map, x, y, 0);

      if (tile.type === 'link' || tile.type === 'entry' || tile.type === 'exit' || tile.type === 'node') {
        const mesh = new THREE.Mesh(linkGeo, linkMat);
        mesh.position.set(pos.x, -0.14, pos.z);
        mesh.receiveShadow = true;
        mesh.userData = { gx: x, gy: y, tile };
        group.add(mesh);
        pickables.push(mesh);

        // Map 2 bridge viaduct underside piers, illuminated edge rails & fiber under-truss!
        if (map.id === 'backbone' && (y === 5 || y === 6)) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.8, 0.42), chassisMat);
          pier.position.set(pos.x, -2.05, pos.z);
          const truss = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE - 0.1, 0.18, 0.22), trimMat);
          truss.position.set(pos.x, -0.38, pos.z);
          group.add(pier, truss);
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, TILE_SIZE - 0.08), trimMat);
            rail.position.set(pos.x + side * (TILE_SIZE * 0.46), 0.12, pos.z);
            group.add(rail);
          }
        }
      } else if (tile.type === 'legacy') {
        const mesh = new THREE.Mesh(linkGeo, legacyMat);
        mesh.position.set(pos.x, -0.14, pos.z);
        mesh.receiveShadow = true;
        mesh.userData = { gx: x, gy: y, tile };
        group.add(mesh);
        pickables.push(mesh);

        // Raised copper-amber legacy conduit rails (orient along corridor direction!)
        const isVertLegacy =
          (map.grid[y - 1]?.[x]?.type === 'legacy' || map.grid[y + 1]?.[x]?.type === 'legacy') &&
          !(map.grid[y]?.[x - 1]?.type === 'legacy' || map.grid[y]?.[x + 1]?.type === 'legacy');
        const r1 = new THREE.Mesh(legacyRailGeo, legacyRailMat);
        const r2 = new THREE.Mesh(legacyRailGeo, legacyRailMat);
        if (isVertLegacy) {
          r1.rotation.y = Math.PI / 2;
          r2.rotation.y = Math.PI / 2;
          r1.position.set(pos.x - TILE_SIZE * 0.42, 0.04, pos.z);
          r2.position.set(pos.x + TILE_SIZE * 0.42, 0.04, pos.z);
        } else {
          r1.position.set(pos.x, 0.04, pos.z - TILE_SIZE * 0.42);
          r2.position.set(pos.x, 0.04, pos.z + TILE_SIZE * 0.42);
        }
        group.add(r1, r2);

        if (map.id === 'backbone' && (y === 5 || y === 6)) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.8, 0.48), chassisMat);
          pier.position.set(pos.x, -2.05, pos.z);
          group.add(pier);
        }
      } else if (tile.type === 'platform') {
        const mesh = new THREE.Mesh(platGeo, [
          platSideMat,
          platSideMat,
          platTopMat,
          platSideMat,
          platSideMat,
          platSideMat,
        ]);
        mesh.position.set(pos.x, 0.1, pos.z); // top surface sits cleanly at y = +0.48
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { gx: x, gy: y, tile };
        group.add(mesh);
        pickables.push(mesh);

        const collar = new THREE.Mesh(platCollarGeo, platCollarMat);
        collar.position.set(pos.x, 0.46, pos.z);
        group.add(collar);
      } else if (tile.type === 'obstacle') {
        const pickPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        pickPlane.rotation.x = -Math.PI / 2;
        pickPlane.position.set(pos.x, 0.05, pos.z);
        pickPlane.userData = { gx: x, gy: y, tile };
        group.add(pickPlane);
        pickables.push(pickPlane);

        buildObstacleProp(
          group,
          map,
          x,
          y,
          tile.subtype,
          pos,
          rackMat,
          substationMat,
          rackTopMat,
          hazardMat,
          trimMat,
          chassisMat
        );
      }

      if (tile.type === 'node') {
        const nVis = buildSwitchNodeHardware(group, pos, pal);
        nodeVisuals.set(tileKey(x, y), nVis);
      }
      if (tile.type === 'entry') {
        buildEntryPortal(group, pos, tile.entryId, animated);
      }
      if (tile.type === 'exit') {
        buildExitCoreVault(group, pos, map.id, tile.exitId, animated);
      }
    }
  }

  // ==================== 4. MAP-SPECIFIC SIGNATURE LANDMARKS ====================
  if (map.id === 'intranet') {
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e3954, metalness: 0.78, roughness: 0.32 });
    const ledStripMat = new THREE.MeshBasicMaterial({ color: 0x35e8ff, transparent: true, opacity: 0.85 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x24d8ff,
      emissive: 0x0e6b94,
      emissiveIntensity: 0.38,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
    });
    // DMZ Security Archways spanning DMZ Interconnect (y=2)
    for (const ax of [5, 7, 9]) {
      const p = gridToWorld(map, ax, 2, 0);
      const colL = new THREE.Mesh(new RoundedBoxGeometry(0.18, 1.62, 0.22, 2, 0.03), archMat);
      colL.position.set(p.x, 0.81, p.z - 0.88);
      colL.castShadow = true;
      const colR = colL.clone();
      colR.position.z = p.z + 0.88;
      const beam = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.2, 1.98, 2, 0.03), archMat);
      beam.position.set(p.x, 1.62, p.z);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1.78), ledStripMat);
      led.position.set(p.x, 1.5, p.z);
      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 1.64), glassMat);
      glassPane.position.set(p.x, 1.32, p.z);
      group.add(colL, colR, beam, led, glassPane);
    }
    // Overhead DMZ Fiber Bus Spine tying the 3 security gates together
    const dmzStart = gridToWorld(map, 5, 2, 1.75);
    const dmzEnd = gridToWorld(map, 9, 2, 1.75);
    const dmzLen = dmzEnd.x - dmzStart.x + 0.4;
    const spineRail = new THREE.Mesh(new THREE.BoxGeometry(dmzLen, 0.1, 0.16), archMat);
    spineRail.position.set((dmzStart.x + dmzEnd.x) * 0.5, 1.75, dmzStart.z);
    const spineGlow = new THREE.Mesh(new THREE.BoxGeometry(dmzLen, 0.04, 0.05), ledStripMat);
    spineGlow.position.set((dmzStart.x + dmzEnd.x) * 0.5, 1.81, dmzStart.z);
    group.add(spineRail, spineGlow);

    // Core Database Vault Sanctuary Archway at Core Approach (x=7, y=9)
    const coreGatePos = gridToWorld(map, 7, 9, 0);
    const cColL = new THREE.Mesh(new RoundedBoxGeometry(0.22, 1.82, 0.22, 2, 0.03), archMat);
    cColL.position.set(coreGatePos.x - 0.94, 0.91, coreGatePos.z);
    cColL.castShadow = true;
    const cColR = cColL.clone();
    cColR.position.x = coreGatePos.x + 0.94;
    const cBeam = new THREE.Mesh(new RoundedBoxGeometry(2.12, 0.22, 0.24, 2, 0.03), archMat);
    cBeam.position.set(coreGatePos.x, 1.84, coreGatePos.z);
    const cLed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0x38f5a8 }));
    cLed.position.set(coreGatePos.x, 1.7, coreGatePos.z);
    group.add(cColL, cColR, cBeam, cLed);
  } else if (map.id === 'backbone') {
    // Dual-layer Parallax Public Internet Torrent rushing across rows 4..6!
    const midZ = gridToWorld(map, 0, 5.5, 0).z;
    const torrentGeo = new THREE.PlaneGeometry(boardW + 24, TILE_SIZE * 2.55);
    const texTop = textures.torrentMap;
    const texDeep = textures.torrentMap.clone();
    texDeep.needsUpdate = true;
    texDeep.repeat.set(3, 1);

    const tPlane1 = new THREE.Mesh(
      torrentGeo,
      new THREE.MeshBasicMaterial({
        map: texTop,
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    tPlane1.rotation.x = -Math.PI / 2;
    tPlane1.position.set(0, -0.72, midZ);
    const tPlane2 = new THREE.Mesh(
      torrentGeo,
      new THREE.MeshBasicMaterial({
        map: texDeep,
        color: 0x6a9cff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    tPlane2.rotation.x = -Math.PI / 2;
    tPlane2.position.set(0, -1.18, midZ);
    group.add(tPlane1, tPlane2);
    animated.torrentPlanes.push({ mesh: tPlane1, tex: texTop, speed: 0.46 });
    animated.torrentPlanes.push({ mesh: tPlane2, tex: texDeep, speed: 0.24 });

    const chasmFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW + 22, TILE_SIZE * 3.0),
      new THREE.MeshBasicMaterial({ color: 0x020812 })
    );
    chasmFloor.rotation.x = -Math.PI / 2;
    chasmFloor.position.set(0, -1.75, midZ);
    group.add(chasmFloor);

    // 3D Cable-Stayed Viaduct Tunnel Arches + Side Suspension Cables over West (x=2), Central (x=6), Legacy (x=11)!
    const tunnelSpecs = [
      { gx: 2, color: 0x2ce8ff, mat: chassisMat },
      { gx: 6, color: 0x2ce8ff, mat: chassisMat },
      { gx: 11, color: 0xf59e0b, mat: new THREE.MeshStandardMaterial({ color: 0x45301a, metalness: 0.78, roughness: 0.36 }) },
    ];
    for (const ts of tunnelSpecs) {
      const ribGlow = new THREE.MeshBasicMaterial({ color: ts.color, transparent: true, opacity: 0.76 });
      for (const gy of [4.75, 5.5, 6.25]) {
        const bp = gridToWorld(map, ts.gx, gy, 0);
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.065, 8, 20, Math.PI), ts.mat);
        arch.position.set(bp.x, 0.08, bp.z);
        const inner = new THREE.Mesh(new THREE.TorusGeometry(0.87, 0.025, 6, 18, Math.PI), ribGlow);
        inner.position.set(bp.x, 0.08, bp.z);
        group.add(arch, inner);
      }
      // Crown spine beam tying the 3 tunnel ribs together
      const midP = gridToWorld(map, ts.gx, 5.5, 1.05);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, TILE_SIZE * 1.8), ts.mat);
      crown.position.copy(midP);
      const crownLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, TILE_SIZE * 1.76), ribGlow);
      crownLed.position.set(midP.x, midP.y + 0.05, midP.z);
      group.add(crown, crownLed);
    }

    // 36 High-speed rushing data packet streaks shooting along the public torrent
    const pktGeo = new THREE.BoxGeometry(0.95, 0.14, 0.22);
    for (let i = 0; i < 36; i++) {
      const col = i % 3 === 0 ? 0x3ef5ff : i % 3 === 1 ? 0xd466ff : 0x5ca6ff;
      const pkt = new THREE.Mesh(pktGeo, new THREE.MeshBasicMaterial({ color: col }));
      const laneZ = midZ + ((i % 7) - 3) * 0.62;
      const startX = -boardW / 2 - 12 + (i * 2.1) % (boardW + 24);
      pkt.position.set(startX, -0.58 + (i % 3) * 0.09, laneZ);
      group.add(pkt);
      animated.streamPackets.push({
        mesh: pkt,
        kind: 'torrent',
        minX: -boardW / 2 - 12,
        maxX: boardW / 2 + 12,
        speed: 8.0 + (i % 5) * 2.1,
      });
    }
  } else if (map.id === 'airgap') {
    // Central Air-Gap Chasm (x=5..9, y=3..7) — Recessed Faraday Pit + Rotating Magnetic Induction Core + Optical Diodes!
    const center = gridToWorld(map, 7, 5, 0);
    const gapW = 5 * TILE_SIZE;
    const gapD = 5 * TILE_SIZE;

    // Sunken Faraday Chamber Walls & Textured Pit Floor
    const pitWallMat = new THREE.MeshStandardMaterial({
      map: textures.hazardMap,
      color: 0x7a9692,
      roughness: 0.55,
      metalness: 0.65,
    });
    const pitDepth = 2.9;
    const wallN = new THREE.Mesh(new THREE.BoxGeometry(gapW, pitDepth, 0.22), pitWallMat);
    wallN.position.set(center.x, -pitDepth / 2, center.z - gapD / 2 + 0.11);
    const wallS = wallN.clone();
    wallS.position.z = center.z + gapD / 2 - 0.11;
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.22, pitDepth, gapD), pitWallMat);
    wallW.position.set(center.x - gapW / 2 + 0.11, -pitDepth / 2, center.z);
    const wallE = wallW.clone();
    wallE.position.x = center.x + gapW / 2 - 0.11;
    group.add(wallN, wallS, wallW, wallE);

    const pitFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(gapW - 0.2, gapD - 0.2),
      new THREE.MeshStandardMaterial({
        map: textures.pitMap,
        roughness: 0.55,
        metalness: 0.55,
      })
    );
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.set(center.x, -pitDepth + 0.06, center.z);
    group.add(pitFloor);

    // Deep Magnetic Faraday Induction Turbine slowly rotating inside the recessed chasm!
    const turbine = new THREE.Group();
    turbine.position.set(center.x, -pitDepth + 0.45, center.z);
    const turbCore = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x223638, metalness: 0.82, roughness: 0.35 })
    );
    const turbRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.65, 0.12, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x9e5908, emissiveIntensity: 0.65, metalness: 0.7, roughness: 0.3 })
    );
    turbRing.rotation.x = Math.PI / 2;
    const innerCoil = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x2df5a8, transparent: true, opacity: 0.6 })
    );
    innerCoil.rotation.x = Math.PI / 2;
    turbine.add(turbCore, turbRing, innerCoil);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 2.55), chassisMat);
      spoke.position.set(Math.sin(a) * 1.35, 0, Math.cos(a) * 1.35);
      spoke.rotation.y = a;
      turbine.add(spoke);
    }
    group.add(turbine);
    animated.spinners.push({ mesh: turbine, axis: 'y', speed: 0.48 });

    // Glowing amber safety rim curb framing the Air-Gap chasm
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xf5a623,
      emissive: 0xb45309,
      emissiveIntensity: 0.68,
      roughness: 0.38,
    });
    const rimN = new THREE.Mesh(new THREE.BoxGeometry(gapW + 0.14, 0.18, 0.16), rimMat);
    rimN.position.set(center.x, 0.09, center.z - gapD / 2);
    const rimS = rimN.clone();
    rimS.position.z = center.z + gapD / 2;
    const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, gapD + 0.14), rimMat);
    rimW.position.set(center.x - gapW / 2, 0.09, center.z);
    const rimE = rimW.clone();
    rimE.position.x = center.x + gapW / 2;
    group.add(rimN, rimS, rimW, rimE);

    // 4 Corner Cross-Braced Faraday Cage Lattice Towers
    const latticeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true, transparent: true, opacity: 0.44 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = center.x + sx * (gapW / 2 - 0.35);
        const pz = center.z + sz * (gapD / 2 - 0.35);
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 2.35, 6), chassisMat);
        pylon.position.set(px, 0.98, pz);
        pylon.castShadow = true;
        const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.1, 4, 3, true), latticeMat);
        cage.position.set(px, 0.95, pz);
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.2, 0),
          new THREE.MeshStandardMaterial({ color: 0xffb830, emissive: 0xe68a00, emissiveIntensity: 1.25 })
        );
        beacon.position.set(px, 2.34, pz);
        group.add(pylon, cage, beacon);
        animated.spinners.push({ mesh: beacon, axis: 'y', speed: 2.2 });
      }
    }

    // Optical-Diode Emitter Housings & Pulsing Laser Beams + Synchronized Data Pulses across the Air-Gap
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x26f5a4,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
    });
    const pulseGeo = new THREE.BoxGeometry(0.5, 0.11, 0.11);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0x6bffd2 });
    for (let i = -2; i <= 2; i++) {
      const zLine = center.z + i * 1.65;
      const yLine = -0.58 - Math.abs(i) * 0.22;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, gapW - 0.5, 6), beamMat);
      b.rotation.z = Math.PI / 2;
      b.position.set(center.x, yLine, zLine);
      for (const s of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.24, 8), chassisMat);
        lens.rotation.z = Math.PI / 2;
        lens.position.set(center.x + s * (gapW / 2 - 0.22), yLine, zLine);
        group.add(lens);
      }
      const pulse = new THREE.Mesh(pulseGeo, pulseMat);
      pulse.position.set(center.x, yLine, zLine);
      group.add(b, pulse);
      animated.laserDiodes.push({ mesh: b, phase: i * 0.9 });
      animated.streamPackets.push({
        mesh: pulse,
        kind: 'torrent',
        minX: center.x - gapW / 2 + 0.35,
        maxX: center.x + gapW / 2 - 0.35,
        speed: 4.5 + (Math.abs(i) % 3) * 1.25,
      });
    }
  }

  // ==================== 5. DEEP PROTOCOL LAYERS BELOW ====================
  const protoColor = new THREE.Color(map.theme.protocolHex);
  const layers = [
    { y: -4.4, size: 125, opacity: 0.4, speed: 0.014 },
    { y: -10.2, size: 165, opacity: 0.26, speed: -0.01 },
    { y: -17.0, size: 225, opacity: 0.16, speed: 0.008 },
  ];
  for (const l of layers) {
    const texClone = textures.protocolMap.clone();
    texClone.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({
      map: texClone,
      color: protoColor,
      transparent: true,
      opacity: l.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(l.size, l.size), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = l.y;
    group.add(plane);
    animated.protocolPlanes.push({ tex: texClone, speed: l.speed });
  }

  // ==================== 6. DISTANT AUTONOMOUS SYSTEM CLUSTERS, DATA ARCS & AMBIENT MOTES ====================
  buildDistantCyberspace(group, map, textures, animated);

  return { group, pickables, nodeVisuals, animated };
}

function buildObstacleProp(
  group,
  map,
  x,
  y,
  subtype,
  pos,
  rackMat,
  substationMat,
  rackTopMat,
  hazardMat,
  trimMat,
  chassisMat
) {
  const hHash = ((x * 73 + y * 137 + 19) % 100) / 100;

  if (subtype === 'torrent' || subtype === 'airgap') {
    return;
  }

  if (map.id === 'intranet') {
    // Corporate Enterprise Server Rack Monoliths + cooling manifolds + overhead cable bridge hints
    const isOuter = x === 0 || x === map.width - 1 || y === 0 || y === map.height - 1;
    const height = isOuter ? 1.25 + hHash * 1.45 : 0.95 + hHash * 0.85;
    const w = TILE_SIZE - 0.3;
    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(w, height, w),
      [rackMat, rackMat, rackTopMat, rackTopMat, rackMat, rackMat]
    );
    rack.position.set(pos.x, height / 2 - 0.25, pos.z);
    rack.castShadow = true;
    rack.receiveShadow = true;
    group.add(rack);

    if (hHash > 0.45) {
      const capStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.06, 0.14), trimMat);
      capStrip.position.set(pos.x, height - 0.22, pos.z);
      group.add(capStrip);
    }
    if (hHash > 0.72) {
      // Rooftop precision cooling exhaust unit
      const vent = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.26, 0.75, 2, 0.03), chassisMat);
      vent.position.set(pos.x, height - 0.12, pos.z);
      group.add(vent);
    }
  } else if (map.id === 'backbone') {
    // High-Contrast Telecom Backbone Fiber Relay Substations!
    const h = 0.88 + hHash * 1.15;
    const w = TILE_SIZE - 0.26;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      [substationMat, substationMat, rackTopMat, rackTopMat, substationMat, substationMat]
    );
    base.position.set(pos.x, h / 2 - 0.25, pos.z);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    // Dark armored rooftop cap with subtle thin teal accent rail (keeps elevated Platforms 100% distinct from Obstacles!)
    const roofCap = new THREE.Mesh(new RoundedBoxGeometry(w * 0.88, 0.1, w * 0.88, 2, 0.02), chassisMat);
    roofCap.position.set(pos.x, h - 0.2, pos.z);
    const frontLed = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.62, 0.05, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x26d8c4, transparent: true, opacity: 0.72 })
    );
    frontLed.position.set(pos.x, h - 0.18, pos.z + w * 0.43);
    group.add(roofCap, frontLed);

    if (hHash > 0.42) {
      const relay = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.52, 0.72, 2, 0.04), rackTopMat);
      relay.position.set(pos.x, h + 0.04, pos.z);
      relay.castShadow = true;
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.72, 6), chassisMat);
      antenna.position.set(pos.x + 0.18, h + 0.58, pos.z - 0.15);
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: hHash > 0.72 ? 0xd466ff : 0x36f0cf })
      );
      beacon.position.set(pos.x + 0.18, h + 0.96, pos.z - 0.15);
      group.add(relay, antenna, beacon);
    }
  } else {
    // Industrial SCADA Switchgear Cabinets + Coolant Pipework (Map 3)
    const h = 0.98 + hHash * 1.05;
    const w = TILE_SIZE - 0.26;
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      [hazardMat, hazardMat, rackTopMat, rackTopMat, hazardMat, hazardMat]
    );
    cab.position.set(pos.x, h / 2 - 0.25, pos.z);
    cab.castShadow = true;
    cab.receiveShadow = true;
    group.add(cab);

    if (hHash > 0.52) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.42, 8), chassisMat);
      vent.position.set(pos.x - 0.28, h - 0.02, pos.z);
      const strobe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 0.18, 8),
        new THREE.MeshBasicMaterial({ color: hHash > 0.75 ? 0xf5a623 : 0x2df5a8 })
      );
      strobe.position.set(pos.x + 0.32, h - 0.14, pos.z + 0.25);
      group.add(vent, strobe);
    }
  }
}

function buildSwitchNodeHardware(group, pos, pal) {
  const container = new THREE.Group();
  container.position.set(pos.x, 0.04, pos.z);
  group.add(container);

  // Sculpted octagonal raised hardware switch housing + 4 N/E/S/W port collars
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.94, 0.14, 8), pal.friendlyDark);
  housing.position.y = 0.07;
  housing.receiveShadow = true;
  container.add(housing);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const port = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.16, 0.22, 2, 0.02), pal.friendlySteel);
    port.position.set(Math.sin(a) * 0.84, 0.09, Math.cos(a) * 0.84);
    port.rotation.y = a;
    container.add(port);
  }

  // Dynamic Status Ring (emerald pass-through / amber isolated / steel-blue cooldown)
  const statusMat = new THREE.MeshStandardMaterial({
    color: 0x26f5b0,
    emissive: 0x16d992,
    emissiveIntensity: 1.15,
    roughness: 0.22,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.052, 8, 8), statusMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.16;
  container.add(ring);

  // Rotating inner optical switch rotor + central prism core
  const innerRing = new THREE.Group();
  innerRing.position.y = 0.16;
  const iTorus = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.032, 6, 16), statusMat);
  iTorus.rotation.x = Math.PI / 2;
  const iCross1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.025, 0.05), statusMat);
  const iCross2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.76), statusMat);
  innerRing.add(iTorus, iCross1, iCross2);
  container.add(innerRing);

  // 4 Retractable armored + holographic isolation barrier gates (smoothly rise when isolated!)
  const bars = new THREE.Group();
  const barMat = new THREE.MeshBasicMaterial({
    color: 0xffa826,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xffb830,
    emissive: 0xd97706,
    emissiveIntensity: 0.9,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const gate = new THREE.Group();
    gate.position.set(Math.sin(a) * 0.84, 0, Math.cos(a) * 0.84);
    gate.rotation.y = a;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.52, 0.05), barMat);
    bar.position.y = 0.26;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.09), capMat);
    topCap.position.y = 0.54;
    gate.add(bar, topCap);
    bars.add(gate);
  }
  bars.visible = false;
  container.add(bars);

  // Cooldown radial arc indicator (shown during 6s bypass cooldown)
  const coolMat = new THREE.MeshBasicMaterial({
    color: 0x5ca8ff,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const coolRing = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.72, 24), coolMat);
  coolRing.rotation.x = -Math.PI / 2;
  coolRing.position.y = 0.19;
  coolRing.visible = false;
  container.add(coolRing);

  return { container, ring, innerRing, bars, coolRing, statusMat, barLift: 0 };
}

function buildEntryPortal(group, pos, entryId, animated) {
  const cInfo = ENTRY_COLORS[entryId] || ENTRY_COLORS.A;
  const col = new THREE.Color(cInfo.hex);
  const glowMat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b3045, metalness: 0.8, roughness: 0.3 });

  const portal = new THREE.Group();
  portal.position.set(pos.x, 0, pos.z);
  group.add(portal);

  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new RoundedBoxGeometry(0.26, 1.88, 0.36, 2, 0.04), frameMat);
    pil.position.set(s * 0.8, 0.94, 0);
    pil.castShadow = true;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.55, 0.4), glowMat);
    strip.position.set(s * 0.8, 0.94, 0);
    portal.add(pil, strip);
  }
  const arch = new THREE.Mesh(new RoundedBoxGeometry(1.98, 0.24, 0.4, 2, 0.04), frameMat);
  arch.position.set(0, 1.84, 0);
  const topLed = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 0.42), glowMat);
  topLed.position.set(0, 1.84, 0);
  portal.add(arch, topLed);

  // Dual counter-spinning holographic entry aperture rings
  const vortex = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 8, 22), glowMat);
  vortex.position.set(0, 0.96, 0);
  const innerVortex = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.025, 6, 6),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 })
  );
  innerVortex.position.set(0, 0.96, 0);
  portal.add(vortex, innerVortex);
  animated.spinners.push({ mesh: vortex, axis: 'z', speed: 1.8 });
  animated.spinners.push({ mesh: innerVortex, axis: 'z', speed: -2.6 });

  const pad = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.78, 20),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.04;
  portal.add(pad);
}

function buildExitCoreVault(group, pos, mapId, exitId, animated) {
  const vault = new THREE.Group();
  vault.position.set(pos.x, 0, pos.z);
  group.add(vault);

  const frameMat = new THREE.MeshStandardMaterial({
    color: mapId === 'airgap' ? 0x263532 : 0x1d354c,
    metalness: 0.8,
    roughness: 0.28,
  });
  // Calibrated emissive intensity (1.15) so faceted crystal & gyro rings stay razor-sharp without whiteout!
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x34f0a8,
    emissive: 0x14c980,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.2,
  });
  animated.coreMats.push(coreMat);

  // Grand tiered octagonal plinth
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 1.08, 0.34, 8), frameMat);
  base.position.y = 0.17;
  base.castShadow = true;
  vault.add(base);

  const accentCol = mapId === 'airgap' && exitId === 'Y' ? 0xf5a623 : 0x35e8ff;
  const trimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.94, 0.04, 6, 8),
    new THREE.MeshBasicMaterial({ color: accentCol })
  );
  trimRing.rotation.x = Math.PI / 2;
  trimRing.position.y = 0.35;
  vault.add(trimRing);

  // 4 Outer Armored Containment Fins
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const fin = new THREE.Mesh(new RoundedBoxGeometry(0.24, 1.65, 0.36, 2, 0.03), frameMat);
    fin.position.set(Math.cos(a) * 0.84, 0.94, Math.sin(a) * 0.84);
    fin.rotation.y = -a;
    fin.castShadow = true;
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 0.1), coreMat);
    led.position.x = -0.11;
    fin.add(led);
    vault.add(fin);
  }

  // Sculpted Crystalline Core Heart enclosed in subtle wireframe lattice
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), coreMat);
  crystal.position.y = 1.44;
  const lattice = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.56, 0),
    new THREE.MeshBasicMaterial({ color: 0xa6ffde, wireframe: true, transparent: true, opacity: 0.45 })
  );
  lattice.position.y = 1.44;
  vault.add(crystal, lattice);
  animated.spinners.push({ mesh: crystal, axis: 'y', speed: 1.6 });
  animated.spinners.push({ mesh: lattice, axis: 'y', speed: -1.1 });

  // Dual Counter-Rotating Gyroscopic Core Rings
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.042, 8, 28), coreMat);
  ring1.position.y = 1.44;
  ring1.rotation.x = Math.PI / 3;
  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(1.02, 0.032, 8, 28),
    new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.82 })
  );
  ring2.position.y = 1.44;
  ring2.rotation.x = -Math.PI / 3;
  vault.add(ring1, ring2);
  animated.coreRings.push(ring1, ring2);
}

function buildDistantCyberspace(group, map, textures, animated) {
  const clusterTex = map.id === 'backbone' ? textures.substationMap : map.id === 'airgap' ? textures.hazardMap : textures.rackMap;
  const clusterMat = new THREE.MeshStandardMaterial({
    map: clusterTex,
    color: map.id === 'airgap' ? 0x7ba396 : 0x6296c4,
    roughness: 0.55,
    metalness: 0.65,
  });
  const islandBaseMat = new THREE.MeshStandardMaterial({
    color: 0x0a1524,
    roughness: 0.65,
    metalness: 0.62,
  });
  const accent = new THREE.Color(map.theme.accentHex);

  // 12 Multi-Tier Distant Autonomous System Network Clusters framing the horizon
  const clusterPositions = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + 0.22;
    const radiusX = 25.0 + (i % 3) * 6.5;
    const radiusZ = 19.0 + (i % 3) * 5.2;
    const cx = Math.cos(angle) * radiusX;
    const cz = Math.sin(angle) * radiusZ;
    if (cz > 14 && Math.abs(cx) < 16) continue;
    const cy = -3.8 + ((i * 7) % 5) * 0.9;
    clusterPositions.push(new THREE.Vector3(cx, cy + 2.4, cz));

    const island = new THREE.Group();
    island.position.set(cx, cy, cz);

    const slab = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 2.6, 0.78, 6), islandBaseMat);
    const subDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.4, 0.9, 6), islandBaseMat);
    subDeck.position.y = -0.82;
    island.add(slab, subDeck);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.075, 6, 6),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.42 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.24;
    island.add(halo);

    // Central Data Spire + Satellite Monolith Towers + Elevated Comms Ring
    for (let t = 0; t < 5; t++) {
      const ta = (t / 5) * Math.PI * 2 + i;
      const tr = t === 0 ? 0 : 1.85;
      const th = t === 0 ? 5.2 + (i % 3) * 1.4 : 2.2 + ((i * 13 + t * 17) % 4);
      const tw = t === 0 ? 1.55 : 0.92;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), clusterMat);
      tower.position.set(Math.cos(ta) * tr, th / 2 + 0.32, Math.sin(ta) * tr);
      island.add(tower);
      if (t === 0) {
        const spireTip = new THREE.Mesh(
          new THREE.ConeGeometry(0.45, 1.6, 4),
          new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.65 })
        );
        spireTip.position.set(0, th + 1.1, 0);
        island.add(spireTip);
      }
    }

    group.add(island);
  }

  // Sweeping Inter-AS Fiber Data Streams connecting distant clusters
  const pktGeo = new THREE.BoxGeometry(0.75, 0.16, 0.16);
  for (let i = 0; i < clusterPositions.length; i++) {
    const p0 = clusterPositions[i];
    const p2 = clusterPositions[(i + 2) % clusterPositions.length];
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    mid.y += 4.0 + (i % 3) * 2.0;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const pts = curve.getPoints(28);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({
      color: i % 2 === 0 ? accent : 0x3b8dff,
      transparent: true,
      opacity: 0.32,
    });
    group.add(new THREE.Line(lineGeo, lineMat));

    for (let k = 0; k < 2; k++) {
      const pMesh = new THREE.Mesh(
        pktGeo,
        new THREE.MeshBasicMaterial({ color: k === 0 ? 0x52f2ff : 0xffc652 })
      );
      group.add(pMesh);
      animated.streamPackets.push({
        mesh: pMesh,
        kind: 'arc',
        curve,
        t: (i * 0.17 + k * 0.5) % 1,
        speed: 0.1 + (i % 3) * 0.03,
      });
    }
  }

  // Direct Ingress Fiber Trunk Conduits connecting distant AS clusters INTO our Entry Portals (A, B, C)
  for (let eIdx = 0; eIdx < map.entries.length; eIdx++) {
    const entry = map.entries[eIdx];
    const targetPos = gridToWorld(map, entry.x, entry.y, 1.0);
    let bestCluster = clusterPositions[0];
    let bestD = Infinity;
    for (const cp of clusterPositions) {
      if (cp.z > -4) continue;
      const d = cp.distanceTo(targetPos);
      if (d < bestD) {
        bestD = d;
        bestCluster = cp;
      }
    }
    if (!bestCluster) continue;
    const mid = bestCluster.clone().add(targetPos).multiplyScalar(0.5);
    mid.y += 4.2;
    const curve = new THREE.QuadraticBezierCurve3(bestCluster, mid, targetPos);
    const eCol = new THREE.Color((ENTRY_COLORS[entry.id] || ENTRY_COLORS.A).hex);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(26)),
      new THREE.LineBasicMaterial({ color: eCol, transparent: true, opacity: 0.46 })
    );
    group.add(line);
    for (let k = 0; k < 2; k++) {
      const pm = new THREE.Mesh(pktGeo, new THREE.MeshBasicMaterial({ color: eCol }));
      group.add(pm);
      animated.streamPackets.push({
        mesh: pm,
        kind: 'arc',
        curve,
        t: (eIdx * 0.31 + k * 0.5) % 1,
        speed: 0.16,
      });
    }
  }

  // Atmospheric Ambient Cyberspace Data Motes floating gently around & beneath the arena!
  const moteCount = 160;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 10 + ((i * 37) % 34);
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = -9.5 + ((i * 19) % 18);
    motePos[i * 3 + 2] = Math.sin(a) * r * 0.85;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: accent,
    map: textures.glowMap,
    size: 0.52,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);
  animated.motes = motes;
}

export function updateEnvironmentAnimation(env, engine, simTime, dt) {
  if (!env) return;

  for (const s of env.animated.spinners) {
    s.mesh.rotation[s.axis] += s.speed * dt;
  }
  for (let i = 0; i < env.animated.coreRings.length; i++) {
    const r = env.animated.coreRings[i];
    r.rotation.z += (i % 2 === 0 ? 1.4 : -1.8) * dt;
    r.rotation.y += (i % 2 === 0 ? 0.75 : -0.55) * dt;
  }
  if (env.animated.motes) {
    env.animated.motes.rotation.y += dt * 0.025;
  }

  // Reactive Exit Core Vault Integrity Glow (Emerald -> Amber -> Pulsing Crimson, calibrated to avoid whiteout!)
  if (engine && env.animated.coreMats?.length > 0) {
    const ratio = engine.integrity / Math.max(1, engine.maxIntegrity);
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 7.5);
    for (const cm of env.animated.coreMats) {
      if (ratio <= 0.3) {
        cm.color.setHex(0xff3858);
        cm.emissive.setHex(0xeb1838);
        cm.emissiveIntensity = 1.05 + pulse * 0.55;
      } else if (ratio <= 0.55) {
        cm.color.setHex(0xffc038);
        cm.emissive.setHex(0xd97d00);
        cm.emissiveIntensity = 1.05 + pulse * 0.3;
      } else {
        cm.color.setHex(0x34f0a8);
        cm.emissive.setHex(0x14c980);
        cm.emissiveIntensity = 1.15;
      }
    }
  }

  for (const tp of env.animated.torrentPlanes) {
    tp.tex.offset.x = (tp.tex.offset.x - tp.speed * dt) % 1;
  }
  for (const pp of env.animated.protocolPlanes) {
    pp.tex.offset.y = (pp.tex.offset.y + pp.speed * dt) % 1;
  }
  for (const ld of env.animated.laserDiodes) {
    ld.mesh.material.opacity = 0.22 + 0.24 * (0.5 + 0.5 * Math.sin(simTime * 3.5 + ld.phase));
  }
  for (const pkt of env.animated.streamPackets) {
    if (pkt.kind === 'torrent') {
      pkt.mesh.position.x += pkt.speed * dt;
      if (pkt.mesh.position.x > pkt.maxX) pkt.mesh.position.x = pkt.minX;
    } else if (pkt.kind === 'arc') {
      pkt.t = (pkt.t + pkt.speed * dt) % 1;
      const pos = pkt.curve.getPointAt(pkt.t);
      const nextPos = pkt.curve.getPointAt(Math.min(0.999, pkt.t + 0.01));
      pkt.mesh.position.copy(pos);
      pkt.mesh.lookAt(nextPos);
    }
  }

  // Update Switch Node visual states (Pass-through vs Isolated hydraulic bar lift vs Cooldown arc)
  if (engine && env.nodeVisuals) {
    for (const [key, vis] of env.nodeVisuals.entries()) {
      const isolated = engine.isolatedNodes.has(key);
      const cd = engine.nodeCooldowns.get(key) || 0;

      const targetLift = isolated ? 1 : 0;
      vis.barLift += (targetLift - vis.barLift) * Math.min(1, dt * 10);
      vis.bars.visible = vis.barLift > 0.03;
      if (vis.bars.visible) {
        vis.bars.scale.y = Math.max(0.05, vis.barLift);
        vis.bars.position.y = Math.sin(simTime * 4) * 0.02 * vis.barLift;
      }

      if (isolated) {
        vis.statusMat.color.setHex(0xffaa2b);
        vis.statusMat.emissive.setHex(0xd96800);
        vis.coolRing.visible = false;
      } else if (cd > 0.05) {
        vis.statusMat.color.setHex(0x63a6ff);
        vis.statusMat.emissive.setHex(0x2864c7);
        vis.coolRing.visible = true;
        const frac = Math.max(0.04, Math.min(1, cd / 6.0));
        const bucket = Math.round(frac * 24);
        if (vis.lastCoolBucket !== bucket) {
          vis.lastCoolBucket = bucket;
          vis.coolRing.geometry.dispose();
          vis.coolRing.geometry = new THREE.RingGeometry(0.56, 0.75, 24, 1, 0, Math.PI * 2 * (bucket / 24));
        }
        vis.innerRing.rotation.y += dt * 1.1;
      } else {
        vis.statusMat.color.setHex(0x28f2b2);
        vis.statusMat.emissive.setHex(0x14c988);
        vis.coolRing.visible = false;
        vis.innerRing.rotation.y += dt * 2.4;
      }
    }
  }
}
