import * as THREE from 'three';
import { PALETTE, WORLD } from './config.js';
import { createToonMaterial, makeToonMesh, createAnimeGlassMaterial } from './toon.js';
import {
  createHarborSignTexture,
  createBuoyNumberTexture,
  createFishNetTexture,
  createWoodTexture,
  createRopeTexture,
} from './textures.js';
import { createFishCrate } from './buildings.js';

// Build black matte cast-iron bollard (黑色铸铁系船柱) with optional wrapped orange-red rope
function createBollard(ropeMat) {
  const g = new THREE.Group();
  const ironMat = createToonMaterial({
    color: PALETTE.bollardIron,
    wet: 0.25,          // Matte cast iron contrasts with wet rope!
    specStrength: 0.14,
    rim: 0.10,
    shadowStrength: 0.48,
  });
  const base = makeToonMesh(new THREE.BoxGeometry(0.46, 0.08, 0.34), ironMat, { edges: 35 });
  base.position.y = 0.04;
  g.add(base);
  const stem = makeToonMesh(new THREE.CylinderGeometry(0.11, 0.14, 0.38, 10), ironMat, { outline: 0.015 });
  stem.position.y = 0.24;
  g.add(stem);
  const cap = makeToonMesh(new THREE.CylinderGeometry(0.16, 0.13, 0.09, 10), ironMat, { outline: 0.015 });
  cap.position.y = 0.46;
  g.add(cap);
  const horns = makeToonMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 6), ironMat, { castShadow: false });
  horns.rotation.z = Math.PI / 2;
  horns.position.y = 0.32;
  g.add(horns);

  // Coiled mooring rope turns around stem
  if (ropeMat) {
    for (let i = 0; i < 3; i++) {
      const turn = makeToonMesh(new THREE.TorusGeometry(0.145, 0.028, 6, 12), ropeMat, { castShadow: false });
      turn.rotation.x = Math.PI / 2 + (i - 1) * 0.08;
      turn.position.y = 0.17 + i * 0.05;
      g.add(turn);
    }
  }
  return g;
}

// Build Harbor Lamp Post with circular ring shade (顶端带圆环形灯罩的码头灯柱)
function createLampPost(height = 5.4) {
  const g = new THREE.Group();
  const poleMat = createToonMaterial({ color: 0x455b66, wet: 0.52, specStrength: 0.32 });
  const shadeMat = createToonMaterial({ color: 0xd9e3e1, wet: 0.65, specStrength: 0.4, side: THREE.DoubleSide });
  const rustMat = createToonMaterial({ color: PALETTE.rustDark, wet: 0.4 });

  const base = makeToonMesh(new THREE.CylinderGeometry(0.16, 0.24, 0.55, 8), rustMat, { outline: 0.015 });
  base.position.y = 0.275;
  g.add(base);
  const pole = makeToonMesh(new THREE.CylinderGeometry(0.068, 0.11, height, 8), poleMat, { outline: 0.014 });
  pole.position.y = height * 0.5;
  g.add(pole);

  // Curved bracket arm extending +X
  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, height - 0.35, 0),
    new THREE.Vector3(0.45, height + 0.32, 0),
    new THREE.Vector3(0.95, height + 0.12, 0)
  );
  const arm = makeToonMesh(new THREE.TubeGeometry(armCurve, 10, 0.038, 6, false), poleMat);
  g.add(arm);

  // Iconic Japanese harbor circular ring shade + warm glowing bulb!
  const shadeOuter = makeToonMesh(new THREE.TorusGeometry(0.32, 0.065, 8, 20), shadeMat, { outline: 0.012 });
  shadeOuter.rotation.x = Math.PI / 2;
  shadeOuter.position.set(0.95, height + 0.08, 0);
  g.add(shadeOuter);
  const shadeCap = makeToonMesh(new THREE.ConeGeometry(0.30, 0.14, 16), poleMat);
  shadeCap.position.set(0.95, height + 0.17, 0);
  g.add(shadeCap);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff3c9 })
  );
  bulb.position.set(0.95, height + 0.01, 0);
  g.add(bulb);
  // Tiny glistening warm-gold raindrop beads accumulated along circular ring shade rim!
  const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff8cf });
  const beadGeo = new THREE.SphereGeometry(0.018, 6, 6);
  for (let b = 0; b < 6; b++) {
    const ba = (b / 6) * Math.PI * 2 + 0.2;
    const bead = new THREE.Mesh(beadGeo, beadMat);
    bead.position.set(0.95 + Math.cos(ba) * 0.34, height + 0.022, Math.sin(ba) * 0.34);
    g.add(bead);
  }

  const dripOrigin = new THREE.Vector3(1.22, height + 0.04, 0);
  const wireTop = new THREE.Vector3(0, height - 0.55, 0);
  return { group: g, wireTop, dripOrigin, bulbPos: new THREE.Vector3(0.95, height + 0.01, 0) };
}

// Build two side-by-side silver-grey instrument hard cases (两只银灰色乐器硬箱)
function createInstrumentCases() {
  const g = new THREE.Group();
  g.name = 'instrumentCases';
  const shellMat = createToonMaterial({ color: 0xc8d2d6, wet: 0.72, rim: 0.25, specSize: 0.86, specStrength: 0.45 });
  const ribMat = createToonMaterial({ color: 0x9aa8ae, wet: 0.65 });
  const trimMat = createToonMaterial({ color: 0x425159, wet: 0.55 });
  const chromeMat = createToonMaterial({ color: 0xe6eef0, wet: 0.85, specStrength: 0.65 });

  // Case 1: Longer rectangular guitar/bass hard case
  const c1 = new THREE.Group();
  c1.position.set(-0.28, 0, 0);
  c1.rotation.y = 0.08;
  const body1 = makeToonMesh(new THREE.BoxGeometry(0.42, 0.16, 1.12), shellMat, { edges: 35, outline: 0.012 });
  body1.position.y = 0.08;
  c1.add(body1);
  // Aluminum perimeter valance band + corner bumpers
  const band1 = makeToonMesh(new THREE.BoxGeometry(0.43, 0.025, 1.13), chromeMat, { castShadow: false });
  band1.position.y = 0.08;
  c1.add(band1);
  for (let i = -2; i <= 2; i++) {
    const rib = makeToonMesh(new THREE.BoxGeometry(0.32, 0.015, 0.05), ribMat, { castShadow: false });
    rib.position.set(0, 0.166, i * 0.20);
    c1.add(rib);
  }
  for (const [cx, cz] of [[-0.2, -0.54], [0.2, -0.54], [-0.2, 0.54], [0.2, 0.54]]) {
    const cap = makeToonMesh(new THREE.BoxGeometry(0.06, 0.17, 0.06), trimMat, { castShadow: false });
    cap.position.set(cx, 0.085, cz);
    c1.add(cap);
  }
  // Chrome latches & handle on side
  for (const lz of [-0.30, 0.30]) {
    const latch = makeToonMesh(new THREE.BoxGeometry(0.03, 0.06, 0.05), chromeMat, { castShadow: false });
    latch.position.set(0.22, 0.08, lz);
    c1.add(latch);
    const latchFront = makeToonMesh(new THREE.BoxGeometry(0.03, 0.06, 0.05), chromeMat, { castShadow: false });
    latchFront.position.set(-0.22, 0.08, lz);
    c1.add(latchFront);
  }
  const h1 = makeToonMesh(new THREE.BoxGeometry(0.06, 0.04, 0.18), trimMat, { castShadow: false });
  h1.position.set(0.24, 0.08, 0);
  c1.add(h1);
  const h1Arch = makeToonMesh(new THREE.TorusGeometry(0.052, 0.013, 5, 10, Math.PI), trimMat, { castShadow: false });
  h1Arch.position.set(-0.22, 0.085, 0);
  h1Arch.rotation.y = Math.PI / 2;
  h1Arch.rotation.x = Math.PI / 2;
  c1.add(h1Arch);
  g.add(c1);

  // Case 2: Slightly wider boxy wind/brass/keyboard flight case resting alongside
  const c2 = new THREE.Group();
  c2.position.set(0.26, 0, 0.06);
  c2.rotation.y = -0.14;
  const body2 = makeToonMesh(new THREE.BoxGeometry(0.46, 0.24, 0.78), shellMat, { edges: 35, outline: 0.012 });
  body2.position.y = 0.12;
  c2.add(body2);
  const band2 = makeToonMesh(new THREE.BoxGeometry(0.47, 0.028, 0.79), chromeMat, { castShadow: false });
  band2.position.y = 0.14;
  c2.add(band2);
  for (let i = -1; i <= 1; i++) {
    const rib = makeToonMesh(new THREE.BoxGeometry(0.36, 0.016, 0.05), ribMat, { castShadow: false });
    rib.position.set(0, 0.245, i * 0.22);
    c2.add(rib);
  }
  for (const [cx, cz] of [[-0.22, -0.38], [0.22, -0.38], [-0.22, 0.38], [0.22, 0.38]]) {
    const cap = makeToonMesh(new THREE.BoxGeometry(0.055, 0.25, 0.055), trimMat, { castShadow: false });
    cap.position.set(cx, 0.125, cz);
    c2.add(cap);
  }
  for (const lz of [-0.18, 0.18]) {
    const lc = makeToonMesh(new THREE.BoxGeometry(0.028, 0.06, 0.048), chromeMat, { castShadow: false });
    lc.position.set(0.24, 0.14, lz);
    c2.add(lc);
  }
  const h2 = makeToonMesh(new THREE.BoxGeometry(0.16, 0.04, 0.048), trimMat, { castShadow: false });
  h2.position.set(0, 0.14, 0.405);
  c2.add(h2);
  // Little faded school music-club sticker dot
  const sticker = new THREE.Mesh(
    new THREE.CircleGeometry(0.042, 10),
    new THREE.MeshBasicMaterial({ color: 0x3b8ca0 })
  );
  sticker.rotation.x = -Math.PI / 2;
  sticker.position.set(0.09, 0.248, 0.12);
  c2.add(sticker);
  g.add(c2);

  return g;
}

