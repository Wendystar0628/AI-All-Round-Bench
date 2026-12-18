import * as THREE from 'three';
import { PALETTE, WORLD } from './config.js';
import { createToonMaterial, makeToonMesh, createAnimeGlassMaterial, addEdgeLines } from './toon.js';
import {
  createBoatHullTexture,
  createRadarTexture,
  createFishfinderTexture,
  createChartTexture,
  createCatchPhotoTexture,
  createRopeTexture,
} from './textures.js';
import { createSunbeamMaterial } from './waterAndSky.js';
import { createFishCrate } from './buildings.js';

// Lofted sleek Japanese coastal fishing boat hull (bow at -Z, stern at +Z, waterline at y=0)
function buildLoftedHull(length, beam, depth = 1.05, draft = 0.45) {
  const zStations = [-0.50, -0.42, -0.28, -0.08, 0.14, 0.34, 0.50]; // fractions of length
  const halfWidthFactor = [0.03, 0.32, 0.72, 0.96, 1.00, 0.94, 0.84];
  const sheerRise = [0.32, 0.22, 0.11, 0.03, 0.0, 0.01, 0.04];
  const keelDrop = [0.16, 0.02, 0.0, 0.0, 0.0, 0.02, 0.05];

  // Outer hull rings: 7 cross-section points from port gunwale -> port chine -> keel -> stbd chine -> stbd gunwale
  const rings = zStations.length;
  const cols = 7;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < rings; i++) {
    const z = zStations[i] * length;
    const hw = halfWidthFactor[i] * (beam * 0.5);
    const topY = depth - draft + sheerRise[i];
    const botY = -draft + keelDrop[i];
    const chineY = -draft * 0.35 + keelDrop[i] * 0.5;
    const vU = i / (rings - 1);

    const pts = [
      [-hw, topY],
      [-hw * 0.92, (topY + chineY) * 0.5],
      [-hw * 0.76, chineY],
      [0, botY],
      [hw * 0.76, chineY],
      [hw * 0.92, (topY + chineY) * 0.5],
      [hw, topY],
    ];
    for (let j = 0; j < cols; j++) {
      positions.push(pts[j][0], pts[j][1], z);
      const tV = 1.0 - Math.abs(j - 3) / 3; // 0 at gunwale, 1 at keel
      uvs.push(vU, 1.0 - tV);
    }
  }

  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Stern transom cap (at i = rings - 1)
  const sternBase = positions.length / 3;
  const lastZ = zStations[rings - 1] * length;
  const sHw = halfWidthFactor[rings - 1] * (beam * 0.5);
  const sTopY = depth - draft + sheerRise[rings - 1];
  const sBotY = -draft + keelDrop[rings - 1];
  const sChineY = -draft * 0.35 + keelDrop[rings - 1] * 0.5;
  [
    [-sHw, sTopY], [-sHw * 0.76, sChineY], [0, sBotY], [sHw * 0.76, sChineY], [sHw, sTopY],
  ].forEach(([px, py], k) => {
    positions.push(px, py, lastZ);
    uvs.push(0.92, k === 2 ? 0.12 : k === 1 || k === 3 ? 0.42 : 0.88);
  });
  indices.push(
    sternBase, sternBase + 2, sternBase + 1,
    sternBase, sternBase + 3, sternBase + 2,
    sternBase, sternBase + 4, sternBase + 3
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Deck flat shape sitting just inside gunwales
  const deckShape = new THREE.Shape();
  for (let i = 0; i < rings; i++) {
    const z = zStations[i] * length;
    const hw = halfWidthFactor[i] * (beam * 0.5) * 0.94;
    if (i === 0) deckShape.moveTo(-hw, -z);
    else deckShape.lineTo(-hw, -z);
  }
  for (let i = rings - 1; i >= 0; i--) {
    const z = zStations[i] * length;
    const hw = halfWidthFactor[i] * (beam * 0.5) * 0.94;
    deckShape.lineTo(hw, -z);
  }
  deckShape.closePath();
  const deckGeo = new THREE.ShapeGeometry(deckShape);
  deckGeo.rotateX(-Math.PI / 2);

  return { hullGeo: geo, deckGeo };
}

