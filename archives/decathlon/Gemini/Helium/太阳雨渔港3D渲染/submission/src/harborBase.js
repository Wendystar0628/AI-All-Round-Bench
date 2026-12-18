import * as THREE from 'three';
import { PALETTE, WORLD, getSeabedY } from './config.js';
import { createToonMaterial, makeToonMesh, addEdgeLines } from './toon.js';
import {
  createConcreteDeckTexture,
  createQuayWallTexture,
  createHazardCurbTexture,
  createSeabedTexture,
  createRoofTileTexture,
  createWoodTexture,
  createCliffStrataTexture,
} from './textures.js';

// Deterministic PRNG
function rngFactory(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build iconic 4-legged cast concrete Japanese Tetrapod (テトラポッド)
function createTetrapodGeometry() {
  const group = new THREE.Group();
  const legDirs = [
    new THREE.Vector3(1, 1, 1).normalize(),
    new THREE.Vector3(-1, -1, 1).normalize(),
    new THREE.Vector3(-1, 1, -1).normalize(),
    new THREE.Vector3(1, -1, -1).normalize(),
  ];
  const mat = createToonMaterial({
    color: 0xc9d0ce,
    wet: 0.42,
    rim: 0.14,
    caustics: 0.25,
    shadowStrength: 0.44,
  });
  const legGeo = new THREE.CylinderGeometry(0.24, 0.42, 1.05, 8);
  const capGeo = new THREE.CylinderGeometry(0.20, 0.24, 0.10, 8);
  const up = new THREE.Vector3(0, 1, 0);

  for (const d of legDirs) {
    const leg = makeToonMesh(legGeo, mat, { outline: 0.022, outlineColor: PALETTE.outlineInk });
    leg.quaternion.setFromUnitVectors(up, d);
    leg.position.copy(d).multiplyScalar(0.45);
    group.add(leg);

    const cap = makeToonMesh(capGeo, mat, { castShadow: false });
    cap.quaternion.setFromUnitVectors(up, d);
    cap.position.copy(d).multiplyScalar(0.98);
    group.add(cap);
  }
  const core = makeToonMesh(new THREE.SphereGeometry(0.44, 10, 8), mat, { outline: 0.022 });
  group.add(core);
  return group;
}

// Build a single stylized Japanese tile-roofed coastal house for the hillside
function createHillsideHouse({ width, depth, height, roofTex, wallHex, trimHex }) {
  const g = new THREE.Group();
  const wallMat = createToonMaterial({ color: wallHex, wet: 0.12, rim: 0.18, shadowStrength: 0.4 });
  const trimMat = createToonMaterial({ color: trimHex, wet: 0.2, shadowStrength: 0.42 });
  const roofMat = createToonMaterial({ map: roofTex, wet: 0.45, rim: 0.2, specStrength: 0.24 });
  const winGlowMat = createToonMaterial({
    color: 0xc4e2e8,
    emissive: 0xffe4aa,
    emissiveIntensity: 0.45,
    wet: 0.72,
    specStrength: 0.48,
  });

  // Stone foundation plinth
  const base = makeToonMesh(new THREE.BoxGeometry(width + 0.24, 0.9, depth + 0.24), createToonMaterial({ color: 0x8e9999, wet: 0.2 }), { edges: 30, edgeOpacity: 0.3 });
  base.position.y = -0.35;
  g.add(base);

  // Main body
  const body = makeToonMesh(new THREE.BoxGeometry(width, height, depth), wallMat, { edges: 30, edgeOpacity: 0.38 });
  body.position.y = height * 0.5 + 0.1;
  g.add(body);

  // Gable pitched roof (ExtrudeGeometry triangle extruded along X)
  const rShape = new THREE.Shape();
  const rw = depth * 0.62;
  const rh = height * 0.62;
  rShape.moveTo(-rw, 0);
  rShape.lineTo(0, rh);
  rShape.lineTo(rw, 0);
  rShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(rShape, { depth: width + 0.75, bevelEnabled: false });
  roofGeo.translate(0, 0, -(width + 0.75) * 0.5);
  roofGeo.rotateY(Math.PI / 2);
  const roof = makeToonMesh(roofGeo, roofMat, { edges: 30, edgeOpacity: 0.44 });
  roof.position.y = height + 0.04;
  g.add(roof);

  // Ridge beam + tiny rooftop TV antenna
  const ridge = makeToonMesh(new THREE.BoxGeometry(width + 0.85, 0.18, 0.26), trimMat);
  ridge.position.y = height + rh + 0.06;
  g.add(ridge);
  const antMat = createToonMaterial({ color: 0x455861 });
  const tvPole = makeToonMesh(new THREE.CylinderGeometry(0.016, 0.02, 0.92, 5), antMat, { castShadow: false });
  tvPole.position.set(width * 0.28, height + rh + 0.48, 0);
  g.add(tvPole);
  const tvBoom = makeToonMesh(new THREE.BoxGeometry(0.32, 0.022, 0.022), antMat, { castShadow: false });
  tvBoom.position.set(width * 0.28, height + rh + 0.84, 0);
  g.add(tvBoom);
  for (const ax of [-0.14, 0.14]) {
    const bar = makeToonMesh(new THREE.BoxGeometry(0.02, 0.02, 0.56), antMat, { castShadow: false });
    bar.position.set(width * 0.28 + ax, height + rh + 0.84, 0);
    g.add(bar);
  }

  // Framed wooden windows with mullions (格子窗!) on front (+z) & side (+x)
  const addFramedWin = (wx, wy, wz, ww, wh, isSide) => {
    const wg = new THREE.Group();
    const frame = makeToonMesh(new THREE.BoxGeometry(ww + 0.14, wh + 0.14, 0.08), trimMat, { castShadow: false });
    wg.add(frame);
    const pane = makeToonMesh(new THREE.BoxGeometry(ww, wh, 0.10), winGlowMat, { castShadow: false });
    wg.add(pane);
    const mullV = makeToonMesh(new THREE.BoxGeometry(0.045, wh, 0.13), trimMat, { castShadow: false });
    wg.add(mullV);
    const mullH = makeToonMesh(new THREE.BoxGeometry(ww, 0.045, 0.13), trimMat, { castShadow: false });
    wg.add(mullH);
    const sill = makeToonMesh(new THREE.BoxGeometry(ww + 0.22, 0.09, 0.20), trimMat, { castShadow: false });
    sill.position.y = -wh * 0.5 - 0.06;
    wg.add(sill);
    wg.position.set(wx, wy, wz);
    if (isSide) wg.rotation.y = Math.PI / 2;
    g.add(wg);
  };
  for (let i = -1; i <= 1; i += 2) {
    addFramedWin(i * width * 0.24, height * 0.62, depth * 0.5 + 0.02, 0.82, 0.68, false);
  }
  addFramedWin(width * 0.5 + 0.02, height * 0.62, 0, 0.86, 0.68, true);

  // Tiny awning overhang sitting cleanly ABOVE sliding wood front door & BELOW upper windows!
  const doorH = Math.min(0.84, height * 0.38);
  const eave = makeToonMesh(new THREE.BoxGeometry(width * 0.56, 0.07, 0.48), trimMat);
  eave.position.set(-width * 0.14, doorH + 0.08, depth * 0.5 + 0.22);
  g.add(eave);
  const doorFrame = makeToonMesh(new THREE.BoxGeometry(0.88, doorH + 0.06, 0.08), trimMat, { castShadow: false });
  doorFrame.position.set(-width * 0.16, doorH * 0.5 + 0.02, depth * 0.5 + 0.02);
  g.add(doorFrame);
  const doorLeaf = makeToonMesh(new THREE.BoxGeometry(0.76, doorH, 0.10), createToonMaterial({ color: 0x8f6b4b, wet: 0.22 }), { castShadow: false });
  doorLeaf.position.set(-width * 0.16, doorH * 0.5 + 0.02, depth * 0.5 + 0.03);
  g.add(doorLeaf);
  const doorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, doorH * 0.42),
    new THREE.MeshBasicMaterial({ color: 0xffe8b0 })
  );
  doorGlass.position.set(-width * 0.16, doorH * 0.68, depth * 0.5 + 0.085);
  g.add(doorGlass);
  const porchLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8 })
  );
  porchLamp.position.set(width * 0.06, doorH + 0.02, depth * 0.5 + 0.14);
  g.add(porchLamp);
  const ac = makeToonMesh(new THREE.BoxGeometry(0.56, 0.42, 0.28), createToonMaterial({ color: 0xdce3e0, wet: 0.3 }));
  ac.position.set(width * 0.32, 0.65, depth * 0.5 + 0.18);
  g.add(ac);

  return g;
}

