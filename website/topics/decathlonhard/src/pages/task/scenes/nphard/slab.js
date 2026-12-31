// 厚板切出来的衬底：平面、四周的斜切面、投在背景上的影子。points 顺时针，第一个点是左上角
import { blend, clamp } from '../../../../stage/math.js';

const d = (p) => `M${p.map((v) => `${v[0].toFixed(1)} ${v[1].toFixed(1)}`).join('L')}Z`;
function inner(p, w) {
  const n = p.length, side = p.map((a, i) => {
    const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  return p.map((v, i) => {
    const a = side[(i + n - 1) % n], b = side[i], k = w / Math.max(0.45, 1 + a[0] * b[0] + a[1] * b[1]);
    return [v[0] + (a[0] + b[0]) * k, v[1] + (a[1] + b[1]) * k];
  });
}
export function slab(points, { face = '#f8faff', light = '#ffffff', dark = '#c3d3f2', shade = '#24488a', edge = 13 } = {}) {
  const rim = inner(points, edge), n = points.length;
  return `<path d="${d(points)}" transform="translate(9 18)" fill="${shade}" opacity=".16"/><path d="${d(points)}" fill="${face}"/>${points.map((a, i) => {
    const j = (i + 1) % n, b = points[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lit = clamp((((b[0] - a[0]) * 0.86 - (b[1] - a[1]) * 0.5) / l + 1) / 2);
    return `<path d="${d([a, b, rim[j], rim[i]])}" fill="${blend(light, dark, lit < 0.5 ? 1 - lit * 1.6 : 0.2 - (lit - 0.5) * 0.4)}"/>`;
  }).join('')}`;
}
