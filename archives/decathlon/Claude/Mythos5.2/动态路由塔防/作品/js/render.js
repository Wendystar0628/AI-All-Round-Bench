// 三维场景：地图、协议层、远景、实体、特效、路线
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { T, PASSABLE } from './maps.js';
import { TOWERS } from './data.js';
import { buildTower, buildEnemy, mats } from './models.js';

export const ENTRY_COLORS = { A: 0x3ce8ff, B: 0x7dff6a, C: 0xffd23c };
const PLAT_H = 0.34, LINK_H = 0.04;

function canvasTex(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }

export class Renderer {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.32;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    this.cam = { target: new THREE.Vector3(), yaw: 0, pitch: 0.98, dist: 24 };
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.26, 0.22, 0.96); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.labels = document.createElement('div'); this.labels.className = 'labels'; host.appendChild(this.labels);
    this.time = 0; this.towerObjs = new Map(); this.enemyObjs = new Map(); this.dying = [];
    this.raycaster = new THREE.Raycaster(); this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
    this.initFx();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.W = w; this.H = h; if (this.pad) this.camera.setViewOffset(w, h, 0, (this.pad.bottom - this.pad.top) / 2, w, h); const pr = this.renderer.getPixelRatio(); this.bloom.resolution.set(w * pr / 2, h * pr / 2);
    if (this.map) this.fitDist = this.computeFit();
  }
  wp(gx, gy, y = 0) { return new THREE.Vector3(gx - this.cx, y, gy - this.cy); }
  computeFit() {
    const vf = THREE.MathUtils.degToRad(this.camera.fov) / 2, hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    const w = this.map.w + 2, h = this.map.h + 2; const pad = this.pad || { top: 0, bottom: 0 }; const frac = Math.max(0.4, (this.H - pad.top - pad.bottom) / this.H);
    const dw = (w / 2) / Math.tan(hf), dh = ((h / 2) * Math.sin(this.cam.pitch) / Math.tan(vf) + h / 2 * Math.cos(this.cam.pitch)) / frac;
    return Math.max(dw, dh) * 1.04;
  }
  defaultView() { this.cam.target.set(0, 0, 0.6); this.cam.yaw = 0; this.cam.pitch = 0.98; this.cam.dist = this.computeFit(); }
  setPad(top, bottom) { if (this.pad && this.pad.top === top && this.pad.bottom === bottom) return; this.pad = { top, bottom }; if (this.W) this.camera.setViewOffset(this.W, this.H, 0, (bottom - top) / 2, this.W, this.H); if (this.map) this.fitDist = this.computeFit(); }
  shake(a) { this.shakeT = this.time; this.shakeA = a; }
  setHover(c) { if (!this.map) return; if (!this.hoverM) { this.hoverM = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.02, 0.98)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })); this.scene.add(this.hoverM); } this.hoverM.visible = !!c; if (c) this.hoverM.position.copy(this.wp(c.x, c.y, this.cellTop(c.x, c.y) + 0.03)); }
  updateCamera() {
    const c = this.cam; const p = new THREE.Vector3(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)).multiplyScalar(c.dist).add(c.target);
    this.camera.position.copy(p); this.camera.lookAt(c.target);
    if (this.shakeT !== undefined) { const k = this.time - this.shakeT; if (k < 0.5) { const a = this.shakeA * (1 - k / 0.5) * c.dist * 0.02; this.camera.position.x += Math.sin(k * 61) * a; this.camera.position.y += Math.sin(k * 47 + 1) * a; } }
  }
  pick(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera); const hit = new THREE.Vector3();
    if (this.pickMeshes) { const hs = this.raycaster.intersectObjects(this.pickMeshes, false); if (hs.length) { const h0 = hs[0]; const n = h0.face ? h0.face.normal : new THREE.Vector3(0, 1, 0); const p = h0.point.clone().addScaledVector(n, -0.02); const gx = Math.round(p.x + this.cx), gy = Math.round(p.z + this.cy); if (gx >= 0 && gy >= 0 && gx < this.map.w && gy < this.map.h) return { x: gx, y: gy, fx: h0.point.x + this.cx, fy: h0.point.z + this.cy }; } }
    // 先测平台高度，再测链路高度
    for (const h of [PLAT_H, LINK_H]) {
      this.groundPlane.constant = -h; if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) continue;
      const gx = Math.round(hit.x + this.cx), gy = Math.round(hit.z + this.cy);
      if (gx < 0 || gy < 0 || gx >= this.map.w || gy >= this.map.h) continue;
      const ct = this.map.cells[this.map.idx(gx, gy)];
      if (h === PLAT_H && ct !== T.PLAT && ct !== T.OBST) continue;
      return { x: gx, y: gy, fx: hit.x + this.cx, fy: hit.z + this.cy };
    }
    return null;
  }
  project(gx, gy, y) { const v = this.wp(gx, gy, y).project(this.camera); return [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H, v.z]; }
  cellTop(x, y) { const ct = this.map.cells[this.map.idx(x, y)]; return ct === T.PLAT ? PLAT_H : LINK_H; }

  // ================= 地图 =================
  loadMap(game) {
    if (this.world) { this.scene.remove(this.world); this.world.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    this.exitFans = []; this.exitCores = [];
    for (const [, o] of this.towerObjs) this.dyn.remove(o.g); for (const [, o] of this.enemyObjs) this.dyn.remove(o.g);
    for (const d of this.dying || []) this.dyn.remove(d.o.g); for (const w of this.wrecks || []) this.dyn.remove(w.o.g); this.wrecks = []; this.ghosts = []; this.leakedIds = new Set(); this.destroyedIds = new Set(); this.ovKey = null;
    this.towerObjs.clear(); this.enemyObjs.clear(); this.labels.innerHTML = ''; this.dying = [];
    this.game = game; const m = this.map = game.map; const th = this.theme = m.def.theme; this.mi = game.mi;
    this.cx = (m.w - 1) / 2; this.cy = (m.h - 1) / 2;
    const W = this.world = new THREE.Group(); this.scene.add(W);
    if (!this.dyn) { this.dyn = new THREE.Group(); this.scene.add(this.dyn); }
    this.scene.background = new THREE.Color(th.fog); this.scene.fog = new THREE.FogExp2(th.fog, 0.012);
    // 光照
    const hemi = new THREE.HemisphereLight(0xb0d4ff, th.base, 0.5); W.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4e8, 1.5); sun.position.set(-8, 18, 10); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 50; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    W.add(sun); W.add(sun.target);
    const rim = new THREE.DirectionalLight(th.accent, 0.8); rim.position.set(10, 6, -12); W.add(rim);
    // 纹理
    const acc = hex(th.accent), lk = hex(th.link);
    // 纹理变体：链路与平台各 4 种，外加逐块色差与旋转，避免地块重复
    let ts = 777 + this.mi * 31; const tr = () => (ts = (ts * 16807) % 2147483647) / 2147483647;
    const grime = (g, s, n) => { for (let i = 0; i < n; i++) { const v = tr() < 0.6 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.025 + tr() * 0.05})`; g.fillRect(tr() * s, tr() * s, 4 + tr() * s * 0.35, 2 + tr() * 6); } g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1; for (let i = 0; i < n / 3; i++) { g.beginPath(); const x = tr() * s, y = tr() * s; g.moveTo(x, y); g.lineTo(x + (tr() - 0.5) * 34, y + (tr() - 0.5) * 34); g.stroke(); } };
    const linkVar = (k) => canvasTex(128, (g, s) => {
      g.fillStyle = ['#0c1a26', '#0a1722', '#0e1c2a', '#09151e'][k]; g.fillRect(0, 0, s, s);
      g.strokeStyle = lk; g.globalAlpha = 0.6; g.lineWidth = 3; g.strokeRect(4, 4, s - 8, s - 8);
      g.strokeStyle = acc; g.globalAlpha = 0.2; g.lineWidth = 1;
      if (k === 0) for (let i = 16; i < s; i += 16) { g.beginPath(); g.moveTo(i, 10); g.lineTo(i, s - 10); g.stroke(); }
      if (k === 1) for (let i = 20; i < s - 12; i += 12) g.strokeRect(16, i, s - 32, 5);
      if (k === 2) for (let y = 16; y < s - 12; y += 18) for (let x = 16; x < s - 12; x += 18) g.strokeRect(x, y, 9, 9);
      if (k === 3) { g.beginPath(); g.arc(s / 2, s / 2, 30, 0, 7); g.stroke(); g.beginPath(); g.arc(s / 2, s / 2, 16, 0, 7); g.stroke(); }
      g.globalAlpha = 0.45; g.fillStyle = acc; g.fillRect(s / 2 - 2, 7, 4, 3); g.fillRect(s / 2 - 2, s - 10, 4, 3); g.globalAlpha = 1; grime(g, s, 16);
    });
    const oldTex = canvasTex(128, (g, s) => { g.fillStyle = '#2a1a08'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7a5020'; g.lineWidth = 4; g.strokeRect(4, 4, s - 8, s - 8); g.strokeStyle = '#b07a30'; g.globalAlpha = 0.7; g.lineWidth = 6; for (let i = -s; i < s * 2; i += 28) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke(); } g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(20, 20, s - 40, s - 40); g.fillStyle = '#d89040'; g.font = 'bold 22px monospace'; g.fillText('v1', s / 2 - 12, s / 2 + 8); grime(g, s, 12); });
    const platVar = (k) => canvasTex(256, (g, s) => {
      g.fillStyle = '#' + new THREE.Color(th.plat).multiplyScalar([1, 0.88, 1.1, 0.95][k]).getHexString(); g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 2;
      if (k === 0) for (let i = 0; i < s; i += 64) g.strokeRect(i + 3, 3, 58, s - 6);
      if (k === 1) { g.fillStyle = 'rgba(0,0,0,0.35)'; for (let i = 0; i < 9; i++) g.fillRect(44, 52 + i * 17, s - 88, 7); g.strokeRect(32, 40, s - 64, s - 80); }
      if (k === 2) { g.strokeRect(36, 36, s - 72, s - 72); g.fillStyle = 'rgba(255,190,40,0.14)'; for (let x = 40; x < s - 50; x += 24) g.fillRect(x, 40, 12, 10); g.beginPath(); g.arc(s / 2, s / 2, 34, 0, 7); g.stroke(); }
      if (k === 3) for (let y = 22; y < s - 30; y += 36) for (let x = 22; x < s - 30; x += 36) { g.fillStyle = `rgba(0,0,0,${0.12 + tr() * 0.2})`; g.fillRect(x, y, 30, 30); }
      g.fillStyle = 'rgba(255,255,255,0.12)'; for (const [x, y] of [[14, 14], [s - 14, 14], [14, s - 14], [s - 14, s - 14]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
      g.strokeStyle = acc; g.globalAlpha = 0.14; g.lineWidth = 2; g.strokeRect(2, 2, s - 4, s - 4); g.globalAlpha = 1; grime(g, s, 34);
    });
    const rackTex = canvasTex(128, (g, s) => { g.fillStyle = '#0a0f16'; g.fillRect(0, 0, s, s); for (let y = 6; y < s; y += 10) for (let x = 8; x < s - 8; x += 12) { g.fillStyle = Math.random() < 0.3 ? acc : (Math.random() < 0.15 ? '#ff5050' : '#16222e'); g.fillRect(x, y, 8, 3); } });
    rackTex.wrapS = rackTex.wrapT = THREE.RepeatWrapping;
    const cnt = { link: [], old: [], plat: [], obst: [] };
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const ct = m.cells[m.idx(x, y)];
      if (ct === T.LINK || ct === T.ENTRY || ct === T.EXIT || ct === T.NODE) cnt.link.push([x, y]);
      else if (ct === T.OLD) cnt.old.push([x, y]); else if (ct === T.PLAT) cnt.plat.push([x, y]); else if (ct === T.OBST) cnt.obst.push([x, y]);
    }
    const inst = (geo, mat, list, f) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); const o = new THREE.Object3D(); list.forEach((c, i) => { f(o, c, i); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.count = list.length; im.receiveShadow = true; im.castShadow = true; W.add(im); return im; };
    const slabMats = (top, side) => [side, side, top, side, side, side];
    const sideM = new THREE.MeshStandardMaterial({ color: 0x0b1420, metalness: 0.6, roughness: 0.5, emissive: th.link, emissiveIntensity: 0.15 });
    const tint = (im, list) => { const c = new THREE.Color(); list.forEach((_, i) => { const v = 0.8 + tr() * 0.32; c.setRGB(v, v * (0.97 + tr() * 0.06), v); im.setColorAt(i, c); }); if (im.instanceColor) im.instanceColor.needsUpdate = true; };
    const byVar = (list, n) => { const out = Array.from({ length: n }, () => []); list.forEach(c => out[Math.floor(tr() * n)].push(c)); return out; };
    this.pickMeshes = [];
    const linkMats = [0, 1, 2, 3].map(k => { const t = linkVar(k); return new THREE.MeshStandardMaterial({ map: t, metalness: 0.35, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.16 }); });
    byVar(cnt.link, 4).forEach((lst, k) => { if (!lst.length) return; const im = inst(new THREE.BoxGeometry(0.96, 0.16, 0.96), slabMats(linkMats[k], sideM), lst, (o, [x, y]) => { o.position.copy(this.wp(x, y, LINK_H - 0.08)); o.rotation.y = Math.floor(tr() * 4) * Math.PI / 2; }); tint(im, lst); this.pickMeshes.push(im); });
    { const im = inst(new THREE.BoxGeometry(0.96, 0.16, 0.96), slabMats(new THREE.MeshStandardMaterial({ map: oldTex, metalness: 0.3, roughness: 0.7, emissive: 0xffffff, emissiveMap: oldTex, emissiveIntensity: 0.1 }), sideM), cnt.old, (o, [x, y]) => o.position.copy(this.wp(x, y, LINK_H - 0.08))); tint(im, cnt.old); this.pickMeshes.push(im); }
    const platSide = new THREE.MeshStandardMaterial({ color: th.plat, metalness: 0.5, roughness: 0.6, emissive: th.accent, emissiveIntensity: 0.03 });
    const platMats = [0, 1, 2, 3].map(k => new THREE.MeshStandardMaterial({ map: platVar(k), metalness: 0.5, roughness: 0.55 }));
    byVar(cnt.plat, 4).forEach((lst, k) => { if (!lst.length) return; const im = inst(new THREE.BoxGeometry(0.98, 0.7, 0.98), slabMats(platMats[k], platSide), lst, (o, [x, y]) => { o.position.copy(this.wp(x, y, PLAT_H - 0.35)); o.rotation.y = Math.floor(tr() * 4) * Math.PI / 2; }); tint(im, lst); this.pickMeshes.push(im); });
    // 平台下方的支撑桁架
    const strut = new THREE.MeshStandardMaterial({ color: 0x0a121c, emissive: th.link, emissiveIntensity: 0.25, metalness: 0.8, roughness: 0.4 });
    inst(new THREE.BoxGeometry(0.08, 3, 0.08), strut, [...cnt.plat, ...cnt.link].filter((c, i) => i % 3 === 0), (o, [x, y]) => o.position.copy(this.wp(x + 0.4, y + 0.4, -1.8)));
    // 障碍
    this.buildObstacles(W, cnt.obst, rackTex);
    // 节点
    this.nodeObjs = game.nodes.map(n => this.buildNode(W, n));
    this.flowMats = [];
    // 入口 / 出口
    for (const e of m.entries) this.buildEntry(W, e);
    for (const e of m.exits) this.buildExit(W, e);
    // 公网流 / 气隙
    if (m.def.stream) this.buildStream(W, m.def.stream);
    if (m.def.gap) this.buildGap(W, m.def.gap);
    this.buildProtocolLayers(W); this.buildFar(W); this.buildDecor(W);
    // 区域标签
    for (const z of m.def.zones) this.addLabel('zone', z.text, z.at[0], z.at[1], 0.4);
    // 路线
    this.routeGroup = new THREE.Group(); W.add(this.routeGroup); this.previewGroup = new THREE.Group(); W.add(this.previewGroup);
    this.overlay = new THREE.Group(); W.add(this.overlay);
    this.setRoutes(game.routes); this.routeSig = '';
    this.defaultView(); this.fitDist = this.computeFit();
  }
  // 地图边框与各图环境设施
  buildDecor(W) {
    const m = this.map, th = this.theme, mi = this.mi; this.decorAnim = []; this.smoke = []; this.steam = null;
    let s = 1234 + mi * 99; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    // 悬浮底座：边框与下沉的厚板
    const fw = m.w + 0.6, fh = m.h + 0.6;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.5, fh), new THREE.MeshStandardMaterial({ color: 0x05090f, metalness: 0.7, roughness: 0.5, emissive: th.link, emissiveIntensity: 0.05 })); slab.position.set(0, -0.62, 0); slab.receiveShadow = true; W.add(slab);
    for (const [w, d, x, z] of [[fw, 0.06, 0, -fh / 2], [fw, 0.06, 0, fh / 2], [0.06, fh, -fw / 2, 0], [0.06, fh, fw / 2, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mats.glow(th.accent)); b.position.set(x, -0.36, z); W.add(b); }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.2, 6), mats.dark()); p.position.set(x * fw / 2, -0.9, z * fh / 2); W.add(p); const l = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 6), mats.glow(th.glow)); l.rotation.x = Math.PI / 2; l.position.set(x * fw / 2, -0.4, z * fh / 2); W.add(l); }
    // 入口上方的接入光柱
    for (const e of m.entries) { const c = ENTRY_COLORS[e.key]; const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.35, 7, 12, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); beam.position.copy(this.wp(e.x, e.y, 4.6)); W.add(beam); this.decorAnim.push({ o: beam, k: 'beam' }); }
    // 在空地上摆放与用途相符的设施
    const voids = [];
    for (let y = -1; y <= m.h; y++) for (let x = -1; x <= m.w; x++) {
      const inside = x >= 0 && y >= 0 && x < m.w && y < m.h; const t = inside ? m.cells[m.idx(x, y)] : T.VOID;
      if (t !== T.VOID) continue; let near = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < m.w && yy < m.h && m.cells[m.idx(xx, yy)] !== T.VOID) near++; }
      if (inside) voids.push([x, y]);
    }
    for (const [x, y] of voids) {
      const r = rnd(); if (r < 0.45) continue;
      const base = this.wp(x, y, -0.35);
      if (mi === 0) {
        if (r < 0.72) { // 机柜组
          const h = 0.4 + rnd() * 0.5; const cab = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.5), mats.body(0x18222e, 0.4, 0.7)); cab.position.copy(base).add(new THREE.Vector3(-0.18, h / 2, 0)); W.add(cab);
          const cab2 = cab.clone(); cab2.position.x += 0.38; W.add(cab2);
          for (const c of [cab, cab2]) { const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, h * 0.8, 0.3), mats.glow(rnd() < 0.8 ? th.accent : 0x40ff90)); led.position.copy(c.position).add(new THREE.Vector3(0.18, 0, 0)); W.add(led); }
        } else { // 散热风扇
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.7), mats.body(0x223040, 0.4, 0.6)); box.position.copy(base).add(new THREE.Vector3(0, 0.09, 0)); W.add(box);
          const fan = new THREE.Group(); fan.position.copy(base).add(new THREE.Vector3(0, 0.2, 0)); W.add(fan);
          for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.07), mats.steel()); b.position.x = 0.13; const pv = new THREE.Group(); pv.add(b); pv.rotation.y = k * Math.PI / 2; fan.add(pv); }
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 24), mats.body(0x3a4a5a, 0.4, 0.8)); ring.rotation.x = Math.PI / 2; fan.add(ring); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), mats.glow(th.accent)); fan.add(hub); this.decorAnim.push({ o: fan, k: 'spin', v: 6 + rnd() * 4 });
        }
      } else if (mi === 1) {
        if (r < 0.7) { // 信号塔
          const h = 0.8 + rnd() * 1.2; const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, h, 6), mats.steel()); mast.position.copy(base).add(new THREE.Vector3(0, h / 2, 0)); W.add(mast);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mats.glow(0xff4060)); tip.position.copy(base).add(new THREE.Vector3(0, h + 0.03, 0)); W.add(tip); this.decorAnim.push({ o: tip, k: 'blink', v: rnd() * 6 });
          for (let k = 0; k < 2; k++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12), mats.shell()); d.rotation.z = Math.PI / 2; d.position.copy(base).add(new THREE.Vector3(0.08, h * (0.5 + k * 0.3), 0)); W.add(d); }
        } else { // 光纤接线盒
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.4), mats.body(0x262848, 0.4, 0.6)); b.position.copy(base).add(new THREE.Vector3(0, 0.12, 0)); W.add(b);
          for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.42), mats.glow([0xb48cff, 0x5cf2ff, 0xffd23c, 0x7dff6a][k])); f.position.copy(b.position).add(new THREE.Vector3(-0.18 + k * 0.12, 0.14, 0)); W.add(f); }
        }
      } else {
        if (r < 0.66) { // 管道与阀门
          const len = 1; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, len, 10), mats.body(0x6a4a2a, 0.5, 0.6)); p.rotation.z = Math.PI / 2; p.position.copy(base).add(new THREE.Vector3(0, 0.15, (rnd() - 0.5) * 0.4)); W.add(p);
          const v = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 12), mats.glow(0xff6a20)); v.position.copy(p.position).add(new THREE.Vector3(0, 0.12, 0)); v.rotation.x = Math.PI / 2; W.add(v); this.decorAnim.push({ o: v, k: 'spin', v: 1 });
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0x402000 })); st.position.copy(base).add(new THREE.Vector3(0, 0.02, 0.32)); W.add(st);
        } else { // 冷却塔 + 蒸汽
          const h = 0.9 + rnd() * 0.6; const pts = []; for (let i = 0; i <= 8; i++) { const v = i / 8; pts.push(new THREE.Vector2(0.32 - Math.sin(v * Math.PI) * 0.1, v * h)); }
          const ct = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), mats.body(0x8a7a6a, 0.7, 0.2)); ct.material.side = THREE.DoubleSide; ct.position.copy(base); W.add(ct);
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.02, 6, 20), mats.glow(0xff8030)); band.rotation.x = Math.PI / 2; band.position.copy(base).add(new THREE.Vector3(0, h * 0.75, 0)); W.add(band);
          this.smoke.push(base.clone().add(new THREE.Vector3(0, h, 0)));
        }
      }
    }
    // 蒸汽粒子
    if (this.smoke.length) {
      const N = this.smoke.length * 24, pos = new Float32Array(N * 3); this.steam = { N, pos, age: new Float32Array(N) };
      for (let i = 0; i < N; i++) { this.steam.age[i] = rnd() * 3; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.steam.geo = geo;
      W.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd8b0, size: 0.35, transparent: true, opacity: 0.18, depthWrite: false, map: this.pMesh.material.map })));
    }
  }
  animDecor(dt, tm) {
    for (const d of this.decorAnim || []) {
      if (d.k === 'spin') d.o.rotation.y += dt * d.v;
      else if (d.k === 'blink') d.o.visible = Math.sin(tm * 3 + d.v) > -0.2;
      else if (d.k === 'beam') d.o.material.opacity = 0.045 + 0.02 * Math.sin(tm * 2);
    }
    if (this.steam) { const st = this.steam, p = st.pos, n = this.smoke.length; for (let i = 0; i < st.N; i++) { st.age[i] += dt; if (st.age[i] > 3) st.age[i] -= 3; const a = st.age[i], src = this.smoke[i % n]; p[i * 3] = src.x + Math.sin(i * 7.3 + a) * 0.15 + a * 0.25; p[i * 3 + 1] = src.y + a * 0.6; p[i * 3 + 2] = src.z + Math.cos(i * 3.1) * 0.15; } st.geo.attributes.position.needsUpdate = true; }
  }
  buildObstacles(W, list, rackTex) {
    const mi = this.mi;
    const rackM = new THREE.MeshStandardMaterial({ color: 0x1a2430, metalness: 0.7, roughness: 0.35, emissive: 0xffffff, emissiveMap: rackTex, emissiveIntensity: 0.32 });
    const topM = new THREE.MeshStandardMaterial({ color: 0x223040, metalness: 0.8, roughness: 0.3 });
    list.forEach(([x, y], i) => {
      const h = 0.6 + ((x * 7 + y * 13) % 5) * 0.22;
      if (mi === 2) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, h, 16), new THREE.MeshStandardMaterial({ color: 0x5a3a22, metalness: 0.6, roughness: 0.45 })); tank.position.copy(this.wp(x, y, h / 2 - 0.05)); tank.castShadow = tank.receiveShadow = true; W.add(tank);
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 6, 20), mats.glow(0xffa040)); band.rotation.x = Math.PI / 2; band.position.copy(this.wp(x, y, h * 0.7)); W.add(band);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8), mats.steel()); pipe.rotation.z = Math.PI / 2; pipe.position.copy(this.wp(x + 0.5, y, h * 0.35)); W.add(pipe);
      } else {
        const rk = new THREE.Mesh(new THREE.BoxGeometry(0.82, h, 0.82), [rackM, rackM, topM, topM, rackM, rackM]); rk.position.copy(this.wp(x, y, h / 2 - 0.05)); rk.castShadow = rk.receiveShadow = true; W.add(rk);
        for (const s of [-1, 1]) { const led = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.025, 0.03), mats.glow(this.theme.accent)); led.position.copy(this.wp(x, y + s * 0.42, h - 0.06)); W.add(led); }
      }
    });
  }
  buildNode(W, n) {
    const g = new THREE.Group(); g.position.copy(this.wp(n.x, n.y, LINK_H)); W.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.1, 6), mats.dark()); base.position.y = 0.05; base.receiveShadow = true; g.add(base);
    const ringM = new THREE.MeshStandardMaterial({ color: 0x40ffb0, emissive: 0x40ffb0, emissiveIntensity: 0.8 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 6, 6), ringM); ring.rotation.x = Math.PI / 2; ring.position.y = 0.11; g.add(ring);
    const sw = new THREE.Group(); g.add(sw);
    const dev = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), mats.steel()); dev.position.y = 0.15; sw.add(dev);
    for (let k = 0; k < 4; k++) { const port = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), ringM); const a = k * Math.PI / 2; port.position.set(Math.cos(a) * 0.2, 0.17, Math.sin(a) * 0.2); port.rotation.y = -a; sw.add(port); }
    const wallM = new THREE.MeshStandardMaterial({ color: 0xff3050, emissive: 0xff3050, emissiveIntensity: 1.2, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 6, 1, true), wallM); wall.position.y = 0.5; g.add(wall);
    const isoM = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.3, 4, 10), new THREE.MeshStandardMaterial({ color: 0xb080ff, emissive: 0x8040ff, emissiveIntensity: 1.5, metalness: 0.4, roughness: 0.3 })); isoM.position.y = 0.45; isoM.visible = false; g.add(isoM);
    const label = this.addLabel('node', n.name, n.x, n.y, 0.2);
    return { g, ring, ringM, wall, wallM, iso: isoM, sw, label, n };
  }
  buildEntry(W, e) {
    const c = ENTRY_COLORS[e.key]; const g = new THREE.Group(); g.position.copy(this.wp(e.x, e.y, LINK_H)); W.add(g);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.2), mats.dark()); p.position.set(s * 0.45, 0.6, 0); g.add(p); const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.1, 0.22), mats.glow(c)); l.position.set(s * 0.39, 0.6, 0); g.add(l); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 0.24), mats.dark()); top.position.y = 1.2; g.add(top);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.26), mats.glow(c)); sign.position.y = 1.2; g.add(sign);
    const pmat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(c) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; uniform vec3 uC; void main(){ float l=step(0.55,fract(vUv.y*14.-uTime*1.6)); float e=smoothstep(0.5,0.35,abs(vUv.x-0.5)); float fl=0.8+0.2*sin(uTime*23.); float a=(0.05+l*0.12)*e*fl*(1.-vUv.y*0.6); gl_FragColor=vec4(uC*1.2,a); }' });
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.05), pmat); portal.position.y = 0.6; g.add(portal); this.flowMats.push(pmat);
    if (e.y === 0 || e.y === this.map.h - 1) g.rotation.y = 0; else g.rotation.y = Math.PI / 2;
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.addLabel('entry', `${e.key} · ${e.name}`, e.x, e.y, 1.6, '#' + c.toString(16).padStart(6, '0'));
  }
  buildExit(W, e) {
    const g = new THREE.Group(); g.position.copy(this.wp(e.x, e.y, LINK_H)); W.add(g); const acc = this.theme.glow;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.3, 8), mats.dark()); base.position.y = 0.15; g.add(base);
    if (this.mi === 1) { // 数据中心机楼：机柜楼体 + 顶部散热风扇
      const bld = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.9), new THREE.MeshStandardMaterial({ color: 0x1c2036, metalness: 0.6, roughness: 0.35 })); bld.position.y = 0.8; g.add(bld);
      for (let k = 0; k < 5; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.03, 0.92), mats.glow(k % 2 ? acc : 0x6a5aff)); st.position.y = 0.42 + k * 0.19; g.add(st); }
      for (const [dx, dz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) { const fan = new THREE.Group(); fan.position.set(dx, 1.33, dz); g.add(fan); for (let q = 0; q < 3; q++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.04), mats.steel()); b.position.x = 0.08; const pv = new THREE.Group(); pv.add(b); pv.rotation.y = q * 2.1; fan.add(pv); } this.decorAnim = this.decorAnim || []; this.exitFans = this.exitFans || []; this.exitFans.push(fan); }
    } else if (this.mi === 2) { // 控制核心：反应柱 + 警示环 + 管线
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.0, 20), new THREE.MeshStandardMaterial({ color: 0x5a4030, metalness: 0.7, roughness: 0.35 })); col.position.y = 0.8; g.add(col);
      const win = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 16), mats.glow(acc)); win.position.y = 0.85; g.add(win);
      for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 6, 24), new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0x603000, metalness: 0.5, roughness: 0.4 })); r.rotation.x = Math.PI / 2; r.position.y = 0.45 + k * 0.35; g.add(r); }
      for (const a of [0, 2.1, 4.2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), mats.steel()); p.position.set(Math.cos(a) * 0.5, 0.75, Math.sin(a) * 0.5); g.add(p); }
    } else {
      for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - k * 0.08, 0.42 - k * 0.08, 0.22, 24), mats.shell()); d.position.y = 0.42 + k * 0.28; g.add(d); const r = new THREE.Mesh(new THREE.TorusGeometry(0.43 - k * 0.08, 0.02, 6, 32), mats.glow(acc)); r.rotation.x = Math.PI / 2; r.position.y = 0.54 + k * 0.28; g.add(r); }
    }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), mats.glow(acc)); core.position.y = 1.5; g.add(core); this.exitCores = this.exitCores || []; this.exitCores.push(core);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.25, 6, 12, 1, true), new THREE.MeshBasicMaterial({ color: acc, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); beam.position.y = 4.5; g.add(beam);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.addLabel('exit', `${e.key} · ${e.name}`, e.x, e.y, 2.1);
  }
  buildStream(W, s) {
    const w = this.map.w + 30, h = s.y1 - s.y0 + 1;
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(this.theme.accent) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uC;
        float h(float n){return fract(sin(n)*43758.5453);}
        void main(){ float lane=floor(vUv.y*14.); float sp=0.6+h(lane)*1.4; float x=fract(vUv.x*6.+uTime*sp*0.15+h(lane*3.1));
          float streak=smoothstep(0.0,0.02,x)*smoothstep(0.35,0.0,x)*step(0.5,h(lane+floor(vUv.x*6.+uTime*sp*0.15)));
          float ly=fract(vUv.y*14.); float band=smoothstep(0.,0.25,ly)*smoothstep(1.,0.75,ly);
          float edge=smoothstep(0.1,0.,vUv.y)+smoothstep(0.9,1.,vUv.y);
          vec3 c=uC*(streak*band*0.75+0.05)+vec3(0.6,0.9,1.)*edge*0.25; gl_FragColor=vec4(c, 0.8); }` });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); pl.rotation.x = -Math.PI / 2; pl.position.copy(this.wp((this.map.w - 1) / 2, (s.y0 + s.y1) / 2, -0.35)); W.add(pl); this.flowMats.push(mat);
    const lbl = this.addLabel('zone', '公网流 · 不可通行', 1, (s.y0 + s.y1) / 2, 0); lbl.classList.add('warnzone');
    // 隧道外壳
    for (const b of this.map.def.bridges) {
      const len = b[3] - b[1] + 1; const mid = this.wp(b[0], (b[1] + b[3]) / 2, 0.25);
      if (b[4] === 'tunnel') { const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, len, 16, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8090c0, metalness: 0.6, roughness: 0.2, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); tube.rotation.x = Math.PI / 2; tube.rotation.y = Math.PI / 2; tube.position.copy(mid); tube.rotation.set(Math.PI / 2, 0, Math.PI / 2); W.add(tube); for (let k = 0; k <= len; k += 1) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.03, 6, 16, Math.PI), mats.glow(this.theme.accent)); r.position.copy(this.wp(b[0], b[1] - 0.5 + k, 0.05)); W.add(r); } this.addLabel('zone', '专线隧道', b[0] + 1.2, b[1] + 1.5, 0.3); }
      else { for (let k = 0; k <= len; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), mats.body(0x8a5a20, 0.5, 0.6)); for (const s of [-1, 1]) { const q = p.clone(); q.position.copy(this.wp(b[0] + s * 0.48, b[1] - 0.5 + k, 0.25)); W.add(q); } } this.addLabel('zone', '旧专线', b[0] + 1.2, b[1] + 1.5, 0.3); }
    }
  }
  buildGap(W, [gx, gy, gw, gh]) {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ vec2 d=min(vUv,1.-vUv); float e=min(d.x,d.y); float stripe=step(0.5,fract((vUv.x+vUv.y)*10.-uTime*0.3));
        float border=smoothstep(0.045,0.0,e); vec3 c=mix(vec3(0.02,0.0,0.0), vec3(0.85,0.3,0.05)*(0.45+0.3*stripe), border); float a=0.25+border*0.6; gl_FragColor=vec4(c*0.8, a); }` });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), mat); pl.rotation.x = -Math.PI / 2; pl.position.copy(this.wp(gx + gw / 2 - 0.5, gy + gh / 2 - 0.5, -0.02)); W.add(pl); this.flowMats.push(mat);
    // 深坑：下沉的光幕
    const pit = new THREE.Mesh(new THREE.BoxGeometry(gw, 6, gh), new THREE.MeshStandardMaterial({ color: 0x050202, emissive: 0x3a0800, emissiveIntensity: 0.6, side: THREE.BackSide, transparent: true, opacity: 0.9 })); pit.position.copy(this.wp(gx + gw / 2 - 0.5, gy + gh / 2 - 0.5, -3.05)); W.add(pit);
    const lbl = this.addLabel('zone', '物理气隙 · 不可通行', gx + gw / 2 - 0.5, gy + gh / 2 - 0.5, 0); lbl.classList.add('warnzone');
  }
  buildProtocolLayers(W) {
    const th = this.theme;
    const mk = (y, scale, speed, c, kind) => {
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(c) } },
        vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 vP; uniform float uTime; uniform vec3 uC;
          float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
          void main(){ vec2 p=vP*${scale.toFixed(2)}; vec2 g=abs(fract(p)-0.5); float line=smoothstep(0.47,0.5,max(g.x,g.y));
            vec2 cell=floor(p); float r=h(cell); float pulse=0.;
            ${kind === 0 ? 'float lane=floor(p.y); float px=fract(p.x*0.125+uTime*' + speed.toFixed(2) + '*(0.5+h(vec2(lane,1.)))+h(vec2(lane,2.))); pulse=smoothstep(0.9,1.,px)*step(0.6,h(vec2(lane,3.)))*smoothstep(0.42,0.5,g.y);' : 'pulse=step(0.95,r)*(0.5+0.5*sin(uTime*2.+r*30.))*0.35;'}
            float fade=exp(-length(vP)*0.03); vec3 c=uC*(line*0.1+pulse*0.45)*fade; gl_FragColor=vec4(c,1.); }` });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), mat); pl.rotation.x = -Math.PI / 2; pl.position.y = y; W.add(pl); this.flowMats.push(mat);
    };
    mk(-4, 1.0, 0.25, th.accent, 0); mk(-10, 0.4, 0.1, th.glow, 1);
    const lbl = this.addLabel('deep', '传输层 · 协议栈', -2, this.map.h + 3, -4);
    // 上浮的数据粒子
    const N = 500, pos = new Float32Array(N * 3); this.risers = { N, pos, spd: new Float32Array(N) };
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 70; pos[i * 3 + 1] = -10 + Math.random() * 10; pos[i * 3 + 2] = (Math.random() - 0.5) * 60; this.risers.spd[i] = 0.3 + Math.random() * 0.8; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: th.glow, size: 0.08, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); W.add(pts); this.risers.geo = geo;
  }
  buildFar(W) {
    const th = this.theme; const rng = (() => { let s = 99 + this.mi * 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const win = canvasTex(64, (g, s) => { g.fillStyle = '#05080c'; g.fillRect(0, 0, s, s); for (let y = 2; y < s; y += 6) for (let x = 2; x < s; x += 6) { if (rng() < 0.45) { g.fillStyle = rng() < 0.8 ? hex(th.accent) : '#ffffff'; g.fillRect(x, y, 3, 2); } } });
    win.wrapS = win.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: 0x0a0e14, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.4 });
    const clusters = []; const N = 160; const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, N); const o = new THREE.Object3D();
    for (let c = 0; c < 9; c++) { const a = c / 9 * Math.PI * 2 + rng(), r = 34 + rng() * 26; clusters.push(new THREE.Vector3(Math.cos(a) * r, -6 + rng() * 8, Math.sin(a) * r)); }
    for (let i = 0; i < N; i++) { const c = clusters[i % clusters.length]; const h = 1 + rng() * 7; o.position.set(c.x + (rng() - 0.5) * 9, c.y + h / 2 - 3, c.z + (rng() - 0.5) * 9); o.scale.set(0.6 + rng() * 1.6, h, 0.6 + rng() * 1.6); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    W.add(im); this.clusters = clusters;
    for (const c of clusters) { const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.04, 6, 48), mats.body(th.link, 0.5, 0.6)); ring.rotation.x = Math.PI / 2; ring.position.copy(c).add(new THREE.Vector3(0, -2.5, 0)); W.add(ring); }
    // 集群之间往来的数据流
    const NS = 700, pos = new Float32Array(NS * 3), col = new Float32Array(NS * 3); this.streams = { NS, pos, seg: [], geo: null };
    for (let i = 0; i < NS; i++) { const a = clusters[(rng() * 9) | 0], b = clusters[(rng() * 9) | 0]; this.streams.seg.push([a, b, rng(), 0.05 + rng() * 0.12, 3 + rng() * 6]); const cc = new THREE.Color(rng() < 0.85 ? th.glow : 0xffffff); col.set([cc.r, cc.g, cc.b], i * 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    W.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.3, vertexColors: true, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }))); this.streams.geo = geo;
  }
  addLabel(kind, text, gx, gy, y, color) {
    const d = document.createElement('div'); d.className = 'lbl lbl-' + kind; d.textContent = text; if (color) d.style.setProperty('--c', color);
    d._p = [gx, gy, y]; this.labels.appendChild(d); return d;
  }
  // ================= 路线 =================
  ribbon(cells, color, lane, opts = {}) {
    const m = this.map, pts = cells.map(i => this.wp(i % m.w, (i / m.w) | 0, 0));
    if (pts.length < 2) return null;
    const off = lane * 0.13, wdt = opts.width || 0.13, pos = [], uv = [], idx = []; let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const dir = b.clone().sub(a).normalize(); const nrm = new THREE.Vector3(-dir.z, 0, dir.x);
      if (i > 0) acc += pts[i].distanceTo(pts[i - 1]);
      const c = pts[i].clone().addScaledVector(nrm, off); const y = (opts.y || 0.1);
      pos.push(c.x + nrm.x * wdt, y, c.z + nrm.z * wdt, c.x - nrm.x * wdt, y, c.z - nrm.z * wdt); uv.push(acc, 0, acc, 1);
      if (i > 0) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(color) }, uA: { value: opts.alpha || 1 }, uDash: { value: opts.dash ? 1 : 0 }, uLen: { value: acc }, uRev: { value: 9999 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime,uA,uDash,uLen,uRev; uniform vec3 uC;
        void main(){ float u=vUv.x; float v=abs(vUv.y-0.5)*2.; if (u > uRev) discard; float head = uRev < uLen ? smoothstep(1.2, 0.0, uRev - u) : 0.;
          float chev=fract(u*1.6 - uTime*1.2 - v*0.25); float arrow=smoothstep(0.0,0.08,chev)*smoothstep(0.5,0.3,chev);
          float core=smoothstep(1.,0.4,v);
          float dash = uDash>0.5 ? step(0.5,fract(u*3.0-uTime*0.8)) : 1.;
          float endFade=smoothstep(uLen,uLen-0.6,u);
          float a=(core*0.2+arrow*0.42+head*0.9*core)*dash*uA*endFade; gl_FragColor=vec4(uC*(0.75+arrow*0.4)+vec3(head*0.6), a); }` });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 5; return mesh;
  }
  setRoutes(routes, changed) {
    const g = this.routeGroup; while (g.children.length) { const c = g.children.pop(); c.geometry.dispose(); }
    routes.forEach((r, k) => { const mesh = this.ribbon(r.cells, ENTRY_COLORS[r.key], k - (routes.length - 1) / 2, { alpha: 1 }); if (mesh) { mesh.userData.key = r.key; mesh.userData.flash = changed && changed[k] ? 3 : 0; if (changed && changed[k]) { mesh.userData.rev = 0; mesh.material.uniforms.uRev.value = 0; } g.add(mesh); } });
  }
  setPreview(pv) {
    const g = this.previewGroup; while (g.children.length) { const c = g.children.pop(); if (c.geometry) c.geometry.dispose(); }
    this.cutMarks = [];
    if (!pv) { this.routeGroup.visible = true; return; }
    pv.routes.forEach((r, k) => { if (!r.cells.length) return; const mesh = this.ribbon(r.cells, pv.changed[k] ? 0xffffff : ENTRY_COLORS[r.key], k - (pv.routes.length - 1) / 2, { dash: true, alpha: pv.changed[k] ? 1.2 : 0.5, width: pv.changed[k] ? 0.17 : 0.1, y: 0.16 }); if (mesh) g.add(mesh); });
    // 当前路线变暗
    this.routeGroup.children.forEach((m, k) => m.material.uniforms.uA.value = pv.changed[k] ? 0.25 : 0.6);
    for (const c of pv.cut || []) { const x = c % this.map.w, y = (c / this.map.w) | 0; const mk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })); mk.position.copy(this.wp(x, y, 0.7)); g.add(mk); const xm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.12), mats.glow(0xff2040)); xm.rotation.y = 0.78; xm.position.copy(this.wp(x, y, 0.2)); g.add(xm); const xm2 = xm.clone(); xm2.rotation.y = -0.78; g.add(xm2); }
  }
  // ================= 特效 =================
  initFx() {
    const N = this.pN = 2200; const geo = new THREE.PlaneGeometry(1, 1);
    const tex = canvasTex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
    this.pMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff }), N);
    this.pMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.pMesh.frustumCulled = false; this.pMesh.renderOrder = 10;
    this.scene.add(this.pMesh); this.parts = [];
    this.rings = []; this.ringPool = [];
    this.shotPool = []; this.lineGeo = new THREE.BufferGeometry(); this.lineMax = 600;
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.lineMax * 6), 3)); this.lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.lineMax * 6), 3));
    this.lines = new THREE.LineSegments(this.lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })); this.lines.frustumCulled = false; this.scene.add(this.lines);
    this.trafficN = 36; this.traffic = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, emissive: 0x6fc8ff, emissiveIntensity: 0.22 }), this.trafficN); this.traffic.frustumCulled = false; this.scene.add(this.traffic);
    this.trafficState = Array.from({ length: this.trafficN }, (_, i) => ({ r: i % 3, u: Math.random() * 30, s: 1.5 + Math.random() }));
  }
  burst(x, y, h, color, n = 12, spd = 2, size = 0.25, life = 0.6, up = 1) {
    const c = new THREE.Color(color); const p0 = this.wp(x, y, h); n = Math.ceil(n * 0.5); size *= 0.8;
    for (let i = 0; i < n; i++) { if (this.parts.length >= this.pN) this.parts.shift(); const a = Math.random() * Math.PI * 2, b = Math.random() * up; this.parts.push({ p: p0.clone(), v: new THREE.Vector3(Math.cos(a) * spd * (0.4 + Math.random()), b * spd * 1.2, Math.sin(a) * spd * (0.4 + Math.random())), c, life, age: 0, size: size * (0.6 + Math.random() * 0.8), g: -3 }); }
  }
  ring(x, y, h, color, r1, life = 0.5, thick = 0.06) {
    let m = this.ringPool.pop(); if (!m) { m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; }
    m.material.color.set(color); m.position.copy(this.wp(x, y, h)); m.visible = true; this.scene.add(m); this.rings.push({ m, r1, life, age: 0 });
  }
  // 处理游戏事件 → 视觉效果
  onEvent(ev, g) {
    const R = this; const E = ev.e;
    switch (ev.type) {
      case 'kill': R.burst(E.x, E.y, 0.3, E.boss ? 0xffffff : this.enemyColor(E), E.boss ? 80 : 18, E.boss ? 4 : 2.2, E.boss ? 0.5 : 0.22, 0.7); R.ring(E.x, E.y, 0.12, this.enemyColor(E), E.boss ? 3 : 0.8, 0.45); break;
      case 'eshot': (this.fireFx = this.fireFx || new Map()).set(E.id, this.time); break;
      case 'surge': this.shake(0.8); R.ring(ev.x, ev.y, 0.2, 0xff5030, 2.6, 0.8, 0.12); R.burst(ev.x, ev.y, 0.5, 0xff5030, 70, 4, 0.35, 1.0); break;
      case 'spawn': if (E.boss) this.shake(1); R.ring(ev.x, ev.y, 0.3, ENTRY_COLORS[E.entry] || 0xffffff, E.boss ? 2.5 : 0.9, 0.5, 0.05); break;
      case 'leak': this.leakPulse = this.time; (this.leakedIds = this.leakedIds || new Set()).add(E.id); R.burst(E.x, E.y, 0.5, 0xff3040, 24, 2.5, 0.3, 0.8); R.ring(E.x, E.y, 0.15, 0xff3040, 1.4, 0.6); break;
      case 'boom': R.burst(ev.x, ev.y, 0.3, 0xc8a0ff, 22, 2.2, 0.28, 0.5); R.ring(ev.x, ev.y, 0.12, 0xd8b0ff, ev.r, 0.4); break;
      case 'hit': R.burst(ev.x, ev.y, ev.air ? 1.5 : 0.35, ev.kind === 'slow' ? 0xd36bff : 0x8ef0ff, 6, 1.6, 0.16, 0.3); break;
      case 'payload': R.burst(E.x, E.y, 0.3, 0xffe14d, 40, 3, 0.35, 0.7); R.ring(E.x, E.y, 0.15, 0xffa020, 1.6, 0.5); break;
      case 'replicate': R.burst(E.x, E.y, 0.2, 0xff4fa0, 10, 1.2, 0.2, 0.4); break;
      case 'reveal': R.burst(E.x, E.y, 0.35, 0xffe14d, 14, 1.4, 0.2, 0.5); R.ring(E.x, E.y, 0.2, 0xffe14d, 0.7, 0.4); break;
      case 'detect': R.ring(E.x, E.y, 0.2, 0xc8a0ff, 0.6, 0.3); break;
      case 'skill': { const t = ev.tower; R.ring(t.x, t.y, 0.2, t.type === 'repair' ? 0x6dffa8 : 0xffc94a, ev.r, 0.8, 0.1); R.ring(t.x, t.y, 0.4, 0xffffff, ev.r * 0.7, 0.6); R.burst(t.x, t.y, 0.8, t.type === 'repair' ? 0x6dffa8 : 0xffc94a, 40, 2.5, 0.3, 0.9); break; }
      case 'place': { const t = ev.tower; R.ring(t.x, t.y, this.cellTop(t.x, t.y) + 0.05, 0x8ef0ff, 0.8, 0.5); R.burst(t.x, t.y, this.cellTop(t.x, t.y) + 0.2, 0xbfefff, 16, 1.4, 0.18, 0.5); break; }
      case 'upgrade': { const t = ev.tower; R.ring(t.x, t.y, this.cellTop(t.x, t.y) + 0.05, 0xffffff, 1.0, 0.7); R.burst(t.x, t.y, this.cellTop(t.x, t.y) + 0.6, 0xfff0a0, 30, 1.8, 0.2, 0.8); const o = this.towerObjs.get(t.id); if (o) o.sig = ''; break; }
      case 'destroyed': { this.shake(0.35); const t = ev.tower; (this.destroyedIds = this.destroyedIds || new Set()).add(t.id); R.burst(t.x, t.y, this.cellTop(t.x, t.y) + 0.4, 0xff8040, 50, 3.2, 0.35, 0.9); R.burst(t.x, t.y, this.cellTop(t.x, t.y) + 0.3, 0x606878, 20, 2, 0.4, 1.2); R.ring(t.x, t.y, this.cellTop(t.x, t.y) + 0.05, 0xff6030, 1.6, 0.6); break; }
      case 'isolate': { const n = g.nodes[ev.node]; R.ring(n.x, n.y, 0.12, 0xff3050, 1.2, 0.6); R.burst(n.x, n.y, 0.5, 0xff3050, 20, 1.6, 0.2, 0.6); break; }
      case 'bypass': { const n = g.nodes[ev.node]; R.ring(n.x, n.y, 0.12, 0x40ffb0, 1.6, 0.8); R.burst(n.x, n.y, 0.4, 0x40ffb0, 30, 2.4, 0.22, 0.7); break; }
      case 'nodehit': { const n = g.nodes[ev.node]; R.burst(n.x, n.y, 0.5, 0xff7a2e, 10, 2, 0.22, 0.4); break; }
      case 'melee': { const t = ev.tower; R.burst((t.x + E.x) / 2, (t.y + E.y) / 2, 0.35, 0xff6080, 5, 1.2, 0.14, 0.25); break; }
      case 'surge': R.ring(ev.x, ev.y, 0.2, 0xff5030, 2.6, 0.8, 0.12); R.burst(ev.x, ev.y, 0.5, 0xff5030, 70, 4, 0.35, 1.0); break;
      case 'storm': R.ring(ev.x, ev.y, 0.3, 0xb06bff, 3, 0.9, 0.12); R.burst(ev.x, ev.y, 1.0, 0xd0a0ff, 60, 3.5, 0.3, 1.0); break;
      case 'swarm': R.burst(E.x, E.y, 0.6, 0xff4fa0, 40, 2.5, 0.25, 0.7); break;
      case 'phase': this.shake(1.2); (this.phaseFx = this.phaseFx || new Map()).set(E.id, this.time); R.ring(E.x, E.y, 0.2, 0xffffff, 3.5, 1.2, 0.1); R.burst(E.x, E.y, 1, this.enemyColor(E), 90, 4, 0.4, 1.2); break;
      case 'boss': R.ring(E.x, E.y, 0.2, 0xff3050, 3, 1.4); break;
      case 'pack': R.ring(E.x, E.y, 0.25, 0x36e0c0, 2, 0.6); break;
      case 'shieldbreak': R.burst(E.x, E.y, 0.35, 0x8ffff0, 12, 1.8, 0.18, 0.4); break;
      case 'encrypt': { const t = ev.tower; R.burst(t.x, t.y, this.cellTop(t.x, t.y) + 0.6, 0xff3b3b, 8, 1, 0.16, 0.5); break; }
      case 'item': { if (ev.k === 'downgrade') R.ring(ev.x, ev.y, 0.15, 0xffa040, 2.5, 0.8, 0.1); if (ev.k === 'restore') R.burst(ev.x, ev.y, 0.8, 0x6dffa8, 30, 1.6, 0.25, 0.8); if (ev.k === 'isolator') R.ring(ev.x, ev.y, 0.2, 0xb080ff, 1.2, 0.6); break; }
      case 'reroute': this.setRoutes(g.routes, ev.changed); this.ghostRoutes(ev.prev, ev.changed); break;
      case 'holeon': for (const c of ev.hole.cells) R.burst(c % this.map.w, (c / this.map.w) | 0, 0.3, ev.hole.kind === 'lock' ? 0xff2a6a : 0xb06bff, 12, 1.5, 0.25, 0.6); break;
    }
  }
  enemyColor(e) { return { worm: 0xff4fa0, flood: 0xff7a2e, trojan: 0xffe14d, ransom: 0xff3b3b, hotspot: 0xd36bff, packer: 0x36e0c0, wankui: 0xff5030, shenlou: 0xb06bff, zheying: 0xff2a6a }[e.type] || 0xffffff; }
  ghostRoutes(prev, changed) {
    if (!prev) return; this.ghosts = this.ghosts || [];
    prev.forEach((r, k) => { if (!changed[k]) return; const m = this.ribbon(r.cells, 0xff4060, k - (prev.length - 1) / 2, { dash: true, alpha: 0.9, y: 0.13 }); if (m) { this.world.add(m); this.ghosts.push({ m, t: 3.5 }); } });
  }
  // ================= 每帧同步 =================
  sync(g, dt, ui) {
    this.time += dt; const tm = this.time;
    for (const m of this.flowMats) m.uniforms.uTime.value = tm;
    for (const c of this.routeGroup.children) { c.material.uniforms.uTime.value = tm; if (c.userData.rev !== undefined) { c.userData.rev += dt * 14; c.material.uniforms.uRev.value = c.userData.rev; if (c.userData.rev > c.material.uniforms.uLen.value + 1) { c.material.uniforms.uRev.value = 9999; delete c.userData.rev; } } if (c.userData.flash > 0) { c.userData.flash -= dt; c.material.uniforms.uA.value = 1 + Math.sin(tm * 14) * 0.6; } else if (!this.previewGroup.children.length) c.material.uniforms.uA.value = 1; }
    for (const c of this.previewGroup.children) if (c.material.uniforms) c.material.uniforms.uTime.value = tm; else if (c.material) c.material.opacity = 0.35 + 0.3 * Math.sin(tm * 8);
    if (this.ghosts) { for (const gh of this.ghosts) { gh.t -= dt; gh.m.material.uniforms.uTime.value = tm; gh.m.material.uniforms.uA.value = Math.max(0, gh.t / 3.5) * (0.6 + 0.4 * Math.sin(tm * 10)); if (gh.t <= 0) { this.world.remove(gh.m); gh.m.geometry.dispose(); } } this.ghosts = this.ghosts.filter(x => x.t > 0); }
    if (this.exitCores) { const lp = this.leakPulse !== undefined ? tm - this.leakPulse : 9; for (const c of this.exitCores) { c.rotation.y += dt * (1.5 + (lp < 0.8 ? 12 : 0)); c.position.y = 1.5 + Math.sin(tm * 2) * 0.08; c.scale.setScalar(1 + (lp < 0.8 ? Math.sin(lp / 0.8 * Math.PI) * 0.6 : 0)); } }
    // 远景
    if (this.risers) { const p = this.risers.pos; for (let i = 0; i < this.risers.N; i++) { p[i * 3 + 1] += this.risers.spd[i] * dt; if (p[i * 3 + 1] > -1) p[i * 3 + 1] = -10; } this.risers.geo.attributes.position.needsUpdate = true; }
    if (this.streams) { const p = this.streams.pos; this.streams.seg.forEach((s, i) => { s[2] = (s[2] + s[3] * dt) % 1; const k = s[2]; const a = s[0], b = s[1]; p[i * 3] = a.x + (b.x - a.x) * k; p[i * 3 + 1] = a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * s[4]; p[i * 3 + 2] = a.z + (b.z - a.z) * k; }); this.streams.geo.attributes.position.needsUpdate = true; }
    this.animDecor(dt, tm); if (this.exitFans) for (const f of this.exitFans) f.rotation.y += dt * 9; this.syncWrecks(dt); this.syncNodes(g, tm); this.syncTraffic(g, dt); this.syncTowers(g, dt, tm); this.syncEnemies(g, dt, tm); this.syncShots(g, tm); this.syncOverlay(g, tm); this.syncFx(dt);
    this.updateCamera(); this.syncLabels();
  }
  syncNodes(g, tm) {
    for (const o of this.nodeObjs) {
      const n = g.nodes[o.n.id]; const closed = !!(n.struct || n.iso);
      const c = closed ? 0xff3050 : n.reiso > 0 ? (Math.sin(tm * 10) > 0 ? 0xffd040 : 0x604010) : 0x40ffb0;
      o.ringM.color.setHex(c); o.ringM.emissive.setHex(c);
      if (o.closed !== closed) { o.closed = closed; o.flipT = tm; } const fk = Math.min(1, (tm - (o.flipT || -9)) * 2.8); const wk = closed ? 1 - Math.pow(1 - fk, 3) : 1 - fk;
      o.wallM.opacity = (0.16 + 0.05 * Math.sin(tm * 4)) * (closed ? 1 : wk); o.wall.visible = wk > 0.01; o.wall.scale.set(1, Math.max(0.01, wk), 1); o.wall.position.y = 0.05 + 0.45 * wk; o.wall.rotation.y = tm * 0.5;
      o.iso.visible = !!n.iso; if (n.iso) { o.iso.rotation.y = tm * 2; o.iso.position.y = 0.45 + Math.sin(tm * 3) * 0.05; o.iso.scale.setScalar(n.isoHit && g.t - n.isoHit < 0.15 ? 1.15 : 1); }
      o.sw.visible = !n.struct; o.sw.rotation.y = closed ? 0 : tm * 0.3;
      o.label.classList.toggle('closed', closed); o.label.classList.toggle('cool', n.reiso > 0 && !closed);
      o.label.dataset.state = closed ? (n.iso ? `隔离器 ${Math.ceil(n.iso.t)}s` : (n.hold > 0.05 ? `已隔离 · 守住 ${Math.floor(n.hold)}/14s 得情报` : '已隔离')) : n.reiso > 0 ? `冷却 ${n.reiso.toFixed(1)}s` : '直通';
    }
  }
  syncTraffic(g, dt) {
    const o = new THREE.Object3D(); const R = g.routes;
    this.trafficState.forEach((s, i) => {
      const r = R[s.r % R.length]; if (!r || r.cells.length < 2) { o.scale.setScalar(0); o.updateMatrix(); this.traffic.setMatrixAt(i, o.matrix); return; }
      s.u += s.s * dt; if (s.u >= r.cells.length - 1) { s.u = 0; s.r = (s.r + 1) % R.length; }
      const k = Math.floor(s.u), f = s.u - k; const a = r.cells[k], b = r.cells[Math.min(k + 1, r.cells.length - 1)];
      const ax = a % this.map.w, ay = (a / this.map.w) | 0, bx = b % this.map.w, by = (b / this.map.w) | 0;
      const off = ((i % 5) - 2) * 0.08; o.position.copy(this.wp(ax + (bx - ax) * f + (by - ay) * off, ay + (by - ay) * f + (bx - ax) * off, 0.12)); o.scale.setScalar(1); o.rotation.y = Math.atan2(bx - ax, by - ay); o.updateMatrix(); this.traffic.setMatrixAt(i, o.matrix);
    });
    this.traffic.instanceMatrix.needsUpdate = true;
  }
  makeBar(w = 0.7) {
    const g = new THREE.Group(); const bg = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.04, 0.11), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false })); g.add(bg);
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.07), new THREE.MeshBasicMaterial({ color: 0x40ff90, depthTest: false })); fg.position.z = 0.001; g.add(fg);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.04), new THREE.MeshBasicMaterial({ color: 0x8ffff0, depthTest: false })); sh.position.set(0, 0.075, 0.002); g.add(sh);
    g.renderOrder = 20; bg.renderOrder = 20; fg.renderOrder = 21; sh.renderOrder = 22; g.userData = { fg, sh, w }; return g;
  }
  setBar(bar, f, sf, col) { const { fg, sh, w } = bar.userData; f = Math.max(0, Math.min(1, f)); fg.scale.x = Math.max(0.001, f); fg.position.x = -w * (1 - f) / 2; fg.material.color.setHex(col !== undefined ? col : (f > 0.5 ? 0x40ff90 : f > 0.25 ? 0xffc040 : 0xff4040)); sh.visible = sf > 0; if (sf > 0) { const s = Math.min(1, sf); sh.scale.x = s; sh.position.x = -w * (1 - s) / 2; } bar.quaternion.copy(this.camera.quaternion); }
  syncTowers(g, dt, tm) {
    const seen = new Set();
    for (const t of g.towers) {
      seen.add(t.id); let o = this.towerObjs.get(t.id); const sig = t.type + t.level + t.branch + t.facing;
      if (!o || o.sig !== sig) {
        if (o) this.dyn.remove(o.g);
        const grp = new THREE.Group(); const model = buildTower(t); const mw = new THREE.Group(); mw.scale.setScalar(1.22); mw.add(model); grp.add(mw); grp.position.copy(this.wp(t.x, t.y, this.cellTop(t.x, t.y)));
        const bar = this.makeBar(0.7); bar.position.y = t.type === 'gate' ? 1.35 : 1.15; grp.add(bar);
        const lock = new THREE.Group(); const lb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.17, 0.08), mats.glow(0xff3b3b)); lock.add(lb); const ls = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 12, Math.PI), mats.glow(0xff8080)); ls.position.y = 0.09; lock.add(ls); lock.position.y = 1.45; lock.visible = false; grp.add(lock);
        const shield = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), new THREE.MeshStandardMaterial({ color: 0x8ffff0, emissive: 0x40c0ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.18, depthWrite: false })); shield.position.y = 0.45; shield.visible = false; grp.add(shield);
        let sector = null;
        if (t.type === 'interceptor') { const def = TOWERS.interceptor; const r = def.range + (t.level >= 2 ? 0.4 : 0); const geo = new THREE.CircleGeometry(r, 32, -def.cone * Math.PI / 180, def.cone * 2 * Math.PI / 180); sector = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: t.branch === 'B' ? 0xd36bff : 0x8ef0ff, transparent: true, opacity: 0.03, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); sector.rotation.x = -Math.PI / 2; sector.rotation.z = -t.facing * Math.PI / 2; sector.position.y = -this.cellTop(t.x, t.y) + 0.08; grp.add(sector); }
        if (t.type === 'firewall' || t.type === 'gate') { const ct = g.map.cells; const hz = PASSABLE.has(ct[g.map.idx(Math.max(0, t.x - 1), t.y)]) || PASSABLE.has(ct[g.map.idx(Math.min(g.map.w - 1, t.x + 1), t.y)]); model.rotation.y = hz ? Math.PI / 2 : 0; }
        this.dyn.add(grp); o = { g: grp, model, bar, lock, shield, sector, sig, born: tm }; this.towerObjs.set(t.id, o);
      }
      const p = o.model.userData.parts; const enc = t.enc > 0;
      const k = Math.min(1, (tm - o.born) * 2.2); const ek = 1 - Math.pow(1 - k, 3); o.model.scale.set(0.6 + 0.4 * ek, ek, 0.6 + 0.4 * ek); o.model.parent.position.y = -(1 - ek) * 0.5; o.model.parent.rotation.y = (1 - ek) * 1.5;
      if (t.hitT > 0) { o.model.position.x = (Math.random() - 0.5) * 0.05; o.model.position.z = (Math.random() - 0.5) * 0.05; } else o.model.position.set(0, 0, 0);
      { const tk = Math.max(0, t.hitT / 0.2); if (tk > 0 && !o.flash) { o.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pMesh.material.map, color: 0xff3040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); o.flash.position.y = 0.5; o.flash.scale.setScalar(1.2); o.g.add(o.flash); } if (o.flash) { o.flash.visible = tk > 0.02; o.flash.material.opacity = tk * 0.55; } }
      this.setBar(o.bar, t.hp / t.maxHp, t.shield / 180); o.bar.visible = t.hp < t.maxHp || t.shield > 0 || this.showAllBars;
      o.lock.visible = enc; if (enc) { o.lock.rotation.y = tm * 3; o.lock.position.y = 1.45 + Math.sin(tm * 5) * 0.05; }
      o.shield.visible = t.shield > 0; if (t.shield > 0) o.shield.material.opacity = 0.12 + 0.08 * Math.sin(tm * 6);
      const since = t.atkT !== undefined ? g.t - t.atkT : 9;
      if (t.type === 'interceptor' && p.head) { const idle = g.t - (t.atkT !== undefined ? t.atkT : -9) > 1.6; if (idle) { o.scan = (o.scan || 0) + dt; t.aim += ((t.facing * Math.PI / 2 + Math.sin(o.scan * 0.9 + t.id) * 0.7) - t.aim) * Math.min(1, dt * 2); } else o.scan = 0; p.head.rotation.y = -t.aim; p.head.rotation.z = since < 0.18 ? Math.sin(since / 0.18 * Math.PI) * 0.12 : 0; p.barrel.position.x = since < 0.12 ? -0.08 * (1 - since / 0.12) : 0; if (enc) p.head.rotation.y += Math.sin(tm * 20) * 0.02; }
      if (t.type === 'sandbox' && p.cage) { p.cage.rotation.y += dt * (enc ? 0.1 : 0.8 + (since < 0.5 ? 4 : 0)); p.cage.rotation.x += dt * 0.3; const pulse = since < 0.35 ? Math.sin(since / 0.35 * Math.PI) : 0; p.cage.scale.setScalar(1 + pulse * 0.25); p.core.scale.setScalar(1 + pulse * 0.8); if (p.cage2) { p.cage2.rotation.y -= dt * 0.5; p.cage2.scale.setScalar(1 + pulse * 0.12); } }
      if (t.type === 'repair' && p.cross) { const healing = !enc && t.healing && t.healing.length && g.t - (t.atkT || -9) < 0.4; o.hs = (o.hs || 0) + (((healing ? 1 : 0)) - (o.hs || 0)) * Math.min(1, dt * 4); p.cross.rotation.y += dt * (enc ? 0.1 : 1.2 + o.hs * 4); p.cross.position.y = 0.82 + o.hs * 0.08 + Math.sin(tm * 2) * 0.02; p.rings.forEach((r, i) => { r.rotation.x = Math.sin(tm * (1.5 + o.hs * 2) + i) * 0.5; r.rotation.z = Math.cos(tm * (1.2 + o.hs * 2) + i) * 0.5; r.scale.setScalar(1 + o.hs * 0.12 * Math.sin(tm * 8 + i)); }); }
      if (t.type === 'honeypot' && p.lid) { const lure = g.enemies.some(e => e.alive && (e.lured === t.id || e.blockedBy === t.id)); o.lu = (o.lu || 0) + ((lure ? 1 : 0) - (o.lu || 0)) * Math.min(1, dt * 5); p.lid.position.y = 0.64 + (Math.sin(tm * 3) * 0.5 + 0.5) * 0.06 + o.lu * 0.22; p.lid.rotation.x = o.lu * 0.5; p.lid.rotation.y = tm * (1 + o.lu * 3); p.orb.rotation.y = tm * (0.8 + o.lu * 2); p.honey.scale.set(1 + o.lu * 0.15, 0.7 + Math.sin(tm * 4) * 0.08 + o.lu * 0.3, 1 + o.lu * 0.15); }
      if (t.type === 'gate' && p.bars) { const hit = t.hitT > 0; p.bars.forEach((b, i) => { b.position.x = Math.sin(tm * 2 + i) * 0.03 + (hit ? (Math.random() - 0.5) * 0.06 : 0); b.visible = !hit || Math.random() > 0.25; }); p.lock.rotation.y = tm; }
      if (t.type === 'firewall' && p.flames) { p.flames.forEach((f, i) => { f.scale.y = 0.7 + 0.5 * Math.abs(Math.sin(tm * 6 + i * 1.7)) + (since < 0.2 ? 0.8 : 0); }); if (p.wall) p.wall.position.z = since < 0.15 ? 0.05 : 0; }
      if (enc) o.model.rotation.z = Math.sin(tm * 30) * 0.01;
    }
    for (const [id, o] of this.towerObjs) if (!seen.has(id)) { this.towerObjs.delete(id); if (this.destroyedIds && this.destroyedIds.has(id)) { (this.wrecks = this.wrecks || []).push({ o, t: 0.9, dir: id % 2 ? 1 : -1 }); } else this.dyn.remove(o.g); }
  }
  syncEnemies(g, dt, tm) {
    const seen = new Set();
    for (const e of g.enemies) {
      if (!e.alive) continue; seen.add(e.id); let o = this.enemyObjs.get(e.id);
      if (!o) { const grp = new THREE.Group(); const model = buildEnemy(e); grp.add(model); const bar = this.makeBar(e.boss ? 1.6 : 0.55); bar.position.y = e.boss ? 2.6 : 0.85; grp.add(bar); const disc = new THREE.Mesh(new THREE.RingGeometry(e.boss ? 0.6 : 0.12, e.boss ? 1.1 : 0.34, 24), new THREE.MeshBasicMaterial({ color: 0xff2050, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; disc.position.y = e.flying ? -1.6 : 0.07; grp.add(disc); this.dyn.add(grp); o = { g: grp, model, bar, disc, born: tm, ang: e.ang }; this.enemyObjs.set(e.id, o); }
      o.disc.visible = !((e.disguised || e.latent) && e.revealT <= 0);
      const p = o.model.userData.parts; const ground = this.cellTopAt(e.x, e.y);
      const hy = e.flying ? 1.7 + Math.sin(tm * 3 + e.id) * 0.12 : ground;
      o.g.position.copy(this.wp(e.x, e.y, hy));
      let da = -e.ang - o.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; o.ang += da * Math.min(1, dt * 10); o.model.rotation.y = o.ang;
      const k = Math.min(1, (tm - o.born) * 4); o.model.scale.setScalar((e.boss ? 1.4 : 1.35) * k);
      this.setBar(o.bar, e.hp / e.maxHp, e.shield / (e.boss ? 300 : 70), e.boss ? 0xff3050 : undefined); o.bar.visible = e.hp < e.maxHp || e.shield > 0 || e.boss;
      if (e.flying) o.bar.position.y = 0.4;
      p.bubble.visible = e.shield > 0; if (e.shield > 0) p.bubble.material.opacity = 0.11 + 0.04 * Math.sin(tm * 8);
      const moving = !e.blockedBy && e.trapT <= 0 && !(e.nodeT !== null && e.nodeT !== undefined && e.prog === 0);
      o.lean = (o.lean || 0) + (Math.max(-0.35, Math.min(0.35, -da * 2.2)) - (o.lean || 0)) * Math.min(1, dt * 6); p.body.rotation.x = e.flying ? o.lean * 1.6 : o.lean;
      if (e.boss && this.phaseFx && this.phaseFx.has(e.id)) { const pk = (tm - this.phaseFx.get(e.id)) / 1.4; if (pk < 1) { o.model.scale.multiplyScalar(1 + 0.35 * Math.sin(pk * Math.PI)); o.model.rotation.y += (1 - Math.cos(pk * Math.PI)) * Math.PI; o.model.position.y = Math.sin(pk * Math.PI) * 0.8; } else { o.model.position.y = 0; this.phaseFx.delete(e.id); } }
      const lunge = e.lunge !== undefined ? g.t - e.lunge : 9; p.body.position.x = lunge < 0.25 ? Math.sin(lunge / 0.25 * Math.PI) * 0.18 : 0;
      p.body.position.y = e.trapT > 0 ? 0 : 0;
      { const hk = Math.max(0, e.hitT / 0.15); p.body.scale.set(1 + hk * 0.16, 1 - hk * 0.2, 1 + hk * 0.16); p.body.position.x -= hk * 0.07;
        if (hk > 0 && !o.flash) { o.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pMesh.material.map, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); o.flash.position.y = e.boss ? 0.9 : e.flying ? 0 : 0.3; o.flash.scale.setScalar(e.boss ? 2.2 : 0.75); o.g.add(o.flash); }
        if (o.flash) { o.flash.visible = hk > 0.02; o.flash.material.opacity = hk * 0.75; } }
      const ph = tm * (moving ? 10 : 3) + e.id;
      switch (e.type) {
        case 'worm': p.segs.forEach((s, i) => { s.position.z = Math.sin(ph - i * 0.9) * 0.07 * (i ? 1 : 0.5); s.position.y = 0.14 + Math.abs(Math.sin(ph - i * 0.9)) * 0.03; }); break;
        case 'flood': if (p.fcore) { p.fcore.rotation.y = tm * 0.8; p.fcore.rotation.x = tm * 0.5; } p.balls.forEach((b, i) => { b.rotation.set(tm * 2 + i, tm * 1.3 + i, 0); const bp = b.userData.base; b.position.set(bp.x + Math.sin(ph * 0.7 + i) * 0.04, bp.y + Math.abs(Math.sin(ph * 0.5 + i * 2)) * 0.06, bp.z + Math.cos(ph * 0.6 + i) * 0.04); }); break;
        case 'trojan': { const rev = !e.disguised || e.revealT > 0; o.op = (o.op || 0) + ((rev ? 1 : 0) - (o.op || 0)) * Math.min(1, dt * 6); const open = o.op; p.core.visible = open > 0.15; p.core.scale.setScalar(Math.max(0.01, open)); p.cube.visible = open < 0.6; p.cube.scale.setScalar(Math.max(0.01, 1 - open)); p.tag.visible = open < 0.3; p.petals.forEach(pv => { pv.rotation.z = -open * 0.9; }); p.core.rotation.y = tm * 4; p.pkt.position.y = Math.abs(Math.sin(ph * 0.5)) * 0.04; p.cube.material = rev ? p.cube.material : p.cube.material; break; }
        case 'ransom': { const fk = this.fireFx && this.fireFx.has(e.id) ? (tm - this.fireFx.get(e.id)) / 0.4 : 9; const fp = fk < 1 ? Math.sin(fk * Math.PI) : 0; p.lock.rotation.y = tm * 2 + fp * 3; p.lock.position.y = 0.85 + Math.sin(tm * 3 + e.id) * 0.05 + fp * 0.25; p.lock.scale.setScalar(1 + fp * 0.6); p.ring.rotation.y = tm * (1 + fp * 8); p.ring.scale.setScalar(1 + fp * 0.4); p.body.rotation.z = (moving ? Math.sin(ph) * 0.05 : 0) - fp * 0.25; break; }
        case 'hotspot': p.arcs.forEach((a, i) => { const s = 1 + ((tm * 2 + i * 0.33) % 1) * 0.4; a.scale.setScalar(s); }); p.wing.rotation.y = tm * 2; p.wing.children.forEach((c, i) => { if (i % 2) c.rotation.y = tm * 30; }); p.body.rotation.z = Math.sin(tm * 3 + e.id) * 0.08; p.shadow.position.y = -hy + ground + 0.02; break;
        case 'packer': p.plates.forEach((pv, i) => { pv.rotation.y = i * Math.PI / 2 + tm * 1.2; pv.children[0].position.x = 0.2 + (e.shield > 0 ? 0.05 : 0); }); p.core.rotation.y = tm * 2; break;
        case 'wankui': p.bots.forEach(b => { const [a, r, y, s] = b.userData.o; const aa = a + tm * s; b.position.set(Math.cos(aa) * (r + (e.phase ? 0.3 : 0)), 0.75 + y + Math.sin(tm * 2 + a) * 0.1, Math.sin(aa) * (r + (e.phase ? 0.3 : 0))); b.rotation.set(tm + a, tm * 0.7, 0); }); p.crown.rotation.z = tm; p.eye.scale.setScalar(e.warn ? 1.4 + Math.sin(tm * 20) * 0.2 : 1); break;
        case 'shenlou': p.crys.rotation.y = tm * 0.6; p.crys.material.opacity = 0.7 + 0.18 * Math.sin(tm * 5); if (p.inner) p.inner.rotation.set(tm * 2, tm * 3, 0); if (p.ghosts) p.ghosts.forEach((gh, i) => { const sg = i ? 1 : -1; gh.position.z = sg * (0.85 + 0.3 * Math.sin(tm * 1.7 + i)); gh.position.x = Math.sin(tm * 1.3 + i * 2) * 0.2; gh.visible = Math.sin(tm * 6.3 + i * 2.1) > -0.5; gh.rotation.y = -tm * (0.6 + i * 0.3); }); p.shards.forEach((s, i) => { const a = s.userData.a + tm * (e.phase ? 2 : 0.8); s.position.set(Math.cos(a) * 0.85, 1 + Math.sin(tm * 2 + i) * 0.3, Math.sin(a) * 0.85); s.rotation.set(tm * 2 + i, tm, 0); }); p.halo.scale.setScalar(1 + Math.sin(tm * 3) * 0.08); break;
        case 'zheying': { p.core.rotation.y = Math.sin(tm * 0.8) * 0.15; p.core.position.y = 0.85 + Math.sin(tm * 2) * 0.04; if (p.wings) p.wings.forEach(wg => { wg.rotation.x = wg.userData.s * (0.15 + Math.sin(tm * 3) * 0.2 + (e.phase >= 2 ? 0.25 : 0)); }); p.plates.visible = e.phase >= 1; p.plates.rotation.y = -tm * 0.6; const lat = e.latent && e.revealT <= 0; o.model.traverse(m => { if (m.isMesh && m.material && !m.userData.keep) { m.material.transparent = true; m.material.opacity = lat ? 0.35 : 1; } }); p.spikes.forEach((s, i) => s.scale.setScalar(e.phase >= 2 ? 1.4 + Math.sin(tm * 10 + i) * 0.2 : 1)); p.tail.forEach((s, i) => { s.position.z = Math.sin(tm * 3 - i) * 0.15; }); break; }
      }
      if (e.trapT > 0) { p.body.rotation.y = Math.sin(tm * 25) * 0.08; }
      const stc = e.trapT > 0 ? 0xffc94a : e.markT > 0 ? 0xff3050 : e.slowT > 0 ? 0xd36bff : (e.disguised && e.revealT > 0) ? 0xffe14d : 0;
      if (stc) { if (!o.st) { o.st = new THREE.Mesh(new THREE.TorusGeometry(e.boss ? 0.95 : 0.34, 0.03, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); o.st.rotation.x = Math.PI / 2; o.g.add(o.st); } o.st.visible = true; o.st.material.color.setHex(stc); o.st.position.y = e.flying ? -1.5 : 0.06; o.st.scale.setScalar(1 + 0.12 * Math.sin(tm * 8)); if (e.trapT > 0) { o.st.position.y = 0.06 + Math.abs(Math.sin(tm * 4)) * 0.3; } } else if (o.st) o.st.visible = false;
      o.last = { x: e.x, y: e.y, hy };
    }
    for (const [id, o] of this.enemyObjs) if (!seen.has(id)) { this.enemyObjs.delete(id); const ge = g.enemies.find(x => x.id === id); this.dying.push({ o, t: 0.55, leaked: this.leakedIds && this.leakedIds.has(id) }); }
    for (const d of this.dying) { d.t -= dt; const k = Math.max(0, d.t / 0.55); d.o.bar.visible = false; if (d.o.disc) d.o.disc.visible = false; if (d.o.st) d.o.st.visible = false;
      const body = d.o.model.userData.parts.body; body.children.forEach((c, i) => { if (!c.userData.dv) { const a = i * 2.4 + 1; c.userData.dv = new THREE.Vector3(Math.cos(a), 1.2 + (i % 3) * 0.5, Math.sin(a)).multiplyScalar(1.6); } c.position.addScaledVector(c.userData.dv, dt); c.userData.dv.y -= dt * 6; c.rotation.x += dt * 9; c.rotation.z += dt * 7; c.scale.multiplyScalar(0.94); });
      if (d.leaked) { d.o.g.position.y += dt * 2.5; } if (d.t <= 0) this.dyn.remove(d.o.g); }
    this.dying = this.dying.filter(d => d.t > 0);
  }
  syncWrecks(dt) { for (const w of this.wrecks || []) { w.t -= dt; w.o.g.position.y -= dt * 0.6; w.o.model.rotation.z += dt * 0.9 * w.dir; w.o.model.rotation.x += dt * 0.5; w.o.bar.visible = false; w.o.lock.visible = false; w.o.shield.visible = false; if (w.t <= 0) this.dyn.remove(w.o.g); } if (this.wrecks) this.wrecks = this.wrecks.filter(w => w.t > 0); }
  cellTopAt(x, y) { return LINK_H; }
  syncShots(g, tm) {
    let n = 0; const pool = this.shotPool;
    const get = (kind) => { let m = pool[n]; if (!m) { m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); pool.push(m); this.scene.add(m); } m.visible = true; n++; return m; };
    const lp = this.lineGeo.attributes.position.array, lc = this.lineGeo.attributes.color.array; let ln = 0;
    const line = (a, b, c1, c2) => { if (ln >= this.lineMax) return; lp.set([a.x, a.y, a.z, b.x, b.y, b.z], ln * 6); lc.set([c1.r, c1.g, c1.b, c2.r, c2.g, c2.b], ln * 6); ln++; };
    const C = (h) => new THREE.Color(h);
    for (const s of g.shots) {
      const k = s.dur > 0 ? 1 - Math.max(0, s.t) / s.dur : 1; let tx = s.tx, ty = s.ty, th = 0.35;
      if (s.target !== undefined && s.kind !== 'ransom') { const e = g.enemies.find(e => e.id === s.target); if (e) { tx = e.x; ty = e.y; th = e.flying ? 1.7 : 0.35; } }
      if (s.kind === 'ransom') { const t = g.towers.find(t => t.id === s.target); if (t) { tx = t.x; ty = t.y; th = this.cellTop(t.x, t.y) + 0.5; } }
      const fh = s.kind === 'ransom' ? 0.8 : s.kind === 'aoe' ? 1.0 : 0.85;
      const from = this.wp(s.fx, s.fy, fh + (s.kind === 'ransom' ? 0 : this.cellTop(Math.round(s.fx), Math.round(s.fy))));
      const to = this.wp(tx, ty, th);
      if (s.kind === 'bolt' || s.kind === 'slow' || s.kind === 'ransom') {
        const m = get(); const p = from.clone().lerp(to, k); if (s.kind === 'ransom') p.y += Math.sin(k * Math.PI) * 0.6; m.position.copy(p); m.rotation.set(0, 0, 0); if (s.kind === 'ransom') m.scale.setScalar(0.1 + 0.02 * Math.sin(tm * 25)); else { m.scale.set(0.035, 0.035, 0.22); m.lookAt(to); }
        m.material.color.setHex(s.kind === 'slow' ? 0xd36bff : s.kind === 'ransom' ? 0xff3b3b : 0x8ef0ff); m.material.opacity = 1;
        const tail = from.clone().lerp(to, Math.max(0, k - 0.18)); if (s.kind === 'ransom') tail.y += Math.sin(Math.max(0, k - 0.18) * Math.PI) * 0.6;
        line(tail, p, C(0x000000), C(s.kind === 'slow' ? 0xd36bff : s.kind === 'ransom' ? 0xff3b3b : 0x8ef0ff));
        if (s.kind === 'ransom') line(from, to, C(0x300008), C(0x601010));
      } else if (s.kind === 'aoe') {
        const m = get(); const p = from.clone().lerp(to, k); p.y += Math.sin(k * Math.PI) * 1.6; m.position.copy(p); m.rotation.set(0, 0, 0); m.scale.setScalar(0.11 + 0.02 * Math.sin(tm * 30)); m.material.color.setHex(0xd8b0ff); m.material.opacity = 1;
        for (let q = 1; q <= 3; q++) { const kk = Math.max(0, k - q * 0.06); const tq = get(); const pq = from.clone().lerp(to, kk); pq.y += Math.sin(kk * Math.PI) * 1.6; tq.position.copy(pq); tq.rotation.set(0, 0, 0); tq.scale.setScalar(0.07 - q * 0.015); tq.material.color.setHex(0x9a70e0); tq.material.opacity = 0.7 - q * 0.18; }
      } else if (s.kind === 'beam' || s.kind === 'fw') {
        const life = Math.max(0, (s.end - g.t) / s.dur); const m = get(); const mid = from.clone().lerp(to, 0.5); m.position.copy(mid);
        const len = from.distanceTo(to); m.scale.set(0.05 * life + 0.01, 0.05 * life + 0.01, len / 2); m.lookAt(to); m.material.color.setHex(s.kind === 'beam' ? 0xaff8ff : 0x5cf2ff); m.material.opacity = life;
        line(from, to, C(s.kind === 'beam' ? 0xffffff : 0x5cf2ff), C(0x5cf2ff));
      }
    }
    // 阻挡 / 攻击 / 治疗关系线
    for (const e of g.enemies) {
      if (!e.alive) continue;
      if (e.blockedBy) { const t = g.towers.find(t => t.id === e.blockedBy); if (t) line(this.wp(t.x, t.y, this.cellTop(t.x, t.y) + 0.35), this.wp(e.x, e.y, 0.3), C(0xff9040), C(0xff3050)); }
      else if (e.lured) { const t = g.towers.find(t => t.id === e.lured); if (t) line(this.wp(t.x, t.y, 0.5), this.wp(e.x, e.y, 0.3), C(0xffc94a), C(0x403010)); }
      if (e.nodeT !== null && e.nodeT !== undefined) { const n = g.nodes[e.nodeT]; line(this.wp(n.x, n.y, 0.4), this.wp(e.x, e.y, 0.4), C(0xff7a2e), C(0xff3020)); }
    }
    for (const t of g.towers) if (t.type === 'repair' && t.healing && t.enc <= 0 && g.t - (t.atkT || -9) < 0.3) for (const id of t.healing) { const o = g.towers.find(x => x.id === id); if (!o) continue; const a = this.wp(t.x, t.y, this.cellTop(t.x, t.y) + 0.82), b = this.wp(o.x, o.y, this.cellTop(o.x, o.y) + 0.5); line(a, b, C(0x6dffa8), C(0x20ff80)); const m = get(); m.rotation.set(0, 0, 0); m.position.copy(a.clone().lerp(b, (tm * 1.5) % 1)); m.scale.setScalar(0.06); m.material.color.setHex(0x6dffa8); m.material.opacity = 1; }
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
    for (let i = ln; i < this.lineMax; i++) { lp.fill(0, i * 6, i * 6 + 6); }
    this.lineGeo.attributes.position.needsUpdate = true; this.lineGeo.attributes.color.needsUpdate = true; this.lineGeo.setDrawRange(0, ln * 2);
  }
  syncOverlay(g, tm) {
    // 黑洞 / 锁死 / 预警 / 协议降级
    const O = this.overlay; const key = g.holes.map(h => h.cells.join() + h.active).join('|') + '#' + g.downgrades.map(d => d.cells.join()).join('|') + '#' + g.enemies.filter(e => e.warn).map(e => e.warn.node).join();
    if (key !== this.ovKey) {
      this.ovKey = key; while (O.children.length) O.remove(O.children[0]); this.ovItems = []; for (const l of this.warnLabels || []) l.remove(); this.warnLabels = [];
      for (const h of g.holes) { const c = h.cells[Math.floor(h.cells.length / 2)]; const l = this.addLabel('warn', (h.active ? '' : '⚠ 预警 · ') + h.name + (h.active ? ' · 生效中' : ''), c % this.map.w, (c / this.map.w) | 0, 1.0); this.warnLabels.push(l); }
      for (const e of g.enemies) if (e.warn) { const n = g.nodes[e.warn.node]; this.warnLabels.push(this.addLabel('warn', '⚠ 预警 · 洪峰冲击', n.x, n.y, 1.2)); }
      for (const h of g.holes) for (const c of h.cells) {
        const x = c % this.map.w, y = (c / this.map.w) | 0; const col = h.kind === 'lock' ? 0xff2a6a : 0xa060ff;
        const m = new THREE.Mesh(h.active ? (h.kind === 'lock' ? new THREE.BoxGeometry(0.9, 0.9, 0.9) : new THREE.CircleGeometry(0.46, 32)) : new THREE.PlaneGeometry(0.94, 0.94), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, wireframe: h.active && h.kind === 'lock' }));
        if (!(h.active && h.kind === 'lock')) m.rotation.x = -Math.PI / 2; m.position.copy(this.wp(x, y, h.active && h.kind === 'lock' ? 0.5 : 0.14)); O.add(m); this.ovItems.push({ m, kind: h.active ? h.kind : 'warn' });
        if (h.active && h.kind === 'hole') { const v = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 24), mats.glow(0xd0a0ff)); v.rotation.x = Math.PI / 2; v.position.copy(this.wp(x, y, 0.2)); O.add(v); this.ovItems.push({ m: v, kind: 'vortex' }); }
      }
      for (const d of g.downgrades) for (const c of d.cells) { const x = c % this.map.w, y = (c / this.map.w) | 0; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.copy(this.wp(x, y, 0.13)); O.add(m); this.ovItems.push({ m, kind: 'dg' }); }
      for (const e of g.enemies) if (e.warn) { const n = g.nodes[e.warn.node]; const m = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.05, 32), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.copy(this.wp(n.x, n.y, 0.15)); O.add(m); this.ovItems.push({ m, kind: 'warn' }); }
    }
    for (const it of this.ovItems || []) { if (it.kind === 'warn') it.m.material.opacity = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(tm * 14)); else if (it.kind === 'vortex') it.m.rotation.z = tm * 6; else if (it.kind === 'lock') it.m.rotation.y = tm; else if (it.kind === 'dg') it.m.material.opacity = 0.16 + 0.06 * Math.sin(tm * 4); else if (it.kind === 'hole') it.m.material.opacity = 0.6; }
  }
  syncFx(dt) {
    const o = new THREE.Object3D(); const q = this.camera.quaternion; let n = 0;
    for (const p of this.parts) { p.age += dt; if (p.age > p.life) continue; p.v.y += p.g * dt; p.p.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - dt * 2); const k = 1 - p.age / p.life; o.position.copy(p.p); o.quaternion.copy(q); o.scale.setScalar(p.size * (0.4 + k)); o.updateMatrix(); this.pMesh.setMatrixAt(n, o.matrix); this.pMesh.setColorAt(n, p.c.clone().multiplyScalar(k * 0.6)); n++; if (n >= this.pN) break; }
    this.parts = this.parts.filter(p => p.age <= p.life);
    this.pMesh.count = n; this.pMesh.instanceMatrix.needsUpdate = true; if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
    for (const r of this.rings) { r.age += dt; const k = r.age / r.life; r.m.scale.setScalar(0.1 + r.r1 * Math.sqrt(k)); r.m.material.opacity = Math.max(0, 0.55 * (1 - k)); if (k >= 1) { r.m.visible = false; this.scene.remove(r.m); this.ringPool.push(r.m); } }
    this.rings = this.rings.filter(r => r.age < r.life);
  }
  syncLabels() {
    for (const d of this.labels.children) { const [x, y, h] = d._p; const [sx, sy, z] = this.project(x, y, h); if (z > 1) { d.style.display = 'none'; continue; } d.style.display = ''; d.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`; }
  }
  render() { this.composer.render(); }
}