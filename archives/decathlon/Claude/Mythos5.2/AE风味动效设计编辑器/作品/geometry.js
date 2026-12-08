import * as T from "./lib/three.module.min.js";
import { world } from "./space.js";
import { deformer, refine } from "./deform.js";
import { val, clamp, mix } from "./model.js";
import { network, layoutGraph, parameter } from "./network.js";
const pc = window.polygonClipping,
  cache = new Map(),
  alphaBounds = new WeakMap();
export function refreshFont() {
  cache.clear();
}
const close = (p) =>
  p.length &&
  (p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1] ? p : [...p, p[0]]);
const rect = (w, h, x = 0, y = 0) => [
  [
    close([
      [-w / 2 + x, -h / 2 + y],
      [w / 2 + x, -h / 2 + y],
      [w / 2 + x, h / 2 + y],
      [-w / 2 + x, h / 2 + y],
    ]),
  ],
];
const ellipse = (w, h) => [
  [
    close(
      Array.from({ length: 72 }, (_, i) => [
        (Math.cos((i * Math.PI) / 36) * w) / 2,
        (Math.sin((i * Math.PI) / 36) * h) / 2,
      ]),
    ),
  ],
];
const paths = (str) => {
  let nums = str.match(/[MLQCZ]|[-.\d]+/g),
    i = 0,
    pts = [],
    last = [0, 0];
  const point = () => [+nums[i++], +nums[i++]];
  while (i < nums.length) {
    let a = nums[i++];
    if (a === "M" || a === "L") {
      last = point();
      pts.push(last);
    } else if (a === "Q") {
      let b = point(),
        c = point(),
        x = last;
      for (let j = 1; j <= 10; j++) {
        let t = j / 10,
          u = 1 - t;
        pts.push(
          [0, 1].map((k) => u * u * x[k] + 2 * u * t * b[k] + t * t * c[k]),
        );
      }
      last = c;
    } else if (a === "Z") break;
  }
  return [close(pts)];
};
const fire = [
  "M -40 26 Q -26 22 -21 8 Q -20 2 -26 -3 L -33 -6 Q -34 9 -41 21 Z",
  "M 29 34 L 43 24 Q 34 12 16 3 L 12 6 Q 23 20 29 34 Z",
  "M -2 48 L 12 44 Q 11 22 7 8 Q 3 -16 -9 -29 Q -21 -42 -47 -48 L -49 -44 Q -23 -28 -14 -10 Q -2 13 -2 48 Z",
  "M 4 15 Q 10 -3 21 -16 Q 32 -29 49 -34 L 47 -38 L 34 -47 Q 22 -39 11 -26 Q 3 -14 -2 2 Z",
].map(paths);
function simplify(p, tol = 0.65) {
  if (p.length < 4) return p;
  let a = p[0],
    b = p.at(-1),
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    den = dx * dx + dy * dy,
    i = 0,
    max = 0;
  for (let j = 1; j < p.length - 1; j++) {
    let u = clamp(((p[j][0] - a[0]) * dx + (p[j][1] - a[1]) * dy) / (den || 1)),
      d = Math.hypot(p[j][0] - a[0] - dx * u, p[j][1] - a[1] - dy * u);
    if (d > max) {
      max = d;
      i = j;
    }
  }
  return max <= tol
    ? [a, b]
    : [
        ...simplify(p.slice(0, i + 1), tol).slice(0, -1),
        ...simplify(p.slice(i), tol),
      ];
}
function rasterChar(ch, font) {
  let k = font + ch;
  if (cache.has(k)) return cache.get(k);
  if (
    font !== "宋体" &&
    !document.fonts.check('760 124px "Noto Sans SC Variable"', ch)
  )
    document.fonts
      .load('760 124px "Noto Sans SC Variable"', ch)
      .catch(() => {});
  let can = document.createElement("canvas");
  can.width = can.height = 168;
  let ctx = can.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.font =
    "760 124px " +
    (font === "宋体"
      ? '"SimSun",serif'
      : '"Noto Sans SC Variable","Microsoft YaHei",sans-serif');
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ch, 84, 86);
  let img = ctx.getImageData(0, 0, 168, 168).data,
    W = 169,
    edges = new Map();
  let on = (x, y) =>
    x >= 0 && y >= 0 && x < 168 && y < 168 && img[(168 * y + x) * 4 + 3] > 128;
  let edge = (a, b) => {
    if (!edges.has(a)) edges.set(a, []);
    edges.get(a).push(b);
  };
  for (let y = 1; y < 167; y++)
    for (let x = 1; x < 167; x++)
      if (on(x, y)) {
        let a = y * W + x;
        if (!on(x, y - 1)) edge(a, a + 1);
        if (!on(x + 1, y)) edge(a + 1, a + 1 + W);
        if (!on(x, y + 1)) edge(a + 1 + W, a + W);
        if (!on(x - 1, y)) edge(a + W, a);
      }
  let outer = [],
    holes = [];
  while (edges.size) {
    let a = edges.keys().next().value,
      b = a,
      pts = [];
    do {
      pts.push([(b % W) - 84, 84 - Math.floor(b / W)]);
      let list = edges.get(b);
      if (!list) break;
      let v = list.pop();
      if (!list.length) edges.delete(b);
      b = v;
    } while (a !== b && pts.length < 10000);
    if (pts.length < 5) continue;
    pts = simplify(close(pts));
    let area = pts.reduce((s, q, i) => {
      let b = pts[(i + 1) % pts.length];
      return s + q[0] * b[1] - q[1] * b[0];
    }, 0);
    (area < 0 ? outer : holes).push([pts]);
  }
  let contains = (r, p) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      let a = r[i],
        b = r[j];
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        inside = !inside;
    }
    return inside;
  };
  let area = (r) =>
    Math.abs(
      r.reduce((s, p, i) => {
        let q = r[(i + 1) % r.length];
        return s + p[0] * q[1] - q[0] * p[1];
      }, 0),
    );
  outer.sort((a, b) => area(a[0]) - area(b[0]));
  for (let [hole] of holes) {
    let parent = outer.find(([r]) => contains(r, hole[0]));
    if (parent) parent.push(hole);
  }
  let res = outer;
  res = res.map((poly) =>
    poly.map((r) => r.map(([x, y]) => [(x / 124) * 100, (y / 124) * 100])),
  );
  cache.set(k, res);
  return res;
}
export const transformPolys = (polys, fn) =>
  polys.map((poly) => poly.map((r) => r.map(fn)));
