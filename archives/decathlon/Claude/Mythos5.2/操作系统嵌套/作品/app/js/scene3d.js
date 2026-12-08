/* 三维显示设备：用 Three.js（WebGL2）按系统提交的场景资源与逐帧状态实时绘制。
   一个共享的 WebGL 渲染器给所有视图轮流取景，再拷贝进各视图的二维画布：同时打开的三维视图再多也不会超出 WebGL 上下文上限；
   上下文丢失后，画面由设备里保存的场景资源与状态重新建立。设备不推进任何状态。*/
(function (G) {
'use strict';
const NS = G.NS, THREE = G.THREE, PH = G.NOSPhys;
const M = NS.mapOf;
function hashSeed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash1(i, s) { let h = (i * 374761393 + s * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- 贴图配方（预先生成）
function canvasTex(w, h, fn, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]); return t; }
function noiseFill(g, w, h, base, amp, n) { g.fillStyle = base; g.fillRect(0, 0, w, h); const r = mulberry(hashSeed(base)); for (let i = 0; i < n; i++) { const v = (r() - 0.5) * amp; g.fillStyle = v > 0 ? 'rgba(255,255,255,' + v + ')' : 'rgba(0,0,0,' + (-v) + ')'; g.fillRect(r() * w, r() * h, 1 + r() * 4, 1 + r() * 4); } }
const TEXREC = {
  livery(g, w, h, t) {
    g.fillStyle = t.base; g.fillRect(0, 0, w, h);
    // 纵向（沿机身）渐变与高光带
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const sides = [0, w * 0.5, w]; // 右舷 u≈0，左舷 u≈0.5
    for (const cx of sides) {
      // 黄色斜向涂装带（沿机身方向）
      g.save(); g.translate(cx, 0); g.fillStyle = t.stripe; g.beginPath(); g.moveTo(-w * 0.075, h * 0.12); g.lineTo(w * 0.075, h * 0.12); g.lineTo(w * 0.075, h * 0.9); g.lineTo(-w * 0.075, h * 0.9); g.closePath(); g.fill();
      g.fillStyle = t.trim; g.fillRect(-w * 0.075, h * 0.12, w * 0.012, h * 0.78); g.fillRect(w * 0.063, h * 0.12, w * 0.012, h * 0.78); g.restore();
    }
    // 数字 24：贴图 u 绕机身、v 沿机身（画布向下指向机尾）。两舷的画布变换不同（由实测对准）：u≈0/1 为一舷，u≈0.5 为另一舷；cy 越大越靠机头
    const label = t.text || '24'; const cy = h * 0.70;
    const draw = (cx, side) => { g.save(); if (side > 0) g.setTransform(0, -1, 1, 0, cx, cy); else g.setTransform(0, 1, -1, 0, cx, cy); g.scale(0.52, 1);
      g.font = '900 175px "Arial Black","Impact","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = 14; g.strokeStyle = '#2a1060'; g.strokeText(label, 0, 0); g.fillStyle = '#ffffff'; g.fillText(label, 0, 0); g.restore(); };
    draw(0, 1); draw(w, 1); draw(w * 0.5, -1);
    // 机腹/顶部深色
    g.fillStyle = 'rgba(20,6,50,0.35)'; g.fillRect(w * 0.22, 0, w * 0.06, h); g.fillRect(w * 0.72, 0, w * 0.06, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.04 + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  },
  ground(g, w, h, t) { noiseFill(g, w, h, t.a, 0.5, 6000); const r = mulberry(5); for (let i = 0; i < 420; i++) { g.fillStyle = (r() < 0.5 ? t.b : t.c) + '55'; g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 36, 4 + r() * 16, r() * 3, 0, 7); g.fill(); } },
  pad(g, w, h, t) { g.fillStyle = t.base; g.fillRect(0, 0, w, h); noiseFill(g, w, h, t.base, 0.25, 2500); const c = w / 2; g.strokeStyle = t.ring; g.lineWidth = w * 0.03; g.beginPath(); g.arc(c, c, w * 0.43, 0, 7); g.stroke(); g.lineWidth = w * 0.012; g.beginPath(); g.arc(c, c, w * 0.36, 0, 7); g.stroke(); g.fillStyle = '#f4f5f8'; g.font = '900 ' + Math.round(w * 0.42) + 'px "Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', c, c - w * 0.02); g.fillStyle = t.ring; g.font = '800 ' + Math.round(w * 0.12) + 'px Arial'; g.fillText(t.label, c, c + w * 0.27); },
  panels(g, w, h, t) { g.fillStyle = t.base; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += w / 12) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, 0, 2, h); } for (let y = 0; y < h; y += h / 6) { g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, y, w, 1); } for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(0,0,0,' + Math.random() * 0.06 + ')'; g.fillRect(Math.random() * w, Math.random() * h, 3, 12); } },
  noise(g, w, h, t) { noiseFill(g, w, h, t.base, 0.3, 5000); },
  ribs(g, w, h, t) { g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 10) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, 0, 3, h); } g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 8, w, 8); }
};
function makeTex(rec, id) {
  const fn = TEXREC[rec.kind]; if (!fn) return null; const sz = rec.kind === 'livery' ? [1024, 512] : [512, 512];
  const rep = rec.kind === 'ground' ? [60, 60] : rec.kind === 'panels' ? [3, 1] : rec.kind === 'noise' ? [4, 4] : null; const t = canvasTex(sz[0], sz[1], (g, w, h) => fn(g, w, h, rec), rep); if (rec.kind === 'livery' || rec.kind === 'pad') { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if (rec.kind === 'livery') t.wrapS = THREE.RepeatWrapping; } return t;
}

