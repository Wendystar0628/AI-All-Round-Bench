// raster2d.js — rasterize shape / text layers to a 2D canvas (uploaded as texture by the GL compositor)
import { evalProp, makeCtx } from './eval.js';
import { flattenPath, strokePolyline, subPolyline, polyLength, rasterBoolean, triangulate, morphContours, pathFromPoints } from './geom2d.js';
import { layoutText, glyphPaths, allChars } from './glyphs.js';
import { clamp, lerp } from './util.js';

export function propVal(ctx, p, t) { return evalProp(ctx, p, t); }
const rgba = (c) => Array.isArray(c) ? `rgba(${c[0] * 255 | 0},${c[1] * 255 | 0},${c[2] * 255 | 0},${c[3] ?? 1})` : c;

// ---------- shape content ----------
// content.items: array (render order bottom->top) of:
//  {type:'group', items, transform:{position,scale,rotation,opacity}}
//  {type:'path', shape: propPath, name}
//  {type:'fill', color, opacity, rule}
//  {type:'stroke', color, width, opacity}
//  {type:'trim', start,end,offset (props, %), mode:'simultaneous'}
//  {type:'repeater', copies, position:[dx,dy], scale:[sx,sy], rotation, opacityStart, opacityEnd}
//  {type:'merge', mode:'union'|'subtract'|'intersect'|'exclude'}
//  {type:'morph', to: propPath, amount prop}
export function rasterShapeLayer(g, layer, comp, project, t, pad = 0) {
  const ctx = makeCtx(project, comp, layer, t);
  const bounds = shapeContentBounds(ctx, layer.content.items, t);
  const P = 24 + pad;
  const w = Math.max(2, Math.ceil(bounds.w + P * 2)), h = Math.max(2, Math.ceil(bounds.h + P * 2));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.translate(P - bounds.x, P - bounds.y);
  drawItems(c, ctx, layer.content.items, t, { x: 0, y: 0 });
  return { canvas: cv, offset: [bounds.x - P, bounds.y - P], ctx };
}
function shapeContentBounds(ctx, items, t) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const walk = (items) => {
    for (const it of items) {
      if (it.type === 'group') walk(it.items);
      else if (it.type === 'path') {
        const p = propVal(ctx, it.shape, t);
        if (p && p.pts) for (const v of p.pts) { x0 = Math.min(x0, v.p[0]); y0 = Math.min(y0, v.p[1]); x1 = Math.max(x1, v.p[0]); y1 = Math.max(y1, v.p[1]); }
      }
    }
  };
  walk(items);
  if (x0 > x1) { x0 = y0 = 0; x1 = y1 = 100; }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function drawItems(c, ctx, items, t, off) {
  let pending = []; // paths waiting for a paint op
  let trim = null, repeater = null;
  const flushPaint = (paint) => {
    if (!pending.length) return;
    let geoms = pending;
    if (repeater) {
      const copies = Math.max(1, Math.round(propVal(ctx, repeater.copies, t)));
      const pos = repeater.position ? propVal(ctx, repeater.position, t) : [0, 0];
      const scl = repeater.scale ? propVal(ctx, repeater.scale, t) : [100, 100];
      const rot = repeater.rotation ? propVal(ctx, repeater.rotation, t) : 0;
      const o0 = repeater.opacityStart ? propVal(ctx, repeater.opacityStart, t) : 100;
      const o1 = repeater.opacityEnd ? propVal(ctx, repeater.opacityEnd, t) : o0;
      const out = [];
      for (let i = 0; i < copies; i++) {
        const u = copies > 1 ? i / (copies - 1) : 0;
        const g = { paths: geoms, dx: pos[0] * i, dy: pos[1] * i, s: [scl[0] / 100, scl[1] / 100], rot: rot * i, op: lerp(o0, o1, u) / 100 };
        out.push(g);
      }
      paintRepeated(c, ctx, out, paint, trim, t);
    } else {
      paintSimple(c, ctx, geoms, paint, trim, t, { dx: 0, dy: 0, s: [1, 1], rot: 0, op: 1 });
    }
    pending = [];
  };
  for (const it of items) {
    switch (it.type) {
      case 'group': {
        const tr = it.transform || {};
        const pos = tr.position ? propVal(ctx, tr.position, t) : [0, 0];
        const scl = tr.scale ? propVal(ctx, tr.scale, t) : [100, 100];
        const rot = tr.rotation ? propVal(ctx, tr.rotation, t) : 0;
        const op = tr.opacity ? propVal(ctx, tr.opacity, t) / 100 : 1;
        c.save();
        c.translate(pos[0], pos[1]); c.rotate((rot || 0) * Math.PI / 180); c.scale(scl[0] / 100, scl[1] / 100);
        c.globalAlpha *= op;
        drawItems(c, ctx, it.items, t, off);
        c.restore();
        break;
      }
      case 'path': pending.push(propVal(ctx, it.shape, t)); break;
      case 'morph': {
        // morph pending paths toward target by amount
        const to = propVal(ctx, it.to, t), amt = propVal(ctx, it.amount, t) / 100;
        pending = pending.map(p => {
          if (!p || !to) return p;
          const a = flattenPath(p, 10), b = flattenPath(to, 10);
          const m = morphContours([a], [b], amt);
          return pathFromPoints(m[0], p.closed);
        });
        break;
      }
      case 'merge': {
        if (pending.length >= 2) {
          const mode = it.mode || 'union';
          const flat = pending.map(p => flattenPath(p, 8));
          const all = flat.flat();
          let xs = all.map(p => p[0]), ys = all.map(p => p[1]);
          const bbox = { x0: Math.min(...xs) - 4, y0: Math.min(...ys) - 4, x1: Math.max(...xs) + 4, y1: Math.max(...ys) + 4 };
          const res = rasterBoolean(flat.slice(0, 1), flat.slice(1), mode === 'union' ? 'union' : mode === 'subtract' ? 'subtract' : mode === 'intersect' ? 'intersect' : 'exclude', bbox, 160);
          pending = res.map(c => pathFromPoints(c, true));
        }
        break;
      }
      case 'trim': trim = it; break;
      case 'repeater': repeater = it; break;
      case 'fill': flushPaint({ kind: 'fill', color: propVal(ctx, it.color, t), opacity: propVal(ctx, it.opacity, t) / 100, rule: it.rule || 'nonzero' }); break;
      case 'stroke': flushPaint({ kind: 'stroke', color: propVal(ctx, it.color, t), width: propVal(ctx, it.width, t), opacity: propVal(ctx, it.opacity, t) / 100 }); break;
    }
  }
  if (pending.length) flushPaint({ kind: 'fill', color: [0, 0, 0, 1], opacity: 1, rule: 'nonzero' });
}
function paintSimple(c, ctx, paths, paint, trim, t, xf) {
  c.save();
  c.translate(xf.dx, xf.dy); c.rotate(xf.rot * Math.PI / 180); c.scale(xf.s[0], xf.s[1]);
  c.globalAlpha *= xf.op;
  for (const p of paths) {
    if (!p || !p.pts || !p.pts.length) continue;
    let polys = [flattenPath(p, 10)];
    if (trim) {
      const s = propVal(ctx, trim.start, t) / 100, e = propVal(ctx, trim.end, t) / 100, o = (propVal(ctx, trim.offset, t) || 0) / 100;
      const a = ((s + o) % 1 + 1) % 1, b = ((e + o) % 1 + 1) % 1;
      polys = [];
      for (const pl of [flattenPath(p, 24)]) {
        const L = polyLength(p.closed ? pl.concat([pl[0]]) : pl);
        const P = p.closed ? pl.concat([pl[0]]) : pl;
        const s0 = a * L, s1 = b * L;
        if (s1 >= s0) polys.push(subPolyline(P, s0, s1, false));
        else { polys.push(subPolyline(P, s0, L, false)); polys.push(subPolyline(P, 0, s1, false)); }
      }
    }
    for (const pl of polys) {
      if (pl.length < 2) continue;
      if (paint.kind === 'fill') {
        c.beginPath();
        c.moveTo(pl[0][0], pl[0][1]);
        for (let i = 1; i < pl.length; i++) c.lineTo(pl[i][0], pl[i][1]);
        if (p.closed) c.closePath();
        c.fillStyle = rgba(paint.color);
        c.globalAlpha *= paint.opacity;
        c.fill(paint.rule === 'evenodd' ? 'evenodd' : 'nonzero');
        c.globalAlpha /= paint.opacity;
      } else {
        const outline = strokePolyline(pl, paint.width, p.closed);
        if (outline.length < 3) continue;
        c.beginPath();
        c.moveTo(outline[0][0], outline[0][1]);
        for (let i = 1; i < outline.length; i++) c.lineTo(outline[i][0], outline[i][1]);
        c.closePath();
        c.fillStyle = rgba(paint.color);
        c.globalAlpha *= paint.opacity;
        c.fill();
        c.globalAlpha /= paint.opacity;
      }
    }
  }
  c.restore();
}
function paintRepeated(c, ctx, geoms, paint, trim, t) {
  for (const g of geoms) paintSimple(c, ctx, g.paths, paint, trim, t, g);
}

