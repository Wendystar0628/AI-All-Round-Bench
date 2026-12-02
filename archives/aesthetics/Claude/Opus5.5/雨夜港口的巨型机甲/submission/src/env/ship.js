// Container ship (300 m) moored along the quay, half loaded, gently heaving.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxG, beam } from './cranes.js';
import { mulberry32 } from '../materials/noise.js';

// hull in local coords: x 0 (stern) .. 300 (bow), y 0 (keel) .. 26 (deck), z +-22.5
function hullSection(x) {
  // returns polygon [[y,z],...] for loft axis 'x' (a=y, b=z)
  let hb = 22.5, bot = 21.0, yb = 0, rb = 3.2, flare = 0;
  if (x < 14) { const t = x / 14; hb = 20.5 + t * 2; bot = 10 + t * 10; yb = 6.5 - t * 6.5; rb = 4 + (1 - t) * 3; }
  else if (x > 215) {
    const t = (x - 215) / 85; // 0..1 toward bow
    hb = 22.5 - Math.pow(t, 1.8) * 21.5; bot = Math.max(0.6, 21 - t * 26); rb = 3 + t * 6; flare = t * 4;
    yb = 0;
  }
  const deck = 26, pts = [];
  // starboard (z<0) from deck down to bottom, across, up port side
  const n = 7;
  const side = (s) => {
    const arr = [];
    arr.push([deck, s * hb]);
    arr.push([deck - 6, s * Math.max(hb - flare * 0.6, bot)]);
    arr.push([yb + rb + 6, s * Math.max(hb - flare, bot)]);
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI / 2;
      const zz = Math.max(bot - rb, 0.2) + Math.cos(a) * rb * 1.0;
      arr.push([yb + rb - Math.sin(a) * rb, s * Math.min(zz, Math.max(hb - flare, bot))]);
    }
    return arr;
  };
  const sb = side(-1), pt = side(1).reverse();
  return sb.concat(pt);
}

