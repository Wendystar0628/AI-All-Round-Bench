// 栅格 → 矢量轮廓追踪（Marching Squares）+ RDP 简化 + 孔洞分类
import { pointInContour } from './path.js';

export function traceImageData(img, threshold = 128) {
  const { data, width, height } = img;
  const alpha = (x, y) => data[(y * width + x) * 4 + 3];
  const segs = [];
  const interp = (x1, y1, v1, x2, y2, v2) => {
    const t = (threshold - v1) / (v2 - v1 || 1e-9);
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
  };
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const v0 = alpha(x, y), v1 = alpha(x + 1, y), v2 = alpha(x + 1, y + 1), v3 = alpha(x, y + 1);
      let idx = 0;
      if (v0 > threshold) idx |= 1;
      if (v1 > threshold) idx |= 2;
      if (v2 > threshold) idx |= 4;
      if (v3 > threshold) idx |= 8;
      if (idx === 0 || idx === 15) continue;
      // 边上的交点：top(0-1) right(1-2) bottom(3-2) left(0-3)
      const top = () => interp(x, y, v0, x + 1, y, v1);
      const right = () => interp(x + 1, y, v1, x + 1, y + 1, v2);
      const bottom = () => interp(x, y + 1, v3, x + 1, y + 1, v2);
      const left = () => interp(x, y, v0, x, y + 1, v3);
      const push = (a, b) => segs.push([a, b]);
      switch (idx) {
        case 1: case 14: push(left(), top()); break;
        case 2: case 13: push(top(), right()); break;
        case 3: case 12: push(left(), right()); break;
        case 4: case 11: push(right(), bottom()); break;
        case 6: case 9: push(top(), bottom()); break;
        case 7: case 8: push(left(), bottom()); break;
        case 5: {
          const center = (v0 + v1 + v2 + v3) / 4;
          if (center > threshold) { push(left(), top()); push(right(), bottom()); }
          else { push(left(), bottom()); push(top(), right()); }
          break;
        }
        case 10: {
          const center = (v0 + v1 + v2 + v3) / 4;
          if (center > threshold) { push(top(), right()); push(left(), bottom()); }
          else { push(left(), top()); push(right(), bottom()); }
          break;
        }
      }
    }
  }
  return stitchSegments(segs);
}

function key(p) { return Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100); }

function stitchSegments(segs) {
  // 建立端点 → 线段索引映射
  const map = new Map();
  segs.forEach((s, i) => {
    for (const p of s) {
      const k = key(p);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(i);
    }
  });
  const used = new Array(segs.length).fill(false);
  const loops = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const loop = [];
    let cur = i;
    let pt = segs[i][0];
    const startKey = key(pt);
    let guard = 0;
    while (cur != null && !used[cur] && guard++ < segs.length + 5) {
      used[cur] = true;
      const s = segs[cur];
      // 确定方向
      let nextPt;
      if (key(s[0]) === key(pt)) { loop.push(s[0]); nextPt = s[1]; }
      else { loop.push(s[1]); nextPt = s[0]; }
      pt = nextPt;
      if (key(pt) === startKey) break;
      const cands = map.get(key(pt)) || [];
      cur = cands.find(j => !used[j]) ?? null;
    }
    if (loop.length > 2) loops.push(loop.map(p => ({ x: p[0], y: p[1] })));
  }
  return loops;
}

export function rdp(points, epsilon = 1.2) {
  if (points.length < 3) return points;
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const A = points[a], B = points[b];
    const dx = B.x - A.x, dy = B.y - A.y;
    const l2 = dx * dx + dy * dy || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const P = points[i];
      let t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > epsilon && idx > 0) {
      keep[idx] = true;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function signedArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

// 追踪 canvas（alpha 通道），返回分类好的轮廓 {points, hole, depth}
export function traceCanvas(canvas, threshold = 128, epsilon = 1.2) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let loops = traceImageData(img, threshold);
  loops = loops.map(l => rdp(l, epsilon)).filter(l => l.length >= 3);
  // 分类孔洞：包含深度为奇数的是孔洞
  const result = loops.map(l => ({ points: l, area: Math.abs(signedArea(l)), depth: 0, hole: false }));
  for (const c of result) {
    const probe = c.points[0];
    let depth = 0;
    for (const o of result) {
      if (o === c) continue;
      if (Math.abs(signedArea(o.points)) < 1e-6) continue;
      if (pointInContour(probe, o.points)) depth++;
    }
    c.depth = depth;
    c.hole = depth % 2 === 1;
  }
  return result;
}

// 将追踪结果转为 Path
export function tracedToPath(traced) {
  return {
    contours: traced.map(c => ({
      closed: true,
      pts: c.points.map(p => ({ x: p.x, y: p.y, in: null, out: null }))
    }))
  };
}
