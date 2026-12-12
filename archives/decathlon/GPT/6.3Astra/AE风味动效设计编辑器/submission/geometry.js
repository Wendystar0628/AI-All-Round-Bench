"use strict";
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]),
  contour = (pts, closed = true, opacity = 1) => ({ pts, closed, opacity }),
  mapPaths = (ps, fn) => ps.map((s) => ({ ...s, pts: s.pts.map(fn) })),
  rect = (w, h, r = 0) => {
    let p = [];
    r = Math.min(Math.abs(w / 2), Math.abs(h / 2), Math.abs(r));
    for (let j = 0; j < 4; j++)
      for (let i = 0; i <= (r ? 8 : 0); i++) {
        let t = ((j + i / 8) * Math.PI) / 2;
        p.push([
          (j == 0 || j == 3 ? 1 : -1) * (w / 2 - r) + r * Math.cos(t),
          (j < 2 ? 1 : -1) * (h / 2 - r) + r * Math.sin(t),
        ]);
      }
    return contour(p);
  },
  ellipse = (w, h) =>
    contour(
      Array.from({ length: 100 }, (_, i) => [
        (w / 2) * Math.cos((i * Math.PI) / 50),
        (h / 2) * Math.sin((i * Math.PI) / 50),
      ]),
    );
function flatten(pts, closed = true) {
  let out = [];
  for (let i = 0; i < pts.length; i++) {
    let a = pts[i],
      b = pts[(i + 1) % pts.length],
      p = a.slice(0, 2);
    out.push(p);
    if (!closed && i == pts.length - 1) break;
    if (a[4] || a[5] || b[2] || b[3])
      for (let j = 1; j < 24; j++)
        out.push(
          cubic(
            p,
            plus(p, a.slice(4, 6).length ? a.slice(4, 6) : [0, 0]),
            plus(b.slice(0, 2), b.slice(2, 4).length ? b.slice(2, 4) : [0, 0]),
            b.slice(0, 2),
            j / 24,
          ),
        );
  }
  return contour(out, closed);
}
function glyph(ch) {
  if (cache.has(ch)) return cache.get(ch);
  let [w, data] = fonts[ch] || fonts["?"],
    ps = data.map((d) => {
      let pts = [d[0]];
      for (let a of d.slice(1)) {
        let b = pts.at(-1);
        if (a.length == 2) pts.push(a);
        else {
          let n = clamp(Math.ceil(dist(b, a.slice(-2)) / 18), 3, 18);
          for (let i = 1; i <= n; i++) {
            let t = i / n;
            pts.push(
              a.length == 4
                ? mix(mix(b, a, t).slice(0, 2), mix(a.slice(0, 2), a.slice(2), t), t)
                : cubic(b, a.slice(0, 2), a.slice(2, 4), a.slice(4), t),
            );
          }
        }
      }
      return contour(pts);
    });
  let o = { w, ps };
  cache.set(ch, o);
  return o;
}
function glyphControls(ch){
 let contours=(fonts[ch]||fonts["?"])[1]
 return contours.map(cmds=>{
  let points=[[...cmds[0],0,0,0,0]]
  for(let c of cmds.slice(1)){
    let last=points.at(-1),p=[...c.slice(-2),0,0,0,0]
    if(c.length>2){
      let f=c.length===4?2/3:1
      last.splice(4,2,...mul(minus(c.slice(0,2),last),f))
      p.splice(2,2,...mul(minus(c.slice(-4,-2),p),f))
    }
    points.push(p)
  }
  if(points.length>1&&dist(points.at(-1),points[0])<.0001)points[0].splice(2,2,...points.pop().slice(2,4))
  return contour(points)
 })
}
const segmenter=new Intl.Segmenter("zh-CN",{granularity:"word"})
function textPaths(l, g, controls=false) {
  let lines = l.text.split("\n"),
    size = g("font"),
    sp = g("spacing"),
    h = g("leading") * size,
    units = [],
    i = 0,
    prev = false,
    out = [];
  lines.forEach((line, j) => {
    let symbols=Array.from(line), chars=symbols.map(ch=>controls?{...glyph(ch),ps:glyphControls(ch)}:glyph(ch)),
      groups=[],
      w = chars.reduce((a, b) => a + (b.w * size) / 1000 + sp, 0) - sp,
      x = l.align == "居中" ? -w / 2 : l.align == "右对齐" ? -w : 0;
    if(l.anim=="词"){
      for(let token of segmenter.segment(line)){
        if(token.isWordLike)i++
        for(let _ of token.segment)groups.push(Math.max(i,1))
      }
    }
    chars.forEach(({ w, ps }, k) => {
      let width=w*size/1000
      if(l.anim=="行")i=j;else if(l.anim!="词")i++
      units.push({
        index: l.anim == "行" ? i : l.anim=="词"?groups[k]-1:i-1,
        x: x + width / 2,
        y: (j - (lines.length - 1) / 2) * h,
        ps,
        w,
      });
      x += width + sp;
    });
    prev = false;
  });
  for (let { index, x, y, ps, w } of units) {
    let u = ((index + 0.5) / (units.at(-1).index + 1)) * 100 - g("offset"),
      k = clamp(Math.min(u - g("aStart"), g("aEnd") - u) / Math.max(0.001, g("soft"))),
      r = g("aRot") * rad * k,
      s = (size / 1000) * mix(1, g("aScale") / 100, k),
      [dx, dy] = mul(g("aPos"), k);
    let all=ps.flatMap(p=>p.pts);if(!all.length)continue;let center=[0,1].map(j=>{let a=all.map(pt=>pt[j]);return (Math.min(...a)+Math.max(...a))/2});let ox=(center[0]-w/2)*size/1000,oy=(380-center[1])*size/1000;let rotate=(a,b)=>[(a*Math.cos(r)+b*Math.sin(r))*s,(a*Math.sin(r)-b*Math.cos(r))*s];
    for (let p of ps)
      out.push(
        contour(
          p.pts.map(([a,b,...h])=>{
            let pos=plus([x+dx+ox,y+dy+oy],rotate(a-center[0],b-center[1]))
            return controls?[...pos,...rotate(h[0],h[1]),...rotate(h[2],h[3])]:pos
          }),
          true,
          mix(1, g("aAlpha") / 100, k),
        ),
      );
  }
  return out;
}
function boolean(A, B = [], mode = "union", evenodd = false) {
  let c = new CL.Clipper(),
    sol = new CL.PolyTree(),
    convert = (a) =>
      a
        .filter((s) => s.closed && s.pts.length >= 3)
        .map((s) => s.pts.map(([x, y]) => ({ X: Math.round(x * 100), Y: Math.round(y * 100) })));
  c.AddPaths(convert(A), 0, true);
  c.AddPaths(convert(B), 1, true);
  c.Execute({ union: 1, intersect: 0, diff: 2, xor: 3 }[mode], sol, evenodd ? 0 : 1, 1);
  let out = [];
  function walk(n) {
    for (let a of n.Childs()) {
      let pts = CL.Clipper.CleanPolygon(a.Contour(), 4).map((p) => [p.X / 100, p.Y / 100]);
      if (pts.length > 2) out.push({ ...contour(pts), hole: a.IsHole() });
      walk(a);
    }
  }
  walk(sol);
  return out;
}
function trim(paths, start, end, offset = 0) {
  let n = 0,
    lines = paths.map(({ pts, closed }) => {
      let points = closed ? [...pts, pts[0]] : pts;
      return points.map((p, i) => [p, (n += i ? dist(p, points[i - 1]) : 0)]);
    });
  if (n < 0.001 || end <= start) return [];
  if (end - start >= 100) return paths;
  let a = mod(start + offset, 100) * 0.01 * n,
    b = a + (end - start) * 0.01 * n,
    out = [];
  for (let [u, v] of [
    [a, b],
    [a - n, b - n],
  ])
    for (let line of lines) {
      let pts = [];
      for (let i = 1; i < line.length; i++) {
        let [p, x] = line[i - 1],
          [q, y] = line[i];
        if (y <= u || x >= v || x == y) continue;
        if (!pts.length) pts.push(mix(p, q, clamp((u - x) / (y - x))));
        pts.push(mix(p, q, clamp((v - x) / (y - x))));
      }
      if (pts.length > 1) out.push(contour(pts, false));
    }
  return out;
}
function applyOp(ps, type, get, other) {
  if (type == "morph") return morphPaths(ps, other, clamp(get("mix") / 100));
  if (type == "trim") return trim(ps, get("from"), get("to"), get("offset"));
  if (["repeat", "transform"].includes(type)) {
    let out = [];
    for (let i = type == "repeat" ? 0 : 1; i < (type == "repeat" ? clamp(get("count"), 0, 200) : 2); i++) {
      let r = get("turn") * i * rad,
        s = (get("factor") / 100) ** i,
        d = mul(get("move"), i);
      out.push(
        ...mapPaths(ps, ([x, y]) =>
          plus(d, [s * (x * Math.cos(r) - y * Math.sin(r)), s * (y * Math.cos(r) + x * Math.sin(r))]),
        ),
      );
    }
    return out;
  }
  if (["diff", "intersect", "union"].includes(type) && other?.length)
    return boolean(
      ps,
      mapPaths(other, (p) => mul(p, get("mix") / 100)),
      type,
    );
  return ps;
}
function fieldFn(l, t) {
  let g = (p) => val(l, p, t),
    center = new V().applyMatrix4(world(l, t)),
    radius = Math.max(1, g("range")),
    power = g("strength"),
    u = g("frequency") * 0.01;
  return (point) => {
    let d = point.clone().sub(center),
      f = Math.max(0, 1 - d.length() / radius) ** 2 * power;
    if (l.field == "噪声")
      return new V(Math.sin(d.y * u + t), Math.cos(d.x * u + t), Math.sin(d.z * u + t)).multiplyScalar(f);
    if (l.field == "旋涡") return new V(-d.y, d.x, 0).normalize().multiplyScalar(f);
    return d.normalize().multiplyScalar(f);
  };
}
function deformer(l, t, extra = [], includePins=true, fieldOnly=false) {
  let g = (p) => val(l, p, t),
    fields = [...new Set([...(fieldOnly?[]:l.fields), ...extra])]
      .map((id) => by(id, owner(l)))
      .filter((f) => f && visible(f, t) && val(f, "strength", t))
      .map((f) => fieldFn(f, t)),
    pins = (includePins?l.pins:[])
      .map(({ id, base }) => ({
        base,
        pos: g(id + "pin"),
        a: g(id + "turn") * rad,
        s: g(id + "factor") * 0.01,
        r: g(id + "range"),
      }))
,
    w = world(l, t),
    inv = w.clone().invert(),
    bend = fieldOnly?0:(g("bend") * rad) / 500,
    twist = fieldOnly?0:(g("twist") * rad) / 500;
  if (!fields.length && !pins.some(p=>p.a||p.s!==1||dist(p.pos,p.base)>1e-6) && !bend && !twist) return null;
  return (x, y, z) => {
    let p = new V(x, y, z);
    if (pins.length) {
      let wt = 1,
        dx = 0,
        dy = 0;
      for (let { base, pos, a, s, r } of pins) {
        let u = x - base[0],
          v = y - base[1],
          d = Math.hypot(u,v) / Math.max(1,r), q=Math.max(0,1-d)**2*1.65/Math.max(0.00001,d*d);
        dx += q * (pos[0] - x + (u * Math.cos(a) - v * Math.sin(a)) * s);
        dy += q * (pos[1] - y + (u * Math.sin(a) + v * Math.cos(a)) * s);
        wt += q;
      }
      p.x += dx / wt;
      p.y += dy / wt;
    }
    if (twist) p.applyAxisAngle(new V(0, 1, 0), p.y * twist);
    if (bend) {
      let a = p.y * bend,
        r = 1 / bend + p.x;
      p.set(r * Math.cos(a) - 1 / bend, r * Math.sin(a), p.z);
    }
    if (fields.length) {
      p.applyMatrix4(w);
      let b = p.clone();
      for (let f of fields) p.add(f(b));
      p.applyMatrix4(inv);
    }
    return p;
  };
}
function densify(ps,spacing=26){
  return ps.map(p=>{
    let pts=[]
    for(let i=0;i<p.pts.length;i++){
      let a=p.pts[i],b=p.pts[(i+1)%p.pts.length]
      pts.push(a)
      if(!p.closed&&i==p.pts.length-1)break
      let count=Math.min(256,Math.ceil(dist(a,b)/spacing))
      for(let j=1;j<count;j++)pts.push(mix(a,b,j/count))
    }
    return {...p,pts}
  })
}
// Convert open strokes to closed outlines so downstream consumers see the same ribbon.
function strokeOutline(ps,width){
  if(width<=0)return []
  const co=new CL.ClipperOffset(2,12),result=[]
  for(let p of ps)if(p.pts.length>=2)co.AddPath(p.pts.map(([x,y])=>({X:Math.round(100*x),Y:Math.round(100*y)})),CL.JoinType.jtRound,p.closed?CL.EndType.etClosedLine:CL.EndType.etOpenRound)
  co.Execute(result,width*50)
  return result.map(a=>contour(a.map(v=>[v.X/100,v.Y/100])))
}
function geometry(l, t, seen = new Set(), outputId) {
  if (!l || seen.has(l)) return { paths: [] };
  seen = new Set(seen).add(l);
  let g = (p) => val(l, p, t),
    ps =
      l.type == "text"
        ? textPaths(l, g)
        : l.shape == "path"
          ? l.paths.map((a) => flatten(g(a.id), a.closed))
          : [l.shape == "ellipse" ? ellipse(...g("size")) : rect(...g("size"), g("radius"))],
    fields = [],
    color;
  function external(id) {
    let b = by(id, owner(l));
    if (!b || seen.has(b)) return [];
    let mat = world(l, t).invert().multiply(world(b, t));
    return mapPaths(geometry(b, t, seen).paths, (p) =>
      vec([...p, 0])
        .applyMatrix4(mat)
        .toArray()
        .slice(0, 2),
    );
  }
  if (l.shape == "path" && ps.filter((p) => p.closed).length > 1)
    ps = [...boolean(ps, [], "union", true), ...ps.filter((p) => !p.closed)];
  for (let o of l.ops) if (o.on) ps = applyOp(ps, o.type, (k) => g(o.id + k), external(o.source));
  let visited = new Set(),
    memo = {};
  function run(id) {
    let n = l.nodes.find((n) => n.id == id);
    if (!n || visited.has(n)) return [];
    if (id in memo) return memo[id];
    visited.add(n);
    let input = (k) => run(n.inputs[k]),
      get = (k) => (n.inputs[k] ? input(k) : g(id + k)),
      a = n.inputs.geo ? input("geo") : [],
      r;
    switch (n.type) {
      case "rect":
        r = [rect(...get("size"), get("radius"))];
        break;
      case "ellipse":
        r = [ellipse(...get("size"))];
        break;
      case "source":
        r = n.source ? external(n.source) : ps;
        break;
      case "number":
      case "color":
        r = get(n.type);
        break;
      case "vector":
        r = get("move");
        break;
      case "field":
        r = n.source;
        break;
      case "deform": {
        let d = deformer(l,t,[input("field")],false,true);
        r = d ? mapPaths(densify(a), ([x, y]) => d(x, y, 0).toArray().slice(0, 2)) : a;
        break;
      }
      case "emit":
      case "collide":
      case "output":
        r = n.inputs.geo ? a : [];
        if (n.inputs.color) color = input("color");
        break;
      case "merge":
        r = [...a, ...input("other")];
        break;
      default:
        r = applyOp(a, n.type, get, input("other"));
    }
    visited.delete(n);
    return (memo[id] = r);
  }
  let end = outputId ? l.nodes.find((n) => n.id == outputId) : l.nodes.find((n) => n.type == "output");
  if(outputId=="*")for(let n of l.nodes)run(n.id);
  if (end) ps = run(end.id);
  let deform = deformer(l, t, fields);
  if(deform) ps=densify(ps)
  return {
    raw:ps,
    paths: deform ? mapPaths(ps, ([x, y]) => deform(x, y, 0).toArray().slice(0, 2)) : ps,
    deform,
    color,
    memo,
  };
}
function meshGeo(l, t, geo) {
  let depth = Math.max(0.05, val(l, "depth", t)),
    bevel = clamp(val(l, "bevel", t), 0, depth * 0.47),
    open=geo.raw.filter(p=>!p.closed),
    closed=geo.raw.filter(p=>p.closed), line=val(l,"line",t),
    paths=boolean(l.filled===false && line>0 ?strokeOutline(geo.raw,line):closed,strokeOutline(open,Math.max(1,line))),
    shapes = [],
    pts = (p) => p.pts.map(([x, y]) => new T.Vector2(x, -y));
  for (let p of paths)
    if (!p.hole) shapes.push(new T.Shape(pts(p)));
    else if (shapes.length) {
      let q = pts(p),
        inside = shapes
          .slice()
          .reverse()
          .find((s) => {
            let b = s.getPoints(),
              ok = false;
            for (let j = 0, k = b.length - 1; j < b.length; k = j++) {
              let a = b[j],
                c = b[k];
              if (a.y > q[0].y != c.y > q[0].y && q[0].x < ((c.x - a.x) * (q[0].y - a.y)) / (c.y - a.y) + a.x)
                ok = !ok;
            }
            return ok;
          });
      if (inside) inside.holes.push(new T.Path(q));
    }
  let mesh = new T.ExtrudeGeometry(shapes, {
    depth: depth - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    steps: geo.deform ? 4 : 1,
  });
  mesh.translate(0, 0, bevel - depth * 0.5);
  if (!geo.deform) {
    let uv = mesh.attributes.uv,
      pos = mesh.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
  }
  if (geo.deform) {
    let pos = mesh.attributes.position,
      out = [],
      uv = [];
    function split(a, b, c, n) {
      let ab = a.distanceToSquared(b),
        bc = b.distanceToSquared(c),
        ca = c.distanceToSquared(a),
        d = Math.max(ab, bc, ca);
      if (d > 2100 && n < 13) {
        if (bc == d) [a, b, c] = [b, c, a];
        else if (ca == d) [a, b, c] = [c, a, b];
        let m = a.clone().lerp(b, 0.5);
        split(a, m, c, n + 1);
        split(m, b, c, n + 1);
      } else
        for (let v of [a, b, c]) {
          let u = geo.deform(v.x, -v.y, v.z);
          out.push(u.x, -u.y, u.z);
          uv.push(v.x, v.y);
        }
    }
    for (let i = 0; i < pos.count; i += 3)
      split(...[0, 1, 2].map((j) => new V().fromBufferAttribute(pos, i + j)), 0);
    mesh.dispose();
    mesh = new T.BufferGeometry();
    mesh.setAttribute("position", new T.Float32BufferAttribute(out, 3));
    mesh.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    mesh.computeVertexNormals();
  }
  return mesh;
}
function morphPaths(A, B, t) {
  if (!B?.length||t<=0) return A; if(t>=1)return B;
  function collect(paths) {
    let sorted = boolean(paths)
      .map((p) => {
        let area = 0;
        for (let i = 0; i < p.pts.length; i++) {
          let [x, y] = p.pts[i],
            [u, v] = p.pts[(i + 1) % p.pts.length];
          area += x * v - y * u;
        }
        return { ...p, area: Math.abs(area) };
      })
      .sort((a, b) => b.area - a.area);
    return [sorted.filter((p) => !p.hole), sorted.filter((p) => p.hole), paths.filter((p) => !p.closed)];
  }
  function sample(p, n) {
    let a = p.pts.slice(),
      d = [0];
    if (p.closed) a.push(a[0]);
    for (let i = 1; i < a.length; i++) d.push(d[i - 1] + dist(a[i - 1], a[i]));
    let out = [],
      j = 1;
    for (let i = 0; i < n; i++) {
      let s = (d.at(-1) * i) / (p.closed ? n : n - 1);
      while (j < d.length - 1 && d[j] < s) j++;
      out.push(mix(a[j - 1], a[j], (s - d[j - 1]) / (d[j] - d[j - 1] || 1)));
    }
    return out;
  }
  let aa = collect(A),
    bb = collect(B),
    result = [];
  for (let h = 0; h < 3; h++)
    for (let i = 0; i < Math.max(aa[h].length, bb[h].length); i++) {
      let a = aa[h][i],
        b = bb[h][i],
        n = clamp(Math.max(a?.pts.length || 0, b?.pts.length || 0) * 2, 48, 360),
        u = sample(a || b, n),
        v = sample(b || a, n);
      function center(pts) {
        return mul(pts.reduce(plus, [0, 0]), 1 / n);
      }
      if (!a) u = u.map(() => center(v));
      if (!b) v = v.map(() => center(u));
      let offset = 0,
        cost = Infinity;
      if (a && b && h != 2)
        for (let j = 0; j < n; j++) {
          let d = 0;
          for (let k = 0; k < n; k += Math.ceil(n / 32)) d += dist(u[k], v[(j + k) % n]);
          if (d < cost) {
            cost = d;
            offset = j;
          }
        }
      result.push(
        contour(
          u.map((p, j) => mix(p, v[(j + offset) % n], t)),
          h != 2,
        ),
      );
    }
  return result;
}
function primitiveControls(kind,[w,h],radius=0){
 const x=w/2,y=h/2,k=.5522847498
 if(kind=='ellipse')return [[x,0,0,-k*y,0,k*y],[0,y,k*x,0,-k*x,0],[-x,0,0,k*y,0,-k*y],[0,-y,-k*x,0,k*x,0]]
 let r=clamp(radius,0,Math.min(x,y)),v=k*r
 return [[x,-y+r,0,-v,0,0],[x,y-r,0,0,0,v],[x-r,y,v,0,0,0],[-x+r,y,0,0,-v,0],[-x,y-r,0,v,0,0],[-x,-y+r,0,0,0,-v],[-x+r,-y,-v,0,0,0],[x-r,-y,0,0,v,0]]
}