// Build rich visible wheelhouse / cockpit interior (every boat with a cabin has ALL required details!)
function buildCockpitCabin({ width, depth, height, trimHex, isSportFisher = false, radarTex, ffTex, chartTex, photoTex }) {
  const g = new THREE.Group();
  const whiteMat = createToonMaterial({ color: 0xf4f6f2, wet: 0.65, rim: 0.18, specStrength: 0.35 });
  const trimMat = createToonMaterial({ color: trimHex, wet: 0.58, specStrength: 0.32 });
  const intWallMat = createToonMaterial({ color: 0xe6e8df, wet: 0.08, cloudDisable: 0.78 });
  const ceilMat = createToonMaterial({
    color: 0xdce4e2,
    wet: 0.06,
    caustics: 0.85,      // Swaying water caustic reflections on cabin ceiling!
    causticsY: 1.0,
    cloudDisable: 0.4,
  });
  const glassMat = createAnimeGlassMaterial({ tint: 0xdaf4f8, opacity: 0.22, doubleSide: true });
  const steelMat = createToonMaterial({ color: 0x526770, wet: 0.5, specStrength: 0.35 });
  const frameMat = createToonMaterial({ color: 0x2b3e48, wet: 0.55 });

  // Lower solid cabin walls (up to window sill y = 0.78)
  const sillY = 0.78;
  const frontWall = makeToonMesh(new THREE.BoxGeometry(width, sillY, 0.08), whiteMat, { edges: 35 });
  frontWall.position.set(0, sillY * 0.5, -depth * 0.5 + 0.04);
  g.add(frontWall);
  const sideL = makeToonMesh(new THREE.BoxGeometry(0.08, sillY, depth), whiteMat, { edges: 35 });
  sideL.position.set(-width * 0.5 + 0.04, sillY * 0.5, 0);
  g.add(sideL);
  const sideR = makeToonMesh(new THREE.BoxGeometry(0.08, sillY, depth), whiteMat, { edges: 35 });
  sideR.position.set(width * 0.5 - 0.04, sillY * 0.5, 0);
  g.add(sideR);
  // Aft wall partial (leaves wide open sliding door on starboard side!)
  const backL = makeToonMesh(new THREE.BoxGeometry(width * 0.46, height, 0.08), [whiteMat, whiteMat, whiteMat, whiteMat, whiteMat, intWallMat], { edges: 35 });
  backL.position.set(-width * 0.27, height * 0.5, depth * 0.5 - 0.04);
  g.add(backL);
  // Sliding door propped HALF-OPEN on starboard (+x)!
  const slidingDoor = makeToonMesh(new THREE.BoxGeometry(width * 0.44, height * 0.9, 0.05), trimMat, { edges: 35 });
  slidingDoor.position.set(width * 0.32, height * 0.46, depth * 0.5 + 0.03);
  g.add(slidingDoor);

  // Corner window pillars (slim so interior reads crystal-clear from EVERY angle!)
  const winH = height - sillY - 0.14;
  for (const [px, pz] of [
    [-width * 0.5 + 0.05, -depth * 0.5 + 0.05],
    [width * 0.5 - 0.05, -depth * 0.5 + 0.05],
    [-width * 0.5 + 0.05, depth * 0.5 - 0.05],
    [width * 0.5 - 0.05, depth * 0.5 - 0.05],
    [-width * 0.5 + 0.05, 0],
    [width * 0.5 - 0.05, 0],
  ]) {
    const p = makeToonMesh(new THREE.BoxGeometry(0.075, winH + 0.12, 0.075), frameMat, { castShadow: false });
    p.position.set(px, sillY + (winH + 0.12) * 0.5, pz);
    g.add(p);
  }

  // Clear wraparound glass panes
  const fGlass = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.12, winH), glassMat);
  fGlass.position.set(0, sillY + winH * 0.5, -depth * 0.5 + 0.04);
  g.add(fGlass);
  const sGlassL = new THREE.Mesh(new THREE.PlaneGeometry(depth - 0.12, winH), glassMat);
  sGlassL.rotation.y = Math.PI / 2;
  sGlassL.position.set(-width * 0.5 + 0.04, sillY + winH * 0.5, 0);
  g.add(sGlassL);
  const sGlassR = new THREE.Mesh(new THREE.PlaneGeometry(depth - 0.12, winH), glassMat);
  sGlassR.rotation.y = Math.PI / 2;
  sGlassR.position.set(width * 0.5 - 0.04, sillY + winH * 0.5, 0);
  g.add(sGlassR);

  // Cabin roof cap + overhang + caustic-catching interior ceiling!
  const roof = makeToonMesh(new THREE.BoxGeometry(width + 0.24, 0.13, depth + 0.42), whiteMat, { edges: 35, outline: 0.015 });
  roof.position.set(0, height + 0.04, -0.04);
  g.add(roof);
  const roofTrim = makeToonMesh(new THREE.BoxGeometry(width + 0.27, 0.06, depth + 0.45), trimMat, { castShadow: false });
  roofTrim.position.set(0, height + 0.04, -0.04);
  g.add(roofTrim);
  // Glistening raindrop beads along cabin roof overhang eaves
  const eaveBeadMat = new THREE.MeshBasicMaterial({ color: 0xfff8d2 });
  const eaveBeadGeo = new THREE.SphereGeometry(0.017, 5, 5);
  for (const s of [-1, 1]) {
    for (let bi = -2; bi <= 2; bi++) {
      const eb = new THREE.Mesh(eaveBeadGeo, eaveBeadMat);
      eb.position.set(s * (width * 0.5 + 0.13), height - 0.015, -0.04 + bi * (depth * 0.26));
      g.add(eb);
    }
  }
  const ceil = makeToonMesh(new THREE.PlaneGeometry(width - 0.08, depth - 0.08), ceilMat, { castShadow: false });
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = height - 0.03;
  g.add(ceil);

  // --- MANDATORY COCKPIT INTERIOR DETAILS (Section 5.2) ---
  // Dashboard console along bow side
  const consoleBox = makeToonMesh(
    new THREE.BoxGeometry(width - 0.22, 0.34, 0.46),
    createToonMaterial({ color: 0x3b4d56, cloudDisable: 0.85 }),
    { castShadow: false }
  );
  consoleBox.position.set(0, sillY - 0.12, -depth * 0.5 + 0.30);
  g.add(consoleBox);

  // 1. Helm wheel (船舵)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(-width * 0.20, sillY + 0.12, -depth * 0.5 + 0.52);
  wheelPivot.rotation.x = -0.35;
  const wRim = makeToonMesh(new THREE.TorusGeometry(0.16, 0.022, 6, 14), createToonMaterial({ color: 0x8d5b3e, cloudDisable: 0.9 }), { castShadow: false });
  wheelPivot.add(wRim);
  for (let s = 0; s < 5; s++) {
    const sp = makeToonMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 5), steelMat, { castShadow: false });
    sp.rotation.z = (s / 5) * Math.PI * 2;
    wheelPivot.add(sp);
  }
  const wHub = makeToonMesh(new THREE.CylinderGeometry(0.038, 0.038, 0.06, 8), createToonMaterial({ color: PALETTE.brassGold }), { castShadow: false });
  wHub.rotation.x = Math.PI / 2;
  wheelPivot.add(wHub);
  g.add(wheelPivot);

  // Throttle lever
  const lever = makeToonMesh(new THREE.BoxGeometry(0.028, 0.16, 0.028), steelMat, { castShadow: false });
  lever.position.set(-width * 0.02, sillY + 0.11, -depth * 0.5 + 0.45);
  lever.rotation.x = 0.28;
  g.add(lever);
  const knob = makeToonMesh(new THREE.SphereGeometry(0.032, 6, 6), createToonMaterial({ color: 0xd9503b }), { castShadow: false });
  knob.position.set(-width * 0.02, sillY + 0.19, -depth * 0.5 + 0.47);
  g.add(knob);

  // 2. Glowing Radar screen & Fishfinder (发微光的雷达屏和鱼探仪)
  const radarFrame = makeToonMesh(new THREE.BoxGeometry(0.28, 0.24, 0.14), frameMat, { castShadow: false });
  radarFrame.position.set(width * 0.08, sillY + 0.15, -depth * 0.5 + 0.32);
  radarFrame.rotation.y = -0.25;
  g.add(radarFrame);
  const radarScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.23, 0.19),
    new THREE.MeshBasicMaterial({ map: radarTex })
  );
  radarScreen.position.set(width * 0.065, sillY + 0.15, -depth * 0.5 + 0.395);
  radarScreen.rotation.y = -0.25;
  g.add(radarScreen);

  const ffFrame = makeToonMesh(new THREE.BoxGeometry(0.24, 0.18, 0.12), frameMat, { castShadow: false });
  ffFrame.position.set(width * 0.33, sillY + 0.12, -depth * 0.5 + 0.34);
  ffFrame.rotation.y = -0.4;
  g.add(ffFrame);
  const ffScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.20, 0.14),
    new THREE.MeshBasicMaterial({ map: ffTex })
  );
  ffScreen.position.set(width * 0.31, sillY + 0.12, -depth * 0.5 + 0.405);
  ffScreen.rotation.y = -0.4;
  g.add(ffScreen);

  // 3. Nautical Chart & Tide Table clipped on wooden board (angled clearly toward window!)
  const clipBoard = new THREE.Group();
  clipBoard.position.set(width * 0.18, sillY + 0.11, -depth * 0.5 + 0.52);
  clipBoard.rotation.set(-0.98, 0.14, -0.08);
  const board = makeToonMesh(new THREE.BoxGeometry(0.32, 0.24, 0.018), createToonMaterial({ color: 0x8f6642, cloudDisable: 0.9 }), { castShadow: false });
  clipBoard.add(board);
  const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.20), new THREE.MeshBasicMaterial({ map: chartTex }));
  chart.position.z = 0.011;
  clipBoard.add(chart);
  const clip = makeToonMesh(new THREE.BoxGeometry(0.09, 0.03, 0.025), steelMat, { castShadow: false });
  clip.position.set(0, 0.105, 0.015);
  clipBoard.add(clip);
  g.add(clipBoard);

  // 4. Thermos & White Enamel Cup (保温壶与搪瓷杯)
  const thermos = makeToonMesh(
    new THREE.CylinderGeometry(0.05, 0.055, 0.22, 10),
    createToonMaterial({ color: 0x458b94, wet: 0.4, cloudDisable: 0.9 }),
    { castShadow: false }
  );
  thermos.position.set(-width * 0.38, sillY + 0.16, -depth * 0.5 + 0.38);
  g.add(thermos);
  const thCap = makeToonMesh(new THREE.CylinderGeometry(0.048, 0.052, 0.05, 10), createToonMaterial({ color: 0xc2cad0 }), { castShadow: false });
  thCap.position.set(-width * 0.38, sillY + 0.29, -depth * 0.5 + 0.38);
  g.add(thCap);
  const cup = makeToonMesh(
    new THREE.CylinderGeometry(0.038, 0.034, 0.07, 8),
    createToonMaterial({ color: 0xf6f6f0, cloudDisable: 0.9 }),
    { castShadow: false }
  );
  cup.position.set(-width * 0.30, sillY + 0.08, -depth * 0.5 + 0.44);
  g.add(cup);

  // 5. Yellow Raincoat hanging on hook (挂在钩上的黄色雨衣)
  const coatGroup = new THREE.Group();
  coatGroup.position.set(-width * 0.38, height - 0.52, depth * 0.5 - 0.15);
  const coatMat = createToonMaterial({ color: PALETTE.raincoatYellow, wet: 0.55, cloudDisable: 0.8 });
  const coatBody = makeToonMesh(new THREE.CylinderGeometry(0.09, 0.16, 0.58, 8), coatMat, { castShadow: false, outline: 0.01 });
  coatBody.scale.set(1.25, 1.0, 0.55);
  coatGroup.add(coatBody);
  const hood = makeToonMesh(new THREE.SphereGeometry(0.085, 8, 6), coatMat, { castShadow: false });
  hood.position.set(0, 0.32, 0.02);
  coatGroup.add(hood);
  const sleeveL = makeToonMesh(new THREE.CylinderGeometry(0.035, 0.042, 0.28, 6), coatMat, { castShadow: false });
  sleeveL.position.set(-0.14, 0.08, 0.02);
  sleeveL.rotation.z = 0.25;
  coatGroup.add(sleeveL);
  const sleeveR = makeToonMesh(new THREE.CylinderGeometry(0.035, 0.042, 0.28, 6), coatMat, { castShadow: false });
  sleeveR.position.set(0.14, 0.08, 0.02);
  sleeveR.rotation.z = -0.25;
  coatGroup.add(sleeveR);
  g.add(coatGroup);

  // 6. Omamori lucky charm & catch photo taped beside window (护身符与渔获照片)
  const charm = new THREE.Group();
  charm.position.set(-width * 0.41, height - 0.32, -depth * 0.5 + 0.16);
  const charmCord = makeToonMesh(new THREE.CylinderGeometry(0.005, 0.005, 0.12, 4), createToonMaterial({ color: 0xe64a38 }), { castShadow: false });
  charm.add(charmCord);
  const charmBag = makeToonMesh(new THREE.BoxGeometry(0.06, 0.11, 0.02), createToonMaterial({ color: 0xd94538, emissive: 0x3b0f0a, cloudDisable: 0.9 }), { castShadow: false });
  charmBag.position.y = -0.09;
  charm.add(charmBag);
  const charmStripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.075, 0.024), new THREE.MeshBasicMaterial({ color: 0xf4cb58 }));
  charmStripe.position.y = -0.09;
  charm.add(charmStripe);
  g.add(charm);

  const photo = new THREE.Mesh(
    new THREE.PlaneGeometry(0.20, 0.16),
    new THREE.MeshBasicMaterial({ map: photoTex, side: THREE.DoubleSide })
  );
  photo.position.set(width * 0.46, sillY + 0.42, -depth * 0.22);
  photo.rotation.y = -Math.PI / 2;
  photo.rotation.x = 0.08;
  g.add(photo);

  // Small captain seat
  const seat = makeToonMesh(new THREE.BoxGeometry(0.36, 0.07, 0.34), createToonMaterial({ color: 0x2f434f }), { castShadow: false });
  seat.position.set(-width * 0.18, 0.46, 0.18);
  g.add(seat);
  const seatPost = makeToonMesh(new THREE.CylinderGeometry(0.04, 0.05, 0.45, 6), steelMat, { castShadow: false });
  seatPost.position.set(-width * 0.18, 0.23, 0.18);
  g.add(seatPost);

  // Soft interior radar/ambient fill glow + tiny warm cabin dome lamp
  const domeLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xfff3c8 })
  );
  domeLamp.position.set(0, height - 0.06, 0);
  g.add(domeLamp);
  const cabinGlow = new THREE.PointLight(0xe4fff0, 0.85, 4.2, 1.7);
  cabinGlow.position.set(0.1, sillY + 0.35, -0.1);
  g.add(cabinGlow);

  // Delicate pale-gold sunbeam slicing through cabin glass
  const cBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.52, 1.65, 10, 1, true),
    createSunbeamMaterial(0.16)
  );
  cBeam.position.set(0.15, sillY + 0.22, -0.05);
  cBeam.rotation.z = -0.68;
  cBeam.rotation.x = 0.22;
  cBeam.renderOrder = 5;
  g.add(cBeam);

  // --- ROOFTOP HARDWARE: mast, radar dome, antennas, navigation lights ---
  const mast = makeToonMesh(new THREE.CylinderGeometry(0.032, 0.048, isSportFisher ? 1.85 : 1.55, 6), whiteMat);
  mast.position.set(0, height + (isSportFisher ? 0.96 : 0.82), -0.08);
  mast.rotation.x = -0.12;
  g.add(mast);
  const cross = makeToonMesh(new THREE.BoxGeometry(0.95, 0.04, 0.04), whiteMat, { castShadow: false });
  cross.position.set(0, height + (isSportFisher ? 1.38 : 1.15), -0.15);
  g.add(cross);
  // Rounded marine radar dome (雷达罩) with mounting base & subtle blue stripe
  const radomeBase = makeToonMesh(new THREE.CylinderGeometry(0.14, 0.18, 0.12, 10), steelMat, { castShadow: false });
  radomeBase.position.set(0, height + 0.56, -0.18);
  g.add(radomeBase);
  const radome = makeToonMesh(
    new THREE.SphereGeometry(0.30, 14, 10),
    whiteMat,
    { outline: 0.012 }
  );
  radome.scale.set(1.0, 0.42, 1.0);
  radome.position.set(0, height + 0.68, -0.18);
  g.add(radome);
  const rBand = makeToonMesh(
    new THREE.TorusGeometry(0.295, 0.016, 6, 18),
    trimMat,
    { castShadow: false }
  );
  rBand.rotation.x = Math.PI / 2;
  rBand.position.set(0, height + 0.675, -0.18);
  g.add(rBand);
  // Warm tiny deck working lamp hanging under mast cross-tree
  const workLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8 })
  );
  workLamp.position.set(0, height + (isSportFisher ? 1.30 : 1.08), -0.08);
  g.add(workLamp);
  // Navigation lights (port red, starboard green) mounted on dark steel stalks (no floating spheres!)
  const portStalk = makeToonMesh(new THREE.CylinderGeometry(0.020, 0.026, 0.16, 6), steelMat, { castShadow: false });
  portStalk.position.set(-width * 0.48, height + 0.09, -depth * 0.35);
  const stbdStalk = makeToonMesh(new THREE.CylinderGeometry(0.020, 0.026, 0.16, 6), steelMat, { castShadow: false });
  stbdStalk.position.set(width * 0.48, height + 0.09, -depth * 0.35);
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe64838 }));
  portLight.position.set(-width * 0.48, height + 0.18, -depth * 0.35);
  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3ec478 }));
  stbdLight.position.set(width * 0.48, height + 0.18, -depth * 0.35);
  g.add(portStalk, stbdStalk, portLight, stbdLight);
  // Tall VHF whip antennas
  for (const ax of [-width * 0.36, width * 0.36]) {
    const whip = makeToonMesh(new THREE.CylinderGeometry(0.008, 0.014, 1.9, 4), steelMat, { castShadow: false });
    whip.position.set(ax, height + 1.0, 0.15);
    whip.rotation.x = -0.18;
    g.add(whip);
  }
  // Aft roof railing (for gulls to perch on!)
  const railGeo = new THREE.CylinderGeometry(0.018, 0.018, width * 0.88, 5);
  railGeo.rotateZ(Math.PI / 2);
  const rearRail = makeToonMesh(railGeo, steelMat, { castShadow: false });
  rearRail.position.set(0, height + 0.38, depth * 0.5 + 0.12);
  g.add(rearRail);
  for (const rx of [-width * 0.42, width * 0.42]) {
    const rp = makeToonMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 5), steelMat, { castShadow: false });
    rp.position.set(rx, height + 0.22, depth * 0.5 + 0.12);
    g.add(rp);
  }

  return g;
}

