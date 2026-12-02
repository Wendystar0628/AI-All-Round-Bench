(function () {
  'use strict';

  function buildBase() {
    const M = D.mats;
    const W = D.world;

    D.box(30, .48, 30, M.moss, 0, .02, 0, W);
    D.box(30, .72, 30, M.rock, 0, -3.5, 0, W, 1.006);

    const frontGap = 6.7;
    const segW = (30 - frontGap) / 2;
    [-1, 1].forEach(s => {
      const x = s * (frontGap / 2 + segW / 2);
      D.box(segW, 2.55, .72, M.soil, x, -1.72, 14.72, W);
      D.box(segW, .55, .78, M.humus, x, -.22, 14.7, W);
      D.box(segW, .32, .82, M.rockDark, x, -2.96, 14.68, W);
    });
    D.box(30, 2.55, .72, M.soil, 0, -1.72, -14.72, W);
    D.box(30, .55, .78, M.humus, 0, -.22, -14.7, W);
    [-1, 1].forEach(s => {
      D.box(.72, 2.55, 29.4, M.soil, s * 14.72, -1.72, 0, W);
      D.box(.78, .55, 29.4, M.humus, s * 14.7, -.22, 0, W);
    });

    for (let i = 0; i < 46; i++) {
      const x = -14.4 + Math.random() * 28.8;
      if (Math.abs(x) < frontGap / 2 + .2) continue;
      const y = -3.0 + Math.random() * 2.45;
      const r = .18 + Math.random() * .42;
      const st = D.stone(x, y, 15.1, r * 1.5, r, .16, i % 3 ? M.rock : M.rockDark, W);
      st.rotation.x = Math.PI / 2;
      st.castShadow = false;
    }
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 26; i++) {
        const z = -14 + Math.random() * 28;
        const y = -3.0 + Math.random() * 2.4;
        const r = .16 + Math.random() * .38;
        const st = D.stone(side * 15.1, y, z, .15, r, r * 1.4, i % 3 ? M.rock : M.rockDark, W);
        st.rotation.y = Math.PI / 2;
        st.castShadow = false;
      }
    }

    const rootMat = D.toon(0x5a4031);
    const roots = [
      [[-4.8, -.2, 15.13], [-4.1, -1.1, 15.15], [-2.6, -1.8, 15.14], [-1.7, -2.65, 15.12]],
      [[-4.5, -.4, 15.14], [-5.6, -1.4, 15.15], [-6.4, -2.2, 15.12]],
      [[-2.7, -1.75, 15.16], [-1.9, -1.1, 15.16], [-.8, -.55, 15.14]],
      [[8.8, -.1, 15.14], [8.1, -.8, 15.16], [7.0, -1.35, 15.14], [6.2, -2.4, 15.12]],
      [[8.0, -.85, 15.16], [9.2, -1.55, 15.16], [10.1, -2.2, 15.12]],
      [[-15.12, -.2, -5.4], [-15.14, -1.2, -4.2], [-15.12, -2.0, -2.8]],
      [[-15.14, -1.2, -4.2], [-15.13, -1.8, -5.8], [-15.1, -2.6, -6.5]]
    ];
    roots.forEach((p, i) => D.tube(p, i < 5 ? .075 : .055, rootMat, W, 20));

    for (let i = 0; i < 7; i++) {
      const shard = D.add(new THREE.CircleGeometry(.14 + Math.random() * .13, 5), i % 2 ? M.crustDark : M.stoneCool, W);
      shard.position.set(-12 + Math.random() * 5, -1.0 - Math.random() * 1.6, 15.13);
      shard.rotation.z = Math.random() * 6.28;
      shard.castShadow = false;
    }
    for (let i = 0; i < 4; i++) {
      const coin = D.cyl(.11, .11, .025, 12, M.brass, 10.5 + Math.random() * 2.5, -1.2 - Math.random() * 1.3, 15.14, W);
      coin.rotation.x = Math.PI / 2;
    }

    for (let i = 0; i < 32; i++) {
      const x = -14 + Math.random() * 28;
      const z = -13.8 + Math.random() * 27;
      if ((x > -5 && z < -4) || (x > -14.5 && x < -3.5 && z < -1.5)) continue;
      const mound = D.sphere(.7 + Math.random() * 1.1, i % 3 ? M.moss : M.mossLight, x, .16, z, W, 0, 1.4, .16, 1);
      mound.rotation.y = Math.random() * 6.28;
      mound.castShadow = false;
    }

    for (let i = 0; i < 55; i++) {
      const x = -14 + Math.random() * 28;
      const z = -13 + Math.random() * 26;
      if ((x > -5 && z < -4) || (x > -14.5 && x < -3.5 && z < -1.5) || (x * x + (z - 10.6) * (z - 10.6) < 38)) continue;
      const tuft = new THREE.Group();
      tuft.position.set(x, .25, z);
      W.add(tuft);
      for (let j = 0; j < 3; j++) {
        const blade = D.box(.035, .22 + Math.random() * .18, .02, j % 2 ? M.leafGreen : M.mossDark, (j - 1) * .07, .1, 0, tuft);
        blade.rotation.z = (j - 1) * .28;
        blade.castShadow = false;
      }
    }
  }

  function buildStudio() {
    const M = D.mats;
    const W = D.world;
    const g = new THREE.Group();
    g.name = '剖开的和风画室';
    W.add(g);
    D.refs.studio = g;

    const cx = -9.15, cz = -7.25;
    const pw = 10.7, pd = 9.25;
    D.box(pw, .34, pd, M.woodDark, cx, .98, cz, g, 1.012);
    for (let x = -13.9; x <= -4.4; x += 1.55) {
      D.box(.18, .1, pd, M.woodLight, x, 1.19, cz, g);
    }
    for (let z = -11.3; z <= -3.2; z += 1.45) {
      D.box(pw, .08, .16, M.wood, cx, 1.23, z, g);
    }
    [[-13.7, -11.1], [-13.7, -3.5], [-4.6, -11.1], [-4.6, -3.5], [-9.1, -7.2]].forEach(p => {
      D.cyl(.34, .42, .8, 8, M.stone, p[0], .55, p[1], g, 1.03);
    });

    const under = new THREE.Group();
    g.add(under);
    D.cyl(.32, .24, .58, 10, M.crustDark, -12.6, .58, -4.2, under, 1.03);
    D.cyl(.28, .34, .42, 10, M.rockCool || M.stoneCool, -11.7, .48, -4.0, under, 1.03);
    D.box(.75, .5, .62, M.wood, -5.2, .55, -4.0, under, 1.025);
    D.box(.62, .38, .52, M.woodLight, -5.8, .48, -3.8, under, 1.025);
    D.cyl(.3, .22, .4, 9, M.crust, -6.5, .48, -4.1, under, 1.03);

    const veranda = new THREE.Group();
    g.add(veranda);
    D.box(11.0, .22, 1.75, M.woodDark, -9.1, 1.05, -2.2, veranda, 1.012);
    D.box(1.75, .22, 9.8, M.woodDark, -3.45, 1.05, -7.1, veranda, 1.012);
    for (let x = -14.3; x < -3.7; x += .36) D.box(.025, .018, 1.68, M.woodLight, x, 1.175, -2.2, veranda);
    for (let z = -11.7; z < -2.3; z += .36) D.box(1.68, .018, .025, M.woodLight, -3.45, 1.175, z, veranda);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0x9fe6df : 0xffe3a2, transparent: true, opacity: .05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = D.torus(.18 + (i % 3) * .11, .012, mat, -12.8 + i * .92, 1.205, -2.55 + (i % 2) * .55, veranda, 4, 22, Math.PI * 1.45);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = i * .8;
      ring.castShadow = false;
      D.anim.caustics.push({ mesh: ring, base: ring.position.clone(), phase: i * .73 });
    }
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x9fe6df, transparent: true, opacity: .04, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = D.torus(.28 + i * .12, .01, mat, -10.5 + i * .9, 5.37, -6.2 - (i % 2) * 1.1, g, 4, 24, Math.PI * 1.2);
      ring.rotation.x = Math.PI / 2;
      ring.castShadow = false;
      D.anim.caustics.push({ mesh: ring, base: ring.position.clone(), phase: i * 1.1 + .4 });
    }
    D.box(3.3, .18, .48, M.wood, -9.4, .77, -1.05, veranda, 1.02);
    D.box(3.3, .18, .48, M.wood, -9.4, .48, -.52, veranda, 1.02);
    D.pathStone(-9.4, .05, 1.15, veranda);
    const slippers = new THREE.Group();
    slippers.position.set(-8.6, .33, .15);
    veranda.add(slippers);
    [-.16, .16].forEach(x => {
      D.box(.23, .07, .52, M.woodLight, x, 0, 0, slippers, 1.03);
      D.box(.2, .09, .18, M.redDark, x, .07, -.08, slippers);
    });

    D.box(9.55, .12, 7.75, M.woodDark, cx, 1.27, cz, g);
    const matW = 2.85, matD = 1.58;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const mx = -12.35 + col * 3.05 + (row % 2 ? .12 : 0);
        const mz = -10.25 + row * 1.72;
        D.box(matW, .055, matD, M.tatami, mx, 1.36, mz, g);
        D.box(.055, .06, matD, M.tatamiEdge, mx - matW / 2, 1.37, mz, g);
        D.box(.055, .06, matD, M.tatamiEdge, mx + matW / 2, 1.37, mz, g);
      }
    }

    D.box(9.8, 1.15, .24, M.woodDark, cx, 1.95, -11.55, g, 1.015);
    D.box(9.8, 2.75, .16, M.plaster, cx, 3.88, -11.62, g);
    for (let x = -13.7; x <= -4.5; x += 1.15) D.box(.11, 4.0, .18, M.woodDark, x, 3.45, -11.45, g);
    D.box(.24, 4.1, 7.9, M.woodDark, -14.05, 3.42, cz, g, 1.012);
    D.box(.12, 2.35, 7.4, M.plaster, -13.9, 3.75, cz, g);
    D.box(.24, 4.1, 7.9, M.woodDark, -4.25, 3.42, cz, g, 1.012);
    D.box(.12, 1.05, 7.4, M.wood, -4.1, 1.95, cz, g);
    D.box(.12, 1.05, 7.4, M.wood, -4.1, 5.0, cz, g);
    D.box(.12, 2.0, 2.5, M.plaster, -4.1, 3.5, -10.3, g);
    D.box(.12, 2.0, 2.3, M.plaster, -4.1, 3.5, -4.45, g);

    const windowRing = D.torus(.92, .11, M.woodDark, -4.04, 3.72, -7.35, g, 10, 48);
    windowRing.rotation.y = Math.PI / 2;
    const windowPaper = D.add(new THREE.CircleGeometry(.84, 48), M.paperGlow, g);
    windowPaper.rotation.y = Math.PI / 2;
    windowPaper.position.set(-4.02, 3.72, -7.35);
    for (let i = -2; i <= 2; i++) {
      D.box(.07, .06, 1.55, M.woodDark, -3.98, 3.72 + i * .28, -7.35, g);
    }
    D.box(.07, 1.55, .06, M.woodDark, -3.98, 3.72, -7.35, g);

    function shojiPanel(x, w) {
      const p = new THREE.Group();
      p.position.set(x, 0, -3.02);
      g.add(p);
      D.box(w, 3.2, .08, M.paper, 0, 3.0, 0, p);
      D.box(w, .12, .12, M.woodDark, 0, 1.42, .02, p);
      D.box(w, .12, .12, M.woodDark, 0, 4.58, .02, p);
      D.box(.12, 3.25, .12, M.woodDark, -w / 2, 3.0, .02, p);
      D.box(.12, 3.25, .12, M.woodDark, w / 2, 3.0, .02, p);
      for (let i = 1; i < 4; i++) D.box(.045, 3.1, .1, M.wood, -w / 2 + i * w / 4, 3.0, .03, p);
      for (let i = 1; i < 6; i++) D.box(w, .04, .1, M.wood, 0, 1.45 + i * .51, .03, p);
      return p;
    }
    shojiPanel(-12.55, 2.7);
    shojiPanel(-5.65, 2.7);
    D.box(10.1, .18, .22, M.woodDark, cx, 4.72, -3.0, g, 1.02);
    for (let x = -13.8; x < -4.2; x += .42) D.box(.045, .62, .08, M.wood, x, 5.08, -3.0, g);
    D.box(10.1, .1, .14, M.woodDark, cx, 5.42, -3.0, g);

    [[-13.9, -3.0], [-7.0, -3.0], [-4.2, -3.0], [-13.9, -11.5], [-4.2, -11.5]].forEach(p => {
      D.box(.28, 4.35, .28, M.woodDark, p[0], 3.45, p[1], g, 1.025);
    });
    for (let z = -11.3; z <= -3.2; z += 1.35) {
      D.box(10.0, .18, .18, M.woodDark, cx, 5.48, z, g, 1.015);
    }
    for (let x = -13.5; x <= -4.6; x += 1.25) {
      D.beam([x, 5.45, -11.7], [x, 7.0, -7.35], .075, M.woodDark, g);
      if (x < -12.2 || x > -6.9) D.beam([x, 7.0, -7.35], [x, 5.45, -2.75], .075, M.woodDark, g);
    }

    const roofY = 6.42, roofZ = -9.87, roofAngle = .318;
    const backRoof = D.box(11.65, .22, 5.55, M.roof, cx, roofY, roofZ, g, 1.012);
    backRoof.rotation.x = roofAngle;
    [[-13.25, 2.1], [-5.75, 2.1]].forEach(r => {
      const fr = D.box(r[1], .22, 5.55, M.roof, r[0], roofY, -4.83, g, 1.012);
      fr.rotation.x = roofAngle;
    });
    D.beam([-15.0, 7.32, -7.35], [-3.35, 7.32, -7.35], .15, M.roofEdge, g, 1.02);
    D.beam([-15.0, 5.58, -12.55], [-3.35, 5.58, -12.55], .12, M.roofEdge, g, 1.02);
    D.beam([-15.0, 5.58, -2.55], [-3.35, 5.58, -2.55], .12, M.roofEdge, g, 1.02);

    for (let x = -14.75; x <= -3.6; x += .34) {
      D.beam([x, 7.27, -7.35], [x, 5.62, -12.48], .042, M.tile, g);
      if (x < -12.2 || x > -6.9) D.beam([x, 7.27, -7.35], [x, 5.62, -2.62], .042, M.tile, g);
      const backCap = D.cyl(.06, .06, .17, 7, M.tile, x, 5.64, -12.52, g);
      backCap.rotation.x = Math.PI / 2;
      backCap.castShadow = false;
      if (x < -12.2 || x > -6.9) {
        const frontCap = D.cyl(.06, .06, .17, 7, M.tile, x, 5.64, -2.68, g);
        frontCap.rotation.x = Math.PI / 2;
        frontCap.castShadow = false;
      }
    }
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const zz = -7.35 - t * 5.05;
      const yy = 7.27 - t * 1.65;
      D.box(11.4, .045, .055, M.roofEdge, cx, yy + .04, zz, g);
      if (i < 4) {
        D.box(2.1, .045, .055, M.roofEdge, -13.25, yy + .04, -7.35 + t * 4.65, g);
        D.box(2.1, .045, .055, M.roofEdge, -5.75, yy + .04, -7.35 + t * 4.65, g);
      }
    }

    const skyRing = D.torus(.92, .12, M.brass, -9.1, 6.88, -8.75, g, 10, 48);
    skyRing.rotation.x = -1.892;
    const skyGlass = D.add(new THREE.CircleGeometry(.83, 48), D.toon(0xa9dce4, { transparent: true, opacity: .52, side: THREE.DoubleSide, emissive: 0x6a9da8, emissiveIntensity: .2 }), g);
    skyGlass.position.set(-9.1, 6.9, -8.75);
    skyGlass.rotation.x = -1.892;
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffe5a7, transparent: true, opacity: .035, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const shaft = D.add(new THREE.CylinderGeometry(.78, 1.55, 4.65, 32, 1, true), shaftMat, g);
    shaft.position.set(-9.1, 4.55, -8.05);
    shaft.castShadow = false;
    D.refs.skylightShaft = shaft;

    for (let i = 0; i < 30; i++) {
      const x = -14.5 + Math.random() * 10.8;
      const z = i < 18 ? -12.3 + Math.random() * 4.5 : -6.8 + Math.random() * 4.0;
      if (i >= 18 && x > -12.2 && x < -6.9) continue;
      const leaf = D.add(D.leafGeometry(i % 3 ? 'maple' : 'ginkgo'), i % 3 ? M.leafOrange : M.leafGold, g);
      leaf.position.set(x, 6.88 - Math.abs(z + 7.35) * .32, z);
      leaf.rotation.x = -Math.PI / 2 + (Math.random() - .5) * .25;
      leaf.rotation.z = Math.random() * 6.28;
      leaf.scale.setScalar(.18 + Math.random() * .12);
      leaf.castShadow = false;
    }

    const rain = new THREE.Group();
    rain.position.set(-3.55, 0, -2.45);
    g.add(rain);
    for (let i = 0; i < 13; i++) {
      const link = D.torus(.075, .014, M.iron, 0, 5.25 - i * .19, 0, rain, 4, 10);
      link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    }
    D.cyl(.48, .36, .28, 12, M.stone, 0, .62, 0, rain, 1.03);
    D.cyl(.39, .39, .03, 20, M.water, 0, .77, 0, rain);
    D.refs.rainChain = rain;

    for (let s = 0; s < 3; s++) {
      const fruitGroup = new THREE.Group();
      fruitGroup.position.set(-13.0 + s * 1.15, 0, 0);
      g.add(fruitGroup);
      D.tube([[0, 5.55, -2.7], [0, 4.7, -2.78]], .012, M.woodDark, fruitGroup, 6);
      for (let i = 0; i < 5; i++) {
        D.sphere(.16, M.orange, Math.sin(i * 1.8 + s) * .08, 4.55 - i * .25, -2.8, fruitGroup, 1.035, 1, .9, 1);
      }
      D.anim.papers.push({ mesh: fruitGroup, base: 0, phase: s * 1.4, amp: .018, group: true });
    }
    const chime = new THREE.Group();
    chime.position.set(-4.55, 5.25, -2.75);
    g.add(chime);
    D.tube([[0, 0, 0], [0, -.55, 0]], .008, M.woodDark, chime, 4);
    D.sphere(.16, D.toon(0xb7d4ce, { transparent: true, opacity: .78 }), 0, -.72, 0, chime, 1.03, 1, 1.15, 1);
    D.box(.22, .32, .01, M.paper, 0, -1.05, 0, chime);
    D.anim.chimes.push({ group: chime, phase: 1.2, amp: .08 });

    buildStudioInterior(g);
    buildVerandaObjects(g);
  }

  function buildStudioInterior(g) {
    const M = D.mats;
    const W = D.world;

    const globe = new THREE.Group();
    globe.position.set(-9.05, 1.42, -7.15);
    globe.name = '观星球';
    g.add(globe);
    D.refs.globe = globe;
    D.cyl(.72, .88, .24, 16, M.woodDark, 0, .12, 0, globe, 1.03);
    D.cyl(.42, .58, .55, 12, M.brass, 0, .48, 0, globe, 1.03);
    D.cyl(.24, .34, .38, 12, M.brass, 0, .92, 0, globe, 1.03);
    D.torus(.58, .045, M.brass, 0, .83, 0, globe, 6, 32).rotation.x = Math.PI / 2;
    const ringGroup = new THREE.Group();
    ringGroup.position.y = 1.75;
    globe.add(ringGroup);
    D.refs.globeRings = ringGroup;
    const rings = [];
    [[1.18, .035, 0, 0, 0], [1.02, .03, Math.PI / 2, 0, .35], [.88, .026, .6, 1.0, -.4]].forEach((r, i) => {
      const pivot = new THREE.Group();
      pivot.rotation.set(r[3], r[4], r[2]);
      ringGroup.add(pivot);
      const ring = D.torus(r[0], r[1], i === 1 ? M.goldLight : M.brass, 0, 0, 0, pivot, 8, 72);
      rings.push({ pivot: pivot, speed: (i % 2 ? -1 : 1) * (.055 + i * .022), base: pivot.rotation.clone() });
      for (let j = 0; j < 24; j++) {
        const a = j / 24 * Math.PI * 2;
        const tick = D.box(.025, j % 6 === 0 ? .12 : .065, .025, j % 6 === 0 ? M.goldLight : M.brass, Math.cos(a) * r[0], Math.sin(a) * r[0], 0, pivot);
        tick.rotation.z = a - Math.PI / 2;
        tick.castShadow = false;
      }
      for (let j = 0; j < 5; j++) {
        const a = j / 5 * Math.PI * 2 + i * .4;
        const star = D.add(new THREE.OctahedronGeometry(.038 + (j % 2) * .012), j % 2 ? M.glowBlue : M.glowGold, pivot);
        star.position.set(Math.cos(a) * r[0], Math.sin(a) * r[0], .012);
        star.rotation.z = a;
        star.castShadow = false;
      }
    });
    D.refs.globeRingData = rings;

    const planetMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, pulse: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float time; uniform float pulse; varying vec3 vN; varying vec3 vP; void main(){ float bands=sin(vP.y*18.0+sin(vP.x*9.0+time*.35)*2.2+time*.22); float swirl=sin((vP.x+vP.z)*13.0-time*.28); float light=.55+.45*max(0.0,dot(vN,normalize(vec3(-.4,.7,.6)))); vec3 c=mix(vec3(.20,.57,.82),vec3(.66,.9,1.0),smoothstep(-.7,.8,bands*.6+swirl*.25)); c=mix(c,vec3(1.0,.83,.42),smoothstep(.72,1.0,bands)*.32); c*=light; c+=vec3(.25,.42,.55)*pulse; gl_FragColor=vec4(c,1.0); }'
    });
    const planet = D.add(new THREE.SphereGeometry(.47, 36, 24), planetMat, ringGroup);
    planet.castShadow = false;
    D.refs.planetMaterial = planetMat;
    D.refs.planet = planet;
    D.sprite(0x76d7ff, 3.2, 0, 1.75, 0, globe, .48);
    D.refs.globeGlow = globe.children[globe.children.length - 1];
    const coreLight = new THREE.PointLight(0x83d8ff, 2.3, 9, 2);
    coreLight.position.set(0, 1.75, 0);
    globe.add(coreLight);
    D.refs.coreLight = coreLight;

    const moons = [];
    for (let i = 0; i < 4; i++) {
      const pivot = new THREE.Group();
      pivot.position.y = 1.75;
      pivot.rotation.set(i * .7, i * .9, i * .4);
      ringGroup.add(pivot);
      const r = 1.38 + i * .18;
      const moon = D.sphere(.065 + i * .013, i % 2 ? M.goldLight : M.glowBlue, r, 0, 0, pivot, 1.02);
      moons.push({ pivot: pivot, speed: .18 + i * .045, radius: r });
    }
    D.refs.moons = moons;
    const points = [];
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = .65 + Math.random() * 1.25;
      points.push(Math.cos(a) * rr, 1.75 + (Math.random() - .5) * 1.8, Math.sin(a) * rr);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const pm = new THREE.PointsMaterial({ color: 0xbdeeff, size: .045, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending });
    const starPoints = new THREE.Points(pg, pm);
    globe.add(starPoints);
    D.refs.globePoints = starPoints;

    D.cyl(.28, .34, .08, 16, M.brass, -10.35, 1.48, -6.35, g, 1.03);
    D.torus(.25, .018, M.brass, -10.35, 1.55, -6.35, g, 5, 32).rotation.x = Math.PI / 2;
    D.beam([-10.6, 1.55, -6.35], [-10.1, 1.55, -6.35], .015, M.brass, g);
    D.cyl(.09, .13, .36, 10, M.glass, -10.1, 1.66, -5.85, g, 1.03);
    D.cyl(.07, .1, .3, 10, M.glass, -10.1, 1.42, -5.85, g, 1.03);
    D.beam([-9.85, 1.5, -6.0], [-9.55, 1.5, -6.0], .025, M.brass, g);
    D.torus(.16, .025, M.brass, -9.55, 1.5, -6.0, g, 6, 24).rotation.y = Math.PI / 2;

    const easel = new THREE.Group();
    easel.position.set(-11.25, 1.4, -4.35);
    easel.rotation.y = -.2;
    g.add(easel);
    D.beam([-.55, 0, .1], [0, 2.45, 0], .055, M.woodLight, easel, 1.025);
    D.beam([.55, 0, .1], [0, 2.45, 0], .055, M.woodLight, easel, 1.025);
    D.beam([0, 0, -.45], [0, 2.3, 0], .05, M.wood, easel);
    D.box(1.65, 1.28, .08, M.woodDark, 0, 1.55, .04, easel, 1.02);
    D.plane(1.48, 1.12, new THREE.MeshBasicMaterial({ map: Tex.painting }), 0, 1.55, .09, easel);
    D.box(1.8, .1, .22, M.woodLight, 0, .86, .12, easel);
    D.refs.easel = easel;

    const paintBox = D.box(.85, .32, .55, M.woodLight, -12.35, 1.58, -4.0, g, 1.025);
    paintBox.rotation.y = .15;
    for (let i = 0; i < 6; i++) D.cyl(.035, .035, .22, 7, [M.red, M.blue, M.gold, M.leafGreen, M.purple, M.orange][i], -12.62 + i * .11, 1.84, -4.0, g);
    const palette = D.cyl(.28, .28, .035, 16, M.woodLight, -10.25, 1.46, -3.95, g, 1.02);
    palette.scale.z = .7;
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      D.sphere(.045, [M.red, M.blue, M.gold, M.purple, M.orange, M.leafGreen, M.cream][i], -10.25 + Math.cos(a) * .18, 1.49, -3.95 + Math.sin(a) * .12, g);
    }
    D.cyl(.16, .13, .24, 12, M.stoneCool, -10.0, 1.52, -4.35, g, 1.03);
    D.cyl(.14, .14, .02, 16, D.toon(0x6d8c83), -10.0, 1.65, -4.35, g);
    D.cyl(.13, .11, .3, 10, M.woodDark, -12.0, 1.55, -3.7, g, 1.03);
    for (let i = 0; i < 8; i++) {
      const h = .35 + Math.random() * .3;
      D.beam([-12.0 + (Math.random() - .5) * .12, 1.68, -3.7], [-12.0 + (Math.random() - .5) * .22, 1.68 + h, -3.7 + (Math.random() - .5) * .12], .012, i % 3 ? M.woodLight : M.black, g);
    }
    for (let i = 0; i < 7; i++) {
      const paper = D.plane(.42 + Math.random() * .2, .3 + Math.random() * .12, new THREE.MeshBasicMaterial({ map: i % 3 === 0 ? Tex.note : Tex.paper, side: THREE.DoubleSide }), -10.8 + Math.random() * 2.4, 1.43, -4.9 + Math.random() * 1.1, g);
      paper.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      D.anim.papers.push({ mesh: paper, base: paper.rotation.z, phase: i, amp: .035, ground: true });
    }

    const tea = new THREE.Group();
    tea.position.set(-6.35, 1.42, -5.45);
    g.add(tea);
    D.refs.tea = tea;
    D.box(2.0, .16, 1.35, M.woodDark, 0, .42, 0, tea, 1.025);
    [[-.78, -.48], [.78, -.48], [-.78, .48], [.78, .48]].forEach(p => D.box(.12, .38, .12, M.wood, p[0], .2, p[1], tea));
    D.sphere(.24, M.iron, -.38, .69, -.05, tea, 1.035, 1.1, .8, 1);
    D.torus(.13, .035, M.iron, -.15, .73, -.05, tea, 6, 18).rotation.y = Math.PI / 2;
    D.beam([-.56, .76, -.05], [-.7, .88, -.05], .035, M.iron, tea);
    D.cyl(.13, .1, .17, 12, M.cream, .18, .61, .25, tea, 1.03);
    D.cyl(.13, .1, .17, 12, M.cream, .55, .61, -.18, tea, 1.03);
    D.cyl(.22, .22, .04, 16, M.cream, .2, .54, -.32, tea, 1.02);
    D.sphere(.11, M.crustLight, .2, .6, -.32, tea, 1.02, 1, .45, 1);
    D.cyl(.2, .16, .22, 12, M.woodLight, -.72, .59, .3, tea, 1.03);
    for (let i = 0; i < 4; i++) D.sphere(.12, M.orange, -.8 + (i % 2) * .16, .72 + Math.floor(i / 2) * .12, .3, tea, 1.03);
    const book = D.box(.58, .045, .4, M.paper, .62, .55, .25, tea, 1.015);
    book.rotation.y = -.18;
    D.box(.56, .012, .02, M.woodDark, .62, .58, .25, tea).rotation.y = -.18;
    const pagePivot = new THREE.Group();
    pagePivot.position.set(.36, .585, .25);
    pagePivot.rotation.y = -.18;
    tea.add(pagePivot);
    const page = D.plane(.27, .37, new THREE.MeshBasicMaterial({ map: Tex.note, side: THREE.DoubleSide }), .135, 0, 0, pagePivot);
    page.rotation.x = -Math.PI / 2;
    D.anim.papers.push({ mesh: pagePivot, base: 0, phase: 1.3, amp: .16, group: true });
    [[-.18, .08], [.18, .08]].forEach(p => {
      D.torus(.095, .018, M.brass, p[0], .585, p[1], tea, 5, 18).rotation.x = Math.PI / 2;
    });
    D.beam([-.05, .585, .08], [.05, .585, .08], .012, M.brass, tea);
    D.box(.65, .09, .5, M.redDark, -.05, .52, .8, tea, 1.025);
    D.box(.65, .09, .5, M.redDark, 1.0, .52, .62, tea, 1.025);
    D.box(.65, .09, .5, M.redDark, -.9, .52, -.55, tea, 1.025);

    const hibachi = new THREE.Group();
    hibachi.position.set(-5.15, 1.42, -7.25);
    g.add(hibachi);
    D.cyl(.48, .4, .38, 12, M.iron, 0, .19, 0, hibachi, 1.03);
    D.cyl(.39, .39, .04, 16, D.toon(0x7b4a32), 0, .39, 0, hibachi);
    D.sphere(.3, M.iron, 0, .62, 0, hibachi, 1.035, 1, .72, 1);
    D.cyl(.12, .15, .08, 10, M.iron, 0, .84, 0, hibachi);
    D.beam([.18, .65, 0], [.48, .79, 0], .045, M.iron, hibachi);
    D.torus(.16, .035, M.iron, -.23, .74, 0, hibachi, 6, 18).rotation.y = Math.PI / 2;

    const shelf = new THREE.Group();
    shelf.position.set(-5.25, 1.42, -11.0);
    g.add(shelf);
    D.box(2.0, 2.75, .48, M.woodDark, 0, 1.38, 0, shelf, 1.015);
    for (let yy = .25; yy < 2.6; yy += .62) {
      D.box(2.05, .09, .58, M.woodLight, 0, yy, .05, shelf);
      for (let i = 0; i < 9; i++) {
        const bh = .32 + Math.random() * .18;
        const bm = [M.redDark, M.blue, M.cream, M.leafDark, M.gold, M.purple][i % 6];
        const b = D.box(.12 + Math.random() * .04, bh, .3, bm, -.82 + i * .2, yy + bh / 2 + .05, .13, shelf);
        b.rotation.z = (Math.random() - .5) * .08;
      }
    }
    D.sphere(.31, D.toon(0x7fa6a1), 0, 2.98, 0, shelf, 1.025);
    D.torus(.31, .018, M.brass, 0, 2.98, 0, shelf, 5, 32).rotation.x = 1.1;
    D.torus(.31, .018, M.brass, 0, 2.98, 0, shelf, 5, 32).rotation.y = 1.1;

    const desk = new THREE.Group();
    desk.position.set(-5.55, 1.42, -9.1);
    g.add(desk);
    D.box(1.8, .13, .85, M.wood, 0, .72, 0, desk, 1.02);
    [[-.72, -.3], [.72, -.3], [-.72, .3], [.72, .3]].forEach(p => D.box(.1, .68, .1, M.woodDark, p[0], .34, p[1], desk));
    D.plane(.85, .56, new THREE.MeshBasicMaterial({ map: Tex.note }), -.2, .8, 0, desk).rotation.x = -Math.PI / 2;
    D.cyl(.07, .09, .15, 9, M.black, .55, .84, -.16, desk, 1.03);
    D.beam([.55, .9, -.16], [.7, 1.2, -.1], .015, M.brass, desk);
    D.torus(.12, .015, M.brass, .25, .82, .22, desk, 5, 24).rotation.x = Math.PI / 2;
    D.beam([.1, .82, .22], [.4, .82, .22], .012, M.brass, desk);
    D.cyl(.18, .22, .08, 12, M.brass, -.7, .8, .18, desk, 1.03);
    D.beam([-.7, .82, .18], [-7, 1.45, .18], .025, M.brass, desk);
    const shade = D.cyl(.18, .32, .28, 12, M.paperGlow, -7, 1.5, .18, desk, 1.025);
    shade.rotation.z = -.2;
    D.sprite(0xffc979, 1.5, -.7, 1.25, .18, desk, .22);

    const cabinet = new THREE.Group();
    cabinet.position.set(-12.65, 1.42, -10.9);
    g.add(cabinet);
    D.box(1.65, 1.15, .62, M.woodDark, 0, .58, 0, cabinet, 1.018);
    D.box(1.75, .1, .7, M.woodLight, 0, 1.18, 0, cabinet);
    for (let i = -1; i <= 1; i++) {
      D.box(.44, .82, .04, M.wood, i * .52, .62, .33, cabinet);
      D.sphere(.035, M.brass, i * .52, .67, .37, cabinet);
    }
    D.cyl(.16, .2, .36, 12, M.blue, -.52, 1.42, 0, cabinet, 1.03);
    D.cyl(.12, .16, .28, 12, M.cream, .05, 1.36, .02, cabinet, 1.03);
    D.tube([[-.02, 1.5, .02], [-.25, 1.9, .03], [-.38, 2.05, .02]], .018, M.woodDark, cabinet, 10);
    for (let i = 0; i < 5; i++) D.add(D.leafGeometry('maple'), M.leafRed, cabinet).position.set(-.36 + Math.sin(i * 2) * .16, 1.85 + i * .06, .02);
    D.box(.52, .36, .28, M.black, .52, 1.41, 0, cabinet, 1.025);
    D.cyl(.12, .12, .08, 14, M.black, .52, 1.43, .18, cabinet).rotation.x = Math.PI / 2;
    D.box(.6, .38, .28, M.woodLight, -.35, 1.42, -.02, cabinet, 1.02);
    D.cyl(.08, .08, .04, 12, M.paper, -.52, 1.43, .14, cabinet).rotation.x = Math.PI / 2;
    D.cyl(.08, .08, .04, 12, M.paper, -.18, 1.43, .14, cabinet).rotation.x = Math.PI / 2;

    const clock = new THREE.Group();
    clock.position.set(-8.1, 4.15, -11.42);
    g.add(clock);
    D.cyl(.43, .43, .12, 24, M.woodDark, 0, 0, 0, clock, 1.025).rotation.x = Math.PI / 2;
    D.cyl(.36, .36, .13, 24, M.paper, 0, 0, .02, clock).rotation.x = Math.PI / 2;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const tick = D.box(.025, .07, .02, M.woodDark, Math.sin(a) * .29, Math.cos(a) * .29, .1, clock);
      tick.rotation.z = -a;
    }
    D.beam([0, 0, .12], [.02, .22, .12], .015, M.black, clock);
    D.beam([0, 0, .12], [-.16, -.06, .12], .012, M.black, clock);
    const pendulum = new THREE.Group();
    pendulum.position.set(0, -.35, .1);
    clock.add(pendulum);
    D.beam([0, 0, 0], [0, -.58, 0], .014, M.brass, pendulum);
    D.cyl(.11, .11, .03, 16, M.brass, 0, -.61, 0, pendulum).rotation.x = Math.PI / 2;
    D.anim.pendulums.push({ group: pendulum, phase: .4, amp: .24 });

    const fan = new THREE.Group();
    fan.position.set(-9.15, 5.22, -7.4);
    g.add(fan);
    D.cyl(.12, .12, .25, 10, M.brass, 0, 0, 0, fan);
    for (let i = 0; i < 4; i++) {
      const blade = D.box(1.45, .045, .28, M.woodLight, .73, 0, 0, fan, 1.015);
      blade.rotation.y = i * Math.PI / 2;
      blade.position.set(Math.cos(i * Math.PI / 2) * .73, 0, -Math.sin(i * Math.PI / 2) * .73);
    }
    D.anim.fans.push({ group: fan, speed: .12 });

    [-10.9, -6.6].forEach((x, i) => {
      D.tube([[x, 5.35, -8.7], [x, 4.55, -8.7]], .008, M.woodDark, g, 4);
      const lg = new THREE.Group();
      lg.position.set(x, 4.35, -8.7);
      g.add(lg);
      D.cyl(.28, .28, .62, 14, M.paperGlow, 0, 0, 0, lg, 1.025);
      D.cyl(.24, .24, .05, 14, M.woodDark, 0, .33, 0, lg);
      D.cyl(.24, .24, .05, 14, M.woodDark, 0, -.33, 0, lg);
      D.sprite(0xffc675, 1.8, 0, 0, 0, lg, .2);
      D.anim.lanterns.push({ pivot: lg, phase: i * 2.1, amp: .018 });
    });

    const standingLamp = new THREE.Group();
    standingLamp.position.set(-13.25, 1.42, -6.0);
    g.add(standingLamp);
    D.box(.48, .12, .48, M.woodDark, 0, .06, 0, standingLamp, 1.025);
    D.box(.38, .85, .38, M.paperGlow, 0, .53, 0, standingLamp, 1.025);
    D.box(.48, .08, .48, M.woodDark, 0, .98, 0, standingLamp);
    D.sprite(0xffc675, 1.7, 0, .55, 0, standingLamp, .2);

    const planetModel = new THREE.Group();
    planetModel.position.set(-6.7, 4.75, -9.2);
    g.add(planetModel);
    D.beam([-1.1, .3, 0], [1.1, .3, 0], .025, M.brass, planetModel);
    D.refs.planetModel = planetModel;
    const pmoves = [];
    [[-.75, .18, M.orange], [-.25, .12, M.gold], [.3, .2, M.blue], [.82, .1, M.red]].forEach(p => {
      const pivot = new THREE.Group();
      pivot.position.set(p[0], -.15, 0);
      planetModel.add(pivot);
      D.beam([0, 0, 0], [0, -.38, 0], .008, M.brass, pivot);
      D.sphere(p[1], p[2], 0, -.48, 0, pivot, 1.03);
      pmoves.push({ pivot: pivot, phase: Math.random() * 6.28 });
    });
    D.refs.planetModelMoves = pmoves;

    const charts = [
      { x: -10.4, y: 4.05, w: 1.2, h: .85, tex: Tex.note },
      { x: -8.95, y: 4.05, w: 1.2, h: .85, tex: Tex.note },
      { x: -7.5, y: 4.05, w: 1.2, h: .85, tex: Tex.note }
    ];
    charts.forEach(c => {
      D.plane(c.w, c.h, new THREE.MeshBasicMaterial({ map: c.tex }), c.x, c.y, -11.5, g);
      D.box(c.w + .06, .04, .03, M.woodDark, c.x, c.y + c.h / 2, -11.46, g);
    });
    D.label('星\n図', .55, .75, -9.55, 3.15, -11.48, g, { color: '#51483e', fontSize: 78 });

    const scroll = D.box(1.25, 1.9, .04, M.paper, -12.25, 3.45, -11.42, g);
    D.label('静\n寂', .9, 1.4, -12.25, 3.45, -11.38, g, { color: '#403a34', fontSize: 105 });
    D.beam([-12.25, 2.48, -11.35], [-12.25, 4.42, -11.35], .035, M.woodDark, g);
    D.cyl(.22, .18, .32, 10, M.blue, -12.25, 2.38, -11.2, g, 1.03);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7;
      D.beam([-12.25, 2.55, -11.2], [-12.25 + Math.cos(a) * .35, 2.95 + i * .08, -11.2 + Math.sin(a) * .2], .015, M.leafDark, g);
      D.add(D.leafGeometry('maple'), i % 2 ? M.leafRed : M.leafOrange, g).position.set(-12.25 + Math.cos(a) * .35, 2.98 + i * .08, -11.2 + Math.sin(a) * .2);
    }

    for (let i = 0; i < 3; i++) {
      const pot = D.cyl(.22, .16, .34, 10, i % 2 ? M.crustDark : M.blue, -13.25 + i * .5, 1.62, -3.65, g, 1.03);
      for (let j = 0; j < 5; j++) {
        const leaf = D.sphere(.16, M.leafGreen, -13.25 + i * .5 + (Math.random() - .5) * .3, 1.9 + Math.random() * .25, -3.65 + (Math.random() - .5) * .25, g, 0, 1.5, .25, .6);
        leaf.rotation.z = Math.random() * 2;
      }
    }

    const projections = [];
    for (let i = 0; i < 18; i++) {
      const s = D.sprite(i % 4 ? 0x8bdcff : 0xffe3a0, .09 + Math.random() * .08, -12.8 + Math.random() * 7.6, 4.7 + Math.random() * .65, -11.38 + Math.random() * .08, g, .55);
      projections.push({ sprite: s, base: s.position.clone(), phase: Math.random() * 6.28 });
    }
    D.refs.projections = projections;

    buildExtraInterior(g);
    buildCat(g);
  }

  function buildExtraInterior(g) {
    const M = D.mats;
    const hourglass = new THREE.Group();
    hourglass.position.set(-10.25, 1.48, -6.75);
    g.add(hourglass);
    D.cyl(.17, .17, .06, 12, M.woodDark, 0, .03, 0, hourglass, 1.025);
    D.cyl(.17, .17, .06, 12, M.woodDark, 0, .58, 0, hourglass, 1.025);
    D.cyl(.105, .105, .48, 12, D.toon(0xcfe3df, { transparent: true, opacity: .34 }), 0, .3, 0, hourglass);
    D.cyl(.01, .085, .18, 10, M.gold, 0, .14, 0, hourglass);
    D.cyl(.085, .01, .18, 10, M.gold, 0, .45, 0, hourglass);
    for (let i = -1; i <= 1; i++) D.beam([i * .13, .03, 0], [i * .13, .58, 0], .012, M.woodDark, hourglass);

    const sketches = [
      { z: -8.9, tex: Tex.mapleSketch, w: .72, h: .9 },
      { z: -7.55, tex: Tex.toriiSketch, w: .72, h: .9 },
      { z: -6.2, tex: Tex.note, w: .82, h: .58 }
    ];
    sketches.forEach((s, i) => {
      const paper = D.plane(s.w, s.h, new THREE.MeshBasicMaterial({ map: s.tex, side: THREE.DoubleSide }), -13.86, 3.55 + (i % 2) * .18, s.z, g);
      paper.rotation.y = Math.PI / 2;
      paper.rotation.z = (i - 1) * .035;
      [-1, 1].forEach(side => {
        const tape = D.box(.015, .09, .16, D.toon(0xd8c58f, { transparent: true, opacity: .72 }), -13.82, 3.55 + (i % 2) * .18 + side * (s.h / 2 - .06), s.z, g);
        tape.rotation.x = side * .12;
      });
    });

    const moon = D.plane(1.55, .72, new THREE.MeshBasicMaterial({ map: Tex.moonPhase }), -6.35, 4.05, -11.48, g);
    moon.rotation.z = -.02;

    const frameGroup = new THREE.Group();
    frameGroup.position.set(-13.45, 1.42, -9.9);
    frameGroup.rotation.y = .18;
    g.add(frameGroup);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Group();
      f.position.set(i * .18, .7 + i * .08, i * .12);
      f.rotation.z = -.12 + i * .1;
      frameGroup.add(f);
      D.box(.82, 1.05, .07, M.woodDark, 0, 0, 0, f, 1.02);
      D.plane(.68, .9, new THREE.MeshBasicMaterial({ map: i === 1 ? Tex.toriiSketch : Tex.paper, side: THREE.DoubleSide }), 0, 0, .045, f);
    }
    for (let i = 0; i < 3; i++) {
      const roll = D.cyl(.09, .09, .8 + i * .18, 10, M.paper, -13.2 + i * .18, 1.65 + i * .1, -10.45, g, 1.02);
      roll.rotation.z = Math.PI / 2;
      roll.rotation.y = i * .2;
    }

    const apron = new THREE.Group();
    apron.position.set(-13.45, 3.0, -3.18);
    g.add(apron);
    const shape = new THREE.Shape();
    shape.moveTo(-.32, .45); shape.lineTo(.32, .45); shape.lineTo(.42, -.55); shape.lineTo(.12, -.7); shape.lineTo(0, -.48); shape.lineTo(-.12, -.7); shape.lineTo(-.42, -.55); shape.closePath();
    const cloth = D.add(new THREE.ShapeGeometry(shape), D.toon(0x6d7f78, { side: THREE.DoubleSide }), apron, 1.015);
    cloth.position.z = .02;
    D.tube([[-.18, .45, 0], [0, .62, 0], [.18, .45, 0]], .025, M.woodDark, apron, 10);
    D.box(.28, .2, .025, M.woodLight, 0, -.12, .035, apron);
    D.anim.papers.push({ mesh: apron, base: 0, phase: 2.4, amp: .025, group: true });

    const scarf = new THREE.Group();
    scarf.position.set(-4.55, 3.35, -3.22);
    g.add(scarf);
    D.torus(.09, .018, M.brass, 0, .3, 0, scarf, 5, 18);
    D.box(.24, .85, .06, D.toon(0xb86b4f, { side: THREE.DoubleSide }), -.08, -.18, 0, scarf, 1.015).rotation.z = -.12;
    D.box(.24, .55, .06, D.toon(0xd39a63, { side: THREE.DoubleSide }), .12, -.05, .01, scarf, 1.015).rotation.z = .28;
    for (let i = 0; i < 5; i++) D.box(.025, .16, .025, M.cream, -.18 + i * .045, -.66, 0, scarf);
    D.anim.papers.push({ mesh: scarf, base: 0, phase: 3.1, amp: .035, group: true });

    D.cyl(.2, .2, .035, 18, M.cream, .12, .56, -.3, D.refs.tea, 1.02);
    const tart = D.cyl(.19, .19, .11, 3, M.crustLight, .12, .63, -.3, D.refs.tea, 1.02);
    tart.rotation.y = .3;
    D.cyl(.15, .15, .115, 3, M.cream, .12, .64, -.3, D.refs.tea);
    D.sphere(.055, M.redBright, .12, .72, -.3, D.refs.tea, 1.02);
    D.sphere(.04, M.blueberry, .18, .71, -.27, D.refs.tea, 1.02);
  }

  function buildCat(g) {
    const M = D.mats;
    const cat = new THREE.Group();
    cat.position.set(-6.7, 1.53, -4.15);
    g.add(cat);
    D.refs.cat = cat;
    const body = D.sphere(.33, D.toon(0xd9c6a4), 0, .23, 0, cat, 1.03, 1.35, .72, .8);
    D.refs.catBody = body;
    const paw = D.sphere(.1, D.toon(0xe3d2b2), .28, .12, .2, cat, 1.03, .75, 1.35, .8);
    D.refs.catPaw = paw;
    const head = new THREE.Group();
    head.position.set(.32, .36, 0);
    cat.add(head);
    D.refs.catHead = head;
    D.sphere(.24, D.toon(0xe3d2b2), 0, 0, 0, head, 1.03, 1, .9, .9);
    [-1, 1].forEach(s => {
      const ear = D.add(new THREE.ConeGeometry(.1, .2, 4), D.toon(0xd9c6a4), head, 1.025);
      ear.position.set(s * .13, .2, 0);
      ear.rotation.z = -s * .18;
      D.sphere(.022, M.black, s * .085, .025, .205, head);
    });
    D.sphere(.025, M.pink, 0, -.015, .225, head);
    D.tube([[-.35, .24, 0], [-.65, .3, .05], [-.75, .48, .08]], .055, D.toon(0xd9c6a4), cat, 14);
    D.refs.catTail = cat.children[cat.children.length - 1];
    D.box(.75, .08, .62, M.redDark, -6.7, 1.48, -4.15, g, 1.02);
  }

  function buildVerandaObjects(g) {
    const M = D.mats;

    const telescope = new THREE.Group();
    telescope.position.set(-3.75, 1.22, -4.7);
    g.add(telescope);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      D.beam([0, .15, 0], [Math.cos(a) * .48, 1.25, Math.sin(a) * .48], .035, M.woodDark, telescope);
    }
    D.cyl(.11, .13, .18, 10, M.brass, 0, 1.3, 0, telescope, 1.03);
    const tubeGroup = new THREE.Group();
    tubeGroup.position.set(0, 1.48, 0);
    tubeGroup.rotation.z = -.72;
    tubeGroup.rotation.x = .18;
    telescope.add(tubeGroup);
    D.cyl(.13, .17, 1.35, 14, M.brass, 0, .45, 0, tubeGroup, 1.025);
    D.cyl(.18, .18, .12, 14, M.goldLight, 0, 1.14, 0, tubeGroup, 1.02);
    D.cyl(.2, .2, .1, 14, M.woodDark, 0, -.24, 0, tubeGroup, 1.02);
    D.refs.telescope = telescope;

    const umbrella = new THREE.Group();
    umbrella.position.set(-4.15, 1.25, -10.1);
    umbrella.rotation.z = -.18;
    g.add(umbrella);
    D.beam([0, 0, 0], [0, 2.15, 0], .025, M.woodDark, umbrella);
    const canopy = D.cyl(.08, .72, .42, 16, D.toon(0xd9c9a0, { side: THREE.DoubleSide }), 0, 2.12, 0, umbrella, 1.02);
    canopy.scale.z = .86;
    D.tube([[0, 2.34, 0], [0, 2.5, 0]], .02, M.woodDark, umbrella, 4);

    const basket = new THREE.Group();
    basket.position.set(-4.0, 1.25, -2.85);
    g.add(basket);
    D.cyl(.38, .3, .42, 12, M.woodLight, 0, .21, 0, basket, 1.025);
    D.torus(.36, .035, M.woodDark, 0, .42, 0, basket, 5, 24).rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      D.sphere(.12, i % 2 ? M.crustDark : M.leafDark, (Math.random() - .5) * .4, .48 + Math.random() * .1, (Math.random() - .5) * .35, basket, 1.03);
    }
    const blind = D.cyl(.18, .18, 1.4, 12, M.bamboo, -4.0, 2.2, -8.9, g, 1.025);
    blind.rotation.z = Math.PI / 2;

    const stall = new THREE.Group();
    stall.position.set(-12.2, 1.25, -2.05);
    g.add(stall);
    D.refs.flowerStall = stall;
    D.box(3.15, .16, .92, M.woodLight, 0, .88, 0, stall, 1.02);
    [[-1.35, -.34], [1.35, -.34], [-1.35, .34], [1.35, .34]].forEach(p => D.box(.12, .86, .12, M.woodDark, p[0], .43, p[1], stall));
    D.box(1.0, .52, .72, M.wood, -.8, .55, 0, stall, 1.02);
    D.box(1.0, .52, .72, M.wood, .25, .55, 0, stall, 1.02);
    D.sphere(.035, M.brass, -.8, .58, .38, stall);
    D.sphere(.035, M.brass, .25, .58, .38, stall);
    const bucketColors = [M.silver, M.woodLight, M.blue, M.redDark, M.silver, M.wood];
    const flowerColors = [M.redBright, M.orange, M.purple, M.pink, M.goldLight, M.blue, M.cream];
    for (let i = 0; i < 7; i++) {
      const bx = -1.28 + i * .42;
      const bz = i % 2 ? .22 : -.18;
      const by = i > 4 ? .38 : .08;
      const bucket = D.cyl(.18, .14, .38, 10, bucketColors[i % bucketColors.length], bx, 1.08 + by, bz, stall, 1.025);
      const flowers = new THREE.Group();
      flowers.position.set(bx, 1.3 + by, bz);
      stall.add(flowers);
      for (let j = 0; j < 5; j++) {
        const a = j * 2.4;
        const xx = Math.cos(a) * (.12 + (j % 2) * .06);
        const zz = Math.sin(a) * (.12 + (j % 2) * .06);
        const yy = .28 + (j % 3) * .16;
        D.beam([0, 0, 0], [xx, yy, zz], .012, M.leafDark, flowers);
        const fm = flowerColors[(i + j) % flowerColors.length];
        const type = (i + j) % 5;
        if (type === 0) {
          for (let p = 0; p < 6; p++) {
            const pa = p / 6 * Math.PI * 2;
            D.sphere(.055, fm, xx + Math.cos(pa) * .06, yy, zz + Math.sin(pa) * .06, flowers, 0, 1, .45, 1);
          }
          D.sphere(.035, M.gold, xx, yy + .025, zz, flowers);
        } else if (type === 1) {
          D.sphere(.07, fm, xx, yy, zz, flowers, 1.02, 1, .8, 1);
          for (let p = 0; p < 6; p++) {
            const pa = p / 6 * Math.PI * 2;
            D.sphere(.052, fm, xx + Math.cos(pa) * .052, yy + Math.sin(pa * 2) * .018, zz + Math.sin(pa) * .052, flowers, 0, 1, .75, 1);
          }
          D.sphere(.03, M.redDark, xx, yy + .05, zz, flowers);
        } else if (type === 2) {
          for (let p = 0; p < 7; p++) {
            const pa = p / 7 * Math.PI * 2;
            D.sphere(.062, fm, xx + Math.cos(pa) * .065, yy, zz + Math.sin(pa) * .065, flowers, 0, 1, .4, 1);
          }
          D.sphere(.04, M.black, xx, yy + .025, zz, flowers);
        } else if (type === 3) {
          for (let p = 0; p < 10; p++) {
            const pa = p / 10 * Math.PI * 2;
            D.sphere(.058, fm, xx + Math.cos(pa) * .075, yy, zz + Math.sin(pa) * .075, flowers, 0, 1, .42, 1);
          }
          for (let p = 0; p < 7; p++) {
            const pa = p / 7 * Math.PI * 2 + .2;
            D.sphere(.045, fm, xx + Math.cos(pa) * .04, yy + .025, zz + Math.sin(pa) * .04, flowers, 0, 1, .5, 1);
          }
          D.sphere(.028, M.gold, xx, yy + .05, zz, flowers);
        } else {
          for (let p = 0; p < 6; p++) {
            D.sphere(.036, M.purple, xx + Math.sin(p * 1.7) * .025, yy + p * .045, zz + Math.cos(p * 1.7) * .02, flowers, 0, 1, .8, 1);
          }
        }
      }
      D.anim.flowerSways.push({ group: flowers, phase: i * .8, amp: .035 });
    }
    D.box(.62, .12, .42, M.woodLight, .85, 1.0, .1, stall, 1.02);
    D.box(.7, .035, .48, M.paper, .85, 1.08, .1, stall);
    D.cyl(.09, .12, .28, 10, M.silver, 1.22, 1.08, -.2, stall, 1.025);
    D.beam([1.22, 1.2, -.2], [1.48, 1.35, -.2], .025, M.silver, stall);
    const shearA = D.box(.34, .025, .055, M.silver, .55, 1.12, .32, stall, 1.015);
    shearA.rotation.y = .45;
    const shearB = D.box(.34, .025, .055, M.silver, .55, 1.13, .32, stall, 1.015);
    shearB.rotation.y = -.45;
    D.torus(.07, .018, M.redDark, .38, 1.12, .4, stall, 5, 16).rotation.x = Math.PI / 2;
    D.torus(.07, .018, M.redDark, .72, 1.12, .24, stall, 5, 16).rotation.x = Math.PI / 2;
    D.tube([[.2, 1.0, .28], [.55, .92, .34], [.9, 1.0, .28]], .018, M.cream, stall, 10);
    const sign = D.box(.62, .82, .08, M.woodLight, 1.6, .55, .35, stall, 1.025);
    sign.rotation.z = -.08;
    D.label('花', .46, .58, 1.6, .57, .4, stall, { color: '#4b4034', fontSize: 135 });
    for (let i = 0; i < 9; i++) {
      const petal = D.sphere(.045, flowerColors[i % flowerColors.length], -1.4 + Math.random() * 3, .02, .5 + Math.random() * .4, stall, 0, 1, .2, .7);
      petal.castShadow = false;
    }
    for (let i = 0; i < 11; i++) {
      const x = -13.35 + (i % 6) * .38;
      const y = 2.45 + Math.floor(i / 6) * .62 + (i % 2) * .12;
      const reflect = D.add(new THREE.CircleGeometry(.07 + (i % 3) * .018, 12), new THREE.MeshBasicMaterial({ color: [0xd25a3f, 0xe28b36, 0x80649d, 0x567fa5][i % 4], transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false }), g);
      reflect.position.set(x, y, -2.935);
      reflect.castShadow = false;
      const stem = D.box(.015, .32, .01, new THREE.MeshBasicMaterial({ color: 0x58734b, transparent: true, opacity: .16, depthWrite: false }), x, y - .2, -2.94, g);
      stem.rotation.z = (i % 2 ? 1 : -1) * .18;
      stem.castShadow = false;
    }
    for (let i = 0; i < 3; i++) {
      const dry = new THREE.Group();
      dry.position.set(-13.5 + i * .7, 4.8, -2.7);
      g.add(dry);
      for (let j = 0; j < 5; j++) {
        const a = j * 2.4;
        D.beam([0, 0, 0], [Math.cos(a) * .16, -.45 - j * .03, Math.sin(a) * .12], .01, M.woodDark, dry);
        D.sphere(.07, j % 2 ? M.gold : M.cream, Math.cos(a) * .16, -.48 - j * .03, Math.sin(a) * .12, dry, 0, 1, .6, 1);
      }
      D.anim.flowerSways.push({ group: dry, phase: i * 1.3, amp: .04 });
    }
  }

  D.builders.push(function () {
    buildBase();
    buildStudio();
  });
})();
