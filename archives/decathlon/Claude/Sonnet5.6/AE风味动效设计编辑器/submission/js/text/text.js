// 文字排版（字/词/行单元）、逐笔书写轮廓
import { getTTF, strokeGlyph } from './fonts.js';
import { toRegions, regionContours, strokeRegions, booleanOp, offsetRegions } from '../geom/clip.js';
import { regionsToTriangles } from '../geom/tri.js';
import { polyLength, pointAtLength, bbox } from '../geom/path.js';

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;

const glyphCache = new Map();
// 单字轮廓，相对字符中心，size 像素
export function glyphData(fontName, ch, size) {
  const key = `${fontName}|${ch}|${size}`;
  let g = glyphCache.get(key);
  if (g) return g;
  const fallback = fontName === 'stroke';
  if (fontName === 'stroke') {
    const sg = strokeGlyph(ch);
    if (sg === undefined) return { contours: [], tris: [], advance: size, pending: true };
    if (sg) {
      const contours = sg.strokes.map((s) => ({ pts: s.map((p) => [p[0] * size, p[1] * size]), closed: true }));
      const regions = toRegions(contours, 'nonzero');
      g = { contours: regionContours(regions), regions, tris: regionsToTriangles(regions), advance: size };
    }
  }
  if (!g) {
    const f = getTTF(fallback ? 'sans' : fontName);
    if (!f) return { contours: [], tris: [], advance: size, pending: true };
    const gid = f.glyphId(ch.codePointAt(0));
    const s = size / f.upm;
    const adv = f.advance(gid) * s;
    const raw = f.contours(gid).map((c) => ({ pts: c.map((p) => [p[0] * s - adv / 2, -p[1] * s + size * 0.37]), closed: true }));
    const regions = toRegions(raw, 'nonzero');
    g = { contours: regionContours(regions), regions, tris: regionsToTriangles(regions), advance: adv };
  }
  if (glyphCache.size > 3000) glyphCache.clear();
  glyphCache.set(key, g);
  return g;
}

// 排版：返回单元列表（含中心坐标与词/行序号）
export function layoutText({ text, font, size, lineHeight, align, tracking }) {
  const lines = String(text).split('\n');
  const lh = (size * lineHeight) / 100;
  const tr = (tracking * size) / 1000;
  const units = [];
  let wordIndex = -1, charIndex = 0, pending = false;
  lines.forEach((line, li) => {
    const segs = segmenter ? [...segmenter.segment(line)] : [...line].map((c, i) => ({ segment: c, index: i, isWordLike: true }));
    const wordOf = [];
    for (const s of segs) {
      const isWord = s.segment.trim().length > 0;
      if (isWord) wordIndex++;
      for (const _ of s.segment) wordOf.push(Math.max(0, wordIndex));
    }
    const chars = [...line];
    const glyphs = chars.map((ch) => glyphData(font, ch, size));
    const width = glyphs.reduce((a, g) => a + g.advance, 0) + tr * Math.max(0, chars.length - 1);
    let x = align === 'left' ? 0 : align === 'right' ? -width : -width / 2;
    const cy = (li - (lines.length - 1) / 2) * lh;
    chars.forEach((ch, i) => {
      const g = glyphs[i];
      if (g.pending) pending = true;
      units.push({ ch, glyph: g, cx: x + g.advance / 2, cy, w: g.advance, h: size, line: li, word: wordOf[i] ?? 0, index: ch.trim() ? charIndex++ : Math.max(0, charIndex - 1), blank: !ch.trim() });
      x += g.advance + tr;
    });
  });
  const chars = charIndex, words = wordIndex + 1;
  return { units, chars, words, lines: lines.length, pending };
}

// 文字动画器：单元 i（共 n）的选中权重
export function selectorWeight(i, n, { start, end, offset, smoothness, shape }) {
  if (n <= 0) return 0;
  let s = (Math.min(start, end) + offset) / 100, e = (Math.max(start, end) + offset) / 100;
  const u0 = i / n, u1 = (i + 1) / n, mid = (u0 + u1) / 2;
  const sm = Math.max(0, smoothness) / 100;
  let w = Math.max(0, Math.min(u1, e) - Math.max(u0, s)) / (u1 - u0);
  if (sm > 0) {
    // 软边：按单元中心到选区的距离平滑过渡
    const soft = sm * Math.max(1 / n, 0.25);
    const k = (v) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
    const ws = s <= 0 ? 1 : k((mid - s) / soft + 0.5);
    const we = e >= 1 ? 1 : k((e - mid) / soft + 0.5);
    w = e - s <= 1e-6 ? 0 : ws * we;
  }
  if (shape === 'ramp') w *= Math.max(0, Math.min(1, (mid - s) / Math.max(1e-4, e - s)));
  return Math.max(0, Math.min(1, w));
}