// Assemble a full fishing boat / sport-fishing boat
function createBoat({
  nameText,
  length = 6.6,
  beam = 2.35,
  trimHex = PALETTE.boatTrimBlue,
  trimCss = '#2e6f93',
  isSportFisher = false,
  hasCanopy = false,
  fenderSide = -1, // -1 port, +1 starboard
  sharedTex,
}) {
  const root = new THREE.Group();
  root.name = `boat_${nameText}`;

  const { hullGeo, deckGeo } = buildLoftedHull(length, beam, 1.08, 0.44);
  const hullMat = createToonMaterial({
    map: createBoatHullTexture(trimCss, nameText),
    wet: 0.72,
    rim: 0.22,
    specSize: 0.89,
    specStrength: 0.34,
    caustics: 0.28,
    side: THREE.DoubleSide,
  });
  const hull = makeToonMesh(hullGeo, hullMat, { outline: 0.02, outlineColor: PALETTE.outlineInk });
  root.add(hull);

  // Crisp forward-reading hull nameplate decals on BOTH port (-X) and starboard (+X) bows!
  const npC = document.createElement('canvas');
  npC.width = 256; npC.height = 64;
  const nctx = npC.getContext('2d');
  nctx.clearRect(0, 0, 256, 64);
  nctx.fillStyle = '#1b3444';
  nctx.font = '700 36px "Yu Gothic", "Noto Sans SC", "Source Han Sans CN", sans-serif';
  nctx.textAlign = 'center';
  nctx.textBaseline = 'middle';
  nctx.fillText(nameText, 128, 34);
  const npTex = new THREE.CanvasTexture(npC);
  npTex.colorSpace = THREE.SRGBColorSpace;
  const npMat = new THREE.MeshBasicMaterial({ map: npTex, transparent: true, depthWrite: false, side: THREE.FrontSide });
  for (const side of [-1, 1]) {
    const np = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.28), npMat);
    const zBow = -length * 0.22;
    const xBow = side * (beam * 0.415);
    np.position.set(xBow, 0.36, zBow);
    // Outward bow-normal: starboard (+x, -z) -> +PI/2 + 0.26; port (-x, -z) -> -PI/2 - 0.26
    np.rotation.y = side > 0 ? Math.PI / 2 + 0.26 : -Math.PI / 2 - 0.26;
    root.add(np);
  }

  const deckMat = createToonMaterial({ color: PALETTE.boatDeck, wet: 0.62, specStrength: 0.22 });
  const deck = makeToonMesh(deckGeo, deckMat, { castShadow: false });
  deck.position.y = 0.26;
  root.add(deck);

  // Curved rubber gunwale rub-rails following exact lofted hull station sheer curve (zero floating bars!)
  const rubMat = createToonMaterial({ color: 0x2d3f48, wet: 0.58 });
  const zStations = [-0.50, -0.42, -0.28, -0.08, 0.14, 0.34, 0.50];
  const halfWidthFactor = [0.03, 0.32, 0.72, 0.96, 1.00, 0.94, 0.84];
  const sheerRise = [0.32, 0.22, 0.11, 0.03, 0.0, 0.01, 0.04];
  for (const side of [-1, 1]) {
    const pts = zStations.map((zf, i) =>
      new THREE.Vector3(side * halfWidthFactor[i] * (beam * 0.5), 1.08 - 0.44 + sheerRise[i], zf * length)
    );
    const railCurve = new THREE.CatmullRomCurve3(pts);
    const rail = makeToonMesh(new THREE.TubeGeometry(railCurve, 22, 0.052, 6, false), rubMat, { castShadow: false });
    root.add(rail);
    // Tiny glistening raindrop beads gathered along the wet curved gunwale!
    const gBeadMat = new THREE.MeshBasicMaterial({ color: 0xfff8d2 });
    const gBeadGeo = new THREE.SphereGeometry(0.016, 5, 5);
    for (let bi = 1; bi <= 5; bi++) {
      const bp = railCurve.getPoint(bi / 6);
      const gb = new THREE.Mesh(gBeadGeo, gBeadMat);
      gb.position.set(bp.x, bp.y + 0.056, bp.z);
      root.add(gb);
    }
  }
  // Bow pulpit stainless rail
  const bowPost = makeToonMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.55, 6), createToonMaterial({ color: 0xd0dadc, wet: 0.7 }));
  bowPost.position.set(0, 1.05, -length * 0.44);
  root.add(bowPost);

  // Wheelhouse Cabin with rich interior
  const cabW = isSportFisher ? beam * 0.72 : beam * 0.64;
  const cabD = isSportFisher ? length * 0.34 : length * 0.28;
  const cabH = isSportFisher ? 1.72 : 1.56;
  const cabin = buildCockpitCabin({
    width: cabW,
    depth: cabD,
    height: cabH,
    trimHex,
    isSportFisher,
    radarTex: sharedTex.radarTex,
    ffTex: sharedTex.ffTex,
    chartTex: sharedTex.chartTex,
    photoTex: sharedTex.photoTex,
  });
  cabin.position.set(0, 0.26, isSportFisher ? -length * 0.08 : 0.1);
  root.add(cabin);

  // Aft Sun Canopy Iron Frame (遮阳铁架)
  if (hasCanopy) {
    const frameMat = createToonMaterial({ color: 0x8ea0a6, wet: 0.55 });
    const canopyMat = createToonMaterial({ color: 0x5c8c9e, wet: 0.45, side: THREE.DoubleSide });
    const cz0 = cabin.position.z + cabD * 0.5 + 0.06;
    const cz1 = length * 0.44;
    const cw = cabW * 0.96;
    const cy = 0.26 + cabH - 0.1;
    const tarp = makeToonMesh(new THREE.BoxGeometry(cw, 0.06, cz1 - cz0), canopyMat, { edges: 35 });
    tarp.position.set(0, cy, (cz0 + cz1) * 0.5);
    root.add(tarp);
    for (const sx of [-cw * 0.48, cw * 0.48]) {
      const pole = makeToonMesh(new THREE.CylinderGeometry(0.024, 0.024, cy - 0.32, 6), frameMat, { castShadow: false });
      pole.position.set(sx, (cy + 0.32) * 0.5, cz1 - 0.12);
      root.add(pole);
    }
    if (isSportFisher) {
      // Fishing rods seated cleanly in aft transom holders angling outward behind canopy (zero tarp piercing!)
      const rodMat = createToonMaterial({ color: 0x2c3e4c });
      const holderMat = createToonMaterial({ color: 0x7a8f96, wet: 0.5 });
      for (const rx of [-0.66, 0.66]) {
        const holder = makeToonMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 6), holderMat, { castShadow: false });
        holder.position.set(rx, 0.72, length * 0.475);
        holder.rotation.x = 0.72;
        root.add(holder);
        const rod = makeToonMesh(new THREE.CylinderGeometry(0.008, 0.018, 2.35, 5), rodMat, { castShadow: false });
        rod.position.set(rx + (rx < 0 ? -0.18 : 0.18), 1.56, length * 0.475 + 0.76);
        rod.rotation.x = 0.74;
        rod.rotation.z = rx < 0 ? 0.16 : -0.16;
        root.add(rod);
      }
    }
  }

  // Orange-white Lifebuoy (橙白救生圈) hung on lower solid starboard flank (keeps cockpit glass 100% clear!)
  const buoyGroup = new THREE.Group();
  buoyGroup.position.set(cabW * 0.5 + 0.08, 0.72, cabin.position.z + cabD * 0.24);
  buoyGroup.rotation.y = Math.PI / 2;
  const ringW = makeToonMesh(new THREE.TorusGeometry(0.24, 0.068, 8, 16), createToonMaterial({ color: 0xf7f8f4, wet: 0.65 }), { castShadow: false, outline: 0.012 });
  buoyGroup.add(ringW);
  const orangeMat = createToonMaterial({ color: PALETTE.lifebuoyOrange, wet: 0.65 });
  for (let b = 0; b < 4; b++) {
    const seg = makeToonMesh(new THREE.TorusGeometry(0.24, 0.072, 8, 6, Math.PI * 0.24), orangeMat, { castShadow: false });
    seg.rotation.z = b * (Math.PI / 2) + 0.2;
    buoyGroup.add(seg);
  }
  root.add(buoyGroup);

  // Old black tire fenders (旧轮胎护舷) hung with rope lanyards along quay-facing hull side
  const tireMat = createToonMaterial({ color: 0x29343b, wet: 0.65 });
  const lanyardMat = createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.62 });
  const fenders = [];
  for (const fz of [length * 0.02, length * 0.28]) {
    const fx = fenderSide * (beam * 0.5 + 0.05);
    const tire = makeToonMesh(new THREE.TorusGeometry(0.22, 0.082, 7, 14), tireMat, { castShadow: false, outline: 0.012 });
    tire.rotation.y = Math.PI / 2;
    tire.position.set(fx, 0.28, fz);
    root.add(tire);
    const lanyard = makeToonMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 5), lanyardMat, { castShadow: false });
    lanyard.position.set(fx * 0.96, 0.52, fz);
    lanyard.rotation.z = fenderSide * 0.18;
    root.add(lanyard);
    fenders.push(tire);
  }

  // Deck clutter (fish crate, coiled orange rope, deck hatch)
  const crate = createFishCrate(nameText.length % 2 === 0);
  crate.position.set(-0.22, 0.28, length * 0.28);
  crate.scale.setScalar(0.82);
  crate.rotation.y = 0.22;
  root.add(crate);

  const ropeCoil = makeToonMesh(
    new THREE.TorusGeometry(0.18, 0.055, 6, 12),
    createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.55 }),
    { castShadow: false }
  );
  ropeCoil.rotation.x = Math.PI / 2;
  ropeCoil.position.set(0.32, 0.34, -length * 0.30);
  root.add(ropeCoil);

  // Boat roof perch anchor point (for seagulls)
  const roofPerch = new THREE.Vector3(0, 0.26 + cabH + 0.40, cabin.position.z + cabD * 0.5 + 0.12);

  return { root, fenders, roofPerch };
}

