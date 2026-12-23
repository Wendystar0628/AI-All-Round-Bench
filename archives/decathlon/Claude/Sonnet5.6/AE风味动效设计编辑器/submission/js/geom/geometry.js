// 图层几何的唯一管线：显示、变形、发射、碰撞、点选都从这里取
import { evalShape, shapeRegions, shapesToContours, shapeSignature } from './shapes.js';
import { evalNode, memo, fieldFromLayer, deformGeo, defaultHooks, regionsOf } from './nodes.js';
import { extrudeRegions, flatMesh, gridMesh, sphereMesh, torusMesh, cylinderMesh, computeNormals } from './mesh.js';
import { rectPath, flattenPath, resamplePts, pointInContours, distToContours, bbox } from './path.js';
import { toRegions, regionContours, strokeRegions, offsetRegions } from './clip.js';
import { textContours } from '../text/text.js';
import { applyBend, applyTwist, applyField, applySquash, applyNoise, applyPins, makeMLS, pinsActive } from './deform.js';
import { fieldKey } from './fields.js';
import { triangulateRings } from './tri.js';
import { BVH } from './bvh.js';
import { hashStr } from '../core/math.js';

const h = (s) => (s.length < 90 ? s : `${hashStr(s).toString(36)}:${s.length}`);

// 图层的图钉（当前时刻）
export function layerPins(scene, comp, layer, t) {
  return (layer.pins || []).map((pin) => {
    const v = (k) => scene.value(comp, layer.id, `pins.${pin.id}.${k}`, t);
    return { id: pin.id, p: pin.rest, q: v('position'), rot: v('rotation'), scale: v('scale'), radius: pin.radius, type: pin.type };
  });
}

// 二维图层的实心轮廓（局部坐标），含图钉变形
export function layerContours2D(scene, comp, layer, t) {
  let contours = null;
  if (layer.type === 'shape') contours = shapesToContours(evalShape(scene, comp, layer, t));
  else if (layer.type === 'text') contours = textContours(textParams(scene, comp, layer, t)).contours;
  else if (layer.type === 'solid') contours = [flattenPath(rectPath(layer.solid.width, layer.solid.height))];
  else if (layer.type === 'precomp') { const c = scene.project.comps[layer.precomp.compId]; if (c) contours = [flattenPath(rectPath(c.width, c.height))]; }
  if (!contours) return [];
  const pins = layerPins(scene, comp, layer, t);
  if (pins.length && pinsActive(pins)) {
    const f = makeMLS(pins);
    contours = contours.map((c) => ({ closed: c.closed, pts: resamplePts(c.pts, c.closed, 8).map((p) => f(p[0], p[1])) }));
  }
  return contours;
}
export function textParams(scene, comp, layer, t) {
  const v = (k) => scene.value(comp, layer.id, `text.${k}`, t);
  return { text: v('source'), font: layer.text.font, size: v('size'), lineHeight: v('lineHeight'), align: layer.text.align, tracking: v('tracking') };
}

// 图钉网格（拓扑按静止形状缓存，顶点随图钉移动）
export function pinMesh(contours, pins, density = 18) {
  const regions = toRegions(contours, 'nonzero');
  let key = 'pinmesh';
  for (const r of regions) key += `|${r.outer.length}:${Math.round(r.outer[0][0])}:${r.holes.length}`;
  for (const r of regions) { let s = 0; for (const p of r.outer) s = (s * 31 + Math.round(p[0] * 8) + Math.round(p[1] * 8) * 7) | 0; key += `,${s}`; }
  const rest = memo(h(`${key}|${density}`), () => {
    const pos = [], idx = [];
    for (const r of regions) {
      const m = triangulateRings([r.outer, ...r.holes], density, { edge: density * 0.6 });
      const base = pos.length / 2;
      for (const p of m.pts) pos.push(p[0], p[1]);
      for (const i of m.tris) idx.push(base + i);
    }
    return { pos, idx };
  });
  const f = makeMLS(pins);
  const pos = new Float32Array(rest.pos.length);
  for (let i = 0; i < rest.pos.length; i += 2) { const q = f(rest.pos[i], rest.pos[i + 1]); pos[i] = q[0]; pos[i + 1] = q[1]; }
  return { pos, idx: rest.idx };
}

function primitiveMesh(scene, comp, layer, t) {
  const p = layer.geo.primitive;
  const v = (k) => scene.value(comp, layer.id, `geo.primitive.${k}`, t);
  const shape = p.shape;
  const vals = ['width', 'height', 'depth', 'radius', 'bevel'].map(v);
  const [w, hh, d, r, b] = vals;
  const key = `prim|${shape}|${vals.join(',')}`;
  return {
    key,
    mesh: memo(key, () => {
      if (shape === 'sphere') return sphereMesh(r);
      if (shape === 'torus') return torusMesh(r, Math.max(4, b * 2 || r / 4));
      if (shape === 'cylinder') return cylinderMesh(r, hh);
      if (shape === 'plane') return (() => { const m = gridMesh(w, hh, 24, 24); return m; })();
      const rect = [flattenPath(rectPath(w, hh, shape === 'rounded' ? Math.min(w, hh) * 0.18 : 0))];
      return extrudeRegions(toRegions(rect, 'nonzero'), { depth: d, bevel: Math.min(b, d / 3, w / 3, hh / 3), bevelSegments: 3, capDensity: 48, edge: 24 });
    }),
  };
}

/**
 * 三维几何图层在时刻 t 的网格（局部坐标），含节点与变形器
 * 返回 {mesh, key}
 */
