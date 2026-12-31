// 三块场地：红跑道和断口、木板坡道、岩壁。各自的原点就是离地的地方，x 向前，单位米
import * as THREE from 'three';
import { rng } from '../../../../stage/math.js';
import { builder } from './build.js';
import { GAP, PIT, RAMP, road } from './events.js';
import holds from './holds.json';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const DEEP = -3.4, W = 1.35;

// 软垫：一池泡沫方块
function foam(parent, x0, x1, z0, z1, top, seed) {
  const r = rng(seed), size = 0.3, n = Math.round(((x1 - x0) * (z1 - z0) * 2.1) / (size * size)), m = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size), std('#ffffff', { roughness: 0.95 }), n);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), tones = ['#5f86cf', '#7fa3e0', '#9dbbec', '#4a6fb6', '#c3d6f5'];
  for (let i = 0; i < n; i++) {
    q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3));
    M.compose(new THREE.Vector3(x0 + 0.15 + r() * (x1 - x0 - 0.3), top - 0.14 - r() * 0.24, z0 + 0.1 + r() * (z1 - z0 - 0.1)), q, one);
    m.setMatrixAt(i, M);
    m.setColorAt(i, c.set(tones[Math.floor(r() * tones.length)]));
  }
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
}
const tick = (b, key, x0, x1, y, z) => {
  for (let x = Math.ceil(x0); x < x1; x++) b.block(key, x - 0.012, x + 0.012, y - (x % 5 ? 0.12 : 0.2), y, z, z + 0.012);
};

export function track(parent) {
  const mats = { red: std('#c7553f', { roughness: 0.92 }), line: std('#ffffff'), side: std('#eef3fb'), rim: std('#ffffff'), pit: std('#8ba6d8'), navy: std('#2b3e68'), wall: std('#dfe8f7'), blue: std('#4d7fd6'), steel: std('#9aa8c4', { roughness: 0.35, metalness: 0.65 }), orange: std('#f0a033', { roughness: 0.4 }) };
  const b = builder(parent, mats), A = -11, B = 8.6;
  for (const [a, z] of [[[A, 0], 0], [[GAP, B], 0]]) {
    b.block('side', a[0], a[1], DEEP, -0.09, -W, W).block('rim', a[0], a[1], -0.09, -0.02, -W - 0.02, W + 0.02).block('red', a[0], a[1], -0.02, 0, -W, W);
    for (const k of [-1, -1 / 3, 1 / 3, 1]) b.block('line', a[0], a[1], 0, 0.004, k * (W - 0.06) - 0.022, k * (W - 0.06) + 0.022);
    tick(b, 'navy', a[0], a[1], -0.13, W);
  }
  // 起跳线和落地区
  b.block('line', -0.12, -0.02, 0.001, 0.006, -W + 0.08, W - 0.08);
  b.block('pit', -0.02, GAP + 0.02, DEEP, PIT - 0.4, -W, W).block('pit', 0, GAP, DEEP, 0, -W - 0.12, -W);
  b.block('steel', 0, GAP, PIT - 0.42, PIT + 0.02, W - 0.02, W + 0.02);
  // 落地以后还有吊环和一堵墙
  const x0 = 5.15, x1 = 7.6, y = 3.35;
  for (const x of [x0, x1]) for (const z of [-W - 0.18, W + 0.18]) b.rod('steel', [x, DEEP, z], [x, y, z], 0.045);
  for (const z of [-W - 0.18, W + 0.18]) b.rod('steel', [x0, y, z], [x1, y, z], 0.045);
  for (const x of [x0, x1]) b.rod('steel', [x, y, -W - 0.18], [x, y, W + 0.18], 0.045);
  b.rod('steel', [x0, y, 0], [x1, y, 0], 0.05);
  for (let i = 0; i < 3; i++) {
    const x = x0 + 0.5 + i * 0.72;
    b.rod('steel', [x, y, 0], [x, y - 0.95, 0], 0.012).ring('orange', x, y - 1.07, 0, 0.12, 0.024, Math.PI / 2);
  }
  b.block('blue', 3.72, 3.86, 0, 0.92, -W + 0.05, W - 0.05).block('line', 3.7, 3.88, 0.92, 1, -W + 0.03, W - 0.03);
  b.done();
  foam(parent, 0, GAP, -W, W - 0.22, PIT, 5);
}

