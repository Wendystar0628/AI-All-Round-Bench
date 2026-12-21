import * as THREE from 'three';
import { PALETTE, WORLD_CYCLE, getWindAt } from './palette.js';
import { mulberry32, clamp, lerp, smoothstep, smootherstep } from './prng.js';
import {
  createAnimeMaterial,
  addInkEdges,
  createGlassMaterial,
  createRainBeadMaterial,
  SHARED_ANIME_UNIFORMS,
} from './materials.js';
import { makeNumberedTexture } from './textures.js';

export function buildPropsAndLife(scene, textures, boatsSystem, baseWaterSystem) {
  const root = new THREE.Group();
  scene.add(root);
  const rng = mulberry32(8888);

  // Materials
  const bollardMat = createAnimeMaterial({
    color: PALETTE.bollardBlack,
    wetness: 0.06, // Matte black cast-iron finish (9.3 铸铁系船柱：哑光黑色)
    shadowTintStrength: 0.35,
  });
  const silverCaseMat = createAnimeMaterial({
    color: 0xcad5da,
    wetness: 0.56,
  });
  const chromeMat = createAnimeMaterial({
    color: 0xeff6f8,
    wetness: 0.72,
  });
  const darkTrimMat = createAnimeMaterial({
    color: 0x2a363c,
    wetness: 0.25,
  });
  const rustMetalMat = createAnimeMaterial({
    color: 0x85503c,
    wetness: 0.35,
  });
  const lampPostMat = createAnimeMaterial({
    color: 0x6e838b,
    wetness: 0.32,
  });
  const foamBoxMat = createAnimeMaterial({ color: 0xf3f8f9, wetness: 0.6 });
  const crateBlueMat = createAnimeMaterial({ color: 0x2c7ea8, wetness: 0.55 });
  const rainBeadMat = createRainBeadMaterial();

  // ============================================================================
  // 1. MATTE-BLACK CAST-IRON BOLLARDS & MOORING ROPES (4.2 系船柱与粗缆绳)
  // ============================================================================
  const bollardCoords = [
    [-4.32, 2.60],
    [-4.32, -0.50],
    [-4.32, -3.55],
    [-4.32, -6.50],
    [-4.32, -8.35],
    [-4.32, -10.50],
    [-4.32, -12.15],
    [-1.20, 4.32],
    [4.95, 4.32],
    [5.55, 9.85],
  ];

  const ropeCoilMat = createAnimeMaterial({ color: PALETTE.ropeOrange, wetness: 0.42 });
  for (const [bx, bz] of bollardCoords) {
    const bg = new THREE.Group();
    bg.position.set(bx, 1.65, bz);
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.36), bollardMat);
    basePlate.position.y = 0.025;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.34, 12), bollardMat);
    post.position.y = 0.19;
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.11, 0.07, 12), bollardMat);
    cap.position.y = 0.37;
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 8), bollardMat);
    horn.rotation.z = Math.PI / 2;
    horn.position.y = 0.28;
    addInkEdges(post, 35, 0.35);
    bg.add(basePlate, post, cap, horn);

    // 3 wrapped coils of coarse mooring rope around the bollard! (4.2 粗缆绳绕系船柱数圈)
    for (let c = 0; c < 3; c++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.023, 6, 14), ropeCoilMat);
      wrap.rotation.x = Math.PI / 2 + (c - 1) * 0.06;
      wrap.position.y = 0.12 + c * 0.043;
      bg.add(wrap);
    }
    root.add(bg);
  }

  // Slack ropes hanging off bollards right into the harbor water with darker wet submerged ends!
  // (4.2 & 9.3 粗缆绳绕系船柱数圈后垂入水中，浸水部分颜色变深)
  {
    const wetRopeMat = createAnimeMaterial({
      vertexColors: true,
      wetness: 0.58,
    });
    const waterDipRopes = [
      [
        new THREE.Vector3(4.95, 1.82, 4.22),
        new THREE.Vector3(4.98, 1.88, 3.98),
        new THREE.Vector3(5.02, 1.45, 3.91),
        new THREE.Vector3(5.05, 0.42, 3.88),
        new THREE.Vector3(5.08, -0.72, 3.85),
      ],
      [
        new THREE.Vector3(-4.22, 1.82, 2.60),
        new THREE.Vector3(-3.94, 1.86, 2.58),
        new THREE.Vector3(-3.88, 0.52, 2.54),
        new THREE.Vector3(-3.84, -0.68, 2.50),
      ],
      [
        new THREE.Vector3(-4.22, 1.82, -0.50),
        new THREE.Vector3(-3.94, 1.86, -0.46),
        new THREE.Vector3(-3.86, 0.55, -0.41),
        new THREE.Vector3(-3.82, -0.65, -0.36),
      ],
      [
        new THREE.Vector3(5.55, 1.82, 9.85),
        new THREE.Vector3(6.04, 1.86, 9.82),
        new THREE.Vector3(6.10, 0.45, 9.78),
        new THREE.Vector3(6.14, -0.70, 9.74),
      ],
      [
        new THREE.Vector3(-4.22, 1.82, -6.50),
        new THREE.Vector3(-3.94, 1.86, -6.46),
        new THREE.Vector3(-3.86, 0.48, -6.42),
        new THREE.Vector3(-3.82, -0.64, -6.38),
      ],
    ];

    const dryCol = new THREE.Color(PALETTE.ropeOrange);
    const wetCol = new THREE.Color(0x4d1d10);

    for (const pts of waterDipRopes) {
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.026, 6, false);
      const pAttr = tubeGeo.attributes.position;
      const colors = new Float32Array(pAttr.count * 3);
      for (let i = 0; i < pAttr.count; i++) {
        const y = pAttr.getY(i);
        const wetMix = 1.0 - smoothstep(-0.18, 0.45, y);
        const c = dryCol.clone().lerp(wetCol, wetMix);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      tubeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const m = new THREE.Mesh(tubeGeo, wetRopeMat);
      root.add(m);
    }
  }

  // Zero-GC In-Place Dynamic Bow & Stern Catenary Mooring Ropes (10.1 缆绳时紧时松)
  const dynamicRopes = [];
  {
    const dynRopeMat = createAnimeMaterial({ vertexColors: true, wetness: 0.48 });
    const dryCol = new THREE.Color(PALETTE.ropeOrange);
    const wetCol = new THREE.Color(PALETTE.ropeWet);
    const ROPE_SEGS = 14;
    const ROPE_RAD_SEGS = 5;
    const ROPE_R = 0.021;

    function createReusableRopeMesh() {
      const vertCount = (ROPE_SEGS + 1) * (ROPE_RAD_SEGS + 1);
      const pos = new Float32Array(vertCount * 3);
      const norm = new Float32Array(vertCount * 3);
      const cols = new Float32Array(vertCount * 3);
      const idx = [];
      for (let i = 0; i < ROPE_SEGS; i++) {
        for (let j = 0; j < ROPE_RAD_SEGS; j++) {
          const a = i * (ROPE_RAD_SEGS + 1) + j;
          const b = (i + 1) * (ROPE_RAD_SEGS + 1) + j;
          const c = b + 1;
          const d = a + 1;
          idx.push(a, b, d, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, dynRopeMat);
      mesh.frustumCulled = false;
      return { mesh, geo, ROPE_SEGS, ROPE_RAD_SEGS, ROPE_R };
    }

    for (const b of boatsSystem.boats) {
      const bowRope = createReusableRopeMesh();
      root.add(bowRope.mesh);
      dynamicRopes.push({
        boat: b,
        anchorPos: b.bollardPos,
        localAttach: b.bowLocal,
        refDist: b.id === 1 ? 2.15 : 2.85,
        dryCol,
        wetCol,
        ...bowRope,
      });

      if (b.sternLocal && b.sternBollardPos) {
        const sternRope = createReusableRopeMesh();
        root.add(sternRope.mesh);
        dynamicRopes.push({
          boat: b,
          anchorPos: b.sternBollardPos,
          localAttach: b.sternLocal,
          refDist: b.id === 1 ? 2.05 : 2.35,
          dryCol,
          wetCol,
          ...sternRope,
        });
      }
    }
  }

  // ============================================================================
  // 2. HARBOR LAMP POSTS WITH RING SHADES & OVERHEAD POWER LINES (6 & 4.2)
  // ============================================================================
  const lampPosts = [
    { x: 4.95, z: 8.85, rotY: -Math.PI * 0.68 },   // Foreground near steps & puddle!
    { x: -4.85, z: 4.85, rotY: -Math.PI * 0.25 },  // L-corner
    { x: -4.85, z: -3.45, rotY: 0 },               // Berth #2 / Waiting room
    { x: -4.85, z: -11.65, rotY: 0 },              // Outer berth / Breakwater mouth
  ];
  const lampTopPoints = [];
  const dripSources = [];

  lampPosts.forEach((lp, lpIdx) => {
    const lg = new THREE.Group();
    lg.position.set(lp.x, 1.65, lp.z);
    lg.rotation.y = lp.rotY;

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.35, 10), lampPostMat);
    plinth.position.y = 0.175;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 4.15, 10), lampPostMat);
    pole.position.y = 2.25;
    pole.castShadow = true;
    addInkEdges(pole, 35, 0.28);

    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.56), darkTrimMat);
    crossArm.position.set(0, 3.92, 0);
    for (const iz of [-0.22, 0.22]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.07, 8), chromeMat);
      ins.position.set(0, 3.97, iz);
      lg.add(ins);
    }

    // Curved gooseneck arm + Circular Ring-Shaped Lampshade (6 顶端带圆环形灯罩的码头灯柱)
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 4.25, 0),
      new THREE.Vector3(0.28, 4.55, 0),
      new THREE.Vector3(0.68, 4.48, 0),
      new THREE.Vector3(0.82, 4.26, 0),
    ]);
    const armMesh = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 12, 0.025, 6, false), lampPostMat);

    const shadeCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.14, 16), lampPostMat);
    shadeCap.position.set(0.82, 4.24, 0);
    const ringShade = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.028, 8, 22), lampPostMat);
    ringShade.rotation.x = Math.PI / 2;
    ringShade.position.set(0.82, 4.16, 0);
    addInkEdges(shadeCap);

    // Sparkling raindrop beads clinging along the circular ring lampshade! (8.1 雨滴在船舷、灯罩和伞面上积聚)
    const lBeadGeo = new THREE.SphereGeometry(0.0085, 6, 6);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const lb = new THREE.Mesh(lBeadGeo, rainBeadMat);
      lb.position.set(0.82 + Math.cos(a) * 0.33, 4.132, Math.sin(a) * 0.33);
      lg.add(lb);
    }

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      createAnimeMaterial({ color: 0xfff8df, emissive: 0xffe6a3, emissiveIntensity: 0.45 })
    );
    bulb.position.set(0.82, 4.10, 0);

    lg.add(plinth, pole, crossArm, armMesh, shadeCap, ringShade, bulb);
    root.add(lg);

    lampTopPoints.push(new THREE.Vector3(lp.x, 1.65 + 3.95, lp.z));
    const shadeWorld = new THREE.Vector3(0.82, 4.13, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), lp.rotY);
    dripSources.push({
      x: lp.x + shadeWorld.x,
      y: 1.65 + shadeWorld.y,
      z: lp.z + shadeWorld.z,
      groundY: 1.656,
      isWater: false,
      isPuddle: lpIdx === 0,
      period: 2.7 + rng() * 1.3,
      offset: rng() * 4.0,
    });
  });

  // Thin Overhead Power Lines slanting across the sky (4.2 纤细电线从灯柱上方斜斜穿过天空)
  {
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x344a53,
      transparent: true,
      opacity: 0.66,
    });
    const utilPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8),
      createAnimeMaterial({ color: 0x705c4a })
    );
    utilPole.position.set(-15.5, 4.6, 17.8);
    root.add(utilPole);

    const wireSpans = [
      [new THREE.Vector3(-15.5, 7.4, 17.8), lampTopPoints[0]],
      [new THREE.Vector3(-15.5, 7.3, 17.8), lampTopPoints[1]],
      [lampTopPoints[0], lampTopPoints[1]],
      [lampTopPoints[1], lampTopPoints[2]],
      [lampTopPoints[2], lampTopPoints[3]],
      [lampTopPoints[3], new THREE.Vector3(-10.8, 6.4, -13.6)],
    ];
    for (const [p0, p1] of wireSpans) {
      for (const off of [-0.18, 0.18]) {
        const a = p0.clone().add(new THREE.Vector3(off * 0.5, 0, off));
        const b = p1.clone().add(new THREE.Vector3(off * 0.5, 0, off));
        const mid = a.clone().lerp(b, 0.5);
        mid.y -= a.distanceTo(b) * 0.038;
        const c = new THREE.QuadraticBezierCurve3(a, mid, b);
        const pts = c.getPoints(20);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
        root.add(line);
      }
    }
  }

  // ============================================================================
  // 3. TRACES OF PEOPLE WHO JUST LEFT (4.3 两只银灰色乐器硬箱 + 斜靠台阶边的透明雨伞)
  // ============================================================================
  {
    // Case #1: Contoured Brushed Silver-Gray Guitar / Cello Hard-Shell Flight Case
    const case1 = new THREE.Group();
    case1.position.set(3.48, 1.65, 11.24);
    case1.rotation.y = -0.26;

    const gShape = new THREE.Shape();
    gShape.moveTo(0, -0.52);
    gShape.bezierCurveTo(0.085, -0.52, 0.085, -0.42, 0.075, -0.16);
    gShape.bezierCurveTo(0.18, -0.14, 0.195, -0.02, 0.145, 0.08);
    gShape.bezierCurveTo(0.115, 0.13, 0.125, 0.18, 0.185, 0.23);
    gShape.bezierCurveTo(0.255, 0.30, 0.245, 0.49, 0.0, 0.50);
    gShape.bezierCurveTo(-0.245, 0.49, -0.255, 0.30, -0.185, 0.23);
    gShape.bezierCurveTo(-0.125, 0.18, -0.115, 0.13, -0.145, 0.08);
    gShape.bezierCurveTo(-0.195, -0.02, -0.18, -0.14, -0.075, -0.16);
    gShape.bezierCurveTo(-0.085, -0.42, -0.085, -0.52, 0, -0.52);

    const gExtrude = new THREE.ExtrudeGeometry(gShape, {
      depth: 0.125,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.020,
      bevelSegments: 3,
      curveSegments: 16,
    });
    gExtrude.rotateX(Math.PI / 2);
    const case1Shell = new THREE.Mesh(gExtrude, silverCaseMat);
    case1Shell.position.y = 0.155;
    addInkEdges(case1Shell, 28, 0.42);

    const gSeamPts = gShape.getPoints(36).map((pt) => new THREE.Vector3(pt.x * 1.11, 0.095, pt.y * 1.045));
    const gSeamCurve = new THREE.CatmullRomCurve3(gSeamPts, true);
    const gSeam = new THREE.Mesh(new THREE.TubeGeometry(gSeamCurve, 44, 0.011, 5, true), darkTrimMat);

    const handle1 = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 10, Math.PI), darkTrimMat);
    handle1.position.set(0.175, 0.095, 0.12);
    handle1.rotation.z = -Math.PI / 2;
    handle1.rotation.y = Math.PI / 2;
    for (const [lx, lz] of [[0.098, -0.34], [0.202, -0.04], [0.245, 0.32], [-0.245, 0.32]]) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.044, 0.034), chromeMat);
      latch.position.set(lx, 0.095, lz);
      case1.add(latch);
    }
    const sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(0.095, 0.058),
      createAnimeMaterial({ color: 0xf2c138 })
    );
    sticker.rotation.x = -Math.PI / 2;
    sticker.rotation.z = 0.35;
    sticker.position.set(-0.06, 0.181, 0.30);

    // Sparkling raindrop beads on wet silver instrument case lid
    const cBeadGeo = new THREE.SphereGeometry(0.0065, 5, 5);
    for (let k = 0; k < 8; k++) {
      const cb = new THREE.Mesh(cBeadGeo, rainBeadMat);
      cb.position.set((rng() - 0.5) * 0.22, 0.182, -0.25 + rng() * 0.65);
      case1.add(cb);
    }

    case1.add(case1Shell, gSeam, handle1, sticker);
    case1.traverse((o) => { if (o.isMesh && o.material !== rainBeadMat) o.castShadow = true; });
    root.add(case1);

    // Case #2: Contoured Silver-Gray Saxophone / Brass Hard-Shell Flight Case side-by-side!
    const case2 = new THREE.Group();
    case2.position.set(3.98, 1.65, 11.40);
    case2.rotation.y = -0.22;

    const sShape = new THREE.Shape();
    const hw = 0.145, hl = 0.34, cr = 0.055;
    sShape.moveTo(-hw + cr, -hl);
    sShape.lineTo(hw - cr, -hl);
    sShape.quadraticCurveTo(hw, -hl, hw, -hl + cr);
    sShape.lineTo(hw, hl - cr);
    sShape.quadraticCurveTo(hw, hl, hw - cr, hl);
    sShape.lineTo(-hw + cr, hl);
    sShape.quadraticCurveTo(-hw, hl, -hw, hl - cr);
    sShape.lineTo(-hw, -hl + cr);
    sShape.quadraticCurveTo(-hw, -hl, -hw + cr, -hl);

    const sExtrude = new THREE.ExtrudeGeometry(sShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 3,
    });
    sExtrude.rotateX(Math.PI / 2);
    const boxBody = new THREE.Mesh(sExtrude, silverCaseMat);
    boxBody.position.y = 0.165;
    addInkEdges(boxBody, 26, 0.42);

    const bellContour = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.025, 14), silverCaseMat);
    bellContour.position.set(0.01, 0.192, 0.16);
    bellContour.scale.set(1.0, 1.0, 1.25);

    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.328, 0.016, 0.716), darkTrimMat);
    trimBand.position.y = 0.095;
    const handle2 = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 6, 10, Math.PI), darkTrimMat);
    handle2.position.set(0.168, 0.095, 0);
    handle2.rotation.z = -Math.PI / 2;
    handle2.rotation.y = Math.PI / 2;
    for (const lz of [-0.20, 0.20]) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.044, 0.036), chromeMat);
      latch.position.set(0.168, 0.095, lz);
      case2.add(latch);
    }
    case2.add(boxBody, bellContour, trimBand, handle2);
    case2.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(case2);

    // Transparent Vinyl Umbrella leaning obliquely right beside the concrete steps (100% clear of wall handrail!)
    // (4.3 一把透明雨伞斜靠在台阶边，伞面挂着雨珠，伞沿偶尔滴水)
    const umbrella = new THREE.Group();
    umbrella.position.set(4.86, 1.436, 10.82);
    umbrella.rotation.set(0.0, -0.22, 0.45);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.88, 6), chromeMat);
    shaft.position.y = 0.44;
    const handleStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.13, 8),
      createAnimeMaterial({ color: 0xf7f9f9 })
    );
    handleStick.position.y = 0.84;
    const jHook = new THREE.Mesh(
      new THREE.TorusGeometry(0.040, 0.012, 7, 12, Math.PI),
      createAnimeMaterial({ color: 0xf7f9f9 })
    );
    jHook.position.set(-0.040, 0.90, 0);

    // Clear 8-rib Japanese vinyl dome canopy
    const canopyGeo = new THREE.SphereGeometry(0.54, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.44);
    const umbGlassMat = createGlassMaterial({ tint: 0xe6f8fa, opacity: 0.21, glareStrength: 0.48 });
    const canopy = new THREE.Mesh(canopyGeo, umbGlassMat);
    canopy.rotation.x = Math.PI;
    canopy.position.y = 0.60;
    umbrella.add(shaft, handleStick, jHook, canopy);

    const rimRadius = 0.54 * Math.sin(Math.PI * 0.44);
    const rimY = 0.60 - 0.54 * Math.cos(Math.PI * 0.44);
    const hemRing = new THREE.Mesh(
      new THREE.TorusGeometry(rimRadius, 0.008, 6, 8),
      createAnimeMaterial({ color: 0xf4fafa })
    );
    hemRing.rotation.x = Math.PI / 2;
    hemRing.position.y = rimY;
    umbrella.add(hemRing);

    for (let r = 0; r < 8; r++) {
      const a = (r / 8) * Math.PI * 2;
      const ribPts = [
        new THREE.Vector3(0, 0.07, 0),
        new THREE.Vector3(Math.cos(a) * rimRadius * 0.58, 0.22, Math.sin(a) * rimRadius * 0.58),
        new THREE.Vector3(Math.cos(a) * rimRadius, rimY, Math.sin(a) * rimRadius),
      ];
      const ribCurve = new THREE.QuadraticBezierCurve3(ribPts[0], ribPts[1], ribPts[2]);
      const ribLine = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 6, 0.004, 4, false), chromeMat);
      umbrella.add(ribLine);
    }

    // 52 Translucent Warm-Glinting Raindrop Beads clinging to the transparent umbrella canopy & rim!
    // Uses rainBeadMat (depthWrite: false) so ZERO dark outline circles appear around tiny beads!
    const beadGeo = new THREE.SphereGeometry(0.0075, 6, 6);
    for (let b = 0; b < 52; b++) {
      const th = b < 12 ? (Math.PI * 0.435) : (0.10 + rng() * (Math.PI * 0.41));
      const ph = b < 12 ? ((b / 12) * Math.PI * 2) : (rng() * Math.PI * 2);
      const bx = 0.544 * Math.sin(th) * Math.cos(ph);
      const bz = 0.544 * Math.sin(th) * Math.sin(ph);
      const by = 0.60 - 0.544 * Math.cos(th);
      const bead = new THREE.Mesh(beadGeo, rainBeadMat);
      bead.position.set(bx, by, bz);
      bead.scale.setScalar(0.65 + rng() * 0.72);
      umbrella.add(bead);
    }
    root.add(umbrella);

    // Umbrella rim lowest tip periodic dripper! (4.3 伞沿偶尔滴水)
    dripSources.push({
      x: 5.14,
      y: 1.71,
      z: 10.89,
      groundY: 1.43,
      isWater: false,
      isPuddle: false,
      period: 1.95,
      offset: 0.40,
    });
  }

  // Boat gunwale raindrop drippers into harbor water -> concentric water ripples! (8.1 & 10.1)
  dripSources.push(
    { x: -1.55, y: 0.58, z: -1.35, groundY: 0.0, isWater: true, isPuddle: false, period: 2.3, offset: 0.9 },
    { x: -1.58, y: 0.56, z: -6.10, groundY: 0.0, isWater: true, isPuddle: false, period: 2.7, offset: 1.8 },
    { x: -0.75, y: 0.42, z: 2.45, groundY: 0.0, isWater: true, isPuddle: false, period: 3.0, offset: 2.5 }
  );

  // ============================================================================
  // 4. SECTION 6 HARBOR PROPS (鱼箱周转筐、晒网与浮球绳串、绞盘吊杆、浮标、网兜水桶、自动贩卖机、告示牌、风向袋小旗)
  // ============================================================================

  // 4a. Stacked rain-wet white plastic fish boxes & blue crates around quay & warehouse
  function addOutdoorCrateCluster(cx, cz, specs) {
    const g = new THREE.Group();
    g.position.set(cx, 1.65, cz);
    for (const [ox, oz, count, isBlue, rot] of specs) {
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.32, 0.54),
          isBlue ? crateBlueMat : foamBoxMat
        );
        m.position.set(ox + (rng() - 0.5) * 0.04, 0.16 + i * 0.325, oz + (rng() - 0.5) * 0.04);
        m.rotation.y = rot + (rng() - 0.5) * 0.08;
        m.castShadow = true;
        m.receiveShadow = true;
        addInkEdges(m, 30, 0.35);
        g.add(m);
      }
    }
    root.add(g);
  }
  addOutdoorCrateCluster(-8.1, 15.6, [
    [0, 0, 4, false, 0.1],
    [0.1, 0.65, 3, true, -0.12],
    [-0.85, 0.25, 2, false, 0.3],
  ]);
  addOutdoorCrateCluster(-5.5, 5.8, [
    [0, 0, 3, true, 0.22],
    [0.68, 0.15, 2, false, -0.18],
  ]);
  addOutdoorCrateCluster(-11.8, 17.8, [
    [0, 0, 3, true, -0.15],
    [0.72, 0.12, 2, false, 0.25],
  ]);
  {
    const pallet = new THREE.Group();
    pallet.position.set(-4.6, 1.65, 16.4);
    pallet.rotation.y = 0.24;
    const woodMat = createAnimeMaterial({ color: 0xa48058, wetness: 0.45 });
    const basePlank = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.10, 0.95), woodMat);
    basePlank.position.y = 0.05;
    addInkEdges(basePlank);
    const hawser = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.065, 7, 14), ropeCoilMat);
    hawser.rotation.x = Math.PI / 2;
    hawser.position.set(-0.22, 0.16, 0.08);
    const spareFloat = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      createAnimeMaterial({ color: 0xee6d38, wetness: 0.5 })
    );
    spareFloat.position.set(0.28, 0.21, -0.14);
    addInkEdges(spareFloat);
    pallet.add(basePlank, hawser, spareFloat);
    pallet.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(pallet);
  }

  // 4b. Iron Drying Rack with Fishing Nets & Float-Strung Ropes (6 晒在铁架上的渔网，以及缀满浮球的绳串)
  const netClothPanels = [];
  const floatStrings = [];
  {
    const rack = new THREE.Group();
    rack.position.set(-7.1, 1.65, -9.4);
    rack.rotation.y = 0.15;
    for (const sz of [-1.7, 1.7]) {
      for (const tilt of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.35, 7), lampPostMat);
        leg.position.set(tilt * 0.38, 1.12, sz);
        leg.rotation.z = tilt * 0.18;
        leg.castShadow = true;
        rack.add(leg);
      }
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.8, 8), lampPostMat);
    topBar.rotation.x = Math.PI / 2;
    topBar.position.set(0, 2.22, 0);
    rack.add(topBar);

    const netGeo = new THREE.PlaneGeometry(3.2, 1.75, 16, 10);
    netGeo.translate(0, -0.875, 0);
    const netMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: SHARED_ANIME_UNIFORMS.uTime,
        uWind: { value: 0.25 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWind;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float hang = 1.0 - uv.y;
          p.x += (uWind * 0.44 + sin(uTime * 3.4 + p.z * 2.2) * (0.04 + uWind * 0.15)) * hang * hang;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          float hem = 0.08 + 0.06 * sin(vUv.x * 12.0);
          if (vUv.y < hem) discard;
          vec2 dUv = vec2(vUv.x * 38.0 + vUv.y * 22.0, vUv.x * 38.0 - vUv.y * 22.0);
          vec2 g = abs(fract(dUv) - 0.5);
          float thread = 1.0 - smoothstep(0.06, 0.14, min(g.x, g.y));
          float topBorder = smoothstep(0.94, 0.97, vUv.y);
          float alpha = clamp(thread * 0.78 + topBorder * 0.9, 0.0, 0.92);
          if (alpha < 0.12) discard;
          vec3 col = mix(vec3(0.18, 0.48, 0.46), vec3(0.85, 0.46, 0.28), topBorder);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const netMesh = new THREE.Mesh(netGeo, netMat);
    netMesh.rotation.y = Math.PI / 2;
    netMesh.position.set(0, 2.20, 0);
    rack.add(netMesh);
    netClothPanels.push({ mat: netMat, wx: -7.1, wz: -9.4 });

    const floatGroup = new THREE.Group();
    floatGroup.position.set(0.08, 2.20, 0);
    const floatCols = [0xee6d38, 0x4bb5ad, 0xf2c138, 0x3b849e];
    for (let f = 0; f < 13; f++) {
      const u = f / 12;
      const fz = lerp(-1.55, 1.55, u);
      const sagY = -Math.sin(u * Math.PI) * 0.52;
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 8),
        createAnimeMaterial({ color: floatCols[f % floatCols.length], wetness: 0.5 })
      );
      ball.position.set(0, sagY, fz);
      addInkEdges(ball, 40, 0.25);
      floatGroup.add(ball);
    }
    const fCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, -1.6),
      new THREE.Vector3(0, -0.58, 0),
      new THREE.Vector3(0, 0, 1.6)
    );
    const fRope = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 16, 0.012, 5, false), ropeCoilMat);
    floatGroup.add(fRope);
    rack.add(floatGroup);
    floatStrings.push({ group: floatGroup, wx: -7.1, wz: -9.4 });

    root.add(rack);
  }

  // 4c. Rusty Hand-Cranked Winch & Small Davit Crane (6 锈迹斑斑的手摇绞盘与小型吊杆)
  {
    const crane = new THREE.Group();
    crane.position.set(-4.52, 1.65, -4.85);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.38), rustMetalMat);
    ped.position.y = 0.08;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.85, 8), rustMetalMat);
    mast.position.y = 1.0;
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.45, 8), rustMetalMat);
    boom.position.set(0.52, 1.98, 0);
    boom.rotation.z = -1.12;
    addInkEdges(mast);
    addInkEdges(boom);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 10), darkTrimMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(-0.14, 0.85, 0);
    const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), rustMetalMat);
    crankArm.position.set(-0.14, 0.94, 0.16);
    const handleGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 6), rustMetalMat);
    handleGrip.rotation.x = Math.PI / 2;
    handleGrip.position.set(-0.14, 1.04, 0.22);

    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.85, 5), darkTrimMat);
    cable.position.set(1.12, 1.68, 0);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.016, 6, 10, Math.PI * 1.35), rustMetalMat);
    hook.position.set(1.12, 1.22, 0);

    crane.add(ped, mast, boom, drum, crankArm, handleGrip, cable, hook);
    crane.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(crane);

    // Open-frame geared hand winch at the top-east side of the concrete boat slipway
    const slipWinch = new THREE.Group();
    slipWinch.position.set(3.52, 1.65, 8.48);
    const wBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.44), rustMetalMat);
    wBase.position.y = 0.025;
    addInkEdges(wBase);
    slipWinch.add(wBase);
    for (const sx of [-0.21, 0.21]) {
      for (const sz of [-0.11, 0.11]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.055), rustMetalMat);
        leg.position.set(sx, 0.24, sz * 0.65);
        leg.rotation.x = sz > 0 ? -0.24 : 0.24;
        slipWinch.add(leg);
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 8), rustMetalMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(sx, 0.43, 0);
      slipWinch.add(cap);
    }
    const wAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.56, 8), darkTrimMat);
    wAxle.rotation.z = Math.PI / 2;
    wAxle.position.y = 0.43;
    const wDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.34, 12), ropeCoilMat);
    wDrum.rotation.z = Math.PI / 2;
    wDrum.position.y = 0.43;
    const wGear = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.035, 14), rustMetalMat);
    wGear.rotation.z = Math.PI / 2;
    wGear.position.set(0.25, 0.43, 0);
    addInkEdges(wGear, 25, 0.4);
    const wCrank = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.28, 0.028), darkTrimMat);
    wCrank.position.set(0.30, 0.52, 0.05);
    wCrank.rotation.x = 0.45;
    const wGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6), rustMetalMat);
    wGrip.rotation.z = Math.PI / 2;
    wGrip.position.set(0.36, 0.63, 0.11);
    slipWinch.add(wAxle, wDrum, wGear, wCrank, wGrip);
    slipWinch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(slipWinch);

    const haulCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(3.52, 2.06, 8.38),
      new THREE.Vector3(3.26, 1.64, 7.86),
      new THREE.Vector3(2.98, 1.40, 7.36)
    );
    const haulCable = new THREE.Mesh(new THREE.TubeGeometry(haulCurve, 8, 0.014, 5, false), ropeCoilMat);
    haulCable.castShadow = true;
    root.add(haulCable);
  }

  // 4d. Numbered Floating Mooring Buoys in Harbor Water (6 涂有褪色编号的系船浮标 — cleanly framing Boat #4's channel!)
  const floatingBuoys = [];
  {
    const buoyDefs = [
      { x: 5.2, z: 1.5, label: 'S-04', bg: '#e67342' },
      { x: 5.5, z: -5.2, label: 'S-12', bg: '#d99b38' },
      { x: 11.2, z: -9.2, label: 'B-08', bg: '#e06848' },
    ];
    for (const bd of buoyDefs) {
      const bg = new THREE.Group();
      bg.position.set(bd.x, 0.0, bd.z);
      const tex = makeNumberedTexture(bd.label, bd.bg, '#f7f8f2');
      const bMat = createAnimeMaterial({ color: 0xffffff, map: tex, wetness: 0.65 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.48, 14), bMat);
      body.position.y = 0.12;
      body.rotation.y = -0.75;
      const coneTop = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.22, 14),
        createAnimeMaterial({ color: bd.bg, wetness: 0.5 })
      );
      coneTop.position.y = 0.47;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 10), rustMetalMat);
      ring.position.y = 0.62;
      addInkEdges(body, 35, 0.3);
      bg.add(body, coneTop, ring);
      root.add(bg);
      floatingBuoys.push({ group: bg, x: bd.x, z: bd.z, phase: rng() * 6.28 });
    }
  }

  // 4e. Long-Handled Landing Net & Bucket leaning against Warehouse front pier — 100% clear of Vending Machine!
  // (6 靠在墙边的长柄网兜和水桶)
  {
    const wallProps = new THREE.Group();
    wallProps.position.set(-9.18, 1.65, 8.84);

    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.145, 0.34, 14),
      createAnimeMaterial({ color: 0x458fb0, wetness: 0.55 })
    );
    bucket.position.set(0.30, 0.17, -0.22);
    bucket.castShadow = true;
    addInkEdges(bucket);
    const bucketWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.165, 12),
      createAnimeMaterial({ color: 0x7bc8cc, wetness: 0.9 })
    );
    bucketWater.rotation.x = -Math.PI / 2;
    bucketWater.position.set(0.30, 0.29, -0.22);
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.01, 5, 12, Math.PI), chromeMat);
    bail.position.set(0.30, 0.32, -0.22);
    bail.rotation.x = 0.65;

    const netPole = new THREE.Group();
    netPole.position.set(0.24, 0, 0.06);
    netPole.rotation.z = 0.12;
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.021, 1.95, 7),
      createAnimeMaterial({ color: 0xb88c58 })
    );
    handle.position.y = 0.98;
    handle.castShadow = true;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.014, 6, 18), chromeMat);
    hoop.position.set(0, 2.20, 0);
    hoop.rotation.y = Math.PI / 2 - 0.15;

    const bagMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          vec2 dUv = vec2(vUv.x * 18.0 + vUv.y * 14.0, vUv.x * 18.0 - vUv.y * 14.0);
          vec2 g = abs(fract(dUv) - 0.5);
          float thread = 1.0 - smoothstep(0.07, 0.18, min(g.x, g.y));
          if (thread < 0.12) discard;
          gl_FragColor = vec4(0.19, 0.50, 0.47, thread * 0.85);
        }
      `,
    });
    const bagGeo = new THREE.CylinderGeometry(0.24, 0.06, 0.44, 12, 4, true);
    const bPos = bagGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const f = 0.5 - bPos.getY(i) / 0.44;
      bPos.setX(i, bPos.getX(i) + f * 0.20);
      bPos.setY(i, bPos.getY(i) * 0.55 - f * f * 0.24);
    }
    const meshBag = new THREE.Mesh(bagGeo, bagMat);
    meshBag.position.set(0.04, 2.16, 0);
    meshBag.rotation.z = -Math.PI / 2;
    netPole.add(handle, hoop, meshBag);

    wallProps.add(bucket, bucketWater, bail, netPole);
    root.add(wallProps);
  }

  // 4f. Vending Machine with Rusty Rain Awning & Softly Glowing Lightbox (6 带锈蚀遮雨檐的自动贩卖机，灯箱微微发亮)
  // Recycle bin placed on the NORTH (-Z) side so the landing net & bucket on the south side stay 100% unobstructed!
  {
    const vm = new THREE.Group();
    vm.position.set(-8.86, 1.65, 7.64);

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 1.88, 1.04),
      createAnimeMaterial({ color: 0xeaf2f4, wetness: 0.25 })
    );
    cabinet.position.y = 0.94;
    cabinet.castShadow = true;
    addInkEdges(cabinet);

    const frontFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 1.80),
      createAnimeMaterial({
        color: 0xffffff,
        map: textures.vendingFront,
        emissive: 0xfff5d6,
        emissiveMap: textures.vendingFront,
        emissiveIntensity: 0.65,
      })
    );
    frontFace.rotation.y = Math.PI / 2;
    frontFace.position.set(0.386, 0.94, 0);

    const vmGlow = new THREE.PointLight(0xfff1c4, 0.75, 3.8, 1.6);
    vmGlow.position.set(0.78, 1.15, 0);

    // Rusted Corrugated Rain Awning overhead (带锈蚀遮雨檐)
    const awning = new THREE.Group();
    awning.position.set(0.14, 2.06, 0);
    const roofSheet = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.05, 1.28), rustMetalMat);
    roofSheet.rotation.z = -0.22;
    addInkEdges(roofSheet);
    for (const sz of [-0.55, 0.55]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.04), rustMetalMat);
      bracket.position.set(-0.14, -0.14, sz);
      bracket.rotation.z = 0.34;
      awning.add(bracket);
    }
    awning.add(roofSheet);

    // Bottle/Can Recycling Bin placed neatly on the NORTH (-Z) flank of the vending machine!
    const recycleBin = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.72, 0.34),
      createAnimeMaterial({ color: 0x3b86a1, wetness: 0.35 })
    );
    recycleBin.position.set(-0.06, 0.36, -0.74);
    addInkEdges(recycleBin);

    vm.add(cabinet, frontFace, vmGlow, awning, recycleBin);
    root.add(vm);
  }

  // 4g. Faded Signboard with Harbor Name & "注意落水" (6 写有港名和“注意落水”的褪色告示牌)
  {
    const signGroup = new THREE.Group();
    signGroup.position.set(5.22, 1.65, 9.52);
    signGroup.rotation.y = -0.58;

    for (const sx of [-0.46, 0.46]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 1.55, 8), rustMetalMat);
      post.position.set(sx, 0.77, 0);
      post.castShadow = true;
      signGroup.add(post);
    }
    const backing = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.86, 0.04), rustMetalMat);
    backing.position.y = 1.18;
    addInkEdges(backing);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.82),
      createAnimeMaterial({ color: 0xffffff, map: textures.harborSign, wetness: 0.3 })
    );
    face.position.set(0, 1.18, 0.025);
    const faceBack = face.clone();
    faceBack.rotation.y = Math.PI;
    faceBack.position.z = -0.025;
    signGroup.add(backing, face, faceBack);
    root.add(signGroup);
  }

  // 4h. Windsock & Small Harbor Flags blown askew by Sea Breeze (6 & 10.2 被海风吹得歪斜的风向袋与小旗)
  const windItems = [];
  {
    const wsGroup = new THREE.Group();
    wsGroup.position.set(-4.6, 1.65, -13.35);
    const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 3.65, 8), lampPostMat);
    wsPole.position.y = 1.82;
    wsGroup.add(wsPole);

    const sockPivot = new THREE.Group();
    sockPivot.position.y = 3.58;
    const sockOrange = createAnimeMaterial({ color: PALETTE.lifebuoyOrange });
    const sockWhite = createAnimeMaterial({ color: 0xf7fafa });
    const sockSegs = [];
    for (let s = 0; s < 5; s++) {
      const r0 = lerp(0.16, 0.075, s / 5);
      const r1 = lerp(0.16, 0.075, (s + 1) / 5);
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(r1, r0, 0.22, 10, 1, true),
        s % 2 === 0 ? sockOrange : sockWhite
      );
      seg.rotation.z = Math.PI / 2;
      seg.position.x = -0.14 - s * 0.21;
      sockPivot.add(seg);
      sockSegs.push(seg);
    }
    wsGroup.add(sockPivot);
    root.add(wsGroup);
    windItems.push({ type: 'windsock', pivot: sockPivot, segs: sockSegs, wx: -4.6, wz: -13.35 });

    const flagSpots = [
      { x: 3.8, y: 1.82, z: -14.95, col: 0xf2c138, h: 1.85 },
      { x: -1.2, y: 1.82, z: -14.95, col: 0xe8643c, h: 1.75 },
      { x: 0.95, y: 1.65, z: 8.45, col: 0x3da8a5, h: 1.95 },
    ];
    for (const fs of flagSpots) {
      const fg = new THREE.Group();
      fg.position.set(fs.x, fs.y, fs.z);
      fg.rotation.z = 0.07;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, fs.h, 6), lampPostMat);
      pole.position.y = fs.h * 0.5;
      fg.add(pole);

      const bannerGeo = new THREE.PlaneGeometry(0.56, 0.32, 6, 2);
      bannerGeo.translate(-0.28, 0, 0);
      const bannerMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uTime: SHARED_ANIME_UNIFORMS.uTime,
          uWind: { value: 0.3 },
          uColor: { value: new THREE.Color(fs.col) },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uWind;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float dist = 1.0 - uv.x;
            p.z += sin(uTime * (6.5 + uWind * 6.0) - dist * 5.0) * (0.04 + uWind * 0.11) * dist;
            p.y -= (1.0 - clamp(uWind * 1.4, 0.0, 0.85)) * 0.16 * dist;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            if (abs(vUv.y - 0.5) > 0.5 * vUv.x + 0.06) discard;
            gl_FragColor = vec4(uColor, 1.0);
          }
        `,
      });
      const banner = new THREE.Mesh(bannerGeo, bannerMat);
      banner.position.y = fs.h - 0.18;
      fg.add(banner);
      root.add(fg);
      windItems.push({ type: 'flag', banner, mat: bannerMat, wx: fs.x, wz: fs.z });
    }
  }

  // ============================================================================
  // 5. SEAGULLS (10.5 & 10.6 盘旋滑翔、掠过水面、时而落到系船柱/船顶栏杆/水面上收起翅膀、推近时扑翅飞走)
  // ============================================================================
  const whiteBirdMat = createAnimeMaterial({ color: 0xf7fbfc });
  const grayWingMat = createAnimeMaterial({ color: 0x8ca5af });
  const wingTipMat = createAnimeMaterial({ color: 0x3b4d56 });
  const beakMat = createAnimeMaterial({ color: 0xf2ad38 });
  const eyeBirdMat = new THREE.MeshBasicMaterial({ color: 0x1b282e });

  function createSeagullRig() {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), whiteBirdMat);
    body.scale.set(0.86, 0.84, 1.78);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), whiteBirdMat);
    head.position.set(0, 0.078, -0.15);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 5, 5), eyeBirdMat);
      eye.position.set(sx * 0.048, 0.012, -0.028);
      head.add(eye);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.088, 6), beakMat);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, -0.006, -0.085);
    head.add(beak);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.15, 5), whiteBirdMat);
    tail.rotation.x = Math.PI / 2;
    tail.scale.set(1.15, 1.0, 0.28);
    tail.position.set(0, 0.01, 0.20);

    // Webbed orange legs for perched posture
    const legsGroup = new THREE.Group();
    for (const sx of [-0.035, 0.035]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 5), beakMat);
      leg.position.set(sx, -0.08, -0.01);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.01, 0.045), beakMat);
      foot.position.set(sx, -0.118, -0.022);
      legsGroup.add(leg, foot);
    }
    bird.add(body, head, tail, legsGroup);

    const leftWing = new THREE.Group();
    leftWing.position.set(-0.06, 0.042, -0.02);
    const lwInner = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.13), grayWingMat);
    lwInner.position.set(-0.14, 0, 0);
    const lwTip = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.014, 0.095), wingTipMat);
    lwTip.position.set(-0.37, -0.01, 0.032);
    lwTip.rotation.y = 0.26;
    leftWing.add(lwInner, lwTip);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.06, 0.042, -0.02);
    const rwInner = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.13), grayWingMat);
    rwInner.position.set(0.14, 0, 0);
    const rwTip = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.014, 0.095), wingTipMat);
    rwTip.position.set(0.37, -0.01, 0.032);
    rwTip.rotation.y = -0.26;
    rightWing.add(rwInner, rwTip);

    // Folded wings mesh for perched state (收起翅膀)
    const foldedWings = new THREE.Group();
    for (const sx of [-1, 1]) {
      const fw = new THREE.Mesh(new THREE.SphereGeometry(0.086, 8, 6), grayWingMat);
      fw.scale.set(0.45, 0.72, 1.88);
      fw.position.set(sx * 0.068, 0.02, 0.04);
      const fTip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 5), wingTipMat);
      fTip.rotation.x = Math.PI / 2;
      fTip.position.set(sx * 0.052, 0.015, 0.19);
      foldedWings.add(fw, fTip);
    }
    bird.add(leftWing, rightWing, foldedWings);

    return { bird, leftWing, rightWing, foldedWings, head, legsGroup };
  }

  // 4 Continuously Soaring / Skimming Seagulls in the harbor sky
  const flyingSeagulls = [];
  const orbitDefs = [
    { cx: 3.5, cz: 2.0, rx: 8.5, rz: 7.2, baseY: 6.8, swoopY: 2.2, speed: 0.34, phase: 0.0 },
    { cx: 5.5, cz: -3.5, rx: 9.2, rz: 6.5, baseY: 7.6, swoopY: 0.65, speed: 0.29, phase: 2.1 },
    { cx: -0.5, cz: 5.5, rx: 7.4, rz: 6.8, baseY: 5.9, swoopY: 3.2, speed: 0.38, phase: 4.2 },
    { cx: 1.5, cz: -1.0, rx: 10.2, rz: 8.4, baseY: 8.8, swoopY: 4.6, speed: 0.26, phase: 5.0 },
  ];
  for (const od of orbitDefs) {
    const rig = createSeagullRig();
    rig.foldedWings.visible = false;
    rig.legsGroup.visible = false;
    root.add(rig.bird);
    flyingSeagulls.push({ ...od, rig });
  }

  // 2 Autonomous Cyclic Landing & Perching Seagulls (10.5 时而掠过水面，时而落在系船柱、船顶栏杆或水面上，收起翅膀)
  const cyclicSeagulls = [];
  {
    const cycDefs = [
      {
        // Lands on outer berth bollard (-4.32, 2.14, -6.50), folds wings, rests, then takes off again!
        perchPos: new THREE.Vector3(-4.32, 2.14, -6.50),
        perchRotY: 1.15,
        orbitCx: 2.2, orbitCz: -5.5, rx: 6.5, rz: 5.2, skyY: 6.4,
        onWater: false,
        cycleOffset: 4.0,
      },
      {
        // Skims water, alights on harbor water at (9.4, 0.09, 2.8), folds wings & bobs on waves, then flies off!
        perchPos: new THREE.Vector3(9.4, 0.09, 2.8),
        perchRotY: -0.85,
        orbitCx: 9.4, orbitCz: -1.8, rx: 6.2, rz: 4.6, skyY: 5.8,
        onWater: true,
        cycleOffset: 26.0,
      },
    ];
    for (const cd of cycDefs) {
      const rig = createSeagullRig();
      root.add(rig.bird);
      cyclicSeagulls.push({ ...cd, rig, lastSplashCycle: -1 });
    }
  }

  // 4 Perched Camera-Reactive Seagulls (foreground hero bollard, inner bollard, Boat #3 cabin rail, water float)
  const perchedSeagulls = [];
  const perchDefs = [
    { id: 'bollardHero', pos: new THREE.Vector3(4.95, 2.14, 4.32), rotY: 0.55, onWater: false },
    { id: 'bollardInner', pos: new THREE.Vector3(-4.32, 2.14, 2.60), rotY: 1.25, onWater: false },
    {
      id: 'cabinRail',
      pos: new THREE.Vector3(-1.88, 1.92, -6.65),
      rotY: 1.35,
      onWater: false,
      boatCabinRef: boatsSystem.boats[2] ? boatsSystem.boats[2].cabin : null,
      cabinLocal: new THREE.Vector3(0.64, 1.71, -0.35),
    },
    { id: 'waterFloat', pos: new THREE.Vector3(8.2, 0.09, 5.2), rotY: -0.7, onWater: true },
  ];
  for (const pd of perchDefs) {
    const rig = createSeagullRig();
    rig.legsGroup.visible = !pd.onWater;
    rig.bird.position.copy(pd.pos);
    rig.bird.rotation.y = pd.rotY;
    root.add(rig.bird);
    perchedSeagulls.push({
      ...pd,
      rig,
      takeoffStart: -999,
      wasClose: false,
    });
  }

  // ============================================================================
  // 6. SCULPTED ANIME HARBOR CAT (10.5 & 10.6 舢板下避雨、雨疏时沿不同路线走动、雨密前跑回、推近时抬头看镜头)
  // ============================================================================
  const catRig = (() => {
    const cat = new THREE.Group();
    const furGinger = createAnimeMaterial({ color: 0xe4954d });
    const furStripe = createAnimeMaterial({ color: 0xb66328 });
    const furWhite = createAnimeMaterial({ color: 0xf8f6f0 });
    const eyeIris = new THREE.MeshBasicMaterial({ color: 0x377a5c });
    const eyePupil = new THREE.MeshBasicMaterial({ color: 0x152321 });
    const eyeCatch = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const nosePink = createAnimeMaterial({ color: 0xe98a84 });

    // Smooth high-segment sculpted cat torso, chest bib & rounded haunches
    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.165;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.092, 0.21, 10, 16), furGinger);
    body.rotation.x = Math.PI / 2;
    const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.102, 14, 12), furGinger);
    haunch.scale.set(0.96, 0.94, 1.12);
    haunch.position.set(0, -0.006, -0.085);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), furWhite);
    chest.scale.set(0.94, 0.96, 1.05);
    chest.position.set(0, -0.008, 0.105);
    // Tabby back stripes
    for (const sz of [-0.06, 0.0, 0.06]) {
      const saddleStripe = new THREE.Mesh(
        new THREE.TorusGeometry(0.089, 0.008, 6, 14, Math.PI * 0.85),
        furStripe
      );
      saddleStripe.position.set(0, 0.006, sz);
      saddleStripe.rotation.z = Math.PI * 0.075;
      torsoGroup.add(saddleStripe);
    }
    torsoGroup.add(body, haunch, chest);

    // Expressive Anime Cat Head
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.235, 0.175);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.090, 16, 14), furWhite);
    head.scale.set(1.06, 0.98, 0.98);
    const gingerCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.0925, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.50),
      furGinger
    );
    gingerCap.scale.set(1.06, 0.98, 0.98);
    gingerCap.rotation.x = -0.26;

    // Rounded twin whisker-pad cheeks
    for (const sx of [-0.022, 0.022]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), furWhite);
      cheek.scale.set(1.1, 0.85, 0.92);
      cheek.position.set(sx, -0.018, 0.072);
      headPivot.add(cheek);
    }
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 6), furWhite);
    chin.position.set(0, -0.034, 0.068);
    const stripeMid = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.006, 0.036), furStripe);
    stripeMid.position.set(0, 0.052, 0.058);
    stripeMid.rotation.x = 0.56;
    headPivot.add(chin, stripeMid);

    // Delicate anime cat whiskers
    const whiskerMat = new THREE.LineBasicMaterial({ color: 0x5c6e73, transparent: true, opacity: 0.68 });
    for (const sx of [-1, 1]) {
      for (const wy of [-0.009, -0.019]) {
        const wPts = [
          new THREE.Vector3(sx * 0.038, wy, 0.076),
          new THREE.Vector3(sx * 0.102, wy + (wy + 0.014) * 0.65, 0.068),
        ];
        headPivot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wPts), whiskerMat));
      }
    }

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.039, 0.084, 8), furGinger);
      ear.scale.set(1.0, 1.0, 0.62);
      ear.position.set(sx * 0.054, 0.084, -0.006);
      ear.rotation.z = -sx * 0.30;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.054, 6), nosePink);
      innerEar.scale.set(1.0, 1.0, 0.5);
      innerEar.position.set(sx * 0.052, 0.079, 0.007);
      innerEar.rotation.z = -sx * 0.30;

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0185, 10, 10), eyeIris);
      eye.scale.set(1.0, 1.10, 0.55);
      eye.position.set(sx * 0.038, 0.011, 0.079);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 8, 8), eyePupil);
      pupil.scale.set(0.62, 1.18, 0.6);
      pupil.position.set(sx * 0.038, 0.011, 0.086);
      const catchLight = new THREE.Mesh(new THREE.SphereGeometry(0.0048, 6, 6), eyeCatch);
      catchLight.position.set(sx * 0.033, 0.018, 0.090);
      headPivot.add(ear, innerEar, eye, pupil, catchLight);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), nosePink);
    nose.scale.set(1.15, 0.85, 0.9);
    nose.position.set(0, -0.006, 0.094);
    headPivot.add(head, gingerCap, nose);

    // Walking legs (with rounded white paws!) + Cozy folded loaf paws for sheltering under sampan!
    const legs = [];
    for (const [lx, lz] of [[-0.048, 0.10], [0.048, 0.10], [-0.048, -0.10], [0.048, -0.10]]) {
      const legGroup = new THREE.Group();
      legGroup.position.set(lx, 0.13, lz);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.095, 6, 10), lz > 0 ? furWhite : furGinger);
      limb.position.y = -0.055;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), furWhite);
      paw.scale.set(0.95, 0.68, 1.25);
      paw.position.set(0, -0.115, 0.010);
      legGroup.add(limb, paw);
      cat.add(legGroup);
      legs.push(legGroup);
    }

    const loafPaws = new THREE.Group();
    for (const sx of [-0.042, 0.042]) {
      const lp = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), furWhite);
      lp.scale.set(0.95, 0.58, 1.45);
      lp.position.set(sx, 0.022, 0.135);
      loafPaws.add(lp);
    }
    cat.add(loafPaws);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.18, -0.18);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.06, -0.10),
      new THREE.Vector3(0.025, 0.16, -0.15),
      new THREE.Vector3(0.04, 0.22, -0.13),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.020, 8, false), furGinger);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 8), furWhite);
    tailTip.position.set(0.04, 0.22, -0.13);
    tailPivot.add(tail, tailTip);

    cat.add(torsoGroup, headPivot, tailPivot);
    cat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    root.add(cat);
    return { cat, torsoGroup, headPivot, legs, loafPaws, tailPivot };
  })();

  // 4 Distinct Quay Stroll Routes starting & ending under the upside-down wooden sampan (10.5 沿堤岸自己挑路走动，每趟不同)
  const catRoutes = [
    // Route 0: Emerges onto slipway top, strolls around the main puddle & instrument cases, trots back!
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.56, 0.75, 6.18),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(1.95, 1.65, 8.22),
      new THREE.Vector3(0.65, 1.65, 9.45),
      new THREE.Vector3(0.25, 1.65, 10.65),
      new THREE.Vector3(0.85, 1.65, 9.25),
      new THREE.Vector3(1.95, 1.65, 8.22),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.56, 0.75, 6.18),
    ]),
    // Route 1: Walks up slipway, turns left toward L-corner bollards & Boat #1, trots back!
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.56, 0.75, 6.18),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.10, 1.65, 8.28),
      new THREE.Vector3(0.20, 1.65, 6.80),
      new THREE.Vector3(-1.85, 1.65, 5.10),
      new THREE.Vector3(-0.40, 1.65, 7.20),
      new THREE.Vector3(2.10, 1.65, 8.28),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.56, 0.75, 6.18),
    ]),
    // Route 2: Trots over to sniff the blue fish crates at (-5.2, 5.8), runs back!
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.56, 0.75, 6.18),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.10, 1.65, 8.28),
      new THREE.Vector3(-1.40, 1.65, 7.60),
      new THREE.Vector3(-4.65, 1.65, 6.15),
      new THREE.Vector3(-1.80, 1.65, 7.90),
      new THREE.Vector3(2.10, 1.65, 8.28),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.56, 0.75, 6.18),
    ]),
    // Route 3: Explores toward the vending machine glow & warehouse apron, then trots back!
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.56, 0.75, 6.18),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.05, 1.65, 8.30),
      new THREE.Vector3(-2.60, 1.65, 8.40),
      new THREE.Vector3(-6.80, 1.65, 8.05),
      new THREE.Vector3(-2.40, 1.65, 8.65),
      new THREE.Vector3(2.05, 1.65, 8.30),
      new THREE.Vector3(2.22, 1.18, 7.15),
      new THREE.Vector3(2.56, 0.75, 6.18),
    ]),
  ];

  // ============================================================================
  // 7. SUNSHOWER WEATHER VFX: GOLDEN RAIN STREAKS, DRIPPING BEADS, DISTANT SKY RAINBOW
  // ============================================================================

  // 7a. Sunshower Golden Slanted Rain Streaks with Spatial Gust Wave-Front Slant! (8.1 & 10.2)
  const RAIN_COUNT = 1650;
  const rainUniforms = {
    uTime: SHARED_ANIME_UNIFORMS.uTime,
    uDensity: { value: 0.56 },
    uBaseTilt: { value: 0.15 },
    uGustFront: { value: -30.0 },
    uGustActive: { value: 0.0 },
    uCloudCenter: SHARED_ANIME_UNIFORMS.uCloudCenter,
    uCloudStrength: SHARED_ANIME_UNIFORMS.uCloudStrength,
    uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
  };
  let rainLines = null;
  {
    const positions = new Float32Array(RAIN_COUNT * 2 * 3);
    const seeds = new Float32Array(RAIN_COUNT * 2 * 4);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (rng() - 0.5) * 39.0;
      const ry = rng() * 18.0;
      const rz = (rng() - 0.5) * 39.0;
      const rank = rng();
      const spd = 11.2 + rng() * 4.4;
      for (let end = 0; end < 2; end++) {
        const idx = i * 2 + end;
        positions[idx * 3] = rx;
        positions[idx * 3 + 1] = ry;
        positions[idx * 3 + 2] = rz;
        seeds[idx * 4] = end;
        seeds[idx * 4 + 1] = rank;
        seeds[idx * 4 + 2] = spd;
        seeds[idx * 4 + 3] = rng();
      }
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

    const rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: rainUniforms,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uDensity;
        uniform float uBaseTilt;
        uniform float uGustFront;
        uniform float uGustActive;
        varying float vVisible;
        varying float vGold;
        varying float vTipFade;
        varying vec3 vWorldPos;

        void main() {
          float isTail = aSeed.x;
          float rank = aSeed.y;
          float speed = aSeed.z;

          vVisible = smoothstep(rank - 0.08, rank + 0.08, uDensity);
          vTipFade = isTail;

          vec3 wp = position;
          float fall = mod(wp.y - uTime * speed, 18.5) - 0.5;
          wp.x = mod(wp.x - uTime * speed * uBaseTilt + 19.5, 39.0) - 19.5;
          wp.z = mod(wp.z + uTime * speed * (uBaseTilt * 0.65) + 19.5, 39.0) - 19.5;
          wp.y = fall;

          // Spatial gust tilt: rain slants sequentially along the advancing sea-gust path! (10.2 所到之处...雨丝更斜)
          float proj = -0.76 * wp.x + 0.65 * wp.z;
          float distGust = uGustFront - proj;
          float localGust = 0.0;
          if (uGustActive > 0.001 && distGust > -2.5 && distGust < 22.0) {
            localGust = smoothstep(-2.5, 3.2, distGust) * (1.0 - smoothstep(10.0, 22.0, distGust)) * uGustActive;
          }
          float tilt = uBaseTilt + localGust * 0.30;

          float streakLen = 0.48 + uDensity * 0.20 + localGust * 0.14;
          if (isTail > 0.5) {
            wp.y -= streakLen;
            wp.x -= streakLen * tilt;
            wp.z += streakLen * (tilt * 0.68);
          }

          vWorldPos = wp;
          vGold = aSeed.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uCloudCenter;
        uniform float uCloudStrength;
        uniform float uSkyDimming;
        varying float vVisible;
        varying float vGold;
        varying float vTipFade;
        varying vec3 vWorldPos;

        void main() {
          if (vVisible < 0.02 || vWorldPos.y < 0.05) discard;
          // Clip rain strictly outside roofed interiors & under the wooden sampan shelter!
          if (vWorldPos.x > -18.35 && vWorldPos.x < -9.05 && vWorldPos.z > 6.65 && vWorldPos.z < 16.95 && vWorldPos.y < 5.95) discard;
          if (vWorldPos.x > -16.75 && vWorldPos.x < -9.25 && vWorldPos.z > -6.15 && vWorldPos.z < 1.95 && vWorldPos.y < 5.15) discard;
          if (vWorldPos.x > 2.28 && vWorldPos.x < 3.60 && vWorldPos.z > 4.90 && vWorldPos.z < 7.50 && vWorldPos.y < 1.26) discard;

          float cloudAxis = -0.75 * vWorldPos.x + 0.66 * vWorldPos.z;
          float cloudDim = (1.0 - smoothstep(4.5, 15.5, abs(cloudAxis - uCloudCenter))) * uCloudStrength * 0.72;
          float sunFactor = clamp(1.0 - cloudDim - uSkyDimming * 0.6, 0.25, 1.0);

          // Warm golden sunshower glint (8.1 细雨持续斜落，在阳光中表现为带暖金色微光的短线)
          vec3 coolRain = vec3(0.76, 0.92, 0.95);
          vec3 warmGold = vec3(1.0, 0.89, 0.52);
          vec3 col = mix(coolRain, warmGold, (0.56 + 0.44 * vGold) * sunFactor);
          float tipAlpha = mix(0.45, 1.0, vTipFade);
          float alpha = vVisible * tipAlpha * (0.28 + 0.26 * sunFactor);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.frustumCulled = false;
    rainLines.renderOrder = 6;
    root.add(rainLines);
  }

  // 7b. Falling Water Droplet Meshes from Umbrella Rim, Lamp Ring Shades & Boat Gunwales!
  const dropMeshes = [];
  {
    const dropGeo = new THREE.SphereGeometry(0.020, 6, 6);
    dropGeo.scale(0.8, 1.6, 0.8);
    for (const src of dripSources) {
      const m = new THREE.Mesh(dropGeo, rainBeadMat);
      root.add(m);
      dropMeshes.push({ mesh: m, src, lastCycle: -1 });
    }
  }

  // 7c. Distant High-Sky Watercolor Anime Rainbow over Outer Sea (10.4 海面上空浮现一道极淡的彩虹，片刻后淡去)
  // Positioned far in the outer sea sky (z = -62, y >= 2.8) so it arches behind the lighthouse & horizon — NEVER cutting water!
  const rainbowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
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
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.004) discard;
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float r = length(p);
        if (r < 0.75 || r > 0.91 || p.y < 0.08) discard;

        float bandT = (r - 0.75) / 0.16;
        // Soft anime watercolor spectral bands
        vec3 c1 = vec3(0.46, 0.56, 0.92);
        vec3 c2 = vec3(0.36, 0.82, 0.80);
        vec3 c3 = vec3(0.58, 0.88, 0.50);
        vec3 c4 = vec3(0.96, 0.84, 0.42);
        vec3 c5 = vec3(0.96, 0.52, 0.44);

        vec3 col = mix(c1, c2, smoothstep(0.06, 0.30, bandT));
        col = mix(col, c3, smoothstep(0.30, 0.52, bandT));
        col = mix(col, c4, smoothstep(0.52, 0.74, bandT));
        col = mix(col, c5, smoothstep(0.74, 0.94, bandT));

        float radialFade = smoothstep(0.75, 0.79, r) * (1.0 - smoothstep(0.87, 0.91, r));
        // Fade gently well above horizon so both ends dissolve softly into the sea sky!
        float footFade = smoothstep(0.08, 0.42, p.y);
        gl_FragColor = vec4(col, radialFade * footFade * uOpacity);
      }
    `,
  });
  let rbPlane = null;
  {
    rbPlane = new THREE.Mesh(new THREE.PlaneGeometry(84.0, 42.0), rainbowMat);
    rbPlane.position.set(16.0, 2.6, -64.0);
    rbPlane.rotation.y = -0.34;
    rbPlane.renderOrder = 5;
    root.add(rbPlane);
  }

  // ============================================================================
  // PER-FRAME DETERMINISTIC UPDATE
  // ============================================================================
  const tmpAttachWorld = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();
  const tmpPrev = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpBinorm = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  function evalQuadBezier(out, p0, p1, p2, u) {
    const iu = 1.0 - u;
    const w0 = iu * iu;
    const w1 = 2.0 * iu * u;
    const w2 = u * u;
    out.set(
      p0.x * w0 + p1.x * w1 + p2.x * w2,
      p0.y * w0 + p1.y * w1 + p2.y * w2,
      p0.z * w0 + p1.z * w1 + p2.z * w2
    );
  }

  function update(t, weather, cameraPos, isExportTour) {
    // 1. Zero-GC in-place update for all bow & stern catenary mooring ropes!
    for (const dr of dynamicRopes) {
      const b = dr.boat;
      if (b.id === 4 && !b.isMoored) {
        dr.mesh.visible = false;
        continue;
      }
      dr.mesh.visible = true;
      b.group.updateMatrixWorld();
      tmpAttachWorld.copy(dr.localAttach).applyMatrix4(b.group.matrixWorld);

      const dist = dr.anchorPos.distanceTo(tmpAttachWorld);
      const slack = clamp(0.46 - (dist - dr.refDist) * 0.24, 0.08, 0.56);
      tmpMid.copy(dr.anchorPos).lerp(tmpAttachWorld, 0.5);
      tmpMid.y -= slack;

      const pAttr = dr.geo.attributes.position;
      const nAttr = dr.geo.attributes.normal;
      const cAttr = dr.geo.attributes.color;
      const segs = dr.ROPE_SEGS;
      const rSegs = dr.ROPE_RAD_SEGS;
      const rad = dr.ROPE_R;

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        evalQuadBezier(tmpPt, dr.anchorPos, tmpMid, tmpAttachWorld, u);
        evalQuadBezier(tmpPrev, dr.anchorPos, tmpMid, tmpAttachWorld, Math.max(0, u - 0.02));
        evalQuadBezier(tmpNext, dr.anchorPos, tmpMid, tmpAttachWorld, Math.min(1, u + 0.02));
        tmpTan.copy(tmpNext).sub(tmpPrev).normalize();
        tmpSide.crossVectors(tmpTan, worldUp);
        if (tmpSide.lengthSq() < 1e-5) tmpSide.set(1, 0, 0);
        else tmpSide.normalize();
        tmpBinorm.crossVectors(tmpSide, tmpTan).normalize();

        const wetMix = 1.0 - smoothstep(0.04, 0.62, tmpPt.y);
        const cr = lerp(dr.dryCol.r, dr.wetCol.r, wetMix);
        const cg = lerp(dr.dryCol.g, dr.wetCol.g, wetMix);
        const cb = lerp(dr.dryCol.b, dr.wetCol.b, wetMix);

        for (let j = 0; j <= rSegs; j++) {
          const ang = (j / rSegs) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const nx = tmpSide.x * ca + tmpBinorm.x * sa;
          const ny = tmpSide.y * ca + tmpBinorm.y * sa;
          const nz = tmpSide.z * ca + tmpBinorm.z * sa;
          const vIdx = i * (rSegs + 1) + j;
          pAttr.setXYZ(vIdx, tmpPt.x + nx * rad, tmpPt.y + ny * rad, tmpPt.z + nz * rad);
          nAttr.setXYZ(vIdx, nx, ny, nz);
          cAttr.setXYZ(vIdx, cr, cg, cb);
        }
      }
      pAttr.needsUpdate = true;
      nAttr.needsUpdate = true;
      cAttr.needsUpdate = true;
    }

    // 2. Wind-sensitive nets, float strings, windsock & flags along spatial gust path! (10.2)
    for (const np of netClothPanels) {
      const w = getWindAt(np.wx, np.wz, t, weather);
      np.mat.uniforms.uWind.value = w.strength;
    }
    for (const fs of floatStrings) {
      const w = getWindAt(fs.wx, fs.wz, t, weather);
      fs.group.rotation.z = w.strength * 0.28 + Math.sin(t * 3.2) * (0.03 + w.gustOnly * 0.09);
    }
    for (const wi of windItems) {
      const w = getWindAt(wi.wx, wi.wz, t, weather);
      if (wi.type === 'windsock') {
        wi.pivot.rotation.y = Math.atan2(w.dirZ, -w.dirX) + Math.sin(t * 2.5) * 0.08;
        wi.pivot.rotation.z = -(0.55 - clamp(w.strength * 0.55, 0.0, 0.48));
        wi.segs.forEach((seg, idx) => {
          seg.position.y = Math.sin(t * 6.5 - idx * 0.7) * (0.012 + w.gustOnly * 0.028);
        });
      } else if (wi.type === 'flag') {
        wi.mat.uniforms.uWind.value = w.strength;
        wi.banner.rotation.y = Math.atan2(w.dirZ, -w.dirX);
      }
    }

    // 3. Floating numbered mooring buoys (waves + Boat #4 sequential wake!)
    for (const fb of floatingBuoys) {
      const wake = boatsSystem.getWakeDisturbanceAt(fb.x, fb.z, t);
      fb.group.position.y = Math.sin(t * 1.45 + fb.phase) * 0.045 + wake * 0.11;
      fb.group.rotation.z = Math.sin(t * 1.6 + fb.phase) * 0.09 + wake * 0.26;
      fb.group.rotation.x = Math.cos(t * 1.3 + fb.phase) * 0.08 + wake * 0.18;
    }

    // 4. Soaring & skimming seagulls
    for (const sg of flyingSeagulls) {
      const a = t * sg.speed + sg.phase;
      const bx = clamp(sg.cx + Math.cos(a) * sg.rx, -18.5, 18.5);
      const bz = clamp(sg.cz + Math.sin(a) * sg.rz, -18.5, 18.5);
      const swoopFactor = Math.pow(0.5 + 0.5 * Math.sin(a * 0.5 + sg.phase), 2.0);
      let by = lerp(sg.swoopY, sg.baseY, swoopFactor);
      if (bz < -12.2 && bx < 10.6) {
        by = Math.max(by, 2.95);
      }

      const tx = -Math.sin(a) * sg.rx;
      const tz = Math.cos(a) * sg.rz;
      sg.rig.bird.position.set(bx, by, bz);
      sg.rig.bird.rotation.order = 'YXZ';
      sg.rig.bird.rotation.y = Math.atan2(-tx, -tz);
      sg.rig.bird.rotation.z = 0.24;

      const isClimbing = Math.cos(a * 0.5 + sg.phase) > 0.15;
      const flap = isClimbing
        ? Math.sin(t * 8.5 + sg.phase) * 0.52
        : 0.12 + Math.sin(t * 1.8 + sg.phase) * 0.05;
      sg.rig.leftWing.rotation.z = -flap;
      sg.rig.rightWing.rotation.z = flap;
    }

    // 4b. Autonomous Cyclic Landing & Perching Seagulls (10.5 时而落在系船柱或水面上，收起翅膀)
    for (const cg of cyclicSeagulls) {
      const cycT = ((t + cg.cycleOffset) % 30.0 + 30.0) % 30.0;
      const cycIdx = Math.floor((t + cg.cycleOffset) / 30.0);
      // 0..10s: Perched calmly with folded wings; 10..13s: Flap takeoff; 13..26s: Soar/skim orbit; 26..30s: Glide descent & flare to land!
      if (cycT < 10.0) {
        cg.rig.foldedWings.visible = true;
        cg.rig.legsGroup.visible = !cg.onWater;
        cg.rig.leftWing.visible = false;
        cg.rig.rightWing.visible = false;
        const bobY = cg.onWater ? Math.sin(t * 1.45) * 0.04 : 0;
        cg.rig.bird.position.set(cg.perchPos.x, cg.perchPos.y + bobY, cg.perchPos.z);
        cg.rig.bird.rotation.set(0, cg.perchRotY, 0);
        cg.rig.head.rotation.y = Math.sin(t * 1.4 + cg.cycleOffset) * 0.34;
        if (cg.onWater && cg.lastSplashCycle !== cycIdx) {
          cg.lastSplashCycle = cycIdx;
          baseWaterSystem.spawnWaterRipple(cg.perchPos.x, cg.perchPos.z, 0.9, t);
        }
      } else {
        cg.rig.foldedWings.visible = false;
        cg.rig.legsGroup.visible = false;
        cg.rig.leftWing.visible = true;
        cg.rig.rightWing.visible = true;
        cg.rig.head.rotation.y = 0;

        const flightU = (cycT - 10.0) / 20.0; // 0 -> 1 over the 20s flight loop
        const a = flightU * Math.PI * 2;
        const blendOrbit = smoothstep(0.0, 0.18, flightU) * (1.0 - smoothstep(0.80, 1.0, flightU));
        const ox = cg.orbitCx + Math.cos(a) * cg.rx;
        const oz = cg.orbitCz + Math.sin(a) * cg.rz;
        const oy = lerp(cg.perchPos.y + 1.2, cg.skyY, 0.5 + 0.5 * Math.sin(a));

        const px = lerp(cg.perchPos.x, ox, blendOrbit);
        const py = lerp(cg.perchPos.y, oy, smoothstep(0.0, 0.22, flightU) * (1.0 - smoothstep(0.78, 1.0, flightU)));
        const pz = lerp(cg.perchPos.z, oz, blendOrbit);

        const dtU = 0.01;
        const bNext = smoothstep(0.0, 0.18, Math.min(1, flightU + dtU)) * (1.0 - smoothstep(0.80, 1.0, Math.min(1, flightU + dtU)));
        const nx = lerp(cg.perchPos.x, cg.orbitCx + Math.cos(a + dtU * 6.28) * cg.rx, bNext) - px;
        const nz = lerp(cg.perchPos.z, cg.orbitCz + Math.sin(a + dtU * 6.28) * cg.rz, bNext) - pz;

        cg.rig.bird.position.set(px, py, pz);
        cg.rig.bird.rotation.order = 'YXZ';
        cg.rig.bird.rotation.y = (Math.hypot(nx, nz) > 0.001) ? Math.atan2(-nx, -nz) : cg.perchRotY;
        cg.rig.bird.rotation.z = 0.20 * blendOrbit;

        const brisk = (flightU < 0.22 || flightU > 0.84) ? 12.0 : 5.5;
        const amp = (flightU < 0.22 || flightU > 0.84) ? 0.58 : 0.18;
        const flap = Math.sin(t * brisk) * amp;
        cg.rig.leftWing.rotation.z = -flap;
        cg.rig.rightWing.rotation.z = flap;
      }
    }

    // 5. Camera-proximity takeoff for perched seagulls! (10.6 镜头推近时，停歇的海鸥扑翅飞走)
    for (const ps of perchedSeagulls) {
      if (ps.boatCabinRef) {
        ps.boatCabinRef.updateMatrixWorld();
        ps.pos.copy(ps.cabinLocal).applyMatrix4(ps.boatCabinRef.matrixWorld);
      }
      let flyElapsed = -1;
      if (isExportTour && ps.id === 'bollardHero') {
        if (t >= 12.1 && t <= 20.5) {
          flyElapsed = t - 12.1;
        }
      } else if (!isExportTour && cameraPos) {
        const d = cameraPos.distanceTo(ps.pos);
        const close = d < 6.8;
        if (close && !ps.wasClose && t - ps.takeoffStart > 8.5) {
          ps.takeoffStart = t;
        }
        ps.wasClose = close;
        if (t >= ps.takeoffStart && t - ps.takeoffStart < 8.0) {
          flyElapsed = t - ps.takeoffStart;
        }
      }

      if (flyElapsed >= 0) {
        ps.rig.foldedWings.visible = false;
        ps.rig.legsGroup.visible = false;
        ps.rig.leftWing.visible = true;
        ps.rig.rightWing.visible = true;

        const outBack = Math.sin(clamp(flyElapsed / 8.0, 0, 1) * Math.PI);
        const ang = flyElapsed * 1.15;
        ps.rig.bird.position.set(
          ps.pos.x + Math.sin(ang) * 4.2 * outBack,
          ps.pos.y + 3.6 * outBack,
          ps.pos.z - Math.cos(ang) * 3.8 * outBack + 3.8 * outBack
        );
        ps.rig.bird.rotation.y = ps.rotY + ang;
        const flap = Math.sin(t * 12.5) * 0.62;
        ps.rig.leftWing.rotation.z = -flap;
        ps.rig.rightWing.rotation.z = flap;
      } else {
        ps.rig.foldedWings.visible = true;
        ps.rig.legsGroup.visible = !ps.onWater;
        ps.rig.leftWing.visible = false;
        ps.rig.rightWing.visible = false;
        const bobY = ps.onWater ? Math.sin(t * 1.4) * 0.04 : 0;
        ps.rig.bird.position.set(ps.pos.x, ps.pos.y + bobY, ps.pos.z);
        ps.rig.bird.rotation.y = ps.rotY;
        ps.rig.head.rotation.y = Math.sin(t * 1.3 + ps.pos.x) * 0.32;
      }
    }

    // 6. Harbor Cat (10.5 & 10.6 舢板下避雨 -> 雨疏时沿不同路线走动 -> 雨变密前跑回 -> 推近时抬头看镜头!)
    {
      const tc = weather.tc;
      const cycleIdx = Math.max(0, Math.floor(t / WORLD_CYCLE));
      const route = catRoutes[cycleIdx % catRoutes.length];

      if (tc >= 8.8 && tc <= 20.2) {
        let u;
        if (tc < 15.2) {
          u = lerp(0.0, 0.52, smootherstep(8.8, 15.2, tc));
        } else if (tc < 17.6) {
          u = lerp(0.52, 0.58, smoothstep(15.2, 17.6, tc));
        } else {
          u = lerp(0.58, 0.97, smootherstep(17.6, 20.2, tc));
        }

        const pos = route.getPointAt(clamp(u, 0, 0.999999));
        const tan = route.getTangentAt(clamp(u, 0.001, 0.999));
        catRig.cat.position.copy(pos);
        catRig.cat.rotation.order = 'YXZ';
        catRig.cat.rotation.y = Math.atan2(tan.x, tan.z);
        // Align body pitch with slipway slope when climbing/descending the ramp!
        const horizLen = Math.hypot(tan.x, tan.z) || 1;
        catRig.cat.rotation.x = -Math.atan2(tan.y, horizLen) * 0.85;
        catRig.cat.rotation.z = 0;

        const isTrottingBack = tc >= 17.6;
        const isPaused = tc >= 15.4 && tc < 17.5;
        const strideFreq = isTrottingBack ? 15.0 : 8.4;
        const strideAmp = isPaused ? 0.0 : (isTrottingBack ? 0.52 : 0.36);

        catRig.loafPaws.visible = false;
        catRig.legs.forEach((l) => { l.visible = true; });
        catRig.legs[0].rotation.x = Math.sin(t * strideFreq) * strideAmp;
        catRig.legs[1].rotation.x = -Math.sin(t * strideFreq) * strideAmp;
        catRig.legs[2].rotation.x = -Math.sin(t * strideFreq) * strideAmp;
        catRig.legs[3].rotation.x = Math.sin(t * strideFreq) * strideAmp;
        catRig.torsoGroup.position.y = 0.165 + (isPaused ? 0 : Math.abs(Math.sin(t * strideFreq)) * 0.014);
        catRig.headPivot.position.y = 0.235;
      } else {
        // Sheltering dry & cozy in a tucked cat-loaf pose under the upside-down wooden sampan!
        const rampAngle = Math.atan2(1.65 - (-0.52), 8.2 - 3.6);
        catRig.cat.position.set(2.55, 0.742, 6.18);
        catRig.cat.rotation.order = 'YXZ';
        catRig.cat.rotation.y = -1.36;
        // Align loaf posture slightly to the inclined slipway plane
        catRig.cat.rotation.z = rampAngle * 0.85;
        catRig.cat.rotation.x = 0.08;

        catRig.legs.forEach((l) => { l.visible = false; });
        catRig.loafPaws.visible = true;
        catRig.torsoGroup.position.y = 0.105;
        catRig.headPivot.position.y = 0.185;
      }

      catRig.tailPivot.rotation.y = Math.sin(t * 2.3) * 0.34;

      // Look up at camera when watched! (10.6 镜头推近时，港猫抬头看一眼镜头)
      let lookBlend = 0;
      if (isExportTour && t >= 20.0 && t <= 24.5) {
        lookBlend = smoothstep(20.3, 21.1, t) * (1.0 - smoothstep(23.5, 24.3, t));
      } else if (cameraPos) {
        const dCat = cameraPos.distanceTo(catRig.cat.position);
        lookBlend = 1.0 - smoothstep(5.8, 8.8, dCat);
      }

      if (lookBlend > 0.02 && cameraPos) {
        const toCam = cameraPos.clone().sub(catRig.cat.position);
        const worldYaw = Math.atan2(toCam.x, toCam.z);
        let relYaw = worldYaw - catRig.cat.rotation.y;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        relYaw = clamp(relYaw, -1.05, 1.05);
        const pitchUp = clamp(Math.atan2(toCam.y - catRig.cat.position.y - 0.18, Math.hypot(toCam.x, toCam.z)), 0.08, 0.65);

        catRig.headPivot.rotation.y = relYaw * lookBlend;
        catRig.headPivot.rotation.x = -pitchUp * lookBlend;
      } else {
        catRig.headPivot.rotation.y = Math.sin(t * 1.2) * 0.14;
        catRig.headPivot.rotation.x = 0.04;
      }
    }

    // 7. Sunshower Rain Streaks (with spatial gust front!), Falling Drips & Distant Sky Rainbow!
    rainUniforms.uDensity.value = weather.rainDensity;
    rainUniforms.uGustFront.value = weather.gust1Front;
    rainUniforms.uGustActive.value = weather.gust1Active;
    rainbowMat.uniforms.uOpacity.value = weather.rainbowOpacity;

    for (const dm of dropMeshes) {
      const s = dm.src;
      const localT = (t + s.offset) % s.period;
      const cycleNum = Math.floor((t + s.offset) / s.period);
      const fallDur = 0.55;
      if (localT < 0.45) {
        dm.mesh.visible = true;
        dm.mesh.position.set(s.x, s.y, s.z);
        dm.mesh.scale.setScalar(0.35 + (localT / 0.45) * 0.55);
      } else if (localT < 0.45 + fallDur) {
        const ft = (localT - 0.45) / fallDur;
        const dropY = lerp(s.y, s.groundY, ft * ft);
        dm.mesh.visible = true;
        dm.mesh.position.set(s.x, dropY, s.z);
        dm.mesh.scale.set(0.7, 1.45, 0.7);
      } else {
        dm.mesh.visible = false;
        if (dm.lastCycle !== cycleNum) {
          dm.lastCycle = cycleNum;
          if (s.isWater) {
            baseWaterSystem.spawnWaterRipple(s.x, s.z, 0.85, t);
          } else if (s.isPuddle && baseWaterSystem.spawnPuddleRipple) {
            baseWaterSystem.spawnPuddleRipple(s.x, s.z, 0.85, t);
          }
        }
      }
    }
  }

  return {
    root,
    catRig,
    perchedSeagulls,
    nonReflectedObjects: [rainLines, rbPlane],
    update,
  };
}
