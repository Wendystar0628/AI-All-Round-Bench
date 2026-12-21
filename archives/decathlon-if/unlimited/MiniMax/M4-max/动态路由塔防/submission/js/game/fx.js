/* 动态路由塔防 · 特效：粒子、扩散环、光束、弹道 */
(function (g) {
  'use strict';
  var TD = g.TD, THREE = g.THREE;
  var MAXP = 3500;

  function FX(scene) {
    this.scene = scene;
    // ── 粒子 ──
    var geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.col = new Float32Array(MAXP * 3);
    this.size = new Float32Array(MAXP); this.alpha = new Float32Array(MAXP);
    this.vel = new Float32Array(MAXP * 3); this.life = new Float32Array(MAXP); this.maxLife = new Float32Array(MAXP);
    this.grav = new Float32Array(MAXP); this.size0 = new Float32Array(MAXP); this.drag = new Float32Array(MAXP);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    this.pmat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uScale;\n' +
        'void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA;\n' +
        'void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a); }',
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
    });
    this.points = new THREE.Points(geo, this.pmat);
    this.points.frustumCulled = false; this.points.renderOrder = 50;
    scene.add(this.points);
    this.cursor = 0; this.tmpC = new THREE.Color();

    // ── 扩散环 ──
    this.rings = [];
    var rg = new THREE.RingGeometry(0.9, 1.0, 56);
    for (var i = 0; i < 48; i++) {
      var m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 40; scene.add(m);
      this.rings.push({ m: m, t: 0, life: 0, r0: 0, r1: 1, op: 1 });
    }
    // ── 光束 ──
    this.beams = [];
    var bg = new THREE.BoxGeometry(1, 1, 1);
    for (var k = 0; k < 48; k++) {
      var bm = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      bm.visible = false; bm.renderOrder = 41; scene.add(bm);
      this.beams.push({ m: bm, t: 0, life: 0, w: 0.05, op: 1 });
    }
    // ── 弹道 ──
    this.bolts = [];
    var blg = new THREE.BoxGeometry(1, 1, 1);
    for (var j = 0; j < 64; j++) {
      var bl = new THREE.Mesh(blg, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      bl.visible = false; scene.add(bl);
      this.bolts.push({ m: bl, on: false, a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0, dur: 0.1, size: 0.05, len: 0.25, cb: null, trail: 0, trailCol: 0xffffff });
    }
    this.rng = TD.RNG(977);
  }

  FX.prototype.burst = function (x, y, z, o) {
    o = o || {};
    var n = o.n || 10, sp = o.speed == null ? 1.5 : o.speed, life = o.life || 0.5, size = o.size || 0.12, spread = o.spread == null ? 1 : o.spread;
    var c = this.tmpC.set(o.color == null ? 0xffffff : o.color), k = o.bright == null ? 1.6 : o.bright;
    var r = c.r * k, gg = c.g * k, b = c.b * k;
    for (var i = 0; i < n; i++) {
      var p = this.cursor; this.cursor = (this.cursor + 1) % MAXP;
      var a = this.rng() * Math.PI * 2, u = this.rng() * 2 - 1, s = Math.sqrt(1 - u * u), v = sp * (0.35 + this.rng() * 0.65);
      this.pos[p * 3] = x + (this.rng() - 0.5) * 0.1 * spread; this.pos[p * 3 + 1] = y + (this.rng() - 0.5) * 0.1 * spread; this.pos[p * 3 + 2] = z + (this.rng() - 0.5) * 0.1 * spread;
      this.vel[p * 3] = Math.cos(a) * s * v; this.vel[p * 3 + 1] = u * v * (o.flat ? 0.25 : 1) + (o.up || 0); this.vel[p * 3 + 2] = Math.sin(a) * s * v;
      this.col[p * 3] = r; this.col[p * 3 + 1] = gg; this.col[p * 3 + 2] = b;
      this.life[p] = this.maxLife[p] = life * (0.6 + this.rng() * 0.4);
      this.size0[p] = size * (0.6 + this.rng() * 0.6); this.grav[p] = o.gravity == null ? 2.5 : o.gravity; this.drag[p] = o.drag == null ? 1.5 : o.drag;
    }
  };
  FX.prototype.ring = function (x, y, z, o) {
    o = o || {};
    for (var i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      if (r.m.visible) continue;
      r.m.visible = true; r.t = 0; r.life = o.life || 0.5; r.r0 = o.r0 || 0.1; r.r1 = o.r1 || 1; r.op = o.opacity == null ? 1 : o.opacity;
      r.m.position.set(x, y, z); r.m.material.color.set(o.color == null ? 0xffffff : o.color).multiplyScalar(o.bright || 1.6);
      if (o.vertical) { r.m.rotation.set(0, o.yaw || 0, 0); } else r.m.rotation.set(-Math.PI / 2, 0, 0);
      return r;
    }
    return null;
  };
  FX.prototype.beam = function (ax, ay, az, bx, by, bz, o) {
    o = o || {};
    for (var i = 0; i < this.beams.length; i++) {
      var b = this.beams[i];
      if (b.m.visible) continue;
      var dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
      b.m.visible = true; b.t = 0; b.life = o.life || 0.18; b.w = o.width || 0.05; b.op = o.opacity == null ? 1 : o.opacity;
      b.m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      b.m.scale.set(len, b.w, b.w);
      b.m.lookAt(bx, by, bz);
      b.m.material.color.set(o.color == null ? 0xffffff : o.color).multiplyScalar(o.bright || 2);
      return b;
    }
    return null;
  };
  FX.prototype.bolt = function (ax, ay, az, bx, by, bz, o) {
    o = o || {};
    for (var i = 0; i < this.bolts.length; i++) {
      var b = this.bolts[i];
      if (b.on) continue;
      b.on = true; b.a.set(ax, ay, az); b.b.set(bx, by, bz); b.t = 0;
      var d = b.a.distanceTo(b.b);
      b.dur = Math.max(0.04, d / (o.speed || 18)); b.size = o.size || 0.05; b.len = o.len || 0.28; b.cb = o.onHit || null;
      b.m.material.color.set(o.color == null ? 0xffffff : o.color).multiplyScalar(o.bright || 2.4);
      b.m.visible = true; b.trail = o.trail || 0; b.trailCol = o.color == null ? 0xffffff : o.color;
      return b;
    }
    return null;
  };
  FX.prototype.update = function (dt, pixelScale) {
    this.pmat.uniforms.uScale.value = pixelScale;
    var i, p, n = 0;
    for (i = 0; i < MAXP; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      var k = this.life[i] / this.maxLife[i], dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 2] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02 && this.grav[i] > 0) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] *= -0.35; }
      this.alpha[i] = Math.min(1, k * 1.6); this.size[i] = this.size0[i] * (0.4 + 0.6 * k);
      n++;
    }
    var g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
    this.points.visible = n > 0;
    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      if (!r.m.visible) continue;
      r.t += dt;
      var q = r.t / r.life;
      if (q >= 1) { r.m.visible = false; continue; }
      var e = 1 - Math.pow(1 - q, 2.2);
      r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.m.material.opacity = r.op * (1 - q);
    }
    for (i = 0; i < this.beams.length; i++) {
      var b = this.beams[i];
      if (!b.m.visible) continue;
      b.t += dt;
      var qb = b.t / b.life;
      if (qb >= 1) { b.m.visible = false; continue; }
      b.m.material.opacity = b.op * (1 - qb);
      var s = b.m.scale; s.y = s.z = b.w * (1 - qb * 0.6);
    }
    for (i = 0; i < this.bolts.length; i++) {
      var bo = this.bolts[i];
      if (!bo.on) continue;
      bo.t += dt;
      var qo = Math.min(1, bo.t / bo.dur);
      bo.m.position.lerpVectors(bo.a, bo.b, qo);
      bo.m.lookAt(bo.b);
      bo.m.scale.set(bo.len, bo.size, bo.size);
      if (bo.trail && this.rng() < 0.8) this.burst(bo.m.position.x, bo.m.position.y, bo.m.position.z, { n: 1, color: bo.trailCol, speed: 0.2, life: 0.22, size: bo.size * 1.6, gravity: 0 });
      if (qo >= 1) {
        bo.on = false; bo.m.visible = false;
        if (bo.cb) bo.cb(bo.b.x, bo.b.y, bo.b.z);
      }
    }
  };
  FX.prototype.clear = function () {
    this.life.fill(0); this.alpha.fill(0); this.size.fill(0);
    this.rings.forEach(function (r) { r.m.visible = false; });
    this.beams.forEach(function (b) { b.m.visible = false; });
    this.bolts.forEach(function (b) { b.on = false; b.m.visible = false; });
  };

  TD.FX = FX;
})(window);
