/* 三维场景设备：按提交的场景资源与场景状态绘制（WebGL 2，Three.js）。
 * - 资源（几何、材质、贴图、灯光、镜头）是数据，设备据此建立图形对象；
 * - 每一时刻的状态（部件位姿、损坏、相机、粒子、下洗气流）由程序提交，设备只按提交内容绘制；
 * - 同一状态可以按不同尺寸渲染多份（源窗口与投送窗口各自取景，不拉伸）。
 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var THREE = root.THREE;

  var S3 = NOS.Scene3D = {
    ready: false, renderer: null, canvas: null, views: {}, resources: {}, glLost: false, frame: 0
  };
  var GL_W = 2048, GL_H = 2048;
  var slot = 0;
  S3.lastRender = {};

  function init() {
    if (S3.ready || !THREE || typeof document === 'undefined') return;
    var c = document.createElement('canvas');
    c.width = GL_W; c.height = GL_H;
    var r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(1);
    r.setSize(GL_W, GL_H, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    if (r.outputColorSpace !== undefined) r.outputColorSpace = THREE.SRGBColorSpace;
    S3.renderer = r; S3.canvas = c; S3.ready = true;
    c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); S3.glLost = true; });
    c.addEventListener('webglcontextrestored', function () {
      S3.glLost = false;
      S3.views = {}; S3.resources = {};
    });
  }

  // ---------------- 资源构建 ----------------
  function makeTexture(t) {
    var c = document.createElement('canvas');
    c.width = t.w || 512; c.height = t.h || 512;
    var g = c.getContext('2d');
    (t.ops || []).forEach(function (op) {
      if (op.op === 'fill') { g.fillStyle = op.color; g.fillRect(0, 0, c.width, c.height); }
      else if (op.op === 'rect') { g.fillStyle = op.color; g.fillRect(op.x, op.y, op.w, op.h); }
      else if (op.op === 'circle') { g.fillStyle = op.color; g.beginPath(); g.arc(op.x, op.y, op.r, 0, Math.PI * 2); g.fill(); }
      else if (op.op === 'text') {
        g.save();
        g.font = op.font || 'bold 120px Arial';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (op.flip) { g.translate(op.x, op.y); g.scale(-1, 1); g.translate(-op.x, -op.y); }
        if (op.rot) { g.translate(op.x, op.y); g.rotate(op.rot); g.translate(-op.x, -op.y); }
        if (op.stroke) { g.lineWidth = op.strokeW || 10; g.strokeStyle = op.stroke; g.strokeText(op.text, op.x, op.y); }
        g.fillStyle = op.color || '#fff';
        g.fillText(op.text, op.x, op.y);
        g.restore();
      }
    });
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function makeGeo(g) {
    switch (g.type) {
      case 'box': return new THREE.BoxGeometry(g.size[0], g.size[1], g.size[2]);
      case 'cyl': return new THREE.CylinderGeometry(g.rTop === undefined ? g.r : g.rTop, g.r, g.h, g.seg || 20, 1, !!g.open);
      case 'sphere': return new THREE.SphereGeometry(g.r, g.seg || 28, g.rings || 18);
      case 'cone': return new THREE.ConeGeometry(g.r, g.h, g.seg || 18);
      case 'torus': return new THREE.TorusGeometry(g.r, g.tube, 10, 28);
      case 'plane': return new THREE.PlaneGeometry(g.size[0], g.size[1]);
      case 'disc': return new THREE.CircleGeometry(g.r, g.seg || 32);
      case 'lathe': {
        var pts = g.points.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
        return new THREE.LatheGeometry(pts, g.seg || 24);
      }
    }
    return new THREE.BoxGeometry(1, 1, 1);
  }

  function makeMat(m, texs) {
    var p = {
      color: new THREE.Color(m.color || '#ffffff'),
      roughness: m.rough === undefined ? 0.7 : m.rough,
      metalness: m.metal === undefined ? 0.05 : m.metal
    };
    if (m.map && texs[m.map]) p.map = texs[m.map];
    if (m.emissive) { p.emissive = new THREE.Color(m.emissive); p.emissiveIntensity = m.emissiveIntensity || 1; }
    if (m.transparent) { p.transparent = true; p.opacity = m.opacity === undefined ? 0.5 : m.opacity; }
    if (m.side === 'double') p.side = THREE.DoubleSide;
    if (m.depthWrite === false) p.depthWrite = false;
    var mat = new THREE.MeshStandardMaterial(p);
    if (m.shiny) { mat.envMapIntensity = 1; }
    return mat;
  }

  function buildResource(res) {
    var R = { res: res, geos: {}, mats: {}, texs: {}, mem: 0 };
    var texs = res.model.textures || {};
    for (var tk in texs) { R.texs[tk] = makeTexture(texs[tk]); R.mem += (texs[tk].w || 512) * (texs[tk].h || 512) * 4; }
    var geos = res.model.geos || {};
    for (var gk in geos) { R.geos[gk] = makeGeo(geos[gk]); R.mem += 4096; }
    var mats = res.model.mats || {};
    for (var mk in mats) { R.mats[mk] = makeMat(mats[mk], R.texs); R.mem += 1024; }
    return R;
  }

  // ---------------- 场景构建 ----------------
  function terrainHeight(res, x, z) {
    var t = res.terrain;
    if (!t) return 0;
    var n = t.n, size = t.size;
    var fx = (x / size + 0.5) * (n - 1), fz = (z / size + 0.5) * (n - 1);
    if (fx < 0) fx = 0; if (fx > n - 1.001) fx = n - 1.001;
    if (fz < 0) fz = 0; if (fz > n - 1.001) fz = n - 1.001;
    var ix = Math.floor(fx), iz = Math.floor(fz);
    var tx = fx - ix, tz = fz - iz;
    var h = t.heights;
    var a = h[iz * n + ix], b = h[iz * n + ix + 1], c = h[(iz + 1) * n + ix], d = h[(iz + 1) * n + ix + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }
  S3.terrainHeight = terrainHeight;

  function buildTerrain(scene, res) {
    var t = res.terrain;
    var n = t.n, size = t.size;
    var pos = new Float32Array(n * n * 3);
    var col = new Float32Array(n * n * 3);
    var base = new THREE.Color(res.env.ground || '#4a6b3a');
    var hi = new THREE.Color(res.env.groundHi || '#6b7f4a');
    for (var iz = 0; iz < n; iz++) {
      for (var ix = 0; ix < n; ix++) {
        var i = iz * n + ix;
        var x = (ix / (n - 1) - 0.5) * size, z = (iz / (n - 1) - 0.5) * size;
        var h = t.heights[i];
        pos[i * 3] = x; pos[i * 3 + 1] = h; pos[i * 3 + 2] = z;
        var k = Math.max(0, Math.min(1, (h + 2) / 8));
        var c = base.clone().lerp(hi, k);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
    }
    var idx = [];
    for (var z2 = 0; z2 < n - 1; z2++) {
      for (var x2 = 0; x2 < n - 1; x2++) {
        var a = z2 * n + x2, b = a + 1, c2 = a + n, d = c2 + 1;
        idx.push(a, c2, b, b, c2, d);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    var m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    var mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  function buildSky(scene, res) {
    var c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    var g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, res.env.skyTop || '#1c3b73');
    grd.addColorStop(0.55, res.env.skyMid || '#7a6fa8');
    grd.addColorStop(0.8, res.env.skyHorizon || '#e9a37a');
    grd.addColorStop(1, res.env.skyHorizon || '#e9a37a');
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    var geo = new THREE.SphereGeometry(900, 24, 16);
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
    var sky = new THREE.Mesh(geo, mat);
    scene.add(sky);
    // 太阳光晕
    var sunG = new THREE.SphereGeometry(26, 16, 12);
    var sunM = new THREE.MeshBasicMaterial({ color: new THREE.Color(res.env.sun.color || '#fff0d0'), fog: false });
    var sun = new THREE.Mesh(sunG, sunM);
    var az = (res.env.sun.az || 35) * Math.PI / 180, el = (res.env.sun.el || 24) * Math.PI / 180;
    sun.position.set(Math.sin(az) * Math.cos(el) * 800, Math.sin(el) * 800, Math.cos(az) * Math.cos(el) * 800);
    scene.add(sun);
    return sun;
  }

  function buildPads(scene, res) {
    (res.pads || []).forEach(function (p) {
      var y = terrainHeight(res, p.pos[0], p.pos[2]);
      var g = new THREE.CylinderGeometry(p.r, p.r * 1.04, 0.5, 40);
      var m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#3a3f4a'), roughness: 0.85 });
      var mesh = new THREE.Mesh(g, m);
      mesh.position.set(p.pos[0], y + 0.2, p.pos[2]);
      mesh.receiveShadow = true;
      scene.add(mesh);
      // 停机坪标记
      var c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#3a3f4a'; ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.arc(128, 128, 108, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#f5c542';
      ctx.font = 'bold 150px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.label || 'H', 128, 136);
      var tex = new THREE.CanvasTexture(c);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      var dg = new THREE.CircleGeometry(p.r * 0.96, 40);
      var dm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
      var d = new THREE.Mesh(dg, dm);
      d.rotation.x = -Math.PI / 2;
      d.position.set(p.pos[0], y + 0.46, p.pos[2]);
      d.receiveShadow = true;
      scene.add(d);
    });
  }

  function buildObstacles(scene, res) {
    (res.obstacles || []).forEach(function (o) {
      var geo, y = terrainHeight(res, o.pos[0], o.pos[2]);
      if (o.kind === 'cyl') geo = new THREE.CylinderGeometry(o.size[0], o.size[0], o.size[1], 24);
      else geo = new THREE.BoxGeometry(o.size[0], o.size[1], o.size[2]);
      var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || '#8a8f98'), roughness: 0.8, metalness: 0.1 });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(o.pos[0], y + o.size[1] / 2, o.pos[2]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh);
      if (o.kind === 'box' && o.size[1] > 10) {
        var lg = new THREE.BoxGeometry(o.size[0] * 1.05, 0.4, o.size[2] * 1.05);
        var lm = new THREE.MeshStandardMaterial({ color: new THREE.Color('#c0392b'), emissive: new THREE.Color('#ff3b30'), emissiveIntensity: 0.8 });
        var l = new THREE.Mesh(lg, lm);
        l.position.set(o.pos[0], y + o.size[1] + 0.2, o.pos[2]);
        scene.add(l);
      }
    });
  }

  function rng(seed) {
    var s = seed || 1;
    return function () { s = (s * 1103515245 + 12345) & 1073741823; return (s & 1048575) / 1048576; };
  }

  function buildTrees(scene, res) {
    var t = res.trees;
    if (!t) return;
    var r = rng(t.seed || 7);
    var n = t.count || 60;
    var trunkG = new THREE.CylinderGeometry(0.35, 0.5, 3, 8);
    var trunkM = new THREE.MeshStandardMaterial({ color: new THREE.Color('#5b4632'), roughness: 0.9 });
    var leafG = new THREE.ConeGeometry(2.6, 7, 9);
    var leafM = new THREE.MeshStandardMaterial({ color: new THREE.Color('#2f5a34'), roughness: 0.85 });
    var trunks = new THREE.InstancedMesh(trunkG, trunkM, n);
    var leaves = new THREE.InstancedMesh(leafG, leafM, n);
    var m4 = new THREE.Matrix4();
    var placed = 0, guard = 0;
    while (placed < n && guard++ < n * 20) {
      var x = t.area[0] + r() * (t.area[1] - t.area[0]);
      var z = t.area[2] + r() * (t.area[3] - t.area[2]);
      var bad = false;
      (res.pads || []).forEach(function (p) { if (Math.abs(x - p.pos[0]) < t.keepout && Math.abs(z - p.pos[2]) < t.keepout) bad = true; });
      (res.obstacles || []).forEach(function (o) { if (Math.abs(x - o.pos[0]) < t.keepout && Math.abs(z - o.pos[2]) < t.keepout) bad = true; });
      if (bad) continue;
      var y = terrainHeight(res, x, z);
      var sc = 0.7 + r() * 0.8;
      m4.makeScale(sc, sc, sc); m4.setPosition(x, y + 1.5 * sc, z);
      trunks.setMatrixAt(placed, m4);
      m4.makeScale(sc, sc, sc); m4.setPosition(x, y + 5.5 * sc, z);
      leaves.setMatrixAt(placed, m4);
      placed++;
    }
    trunks.count = placed; leaves.count = placed;
    trunks.castShadow = true; leaves.castShadow = true;
    scene.add(trunks); scene.add(leaves);
  }

  function buildGrass(scene, res) {
    var g = res.grass;
    if (!g) return null;
    var r = rng(g.seed || 3);
    var n = g.count || 1200;
    var bladeG = new THREE.ConeGeometry(0.09, 1.0, 4);
    bladeG.translate(0, 0.5, 0);
    var bladeM = new THREE.MeshStandardMaterial({ color: new THREE.Color('#5d8a45'), roughness: 0.9 });
    var inst = new THREE.InstancedMesh(bladeG, bladeM, n);
    var data = [];
    for (var i = 0; i < n; i++) {
      var x = g.area[0] + r() * (g.area[1] - g.area[0]);
      var z = g.area[2] + r() * (g.area[3] - g.area[2]);
      var y = terrainHeight(res, x, z);
      var h = 0.6 + r() * 0.9;
      data.push({ x: x, y: y, z: z, h: h, rot: r() * 6.28, bx: 0, bz: 0 });
    }
    inst.castShadow = false; inst.receiveShadow = true;
    scene.add(inst);
    return { mesh: inst, data: data, dirty: true };
  }

  function updateGrass(gr, downwash) {
    if (!gr) return;
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    var pos = new THREE.Vector3(), sc = new THREE.Vector3();
    for (var i = 0; i < gr.data.length; i++) {
      var d = gr.data[i];
      var bx = 0, bz = 0;
      if (downwash) {
        for (var k = 0; k < downwash.length; k += 4) {
          var dx = d.x - downwash[k], dz = d.z - downwash[k + 1];
          var rr = downwash[k + 2], st = downwash[k + 3];
          var dist = Math.sqrt(dx * dx + dz * dz);
          if (dist < rr) {
            var f = st * (1 - dist / rr);
            if (dist > 0.001) { bx += dx / dist * f; bz += dz / dist * f; }
          }
        }
      }
      if (Math.abs(bx - d.bx) + Math.abs(bz - d.bz) < 0.02) continue;
      d.bx = bx; d.bz = bz;
      var bend = Math.min(1.2, Math.sqrt(bx * bx + bz * bz));
      e.set(bz * 0.9, d.rot, -bx * 0.9);
      q.setFromEuler(e);
      pos.set(d.x, d.y, d.z);
      sc.set(1, d.h * (1 - bend * 0.25), 1);
      m4.compose(pos, q, sc);
      gr.mesh.setMatrixAt(i, m4);
      gr.dirty = true;
    }
    if (gr.dirty) { gr.mesh.instanceMatrix.needsUpdate = true; gr.dirty = false; }
  }

  function buildModel(scene, R) {
    var parts = {};
    var rootObj = new THREE.Group();
    var list = R.res.model.parts;
    list.forEach(function (p) {
      var o;
      if (p.geo) {
        var geo = R.geos[p.geo];
        var mat = R.mats[p.mat];
        o = new THREE.Mesh(geo || new THREE.BoxGeometry(1, 1, 1), mat || new THREE.MeshStandardMaterial({ color: 0x888888 }));
        o.castShadow = true; o.receiveShadow = true;
      } else {
        o = new THREE.Group();
      }
      o.name = p.id;
      if (p.pos) o.position.set(p.pos[0], p.pos[1], p.pos[2]);
      if (p.rot) o.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      if (p.scale) o.scale.set(p.scale[0], p.scale[1], p.scale[2]);
      o.userData.def = p;
      o.userData.basePos = o.position.clone();
      parts[p.id] = o;
      if (p.parent && parts[p.parent]) parts[p.parent].add(o);
      else rootObj.add(o);
    });
    scene.add(rootObj);
    // 旋翼模糊盘
    var blur = new THREE.Mesh(
      new THREE.CircleGeometry(R.res.model.rotorRadius || 5.2, 40),
      new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    );
    blur.rotation.x = -Math.PI / 2;
    if (parts.mainrotor) parts.mainrotor.add(blur);
    return { root: rootObj, parts: parts, blur: blur };
  }

  function buildParticles(scene) {
    var MAX = 1400;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAX), 1));
    var mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } },
      vertexShader: [
        'attribute float size; attribute vec4 color; varying vec4 vColor; uniform float scale;',
        'void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0);',
        'gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }'
      ].join('\n'),
      fragmentShader: [
        'varying vec4 vColor;',
        'void main(){ vec2 c = gl_PointCoord - vec2(0.5); float d = length(c);',
        'float a = smoothstep(0.5, 0.12, d) * vColor.a; if (a < 0.01) discard;',
        'gl_FragColor = vec4(vColor.rgb, a); }'
      ].join('\n'),
      transparent: true, depthWrite: false, depthTest: true
    });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 10;
    scene.add(pts);
    return { points: pts, geo: geo, max: MAX };
  }

  function buildView(sys, viewId) {
    var v = sys.views[viewId];
    if (!v || !v.layers || !v.layers.res) return null;
    var resKey = v.layers.res.key || v.layers.res;
    var res = sys.scenes[resKey];
    if (!res || !res.model) return null;
    var R = S3.resources[sys.id + '|' + resKey];
    if (!R) { R = buildResource(res); S3.resources[sys.id + '|' + resKey] = R; }
    var scene = new THREE.Scene();
    var env = res.env || {};
    if (env.fog) scene.fog = new THREE.Fog(new THREE.Color(env.fog.color || '#c8a58c'), env.fog.near || 80, env.fog.far || 420);
    scene.background = new THREE.Color(env.skyTop || '#1c3b73');
    var cam = new THREE.PerspectiveCamera(50, 1, 0.5, 2000);
    var sun = new THREE.DirectionalLight(new THREE.Color(env.sun.color || '#fff0d0'), env.sun.intensity || 2.4);
    var az = (env.sun.az || 35) * Math.PI / 180, el = (env.sun.el || 24) * Math.PI / 180;
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048; sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 300;
    var d = 60;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d; sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun); scene.add(sun.target);
    var amb = new THREE.HemisphereLight(new THREE.Color(env.skyHorizon || '#e9a37a'), new THREE.Color(env.ground || '#4a6b3a'), env.ambient || 0.6);
    scene.add(amb);
    buildSky(scene, res);
    buildTerrain(scene, res);
    buildPads(scene, res);
    buildObstacles(scene, res);
    buildTrees(scene, res);
    var grass = buildGrass(scene, res);
    var model = buildModel(scene, R);
    var parts = buildParticles(scene);
    var view = {
      sys: sys, viewId: viewId, resKey: resKey, res: res, R: R, scene: scene, camera: cam,
      sun: sun, sunDir: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
      model: model, grass: grass, particles: parts, debris: {}, lastBody: null, w: 0, h: 0
    };
    return view;
  }

  function getView(sys, viewId) {
    var key = sys.id + '|' + viewId;
    var view = S3.views[key];
    if (!view) {
      view = buildView(sys, viewId);
      if (!view) return null;
      S3.views[key] = view;
    }
    return view;
  }

  function applyState(view, layers) {
    var body = layers.body || {};
    var m = view.model;
    var pos = body.pos || [0, 0, 0];
    var q = body.quat || [0, 0, 0, 1];
    m.root.position.set(pos[0], pos[1], pos[2]);
    m.root.quaternion.set(q[0], q[1], q[2], q[3]);
    m.root.visible = body.visible !== false;
    if (m.parts.mainrotor) {
      m.parts.mainrotor.rotation.y = body.rotor || 0;
      var rpm = body.rpm === undefined ? 1 : body.rpm;
      m.blur.material.opacity = Math.min(0.32, rpm * 0.3);
      m.blur.visible = rpm > 0.15;
      m.parts.mainrotor.children.forEach(function (c) {
        if (c !== m.blur && c.userData && c.userData.def && c.userData.def.blade) c.visible = rpm < 0.92;
      });
    }
    if (m.parts.tailrotor) m.parts.tailrotor.rotation.x = body.tail || 0;
    // 损坏与脱落
    var parts = body.parts || {};
    for (var id in parts) {
      var st = parts[id];
      var o = m.parts[id];
      if (!o) continue;
      if (st.detached) { o.visible = false; }
      else {
        o.visible = st.visible !== false;
        if (st.dmg) {
          var dd = Math.min(1, st.dmg);
          if (o.material && o.material.color) {
            if (!o.userData.origColor) o.userData.origColor = o.material.color.clone();
            o.material.color.copy(o.userData.origColor).lerp(new THREE.Color(0x1a1a1a), dd * 0.7);
          }
        }
      }
    }
    // 碎片
    var deb = body.debris || [];
    for (var i = 0; i < deb.length; i++) {
      var d = deb[i];
      var obj = view.debris[d.id];
      if (!obj) {
        var src = m.parts[d.id];
        if (!src) continue;
        obj = src.clone();
        obj.visible = true;
        view.scene.add(obj);
        view.debris[d.id] = obj;
      }
      obj.position.set(d.p[0], d.p[1], d.p[2]);
      obj.quaternion.set(d.q[0], d.q[1], d.q[2], d.q[3]);
      obj.visible = d.vis !== false;
    }
    // 相机
    var c = layers.cam || {};
    if (c.pos) view.camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
    if (c.target) view.camera.lookAt(c.target[0], c.target[1], c.target[2]);
    if (c.fov) view.camera.fov = c.fov;
    // 阴影相机跟随主体
    var tx = pos[0], ty = pos[1], tz = pos[2];
    view.sun.target.position.set(tx, ty, tz);
    view.sun.position.set(tx + view.sunDir.x * 120, ty + view.sunDir.y * 120, tz + view.sunDir.z * 120);
    // 粒子
    var fx = layers.fx || {};
    var pa = fx.particles;
    var P = view.particles;
    var cnt = 0;
    if (pa) {
      cnt = Math.min(P.max, Math.floor(pa.length / 8));
      var posA = P.geo.attributes.position.array;
      var colA = P.geo.attributes.color.array;
      var sizeA = P.geo.attributes.size.array;
      for (var k = 0; k < cnt; k++) {
        var b = k * 8;
        posA[k * 3] = pa[b]; posA[k * 3 + 1] = pa[b + 1]; posA[k * 3 + 2] = pa[b + 2];
        sizeA[k] = pa[b + 3];
        colA[k * 4] = pa[b + 4]; colA[k * 4 + 1] = pa[b + 5]; colA[k * 4 + 2] = pa[b + 6]; colA[k * 4 + 3] = pa[b + 7];
      }
      P.geo.attributes.position.needsUpdate = true;
      P.geo.attributes.color.needsUpdate = true;
      P.geo.attributes.size.needsUpdate = true;
    }
    P.geo.setDrawRange(0, cnt);
    P.points.visible = cnt > 0;
    updateGrass(view.grass, fx.downwash);
  }

  // ---------------- 渲染 ----------------
  // 每个视图在共享的 WebGL 画布上占一块固定区域：内容没变时可以复用上一帧的图像，
  // 不会被别的视图覆盖。画布用完时退化为每帧重绘（仍然正确，只是更费）。
  var MAXW = 960, MAXH = 600;
  S3.slots = {};
  S3.slotList = [];
  function allocSlot(key, w, h) {
    var s = S3.slots[key];
    if (s && s.w >= w && s.h >= h) { s.t = S3.frame; return s; }
    for (var i = 0; i < S3.slotList.length; i++) {
      var c = S3.slotList[i];
      if (c.key !== key && c.w >= w && c.h >= h && (S3.frame - c.t) > 240) {
        delete S3.slots[c.key];
        if (S3.lastRender[c.key]) delete S3.lastRender[c.key];
        c.key = key; c.t = S3.frame;
        S3.slots[key] = c;
        return c;
      }
    }
    if (!S3.shelf) S3.shelf = { x: 0, y: 0, rowH: 0 };
    var sh = S3.shelf;
    if (sh.x + w > GL_W) { sh.x = 0; sh.y += sh.rowH; sh.rowH = 0; }
    if (sh.y + h > GL_H) return null;
    var r = { key: key, x: sh.x, y: sh.y, w: w, h: h, t: S3.frame };
    sh.x += w; sh.rowH = Math.max(sh.rowH, h);
    S3.slotList.push(r);
    S3.slots[key] = r;
    return r;
  }

  S3.renderView = function (sys, viewId, w, h) {
    init();
    if (!S3.ready || S3.glLost) return null;
    var view = getView(sys, viewId);
    if (!view) return null;
    var v = sys.views[viewId];
    var layers = v.layers;
    if (!layers.body && !layers.cam) return null;
    var key = sys.id + '|' + viewId;
    if (!S3.lastRender) S3.lastRender = {};
    // 渲染分辨率封顶：三维画面本身不需要和屏幕像素一一对应
    var ww = Math.max(2, Math.min(Math.round(w), MAXW)), hh = Math.max(2, Math.min(Math.round(h), MAXH));
    var last = S3.lastRender[key];
    if (last && last.body === layers.body && last.fx === layers.fx && last.cam === layers.cam && last.w === ww && last.h === hh) {
      return last.img;
    }
    applyState(view, layers);
    view.camera.aspect = w / h;
    view.camera.updateProjectionMatrix();
    var s = allocSlot(key, ww, hh);
    var sx, sy;
    if (s) { sx = s.x; sy = s.y; }
    else { sx = (slot * 256) % Math.max(1, GL_W - ww); sy = 0; slot++; }
    var r = S3.renderer;
    r.setViewport(sx, sy, ww, hh);
    r.setScissor(sx, sy, ww, hh);
    r.setScissorTest(true);
    r.setClearColor(view.scene.background, 1);
    r.clear();
    r.render(view.scene, view.camera);
    var img = { canvas: S3.canvas, sx: sx, sy: GL_H - sy - hh, sw: ww, sh: hh };
    S3.lastRender[key] = { body: layers.body, fx: layers.fx, cam: layers.cam, img: img, w: ww, h: hh };
    view.w = w; view.h = h;
    S3.frame++;
    return img;
  };

  S3.pick = function (sys, viewId, x, y) {
    init();
    if (!S3.ready) return null;
    var view = getView(sys, viewId);
    if (!view) return null;
    var v = sys.views[viewId];
    if (!v || !v.layers || !v.layers.body) return null;
    applyState(view, v.layers);
    var w = view.w || 800, h = view.h || 600;
    var ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
    var rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, view.camera);
    var hits = rc.intersectObjects(view.model.root.children, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && !(o.userData && o.userData.def)) o = o.parent;
      if (o && o.userData.def) {
        var st = (v.layers.body.parts || {})[o.userData.def.id] || {};
        return { kind: 'part', id: o.userData.def.id, name: o.userData.def.name || o.userData.def.id, dmg: st.dmg || 0, detached: !!st.detached };
      }
    }
    var terr = view.scene.children.filter(function (c) { return c.geometry && c.geometry.attributes && c.geometry.attributes.color && c.geometry.index; })[0];
    if (terr) {
      var th = rc.intersectObject(terr, false);
      if (th.length) return { kind: 'ground', point: [th[0].point.x, th[0].point.y, th[0].point.z] };
    }
    return null;
  };

  S3.dropSystem = function (sys) {
    for (var k in S3.views) {
      if (k.indexOf(sys.id + '|') === 0) {
        var v = S3.views[k];
        try {
          v.scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
        } catch (e) { }
        delete S3.views[k];
      }
    }
    for (var r in S3.resources) {
      if (r.indexOf(sys.id + '|') === 0) delete S3.resources[r];
    }
    if (S3.lastRender) for (var l in S3.lastRender) if (l.indexOf(sys.id + '|') === 0) delete S3.lastRender[l];
  };
})(typeof window !== 'undefined' ? window : globalThis);