// Build clear vinyl umbrella leaning beside steps with raindrop beads (透明雨伞)
function createClearUmbrella() {
  const g = new THREE.Group();
  g.name = 'clearUmbrella';

  const metalMat = createToonMaterial({ color: 0xd8e4e8, wet: 0.85, specStrength: 0.7 });
  const handleMat = createToonMaterial({ color: 0xf6f8f7, transparent: true, opacity: 0.84, wet: 0.9 });
  const domeMat = createAnimeGlassMaterial({ tint: 0xd8f3f9, opacity: 0.34, doubleSide: true });

  // Shaft (starts seamlessly at J-handle seam y = 0.06, zero bottom protrusion!)
  const shaft = makeToonMesh(new THREE.CylinderGeometry(0.016, 0.016, 1.12, 6), metalMat, { castShadow: false });
  shaft.position.y = 0.62;
  g.add(shaft);
  // Ferrule tip
  const tip = makeToonMesh(new THREE.CylinderGeometry(0.008, 0.02, 0.12, 6), handleMat, { castShadow: false });
  tip.position.y = 1.22;
  g.add(tip);
  // Curved frosted-clear J-handle (subtle cool rim so it reads crisply against wet concrete)
  const jHandleMat = createToonMaterial({ color: 0xdae6ea, transparent: true, opacity: 0.90, wet: 0.85 });
  const jHook = makeToonMesh(new THREE.TorusGeometry(0.075, 0.020, 6, 12, Math.PI), jHandleMat, { castShadow: false, outline: 0.007, outlineColor: 0x456370 });
  jHook.position.set(0.075, 0.06, 0);
  jHook.rotation.z = Math.PI;
  g.add(jHook);

  // Open clear vinyl dome (broader, crisp anime silhouette leaning cleanly!)
  const domeGeo = new THREE.SphereGeometry(0.76, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.43);
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 0.46;
  dome.scale.set(1, 0.68, 1);
  dome.renderOrder = 4;
  g.add(dome);

  // Crisp translucent rim ring & subtle dark anime contour edge on canopy lip
  const rim = makeToonMesh(new THREE.TorusGeometry(0.74, 0.014, 6, 18), handleMat, { castShadow: false });
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.64;
  g.add(rim);
  const inkRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.752, 0.008, 4, 24),
    new THREE.MeshBasicMaterial({ color: 0x3b6575, transparent: true, opacity: 0.45 })
  );
  inkRim.rotation.x = Math.PI / 2;
  inkRim.position.y = 0.64;
  g.add(inkRim);

  // 8 delicate CURVED ribs hugging snugly INSIDE the elliptical clear vinyl dome!
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pts = [];
    for (let s = 0; s <= 6; s++) {
      const phi = (s / 6) * Math.PI * 0.425;
      const r = 0.742 * Math.sin(phi);
      const y = 0.458 + 0.742 * 0.68 * Math.cos(phi);
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const rCurve = new THREE.CatmullRomCurve3(pts);
    const rib = makeToonMesh(new THREE.TubeGeometry(rCurve, 10, 0.0085, 4, false), metalMat, { castShadow: false });
    g.add(rib);
  }

  // Sparkling golden raindrops beaded on canopy surface!
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xfff8d2 });
  const dropGeo = new THREE.SphereGeometry(0.020, 6, 6);
  for (let d = 0; d < 14; d++) {
    const phi = 0.25 + (d % 4) * 0.23;
    const theta = d * 1.9;
    const dr = 0.76 * Math.sin(phi);
    const dy = 0.46 + 0.76 * 0.68 * Math.cos(phi) + 0.012;
    const bead = new THREE.Mesh(dropGeo, dropMat);
    bead.position.set(Math.cos(theta) * dr, dy, Math.sin(theta) * dr);
    g.add(bead);
  }

  return g;
}

