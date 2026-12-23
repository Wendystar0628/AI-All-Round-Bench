// 几何构建器：把许多小部件合并到一个 BufferGeometry 中
// 每顶点属性：position / normal / uv / color / aFx(高光, 湿润, 描边权重, 自发光) / aSway(摆动权重, 相位)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toRgb } from './util.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();

const boxCache = new Map();

export function composeMatrix(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _e.set(r[0], r[1], r[2], 'YXZ');
  _q.setFromEuler(_e);
  const sc = typeof s === 'number' ? [s, s, s] : s;
  return new THREE.Matrix4().compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
}

export class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.fx = [];
    this.sway = [];
    this.idx = [];
    this.count = 0;
    this.stack = [new THREE.Matrix4()];
    this.defaults = { c: [0.8, 0.8, 0.8], spec: 0, wet: 0, line: 1, emit: 0 };
  }

  get matrix() {
    return this.stack[this.stack.length - 1];
  }

  // 在局部坐标系里建模
  group(p, r, s, fn) {
    if (typeof r === 'function') { fn = r; r = [0, 0, 0]; s = [1, 1, 1]; }
    else if (typeof s === 'function') { fn = s; s = [1, 1, 1]; }
    const m = this.matrix.clone().multiply(composeMatrix(p, r, s));
    this.stack.push(m);
    fn(this);
    this.stack.pop();
    return this;
  }

  // o: {p, r, s, c, spec, wet, line, emit, sway, phase, m, colorFn}
  add(geo, o = {}) {
    const d = this.defaults;
    let m = this.matrix;
    if (o.m) m = m.clone().multiply(o.m);
    else if (o.p || o.r || o.s) m = m.clone().multiply(composeMatrix(o.p, o.r, o.s));
    _n.getNormalMatrix(m);
    const flip = m.determinant() < 0;
    const gp = geo.getAttribute('position');
    const gn = geo.getAttribute('normal');
    const gu = geo.getAttribute('uv');
    const c = o.c !== undefined ? toRgb(o.c) : d.c;
    const spec = o.spec ?? d.spec, wet = o.wet ?? d.wet, line = o.line ?? d.line, emit = o.emit ?? d.emit;
    const sway = o.sway ?? 0, phase = o.phase ?? 0;
    const base = this.count;
    const uvS = o.uvScale || [1, 1];
    for (let i = 0; i < gp.count; i++) {
      _v.fromBufferAttribute(gp, i);
      const lx = _v.x, ly = _v.y, lz = _v.z;
      _v.applyMatrix4(m);
      const wx = _v.x, wy = _v.y, wz = _v.z;
      this.pos.push(wx, wy, wz);
      if (gn) _v.fromBufferAttribute(gn, i).applyMatrix3(_n).normalize();
      else _v.set(0, 1, 0);
      this.nor.push(_v.x, _v.y, _v.z);
      if (gu) this.uv.push(gu.getX(i) * uvS[0], gu.getY(i) * uvS[1]);
      else this.uv.push(0, 0);
      let cc = c;
      if (o.colorFn) cc = o.colorFn(lx, ly, lz, wx, wy, wz) || c;
      this.col.push(cc[0], cc[1], cc[2]);
      this.fx.push(spec, wet, line, emit);
      const sw = typeof sway === 'function' ? sway(lx, ly, lz, wx, wy, wz) : sway;
      this.sway.push(sw, phase);
    }
    const index = geo.index;
    const n = index ? index.count : gp.count;
    for (let i = 0; i < n; i += 3) {
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const cIdx = index ? index.getX(i + 2) : i + 2;
      if (flip) this.idx.push(base + a, base + cIdx, base + b);
      else this.idx.push(base + a, base + b, base + cIdx);
    }
    this.count += gp.count;
    return this;
  }

  box(w, h, d, o = {}) {
    const bevel = o.bevel ?? 0;
    let geo;
    if (bevel > 0) {
      const key = `r${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${bevel.toFixed(3)}`;
      geo = boxCache.get(key);
      if (!geo) {
        geo = new RoundedBoxGeometry(w, h, d, o.seg ?? 2, Math.min(bevel, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
        boxCache.set(key, geo);
      }
    } else {
      const key = `b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
      geo = boxCache.get(key);
      if (!geo) { geo = new THREE.BoxGeometry(w, h, d); boxCache.set(key, geo); }
    }
    return this.add(geo, o);
  }

  cyl(rt, rb, h, seg, o = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, o.hseg ?? 1, o.open ?? false, o.t0 ?? 0, o.tl ?? Math.PI * 2), o);
  }

  sphere(r, o = {}) {
    return this.add(new THREE.SphereGeometry(r, o.ws ?? 14, o.hs ?? 10, o.p0 ?? 0, o.pl ?? Math.PI * 2, o.t0 ?? 0, o.tl ?? Math.PI), o);
  }

  ico(r, detail, o = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), o);
  }

  torus(R, r, o = {}) {
    return this.add(new THREE.TorusGeometry(R, r, o.rs ?? 8, o.ts ?? 24, o.arc ?? Math.PI * 2), o);
  }

  cone(r, h, seg, o = {}) {
    return this.add(new THREE.ConeGeometry(r, h, seg, 1, o.open ?? false), o);
  }

  plane(w, h, o = {}) {
    return this.add(new THREE.PlaneGeometry(w, h, o.ws ?? 1, o.hs ?? 1), o);
  }

  circle(r, seg, o = {}) {
    return this.add(new THREE.CircleGeometry(r, seg), o);
  }

  lathe(profile, seg, o = {}) {
    const pts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, seg);
    g.computeVertexNormals();
    return this.add(g, o);
  }

  tube(points, radius, o = {}) {
    const pts = points.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    const curve = pts.length === 2
      ? new THREE.LineCurve3(pts[0], pts[1])
      : new THREE.CatmullRomCurve3(pts, o.closed ?? false, 'catmullrom', o.tension ?? 0.5);
    const segs = o.segs ?? Math.max(1, Math.min(120, (pts.length - 1) * 8));
    const g = new THREE.TubeGeometry(curve, pts.length === 2 ? 1 : segs, radius, o.rs ?? 6, o.closed ?? false);
    return this.add(g, o);
  }

  // 两点间的圆杆
  rod(a, b, radius, o = {}) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 1e-4) return this;
    const g = new THREE.CylinderGeometry(radius, o.r2 ?? radius, len, o.seg ?? 6, 1, false);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    return this.add(g, { ...o, m });
  }

  // 由 2D 轮廓挤出（在 XY 平面，沿 Z 挤出，居中）
  extrude(pts, depth, o = {}) {
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: (o.bevel ?? 0) > 0,
      bevelSize: o.bevel ?? 0,
      bevelThickness: o.bevel ?? 0,
      bevelSegments: 1,
      curveSegments: o.curveSegments ?? 8,
    });
    g.translate(0, 0, -depth / 2);
    return this.add(g, o);
  }

  // 任意三角形面（平面法线）
  tri(a, b, c, o = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uvs ? o.uvs.flat() : [0, 0, 1, 0, 0.5, 1], 2));
    g.computeVertexNormals();
    return this.add(g, o);
  }

  // 四边形（逆时针 a b c d）
  quad(a, b, c, d, o = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    const uv = o.uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    g.setAttribute('uv', new THREE.Float32BufferAttribute([...uv[0], ...uv[1], ...uv[2], ...uv[0], ...uv[2], ...uv[3]], 2));
    g.computeVertexNormals();
    return this.add(g, o);
  }

  get empty() {
    return this.count === 0;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  mesh(material, o = {}) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.matrixAutoUpdate = o.dynamic ?? false;
    if (!m.matrixAutoUpdate) m.updateMatrix();
    m.userData.castShadow = o.castShadow ?? true;
    return m;
  }
}
