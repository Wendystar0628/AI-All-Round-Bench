import * as THREE from 'three';
import { PALETTE, WORLD_CYCLE } from './palette.js';
import { clamp, lerp, smoothstep, smootherstep } from './prng.js';
import {
  createAnimeMaterial,
  addInkEdges,
  createGlassMaterial,
  createRainBeadMaterial,
  createSunbeamMaterial,
  createCausticsMaterial,
} from './materials.js';
import { makeNumberedTexture } from './textures.js';

/**
 * Builds a clean sculpted Japanese fishing boat hull (bow pointing -Z, stern at +Z).
 * Length = L, Beam = W, Depth = H. Waterline sits near local y = 0.
 * UV.y = v (0 at keel -> bottom of canvas anti-fouling; 1 at gunwale -> top of canvas blue sheer stripe!).
 */
function createBoatHullGeometry(L, W, H, sheerRise = 0.26, includeDeck = true) {
  const nz = 22;
  const ny = 7;
  const positions = [];
  const uvs = [];
  const indices = [];

  function halfWidthAt(u, v) {
    let plan;
    if (u < 0.42) {
      plan = Math.pow(u / 0.42, 0.68);
    } else {
      plan = 1.0 - 0.10 * Math.pow((u - 0.42) / 0.58, 1.6);
    }
    const sectionFlare = 0.28 + 0.72 * Math.pow(v, 0.58);
    const stemPinch = smoothstep(0.0, 0.08, u);
    return (W * 0.5) * plan * lerp(0.04 + 0.96 * v, sectionFlare, stemPinch);
  }

  function yAt(u, v) {
    const keelY = -H * 0.42 + (1.0 - smoothstep(0.0, 0.22, u)) * (H * 0.22);
    const sheerY = H * 0.58 + Math.pow(1.0 - u, 2.2) * sheerRise + Math.pow(u, 3.0) * 0.05;
    return lerp(keelY, sheerY, v);
  }

  const colsPerSide = ny + 1;
  for (const side of [-1, 1]) {
    const baseIdx = positions.length / 3;
    for (let iz = 0; iz <= nz; iz++) {
      const u = iz / nz;
      const z = lerp(-L * 0.5, L * 0.5, u);
      for (let iy = 0; iy <= ny; iy++) {
        const v = iy / ny;
        const x = side * halfWidthAt(u, v);
        const y = yAt(u, v);
        positions.push(x, y, z);
        uvs.push(u, v); // v=1 gunwale -> UV.y=1 (top of CanvasTexture)!
      }
    }
    for (let iz = 0; iz < nz; iz++) {
      for (let iy = 0; iy < ny; iy++) {
        const a = baseIdx + iz * colsPerSide + iy;
        const b = a + 1;
        const c = baseIdx + (iz + 1) * colsPerSide + iy;
        const d = c + 1;
        if (side > 0) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  // Flat transom cap at stern (u = 1, z = +L/2)
  const transomBase = positions.length / 3;
  for (let iy = 0; iy <= ny; iy++) {
    const v = iy / ny;
    const hw = halfWidthAt(1.0, v);
    const y = yAt(1.0, v);
    positions.push(-hw, y, L * 0.5);
    uvs.push(0.2, v);
    positions.push(hw, y, L * 0.5);
    uvs.push(0.8, v);
  }
  for (let iy = 0; iy < ny; iy++) {
    const a = transomBase + iy * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  // Flat recessed work deck at v = 0.68
  if (includeDeck) {
    const deckBase = positions.length / 3;
    for (let iz = 0; iz <= nz; iz++) {
      const u = iz / nz;
      const z = lerp(-L * 0.48, L * 0.49, u);
      const hw = halfWidthAt(u, 0.75) * 0.96;
      const dy = yAt(u, 0.68);
      positions.push(-hw, dy, z);
      uvs.push(0.1, 0.62);
      positions.push(hw, dy, z);
      uvs.push(0.9, 0.62);
    }
    for (let iz = 0; iz < nz; iz++) {
      const a = deckBase + iz * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a sculpted 3D gunwale cap rail around port, starboard & transom of a boat hull.
 */
function addGunwaleRail(boatGroup, L, W, H, sheerRise, railMat) {
  function halfWidthGunwale(u) {
    const plan = u < 0.42 ? Math.pow(u / 0.42, 0.68) : 1.0 - 0.10 * Math.pow((u - 0.42) / 0.58, 1.6);
    return (W * 0.5) * plan;
  }
  function yGunwale(u) {
    return H * 0.58 + Math.pow(1.0 - u, 2.2) * sheerRise + Math.pow(u, 3.0) * 0.05;
  }
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      pts.push(new THREE.Vector3(side * halfWidthGunwale(u), yGunwale(u), lerp(-L * 0.5, L * 0.5, u)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.026, 6, false), railMat);
    boatGroup.add(tube);
  }
  const hwStern = halfWidthGunwale(1.0);
  const yStern = yGunwale(1.0);
  const sternBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, hwStern * 2.0, 6), railMat);
  sternBar.rotation.z = Math.PI / 2;
  sternBar.position.set(0, yStern, L * 0.5);
  boatGroup.add(sternBar);
}

/**
 * Builds an orange-and-white lifebuoy (橙白色救生圈).
 */
function createLifebuoy(scale = 1.0, orangeMat, whiteMat) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21 * scale, 0.062 * scale, 8, 18), orangeMat);
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.21 * scale, 0.066 * scale, 8, 6, 0.42),
      whiteMat
    );
    band.rotation.z = (i * Math.PI) / 2 - 0.21;
    g.add(band);
  }
  return g;
}

/**
 * Populates a complete, crystal-clear 6-detail Wheelhouse Interior (5.2 驾驶舱可见性):
 * 1) 船舵 (8-spoked Ship's Wheel + Brass Hub + Throttle)
 * 2) 发着微光的雷达屏和鱼探仪 (Glowing Radar & Fishfinder)
 * 3) 夹在板上的海图与潮汐表 (Clipped Nautical Chart & Tide Table)
 * 4) 保温壶与搪瓷杯 (Thermos Flask & Enamel Mug — positioned cleanly aft of wheel!)
 * 5) 挂在钩上的黄色雨衣 (Yellow Raincoat on Hook)
 * 6) 贴在窗边的护身符与渔获照片 (Omamori Charm & Catch Photo beside Window)
 */
