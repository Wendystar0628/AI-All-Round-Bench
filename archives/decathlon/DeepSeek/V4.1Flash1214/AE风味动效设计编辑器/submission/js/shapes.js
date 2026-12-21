// 2D 形状求值：基础形状、节点路径、修剪、重复器、布尔与路径形变
import {
  roundedRectLoop, ellipseLoop, starLoop, trimPolyline, booleanLoops, morphLoops,
} from './geometry.js';
import { evaluateProp, worldMatrix2D, findLayer } from './anim.js';
import { m2Mul, m2Invert, m2Point, deg2rad, clamp } from './math.js';

function isP(v) { return !!(v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && Array.isArray(v.keys)); }
function ev(v, time, ctx, owner) {
  if (isP(v)) return evaluateProp(v, time, ctx, owner);
  return v;
}
function cubicPoint(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

export function pathToLoop(path) {
  const raw = path?.points || [];
  if (raw.length < 2) return [];
  const pts = raw.map((p) => {
    if (Array.isArray(p)) return { x: p[0], y: p[1], in: [0, 0], out: [0, 0] };
    return { x: p.x, y: p.y, in: p.in || [0, 0], out: p.out || [0, 0] };
  });
  const closed = path?.closed !== false;
  const out = [];
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const hasCurve = (a.out && (Math.abs(a.out[0]) + Math.abs(a.out[1]) > 1e-6)) || (b.in && (Math.abs(b.in[0]) + Math.abs(b.in[1]) > 1e-6));
    if (!hasCurve) {
      out.push([a.x, a.y]);
    } else {
      const p0 = [a.x, a.y], p1 = [a.x + (a.out?.[0] || 0), a.y + (a.out?.[1] || 0)];
      const p2 = [b.x + (b.in?.[0] || 0), b.y + (b.in?.[1] || 0)], p3 = [b.x, b.y];
      for (let k = 0; k < 12; k++) out.push(cubicPoint(p0, p1, p2, p3, k / 12));
    }
  }
  if (!closed) out.push([pts[n - 1].x, pts[n - 1].y]);
  return out;
}

function translateLoops(loops, dx, dy) {
  if (!dx && !dy) return loops;
  return loops.map((lp) => (lp.pts || lp).map(([x, y]) => [x + dx, y + dy]));
}

export function evalShapeGeometry(layer, comp, time, ctx, stack = null) {
  const shape = layer.shape || {};
  const owner = { layer, comp };
  const offset = shape.offset || [0, 0];
  let loops = [];
  let closed = true;
  if (shape.kind === 'ellipse') {
    loops = [ellipseLoop((shape.width || 100) / 2, (shape.height || 100) / 2, offset[0], offset[1], 64)];
  } else if (shape.kind === 'star') {
    loops = [starLoop((shape.width || 100) / 2, ((shape.height || 100) / 2) * 0.45, shape.points || 5, offset[0], offset[1])];
  } else if (shape.kind === 'path') {
    loops = [pathToLoop(shape.path).map(([x, y]) => [x + offset[0], y + offset[1]])];
    closed = shape.path?.closed !== false;
  } else {
    loops = [roundedRectLoop(shape.width || 100, shape.height || 100, shape.radius || 0, 0, 0, 6).map(([x, y]) => [x + offset[0], y + offset[1]])];
  }
  let trimmed = false;
  const ops = shape.ops || [];
  const useStack = stack || (ctx._shapeStack || (ctx._shapeStack = new Set()));
  if (useStack.has(layer.id)) return { loops, closed, trimmed };
  useStack.add(layer.id);
  try {
    for (const op of ops) {
      if (!op || op.enabled === false) continue;
      if (op.type === 'trim') {
        const start = clamp(Number(ev(op.start, time, ctx, owner)) / 100, 0, 1) || 0;
        const end = clamp(Number(ev(op.end, time, ctx, owner)) / 100, 0, 1);
        const off = Number(ev(op.offset, time, ctx, owner)) / 100 || 0;
        const len = end - start;
        const out = [];
        if (len > 1e-5) {
          for (const lp of loops) {
            const pts = lp.pts || lp;
            if (len >= 0.999) { out.push(pts.map((p) => p.slice())); continue; }
            const s0 = ((start + off) % 1 + 1) % 1;
            if (s0 + len <= 1 + 1e-9) {
              const tr = trimPolyline(pts, s0, Math.min(1, s0 + len), true);
              if (tr.length >= 2) out.push(tr);
            } else {
              const tr1 = trimPolyline(pts, s0, 1, true);
              const tr2 = trimPolyline(pts, 0, s0 + len - 1, true);
              if (tr1.length >= 2) out.push(tr1);
              if (tr2.length >= 2) out.push(tr2);
            }
          }
        }
        loops = out;
        closed = false;
        trimmed = len < 0.999;
      } else if (op.type === 'repeater') {
        const copies = Math.round(clamp(Number(ev(op.copies, time, ctx, owner)) || 1, 1, 96));
        const ox = Number(ev(op.offsetX, time, ctx, owner)) || 0;
        const oy = Number(ev(op.offsetY, time, ctx, owner)) || 0;
        const rot = Number(ev(op.rotation, time, ctx, owner)) || 0;
        const sc = clamp((Number(ev(op.scale, time, ctx, owner)) ?? 100) / 100, 0.05, 4);
        const out = [];
        for (let i = 0; i < copies; i++) {
          const ang = deg2rad(rot * i);
          const c = Math.cos(ang), s = Math.sin(ang);
          const k = Math.pow(sc, i);
          for (const lp of loops) {
            const pts = lp.pts || lp;
            out.push(pts.map(([x, y]) => [ox * i + k * (x * c - y * s), oy * i + k * (x * s + y * c)]));
          }
        }
        loops = out;
      } else if (op.type === 'boolean') {
        if (!op.layerId || op.layerId === layer.id) continue;
        const other = findLayer(comp, op.layerId);
        if (!other || other.type !== 'shape' || other.id === layer.id) continue;
        const otherGeom = evalShapeGeometry(other, comp, time, ctx, useStack);
        const W = worldMatrix2D(layer, time, ctx), Wo = worldMatrix2D(other, time, ctx);
        const M = m2Mul(m2Invert(W), Wo);
        const otherLoops = otherGeom.loops.map((lp) => (lp.pts || lp).map((p) => m2Point(M, p)));
        loops = booleanLoops(loops, otherLoops, op.mode || 'union', 140);
        closed = true;
        trimmed = false;
      } else if (op.type === 'morph') {
        if (!op.layerId || op.layerId === layer.id) continue;
        const other = findLayer(comp, op.layerId);
        if (!other || other.type !== 'shape' || other.id === layer.id) continue;
        const otherGeom = evalShapeGeometry(other, comp, time, ctx, useStack);
        const W = worldMatrix2D(layer, time, ctx), Wo = worldMatrix2D(other, time, ctx);
        const M = m2Mul(m2Invert(W), Wo);
        const otherLoops = otherGeom.loops.map((lp) => (lp.pts || lp).map((p) => m2Point(M, p)));
        const t = clamp(Number(ev(op.t, time, ctx, owner)) ?? 0.5, 0, 1);
        loops = morphLoops(loops, otherLoops, t, 72);
        closed = true;
        trimmed = false;
      }
    }
  } finally {
    useStack.delete(layer.id);
  }
  return { loops, closed, trimmed };
}