// ---------------------------------------------------------------- 几何
function latheX(profile, seg, squash) { const pts = profile.map((p) => new THREE.Vector2(p[1], p[0])); const g = new THREE.LatheGeometry(pts, seg); g.rotateZ(-Math.PI / 2); if (squash) g.scale(squash[0], squash[1], squash[2]); g.computeVertexNormals(); return g; }
function shapeGeom(sh) {
  switch (sh.type) {
    case 'lathe': return latheX(sh.profile, sh.seg || 32, sh.squash);
    case 'box': { const g = sh.round ? new RoundedBoxGeometry(sh.size[0], sh.size[1], sh.size[2], sh.round) : new THREE.BoxGeometry(sh.size[0], sh.size[1], sh.size[2]); return g; }
    case 'sphere': { const g = new THREE.SphereGeometry(sh.r, 28, 20); if (sh.scale) g.scale(sh.scale[0], sh.scale[1], sh.scale[2]); return g; }
    case 'cyl': { const g = new THREE.CylinderGeometry(sh.r1, sh.r0, sh.len, 20); if (sh.axis === 'x') g.rotateZ(Math.PI / 2); else if (sh.axis === 'z') g.rotateX(Math.PI / 2); return g; }
    case 'capsule': { const g = new THREE.CapsuleGeometry(sh.r, sh.len, 8, 18); if (sh.axis === 'x') g.rotateZ(Math.PI / 2); return g; }
    case 'blade': { const g = new THREE.BoxGeometry(4.0, 0.035, 0.27); return g; }
    case 'fin': { const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.42, 0); s.lineTo(0.02, 1.0); s.lineTo(-0.32, 1.0); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }); g.translate(0, 0, -0.035); return g; }
  }
  return new THREE.BoxGeometry(0.2, 0.2, 0.2);
}
class RoundedBoxGeometry extends THREE.BoxGeometry { constructor(w, h, d, r) { super(w, h, d, 3, 3, 3); const p = this.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r; const cx = Math.max(-hx, Math.min(hx, v.x)), cy = Math.max(-hy, Math.min(hy, v.y)), cz = Math.max(-hz, Math.min(hz, v.z)); const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz; const l = Math.hypot(dx, dy, dz) || 1; p.setXYZ(i, cx + dx / l * r, cy + dy / l * r, cz + dz / l * r); } this.computeVertexNormals(); } }
function skidGroup(mat) {
  const g = new THREE.Group(); const tube = new THREE.CylinderGeometry(0.035, 0.035, 2.9, 12); tube.rotateZ(Math.PI / 2); const m = new THREE.Mesh(tube, mat); g.add(m);
  for (const x of [-0.55, 0.65]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.62, 8), mat); s.position.set(x, 0.3, 0); s.rotation.z = x < 0 ? -0.12 : 0.12; g.add(s); }
  const up = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.2, 8), mat); up.position.set(1.5, 0.05, 0); up.rotation.z = -0.9; g.add(up); return g;
}
function tailRotorGroup(mat) { const g = new THREE.Group(); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), mat); hub.rotation.x = Math.PI / 2; g.add(hub); for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 0.07), mat); b.position.set(0, 0.34 * s, 0); g.add(b); } return g; }

