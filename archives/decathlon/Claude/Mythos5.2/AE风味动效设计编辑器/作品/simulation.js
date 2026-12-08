import { colorAt } from "./model.js";
import * as T from "./lib/three.module.min.js";
import { val, clamp } from "./model.js";
import { meshGeometry, outlines, shapePoints, smoothPath } from "./geometry.js";
import { network } from "./network.js";
import { deformer } from "./deform.js";
import { fieldSampler } from "./deform.js";
import { random, machine } from "./stage.js";
import { world } from "./space.js";
export { localMatrix, world } from "./space.js";
let geomCache = new Map(),
  simCache = new Map();
export function invalidateSim() {
  for (let e of geomCache.values()) e.g?.dispose();
  geomCache.clear();
  simCache.clear();
}
function machineSurface(c, l, t) {
  let group = machine(l, (p) => val(c, l, p, t)),
    coords = [];
  group.updateMatrixWorld();
  group.traverse((o) => {
    if (!o.geometry || o.material?.map) return;
    let g = o.geometry,
      p = g.attributes.position,
      idx = g.index;
    for (let j = 0; j < (idx?.count || p.count); j++) {
      let v = new T.Vector3()
        .fromBufferAttribute(p, idx ? idx.getX(j) : j)
        .applyMatrix4(o.matrixWorld);
      coords.push(v.x, v.y, v.z);
    }
  });
  group.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  return g;
}
function surf(c, l, t) {
  if (!l) return null;
  let dynamic =
    l.field ||
    l.pins?.length ||
    ["depth", "bevel", "trim", "bend", "twist", "width", "height", "size"].some(
      (p) => l.keys[p] || l.expr[p],
    );
  if (!dynamic && l.source) {
    let src = c.layers.find((a) => a.id === l.source);
    dynamic =
      src &&
      (Object.keys(src.keys).length ||
        Object.keys(src.expr).length ||
        src.field ||
        src.pathKeys?.length);
  }
  let key = l.id + ":" + (dynamic ? Math.floor(t * 24) : 0);
  if (geomCache.has(key)) return geomCache.get(key);
  let g = l.primitive
      ? machineSurface(c, l, t)
      : meshGeometry(c, l, Math.floor(t * 24) / 24),
    p = g.attributes.position;
  if (!p?.count) return null;
  let tris = [],
    sum = 0,
    grid = new Map();
  for (let i = 0; i + 2 < p.count; i += 3) {
    let a = new T.Vector3().fromBufferAttribute(p, i),
      b = new T.Vector3().fromBufferAttribute(p, i + 1),
      d = new T.Vector3().fromBufferAttribute(p, i + 2),
      n = b.clone().sub(a).cross(d.clone().sub(a)),
      area = n.length() * 0.5;
    if (area < 0.00001) continue;
    n.normalize();
    let tri = { a, b, d, n, area, index: tris.length };
    {
      let xmin = Math.floor(Math.min(a.x, b.x, d.x) / 32),
        xmax = Math.floor(Math.max(a.x, b.x, d.x) / 32),
        ymin = Math.floor(Math.min(a.y, b.y, d.y) / 32),
        ymax = Math.floor(Math.max(a.y, b.y, d.y) / 32);
      for (let x = xmin; x <= xmax; x++)
        for (let y = ymin; y <= ymax; y++) {
          let k = x + "," + y;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(tri);
        }
    }
    sum += area;
    tri.cum = sum;
    tris.push(tri);
  }
  g.dispose();
  let obj = { tris, sum, grid };
  geomCache.set(key, obj);
  if (geomCache.size > 75) geomCache.delete(geomCache.keys().next().value);
  return obj;
}
function hitSurface(c, l, t, pos, prev, mt, inv, prevMat) {
  let surface = surf(c, l, t);
  if (!surface) return null;
  let p = pos.clone().applyMatrix4(inv),
    q = prev.clone().applyMatrix4(prevMat.clone().invert()),
    dir = p.clone().sub(q),
    hits = new Set(),
    best = null,
    earliest = 2;
  for (
    let x = Math.floor(Math.min(p.x, q.x) / 32);
    x <= Math.floor(Math.max(p.x, q.x) / 32);
    x++
  )
    for (
      let y = Math.floor(Math.min(p.y, q.y) / 32);
      y <= Math.floor(Math.max(p.y, q.y) / 32);
      y++
    )
      for (let tri of surface.grid.get(x + "," + y) || []) hits.add(tri);
  for (let tri of hits) {
    let { a, b, d, n } = tri,
      den = n.dot(dir);
    if (den >= -1e-6) continue;
    let k = n.dot(a.clone().sub(q)) / den;
    if (k < -0.025 || k > 1.001 || k >= earliest) continue;
    let local = q.clone().addScaledVector(dir, k),
      bary = T.Triangle.getBarycoord(local, a, b, d, new T.Vector3());
    if (!bary || Math.min(bary.x, bary.y, bary.z) < -0.0001) continue;
    earliest = k;
    let normal = n
        .clone()
        .applyMatrix3(new T.Matrix3().getNormalMatrix(mt))
        .normalize(),
      point = local.clone().applyMatrix4(mt),
      oldPoint = local.clone().applyMatrix4(prevMat);
    if (!l.primitive && (l.field || Object.keys(l.keys).length)) {
      let before = surf(c, l, Math.max(0, t - dt)),
        old = before?.tris[tri.index];
      if (old && before.tris.length === surface.tris.length)
        oldPoint = old.a
          .clone()
          .multiplyScalar(bary.x)
          .addScaledVector(old.b, bary.y)
          .addScaledVector(old.d, bary.z)
          .applyMatrix4(prevMat);
    }
    best = {
      point: point.clone().addScaledVector(normal, 0.25),
      normal,
      velocity: point.sub(oldPoint).divideScalar(dt),
    };
  }
  return best;
}
function sampleGeom(surface, r) {
  if (!surface?.tris.length) return [new T.Vector3(), new T.Vector3(0, 0, 1)];
  let n = r() * surface.sum,
    lo = 0,
    hi = surface.tris.length - 1;
  while (lo < hi) {
    let m = (lo + hi) >> 1;
    if (surface.tris[m].cum < n) lo = m + 1;
    else hi = m;
  }
  let a = surface.tris[lo],
    u = Math.sqrt(r()),
    v = r();
  return [
    a.a
      .clone()
      .multiplyScalar(1 - u)
      .addScaledVector(a.b, u * (1 - v))
      .addScaledVector(a.d, u * v),
    a.n.clone(),
  ];
}
function curveBirth(c, l, t, surface, r) {
  if (!surface.edges) {
    let settings = network(c, l, t),
      warp = deformer(c, l, t, settings),
      z = l.type === "solid" ? settings.depth : 0,
      paths =
        l.shape === "path" && l.closed === false
          ? shapePoints(l, t).map((a) => smoothPath(a, false))
          : outlines(c, l, t).flatMap((poly) => poly);
    let total = 0;
    surface.edges = [];
    for (let path of paths)
      for (let i = 1; i < path.length; i++) {
        let a = new T.Vector3(...warp(path[i - 1][0], path[i - 1][1], z)),
          b = new T.Vector3(...warp(path[i][0], path[i][1], z));
        total += a.distanceTo(b);
        surface.edges.push({ a, b, total });
      }
    surface.edgeLength = total;
  }
  let u = r() * surface.edgeLength,
    e = surface.edges.find((e) => e.total >= u);
  return e ? e.a.clone().lerp(e.b, r()) : new T.Vector3();
}
const dt = 1 / 30;
export function particles(c, l, t) {
  let end = Math.floor(t / dt + 0.00001),
    life = Math.max(0.04, val(c, l, "life", t)),
    first = Math.max(0, Math.floor((t - life * 1.5 - 0.12) / dt)),
    s = simCache.get(l.id);
  if (!s || end < s.step || end - s.step > end - first + 2) {
    s = { step: first - 1, items: [], old: new Map() };
    simCache.set(l.id, s);
  }
  let source = c.layers.find((a) => a.id === l.source),
    col = c.layers.find((a) => a.id === l.collider);
  for (let k = s.step + 1; k <= end; k++) {
    let u = k * dt,
      v = (p) => val(c, l, p, u),
      rate = Math.max(0, v("rate")),
      seed = v("seed"),
      num =
        Math.floor(rate * dt) +
        (random(k * 31 + seed) < (rate * dt) % 1 ? 1 : 0);
    let wm = world(c, l, u),
      mat = source ? wm.clone().multiply(world(c, source, u)) : wm,
      tmPrev = Math.max(0, u - dt),
      oldMat = world(c, l, tmPrev).multiply(
        source ? world(c, source, tmPrev) : new T.Matrix4(),
      ),
      coll = c.layers
        .filter((a) => a === col || (l.colliders || []).includes(a.id))
        .map((a) => [a, world(c, a, u)])
        .map(([a, m]) => [
          a,
          m,
          m.clone().invert(),
          world(c, a, Math.max(0, u - dt)),
        ]);
    if (u >= l.start && u <= l.end && num) {
      let surface = source && l.emitter !== "point" ? surf(c, source, u) : null;
      for (let j = 0; j < Math.min(180, num); j++) {
        let seq = k * 101 + j * 767 + seed * 103,
          r = () => random(++seq);
        let [p, normal] = sampleGeom(surface, r);
        if (surface && l.region) {
          let cx = v("emitX"),
            cy = v("emitY"),
            rad = Math.max(2, v("emitRadius"));
          for (let n = 0; n < 9 && Math.hypot(p.x - cx, p.y - cy) > rad; n++)
            [p, normal] = sampleGeom(surface, r);
        }
        if (l.emitter === "curve" && surface) {
          p = curveBirth(c, source, u, surface, r);
        }
        let inherited = p
          .clone()
          .applyMatrix4(mat)
          .sub(p.clone().applyMatrix4(oldMat))
          .divideScalar(dt);
        p.applyMatrix4(mat);
        normal.applyMatrix3(new T.Matrix3().getNormalMatrix(mat)).normalize();
        let angle = r() * Math.PI * 2,
          sp = v("speed") * (0.4 + r() * 1.05),
          vel = new T.Vector3(
            Math.cos(angle) * sp,
            Math.sin(angle) * sp,
            (0.33 + r() * 1.05) * sp,
          )
            .addScaledVector(normal, sp * 0.28)
            .add(inherited);
        s.items.push({
          p,
          vel,
          age: 0,
          life: v("life") * (0.65 + r() * 0.55),
          history: [p.clone()],
          size: v("particleSize") * (0.55 + r() * 0.8),
          heat: r(),
          hit: false,
        });
      }
    }
    let force = fieldSampler(c, [l.field, ...(l.fields || [])], u),
      children = [];
    for (let a of s.items) {
      a.age += dt;
      if (a.age > a.life) continue;
      let old = a.p.clone(),
        f = force(a.p.x, a.p.y, a.p.z);
      a.vel.multiplyScalar(Math.exp(-v("drag") * dt));
      a.vel.x += (v("forceX") + f[0]) * dt;
      a.vel.y += (v("forceY") + f[1]) * dt;
      a.vel.z += (f[2] - v("gravity")) * dt;
      a.p.addScaledVector(a.vel, dt);
      for (let [b, m, inv, pm] of coll) {
        let h = hitSurface(c, b, u, a.p, old, m, inv, pm);
        if (!h) continue;
        a.p.copy(h.point);
        let cv = h.velocity,
          rel = a.vel.clone().sub(cv),
          vn = rel.dot(h.normal);
        if (vn < 0) {
          rel
            .addScaledVector(h.normal, -vn)
            .multiplyScalar(1 - clamp(v("friction")))
            .addScaledVector(h.normal, -vn * v("bounce"));
          a.vel.copy(rel.add(cv));
          if (!a.hit && l.secondary) {
            children.push({
              ...a,
              p: a.p.clone(),
              vel: a.vel.clone().multiplyScalar(0.63),
              age: 0,
              life: 0.36,
              history: [a.p.clone()],
              hit: true,
              size: a.size * 0.6,
            });
          }
          a.hit = true;
          if (l.hitLife) a.life = Math.min(a.life, a.age + 0.26);
        }
        break;
      }
      a.history.push(a.p.clone());
      if (a.history.length > Math.max(2, Math.ceil(v("trail") / dt) + 1))
        a.history.shift();
    }
    s.items = s.items.filter((a) => a.age < a.life).concat(children);
    s.step = k;
  }
  return s.items;
}
export function particleObject(c, l, t) {
  let items = [...particles(c, l, t)];
  for (let extra of l.emitters || []) {
    let p = extra.id,
      extraLayer = {
        ...l,
        id: l.id + "-" + p,
        source: extra.source,
        emitter: extra.type,
        props: {
          ...l.props,
          rate: l.props[p + "rate"] ?? l.props.rate,
          speed: l.props[p + "speed"] ?? l.props.speed,
          seed: l.props.seed + (extra.seed || 1),
        },
        keys: { ...l.keys },
        expr: { ...l.expr },
      };
    for (let k of ["rate", "speed"]) {
      extraLayer.keys[k] = l.keys[p + k];
      extraLayer.expr[k] = l.expr[p + k];
    }
    items.push(...particles(c, extraLayer, t));
  }
  let pos = [],
    col = [],
    sizes = [],
    line = [],
    other = [],
    widths = [],
    lc = [],
    trailTint = new T.Color(colorAt(c, l, "trailColor", t)),
    color = new T.Color(colorAt(c, l, "fill", t)),
    hot = new T.Color("#fff3c9"),
    cold = new T.Color(colorAt(c, l, "hitColor", t));
  for (let a of items) {
    let dtf = t - Math.floor(t / dt + 0.00001) * dt,
      pt = a.p.clone().addScaledVector(a.vel, dtf),
      u = (a.age + dtf) / a.life,
      f = new T.Color()
        .copy(a.hit ? cold : color)
        .lerp(hot, (1 - u) * (0.55 + a.heat * 0.45))
        .multiplyScalar((1 - u * u) * 2.2);
    pos.push(...pt.toArray());
    col.push(...f.toArray());
    sizes.push(Math.max(0.1, a.size * (1 - u * 0.7)));
    let history = a.history.concat(pt),
      tw = val(c, l, "trailWidth", t) * (1 - u * 0.7);
    if (val(c, l, "trail", t) > 0)
      for (let i = 1; i < history.length; i++) {
        let start = history[i - 1],
          end = history[i];
        if (start.distanceToSquared(end) < 0.00001) continue;
        for (let [to, sgn] of [
          [0, -1],
          [0, 1],
          [1, -1],
          [1, -1],
          [0, 1],
          [1, 1],
        ]) {
          let weight = (i - 1 + to) / (history.length - 1);
          line.push(...(to ? end : start).toArray());
          other.push(...(to ? start : end).toArray());
          widths.push((to ? -1 : 1) * sgn * tw * (0.15 + 0.85 * weight));
          lc.push(
            ...f
              .clone()
              .lerp(trailTint, 0.24)
              .multiplyScalar(weight * 0.83)
              .toArray(),
          );
        }
      }
  }
  let g = new T.Group(),
    geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  geo.setAttribute("size", new T.Float32BufferAttribute(sizes, 1));
  let mat = new T.ShaderMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { px: { value: 650 } },
    vertexShader:
      "attribute float size; varying vec3 vCol;uniform float px;void main(){vCol=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(size*px/max(40.,-p.z)*2.,1.,18.);}",
    fragmentShader:
      "varying vec3 vCol;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(vCol,(1.-r*r));}",
  });
  g.add(new T.Points(geo, mat));
  let lines = new T.BufferGeometry();
  lines.setAttribute("position", new T.Float32BufferAttribute(line, 3));
  lines.setAttribute("color", new T.Float32BufferAttribute(lc, 3));
  lines.setAttribute("other", new T.Float32BufferAttribute(other, 3));
  lines.setAttribute("thickness", new T.Float32BufferAttribute(widths, 1));
  g.add(
    new T.Mesh(
      lines,
      new T.ShaderMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        vertexShader:
          "attribute vec3 other;attribute float thickness;varying vec3 c;void main(){vec4 p=modelViewMatrix*vec4(position,1.),q=modelViewMatrix*vec4(other,1.);vec2 d=q.xy-p.xy;vec2 side=vec2(-d.y,d.x)/max(length(d),.0001);p.xy+=side*thickness*.5;c=color;gl_Position=projectionMatrix*p;}",
        fragmentShader: "varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}",
      }),
    ),
  );
  return g;
}
