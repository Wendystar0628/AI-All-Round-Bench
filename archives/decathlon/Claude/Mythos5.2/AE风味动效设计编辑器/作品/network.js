import { colorAt } from "./model.js";
import { val } from "./model.js";
export function layoutGraph(l) {
  let all = [],
    root = "";
  function flatten(nodes, prefix, overrides = {}) {
    let end =
      nodes.find((n) => n.kind === "output") ||
      nodes.find(
        (n) =>
          n.kind === "group" && n.children?.some((c) => c.kind === "output"),
      ) ||
      nodes.at(-1);
    for (let orig of nodes) {
      let n = {
        ...orig,
        id: prefix + orig.id,
        rawId: orig.id,
        inputs: {
          ...Object.fromEntries(
            Object.entries(orig.inputs || {}).map(([k, v]) => [k, prefix + v]),
          ),
          ...overrides[orig.id],
        },
      };
      if (n.kind === "group") {
        let ports = {};
        for (let p of n.exposed || []) {
          (ports[p.node] ??= {})[p.port] = n.inputs[p.key];
        }
        flatten(n.children || [], n.id + "/", ports);
        n.kind = "pass";
        n.inputs = { geo: n.id + "/" + n.outId };
      }
      all.push(n);
    }
    return end ? prefix + end.id : "";
  }
  root = flatten(l.nodes || [], "");
  let map = new Map(all.map((n) => [n.id, n]));
  return { map, root };
}
export function network(c, l, t, graph = layoutGraph(l)) {
  let result = {
      depth: val(c, l, "depth", t),
      bevel: val(c, l, "bevel", t),
      field: l.field,
      bend: val(c, l, "bend", t),
      twist: val(c, l, "twist", t),
      color: colorAt(c, l, "fill", t),
      extrude: !l.nodes.length,
    },
    visited = new Set();
  if (!graph.root) return result;
  let hasDef = false;
  function visit(k) {
    let n = graph.map.get(k);
    if (!n || visited.has(k)) return;
    visited.add(k);
    for (let id of Object.values(n.inputs)) visit(id);
    if (n.kind === "extrude") {
      result.extrude = true;
      let a = graph.map.get(n.inputs.amount);
      if (a) result.depth = val(c, l, "node_" + a.rawId, t);
    }
    if (n.kind === "deform") {
      hasDef = true;
      let f = graph.map.get(n.inputs.field);
      if (f) result.field = f.source;
    }
    if (n.kind === "output") {
      let color = graph.map.get(n.inputs.color);
      if (color) result.color = color.params.color || l.fill;
    }
  }
  visit(graph.root);
  if (l.nodes.some((n) => n.kind === "deform") && !hasDef) {
    result.field = "";
    result.bend = result.twist = 0;
  }
  return result;
}
export function parameter(c, l, n, p, t, fallback) {
  let key = "node_" + n.rawId + "_" + p;
  return key in l.props ? val(c, l, key, t) : (n.params[p] ?? fallback);
}