// ---------------------------------------------------------------- 粒子（纯函数：发射器 + 时刻 → 粒子）
const PMAX = 1600;
function emitParticles(e, t, out, seed) {
  const life = e.life, N = e.n; const dtE = life / N; const t1 = e.t1 != null ? e.t1 : 1e9; const el = Math.min(t, t1) - e.t0; if (el < 0) return;
  const j0 = Math.max(0, Math.ceil((t - e.t0 - life) / dtE)), j1 = Math.floor(el / dtE);
  for (let j = j0; j <= j1; j++) {
    if (out.n >= PMAX) return; const age = t - (e.t0 + j * dtE); if (age < 0 || age > life) continue; const u = age / life; const r1 = hash1(j, e.seed), r2 = hash1(j + 7919, e.seed), r3 = hash1(j + 104729, e.seed), r4 = hash1(j + 1299709, e.seed);
    const ang = r1 * 6.2832; const sp = e.sp * (0.4 + r2 * 0.9);
    let x = e.p[0] + (e.v ? -e.v[0] * age : 0) + Math.cos(ang) * sp * age * (e.flat ? 1 : 0.55) + (r3 - 0.5) * e.spread, y = e.p[1] + (e.v ? -e.v[1] * age : 0) + e.rise * age + (r4 - 0.2) * e.spread * 0.4 + (e.flat ? 0 : Math.sin(ang * 3) * sp * age * 0.3), z = e.p[2] + (e.v ? -e.v[2] * age : 0) + Math.sin(ang) * sp * age * (e.flat ? 1 : 0.55) + (r2 - 0.5) * e.spread;
    x += (e.wind ? e.wind[0] : 0) * age * 0.6; z += (e.wind ? e.wind[1] : 0) * age * 0.6;
    const k = out.n++; const o = k * 4; out.pos[k * 3] = x; out.pos[k * 3 + 1] = y; out.pos[k * 3 + 2] = z; out.size[k] = (e.s0 + (e.s1 - e.s0) * u) * (0.7 + r3 * 0.6);
    const a = (u < 0.12 ? u / 0.12 : 1 - (u - 0.12) / 0.88) * e.a; const c = e.col(u, r4); out.col[o] = c[0]; out.col[o + 1] = c[1]; out.col[o + 2] = c[2]; out.col[o + 3] = a;
  }
}
const dustCol = (u, r) => [0.62, 0.55, 0.45 + r * 0.05], smokeCol = (u) => [0.18 + u * 0.3, 0.18 + u * 0.3, 0.2 + u * 0.3], blackCol = (u) => [0.06 + u * 0.15, 0.06 + u * 0.15, 0.07 + u * 0.15];
const fireCol = (u, r) => [1.0, 0.75 - u * 0.55 + r * 0.1, 0.18 - u * 0.15], sparkCol = (u) => [1, 0.85 - u * 0.4, 0.4 - u * 0.3], flashCol = (u) => [1, 0.9, 0.7], whiteCol = (u) => [0.85, 0.85, 0.9];
function buildEmitters(b, f) { // 由发射描述（风格化参数）展开；b = 物体状态；f = fx 提交
  const out = []; const E = f && f.em ? f.em : [];
  for (const e of E) {
    const k = e.k; const o = { p: e.p, v: e.v, t0: e.t0, t1: e.t1, seed: e.seed || 1, wind: b ? b.wind : null };
    if (k === 'dust') Object.assign(o, { life: 1.6, n: Math.round(70 * e.i), sp: 5.5 * e.i + 1, rise: 0.5, spread: 3 + e.r, s0: 1.6, s1: 5.5, a: 0.5 * e.i, col: dustCol, flat: true });
    else if (k === 'smoke') Object.assign(o, { life: 4.2, n: Math.round(80 * e.i), sp: 0.5, rise: 2.0, spread: 0.6, s0: 0.8, s1: 5 + 3 * e.i, a: 0.55, col: e.dark ? blackCol : smokeCol });
    else if (k === 'warn') Object.assign(o, { life: 2.2, n: 50, sp: 0.2, rise: 0.5, spread: 0.2, s0: 0.35, s1: 1.8, a: 0.5, col: whiteCol });
    else if (k === 'fire') Object.assign(o, { life: 1.0, n: Math.round(70 * e.i), sp: 1.4, rise: 3.2, spread: 1.4, s0: 1.7, s1: 0.5, a: 0.95, col: fireCol });
    else if (k === 'spark') Object.assign(o, { life: 0.9, n: 90, sp: 7, rise: 2, spread: 0.3, s0: 0.22, s1: 0.06, a: 1, col: sparkCol, t1: e.t0 + 0.12 });
    else if (k === 'flash') Object.assign(o, { life: 0.55, n: 24, sp: 5, rise: 1, spread: 1, s0: 5, s1: 12, a: 0.85, col: flashCol, t1: e.t0 + 0.06 });
    else if (k === 'burst') Object.assign(o, { life: 2.4, n: 70, sp: 9, rise: 1.0, spread: 1.5, s0: 2.5, s1: 9, a: 0.55, col: dustCol, flat: true, t1: e.t0 + 0.08 });
    else continue; out.push(o);
  }
  return out;
}

