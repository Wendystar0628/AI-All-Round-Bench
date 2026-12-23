// Clipper 封装：布尔、偏移、描边轮廓。区域 = {outer:[[x,y]], holes:[...]}
const S = 1000;
const C = () => window.ClipperLib;
const toC = (pts) => pts.map((p) => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) }));
const fromC = (path) => path.map((q) => [q.X / S, q.Y / S]);

function fillType(rule) {
  const L = C();
  return rule === 'evenodd' ? L.PolyFillType.pftEvenOdd : L.PolyFillType.pftNonZero;
}
function treeToRegions(tree) {
  const out = [];
  const visit = (node) => {
    const region = { outer: fromC(node.Contour()), holes: [] };
    for (const h of node.Childs()) {
      region.holes.push(fromC(h.Contour()));
      for (const inner of h.Childs()) visit(inner);
    }
    if (region.outer.length > 2) out.push(region);
  };
  for (const n of tree.Childs()) visit(n);
  return out;
}
const ringsOf = (contours) => contours.map((c) => c.pts || c).filter((p) => p.length > 2).map(toC);

function execute(subj, clip, op, sRule, cRule) {
  const L = C();
  const c = new L.Clipper();
  c.StrictlySimple = true;
  if (subj.length) c.AddPaths(subj, L.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, L.PolyType.ptClip, true);
  const tree = new L.PolyTree();
  const type = { union: L.ClipType.ctUnion, difference: L.ClipType.ctDifference, intersection: L.ClipType.ctIntersection, xor: L.ClipType.ctXor }[op];
  c.Execute(type, tree, fillType(sRule), fillType(cRule));
  return treeToRegions(tree);
}
export function toRegions(contours, rule = 'nonzero') {
  const r = ringsOf(contours);
  if (!r.length) return [];
  return execute(r, [], 'union', rule, rule);
}
export function booleanOp(a, b, op, ruleA = 'nonzero', ruleB = 'nonzero') {
  const s = ringsOf(a), c = ringsOf(b);
  if (!s.length && (op === 'union' || op === 'xor')) return execute(c, [], 'union', ruleB, ruleB);
  if (!s.length) return [];
  return execute(s, c, op, ruleA, ruleB);
}
export function regionContours(regions) {
  const out = [];
  for (const r of regions) {
    out.push({ pts: r.outer, closed: true });
    for (const h of r.holes) out.push({ pts: h, closed: true });
  }
  return out;
}
export function offsetRegions(contours, delta, join = 'round', rule = 'nonzero') {
  const L = C();
  const regions = toRegions(contours, rule);
  if (Math.abs(delta) < 1e-4) return regions;
  const co = new L.ClipperOffset(3, 0.25 * S);
  const jt = { round: L.JoinType.jtRound, miter: L.JoinType.jtMiter, square: L.JoinType.jtSquare }[join] ?? L.JoinType.jtRound;
  const rings = regionContours(regions).map((c) => toC(c.pts));
  if (!rings.length) return [];
  co.AddPaths(rings, jt, L.EndType.etClosedPolygon);
  const tree = new L.PolyTree();
  co.Execute(tree, delta * S);
  return treeToRegions(tree);
}
export function strokeRegions(contours, width, cap = 'round', join = 'round') {
  const L = C();
  if (width <= 0.01) return [];
  const co = new L.ClipperOffset(4, 0.2 * S);
  const jt = { round: L.JoinType.jtRound, miter: L.JoinType.jtMiter, bevel: L.JoinType.jtSquare }[join] ?? L.JoinType.jtRound;
  const open = { round: L.EndType.etOpenRound, butt: L.EndType.etOpenButt, square: L.EndType.etOpenSquare }[cap] ?? L.EndType.etOpenRound;
  let any = false;
  for (const c of contours) {
    let p = toC(c.pts);
    if (p.length < 1) continue;
    if (p.length === 1) p = [p[0], { X: p[0].X + 1, Y: p[0].Y }];
    co.AddPath(p, jt, c.closed && p.length > 2 ? L.EndType.etClosedLine : open);
    any = true;
  }
  if (!any) return [];
  const tree = new L.PolyTree();
  co.Execute(tree, (width / 2) * S);
  // ClipperOffset 内部已对重叠结果求并
  return treeToRegions(tree);
}