// Each outline owns a portion of the writing interval. Its scan axis follows
// the dominant direction of the contour. The shader and emitter share it.
function strokePlan(paths){
  let total=0
  let parts=paths.filter(p=>p.pts.length>1).map(({pts})=>{
    let mx=0,my=0,xx=0,xy=0,yy=0
    for(let [x,y] of pts){mx+=x;my+=y}
    mx/=pts.length;my/=pts.length
    for(let [x,y] of pts){xx+=(x-mx)**2;xy+=(x-mx)*(y-my);yy+=(y-my)**2}
    let theta=.5*Math.atan2(2*xy,xx-yy)
    if(theta<0&&Math.abs(theta)>Math.PI/6)theta+=Math.PI
    let dx=Math.cos(theta),dy=Math.sin(theta),project=([x,y])=>x*dx+y*dy,
        lo=Infinity,hi=-Infinity
    for(let p of pts){let v=project(p);lo=Math.min(lo,v);hi=Math.max(hi,v)}
    let start=total;total+=Math.sqrt(Math.max(1,hi-lo))
    return {pts,dx,dy,lo,hi,project,start,end:total}
  })
  for(let p of parts){p.start/=total;p.end/=total}
  return parts
}
function writingEdge(l,t){
  let {raw,deform}=geometry(l,t),parts=strokePlan(raw),f=val(l,"write",t)/100
  let active=parts.find(p=>f>=p.start&&f<p.end)
  if(!active)return []
  let {pts,lo,hi,project,start,end,dx,dy}=active,cut=mix(lo,hi,clamp((f-start)/(end-start),.01,.99))
  let hits=[]
  for(let i=0;i<pts.length;i++){
    let a=pts[i],b=pts[(i+1)%pts.length],u=project(a),v=project(b)
    if((u<cut)!=(v<cut))hits.push(mix(a,b,(cut-u)/(v-u)))
  }
  hits.sort((a,b)=>(a[1]-b[1])*dx-(a[0]-b[0])*dy)
  let m=world(l,t),z=is3(l)?val(l,"depth",t)/2+4:1
  return hits.map(([x,y])=>(deform?deform(x,y,z):new V(x,y,z)).applyMatrix4(m).applyMatrix4(flip))
}
function writtenOutlines(ps,f){
 let result=[]
 for(let part of strokePlan(ps)){
   let {pts,lo,hi,project,start,end}=part
   if(f<start)break
   if(f>=end){result.push(contour(pts));continue}
   let cut=mix(lo,hi,(f-start)/(end-start)),path=[]
   for(let i=0;i<pts.length;i++){
     let a=pts[i],b=pts[(i+1)%pts.length],u=project(a),v=project(b)
     if(u<=cut)path.push(a)
     if((u<cut)!=(v<cut))path.push(mix(a,b,(cut-u)/(v-u)))
   }
   if(path.length>2)result.push(contour(path))
 }
 return result
}
