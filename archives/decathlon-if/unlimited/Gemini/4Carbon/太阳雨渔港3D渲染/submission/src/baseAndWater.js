import * as THREE from 'three';
import { PALETTE } from './palette.js';
import { mulberry32, fbm2D, clamp, lerp, smoothstep } from './prng.js';
import { createAnimeMaterial, addInkEdges, SHARED_ANIME_UNIFORMS } from './materials.js';

export function getSeabedHeight(x, z) {
  // Gently sloping gravel seabed: shallower near inner quay (-3.3), deeper toward outer corner (-4.45)
  const distOuter = clamp((x + 6) * 0.025 + (14 - z) * 0.012, 0, 1);
  const base = lerp(-3.35, -4.45, distOuter);
  const undul = (fbm2D(x * 0.16 + 11.3, z * 0.16 + 7.1, 3) - 0.5) * 0.42;
  return clamp(base + undul, -4.65, -3.05);
}

/**
 * Builds an authentic 4-pod tetrahedral Tetrapod (消波块) geometry with flat beveled pod tips.
 */
function createTetrapodGeometry(scale = 1.0) {
  const dirs = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0.9428, -0.3333, 0),
    new THREE.Vector3(-0.4714, -0.3333, 0.8165),
    new THREE.Vector3(-0.4714, -0.3333, -0.8165),
  ];
  const geos = [];
  const podLen = 0.88 * scale;
  for (const d of dirs) {
    const cyl = new THREE.CylinderGeometry(0.195 * scale, 0.315 * scale, podLen, 12, 1);
    cyl.translate(0, podLen * 0.44, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    cyl.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
    geos.push(cyl);
  }
  const core = new THREE.DodecahedronGeometry(0.35 * scale, 1);
  geos.push(core);
  return mergeSimpleGeometries(geos);
}

export function mergeSimpleGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  let hasColor = false;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
    if (g.attributes.color) hasColor = true;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = hasColor ? new Float32Array(totalVerts * 3) : null;
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    const uAttr = g.attributes.uv;
    const cAttr = g.attributes.color;
    pos.set(pAttr.array, vOffset * 3);
    if (nAttr) norm.set(nAttr.array, vOffset * 3);
    if (uAttr) uv.set(uAttr.array, vOffset * 2);
    if (col) {
      if (cAttr) {
        col.set(cAttr.array, vOffset * 3);
      } else {
        col.fill(1.0, vOffset * 3, (vOffset + pAttr.count) * 3);
      }
    }

    if (g.index) {
      const idxArr = g.index.array;
      for (let i = 0; i < idxArr.length; i++) {
        indices[iOffset + i] = idxArr[i] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let i = 0; i < pAttr.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += pAttr.count;
    }
    vOffset += pAttr.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  return out;
}

