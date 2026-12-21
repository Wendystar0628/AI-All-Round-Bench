/* 动态路由塔防 · 程序化模型（塔、敌人、Boss、道具）与模型自身动画 */
(function (g) {
  'use strict';
  var TD = g.TD, THREE = g.THREE;
  var geoCache = {}, matCache = {};
  function boxG(w, h, d) { var k = 'b' + w + ',' + h + ',' + d; return geoCache[k] || (geoCache[k] = new THREE.BoxGeometry(w, h, d)); }
  function cylG(rt, rb, h, seg, open) { var k = 'c' + rt + ',' + rb + ',' + h + ',' + seg + ',' + open; return geoCache[k] || (geoCache[k] = new THREE.CylinderGeometry(rt, rb, h, seg || 12, 1, !!open)); }
  function sphG(r, ws, hs, th) { var k = 's' + r + ',' + ws + ',' + hs + ',' + th; return geoCache[k] || (geoCache[k] = new THREE.SphereGeometry(r, ws || 12, hs || 8, 0, Math.PI * 2, 0, th || Math.PI)); }
  function torG(r, t, rs, ts, arc) { var k = 't' + r + ',' + t + ',' + rs + ',' + ts + ',' + arc; return geoCache[k] || (geoCache[k] = new THREE.TorusGeometry(r, t, rs || 8, ts || 24, arc || Math.PI * 2)); }
  function coneG(r, h, seg) { var k = 'k' + r + ',' + h + ',' + seg; return geoCache[k] || (geoCache[k] = new THREE.ConeGeometry(r, h, seg || 8)); }
  function octG(r) { var k = 'o' + r; return geoCache[k] || (geoCache[k] = new THREE.OctahedronGeometry(r, 0)); }
  function icoG(r, d) { var k = 'i' + r + ',' + d; return geoCache[k] || (geoCache[k] = new THREE.IcosahedronGeometry(r, d || 0)); }
  function latheG(key, pts, seg) { if (!geoCache[key]) { geoCache[key] = new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 14); } return geoCache[key]; }

  /* 材质库：共享材质（塔与场景），敌人使用克隆材质以便受击闪光 */
  var LIB = {
    steel: { color: 0x2b3744, metalness: 0.85, roughness: 0.32 },
    steelLight: { color: 0x93a8ba, metalness: 0.75, roughness: 0.28 },
    dark: { color: 0x0f141a, metalness: 0.6, roughness: 0.55 },
    white: { color: 0xdde7ef, metalness: 0.2, roughness: 0.4 },
    gold: { color: 0xd9a322, metalness: 0.95, roughness: 0.22 },
    copper: { color: 0xb5622a, metalness: 0.85, roughness: 0.35 },
    obsidian: { color: 0x0a0b12, metalness: 0.9, roughness: 0.18 }
  };
  function std(name, extra) {
    var k = 'std:' + name + (extra ? JSON.stringify(extra) : '');
    if (!matCache[k]) { var o = { metalness: 0.6, roughness: 0.4 }; for (var p in LIB[name]) o[p] = LIB[name][p]; if (extra) for (var q in extra) o[q] = extra[q]; matCache[k] = new THREE.MeshStandardMaterial(o); }
    return matCache[k];
  }
  function own(name, extra) {  // 独立材质（可闪光）
    var o = { metalness: 0.6, roughness: 0.4 }; for (var p in LIB[name]) o[p] = LIB[name][p]; if (extra) for (var q in extra) o[q] = extra[q];
    return new THREE.MeshStandardMaterial(o);
  }
  function glow(color, k, opacity) {
    var key = 'glow:' + color + ',' + k + ',' + opacity;
    if (!matCache[key]) {
      var c = new THREE.Color(color).multiplyScalar(k || 1);
      matCache[key] = new THREE.MeshBasicMaterial({ color: c, transparent: opacity != null, opacity: opacity == null ? 1 : opacity, depthWrite: opacity == null, side: THREE.DoubleSide });
    }
    return matCache[key];
  }
  function ownGlow(color, k) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k || 1), side: THREE.DoubleSide }); }
  function glass(color, opacity, k) {
    var key = 'glass:' + color + ',' + opacity + ',' + k;
    if (!matCache[key]) matCache[key] = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k || 1), transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    return matCache[key];
  }
  function ownGlass(color, opacity, k) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k || 1), transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); }

  function M(geo, mat, x, y, z, parent, shadow) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (shadow !== false) m.castShadow = true;
    if (parent) parent.add(m);
    return m;
  }
  function rot(m, x, y, z) { m.rotation.set(x || 0, y || 0, z || 0); return m; }
  function Grp(parent, x, y, z) { var o = new THREE.Group(); o.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(o); return o; }
  function pulse(age, dur) { return age < dur ? 1 - age / dur : 0; }

  /* 扫描线纹理（防火墙能量墙、节点隔离屏障等） */
  var scanTex = null;
  function getScanTex() {
    if (scanTex) return scanTex;
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64);
    for (var i = 0; i < 64; i += 8) { x.fillStyle = 'rgba(255,255,255,' + (i % 16 === 0 ? 0.9 : 0.45) + ')'; x.fillRect(0, i, 64, 3); }
    x.fillStyle = 'rgba(255,255,255,0.5)';
    for (var j = 0; j < 64; j += 16) { x.fillRect(j, 0, 2, 64); }
    scanTex = new THREE.CanvasTexture(c);
    scanTex.wrapS = scanTex.wrapT = THREE.RepeatWrapping;
    return scanTex;
  }

  var Models = {};

  /* ───────────── 塔 ───────────── */
  Models.tower = function (type, level, branch) {
    var root = new THREE.Group(), v = { root: root, type: type, level: level, branch: branch, mats: [], glows: [], t: Math.random() * 10 };
    var base = Grp(root);
    if (type === 'firewall') buildFirewall(v, base, level);
    else if (type === 'honeypot') buildHoneypot(v, base, level, branch);
    else if (type === 'gate') buildGate(v, base, level);
    else if (type === 'interceptor') buildInterceptor(v, base, level, branch);
    else if (type === 'sandbox') buildSandbox(v, base, level);
    else if (type === 'repair') buildRepair(v, base, level);
    v.update = function (dt, s) { v.t += dt; UPD[type](v, dt, s); };
    return v;
  };

  function buildFirewall(v, base, level) {
    var orange = 0xff7d4a, body = own('steel', { emissive: orange, emissiveIntensity: 0.12 });
    var g1 = ownGlow(orange, 2.2);
    v.mats.push(body); v.glows.push(g1);
    M(cylG(0.42, 0.46, 0.07, 6), std('dark'), 0, 0.035, 0, base);
    var h = level === 2 ? 0.78 : 0.62;
    var pl = M(boxG(0.13, h, 0.2), body, -0.33, h / 2 + 0.05, 0, base);
    var pr = M(boxG(0.13, h, 0.2), body, 0.33, h / 2 + 0.05, 0, base);
    M(boxG(0.8, 0.1, 0.22), body, 0, h + 0.09, 0, base);
    M(boxG(0.05, h * 0.8, 0.05), g1, -0.33, h / 2 + 0.05, 0.11, base, false);
    M(boxG(0.05, h * 0.8, 0.05), g1, 0.33, h / 2 + 0.05, 0.11, base, false);
    M(boxG(0.05, h * 0.8, 0.05), g1, -0.33, h / 2 + 0.05, -0.11, base, false);
    M(boxG(0.05, h * 0.8, 0.05), g1, 0.33, h / 2 + 0.05, -0.11, base, false);
    var wm = ownGlass(orange, 0.42, 1.6); wm.map = getScanTex(); wm.alphaMap = getScanTex();
    var wall = M(new THREE.PlaneGeometry(0.54, h - 0.06), wm, 0, h / 2 + 0.05, 0, base, false);
    v.wall = wall; v.wallMat = wm; v.glows.push(wm);
    if (level === 2) {
      var wall2 = M(new THREE.PlaneGeometry(0.54, h - 0.06), wm, 0, h / 2 + 0.05, 0.12, base, false);
      var wall3 = M(new THREE.PlaneGeometry(0.54, h - 0.06), wm, 0, h / 2 + 0.05, -0.12, base, false);
      v.walls = [wall, wall2, wall3];
      M(coneG(0.09, 0.2, 4), body, -0.33, h + 0.24, 0, base);
      M(coneG(0.09, 0.2, 4), body, 0.33, h + 0.24, 0, base);
      M(sphG(0.07), g1, 0, h + 0.2, 0, base, false);
      M(boxG(0.16, 0.3, 0.26), body, -0.42, 0.2, 0, base);
      M(boxG(0.16, 0.3, 0.26), body, 0.42, 0.2, 0, base);
    } else v.walls = [wall];
    v.height = h + 0.3;
  }
  function buildHoneypot(v, base, level, branch) {
    var amber = 0xffc23e, body = own('steel', { emissive: amber, emissiveIntensity: 0.1 });
    var honey = ownGlow(amber, 1.8);
    v.mats.push(body); v.glows.push(honey);
    M(cylG(0.36, 0.4, 0.06, 8), std('dark'), 0, 0.03, 0, base);
    if (branch === 'B') {
      // 逻辑炸弹：带刺的暗色球体 + 红色核心
      var mine = M(icoG(0.24, 1), own('obsidian', { emissive: 0xff3b3b, emissiveIntensity: 0.25 }), 0, 0.36, 0, base);
      v.mats.push(mine.material);
      var core = M(octG(0.1), ownGlow(0xff4040, 2.6), 0, 0.36, 0, base, false); v.core = core; v.glows.push(core.material);
      v.spikes = [];
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI * 2, sp = M(coneG(0.045, 0.16, 5), std('steelLight'), Math.cos(a) * 0.27, 0.36 + (i % 2 ? 0.1 : -0.06), Math.sin(a) * 0.27, base);
        sp.rotation.set(0, -a, -Math.PI / 2 + (i % 2 ? 0.35 : -0.2)); v.spikes.push(sp);
      }
      M(cylG(0.05, 0.05, 0.12, 6), body, 0, 0.1, 0, base);
      v.height = 0.7;
    } else {
      var pot = M(latheG('pot', [[0.0, 0], [0.2, 0], [0.3, 0.12], [0.31, 0.26], [0.22, 0.4], [0.24, 0.45], [0.0, 0.45]], 14), ownGlass(amber, 0.5, 1.1), 0, 0.06, 0, base, false);
      v.pot = pot; v.glows.push(pot.material);
      var liq = M(sphG(0.2, 10, 8), honey, 0, 0.25, 0, base, false); v.liq = liq;
      M(cylG(0.25, 0.25, 0.04, 12), body, 0, 0.53, 0, base);
      M(cylG(0.012, 0.012, 0.22, 5), std('steelLight'), 0.1, 0.66, 0, base);
      var led = M(sphG(0.035), ownGlow(0x7dffb0, 2.5), 0.1, 0.78, 0, base, false); v.led = led;
      if (branch === 'A') {
        // 镜像阵列：三块镜面环绕
        v.mirrors = [];
        for (var k = 0; k < 3; k++) {
          var ang = k / 3 * Math.PI * 2;
          var piv = Grp(base, Math.cos(ang) * 0.36, 0.4, Math.sin(ang) * 0.36); piv.rotation.y = -ang + Math.PI / 2;
          M(cylG(0.2, 0.2, 0.025, 6), std('steelLight', { metalness: 1, roughness: 0.05, emissive: 0x9fdcff, emissiveIntensity: 0.35 }), 0, 0, 0, piv).rotation.x = Math.PI / 2;
          M(boxG(0.04, 0.5, 0.04), body, 0, -0.2, -0.03, piv);
          v.mirrors.push(piv);
        }
      }
      v.height = 0.85;
    }
    // 诱敌波纹环
    v.wave = M(torG(0.36, 0.012, 6, 28), ownGlass(amber, 0.0, 1.8), 0, 0.1, 0, base, false); v.wave.rotation.x = Math.PI / 2; v.glows.push(v.wave.material);
  }
  function buildGate(v, base, level) {
    var blue = 0x6fd0ff, body = own('steel', { emissive: blue, emissiveIntensity: 0.1 }), gl = ownGlow(blue, 2.0);
    v.mats.push(body); v.glows.push(gl);
    M(cylG(0.44, 0.47, 0.08, 8), std('dark'), 0, 0.04, 0, base);
    var h = level === 2 ? 0.5 : 0.38;
    v.arms = [];
    for (var s = -1; s <= 1; s += 2) {
      var piv = Grp(base, s * 0.4, 0.08, 0);
      M(boxG(0.4, h, 0.09), body, -s * 0.2, h / 2, 0, piv);
      M(boxG(0.34, 0.035, 0.1), gl, -s * 0.2, h * 0.72, 0, piv, false);
      M(boxG(0.34, 0.035, 0.1), gl, -s * 0.2, h * 0.28, 0, piv, false);
      M(cylG(0.06, 0.06, h + 0.06, 8), std('steelLight'), 0, h / 2, 0, piv);
      if (level === 2) { M(boxG(0.36, 0.05, 0.13), std('steelLight'), -s * 0.2, h + 0.02, 0, piv); M(boxG(0.06, h, 0.14), std('steelLight'), -s * 0.38, h / 2, 0, piv); }
      v.arms.push({ piv: piv, side: s });
    }
    if (level === 2) { M(cylG(0.05, 0.05, 0.24, 6), body, 0.4, 0.2, 0.3, base); M(sphG(0.045), gl, 0.4, 0.34, 0.3, base, false); M(cylG(0.05, 0.05, 0.24, 6), body, -0.4, 0.2, -0.3, base); M(sphG(0.045), gl, -0.4, 0.34, -0.3, base, false); }
    v.close = 0; v.height = h + 0.25;
  }
  function buildInterceptor(v, base, level, branch) {
    var col = branch === 'B' ? 0x8fa8ff : 0x58e6ff, body = own('steel', { emissive: col, emissiveIntensity: 0.1 }), gl = ownGlow(col, 2.2);
    v.mats.push(body); v.glows.push(gl);
    M(cylG(0.34, 0.38, 0.08, 10), std('dark'), 0, 0.04, 0, base);
    M(cylG(0.24, 0.27, 0.06, 10), std('steelLight'), 0, 0.11, 0, base);
    var yaw = Grp(base, 0, 0.14, 0); v.yaw = yaw;
    var gun = Grp(yaw, 0, 0.14, 0); v.gun = gun;
    M(boxG(0.3, 0.18, 0.24), body, -0.02, 0, 0, gun);
    M(boxG(0.12, 0.1, 0.3), std('steelLight'), -0.1, 0.1, 0, gun);
    var barrel = Grp(gun, 0.12, 0, 0); v.barrel = barrel;
    if (branch === 'A') {
      M(boxG(0.74, 0.035, 0.035), std('steelLight'), 0.36, 0.055, 0.05, barrel);
      M(boxG(0.74, 0.035, 0.035), std('steelLight'), 0.36, 0.055, -0.05, barrel);
      M(boxG(0.74, 0.035, 0.035), std('steelLight'), 0.36, -0.055, 0.05, barrel);
      M(boxG(0.74, 0.035, 0.035), std('steelLight'), 0.36, -0.055, -0.05, barrel);
      for (var i = 0; i < 4; i++) { var c = M(torG(0.085, 0.014, 6, 14), gl, 0.14 + i * 0.17, 0, 0, barrel, false); c.rotation.y = Math.PI / 2; }
      v.muzzle = 0.75;
    } else if (branch === 'B') {
      for (var k = -1; k <= 1; k++) { var b = M(cylG(0.028, 0.028, 0.5, 6), std('steelLight'), 0.24, k * 0.06, 0, barrel); b.rotation.z = Math.PI / 2; }
      M(cylG(0.11, 0.11, 0.06, 8), body, 0.48, 0, 0, barrel).rotation.z = Math.PI / 2;
      var dish = M(cylG(0.13, 0.05, 0.05, 10), std('steelLight'), -0.08, 0.19, 0, gun); dish.rotation.z = -Math.PI / 2.4;
      M(sphG(0.03), gl, -0.13, 0.22, 0, gun, false);
      v.muzzle = 0.52;
    } else {
      var b2 = M(cylG(0.036, 0.045, 0.5, 8), std('steelLight'), 0.24, 0, 0, barrel); b2.rotation.z = Math.PI / 2;
      M(cylG(0.06, 0.06, 0.07, 8), body, 0.48, 0, 0, barrel).rotation.z = Math.PI / 2;
      M(boxG(0.08, 0.05, 0.05), gl, 0.02, 0.12, 0, gun, false);
      v.muzzle = 0.52;
    }
    v.aimYaw = 0; v.recoil = 0; v.height = 0.5;
  }
  function buildSandbox(v, base, level) {
    var col = 0xb98cff, gl = ownGlow(col, 1.9), core = ownGlow(0xe2d0ff, 2.4);
    v.glows.push(gl); v.glows.push(core);
    var s = level === 2 ? 0.6 : 0.5, y0 = 0.1;
    M(boxG(0.74, 0.08, 0.74), std('dark'), 0, 0.04, 0, base);
    M(boxG(0.5, 0.03, 0.5), gl, 0, 0.085, 0, base, false);
    var cube = Grp(base, 0, y0 + s / 2, 0); v.cube = cube;
    var fm = ownGlass(col, 0.16, 1.2); v.glassMat = fm; v.glows.push(fm);
    M(boxG(s, s, s), fm, 0, 0, 0, cube, false);
    var t = 0.022, e = s / 2;
    [[-e, -e], [e, -e], [-e, e], [e, e]].forEach(function (p) { M(boxG(t, s, t), gl, p[0], 0, p[1], cube, false); M(boxG(s, t, t), gl, 0, p[0], p[1], cube, false); M(boxG(t, t, s), gl, p[0], p[1], 0, cube, false); });
    v.core = M(octG(0.11), core, 0, 0, 0, cube, false);
    v.scan = Grp(cube);
    M(boxG(s * 0.92, 0.012, s * 0.92), ownGlass(0xd9c2ff, 0.5, 2.0), 0, 0, 0, v.scan, false);
    if (level === 2) {
      var outer = Grp(cube); outer.rotation.y = Math.PI / 4;
      var s2 = s + 0.16, e2 = s2 / 2;
      [[-e2, -e2], [e2, -e2], [-e2, e2], [e2, e2]].forEach(function (p) { M(boxG(t, s2, t), gl, p[0], 0, p[1], outer, false); });
      v.outer = outer;
      v.scan2 = Grp(cube);
      M(boxG(s * 0.92, 0.012, s * 0.92), ownGlass(0xd9c2ff, 0.35, 2.0), 0, 0, 0, v.scan2, false);
    }
    v.cubeSize = s; v.height = y0 + s + 0.1;
  }
  function buildRepair(v, base, level) {
    var col = 0x5dff9c, gl = ownGlow(col, 2.0), body = own('white', { emissive: col, emissiveIntensity: 0.15 });
    v.mats.push(body); v.glows.push(gl);
    M(cylG(0.3, 0.36, 0.08, 8), std('dark'), 0, 0.04, 0, base);
    M(cylG(0.16, 0.22, 0.1, 8), std('steelLight'), 0, 0.13, 0, base);
    var float = Grp(base, 0, 0.5, 0); v.float = float;
    var cross = Grp(float); v.cross = cross;
    M(boxG(0.3, 0.09, 0.09), gl, 0, 0, 0, cross, false);
    M(boxG(0.09, 0.3, 0.09), gl, 0, 0, 0, cross, false);
    M(boxG(0.34, 0.05, 0.12), body, 0, 0, 0, cross);
    M(boxG(0.12, 0.34, 0.05), body, 0, 0, 0, cross);
    v.rings = [];
    var r1 = M(torG(0.27, 0.014, 6, 28), std('steelLight'), 0, 0, 0, float); v.rings.push(r1);
    var r2 = M(torG(0.27, 0.014, 6, 28), std('steelLight'), 0, 0, 0, float); r2.rotation.x = Math.PI / 2; v.rings.push(r2);
    if (level === 2) {
      var r3 = M(torG(0.33, 0.014, 6, 28), gl, 0, 0, 0, float, false); r3.rotation.x = Math.PI / 2; v.rings.push(r3);
      var halo = M(torG(0.2, 0.018, 6, 24), gl, 0, 0.32, 0, float, false); halo.rotation.x = Math.PI / 2; v.halo = halo;
      v.cross.scale.setScalar(1.2);
    }
    var thr = M(coneG(0.1, 0.16, 8), ownGlass(col, 0.5, 1.5), 0, -0.2, 0, float, false); thr.rotation.x = Math.PI; v.thr = thr; v.glows.push(thr.material);
    v.height = 0.95;
  }

  var UPD = {
    firewall: function (v, dt, s) {
      var a = pulse(s.atk, 0.35), h = pulse(s.hit, 0.3), k = 0.3 + 0.08 * Math.sin(v.t * 9) + a * 0.7 + h * 0.5;
      v.wallMat.opacity = Math.min(1, k);
      getScanTex().offset.y = v.t * 0.6;
      var sc = 1 + a * 0.12 + h * 0.08;
      v.root.scale.set(1, sc, 1);
    },
    honeypot: function (v, dt, s) {
      var a = pulse(s.atk, 0.5), h = pulse(s.hit, 0.25);
      v.root.scale.setScalar(1 + h * 0.1);
      if (v.core) {
        v.core.rotation.y += dt * 3; v.core.scale.setScalar(1 + 0.25 * Math.sin(v.t * 6) + a * 0.6);
        v.spikes.forEach(function (sp, i) { sp.scale.setScalar(1 + 0.25 * Math.sin(v.t * 5 + i)); });
      } else {
        v.liq.scale.set(1 + 0.06 * Math.sin(v.t * 3), 1 + 0.1 * Math.sin(v.t * 2.2) + a * 0.3, 1 + 0.06 * Math.sin(v.t * 3));
        v.led.visible = (v.t % 0.8) < 0.4;
        if (v.mirrors) v.mirrors.forEach(function (m, i) { m.rotation.z = 0.12 * Math.sin(v.t * 2 + i * 2); });
      }
      var w = (v.t * 0.7) % 1;
      v.wave.scale.setScalar(0.4 + w * 2.2); v.wave.material.opacity = s.luring ? (1 - w) * 0.8 : 0;
    },
    gate: function (v, dt, s) {
      v.close = Math.min(1, v.close + dt * 2.2);
      var e = 1 - Math.pow(1 - v.close, 3), h = pulse(s.hit, 0.25);
      v.arms.forEach(function (a) { a.piv.rotation.y = a.side * (1 - e) * 1.35; });
      v.root.scale.setScalar(1 + h * 0.08);
    },
    interceptor: function (v, dt, s) {
      // 朝向：底座固定，炮塔在扇区内转向目标
      var want = s.hasTarget ? TD.angDiff(s.facing, s.aim) : 0;
      want = TD.clamp(want, -1.3, 1.3);
      v.aimYaw += (want - v.aimYaw) * Math.min(1, dt * 12);
      v.yaw.rotation.y = -s.facing;
      v.gun.rotation.y = -v.aimYaw;
      var a = pulse(s.atk, 0.22);
      v.barrel.position.x = 0.12 - a * 0.11;
      v.gun.rotation.z = a * 0.08;
      v.root.scale.setScalar(1 + pulse(s.hit, 0.2) * 0.08);
    },
    sandbox: function (v, dt, s) {
      var a = pulse(s.atk, 0.5), h = pulse(s.hit, 0.25);
      v.core.rotation.y += dt * 2.2; v.core.rotation.x += dt * 1.1;
      v.core.scale.setScalar(1 + a * 0.9 + 0.12 * Math.sin(v.t * 4));
      var y = Math.sin(v.t * 2.4) * (v.cubeSize * 0.42);
      v.scan.position.y = y;
      if (v.scan2) { v.scan2.position.y = -y; v.outer.rotation.y += dt * 0.8; }
      v.cube.scale.setScalar(1 + a * 0.1 + h * 0.06);
      v.glassMat.opacity = 0.14 + a * 0.3;
    },
    repair: function (v, dt, s) {
      var a = pulse(s.atk, 0.6), h = pulse(s.hit, 0.25);
      v.float.position.y = 0.5 + 0.05 * Math.sin(v.t * 2.2);
      v.cross.rotation.y += dt * 1.6;
      v.rings[0].rotation.y += dt * 2.4; v.rings[0].rotation.x += dt * 0.7;
      v.rings[1].rotation.z += dt * 2.0; v.rings[1].rotation.y += dt * 0.9;
      if (v.rings[2]) v.rings[2].rotation.z -= dt * 3;
      if (v.halo) v.halo.scale.setScalar(1 + 0.15 * Math.sin(v.t * 3) + a * 0.4);
      v.thr.scale.set(1 + 0.2 * Math.sin(v.t * 20), 1 + a * 0.8 + 0.3 * Math.sin(v.t * 17), 1 + 0.2 * Math.sin(v.t * 20));
      v.root.scale.setScalar(1 + h * 0.1);
    }
  };

  /* 应急隔离器（道具，插在节点上） */
  Models.isolator = function () {
    var root = new THREE.Group(), v = { root: root, t: 0 };
    var body = own('steel', { emissive: 0xff5a4a, emissiveIntensity: 0.2 }), gl = ownGlow(0xff5a4a, 2.4);
    v.mats.push(body); v.glows.push(gl);
    M(boxG(0.34, 0.12, 0.34), body, 0, 0.2, 0, root);
    M(boxG(0.06, 0.3, 0.06), std('steelLight'), -0.14, 0.34, 0, root);
    M(boxG(0.06, 0.3, 0.06), std('steelLight'), 0.14, 0.34, 0, root);
    var lamp = M(sphG(0.05), gl, 0, 0.3, 0, root, false); v.lamp = lamp;
    M(torG(0.22, 0.015, 6, 20), gl, 0, 0.27, 0, root, false).rotation.x = Math.PI / 2;
    v.update = function (dt) { v.t += dt; lamp.visible = (v.t % 0.6) < 0.35; root.rotation.y = Math.sin(v.t * 1.5) * 0.1; };
    v.height = 0.55;
    return v;
  };

  /* ───────────── 敌人 ───────────── */
  Models.enemy = function (type) {
    var root = new THREE.Group(), body = Grp(root);
    var v = { root: root, body: body, type: type, mats: [], glows: [], t: Math.random() * 10, flash: 0, open: 0, phase: 1, dieT: -1, parts: [] };
    if (type === 'worm') buildWorm(v, body);
    else if (type === 'flood') buildFlood(v, body);
    else if (type === 'trojan') buildTrojan(v, body);
    else if (type === 'ransom') buildRansom(v, body);
    else if (type === 'hotspot') buildHotspot(v, body);
    else if (type === 'packer') buildPacker(v, body);
    else if (type === 'wankui') buildWankui(v, body);
    else if (type === 'shenlou') buildShenlou(v, body);
    else if (type === 'zheying') buildZheying(v, body);
    root.traverse(function (o) { if (o.isMesh && o.castShadow) v.parts.push(o); });
    v.update = function (dt, s) { v.t += dt; EUPD[type](v, dt, s); };
    return v;
  };
  function flashMats(v, amt) {
    for (var i = 0; i < v.mats.length; i++) { var m = v.mats[i]; m.emissiveIntensity = (m.userData.e0 || 0) + amt * 2.2; }
  }
  function reg(v, m) { m.userData.e0 = m.emissiveIntensity; v.mats.push(m); return m; }

  function buildWorm(v, b) {
    var skin = reg(v, own('steel', { color: 0xb02848, emissive: 0xff2f55, emissiveIntensity: 0.22, roughness: 0.45 }));
    var eye = ownGlow(0xffe066, 2.4); v.glows.push(eye);
    v.segs = [];
    for (var i = 0; i < 5; i++) {
      var r = 0.135 - i * 0.017;
      var s = M(sphG(r, 8, 6), skin, -i * 0.115, r, 0, b, i < 2);
      if (i > 0) { var ring = M(torG(r * 0.75, 0.012, 4, 10), eye, 0, 0, 0, s, false); ring.rotation.y = Math.PI / 2; }
      v.segs.push(s);
    }
    var head = v.segs[0];
    v.jawL = M(coneG(0.03, 0.13, 5), eye, 0.12, 0.02, 0.06, head, false); v.jawL.rotation.z = -Math.PI / 2;
    v.jawR = M(coneG(0.03, 0.13, 5), eye, 0.12, 0.02, -0.06, head, false); v.jawR.rotation.z = -Math.PI / 2;
    M(sphG(0.028, 6, 5), eye, 0.07, 0.1, 0.07, head, false);
    M(sphG(0.028, 6, 5), eye, 0.07, 0.1, -0.07, head, false);
  }
  function buildFlood(v, b) {
    var core = reg(v, own('steel', { color: 0xd0661c, emissive: 0xff8a2a, emissiveIntensity: 0.5, roughness: 0.35 }));
    v.core = M(icoG(0.15, 0), core, 0, 0.24, 0, b);
    var n = 12, mat = reg(v, own('steel', { color: 0xffa040, emissive: 0xff7a1a, emissiveIntensity: 0.35, roughness: 0.4 }));
    v.swarm = new THREE.InstancedMesh(boxG(0.085, 0.085, 0.085), mat, n);
    v.swarm.castShadow = true; b.add(v.swarm);
    v.n = n; v.dummy = new THREE.Object3D();
    var gl = ownGlow(0xffd08a, 2.2); v.glows.push(gl);
    M(torG(0.2, 0.012, 5, 18), gl, 0, 0.24, 0, b, false).rotation.x = Math.PI / 2;
  }
  function buildTrojan(v, b) {
    var shell = reg(v, own('steel', { color: 0x2fbf9a, emissive: 0x2fffb0, emissiveIntensity: 0.18, roughness: 0.3, metalness: 0.5 }));
    var stripe = ownGlow(0xeafff6, 1.6); v.glows.push(stripe);
    v.halfL = Grp(b, 0, 0.17, 0.07); v.halfR = Grp(b, 0, 0.17, -0.07);
    M(boxG(0.34, 0.2, 0.13), shell, 0, 0, -0.07, v.halfL);
    M(boxG(0.34, 0.2, 0.13), shell, 0, 0, 0.07, v.halfR);
    M(boxG(0.36, 0.05, 0.14), stripe, 0, 0.05, -0.07, v.halfL, false);
    M(boxG(0.36, 0.05, 0.14), stripe, 0, 0.05, 0.07, v.halfR, false);
    M(boxG(0.1, 0.03, 0.1), ownGlow(0x7dffb0, 2.2), 0.05, 0.115, 0, b, false);
    var inner = Grp(b, 0, 0.17, 0); v.inner = inner; inner.scale.setScalar(0.01);
    var core = reg(v, own('obsidian', { emissive: 0xff3040, emissiveIntensity: 0.9 }));
    v.core = M(octG(0.11), core, 0, 0, 0, inner);
    var leg = std('steelLight'); v.legs = [];
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * Math.PI * 2 + Math.PI / 4;
      var l = M(boxG(0.22, 0.025, 0.025), leg, Math.cos(a) * 0.12, -0.02, Math.sin(a) * 0.12, inner, false);
      l.rotation.y = -a; l.rotation.z = -0.5; v.legs.push(l);
    }
    M(sphG(0.03, 6, 5), ownGlow(0xff5050, 2.6), 0.09, 0.03, 0, inner, false);
    v.glows.push(inner.children[inner.children.length - 1].material);
  }
  function buildRansom(v, b) {
    var body = reg(v, own('steel', { color: 0x5a1fb0, emissive: 0xff4fd8, emissiveIntensity: 0.35, roughness: 0.3 }));
    var gl = ownGlow(0xff7ae6, 2.2); v.glows.push(gl);
    var main = Grp(b, 0, 0.2, 0); v.main = main;
    M(boxG(0.26, 0.22, 0.2), body, 0, 0, 0, main);
    var sh = M(torG(0.085, 0.026, 6, 14, Math.PI), std('steelLight'), 0, 0.11, 0, main); sh.rotation.y = Math.PI / 2;
    M(boxG(0.02, 0.08, 0.04), gl, 0.135, 0.0, 0, main, false);
    M(sphG(0.03, 6, 5), gl, 0.135, 0.035, 0, main, false);
    v.ring = Grp(main);
    var rt = M(torG(0.25, 0.01, 5, 24), gl, 0, 0, 0, v.ring, false); rt.rotation.x = Math.PI / 2;
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; M(boxG(0.04, 0.03, 0.02), gl, Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25, v.ring, false); }
    v.arms = [];
    for (var s = -1; s <= 1; s += 2) {
      var arm = Grp(main, 0.05, 0.02, s * 0.2);
      M(boxG(0.16, 0.04, 0.04), std('steelLight'), 0.06, 0, 0, arm);
      M(octG(0.04), gl, 0.16, 0, 0, arm, false);
      v.arms.push(arm);
    }
  }
  function buildHotspot(v, b) {
    var body = reg(v, own('steel', { color: 0x9fc4d8, emissive: 0x7fd8ff, emissiveIntensity: 0.3, roughness: 0.25, metalness: 0.8 }));
    var gl = ownGlow(0x9fe8ff, 2.3); v.glows.push(gl);
    var hov = Grp(b, 0, 0, 0); v.hov = hov;
    M(cylG(0.2, 0.25, 0.06, 12), body, 0, 0, 0, hov);
    M(sphG(0.14, 10, 6, Math.PI / 2), ownGlass(0x7fd8ff, 0.55, 1.3), 0, 0.03, 0, hov, false);
    M(cylG(0.012, 0.012, 0.18, 5), std('steelLight'), 0, 0.2, 0, hov);
    v.tip = M(sphG(0.03, 6, 5), gl, 0, 0.3, 0, hov, false);
    v.arcs = [];
    for (var i = 0; i < 3; i++) { var a = M(torG(0.12 + i * 0.09, 0.01, 4, 14, 2.3), ownGlass(0x9fe8ff, 0.8, 1.6), 0, 0.1, 0, hov, false); a.rotation.x = Math.PI / 2; a.rotation.z = -1.15 + Math.PI / 2; v.arcs.push(a); }
    M(torG(0.26, 0.012, 4, 20), gl, 0, -0.01, 0, hov, false).rotation.x = Math.PI / 2;
  }
  function buildPacker(v, b) {
    var shell = reg(v, own('gold', { emissive: 0xffc040, emissiveIntensity: 0.18 }));
    var gl = ownGlow(0xffe08a, 2.2); v.glows.push(gl);
    M(sphG(0.25, 10, 6, Math.PI / 2), shell, 0, 0.12, 0, b);
    M(cylG(0.27, 0.27, 0.04, 12), std('steel'), 0, 0.12, 0, b);
    v.core = M(sphG(0.1, 8, 6), gl, 0, 0.1, 0, b, false);
    v.plates = [];
    for (var i = 0; i < 3; i++) {
      var p = Grp(b, 0, 0.26, 0);
      var pl = M(cylG(0.12, 0.12, 0.025, 6), std('steelLight', { metalness: 1, roughness: 0.08, emissive: 0xffe08a, emissiveIntensity: 0.4 }), 0.34, 0, 0, p);
      pl.rotation.z = Math.PI / 2;
      M(torG(0.12, 0.01, 4, 6), gl, 0.355, 0, 0, p, false).rotation.y = Math.PI / 2;
      v.plates.push(p);
    }
  }
  function buildWankui(v, b) {
    var body = reg(v, own('obsidian', { color: 0x3a0d16, emissive: 0xff2a3a, emissiveIntensity: 0.35, roughness: 0.3 }));
    var gl = ownGlow(0xff5a4a, 2.4); v.glows.push(gl);
    var torso = Grp(b, 0, 0, 0); v.torso = torso;
    M(cylG(0.16, 0.42, 0.9, 8), body, 0, 0.6, 0, torso);
    M(cylG(0.5, 0.3, 0.16, 8), std('dark'), 0, 0.1, 0, torso);
    v.head = M(octG(0.2), body, 0, 1.22, 0, torso);
    v.eye = M(sphG(0.06, 8, 6), gl, 0.14, 1.24, 0, torso, false);
    M(torG(0.36, 0.02, 6, 20), gl, 0, 0.2, 0, torso, false).rotation.x = Math.PI / 2;
    v.arms = []; v.puppets = []; v.strings = [];
    for (var i = 0; i < 6; i++) {
      var arm = Grp(torso, 0, 0.95, 0);
      M(boxG(0.55, 0.05, 0.05), std('steelLight'), 0.27, 0, 0, arm);
      M(sphG(0.05, 6, 5), gl, 0.55, 0, 0, arm, false);
      v.arms.push(arm);
      var pup = Grp(b, 0, 0.3, 0);
      M(boxG(0.1, 0.16, 0.07), body, 0, 0, 0, pup);
      M(sphG(0.055, 6, 5), body, 0, 0.13, 0, pup);
      M(sphG(0.02, 5, 4), gl, 0.05, 0.14, 0, pup, false);
      v.puppets.push(pup);
      var str = M(cylG(0.005, 0.005, 1, 4), ownGlass(0xff8a7a, 0.55, 1.5), 0, 0.6, 0, b, false); v.strings.push(str);
    }
    v.height = 1.6;
  }
  function buildShenlou(v, b) {
    var body = reg(v, own('obsidian', { color: 0x1a1440, emissive: 0x8a6cff, emissiveIntensity: 0.7, roughness: 0.1, metalness: 0.9 }));
    var gl = ownGlow(0xb9a8ff, 2.4); v.glows.push(gl);
    var hov = Grp(b, 0, 0.85, 0); v.hov = hov;
    v.crystal = M(octG(0.36), body, 0, 0, 0, hov); v.crystal.scale.set(0.8, 1.5, 0.8);
    M(octG(0.14), gl, 0, 0, 0, hov, false);
    v.shells = [];
    var sm = ownGlass(0x9f8cff, 0.55, 1.5); v.glows.push(sm); v.shellMat = sm;
    for (var i = 0; i < 3; i++) {
      var sh = M(icoG(0.5 + i * 0.16, 0), i === 2 ? sm : new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9f8cff).multiplyScalar(1.6), wireframe: true, transparent: true, opacity: 0.8 }), 0, 0, 0, hov, false);
      v.shells.push(sh);
    }
    v.spikes = [];
    for (var k = 0; k < 4; k++) { var a = k / 4 * Math.PI * 2; var sp = M(coneG(0.05, 0.5, 5), std('steelLight'), Math.cos(a) * 0.42, -0.5, Math.sin(a) * 0.42, hov); sp.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4); v.spikes.push(sp); }
    v.ring = M(torG(0.7, 0.02, 6, 32), gl, 0, 0.85, 0, b, false); v.ring.rotation.x = Math.PI / 2;
    v.height = 1.7;
  }
  function buildZheying(v, b) {
    var body = reg(v, own('obsidian', { color: 0x0c0c14, emissive: 0x7a3cff, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.9, transparent: true, opacity: 1 }));
    var gl = ownGlow(0xc08cff, 2.4); v.glows.push(gl);
    var hov = Grp(b, 0, 0.7, 0); v.hov = hov;
    var hull = M(coneG(0.3, 1.0, 4), body, 0.1, 0, 0, hov); hull.rotation.z = -Math.PI / 2; hull.scale.set(1, 1, 0.55);
    M(coneG(0.2, 0.5, 4), body, -0.45, 0.05, 0, hov).rotation.z = Math.PI / 2;
    v.mask = M(boxG(0.06, 0.2, 0.3), std('steelLight'), 0.36, 0.05, 0, hov);
    v.eyes = M(boxG(0.02, 0.03, 0.22), gl, 0.395, 0.08, 0, hov, false);
    v.crown = [];
    for (var i = 0; i < 3; i++) { var c = M(coneG(0.045, 0.32, 4), gl, 0.12 - i * 0.16, 0.26 + (i === 1 ? 0.08 : 0), 0, hov, false); c.scale.setScalar(0.01); v.crown.push(c); }
    v.scythes = [];
    for (var s = -1; s <= 1; s += 2) {
      var sc = Grp(hov, 0.1, -0.05, s * 0.26);
      M(boxG(0.6, 0.04, 0.05), std('steelLight'), -0.1, 0, 0, sc);
      var bl = M(coneG(0.07, 0.6, 4), body, 0.3, -0.06, 0, sc); bl.rotation.z = -Math.PI / 2 - 0.5; bl.scale.set(1, 1, 0.3);
      v.scythes.push({ g: sc, side: s });
    }
    v.aura = M(torG(0.62, 0.02, 6, 32), gl, 0, 0.12, 0, b, false); v.aura.rotation.x = Math.PI / 2;
    v.skin = body; v.height = 1.5; // 注意：v.body 必须保持为模型根节点下的 Group
  }

  var EUPD = {
    worm: function (v, dt, s) {
      var mv = s.moving ? 1 : 0.25, lunge = pulse(s.atk, 0.3), amp = 0.045 * mv + lunge * 0.05;
      for (var i = 0; i < v.segs.length; i++) {
        var sg = v.segs[i];
        sg.position.z = Math.sin(v.t * 9 - i * 1.0) * amp;
        sg.position.y = sg.geometry.parameters.radius + Math.abs(Math.sin(v.t * 9 - i * 1.0)) * 0.03 * mv;
        sg.position.x = -i * 0.115 + (i === 0 ? lunge * 0.13 : 0);
      }
      v.jawL.rotation.y = 0.3 + lunge * 0.5 + 0.1 * Math.sin(v.t * 14); v.jawR.rotation.y = -0.3 - lunge * 0.5 - 0.1 * Math.sin(v.t * 14);
      flashMats(v, pulse(s.hit, 0.18));
    },
    flood: function (v, dt, s) {
      var lunge = pulse(s.atk, 0.4), c = 1 - lunge * 0.35, d = v.dummy;
      v.core.position.x = lunge * 0.18; v.core.rotation.x += dt * 1.5; v.core.rotation.y += dt * 1.1;
      v.core.scale.setScalar(1 + 0.12 * Math.sin(v.t * 5) + lunge * 0.3);
      for (var i = 0; i < v.n; i++) {
        var a = v.t * (1.6 + (i % 3) * 0.5) + i * 2.1, r = (0.22 + (i % 4) * 0.035) * c;
        d.position.set(Math.cos(a) * r + lunge * 0.1, 0.22 + Math.sin(a * 1.7 + i) * 0.11, Math.sin(a) * r);
        d.rotation.set(a, a * 0.7, 0); d.updateMatrix(); v.swarm.setMatrixAt(i, d.matrix);
      }
      v.swarm.instanceMatrix.needsUpdate = true;
      flashMats(v, pulse(s.hit, 0.18));
    },
    trojan: function (v, dt, s) {
      var tgt = s.revealed ? 1 : 0;
      v.open += (tgt - v.open) * Math.min(1, dt * 7);
      var o = v.open;
      v.halfL.rotation.x = -o * 0.95; v.halfR.rotation.x = o * 0.95;
      v.halfL.position.z = 0.07 + o * 0.07; v.halfR.position.z = -0.07 - o * 0.07;
      v.inner.scale.setScalar(Math.max(0.01, o));
      v.inner.position.y = 0.17 + o * 0.08;
      v.core.rotation.y += dt * 4;
      for (var i = 0; i < 4; i++) v.legs[i].rotation.z = -0.5 + Math.sin(v.t * 12 + i * 1.6) * 0.35 * o;
      v.body.position.y = Math.abs(Math.sin(v.t * 6)) * 0.02;
      flashMats(v, pulse(s.hit, 0.18));
    },
    ransom: function (v, dt, s) {
      var a = pulse(s.atk, 0.45);
      v.main.position.y = 0.2 + Math.sin(v.t * 4) * 0.02;
      v.main.rotation.z = Math.sin(v.t * 4) * 0.08;
      v.ring.rotation.y += dt * 2.5;
      v.arms.forEach(function (arm, i) { arm.rotation.y = (i ? -1 : 1) * (0.2 + 0.15 * Math.sin(v.t * 3)) * (1 - a); arm.position.x = 0.05 + a * 0.16; });
      v.main.rotation.y = a * 0.0;
      flashMats(v, pulse(s.hit, 0.18));
    },
    hotspot: function (v, dt, s) {
      v.hov.position.y = Math.sin(v.t * 3.2) * 0.06;
      v.hov.rotation.z = Math.sin(v.t * 2.1) * 0.12; v.hov.rotation.x = Math.cos(v.t * 1.7) * 0.1;
      v.hov.rotation.y += dt * 1.4;
      for (var i = 0; i < 3; i++) { var k = ((v.t * 1.6 + i * 0.33) % 1); v.arcs[i].scale.setScalar(0.6 + k * 0.9); v.arcs[i].material.opacity = (1 - k) * 0.9; }
      v.tip.visible = (v.t % 0.5) < 0.3;
      flashMats(v, pulse(s.hit, 0.18));
    },
    packer: function (v, dt, s) {
      var a = pulse(s.atk, 0.6);
      v.body.position.y = Math.sin(v.t * 3) * 0.015;
      v.core.scale.setScalar(1 + 0.2 * Math.sin(v.t * 6) + a * 0.8);
      for (var i = 0; i < 3; i++) { var p = v.plates[i]; p.rotation.y = v.t * 2.2 + i * Math.PI * 2 / 3; p.position.y = 0.26 + Math.sin(v.t * 3 + i * 2) * 0.04; p.scale.setScalar(1 + a * 0.5); }
      flashMats(v, pulse(s.hit, 0.18));
    },
    wankui: function (v, dt, s) {
      var a = pulse(s.atk, 0.6), p2 = v.phase >= 2 ? 1 : 0;
      v.torso.position.y = 0.08 + Math.sin(v.t * 1.6) * 0.05;
      v.torso.rotation.z = Math.sin(v.t * 1.1) * 0.05;
      v.head.rotation.y += dt * (1 + p2 * 2);
      v.eye.scale.setScalar(1 + 0.3 * Math.sin(v.t * 6) + p2 * 0.5);
      var n = p2 ? 6 : 4;
      for (var i = 0; i < 6; i++) {
        var arm = v.arms[i], pup = v.puppets[i], str = v.strings[i];
        var on = i < n;
        arm.visible = pup.visible = str.visible = on;
        if (!on) continue;
        var ang = v.t * (0.7 + p2 * 0.5) + i * Math.PI * 2 / n;
        arm.rotation.set(0, -ang, 0.35 + 0.25 * Math.sin(v.t * 2 + i) + a * 0.4);
        var pr = 0.62 + 0.08 * Math.sin(v.t * 2.3 + i * 1.7), py = 0.2 + 0.14 * Math.sin(v.t * 3.1 + i * 2.1);
        pup.position.set(Math.cos(ang) * pr, py, Math.sin(ang) * pr);
        pup.rotation.y = -ang + Math.sin(v.t * 5 + i) * 0.5;
        // 提线：从手臂末端到傀儡
        var ax = Math.cos(ang) * 0.55 * Math.cos(arm.rotation.z), ay = 0.95 + v.torso.position.y + 0.55 * Math.sin(arm.rotation.z), az = Math.sin(ang) * 0.55 * Math.cos(arm.rotation.z);
        var dx = pup.position.x - ax, dy = pup.position.y + 0.16 - ay, dz = pup.position.z - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        str.position.set((ax + pup.position.x) / 2, (ay + pup.position.y + 0.16) / 2, (az + pup.position.z) / 2);
        str.scale.set(1, len, 1);
        str.lookAt(pup.position.x, pup.position.y + 0.16, pup.position.z); str.rotateX(Math.PI / 2);
      }
      v.mats[0].emissiveIntensity = (v.mats[0].userData.e0 || 0) + p2 * 0.5 + pulse(s.hit, 0.2) * 2;
    },
    shenlou: function (v, dt, s) {
      var a = pulse(s.atk, 0.7), p2 = v.phase >= 2 ? 1 : 0;
      v.hov.position.y = 0.85 + Math.sin(v.t * 1.4) * 0.08;
      v.crystal.rotation.y += dt * (0.8 + p2 * 1.6);
      for (var i = 0; i < 3; i++) { var sh = v.shells[i]; sh.rotation.x += dt * (0.5 + i * 0.35) * (1 + p2); sh.rotation.y -= dt * (0.7 + i * 0.2) * (1 + p2 * 1.5); sh.scale.setScalar(1 + a * 0.25 + 0.04 * Math.sin(v.t * 3 + i)); }
      v.shellMat.opacity = 0.35 + 0.2 * Math.sin(v.t * 5) + p2 * 0.2;
      v.ring.rotation.z += dt * (0.6 + p2);
      v.ring.scale.setScalar(1 + 0.08 * Math.sin(v.t * 2) + a * 0.5);
      v.mats[0].emissiveIntensity = (v.mats[0].userData.e0 || 0) + p2 * 0.6 + pulse(s.hit, 0.2) * 1.6;
      v.mats[0].emissive.setHex(p2 ? 0xff5aa8 : 0x8a6cff);
    },
    zheying: function (v, dt, s) {
      var a = pulse(s.atk, 0.6), ph = v.phase;
      v.hov.position.y = 0.7 + Math.sin(v.t * 1.8) * 0.06;
      v.hov.rotation.z = Math.sin(v.t * 1.2) * 0.08 - a * 0.25;
      var want = ph === 1 ? 0.32 : 1;
      v.skin.opacity += (want - v.skin.opacity) * Math.min(1, dt * 3);
      v.skin.emissive.setHex(ph === 3 ? 0xff3030 : (ph === 2 ? 0xb04cff : 0x4a3cff));
      v.skin.emissiveIntensity = (v.skin.userData.e0 || 0) + (ph - 1) * 0.45 + pulse(s.hit, 0.2) * 1.5;
      for (var i = 0; i < 3; i++) { var cs = ph >= 2 ? 1 : 0.01; v.crown[i].scale.lerp(new THREE.Vector3(cs, cs, cs), Math.min(1, dt * 4)); }
      v.scythes.forEach(function (sc) {
        var open = ph === 3 ? 1 : (ph === 2 ? 0.45 : 0.1);
        sc.g.rotation.y += (sc.side * (1 - open) * 1.2 - sc.g.rotation.y) * Math.min(1, dt * 4);
        sc.g.rotation.z = Math.sin(v.t * 2 + sc.side) * 0.1 - a * 0.6;
      });
      var k = ph === 3 ? 1.16 : (ph === 2 ? 1.06 : 0.96);
      v.hov.scale.lerp(new THREE.Vector3(k, k, k), Math.min(1, dt * 3));
      v.aura.rotation.z += dt * (1 + ph);
      v.aura.visible = ph >= 2;
      v.aura.scale.setScalar(1 + 0.06 * Math.sin(v.t * 4) + a * 0.4);
      v.eyes.scale.set(1, ph === 1 ? 0.5 : 1.4, 1);
    }
  };

  /* 退场动画：部件飞散、缩小 */
  Models.shatter = function (v, k, seed) {
    // k: 0→1
    for (var i = 0; i < v.parts.length; i++) {
      var p = v.parts[i];
      if (p.userData.p0 == null) { p.userData.p0 = p.position.clone(); p.userData.r0 = p.rotation.clone(); p.userData.v = new THREE.Vector3(Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453 % 1, Math.sin(seed * 39.3 + i * 11.1) * 12345.6 % 1, Math.sin(seed * 73.1 + i * 47.7) * 24634.6 % 1); }
      var d = p.userData.v, e = k * k;
      p.position.set(p.userData.p0.x + d.x * e * 0.9, p.userData.p0.y + Math.abs(d.y) * e * 0.9 + e * 0.3, p.userData.p0.z + d.z * e * 0.9);
      p.rotation.set(p.userData.r0.x + e * 5 * d.x, p.userData.r0.y + e * 5 * d.z, p.userData.r0.z + e * 4 * d.y);
      p.scale.setScalar(Math.max(0.001, 1 - k * 0.9));
    }
  };

  TD.Models = Models;
  TD.ModelUtil = { std: std, glow: glow, glass: glass, ownGlow: ownGlow, ownGlass: ownGlass, boxG: boxG, cylG: cylG, sphG: sphG, torG: torG, coneG: coneG, octG: octG, icoG: icoG, latheG: latheG, M: M, Grp: Grp, rot: rot, getScanTex: getScanTex };
})(window);