function buildCabinWithInterior(textures, mats, opts = {}) {
  const {
    cw = 1.48,
    ch = 1.64,
    cd = 1.76,
    roofTrimColor = PALETTE.boatTrimBlue,
  } = opts;

  const cabin = new THREE.Group();

  const dashMat = createAnimeMaterial({ color: 0x556a73 });
  const woodHelmMat = createAnimeMaterial({ color: 0x8f5b38 });
  const trimMat = createAnimeMaterial({ color: roofTrimColor, wetness: 0.35 });

  // Low cabin coaming walls (sillH = 0.48 so upper 1.1m is panoramic clear glass!)
  const sillH = 0.48;
  const frontLow = new THREE.Mesh(new THREE.BoxGeometry(cw, sillH, 0.065), mats.cabinWhite);
  frontLow.position.set(0, sillH * 0.5, -cd * 0.5);
  const portLow = new THREE.Mesh(new THREE.BoxGeometry(0.065, sillH, cd), mats.cabinWhite);
  portLow.position.set(-cw * 0.5, sillH * 0.5, 0);
  // Starboard lower coaming (front 46%, leaving wide-open starboard-aft cabin doorway!)
  const stbdLow = new THREE.Mesh(new THREE.BoxGeometry(0.065, sillH, cd * 0.46), mats.cabinWhite);
  stbdLow.position.set(cw * 0.5, sillH * 0.5, -cd * 0.25);
  const rearLeft = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.52, ch, 0.065), mats.cabinWhite);
  rearLeft.position.set(-cw * 0.24, ch * 0.5, cd * 0.5);
  addInkEdges(rearLeft);
  cabin.add(frontLow, portLow, stbdLow, rearLeft);

  // Slim corner & doorway window mullions
  for (const [px, pz] of [
    [-cw * 0.48, -cd * 0.48],
    [cw * 0.48, -cd * 0.48],
    [-cw * 0.48, cd * 0.48],
    [cw * 0.48, -cd * 0.02],
    [cw * 0.48, cd * 0.48],
  ]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.048, ch, 0.048), mats.cabinWhite);
    post.position.set(px, ch * 0.5, pz);
    cabin.add(post);
  }

  // Panoramic Clear Glass Windows
  const winH = ch - sillH - 0.07;
  const winY = sillH + winH * 0.5;
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.10, winH), mats.glass);
  frontGlass.position.set(0, winY, -cd * 0.5);
  const portGlass = new THREE.Mesh(new THREE.PlaneGeometry(cd - 0.10, winH), mats.glass);
  portGlass.rotation.y = Math.PI / 2;
  portGlass.position.set(-cw * 0.5, winY, 0);
  const stbdGlass = new THREE.Mesh(new THREE.PlaneGeometry(cd * 0.44, winH), mats.glass);
  stbdGlass.rotation.y = Math.PI / 2;
  stbdGlass.position.set(cw * 0.5, winY, -cd * 0.25);
  cabin.add(frontGlass, portGlass, stbdGlass);

  // OPEN CABIN DOOR (敞开的舱门 — folded back neatly against aft post so interior shelf is 100% open!)
  const openDoor = new THREE.Group();
  openDoor.position.set(cw * 0.51, 0, cd * 0.47);
  openDoor.rotation.y = 0.32;
  const doorLower = new THREE.Mesh(new THREE.BoxGeometry(0.045, sillH, 0.56), mats.cabinWhite);
  doorLower.position.set(0, sillH * 0.5, 0.28);
  addInkEdges(doorLower);
  const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.065, 0.56), mats.cabinWhite);
  doorFrameTop.position.set(0, ch - 0.055, 0.28);
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.48, winH - 0.05), mats.glass);
  doorGlass.rotation.y = Math.PI / 2;
  doorGlass.position.set(0, winY, 0.28);
  openDoor.add(doorLower, doorFrameTop, doorGlass);
  cabin.add(openDoor);

  // Overhanging Cabin Roof + Marine Accent Trim + Port/Starboard Nav Lights
  const roof = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.24, 0.10, cd + 0.36), mats.cabinWhite);
  roof.position.set(0, ch + 0.03, 0.06);
  roof.castShadow = true;
  addInkEdges(roof);
  const roofBand = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.26, 0.05, cd + 0.38), trimMat);
  roofBand.position.set(0, ch - 0.01, 0.06);
  cabin.add(roof, roofBand);

  // Port (red) and Starboard (green) marine side navigation lamps
  const portNav = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.11), mats.navRed);
  portNav.position.set(-cw * 0.5 - 0.03, ch - 0.12, -cd * 0.32);
  const stbdNav = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.11), mats.navGreen);
  stbdNav.position.set(cw * 0.5 + 0.03, ch - 0.12, -cd * 0.32);
  cabin.add(portNav, stbdNav);

  // Animated Voronoi Water Caustics projected onto the underside of the cabin roof overhang! (8.2 & 10.1)
  const roofCaustic = new THREE.Mesh(
    new THREE.PlaneGeometry(cw + 0.18, cd + 0.30),
    createCausticsMaterial(0.56)
  );
  roofCaustic.rotation.x = Math.PI / 2;
  roofCaustic.position.set(0, ch - 0.042, 0.06);
  cabin.add(roofCaustic);

  const cabLight = new THREE.PointLight(0xfff5dc, 0.78, 3.4, 1.3);
  cabLight.position.set(0.08, ch * 0.74, 0.02);
  cabin.add(cabLight);

  // --- THE 6 REQUIRED WHEELHOUSE INTERIOR DETAILS (5.2) ---
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.14, 0.50, 0.46), dashMat);
  consoleBox.position.set(0, 0.25, -cd * 0.5 + 0.27);
  addInkEdges(consoleBox);
  cabin.add(consoleBox);

  // (1) Spoked Ship's Wheel (船舵) + Brass Hub + Marine Throttle Control
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.24, 0.61, -cd * 0.5 + 0.47);
  wheelGroup.rotation.order = 'YXZ';
  wheelGroup.rotation.y = 0.24;
  wheelGroup.rotation.x = -0.42;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 7, 18), woodHelmMat);
  const wheelInnerRim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 6, 14), mats.brass);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.08, 10), mats.brass);
  wheelHub.rotation.x = Math.PI / 2;
  wheelGroup.add(wheelRim, wheelInnerRim, wheelHub);
  for (let sp = 0; sp < 8; sp++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.011, 0.46, 6), woodHelmMat);
    spoke.rotation.z = (sp * Math.PI) / 4;
    wheelGroup.add(spoke);
  }
  cabin.add(wheelGroup);

  // Throttle lever beside ship's wheel
  const throttleBase = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), mats.darkMetal);
  throttleBase.position.set(0.49, 0.53, -cd * 0.5 + 0.36);
  const throttleStick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), mats.silver);
  throttleStick.position.set(0.49, 0.61, -cd * 0.5 + 0.34);
  throttleStick.rotation.x = -0.35;
  const throttleKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 7, 7), mats.navRed);
  throttleKnob.position.set(0.49, 0.67, -cd * 0.5 + 0.32);
  cabin.add(throttleBase, throttleStick, throttleKnob);

  // (2) Softly Glowing Radar Screen & Fishfinder (发着微光的雷达屏和鱼探仪)
  const radarUnit = new THREE.Group();
  radarUnit.position.set(-0.29, 0.66, -cd * 0.5 + 0.28);
  radarUnit.rotation.y = 0.44;
  const rCasing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.18), mats.darkMetal);
  addInkEdges(rCasing);
  const rScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.22),
    new THREE.MeshBasicMaterial({ map: textures.radarScreen })
  );
  rScreen.position.set(0, 0.01, 0.094);
  radarUnit.add(rCasing, rScreen);
  cabin.add(radarUnit);

  const finderUnit = new THREE.Group();
  finderUnit.position.set(0.02, 0.64, -cd * 0.5 + 0.25);
  finderUnit.rotation.y = 0.34;
  const fCasing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.15), mats.darkMetal);
  addInkEdges(fCasing);
  const fScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.16),
    new THREE.MeshBasicMaterial({ map: textures.fishFinder })
  );
  fScreen.position.set(0, 0.01, 0.078);
  finderUnit.add(fCasing, fScreen);
  cabin.add(finderUnit);

  // (3) Nautical Chart & Tide Table clipped to a board (夹在板上的海图与潮汐表)
  const clipboard = new THREE.Group();
  clipboard.position.set(-cw * 0.5 + 0.16, 0.78, -0.06);
  clipboard.rotation.set(-0.16, Math.PI * 0.42, 0.06);
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.022), woodHelmMat);
  addInkEdges(boardBack, 25, 0.35);
  const chartSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.39),
    createAnimeMaterial({ color: 0xffffff, map: textures.chartAndTide })
  );
  chartSheet.position.z = 0.014;
  const metalClip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.042, 0.03), mats.silver);
  metalClip.position.set(0, 0.20, 0.02);
  clipboard.add(boardBack, chartSheet, metalClip);
  cabin.add(clipboard);

  // (4) Thermos Flask & Enamel Mug (保温壶与搪瓷杯 — cleanly positioned aft of helm wheel in open doorway view!)
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.44), woodHelmMat);
  shelf.position.set(0.14, 0.26, 0.30);
  addInkEdges(shelf);
  cabin.add(shelf);

  const thermos = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.056, 0.24, 12),
    createAnimeMaterial({ color: 0x38898b, wetness: 0.3 })
  );
  thermos.position.set(0.07, 0.64, 0.20);
  addInkEdges(thermos, 35, 0.35);
  const thermosCap = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.052, 0.055, 12), mats.silver);
  thermosCap.position.set(0.07, 0.785, 0.20);

  const enamelMug = new THREE.Group();
  enamelMug.position.set(0.20, 0.575, 0.36);
  enamelMug.rotation.y = 0.18;
  const mugBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.050, 0.10, 12),
    createAnimeMaterial({ color: 0xf9faf4 })
  );
  addInkEdges(mugBody, 35, 0.35);
  const mugTea = new THREE.Mesh(
    new THREE.CircleGeometry(0.048, 10),
    createAnimeMaterial({ color: 0x6b3e26 })
  );
  mugTea.rotation.x = -Math.PI / 2;
  mugTea.position.y = 0.044;
  const mugRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.054, 0.0075, 6, 14),
    createAnimeMaterial({ color: 0x234c78 })
  );
  mugRim.rotation.x = Math.PI / 2;
  mugRim.position.y = 0.050;
  const mugHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.007, 6, 10, Math.PI),
    createAnimeMaterial({ color: 0xf9faf4 })
  );
  mugHandle.position.set(0.054, 0.002, 0);
  mugHandle.rotation.z = -Math.PI / 2;
  enamelMug.add(mugBody, mugTea, mugRim, mugHandle);
  cabin.add(thermos, thermosCap, enamelMug);

  // (5) Yellow Raincoat hanging on a wall hook (挂在钩上的黄色雨衣) on rear-left interior bulkhead!
  const raincoat = new THREE.Group();
  raincoat.position.set(-0.24, ch - 0.31, cd * 0.5 - 0.10);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 8, Math.PI), mats.darkMetal);
  hook.position.set(0, 0.075, -0.02);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.17, 8), mats.yellowRaincoat);
  hood.position.set(0, 0.0, -0.02);
  const coatBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.17, 0.60, 10), mats.yellowRaincoat);
  coatBody.scale.set(1.15, 1.0, 0.58);
  coatBody.position.set(0, -0.33, -0.02);
  addInkEdges(coatBody, 35, 0.32);
  for (const sx of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.046, 0.37, 7), mats.yellowRaincoat);
    sleeve.position.set(sx * 0.115, -0.25, -0.02);
    sleeve.rotation.z = sx * 0.22;
    raincoat.add(sleeve);
  }
  raincoat.add(hook, hood, coatBody);
  cabin.add(raincoat);

  // (6) Omamori Charm & Fish-Catch Photo taped beside the window (贴在窗边的护身符与渔获照片)
  const omamori = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.16, 0.105),
    createAnimeMaterial({ color: 0xffffff, map: textures.omamori })
  );
  omamori.position.set(cw * 0.45, ch - 0.54, -cd * 0.33);
  omamori.rotation.z = 0.06;
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.22, 5),
    createAnimeMaterial({ color: 0xd9483b })
  );
  cord.position.set(cw * 0.45, ch - 0.36, -cd * 0.33);

  const catchPhoto = new THREE.Mesh(
    new THREE.BoxGeometry(0.01, 0.15, 0.18),
    createAnimeMaterial({ color: 0xffffff, map: textures.catchPhoto })
  );
  catchPhoto.position.set(cw * 0.45, ch - 0.76, -cd * 0.29);
  catchPhoto.rotation.x = 0.08;
  cabin.add(omamori, cord, catchPhoto);

  // Translucent Warm-Sparkling Sunshower Raindrop Beads along cabin roof eaves & window sill (8.1 & 9.3)
  if (mats.rainBead) {
    const cBeadGeo = new THREE.SphereGeometry(0.0072, 6, 6);
    for (let i = 0; i < 9; i++) {
      const bz = lerp(-cd * 0.45, cd * 0.0, i / 8);
      const sillBead = new THREE.Mesh(cBeadGeo, mats.rainBead);
      sillBead.position.set(cw * 0.5 + 0.032, sillH + 0.006, bz);
      sillBead.scale.setScalar(0.75 + (i % 3) * 0.22);
      cabin.add(sillBead);
    }
    for (let i = 0; i < 12; i++) {
      const bz = lerp(-cd * 0.5 - 0.10, cd * 0.5 + 0.16, i / 11);
      const eaveBead = new THREE.Mesh(cBeadGeo, mats.rainBead);
      eaveBead.position.set(cw * 0.5 + 0.125, ch - 0.034, bz);
      eaveBead.scale.set(0.85, 1.3, 0.85);
      cabin.add(eaveBead);
    }
  }

  // Delicate golden sunbeam passing through cabin glass! (8.2 阳光穿过船舱玻璃)
  const cabBeam = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 1.60),
    createSunbeamMaterial(0.15)
  );
  cabBeam.position.set(0.02, 0.80, -0.06);
  cabBeam.rotation.z = 0.48;
  cabBeam.rotation.y = 0.4;
  cabin.add(cabBeam);

  // Cabin Roof Equipment (5.1: 舱顶设置桅杆、天线、雷达罩和遮阳铁架)
  const roofY = ch + 0.08;
  const radomePed = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 0.14, 10), mats.cabinWhite);
  radomePed.position.set(0, roofY + 0.07, -0.25);
  const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 16), mats.cabinWhite);
  radome.position.set(0, roofY + 0.22, -0.25);
  addInkEdges(radome);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.25, 8), mats.silver);
  mast.position.set(0, roofY + 0.62, 0.18);
  const yardarm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.72, 6), mats.silver);
  yardarm.rotation.z = Math.PI / 2;
  yardarm.position.set(0, roofY + 0.96, 0.18);
  const whip1 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.012, 1.45, 5), mats.cabinWhite);
  whip1.position.set(cw * 0.38, roofY + 0.70, -0.10);
  whip1.rotation.z = -0.08;
  const whip2 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.011, 1.25, 5), mats.cabinWhite);
  whip2.position.set(-cw * 0.38, roofY + 0.60, 0.08);
  whip2.rotation.z = 0.07;
  const anchorLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff3b8 })
  );
  anchorLight.position.set(0, roofY + 1.26, 0.18);
  cabin.add(radomePed, radome, mast, yardarm, whip1, whip2, anchorLight);

  // Cabin Roof Perimeter Grab Railings (船顶栏杆)
  const railH = 0.15;
  const rx = cw * 0.46;
  const rz0 = -cd * 0.44;
  const rz1 = cd * 0.50;
  for (const sx of [-1, 1]) {
    const sideRail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.013, rz1 - rz0, 6),
      mats.silver
    );
    sideRail.rotation.x = Math.PI / 2;
    sideRail.position.set(sx * rx, roofY + railH, (rz0 + rz1) * 0.5);
    cabin.add(sideRail);
    for (const sz of [rz0, (rz0 + rz1) * 0.5, rz1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, railH, 5), mats.silver);
      post.position.set(sx * rx, roofY + railH * 0.5, sz);
      cabin.add(post);
    }
  }
  const frontRail = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, rx * 2.0, 6), mats.silver);
  frontRail.rotation.z = Math.PI / 2;
  frontRail.position.set(0, roofY + railH, rz0);
  cabin.add(frontRail);

  return cabin;
}

