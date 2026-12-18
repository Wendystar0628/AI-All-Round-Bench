import * as THREE from 'three';
import { PALETTE, WORLD } from './config.js';
import { createToonMaterial, makeToonMesh, createAnimeGlassMaterial } from './toon.js';
import {
  createShutterTexture,
  createRoofTileTexture,
  createWoodTexture,
  createBlackboardTexture,
  createTimetableTexture,
  createClockTexture,
  createCrateBlueTexture,
  createVendingFrontTexture,
  createSoftGlowTexture,
} from './textures.js';
import { createSunbeamMaterial } from './waterAndSky.js';

// Shared helper to build a detailed white plastic fish crate or blue turnover basket
export function createFishCrate(isBlue = false) {
  const g = new THREE.Group();
  const mat = isBlue
    ? createToonMaterial({ map: createCrateBlueTexture(), wet: 0.55, specStrength: 0.3 })
    : createToonMaterial({ color: 0xf2f5f2, wet: 0.62, specStrength: 0.34, rim: 0.16 });
  const innerMat = createToonMaterial({ color: isBlue ? 0x265973 : 0xd8e1df, wet: 0.45 });

  // Outer shell + hollow recessed top
  const base = makeToonMesh(new THREE.BoxGeometry(0.68, 0.24, 0.46), mat, { edges: 35, edgeOpacity: 0.4 });
  base.position.y = 0.12;
  g.add(base);
  const rim = makeToonMesh(new THREE.BoxGeometry(0.72, 0.045, 0.50), mat, { castShadow: false });
  rim.position.y = 0.24;
  g.add(rim);
  const cavity = makeToonMesh(new THREE.BoxGeometry(0.60, 0.02, 0.38), innerMat, { castShadow: false });
  cavity.position.y = 0.255;
  g.add(cavity);
  return g;
}

