(function () {
  'use strict';

  function buildPlatform() {
    const M = D.mats, W = D.world;
    const platform = new THREE.Group();
    platform.name = '神社高台';
    W.add(platform);
    D.refs.shrinePlatform = platform;
    D.box(18.2, 3.0, 10.0, M.rockDark, 5.7, 1.5, -9.7, platform, 1.008);
    D.box(18.3, .28, 10.1, M.stone, 5.7, 3.08, -9.7, platform);
    for (let x = -3.1; x < 14.6; x += 1.55) {
      for (let z = -14.2; z < -5.0; z += 1.45) {
        const slab = D.box(1.42, .06, 1.3, (Math.round(x + z) % 4) ? M.stone : M.stoneLight, x, 3.25, z, platform);
        slab.castShadow = false;
      }
    }
    for (let row = 0; row < 5; row++) {
      let x = -3.25;
      while (x < 14.7) {
        const w = 1.15 + Math.random() * .75;
        const stone = D.box(Math.min(w, 14.8 - x), .54, .72, (row + Math.floor(x)) % 3 ? M.stoneCool : M.stone, x + Math.min(w, 14.8 - x) / 2, .43 + row * .56, -4.62, platform, 1.018);
        stone.rotation.z = (Math.random() - .5) * .018;
        if (Math.random() > .58) D.sphere(.23, M.moss, x + w * .5, .68 + row * .56, -4.22, platform, 0, 1.5, .16, .7);
        x += w + .035;
      }
    }
    for (let z = -14.3; z < -4.8; z += 1.25) {
      D.box(.68, .55, 1.16, M.stoneCool, -3.38, .43 + Math.floor((z + 14.3) / 1.25) % 5 * .56, z, platform, 1.015);
    }
    for (let i = 0; i < 18; i++) {
      D.sphere(.28 + Math.random() * .2, M.moss, -3.0 + Math.random() * 17.4, 3.32, -5.0 - Math.random() * 9.2, platform, 0, 1.5, .1, 1);
    }

    const steps = new THREE.Group();
    W.add(steps);
    D.refs.steps = steps;
    for (let i = 0; i < 11; i++) {
      const top = .38 + i * .265;
      const z = 1.75 - i * .57;
      D.box(4.05, top - .22, .62, i % 3 ? M.stone : M.stoneLight, 8.5, (top + .22) / 2, z, steps, 1.012);
      D.box(4.12, .08, .64, M.stoneCool, 8.5, top + .02, z, steps);
      if (i % 2 === 0) {
        D.sphere(.18, M.moss, 6.62, top + .08, z + .1, steps, 0, 1.4, .18, .8);
        D.sphere(.16, M.moss, 10.38, top + .08, z - .1, steps, 0, 1.4, .18, .8);
      }
      if (i % 3 === 1) {
        const leaf = D.add(D.leafGeometry('maple'), M.leafOrange, steps);
        leaf.position.set(7.5 + Math.random() * 2, top + .09, z);
        leaf.rotation.x = -Math.PI / 2;
        leaf.scale.setScalar(.16);
      }
    }
    D.box(3.7, .08, 12.4, M.gravel, 8.5, .27, 8.5, W);
    for (let z = 13.8; z > 2.0; z -= 1.15) {
      D.box(3.25, .07, 1.0, (Math.round(z) % 2) ? M.stone : M.stoneLight, 8.5, .32, z, W, 1.012);
    }
  }

  function buildToriiApproach() {
    const M = D.mats, W = D.world;
    const torii = D.torii(8.5, 11.65, 1.0, false, W);
    D.refs.torii = torii;
    const pillar = new THREE.Group();
    pillar.position.set(12.05, .25, 12.0);
    W.add(pillar);
    D.box(.72, 2.75, .62, M.stone, 0, 1.38, 0, pillar, 1.02);
    D.box(.86, .18, .76, M.stoneCool, 0, 2.82, 0, pillar, 1.02);
    D.label('秋日\n神社', .55, 1.55, 0, 1.65, .33, pillar, { color: '#4b463e', fontSize: 88 });

    [7.1, 3.25, -.65, -3.25].forEach((z, row) => {
      [6.35, 10.65].forEach((x, side) => {
        D.stoneLantern(x, z, row === 3 ? .82 : .9, W);
        if (row < 3) {
          for (let i = 0; i < 5; i++) {
            const xx = x + (side ? 1 : -1) * (.4 + i * .13);
            D.beam([xx, .28, z + .3 + i * .08], [xx, .55 + Math.random() * .15, z + .35 + i * .08], .01, M.leafDark, W);
            D.sphere(.055, M.redBright, xx, .6 + Math.random() * .12, z + .35 + i * .08, W, 0, 1, .4, 1);
          }
        }
      });
    });

    [-1, 1].forEach(side => {
      const x = 8.5 + side * 1.72;
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        pts.push([x, 6.2 - Math.sin(t * Math.PI) * .7 + t * .75, 10.7 - t * 15.0]);
      }
      D.tube(pts, .018, M.woodDark, W, 40);
      for (let i = 1; i < 10; i++) {
        const t = i / 10;
        D.paperLantern(x, 6.2 - Math.sin(t * Math.PI) * .7 + t * .75 - .05, 10.7 - t * 15.0, .78, W);
      }
    });
  }

  function buildShrineHall() {
    const M = D.mats, W = D.world;
    const hall = new THREE.Group();
    hall.position.set(8.5, 3.28, -10.65);
    hall.name = '社殿';
    W.add(hall);
    D.refs.shrineHall = hall;
    D.box(6.4, .38, 4.9, M.stone, 0, .19, 0, hall, 1.012);
    D.box(5.9, .22, 4.4, M.woodDark, 0, .48, 0, hall, 1.012);
    for (let i = 0; i < 3; i++) D.box(2.2, .14, .42, M.woodLight, 0, .12 + i * .13, 2.75 - i * .35, hall, 1.015);
    [-2.55, 2.55].forEach(x => {
      [-1.8, 1.8].forEach(z => D.box(.28, 2.75, .28, M.redDark, x, 1.92, z, hall, 1.025));
    });
    D.box(5.2, 2.4, .18, M.woodDark, 0, 1.78, -1.85, hall, 1.012);
    D.box(5.0, 1.15, .12, M.plaster, 0, 2.35, -1.73, hall);
    [-1, 1].forEach(s => {
      D.box(.18, 2.4, 3.6, M.woodDark, s * 2.55, 1.78, 0, hall, 1.012);
      D.box(.12, 1.2, 3.3, M.plaster, s * 2.44, 2.35, 0, hall);
    });
    D.box(5.5, .28, .3, M.redDark, 0, 3.2, 1.8, hall, 1.02);
    D.box(5.5, .24, .3, M.redDark, 0, 3.2, -1.8, hall, 1.02);
    [-1, 1].forEach(s => {
      const door = new THREE.Group();
      door.position.set(s * 1.28, 1.75, 1.78);
      door.rotation.y = s * .42;
      hall.add(door);
      D.box(1.9, 2.25, .1, M.wood, 0, 0, 0, door, 1.015);
      for (let i = -2; i <= 2; i++) D.box(.045, 2.1, .12, M.woodDark, i * .34, 0, .03, door);
      for (let i = -2; i <= 2; i++) D.box(1.8, .045, .12, M.woodDark, 0, i * .39, .03, door);
    });
    D.box(5.8, .18, 4.4, M.woodDark, 0, 3.35, 0, hall, 1.012);

    const roof = D.curvedRoof(6.6, 4.9, 1.75, M.roof, hall);
    roof.position.y = 3.42;
    for (let x = -3.0; x <= 3.0; x += .32) {
      D.beam([x, 5.17, 0], [x, 3.55, 2.95], .035, M.tile, roof);
      D.beam([x, 5.17, 0], [x, 3.55, -2.95], .035, M.tile, roof);
    }
    [-1, 1].forEach(s => {
      D.beam([s * 3.1, 5.18, 0], [s * 3.75, 6.05, 0], .075, M.woodDark, roof, 1.02);
      D.beam([s * 3.1, 5.18, 0], [s * 2.55, 6.08, 0], .075, M.woodDark, roof, 1.02);
    });
    for (let x = -1.8; x <= 1.8; x += 1.2) D.cyl(.09, .09, .7, 8, M.gold, x, 5.36, 0, roof).rotation.z = Math.PI / 2;

    D.tube([[-2.4, 2.95, 2.0], [0, 2.78, 2.12], [2.4, 2.95, 2.0]], .075, M.gold, hall, 28);
    for (let i = -2; i <= 2; i++) {
      const shide = D.box(.18, .42, .025, M.paper, i * .55, 2.62, 2.13, hall);
      shide.rotation.z = i % 2 ? .16 : -.16;
      D.anim.papers.push({ mesh: shide, base: shide.rotation.z, phase: i, amp: .07 });
    }
    D.sphere(.17, M.gold, 0, 2.55, 2.16, hall, 1.03);
    D.tube([[0, 2.45, 2.18], [0, 1.95, 2.28], [.18, 1.55, 2.32], [0, 1.18, 2.35]], .035, M.redBright, hall, 24);
    D.tube([[0, 2.45, 2.18], [0, 1.95, 2.28], [-.18, 1.55, 2.32], [0, 1.18, 2.35]], .035, M.cream, hall, 24);
    D.box(1.45, .78, .72, M.woodDark, 0, .91, 1.1, hall, 1.025);
    D.box(1.55, .12, .82, M.woodLight, 0, 1.34, 1.1, hall, 1.02);
    for (let i = -3; i <= 3; i++) D.box(.08, .55, .05, M.wood, i * .18, .94, 1.48, hall);

    const mirror = D.add(new THREE.CylinderGeometry(.38, .38, .06, 28), D.toon(0xd7e3df, { emissive: 0x8fa9a5, emissiveIntensity: .18 }), hall);
    mirror.rotation.x = Math.PI / 2;
    mirror.position.set(0, 2.05, -1.58);
    D.torus(.42, .04, M.gold, 0, 2.05, -1.52, hall, 6, 32);
    D.box(1.2, .12, .55, M.woodDark, 0, 1.1, -.9, hall);
    [-.4, 0, .4].forEach(x => {
      D.cyl(.11, .09, .18, 10, M.cream, x, 1.25, -.9, hall, 1.025);
      D.beam([x, 1.33, -.9], [x + .12, 1.8, -.9], .018, M.paper, hall);
    });
    D.sprite(0xffd58b, 2.2, 0, 2.3, .2, hall, .16);

    function komainu(x, flip) {
      const k = new THREE.Group();
      k.position.set(x, 3.3, -7.55);
      k.rotation.y = flip;
      W.add(k);
      D.box(.9, .25, .75, M.stone, 0, .13, 0, k, 1.025);
      D.sphere(.38, M.stoneLight, 0, .62, 0, k, 1.03, .9, 1.1, .85);
      D.sphere(.3, M.stoneLight, 0, 1.08, .12, k, 1.03, 1, .95, .9);
      D.sphere(.16, M.stone, 0, 1.02, .36, k, 1.02, 1.1, .6, .8);
      [-1, 1].forEach(s => {
        D.sphere(.1, M.stone, s * .15, .42, .24, k, 1.025, .8, 1.3, .8);
        D.sphere(.025, M.black, s * .11, 1.13, .37, k);
        const ear = D.add(new THREE.ConeGeometry(.09, .18, 4), M.stoneLight, k, 1.02);
        ear.position.set(s * .17, 1.35, .08);
      });
      D.sphere(.26, M.moss, .25, .2, .15, k, 0, 1.2, .2, .9);
      return k;
    }
    komainu(6.0, .25);
    komainu(11.0, -.25);

    const ema = new THREE.Group();
    ema.position.set(13.6, 3.28, -7.2);
    ema.rotation.y = -.18;
    W.add(ema);
    [-1, 1].forEach(s => D.box(.12, 2.25, .12, M.woodDark, s * 1.18, 1.13, 0, ema, 1.02));
    D.box(2.7, .12, .14, M.wood, 0, 2.2, 0, ema);
    D.box(2.7, .1, .14, M.wood, 0, 1.25, 0, ema);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 5; i++) {
        const pivot = new THREE.Group();
        pivot.position.set(-.95 + i * .48, 1.9 - row * .8, .08);
        ema.add(pivot);
        D.tube([[0, 0, 0], [0, -.18, 0]], .008, M.woodDark, pivot, 4);
        const plaque = D.add(new THREE.CylinderGeometry(.23, .23, .055, 5), M.woodLight, pivot, 1.015);
        plaque.rotation.x = Math.PI / 2;
        plaque.position.y = -.42;
        plaque.scale.y = 1.25;
        if ((i + row) % 2 === 0) D.label('☆', .22, .22, 0, -.42, .04, pivot, { color: '#7b3c2f', fontSize: 150 });
        D.anim.papers.push({ mesh: pivot, base: 0, phase: i + row * 2, amp: .06, group: true });
      }
    }

    const omikuji = new THREE.Group();
    omikuji.position.set(12.7, 3.28, -11.0);
    W.add(omikuji);
    [-1, 1].forEach(s => D.box(.1, 2.35, .1, M.woodDark, s * 1.25, 1.18, 0, omikuji));
    D.tube([[-1.3, 2.3, 0], [0, 2.05, 0], [1.3, 2.3, 0]], .018, M.woodDark, omikuji, 20);
    for (let i = 0; i < 14; i++) {
      const x = -1.1 + i * .17;
      const y = 2.12 + Math.abs(x) * .12;
      const paper = D.box(.09, .38 + Math.random() * .12, .025, M.paper, x, y - .23, 0, omikuji);
      paper.rotation.z = (Math.random() - .5) * .22;
      D.anim.papers.push({ mesh: paper, base: paper.rotation.z, phase: i * .7, amp: .06 });
    }

    for (let i = 0; i < 8; i++) {
      const x = 11.3 + (i % 2) * .68;
      const z = -12.2 - Math.floor(i / 2) * .55;
      const barrel = D.cyl(.31, .34, .52, 12, i % 3 ? M.woodLight : M.cream, x, 3.56, z, W, 1.025);
      D.torus(.32, .025, M.woodDark, x, 3.7, z, W, 5, 20).rotation.x = Math.PI / 2;
      D.torus(.32, .025, M.woodDark, x, 3.42, z, W, 5, 20).rotation.x = Math.PI / 2;
      D.label(i % 2 ? '酒' : '奉納', .28, .28, x, 3.57, z + .33, W, { color: i % 2 ? '#7b3d2e' : '#4b463d', fontSize: 110 });
    }
  }

  function buildHandwash() {
    const M = D.mats, W = D.world;
    const pav = new THREE.Group();
    pav.position.set(2.0, 3.28, -7.15);
    W.add(pav);
    D.refs.handwash = pav;
    [-1.25, 1.25].forEach(x => [-1.0, 1.0].forEach(z => D.box(.16, 2.25, .16, M.woodDark, x, 1.13, z, pav, 1.025)));
    D.box(2.9, .16, 2.4, M.woodDark, 0, 2.25, 0, pav, 1.012);
    const roof = D.curvedRoof(3.35, 2.75, .72, M.roof, pav);
    roof.position.y = 2.35;
    D.box(2.25, .62, 1.25, M.stone, 0, .55, .1, pav, 1.025);
    D.box(2.0, .08, 1.05, M.water, 0, .89, .1, pav);
    D.box(2.35, .14, 1.35, M.stoneLight, 0, .92, .1, pav, 1.015);
    D.box(1.95, .05, 1.0, M.water, 0, 1.0, .1, pav);
    for (let i = 0; i < 9; i++) {
      const x = -.8 + Math.random() * 1.6;
      const z = -.3 + Math.random() * .8;
      if (i % 3 === 0) {
        const leaf = D.add(D.leafGeometry('maple'), M.leafRed, pav);
        leaf.position.set(x, 1.04, z);
        leaf.rotation.x = -Math.PI / 2;
      } else D.sphere(.07, i % 2 ? M.pink : M.cream, x, 1.06, z, pav, 0, 1, .3, 1);
    }
    D.beam([-.9, 1.25, -.45], [.9, 1.25, -.45], .055, M.bamboo, pav);
    D.beam([.7, 1.25, -.45], [.7, 1.65, -.45], .06, M.bamboo, pav);
    D.beam([.7, 1.65, -.45], [.7, 1.65, .35], .075, M.bamboo, pav);
    const stream = D.cyl(.025, .04, .65, 7, D.toon(0xb2ebe6, { transparent: true, opacity: .72 }), .7, 1.32, .35, pav);
    stream.castShadow = false;
    D.refs.handwashStream = stream;
    for (let i = 0; i < 4; i++) {
      D.beam([-.7 + i * .42, 1.06, .55], [-.55 + i * .42, 1.13, .82], .022, M.bamboo, pav);
    }
    const overflow = D.plane(.38, 2.9, D.toon(0x9adfe0, { transparent: true, opacity: .58, side: THREE.DoubleSide }), 1.0, 1.72, 1.02, pav);
    overflow.castShadow = false;
    D.refs.handwashOverflow = overflow;
    const channel = new THREE.Group();
    channel.position.set(3.25, 3.34, -5.45);
    channel.rotation.y = -.18;
    W.add(channel);
    D.box(.72, .12, 1.9, M.stoneCool, 0, 0, 0, channel, 1.015);
    D.box(.42, .04, 1.82, M.water, 0, .08, 0, channel);
    [-1, 1].forEach(s => D.box(.12, .18, 1.95, M.stone, s * .4, .06, 0, channel, 1.015));
  }

  function buildGinkgo() {
    const M = D.mats, W = D.world;
    const ginkgo = D.makeTree('ginkgo', -.15, -6.35, 1.12, W);
    ginkgo.position.y = 3.28;
    D.refs.ginkgo = ginkgo;
    D.torus(.54, .055, M.gold, .18, 5.0, -6.25, W, 6, 32).rotation.x = Math.PI / 2;
    for (let i = -2; i <= 2; i++) {
      const shide = D.box(.14, .4, .025, M.paper, .18 + i * .2, 4.7, -5.75, W);
      shide.rotation.z = i % 2 ? .16 : -.16;
      D.anim.papers.push({ mesh: shide, base: shide.rotation.z, phase: i, amp: .06 });
    }
    const roots = [
      [[-.1, 3.4, -5.9], [-.4, 2.8, -4.95], [-1.0, 2.0, -4.55], [-1.7, .7, -4.35]],
      [[.1, 3.4, -5.9], [.8, 2.7, -4.9], [1.5, 1.8, -4.5], [2.2, .4, -4.25]],
      [[-.2, 3.3, -6.0], [-1.2, 2.8, -5.0], [-2.1, 2.0, -4.6]],
      [[.2, 3.3, -6.0], [1.3, 2.6, -5.2], [2.4, 1.9, -4.8]]
    ];
    roots.forEach(p => D.tube(p, .11, M.woodDark, W, 24));
    const mini = new THREE.Group();
    mini.position.set(1.35, 3.28, -5.25);
    W.add(mini);
    D.box(.85, .75, .7, M.stone, 0, .38, 0, mini, 1.025);
    const mroof = D.curvedRoof(1.2, .95, .42, M.stoneCool, mini);
    mroof.position.y = .78;
    D.box(.36, .42, .04, M.woodDark, 0, .4, .37, mini);
    D.label('○', .22, .22, 0, .42, .4, mini, { color: '#d8c79d', fontSize: 120 });

    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * 3.1;
      const leaf = D.add(D.leafGeometry('ginkgo'), i % 4 ? M.leafGold : M.leafYellow, W);
      leaf.position.set(-.15 + Math.cos(a) * rr, 3.34, -6.35 + Math.sin(a) * rr);
      leaf.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      leaf.scale.setScalar(.16 + Math.random() * .1);
      leaf.castShadow = false;
    }
  }

  function buildInari() {
    const M = D.mats, W = D.world;
    const path = new THREE.Group();
    path.position.set(1.6, 0, 1.0);
    W.add(path);
    D.refs.inari = path;
    const toriiPos = [[11.95, -11.95], [12.55, -12.75], [13.0, -13.5]];
    toriiPos.forEach((p, i) => {
      const gate = D.torii(p[0], p[1], .46 + i * .02, true, path);
      gate.rotation.y = 2.55;
    });
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = 11.6 + t * 1.55;
      const z = -11.55 - t * 2.6;
      const flag = new THREE.Group();
      flag.position.set(x + .42, 3.3, z);
      path.add(flag);
      D.beam([0, 0, 0], [0, 1.15, 0], .018, M.woodDark, flag);
      const cloth = D.plane(.32, .48, M.redBright, .16, .88, 0, flag);
      cloth.material.side = THREE.DoubleSide;
      D.anim.flags.push({ mesh: cloth, phase: i * .7, amp: .12 });
    }
    const shrine = new THREE.Group();
    shrine.position.set(13.0, 3.28, -14.0);
    path.add(shrine);
    D.box(1.45, .85, 1.15, M.redDark, 0, .43, 0, shrine, 1.025);
    D.box(1.15, .58, .06, M.woodDark, 0, .45, .6, shrine);
    const roof = D.curvedRoof(1.9, 1.55, .58, M.roof, shrine);
    roof.position.y = .9;
    for (let i = 0; i < 6; i++) {
      const x = 12.45 + (i % 3) * .42;
      const z = -13.45 - Math.floor(i / 3) * .38;
      D.sphere(.11, M.fox, x, 3.43, z, path, 1.025, .8, 1.2, .75);
      D.sphere(.085, M.fox, x, 3.59, z + .04, path, 1.025, .9, .9, .9);
      [-1, 1].forEach(s => {
        const ear = D.add(new THREE.ConeGeometry(.04, .11, 4), M.fox, path, 1.02);
        ear.position.set(x + s * .05, 3.69, z + .04);
      });
      D.box(.13, .1, .03, M.red, x, 3.49, z + .12, path);
    }
    D.cyl(.08, .08, .12, 10, M.cream, 12.3, 3.4, -13.1, path);
    D.cyl(.08, .08, .12, 10, M.cream, 13.65, 3.4, -13.1, path);

    function fox(x, z, flip) {
      const f = new THREE.Group();
      f.position.set(x, 3.3, z);
      f.rotation.y = flip;
      path.add(f);
      D.sphere(.25, M.fox, 0, .32, 0, f, 1.025, .85, 1.0, 1.25);
      D.sphere(.2, M.fox, 0, .65, .18, f, 1.025, 1, .9, .95);
      D.sphere(.12, M.fox, 0, .59, .36, f, 1.02, 1, .7, 1);
      [-1, 1].forEach(s => {
        const ear = D.add(new THREE.ConeGeometry(.08, .2, 4), M.fox, f, 1.02);
        ear.position.set(s * .11, .84, .16);
        D.sphere(.018, M.black, s * .07, .68, .35, f);
      });
      D.tube([[0, .35, -.2], [.35, .4, -.55], [.5, .7, -.62]], .09, M.fox, f, 14);
      D.box(.28, .12, .04, M.red, 0, .47, .29, f);
      return f;
    }
    fox(12.35, -13.25, .2);
    fox(13.55, -13.25, -.2);
    D.refs.inariFox = fox(12.8, -12.75, 0);
    D.refs.inariFoxBase = D.refs.inariFox.position.clone();
  }

  function buildForests() {
    const M = D.mats, W = D.world;
    for (let i = 0; i < 4; i++) {
      D.makeTree('cedar', 1.8 + i * 1.75, -14.25 + (i % 2) * .25, .68 + (i % 3) * .08, W);
    }
    for (let i = 0; i < 8; i++) {
      D.makeTree('bamboo', -13.8 + i * 1.15, -14.0 + (i % 2) * .35, .66 + (i % 3) * .06, W);
    }
    D.makeTree('persimmon', -3.15, -10.6, .9, W);
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.cloud, color: 0xe9f0e7, transparent: true, opacity: .11, depthWrite: false }));
      s.position.set(-11 + i * 3.8, 5.5 + (i % 3), -16.5 - (i % 2) * 2);
      s.scale.set(10, 4, 1);
      W.add(s);
    }
  }

  D.builders.push(function () {
    buildPlatform();
    buildToriiApproach();
    buildShrineHall();
    buildHandwash();
    buildGinkgo();
    buildInari();
    buildForests();
  });
})();