export function buildBaseAndWater(scene, textures, reflectionRT, puddleRT) {
  const root = new THREE.Group();
  scene.add(root);
  const rng = mulberry32(777);

  // Ensure seawall block texture tiles seamlessly horizontally for world-locked UVs
  textures.seawallBlocks.wrapS = THREE.RepeatWrapping;
  textures.seawallBlocks.needsUpdate = true;

  // Materials
  const plinthMat = createAnimeMaterial({ color: PALETTE.plinthTrim, shadowTintStrength: 0.45 });
  const plinthLipMat = createAnimeMaterial({ color: 0x2c3e45, shadowTintStrength: 0.42 });
  const strataMat = createAnimeMaterial({ color: 0x788c8f, shadowTintStrength: 0.40 });
  const quayTopMat = createAnimeMaterial({
    color: 0xffffff,
    map: textures.wetConcrete,
    wetness: 0.86,
    roughPatch: 0.72,
  });
  const quaySideCutMat = createAnimeMaterial({
    color: 0xc5d1d3,
    wetness: 0.25,
  });
  const quayExteriorCutMat = createAnimeMaterial({
    color: 0xffffff,
    map: textures.dioramaCutaway,
    wetness: 0.20,
  });
  const seawallWorldMat = createAnimeMaterial({
    color: 0xffffff,
    map: textures.seawallBlocks,
    wetness: 0.48,
  });
  const hazardMat = createAnimeMaterial({
    color: 0xffffff,
    map: textures.hazardStripes,
    wetness: 0.56,
  });
  const rustIronMat = createAnimeMaterial({
    color: 0x714334,
    wetness: 0.36,
  });

  // 1. Complete 40x40 Square Collectible Diorama Base Plinth & Sub-seabed Geological Strata (2.1)
  const rimGeo = new THREE.BoxGeometry(40.28, 0.54, 40.28);
  const rimMesh = new THREE.Mesh(rimGeo, plinthMat);
  rimMesh.position.set(0, -5.87, 0);
  rimMesh.receiveShadow = true;
  addInkEdges(rimMesh, 30, 0.48);
  root.add(rimMesh);

  // Crisp upper museum-plinth bevel lip framing the entire 40x40 diorama square
  const lipGeo = new THREE.BoxGeometry(40.12, 0.14, 40.12);
  const lipMesh = new THREE.Mesh(lipGeo, plinthLipMat);
  lipMesh.position.set(0, -5.56, 0);
  addInkEdges(lipMesh, 30, 0.40);
  root.add(lipMesh);

  // Sub-seabed earth/rock base block under the entire 40x40 square (-5.50 to -4.40)
  const subEarth = new THREE.Mesh(new THREE.BoxGeometry(40.0, 1.18, 40.0), strataMat);
  subEarth.position.set(0, -4.94, 0);
  subEarth.receiveShadow = true;
  addInkEdges(subEarth, 30, 0.35);
  root.add(subEarth);

  // Helper to add a solid concrete quay prism [x0..x1, y0..y1, z0..z1]
  function addQuayBlock(x0, x1, y0, y1, z0, z1, mat = quayTopMat, receive = true) {
    const w = x1 - x0;
    const h = y1 - y0;
    const d = z1 - z0;
    const g = new THREE.BoxGeometry(w, h, d);
    const uvAttr = g.attributes.uv;
    const normAttr = g.attributes.normal;
    const posAttr = g.attributes.position;
    for (let i = 0; i < uvAttr.count; i++) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const wx = (x0 + x1) * 0.5 + posAttr.getX(i);
      const wy = (y0 + y1) * 0.5 + posAttr.getY(i);
      const wz = (z0 + z1) * 0.5 + posAttr.getZ(i);
      if (Math.abs(ny) > 0.8) {
        uvAttr.setXY(i, (wx + 20) / 40, (wz + 20) / 40);
      } else {
        const horiz = Math.abs(nx) > 0.8 ? wz : wx;
        const vCut = clamp((wy - (-4.4)) / (1.65 - (-4.4)), 0.01, 0.99);
        uvAttr.setXY(i, (horiz + 20) / 40, vCut);
      }
    }
    const isFullCutaway = h > 4.5;
    const matNegX = (isFullCutaway && x0 <= -19.9) ? quayExteriorCutMat : quaySideCutMat;
    const matPosZ = (isFullCutaway && z1 >= 19.9) ? quayExteriorCutMat : quaySideCutMat;
    const matNegZ = (isFullCutaway && z0 <= -19.9) ? quayExteriorCutMat : quaySideCutMat;
    const m = new THREE.Mesh(g, [quaySideCutMat, matNegX, mat, quaySideCutMat, matPosZ, matNegZ]);
    m.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    m.receiveShadow = receive;
    m.castShadow = true;
    addInkEdges(m, 35, 0.28);
    root.add(m);
    return m;
  }

  // 2. Non-overlapping L-shaped Concrete Quay Slabs (top y = +1.65)
  addQuayBlock(-20.0, -5.0, -4.4, 1.65, -20.0, -14.0);
  addQuayBlock(-20.0, -4.0, -4.4, 1.65, -14.0, 4.0);
  addQuayBlock(-20.0, 0.8, -4.4, 1.65, 4.0, 20.0);
  addQuayBlock(0.8, 4.2, -4.4, 1.65, 8.2, 20.0);
  addQuayBlock(0.8, 4.2, -4.4, -0.50, 3.8, 8.2, quaySideCutMat);
  addQuayBlock(4.2, 6.0, -4.4, 1.65, 4.0, 10.5);
  addQuayBlock(4.2, 6.0, -4.4, 0.52, 10.5, 16.8);
  // Low Boarding Platform jutting slightly to x=+6.35 (+4.2..+6.35, +13.3..+16.8, y=0.08..0.54) (4.1 台阶旁设置一处略低的上下船平台)
  addQuayBlock(4.2, 6.35, 0.08, 0.54, 13.3, 16.8);
  addQuayBlock(4.2, 6.0, -4.4, 1.65, 16.8, 20.0);

  // Low mooring cleat on the low boarding platform
  {
    const cleatMat = createAnimeMaterial({ color: PALETTE.bollardBlack, wetness: 0.12 });
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.28), cleatMat);
    cBase.position.set(6.16, 0.56, 15.05);
    const cHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 7), cleatMat);
    cHorn.rotation.x = Math.PI / 2;
    cHorn.position.set(6.16, 0.62, 15.05);
    root.add(cBase, cHorn);
  }

  // 4 Concrete Steps descending from y=1.65 (at z=10.5) down to y=0.54 (at z=13.3) + Flush Wall-Side Handrail
  const stepCount = 4;
  for (let s = 0; s < stepCount; s++) {
    const sz0 = 10.5 + s * 0.7;
    const sz1 = sz0 + 0.72;
    const sy1 = 1.65 - (s + 1) * 0.22;
    addQuayBlock(4.2, 6.02, 0.52, sy1, sz0, sz1);
  }
  {
    // Wall-mounted galvanized pipe stair handrail hugging x = 4.25 along the steps (z = 11.05..13.25)
    // Starts neatly below the top tread so the leaning transparent umbrella at top-east of steps is 100% unobstructed!
    const railMat = createAnimeMaterial({ color: 0xbacbd0, wetness: 0.45 });
    const loopPts = [
      new THREE.Vector3(4.26, 1.43, 11.06),
      new THREE.Vector3(4.26, 1.94, 11.06),
      new THREE.Vector3(4.26, 1.96, 11.20),
      new THREE.Vector3(4.26, 1.08, 13.18),
      new THREE.Vector3(4.26, 1.02, 13.28),
      new THREE.Vector3(4.26, 0.54, 13.28),
    ];
    const rCurve = new THREE.CatmullRomCurve3(loopPts, false, 'catmullrom', 0.22);
    const topPipe = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 22, 0.019, 7, false), railMat);
    root.add(topPipe);
  }

  // Concrete Boat Slipway Ramp (斜坡式滑道 スロープ): x in [0.8, 4.2], z from 8.2 (y=1.65) down to 3.6 (y=-0.52)
  {
    const rampLen = Math.hypot(8.2 - 3.6, 1.65 - (-0.52));
    const rampAngle = Math.atan2(1.65 - (-0.52), 8.2 - 3.6);
    const rampGeo = new THREE.BoxGeometry(3.38, 0.28, rampLen);
    const rampMesh = new THREE.Mesh(rampGeo, quayTopMat);
    rampMesh.position.set(2.5, (1.65 - 0.52) * 0.5 - 0.12, (8.2 + 3.6) * 0.5);
    rampMesh.rotation.x = -rampAngle;
    rampMesh.receiveShadow = true;
    addInkEdges(rampMesh, 30, 0.3);
    root.add(rampMesh);

    // Anti-slip grooves + damp green intertidal algae band near lower submerged end of slipway!
    const grooveMat = createAnimeMaterial({ color: 0x8e9fa3, wetness: 0.72 });
    const algaeGrooveMat = createAnimeMaterial({ color: 0x567a6d, wetness: 0.85 });
    for (let i = 1; i <= 9; i++) {
      const f = i / 10;
      const gz = lerp(3.85, 8.0, f);
      const gy = lerp(-0.44, 1.56, f);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(3.12, 0.028, 0.075),
        gy < 0.25 ? algaeGrooveMat : grooveMat
      );
      strip.position.set(2.5, gy + 0.018, gz);
      strip.rotation.x = -rampAngle;
      root.add(strip);
    }
  }

  // Short Breakwater (短防波堤) extending from Left Quay end (-5.0, -14.3) out to (+9.4, -14.3)
  addQuayBlock(-5.0, 9.4, -4.2, 1.82, -15.3, -13.3);
  addQuayBlock(-4.8, 7.6, 1.82, 2.42, -15.3, -14.75);

  // 3. World-Y Locked Seawall Cladding Panels (3.1 混凝土岸壁剖面: mortar courses & tidal watermarks align 100% continuously!)
  function addSeawallFace(cx, cy, cz, width, height, rotY) {
    const g = new THREE.PlaneGeometry(width, height);
    const posAttr = g.attributes.position;
    const uvAttr = g.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      const lx = posAttr.getX(i);
      const ly = posAttr.getY(i);
      const wy = cy + ly;
      // Map world Y [-4.40 .. +1.65] -> UV.v [0 .. 1] so waterline y = 0 is ALWAYS at v = 0.7273!
      const vWorld = clamp((wy - (-4.40)) / (1.65 - (-4.40)), 0.004, 0.996);
      const uWorld = (lx + width * 0.5) / 5.8;
      uvAttr.setXY(i, uWorld, vWorld);
    }
    const plane = new THREE.Mesh(g, seawallWorldMat);
    plane.position.set(cx, cy, cz);
    plane.rotation.y = rotY;
    plane.receiveShadow = true;
    root.add(plane);
  }
  // East foreground seawall facing +X (x = +6.03)
  addSeawallFace(6.03, -1.38, 7.25, 6.5, 6.06, Math.PI / 2);
  addSeawallFace(6.03, -1.38, 18.4, 3.2, 6.06, Math.PI / 2);
  addSeawallFace(6.03, -1.94, 11.9, 2.8, 4.92, Math.PI / 2);
  addSeawallFace(6.37, -1.93, 15.05, 3.5, 4.94, Math.PI / 2);
  // Side returns of jutting low boarding platform (z = 13.3 and z = 16.8, x in 6.0..6.35)
  addSeawallFace(6.18, -1.93, 13.28, 0.36, 4.94, Math.PI);
  addSeawallFace(6.18, -1.93, 16.82, 0.36, 4.94, 0);
  // Inner berth seawall facing +X (x = -3.97, z in [-13.3, +4.0])
  addSeawallFace(-3.97, -1.38, -4.65, 17.3, 6.06, Math.PI / 2);
  // Inner L-corner seawalls facing -Z (z = +3.97)
  addSeawallFace(-1.6, -1.38, 3.97, 4.8, 6.06, Math.PI);
  addSeawallFace(5.1, -1.38, 3.97, 1.8, 6.06, Math.PI);
  // Breakwater seawalls facing +Z, -Z and +X
  addSeawallFace(2.2, -1.19, -13.27, 14.4, 6.02, 0);
  addSeawallFace(2.2, -1.19, -15.33, 14.4, 6.02, Math.PI);
  addSeawallFace(9.43, -1.19, -14.3, 2.05, 6.02, Math.PI / 2);

  // 4. Yellow & Black Diagonal Hazard Wheel-Guard Curbs (4.1 边缘护轮坎刷有斜纹黄黑警示条，漆面具有自然磨损)
  function addHazardCurb(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const g = new THREE.BoxGeometry(0.24, 0.20, len);
    const uvAttr = g.attributes.uv;
    const normAttr = g.attributes.normal;
    const posAttr = g.attributes.position;
    const tileScale = len / 12.0;
    for (let i = 0; i < uvAttr.count; i++) {
      const nx = Math.abs(normAttr.getX(i));
      const ny = Math.abs(normAttr.getY(i));
      const pz = posAttr.getZ(i) + len * 0.5;
      if (ny > 0.8) {
        uvAttr.setXY(i, pz / 12.0, (posAttr.getX(i) + 0.12) / 0.24);
      } else if (nx > 0.8) {
        uvAttr.setXY(i, pz / 12.0, (posAttr.getY(i) + 0.10) / 0.20);
      } else {
        uvAttr.setXY(i, uvAttr.getX(i) * 0.08 * tileScale, uvAttr.getY(i));
      }
    }
    const curb = new THREE.Mesh(g, hazardMat);
    curb.position.set((x0 + x1) * 0.5, 1.75, (z0 + z1) * 0.5);
    curb.rotation.y = ang;
    curb.castShadow = true;
    curb.receiveShadow = true;
    addInkEdges(curb, 30, 0.38);
    root.add(curb);
  }
  addHazardCurb(-4.14, -13.1, -4.14, 3.88);
  addHazardCurb(-4.02, 4.14, 0.65, 4.14);
  addHazardCurb(4.35, 4.14, 5.88, 4.14);
  addHazardCurb(5.88, 4.25, 5.88, 10.35);
  addHazardCurb(5.88, 16.95, 5.88, 19.85);

  // 5. Rusted Iron Ladders & Mooring Rings on Seawall (3.1 系船环与锈蚀铁梯沿岸壁向下延伸)
  function addIronLadder(x, z, topY, bottomY, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const h = topY - bottomY;
    for (const sx of [-0.22, 0.22]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h, 6), rustIronMat);
      rail.position.set(sx, (topY + bottomY) * 0.5, 0.06);
      g.add(rail);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.022, 6, 12, Math.PI), rustIronMat);
      arch.position.set(sx, topY, -0.04);
      arch.rotation.y = Math.PI / 2;
      g.add(arch);
    }
    const rungs = Math.floor(h / 0.34);
    for (let r = 0; r < rungs; r++) {
      const ry = topY - 0.24 - r * 0.34;
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6), rustIronMat);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, ry, 0.06);
      g.add(rung);
    }
    root.add(g);
  }
  addIronLadder(6.04, 7.6, 1.66, -2.55, Math.PI / 2);
  addIronLadder(-3.96, -2.6, 1.66, -2.25, Math.PI / 2);
  addIronLadder(5.2, -13.25, 1.82, -1.85, 0);

  function addMooringRing(x, y, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), rustIronMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 7, 14), rustIronMat);
    ring.position.set(0, -0.09, 0.05);
    ring.rotation.x = 0.22;
    g.add(plate, ring);
    root.add(g);
  }
  for (const z of [5.6, 9.2, 18.0]) addMooringRing(6.04, 0.88, z, Math.PI / 2);
  addMooringRing(6.38, 0.32, 15.0, Math.PI / 2);
  for (const z of [1.8, -1.2, -5.8, -9.8]) addMooringRing(-3.96, 0.92, z, Math.PI / 2);
  for (const x of [-1.2, 3.4, 7.4]) addMooringRing(x, 0.96, -13.25, 0);

  // 6. Barnacles & Oyster Shells on Lower Seawalls (3.1 岸壁底部附着藤壶、牡蛎壳)
  {
    const barnacleGeo = new THREE.CylinderGeometry(0.022, 0.058, 0.048, 6);
    const barnacleMat = createAnimeMaterial({ color: 0xd5dfd9, shadowTintStrength: 0.45 });
    const oysterGeo = new THREE.SphereGeometry(0.072, 7, 5);
    oysterGeo.scale(1.28, 0.44, 0.95);
    const oysterMat = createAnimeMaterial({ color: 0xb5c4be, shadowTintStrength: 0.45 });

    const count = 260;
    const bInst = new THREE.InstancedMesh(barnacleGeo, barnacleMat, count);
    const oInst = new THREE.InstancedMesh(oysterGeo, oysterMat, 145);
    const dummy = new THREE.Object3D();

    const wallSpans = [
      { x0: 6.04, z0: 4.3, x1: 6.04, z1: 13.2, nx: 1, nz: 0 },
      { x0: 6.38, z0: 13.4, x1: 6.38, z1: 16.7, nx: 1, nz: 0 },
      { x0: 6.04, z0: 16.9, x1: 6.04, z1: 19.6, nx: 1, nz: 0 },
      { x0: -3.96, z0: -13.0, x1: -3.96, z1: 3.7, nx: 1, nz: 0 },
      { x0: -3.7, z0: 3.96, x1: 5.7, z1: 3.96, nx: 0, nz: -1 },
      { x0: -4.5, z0: -13.26, x1: 9.0, z1: -13.26, nx: 0, nz: 1 },
    ];

    for (let i = 0; i < count; i++) {
      const seg = wallSpans[i % wallSpans.length];
      const f = rng();
      const px = lerp(seg.x0, seg.x1, f);
      const pz = lerp(seg.z0, seg.z1, f);
      const py = -2.6 + Math.pow(rng(), 0.72) * 2.72;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(
        seg.nz * (Math.PI / 2) + (rng() - 0.5) * 0.3,
        rng() * Math.PI * 2,
        -seg.nx * (Math.PI / 2) + (rng() - 0.5) * 0.3
      );
      const s = 0.72 + rng() * 1.32;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < 145; i++) {
      const seg = wallSpans[i % wallSpans.length];
      const f = rng();
      const px = lerp(seg.x0, seg.x1, f);
      const pz = lerp(seg.z0, seg.z1, f);
      const py = -2.9 + rng() * 2.8;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.5);
      const s = 0.8 + rng() * 1.3;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      oInst.setMatrixAt(i, dummy.matrix);
    }
    root.add(bInst, oInst);
  }

  // 7. Gravel Seabed Mesh + Underwater Rocks, Sunken Old Tires, Anchor & Chain (3.2)
  {
    const segX = 56;
    const segZ = 56;
    const bedGeo = new THREE.PlaneGeometry(40, 40, segX, segZ);
    bedGeo.rotateX(-Math.PI / 2);
    const p = bedGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, getSeabedHeight(x, z));
    }
    bedGeo.computeVertexNormals();
    const bedMat = createAnimeMaterial({
      color: 0xc2dad6,
      map: textures.seabedGravel,
      shadowTintStrength: 0.45,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.receiveShadow = true;
    root.add(bedMesh);

    // Scattered low-profile underwater cobbles
    const rockGeo = new THREE.DodecahedronGeometry(0.26, 1);
    const rockMat = createAnimeMaterial({ color: 0x7b9a98, shadowTintStrength: 0.42 });
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 40);
    const dummy = new THREE.Object3D();
    let rIdx = 0;
    while (rIdx < 40) {
      const rx = -3.2 + rng() * 22.4;
      const rz = -19.0 + rng() * 38.0;
      if (rz > 4.0 && rx < 6.2) continue;
      if (rz > -15.5 && rz < -13.1 && rx < 9.5) continue;
      const ry = getSeabedHeight(rx, rz);
      dummy.position.set(rx, ry - 0.02, rz);
      dummy.rotation.set(rng() * 0.4, rng() * 3, rng() * 0.4);
      dummy.scale.set(0.7 + rng() * 1.4, 0.16 + rng() * 0.18, 0.7 + rng() * 1.3);
      dummy.updateMatrix();
      rockInst.setMatrixAt(rIdx++, dummy.matrix);
    }
    root.add(rockInst);

    // Sunken Old Tires (沉底的旧轮胎) clearly visible through water cross-section & top
    const tireMat = createAnimeMaterial({ color: 0x2d383d, shadowTintStrength: 0.4 });
    const sunkenTireCoords = [
      [11.8, 15.6, 0.18, 0.25],
      [15.4, 12.2, 0.42, -0.3],
      [9.4, 7.8, -0.15, 0.12],
      [16.2, -3.4, 0.28, 0.4],
      [8.6, -8.5, -0.22, -0.18],
      [17.4, 16.8, -0.12, 0.22],
    ];
    for (const [tx, tz, rx, rz] of sunkenTireCoords) {
      const ty = getSeabedHeight(tx, tz);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.19, 10, 18), tireMat);
      tire.position.set(tx, ty + 0.14, tz);
      tire.rotation.set(Math.PI / 2 + rx, rng() * Math.PI, rz);
      addInkEdges(tire, 35, 0.35);
      root.add(tire);
    }

    // Sunken Admiralty Anchor & Heavy Interlocking Anchor Chain (沉底的锚与锚链)
    const chainMat = createAnimeMaterial({ color: 0x5f463c, shadowTintStrength: 0.42 });
    const anchorGroup = new THREE.Group();
    const ax = 14.4, az = 14.2;
    const ay = getSeabedHeight(ax, az) + 0.16;
    anchorGroup.position.set(ax, ay, az);
    anchorGroup.rotation.set(0.28, 0.65, 1.25);
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.40, 8), chainMat);
    const flukeArm = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.065, 7, 14, Math.PI * 0.85), chainMat);
    flukeArm.position.set(0, -0.45, 0);
    flukeArm.rotation.z = Math.PI * 1.07;
    // Triangular anchor flukes at tips
    for (const sx of [-1, 1]) {
      const palm = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 4), chainMat);
      palm.position.set(sx * 0.45, -0.32, 0);
      palm.rotation.z = -sx * 0.35;
      anchorGroup.add(palm);
    }
    const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.86, 7), chainMat);
    stock.position.set(0, 0.50, 0);
    stock.rotation.z = Math.PI / 2;
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 12), chainMat);
    topRing.position.set(0, 0.75, 0);
    anchorGroup.add(shank, flukeArm, stock, topRing);
    root.add(anchorGroup);

    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(14.1, getSeabedHeight(14.1, 14.0) + 0.11, 14.0),
      new THREE.Vector3(12.6, getSeabedHeight(12.6, 12.2) + 0.09, 12.2),
      new THREE.Vector3(10.8, getSeabedHeight(10.8, 10.8) + 0.09, 10.8),
      new THREE.Vector3(8.5, getSeabedHeight(8.5, 9.4) + 0.12, 9.4),
      new THREE.Vector3(6.2, -2.6, 8.6),
    ]);
    const linkGeo = new THREE.TorusGeometry(0.105, 0.033, 6, 10);
    linkGeo.scale(1.45, 0.86, 1.0);
    const linkCount = 46;
    for (let i = 0; i < linkCount; i++) {
      const u = i / (linkCount - 1);
      const pt = chainCurve.getPointAt(u);
      const tan = chainCurve.getTangentAt(u);
      const link = new THREE.Mesh(linkGeo, chainMat);
      link.position.copy(pt);
      link.lookAt(pt.clone().add(tan));
      link.rotateY(Math.PI / 2);
      if (i % 2 === 1) link.rotateX(Math.PI / 2);
      root.add(link);
    }
  }

  // 8. Swaying Seawall Seaweed & Seabed Seagrass (3.1 & 3.2 海藻与海草)
  const swayingPlants = [];
  {
    const weedMat = createAnimeMaterial({ color: 0x3b8066, side: THREE.DoubleSide, shadowTintStrength: 0.4 });
    const grassMat = createAnimeMaterial({ color: 0x4ca17c, side: THREE.DoubleSide, shadowTintStrength: 0.35 });

    function makeBladeGeo(h, w) {
      const g = new THREE.PlaneGeometry(w, h, 1, 6);
      g.translate(0, h * 0.5, 0);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const f = y / h;
        pos.setX(i, pos.getX(i) * (1.0 - f * 0.72) + Math.sin(f * 3.14) * 0.02);
      }
      g.computeVertexNormals();
      return g;
    }
    const bladeGeo = makeBladeGeo(0.98, 0.14);
    const shortBladeGeo = makeBladeGeo(0.70, 0.13);

    const grassSpots = [
      [8.4, 16.5], [10.6, 17.8], [13.2, 16.2], [16.8, 15.4], [18.1, 10.5],
      [12.2, 8.4], [16.5, 4.2], [8.8, 1.5], [14.8, -1.8], [17.8, -6.5],
      [11.2, -6.2], [7.5, -10.8], [15.6, -11.5], [18.2, -15.8], [4.2, -17.2],
      [11.8, -18.2], [15.0, 18.2], [9.6, 12.6],
    ];
    for (const [gx, gz] of grassSpots) {
      const clump = new THREE.Group();
      const gy = getSeabedHeight(gx, gz);
      clump.position.set(gx, gy - 0.04, gz);
      const blades = 6 + Math.floor(rng() * 4);
      for (let b = 0; b < blades; b++) {
        const m = new THREE.Mesh(bladeGeo, grassMat);
        const ang = (b / blades) * Math.PI * 2 + rng() * 0.5;
        m.position.set(Math.cos(ang) * 0.14, 0, Math.sin(ang) * 0.14);
        m.rotation.y = rng() * Math.PI;
        m.rotation.z = (rng() - 0.5) * 0.25;
        m.scale.setScalar(0.75 + rng() * 0.65);
        clump.add(m);
      }
      root.add(clump);
      swayingPlants.push({ group: clump, phase: rng() * 10, amp: 0.18 + rng() * 0.08 });
    }

    const wallWeedSpots = [
      [6.06, -0.65, 6.2], [6.06, -1.25, 7.3], [6.06, -1.55, 8.6], [6.06, -0.85, 10.1],
      [6.06, -1.35, 11.6], [6.40, -0.75, 13.8], [6.40, -1.25, 15.2], [6.06, -1.3, 17.6],
      [6.06, -0.7, 19.0], [-3.94, -0.9, 2.4], [-3.94, -1.5, -0.8],
      [-3.94, -1.1, -4.6], [-3.94, -1.3, -8.5], [-3.94, -0.8, -11.6], [2.5, -1.1, -13.22],
      [6.4, -1.2, -13.22],
    ];
    for (const [wx, wy, wz] of wallWeedSpots) {
      const tuft = new THREE.Group();
      tuft.position.set(wx, wy, wz);
      for (let b = 0; b < 6; b++) {
        const m = new THREE.Mesh(shortBladeGeo, weedMat);
        m.rotation.set(0.28 + rng() * 0.35, rng() * Math.PI, -0.52 + rng() * 0.35);
        m.scale.setScalar(0.85 + rng() * 0.65);
        tuft.add(m);
      }
      root.add(tuft);
      swayingPlants.push({ group: tuft, phase: rng() * 10, amp: 0.24 });
    }
  }

  // 9. Two-Tone Anime Underwater Fish Schools (3.2 & 10.6 水中有小鱼游动; 推近时散开、过一会儿再聚拢)
  const fishSchools = [];
  {
    function buildTwoToneFishGeo(dorsalHex, bellyHex, finHex) {
      const dorsalCol = new THREE.Color(dorsalHex);
      const bellyCol = new THREE.Color(bellyHex);
      const finCol = new THREE.Color(finHex);
      const eyeCol = new THREE.Color(0x18282c);

      const fishBody = new THREE.SphereGeometry(0.105, 10, 8);
      fishBody.scale(2.15, 0.72, 0.42);
      const bPos = fishBody.attributes.position;
      const bCols = new Float32Array(bPos.count * 3);
      for (let i = 0; i < bPos.count; i++) {
        const t = smoothstep(-0.04, 0.04, bPos.getY(i));
        const c = bellyCol.clone().lerp(dorsalCol, t);
        bCols[i * 3] = c.r; bCols[i * 3 + 1] = c.g; bCols[i * 3 + 2] = c.b;
      }
      fishBody.setAttribute('color', new THREE.BufferAttribute(bCols, 3));

      // Forked tail fin + dorsal fin + tiny eye spots
      const tailUpper = new THREE.ConeGeometry(0.055, 0.16, 4);
      tailUpper.rotateZ(Math.PI / 2 - 0.36);
      tailUpper.scale(1.0, 1.0, 0.3);
      tailUpper.translate(-0.25, 0.045, 0);

      const tailLower = new THREE.ConeGeometry(0.055, 0.16, 4);
      tailLower.rotateZ(Math.PI / 2 + 0.36);
      tailLower.scale(1.0, 1.0, 0.3);
      tailLower.translate(-0.25, -0.045, 0);

      const dorsalFin = new THREE.ConeGeometry(0.045, 0.11, 4);
      dorsalFin.rotateZ(0.5);
      dorsalFin.scale(1.2, 1.0, 0.25);
      dorsalFin.translate(-0.03, 0.095, 0);

      for (const fg of [tailUpper, tailLower, dorsalFin]) {
        const fc = new Float32Array(fg.attributes.position.count * 3);
        for (let i = 0; i < fg.attributes.position.count; i++) {
          fc[i * 3] = finCol.r; fc[i * 3 + 1] = finCol.g; fc[i * 3 + 2] = finCol.b;
        }
        fg.setAttribute('color', new THREE.BufferAttribute(fc, 3));
      }

      const eyeL = new THREE.SphereGeometry(0.017, 5, 5);
      eyeL.translate(0.145, 0.018, 0.035);
      const eyeR = new THREE.SphereGeometry(0.017, 5, 5);
      eyeR.translate(0.145, 0.018, -0.035);
      for (const eg of [eyeL, eyeR]) {
        const ec = new Float32Array(eg.attributes.position.count * 3);
        for (let i = 0; i < eg.attributes.position.count; i++) {
          ec[i * 3] = eyeCol.r; ec[i * 3 + 1] = eyeCol.g; ec[i * 3 + 2] = eyeCol.b;
        }
        eg.setAttribute('color', new THREE.BufferAttribute(ec, 3));
      }

      return mergeSimpleGeometries([fishBody, tailUpper, tailLower, dorsalFin, eyeL, eyeR]);
    }

    const fishGeoMackerel = buildTwoToneFishGeo(0x3a9ea4, 0xebf9f8, 0x76d6d2);
    const fishGeoBream = buildTwoToneFishGeo(0xe29752, 0xfaf3e4, 0xf2c46d);
    const fishMat = createAnimeMaterial({ vertexColors: true, shadowTintStrength: 0.28 });

    const centers = [
      { cx: 13.8, cy: -1.72, cz: 15.2, count: 12, geo: fishGeoMackerel, rx: 2.2, rz: 1.85 },
      { cx: 15.2, cy: -2.12, cz: 3.5, count: 10, geo: fishGeoBream, rx: 2.4, rz: 2.2 },
      { cx: 11.4, cy: -1.85, cz: -7.5, count: 9, geo: fishGeoMackerel, rx: 2.0, rz: 2.0 },
    ];

    centers.forEach((sc, sIdx) => {
      const members = [];
      for (let i = 0; i < sc.count; i++) {
        const mesh = new THREE.Mesh(sc.geo, fishMat);
        const s = 0.68 + rng() * 0.50;
        mesh.scale.setScalar(s);
        root.add(mesh);
        members.push({
          mesh,
          baseScale: s,
          angleOffset: (i / sc.count) * Math.PI * 2 + rng() * 0.4,
          radMul: 0.45 + rng() * 0.75,
          yOff: (rng() - 0.5) * 0.65,
          speed: 0.48 + rng() * 0.18,
          scatterDir: new THREE.Vector3(rng() - 0.5, (rng() - 0.5) * 0.35, rng() - 0.5).normalize(),
        });
      }
      fishSchools.push({
        ...sc,
        sIdx,
        members,
        scatterTriggerTime: -999,
        wasClose: false,
      });
    });
  }

  // 10. Tetrapods & Cel-Shaded Shore Foam (3.3 消波块与岸边浪花：细小、克制的白色泡沫)
  const tetrapodFoamMeshes = [];
  {
    const tetraGeo = createTetrapodGeometry(1.04);
    const tetraMat = createAnimeMaterial({
      color: 0xdce4e5,
      wetness: 0.68,
      roughPatch: 0.52,
    });

    const foamRingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: SHARED_ANIME_UNIFORMS.uTime,
        uWakeBoost: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWakeBoost;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          vec2 c = vUv * 2.0 - 1.0;
          float r = length(c);
          float ang = atan(c.y, c.x);
          float phase = vWorldPos.x * 0.85 + vWorldPos.z * 0.72;
          float wob = sin(ang * 5.0 + uTime * 1.85 + phase) * 0.065
                    + cos(ang * 9.0 - uTime * 2.3 + phase) * 0.042;
          float swell = 0.55 + 0.10 * sin(uTime * 2.0 + phase) + uWakeBoost * 0.12;

          // Primary cel-edged collar + secondary outer broken foam droplets
          float ring1 = (1.0 - smoothstep(swell - 0.025, swell + 0.02, r + wob))
                      * smoothstep(0.28, 0.36, r + wob * 0.55);
          float ring2 = (1.0 - smoothstep(swell + 0.14, swell + 0.17, r - wob * 0.7))
                      * smoothstep(swell + 0.06, swell + 0.09, r - wob * 0.7);

          float lace1 = step(-0.15, sin(ang * 10.0 - uTime * 1.4) * cos(r * 15.0 - uTime * 2.1));
          float lace2 = step(0.32, sin(ang * 14.0 + uTime * 1.7 + phase));

          float mask = clamp(ring1 * lace1 + ring2 * lace2 * 0.75, 0.0, 1.0) * (1.0 - smoothstep(0.84, 0.96, r));
          float alpha = mask * (0.72 + uWakeBoost * 0.24);
          if (alpha < 0.08) discard;
          gl_FragColor = vec4(0.96, 0.995, 0.995, alpha);
        }
      `,
    });

    const tetrapodPlacements = [
      // Breakwater tip & flank cluster (compactly hugging breakwater tip x <= 10.65 so Boat #4 has a wide clear channel!)
      [7.3, -0.15, -15.85, 0.2, 0.5, 0.1, 1.04],
      [8.6, -0.22, -16.00, 0.6, 1.4, -0.2, 1.10],
      [9.7, -0.18, -15.45, -0.3, 2.1, 0.4, 1.06],
      [10.35, -0.26, -14.30, 0.4, 0.8, -0.3, 0.98],
      [9.95, -0.20, -13.20, -0.2, 1.9, 0.2, 1.02],
      [9.05, 0.34, -15.30, 0.5, 2.6, 0.1, 0.95],
      [10.55, -0.38, -15.10, 0.1, 0.3, 0.5, 0.95],
      [6.0, -0.25, -15.85, -0.4, 1.1, 0.2, 1.00],
      [4.7, -0.30, -15.90, 0.3, 2.4, -0.1, 0.96],
      [10.45, -0.34, -13.70, -0.5, 1.5, 0.3, 0.93],
      // Base outer corner cluster (+16.8..+18.6, -18.5..-16.5)
      [16.8, -0.28, -18.2, 0.2, 0.9, -0.2, 1.08],
      [18.2, -0.22, -17.6, -0.3, 1.7, 0.4, 1.06],
      [17.6, -0.32, -16.5, 0.5, 2.5, -0.1, 0.98],
      [18.6, 0.28, -18.5, 0.1, 0.4, 0.3, 0.96],
      // Foreground seawall corner cluster (strictly inside x >= 7.0, z <= 18.3)
      [7.0, -0.14, 17.6, 0.2, 1.2, -0.2, 1.02],
      [8.1, -0.24, 18.2, -0.4, 2.2, 0.3, 1.00],
      [7.3, 0.30, 18.3, 0.3, 0.6, 0.1, 0.92],
      [9.1, -0.34, 18.2, -0.2, 1.8, -0.4, 0.95],
      [7.0, -0.28, 16.6, 0.5, 2.9, 0.2, 0.94],
    ];

    const foamPlaneGeo = new THREE.PlaneGeometry(2.35, 2.35);
    foamPlaneGeo.rotateX(-Math.PI / 2);

    for (const [tx, ty, tz, rx, ry, rz, sc] of tetrapodPlacements) {
      const m = new THREE.Mesh(tetraGeo, tetraMat);
      m.position.set(tx, ty, tz);
      m.rotation.set(rx, ry, rz);
      m.scale.setScalar(sc);
      m.castShadow = true;
      m.receiveShadow = true;
      addInkEdges(m, 38, 0.30);
      root.add(m);

      if (ty < 0.25) {
        const fm = new THREE.Mesh(foamPlaneGeo, foamRingMat);
        fm.position.set(tx, 0.032, tz);
        fm.scale.setScalar(sc * (0.92 + rng() * 0.24));
        root.add(fm);
        tetrapodFoamMeshes.push(fm);
      }
    }
    tetrapodFoamMeshes.sharedMat = foamRingMat;
  }

  // 11. Semi-Transparent Sea-Green Water Cross-Section Walls (3.2 半透明青绿色水体剖面)
  const waterCutMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: SHARED_ANIME_UNIFORMS.uTime,
      uTopColor: { value: new THREE.Color(0x6ed6d0) },
      uMidColor: { value: new THREE.Color(0x3baaa7) },
      uDeepColor: { value: new THREE.Color(0x1e6378) },
      uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        if (wp.y > -0.08) {
          float w = sin(wp.x * 0.55 + uTime * 1.25) * 0.045
                  + cos(wp.z * 0.48 - uTime * 1.05) * 0.04;
          wp.y += w;
        }
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform float uSkyDimming;
      varying vec3 vWorldPos;
      void main() {
        float depthFrac = clamp(-vWorldPos.y / 4.4, 0.0, 1.0);
        vec3 col = mix(uTopColor, uMidColor, smoothstep(0.0, 0.45, depthFrac));
        col = mix(col, uDeepColor, smoothstep(0.45, 1.0, depthFrac));
        col *= (1.0 - 0.21 * uSkyDimming);

        // Slanted underwater sun-ray shimmer inside the water cross-section
        float ray = sin(vWorldPos.x * 0.85 + vWorldPos.z * 0.78 + vWorldPos.y * 0.45 - uTime * 0.68);
        float rayMask = smoothstep(0.52, 0.94, ray) * (1.0 - depthFrac) * 0.16 * (1.0 - uSkyDimming);
        col += vec3(0.86, 0.99, 0.93) * rayMask;

        // Crisp bright anime meniscus line right along the top wave profile!
        float waveTop = sin(vWorldPos.x * 0.55 + uTime * 1.25) * 0.045
                      + cos(vWorldPos.z * 0.48 - uTime * 1.05) * 0.04;
        float meniscus = 1.0 - smoothstep(0.0, 0.075, abs(vWorldPos.y - waveTop));
        col = mix(col, vec3(0.94, 0.995, 0.995), meniscus * 0.82);

        // Crystal-clear transparency so underwater seabed, tires, anchor & fish pop clearly!
        float alpha = mix(0.28, 0.45, depthFrac) + meniscus * 0.36;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  function buildWaterWallStrip(x0, z0, x1, z1, segs) {
    const pos = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const x = lerp(x0, x1, f);
      const z = lerp(z0, z1, f);
      const bedY = getSeabedHeight(x, z) - 0.05;
      pos.push(x, 0.0, z);
      pos.push(x, bedY, z);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterCutMat);
    m.renderOrder = 4;
    root.add(m);
  }
  buildWaterWallStrip(6.0, 20.0, 20.0, 20.0, 32);
  buildWaterWallStrip(20.0, 20.0, 20.0, -20.0, 64);
  buildWaterWallStrip(20.0, -20.0, -5.0, -20.0, 44);

  // 12. Harbor Water Surface with Bold Posterized Anime Reflections (9.4 色块化水面倒影)
  const MAX_RIPPLES = 12;
  const rippleArray = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0));

  const waterSurfaceUniforms = {
    uTime: SHARED_ANIME_UNIFORMS.uTime,
    uReflectionTex: { value: reflectionRT.texture },
    uCloudCenter: SHARED_ANIME_UNIFORMS.uCloudCenter,
    uCloudStrength: SHARED_ANIME_UNIFORMS.uCloudStrength,
    uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
    uGustFront: { value: -30.0 },
    uGustActive: { value: 0.0 },
    uBoatPos: { value: new THREE.Vector2(-2.45, -10.85) },
    uBoatDir: { value: new THREE.Vector2(0.0, -1.0) },
    uBoatSpeed: { value: 0.0 },
    uSeawallWakeBoost: { value: 0.0 },
    uRainDensity: { value: 0.55 },
    uRipples: { value: rippleArray },
  };

  const waterSurfaceMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: waterSurfaceUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec4 vClipPos;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w = sin(wp.x * 0.55 + uTime * 1.25) * 0.045
                + cos(wp.z * 0.48 - uTime * 1.05) * 0.04
                + sin((wp.x - wp.z) * 0.9 + uTime * 1.8) * 0.018;
        wp.y += w;
        vWorldPos = wp.xyz;
        vClipPos = projectionMatrix * viewMatrix * wp;
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uReflectionTex;
      uniform float uCloudCenter;
      uniform float uCloudStrength;
      uniform float uSkyDimming;
      uniform float uGustFront;
      uniform float uGustActive;
      uniform vec2 uBoatPos;
      uniform vec2 uBoatDir;
      uniform float uBoatSpeed;
      uniform float uSeawallWakeBoost;
      uniform float uRainDensity;
      uniform vec4 uRipples[${MAX_RIPPLES}];

      varying vec3 vWorldPos;
      varying vec4 vClipPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 xz = vWorldPos.xz;

        // Sea-gust advancing fine ripple band (10.2 海面先泛起一片细碎波纹向码头推进)
        float proj = -0.76 * xz.x + 0.65 * xz.y;
        float distGust = uGustFront - proj;
        float gustBand = 0.0;
        if (uGustActive > 0.001 && distGust > -2.5 && distGust < 20.0) {
          gustBand = smoothstep(-2.5, 2.5, distGust) * (1.0 - smoothstep(10.0, 20.0, distGust)) * uGustActive;
        }

        // Camera-aligned wave coordinate frame so posterized reflection shapes slice cleanly from all 360° views!
        vec2 camDelta = xz - cameraPosition.xz;
        float viewDist = length(camDelta);
        vec2 viewFwd = camDelta / max(viewDist, 0.001);
        vec2 viewRight = vec2(-viewFwd.y, viewFwd.x);
        float across = dot(xz, viewRight);

        // Broad, bold anime wave bands (~2.15 bands/m instead of noisy thin comb lines!)
        float slowSwell = sin(across * 1.05 + uTime * 0.92) * 0.42 + cos(across * 0.52 - uTime * 0.64) * 0.28;
        float waveRows = viewDist * 2.15 + slowSwell;
        float bandIdx = floor(waveRows);
        float bandLocal = fract(waveRows);
        float bandSeed = hash(vec2(bandIdx, 19.7));

        // Cohesive S-wave reflection distortion (deforms, splits & recombines smoothly over time!)
        float waveShiftX = sin(viewDist * 2.4 + uTime * 1.25 + slowSwell * 1.4) * 0.015
                         + sin(bandIdx * 1.3 + uTime * 1.45 + bandSeed * 6.28) * 0.008
                         + sin(xz.x * 7.5 + xz.y * 6.8 + uTime * 5.2) * 0.011 * gustBand;
        float waveShiftY = cos(across * 1.65 + uTime * 1.08) * 0.009;

        vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.0001);
        vec2 reflUv = vec2(0.5 + ndc.x * 0.5, 0.5 - ndc.y * 0.5);
        reflUv = clamp(reflUv + vec2(waveShiftX, waveShiftY), 0.004, 0.996);

        vec4 rawRefl4 = texture2D(uReflectionTex, reflUv);
        // Also sample slightly upward/downward in reflection UV to detect reflection core vs outer fringe!
        float neighborA = texture2D(uReflectionTex, clamp(reflUv + vec2(0.0, 0.022), 0.004, 0.996)).a
                        * texture2D(uReflectionTex, clamp(reflUv - vec2(0.0, 0.022), 0.004, 0.996)).a;
        vec3 rawRefl = rawRefl4.rgb;
        float objMask = smoothstep(0.40, 0.68, rawRefl4.a);
        float isCore = smoothstep(0.25, 0.85, neighborA);

        // --- AUTHENTIC ANIME POSTERIZED REFLECTION BLOCKS (9.4 青绿、深蓝与白色的利落平涂碎块) ---
        float lum = dot(rawRefl, vec3(0.299, 0.587, 0.114));
        float warmth = rawRefl.r - rawRefl.b;

        // Organic cellular patch field that splits outer reflections into bold flat lozenge shapes while keeping cores fuller!
        float patchField = vnoise(vec2(across * 1.25 + bandSeed * 3.1 + uTime * 0.28, viewDist * 1.85 - uTime * 0.36));
        float ribbonArch = sin(bandLocal * 3.14159265); // 0 at band seams, 1 in band middle -> rounded lozenge ends!
        float splitShape = ribbonArch * (0.52 + 0.68 * patchField) + isCore * 0.34 - gustBand * 0.14;
        // Razor-clean cel edge for reflection fragments!
        float blockMask = smoothstep(0.47, 0.51, splitShape);

        vec3 colShallowAqua = vec3(0.23, 0.65, 0.62);  // 海玻璃浅水蓝绿
        vec3 colSeaGreen    = vec3(0.11, 0.45, 0.47);  // 青绿平涂块
        vec3 colJadeRefl    = vec3(0.075, 0.35, 0.40); // 深青绿倒影块
        vec3 colDeepBlue    = vec3(0.026, 0.13, 0.25); // 深蓝倒影碎块
        vec3 colWhiteBlk    = vec3(0.92, 0.985, 0.985);// 白色船影平涂块
        vec3 colCoralAcc    = vec3(0.76, 0.29, 0.24);  // 灯塔/救生圈暖橙红点缀碎块

        // 1. Multi-zone cel-shaded sea-glass base water (shallow aqua near quay, rich sea-green mid-basin)
        float waterZoneVal = vnoise(xz * 0.26 + vec2(uTime * 0.05, -uTime * 0.04)) * 0.72
                           + sin(xz.x * 0.28 + xz.y * 0.22 + uTime * 0.32) * 0.18;
        float waterCel1 = smoothstep(0.36, 0.39, waterZoneVal);
        float waterCel2 = smoothstep(0.57, 0.60, waterZoneVal);
        vec3 posterWater = mix(colSeaGreen, mix(colSeaGreen, colShallowAqua, 0.55), waterCel1);
        posterWater = mix(posterWater, colShallowAqua, waterCel2);

        // 2. Crisp Cyan-Green & Deep Marine Blue posterized blocks on reflected harbor structures, hillside & hulls
        float reflPresence = objMask * smoothstep(0.36, 0.40, splitShape + 0.14);
        posterWater = mix(posterWater, colJadeRefl, reflPresence * 0.86);

        float darkFeature = objMask * (1.0 - smoothstep(0.38, 0.41, lum + (patchField - 0.5) * 0.10 - max(warmth, 0.0) * 0.25));
        posterWater = mix(posterWater, colDeepBlue, darkFeature * blockMask * 0.92);

        // Subtle posterized coral-red block strictly where lighthouse red bands / lifebuoys reflect!
        float redFeature = objMask * smoothstep(0.20, 0.26, warmth) * smoothstep(0.18, 0.24, lum);
        posterWater = mix(posterWater, colCoralAcc, redFeature * blockMask * 0.78);

        // 3. Bold, crisp Pure White posterized blocks on reflected white boat hulls, cabins & lighthouse white bands!
        float whiteFeature = objMask * smoothstep(0.52, 0.55, lum + (patchField - 0.5) * 0.08) * (1.0 - smoothstep(0.16, 0.24, warmth));
        float hullBlock = whiteFeature * blockMask;
        posterWater = mix(posterWater, colWhiteBlk, hullBlock * 0.94);

        // Sea-gust advancing fine cel-ripple highlights sweeping from outer sea toward the quay (10.2)
        if (gustBand > 0.01) {
          float fineRip = sin(proj * 8.5 - uTime * 8.5 + vnoise(xz * 2.6) * 3.2);
          float gustLine = smoothstep(0.68, 0.76, fineRip) * gustBand;
          posterWater = mix(posterWater, vec3(0.85, 0.97, 0.97), gustLine * 0.60);
        }

        // Concentric raindrop & drip ripples (10.1 水面不断泛起细小的同心涟漪)
        float rippleSum = 0.0;
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < 2.4) {
            float rad = age * 1.12;
            float d = length(xz - rp.xy);
            float ring = (1.0 - smoothstep(0.0, 0.052, abs(d - rad)))
                       + 0.6 * (1.0 - smoothstep(0.0, 0.042, abs(d - rad * 0.60)));
            rippleSum += ring * (1.0 - age / 2.4) * rp.w;
          }
        }
        // Ambient sunshower raindrop ripples modulated by rainDensity
        vec2 rCell = floor(xz * 0.82);
        vec2 rLocal = fract(xz * 0.82) - 0.5;
        float cellSeed = hash(rCell);
        float rPhase = fract(uTime * 0.52 + cellSeed * 7.13);
        if (cellSeed < 0.35 + uRainDensity * 0.45) {
          float rDist = length(rLocal - (vec2(hash(rCell + 3.1), hash(rCell + 8.7)) - 0.5) * 0.44);
          float ambRing = (1.0 - smoothstep(0.0, 0.032, abs(rDist - rPhase * 0.40))) * (1.0 - rPhase);
          rippleSum += ambRing * 0.60;
        }
        posterWater = mix(posterWater, vec3(0.92, 0.99, 0.99), clamp(rippleSum, 0.0, 0.76));

        // Boat #4 Kelvin V-wake ripples on water surface when sailing!
        if (uBoatSpeed > 0.05) {
          vec2 rel = xz - uBoatPos;
          float behind = -dot(rel, uBoatDir);
          float side = abs(dot(rel, vec2(-uBoatDir.y, uBoatDir.x)));
          if (behind > 0.2 && behind < 13.5) {
            float wakeHalfW = 0.36 + behind * 0.25;
            float vEdge = 1.0 - smoothstep(0.0, 0.20, abs(side - wakeHalfW));
            float centerWash = (1.0 - smoothstep(0.0, 0.42, side)) * (1.0 - behind / 8.5);
            float wakeFade = (1.0 - behind / 13.5) * clamp(uBoatSpeed, 0.0, 1.0);
            float wakeCut = smoothstep(0.36, 0.52, vnoise(xz * 3.2 + uTime * 2.0));
            float wakeFoam = clamp((vEdge * wakeCut + max(centerWash, 0.0) * 0.75) * wakeFade, 0.0, 1.0);
            posterWater = mix(posterWater, vec3(0.96, 0.995, 0.995), wakeFoam * 0.82);
          }
        }

        // Passing cloud shadow & intermittent warm-gold sun sparkles (10.1 & 10.3 细碎粼光间歇闪烁，云遮时一起变淡)
        float cloudAxis = -0.75 * xz.x + 0.66 * xz.y;
        float cloudBand = (1.0 - smoothstep(4.5, 15.5, abs(cloudAxis - uCloudCenter))) * uCloudStrength * 0.68;
        float sunVis = clamp(1.0 - cloudBand - uSkyDimming * 0.55, 0.22, 1.0);

        posterWater *= mix(0.78, 1.0, sunVis);

        // Crisp 4-point anime star/diamond warm-gold sun sparkles!
        vec2 spUv = xz * 2.8 + vec2(sin(uTime * 0.55), cos(uTime * 0.48)) * 0.35;
        vec2 spCell = floor(spUv);
        float spRnd = hash(spCell);
        float spTwinkle = sin(uTime * (3.0 + spRnd * 3.4) + spRnd * 31.4);
        if (spRnd > 0.83 && spTwinkle > 0.68) {
          vec2 spPos = fract(spUv) - 0.5;
          float starDist = pow(abs(spPos.x), 0.75) + pow(abs(spPos.y), 0.75);
          float diamond = 1.0 - smoothstep(0.08, 0.21, starDist);
          posterWater = mix(posterWater, vec3(1.0, 0.95, 0.70), diamond * sunVis * 0.94);
        }

        // Seawall & breakwater cel-shaded white lap line + Boat #4 wake splash! (10.5 拍上岸壁和消波块)
        float lapWidth = 0.26 + uSeawallWakeBoost * 0.32;
        float nearInnerWall = (1.0 - smoothstep(0.0, lapWidth, abs(xz.x + 4.0))) * step(-13.4, xz.y) * step(xz.y, 4.1);
        float nearCornerWall = (1.0 - smoothstep(0.0, lapWidth, abs(xz.y - 4.0))) * step(-4.0, xz.x) * step(xz.x, 6.0);
        float nearFrontWall = (1.0 - smoothstep(0.0, lapWidth, abs(xz.x - 6.0))) * step(4.0, xz.y);
        float nearBreakwater = (1.0 - smoothstep(0.0, lapWidth, abs(xz.y + 13.3))) * step(-4.8, xz.x) * step(xz.x, 9.3);
        float lapWave = sin(xz.y * 2.3 + xz.x * 2.0 + uTime * (2.0 + uSeawallWakeBoost * 3.0));
        float lapPulse = smoothstep(0.18 - uSeawallWakeBoost * 0.42, 0.30 - uSeawallWakeBoost * 0.42, lapWave);
        float wallFoam = clamp((nearInnerWall + nearCornerWall + nearFrontWall + nearBreakwater) * lapPulse, 0.0, 1.0);
        posterWater = mix(posterWater, vec3(0.95, 0.995, 0.995), wallFoam * (0.58 + uSeawallWakeBoost * 0.34));

        // Crystal-clear translucency so underwater gravel seabed, tires, anchor & fish remain clearly readable!
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.3);
        float alpha = clamp(0.47 + fresnel * 0.30 + hullBlock * 0.20, 0.44, 0.86);

        gl_FragColor = vec4(posterWater, alpha);
      }
    `,
  });

  // Build non-overlapping water surface grid covering ONLY water cells
  {
    const nx = 84, nz = 84;
    const positions = [];
    const indices = [];
    const vertMap = new Int32Array((nx + 1) * (nz + 1)).fill(-1);

    function isInsideSolidQuay(x, z) {
      if (x < -5.05 && z < -14.05) return true;
      if (x < -4.05 && z >= -14.05 && z <= 4.05) return true;
      if (x < 0.78 && z > 4.05) return true;
      if (x >= 0.78 && x <= 4.22 && z > 4.75) return true;
      if (x > 4.18 && x < 5.98 && z > 4.05) return true;
      return false;
    }

    let vCount = 0;
    for (let iz = 0; iz <= nz; iz++) {
      for (let ix = 0; ix <= nx; ix++) {
        const x = -20 + (ix / nx) * 40;
        const z = -20 + (iz / nz) * 40;
        positions.push(x, 0, z);
        vertMap[iz * (nx + 1) + ix] = vCount++;
      }
    }
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const cx = -20 + ((ix + 0.5) / nx) * 40;
        const cz = -20 + ((iz + 0.5) / nz) * 40;
        if (isInsideSolidQuay(cx, cz)) continue;
        if (cx > -4.95 && cx < 9.35 && cz > -15.25 && cz < -13.35) continue;

        const a = vertMap[iz * (nx + 1) + ix];
        const b = vertMap[iz * (nx + 1) + ix + 1];
        const c = vertMap[(iz + 1) * (nx + 1) + ix];
        const d = vertMap[(iz + 1) * (nx + 1) + ix + 1];
        indices.push(a, c, b, b, c, d);
      }
    }
    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    surfGeo.setIndex(indices);
    surfGeo.computeVertexNormals();
    const surfMesh = new THREE.Mesh(surfGeo, waterSurfaceMat);
    surfMesh.renderOrder = 3;
    root.add(surfMesh);
  }

  // 13. Shallow Rainwater Puddles on Quay (4.1 码头低洼处形成小水洼，倒映船只、灯柱和飞过的海鸥)
  const MAX_PUDDLE_RIPPLES = 6;
  const puddleRippleArray = Array.from({ length: MAX_PUDDLE_RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0));

  const puddleUniforms = {
    uTime: SHARED_ANIME_UNIFORMS.uTime,
    uPuddleReflectTex: { value: puddleRT.texture },
    uCloudCenter: SHARED_ANIME_UNIFORMS.uCloudCenter,
    uCloudStrength: SHARED_ANIME_UNIFORMS.uCloudStrength,
    uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
    uRainDensity: { value: 0.55 },
    uPuddleRipples: { value: puddleRippleArray },
  };

  const puddleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: puddleUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vClipPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vClipPos = projectionMatrix * viewMatrix * wp;
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uPuddleReflectTex;
      uniform float uSkyDimming;
      uniform float uRainDensity;
      uniform vec4 uPuddleRipples[${MAX_PUDDLE_RIPPLES}];
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vClipPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float ang = atan(c.y, c.x);
        float organic = 0.83 + 0.09 * sin(ang * 3.0 + vWorldPos.x * 1.3) + 0.06 * cos(ang * 5.0 - vWorldPos.z * 1.1);
        float dist = length(c) / organic;
        if (dist > 1.0) discard;

        // Ambient raindrop concentric ripples + drip-triggered puddle ripples!
        vec2 pCell = floor(vWorldPos.xz * 2.1);
        vec2 pLoc = fract(vWorldPos.xz * 2.1) - 0.5;
        float seed = hash(pCell);
        float ring = 0.0;
        if (seed < 0.45 + uRainDensity * 0.45) {
          float ph = fract(uTime * 0.88 + seed * 7.3);
          float rDist = length(pLoc - (vec2(hash(pCell + 2.3), hash(pCell + 5.9)) - 0.5) * 0.32);
          ring += (1.0 - smoothstep(0.0, 0.042, abs(rDist - ph * 0.38))) * (1.0 - ph);
        }

        vec2 dripDisp = vec2(0.0);
        for (int i = 0; i < ${MAX_PUDDLE_RIPPLES}; i++) {
          vec4 rp = uPuddleRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < 1.6) {
            vec2 dVec = vWorldPos.xz - rp.xy;
            float d = length(dVec);
            float rad = age * 0.85;
            float dr = (1.0 - smoothstep(0.0, 0.045, abs(d - rad))) * (1.0 - age / 1.6) * rp.w;
            ring += dr;
            dripDisp += normalize(dVec + 0.0001) * dr * 0.016;
          }
        }

        vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.0001);
        vec2 rUv = vec2(0.5 + ndc.x * 0.5, 0.5 - ndc.y * 0.5);
        rUv = clamp(rUv + normalize(pLoc + 0.001) * ring * 0.010 + dripDisp, 0.004, 0.996);

        vec3 refl = texture2D(uPuddleReflectTex, rUv).rgb;
        // Clear mirror-like wet puddle glaze + damp concrete meniscus border
        vec3 wetEdge = vec3(0.58, 0.70, 0.74) * (1.0 - 0.2 * uSkyDimming);
        vec3 col = mix(refl * 1.04, wetEdge, smoothstep(0.76, 1.0, dist) * 0.55);
        col = mix(col, vec3(0.95, 0.995, 0.995), clamp(ring, 0.0, 1.0) * 0.68);

        float alpha = (1.0 - smoothstep(0.86, 1.0, dist)) * 0.86;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const puddleDefs = [
    // Main hero puddle beside the musical instrument cases & steps — positioned so looking across it reflects the moored boats, foreground lamp post & seagulls!
    { x: 2.02, z: 10.48, sx: 3.60, sz: 4.48, rot: -0.06 },
    { x: -1.15, z: 6.55, sx: 2.95, sz: 2.15, rot: 0.16 },   // Near L-corner reflecting Berth #1/#2 boats & corner lamp post!
    { x: -6.2, z: 11.4, sx: 3.3, sz: 2.3, rot: -0.4 },     // Outside Fishery Co-op Warehouse roller door
    { x: -6.8, z: -1.8, sx: 2.9, sz: 2.1, rot: 0.55 },     // Outside Ferry Waiting Room glass
  ];
  const puddleMeshes = [];
  for (const pd of puddleDefs) {
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(pd.sx, pd.sz), puddleMat);
    pm.rotation.x = -Math.PI / 2;
    pm.rotation.z = pd.rot;
    pm.position.set(pd.x, 1.656, pd.z);
    pm.renderOrder = 2;
    root.add(pm);
    puddleMeshes.push(pm);
  }

  // Harbor quay drainage trench & cast-iron storm grates along warehouse apron
  {
    const grateMat = createAnimeMaterial({ color: 0x5c6d73, wetness: 0.58 });
    const trench = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 11.2), grateMat);
    trench.rotation.x = -Math.PI / 2;
    trench.position.set(-4.65, 1.653, 12.6);
    root.add(trench);
  }

  // Trigger helpers for drip ripples on harbor water & quay puddles
  let rippleCursor = 0;
  function spawnWaterRipple(x, z, strength = 0.85, tNow = 0) {
    rippleArray[rippleCursor].set(x, z, tNow, strength);
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
  }

  let puddleRippleCursor = 0;
  function spawnPuddleRipple(x, z, strength = 0.9, tNow = 0) {
    puddleRippleArray[puddleRippleCursor].set(x, z, tNow, strength);
    puddleRippleCursor = (puddleRippleCursor + 1) % MAX_PUDDLE_RIPPLES;
  }

  // Per-frame update for underwater plants, fish schools, water & foam shaders
  function update(t, weather, cameraPos, isExportTour, boatWakeInfo) {
    waterSurfaceUniforms.uGustFront.value = weather.gust1Front;
    waterSurfaceUniforms.uGustActive.value = weather.gust1Active;
    waterSurfaceUniforms.uRainDensity.value = weather.rainDensity;
    puddleUniforms.uRainDensity.value = weather.rainDensity;

    if (boatWakeInfo) {
      waterSurfaceUniforms.uBoatPos.value.set(boatWakeInfo.x, boatWakeInfo.z);
      waterSurfaceUniforms.uBoatDir.value.set(boatWakeInfo.dirX, boatWakeInfo.dirZ);
      waterSurfaceUniforms.uBoatSpeed.value = boatWakeInfo.speed;
      waterSurfaceUniforms.uSeawallWakeBoost.value = boatWakeInfo.seawallWakeBoost || 0;
      tetrapodFoamMeshes.sharedMat.uniforms.uWakeBoost.value = boatWakeInfo.tetrapodWakeBoost || 0;
    }

    for (const sp of swayingPlants) {
      sp.group.rotation.z = Math.sin(t * 1.35 + sp.phase) * sp.amp;
      sp.group.rotation.x = Math.cos(t * 1.05 + sp.phase * 0.7) * (sp.amp * 0.6);
    }

    // Update swimming fish schools + camera proximity scatter & regroup (10.6)
    for (const sc of fishSchools) {
      let scatterAmt = 0;
      if (isExportTour && sc.sIdx === 0) {
        const dt = t - 45.3;
        if (dt > 0 && dt < 4.2) {
          scatterAmt = smoothstep(0.0, 0.45, dt) * (1.0 - smoothstep(1.8, 4.0, dt));
        }
      } else if (cameraPos) {
        const dCam = Math.hypot(cameraPos.x - sc.cx, cameraPos.y - sc.cy, cameraPos.z - sc.cz);
        const isClose = dCam < 9.5 && cameraPos.y < 3.2;
        if (isClose && !sc.wasClose) {
          sc.scatterTriggerTime = t;
        }
        sc.wasClose = isClose;
        const elapsed = t - sc.scatterTriggerTime;
        if (elapsed >= 0 && elapsed < 4.2) {
          scatterAmt = smoothstep(0.0, 0.45, elapsed) * (1.0 - smoothstep(1.8, 4.0, elapsed));
        }
      }

      for (const f of sc.members) {
        const ang = t * f.speed + f.angleOffset;
        const rx = sc.rx * f.radMul;
        const rz = sc.rz * f.radMul;
        let fx = sc.cx + Math.cos(ang) * rx + f.scatterDir.x * scatterAmt * 2.4;
        let fy = sc.cy + f.yOff + Math.sin(t * 1.8 + f.angleOffset) * 0.12 + f.scatterDir.y * scatterAmt * 0.9;
        let fz = sc.cz + Math.sin(ang) * rz + f.scatterDir.z * scatterAmt * 2.4;
        fx = clamp(fx, 6.6, 19.3);
        fz = clamp(fz, -19.3, 19.3);
        fy = clamp(fy, getSeabedHeight(fx, fz) + 0.25, -0.35);

        const tx = -Math.sin(ang) * rx + f.scatterDir.x * scatterAmt * 3.0;
        const tz = Math.cos(ang) * rz + f.scatterDir.z * scatterAmt * 3.0;
        f.mesh.position.set(fx, fy, fz);
        f.mesh.rotation.y = -Math.atan2(tz, tx) + Math.sin(t * (9.0 + scatterAmt * 10.0) + f.angleOffset) * 0.14;
      }
    }
  }

  return {
    root,
    waterSurfaceMat,
    puddleMeshes,
    spawnWaterRipple,
    spawnPuddleRipple,
    update,
  };
}
