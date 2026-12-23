// 场景装配：静态合批、实例化、陆地距离场、地面水洼图
import * as THREE from 'three';
import { Batch, K, F } from '../core/build.js';
import { makeUber } from '../render/uber.js';
import { U, LAY } from '../render/pipeline.js';
import { glassVS, glassFS } from '../render/fx.js';
import { smooth, Rng } from '../core/util.js';
import { H } from '../layout.js';

export class World {
  constructor(scene, pipe) {
    this.scene = scene; this.pipe = pipe; this.s = new Batch('static'); this.d = new Batch('double'); this.g = new Batch('glass');
    this.land = []; this.puddles = []; this.shafts = []; this.drips = []; this.beads = []; this.puffs = []; this.perches = []; this.lampTops = [];
    this.glassMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: glassVS, fragmentShader: glassFS, uniforms: U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  }
  mesh(batch, parent = this.scene, o = {}) {
    const m = new THREE.Mesh(batch.toGeometry()); const side = o.double ? THREE.DoubleSide : THREE.FrontSide;
    this.pipe.addOpaque(m, makeUber(U, { side }), makeUber(U, { side: THREE.DoubleSide, depth: true })); m.layers.set(o.layer || 0); if (o.nocull) m.frustumCulled = false; parent.add(m); return m;
  }
  glass(batch, parent = this.scene, order = 5) { const m = new THREE.Mesh(batch.toGeometry(), this.glassMat); m.layers.set(LAY.FX); m.renderOrder = order; m.frustumCulled = false; parent.add(m); return m; }
  // list: [{p:[x,y,z], r:[rx,ry,rz], s:num|[x,y,z], c:[r,g,b](0..2), m:Matrix4}]
  inst(batch, list, o = {}) {
    const g = batch.toGeometry(); const n = list.length; const m = new THREE.InstancedMesh(g, null, n); const a = new Float32Array(n * 4); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach((l, i) => { if (l.m) m.setMatrixAt(i, l.m); else { const s = l.s === undefined ? 1 : l.s; e.set(...(l.r || [0, 0, 0]), 'YXZ'); q.setFromEuler(e); M.compose(new THREE.Vector3(...l.p), q, Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); m.setMatrixAt(i, M); } const c = l.c || [1, 1, 1]; a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = l.h === undefined ? (i * 0.61803) % 1 : l.h; });
    g.setAttribute('aInst', new THREE.InstancedBufferAttribute(a, 4)); const side = o.double ? THREE.DoubleSide : THREE.FrontSide;
    this.pipe.addOpaque(m, makeUber(U, { side, inst: true }), makeUber(U, { side: THREE.DoubleSide, depth: true, inst: true })); m.frustumCulled = false; m.layers.set(o.layer || 0); (o.parent || this.scene).add(m); return m;
  }
  // 水面处的陆地轮廓（用于岸边泡沫）
  landPoly(pts, en = 0) { this.land.push({ pts, en }); }
  landCircle(x, z, r, en = 0) { this.land.push({ x, z, r, en }); }
  buildSdf() {
    const N = 512; const inside = new Uint8Array(N * N), en = new Float32Array(N * N);
    const pip = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    for (const l of this.land) {
      let x0, x1, z0, z1; if (l.pts) { x0 = Math.min(...l.pts.map(p => p[0])); x1 = Math.max(...l.pts.map(p => p[0])); z0 = Math.min(...l.pts.map(p => p[1])); z1 = Math.max(...l.pts.map(p => p[1])); } else { x0 = l.x - l.r; x1 = l.x + l.r; z0 = l.z - l.r; z1 = l.z + l.r; }
      const f = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + H) / (2 * H) * N)));
      for (let j = f(z0); j <= f(z1); j++) for (let i = f(x0); i <= f(x1); i++) { const x = (i + .5) / N * 2 * H - H, z = (j + .5) / N * 2 * H - H; if (l.pts ? pip(l.pts, x, z) : (x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) { inside[j * N + i] = 1; en[j * N + i] = Math.max(en[j * N + i], l.en); } }
    }
    // 近似距离变换（两遍 8SSED），同时携带最近陆地的能量
    const dx = new Int16Array(N * N).fill(999), dy = new Int16Array(N * N).fill(999); for (let i = 0; i < N * N; i++) if (inside[i]) { dx[i] = 0; dy[i] = 0; }
    const e2 = en.slice(); const cmp = (i, j, oi, oj) => { const a = i + oi, b = j + oj; if (a < 0 || b < 0 || a >= N || b >= N) return; const q = b * N + a, k = j * N + i; const nx = dx[q] + Math.abs(oi), ny = dy[q] + Math.abs(oj); if (nx * nx + ny * ny < dx[k] * dx[k] + dy[k] * dy[k]) { dx[k] = nx; dy[k] = ny; e2[k] = e2[q]; } };
    for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { cmp(i, j, -1, 0); cmp(i, j, 0, -1); cmp(i, j, -1, -1); cmp(i, j, 1, -1); } for (let i = N - 1; i >= 0; i--) cmp(i, j, 1, 0); }
    for (let j = N - 1; j >= 0; j--) { for (let i = N - 1; i >= 0; i--) { cmp(i, j, 1, 0); cmp(i, j, 0, 1); cmp(i, j, 1, 1); cmp(i, j, -1, 1); } for (let i = 0; i < N; i++) cmp(i, j, -1, 0); }
    const px = 2 * H / N; const data = new Float32Array(N * N * 4); for (let k = 0; k < N * N; k++) { const d = Math.hypot(dx[k], dy[k]) * px; data[k * 4] = Math.min(1, d / 8); data[k * 4 + 1] = e2[k] * smooth(3.2, .4, d); data[k * 4 + 3] = 1; }
    this.sdf = { N, data }; const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uSdf.value = t;
  }
  puddle(x, z, rx, rz, a = 0) { this.puddles.push([x, z, rx, rz, a]); }
  buildGround() {
    const N = 512, d = new Float32Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) / N * 48 - 24, z = (j + .5) / N * 48 - 24; let s = 0; for (const [px, pz, rx, rz, a] of this.puddles) { const c = Math.cos(a), q = Math.sin(a), X = (x - px) * c + (z - pz) * q, Z = -(x - px) * q + (z - pz) * c; const e = Math.hypot(X / rx, Z / rz); s += .5 * Math.exp(-(e * e - 1) * 1.1) * (e < 2.6 ? 1 : 0); } const k = (j * N + i) * 4; d[k] = Math.min(1, s); d[k + 3] = 1; }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uGround.value = t;
  }
}
// —— 常用小件 ——
export function prismXY(b, pts, z0, z1, o) { b.push().RX(Math.PI / 2); b.prism(pts.map(([x, y]) => [x, -y]), z0, z1, o); b.pop(); }
export function prismZY(b, pts, x0, x1, o) { b.push().RY(-Math.PI / 2).RX(Math.PI / 2); b.prism(pts.map(([z, y]) => [z, -y]), -x1, -x0, o); b.pop(); }
export function cap(b, pts, y, o) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } const P = a < 0 ? pts.slice().reverse() : pts; const tri = THREE.ShapeUtils.triangulateShape(P.map(q => new THREE.Vector2(q[0], q[1])), []); const pos = [], nor = [], idx = []; for (const p of P) { pos.push(p[0], y, p[1]); nor.push(0, 1, 0); } for (const t of tri) idx.push(t[0], t[2], t[1]); return b.raw(pos, nor, null, idx, o); }
// 旧轮胎（轴向 axis）
export function tyre(b, x, y, z, R = .3, r = .105, axis = 'x', c = 0x3a4245) { b.group(() => { b.torus(x, y, z, R - r * .6, r, { axis, seg: 28, rs: 10, c, k: K.RUBBER }); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, q = R + r * .30; const p = [Math.cos(a) * q, Math.sin(a) * q]; const P = axis === 'x' ? [x, y + p[0], z + p[1]] : axis === 'z' ? [x + p[0], y + p[1], z] : [x + p[0], y, z + p[1]]; b.push().T(...P); if (axis === 'x') b.RX(-a - 0); else if (axis === 'z') b.RZ(a); else b.RY(-a); const w = r * 1.25; axis === 'x' ? b.box(0, -.012, 0, w, .024, .05, { c: 0x30383b, k: K.RUBBER, b: .006 }) : axis === 'z' ? b.box(0, -.025, 0, .024, .05, w, { c: 0x30383b, k: K.RUBBER, b: .006 }) : b.box(0, -w / 2, 0, .024, w, .05, { c: 0x30383b, k: K.RUBBER, b: .006 }); b.pop(); } }); }
// 橙白救生圈
export function lifeRing(b, x, y, z, R, axis = 'z') { b.group(() => { for (let i = 0; i < 8; i++) b.torus(x, y, z, R, R * .235, { axis, seg: 6, rs: 12, a0: i * Math.PI / 4 + .39, arc: Math.PI / 4, c: i % 2 ? 0xf7f6ee : 0xf0813f, k: K.PLAIN }); for (let i = 0; i < 4; i++) { const pts = []; for (let j = 0; j <= 6; j++) { const a = i * Math.PI / 2 + .1 + j / 6 * (Math.PI / 2 - .2), q = R * (1.28 + .10 * Math.sin(j / 6 * Math.PI)); const u = Math.cos(a) * q, v = Math.sin(a) * q; pts.push(axis === 'z' ? [x + u, y + v, z] : axis === 'x' ? [x, y + u, z + v] : [x + u, y, z + v]); } b.tube(pts, .012, { seg: 5, c: 0xf3efe0, k: K.ROPE, p: .8 }); } }); }
export function fishBox(b, x, y, z, ry, c, o = {}) { // 敞口鱼箱
  const w = o.w || .82, h = o.h || .26, d = o.d || .5; b.push().T(x, y, z).RY(ry); b.group(() => { const t = .035; b.box(0, 0, 0, w - .06, .03, d - .06, { c }); b.box(0, 0, d / 2 - t / 2, w, h, t, { c }); b.box(0, 0, -d / 2 + t / 2, w, h, t, { c }); b.box(w / 2 - t / 2, 0, 0, t, h, d, { c }); b.box(-w / 2 + t / 2, 0, 0, t, h, d, { c }); b.box(0, h - .035, d / 2 + .008, w + .03, .035, .03, { c }); b.box(0, h - .035, -d / 2 - .008, w + .03, .035, .03, { c }); b.box(w / 2 + .008, h - .035, 0, .03, .035, d, { c }); b.box(-w / 2 - .008, h - .035, 0, .03, .035, d, { c }); });
  for (const s of [1, -1]) { b.box(-w * .26, h * .15, s * (d / 2 + .006), .03, h * .62, .02, { c }); b.box(w * .26, h * .15, s * (d / 2 + .006), .03, h * .62, .02, { c }); }
  b.pop(); }