// Build drying fishing net rack + float-ball string (sways in gust wave!)
function createDryingNetRack() {
  const g = new THREE.Group();
  g.name = 'dryingNetRack';
  const rustMat = createToonMaterial({ color: 0x7c5442, wet: 0.48 });
  const netMat = createToonMaterial({
    map: createFishNetTexture(),
    color: 0x4e7c74,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    wet: 0.35,
  });

  // Iron A-frame rack
  for (const lx of [-1.4, 1.4]) {
    const post = makeToonMesh(new THREE.CylinderGeometry(0.036, 0.042, 2.3, 6), rustMat, { outline: 0.01 });
    post.position.set(lx, 1.15, 0);
    g.add(post);
    const foot = makeToonMesh(new THREE.BoxGeometry(0.12, 0.06, 0.9), rustMat);
    foot.position.set(lx, 0.03, 0);
    g.add(foot);
  }
  const bar = makeToonMesh(new THREE.CylinderGeometry(0.032, 0.032, 3.05, 6), rustMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 2.25;
  g.add(bar);
  // Corner diagonal struts + spare round wooden tub holding coiled float balls beside rack
  for (const lx of [-1.4, 1.4]) {
    const strut = makeToonMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 5), rustMat, { castShadow: false });
    strut.position.set(lx * 0.85, 2.02, 0);
    strut.rotation.z = lx < 0 ? -0.78 : 0.78;
    g.add(strut);
  }
  const tub = makeToonMesh(
    new THREE.CylinderGeometry(0.28, 0.23, 0.34, 12),
    createToonMaterial({ color: 0x4b87a0, wet: 0.62 }),
    { outline: 0.01 }
  );
  tub.position.set(1.88, 0.17, 0.38);
  g.add(tub);
  const tubFloat = makeToonMesh(
    new THREE.SphereGeometry(0.09, 8, 6),
    createToonMaterial({ color: 0xe8643a, wet: 0.72 }),
    { castShadow: false }
  );
  tubFloat.position.set(1.82, 0.36, 0.35);
  g.add(tubFloat);
  const tubFloat2 = makeToonMesh(
    new THREE.SphereGeometry(0.082, 8, 6),
    createToonMaterial({ color: 0xf2c144, wet: 0.72 }),
    { castShadow: false }
  );
  tubFloat2.position.set(1.96, 0.35, 0.42);
  g.add(tubFloat2);
  const tubFloat3 = makeToonMesh(
    new THREE.SphereGeometry(0.078, 8, 6),
    createToonMaterial({ color: 0x56a3a6, wet: 0.72 }),
    { castShadow: false }
  );
  tubFloat3.position.set(1.88, 0.35, 0.28);
  g.add(tubFloat3);

  // Draped fishing net sheets (pivoted at top bar + live vertex ripple in gusts!)
  const netPivot = new THREE.Group();
  netPivot.position.y = 2.22;
  const netGeo = new THREE.PlaneGeometry(2.55, 1.75, 10, 6);
  netGeo.translate(0, -0.875, 0);
  const baseZ = new Float32Array(netGeo.attributes.position.count);
  for (let i = 0; i < baseZ.length; i++) baseZ[i] = netGeo.attributes.position.getZ(i);
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.castShadow = true;
  netMesh.userData.baseZ = baseZ;
  netPivot.add(netMesh);
  g.add(netPivot);

  // Rope string adorned with colorful glass/plastic float balls (缀满浮球的绳串)
  const floatPivot = new THREE.Group();
  floatPivot.position.set(0, 1.92, 0.18);
  const fCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-1.38, 0.1, 0),
    new THREE.Vector3(0, -0.35, 0.12),
    new THREE.Vector3(1.38, 0.1, 0)
  );
  const stringMesh = makeToonMesh(
    new THREE.TubeGeometry(fCurve, 14, 0.016, 5, false),
    createToonMaterial({ color: 0xb99a6e, wet: 0.4 }),
    { castShadow: false }
  );
  floatPivot.add(stringMesh);
  const floatColors = [0xe8643a, 0xf2c144, 0x56a3a6, 0xf2f4ee];
  for (let i = 1; i <= 7; i++) {
    const pt = fCurve.getPoint(i / 8);
    const ball = makeToonMesh(
      new THREE.SphereGeometry(0.095, 10, 8),
      createToonMaterial({ color: floatColors[i % floatColors.length], wet: 0.72, specStrength: 0.4 }),
      { castShadow: false, outline: 0.01 }
    );
    ball.position.copy(pt);
    floatPivot.add(ball);
  }
  g.add(floatPivot);

  return { group: g, netPivot, netMesh, floatPivot };
}

// Build rusty hand-crank winch & small harbor jib crane (手摇绞盘与小型吊杆)
function createWinchAndCrane() {
  const g = new THREE.Group();
  g.name = 'winchAndCrane';
  const rustMat = createToonMaterial({ color: 0x874f3b, wet: 0.46, shadowStrength: 0.46 });
  const ironMat = createToonMaterial({ color: 0x45545c, wet: 0.42 });
  const cableMat = createToonMaterial({ color: 0x263238 });

  // Heavy concrete mounting pad
  const pad = makeToonMesh(new THREE.BoxGeometry(1.15, 0.18, 1.15), createToonMaterial({ color: 0x9aa6a6, wet: 0.55 }), { edges: 35 });
  pad.position.y = 0.09;
  g.add(pad);

  // Jib crane upright column + angled boom + pulley hook
  const col = makeToonMesh(new THREE.CylinderGeometry(0.11, 0.15, 2.55, 8), rustMat, { outline: 0.016 });
  col.position.y = 1.42;
  g.add(col);
  const boom = makeToonMesh(new THREE.CylinderGeometry(0.065, 0.09, 2.25, 8), rustMat, { outline: 0.015 });
  boom.position.set(0.88, 2.92, 0);
  boom.rotation.z = -1.12;
  g.add(boom);
  const brace = makeToonMesh(new THREE.CylinderGeometry(0.032, 0.032, 1.19, 6), ironMat);
  brace.position.set(0.36, 2.37, 0);
  brace.rotation.z = -0.654;
  g.add(brace);
  // Hanging steel cable & hook
  const cable = makeToonMesh(new THREE.CylinderGeometry(0.014, 0.014, 1.55, 4), cableMat, { castShadow: false });
  cable.position.set(1.88, 2.52, 0);
  g.add(cable);
  const hook = makeToonMesh(new THREE.TorusGeometry(0.10, 0.025, 6, 10, Math.PI * 1.4), ironMat, { castShadow: false });
  hook.position.set(1.88, 1.72, 0);
  hook.rotation.z = Math.PI * 0.85;
  g.add(hook);

  // Hand-crank winch drum bolted via steel bracket directly onto crane column (zero floating!)
  const bracket = makeToonMesh(new THREE.BoxGeometry(0.28, 0.30, 0.24), ironMat, { edges: 35 });
  bracket.position.set(0, 0.78, 0.14);
  g.add(bracket);
  const winch = new THREE.Group();
  winch.position.set(0, 0.78, 0.28);
  const drum = makeToonMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 10), ironMat);
  drum.rotation.x = Math.PI / 2;
  winch.add(drum);
  const gear = makeToonMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12), rustMat, { castShadow: false });
  gear.rotation.x = Math.PI / 2;
  gear.position.z = 0.18;
  winch.add(gear);
  const crank = makeToonMesh(new THREE.BoxGeometry(0.24, 0.035, 0.035), ironMat, { castShadow: false });
  crank.position.set(0.12, 0.14, 0.22);
  winch.add(crank);
  const handle = makeToonMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 6), createToonMaterial({ color: 0x9c6e49 }), { castShadow: false });
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0.24, 0.14, 0.28);
  winch.add(handle);
  g.add(winch);

  return g;
}