export function ramps(parent) {
  const mats = { top: std('#e0b27c', { roughness: 0.7 }), ply: std('#cd9a62', { roughness: 0.75 }), rib: std('#a87744'), dark: std('#7a5836'), edge: std('#ffffff'), floor: std('#dfe7f4'), side: std('#eef3fb'), rim: std('#ffffff'), pit: std('#8ba6d8'), navy: std('#2b3e68'), steel: std('#9aa8c4', { roughness: 0.35, metalness: 0.65 }) };
  const b = builder(parent, mats), A = -10.2, B = 9, { gap } = RAMP, R = 0.95;
  for (const [a, c] of [[A, 0], [gap, B]]) b.block('side', a, c, DEEP, -0.09, -W, W).block('rim', a, c, -0.09, -0.02, -W - 0.02, W + 0.02).block('floor', a, c, -0.02, 0, -W, W), tick(b, 'navy', a, c, -0.13, W);
  // 坡：面板一格一格铺，侧板是同一条曲线，露出下面的肋
  const slope = (x0, x1, n) => {
    const P = Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, road(x0 + ((x1 - x0) * i) / n)]);
    for (let i = 0; i < n; i++) {
      const [[a, y], [c, z]] = [P[i], P[i + 1]];
      b.quad('top', [a, y, -R], [a, y, R], [c, z, R], [c, z, -R]);
      for (const k of [-1, 1]) b.quad('edge', [a, y + 0.004, k * R - 0.05], [a, y + 0.004, k * R + 0.05], [c, z + 0.004, k * R + 0.05], [c, z + 0.004, k * R - 0.05]);
      b.quad('ply', [a, y, R], [a, Math.max(0, y - 0.09), R], [c, Math.max(0, z - 0.09), R], [c, z, R]);
      if (y > 0.12 || z > 0.12) b.quad('dark', [a, Math.max(0, y - 0.09), R - 0.12], [a, 0, R - 0.12], [c, 0, R - 0.12], [c, Math.max(0, z - 0.09), R - 0.12]);
    }
    const lo = Math.min(...P.map((p) => p[0])), hi = Math.max(...P.map((p) => p[0]));
    for (let x = lo + 0.06; x < hi; x += 0.36) {
      const y = road(x) - 0.05;
      if (y > 0.14) b.block('ply', x - 0.035, x + 0.035, 0, y, R - 0.1, R);
    }
  };
  slope(-1.72, 0, 22);
  slope(gap, gap + 1.9, 22);
  for (const [x, y] of [[0, RAMP.rise], [gap, RAMP.down]]) b.block('ply', x - 0.04, x + 0.04, 0, y - 0.03, -R, R).rod('steel', [x, y, -R - 0.02], [x, y, R + 0.02], 0.03);
  b.block('pit', -0.02, gap + 0.02, DEEP, PIT - 0.4, -W, W).block('pit', 0, gap, DEEP, 0, -W - 0.12, -W).block('steel', 0, gap, PIT - 0.42, PIT + 0.02, W - 0.02, W + 0.02);
  // 后面的护栏
  for (const [a, c] of [[A, -0.2], [gap + 0.2, B]]) {
    for (let x = a + 0.4; x < c; x += 1.5) b.rod('steel', [x, 0, -W + 0.06], [x, 0.95, -W + 0.06], 0.022);
    for (const y of [0.5, 0.95]) b.rod('steel', [a, y, -W + 0.06], [c, y, -W + 0.06], 0.02);
  }
  b.done();
  foam(parent, 0, gap, -W, W - 0.22, PIT, 9);
}

