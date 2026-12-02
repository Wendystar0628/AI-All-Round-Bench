/* Breaker Delta — procedural hard-surface mech and shared Three.js helpers. */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const UP = new THREE.Vector3(0, 1, 0);
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion();

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function canvasTexture(w, h, draw, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    if (repeat) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
    }
    return tex;
  }

  function makeArmorTexture() {
    const random = rng(7017);
    return canvasTexture(512, 512, function (ctx, w, h) {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const broad = Math.sin(x * .021) * 5 + Math.cos(y * .034 + x * .009) * 6;
          const grain = (random() - .5) * 24;
          const v = Math.max(125, Math.min(242, 202 + broad + grain));
          img.data[i] = v - 5;
          img.data[i + 1] = v;
          img.data[i + 2] = Math.min(255, v + 4);
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      for (let i = 0; i < 170; i++) {
        const x = random() * w, y = random() * h;
        const len = 8 + random() * 95;
        const g = ctx.createLinearGradient(x, y, x + (random() - .5) * 8, y + len);
        g.addColorStop(0, 'rgba(20,29,34,0)');
        g.addColorStop(.45, 'rgba(24,33,37,' + (.05 + random() * .13) + ')');
        g.addColorStop(1, 'rgba(12,20,25,0)');
        ctx.strokeStyle = g; ctx.lineWidth = .5 + random() * 2.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (random() - .5) * 4, y + len); ctx.stroke();
      }
      for (let i = 0; i < 240; i++) {
        const x = random() * w, y = random() * h;
        ctx.strokeStyle = random() > .55 ? 'rgba(225,236,238,.24)' : 'rgba(12,20,25,.32)';
        ctx.lineWidth = .35 + random() * .7;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3 + random() * 28, y + (random() - .5) * 4); ctx.stroke();
      }
      for (let i = 0; i < 45; i++) {
        const x = random() * w, y = random() * h, r = 2 + random() * 13;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(91,58,37,.15)'); g.addColorStop(1, 'rgba(91,58,37,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }, [1.7, 1.7]);
  }

  function makeRoughnessTexture() {
    const random = rng(119);
    return canvasTexture(256, 256, function (ctx, w, h) {
      const img = ctx.createImageData(w, h);
      for (let i = 0; i < w * h; i++) {
        const v = 110 + random() * 95;
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = 'rgba(235,235,235,.15)';
        ctx.fillRect(random() * w, random() * h, 1 + random() * 2, 5 + random() * 40);
      }
    }, [2.5, 2.5]);
  }

  function makeEnvMap(renderer) {
    const tex = canvasTexture(1024, 512, function (ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#101c2a'); g.addColorStop(.43, '#294252');
      g.addColorStop(.55, '#162733'); g.addColorStop(1, '#03080d');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      function glow(x, y, rx, ry, color) {
        ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
      }
      glow(210, 210, 110, 55, 'rgba(220,241,250,.95)');
      glow(760, 235, 80, 38, 'rgba(255,214,160,.8)');
      glow(500, 170, 160, 28, 'rgba(150,199,222,.55)');
      for (let i = 0; i < 26; i++) {
        const x = (i * 173 + 40) % w, y = 265 + (i % 5) * 17;
        glow(x, y, 10 + (i % 4) * 6, 4 + (i % 3) * 3, i % 3 ? 'rgba(255,188,105,.7)' : 'rgba(205,237,250,.8)');
      }
    });
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    return env;
  }

  function makeMaterials() {
    const armorMap = makeArmorTexture();
    const roughMap = makeRoughnessTexture();
    function paint(color, roughness, metalness, extra) {
      return new THREE.MeshPhysicalMaterial(Object.assign({
        color: color, map: armorMap, roughnessMap: roughMap,
        roughness: roughness, metalness: metalness,
        clearcoat: .78, clearcoatRoughness: .13,
        envMapIntensity: 1.25
      }, extra || {}));
    }
    return {
      navy: paint(0x1b3449, .3, .72),
      navyLight: paint(0x294b62, .29, .7),
      navyDark: paint(0x102535, .34, .68),
      blue: paint(0x355d75, .27, .74),
      steel: paint(0x526672, .3, .88, { clearcoat: .35 }),
      darkSteel: paint(0x202c34, .36, .86, { clearcoat: .4 }),
      silver: paint(0x9aaab0, .2, .96, { clearcoat: .3, envMapIntensity: 1.55 }),
      brass: paint(0x866638, .31, .86, { clearcoat: .4 }),
      black: paint(0x080e13, .5, .35, { clearcoat: .2 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x070b0e, roughness: .83, metalness: .05 }),
      red: paint(0x8f2c29, .33, .55),
      white: paint(0xbac9cb, .36, .42, { clearcoat: .45 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xe3a94c, emissive: 0x6f3b0c, emissiveIntensity: .55, roughness: .3, metalness: .45 }),
      visor: new THREE.MeshPhysicalMaterial({ color: 0xffc85b, emissive: 0xff9d25, emissiveIntensity: 2.3, roughness: .16, metalness: .25, clearcoat: 1 }),
      furnace: new THREE.MeshBasicMaterial({ color: 0xffb243, toneMapped: false }),
      furnaceHot: new THREE.MeshBasicMaterial({ color: 0xfff1bc, toneMapped: false }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xdff8ff, toneMapped: false }),
      lampWarm: new THREE.MeshBasicMaterial({ color: 0xffd495, toneMapped: false }),
      green: new THREE.MeshBasicMaterial({ color: 0x63ffc1, toneMapped: false }),
      redLamp: new THREE.MeshBasicMaterial({ color: 0xff4938, toneMapped: false }),
      orangeLamp: new THREE.MeshBasicMaterial({ color: 0xff8738, toneMapped: false })
    };
  }

  function chamferBox(w, h, d, b) {
    b = Math.min(b === undefined ? .12 : b, w * .15, h * .15, d * .24);
    const hw = w * .5 - b, hh = h * .5 - b, c = Math.min(hw, hh) * .24;
    const s = new THREE.Shape();
    s.moveTo(-hw + c, -hh); s.lineTo(hw - c, -hh); s.lineTo(hw, -hh + c);
    s.lineTo(hw, hh - c); s.lineTo(hw - c, hh); s.lineTo(-hw + c, hh);
    s.lineTo(-hw, hh - c); s.lineTo(-hw, -hh + c); s.closePath();
    const depth = Math.max(.01, d - b * 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: b, bevelThickness: b, curveSegments: 1 });
    g.translate(0, 0, -depth * .5);
    return g;
  }

  function shellPlate(w, h, d, bulge, topScale, bottomScale) {
    topScale = topScale === undefined ? 1 : topScale;
    bottomScale = bottomScale === undefined ? 1 : bottomScale;
    const sx = 14, sy = 6, pos = [], uv = [], idx = [];
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      for (let y = 0; y <= sy; y++) {
        const v = y / sy, yy = (v - .5) * h;
        const sc = bottomScale + (topScale - bottomScale) * v;
        for (let x = 0; x <= sx; x++) {
          const u = x / sx, xx = (u - .5) * w * sc;
          const curve = Math.max(0, 1 - Math.pow(xx / (w * .53), 2));
          const zz = sign * (d * .5 + bulge * curve * (.82 + .18 * Math.sin(v * Math.PI)));
          pos.push(xx, yy, zz); uv.push(u, v);
        }
      }
    }
    const row = sx + 1, layer = row * (sy + 1);
    for (let side = 0; side < 2; side++) {
      for (let y = 0; y < sy; y++) {
        for (let x = 0; x < sx; x++) {
          const a = side * layer + y * row + x, b = a + 1, c = a + row, e = c + 1;
          if (side === 0) idx.push(a, b, c, b, e, c);
          else idx.push(a, c, b, b, c, e);
        }
      }
    }
    for (let y = 0; y < sy; y++) {
      for (let x = 0; x < sx; x++) {
        const a = y * row + x, b = a + 1, c = a + row, e = c + 1;
        idx.push(a, c, b, b, c, e);
        const aa = a + layer, bb = b + layer, cc = c + layer, ee = e + layer;
        idx.push(aa, bb, cc, bb, ee, cc);
      }
    }
    for (let x = 0; x < sx; x++) {
      let a = x, b = a + 1, c = a + layer, e = b + layer;
      idx.push(a, b, c, b, e, c);
      a = sy * row + x; b = a + 1; c = a + layer; e = b + layer;
      idx.push(a, c, b, b, c, e);
    }
    for (let y = 0; y < sy; y++) {
      let a = y * row, b = a + row, c = a + layer, e = b + layer;
      idx.push(a, c, b, b, c, e);
      a = y * row + sx; b = a + row; c = a + layer; e = b + layer;
      idx.push(a, b, c, b, e, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  function extrude(points, depth, bevel) {
    const s = new THREE.Shape();
    points.forEach(function (p, i) { if (i === 0) s.moveTo(p[0], p[1]); else s.lineTo(p[0], p[1]); });
    s.closePath();
    bevel = bevel === undefined ? .1 : bevel;
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.02, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSegments: 1, steps: 1, bevelSize: bevel, bevelThickness: bevel, curveSegments: 2 });
    g.translate(0, 0, -(depth - bevel * 2) * .5);
    return g;
  }

  function mesh(parent, geo, mat, x, y, z, rx, ry, rz, shadow) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = shadow !== false;
    m.receiveShadow = shadow !== false;
    parent.add(m);
    return m;
  }

  function plate(parent, w, h, d, mat, x, y, z, rx, ry, rz, bevel) {
    return mesh(parent, chamferBox(w, h, d, bevel), mat, x, y, z, rx, ry, rz);
  }

  function cylinderBetween(parent, a, b, r, mat, seg, r2) {
    const av = new THREE.Vector3(a[0], a[1], a[2]);
    const bv = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = bv.clone().sub(av);
    const g = new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, dir.length(), seg || 12, 1, false);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(av).add(bv).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function tube(parent, points, radius, mat, segments) {
    const curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    return mesh(parent, new THREE.TubeGeometry(curve, segments || 18, radius, 6, false), mat);
  }

  function ring(parent, radius, thickness, mat, x, y, z, rx, ry, rz, arc) {
    return mesh(parent, new THREE.TorusGeometry(radius, thickness, 7, 40, arc === undefined ? TAU : arc), mat, x, y, z, rx, ry, rz);
  }

  function disc(parent, radius, depth, mat, x, y, z, rx, ry, rz, seg) {
    return mesh(parent, new THREE.CylinderGeometry(radius, radius, depth, seg || 24), mat, x, y, z, rx, ry, rz);
  }

  function bolt(parent, x, y, z, r, mat, axis) {
    const m = mesh(parent, new THREE.CylinderGeometry(r, r, r * .55, 6), mat, x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI * .5;
    if (axis === 'z') m.rotation.x = Math.PI * .5;
    return m;
  }

  function rivets(parent, positions, mat, r) {
    const geo = new THREE.SphereGeometry(r || .11, 6, 4);
    positions.forEach(function (p) { mesh(parent, geo, mat, p[0], p[1], p[2]); });
  }

  function decalTexture(w, h, draw) {
    return canvasTexture(w, h, function (ctx, cw, ch) {
      ctx.clearRect(0, 0, cw, ch);
      draw(ctx, cw, ch);
    });
  }

  function decal(parent, tex, w, h, x, y, z, rx, ry, rz, opacity) {
    const mat = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, opacity: opacity === undefined ? .88 : opacity,
      roughness: .5, metalness: .25, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide
    });
    const m = mesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, rx, ry, rz, false);
    m.userData.noMerge = true;
    return m;
  }

  function textTexture(text, color, size, align) {
    return decalTexture(512, 160, function (ctx, w, h) {
      ctx.fillStyle = color || '#d8e2df';
      ctx.font = '700 ' + (size || 88) + 'px Bahnschrift, Arial, sans-serif';
      ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, align === 'left' ? 14 : w * .5, h * .52);
      ctx.globalCompositeOperation = 'destination-out';
      const random = rng(text.length * 911);
      for (let i = 0; i < 160; i++) ctx.fillRect(random() * w, random() * h, 1 + random() * 5, .5 + random() * 2);
    });
  }

  function optimizeStatic(root) {
    root.updateMatrixWorld(true);
    const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map();
    const remove = [];
    root.traverse(function (o) {
      if (!o.isMesh || o.userData.noMerge || Array.isArray(o.material) || o.material.transparent) return;
      let g = o.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, o.matrixWorld));
      Object.keys(g.attributes).forEach(function (k) { if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); });
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const key = o.material.uuid;
      if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], cast: false, receive: false });
      const b = buckets.get(key); b.geos.push(g); b.cast = b.cast || o.castShadow; b.receive = b.receive || o.receiveShadow;
      remove.push(o);
    });
    remove.forEach(function (o) { o.parent.remove(o); });
    const out = new THREE.Group();
    buckets.forEach(function (b) {
      const merged = THREE.BufferGeometryUtils.mergeBufferGeometries(b.geos, false);
      if (!merged) return;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, b.mat);
      m.castShadow = b.cast; m.receiveShadow = b.receive;
      out.add(m);
      b.geos.forEach(function (g) { g.dispose(); });
    });
    return out;
  }

  function addEdges(parent, geo, color, opacity, threshold) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, threshold || 28), new THREE.LineBasicMaterial({ color: color || 0x9db2ba, transparent: true, opacity: opacity || .2 }));
    parent.add(e); return e;
  }

  window.BD = {
    TAU: TAU, UP: UP, rng: rng, canvasTexture: canvasTexture,
    makeEnvMap: makeEnvMap, makeMaterials: makeMaterials,
    chamferBox: chamferBox, shellPlate: shellPlate, extrude: extrude,
    mesh: mesh, plate: plate, cylinderBetween: cylinderBetween, tube: tube,
    ring: ring, disc: disc, bolt: bolt, rivets: rivets,
    decalTexture: decalTexture, decal: decal, textTexture: textTexture,
    optimizeStatic: optimizeStatic, addEdges: addEdges
  };
})();