export function layerGeometry(scene, comp, layer, t, visiting = new Set()) {
  if (!layer || !layer.geo) return null;
  if (visiting.has(layer.id)) return null;
  visiting = new Set(visiting).add(layer.id);
  const src = layer.geo.source || { type: 'primitive' };
  const matrix = scene.world(comp, layer, t);
  const ex = (k) => scene.value(comp, layer.id, `geo.extrude.${k}`, t);
  let res = null;
  const extrudeContours = (contours, key) => {
    const depth = ex('depth'), bevel = ex('bevel'), seg = layer.geo.extrude.segments;
    const k = h(`ex|${Math.round(depth * 20) / 20},${Math.round(bevel * 20) / 20},${seg}|${key}`);
    return { key: k, mesh: memo(k, () => (depth <= 0.5 ? flatMesh(toRegions(contours, 'nonzero'), 24) : extrudeRegions(toRegions(contours, 'nonzero'), { depth, bevel, bevelSegments: seg }))) };
  };
  if (src.type === 'primitive') res = primitiveMesh(scene, comp, layer, t);
  else if (src.type === 'node') {
    const g = evalNode(scene, comp, src.nodeId, null, t, { matrix, visiting: new Set([`layer>${layer.id}`]), hooks: { layerGeometry: (s, c, l, tt) => layerGeometry(s, c, l, tt, visiting) } });
    if (!g) return null;
    if (g.type === 'solid') res = { key: g.key, mesh: g.mesh };
    else if (g.type === 'mesh2d') res = { key: g.key, mesh: g.mesh };
    else if (g.type === 'path') res = extrudeContours(g.contours, g.key);
    else return null;
  } else if (src.type === 'layer') {
    const srcLayer = comp.layers.find((l) => l.id === src.layerId);
    if (!srcLayer || srcLayer.id === layer.id) return null;
    if (srcLayer.geo) res = layerGeometry(scene, comp, srcLayer, t, visiting);
    else {
      const contours = layerContours2D(scene, comp, srcLayer, t);
      if (!contours.length) return null;
      let s = 0;
      for (const c of contours) for (const p of c.pts) s = (s * 31 + Math.round(p[0] * 32) * 7 + Math.round(p[1] * 32)) | 0;
      res = extrudeContours(contours, `L${srcLayer.id}:${s}:${contours.length}`);
    }
  }
  if (!res || !res.mesh.idx.length) return res;
  // 图层级变形器与图钉
  const pins = layerPins(scene, comp, layer, t);
  const active = (layer.geo.deformers || []).filter((d) => d.on !== false);
  if (pins.length && pinsActive(pins)) {
    const k = h(`pins|${JSON.stringify(pins)}|${res.key}`);
    res = deformGeo({ type: 'solid', mesh: res.mesh, key: res.key }, k, (pos) => applyPins(pos, pins));
  }
  for (const d of active) {
    const v = (k) => scene.value(comp, layer.id, `geo.deformers.${d.id}.${k}`, t);
    const base = { type: 'solid', mesh: res.mesh, key: res.key };
    if (d.type === 'bend' || d.type === 'twist') {
      const axis = v('axis'), angle = v('angle'), length = v('length');
      if (Math.abs(angle) < 1e-4) continue;
      res = deformGeo(base, h(`${d.type}|${axis},${angle},${length}|${res.key}`), (pos) => (d.type === 'bend' ? applyBend : applyTwist)(pos, { axis, angle, length }));
    } else if (d.type === 'noise') {
      const amount = v('amount'), frequency = v('frequency'), evolution = v('evolution');
      if (Math.abs(amount) < 1e-4) continue;
      res = deformGeo(base, h(`noise|${amount},${frequency},${evolution}|${res.key}`), (pos, nrm) => applyNoise(pos, nrm, { amount, frequency, evolution, seed: 3 }));
    } else if (d.type === 'field' || d.type === 'squash') {
      const fl = comp.layers.find((l) => l.id === d.field);
      if (!fl) continue;
      const field = fieldFromLayer(scene, comp, fl, t);
      const mk = matrix.map((x) => Math.round(x * 100)).join(',');
      if (d.type === 'field') {
        const strength = v('strength'), mode = v('mode'), vector = v('vector');
        if (Math.abs(strength) < 1e-6) continue;
        res = deformGeo(base, h(`field|${strength},${mode},${vector}|${fieldKey(field)}|${mk}|${res.key}`), (pos, nrm) => applyField(pos, nrm, field, { strength, mode, vector, matrix }));
      } else {
        const amount = v('amount'), axis = v('axis');
        if (Math.abs(amount) < 1e-6) continue;
        let pivot = -Infinity;
        const k = { x: 0, y: 1, z: 2 }[axis] ?? 2;
        for (let i = k; i < res.mesh.pos.length; i += 3) pivot = Math.max(pivot, res.mesh.pos[i]);
        res = deformGeo(base, h(`squash|${amount},${axis}|${fieldKey(field)}|${mk}|${res.key}`), (pos) => applySquash(pos, field, { amount, axis, matrix, pivot }));
      }
    }
  }
  return { mesh: res.mesh, key: res.key };
}
defaultHooks.layerGeometry = (s, c, l, t) => layerGeometry(s, c, l, t);

// 网格的 BVH（同一拓扑复用并 refit）
const bvhCache = new WeakMap();
export function meshBVH(mesh) {
  let b = bvhCache.get(mesh.idx);
  if (!b) { b = new BVH(mesh); bvhCache.set(mesh.idx, b); }
  else if (b.pos !== mesh.pos) b.refit(mesh.pos);
  return b;
}
export { evalNode, regionsOf };
export { pointInContours, distToContours, bbox, offsetRegions, strokeRegions, regionContours, shapeRegions, shapeSignature, computeNormals };