// Build Fishermen's Coop Warehouse (渔协仓库) with half-raised shutter, rich interior, sunbeams, ceiling caustics
function buildWarehouse() {
  const g = new THREE.Group();
  g.name = 'fishermenWarehouse';
  // Positioned on West Quay: x in [-16.6, -9.2] (w=7.4), z in [-8.3, +0.7] (d=9.0)
  g.position.set(-12.9, WORLD.QUAY_Y, -3.8);

  const W = 7.4, D = 9.0, H = 4.65;
  const wallT = 0.28;

  const extMat = createToonMaterial({ color: PALETTE.warehouseWall, wet: 0.42, rim: 0.14, shadowStrength: 0.38 });
  const intWallMat = createToonMaterial({ color: 0xd9e1df, wet: 0.12, cloudDisable: 0.85, shadowStrength: 0.36 });
  const roofMat = createToonMaterial({
    map: createRoofTileTexture('#4a6672', '#6d8a96', '#2e444e'),
    wet: 0.6,
    specStrength: 0.3,
  });
  const ceilMat = createToonMaterial({
    color: 0xbecbcf,
    wet: 0.1,
    caustics: 0.88,      // Swaying water caustic reflections on warehouse ceiling!
    causticsY: 1.0,
    cloudDisable: 0.4,
    shadowStrength: 0.35,
  });
  const floorMat = createToonMaterial({ color: 0x9aa9aa, wet: 0.72, specStrength: 0.32, cloudDisable: 0.7 });
  const metalMat = createToonMaterial({ color: PALETTE.warehouseMetal, wet: 0.48, specStrength: 0.32 });
  const rustTrim = createToonMaterial({ color: 0x8f5b48, wet: 0.4 });
  const shutterMat = createToonMaterial({ map: createShutterTexture(), wet: 0.52, specStrength: 0.28 });

  // Floor slab with subtle damp puddle decals
  const floor = makeToonMesh(new THREE.BoxGeometry(W, 0.14, D), floorMat, { castShadow: false, receiveShadow: true });
  floor.position.y = 0.07;
  g.add(floor);

  // Crisp cool-slate reflective interior puddles on warehouse floor (catching window light!)
  const wpC = document.createElement('canvas');
  wpC.width = 128; wpC.height = 128;
  const wpCtx = wpC.getContext('2d');
  const wpG = wpCtx.createRadialGradient(64, 64, 6, 64, 64, 58);
  wpG.addColorStop(0, 'rgba(92, 146, 158, 0.62)');
  wpG.addColorStop(0.55, 'rgba(68, 114, 128, 0.48)');
  wpG.addColorStop(0.84, 'rgba(48, 78, 88, 0.28)');
  wpG.addColorStop(1, 'rgba(48, 78, 88, 0.0)');
  wpCtx.fillStyle = wpG; wpCtx.fillRect(0, 0, 128, 128);
  // Subtle sky reflection glint crescent inside puddle
  wpCtx.fillStyle = 'rgba(225, 248, 250, 0.48)';
  wpCtx.beginPath(); wpCtx.ellipse(54, 52, 22, 9, -0.25, 0, Math.PI * 2); wpCtx.fill();
  const wpTex = new THREE.CanvasTexture(wpC);
  const puddleMat = new THREE.MeshBasicMaterial({ map: wpTex, transparent: true, depthWrite: false });
  [
    [1.1, 0.25, 2.7, 1.85],
    [0.45, -1.7, 2.2, 1.45],
    [1.75, 2.0, 1.9, 1.3],
  ].forEach(([px, pz, sx, sz]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(px, 0.148, pz);
    g.add(p);
  });

  // Scattered translucent glistening ice cubes on floor near fish crates
  const iceMat = createToonMaterial({ color: 0xdff8fb, transparent: true, opacity: 0.78, wet: 0.9, specStrength: 0.65 });
  const iceGeo = new THREE.BoxGeometry(0.11, 0.075, 0.11);
  [
    [1.1, 0.1], [1.32, 0.24], [0.95, 0.35], [1.45, -0.05], [0.7, -1.6], [0.88, -1.78],
    [1.65, 1.4], [1.82, 1.22], [1.5, 1.6], [0.22, -1.45],
  ].forEach(([ix, iz], idx) => {
    const cube = makeToonMesh(iceGeo, iceMat, { castShadow: false });
    cube.position.set(ix, 0.17, iz);
    cube.rotation.set(0.1, idx * 0.7, 0.15);
    g.add(cube);
  });

  // Back wall (-X, with high clerestory window cutouts allowing sunbeams IN!)
  // Lower solid band (y = 0 .. 2.85)
  const backLower = makeToonMesh(new THREE.BoxGeometry(wallT, 2.85, D), [intWallMat, extMat, extMat, extMat, extMat, extMat], { edges: 35 });
  backLower.position.set(-W * 0.5 + wallT * 0.5, 1.425, 0);
  g.add(backLower);
  // Upper lintel band above high windows (y = 4.05 .. H)
  const backUpper = makeToonMesh(new THREE.BoxGeometry(wallT, H - 4.05, D), extMat, { edges: 35 });
  backUpper.position.set(-W * 0.5 + wallT * 0.5, 4.05 + (H - 4.05) * 0.5, 0);
  g.add(backUpper);
  // Pillars separating 3 high clerestory windows on -X wall
  for (const pz of [-4.15, -1.4, 1.4, 4.15]) {
    const col = makeToonMesh(new THREE.BoxGeometry(wallT, 1.22, 0.72), extMat, { edges: 35 });
    col.position.set(-W * 0.5 + wallT * 0.5, 3.45, pz);
    g.add(col);
  }
  // Translucent high window panes
  const hiGlass = createAnimeGlassMaterial({ opacity: 0.22, doubleSide: true });
  for (const wz of [-2.78, 0.0, 2.78]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.2), hiGlass);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(-W * 0.5 + wallT * 0.5, 3.45, wz);
    g.add(pane);
  }

  // North wall (-Z)
  const northWall = makeToonMesh(new THREE.BoxGeometry(W, H, wallT), [extMat, extMat, extMat, extMat, intWallMat, extMat], { edges: 35 });
  northWall.position.set(0, H * 0.5, -D * 0.5 + wallT * 0.5);
  g.add(northWall);

  // South wall (+Z, faces harbor alley!) with side window opening so alley views see right inside
  const sLeft = makeToonMesh(new THREE.BoxGeometry(3.8, H, wallT), [extMat, extMat, extMat, extMat, extMat, intWallMat], { edges: 35 });
  sLeft.position.set(-W * 0.5 + 1.9, H * 0.5, D * 0.5 - wallT * 0.5);
  g.add(sLeft);
  const sRight = makeToonMesh(new THREE.BoxGeometry(1.4, H, wallT), [extMat, extMat, extMat, extMat, extMat, intWallMat], { edges: 35 });
  sRight.position.set(W * 0.5 - 0.7, H * 0.5, D * 0.5 - wallT * 0.5);
  g.add(sRight);
  const sBot = makeToonMesh(new THREE.BoxGeometry(2.2, 1.35, wallT), extMat, { edges: 35 });
  sBot.position.set(W * 0.5 - 2.5, 0.675, D * 0.5 - wallT * 0.5);
  g.add(sBot);
  const sTop = makeToonMesh(new THREE.BoxGeometry(2.2, 1.45, wallT), extMat, { edges: 35 });
  sTop.position.set(W * 0.5 - 2.5, H - 0.725, D * 0.5 - wallT * 0.5);
  g.add(sTop);
  const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.85), hiGlass);
  sGlass.position.set(W * 0.5 - 2.5, 2.28, D * 0.5 - wallT * 0.5);
  g.add(sGlass);
  const sMullion = makeToonMesh(new THREE.BoxGeometry(0.08, 1.85, 0.14), metalMat, { castShadow: false });
  sMullion.position.set(W * 0.5 - 2.5, 2.28, D * 0.5 - wallT * 0.5);
  g.add(sMullion);

  // Front wall (+X, berth-facing) with LARGE half-raised rolling shutter (wide open view inside!)
  const fPierN = makeToonMesh(new THREE.BoxGeometry(wallT, H, 1.25), extMat, { edges: 35 });
  fPierN.position.set(W * 0.5 - wallT * 0.5, H * 0.5, -D * 0.5 + 0.625);
  g.add(fPierN);
  const fPierS = makeToonMesh(new THREE.BoxGeometry(wallT, H, 1.25), extMat, { edges: 35 });
  fPierS.position.set(W * 0.5 - wallT * 0.5, H * 0.5, D * 0.5 - 0.625);
  g.add(fPierS);
  const fHeader = makeToonMesh(new THREE.BoxGeometry(wallT, 1.0, D - 2.5), extMat, { edges: 35 });
  fHeader.position.set(W * 0.5 - wallT * 0.5, H - 0.5, 0);
  g.add(fHeader);

  // Half-raised corrugated rolling shutter (pulled higher so sunbeams, ceiling caustics & blackboard read clearly!)
  const shutter = makeToonMesh(new THREE.BoxGeometry(0.12, 1.12, D - 2.56), shutterMat, { edges: 35, edgeOpacity: 0.45 });
  shutter.position.set(W * 0.5 - 0.16, 3.16, 0);
  g.add(shutter);
  const shutterBox = makeToonMesh(new THREE.BoxGeometry(0.45, 0.42, D - 2.3), metalMat, { edges: 35 });
  shutterBox.position.set(W * 0.5 - 0.08, 3.9, 0);
  g.add(shutterBox);
  const shutterHandle = makeToonMesh(new THREE.BoxGeometry(0.24, 0.08, D - 2.5), rustTrim, { castShadow: false });
  shutterHandle.position.set(W * 0.5 - 0.16, 2.60, 0);
  g.add(shutterHandle);

  // Steel canopy awning overhanging shutter entrance (+X), flush to shutterBox front & braced onto solid outer piers!
  const awning = makeToonMesh(new THREE.BoxGeometry(1.62, 0.10, D - 0.6), roofMat, { edges: 35 });
  awning.position.set(W * 0.5 + 0.94, 3.86, 0);
  awning.rotation.z = -0.18;
  g.add(awning);
  for (const bz of [-3.88, 3.88]) {
    const brace = makeToonMesh(new THREE.BoxGeometry(1.46, 0.085, 0.09), rustTrim, { edges: 35 });
    brace.position.set(W * 0.5 + 0.64, 3.45, bz);
    brace.rotation.z = 0.43;
    g.add(brace);
  }

  // Painted signboard above warehouse shutter: 汐見漁協
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512; signCanvas.height = 128;
  const sctx = signCanvas.getContext('2d');
  sctx.fillStyle = '#edf1ee'; sctx.fillRect(0, 0, 512, 128);
  sctx.strokeStyle = '#3e6e7a'; sctx.lineWidth = 10; sctx.strokeRect(8, 8, 496, 112);
  sctx.fillStyle = '#2d5360';
  sctx.font = '700 54px "Source Han Serif CN", "Noto Serif SC", sans-serif';
  sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
  sctx.fillText('汐見漁協 荷捌所', 256, 66);
  const whSignTex = new THREE.CanvasTexture(signCanvas);
  whSignTex.colorSpace = THREE.SRGBColorSpace;
  const whSign = makeToonMesh(
    new THREE.BoxGeometry(0.10, 0.72, 3.6),
    createToonMaterial({ map: whSignTex, wet: 0.45 }),
    { edges: 35 }
  );
  whSign.position.set(W * 0.5 + 0.08, 4.35, 0);
  g.add(whSign);

  // Sloped corrugated roof + interior caustic-catching ceiling underside!
  const ceil = makeToonMesh(new THREE.PlaneGeometry(W - 0.1, D - 0.1), ceilMat, { castShadow: false, receiveShadow: false });
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H - 0.06;
  g.add(ceil);

  // Exterior shallow gable roof overhang
  const rShape = new THREE.Shape();
  rShape.moveTo(-W * 0.56, 0);
  rShape.lineTo(0, 1.32);
  rShape.lineTo(W * 0.56, 0);
  rShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(rShape, { depth: D + 0.9, bevelEnabled: false });
  roofGeo.translate(0, 0, -(D + 0.9) * 0.5);
  const roof = makeToonMesh(roofGeo, roofMat, { edges: 30, edgeOpacity: 0.44 });
  roof.position.y = H - 0.02;
  g.add(roof);
  const ridgeCap = makeToonMesh(new THREE.BoxGeometry(0.32, 0.22, D + 1.02), metalMat, { edges: 35 });
  ridgeCap.position.y = H + 1.32;
  g.add(ridgeCap);
  // Two iconic coastal warehouse roof ventilator turbines (屋上換気扇)
  for (const vz of [-2.4, 2.4]) {
    const vStem = makeToonMesh(new THREE.CylinderGeometry(0.22, 0.26, 0.36, 8), metalMat, { castShadow: false });
    vStem.position.set(0, H + 1.56, vz);
    g.add(vStem);
    const vDome = makeToonMesh(new THREE.SphereGeometry(0.34, 10, 6), createToonMaterial({ color: 0xbac7c9, wet: 0.72, specStrength: 0.4 }), { outline: 0.01 });
    vDome.scale.set(1.0, 0.65, 1.0);
    vDome.position.set(0, H + 1.80, vz);
    g.add(vDome);
  }

  // Rain gutter & corner downspout pipe
  const gutter = makeToonMesh(new THREE.BoxGeometry(0.18, 0.14, D + 0.8), metalMat);
  gutter.position.set(W * 0.56, H - 0.05, 0);
  g.add(gutter);
  const pipe = makeToonMesh(new THREE.CylinderGeometry(0.065, 0.065, H, 8), metalMat);
  pipe.position.set(W * 0.5 + 0.12, H * 0.5, D * 0.5 - 0.05);
  g.add(pipe);

  // --- VISIBLE WAREHOUSE INTERIOR PROPS ---
  // 1. Stacks of white & blue fish crates (成垛鱼箱)
  const crateStacks = [
    { x: 0.2, z: -2.6, count: 4, blue: false, ry: 0.08 },
    { x: 1.1, z: -2.5, count: 3, blue: true, ry: -0.12 },
    { x: -1.2, z: -1.2, count: 5, blue: false, ry: 0.05 },
    { x: -0.4, z: 2.0, count: 3, blue: true, ry: 0.18 },
    { x: 0.9, z: 2.55, count: 2, blue: false, ry: -0.06 },
  ];
  for (const st of crateStacks) {
    for (let i = 0; i < st.count; i++) {
      const c = createFishCrate(i % 2 === 1 ? !st.blue : st.blue);
      c.position.set(st.x + (i % 2) * 0.03, 0.14 + i * 0.265, st.z);
      c.rotation.y = st.ry + (i - 1) * 0.04;
      g.add(c);
    }
  }

  // 2. Commercial Ice Freezer Chest (冰柜)
  const freezer = new THREE.Group();
  freezer.position.set(-2.35, 0.14, 1.85);
  const frBody = makeToonMesh(
    new THREE.BoxGeometry(1.15, 0.92, 2.2),
    createToonMaterial({ color: 0xeef3f3, wet: 0.35, cloudDisable: 0.7 }),
    { edges: 35 }
  );
  frBody.position.y = 0.46;
  freezer.add(frBody);
  const frTrim = makeToonMesh(new THREE.BoxGeometry(1.18, 0.1, 2.24), createToonMaterial({ color: 0x3b7a8c }), { castShadow: false });
  frTrim.position.y = 0.9;
  freezer.add(frTrim);
  const frLid = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 2.05),
    new THREE.MeshBasicMaterial({ color: 0x9bd7e6, transparent: true, opacity: 0.65 })
  );
  frLid.rotation.x = -Math.PI / 2;
  frLid.position.y = 0.96;
  freezer.add(frLid);
  g.add(freezer);

  // 3. Platform Dial Scale (磅秤) tucked south-east clear of Shot 8 blackboard sightline!
  const scale = new THREE.Group();
  scale.position.set(2.15, 0.14, 2.55);
  scale.rotation.y = 0.15;
  const scBase = makeToonMesh(new THREE.BoxGeometry(0.86, 0.16, 0.72), createToonMaterial({ color: 0x5c757e }), { edges: 35 });
  scBase.position.y = 0.08;
  scale.add(scBase);
  const scPost = makeToonMesh(new THREE.BoxGeometry(0.12, 1.15, 0.12), createToonMaterial({ color: 0x4b636c }));
  scPost.position.set(-0.32, 0.66, 0);
  scale.add(scPost);
  const scDial = makeToonMesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 14), createToonMaterial({ color: 0x5c757e }));
  scDial.rotation.z = Math.PI / 2;
  scDial.position.set(-0.28, 1.32, 0);
  scale.add(scDial);
  const scFace = makeToonMesh(new THREE.CircleGeometry(0.23, 14), createToonMaterial({ color: 0xf6f4ea, cloudDisable: 0.9 }), { castShadow: false });
  scFace.rotation.y = Math.PI / 2;
  scFace.position.set(-0.215, 1.32, 0);
  scale.add(scFace);
  const scNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.02), new THREE.MeshBasicMaterial({ color: 0xd14436 }));
  scNeedle.position.set(-0.205, 1.37, 0.02);
  scNeedle.rotation.x = 0.5;
  scale.add(scNeedle);
  g.add(scale);

  // 4. Auction Blackboard mounted facing open shutter (黑板上写着拍卖价格)
  const bb = makeToonMesh(
    new THREE.BoxGeometry(0.08, 1.55, 2.55),
    createToonMaterial({ map: createBlackboardTexture(), wet: 0.08, cloudDisable: 0.9 }),
    { edges: 35 }
  );
  bb.position.set(-W * 0.5 + wallT + 0.06, 1.85, -0.35);
  g.add(bb);

  // 5. Rounded Rubber Rain Boots hanging neatly on wall pegs (墙上挂着雨靴)
  const bootColors = [0xe8b93a, 0x3a7a80, 0xd45b42];
  for (let b = 0; b < 3; b++) {
    const bGroup = new THREE.Group();
    const bMat = createToonMaterial({ color: bootColors[b], wet: 0.68, cloudDisable: 0.8 });
    const soleMat = createToonMaterial({ color: 0x333c40, wet: 0.5 });
    const bz = -3.35 + b * 0.46;
    bGroup.position.set(-W * 0.5 + wallT + 0.14, 1.62, bz);
    const peg = makeToonMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), rustTrim, { castShadow: false });
    peg.rotation.z = Math.PI / 2;
    peg.position.set(-0.08, 0.22, 0);
    bGroup.add(peg);
    // Boot hanging strap loop
    const loop = makeToonMesh(new THREE.TorusGeometry(0.045, 0.012, 5, 10), soleMat, { castShadow: false });
    loop.position.set(0.02, 0.20, 0);
    bGroup.add(loop);
    // Vertical rounded rubber shaft
    const leg = makeToonMesh(new THREE.CylinderGeometry(0.078, 0.068, 0.40, 10), bMat, { castShadow: false, outline: 0.009 });
    leg.position.set(0.03, -0.02, 0);
    bGroup.add(leg);
    // Top cuff collar
    const cuff = makeToonMesh(new THREE.TorusGeometry(0.078, 0.016, 6, 12), soleMat, { castShadow: false });
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0.03, 0.18, 0);
    bGroup.add(cuff);
    // Rounded toe foot pointing outward from wall (+x)
    const foot = makeToonMesh(new THREE.SphereGeometry(0.075, 10, 8), bMat, { castShadow: false, outline: 0.009 });
    foot.scale.set(1.65, 0.72, 0.92);
    foot.position.set(0.11, -0.22, 0);
    bGroup.add(foot);
    const sole = makeToonMesh(new THREE.BoxGeometry(0.24, 0.035, 0.14), soleMat, { castShadow: false });
    sole.position.set(0.10, -0.26, 0);
    bGroup.add(sole);
    g.add(bGroup);
  }

  // 6. Subtle warm overhead hanging industrial lamps inside warehouse
  const lampShadeMat = createToonMaterial({ color: 0x45616c, side: THREE.DoubleSide });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0c2 });
  for (const lz of [-2.0, 1.6]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.0, 4), lampShadeMat);
    cord.position.set(-0.2, H - 0.55, lz);
    g.add(cord);
    const shade = makeToonMesh(new THREE.ConeGeometry(0.32, 0.18, 12, 1, true), lampShadeMat, { castShadow: false });
    shade.position.set(-0.2, H - 1.06, lz);
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bulbMat);
    bulb.position.set(-0.2, H - 1.12, lz);
    g.add(bulb);
  }
  const whFillLight = new THREE.PointLight(0xffebc2, 1.4, 12, 1.5);
  whFillLight.position.set(0.4, 2.8, -0.2);
  g.add(whFillLight);

  // 7. Rich pale-gold volumetric SUNBEAM SHAFTS + shimmering floating motes streaming from high -X windows!
  const beamMat = createSunbeamMaterial(0.52);
  const moteGeo = new THREE.BufferGeometry();
  const mPos = [];
  for (const wz of [-2.78, 0.0, 2.78]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 1.65, 6.6, 14, 1, true), beamMat);
    shaft.position.set(-0.75, 1.98, wz + 0.42);
    shaft.rotation.z = -0.82;
    shaft.rotation.x = 0.22;
    shaft.renderOrder = 5;
    g.add(shaft);
    for (let m = 0; m < 16; m++) {
      const t = (m + 0.5) / 16;
      const sx = -3.1 + t * 4.4 + Math.sin(m * 3.7 + wz) * 0.35;
      const sy = 3.2 - t * 2.5 + Math.cos(m * 2.9) * 0.25;
      const sz = wz + t * 0.75 + Math.sin(m * 4.3) * 0.42;
      mPos.push(sx, sy, sz);
    }
  }
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      map: createSoftGlowTexture(),
      color: 0xfff5c4,
      size: 0.19,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  motes.renderOrder = 6;
  g.add(motes);

  return g;
}