// 文字整体轮廓（用于转换为几何）
export function textContours(params) {
  const lay = layoutText(params);
  const out = [];
  for (const u of lay.units) for (const c of u.glyph.contours) out.push({ pts: c.pts.map((p) => [p[0] + u.cx, p[1] + u.cy]), closed: true });
  return { contours: out, pending: lay.pending };
}

// ---------- 逐笔书写 ----------
export function writingPlan(chars, size) {
  // 多字并排，返回按笔画顺序的计划
  const list = [...chars].filter((c) => c.trim());
  const strokes = [];
  let pending = false;
  const gap = size * 1.02;
  list.forEach((ch, ci) => {
    const ox = (ci - (list.length - 1) / 2) * gap;
    const sg = strokeGlyph(ch);
    if (sg === undefined) { pending = true; return; }
    if (sg) {
      sg.strokes.forEach((s, i) => strokes.push({
        outline: s.map((p) => [p[0] * size + ox, p[1] * size]),
        median: sg.medians[i].map((p) => [p[0] * size + ox, p[1] * size]),
      }));
    } else {
      // 无笔画数据：按轮廓整体横扫显现
      const g = glyphData('sans', ch, size);
      const b = bbox(g.contours.length ? g.contours : [{ pts: [[0, 0]] }]);
      strokes.push({ sweep: g.contours.map((c) => ({ pts: c.pts.map((p) => [p[0] + ox, p[1]]), closed: true })), median: [[b.x0 + ox, b.cy], [b.x1 + ox, b.cy]], box: { ...b, x0: b.x0 + ox } });
    }
  });
  let total = 0;
  const pause = size * 0.12;
  for (const s of strokes) {
    s.len = polyLength({ pts: s.median, closed: false }) + size * 0.06;
    s.start = total;
    total += s.len + pause;
  }
  return { strokes, total: Math.max(1e-6, total - pause), pending };
}
export function writingTip(plan, progress) {
  if (!plan.strokes.length) return { pos: [0, 0], drawing: 0, stroke: 0 };
  const at = Math.max(0, Math.min(1, progress)) * plan.total;
  let k = 0;
  while (k + 1 < plan.strokes.length && plan.strokes[k + 1].start <= at) k++;
  const s = plan.strokes[k];
  const local = at - s.start;
  const c = { pts: s.median, closed: false };
  const p = pointAtLength(c, Math.min(local, polyLength(c))).p;
  const drawing = progress > 0 && progress < 1 && local <= s.len ? 1 : 0;
  return { pos: p, drawing, stroke: k };
}
const writeCache = new Map();
// 返回已书写部分的轮廓
export function writtenContours(chars, size, progress) {
  const key = `${chars}|${size}|${Math.round(progress * 20000)}`;
  let hit = writeCache.get(key);
  if (hit) return hit;
  const plan = writingPlan(chars, size);
  const at = Math.max(0, Math.min(1, progress)) * plan.total;
  const parts = [];
  const radius = size * 0.13;
  for (const s of plan.strokes) {
    if (at <= s.start) break;
    const done = at - s.start >= s.len - 1e-6;
    const outline = s.outline ? [{ pts: s.outline, closed: true }] : s.sweep;
    if (done) { parts.push(...outline); continue; }
    const local = at - s.start;
    if (s.box) {
      const x = s.box.x0 + (s.box.w * local) / s.len;
      const rect = [{ pts: [[s.box.x0 - 10, -size], [x, -size], [x, size], [s.box.x0 - 10, size]], closed: true }];
      parts.push(...regionContours(booleanOp(outline, rect, 'intersection', 'nonzero', 'nonzero')));
      continue;
    }
    // 沿中线前缀加宽后与该笔轮廓求交
    const med = [];
    const a = s.median[0], b = s.median[1] || s.median[0];
    const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    med.push([a[0] - ((b[0] - a[0]) / dl) * size * 0.06, a[1] - ((b[1] - a[1]) / dl) * size * 0.06]);
    let acc = 0;
    for (let i = 0; i + 1 < s.median.length; i++) {
      const p = s.median[i], q = s.median[i + 1];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      med.push(p);
      if (acc + d >= local) {
        const t = d ? (local - acc) / d : 0;
        med.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        break;
      }
      acc += d;
      if (i + 2 === s.median.length) med.push(q);
    }
    const band = regionContours(strokeRegions([{ pts: med, closed: false }], radius, 'round', 'round'));
    parts.push(...regionContours(booleanOp(outline, band, 'intersection', 'nonzero', 'nonzero')));
  }
  const regions = parts.length ? toRegions(parts, 'nonzero') : [];
  hit = { contours: regionContours(regions), regions, pending: plan.pending, plan };
  if (!plan.pending) {
    if (writeCache.size > 400) writeCache.delete(writeCache.keys().next().value);
    writeCache.set(key, hit);
  }
  return hit;
}
export { offsetRegions };
