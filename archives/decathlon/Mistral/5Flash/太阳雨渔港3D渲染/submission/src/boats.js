import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, GRAD_SOFT, GRAD_MID, GRAD_HARD } from './materials.js';
import {
  hullTexture, woodTexture, glassTexture, lifeRingTexture, radarScreenTexture,
  fishFinderTexture, chartTexture, tideTableTexture, omamoriTexture, fishPhotoTexture,
  boatPlateTexture, rustTexture, causticsTexture, foamTexture, shaftTexture
} from './textures.js';
import { boatSchedule, boatPathAt, boatPathTangent, gustState, gustDelay, wakeRock, distantBoatState, sunFactor } from './env.js';
import { rng, TAU, clamp, lerp } from './util.js';

// ---------------------------------------------------------------------------
// Boats: three moored at the L-corner berths plus the outermost cabin boat
// that periodically departs around the breakwater and returns. Cabins have
// fully modelled, visible interiors.
// ---------------------------------------------------------------------------

function tclone(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

// hull from a vertex-tapered box: V bottom, raised bow, tapered ends
function makeHullGeometry(len, beam, depth) {
  const geo = new THREE.BoxGeometry(len, depth, beam, 14, 4, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = x / len + 0.5; // 0 = stern, 1 = bow  (bow at +x before rotation)
    let taper = 1;
    if (u > 0.55) { const t = (u - 0.55) / 0.45; taper = 1 - t * t * 0.92; }
    if (u < 0.10) { const t = (0.10 - u) / 0.10; taper = 1 - t * t * 0.5; }
    z *= taper;
    const v = y / depth + 0.5; // 0 bottom .. 1 top
    if (v < 0.45) z *= 0.5 + 0.5 * (v / 0.45);
    if (u > 0.6 && v < 0.5) y += (u - 0.6) * depth * 1.1 * (0.5 - v);
    if (v > 0.85) y += Math.pow(Math.max(0, u - 0.45), 2) * depth * 1.1;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  // rotate so length runs along z with bow at -z
  geo.rotateY(Math.PI / 2);
  return geo;
}

export function createBoats(scene, water) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(4242);
  const dripEmitters = [];
  const perchPoints = [];
  const boats = [];
  const shaftMats = [];

  const texHull = hullTexture(53);
  const texWood = woodTexture(51);
  const texGlass = glassTexture();
  const texRust = rustTexture(71);
  const texCaustic = causticsTexture(47);

  const hullMat = toon({ map: tclone(texHull, 2, 1), grad: GRAD_SOFT, wet: { specStrength: 0.55, shininess: 70, rimStrength: 0.22 } });
  const whiteMat = toon({ color: 0xf2f4f0, grad: GRAD_SOFT, wet: { specStrength: 0.5, shininess: 60 } });
  const deckMat = toon({ map: tclone(texWood, 2, 2), color: 0xc8b898, grad: GRAD_SOFT, wet: { specStrength: 0.35, shininess: 40 } });
  const floorMat = toon({ map: tclone(texWood, 1, 1), color: 0xa89878, grad: GRAD_MID });
  const ironMat = toon({ color: 0x3a4044, grad: GRAD_MID, wet: { specStrength: 0.3, shininess: 40 } });
  const rustMat = toon({ map: tclone(texRust, 1, 1), color: 0xa08068, grad: GRAD_MID });
  const glassMat = new THREE.MeshBasicMaterial({
    map: texGlass, color: 0xcfe8ea, transparent: true, opacity: 0.30,
    side: THREE.DoubleSide, depthWrite: false
  });
  // interior surfaces sit in shade: darker cream + shadow receiving + faint warm lift
  const interiorWallMat = toon({ color: 0x33302a, grad: GRAD_MID, emissive: 0x161009 });
  const interiorFloorMat = toon({ map: tclone(texWood, 1, 1), color: 0x5a4c3c, grad: GRAD_MID, emissive: 0x161009 });
  const tireMat = toon({ color: 0x33383a, grad: GRAD_MID });
  const ropeThin = toon({ color: 0xc96a4a, grad: GRAD_SOFT });

  // ------------------------------------------------------------------
  function addLifeRing(parent, x, y, z, ry) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.04, 8, 20),
      toon({ map: lifeRingTexture(), grad: GRAD_SOFT, wet: { specStrength: 0.3, shininess: 30 } })
    );
    ring.position.set(x, y, z);
    ring.rotation.y = ry;
    parent.add(ring);
    addOutline(ring, 0.01, 0x8a4a30);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.025), ironMat);
    bracket.position.set(x, y + 0.16, z);
    parent.add(bracket);
    return ring;
  }

  function addTireFender(parent, x, y, z, phase) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 8, 14), tireMat);
    tire.rotation.y = Math.PI / 2;
    g.add(tire);
    addOutline(tire, 0.01, 0x1a1e20);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), ropeThin);
    rope.position.y = 0.2;
    g.add(rope);
    g.position.set(x, y, z);
    parent.add(g);
    return { g, phase };
  }

  // ------------------------------------------------------------------
  // Cabin with full interior. Local origin at cabin floor center.
  // Bow side is -z (windshield), door at +z (stern side).
  // ------------------------------------------------------------------
  function makeCabin(cfg) {
    const { w, l, h } = cfg;
    const cab = new THREE.Group();
    const wallT = 0.035;
    const lowerH = 0.26;

    // floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.03, l - 0.06), interiorFloorMat);
    floor.position.y = 0.015;
    floor.receiveShadow = true;
    cab.add(floor);

    // corner posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.05), whiteMat);
      post.position.set(sx * (w / 2 - 0.025), h / 2, sz * (l / 2 - 0.025));
      post.castShadow = true;
      cab.add(post);
    }
    // lower wall panels (interior face darker)
    const lowF = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, wallT), whiteMat);
    lowF.position.set(0, lowerH / 2, -l / 2 + wallT / 2);
    lowF.receiveShadow = true;
    lowF.castShadow = true;
    cab.add(lowF);
    for (const sx of [-1, 1]) {
      const lowS = new THREE.Mesh(new THREE.BoxGeometry(wallT, lowerH, l), whiteMat);
      lowS.position.set(sx * (w / 2 - wallT / 2), lowerH / 2, 0);
      lowS.receiveShadow = true;
      lowS.castShadow = true;
      cab.add(lowS);
      // interior liner panel
      const liner = new THREE.Mesh(new THREE.BoxGeometry(0.01, h - 0.1, l - 0.08), interiorWallMat);
      liner.position.set(sx * (w / 2 - wallT - 0.006), (h - 0.1) / 2 + 0.03, 0);
      liner.receiveShadow = true;
      cab.add(liner);
    }
    // back wall: fixed panel + door opening
    const doorW = 0.42;
    const backFixedW = (w - doorW) / 2;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(backFixedW, h, wallT), whiteMat);
      p.position.set(sx * (doorW / 2 + backFixedW / 2), h / 2, l / 2 - wallT / 2);
      p.castShadow = true;
      cab.add(p);
    }
    const backTop = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.12, wallT), whiteMat);
    backTop.position.set(0, h - 0.06, l / 2 - wallT / 2);
    backTop.castShadow = true;
    cab.add(backTop);

    // glass: windshield (slanted), side windows, door window
    const glassH = h - lowerH - 0.06;
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, glassH + 0.1), glassMat);
    wind.position.set(0, lowerH + glassH / 2, -l / 2 + 0.06);
    wind.rotation.x = -0.22;
    wind.renderOrder = 20;
    wind.castShadow = true; // glass shades the interior from direct sun
    cab.add(wind);
    // windshield frame
    const wfTop = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.04), whiteMat);
    wfTop.position.set(0, h - 0.02, -l / 2 + 0.14);
    wfTop.castShadow = true;
    cab.add(wfTop);
    for (const sx of [-1, 1]) {
      // side glass split in two panes with a center post
      for (const sz of [-1, 1]) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(l / 2 - 0.09, glassH), glassMat);
        pane.position.set(sx * (w / 2 - 0.01), lowerH + glassH / 2, sz * (l / 4));
        pane.rotation.y = sx * Math.PI / 2;
        pane.renderOrder = 20;
        pane.castShadow = true;
        cab.add(pane);
      }
      const midPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, glassH, 0.04), whiteMat);
      midPost.position.set(sx * (w / 2 - 0.02), lowerH + glassH / 2, 0);
      midPost.castShadow = true;
      cab.add(midPost);
      // window sill
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, l), whiteMat);
      sill.position.set(sx * (w / 2 - 0.02), lowerH, 0);
      sill.castShadow = true;
      cab.add(sill);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, l), whiteMat);
      midRail.position.set(sx * (w / 2 - 0.02), lowerH + glassH * 0.55, 0);
      midRail.castShadow = true;
      cab.add(midRail);
    }
    // door panel, swung open outward
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-doorW / 2, 0, l / 2);
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, h - 0.14, 0.03), whiteMat);
    door.position.set(doorW / 2, (h - 0.14) / 2 + 0.02, 0);
    door.castShadow = true;
    doorPivot.add(door);
    const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.12, glassH - 0.08), glassMat);
    doorGlass.position.set(doorW / 2, lowerH + glassH / 2, 0.02);
    doorGlass.renderOrder = 20;
    doorGlass.castShadow = true;
    doorPivot.add(doorGlass);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), ironMat);
    knob.position.set(doorW - 0.06, h * 0.45, 0.03);
    doorPivot.add(knob);
    doorPivot.rotation.y = -1.9; // open outward
    cab.add(doorPivot);

    // roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.05, l + 0.16), whiteMat);
    roof.position.y = h + 0.025;
    roof.castShadow = true;
    cab.add(roof);
    addOutline(roof, 0.015);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.02, l - 0.04), toon({ color: 0x7a7264, grad: GRAD_SOFT }));
    ceiling.position.y = h - 0.01;
    cab.add(ceiling);

    // ---------------- interior ----------------
    const interior = new THREE.Group();
    cab.add(interior);

    // console
    const conW = w - 0.34;
    const console_ = new THREE.Mesh(new THREE.BoxGeometry(conW, 0.3, 0.24), toon({ color: 0x9a9488, grad: GRAD_MID, emissive: 0x181410 }));
    console_.position.set(0, 0.17, -l / 2 + 0.2);
    console_.receiveShadow = true;
    interior.add(console_);
    const conTop = new THREE.Mesh(new THREE.BoxGeometry(conW, 0.03, 0.3), toon({ color: 0x4a5254, grad: GRAD_MID }));
    conTop.position.set(0, 0.33, -l / 2 + 0.22);
    conTop.rotation.x = 0.25;
    interior.add(conTop);

    // steering wheel
    const wheelG = new THREE.Group();
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 16), toon({ color: 0x6a5a48, grad: GRAD_MID, emissive: 0x140f0a }));
    wheelG.add(wheel);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.19, 4), ironMat);
      spoke.rotation.z = (i / 3) * Math.PI;
      wheelG.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), ironMat);
    wheelG.add(hub);
    wheelG.position.set(-conW * 0.18, 0.46, -l / 2 + 0.42);
    wheelG.rotation.x = -0.5;
    interior.add(wheelG);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.14, 6), ironMat);
    column.position.set(-conW * 0.18, 0.38, -l / 2 + 0.34);
    column.rotation.x = 0.5;
    interior.add(column);

    // radar screen (glowing)
    const radarBox = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.05), toon({ color: 0x3a3f42, grad: GRAD_MID }));
    radarBox.position.set(conW * 0.16, 0.42, -l / 2 + 0.24);
    radarBox.rotation.x = -0.35;
    interior.add(radarBox);
    const radarScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.10), new THREE.MeshBasicMaterial({ map: radarScreenTexture() }));
    radarScreen.position.set(conW * 0.16, 0.425, -l / 2 + 0.268);
    radarScreen.rotation.x = -0.35;
    interior.add(radarScreen);
    // fish finder
    const ffBox = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.05), toon({ color: 0x3a3f42, grad: GRAD_MID }));
    ffBox.position.set(conW * 0.36, 0.40, -l / 2 + 0.24);
    ffBox.rotation.x = -0.35;
    interior.add(ffBox);
    const ffScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.085), new THREE.MeshBasicMaterial({ map: fishFinderTexture() }));
    ffScreen.position.set(conW * 0.36, 0.405, -l / 2 + 0.268);
    ffScreen.rotation.x = -0.35;
    interior.add(ffScreen);

    // chart + tide table clipped to the side wall
    const chartBoard = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.32, 0.42), toon({ color: 0x8a6a4a, grad: GRAD_MID }));
    chartBoard.position.set(w / 2 - 0.05, 0.60, -0.05);
    interior.add(chartBoard);
    const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.28), toon({ map: chartTexture(), grad: GRAD_SOFT, emissive: 0x222018 }));
    chart.position.set(w / 2 - 0.062, 0.60, -0.05);
    chart.rotation.y = -Math.PI / 2;
    interior.add(chart);
    const tideBoard = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.21), toon({ color: 0x8a6a4a, grad: GRAD_MID }));
    tideBoard.position.set(w / 2 - 0.05, 0.58, 0.30);
    interior.add(tideBoard);
    const tide = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.25), toon({ map: tideTableTexture(), grad: GRAD_SOFT, emissive: 0x222018 }));
    tide.position.set(w / 2 - 0.062, 0.58, 0.30);
    tide.rotation.y = -Math.PI / 2;
    interior.add(tide);
    // clips
    for (const cz of [-0.22, 0.12, 0.30]) {
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.05), ironMat);
      clip.position.set(w / 2 - 0.07, 0.75, cz);
      interior.add(clip);
    }

    // shelf with thermos + enamel cup (other side)
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.5), toon({ color: 0xc8c4b8, grad: GRAD_MID }));
    shelf.position.set(-w / 2 + 0.1, 0.5, l / 4);
    interior.add(shelf);
    const thermos = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.2, 10), toon({ color: 0xb8c0c4, grad: GRAD_MID, wet: { specStrength: 0.6, shininess: 90 } }));
    thermos.position.set(-w / 2 + 0.1, 0.615, l / 4 - 0.12);
    interior.add(thermos);
    const thermosCap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 10), toon({ color: 0xc94f3d, grad: GRAD_SOFT }));
    thermosCap.position.set(-w / 2 + 0.1, 0.74, l / 4 - 0.12);
    interior.add(thermosCap);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.07, 10, 1, true), toon({ color: 0xf0ece0, grad: GRAD_SOFT, side: THREE.DoubleSide }));
    cup.position.set(-w / 2 + 0.1, 0.55, l / 4 + 0.1);
    interior.add(cup);
    const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.006, 4, 10), toon({ color: 0x4a6a8a, grad: GRAD_SOFT }));
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.set(-w / 2 + 0.1, 0.585, l / 4 + 0.1);
    interior.add(cupRim);
    const cupBottom = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), toon({ color: 0xf0ece0, grad: GRAD_SOFT }));
    cupBottom.rotation.x = -Math.PI / 2;
    cupBottom.position.set(-w / 2 + 0.1, 0.517, l / 4 + 0.1);
    interior.add(cupBottom);

    // yellow raincoat on a hook (back wall interior)
    const raincoatG = new THREE.Group();
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 4, 8, Math.PI), ironMat);
    hook.position.y = 0.02;
    raincoatG.add(hook);
    const coatMat = toon({ color: 0xe8c33c, grad: GRAD_SOFT, side: THREE.DoubleSide });
    const coat = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 8, 1, true), coatMat);
    coat.position.y = -0.2;
    coat.scale.z = 0.55;
    raincoatG.add(coat);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), coatMat);
    hood.position.y = 0.0;
    hood.scale.z = 0.7;
    raincoatG.add(hood);
    raincoatG.position.set(-w / 2 + 0.14, h - 0.18, l / 2 - 0.08);
    interior.add(raincoatG);

    // omamori + fishing photo by the windshield
    const omamori = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.1), toon({ map: omamoriTexture(), grad: GRAD_SOFT, side: THREE.DoubleSide }));
    omamori.position.set(-w / 2 + 0.12, lowerH + glassH * 0.55, -l / 2 + 0.09);
    omamori.rotation.y = 0.25;
    interior.add(omamori);
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.085), toon({ map: fishPhotoTexture(), grad: GRAD_SOFT, side: THREE.DoubleSide }));
    photo.position.set(-w / 2 + 0.24, lowerH + glassH * 0.5, -l / 2 + 0.08);
    photo.rotation.y = 0.15;
    interior.add(photo);

    // ceiling caustics (water shimmer projected up from the surface)
    const causticMat = new THREE.MeshBasicMaterial({
      map: texCaustic, transparent: true, opacity: 0.4, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xbfe8e0
    });
    const causticPlane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, l - 0.08), causticMat);
    causticPlane.rotation.x = Math.PI / 2;
    causticPlane.position.y = h - 0.025;
    causticPlane.renderOrder = 15;
    cab.add(causticPlane);
    // dome light
    const domeLight = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
    domeLight.rotation.x = Math.PI / 2;
    domeLight.position.set(0, h - 0.03, l / 4);
    cab.add(domeLight);

    // faint golden light shaft slanting in through the windshield glass
    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTexture(), transparent: true, opacity: 0.10, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xfff0c8, side: THREE.DoubleSide
    });
    const shaftPlane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.15, l * 0.85), shaftMat);
    shaftPlane.position.set(0, h * 0.55, -l * 0.12);
    shaftPlane.rotation.x = -0.9;
    shaftPlane.rotation.z = 0.15;
    shaftPlane.renderOrder = 16;
    cab.add(shaftPlane);
    shaftMats.push(shaftMat);

    return { cab, raincoatG, causticMat, doorPivot };
  }

  // ------------------------------------------------------------------
  // roof equipment
  // ------------------------------------------------------------------
  function addRoofGear(cab, cfg) {
    const { w, l, h } = cfg;
    const gear = new THREE.Group();
    gear.position.y = h + 0.05;
    cab.add(gear);
    // mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.95, 6), ironMat);
    mast.position.set(0, 0.47, -l / 2 + 0.25);
    gear.add(mast);
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.34, 4), ironMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 0.75, -l / 2 + 0.25);
    gear.add(cross);
    const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
    mastLight.position.set(0, 0.97, -l / 2 + 0.25);
    gear.add(mastLight);
    // antenna whip
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.75, 4), ironMat);
    ant.position.set(w / 2 - 0.1, 0.36, l / 2 - 0.15);
    ant.rotation.z = 0.25;
    gear.add(ant);
    const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.06, 6), ironMat);
    antBase.position.set(w / 2 - 0.1, 0.03, l / 2 - 0.15);
    gear.add(antBase);
    if (cfg.radarDome) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.06, 10), whiteMat);
      base.position.set(0, 0.03, 0.1);
      gear.add(base);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, TAU, 0, Math.PI / 2), whiteMat);
      dome.position.set(0, 0.06, 0.1);
      gear.add(dome);
      addOutline(dome, 0.01);
    }
    let radarBar = null;
    if (cfg.radarBar) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 6), ironMat);
      ped.position.set(0, 0.07, 0.15);
      gear.add(ped);
      radarBar = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.035, 0.06), whiteMat);
      radarBar.add(bar);
      radarBar.position.set(0, 0.16, 0.15);
      gear.add(radarBar);
    }
    if (cfg.shadeFrame) {
      const frameMat = toon({ color: 0x8a9094, grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 60 } });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 5), frameMat);
        post.position.set(sx * (w / 2 + 0.05), 0.17, sz * (l / 2 + 0.05));
        gear.add(post);
      }
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, l + 0.14, 5), frameMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(sx * (w / 2 + 0.05), 0.34, 0);
        gear.add(rail);
      }
      for (let i = -1; i <= 1; i++) {
        const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, w + 0.14, 5), frameMat);
        crossBar.rotation.z = Math.PI / 2;
        crossBar.position.set(0, 0.34, i * (l / 2.6));
        gear.add(crossBar);
      }
      // rolled canvas on one rail
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, w + 0.1, 8), toon({ color: 0xd8c8a8, grad: GRAD_SOFT }));
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.37, -l / 2 - 0.02);
      gear.add(roll);
    }
    return { gear, radarBar };
  }

  // ------------------------------------------------------------------
  // assemble a boat
  // ------------------------------------------------------------------
  function makeBoat(cfg) {
    // cfg: { len, beam, cabin: null | {w,l,h,...}, bowNorth, name, open }
    const g = new THREE.Group();
    const depth = 0.92;
    const hull = new THREE.Mesh(makeHullGeometry(cfg.len, cfg.beam, depth), hullMat);
    hull.position.y = 0.04;
    hull.castShadow = true;
    g.add(hull);
    addOutline(hull, 0.022, 0x4a5a60);

    // deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(cfg.beam * 0.82, 0.05, cfg.len * 0.86), deckMat);
    deck.position.y = 0.30;
    deck.receiveShadow = true;
    g.add(deck);

    // gunwale rims
    for (const sx of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, cfg.len * 0.8), whiteMat);
      rim.position.set(sx * cfg.beam * 0.44, 0.47, 0);
      g.add(rim);
      // colored sheer stripe along the hull side (painted accent)
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, cfg.len * 0.72), toon({ color: cfg.trimColor || 0x3a5a8a, grad: GRAD_SOFT, wet: { specStrength: 0.4, shininess: 60 } }));
      stripe.position.set(sx * cfg.beam * 0.455, 0.36, 0);
      g.add(stripe);
    }
    // bow cap
    const bowCap = new THREE.Mesh(new THREE.BoxGeometry(cfg.beam * 0.3, 0.07, 0.3), whiteMat);
    bowCap.position.set(0, 0.5, -cfg.len * 0.42);
    g.add(bowCap);

    // name plate on the water side
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), toon({ map: boatPlateTexture(cfg.name), grad: GRAD_SOFT }));
    plate.position.set(-cfg.beam * 0.46, 0.28, -cfg.len * 0.22);
    plate.rotation.y = -Math.PI / 2;
    g.add(plate);

    // cleats
    for (const cz of [-cfg.len * 0.3, cfg.len * 0.3]) {
      const cleat = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), ironMat);
      cleat.rotation.x = Math.PI / 2;
      cleat.position.set(cfg.beam * 0.4, 0.52, cz);
      g.add(cleat);
    }

    let cabinInfo = null;
    let roofInfo = null;
    if (cfg.cabin) {
      const c = cfg.cabin;
      cabinInfo = makeCabin(c);
      cabinInfo.cab.position.set(0, 0.32, c.zOff || 0);
      g.add(cabinInfo.cab);
      roofInfo = addRoofGear(cabinInfo.cab, c);
      // life ring on cabin side (water side)
      addLifeRing(cabinInfo.cab, -c.w / 2 - 0.06, 0.55, c.l * 0.2, Math.PI / 2);
    } else {
      // open boat interior
      const floor = new THREE.Mesh(new THREE.BoxGeometry(cfg.beam * 0.7, 0.03, cfg.len * 0.7), floorMat);
      floor.position.y = 0.12;
      g.add(floor);
      for (const tz of [-cfg.len * 0.18, cfg.len * 0.14]) {
        const thwart = new THREE.Mesh(new THREE.BoxGeometry(cfg.beam * 0.78, 0.05, 0.22), deckMat);
        thwart.position.set(0, 0.32, tz);
        g.add(thwart);
      }
      // outboard motor at stern
      const motor = new THREE.Group();
      const mBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.18), toon({ color: 0x5a6a70, grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 50 } }));
      mBody.position.y = 0.62;
      motor.add(mBody);
      const mCover = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.2), toon({ color: 0xe8e4d8, grad: GRAD_SOFT }));
      mCover.position.y = 0.78;
      motor.add(mCover);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), ironMat);
      shaft.position.y = 0.28;
      motor.add(shaft);
      const skeg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.14), ironMat);
      skeg.position.y = -0.02;
      motor.add(skeg);
      const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 5), ironMat);
      tiller.rotation.z = 1.1;
      tiller.position.set(-0.16, 0.66, 0.06);
      motor.add(tiller);
      motor.position.set(0, 0.1, cfg.len * 0.46);
      g.add(motor);
      // fish boxes + crate inside
      const boxMat = toon({ color: 0xe8e8e2, grad: GRAD_SOFT, wet: { specStrength: 0.4, shininess: 50 } });
      const crateMat = toon({ color: 0x557aa8, grad: GRAD_SOFT, wet: { specStrength: 0.4, shininess: 50 } });
      for (let i = 0; i < 2; i++) {
        const fb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.3), boxMat);
        fb.position.set(-0.2 + i * 0.44, 0.24, cfg.len * 0.05);
        fb.rotation.y = 0.1 * i;
        g.add(fb);
      }
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.28), crateMat);
      crate.position.set(0.15, 0.25, -cfg.len * 0.12);
      g.add(crate);
      // oars
      for (const s of [-1, 1]) {
        const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 5), deckMat);
        oar.rotation.z = Math.PI / 2;
        oar.rotation.y = 0.15 * s;
        oar.position.set(0, 0.36, -cfg.len * 0.02 + s * 0.12);
        g.add(oar);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.1), deckMat);
        blade.position.set(s * 0.75, 0.36, -cfg.len * 0.02 + s * 0.12);
        g.add(blade);
      }
      // coiled rope + bucket
      for (let i = 0; i < 2; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.12 - i * 0.02, 0.025, 5, 10), ropeThin);
        coil.rotation.x = Math.PI / 2;
        coil.position.set(-0.25, 0.16 + i * 0.04, cfg.len * 0.2);
        g.add(coil);
      }
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.16, 8, 1, true), toon({ color: 0x7a9aa8, grad: GRAD_SOFT, side: THREE.DoubleSide }));
      bucket.position.set(0.28, 0.2, cfg.len * 0.22);
      g.add(bucket);
      addLifeRing(g, -cfg.beam * 0.46, 0.42, cfg.len * 0.1, Math.PI / 2);
    }

    // tire fenders on the quay side (+x)
    const fenders = [];
    for (const fz of [-cfg.len * 0.22, cfg.len * 0.18]) {
      fenders.push(addTireFender(g, cfg.beam * 0.52, 0.18, fz, rand() * TAU));
    }
    // rain beads along the gunwale (warm glints)
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
    for (let i = 0; i < 6; i++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012 + rand() * 0.008, 5, 4), beadMat);
      const sx = rand() > 0.5 ? 1 : -1;
      bead.position.set(sx * cfg.beam * 0.44, 0.51, (rand() - 0.5) * cfg.len * 0.7);
      g.add(bead);
    }

    // drip emitters at the gunwale
    dripEmitters.push({
      getPos: () => g.localToWorld(new THREE.Vector3(-cfg.beam * 0.44, 0.44, -cfg.len * 0.3)),
      rate: 0.35, phase: rand()
    });
    dripEmitters.push({
      getPos: () => g.localToWorld(new THREE.Vector3(cfg.beam * 0.44, 0.44, cfg.len * 0.25)),
      rate: 0.28, phase: rand()
    });
    // gull perch on the bow rail
    perchPoints.push({
      getPos: () => g.localToWorld(new THREE.Vector3(0, 0.56, -cfg.len * 0.42)),
      kind: 'boat'
    });

    return { g, fenders, cabinInfo, roofInfo, cfg };
  }

  // ------------------------------------------------------------------
  // the four berth boats
  // ------------------------------------------------------------------
  const berthX = 11.9;
  const defs = [
    { z: L.berthZ[0], len: 4.0, beam: 1.4, cabin: null, name: '波千鳥', bowNorth: true, phase: 0.0, trimColor: 0x4a8a8a },
    {
      z: L.berthZ[1], len: 5.0, beam: 1.6, name: '太陽丸', bowNorth: false, phase: 1.3, trimColor: 0x3a5a8a,
      cabin: { w: 1.05, l: 1.7, h: 0.82, zOff: 0.55, radarBar: false, radarDome: false, shadeFrame: false }
    },
    {
      z: L.berthZ[2], len: 5.6, beam: 1.75, name: '漁風', bowNorth: true, phase: 2.6, trimColor: 0xb04a3a,
      cabin: { w: 1.2, l: 2.0, h: 0.88, zOff: -0.5, radarBar: false, radarDome: true, shadeFrame: true }
    },
    {
      z: L.berthZ[3], len: 5.2, beam: 1.65, name: '春風丸', bowNorth: true, phase: 3.9, departing: true, trimColor: 0x4a7a5a,
      cabin: { w: 1.1, l: 1.85, h: 0.85, zOff: -0.45, radarBar: true, radarDome: false, shadeFrame: false }
    }
  ];
  for (const d of defs) {
    const b = makeBoat(d);
    b.baseY = -0.06;
    b.g.position.set(berthX, b.baseY, d.z);
    // bow north = bow toward -z; model bow is at -z already, so bowNorth => ry=0
    b.g.rotation.y = d.bowNorth ? 0 : Math.PI;
    b.home = { x: berthX, z: d.z, ry: b.g.rotation.y };
    b.phase = d.phase;
    b.departing = !!d.departing;
    group.add(b.g);
    boats.push(b);
  }

  // ------------------------------------------------------------------
  // wake ribbon for the departing boat
  // ------------------------------------------------------------------
  const WAKE_N = 16;
  const wakeGeo = new THREE.BufferGeometry();
  const wakePos = new Float32Array(WAKE_N * 2 * 3);
  const wakeAlpha = new Float32Array(WAKE_N * 2);
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
  wakeGeo.setAttribute('alpha', new THREE.BufferAttribute(wakeAlpha, 1));
  const wakeIdx = [];
  for (let i = 0; i < WAKE_N - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
    wakeIdx.push(a, b, c, b, d, c);
  }
  wakeGeo.setIndex(wakeIdx);
  const wakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
      attribute float alpha;
      varying float vA;
      void main() {
        vA = alpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying float vA;
      void main() {
        gl_FragColor = vec4( 0.96, 0.98, 0.97, vA * uOpacity );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.frustumCulled = false;
  wake.renderOrder = 12;
  wake.layers.set(1);
  scene.add(wake);
  // stern foam puffs
  const foamTex = foamTexture(43);
  const sternFoams = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.7), new THREE.MeshBasicMaterial({
      map: foamTex, transparent: true, opacity: 0, depthWrite: false
    }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 12;
    m.layers.set(1);
    scene.add(m);
    sternFoams.push(m);
  }

  // ------------------------------------------------------------------
  // distant boats beyond the far breakwater
  // ------------------------------------------------------------------
  const distantBoats = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const hullM = toon({ color: 0x8aa0a8, grad: GRAD_SOFT });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 0.6), hullM);
    hull.position.y = 0.1;
    g.add(hull);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.45), toon({ color: 0xd8dcd8, grad: GRAD_SOFT }));
    cab.position.set(-0.2, 0.45, 0);
    g.add(cab);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), hullM);
    mast.position.set(0.4, 0.6, 0);
    g.add(mast);
    g.visible = false;
    scene.add(g);
    distantBoats.push(g);
  }

  // ------------------------------------------------------------------
  const departing = boats.find(b => b.departing);
  const causticMats = boats.map(b => b.cabinInfo ? b.cabinInfo.causticMat : null).filter(Boolean);

  function update(T) {
    // shared caustic drift
    texCaustic.offset.x = (T * 0.011) % 1;
    texCaustic.offset.y = (T * 0.008) % 1;
    for (const m of causticMats) m.opacity = 0.30 + 0.12 * Math.sin(T * 0.6);
    const sf = sunFactor(T);
    for (const m of shaftMats) m.opacity = 0.05 + 0.10 * sf;

    for (const b of boats) {
      const home = b.home;
      const g = gustState(T - gustDelay(home.x, home.z)).env;
      const wk = wakeRock(T, home.x, home.z);
      if (b.departing) {
        const s = boatSchedule(T);
        if (s.phase === 'moored') {
          b.g.position.set(home.x, b.baseY + Math.sin(T * 1.05 + b.phase) * 0.025, home.z);
          b.g.rotation.y = home.ry;
          b.g.rotation.z = Math.sin(T * 0.9 + b.phase) * 0.018 + g * 0.02;
          b.g.rotation.x = Math.sin(T * 0.7 + b.phase * 1.3) * 0.012;
          wakeMat.uniforms.uOpacity.value = 0;
          for (const f of sternFoams) f.material.opacity = 0;
        } else {
          let u;
          if (s.phase === 'out') u = s.u * 0.45;
          else if (s.phase === 'loop') u = 0.45 + s.u * 0.30;
          else u = 0.75 + s.u * 0.25;
          const p = boatPathAt(u);
          const tg = boatPathTangent(u);
          b.g.position.set(p.x, b.baseY + Math.sin(T * 2.2) * 0.03, p.z);
          // deterministic heading straight from the path tangent
          b.g.rotation.y = Math.atan2(-tg.x, -tg.z);
          // roll into turns from path curvature
          const tg2 = boatPathTangent(clamp(u + 0.02, 0, 1));
          const cross = tg.x * tg2.z - tg.z * tg2.x;
          b.g.rotation.z = Math.sin(T * 1.8) * 0.03 + clamp(cross * 6, -0.25, 0.25);
          b.g.rotation.x = Math.sin(T * 1.5) * 0.02;
          // wake ribbon
          wakeMat.uniforms.uOpacity.value = 0.55;
          const pos = wakeGeo.attributes.position;
          const alp = wakeGeo.attributes.alpha;
          for (let k = 0; k < WAKE_N; k++) {
            const uk = clamp(u - k * 0.011, 0, 1);
            const pk = boatPathAt(uk);
            const tk = boatPathTangent(uk);
            const px = -tk.z, pz = tk.x; // perpendicular
            const wdt = 0.14 + k * 0.035;
            const fade = Math.pow(Math.max(0, 1 - k / WAKE_N), 1.6);
            pos.setXYZ(k * 2, pk.x + px * wdt, 0.06, pk.z + pz * wdt);
            pos.setXYZ(k * 2 + 1, pk.x - px * wdt, 0.06, pk.z - pz * wdt);
            alp.setX(k * 2, fade * 0.85);
            alp.setX(k * 2 + 1, fade * 0.85);
          }
          pos.needsUpdate = true;
          alp.needsUpdate = true;
          // stern foam
          const stern = boatPathAt(clamp(u - 0.008, 0, 1));
          sternFoams.forEach((f, i) => {
            f.position.set(stern.x + (i - 1) * 0.25, 0.07, stern.z + (i % 2) * 0.2);
            f.material.opacity = 0.3 - i * 0.08;
            const sc = 0.7 + Math.sin(T * 3 + i * 2) * 0.1;
            f.scale.set(sc, sc, 1);
          });
        }
      } else {
        b.g.position.y = b.baseY + Math.sin(T * 1.05 + b.phase) * 0.025 + wk * 0.02;
        b.g.rotation.z = Math.sin(T * 0.9 + b.phase) * 0.018 + g * 0.03 + wk * 0.05;
        b.g.rotation.x = Math.sin(T * 0.7 + b.phase * 1.3) * 0.012 + g * 0.015 + wk * 0.03;
      }
      // fenders sway; occasional bigger swing as they nudge the wall
      for (const f of b.fenders) {
        const nudge = Math.pow(Math.max(0, Math.sin(T * 0.37 + f.phase)), 8) * 0.22;
        f.g.rotation.z = Math.sin(T * 1.3 + f.phase) * 0.2 + g * 0.15 + nudge;
        f.g.rotation.x = Math.sin(T * 1.1 + f.phase * 1.4) * 0.1;
      }
      // raincoat sway + radar bar spin
      if (b.cabinInfo) {
        b.cabinInfo.raincoatG.rotation.z = Math.sin(T * 1.4 + b.phase) * 0.05 + g * 0.06;
      }
      if (b.roofInfo && b.roofInfo.radarBar) {
        b.roofInfo.radarBar.rotation.y = T * 2.2;
      }
    }

    // distant boats
    const dbs = distantBoatState(T);
    distantBoats.forEach((g, i) => {
      if (!dbs || i > 0) { g.visible = false; return; }
      g.visible = true;
      const x = lerp(-22.5, 11.5, dbs.u) * (dbs.dir > 0 ? 1 : 1);
      const xx = dbs.dir > 0 ? lerp(-22.5, 11.5, dbs.u) : lerp(11.5, -22.5, dbs.u);
      g.position.set(xx, 0, -23.3);
      g.rotation.y = dbs.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      // fade near the edges of the base
      const edge = Math.min(dbs.u, 1 - dbs.u);
      const op = clamp(edge * 6, 0, 1);
      g.traverse(o => {
        if (o.material) {
          o.material.transparent = true;
          o.material.opacity = op;
        }
      });
    });
  }

  return { group, update, boats, dripEmitters, perchPoints, departing };
}
