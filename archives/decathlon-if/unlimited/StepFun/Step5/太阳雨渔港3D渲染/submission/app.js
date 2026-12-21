/* 太阳雨中的小渔港堤岸 — procedural Three.js miniature */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = THREE.MathUtils.clamp;
  const lerp = THREE.MathUtils.lerp;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mod = (n, m) => ((n % m) + m) % m;
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const random = rng(20261201);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdff3f1);
  scene.fog = new THREE.Fog(0xdff3f1, 54, 112);
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 400);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xeafcff, 0x4b7373, 2.15);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffffff, 0.42);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff0cf, 3.15);
  sun.position.set(-22, 34, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 85;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xa7e5e5, 0.85);
  fill.position.set(24, 16, -20);
  scene.add(fill);

  function canvasTexture(size, paint, rx, ry) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    paint(ctx, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx || 1, ry || 1);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  const concreteTex = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#b9c3bf'; ctx.fillRect(0, 0, s, s);
    const r = rng(81);
    for (let i = 0; i < 12500; i++) {
      const v = 130 + Math.floor(r() * 90);
      ctx.fillStyle = `rgba(${v},${v + 5},${v + 2},${0.05 + r() * 0.12})`;
      const d = 0.5 + r() * 2.2; ctx.fillRect(r() * s, r() * s, d, d);
    }
    for (let i = 0; i < 28; i++) {
      const x = r() * s, y = r() * s, rad = 12 + r() * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(69,101,99,.10)'); g.addColorStop(1, 'rgba(69,101,99,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.strokeStyle = 'rgba(65,83,81,.24)'; ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      let x = r() * s, y = r() * s; ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) { x += (r() - .5) * 34; y += 8 + r() * 22; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, 5, 5);

  const stripeTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#e7b936'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#263b3b';
    for (let x = -s; x < s * 2; x += 74) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 34, 0); ctx.lineTo(x + 34 - s, s); ctx.lineTo(x - s, s); ctx.fill();
    }
    const r = rng(14);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(190,196,183,${r() * .28})`;
      ctx.fillRect(r() * s, r() * s, 1 + r() * 4, 1 + r() * 2);
    }
  }, 5, 1);

  const woodTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#9b7552'; ctx.fillRect(0, 0, s, s);
    const r = rng(55);
    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = y % 64 ? '#a9815c' : '#927050'; ctx.fillRect(0, y, s, 30);
      ctx.fillStyle = 'rgba(48,42,34,.35)'; ctx.fillRect(0, y + 30, s, 2);
      for (let i = 0; i < 12; i++) {
        ctx.strokeStyle = `rgba(62,43,29,${.04 + r() * .1})`; ctx.beginPath();
        const yy = y + r() * 28; ctx.moveTo(0, yy); ctx.bezierCurveTo(70, yy + r() * 5, 160, yy - r() * 5, s, yy); ctx.stroke();
      }
    }
  }, 2, 2);

  const ropeTex = canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#d8c3a1'; ctx.fillRect(0, 0, s, s);
    ctx.lineWidth = 3;
    for (let i = -s; i < s * 2; i += 12) {
      ctx.strokeStyle = i % 24 ? '#a98559' : '#ecd9b5'; ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - s, s); ctx.stroke();
    }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(88,65,42,.35)';
    for (let i = 0; i < s; i += 6) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i + 18); ctx.stroke(); }
  }, 4, 1);

  const roofTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#536f73'; ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 28) {
      for (let x = -16; x < s; x += 32) {
        ctx.fillStyle = (x / 32 + y / 28) % 2 ? '#5d7b7d' : '#4b676c';
        ctx.beginPath(); ctx.roundRect(x + (y / 28 % 2) * 16, y, 30, 26, 5); ctx.fill();
        ctx.strokeStyle = 'rgba(29,53,57,.35)'; ctx.stroke();
      }
    }
  }, 3, 2);

  function labelTexture(lines, opt) {
    opt = opt || {};
    const c = document.createElement('canvas'); c.width = opt.w || 512; c.height = opt.h || 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = opt.bg || '#e8e4cf'; ctx.fillRect(0, 0, c.width, c.height);
    if (opt.border !== false) {
      ctx.strokeStyle = opt.color || '#385456'; ctx.lineWidth = 10; ctx.strokeRect(9, 9, c.width - 18, c.height - 18);
    }
    ctx.fillStyle = opt.color || '#385456'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const arr = Array.isArray(lines) ? lines : [lines];
    const fs = opt.fontSize || Math.min(64, 150 / arr.length);
    ctx.font = `700 ${fs}px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    arr.forEach((line, i) => ctx.fillText(line, c.width / 2, c.height / 2 + (i - (arr.length - 1) / 2) * fs * 1.22));
    if (opt.worn) {
      const r = rng(93);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = `rgba(225,224,203,${r() * .32})`;
        ctx.fillRect(r() * c.width, r() * c.height, 1 + r() * 7, 1 + r() * 3);
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  const chartTex = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#dce9d5'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#80b6b0'; ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.moveTo(0, i * 40); ctx.bezierCurveTo(130, i * 40 - 35, 340, i * 40 + 40, s, i * 40 - 5); ctx.stroke(); }
    ctx.strokeStyle = '#b7654f'; ctx.lineWidth = 4; ctx.setLineDash([12, 8]); ctx.beginPath(); ctx.moveTo(80, 430); ctx.lineTo(210, 270); ctx.lineTo(360, 180); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#385456'; ctx.font = '700 24px "Microsoft YaHei", sans-serif'; ctx.fillText('日向港 潮汐表', 24, 40);
    ctx.font = '18px sans-serif'; ctx.fillText('06:42  1.8m', 24, 80); ctx.fillText('12:36  0.7m', 24, 108); ctx.fillText('18:48  1.6m', 24, 136);
  });

  const timetableTex = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#e7e4d4'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#416064'; ctx.font = '700 36px "Microsoft YaHei", sans-serif'; ctx.fillText('航 班 时 刻 表', 92, 54);
    ctx.strokeStyle = '#718c89'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(35, 78); ctx.lineTo(477, 78); ctx.stroke();
    ctx.font = '24px "Microsoft YaHei", sans-serif';
    ['07:10  日向港', '09:40  青葉港', '12:20  日向港', '15:30  灯島', '17:50  日向港'].forEach((v, i) => ctx.fillText(v, 58, 122 + i * 42));
  });

  const boardTex = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#294c49'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(236,239,216,.18)'; ctx.lineWidth = 2;
    for (let i = 0; i < 30; i++) { ctx.beginPath(); ctx.moveTo(random() * s, random() * s); ctx.lineTo(random() * s, random() * s); ctx.stroke(); }
    ctx.fillStyle = '#edf0d7'; ctx.font = '700 38px "Microsoft YaHei", sans-serif'; ctx.fillText('今日 拍卖', 150, 58);
    ctx.font = '28px "Microsoft YaHei", sans-serif';
    ['鲭鱼  ¥ 420', '真鲷  ¥ 1,280', '墨鱼  ¥ 860', '竹荚鱼  ¥ 530'].forEach((v, i) => ctx.fillText(v, 66, 122 + i * 48));
  });

  const radarTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#082f35'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(113,235,199,.22)'; ctx.lineWidth = 1;
    for (let r = 28; r < 120; r += 28) { ctx.beginPath(); ctx.arc(s / 2, s / 2, r, 0, TAU); ctx.stroke(); }
    for (let a = 0; a < TAU; a += Math.PI / 4) {
      ctx.beginPath(); ctx.moveTo(s / 2, s / 2); ctx.lineTo(s / 2 + Math.cos(a) * 112, s / 2 + Math.sin(a) * 112); ctx.stroke();
    }
    const sweep = ctx.createConicGradient ? ctx.createConicGradient(-.7, s / 2, s / 2) : null;
    if (sweep) {
      sweep.addColorStop(0, 'rgba(113,235,199,0)'); sweep.addColorStop(.08, 'rgba(113,235,199,.04)'); sweep.addColorStop(.12, 'rgba(161,255,214,.52)'); sweep.addColorStop(.18, 'rgba(113,235,199,0)'); sweep.addColorStop(1, 'rgba(113,235,199,0)');
      ctx.fillStyle = sweep; ctx.fillRect(0, 0, s, s);
    }
    ctx.strokeStyle = '#9bf5cf'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s / 2, s / 2); ctx.lineTo(s / 2 + 73, s / 2 - 56); ctx.stroke();
    ctx.fillStyle = '#e9d58b';
    [[73, 83], [174, 65], [166, 166], [92, 187], [191, 119]].forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, TAU); ctx.fill(); });
    ctx.fillStyle = '#a5e8c8'; ctx.font = '700 13px monospace'; ctx.fillText('RNG  2.5NM', 10, 19); ctx.fillText('日向港', 10, 239);
  });
  const fishfinderTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#103b40'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(112,218,196,.18)'; ctx.lineWidth = 1;
    for (let y = 24; y < s; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(62,126,115,.32)'; ctx.beginPath(); ctx.moveTo(0, 210);
    for (let x = 0; x <= s; x += 8) ctx.lineTo(x, 208 + Math.sin(x * .04) * 9 + Math.sin(x * .11) * 4);
    ctx.lineTo(s, s); ctx.lineTo(0, s); ctx.fill();
    ctx.fillStyle = '#e7c982';
    for (let i = 0; i < 12; i++) { const x = 28 + (i * 47) % 205, y = 88 + (i * 31) % 94; ctx.beginPath(); ctx.ellipse(x, y, 3 + i % 3, 1.5, -.2, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#a7e7c9'; ctx.font = '700 13px monospace'; ctx.fillText('FISH  18.6m', 10, 19); ctx.fillText('T 14:26', 10, 239);
  });
  const catchPhotoTex = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#9dc9c2'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#dcead7'; ctx.fillRect(0, 0, s, 178);
    ctx.fillStyle = '#6eaaa1'; ctx.fillRect(0, 166, s, 90);
    ctx.fillStyle = '#d7dfc9'; ctx.beginPath(); ctx.ellipse(132, 118, 73, 27, -.12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6f9189'; ctx.beginPath(); ctx.moveTo(59, 119); ctx.lineTo(27, 92); ctx.lineTo(30, 143); ctx.fill();
    ctx.fillStyle = '#344f4e'; ctx.beginPath(); ctx.arc(183, 111, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#e6eddb'; ctx.lineWidth = 2; ctx.strokeRect(9, 9, s - 18, s - 18);
    ctx.fillStyle = '#466661'; ctx.font = '700 18px "Microsoft YaHei", sans-serif'; ctx.fillText('大漁！  10.07', 49, 229);
  });
  const charmTex = canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#eee5c9'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#a95f49'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, s - 16, s - 16);
    ctx.fillStyle = '#a95f49'; ctx.font = '700 55px "Microsoft YaHei", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('守', s / 2, s / 2 + 3);
  });

  const causticTex = canvasTexture(512, (ctx, s) => {
    ctx.clearRect(0, 0, s, s); ctx.strokeStyle = 'rgba(222,255,238,.75)'; ctx.lineWidth = 3;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      for (let x = -20; x <= s + 20; x += 8) {
        const y = i * 20 + Math.sin(x * .035 + i * 1.7) * 9 + Math.sin(x * .083 - i) * 3;
        x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, 2, 2);

  const glowTex = canvasTexture(64, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,249,214,.95)'); g.addColorStop(.22, 'rgba(255,226,157,.55)'); g.addColorStop(1, 'rgba(255,215,135,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  const contactShadowTex = canvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(24,58,60,.42)'); g.addColorStop(.48, 'rgba(24,58,60,.2)'); g.addColorStop(1, 'rgba(24,58,60,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  function contactShadow(x, z, sx, sz, y, opacity, parent) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: opacity === undefined ? .32 : opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y === undefined ? 1.226 : y, z); m.renderOrder = 1; (parent || scene).add(m); return m;
  }
  function glowSprite(parent, x, y, z, size, opacity, color) {
    const m = new THREE.SpriteMaterial({ map: glowTex, color: color || 0xffdda0, transparent: true, opacity: opacity === undefined ? .35 : opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.set(size, size, 1); parent.add(s); return s;
  }

  const gradientMap = new THREE.DataTexture(new Uint8Array([
    72, 72, 72, 255, 132, 132, 132, 255, 202, 202, 202, 255, 255, 255, 255, 255
  ]), 4, 1, THREE.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;

  function toon(color, extra) {
    return new THREE.MeshToonMaterial(Object.assign({ color, gradientMap }, extra || {}));
  }
  const MAT = {
    concrete: toon(0xd5dcd5, { map: concreteTex }),
    concreteDark: toon(0x899b96, { map: concreteTex }),
    concreteLight: toon(0xe5e9df, { map: concreteTex }),
    white: toon(0xf3f4e9),
    cream: toon(0xe7dfc6),
    navy: toon(0x244f58),
    deep: toon(0x173f47),
    teal: toon(0x4eaaa5),
    paleTeal: toon(0x9fd8cf),
    black: toon(0x243536),
    iron: toon(0x344748),
    rust: toon(0x9b5f43),
    orange: toon(0xe98243),
    red: toon(0xc75548),
    yellow: toon(0xe8bd4d),
    green: toon(0x648e68),
    leaf: toon(0x79a978),
    leafLight: toon(0x9abb7e),
    wood: toon(0xc5a075, { map: woodTex }),
    woodDark: toon(0x806044, { map: woodTex }),
    roof: toon(0x6d8789, { map: roofTex }),
    blue: toon(0x4f8fa4),
    silver: toon(0xb9c9c7),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xc6eeeb, transparent: true, opacity: .14, roughness: .04, metalness: .02, side: THREE.DoubleSide, depthWrite: false }),
    umbrella: new THREE.MeshPhysicalMaterial({ color: 0xe4fbf6, transparent: true, opacity: .31, roughness: .04, metalness: .02, side: THREE.DoubleSide, depthWrite: false }),
    waterSide: new THREE.MeshPhysicalMaterial({ color: 0x53b9ae, transparent: true, opacity: .34, roughness: .13, metalness: .04, side: THREE.DoubleSide, depthWrite: false }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe3a0 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x83e6d4 }),
    radar: new THREE.MeshBasicMaterial({ map: radarTex, color: 0xd6fff0 }),
    fishfinder: new THREE.MeshBasicMaterial({ map: fishfinderTex, color: 0xc9fff0 }),
    catchPhoto: new THREE.MeshBasicMaterial({ map: catchPhotoTex }),
    charm: new THREE.MeshBasicMaterial({ map: charmTex }),
    bead: new THREE.MeshPhysicalMaterial({ color: 0xe8fff7, transparent: true, opacity: .52, roughness: .02, metalness: .08, depthWrite: false }),
    stripe: toon(0xffffff, { map: stripeTex }),
    net: new THREE.LineBasicMaterial({ color: 0x607c72, transparent: true, opacity: .62 }),
    rope: toon(0xc18b57, { map: ropeTex }),
    ropeWet: toon(0x66513c, { map: ropeTex })
  };
  const outlineMat = new THREE.LineBasicMaterial({ color: 0x294b4e, transparent: true, opacity: .52 });
  const silhouetteMeshes = [];

  function outline(mesh, threshold, opacity) {
    const geo = new THREE.EdgesGeometry(mesh.geometry, threshold === undefined ? 28 : threshold);
    const mat = outlineMat.clone(); if (opacity !== undefined) mat.opacity = opacity;
    const line = new THREE.LineSegments(geo, mat);
    line.renderOrder = 4; mesh.add(line); return line;
  }
  function silhouette(mesh, scale, opacity) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x294b4e, side: THREE.BackSide, transparent: opacity !== undefined && opacity < 1, opacity: opacity === undefined ? 1 : opacity, depthWrite: opacity === undefined || opacity >= 1 });
    const hull = new THREE.Mesh(mesh.geometry, mat); hull.scale.setScalar(scale || 1.015); hull.renderOrder = -1; mesh.add(hull); silhouetteMeshes.push(hull); return hull;
  }
  function box(w, h, d, mat, x, y, z, parent, ed) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = !mat.transparent; m.receiveShadow = true;
    (parent || scene).add(m); if (ed) outline(m); return m;
  }
  function cylinder(rt, rb, h, seg, mat, x, y, z, parent, ed) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat);
    m.position.set(x, y, z); m.castShadow = !mat.transparent; m.receiveShadow = true;
    (parent || scene).add(m); if (ed) outline(m); return m;
  }
  function sphere(r, mat, x, y, z, parent, sx, sy, sz) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
    m.position.set(x, y, z); if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
    m.castShadow = !mat.transparent; m.receiveShadow = true; (parent || scene).add(m); return m;
  }
  function cone(r, h, seg, mat, x, y, z, parent, ed) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg || 10), mat);
    m.position.set(x, y, z); m.castShadow = !mat.transparent; m.receiveShadow = true;
    (parent || scene).add(m); if (ed) outline(m); return m;
  }
  function torus(r, tube, mat, x, y, z, parent, arc) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 28, arc === undefined ? TAU : arc), mat);
    m.position.set(x, y, z); m.castShadow = !mat.transparent; (parent || scene).add(m); return m;
  }
  function plane(w, h, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); (parent || scene).add(m); return m;
  }
  function labelPlane(w, h, tex, x, y, z, parent) {
    const m = plane(w, h, new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide }), x, y, z, parent);
    return m;
  }
  function cylinderBetween(a, b, r1, r2, mat, parent, seg) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), seg || 8), mat);
    m.position.copy(a).add(b).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true; (parent || scene).add(m); return m;
  }
  function tube(points, radius, mat, parent, segments) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, segments || 24, radius, 6, false), mat);
    m.castShadow = true; (parent || scene).add(m); return m;
  }

  // Sky dome and thin clouds.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(145, 32, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uDim: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uDim; varying vec3 vP; void main(){
      vec3 d=normalize(vP); float h=smoothstep(-.12,.78,d.y);
      vec3 c=mix(vec3(.91,.975,.955),vec3(.63,.84,.87),h);
      float s=pow(max(dot(d,normalize(vec3(-.42,.62,.55))),0.),38.);
      c+=vec3(1.,.89,.61)*s*.32; c*=1.-uDim*.1; gl_FragColor=vec4(c,1.);
    }`
  }));
  scene.add(sky);
  const clouds = [];
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf7fffb, transparent: true, opacity: .28, depthWrite: false });
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    for (let j = 0; j < 5; j++) sphere(2.4 + random() * 2.2, cloudMat, j * 2.6 - 5, random() * .6, random() * 1.6, g, 1.5, .22, .75);
    g.position.set(-38 + i * 13, 14 + random() * 8, -35 - random() * 20);
    scene.add(g); clouds.push(g);
  }
  const horizonClouds = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    for (let j = 0; j < 4; j++) sphere(2.2 + random() * 1.3, cloudMat, j * 2.4 - 3.6, random() * .25, random() * .5, g, 1.8, .12, .65);
    g.position.set(-19 + i * 19, 9.5 + i * 1.4, -27 - i * 4);
    scene.add(g); horizonClouds.push({ g, x: g.position.x, phase: random() * TAU });
  }
  const cloudShadowTex = canvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(31,72,73,.34)'); g.addColorStop(.55, 'rgba(31,72,73,.16)'); g.addColorStop(1, 'rgba(31,72,73,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  const landCloudShadow = new THREE.Mesh(new THREE.PlaneGeometry(18, 10), new THREE.MeshBasicMaterial({ map: cloudShadowTex, transparent: true, opacity: .08, depthWrite: false }));
  landCloudShadow.rotation.x = -Math.PI / 2; landCloudShadow.position.set(0, 1.239, 10.5); landCloudShadow.renderOrder = 6; scene.add(landCloudShadow);
  const waterCloudShadow = new THREE.Mesh(new THREE.PlaneGeometry(20, 8), new THREE.MeshBasicMaterial({ map: cloudShadowTex, transparent: true, opacity: .06, depthWrite: false }));
  waterCloudShadow.rotation.x = -Math.PI / 2; waterCloudShadow.position.set(0, .499, -6.5); waterCloudShadow.renderOrder = 4; scene.add(waterCloudShadow);

  // Square collectible base.
  const plinthShape = new THREE.Shape();
  const ps = 18.35, pr = .38;
  plinthShape.moveTo(-ps + pr, -ps); plinthShape.lineTo(ps - pr, -ps); plinthShape.quadraticCurveTo(ps, -ps, ps, -ps + pr);
  plinthShape.lineTo(ps, ps - pr); plinthShape.quadraticCurveTo(ps, ps, ps - pr, ps);
  plinthShape.lineTo(-ps + pr, ps); plinthShape.quadraticCurveTo(-ps, ps, -ps, ps - pr);
  plinthShape.lineTo(-ps, -ps + pr); plinthShape.quadraticCurveTo(-ps, -ps, -ps + pr, -ps);
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: .22, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .07, bevelThickness: .05 });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinth = new THREE.Mesh(plinthGeo, MAT.deep); plinth.position.y = -2.5; plinth.castShadow = true; plinth.receiveShadow = true; scene.add(plinth); outline(plinth, 35, .45);
  box(36.5, .5, 36.5, MAT.deep, 0, -2.18, 0, scene, true);
  box(36.15, .16, 36.15, MAT.navy, 0, -1.9, 0, scene, false);
  // Solid land-side cutaway walls; the harbor half remains a clear water section.
  box(36, 2.0, .34, MAT.concreteDark, 0, -1.0, 17.92, scene, true);
  box(.34, 2.0, 15, MAT.concreteDark, 17.92, -1.0, 10.5, scene, true);
  box(.34, 2.0, 15, MAT.concreteDark, -17.92, -1.0, 10.5, scene, true);
  for (const y of [-.42, -1.22]) box(35.8, .025, .025, MAT.deep, 0, y, 18.105, scene, false);
  for (let x = -15; x <= 15; x += 3) box(.025, 1.9, .025, MAT.deep, x, -1.0, 18.106, scene, false);
  box(3.8, .62, .07, toon(0xb69a62), 0, -.83, 18.13, scene, true);
  labelPlane(3.55, .46, labelTexture(['日 向 渔 港', 'SUNSHOWER PORT'], { w: 768, h: 128, bg: '#c3aa70', color: '#3d5552', fontSize: 40, border: true, worn: true }), 0, -.83, 18.172, scene);
  box(36, 1.2, 15, MAT.concrete, 0, .6, 10.5, scene, true);
  box(7, 1.2, 16, MAT.concrete, -11.5, .6, -5, scene, true);

  // Clear water volume and seabed.
  const seabed = box(35.8, .18, 20.8, toon(0xa7bbaa), 0, -1.77, -7.5, scene, false);
  const seabedCaustic = plane(35.4, 20.4, new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: .08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, -1.665, -7.5, scene);
  seabedCaustic.rotation.x = -Math.PI / 2; seabedCaustic.renderOrder = 1;
  const waterVolume = box(35.9, 2.25, 20.9, MAT.waterSide, 0, -.72, -7.45, scene, false);
  waterVolume.castShadow = false; waterVolume.renderOrder = 2;
  // A small depth staff makes the transparent water section read as a physical model.
  box(.045, 1.45, .16, MAT.cream, 18.115, -.88, 2.35, scene, false);
  for (let i = 0; i < 6; i++) box(.055, .022, i % 2 ? .2 : .28, MAT.black, 18.145, -.28 - i * .24, 2.35, scene, false);
  const reflectionTarget = new THREE.WebGLRenderTarget(512, 512, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
  reflectionTarget.texture.colorSpace = THREE.SRGBColorSpace;
  const reflectionDummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  reflectionDummy.needsUpdate = true;
  const reflectionCamera = new THREE.PerspectiveCamera();
  const reflectionMatrix = new THREE.Matrix4();
  const puddleReflectionMatrix = new THREE.Matrix4();
  const reflectionPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.47);
  const waterUniforms = {
    uTime: { value: 0 }, uSun: { value: 1 }, uRain: { value: .6 }, uWind: { value: 0 }, uGustFront: { value: -99 },
    uReflection: { value: reflectionTarget.texture }, uReflectionMatrix: { value: reflectionMatrix },
    uBoats: { value: [new THREE.Vector4(-6.2, -9, 1.1, 2.5), new THREE.Vector4(-6.2, -3.7, 1.25, 2.8), new THREE.Vector4(-6.2, 1, 1.05, 2.3), new THREE.Vector4(4, -5, 1.2, 2.6)] }
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; uniform mat4 uReflectionMatrix; varying vec3 vW; varying float vD; varying vec4 vReflect;
      void main(){vec3 p=position; p.z+=sin(p.x*.72+uTime*.72)*.035+sin(p.y*1.31-uTime*.53)*.025;
      vReflect=uReflectionMatrix*vec4(position,1.);
      vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vec4 mv=viewMatrix*w; vD=length(mv.xyz);
      gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uTime; uniform float uSun; uniform float uRain; uniform float uWind; uniform float uGustFront; uniform vec4 uBoats[4]; uniform sampler2D uReflection; varying vec3 vW; varying float vD; varying vec4 vReflect;
      float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      void main(){
        float x=vW.x, z=vW.z, t=uTime;
        float gf=exp(-pow((z-uGustFront)*1.15,2.))*uWind;
        float w=sin(x*1.43+t*.72)*sin(z*1.17-t*.48)+.45*sin((x+z)*2.2-t*.9);
        w*=.78+uWind*.42; w+=gf*.75;
        float b=floor((w*.5+.5)*5.)/5.;
        vec3 c=mix(vec3(.12,.48,.49),vec3(.38,.76,.72),b);
        c+=vec3(.18,.28,.24)*gf*.22;
        for(int i=0;i<4;i++){
          vec4 q=uBoats[i]; float dx=abs(x-q.x); float dz=abs(z-q.y);
          float m=(1.-smoothstep(q.z*.35,q.z*.72,dx))*(1.-smoothstep(q.w*.35,q.w*.78,dz));
          vec2 cell=floor(vec2(x*3.1,(z+t*.24)*3.4)+float(i)*19.0);
          float blocks=step(.46,hash21(cell));
          float stripes=floor((sin((z+t*.34)*6.5+float(i)*2.)*.5+.5)*3.)/3.;
          float bl=mix(blocks,stripes,.32);
          vec3 rc=mix(vec3(.08,.35,.40),vec3(.79,.91,.84),bl);
          c=mix(c,rc,m*.6);
        }
        float lm=(1.-smoothstep(.45,1.05,abs(x-3.55)))*(1.-smoothstep(.8,1.8,abs(z+12.55)));
        float lb=floor((sin(z*8.+t*.22)*.5+.5)*3.)/3.;
        c=mix(c,mix(vec3(.82,.91,.85),vec3(.72,.31,.25),step(.5,lb)),lm*.38);
        float hm=(1.-smoothstep(2.8,4.8,abs(x-14.0)))*(1.-smoothstep(1.2,2.8,abs(z+11.8)));
        c=mix(c,vec3(.31,.57,.44),hm*.2);
        vec2 ruv=vReflect.xy/max(vReflect.w,.001);
        ruv+=vec2(sin(z*2.1+t*.8),cos(x*1.7-t*.6))*.0016;
        vec3 refl=texture2D(uReflection,clamp(ruv,vec2(.001),vec2(.999))).rgb;
        refl=floor(refl*7.0+.5)/7.0;
        c=mix(c,refl,.17);
        float edge=1.-smoothstep(.0,.65,abs(z-2.92));
        edge+=1.-smoothstep(.0,.55,abs(x+7.92)); edge=clamp(edge,0.,1.);
        float foam=step(.58,sin(x*5.+t*1.7)*sin(z*4.-t*1.2));
        c=mix(c,vec3(.91,.97,.90),edge*foam*.55);
        float g=step(.975,sin(x*8.7+t*1.9)*sin(z*10.4-t*1.25));
        c+=vec3(1.,.82,.43)*g*uSun*.48;
        float fog=smoothstep(54.,112.,vD); c=mix(c,vec3(.875,.953,.945),fog);
        gl_FragColor=vec4(c,.66);
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(35.9, 20.9, 70, 42), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.set(0, .47, -7.45); water.renderOrder = 3; scene.add(water);

  // Concrete seams, wet patches and puddles.
  for (let x = -16; x <= 16; x += 4) box(.022, .012, 14.7, MAT.concreteDark, x, 1.207, 10.5, scene, false);
  for (let z = 5; z <= 17; z += 4) box(35.7, .012, .022, MAT.concreteDark, 0, 1.208, z, scene, false);
  const wetMat = new THREE.MeshPhysicalMaterial({ color: 0x9fd7d1, transparent: true, opacity: .34, roughness: .05, metalness: .12, depthWrite: false });
  const puddleMat = new THREE.ShaderMaterial({
    uniforms: { uReflection: { value: reflectionTarget.texture }, uPuddleMatrix: { value: puddleReflectionMatrix }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform mat4 uPuddleMatrix; varying vec4 vR; varying vec3 vW;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vR=uPuddleMatrix*w;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform sampler2D uReflection; uniform float uTime; varying vec4 vR; varying vec3 vW;
      void main(){vec2 uv=vR.xy/max(vR.w,.001);uv+=vec2(sin(vW.z*3.1+uTime*.7),cos(vW.x*2.7-uTime*.5))*.002;
      vec3 r=texture2D(uReflection,clamp(uv,vec2(.001),vec2(.999))).rgb;r=floor(r*6.0+.5)/6.0;
      vec3 c=mix(vec3(.36,.64,.61),r,.64);float g=step(.93,sin(vW.x*13.+uTime)*sin(vW.z*11.-uTime*.7));
      c+=vec3(1.,.9,.65)*g*.16;gl_FragColor=vec4(c,.44);}`
  });
  const puddleMeshes = [];
  function puddle(cx, cz, sx, sz, rot) {
    const shape = new THREE.Shape();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, rr = .72 + random() * .28;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      i ? shape.lineTo(x, y) : shape.moveTo(x, y);
    }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), puddleMat);
    m.rotation.x = -Math.PI / 2; m.rotation.z = rot || 0; m.scale.set(sx, sz, 1); m.position.set(cx, 1.219, cz); m.renderOrder = 5; scene.add(m);
    for (let i = 0; i < 3; i++) {
      const r = plane(sx * (.35 + random() * .45), .08 + random() * .1, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xe9f4e9 : 0x5b9997, transparent: true, opacity: .26, depthWrite: false }), cx + (random() - .5) * sx, 1.224, cz + (random() - .5) * sz, scene);
      r.rotation.x = -Math.PI / 2; r.rotation.z = (random() - .5) * .3; r.renderOrder = 6;
    }
  }
  puddle(-2.5, 5.3, 2.3, 1.15, .3);
  puddle(7.5, 14.8, 2.5, .85, -.2);
  puddle(-10.8, 8.5, 1.3, 2.2, .1);
  puddle(1.2, 12.8, 1.6, .7, .5);
  // Posterized boat, mast and lamp reflections in the largest puddle.
  const puddleReflectMat = new THREE.MeshBasicMaterial({ color: 0xf2f7e9, transparent: true, opacity: .42, depthWrite: false });
  const puddleDarkMat = new THREE.MeshBasicMaterial({ color: 0x4f8f8d, transparent: true, opacity: .34, depthWrite: false });
  function flatReflect(w, d, mat, x, z, rot) {
    const p = plane(w, d, mat, x, 1.228, z, scene); p.rotation.x = -Math.PI / 2; p.rotation.z = rot || 0; p.renderOrder = 7; return p;
  }
  flatReflect(.78, .18, puddleReflectMat, -2.7, 5.25, .18);
  flatReflect(.5, .08, puddleDarkMat, -2.68, 5.43, .18);
  flatReflect(.035, .58, puddleReflectMat, -2.75, 5.0, .18);
  flatReflect(.045, .7, puddleDarkMat, -1.75, 5.45, -.1);
  flatReflect(.22, .045, puddleReflectMat, -1.75, 5.16, -.1);
  const quaySheen = plane(35.6, 14.6, new THREE.MeshPhysicalMaterial({ color: 0xdff7f1, transparent: true, opacity: .045, roughness: .2, metalness: .08, depthWrite: false }), 0, 1.223, 10.5, scene);
  quaySheen.rotation.x = -Math.PI / 2; quaySheen.renderOrder = 5;
  const puddleGullMat = new THREE.MeshBasicMaterial({ color: 0xf7fff4, transparent: true, opacity: 0, depthWrite: false });
  const puddleGull = new THREE.Group(); puddleGull.position.set(-2.5, 1.232, 5.3); scene.add(puddleGull);
  const pgBody = plane(.28, .07, puddleGullMat, 0, 0, 0, puddleGull); pgBody.rotation.x = -Math.PI / 2;
  const pgWingL = plane(.24, .07, puddleGullMat, -.17, .001, .02, puddleGull); pgWingL.rotation.x = -Math.PI / 2; pgWingL.rotation.z = -.45;
  const pgWingR = plane(.24, .07, puddleGullMat, .17, .001, .02, puddleGull); pgWingR.rotation.x = -Math.PI / 2; pgWingR.rotation.z = .45;

  // Warning curbs.
  box(25, .2, .28, MAT.stripe, 5.5, 1.27, 3.04, scene, true);
  box(.28, .2, 15.8, MAT.stripe, -7.97, 1.27, -4.95, scene, true);

  // Block seawalls with tide marks.
  function seawallLine(x0, x1, z0, z1, alongX) {
    const len = alongX ? x1 - x0 : z1 - z0;
    const count = Math.ceil(len / 1.35);
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < count; i++) {
        const off = (row % 2) * .62;
        const p = (i + .5) * len / count - off;
        if (p < .15 || p > len - .15) continue;
        const mat = random() > .55 ? MAT.concreteDark : MAT.concrete;
        const w = len / count - .045;
        if (alongX) box(w, .45, .2, mat, x0 + p, -1.42 + row * .46, z0, scene, false);
        else box(.2, .45, w, mat, x0, -1.42 + row * .46, z0 + p, scene, false);
      }
    }
  }
  seawallLine(-7.85, 18, 2.91, 0, true);
  seawallLine(-7.91, 0, -13, 2.9, false);
  const algaeMat = new THREE.MeshBasicMaterial({ color: 0x4f7f68, transparent: true, opacity: .34, depthWrite: false });
  box(25.6, .16, .025, algaeMat, 5.1, .5, 2.79, scene, false);
  box(.025, .18, 15.7, algaeMat, -8.09, .43, -5.05, scene, false);
  const tideMat = new THREE.MeshBasicMaterial({ color: 0x355f5b, transparent: true, opacity: .13, depthWrite: false });
  box(25.5, .07, .02, tideMat, 5.1, .12, 2.785, scene, false);
  box(25.5, .05, .02, tideMat, 5.1, .76, 2.785, scene, false);
  box(.02, .06, 15.6, tideMat, -8.105, .08, -5.05, scene, false);
  box(.02, .045, 15.6, tideMat, -8.105, .69, -5.05, scene, false);

  // Barnacles and shells along the wall.
  const barnacleMat = toon(0xd6d5bd);
  for (let i = 0; i < 76; i++) {
    const along = random() > .35;
    const x = along ? -7 + random() * 24.5 : -8.12;
    const z = along ? 2.78 : -12.5 + random() * 15;
    const y = -.95 + random() * 1.25;
    cylinder(.035 + random() * .045, .055 + random() * .04, .05 + random() * .06, 6, barnacleMat, x, y, z, scene, false);
  }
  for (let i = 0; i < 22; i++) sphere(.07 + random() * .05, MAT.cream, -8.13, -.8 + random() * 1.3, -12 + random() * 14, scene, 1.3, .55, .8);

  // Rusty ladder and mooring rings.
  const ladder = new THREE.Group(); ladder.position.set(-8.16, 0, -.8); scene.add(ladder);
  cylinderBetween(new THREE.Vector3(0, -1.45, -.34), new THREE.Vector3(0, 1.55, -.34), .035, .035, MAT.rust, ladder);
  cylinderBetween(new THREE.Vector3(0, -1.45, .34), new THREE.Vector3(0, 1.55, .34), .035, .035, MAT.rust, ladder);
  for (let y = -1.25; y < 1.5; y += .32) cylinderBetween(new THREE.Vector3(0, y, -.34), new THREE.Vector3(0, y, .34), .025, .025, MAT.rust, ladder);
  for (const z of [-10.5, -5.5, .2]) {
    const ring = torus(.16, .035, MAT.rust, -8.13, .78, z, scene); ring.rotation.y = Math.PI / 2;
    box(.08, .12, .12, MAT.iron, -8.08, .92, z, scene, false);
  }

  // Steps and low landing platform.
  for (let i = 0; i < 4; i++) box(3.6, .25, .62, MAT.concreteLight, -1.8, 1.08 - i * .21, 2.72 - i * .55, scene, true);
  box(4.1, .28, 1.55, MAT.concreteDark, -1.8, .34, .45, scene, true);
  for (const x of [-3.5, -.1]) cylinder(.035, .035, 1.05, 8, MAT.rust, x, .85, .35, scene, false);

  // Seabed pebbles, tire, chain and seaweed.
  const pebbleMat = toon(0x7e9890);
  for (let i = 0; i < 110; i++) {
    const x = -17 + random() * 34, z = -17 + random() * 19.5;
    if (x > -15.5 && x < -7.5 && z > -13) continue;
    sphere(.08 + random() * .18, random() > .5 ? pebbleMat : MAT.concreteDark, x, -1.62 + random() * .04, z, scene, 1.4, .55, 1);
  }
  const oldTire = torus(.52, .17, MAT.black, 14.7, -1.48, -5.4, scene); oldTire.rotation.x = Math.PI / 2; oldTire.rotation.z = .35;
  for (let i = 0; i < 16; i++) {
    const link = torus(.085, .022, MAT.rust, 13.9 - i * .17, -1.55 + Math.sin(i * .45) * .05, -4.7 + i * .12, scene);
    link.rotation.set(i % 2 ? Math.PI / 2 : 0, i * .28, .3);
  }
  const seaweeds = [];
  for (let i = 0; i < 11; i++) {
    const g = new THREE.Group();
    const x = -17 + random() * 34, z = -17 + random() * 19;
    if (x > -15.5 && x < -7.5 && z > -13) { i--; continue; }
    g.position.set(x, -1.62, z); scene.add(g);
    for (let j = 0; j < 4; j++) {
      const h = .45 + random() * .75;
      tube([[0, 0, 0], [(random() - .5) * .18, h * .45, (random() - .5) * .12], [(random() - .5) * .35, h, (random() - .5) * .25]], .018 + random() * .012, j % 2 ? MAT.green : MAT.leaf, g, 10);
    }
    seaweeds.push({ g, phase: random() * TAU });
  }

  // Fish under the water.
  const fishes = [];
  const fishMats = [toon(0xe3a15d), toon(0x77b8ad), toon(0xd7d6ad)];
  for (let i = 0; i < 13; i++) {
    const g = new THREE.Group();
    const school = i < 8;
    sphere(.11, fishMats[i % 3], 0, 0, 0, g, 1.8, .7, .65);
    const tail = cone(.1, .18, 3, fishMats[i % 3], .19, 0, 0, g); tail.rotation.z = -Math.PI / 2; tail.scale.z = .35;
    sphere(.018, MAT.black, -.13, .025, .052, g); sphere(.018, MAT.black, -.13, .025, -.052, g);
    scene.add(g);
    fishes.push({
      g, tail, phase: school ? i / 8 * TAU + random() * .12 : random() * TAU,
      radius: school ? 2.0 + random() * .65 : 1.2 + random() * 3.2,
      speed: school ? .145 + random() * .02 : .12 + random() * .12,
      cx: school ? 8.5 + (random() - .5) * 1.1 : 4 + random() * 11,
      cz: school ? -8.0 + (random() - .5) * 1.1 : -13 + random() * 12,
      y: -1.25 + random() * .55
    });
  }

  // Tetrapods.
  function tetrapod(x, y, z, s, rot) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(s); scene.add(g);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.55, 0), MAT.concrete); core.castShadow = true; g.add(core); outline(core, 20);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + .35;
      const end = new THREE.Vector3(Math.cos(a) * 1.05, -.35, Math.sin(a) * 1.05);
      cylinderBetween(new THREE.Vector3(Math.cos(a) * .18, .18, Math.sin(a) * .18), end, .27, .2, i % 2 ? MAT.concreteDark : MAT.concrete, g, 7);
      sphere(.22, MAT.concrete, end.x, end.y, end.z, g);
    }
    return g;
  }
  const tetrapods = [tetrapod(16.2, .45, 1.1, 1.05, .3), tetrapod(17.0, .28, -.9, .8, 1.2), tetrapod(-16.4, .3, -14.5, 1.0, .8), tetrapod(14.6, .25, -16.3, .9, .2), tetrapod(1.0, .28, -14.55, .72, .5), tetrapod(2.35, .22, -15.15, .58, 1.4)];

  // Foam and ripple rings.
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xf4fff5, transparent: true, opacity: .7, depthWrite: false });
  const foams = [];
  for (let i = 0; i < 32; i++) {
    let x, z;
    if (i < 14) { x = 14.5 + random() * 3.4; z = -.8 + random() * 3.6; }
    else if (i < 20) { x = .2 + random() * 3.8; z = -15.6 + random() * 2.6; }
    else { x = -16.8 + random() * 2.2; z = -15.8 + random() * 2.4; }
    const m = sphere(.1 + random() * .16, foamMat, x, .52, z, scene, 1.7, .22, 1);
    foams.push({ m, phase: random() * TAU, base: .1 + random() * .12 });
  }
  const ripples = [];
  for (let i = 0; i < 28; i++) {
    const onLand = i > 19;
    const mat = new THREE.MeshBasicMaterial({ color: 0xe8fff4, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(new THREE.RingGeometry(.88, 1, 28), mat);
    m.rotation.x = -Math.PI / 2;
    if (onLand) m.position.set(-4 + random() * 10, 1.229, 4.3 + random() * 3);
    else m.position.set(-6 + random() * 23, .493, -16 + random() * 18);
    m.renderOrder = 7; scene.add(m); ripples.push({ m, phase: random(), speed: .22 + random() * .25 });
  }

  // Bollards, lamps and overhead wires.
  function makeBollard(x, z) {
    const g = new THREE.Group(); g.position.set(x, 1.2, z); scene.add(g);
    cylinder(.25, .3, .12, 12, MAT.iron, 0, .06, 0, g, true);
    cylinder(.14, .19, .62, 12, MAT.black, 0, .4, 0, g, true);
    const cap = cylinder(.22, .22, .12, 12, MAT.black, 0, .74, 0, g, true);
    box(.58, .1, .13, MAT.black, 0, .65, 0, g, false);
    for (let i = 0; i < 3; i++) {
      const wrap = torus(.172 + i * .004, .024, i === 1 ? MAT.ropeWet : MAT.rope, .01 * i, .32 + i * .09, .015, g);
      wrap.rotation.x = Math.PI / 2; wrap.rotation.z = .08 * i;
    }
    tube([[.12, .68, .04], [.2, .3, .08], [.14, -.18, .12], [.22, -.72, .16]], .022, MAT.rope, g, 12);
    tube([[.14, -.12, .12], [.2, -.42, .14], [.22, -.72, .16]], .024, MAT.ropeWet, g, 8);
    return g;
  }
  const bollards = [makeBollard(-8.48, -10.5), makeBollard(-8.48, -5.4), makeBollard(-8.48, .15), makeBollard(-14.8, 4.2)];

  const lampLights = [];
  const lampDrips = [];
  function makeLamp(x, z, h) {
    const g = new THREE.Group(); g.position.set(x, 1.2, z); scene.add(g);
    cylinder(.09, .14, h, 10, MAT.iron, 0, h / 2, 0, g, true);
    cylinder(.24, .3, .16, 12, MAT.iron, 0, .08, 0, g, true);
    tube([[0, h - .05, 0], [0, h + .22, 0], [.35, h + .42, 0], [.72, h + .35, 0]], .055, MAT.iron, g, 12);
    const ring = torus(.32, .055, MAT.glow, .78, h + .24, 0, g); ring.rotation.x = Math.PI / 2;
    const inner = torus(.25, .018, MAT.cream, .78, h + .24, 0, g); inner.rotation.x = Math.PI / 2;
    glowSprite(g, .78, h + .24, 0, 1.15, .28);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU; sphere(.022, MAT.glow, .78 + Math.cos(a) * .31, h + .18 - (i % 2) * .05, Math.sin(a) * .31, g, .7, 1.4, .7);
    }
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU; sphere(.012 + random() * .007, MAT.bead, .78 + Math.cos(a) * .315, h + .28 + random() * .025, Math.sin(a) * .315, g, .8, 1.2, .8);
    }
    const drip = sphere(.024, MAT.glow, 1.04, h + .12, .04, g, .7, 1.4, .7);
    lampDrips.push({ drip, phase: random(), top: h + .12 });
    const light = new THREE.PointLight(0xffd99a, .35, 7, 2); light.position.set(.78, h + .2, 0); g.add(light); lampLights.push(light);
    return g;
  }
  const lampPosts = [makeLamp(-5.9, 5.2, 4.7), makeLamp(3.3, 14.9, 4.4), makeLamp(-13.2, 12.8, 4.5)];
  for (let i = 0; i < lampPosts.length - 1; i++) {
    const a = lampPosts[i].position, b = lampPosts[i + 1].position;
    tube([[a.x, 6.0, a.z], [(a.x + b.x) / 2, 5.35, (a.z + b.z) / 2], [b.x, 5.85, b.z]], .018, MAT.black, scene, 28);
  }
  tube([[-5.9, 6.0, 5.2], [-9, 5.55, 1.2], [-13.2, 5.9, 12.8]], .015, MAT.black, scene, 30);

  // Crates, baskets and small quay props.
  function fishCrate(x, y, z, parent, blue) {
    const g = new THREE.Group(); g.position.set(x, y, z); (parent || scene).add(g);
    const mat = blue ? MAT.blue : MAT.cream;
    box(1.05, .46, .72, mat, 0, .23, 0, g, true);
    box(.9, .06, .58, blue ? MAT.navy : MAT.concreteDark, 0, .48, 0, g, false);
    for (let i = -1; i <= 1; i++) {
      box(.18, .12, .018, blue ? MAT.navy : MAT.concreteDark, i * .28, .25, .368, g, false);
      box(.018, .12, .18, blue ? MAT.navy : MAT.concreteDark, .534, .25, i * .17, g, false);
    }
    return g;
  }
  function crateStack(x, z, levels, parent) {
    const g = new THREE.Group(); g.position.set(x, parent ? .18 : 1.2, z); (parent || scene).add(g);
    for (let l = 0; l < levels; l++) for (let i = 0; i < 2; i++) fishCrate((i - .5) * 1.12, l * .51, (random() - .5) * .08, g, false);
    return g;
  }
  crateStack(1.7, 12.8, 3);
  crateStack(3.0, 13.1, 2);
  crateStack(-12.9, 7.2, 2);
  const blueBaskets = new THREE.Group(); blueBaskets.position.set(6.9, 1.2, 13.5); scene.add(blueBaskets);
  fishCrate(0, 0, 0, blueBaskets, true); fishCrate(.25, .51, .05, blueBaskets, true); fishCrate(.05, 1.02, 0, blueBaskets, true);

  // Drying net, floats and wind objects.
  const netRack = new THREE.Group(); netRack.position.set(-3.8, 1.2, 8.6); scene.add(netRack);
  for (const x of [-1.65, 1.65]) cylinder(.045, .055, 2.65, 8, MAT.woodDark, x, 1.32, 0, netRack, false);
  cylinderBetween(new THREE.Vector3(-1.8, 2.58, 0), new THREE.Vector3(1.8, 2.58, 0), .045, .045, MAT.woodDark, netRack);
  const netGeo = new THREE.PlaneGeometry(3.05, 1.9, 14, 8);
  const netBase = netGeo.attributes.position.array.slice();
  const netLines = new THREE.LineSegments(new THREE.WireframeGeometry(netGeo), MAT.net);
  const netWireBase = netLines.geometry.attributes.position.array.slice();
  netLines.position.set(0, 1.55, .02); netRack.add(netLines);
  const floatString = new THREE.Group(); floatString.position.set(-2.0, 1.2, 7.1); scene.add(floatString);
  tube([[-1.6, .2, 0], [-.8, .12, .12], [0, .18, -.05], [.8, .1, .1], [1.6, .22, 0]], .018, MAT.rope, floatString, 24);
  for (let i = 0; i < 11; i++) sphere(.085, i % 3 ? MAT.orange : MAT.cream, -1.55 + i * .31, .18 + Math.sin(i * .8) * .07, Math.sin(i * .7) * .09, floatString);

  function windsock(x, z) {
    const g = new THREE.Group(); g.position.set(x, 1.2, z); scene.add(g);
    cylinder(.045, .075, 4.8, 9, MAT.iron, 0, 2.4, 0, g, true);
    const pivot = new THREE.Group(); pivot.position.y = 4.65; g.add(pivot);
    const sock = new THREE.Group(); pivot.add(sock);
    for (let i = 0; i < 5; i++) {
      const r = .29 - i * .037;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r * .9, r, .28, 12, 1, true), i % 2 ? MAT.cream : MAT.orange);
      seg.rotation.z = -Math.PI / 2; seg.position.x = .16 + i * .27; seg.castShadow = true; sock.add(seg); outline(seg, 30, .35);
    }
    torus(.28, .025, MAT.iron, .02, 0, 0, sock).rotation.y = Math.PI / 2;
    return { g, pivot, sock };
  }
  const windSock = windsock(-6.2, 11.4);
  const flags = [];
  function flag(x, y, z, color) {
    cylinder(.025, .035, 2.2, 7, MAT.iron, x, y + 1.1, z, scene, false);
    const geo = new THREE.PlaneGeometry(.85, .5, 8, 3);
    const m = new THREE.Mesh(geo, toon(color, { side: THREE.DoubleSide })); m.position.set(x + .43, y + 1.85, z); scene.add(m);
    flags.push({ m, base: geo.attributes.position.array.slice(), phase: random() * TAU });
  }
  flag(-13.5, 1.2, 3.8, 0xe4b94e); flag(9.4, 1.2, 13.8, 0x6ba5a0);

  // Winch, small crane, buoy, net and bucket.
  const winch = new THREE.Group(); winch.position.set(-13.1, 1.2, 3.1); scene.add(winch);
  box(1.25, .18, .8, MAT.rust, 0, .09, 0, winch, true);
  const drum = cylinder(.28, .28, .75, 14, MAT.iron, 0, .48, 0, winch, true); drum.rotation.z = Math.PI / 2;
  for (const x of [-.43, .43]) {
    const side = cylinder(.38, .38, .07, 14, MAT.rust, x, .48, 0, winch, true); side.rotation.z = Math.PI / 2;
  }
  cylinderBetween(new THREE.Vector3(.48, .48, 0), new THREE.Vector3(.48, .48, .42), .03, .03, MAT.rust, winch);
  cylinderBetween(new THREE.Vector3(.48, .48, .42), new THREE.Vector3(.7, .48, .42), .04, .04, MAT.black, winch);
  const crane = new THREE.Group(); crane.position.set(-14.2, 1.2, 1.0); scene.add(crane);
  cylinder(.11, .16, 3.4, 10, MAT.iron, 0, 1.7, 0, crane, true);
  cylinderBetween(new THREE.Vector3(0, 3.25, 0), new THREE.Vector3(2.15, 4.15, 0), .09, .065, MAT.rust, crane);
  cylinderBetween(new THREE.Vector3(0, 2.1, 0), new THREE.Vector3(1.25, 3.55, 0), .045, .045, MAT.iron, crane);
  tube([[2.1, 4.1, 0], [2.1, 2.35, 0]], .018, MAT.black, crane, 4);
  const hook = torus(.12, .028, MAT.rust, 2.1, 2.25, 0, crane, Math.PI * 1.55); hook.rotation.z = .4;
  const buoy = new THREE.Group(); buoy.position.set(10.8, .55, -1.2); scene.add(buoy);
  sphere(.38, MAT.orange, 0, .18, 0, buoy, 1, .8, 1);
  cylinder(.09, .13, .55, 9, MAT.orange, 0, .58, 0, buoy, true);
  torus(.12, .025, MAT.iron, 0, .88, 0, buoy).rotation.x = Math.PI / 2;
  labelPlane(.38, .22, labelTexture('07', { w: 128, h: 80, bg: '#d8c885', color: '#54635b', fontSize: 46, border: false }), 0, .25, .36, buoy);
  const bucket = cylinder(.25, .2, .42, 12, MAT.silver, -16.18, 1.41, 6.2, scene, true);
  torus(.24, .018, MAT.iron, -16.18, 1.64, 6.2, scene, Math.PI).rotation.x = Math.PI / 2;
  box(.28, 1.05, 3.3, MAT.concreteDark, -16.62, 1.72, 5.8, scene, true);
  box(.4, .1, 3.45, MAT.concreteLight, -16.62, 2.29, 5.8, scene, true);
  const longNet = tube([[-16.1, 1.25, 5.4], [-15.9, 2.6, 5.2], [-15.35, 3.2, 5.0]], .028, MAT.woodDark, scene, 10);
  const netHead = torus(.32, .025, MAT.iron, -15.3, 3.2, 5.0, scene); netHead.rotation.x = Math.PI / 2;

  // Slipway and upside-down wooden dinghy.
  const ramp = box(3.4, .18, 5.2, MAT.concreteDark, 4.6, .77, 1.05, scene, true); ramp.rotation.x = -.19;
  for (let i = 0; i < 7; i++) box(3.25, .035, .07, MAT.iron, 4.6, 1.27 - i * .19, 3.1 - i * .66, scene, false);
  const slipSkiff = new THREE.Group(); slipSkiff.position.set(4.6, 1.28, 1.45); slipSkiff.rotation.x = Math.PI + .17; slipSkiff.rotation.z = .04; slipSkiff.scale.setScalar(.82); scene.add(slipSkiff);
  const slipHull = createHull(2.8, 1.1, .38, MAT.wood, MAT.woodDark); slipSkiff.add(slipHull); outline(slipHull, 26, .55); silhouette(slipHull, 1.018, .8);
  for (const z of [-.55, .45]) box(.86, .07, .18, MAT.woodDark, 0, .37, z, slipSkiff, false);
  const dinghy = new THREE.Group(); dinghy.position.set(.2, 2.12, 7.35); dinghy.rotation.x = Math.PI; dinghy.rotation.z = .08; scene.add(dinghy);
  const dinghyHull = createHull(3.25, 1.35, .48, MAT.wood, MAT.woodDark); dinghy.add(dinghyHull); outline(dinghyHull, 24, .6); silhouette(dinghyHull, 1.015, .85);
  for (const z of [-.7, .25]) box(1.08, .08, .22, MAT.woodDark, 0, .46, z, dinghy, false);
  box(.75, .08, .18, MAT.woodDark, 0, .12, 1.35, dinghy, false);
  for (const x of [-.75, .75]) box(.12, .35, .22, MAT.wood, x, -.18, .6, dinghy, false);
  for (const z of [6.45, 8.15]) {
    box(1.65, .1, .18, MAT.woodDark, .2, 1.62, z, scene, false);
    for (const x of [-.48, .88]) box(.11, .4, .13, MAT.woodDark, x, 1.4, z, scene, false);
  }

  // Instrument cases and transparent umbrella.
  const cases = new THREE.Group(); cases.position.set(-2.2, 1.2, 5.7); cases.rotation.y = -.12; scene.add(cases);
  function instrumentCase(x, z, w) {
    const g = new THREE.Group(); g.position.set(x, 0, z); cases.add(g);
    box(w, .34, .82, MAT.silver, 0, .19, 0, g, true);
    box(w + .03, .05, .84, MAT.iron, 0, .38, 0, g, false);
    for (const xx of [-w * .32, w * .32]) box(.09, .12, .03, MAT.black, xx, .23, .425, g, false);
    box(.24, .035, .05, MAT.iron, 0, .26, .44, g, false);
    for (const xx of [-w / 2 + .04, w / 2 - .04]) for (const zz of [-.34, .34]) sphere(.045, MAT.iron, xx, .02, zz, g);
  }
  instrumentCase(-.55, 0, 1.25); instrumentCase(.72, .08, 1.05);
  const umbrella = new THREE.Group(); umbrella.position.set(-4.45, 1.2, 4.75); umbrella.rotation.z = -.24; umbrella.rotation.x = .13; scene.add(umbrella);
  cylinder(.018, .018, 1.75, 8, MAT.silver, 0, .88, 0, umbrella, false);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(.92, .34, 16, 1, true), MAT.umbrella); canopy.position.y = 1.78; umbrella.add(canopy); outline(canopy, 40, .26);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU;
    const rr = .36 + random() * .45;
    tube([[0, 1.95, 0], [Math.cos(a) * .46, 1.84, Math.sin(a) * .46], [Math.cos(a) * .9, 1.62, Math.sin(a) * .9]], .008, MAT.silver, umbrella, 6);
    sphere(.016 + random() * .008, MAT.bead, Math.cos(a) * rr, 1.97 - rr / .9 * .33, Math.sin(a) * rr, umbrella, .8, 1.1, .8);
  }
  tube([[0, .05, 0], [0, -.18, 0], [.18, -.28, 0], [.3, -.18, 0]], .022, MAT.woodDark, umbrella, 12);
  const umbrellaDrops = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    const d = sphere(.025, MAT.glow, Math.cos(a) * .87, 1.62 + random() * .08, Math.sin(a) * .87, umbrella, .7, 1.35, .7);
    umbrellaDrops.push({ d, phase: random(), y: 1.62 });
  }

  // Port sign.
  const signGroup = new THREE.Group(); signGroup.position.set(7.9, 1.2, 15.65); signGroup.rotation.y = -.08; scene.add(signGroup);
  for (const x of [-1.25, 1.25]) box(.09, 2.25, .09, MAT.woodDark, x, 1.12, 0, signGroup, false);
  box(2.85, 1.35, .12, MAT.woodDark, 0, 1.72, 0, signGroup, true);
  labelPlane(2.65, 1.16, labelTexture(['日 向 渔 港', '注意落水 · 请勿靠近'], { bg: '#d9ddc8', color: '#476664', fontSize: 48, worn: true }), 0, 1.72, .065, signGroup);
  // Foreground drain, bollard and a loose coil keep the broad quay from feeling empty.
  box(1.55, .025, .72, MAT.iron, 6.2, 1.218, 16.35, scene, false);
  for (let i = 0; i < 9; i++) box(.055, .018, .58, MAT.black, 5.58 + i * .155, 1.235, 16.35, scene, false);
  makeBollard(14.9, 15.9);
  const looseCoil = torus(.42, .035, MAT.rope, 13.9, 1.25, 16.35, scene); looseCoil.rotation.x = Math.PI / 2;
  const looseCoil2 = torus(.3, .03, MAT.rope, 13.9, 1.27, 16.35, scene); looseCoil2.rotation.x = Math.PI / 2;
  const fishCart = new THREE.Group(); fishCart.position.set(-6.7, 1.2, 15.1); fishCart.rotation.y = .18; scene.add(fishCart);
  box(1.9, .14, 1.15, MAT.woodDark, 0, .55, 0, fishCart, true);
  for (const x of [-.78, .78]) for (const z of [-.43, .43]) {
    const wheel = cylinder(.22, .22, .1, 12, MAT.iron, x, .23, z, fishCart, true); wheel.rotation.z = Math.PI / 2;
    const hub = cylinder(.07, .07, .12, 10, MAT.rust, x, .23, z, fishCart, false); hub.rotation.z = Math.PI / 2;
  }
  tube([[-.72, .58, .5], [-.72, 1.25, 1.25], [-.72, 1.38, 1.55]], .035, MAT.rust, fishCart, 10);
  tube([[.72, .58, .5], [.72, 1.25, 1.25], [.72, 1.38, 1.55]], .035, MAT.rust, fishCart, 10);
  cylinderBetween(new THREE.Vector3(-.72, 1.38, 1.55), new THREE.Vector3(.72, 1.38, 1.55), .04, .04, MAT.woodDark, fishCart);
  fishCrate(-.47, .63, -.05, fishCart, false); fishCrate(.47, .63, -.02, fishCart, false);

  // Warehouse.
  const warehouse = new THREE.Group(); warehouse.position.set(4.7, 1.2, 9.7); scene.add(warehouse);
  box(8.2, .18, 6.2, MAT.concreteDark, 0, .09, 0, warehouse, true);
  box(8, 4.5, .22, MAT.cream, 0, 2.3, -3, warehouse, true);
  box(.22, 4.5, 6, MAT.cream, -4, 2.3, 0, warehouse, true);
  box(.22, 4.5, 6, MAT.cream, 4, 2.3, 0, warehouse, true);
  box(1.8, 4.5, .22, MAT.cream, -3.1, 2.3, 3, warehouse, true);
  box(1.8, 4.5, .22, MAT.cream, 3.1, 2.3, 3, warehouse, true);
  box(4.4, 1.15, .22, MAT.cream, 0, 3.93, 3, warehouse, true);
  const roofL = box(4.65, .18, 6.7, MAT.roof, -2.05, 4.92, 0, warehouse, true); roofL.rotation.z = .19;
  const roofR = box(4.65, .18, 6.7, MAT.roof, 2.05, 4.92, 0, warehouse, true); roofR.rotation.z = -.19;
  box(8.6, .16, .18, MAT.iron, 0, 4.57, 3.25, warehouse, false);
  box(8.5, .09, .14, MAT.iron, 0, 4.55, 3.36, warehouse, false);
  cylinder(.045, .055, 4.25, 8, MAT.iron, 3.95, 2.35, 3.37, warehouse, false);
  tube([[3.95, 4.48, 3.37], [3.95, 4.62, 3.37], [3.72, 4.68, 3.37]], .045, MAT.iron, warehouse, 8);
  tube([[3.95, .28, 3.37], [3.95, .16, 3.37], [4.12, .12, 3.37]], .045, MAT.iron, warehouse, 8);
  sphere(.026, MAT.glow, 4.13, .08, 3.37, warehouse, .7, 1.4, .7);
  // Half-raised roller door.
  for (let i = 0; i < 9; i++) box(4.35, .145, .09, i % 2 ? MAT.silver : MAT.concreteLight, 0, 3.0 + i * .15, 3.08, warehouse, false);
  box(4.45, .12, .14, MAT.iron, 0, 2.91, 3.09, warehouse, false);
  labelPlane(2.8, .62, labelTexture('渔 协 仓 库', { bg: '#e5e2cd', color: '#426261', fontSize: 56, worn: true }), 0, 4.02, 3.125, warehouse);
  // High windows.
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xd8f1e5, transparent: true, opacity: .78 });
  for (const x of [-2.5, 0, 2.5]) {
    box(1.45, .85, .035, windowMat, x, 3.65, -3.13, warehouse, false);
    box(1.55, .08, .06, MAT.iron, x, 4.1, -3.15, warehouse, false);
    box(1.55, .08, .06, MAT.iron, x, 3.2, -3.15, warehouse, false);
    box(.06, .9, .06, MAT.iron, x, 3.65, -3.15, warehouse, false);
  }
  // Side high windows catch the low afternoon sun and are visible from the quay.
  for (const z of [-1.8, 0, 1.8]) {
    box(.035, .85, 1.45, windowMat, 4.13, 3.65, z, warehouse, false);
    box(.06, .08, 1.55, MAT.iron, 4.15, 4.1, z, warehouse, false);
    box(.06, .08, 1.55, MAT.iron, 4.15, 3.2, z, warehouse, false);
    box(.06, .9, .06, MAT.iron, 4.15, 3.65, z, warehouse, false);
  }
  // Interior crates, freezer, scale, boots and auction board.
  crateStack(-2.55, -1.8, 3, warehouse); crateStack(-1.25, -2.0, 2, warehouse); crateStack(2.75, -1.7, 2, warehouse);
  box(1.25, 1.55, .85, MAT.silver, 1.65, .86, 1.72, warehouse, true);
  box(1.18, .06, .8, MAT.cream, 1.65, 1.66, 1.72, warehouse, false);
  box(.35, .06, .04, MAT.iron, 1.65, 1.28, 2.16, warehouse, false);
  const scaleBase = box(.9, .14, .75, MAT.iron, .55, .2, .8, warehouse, true);
  cylinder(.06, .06, .75, 8, MAT.iron, .55, .62, .8, warehouse, false);
  const scalePan = cylinder(.38, .3, .1, 16, MAT.silver, .55, 1.02, .8, warehouse, true);
  const scaleDial = cylinder(.19, .19, .045, 20, MAT.cream, .55, .76, 1.18, warehouse, true); scaleDial.rotation.x = Math.PI / 2;
  for (let i = 0; i < 9; i++) {
    const a = -.75 * Math.PI + i / 8 * 1.5 * Math.PI;
    const tick = box(.014, .045, .012, MAT.black, .55 + Math.sin(a) * .14, .76 + Math.cos(a) * .14, 1.208, warehouse, false); tick.rotation.z = -a;
  }
  const scaleNeedle = box(.014, .13, .014, MAT.rust, .59, .8, 1.218, warehouse, false); scaleNeedle.rotation.z = -.55;
  const workLamp = new THREE.Group(); workLamp.position.set(.15, 3.55, -.6); warehouse.add(workLamp);
  cylinder(.012, .012, .7, 6, MAT.black, 0, .35, 0, workLamp, false);
  cone(.26, .18, 12, MAT.green, 0, -.05, 0, workLamp, true);
  sphere(.075, MAT.glow, 0, -.15, 0, workLamp);
  glowSprite(workLamp, 0, -.17, 0, .7, .12);
  const storeCoil = torus(.32, .035, MAT.rope, 2.95, .25, 1.85, warehouse); storeCoil.rotation.x = Math.PI / 2;
  const storeCoil2 = torus(.23, .03, MAT.ropeWet, 2.95, .29, 1.85, warehouse); storeCoil2.rotation.x = Math.PI / 2;
  labelPlane(1.65, 1.1, boardTex, -2.7, 2.4, -2.86, warehouse);
  for (let i = 0; i < 3; i++) {
    const boot = new THREE.Group(); boot.position.set(-3.72, .55 + i * .48, 1.5); warehouse.add(boot);
    cylinder(.11, .13, .42, 9, MAT.yellow, 0, .2, 0, boot, false);
    box(.2, .14, .34, MAT.yellow, 0, -.02, .08, boot, false);
  }
  // Ice and wet floor.
  for (let i = 0; i < 18; i++) {
    const ice = box(.12 + random() * .18, .05 + random() * .08, .1 + random() * .16, new THREE.MeshPhysicalMaterial({ color: 0xd9fff4, transparent: true, opacity: .62, roughness: .1 }), -3 + random() * 6, .22, -1 + random() * 3.4, warehouse, false);
    ice.rotation.y = random() * TAU;
  }
  const floorWet = plane(5.8, 3.6, wetMat, 0, .195, .25, warehouse); floorWet.rotation.x = -Math.PI / 2;
  // Golden light shafts from high windows.
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffe4a2, transparent: true, opacity: .065, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const shafts = [];
  for (let i = 0; i < 3; i++) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.35, 1.0, 4.7, 4, 1, true), shaftMat.clone());
    shaft.position.set(-2.5 + i * 2.5, 2.35, -1.5); shaft.rotation.x = -.33; warehouse.add(shaft); shafts.push(shaft);
  }
  for (let i = 0; i < 2; i++) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.28, .85, 4.4, 4, 1, true), shaftMat.clone());
    shaft.position.set(2.35, 2.3, -1.35 + i * 2.0); shaft.rotation.z = .52; shaft.rotation.x = .12; warehouse.add(shaft); shafts.push(shaft);
  }
  const ceilingCaustic = plane(7.3, 5.2, new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 4.47, 0, warehouse);
  ceilingCaustic.rotation.x = Math.PI / 2;
  // A small roof monitor makes the slowly swaying water-light on the ceiling visible from outside.
  const skylight = new THREE.Group(); skylight.position.set(1.45, 5.32, -.15); warehouse.add(skylight);
  for (const z of [-.82, .82]) box(2.55, .1, .09, MAT.iron, 0, 0, z, skylight, false);
  for (const x of [-1.23, 1.23]) box(.09, .1, 1.7, MAT.iron, x, 0, 0, skylight, false);
  const skylightGlass = plane(2.35, 1.5, MAT.glass, 0, .02, 0, skylight); skylightGlass.rotation.x = -Math.PI / 2;
  const skylightCausticMat = new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const skylightCaustic = plane(2.25, 1.4, skylightCausticMat, 0, -.025, 0, skylight); skylightCaustic.rotation.x = -Math.PI / 2;

  // Waiting room with visible interior.
  const waiting = new THREE.Group(); waiting.position.set(13.1, 1.2, 9.4); scene.add(waiting);
  box(5.6, .18, 5.2, MAT.concreteDark, 0, .09, 0, waiting, true);
  box(5.4, 3.65, .18, MAT.cream, 0, 1.9, -2.55, waiting, true);
  box(.18, 3.65, 5.1, MAT.cream, -2.7, 1.9, 0, waiting, true);
  box(5.9, .18, 5.7, MAT.roof, 0, 3.82, 0, waiting, true);
  // Front and side glazing.
  box(5.25, 3.15, .035, MAT.glass, 0, 1.78, 2.55, waiting, false);
  box(.035, 3.15, 5.0, MAT.glass, 2.7, 1.78, 0, waiting, false);
  const glassGlintMat = new THREE.MeshBasicMaterial({ color: 0xf4fff8, transparent: true, opacity: .12, depthWrite: false, side: THREE.DoubleSide });
  const frontGlint = plane(.11, 2.55, glassGlintMat, -1.85, 1.85, 2.575, waiting); frontGlint.rotation.z = -.24;
  const frontGlint2 = plane(.045, 1.55, glassGlintMat, 1.95, 2.15, 2.576, waiting); frontGlint2.rotation.z = -.24;
  const sideGlint = plane(.08, 2.3, glassGlintMat, 2.725, 1.9, .9, waiting); sideGlint.rotation.y = Math.PI / 2; sideGlint.rotation.z = -.2;
  for (const x of [-2.65, -1.32, 0, 1.32, 2.65]) box(.07, 3.4, .09, MAT.iron, x, 1.82, 2.58, waiting, false);
  for (const z of [-2.5, -1.25, 0, 1.25, 2.5]) box(.09, 3.4, .07, MAT.iron, 2.73, 1.82, z, waiting, false);
  box(5.5, .09, .12, MAT.iron, 0, .3, 2.58, waiting, false);
  box(5.5, .09, .12, MAT.iron, 0, 3.42, 2.58, waiting, false);
  box(.12, .09, 5.2, MAT.iron, 2.73, .3, 0, waiting, false);
  box(.12, .09, 5.2, MAT.iron, 2.73, 3.42, 0, waiting, false);
  labelPlane(2.25, .52, labelTexture('候 船 室', { bg: '#e4e2cf', color: '#476664', fontSize: 54, worn: true }), 0, 3.57, 2.61, waiting);
  // Bench.
  for (const x of [-1.5, 1.5]) box(.12, .65, .55, MAT.woodDark, x, .42, -1.45, waiting, false);
  for (let i = 0; i < 3; i++) box(4.1, .1, .19, MAT.wood, 0, .72, -1.65 + i * .22, waiting, false);
  for (let i = 0; i < 2; i++) box(4.1, .18, .09, MAT.wood, 0, 1.05 + i * .24, -1.86, waiting, false);
  labelPlane(1.45, .95, timetableTex, -1.35, 2.45, -2.44, waiting);
  // Old radio on a small cabinet.
  box(.95, .7, .4, MAT.woodDark, 1.5, .52, -2.15, waiting, true);
  box(.95, .56, .34, MAT.woodDark, 1.5, 1.15, -2.15, waiting, true);
  box(.55, .34, .02, MAT.cream, 1.28, 1.16, -1.965, waiting, false);
  for (let i = 0; i < 5; i++) box(.025, .25, .02, MAT.iron, 1.08 + i * .095, 1.16, -1.95, waiting, false);
  const radioDial = cylinder(.09, .09, .03, 12, MAT.silver, 1.85, 1.16, -1.95, waiting, false); radioDial.rotation.x = Math.PI / 2;
  cylinderBetween(new THREE.Vector3(1.86, 1.43, -2.15), new THREE.Vector3(2.12, 1.94, -2.2), .008, .005, MAT.iron, waiting, 5);
  // Kettle and pothos.
  cylinder(.18, .22, .35, 12, MAT.silver, 2.15, .36, -1.8, waiting, true);
  tube([[2.15, .54, -1.8], [2.32, .6, -1.8], [2.38, .44, -1.8]], .025, MAT.iron, waiting, 8);
  cylinder(.25, .19, .4, 12, MAT.rust, -2.15, .35, -1.9, waiting, true);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU; sphere(.16, i % 2 ? MAT.leaf : MAT.leafLight, -2.15 + Math.cos(a) * .22, .72 + random() * .35, -1.9 + Math.sin(a) * .2, waiting, 1.3, .45, .8);
  }
  // Slightly crooked clock with a dark rim and readable hour marks.
  const clock = new THREE.Group(); clock.position.set(1.45, 2.72, -2.43); clock.rotation.z = -.08; waiting.add(clock);
  const clockFace = cylinder(.42, .42, .07, 28, MAT.cream, 0, 0, 0, clock, true); clockFace.rotation.x = Math.PI / 2;
  torus(.42, .026, MAT.iron, 0, 0, .045, clock);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    const tick = box(.018, i % 3 ? .055 : .085, .018, MAT.black, Math.sin(a) * .33, Math.cos(a) * .33, .052, clock, false);
    tick.rotation.z = -a;
  }
  box(.028, .25, .025, MAT.black, 0, .1, .06, clock, false); const hand = box(.19, .028, .025, MAT.black, .07, 0, .06, clock, false); hand.rotation.z = .42;
  const waitLight = new THREE.PointLight(0xffdda6, .55, 7, 2); waitLight.position.set(0, 3.1, 0); waiting.add(waitLight);

  // Vending machine with rusty awning.
  const vending = new THREE.Group(); vending.position.set(10.1, 1.2, 14.0); vending.rotation.y = -.06; scene.add(vending);
  box(1.45, 2.65, .85, MAT.red, 0, 1.33, 0, vending, true);
  box(1.18, 1.55, .035, new THREE.MeshBasicMaterial({ color: 0xeaf7e9 }), 0, 1.63, .445, vending, false);
  glowSprite(vending, 0, 1.63, .49, 1.75, .11, 0xeaffdf);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 5; i++) {
    const colors = [0xd96c52, 0x6ba5a0, 0xe2bd55, 0x7d9fc0, 0xe8e4ce];
    cylinder(.065, .065, .19, 8, toon(colors[(i + row) % colors.length]), -.43 + i * .215, 1.12 + row * .42, .49, vending, false);
  }
  box(.65, .16, .04, MAT.black, 0, .46, .46, vending, false);
  for (let i = 0; i < 5; i++) box(.018, .18 + random() * .35, .012, MAT.rust, -.63 + i * .31, .78 + random() * .25, .435, vending, false);
  labelPlane(1.05, .24, labelTexture('冷 饮', { w: 256, h: 64, bg: '#e8eee0', color: '#4d7775', fontSize: 38, border: false }), 0, 2.42, .46, vending);
  const awning = box(1.85, .09, 1.2, MAT.rust, 0, 2.78, .25, vending, true); awning.rotation.x = -.12;
  for (let i = 0; i < 8; i++) box(.05, .02, .15, MAT.rust, -.7 + i * .2, 2.72, .83, vending, false);

  // Boats: shaped hulls, glazed cabins and fully furnished wheelhouses.
  function createHull(L, W, H, topMat, bottomMat) {
    const stations = [
      { z: L * .5, w: W * .40 }, { z: L * .31, w: W * .48 }, { z: 0, w: W * .50 },
      { z: -L * .27, w: W * .45 }, { z: -L * .43, w: W * .26 }, { z: -L * .5, w: W * .015 }
    ];
    const pos = [], idx = [], groups = [], uv = [];
    stations.forEach((s, j) => {
      const w = s.w;
      pos.push(-w, H, s.z, -w * .82, H * .4, s.z, 0, 0, s.z, w * .82, H * .4, s.z, w, H, s.z);
      for (let k = 0; k < 5; k++) uv.push(j / (stations.length - 1), k / 4);
    });
    for (let j = 0; j < stations.length - 1; j++) for (let k = 0; k < 4; k++) {
      const a = j * 5 + k, b = j * 5 + k + 1, c = (j + 1) * 5 + k, d = (j + 1) * 5 + k + 1;
      const start = idx.length; idx.push(a, c, b, b, c, d);
      groups.push([start, 6, k === 1 || k === 2 ? 1 : 0]);
    }
    // Stern cap.
    let start = idx.length;
    const centerIndex = pos.length / 3; pos.push(0, H * .55, L * .5); uv.push(.5, .5);
    for (let k = 0; k < 4; k++) idx.push(centerIndex, k, k + 1);
    groups.push([start, 12, 0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    groups.forEach(g => geo.addGroup(g[0], g[1], g[2])); geo.computeVertexNormals();
    const m1 = topMat.clone(); m1.side = THREE.DoubleSide;
    const m2 = bottomMat.clone(); m2.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, [m1, m2]); mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }

  function lifeRing(parent, x, y, z, ry) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry || 0; parent.add(g);
    torus(.27, .065, MAT.orange, 0, 0, 0, g);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU;
      const p = box(.13, .12, .13, MAT.white, Math.cos(a) * .27, Math.sin(a) * .27, 0, g, false); p.rotation.z = a;
    }
    return g;
  }

  const edgeDrops = [];
  const boatShadows = [];
  function createBoat(cfg) {
    const g = new THREE.Group();
    const L = 5.7 * cfg.scale, W = 2.35 * cfg.scale, H = .92 * cfg.scale;
    g.position.set(cfg.x, .47, cfg.z); g.rotation.y = cfg.rot || 0; g.scale.setScalar(cfg.scale); scene.add(g);
    const waterShadow = contactShadow(cfg.x, cfg.z, 2.7 * cfg.scale, 6.0 * cfg.scale, .486, .24);
    waterShadow.renderOrder = 4; boatShadows.push(waterShadow);
    const hull = createHull(5.7, 2.35, .92, MAT.white, MAT.navy); g.add(hull); outline(hull, 32, .62); silhouette(hull, 1.012, .9);
    box(2.02, .1, 4.35, MAT.wood, 0, .9, .18, g, false);
    // Rubbed rail, rust blooms and little gathered rain beads.
    for (const x of [-1.12, 1.12]) box(.055, .07, 3.95, MAT.silver, x, .9, .28, g, false);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? -1 : 1;
      sphere(.014 + random() * .009, MAT.bead, side * (1.12 + random() * .018), .925 + random() * .025, -1.55 + random() * 3.7, g, .75, 1.15, .75);
    }
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? -1 : 1;
      sphere(.018 + random() * .01, MAT.glow, side * 1.1, .86 - (i % 3) * .04, -1.45 + i * .43, g, .7, 1.35, .7);
    }
    for (let i = 0; i < 3; i++) {
      const side = i % 2 ? -1 : 1;
      const drop = sphere(.021, MAT.glow, side * 1.1, .82, -1.1 + i * 1.25, g, .7, 1.35, .7);
      edgeDrops.push({ drop, phase: random(), top: .82, side });
    }
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? -1 : 1;
      const rust = new THREE.Mesh(new THREE.CircleGeometry(.045 + random() * .07, 7), MAT.rust);
      rust.position.set(side * (1.08 + random() * .035), .42 + random() * .36, -1.4 + random() * 3.1);
      rust.rotation.y = side * Math.PI / 2; g.add(rust);
    }
    // Cabin frame and glass, or a compact open fishing console.
    let wheel, ceiling;
    if (!cfg.open) {
    const cw = 1.72, cd = 2.05, cy = 1.78;
    box(cw, .1, cd, MAT.woodDark, 0, 1.0, .35, g, false);
    box(cw + .22, .13, cd + .25, MAT.white, 0, 2.62, .35, g, true);
    box(cw, 1.45, .08, MAT.cream, 0, cy, 1.36, g, true);
    for (const x of [-cw / 2, cw / 2]) for (const z of [-.67, 1.36]) box(.075, 1.55, .075, MAT.white, x, cy, z, g, false);
    // Front windshield.
    box(cw - .12, 1.18, .035, MAT.glass, 0, cy + .05, -.69, g, false);
    box(.055, 1.25, .05, MAT.white, 0, cy + .05, -.72, g, false);
    // Starboard window and open port door.
    box(.035, 1.15, cd - .15, MAT.glass, cw / 2, cy + .04, .35, g, false);
    box(.035, 1.15, .62, MAT.glass, -cw / 2, cy + .04, -.34, g, false);
    box(.035, 1.15, .35, MAT.glass, -cw / 2, cy + .04, 1.15, g, false);
    box(.06, .09, cd, MAT.white, -cw / 2, 2.48, .35, g, false);
    // Dashboard, wheel, glowing screens, chart and small utensils.
    const dash = box(1.42, .38, .38, MAT.navy, 0, 1.36, -.46, g, true); dash.rotation.x = -.16;
    wheel = torus(.22, .025, MAT.iron, 0, 1.62, -.16, g); wheel.rotation.x = -.25;
    for (let i = 0; i < 3; i++) cylinderBetween(new THREE.Vector3(0, 1.62, -.16), new THREE.Vector3(Math.cos(i / 3 * TAU) * .2, 1.62 + Math.sin(i / 3 * TAU) * .2, -.16), .012, .012, MAT.iron, g, 5);
    for (const x of [-.42, .02]) {
      const screen = box(.3, .21, .035, x < 0 ? MAT.radar : MAT.fishfinder, x, 1.58, -.29, g, false); screen.rotation.x = -.28;
      box(.34, .25, .02, MAT.black, x, 1.58, -.32, g, false);
      glowSprite(g, x, 1.58, -.265, .42, .16, 0x8ff5df);
    }
    const chart = plane(.5, .36, new THREE.MeshBasicMaterial({ map: chartTex }), .55, 1.7, -.642, g); chart.rotation.x = -.08;
    box(1.22, .06, .25, MAT.wood, 0, 1.42, 1.05, g, false);
    cylinder(.07, .075, .27, 10, MAT.silver, -.38, 1.58, 1.04, g, false);
    cylinder(.075, .065, .14, 10, MAT.white, -.12, 1.52, 1.04, g, true);
    // Yellow raincoat on a hook.
    const coat = new THREE.Group(); coat.position.set(.62, 1.72, 1.29); g.add(coat);
    cone(.17, .48, 7, MAT.yellow, 0, -.15, 0, coat, true); box(.28, .08, .08, MAT.yellow, 0, .08, 0, coat, false);
    // Window charms and a fishing photograph.
    labelPlane(.1, .16, charmTex, -.55, 2.22, -.718, g);
    labelPlane(.1, .16, charmTex, -.42, 2.22, -.718, g);
    labelPlane(.3, .22, catchPhotoTex, .5, 2.18, -.718, g);
    labelPlane(.3, .22, catchPhotoTex, -.48, 2.15, 1.408, g);
    // Roof gear.
    cylinder(.035, .055, 2.0, 8, MAT.silver, -.42, 3.62, .55, g, false);
    cylinderBetween(new THREE.Vector3(-.8, 3.05, .4), new THREE.Vector3(.75, 3.05, .4), .025, .025, MAT.iron, g);
    box(.72, .13, .22, MAT.white, -.35, 3.22, .45, g, true);
    const radar = sphere(.22, MAT.white, .4, 3.12, .55, g, 1.2, .55, 1);
    cylinder(.015, .02, 1.25, 6, MAT.iron, .65, 3.35, 1.0, g, false);
    const nav = sphere(.055, xColor(cfg.x), -.62, 3.18, .1, g);
    // Awning frame over stern deck.
    for (const x of [-.9, .9]) cylinder(.025, .025, 1.0, 7, MAT.iron, x, 2.12, 2.0, g, false);
    box(2.0, .06, 1.0, MAT.paleTeal, 0, 2.65, 2.0, g, true);
    } else {
      // Open fishing boat: low console, exposed working deck and smaller gear.
      for (const x of [-1.1, 1.1]) box(.045, .08, 3.55, MAT.teal, x, .7, .22, g, false);
      box(1.18, .12, .98, MAT.woodDark, 0, 1.0, -.25, g, true);
      box(1.02, .76, .74, MAT.cream, 0, 1.42, -.34, g, true);
      box(1.16, .09, .88, MAT.white, 0, 1.85, -.34, g, true);
      const shield = box(.92, .54, .035, MAT.glass, 0, 1.56, -.73, g, false); shield.rotation.x = -.17;
      for (const x of [-.51, .51]) box(.055, .62, .055, MAT.white, x, 1.55, -.72, g, false);
      const openDash = box(.9, .25, .3, MAT.navy, 0, 1.34, -.6, g, true); openDash.rotation.x = -.18;
      wheel = torus(.2, .024, MAT.iron, 0, 1.55, -.37, g); wheel.rotation.x = -.25;
      for (let i = 0; i < 3; i++) cylinderBetween(new THREE.Vector3(0, 1.55, -.37), new THREE.Vector3(Math.cos(i / 3 * TAU) * .18, 1.55 + Math.sin(i / 3 * TAU) * .18, -.37), .011, .011, MAT.iron, g, 5);
      for (const x of [-.28, .08]) {
        const sc = box(.25, .17, .03, x < 0 ? MAT.radar : MAT.fishfinder, x, 1.5, -.43, g, false); sc.rotation.x = -.22;
        box(.29, .21, .02, MAT.black, x, 1.5, -.46, g, false);
        glowSprite(g, x, 1.5, -.405, .32, .15, 0x8ff5df);
      }
      const openChart = plane(.34, .25, new THREE.MeshBasicMaterial({ map: chartTex }), .34, 1.63, -.695, g); openChart.rotation.x = -.1;
      cylinder(.06, .065, .23, 9, MAT.silver, -.34, 1.54, -.05, g, false);
      lifeRing(g, .62, 1.43, -.18, Math.PI / 2);
      // Short mast, antenna and navigation light.
      cylinder(.028, .045, 1.75, 7, MAT.silver, .42, 2.62, 1.0, g, false);
      cylinderBetween(new THREE.Vector3(-.35, 2.25, .95), new THREE.Vector3(.95, 2.25, .95), .02, .02, MAT.iron, g);
      cylinder(.012, .018, 1.05, 6, MAT.iron, .72, 2.75, 1.22, g, false);
      sphere(.05, xColor(cfg.x), .42, 3.52, 1.0, g);
      // Bench, cool box and a gaff leaning over the open stern.
      box(1.55, .12, .38, MAT.wood, 0, 1.06, 1.28, g, false);
      box(1.55, .32, .1, MAT.wood, 0, 1.22, 1.47, g, false);
      box(.74, .48, .55, MAT.blue, -.53, 1.2, 1.95, g, true);
      const deckCoil = torus(.2, .026, MAT.rope, .48, 1.01, 1.85, g); deckCoil.rotation.x = Math.PI / 2;
      const deckCoil2 = torus(.14, .023, MAT.rope, .48, 1.035, 1.85, g); deckCoil2.rotation.x = Math.PI / 2;
      tube([[.82, 1.0, 1.45], [.95, 2.15, 1.7], [.72, 2.75, 1.9]], .022, MAT.woodDark, g, 10);
      const hook = torus(.09, .018, MAT.rust, .7, 2.78, 1.92, g, Math.PI * 1.6); hook.rotation.z = .4;
    }
    // Life ring, tires and name board.
    if (!cfg.open) lifeRing(g, .91, 1.95, .28, Math.PI / 2);
    const fender = torus(.28, .09, MAT.black, -1.18, .72, .85, g); fender.rotation.y = Math.PI / 2;
    const fender2 = torus(.24, .075, MAT.black, 1.18, .7, -.95, g); fender2.rotation.y = Math.PI / 2;
    tube([[-1.16, 1.03, .85], [-1.2, 1.38, .85]], .015, MAT.rope, g, 4);
    labelPlane(.92, .24, labelTexture(cfg.name, { w: 512, h: 128, bg: '#edf0e3', color: '#3f6568', fontSize: 58, border: false }), 0, .66, 2.28, g);
    // Deck props.
    if (cfg.open) {
      fishCrate(-.55, .96, 1.85, g, false);
      const fish = sphere(.24, MAT.silver, .35, 1.05, 1.9, g, 1.6, .35, .65); fish.rotation.y = .4;
    }
    // Caustic light on the cabin or console roof.
    ceiling = plane(cfg.open ? .95 : 1.5, cfg.open ? .75 : 1.75, new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, cfg.open ? 1.795 : 2.545, cfg.open ? -.34 : .35, g);
    ceiling.rotation.x = Math.PI / 2;
    return { g, hull, cfg, base: new THREE.Vector3(cfg.x, .47, cfg.z), ceiling, wheel, phase: random() * TAU };
  }
  function xColor(x) { return x > 0 ? MAT.red : MAT.green; }

  const boats = [
    createBoat({ name: '朝 凪', x: -6.18, z: -9.25, rot: .015, scale: .88, open: true }),
    createBoat({ name: '日 向', x: -6.18, z: -3.82, rot: -.01, scale: 1.0 }),
    createBoat({ name: '青 葉', x: -6.18, z: .92, rot: .012, scale: .82, open: true }),
    createBoat({ name: '第7富久丸', x: 4.35, z: -5.15, rot: .08, scale: 1.04, voyage: true })
  ];

  // Mooring ropes and coils.
  const voyageRopes = [];
  const mooringRopes = [];
  function mooringRope(boat, bx, bz, sx, sz) {
    const start = new THREE.Vector3(bx, 1.93, bz);
    const end = new THREE.Vector3(boat.cfg.x + sx, .98, boat.cfg.z + sz);
    const mid = start.clone().lerp(end, .5); mid.y -= .27;
    const rope = tube([[start.x, start.y, start.z], [mid.x, mid.y, mid.z], [end.x, end.y, end.z]], .027, MAT.rope, scene, 18);
    rope.geometry.translate(-start.x, -start.y, -start.z); rope.position.copy(start);
    mooringRopes.push({ rope, boat, phase: random() * TAU });
    const coil = torus(.18, .026, MAT.rope, bx, 1.91, bz, scene); coil.rotation.x = Math.PI / 2;
    const coil2 = torus(.14, .023, MAT.ropeWet, bx, 1.88, bz, scene); coil2.rotation.x = Math.PI / 2;
    if (boat.cfg.voyage) voyageRopes.push(rope, coil, coil2);
  }
  mooringRope(boats[0], -8.48, -10.5, -.95, 1.1);
  mooringRope(boats[1], -8.48, -5.4, -1.05, .9);
  mooringRope(boats[2], -8.48, .15, -.9, -.7);
  const voyageFloat = new THREE.Group(); voyageFloat.position.set(2.55, .55, -6.0); scene.add(voyageFloat);
  sphere(.34, MAT.orange, 0, .12, 0, voyageFloat, 1, .65, 1);
  cylinder(.08, .11, .42, 9, MAT.cream, 0, .42, 0, voyageFloat, true);
  torus(.1, .022, MAT.iron, 0, .66, 0, voyageFloat).rotation.x = Math.PI / 2;
  voyageRopes.push(tube([[2.62, .93, -5.92], [2.95, .72, -5.55], [3.32, .99, -4.92]], .026, MAT.rope, scene, 14));

  // Breakwaters and red-and-white lighthouse.
  function rock(x, y, z, s, mat) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat || MAT.concreteDark);
    m.position.set(x, y, z); m.scale.set(1.3, .75, 1); m.rotation.set(random(), random() * TAU, random()); m.castShadow = true; m.receiveShadow = true; scene.add(m); outline(m, 25, .3); return m;
  }
  for (let x = -11.4; x <= 3.0; x += .72) {
    rock(x, .42 + random() * .15, -12.55 + (random() - .5) * .45, .52 + random() * .2, random() > .5 ? MAT.concreteDark : MAT.concrete);
    if (random() > .45) rock(x + .2, .7, -13.0 + random() * .5, .35, MAT.concrete);
  }
  box(15.4, .36, 1.55, MAT.concreteDark, -4.2, .61, -12.55, scene, true);
  for (let x = 7.5; x < 17.5; x += .8) rock(x, .35, -16.55 + (random() - .5) * .35, .45 + random() * .16, MAT.concreteDark);
  cylinder(.16, .23, .72, 10, MAT.white, 17.0, .82, -16.55, scene, true);
  cylinder(.17, .17, .16, 10, MAT.red, 17.0, 1.25, -16.55, scene, true);
  sphere(.055, MAT.glow, 17.0, 1.38, -16.55, scene);

  const lighthouse = new THREE.Group(); lighthouse.position.set(3.55, .78, -12.55); scene.add(lighthouse);
  cylinder(1.05, 1.2, .45, 16, MAT.concrete, 0, .22, 0, lighthouse, true);
  for (let i = 0; i < 5; i++) {
    const towerSeg = cylinder(.56 - i * .045, .61 - i * .045, .68, 16, i % 2 ? MAT.white : MAT.red, 0, .75 + i * .66, 0, lighthouse, true);
    silhouette(towerSeg, 1.018, .82);
  }
  cylinder(.72, .72, .12, 16, MAT.iron, 0, 4.0, 0, lighthouse, true);
  const lanternMat = new THREE.MeshPhysicalMaterial({ color: 0xd8fff1, transparent: true, opacity: .42, roughness: .05, metalness: .1 });
  cylinder(.43, .43, .62, 12, lanternMat, 0, 4.36, 0, lighthouse, true);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU; cylinder(.018, .018, .68, 5, MAT.iron, Math.cos(a) * .44, 4.36, Math.sin(a) * .44, lighthouse, false);
  }
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffe6a2, transparent: true, opacity: .7 });
  sphere(.22, beaconMat, 0, 4.36, 0, lighthouse);
  const beaconGlow = glowSprite(lighthouse, 0, 4.36, 0, 1.5, .18);
  cone(.62, .48, 16, MAT.red, 0, 4.92, 0, lighthouse, true);
  sphere(.07, MAT.iron, 0, 5.2, 0, lighthouse);
  const beaconLight = new THREE.PointLight(0xffd27b, 0, 12, 2); beaconLight.position.set(0, 4.4, 0); lighthouse.add(beaconLight);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU; cylinder(.014, .014, .45, 5, MAT.iron, Math.cos(a) * .66, 4.23, Math.sin(a) * .66, lighthouse, false);
  }
  torus(.66, .018, MAT.iron, 0, 4.46, 0, lighthouse).rotation.x = Math.PI / 2;

  // Far green knoll, houses and trees.
  const hillGeo = new THREE.ConeGeometry(5.2, 4.0, 9).toNonIndexed(); hillGeo.computeVertexNormals();
  const hill = new THREE.Mesh(hillGeo, toon(0x779a70));
  hill.position.set(14.0, 1.95, -11.8); hill.scale.set(.8, 1, .65); hill.rotation.y = .25; hill.castShadow = true; hill.receiveShadow = true; scene.add(hill); outline(hill, 30, .28);
  const hillGeo2 = new THREE.ConeGeometry(2.8, 2.4, 8).toNonIndexed(); hillGeo2.computeVertexNormals();
  const hill2 = new THREE.Mesh(hillGeo2, toon(0x89a87a)); hill2.position.set(16.0, 1.3, -9.8); hill2.scale.set(.8, 1, .7); scene.add(hill2);
  function tree(x, y, z, s) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
    cylinder(.09, .13, 1.15, 7, MAT.woodDark, 0, .57, 0, g, false);
    const crown = new THREE.Group(); crown.position.y = 1.25; g.add(crown);
    const mainCrown = sphere(.62, MAT.leaf, 0, .1, 0, crown, 1, .85, 1); silhouette(mainCrown, 1.025, .55);
    sphere(.45, MAT.leafLight, -.35, .0, .1, crown);
    sphere(.42, MAT.leaf, .35, .12, -.08, crown);
    return { g, crown, phase: random() * TAU };
  }
  const trees = [
    tree(10.8, .70, -12.2, .95), tree(12.0, 1.15, -13.3, .85), tree(14.2, 2.73, -12.8, 1.0),
    tree(16.0, 1.71, -11.1, .9), tree(11.3, .88, -10.3, .76), tree(15.0, 1.35, -13.9, .72)
  ];
  function hillHouse(x, y, z, s, rot) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(s); scene.add(g);
    box(2.1, 1.35, 1.65, MAT.cream, 0, .68, 0, g, true);
    const r1 = box(1.42, .12, 2.0, MAT.roof, -.53, 1.55, 0, g, true); r1.rotation.z = .48;
    const r2 = box(1.42, .12, 2.0, MAT.roof, .53, 1.55, 0, g, true); r2.rotation.z = -.48;
    box(.48, .65, .035, MAT.woodDark, 0, .42, .84, g, false);
    box(.42, .4, .035, windowMat, -.62, .86, .84, g, false);
    box(.04, .42, .04, MAT.iron, -.62, .86, .87, g, false);
    return g;
  }
  hillHouse(12.1, 1.90, -11.0, .78, .18);
  hillHouse(14.8, 1.47, -9.9, .68, -.28);
  const hillPath = [[12.1, -10.2, 1.45], [12.8, -9.6, 1.23], [13.5, -9.1, .80], [14.2, -8.8, .41], [14.8, -8.6, .08]];
  hillPath.forEach((p, i) => { const stone = box(.46, .07, .3, MAT.concreteDark, p[0], p[2] + .02, p[1], scene, false); stone.rotation.y = -.25 + i * .18; });

  // A distant fishing boat crossing the horizon.
  const distantBoat = new THREE.Group(); scene.add(distantBoat);
  const distantHull = createHull(2.6, 1.0, .4, MAT.white, MAT.navy); distantBoat.add(distantHull); silhouette(distantHull, 1.02, .75);
  box(.7, .55, .7, MAT.cream, 0, .55, .2, distantBoat, true);
  box(.5, .25, .02, MAT.glass, 0, .66, -.17, distantBoat, false);
  cylinder(.015, .02, .9, 6, MAT.iron, 0, 1.15, .2, distantBoat, false);
  for (let i = 0; i < 4; i++) {
    const w = plane(.06 + i * .015, .8 + i * .35, new THREE.MeshBasicMaterial({ color: 0xe9fff5, transparent: true, opacity: .24 - i * .035, depthWrite: false }), (i % 2 ? -.18 : .18), .025, 1.25 + i * .38, distantBoat);
    w.rotation.x = -Math.PI / 2;
  }

  // Wake streaks behind the departing boat.
  const wake = new THREE.Group(); scene.add(wake);
  const wakeStreaks = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 3 ? 0xe8fff4 : 0x9edbd2, transparent: true, opacity: 0, depthWrite: false });
    const p = plane(.12 + random() * .18, 1.0 + random() * 1.4, mat, 0, .505, 0, wake);
    p.rotation.x = -Math.PI / 2; wakeStreaks.push({ p, side: (random() - .5) * 2, back: 1.0 + i * .42, phase: random() * TAU });
  }

  // Gulls: a loose flock plus one gull that uses a bollard as a perch.
  function createGull(s) {
    const g = new THREE.Group(); g.scale.setScalar(s || 1);
    const body = sphere(.16, MAT.white, 0, 0, 0, g, .85, .8, 1.55); silhouette(body, 1.035, .65);
    sphere(.125, MAT.white, 0, .12, -.25, g);
    const beak = cone(.045, .16, 6, MAT.yellow, 0, .1, -.4, g); beak.rotation.x = -Math.PI / 2;
    sphere(.015, MAT.black, -.07, .16, -.32, g); sphere(.015, MAT.black, .07, .16, -.32, g);
    function wing(side) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, side * .82, .04, .12, side * .2, 0, .43], 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color: 0xf4f5ea, gradientMap, side: THREE.DoubleSide }));
      const tipGeo = new THREE.BufferGeometry();
      tipGeo.setAttribute('position', new THREE.Float32BufferAttribute([side * .62, .045, .09, side * .84, .045, .12, side * .73, .02, .22], 3));
      tipGeo.computeVertexNormals();
      const tip = new THREE.Mesh(tipGeo, new THREE.MeshToonMaterial({ color: 0x526668, gradientMap, side: THREE.DoubleSide }));
      const pivot = new THREE.Group(); pivot.add(m); pivot.add(tip); g.add(pivot); return pivot;
    }
    const left = wing(-1), right = wing(1);
    const tail = cone(.11, .27, 3, MAT.white, 0, .01, .3, g); tail.rotation.x = Math.PI / 2; tail.scale.z = .35;
    scene.add(g); return { g, left, right };
  }
  const perchedGull = createGull(.72); perchedGull.g.position.set(-8.48, 2.05, .15); perchedGull.g.rotation.y = -.65;
  perchedGull.left.rotation.y = 1.18; perchedGull.right.rotation.y = -1.18;
  const roofGull = createGull(.46); boats[1].g.add(roofGull.g); roofGull.g.position.set(.42, 2.76, .85); roofGull.g.rotation.y = 1.1;
  roofGull.left.rotation.y = 1.2; roofGull.right.rotation.y = -1.2; roofGull.left.rotation.z = -.04; roofGull.right.rotation.z = .04;
  const waterGull = createGull(.5); waterGull.g.position.set(9.4, .57, -7.4); waterGull.g.rotation.y = -.8;
  waterGull.left.rotation.y = 1.2; waterGull.right.rotation.y = -1.2; waterGull.left.rotation.z = -.03; waterGull.right.rotation.z = .03;
  const flyingGulls = [];
  for (let i = 0; i < 6; i++) flyingGulls.push({ bird: createGull(.58 + random() * .18), phase: random() * TAU, radius: 7 + random() * 8, height: 7 + random() * 4, speed: .055 + random() * .035, cx: -1 + random() * 5, cz: -3 + random() * 5 });

  // Harbor cat, usually sheltering beneath the dinghy.
  const cat = new THREE.Group(); cat.position.set(.1, 1.31, 7.25); scene.add(cat);
  const catBody = sphere(.36, toon(0xc98955), 0, .28, 0, cat, 1.35, .72, .75); silhouette(catBody, 1.03, .6);
  for (let i = 0; i < 3; i++) box(.045, .025, .18, toon(0xa96b42), -.13 + i * .13, .515, -.02 + i * .04, cat, false);
  sphere(.22, toon(0xd99c68), 0, .42, -.31, cat, 1, .9, .9);
  sphere(.12, MAT.cream, 0, .36, -.49, cat, 1.1, .6, .55);
  for (const x of [-.12, .12]) {
    const ear = cone(.085, .19, 3, toon(0xc98955), x, .63, -.29, cat); ear.rotation.z = x > 0 ? -.15 : .15;
  }
  sphere(.022, MAT.black, -.085, .47, -.49, cat); sphere(.022, MAT.black, .085, .47, -.49, cat);
  sphere(.018, MAT.rust, 0, .415, -.515, cat);
  const catLegs = [];
  for (const x of [-.22, .22]) for (const z of [-.18, .2]) {
    const leg = new THREE.Group(); leg.position.set(x, .18, z); cat.add(leg);
    cylinder(.045, .04, .28, 7, toon(0xc98955), 0, -.08, 0, leg, false);
    sphere(.055, MAT.cream, 0, -.23, -.02, leg); catLegs.push({ leg, phase: (x + z) * 8 });
  }
  const catTail = tube([[0, .3, .3], [.22, .38, .55], [.42, .58, .62], [.48, .72, .5]], .045, toon(0xc98955), cat, 14);
  const catPath = [new THREE.Vector3(.1, 1.31, 7.25), new THREE.Vector3(2.4, 1.31, 6.4), new THREE.Vector3(4.9, 1.31, 5.6), new THREE.Vector3(3.4, 1.31, 4.65), new THREE.Vector3(-.5, 1.31, 5.0), new THREE.Vector3(-2.2, 1.31, 6.2), new THREE.Vector3(.1, 1.31, 7.25)];
  const catCurve = new THREE.CatmullRomCurve3(catPath, true, 'catmullrom', .25);
  const catCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.1, 1.31, 7.25), new THREE.Vector3(-1.8, 1.31, 8.7), new THREE.Vector3(-4.0, 1.31, 10.4),
    new THREE.Vector3(-5.8, 1.31, 13.8), new THREE.Vector3(-2.0, 1.31, 15.2), new THREE.Vector3(-.2, 1.31, 14.2),
    new THREE.Vector3(-1.2, 1.31, 9.8), new THREE.Vector3(.1, 1.31, 7.25)
  ], true, 'catmullrom', .3);

  // Slanting sun-rain.
  const rainCount = 1150;
  const rainPositions = new Float32Array(rainCount * 6);
  const rainColors = new Float32Array(rainCount * 6);
  const rainSeeds = [];
  for (let i = 0; i < rainCount; i++) {
    rainSeeds.push({ x: -20 + random() * 40, y: random() * 20, z: -20 + random() * 40, speed: 7.5 + random() * 5.5, len: .22 + random() * .38 });
    const warm = random();
    rainColors.set([.72 + warm * .28, .76 + warm * .2, .52 + warm * .34, .82 + warm * .18, .84 + warm * .14, .62 + warm * .3], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3)); rainGeo.setAttribute('color', new THREE.BufferAttribute(rainColors, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: .33, blending: THREE.AdditiveBlending, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; rain.renderOrder = 8; scene.add(rain);

  // Fine sea mist.
  const mistTex = canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(244,255,249,.62)'); g.addColorStop(.45, 'rgba(230,249,244,.24)'); g.addColorStop(1, 'rgba(230,249,244,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  const mists = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: .14, depthWrite: false });
    const s = new THREE.Sprite(mat); s.position.set(-17 + i * 4.3, 1.0 + random() * .6, -16.2 - random() * 1.2); s.scale.set(7 + random() * 5, 1.5 + random(), 1); scene.add(s); mists.push({ s, x: s.position.x, phase: random() * TAU });
  }

  // Faint rainbow, visible only when the rain briefly thins.
  const rainbow = new THREE.Group(); rainbow.position.set(1.5, 5.8, -19.5); rainbow.rotation.y = .08; scene.add(rainbow);
  const rainbowColors = [0xe9a29a, 0xedc38e, 0xe7dfa0, 0xa8d2b5, 0xa6cddd, 0xb8b6dc];
  const rainbowMats = [];
  rainbowColors.forEach((c, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.NormalBlending });
    const arc = new THREE.Mesh(new THREE.TorusGeometry(8.4 - i * .13, .075, 6, 70, Math.PI), mat);
    arc.position.z = i * .015; rainbow.add(arc); rainbowMats.push(mat);
  });

  // Broad, very soft sun shafts.
  const sunShaftMat = new THREE.MeshBasicMaterial({ color: 0xffe7ad, transparent: true, opacity: .027, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.35, 1.8, 18, 5, 1, true), sunShaftMat);
    shaft.position.set(-9 + i * 5.2, 10, -1 + i * 2.8); shaft.rotation.z = -.28; shaft.rotation.x = .16; scene.add(shaft);
  }

  // Cabin lights make the small interiors legible through glass.
  boats.forEach((b, i) => {
    const l = new THREE.PointLight(i === 3 ? 0xffd9a0 : 0xc9fff1, .45, 3.2, 2);
    l.position.set(0, 2.15, .35); b.g.add(l);
  });

  function rainAmount(t) {
    const base = .56 + .29 * Math.sin(t * .12 + 2.2) + .09 * Math.sin(t * .047);
    return clamp(base - .4 * Math.exp(-Math.pow((t - 3) / 1.5, 2)), .12, .96);
  }
  function gustAmount(t) {
    const a = Math.exp(-Math.pow((t - 27.0) / 2.5, 2));
    const b = .55 * Math.exp(-Math.pow((mod(t + 4, 39) - 20) / 3.0, 2));
    return clamp(a + b, 0, 1);
  }
  function gustFront(t) {
    if (t < 23.5 || t > 31.8) return -99;
    return lerp(-17.5, 4.5, smooth(23.5, 31.8, t));
  }

  const voyageCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.35, .47, -5.15), new THREE.Vector3(5.8, .47, -7.8), new THREE.Vector3(6.2, .47, -14.2),
    new THREE.Vector3(8.0, .47, -16.6), new THREE.Vector3(11.5, .47, -16.8), new THREE.Vector3(7.2, .47, -15.2),
    new THREE.Vector3(6.7, .47, -9.0), new THREE.Vector3(7.8, .47, -3.2), new THREE.Vector3(4.35, .47, -5.15)
  ], false, 'catmullrom', .35);

  function voyageState(t) {
    const cycle = mod(t, 80);
    const active = cycle >= 50 && cycle < 64;
    const p = active ? (cycle - 50) / 14 : 0;
    return { active, p, cycle };
  }

  const perchPosition = new THREE.Vector3(-8.48, 2.05, .15);
  const shelterPosition = new THREE.Vector3(.1, 1.31, 7.25);
  let exportMode = false;
  let simTime = 0;

  function updateScene(t) {
    const rainNow = rainAmount(t), gust = gustAmount(t);
    const cloud = .5 + .5 * Math.sin(t * .052 + 1.1);
    const beaconDim = Math.exp(-Math.pow((t - 52.2) / 1.4, 2));
    let sunFactor = .58 + .42 * cloud;
    sunFactor *= 1 - beaconDim * .22;
    sky.material.uniforms.uDim.value = beaconDim;
    waterUniforms.uTime.value = t;
    puddleMat.uniforms.uTime.value = t;
    waterUniforms.uSun.value = sunFactor;
    waterUniforms.uRain.value = rainNow;
    waterUniforms.uWind.value = gust;
    waterUniforms.uGustFront.value = gustFront(t);
    sun.intensity = 2.25 + 1.05 * sunFactor;
    sun.position.set(-22 + Math.sin(t * .052 + 1.1) * 6.5, 34, 20 + Math.cos(t * .043) * 3.5);
    hemi.intensity = 1.9 + .3 * sunFactor;
    ambient.intensity = .36 + .1 * sunFactor;
    renderer.toneMappingExposure = 1.08 + .07 * sunFactor;
    causticTex.offset.set(t * .006, t * .0038);
    seabedCaustic.material.opacity = .045 + .065 * sunFactor;
    clouds.forEach((g, i) => { g.position.x = -42 + i * 13 + Math.sin(t * .018 + i) * 3.2; });
    horizonClouds.forEach((c, i) => { c.g.position.x = c.x + Math.sin(t * .014 + c.phase) * 2.4; c.g.position.y = 9.5 + i * 1.4 + Math.sin(t * .02 + i) * .15; });
    const shadowX = mod(t * .42, 52) - 26;
    landCloudShadow.position.x = shadowX; waterCloudShadow.position.x = shadowX * .86;
    landCloudShadow.material.opacity = .035 + .11 * (1 - sunFactor);
    waterCloudShadow.material.opacity = .025 + .085 * (1 - sunFactor);

    // Boat motion and the once-per-cycle trip around the breakwater.
    const vs = voyageState(t);
    boats.forEach((b, i) => {
      const phase = b.phase;
      if (b.cfg.voyage && vs.active) {
        const p = clamp(vs.p, 0, 1);
        const pos = voyageCurve.getPoint(p);
        const tan = voyageCurve.getTangent(p).normalize();
        b.g.position.set(pos.x, .47 + Math.sin(t * 1.7 + phase) * .045, pos.z);
        b.g.rotation.y = Math.atan2(-tan.x, -tan.z);
        b.g.rotation.z = Math.sin(t * 1.45 + phase) * .018 + Math.sin(p * Math.PI) * .025;
        b.g.rotation.x = Math.sin(t * 1.1 + phase) * .012;
      } else {
        const wakeKick = vs.active ? Math.sin(t * 2.35 - i * .72) * .013 : 0;
        b.g.position.set(b.base.x, b.base.y + Math.sin(t * 1.05 + phase) * .038 + Math.sin(t * .47 + i) * .015 + wakeKick, b.base.z);
        b.g.rotation.y = b.cfg.rot + Math.sin(t * .22 + phase) * .012;
        b.g.rotation.z = Math.sin(t * .82 + phase) * .016 + wakeKick * .8;
        b.g.rotation.x = Math.sin(t * .61 + phase) * .01;
      }
      b.wheel.rotation.z = Math.sin(t * .3 + phase) * .08;
      b.ceiling.material.opacity = .08 + .08 * sunFactor + Math.sin(t * .9 + phase) * .025;
      waterUniforms.uBoats.value[i].set(b.g.position.x, b.g.position.z, 1.18 * b.cfg.scale, 2.75 * b.cfg.scale);
      const sh = boatShadows[i]; sh.position.set(b.g.position.x, .486, b.g.position.z); sh.rotation.set(-Math.PI / 2, 0, -b.g.rotation.y);
      sh.material.opacity = .2 + .035 * Math.sin(t * .9 + phase);
    });
    mooringRopes.forEach(m => {
      const p = m.boat.phase;
      m.rope.rotation.z = Math.sin(t * 1.05 + p) * .011 + Math.sin(t * .47 + p) * .004;
      m.rope.rotation.x = Math.sin(t * .82 + p) * .007;
      m.rope.scale.y = 1 + Math.sin(t * .95 + p) * .006;
    });
    voyageRopes.forEach(r => { r.visible = !vs.active; });
    wake.visible = vs.active;
    if (vs.active) {
      wake.position.copy(boats[3].g.position); wake.rotation.y = boats[3].g.rotation.y;
      wakeStreaks.forEach((w, i) => {
        const spread = w.side * (.35 + w.back * .14) + Math.sin(t * 1.8 + w.phase) * .08;
        w.p.position.set(spread, .502 + Math.sin(t * 2 + w.phase) * .006, w.back);
        w.p.scale.y = .75 + Math.sin(t * 1.2 + w.phase) * .18;
        w.p.material.opacity = (1 - w.back / 8.2) * (.18 + .12 * Math.sin(t * 2.2 + i));
      });
    }

    distantBoat.position.set(mod(t * .33 + 7, 38) - 19, .51 + Math.sin(t * 1.2) * .025, -17.35);
    distantBoat.rotation.y = -Math.PI / 2;
    distantBoat.rotation.z = Math.sin(t * .9) * .018;
    waterGull.g.position.y = .57 + Math.sin(t * 1.1) * .018;
    waterGull.g.rotation.z = Math.sin(t * .8) * .025;
    buoy.position.y = .55 + Math.sin(t * 1.25) * .04 + (vs.active ? Math.sin(t * 3.1) * .028 : 0);
    buoy.rotation.z = Math.sin(t * .95) * .05 + (vs.active ? Math.sin(t * 2.6) * .035 : 0);
    voyageFloat.position.y = .55 + Math.sin(t * 1.35 + 1.2) * .035;
    voyageFloat.rotation.z = Math.sin(t * 1.0 + .4) * .05;

    // Waterline foam, expanding rain rings, weeds and fish.
    const shoreWake = vs.active ? Math.exp(-Math.pow((vs.p - .58) / .13, 2)) : 0;
    foams.forEach((f, i) => {
      const pulse = .5 + .5 * Math.sin(t * 1.25 + f.phase);
      const boost = i < 14 ? shoreWake : 0;
      f.m.scale.set(1.4 + pulse * .8 + boost * .55, .18 + pulse * .12 + boost * .08, .9 + pulse * .4 + boost * .3);
      f.m.position.y = .515 + pulse * .018 + boost * .015;
      f.m.material.opacity = .35 + pulse * .4 + boost * .22;
    });
    ripples.forEach(r => {
      const p = mod(t * r.speed + r.phase, 1);
      r.m.scale.setScalar(.08 + p * 1.05);
      r.m.material.opacity = (1 - p) * (.16 + rainNow * .18);
    });
    seaweeds.forEach((s, i) => {
      s.g.rotation.z = Math.sin(t * .85 + s.phase) * .09 + gust * Math.sin(t * 1.8 + i) * .05;
      s.g.rotation.x = Math.cos(t * .63 + s.phase) * .05;
    });
    fishes.forEach((f, i) => {
      const a = f.phase + t * f.speed;
      const targetX = f.cx + Math.cos(a) * f.radius;
      const targetZ = f.cz + Math.sin(a) * f.radius * .65;
      const near = 1 - smooth(5.5, 11.5, camera.position.distanceTo(new THREE.Vector3(targetX, f.y, targetZ)));
      const radius = f.radius * (1 + near * .55);
      f.g.position.set(f.cx + Math.cos(a) * radius, f.y + Math.sin(t * .7 + f.phase) * .08, f.cz + Math.sin(a) * radius * .65);
      f.g.rotation.y = Math.atan2(Math.sin(a), Math.cos(a) * .65) + Math.PI / 2;
      f.g.rotation.z = Math.sin(t * 3 + i) * .05;
      f.tail.rotation.y = Math.sin(t * 6.5 + f.phase) * .28;
    });

    // Wind travels from the sea toward the flags, net, sock and trees.
    const netGust = gustAmount(t - 1.0), sockGust = gustAmount(t - 1.45);
    const netPos = netLines.geometry.attributes.position;
    for (let j = 0; j < netPos.count; j++) {
      const x = netWireBase[j * 3], y = netWireBase[j * 3 + 1];
      const slack = .35 + .65 * (1 - Math.min(1, Math.abs(y) / .95));
      netPos.setZ(j, Math.sin(t * 1.55 + x * 2.3 + y * 1.8) * (.022 + netGust * .085) * slack);
    }
    netPos.needsUpdate = true;
    netLines.rotation.y = Math.sin(t * .8) * .014;
    netLines.position.z = .02 + Math.sin(t * 1.1) * .018;
    floatString.rotation.y = Math.sin(t * .72) * .025 + gustAmount(t - .8) * .06;
    windSock.pivot.rotation.y = -.55 + Math.sin(t * .55) * .08 + sockGust * .52;
    windSock.pivot.rotation.z = -.08 - sockGust * .2 + Math.sin(t * 1.3) * .035;
    windSock.sock.scale.x = .86 + .13 * Math.sin(t * 2.2) + sockGust * .12;
    flags.forEach((f, i) => {
      const localGust = gustAmount(t - 1.7 - i * .28);
      const p = f.m.geometry.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const x = f.base[j * 3], y = f.base[j * 3 + 1];
        p.setZ(j, Math.sin(t * (3.0 + i * .3) + x * 7 + y * 2) * (.035 + localGust * .12) * (x + .45));
      }
      p.needsUpdate = true; f.m.geometry.computeVertexNormals();
    });
    trees.forEach((tr, i) => {
      const delayed = gustAmount(Math.max(0, t - 2.0 - i * .22));
      tr.crown.rotation.z = Math.sin(t * 1.05 + tr.phase) * .018 + delayed * (.07 + i * .006);
      tr.crown.rotation.x = Math.cos(t * .8 + tr.phase) * .012 + delayed * .035;
    });

    // Gulls.
    flyingGulls.forEach((f, i) => {
      const a = f.phase + t * f.speed;
      const glide = .5 + .5 * Math.sin(t * .45 + i * 1.7);
      const skim = i < 2 ? Math.pow(Math.max(0, Math.sin(t * .085 + i * 2.3)), 10) * (f.height - 1.35) : 0;
      f.bird.g.position.set(f.cx + Math.cos(a) * f.radius, Math.max(.85, f.height + Math.sin(a * 1.7 + i) * 1.1 - skim), f.cz + Math.sin(a) * f.radius * .62);
      f.bird.g.rotation.y = Math.atan2(Math.sin(a), Math.cos(a) * .62) + Math.PI / 2;
      f.bird.g.rotation.z = Math.sin(a) * .1 - skim * .025;
      const flap = (1 - glide) * Math.sin(t * 8 + i) * .55;
      f.bird.left.rotation.z = -.08 - flap; f.bird.right.rotation.z = .08 + flap;
    });
    const reflectedGull = flyingGulls[0].bird.g.position;
    const gullPuddleDistance = Math.hypot(reflectedGull.x + 2.5, reflectedGull.z - 5.3);
    puddleGull.position.set(-2.5 + clamp((reflectedGull.x + 2.5) * .12, -.7, .7), 1.232, 5.3 + clamp((reflectedGull.z - 5.3) * .12, -.35, .35));
    puddleGull.rotation.y = -flyingGulls[0].bird.g.rotation.y;
    puddleGullMat.opacity = (1 - smooth(2.5, 7, gullPuddleDistance)) * .28;
    const gc = mod(t, 37);
    let perchedOut = smooth(12.2, 13.25, gc) * (1 - smooth(15.6, 18.2, gc));
    const closePerch = exportMode ? 0 : 1 - smooth(3.0, 7.0, camera.position.distanceTo(perchPosition));
    perchedOut = Math.max(perchedOut, closePerch * .9);
    perchedGull.g.position.set(
      perchPosition.x + perchedOut * (1.4 + Math.sin(t * 1.3) * .8),
      perchPosition.y + perchedOut * (2.0 + Math.sin(t * 1.7) * .35),
      perchPosition.z - perchedOut * (3.2 + Math.cos(t) * .6)
    );
    perchedGull.g.rotation.y = -.65 + perchedOut * 1.2;
    perchedGull.g.rotation.z = perchedOut * Math.sin(t * 2.1) * .15;
    const pgFlap = perchedOut * Math.sin(t * 10) * .65;
    perchedGull.left.rotation.z = -.08 - pgFlap; perchedGull.right.rotation.z = .08 + pgFlap;
    perchedGull.left.rotation.y = 1.18 * (1 - perchedOut); perchedGull.right.rotation.y = -1.18 * (1 - perchedOut);

    // The cat chooses a different loop whenever the rain eases; the tour finds it by the dinghy.
    const tourCat = t >= 19 && t < 24;
    const out = tourCat ? 1 : 1 - smooth(.36, .53, rainNow);
    const returning = !tourCat && rainAmount(t + .15) > rainAmount(t - .15) && out < .96;
    const cp = mod(t * .019 + .11, 1);
    const activeCatCurve = Math.floor(t / 47) % 2 ? catCurve2 : catCurve;
    const pathPos = activeCatCurve.getPoint(cp), pathTan = activeCatCurve.getTangent(cp).normalize();
    let heading = Math.atan2(-pathTan.x, -pathTan.z);
    if (tourCat) {
      cat.position.set(-.82, 1.31, 7.55); heading = 2.9;
    } else {
      cat.position.copy(shelterPosition).lerp(pathPos, out);
      if (returning) cat.position.x += Math.sin((1 - out) * Math.PI) * .55;
      if (returning) heading = Math.atan2(-(shelterPosition.x - cat.position.x), -(shelterPosition.z - cat.position.z));
    }
    cat.rotation.y = out > .04 ? heading : Math.sin(t * .35) * .08;
    const catHead = cat.children[1];
    const toCam = Math.atan2(camera.position.x - cat.position.x, camera.position.z - cat.position.z) - cat.rotation.y;
    const wrappedToCam = Math.atan2(Math.sin(toCam), Math.cos(toCam));
    catHead.rotation.y = camera.position.distanceTo(cat.position) < 6 ? clamp(wrappedToCam, -.65, .65) : Math.sin(t * .7) * .12;
    catLegs.forEach((l, i) => { l.leg.rotation.x = out * Math.sin(t * (returning ? 9.2 : 5.2) + l.phase) * (returning ? .5 : .38); });
    catTail.rotation.y = Math.sin(t * 1.4) * .14;

    // Rain, drips, mist and the brief rainbow.
    const windSlant = .11 + gust * .24;
    for (let i = 0; i < rainCount; i++) {
      const s = rainSeeds[i];
      const y = mod(s.y - t * s.speed * (.86 + rainNow * .28), 20);
      const x = s.x + y * windSlant;
      const indoors = (x > .45 && x < 8.95 && s.z > 6.5 && s.z < 12.95 && y < 5.0) ||
                      (x > 10.2 && x < 16.0 && s.z > 6.55 && s.z < 12.25 && y < 3.9);
      const yy = indoors ? -40 : .65 + y;
      const j = i * 6;
      rainPositions[j] = x; rainPositions[j + 1] = yy; rainPositions[j + 2] = s.z;
      rainPositions[j + 3] = x + s.len * windSlant; rainPositions[j + 4] = indoors ? -40 : .65 + y - s.len; rainPositions[j + 5] = s.z;
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainMat.opacity = .15 + rainNow * .27;
    rainGeo.setDrawRange(0, Math.floor(rainCount * (.38 + .62 * rainNow)) * 2);
    umbrellaDrops.forEach((d, i) => {
      const p = mod(t * .52 + d.phase, 1);
      d.d.position.y = d.y - p * 1.45;
      d.d.visible = p < .72;
      d.d.scale.y = 1.1 + p * 1.5;
    });
    edgeDrops.forEach(d => {
      const p = mod(t * .38 + d.phase, 1);
      d.drop.position.y = d.top - p * .62;
      d.drop.visible = p < .7;
      d.drop.scale.y = 1.1 + p * 1.5;
    });
    lampDrips.forEach(d => {
      const p = mod(t * .31 + d.phase, 1);
      d.drip.position.y = d.top - p * 1.15;
      d.drip.visible = p < .68;
      d.drip.scale.y = 1.1 + p * 1.6;
    });
    mists.forEach((m, i) => {
      m.s.position.x = m.x + Math.sin(t * .028 + m.phase) * 2.2;
      m.s.material.opacity = .08 + .07 * (1 + Math.sin(t * .06 + i));
    });
    const rainbowTarget = clamp((.39 - rainNow) * .6, 0, .08);
    rainbowMats.forEach((m, i) => { m.opacity = rainbowTarget * (.72 + .28 * Math.sin(t * .3 + i * .4)); });
    rainbow.visible = rainbowTarget > .002;

    // Passing cloud and the very occasional daytime beacon.
    beaconMat.opacity = .42 + beaconDim * .58;
    beaconGlow.material.opacity = .12 + beaconDim * .55;
    beaconLight.intensity = beaconDim * 3.2;
    lampLights.forEach((l, i) => { l.intensity = .22 + .13 * (1 - sunFactor) + .04 * Math.sin(t * .8 + i); });
    shafts.forEach((s, i) => { s.material.opacity = (.035 + .04 * sunFactor) * (.85 + .15 * Math.sin(t * .35 + i)); });
    skylightCausticMat.opacity = .09 + .12 * sunFactor + Math.sin(t * .8) * .025;
  }

  // Mouse orbit controls: drag to rotate, wheel to zoom.
  const orbit = { yaw: .73, pitch: .57, radius: 46, target: new THREE.Vector3(0, 1.0, -.4) };
  const orbitGoal = { yaw: orbit.yaw, pitch: orbit.pitch, radius: orbit.radius, target: orbit.target.clone() };
  function applyOrbit(dt, instant) {
    const k = instant ? 1 : 1 - Math.exp(-dt * 9);
    orbit.yaw = lerp(orbit.yaw, orbitGoal.yaw, k);
    orbit.pitch = lerp(orbit.pitch, orbitGoal.pitch, k);
    orbit.radius = lerp(orbit.radius, orbitGoal.radius, k);
    orbit.target.lerp(orbitGoal.target, k);
    const cp = Math.cos(orbit.pitch);
    camera.position.set(
      orbit.target.x + Math.sin(orbit.yaw) * cp * orbit.radius,
      orbit.target.y + Math.sin(orbit.pitch) * orbit.radius,
      orbit.target.z + Math.cos(orbit.yaw) * cp * orbit.radius
    );
    camera.lookAt(orbit.target);
  }
  applyOrbit(1, true);

  let dragging = false, panning = false, lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', e => {
    if (exportMode) return;
    panning = e.button === 2 || e.shiftKey;
    dragging = !panning;
    lastX = e.clientX; lastY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if ((!dragging && !panning) || exportMode) return;
    if (panning) {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0); right.y = 0; right.normalize();
      const forward = new THREE.Vector3(); camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
      const scale = orbitGoal.radius * .0016;
      orbitGoal.target.addScaledVector(right, -(e.clientX - lastX) * scale);
      orbitGoal.target.addScaledVector(forward, (e.clientY - lastY) * scale);
      orbitGoal.target.x = clamp(orbitGoal.target.x, -22, 22);
      orbitGoal.target.z = clamp(orbitGoal.target.z, -22, 22);
      orbitGoal.target.y = clamp(orbitGoal.target.y, .2, 9);
    } else {
      orbitGoal.yaw -= (e.clientX - lastX) * .006;
      orbitGoal.pitch = clamp(orbitGoal.pitch + (e.clientY - lastY) * .005, .16, 1.32);
    }
    lastX = e.clientX; lastY = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', e => { dragging = false; panning = false; try { renderer.domElement.releasePointerCapture(e.pointerId); } catch (_) {} });
  renderer.domElement.addEventListener('pointercancel', () => { dragging = false; panning = false; });
  renderer.domElement.addEventListener('wheel', e => {
    if (exportMode) return;
    e.preventDefault(); orbitGoal.radius = clamp(orbitGoal.radius * Math.exp(e.deltaY * .001), 11, 78);
  }, { passive: false });
  renderer.domElement.addEventListener('dblclick', () => {
    if (exportMode) return;
    orbitGoal.yaw = .73; orbitGoal.pitch = .57; orbitGoal.radius = 46; orbitGoal.target.set(0, 1, -.4);
  });

  // Deterministic one-minute camera tour.
  const shots = [
    { a: 0, b: 5, p0: [31, 23, 34], p1: [23, 17, 26], t0: [0, 1, -1], t1: [-2, 1.2, -3], f0: 38, f1: 38 },
    { a: 5, b: 10, p0: [-1.5, 8.8, 17], p1: [-4.8, 7.2, 11.5], t0: [-6, 1.7, -1], t1: [-6, 1.8, -4], f0: 40, f1: 39 },
    { a: 10, b: 14, p0: [-11.8, 4.2, 4.2], p1: [-10.4, 3.1, 1.9], t0: [-8.45, 1.95, .15], t1: [-8.45, 2.2, .15], f0: 35, f1: 33 },
    { a: 14, b: 19, p0: [-7.4, 4.35, 8.15], p1: [-5.7, 3.15, 6.95], t0: [-3.2, 1.52, 5.75], t1: [-3.0, 1.48, 5.45], f0: 42, f1: 40 },
    { a: 19, b: 24, p0: [-2.2, 3.6, 13.2], p1: [-1.5, 2.8, 11.2], t0: [-.55, 1.5, 7.4], t1: [-.6, 1.5, 7.4], f0: 37, f1: 35 },
    { a: 24, b: 29, p0: [-7.2, 6.4, 14.2], p1: [-1.0, 5.5, 11.6], t0: [-4.5, 2.65, 8.4], t1: [-2.7, 2.8, 8.0], f0: 40, f1: 38 },
    { a: 29, b: 35, p0: [-10.7, 3.75, -.35], p1: [-9.15, 3.05, -2.25], t0: [-6.65, 2.0, -3.75], t1: [-6.65, 2.02, -3.8], f0: 36, f1: 33 },
    { a: 35, b: 41, p0: [8.8, 4.9, 16.8], p1: [5.9, 3.45, 13.9], t0: [4.4, 2.15, 9.8], t1: [4.3, 2.2, 9.5], f0: 40, f1: 38 },
    { a: 41, b: 46, p0: [18.3, 5.9, 15.6], p1: [15.7, 4.45, 13.7], t0: [13.1, 2.35, 9.4], t1: [13.0, 2.3, 9.2], f0: 39, f1: 37 },
    { a: 46, b: 50, p0: [26.5, 4.3, 1.5], p1: [23.5, .35, -4.3], t0: [16.5, -.65, -5.2], t1: [16.0, -.95, -6.0], f0: 39, f1: 38 },
    { a: 50, b: 55, p0: [12.3, 7.2, -5.1], p1: [8.0, 5.2, -8.0], t0: [3.55, 3.15, -12.55], t1: [3.55, 3.2, -12.55], f0: 38, f1: 36 },
    { a: 55, b: 60, p0: [8.0, 12.0, 17.0], p1: [15.0, 18.0, 23.0], t0: [5.0, 1.0, -9.0], t1: [8.0, 1.0, -11.0], f0: 40, f1: 42 }
  ];
  const tourDuration = 60;
  function updateTourCamera(t) {
    let s = shots[shots.length - 1];
    for (let i = 0; i < shots.length; i++) if (t >= shots[i].a && t < shots[i].b) { s = shots[i]; break; }
    const raw = clamp((t - s.a) / (s.b - s.a), 0, 1);
    const u = raw * raw * (3 - 2 * raw);
    camera.position.set(
      lerp(s.p0[0], s.p1[0], u), lerp(s.p0[1], s.p1[1], u) + Math.sin(raw * Math.PI) * .18, lerp(s.p0[2], s.p1[2], u)
    );
    const target = new THREE.Vector3(lerp(s.t0[0], s.t1[0], u), lerp(s.t0[1], s.t1[1], u), lerp(s.t0[2], s.t1[2], u));
    camera.lookAt(target);
    camera.fov = lerp(s.f0, s.f1, u); camera.updateProjectionMatrix();
  }

  function renderScene() {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const target = camera.position.clone().addScaledVector(dir, 10);
    reflectionCamera.copy(camera);
    reflectionCamera.position.set(camera.position.x, .94 - camera.position.y, camera.position.z);
    const mirroredTarget = target.clone(); mirroredTarget.y = .94 - mirroredTarget.y;
    reflectionCamera.up.set(camera.up.x, -camera.up.y, camera.up.z).normalize();
    reflectionCamera.lookAt(mirroredTarget);
    reflectionCamera.projectionMatrix.copy(camera.projectionMatrix);
    reflectionCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    reflectionCamera.updateMatrixWorld(true);
    reflectionMatrix.set(
      .5, 0, 0, .5,
      0, .5, 0, .5,
      0, 0, .5, .5,
      0, 0, 0, 1
    );
    reflectionMatrix.multiply(reflectionCamera.projectionMatrix);
    reflectionMatrix.multiply(reflectionCamera.matrixWorldInverse);
    reflectionMatrix.multiply(water.matrixWorld);
    puddleReflectionMatrix.set(
      .5, 0, 0, .5,
      0, .5, 0, .5,
      0, 0, .5, .5,
      0, 0, 0, 1
    );
    puddleReflectionMatrix.multiply(reflectionCamera.projectionMatrix);
    puddleReflectionMatrix.multiply(reflectionCamera.matrixWorldInverse);
    const hidden = [water, waterVolume, seabedCaustic].concat(boatShadows, silhouetteMeshes, puddleMeshes);
    const states = hidden.map(o => o.visible);
    hidden.forEach(o => { o.visible = false; });
    const oldTarget = renderer.getRenderTarget();
    const oldPlanes = renderer.clippingPlanes;
    const oldTone = renderer.toneMapping;
    const oldShadowAuto = renderer.shadowMap.autoUpdate;
    waterUniforms.uReflection.value = reflectionDummy;
    puddleMat.uniforms.uReflection.value = reflectionDummy;
    renderer.clippingPlanes = [reflectionPlane];
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(reflectionTarget);
    renderer.clear();
    renderer.render(scene, reflectionCamera);
    renderer.setRenderTarget(oldTarget);
    renderer.clippingPlanes = oldPlanes;
    renderer.toneMapping = oldTone;
    waterUniforms.uReflection.value = reflectionTarget.texture;
    puddleMat.uniforms.uReflection.value = reflectionTarget.texture;
    renderer.shadowMap.autoUpdate = false;
    hidden.forEach((o, i) => { o.visible = states[i]; });
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = oldShadowAuto;
  }

  let exportFps = 60;
  window.videoExport = {
    runs: ['tour'],
    begin: async function (runId, options) {
      if (runId !== 'tour') throw new Error('Unknown run: ' + runId);
      exportFps = options && options.fps ? options.fps : 60;
      exportMode = true; simTime = 0; dragging = false; panning = false;
      updateTourCamera(0); updateScene(0); renderScene();
      return { frames: Math.round(tourDuration * exportFps) };
    },
    frame: async function (i) {
      if (!exportMode) throw new Error('Export mode is not active');
      simTime = Math.max(0, i) / exportFps;
      updateTourCamera(simTime); updateScene(simTime); renderScene();
      return { time: simTime, fps: exportFps, voyage: voyageState(simTime), boat: boats[3].g.position.toArray() };
    },
    end: function () {
      exportMode = false; simTime = 0; dragging = false; panning = false;
      orbit.yaw = orbitGoal.yaw = .73; orbit.pitch = orbitGoal.pitch = .57; orbit.radius = orbitGoal.radius = 46;
      orbit.target.set(0, 1, -.4); orbitGoal.target.copy(orbit.target);
      camera.fov = 38; camera.updateProjectionMatrix(); applyOrbit(1, true); updateScene(0); renderScene();
    }
  };

  function resize() {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize);

  // Soft contact shadows anchor the miniature props to the wet quay.
  contactShadow(4.7, 9.7, 9.4, 7.4, 1.226, .34);
  contactShadow(13.1, 9.4, 6.6, 6.2, 1.226, .32);
  contactShadow(-6.7, 15.1, 2.7, 2.25, 1.226, .38);
  contactShadow(-2.2, 5.7, 2.9, 1.55, 1.226, .34);
  contactShadow(.2, 7.35, 3.9, 2.35, 1.226, .36);
  contactShadow(10.1, 14.0, 2.05, 1.5, 1.226, .34);
  contactShadow(7.9, 15.65, 3.35, 1.15, 1.226, .28);
  contactShadow(1.7, 12.8, 2.7, 1.5, 1.226, .3);
  contactShadow(-12.9, 7.2, 2.7, 1.5, 1.226, .3);
  contactShadow(-3.8, 8.6, 3.9, 1.05, 1.226, .26);
  contactShadow(-4.45, 4.75, 1.7, 1.25, 1.226, .26);

  updateScene(0);
  const frameClock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(frameClock.getDelta(), .05);
    if (!exportMode) {
      simTime += dt;
      applyOrbit(dt, false);
      updateScene(simTime);
      renderScene();
    }
  }
  animate();
})();
