// 3D 舞台的 HTML，在 page.js、view.js 里用（Node 里运行）。用法见 README.md「3D 舞台」。
//
//   stageBox({ frame: [1360, 820], still, phone: { frame: [390, 420], still }, inside: [mark(…), …] })
//     frame  构图的画幅。画布可以比它大（满屏宽），画幅始终完整露出；标注的坐标、镜头的取景都按画幅
//     origin 画幅放在画布的哪里，默认 [.5, .5] 正中
//     still  { src, box: [x, y, w, h], points: { 标注: [x, y] } }，由 scripts/still.mjs 生成的 still.json 直接传进来
//   mark('输入轴', { id: 'input', x: 120, y: 80, side: 'right' })
//     一个标注。x、y 是文字在画幅里的位置，side 是引线从哪一侧接出，不写自动取近的一侧。引线的另一端由模型里的 s.point(id, …) 给出
import { attrs, html } from '../core/index.js';

export const mark = (text, { id, x, y, px, py, side, className } = {}) =>
  html`<span class="mark${className && ` ${className}`}" data-mark="${id}"${attrs({ 'data-side': side })} style="--x:${x};--y:${y}${px != null && `;--px:${px};--py:${py}`}">${text}</span>`;

const place = ([x, y, w, h]) => `--sx:${x};--sy:${y};--sw:${w};--sh:${h}`;

export function stageBox({ frame, still, phone, origin = [0.5, 0.5], inside, className, label, attr = {} }) {
  const small = phone?.still;
  const dots = still?.points ?? {};
  const vars = [`--fw0:${frame[0]};--fh0:${frame[1]};--ox0:${origin[0]};--oy0:${origin[1]}`, phone && `--fw1:${phone.frame[0]};--fh1:${phone.frame[1]};--ox1:${phone.origin?.[0] ?? 0.5};--oy1:${phone.origin?.[1] ?? 0.5}`];
  const pic = (s, cls) => s && html`<img class="stage-still${cls}" src="${s.src}" style="${place(s.box)}" alt="" decoding="async"${attrs({ fetchpriority: cls === ' is-phone' ? null : 'high', loading: small ? 'lazy' : null })}>`;
  return html`<div class="stage${className && ` ${className}`}${phone && ' has-phone'}${small && ' has-small'}" data-stage${attrs({ role: label && 'img', 'aria-label': label, ...attr })} style="${vars.filter(Boolean).join(';')}">
  <div class="stage-frame">${pic(still, small ? ' is-wide' : '')}${pic(small, ' is-phone')}<svg class="stage-leads" viewBox="0 0 ${frame[0]} ${frame[1]}" aria-hidden="true">${Object.entries(dots).map(([id, [x, y]]) => html`<g data-lead="${id}" data-at="${x} ${y}"><path/><circle cx="${x}" cy="${y}" r="4"/></g>`)}</svg>${inside}</div>
</div>`;
}
