import * as THREE from 'three';
import { PALETTE, getWindAt } from './palette.js';
import { mulberry32, clamp, lerp } from './prng.js';
import {
  createAnimeMaterial,
  addInkEdges,
  createGlassMaterial,
  createSunbeamMaterial,
  createCausticsMaterial,
  SHARED_ANIME_UNIFORMS,
} from './materials.js';

export function buildBuildingsAndBackground(scene, textures) {
  const root = new THREE.Group();
  scene.add(root);
  const rng = mulberry32(2026);

  // Shared architectural materials
  const wallCreamMat = createAnimeMaterial({ color: 0xecf1ef, wetness: 0.15 });
  const wallMintMat = createAnimeMaterial({ color: 0xddeceb, wetness: 0.15 });
  const wallConcreteMat = createAnimeMaterial({ color: 0xd3dddf, wetness: 0.25 });
  const roofSlateMat = createAnimeMaterial({ color: 0x5b727e, wetness: 0.55 });
  const roofKawaraMat = createAnimeMaterial({ color: 0xffffff, map: textures.kawaraTiles, wetness: 0.5 });
  const shutterMat = createAnimeMaterial({ color: 0x9eb2b9, wetness: 0.25 });
  const steelFrameMat = createAnimeMaterial({ color: 0x455861, wetness: 0.2 });
  const woodWarmMat = createAnimeMaterial({ color: PALETTE.woodWarm, wetness: 0.1 });
  const woodDarkMat = createAnimeMaterial({ color: 0x735338, wetness: 0.1 });
  const glassMat = createGlassMaterial({ tint: 0xd9f4f7, opacity: 0.17, glareStrength: 0.34 });

  // ============================================================================
  // 1. FISHERY COOPERATIVE WAREHOUSE (7.1 渔协仓库)
  // Footprint: x in [-18.2, -9.2], z in [6.8, 16.8], floor y = 1.67
  // ============================================================================
  const warehouse = new THREE.Group();
  warehouse.position.set(-13.7, 1.66, 11.8);
  root.add(warehouse);

  // Interior wet concrete floor
  const whFloor = new THREE.Mesh(
    new THREE.BoxGeometry(8.9, 0.08, 9.9),
    createAnimeMaterial({ color: 0xc0cbcf, wetness: 0.68, roughPatch: 0.62 })
  );
  whFloor.position.y = 0.02;
  whFloor.receiveShadow = true;
  warehouse.add(whFloor);

  // Back wall (-X, local x = -4.4)
  const whBackWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.6, 10.0), wallConcreteMat);
  whBackWall.position.set(-4.39, 2.3, 0);
  whBackWall.castShadow = true;
  whBackWall.receiveShadow = true;
  addInkEdges(whBackWall);
  warehouse.add(whBackWall);

  // Interior steel structural columns along back wall (cleanly flanking auction blackboard & boot rack!)
  for (const cz of [-4.72, -2.02, 1.12, 4.72]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.16, 0.16), steelFrameMat);
    col.position.set(-4.27, 2.10, cz);
    warehouse.add(col);
  }

  // North wall (-Z, local z = -4.9) with high clerestory windows
  const whNorthLow = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.2, 0.22), wallConcreteMat);
  whNorthLow.position.set(0, 1.6, -4.89);
  whNorthLow.castShadow = true;
  whNorthLow.receiveShadow = true;
  addInkEdges(whNorthLow);
  warehouse.add(whNorthLow);

  const whNorthTop = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.55, 0.22), wallConcreteMat);
  whNorthTop.position.set(0, 4.32, -4.89);
  warehouse.add(whNorthTop);

  // South wall (+Z, local z = +4.9) with high clerestory window + side window
  const whSouthLeft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.3, 0.22), wallConcreteMat);
  whSouthLeft.position.set(-2.9, 1.65, 4.89);
  addInkEdges(whSouthLeft);
  warehouse.add(whSouthLeft);

  const whSouthRight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.3, 0.22), wallConcreteMat);
  whSouthRight.position.set(3.2, 1.65, 4.89);
  addInkEdges(whSouthRight);
  warehouse.add(whSouthRight);

  const whSouthSill = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 0.22), wallConcreteMat);
  whSouthSill.position.set(0.3, 0.55, 4.89);
  addInkEdges(whSouthSill);
  warehouse.add(whSouthSill);

  const whSouthGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.1), glassMat);
  whSouthGlass.position.set(0.3, 2.15, 4.89);
  warehouse.add(whSouthGlass);
  const whSouthMullion = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.15, 0.08), steelFrameMat);
  whSouthMullion.position.set(0.3, 2.15, 4.89);
  warehouse.add(whSouthMullion);

  const whSouthTop = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.55, 0.22), wallConcreteMat);
  whSouthTop.position.set(0, 4.32, 4.89);
  warehouse.add(whSouthTop);

  // Clerestory window glass strips (y = 3.2..4.05)
  for (const sz of [-4.89, 4.89]) {
    const cg = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 0.85), glassMat);
    cg.position.set(0, 3.62, sz);
    warehouse.add(cg);
    for (let mx = -3; mx <= 3; mx += 2) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.08), steelFrameMat);
      mullion.position.set(mx, 3.62, sz);
      warehouse.add(mullion);
    }
  }

  // Front wall (+X, local x = +4.4) with WIDE doorway (z in [-2.8, +2.8], height 3.85m)
  for (const [pz, pw] of [[-3.9, 2.2], [3.9, 2.2]]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.6, pw), wallConcreteMat);
    pier.position.set(4.38, 2.3, pz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    addInkEdges(pier);
    warehouse.add(pier);
  }
  const whFrontLintel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.78, 5.6), wallConcreteMat);
  whFrontLintel.position.set(4.38, 4.21, 0);
  addInkEdges(whFrontLintel);
  warehouse.add(whFrontLintel);

  // Fishery Co-op Signboard above doorway ("汐見漁業協同組合 荷捌所")
  const coopSignMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.72, 3.6),
    createAnimeMaterial({ color: 0xffffff, map: textures.coopSign })
  );
  coopSignMesh.position.set(4.53, 4.24, 0);
  addInkEdges(coopSignMesh);
  warehouse.add(coopSignMesh);

  // HALF-RAISED CORRUGATED ROLLER SHUTTER DOOR (7.1 仓库卷帘门半拉起，露出内部空间)
  {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 5.75), shutterMat);
    hood.position.set(4.46, 3.82, 0);
    addInkEdges(hood);
    warehouse.add(hood);

    // Side steel guide tracks along doorway edges
    for (const tz of [-2.78, 2.78]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.80, 0.08), steelFrameMat);
      track.position.set(4.42, 1.90, tz);
      warehouse.add(track);
    }

    const shutterH = 1.40;
    const slatCount = 12;
    const slatH = shutterH / slatCount;
    for (let s = 0; s < slatCount; s++) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.06 + (s % 2) * 0.02, slatH - 0.01, 5.54),
        shutterMat
      );
      slat.position.set(4.42, 3.65 - s * slatH, 0);
      slat.castShadow = true;
      warehouse.add(slat);
    }
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 5.56), steelFrameMat);
    botBar.position.set(4.42, 3.65 - shutterH, 0);
    // Manual pull-cord handle hanging from center-right of shutter bottom bar
    const pullCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), steelFrameMat);
    pullCord.position.set(4.45, 3.65 - shutterH - 0.22, 1.85);
    const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 6, 10), steelFrameMat);
    pullRing.rotation.y = Math.PI / 2;
    pullRing.position.set(4.45, 3.65 - shutterH - 0.46, 1.85);
    warehouse.add(botBar, pullCord, pullRing);
  }

  // Gabled Steel Roof + Ceiling Soffit + Industrial Lamps + Animated Voronoi Water Caustics!
  {
    const roofPitch = 0.30;
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 10.6), roofSlateMat);
      slope.position.set(side * 2.35, 5.22, 0);
      slope.rotation.z = -side * roofPitch;
      slope.castShadow = true;
      slope.receiveShadow = true;
      addInkEdges(slope);
      warehouse.add(slope);
    }
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-4.5, 4.6);
    gableShape.lineTo(4.5, 4.6);
    gableShape.lineTo(0, 5.95);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false });
    for (const gz of [-4.98, 4.80]) {
      const gm = new THREE.Mesh(gableGeo, wallConcreteMat);
      gm.position.z = gz;
      warehouse.add(gm);
    }

    const ceilingSoffit = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 9.6),
      createAnimeMaterial({ color: 0xaabfc5, side: THREE.DoubleSide })
    );
    ceilingSoffit.rotation.x = Math.PI / 2;
    ceilingSoffit.position.set(0, 4.18, 0);
    warehouse.add(ceilingSoffit);

    for (let rz = -3.6; rz <= 3.6; rz += 2.4) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.14, 0.12), steelFrameMat);
      rafter.position.set(0, 4.10, rz);
      warehouse.add(rafter);
    }

    // Two industrial enamel pendant lamps hanging from rafters
    const lampShadeMat = createAnimeMaterial({ color: 0x4b7076 });
    const bulbGlowMat = createAnimeMaterial({ color: 0xfff8df, emissive: 0xffe49c, emissiveIntensity: 0.45 });
    for (const lz of [-1.8, 1.8]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 5), steelFrameMat);
      cord.position.set(0.4, 3.85, lz);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 14), lampShadeMat);
      shade.position.set(0.4, 3.55, lz);
      addInkEdges(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bulbGlowMat);
      bulb.position.set(0.4, 3.45, lz);
      warehouse.add(cord, shade, bulb);
    }

    // Authentic Voronoi Cellular Water Caustics swaying across the warehouse ceiling! (7.1 天花板上有来自水面的粼粼反光，缓慢摇曳)
    const ceilingCaustic = new THREE.Mesh(
      new THREE.PlaneGeometry(8.1, 9.1),
      createCausticsMaterial(0.46)
    );
    ceilingCaustic.rotation.x = Math.PI / 2;
    ceilingCaustic.position.set(0.1, 4.15, 0);
    warehouse.add(ceilingCaustic);

    const upperWallCaustic = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 1.05),
      createCausticsMaterial(0.28)
    );
    upperWallCaustic.rotation.y = Math.PI / 2;
    upperWallCaustic.position.set(-4.25, 3.68, 0);
    warehouse.add(upperWallCaustic);
  }

  // Soft interior bounce light so warehouse interior is bright & readable
  const whLight = new THREE.PointLight(0xfff6dd, 1.5, 13.0, 1.2);
  whLight.position.set(0.8, 3.35, 0.0);
  warehouse.add(whLight);

  // --- Warehouse Interior Props (7.1: 成垛鱼箱、冰柜、磅秤、墙上雨靴、拍卖价格黑板、地面反光水渍与散落冰块、高窗淡金色光柱) ---
  {
    const foamWhiteMat = createAnimeMaterial({ color: 0xf4f9fa, wetness: 0.35 });
    const foamStripeMat = createAnimeMaterial({ color: 0x3f8fb0, wetness: 0.35 });
    const crateBlueMat = createAnimeMaterial({ color: 0x2e7ca6, wetness: 0.4 });
    const crateTealMat = createAnimeMaterial({ color: 0x3b9690, wetness: 0.4 });

    function makeFishBoxStack(lx, lz, count, isBlue = false, rotY = 0) {
      const g = new THREE.Group();
      g.position.set(lx, 0.06, lz);
      g.rotation.y = rotY;
      for (let i = 0; i < count; i++) {
        const bx = new THREE.Mesh(
          new THREE.BoxGeometry(0.92, 0.34, 0.58),
          isBlue ? (i % 2 === 0 ? crateBlueMat : crateTealMat) : foamWhiteMat
        );
        bx.position.set((rng() - 0.5) * 0.05, 0.17 + i * 0.345, (rng() - 0.5) * 0.05);
        bx.rotation.y = (rng() - 0.5) * 0.08;
        bx.castShadow = true;
        bx.receiveShadow = true;
        addInkEdges(bx, 30, 0.36);
        g.add(bx);
        if (!isBlue) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.06, 0.59), foamStripeMat);
          band.position.copy(bx.position);
          band.rotation.y = bx.rotation.y;
          g.add(band);
        }
      }
      warehouse.add(g);
    }

    // Carefully composed stacks of fish boxes leaving blackboard, freezers, scale & hanging rain boots 100% unobstructed!
    makeFishBoxStack(-1.4, -1.35, 4, false, 0.10);
    makeFishBoxStack(-2.35, -1.05, 5, true, 0.06);
    makeFishBoxStack(-0.2, 2.35, 4, false, 0.22);
    makeFishBoxStack(-1.3, 2.55, 5, true, -0.14);
    makeFishBoxStack(1.85, 2.45, 3, false, 0.28);
    makeFishBoxStack(1.65, -3.55, 3, true, -0.22);

    // 2 Commercial Chest Freezers (冰柜) + leaning aluminum ice shovel
    const freezerBodyMat = createAnimeMaterial({ color: 0xe6eff0, wetness: 0.15 });
    const freezerLidMat = createAnimeMaterial({ color: 0xf7fbfb, wetness: 0.2 });
    for (const [fx, fz] of [[-2.9, 0.85], [-2.9, 2.85]]) {
      const fg = new THREE.Group();
      fg.position.set(fx, 0.06, fz);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.96, 1.72), freezerBodyMat);
      body.position.y = 0.48;
      addInkEdges(body);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.10, 1.76), freezerLidMat);
      lid.position.y = 1.01;
      addInkEdges(lid);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.42), steelFrameMat);
      handle.position.set(0.61, 0.96, 0);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.06, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x52f2c2 })
      );
      led.position.set(0.58, 0.22, 0.62);
      fg.add(body, lid, handle, led);
      warehouse.add(fg);
    }
    // Ice scoop shovel leaning against freezer
    {
      const sh = new THREE.Group();
      sh.position.set(-2.22, 0.06, 1.78);
      sh.rotation.z = 0.18;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 6), woodWarmMat);
      stick.position.y = 0.62;
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.28, 0.24),
        createAnimeMaterial({ color: 0xcddae0, wetness: 0.5 })
      );
      blade.position.y = 0.14;
      addInkEdges(blade);
      sh.add(stick, blade);
      warehouse.add(sh);
    }

    // Platform Dial Weighing Scale (磅秤) + Open Ice-Packed Fish Tray on top!
    {
      const sg = new THREE.Group();
      sg.position.set(1.05, 0.06, 0.35);
      sg.rotation.y = 0.32;
      const scaleGreen = createAnimeMaterial({ color: 0x4a7b71, wetness: 0.22 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.88), scaleGreen);
      base.position.y = 0.08;
      addInkEdges(base);
      const tray = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.05, 0.76),
        createAnimeMaterial({ color: 0xd8e4e6, wetness: 0.5 })
      );
      tray.position.set(0.04, 0.19, 0);

      // Shallow blue fish tray filled with crushed ice on the scale platform
      const weighCrate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.42), crateBlueMat);
      weighCrate.position.set(0.06, 0.28, 0);
      addInkEdges(weighCrate);
      const weighIce = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.05, 0.36),
        createAnimeMaterial({ color: 0xe6fafd, wetness: 0.85 })
      );
      weighIce.position.set(0.06, 0.34, 0);

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.18, 8), scaleGreen);
      pillar.position.set(-0.30, 0.72, 0);
      const dialHead = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.12, 18), scaleGreen);
      dialHead.rotation.z = Math.PI / 2;
      dialHead.position.set(-0.28, 1.38, 0);
      addInkEdges(dialHead);
      const dialFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.26, 18),
        createAnimeMaterial({ color: 0xffffff, map: textures.clockDial })
      );
      dialFace.rotation.y = Math.PI / 2;
      dialFace.position.set(-0.21, 1.38, 0);
      const needle = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.20, 0.02),
        new THREE.MeshBasicMaterial({ color: 0xd9483b })
      );
      needle.position.set(-0.20, 1.43, 0.04);
      needle.rotation.x = 0.65;
      sg.add(base, tray, weighCrate, weighIce, pillar, dialHead, dialFace, needle);
      warehouse.add(sg);
    }

    // Auction Price Blackboard on the back wall + Chalk ledge with chalk sticks & eraser! (7.1 黑板上写着拍卖价格)
    {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.78, 2.80), woodDarkMat);
      frame.position.set(-4.22, 2.38, -0.45);
      addInkEdges(frame);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(2.62, 1.60),
        createAnimeMaterial({ color: 0xffffff, map: textures.auctionBlackboard })
      );
      board.rotation.y = Math.PI / 2;
      board.position.set(-4.16, 2.38, -0.45);

      const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.82), woodDarkMat);
      ledge.position.set(-4.14, 1.48, -0.45);
      const eraser = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.05, 0.14),
        createAnimeMaterial({ color: 0xd98a4e })
      );
      eraser.position.set(-4.11, 1.53, 0.45);
      warehouse.add(frame, board, ledge, eraser);
    }

    // Tall Japanese Fishermen's Rubber Rain Boots hanging on wall pegs — 100% unobstructed view! (7.1 墙上挂着雨靴)
    {
      const rackBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 2.15), woodWarmMat);
      rackBar.position.set(-4.20, 1.92, -3.15);
      addInkEdges(rackBar);
      warehouse.add(rackBar);

      const bootSpecs = [
        { col: 0xf2c238, sole: 0x3b352c }, // Bright yellow boots
        { col: 0x2c5a73, sole: 0x1e2b33 }, // Deep navy-blue boots
        { col: 0x398c80, sole: 0x223836 }, // Sea-teal boots
      ];
      bootSpecs.forEach((spec, bIdx) => {
        const bMat = createAnimeMaterial({ color: spec.col, wetness: 0.48 });
        const soleMat = createAnimeMaterial({ color: spec.sole, wetness: 0.35 });
        for (const pairOff of [-0.15, 0.15]) {
          const bz = -3.82 + bIdx * 0.66 + pairOff;
          // Peg protruding from rack
          const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), woodDarkMat);
          peg.rotation.z = -Math.PI / 2 + 0.25;
          peg.position.set(-4.10, 1.94, bz);
          warehouse.add(peg);

          const boot = new THREE.Group();
          boot.position.set(-4.05, 1.92, bz);
          boot.rotation.x = pairOff < 0 ? 0.05 : -0.04;
          const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, 0.48, 10), bMat);
          shaft.position.y = -0.25;
          addInkEdges(shaft, 35, 0.32);
          const cuff = new THREE.Mesh(
            new THREE.CylinderGeometry(0.101, 0.101, 0.05, 10),
            createAnimeMaterial({ color: 0xebf2f2 })
          );
          cuff.position.y = -0.47;
          const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.16), bMat);
          foot.position.set(0.07, 0.02, 0);
          addInkEdges(foot, 32, 0.32);
          const sole = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.035, 0.17), soleMat);
          sole.position.set(0.07, 0.09, 0);
          boot.add(shaft, cuff, foot, sole);
          warehouse.add(boot);
        }
      });
    }

    // Reflective Water Stains & Scattered Ice Cubes on Warehouse Floor (7.1 地面有反光水渍与散落冰块)
    {
      const stainMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: SHARED_ANIME_UNIFORMS.uTime,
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
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vec2 c = vUv * 2.0 - 1.0;
            float ang = atan(c.y, c.x);
            float org = 0.80 + 0.11 * sin(ang * 3.0 + vWorldPos.z) + 0.07 * cos(ang * 5.0 + vWorldPos.x);
            float d = length(c) / org;
            if (d > 1.0) discard;
            // Bright sky/window reflection sheen inside warehouse puddle stain + wet dark rim
            float sheen = smoothstep(0.35, 0.85, 1.0 - d);
            vec3 col = mix(vec3(0.46, 0.62, 0.67), vec3(0.84, 0.96, 0.98), sheen * 0.78);
            float alpha = (1.0 - smoothstep(0.82, 1.0, d)) * 0.64;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      for (const [sx, sz, r1, r2] of [
        [0.55, -0.85, 1.45, 1.05],
        [1.45, 0.85, 1.35, 0.95],
        [-0.35, 1.45, 1.25, 0.90],
      ]) {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), stainMat);
        st.rotation.x = -Math.PI / 2;
        st.scale.set(r1, r2, 1);
        st.position.set(sx, 0.068, sz);
        warehouse.add(st);
      }

      const iceGeo = new THREE.BoxGeometry(0.115, 0.088, 0.115);
      const iceMat = createAnimeMaterial({
        color: 0xe6fbff,
        transparent: true,
        opacity: 0.82,
        wetness: 0.95,
      });
      const iceInst = new THREE.InstancedMesh(iceGeo, iceMat, 52);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 52; i++) {
        const cluster = i % 3;
        const cx = cluster === 0 ? 0.25 : cluster === 1 ? 1.25 : -0.45;
        const cz = cluster === 0 ? -0.95 : cluster === 1 ? 0.65 : 1.65;
        dummy.position.set(cx + (rng() - 0.5) * 1.35, 0.092, cz + (rng() - 0.5) * 1.25);
        dummy.rotation.set(rng() * 0.45, rng() * Math.PI, rng() * 0.45);
        const s = 0.68 + rng() * 0.88;
        dummy.scale.set(s, s * 0.82, s);
        dummy.updateMatrix();
        iceInst.setMatrixAt(i, dummy.matrix);
      }
      warehouse.add(iceInst);
    }

    // Seamless Pale-Golden Volumetric Sunbeams slanting in from high clerestory windows! (7.1 & 8.2)
    const beamMat = createSunbeamMaterial(0.25);
    for (const bz of [-2.35, 0.15, 2.55]) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 5.5), beamMat);
      beam.position.set(1.05, 2.25, bz);
      beam.rotation.z = 0.52;
      beam.rotation.y = 0.28;
      warehouse.add(beam);
      const beam2 = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 5.5), beamMat);
      beam2.position.copy(beam.position);
      beam2.rotation.z = 0.52;
      beam2.rotation.y = -0.95;
      warehouse.add(beam2);
    }

    // Soft Exterior Sunbeams slanting down from cloud gaps onto warehouse high windows & harbor boats! (8.2)
    const extBeamMat = createSunbeamMaterial(0.11);
    const extBeamSpots = [
      [-9.8, 7.2, 11.5, 3.4, 11.0],
      [-2.2, 5.4, -1.6, 3.0, 10.0],
      [-1.8, 5.6, -7.2, 2.8, 10.0],
      [2.5, 5.8, 9.8, 3.2, 10.6],
    ];
    for (const [bx, by, bz, bw, bh] of extBeamSpots) {
      const eb = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), extBeamMat);
      eb.position.set(bx, by, bz);
      eb.rotation.z = 0.52;
      eb.rotation.y = 0.62;
      root.add(eb);
    }
  }

  // ============================================================================
  // 2. FERRY WAITING ROOM (7.2 候船室: 落地玻璃窗、木长椅、褪色时刻表、老式收音机、热水壶与绿萝、略微歪斜的挂钟)
  // Footprint: x in [-16.6, -9.4], z in [-6.0, +1.8], floor y = 1.68
  // ============================================================================
  const waitingRoom = new THREE.Group();
  waitingRoom.position.set(-13.0, 1.66, -2.1);
  root.add(waitingRoom);

  const wrFloor = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.12, 7.8),
    createAnimeMaterial({ color: 0xe6e7de, wetness: 0.15 })
  );
  wrFloor.position.y = 0.06;
  wrFloor.receiveShadow = true;
  addInkEdges(wrFloor);
  waitingRoom.add(wrFloor);

  // Clean interior ceiling soffit + vintage circular ceiling lamp fixture (eliminates roof specular hotspot!)
  const wrCeiling = new THREE.Mesh(
    new THREE.PlaneGeometry(7.0, 7.6),
    createAnimeMaterial({ color: 0xeaf0ef })
  );
  wrCeiling.rotation.x = Math.PI / 2;
  wrCeiling.position.set(0, 3.28, 0);
  waitingRoom.add(wrCeiling);

  const ceilingLampRim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.08, 20), steelFrameMat);
  ceilingLampRim.position.set(0.1, 3.24, 0);
  const ceilingLampDiffuser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.40, 0.40, 0.09, 20),
    createAnimeMaterial({ color: 0xfffbe8, emissive: 0xffe9aa, emissiveIntensity: 0.45 })
  );
  ceilingLampDiffuser.position.set(0.1, 3.22, 0);
  waitingRoom.add(ceilingLampRim, ceilingLampDiffuser);

  // Solid Back Wall (-X, local x = -3.5) & North Wall (-Z, local z = -3.8) + wood dado rail
  const wrBack = new THREE.Mesh(new THREE.BoxGeometry(0.20, 3.2, 7.8), wallCreamMat);
  wrBack.position.set(-3.5, 1.72, 0);
  wrBack.castShadow = true;
  wrBack.receiveShadow = true;
  addInkEdges(wrBack);
  waitingRoom.add(wrBack);

  const wrDado = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 7.6), woodWarmMat);
  wrDado.position.set(-3.39, 1.05, 0);
  waitingRoom.add(wrDado);

  const wrNorth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 0.20), wallMintMat);
  wrNorth.position.set(0, 1.72, -3.8);
  wrNorth.castShadow = true;
  wrNorth.receiveShadow = true;
  addInkEdges(wrNorth);
  waitingRoom.add(wrNorth);

  // Island Route Map Poster on North Wall
  const routePoster = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 1.14),
    createAnimeMaterial({ color: 0xffffff, map: textures.islandRoutePoster })
  );
  routePoster.position.set(-0.5, 1.98, -3.68);
  waitingRoom.add(routePoster);

  // FLOOR-TO-CEILING GLASS WINDOWS (+X front wall at x = +3.5, and +Z south wall at z = +3.8!)
  // Slim architectural mullions placed at +/-1.55 so center window bay [-1.55 .. +1.55] gives a wide-open view!
  for (const [px, pz] of [[3.5, -3.8], [3.5, 3.8], [-3.5, 3.8], [3.5, -1.55], [3.5, 1.55], [0.0, 3.8]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 0.12), steelFrameMat);
    post.position.set(px, 1.72, pz);
    waitingRoom.add(post);
  }
  const frontTopRail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.20, 7.8), steelFrameMat);
  frontTopRail.position.set(3.5, 3.22, 0);
  const frontBottomTrack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 7.8), steelFrameMat);
  frontBottomTrack.position.set(3.5, 0.13, 0);
  waitingRoom.add(frontTopRail, frontBottomTrack);

  const southTopRail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.20, 0.15), steelFrameMat);
  southTopRail.position.set(0, 3.22, 3.8);
  const southBottomTrack = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.04, 0.14), steelFrameMat);
  southBottomTrack.position.set(0, 0.13, 3.8);
  waitingRoom.add(southTopRail, southBottomTrack);

  const fgPane1 = new THREE.Mesh(new THREE.PlaneGeometry(2.20, 2.98), glassMat);
  fgPane1.rotation.y = Math.PI / 2;
  fgPane1.position.set(3.5, 1.63, -2.68);
  const fgPane2 = new THREE.Mesh(new THREE.PlaneGeometry(2.20, 2.98), glassMat);
  fgPane2.rotation.y = Math.PI / 2;
  fgPane2.position.set(3.5, 1.63, 2.68);
  // Open sliding glass door leaf slid back neatly on the north side
  const fgDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 2.92), glassMat);
  fgDoor.rotation.y = Math.PI / 2;
  fgDoor.position.set(3.43, 1.60, -1.85);
  const doorFrame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(0.04, 2.92, 1.48)),
    new THREE.LineBasicMaterial({ color: 0x455861 })
  );
  doorFrame.position.copy(fgDoor.position);

  const sgPane = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 2.98), glassMat);
  sgPane.position.set(0, 1.63, 3.8);
  waitingRoom.add(fgPane1, fgPane2, fgDoor, doorFrame, sgPane);

  // Overhanging roof + Ferry Signboard
  const wrRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.26, 8.8), roofSlateMat);
  wrRoof.position.set(0.15, 3.45, 0);
  wrRoof.castShadow = true;
  wrRoof.receiveShadow = true;
  addInkEdges(wrRoof);
  waitingRoom.add(wrRoof);

  const ferrySignMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.58, 3.2),
    createAnimeMaterial({ color: 0xffffff, map: textures.ferrySign })
  );
  ferrySignMesh.position.set(4.26, 3.46, 0);
  addInkEdges(ferrySignMesh);
  waitingRoom.add(ferrySignMesh);

  const wrLight = new THREE.PointLight(0xfff5db, 1.35, 10.5, 1.2);
  wrLight.position.set(0.2, 2.65, 0);
  waitingRoom.add(wrLight);

  // --- Waiting Room Interior Props (7.2) ---
  // 1) Wooden Benches (木长椅 — placed at x = -0.55 so back-wall radio, timetable, kettle & pothos are 100% unobstructed!)
  function addWoodenBench(lx, lz, rotY, len = 2.15) {
    const bg = new THREE.Group();
    bg.position.set(lx, 0.12, lz);
    bg.rotation.y = rotY;
    for (let s = 0; s < 3; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, len), woodWarmMat);
      slat.position.set(-0.17 + s * 0.17, 0.45, 0);
      addInkEdges(slat, 25, 0.36);
      bg.add(slat);
    }
    for (let b = 0; b < 2; b++) {
      const bSlat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, len), woodWarmMat);
      bSlat.position.set(-0.24 - b * 0.025, 0.66 + b * 0.20, 0);
      bSlat.rotation.z = 0.12;
      addInkEdges(bSlat, 25, 0.36);
      bg.add(bSlat);
    }
    for (const sz of [-len * 0.46, len * 0.46]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.08), woodDarkMat);
      arm.position.set(-0.02, 0.64, sz);
      addInkEdges(arm, 25, 0.36);
      bg.add(arm);
    }
    for (const sz of [-len * 0.42, 0, len * 0.42]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), woodDarkMat);
      legF.position.set(0.20, 0.22, sz);
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.90, 0.07), woodDarkMat);
      legB.position.set(-0.23, 0.45, sz);
      bg.add(legF, legB);
    }
    waitingRoom.add(bg);
  }
  addWoodenBench(-0.55, -1.95, 0, 2.15);
  addWoodenBench(-0.55, 1.85, 0, 2.15);
  addWoodenBench(1.35, -2.75, -Math.PI / 2, 1.90);

  // Wire Umbrella Stand just inside the sliding glass doorway
  {
    const us = new THREE.Group();
    us.position.set(2.95, 0.12, 1.15);
    const dripPan = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.05, 12), steelFrameMat);
    dripPan.position.y = 0.025;
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 14), steelFrameMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 0.52;
    us.add(dripPan, topRing);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.52, 5), steelFrameMat);
      rod.position.set(Math.cos(a) * 0.17, 0.26, Math.sin(a) * 0.17);
      us.add(rod);
    }
    waitingRoom.add(us);
  }

  // 2) Faded Ferry Timetable taped on the wall (7.2 墙上贴着褪色的航班时刻表)
  const timetable = new THREE.Mesh(
    new THREE.PlaneGeometry(1.38, 1.82),
    createAnimeMaterial({ color: 0xffffff, map: textures.ferryTimetable })
  );
  timetable.rotation.y = Math.PI / 2;
  timetable.position.set(-3.38, 1.94, -1.68);
  waitingRoom.add(timetable);
  // Corner masking tape strips holding the faded paper timetable
  const tapeMat = createAnimeMaterial({ color: 0xe6dcb8 });
  for (const [ty, tz, tr] of [[2.82, -2.34, 0.55], [2.82, -1.02, -0.55], [1.06, -2.34, -0.50], [1.06, -1.02, 0.50]]) {
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.045), tapeMat);
    tape.rotation.y = Math.PI / 2;
    tape.rotation.x = tr;
    tape.position.set(-3.374, ty, tz);
    waitingRoom.add(tape);
  }

  // 3) Slightly Crooked Wall Clock (7.2 墙上的挂钟略微歪斜)
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-3.36, 2.48, 0.05);
  clockGroup.rotation.order = 'YXZ';
  clockGroup.rotation.y = Math.PI / 2;
  clockGroup.rotation.z = -0.19;
  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.075, 8), woodDarkMat);
  clockRim.rotation.x = Math.PI / 2;
  clockRim.rotation.y = Math.PI / 8;
  addInkEdges(clockRim, 20, 0.42);
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.315, 20),
    createAnimeMaterial({ color: 0xffffff, map: textures.clockDial })
  );
  clockFace.position.z = 0.042;
  const hourHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.16, 0.01),
    new THREE.MeshBasicMaterial({ color: 0x26353b })
  );
  hourHand.position.set(0.05, -0.04, 0.05);
  hourHand.rotation.z = -2.35;
  const minHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.24, 0.01),
    new THREE.MeshBasicMaterial({ color: 0x26353b })
  );
  minHand.position.set(0.09, 0.01, 0.055);
  minHand.rotation.z = -1.48;
  clockGroup.add(clockRim, clockFace, hourHand, minHand);
  waitingRoom.add(clockGroup);

  const clockNail = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), steelFrameMat);
  clockNail.position.set(-3.38, 2.95, -0.01);
  const cordLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-3.38, 2.75, 0.22),
      new THREE.Vector3(-3.38, 2.95, -0.01),
      new THREE.Vector3(-3.38, 2.81, -0.18),
    ]),
    new THREE.LineBasicMaterial({ color: 0x455861 })
  );
  waitingRoom.add(clockNail, cordLine);

  // 4) Wooden Side Counter + Detailed Vintage Showa Radio (7.2 放置一台老式收音机)
  {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.06, 1.24), woodWarmMat);
    counter.position.set(-2.92, 0.65, -0.02);
    addInkEdges(counter);
    waitingRoom.add(counter);

    const radio = new THREE.Group();
    radio.position.set(-2.80, 1.35, -0.02);
    radio.rotation.y = 0.16;
    const rBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.33, 0.52),
      createAnimeMaterial({ color: 0x895335 })
    );
    addInkEdges(rBody);
    const rTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.29, 0.48),
      createAnimeMaterial({ color: 0xe6dfd0 })
    );
    rTrim.position.set(0.128, 0, 0);
    const rGrille = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.22, 0.26),
      createAnimeMaterial({ color: 0xc8bfa8 })
    );
    rGrille.position.set(0.132, -0.01, -0.09);
    const rDial = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.09, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffe89e })
    );
    rDial.position.set(0.133, 0.07, 0.13);
    const rNeedle = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.075, 0.012),
      new THREE.MeshBasicMaterial({ color: 0xd9483b })
    );
    rNeedle.position.set(0.135, 0.07, 0.11);
    for (const ky of [-0.03, -0.10]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.042, 10), steelFrameMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(0.142, ky, 0.13);
      radio.add(knob);
    }
    const carryArch = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.011, 5, 12, Math.PI), steelFrameMat);
    carryArch.rotation.y = Math.PI / 2;
    carryArch.position.set(0, 0.17, 0);
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.009, 0.62, 6),
      createAnimeMaterial({ color: 0xdce6e8 })
    );
    antenna.position.set(-0.04, 0.40, -0.16);
    antenna.rotation.x = 0.30;
    radio.add(rBody, rTrim, rGrille, rDial, rNeedle, carryArch, antenna);
    waitingRoom.add(radio);
  }

  // 5) Corner Stand with Electric Hot-Water Kettle, Teacups & Potted Pothos Plant (7.2 角落有热水壶和一盆绿萝)
  {
    const cornerTable = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.04, 1.08), woodWarmMat);
    cornerTable.position.set(-2.86, 0.64, 3.12);
    addInkEdges(cornerTable);
    waitingRoom.add(cornerTable);

    // Japanese electric hot-water thermos kettle (热水壶) + small tea tray & cups
    const kettle = new THREE.Group();
    kettle.position.set(-2.72, 1.16, 2.82);
    const kBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.16, 0.40, 14),
      createAnimeMaterial({ color: 0xf5f6f0, wetness: 0.2 })
    );
    kBody.position.y = 0.20;
    addInkEdges(kBody);
    const kLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.15, 0.055, 14),
      createAnimeMaterial({ color: 0xc9cfc9 })
    );
    kLid.position.y = 0.42;
    const kHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.105, 0.016, 6, 12, Math.PI),
      createAnimeMaterial({ color: 0xc9cfc9 })
    );
    kHandle.position.set(0, 0.43, 0);
    const kSpout = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.06), steelFrameMat);
    kSpout.position.set(0.15, 0.35, 0);
    const kGauge = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.18, 0.03),
      createAnimeMaterial({ color: 0x8cc7cf })
    );
    kGauge.position.set(0.155, 0.20, 0);
    const kLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff6f47 })
    );
    kLight.position.set(0.155, 0.12, 0.04);
    kettle.add(kBody, kLid, kHandle, kSpout, kGauge, kLight);
    waitingRoom.add(kettle);

    // Two small ceramic teacups beside the kettle
    const cupMat = createAnimeMaterial({ color: 0xe3efe8 });
    for (const cz of [2.56, 2.66]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.065, 10), cupMat);
      cup.position.set(-2.54, 1.19, cz);
      waitingRoom.add(cup);
    }

    // Lush Potted Pothos Plant with cascading heart-shaped leaves (一盆绿萝)
    const pothos = new THREE.Group();
    pothos.position.set(-2.86, 1.16, 3.36);
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.16, 0.03, 12),
      createAnimeMaterial({ color: 0xa65d40 })
    );
    saucer.position.y = 0.015;
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.135, 0.27, 12),
      createAnimeMaterial({ color: 0xc67452 })
    );
    pot.position.y = 0.15;
    addInkEdges(pot);
    pothos.add(saucer, pot);

    const leafMat1 = createAnimeMaterial({ color: 0x459e63, side: THREE.DoubleSide });
    const leafMat2 = createAnimeMaterial({ color: 0x72c67c, side: THREE.DoubleSide });
    const leafGeo = new THREE.SphereGeometry(0.09, 7, 5);
    leafGeo.scale(1.28, 0.22, 0.96);

    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const r = 0.04 + (i % 4) * 0.052;
      const lf = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMat1 : leafMat2);
      lf.position.set(Math.cos(ang) * r, 0.30 + (i % 4) * 0.042, Math.sin(ang) * r);
      lf.rotation.set((rng() - 0.5) * 0.6, ang, (rng() - 0.5) * 0.6);
      pothos.add(lf);
    }
    // 4 Trailing pothos vines cascading gracefully down the corner stand!
    for (let v = 0; v < 4; v++) {
      const vx = 0.16 + (v % 2) * 0.03;
      const vz = -0.14 + v * 0.095;
      for (let k = 0; k < 6; k++) {
        const lf = new THREE.Mesh(leafGeo, (v + k) % 2 === 0 ? leafMat1 : leafMat2);
        lf.position.set(vx + k * 0.036, 0.25 - k * 0.098, vz + Math.sin(k + v) * 0.032);
        lf.rotation.set(0.42, v * 0.45, -0.68);
        lf.scale.setScalar(0.88 - k * 0.075);
        pothos.add(lf);
      }
    }
    waitingRoom.add(pothos);
  }

  // ============================================================================
  // 3. SHORT BREAKWATER RED & WHITE LIGHTHOUSE (2.2 & 10.3 小型红白相间灯塔)
  // ============================================================================
  const lighthouse = new THREE.Group();
  lighthouse.position.set(8.45, 1.82, -14.3);
  root.add(lighthouse);

  const lhRedMat = createAnimeMaterial({ color: PALETTE.lighthouseRed, wetness: 0.35 });
  const lhWhiteMat = createAnimeMaterial({ color: PALETTE.lighthouseWhite, wetness: 0.35 });

  const lhPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.14, 0.42, 16), wallConcreteMat);
  lhPlinth.position.y = 0.21;
  lhPlinth.castShadow = true;
  lhPlinth.receiveShadow = true;
  addInkEdges(lhPlinth);
  lighthouse.add(lhPlinth);

  const bandHeights = [0.95, 0.92, 0.88, 0.85, 0.80];
  let curY = 0.42;
  bandHeights.forEach((bh, idx) => {
    const rBot = lerp(0.86, 0.60, idx / bandHeights.length);
    const rTop = lerp(0.86, 0.60, (idx + 1) / bandHeights.length);
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, bh, 18),
      idx % 2 === 0 ? lhWhiteMat : lhRedMat
    );
    seg.position.y = curY + bh * 0.5;
    seg.castShadow = true;
    seg.receiveShadow = true;
    addInkEdges(seg, 35, 0.28);
    lighthouse.add(seg);

    // Little vertical stairwell slit windows on bands 2 and 4
    if (idx === 1 || idx === 3) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.14), steelFrameMat);
      win.position.set(0, curY + bh * 0.5, (rBot + rTop) * 0.5);
      lighthouse.add(win);
    }
    curY += bh;
  });

  const lhDoor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.92, 0.52), steelFrameMat);
  lhDoor.position.set(-0.82, 0.88, 0);
  lighthouse.add(lhDoor);

  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.66, 0.18, 18), lhWhiteMat);
  gallery.position.y = curY + 0.08;
  addInkEdges(gallery);
  lighthouse.add(gallery);

  const railRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.025, 6, 20), steelFrameMat);
  railRing.rotation.x = Math.PI / 2;
  railRing.position.y = curY + 0.52;
  lighthouse.add(railRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), steelFrameMat);
    post.position.set(Math.cos(a) * 0.84, curY + 0.32, Math.sin(a) * 0.84);
    lighthouse.add(post);
  }

  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.72, 14), glassMat);
  lanternGlass.position.y = curY + 0.52;
  lighthouse.add(lanternGlass);

  const opticMat = new THREE.MeshBasicMaterial({ color: 0xdff4f5 });
  const opticCore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), opticMat);
  opticCore.position.y = curY + 0.52;
  lighthouse.add(opticCore);

  // Daytime lantern halo & rotating beam (10.3 极偶尔天色暗下来，防波堤尽头的小灯塔会在白天亮起一次)
  const lhBeamGroup = new THREE.Group();
  lhBeamGroup.position.y = curY + 0.52;
  const lhHaloUniforms = { uGlow: { value: 0.0 } };
  const lhHaloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: lhHaloUniforms,
    vertexShader: `
      varying vec3 vNormalView;
      void main() {
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uGlow;
      varying vec3 vNormalView;
      void main() {
        if (uGlow < 0.005) discard;
        float facing = max(vNormalView.z, 0.0);
        float falloff = pow(facing, 3.0);
        gl_FragColor = vec4(1.0, 0.87, 0.42, falloff * uGlow * 0.38);
      }
    `,
  });
  const lhHaloSphere = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 16), lhHaloMat);
  lhBeamGroup.add(lhHaloSphere);

  const lhWispMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: lhHaloUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uGlow;
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        if (uGlow < 0.005) discard;
        float along = smoothstep(0.0, 0.85, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
        float softSilhouette = pow(abs(vNormalView.z), 2.3);
        gl_FragColor = vec4(1.0, 0.89, 0.46, along * softSilhouette * uGlow * 0.16);
      }
    `,
  });
  for (const dir of [-1, 1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.98, 5.4, 20, 1, true), lhWispMat);
    cone.rotation.z = dir * (Math.PI / 2);
    cone.position.x = dir * 2.75;
    lhBeamGroup.add(cone);
  }
  const lhPointLight = new THREE.PointLight(0xffe28a, 0.0, 12.0, 1.5);
  lhBeamGroup.add(lhPointLight);
  lighthouse.add(lhBeamGroup);

  const cupola = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    lhRedMat
  );
  cupola.position.y = curY + 0.86;
  addInkEdges(cupola);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.035, 0.58, 6), lhRedMat);
  spire.position.y = curY + 1.55;
  lighthouse.add(cupola, spire);

  // ============================================================================
  // 4. FAR CORNER GREEN HILLSIDE & TILED-ROOF HOUSES (2.2 绿树山坡与瓦顶民家)
  // Strictly bounded within x in [-20.0, -5.2], z in [-20.0, -11.2]
  // ============================================================================
  const hillsideTrees = [];
  {
    const hillGroup = new THREE.Group();
    root.add(hillGroup);

    const grassSlopeMat = createAnimeMaterial({ color: 0x5c9d79, wetness: 0.35 });
    const stoneWallMat = createAnimeMaterial({ color: 0x8f9e9d, wetness: 0.45 });
    const earthCutMat = createAnimeMaterial({ color: 0x6c685e, shadowTintStrength: 0.42 });

    const hillTerraces = [
      { x0: -20.0, x1: -5.4, z0: -20.0, z1: -11.6, y0: 1.64, y1: 3.05, mat: stoneWallMat, top: grassSlopeMat },
      { x0: -20.0, x1: -7.2, z0: -20.0, z1: -13.2, y0: 3.04, y1: 4.55, mat: stoneWallMat, top: grassSlopeMat },
      { x0: -20.0, x1: -9.8, z0: -20.0, z1: -14.8, y0: 4.54, y1: 6.15, mat: earthCutMat, top: grassSlopeMat },
      { x0: -20.0, x1: -13.2, z0: -20.0, z1: -16.4, y0: 6.14, y1: 7.55, mat: earthCutMat, top: grassSlopeMat },
    ];
    for (const ht of hillTerraces) {
      const w = ht.x1 - ht.x0;
      const h = ht.y1 - ht.y0;
      const d = ht.z1 - ht.z0;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        [ht.mat, earthCutMat, ht.top, earthCutMat, ht.mat, earthCutMat]
      );
      m.position.set((ht.x0 + ht.x1) * 0.5, (ht.y0 + ht.y1) * 0.5, (ht.z0 + ht.z1) * 0.5);
      m.castShadow = true;
      m.receiveShadow = true;
      addInkEdges(m, 30, 0.30);
      hillGroup.add(m);
    }

    // Winding coastal stone steps & safety rail climbing the hillside
    for (let s = 0; s < 9; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.20, 0.48), wallConcreteMat);
      step.position.set(-8.6 - s * 0.25, 1.75 + s * 0.32, -11.4 - s * 0.38);
      hillGroup.add(step);
    }

    // 3 Traditional Kawara-Tiled Coastal Houses (几户瓦顶民家)
    function addCoastalHouse(hx, hy, hz, w, h, d, rotY, wallMat) {
      const hg = new THREE.Group();
      hg.position.set(hx, hy, hz);
      hg.rotation.y = rotY;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      addInkEdges(body);
      hg.add(body);

      const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.38, d + 0.04), woodDarkMat);
      skirt.position.y = h * 0.19;
      hg.add(skirt);

      for (const side of [-1, 1]) {
        const rw = w * 0.63;
        const slope = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.12, d + 0.58), roofKawaraMat);
        slope.position.set(side * (w * 0.27), h + 0.34, 0);
        slope.rotation.z = -side * 0.44;
        slope.castShadow = true;
        addInkEdges(slope);
        hg.add(slope);
      }
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, d + 0.60), wallCreamMat);
      ridge.position.y = h + 0.62;
      hg.add(ridge);

      // Warm shoji windows + wooden window frames
      const winMat = createAnimeMaterial({
        color: 0xffeec4,
        emissive: 0xffda84,
        emissiveIntensity: 0.34,
      });
      for (const wz of [-d * 0.24, d * 0.24]) {
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.72), woodDarkMat);
        winFrame.position.set(w * 0.505, h * 0.62, wz);
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.64), winMat);
        win.position.set(w * 0.51, h * 0.62, wz);
        hg.add(winFrame, win);
      }
      hillGroup.add(hg);
    }

    addCoastalHouse(-11.4, 3.05, -12.3, 2.7, 2.0, 2.4, 0.12, wallCreamMat);
    addCoastalHouse(-14.6, 4.55, -14.1, 3.0, 2.15, 2.6, -0.08, wallMintMat);
    addCoastalHouse(-16.8, 6.15, -17.8, 2.8, 2.1, 2.5, 0.22, wallCreamMat);

    // Layered Anime Tree Crowns (长满绿树的山坡, rustling sequentially along sea-gust path!)
    const folMats = [
      createAnimeMaterial({ color: PALETTE.foliageDark, shadowTintStrength: 0.38 }),
      createAnimeMaterial({ color: PALETTE.foliageMid, shadowTintStrength: 0.35 }),
      createAnimeMaterial({ color: PALETTE.foliageLight, shadowTintStrength: 0.32 }),
    ];
    const puffGeo = new THREE.IcosahedronGeometry(0.85, 1);

    const treeCoords = [
      [-6.5, 3.05, -12.5, 1.0], [-7.8, 3.05, -15.2, 1.15], [-6.4, 3.05, -17.8, 1.1],
      [-8.8, 3.05, -18.6, 1.2], [-9.2, 4.55, -13.9, 1.05], [-10.8, 4.55, -16.2, 1.25],
      [-8.4, 4.55, -16.8, 1.1], [-12.2, 4.55, -18.5, 1.3], [-18.4, 3.05, -12.4, 1.15],
      [-16.4, 3.05, -12.2, 1.0], [-18.8, 4.55, -14.2, 1.25], [-11.5, 6.15, -15.6, 1.15],
      [-13.5, 6.15, -16.0, 1.2], [-18.6, 6.15, -15.6, 1.3], [-14.2, 7.55, -17.2, 1.25],
      [-16.0, 7.55, -19.1, 1.35], [-18.7, 7.55, -18.8, 1.4], [-18.9, 7.55, -17.0, 1.25],
      [-14.8, 6.15, -19.0, 1.2], [-10.4, 4.55, -19.0, 1.15], [-7.2, 3.05, -19.1, 1.05],
      [-17.2, 4.55, -13.6, 1.05], [-12.8, 3.05, -12.0, 0.92], [-19.0, 3.05, -13.2, 1.1],
    ];

    for (const [tx, ty, tz, sc] of treeCoords) {
      const cx = Math.max(tx, -19.05);
      const cz = Math.max(tz, -19.05);
      const tg = new THREE.Group();
      tg.position.set(cx, ty, cz);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11 * sc, 0.17 * sc, 1.1 * sc, 6),
        woodDarkMat
      );
      trunk.position.y = 0.5 * sc;
      tg.add(trunk);

      const crown = new THREE.Group();
      crown.position.y = 1.05 * sc;
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, folMats[(p + Math.floor(rng() * 3)) % 3]);
        puff.position.set(
          (p === 0 ? 0 : (p === 1 ? -0.35 : 0.35)) * sc,
          (p * 0.28) * sc,
          ((rng() - 0.5) * 0.35) * sc
        );
        puff.scale.set(
          (0.95 - p * 0.14) * sc,
          (0.75 - p * 0.08) * sc,
          (0.95 - p * 0.14) * sc
        );
        puff.castShadow = true;
        puff.receiveShadow = true;
        crown.add(puff);
      }
      tg.add(crown);
      hillGroup.add(tg);
      hillsideTrees.push({ crown, wx: cx, wz: cz, phase: rng() * 10 });
    }
  }

  // ============================================================================
  // 5. DISTANT LONGER BREAKWATER & SEA MIST RIBBONS (2.2 & 10.1)
  // ============================================================================
  const mistRibbons = [];
  {
    const distWallMat = createAnimeMaterial({
      color: 0xa8c6cd,
      shadowTintStrength: 0.24,
      wetness: 0.2,
    });
    const distBase = new THREE.Mesh(new THREE.BoxGeometry(22.6, 0.72, 0.62), distWallMat);
    distBase.position.set(7.5, 0.32, -18.55);
    addInkEdges(distBase, 30, 0.18);
    root.add(distBase);

    const distParapet = new THREE.Mesh(new THREE.BoxGeometry(22.2, 0.30, 0.22), distWallMat);
    distParapet.position.set(7.4, 0.80, -18.72);
    root.add(distParapet);

    const distBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 1.35, 10),
      createAnimeMaterial({ color: 0xdff0ee })
    );
    distBeacon.position.set(18.45, 1.32, -18.55);
    const distTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.20, 0.24, 10),
      createAnimeMaterial({ color: 0x4ca38d })
    );
    distTop.position.set(18.45, 2.05, -18.55);
    root.add(distBeacon, distTop);

    // Cel-shaded drifting sea mist ribbons over the far horizon water (10.1 远处海面有极淡的雾气缓慢流动)
    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: SHARED_ANIME_UNIFORMS.uTime,
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float ex = smoothstep(0.0, 0.28, vUv.x) * (1.0 - smoothstep(0.72, 1.0, vUv.x));
          float ey = smoothstep(0.0, 0.38, vUv.y) * (1.0 - smoothstep(0.52, 1.0, vUv.y));
          float wisp = 0.78 + 0.22 * sin(vUv.x * 8.5 - uTime * 0.32);
          float band = smoothstep(0.16, 0.44, ex * ey * wisp);
          gl_FragColor = vec4(0.90, 0.97, 0.98, band * 0.22);
        }
      `,
    });

    for (let m = 0; m < 5; m++) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 1.55), mistMat);
      const baseX = -1.0 + m * 4.5;
      const baseZ = -19.2 + (m % 2) * 1.15;
      plane.position.set(baseX, 0.72 + (m % 3) * 0.28, baseZ);
      root.add(plane);
      mistRibbons.push({ mesh: plane, baseX, phase: m * 1.7 });
    }
  }

  function update(t, weather) {
    // 1. Hillside tree crowns rustle sequentially along sea-gust path! (10.2)
    for (const tr of hillsideTrees) {
      const wind = getWindAt(tr.wx, tr.wz, t, weather);
      const sway = wind.strength * 0.16;
      const rustle = Math.sin(t * (3.2 + wind.gustOnly * 4.5) + tr.phase) * (0.025 + wind.gustOnly * 0.085);
      tr.crown.rotation.z = sway * 0.75 + rustle;
      tr.crown.rotation.x = sway * 0.55 + rustle * 0.6;
    }

    // 2. Rare daytime lighthouse glow during thicker cloud darkening (10.3)
    const glow = weather.lighthouseDayGlow;
    if (glow > 0.005) {
      opticMat.color.setHex(0xfff2a6);
      lhHaloUniforms.uGlow.value = glow;
      lhPointLight.intensity = glow * 2.4;
      lhBeamGroup.rotation.y = t * 1.45;
    } else {
      opticMat.color.setHex(0xdff4f5);
      lhHaloUniforms.uGlow.value = 0.0;
      lhPointLight.intensity = 0.0;
    }

    // 3. Distant sea mist ribbons drift slowly while staying inside diorama boundaries
    for (const mr of mistRibbons) {
      mr.mesh.position.x = clamp(mr.baseX + Math.sin(t * 0.14 + mr.phase) * 2.4, -3.5, 14.0);
    }
  }

  return {
    root,
    lighthouse,
    update,
  };
}
