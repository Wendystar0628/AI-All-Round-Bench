// 形状图层求值：组内路径/填充/描边/修剪路径/重复器/合并路径（布尔）
import { evalProp } from '../core/eval.js';
import { flattenPath, trimPath, transformPath, pathBounds, emptyPath, splitIntoChunks } from './path.js';
import { booleanPaths, triangulate } from './boolean.js';
import { m2compose, m2mul, m2translate, m2rotate, m2scale, hexToRgba, deg2rad, clamp } from '../core/util.js';
import { layoutText, textToContours } from '../text/text.js';
import { evalKeys as evalKeysLocal } from '../core/props.js';

// 若图层配置了 strokeFromText，则从文字源动态生成笔画分块组（换字后自动重新生成）
function buildStrokeFromTextGroups(ctx, comp, layer, time) {
  const cfg = layer.strokeFromText;
  const src = comp.layers.find(l => l.name === cfg.sourceLayer);
  if (!src || src.type !== 'text') return [];
  const vals = {
    content: evalProp(ctx, comp, src, 'text.content', time),
    fontFamily: evalProp(ctx, comp, src, 'text.fontFamily', time),
    fontSize: evalProp(ctx, comp, src, 'text.fontSize', time),
    fontWeight: evalProp(ctx, comp, src, 'text.fontWeight', time),
    lineHeight: evalProp(ctx, comp, src, 'text.lineHeight', time),
    letterSpacing: evalProp(ctx, comp, src, 'text.letterSpacing', time),
    align: evalProp(ctx, comp, src, 'text.align', time),
  };
  const layout = layoutText(vals);
  const glyphPath = textToContours(vals, layout);
  const chunks = splitIntoChunks(glyphPath, cfg.chunkCount || 7);
  const groups = [];
  chunks.forEach((chunkPath, i) => {
    const trimCfg = (cfg.trims || [])[i];
    groups.push({
      id: 'auto_' + i, name: '笔 ' + (i + 1), visible: true,
      transform: { anchor: [0, 0], position: [0, 0], scale: [100, 100], rotation: 0 },
      items: [
        { id: 'auto_p' + i, kind: 'path', name: '路径', path: { type: 'path', value: chunkPath, keys: [], animated: false }, _paths: {} },
        { id: 'auto_t' + i, kind: 'trim', name: '修剪路径',
          start: trimCfg ? trimCfg.start : { type: 'number', value: 0, keys: [], animated: false },
          end: trimCfg ? trimCfg.end : { type: 'number', value: 100, keys: [], animated: false },
          offset: trimCfg ? trimCfg.offset : { type: 'number', value: 0, keys: [], animated: false },
          _paths: trimCfg ? { start: `strokeFromText.trims.${i}.start`, end: `strokeFromText.trims.${i}.end`, offset: `strokeFromText.trims.${i}.offset` } : {} },
        { id: 'auto_s' + i, kind: 'stroke', name: '描边',
          color: cfg.strokeColor, width: cfg.strokeWidth, opacity: cfg.strokeOpacity,
          _paths: { color: 'strokeFromText.strokeColor', width: 'strokeFromText.strokeWidth', opacity: 'strokeFromText.strokeOpacity' } },
      ],
    });
  });
  return groups;
}