export function basket(b, x, y, z, ry, c = 0x4d93c2, o = {}) { // 蓝色周转筐：镂空格栅
  const w = o.w || .72, h = o.h || .34, d = o.d || .5; b.push().T(x, y, z).RY(ry); b.group(() => { b.box(0, 0, 0, w - .04, .025, d - .04, { c }); for (const s of [1, -1]) { for (const yy of [.02, h * .45, h - .06]) { b.box(0, yy, s * d / 2, w, yy > h * .6 ? .06 : .035, .028, { c }); b.box(s * w / 2, yy, 0, .028, yy > h * .6 ? .06 : .035, d, { c }); } for (let i = 0; i <= 8; i++) b.box(-w / 2 + i / 8 * w, 0, s * d / 2, .02, h, .02, { c }); for (let i = 1; i < 6; i++) b.box(s * w / 2, 0, -d / 2 + i / 6 * d, .02, h, .02, { c }); } }); b.pop(); }
export function coil(b, x, y, z, R, r, n, c, o = {}) { const pts = []; for (let i = 0; i <= n * 22; i++) { const a = i / 22 * 6.283, q = R * (1 - .055 * Math.floor(i / 22) - .02 * Math.sin(a * 3)); pts.push([x + Math.cos(a) * q, y + r + Math.floor(i / 22 / 2.01) * r * 1.5 + .01 * Math.sin(a * 2 + i), z + Math.sin(a) * q]); } b.tube(pts, r, { seg: 6, c, k: K.ROPE, p: .3, ...o }); }