// Helper to create sagging catenary rope tube between two world points (clears curb lip cleanly + wet dip!)
export function createMooringRopeMesh(pA, pB, sag = 0.45, ropeTex = null) {
  const buildCurve = (a, b, s) => {
    const p1 = a.clone().lerp(b, 0.35);
    const p2 = a.clone().lerp(b, 0.78);
    p1.y -= s * 0.85;
    p2.y = Math.max(b.y - 0.04, p2.y - s * 0.12); // Arch cleanly above hazard curb lip!
    return new THREE.CatmullRomCurve3([a, p1, p2, b]);
  };
  const curve = buildCurve(pA, pB, sag);
  const geo = new THREE.TubeGeometry(curve, 16, 0.036, 6, false);
  // Vertex colors darken rope toward water level (dipping in water gets darker!)
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const dryC = new THREE.Color(PALETTE.ropeOrange);
  const wetC = new THREE.Color(PALETTE.ropeWet);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wy = pos.getY(i);
    const wetT = Math.max(0, Math.min(1, (0.72 - wy) / 0.65));
    tmp.copy(dryC).lerp(wetC, wetT);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = createToonMaterial({
    map: ropeTex,
    color: 0xffffff,
    vertexColors: true,
    wet: 0.72,
    shadowStrength: 0.35,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return { mesh, update: (a, b, s = sag) => {
    const c = buildCurve(a, b, s);
    const gNew = new THREE.TubeGeometry(c, 16, 0.036, 6, false);
    const gp = gNew.attributes.position;
    const gc = new Float32Array(gp.count * 3);
    for (let i = 0; i < gp.count; i++) {
      const wt = Math.max(0, Math.min(1, (0.72 - gp.getY(i)) / 0.65));
      tmp.copy(dryC).lerp(wetC, wt);
      gc[i * 3] = tmp.r; gc[i * 3 + 1] = tmp.g; gc[i * 3 + 2] = tmp.b;
    }
    gNew.setAttribute('color', new THREE.BufferAttribute(gc, 3));
    mesh.geometry.dispose();
    mesh.geometry = gNew;
  }};
}

// Build all 4 moored harbor boats, timber mooring pilings for Boat 4, dynamic ropes, and Boat 4 excursion route
export function createHarborBoats() {
  const group = new THREE.Group();
  group.name = 'harborBoats';

  const sharedTex = {
    radarTex: createRadarTexture(),
    ffTex: createFishfinderTexture(),
    chartTex: createChartTexture(),
    photoTex: createCatchPhotoTexture(),
    ropeTex: createRopeTexture(),
  };

  // Boat 1: Small white coastal fishing boat moored against West Quay
  const b1 = createBoat({
    nameText: '第三海幸丸',
    length: 6.1,
    beam: 2.2,
    trimHex: PALETTE.boatTrimTeal,
    trimCss: '#3a8c8b',
    hasCanopy: false,
    fenderSide: -1,
    sharedTex,
  });
  b1.root.position.set(-1.75, 0, 2.2);
  b1.root.rotation.y = 0;
  group.add(b1.root);

  // Boat 2: Tall sport-fishing boat with large cockpit & awning frame
  const b2 = createBoat({
    nameText: 'あおい丸',
    length: 7.2,
    beam: 2.45,
    trimHex: PALETTE.boatTrimBlue,
    trimCss: '#2e6f93',
    isSportFisher: true,
    hasCanopy: true,
    fenderSide: -1,
    sharedTex,
  });
  b2.root.position.set(-1.65, 0, -6.4);
  b2.root.rotation.y = 0;
  group.add(b2.root);

  // Boat 3: White fishing boat moored along inner breakwater face (bow +X)
  const b3 = createBoat({
    nameText: '白凪丸',
    length: 6.5,
    beam: 2.3,
    trimHex: 0xc25440,
    trimCss: '#c25440',
    hasCanopy: true,
    fenderSide: -1,
    sharedTex,
  });
  b3.root.position.set(2.4, 0, -9.8);
  b3.root.rotation.y = -Math.PI / 2;
  group.add(b3.root);

  // Boat 4 (ANIMATED UNDOCKING): Outermost white fishing boat moored to timber pilings!
  const b4 = createBoat({
    nameText: '潮風丸',
    length: 6.6,
    beam: 2.32,
    trimHex: 0x2e6f93,
    trimCss: '#2e6f93',
    hasCanopy: false,
    fenderSide: -1,
    sharedTex,
  });
  const b4Berth = new THREE.Vector3(5.6, 0, 2.4);
  b4.root.position.copy(b4Berth);
  b4.root.rotation.y = 0;
  group.add(b4.root);

  // Two stout weathered timber mooring pilings for Boat 4 berth (at x=3.6, z=0.6 & z=4.6)
  const pilingMat = createToonMaterial({ color: 0x6f5946, wet: 0.42, caustics: 0.35 });
  const ropeBandMat = createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.6 });
  const pilings = [];
  for (const [px, pz] of [[3.55, 0.55], [3.55, 4.65]]) {
    const pile = makeToonMesh(new THREE.CylinderGeometry(0.18, 0.21, 5.2, 10), pilingMat, { outline: 0.018 });
    pile.position.set(px, -0.7, pz);
    group.add(pile);
    const wrap = makeToonMesh(new THREE.TorusGeometry(0.20, 0.04, 6, 12), ropeBandMat, { castShadow: false });
    wrap.rotation.x = Math.PI / 2;
    wrap.position.set(px, 1.32, pz);
    group.add(wrap);
    pilings.push(new THREE.Vector3(px, 1.32, pz));
  }

  // Mooring ropes connecting boats to bollards/pilings
  const ropes = [
    // Boat 1 to West Quay bollards
    { boat: b1.root, localBow: new THREE.Vector3(-0.7, 0.72, -2.5), shore: new THREE.Vector3(-4.85, 1.62, -0.6), sag: 0.56 },
    { boat: b1.root, localBow: new THREE.Vector3(-0.85, 0.72, 2.4), shore: new THREE.Vector3(-4.85, 1.62, 5.0), sag: 0.54 },
    // Boat 2 to West Quay bollards
    { boat: b2.root, localBow: new THREE.Vector3(-0.78, 0.75, -2.9), shore: new THREE.Vector3(-4.85, 1.62, -9.8), sag: 0.58 },
    { boat: b2.root, localBow: new THREE.Vector3(-0.85, 0.75, 2.9), shore: new THREE.Vector3(-4.85, 1.62, -3.5), sag: 0.60 },
    // Boat 3 to breakwater bollards (shifted clear of rounded lighthouse bastionCap!)
    { boat: b3.root, localBow: new THREE.Vector3(-0.75, 0.72, -2.6), shore: new THREE.Vector3(3.15, 1.82, -12.6), sag: 0.54 },
    { boat: b3.root, localBow: new THREE.Vector3(-0.75, 0.72, 2.6), shore: new THREE.Vector3(-0.4, 1.82, -12.6), sag: 0.56 },
  ].map((rd) => {
    const startW = rd.localBow.clone().applyMatrix4(rd.boat.matrixWorld);
    const r = createMooringRopeMesh(startW, rd.shore, rd.sag, sharedTex.ropeTex);
    group.add(r.mesh);
    return { ...rd, rope: r };
  });

  // Boat 4 removable mooring lines (hidden cleanly when Boat 4 casts off!)
  const b4Ropes = [
    { local: new THREE.Vector3(-0.8, 0.75, -2.2), shore: pilings[0] },
    { local: new THREE.Vector3(-0.8, 0.75, 2.2), shore: pilings[1] },
  ].map((rd) => {
    const r = createMooringRopeMesh(rd.local.clone().add(b4Berth), rd.shore, 0.25, sharedTex.ropeTex);
    group.add(r.mesh);
    return { ...rd, rope: r };
  });

  // Smooth closed forward-only loop strictly inside 44x44 diorama clearing all boats/pilings/slipway/tetrapods!
  const excursionCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(5.6, 0, 2.4),    // Berth
      new THREE.Vector3(6.2, 0, -1.8),
      new THREE.Vector3(8.8, 0, -5.8),
      new THREE.Vector3(12.2, 0, -9.8),
      new THREE.Vector3(13.2, 0, -15.2), // Rounding lighthouse & breakwater tip!
      new THREE.Vector3(15.8, 0, -18.2),
      new THREE.Vector3(18.6, 0, -14.8),
      new THREE.Vector3(18.8, 0, -4.5),
      new THREE.Vector3(17.8, 0, 8.8),   // Past slipway & tetrapods (sends wake!)
      new THREE.Vector3(13.8, 0, 13.8),
      new THREE.Vector3(10.0, 0, 10.2),
      new THREE.Vector3(6.8, 0, 6.8),
    ],
    true,
    'catmullrom',
    0.5
  );

  // Subtle decorative rope dipping from West quay mooring ring into water (always wet!)
  const ringDipRope = createMooringRopeMesh(
    new THREE.Vector3(-4.35, 0.72, 4.8),
    new THREE.Vector3(-3.8, -0.35, 5.2),
    0.15,
    sharedTex.ropeTex
  );
  group.add(ringDipRope.mesh);

  return {
    group,
    boats: [
      { ...b1, basePos: b1.root.position.clone(), baseRotY: b1.root.rotation.y, phase: 0.4, wakeAmp: 0 },
      { ...b2, basePos: b2.root.position.clone(), baseRotY: b2.root.rotation.y, phase: 1.9, wakeAmp: 0 },
      { ...b3, basePos: b3.root.position.clone(), baseRotY: b3.root.rotation.y, phase: 3.4, wakeAmp: 0 },
      { ...b4, basePos: b4Berth.clone(), baseRotY: 0, phase: 5.0, wakeAmp: 0 },
    ],
    ropes,
    b4Ropes,
    excursionCurve,
    ropeTex: sharedTex.ropeTex,
  };
}
