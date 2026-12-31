// 十二速变速器。左边和下沿是冷白铸件的端面，弧形开口里是机构。坐标按 1440 × 990 排
import { html, lang, pick, t, tv } from '../../../../core/index.js';
import { stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import still from './still.json' with { type: 'json' };
import { GEARS, SETS, START, TEETH, height, ratio } from './gears.js';

const H = 990;
// 开口的边，off 是往外让开多少
const mouth = (o = 0) => `M${690 - o} -40C${566 - o} 96 ${512 - o} 250 ${526 - o} 416C${540 - o} ${590 + o * 0.4} ${626 - o * 0.7} ${700 + o * 0.9} ${800 - o * 0.1} ${716 + o}L2300 ${716 + o}`;
const bolts = [[592, 52], [512, 206], [486, 372], [505, 536], [584, 676], [760, 760], [940, 762], [1180, 762], [1420, 762], [1660, 762]];
const gear = (x, y, r, n, cls) => {
  const p = [];
  for (let i = 0; i < n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2, k = i % 4 < 2 ? r : r * 0.93;
    p.push(`${(x + k * Math.cos(a)).toFixed(1)} ${(y + k * Math.sin(a)).toFixed(1)}`);
  }
  return html`<g class="${cls}" style="transform-origin:${x}px ${y}px"><path d="M${p.join('L')}Z"/><circle cx="${x}" cy="${y}" r="${(r * 0.72).toFixed(1)}"/><circle cx="${x}" cy="${y}" r="${(r * 0.3).toFixed(1)}"/>${[0, 60, 120].map((d) => html`<path transform="rotate(${d} ${x} ${y})" d="M${x - r * 0.72} ${y}H${x + r * 0.72}"/>`)}</g>`;
};

const room = html`<svg class="art mx-room" viewBox="0 0 1440 ${H}" aria-hidden="true"><defs>
  <linearGradient id="mx-in" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d3e0f4"/><stop offset=".5" stop-color="#eaf1fb"/><stop offset="1" stop-color="#c9d9f1"/></linearGradient>
  </defs><rect x="-1200" width="3840" height="${H}" fill="url(#mx-in)"/>
  <g class="mx-lines">${gear(1320, 150, 250, 40, 'mx-g1')}${gear(820, 610, 190, 30, 'mx-g2')}<path d="M420 640L1700 40M480 760L1760 160" stroke-dasharray="26 7 4 7"/><path d="M640 -20V760M1240 -20V760" /></g></svg>`;

const face = html`<svg class="art mx-face" viewBox="0 0 1440 ${H}" aria-hidden="true"><defs>
  <linearGradient id="mx-cast" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#fbfcff"/><stop offset=".6" stop-color="#eef3fa"/><stop offset="1" stop-color="#dfe8f5"/></linearGradient>
  <linearGradient id="mx-lip" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".45" stop-color="#c4cfdf"/><stop offset="1" stop-color="#f6f9fd"/></linearGradient>
  <radialGradient id="mx-bolt" cx=".38" cy=".32" r=".8"><stop stop-color="#f4f6f8"/><stop offset=".6" stop-color="#aab1ba"/><stop offset="1" stop-color="#6e7782"/></radialGradient>
  <filter id="mx-drop" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="14" dy="16" stdDeviation="16" flood-color="#24488a" flood-opacity=".34"/></filter></defs>
  <path filter="url(#mx-drop)" d="${mouth()}V${H}H-1200V-40Z" fill="url(#mx-lip)"/>
  <path d="${mouth(13)}V${H}H-1200V-40Z" fill="url(#mx-cast)"/>
  <path class="mx-seam" d="${mouth(13)}"/><path class="mx-seam is-far" d="${mouth(66)}"/>
  ${bolts.map(([x, y], i) => html`<g transform="translate(${x} ${y})"><ellipse cx="3" cy="5" rx="16" ry="15" fill="#24488a" opacity=".18"/><circle r="15" fill="#e4eaf2" stroke="#b9c6da"/><circle r="11" fill="url(#mx-bolt)"/><path transform="rotate(${i * 37})" d="M5.6 0L2.8 4.9H-2.8L-5.6 0L-2.8 -4.9H2.8Z" fill="#4b545f"/></g>`)}</svg>`;

const unit = (k) => html`<div class="mark mx-unit" data-mark="unit${k + 1}" data-side="top" data-solid style="--x:${688 + k * 196};--y:${668};--px:${49 + k * 97};--py:${424}"><span>${t('task.mechanical.set', { n: k + 1 })}</span>${['brake', 'clutch'].map((x, m) => html`<button type="button" data-unit="${k}" data-m="${m}" aria-pressed="${String(GEARS[START - 1][k] === m)}">${t(`task.mechanical.${x}`)}</button>`)}</div>`;

export default ({ data, task, about, hard: two, gap }) => {
  const words = tv('task.mechanical.title');
  return html`<section class="scene scene-mechanical" style="--H:${H}">
  ${room}
  ${stageBox({ frame: [1440, H], still: still.wide, phone: { frame: [390, 480], still: still.phone }, className: 'wide', label: t('task.mechanical.alt'), inside: html`${[0, 1, 2, 3].map(unit)}<span class="mark mx-tag" data-mark="room" style="--x:744;--y:52;--px:90;--py:24">${t('task.mechanical.room')}</span>` })}
  ${face}
  <div ${pin(72, 34, 380)}>${number(data, task)}</div>
  <div ${pin(72, 88, 380, { cls: 'mx-title' })}>${title(task, words)}</div>
  <div ${pin(72, lang === 'en' ? 306 : 330, 354, { cls: 'mx-say', d: 0.35 })}>
    <p class="s-name">${pick(task.title)}</p>${limit(task)}
    <p class="s-text">${pick(task.line)}${gap}${about.join(gap)}</p>
    <p class="mx-count">${tv('task.mechanical.count').map(([a, b]) => html`<span>${a}<b>${b}</b></span>`)}</p>
  </div>
  <div ${pin(72, 800, 350, { cls: 'mx-over', d: 0.5 })}>${hard(two[1])}</div>
  <div ${pin(504, 800, 346, { cls: 'mx-hard', d: 0.6 })}>${hard(two[0])}</div>
  <div ${pin(930, 794, 446, { cls: 'mx-chart', d: 0.7 })}>
    <p class="mx-head"><b>${t('task.mechanical.ratio')}</b>${sketch()}<em data-out></em><button type="button" class="btn is-small" data-open aria-pressed="false"><span class="off">${t('task.mechanical.open')}</span><span class="on">${t('task.mechanical.close')}</span></button></p>
    <div class="mx-bars" role="group" aria-label="${t('task.mechanical.gears')}">${GEARS.map((m, i) => html`<button type="button" data-gear="${i}" aria-pressed="${String(i === START - 1)}" style="--h:${height(ratio(SETS, m)).toFixed(3)}"><i></i><b>${i + 1}</b></button>`)}</div>
    <div class="mx-teeth"><span>${t('task.mechanical.teeth')}</span>${SETS.map((S, k) => html`<label><b>${k + 1}</b><select data-teeth="${k}" aria-label="${t('task.mechanical.teethOf', { n: k + 1 })}">${TEETH.map((n) => html`<option value="${n}"${n === S && ' selected'}>${n}</option>`)}</select></label>`)}</div>
  </div>
</section>`;
};
