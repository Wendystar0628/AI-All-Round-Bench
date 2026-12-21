// geo.js — terse procedural modelling helpers: every primitive is transformed, vertex-coloured and
// accumulated into per-material batches that are merged into a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYER } from './core.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function xf(o = {}) {
  const p = o.p || [0, 0, 0];
  const r = o.r || (o.ry !== undefined ? [0, o.ry, 0] : [0, 0, 0]);
  const s = o.s === undefined ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], o.order || 'XYZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(s[0], s[1], s[2]));
}

export function tint(hex, amt, r) {
  _c.setHex(hex);
  const hsl = {}; _c.getHSL(hsl);
  const k = 1 + (r() - 0.5) * 2 * amt;
  _c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l * k)));
  return _c.getHex();
}

export function mixHex(a, b, t) { return _c.setHex(a).lerp(new THREE.Color(b), t).getHex(); }

export class Batch {
  constructor(name = 'batch') { this.name = name; this.groups = new Map(); }
  add(geo, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    const m = o.m || xf(o);
    g.applyMatrix4(m);
    if (m.determinant() < 0) flipWinding(g);
    const n = g.attributes.position.count;
    if (!g.attributes.color || o.c !== undefined) {
      const arr = new Float32Array(n * 3);
      const c = o.c;
      if (typeof c === 'function') {
        const P = g.attributes.position;
        for (let i = 0; i < n; i++) { _c.setHex(c(P.getX(i), P.getY(i), P.getZ(i))); arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
      } else {
        _c.setHex(c === undefined ? 0xffffff : c);
        for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (!o.uv) g.deleteAttribute('uv');
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const key = o.k || 'toon';
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(g);
    return this;
  }
  box(w, h, d, o) { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  cyl(rt, rb, h, seg, o) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg || 12, 1, !!(o && o.open)), o); }
  cone(r, h, seg, o) { return this.add(new THREE.ConeGeometry(r, h, seg || 12), o); }
  sph(r, o) { return this.add(new THREE.SphereGeometry(r, (o && o.ws) || 14, (o && o.hs) || 10), o); }
  hemi(r, o) { return this.add(new THREE.SphereGeometry(r, (o && o.ws) || 14, (o && o.hs) || 7, 0, Math.PI * 2, 0, Math.PI / 2), o); }
  tor(R, r, o) { return this.add(new THREE.TorusGeometry(R, r, (o && o.rs) || 8, (o && o.ts) || 18, (o && o.arc) || Math.PI * 2), o); }
  ico(r, det, o) { const g = new THREE.IcosahedronGeometry(r, det || 1); g.deleteAttribute('uv'); return this.add(g, o); }
  lathe(pts, seg, o) { return this.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 16), o); }
  plane(w, h, o) { return this.add(new THREE.PlaneGeometry(w, h), o); }
  // polyline tube
  tube(pts, rad, o) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), !!(o && o.closed), 'catmullrom', (o && o.tension) ?? 0.5);
    return this.add(new THREE.TubeGeometry(curve, (o && o.seg) || Math.max(8, pts.length * 4), rad, (o && o.rs) || 6, !!(o && o.closed)), o);
  }
  // straight segments between points (wires, rails, frames)
  rods(pts, rad, o) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]);
      const len = a.distanceTo(b); if (len < 1e-5) continue;
      const g = new THREE.CylinderGeometry(rad, rad, len, (o && o.rs) || 5, 1, true);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
      this.add(g, Object.assign({}, o, { m }));
    }
    return this;
  }
  rope(a, b, sag, rad, o) {
    const n = (o && o.seg) || 10, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
    }
    return this.tube(pts, rad, Object.assign({ seg: n * 2, rs: 6 }, o));
  }
  // 2D outline (x,y) extruded along z (centred)
  prism(pts, depth, o) {
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return this.add(g, o);
  }
  // parametric surface fn(u,v)->[x,y,z]
  surf(nu, nv, fn, o) {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv); pos.push(p[0], p[1], p[2]); uv.push(i / nu, j / nv);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (o && o.flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    if (o && o.flat) { const ng = g.toNonIndexed(); ng.computeVertexNormals(); return this.add(ng, Object.assign({ uv: true }, o)); }
    return this.add(g, Object.assign({ uv: true }, o));
  }
  build(parent, mats, opt = {}) {
    const out = [];
    for (const [key, list] of this.groups) {
      const hasUv = list.some(g => g.attributes.uv);
      if (hasUv) for (const g of list) if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      merged.computeBoundingSphere();
      const mat = mats[key];
      if (!mat) { console.warn('missing material', key); continue; }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = this.name + ':' + key;
      if (opt.shadow !== false && !mat.transparent && !mat.userData.noShadow) mesh.layers.enable(LAYER.SHADOW);
      // materials that sample the puddle reflection must never be drawn into the puddle reflection pass itself
      if (opt.puddle && !(mat.defines && mat.defines.GROUND)) mesh.layers.enable(LAYER.PUDDLE);
      if (opt.noRefl || mat.userData.noRefl) mesh.layers.set(LAYER.NOREFL);
      if (opt.noOutline) mesh.userData.noOutline = true;
      mesh.frustumCulled = opt.cull ?? true;
      parent.add(mesh); out.push(mesh);
    }
    this.groups.clear();
    return out;
  }
}

function flipWinding(g) {
  for (const name of Object.keys(g.attributes)) {
    const at = g.attributes[name], n = at.itemSize, arr = at.array;
    for (let i = 0; i < at.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const a = (i + 1) * n + k, b = (i + 2) * n + k, t = arr[a]; arr[a] = arr[b]; arr[b] = t;
      }
    }
  }
}

// regular grid surface from fn(i, j) -> [x,y,z] with integer indices; returns non-indexed geometry with smooth normals
export function gridGeo(nu, nv, fn) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = fn(i, j); pos.push(p[0], p[1], p[2]); uv.push(i / nu, j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
// make every triangle face away from (or toward) a centre point
export function fixWinding(g, center, inward) {
  const P = g.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    n.subVectors(b, a).cross(m.subVectors(c, a));
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(center);
    if ((n.dot(m) < 0) !== !!inward) flipTri(g, i);
  }
  return g;
}
export function flipTri(g, i) {
  for (const name of Object.keys(g.attributes)) {
    const at = g.attributes[name], n = at.itemSize, arr = at.array;
    for (let k = 0; k < n; k++) {
      const a = (i + 1) * n + k, b = (i + 2) * n + k, t = arr[a]; arr[a] = arr[b]; arr[b] = t;
    }
  }
}
export function swapUV(g) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const x = uv.getX(i), y = uv.getY(i); uv.setXY(i, y, x); }
  return g;
}
// remap uv into an atlas cell (col,row) of an ncol x nrow grid
export function subUV(g, col, row, ncol, nrow) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / ncol, (row + uv.getY(i)) / nrow);
  return g;
}

// ---- canvas texture helper ----
export function canvasTex(w, h, draw, o = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = o.aniso ?? 8;
  t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (o.nearest) { t.magFilter = THREE.NearestFilter; }
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export const FONT = '"Yu Gothic UI","Yu Gothic","Meiryo","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC","SimHei",sans-serif';
export const FONT_SERIF = '"Yu Mincho","Hiragino Mincho ProN","MS Mincho","SimSun","Songti SC","Noto Serif CJK SC",serif';
