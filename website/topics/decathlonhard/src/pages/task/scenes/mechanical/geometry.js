// 齿轮、花键和回转体的形状。都以 Z 为轴，正面朝 +Z（朝着看正面的人），沿轴往里走的距离记作 a，所以 a 处的点在 z = -a。
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import polygonClipping from 'polygon-clipping';

const TAU = Math.PI * 2, PA = 20 * Math.PI / 180;
const inv = a => Math.tan(a) - a;

// 渐开线齿形的一圈点。z 齿数，m 模数（分度圆直径 = z × m），相同 m 的两只才咬得上。internal 给内齿圈用，是它里面那圈孔的边
export function toothLoop(z, m, { internal = false, play = .05, turn = 0 } = {}) {
  const rp = z * m / 2, rb = rp * Math.cos(PA);
  const top = rp + m * (internal ? 1.2 : 1), root = Math.max(rp - m * (internal ? 1 : 1.25), rp * .3);
  const half = Math.PI / (2 * z) * (1 + (internal ? play : -play));      // 分度圆上半个齿的角度
  const at = r => r <= rb ? half + inv(PA) : half + inv(PA) - inv(Math.acos(rb / r));
  const flank = Array.from({ length: 6 }, (_, i) => { const r = root + (top - root) * i / 5; return [r, Math.max(.0015, at(Math.max(r, rb)))]; });
  const pts = [];
  for (let k = 0; k < z; k++) {
    const c = turn + k * TAU / z, put = (r, a) => pts.push([r * Math.cos(c + a), r * Math.sin(c + a)]);
    for (const [r, a] of flank) put(r, -a);
    put(top, 0);
    for (const [r, a] of [...flank].reverse()) put(r, a);
    put(root, Math.PI / z);
  }
  return pts;
}
// 花键：直边的方齿
export function splineLoop(z, r0, r1, { duty = .5 } = {}) {
  const pts = [];
  for (let k = 0; k < z; k++) {
    const c = k * TAU / z, w = Math.PI / z * duty, g = Math.PI / z * (2 - duty);
    for (const [r, a] of [[r0, -w], [r1, -w], [r1, w], [r0, w], [r0, (w + g) / 2]]) pts.push([r * Math.cos(c + a), r * Math.sin(c + a)]);
  }
  return pts;
}
export const circle = (r, n = 72, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * TAU), y + r * Math.sin(i / n * TAU)]);

const path = (pts, P = THREE.Path) => { const p = new P(); pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); return p; };
export const flat = (outer, holes = []) => { const s = path(outer, THREE.Shape); s.holes = holes.map(h => path(h)); return s; };
// 一片等厚的零件，从 a 开始厚 w
export function slab(outer, holes = [], a = 0, w = 1, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(flat(outer, holes), { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -a - w + bevel);
  return toCreasedNormals(g, .6);
}
export const merge = list => mergeGeometries(list.map(g => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k); if (!h.attributes.uv) h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2)); return h; }));

// 截面。用矩形 [a0, a1, r0, r1] 或多边形 [[a, r], …] 拼起来，重叠的自动并成一块
export function profile(...parts) {
  const polys = parts.map(p => typeof p[0] === 'number' ? [[[p[0], p[2]], [p[1], p[2]], [p[1], p[3]], [p[0], p[3]]]] : [p]);
  return polygonClipping.union(...polys.map(p => [p]));
}
// 截面绕轴转一圈
export function revolve(prof, n = 96) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const poly of prof) for (const loop of poly) for (let i = 0; i < loop.length - 1; i++) {
    const [a0, r0] = loop[i], [a1, r1] = loop[i + 1], l = Math.hypot(a1 - a0, r1 - r0);
    if (l < 1e-6 || (r0 < 1e-6 && r1 < 1e-6)) continue;
    const na = (r1 - r0) / l, nr = -(a1 - a0) / l, base = pos.length / 3;
    for (let k = 0; k <= n; k++) {
      const c = Math.cos(k / n * TAU), s = Math.sin(k / n * TAU);
      for (const [a, r] of [[a0, r0], [a1, r1]]) { pos.push(r * c, r * s, -a); nor.push(nr * c, nr * s, -na); uv.push(k / n, a); }
    }
    for (let k = 0; k < n; k++) { const q = base + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // 让三角形的正反和法线一致
  const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 6) {
    const at = (t, j) => t.fromArray(pos, idx[j] * 3);
    let j = i; at(p, j); at(q, j + 1); at(r, j + 2); q.sub(p); r.sub(p); q.cross(r);
    if (q.lengthSq() < 1e-12) { j = i + 3; at(p, j); at(q, j + 1); at(r, j + 2); q.sub(p); r.sub(p); q.cross(r); }
    if (q.dot(v.fromArray(nor, idx[i] * 3)) < 0) for (const k of [i, i + 3]) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
  }
  g.setIndex(idx);
  return g;
}
// 切口：截面摊在过轴的平面上，本身在 +X 一侧，绕 Z 转到哪个角度由使用的地方定
export function section(prof) {
  const list = prof.map(([outer, ...holes]) => {
    const g = new THREE.ShapeGeometry(flat(outer.slice(0, -1), holes.map(h => h.slice(0, -1)))), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), r = p.getY(i); uv.setXY(i, a, r); p.setXYZ(i, r, 0, -a); }
    g.computeVertexNormals();
    return g;
  });
  return merge(list);
}
export function sectionLines(prof) {
  const pos = [];
  for (const poly of prof) for (const loop of poly) for (let i = 0; i < loop.length - 1; i++) { const [a, r] = loop[i], [b, s] = loop[i + 1]; pos.push(r, 0, -a, s, 0, -b); }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}
// 回转体上看得见的一圈圈棱
export function ringLines(prof, n = 96) {
  const pos = [], seen = new Set();
  for (const poly of prof) for (const loop of poly) for (const [a, r] of loop) {
    const key = a.toFixed(3) + ',' + r.toFixed(3);
    if (seen.has(key) || r < 1e-6) continue; seen.add(key);
    for (let k = 0; k < n; k++) for (const j of [k, k + 1]) pos.push(r * Math.cos(j / n * TAU), r * Math.sin(j / n * TAU), -a);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}