// Build authentic wide upturned Japanese wooden skiff (倒扣的小木舢板 和船/伝馬船)
// Local origin y=0 sits on ground/ramp; keel crest at top, flared sides curving down into cozy cat shelter!
function createInvertedWoodenSkiff() {
  const g = new THREE.Group();
  g.name = 'invertedWoodenSkiff';
  const woodMat = createToonMaterial({
    map: createWoodTexture('#a27855', '#67472f', true),
    wet: 0.42,
    rim: 0.16,
    side: THREE.DoubleSide,
  });
  const darkWoodMat = createToonMaterial({ color: 0x61442e, wet: 0.46 });
  const chockMat = createToonMaterial({ map: createWoodTexture('#8d6d50', '#543e2c'), wet: 0.42, rim: 0.12 });

  // Lofted upturned flat-bottomed wooden skiff shell (bow = +x pointed, stern = -x squared transom)
  const xStations = [-1.75, -1.25, -0.55, 0.20, 0.90, 1.45, 1.85];
  const halfBeams = [0.56, 0.72, 0.84, 0.86, 0.74, 0.44, 0.05];
  const bottomW   = [0.36, 0.48, 0.56, 0.58, 0.48, 0.24, 0.03];
  const topHeights = [0.68, 0.72, 0.74, 0.74, 0.76, 0.80, 0.86]; // upturned bow shear!
  const rimYs      = [0.04, 0.04, 0.04, 0.04, 0.06, 0.12, 0.24];

  // Cross-section from -z gunwale -> -z chine -> center keel bottom -> +z chine -> +z gunwale
  const cols = 5;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < xStations.length; i++) {
    const x = xStations[i];
    const hb = halfBeams[i];
    const bw = bottomW[i];
    const ty = topHeights[i];
    const ry = rimYs[i];
    const u = i / (xStations.length - 1);
    const ring = [
      [-hb, ry],
      [-bw, ty - 0.06],
      [0, ty],
      [bw, ty - 0.06],
      [hb, ry],
    ];
    for (let j = 0; j < cols; j++) {
      positions.push(x, ring[j][1], ring[j][0]);
      uvs.push(u, j / (cols - 1));
    }
  }
  for (let i = 0; i < xStations.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Stern transom wall cap (at i = 0)
  const sb = positions.length / 3;
  [
    [-0.56, 0.04], [-0.36, 0.62], [0, 0.68], [0.36, 0.62], [0.56, 0.04],
  ].forEach(([pz, py], k) => {
    positions.push(-1.75, py, pz);
    uvs.push(0.05, k / 4);
  });
  indices.push(sb, sb + 1, sb + 2, sb, sb + 2, sb + 3, sb, sb + 3, sb + 4);

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  hullGeo.setIndex(indices);
  hullGeo.computeVertexNormals();

  // Tilted shell group resting its back (-z) edge low & lifting front (+z) edge slightly on sturdy chocks!
  const shellPivot = new THREE.Group();
  const hull = makeToonMesh(hullGeo, woodMat, { outline: 0.02 });
  shellPivot.add(hull);

  // Flush keel ridge along upturned hull bottom crest
  const keelCurve = new THREE.CatmullRomCurve3(
    xStations.map((x, i) => new THREE.Vector3(x, topHeights[i] + 0.02, 0))
  );
  const keel = makeToonMesh(new THREE.TubeGeometry(keelCurve, 18, 0.042, 6, false), darkWoodMat, { castShadow: false });
  shellPivot.add(keel);

  // Subtle exterior plank rub-strips & gunwale rim
  for (const s of [-1, 1]) {
    const rimCurve = new THREE.CatmullRomCurve3(
      xStations.map((x, i) => new THREE.Vector3(x, rimYs[i] + 0.02, s * halfBeams[i]))
    );
    shellPivot.add(makeToonMesh(new THREE.TubeGeometry(rimCurve, 18, 0.032, 6, false), darkWoodMat, { castShadow: false }));
  }

  // Slight tilt open toward +Z so viewer peeks right under the skiff & cat walks freely beneath the front rim!
  shellPivot.position.y = 0.26;
  shellPivot.rotation.x = -0.27;
  g.add(shellPivot);

  // Sturdy stacked weathered-timber crib blocks seated flush on concrete directly beneath the lifted +Z gunwale!
  for (const cx of [-0.92, 0.72]) {
    const chockBot = makeToonMesh(new THREE.BoxGeometry(0.32, 0.25, 0.30), chockMat, { edges: 35 });
    chockBot.position.set(cx, 0.125, 0.72);
    g.add(chockBot);
    const chockTop = makeToonMesh(new THREE.BoxGeometry(0.26, 0.25, 0.26), chockMat, { edges: 35 });
    chockTop.position.set(cx, 0.375, 0.72);
    g.add(chockTop);
  }

  return g;
}

// Build windsock & small maritime pennant flag pole (leaning in breeze, reacts to gusts!)
function createWindsockAndFlag() {
  const g = new THREE.Group();
  g.name = 'windsockPole';
  const poleMat = createToonMaterial({ color: 0xd0d8d8, wet: 0.55 });
  const pole = makeToonMesh(new THREE.CylinderGeometry(0.036, 0.055, 4.4, 8), poleMat, { outline: 0.01 });
  pole.position.y = 2.2;
  g.add(pole);
  const hwMat = createToonMaterial({ color: 0x3b4d56, wet: 0.5 });
  const poleCap = makeToonMesh(new THREE.SphereGeometry(0.052, 8, 6), hwMat, { castShadow: false });
  poleCap.position.y = 4.42;
  g.add(poleCap);
  const swivel = makeToonMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.10, 8), hwMat, { castShadow: false });
  swivel.position.y = 4.18;
  g.add(swivel);

  // Striped orange/white windsock pivot with wire hoop & bridle lines anchored to pole swivel!
  const sockPivot = new THREE.Group();
  sockPivot.position.set(0, 4.18, 0);
  const mouthHoop = makeToonMesh(new THREE.TorusGeometry(0.22, 0.012, 6, 14), hwMat, { castShadow: false });
  mouthHoop.rotation.y = Math.PI / 2;
  mouthHoop.position.x = 0.16;
  sockPivot.add(mouthHoop);
  for (const sy of [-0.11, 0.11]) {
    const bridle = makeToonMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 4), hwMat, { castShadow: false });
    bridle.position.set(0.08, sy, 0);
    bridle.rotation.z = sy > 0 ? -0.78 : 0.78;
    sockPivot.add(bridle);
  }
  const sockSegs = [];
  const orangeM = createToonMaterial({ color: 0xe8643a, wet: 0.35, side: THREE.DoubleSide });
  const whiteM = createToonMaterial({ color: 0xf6f6f0, wet: 0.35, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const r0 = 0.22 - i * 0.038;
    const r1 = 0.22 - (i + 1) * 0.038;
    const seg = makeToonMesh(new THREE.CylinderGeometry(r1, r0, 0.37, 12, 1, true), i % 2 === 0 ? orangeM : whiteM, { castShadow: false });
    seg.rotation.z = -Math.PI / 2;
    seg.position.x = 0.33 + i * 0.30;
    sockPivot.add(seg);
    sockSegs.push(seg);
  }
  g.add(sockPivot);

  // Small blue maritime pennant flag slightly lower
  const flagPivot = new THREE.Group();
  flagPivot.position.set(0, 3.25, 0);
  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0.18);
  fShape.lineTo(0.82, 0);
  fShape.lineTo(0, -0.18);
  fShape.closePath();
  const flag = makeToonMesh(
    new THREE.ShapeGeometry(fShape),
    createToonMaterial({ color: 0x3b7fa0, side: THREE.DoubleSide, wet: 0.4 }),
    { castShadow: false }
  );
  flagPivot.add(flag);
  g.add(flagPivot);

  return { group: g, sockPivot, sockSegs, flagPivot };
}

