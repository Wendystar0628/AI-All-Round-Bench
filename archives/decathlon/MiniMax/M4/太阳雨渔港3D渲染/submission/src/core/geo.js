// 几何工具：基础体、变换、合并、顶点色
import * as THREE from 'three';
import { TAU } from './util.js';
import { register } from './toon.js';
export { register };

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** 组合变换矩阵：位置、欧拉角(XYZ)、缩放 */
export function M(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'XYZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
}
export function xf(geo, m) { geo.applyMatrix4(m); return geo; }

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const sph = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
export const cone = (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export const tor = (R, r, rs = 8, ts = 18, arc = TAU) => new THREE.TorusGeometry(R, r, rs, ts, arc);
export const plane = (w, h, ws = 1, hs = 1) => new THREE.PlaneGeometry(w, h, ws, hs);
export const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
export const circle = (r, seg = 16) => new THREE.CircleGeometry(r, seg);

export function tube(points, radius = 0.05, radial = 6, closed = false, tubular = null) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.TubeGeometry(curve, tubular || Math.max(8, points.length * 4), radius, radial, closed);
}
/** 折线管（每段直） */
export function pipe(points, radius = 0.05, radial = 6) {
  const path = new THREE.CurvePath();
  for (let i = 0; i < points.length - 1; i++) path.add(new THREE.LineCurve3(points[i], points[i + 1]));
  return new THREE.TubeGeometry(path, (points.length - 1) * 2, radius, radial, false);
}
/** 挤出：pts 为 [[x,y],...] 轮廓 */
export function extrude(pts, depth, bevel = 0, holes = null) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  if (holes) for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1, curveSegments: 10,
  });
  return g;
}
/** 圆角矩形挤出 */
export function rrect(w, h, r, depth, bevel = 0) {
  const x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2);
  const pts = [];
  const arc = (cx, cy, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + (i / 5) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
  return extrude(pts, depth, bevel);
}
/** 四边形（a,b,c,d 逆时针），uv 可选 */
export function quad(a, b, c, d, uvs = null) {
  const g = new THREE.BufferGeometry();
  const P = [a, b, c, a, c, d].flat();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const uv = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...uv[0], ...uv[1], ...uv[2], ...uv[0], ...uv[2], ...uv[3]], 2));
  g.computeVertexNormals();
  return g;
}
/** 轴对齐矩形面：法线朝 +dir */
export function rectXY(x0, y0, x1, y1, z, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  return quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}
export function rectZY(z0, y0, z1, y1, x, u0 = 0, v0 = 0, u1 = 1, v1 = 1, flip = false) {
  // 法线 +x ; flip → 法线 -x ；u 随 z 增大
  const a = [x, y0, z1], b = [x, y0, z0], c = [x, y1, z0], d = [x, y1, z1];
  return flip ? quad(b, a, d, c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) : quad(a, b, c, d, [[u1, v0], [u0, v0], [u0, v1], [u1, v1]]);
}
export function rectXZ(x0, z0, x1, z1, y, u0 = 0, v0 = 0, u1 = 1, v1 = 1, flip = false) {
  const a = [x0, y, z0], b = [x0, y, z1], c = [x1, y, z1], d = [x1, y, z0];
  return flip ? quad(b, a, d, c, [[u0, v1], [u0, v0], [u1, v0], [u1, v1]]) : quad(a, b, c, d, [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
}

const _c = new THREE.Color();
export function setColor(geo, color) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
/** 按位置函数上色：fn(x,y,z) -> 颜色(hex/Color) */
export function colorBy(geo, fn) {
  const pos = geo.attributes.position, n = pos.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    _c.set(fn(pos.getX(i), pos.getY(i), pos.getZ(i)));
    arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
/** 沿高度分带着色（硬边界：按面中心判断） */
export function colorBands(geo, bands, axis = 'y') {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, n = pos.count;
  const arr = new Float32Array(n * 3);
  const get = axis === 'y' ? (i) => pos.getY(i) : axis === 'x' ? (i) => pos.getX(i) : (i) => pos.getZ(i);
  for (let f = 0; f < n; f += 3) {
    const c = (get(f) + get(f + 1) + get(f + 2)) / 3;
    let col = bands[bands.length - 1][1];
    for (const [lim, cc] of bands) { if (c < lim) { col = cc; break; } }
    _c.set(col);
    for (let k = 0; k < 3; k++) { arr[(f + k) * 3] = _c.r; arr[(f + k) * 3 + 1] = _c.g; arr[(f + k) * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
/** 按世界坐标重算 UV（平铺贴图用）：scale 为一个平铺周期对应的世界长度 */
export function worldUV(geo, scale = 4) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / scale, p.getZ(i) / scale);
    else if (ax >= az) uv.setXY(i, p.getZ(i) / scale, p.getY(i) / scale);
    else uv.setXY(i, p.getX(i) / scale, p.getY(i) / scale);
  }
  return geo;
}

/** 硬边（面法线） */
export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}
export function setSway(geo, fn) {
  const pos = geo.attributes.position, n = pos.count;
  const arr = new Float32Array(n);
  for (let i = 0; i < n; i++) arr[i] = fn(pos.getX(i), pos.getY(i), pos.getZ(i), i);
  geo.setAttribute('aSway', new THREE.BufferAttribute(arr, 1));
  return geo;
}
export function swayAll(geo, v = 1) { return setSway(geo, () => v); }

/** 合并几何体（保留 position/normal/uv/color/aSway） */
export function merge(list) {
  if (list.length === 1) return list[0];
  let nv = 0, ni = 0;
  const hasColor = list.some((g) => g.attributes.color), hasSway = list.some((g) => g.attributes.aSway);
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const col = hasColor ? new Float32Array(nv * 3).fill(1) : null;
  const sw = hasSway ? new Float32Array(nv) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, n * 3), vo * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array.subarray(0, n * 3), vo * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), vo * 2);
    if (col && g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), vo * 3);
    if (sw && g.attributes.aSway) sw.set(g.attributes.aSway.array.subarray(0, n), vo);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < n; i++) idx[io + i] = vo + i; io += n; }
    vo += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (sw) out.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** 按材质收集几何体，最后每个材质合并成一个 Mesh（静态合批） */
