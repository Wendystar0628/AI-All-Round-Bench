// 「熔金黑」自制矢量字库：笔画中轴 → 轮廓，支持文字排版、逐笔书写与字形转几何
import { catmullRom, strokeOutline, sampleLine } from './geometry.js';

export const FONT_NAME = '熔金黑';
export const FONT_NOTE = '自制矢量字库 · 覆盖 20 个汉字，字形轮廓可转为几何';
const S = (width, pts, smooth = true) => ({ width, pts, smooth });

// 坐标：字形 100×100，x 向右，y 向下
const GLYPHS = {
  '火': { strokes: [
    S(6.6, [[32, 21], [23, 36]], false),
    S(6.6, [[68, 21], [77, 36]], false),
    S(7.4, [[51, 30], [49, 43], [43, 56], [34, 68], [22, 78], [9, 84]], true),
    S(8.4, [[49, 31], [52, 44], [59, 57], [69, 70], [81, 79], [93, 82]], true),
  ] },
  '山': { strokes: [
    S(10.0, [[50, 12], [50, 84]], false),
    S(9.0, [[20, 40], [20, 84]], false),
    S(9.0, [[80, 40], [80, 84]], false),
    S(10.5, [[14, 83], [86, 83]], false),
  ] },
  '工': { strokes: [
    S(9.5, [[18, 18], [82, 18]], false),
    S(9.5, [[50, 18], [50, 82]], false),
    S(11.0, [[9, 82], [91, 82]], false),
  ] },
  '人': { strokes: [
    S(10.5, [[50, 13], [48, 32], [41, 52], [30, 70], [15, 86]], true),
    S(11.5, [[50, 15], [53, 34], [61, 53], [73, 70], [89, 85]], true),
  ] },
  '大': { strokes: [
    S(9.5, [[12, 34], [88, 34]], false),
    S(10.5, [[50, 7], [50, 28], [45, 46], [35, 64], [22, 79], [8, 88]], true),
    S(11.5, [[49, 32], [54, 48], [62, 64], [74, 78], [93, 88]], true),
  ] },
  '天': { strokes: [
    S(9.5, [[20, 15], [80, 15]], false),
    S(9.5, [[25, 40], [75, 40]], false),
    S(10.5, [[50, 15], [49, 34], [44, 52], [35, 68], [22, 80], [8, 88]], true),
    S(11.5, [[50, 40], [53, 54], [62, 68], [74, 80], [93, 88]], true),
  ] },
  '王': { strokes: [
    S(9.5, [[24, 18], [76, 18]], false),
    S(8.5, [[29, 50], [71, 50]], false),
    S(9.5, [[50, 18], [50, 82]], false),
    S(11.0, [[12, 82], [88, 82]], false),
  ] },
  '中': { strokes: [
    S(8.0, [[24, 29], [24, 66]], false),
    S(8.0, [[24, 31], [76, 31]], false),
    S(8.0, [[76, 29], [76, 66]], false),
    S(8.0, [[24, 64], [76, 64]], false),
    S(10.5, [[50, 7], [50, 92]], false),
  ] },
  '日': { strokes: [
    S(8.5, [[27, 14], [27, 86]], false),
    S(8.5, [[27, 16], [73, 16]], false),
    S(8.5, [[73, 14], [73, 86]], false),
    S(8.5, [[27, 84], [73, 84]], false),
    S(8.0, [[27, 50], [73, 50]], false),
  ] },
  '十': { strokes: [
    S(10.5, [[9, 44], [91, 44]], false),
    S(10.5, [[50, 7], [50, 93]], false),
  ] },
  '口': { strokes: [
    S(9.0, [[22, 21], [22, 80]], false),
    S(9.0, [[22, 23], [78, 23]], false),
    S(9.0, [[78, 21], [78, 80]], false),
    S(9.0, [[22, 78], [78, 78]], false),
  ] },
  '一': { strokes: [S(11.0, [[9, 50], [91, 50]], false)] },
  '二': { strokes: [
    S(9.0, [[22, 28], [78, 28]], false),
    S(11.0, [[9, 72], [91, 72]], false),
  ] },
  '三': { strokes: [
    S(9.0, [[22, 19], [78, 19]], false),
    S(8.5, [[28, 50], [72, 50]], false),
    S(11.0, [[11, 81], [89, 81]], false),
  ] },
  '木': { strokes: [
    S(9.5, [[10, 36], [90, 36]], false),
    S(10.0, [[50, 7], [50, 93]], false),
    S(9.5, [[50, 37], [36, 55], [21, 70], [10, 80]], true),
    S(10.5, [[50, 37], [63, 53], [77, 67], [91, 78]], true),
  ] },
  '月': { strokes: [
    S(9.0, [[28, 13], [25, 56], [14, 88]], true),
    S(8.0, [[28, 15], [74, 15]], false),
    S(9.0, [[74, 13], [74, 84], [63, 82]], false),
    S(8.0, [[27, 48], [74, 48]], false),
    S(7.5, [[26, 69], [74, 69]], false),
  ] },
  '字': { strokes: [
    S(9.0, [[50, 5], [51, 18]], false),
    S(8.0, [[22, 28], [15, 40]], false),
    S(9.0, [[20, 30], [80, 30]], false),
    S(8.5, [[80, 30], [80, 46], [70, 47]], false),
    S(9.0, [[27, 48], [74, 48], [66, 62]], true),
    S(9.5, [[48, 48], [48, 87], [37, 84]], false),
    S(9.5, [[16, 64], [84, 64]], false),
  ] },
  '金': { strokes: [
    S(8.5, [[50, 7], [33, 23], [12, 38]], true),
    S(8.5, [[50, 7], [67, 23], [88, 38]], true),
    S(8.0, [[30, 36], [70, 36]], false),
    S(8.0, [[22, 52], [78, 52]], false),
    S(8.5, [[50, 36], [50, 84]], false),
    S(6.5, [[29, 62], [23, 78]], false),
    S(6.5, [[71, 62], [77, 78]], false),
    S(9.0, [[22, 84], [78, 84]], false),
  ] },
  '铁': { strokes: [
    S(8.0, [[20, 12], [9, 34]], true),
    S(6.5, [[14, 26], [38, 26]], false),
    S(6.5, [[12, 42], [36, 42]], false),
    S(6.5, [[14, 56], [38, 56]], false),
    S(7.5, [[28, 26], [28, 84], [38, 78]], false),
    S(6.5, [[49, 22], [43, 37]], false),
    S(7.0, [[44, 38], [82, 38]], false),
    S(8.5, [[40, 54], [88, 54]], false),
    S(8.0, [[62, 14], [62, 48], [56, 68], [42, 86]], true),
    S(9.5, [[62, 54], [68, 68], [80, 80], [92, 86]], true),
  ] },
  '匠': { strokes: [
    S(8.5, [[18, 16], [84, 16]], false),
    S(8.5, [[18, 16], [18, 86]], false),
    S(8.5, [[18, 84], [86, 84]], false),
    S(7.0, [[38, 32], [72, 32]], false),
    S(8.0, [[43, 32], [40, 52], [30, 68]], true),
    S(7.5, [[42, 48], [80, 48]], false),
    S(8.0, [[65, 32], [65, 80]], false),
  ] },
};

