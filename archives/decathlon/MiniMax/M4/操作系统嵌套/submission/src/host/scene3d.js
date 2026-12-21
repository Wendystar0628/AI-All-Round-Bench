/* 三维显示设备：宿主按程序提交的场景资源与逐次状态绘制画面。
 * - 设备里没有任何具体的直升机或场景：几何、材质、灯光、镜头全部来自提交的数据；
 * - 相同的提交得到相同的画面，设备不推进场景状态；
 * - 所有三维视图共用一个 WebGL 上下文，避免超过上下文上限；上下文丢失后从系统状态恢复。
 */
(function (root) {
  'use strict';
  const D = root.NSDisplay;
  const VM = root.NSVM;
  const THREE = root.THREE;

  function gv(o, k, d) {
    if (o === null || o === undefined) return d;
    if (o instanceof Map) { const v = o.get(k); return v === undefined || v === null ? d : v; }
    const v = o[k];
    return v === undefined || v === null ? d : v;
  }
  function gn(o, k, d) { const v = gv(o, k, d); return typeof v === 'number' ? v : (parseFloat(v) || 0); }
  function garr(o, k, d) { const v = gv(o, k, null); return Array.isArray(v) ? v : (v === null ? (d || []) : [v]); }
  function toJS(v) {
    if (v instanceof Map) { const o = {}; v.forEach((x, k) => { o[k] = toJS(x); }); return o; }
    if (Array.isArray(v)) return v.map(toJS);
    return v;
  }

  // 确定性噪声
  function hash2(x, y, seed) {
    let h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function vnoise(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, y, seed) {
    return vnoise(x, y, seed) * 0.5 + vnoise(x * 2.1, y * 2.1, seed + 1) * 0.25 + vnoise(x * 4.3, y * 4.3, seed + 2) * 0.125 + vnoise(x * 8.9, y * 8.9, seed + 3) * 0.0625;
  }

  // 地形高度：与场景资源中的参数一致，飞行接触发生在看得见的几何上
  function terrainHeight(t, x, z) {
    const size = gn(t, 'size', 400);
    const amp = gn(t, 'height', 14);
    const seed = gn(t, 'seed', 7);
    const freq = gn(t, 'freq', 0.012);
    let h = (fbm(x * freq + 40, z * freq + 40, seed) - 0.45) * amp * 2;
    // 停机坪是平的
    const pads = garr(t, 'pads', []);
    for (const p of pads) {
      const px = gn(p, 'x', 0), pz = gn(p, 'z', 0), pr = gn(p, 'r', 8);
      const d = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
      const py = gn(p, 'y', 0);
      if (d < pr * 1.6) {
        const k = Math.max(0, Math.min(1, (d - pr) / (pr * 0.6)));
        const s = k * k * (3 - 2 * k);
        h = py * (1 - s) + h * s;
      }
    }
    return h;
  }

  // ------------------------------------------------------------ 材质与几何
  function matOf(m, defaults) {
    const d = defaults || {};
    const color = gv(m, 'color', d.color || '#888888');
    const rough = gn(m, 'roughness', d.roughness === undefined ? 0.7 : d.roughness);
    const metal = gn(m, 'metalness', d.metalness === undefined ? 0.1 : d.metalness);
    const emissive = gv(m, 'emissive', d.emissive || '#000000');
    const ei = gn(m, 'emissiveIntensity', d.emissiveIntensity === undefined ? 1 : d.emissiveIntensity);
    const opacity = gn(m, 'opacity', 1);
    const mm = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color), roughness: rough, metalness: metal,
      emissive: new THREE.Color(emissive), emissiveIntensity: ei,
      transparent: opacity < 1, opacity: opacity
    });
    mm.userData.baseColor = color;
    return mm;
  }

  function textTexture(text, opts) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = opts.bg || 'rgba(0,0,0,0)';
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = opts.color || '#ffd23f';
    ctx.font = 'bold ' + (opts.size || 104) + 'px "Arial Black", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 68);
    if (opts.outline) { ctx.lineWidth = 6; ctx.strokeStyle = opts.outline; ctx.strokeText(text, 128, 68); }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  function buildPrimitive(def, material) {
    const shape = gv(def, 'shape', 'box');
    const s = garr(def, 'size', [1, 1, 1]).map(Number);
    let g;
    switch (shape) {
      case 'sphere': g = new THREE.SphereGeometry(gn(def, 'r', 0.5), 20, 14); break;
      case 'cylinder': g = new THREE.CylinderGeometry(gn(def, 'r', 0.5), gn(def, 'r2', gn(def, 'r', 0.5)), gn(def, 'h', 1), 20); break;
      case 'cone': g = new THREE.ConeGeometry(gn(def, 'r', 0.5), gn(def, 'h', 1), 18); break;
      case 'capsule': g = new THREE.CapsuleGeometry(gn(def, 'r', 0.5), gn(def, 'len', 1), 8, 18); break;
      case 'plane': g = new THREE.PlaneGeometry(s[0] || 1, s[1] || 1); break;
      case 'curved': {
        // 贴合机身曲面的弧形贴片（用于机身编号）：绕 Z 轴的圆柱面一段
        const r = gn(def, 'r', 1), a0 = gn(def, 'a0', -0.5), a1 = gn(def, 'a1', 0.5), hgt = gn(def, 'h', 0.8);
        const seg = 18;
        const pos = [], uv = [], idx = [];
        const fu = gv(def, 'flipU', false) ? 1 : 0, fv = gv(def, 'flipV', false) ? 1 : 0;
        for (let i = 0; i <= seg; i++) {
          const t = i / seg, a = a0 + (a1 - a0) * t;
          const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
          pos.push(cx, cy, -hgt / 2, cx, cy, hgt / 2);
          const u0 = fu ? 1 : 0, u1 = fu ? 0 : 1;
          uv.push(u0, fv ? 1 - t : t, u1, fv ? 1 - t : t);
        }
        for (let i = 0; i < seg; i++) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        break;
      }
      case 'disc': g = new THREE.CircleGeometry(gn(def, 'r', 1), 28); break;
      default: g = new THREE.BoxGeometry(s[0] || 1, s[1] || 1, s[2] || 1);
    }
    const mesh = new THREE.Mesh(g, material);
    const pos = garr(def, 'pos', [0, 0, 0]).map(Number);
    const rot = garr(def, 'rot', [0, 0, 0]).map(Number);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    const sc = gn(def, 'scale', 1);
    if (typeof sc === 'number') mesh.scale.setScalar(sc); else mesh.scale.set(sc[0], sc[1], sc[2]);
    mesh.castShadow = gn(def, 'shadow', 1) > 0;
    mesh.receiveShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------ 场景构建
  const sceneCache = new Map();

  function buildScene(data) {
    const scene = new THREE.Scene();
    const env = gv(data, 'environment', null) || new Map();
    const sky = gv(env, 'sky', null) || new Map();
    const top = gv(sky, 'top', '#243a6b'), bottom = gv(sky, 'bottom', '#f2b36b');
    scene.background = new THREE.Color(gv(sky, 'horizon', bottom));
    scene.userData.sky = { top: top, bottom: bottom, horizon: gv(sky, 'horizon', bottom) };
    const fog = gv(env, 'fog', null);
    if (fog) scene.fog = new THREE.Fog(new THREE.Color(gv(fog, 'color', '#8899aa')), gn(fog, 'near', 60), gn(fog, 'far', 400));

    // 灯光
    const hemi = new THREE.HemisphereLight(new THREE.Color(gv(env, 'ambient', '#8fa6d8')), new THREE.Color(gv(env, 'ground', '#3a3020')), gn(env, 'ambientIntensity', 0.75));
    scene.add(hemi);
    const sun = gv(env, 'sun', null) || new Map();
    const sdir = garr(sun, 'dir', [0.5, 0.6, 0.4]).map(Number);
    const dl = new THREE.DirectionalLight(new THREE.Color(gv(sun, 'color', '#fff2d8')), gn(sun, 'intensity', 2.2));
    dl.position.set(sdir[0] * 120, sdir[1] * 120, sdir[2] * 120);
    dl.castShadow = true;
    dl.shadow.mapSize.width = 2048; dl.shadow.mapSize.height = 2048;
    const sc = gn(sun, 'shadowSize', 90);
    dl.shadow.camera.left = -sc; dl.shadow.camera.right = sc; dl.shadow.camera.top = sc; dl.shadow.camera.bottom = -sc;
    dl.shadow.camera.near = 10; dl.shadow.camera.far = 400;
    dl.shadow.bias = -0.0006;
    scene.add(dl);
    scene.userData.sun = dl;

    // 地形
    const terrain = gv(data, 'terrain', null);
    const parts = {};
    if (terrain) {
      const size = gn(terrain, 'size', 400), res = Math.min(120, Math.max(16, gn(terrain, 'res', 72)));
      const geo = new THREE.PlaneGeometry(size, size, res, res);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = [];
      const c1 = new THREE.Color(gv(terrain, 'color', '#4a5f3a')), c2 = new THREE.Color(gv(terrain, 'color2', '#6b7a48'));
      const cr = new THREE.Color(gv(terrain, 'rock', '#6e6a66'));
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const y = terrainHeight(terrain, x, z);
        pos.setY(i, y);
        const t = Math.max(0, Math.min(1, (y + 6) / 22));
        const cc = c1.clone().lerp(c2, t);
        if (y > gn(terrain, 'rockLine', 9)) cc.lerp(cr, 0.6);
        colors.push(cc.r, cc.g, cc.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
      const mesh = new THREE.Mesh(geo, tm);
      mesh.receiveShadow = true;
      mesh.userData.partId = 'terrain';
      mesh.userData.ground = true;
      scene.add(mesh);
      parts.terrain = mesh;
      // 停机坪
      const pads = garr(terrain, 'pads', []);
      pads.forEach((p, i) => {
        const g = new THREE.Group();
        const r = gn(p, 'r', 8);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 40), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(p, 'color', '#3b3f4a')), roughness: 0.8 }));
        disc.position.y = -0.12;
        disc.receiveShadow = true;
        g.add(disc);
        const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r * 0.8, 48), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(p, 'mark', '#ffd23f')), roughness: 0.6 }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.05;
        g.add(ring);
        const h = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.9, r * 0.16), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(p, 'mark', '#ffd23f')), roughness: 0.6 }));
        h.rotation.x = -Math.PI / 2;
        h.position.y = 0.05;
        g.add(h);
        const v = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.16, r * 0.9), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(p, 'mark', '#ffd23f')), roughness: 0.6 }));
        v.rotation.x = -Math.PI / 2;
        v.position.y = 0.05;
        g.add(v);
        g.position.set(gn(p, 'x', 0), gn(p, 'y', 0) + 0.02, gn(p, 'z', 0));
        g.userData.partId = 'pad' + i;
        scene.add(g);
      });
    }

    // 环境物体：树、建筑、岩石
    const objs = garr(data, 'objects', []);
    let oi = 0;
    for (const o of objs) {
      const type = gv(o, 'type', 'tree');
      const g = new THREE.Group();
      const pos = garr(o, 'pos', [0, 0, 0]).map(Number);
      const s = gn(o, 'scale', 1);
      if (type === 'tree') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }));
        trunk.position.y = 1.1;
        const leafMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(o, 'color', '#2f6b3a')), roughness: 0.85 });
        for (let k = 0; k < 3; k++) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5 - k * 0.35, 2.2, 10), leafMat);
          cone.position.y = 2.6 + k * 1.3;
          cone.castShadow = true;
          g.add(cone);
        }
        g.add(trunk);
        trunk.castShadow = true;
      } else if (type === 'building') {
        const size = garr(o, 'size', [6, 8, 6]).map(Number);
        const b = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(o, 'color', '#8a8f9a')), roughness: 0.75, metalness: 0.05 }));
        b.position.y = size[1] / 2;
        b.castShadow = true; b.receiveShadow = true;
        g.add(b);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(size[0] * 1.06, 0.5, size[2] * 1.06), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(o, 'roof', '#3a3f4b')), roughness: 0.6 }));
        roof.position.y = size[1] + 0.25;
        roof.castShadow = true;
        g.add(roof);
        // 窗
        const winMat = new THREE.MeshStandardMaterial({ color: 0x20242c, emissive: new THREE.Color(gv(o, 'window', '#ffd88a')), emissiveIntensity: 0.6, roughness: 0.3 });
        for (let wy = 1.6; wy < size[1] - 0.5; wy += 2.2) {
          for (let wx = -size[0] / 2 + 1.2; wx < size[0] / 2 - 0.6; wx += 1.9) {
            const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), winMat);
            w.position.set(wx, wy, size[2] / 2 + 0.02);
            g.add(w);
          }
        }
      } else if (type === 'rock') {
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(gn(o, 'r', 1.2), 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(gv(o, 'color', '#77726c')), roughness: 0.95 }));
        r.position.y = 0.5;
        r.castShadow = true; r.receiveShadow = true;
        g.add(r);
      } else if (type === 'pole') {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, gn(o, 'h', 6), 8), new THREE.MeshStandardMaterial({ color: 0x40444c, roughness: 0.6 }));
        p.position.y = gn(o, 'h', 6) / 2;
        p.castShadow = true;
        g.add(p);
      }
      const gy = terrain ? terrainHeight(terrain, pos[0], pos[2]) : 0;
      g.position.set(pos[0], pos[1] + gy, pos[2]);
      g.scale.setScalar(s);
      g.userData.partId = 'obj' + oi;
      scene.add(g);
      oi++;
    }

    // 模型（直升机等）：由部件组成，每个部件可单独运动与损坏
    const models = gv(data, 'models', null);
    const modelGroups = {};
    if (models) {
      models.forEach((mdef, mid) => {
        const root3 = new THREE.Group();
        root3.userData.partId = mid;
        const mparts = gv(mdef, 'parts', []);
        for (const pd of mparts) {
          const pid = gv(pd, 'id', 'part');
          const g = new THREE.Group();
          g.userData.partId = pid;
          g.userData.model = mid;
          const m = matOf(gv(pd, 'material', null), { color: '#888888' });
          const shape = gv(pd, 'shape', 'box');
          const mesh = buildPrimitive(pd, m);
          if (gv(pd, 'text', null)) {
            const tex = textTexture(gv(pd, 'text'), { color: gv(pd, 'textColor', '#ffd23f'), outline: gv(pd, 'textOutline', null), bg: gv(pd, 'textBg', null) });
            const tm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
            const tmesh = buildPrimitive(pd, tm);
            tmesh.userData.partId = pid;
            g.add(tmesh);
          } else {
            mesh.userData.partId = pid;
            g.add(mesh);
          }
          const children = garr(pd, 'children', []);
          for (const cd of children) {
            const cm = matOf(gv(cd, 'material', null), {});
            const cmesh = buildPrimitive(cd, cm);
            cmesh.userData.partId = pid;
            g.add(cmesh);
          }
          const ppos = garr(pd, 'pivot', null);
          if (ppos) g.position.set(ppos[0], ppos[1], ppos[2]);
          g.userData.pivot = ppos ? ppos.slice() : [0, 0, 0];
          g.userData.basePos = g.position.clone();
          root3.add(g);
          parts[pid] = g;
        }
        const scale = gn(mdef, 'scale', 1);
        root3.scale.setScalar(scale);
        scene.add(root3);
        modelGroups[mid] = root3;
        parts[mid] = root3;
      });
    }

    // 碎片池：与模型部件对应，数量来自资源
    const debrisDefs = garr(data, 'debris', []);
    const debris = [];
    debrisDefs.forEach((dd, i) => {
      const m = matOf(gv(dd, 'material', null), { color: '#6a2fd6' });
      const mesh = buildPrimitive(dd, m);
      mesh.userData.partId = 'debris' + i;
      mesh.visible = false;
      scene.add(mesh);
      debris.push(mesh);
    });

    // 粒子系统（烟尘、烟火）：位置完全由提交的状态决定
    const MAXP = 900;
    const pgeo = new THREE.BufferGeometry();
    const ppos = new Float32Array(MAXP * 3);
    const pcol = new Float32Array(MAXP * 3);
    const psize = new Float32Array(MAXP);
    pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
    pgeo.setAttribute('color', new THREE.BufferAttribute(pcol, 3));
    pgeo.setAttribute('size', new THREE.BufferAttribute(psize, 1));
    const pmat = new THREE.PointsMaterial({ size: 1.6, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
    const points = new THREE.Points(pgeo, pmat);
    points.frustumCulled = false;
    scene.add(points);

    // 旋翼模糊盘
    const blur = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    blur.rotation.x = -Math.PI / 2;
    blur.visible = false;
    scene.add(blur);

    scene.userData.parts = parts;
    scene.userData.models = modelGroups;
    scene.userData.debris = debris;
    scene.userData.points = points;
    scene.userData.pgeo = pgeo;
    scene.userData.blur = blur;
    scene.userData.terrain = terrain;
    scene.userData.data = data;
    return scene;
  }

  function sceneKey(data) {
    try { return JSON.stringify(toJS(data)).length + ':' + JSON.stringify(toJS(data)).slice(0, 200); } catch (e) { return 'x'; }
  }

  function getScene(data) {
    const key = sceneKey(data);
    let s = sceneCache.get(key);
    if (!s) {
      s = buildScene(data);
      s.userData.key = key;
      sceneCache.set(key, s);
      if (sceneCache.size > 6) { const k0 = sceneCache.keys().next().value; sceneCache.delete(k0); }
    }
    return s;
  }

  // ------------------------------------------------------------ 应用状态
  function applyState(scene, state) {
    const parts = scene.userData.parts;
    const models = scene.userData.models;
    // 模型整体位姿
    const heli = gv(state, 'heli', null);
    for (const mid of Object.keys(models)) {
      const g = models[mid];
      const ms = (heli && gv(heli, mid, null)) || null;
      if (ms) {
        const p = garr(ms, 'pos', [0, 0, 0]).map(Number);
        const r = garr(ms, 'rot', [0, 0, 0]).map(Number);
        g.position.set(p[0], p[1], p[2]);
        g.rotation.set(r[0], r[1], r[2]);
        g.visible = gv(ms, 'visible', true) !== false;
      }
    }
    // 部件位姿与损坏
    const pstate = gv(state, 'parts', null);
    if (pstate) {
      pstate.forEach((ps, pid) => {
        const g = parts[pid];
        if (!g) return;
        const base = g.userData.basePos;
        if (gv(ps, 'pos', null)) { const p = garr(ps, 'pos', [0, 0, 0]).map(Number); g.position.set(base.x + p[0], base.y + p[1], base.z + p[2]); }
        if (gv(ps, 'rot', null)) { const r = garr(ps, 'rot', [0, 0, 0]).map(Number); g.rotation.set(r[0], r[1], r[2]); }
        if (gv(ps, 'visible', null) !== null) g.visible = gv(ps, 'visible', true) !== false;
        const dmg = gn(ps, 'damage', 0);
        g.traverse((o) => {
          if (o.isMesh && o.material && o.material.userData && o.material.userData.baseColor) {
            if (dmg > 0.01) {
              const c = new THREE.Color(o.material.userData.baseColor);
              c.multiplyScalar(Math.max(0.25, 1 - dmg * 0.7));
              o.material.color.copy(c);
            } else o.material.color.set(o.material.userData.baseColor);
          }
        });
      });
    }
    // 碎片
    const debris = scene.userData.debris;
    const ds = garr(state, 'debris', []);
    for (let i = 0; i < debris.length; i++) {
      const m = debris[i];
      const d = ds[i];
      if (!d || gv(d, 'visible', false) === false) { m.visible = false; continue; }
      const p = garr(d, 'pos', [0, 0, 0]).map(Number);
      const r = garr(d, 'rot', [0, 0, 0]).map(Number);
      m.visible = true;
      m.position.set(p[0], p[1], p[2]);
      m.rotation.set(r[0], r[1], r[2]);
      const sc = gn(d, 'scale', 1);
      m.scale.setScalar(sc);
    }
    // 旋翼模糊
    const blur = scene.userData.blur;
    const rotor = gv(state, 'rotor', null);
    if (rotor && gn(rotor, 'blur', 0) > 0.02 && heli) {
      const hp = heli.get ? heli.get('heli24') : null;
      const p = hp ? garr(hp, 'pos', [0, 0, 0]).map(Number) : [0, 0, 0];
      blur.visible = true;
      blur.position.set(p[0], p[1] + gn(rotor, 'height', 2.4), p[2]);
      blur.scale.setScalar(gn(rotor, 'radius', 5.2));
      blur.material.opacity = Math.min(0.32, gn(rotor, 'blur', 0) * 0.34);
    } else blur.visible = false;

    // 粒子：由发射器参数确定性展开
    const pgeo = scene.userData.pgeo;
    const pos = pgeo.attributes.position.array;
    const col = pgeo.attributes.color.array;
    const siz = pgeo.attributes.size.array;
    let n = 0;
    const emitters = garr(state, 'emitters', []);
    for (const em of emitters) {
      const type = gv(em, 'type', 'dust');
      const count = Math.min(220, Math.max(0, Math.round(gn(em, 'count', 40))));
      const age = gn(em, 'age', 0);
      const seed = gn(em, 'seed', 1);
      const ep = garr(em, 'pos', [0, 0, 0]).map(Number);
      const spread = gn(em, 'spread', 2);
      const rise = gn(em, 'rise', type === 'dust' ? 0.4 : 2.4);
      const speed = gn(em, 'speed', type === 'dust' ? 5 : 1.5);
      const life = gn(em, 'life', 1.6);
      const base = type === 'fire' ? [1.0, 0.55, 0.12] : (type === 'smoke' ? [0.22, 0.2, 0.2] : [0.72, 0.66, 0.55]);
      for (let i = 0; i < count && n < pos.length / 3; i++) {
        const h1 = hash2(i * 1.31, seed, 3.7), h2 = hash2(i * 2.17, seed, 9.1), h3 = hash2(i * 3.71, seed, 5.3);
        const ph = (age / life + h1) % 1;
        const ang = h2 * Math.PI * 2;
        const rad = spread * (0.2 + h3 * 0.8) + (type === 'dust' ? ph * speed * 1.4 : 0);
        const x = ep[0] + Math.cos(ang) * rad + (type !== 'dust' ? (h1 - 0.5) * spread * 0.6 : 0);
        const z = ep[2] + Math.sin(ang) * rad + (type !== 'dust' ? (h2 - 0.5) * spread * 0.6 : 0);
        const y = ep[1] + ph * rise * life + (type === 'dust' ? 0.15 : 0);
        pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
        const fade = type === 'dust' ? (1 - ph) * 0.9 : (1 - ph * 0.7);
        col[n * 3] = base[0] * fade; col[n * 3 + 1] = base[1] * fade; col[n * 3 + 2] = base[2] * fade;
        siz[n] = 1.2 + ph * (type === 'dust' ? 2.4 : 3.2);
        n++;
      }
    }
    for (let i = n; i < pos.length / 3; i++) { pos[i * 3 + 1] = -9999; siz[i] = 0; }
    pgeo.attributes.position.needsUpdate = true;
    pgeo.attributes.color.needsUpdate = true;
    pgeo.attributes.size.needsUpdate = true;
    pgeo.setDrawRange(0, n);
    const pm = scene.userData.points.material;
    pm.size = 1.7;
  }

  // ------------------------------------------------------------ 渲染器
  let renderer = null, glCanvas = null;
  const cams = new Map();

  function ensureRenderer() {
    if (renderer) return renderer;
    if (!THREE) return null;
    glCanvas = document.createElement('canvas');
    try {
      renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
    } catch (e) { renderer = null; return null; }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(1);
    glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer = null; sceneCache.clear(); cams.clear(); });
    glCanvas.addEventListener('webglcontextrestored', () => { renderer = null; sceneCache.clear(); cams.clear(); });
    return renderer;
  }

  function getCam(m, s) {
    let c = cams.get(m.id + ':' + s.id);
    if (!c) { c = new THREE.PerspectiveCamera(50, 1.6, 0.3, 900); cams.set(m.id + ':' + s.id, c); }
    return c;
  }

  function setupCamera(cam, state, scene) {
    const c = gv(state, 'camera', null) || new Map();
    const p = garr(c, 'pos', [14, 8, 18]).map(Number);
    const t = garr(c, 'target', [0, 2, 0]).map(Number);
    cam.position.set(p[0], p[1], p[2]);
    cam.fov = gn(c, 'fov', 48);
    cam.lookAt(new THREE.Vector3(t[0], t[1], t[2]));
    cam.updateProjectionMatrix();
  }

  const S3D = {
    ready: false,
    render(m, s) {
      const r = ensureRenderer();
      const ctx = s.canvas.getContext('2d');
      const w = Math.max(1, s.w | 0), h = Math.max(1, s.h | 0);
      if (!r || !s.scene) {
        ctx.fillStyle = '#0f0c16'; ctx.fillRect(0, 0, w, h);
        return;
      }
      let scene;
      try { scene = getScene(s.scene); } catch (e) { ctx.fillStyle = '#2a1030'; ctx.fillRect(0, 0, w, h); return; }
      const state = s.state || new Map();
      try { applyState(scene, state); } catch (e) { }
      const cam = getCam(m, s);
      cam.aspect = w / h;
      setupCamera(cam, state, scene);
      if (glCanvas.width !== w || glCanvas.height !== h) { r.setSize(w, h, false); }
      r.render(scene, cam);
      try { ctx.drawImage(glCanvas, 0, 0, w, h, 0, 0, w, h); } catch (e) { }
      S3D.ready = true;
    },
    // 点选：返回被点中的部件与地面交点
    pick(m, s, x, y) {
      if (!THREE || !s.scene) return null;
      let scene;
      try { scene = getScene(s.scene); } catch (e) { return null; }
      const state = s.state || new Map();
      const cam = getCam(m, s);
      cam.aspect = Math.max(1, s.w) / Math.max(1, s.h);
      setupCamera(cam, state, scene);
      cam.updateMatrixWorld();
      const ray = new THREE.Raycaster();
      const nx = (x / Math.max(1, s.w)) * 2 - 1, ny = -(y / Math.max(1, s.h)) * 2 + 1;
      ray.setFromCamera(new THREE.Vector2(nx, ny), cam);
      const hits = ray.intersectObjects(scene.children, true);
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        let o = hit.object, pid = null, ground = false;
        while (o) { if (o.userData && o.userData.partId) { pid = o.userData.partId; ground = !!o.userData.ground; break; } o = o.parent; }
        if (pid) return { part: pid, ground, point: [hit.point.x, hit.point.y, hit.point.z] };
      }
      return null;
    },
    reset() { sceneCache.clear(); cams.clear(); }
  };

  D.scene3d = S3D;
  root.NSScene3D = S3D;
  if (typeof module !== 'undefined' && module.exports) module.exports = S3D;
})(typeof window !== 'undefined' ? window : globalThis);
