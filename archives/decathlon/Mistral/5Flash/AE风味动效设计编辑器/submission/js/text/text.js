// 文字模块：布局、Canvas 栅格化、字形轮廓追踪（转几何）、文字动画器
import { traceCanvas } from '../geom/trace.js';
import { clamp, smoothstep } from '../core/util.js';

let measureCanvas = null;
function mctx() {
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

export function fontString(text) {
  return `${text.fontWeight} ${text.fontSize}px ${text.fontFamily}`;
}

// 布局：返回行与字符信息（图层空间，原点=文本锚点）
export function layoutText(v) {
  // v: {content, fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, align}
  const ctx = mctx();
  ctx.font = fontString(v);
  const lines = String(v.content ?? '').split('\n');
  const size = v.fontSize;
  const lh = size * v.lineHeight;
  const spacing = v.letterSpacing;
  const ascent = size * 0.88;
  const result = { lines: [], width: 0, height: lines.length * lh, ascent, lineHeight: lh };
  let charIndex = 0;
  lines.forEach((lineText, li) => {
    const chars = [];
    // 词切分（空格分词；CJK 每字一词）
    const words = [];
    let curWord = null;
    for (const ch of lineText) {
      if (ch === ' ') { curWord = null; words.push({ ch, word: -1 }); continue; }
      if (!curWord) { curWord = { index: words.filter(w => w.word >= 0).length, chars: [] }; }
      curWord.chars.push(ch);
      words.push({ ch, word: curWord.index });
    }
    //测量每字符宽度
    let x = 0;
    const charInfos = [];
    for (let i = 0; i < lineText.length; i++) {
      const ch = lineText[i];
      const w = ctx.measureText(ch).width + spacing;
      charInfos.push({ ch, x, w, word: words[i]?.word ?? -1 });
      x += w;
    }
    const lineWidth = x - (lineText.length ? spacing : 0);
    let offsetX = 0;
    if (v.align === 'center') offsetX = -lineWidth / 2;
    else if (v.align === 'right') offsetX = -lineWidth;
    const baselineY = li * lh + ascent;
    for (const ci of charInfos) {
      chars.push({
        ch: ci.ch, x: ci.x + offsetX, y: baselineY, w: ci.w,
        index: charIndex++, lineIndex: li, wordIndex: ci.word,
        cx: ci.x + offsetX + ci.w / 2, cy: baselineY - size * 0.35,
      });
    }
    result.lines.push({ chars, width: lineWidth, baselineY });
    result.width = Math.max(result.width, lineWidth);
  });
  return result;
}

// 评估动画器，返回每字符变换 {opacity, dx, dy, rot, scale}
export function evalAnimators(animators, layout, evalPropFn, time) {
  const n = layout.lines.reduce((s, l) => s + l.chars.length, 0);
  const states = Array.from({ length: n }, () => ({ opacity: 1, dx: 0, dy: 0, rot: 0, scale: 1 }));
  for (const anim of animators || []) {
    if (!anim.enabled) continue;
    const unit = anim.unit || 'char';
    const start = evalPropFn(anim, 'start', time);
    const end = evalPropFn(anim, 'end', time);
    const offset = evalPropFn(anim, 'offset', time);
    const soft = evalPropFn(anim, 'softness', time);
    const rangeStart = start + offset, rangeEnd = end + offset;
    const weightOf = (i) => {
      const inW = soft > 0 ? smoothstep(rangeStart - soft, rangeStart + soft, i) : (i >= rangeStart ? 1 : 0);
      const outW = soft > 0 ? 1 - smoothstep(rangeEnd - soft, rangeEnd + soft, i) : (i <= rangeEnd ? 1 : 0);
      return clamp(inW * outW, 0, 1);
    };
    const props = anim.properties || {};
    const op = props.opacity, pos = props.position, rot = props.rotation, scl = props.scale;
    const opAmt = op && op.on ? evalPropFn(op, 'amount', time) : null;
    const posAmt = pos && pos.on ? evalPropFn(pos, 'amount', time) : null;
    const rotAmt = rot && rot.on ? evalPropFn(rot, 'amount', time) : null;
    const sclAmt = scl && scl.on ? evalPropFn(scl, 'amount', time) : null;
    layout.lines.forEach((line, li) => {
      line.chars.forEach((c) => {
        const i = unit === 'line' ? li : unit === 'word' ? c.wordIndex : c.index;
        if (i < 0) return;
        const w = weightOf(i);
        if (w <= 0) return;
        const st = states[c.index];
        if (opAmt != null) st.opacity *= (1 - w * (1 - clamp(opAmt, 0, 100) / 100));
        if (posAmt) { st.dx += w * posAmt[0]; st.dy += w * posAmt[1]; }
        if (rotAmt != null) st.rot += w * rotAmt;
        if (sclAmt != null) st.scale *= (1 + w * (sclAmt / 100 - 1));
      });
    });
  }
  return states;
}

// 栅格化文字图层到 canvas（comp 尺寸，应用世界变换）
export function rasterizeTextLayer(layer, textVals, layout, charStates, worldM2, compW, compH, scale = 1) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.ceil(compW * scale));
  cv.height = Math.max(2, Math.ceil(compH * scale));
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  // 世界变换（2D 仿射）
  ctx.transform(worldM2[0], worldM2[1], worldM2[2], worldM2[3], worldM2[4], worldM2[5]);
  ctx.font = fontString(textVals);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = textVals.color;
  for (const line of layout.lines) {
    for (const c of line.chars) {
      if (c.ch === ' ') continue;
      const st = charStates[c.index] || { opacity: 1, dx: 0, dy: 0, rot: 0, scale: 1 };
      if (st.opacity <= 0.003) continue;
      ctx.save();
      ctx.globalAlpha = clamp(st.opacity, 0, 1);
      ctx.translate(c.cx + st.dx, c.cy + st.dy);
      if (st.rot) ctx.rotate(st.rot * Math.PI / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.translate(-c.cx, -c.cy);
      ctx.fillText(c.ch, c.x, c.y);
      ctx.restore();
    }
  }
  return cv;
}

