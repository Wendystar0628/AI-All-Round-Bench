// 走线字：每个笔画是一条中心折线，由 n 股平行细线组成，转角同电路走线一样折过去；
// 笔画交叠时，后写的在上，先写的在下面断开，留出一线余隙，像丝线上下穿压。
// 字框 0–100，y 向下。

const G = {
  严: { n: 5, p: 2.5, s: [
    [[39, 14], [39, 50]],
    [[61, 14], [61, 50]],
    [[15, 24], [28, 43]],
    [[85, 24], [72, 43]],
    [[10, 14], [90, 14]],
    [[93, 54], [21, 54], [21, 76], [5, 95]],
  ] },
  丝: { n: 5, p: 2.5, s: [
    [[30, 5], [8, 33], [31, 33]],
    [[44, 20], [8, 66], [45, 66]],
    [[80, 5], [58, 33], [81, 33]],
    [[94, 20], [58, 66], [95, 66]],
    [[3, 90], [97, 90]],
  ] },
  合: { n: 5, p: 2.5, s: [
    [[4, 46], [50, 5], [96, 46]],
    [[31, 45], [69, 45]],
    [[22, 62], [78, 62], [78, 93], [22, 93], 'z'],
  ] },
  缝: { n: 3, p: 2.5, s: [
    [[18, 5], [4, 28], [17, 28]],
    [[28, 17], [4, 54], [28, 54]],
    [[3, 80], [28, 69]],
    [[56, 13], [82, 13], [48, 43]],
    [[60, 4], [46, 22]],
    [[56, 23], [92, 42]],
    [[52, 51], [84, 51]],
    [[52, 61], [84, 61]],
    [[48, 71], [88, 71]],
    [[68, 44], [68, 82]],
    [[36, 9], [43, 19]],
    [[33, 35], [42, 35], [42, 78], [33, 89]],
    [[42, 81], [54, 91], [97, 91]],
  ] },
  剖: { n: 4, p: 2.5, s: [
    [[31, 4], [31, 17]],
    [[7, 18], [56, 18]],
    [[18, 26], [23, 40]],
    [[45, 26], [40, 40]],
    [[3, 45], [60, 45]],
    [[14, 60], [49, 60], [49, 92], [14, 92], 'z'],
    [[72, 16], [72, 68]],
    [[92, 4], [92, 93], [80, 84]],
  ] },
  城: { n: 4, p: 2.4, s: [
    [[18, 8], [18, 74]],
    [[3, 34], [32, 34]],
    [[2, 82], [33, 70]],
    [[96, 27], [42, 27], [42, 62], [32, 93]],
    [[42, 48], [60, 48], [60, 78], [50, 72]],
    [[69, 5], [71, 52], [90, 92], [96, 76]],
    [[91, 42], [56, 94]],
    [[80, 7], [90, 17]],
  ] },
  众: { n: 5, p: 2.5, s: [
    [[26, 43], [50, 5], [74, 43]],
    [[3, 95], [26, 52], [47, 95]],
    [[53, 95], [74, 52], [97, 95]],
  ] },
  连: { n: 4, p: 2.5, s: [
    [[44, 15], [92, 15]],
    [[64, 4], [47, 37], [90, 37]],
    [[70, 27], [70, 82]],
    [[38, 58], [97, 58]],
    [[11, 8], [22, 21]],
    [[4, 39], [22, 39], [22, 74], [5, 92]],
    [[20, 78], [36, 92], [98, 92]],
  ] },
  二: { n: 5, p: 2.5, s: [[[17, 26], [83, 26]], [[4, 80], [96, 80]]] },
  何: { n: 4, p: 2.5, s: [
    [[28, 5], [5, 44]],
    [[19, 27], [19, 95]],
    [[32, 17], [97, 17]],
    [[41, 39], [64, 39], [64, 66], [41, 66], 'z'],
    [[84, 17], [84, 93], [70, 84]],
  ] },
  以: { n: 5, p: 2.5, s: [
    [[14, 12], [14, 76], [38, 58]],
    [[36, 18], [47, 38]],
    [[76, 8], [72, 48], [36, 94]],
    [[68, 56], [96, 93]],
  ] },
  为: { n: 5, p: 2.5, s: [
    [[22, 8], [34, 24]],
    [[52, 6], [46, 44], [7, 94]],
    [[8, 36], [90, 36], [86, 90], [68, 82]],
    [[54, 52], [66, 68]],
  ] },
  一: { n: 5, p: 2.5, s: [[[4, 50], [96, 50]]] },
  芯: { n: 5, p: 2.5, s: [
    [[32, 6], [32, 36]],
    [[68, 6], [68, 36]],
    [[6, 21], [94, 21]],
    [[16, 54], [7, 82]],
    [[32, 48], [32, 91], [74, 91], [74, 72]],
    [[47, 44], [56, 62]],
    [[80, 48], [93, 72]],
  ] },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const norm = a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };

/** 折线的平行偏移，转角按斜接处理 */
export function offsetLine(pts, d, closed = false) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
    const b = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    const d0 = a ? norm(sub(p, a)) : null, d1 = b ? norm(sub(b, p)) : null;
    const n0 = d0 && [-d0[1], d0[0]], n1 = d1 && [-d1[1], d1[0]];
    if (n0 && n1) {
      const m = norm([n0[0] + n1[0], n0[1] + n1[1]]);
      const k = d / Math.max(0.25, m[0] * n0[0] + m[1] * n0[1]);
      out.push([p[0] + m[0] * k, p[1] + m[1] * k]);
    } else { const q = n0 || n1; out.push([p[0] + q[0] * d, p[1] + q[1] * d]); }
  }
  if (closed) out.push(out[0].slice());
  return out;
}

function distToBand(pt, pts, closed) {
  // 到折线的垂距（端头平切：超出端点即算在外）
  let best = 1e9; const n = pts.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], ab = sub(b, a), l = Math.hypot(ab[0], ab[1]);
    const t = ((pt[0] - a[0]) * ab[0] + (pt[1] - a[1]) * ab[1]) / l;
    const v = Math.abs((pt[0] - a[0]) * ab[1] - (pt[1] - a[1]) * ab[0]) / l;
    const e0 = (i > 0 || closed) ? 4 : 0, e1 = (i < m - 1 || closed) ? 4 : 0;
    if (t >= -e0 && t <= l + e1) best = Math.min(best, v);
  }
  return best;
}

const cache = new Map();
/** 取一个字的全部细线：[{pts:[[x,y]...], stroke, lane, lanes}]，坐标 0–100 */
export function glyphLines(ch, opt = {}) {
  const key = ch + JSON.stringify(opt); if (cache.has(key)) return cache.get(key);
  const g = G[ch]; const n = opt.n || g.n, p = opt.p || g.p, gap = opt.gap ?? 1.7;
  const strokes = g.s.map((s0, i0) => { const s = opt.ext?.[i0] || s0; const closed = s[s.length - 1] === 'z'; return { pts: closed ? s.slice(0, -1) : s, closed }; });
  const half = ((n - 1) / 2) * p, out = [];
  strokes.forEach((s, si) => {
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * p;
      const L = offsetLine(s.pts, off, s.closed);
      // 密采样后按上层笔画裁断
      const over = strokes.slice(si + 1);
      let run = [], runs = []; const step = 0.2;
      const inside = q => over.some(o => distToBand(q, o.pts, o.closed) < half + gap);
      let prevIn = inside(L[0]); if (!prevIn) run.push(L[0]);
      for (let i = 0; i < L.length - 1; i++) {
        const a = L[i], b = L[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(l / step));
        let prev = a;
        for (let j = 1; j <= m; j++) {
          const q = [a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m], ins = inside(q);
          if (ins !== prevIn) {
            let lo = prev, hi = q; for (let z = 0; z < 8; z++) { const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; if (inside(mid) === prevIn) lo = mid; else hi = mid; }
            if (!prevIn) { run.push(hi); runs.push(run); run = []; } else run = [hi];
            prevIn = ins;
          }
          prev = q;
        }
        if (!prevIn && i < L.length - 1) run.push(b);
      }
      if (run.length > 1) runs.push(run);
      for (const r of runs) {
        let len = 0; for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
        if (len > 1.2) out.push({ pts: r, stroke: si, lane: k, lanes: n, strokes: strokes.length });
      }
    }
  });
  cache.set(key, out); return out;
}

export const GLYPHS = Object.keys(G);
export const glyphStrokes = ch => G[ch];

/** 画到 2D 画布（用于制作投影用的字形遮罩） */
export function drawGlyph(ctx, ch, x, y, size, { width = 1.15, solid = false, color = '#fff', n, p } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 100, size / 100);
  ctx.strokeStyle = color; ctx.lineJoin = 'miter'; ctx.miterLimit = 8; ctx.lineCap = 'butt';
  if (solid) {
    const g = G[ch]; ctx.lineWidth = (g.n - 1) * g.p + 1.6;
    for (const s of g.s) { const z = s[s.length - 1] === 'z', q = z ? s.slice(0, -1) : s; ctx.beginPath(); q.forEach((v, i) => i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1])); if (z) ctx.closePath(); ctx.stroke(); }
  } else {
    ctx.lineWidth = width;
    for (const l of glyphLines(ch, n ? { n, p } : {})) { ctx.beginPath(); l.pts.forEach((v, i) => i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1])); ctx.stroke(); }
  }
  ctx.restore();
}
