import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, GRAD_SOFT, GRAD_MID } from './materials.js';
import {
  corrugatedTexture, shutterTexture, plasterTexture, woodTexture, roofTileTexture,
  blackboardTexture, timetableTexture, radioDialTexture, clockTexture, coopSignTexture,
  shaftTexture, causticsTexture, softCircleTexture, glassTexture, rustTexture
} from './textures.js';
import { sunFactor } from './env.js';
import { rng, TAU, clamp, lerp } from './util.js';

// ---------------------------------------------------------------------------
// Buildings with clearly visible interiors:
//  - fishery co-op warehouse: half-raised shutter, stacked boxes, freezer,
//    scale, rain boots, blackboard, wet floor with ice, high-window light
//    shafts and ceiling caustics.
//  - waiting room: floor-to-ceiling glass, bench, timetable, radio, kettle,
//    pothos, tilted wall clock.
// ---------------------------------------------------------------------------

function tclone(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function createBuildings(scene, water) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(9090);
  const shaftMats = [];
  const causticMats = [];

  const texCorr = corrugatedTexture(91);
  const texShutter = shutterTexture(93);
  const texPlaster = plasterTexture(95);
  const texWood = woodTexture(51);
  const texRoof = roofTileTexture(61, '#8a99a2');
  const texGlass = glassTexture(true);
  const texCaustic = causticsTexture(47);
  const texShaft = shaftTexture();

  const wallMat = toon({ map: tclone(texCorr, 3, 1.5), grad: GRAD_SOFT, emissive: 0x141818, wet: { specStrength: 0.3, shininess: 40 } });
  const plasterMat = toon({ map: tclone(texPlaster, 2, 1), grad: GRAD_SOFT });
  const roofMat = toon({ map: tclone(texRoof, 4, 2), grad: GRAD_MID });
  const woodMat = toon({ map: tclone(texWood, 2, 1), color: 0xb09a78, grad: GRAD_SOFT });
  const darkWoodMat = toon({ map: tclone(texWood, 1, 1), color: 0xa08060, grad: GRAD_MID });
  const glassMat = new THREE.MeshBasicMaterial({
    map: texGlass, color: 0xd8eef0, transparent: true, opacity: 0.10,
    side: THREE.DoubleSide, depthWrite: false
  });
  const frameMat = toon({ color: 0x5a6a70, grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 60 } });
  const concreteMat = toon({ color: 0xb8bfbc, grad: GRAD_MID, wet: { specStrength: 0.4, shininess: 50 } });

  // =====================================================================
  // Warehouse
  // =====================================================================
  const W = L.warehouse; // x0,x1,z0,z1,h ; door on north face (z0)
  const wh = new THREE.Group();
  group.add(wh);
  const floorY = L.quayY;
  const cx = (W.x0 + W.x1) / 2;
  const cz = (W.z0 + W.z1) / 2;
  const ww = W.x1 - W.x0;
  const wd = W.z1 - W.z0;

  // floor slab (interior floor, wet concrete)
  const wFloor = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.12, wd), toon({ color: 0x7e8880, grad: GRAD_MID, wet: { specStrength: 0.6, shininess: 80 } }));
  wFloor.position.set(cx, floorY + 0.06, cz);
  wFloor.receiveShadow = true;
  wh.add(wFloor);

  const wallH = W.h;
  const doorW = 3.0;
  const doorH = 3.0;
  const wallT = 0.18;

  function wallBox(w, h, d, x, y, z, mat = wallMat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    wh.add(m);
    return m;
  }

  // north wall (z0) with door opening
  const nSideW = (ww - doorW) / 2;
  wallBox(nSideW, wallH, wallT, W.x0 + nSideW / 2, floorY + wallH / 2, W.z0 + wallT / 2);
  wallBox(nSideW, wallH, wallT, W.x1 - nSideW / 2, floorY + wallH / 2, W.z0 + wallT / 2);
  wallBox(doorW, wallH - doorH, wallT, cx, floorY + doorH + (wallH - doorH) / 2, W.z0 + wallT / 2);
  // south wall with two high windows
  const winY0 = floorY + 3.3, winY1 = floorY + 4.1;
  const winW = 1.1;
  const winXs = [cx - 2.2, cx + 2.2];
  // segments: bottom strip, top strip, and pillars between windows
  wallBox(ww, winY0 - floorY, wallT, cx, floorY + (winY0 - floorY) / 2, W.z1 - wallT / 2);
  wallBox(ww, floorY + wallH - winY1, wallT, cx, winY1 + (floorY + wallH - winY1) / 2, W.z1 - wallT / 2);
  {
    // pillars between/around windows
    const edges = [W.x0, winXs[0] - winW / 2, winXs[0] + winW / 2, winXs[1] - winW / 2, winXs[1] + winW / 2, W.x1];
    for (let i = 0; i < edges.length; i += 2) {
      const x0 = edges[i], x1 = edges[i + 1];
      if (x1 - x0 > 0.01) wallBox(x1 - x0, winY1 - winY0, wallT, (x0 + x1) / 2, (winY0 + winY1) / 2, W.z1 - wallT / 2);
    }
    // window glass + frames
    for (const wx of winXs) {
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(winW, winY1 - winY0), glassMat);
      gl.position.set(wx, (winY0 + winY1) / 2, W.z1 - wallT / 2);
      wh.add(gl);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.1, 0.06, 0.08), frameMat);
      fr.position.set(wx, winY0, W.z1 - wallT / 2);
      wh.add(fr);
      const fr2 = fr.clone();
      fr2.position.y = winY1;
      wh.add(fr2);
      // mullion
      const mu = new THREE.Mesh(new THREE.BoxGeometry(0.05, winY1 - winY0, 0.06), frameMat);
      mu.position.set(wx, (winY0 + winY1) / 2, W.z1 - wallT / 2);
      wh.add(mu);
    }
  }
  // east + west walls (west wall gets one high window)
  wallBox(wallT, wallH, wd, W.x0 + wallT / 2, floorY + wallH / 2, cz);
  {
    // west wall with high window opening
    const wWinZ = cz + 1.5, wWinW = 1.0;
    // rebuild west wall in segments
    wh.remove(wh.children[wh.children.length - 1]);
    const zSegs = [[W.z0, wWinZ - wWinW / 2], [wWinZ + wWinW / 2, W.z1]];
    for (const [z0, z1] of zSegs) {
      wallBox(wallT, wallH, z1 - z0, W.x0 + wallT / 2, floorY + wallH / 2, (z0 + z1) / 2);
    }
    wallBox(wallT, winY0 - floorY, wWinW, W.x0 + wallT / 2, floorY + (winY0 - floorY) / 2, wWinZ);
    wallBox(wallT, floorY + wallH - winY1, wWinW, W.x0 + wallT / 2, winY1 + (floorY + wallH - winY1) / 2, wWinZ);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(wWinW, winY1 - winY0), glassMat);
    gl.rotation.y = Math.PI / 2;
    gl.position.set(W.x0 + wallT / 2, (winY0 + winY1) / 2, wWinZ);
    wh.add(gl);
  }
  // east wall solid
  wallBox(wallT, wallH, wd, W.x1 - wallT / 2, floorY + wallH / 2, cz);

  // dark interior liner panels so the light shafts read against shade
  {
    const linerMat = toon({ color: 0x5a6258, grad: GRAD_MID, emissive: 0x0c0e0c });
    const mk = (w, h, x, y, z, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), linerMat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.receiveShadow = true;
      wh.add(m);
    };
    mk(ww - 0.4, wallH - 0.3, cx, floorY + wallH / 2, W.z1 - wallT - 0.01, Math.PI);       // south wall inner
    mk(wd - 0.4, wallH - 0.3, W.x0 + wallT + 0.01, floorY + wallH / 2, cz, Math.PI / 2);   // west wall inner
    mk(wd - 0.4, wallH - 0.3, W.x1 - wallT - 0.01, floorY + wallH / 2, cz, -Math.PI / 2);  // east wall inner
    // north wall inner: two segments beside the door + above it
    const nSideW2 = (ww - doorW) / 2 - 0.1;
    mk(nSideW2, wallH - 0.3, W.x0 + wallT + nSideW2 / 2, floorY + wallH / 2, W.z0 + wallT + 0.01, 0);
    mk(nSideW2, wallH - 0.3, W.x1 - wallT - nSideW2 / 2, floorY + wallH / 2, W.z0 + wallT + 0.01, 0);
    mk(doorW, wallH - doorH - 0.2, cx, floorY + doorH + (wallH - doorH) / 2, W.z0 + wallT + 0.01, 0);
  }

  // gable roof (ridge along x)
  {
    const roofH = 0.75;
    const rl = wd / 2 / Math.cos(Math.atan2(roofH, wd / 2)) + 0.3;
    const ang = Math.atan2(roofH, wd / 2);
    for (const s of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.5, 0.1, rl), roofMat);
      slab.position.set(cx, floorY + wallH + roofH / 2, cz + s * wd / 4);
      slab.rotation.x = s * ang;
      slab.castShadow = true;
      wh.add(slab);
      addOutline(slab, 0.02, 0x3a4a52);
    }
    // gable end triangles
    const triShape = new THREE.Shape();
    triShape.moveTo(-wd / 2, 0);
    triShape.lineTo(wd / 2, 0);
    triShape.lineTo(0, roofH);
    triShape.closePath();
    const gableMat = toon({ color: 0xaebabc, grad: GRAD_SOFT });
    for (const sx of [W.x0, W.x1]) {
      const tri = new THREE.Mesh(new THREE.ShapeGeometry(triShape), gableMat);
      tri.rotation.y = Math.PI / 2;
      tri.position.set(sx + (sx === W.x0 ? wallT : -wallT), floorY + wallH, cz);
      wh.add(tri);
    }
  }

  // half-raised shutter door
  {
    const shutterH = 1.5; // covers the top half of the opening
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(doorW, shutterH, 0.06), toon({ map: tclone(texShutter, 2, 1), grad: GRAD_MID, wet: { specStrength: 0.35, shininess: 50 } }));
    shutter.position.set(cx, floorY + doorH - shutterH / 2, W.z0 + 0.1);
    shutter.castShadow = true;
    wh.add(shutter);
    addOutline(shutter, 0.015);
    // shutter roll
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, doorW, 10), toon({ map: tclone(texShutter, 2, 0.3), grad: GRAD_MID }));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(cx, floorY + doorH + 0.05, W.z0 + 0.22);
    wh.add(roll);
    // door frame
    for (const s of [-1, 1]) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorH + 0.1, 0.14), frameMat);
      fr.position.set(cx + s * (doorW / 2 + 0.05), floorY + doorH / 2, W.z0 + 0.08);
      wh.add(fr);
    }
    const frTop = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 0.12, 0.14), frameMat);
    frTop.position.set(cx, floorY + doorH + 0.06, W.z0 + 0.08);
    wh.add(frTop);
    // co-op sign above the door
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), toon({ map: coopSignTexture(), grad: GRAD_SOFT }));
    sign.position.set(cx, floorY + doorH + 0.75, W.z0 - 0.01);
    sign.rotation.y = Math.PI;
    wh.add(sign);
    // exterior lamp above door
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), frameMat);
    lampArm.position.set(cx, floorY + doorH + 1.35, W.z0 - 0.15);
    wh.add(lampArm);
    const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 8), frameMat);
    lampShade.position.set(cx, floorY + doorH + 1.28, W.z0 - 0.3);
    wh.add(lampShade);
    const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
    lampBulb.position.set(cx, floorY + doorH + 1.22, W.z0 - 0.3);
    wh.add(lampBulb);
  }

  // ---------------- warehouse interior ----------------
  const wi = new THREE.Group();
  wh.add(wi);
  const inFloorY = floorY + 0.12;

  // stacked fish boxes along the west wall
  const boxWhite = toon({ color: 0xe8e8e2, grad: GRAD_SOFT, wet: { specStrength: 0.45, shininess: 60 } });
  const boxBlue = toon({ color: 0x557aa8, grad: GRAD_SOFT, wet: { specStrength: 0.45, shininess: 60 } });
  function fishBoxStack(x, z, n, mat, ry = 0) {
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.26, 0.38), mat);
      b.position.set(x + (rand() - 0.5) * 0.05, inFloorY + 0.13 + i * 0.27, z + (rand() - 0.5) * 0.05);
      b.rotation.y = ry + (rand() - 0.5) * 0.12;
      b.castShadow = true;
      b.receiveShadow = true;
      wi.add(b);
      // lid rim
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.04, 0.40), mat);
      rim.position.set(b.position.x, b.position.y + 0.13, b.position.z);
      rim.rotation.y = b.rotation.y;
      wi.add(rim);
    }
  }
  fishBoxStack(W.x0 + 0.8, W.z0 + 1.2, 5, boxWhite, 0.1);
  fishBoxStack(W.x0 + 0.8, W.z0 + 1.8, 4, boxBlue, -0.05);
  fishBoxStack(W.x0 + 1.5, W.z0 + 1.5, 3, boxWhite, 0.2);
  fishBoxStack(W.x1 - 1.0, W.z1 - 1.2, 4, boxBlue, 0.15);
  fishBoxStack(W.x1 - 1.6, W.z1 - 1.0, 2, boxWhite, -0.1);

  // freezer chest against the east wall
  {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.85, 1.3), toon({ color: 0xeef0ec, grad: GRAD_SOFT, wet: { specStrength: 0.5, shininess: 70 } }));
    fr.position.set(W.x1 - 0.6, inFloorY + 0.425, cz + 0.5);
    fr.castShadow = true;
    fr.receiveShadow = true;
    wi.add(fr);
    addOutline(fr, 0.015);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 1.34), toon({ color: 0xd8dcd8, grad: GRAD_SOFT }));
    lid.position.set(W.x1 - 0.6, inFloorY + 0.89, cz + 0.5);
    wi.add(lid);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), frameMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(W.x1 - 0.95, inFloorY + 0.7, cz + 0.5);
    wi.add(handle);
    // small "FROZEN" label
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.12), flat(0x557aa8));
    label.rotation.y = -Math.PI / 2;
    label.position.set(W.x1 - 0.985, inFloorY + 0.55, cz + 0.5);
    wi.add(label);
  }

  // platform scale
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.4), toon({ color: 0x8a9094, grad: GRAD_MID }));
    base.position.set(cx + 1.2, inFloorY + 0.04, cz - 0.8);
    wi.add(base);
    const plat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.45), toon({ color: 0xb8bec0, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 60 } }));
    plat.position.set(cx + 1.2, inFloorY + 0.1, cz - 0.8);
    wi.add(plat);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.9, 6), frameMat);
    col.position.set(cx + 1.2, inFloorY + 0.55, cz - 1.0);
    wi.add(col);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.12), toon({ color: 0xe8e4d8, grad: GRAD_SOFT }));
    head.position.set(cx + 1.2, inFloorY + 1.05, cz - 1.0);
    wi.add(head);
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), flat(0xf4f0e4));
    dial.position.set(cx + 1.2, inFloorY + 1.05, cz - 1.065);
    dial.rotation.y = Math.PI; // face the door (north)
    wi.add(dial);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.005), flat(0xb04a3a));
    needle.position.set(cx + 1.2, inFloorY + 1.07, cz - 1.07);
    needle.rotation.z = 0.6;
    needle.rotation.y = Math.PI;
    wi.add(needle);
  }

  // rain boots hanging on the east wall
  {
    const bootCols = [0x3a5a4a, 0x8a3a3a, 0x3a4a5a];
    for (let i = 0; i < 3; i++) {
      const bg = new THREE.Group();
      const mat = toon({ color: bootCols[i], grad: GRAD_SOFT, wet: { specStrength: 0.5, shininess: 70 } });
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.3, 8), mat);
        leg.position.set(s * 0.07, -0.15, 0);
        bg.add(leg);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.2), mat);
        foot.position.set(s * 0.07, -0.32, 0.05);
        bg.add(foot);
      }
      const hookBar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 5), frameMat);
      hookBar.rotation.z = Math.PI / 2;
      bg.add(hookBar);
      bg.position.set(W.x1 - 0.25, inFloorY + 1.9, W.z0 + 1.0 + i * 0.45);
      bg.rotation.y = -Math.PI / 2;
      wi.add(bg);
    }
    // wall rail for the boots
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6, 5), frameMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(W.x1 - 0.22, inFloorY + 1.95, W.z0 + 1.45);
    wi.add(rail);
  }

  // blackboard with auction prices on the south wall (faces the door)
  {
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.1), toon({ map: blackboardTexture(), grad: GRAD_SOFT }));
    bb.position.set(cx - 1.5, inFloorY + 1.7, W.z1 - 0.2);
    bb.rotation.y = Math.PI;
    wi.add(bb);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 0.05), darkWoodMat);
    frame.position.set(cx - 1.5, inFloorY + 1.7, W.z1 - 0.17);
    wi.add(frame);
  }

  // wet floor patches + scattered ice near the door
  {
    const wetMat = new THREE.MeshBasicMaterial({ color: 0x5a7a80, transparent: true, opacity: 0.28, depthWrite: false });
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(0.3 + rand() * 0.4, 12), wetMat);
      p.rotation.x = -Math.PI / 2;
      p.scale.y = 0.6;
      p.position.set(cx - 1 + rand() * 2.5, inFloorY + 0.005, W.z0 + 0.6 + rand() * 2.2);
      p.renderOrder = 4;
      wi.add(p);
    }
    const iceMat = toon({ color: 0xdff0f2, grad: GRAD_SOFT, wet: { specStrength: 0.8, shininess: 100 }, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 9; i++) {
      const ice = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + rand() * 0.07, 0), iceMat);
      ice.position.set(cx - 1.2 + rand() * 2.6, inFloorY + 0.04, W.z0 + 0.4 + rand() * 1.6);
      ice.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      wi.add(ice);
    }
    // melting puddle under the ice
    const melt = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), new THREE.MeshBasicMaterial({ color: 0x8fb8bc, transparent: true, opacity: 0.3, depthWrite: false }));
    melt.rotation.x = -Math.PI / 2;
    melt.scale.y = 0.7;
    melt.position.set(cx - 0.4, inFloorY + 0.004, W.z0 + 1.0);
    melt.renderOrder = 4;
    wi.add(melt);
  }

  // ceiling caustics
  {
    const mat = new THREE.MeshBasicMaterial({
      map: texCaustic, transparent: true, opacity: 0.35, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xbfe8e0
    });
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(ww - 0.6, wd - 0.6), mat);
    cp.rotation.x = Math.PI / 2;
    cp.position.set(cx, floorY + wallH - 0.15, cz);
    cp.renderOrder = 15;
    wh.add(cp);
    causticMats.push(mat);
  }

  // light shafts from the high windows (additive volumes)
  function addShaft(x, y, z, w, len, ry, rx) {
    const mat = new THREE.MeshBasicMaterial({
      map: texShaft, transparent: true, opacity: 0.16, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xfff0c8, side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.rotation.x = rx;
    m.renderOrder = 16;
    wh.add(m);
    shaftMats.push(mat);
    // cross plane for volume feel
    const m2 = m.clone();
    m2.rotation.y = ry + Math.PI / 2;
    m2.material = mat;
    wh.add(m2);
  }
  // sun comes from SSW-up; shafts slant down toward NNE inside
  for (const wx of winXs) {
    addShaft(wx, (winY0 + winY1) / 2 - 1.1, W.z1 - 1.6, 0.9, 3.4, 0, 0.62);
  }
  addShaft(W.x0 + 1.4, (winY0 + winY1) / 2 - 1.1, cz + 1.5, 0.8, 3.2, Math.PI / 2, 0.62);

  // bright rain streaks slanting through the light shafts (spec 8.2)
  const shaftRainMats = [];
  {
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfff6dc, transparent: true, opacity: 0.0,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 1.6 + (i % 3) * 0.5), streakMat.clone());
      m.position.set(winXs[i % 2] + (i - 2) * 0.18, floorY + 2.6 - (i % 3) * 0.35, W.z1 - 1.4 - (i % 2) * 0.5);
      m.rotation.x = 0.62;
      m.rotation.z = 0.28;
      m.renderOrder = 17;
      wh.add(m);
      shaftRainMats.push({ mesh: m, phase: i * 1.7 });
    }
  }

  // warm interior point light (kept gentle: the toon ramp floor would blow out
  // back faces if the light is strong or too close to a surface)
  const whLight = new THREE.PointLight(0xffe8c8, 5, 9, 2);
  whLight.position.set(cx, floorY + 2.6, W.z0 + 2.5);
  wh.add(whLight);

  // =====================================================================
  // Waiting room
  // =====================================================================
  const R = L.waitingRoom;
  const wr = new THREE.Group();
  group.add(wr);
  const rcx = (R.x0 + R.x1) / 2;
  const rcz = (R.z0 + R.z1) / 2;
  const rw = R.x1 - R.x0;
  const rd = R.z1 - R.z0;
  const rFloorY = L.quayY;
  const rWallH = R.h;

  // floor
  const rFloor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.12, rd), toon({ map: tclone(texWood, 3, 2), color: 0xb09a78, grad: GRAD_SOFT, wet: { specStrength: 0.4, shininess: 50 } }));
  rFloor.position.set(rcx, rFloorY + 0.06, rcz);
  rFloor.receiveShadow = true;
  wr.add(rFloor);

  // side walls (east/west) + back wall (south) in plaster with wood wainscot
  function rWall(w, h, d, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    wr.add(m);
    return m;
  }
  rWall(0.16, rWallH, rd, R.x0 + 0.08, rFloorY + rWallH / 2, rcz);
  rWall(0.16, rWallH, rd, R.x1 - 0.08, rFloorY + rWallH / 2, rcz);
  rWall(rw, rWallH, 0.16, rcx, rFloorY + rWallH / 2, R.z1 - 0.08);
  // wainscot
  for (const [w, d, x, z] of [[0.05, rd, R.x0 + 0.17, rcz], [0.05, rd, R.x1 - 0.17, rcz], [rw, 0.05, rcx, R.z1 - 0.17]]) {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), darkWoodMat);
    ws.position.set(x, rFloorY + 0.57, z);
    wr.add(ws);
  }
  // roof with overhang
  const rRoof = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.7, 0.14, rd + 0.7), roofMat);
  rRoof.position.set(rcx, rFloorY + rWallH + 0.07, rcz);
  rRoof.castShadow = true;
  wr.add(rRoof);
  addOutline(rRoof, 0.02, 0x3a4a52);
  const rFascia = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.74, 0.18, rd + 0.74), toon({ color: 0x5a6a70, grad: GRAD_MID }));
  rFascia.position.set(rcx, rFloorY + rWallH - 0.02, rcz);
  wr.add(rFascia);

  // floor-to-ceiling glass front (north face, z0)
  {
    const gz = R.z0 + 0.06;
    const paneH = rWallH - 0.25;
    const nPanes = 4;
    const paneW = (rw - 0.3) / nPanes;
    for (let i = 0; i < nPanes; i++) {
      const px = R.x0 + 0.15 + paneW * (i + 0.5);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(paneW - 0.06, paneH), glassMat);
      gl.position.set(px, rFloorY + 0.12 + paneH / 2, gz);
      gl.renderOrder = 20;
      gl.castShadow = true; // glass shades the interior
      wr.add(gl);
    }
    // mullions + top/bottom rails
    for (let i = 0; i <= nPanes; i++) {
      const px = R.x0 + 0.15 + paneW * i;
      const mu = new THREE.Mesh(new THREE.BoxGeometry(0.06, paneH, 0.08), frameMat);
      mu.position.set(px, rFloorY + 0.12 + paneH / 2, gz);
      mu.castShadow = true;
      wr.add(mu);
    }
    const railB = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.2, 0.1, 0.1), frameMat);
    railB.position.set(rcx, rFloorY + 0.17, gz);
    wr.add(railB);
    const railT = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.2, 0.12, 0.1), frameMat);
    railT.position.set(rcx, rFloorY + rWallH - 0.08, gz);
    wr.add(railT);
    // glass door in the middle (one pane is a door, slightly ajar)
    const doorPane = new THREE.Mesh(new THREE.PlaneGeometry(paneW - 0.1, paneH - 0.1), glassMat);
    doorPane.position.set(R.x0 + 0.15 + paneW * 1.5, rFloorY + 0.12 + paneH / 2, gz - 0.25);
    doorPane.rotation.y = -0.5;
    doorPane.renderOrder = 20;
    wr.add(doorPane);
    // door edge frame (thin bars along the pane edges)
    const dEdge = new THREE.Mesh(new THREE.BoxGeometry(0.04, paneH - 0.06, 0.04), frameMat);
    dEdge.position.set(R.x0 + 0.15 + paneW * 1.5 - Math.cos(0.5) * (paneW - 0.1) / 2, rFloorY + 0.12 + paneH / 2, gz - 0.25 + Math.sin(0.5) * (paneW - 0.1) / 2);
    dEdge.rotation.y = -0.5;
    wr.add(dEdge);
  }

  // ---------------- waiting room interior ----------------
  const ri = new THREE.Group();
  wr.add(ri);
  const riY = rFloorY + 0.12;

  // wooden bench along the west wall
  {
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 2.2), woodMat);
    seat.position.y = 0.42;
    seat.castShadow = true;
    bench.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 2.2), woodMat);
    back.position.set(-0.2, 0.72, 0);
    back.rotation.z = 0.12;
    bench.add(back);
    for (const sz of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.06), darkWoodMat);
      leg.position.set(0, 0.21, sz);
      bench.add(leg);
    }
    bench.position.set(R.x0 + 0.55, riY, rcz + 0.3);
    ri.add(bench);
    addOutline(seat, 0.012);
  }

  // timetable poster on the back wall
  {
    const tt = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.05), toon({ map: timetableTexture(), grad: GRAD_SOFT }));
    tt.position.set(rcx + 0.9, riY + 1.9, R.z1 - 0.17);
    tt.rotation.y = Math.PI;
    ri.add(tt);
  }

  // old radio on a small table
  {
    const table = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.4), darkWoodMat);
    table.position.set(R.x1 - 0.7, riY + 0.25, R.z1 - 0.6);
    table.castShadow = true;
    ri.add(table);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.16), toon({ map: tclone(texWood, 1, 1), color: 0x8a5a3a, grad: GRAD_MID }));
    radio.position.set(R.x1 - 0.7, riY + 0.6, R.z1 - 0.6);
    ri.add(radio);
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1), new THREE.MeshBasicMaterial({ map: radioDialTexture() }));
    dial.position.set(R.x1 - 0.7, riY + 0.63, R.z1 - 0.715);
    dial.rotation.y = Math.PI;
    ri.add(dial);
    for (const s of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 8), frameMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(R.x1 - 0.7 + s * 0.11, riY + 0.53, R.z1 - 0.69);
      ri.add(knob);
    }
    // antenna wire
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 3), frameMat);
    ant.position.set(R.x1 - 0.55, riY + 0.9, R.z1 - 0.6);
    ant.rotation.z = -0.4;
    ri.add(ant);
  }

  // corner: kettle + pothos on a small stand
  {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.4), darkWoodMat);
    stand.position.set(R.x0 + 0.5, riY + 0.275, R.z1 - 0.5);
    ri.add(stand);
    // electric kettle
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.2, 10), toon({ color: 0xd8dcd8, grad: GRAD_SOFT, wet: { specStrength: 0.6, shininess: 80 } }));
    kettle.position.set(R.x0 + 0.5, riY + 0.65, R.z1 - 0.5);
    ri.add(kettle);
    const kBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 10), frameMat);
    kBase.position.set(R.x0 + 0.5, riY + 0.565, R.z1 - 0.5);
    ri.add(kBase);
    const kHandle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 5, 10, Math.PI), frameMat);
    kHandle.position.set(R.x0 + 0.5, riY + 0.78, R.z1 - 0.5);
    ri.add(kHandle);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.1, 6), toon({ color: 0xd8dcd8, grad: GRAD_SOFT }));
    spout.position.set(R.x0 + 0.6, riY + 0.7, R.z1 - 0.5);
    spout.rotation.z = -0.9;
    ri.add(spout);
    // pothos pot + leaves
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.16, 10), toon({ color: 0xb86a4a, grad: GRAD_SOFT }));
    pot.position.set(R.x0 + 0.85, riY + 0.63, R.z1 - 0.45);
    ri.add(pot);
    const leafMat = toon({ color: 0x4e8a52, grad: GRAD_SOFT, side: THREE.DoubleSide });
    const leafMat2 = toon({ color: 0x6fae64, grad: GRAD_SOFT, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.05 + rand() * 0.03, 6, 4), i % 2 ? leafMat : leafMat2);
      leaf.scale.set(1, 0.25, 0.7);
      const a = rand() * TAU;
      leaf.position.set(
        R.x0 + 0.85 + Math.cos(a) * (0.05 + rand() * 0.12),
        riY + 0.75 + rand() * 0.18,
        R.z1 - 0.45 + Math.sin(a) * (0.05 + rand() * 0.12)
      );
      leaf.rotation.set(rand(), rand() * TAU, rand());
      ri.add(leaf);
    }
    // trailing vine
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(R.x0 + 0.85, riY + 0.72, R.z1 - 0.45),
      new THREE.Vector3(R.x0 + 0.95, riY + 0.5, R.z1 - 0.35),
      new THREE.Vector3(R.x0 + 0.9, riY + 0.25, R.z1 - 0.3),
      new THREE.Vector3(R.x0 + 0.95, riY + 0.05, R.z1 - 0.25)
    ]);
    const vine = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 8, 0.008, 4, false), leafMat);
    ri.add(vine);
    for (let i = 0; i < 4; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), leafMat2);
      leaf.scale.set(1, 0.25, 0.7);
      const p = vineCurve.getPoint(0.3 + i * 0.2);
      leaf.position.copy(p);
      leaf.position.x += 0.03;
      ri.add(leaf);
    }
  }

  // tilted wall clock
  {
    const clockG = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), toon({ map: clockTexture(), grad: GRAD_SOFT }));
    clockG.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 20), frameMat);
    clockG.add(rim);
    clockG.position.set(rcx - 1.0, riY + 2.3, R.z1 - 0.17);
    clockG.rotation.y = Math.PI;
    clockG.rotation.z = 0.14; // slightly crooked
    ri.add(clockG);
  }

  // ceiling light (fluorescent tube)
  {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
    tube.rotation.z = Math.PI / 2;
    tube.position.set(rcx, rFloorY + rWallH - 0.12, rcz);
    wr.add(tube);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softCircleTexture('255,244,214'), color: 0xfff0d0, transparent: true,
      opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    glow.scale.set(1.6, 0.8, 1);
    glow.position.set(rcx, rFloorY + rWallH - 0.15, rcz);
    wr.add(glow);
  }
  const wrLight = new THREE.PointLight(0xfff0d8, 6, 7.5, 2);
  wrLight.position.set(rcx, rFloorY + 2.5, rcz);
  wr.add(wrLight);

  // floor mat
  {
    const mat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.02, 0.6), toon({ color: 0x7a8a6a, grad: GRAD_SOFT }));
    mat.position.set(rcx, riY + 0.01, R.z0 + 0.8);
    ri.add(mat);
  }

  // ---- waiting room exterior details (east face, seen in wide shots) ----
  {
    // side door
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.9, 0.8), toon({ map: tclone(texWood, 1, 2), color: 0x8a6a4a, grad: GRAD_MID }));
    door.position.set(R.x1 + 0.01, rFloorY + 0.97, rcz + 1.2);
    wr.add(door);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.0, 0.9), frameMat);
    doorFrame.position.set(R.x1 - 0.01, rFloorY + 1.0, rcz + 1.2);
    wr.add(doorFrame);
    // small window
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.7), toon({ color: 0x5a7a88, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 80 } }));
    win.position.set(R.x1 + 0.01, rFloorY + 2.6, rcz - 1.0);
    wr.add(win);
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.8), flat(0xf0ece0));
    winFrame.position.set(R.x1 - 0.005, rFloorY + 2.6, rcz - 1.0);
    wr.add(winFrame);
    // drainpipe at the corner
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, rWallH, 6), toon({ color: 0x8a9094, grad: GRAD_MID }));
    pipe.position.set(R.x1 + 0.06, rFloorY + rWallH / 2, R.z1 - 0.1);
    wr.add(pipe);
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 6), toon({ color: 0x8a9094, grad: GRAD_MID }));
    elbow.rotation.z = Math.PI / 2.4;
    elbow.position.set(R.x1 + 0.14, rFloorY + 0.12, R.z1 - 0.1);
    wr.add(elbow);
    // wall lamp beside the door
    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.12), frameMat);
    lampBox.position.set(R.x1 + 0.08, rFloorY + 2.3, rcz + 1.9);
    wr.add(lampBox);
    const lampFace = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.12), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
    lampFace.rotation.y = Math.PI / 2;
    lampFace.position.set(R.x1 + 0.15, rFloorY + 2.3, rcz + 1.9);
    wr.add(lampFace);
    // small window on the south face (seen in wide shots)
    const sWin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.05), toon({ color: 0x5a7a88, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 80 } }));
    sWin.position.set(rcx - 1.2, rFloorY + 2.5, R.z1 + 0.01);
    wr.add(sWin);
    const sWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.65, 0.04), flat(0xf0ece0));
    sWinFrame.position.set(rcx - 1.2, rFloorY + 2.5, R.z1 - 0.005);
    wr.add(sWinFrame);
    // and one on the west face
    const wWin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.7), toon({ color: 0x5a7a88, grad: GRAD_MID, wet: { specStrength: 0.5, shininess: 80 } }));
    wWin.position.set(R.x0 - 0.01, rFloorY + 2.5, rcz + 1.0);
    wr.add(wWin);
    const wWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.8), flat(0xf0ece0));
    wWinFrame.position.set(R.x0 + 0.005, rFloorY + 2.5, rcz + 1.0);
    wr.add(wWinFrame);
  }

  // =====================================================================
  function update(T) {
    const sf = sunFactor(T);
    for (const m of shaftMats) m.opacity = 0.09 + 0.20 * sf;
    for (const sr of shaftRainMats) {
      const tw = 0.5 + 0.5 * Math.sin(T * 7.0 + sr.phase * 3.1);
      sr.mesh.material.opacity = (0.10 + 0.22 * sf) * (0.35 + 0.65 * tw);
      sr.mesh.position.y = floorY + 2.6 - ((T * 1.6 + sr.phase) % 1.2);
    }
    texCaustic.offset.x = (T * 0.010) % 1;
    texCaustic.offset.y = (T * 0.007) % 1;
    for (const m of causticMats) m.opacity = 0.22 + 0.14 * sf * (0.7 + 0.3 * Math.sin(T * 0.5));
    whLight.intensity = 5 * (1 - 0.3 * (1 - sf));
    wrLight.intensity = 6;
  }

  return { group, update };
}
