// 各页自己的背景：底色过渡 + 几层线图。图案由各页画，这里管铺满窗口宽、淡出、慢慢漂移、随指针的视差和离开视口就停。
//
//   page.js（放在 <main> 或任何 position: relative 的区块里，写在内容前面，自动垫到内容后面）
//     backdrop({
//       tone: 'sky',            底色：'sky' 上白下天蓝，'fade' 上天蓝下白，'none' 不要
//       height: '900px',        默认占满所在区块
//       layers: [{
//         art: html`<svg …>`,   这一层的图。SVG 默认铺满，自己写 viewBox 和 preserveAspectRatio
//         depth: 0.4,           随指针移动的幅度，0 不动，1 约 24 像素。远的小、近的大，可以写负数
//         drift: [24, -10, 46], 慢慢来回漂多少像素、单程多少秒。不写不漂
//         fade: 'left',         往哪一边淡出：left right top bottom center（中间留空给表格），可以写多个 'left bottom'
//         className: '…',
//       }],
//     })
//   线图里直接用这些类：bd-line 细线  bd-main 主线  bd-accent 亮线  bd-face 大色面  bd-small 小色块  bd-dot 节点  bd-text 斜体大字
//
//   视差和漂移由 boot() 接好。图案自己要逐帧动（齿轮转、点沿线走）时，在 main.js 里：
//     import { loop } from '../../motion.js';
//     loop(el, (秒) => { … })     在视口里才跑，开了「减少动态效果」时只画第 0 秒
import { attrs, html } from '../core/index.js';
import { parallax } from '../motion.js';

const FADE = { left: 'to right', right: 'to left', top: 'to bottom', bottom: 'to top' };
const mask = (fade) => fade.split(' ').map((f) => (f === 'center' ? 'linear-gradient(to right,#000 0,transparent 26%,transparent 74%,#000 100%)' : `linear-gradient(${FADE[f]},transparent 0,#000 46%)`)).join(',');

export const backdrop = ({ layers = [], tone = 'sky', height, className = '' } = {}) => html`<div class="backdrop is-${tone} ${className}" data-backdrop aria-hidden="true"${attrs({ style: height && `height:${height}` })}>${layers.map((l) => {
  const [dx = 0, dy = 0, sec = 40] = l.drift ?? [];
  const style = [`--depth:${l.depth ?? 0.3}`, l.drift && `--dx:${dx}px;--dy:${dy}px;--sec:${sec}s`, l.fade && `-webkit-mask-image:${mask(l.fade)};mask-image:${mask(l.fade)}`].filter(Boolean).join(';');
  return html`<div class="bd-layer${l.drift ? ' is-drift' : ''} ${l.className ?? ''}" style="${style}"><div>${l.art}</div></div>`;
})}</div>`;

export function wireBackdrops(root = document) {
  for (const el of root.querySelectorAll('[data-backdrop]')) {
    parallax(el);
    new IntersectionObserver(([e]) => el.classList.toggle('is-off', !e.isIntersecting)).observe(el);
  }
}