export class Builder {
  constructor() { this.map = new Map(); this.used = new WeakSet(); }
  add(geo, material, m = null, color = null) {
    // 同一几何体被重复添加时先克隆，避免变换/顶点色叠加到同一个对象上
    if (this.used.has(geo)) geo = geo.clone();
    this.used.add(geo);
    if (m) geo.applyMatrix4(m);
    if (color !== null && color !== undefined) setColor(geo, color);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.attributes.color) setColor(geo, 0xffffff);
    let l = this.map.get(material);
    if (!l) { l = []; this.map.set(material, l); }
    l.push(geo);
    return geo;
  }
  /** 把另一个 builder 的内容按矩阵并入 */
  mergeBuilder(other, m = null) {
    for (const [mat, list] of other.map) for (const g of list) { const c = g.clone(); if (m) c.applyMatrix4(m); this.add(c, mat); }
  }
  build(parent, { cast = true, receive = true, layer = 0 } = {}) {
    const out = [];
    for (const [mat, list] of this.map) {
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.castShadow = cast && !mat.transparent && !mat.userData.noShadow;
      mesh.receiveShadow = receive;
      mesh.layers.set(layer);
      mesh.userData.static = true;
      register(mesh);
      parent.add(mesh); out.push(mesh);
    }
    return out;
  }
}

/** 简单网格对象（动态物体用） */
export function mesh(geo, mat, { cast = true, receive = true, layer = 0, color = null } = {}) {
  if (color !== null) setColor(geo, color);
  if (!geo.attributes.color) setColor(geo, 0xffffff);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast && !mat.transparent && !mat.userData.noShadow;
  m.receiveShadow = receive;
  m.layers.set(layer);
  register(m);
  return m;
}