// Build cute stylized anime harbor cat (calico/ginger-white) with articulated head & tail!
function createHarborCat() {
  const g = new THREE.Group();
  g.name = 'harborCat';
  const furWhite = createToonMaterial({ color: 0xfbf5ea, wet: 0.10, rim: 0.28 });
  const furGinger = createToonMaterial({ color: 0xe08d4b, wet: 0.10, rim: 0.25 });
  const furDark = createToonMaterial({ color: 0x36434a, wet: 0.10 });

  const bodyPivot = new THREE.Group();
  // Compact rounded torso
  const body = makeToonMesh(new THREE.SphereGeometry(0.19, 12, 10), furWhite, { outline: 0.011 });
  body.scale.set(0.88, 0.80, 1.48);
  body.position.y = 0.20;
  bodyPivot.add(body);
  // Ginger patch saddle
  const patch = makeToonMesh(new THREE.SphereGeometry(0.15, 10, 8), furGinger, { castShadow: false });
  patch.position.set(0.03, 0.26, -0.02);
  patch.scale.set(1.0, 0.65, 1.05);
  bodyPivot.add(patch);

  // 4 paws/legs with tiny soft rounded paw pads
  const legs = [];
  for (const [lx, lz] of [[-0.08, 0.17], [0.08, 0.17], [-0.08, -0.17], [0.08, -0.17]]) {
    const leg = makeToonMesh(new THREE.CylinderGeometry(0.04, 0.035, 0.16, 8), furWhite, { castShadow: false });
    leg.position.set(lx, 0.08, lz);
    const paw = makeToonMesh(new THREE.SphereGeometry(0.038, 6, 6), furWhite, { castShadow: false });
    paw.scale.set(1.0, 0.65, 1.25);
    paw.position.set(0, -0.068, 0.012);
    leg.add(paw);
    bodyPivot.add(leg);
    legs.push(leg);
  }

  // Articulated head pivot (looks up at camera when viewer zooms close!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.30, 0.24);
  const head = makeToonMesh(new THREE.SphereGeometry(0.138, 12, 10), furWhite, { outline: 0.010 });
  headPivot.add(head);
  // Two soft asymmetric ear-side calico blotches (no boxy helmet cap!)
  const earPatchR = makeToonMesh(new THREE.SphereGeometry(0.068, 8, 6), furDark, { castShadow: false });
  earPatchR.position.set(0.072, 0.082, 0.02);
  earPatchR.scale.set(0.85, 0.62, 0.92);
  headPivot.add(earPatchR);
  const earPatchL = makeToonMesh(new THREE.SphereGeometry(0.058, 8, 6), furGinger, { castShadow: false });
  earPatchL.position.set(-0.072, 0.086, 0.025);
  earPatchL.scale.set(0.82, 0.58, 0.85);
  headPivot.add(earPatchL);
  // Ears (one ginger, one dark calico!)
  const earL = makeToonMesh(new THREE.ConeGeometry(0.052, 0.10, 4), furGinger, { castShadow: false });
  earL.position.set(-0.078, 0.118, 0.0);
  earL.rotation.z = 0.25;
  headPivot.add(earL);
  const earR = makeToonMesh(new THREE.ConeGeometry(0.052, 0.10, 4), furDark, { castShadow: false });
  earR.position.set(0.078, 0.118, 0.0);
  earR.rotation.z = -0.25;
  headPivot.add(earR);
  // Anime eyes with bright white catchlight glints, tiny pink nose & delicate whiskers!
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e3038 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const ex of [-0.048, 0.048]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eye.position.set(ex, 0.022, 0.12);
    headPivot.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), glintMat);
    glint.position.set(ex + 0.007, 0.030, 0.138);
    headPivot.add(glint);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), new THREE.MeshBasicMaterial({ color: 0xe68888 }));
  nose.position.set(0, -0.012, 0.132);
  headPivot.add(nose);
  const whMat = new THREE.LineBasicMaterial({ color: 0x3b4d56, transparent: true, opacity: 0.72 });
  for (const side of [-1, 1]) {
    for (const wy of [-0.008, -0.024]) {
      const wg = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(side * 0.036, wy, 0.124),
        new THREE.Vector3(side * 0.12, wy + (wy < -0.015 ? -0.014 : 0.008), 0.112),
      ]);
      headPivot.add(new THREE.Line(wg, whMat));
    }
  }
  bodyPivot.add(headPivot);

  // Articulated swaying tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.24, -0.26);
  const tailCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.18, -0.14),
    new THREE.Vector3(0.06, 0.34, -0.08)
  );
  const tail = makeToonMesh(new THREE.TubeGeometry(tailCurve, 8, 0.028, 6, false), furGinger, { castShadow: false, outline: 0.008 });
  tailPivot.add(tail);
  const tailTip = makeToonMesh(new THREE.SphereGeometry(0.028, 6, 6), furGinger, { castShadow: false });
  tailTip.position.set(0.06, 0.34, -0.08);
  tailPivot.add(tailTip);
  bodyPivot.add(tailPivot);

  g.add(bodyPivot);
  return { group: g, bodyPivot, headPivot, tailPivot, legs };
}

// Build stylized anime seagull with articulated left/right wings!
function createSeagull() {
  const g = new THREE.Group();
  const whiteM = createToonMaterial({ color: 0xf7f9f7, wet: 0.22, rim: 0.28 });
  const tipM = createToonMaterial({ color: 0x718994, wet: 0.2 });
  const beakM = createToonMaterial({ color: 0xe8a038 });

  const body = makeToonMesh(new THREE.SphereGeometry(0.14, 8, 6), whiteM, { outline: 0.012 });
  body.scale.set(0.75, 0.68, 1.55);
  g.add(body);
  const head = makeToonMesh(new THREE.SphereGeometry(0.09, 8, 6), whiteM, { castShadow: false, outline: 0.01 });
  head.position.set(0, 0.10, 0.18);
  g.add(head);
  const beak = makeToonMesh(new THREE.ConeGeometry(0.024, 0.11, 5), beakM, { castShadow: false });
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.09, 0.28);
  g.add(beak);
  const legM = createToonMaterial({ color: 0xd98045 });
  for (const lx of [-0.045, 0.045]) {
    const leg = makeToonMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 4), legM, { castShadow: false });
    leg.position.set(lx, -0.09, 0.0);
    g.add(leg);
  }
  const tail = makeToonMesh(new THREE.BoxGeometry(0.14, 0.022, 0.18), whiteM, { castShadow: false });
  tail.position.set(0, 0.02, -0.25);
  g.add(tail);

  const makeWing = (side) => {
    const wp = new THREE.Group();
    wp.position.set(side * 0.08, 0.04, 0.02);
    const inner = makeToonMesh(new THREE.BoxGeometry(0.32, 0.028, 0.16), whiteM, { castShadow: false });
    inner.position.set(side * 0.16, 0, -0.02);
    wp.add(inner);
    const outer = makeToonMesh(new THREE.BoxGeometry(0.28, 0.022, 0.12), tipM, { castShadow: false });
    outer.position.set(side * 0.44, 0.01, -0.06);
    outer.rotation.y = side * -0.24;
    wp.add(outer);
    return wp;
  };
  const wingL = makeWing(-1);
  const wingR = makeWing(1);
  g.add(wingL, wingR);

  return { group: g, wingL, wingR };
}

