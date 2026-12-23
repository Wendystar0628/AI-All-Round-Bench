// 点选：按最终画面从上到下；三维区间取最近的真实表面，孔洞与透明部分可穿过
import { M, V, clamp } from '../core/math.js';
import { val } from '../core/anim.js';
import * as model from '../core/model.js';
import * as S from '../core/scene.js';
import { inShape, distToPath, pointInPoly, flat } from '../geo/path.js';
import { bvhOf } from '../sim/bvh.js';
import { stateAt } from '../sim/particles.js';
const inMesh = (m, x, y) => { const p = m.pos, I = m.idx; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; const d = (p[b + 1] - p[c + 1]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 1] - p[c + 1]); if (Math.abs(d) < 1e-9) continue; const u = ((p[b + 1] - p[c + 1]) * (x - p[c]) + (p[c] - p[b]) * (y - p[c + 1])) / d, v = ((p[c + 1] - p[a + 1]) * (x - p[c]) + (p[a] - p[c]) * (y - p[c + 1])) / d; if (u >= 0 && v >= 0 && u + v <= 1) return true; } return false; };
export function hitLocal(l, t, x, y, tol = 0, depth = 0) { // 图层局部平面点
  if (l.masks?.length) { let a = null; for (const m of l.masks) { if (!m.on) continue; const pa = val(m.p.path, t); if (!pa?.length) continue; let k = pa.reduce((s, c) => s + Math.abs(pointInPoly(flat(c), x, y)), 0) % 2 === 1; if (val(m.p.inv, t)) k = !k; const md = val(m.p.mode, t); if (a === null) a = md !== 'add'; a = md === 'add' ? a || k : md === 'sub' ? a && !k : a && k; } if (a === false) return false; }
  if (l.type === 'precomp') { const s = model.byId(l.src); if (!s || x < 0 || y < 0 || x > s.w || y > s.h || depth > 6) return false; return !!pick(s, S.srcTime(l, t), x, y, null, { inner: true, depth: depth + 1, tol }); }
  if (!l.content) return false; const g = S.layerGeo(l, t); if (l.type === 'geo3d') return g.mesh ? inMesh(g.mesh, x, y) : g.shapes.some(s => inShape(s, x, y));
  if (val(l.style.fillOn, t) && val(l.style.fillOp, t) > 0) { if (g.mesh ? inMesh(g.mesh, x, y) : g.shapes?.some(s => (s.op ?? 1) > .01 && inShape(s, x, y))) return true; } if (val(l.style.strokeOn, t) || tol) { const w = (val(l.style.strokeOn, t) ? val(l.style.strokeW, t) / 2 : 0) + tol; if (S.asShapes(g).some(s => s.cs.some(c => distToPath(c, x, y) <= w))) return val(l.style.strokeOn, t) || (tol > 0 && val(l.style.fillOn, t)); } return false;
}
export function hit3(e, ray, tol = 0) { // 返回世界射线参数
  const { l } = e, W = S.entryMat(e), I = M.inv(W), o = M.pt(I, ray.o), d = M.dir(I, ray.d); if (l.type === 'particle') { let b = null; for (const q of stateAt(l, e.t, false)) { const v = V.sub(q.p, ray.o), t = V.dot(v, ray.d), r = V.len(V.sub(v, V.mul(ray.d, t))); if (t > 0 && r < Math.max(6, val(l.opt.size0, e.t) * .6) + tol && (!b || t < b.t)) b = { t }; } return b; }
  const g = l.content && S.layerGeo(l, e.t); if (g?.mesh && (l.type === 'geo3d' || g.mesh.dim === 3)) { const h = bvhOf(g.mesh).ray(o, d); return h ? { t: h.t, tri: h.tri } : null; } if (Math.abs(d[2]) < 1e-9) return null; const t = -o[2] / d[2]; if (t <= 0) return null; return hitLocal(l, e.t, o[0] + d[0] * t, o[1] + d[1] * t, tol) ? { t } : null;
}
export function pick(c, t, x, y, cam, o = {}) { // 合成坐标 → {layer, point}
  cam ||= S.cameraAt(c, t); const E = S.entries(c, t, {}), sel = e => { if (o.inner) return true; const id = e.key.split('/')[0], l = model.byId(id) || e.l; return !l.locked && l; }; const top = e => o.inner ? e.l : model.byId(e.key.split('/')[0]) || e.l; let i = E.length - 1; const ray = S.ray(cam, x, y);
  while (i >= 0) { const e = E[i]; if (e.d3 && !e.l.matte && e.l.type !== 'adjust') { let best = null; while (i >= 0 && E[i].d3 && !E[i].l.matte && E[i].l.type !== 'adjust') { const q = E[i--]; if (q.op < .01 || !sel(q)) continue; const h = hit3(q, ray, o.tol || 0); if (h && (!best || h.t < best.t - 1e-6)) best = { ...h, e: q }; } if (best) return { layer: top(best.e), t: best.t, p: V.add(ray.o, V.mul(ray.d, best.t)), tri: best.tri }; continue; }
    i--; if (e.l.type === 'adjust' || e.op < .01 || !sel(e)) continue; if (e.d3) { const h = hit3(e, ray, o.tol || 0); if (h) return { layer: top(e), p: V.add(ray.o, V.mul(ray.d, h.t)) }; continue; } const q = M.pt(M.inv(S.entryMat(e)), [x, y, 0]); if (hitLocal(e.l, e.t, q[0], q[1], o.tol || 0, o.depth || 0)) return { layer: top(e), p: [x, y, 0] }; }
  return null;
}
export { clamp };