// Build Waiting Room (候船室) with large floor-to-ceiling glass on +X and +Z showing rich interior
function buildWaitingRoom() {
  const g = new THREE.Group();
  g.name = 'waitingRoom';
  // x in [-17.0, -9.8] (w=7.2), z in [5.5, 10.9] (d=5.4)
  g.position.set(-13.4, WORLD.QUAY_Y, 8.2);

  const W = 7.2, D = 5.4, H = 3.55;
  const wallMat = createToonMaterial({ color: PALETTE.waitingWall, wet: 0.24, rim: 0.16, cloudDisable: 0.65 });
  const intWall = createToonMaterial({ color: 0xf0eadb, wet: 0.05, cloudDisable: 0.9, shadowStrength: 0.28 });
  const woodMat = createToonMaterial({ map: createWoodTexture('#9b7352', '#6a4b33'), wet: 0.12, cloudDisable: 0.85 });
  const frameMat = createToonMaterial({ color: 0x45606b, wet: 0.42, specStrength: 0.28 });
  const roofMat = createToonMaterial({
    map: createRoofTileTexture('#4d6f74', '#6d949a', '#2e4a4f'),
    wet: 0.62,
    specStrength: 0.3,
  });
  const glassMat = createAnimeGlassMaterial({ tint: 0xdff5f8, opacity: 0.20, doubleSide: true });

  // Solid concrete foundation curb & step grounding waiting room firmly onto quay deck!
  const baseCurb = makeToonMesh(
    new THREE.BoxGeometry(W + 0.34, 0.22, D + 0.34),
    createToonMaterial({ color: 0x9aa9aa, wet: 0.55 }),
    { edges: 35, edgeOpacity: 0.42 }
  );
  baseCurb.position.y = 0.11;
  g.add(baseCurb);

  // Interior warm wooden floor slab
  const floor = makeToonMesh(new THREE.BoxGeometry(W - 0.06, 0.18, D - 0.06), woodMat, { castShadow: false, receiveShadow: true });
  floor.position.y = 0.22;
  g.add(floor);

  // Back walls (-X and -Z) keep interior framed clearly behind glass
  const backW = makeToonMesh(new THREE.BoxGeometry(0.24, H, D), [intWall, wallMat, wallMat, wallMat, wallMat, wallMat], { edges: 35 });
  backW.position.set(-W * 0.5 + 0.12, H * 0.5, 0);
  g.add(backW);
  const backN = makeToonMesh(new THREE.BoxGeometry(W, H, 0.24), [wallMat, wallMat, wallMat, wallMat, intWall, wallMat], { edges: 35 });
  backN.position.set(0, H * 0.5, -D * 0.5 + 0.12);
  g.add(backN);

  // Low knee wall & floor-to-ceiling glass mullions on +Z (front) and +X (berth-facing!)
  const addWindowWall = (len, isZFace) => {
    const wg = new THREE.Group();
    const low = makeToonMesh(new THREE.BoxGeometry(len, 0.32, 0.2), wallMat, { edges: 35 });
    low.position.y = 0.22;
    wg.add(low);
    const top = makeToonMesh(new THREE.BoxGeometry(len, 0.28, 0.2), frameMat, { edges: 35 });
    top.position.y = H - 0.14;
    wg.add(top);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.2, H - 0.65), glassMat);
    glass.position.y = 0.36 + (H - 0.65) * 0.5;
    wg.add(glass);
    const mullions = isZFace ? 3 : 3;
    for (let i = 0; i <= mullions; i++) {
      const mx = -len * 0.5 + (i / mullions) * len;
      const post = makeToonMesh(new THREE.BoxGeometry(0.11, H, 0.16), frameMat, { edges: 35 });
      post.position.set(mx, H * 0.5, 0);
      wg.add(post);
    }
    if (!isZFace) {
      wg.rotation.y = Math.PI / 2;
      wg.position.set(W * 0.5 - 0.1, 0, 0);
    } else {
      wg.position.set(0, 0, D * 0.5 - 0.1);
    }
    g.add(wg);
  };
  addWindowWall(W, true);
  addWindowWall(D, false);

  // Ceiling (shifted below fascia bottom y = H - 0.05 to eliminate z-fighting hatching!)
  const ceil = makeToonMesh(
    new THREE.PlaneGeometry(W - 0.1, D - 0.1),
    createToonMaterial({ color: 0xe6e4d8, cloudDisable: 0.9 }),
    { castShadow: false, receiveShadow: false }
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H - 0.08;
  g.add(ceil);

  // Fascia soffit collar
  const fascia = makeToonMesh(new THREE.BoxGeometry(W + 1.0, 0.18, D + 1.0), frameMat, { edges: 35 });
  fascia.position.set(0, H + 0.04, 0);
  g.add(fascia);
  // Crisp hipped-pyramid tiled coastal roof
  const hipGeo = new THREE.ConeGeometry(Math.hypot(W + 1.2, D + 1.2) * 0.52, 1.48, 4);
  hipGeo.rotateY(Math.PI / 4);
  hipGeo.scale(1.18, 1.0, 0.90);
  const hipRoof = makeToonMesh(hipGeo, roofMat, { edges: 30, edgeOpacity: 0.44 });
  hipRoof.position.set(0, H + 0.85, 0);
  g.add(hipRoof);
  // Roof apex finial cap seated cleanly on the 4-sided pyramid peak (no floating horizontal beam!)
  const rCap = makeToonMesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), frameMat, { edges: 35 });
  rCap.position.set(0, H + 1.56, 0);
  g.add(rCap);
  const rFinial = makeToonMesh(new THREE.ConeGeometry(0.22, 0.22, 4), frameMat, { castShadow: false });
  rFinial.rotation.y = Math.PI / 4;
  rFinial.position.set(0, H + 1.72, 0);
  g.add(rFinial);
  // Corner rain downspout pipe
  const wrPipe = makeToonMesh(new THREE.CylinderGeometry(0.055, 0.055, H + 0.1, 8), frameMat);
  wrPipe.position.set(W * 0.5 + 0.02, H * 0.5, D * 0.5 + 0.02);
  g.add(wrPipe);

  // Small exterior sign on eaves: 待合所
  const wsC = document.createElement('canvas');
  wsC.width = 256; wsC.height = 96;
  const wctx = wsC.getContext('2d');
  wctx.fillStyle = '#3a6c78'; wctx.fillRect(0, 0, 256, 96);
  wctx.strokeStyle = '#f2f0e4'; wctx.lineWidth = 6; wctx.strokeRect(8, 8, 240, 80);
  wctx.fillStyle = '#f7f5ea'; wctx.font = '700 42px "Source Han Serif CN", "Noto Serif SC", sans-serif';
  wctx.textAlign = 'center'; wctx.textBaseline = 'middle';
  wctx.fillText('待合所', 128, 50);
  const wsTex = new THREE.CanvasTexture(wsC);
  wsTex.colorSpace = THREE.SRGBColorSpace;
  const wsSign = makeToonMesh(new THREE.BoxGeometry(1.6, 0.56, 0.08), createToonMaterial({ map: wsTex, wet: 0.4 }), { edges: 35 });
  wsSign.position.set(1.85, H + 0.04, D * 0.5 + 0.54);
  g.add(wsSign);

  // --- VISIBLE WAITING ROOM INTERIOR ---
  // 1. Two wooden benches (木长椅)
  const addBench = (bx, bz, ry) => {
    const bg = new THREE.Group();
    const legMat = createToonMaterial({ color: 0x3b4d56, cloudDisable: 0.9 });
    // Seat slats
    for (let s = 0; s < 3; s++) {
      const slat = makeToonMesh(new THREE.BoxGeometry(2.35, 0.07, 0.16), woodMat, { castShadow: false });
      slat.position.set(0, 0.48, -0.18 + s * 0.18);
      bg.add(slat);
    }
    // Backrest slats
    for (let s = 0; s < 2; s++) {
      const slat = makeToonMesh(new THREE.BoxGeometry(2.35, 0.16, 0.06), woodMat, { castShadow: false });
      slat.position.set(0, 0.74 + s * 0.21, -0.27 - s * 0.03);
      slat.rotation.x = -0.12;
      bg.add(slat);
    }
    // Cast-iron legs
    for (const lx of [-0.96, 0.96]) {
      const leg = makeToonMesh(new THREE.BoxGeometry(0.08, 0.48, 0.52), legMat, { castShadow: false });
      leg.position.set(lx, 0.24, -0.02);
      bg.add(leg);
      const backLeg = makeToonMesh(new THREE.BoxGeometry(0.08, 0.65, 0.07), legMat, { castShadow: false });
      backLeg.position.set(lx, 0.72, -0.28);
      backLeg.rotation.x = -0.12;
      bg.add(backLeg);
    }
    bg.position.set(bx, 0.16, bz);
    bg.rotation.y = ry;
    g.add(bg);
  };
  addBench(-0.2, -1.55, 0);
  addBench(-2.35, 0.95, Math.PI / 2);

  // 2. Side Wooden Table shifted cleanly into right glass bay (zero mullion clipping!)
  const table = makeToonMesh(new THREE.BoxGeometry(1.45, 0.08, 0.68), woodMat, { castShadow: false });
  table.position.set(2.34, 0.88, -1.65);
  g.add(table);
  for (const [lx, lz] of [[-0.6, -0.24], [0.6, -0.24], [-0.6, 0.24], [0.6, 0.24]]) {
    const leg = makeToonMesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), woodMat, { castShadow: false });
    leg.position.set(2.34 + lx, 0.52, -1.65 + lz);
    g.add(leg);
  }

  // Vintage Radio
  const radio = new THREE.Group();
  radio.position.set(2.08, 0.92, -1.65);
  radio.rotation.y = -0.22;
  const rBody = makeToonMesh(new THREE.BoxGeometry(0.56, 0.34, 0.26), createToonMaterial({ color: 0x8d5f43, cloudDisable: 0.9 }), { edges: 35, castShadow: false });
  rBody.position.y = 0.17;
  radio.add(rBody);
  const rGrille = makeToonMesh(new THREE.BoxGeometry(0.28, 0.22, 0.02), createToonMaterial({ color: 0xd9cbb0, cloudDisable: 0.9 }), { castShadow: false });
  rGrille.position.set(-0.1, 0.17, 0.13);
  radio.add(rGrille);
  const rDial = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.08), new THREE.MeshBasicMaterial({ color: 0xffd785 }));
  rDial.position.set(0.14, 0.23, 0.135);
  radio.add(rDial);
  for (const kx of [0.1, 0.19]) {
    const knob = makeToonMesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 8), createToonMaterial({ color: PALETTE.brassGold }), { castShadow: false });
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.12, 0.14);
    radio.add(knob);
  }
  const ant = makeToonMesh(new THREE.CylinderGeometry(0.008, 0.012, 0.65, 5), frameMat, { castShadow: false });
  ant.position.set(-0.18, 0.62, -0.05);
  ant.rotation.z = -0.25;
  radio.add(ant);
  g.add(radio);

  // Retro Japanese Enamel Hot Water Kettle + spout, arched handle, lid knob & 2 teacups (角落热水壶)
  const kettle = new THREE.Group();
  kettle.position.set(2.69, 0.92, -1.62);
  const kEnamel = createToonMaterial({ color: 0xde6f4b, wet: 0.52, specStrength: 0.35, cloudDisable: 0.9 });
  const kDark = createToonMaterial({ color: 0x2f3c42, cloudDisable: 0.9 });
  const kBase = makeToonMesh(new THREE.CylinderGeometry(0.145, 0.155, 0.045, 12), kDark, { castShadow: false });
  kBase.position.y = 0.022;
  kettle.add(kBase);
  const kBody = makeToonMesh(new THREE.CylinderGeometry(0.108, 0.148, 0.30, 12), kEnamel, { castShadow: false, outline: 0.008 });
  kBody.position.y = 0.19;
  kettle.add(kBody);
  const kLid = makeToonMesh(new THREE.CylinderGeometry(0.088, 0.108, 0.055, 12), kDark, { castShadow: false });
  kLid.position.y = 0.36;
  kettle.add(kLid);
  const kKnob = makeToonMesh(new THREE.SphereGeometry(0.026, 8, 6), kDark, { castShadow: false });
  kKnob.position.y = 0.405;
  kettle.add(kKnob);
  // Curved pouring spout (+X)
  const spoutCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.11, 0.16, 0),
    new THREE.Vector3(0.20, 0.22, 0),
    new THREE.Vector3(0.21, 0.33, 0)
  );
  kettle.add(makeToonMesh(new THREE.TubeGeometry(spoutCurve, 8, 0.022, 6, false), kEnamel, { castShadow: false }));
  // Arched Bakelite handle (-X side / overhead)
  const handleCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.11, 0.12, 0),
    new THREE.Vector3(-0.24, 0.26, 0),
    new THREE.Vector3(-0.08, 0.36, 0)
  );
  kettle.add(makeToonMesh(new THREE.TubeGeometry(handleCurve, 10, 0.017, 6, false), kDark, { castShadow: false }));
  g.add(kettle);
  for (const [cx, cz] of [[2.50, -1.45], [2.80, -1.42]]) {
    const cup = makeToonMesh(new THREE.CylinderGeometry(0.045, 0.038, 0.075, 8), createToonMaterial({ color: 0xf4f5ef, cloudDisable: 0.9 }), { castShadow: false });
    cup.position.set(cx, 0.96, cz);
    g.add(cup);
  }

  // 3. Faded Ferry Timetable centered cleanly inside the wide unobstructed center glass bay!
  const tt = makeToonMesh(
    new THREE.BoxGeometry(2.05, 1.48, 0.06),
    createToonMaterial({ map: createTimetableTexture(), wet: 0.05, cloudDisable: 0.9 }),
    { edges: 35, castShadow: false }
  );
  tt.position.set(0.0, 1.88, -D * 0.5 + 0.28);
  g.add(tt);

  // Small framed vintage coastal island poster on left waiting-room wall (-X) for balanced left bay!
  const pc = document.createElement('canvas');
  pc.width = 192; pc.height = 256;
  const pctx = pc.getContext('2d');
  pctx.fillStyle = '#e8f1ee'; pctx.fillRect(0, 0, 192, 256);
  const skyG = pctx.createLinearGradient(0, 0, 0, 165);
  skyG.addColorStop(0, '#86c5d4'); skyG.addColorStop(1, '#e6f3f2');
  pctx.fillStyle = skyG; pctx.fillRect(14, 14, 164, 150);
  pctx.fillStyle = '#3b959e'; pctx.fillRect(14, 128, 164, 72);
  pctx.fillStyle = '#538262';
  pctx.beginPath(); pctx.moveTo(14, 134); pctx.quadraticCurveTo(68, 88, 118, 134); pctx.closePath(); pctx.fill();
  pctx.fillStyle = '#d65242'; pctx.fillRect(126, 98, 12, 34);
  pctx.fillStyle = '#f6f6ee'; pctx.fillRect(126, 108, 12, 12);
  pctx.fillStyle = '#2d4e5a'; pctx.font = '700 22px "Source Han Serif CN", "Noto Serif SC", sans-serif';
  pctx.textAlign = 'center'; pctx.fillText('青島めぐり', 96, 228);
  const pTex = new THREE.CanvasTexture(pc);
  pTex.colorSpace = THREE.SRGBColorSpace;
  const pFrame = makeToonMesh(
    new THREE.BoxGeometry(0.04, 1.26, 0.96),
    createToonMaterial({ color: 0x45606b, cloudDisable: 0.9 }),
    { edges: 35, castShadow: false }
  );
  pFrame.position.set(-W * 0.5 + 0.255, 1.92, -0.35);
  g.add(pFrame);
  const poster = makeToonMesh(
    new THREE.BoxGeometry(0.05, 1.18, 0.88),
    createToonMaterial({ map: pTex, wet: 0.04, cloudDisable: 0.9 }),
    { edges: 35, castShadow: false }
  );
  poster.position.set(-W * 0.5 + 0.27, 1.92, -0.35);
  g.add(poster);

  // 4. Slightly Crooked Hanging Wall Clock centered inside right glass bay!
  const clockPivot = new THREE.Group();
  clockPivot.position.set(2.22, 2.52, -D * 0.5 + 0.29);
  clockPivot.rotation.z = 0.13; // Slightly crooked!
  const cRim = makeToonMesh(new THREE.CylinderGeometry(0.36, 0.36, 0.09, 20), frameMat, { castShadow: false });
  cRim.rotation.x = Math.PI / 2;
  clockPivot.add(cRim);
  const cFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.33, 20),
    createToonMaterial({ map: createClockTexture(), cloudDisable: 0.95 })
  );
  cFace.position.z = 0.052;
  clockPivot.add(cFace);
  const hourPivot = new THREE.Group();
  hourPivot.position.z = 0.062;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.01), new THREE.MeshBasicMaterial({ color: 0x263842 }));
  hourHand.position.y = 0.07;
  hourPivot.add(hourHand);
  const minPivot = new THREE.Group();
  minPivot.position.z = 0.068;
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.25, 0.01), new THREE.MeshBasicMaterial({ color: 0x263842 }));
  minHand.position.y = 0.11;
  minPivot.add(minHand);
  clockPivot.add(hourPivot, minPivot);
  g.add(clockPivot);

  // 5. Potted Pothos Plant with draping trailing vines in sunny corner (一盆绿萝)
  const pothos = new THREE.Group();
  pothos.position.set(2.85, 0.30, 1.85);
  const pot = makeToonMesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 10), createToonMaterial({ color: 0xc26e4a, cloudDisable: 0.8 }), { castShadow: false });
  pot.position.y = 0.21;
  pothos.add(pot);
  const potRim = makeToonMesh(new THREE.TorusGeometry(0.24, 0.03, 6, 12), createToonMaterial({ color: 0xad5d3b, cloudDisable: 0.8 }), { castShadow: false });
  potRim.rotation.x = Math.PI / 2;
  potRim.position.y = 0.41;
  pothos.add(potRim);
  const soil = makeToonMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 10), createToonMaterial({ color: 0x4b3b30 }), { castShadow: false });
  soil.position.y = 0.41;
  pothos.add(soil);
  const leafMat1 = createToonMaterial({ color: 0x529c4a, side: THREE.DoubleSide, cloudDisable: 0.8 });
  const leafMat2 = createToonMaterial({ color: 0x7cb85e, side: THREE.DoubleSide, cloudDisable: 0.8 });
  const vineGeo = new THREE.ShapeGeometry((() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(-0.09, 0.05, -0.07, 0.14);
    s.quadraticCurveTo(0, 0.21, 0, 0.22);
    s.quadraticCurveTo(0, 0.21, 0.07, 0.14);
    s.quadraticCurveTo(0.09, 0.05, 0, 0);
    return s;
  })());
  const stemMat = createToonMaterial({ color: 0x3f7b3a, cloudDisable: 0.8 });
  for (let v = 0; v < 5; v++) {
    const a = (v / 5) * Math.PI * 2 + 0.3;
    const len = 3 + (v % 2);
    const stemPts = [new THREE.Vector3(Math.cos(a) * 0.08, 0.41, Math.sin(a) * 0.08)];
    for (let k = 0; k < len; k++) {
      const rad = 0.14 + k * 0.075;
      const ly = 0.56 - k * 0.13 + (k === 0 ? 0.08 : 0);
      const px = Math.cos(a) * rad;
      const pz = Math.sin(a) * rad;
      stemPts.push(new THREE.Vector3(px, ly, pz));
      const leaf = makeToonMesh(vineGeo, k % 2 === 0 ? leafMat1 : leafMat2, { castShadow: false });
      leaf.position.set(px, ly, pz);
      leaf.rotation.set(0.85 + k * 0.25, -a + Math.PI * 0.5, (k - 1) * 0.2);
      pothos.add(leaf);
    }
    const vineCurve = new THREE.CatmullRomCurve3(stemPts);
    pothos.add(makeToonMesh(new THREE.TubeGeometry(vineCurve, 12, 0.011, 5, false), stemMat, { castShadow: false }));
  }
  g.add(pothos);

  // Subtle warm interior light & diagonal pale-gold sunbeam shaft across floor-to-ceiling glass!
  const wrBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.45, 4.4, 12, 1, true),
    createSunbeamMaterial(0.18)
  );
  wrBeam.position.set(0.95, 1.65, 0.35);
  wrBeam.rotation.z = 0.62;
  wrBeam.rotation.x = 0.24;
  wrBeam.renderOrder = 5;
  g.add(wrBeam);
  const wrLight = new THREE.PointLight(0xffecc0, 1.5, 10, 1.6);
  wrLight.position.set(0.4, 2.7, 0.2);
  g.add(wrLight);
  const wrBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
  wrBulb.position.set(0.2, H - 0.24, -0.2);
  g.add(wrBulb);

  return { group: g, clock: { hourPivot, minPivot } };
}

