// 画 SVG 和排动作用的小函数，浏览器里用
import { reduced } from '../../../motion.js';

export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const out = (x) => 1 - (1 - x) ** 3;
export const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
export const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
/** t 从 a 到 b 时由 0 走到 1 */
export const ramp = (t, a, b, f = out) => f(clamp((t - a) / (b - a)));

export function set(node, values) {
  for (const k in values) if (node.getAttribute(k) !== values[k]) node.setAttribute(k, values[k]);
  return node;
}
export const g = (name, inner = '', more = '') => `<g data-n="${name}" ${more}>${inner}</g>`;
export const rect = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
export const song = (s, x, y, size, { w = 800, c = '#16223a', a = 'start', more = '' } = {}) => `<text x="${x}" y="${y}" font-family="Bodoni,Song,'Source Han Serif SC','Noto Serif SC',SimSun,serif" font-size="${size}" font-weight="${w}" fill="${c}" text-anchor="${a}" ${more}>${s}</text>`;

const NS = 'http://www.w3.org/2000/svg';
/** 一层 SVG。node.$('名字') 取 data-n 写了名字的元素，node.$$ 取全部同名的 */
export function layer(parent, box, inner = '', cls = 'art') {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('class', cls);
  node.setAttribute('viewBox', box);
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = inner;
  parent.append(node);
  return Object.assign(node, { $: (k) => node.querySelector(`[data-n="${k}"]`), $$: (k) => [...node.querySelectorAll(`[data-n="${k}"]`)] });
}

/**
 * 逐帧调用 render(t, dt)，t 从第一次进入视口算起，单位秒。离开视口就停，回来接着走。
 * 系统开了「减少动态效果」时只画 render(still, 0)，操作以后调 again() 重画；用户自己点了播放就 go(true)，照常逐帧走。
 */
export function play(root, render, { still = 60 } = {}) {
  const calm = reduced();
  let t = calm ? still : 0, last = 0, id = 0, seen = false, on = !calm;
  const step = (now) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    t += dt;
    render(t, dt);
    id = seen && on ? requestAnimationFrame(step) : 0;
  };
  const wake = () => ((last = 0), seen && on && !id && (id = requestAnimationFrame(step)));
  if (calm) render(t, 0);
  new IntersectionObserver(([e]) => ((seen = e.isIntersecting), wake())).observe(root);
  return { calm, again: () => !on && render(t, 0), go: (v) => calm && ((on = v), wake()) };
}
/** 一张按清晰度取好像素的画布。size 变了会调 draw。返回 { g, w, h, k }，画之前已经把一个单位换算成 k 个像素 */
export function sheet(canvas, onSize) {
  const g = canvas.getContext('2d'), own = { g, w: 0, h: 0, dpr: 1 };
  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || (w === own.w && h === own.h)) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.5e6 / (w * h)));
    Object.assign(own, { w, h, dpr });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    onSize?.(own);
  }).observe(canvas);
  return own;
}
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