// Build anime layered puff-crown coastal tree (swayable pivot)
function createAnimeTree(scale = 1.0, seed = 1) {
  const rng = rngFactory(seed);
  const pivot = new THREE.Group();
  const trunkMat = createToonMaterial({ color: 0x6f5745, wet: 0.25, shadowStrength: 0.45 });
  const trunkH = (1.5 + rng() * 0.9) * scale;
  const trunk = makeToonMesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.22 * scale, trunkH, 7),
    trunkMat,
    { outline: 0.015 }
  );
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (rng() - 0.5) * 0.14;
  pivot.add(trunk);

  const crown = new THREE.Group();
  crown.position.y = trunkH * 0.92;
  // Slightly varied lush spring/sage/chartreuse anime foliage palettes across trees!
  const palettes = [
    [PALETTE.foliageDeep, PALETTE.foliageMid, PALETTE.foliageLight],
    [0x3a6a4d, 0x629e5a, 0x99cc74],
    [0x315f4e, 0x4f8d60, 0x7cb678],
  ];
  const cols = palettes[seed % palettes.length];
  const puffs = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = (0.68 + rng() * 0.48) * scale;
    const mat = createToonMaterial({
      color: cols[i < 2 ? 0 : i < puffs - 1 ? 1 : 2],
      wet: 0.22,
      rim: 0.22,
      shadowStrength: 0.42,
    });
    const puff = makeToonMesh(new THREE.IcosahedronGeometry(r, 1), mat, {
      outline: 0.022,
      outlineColor: 0x26443d,
    });
    const ang = (i / puffs) * Math.PI * 2 + rng() * 0.5;
    const rad = (i === puffs - 1 ? 0.15 : 0.48 + rng() * 0.36) * scale;
    puff.position.set(Math.cos(ang) * rad, (i === puffs - 1 ? 0.65 : 0.15 + rng() * 0.38) * scale, Math.sin(ang) * rad);
    puff.scale.set(1.15, 0.78 + rng() * 0.22, 1.05);
    crown.add(puff);
  }
  pivot.add(crown);
  return { pivot, crown };
}

