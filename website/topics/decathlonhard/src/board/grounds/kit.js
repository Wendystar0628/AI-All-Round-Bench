// 十个领域和总榜的线图，从影片的背景图案搬来。每个文件画一套，画布 1920×1080，浏览器里才画。
//
//   ground(el, 'robot', { view: '900 300 900 560' })    在 el 里铺一张，进入视口才画、才动，离开就停
//
// 一套图案：export default (kit, layer, { c }) => ({ render(at) })
//   layer 是外框，c 是颜色：line 细线、main 主线、accent 强调线、face 大面、small 小块、dot 节点、base 底色
//   at 是累计的秒数。同一个 at 总是同一画面
import { loop, onEnter } from '../../motion.js';

const NS = 'http://www.w3.org/2000/svg';
const art = import.meta.glob(['./*.js', '!./kit.js'], { import: 'default' });
const COLORS = { base: '#f3f7fd', line: '#b9c9e6', main: '#97aedb', accent: '#7aa7ec', face: '#e3ecfa', small: '#d3e1f8', dot: '#6f9be3' };

let view = '0 0 1920 1080';
export function layer(parent, inner = '') {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', view);
  node.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  node.innerHTML = inner;
  parent.append(node);
  return Object.assign(node, { $: (k) => node.querySelector(`[data-n="${k}"]`), $$: (k) => [...node.querySelectorAll(`[data-n="${k}"]`)] });
}
export const line = (x1, y1, x2, y2, c, w = 1.5, more = '') => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}" fill="none" ${more}/>`;
export const g = (name, inner, more = '') => `<g data-n="${name}" ${more}>${inner}</g>`;
export const wave = (at, period, phase = 0) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (at / period + phase));
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
// 影片里用遮罩收淡，网页上由外框的 CSS 收
export const fade = (node) => node;
export const CORNER = '';

/** 图案要到附近才载入。step 是每秒走多少背景秒，影片的节奏是 1 */
export function ground(el, name, { view: box, colors, step = 1.6, from = 20 } = {}) {
  onEnter(el, async () => {
    const make = await art[`./${name}.js`]();
    view = box ?? '0 0 1920 1080';
    const live = make({ layer, line, g }, el, { c: { ...COLORS, ...colors } });
    let last = -1;
    loop(el, (t) => {
      if (t && t - last < 0.03) return; // 三十帧够用
      last = t;
      live.render?.(from + t * step);
    });
    live.render?.(from);
    el.classList.add('is-drawn');
  });
}
