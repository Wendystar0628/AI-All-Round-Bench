// 空间推理。一间环形的展厅，墙上挂着题面公开的 60 张图片，站在圆心往外看。只用图片，不用三维模型。坐标按 1440 × 896 排
import { html, lang, pick, t, tv } from '../../../../core/index.js';
import { hard, limit, number, pin, title } from '../frame.js';
import { FIRST, GROUPS, groupOf, name, triple } from './groups.js';

const H = 896, DIR = '/src/pages/task/scenes/spatial';
const ARROW = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 4L7 12L15.5 20"/></svg>`;

// 环形墙的上下沿、地面的方格：和墙同一套透视，R 是半径，P 是视距
const R = 1500, P = 1000, EYE = 336;
const ring = (h, r = R) => {
  let d = '';
  for (let a = -52; a <= 52; a += 2) d += `${d ? 'L' : 'M'}${(720 + P * Math.tan((a * Math.PI) / 180)).toFixed(1)} ${(EYE + (h * P) / (r * Math.cos((a * Math.PI) / 180))).toFixed(1)}`;
  return d;
};
const spokes = Array.from({ length: 27 }, (_, i) => {
  const a = ((i - 13) * 6 * Math.PI) / 180, at = (r) => `${(720 + P * Math.tan(a)).toFixed(1)} ${(EYE + (490 * P) / (r * Math.cos(a))).toFixed(1)}`;
  return `M${at(R)}L${at(560)}`;
}).join('');
const lamps = Array.from({ length: 9 }, (_, i) => {
  const a = ((i - 4) * 9 * Math.PI) / 180, x = 720 + P * Math.tan(a), y = EYE - (482 * P) / (R * Math.cos(a));
  return html`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path class="sp-cone" d="M-9 6L-86 250H86L9 6Z"/><rect class="sp-can" x="-11" y="-16" width="22" height="22"/></g>`;
});

// 墙板的竖缝，一列图片一道
const seams = Array.from({ length: 6 }, (_, i) => {
  const a = ((i * 18 - 45) * Math.PI) / 180, x = (720 + P * Math.tan(a)).toFixed(1), k = P / (R * Math.cos(a));
  return `M${x} ${(EYE - 478 * k).toFixed(1)}V${(EYE + 476 * k).toFixed(1)}`;
}).join('');

const card = (i) => html`<button type="button" class="sp-card" data-i="${i}" tabindex="-1" style="--c:${Math.floor(i / 3)};--r:${i % 3};--sx:${i % 10};--sy:${Math.floor(i / 10)}" aria-label="${name(i)}"><i></i><span>${name(i)}</span></button>`;

export default ({ data, task, about, hard: two, gap }) => html`<section class="scene scene-spatial" style="--H:${H}">
  <svg class="art sp-hall" viewBox="0 0 1440 ${H}" aria-hidden="true">
    <defs><linearGradient id="sp-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path class="sp-panel" d="${seams}"/><path class="sp-top" d="${ring(-500)}"/><path class="sp-top is-thin" d="${ring(-478)}"/>${lamps}
  </svg>
  <div class="sp-wall" data-wall><div class="sp-ring" data-ring>${Array.from({ length: 60 }, (_, i) => card(i))}</div></div>
  <svg class="art sp-ground" viewBox="0 0 1440 ${H}" aria-hidden="true">
    <path class="sp-floor" d="${ring(490)}V${H}H-600V700Z"/>
    <path class="sp-lines" d="${[1300, 1130, 990, 870, 765].map((r) => ring(490, r)).join('')}${spokes}"/>
    <path class="sp-skirt" d="${ring(476)}"/><ellipse class="sp-cast" cx="776" cy="712" rx="330" ry="26"/>
  </svg>
  <header ${pin(72, 34, 420, { cls: 'sp-head' })}>${number(data, task)}${title(task, tv('task.spatial.title'))}</header>
  <div ${pin(72, lang === 'en' ? 254 : 214, 356, { cls: 'sp-say', d: 0.35 })}><p class="s-name">${pick(task.title)}</p>${limit(task)}<p class="s-text">${about.join(gap)}</p></div>
  <div ${pin(496, 72, 560, { cls: 'sp-view' })} data-view>
    <div class="sp-tabs" role="group" aria-label="${t('task.spatial.groups')}">${GROUPS.map(([g, a, b]) => html`<button type="button" data-group="${g}" aria-pressed="${String(g === groupOf(FIRST))}">${t(`task.spatial.${g}`)}<b>${b - a + 1}</b></button>`)}</div>
    <div class="sp-screen" tabindex="0" role="group" aria-label="${t('task.spatial.alt')}" data-screen>
      <img src="${DIR}/atlas/m0${String(FIRST + 1).padStart(2, '0')}.webp" width="704" height="528" alt="${name(FIRST)}" fetchpriority="high" data-big><canvas width="704" height="528" data-trace hidden></canvas>
      <button type="button" class="sp-arrow is-prev" data-step="-1" aria-label="${t('task.spatial.prev')}">${ARROW}</button><button type="button" class="sp-arrow is-next" data-step="1" aria-label="${t('task.spatial.next')}">${ARROW}</button>
    </div>
    <div class="sp-bar"><p class="sp-name"><b data-name>${name(FIRST)}</b><span data-count>${FIRST + 1} / 60</span></p>
      <div class="sp-three" data-three hidden>${[0, 1, 2].map((k) => html`<button type="button" data-frame="${k}" aria-pressed="false">${k + 1}</button>`)}</div>
      <button type="button" class="btn is-small${triple(FIRST) ? '' : ' is-main'}" data-moved aria-pressed="false">${t('task.spatial.moved')}</button></div>
  </div>
  <div ${pin(72, 758, 404, { cls: 'sp-a', d: 0.55 })}>${hard(two[0])}</div>
  <div ${pin(972, 758, 396, { cls: 'sp-b', d: 0.7 })}>${hard(two[1])}</div>
</section>`;
