import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, GRAD_SOFT, GRAD_MID } from './materials.js';
import {
  woodTexture, rustTexture, netAlphaTexture, vendingFrontTexture, warningPlateTexture,
  softCircleTexture, foamTexture
} from './textures.js';
import { makeCloth, waveCloth } from './cloth.js';
import { gustState, gustDelay } from './env.js';
import { rng, TAU, clamp, lerp } from './util.js';

// ---------------------------------------------------------------------------
// Loose port props: fish boxes, net racks, float lines, vending machine,
// instrument cases, transparent umbrella, overturned sampan, long net + bucket.
// ---------------------------------------------------------------------------

function tclone(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function createProps(scene, water) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(31337);
  const dripEmitters = [];
  const cloths = [];
  const floatStrings = [];

  const texWood = woodTexture(51);
  const texRust = rustTexture(71);
  const texNet = netAlphaTexture();

  const woodMat = toon({ map: tclone(texWood, 2, 1), color: 0xa88a62, grad: GRAD_SOFT, wet: { specStrength: 0.35, shininess: 40 } });
  const darkWoodMat = toon({ map: tclone(texWood, 1, 1), color: 0x7a5f42, grad: GRAD_MID });
  const rustMat = toon({ map: tclone(texRust, 1, 1), color: 0xa89a88, grad: GRAD_MID });
  const ironMat = toon({ color: 0x3a4044, grad: GRAD_MID, wet: { specStrength: 0.3, shininess: 40 } });
  const boxWhite = toon({ color: 0xe8e8e2, grad: GRAD_SOFT, wet: { specStrength: 0.5, shininess: 70 } });
  const boxBlue = toon({ color: 0x557aa8, grad: GRAD_SOFT, wet: { specStrength: 0.5, shininess: 70 } });

  // =====================================================================
  // Fish boxes & crates (wet stacks)
  // =====================================================================
  function fishBox(x, y, z, mat, ry = 0, s = 1) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.26 * s, 0.38 * s), mat);
    b.position.set(x, y + 0.13 * s, z);
    b.rotation.y = ry;
    b.castShadow = true;
    b.receiveShadow = true;
    group.add(b);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.57 * s, 0.045 * s, 0.40 * s), mat);
    rim.position.set(x, y + 0.26 * s, z);
    rim.rotation.y = ry;
    group.add(rim);
    // hand holes
    for (const sx of [-1, 1]) {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07 * s, 0.14 * s), flat(0x2a3a3e));
      hole.position.set(x + sx * 0.28 * s * Math.cos(ry), y + 0.15 * s, z - sx * 0.28 * s * Math.sin(ry));
      hole.rotation.y = ry;
      group.add(hole);
    }
    return b;
  }
  // near the warehouse door
  fishBox(-8.6, L.quayY, 13.9, boxWhite, 0.1);
  fishBox(-8.6, L.quayY + 0.27, 13.9, boxWhite, -0.06);
  fishBox(-8.0, L.quayY, 14.1, boxBlue, 0.2);
  fishBox(-8.0, L.quayY + 0.27, 14.1, boxWhite, 0.05);
  fishBox(-9.2, L.quayY, 14.2, boxBlue, -0.15);
  // near the L corner
  fishBox(11.2, L.quayY, 6.9, boxBlue, 0.3);
  fishBox(11.2, L.quayY + 0.27, 6.9, boxBlue, 0.1);
  fishBox(11.2, L.quayY + 0.54, 6.9, boxWhite, 0.2);
  fishBox(10.4, L.quayY, 7.3, boxWhite, -0.2);
  // on the east quay
  fishBox(14.6, L.quayY, 0.6, boxWhite, 0.4);
  fishBox(14.6, L.quayY + 0.27, 0.6, boxBlue, 0.25);
  fishBox(15.3, L.quayY, 0.9, boxBlue, -0.1);

  // =====================================================================
  // Net rack with drying nets + float line
  // =====================================================================
  const netMat = toon({
    color: 0x5f6f52, grad: GRAD_SOFT, side: THREE.DoubleSide,
    alphaMap: tclone(texNet, 3, 3), transparent: true, alphaTest: 0.25
  });
  {
    const rx = -15, rz = 9.2;
    // two A-frames + top bar
    for (const sz of [-1, 1]) {
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.55, 6), rustMat);
        leg.position.set(rx + s * 0.95, L.quayY + 0.75, rz + sz * 0.3);
        leg.rotation.z = -s * 0.13;
        leg.castShadow = true;
        group.add(leg);
      }
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.04, 0.04), rustMat);
      brace.position.set(rx, L.quayY + 0.72, rz + sz * 0.3);
      group.add(brace);
    }
    // top bar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), rustMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(rx, L.quayY + 1.5, rz);
    bar.castShadow = true;
    group.add(bar);
    // nets draped over the bar (front and back), hanging down
    for (const s of [-1, 1]) {
      const cloth = makeCloth(1.5, 1.3, 6, 5, netMat);
      cloth.position.set(rx, L.quayY + 1.5, rz + s * 0.05);
      cloth.rotation.z = -Math.PI / 2; // free edge hangs down
      cloth.rotation.y = s > 0 ? 0 : Math.PI;
      cloth.rotation.x = s * 0.10;
      group.add(cloth);
      cloths.push({ mesh: cloth, phase: rand() * TAU, x: rx, z: rz, amp: 0.05 });
    }
    // a folded net pile on the ground
    const pile = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), netMat);
    pile.scale.set(1.2, 0.35, 0.9);
    pile.position.set(rx + 0.4, L.quayY + 0.1, rz + 0.7);
    group.add(pile);
  }
  // float line: rope with floats strung between two posts
  {
    const ax = -13.4, az = 9.6, bx = -11.2, bz = 10.4;
    for (const [px, pz] of [[ax, az], [bx, bz]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.1, 6), darkWoodMat);
      post.position.set(px, L.quayY + 0.55, pz);
      post.castShadow = true;
      group.add(post);
    }
    const g = new THREE.Group();
    const a = new THREE.Vector3(ax, L.quayY + 1.05, az);
    const b = new THREE.Vector3(bx, L.quayY + 1.05, bz);
    const mid = new THREE.Vector3().lerpVectors(a, b, 0.5);
    mid.y -= 0.28;
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.012, 4, false), toon({ color: 0xc06a40, grad: GRAD_SOFT }));
    g.add(rope);
    const floats = [];
    for (let i = 1; i < 8; i++) {
      const u = i / 8;
      const p = curve.getPoint(u);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), toon({ color: i % 3 === 0 ? 0xe8e4d8 : 0xe07a3a, grad: GRAD_SOFT, wet: { specStrength: 0.4, shininess: 50 } }));
      f.position.copy(p);
      f.position.y -= 0.07;
      g.add(f);
      floats.push({ mesh: f, phase: i * 1.3, baseY: f.position.y });
    }
    group.add(g);
    floatStrings.push({ g, floats, x: (ax + bx) / 2, z: (az + bz) / 2 });
  }

  // =====================================================================
  // Vending machine with rusty awning
  // =====================================================================
  {
    const vx = L.vending.x, vz = L.vending.z;
    const g = new THREE.Group();
    g.position.set(vx, L.quayY, vz);
    g.rotation.y = 0.12;
    const frontTex = vendingFrontTexture();
    const bodyMats = [
      toon({ color: 0xc8403a, grad: GRAD_SOFT }), // +x
      toon({ color: 0xc8403a, grad: GRAD_SOFT }), // -x
      toon({ color: 0xb83a34, grad: GRAD_SOFT }), // +y
      flat(0x8a2a26),                              // -y
      toon({ color: 0xc8403a, grad: GRAD_SOFT }), // +z (back)
      new THREE.MeshToonMaterial({                  // -z (front, glowing)
        map: frontTex, emissiveMap: frontTex, emissive: 0xffffff, emissiveIntensity: 0.32,
        gradientMap: GRAD_SOFT
      })
    ];
    // note: box material order is [+x,-x,+y,-y,+z,-z]; front faces -z (north)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.85, 0.75), bodyMats);
    body.position.y = 0.925;
    body.castShadow = true;
    g.add(body);
    addOutline(body, 0.02, 0x6a2a26);
    // plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.85), toon({ color: 0x9aa39e, grad: GRAD_MID }));
    plinth.position.y = 0.05;
    g.add(plinth);
    // rusty awning above the front
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.04, 0.55), rustMat);
    awning.position.set(0, 2.02, -0.42);
    awning.rotation.x = 0.28;
    awning.castShadow = true;
    g.add(awning);
    for (const s of [-1, 1]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.5), rustMat);
      bracket.position.set(s * 0.55, 1.92, -0.28);
      bracket.rotation.x = -0.5;
      g.add(bracket);
    }
    // glow sprite in front
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softCircleTexture('255,240,220'), color: 0xfff0d8, transparent: true,
      opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    glow.scale.set(2.0, 2.4, 1);
    glow.position.set(0, 1.1, -0.6);
    g.add(glow);
    group.add(g);
    dripEmitters.push({ pos: new THREE.Vector3(vx, L.quayY + 1.95, vz - 0.62), rate: 0.4, phase: 0.7 });
  }

  // =====================================================================
  // Instrument cases (two, silver-gray, side by side)
  // =====================================================================
  function instrumentCase(x, z, ry) {
    const g = new THREE.Group();
    g.position.set(x, L.quayY, z);
    g.rotation.y = ry;
    const shellMat = toon({ color: 0xb8bcbe, grad: GRAD_SOFT, wet: { specStrength: 0.65, shininess: 90, rimStrength: 0.25 } });
    const trimMat = toon({ color: 0x5a5e60, grad: GRAD_MID });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.17, 0.44), shellMat);
    body.position.y = 0.085;
    body.castShadow = true;
    g.add(body);
    addOutline(body, 0.012, 0x4a4e50);
    // lid seam
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.015, 0.45), trimMat);
    seam.position.y = 0.13;
    g.add(seam);
    // latches
    for (const s of [-1, 1]) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), trimMat);
      latch.position.set(s * 0.2, 0.1, 0.225);
      g.add(latch);
    }
    // handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI), trimMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0.18, 0);
    g.add(handle);
    // corner protectors
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.07), trimMat);
      corner.position.set(sx * 0.3, 0.085, sz * 0.19);
      g.add(corner);
    }
    // small sticker
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), flat(0xe8e0c8));
    sticker.position.set(0.15, 0.09, 0.221);
    g.add(sticker);
    group.add(g);
  }
  instrumentCase(L.cases[0].x, L.cases[0].z, 0.15);
  instrumentCase(L.cases[1].x, L.cases[1].z, -0.1);

  // =====================================================================
  // Transparent umbrella leaning at the steps
  // =====================================================================
  const umbrella = new THREE.Group();
  {
    const ux = L.umbrella.x, uz = L.umbrella.z;
    umbrella.position.set(ux, L.quayY, uz);
    umbrella.rotation.z = 0.42;  // lean toward the steps (-x)
    umbrella.rotation.y = -0.3;
    const R = 0.44;              // canopy sphere radius
    const TH = Math.PI / 2.6;    // canopy polar extent
    const apexY = 0.92 + R;      // sphere center at y=0.92
    const rimY = 0.92 + R * Math.cos(TH);
    const rimR = R * Math.sin(TH);
    // glossy transparent plastic
    const plasticMat = toon({
      color: 0xd8eef0, transparent: true, opacity: 0.32,
      side: THREE.DoubleSide, depthWrite: false,
      wet: { specStrength: 0.9, shininess: 140, specSteps: 2, rimStrength: 0.3 }
    });
    // shaft from handle to apex
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, apexY - 0.02, 6), toon({ color: 0x8a9094, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 80 } }));
    shaft.position.y = (apexY + 0.02) / 2;
    umbrella.add(shaft);
    // curved handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 5, 10, Math.PI * 1.2), darkWoodMat);
    handle.position.set(0.05, 0.02, 0);
    handle.rotation.z = Math.PI * 0.9;
    umbrella.add(handle);
    // canopy dome
    const canopyGeo = new THREE.SphereGeometry(R, 20, 10, 0, TAU, 0, TH);
    const canopy = new THREE.Mesh(canopyGeo, plasticMat);
    canopy.position.y = 0.92;
    canopy.renderOrder = 18;
    umbrella.add(canopy);
    // ribs from apex to rim points
    const ribMat = toon({ color: 0x9aa0a4, grad: GRAD_MID });
    const apex = new THREE.Vector3(0, apexY, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const rimPt = new THREE.Vector3(Math.cos(a) * rimR, rimY, Math.sin(a) * rimR);
      const mid = new THREE.Vector3().lerpVectors(apex, rimPt, 0.5);
      const dir = new THREE.Vector3().subVectors(rimPt, apex);
      const len = dir.length();
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 4), ribMat);
      rib.position.copy(mid);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      umbrella.add(rib);
    }
    // rim wire at the canopy edge
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.008, 4, 24), ribMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = rimY;
    umbrella.add(rim);
    // tip above the apex
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.1, 5), ribMat);
    tip.position.y = apexY + 0.04;
    umbrella.add(tip);
    // rain beads on the canopy surface (warm glints in the sun)
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
    for (let i = 0; i < 16; i++) {
      const th = rand() * TH * 0.92;
      const ph = rand() * TAU;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.011 + rand() * 0.009, 5, 4), beadMat);
      bead.position.set(
        R * Math.sin(th) * Math.cos(ph),
        0.92 + R * Math.cos(th),
        R * Math.sin(th) * Math.sin(ph)
      );
      umbrella.add(bead);
    }
    group.add(umbrella);
    // drip emitters at the rim
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      dripEmitters.push({
        getPos: () => umbrella.localToWorld(new THREE.Vector3(Math.cos(a) * rimR, rimY, Math.sin(a) * rimR)),
        rate: 0.5, phase: i * 0.33
      });
    }
  }

  // =====================================================================
  // Overturned wooden sampan half-dragged up onto the quay edge
  // =====================================================================
  const sampan = new THREE.Group();
  {
    const hullGeo = new THREE.SphereGeometry(1, 22, 12, 0, TAU, 0, Math.PI / 2);
    hullGeo.scale(0.72, 0.5, 2.05);
    // taper the bow (local -z) to a point
    const pos = hullGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z < 0) {
        const t = -z / 2.05;
        pos.setX(i, pos.getX(i) * (1 - t * t * 0.75));
        pos.setY(i, pos.getY(i) * (1 - t * t * 0.25));
      }
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, toon({ map: tclone(texWood, 2, 2), color: 0xe0d0b8, grad: GRAD_SOFT, wet: { specStrength: 0.18, shininess: 90 }, side: THREE.DoubleSide }));
    hull.castShadow = true;
    hull.receiveShadow = true;
    sampan.add(hull);
    addOutline(hull, 0.02, 0x6a5a42);
    // curved keel strip following the dome top (reads from above)
    const keelMat = toon({ color: 0x6a5138, grad: GRAD_MID });
    for (let i = 0; i < 7; i++) {
      const t = -1.8 + i * 0.6;
      const q = Math.max(0, 1 - (t / 2.05) * (t / 2.05));
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.62), keelMat);
      seg.position.set(0, 0.5 * Math.sqrt(q) + 0.01, t);
      seg.rotation.x = -Math.atan2(0.5 * (t / (2.05 * 2.05)) / Math.max(0.15, Math.sqrt(q)), 1) * 0.9;
      sampan.add(seg);
    }
    // rope tied around the bow
    const bowRope = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.022, 5, 12), toon({ color: 0xb05e38, grad: GRAD_SOFT }));
    bowRope.rotation.x = Math.PI / 2;
    bowRope.position.set(0, 0.22, -1.55);
    sampan.add(bowRope);
    // inner ribs (visible from below through the open hull)
    const ribMat = toon({ color: 0x8a6f52, grad: GRAD_MID, side: THREE.DoubleSide });
    for (const rz of [-0.5, 0.2, 0.9, 1.5]) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.016, 4, 12, Math.PI), ribMat);
      arc.scale.set(1.25, 0.88, 1);
      arc.position.set(0, 0.0, rz);
      sampan.add(arc);
    }
    // support blocks (leave a gap underneath for the cat)
    for (const [bz, bh] of [[-0.6, 0.28], [0.9, 0.38]]) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.42, bh, 0.26), toon({ map: tclone(texWood, 1, 1), color: 0x9a8a72, grad: GRAD_MID }));
      block.position.set(0, -bh / 2, bz);
      block.castShadow = true;
      sampan.add(block);
    }
    sampan.position.set(L.sampan.x, 1.82, 6.9);
    sampan.rotation.x = -0.06;
    sampan.rotation.y = 0.06;
    group.add(sampan);
  }

  // =====================================================================
  // Long-handled net + bucket by the warehouse wall
  // =====================================================================
  {
    const g = new THREE.Group();
    g.position.set(-9.55, L.quayY, 15.9);
    g.rotation.z = -0.18;
    g.rotation.y = 0.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 2.1, 6), woodMat);
    pole.position.y = 1.05;
    pole.castShadow = true;
    g.add(pole);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 5, 14), ironMat);
    hoop.position.y = 2.1;
    hoop.rotation.x = Math.PI / 2.4;
    g.add(hoop);
    // net bag
    const bagGeo = new THREE.ConeGeometry(0.16, 0.4, 10, 1, true);
    const bag = new THREE.Mesh(bagGeo, toon({
      color: 0x8a9a7a, grad: GRAD_SOFT, side: THREE.DoubleSide,
      alphaMap: tclone(texNet, 2, 2), transparent: true, alphaTest: 0.2
    }));
    bag.position.y = 1.88;
    bag.rotation.x = Math.PI;
    g.add(bag);
    group.add(g);
    // bucket
    const bucket = new THREE.Group();
    bucket.position.set(-9.1, L.quayY, 16.6);
    const bMat = toon({ color: 0x7a9aa8, grad: GRAD_SOFT, side: THREE.DoubleSide, wet: { specStrength: 0.5, shininess: 60 } });
    const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 10, 1, true), bMat);
    bBody.position.y = 0.13;
    bBody.castShadow = true;
    bucket.add(bBody);
    const bBottom = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), bMat);
    bBottom.rotation.x = -Math.PI / 2;
    bBottom.position.y = 0.005;
    bucket.add(bBottom);
    const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 4, 12), bMat);
    bRim.rotation.x = Math.PI / 2;
    bRim.position.y = 0.26;
    bucket.add(bRim);
    const bWater = new THREE.Mesh(new THREE.CircleGeometry(0.125, 10), new THREE.MeshBasicMaterial({ color: 0x3a5a60, transparent: true, opacity: 0.8 }));
    bWater.rotation.x = -Math.PI / 2;
    bWater.position.y = 0.2;
    bucket.add(bWater);
    const bHandle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 4, 12, Math.PI), ironMat);
    bHandle.position.y = 0.26;
    bucket.add(bHandle);
    group.add(bucket);
  }

  // =====================================================================
  // Small warning plate on the warehouse wall
  // =====================================================================
  {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), toon({ map: warningPlateTexture('立入禁止'), grad: GRAD_SOFT }));
    plate.position.set(-9.98, L.quayY + 1.9, 17.4);
    plate.rotation.y = Math.PI / 2;
    group.add(plate);
  }

  // =====================================================================
  // South-east corner dressing (fills the foreground apron)
  // =====================================================================
  {
    // crate stack near the waiting room
    fishBox(8.6, L.quayY, 18.6, boxBlue, 0.25);
    fishBox(8.6, L.quayY + 0.27, 18.6, boxWhite, 0.1);
    fishBox(9.3, L.quayY, 18.9, boxWhite, -0.15);
    fishBox(7.9, L.quayY, 19.1, boxBlue, 0.4);
    // coiled rope
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.26 - i * 0.03, 0.035, 6, 14), toon({ color: 0xb05e38, grad: GRAD_SOFT }));
      t.rotation.x = Math.PI / 2;
      t.position.set(12.2, L.quayY + 0.05 + i * 0.05, 20.2);
      group.add(t);
    }
    // a bucket and a mop leaning on the waiting room wall
    const bucket2 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.10, 0.24, 8, 1, true), toon({ color: 0x7a9aa8, grad: GRAD_SOFT, side: THREE.DoubleSide }));
    bucket2.position.set(4.6, L.quayY + 0.12, 20.6);
    bucket2.castShadow = true;
    group.add(bucket2);
    const mopPole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 1.3, 5), woodMat);
    mopPole.position.set(4.2, L.quayY + 0.65, 20.9);
    mopPole.rotation.z = 0.25;
    group.add(mopPole);
    const mopHead = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.18, 6), toon({ color: 0xc8c0a8, grad: GRAD_SOFT }));
    mopHead.position.set(4.05, L.quayY + 0.09, 20.9);
    group.add(mopHead);
    // a couple of small crates by the warehouse east wall
    fishBox(-9.3, L.quayY, 19.6, boxWhite, 0.3, 0.8);
    fishBox(-9.3, L.quayY + 0.22, 19.6, boxBlue, 0.15, 0.8);
    // south-west corner dressing
    fishBox(-21.5, L.quayY, 16.8, boxBlue, 0.2);
    fishBox(-21.5, L.quayY + 0.27, 16.8, boxWhite, -0.1);
    fishBox(-20.7, L.quayY, 17.2, boxWhite, 0.35);
    // barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 12), toon({ map: tclone(texRust, 1, 1), color: 0x7a8a9a, grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 50 } }));
    barrel.position.set(-22.3, L.quayY + 0.35, 13.6);
    barrel.castShadow = true;
    group.add(barrel);
    addOutline(barrel, 0.015);
    for (const by of [0.15, 0.55]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.02, 5, 14), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(-22.3, L.quayY + by, 13.6);
      group.add(hoop);
    }
    // coiled rope
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.03, 0.035, 6, 14), toon({ color: 0xb05e38, grad: GRAD_SOFT }));
      t.rotation.x = Math.PI / 2;
      t.position.set(-19.8, L.quayY + 0.05 + i * 0.05, 12.2);
      group.add(t);
    }
  }

  // =====================================================================
  function update(T) {
    for (const c of cloths) {
      const d = gustDelay(c.x, c.z);
      const ge = gustState(T - d).env;
      waveCloth(c.mesh, T, 0.25 + ge * 0.8, c.phase, { amp: c.amp, freq: 3.2 });
    }
    for (const fs of floatStrings) {
      const d = gustDelay(fs.x, fs.z);
      const ge = gustState(T - d).env;
      fs.g.rotation.z = Math.sin(T * 1.1) * 0.02 + ge * 0.06;
      for (const f of fs.floats) {
        f.mesh.position.y = f.baseY + Math.sin(T * 1.6 + f.phase) * 0.015 + ge * 0.03;
        f.mesh.rotation.z = Math.sin(T * 1.3 + f.phase) * 0.2;
      }
    }
    // umbrella trembles slightly in gusts
    const ge = gustState(T - gustDelay(L.umbrella.x, L.umbrella.z)).env;
    umbrella.rotation.z = 0.42 + Math.sin(T * 1.7) * 0.008 + ge * 0.03;
  }

  return { group, update, dripEmitters, sampan };
}
