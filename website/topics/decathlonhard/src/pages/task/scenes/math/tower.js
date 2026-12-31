// 依赖塔：每一块是一个已证的命题，压在它依赖的几块上面，最上面是待证命题。块的位置和依赖关系每次都一样，不对应任何真实命题
import { rng } from '../draw.js';

export const TOWER = { cx: 770, base: 868, step: 56, h: 32 };
const COUNT = [25, 20, 15, 12, 9, 7, 6, 5, 4, 4, 3, 2, 2];
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const RAMP = ['#4a83ea', '#2f9de8', '#12b7c9', '#7f78e6', '#b277dd', '#ea82ab'].map(hex);
/** 从底到顶的颜色，k 从 0 到 1；dark 往深蓝压 */
export const tone = (k, dark = 0) => {
  const v = Math.min(0.9999, Math.max(0, k)) * (RAMP.length - 1), i = Math.floor(v);
  return `rgb(${RAMP[i].map((a, j) => Math.round((a + (RAMP[i + 1][j] - a) * (v - i)) * (1 - dark) + [22, 40, 110][j] * dark))})`;
};

export const { bricks, links } = (() => {
  const rand = rng(26), { cx, base, step, h } = TOWER, rows = COUNT.map((n, l) => {
    const widths = Array.from({ length: n }, () => 36 + Math.round(rand() * 22)), gap = 9;
    let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (n - 1)) / 2;
    return widths.map((w) => { const b = { l, x, y: base - l * step, w, h, deps: [], up: [] }; x += w + gap; return b; });
  });
  rows.push([{ l: COUNT.length, x: cx - 104, y: base - COUNT.length * step - 34, w: 208, h: 66, deps: [], up: [], goal: true }]);
  const mid = (b) => b.x + b.w / 2, join = (b, a) => b.deps.includes(a) || (b.deps.push(a), a.up.push(b));
  rows.forEach((row, l) => l && row.forEach((b, i) => {
    const near = (r) => [...rows[r]].sort((p, q) => Math.abs(mid(p) - mid(b)) - Math.abs(mid(q) - mid(b)));
    const at = cx + (mid(b) - cx) * ((rows[l - 1].at(-1).x - rows[l - 1][0].x) / Math.max(60, row.at(-1).x - row[0].x || 60));
    const down = [...rows[l - 1]].sort((p, q) => Math.abs(mid(p) - at) - Math.abs(mid(q) - at));
    down.slice(0, 2 + (rand() < 0.45)).forEach((a) => join(b, a));
    if (l > 1 && rand() < 0.4) join(b, near(l - 2)[Math.floor(rand() * 3)]);
    if (l > 2 && rand() < 0.25) join(b, near(l - 3)[Math.floor(rand() * 4)]);
  }));
  // 每一块都有人用到
  rows.forEach((row, l) => l < rows.length - 1 && row.forEach((a) => a.up.length || join([...rows[l + 1]].sort((p, q) => Math.abs(mid(p) - mid(a)) - Math.abs(mid(q) - mid(a)))[0], a)));
  const bricks = rows.flat(), links = [];
  bricks.forEach((b, i) => (b.id = i));
  for (const b of bricks) b.deps.forEach((a, j) => {
    const n = b.goal ? 12 : 4;
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, x1 = b.x + b.w * (0.12 + (0.76 * (j + u)) / b.deps.length), x2 = a.x + a.w * (0.14 + 0.72 * ((u * 1.7 + j * 0.31 + b.id * 0.37) % 1)); links.push({ b, a, x1, y1: b.y + b.h, x2, y2: a.y }); }
  });
  return { bricks, links };
})();
export const goal = bricks.at(-1);
/** 它直接和间接依赖的全部 */
export function under(b) {
  const seen = new Set(), go = (q) => q.deps.forEach((a) => seen.has(a) || (seen.add(a), go(a)));
  go(b);
  return seen;
}
