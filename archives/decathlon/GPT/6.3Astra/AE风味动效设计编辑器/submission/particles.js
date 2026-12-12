"use strict";
function surface(l, t, nodeId = "") {
  let id = "surface" + l.id + nodeId + round(t),
    s = cache.get(id);
  if (s) return s;
  let data = geometry(l, t, new Set(), nodeId),
    mesh = is3(l) ? meshGeo(l, t, data) : meshGeo({ ...l, p: { ...l.p, depth: 0.1, bevel: 0 } }, t, data),
    a = mesh.attributes.position,
    m = matrix(l, t),
    sum = 0,
    tris = [],
    poly = [],
    len = 0;
  for (let i = 0; i < a.count; i += 3) {
    let tri = new T.Triangle(...[0, 1, 2].map((k) => new V().fromBufferAttribute(a, i + k).applyMatrix4(m)));
    sum += tri.getArea();
    tris.push({ tri, sum });
  }
  for (let p of data.paths) {
    let pts = p.pts.map(([x, y]) => new V(x, -y, 0).applyMatrix4(m));
    if (p.closed) pts.push(pts[0]);
    for (let i = 1; i < pts.length; i++) {
      len += pts[i].distanceTo(pts[i - 1]);
      poly.push({ a: pts[i - 1], b: pts[i], len });
    }
  }
  let obj = new T.Mesh(mesh, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  obj.applyMatrix4(m);
  obj.updateMatrixWorld();
  s = { sum, tris, poly, len, obj };
  cache.set(id, s);
  if (cache.size > 55)
    for (let k of cache.keys())
      if (k.startsWith("surface")) {
        cache.delete(k);
        break;
      }
  return s;
}
function generate(l, t, extra=null) {
  let c = owner(l),
    findPort = (type) => {
      for (let z of linked(c)) {
        let n = z.nodes.find((n) => n.type == type && n.source == l.id && n.inputs.geo);
        if (n) return { layer: z, id: n.id };
      }
      return {};
    },
    emitter = extra?{}:findPort("emit"), kind=extra?.emit||l.emit,
    collider = findPort("collide"),
    step = 1 / 30,
    stamp = "sim" + c.id+l.id+(extra?.id||""),
    sim = cache.get(stamp);
  if (!sim || sim.t > t + 0.00001) {
    sim = { t: l.start - step, items: [], total: 0 };
    cache.set(stamp, sim);
  }
  for (; sim.t + step <= t + 0.00001;) {
    let u = (sim.t += step),
      g = (k) => val(l,extra&&Object.hasOwn(l.p,extra.id+k)?extra.id+k:k, u),
      rand = () => noise(i++ + g("seed") * 3599 + Math.round(u * 30) * 79237),
      i = 0,
      src = emitter.layer || by(extra?extra.source:l.source, c),
      hit = collider.layer || by(l.collider, c),
      fields = l.fields
        .map((id) => by(id, c))
        .filter((f) => f && visible(f, u))
        .map((f) => fieldFn(f, u)),
      basis=tm=>{let m=matrix(l,tm);if(extra){let [x,y,z]=val(l,extra.id+"origin",tm);m.multiply(new M().makeTranslation(x,-y,z))}return m},w = basis(u),
      center = new V().applyMatrix4(w),
      births = Math.floor(sim.total + g("rate") * step) - Math.floor(sim.total),
      added = [];
    sim.total += g("rate") * step;
    let hitMesh = hit && sim.items.length && visible(hit, u) ? surface(hit, u, collider.id) : null,
      col = hitMesh?.obj,
      previous =
        col &&
        (hit.pins.length || hit.fields.length || hit.p.bend || hit.p.twist || Object.keys(hit.keys).length)
          ? surface(hit, u - step, collider.id)
          : null,
      sweep = previous && movingFaces(previous, hitMesh);
    for (let p of sim.items) {
      p.prev = p.pos.clone();
      let f = vec(g("force"));
      f.y = -f.y - g("gravity");
      for (let h of fields) {
        let force = h(p.pos.clone().applyMatrix4(flip));
        force.y *= -1;
        f.add(force);
      }
      p.vel.addScaledVector(f, step).multiplyScalar(Math.exp(-g("drag") * step));
      p.pos.addScaledVector(p.vel, step);
      if (col) {
        let old = p.prev
            .clone()
            .applyMatrix4(matrix(hit, u - step).invert())
            .applyMatrix4(matrix(hit, u)),
          dir = p.pos.clone().sub(old),
          len = dir.length(),
          ray = new T.Raycaster(old, dir.normalize(), 0, len + 0.02),
          moving = sweep && sweep(p.prev, p.pos),
          r = moving || ray.intersectObject(col)[0];
        if (r) {
          let n =
            moving?.n ||
            r.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(col.matrixWorld));
          if (!moving && n.dot(dir) > 0) n.negate();
          let v = (moving?.delta || old.sub(p.prev)).multiplyScalar(1 / step);
          if (!moving && previous?.tris.length == hitMesh.tris.length) {
            let curr = hitMesh.tris[r.faceIndex].tri,
              last = previous.tris[r.faceIndex].tri,
              bary = curr.getBarycoord(r.point, new V());
            if (bary) {
              let q = last.a
                .clone()
                .multiplyScalar(bary.x)
                .addScaledVector(last.b, bary.y)
                .addScaledVector(last.c, bary.z);
              v.copy(r.point)
                .sub(q)
                .multiplyScalar(1 / step);
            }
          }
          p.vel.sub(v);
          let dot = p.vel.dot(n);
          p.vel
            .multiplyScalar(1 - g("friction") / 100)
            .addScaledVector(n, -dot * (1 - g("friction") / 100 + g("bounce") / 100))
            .add(v);
          p.pos
            .copy(r.point)
            .addScaledVector(n, 0.3)
            .addScaledVector(
              p.vel.clone().sub(v),
              step * (1 - (moving ? moving.u : clamp(r.distance / Math.max(0.001, len)))),
            );
          p.hit = true;
          p.life = u - p.start + ((p.life - u + p.start) * g("hitLife")) / 100;
          if (!p.child)
            for (let k = 0; k < Math.min(30, g("burst")); k++)
              added.push({
                child: true,
                pos: p.pos.clone(),
                vel: p.vel.clone().add(new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(250)),
                life: g("life") * 0.45,
                start: u,
                path: [],
                size: rand() * 0.5 + 0.3,
                hit: true,
              });
        }
      }
      p.path.unshift(p.prev);
      if (p.path.length > 150) p.path.pop();
    }
    sim.items = sim.items.filter((p) => u - p.start < p.life).concat(added);
    let edge=kind=="书写前沿"&&src&&births?writingEdge(src,u):null
    if(edge&&edge.length<2)births=0
    let obj = !edge && src && births && (emitter.layer || kind != "点") ? surface(src, u, emitter.id) : null; 
    if(obj&&!obj.sum&&!(kind=="曲线"&&obj.len))births=0
    function sample() {
      if(edge){
        let j=Math.floor(rand()*Math.floor(edge.length*.5))*2
        return edge[j].clone().lerp(edge[j+1],rand())
      }
      if (!obj) return center.clone();
      if (kind == "曲线" && obj.len) {
        let k = rand() * obj.len,
          { a, b } = obj.poly.find((p) => p.len >= k);
        return a.clone().lerp(b, rand());
      }
      if (!obj.sum) return center.clone();
      let k = rand() * obj.sum,
        lo = 0,
        hi = obj.tris.length - 1;
      while (lo < hi) {
        let m = (hi + lo) >> 1;
        if (obj.tris[m].sum < k) lo = m + 1;
        else hi = m;
      }
      let { a, b, c } = obj.tris[lo].tri;
      let q = a
        .clone()
        .lerp(b, rand())
        .lerp(c, 1 - Math.sqrt(rand()));
      q.norm = obj.tris[lo].tri.getNormal(new V());
      return q;
    }
    for (let j = 0; j < Math.min(500, births); j++) {
      let pos = sample();
      if (kind == "局部表面")
        for (let k = 0; k < 24; k++) {
          let q = sample();
          if (q.distanceToSquared(center) < pos.distanceToSquared(center)) pos = q;
        }
      let d = vec(g("direction"));
      d.y *= -1;
      d.transformDirection(w);
      if ((extra?extra.normal:l.normal) && pos.norm) d.copy(pos.norm);
      let vel = d
        .add(new V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(g("spread") * 0.02))
        .normalize()
        .multiplyScalar(g("speed") * (0.4 + rand() * 0.86));
      if (obj && src) {
        let prevPos = pos
          .clone()
          .applyMatrix4(matrix(src, u).invert())
          .applyMatrix4(matrix(src, u - step));
        vel.addScaledVector(pos.clone().sub(prevPos), 30);
      } else
        vel.add(
          center
            .clone()
            .sub(new V().applyMatrix4(basis(u - step)))
            .multiplyScalar(30),
        );
      sim.items.push({
        pos,
        vel,
        life: g("life") * (0.68 + rand() * 0.54),
        start: u,
        path: [],
        size: 0.32 + rand(),
      });
    }
  }
  if(!extra&&l.emitters?.length)return sim.items.concat(...l.emitters.filter(e=>e.on).map(e=>generate(l,t,e)))
  return sim.items;
}
function particles(scene, l, t, camera) {
  let g = (k) => val(l, k, t),
    items = generate(l, t),
    vertices = [],
    rgba = [],
    coords=[],
    normal = new V();
  camera.getWorldDirection(normal);
  let right = new V(1, 0, 0).applyQuaternion(camera.quaternion),
    up = new V(0, 1, 0).applyQuaternion(camera.quaternion);
  function quad(a, b, d, col, alpha, beta,head=false) {
    for (let [v, sign, m] of [
      [a, 1, alpha],
      [a, -1, alpha],
      [b, 1, beta],
      [b, 1, beta],
      [a, -1, alpha],
      [b, -1, beta],
    ]) {
      vertices.push(v.x + d.x * sign, v.y + d.y * sign, v.z + d.z * sign);
      rgba.push(col.r, col.g, col.b, m);coords.push(sign,head?(v===a?-1:1):0);
    }
  }
  for (let p of items) {
    let u = clamp((t - p.start) / p.life),
      a = mix(g("opacity"), g("pAlpha"), u) * 0.01,
      size = p.size * mix(g("pSize"), g("pEnd"), u) * 0.5,
      col = new T.Color(p.hit ? g("hitColor") : mix(g("pColor"), g("pLast"), u)),
      b = p.pos.clone().addScaledVector(p.vel, mod(t - l.start + 0.000001, 1 / 30)),
      q = p.vel.clone().addScaledVector(normal, -p.vel.dot(normal)).normalize(),
      h = (q.lengthSq() < 0.001 ? q.copy(up) : q).clone().cross(normal).multiplyScalar(size);
    quad(b.clone().addScaledVector(q, size * 2.75), b.clone().addScaledVector(q, -size * 2.75), h.multiplyScalar(2.4), col, a, a,true);
    let n = g("trail") * 30;
    for (let j = 0; j < Math.min(n, p.path.length); j++) {
      let r = p.path[j],
        d = r
          .clone()
          .sub(b)
          .cross(normal)
          .normalize()
          .multiplyScalar(.82 * g("width") * p.size * (1 - j / n));
      quad(
        b,
        r,
        d,
        new T.Color(g("trailColor")),
        a * (1 - j / n) ** g("fade"),
        a * Math.max(0, 1 - (j + 1) / n) ** g("fade"),
      );
      b = r;
    }
  }
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(rgba, 4));
  geo.setAttribute("billboard",new T.Float32BufferAttribute(coords,2));
  let obj = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: l.blend == "lighter" ? T.AdditiveBlending : T.NormalBlending,
    }),
  );
  obj.material.forceSinglePass=true
  obj.material.onBeforeCompile=shader=>{
    shader.vertexShader="attribute vec2 billboard;varying vec2 localSpark;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n localSpark=billboard;")
    shader.fragmentShader="varying vec2 localSpark;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
    float r=length(localSpark);
    float softCore=1.-smoothstep(.15,.56,r);
    float halo=pow(max(0.,1.-r*r),3.);
    diffuseColor.a*=min(1.,softCore+.31*halo);
    outgoingLight*=vec3(1.,.54,.28)+vec3(0.,.46,.72)*softCore;
    #include <opaque_fragment>
    `)
  }
  obj.renderOrder = 5;
  scene.add(obj);
}

// Sweep the segment and each deforming face over the same simulation interval.
function movingFaces(before, after) {
  if (!before || before.tris.length !== after.tris.length) return null;
  let regions = [];
  for (let i = 0; i < after.tris.length; i++) {
    let a = before.tris[i].tri,
      b = after.tris[i].tri;
    let box = new T.Box3().setFromPoints([a.a, a.b, a.c, b.a, b.b, b.c]).expandByScalar(0.01);
    regions.push({ a, b, box });
  }
  return (from, to) => {
    let range = new T.Box3().setFromPoints([from, to]),
      first = 2,
      result;
    for (let { a, b, box } of regions) {
      if (!range.intersectsBox(box)) continue;
      let na = a.getNormal(new V()),
        nb = b.getNormal(new V()),
        s0 = from.clone().sub(a.a).dot(na),
        s1 = to.clone().sub(b.a).dot(nb);
      if (s0 * s1 > 0 || Math.abs(s0 - s1) < 1e-7) continue;
      let u = s0 / (s0 - s1),
        point = new V(),
        triangle = new T.Triangle(),
        normal = new V(),
        lo = 0,
        hi = 1;
      for (let j = 0; j < 8; j++) {
        for (let k of ["a", "b", "c"]) triangle[k].lerpVectors(a[k], b[k], u);
        point.lerpVectors(from, to, u);
        triangle.getNormal(normal);
        let v = point.clone().sub(triangle.a).dot(normal);
        if (Math.abs(v) < 0.00001) break;
        if (v * s0 > 0) lo = u;
        else hi = u;
        u = (lo + hi) * 0.5;
      }
      if (u >= first) continue;
      let q = triangle.getBarycoord(point, new V());
      if (!q || Math.min(q.x, q.y, q.z) < -0.0001) continue;
      let interpolate = (face) =>
          face.a.clone().multiplyScalar(q.x).addScaledVector(face.b, q.y).addScaledVector(face.c, q.z),
        end = interpolate(b);
      first = u;
      result = {
        point: end,
        n: nb.multiplyScalar(s0 > 0 ? 1 : -1),
        delta: end.clone().sub(interpolate(a)),
        u,
      };
    }
    return result;
  };
}