// Assemble all harbor street props, bollards, lamps, wires, sign, buoys, skiff, cat, seagulls, and drips!
export function createHarborProps(boatData) {
  const group = new THREE.Group();
  group.name = 'harborProps';

  const ropeTex = createRopeTexture();
  const ropeMat = createToonMaterial({ map: ropeTex, wet: 0.65 });

  // 1. Matte-black cast-iron bollards along quay edges
  const bollardCoords = [
    [-4.95, 5.0], [-4.95, -0.6], [-4.95, -3.5], [-4.95, -9.8],
    [-2.8, 7.55], [0.8, 7.55],
    [-0.4, -12.6], [3.15, -12.6],
  ];
  const bollardObjs = [];
  for (const [bx, bz] of bollardCoords) {
    const b = createBollard(ropeMat);
    b.position.set(bx, bz < -12 ? WORLD.BREAKWATER_Y : WORLD.QUAY_Y, bz);
    group.add(b);
    bollardObjs.push(new THREE.Vector3(bx, bz < -12 ? WORLD.BREAKWATER_Y + 0.50 : WORLD.QUAY_Y + 0.50, bz));
  }

  // 2. Harbor Lamp Posts with circular ring shades + diagonal overhead electric wires!
  const lampDefs = [
    { x: -5.4, z: 4.8, ry: 0.0, h: 5.2 },
    { x: -5.4, z: -5.2, ry: 0.0, h: 5.2 },
    { x: 2.35, z: 12.15, ry: -Math.PI * 0.65, h: 5.4 }, // Shifted south so umbrella & cases view stays 100% open!
    { x: -10.8, z: 13.8, ry: -0.4, h: 5.2 },
  ];
  const lamps = [];
  const wirePoints = [];
  const dripOrigins = [];
  for (const ld of lampDefs) {
    const lp = createLampPost(ld.h);
    lp.group.position.set(ld.x, WORLD.QUAY_Y, ld.z);
    lp.group.rotation.y = ld.ry;
    group.add(lp.group);
    lp.group.updateMatrixWorld(true);
    wirePoints.push(lp.wireTop.clone().applyMatrix4(lp.group.matrixWorld));
    dripOrigins.push(lp.dripOrigin.clone().applyMatrix4(lp.group.matrixWorld));
    lamps.push(lp);
  }

  // Thin electric wires sagging diagonally across the sky (纤细电线斜斜穿过天空)
  const wireMat = new THREE.LineBasicMaterial({ color: 0x263844, transparent: true, opacity: 0.85 });
  const wirePairs = [[0, 1], [0, 2], [2, 3], [3, 0]];
  for (const [i, j] of wirePairs) {
    const a = wirePoints[i];
    const b = wirePoints[j];
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= 0.72 + (i + j) * 0.14;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(20));
    group.add(new THREE.Line(geo, wireMat));
  }

  // 3. Human-just-left traces: Two silver-grey instrument hard cases + clear vinyl umbrella!
  const cases = createInstrumentCases();
  cases.position.set(0.35, WORLD.QUAY_Y, 10.45);
  cases.rotation.y = -0.32;
  group.add(cases);

  const umbrella = createClearUmbrella();
  // Leaning neatly against the concrete step cheek wall, J-handle resting flush on concrete!
  umbrella.position.set(1.78, WORLD.QUAY_Y + 0.015, 10.06);
  umbrella.rotation.set(-0.24, -0.42, -0.32);
  group.add(umbrella);
  // Umbrella rim drip origin
  dripOrigins.push(new THREE.Vector3(2.22, WORLD.QUAY_Y + 0.56, 9.78));
  // Boat gunwale drip origin
  dripOrigins.push(new THREE.Vector3(-0.7, 0.78, 2.2));
  dripOrigins.push(new THREE.Vector3(-0.5, 0.80, -6.2));

  // 4. Stacked fish crates outside warehouse & along berth edge
  const exteriorCrates = [
    { x: -7.8, z: -0.6, count: 3, blue: true, ry: 0.12 },
    { x: -7.0, z: -0.9, count: 2, blue: false, ry: -0.25 },
    { x: -6.4, z: 3.1, count: 3, blue: false, ry: 0.08 },
    { x: -7.1, z: 3.4, count: 2, blue: true, ry: 0.34 },
    { x: -3.2, z: 8.6, count: 2, blue: true, ry: -0.18 },
  ];
  for (const st of exteriorCrates) {
    for (let i = 0; i < st.count; i++) {
      const c = createFishCrate(i % 2 === 1 ? !st.blue : st.blue);
      c.position.set(st.x, WORLD.QUAY_Y + i * 0.265, st.z);
      c.rotation.y = st.ry + i * 0.05;
      group.add(c);
    }
  }

  // 5. Drying fishing net rack & float-ball string (positioned cleanly in open foreground view!)
  const netRack = createDryingNetRack();
  netRack.group.position.set(-5.6, WORLD.QUAY_Y, 15.6);
  netRack.group.rotation.y = -0.35;
  group.add(netRack.group);

  // 6. Hand-crank winch & small jib crane near inner West berth (clear of lampPost[1]!)
  const crane = createWinchAndCrane();
  crane.position.set(-6.35, WORLD.QUAY_Y, -6.35);
  crane.rotation.y = 0.08;
  group.add(crane);

  // 7. Numbered mooring buoys floating in water (bob & rock sequentially on Boat 4 wake!)
  const buoys = [];
  const buoyDefs = [
    { num: '01', x: 6.2, z: -6.0, col: '#e26a3f' },   // Safely clear of Boat 4 outbound curve!
    { num: '02', x: 11.4, z: 1.5, col: '#3a8c9c' },
    { num: '03', x: 16.2, z: -9.8, col: '#e8b938' },  // Safely outside Boat 4 lighthouse turn!
    { num: '04', x: 12.6, z: 9.2, col: '#d65344' },
  ];
  for (let i = 0; i < buoyDefs.length; i++) {
    const bd = buoyDefs[i];
    const bg = new THREE.Group();
    const bMat = createToonMaterial({ map: createBuoyNumberTexture(bd.num, bd.col), wet: 0.72, specStrength: 0.4 });
    const cyl = makeToonMesh(new THREE.CylinderGeometry(0.32, 0.30, 0.62, 12), bMat, { outline: 0.015 });
    cyl.position.y = 0.08;
    bg.add(cyl);
    const dome = makeToonMesh(new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), createToonMaterial({ color: bd.col, wet: 0.7 }), { castShadow: false });
    dome.position.y = 0.39;
    bg.add(dome);
    const ring = makeToonMesh(new THREE.TorusGeometry(0.08, 0.018, 6, 10), createToonMaterial({ color: 0x3b4950 }), { castShadow: false });
    ring.position.y = 0.76;
    bg.add(ring);
    bg.position.set(bd.x, 0, bd.z);
    group.add(bg);
    buoys.push({ group: bg, basePos: new THREE.Vector3(bd.x, 0, bd.z), phase: i * 1.4, wakeAmp: 0 });
  }

  // 8. Long-handled landing net & bucket leaning flush against warehouse south wall (east of recycling bin!)
  const netTool = new THREE.Group();
  netTool.position.set(-9.65, WORLD.QUAY_Y, 1.26);
  const pole = makeToonMesh(new THREE.CylinderGeometry(0.022, 0.026, 2.25, 6), createToonMaterial({ color: 0x8f6b47 }));
  pole.position.set(0, 1.11, -0.18);
  pole.rotation.x = -0.17;
  netTool.add(pole);
  const hoop = makeToonMesh(new THREE.TorusGeometry(0.28, 0.02, 6, 14), createToonMaterial({ color: 0x455f68 }), { castShadow: false });
  hoop.position.set(0, 2.26, -0.35);
  hoop.rotation.x = Math.PI / 2 - 0.17;
  netTool.add(hoop);
  const bag = makeToonMesh(
    new THREE.ConeGeometry(0.26, 0.42, 10, 1, true),
    createToonMaterial({ map: createFishNetTexture(), color: 0x4c7e74, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide }),
    { castShadow: false }
  );
  bag.position.set(0, 2.06, -0.35);
  bag.rotation.x = Math.PI;
  netTool.add(bag);
  // Blue bucket right beside it (cleanly separated from pole!)
  const bucket = makeToonMesh(
    new THREE.CylinderGeometry(0.18, 0.14, 0.34, 10),
    createToonMaterial({ color: 0x3b86aa, wet: 0.65 }),
    { outline: 0.012 }
  );
  bucket.position.set(0.32, 0.17, 0.05);
  netTool.add(bucket);
  group.add(netTool);

  // 9. Faded harbor signboard: 汐見漁港 / 注意落水
  const signGroup = new THREE.Group();
  signGroup.name = 'harborSignboard';
  signGroup.position.set(-1.35, WORLD.QUAY_Y, 16.5);
  signGroup.rotation.y = 0.36;
  const sPostMat = createToonMaterial({ color: 0x6b564a, wet: 0.45 });
  for (const sx of [-0.62, 0.62]) {
    const sp = makeToonMesh(new THREE.CylinderGeometry(0.042, 0.046, 2.05, 6), sPostMat);
    sp.position.set(sx, 1.025, 0);
    signGroup.add(sp);
  }
  const board = makeToonMesh(
    new THREE.BoxGeometry(1.52, 1.12, 0.08),
    createToonMaterial({ map: createHarborSignTexture(), wet: 0.42, rim: 0.15 }),
    { edges: 35, edgeOpacity: 0.45 }
  );
  board.position.y = 1.62;
  signGroup.add(board);
  group.add(signGroup);

  // 10. Half-hauled inverted small wooden skiff straddling flat quay edge overlooking slipway!
  // Both chocks rest 100% flush on flat quay deck (x <= 4.0) while bow overhangs ramp dramatically!
  const skiff = createInvertedWoodenSkiff();
  skiff.position.set(2.68, WORLD.QUAY_Y, 15.05);
  skiff.rotation.set(0, -0.10, 0);
  group.add(skiff);

  // Foreground-left harbor promenade storytelling details (workbench, tarpaulin crate, safety stripes, pallet, coiled rope)
  const paintMat = new THREE.MeshBasicMaterial({ color: 0xe6ecea, transparent: true, opacity: 0.42 });
  for (let i = 0; i < 6; i++) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.14), paintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(-16.5 + i * 2.2, WORLD.QUAY_Y + 0.008, 17.8);
    group.add(dash);
  }
  // Small wooden fisherman's repair bench + blue tarpaulin-draped crate
  const benchMat = createToonMaterial({ map: createWoodTexture('#8f6f51', '#5a4330'), wet: 0.45 });
  const fBench = makeToonMesh(new THREE.BoxGeometry(1.85, 0.09, 0.72), benchMat, { edges: 35 });
  fBench.position.set(-14.2, WORLD.QUAY_Y + 0.68, 18.8);
  group.add(fBench);
  for (const [lx, lz] of [[-0.78, -0.26], [0.78, -0.26], [-0.78, 0.26], [0.78, 0.26]]) {
    const bleg = makeToonMesh(new THREE.BoxGeometry(0.08, 0.68, 0.08), benchMat);
    bleg.position.set(-14.2 + lx, WORLD.QUAY_Y + 0.34, 18.8 + lz);
    group.add(bleg);
  }
  const bCrate = createFishCrate(true);
  bCrate.position.set(-14.55, WORLD.QUAY_Y + 0.725, 18.78);
  bCrate.scale.setScalar(0.76);
  bCrate.rotation.y = 0.22;
  group.add(bCrate);
  const bRope = makeToonMesh(
    new THREE.TorusGeometry(0.16, 0.045, 6, 12),
    createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.6 }),
    { castShadow: false }
  );
  bRope.rotation.x = Math.PI / 2;
  bRope.position.set(-13.78, WORLD.QUAY_Y + 0.77, 18.82);
  group.add(bRope);
  const tarpCrate = makeToonMesh(
    new THREE.BoxGeometry(1.25, 0.74, 0.92),
    createToonMaterial({ color: 0x3f84a3, wet: 0.68, specStrength: 0.35 }),
    { outline: 0.015 }
  );
  tarpCrate.position.set(-16.8, WORLD.QUAY_Y + 0.37, 15.6);
  tarpCrate.rotation.y = 0.18;
  group.add(tarpCrate);
  // Extra weathered wooden fish crate + orange coil sitting on boarding platform corner
  const bpRope = makeToonMesh(
    new THREE.TorusGeometry(0.22, 0.06, 6, 12),
    createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.65 }),
    { castShadow: false }
  );
  bpRope.rotation.x = Math.PI / 2;
  bpRope.position.set(4.85, WORLD.PLATFORM_Y + 0.06, 10.65);
  group.add(bpRope);

  // Subtle architectural harbor micro-details: cast-iron manhole covers, drainage grate near puddle & painted berth marks!
  const manholeMat = createToonMaterial({ color: 0x455359, wet: 0.68, specStrength: 0.35 });
  for (const [mx, mz] of [[-7.2, 11.8], [-12.6, 12.2]]) {
    const mh = makeToonMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.02, 16), manholeMat, { castShadow: false });
    mh.position.set(mx, WORLD.QUAY_Y + 0.008, mz);
    group.add(mh);
    const ring = makeToonMesh(new THREE.TorusGeometry(0.32, 0.015, 4, 16), createToonMaterial({ color: 0x2b363b }), { castShadow: false });
    ring.rotation.x = Math.PI / 2;
    ring.position.set(mx, WORLD.QUAY_Y + 0.02, mz);
    group.add(ring);
  }
  // Storm drain grate nestled cleanly inside composition beside hero puddle
  const grate = makeToonMesh(new THREE.BoxGeometry(0.72, 0.02, 0.34), manholeMat, { castShadow: false });
  grate.position.set(-0.62, WORLD.QUAY_Y + 0.009, 11.75);
  group.add(grate);
  for (let gi = -2; gi <= 2; gi++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.022, 0.26),
      new THREE.MeshBasicMaterial({ color: 0x1e282e })
    );
    bar.position.set(-0.62 + gi * 0.13, WORLD.QUAY_Y + 0.012, 11.75);
    group.add(bar);
  }
  // Stenciled white berth numbers on concrete apron
  const berthLabels = [['1', -5.9, 2.2], ['2', -5.9, -6.2], ['3', -1.8, 8.2]];
  for (const [label, bx, bz] of berthLabels) {
    const lc = document.createElement('canvas');
    lc.width = 96; lc.height = 96;
    const lctx = lc.getContext('2d');
    lctx.clearRect(0, 0, 96, 96);
    lctx.strokeStyle = 'rgba(232,240,238,0.52)';
    lctx.lineWidth = 5;
    lctx.beginPath(); lctx.arc(48, 48, 36, 0, Math.PI * 2); lctx.stroke();
    lctx.fillStyle = 'rgba(232,240,238,0.55)';
    lctx.font = '700 44px Consolas, monospace';
    lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
    lctx.fillText(label, 48, 50);
    const lTex = new THREE.CanvasTexture(lc);
    lTex.colorSpace = THREE.SRGBColorSpace;
    const lMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: lTex, transparent: true, depthWrite: false })
    );
    lMesh.rotation.x = -Math.PI / 2;
    lMesh.position.set(bx, WORLD.QUAY_Y + 0.009, bz);
    group.add(lMesh);
  }
  const palletMat = createToonMaterial({ map: createWoodTexture('#967a5c', '#5f4b37'), wet: 0.48 });
  const pallet = makeToonMesh(new THREE.BoxGeometry(1.55, 0.14, 1.2), palletMat, { edges: 35 });
  pallet.position.set(-8.6, WORLD.QUAY_Y + 0.07, 17.2);
  pallet.rotation.y = 0.24;
  group.add(pallet);
  const pCrate1 = createFishCrate(true);
  pCrate1.position.set(-8.9, WORLD.QUAY_Y + 0.14, 17.1);
  pCrate1.rotation.y = 0.12;
  group.add(pCrate1);
  const pCrate2 = createFishCrate(false);
  pCrate2.position.set(-8.2, WORLD.QUAY_Y + 0.14, 17.35);
  pCrate2.rotation.y = -0.35;
  group.add(pCrate2);
  const spareRope = makeToonMesh(
    new THREE.TorusGeometry(0.32, 0.095, 7, 14),
    createToonMaterial({ color: PALETTE.ropeOrange, wet: 0.58 }),
    { outline: 0.012 }
  );
  spareRope.rotation.x = Math.PI / 2;
  spareRope.position.set(-7.1, WORLD.QUAY_Y + 0.095, 16.5);
  group.add(spareRope);
  // Harbor electrical utility box near waiting room south-west corner
  const utilBox = makeToonMesh(
    new THREE.BoxGeometry(0.75, 1.38, 0.48),
    createToonMaterial({ color: 0xaab9bb, wet: 0.48 }),
    { edges: 35 }
  );
  utilBox.position.set(-18.2, WORLD.QUAY_Y + 0.69, 9.6);
  group.add(utilBox);
  const utilBolt = makeToonMesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.04),
    createToonMaterial({ color: PALETTE.hazardYellow, wet: 0.4 }),
    { castShadow: false }
  );
  utilBolt.position.set(-18.2, WORLD.QUAY_Y + 0.95, 9.85);
  group.add(utilBolt);
  // Spare weathered blue drum & wooden dock bollard stoppers along promenade
  const drum = makeToonMesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.88, 12),
    createToonMaterial({ color: 0x3b7699, wet: 0.6 }),
    { outline: 0.014 }
  );
  drum.position.set(-14.6, WORLD.QUAY_Y + 0.44, 15.6);
  group.add(drum);
  const drum2 = makeToonMesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.88, 12),
    createToonMaterial({ color: 0x7c8e90, wet: 0.55 }),
    { outline: 0.014 }
  );
  drum2.position.set(-15.35, WORLD.QUAY_Y + 0.44, 15.95);
  group.add(drum2);

  // 11. Windsock & small flag mast near outer foreground corner
  const windsock = createWindsockAndFlag();
  windsock.group.position.set(2.85, WORLD.QUAY_Y, 18.6);
  windsock.group.rotation.y = -0.35;
  group.add(windsock.group);

  // Secondary tiny pennant on breakwater parapet near lighthouse
  const bwFlag = createWindsockAndFlag();
  bwFlag.group.position.set(0.5, WORLD.BREAKWATER_Y, -15.0);
  bwFlag.group.scale.setScalar(0.68);
  group.add(bwFlag.group);

  // 12. Harbor Cat nestled clearly inside skiff arch facing viewer!
  const cat = createHarborCat();
  const catHome = new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32);
  cat.group.position.copy(catHome);
  cat.group.rotation.y = 0.18;
  group.add(cat.group);

  // 3 distinct collision-free quay strolling routes (exit & return cleanly through the lifted +Z front skiff arch between both chocks!)
  const catRoutes = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.38, WORLD.QUAY_Y, 16.95),
      new THREE.Vector3(1.45, WORLD.QUAY_Y, 17.65),
      new THREE.Vector3(0.25, WORLD.QUAY_Y, 16.65),
      new THREE.Vector3(0.15, WORLD.QUAY_Y, 14.35),
      new THREE.Vector3(0.75, WORLD.QUAY_Y, 12.15),
      new THREE.Vector3(-0.65, WORLD.QUAY_Y, 12.85),
      new THREE.Vector3(-0.40, WORLD.QUAY_Y, 14.95),
      new THREE.Vector3(0.18, WORLD.QUAY_Y, 16.70),
      new THREE.Vector3(1.45, WORLD.QUAY_Y, 17.65),
      new THREE.Vector3(2.38, WORLD.QUAY_Y, 16.95),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.36, WORLD.QUAY_Y, 17.05),
      new THREE.Vector3(0.95, WORLD.QUAY_Y, 18.45),
      new THREE.Vector3(-2.55, WORLD.QUAY_Y, 18.45),
      new THREE.Vector3(-3.75, WORLD.QUAY_Y, 14.20),
      new THREE.Vector3(-0.95, WORLD.QUAY_Y, 13.75),
      new THREE.Vector3(0.15, WORLD.QUAY_Y, 15.30),
      new THREE.Vector3(0.25, WORLD.QUAY_Y, 17.10),
      new THREE.Vector3(1.50, WORLD.QUAY_Y, 17.80),
      new THREE.Vector3(2.38, WORLD.QUAY_Y, 16.95),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.38, WORLD.QUAY_Y, 16.95),
      new THREE.Vector3(1.35, WORLD.QUAY_Y, 17.65),
      new THREE.Vector3(0.20, WORLD.QUAY_Y, 16.45),
      new THREE.Vector3(-0.25, WORLD.QUAY_Y, 13.85),
      new THREE.Vector3(-2.65, WORLD.QUAY_Y, 13.20),
      new THREE.Vector3(-6.15, WORLD.QUAY_Y, 9.55),
      new THREE.Vector3(-3.75, WORLD.QUAY_Y, 10.95),
      new THREE.Vector3(-2.05, WORLD.QUAY_Y, 12.85),
      new THREE.Vector3(-0.05, WORLD.QUAY_Y, 14.25),
      new THREE.Vector3(0.22, WORLD.QUAY_Y, 16.55),
      new THREE.Vector3(1.45, WORLD.QUAY_Y, 17.65),
      new THREE.Vector3(2.38, WORLD.QUAY_Y, 16.95),
      new THREE.Vector3(2.51, WORLD.QUAY_Y, 15.72),
      new THREE.Vector3(2.62, WORLD.QUAY_Y, 15.32),
    ]),
  ];

  // 13. Flock of 9 Seagulls (5 soaring + 3 perched + 1 floating on harbor water!)
  const gulls = [];
  const perchedAnchors = [
    new THREE.Vector3(0.8, WORLD.QUAY_Y + 0.54, 7.55),          // 0: Foreground quay bollard (Shot 3!)
    new THREE.Vector3(-1.65, 2.38, -5.63),                      // 1: Boat 2 roof railing (synced live to boat bob!)
    new THREE.Vector3(4.5, WORLD.BREAKWATER_Y + 0.88, -15.0),   // 2: Breakwater parapet
    new THREE.Vector3(13.2, 0.0, 4.5),                          // 3: Floating gently on open harbor water
  ];
  const gullRipGeo = new THREE.RingGeometry(0.18, 0.235, 20);
  gullRipGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 9; i++) {
    const sg = createSeagull();
    group.add(sg.group);
    const isPerched = i < 4;
    const isWaterGull = i === 3;
    let waterRip = null;
    if (isWaterGull) {
      const rMat = new THREE.MeshBasicMaterial({ color: 0xf4fbfc, transparent: true, opacity: 0.48, depthWrite: false });
      waterRip = new THREE.Mesh(gullRipGeo, rMat);
      waterRip.position.set(perchedAnchors[i].x, 0.025, perchedAnchors[i].z);
      group.add(waterRip);
    }
    gulls.push({
      ...sg,
      isPerched,
      isWaterGull,
      waterRip,
      perchPos: isPerched ? perchedAnchors[i].clone() : null,
      flightFactor: isPerched ? 0 : 1, // 0 = perched/floating folded wings, 1 = soaring
      orbitCenter: new THREE.Vector3(i % 2 === 0 ? 4.0 : -1.0, 5.2 + (i % 4) * 1.4, i % 3 === 0 ? -3.0 : 2.0),
      orbitRX: 6.5 + (i % 3) * 3.8,
      orbitRZ: 5.5 + (i % 4) * 3.2,
      speed: 0.34 + (i % 5) * 0.08,
      phase: i * 1.15,
    });
  }

  // 14. Animated falling water drips + concentric impact ripples on landing surface!
  const ripGeo = new THREE.RingGeometry(0.08, 0.125, 18);
  ripGeo.rotateX(-Math.PI / 2);
  const drips = dripOrigins.map((origin, i) => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff8d6, transparent: true, opacity: 0.85 })
    );
    m.scale.set(0.75, 1.45, 0.75);
    group.add(m);
    const ripMat = new THREE.MeshBasicMaterial({ color: 0xf4fbfc, transparent: true, opacity: 0.0, depthWrite: false });
    const rip = new THREE.Mesh(ripGeo, ripMat);
    const landY = origin.x > -4.4 && origin.z < 7.0 ? 0.022 : WORLD.QUAY_Y + 0.018;
    rip.position.set(origin.x, landY, origin.z);
    group.add(rip);
    return { mesh: m, rip, ripMat, origin, landY, phase: i * 0.67, speed: 0.52 + (i % 3) * 0.14 };
  });

  return {
    group,
    lamps,
    netRack,
    buoys,
    windsock,
    bwFlag,
    cat: { ...cat, home: catHome, routes: catRoutes },
    gulls,
    drips,
  };
}