export function buildHarborBoats(scene, textures) {
  const root = new THREE.Group();
  scene.add(root);

  const mats = {
    hull: createAnimeMaterial({ color: 0xffffff, map: textures.boatHull, wetness: 0.52 }),
    cabinWhite: createAnimeMaterial({ color: PALETTE.boatWhite, wetness: 0.36 }),
    gunwaleTrim: createAnimeMaterial({ color: 0xe6eff1, wetness: 0.45 }),
    deck: createAnimeMaterial({ color: PALETTE.boatDeck, wetness: 0.55 }),
    trimBlue: createAnimeMaterial({ color: PALETTE.boatTrimBlue, wetness: 0.35 }),
    trimTeal: createAnimeMaterial({ color: PALETTE.boatTrimTeal, wetness: 0.35 }),
    lifebuoyOrange: createAnimeMaterial({ color: PALETTE.lifebuoyOrange, wetness: 0.3 }),
    tireBlack: createAnimeMaterial({ color: 0x283236, wetness: 0.4 }),
    darkMetal: createAnimeMaterial({ color: 0x36464e, wetness: 0.25 }),
    silver: createAnimeMaterial({ color: 0xcfdbe0, wetness: 0.4 }),
    brass: createAnimeMaterial({ color: 0xd9a84e, wetness: 0.3 }),
    yellowRaincoat: createAnimeMaterial({ color: PALETTE.raincoatYellow, wetness: 0.25 }),
    ropeOrange: createAnimeMaterial({ color: PALETTE.ropeOrange, wetness: 0.35 }),
    navRed: createAnimeMaterial({ color: 0xd9483b, emissive: 0xd9483b, emissiveIntensity: 0.25 }),
    navGreen: createAnimeMaterial({ color: 0x39a87b, emissive: 0x39a87b, emissiveIntensity: 0.25 }),
    glass: createGlassMaterial({ tint: 0xdaf4f7, opacity: 0.16, glareStrength: 0.32 }),
    rainBead: createRainBeadMaterial(),
  };

  function garnishBoat(boatGroup, L, W, H, sheerRise, regCode, hasSunshade = true) {
    addGunwaleRail(boatGroup, L, W, H, sheerRise, mats.gunwaleTrim);

    // Bow mooring Sampson post
    const sampson = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 7), mats.darkMetal);
    sampson.position.set(0, H * 0.48, -L * 0.40);
    const sampsonPin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), mats.darkMetal);
    sampsonPin.rotation.z = Math.PI / 2;
    sampsonPin.position.set(0, H * 0.56, -L * 0.40);
    boatGroup.add(sampson, sampsonPin);

    // Registration plaque on bow sides
    const regTex = makeNumberedTexture(regCode, '#f2f8f9', '#2b5868');
    const regMat = createAnimeMaterial({ color: 0xffffff, map: regTex });
    for (const sx of [-1, 1]) {
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.22), regMat);
      plaque.position.set(sx * (W * 0.44), 0.35, -L * 0.22);
      plaque.rotation.y = sx * (Math.PI / 2 - 0.18);
      boatGroup.add(plaque);
    }

    // Translucent warm-sparkling raindrop beads along port & starboard gunwales (8.1 & 9.3)
    const gBeadGeo = new THREE.SphereGeometry(0.0085, 6, 6);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const u = 0.22 + (k / 6) * 0.62;
        const gz = lerp(-L * 0.5, L * 0.5, u);
        const gb = new THREE.Mesh(gBeadGeo, mats.rainBead);
        gb.position.set(sx * (W * 0.485), H * 0.59 + Math.pow(1.0 - u, 2.2) * sheerRise + 0.015, gz);
        gb.scale.setScalar(0.75 + (k % 3) * 0.2);
        boatGroup.add(gb);
      }
    }

    // Old Tire Fenders (旧轮胎护舷)
    const fenders = [];
    for (const sx of [-1, 1]) {
      for (const zf of [-0.14, 0.22]) {
        const fg = new THREE.Group();
        fg.position.set(sx * (W * 0.51), 0.28, L * zf);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 5), mats.ropeOrange);
        rope.position.y = 0.09;
        const tire = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.062, 8, 14), mats.tireBlack);
        tire.rotation.y = Math.PI / 2;
        tire.position.y = -0.10;
        fg.add(rope, tire);
        boatGroup.add(fg);
        fenders.push({ group: fg, sx });
      }
    }

    // Orange-and-white Lifebuoys (橙白色救生圈)
    for (const sx of [-1, 1]) {
      const buoy = createLifebuoy(0.92, mats.lifebuoyOrange, mats.cabinWhite);
      buoy.position.set(sx * (W * 0.46), sx > 0 ? 0.56 : 0.72, sx > 0 ? L * 0.28 : 0.12);
      buoy.rotation.y = Math.PI / 2;
      boatGroup.add(buoy);
    }

    // Aft Sunshade Iron Pipe Frame (遮阳铁架) + Water Caustics underneath!
    if (hasSunshade) {
      const frame = new THREE.Group();
      const fw = W * 0.82;
      const fl = L * 0.28;
      const fz = L * 0.30;
      const fh = 1.72;
      for (const sx of [-fw * 0.5, fw * 0.5]) {
        for (const sz of [fz - fl * 0.5, fz + fl * 0.5]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, fh, 6), mats.silver);
          post.position.set(sx, 0.20 + fh * 0.5, sz);
          frame.add(post);
        }
        const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, fl + 0.1, 6), mats.silver);
        sideBar.rotation.x = Math.PI / 2;
        sideBar.position.set(sx, 0.20 + fh, fz);
        frame.add(sideBar);
      }
      for (let k = 0; k < 4; k++) {
        const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, fw + 0.08, 6), mats.silver);
        cross.rotation.z = Math.PI / 2;
        cross.position.set(0, 0.20 + fh, fz - fl * 0.48 + (k / 3) * fl * 0.96);
        frame.add(cross);
      }
      const tarp = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.04, 0.025, fl * 0.48), mats.trimTeal);
      tarp.position.set(0, 0.22 + fh, fz - fl * 0.22);
      const tarpCaustic = new THREE.Mesh(
        new THREE.PlaneGeometry(fw, fl * 0.44),
        createCausticsMaterial(0.50)
      );
      tarpCaustic.rotation.x = Math.PI / 2;
      tarpCaustic.position.set(0, 0.205 + fh, fz - fl * 0.22);
      frame.add(tarp, tarpCaustic);
      boatGroup.add(frame);
    }

    return fenders;
  }

  const boats = [];

  // ============================================================================
  // BOAT #1: Small White Open Fishing Skiff (5.1 白色小型渔船) at inner L-corner berth
  // ============================================================================
  {
    const b1 = new THREE.Group();
    const L = 3.25, W = 1.38, H = 0.68;
    const hull = new THREE.Mesh(createBoatHullGeometry(L, W, H, 0.20), mats.hull);
    hull.castShadow = true;
    hull.receiveShadow = true;
    addInkEdges(hull, 32, 0.34);
    b1.add(hull);

    for (const tz of [-0.55, 0.25]) {
      const seat = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.82, 0.05, 0.26),
        createAnimeMaterial({ color: PALETTE.woodWarm, wetness: 0.35 })
      );
      seat.position.set(0, 0.20, tz);
      b1.add(seat);
    }
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.32), mats.darkMetal);
    motor.position.set(0, 0.42, L * 0.5 + 0.08);
    addInkEdges(motor);
    const propShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 6), mats.darkMetal);
    propShaft.position.set(0, 0.05, L * 0.5 + 0.12);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 7, 14), mats.ropeOrange);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(-0.18, 0.14, -0.95);
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.17, 0.24, 10),
      createAnimeMaterial({ color: 0x2e7ca6, wetness: 0.4 })
    );
    basket.position.set(0.18, 0.20, -0.15);
    const buoy = createLifebuoy(0.82, mats.lifebuoyOrange, mats.cabinWhite);
    buoy.rotation.x = Math.PI / 2;
    buoy.position.set(-0.20, 0.24, 0.25);
    b1.add(motor, propShaft, coil, basket, buoy);
    const fenders = garnishBoat(b1, L, W, H, 0.20, 'SO3-108', false);

    b1.position.set(-1.35, 0.02, 2.55);
    b1.rotation.y = 1.48;
    root.add(b1);
    boats.push({
      id: 1,
      group: b1,
      baseX: -1.35,
      baseZ: 2.55,
      baseRotY: 1.48,
      bowLocal: new THREE.Vector3(0, 0.38, -L * 0.45),
      bollardPos: new THREE.Vector3(-1.20, 1.82, 4.32),
      sternLocal: new THREE.Vector3(0, 0.36, L * 0.44),
      sternBollardPos: new THREE.Vector3(-4.32, 1.82, 2.60),
      freqRoll: 1.42,
      freqPitch: 1.11,
      phase: 0.4,
      fenders,
    });
  }

  // ============================================================================
  // BOAT #2: Sport-Fishing Cabin Cruiser (5.1 带驾驶舱的游钓船) — Hero Berth #2!
  // ============================================================================
  {
    const b2 = new THREE.Group();
    const L = 4.55, W = 1.96, H = 0.94;
    const hull = new THREE.Mesh(createBoatHullGeometry(L, W, H, 0.34), mats.hull);
    hull.castShadow = true;
    hull.receiveShadow = true;
    addInkEdges(hull, 30, 0.34);
    b2.add(hull);

    // Bow stainless pulpit railing (distinctive sport-fishing cruiser detail)
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.55, 6), mats.silver);
      rail.rotation.x = Math.PI / 2 - 0.1;
      rail.position.set(sx * 0.56, 0.78, -1.35);
      rail.rotation.z = sx * 0.22;
      b2.add(rail);
    }

    // Two angled sport-fishing rods in stern rod-holders + white bait cooler on aft deck!
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.38), mats.cabinWhite);
    cooler.position.set(-0.22, 0.38, 1.45);
    addInkEdges(cooler);
    const coolerLid = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.05, 0.40), mats.trimBlue);
    coolerLid.position.set(-0.22, 0.57, 1.45);
    b2.add(cooler, coolerLid);
    for (const sx of [-0.52, 0.52]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.014, 1.85, 5), mats.darkMetal);
      rod.position.set(sx, 1.25, 1.95);
      rod.rotation.x = 0.42;
      rod.rotation.z = -sx * 0.24;
      b2.add(rod);
    }

    const cabin = buildCabinWithInterior(textures, mats, {
      cw: 1.46,
      ch: 1.66,
      cd: 1.78,
      roofTrimColor: PALETTE.boatTrimBlue,
    });
    cabin.position.set(0, 0.28, -0.18);
    b2.add(cabin);
    const fenders = garnishBoat(b2, L, W, H, 0.34, 'SO2-1847', true);

    b2.position.set(-2.55, 0.04, -1.35);
    b2.rotation.y = 0.04;
    root.add(b2);
    boats.push({
      id: 2,
      group: b2,
      cabin,
      baseX: -2.55,
      baseZ: -1.35,
      baseRotY: 0.04,
      bowLocal: new THREE.Vector3(-0.25, 0.58, -L * 0.44),
      bollardPos: new THREE.Vector3(-4.32, 1.82, -3.55),
      sternLocal: new THREE.Vector3(-0.45, 0.50, L * 0.42),
      sternBollardPos: new THREE.Vector3(-4.32, 1.82, -0.50),
      freqRoll: 1.18,
      freqPitch: 0.94,
      phase: 1.9,
      fenders,
    });
  }

  // ============================================================================
  // BOAT #3: Coastal Cabin Gillnetter (带驾驶舱的白色渔船) — Berth #3
  // ============================================================================
  {
    const b3 = new THREE.Group();
    const L = 4.35, W = 1.88, H = 0.90;
    const hull = new THREE.Mesh(createBoatHullGeometry(L, W, H, 0.30), mats.hull);
    hull.castShadow = true;
    hull.receiveShadow = true;
    addInkEdges(hull, 30, 0.34);
    b3.add(hull);

    const cabin = buildCabinWithInterior(textures, mats, {
      cw: 1.40,
      ch: 1.62,
      cd: 1.68,
      roofTrimColor: PALETTE.boatTrimTeal,
    });
    cabin.position.set(0, 0.26, -0.05);
    b3.add(cabin);

    const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.72), mats.trimTeal);
    hatch.position.set(0, 0.26, -1.32);
    addInkEdges(hatch);
    const aftCrate = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.28, 0.44),
      createAnimeMaterial({ color: 0x2e7ca6, wetness: 0.45 })
    );
    aftCrate.position.set(-0.22, 0.34, 1.38);
    addInkEdges(aftCrate);
    b3.add(hatch, aftCrate);

    const fenders = garnishBoat(b3, L, W, H, 0.30, 'SO2-3092', true);

    b3.position.set(-2.52, 0.03, -6.25);
    b3.rotation.y = -0.03;
    root.add(b3);
    boats.push({
      id: 3,
      group: b3,
      cabin,
      baseX: -2.52,
      baseZ: -6.25,
      baseRotY: -0.03,
      bowLocal: new THREE.Vector3(-0.25, 0.54, -L * 0.44),
      bollardPos: new THREE.Vector3(-4.32, 1.82, -8.35),
      sternLocal: new THREE.Vector3(-0.42, 0.48, L * 0.42),
      sternBollardPos: new THREE.Vector3(-4.32, 1.82, -6.50),
      freqRoll: 1.31,
      freqPitch: 1.03,
      phase: 3.7,
      fenders,
    });
  }

  // ============================================================================
  // BOAT #4: Outermost Cabin Fishing Boat (10.5 最外侧白色渔船解缆出港兜一圈再回原泊位系好)
  // Collision-free navigational curve clearing all breakwater tetrapods & floating buoys!
  // ============================================================================
  const boat4LoopCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-2.45, 0.03, -10.85), // 0: Moored at outermost berth #4
      new THREE.Vector3(0.65, 0.03, -10.95),  // 1: Easing laterally away from quay wall
      new THREE.Vector3(5.80, 0.03, -11.20),  // 2: Cruising east toward harbor mouth (well clear of z=-13.3 breakwater)
      new THREE.Vector3(12.65, 0.03, -12.00), // 3: Clearing ALL breakwater tip tetrapods (x <= 10.65) by >2.0m!
      new THREE.Vector3(15.25, 0.03, -15.35), // 4: Rounding outside the red-and-white lighthouse
      new THREE.Vector3(17.15, 0.03, -10.60), // 5: Wide outer harbor arc
      new THREE.Vector3(15.60, 0.03, -3.20),  // 6: Open sea cruise during Shot 12!
      new THREE.Vector3(10.80, 0.03, -3.40),  // 7: Turning smoothly back toward inner basin
      new THREE.Vector3(7.95, 0.03, -7.25),   // 8: Passing midway between buoy S-12 (5.5,-5.2) & B-08 (11.2,-9.2)!
      new THREE.Vector3(1.80, 0.03, -10.15),  // 9: Aligning gently with outermost berth
      new THREE.Vector3(-2.45, 0.03, -10.85), // 10: Settled cleanly back at berth #4!
    ],
    false,
    'catmullrom',
    0.45
  );

  let boat4Ref = null;
  {
    const b4 = new THREE.Group();
    const L = 4.25, W = 1.84, H = 0.88;
    const hull = new THREE.Mesh(createBoatHullGeometry(L, W, H, 0.30), mats.hull);
    hull.castShadow = true;
    hull.receiveShadow = true;
    addInkEdges(hull, 30, 0.34);
    b4.add(hull);

    const cabin = buildCabinWithInterior(textures, mats, {
      cw: 1.38,
      ch: 1.60,
      cd: 1.64,
      roofTrimColor: PALETTE.boatTrimBlue,
    });
    cabin.position.set(0, 0.25, -0.08);
    b4.add(cabin);

    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.85, 5), mats.silver);
    flagPole.position.set(0.62, 0.70, L * 0.45);
    const flagCloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.22, 4, 1),
      createAnimeMaterial({ color: 0xe8643c, side: THREE.DoubleSide })
    );
    flagCloth.position.set(0.62, 1.01, L * 0.45 + 0.18);
    flagCloth.rotation.y = Math.PI / 2;
    b4.add(flagPole, flagCloth);

    const fenders = garnishBoat(b4, L, W, H, 0.30, 'SO2-4510', true);
    b4.position.set(-2.45, 0.03, -10.85);
    root.add(b4);

    boat4Ref = {
      id: 4,
      group: b4,
      cabin,
      flagCloth,
      L,
      baseX: -2.45,
      baseZ: -10.85,
      baseRotY: 0.0,
      bowLocal: new THREE.Vector3(-0.25, 0.54, -L * 0.44),
      bollardPos: new THREE.Vector3(-4.32, 1.82, -12.15),
      sternLocal: new THREE.Vector3(-0.42, 0.48, L * 0.42),
      sternBollardPos: new THREE.Vector3(-4.32, 1.82, -10.50),
      freqRoll: 1.25,
      freqPitch: 0.98,
      phase: 5.1,
      fenders,
      isMoored: true,
    };
    boats.push(boat4Ref);
  }

  function evaluateBoat4At(time) {
    const tc = ((time % WORLD_CYCLE) + WORLD_CYCLE) % WORLD_CYCLE;
    const tStart = 44.2;
    const tEnd = 59.92;
    if (tc < tStart || tc >= tEnd) {
      return {
        x: -2.45,
        z: -10.85,
        rotY: 0.0,
        dirX: 0.0,
        dirZ: -1.0,
        speed: 0.0,
        mooredBlend: 1.0,
      };
    }
    const rawU = clamp((tc - tStart) / (tEnd - tStart), 0, 1);
    const u = clamp(lerp(rawU, smootherstep(0.0, 1.0, rawU), 0.55), 0, 0.999999);
    const pt = boat4LoopCurve.getPointAt(u);

    const uA = clamp(u - 0.015, 0, 0.999999);
    const uB = clamp(u + 0.015, 0, 0.999999);
    const pA = boat4LoopCurve.getPointAt(uA);
    const pB = boat4LoopCurve.getPointAt(uB);
    let dx = pB.x - pA.x;
    let dz = pB.z - pA.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    const travelHeading = Math.atan2(-dx, -dz);
    const edgeBlend = smoothstep(0.0, 0.07, rawU) * (1.0 - smoothstep(0.92, 1.0, rawU));
    let hDiff = travelHeading;
    while (hDiff > Math.PI) hDiff -= Math.PI * 2;
    while (hDiff < -Math.PI) hDiff += Math.PI * 2;
    const rotY = hDiff * edgeBlend;

    const speed = Math.sin(rawU * Math.PI);
    const mooredBlend = 1.0 - smoothstep(0.0, 0.05, rawU) * (1.0 - smoothstep(0.95, 1.0, rawU));

    return {
      x: pt.x,
      z: pt.z,
      rotY,
      dirX: dx,
      dirZ: dz,
      speed,
      mooredBlend,
    };
  }

  // Dynamic 3D Cel-Shaded White Wake Ribbon trailing behind Boat #4! (10.5 船尾拖出白色航迹)
  const WAKE_SEGS = 28;
  const wakePositions = new Float32Array((WAKE_SEGS + 1) * 2 * 3);
  const wakeUvs = new Float32Array((WAKE_SEGS + 1) * 2 * 2);
  const wakeIndices = [];
  for (let i = 0; i <= WAKE_SEGS; i++) {
    const v = i / WAKE_SEGS;
    wakeUvs[i * 4 + 0] = 0;
    wakeUvs[i * 4 + 1] = v;
    wakeUvs[i * 4 + 2] = 1;
    wakeUvs[i * 4 + 3] = v;
    if (i < WAKE_SEGS) {
      const a = i * 2;
      wakeIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePositions, 3));
  wakeGeo.setAttribute('uv', new THREE.BufferAttribute(wakeUvs, 2));
  wakeGeo.setIndex(wakeIndices);
  const wakeRibbonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.02) discard;
        float side = abs(vUv.x - 0.5) * 2.0;
        // Organic cel-painted V-wake arms + frothy turbulent propeller wash
        float waveWob = sin(vUv.y * 22.0 - uTime * 4.2) * 0.06;
        float outerArm = smoothstep(0.66, 0.78, side + waveWob) * (1.0 - smoothstep(0.90, 1.0, side + waveWob));
        float innerArm = smoothstep(0.36, 0.46, side - waveWob * 0.7) * (1.0 - smoothstep(0.54, 0.62, side - waveWob * 0.7)) * (1.0 - vUv.y * 0.7);
        float centerWash = (1.0 - smoothstep(0.0, 0.36, side)) * (1.0 - smoothstep(0.0, 0.58, vUv.y));
        float scallop = 0.62 + 0.38 * sin(vUv.y * 32.0 - uTime * 5.0 + side * 7.0);
        float fadeTail = (1.0 - smoothstep(0.50, 1.0, vUv.y)) * smoothstep(0.0, 0.05, vUv.y);
        float mask = smoothstep(0.30, 0.44, (outerArm + innerArm * 0.7 + centerWash) * scallop) * fadeTail;
        if (mask < 0.05) discard;
        gl_FragColor = vec4(0.95, 0.995, 0.995, mask * uOpacity * 0.86);
      }
    `,
  });
  const wakeRibbonMesh = new THREE.Mesh(wakeGeo, wakeRibbonMat);
  wakeRibbonMesh.frustumCulled = false;
  wakeRibbonMesh.renderOrder = 4;
  root.add(wakeRibbonMesh);

  function getWakeDisturbanceAt(x, z, t) {
    let impulse = 0;
    const waveSpeed = 3.2;
    for (let k = 1; k <= 14; k++) {
      const tau = t - k * 0.45;
      const st = evaluateBoat4At(tau);
      if (st.speed < 0.08) continue;
      const dist = Math.hypot(x - st.x, z - st.z);
      const waveRadius = (t - tau) * waveSpeed;
      const diff = Math.abs(dist - waveRadius);
      if (diff < 1.25) {
        const env = (1.0 - diff / 1.25) * (1.0 - k / 15) * st.speed;
        impulse += Math.sin((dist - waveRadius) * 4.2) * env;
      }
    }
    return clamp(impulse, -1.0, 1.0);
  }

  // ============================================================================
  // 5. UPSIDE-DOWN SMALL WOODEN SAMPAN ON SLIPWAY (6 & 10.5 倒扣着的小木舢板)
  // ============================================================================
  const sampan = new THREE.Group();
  {
    const sL = 2.65, sW = 1.14, sH = 0.45;
    const woodHullMat = createAnimeMaterial({
      color: 0xffffff,
      map: textures.woodenSampan,
      wetness: 0.56,
      side: THREE.DoubleSide,
    });
    const keelMat = createAnimeMaterial({ color: 0x5c4636, wetness: 0.55 });
    const ribMat = createAnimeMaterial({ color: 0x73563e, wetness: 0.25 });
    const sampanGeo = createBoatHullGeometry(sL, sW, sH, 0.14, false);
    const sampanMesh = new THREE.Mesh(sampanGeo, woodHullMat);
    sampanMesh.castShadow = true;
    sampanMesh.receiveShadow = true;
    addInkEdges(sampanMesh, 32, 0.36);

    addGunwaleRail(sampan, sL, sW, sH, 0.14, ribMat);

    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, sL * 0.88), keelMat);
    keel.position.set(0, -sH * 0.43, 0);
    sampan.add(sampanMesh, keel);

    for (const rz of [-0.90, -0.60, -0.30, 0.0, 0.30, 0.60, 0.90]) {
      const u = (rz + sL * 0.5) / sL;
      const plan = u < 0.42 ? Math.pow(u / 0.42, 0.68) : 1.0 - 0.10 * Math.pow((u - 0.42) / 0.58, 1.6);
      const hw = sW * 0.46 * plan;
      const ky = -sH * 0.36;
      const gy = sH * 0.52 + Math.pow(1.0 - u, 2.2) * 0.12;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-hw, gy, rz),
        new THREE.Vector3(-hw * 0.66, ky + 0.06, rz),
        new THREE.Vector3(0, ky, rz),
        new THREE.Vector3(hw * 0.66, ky + 0.06, rz),
        new THREE.Vector3(hw, gy, rz),
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.016, 5, false), ribMat);
      sampan.add(rib);
    }
    for (const tz of [-0.62, 0.62]) {
      const u = (tz + sL * 0.5) / sL;
      const plan = u < 0.42 ? Math.pow(u / 0.42, 0.68) : 1.0 - 0.10 * Math.pow((u - 0.42) / 0.58, 1.6);
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(sW * 0.86 * plan, 0.032, 0.18), ribMat);
      thwart.position.set(0, sH * 0.36, tz);
      sampan.add(thwart);
    }

    // Propped slightly higher (-0.36 rad tilt) so the sheltering harbor cat sits comfortably under the dry cedar overhang with zero clipping!
    const rampAngle = Math.atan2(1.65 - (-0.52), 8.2 - 3.6);
    sampan.position.set(2.94, 1.17, 6.18);
    sampan.rotation.order = 'YXZ';
    sampan.rotation.y = -0.04;
    sampan.rotation.x = -rampAngle;
    sampan.rotation.z = Math.PI - 0.36;
    root.add(sampan);

    for (const cz of [5.46, 6.88]) {
      const chockY = 0.732 + (cz - 6.18) * ((1.65 - (-0.52)) / (8.2 - 3.6));
      const chock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.30, 0.22), keelMat);
      chock.position.set(2.35, chockY + 0.15, cz);
      chock.rotation.x = -rampAngle;
      addInkEdges(chock, 25, 0.35);
      root.add(chock);
    }
  }

  // ============================================================================
  // 6. DISTANT PASSING FISHING BOAT OUTSIDE FAR BREAKWATER (10.5 远处防波堤外也不时有渔船驶过)
  // ============================================================================
  const distantBoat = new THREE.Group();
  const distHullMat = createAnimeMaterial({
    color: 0xdceef2,
    transparent: true,
    opacity: 0.78,
    shadowTintStrength: 0.20,
  });
  {
    const dHull = new THREE.Mesh(createBoatHullGeometry(1.25, 0.48, 0.25, 0.08), distHullMat);
    const dCab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.44), distHullMat);
    dCab.position.set(0, 0.17, -0.04);
    const dMast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.38, 5), distHullMat);
    dMast.position.set(0, 0.42, 0.04);
    distantBoat.add(dHull, dCab, dMast);
    distantBoat.rotation.y = -Math.PI / 2;
    distantBoat.position.set(5.0, 0.02, -19.42);
    root.add(distantBoat);
  }

  function update(t, weather) {
    const b4State = evaluateBoat4At(t);
    boat4Ref.isMoored = b4State.mooredBlend > 0.5;

    wakeRibbonMat.uniforms.uTime.value = t;
    wakeRibbonMat.uniforms.uOpacity.value = smoothstep(0.05, 0.25, b4State.speed);
    if (b4State.speed > 0.04) {
      wakeRibbonMesh.visible = true;
      const pAttr = wakeGeo.attributes.position;
      for (let i = 0; i <= WAKE_SEGS; i++) {
        const frac = i / WAKE_SEGS;
        const hist = evaluateBoat4At(t - frac * 3.5);
        const sx = hist.x - hist.dirX * 1.88;
        const sz = hist.z - hist.dirZ * 1.88;
        const nx = -hist.dirZ;
        const nz = hist.dirX;
        const halfW = 0.38 + frac * 1.65;
        const wy = 0.052;
        pAttr.setXYZ(i * 2, sx - nx * halfW, wy, sz - nz * halfW);
        pAttr.setXYZ(i * 2 + 1, sx + nx * halfW, wy, sz + nz * halfW);
      }
      pAttr.needsUpdate = true;
    } else {
      wakeRibbonMesh.visible = false;
    }

    for (const b of boats) {
      if (b.id === 4) {
        const roll = Math.sin(t * b.freqRoll + b.phase) * 0.032
                   - b4State.speed * 0.045 * Math.sin(t * 2.1);
        const pitch = Math.cos(t * b.freqPitch + b.phase) * 0.022
                    - b4State.speed * 0.035;
        const heave = Math.sin(t * 1.35 + b.phase) * 0.035;
        b.group.position.set(b4State.x, 0.03 + heave, b4State.z);
        b.group.rotation.order = 'YXZ';
        b.group.rotation.y = b4State.rotY;
        b.group.rotation.z = roll;
        b.group.rotation.x = pitch;
      } else {
        const wakeHit = getWakeDisturbanceAt(b.baseX, b.baseZ, t);
        const gustBump = weather.gust1Active * 0.018 * Math.sin(t * 2.6 + b.phase);
        const roll = Math.sin(t * b.freqRoll + b.phase) * 0.034 + wakeHit * 0.065 + gustBump;
        const pitch = Math.cos(t * b.freqPitch + b.phase * 1.3) * 0.022 + wakeHit * 0.032;
        const heave = Math.sin(t * (b.freqRoll * 0.92) + b.phase) * 0.036 + wakeHit * 0.045;
        const swayX = Math.sin(t * 0.58 + b.phase) * 0.055;

        b.group.position.set(b.baseX + swayX, 0.03 + heave, b.baseZ);
        b.group.rotation.order = 'YXZ';
        b.group.rotation.y = b.baseRotY + Math.sin(t * 0.43 + b.phase) * 0.022;
        b.group.rotation.z = roll;
        b.group.rotation.x = pitch;

        // Subtle tire fender sway / seawall bump on port side! (10.1 护舷轮胎偶尔轻碰岸壁)
        for (const fd of b.fenders) {
          fd.group.rotation.z = -roll * 0.8 + (fd.sx < 0 ? Math.max(0, -swayX * 1.8) : 0);
        }
      }
    }

    // Distant boat outside the far breakwater passes periodically
    const tc = ((t % WORLD_CYCLE) + WORLD_CYCLE) % WORLD_CYCLE;
    if (tc > 5.0 && tc < 33.0) {
      const du = (tc - 5.0) / 28.0;
      distantBoat.visible = true;
      distantBoat.position.x = lerp(-2.5, 18.2, du);
      distantBoat.position.y = 0.02 + Math.sin(t * 1.6) * 0.02;
      distHullMat.opacity = smoothstep(0.0, 0.12, du) * (1.0 - smoothstep(0.88, 1.0, du)) * 0.86;
    } else {
      distantBoat.visible = false;
    }

    const tetrapodWakeBoost = Math.abs(getWakeDisturbanceAt(9.2, -14.8, t)) * 0.85;
    const seawallWakeBoost = Math.max(
      Math.abs(getWakeDisturbanceAt(-3.9, -6.5, t)),
      Math.abs(getWakeDisturbanceAt(2.0, -13.1, t)),
      Math.abs(getWakeDisturbanceAt(6.0, 6.5, t))
    ) * 0.95;

    return {
      x: b4State.x,
      z: b4State.z,
      dirX: b4State.dirX,
      dirZ: b4State.dirZ,
      speed: b4State.speed,
      mooredBlend: b4State.mooredBlend,
      tetrapodWakeBoost,
      seawallWakeBoost,
    };
  }

  return {
    root,
    boats,
    sampan,
    getWakeDisturbanceAt,
    evaluateBoat4At,
    update,
  };
}
