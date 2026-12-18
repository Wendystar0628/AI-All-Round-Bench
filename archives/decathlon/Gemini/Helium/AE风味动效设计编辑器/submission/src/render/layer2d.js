// Offscreen Canvas2D rasterizer for Shape Layers, Text Layers (with per-char/word/line animators!),
// and animated/feathered Layer Masks — outputting crisp comp-space textures for the WebGL2 compositor!

import { clamp, lerp } from '../core/math.js';
import { evalProp, getLayerWorldMatrix } from '../anim/eval.js';
import { flattenContours, trimContours, repeatContours, morphContourSets } from '../geom/path2d.js';
import { booleanPolylines } from '../geom/boolean2d.js';
import { offsetRing } from '../geom/extrude.js';
import { layoutText, getLoadedFont, BUNDLED_FONTS, textToPolylines } from '../geom/font.js';
import { makeRectContour, makeEllipseContour, makePolygonContour } from '../model/defaults.js';

// Build evaluated polylines for a shape layer (respecting operator order: trim / repeater / boolean!)
export function evaluateShapePolylines(comp, layer, time, nodeGroups = null) {
  const sd = layer.shapeData;
  if (!sd) return [];
  // Optional dynamic glyph link (so swapping text in a node/text layer updates stroke-write animations automatically!)
  // Also resolves textSource nodes that have been encapsulated inside a node group!
  if (sd.linkTextNodeId && comp?.nodeGraph?.nodes) {
    const findTextNode = (nodes, targetId, depth = 0) => {
      if (!Array.isArray(nodes) || depth > 4) return null;
      const direct = nodes.find((n) => n.id === targetId);
      if (direct?.type === 'textSource') return direct;
      if (direct?.type === 'group' && Array.isArray(nodeGroups)) {
        const g = nodeGroups.find((x) => x.id === direct.params?.groupId);
        return g?.graph?.nodes?.find((n) => n.type === 'textSource') || null;
      }
      return null;
    };
    const tNode = findTextNode(comp.nodeGraph.nodes, sd.linkTextNodeId);
    if (tNode) {
      const p = tNode.params || {};
      let working = textToPolylines(p.text || '鼎', p.fontId || 'noto-serif-sc-black', p.fontSize || 540, {
        lineHeight: p.lineHeight ?? 1.2,
        tracking: p.tracking ?? 4,
        align: p.align || 'center',
        centerBounds: true,
        clean: false, // keep individual strokes for authentic stroke-by-stroke writing!
        curveSegments: 5,
      });
      const ops = sd.operators || [];
      for (let oi = 0; oi < ops.length; oi++) {
        const op = ops[oi];
        if (op.enabled === false) continue;
        if (op.type === 'trim') {
          const s = evalProp(comp, layer, `shapeData.operators.${oi}.start`, op.start, time);
          const e = evalProp(comp, layer, `shapeData.operators.${oi}.end`, op.end, time);
          const off = evalProp(comp, layer, `shapeData.operators.${oi}.offset`, op.offset, time);
          working = trimContours(working, s, e, off, op.mode || 'sequential');
        } else if (op.type === 'repeater') {
          const copies = evalProp(comp, layer, `shapeData.operators.${oi}.copies`, op.copies, time);
          const ox = evalProp(comp, layer, `shapeData.operators.${oi}.offsetX`, op.offsetX, time);
          const oy = evalProp(comp, layer, `shapeData.operators.${oi}.offsetY`, op.offsetY, time);
          const rot = evalProp(comp, layer, `shapeData.operators.${oi}.rotation`, op.rotation, time);
          const sc = evalProp(comp, layer, `shapeData.operators.${oi}.scale`, op.scale, time);
          working = repeatContours(working, copies, ox, oy, rot, sc);
        }
      }
      return working;
    }
  }
  const items = sd.items || [];
  // Build each item's contour list
  const itemPolys = items.map((item, idx) => {
    if (item.enabled === false) return [];
    let contours = [];
    if (item.kind === 'rect') {
      const w = evalProp(comp, layer, `shapeData.items.${idx}.width`, item.width, time);
      const h = evalProp(comp, layer, `shapeData.items.${idx}.height`, item.height, time);
      const r = evalProp(comp, layer, `shapeData.items.${idx}.cornerRadius`, item.cornerRadius, time);
      const pos = evalProp(comp, layer, `shapeData.items.${idx}.pos`, item.pos, time);
      contours = [makeRectContour(w, h, pos[0] || 0, pos[1] || 0, r)];
    } else if (item.kind === 'ellipse') {
      const w = evalProp(comp, layer, `shapeData.items.${idx}.width`, item.width, time);
      const h = evalProp(comp, layer, `shapeData.items.${idx}.height`, item.height, time);
      const pos = evalProp(comp, layer, `shapeData.items.${idx}.pos`, item.pos, time);
      contours = [makeEllipseContour((w || 200) * 0.5, (h || 200) * 0.5, pos[0] || 0, pos[1] || 0)];
    } else if (item.kind === 'polygon') {
      const rad = evalProp(comp, layer, `shapeData.items.${idx}.width`, item.width, time) * 0.5;
      const sides = Math.max(3, Math.round(item.sides || 6));
      const pos = evalProp(comp, layer, `shapeData.items.${idx}.pos`, item.pos, time);
      contours = [makePolygonContour(sides, rad || 120, pos[0] || 0, pos[1] || 0)];
    } else {
      // Custom Bezier path (supports path morphing via animated contours prop!)
      contours = evalProp(comp, layer, `shapeData.items.${idx}.contours`, item.contours, time) || [];
    }
    return flattenContours(contours, 10);
  });

  // Start with combined item polylines OR process boolean ops in exact order!
  const ops = sd.operators || [];
  let hasBoolean = ops.some((o) => o.enabled !== false && o.type === 'boolean');
  let working = [];
  if (hasBoolean && itemPolys.length >= 2) {
    working = itemPolys[0].slice();
    // Track which item indices have been consumed by boolean ops
    const consumed = new Set([0]);
    for (let oi = 0; oi < ops.length; oi++) {
      const op = ops[oi];
      if (op.enabled === false) continue;
      if (op.type === 'boolean') {
        const tIdx = clamp(op.targetIndex ?? 1, 0, itemPolys.length - 1);
        const b = itemPolys[tIdx] || [];
        consumed.add(tIdx);
        working = booleanPolylines(working, b, op.mode || 'union');
      } else if (op.type === 'trim') {
        const s = evalProp(comp, layer, `shapeData.operators.${oi}.start`, op.start, time);
        const e = evalProp(comp, layer, `shapeData.operators.${oi}.end`, op.end, time);
        const off = evalProp(comp, layer, `shapeData.operators.${oi}.offset`, op.offset, time);
        working = trimContours(working, s, e, off, op.mode || 'sequential');
      } else if (op.type === 'repeater') {
        const copies = evalProp(comp, layer, `shapeData.operators.${oi}.copies`, op.copies, time);
        const ox = evalProp(comp, layer, `shapeData.operators.${oi}.offsetX`, op.offsetX, time);
        const oy = evalProp(comp, layer, `shapeData.operators.${oi}.offsetY`, op.offsetY, time);
        const rot = evalProp(comp, layer, `shapeData.operators.${oi}.rotation`, op.rotation, time);
        const sc = evalProp(comp, layer, `shapeData.operators.${oi}.scale`, op.scale, time);
        working = repeatContours(working, copies, ox, oy, rot, sc);
      }
    }
    // Append any remaining non-consumed items
    itemPolys.forEach((ip, idx) => {
      if (!consumed.has(idx)) working.push(...ip);
    });
  } else {
    for (const ip of itemPolys) working.push(...ip);
    for (let oi = 0; oi < ops.length; oi++) {
      const op = ops[oi];
      if (op.enabled === false) continue;
      if (op.type === 'trim') {
        const s = evalProp(comp, layer, `shapeData.operators.${oi}.start`, op.start, time);
        const e = evalProp(comp, layer, `shapeData.operators.${oi}.end`, op.end, time);
        const off = evalProp(comp, layer, `shapeData.operators.${oi}.offset`, op.offset, time);
        working = trimContours(working, s, e, off, op.mode || 'sequential');
      } else if (op.type === 'repeater') {
        const copies = evalProp(comp, layer, `shapeData.operators.${oi}.copies`, op.copies, time);
        const ox = evalProp(comp, layer, `shapeData.operators.${oi}.offsetX`, op.offsetX, time);
        const oy = evalProp(comp, layer, `shapeData.operators.${oi}.offsetY`, op.offsetY, time);
        const rot = evalProp(comp, layer, `shapeData.operators.${oi}.rotation`, op.rotation, time);
        const sc = evalProp(comp, layer, `shapeData.operators.${oi}.scale`, op.scale, time);
        working = repeatContours(working, copies, ox, oy, rot, sc);
      }
    }
  }

  // Optional shape path morphing (preserving holes!)
  if (sd.morph?.enabled && Array.isArray(sd.morph.targetContours) && sd.morph.targetContours.length > 0) {
    const prog = evalProp(comp, layer, 'shapeData.morph.progress', sd.morph.progress, time) / 100;
    const targetPolys = flattenContours(sd.morph.targetContours, 10);
    working = morphContourSets(working, targetPolys, prog);
  }

  return working;
}