// ---------- text ----------
export function rasterTextLayer(g, layer, comp, project, t, pad = 0) {
  const ctx = makeCtx(project, comp, layer, t);
  const ct = layer.content;
  const fontSize = propVal(ctx, ct.fontSize, t);
  const leading = propVal(ctx, ct.leading, t);
  const tracking = propVal(ctx, ct.tracking, t);
  const align = ct.align;
  const color = propVal(ctx, ct.color || { v: [1, 1, 1, 1] }, t);
  const lay = layoutText(ct.text, { fontSize, leading, tracking, align });
  const P = 30 + pad + fontSize * 0.3;
  const w = Math.max(2, Math.ceil(lay.width + P * 2)), h = Math.max(2, Math.ceil(lay.height + P * 2));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.font = `${fontSize}px "Noto Sans SC", sans-serif`;
  c.textBaseline = 'alphabetic';
  c.fillStyle = rgba(color);
  const chars = allChars(ct.text);
  // line/word index per char
  const lineOf = []; const wordOf = [];
  {
    let li = 0, wi = 0;
    for (const ch of chars) { if (ch === '\n') { li++; wi++; continue; } lineOf.push(li); wordOf.push(wi); if (/\s/.test(ch)) wi++; }
  }
  let ci = 0;
  for (const line of lay.lines) {
    for (const item of line.chars) {
      const idx = ci++;
      let wgt = 1;
      for (const an of (ct.animators || [])) {
        wgt = Math.min(wgt, animatorWeight(an, idx, chars.length, lineOf[idx], wordOf[idx], t, ctx));
      }
      if (wgt <= 0) continue;
      let dx = 0, dy = 0, rot = 0, s = 100, op = 100;
      for (const an of (ct.animators || [])) {
        const pr = an.props || {};
        const w = animatorWeight(an, idx, chars.length, lineOf[idx], wordOf[idx], t, ctx);
        if (pr.position) { const pv = propVal(ctx, pr.position, t); dx += pv[0] * w; dy += pv[1] * w; }
        if (pr.rotation) rot += propVal(ctx, pr.rotation, t) * w;
        if (pr.scale) s = lerp(100, propVal(ctx, pr.scale, t), w);
        if (pr.opacity) op = lerp(100, propVal(ctx, pr.opacity, t), w);
      }
      c.save();
      c.translate(P + item.x + item.w / 2 + dx, P + item.y + dy);
      c.rotate(rot * Math.PI / 180);
      c.scale(s / 100, s / 100);
      c.globalAlpha = clamp(op / 100, 0, 1);
      c.fillText(item.ch, -item.w / 2, 0);
      c.restore();
    }
  }
  return { canvas: cv, offset: [-P, -fontSize * 0.3 - P + fontSize * 0.8], ctx, layout: lay };
}
function animatorWeight(an, idx, count, lineIdx, wordIdx, t, ctx) {
  const sel = an.selector || 'char';
  const total = sel === 'line' ? (lineIdx + 1) : sel === 'word' ? (wordIdx + 1) : count;
  const pos = sel === 'line' ? lineIdx : sel === 'word' ? wordIdx : idx;
  const start = (an.start !== undefined ? propVal(ctx, an.start, t) : 0) / 100;
  const end = (an.end !== undefined ? propVal(ctx, an.end, t) : 100) / 100;
  const off = (an.offset !== undefined ? propVal(ctx, an.offset, t) : 0) / 100;
  const smooth = (an.smoothness !== undefined ? propVal(ctx, an.smoothness, t) : 0) / 100;
  const u = total > 1 ? pos / (total - 1) : 0;
  let a = (start + off) * (total - 1) / Math.max(total - 1, 1) * (total - 1); // normalize
  // simpler: range in [0,1] over positions
  const lo = start + off, hi = end + off;
  const span = Math.max(hi - lo, 1e-6);
  const edge = clamp(smooth, 0, 1) * span * 0.5 + 1e-6;
  if (u <= lo) return hi >= 1 ? 1 : 0;
  if (u >= hi) return 0;
  // ramp within edge near lo..lo+edge? AE: range start->end with smoothness soft edge
  if (u < lo + edge) return (u - lo) / edge;
  if (u > hi - edge) return (hi - u) / edge;
  return 1;
}

