// 半透明与粒子层的装配
import * as THREE from 'three';
import * as FX from '../render/fx.js';
import { U, LAY } from '../render/pipeline.js';
import { Rng, lerp } from '../core/util.js';
import { SUN, QY, LH } from '../layout.js';
const S = new THREE.Vector3(...SUN).normalize();
const mat = (vs, fs, o = {}, u = U) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...o });
const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
let mShaft, mDrip, mBead;
const quad = () => new THREE.PlaneGeometry(1, 1);
function im(geo, m, n, attrs, parent, order) { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.attributes.position); for (const [k, a, s] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s)); g.instanceCount = n; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.layers.set(LAY.FX); o.renderOrder = order; parent.add(o); return o; }
export function addShafts(W, list, parent = W.scene, ry = 0) { // o 起点角，u/v 窗口两边，沿日照方向拉伸
  if (!list.length) return; mShaft ||= mat(FX.shaftVS, FX.shaftFS, { ...add, side: THREE.BackSide }); const dir = S.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -ry); const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mShaft, list.length); const a = new Float32Array(list.length * 4); list.forEach((s, i) => { const u = new THREE.Vector3(...s.u), v = new THREE.Vector3(...s.v), d = dir.clone().multiplyScalar(s.len), c = new THREE.Vector3(...s.o).addScaledVector(u, .5).addScaledVector(v, .5).addScaledVector(d, -.5); const M = new THREE.Matrix4().makeBasis(v, d, u).setPosition(c); m.setMatrixAt(i, M); a.set([i * .37 + .1, s.a, s.k, s.big ? 1 : 0], i * 4); }); m.geometry.setAttribute('aInst', new THREE.InstancedBufferAttribute(a, 4)); m.frustumCulled = false; m.layers.set(LAY.FX); m.renderOrder = 3; parent.add(m); return m; }
export function addDrips(W, list, parent = W.scene, seed = 1) { if (!list.length) return; mDrip ||= mat(FX.dripVS, FX.dripFS); const R = new Rng(seed + 500); const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 2); list.forEach((d, i) => { a.set(d, i * 4); b.set([R.next(), R.next()], i * 2); }); return im(quad(), mDrip, list.length, [['aEm', a, 4], ['aPh', b, 2]], parent, 8); }
export function addBeads(W, list, parent = W.scene) { if (!list.length) return; mBead ||= mat(FX.beadVS, FX.beadFS); const n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4); list.forEach((d, i) => { a.set([d[0], d[1], d[2], d[3]], i * 4); b.set([d[4], d[5], d[6], (i * .61803) % 1], i * 4); }); return im(quad(), mBead, n, [['aEm', a, 4], ['aNr', b, 4]], parent, 7); }
export function buildFx(W) {
  const R = new Rng(5); const seed = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = R.next(); return a; };
  addShafts(W, W.shafts); addDrips(W, W.drips, W.scene, 1); addBeads(W, W.beads);
  // 云隙大光柱
  addShafts(W, [[-9, -13, 5.5, 6, .16], [3.5, -4, 4, 5, .15], [13, 6, 6, 4.5, .13], [-13, 12, 5, 4.5, .11], [16, -17, 4.5, 5.5, .13]].map(([x, z, w, d, a]) => ({ o: [x + S.x * 30 - w / 2, S.y * 30, z + S.z * 30 - d / 2], u: [0, 0, d], v: [w, 0, 0], len: 31, a, k: .55, big: 1 })));
  const far = { ...U, uRainBox: { value: new THREE.Vector3(62, 28, 62) }, uRainC: { value: new THREE.Vector3(0, 13, 0) }, uNear: { value: 0 } }, near = { ...U, uRainBox: { value: new THREE.Vector3(15, 10, 15) }, uRainC: { value: new THREE.Vector3() }, uNear: { value: 1 } };
  const r1 = im(quad(), mat(FX.rainVS, FX.rainFS, {}, far), 6200, [['aSeed', seed(6200), 4]], W.scene, 10), r2 = im(quad(), mat(FX.rainVS, FX.rainFS, {}, near), 1500, [['aSeed', seed(1500), 4]], W.scene, 11);
  // 溅花：竖直冠 + 平铺环
  const q = quad(); const p = q.attributes.position.array.slice(); const g2 = new THREE.BufferGeometry(); const pp = new Float32Array(24); for (let i = 0; i < 4; i++) { pp.set([p[i * 3], p[i * 3 + 1], 0], i * 3); pp.set([p[i * 3], p[i * 3 + 1], 1], 12 + i * 3); } g2.setAttribute('position', new THREE.BufferAttribute(pp, 3)); g2.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]); im(g2, mat(FX.splashVS, FX.splashFS, {}, near), 1500, [['aSeed', seed(1500), 4]], W.scene, 9);
  // 浪花团
  const pf = []; const P = (x, z, s, h) => pf.push([x, -.02, z, s, R.next(), R.next(), h, 0]); for (const [x, y, z, s] of W.tetra) if (y > -1.8 && y < .9) for (let i = 0; i < 4; i++) { const a = R.r(6.28), q2 = R.r(.55, 1.05) * s; const X = x + Math.cos(a) * q2, Z = z + Math.sin(a) * q2; if (Math.max(Math.abs(X), Math.abs(Z)) < 23.6) { const out = Z < -14.2 || X > 17 ? 1.35 : 1; P(X, Z, R.r(.26, .50) * out, R.r(.16, .62) * out); } } for (let i = 0; i < 22; i++) { const a = -1.4 + R.r(4.4); P(LH.x + Math.cos(a) * 2.98, LH.z + Math.sin(a) * 2.98, R.r(.18, .34), R.r(.05, .2)); } for (let i = 0; i < 16; i++) P(-10.4 + R.r(.1), R.r(-23.4, -16.6), R.r(.18, .36), R.r(.05, .25)); const n = pf.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4); pf.forEach((v, i) => { a.set(v.slice(0, 4), i * 4); b.set(v.slice(4), i * 4); }); im(quad(), mat(FX.puffVS, FX.puffFS), n, [['aEm', a, 4], ['aNr', b, 4]], W.scene, 2);
  const f = new THREE.Vector3(); return { update(cam) { cam.getWorldDirection(f); near.uRainC.value.copy(cam.position).addScaledVector(f, 6.2); } };
}