// ---- 字形轮廓追踪（转几何）----
const glyphCache = new Map();
const TRACE_SIZE = 220;

// 返回 em 单位轮廓（1em = fontSize），原点在字符左基线，y 向下
export function getGlyphContours(ch, family, weight) {
  const key = ch + '|' + family + '|' + weight;
  if (glyphCache.has(key)) return glyphCache.get(key);
  const ctx = mctx();
  ctx.font = `${weight} ${TRACE_SIZE}px ${family}`;
  const m = ctx.measureText(ch);
  const pad = Math.ceil(TRACE_SIZE * 0.25);
  const w = Math.ceil(m.width) + pad * 2;
  const h = Math.ceil(TRACE_SIZE * 1.5) + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = Math.max(4, w); cv.height = Math.max(4, h);
  const c2 = cv.getContext('2d', { willReadFrequently: true });
  c2.font = `${weight} ${TRACE_SIZE}px ${family}`;
  c2.textBaseline = 'alphabetic';
  c2.fillStyle = '#fff';
  const ascent = m.actualBoundingBoxAscent || TRACE_SIZE * 0.88;
  const baseline = pad + Math.ceil(TRACE_SIZE * 1.1);
  c2.fillText(ch, pad, baseline);
  let traced = [];
  try {
    traced = traceCanvas(cv, 128, 1.1);
  } catch (e) { traced = []; }
  const contours = traced.map(c => ({
    hole: c.hole,
    points: c.points.map(p => ({
      x: (p.x - pad) / TRACE_SIZE,
      y: (p.y - baseline) / TRACE_SIZE,
    }))
  }));
  const result = { contours, advance: m.width / TRACE_SIZE, ascent: ascent / TRACE_SIZE };
  if (glyphCache.size > 600) glyphCache.clear();
  glyphCache.set(key, result);
  return result;
}

// 文字 → 图层空间轮廓路径
const textPathCache = new Map();
export function textToContours(v, layout) {
  const key = JSON.stringify([v.content, v.fontFamily, v.fontSize, v.fontWeight, v.lineHeight, v.letterSpacing, v.align]);
  if (textPathCache.has(key)) return textPathCache.get(key);
  const contours = [];
  for (const line of layout.lines) {
    for (const c of line.chars) {
      if (c.ch === ' ') continue;
      const g = getGlyphContours(c.ch, v.fontFamily, v.fontWeight);
      for (const gc of g.contours) {
        contours.push({
          closed: true,
          pts: gc.points.map(p => ({
            x: c.x + p.x * v.fontSize,
            y: c.y + p.y * v.fontSize,
            in: null, out: null,
          }))
        });
      }
    }
  }
  const path = { contours };
  if (textPathCache.size > 80) textPathCache.clear();
  textPathCache.set(key, path);
  return path;
}

export function clearTextCaches() {
  glyphCache.clear();
  textPathCache.clear();
}
