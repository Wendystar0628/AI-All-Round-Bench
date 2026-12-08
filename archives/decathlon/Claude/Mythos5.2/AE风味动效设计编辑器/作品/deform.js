import * as T from "./lib/three.module.min.js";
import { val, clamp } from "./model.js";
import { world } from "./space.js";
export function fieldSampler(c, ids, t) {
  let fields = ids
    .filter(Boolean)
    .map((id) => c.layers.find((a) => a.id === id))
    .filter((a) => a && a.visible)
    .map((a) => ({
      mode: a.fieldType,
      center: new T.Vector3().setFromMatrixPosition(world(c, a, t)),
      r: Math.max(
        0.001,
        val(c, a, "radius", t) * world(c, a, t).getMaxScaleOnAxis(),
      ),
      power: val(c, a, "strength", t),
    }));
  return (x, y, z) => {
    let u = 0,
      v = 0,
      w = 0;
    for (let f of fields) {
      let a = x - f.center.x,
        b = y - f.center.y,
        g = z - f.center.z,
        d = Math.hypot(a, b, g) || 0.001,
        k = clamp(1 - d / f.r) ** 2 * f.power;
      if (f.mode === "noise") {
        u += k * Math.sin(y * 0.023 + t);
        v += k * Math.cos(z * 0.04 + x * 0.012);
        w += k * Math.sin(x * 0.02 + t);
      } else if (f.mode === "vortex") {
        u -= (k * b) / d;
        v += (k * a) / d;
        w += k * 0.12;
      } else {
        u += (k * a) / d;
        v += (k * b) / d;
        w += (k * g) / d;
      }
    }
    return [u, v, w];
  };
}
export function deformer(c, l, t, net) {
  let v = (k) => val(c, l, k, t),
    depth = Math.max(1, net.depth),
    twist = (net.twist * Math.PI) / (180 * depth),
    bend = net.bend,
    px = v("x"),
    py = v("y"),
    pz = v("z"),
    ids = [net.field, ...(l.fields || [])].filter(Boolean),
    matrix = world(c, l, t),
    inverse = matrix.clone().invert(),
    field = ids.length ? fieldSampler(c, ids, t) : null,
    pins = (l.pins || []).map((p) => {
      let a = (v(p.id + "r") * Math.PI) / 180;
      return {
        ...p,
        tx: v(p.id + "x"),
        ty: v(p.id + "y"),
        cos: Math.cos(a),
        sin: Math.sin(a),
        s: v(p.id + "s") / 100,
      };
    });
  return (x, y, z) => {
    let a = twist * z,
      X = x * Math.cos(a) - y * Math.sin(a),
      Y = x * Math.sin(a) + y * Math.cos(a),
      Z = z - bend * Math.exp(-((x - 18) ** 2 + (y - 8) ** 2) / 8300);
    if (field) {
      let p = new T.Vector3(x, y, z).applyMatrix4(matrix),
        f = field(p.x, p.y, p.z);
      p.addScaledVector(new T.Vector3(...f), 0.16).applyMatrix4(inverse);
      X += p.x - x;
      Y += p.y - y;
      Z += p.z - z;
    }
    for (let p of pins) {
      let dx = x - p.x,
        dy = y - p.y,
        k = Math.exp(-(dx * dx + dy * dy) / (p.radius * p.radius));
      X += (p.tx + p.s * (p.cos * dx - p.sin * dy) - dx) * k;
      Y += (p.ty + p.s * (p.sin * dx + p.cos * dy) - dy) * k;
    }
    return [X, Y, Z];
  };
}
export function refine(g, limit) {
  let pos = g.attributes.position,
    norm = g.attributes.normal,
    uv = g.attributes.uv,
    p = [],
    n = [],
    tex = [];
  const at = (i) => [
      pos.getX(i),
      pos.getY(i),
      pos.getZ(i),
      norm.getX(i),
      norm.getY(i),
      norm.getZ(i),
      uv.getX(i),
      uv.getY(i),
    ],
    dist = (a, b) =>
      (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  function tri(a, b, c, depth) {
    let ab = dist(a, b),
      bc = dist(b, c),
      ca = dist(c, a),
      max = Math.max(ab, bc, ca);
    if (depth < 9 && max > limit * limit) {
      if (bc === max) {
        [a, b, c] = [b, c, a];
      } else if (ca === max) {
        [a, b, c] = [c, a, b];
      }
      let m = a.map((x, k) => (x + b[k]) / 2);
      tri(a, m, c, depth + 1);
      tri(m, b, c, depth + 1);
      return;
    }
    for (let v of [a, b, c]) {
      p.push(v[0], v[1], v[2]);
      n.push(v[3], v[4], v[5]);
      tex.push(v[6], v[7]);
    }
  }
  for (let i = 0; i < pos.count; i += 3) tri(at(i), at(i + 1), at(i + 2), 0);
  g.clearGroups();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(n, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(tex, 2));
  return g;
}