// 返回 { fills: [{contours, color}], strokes: [{polylines, color, width}] }（图层空间，flattened）
export function evalShapeLayer(ctx, comp, layer, time) {
  const fills = [];
  const strokes = [];
  let groups = layer.content?.groups || [];
  if (layer.strokeFromText) {
    groups = buildStrokeFromTextGroups(ctx, comp, layer, time);
  }
  for (const group of groups) {
    if (group.visible === false) continue;
    let currentPaths = [];
    const items = group.items || [];
    // 属性求值：优先 _paths 指向的真实路径（支持关键帧/表达式），否则取内联值
    const evalItemProp = (item, key, computedPath) => {
      const p = item._paths && item._paths[key];
      if (p) return evalProp(ctx, comp, layer, p, time);
      if (computedPath && !item._paths) return evalProp(ctx, comp, layer, computedPath, time);
      const v = item[key];
      if (v && v.type && Array.isArray(v.keys)) return evalKeysLocal(v, time);
      return v;
    };
    for (const item of items) {
      switch (item.kind) {
        case 'path': {
          const p = evalItemProp(item, 'path', propPath(groups, group, items, item, 'path'));
          if (p && p.contours && p.contours.length) currentPaths.push(p);
          break;
        }
        case 'trim': {
          const start = evalItemProp(item, 'start', propPath(groups, group, items, item, 'start')) ?? 0;
          const end = evalItemProp(item, 'end', propPath(groups, group, items, item, 'end')) ?? 100;
          const offset = evalItemProp(item, 'offset', propPath(groups, group, items, item, 'offset')) ?? 0;
          currentPaths = currentPaths.map(p => trimPath(p, start, end, offset));
          break;
        }
        case 'repeater': {
          const copies = Math.round(evalItemProp(item, 'copies', propPath(groups, group, items, item, 'copies')) ?? 1);
          const offset = evalItemProp(item, 'offset', propPath(groups, group, items, item, 'offset')) ?? [0, 0];
          const rotation = evalItemProp(item, 'rotation', propPath(groups, group, items, item, 'rotation')) ?? 0;
          const scale = evalItemProp(item, 'scale', propPath(groups, group, items, item, 'scale')) ?? [100, 100];
          const out = [];
          for (let i = 0; i < clamp(copies, 1, 200); i++) {
            let m = m2translate(offset[0] * i, offset[1] * i);
            m = m2mul(m, m2rotate(deg2rad(rotation * i)));
            const s = Math.pow(scale[0] / 100, i), s2 = Math.pow(scale[1] / 100, i);
            m = m2mul(m, m2scale(s, s2));
            for (const p of currentPaths) out.push(transformPath(p, m));
          }
          currentPaths = out;
          break;
        }
        case 'merge': {
          const op = evalItemProp(item, 'op', propPath(groups, group, items, item, 'op')) || 'union';
          if (currentPaths.length >= 2) {
            let result = currentPaths[0];
            const b = unionBounds(currentPaths);
            for (let i = 1; i < currentPaths.length; i++) {
              result = booleanPaths(result, currentPaths[i], op, b);
            }
            currentPaths = [result];
          }
          break;
        }
        case 'fill': {
          const color = evalItemProp(item, 'color', propPath(groups, group, items, item, 'color')) || [1, 1, 1, 1];
          const opacity = (evalItemProp(item, 'opacity', propPath(groups, group, items, item, 'opacity')) ?? 100) / 100;
          if (currentPaths.length) {
            fills.push({
              contours: currentPaths.flatMap(p => flattenPath(p).map(c => c.points)),
              color: [color[0], color[1], color[2], (color[3] ?? 1) * opacity],
            });
          }
          break;
        }
        case 'stroke': {
          const color = evalItemProp(item, 'color', propPath(groups, group, items, item, 'color')) || [1, 1, 1, 1];
          const width = evalItemProp(item, 'width', propPath(groups, group, items, item, 'width')) ?? 4;
          const opacity = (evalItemProp(item, 'opacity', propPath(groups, group, items, item, 'opacity')) ?? 100) / 100;
          if (currentPaths.length) {
            strokes.push({
              polylines: currentPaths.flatMap(p => flattenPath(p).map(c => ({ points: c.points, closed: c.closed }))),
              color: [color[0], color[1], color[2], (color[3] ?? 1) * opacity],
              width,
            });
          }
          break;
        }
      }
    }
    // 组变换
    const gt = group.transform;
    if (gt && (gt.position[0] || gt.position[1] || gt.rotation || gt.scale[0] !== 100 || gt.scale[1] !== 100)) {
      const m = m2compose(gt.anchor || [0, 0], gt.position, gt.scale, gt.rotation);
      for (const f of fills) f.contours = f.contours.map(c => c.map(p => applyM(m, p)));
      for (const s of strokes) s.polylines = s.polylines.map(pl => ({ points: pl.points.map(p => applyM(m, p)), closed: pl.closed }));
    }
  }
  return { fills, strokes };
}

function applyM(m, p) { return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }; }

function propPath(groups, group, items, item, prop) {
  return `content.groups.${groups.indexOf(group)}.items.${items.indexOf(item)}.${prop}`;
}

function unionBounds(paths) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of paths) {
    const b = pathBounds(p);
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  const pad = 50;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

// 填充几何：三角化
export function buildFillGeometry(fill) {
  const contours = fill.contours.filter(c => c.length >= 3).map(c => ({ points: c, closed: true }));
  if (!contours.length) return null;
  return triangulate(contours);
}

// 描边几何：线段四边形 + 圆角连接 + 圆头端点
export function buildStrokeGeometry(stroke, joinSegs = 6) {
  const w = Math.max(0.1, stroke.width);
  const hw = w / 2;
  const pos = [];
  const idx = [];
  const push = (x, y) => { pos.push(x, y); return pos.length / 2 - 1; };
  for (const pl of stroke.polylines) {
    const pts = pl.points;
    const n = pts.length;
    if (n < 2) continue;
    const segs = pl.closed ? n : n - 1;
    // 段四边形
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1e-9;
      const nx = -dy / l * hw, ny = dx / l * hw;
      const v0 = push(a.x + nx, a.y + ny);
      const v1 = push(b.x + nx, b.y + ny);
      const v2 = push(b.x - nx, b.y - ny);
      const v3 = push(a.x - nx, a.y - ny);
      idx.push(v0, v1, v2, v0, v2, v3);
    }
    // 连接处圆角
    const joints = pl.closed ? n : n - 2;
    for (let j = 0; j < joints; j++) {
      const i = pl.closed ? j : j + 1;
      const p = pts[i];
      const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
      const a1 = Math.atan2(p.y - prev.y, p.x - prev.x);
      const a2 = Math.atan2(next.y - p.y, next.x - p.x);
      let da = a2 - a1;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const center = push(p.x, p.y);
      const steps = Math.max(2, Math.ceil(Math.abs(da) / (Math.PI / joinSegs)));
      let prevV = null;
      for (let s = 0; s <= steps; s++) {
        const ang = a1 + Math.PI / 2 + da * (s / steps);
        const v = push(p.x + Math.cos(ang) * hw, p.y + Math.sin(ang) * hw);
        if (prevV != null) idx.push(center, prevV, v);
        prevV = v;
      }
    }
    // 开放端点圆头
    if (!pl.closed) {
      for (const [p, dir] of [[pts[0], -1], [pts[n - 1], 1]]) {
        const q = dir < 0 ? pts[1] : pts[n - 2];
        const ang = Math.atan2(p.y - q.y, p.x - q.x);
        const center = push(p.x, p.y);
        let prevV = null;
        for (let s = 0; s <= joinSegs; s++) {
          const a = ang - Math.PI / 2 + Math.PI * (s / joinSegs);
          const v = push(p.x + Math.cos(a) * hw, p.y + Math.sin(a) * hw);
          if (prevV != null) idx.push(center, prevV, v);
          prevV = v;
        }
      }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}
