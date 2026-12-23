// 图层 → 绘制项（三角网格 + 颜色/纹理），二维与三维平面层共用
import { evalShape, shapeRegions, shapeSignature } from '../geom/shapes.js';
import { memo } from '../geom/nodes.js';
import { regionsToTriangles } from '../geom/tri.js';
import { strokeRegions, regionContours, offsetRegions } from '../geom/clip.js';
import { layerPins, pinMesh, textParams } from '../geom/geometry.js';
import { pinsActive } from '../geom/deform.js';
import { layoutText, selectorWeight } from '../text/text.js';
import { m4ident, m4mul, m4translate, m4rotZ, m4scale, DEG, hashStr } from '../core/math.js';

export function triMesh(xy, key) {
  const build = () => {
    const n = xy.length / 2;
    const pos = new Float32Array(n * 3), idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = xy[i * 2]; pos[i * 3 + 1] = xy[i * 2 + 1]; idx[i] = i; }
    return { pos, idx, nrm: null };
  };
  return key ? memo(key, build) : build();
}
function indexedMesh(xy, idx) {
  const n = xy.length / 2;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = xy[i * 2]; pos[i * 3 + 1] = xy[i * 2 + 1]; }
  return { pos, idx: idx instanceof Uint32Array ? idx : new Uint32Array(idx), nrm: null };
}
export function quadMesh(w, h, key) {
  return memo(`quad|${w}|${h}|${key || ''}`, () => ({
    pos: new Float32Array([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0]),
    idx: new Uint32Array([0, 1, 2, 0, 2, 3]),
    uv: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
    nrm: null,
  }));
}

function regionKey(contours) {
  let h = 2166136261;
  for (const c of contours) { h = Math.imul(h ^ c.pts.length, 16777619); for (const p of c.pts) h = Math.imul(h ^ (Math.round(p[0] * 16) * 131 + Math.round(p[1] * 16)), 16777619); }
  return (h >>> 0).toString(36);
}

// 返回 {items:[{mesh, matrix, color:[r,g,b], alpha, gradient}], wire:[mesh]}
export function shapeItems(scene, comp, layer, t) {
  const sh = layer.shape;
  const V = (p) => scene.value(comp, layer.id, p, t);
  const shapes = evalShape(scene, comp, layer, t);
  const pins = layerPins(scene, comp, layer, t);
  const usePins = pins.length > 0;
  const items = [], wire = [];
  const fill = sh.fill, stroke = sh.stroke;
  const fc = V('shape.fill.color'), fo = V('shape.fill.opacity') / 100;
  const sc = V('shape.stroke.color'), so = V('shape.stroke.opacity') / 100, sw = V('shape.stroke.width');
  let gradient = null;
  if (fill.gradientOn) {
    const a = V('shape.fill.gradientAngle') * DEG;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const s of shapes) for (const c of s.contours) for (const p of c.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.abs((Math.cos(a) * (x1 - x0)) / 2) + Math.abs((Math.sin(a) * (y1 - y0)) / 2) || 1;
    gradient = { g0: [cx - Math.cos(a) * r, cy - Math.sin(a) * r], g1: [cx + Math.cos(a) * r, cy + Math.sin(a) * r], color2: V('shape.fill.color2') };
  }
  const sig = shapeSignature(shapes);
  shapes.forEach((s, si) => {
    if (fill.on && fo > 0) {
      let mesh;
      if (usePins) {
        const pm = pinMesh(regionContours(shapeRegions(s)), pins);
        mesh = indexedMesh(pm.pos, pm.idx);
        wire.push(mesh);
      } else mesh = memo(`fill|${layer.id}|${si}|${sig}|${s.rule}`, () => triMesh(regionsToTriangles(shapeRegions(s))));
      if (mesh.idx.length) items.push({ mesh, color: fc, alpha: fo * s.opacity, gradient });
    }
    if (stroke.on && so > 0 && sw > 0.05) {
      let mesh;
      if (usePins) {
        const rings = regionContours(strokeRegions(s.contours, sw, stroke.cap, stroke.join));
        const pm = pinMesh(rings, pins, 14);
        mesh = indexedMesh(pm.pos, pm.idx);
        wire.push(mesh);
      } else mesh = memo(`stroke|${layer.id}|${si}|${sig}|${Math.round(sw * 100)}|${stroke.cap}|${stroke.join}`, () => triMesh(regionsToTriangles(strokeRegions(s.contours, sw, stroke.cap, stroke.join))));
      if (mesh.idx.length) items.push({ mesh, color: sc, alpha: so * s.opacity });
    }
  });
  return { items, wire };
}