// Build retro Japanese Vending Machine with rusty rain canopy & glowing lightbox (自动贩卖机)
function buildVendingMachine() {
  const g = new THREE.Group();
  g.name = 'vendingMachine';
  // Seated flush against warehouse south (+Z) wall facing the harbor alley & camera!
  g.position.set(-11.1, WORLD.QUAY_Y, 1.08);

  const bodyMat = createToonMaterial({ color: 0xe6ece8, wet: 0.52, specStrength: 0.34 });
  const frontMat = createToonMaterial({
    map: createVendingFrontTexture(),
    emissive: 0xfff2cf,
    emissiveIntensity: 0.36,
    emissiveMap: createVendingFrontTexture(),
    wet: 0.55,
    specStrength: 0.35,
  });
  const body = makeToonMesh(
    new THREE.BoxGeometry(1.18, 1.92, 0.72),
    [bodyMat, bodyMat, bodyMat, bodyMat, frontMat, bodyMat],
    { edges: 35, edgeOpacity: 0.42 }
  );
  body.position.y = 0.96;
  g.add(body);

  // Rusted corrugated rain canopy overhead mounted flush onto machine top & rear wall
  const canopyMat = createToonMaterial({ color: 0x8f5642, wet: 0.55, specStrength: 0.24 });
  const canopy = makeToonMesh(new THREE.BoxGeometry(1.58, 0.08, 1.12), canopyMat, { edges: 35 });
  canopy.position.set(0, 2.08, 0.16);
  canopy.rotation.x = 0.14;
  g.add(canopy);
  for (const bx of [-0.52, 0.52]) {
    const brace = makeToonMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 6), canopyMat);
    brace.position.set(bx, 1.98, 0.12);
    brace.rotation.x = 0.78;
    g.add(brace);
  }

  // Soft warm glow from lightbox spilling onto wet concrete
  const light = new THREE.PointLight(0xffebb0, 0.95, 5.2, 1.8);
  light.position.set(0, 1.25, 0.85);
  g.add(light);

  // Adjacent dual-slot bottle/can recycling bin with beveled rim lid
  const bin = makeToonMesh(
    new THREE.BoxGeometry(0.48, 0.76, 0.44),
    createToonMaterial({ color: 0x4b87a0, wet: 0.5 }),
    { edges: 35 }
  );
  bin.position.set(0.92, 0.38, 0);
  g.add(bin);
  const binLid = makeToonMesh(
    new THREE.BoxGeometry(0.52, 0.09, 0.48),
    createToonMaterial({ color: 0x356b82, wet: 0.55 }),
    { edges: 35 }
  );
  binLid.position.set(0.92, 0.78, 0);
  g.add(binLid);
  for (const ox of [-0.11, 0.11]) {
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 10),
      new THREE.MeshBasicMaterial({ color: 0x1a2d36 })
    );
    hole.position.set(0.92 + ox, 0.58, 0.226);
    g.add(hole);
  }
  // Small electrical conduit pipe & meter box next to vending machine
  const meter = makeToonMesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.14),
    createToonMaterial({ color: 0x9faeb0, wet: 0.42 }),
    { edges: 35 }
  );
  meter.position.set(-0.98, 1.38, -0.34);
  g.add(meter);
  const conduit = makeToonMesh(
    new THREE.CylinderGeometry(0.022, 0.022, 2.2, 6),
    createToonMaterial({ color: 0x677980 }),
    { castShadow: false }
  );
  conduit.position.set(-0.98, 1.1, -0.36);
  g.add(conduit);

  return g;
}

export function createHarborBuildings() {
  const group = new THREE.Group();
  group.name = 'harborBuildings';

  const warehouse = buildWarehouse();
  const waitingRoom = buildWaitingRoom();
  const vending = buildVendingMachine();

  group.add(warehouse, waitingRoom.group, vending);

  return { group, clock: waitingRoom.clock };
}