/* 岩壁是折起来的平面，照题目公开的场地。[沿墙的米数, 往外凸多少] */
const BANDS = [[[1.14, 0], [2.33, 0.4], [3.7, 0.08], [5.37, 0.56], [6.32, 0.28], [7.38, 0.28]], [[8.85, 0.052], [10.59, 0.272], [12.24, 0.502], [13.33, 0.062], [15.41, 0.422], [16.95, 0.062]]];
export const WALL = { x: 7.3, y: 2.62, top: 5 };
export function walls(parent) {
  const mats = { wall: std('#e6b877', { roughness: 0.85, flatShading: true }), side: std('#c79a5d'), teal: std('#2fa7a0', { roughness: 0.55 }), violet: std('#8d6fd0', { roughness: 0.55 }), step: std('#5a6d94'), bolt: std('#a97f49'), mat: std('#6f8fce', { roughness: 0.95 }), strap: std('#eef3fb'), ink: std('#2b3e68') };
  const b = builder(parent, mats), LOW = -0.6, back = -1.1;
  const face = (k, x, y) => {
    const B = BANDS[k], i = Math.max(1, B.findIndex(([p]) => p >= x - 1e-6)), [p, u] = B[i - 1], [q, v] = B[i];
    return u + ((v - u) * (x - p)) / (q - p) + Math.tan(5 * (Math.PI / 180)) * y;
  };
  BANDS.forEach((B, k) => {
    const F = (x, y) => [x, y, face(k, x, y)], top = WALL.top;
    for (let i = 1; i < B.length; i++) {
      const [a, c] = [B[i - 1][0], B[i][0]];
      b.quad('wall', F(a, top), F(a, LOW), F(c, LOW), F(c, top)).quad('side', F(a, top), F(c, top), [c, top, back], [a, top, back]);
      // 预埋的螺孔，一排一排
      for (let x = a + 0.24; x < c - 0.1; x += 0.42) for (let y = LOW + 0.3; y < top - 0.1; y += 0.42) {
        const p = F(x, y);
        b.put('bolt', new THREE.CylinderGeometry(0.018, 0.018, 0.012, 8).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(p[0], p[1], p[2] + 0.004));
      }
    }
    for (const x of [B[0][0], B.at(-1)[0]]) b.quad('side', F(x, top), F(x, LOW), [x, LOW, back], [x, top, back]);
  });
  const M = new THREE.Matrix4(), at = new THREE.Vector3(), u = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
  let target;
  for (const [name, h] of Object.entries(holds)) {
    if (h.at[1] > WALL.top - 0.1) continue;
    if (h.box) {
      b.box(h.kind === 'press' ? 'violet' : 'step', ...h.mid, ...h.box);
      continue;
    }
    u.set(...h.u).normalize();
    n.set(...h.n);
    w.crossVectors(n, u).normalize();
    M.makeBasis(u, w, n);
    at.set(...h.at);
    const key = name === 'X01' ? 'violet' : 'teal';
    if (h.kind === 'grip') {
      b.put(key, new THREE.CapsuleGeometry(0.028, 0.2, 6, 14).rotateZ(Math.PI / 2), M.clone().setPosition(at));
      b.put(key, new THREE.CylinderGeometry(0.085, 0.13, 0.1, 7).rotateX(Math.PI / 2).scale(1.35, 1, 1), M.clone().setPosition(at.clone().addScaledVector(n, -0.09)));
    } else b.put('step', new THREE.CylinderGeometry(0.06, 0.12, 0.12, 6).rotateX(Math.PI / 2), M.clone().setPosition(at.clone().addScaledVector(n, -0.04)));
    if (name === 'X01') target = new THREE.Vector3(...h.at);
  }
  // 防坠垫：两层厚垫子，墙下铺满
  b.block('mat', -2.4, 18.6, 1.55, 2.5, -0.2, 3.3).block('strap', -2.4, 18.6, 2.0, 2.05, 3.3, 3.31).block('mat', -2.4, 18.6, -0.9, 1.5, -0.2, 3.4);
  for (let x = -1; x < 18; x += 2.4) b.block('ink', x, x + 0.02, 1.55, 2.5, 3.3, 3.312).block('ink', x, x + 0.02, 2.5, 2.504, -0.2, 3.3);
  b.done();
  return target;
}