// ---------- whole-layer raster (with masks & effects applied) ----------
export function rasterLayer(g, layer, comp, project, t) {
  let base;
  if (layer.type === 'shape') base = rasterShapeLayer(g, layer, comp, project, t, 40);
  else if (layer.type === 'text') base = rasterTextLayer(g, layer, comp, project, t, 40);
  else return null;
  let cv = base.canvas, off = base.offset;
  // masks
  if (layer.masks && layer.masks.length) {
    const ctx = base.ctx;
    const w = cv.width, h = cv.height;
    const mc = document.createElement('canvas'); mc.width = w; mc.height = h;
    const m = mc.getContext('2d');
    let mode = 'add';
    for (const mk of layer.masks) {
      const path = evalProp(ctx, mk.path, t);
      if (!path || !path.pts) continue;
      const pl = flattenPath(path, 16);
      m.save();
      m.beginPath();
      if (pl.length) { m.moveTo(pl[0][0] - off[0], pl[0][1] - off[1]); for (let i = 1; i < pl.length; i++) m.lineTo(pl[i][0] - off[0], pl[i][1] - off[1]); if (path.closed) m.closePath(); }
      const inv = mk.inverted;
      if (mk.mode === 'add' && !inv) m.fill();
      else if (mk.mode === 'subtract' || inv) { m.globalCompositeOperation = 'destination-out'; m.fill(); }
      else if (mk.mode === 'intersect') { m.globalCompositeOperation = 'destination-in'; m.fill(); }
      m.restore();
    }
    const c2 = cv.getContext('2d');
    c2.save(); c2.globalCompositeOperation = 'destination-in'; c2.drawImage(mc, 0, 0); c2.restore();
    // feather: blur edges
    const feather = Math.max(...layer.masks.map(mk => evalProp(ctx, mk.feather, t) || 0));
    if (feather > 0) {
      const fc = document.createElement('canvas'); fc.width = w; fc.height = h;
      const f = fc.getContext('2d');
      f.filter = `blur(${feather / 2}px)`;
      f.drawImage(cv, 0, 0);
      const c3 = cv.getContext('2d');
      c3.save(); c3.globalCompositeOperation = 'destination-in'; c3.clearRect(0, 0, w, h); c3.restore();
      // composite blurred alpha back
      const c4 = cv.getContext('2d');
      c4.save(); c4.globalCompositeOperation = 'source-over'; c4.drawImage(fc, 0, 0); c4.restore();
    }
  }
  // effects (order preserved)
  for (const ef of layer.effects || []) {
    if (ef.enabled === false) continue;
    const ctx = base.ctx;
    const r = applyEffect(cv, ef, ctx, t);
    cv = r.cv; off = [off[0] - r.dx, off[1] - r.dy];
  }
  return { canvas: cv, offset: off, ctx: base.ctx };
}
function applyEffect(cv, ef, ctx, t) {
  const p = (name, d) => ef.params[name] !== undefined ? propVal(ctx, ef.params[name], t) : d;
  const w = cv.width, h = cv.height;
  const ret = (cv2, dx = 0, dy = 0) => ({ cv: cv2, dx, dy });
  if (ef.type === 'gaussianBlur') {
    const r = p('radius', 5);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const c = out.getContext('2d');
    c.filter = `blur(${r}px)`;
    c.drawImage(cv, 0, 0);
    return ret(out);
  }
  if (ef.type === 'glow') {
    const th = p('threshold', 50) / 100, br = p('radius', 12), inten = p('intensity', 1);
    const col = p('color', [1, 1, 1, 1]);
    const pad = Math.ceil(br * 2) + 4;
    const out = document.createElement('canvas'); out.width = w + pad * 2; out.height = h + pad * 2;
    const c = out.getContext('2d');
    // glow layer: thresholded, blurred, tinted
    const gc = document.createElement('canvas'); gc.width = w; gc.height = h;
    const g = gc.getContext('2d');
    g.drawImage(cv, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = rgba(col); g.fillRect(0, 0, w, h);
    c.filter = `blur(${br}px)`;
    c.globalAlpha = clamp(inten, 0, 3);
    c.drawImage(gc, pad, pad);
    c.filter = 'none'; c.globalAlpha = 1;
    c.globalCompositeOperation = 'lighter';
    c.drawImage(gc, pad, pad);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(cv, pad, pad);
    return ret(out, pad, pad);
  }
  if (ef.type === 'dropShadow') {
    const dx = p('offset', [8, 8])[0], dy = p('offset', [8, 8])[1];
    const col = p('color', [0, 0, 0, 0.5]), blur = p('blur', 6), op = p('opacity', 100) / 100;
    const pad = Math.ceil(blur * 2 + Math.abs(dx) + Math.abs(dy)) + 4;
    const out = document.createElement('canvas'); out.width = w + pad * 2; out.height = h + pad * 2;
    const c = out.getContext('2d');
    c.filter = `blur(${blur}px)`;
    c.globalAlpha = op;
    c.drawImage(cv, pad + dx, pad + dy);
    // tint shadow
    const sc = document.createElement('canvas'); sc.width = w; sc.height = h;
    const s = sc.getContext('2d'); s.drawImage(cv, 0, 0);
    s.globalCompositeOperation = 'source-in'; s.fillStyle = rgba(col); s.fillRect(0, 0, w, h);
    c.clearRect(0, 0, out.width, out.height);
    c.filter = `blur(${blur}px)`; c.globalAlpha = op;
    c.drawImage(sc, pad + dx, pad + dy);
    c.filter = 'none'; c.globalAlpha = 1;
    c.drawImage(cv, pad, pad);
    return ret(out, pad, pad);
  }
  if (ef.type === 'hsl') {
    const hue = p('hue', 0), sat = p('saturation', 0), light = p('lightness', 0);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const c = out.getContext('2d');
    c.filter = `hue-rotate(${hue}deg) saturate(${100 + sat}%) brightness(${100 + light}%)`;
    c.drawImage(cv, 0, 0);
    return ret(out);
  }
  return ret(cv);
}
