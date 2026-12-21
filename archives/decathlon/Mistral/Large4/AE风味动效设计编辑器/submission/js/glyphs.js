// glyphs.js — font loading, glyph outlines, text layout
import { makePath } from './geom2d.js';

let GLYPHS = null;
export async function loadGlyphs() {
  if (GLYPHS) return GLYPHS;
  const res = await fetch('assets/fonts/glyphs.json');
  GLYPHS = await res.json();
  return GLYPHS;
}
export function getGlyphs() { return GLYPHS; }

let fontLoaded = false;
export async function loadFont() {
  if (fontLoaded) return;
  const face = new FontFace('Noto Sans SC', "url('assets/fonts/NotoSansSC-sub.woff2')", { weight: '100 900' });
  await face.load();
  document.fonts.add(face);
  fontLoaded = true;
}

// glyph contours (font units, y-up) -> paths in px, y-down, scaled
export function glyphPaths(ch, size) {
  const g = GLYPHS.glyphs[ch];
  if (!g) return null;
  const s = size / GLYPHS.unitsPerEm;
  return g.map(contour => {
    const path = makePath(true);
    const n = contour.length;
    for (let i = 0; i < n; i++) {
      const [x, y, on] = contour[i];
      const prev = contour[(i - 1 + n) % n];
      const next = contour[(i + 1) % n];
      if (on) {
        // on-curve point: in tangent from prev off-curve, out tangent to next off-curve
        const si = prev[2] ? [0, 0] : [(x - prev[0]) / 3 * s, -(y - prev[1]) / 3 * s];
        const so = next[2] ? [0, 0] : [(next[0] - x) / 3 * s, -(next[1] - y) / 3 * s];
        path.pts.push({ p: [x * s, -y * s], si, so });
      } else {
        // off-curve point: skip as anchor; it becomes tangent of neighbors (handled above)
      }
    }
    return path;
  });
}

// ---- text layout ----
export function layoutText(content, opts) {
  // opts: {fontSize, leading, tracking, align, measureCtx}
  const { fontSize, leading, tracking, align } = opts;
  const lines = String(content).split('\n');
  const ctx = opts.measureCtx || layoutText._ctx || (layoutText._ctx = document.createElement('canvas').getContext('2d'));
  ctx.font = `${fontSize}px "Noto Sans SC", sans-serif`;
  const laid = lines.map(line => {
    const chars = [...line];
    const widths = chars.map(c => ctx.measureText(c).width + tracking);
    const total = widths.reduce((a, b) => a + b, 0) - (tracking || 0);
    let x = 0;
    if (align === 'center') x = -total / 2;
    else if (align === 'right') x = -total;
    const items = chars.map((c, i) => { const it = { ch: c, x, y: 0, w: widths[i] }; x += widths[i]; return it; });
    return { chars: items, width: total };
  });
  const lineH = leading || fontSize * 1.2;
  const totalH = lineH * lines.length;
  laid.forEach((l, i) => { const y = i * lineH + fontSize * 0.8; l.chars.forEach(c => c.y = y); l.y = i * lineH; });
  return { lines: laid, width: Math.max(...laid.map(l => l.width), 0), height: totalH, fontSize, lineH };
}
export function allChars(content) {
  return [...String(content).split('\n').join('')];
}