// Build complete diorama base, quay, breakwater, lighthouse, slipway, tetrapods, seabed, underwater life, hillside
export function createHarborBase() {
  const group = new THREE.Group();
  group.name = 'harborBase';

  const concreteDeckMat = createToonMaterial({
    map: createConcreteDeckTexture(4, 3),
    wet: 0.78,
    rim: 0.08,
    specSize: 0.88,
    specStrength: 0.26,
    shadowStrength: 0.36,
  });
  const concreteWallMat = createToonMaterial({
    map: createQuayWallTexture(4),
    wet: 0.48,
    rim: 0.08,
    caustics: 0.28,
    shadowStrength: 0.42,
  });
  const concreteWallLongMat = createToonMaterial({
    map: createQuayWallTexture(6),
    wet: 0.48,
    caustics: 0.28,
    shadowStrength: 0.42,
  });
  const hazardMat = createToonMaterial({
    map: createHazardCurbTexture(6),
    wet: 0.56,
    specStrength: 0.24,
    shadowStrength: 0.36,
  });
  const hazardShortMat = createToonMaterial({
    map: createHazardCurbTexture(2.5),
    wet: 0.56,
    specStrength: 0.24,
    shadowStrength: 0.36,
  });
  const copingMat = createToonMaterial({
    color: 0xd8dfdd,
    wet: 0.65,
    specStrength: 0.24,
    shadowStrength: 0.36,
  });
  const plinthMat = createToonMaterial({
    color: PALETTE.plinthRock,
    wet: 0.12,
    rim: 0.04,
    shadowStrength: 0.5,
  });
  const plinthTrimMat = createToonMaterial({
    color: PALETTE.plinthTrim,
    wet: 0.08,
    rim: 0.02,
    shadowStrength: 0.55,
  });

  // 1. Museum-grade square diorama plinth underside (44x44)
  const plinthH = WORLD.PLINTH_RIM_Y - WORLD.PLINTH_BOTTOM_Y;
  const plinth = makeToonMesh(
    new THREE.BoxGeometry(WORLD.SIZE + 0.12, plinthH, WORLD.SIZE + 0.12),
    plinthTrimMat,
    { edges: 35, edgeOpacity: 0.4, name: 'dioramaPlinth' }
  );
  plinth.position.y = WORLD.PLINTH_BOTTOM_Y + plinthH * 0.5;
  group.add(plinth);

  // Subtle recessed mid-layer bedrock band strictly BELOW minimum seabed (-3.68) so it never pokes through!
  const subRockH = 0.22;
  const subRock = makeToonMesh(
    new THREE.BoxGeometry(WORLD.SIZE, subRockH, WORLD.SIZE),
    plinthMat,
    { edges: 35, edgeOpacity: 0.3 }
  );
  subRock.position.y = WORLD.PLINTH_RIM_Y + subRockH * 0.5;
  group.add(subRock);

  // 2. Sculpted Seabed Terrain (44x44 grid lowered inside seabed zone)
  const bedGeo = new THREE.PlaneGeometry(WORLD.SIZE, WORLD.SIZE, 56, 56);
  bedGeo.rotateX(-Math.PI / 2);
  const bPos = bedGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const z = bPos.getZ(i);
    bPos.setY(i, getSeabedY(x, z));
  }
  bedGeo.computeVertexNormals();
  const seabedMat = createToonMaterial({
    map: createSeabedTexture(5, 5),
    wet: 0.08,
    caustics: 0.55,
    shadowStrength: 0.36,
  });
  const seabed = makeToonMesh(bedGeo, seabedMat, { castShadow: false, receiveShadow: true, name: 'seabedTerrain' });
  group.add(seabed);

  // Seabed cutaway soil/gravel skirt walls along water edges (+X, +Z water half, -Z water half)
  const makeBedSkirt = (x0, z0, x1, z1, segs = 28) => {
    const positions = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const topY = getSeabedY(x, z);
      positions.push(x, topY, z);
      positions.push(x, WORLD.PLINTH_RIM_Y + 0.22, z);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m = new THREE.Mesh(
      g,
      createToonMaterial({ color: 0x627372, side: THREE.DoubleSide, wet: 0.05 })
    );
    return m;
  };
  group.add(makeBedSkirt(22, -22, 22, 22));
  group.add(makeBedSkirt(4.0, 22, 22, 22));
  group.add(makeBedSkirt(-4.5, -22, 22, -22));

  // 3. L-Shaped Concrete Quay (Fore Wing + West Wing) built as solid blocks down to subRock (-3.70)
  const quayBaseY = WORLD.PLINTH_RIM_Y + 0.22;
  const quayH = WORLD.QUAY_Y - quayBaseY;
  const quayMidY = quayBaseY + quayH * 0.5;

  // Foreground Wide Quay: x in [-22, 4.0], z in [7.0, 22.0] (26 x 15)
  const foreW = 26.0, foreD = 15.0;
  const foreMats = [
    concreteWallMat,    // +x (faces water/slipway/steps!)
    concreteWallLongMat,// -x (outer diorama cutaway)
    concreteDeckMat,    // +y (top deck)
    plinthMat,          // -y
    concreteWallLongMat,// +z (outer diorama cutaway!)
    concreteWallMat,    // -z (inner berth wall!)
  ];
  const foreQuay = makeToonMesh(new THREE.BoxGeometry(foreW, quayH, foreD), foreMats, {
    edges: 38,
    edgeOpacity: 0.36,
    name: 'foreQuay',
  });
  foreQuay.position.set(-22 + foreW * 0.5, quayMidY, 7.0 + foreD * 0.5);
  group.add(foreQuay);

  // Inner West Quay: x in [-22, -4.5], z in [-22, 7.0] (17.5 x 29.0)
  const westW = 17.5, westD = 29.0;
  const westMats = [
    concreteWallLongMat,// +x (inner berth wall!)
    concreteWallLongMat,// -x (outer diorama cutaway)
    concreteDeckMat,    // +y
    plinthMat,          // -y
    concreteWallMat,    // +z (internal seam)
    concreteWallMat,    // -z (back outer cutaway)
  ];
  const westQuay = makeToonMesh(new THREE.BoxGeometry(westW, quayH, westD), westMats, {
    edges: 38,
    edgeOpacity: 0.36,
    name: 'westQuay',
  });
  westQuay.position.set(-22 + westW * 0.5, quayMidY, -22 + westD * 0.5);
  group.add(westQuay);

  // Concrete wall cross-section cap band & footing ledge (authentic masonry cutaway detail!)
  const footingMat = createToonMaterial({ color: 0x5c7275, wet: 0.25, caustics: 0.38 });
  const foreFooting = makeToonMesh(new THREE.BoxGeometry(foreW + 0.35, 0.72, foreD + 0.35), footingMat);
  foreFooting.position.set(-22 + foreW * 0.5, WORLD.SEABED_BASE_Y + 0.36, 7.0 + foreD * 0.5);
  group.add(foreFooting);
  const westFooting = makeToonMesh(new THREE.BoxGeometry(westW + 0.35, 0.72, westD + 0.35), footingMat);
  westFooting.position.set(-22 + westW * 0.5, WORLD.SEABED_BASE_Y + 0.36, -22 + westD * 0.5);
  group.add(westFooting);

  // 4. Short Breakwater connecting West Quay end to mini lighthouse bastion
  const bwLen = WORLD.BW_MAX_X - WORLD.BW_MIN_X; // 10.3m
  const bwDepth = WORLD.BW_MAX_Z - WORLD.BW_MIN_Z; // 3.2m
  const bwH = WORLD.BREAKWATER_Y - quayBaseY;
  const bwBody = makeToonMesh(
    new THREE.BoxGeometry(bwLen, bwH, bwDepth),
    [concreteWallMat, concreteWallMat, copingMat, plinthMat, concreteWallMat, concreteWallMat],
    { edges: 36, edgeOpacity: 0.42, name: 'breakwater' }
  );
  bwBody.position.set(
    (WORLD.BW_MIN_X + WORLD.BW_MAX_X) * 0.5,
    quayBaseY + bwH * 0.5,
    (WORLD.BW_MIN_Z + WORLD.BW_MAX_Z) * 0.5
  );
  group.add(bwBody);

  // Breakwater outer parapet wall (seaward -z side)
  const parapet = makeToonMesh(new THREE.BoxGeometry(bwLen - 0.6, 0.85, 0.55), copingMat, {
    edges: 35,
    edgeOpacity: 0.4,
  });
  parapet.position.set((WORLD.BW_MIN_X + WORLD.BW_MAX_X) * 0.5 - 0.1, WORLD.BREAKWATER_Y + 0.425, WORLD.BW_MIN_Z + 0.28);
  group.add(parapet);

  // Lighthouse rounded bastion pedestal
  const bastion = makeToonMesh(
    new THREE.CylinderGeometry(2.05, 2.35, bwH + 0.15, 18),
    concreteWallMat,
    { edges: 38, edgeOpacity: 0.35 }
  );
  bastion.position.set(WORLD.LIGHTHOUSE_POS[0], quayBaseY + (bwH + 0.15) * 0.5, WORLD.LIGHTHOUSE_POS[2]);
  group.add(bastion);
  const bastionCap = makeToonMesh(new THREE.CylinderGeometry(2.12, 2.12, 0.24, 18), copingMat, { edges: 35 });
  bastionCap.position.set(WORLD.LIGHTHOUSE_POS[0], WORLD.BREAKWATER_Y + 0.12, WORLD.LIGHTHOUSE_POS[2]);
  group.add(bastionCap);

  // 5. Mini Red-and-White Striped Lighthouse (防波堤尽头小型红白灯塔)
  const lighthouse = new THREE.Group();
  lighthouse.name = 'miniLighthouse';
  lighthouse.position.set(WORLD.LIGHTHOUSE_POS[0], WORLD.BREAKWATER_Y + 0.22, WORLD.LIGHTHOUSE_POS[2]);

  const lhWhite = createToonMaterial({ color: PALETTE.lighthouseWhite, wet: 0.55, rim: 0.2, specStrength: 0.35 });
  const lhRed = createToonMaterial({ color: PALETTE.lighthouseRed, wet: 0.55, rim: 0.2, specStrength: 0.32 });
  const steelDark = createToonMaterial({ color: 0x3b4d56, wet: 0.45, specStrength: 0.3 });

  // Octagonal flared concrete plinth
  const lhBase = makeToonMesh(new THREE.CylinderGeometry(1.18, 1.38, 0.72, 12), copingMat, { outline: 0.022 });
  lhBase.position.y = 0.36;
  lighthouse.add(lhBase);

  // Striped tapered body bands (white / red / white / red)
  const bands = [
    { rTop: 1.04, rBot: 1.15, h: 1.35, y: 0.72, mat: lhWhite },
    { rTop: 0.94, rBot: 1.04, h: 1.25, y: 2.07, mat: lhRed },
    { rTop: 0.85, rBot: 0.94, h: 1.25, y: 3.32, mat: lhWhite },
    { rTop: 0.78, rBot: 0.85, h: 0.88, y: 4.57, mat: lhRed },
  ];
  for (const b of bands) {
    const seg = makeToonMesh(new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 16), b.mat, { outline: 0.024 });
    seg.position.y = b.y + b.h * 0.5;
    lighthouse.add(seg);
  }

  // Steel doorway with metallic frame, recessed panel, porthole window & handle
  const lhDoorFrame = makeToonMesh(new THREE.BoxGeometry(0.68, 1.24, 0.14), steelDark, { edges: 35 });
  lhDoorFrame.position.set(0, 1.32, 1.06);
  lighthouse.add(lhDoorFrame);
  const lhDoor = makeToonMesh(new THREE.BoxGeometry(0.54, 1.12, 0.16), createToonMaterial({ color: 0x6f4b3e, wet: 0.4 }), { edges: 35 });
  lhDoor.position.set(0, 1.30, 1.08);
  lighthouse.add(lhDoor);
  const porthole = new THREE.Mesh(
    new THREE.CircleGeometry(0.11, 12),
    new THREE.MeshBasicMaterial({ color: 0xd9f2f4 })
  );
  porthole.position.set(0, 1.56, 1.17);
  lighthouse.add(porthole);
  const portRing = makeToonMesh(new THREE.TorusGeometry(0.115, 0.02, 6, 12), steelDark, { castShadow: false });
  portRing.position.set(0, 1.56, 1.17);
  lighthouse.add(portRing);

  // Upper gallery balcony + railing
  const gallery = makeToonMesh(new THREE.CylinderGeometry(1.18, 0.92, 0.24, 16), lhWhite, { outline: 0.02 });
  gallery.position.y = 5.52;
  lighthouse.add(gallery);
  const railRing = makeToonMesh(new THREE.TorusGeometry(1.1, 0.032, 8, 24), steelDark);
  railRing.rotation.x = Math.PI / 2;
  railRing.position.y = 6.08;
  lighthouse.add(railRing);
  const railMid = makeToonMesh(new THREE.TorusGeometry(1.1, 0.02, 6, 24), steelDark);
  railMid.rotation.x = Math.PI / 2;
  railMid.position.y = 5.86;
  lighthouse.add(railMid);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const post = makeToonMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.52, 6), steelDark, { castShadow: false });
    post.position.set(Math.cos(a) * 1.1, 5.84, Math.sin(a) * 1.1);
    lighthouse.add(post);
  }

  // Lantern glass housing + brass Fresnel lens + daytime beacon beam (normally off until darkest cloud!)
  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 0.92, 14),
    new THREE.MeshBasicMaterial({ color: 0xdff6f8, transparent: true, opacity: 0.42, depthWrite: false })
  );
  lanternGlass.position.y = 6.08;
  lighthouse.add(lanternGlass);

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
  const beaconCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.56, 12), beaconMat);
  beaconCore.position.y = 6.08;
  lighthouse.add(beaconCore);

  // Rotating beacon light cone (only visible during rare cloud-darkened moment!)
  const beaconPivot = new THREE.Group();
  beaconPivot.position.y = 6.1;
  const coneMat = new THREE.ShaderMaterial({
    uniforms: { uIntensity: { value: 0.0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormV;
      varying vec3 vViewP;
      void main() {
        vUv = uv;
        vNormV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewP = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormV;
      varying vec3 vViewP;
      void main() {
        // vUv.y = 1 at lighthouse lens apex, 0 at wide open far end -> fade softly to 0 at far end!
        float lenFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float edge = pow(abs(dot(normalize(vNormV), normalize(vViewP))), 1.75);
        gl_FragColor = vec4(1.0, 0.92, 0.64, lenFade * edge * uIntensity * 0.28);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(1.8, 12, 18, 1, true);
  coneGeo.translate(0, -6, 0);
  coneGeo.rotateZ(Math.PI / 2);
  const beam1 = new THREE.Mesh(coneGeo, coneMat);
  const beam2 = new THREE.Mesh(coneGeo, coneMat);
  beam2.rotation.y = Math.PI;
  beaconPivot.add(beam1, beam2);
  lighthouse.add(beaconPivot);

  const beaconPointLight = new THREE.PointLight(0xffe08a, 0, 14, 1.8);
  beaconPointLight.position.y = 6.1;
  lighthouse.add(beaconPointLight);

  // Red dome roof + finial spire
  const lhDome = makeToonMesh(
    new THREE.SphereGeometry(0.68, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    lhRed,
    { outline: 0.024 }
  );
  lhDome.position.y = 6.5;
  lighthouse.add(lhDome);
  const spire = makeToonMesh(new THREE.CylinderGeometry(0.025, 0.045, 0.95, 6), steelDark);
  spire.position.y = 7.45;
  lighthouse.add(spire);
  const ball = makeToonMesh(new THREE.SphereGeometry(0.09, 8, 8), createToonMaterial({ color: PALETTE.brassGold, wet: 0.8 }));
  ball.position.y = 7.16;
  lighthouse.add(ball);

  // Exterior iron ladder cleanly stood off outside tapered lighthouse wall (r(y) = 1.15 - 0.078*(y-0.72))
  for (let i = 0; i < 2; i++) {
    const rail = makeToonMesh(new THREE.CylinderGeometry(0.022, 0.022, 4.9, 6), steelDark, { castShadow: false });
    rail.position.set(i === 0 ? -0.18 : 0.18, 3.1, -1.10);
    rail.rotation.x = 0.078;
    lighthouse.add(rail);
  }
  for (let r = 0; r < 14; r++) {
    const ry = 0.9 + r * 0.34;
    const rz = -1.10 + (ry - 3.1) * 0.078;
    const rung = makeToonMesh(new THREE.BoxGeometry(0.36, 0.03, 0.03), steelDark, { castShadow: false });
    rung.position.set(0, ry, rz);
    lighthouse.add(rung);
  }

  group.add(lighthouse);

  // 6. Yellow/Black Diagonal Hazard Curbs (护轮坎) with clean solid yellow/concrete end caps!
  const curbEndMat = createToonMaterial({ color: PALETTE.hazardYellow, wet: 0.56, shadowStrength: 0.36 });
  const addCurb = (len, x, z, rotY, useShort = false) => {
    const faceMat = useShort ? hazardShortMat : hazardMat;
    // BoxGeometry material order: +x, -x, +y, -y, +z, -z
    const m = makeToonMesh(
      new THREE.BoxGeometry(len, 0.24, 0.32),
      [curbEndMat, curbEndMat, faceMat, curbEndMat, faceMat, faceMat],
      { edges: 35, edgeOpacity: 0.42 }
    );
    m.position.set(x, WORLD.QUAY_Y + 0.12, z);
    m.rotation.y = rotY;
    group.add(m);
  };
  // Along inner West quay edge (x = -4.66, from z = -12.0 to z = 7.0)
  addCurb(18.6, -4.66, -2.5, Math.PI / 2);
  // Along foreground quay berth edge (z = 7.16, from x = -4.5 to x = 2.0, stopping before steps!)
  addCurb(6.4, -1.25, 7.16, 0, true);
  // Short stub on foreground quay +x edge between boarding platform end (11.4) and slipway (12.2)
  addCurb(0.85, 3.84, 11.75, Math.PI / 2, true);
  // Short stub along breakwater inner edge
  addCurb(7.2, 0.1, -12.36, 0, true);

  // 7. Concrete Steps OUTSIDE foreQuay wall (x = 4.0..5.05!) descending cleanly onto boarding platform!
  const stepMat = createToonMaterial({ color: 0xcbd4d2, wet: 0.65, specStrength: 0.24 });
  const nosingMat = createToonMaterial({ color: 0x6f8388, wet: 0.65 });
  const stepCount = 4;
  for (let i = 0; i < stepCount; i++) {
    const sx = 4.14 + i * 0.28;
    const topY = WORLD.QUAY_Y - (i + 1) * ((WORLD.QUAY_Y - WORLD.PLATFORM_Y) / (stepCount + 1));
    const h = Math.max(0.14, topY - WORLD.PLATFORM_Y);
    const step = makeToonMesh(new THREE.BoxGeometry(0.30, h, 2.72), stepMat, { edges: 35, edgeOpacity: 0.42 });
    step.position.set(sx, WORLD.PLATFORM_Y + h * 0.5, 8.6);
    group.add(step);
    const nosing = makeToonMesh(new THREE.BoxGeometry(0.055, 0.032, 2.74), nosingMat, { castShadow: false });
    nosing.position.set(sx + 0.13, topY + 0.008, 8.6);
    group.add(nosing);
  }
  // Low concrete cheek curbs framing steps (top curb behind clear umbrella + sloped side curb flanking steps!)
  for (const cz of [7.12, 10.08]) {
    const cheek = makeToonMesh(new THREE.BoxGeometry(1.85, 0.48, 0.24), copingMat, { edges: 35 });
    cheek.position.set(3.05, WORLD.QUAY_Y + 0.08, cz);
    group.add(cheek);
    const sideCheek = makeToonMesh(new THREE.BoxGeometry(1.25, 0.52, 0.22), copingMat, { edges: 35 });
    sideCheek.position.set(4.52, WORLD.PLATFORM_Y + 0.36, cz);
    sideCheek.rotation.z = -0.68;
    group.add(sideCheek);
  }
  // Low boarding platform (上下船平台) extending from x = 4.0 to 5.65, z in [7.0, 11.4], top y = 0.44
  const platH = WORLD.PLATFORM_Y - quayBaseY;
  const plat = makeToonMesh(
    new THREE.BoxGeometry(1.65, platH, 4.4),
    [concreteWallMat, concreteWallMat, concreteDeckMat, plinthMat, concreteWallMat, concreteWallMat],
    { edges: 35, edgeOpacity: 0.42, name: 'boardingPlatform' }
  );
  plat.position.set(4.825, quayBaseY + platH * 0.5, 9.2);
  group.add(plat);
  // Rubber dock bumpers on boarding platform edge
  const bumperMat = createToonMaterial({ color: 0x263138, wet: 0.5 });
  for (const bz of [7.7, 9.2, 10.7]) {
    const bmp = makeToonMesh(new THREE.BoxGeometry(0.16, 0.34, 0.48), bumperMat, { edges: 35 });
    bmp.position.set(5.68, 0.26, bz);
    group.add(bmp);
  }

  // 8. Sloped Concrete Boat Slipway (斜坡式滑道 スロープ)
  const sl = WORLD.SLIPWAY;
  const slipW = sl.z1 - sl.z0;
  const slipLen = Math.hypot(sl.x1 - sl.x0, sl.y0 - sl.y1);
  const slipAngle = Math.atan2(sl.y0 - sl.y1, sl.x1 - sl.x0);
  const slipGroup = new THREE.Group();
  slipGroup.name = 'boatSlipway';
  const slipSlab = makeToonMesh(
    new THREE.BoxGeometry(slipLen, 0.5, slipW),
    createToonMaterial({
      map: createConcreteDeckTexture(2, 2),
      color: 0xc2d0ce,
      wet: 0.72,
      caustics: 0.36,
    }),
    { edges: 35, edgeOpacity: 0.4 }
  );
  slipSlab.rotation.z = -slipAngle;
  slipSlab.position.set((sl.x0 + sl.x1) * 0.5, (sl.y0 + sl.y1) * 0.5 - 0.18, (sl.z0 + sl.z1) * 0.5);
  slipGroup.add(slipSlab);
  // Anti-slip traction ribs seated visibly ON TOP of slipSlab (top = ry + 0.07!)
  for (let i = 1; i <= 9; i++) {
    const t = i / 10;
    const rx = sl.x0 + (sl.x1 - sl.x0) * t;
    const ry = sl.y0 + (sl.y1 - sl.y0) * t;
    const rib = makeToonMesh(new THREE.BoxGeometry(0.08, 0.045, slipW - 0.36), copingMat, { castShadow: false, edges: 35, edgeOpacity: 0.35 });
    rib.position.set(rx, ry + 0.078, (sl.z0 + sl.z1) * 0.5);
    rib.rotation.z = -slipAngle;
    slipGroup.add(rib);
  }
  // Slipway concrete support wedge seated solidly down into seabed
  const slipSupport = makeToonMesh(
    new THREE.BoxGeometry(sl.x1 - sl.x0, 3.6, slipW - 0.1),
    concreteWallMat,
    { edges: 36, edgeOpacity: 0.35 }
  );
  slipSupport.position.set((sl.x0 + sl.x1) * 0.5, -2.25, (sl.z0 + sl.z1) * 0.5);
  slipGroup.add(slipSupport);
  group.add(slipGroup);

  // 9. Rusty Iron Ladder & Mooring Rings along quay wall (锈蚀铁梯、系船环)
  const rustMat = createToonMaterial({ color: PALETTE.rustDark, wet: 0.45, shadowStrength: 0.45 });
  const ladder = new THREE.Group();
  ladder.name = 'quayIronLadder';
  ladder.position.set(-4.36, 0, -2.5);
  for (const dz of [-0.28, 0.28]) {
    const rail = makeToonMesh(new THREE.CylinderGeometry(0.028, 0.028, 3.05, 6), rustMat);
    rail.position.set(0, 0.1, dz);
    ladder.add(rail);
    // Curved grab loop at top
    const grab = makeToonMesh(new THREE.TorusGeometry(0.18, 0.026, 6, 12, Math.PI), rustMat);
    grab.position.set(-0.18, 1.62, dz);
    ladder.add(grab);
  }
  for (let r = 0; r < 9; r++) {
    const rung = makeToonMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), rustMat, { castShadow: false });
    rung.rotation.x = Math.PI / 2;
    rung.position.set(0, -1.15 + r * 0.33, 0);
    ladder.add(rung);
  }
  group.add(ladder);

  // Mooring rings on quay walls (west wall, fore wall, breakwater inner wall, foreground outer cutaway stub)
  const ringGeo = new THREE.TorusGeometry(0.13, 0.028, 6, 12);
  const ringSpots = [
    [-4.42, 0.72, 4.8, Math.PI / 2],
    [-4.42, 0.68, -0.4, Math.PI / 2],
    [-4.42, 0.72, -5.8, Math.PI / 2],
    [-4.42, 0.70, -10.5, Math.PI / 2],
    [-1.4, 0.72, 6.92, 0],
    [1.2, 0.70, 6.92, 0],
    [4.08, 0.72, 18.8, Math.PI / 2],
    [0.6, 0.78, -12.12, 0],
    [3.8, 0.76, -12.12, 0],
  ];
  for (const [rx, ry, rz, rotY] of ringSpots) {
    const plate = makeToonMesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), rustMat, { castShadow: false });
    plate.position.set(rx, ry + 0.06, rz);
    plate.rotation.y = rotY;
    group.add(plate);
    const ring = makeToonMesh(ringGeo, rustMat, { castShadow: false });
    ring.position.set(rx + (rotY !== 0 ? 0.05 : 0), ry - 0.02, rz + (rotY === 0 ? -0.05 : 0));
    ring.rotation.y = rotY;
    ring.rotation.x = 0.25;
    group.add(ring);
  }

  // 10. Barnacles, Oyster Shells & Swaying Seaweed clinging to quay walls (藤壶、牡蛎壳、海藻)
  const rng = rngFactory(777);
  const barnacleMat = createToonMaterial({ color: 0xc8cfc4, wet: 0.35, caustics: 0.32 });
  const oysterMat = createToonMaterial({ color: 0x62736d, wet: 0.4, caustics: 0.32 });
  const barnGeo = new THREE.ConeGeometry(0.08, 0.07, 6);
  const oystGeo = new THREE.DodecahedronGeometry(0.09, 0);
  const barnCount = 130;
  const oystCount = 70;
  const barnInst = new THREE.InstancedMesh(barnGeo, barnacleMat, barnCount);
  const oystInst = new THREE.InstancedMesh(oystGeo, oysterMat, oystCount);
  const dummy = new THREE.Object3D();

  // Barnacles snugly clustered right onto concrete tidal line
  const placeWallCluster = (inst, count, scaleRange) => {
    for (let i = 0; i < count; i++) {
      const seg = rng();
      let x, y, z, rotZ = 0, rotX = 0;
      y = -0.62 + rng() * 0.85;
      if (seg < 0.48) {
        x = -4.49; z = -12.0 + rng() * 18.8; rotZ = -Math.PI / 2;
      } else if (seg < 0.72) {
        x = -4.4 + rng() * 8.2; z = 6.99; rotX = -Math.PI / 2;
      } else if (seg < 0.88) {
        // Stay clear of solid concrete slipway (z = 12.2 .. 17.6)
        x = 4.01; z = rng() < 0.16 ? 11.4 + rng() * 0.7 : 17.7 + rng() * 4.1; rotZ = -Math.PI / 2;
      } else {
        x = -4.0 + rng() * 9.6; z = -12.19; rotX = -Math.PI / 2;
      }
      dummy.position.set(x, y, z);
      dummy.rotation.set(rotX + (rng() - 0.5) * 0.3, rng() * 6, rotZ + (rng() - 0.5) * 0.3);
      const s = scaleRange[0] + rng() * (scaleRange[1] - scaleRange[0]);
      dummy.scale.set(s * 0.85, s * 0.55, s * 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  };
  placeWallCluster(barnInst, barnCount, [0.75, 1.55]);
  placeWallCluster(oystInst, oystCount, [0.85, 1.75]);

  // Swaying Seaweed fronds attached along lower quay wall & rocks
  const seaweedMeshes = [];
  const kelpMat = createToonMaterial({ color: 0x2f6d58, side: THREE.DoubleSide, wet: 0.1, caustics: 0.35 });
  const kelpGeo = new THREE.PlaneGeometry(0.18, 1.05, 1, 5);
  kelpGeo.translate(0, -0.525, 0);
  const kelpSpots = [
    [-4.35, -0.1, 4.2], [-4.35, -0.15, 2.8], [-4.35, -0.08, 0.5], [-4.35, -0.12, -4.4],
    [-4.35, -0.14, -7.8], [-4.35, -0.1, -10.2], [4.12, -0.12, 18.8], [4.12, -0.08, 20.1],
    [1.8, -0.1, -12.05], [4.2, -0.12, -12.05], [5.8, -0.15, -11.8],
  ];
  for (let i = 0; i < kelpSpots.length; i++) {
    const [kx, ky, kz] = kelpSpots[i];
    for (let f = 0; f < 3; f++) {
      const m = new THREE.Mesh(kelpGeo, kelpMat);
      m.position.set(kx + (rng() - 0.5) * 0.25, ky - rng() * 0.35, kz + (rng() - 0.5) * 0.45);
      m.rotation.y = rng() * Math.PI * 2;
      m.scale.set(0.8 + rng() * 0.5, 0.75 + rng() * 0.9, 1);
      m.userData.phase = rng() * Math.PI * 2;
      seaweedMeshes.push(m);
      group.add(m);
    }
  }

  // 11. Tetrapod clusters (消波块) around breakwater tip & foreground outer corner
  const tetraPlacements = [
    // Breakwater seaward tip
    { pos: [8.1, -0.25, -14.8], rot: [0.4, 0.8, 0.2], s: 1.05 },
    { pos: [9.0, -0.05, -13.6], rot: [-0.3, 1.9, 0.5], s: 1.12 },
    { pos: [8.4, 0.65, -13.9], rot: [0.8, 0.2, -0.4], s: 0.98 },
    { pos: [7.6, -0.18, -15.6], rot: [0.1, 2.4, 0.7], s: 1.0 },
    { pos: [9.6, -0.45, -14.8], rot: [-0.5, 0.5, 0.1], s: 1.08 },
    { pos: [8.0, -0.32, -12.6], rot: [0.6, 1.3, -0.2], s: 0.96 },
    { pos: [9.2, 0.42, -12.9], rot: [0.2, 3.1, 0.6], s: 0.92 },
    // Outer foreground quay corner next to slipway
    { pos: [4.9, -0.35, 19.3], rot: [0.3, 1.2, 0.4], s: 1.05 },
    { pos: [6.0, -0.15, 20.1], rot: [-0.4, 0.6, 0.2], s: 1.1 },
    { pos: [5.5, 0.58, 19.9], rot: [0.9, 2.1, -0.3], s: 0.96 },
    { pos: [4.8, -0.2, 20.8], rot: [-0.2, 2.9, 0.6], s: 1.0 },
    { pos: [6.7, -0.42, 18.8], rot: [0.5, 1.7, -0.4], s: 0.95 },
  ];
  for (const tp of tetraPlacements) {
    const t = createTetrapodGeometry();
    t.position.set(...tp.pos);
    t.rotation.set(...tp.rot);
    t.scale.setScalar(tp.s);
    group.add(t);
  }

  // 12. Underwater Scene (3.2): Rocks, sunken old tires, anchor + anchor chain, seagrass clumps, fish school!
  const rockMat = createToonMaterial({ color: 0x62777a, wet: 0.08, caustics: 0.5, shadowStrength: 0.4 });
  for (let i = 0; i < 28; i++) {
    const rx = -3.8 + rng() * 24.5;
    const rz = -20.5 + rng() * 41.0;
    if (rx < 4.5 && rz > 6.5) continue;
    if (rx < -3.5 && rz < 7.0) continue;
    if (rx < 7.0 && rz > -16.5 && rz < -11.5) continue;
    const r = 0.22 + rng() * 0.45;
    const rock = makeToonMesh(new THREE.DodecahedronGeometry(r, 0), rockMat, { castShadow: false });
    rock.position.set(rx, getSeabedY(rx, rz) + r * 0.35, rz);
    rock.scale.set(1.25, 0.65, 0.95);
    rock.rotation.set(rng() * 0.4, rng() * 6, rng() * 0.4);
    group.add(rock);
  }

  // 3 Sunken old tires (placed cleanly near exposed +X/+Z cutaway walls so viewers can see them!)
  const tireMat = createToonMaterial({ color: 0x2a373d, wet: 0.12, caustics: 0.42 });
  const sunkenTires = [
    [15.8, 17.5, 0.3, 0.2],
    [18.2, 6.2, 1.1, -0.35],
    [11.4, -4.5, 0.08, 0.12],
  ];
  for (const [tx, tz, rx, rz] of sunkenTires) {
    const tire = makeToonMesh(new THREE.TorusGeometry(0.46, 0.16, 8, 18), tireMat, { castShadow: false, outline: 0.015 });
    tire.position.set(tx, getSeabedY(tx, tz) + 0.22, tz);
    tire.rotation.set(Math.PI * 0.48 + rx, rng() * 3, rz);
    group.add(tire);
  }

  // Sunken anchor & heavy rusted anchor chain lying on seabed near the front-right cutaway
  const chainGroup = new THREE.Group();
  chainGroup.name = 'anchorAndChain';
  const anchorMat = createToonMaterial({ color: 0x6f5143, wet: 0.15, caustics: 0.38 });
  const ax = 15.2, az = 12.6, ay = getSeabedY(15.2, 12.6);
  const anchor = new THREE.Group();
  const shank = makeToonMesh(new THREE.CylinderGeometry(0.06, 0.08, 1.45, 7), anchorMat, { castShadow: false });
  shank.rotation.z = Math.PI / 2;
  anchor.add(shank);
  const stock = makeToonMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 6), anchorMat, { castShadow: false });
  stock.rotation.x = Math.PI / 2;
  stock.position.set(-0.55, 0, 0);
  anchor.add(stock);
  const fluke = makeToonMesh(new THREE.TorusGeometry(0.48, 0.065, 6, 12, Math.PI * 0.9), anchorMat, { castShadow: false });
  fluke.rotation.z = Math.PI * 0.55;
  fluke.position.set(0.45, 0, 0);
  anchor.add(fluke);
  anchor.position.set(ax, ay + 0.12, az);
  anchor.rotation.set(0.22, 0.7, 0.12);
  chainGroup.add(anchor);

  const linkGeo = new THREE.TorusGeometry(0.11, 0.028, 6, 10);
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const lx = ax - 0.75 - t * 5.8;
    const lz = az + Math.sin(t * 4.2) * 1.15 - t * 2.1;
    const ly = getSeabedY(lx, lz) + 0.08;
    const link = makeToonMesh(linkGeo, anchorMat, { castShadow: false });
    link.position.set(lx, ly, lz);
    link.rotation.set(i % 2 === 0 ? Math.PI / 2 : 0.25, 0.35 + t * 0.8, 0.1);
    chainGroup.add(link);
  }
  group.add(chainGroup);

  // Extra foreground-right underwater storytelling props: mossy boulders & weathered sunken crate!
  const mossRockMat = createToonMaterial({ color: 0x4b7467, wet: 0.08, caustics: 0.45 });
  for (const [mx, mz, mr] of [[18.6, 15.2, 0.48], [19.5, 11.4, 0.36], [11.2, 18.4, 0.42]]) {
    const mb = makeToonMesh(new THREE.DodecahedronGeometry(mr, 0), mossRockMat, { castShadow: false });
    mb.position.set(mx, getSeabedY(mx, mz) + mr * 0.32, mz);
    mb.scale.set(1.2, 0.72, 1.05);
    group.add(mb);
  }
  const sunkenCrate = makeToonMesh(
    new THREE.BoxGeometry(0.68, 0.32, 0.46),
    createToonMaterial({ color: 0x625a4c, wet: 0.1, caustics: 0.42 }),
    { castShadow: false, edges: 35 }
  );
  sunkenCrate.position.set(17.8, getSeabedY(17.8, 16.0) + 0.16, 16.0);
  sunkenCrate.rotation.set(0.14, 0.62, -0.08);
  group.add(sunkenCrate);

  // Subtle concrete outer deck coping trim along exposed foreground cutaway edge
  const deckRimF = makeToonMesh(new THREE.BoxGeometry(26.04, 0.14, 0.22), copingMat, { castShadow: false, edges: 35, edgeOpacity: 0.3 });
  deckRimF.position.set(-9.0, WORLD.QUAY_Y - 0.05, 22.02);
  group.add(deckRimF);
  const deckRimW = makeToonMesh(new THREE.BoxGeometry(0.22, 0.14, 44.04), copingMat, { castShadow: false, edges: 35, edgeOpacity: 0.3 });
  deckRimW.position.set(-22.02, WORLD.QUAY_Y - 0.05, 0.0);
  group.add(deckRimW);
  const grassMeshes = [];
  const grassMat = createToonMaterial({ color: 0x297558, side: THREE.DoubleSide, wet: 0.05, caustics: 0.16, shadowStrength: 0.3 });
  const bladeGeo = new THREE.PlaneGeometry(0.14, 1.35, 1, 5);
  const bgp = bladeGeo.attributes.position;
  for (let i = 0; i < bgp.count; i++) {
    const by = bgp.getY(i) + 0.675; // 0 .. 1.35
    const t = by / 1.35;
    bgp.setX(i, bgp.getX(i) * (1.0 - t * 0.78) + Math.sin(t * 2.2) * 0.08);
    bgp.setY(i, by);
  }
  bladeGeo.computeVertexNormals();
  const grassSpots = [
    [13.4, 15.6], [17.8, 13.8], [16.4, 3.2], [19.2, -3.5], [14.5, -8.2],
    [10.2, 16.5], [12.5, -18.5], [17.4, -14.0], [10.4, 4.8], [13.2, 8.8],
  ];
  for (const [gx, gz] of grassSpots) {
    const gy = getSeabedY(gx, gz);
    for (let b = 0; b < 10; b++) {
      const blade = new THREE.Mesh(bladeGeo, grassMat);
      blade.position.set(gx + (rng() - 0.5) * 1.15, gy - 0.05, gz + (rng() - 0.5) * 1.15);
      blade.rotation.y = rng() * Math.PI * 2;
      blade.scale.set(0.95 + rng() * 0.65, 0.65 + rng() * 0.8, 1);
      blade.userData.phase = rng() * Math.PI * 2;
      grassMeshes.push(blade);
      group.add(blade);
    }
  }

  // Swimming small fish school (18 stylized anime fish!) that scatter when camera zooms close
  const fishGroup = new THREE.Group();
  fishGroup.name = 'fishSchool';
  const fishCenter = new THREE.Vector3(14.5, -1.55, 9.2);
  const fishes = [];
  const fishBodyGeo = new THREE.ConeGeometry(0.085, 0.34, 6);
  fishBodyGeo.rotateX(Math.PI / 2);
  fishBodyGeo.scale(0.55, 1.0, 1.0);
  const fishTailGeo = new THREE.ConeGeometry(0.075, 0.14, 4);
  fishTailGeo.rotateX(-Math.PI / 2);
  fishTailGeo.scale(0.35, 1.0, 1.0);

  for (let i = 0; i < 18; i++) {
    const col = i % 3 === 0 ? 0xf2f8f7 : i % 3 === 1 ? 0x9cd8dc : 0xf4c97e;
    const fMat = createToonMaterial({ color: col, wet: 0.35, rim: 0.35, caustics: 0.3 });
    const fPivot = new THREE.Group();
    const body = makeToonMesh(fishBodyGeo, fMat, { castShadow: false, outline: 0.01 });
    const tail = makeToonMesh(fishTailGeo, fMat, { castShadow: false });
    tail.position.z = -0.22;
    fPivot.add(body, tail);
    const orbitR = 1.1 + rng() * 2.4;
    const orbitSpeed = 0.45 + rng() * 0.42;
    const orbitPhase = rng() * Math.PI * 2;
    const baseY = -2.2 + rng() * 1.45;
    const scatterDir = new THREE.Vector3(rng() - 0.5, (rng() - 0.5) * 0.35, rng() - 0.5).normalize();
    fishGroup.add(fPivot);
    fishes.push({ pivot: fPivot, tail, orbitR, orbitSpeed, orbitPhase, baseY, scatterDir, scatterAmt: 0, phase: rng() * 6 });
  }
  group.add(fishGroup);

  // 13. Far Corner Hillside (长满绿树的山坡 + 4户瓦顶民家)
  const hillGroup = new THREE.Group();
  hillGroup.name = 'hillsideGroup';

  // Stone retaining wall separating harbor street from hillside
  const wallMat = createToonMaterial({
    map: createQuayWallTexture(3),
    color: 0xbec5be,
    wet: 0.25,
    shadowStrength: 0.45,
  });
  const retWall = makeToonMesh(new THREE.BoxGeometry(17.5, 2.2, 0.7), wallMat, { edges: 35, edgeOpacity: 0.38 });
  retWall.position.set(-13.25, WORLD.QUAY_Y + 1.0, -11.4);
  hillGroup.add(retWall);
  const retWallSide = makeToonMesh(new THREE.BoxGeometry(0.7, 2.2, 10.6), wallMat, { edges: 35, edgeOpacity: 0.38 });
  retWallSide.position.set(-4.85, WORLD.QUAY_Y + 1.0, -16.7);
  hillGroup.add(retWallSide);

  // Sculpted grass slope with painterly geological earth/rock cliff strata cutaway sides (flush to z = -22.0!)
  const soilSideMat = createToonMaterial({ map: createCliffStrataTexture(2), wet: 0.12, rim: 0.04, shadowStrength: 0.42 });
  const hGeo = new THREE.BoxGeometry(17.4, 5.2, 10.6, 22, 1, 16);
  const hp = hGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const lx = hp.getX(i); // -8.7 .. +8.7
    const ly = hp.getY(i);
    const lz = hp.getZ(i); // -5.3 .. +5.3
    if (ly > 0) {
      const tx = Math.max(0, (8.7 - lx) / 17.4);
      const tz = Math.max(0, (5.3 - lz) / 10.6);
      const ridge = Math.pow(tx * 0.65 + tz * 0.65, 1.15) * 5.1;
      const bump = Math.sin(lx * 0.42) * Math.cos(lz * 0.48) * 0.32;
      hp.setY(i, WORLD.QUAY_Y + 1.2 + ridge + bump);
    } else {
      hp.setY(i, WORLD.QUAY_Y - 0.1);
    }
  }
  hGeo.computeVertexNormals();
  const hillMat = createToonMaterial({ color: PALETTE.foliageMid, wet: 0.15, rim: 0.18, shadowStrength: 0.42 });
  // BoxGeometry face material order: +x, -x, +y (grass top!), -y, +z, -z
  const hillMesh = makeToonMesh(
    hGeo,
    [soilSideMat, soilSideMat, hillMat, soilSideMat, soilSideMat, soilSideMat],
    { receiveShadow: true, castShadow: true, name: 'hillsideSlope', edges: 42, edgeOpacity: 0.25 }
  );
  hillMesh.position.set(-13.3, 0, -16.7);
  hillGroup.add(hillMesh);

  // Dark bedrock stone strata band flush along hillside rear cutaway (-x & -z)
  const strataMat = createToonMaterial({ color: 0x566267, wet: 0.08 });
  const strataW = makeToonMesh(new THREE.BoxGeometry(0.18, 1.15, 10.62), strataMat, { castShadow: false });
  strataW.position.set(-22.02, WORLD.QUAY_Y + 0.52, -16.7);
  hillGroup.add(strataW);
  const strataN = makeToonMesh(new THREE.BoxGeometry(17.44, 1.15, 0.18), strataMat, { castShadow: false });
  strataN.position.set(-13.3, WORLD.QUAY_Y + 0.52, -22.02);
  hillGroup.add(strataN);

  // Helper to match house/tree Y to hillside slope height
  const getHillY = (wx, wz) => {
    const lx = wx - (-13.3);
    const lz = wz - (-16.7);
    const tx = Math.max(0, (8.7 - lx) / 17.4);
    const tz = Math.max(0, (5.3 - lz) / 10.6);
    return WORLD.QUAY_Y + 1.2 + Math.pow(tx * 0.65 + tz * 0.65, 1.15) * 5.1 + Math.sin(lx * 0.42) * Math.cos(lz * 0.48) * 0.32;
  };

  // Stone stairway climbing from quay up the hillside
  const stairMat = createToonMaterial({ color: 0xbac0bc, wet: 0.42 });
  for (let s = 0; s < 8; s++) {
    const sx = -8.4 - s * 0.45;
    const sz = -11.6 - s * 0.55;
    const sy = getHillY(sx, sz);
    const step = makeToonMesh(new THREE.BoxGeometry(1.15, 0.45, 0.72), stairMat, { edges: 35 });
    step.position.set(sx, Math.max(WORLD.QUAY_Y + s * 0.3, sy - 0.15), sz);
    hillGroup.add(step);
  }

  // 4 charming coastal tile-roofed houses (瓦顶民家)
  const tileDark = createRoofTileTexture('#4e626f', '#6d8492', '#30414d');
  const tileWarm = createRoofTileTexture('#80574a', '#a37668', '#52342c');
  const tileTeal = createRoofTileTexture('#456f75', '#649297', '#2b4b50');
  const houses = [
    { x: -17.6, z: -18.2, ry: 0.18, w: 3.4, d: 2.8, h: 2.35, roof: tileDark, wall: 0xefe9db, trim: 0x7a5c47 },
    { x: -12.6, z: -17.4, ry: -0.08, w: 3.1, d: 2.5, h: 2.05, roof: tileWarm, wall: 0xf4f0e4, trim: 0x6f5542 },
    { x: -15.8, z: -13.9, ry: 0.06, w: 2.9, d: 2.35, h: 1.9, roof: tileTeal, wall: 0xe6e9e2, trim: 0x5c6966 },
    { x: -8.2, z: -16.8, ry: 0.25, w: 2.6, d: 2.2, h: 1.85, roof: tileDark, wall: 0xede6d8, trim: 0x785d4b },
  ];
  for (const hd of houses) {
    const h = createHillsideHouse({ width: hd.w, depth: hd.d, height: hd.h, roofTex: hd.roof, wallHex: hd.wall, trimHex: hd.trim });
    h.position.set(hd.x, getHillY(hd.x, hd.z) - 0.12, hd.z);
    h.rotation.y = hd.ry;
    hillGroup.add(h);
  }

  // Lush hillside anime trees (swaying in gust wave order!)
  const hillsideTrees = [];
  const treeCoords = [
    [-20.2, -16.2, 1.25], [-19.6, -20.1, 1.35], [-15.2, -20.4, 1.28], [-10.8, -20.2, 1.15],
    [-6.6, -19.8, 1.05], [-18.8, -13.2, 1.0], [-13.4, -14.2, 0.92], [-10.2, -16.8, 0.92],
    [-6.2, -14.0, 0.88], [-14.2, -16.6, 0.78], [-20.4, -12.6, 0.96], [-11.5, -19.2, 0.85],
  ];
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const { pivot, crown } = createAnimeTree(sc, 300 + idx * 17);
    pivot.position.set(tx, getHillY(tx, tz) - 0.18, tz);
    hillGroup.add(pivot);
    hillsideTrees.push({ pivot, crown, worldX: tx, worldZ: tz, phase: idx * 0.83 });
  });

  // Low stone retaining wall cap coping for clean hillside finish
  const capMat = createToonMaterial({ color: 0xcdd4d0, wet: 0.42 });
  const retCap = makeToonMesh(new THREE.BoxGeometry(17.7, 0.22, 0.88), capMat, { edges: 35, edgeOpacity: 0.35 });
  retCap.position.set(-13.25, WORLD.QUAY_Y + 2.15, -11.4);
  hillGroup.add(retCap);
  const retCapSide = makeToonMesh(new THREE.BoxGeometry(0.88, 0.22, 10.8), capMat, { edges: 35, edgeOpacity: 0.35 });
  retCapSide.position.set(-4.85, WORLD.QUAY_Y + 2.15, -16.7);
  hillGroup.add(retCapSide);

  // Subtle weathered white metal safety handrail running along top of hillside retaining wall
  const railMat = createToonMaterial({ color: 0xdbe3e2, wet: 0.5 });
  const rTopBar = makeToonMesh(new THREE.CylinderGeometry(0.032, 0.032, 16.4, 6), railMat, { castShadow: false });
  rTopBar.rotation.z = Math.PI / 2;
  rTopBar.position.set(-13.4, WORLD.QUAY_Y + 2.86, -11.4);
  hillGroup.add(rTopBar);
  for (let rx = -21.0; rx <= -5.6; rx += 2.2) {
    const rPost = makeToonMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.62, 5), railMat, { castShadow: false });
    rPost.position.set(rx, WORLD.QUAY_Y + 2.55, -11.4);
    hillGroup.add(rPost);
  }

  // Low bush puffs seated cleanly inside hillside retaining wall crest
  for (let i = 0; i < 12; i++) {
    const bx = -20.6 + i * 1.32;
    const bz = -12.6 + (rng() - 0.5) * 0.4;
    const bush = makeToonMesh(
      new THREE.IcosahedronGeometry(0.42 + rng() * 0.22, 1),
      createToonMaterial({ color: i % 2 === 0 ? PALETTE.foliageLight : PALETTE.foliageMid, wet: 0.22 }),
      { outline: 0.015, outlineColor: 0x26443d, castShadow: false }
    );
    bush.position.set(bx, getHillY(bx, bz) + 0.14, bz);
    bush.scale.set(1.25, 0.72, 1.0);
    hillGroup.add(bush);
  }

  group.add(hillGroup);

  return {
    group,
    seaweedMeshes,
    grassMeshes,
    fishes,
    fishCenter,
    hillsideTrees,
    lighthouse: { group: lighthouse, beaconPivot, coneMat, beaconPointLight, beaconMat },
  };
}
