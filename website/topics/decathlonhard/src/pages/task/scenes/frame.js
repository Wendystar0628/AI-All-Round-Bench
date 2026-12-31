// 后五题场景的画面坐标：桌面按 1440 宽排版，元素写 x、y、w，--u 是一个单位的长度，见 frame.css。1080 以下上下排，坐标失效。
// 在 Node 和浏览器里都能用，不引 CSS，不碰 document。
import { attrs, fmtMinutes, html, lang, pick, t } from '../../../core/index.js';
import { engrave, tag } from '../../../ui/index.js';

/** <div${pin(72, 40, 400, { d: 0.6 })}>：左上角在 (72, 40)，宽 400，第 0.6 秒浮现。cls 是类名 */
export const pin = (x, y, w, { cls = '', d } = {}) => attrs({ class: `pin${d == null ? '' : ' in'} ${cls}`.trim(), style: `--x:${x};--y:${y}${w ? `;--w:${w}` : ''}${d == null ? '' : `;--d:${d}`}` });

/** 题号和英文领域名，斜体 */
export const number = (data, task) => html`<p class="s-no">${lang === 'en' && t('task.scene.no')}<b>${data.tasks.indexOf(task) + 1}</b>${lang !== 'en' && task.area.en}</p>`;

const ems = (s) => [...s].reduce((w, c) => w + (c > '\u2e7f' ? 1 : 0.6), 0);
/** 雕版题名。parts 是分好截的题名：桌面上排一行，要分行就给 .s-title-part 写 display: block；窄屏一截一行 */
export const title = (task, parts = [pick(task.area)]) => html`<h1 class="s-title"${attrs({ 'data-relay-target': true, style: `--fit:${Math.max(...parts.map(ems)).toFixed(2)}` })}>${parts.map((s, i) => html`${i > 0 && lang === 'en' && ' '}<span class="s-title-part">${engrave(s)}</span>`)}</h1>`;

/** 限时，数字用斜体大字 */
export const limit = (task) => {
  const [, n, unit] = /^(\S+)\s*(.*)$/.exec(fmtMinutes(task.minutes)) ?? [];
  return html`<p class="s-limit">${t('task.time')}<b>${n}</b>${unit}</p>`;
};

/** 一条难点 */
export const hard = (x) => html`<h3 class="s-term">${tag(t('task.scene.hard'), 'navy')}${x.term}</h3><p class="s-text">${x.text}</p>`;
export const sketch = () => tag(t('task.scene.sketch'));

/** 分段按钮。list 是 [[值, 文字], …]，在 live.js 里用 wireSeg 接 */
export const seg = (name, label, list, value) => html`<div class="seg" role="group" aria-label="${label}" data-seg="${name}">${list.map(([v, text]) => html`<button type="button" data-value="${v}" aria-pressed="${String(v === value)}">${text}</button>`)}</div>`;
export function wireSeg(root, name, fn) {
  const box = root.querySelector(`[data-seg="${name}"]`);
  const set = (v) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v)));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && b.getAttribute('aria-pressed') !== 'true') (set(b.dataset.value), fn(b.dataset.value));
  });
  return set;
}