// ---------------------------------------------------------------- 三维场景（每个 系统+场景键 一份 Three 对象）
function normalizeScene(res) { // 让任意合法的 nos-scene/1 场景都能打开：补全缺省的世界、材质、相机
  const w = res.world = res.world || {}; w.size = w.size || 300; const sk = w.sky = Object.assign({ top: '#2b3a78', mid: '#8c8fc8', hor: '#f4c9a4', ambient: '#8a93c4', hemiGround: '#4a4636' }, w.sky || {});
  sk.sun = Object.assign({ dir: [-0.5, 0.62, 0.42], color: '#ffe8c4', intensity: 3 }, sk.sun || {}); sk.fog = Object.assign({ color: sk.hor, near: 90, far: 560 }, sk.fog || {});
  w.terrain = Object.assign({ base: 0, seed: 0, hills: [], pads: [], flats: [] }, w.terrain || {}); w.terrain.colors = Object.assign({ low: '#5f8a45', high: '#a39a68', rock: '#8c8277' }, w.terrain.colors || {});
  w.obstacles = w.obstacles || []; w.trees = w.trees || []; w.grass = Object.assign({ seed: 1, count: 0, radius: 60 }, w.grass || {});
  res.materials = res.materials || {}; const M = res.materials; const dflt = { metal: { color: '#aab0be', rough: 0.35, metal: 0.9 }, road: { color: '#4a4d57', rough: 0.9 }, trunk: { color: '#5a4030', rough: 0.9 }, leaf: { color: '#2f6b3a', rough: 0.85 }, leaf2: { color: '#4f7d36', rough: 0.85 }, concrete: { color: '#b9bcc4', rough: 0.85 }, padA: { color: '#7f8794', rough: 0.7 }, padB: { color: '#7f8794', rough: 0.7 }, ground: { color: '#ffffff', rough: 0.95 } };
  for (const k in dflt) if (!M[k]) M[k] = dflt[k]; res.textures = res.textures || {}; res.model = res.model || { parts: [] }; res.model.parts = res.model.parts || []; res.cameras = res.cameras || { show: [] }; return res;
}
class Scene3D {
  constructor(mgr, res) { this.mgr = mgr; this.res = normalizeScene(res); this.build(); }
  build() {
    const res = this.res, world = res.world; PH.prepWorld(world);
    const sc = this.scene = new THREE.Scene(); sc.background = new THREE.Color(world.sky.hor); sc.fog = new THREE.Fog(world.sky.fog.color, world.sky.fog.near, world.sky.fog.far);
    this.texs = {}; for (const id in res.textures) this.texs[id] = makeTex(res.textures[id], id);
    this.mats = {}; for (const id in res.materials) { const m = res.materials[id]; const tk = m.tex && res.textures[m.tex] ? res.textures[m.tex].kind : null; const white = tk && tk !== 'ribs'; const mm = new THREE.MeshStandardMaterial({ color: white ? '#ffffff' : m.color, roughness: m.rough != null ? m.rough : 0.6, metalness: m.metal || 0, map: m.tex ? this.texs[m.tex] : null, transparent: m.opacity != null, opacity: m.opacity != null ? m.opacity : 1, emissive: m.emissive || '#000000', emissiveIntensity: m.emissive ? 1.6 : 0 }); mm.name = id; mm.userData.base = new THREE.Color(white ? '#ffffff' : m.color); mm.userData.burn = !!m.burn; this.mats[id] = mm; }
    // 光照
    const sun = world.sky.sun; if (this.res.lights) { for (const L of this.res.lights) { if (L.type === 'point') { const pl = new THREE.PointLight(L.color || '#fff', L.intensity || 50, L.range || 60); pl.position.set(...(L.pos || [0, 5, 0])); sc.add(pl); } else if (L.type === 'dir') { sun.color = L.color || sun.color; sun.intensity = L.intensity != null ? L.intensity : sun.intensity; if (L.dir) sun.dir = L.dir; } } } this.sun = new THREE.DirectionalLight(sun.color, sun.intensity); this.sunDir = new THREE.Vector3(sun.dir[0], sun.dir[1], sun.dir[2]).normalize(); sc.add(this.sun, this.sun.target);
    this.sun.castShadow = true; const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.camera.near = 1; sh.camera.far = 140; const S = 16; sh.camera.left = -S; sh.camera.right = S; sh.camera.top = S; sh.camera.bottom = -S; sh.bias = -0.0006; sh.normalBias = 0.04;
    sc.add(new THREE.HemisphereLight(world.sky.ambient, world.sky.hemiGround || '#444', 1.5));
    this.buildSky(); this.buildTerrain(world); this.buildObstacles(world); this.buildTrees(world); this.buildGrass(world); this.buildHeli(res); this.buildFx();
  }
  buildSky() {
    const w = this.res.world.sky; const geo = new THREE.SphereGeometry(1400, 32, 16); const sd = this.sunDir;
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THREE.Color(w.top) }, mid: { value: new THREE.Color(w.mid) }, hor: { value: new THREE.Color(w.hor) }, sun: { value: sd }, sunc: { value: new THREE.Color(w.sun.color) } },
      vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top,mid,hor,sunc,sun; varying vec3 vd; void main(){ float h = clamp(vd.y,0.0,1.0); vec3 c = mix(hor, mid, smoothstep(0.0,0.35,h)); c = mix(c, top, smoothstep(0.3,0.95,h)); float s = max(dot(normalize(vd), normalize(sun)),0.0); c += sunc * (pow(s,900.0)*3.0 + pow(s,40.0)*0.35 + pow(s,6.0)*0.12); if (vd.y < 0.0) c = hor; gl_FragColor = vec4(c,1.0); }' });
    const dome = new THREE.Mesh(geo, mat); dome.frustumCulled = false; dome.renderOrder = -10; this.dome = dome; this.scene.add(dome);
    // 远景山脉环
    const r = mulberry(99); const mtMat = new THREE.MeshStandardMaterial({ color: '#6c6f93', roughness: 1, flatShading: true });
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2 + r() * 0.2; const d = 620 + r() * 120; const hgt = 80 + r() * 140; const m = new THREE.Mesh(new THREE.ConeGeometry(70 + r() * 90, hgt, 6 + (r() * 3 | 0)), mtMat); m.position.set(Math.cos(a) * d, hgt / 2 - 6, Math.sin(a) * d); m.rotation.y = r() * 3; this.scene.add(m); }
    // 云
    const cm = new THREE.MeshBasicMaterial({ color: '#ffe6d6', transparent: true, opacity: 0.5, fog: false, depthWrite: false }); for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(220 + r() * 220, 40 + r() * 40), cm); const a = r() * 6.28; m.position.set(Math.cos(a) * 700, 120 + r() * 130, Math.sin(a) * 700); m.lookAt(0, 120, 0); this.scene.add(m); }
  }
  buildTerrain(world) {
    const size = world.size, res = 150; const geo = new THREE.PlaneGeometry(size, size, res, res); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position; const col = new Float32Array(p.count * 3); const T = world.terrain; const lo = new THREE.Color(T.colors.low), hi = new THREE.Color(T.colors.high), rk = new THREE.Color(T.colors.rock), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const h = PH.heightAt(world, x, z); p.setY(i, h); const hx = PH.heightAt(world, x + 2, z) - h, hz = PH.heightAt(world, x, z + 2) - h; const slope = Math.min(1, Math.hypot(hx, hz) / 1.6); tmp.copy(lo).lerp(hi, Math.min(1, Math.max(0, h / 22))).lerp(rk, slope * 0.8); const n = hash1(i, 3) * 0.08 - 0.04; col[i * 3] = tmp.r + n; col[i * 3 + 1] = tmp.g + n; col[i * 3 + 2] = tmp.b + n; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 70, uv.getY(i) * 70);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texs.ground, roughness: 0.95, metalness: 0, color: '#ffffff' })); m.receiveShadow = true; this.scene.add(m); this.terrain = m;
    // 停机坪与道路
    for (const pd of T.pads) { const h = PH.heightAt(world, pd.x, pd.z); const disc = new THREE.Mesh(new THREE.CylinderGeometry(pd.r, pd.r, 0.16, 48), [new THREE.MeshStandardMaterial({ color: '#7f8794', roughness: 0.8 }), (this.mats['pad' + pd.id] || this.mats.padA), new THREE.MeshStandardMaterial({ color: '#6b7380' })]); disc.position.set(pd.x, h - 0.02, pd.z); disc.receiveShadow = true; disc.castShadow = false; disc.rotation.y = Math.PI / 2; this.scene.add(disc); }
    for (const f of T.flats) { if (f.d > 10 && f.w > 60) continue; const h = PH.heightAt(world, f.x, f.z); const m2 = new THREE.Mesh(new THREE.BoxGeometry(f.w, 0.1, f.d), this.mats.road); m2.position.set(f.x, h + 0.03, f.z); m2.receiveShadow = true; this.scene.add(m2); }
    const road = T.flats[1]; if (road) { const h = PH.heightAt(world, road.x, road.z); const rd = new THREE.Mesh(new THREE.BoxGeometry(road.w, 0.1, road.d), this.mats.road); rd.position.set(road.x, h + 0.04, road.z); rd.receiveShadow = true; this.scene.add(rd); const ln = new THREE.Mesh(new THREE.BoxGeometry(road.w - 4, 0.02, 0.18), new THREE.MeshBasicMaterial({ color: '#e8e0b0' })); ln.position.set(road.x, h + 0.1, road.z); this.scene.add(ln); }
  }
  buildObstacles(world) {
    for (const o of world.obstacles) {
      const y0 = o.y0 != null ? o.y0 : PH.heightAt(world, o.x, o.z) - 0.3; const mat = this.mats[o.mat] || this.mats.concrete; const g = new THREE.Group(); g.position.set(o.x, y0, o.z); g.rotation.y = -(o.rot || 0);
      if (o.type === 'hangar') { const b = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h - 2.6, o.d), mat); b.position.y = (o.h - 2.6) / 2; g.add(b); const roof = new THREE.Mesh(new THREE.CylinderGeometry(o.d / 2, o.d / 2, o.w, 24, 1, false, 0, Math.PI), mat); roof.rotation.z = Math.PI / 2; roof.rotation.x = 0; roof.position.y = o.h - 2.6; g.add(roof); const door = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.6, o.d * 0.8), new THREE.MeshStandardMaterial({ color: '#2b3040', roughness: 0.6 })); door.position.set(o.w / 2 + 0.05, 2.3, 0); g.add(door); }
      else if (o.type === 'tower') { const b = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h - 3, o.d), mat); b.position.y = (o.h - 3) / 2; g.add(b); const cab = new THREE.Mesh(new THREE.BoxGeometry(o.w + 2.6, 3, o.d + 2.6), new THREE.MeshStandardMaterial({ color: '#7fb6e8', roughness: 0.1, metalness: 0.8, transparent: true, opacity: 0.7 })); cab.position.y = o.h - 1.5; g.add(cab); const roof = new THREE.Mesh(new THREE.BoxGeometry(o.w + 3.2, 0.3, o.d + 3.2), mat); roof.position.y = o.h + 0.15; g.add(roof); const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4, 6), new THREE.MeshStandardMaterial({ color: '#cc2222' })); ant.position.y = o.h + 2.2; g.add(ant); }
      else if (o.type === 'tank') { const b = new THREE.Mesh(new THREE.CylinderGeometry(o.w / 2, o.w / 2, o.h, 28), mat); b.position.y = o.h / 2; g.add(b); const cap = new THREE.Mesh(new THREE.SphereGeometry(o.w / 2, 24, 8, 0, 6.28, 0, 1.2), mat); cap.position.y = o.h; g.add(cap); }
      else { const b = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mat); b.position.y = o.h / 2; g.add(b); }
      g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); this.scene.add(g);
    }
  }
  buildTrees(world) {
    const trees = world.trees; const trunkG = new THREE.CylinderGeometry(0.22, 0.34, 1, 7); const coneG = new THREE.ConeGeometry(1, 1, 8); const leaf1 = this.mats.leaf, leaf2 = this.mats.leaf2;
    const n = trees.length; const tr = new THREE.InstancedMesh(trunkG, this.mats.trunk, n), c1 = new THREE.InstancedMesh(coneG, leaf1, n), c2 = new THREE.InstancedMesh(coneG, leaf2, n), c3 = new THREE.InstancedMesh(coneG, leaf1, n); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    trees.forEach((t, i) => { const gh = PH.heightAt(world, t.x, t.z); const h = t.h; p.set(t.x, gh + h * 0.2, t.z); s.set(1, h * 0.4, 1); m.compose(p, q, s); tr.setMatrixAt(i, m);
      p.set(t.x, gh + h * 0.62, t.z); s.set(h * 0.28, h * 0.5, h * 0.28); m.compose(p, q, s); c1.setMatrixAt(i, m); p.set(t.x, gh + h * 0.9, t.z); s.set(h * 0.21, h * 0.4, h * 0.21); m.compose(p, q, s); c2.setMatrixAt(i, m); p.set(t.x, gh + h * 1.14, t.z); s.set(h * 0.13, h * 0.3, h * 0.13); m.compose(p, q, s); c3.setMatrixAt(i, m); });
    for (const o of [tr, c1, c2, c3]) { o.castShadow = true; o.receiveShadow = true; this.scene.add(o); }
  }
  buildGrass(world) {
    const cfg = world.grass; const n = cfg.count; const r = mulberry(cfg.seed); const g = new THREE.ConeGeometry(0.05, 0.5, 4); g.translate(0, 0.25, 0);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#9cc25a', roughness: 0.9 }), n); mesh.frustumCulled = false; this.grass = { mesh, base: [] }; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) { const a = r() * 6.28, d = 4 + Math.sqrt(r()) * cfg.radius; const x = Math.cos(a) * d + (r() - 0.5) * 8, z = Math.sin(a) * d + (r() - 0.5) * 8; const y = PH.heightAt(world, x, z); let inObs = false; for (const o of world.obstacles) if (Math.abs(x - o.x) < o.w && Math.abs(z - o.z) < o.d) inObs = true; for (const pd of world.terrain.pads) if (Math.hypot(x - pd.x, z - pd.z) < pd.r + 0.5) inObs = true; const hh = inObs ? 0.001 : 0.6 + r() * 0.9; this.grass.base.push([x, y, z, hh, r() * 6]); sc.set(1.2, hh, 1.2); m.compose(new THREE.Vector3(x, y, z), q.identity(), sc); mesh.setMatrixAt(i, m); }
    mesh.instanceMatrix.needsUpdate = true; mesh.receiveShadow = true; this.scene.add(mesh); this.grassBent = new Set();
  }
  bendGrass(p, om, agl) {
    const mesh = this.grass.mesh, base = this.grass.base; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler(); const R = 15; const str = om * om * Math.max(0, 1 - agl / 16); const touched = new Set();
    for (let i = 0; i < base.length; i++) { const b = base[i]; const dx = b[0] - p[0], dz = b[2] - p[2]; const d2 = dx * dx + dz * dz; const near = d2 < R * R && str > 0.02;
      if (!near) { if (this.grassBent.has(i)) { sc.set(1.2, b[3], 1.2); m.compose(pos.set(b[0], b[1], b[2]), q.identity(), sc); mesh.setMatrixAt(i, m); this.grassBent.delete(i); } continue; }
      const d = Math.sqrt(d2) + 0.001; const k = str * Math.max(0, 1 - d / R) * 1.5; const bend = Math.min(1.35, k); e.set(dz / d * bend, 0, -dx / d * bend); q.setFromEuler(e); sc.set(1.2, b[3] * (1 - bend * 0.35), 1.2); m.compose(pos.set(b[0], b[1], b[2]), q, sc); mesh.setMatrixAt(i, m); touched.add(i); this.grassBent.add(i); }
    mesh.instanceMatrix.needsUpdate = true;
  }
  buildHeli(res) {
    this.heli = new THREE.Group(); this.scene.add(this.heli); this.parts = {}; const defs = res.model.parts; const byId = {};
    for (const d of defs) { const g = new THREE.Group(); g.name = d.id; g.position.set(d.pos[0], d.pos[1], d.pos[2]); if (d.rotY) g.rotation.y = d.rotY; this.parts[d.id] = g; byId[d.id] = d;
      const mat = this.mats[d.mat] || this.mats.metal; let mesh;
      if (d.shape.type === 'skid') mesh = skidGroup(mat); else if (d.shape.type === 'tailrotor') mesh = tailRotorGroup(mat);
      else { const geo = shapeGeom(d.shape); mesh = new THREE.Mesh(geo, mat); if (d.shape.off) mesh.position.set(d.shape.off[0], d.shape.off[1], d.shape.off[2]); }
      mesh.traverse((m) => { if (m.isMesh) { m.castShadow = d.mat !== 'glass'; m.receiveShadow = true; } }); g.add(mesh);
      for (const x of d.extra || []) { const em = new THREE.Mesh(shapeGeom(x), this.mats[x.mat] || mat); em.position.set(x.off[0], x.off[1], x.off[2]); em.castShadow = true; g.add(em); } }
    for (const d of defs) { const g = this.parts[d.id]; const par = d.parent === 'root' ? this.heli : this.parts[d.parent]; par.add(g); }
    // 旋翼模糊盘
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4.0, 48), new THREE.MeshBasicMaterial({ color: '#dfe3f5', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = 1.16; this.heli.add(disc); this.blur = disc;
    const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.64, 24), new THREE.MeshBasicMaterial({ color: '#dfe3f5', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); tdisc.position.set(-4.42, 1.0, 0.13); this.heli.add(tdisc); this.tblur = tdisc;
    this.byId = byId; this.debrisMeshes = []; this.debrisPool = {};
    // 机身修饰：航行灯光点光源
    this.lamp = new THREE.PointLight('#fff2b0', 0, 14); this.lamp.position.set(2.3, -0.3, 0); this.heli.add(this.lamp);
  }
  buildFx() {
    const geo = new THREE.BufferGeometry(); this.fxBuf = { pos: new Float32Array(PMAX * 3), size: new Float32Array(PMAX), col: new Float32Array(PMAX * 4), n: 0 };
    geo.setAttribute('position', new THREE.BufferAttribute(this.fxBuf.pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('size', new THREE.BufferAttribute(this.fxBuf.size, 1).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('col', new THREE.BufferAttribute(this.fxBuf.col, 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { sc: { value: 600 } }, vertexShader: 'attribute float size; attribute vec4 col; varying vec4 vc; uniform float sc; void main(){ vc = col; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = clamp(size * sc / -mv.z, 1.0, 380.0); gl_Position = projectionMatrix * mv; }', fragmentShader: 'varying vec4 vc; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d)*2.0; float a = smoothstep(1.0, 0.2, r) * vc.a; if (a < 0.01) discard; gl_FragColor = vec4(vc.rgb, a); }' });
    this.fx = new THREE.Points(geo, mat); this.fx.frustumCulled = false; this.fx.renderOrder = 5; this.scene.add(this.fx);
    this.flashLight = new THREE.PointLight('#ffb060', 0, 60); this.scene.add(this.flashLight);
  }
  debrisMesh(id) {
    const d = this.byId[id]; if (!d) return null; const g = this.parts[id]; const clone = g.clone(true); clone.position.set(0, 0, 0); clone.rotation.set(0, 0, 0); clone.visible = true; clone.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    if (id.startsWith('blade')) { /* 叶片：枢点已在中点 */ } return clone;
  }
  // 应用一帧状态
  apply(body, fxs, sceneRes) {
    const v = body.v; const heli = this.heli; heli.position.set(v.p[0], v.p[1], v.p[2]); heli.quaternion.set(v.q[1], v.q[2], v.q[3], v.q[0]);
    for (const id in (v.att || {})) { const g = this.parts[id]; if (g) g.visible = !!v.att[id]; }
    for (const d of this.res.model.parts) if (d.spin && this.parts[d.id]) { const sp = d.spin; let ang = sp.src === 'rot' ? v.rot : sp.src === 'trot' ? v.trot : (sp.rate || 0) * v.t; if (sp.neg) ang = -ang; this.parts[d.id].quaternion.setFromAxisAngle(new THREE.Vector3(sp.axis[0], sp.axis[1], sp.axis[2]).normalize(), ang); }
    const om = v.om || 0; this.blur.material.opacity = Math.min(0.32, Math.max(0, (om - 0.35) * 0.5)); this.tblur.material.opacity = Math.min(0.3, Math.max(0, (om - 0.4) * 0.5));
    // 部件损坏：按损坏程度变暗烧焦
    const ct = v.crash ? Math.max(0, v.t - v.crash.t) : 0; const fh = v.hp && v.hp.fuselage != null ? v.hp.fuselage : 400; const burn = Math.min(0.78, (v.crash ? Math.min(1, ct * 0.7) : 0) + (1 - Math.min(1, fh / 400)) * 0.5); for (const id in this.mats) { const m = this.mats[id]; if (m.userData.burn) m.color.copy(m.userData.base).lerp(new THREE.Color('#2a2430'), burn); }
    this.lamp.intensity = this.parts.light && (v.p[1] > 3 || om > 0.3) ? 12 : 0; if (this.mats.beacon) this.mats.beacon.emissiveIntensity = (Math.floor(v.t * 2.5) % 2 === 0) ? 2.4 : 0.15;
    // 碎片
    const pool = this.debrisMeshes; while (pool.length < v.debris.length) { const e = v.debris[pool.length]; const m = this.debrisMesh(e[0]); if (!m) { pool.push(null); continue; } this.scene.add(m); pool.push(m); }
    for (let i = 0; i < pool.length; i++) { const m = pool[i]; if (!m) continue; const e = v.debris[i]; if (!e) { m.visible = false; continue; } m.visible = true; m.position.set(e[1], e[2], e[3]); m.quaternion.set(e[5], e[6], e[7], e[4]); }
    // 阴影与太阳跟随
    const p = v.p; this.sun.position.set(p[0] + this.sunDir.x * 60, p[1] + this.sunDir.y * 60, p[2] + this.sunDir.z * 60); this.sun.target.position.set(p[0], p[1], p[2]); this.sun.target.updateMatrixWorld();
    if (this.res.world.grass.count > 0) this.bendGrass(p, om, body.agl != null ? body.agl : (v.p[1] - 1));
    // 粒子
    this.blur.visible = !!this.parts.hub; this.tblur.visible = !!this.parts.tailrotor;
    const buf = this.fxBuf; buf.n = 0; const ems = fxs ? buildEmitters(v, fxs) : []; let flash = 0;
    for (const e of ems) { emitParticles(e, v.t, buf, 1); }
    for (const e of fxs && fxs.em || []) if (e.k === 'flash') { const a = v.t - e.t0; if (a >= 0 && a < 0.5) flash = Math.max(flash, 1 - a / 0.5); }
    this.flashLight.intensity = flash * 6000; if (v.crash) this.flashLight.position.set(v.crash.p[0], v.crash.p[1] + 2, v.crash.p[2]);
    const g = this.fx.geometry; g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.col.needsUpdate = true; g.setDrawRange(0, buf.n);
    this.dome.position.set(0, 0, 0);
  }
  dispose() { this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); } }); }
}

