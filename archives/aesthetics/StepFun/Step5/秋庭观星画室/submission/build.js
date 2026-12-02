(function () {
  'use strict';

  // Fixed seed keeps the hand-built scatter and every animation phase reproducible.
  let randomSeed = 0x9e3779b9;
  Math.random = function () {
    randomSeed = (randomSeed + 0x6D2B79F5) | 0;
    let t = Math.imul(randomSeed ^ (randomSeed >>> 15), 1 | randomSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const D = window.D = {
    scene: null,
    world: null,
    mats: {},
    anim: {
      trees: [], foliage: [], lanterns: [], pinwheels: [], flags: [], papers: [],
      steam: [], smoke: [], fish: [], birds: [], clouds: [], ripples: [], floatingLeaves: [],
      fireflies: [], planets: [], projections: [], spouts: [], fans: [], pendulums: [],
      chimes: [], flowerSways: [], pampas: [], butterflies: [], goldfish: [], caustics: []
    },
    refs: {},
    builders: []
  };

  D.toon = function (color, extra) {
    return new THREE.MeshToonMaterial(Object.assign({
      color: color,
      gradientMap: Tex.toon
    }, extra || {}));
  };

  D.basic = function (color, extra) {
    return new THREE.MeshBasicMaterial(Object.assign({ color: color }, extra || {}));
  };

  D.glowMat = function (color, opacity) {
    return new THREE.SpriteMaterial({
      map: Tex.glow,
      color: color,
      transparent: true,
      opacity: opacity == null ? .55 : opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
  };

  D.outlineMat = new THREE.MeshBasicMaterial({
    color: 0x302d3b,
    side: THREE.BackSide,
    transparent: true,
    opacity: .72
  });

  D.add = function (geometry, material, parent, outline) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    (parent || D.world).add(m);
    if (outline) {
      const o = new THREE.Mesh(geometry, D.outlineMat);
      const s = typeof outline === 'number' ? outline : 1.028;
      o.scale.setScalar(s);
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = -1;
      m.add(o);
    }
    return m;
  };

  D.box = function (w, h, d, mat, x, y, z, parent, outline) {
    const m = D.add(new THREE.BoxGeometry(w, h, d), mat, parent, outline);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  };

  D.cyl = function (rt, rb, h, seg, mat, x, y, z, parent, outline) {
    const m = D.add(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat, parent, outline);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  };

  D.sphere = function (r, mat, x, y, z, parent, outline, sx, sy, sz) {
    const m = D.add(new THREE.SphereGeometry(r, 14, 10), mat, parent, outline);
    m.position.set(x || 0, y || 0, z || 0);
    if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
    return m;
  };

  D.foliageGeometries = [0, 1, 2].map(seed => {
    const g = new THREE.SphereGeometry(1, 16, 12);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = Math.sin(v.x * 7.1 + seed * 2.3) * Math.sin(v.y * 8.7 - seed) * Math.cos(v.z * 6.4 + seed * 1.7);
      const broad = Math.sin(v.x * 3.2 + v.z * 4.1 + seed) * .035;
      v.multiplyScalar(1 + n * .075 + broad);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });

  D.foliage = function (r, mat, x, y, z, parent, outline, sx, sy, sz) {
    const m = D.add(D.foliageGeometries[Math.floor(Math.random() * D.foliageGeometries.length)], mat, parent, outline);
    m.position.set(x || 0, y || 0, z || 0);
    if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
    return m;
  };

  D.ico = function (r, mat, x, y, z, parent, outline, detail) {
    const m = D.add(new THREE.IcosahedronGeometry(r, detail || 1), mat, parent, outline);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  };

  D.torus = function (r, tube, mat, x, y, z, parent, radial, tubular, arc) {
    const m = D.add(new THREE.TorusGeometry(r, tube, radial || 8, tubular || 40, arc == null ? Math.PI * 2 : arc), mat, parent);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  };

  D.plane = function (w, h, mat, x, y, z, parent) {
    const m = D.add(new THREE.PlaneGeometry(w, h), mat, parent);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = false;
    return m;
  };

  D.beam = function (a, b, r, mat, parent, outline) {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = vb.clone().sub(va);
    const m = D.add(new THREE.CylinderGeometry(r * .86, r, dir.length(), 8), mat, parent, outline);
    m.position.copy(va).add(vb).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  };

  D.tube = function (points, r, mat, parent, segments) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    return D.add(new THREE.TubeGeometry(curve, segments || 32, r, 6, false), mat, parent);
  };

  D.sprite = function (color, size, x, y, z, parent, opacity) {
    const s = new THREE.Sprite(D.glowMat(color, opacity));
    s.position.set(x || 0, y || 0, z || 0);
    s.scale.set(size, size, 1);
    (parent || D.world).add(s);
    return s;
  };

  D.labelTexture = function (text, opts) {
    opts = opts || {};
    const c = document.createElement('canvas');
    c.width = opts.width || 512;
    c.height = opts.height || 256;
    const x = c.getContext('2d');
    if (opts.background) {
      x.fillStyle = opts.background;
      x.fillRect(0, 0, c.width, c.height);
      if (opts.border) {
        x.strokeStyle = opts.border;
        x.lineWidth = 8;
        x.strokeRect(8, 8, c.width - 16, c.height - 16);
      }
    }
    x.fillStyle = opts.color || '#3c332d';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `${opts.weight || 600} ${opts.fontSize || 92}px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Songti SC", serif`;
    const lines = String(text).split('\n');
    const lh = (opts.fontSize || 92) * 1.18;
    lines.forEach((line, i) => x.fillText(line, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * lh));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };

  D.label = function (text, w, h, x, y, z, parent, opts) {
    opts = opts || {};
    const mat = new THREE.MeshBasicMaterial({
      map: D.labelTexture(text, opts),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: opts.opacity == null ? 1 : opts.opacity
    });
    return D.plane(w, h, mat, x, y, z, parent);
  };

  D.leafGeometry = function (type) {
    const s = new THREE.Shape();
    if (type === 'maple') {
      s.moveTo(0, -.55);
      s.lineTo(.12, -.22); s.lineTo(.38, -.36); s.lineTo(.31, -.08);
      s.lineTo(.58, .02); s.lineTo(.3, .16); s.lineTo(.36, .4);
      s.lineTo(.1, .31); s.lineTo(0, .62); s.lineTo(-.1, .31);
      s.lineTo(-.36, .4); s.lineTo(-.3, .16); s.lineTo(-.58, .02);
      s.lineTo(-.31, -.08); s.lineTo(-.38, -.36); s.lineTo(-.12, -.22);
    } else {
      s.moveTo(0, -.35);
      s.bezierCurveTo(-.12, -.05, -.52, .12, -.46, .38);
      s.bezierCurveTo(-.28, .62, -.05, .48, 0, .36);
      s.bezierCurveTo(.05, .48, .28, .62, .46, .38);
      s.bezierCurveTo(.52, .12, .12, -.05, 0, -.35);
    }
    s.closePath();
    const g = new THREE.ShapeGeometry(s, 8);
    g.computeVertexNormals();
    return g;
  };

  D.makeMaterials = function () {
    const M = D.mats;
    M.earth = D.toon(0x6f5140);
    M.soil = D.toon(0x87654b);
    M.humus = D.toon(0x514839);
    M.rock = D.toon(0x737784);
    M.rockDark = D.toon(0x565c68);
    M.stone = D.toon(0x8e938f);
    M.stoneLight = D.toon(0xb0b1a5);
    M.stoneCool = D.toon(0x78838a);
    M.moss = D.toon(0x809452, { map: Tex.moss });
    M.mossLight = D.toon(0x9ca963);
    M.mossDark = D.toon(0x526b42);
    M.sand = D.toon(0xf0e5c9, { map: Tex.sand });
    M.gravel = D.toon(0xb9ad91);
    M.wood = D.toon(0x6d4935, { map: Tex.wood });
    M.woodDark = D.toon(0x3f302c, { map: Tex.wood });
    M.woodLight = D.toon(0xa77950, { map: Tex.wood });
    M.woodWarm = D.toon(0x8d5d3e);
    M.plaster = D.toon(0xe7dcc0, { map: Tex.paper });
    M.paper = D.toon(0xf5ecd3, { map: Tex.paper, side: THREE.DoubleSide });
    M.paperGlow = D.toon(0xffe6ad, { map: Tex.paper, emissive: 0xe8a64e, emissiveIntensity: .25, side: THREE.DoubleSide });
    M.roof = D.toon(0x4a505b, { map: Tex.roof });
    M.roofEdge = D.toon(0x363d48);
    M.tile = D.toon(0x59616c);
    M.red = D.toon(0xb94734);
    M.redBright = D.toon(0xd25a3f);
    M.redDark = D.toon(0x79362e);
    M.black = D.toon(0x272a31);
    M.gold = D.toon(0xd8aa4f);
    M.goldLight = D.toon(0xf0cf78);
    M.brass = D.toon(0xc59a48, { emissive: 0x6d4817, emissiveIntensity: .12 });
    M.silver = D.toon(0xbac8cc, { emissive: 0x526571, emissiveIntensity: .08 });
    M.iron = D.toon(0x3c4147);
    M.tatami = D.toon(0xb7b97e, { map: Tex.tatami });
    M.tatamiEdge = D.toon(0x4c5940);
    M.leafRed = D.toon(0xb83f2f, { side: THREE.DoubleSide });
    M.leafOrange = D.toon(0xd66a32, { side: THREE.DoubleSide });
    M.leafGold = D.toon(0xe0b84e, { side: THREE.DoubleSide });
    M.leafYellow = D.toon(0xf0cf67, { side: THREE.DoubleSide });
    M.leafGreen = D.toon(0x6f8e4c, { side: THREE.DoubleSide });
    M.leafDark = D.toon(0x466844, { side: THREE.DoubleSide });
    M.foliageRed = D.toon(0xb83f2f, { map: Tex.foliage });
    M.foliageOrange = D.toon(0xd66a32, { map: Tex.foliage });
    M.foliageGold = D.toon(0xe0b84e, { map: Tex.foliage });
    M.foliageYellow = D.toon(0xf0cf67, { map: Tex.foliage });
    M.foliageGreen = D.toon(0x6f8e4c, { map: Tex.foliage });
    M.foliageDark = D.toon(0x466844, { map: Tex.foliage });
    M.bamboo = D.toon(0x7d9252);
    M.bambooDark = D.toon(0x506d3d);
    M.cedar = D.toon(0x3f624e);
    M.cedarLight = D.toon(0x56785a);
    M.cream = D.toon(0xeee2c2);
    M.white = D.toon(0xf3eee1);
    M.pink = D.toon(0xd98b9d);
    M.purple = D.toon(0x80649d);
    M.blue = D.toon(0x567fa5);
    M.orange = D.toon(0xe28b36);
    M.water = D.toon(0x59b9c7, { transparent: true, opacity: .72, side: THREE.DoubleSide });
    M.waterSide = new THREE.MeshBasicMaterial({ map: Tex.waterSide, transparent: true, opacity: .86, side: THREE.DoubleSide });
    M.glass = D.toon(0xb8d9d8, { transparent: true, opacity: .26, side: THREE.DoubleSide, depthWrite: false });
    M.glowBlue = D.basic(0x89dcff, { transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false });
    M.glowGold = D.basic(0xffdc8b, { transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false });
    M.crust = D.toon(0xd79a4d);
    M.crustLight = D.toon(0xefbd6b);
    M.crustDark = D.toon(0xa96c35);
    M.lime = D.toon(0x9fbd4f, { side: THREE.DoubleSide });
    M.limeLight = D.toon(0xd6e58a, { side: THREE.DoubleSide });
    M.blueberry = D.toon(0x4b527d);
    M.koiWhite = D.toon(0xf1e6d0);
    M.koiRed = D.toon(0xd85838);
    M.koiGold = D.toon(0xe7ad45);
    M.fox = D.toon(0xe9e5d8);
  };

  D.init = function () {
    D.scene = new THREE.Scene();
    D.scene.fog = new THREE.FogExp2(0xd7e5e5, .0065);
    D.world = new THREE.Group();
    D.world.name = '秋庭观星画室';
    D.scene.add(D.world);
    D.makeMaterials();

    const hemi = new THREE.HemisphereLight(0xd8efff, 0x6b5b72, 1.65);
    D.scene.add(hemi);
    D.refs.hemi = hemi;

    const sun = new THREE.DirectionalLight(0xffd39a, 3.15);
    sun.position.set(-16, 28, -20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 26;
    sun.shadow.camera.bottom = -26;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -.0005;
    sun.shadow.normalBias = .035;
    D.scene.add(sun);
    D.refs.sun = sun;

    const fill = new THREE.DirectionalLight(0xb8d7ff, .72);
    fill.position.set(18, 14, 22);
    D.scene.add(fill);
    D.refs.fill = fill;

    const shadow = D.plane(58, 58, new THREE.MeshBasicMaterial({ map: Tex.shadow, transparent: true, depthWrite: false }), 0, -3.95, 0, D.world);
    shadow.rotation.x = -Math.PI / 2;
    shadow.castShadow = false;
    shadow.receiveShadow = false;

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(140, 32, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(0x93c4df) },
          mid: { value: new THREE.Color(0xc4e0e8) },
          bottom: { value: new THREE.Color(0xd8e5df) }
        },
        vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h=normalize(vP).y; vec3 c=mix(bottom,mid,smoothstep(-.12,.22,h)); c=mix(c,top,smoothstep(.18,.82,h)); gl_FragColor=vec4(c,1.0); }'
      })
    );
    sky.renderOrder = -100;
    D.scene.add(sky);
    D.refs.sky = sky;

    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.cloud, transparent: true, opacity: .34 + (i % 3) * .08, depthWrite: false }));
      s.position.set(-42 + i * 15, 18 + (i % 3) * 3, -42 - (i % 2) * 6);
      s.scale.set(28 + (i % 3) * 8, 5 + (i % 2) * 2, 1);
      D.scene.add(s);
      D.anim.clouds.push({ sprite: s, baseX: s.position.x, speed: .12 + i * .017, phase: i * 1.7 });
    }

    D.refs.dust = (function () {
      const n = 150;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = -15 + Math.random() * 30;
        pos[i * 3 + 1] = 1 + Math.random() * 14;
        pos[i * 3 + 2] = -14 + Math.random() * 28;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color: 0xffe4a3, size: .055, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending });
      const p = new THREE.Points(g, m);
      D.world.add(p);
      return p;
    })();
  };

  D.stone = function (x, y, z, sx, sy, sz, mat, parent) {
    const m = D.add(new THREE.DodecahedronGeometry(1, 0), mat || D.mats.stone, parent, 1.035);
    m.position.set(x, y, z);
    m.scale.set(sx || 1, sy || .6, sz || 1);
    m.rotation.set(Math.random() * .3, Math.random() * Math.PI, Math.random() * .2);
    return m;
  };

  D.pathStone = function (x, z, scale, parent) {
    const m = D.cyl(.48 * scale, .53 * scale, .13, 7, D.mats.stoneLight, x, .31, z, parent || D.world, 1.025);
    m.scale.z = .72 + Math.random() * .2;
    m.rotation.y = Math.random() * Math.PI;
    return m;
  };

  D.stoneLantern = function (x, z, scale, parent) {
    scale = scale || 1;
    const g = new THREE.Group();
    g.position.set(x, .25, z);
    g.scale.setScalar(scale);
    (parent || D.world).add(g);
    D.cyl(.58, .7, .22, 8, D.mats.stone, 0, .11, 0, g, 1.03);
    D.cyl(.24, .34, 1.15, 8, D.mats.stone, 0, .78, 0, g, 1.03);
    D.cyl(.55, .42, .18, 8, D.mats.stoneLight, 0, 1.42, 0, g, 1.03);
    D.box(.78, .66, .78, D.mats.stone, 0, 1.83, 0, g, 1.025);
    const light = D.box(.42, .38, .42, D.mats.paperGlow, 0, 1.84, .01, g);
    light.castShadow = false;
    D.sprite(0xffc875, 1.8, 0, 1.85, 0, g, .28);
    D.cyl(.62, .18, .42, 4, D.mats.stoneCool, 0, 2.35, 0, g, 1.025).rotation.y = Math.PI / 4;
    D.sphere(.13, D.mats.stone, 0, 2.64, 0, g, 1.04);
    D.sphere(.27, D.mats.moss, .22, 2.48, .08, g, 0, 1, .25, .8);
    return g;
  };

  D.paperLantern = function (x, y, z, scale, parent) {
    scale = scale || 1;
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    (parent || D.world).add(pivot);
    const g = new THREE.Group();
    g.position.y = -.42 * scale;
    g.scale.setScalar(scale);
    pivot.add(g);
    D.cyl(.25, .25, .66, 14, D.mats.paperGlow, 0, 0, 0, g, 1.035);
    D.cyl(.22, .22, .06, 14, D.mats.woodDark, 0, .35, 0, g);
    D.cyl(.22, .22, .06, 14, D.mats.woodDark, 0, -.35, 0, g);
    for (let i = 0; i < 7; i++) {
      const rr = .252;
      const ring = D.torus(rr, .008, D.mats.redDark, 0, -.27 + i * .09, 0, g, 4, 18);
      ring.rotation.x = Math.PI / 2;
    }
    D.sprite(0xffc16f, 1.6, 0, 0, 0, g, .24);
    D.anim.lanterns.push({ pivot: pivot, phase: Math.random() * 6.28, amp: .035 });
    return pivot;
  };

  D.torii = function (x, z, scale, mini, parent) {
    scale = scale || 1;
    const g = new THREE.Group();
    g.position.set(x, .25, z);
    g.scale.setScalar(scale);
    (parent || D.world).add(g);
    const w = mini ? 2.5 : 6.2;
    const h = mini ? 3.0 : 6.1;
    const postX = w * .39;
    [-1, 1].forEach(s => {
      const p = D.cyl(.19, .25, h, 10, mini ? D.mats.redBright : D.mats.red, s * postX, h / 2, 0, g, 1.035);
      p.rotation.z = -s * .025;
      D.cyl(.29, .32, .38, 10, D.mats.black, s * postX, .19, 0, g, 1.025);
    });
    D.box(w * .82, .28, .34, D.mats.red, 0, h * .76, 0, g, 1.03);
    D.box(w * .94, .16, .28, D.mats.redDark, 0, h * .86, 0, g, 1.025);
    const shape = new THREE.Shape();
    shape.moveTo(-w * .56, 0);
    shape.quadraticCurveTo(0, .2, w * .56, 0);
    shape.lineTo(w * .54, .3);
    shape.quadraticCurveTo(0, .52, -w * .54, .3);
    shape.closePath();
    const top = D.add(new THREE.ExtrudeGeometry(shape, { depth: .42, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 2 }), D.mats.roofEdge, g, 1.018);
    top.position.set(0, h - .12, -.21);
    if (!mini) {
      D.box(.82, .92, .12, D.mats.woodDark, 0, h * .88, .28, g, 1.02);
      D.label('秋日神社', .7, .42, 0, h * .88, .35, g, { color: '#e8d7a5', fontSize: 74, background: '#3b3029', border: '#a98b50' });
      for (let i = 0; i < 7; i++) {
        const side = i % 2 ? 1 : -1;
        const patch = D.box(.08 + (i % 3) * .035, .12 + (i % 2) * .08, .018, i % 3 ? D.mats.redDark : D.mats.woodDark, side * postX + .03, .8 + i * .67, .235, g);
        patch.rotation.z = (i % 2 ? 1 : -1) * .12;
        patch.castShadow = false;
      }
      for (let i = 0; i < 5; i++) {
        D.box(.18 + i * .025, .018, .02, D.mats.woodDark, -1.7 + i * .82, h - .02 + (i % 2) * .04, .235, g).castShadow = false;
      }
      D.tube([[-postX, h * .81, .24], [0, h * .77, .28], [postX, h * .81, .24]], .055, D.mats.gold, g, 24);
      for (let i = -2; i <= 2; i++) {
        const sh = D.box(.15, .38, .025, D.mats.paper, i * .48, h * .76 - .14, .31, g);
        sh.rotation.z = i % 2 ? .18 : -.18;
        D.anim.papers.push({ mesh: sh, base: sh.rotation.z, phase: i, amp: .08 });
      }
    } else {
      D.box(.42, .48, .08, D.mats.woodDark, 0, h * .84, .2, g);
    }
    return g;
  };

  D.curvedRoof = function (w, d, h, mat, parent) {
    const g = new THREE.Group();
    (parent || D.world).add(g);
    const seg = 14;
    function slope(front) {
      const positions = [], uvs = [], indices = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const z = (front ? 1 : -1) * t * (d / 2 + .65);
        const y = h * Math.pow(1 - t, 1.65) + Math.pow(t, 8) * .28;
        for (let j = 0; j <= 1; j++) {
          positions.push((j - .5) * w, y, z);
          uvs.push(j, t);
        }
      }
      for (let i = 0; i < seg; i++) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const m = D.add(geo, mat, g);
      m.material.side = THREE.DoubleSide;
      return m;
    }
    slope(true); slope(false);
    for (let x = -w / 2 + .12; x < w / 2; x += .3) {
      [-1, 1].forEach(s => {
        const cap = D.cyl(.048, .048, .16, 7, D.mats.tile, x, .2, s * (d / 2 + .63), g);
        cap.rotation.x = Math.PI / 2;
        cap.castShadow = false;
      });
    }
    [-1, 1].forEach(s => {
      const pos = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const z = s * t * d / 2;
        const x = w / 2 + .55 * t;
        const y = h * Math.pow(1 - t, 1.4) + Math.pow(t, 8) * .22;
        pos.push(x, y, z, -x, y, z);
      }
      for (let i = 0; i < seg; i++) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      D.add(geo, mat, g);
    });
    D.box(w + .3, .18, .2, D.mats.roofEdge, 0, h + .03, 0, g, 1.02);
    return g;
  };

  D.makeTree = function (type, x, z, scale, parent) {
    scale = scale || 1;
    const g = new THREE.Group();
    g.position.set(x, .2, z);
    g.scale.setScalar(scale);
    (parent || D.world).add(g);
    const trunkMat = type === 'ginkgo' ? D.mats.woodDark : D.mats.wood;
    const foliage = new THREE.Group();
    g.add(foliage);

    if (type === 'bamboo') {
      for (let i = 0; i < 9; i++) {
        const px = -1.2 + Math.random() * 2.4;
        const pz = -1 + Math.random() * 2;
        const hh = 5.5 + Math.random() * 3.5;
        D.cyl(.07, .1, hh, 7, i % 2 ? D.mats.bamboo : D.mats.bambooDark, px, hh / 2, pz, g);
        for (let yy = 1; yy < hh; yy += 1.05) D.torus(.092, .015, D.mats.bambooDark, px, yy, pz, g, 4, 10).rotation.x = Math.PI / 2;
        for (let j = 0; j < 3; j++) {
          const leaf = D.sphere(.55, j % 2 ? D.mats.leafDark : D.mats.leafGreen, px + (Math.random() - .5) * .8, hh - 1 + j * .45, pz + (Math.random() - .5) * .7, foliage, 0, 1.6, .18, .5);
          leaf.rotation.z = (Math.random() - .5) * .8;
        }
      }
    } else if (type === 'cedar') {
      D.cyl(.18, .38, 7.5, 9, trunkMat, 0, 3.75, 0, g, 1.025);
      for (let i = 0; i < 7; i++) {
        const yy = 3.2 + i * .68;
        const rr = 2.2 - i * .23;
        D.cyl(.05, rr, 1.7, 9, i % 2 ? D.mats.cedar : D.mats.cedarLight, 0, yy, 0, foliage, 1.015);
      }
    } else if (type === 'persimmon') {
      D.beam([0, 0, 0], [.25, 4.8, .1], .24, trunkMat, g, 1.03);
      const ends = [[-2, 4.5, .3], [2.1, 4.1, -.4], [.8, 5.6, .7], [-1.2, 5.4, -.8], [1.8, 5.8, .5]];
      ends.forEach((e, i) => {
        D.beam([.15, 2.7 + i * .25, 0], e, .1, trunkMat, g);
        for (let j = 0; j < 3; j++) {
          const a = j * 2.1 + i;
          D.beam(e, [e[0] + Math.cos(a) * .7, e[1] + .3, e[2] + Math.sin(a) * .7], .04, trunkMat, g);
          D.sphere(.17, D.mats.orange, e[0] + Math.cos(a) * .65, e[1] + .18, e[2] + Math.sin(a) * .65, g, 1.04);
        }
      });
    } else if (type === 'pine') {
      D.beam([0, 0, 0], [-.8, 4.9, .2], .27, trunkMat, g, 1.03);
      D.beam([-.45, 2.8, .1], [1.5, 4.2, .4], .14, trunkMat, g);
      D.beam([-.7, 3.8, .1], [-2.0, 4.8, -.2], .13, trunkMat, g);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const rr = .8 + (i % 3) * .25;
        const cl = D.foliage(rr, i % 2 ? D.mats.foliageDark : D.mats.foliageGreen, Math.cos(a) * 1.25, 4.5 + (i % 3) * .55, Math.sin(a) * .8, foliage, 1.025, 1.4, .42, 1);
        cl.rotation.y = a;
      }
    } else {
      const isGinkgo = type === 'ginkgo';
      const trunkH = isGinkgo ? 7.2 : 4.7;
      D.beam([0, 0, 0], [isGinkgo ? .35 : -.2, trunkH, .1], isGinkgo ? .48 : .27, trunkMat, g, 1.03);
      if (isGinkgo) {
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4;
          D.beam([.2, 1.0 + i * .16, 0], [Math.cos(a) * (2.0 + i * .08), .18, Math.sin(a) * (1.8 + i * .06)], .13 - i * .008, trunkMat, g);
        }
      }
      const branches = isGinkgo
        ? [[-2.5, 7.4, .2], [2.4, 7.7, -.3], [-1.4, 8.6, -1.3], [1.5, 8.8, 1.2], [0, 9.2, 0]]
        : [[-1.8, 4.7, .4], [1.7, 4.9, -.3], [-.8, 5.6, -1], [1.0, 5.7, 1]];
      branches.forEach((b, i) => {
        D.beam([0, trunkH * .55 + i * .18, 0], b, isGinkgo ? .16 : .1, trunkMat, g);
        const count = isGinkgo ? 8 : 6;
        for (let j = 0; j < count; j++) {
          const a = j * 2.4 + i;
          const rr = isGinkgo ? 1.05 : .78;
          const cl = D.foliage(rr * (.8 + Math.random() * .35), isGinkgo ? (j % 3 ? D.mats.foliageGold : D.mats.foliageYellow) : (j % 3 ? D.mats.foliageRed : D.mats.foliageOrange), b[0] + Math.cos(a) * .85, b[1] + (Math.random() - .5) * .8, b[2] + Math.sin(a) * .75, foliage, 1.018, 1.1, .72, 1);
          cl.rotation.set(Math.random(), Math.random(), Math.random());
        }
      });
      const leafGeo = D.leafGeometry(isGinkgo ? 'ginkgo' : 'maple');
      const leafMat = isGinkgo ? D.mats.leafGold : D.mats.leafOrange;
      const leafCount = isGinkgo ? 90 : 64;
      const leafInstances = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
      leafInstances.castShadow = false;
      leafInstances.frustumCulled = false;
      const leafDummy = new THREE.Object3D();
      const tint = new THREE.Color();
      for (let i = 0; i < leafCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * (isGinkgo ? 3.6 : 2.8);
        leafDummy.position.set(Math.cos(a) * rr, (isGinkgo ? 8.0 : 4.8) + Math.sin(a * 2) * .7 + (Math.random() - .5) * 1.5, Math.sin(a) * rr);
        leafDummy.scale.setScalar(.18 + Math.random() * .15);
        leafDummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        leafDummy.updateMatrix();
        leafInstances.setMatrixAt(i, leafDummy.matrix);
        tint.setRGB(1, .88 + Math.random() * .12, .78 + Math.random() * .22);
        leafInstances.setColorAt(i, tint);
      }
      leafInstances.instanceMatrix.needsUpdate = true;
      if (leafInstances.instanceColor) leafInstances.instanceColor.needsUpdate = true;
      foliage.add(leafInstances);
    }
    D.anim.trees.push({ group: g, foliage: foliage, phase: Math.random() * 6.28, amp: type === 'ginkgo' ? .012 : .018 });
    return g;
  };

  D.build = function () {
    D.init();
    D.builders.forEach(fn => fn());
    D.finalize();
  };

  D.mergeMeshes = function (root, preserveRoots) {
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const preserve = preserveRoots || new Set();
    const invRoot = root.matrixWorld.clone().invert();
    const buckets = new Map();
    const originals = [];

    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (!o.geometry || Array.isArray(o.material)) return;
      const isOutline = o.material === D.outlineMat;
      if ((o.material.transparent && !isOutline) || o.material.isShaderMaterial || o.material.visible === false) return;
      let p = o;
      while (p && p !== root) {
        if (preserve.has(p)) return;
        p = p.parent;
      }
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const matrix = invRoot.clone().multiply(o.matrixWorld);
      geo.applyMatrix4(matrix);
      const attrs = Object.keys(geo.attributes).sort();
      const key = o.material.uuid + '|' + attrs.join(',') + '|' + o.renderOrder;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, renderOrder: o.renderOrder, attrs: attrs, geos: [], meshes: [] });
      const b = buckets.get(key);
      b.geos.push(geo);
      b.meshes.push(o);
      originals.push(o);
    });

    buckets.forEach(b => {
      if (!b.geos.length) return;
      const merged = new THREE.BufferGeometry();
      b.attrs.forEach(name => {
        const itemSize = b.geos[0].attributes[name].itemSize;
        let total = 0;
        b.geos.forEach(g => total += g.attributes[name].array.length);
        const array = new Float32Array(total);
        let offset = 0;
        b.geos.forEach(g => {
          array.set(g.attributes[name].array, offset);
          offset += g.attributes[name].array.length;
        });
        merged.setAttribute(name, new THREE.BufferAttribute(array, itemSize, false));
      });
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.renderOrder = b.renderOrder;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      root.add(mesh);
      b.geos.forEach(g => g.dispose());
    });

    originals.forEach(o => {
      if (o.parent) o.parent.remove(o);
    });
  };

  D.finalize = function () {
    D.refs.world = D.world;
    D.scene.updateMatrixWorld(true);

    D.anim.trees.forEach(tr => D.mergeMeshes(tr.foliage));
    D.anim.flowerSways.forEach(f => D.mergeMeshes(f.group));
    D.anim.pampas.forEach(p => D.mergeMeshes(p.group));
    D.anim.lanterns.forEach(l => D.mergeMeshes(l.pivot));
    D.anim.papers.forEach(p => { if (p.group) D.mergeMeshes(p.mesh); });
    if (D.refs.globeRingData) D.refs.globeRingData.forEach(r => D.mergeMeshes(r.pivot));
    if (D.refs.fish) D.refs.fish.forEach(f => D.mergeMeshes(f.group));
    D.anim.goldfish.forEach(f => D.mergeMeshes(f.group));
    D.anim.birds.forEach(b => D.mergeMeshes(b.group, new Set(b.wings)));
    if (D.refs.catHead) D.mergeMeshes(D.refs.catHead);

    const dynamic = new Set();
    const add = o => { if (o) dynamic.add(o); };
    D.anim.trees.forEach(t => add(t.foliage));
    D.anim.lanterns.forEach(l => add(l.pivot));
    D.anim.pinwheels.forEach(p => add(p.group));
    D.anim.flags.forEach(f => add(f.mesh));
    D.anim.papers.forEach(p => add(p.mesh));
    D.anim.fish.forEach(f => add(f.group));
    D.anim.birds.forEach(b => add(b.group));
    D.anim.ripples.forEach(r => add(r.mesh));
    D.anim.floatingLeaves.forEach(f => add(f.group));
    D.anim.fans.forEach(f => add(f.group));
    D.anim.pendulums.forEach(p => add(p.group));
    D.anim.chimes.forEach(c => add(c.group));
    D.anim.flowerSways.forEach(f => add(f.group));
    D.anim.pampas.forEach(p => add(p.group));
    D.anim.goldfish.forEach(f => add(f.group));
    D.anim.caustics.forEach(c => add(c.mesh));
    if (D.anim.creekLeaves) D.anim.creekLeaves.forEach(l => add(l.mesh));
    add(D.refs.globe);
    add(D.refs.cat);
    add(D.refs.inariFox);
    add(D.refs.crow);
    add(D.refs.dragonfly);
    add(D.refs.turtle);
    add(D.refs.frontFish);
    add(D.refs.spoutPivot);
    add(D.refs.planetModel);
    if (D.refs.sunBeams) D.refs.sunBeams.forEach(add);
    D.mergeMeshes(D.world, dynamic);

    D.scene.updateMatrixWorld(true);
    D.world.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 0;
      const e = o.matrixWorld.elements;
      const scale = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      const transparent = o.material && (o.material.transparent || o.material.blending === THREE.AdditiveBlending);
      o.castShadow = !!r && r * scale > .48 && !transparent && o.geometry.type !== 'PlaneGeometry' && !o.isInstancedMesh;
    });
  };
})();