function textPolys(c, l, t, trim) {
  let v = (p) => val(c, l, p, t),
    lines = l.text.split("\n"),
    size = v("size"),
    track = v("tracking"),
    chars = [...l.text.replace(/\n/g, "")],
    idx = 0,
    all = [],
    len = chars.length,
    alphas = [];
  alphaBounds.set(l, alphas);
  for (let row = 0; row < lines.length; row++) {
    let line = [...lines[row]],
      step = size + track,
      width = line.length * step - track;
    let words = lines[row].split(/\s+/),
      wi = 0;
    for (let col = 0; col < line.length; col++, idx++) {
      let ch = line[col],
        parts =
          ch === "火" && l.font === "刻铸体" ? fire : rasterChar(ch, l.font),
        prog =
          (l.unit === "line"
            ? (row + 0.5) / lines.length
            : l.unit === "word"
              ? (wi + 0.5) / words.length
              : (idx + 0.5) / len) *
            100 -
          v("rangeOffset");
      if (ch === " ") wi++;
      let a = v("rangeStart"),
        b = v("rangeEnd"),
        soft = v("softness"),
        strength =
          prog < a || prog > b
            ? 0
            : soft
              ? clamp(Math.min(prog - a, b - prog) / soft)
              : 1;
      let angle = (v("charR") * strength * Math.PI) / 180,
        sc = mix(1, v("charS") / 100, strength),
        cx =
          (l.align === "left" ? 0 : l.align === "right" ? -width : -width / 2) +
          size / 2 +
          col * step,
        cy =
          ((lines.length - 1) / 2 - row) * size * v("leading") +
          v("charY") * strength;
      let alpha = mix(1, clamp(v("charO") / 100), strength);
      alphas.push({ x: cx, y: cy, a: alpha });
      if (alpha < 0.001) continue;
      for (let j = 0; j < parts.length; j++) {
        let poly = [parts[j]],
          u = clamp(((trim / 100) * len - idx) * parts.length - j);
        if (u <= 0) continue;
        if (u < 0.999) {
          let ys = poly[0][0].map((p) => p[1]),
            min = Math.min(...ys),
            max = Math.max(...ys);
          let low = mix(max, min, u);
          poly = pc.intersection(poly, rect(300, 200, 0, low + 100));
        }
        all.push(
          ...transformPolys(poly, ([x, y]) => [
            cx +
              (((x * Math.cos(angle) - y * Math.sin(angle)) * size) / 100) * sc,
            cy +
              (((x * Math.sin(angle) + y * Math.cos(angle)) * size) / 100) * sc,
          ]),
        );
      }
    }
  }
  return all.length ? pc.union(...all) : [];
}
export function smoothPath(points, closed = true) {
  if (!points?.length) return [];
  let out = [[...points[0]].slice(0, 2)];
  let n = points.length;
  for (let j = 1; j <= (closed ? n : n - 1); j++) {
    let a = points[j - 1],
      b = points[j % n],
      curved = a[4] || a[5] || b[2] || b[3],
      steps = curved ? 18 : 1;
    for (let i = 1; i <= steps; i++) {
      let t = i / steps,
        u = 1 - t;
      out.push(
        [0, 1].map(
          (k) =>
            u * u * u * a[k] +
            3 * u * u * t * (a[k] + (a[k + 4] || 0)) +
            3 * u * t * t * (b[k] + (b[k + 2] || 0)) +
            t * t * t * b[k],
        ),
      );
    }
  }
  return out;
}
export function cutLength(poly, pct) {
  let segs = [],
    total = 0;
  for (let i = 1; i < poly.length; i++) {
    let a = poly[i - 1],
      b = poly[i],
      d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push(d);
    total += d;
  }
  let end = pct * total,
    out = [poly[0]];
  for (let i = 0; i < segs.length; i++) {
    let a = poly[i],
      b = poly[i + 1];
    if (end >= segs[i]) {
      out.push(b);
      end -= segs[i];
    } else {
      out.push([
        mix(a[0], b[0], end / (segs[i] || 1)),
        mix(a[1], b[1], end / (segs[i] || 1)),
      ]);
      break;
    }
  }
  return out;
}
export function shapePoints(l, t) {
  let a = l.pathKeys;
  if (!a?.length) return l.paths || [];
  let hi = a.findIndex((k) => k.t > t);
  if (hi === 0) return a[0].paths;
  if (hi < 0) return a.at(-1).paths;
  let p = a[hi - 1],
    q = a[hi],
    u = (t - p.t) / (q.t - p.t);
  return p.paths.map((r, i) =>
    r.map((v, j) => v.map((s, k) => mix(s, q.paths[i]?.[j]?.[k] ?? s, u))),
  );
}
export function contoursToPolys(rings) {
  let area = (r) =>
    Math.abs(
      r.reduce((s, p, i) => {
        let q = r[(i + 1) % r.length];
        return s + p[0] * q[1] - q[0] * p[1];
      }, 0),
    );
  let contains = (r, p) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      let a = r[i],
        b = r[j];
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        inside = !inside;
    }
    return inside;
  };
  let contours = rings
      .map(close)
      .filter((r) => r.length >= 4)
      .map((r) => ({ r, area: area(r), depth: 0 }))
      .sort((a, b) => b.area - a.area),
    out = [];
  contours.forEach((c, i) => {
    let parent = contours
      .slice(0, i)
      .reverse()
      .find((o) => contains(o.r, c.r[0]));
    c.depth = parent ? parent.depth + 1 : 0;
    if (c.depth % 2) {
      parent.poly.push(c.r);
      c.poly = parent.poly;
    } else {
      c.poly = [c.r];
      out.push(c.poly);
    }
  });
  return out;
}
function strokePath(line, width) {
  let polys = [];
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1],
      b = line[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      d = Math.hypot(dx, dy) || 1,
      x = ((-dy / d) * width) / 2,
      y = ((dx / d) * width) / 2;
    polys.push([
      [
        close([
          [a[0] + x, a[1] + y],
          [b[0] + x, b[1] + y],
          [b[0] - x, b[1] - y],
          [a[0] - x, a[1] - y],
        ]),
      ],
    ]);
  }
  return polys.length ? pc.union(...polys) : [];
}
export function outlines(c, l, t, seen = [], override) {
  if (!l || seen.includes(l.id)) return [];
  let v = (p) => val(c, l, p, t),
    w = v("width"),
    h = v("height"),
    trim = override ?? v("trim"),
    next = [...seen, l.id],
    byId = (id) => c.layers.find((a) => a.id === id),
    getSource = (n) => {
      let a = byId(n?.source || l.source);
      return a
        ? outlines(c, a, t, next, trim)
        : l.type === "text"
          ? textPolys(c, l, t, trim)
          : l.shape === "ellipse"
            ? ellipse(w, h)
            : l.shape === "path" && l.paths?.length
              ? contoursToPolys(
                  shapePoints(l, t).map((r) =>
                    smoothPath(r, l.closed !== false),
                  ),
                )
              : rect(w, h);
    },
    polys;
  if (l.nodes?.length) {
    let graph = layoutGraph(l),
      visiting = new Set(),
      done = new Map();
    function calc(n) {
      if (!n || visiting.has(n.id)) return [];
      if (done.has(n.id)) return done.get(n.id);
      visiting.add(n.id);
      let get = (k) => calc(graph.map.get(n.inputs[k])),
        g =
          n.kind === "source"
            ? getSource(n)
            : n.kind === "rect"
              ? rect(n.params.width || w, n.params.height || h)
              : n.kind === "ellipse"
                ? ellipse(n.params.width || w, n.params.height || h)
                : get("geo");
      let scalar = () => {
        let a = graph.map.get(n.inputs.amount);
        return a
          ? val(c, l, "node_" + a.rawId, t)
          : parameter(c, l, n, "amount", t, v("offset"));
      };
      if (n.kind === "repeat") {
        let base = g;
        g = [];
        for (
          let i = 0;
          i <
          Math.min(64, Math.max(1, parameter(c, l, n, "count", t, v("count"))));
          i++
        )
          g.push(...transformPolys(base, ([x, y]) => [x + scalar() * i, y]));
      }
      if (n.kind === "transform") {
        let vec = graph.map.get(n.inputs.vec),
          dx = vec ? parameter(c, l, vec, "x", t, 0) : scalar(),
          dy = vec ? parameter(c, l, vec, "y", t, 0) : n.params.y || 0;
        g = transformPolys(g, ([x, y]) => [x + dx, y + dy]);
      }
      if (["union", "difference", "intersection"].includes(n.kind)) {
        let b = get("b");
        if (g.length && b.length) g = pc[n.kind](g, b);
      }
      visiting.delete(n.id);
      done.set(n.id, g);
      return g;
    }
    polys = calc(graph.map.get(graph.root));
  } else if (l.type === "text") polys = textPolys(c, l, t, trim);
  else if (l.source) polys = getSource();
  else if (l.shape === "ellipse") polys = ellipse(w, h);
  else if (l.shape === "path") {
    let paths = shapePoints(l, t).map((p) => smoothPath(p, l.closed !== false));
    polys = paths.length
      ? l.closed === false
        ? paths.flatMap((r) => strokePath(r, Math.max(1, v("stroke"))))
        : contoursToPolys(paths)
      : [];
  } else polys = rect(w, h);
  for (let op of l.ops || []) {
    if (op.kind === "trim")
      polys = polys.map((p) =>
        p.map((r) => close(cutLength(r, clamp(v("trim") / 100)))),
      );
    if (op.kind === "repeat") {
      let base = polys;
      polys = [];
      for (let i = 0; i < Math.min(75, Math.max(1, v("count"))); i++)
        polys.push(
          ...transformPolys(base, ([x, y]) => [x + i * v("offset"), y]),
        );
    }
    if (["union", "difference", "intersection"].includes(op.kind)) {
      let other = byId(op.source);
      if (other) {
        let rel = world(c, l, t)
            .invert()
            .multiply(world(c, other, t)),
          b = transformPolys(outlines(c, other, t, next), ([x, y]) => {
            let p = new T.Vector3(x, y, 0).applyMatrix4(rel);
            return [p.x, p.y];
          });
        polys = pc[op.kind](polys, b);
      }
    }
  }
  return polys;
}
export function shapes(polys) {
  let res = [];
  for (let p of polys) {
    if (!p[0] || p[0].length < 4) continue;
    let s = new T.Shape(p[0].map((q) => new T.Vector2(...q)));
    s.holes = p
      .slice(1)
      .filter((r) => r.length >= 4)
      .map((r) => new T.Path(r.map((q) => new T.Vector2(...q))));
    res.push(s);
  }
  return res;
}
export function meshGeometry(c, l, t) {
  let v = (p) => val(c, l, p, t),
    p = outlines(c, l, t),
    s = shapes(p);
  if (!s.length) return new T.BufferGeometry();
  let net = network(c, l, t),
    depth =
      l.type === "solid" && net.extrude ? Math.max(0.02, net.depth) : 0.08,
    b =
      l.type === "solid" ? clamp(v("bevel"), 0, Math.min(depth * 0.45, 12)) : 0,
    g = new T.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: b > 0.01,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      steps: 2,
      curveSegments: 8,
    });
  let chain = [],
    visit = (a, seen = []) => {
      if (!a || seen.includes(a.id)) return;
      visit(
        c.layers.find((b) => b.id === a.source),
        [...seen, a.id],
      );
      let settings = a === l ? net : network(c, a, t);
      if (
        settings.field ||
        settings.bend ||
        settings.twist ||
        a.pins?.length ||
        a.fields?.length
      )
        chain.push(deformer(c, a, t, settings));
    };
  visit(l);
  let warped = chain.length > 0;
  if (warped) refine(g, 48);
  let source = c.layers.find((a) => a.id === l.source),
    alpha = alphaBounds.get(l) || alphaBounds.get(source);
  if (alpha?.some((a) => a.a < 0.999)) {
    let p = g.attributes.position,
      colors = [];
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i),
        y = p.getY(i),
        best = alpha.reduce((a, b) =>
          (x - b.x) ** 2 + (y - b.y) ** 2 < (x - a.x) ** 2 + (y - a.y) ** 2
            ? b
            : a,
        );
      colors.push(1, 1, 1, best.a);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  }
  let pos = g.attributes.position;
  if (warped) {
    let warp = (x, y, z) => chain.reduce((p, fn) => fn(...p), [x, y, z]);
    let memo = new Map();
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i),
        k = x + "," + y + "," + z,
        a = memo.get(k);
      if (!a) {
        a = warp(x, y, z);
        memo.set(k, a);
      }
      pos.setXYZ(i, ...a);
    }
    g.computeVertexNormals();
  }
  g.computeBoundingBox();
  return g;
}
export { rect, ellipse, strokePath };