// ---------------------------------------------------------------- 管理器：把场景存储里的内容画进各视图画布
class Scene3DManager {
  constructor(display) { this.display = display; this.views = new Set(); this.scenes = new Map(); this.canvas = null; this.renderer = null; this.lost = false; display.on3d = (el) => this.views.add(el); this.pmrem = null; this.envs = new Map(); }
  ensureRenderer() {
    if (this.renderer && !this.lost) return true;
    if (this.renderer) { this.renderer.dispose(); this.renderer = null; for (const s of this.scenes.values()) { s.three.dispose(); } this.scenes.clear(); this.envs.clear(); for (const el of this.views) el._sig = null; }
    this.canvas = document.createElement('canvas'); this.canvas.width = 1920; this.canvas.height = 1200;
    try { this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); } catch (e) { this.renderer = null; return false; }
    const r = this.renderer; r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.25; r.outputColorSpace = THREE.SRGBColorSpace; r.setScissorTest(false);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.lost = true; });
    this.lost = false; this.pmrem = new THREE.PMREMGenerator(r); return true;
  }
  getThree(sys, key, sc) {
    const k = sys + '|' + key; let e = this.scenes.get(k);
    if (e && e.res !== sc.res) { e.three.dispose(); this.scenes.delete(k); e = null; }
    if (!e) { const three = new Scene3D(this, sc.res); e = { res: sc.res, three, appliedSig: null }; this.scenes.set(k, e);
      try { const envScene = new THREE.Scene(); const skyClone = three.dome.clone(); skyClone.material = three.dome.material; envScene.add(skyClone); const hemi = new THREE.HemisphereLight('#ffffff', '#554433', 0.5); envScene.add(hemi); const tex = this.pmrem.fromScene(envScene, 0.02).texture; three.scene.environment = tex; three.scene.environmentIntensity = 1.1; } catch (x) { } }
    return e;
  }
  // 选出“同一动画时刻”的完整画面：机身与特效取同一帧
  present(sc) {
    const body = sc.comps.body || [], fx = sc.comps.fx || []; if (!body.length) return null;
    for (let i = body.length - 1; i >= 0; i--) { const b = body[i]; const x = fx.find((e) => e.f === b.f); if (x) return { b, x }; }
    const nb = body[body.length - 1]; const lastFx = fx[fx.length - 1];
    if (!fx.length || (nb.f - (lastFx ? lastFx.f : -1000) > 40)) return { b: nb, x: lastFx || null };
    return null;
  }
  tick() {
    if (!this.views.size) return; if (!this.ensureRenderer()) return;
    for (const el of Array.from(this.views)) { if (!el.isConnected) { this.views.delete(el); continue; } if (el.offsetParent === null) continue; this.drawView(el); }
  }
  drawView(el) {
    const vw = el._v3; if (!vw) return; const dev = NS.devs.get(vw.sys); if (!dev) return; const sc = dev.scenes.get(vw.key); if (!sc || !sc.res) return;
    const pr = this.present(sc); if (!pr) return;
    const sig = (this.camOverride ? JSON.stringify(this.camOverride) : '') + sc.ver + '|' + pr.b.f + '|' + (pr.x ? pr.x.f : '') + '|' + JSON.stringify(vw.cam) + '|' + vw.w + 'x' + vw.h; if (el._sig === sig) return; el._sig = sig;
    const e = this.getThree(vw.sys, vw.key, sc); const three = e.three; const r = this.renderer;
    const bsig = pr.b.f + '|' + (pr.x ? pr.x.f : '') + '|' + sc.ver; if (e.appliedSig !== bsig) { three.apply(pr.b.data, pr.x ? pr.x.data : null, sc.res); e.appliedSig = bsig; }
    const w = vw.w, h = vw.h; if (w > this.canvas.width || h > this.canvas.height) { r.setSize(Math.max(this.canvas.width, w), Math.max(this.canvas.height, h), false); }
    const cam = this.camOverride || vw.cam || pr.b.data.cam; if (!cam) return; const C = (this.cam = this.cam || new THREE.PerspectiveCamera(50, 1, 0.3, 2600));
    C.fov = cam.fov || 50; C.aspect = w / h; C.near = 0.3; C.far = 2600; C.position.set(cam.eye[0], cam.eye[1], cam.eye[2]); C.lookAt(cam.tgt[0], cam.tgt[1], cam.tgt[2]); C.updateProjectionMatrix();
    three.fx.material.uniforms.sc.value = h * 0.9 / (2 * Math.tan(C.fov * Math.PI / 360));
    const H = this.canvas.height; r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h); r.setScissorTest(true); r.render(three.scene, C);
    const g2 = el.getContext('2d'); g2.drawImage(this.canvas, 0, H - h, w, h, 0, 0, w, h);
    el._drawn = (el._drawn || 0) + 1; el._frameT = pr.b.data.v.t;
  }
  pick(sys, key, view) { // 对当前画面做射线拾取：返回部件名或地面点
    const sc = (NS.devs.get(sys) || {}).scenes && NS.devs.get(sys).scenes.get(key); if (!sc) return M({ part: null });
    const e = this.scenes.get(sys + '|' + key); if (!e) return M({ part: null }); const three = e.three; const w = view.w, h = view.h; const C = new THREE.PerspectiveCamera(view.cam.fov, w / h, 0.3, 2600); C.position.set(view.cam.eye[0], view.cam.eye[1], view.cam.eye[2]); C.lookAt(view.cam.tgt[0], view.cam.tgt[1], view.cam.tgt[2]); C.updateMatrixWorld(); C.updateProjectionMatrix();
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((view.x / w) * 2 - 1, -(view.y / h) * 2 + 1), C);
    const targets = []; for (const id in three.parts) { const g = three.parts[id]; if (g.visible) targets.push(g); } for (const m of three.debrisMeshes) if (m && m.visible) targets.push(m);
    const hits = rc.intersectObjects(targets, true); if (hits.length) { let o = hits[0].object; while (o && !(three.parts[o.name] || (o.name && three.byId && three.byId[o.name]))) o = o.parent; const name = o ? o.name : null; if (name) { const base = name; return M({ part: base, point: [hits[0].point.x, hits[0].point.y, hits[0].point.z] }); } }
    const gh = rc.intersectObject(three.terrain, false); if (gh.length) return M({ part: null, ground: [gh[0].point.x, gh[0].point.z] }); return M({ part: null });
  }
}