// 带动画器的文字单元
export function textUnits(scene, comp, layer, t) {
  const params = textParams(scene, comp, layer, t);
  const lay = layoutText(params);
  const anims = layer.text.animators.map((a) => {
    const v = (k) => scene.value(comp, layer.id, `text.animators.${a.id}.${k}`, t);
    return {
      sel: { start: v('start'), end: v('end'), offset: v('offset'), smoothness: v('smoothness'), shape: a.shape },
      basedOn: a.basedOn, position: v('position'), rotation: v('rotation'), scale: v('scale'), opacity: v('opacity'),
    };
  });
  const units = lay.units.filter((u) => !u.blank).map((u) => {
    let x = 0, y = 0, rot = 0, sc = 1, op = 1;
    for (const a of anims) {
      const [i, n] = a.basedOn === 'word' ? [u.word, lay.words] : a.basedOn === 'line' ? [u.line, lay.lines] : [u.index, lay.chars];
      const w = selectorWeight(i, n, a.sel);
      if (!w) continue;
      x += a.position[0] * w; y += a.position[1] * w; rot += a.rotation * w;
      sc *= 1 + (a.scale / 100 - 1) * w;
      op *= 1 + (a.opacity / 100 - 1) * w;
    }
    // 绕字符自身中心变换
    let m = m4translate(u.cx + x, u.cy + y, 0);
    if (rot) m = m4mul(m, m4rotZ(rot * DEG));
    if (sc !== 1) m = m4mul(m, m4scale(sc, sc, 1));
    return { ...u, matrix: m, opacity: Math.max(0, Math.min(1, op)) };
  });
  return { units, pending: lay.pending, params };
}

export function textItems(scene, comp, layer, t) {
  const tx = layer.text;
  const V = (p) => scene.value(comp, layer.id, p, t);
  const { units, params } = textUnits(scene, comp, layer, t);
  const fill = V('text.fill'), sc = V('text.strokeColor'), sw = V('text.strokeWidth');
  const pins = layerPins(scene, comp, layer, t);
  const usePins = pins.length > 0 && pinsActive(pins);
  const items = [], wire = [];
  for (const u of units) {
    const g = u.glyph;
    if (!g.regions) continue;
    const base = `glyph|${tx.font}|${u.ch}|${params.size}`;
    if (tx.strokeOn && sw > 0.05) {
      const mesh = memo(`${base}|s${Math.round(sw * 10)}`, () => triMesh(regionsToTriangles(strokeRegions(g.contours, sw, 'round', 'round'))));
      if (mesh.idx.length) items.push({ mesh, matrix: u.matrix, color: sc, alpha: u.opacity });
    }
    if (tx.fillOn) {
      let mesh, matrix = u.matrix;
      if (usePins || (pins.length && layer.pins.length)) {
        const world = g.contours.map((c) => ({ closed: true, pts: c.pts.map((p) => [p[0] + u.cx, p[1] + u.cy]) }));
        const pm = pinMesh(world, pins);
        mesh = indexedMesh(pm.pos, pm.idx);
        matrix = m4mul(u.matrix, m4translate(-u.cx, -u.cy, 0));
        wire.push({ mesh, matrix });
      } else mesh = memo(base, () => triMesh(g.tris));
      if (mesh.idx.length) items.push({ mesh, matrix, color: fill, alpha: u.opacity });
    }
  }
  return { items, wire };
}
export { regionKey, offsetRegions, hashStr, m4ident };
