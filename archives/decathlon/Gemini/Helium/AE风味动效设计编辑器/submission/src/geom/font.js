// Bundled font loader & glyph outline converter powered by vendor/opentype.mjs
// Provides 7,333 Simplified Chinese characters + ASCII + digits + punctuation completely offline!

import * as opentype from '../../vendor/opentype.mjs';
import { cleanGlyphPolylines } from './boolean2d.js';
import { flattenCubic } from './path2d.js';

export const BUNDLED_FONTS = [
  {
    id: 'noto-serif-sc-black',
    name: '思源宋体 Black (Noto Serif SC)',
    url: './vendor/fonts/noto-serif-sc-black.ttf',
    cssFamily: 'NotoSerifSCBlack',
    weight: 900,
    coverageText: '含 7,333 个常用简体汉字、ASCII 英文字母、数字及常用标点符号',
  },
  {
    id: 'noto-sans-sc-bold',
    name: '思源黑体 Bold (Noto Sans SC)',
    url: './vendor/fonts/noto-sans-sc-bold.ttf',
    cssFamily: 'NotoSansSCBold',
    weight: 700,
    coverageText: '含 7,333 个常用简体汉字、ASCII 英文字母、数字及常用标点符号',
  },
];

const _fontMap = new Map();
const _loadPromises = new Map();
const _glyphCache = new Map();

export async function preloadAllFonts() {
  await Promise.all(BUNDLED_FONTS.map((f) => loadFont(f.id)));
}

export async function loadFont(fontId) {
  if (_fontMap.has(fontId)) return _fontMap.get(fontId);
  if (_loadPromises.has(fontId)) return _loadPromises.get(fontId);

  const meta = BUNDLED_FONTS.find((f) => f.id === fontId) || BUNDLED_FONTS[0];
  const p = (async () => {
    const res = await fetch(meta.url);
    if (!res.ok) throw new Error(`字体加载失败：${meta.url} (${res.status})`);
    const ab = await res.arrayBuffer();
    const font = opentype.parse(ab);
    _fontMap.set(meta.id, font);
    return font;
  })();
  _loadPromises.set(meta.id, p);
  return p;
}

export function getLoadedFont(fontId) {
  return _fontMap.get(fontId) || _fontMap.get(BUNDLED_FONTS[0].id) || null;
}

export function hasGlyph(fontId, char) {
  const font = getLoadedFont(fontId);
  if (!font) return false;
  return font.charToGlyphIndex(char) > 0;
}

export function getFontCoverageInfo(fontId) {
  const meta = BUNDLED_FONTS.find((f) => f.id === fontId) || BUNDLED_FONTS[0];
  const font = getLoadedFont(meta.id);
  return {
    ...meta,
    loaded: !!font,
    glyphCount: font ? font.glyphs.length : 0,
  };
}

// Convert opentype Path commands into Y-up polyline contours (note: opentype Y-down -> negate Y!)
function opentypeCommandsToPolylines(commands, curveSegments = 6) {
  const contours = [];
  let cur = null;
  let cx = 0, cy = 0;

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      if (cur && cur.length >= 3) contours.push({ closed: true, pts: cur });
      cur = [[cmd.x, -cmd.y]];
      cx = cmd.x;
      cy = -cmd.y;
    } else if (cmd.type === 'L') {
      if (!cur) cur = [[cx, cy]];
      const nx = cmd.x, ny = -cmd.y;
      if (Math.hypot(nx - cx, ny - cy) > 0.05) cur.push([nx, ny]);
      cx = nx; cy = ny;
    } else if (cmd.type === 'Q') {
      if (!cur) cur = [[cx, cy]];
      const qx = cmd.x1, qy = -cmd.y1;
      const ex = cmd.x, ey = -cmd.y;
      // Elevate quadratic to cubic: cp1 = p0 + 2/3*(q-p0), cp2 = p3 + 2/3*(q-p3)
      const p0 = [cx, cy];
      const p3 = [ex, ey];
      const p1 = [cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy)];
      const p2 = [ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey)];
      const sub = flattenCubic(p0, p1, p2, p3, curveSegments);
      for (const sp of sub) cur.push(sp);
      cx = ex; cy = ey;
    } else if (cmd.type === 'C') {
      if (!cur) cur = [[cx, cy]];
      const sub = flattenCubic(
        [cx, cy],
        [cmd.x1, -cmd.y1],
        [cmd.x2, -cmd.y2],
        [cmd.x, -cmd.y],
        curveSegments
      );
      for (const sp of sub) cur.push(sp);
      cx = cmd.x; cy = -cmd.y;
    } else if (cmd.type === 'Z') {
      if (cur && cur.length >= 3) {
        const f = cur[0], l = cur[cur.length - 1];
        if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.05) cur.pop();
        if (cur.length >= 3) contours.push({ closed: true, pts: cur });
      }
      cur = null;
    }
  }
  if (cur && cur.length >= 3) contours.push({ closed: true, pts: cur });
  return contours;
}

