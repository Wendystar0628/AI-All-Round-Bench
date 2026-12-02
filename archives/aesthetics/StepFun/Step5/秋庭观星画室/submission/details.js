(function () {
  'use strict';

  function buildPaths() {
    const W = D.world, M = D.mats;
    const gatePath = [[-11.45, 12.0], [-11.2, 10.7], [-10.9, 9.2], [-10.5, 7.7], [-10.1, 6.2], [-9.8, 4.8], [-9.6, 3.4], [-9.45, 1.9], [-9.4, .6]];
    gatePath.forEach((p, i) => D.pathStone(p[0], p[1], i < 4 ? 1.18 : .95, W));
    const branch = [[-9.4, .7], [-8.2, 1.5], [-6.8, 2.2], [-5.2, 2.8], [-3.6, 3.3], [-1.9, 3.7], [.2, 3.9], [2.0, 3.2], [3.0, 1.8], [4.1, .7], [5.4, .1], [6.7, .4], [8.4, 1.8]];
    branch.forEach((p, i) => D.pathStone(p[0], p[1], .82 + (i % 3) * .08, W));
    for (let i = 0; i < 5; i++) {
      const lime = new THREE.Group();
      lime.position.set(-4.7 + i * .82, .62, 6.0 + i * .18);
      W.add(lime);
      D.cyl(.38, .38, .08, 20, M.lime, 0, 0, 0, lime, 1.025);
      D.cyl(.31, .31, .085, 20, M.limeLight, 0, .005, 0, lime);
      for (let j = 0; j < 6; j++) {
        const a = j / 6 * Math.PI * 2;
        const line = D.box(.015, .01, .55, M.cream, Math.sin(a) * .15, .05, Math.cos(a) * .15, lime);
        line.rotation.y = a;
      }
    }
  }

  function buildAtmosphere() {
    const W = D.world;
    D.refs.sunBeams = [];
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Vector3(-11 + i * 3.2, 19, -13 + i * 1.4);
      const b = new THREE.Vector3(1.5 + i * 2.1, .35, 2.8 + i * 1.2);
      const dir = b.clone().sub(a);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: .018, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.12, 1.15 + i * .15, dir.length(), 18, 1, true), mat);
      beam.position.copy(a).add(b).multiplyScalar(.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      beam.castShadow = false;
      beam.renderOrder = 2;
      W.add(beam);
      D.refs.sunBeams.push(beam);
    }
    function puff(x, y, z, size, phase, kind, parent) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: Tex.glow,
        color: kind === 'smoke' ? 0xb9b2a3 : 0xfff8e8,
        transparent: true,
        opacity: .18,
        depthWrite: false
      }));
      s.position.set(x, y, z);
      s.scale.set(size, size, 1);
      (parent || W).add(s);
      D.anim.steam.push({ sprite: s, base: new THREE.Vector3(x, y, z), phase: phase, size: size, kind: kind || 'steam' });
    }
    for (let i = 0; i < 7; i++) puff(-6.17, 2.27, -5.2, .22 + i * .025, i / 7, 'steam', D.refs.studio);
    for (let i = 0; i < 7; i++) puff(-4.72, 2.5, -7.25, .24 + i * .025, i / 7 + .2, 'steam', D.refs.studio);
    for (let i = 0; i < 9; i++) puff(2.1, .65, -3.0, .26 + i * .035, i / 9, 'smoke', W);

    for (let i = 0; i < 12; i++) {
      const s = D.sprite(0xa8e8ff, .06 + Math.random() * .05, -9.8 + Math.random() * 1.5, 2.4 + Math.random() * 1.7, -7.8 + Math.random() * 1.4, D.refs.studio, .65);
      D.anim.fireflies.push({ sprite: s, base: s.position.clone(), phase: Math.random() * 6.28, speed: .2 + Math.random() * .25 });
    }
  }

  function buildFallingLeaves() {
    const W = D.world, M = D.mats;
    const mapleGeo = D.leafGeometry('maple');
    const ginkgoGeo = D.leafGeometry('ginkgo');
    const mapleMat = D.toon(0xffffff, { side: THREE.DoubleSide, vertexColors: false });
    const ginkgoMat = D.toon(0xffffff, { side: THREE.DoubleSide, vertexColors: false });
    const maple = new THREE.InstancedMesh(mapleGeo, mapleMat, 58);
    const ginkgo = new THREE.InstancedMesh(ginkgoGeo, ginkgoMat, 52);
    maple.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ginkgo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    maple.castShadow = false;
    ginkgo.castShadow = false;
    maple.frustumCulled = false;
    ginkgo.frustumCulled = false;
    W.add(maple, ginkgo);
    const data = [];
    const palette = [new THREE.Color(0xb83f2f), new THREE.Color(0xd66a32), new THREE.Color(0xe0a13e), new THREE.Color(0xe7c254)];
    function makeData(count, type) {
      const arr = [];
      for (let i = 0; i < count; i++) {
        const source = type === 'maple'
          ? [[-13.7, 7.9], [13.8, 12.6], [14.0, 2.7], [-5.6, 3.4]][i % 4]
          : [[-.15, -6.35]];
        arr.push({
          type: type,
          source: source,
          offset: Math.random() * 18,
          speed: .32 + Math.random() * .22,
          drift: 1.0 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
          spin: .5 + Math.random() * 1.3,
          scale: .15 + Math.random() * .12,
          color: palette[(i + (type === 'ginkgo' ? 2 : 0)) % palette.length]
        });
      }
      return arr;
    }
    data.push(...makeData(58, 'maple'), ...makeData(52, 'ginkgo'));
    data.forEach((d, i) => {
      const mesh = i < 58 ? maple : ginkgo;
      mesh.setColorAt(i < 58 ? i : i - 58, d.color);
    });
    maple.instanceColor.needsUpdate = true;
    ginkgo.instanceColor.needsUpdate = true;
    D.refs.fallingLeaves = { maple: maple, ginkgo: ginkgo, data: data };
  }

  function sparrow(x, y, z, phase, parent) {
    const M = D.mats;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    (parent || D.world).add(g);
    D.sphere(.13, D.toon(0x8b7358), 0, .12, 0, g, 1.03, 1.25, .85, .8);
    D.sphere(.1, D.toon(0xa38a68), .12, .24, 0, g, 1.03);
    D.sphere(.025, M.black, .18, .26, .065, g);
    const beak = D.add(new THREE.ConeGeometry(.028, .09, 4), M.gold, g);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(.23, .23, 0);
    const wings = [];
    [-1, 1].forEach(s => {
      const w = D.sphere(.12, D.toon(0x6f5b47), -.02, .14, s * .1, g, 0, 1.2, .25, .65);
      wings.push(w);
    });
    D.beam([-.12, .1, 0], [-.25, .08, 0], .025, D.toon(0x6f5b47), g);
    g.updateWorldMatrix(true, false);
    D.anim.birds.push({ group: g, base: new THREE.Vector3(x, y, z), baseWorld: g.getWorldPosition(new THREE.Vector3()), phase: phase, wings: wings });
    return g;
  }

  function buildBirds() {
    const W = D.world, M = D.mats;
    sparrow(8.5, 6.35, 11.65, .2, W);
    sparrow(10.65, 2.95, 3.25, 1.7, W);
    sparrow(6.35, 2.95, -.65, 3.1, W);
    sparrow(.9, 2.55, 0, 4.2, D.refs.handwash);
    sparrow(-3.55, 5.6, -2.45, 5.3, D.refs.studio);

    const crow = new THREE.Group();
    W.add(crow);
    D.refs.crow = crow;
    D.sphere(.18, M.black, 0, 0, 0, crow, 1.02, 1.8, .55, .65);
    D.sphere(.11, M.black, .3, .06, 0, crow, 1.02);
    D.beam([.38, .06, 0], [.55, .04, 0], .025, M.black, crow);
    [-1, 1].forEach(s => {
      const wing = D.box(.55, .035, .22, M.black, -.05, .04, s * .27, crow);
      wing.rotation.x = s * .25;
    });
    D.box(.28, .03, .16, M.black, -.38, 0, 0, crow);
    crow.visible = false;
  }

  function buildGroundDetails() {
    const W = D.world, M = D.mats;
    for (let i = 0; i < 70; i++) {
      const x = -14 + Math.random() * 28;
      const z = -13 + Math.random() * 27;
      if ((x > -5 && z < -4) || (x > -14.5 && x < -3.5 && z < -1.5)) continue;
      if (x * x + (z - 10.6) * (z - 10.6) < 37) continue;
      if (x > -10.4 && x < -4.1 && z > 2.8 && z < 7.9) continue;
      const leaf = D.add(D.leafGeometry(i % 3 ? 'maple' : 'ginkgo'), i % 3 ? (i % 2 ? M.leafOrange : M.leafRed) : M.leafGold, W);
      leaf.position.set(x, .3, z);
      leaf.rotation.set(-Math.PI / 2 + (Math.random() - .5) * .15, 0, Math.random() * 6.28);
      leaf.scale.setScalar(.14 + Math.random() * .1);
      leaf.castShadow = false;
    }
    for (let i = 0; i < 6; i++) {
      const x = -2.8 + i * 1.1;
      const z = -3.8 - (i % 2) * .3;
      D.stone(x, .34, z, .28, .12, .22, M.stone, W);
    }
  }

  D.builders.push(function () {
    buildPaths();
    buildAtmosphere();
    buildFallingLeaves();
    buildBirds();
    buildGroundDetails();
  });
})();