// ---------------------------------------------------------------- 设备调用（dev_scene）
function sceneCall(root, a) { // a = [sysid, pid, op, key, p1, p2, p3]
  const sysid = a[0], op = a[2], key = a[3]; const dev = root.getDev(sysid);
  switch (op) {
    case 'load': { const bytes = JSON.stringify(a[4]).length * 2; dev.scenes.set(key, { res: a[4], bytes, comps: { body: [], fx: [] }, ver: 1 }); return M({ ok: true, bytes }); }
    case 'state': { const sc = dev.scenes.get(key); if (!sc) return M({ err: 'ENOENT' }); const comp = a[4]; const ring = sc.comps[comp] || (sc.comps[comp] = []); ring.push({ f: a[5], data: a[6] }); while (ring.length > 6) ring.shift(); sc.ver++; return true; }
    case 'unload': dev.scenes.delete(key); return true;
    case 'mem': { let n = 0; for (const s of dev.scenes.values()) n += s.bytes || 0; return n; }
    case 'pick': return G.NOS && G.NOS.scene3d ? G.NOS.scene3d.pick(sysid, key, a[4]) : M({ part: null });
  }
  return M({ err: 'EINVAL' });
}
NS.hooks.scene = (root, a) => sceneCall(root, a);
G.NOSScene3D = { Scene3DManager, Scene3D, sceneCall };
})(window);
