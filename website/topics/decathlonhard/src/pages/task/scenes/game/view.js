// 围棋引擎：左边一枚大到出画的白子承文字，右边一盘下到一半的棋，盘上悬着推演树，右下的黑子上是走法的总数
import { html, lang, pick, raw, t, tv } from '../../../../core/index.js';
import { mark, stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import { art } from './influence.js';
import { END } from './rules.js';
import still from './still.json' with { type: 'json' };

const H = 1030, START = 40;
const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
const white = `<svg class="art gm-white" viewBox="0 0 1440 ${H}" aria-hidden="true"><defs><radialGradient id="gm-pw">${stops([[0, '#fdfeff'], [0.9, '#fbfcff'], [0.955, '#eff4fd'], [0.988, '#dae5f8'], [1, '#bfd0ee']])}</radialGradient><radialGradient id="gm-ps">${stops([[0.93, '#2a4c9e', 0.3], [0.965, '#2a4c9e', 0.14], [1, '#2a4c9e', 0]])}</radialGradient></defs><circle cx="-12" cy="416" r="792" fill="url(#gm-ps)"/><circle cx="-20" cy="400" r="757" fill="url(#gm-pw)"/></svg>`;
const step = (name, d) => html`<button type="button" class="gm-step" data-${name} aria-label="${t(`task.game.${name}`)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg></button>`;

export default ({ data, task, about, hard: hards, gap }) => html`<section class="scene scene-game" style="--H:${H}">
  <svg class="art gm-land" viewBox="0 0 1440 ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${raw(art())}</svg>
  ${raw(white)}
  ${stageBox({ frame: [1440, H], still: still.wide, phone: { frame: [440, 490], still: still.phone }, className: 'wide', label: t('task.game.alt'), inside: html`${mark(t('task.game.spot'), { id: 'spot', x: 0, y: 0, side: 'none', className: 'is-off gm-spot' })}${mark(t('task.game.value'), { id: 'value', x: 0, y: 0, side: 'none', className: 'is-off' })}${mark(t('task.game.search'), { id: 'search', x: 0, y: 0, side: 'none', className: 'is-off' })}` })}
  <header${pin(72, 34, 620, { cls: 's-head' })}>${number(data, task)}${title(task, tv('task.game.title'))}</header>
  <div${pin(72, lang === 'en' ? 184 : 214, 560, { cls: 'say', d: 0.3 })}><p class="s-name">${pick(task.line)}</p>${limit(task)}<p class="s-text">${about.join(gap)}</p></div>
  <div${pin(72, lang === 'en' ? 448 : 446, 500, { cls: 'say2', d: 0.45 })}>${hards.map(hard)}</div>
  <div${pin(72, 866, 420, { cls: 'desk', d: 0.8 })}>
    <p class="gm-now"><b data-now></b>${sketch()}</p>
    <div class="bar-play" data-bar><button type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path class="i-play" d="M5 2.5L17.5 10L5 17.5Z"/><path class="i-pause" d="M4 3h4.4v14H4zM11.6 3H16v14h-4.4z"/></svg></button>${step('back', 'M13.5 3L6 10l7.5 7z')}<input type="range" min="0" max="${END}" value="${START}" aria-label="${t('task.game.seek')}">${step('next', 'M6.500 3L14 10l-7.500 7z')}</div>
    <p class="gm-tip">${t('task.game.tip')}</p>
  </div>
  <div class="gm-black in" style="--d:1.2"><p data-plies></p><b class="num" data-count></b><p data-seen></p></div>
</section>`;
