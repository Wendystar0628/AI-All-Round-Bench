// 形状图层：图元 → 按顺序应用算子（修剪、重复器、合并、偏移、圆角、摆动）
import { rectPath, ellipsePath, polygonPath, starPath, flattenPath, trimContours, resamplePts, signedArea } from './path.js';
import { booleanOp, toRegions, regionContours, offsetRegions } from './clip.js';
import { noise1, DEG } from '../core/math.js';

// 某时刻某图元的贝塞尔路径
export function itemPaths(scene, comp, layer, item, t) {
  const v = (k) => scene.value(comp, layer.id, `shape.items.${item.id}.${k}`, t);
  if (item.type === 'path') return v('path') || [];
  const [x, y] = v('position');
  if (item.type === 'rect') { const [w, h] = v('size'); return [rectPath(w, h, v('roundness'), x, y)]; }
  if (item.type === 'ellipse') { const [w, h] = v('size'); return [ellipsePath(w, h, x, y)]; }
  const n = Math.max(3, Math.round(v('points')));
  if (item.type === 'polygon') return [polygonPath(n, v('radius'), x, y, v('rotation') * DEG)];
  return [starPath(n, v('radius'), v('inner'), x, y, v('rotation') * DEG)];
}

const asRings = (shape) => (shape.canon ? shape.contours : regionContours(toRegions(shape.contours, shape.rule || 'evenodd')));

function applyOp(scene, comp, layer, op, shapes, t) {
  const v = (k) => scene.value(comp, layer.id, `shape.ops.${op.id}.${k}`, t);
  if (op.type === 'trim') {
    const s = v('start'), e = v('end'), o = v('offset'), mode = v('mode');
    if (mode === 'sequential') {
      // 依次修剪：按全部轮廓的总长度推进
      const trimmed = trimContours(shapes.flatMap((sh) => sh.contours), s, e, o, 'sequential');
      return trimmed.length ? [{ ...shapes[0], contours: trimmed, canon: false }] : [];
    }
    return shapes.map((sh) => ({ ...sh, contours: trimContours(sh.contours, s, e, o), canon: false })).filter((x) => x.contours.length);
  }
  if (op.type === 'repeater') {
    const n = Math.max(0, Math.min(200, Math.round(v('copies'))));
    const off = v('offset'), pos = v('position'), rot = v('rotation') * DEG, sc = v('scale') / 100, an = v('anchor');
    const so = v('startOpacity') / 100, eo = v('endOpacity') / 100;
    const out = [];
    for (let k = 0; k < n; k++) {
      const i = k + off;
      const s = Math.pow(Math.max(0, sc), i), a = rot * i;
      const c = Math.cos(a) * s, sn = Math.sin(a) * s;
      const map = (p) => {
        const x = p[0] - an[0], y = p[1] - an[1];
        return [an[0] + x * c - y * sn + pos[0] * i, an[1] + x * sn + y * c + pos[1] * i];
      };
      const opacity = n > 1 ? so + (eo - so) * (k / (n - 1)) : so;
      for (const sh of shapes) out.push({ ...sh, contours: sh.contours.map((ct) => ({ ...ct, pts: ct.pts.map(map) })), opacity: sh.opacity * opacity });
    }
    return out;
  }
  if (op.type === 'merge') {
    if (!shapes.length) return shapes;
    const mode = v('mode');
    let acc = asRings(shapes[0]);
    if (mode === 'union') acc = regionContours(toRegions(shapes.flatMap(asRings), 'nonzero'));
    else if (mode === 'subtract') {
      const rest = shapes.slice(1).flatMap(asRings);
      if (rest.length) acc = regionContours(booleanOp(acc, regionContours(toRegions(rest, 'nonzero')), 'difference', 'nonzero', 'nonzero'));
    } else {
      for (let i = 1; i < shapes.length; i++) acc = regionContours(booleanOp(acc, asRings(shapes[i]), mode === 'intersect' ? 'intersection' : 'xor', 'nonzero', 'nonzero'));
    }
    return acc.length ? [{ contours: acc, opacity: shapes[0].opacity, canon: true }] : [];
  }
  if (op.type === 'offset' || op.type === 'round') {
    return shapes.map((sh) => {
      let rings = asRings(sh);
      if (op.type === 'offset') rings = regionContours(offsetRegions(rings, v('amount'), v('join'), 'nonzero'));
      else {
        const r = Math.max(0, v('radius'));
        if (r > 0) {
          rings = regionContours(offsetRegions(rings, -r, 'miter', 'nonzero'));
          rings = regionContours(offsetRegions(rings, r, 'round', 'nonzero'));
          rings = regionContours(offsetRegions(rings, r, 'miter', 'nonzero'));
          rings = regionContours(offsetRegions(rings, -r, 'round', 'nonzero'));
        }
      }
      return { ...sh, contours: rings, canon: true };
    }).filter((x) => x.contours.length);
  }
  if (op.type === 'wiggle') {
    const amp = v('amount'), size = Math.max(2, v('size')), phase = t * v('speed');
    return shapes.map((sh, si) => ({
      ...sh,
      contours: sh.contours.map((c, ci) => {
        const pts = resamplePts(c.pts, c.closed, Math.max(3, size / 3));
        const n = pts.length;
        return {
          closed: c.closed,
          pts: pts.map((p, i) => {
            const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
            const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
            const k = noise1((i * 3) / Math.max(3, size / 3) / 3 + phase, 31 + ci * 7 + si * 13) * amp;
            return [p[0] - (dy / l) * k, p[1] + (dx / l) * k];
          }),
        };
      }),
    }));
  }
  return shapes;
}

// 返回 [{contours:[{pts,closed}], opacity, canon}]
export function evalShape(scene, comp, layer, t) {
  const sh = layer.shape;
  let shapes = sh.items.map((item) => ({
    contours: itemPaths(scene, comp, layer, item, t).map((p) => flattenPath(p, 0.25)).filter((c) => c.pts.length > 1),
    opacity: 1, rule: sh.fill.rule,
  })).filter((s) => s.contours.length);
  for (const op of sh.ops) if (op.on !== false) shapes = applyOp(scene, comp, layer, op, shapes, t);
  return shapes;
}
// 形状的实心区域（供填充、挤出、碰撞）
export function shapeRegions(shape) {
  return toRegions(shape.contours, shape.canon ? 'nonzero' : shape.rule || 'evenodd');
}
export function shapesToContours(shapes) {
  const all = [];
  for (const s of shapes) all.push(...regionContours(shapeRegions(s)));
  return all.length ? regionContours(toRegions(all, 'nonzero')) : [];
}
export function shapeSignature(shapes) {
  let h = 0, n = 0;
  for (const s of shapes) for (const c of s.contours) for (const p of c.pts) { h = (h * 31 + Math.round(p[0] * 64) * 7 + Math.round(p[1] * 64)) | 0; n++; }
  return `${h}:${n}:${shapes.length}`;
}
export { signedArea };