const TOFU = { strokes: [
  S(7, [[25, 22], [75, 22]], false), S(7, [[75, 22], [75, 78]], false),
  S(7, [[75, 78], [25, 78]], false), S(7, [[25, 78], [25, 22]], false),
  S(6, [[35, 38], [62, 62]], false), S(6, [[62, 38], [35, 62]], false),
] };

export const GLYPH_CHARS = Object.keys(GLYPHS);
export const SUPPORTED_CHARS = GLYPH_CHARS.join('');

export function getGlyph(ch) {
  return GLYPHS[ch] || null;
}

function transformStroke(stroke, unit, ox, oy, yUp) {
  let pts = stroke.pts;
  if (pts.length < 2) return [];
  let sampled;
  if (stroke.smooth && pts.length > 2) sampled = catmullRom(pts, 7);
  else sampled = sampleLine(pts, Math.max(2, pts.length * 2));
  return sampled.map(([fx, fy]) => [
    ox + fx * unit,
    oy + (yUp ? (50 - fy) : (fy - 50)) * unit,
  ]);
}

export function textLayout(text, opts = {}) {
  const {
    size = 100, tracking = 0, lineHeight = 1.15, align = 'center', yUp = true,
  } = opts;
  const unit = size / 100;
  const str = String(text ?? '');
  const linesRaw = str.split('\n');
  const lineHeightPx = 100 * unit * lineHeight;
  const trackPx = tracking * unit;
  // measure lines
  let maxLineW = 0;
  const lineInfos = linesRaw.map((line) => {
    const chars = Array.from(line);
    let w = 0;
    for (const ch of chars) w += 100 * unit + trackPx;
    if (chars.length) w -= trackPx;
    maxLineW = Math.max(maxLineW, w);
    return { chars, width: w };
  });
  const blockW = maxLineW;
  const lineCount = lineInfos.length;
  const blockH = lineCount * lineHeightPx;
  const charsOut = [];
  let globalIndex = 0, wordId = 0;
  for (let li = 0; li < lineCount; li++) {
    const info = lineInfos[li];
    const offsetX = align === 'left' ? 0 : align === 'right' ? blockW - info.width : (blockW - info.width) / 2;
    let cursor = -blockW / 2 + offsetX;
    const lineCenterY = yUp
      ? ((lineCount - 1) / 2 - li) * lineHeightPx
      : (li - (lineCount - 1) / 2) * lineHeightPx;
    let prevSpace = true;
    for (const ch of info.chars) {
      if (ch === ' ') {
        cursor += 55 * unit + trackPx;
        globalIndex++;
        prevSpace = true;
        continue;
      }
      if (prevSpace && charsOut.length) wordId++;
      prevSpace = false;
      const glyph = GLYPHS[ch] || TOFU;
      const cx = cursor + 50 * unit;
      const cy = lineCenterY;
      const strokes = [];
      const centerlines = [];
      const loops = [];
      for (const st of glyph.strokes) {
        const center = transformStroke(st, unit, cursor, lineCenterY, yUp);
        if (center.length < 2) continue;
        const width = st.width * unit;
        const loop = strokeOutline(center, width);
        strokes.push({ centerline: center, width, loop });
        centerlines.push(center);
        loops.push(loop);
      }
      charsOut.push({
        ch, index: globalIndex, line: li, word: wordId,
        x: cursor, center: [cx, cy], advance: 100 * unit + trackPx,
        glyph: GLYPHS[ch] ? undefined : 'tofu',
        missing: !GLYPHS[ch],
        strokes, centerlines, loops,
      });
      cursor += 100 * unit + trackPx;
      globalIndex++;
    }
  }
  const centerlines = charsOut.flatMap((c) => c.centerlines);
  const loops = charsOut.flatMap((c) => c.loops);
  return {
    chars: charsOut, centerlines, loops,
    width: blockW, height: blockH, lineCount,
    size, tracking, lineHeight, align,
    missing: charsOut.filter((c) => c.missing).map((c) => c.ch),
  };
}

export function textToGlyphLoops(text, opts = {}) {
  const lay = textLayout(text, { ...opts, yUp: true });
  return { loops: lay.loops, centerlines: lay.centerlines, layout: lay, bounds: { width: lay.width, height: lay.height } };
}
