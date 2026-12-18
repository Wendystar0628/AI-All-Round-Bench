import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, outlined, GRAD_SOFT, GRAD_MID, GRAD_HARD } from './materials.js';
import {
  warningStripeTexture, roughConcreteTexture, woodTexture, roofTileTexture,
  rustTexture, portSignTexture, buoyNumberTexture, grassTexture, softCircleTexture
} from './textures.js';
import { makeCloth, waveCloth, makePennant, wavePennant } from './cloth.js';
import { gustState, gustDelay, lighthouseOn, wakeRock } from './env.js';
import { rng, TAU, clamp, lerp } from './util.js';

// ---------------------------------------------------------------------------
// Dock furniture and structures: steps, platform, striped curbs, slipway,
// bollards + ropes, tetrapods, lighthouse, lamp posts + wires + flags,
// hill trees & houses, windsock, pennants, signboard, winch & davit, buoys.
// ---------------------------------------------------------------------------

function tclone(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function createDock(scene, water) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(777);
  const updaters = [];
  const dripEmitters = [];
  const perchPoints = [];

  const texRough = roughConcreteTexture(59);
  const texStripe = warningStripeTexture(41);
  const texWood = woodTexture(51);
  const texRoof = roofTileTexture(61);
  const texRust = rustTexture(71);

  const concreteMat = toon({ map: tclone(texRough, 2, 2), grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 50 } });
  const stripeMat = toon({ map: tclone(texStripe, 6, 1), grad: GRAD_SOFT, wet: { specStrength: 0.3, shininess: 40 } });
  const ironMat = toon({ color: 0x3a3f42, grad: GRAD_MID, wet: { specStrength: 0.08, shininess: 20, rimStrength: 0.08 } });
  const rustMat = toon({ map: tclone(texRust, 1, 1), color: 0x6e6a64, grad: GRAD_MID });
  const ropeMat = toon({ color: 0xffffff, grad: GRAD_SOFT, vertexColors: true });

  // =====================================================
  // Steps + boarding platform (near x[3,6.5], z=6 edge)
  // =====================================================
  const stepW = L.stepX1 - L.stepX0;
  for (let i = 0; i < 4; i++) {
    const topY = L.quayY - 0.28 * (i + 1);
    const z0 = L.southQuayZ - 0.5 * (i + 1);
    const h = topY - L.seabedY;
    const st = new THREE.Mesh(new THREE.BoxGeometry(stepW, h, 0.5), concreteMat);
    st.position.set((L.stepX0 + L.stepX1) / 2, L.seabedY + h / 2, z0 + 0.25);
    st.castShadow = true;
    st.receiveShadow = true;
    group.add(st);
    if (i === 0) addOutline(st, 0.025);
    // stripe nosing on each step edge
    const nose = new THREE.Mesh(new THREE.BoxGeometry(stepW, 0.1, 0.06), stripeMat);
    nose.position.set((L.stepX0 + L.stepX1) / 2, topY - 0.05, z0 - 0.02);
    group.add(nose);
  }
  // boarding platform beside the steps
  const platH = L.platformY - L.seabedY;
  const plat = new THREE.Mesh(new THREE.BoxGeometry(2.7, platH, 2.2), concreteMat);
  plat.position.set(8.0, L.seabedY + platH / 2, 4.9);
  plat.castShadow = true;
  plat.receiveShadow = true;
  group.add(plat);
  addOutline(plat, 0.025);
  const platStripe = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 0.06), stripeMat);
  platStripe.position.set(8.0, L.platformY - 0.06, 3.82);
  group.add(platStripe);
  // T-cleats on the platform
  for (const cx of [7.3, 8.7]) {
    const cleat = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 8), ironMat);
    stem.position.y = 0.09;
    cleat.add(stem);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8), ironMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 0.19;
    cleat.add(bar);
    cleat.position.set(cx, L.platformY, 4.4);
    group.add(cleat);
  }

  // =====================================================
  // Warning-stripe bands along the quay wall top edges
  // =====================================================
  function stripeBand(x0, x1, z, ry) {
    const len = Math.abs(x1 - x0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.34, 0.05), toon({ map: tclone(texStripe, len / 2.2, 1), grad: GRAD_SOFT }));
    m.position.set((x0 + x1) / 2, L.quayY - 0.19, z);
    m.rotation.y = ry;
    group.add(m);
  }
  // south quay north wall (z=6), broken at slipway and steps
  stripeBand(-24, L.slipX0 - 0.2, 5.97, 0);
  stripeBand(L.slipX1 + 0.2, L.stepX0 - 0.2, 5.97, 0);
  stripeBand(L.stepX1 + 0.2, 13, 5.97, 0);
  // east quay west wall (x=13)
  const ew = new THREE.Mesh(new THREE.BoxGeometry(21.6, 0.34, 0.05), toon({ map: tclone(texStripe, 10, 1), grad: GRAD_SOFT }));
  ew.position.set(12.97, L.quayY - 0.19, -5.2);
  ew.rotation.y = Math.PI / 2;
  group.add(ew);

  // =====================================================
  // Slipway ramp (draped over the quay edge into the water)
  // =====================================================
  const rampLen = 3.6;
  const rampAngle = 0.52;
  const rampMat = toon({ map: tclone(texRough, 2, 2), color: 0xa8b0ac, grad: GRAD_MID, wet: { specStrength: 0.45, shininess: 55 } });
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(L.slipX1 - L.slipX0, 0.3, rampLen), rampMat);
  ramp.position.set((L.slipX0 + L.slipX1) / 2, 0.5, 5.3);
  ramp.rotation.x = -rampAngle;
  ramp.castShadow = true;
  ramp.receiveShadow = true;
  group.add(ramp);
  addOutline(ramp, 0.025);
  // ramp side skirts down to the seabed
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.5, rampLen), rampMat);
    skirt.position.set((L.slipX0 + L.slipX1) / 2 + s * ((L.slipX1 - L.slipX0) / 2 - 0.12), -2.2, 5.3);
    skirt.rotation.x = -rampAngle;
    group.add(skirt);
  }
  // ramp side curbs
  for (const s of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, rampLen), rampMat);
    curb.position.set((L.slipX0 + L.slipX1) / 2 + s * ((L.slipX1 - L.slipX0) / 2 - 0.09), 0.68, 5.3);
    curb.rotation.x = -rampAngle;
    group.add(curb);
  }
  // stripe band across the ramp near its top
  const rampStripe = new THREE.Mesh(new THREE.BoxGeometry(L.slipX1 - L.slipX0, 0.06, 0.5), stripeMat);
  rampStripe.position.set((L.slipX0 + L.slipX1) / 2, 1.24, 6.45);
  rampStripe.rotation.x = -rampAngle;
  group.add(rampStripe);

  // =====================================================
  // Bollards + ropes
  // =====================================================
  const bollardProfile = [
    [0.001, 0], [0.20, 0], [0.20, 0.07], [0.13, 0.13], [0.105, 0.30],
    [0.115, 0.44], [0.165, 0.50], [0.165, 0.58], [0.10, 0.63], [0.001, 0.64]
  ].map(p => new THREE.Vector2(p[0], p[1]));
  const bollardGeo = new THREE.LatheGeometry(bollardProfile, 14);
  const bollards = [];
  function addBollard(x, z, ry = 0) {
    const b = new THREE.Mesh(bollardGeo, ironMat);
    b.position.set(x, L.quayY, z);
    b.rotation.y = ry;
    b.castShadow = true;
    group.add(b);
    addOutline(b, 0.02, 0x1a1e20);
    bollards.push({ x, z, top: new THREE.Vector3(x, L.quayY + 0.64, z) });
    return b;
  }
  // south quay edge (z = 6.6)
  for (const x of [-18, -14, -2, 0.5, 10.5]) addBollard(x, 6.6);
  // east quay edge (x = 13.55, on the quay top behind the wall face)
  for (const z of [4, 0, -4, -8, -12, -15]) addBollard(13.55, z);
  perchPoints.push({ pos: new THREE.Vector3(13.55, L.quayY + 0.66, 4), kind: 'bollard' });
  perchPoints.push({ pos: new THREE.Vector3(-2, L.quayY + 0.66, 6.6), kind: 'bollard' });

  // rope with two-tone vertex colors (dark below waterline)
  function makeRope(pts, radius = 0.034, sag = 0.25) {
    const curvePts = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const u = s / segs;
        const p = new THREE.Vector3().lerpVectors(a, b, u);
        p.y -= Math.sin(u * Math.PI) * sag;
        curvePts.push(p);
      }
    }
    curvePts.push(pts[pts.length - 1].clone());
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const geo = new THREE.TubeGeometry(curve, curvePts.length * 2, radius, 5, false);
    // vertex colors: orange above water, dark below
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cAbove = new THREE.Color(0xc06a40);
    const cBelow = new THREE.Color(0x5a4438);
    const wp = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      wp.fromBufferAttribute(pos, i);
      const c = wp.y < 0.05 ? cBelow : cAbove;
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const m = new THREE.Mesh(geo, ropeMat);
    m.castShadow = true;
    return m;
  }
  // rope wraps around a bollard
  function ropeWrap(x, z, y0 = 0.18) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.016, 6, 12), toon({ color: 0xb05e38, grad: GRAD_SOFT }));
      t.rotation.x = Math.PI / 2 + (i - 1) * 0.12;
      t.position.y = y0 + i * 0.06;
      g.add(t);
    }
    g.position.set(x, L.quayY, z);
    group.add(g);
  }
  // mooring ropes from east-quay bollards toward the berths (boats defined in boats.js)
  const ropePivots = [];
  const berthRopeZ = [4, 0, -4, -8, -12];
  const boatCleatZ = [3.2, -1.6, -6.4, -11.2, -13.6];
  berthRopeZ.forEach((z, i) => {
    ropeWrap(13.55, z);
    const from = new THREE.Vector3(13.55, L.quayY + 0.5, z);
    const to = new THREE.Vector3(12.68, 0.56, boatCleatZ[i]);
    const rope = makeRope([from, to], 0.032, 0.14);
    const pivot = new THREE.Group();
    pivot.position.copy(from);
    rope.position.sub(from);
    pivot.add(rope);
    group.add(pivot);
    ropePivots.push({ pivot, phase: i * 1.7 });
  });
  // spare ropes hanging into the water
  for (const [x, z] of [[-2, 6.6], [0.5, 6.6]]) {
    ropeWrap(x, z, 0.22);
    const rope = makeRope([
      new THREE.Vector3(x, L.quayY + 0.55, z),
      new THREE.Vector3(x + 0.1, 1.0, z - 0.5),
      new THREE.Vector3(x + 0.15, 0.1, z - 0.85),
      new THREE.Vector3(x + 0.2, -0.9, z - 0.95)
    ], 0.045, 0.05);
    group.add(rope);
    // small float at the end
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), toon({ color: 0xe8e0d0, grad: GRAD_SOFT }));
    fl.position.set(x + 0.2, -0.85, z - 0.95);
    group.add(fl);
  }
  // coiled rope on the quay
  for (const [x, z] of [[-13.2, 7.4], [11.6, -13.4]]) {
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.03, 0.04, 6, 14), toon({ color: 0xb05e38, grad: GRAD_SOFT }));
      t.rotation.x = Math.PI / 2;
      t.position.set(x, L.quayY + 0.05 + i * 0.055, z);
      group.add(t);
    }
  }

  // =====================================================
  // Tetrapods
  // =====================================================
  const tetraMat = toon({ map: tclone(texRough, 1, 1), color: 0xcfd4d0, grad: GRAD_MID, wet: { specStrength: 0.3, shininess: 40 } });
  function makeTetrapod(scale) {
    const g = new THREE.Group();
    const legGeo = new THREE.CapsuleGeometry(0.24, 0.45, 4, 8);
    const dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
    for (const d of dirs) {
      const leg = new THREE.Mesh(legGeo, tetraMat);
      const v = new THREE.Vector3(d[0], d[1], d[2]).normalize();
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      leg.position.copy(v).multiplyScalar(0.34);
      leg.castShadow = true;
      g.add(leg);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), tetraMat);
    g.add(core);
    g.scale.setScalar(scale);
    return g;
  }
  const tetraSpots = [
    [-20, -19.5, 1.5], [-17.3, -21, 1.3], [-22, -16.3, 1.4],
    [-2, -19.3, 1.4], [2.5, -19.4, 1.5], [7, -19.2, 1.3], [11, -19.1, 1.2],
    [-12.5, 2.8, 1.3], [-4.2, 2.2, 1.15]
  ];
  for (const [x, z, s] of tetraSpots) {
    const t = makeTetrapod(s);
    t.position.set(x, -0.05 + rand() * 0.1, z);
    t.rotation.set((rand() - 0.5) * 0.5, rand() * TAU, (rand() - 0.5) * 0.5);
    group.add(t);
    addOutline(t, 0.02, 0x8a9490);
    if (water && water.addFoam) water.addFoam(x, z, 1.6 * s, 1.3 * s, rand() * TAU, 1.3);
  }

  // =====================================================
  // Lighthouse at the breakwater tip
  // =====================================================
  const lighthouse = new THREE.Group();
  lighthouse.position.set(L.lighthouse.x, L.bwTop, L.lighthouse.z);
  const lhWhite = toon({ color: 0xf2f2ec, grad: GRAD_SOFT, wet: { specStrength: 0.3, shininess: 40 } });
  const lhRed = toon({ color: 0xc94f3d, grad: GRAD_SOFT, wet: { specStrength: 0.3, shininess: 40 } });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.85, 0.28, 16), concreteMat);
  plinth.position.y = 0.14;
  lighthouse.add(plinth);
  addOutline(plinth, 0.02);
  let ly = 0.28;
  const segH = 0.46;
  for (let i = 0; i < 5; i++) {
    const r0 = 0.52 - i * 0.035;
    const r1 = 0.52 - (i + 1) * 0.035;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, segH, 16), i % 2 === 0 ? lhWhite : lhRed);
    seg.position.y = ly + segH / 2;
    seg.castShadow = true;
    lighthouse.add(seg);
    addOutline(seg, 0.018);
    ly += segH;
  }
  // gallery deck + railing
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 16), ironMat);
  deck.position.y = ly + 0.04;
  lighthouse.add(deck);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 20), ironMat);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = ly + 0.34;
  lighthouse.add(rail);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), ironMat);
    post.position.set(Math.cos(a) * 0.42, ly + 0.19, Math.sin(a) * 0.42);
    lighthouse.add(post);
  }
  // lamp room
  const lampGlassMat = new THREE.MeshBasicMaterial({ color: 0xbfe0e4, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.36, 12, 1, true), lampGlassMat);
  lampRoom.position.y = ly + 0.26;
  lighthouse.add(lampRoom);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), lampMat);
  lampBulb.position.y = ly + 0.26;
  lighthouse.add(lampBulb);
  const glowTex = softCircleTexture('255,240,200');
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  lampGlow.scale.set(2.6, 2.6, 1);
  lampGlow.position.y = ly + 0.26;
  lighthouse.add(lampGlow);
  // roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.3, 12), lhRed);
  roof.position.y = ly + 0.59;
  lighthouse.add(roof);
  addOutline(roof, 0.015);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), ironMat);
  ball.position.y = ly + 0.78;
  lighthouse.add(ball);
  // door
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.05), toon({ color: 0x3a4a52, grad: GRAD_MID }));
  door.position.set(0, 0.45, 0.47);
  lighthouse.add(door);
  group.add(lighthouse);
  // breakwater top dressing: bollards, coiled rope, a small puddle
  {
    const bwBollardGeo = bollardGeo;
    for (const bx of [1.5, 8.5]) {
      const b = new THREE.Mesh(bwBollardGeo, ironMat);
      b.position.set(bx, L.bwTop, -17.4);
      b.castShadow = true;
      group.add(b);
      addOutline(b, 0.02, 0x1a1e20);
    }
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.22 - i * 0.03, 0.035, 6, 14), toon({ color: 0x9a7050, grad: GRAD_SOFT }));
      t.rotation.x = Math.PI / 2;
      t.position.set(5.5, L.bwTop + 0.05 + i * 0.05, -17.0);
      group.add(t);
    }
    const bwPuddle = new THREE.Mesh(new THREE.CircleGeometry(0.7, 14), new THREE.MeshBasicMaterial({ color: 0x6a8a90, transparent: true, opacity: 0.35, depthWrite: false }));
    bwPuddle.rotation.x = -Math.PI / 2;
    bwPuddle.scale.y = 0.6;
    bwPuddle.position.set(3.2, L.bwTop + 0.01, -17.1);
    bwPuddle.renderOrder = 6;
    group.add(bwPuddle);
  }
  // light beam cone (visible only when lamp is on)
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.5, 6, 12, 1, true), beamMat);
  beam.rotation.z = Math.PI / 2;
  beam.position.set(3.1, ly + 0.26, 0);
  lighthouse.add(beam);
  dripEmitters.push({ pos: new THREE.Vector3(L.lighthouse.x + 0.4, L.bwTop + ly + 0.1, L.lighthouse.z), rate: 0.22, phase: 0.4 });

  // =====================================================
  // Lamp posts + wires + flags
  // =====================================================
  const poleMat = toon({ color: 0x3d4f49, grad: GRAD_MID, wet: { specStrength: 0.25, shininess: 30 } });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
  const lampTops = [];
  const flagCloths = [];
  L.lampPosts.forEach((p, idx) => {
    const g = new THREE.Group();
    g.position.set(p.x, L.quayY, p.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.3, 10), poleMat);
    base.position.y = 0.15;
    g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 4.4, 10), poleMat);
    pole.position.y = 2.5;
    pole.castShadow = true;
    g.add(pole);
    addOutline(pole, 0.015);
    // ring-shaped lamp shade
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.075, 8, 18), poleMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 4.72;
    g.add(ring);
    addOutline(ring, 0.012);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.23, 16), lampGlowMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 4.70;
    g.add(disc);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.16, 12), poleMat);
    cap.position.y = 4.92;
    g.add(cap);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff0c8, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(1.1, 1.1, 1);
    glow.position.y = 4.68;
    g.add(glow);
    // rain beads clustered on the ring lamp shade (warm glints)
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
    for (let bi = 0; bi < 8; bi++) {
      const a = (bi / 8) * TAU + 0.3;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012 + rand() * 0.008, 5, 4), beadMat);
      bead.position.set(Math.cos(a) * 0.27, 4.66 + rand() * 0.03, Math.sin(a) * 0.27);
      g.add(bead);
    }
    group.add(g);
    lampTops.push(new THREE.Vector3(p.x, L.quayY + 4.7, p.z));
    dripEmitters.push({ pos: new THREE.Vector3(p.x + 0.24, L.quayY + 4.66, p.z), rate: 0.3, phase: idx * 0.37 });
    // small flag on some posts
    if (idx !== 1) {
      const flagMat = toon({ color: idx === 0 ? 0xc94f3d : 0xe8c33c, grad: GRAD_SOFT, side: THREE.DoubleSide });
      const flag = makeCloth(0.62, 0.36, 6, 4, flagMat);
      flag.position.set(p.x + 0.06, L.quayY + 4.15, p.z);
      flag.rotation.y = -0.5;
      group.add(flag);
      flagCloths.push({ mesh: flag, phase: idx * 2.1, x: p.x, z: p.z });
    }
  });
  // wires slung between lamp tops
  function addWire(a, b, sag) {
    const mid = new THREE.Vector3().lerpVectors(a, b, 0.5);
    mid.y -= sag;
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    const geo = new THREE.TubeGeometry(curve, 24, 0.014, 4, false);
    const m = new THREE.Mesh(geo, flat(0x2e3a3c));
    group.add(m);
  }
  addWire(lampTops[0], lampTops[1], 0.9);
  addWire(lampTops[0], lampTops[2], 0.7);
  addWire(lampTops[1], new THREE.Vector3(-19.5, L.quayY + 5.4, 15.2), 0.6); // to warehouse roof corner

  // =====================================================
  // Hill: trees + houses
  // =====================================================
  const moundC = { x: 18.2, y: 1.2, z: -21.2, rx: 7.0, ry: 4.6, rz: 3.6 };
  function moundY(x, z) {
    const dx = (x - moundC.x) / moundC.rx;
    const dz = (z - moundC.z) / moundC.rz;
    const q = 1 - dx * dx - dz * dz;
    return q <= 0 ? L.quayY : moundC.y + moundC.ry * Math.sqrt(q);
  }
  const trunkMat = toon({ color: 0x7a5f42, grad: GRAD_MID });
  const leafMats = [
    toon({ color: 0x7fb36a, grad: GRAD_SOFT }),
    toon({ color: 0x8fc47a, grad: GRAD_SOFT }),
    toon({ color: 0x6aa05e, grad: GRAD_SOFT })
  ];
  const treeSways = [];
  function addTree(x, z, s = 1) {
    const y = moundY(x, z);
    const g = new THREE.Group();
    g.position.set(x, y - 0.1, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.55 * s, 6), trunkMat);
    trunk.position.y = 0.27 * s;
    trunk.castShadow = true;
    g.add(trunk);
    const canopy = new THREE.Group();
    canopy.position.y = 0.55 * s;
    const n = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < n; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry((0.42 + rand() * 0.22) * s, 1), leafMats[Math.floor(rand() * 3)]);
      blob.position.set((rand() - 0.5) * 0.5 * s, (0.25 + rand() * 0.3) * s, (rand() - 0.5) * 0.5 * s);
      blob.scale.y = 0.82;
      blob.castShadow = true;
      canopy.add(blob);
      addOutline(blob, 0.02, 0x3d5a4a);
    }
    g.add(canopy);
    group.add(g);
    treeSways.push({ canopy, phase: rand() * TAU, x, z, amp: 0.05 + rand() * 0.04 });
  }
  const treeSpots = [[15.2, -19.6, 1.1], [17.5, -23, 1.2], [20.5, -19.3, 1.0], [22.3, -21.5, 1.15],
    [14.6, -22.3, 0.95], [19.2, -20.2, 0.9], [21.8, -23.2, 1.05], [16.3, -21.4, 0.85], [23, -19.8, 0.9],
    [14.2, -20.2, 0.8], [18.4, -18.9, 0.75], [22.6, -20.6, 0.85]];
  for (const [x, z, s] of treeSpots) addTree(x, z, s);

  // rock outcrops on the hill
  const rockMatHill = toon({ color: 0x9aa08e, grad: GRAD_MID });
  for (const [x, z, s] of [[14.8, -19.2, 0.5], [19.8, -23.4, 0.6], [22.8, -22.4, 0.45], [16.9, -22.6, 0.4]]) {
    const y = moundY(x, z);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMatHill);
    rock.position.set(x, y - 0.1, z);
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    rock.scale.y = 0.7;
    rock.castShadow = true;
    group.add(rock);
  }

  const wallMatCream = toon({ color: 0xe8e0cc, grad: GRAD_SOFT });
  const windowMat = toon({ color: 0x5a7a88, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 80 } });
  function addHouse(x, z, ry, s = 1) {
    const y = moundY(x, z);
    const g = new THREE.Group();
    g.position.set(x, y - 0.15, z);
    g.rotation.y = ry;
    g.scale.setScalar(s);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.15, 1.35), wallMatCream);
    body.position.y = 0.575;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addOutline(body, 0.025, 0x6a5f4a);
    // gable roof from two slanted slabs
    const roofMat = toon({ map: tclone(texRoof, 2, 1), grad: GRAD_MID });
    const rl = 1.05;
    for (const sgn of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.08, rl), roofMat);
      slab.position.set(0, 1.15 + 0.28, sgn * 0.33);
      slab.rotation.x = sgn * 0.62;
      slab.castShadow = true;
      g.add(slab);
      addOutline(slab, 0.02, 0x3a4a52);
    }
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.09, 0.12), roofMat);
    ridge.position.y = 1.15 + 0.52;
    g.add(ridge);
    // windows + door
    for (const wx of [-0.45, 0.45]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.04), windowMat);
      win.position.set(wx, 0.72, 0.69);
      g.add(win);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.03), flat(0xf4f0e4));
      frame.position.set(wx, 0.72, 0.675);
      g.add(frame);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.04), toon({ color: 0x6a4a3a, grad: GRAD_MID }));
    door.position.set(0, 0.28, 0.69);
    g.add(door);
    // chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), toon({ color: 0x9a8a7a, grad: GRAD_MID }));
    chim.position.set(0.55, 1.75, -0.2);
    g.add(chim);
    group.add(g);
  }
  addHouse(16.8, -20.6, 0.5, 1.25);
  addHouse(20.3, -22.3, -0.3, 1.1);
  addHouse(21.6, -19.6, 0.9, 1.0);

  // =====================================================
  // Windsock + pennant string
  // =====================================================
  const windsock = new THREE.Group();
  windsock.position.set(14.6, L.quayY, -16.8);
  const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8), poleMat);
  wsPole.position.y = 1.7;
  wsPole.castShadow = true;
  windsock.add(wsPole);
  addOutline(wsPole, 0.012);
  const sockPivot = new THREE.Group();
  sockPivot.position.y = 3.35;
  const sockSegs = [];
  const sockOrange = toon({ color: 0xe07a3a, grad: GRAD_SOFT, side: THREE.DoubleSide });
  const sockWhite = toon({ color: 0xf0ece0, grad: GRAD_SOFT, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const r0 = 0.16 - i * 0.028;
    const r1 = 0.16 - (i + 1) * 0.028;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 0.3, 10, 1, true), i % 2 === 0 ? sockOrange : sockWhite);
    seg.rotation.z = Math.PI / 2;
    seg.position.x = 0.17 + i * 0.3;
    sockPivot.add(seg);
    sockSegs.push(seg);
  }
  const sockRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 12), ironMat);
  sockRing.rotation.y = Math.PI / 2;
  sockPivot.add(sockRing);
  windsock.add(sockPivot);
  group.add(windsock);

  // pennant string from lamp post 0 to the warehouse corner
  const pennantA = new THREE.Vector3(10, L.quayY + 5.5, 7.5);
  const pennantB = new THREE.Vector3(-9.8, L.quayY + 5.2, 15.1);
  {
    const mid = new THREE.Vector3().lerpVectors(pennantA, pennantB, 0.5);
    mid.y -= 0.55;
    const curve = new THREE.CatmullRomCurve3([pennantA, mid, pennantB]);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.012, 4, false), flat(0x4a4a44));
    group.add(line);
    const pennantCols = [0xc94f3d, 0xe8c33c, 0xf0ece0, 0x4f8f96];
    const pennants = [];
    for (let i = 1; i < 10; i++) {
      const u = i / 10;
      const p = curve.getPoint(u);
      const mat = toon({ color: pennantCols[i % 4], grad: GRAD_SOFT, side: THREE.DoubleSide });
      const pen = makePennant(0.16, mat);
      pen.position.copy(p);
      pen.position.y -= 0.02;
      pen.rotation.y = Math.atan2(pennantB.x - pennantA.x, pennantB.z - pennantA.z) + Math.PI / 2;
      group.add(pen);
      pennants.push({ mesh: pen, phase: i * 0.9, x: p.x, z: p.z });
    }
    updaters.push((T) => {
      const g = gustState(T);
      for (const p of pennants) {
        const d = gustDelay(p.x, p.z);
        const ge = gustState(T - d).env;
        wavePennant(p.mesh, T, 0.35 + ge * 0.9, p.phase);
        p.mesh.rotation.z = Math.sin(T * 2.2 + p.phase) * 0.06 + ge * 0.25;
      }
    });
  }

  // =====================================================
  // Signboard (port name + 注意落水)
  // =====================================================
  {
    const g = new THREE.Group();
    g.position.set(L.signboard.x, L.quayY, L.signboard.z);
    g.rotation.y = -0.35;
    g.rotation.z = 0.02;
    const postMat = toon({ map: tclone(texWood, 1, 2), color: 0x9a8a72, grad: GRAD_MID });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.0, 6), postMat);
      post.position.set(s * 0.72, 1.0, 0);
      post.castShadow = true;
      g.add(post);
    }
    const boardMat = toon({ map: portSignTexture(), grad: GRAD_SOFT, wet: { specStrength: 0.25, shininess: 30 } });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 0.06), [
      flat(0x8a8a80), flat(0x8a8a80), flat(0x8a8a80), flat(0x8a8a80), boardMat, boardMat
    ]);
    board.position.y = 1.62;
    board.castShadow = true;
    g.add(board);
    addOutline(board, 0.02, 0x5a5a52);
    group.add(g);
  }

  // =====================================================
  // Winch + davit (rusty) on the east quay
  // =====================================================
  {
    const g = new THREE.Group();
    g.position.set(14.1, L.quayY, -3.2);
    g.rotation.y = -0.4;
    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.55), rustMat);
      plate.position.set(s * 0.3, 0.21, 0);
      plate.castShadow = true;
      g.add(plate);
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.52, 12), rustMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.y = 0.3;
    g.add(drum);
    // cable wound on drum
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 5, 10), flat(0x4a4038));
      c.rotation.y = Math.PI / 2;
      c.position.set(-0.18 + i * 0.12, 0.3, 0);
      g.add(c);
    }
    // crank
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.34), rustMat);
    arm.position.set(0.36, 0.3, 0.17);
    g.add(arm);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), rustMat);
    handle.position.set(0.36, 0.3, 0.36);
    g.add(handle);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), toon({ color: 0x6a4a3a, grad: GRAD_MID }));
    knob.position.set(0.36, 0.3, 0.44);
    g.add(knob);
    group.add(g);
    addOutline(drum, 0.015);
  }
  {
    const g = new THREE.Group();
    g.position.set(14.4, L.quayY, -4.6);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.7, 8), rustMat);
    post.position.y = 0.85;
    post.castShadow = true;
    g.add(post);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 8), rustMat);
    arm.rotation.z = Math.PI / 2 - 0.35;
    arm.position.set(-0.55, 1.72, 0);
    g.add(arm);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), flat(0x3a3430));
    cable.position.set(-1.12, 1.28, 0);
    g.add(cable);
    const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), rustMat);
    hookBlock.position.set(-1.12, 0.8, 0);
    g.add(hookBlock);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 5, 8, Math.PI * 1.4), rustMat);
    hook.position.set(-1.12, 0.68, 0);
    g.add(hook);
    group.add(g);
    addOutline(post, 0.012);
  }

  // =====================================================
  // Mooring buoys (floating, numbered, bobbing)
  // =====================================================
  const buoys = [];
  const buoyDefs = [
    { x: 10.6, z: 0.8, n: '3', phase: 0.0 },
    { x: 9.9, z: -4.2, n: '1', phase: 1.7 },
    { x: 10.3, z: -8.8, n: '4', phase: 3.1 },
    { x: 8.6, z: 3.2, n: '2', phase: 4.4 }
  ];
  for (const b of buoyDefs) {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8, 0, TAU, 0, Math.PI / 2), toon({ color: 0xb87a5a, grad: GRAD_SOFT, wet: { specStrength: 0.35, shininess: 40 } }));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8, 0, TAU, Math.PI / 2, Math.PI / 2), toon({ color: 0xe8e4d8, grad: GRAD_SOFT }));
    g.add(top); g.add(bot);
    addOutline(top, 0.015, 0x7a4a30);
    const plate = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), toon({ map: buoyNumberTexture(b.n), grad: GRAD_SOFT, side: THREE.DoubleSide }));
    plate.position.set(0, 0.06, 0.235);
    plate.rotation.x = -0.15;
    g.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 5, 8), ironMat);
    ring.position.y = 0.27;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    g.position.set(b.x, 0.02, b.z);
    group.add(g);
    buoys.push({ g, phase: b.phase, x: b.x, z: b.z });
    // tether rope to the quay wall
    const tether = makeRope([
      new THREE.Vector3(b.x, 0.0, b.z),
      new THREE.Vector3(lerp(b.x, 12.9, 0.5), -0.35, lerp(b.z, Math.max(-15, Math.min(5.5, b.z)), 0.5)),
      new THREE.Vector3(12.9, -0.6, Math.max(-15, Math.min(5.5, b.z)))
    ], 0.02, 0.05);
    group.add(tether);
  }

  // =====================================================
  // update
  // =====================================================
  function update(T) {
    // lighthouse lamp during dim events
    const on = lighthouseOn(T);
    lampMat.color.setHex(on ? 0xfff6d8 : 0xd8d0b8);
    lampGlow.material.opacity = on * (0.75 + 0.25 * Math.sin(T * 3.0));
    beamMat.opacity = on * 0.10;
    beam.rotation.y = T * 0.6;
    // flags on lamp posts
    const g0 = gustState(T);
    for (const f of flagCloths) {
      const d = gustDelay(f.x, f.z);
      const ge = gustState(T - d).env;
      waveCloth(f.mesh, T, 0.3 + ge * 1.0, f.phase, { amp: 0.14 });
      f.mesh.rotation.z = Math.sin(T * 1.7 + f.phase) * 0.05 + ge * 0.3;
    }
    // windsock: points downwind, droops in calm, streams in gusts
    {
      const d = gustDelay(14.6, -16.8);
      const ge = gustState(T - d).env;
      const wind = 0.25 + ge * 0.75 + 0.1 * Math.sin(T * 0.7);
      sockPivot.rotation.y = -0.9 + Math.sin(T * 0.5) * 0.15 + ge * 0.3;
      sockPivot.rotation.z = lerp(0.9, 0.05, clamp(wind, 0, 1)) + Math.sin(T * 3.1) * 0.05 * wind;
      sockSegs.forEach((s, i) => {
        s.rotation.y = Math.sin(T * 4.0 + i * 0.8) * 0.08 * wind;
      });
    }
    // trees sway (gust arrives with delay)
    for (const t of treeSways) {
      const d = gustDelay(t.x, t.z);
      const ge = gustState(T - d).env;
      t.canopy.rotation.z = Math.sin(T * 0.9 + t.phase) * t.amp + ge * 0.16;
      t.canopy.rotation.x = Math.sin(T * 0.7 + t.phase * 1.3) * t.amp * 0.6 + ge * 0.08;
    }
    // ropes tighten / loosen
    for (const r of ropePivots) {
      r.pivot.rotation.z = Math.sin(T * 0.8 + r.phase) * 0.025;
      r.pivot.rotation.x = Math.sin(T * 0.6 + r.phase * 1.4) * 0.02;
    }
    // buoys bob; extra rock when the gust front or a boat wake passes
    for (const b of buoys) {
      const d = gustDelay(b.x, b.z);
      const ge = gustState(T - d).env;
      const wk = wakeRock(T, b.x, b.z);
      b.g.position.y = 0.02 + Math.sin(T * 1.15 + b.phase) * 0.05 + Math.sin(T * 2.3 + b.phase * 2) * 0.02 + ge * 0.06 + wk * 0.05;
      b.g.rotation.z = Math.sin(T * 0.95 + b.phase) * 0.09 + ge * 0.15 + wk * 0.25;
      b.g.rotation.x = Math.sin(T * 0.8 + b.phase * 1.7) * 0.07 + wk * 0.15;
    }
    for (const u of updaters) u(T);
  }

  return { group, update, dripEmitters, perchPoints, lampTops, bollards, moundY };
}
