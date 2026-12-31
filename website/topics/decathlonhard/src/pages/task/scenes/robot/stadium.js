// 赛场的背景：看台、顶棚、灯架、草地。看台的每一排都按同一个视平线展开，越靠两边离得越近、越大
import { html, raw } from '../../../../core/index.js';

const EYE = 474, X0 = -620, X1 = 2060, bend = (x) => 1 + 0.52 * ((x - 720) / 900) ** 2;
const f1 = (v) => +v.toFixed(1);
/** 高出视平线 h 的一条横线 */
const row = (h, step = 60) => {
  let d = '';
  for (let x = X0; x <= X1; x += step) d += `${d ? 'L' : 'M'}${x} ${f1(EYE - h * bend(x))}`;
  return d;
};
const band = (a, b) => `${row(a)}${row(b).replace('M', 'L').split('L').filter(Boolean).reverse().map((p) => `L${p.trim()}`).join('')}Z`;
const aisles = Array.from({ length: 23 }, (_, i) => {
  const a = (i - 11) / 11;
  return 720 + 1340 * a * (0.72 + 0.28 * a * a);
});
const up = (x, a, b) => `M${f1(x)} ${f1(EYE - a * bend(x))}L${f1(x)} ${f1(EYE - b * bend(x))}`;

const tier = (from, to, n) => Array.from({ length: n }, (_, i) => html`<path class="rb-row${i % 5 === 2 && ' is-deep'}" d="${row(from + ((to - from) * (i + 0.5)) / n)}"/>`);
const lamps = (x) => {
  const y = EYE - 268 * bend(x), k = bend(x) * 0.7;
  const dots = Array.from({ length: 15 }, (_, i) => `<circle cx="${(i % 5) * 15 - 30}" cy="${Math.floor(i / 5) * 15 - 58}" r="5"/>`).join('');
  return html`<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(k * 100) / 100})"><path class="rb-mast" d="M-8 46L-4-20M8 46L4-20M-8 46L4-20M8 46L-4-20"/><rect class="rb-lamp" x="-41" y="-70" width="82" height="52" rx="2"/><g class="rb-bulb">${raw(dots)}</g></g>`;
};
const flags = Array.from({ length: 34 }, (_, i) => {
  const x = X0 + 40 + i * 79, y = EYE - 262 * bend(x);
  return `<path d="M${f1(x)} ${f1(y)}v-26"/><path class="rb-flag" style="--i:${i % 7}" d="M${f1(x)} ${f1(y - 26)}l17 5-17 6z"/>`;
}).join('');

export const stadium = (H) => html`<svg class="art rb-sky" viewBox="0 0 1440 ${H}" aria-hidden="true">
  <g class="rb-far">
    <path class="rb-cloud" d="M-120 214q8-34 48-30q18-40 66-30q44-26 76 12q46-10 56 28q34 0 38 24zM980 150q6-24 36-22q14-28 48-20q34-18 56 10q34-8 42 20q26 0 28 16zM1560 236q8-30 44-26q18-32 58-24q40-20 66 14q38-8 46 24z"/>
  </g>
  <g class="rb-mid">
    <path class="rb-roof" d="${band(232, 262)}"/>
    <path class="rb-truss" d="${aisles.map((x, i) => up(x, 206, 232) + (i ? `M${f1(aisles[i - 1])} ${f1(EYE - 232 * bend(aisles[i - 1]))}L${f1((x + aisles[i - 1]) / 2)} ${f1(EYE - 262 * bend((x + aisles[i - 1]) / 2))}L${f1(x)} ${f1(EYE - 232 * bend(x))}` : '')).join('')}"/>
    <path class="rb-shade" d="${band(192, 232)}"/>
    <path class="rb-tier" d="${band(92, 192)}"/>${tier(94, 190, 11)}
    <path class="rb-ring" d="${band(78, 92)}"/>
    <path class="rb-tier" d="${band(-22, 78)}"/>${tier(-20, 76, 11)}
    <path class="rb-aisle" d="${aisles.map((x) => up(x, -22, 78) + up(x, 92, 192)).join('')}"/>
    <path class="rb-ring" d="${band(-34, -22)}"/>
    <g class="rb-flags">${raw(flags)}</g>
    ${[-260, 560, 890, 1700].map(lamps)}
  </g>
  <g class="rb-near">
    <path class="rb-grass" d="${row(-34)}L${X1} ${H}L${X0} ${H}Z"/>
    <path class="rb-mow" d="${Array.from({ length: 9 }, (_, i) => band(-46 - i * i * 5 - i * 14, -52 - i * i * 6 - i * 17)).join('')}"/>
    <path class="rb-lane" d="${[-62, -70, -79].map((h) => row(h)).join('')}"/>
  </g>
</svg>`;

/** 场边的围挡，压在画面最前面，文字和操作都写在上面 */
export const boards = (H) => {
  const top = (x) => 748 - 26 * (1 - ((x - 720) / 720) ** 2), edge = [];
  for (let x = X0; x <= X1; x += 60) edge.push(`${x} ${f1(Math.min(900, top(x)))}`);
  const seams = [-240, 40, 500, 940, 1400, 1680].map((x) => `M${x} ${f1(top(x) + 16)}L${f1(720 + (x - 720) * 1.05)} ${H}`).join('');
  const line = (dy) => `M${edge.map((p) => { const [x, y] = p.split(' ').map(Number); return `${x} ${f1(y + dy)}`; }).join('L')}`;
  return html`<svg class="art rb-boards" viewBox="0 0 1440 ${H}" aria-hidden="true">
  <path class="rb-cast" d="${line(-10)}L${X1} ${H}L${X0} ${H}Z"/><path class="rb-face" d="${line(0)}L${X1} ${H}L${X0} ${H}Z"/>
  <path class="rb-seam" d="${seams}"/><path class="rb-tape" d="${line(23)}"/><path class="rb-rail" d="${line(4)}"/><path class="rb-shine" d="${line(1.5)}"/>
</svg>`;
};