export function buildShip(G, matHull, matDeck, matWhite, containerSys) {
  const ship = new THREE.Group();
  ship.name = 'ship';
  // hull via loft
  const stations = [0, 4, 10, 18, 40, 120, 200, 230, 250, 265, 278, 288, 295, 299.5];
  const secs = stations.map(x => ({ c: x, pts: G.resample(hullSection(x), 40) }));
  const hull = G.loft(secs, { axis: 'x', capStart: true, capEnd: true, crease: 50 });
  // convert to standard geometry with uv-less attributes
  const hullG = new THREE.BufferGeometry();
  hullG.setAttribute('position', hull.attributes.position);
  hullG.setAttribute('normal', hull.attributes.normal);
  const hm = new THREE.Mesh(hullG, matHull);
  hm.castShadow = false; hm.receiveShadow = true;
  ship.add(hm);
  // deck plating / hatch covers
  const deckParts = [];
  deckParts.push(boxG(268, 0.6, 43, 140, 26.3, 0));
  for (let x = 30; x < 268; x += 13.4) deckParts.push(boxG(12.6, 1.2, 40, x, 27.0, 0));
  // bulwark at bow
  deckParts.push(boxG(26, 3.2, 1.0, 282, 27.8, 12.2, 0, -0.42, 0));
  deckParts.push(boxG(26, 3.2, 1.0, 282, 27.8, -12.2, 0, 0.42, 0));
  // lashing bridges between bays
  for (let x = 36.7; x < 262; x += 13.4) deckParts.push(boxG(1.2, 6, 42, x, 30, 0));
  const deckG = mergeGeometries(deckParts.map(g => g.toNonIndexed()));
  const dm = new THREE.Mesh(deckG, matDeck);
  dm.receiveShadow = true;
  ship.add(dm);
  // deckhouse near stern: stepped tiers, lit windows, bridge wings, funnel, lifeboats, radar mast
  const white = [], glassBoxes = [], darkB = [], colour = [], orange = [];
  const rw = mulberry32(31);
  const tiers = 9, tierH = 3.05, baseY = 26.6;
  for (let i = 0; i < tiers; i++) {
    const y0 = baseY + i * tierH;
    const halfW = 17.5 - Math.max(0, i - 5) * 1.2;
    const xb = 15.5 + i * 0.25, xf = 33.5 - (i > 6 ? 1.0 : 0);
    white.push(boxG(xf - xb, tierH - 0.25, halfW * 2, (xb + xf) / 2, y0 + tierH / 2, 0));
    white.push(boxG(xf - xb + 0.5, 0.22, halfW * 2 + 0.5, (xb + xf) / 2, y0 + tierH - 0.1, 0)); // deck lip
    // windows on the forward face (+x) and on both sides
    for (let z = -halfW + 1.4; z < halfW - 1.0; z += 1.75) if (rw() < 0.42) glassBoxes.push(boxG(0.15, 1.05, 1.0, xf + 0.06, y0 + 1.55, z));
    for (const s of [-1, 1]) for (let x = xb + 1.2; x < xf - 0.8; x += 1.8) if (rw() < 0.38) glassBoxes.push(boxG(1.0, 1.05, 0.15, x, y0 + 1.55, s * (halfW + 0.06)));
    for (let z = -halfW + 1.4; z < halfW - 1.0; z += 1.75) darkB.push(boxG(0.1, 1.05, 1.0, xf + 0.04, y0 + 1.55, z));
  }
  const bridgeY = baseY + tiers * tierH;
  white.push(boxG(15, 3.4, 47, 27.0, bridgeY + 1.7, 0));
  white.push(boxG(15.6, 0.5, 47.6, 27.0, bridgeY + 3.6, 0));
  for (let z = -22; z <= 22; z += 2.0) glassBoxes.push(boxG(0.2, 1.5, 1.6, 34.55, bridgeY + 1.9, z));
  darkB.push(boxG(0.12, 1.8, 46, 34.5, bridgeY + 1.9, 0));
  // railings around the tiers
  for (let i = 1; i <= tiers; i++) { const y = baseY + i * tierH + 0.6; darkB.push(boxG(0.08, 0.08, 36, 34.0, y, 0)); }
  // funnel with company band
  white.push(boxG(8.5, 14, 9.5, 12.5, baseY + 26, 0));
  colour.push(boxG(8.7, 3.0, 9.7, 12.5, baseY + 28.5, 0));
  darkB.push(boxG(8.7, 1.6, 9.7, 12.5, baseY + 33.6, 0));
  // radar mast + dish + antennas
  darkB.push(beam(new THREE.Vector3(27, bridgeY + 3.8, 0), new THREE.Vector3(27, bridgeY + 13, 0), 0.5));
  darkB.push(boxG(0.4, 0.4, 9, 27, bridgeY + 10.5, 0));
  darkB.push(boxG(0.35, 0.5, 5.5, 25.5, bridgeY + 7.5, 0, 0, 0.6, 0));
  for (const z of [-3.5, 3.5]) darkB.push(beam(new THREE.Vector3(27, bridgeY + 10.5, z), new THREE.Vector3(27, bridgeY + 14.5, z), 0.12));
  // lifeboats (orange) on both sides
  for (const s of [-1, 1]) {
    orange.push(boxG(8.5, 2.6, 3.0, 22, baseY + 8.5, s * 19.2));
    darkB.push(boxG(0.3, 3.2, 0.3, 18.5, baseY + 9.5, s * 18.6), boxG(0.3, 3.2, 0.3, 25.5, baseY + 9.5, s * 18.6));
  }
  // bow mast
  darkB.push(beam(new THREE.Vector3(280, 27, 0), new THREE.Vector3(280, 42, 0), 0.45));
  const wm = new THREE.Mesh(mergeGeometries(white.map(g => g.toNonIndexed())), matWhite);
  ship.add(wm);
  const lightsG = mergeGeometries(glassBoxes.map(g => g.toNonIndexed()));
  const lm = new THREE.Mesh(lightsG, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.52).multiplyScalar(3.0), toneMapped: false }));
  ship.add(lm);
  const dk = new THREE.Mesh(mergeGeometries(darkB.map(g => g.toNonIndexed())), matDeck);
  ship.add(dk);
  const colourMat = new THREE.MeshStandardMaterial({ color: 0x1e4f8a, roughness: 0.5, metalness: 0.2 });
  ship.add(new THREE.Mesh(mergeGeometries(colour.map(g => g.toNonIndexed())), colourMat));
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xd2581a, roughness: 0.5, metalness: 0.1, emissive: 0x200800 });
  ship.add(new THREE.Mesh(mergeGeometries(orange.map(g => g.toNonIndexed())), orangeMat));
  // hull name (outer side = local -z) near stern and bow
  {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 2048, 256);
    g.fillStyle = '#d9d9d2'; g.font = '700 170px "Bahnschrift", "Barlow Condensed", sans-serif'; g.textBaseline = 'middle';
    g.fillText('MERIDIAN  TIDE', 40, 132);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const [x, len] of [[48, 60], [232, 46]]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(len, len / 8), m);
      pl.position.set(x, 21.0, -22.62);
      pl.rotation.y = Math.PI;
      ship.add(pl);
    }
  }
  // containers on deck (half loaded): bays along x, rows across, tiers
  const rnd = mulberry32(99);
  const list = [];
  for (let x = 30, bay = 0; x < 262; x += 13.4, bay++) {
    const full = rnd() < 0.62;
    if (!full) {
      if (rnd() < 0.5) continue;
    }
    const maxT = full ? 3 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 2);
    for (let r = 0; r < 16; r++) {
      const z = -19.5 + r * 2.6;
      let tiers = Math.max(0, maxT - (rnd() < 0.25 ? Math.floor(rnd() * 3) : 0));
      if (x > 240) tiers = Math.min(tiers, Math.max(0, Math.floor(6 - Math.abs(z) * 0.35)));
      for (let t = 0; t < tiers; t++) list.push({ x, y: 27.6 + 1.3 + t * 2.6, z, rotY: 0 });
    }
  }
  const cont = containerSys.makeInstances(list, 777);
  ship.add(cont);
  // navigation / deck lights
  const navPts = [new THREE.Vector3(27, bridgeY + 14.8, 0), new THREE.Vector3(280, 42.5, 0), new THREE.Vector3(27, bridgeY + 2.2, 23.8), new THREE.Vector3(27, bridgeY + 2.2, -23.8)];
  return { ship, navPts, deckLights: [new THREE.Vector3(60, 34, 0), new THREE.Vector3(150, 34, 0), new THREE.Vector3(230, 34, 0)] };
}
