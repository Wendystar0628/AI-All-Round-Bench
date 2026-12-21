/* 程序化 3D 模型与材质：己方设备、敌方威胁、Boss、标签与血条 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const T = global.THREE;
  if (!T) { console.warn('THREE missing'); return; }

  const PI = Math.PI;
  const FRIENDLY = { white: 0xdcecff, blue: 0x2c5d94, dark: 0x14243c, metal: 0x6f8fb5 };
  const ENEMY = { dark: 0x260b18, red: 0x7a1430, purple: 0x3d124f, flesh: 0x4a1a2c, bone: 0xd8b6a8 };
  const geoCache = new Map();
  function geom(key, fn) { let g = geoCache.get(key); if (!g) { g = fn(); geoCache.set(key, g); } return g; }
  function gBox(w, h, d) { return geom('b' + w + '_' + h + '_' + d, () => new T.BoxGeometry(w, h, d)); }
  function gCyl(rt, rb, h, seg) { seg = seg || 12; return geom('c' + rt + '_' + rb + '_' + h + '_' + seg, () => new T.CylinderGeometry(rt, rb, h, seg)); }
  function gSphere(r, ws, hs) { ws = ws || 16; hs = hs || 12; return geom('s' + r + '_' + ws + '_' + hs, () => new T.SphereGeometry(r, ws, hs)); }
  function gTorus(r, tube, rs, ts, arc) { rs = rs || 8; ts = ts || 28; arc = arc == null ? PI * 2 : arc; return geom('t' + r + '_' + tube + '_' + rs + '_' + ts + '_' + arc, () => new T.TorusGeometry(r, tube, rs, ts, arc)); }
  function gCone(r, h, seg) { seg = seg || 10; return geom('co' + r + '_' + h + '_' + seg, () => new T.ConeGeometry(r, h, seg)); }
  function gOcta(r, d) { d = d || 0; return geom('o' + r + '_' + d, () => new T.OctahedronGeometry(r, d)); }
  function gIco(r, d) { d = d || 0; return geom('i' + r + '_' + d, () => new T.IcosahedronGeometry(r, d)); }
  function gDodeca(r) { return geom('d' + r, () => new T.DodecahedronGeometry(r, 0)); }
  function gPlane(w, h) { return geom('p' + w + '_' + h, () => new T.PlaneGeometry(w, h)); }
  function gRing(inner, outer, seg) { seg = seg || 40; return geom('r' + inner + '_' + outer + '_' + seg, () => new T.RingGeometry(inner, outer, seg)); }
  function gRounded(w, d, h, r) {
    return geom('rb' + w + '_' + d + '_' + h + '_' + r, () => {
      const shape = new T.Shape();
      const x = -w / 2, y = -d / 2;
      shape.moveTo(x + r, y);
      shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
      shape.lineTo(x + w, y + d - r); shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
      shape.lineTo(x + r, y + d); shape.quadraticCurveTo(x, y + d, x, y + d - r);
      shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
      const b = Math.min(0.025, h * 0.25);
      const g = new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: b, bevelSize: Math.min(0.02, r * 0.4), bevelSegments: 2, curveSegments: 3 });
      g.rotateX(-PI / 2); g.translate(0, b, 0);
      return g;
    });
  }

  function mat(color, o) {
    return new T.MeshStandardMaterial(Object.assign({ color: color, metalness: 0.55, roughness: 0.38, emissive: 0x000000, emissiveIntensity: 1 }, o || {}));
  }
  function basicMat(color, o) {
    return new T.MeshBasicMaterial(Object.assign({ color: color }, o || {}));
  }
  function glowMat(color, intensity, o) {
    return new T.MeshStandardMaterial(Object.assign({ color: color, emissive: color, emissiveIntensity: intensity == null ? 2.0 : intensity, metalness: 0.25, roughness: 0.32 }, o || {}));
  }
  function M(geo, material, x, y, z) { const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); return m; }
  function add(parent, child) { parent.add(child); return child; }
  function cast(root, castShadow, receiveShadow) { root.traverse((o) => { if (o.isMesh) { o.castShadow = castShadow !== false; o.receiveShadow = !!receiveShadow; } }); return root; }

  function makeLabelSprite(title, opts) {
    opts = opts || {};
    const W = 640, H = 144;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const accent = opts.color || '#5fe7ff';
    ctx.clearRect(0, 0, W, H);
    // holographic panel
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, 'rgba(4,14,28,.92)'); grad.addColorStop(1, 'rgba(8,22,42,.72)');
    ctx.fillStyle = grad;
    roundRect(ctx, 8, 20, W - 16, H - 40, 18); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = accent; ctx.globalAlpha = 0.85; ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent; roundRect(ctx, 8, 20, 16, H - 40, 8); ctx.fill();
    // corner ticks
    ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W - 56, 30); ctx.lineTo(W - 26, 30); ctx.moveTo(W - 26, 30); ctx.lineTo(W - 26, 52); ctx.stroke();
    ctx.fillStyle = opts.textColor || '#eaf7ff';
    ctx.textBaseline = 'middle';
    let fontSize = 54;
    const maxW = W - 86;
    do {
      ctx.font = '700 ' + fontSize + 'px "Microsoft YaHei","Noto Sans SC","DengXian",sans-serif';
      if (ctx.measureText(title).width <= maxW) break;
      fontSize -= 2;
    } while (fontSize > 26);
    ctx.fillText(title, 42, H / 2 + 2);
    ctx.restore();
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const material = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new T.Sprite(material);
    const sx = opts.scale || 2.5;
    sp.scale.set(sx, sx * H / W, 1);
    sp.renderOrder = 40;
    sp.userData.label = true;
    return sp;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function createHealthBar(width, opts) {
    opts = opts || {};
    const g = new T.Group();
    const bgMat = new T.MeshBasicMaterial({ color: 0x04090f, transparent: true, opacity: 0.82, depthTest: false, depthWrite: false });
    const bg = new T.Mesh(gPlane(1, 1), bgMat); bg.renderOrder = 60; bg.scale.set(width + 0.06, 0.115, 1);
    const shBgMat = new T.MeshBasicMaterial({ color: 0x04101a, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
    const shBg = new T.Mesh(gPlane(1, 1), shBgMat); shBg.renderOrder = 61; shBg.scale.set(width + 0.04, 0.045, 1); shBg.position.y = 0.087; shBg.visible = false;
    const fillMat = new T.MeshBasicMaterial({ color: 0x6ff2ff, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false });
    const fill = new T.Mesh(gPlane(1, 1), fillMat); fill.renderOrder = 62; fill.position.z = 0.002;
    const shFillMat = new T.MeshBasicMaterial({ color: 0x7fc8ff, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false });
    const shFill = new T.Mesh(gPlane(1, 1), shFillMat); shFill.renderOrder = 63; shFill.position.z = 0.003; shFill.position.y = 0.087; shFill.visible = false;
    g.add(bg, shBg, fill, shFill);
    const bar = {
      group: g, width: width, height: 0.08, fill: fill, bg: bg, shieldFill: shFill, shieldBg: shBg,
      set: function (ratio, shieldRatio, shieldActive) {
        ratio = Math.max(0, Math.min(1, ratio));
        fill.scale.set((width - 0.04) * ratio, 0.072, 1);
        fill.position.x = -(width - 0.04) / 2 + (width - 0.04) * ratio / 2;
        // color shift
        if (opts.friend) fillMat.color.setHex(ratio > 0.55 ? 0x64f2ff : (ratio > 0.28 ? 0xffc24a : 0xff5a4a));
        else fillMat.color.setHex(opts.boss ? 0xff4d6b : (ratio > 0.5 ? 0xff6a75 : (ratio > 0.25 ? 0xffa04a : 0xffdc5a)));
        const showShield = shieldActive && shieldRatio > 0.01;
        shFill.visible = showShield; shBg.visible = showShield;
        if (showShield) {
          const sr = Math.max(0, Math.min(1, shieldRatio));
          shFill.scale.set((width - 0.02) * sr, 0.032, 1);
          shFill.position.x = -(width - 0.02) / 2 + (width - 0.02) * sr / 2;
        }
      }
    };
    g.userData.bar = bar;
    return g;
  }

  function shieldTexture() {
    return geom('shieldTex', () => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256; const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(120,215,255,.9)'; ctx.lineWidth = 4;
      const R = 28;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const cx = x * 36 + (y % 2 ? 18 : 0) + 4, cy = y * 36 + 4;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) { const a = PI / 3 * i + PI / 6; const px = cx + Math.cos(a) * R * 0.55, py = cy + Math.sin(a) * R * 0.55; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.closePath(); ctx.stroke();
      }
      const tex = new T.CanvasTexture(c); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.colorSpace = T.SRGBColorSpace; return tex;
    });
  }
  function makeShieldDome(radius, color) {
    const material = new T.MeshBasicMaterial({ color: color || 0x6cd8ff, map: shieldTexture(), transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    material.userData.sharedMap = true;
    const m = new T.Mesh(gSphere(radius, 20, 12), material);
    m.renderOrder = 8;
    return m;
  }

  /* ================================================================== */
  /* TOWERS                                                              */
  /* ================================================================== */
  function commonTowerBase(accent, hex, radius) {
    const g = new T.Group();
    const dark = mat(FRIENDLY.dark, { metalness: 0.72, roughness: 0.34 });
    const white = mat(FRIENDLY.white, { metalness: 0.35, roughness: 0.3 });
    const blue = mat(FRIENDLY.blue, { metalness: 0.65, roughness: 0.3 });
    const r = radius || 0.34;
    const base = M(gCyl(r * 0.9, r, 0.11, hex ? 6 : 8), dark, 0, 0.055, 0); g.add(base);
    const trim = M(gCyl(r * 0.94, r * 0.94, 0.035, hex ? 6 : 8), blue, 0, 0.035, 0); g.add(trim);
    const ring = M(gTorus(r * 0.82, 0.018, 6, 32), glowMat(accent, 1.9), 0, 0.115, 0); ring.rotation.x = PI / 2; g.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * PI * 2 + PI / 4;
      const foot = M(gBox(0.11, 0.07, 0.18), white, Math.cos(a) * r * 0.8, 0.035, Math.sin(a) * r * 0.8);
      foot.rotation.y = -a; g.add(foot);
      const dot = M(gSphere(0.025, 8, 6), glowMat(accent, 2.6), Math.cos(a) * r * 0.95, 0.12, Math.sin(a) * r * 0.95); g.add(dot);
    }
    return { group: g, dark: dark, white: white, blue: blue, ring: ring, accent: accent };
  }

  function buildFirewall(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0xff9c4a, true, 0.36); root.add(base.group);
    const dark = mat(FRIENDLY.dark, { metalness: 0.7, roughness: 0.32 });
    const white = mat(FRIENDLY.white, { metalness: 0.35, roughness: 0.3 });
    const lv2 = level >= 2;
    const column = M(gCyl(0.15, 0.2, 0.42, 8), dark, 0, 0.32, 0); root.add(column);
    const collar = M(gTorus(0.18, 0.035, 8, 20), white, 0, 0.16, 0); collar.rotation.x = PI / 2; root.add(collar);
    const coreMat = glowMat(0x5fe7ff, 2.4);
    const core = M(gOcta(0.105, 0), coreMat, 0, 0.56, 0); root.add(core);
    // shield wall arc of armor plates in front (+Z)
    const wall = new T.Group(); root.add(wall); wall.position.y = 0.62;
    const plateMat = mat(lv2 ? 0xeaf5ff : 0xd5e6f8, { metalness: 0.45, roughness: 0.28 });
    const plateEdge = glowMat(0xff8b3d, lv2 ? 2.6 : 2.0);
    const n = lv2 ? 7 : 5;
    const plates = [];
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.9;
      const pg = new T.Group();
      const h = (lv2 ? 0.36 : 0.28) + (i === Math.floor(n / 2) ? 0.08 : 0) + (i % 2 ? 0.02 : 0);
      const plate = M(gBox(0.205, h, 0.055), plateMat, 0, 0, 0); pg.add(plate);
      const strip = M(gBox(0.14, 0.034, 0.065), plateEdge, 0, h * 0.22, 0.004); pg.add(strip);
      const strip2 = M(gBox(0.205, 0.028, 0.066), glowMat(0x5fe7ff, 1.5), 0, -h * 0.28, 0.004); pg.add(strip2);
      const cap = M(gBox(0.23, 0.045, 0.09), dark, 0, h / 2 + 0.02, 0); pg.add(cap);
      pg.position.set(Math.sin(a) * 0.33, 0, Math.cos(a) * 0.33);
      pg.rotation.y = a; pg.rotation.x = -0.08 * Math.cos(a);
      wall.add(pg); plates.push(pg);
    }
    if (lv2) {
      const arc = new T.Group(); wall.add(arc);
      for (let i = 0; i < 5; i++) {
        const a = (i / 4 - 0.5) * 1.7;
        const p = M(gBox(0.24, 0.23, 0.045), mat(0x9fc3e8, { metalness: 0.6, roughness: 0.3 }), Math.sin(a) * 0.42, 0.11, Math.cos(a) * 0.42);
        p.rotation.y = a; arc.add(p);
        const e = M(gBox(0.16, 0.025, 0.055), glowMat(0x5fe7ff, 2), Math.sin(a) * 0.425, 0.16, Math.cos(a) * 0.425); e.rotation.y = a; arc.add(e);
      }
    }
    // top radar / crest
    const crest = new T.Group(); root.add(crest); crest.position.y = 0.86;
    crest.add(M(gBox(0.16, 0.05, 0.2), dark, 0, 0, 0));
    const radar = M(gTorus(0.09, 0.018, 6, 20, PI * 1.3), glowMat(0xffa34a, 1.9), 0, 0.11, 0); radar.rotation.set(PI / 2, 0, 0.4); crest.add(radar);
    crest.add(M(gCyl(0.012, 0.012, 0.18, 6), white, 0, 0.08, 0));
    // twin cannons on top / sides
    const cannons = [];
    for (const sx of [-0.19, 0.19]) {
      const cg = new T.Group(); cg.position.set(sx, 0.62, 0.10); root.add(cg);
      cg.add(M(gCyl(0.035, 0.045, 0.3, 8), dark, 0, 0, 0.1));
      const tip = M(gCyl(0.022, 0.03, 0.13, 8), glowMat(0x5fe7ff, 1.6), 0, 0, 0.3); cg.add(tip);
      cg.rotation.x = PI / 2;
      cannons.push(cg);
    }
    // little lamps
    root.add(M(gSphere(0.035, 8, 6), glowMat(0xffa34a, 2.6), 0.3, 0.16, -0.18));
    root.add(M(gSphere(0.035, 8, 6), glowMat(0x5fe7ff, 2.6), -0.3, 0.16, -0.18));
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        core.rotation.y += dt * 1.1; core.rotation.x = Math.sin(t * 1.7) * 0.15; core.position.y = 0.56 + Math.sin(t * 2.2) * 0.012;
        radar.rotation.z = t * 0.9;
        base.ring.rotation.z = t * 0.4;
        for (let i = 0; i < plates.length; i++) {
          const p = plates[i];
          p.position.y = Math.sin(t * 2.0 + i * 0.8) * 0.01;
        }
        wall.position.y = 0.62 + Math.sin(t * 1.5) * 0.012;
        const rc = Math.max(0, ((data && data.recoilUntil) || 0) - t) * 5;
        for (const c of cannons) c.position.z = 0.10 - Math.min(0.15, rc * 0.12);
        const enc = data && data.encrypted;
        coreMat.emissiveIntensity = enc ? 0.25 : 2.4;
      },
      muzzle: new T.Vector3(0, 0.64, 0.35)
    };
    return root;
  }

  function buildHoneypot(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0xffd45a, true, 0.35); root.add(base.group);
    const amber = 0xffcf4a, cream = 0xffe7a8;
    const dark = mat(0x2a1c12, { metalness: 0.45, roughness: 0.45 });
    const gold = mat(amber, { metalness: 0.4, roughness: 0.3, emissive: 0x6b3a05, emissiveIntensity: 0.6 });
    const globMat = glowMat(0xffb52e, 2.1);
    const lv2 = level >= 2;
    const deep = branch === 'deep';
    // three curved legs
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * PI * 2 + 0.5;
      const leg = M(gCyl(0.03, 0.045, 0.32, 6), dark, Math.cos(a) * 0.24, 0.23, Math.sin(a) * 0.24);
      leg.rotation.z = Math.cos(a) * 0.45; leg.rotation.x = -Math.sin(a) * 0.45; root.add(leg);
      root.add(M(gSphere(0.045, 8, 6), gold, Math.cos(a) * 0.32, 0.05, Math.sin(a) * 0.32));
    }
    // main pot / crystal
    const potGroup = new T.Group(); root.add(potGroup); potGroup.position.y = 0.38 + (lv2 ? 0.04 : 0);
    if (deep) {
      const crystalMat = glowMat(0xffd15c, 2.2, { transparent: true, opacity: 0.92, metalness: 0.2 });
      const crystal = M(gOcta(0.21, 0), crystalMat, 0, 0.06, 0); crystal.scale.set(1, 1.25, 1); potGroup.add(crystal);
      const cage = M(gIco(0.24, 0), mat(0x6b4b1d, { wireframe: true, metalness: 0.4 }), 0, 0.06, 0); potGroup.add(cage);
    } else if (branch === 'hive') {
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * PI * 2;
        const pod = new T.Group(); pod.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17);
        pod.add(M(gCyl(0.105, 0.13, 0.24, 6), mat(0x3a2814, { metalness: 0.5, roughness: 0.4 }), 0, 0, 0));
        pod.add(M(gOcta(0.075, 0), globMat, 0, 0.02, 0));
        potGroup.add(pod);
      }
    } else {
      const pot = M(gSphere(0.25, 16, 12), mat(0x382513, { metalness: 0.55, roughness: 0.38 }), 0, 0, 0); pot.scale.set(1, 0.88, 1); potGroup.add(pot);
      const inner = M(gSphere(0.17, 12, 8), globMat, 0, 0.03, 0); inner.scale.set(1, 0.85, 1); potGroup.add(inner);
      const rim = M(gTorus(0.2, 0.03, 8, 24), gold, 0, 0.17, 0); rim.rotation.x = PI / 2; potGroup.add(rim);
      const band = M(gTorus(0.235, 0.018, 6, 24), glowMat(cream, 1.6), 0, -0.03, 0); band.rotation.x = PI / 2; potGroup.add(band);
    }
    if (lv2 && !deep && !branch) {
      const topRing = M(gTorus(0.24, 0.02, 6, 24), globMat, 0, 0.18, 0); topRing.rotation.x = PI / 2; potGroup.add(topRing);
    }
    // antenna and hologram lure beacon
    root.add(M(gCyl(0.018, 0.026, 0.38, 6), dark, 0, 0.80, 0));
    const beaconMat = glowMat(deep ? 0xffe27a : 0x7dffd6, 2.2);
    const beacon = M(deep ? gOcta(0.11, 0) : gIco(0.095, 0), beaconMat, 0, 1.02, 0); root.add(beacon);
    // orbiting lure rings
    const rings = [];
    const ringMat = glowMat(amber, 2.0, { transparent: true, opacity: 0.9 });
    const r1 = M(gTorus(0.3, 0.014, 6, 36), ringMat, 0, 0.56, 0); rings.push(r1); root.add(r1);
    const r2 = M(gTorus(0.24, 0.012, 6, 32), glowMat(0x7dffd6, 1.8, { transparent: true, opacity: 0.8 }), 0, 0.72, 0); rings.push(r2); root.add(r2);
    if (lv2) { const r3 = M(gTorus(0.36, 0.011, 6, 36), glowMat(amber, 1.7, { transparent: true, opacity: 0.75 }), 0, 0.44, 0); rings.push(r3); root.add(r3); }
    // small fake "service" screens around
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * PI * 2 + 1.0;
      const panel = M(gBox(0.13, 0.11, 0.025), mat(0x102a31, { metalness: 0.3, roughness: 0.4, emissive: 0x0d3a42, emissiveIntensity: 0.8 }), Math.cos(a) * 0.34, 0.3, Math.sin(a) * 0.34);
      panel.rotation.y = -a; root.add(panel);
      const dot = M(gBox(0.07, 0.025, 0.03), glowMat(0x7dffd6, 2.2), Math.cos(a) * 0.345, 0.305, Math.sin(a) * 0.345); dot.rotation.y = -a; root.add(dot);
    }
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        potGroup.position.y = (0.38 + (lv2 ? 0.04 : 0)) + Math.sin(t * 2.0) * 0.02;
        potGroup.rotation.y = Math.sin(t * 0.7) * 0.25;
        beacon.rotation.y += dt * 1.6; beacon.rotation.x = Math.sin(t * 1.3) * 0.4; beacon.position.y = 1.02 + Math.sin(t * 2.6) * 0.035;
        for (let i = 0; i < rings.length; i++) {
          rings[i].rotation.x = PI / 2 + Math.sin(t * (0.6 + i * 0.2) + i) * 0.45;
          rings[i].rotation.z = t * (0.8 + i * 0.35) * (i % 2 ? -1 : 1);
          rings[i].rotation.y = Math.cos(t * 0.8 + i) * 0.35;
        }
        base.ring.rotation.z = t * 0.6;
        const active = data && data.trapGlow;
        globMat.emissiveIntensity = active ? 3.8 : (this._pulse = 1.9 + Math.sin(t * 3.2) * 0.4);
      },
      muzzle: new T.Vector3(0, 0.9, 0)
    };
    return root;
  }

  function buildGateway(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0xffb35c, true, 0.39); root.add(base.group);
    const lv2 = level >= 2;
    const dark = mat(0x1c283b, { metalness: 0.72, roughness: 0.3 });
    const steel = mat(0xb7cde6, { metalness: 0.6, roughness: 0.28 });
    const amber = glowMat(0xffa33d, 2.0);
    const h = lv2 ? 0.86 : 0.68;
    // twin heavy pylons
    const pylons = [];
    for (const side of [-1, 1]) {
      const pg = new T.Group(); pg.position.set(side * (lv2 ? 0.31 : 0.27), 0, 0); root.add(pg);
      const body = M(gBox(0.19, h, 0.32), dark, 0, 0.12 + h / 2, 0); pg.add(body);
      const face = M(gBox(0.12, h * 0.68, 0.025), steel, side * -0.075, 0.16 + h * 0.48, 0.17); pg.add(face);
      const cap = M(gBox(0.23, 0.07, 0.37), steel, 0, 0.15 + h + 0.035, 0); pg.add(cap);
      const foot = M(gBox(0.25, 0.12, 0.39), mat(FRIENDLY.blue, { metalness: 0.65, roughness: 0.3 }), 0, 0.1, 0); pg.add(foot);
      // amber diode strips on inner face
      for (let k = 0; k < 3; k++) {
        const stripMat = glowMat(0xffa33d, 1.8 + k * 0.2);
        const strip = M(gBox(0.028, 0.06, 0.2), stripMat, side * -0.101 * -1 * -1, 0.3 + k * (h * 0.22), 0); strip.position.x = -side * 0.1; pg.add(strip);
      }
      const light = M(gSphere(0.035, 8, 6), glowMat(0x5fe7ff, 2.6), side * 0.05, 0.19 + h, 0.15); pg.add(light);
      if (lv2) {
        const fin = M(gBox(0.07, 0.3, 0.1), steel, side * 0.13, 0.55 + h * 0.2, -0.11); fin.rotation.x = 0.2; pg.add(fin);
        const outer = M(gBox(0.07, h * 0.85, 0.18), mat(0x46617f, { metalness: 0.65, roughness: 0.32 }), side * 0.14, 0.12 + h * 0.52, 0); pg.add(outer);
      }
      pylons.push(pg);
    }
    // top bridge
    const bridge = M(gBox(lv2 ? 0.86 : 0.72, 0.1, 0.26), dark, 0, 0.2 + h, 0); root.add(bridge);
    root.add(M(gBox(lv2 ? 0.5 : 0.4, 0.045, 0.3), amber, 0, 0.26 + h, 0));
    if (lv2) {
      base.group.add(M(gTorus(0.45, 0.028, 6, 6), mat(0x6486ab, { metalness: 0.7, roughness: 0.3 }), 0, 0.12, 0));
      const shieldRing = M(gTorus(0.37, 0.014, 6, 32), glowMat(0x5fe7ff, 2.0, { transparent: true, opacity: 0.75 }), 0, 0.5, 0); shieldRing.rotation.x = PI / 2; root.add(shieldRing);
    }
    // central floating diode core in the gap
    const core = new T.Group(); core.position.y = 0.5 + (lv2 ? 0.08 : 0); root.add(core);
    const prism = M(gOcta(0.105, 0), glowMat(0x5fe7ff, 2.5), 0, 0, 0); prism.scale.set(0.8, 1.3, 0.8); core.add(prism);
    const coreRing = M(gTorus(0.15, 0.015, 6, 24), amber, 0, 0, 0); coreRing.rotation.x = PI / 2; core.add(coreRing);
    const coreRing2 = M(gTorus(0.15, 0.012, 6, 24), glowMat(0xffd27a, 1.9), 0, 0, 0); coreRing2.rotation.y = PI / 2; core.add(coreRing2);
    // data arcs crossing gap (thin glowing planes)
    for (let k = 0; k < 2; k++) {
      const arc = M(gTorus(0.2, 0.012, 5, 16, PI * 0.8), glowMat(0xffbe66, 1.4, { transparent: true, opacity: 0.6 }), 0, 0.35 + k * 0.2, 0);
      arc.rotation.z = -PI * 0.4; root.add(arc);
    }
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        core.rotation.y += dt * 0.9; prism.position.y = Math.sin(t * 2.1) * 0.02; coreRing.rotation.z += dt * 0.8; coreRing2.rotation.x += dt * 0.6;
        base.ring.rotation.z = -t * 0.35;
        const enc = data && data.encrypted;
        prism.material.emissiveIntensity = enc ? 0.3 : 2.5 + Math.sin(t * 2.5) * 0.3;
      },
      muzzle: new T.Vector3(0, 0.6, 0)
    };
    return root;
  }

  function buildInterceptor(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0x5fe7ff, false, 0.36); root.add(base.group);
    const lv2 = level >= 2;
    const dark = mat(0x152a44, { metalness: 0.72, roughness: 0.3 });
    const white = mat(0xe2f0ff, { metalness: 0.35, roughness: 0.28 });
    const blue = mat(0x2f6ea8, { metalness: 0.6, roughness: 0.3 });
    const accentMat = glowMat(0x5fe7ff, 2.2);
    // pedestal column & yoke
    root.add(M(gCyl(0.16, 0.22, 0.26, 8), dark, 0, 0.24, 0));
    root.add(M(gCyl(0.11, 0.13, 0.12, 8), blue, 0, 0.39, 0));
    const head = new T.Group(); head.position.y = 0.52; root.add(head);
    head.add(M(gBox(0.34, 0.2, 0.3), white, 0, 0, 0));
    head.add(M(gBox(0.2, 0.1, 0.34), dark, -0.04, 0.13, 0));
    // side armor / sensor
    head.add(M(gSphere(0.055, 10, 8), glowMat(0x76f0ff, 2.6), 0.04, 0.12, 0.16));
    head.add(M(gSphere(0.055, 10, 8), glowMat(0x76f0ff, 2.6), 0.04, 0.12, -0.16));
    const fins = [];
    for (const sz of [-1, 1]) {
      const fin = M(gBox(0.2, 0.08, 0.04), blue, -0.13, 0.02, sz * 0.19); fin.rotation.x = sz * 0.35; head.add(fin); fins.push(fin);
    }
    const barrelGroup = new T.Group(); barrelGroup.position.set(0.14, 0.02, 0); head.add(barrelGroup);
    let barrels = [], barrelSpin = null, muzzleX = 0.72;
    if (lv2 && branch === 'pierce') {
      accentMat.color.setHex(0xffa24a); accentMat.emissive.setHex(0xff9a3c);
      // twin long rail prongs
      for (const sz of [-0.075, 0.075]) {
        const rail = M(gBox(0.72, 0.055, 0.06), dark, 0.38, 0, sz); barrelGroup.add(rail);
        const edge = M(gBox(0.58, 0.018, 0.065), glowMat(0x5fe7ff, 2.4), 0.4, 0.035, sz); barrelGroup.add(edge);
        for (let i = 0; i < 4; i++) {
          const coil = M(gTorus(0.055, 0.014, 5, 16), glowMat(i % 2 ? 0xffb14a : 0x5fe7ff, 2.3), 0.24 + i * 0.13, 0, sz);
          coil.rotation.y = PI / 2; barrelGroup.add(coil);
        }
        const tip = M(gCone(0.035, 0.2, 6), white, 0.82, 0, sz); tip.rotation.z = -PI / 2; barrelGroup.add(tip);
      }
      barrelGroup.add(M(gBox(0.18, 0.14, 0.23), blue, 0.12, 0, 0));
      barrelGroup.add(M(gBox(0.3, 0.025, 0.025), glowMat(0xffb14a, 2.6), 0.37, 0, 0.0));
      muzzleX = 0.94;
    } else if (lv2 && branch === 'suppress') {
      accentMat.color.setHex(0x76ffcf); accentMat.emissive.setHex(0x76ffcf);
      barrelGroup.add(M(gCyl(0.11, 0.13, 0.26, 10), blue, 0.18, 0, 0).rotateZ(-PI / 2));
      barrelSpin = new T.Group(); barrelSpin.position.x = 0.42; barrelGroup.add(barrelSpin);
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * PI * 2;
        const b = M(gCyl(0.028, 0.028, 0.46, 8), dark, 0, Math.cos(a) * 0.065, Math.sin(a) * 0.065);
        b.rotation.z = -PI / 2; barrelSpin.add(b);
        const tip = M(gCyl(0.018, 0.022, 0.08, 8), glowMat(0x8dffc9, 2.2), 0.24, Math.cos(a) * 0.065, Math.sin(a) * 0.065); tip.rotation.z = -PI / 2; barrelSpin.add(tip);
      }
      barrelGroup.add(M(gTorus(0.12, 0.03, 8, 20), mat(0x3d5d80, { metalness: 0.65, roughness: 0.3 }), 0.24, 0, 0).rotateY(PI / 2));
      barrelGroup.add(M(gBox(0.24, 0.18, 0.2), blue, 0.1, 0, 0));
      muzzleX = 0.66;
    } else {
      // single long railgun
      const barrel = M(gBox(0.58, 0.07, 0.08), dark, 0.37, 0, 0); barrelGroup.add(barrel);
      barrelGroup.add(M(gBox(0.44, 0.022, 0.085), glowMat(0x5fe7ff, 2.3), 0.38, 0.045, 0));
      for (let i = 0; i < 3; i++) {
        const coil = M(gTorus(0.06, 0.016, 5, 16), glowMat(0x5fe7ff, 2.2), 0.24 + i * 0.16, 0, 0); coil.rotation.y = PI / 2; barrelGroup.add(coil);
      }
      barrelGroup.add(M(gBox(0.16, 0.16, 0.2), blue, 0.05, 0, 0));
      barrelGroup.add(M(gCone(0.045, 0.16, 6), white, 0.76, 0, 0).rotateZ(-PI / 2));
      muzzleX = 0.86;
    }
    // ammo drum / back
    head.add(M(gBox(0.16, 0.16, 0.24), blue, -0.2, 0.02, 0));
    head.add(M(gSphere(0.05, 8, 6), accentMat, -0.29, 0.04, 0));
    // antenna
    const ant = M(gCyl(0.01, 0.012, 0.26, 5), white, -0.1, 0.25, -0.1); ant.rotation.z = 0.15; head.add(ant);
    head.add(M(gSphere(0.025, 6, 5), glowMat(0xffb34a, 2.6), -0.12, 0.39, -0.1));
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const rc = Math.max(0, ((data && data.recoilUntil) || 0) - t) * 5.5;
        const k = Math.min(1, rc);
        barrelGroup.position.x = 0.14 - k * 0.08;
        head.position.y = 0.52 + Math.sin(t * 1.6) * 0.01;
        head.rotation.y = Math.sin(t * 0.5) * 0.04;
        if (barrelSpin) barrelSpin.rotation.x += dt * (data && data.recoilUntil > t ? 20 : 3);
        for (let i = 0; i < fins.length; i++) fins[i].rotation.z = Math.sin(t * 2 + i) * 0.08;
        base.ring.rotation.z = t * 0.3;
        const enc = data && data.encrypted;
        head.position.y = enc ? 0.5 : head.position.y;
        if (enc) {
          head.rotation.z = Math.sin(t * 38) * 0.025;
        } else head.rotation.z = 0;
      },
      muzzle: new T.Vector3(muzzleX, 0.02, 0),
      head: head,
      muzzleWorldLocal: new T.Vector3(muzzleX + 0.02, 0.54, 0)
    };
    return root;
  }

  function buildSandbox(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0xc08cff, true, 0.37); root.add(base.group);
    const lv2 = level >= 2;
    const dark = mat(0x1b1937, { metalness: 0.68, roughness: 0.32 });
    const white = mat(0xe7e2ff, { metalness: 0.35, roughness: 0.28 });
    const violet = glowMat(0xb984ff, 2.1);
    const cyan = glowMat(0x6fe8ff, 2.2);
    // pylons around
    const n = lv2 ? 4 : 3;
    const pylons = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2 + PI / 4;
      const pg = new T.Group(); pg.position.set(Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29); root.add(pg);
      const arm = M(gCyl(0.028, 0.05, lv2 ? 0.5 : 0.4, 6), white, 0, 0.27, 0); pg.add(arm);
      pg.add(M(gBox(0.09, 0.06, 0.09), dark, 0, 0.12, 0));
      pg.add(M(gSphere(0.035, 8, 6), violet, 0, lv2 ? 0.55 : 0.45, 0));
      pg.rotation.y = -a;
      pylons.push(pg);
    }
    // containment orb
    const orbGroup = new T.Group(); orbGroup.position.y = lv2 ? 0.48 : 0.44; root.add(orbGroup);
    const glass = new T.MeshStandardMaterial({ color: 0x88c8ff, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.26, emissive: 0x4d5eff, emissiveIntensity: 0.5, depthWrite: false });
    const orb = M(gSphere(0.24, 20, 14), glass, 0, 0, 0); orbGroup.add(orb);
    const innerMat = glowMat(0xc58bff, 2.5, { wireframe: false });
    const inner = M(gIco(0.125, 1), innerMat, 0, 0, 0); orbGroup.add(inner);
    const innerWire = M(gIco(0.17, 0), mat(0x9a7dff, { wireframe: true, metalness: 0.4, emissive: 0x6e4cff, emissiveIntensity: 1.0 }), 0, 0, 0); orbGroup.add(innerWire);
    const rings = [];
    const ringMat1 = glowMat(0xb984ff, 2.0, { transparent: true, opacity: 0.9 });
    const ringMat2 = glowMat(0x6fe8ff, 1.9, { transparent: true, opacity: 0.85 });
    const ring1 = M(gTorus(0.30, 0.014, 6, 36), ringMat1, 0, 0, 0); orbGroup.add(ring1); rings.push(ring1);
    const ring2 = M(gTorus(0.34, 0.012, 6, 36), ringMat2, 0, 0, 0); rings.push(ring2); orbGroup.add(ring2);
    ring1.rotation.x = 0.9; ring2.rotation.y = 0.8;
    if (lv2) {
      const ring3 = M(gTorus(0.39, 0.01, 6, 40), glowMat(0xd7b3ff, 1.7, { transparent: true, opacity: 0.75 }), 0, 0, 0); rings.push(ring3); orbGroup.add(ring3);
      const ship = M(gTorus(0.25, 0.035, 6, 24), dark, 0, -0.25, 0); ship.rotation.x = PI / 2; orbGroup.add(ship);
      // scanner drones
      for (let i = 0; i < 3; i++) {
        const d = M(gOcta(0.045, 0), i === 1 ? cyan : violet, Math.cos(i / 3 * PI * 2) * 0.37, Math.sin(i * 2.1) * 0.1, Math.sin(i / 3 * PI * 2) * 0.37);
        d.userData.orbit = { a: i / 3 * PI * 2, r: 0.37, s: 0.8 + i * 0.25 }; orbGroup.add(d); rings.push(d);
      }
    }
    // top detector dish
    const dish = M(gTorus(0.12, 0.02, 6, 20, PI * 1.4), cyan, 0, lv2 ? 0.84 : 0.74, 0); dish.rotation.set(0.7, 0.2, 0.3); root.add(dish);
    root.add(M(gCyl(0.01, 0.012, 0.22, 5), white, 0.04, lv2 ? 0.76 : 0.67, 0.03));
    // small hex console
    const console = M(gBox(0.2, 0.18, 0.2), dark, 0, 0.18, 0); root.add(console);
    root.add(M(gBox(0.13, 0.07, 0.025), glowMat(0xb984ff, 2.2), 0, 0.21, 0.105));
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
        orbGroup.position.y = (lv2 ? 0.48 : 0.44) + Math.sin(t * 1.8) * 0.015;
        inner.rotation.x += dt * 0.7; inner.rotation.y += dt * 1.1;
        innerWire.rotation.y -= dt * 0.45; innerWire.rotation.z += dt * 0.3;
        ring1.rotation.z += dt * 0.7; ring2.rotation.x += dt * 0.55; if (rings[2] && rings[2].isMesh) rings[2].rotation.z -= dt * 0.4;
        for (let i = 0; i < rings.length; i++) {
          const r = rings[i];
          if (r.userData.orbit) {
            const o = r.userData.orbit; const a = o.a + t * o.s;
            r.position.set(Math.cos(a) * o.r, Math.sin(t * 2 + i) * 0.12, Math.sin(a) * o.r); r.rotation.y = -a;
          }
        }
        dish.rotation.y = t * 1.2;
        base.ring.rotation.z = -t * 0.4;
        const rc = Math.max(0, ((data && data.recoilUntil) || 0) - t) * 4;
        orbGroup.scale.setScalar(1 + Math.min(0.12, rc * 0.12) + pulse * 0.015);
        innerMat.emissiveIntensity = data && data.encrypted ? 0.2 : 2.3 + pulse * 0.6;
        ringMat1.opacity = data && data.encrypted ? 0.25 : 0.7 + 0.25 * pulse;
      },
      muzzle: new T.Vector3(0, 0.48, 0)
    };
    return root;
  }

  function buildRepair(level, branch) {
    const root = new T.Group();
    const base = commonTowerBase(0x7dffaf, true, 0.37); root.add(base.group);
    const lv2 = level >= 2;
    const dark = mat(0x152b28, { metalness: 0.62, roughness: 0.34 });
    const white = mat(0xe9fff2, { metalness: 0.35, roughness: 0.28 });
    const green = glowMat(0x7dffaf, 2.2);
    const cyan = glowMat(0x78e6ff, 1.9);
    // central spire
    root.add(M(gCyl(0.11, 0.17, 0.16, 8), dark, 0, 0.2, 0));
    root.add(M(gBox(0.16, lv2 ? 0.58 : 0.46, 0.16), white, 0, lv2 ? 0.55 : 0.49, 0));
    root.add(M(gBox(0.18, 0.08, 0.18), mat(0x3b6b62, { metalness: 0.6, roughness: 0.3 }), 0, 0.29, 0));
    root.add(M(gBox(0.025, lv2 ? 0.32 : 0.24, 0.17), green, 0, lv2 ? 0.58 : 0.5, 0.0));
    // floating plus / cross
    const plusGroup = new T.Group(); plusGroup.position.y = lv2 ? 1.03 : 0.92; root.add(plusGroup);
    const armH = M(gBox(0.3, 0.085, 0.085), green, 0, 0, 0); plusGroup.add(armH);
    const armV = M(gBox(0.085, 0.3, 0.085), green, 0, 0, 0); plusGroup.add(armV);
    plusGroup.add(M(gSphere(0.065, 8, 6), white, 0, 0, 0));
    const halo = M(gTorus(0.27, 0.016, 6, 32), glowMat(0xc9ffe2, 1.9, { transparent: true, opacity: 0.85 }), 0, -0.04, 0); plusGroup.add(halo); halo.rotation.x = PI / 2;
    const halo2 = M(gTorus(0.19, 0.011, 6, 28), green, 0, 0.02, 0); plusGroup.add(halo2); halo2.rotation.x = 1.0;
    // curved arms
    const armN = lv2 ? 4 : 2;
    const arms = [];
    for (let i = 0; i < armN; i++) {
      const a = i / armN * PI * 2 + 0.4;
      const ag = new T.Group(); ag.rotation.y = -a; root.add(ag);
      const seg = M(gCyl(0.026, 0.038, 0.36, 6), white, 0.22, 0.36, 0); seg.rotation.z = -0.75; ag.add(seg);
      const j = M(gSphere(0.05, 8, 6), dark, 0.36, 0.48, 0); ag.add(j);
      const tip = M(gOcta(0.06, 0), green, 0.45, 0.5, 0); ag.add(tip);
      arms.push(ag);
    }
    // canisters
    root.add(M(gCyl(0.055, 0.055, 0.26, 8), mat(0x3c6f63, { metalness: 0.55, roughness: 0.35 }), 0.24, 0.22, -0.17));
    root.add(M(gCyl(0.045, 0.045, 0.22, 8), mat(0x3c6f63, { metalness: 0.55, roughness: 0.35 }), -0.24, 0.22, -0.15));
    root.add(M(gSphere(0.045, 8, 6), cyan, 0.24, 0.37, -0.17));
    root.add(M(gSphere(0.04, 8, 6), green, -0.24, 0.35, -0.15));
    // little drones
    const drones = [];
    for (let i = 0; i < (lv2 ? 3 : 2); i++) {
      const d = M(gOcta(0.055, 0), i % 2 ? green : cyan, 0, 0.68, 0);
      d.userData.orbit = { a: i * 2.1, r: 0.37, y: 0.62 + i * 0.08, s: 0.8 + i * 0.2 };
      root.add(d); drones.push(d);
    }
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        plusGroup.position.y = (lv2 ? 1.03 : 0.92) + Math.sin(t * 2.2) * 0.03;
        plusGroup.rotation.y += dt * 0.7;
        halo.rotation.z += dt * 0.5; halo2.rotation.z -= dt * 0.6;
        for (let i = 0; i < arms.length; i++) {
          const ag = arms[i];
          ag.children[0].rotation.z = -0.75 + Math.sin(t * 1.5 + i) * 0.06;
          ag.children[2].rotation.y += dt * 0.8;
        }
        for (const d of drones) {
          const o = d.userData.orbit; const a = o.a + t * o.s;
          d.position.set(Math.cos(a) * o.r, o.y + Math.sin(t * 2 + o.a) * 0.03, Math.sin(a) * o.r); d.rotation.y = -a;
        }
        for (let i = 0; i < arms.length; i++) {
          const ag = arms[i]; ag.scale.setScalar(data && data.skillGlow ? 1.08 + 0.04 * Math.sin(t * 8 + i) : 1);
        }
        base.ring.rotation.z = t * 0.45;
        const pulse = 0.75 + 0.25 * Math.sin(t * 3.0);
        plusGroup.scale.setScalar(data && data.encrypted ? 0.8 : (1 + (data && data.skillGlow ? 0.16 : 0.03 * pulse)));
        green.emissiveIntensity = data && data.encrypted ? 0.25 : (data && data.skillGlow ? 3.4 : 2.1 + 0.4 * pulse);
      },
      muzzle: new T.Vector3(0, 0.94, 0)
    };
    return root;
  }

  function buildTowerModel(type, level, branch) {
    let m;
    switch (type) {
      case 'firewall': m = buildFirewall(level || 1, branch); break;
      case 'honeypot': m = buildHoneypot(level || 1, branch); break;
      case 'gateway': m = buildGateway(level || 1, branch); break;
      case 'interceptor': m = buildInterceptor(level || 1, branch); break;
      case 'sandbox': m = buildSandbox(level || 1, branch); break;
      case 'repair': m = buildRepair(level || 1, branch); break;
      default: m = buildFirewall(1, null);
    }
    m.userData.type = type; m.userData.level = level || 1; m.userData.branch = branch || null;
    return m;
  }

  /* ================================================================== */
  /* ENEMIES                                                             */
  /* ================================================================== */
  function enemyBaseMaterials() {
    const dark = () => mat(0x2a0d1b, { metalness: 0.55, roughness: 0.42 });
    const crimson = () => mat(0x7a1535, { metalness: 0.45, roughness: 0.36, emissive: 0x3a0614, emissiveIntensity: 0.9 });
    const purple = () => mat(0x351347, { metalness: 0.5, roughness: 0.38, emissive: 0x1d062c, emissiveIntensity: 0.8 });
    const bone = () => mat(0xd4b7a6, { metalness: 0.2, roughness: 0.55 });
    const eye = (col) => glowMat(col || 0xff3a5c, 2.9);
    return { dark, crimson, purple, bone, eye };
  }
  function addContactShadow(root, radius, opacity) {
    const m = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: opacity == null ? 0.34 : opacity, depthWrite: false });
    const sh = M(gPlane(radius * 2, radius * 2), m, 0, 0.015, 0); sh.rotation.x = -PI / 2; sh.renderOrder = 2; root.add(sh);
    return sh;
  }

  function buildWorm() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    addContactShadow(root, 0.34, 0.32);
    const segs = [];
    const n = 5;
    const mats = [P.crimson(), P.dark(), P.crimson(), P.dark(), P.crimson()];
    for (let i = 0; i < n; i++) {
      const r = i === 0 ? 0.145 : 0.13 - i * 0.012;
      const sg = new T.Group(); sg.position.set(0, 0.18 + (0.02 * (n - i - 1)), -i * 0.14 - 0.02);
      const body = M(gSphere(r, 14, 10), mats[i], 0, 0, 0); body.scale.set(1, 0.9, 1.12); sg.add(body);
      const band = M(gTorus(r * 0.82, 0.024, 6, 16), glowMat(i % 2 ? 0xff7a3d : 0xff355e, 1.8), 0, 0, 0.04); sg.add(band);
      if (i === 0) {
        // head
        const head = M(gSphere(0.155, 16, 12), P.crimson(), 0, 0.02, 0.09); head.scale.set(1, 0.88, 1.1); sg.add(head);
        sg.add(M(gSphere(0.038, 8, 6), P.eye(0xfff26a), 0.075, 0.055, 0.16));
        sg.add(M(gSphere(0.038, 8, 6), P.eye(0xfff26a), -0.075, 0.055, 0.16));
        const jawTop = new T.Group(); jawTop.position.set(0.07, -0.02, 0.15); sg.add(jawTop);
        jawTop.add(M(gCone(0.038, 0.17, 6), P.bone(), 0.0, 0, 0.06).rotateX(PI / 2));
        const jawBot = new T.Group(); jawBot.position.set(-0.07, -0.02, 0.15); sg.add(jawBot);
        jawBot.add(M(gCone(0.038, 0.17, 6), P.bone(), 0.0, 0, 0.06).rotateX(PI / 2));
        sg.userData.jawTop = jawTop; sg.userData.jawBot = jawBot;
        for (const sx of [-0.09, 0.09]) {
          const ant = M(gCyl(0.012, 0.018, 0.2, 5), P.dark(), sx, 0.15, 0.05); ant.rotation.x = -0.5; ant.rotation.z = sx > 0 ? -0.4 : 0.4; sg.add(ant);
          sg.add(M(gSphere(0.025, 6, 5), glowMat(0xffb14a, 2.2), sx * 1.3, 0.24, 0.16));
        }
      } else {
        // little legs
        for (const sx of [-1, 1]) {
          const leg = M(gCyl(0.018, 0.022, 0.13, 5), P.dark(), sx * 0.11, -0.05, 0); leg.rotation.z = sx * 0.9; sg.add(leg);
        }
      }
      root.add(sg); segs.push(sg);
    }
    root.userData.rig = {
      animate: function (t, data, dt) {
        const frozen = data && data.frozen;
        const moving = !data || data.moving !== false;
        const speed = data && data.slow ? 0.5 : 1;
        const tt = frozen ? (data.freezeT || 0) : t;
        for (let i = 0; i < segs.length; i++) {
          const sg = segs[i];
          if (moving && !frozen) {
            sg.position.x = Math.sin(t * 7.2 * speed - i * 0.85) * (0.04 + i * 0.03);
            sg.position.y = 0.16 + i * 0.025 + Math.sin(t * 9 - i * 0.9) * 0.018;
            sg.rotation.y = Math.cos(t * 7.2 * speed - i * 0.85) * 0.22;
          } else if (!frozen) {
            sg.position.x = Math.sin(t * 2.2 - i * 0.6) * 0.025;
          }
          if (i === 0) {
            const attacking = data && data.attacking;
            const lunge = attacking ? Math.max(0, Math.sin(t * 10)) * 0.11 : 0;
            sg.position.z = -0.02 + lunge;
            if (sg.userData.jawTop) { sg.userData.jawTop.rotation.y = 0.25 + (attacking ? Math.abs(Math.sin(t * 12)) * 0.55 : 0.15); sg.userData.jawBot.rotation.y = -0.25 - (attacking ? Math.abs(Math.sin(t * 12)) * 0.55 : 0.15); }
          }
        }
      },
      head: segs[0]
    };
    return root;
  }

  function buildFlood() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    addContactShadow(root, 0.48, 0.38);
    const clusterRoot = new T.Group(); root.add(clusterRoot);
    const orbs = [];
    const specs = [[0, 0.27, 0.04, 0.23, 0], [0.22, 0.25, 0.1, 0.17, 1], [-0.2, 0.24, 0.06, 0.18, 2], [0.05, 0.4, -0.08, 0.16, 1], [-0.08, 0.22, -0.2, 0.17, 0]];
    for (const sp of specs) {
      const og = new T.Group(); og.position.set(sp[0], sp[1], sp[2]);
      const m = sp[4] ? P.crimson() : P.purple();
      const o = M(gIco(sp[3], 1), m, 0, 0, 0); og.add(o);
      const rim = M(gTorus(sp[3] * 0.92, 0.02, 5, 16), glowMat(sp[4] ? 0xff7a3d : 0xc44dff, 1.6), 0, 0, 0); og.add(rim);
      // tiny packet cubes embedded
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * PI * 2 + sp[4];
        const cube = M(gBox(0.06, 0.06, 0.06), P.dark(), Math.cos(a) * sp[3] * 0.7, Math.sin(a) * sp[3] * 0.6, Math.sin(a * 1.7) * sp[3] * 0.6); og.add(cube);
      }
      og.userData.base = og.position.clone(); og.userData.phase = sp[4] * 1.3 + sp[0] * 4;
      clusterRoot.add(og); orbs.push(og);
    }
    // ram plate at front (+Z)
    const ram = new T.Group(); ram.position.set(0, 0.3, 0.32); root.add(ram);
    const plate = M(gCyl(0.24, 0.2, 0.11, 6), P.dark(), 0, 0, 0); plate.rotation.x = PI / 2; ram.add(plate);
    const ramEdge = M(gTorus(0.21, 0.025, 6, 6), glowMat(0xff6a3a, 2.0), 0, 0, 0.055); ram.add(ramEdge);
    ram.add(M(gBox(0.16, 0.16, 0.06), glowMat(0xffb14a, 1.6), 0, 0, 0.075));
    // crawling appendages
    const limbs = [];
    for (let i = 0; i < 6; i++) {
      const a = -0.9 + i * 0.36;
      const side = i % 2 ? 1 : -1;
      const limb = M(gCyl(0.035, 0.05, 0.3, 5), P.dark(), side * 0.34, 0.13, Math.cos(a) * 0.26);
      limb.rotation.z = side * 1.0; limb.rotation.x = -Math.sin(a) * 0.5; root.add(limb); limbs.push(limb);
    }
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const frozen = data && data.frozen;
        const tt = frozen ? (data.freezeT || 0) : t;
        clusterRoot.rotation.y = frozen ? 0 : Math.sin(t * 1.8) * 0.12;
        clusterRoot.scale.setScalar(1 + (frozen ? 0 : Math.sin(t * 4.2) * 0.035));
        for (let i = 0; i < orbs.length; i++) {
          const o = orbs[i], b = o.userData.base;
          o.position.y = b.y + (frozen ? 0 : Math.sin(t * 2.8 + o.userData.phase) * 0.022);
          o.rotation.x += dt * (0.25 + i * 0.05); o.rotation.y += dt * (0.18 + i * 0.04);
        }
        const attack = data && data.attacking;
        const slam = attack ? Math.max(0, Math.sin(t * 7.5)) : 0;
        ram.position.z = 0.32 + slam * 0.16; ram.position.y = 0.3 - slam * 0.03;
        for (let i = 0; i < limbs.length; i++) {
          const a = i % 2 ? 1 : -1;
          limbs[i].rotation.z = a * (1.0 + (frozen ? 0 : Math.sin(t * 5.5 + i) * 0.22));
        }
      }
    };
    return root;
  }

  function buildTrojan() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    addContactShadow(root, 0.34, 0.3);
    const disguise = new T.Group(); root.add(disguise);
    // innocuous wrapped data parcel
    const boxMat = mat(0xe9e2c8, { metalness: 0.12, roughness: 0.62 });
    const ribbon = mat(0x4bc6c9, { metalness: 0.3, roughness: 0.42, emissive: 0x0d5f62, emissiveIntensity: 0.5 });
    const gold = mat(0xffc45c, { metalness: 0.45, roughness: 0.32, emissive: 0x6b4305, emissiveIntensity: 0.4 });
    const parcel = M(gRounded(0.38, 0.34, 0.32, 0.06), boxMat, 0, 0.0, 0); disguise.add(parcel);
    const band1 = M(gBox(0.075, 0.336, 0.4), ribbon, 0, 0.2, 0); disguise.add(band1);
    const band2 = M(gBox(0.4, 0.075, 0.4), ribbon, 0, 0.2, 0); disguise.add(band2);
    // bow on top
    for (const side of [-1, 1]) {
      const loop = M(gTorus(0.065, 0.024, 6, 14), gold, side * 0.065, 0.4, 0); loop.scale.set(1.1, 0.7, 0.5); loop.rotation.z = side * 0.5; disguise.add(loop);
    }
    disguise.add(M(gSphere(0.03, 8, 6), gold, 0, 0.39, 0));
    // shipping labels (top + front so the disguise reads clearly from the camera)
    const labelMat = mat(0xffffff, { roughness: 0.7, metalness: 0.05 });
    const inkMat = mat(0x2a3742, { roughness: 0.6 });
    const label = M(gBox(0.15, 0.006, 0.1), labelMat, 0.08, 0.368, -0.07); disguise.add(label);
    const barcode = M(gBox(0.11, 0.008, 0.03), inkMat, 0.08, 0.372, -0.07); disguise.add(barcode);
    disguise.add(M(gBox(0.15, 0.09, 0.006), labelMat, 0.105, 0.29, 0.202));
    disguise.add(M(gBox(0.105, 0.022, 0.007), inkMat, 0.105, 0.29, 0.203));
    disguise.add(M(gBox(0.15, 0.014, 0.006), inkMat, 0.105, 0.335, 0.203));
    disguise.add(M(gSphere(0.018, 6, 5), glowMat(0x7dffd6, 2.2), -0.15, 0.3, 0.175));
    disguise.add(M(gBox(0.06, 0.06, 0.02), gold, 0.14, 0.22, 0.172));
    // monster revealed form
    const monster = new T.Group(); root.add(monster); monster.visible = false;
    const body = M(gSphere(0.2, 14, 10), P.purple(), 0, 0.28, 0); body.scale.set(1.25, 0.82, 1.15); monster.add(body);
    const carapace = M(gSphere(0.19, 10, 8), P.dark(), 0, 0.35, -0.05); carapace.scale.set(1.15, 0.65, 1.2); monster.add(carapace);
    monster.add(M(gSphere(0.055, 8, 6), glowMat(0xc787ff, 2.8), 0.085, 0.34, 0.16));
    monster.add(M(gSphere(0.055, 8, 6), glowMat(0xc787ff, 2.8), -0.085, 0.34, 0.16));
    for (let i = 0; i < 3; i++) {
      const a = -0.5 + i * 0.5;
      const tooth = M(gCone(0.028, 0.1, 5), P.bone(), Math.sin(a) * 0.1, 0.2, 0.19); tooth.rotation.x = 0.4; monster.add(tooth);
    }
    const legs = [];
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const lg = new T.Group(); lg.position.set(side * 0.17, 0.2, 0.12 - i * 0.14); monster.add(lg);
      const upper = M(gCyl(0.022, 0.03, 0.28, 5), P.dark(), side * 0.1, 0.04, 0); upper.rotation.z = side * 1.1; lg.add(upper);
      const lower = M(gCyl(0.015, 0.022, 0.28, 5), P.crimson(), side * 0.25, -0.11, 0.03); lower.rotation.z = side * 0.3; lg.add(lower);
      lg.userData.side = side; lg.userData.i = i; legs.push(lg);
    }
    for (const side of [-1, 1]) {
      const arm = M(gCone(0.05, 0.28, 6), P.bone(), side * 0.23, 0.3, 0.24); arm.rotation.x = 1.2; arm.rotation.z = side * 0.5; monster.add(arm);
    }
    const mEyeMat = glowMat(0xc787ff, 2.8);
    // small cracks
    const crack = M(gTorus(0.2, 0.012, 5, 18, PI * 0.8), glowMat(0xc787ff, 2.2), 0, 0.28, 0.0); crack.rotation.set(0.5, 0.4, 0.1); monster.add(crack);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const hidden = !data || data.hidden !== false;
        disguise.visible = hidden; monster.visible = !hidden;
        if (hidden) {
          disguise.position.y = Math.sin(t * 2.0 + 0.5) * 0.022;
          disguise.rotation.z = Math.sin(t * 1.1) * 0.045;
          disguise.rotation.y = Math.sin(t * 0.7) * 0.1;
          band1.material.emissiveIntensity = 0.45 + Math.sin(t * 3.1) * 0.2;
        } else {
          monster.position.y = Math.abs(Math.sin(t * 5.8)) * 0.025;
          for (const lg of legs) lg.rotation.x = Math.sin(t * 10 + lg.userData.i * 1.4 + lg.userData.side) * 0.55;
          crack.rotation.z += dt * 0.8;
          const attacking = data && data.attacking;
          monster.position.z = attacking ? Math.max(0, Math.sin(t * 11)) * 0.08 : 0;
        }
      }
    };
    return root;
  }

  function buildRansomware() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    addContactShadow(root, 0.35, 0.32);
    const robe = mat(0x2a1238, { metalness: 0.45, roughness: 0.5, emissive: 0x13061e, emissiveIntensity: 0.9 });
    const trim = glowMat(0xb04aff, 2.1);
    const gold = mat(0xffb45a, { metalness: 0.55, roughness: 0.3, emissive: 0x6b3205, emissiveIntensity: 0.7 });
    const body = new T.Group(); body.position.y = 0.08; root.add(body);
    // cloak / robe
    const cloak = M(gCyl(0.14, 0.3, 0.5, 10), robe, 0, 0.27, 0); body.add(cloak);
    cloak.scale.z = 0.8;
    const coatTrim = M(gTorus(0.25, 0.025, 6, 20), trim, 0, 0.06, 0); coatTrim.rotation.x = PI / 2; coatTrim.scale.z = 0.8; body.add(coatTrim);
    const hem = M(gTorus(0.15, 0.02, 6, 16, PI * 1.1), gold, 0, 0.45, 0.02); hem.rotation.x = 0.5; body.add(hem);
    // hood + mask
    const hood = M(gSphere(0.18, 14, 10), robe, 0, 0.6, -0.01); hood.scale.set(0.95, 1.1, 0.95); body.add(hood);
    const face = M(gSphere(0.125, 12, 8), mat(0x0c0712, { roughness: 0.35, metalness: 0.6, emissive: 0x1f0a30, emissiveIntensity: 1.2 }), 0, 0.6, 0.1); face.scale.set(0.92, 1.0, 0.5); body.add(face);
    const eyeL = M(gBox(0.055, 0.022, 0.03), glowMat(0xff3a7a, 3.0), -0.05, 0.63, 0.16); eyeL.rotation.z = -0.2; body.add(eyeL);
    const eyeR = M(gBox(0.055, 0.022, 0.03), glowMat(0xff3a7a, 3.0), 0.05, 0.63, 0.16); eyeR.rotation.z = 0.2; body.add(eyeR);
    // padlock chest
    const lock = new T.Group(); lock.position.set(0, 0.36, 0.15); body.add(lock);
    const lockBody = M(gRounded(0.15, 0.07, 0.14, 0.03), gold, 0, 0, 0); lock.add(lockBody);
    const shackle = M(gTorus(0.06, 0.022, 6, 18, PI), gold, 0, 0.14, 0); lock.add(shackle);
    lock.add(M(gBox(0.075, 0.018, 0.015), glowMat(0xfff1c9, 2.6), 0, 0.02, 0.04));
    lock.add(M(gBox(0.018, 0.075, 0.015), glowMat(0xfff1c9, 2.6), 0, 0.02, 0.04));
    // arms + key staff
    const staff = new T.Group(); staff.position.set(0.28, 0.32, 0.06); body.add(staff);
    const armR = M(gCyl(0.035, 0.045, 0.3, 6), robe, -0.06, 0.08, 0); armR.rotation.z = -1.0; staff.add(armR);
    const shaft = M(gCyl(0.022, 0.028, 0.62, 7), gold, 0, 0.22, 0); staff.add(shaft);
    const keyHead = M(gTorus(0.1, 0.028, 6, 22), glowMat(0xff4f9a, 2.3), 0, 0.6, 0); staff.add(keyHead);
    staff.add(M(gBox(0.05, 0.11, 0.05), gold, 0.07, 0.46, 0));
    staff.add(M(gSphere(0.035, 8, 6), glowMat(0xff3a7a, 2.8), 0, 0.61, 0));
    const armL = M(gCyl(0.035, 0.045, 0.28, 6), robe, -0.23, 0.34, 0.02); armL.rotation.z = 0.95; body.add(armL);
    // orbiting chains / bits
    const chains = [];
    for (let i = 0; i < 3; i++) {
      const c = M(gTorus(0.19 + i * 0.05, 0.014, 5, 22, PI * 1.2), glowMat(i % 2 ? 0xb04aff : 0xff4f9a, 1.8, { transparent: true, opacity: 0.7 }), 0, 0.42, 0);
      c.userData.a = i * 2.1; root.add(c); chains.push(c);
    }
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const frozen = data && data.frozen;
        const tt = frozen ? (data.freezeT || 0) : t;
        body.position.y = 0.08 + (frozen ? 0 : Math.sin(t * 2.1) * 0.025);
        body.rotation.z = frozen ? 0 : Math.sin(t * 1.2) * 0.035;
        staff.rotation.z = frozen ? 0 : Math.sin(t * 1.5 + 0.4) * 0.08;
        keyHead.rotation.z += dt * (data && data.attacking ? 2.8 : 0.8);
        for (let i = 0; i < chains.length; i++) {
          const c = chains[i]; const a = c.userData.a + (frozen ? 0 : t * (0.55 + i * 0.15));
          c.position.set(Math.cos(a) * (0.22 + i * 0.03), 0.42 + Math.sin(t * 1.8 + i) * 0.06, Math.sin(a) * (0.22 + i * 0.03));
          c.rotation.y = -a; c.rotation.x = 0.7;
        }
        eyeL.material.emissiveIntensity = eyeR.material.emissiveIntensity = (data && data.attacking) ? 4.2 : 2.8;
      }
    };
    root.userData.rig.recoil = 0;
    return root;
  }

  function buildHotspot() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    // flying root is rendered high above the map; local base at 0
    const dark = mat(0x1c0f2e, { metalness: 0.7, roughness: 0.3 });
    const white = mat(0xdbe6ff, { metalness: 0.35, roughness: 0.3 });
    const cyan = glowMat(0x57e7ff, 2.3);
    const magenta = glowMat(0xff4fd8, 2.2);
    const body = new T.Group(); root.add(body);
    const core = M(gSphere(0.19, 14, 10), dark, 0, 0, 0); core.scale.set(1, 0.8, 1.15); body.add(core);
    const shell = M(gOcta(0.24, 1), mat(0x2e1a44, { metalness: 0.6, roughness: 0.32 }), 0, 0, 0); shell.scale.set(1, 0.55, 1.2); body.add(shell);
    // signal rings
    const rings = [];
    for (let i = 0; i < 2; i++) {
      const rg = M(gTorus(0.27 + i * 0.07, 0.018, 5, 28, PI * 1.4), i ? magenta : cyan, 0, 0, 0);
      rg.rotation.x = 0.5 + i * 0.5; rg.rotation.z = i * 1.2; body.add(rg); rings.push(rg);
    }
    // wings / fan blades
    const wings = [];
    for (const side of [-1, 1]) {
      const wg = new T.Group(); wg.position.set(side * 0.2, 0.02, 0); body.add(wg);
      const blade = M(gBox(0.36, 0.028, 0.18), white, side * 0.17, 0, 0.02); wg.add(blade);
      const edge = M(gBox(0.32, 0.035, 0.025), magenta, side * 0.17, 0.0, 0.115); wg.add(edge);
      const strut = M(gBox(0.03, 0.05, 0.24), dark, side * 0.09, 0, 0.02); wg.add(strut);
      wg.userData.side = side; wings.push(wg);
    }
    // antenna and "rogue AP" beacon below
    const antenna = M(gCyl(0.012, 0.02, 0.3, 6), dark, 0, 0.26, 0); body.add(antenna);
    body.add(M(gSphere(0.045, 8, 6), magenta, 0, 0.43, 0));
    body.add(M(gCyl(0.018, 0.03, 0.12, 6), cyan, 0, -0.22, 0));
    // downward wireless tether to ground (local root at y=2.75)
    const beamMat = new T.MeshBasicMaterial({ color: 0x58e8ff, transparent: true, opacity: 0.09, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const beam = M(gCone(0.34, 2.55, 20).rotateX(0), beamMat, 0, -1.4, 0); beam.renderOrder = 4; root.add(beam);
    const beamRing = M(gTorus(0.36, 0.012, 5, 32), glowMat(0x57e7ff, 1.6, { transparent: true, opacity: 0.5 }), 0, -2.6, 0); beamRing.rotation.x = PI / 2; root.add(beamRing);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        body.position.y = Math.sin(t * 2.6 + 0.4) * 0.06;
        body.rotation.z = Math.sin(t * 1.3) * 0.08;
        body.rotation.y = Math.sin(t * 1.0) * 0.12;
        shell.rotation.y += dt * 0.8;
        for (let i = 0; i < rings.length; i++) {
          rings[i].rotation.z += dt * (i ? -1.2 : 1.0);
          const s = 1 + Math.sin(t * 5.2 + i * 1.7) * 0.12; rings[i].scale.setScalar(s);
        }
        for (const wg of wings) wg.rotation.z = wg.userData.side * (0.25 + Math.sin(t * 9.0) * 0.45);
        beamMat.opacity = 0.06 + 0.035 * (0.5 + 0.5 * Math.sin(t * 4.0));
        beamRing.scale.setScalar(1 + 0.2 * (0.5 + 0.5 * Math.sin(t * 3.0)));
      }
    };
    return root;
  }

  function buildPacker() {
    const root = new T.Group();
    const P = enemyBaseMaterials();
    addContactShadow(root, 0.46, 0.36);
    const shellMat = mat(0x3b1a24, { metalness: 0.58, roughness: 0.4 });
    const plateMat = mat(0x9c5b2e, { metalness: 0.5, roughness: 0.35, emissive: 0x3a1b05, emissiveIntensity: 0.7 });
    const orange = glowMat(0xffa13c, 2.2);
    const body = new T.Group(); root.add(body); body.position.y = 0.25;
    const base = M(gDodeca(0.27), shellMat, 0, 0.05, 0); base.scale.set(1.15, 0.85, 1.1); body.add(base);
    // hex armor plates
    const plates = [];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2;
      const p = M(gCyl(0.12, 0.14, 0.05, 6), plateMat, Math.cos(a) * 0.24, 0.08 + (i % 2) * 0.04, Math.sin(a) * 0.22);
      p.rotation.z = PI / 2; p.rotation.y = -a; body.add(p); plates.push(p);
    }
    // front shield plates
    for (let i = -1; i <= 1; i++) {
      const p = M(gBox(0.14, 0.22, 0.055), plateMat, i * 0.16, 0.02, 0.3 - Math.abs(i) * 0.035); p.rotation.y = -i * 0.2; body.add(p);
      const e = M(gBox(0.07, 0.025, 0.065), orange, i * 0.16, 0.1, 0.305 - Math.abs(i) * 0.035); e.rotation.y = -i * 0.2; body.add(e);
    }
    // back emitter tower
    const emit = new T.Group(); emit.position.set(0, 0.3, -0.08); body.add(emit);
    emit.add(M(gCyl(0.06, 0.1, 0.22, 8), shellMat, 0, 0, 0));
    const halo = M(gTorus(0.16, 0.022, 6, 24), orange, 0, 0.14, 0); halo.rotation.x = PI / 2 + 0.25; emit.add(halo);
    const halo2 = M(gTorus(0.1, 0.016, 6, 20), glowMat(0xffd27a, 2.0), 0, 0.16, 0); halo2.rotation.x = PI / 2 - 0.4; emit.add(halo2);
    emit.add(M(gOcta(0.06, 0), orange, 0, 0.22, 0));
    // crab legs
    const legs = [];
    for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
      const lg = new T.Group(); lg.position.set(side * 0.24, 0.16, -0.12 + i * 0.24); root.add(lg);
      const up = M(gCyl(0.035, 0.045, 0.26, 5), shellMat, side * 0.1, 0.06, 0); up.rotation.z = side * 0.95; lg.add(up);
      const low = M(gCyl(0.022, 0.032, 0.26, 5), plateMat, side * 0.22, -0.07, 0.02); low.rotation.z = side * 0.25; lg.add(low);
      lg.userData.side = side; lg.userData.i = i; legs.push(lg);
    }
    // faint hex shield bubble
    const bubbleMat = new T.MeshBasicMaterial({ color: 0xffb355, map: shieldTexture(), transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const bubble = M(gSphere(0.44, 16, 10), bubbleMat, 0, 0.24, 0); root.add(bubble);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const frozen = data && data.frozen;
        body.position.y = 0.25 + (frozen ? 0 : Math.sin(t * 3.6) * 0.018);
        body.rotation.z = frozen ? 0 : Math.sin(t * 2.0) * 0.03;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          if (!frozen) l.rotation.x = Math.sin(t * 6.4 + l.userData.i * 2 + l.userData.side) * 0.5;
        }
        for (let i = 0; i < plates.length; i++) plates[i].position.y = 0.08 + (i % 2) * 0.04 + Math.sin(t * 2.4 + i) * 0.01;
        emit.rotation.y = t * 0.8; halo.rotation.z = t * 0.9; halo2.rotation.z = -t * 1.3;
        bubble.rotation.y = t * 0.15; bubbleMat.opacity = 0.13 + 0.06 * (0.5 + 0.5 * Math.sin(t * 2.7));
      }
    };
    return root;
  }

  /* ---------------------------- BOSSES ------------------------------ */
  function buildBossWankui() {
    const root = new T.Group();
    const dark = mat(0x1d0b19, { metalness: 0.55, roughness: 0.42 });
    const crimson = mat(0x6e102d, { metalness: 0.45, roughness: 0.36, emissive: 0x33040f, emissiveIntensity: 0.9 });
    const bone = mat(0xd8bfae, { metalness: 0.2, roughness: 0.5 });
    const red = glowMat(0xff3654, 2.6);
    const orange = glowMat(0xff8f3f, 2.3);
    addContactShadow(root, 0.8, 0.45);
    const body = new T.Group(); root.add(body);
    // dark central throne/core
    const core = M(gDodeca(0.34), dark, 0, 0.55, 0); core.scale.set(1.05, 1.0, 0.9); body.add(core);
    const coreRing = M(gTorus(0.4, 0.035, 8, 32), red, 0, 0.55, 0); coreRing.rotation.x = 1.1; body.add(coreRing);
    const coreRing2 = M(gTorus(0.46, 0.028, 8, 32, PI * 1.4), orange, 0, 0.55, 0); coreRing2.rotation.x = 0.4; coreRing2.rotation.z = 0.6; body.add(coreRing2);
    // giant main mask
    const mask = new T.Group(); mask.position.set(0, 0.72, 0.28); body.add(mask);
    const maskFace = M(gSphere(0.23, 16, 12), bone, 0, 0, 0); maskFace.scale.set(0.92, 1.15, 0.5); mask.add(maskFace);
    for (const sx of [-1, 1]) {
      const eye = M(gBox(0.11, 0.045, 0.05), glowMat(0xffe36b, 3.0), sx * 0.085, 0.06, 0.1); eye.rotation.z = sx * 0.25; mask.add(eye);
      const eyeGlow = M(gSphere(0.07, 8, 6), glowMat(0xff7a3c, 1.5, { transparent: true, opacity: 0.45 }), sx * 0.085, 0.06, 0.12); mask.add(eyeGlow);
      const horn = M(gCone(0.055, 0.28, 6), dark, sx * 0.18, 0.25, -0.02); horn.rotation.z = sx * -0.55; mask.add(horn);
    }
    const mouth = M(gBox(0.17, 0.035, 0.06), dark, 0, -0.12, 0.11); mask.add(mouth);
    for (let i = 0; i < 4; i++) {
      const tooth = M(gBox(0.022, 0.055, 0.05), bone, -0.063 + i * 0.042, -0.095, 0.115); mask.add(tooth);
    }
    mask.add(M(gBox(0.08, 0.12, 0.05), crimson, 0, 0.25, 0.02));
    // crown of small masks
    const miniMasks = [];
    const miniCols = [0xff3a54, 0xff9a3c, 0xc46bff, 0xff3a54, 0x57e7ff];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2;
      const mg = new T.Group(); mg.position.set(Math.cos(a) * 0.54, 0.78 + Math.sin(i * 1.8) * 0.16, Math.sin(a) * 0.46); body.add(mg);
      const fm = M(gSphere(0.105, 10, 8), i % 2 ? bone : crimson, 0, 0, 0); fm.scale.set(0.9, 1.15, 0.55); mg.add(fm);
      mg.add(M(gSphere(0.03, 6, 5), glowMat(miniCols[i], 2.8), 0.04, 0.03, 0.065));
      mg.add(M(gSphere(0.03, 6, 5), glowMat(miniCols[i], 2.8), -0.04, 0.03, 0.065));
      mg.add(M(gCone(0.06, 0.22, 5), dark, 0, 0.15, 0));
      mg.userData.orbit = { a: a, r: 0.54, y: 0.78, speed: 0.4 + i * 0.04 };
      miniMasks.push(mg);
      // puppet strings to center
      const str = M(gCyl(0.008, 0.008, 0.58, 4), glowMat(0xff8f6a, 1.0, { transparent: true, opacity: 0.45 }), Math.cos(a) * 0.28, 1.18, Math.sin(a) * 0.24);
      str.userData.a = a; body.add(str); mg.userData.string = str;
    }
    // arms / puppet tendrils
    const arms = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * PI * 2 + PI / 6;
      const ag = new T.Group(); ag.position.set(Math.cos(a) * 0.33, 0.42, Math.sin(a) * 0.3); ag.rotation.y = -a; body.add(ag);
      const arm1 = M(gCyl(0.035, 0.05, 0.45, 6), dark, 0.18, 0.1, 0); arm1.rotation.z = -1.05; ag.add(arm1);
      const joint = M(gSphere(0.065, 8, 6), red, 0.38, 0.22, 0); ag.add(joint);
      const arm2 = M(gCyl(0.022, 0.038, 0.46, 6), crimson, 0.5, 0.05, 0); arm2.rotation.z = -2.2; ag.add(arm2);
      const hand = M(gSphere(0.06, 8, 6), bone, 0.62, -0.12, 0); ag.add(hand);
      ag.userData.a = a; arms.push(ag);
    }
    // lower tether skirt
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2;
      const strand = M(gCyl(0.015, 0.03, 0.5, 5), dark, Math.cos(a) * 0.28, 0.22, Math.sin(a) * 0.26); strand.rotation.z = Math.cos(a) * 0.3; strand.rotation.x = -Math.sin(a) * 0.3; body.add(strand);
      body.add(M(gSphere(0.04, 6, 5), i % 2 ? orange : red, Math.cos(a) * 0.36, 0.0, Math.sin(a) * 0.34));
    }
    // phase2 orbiting ghost worm heads
    const ghosts = [];
    for (let i = 0; i < 4; i++) {
      const gh = M(gOcta(0.07, 0), glowMat(i % 2 ? 0xff703a : 0xff3654, 2.4, { transparent: true, opacity: 0.85 }), 0, 1.0, 0);
      gh.userData.a = i * 1.6; gh.visible = false; body.add(gh); ghosts.push(gh);
    }
    const light = new T.PointLight(0xff4a5e, 0.7, 4.5, 2); light.position.set(0, 0.8, 0.3); root.add(light);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const phase = data && data.phase ? data.phase : 0;
        body.position.y = Math.sin(t * 1.5) * 0.035;
        body.rotation.z = Math.sin(t * 0.8) * 0.025;
        core.rotation.y += dt * 0.3;
        coreRing.rotation.z += dt * 0.7; coreRing2.rotation.x += dt * 0.5;
        mask.position.y = 0.72 + Math.sin(t * 2.0 + 0.3) * 0.025;
        mask.rotation.z = Math.sin(t * 1.2) * 0.05;
        for (const mg of miniMasks) {
          const o = mg.userData.orbit; const a = o.a + t * o.speed * (phase ? 1.8 : 1);
          const r = o.r * (phase ? 1.14 : 1);
          mg.position.set(Math.cos(a) * r, 0.8 + Math.sin(t * 2.1 + o.a * 2) * 0.12, Math.sin(a) * r * 0.86);
          mg.rotation.y = -a + PI / 2; mg.rotation.z = Math.sin(t * 2.5 + o.a) * 0.1;
          if (mg.userData.string) {
            const s = mg.userData.string;
            s.position.set(Math.cos(a) * r * 0.5, 1.17, Math.sin(a) * r * 0.43);
            s.rotation.y = -a; s.rotation.z = Math.sin(t * 1.8 + o.a) * 0.12;
          }
        }
        for (let i = 0; i < arms.length; i++) {
          const ag = arms[i], a = ag.userData.a;
          if (phase) {
            ag.rotation.x = Math.sin(t * 3 + i) * 0.25;
            ag.children[1].scale.setScalar(1 + 0.15 * Math.sin(t * 4 + i));
          } else {
            ag.rotation.x = Math.sin(t * 1.1 + i) * 0.08;
          }
        }
        for (let i = 0; i < ghosts.length; i++) {
          const gh = ghosts[i]; gh.visible = phase >= 1;
          if (gh.visible) {
            const a = gh.userData.a + t * 1.2;
            gh.position.set(Math.cos(a) * 0.68, 0.9 + Math.sin(t * 3 + i) * 0.16, Math.sin(a) * 0.55);
            gh.rotation.y += dt * 2.2;
          }
        }
        // phase 2 spectral glow: scale main ring
        coreRing.scale.setScalar(phase ? 1.12 + Math.sin(t * 4) * 0.04 : 1);
        light.intensity = (phase ? 1.3 : 0.7) + Math.sin(t * 3) * 0.15;
      }
    };
    return root;
  }

  function buildBossShenlou() {
    const root = new T.Group();
    const dark = mat(0x1a1036, { metalness: 0.62, roughness: 0.32 });
    const violet = mat(0x4c1f86, { metalness: 0.5, roughness: 0.34, emissive: 0x230a48, emissiveIntensity: 1.1 });
    const glass = mat(0x7d5cff, { metalness: 0.35, roughness: 0.15, transparent: true, opacity: 0.55, emissive: 0x3e1f9e, emissiveIntensity: 1.0, side: T.DoubleSide });
    const magenta = glowMat(0xd45cff, 2.5);
    const cyan = glowMat(0x5fe7ff, 2.3);
    addContactShadow(root, 0.9, 0.4);
    const body = new T.Group(); body.position.y = 0.28; root.add(body);
    // central eye/core
    const eyeWhite = M(gSphere(0.25, 18, 14), mat(0xe5ddff, { metalness: 0.15, roughness: 0.2, emissive: 0x5b3bb5, emissiveIntensity: 0.35 }), 0, 0.48, 0.05); body.add(eyeWhite);
    const iris = M(gSphere(0.135, 16, 12), glowMat(0xbe7aff, 2.6), 0, 0.48, 0.235); iris.scale.set(1, 1, 0.35); body.add(iris);
    const pupil = M(gSphere(0.06, 12, 8), mat(0x090316, { roughness: 0.2 }), 0, 0.48, 0.3); pupil.scale.set(0.55, 1.15, 0.25); body.add(pupil);
    const eyeRing = M(gTorus(0.3, 0.028, 8, 32), magenta, 0, 0.48, 0.04); body.add(eyeRing);
    // darker core mass behind
    const core = M(gDodeca(0.27), dark, 0, 0.42, -0.15); core.scale.set(1.1, 0.8, 0.9); body.add(core);
    // wing shards like mirrored screens
    const shards = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const a = side * (0.48 + i * 0.26);
        const len = 0.42 - i * 0.055;
        const sg = new T.Group(); sg.position.set(Math.cos(a) * (0.28 + i * 0.16), 0.46 + (i === 0 ? 0.09 : 0), Math.sin(a) * (0.28 + i * 0.16)); body.add(sg);
        const plate = M(gBox(len, 0.05, 0.025), i % 2 ? glass : violet, side * len * 0.42, 0, 0); sg.add(plate);
        const edge = M(gBox(len * 0.86, 0.022, 0.032), i % 2 ? cyan : magenta, side * len * 0.42, 0.024, 0.012); sg.add(edge);
        sg.rotation.y = -a; sg.rotation.z = side * (0.08 + i * 0.055);
        sg.userData.side = side; sg.userData.i = i; sg.userData.baseY = sg.position.y; sg.userData.baseX = sg.position.x; sg.userData.baseZ = sg.position.z;
        shards.push(sg);
      }
    }
    // outer curved wing frames
    for (const side of [-1, 1]) {
      const frame = M(gTorus(0.62, 0.022, 6, 32, PI * 0.75), violet, side * 0.2, 0.42, -0.06);
      frame.rotation.x = PI / 2; frame.rotation.z = side > 0 ? -0.55 : PI + 0.55; frame.scale.set(1, 0.55, 1); body.add(frame);
    }
    // tendrils and lower mirage rods
    const tendrils = [];
    for (let i = 0; i < 4; i++) {
      const a = -0.8 + i * 0.53;
      const t = M(gCyl(0.018, 0.036, 0.48, 5), dark, Math.sin(a) * 0.3, 0.14, -0.16 + Math.cos(a) * 0.08); t.rotation.z = Math.sin(a) * 0.3; t.rotation.x = 0.25; body.add(t); tendrils.push(t);
      body.add(M(gOcta(0.045, 0), i % 2 ? cyan : magenta, Math.sin(a) * 0.3, -0.1, -0.08)); 
    }
    // orbiting fake route halo / mirrors
    const halo = new T.Group(); halo.position.y = 0.48; body.add(halo);
    for (let i = 0; i < 3; i++) {
      const ring = M(gTorus(0.5 + i * 0.07, 0.013, 5, 40, PI * 1.35), i % 2 ? cyan : magenta, 0, 0, 0);
      ring.rotation.x = 0.55 + i * 0.5; ring.rotation.z = i * 1.3; ring.userData.i = i; halo.add(ring);
    }
    // floating route sign fragments
    const signs = [];
    for (let i = 0; i < 5; i++) {
      const sg = M(gBox(0.13, 0.09, 0.02), glass, 0, 0.48, 0); sg.userData.a = i * 1.3; sg.userData.r = 0.62; body.add(sg); signs.push(sg);
    }
    const light = new T.PointLight(0xb45cff, 0.8, 5, 2); light.position.set(0, 0.6, 0.3); root.add(light);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const phase = data && data.phase ? data.phase : 0;
        body.position.y = 0.28 + Math.sin(t * 1.7 + 0.5) * 0.04;
        body.rotation.z = Math.sin(t * 0.9) * 0.045;
        eyeWhite.rotation.z = Math.sin(t * 0.7) * 0.05;
        iris.scale.set(1 + Math.sin(t * 2.4) * 0.03, 1 + Math.sin(t * 2.4) * 0.03, 0.35);
        eyeRing.rotation.z = t * 0.5;
        for (const sg of shards) {
          const i = sg.userData.i, side = sg.userData.side;
          sg.position.y = sg.userData.baseY + Math.sin(t * 2.1 + i * 1.2 + side) * 0.035;
          sg.rotation.x = Math.sin(t * 1.8 + i) * 0.12;
          sg.rotation.y = -Math.atan2(sg.userData.baseZ, sg.userData.baseX) + Math.sin(t * 1.1 + i) * 0.08;
          if (phase) sg.rotation.z = side * (0.08 + i * 0.055) + Math.sin(t * 4 + i) * 0.08;
        }
        halo.rotation.y += dt * (phase ? 1.1 : 0.55);
        for (const ring of halo.children) ring.rotation.z += dt * (phase ? 0.9 : 0.4) * (ring.userData.i % 2 ? -1 : 1);
        for (const tnd of tendrils) tnd.rotation.x = 0.25 + Math.sin(t * 2.2) * 0.15;
        for (let i = 0; i < signs.length; i++) {
          const s = signs[i]; const a = s.userData.a + t * (phase ? 1.2 : 0.55);
          s.position.set(Math.cos(a) * s.userData.r, 0.48 + Math.sin(t * 2.8 + i) * 0.14, Math.sin(a) * s.userData.r * 0.7);
          s.rotation.y = -a + PI / 2; s.rotation.x = Math.sin(t * 2 + i) * 0.5;
          s.visible = i < (phase ? 5 : 3);
        }
        light.intensity = (phase ? 1.4 : 0.8) + Math.sin(t * 3.2) * 0.2;
      }
    };
    return root;
  }

  function buildBossZheying() {
    const root = new T.Group();
    const dark = mat(0x0d0c12, { metalness: 0.6, roughness: 0.4 });
    const armor1 = mat(0x2f2a39, { metalness: 0.72, roughness: 0.3 });
    const armor2 = mat(0x6f4c28, { metalness: 0.65, roughness: 0.28, emissive: 0x2c1604, emissiveIntensity: 0.8 });
    const cloth = mat(0x241228, { metalness: 0.25, roughness: 0.62, side: T.DoubleSide });
    const red = glowMat(0xff3a4e, 2.6);
    const gold = glowMat(0xffbe5c, 2.2);
    const cyan = glowMat(0x57e7ff, 2.2);
    addContactShadow(root, 0.72, 0.4);
    const body = new T.Group(); root.add(body);
    // tall cloaked obelisk body
    const cloak = M(gCyl(0.16, 0.46, 0.82, 8), cloth, 0, 0.42, 0); cloak.scale.z = 0.72; body.add(cloak);
    const torso = M(gBox(0.34, 0.52, 0.26), armor1, 0, 0.6, 0); body.add(torso);
    const chestCore = new T.Group(); chestCore.position.set(0, 0.58, 0.14); body.add(chestCore);
    chestCore.add(M(gOcta(0.1, 0), red, 0, 0, 0));
    const chestRing = M(gTorus(0.15, 0.02, 6, 24), gold, 0, 0, 0); chestCore.add(chestRing);
    // three masks: central (front), two side masks — "潜伏 / 提权 / 破坏" faces
    const masks = [];
    const maskPos = [[0, 0.9, 0.13, 0], [-0.2, 0.78, 0.02, -0.85], [0.2, 0.78, 0.02, 0.85]];
    for (let i = 0; i < 3; i++) {
      const mg = new T.Group(); mg.position.set(maskPos[i][0], maskPos[i][1], maskPos[i][2]); mg.rotation.y = maskPos[i][3]; body.add(mg);
      const face = M(gSphere(0.135, 12, 9), i === 0 ? armor1 : mat(0xbfb6c8, { metalness: 0.35, roughness: 0.32 }), 0, 0, 0); face.scale.set(0.86, 1.25, 0.55); mg.add(face);
      const eyeMat = i === 0 ? gold : (i === 1 ? cyan : red);
      for (const sx of [-1, 1]) mg.add(M(gBox(0.05, 0.02, 0.03), eyeMat, sx * 0.045, 0.035, 0.075));
      mg.add(M(gCone(0.045, 0.22, 5), armor2, 0, 0.21, -0.02));
      mg.add(M(gBox(0.09, 0.022, 0.035), dark, 0, -0.07, 0.07));
      mg.userData.i = i; mg.userData.base = mg.position.clone(); masks.push(mg);
    }
    // crown halo
    const crown = M(gTorus(0.32, 0.02, 6, 32), red, 0, 1.12, 0); crown.rotation.x = PI / 2; body.add(crown);
    const crown2 = M(gTorus(0.4, 0.012, 5, 36, PI * 1.3), gold, 0, 1.08, 0); crown2.rotation.x = PI / 2 + 0.3; body.add(crown2);
    // shoulder armor plates
    const shoulders = [];
    for (const side of [-1, 1]) {
      const sg = new T.Group(); sg.position.set(side * 0.28, 0.78, 0); body.add(sg);
      const plate = M(gBox(0.17, 0.28, 0.24), armor2, side * 0.06, 0, 0); plate.rotation.z = side * 0.35; sg.add(plate);
      const spike = M(gCone(0.06, 0.34, 6), armor1, side * 0.14, 0.24, -0.02); spike.rotation.z = side * -0.45; sg.add(spike);
      sg.add(M(gSphere(0.035, 8, 6), side > 0 ? red : gold, side * 0.09, 0.11, 0.14));
      sg.userData.side = side; shoulders.push(sg);
    }
    // arms / cable tendrils
    const arms = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const ag = new T.Group(); ag.position.set(side * 0.25, 0.66 - k * 0.2, 0); body.add(ag);
        const a1 = M(gCyl(0.026, 0.04, 0.34, 5), k ? cloth : armor1, side * 0.12, -0.08, 0); a1.rotation.z = side * 0.85; ag.add(a1);
        const a2 = M(gCyl(0.012, 0.025, 0.36, 5), cloth, side * 0.26, -0.24, 0.04); a2.rotation.z = side * 0.2; ag.add(a2);
        ag.add(M(gSphere(0.035, 6, 5), k ? cyan : red, side * 0.3, -0.4, 0.07));
        ag.userData.side = side; ag.userData.k = k; arms.push(ag);
      }
    }
    // lower skirt tendrils
    const tendrils = [];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2;
      const tn = M(gCyl(0.018, 0.06, 0.5, 5), cloth, Math.cos(a) * 0.32, 0.2, Math.sin(a) * 0.24); tn.rotation.z = Math.cos(a) * 0.4; tn.rotation.x = -Math.sin(a) * 0.32; body.add(tn); tendrils.push(tn);
    }
    // phase armor halo / floating shields
    const haloShards = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * PI * 2;
      const sh = M(gBox(0.1, 0.22, 0.03), armor2, Math.cos(a) * 0.5, 0.62, Math.sin(a) * 0.44);
      sh.rotation.y = -a; sh.visible = false; body.add(sh); sh.userData.a = a; haloShards.push(sh);
    }
    const light = new T.PointLight(0xff4e5c, 0.8, 4.8, 2); light.position.set(0, 0.85, 0.3); root.add(light);
    // ghost/ambient inner aura
    const aura = M(gSphere(0.5, 16, 12), new T.MeshBasicMaterial({ color: 0x7e5cff, transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false }), 0, 0.55, 0); aura.scale.set(0.8, 1.15, 0.8); body.add(aura);
    cast(root, true, false);
    root.userData.rig = {
      animate: function (t, data, dt) {
        const phase = data && data.phase ? data.phase : 0;
        const hidden = !!data.hidden;
        body.position.y = Math.sin(t * 1.4) * 0.03;
        body.rotation.z = Math.sin(t * 0.7) * 0.02;
        chestCore.rotation.y += dt * 0.8; chestRing.rotation.z += dt * 0.5;
        for (const mg of masks) {
          const i = mg.userData.i, b = mg.userData.base;
          mg.position.y = b.y + Math.sin(t * 1.8 + i * 1.7) * 0.025;
          mg.rotation.y = b.x === 0 ? b.z * 0 + Math.sin(t * 1.1) * 0.25 : (i === 1 ? -0.85 : 0.85) + Math.sin(t * 1.4 + i) * 0.16;
          if (i === 0) mg.position.z = b.z + (phase >= 2 ? -0.02 : 0.02);
        }
        crown.rotation.z = t * 0.5; crown2.rotation.z = -t * 0.7;
        for (const sg of shoulders) {
          sg.rotation.z = sg.userData.side * (phase >= 1 ? 0.25 : 0.05) + Math.sin(t * 1.2 + sg.userData.side) * 0.03;
          sg.scale.setScalar(phase >= 1 ? 1.12 : 1);
        }
        for (const ag of arms) {
          const side = ag.userData.side, k = ag.userData.k;
          ag.rotation.x = Math.sin(t * (phase >= 2 ? 2.3 : 1.2) + k + side) * (phase >= 2 ? 0.35 : 0.12);
          ag.children[0].rotation.z = side * 0.85 + Math.sin(t * 1.5 + k) * 0.12;
        }
        for (let i = 0; i < tendrils.length; i++) tendrils[i].rotation.x = -Math.sin(i * 1.25) * 0.32 + Math.sin(t * 1.7 + i) * 0.08;
        for (let i = 0; i < haloShards.length; i++) {
          const sh = haloShards[i], a = sh.userData.a + t * 0.5;
          sh.visible = phase >= 1;
          sh.position.set(Math.cos(a) * 0.52, 0.65 + Math.sin(t * 2 + i) * 0.06, Math.sin(a) * 0.45);
          sh.rotation.y = -a + PI / 2; sh.rotation.z = Math.sin(t * 1.7 + i) * 0.2;
          sh.material = phase >= 2 ? (sh.material && sh.material.userData && sh.material.userData.dark ? dark : armor2) : armor2;
        }
        aura.material.opacity = hidden ? 0.2 : (phase >= 2 ? 0.14 : 0.08);
        aura.scale.set(0.8 + (phase >= 1 ? 0.15 : 0), 1.15 + (phase >= 2 ? 0.1 : 0), 0.8 + (phase >= 1 ? 0.15 : 0));
        light.color.setHex(phase >= 2 ? 0xff3048 : (phase === 1 ? 0xffa24a : 0x7d6bff));
        light.intensity = (phase >= 2 ? 1.4 : 0.8) + Math.sin(t * 3.4) * 0.15;
      }
    };
    return root;
  }

  function buildEnemyModel(kind, opts) {
    opts = opts || {};
    let m;
    switch (kind) {
      case 'worm': m = buildWorm(); break;
      case 'flood': m = buildFlood(); break;
      case 'trojan': m = buildTrojan(); break;
      case 'ransomware': m = buildRansomware(); break;
      case 'hotspot': m = buildHotspot(); break;
      case 'packer': m = buildPacker(); break;
      case 'boss_wankui': m = buildBossWankui(); break;
      case 'boss_shenlou': m = buildBossShenlou(); break;
      case 'boss_zheying': m = buildBossZheying(); break;
      default: m = buildWorm();
    }
    m.userData.kind = kind;
    return m;
  }

  /* ================================================================== */
  /* MAP PROPS HELPERS                                                   */
  /* ================================================================== */
  function buildServerRack(h, color, accent, bodyColor) {
    const g = new T.Group();
    const body = M(gBox(0.34, h, 0.3), mat(bodyColor || 0x102235, { metalness: 0.68, roughness: 0.32 }), 0, h / 2, 0); g.add(body);
    g.add(M(gBox(0.36, 0.04, 0.32), mat(0x46719c, { metalness: 0.62, roughness: 0.28, emissive: 0x0a2038, emissiveIntensity: 0.6 }), 0, h + 0.02, 0));
    g.add(M(gBox(0.37, 0.022, 0.33), glowMat(accent || 0x5fe7ff, 1.6), 0, h + 0.008, 0));
    for (const sx of [-0.171, 0.171]) g.add(M(gBox(0.012, h * 0.72, 0.03), glowMat(color || 0x3d8cff, 1.2), sx, h * 0.55, 0.14));
    g.add(M(gCyl(0.012, 0.016, 0.16, 5), mat(0x8faec8, { metalness: 0.6, roughness: 0.3 }), 0.1, h + 0.1, -0.08));
    g.add(M(gSphere(0.02, 6, 5), glowMat(accent || 0x5fe7ff, 2.6), 0.1, h + 0.19, -0.08));
    for (let i = 0; i < Math.floor(h / 0.11); i++) {
      const y = 0.08 + i * 0.105;
      g.add(M(gBox(0.27, 0.035, 0.02), mat(0x0b1828, { metalness: 0.3, roughness: 0.4 }), 0, y, 0.151));
      g.add(M(gSphere(0.013, 6, 5), glowMat(i % 3 === 0 ? (accent || 0x5fe7ff) : 0x6dffb0, 2.2), 0.09, y, 0.165));
      g.add(M(gBox(0.08, 0.012, 0.01), glowMat(color || 0x3d8cff, 1.2), -0.04, y, 0.162));
    }
    return g;
  }
  function buildPipe(len, radius, color) {
    const g = new T.Group();
    const m = mat(color || 0x5f7080, { metalness: 0.75, roughness: 0.32 });
    g.add(M(gCyl(radius, radius, len, 10), m, 0, 0, 0).rotateZ(PI / 2));
    for (const sx of [-len * 0.3, len * 0.3]) {
      const ring = M(gTorus(radius * 1.05, radius * 0.22, 6, 16), mat(0x9fb4c6, { metalness: 0.7, roughness: 0.3 }), sx, 0, 0); ring.rotation.y = PI / 2; g.add(ring);
    }
    return g;
  }
  function buildHexTile(radius, color, emissive) {
    const m = mat(color || 0x172b44, { metalness: 0.6, roughness: 0.4, emissive: emissive || 0x000000, emissiveIntensity: 0.3 });
    return M(gCyl(radius, radius, 0.1, 6), m, 0, 0, 0);
  }

  CG.Models = {
    buildTowerModel, buildEnemyModel, createHealthBar, makeLabelSprite, makeShieldDome, shieldTexture,
    buildServerRack, buildPipe, buildHexTile, commonTowerBase,
    mat: mat, basicMat: basicMat, glowMat: glowMat, M: M, add: add, cast: cast, roundRect: roundRect,
    geoms: { gBox, gCyl, gSphere, gTorus, gCone, gOcta, gIco, gDodeca, gPlane, gRing, gRounded },
    FRIENDLY: FRIENDLY, ENEMY: ENEMY,
    disposeRoot: function (root) {
      if (!root) return;
      const mats = new Set();
      root.traverse((o) => {
        if (o.isMesh || o.isSprite) {
          if (o.material) { if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m)); else mats.add(o.material); }
          if (o.isSprite && o.material.map && !o.userData.keepTexture) { /* labels own textures; dispose */ }
        }
      });
      mats.forEach((m) => { if (m.map && m.map.isCanvasTexture && !m.userData.sharedMap) m.map.dispose(); m.dispose(); });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