// Layout multiline text and return per-glyph positions, centers, line/word indices, and raw polylines
export function layoutText(text, fontId, fontSize = 180, lineHeightRatio = 1.2, tracking = 0, align = 'center') {
  const font = getLoadedFont(fontId);
  const str = String(text ?? '');
  const lines = str.split(/\r?\n/);
  const scale = font ? fontSize / font.unitsPerEm : fontSize / 1000;
  const lineStep = fontSize * lineHeightRatio;

  const glyphs = [];
  let charGlobalIdx = 0;
  let wordGlobalIdx = 0;

  const lineLayouts = lines.map((lineText, lineIdx) => {
    const lineGlyphs = [];
    let cursorX = 0;
    let inWord = false;
    let lineWordIdx = wordGlobalIdx;

    for (let i = 0; i < lineText.length; i++) {
      const ch = lineText[i];
      const isSpace = /\s/.test(ch);
      if (!isSpace && !inWord) {
        lineWordIdx = wordGlobalIdx++;
        inWord = true;
      } else if (isSpace) {
        inWord = false;
      }
      const g = font ? font.charToGlyph(ch) : null;
      const adv = g ? (g.advanceWidth || 1000) * scale : (isSpace ? fontSize * 0.4 : fontSize);
      const x = cursorX;
      cursorX += adv + (i < lineText.length - 1 ? tracking : 0);
      lineGlyphs.push({
        ch,
        x,
        adv,
        charIdx: charGlobalIdx++,
        wordIdx: isSpace ? lineWordIdx : lineWordIdx,
        lineIdx,
        glyph: g,
        isSpace,
      });
    }
    return { lineText, lineWidth: Math.max(0, cursorX), lineGlyphs, lineIdx };
  });

  const totalHeight = Math.max(1, lines.length) * lineStep;
  // Center vertically around y = 0; adjust by cap/CJK optical center (~0.36 * fontSize)
  const topY = (lines.length - 1) * lineStep * 0.5 - fontSize * 0.36;

  for (const ll of lineLayouts) {
    let shiftX = 0;
    if (align === 'center') shiftX = -ll.lineWidth * 0.5;
    else if (align === 'right') shiftX = -ll.lineWidth;
    const baseY = topY - ll.lineIdx * lineStep;

    for (const lg of ll.lineGlyphs) {
      const px = lg.x + shiftX;
      glyphs.push({
        ...lg,
        baselineX: px,
        baselineY: baseY,
        centerX: px + lg.adv * 0.5,
        centerY: baseY + fontSize * 0.36,
      });
    }
  }

  return {
    lines: lineLayouts,
    glyphs,
    totalHeight,
    fontSize,
    fontId,
    maxWidth: Math.max(0, ...lineLayouts.map((l) => l.lineWidth)),
  };
}

// Convert any text string into clean boolean-unioned multi-contour polylines (centered around [0, 0]!)
export function textToPolylines(text, fontId, fontSize = 460, opts = {}) {
  const clean = opts.clean !== false;
  const lineHeight = opts.lineHeight ?? 1.2;
  const tracking = opts.tracking ?? 6;
  const align = opts.align || 'center';
  const curveSegs = opts.curveSegments ?? 6;
  const cacheKey = `${fontId}|${text}|${fontSize}|${lineHeight}|${tracking}|${align}|${clean}|${curveSegs}|${!!opts.centerBounds}`;
  if (_glyphCache.has(cacheKey)) {
    return _glyphCache.get(cacheKey);
  }

  const font = getLoadedFont(fontId);
  if (!font || !text) return [];

  const layout = layoutText(text, fontId, fontSize, lineHeight, tracking, align);
  const all = [];
  for (const g of layout.glyphs) {
    if (g.isSpace) continue;
    const path = font.getPath(g.ch, g.baselineX, -g.baselineY, fontSize);
    const polys = opentypeCommandsToPolylines(path.commands, curveSegs);
    const cleaned = clean ? cleanGlyphPolylines(polys) : polys;
    for (const p of cleaned) all.push(p);
  }

  // Re-center optical bounding box exactly on [0, 0] if single glyph or requested
  if (opts.centerBounds && all.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const poly of all) {
      for (const [x, y] of poly.pts) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    for (const poly of all) {
      for (const pt of poly.pts) {
        pt[0] -= cx;
        pt[1] -= cy;
      }
    }
  }

  if (_glyphCache.size > 120) _glyphCache.clear();
  _glyphCache.set(cacheKey, all);
  return all;
}

// Per-glyph polylines (for animating individual characters around their centers, OR stroke reveal!)
export function textToGlyphContours(text, fontId, fontSize = 460, opts = {}) {
  const font = getLoadedFont(fontId);
  if (!font || !text) return [];
  const layout = layoutText(text, fontId, fontSize, opts.lineHeight ?? 1.2, opts.tracking ?? 6, opts.align || 'center');
  const result = [];
  for (const g of layout.glyphs) {
    if (g.isSpace) continue;
    const path = font.getPath(g.ch, g.baselineX, -g.baselineY, fontSize);
    const rawPolys = opentypeCommandsToPolylines(path.commands, opts.curveSegments ?? 6);
    const cleaned = cleanGlyphPolylines(rawPolys);
    result.push({ ...g, rawPolys, polylines: cleaned });
  }
  return result;
}

export function clearGlyphCache() {
  _glyphCache.clear();
}