// Compute range selector weight [0..1] with softness for a text unit index
function computeAnimatorWeight(idx, total, startPct, endPct, offsetPct, softnessPct) {
  if (total <= 0) return 0;
  const pos = (idx + 0.5) / total * 100;
  const s = startPct + offsetPct;
  const e = endPct + offsetPct;
  const lo = Math.min(s, e);
  const hi = Math.max(s, e);
  const soft = Math.max(0.01, softnessPct);
  if (pos >= lo + soft * 0.5 && pos <= hi - soft * 0.5) return 1;
  if (pos < lo - soft * 0.5 || pos > hi + soft * 0.5) return 0;
  if (pos < lo + soft * 0.5) return clamp((pos - (lo - soft * 0.5)) / soft, 0, 1);
  return clamp(((hi + soft * 0.5) - pos) / soft, 0, 1);
}

// Apply 4x4 comp-space transform onto Canvas2D context (mapping Y-up world [-W/2..W/2, -H/2..H/2] -> Canvas [0..W, 0..H]!)
function applyWorldMatToCanvas(ctx, wm, compW, compH) {
  // World (x, y) -> Screen (sx, sy) = (x + W/2, H/2 - y)
  // For local 2D point (lx, ly) (in Y-up):
  //   wx = m0*lx + m4*ly + m12
  //   wy = m1*lx + m5*ly + m13
  //   sx = wx + W/2
  //   sy = H/2 - wy
  // If we draw shapes in Y-up inside local coords by multiplying Y by -1 after transform:
  ctx.setTransform(
    wm[0], -wm[1],
    wm[4], -wm[5],
    wm[12] + compW * 0.5,
    compH * 0.5 - wm[13]
  );
}

function createScratchCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const _layerCanvases = new Map();

export function getLayerCanvas(key, w, h) {
  let c = _layerCanvases.get(key);
  if (!c) {
    c = createScratchCanvas(w, h);
    _layerCanvases.set(key, c);
  } else if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

export function peekLayerCanvas(key) {
  return _layerCanvases.get(key) || null;
}

export function drawShapePolylinesOnCtx(ctx, polylines, fill, stroke, hasTransformFlip = true) {
  if (!polylines || polylines.length === 0) return;
  const drawPaths = () => {
    ctx.beginPath();
    for (const poly of polylines) {
      const pts = poly.pts;
      if (!pts || pts.length < 2) continue;
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      if (poly.closed !== false) ctx.closePath();
    }
  };
  if (fill?.enabled) {
    ctx.save();
    ctx.globalAlpha *= clamp((fill.opacity ?? 100) / 100, 0, 1);
    ctx.fillStyle = fill.color || '#ffffff';
    drawPaths();
    ctx.fill('evenodd');
    ctx.restore();
  }
  if (stroke?.enabled && (stroke.width ?? 0) > 0.05) {
    ctx.save();
    ctx.globalAlpha *= clamp((stroke.opacity ?? 100) / 100, 0, 1);
    ctx.strokeStyle = stroke.color || '#ffffff';
    ctx.lineWidth = stroke.width;
    ctx.lineCap = stroke.lineCap || 'round';
    ctx.lineJoin = stroke.lineJoin || 'round';
    drawPaths();
    ctx.stroke();
    ctx.restore();
  }
}

// Rasterize a Shape or Text layer into its full-comp-space Canvas (when 2D) OR centered local Canvas (when 3D plane!)
export function rasterizeLayer2D(comp, layer, time, opts = {}) {
  const isLocalPlane = !!opts.localPlane;
  const w = isLocalPlane ? (opts.planeW || 1024) : comp.width;
  const h = isLocalPlane ? (opts.planeH || 1024) : comp.height;
  const scale = opts.renderScale || 1;
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = getLayerCanvas(`${layer.id}:${isLocalPlane ? '3d' : '2d'}`, cw, ch);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  if (isLocalPlane) {
    // Match Y-up world coordinate convention used by applyWorldMatToCanvas
    ctx.setTransform(scale, 0, 0, -scale, cw * 0.5, ch * 0.5);
  } else {
    const wm = getLayerWorldMatrix(comp, layer, time);
    applyWorldMatToCanvas(ctx, wm, comp.width, comp.height);
    if (scale !== 1) {
      const m = ctx.getTransform();
      ctx.setTransform(m.a * scale, m.b * scale, m.c * scale, m.d * scale, m.e * scale, m.f * scale);
    }
  }

  if (layer.type === 'shape') {
    const sd = layer.shapeData;
    const polylines = evaluateShapePolylines(comp, layer, time, opts.nodeGroups || null);
    const fill = {
      enabled: !!sd.fill?.enabled,
      color: evalProp(comp, layer, 'shapeData.fill.color', sd.fill.color, time),
      opacity: evalProp(comp, layer, 'shapeData.fill.opacity', sd.fill.opacity, time),
    };
    const stroke = {
      enabled: !!sd.stroke?.enabled,
      color: evalProp(comp, layer, 'shapeData.stroke.color', sd.stroke.color, time),
      width: evalProp(comp, layer, 'shapeData.stroke.width', sd.stroke.width, time),
      opacity: evalProp(comp, layer, 'shapeData.stroke.opacity', sd.stroke.opacity, time),
      lineCap: sd.stroke?.lineCap || 'round',
      lineJoin: sd.stroke?.lineJoin || 'round',
    };
    // Note: in local Y-up coordinates, multiply Y by -1? In Canvas2D after applyWorldMatToCanvas,
    // positive Y already points UP in world space (because matrix b=-m1, d=-m5)!
    drawShapePolylinesOnCtx(ctx, polylines, fill, stroke);
  } else if (layer.type === 'text') {
    const td = layer.textData;
    const fontSize = evalProp(comp, layer, 'textData.fontSize', td.fontSize, time);
    const lineHeight = evalProp(comp, layer, 'textData.lineHeight', td.lineHeight, time);
    const tracking = evalProp(comp, layer, 'textData.tracking', td.tracking, time);
    const fillColor = evalProp(comp, layer, 'textData.fillColor', td.fillColor, time);
    const strokeColor = evalProp(comp, layer, 'textData.strokeColor', td.strokeColor, time);
    const strokeWidth = evalProp(comp, layer, 'textData.strokeWidth', td.strokeWidth, time);

    const layout = layoutText(td.text, td.fontId, fontSize, lineHeight, tracking, td.align || 'center');
    const font = getLoadedFont(td.fontId);
    const fontMeta = BUNDLED_FONTS.find((f) => f.id === td.fontId) || BUNDLED_FONTS[0];
    const animators = td.animators || [];

    // Precompute totals for char / word / line selectors
    const totalChars = Math.max(1, layout.glyphs.length);
    const totalWords = Math.max(1, Math.max(0, ...layout.glyphs.map((g) => g.wordIdx)) + 1);
    const totalLines = Math.max(1, layout.lines.length);

    // Draw each glyph around its own optical center!
    for (const g of layout.glyphs) {
      if (g.isSpace) continue;
      let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1, alpha = 1;

      for (let ai = 0; ai < animators.length; ai++) {
        const an = animators[ai];
        if (an.enabled === false) continue;
        const idx = an.basedOn === 'line' ? g.lineIdx : an.basedOn === 'word' ? g.wordIdx : g.charIdx;
        const tot = an.basedOn === 'line' ? totalLines : an.basedOn === 'word' ? totalWords : totalChars;
        const st = evalProp(comp, layer, `textData.animators.${ai}.start`, an.start, time);
        const en = evalProp(comp, layer, `textData.animators.${ai}.end`, an.end, time);
        const off = evalProp(comp, layer, `textData.animators.${ai}.offset`, an.offset, time);
        const soft = evalProp(comp, layer, `textData.animators.${ai}.softness`, an.softness, time);
        const wFactor = computeAnimatorWeight(idx, tot, st, en, off, soft);
        if (wFactor <= 1e-4) continue;
        const posOff = evalProp(comp, layer, `textData.animators.${ai}.position`, an.position, time);
        const scOff = evalProp(comp, layer, `textData.animators.${ai}.scale`, an.scale, time);
        const rotOff = evalProp(comp, layer, `textData.animators.${ai}.rotation`, an.rotation, time);
        const opOff = evalProp(comp, layer, `textData.animators.${ai}.opacity`, an.opacity, time);
        dx += (posOff[0] ?? 0) * wFactor;
        dy += (posOff[1] ?? 0) * wFactor;
        rot += (rotOff ?? 0) * wFactor;
        sx *= lerp(1, (scOff[0] ?? 100) / 100, wFactor);
        sy *= lerp(1, (scOff[1] ?? 100) / 100, wFactor);
        alpha *= lerp(1, clamp((opOff ?? 100) / 100, 0, 1), wFactor);
      }
      if (alpha <= 0.002) continue;

      ctx.save();
      ctx.globalAlpha *= alpha;
      // Rotate/scale strictly around glyph's own center (centerX, centerY) in Y-up!
      ctx.translate(g.centerX + dx, g.centerY + dy);
      if (Math.abs(rot) > 1e-3) ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(sx, -sy); // Flip Y back upright for glyph drawing!

      const localBaseX = g.baselineX - g.centerX;
      const localBaseY = g.centerY - g.baselineY; // inverted Y
      if (font) {
        const gPath = font.getPath(g.ch, localBaseX, localBaseY, fontSize);
        ctx.beginPath();
        for (const cmd of gPath.commands) {
          if (cmd.type === 'M') ctx.moveTo(cmd.x, cmd.y);
          else if (cmd.type === 'L') ctx.lineTo(cmd.x, cmd.y);
          else if (cmd.type === 'Q') ctx.quadraticCurveTo(cmd.x1, cmd.y1, cmd.x, cmd.y);
          else if (cmd.type === 'C') ctx.bezierCurveTo(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y);
          else if (cmd.type === 'Z') ctx.closePath();
        }
        ctx.fillStyle = fillColor || '#ffffff';
        ctx.fill();
        if (td.strokeEnabled && strokeWidth > 0.1) {
          ctx.strokeStyle = strokeColor || '#f59e0b';
          ctx.lineWidth = strokeWidth;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
      } else {
        ctx.font = `${fontMeta.weight} ${fontSize}px sans-serif`;
        ctx.fillStyle = fillColor || '#ffffff';
        ctx.fillText(g.ch, localBaseX, localBaseY);
      }
      ctx.restore();
    }
  }

  return canvas;
}

// Rasterize all enabled masks on a layer into a comp-space alpha mask canvas (supporting invert, feather, expansion, path animation!)
export function rasterizeLayerMasks(comp, layer, time, scale = 1) {
  const masks = layer.masks || [];
  if (!masks.some((m) => m.enabled !== false)) return null;

  const cw = Math.max(1, Math.round(comp.width * scale));
  const ch = Math.max(1, Math.round(comp.height * scale));
  const canvas = getLayerCanvas(`mask:${layer.id}`, cw, ch);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const wm = getLayerWorldMatrix(comp, layer, time);

  // Start opaque white if first mask is inverted (additive/subtractive AE feel), otherwise combine additively
  let started = false;
  for (let i = 0; i < masks.length; i++) {
    const m = masks[i];
    if (m.enabled === false) continue;
    const feather = Math.max(0, evalProp(comp, layer, `masks.${i}.feather`, m.feather, time));
    const opacity = clamp(evalProp(comp, layer, `masks.${i}.opacity`, m.opacity, time) / 100, 0, 1);
    const expansion = m.expansion ? evalProp(comp, layer, `masks.${i}.expansion`, m.expansion, time) : 0;
    const contours = evalProp(comp, layer, `masks.${i}.path`, m.path, time) || [];
    const polys = flattenContours(contours, 10).map((poly) =>
      poly.closed !== false && Math.abs(expansion) > 0.25
        ? { closed: true, pts: offsetRing(poly.pts, expansion) }
        : poly
    );

    const temp = getLayerCanvas(`masktmp:${layer.id}`, cw, ch);
    const tctx = temp.getContext('2d');
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, cw, ch);
    if (feather > 0.3) tctx.filter = `blur(${(feather * scale * 0.55).toFixed(1)}px)`;
    else tctx.filter = 'none';

    applyWorldMatToCanvas(tctx, wm, comp.width, comp.height);
    if (scale !== 1) {
      const mat = tctx.getTransform();
      tctx.setTransform(mat.a * scale, mat.b * scale, mat.c * scale, mat.d * scale, mat.e * scale, mat.f * scale);
    }

    tctx.fillStyle = '#ffffff';
    tctx.beginPath();
    for (const poly of polys) {
      if (!poly.pts || poly.pts.length < 3) continue;
      tctx.moveTo(poly.pts[0][0], poly.pts[0][1]);
      for (let k = 1; k < poly.pts.length; k++) tctx.lineTo(poly.pts[k][0], poly.pts[k][1]);
      tctx.closePath();
    }
    tctx.fill('evenodd');
    tctx.filter = 'none';

    if (m.inverted) {
      const invC = getLayerCanvas(`maskinv:${layer.id}`, cw, ch);
      const ictx = invC.getContext('2d');
      ictx.setTransform(1, 0, 0, 1, 0, 0);
      ictx.clearRect(0, 0, cw, ch);
      ictx.fillStyle = '#ffffff';
      ictx.fillRect(0, 0, cw, ch);
      ictx.globalCompositeOperation = 'destination-out';
      ictx.drawImage(temp, 0, 0);
      ictx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.globalCompositeOperation = started ? 'destination-in' : 'source-over';
      ctx.drawImage(invC, 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.globalCompositeOperation = started ? 'lighter' : 'source-over';
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    }
    started = true;
  }

  return canvas;
}
