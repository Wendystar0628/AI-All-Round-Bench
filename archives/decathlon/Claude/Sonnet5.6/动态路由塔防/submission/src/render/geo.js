// Procedural modelling kit: primitives with per-part colour, emissive strength,
// metalness and roughness, merged into a single geometry per animated part.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const tmpColor = new THREE.Color();
const tmpMat = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

export class Builder {
  constructor() { this.parts = []; this.stack = [new THREE.Matrix4()]; }

  /** Apply a transform to every part added inside `fn`. */
  group({ pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}, fn) {
    const m = composeMatrix(pos, rot, scale);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn(this);
    this.stack.pop();
    return this;
  }

  add(geom, { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, color = 0xffffff, em = 0, metal = 0.35, rough = 0.55, flat = false } = {}) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.morphAttributes = {};
    if (flat) g.computeVertexNormals();
    const m = this.stack[this.stack.length - 1].clone().multiply(composeMatrix(pos, rot, scale));
    g.applyMatrix4(m);
    const n = g.attributes.position.count;
    tmpColor.set(color);
    const col = new Float32Array(n * 3);
    const e = new Float32Array(n);
    const mr = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      col[i * 3] = tmpColor.r; col[i * 3 + 1] = tmpColor.g; col[i * 3 + 2] = tmpColor.b;
      e[i] = em;
      mr[i * 2] = metal; mr[i * 2 + 1] = rough;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aEm', new THREE.BufferAttribute(e, 1));
    g.setAttribute('aMR', new THREE.BufferAttribute(mr, 2));
    this.parts.push(g);
    return this;
  }

  box(w, h, d, o = {}) { return this.add(cached(`b:${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), o); }
  rbox(w, h, d, r = 0.05, o = {}) {
    const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    return this.add(cached(`r:${w},${h},${d},${rr}`, () => new RoundedBoxGeometry(w, h, d, o.seg || 2, rr)), o);
  }
  cyl(rt, rb, h, seg = 16, o = {}) { return this.add(cached(`c:${rt},${rb},${h},${seg},${o.open || 0}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open)), o); }
  prism(r, h, sides = 6, o = {}) { return this.cyl(r, r, h, sides, { flat: true, ...o }); }
  cone(r, h, seg = 12, o = {}) { return this.add(cached(`k:${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)), o); }
  sphere(r, o = {}) { return this.add(cached(`s:${r},${o.ws || 16},${o.hs || 12}`, () => new THREE.SphereGeometry(r, o.ws || 16, o.hs || 12)), o); }
  dome(r, o = {}) { return this.add(cached(`d:${r},${o.ws || 20}`, () => new THREE.SphereGeometry(r, o.ws || 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), o); }
  ico(r, detail = 0, o = {}) { return this.add(cached(`i:${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail)), { flat: true, ...o }); }
  octa(r, o = {}) { return this.add(cached(`o:${r}`, () => new THREE.OctahedronGeometry(r)), { flat: true, ...o }); }
  torus(R, r, o = {}) { return this.add(cached(`t:${R},${r},${o.ts || 8},${o.rs || 32},${o.arc || 6.2832}`, () => new THREE.TorusGeometry(R, r, o.ts || 8, o.rs || 32, o.arc || Math.PI * 2)), o); }
  ring(R, r, o = {}) { return this.torus(R, r, { ...o, rot: o.rot || [Math.PI / 2, 0, 0] }); }
  lathe(points, seg = 20, o = {}) {
    const pts = points.map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, seg);
    this.add(g, o); g.dispose(); return this;
  }
  tube(points, radius, o = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, o.seg || Math.max(8, points.length * 6), radius, o.rs || 6, false);
    this.add(g, o); g.dispose(); return this;
  }
  /** Extrude a 2D outline (x,y) by depth; lies in the XY plane, centred on z. */
  extrude(shapePoints, depth, o = {}) {
    const shape = new THREE.Shape(shapePoints.map(([x, y]) => new THREE.Vector2(x, y)));
    const bevel = o.bevel ?? 0.02;
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
    g.translate(0, 0, -depth / 2);
    this.add(g, { flat: true, ...o }); g.dispose(); return this;
  }

  get empty() { return this.parts.length === 0; }

  build() {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  /** Convenience: build into a mesh that casts and receives shadows. */
  mesh(material, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }
}

const cache = new Map();
function cached(key, make) {
  let g = cache.get(key);
  if (!g) { g = make(); cache.set(key, g); }
  return g;
}

function composeMatrix(pos, rot, scale) {
  tmpEuler.set(rot[0], rot[1], rot[2]);
  tmpQuat.setFromEuler(tmpEuler);
  const s = Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale);
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQuat.clone(), s);
}

export function hexOutline(r, rot = 0) {
  const out = [];
  for (let i = 0; i < 6; i++) { const a = rot + (i * Math.PI) / 3; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return out;
}
