// 无搜索推箱子。画面是一整块浅色厚板，房间和通道凿在板上，文字排在板面空出来的地方。坐标按 1440 × 920 排
import { html, lang, pick, t, tv } from '../../../../core/index.js';
import { mark, stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import { DIRS } from './game.js';
import still from './still.json' with { type: 'json' };

const H = 920;
const ARROW = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5L19.5 14H15V19H9V14H4.5Z"/></svg>`;

export default ({ data, task, about, hard: two, gap }) => html`<section class="scene scene-planning" style="--H:${H}">
  ${stageBox({
    frame: [1440, H], still: still.wide, phone: { frame: [390, 380], still: still.phone }, className: 'wide', label: t('task.planning.alt'), attr: { tabindex: 0 },
    inside: html`${mark(t('task.planning.goal'), { id: 'goal', x: 1150, y: 268, px: 300, py: 60, side: 'bottom' })}${mark(t('task.planning.dead'), { id: 'dead', x: 0, y: 0, side: 'none', className: 'pl-dead is-off' })}`,
  })}
  <header ${pin(72, 34, 480, { cls: 'pl-head' })}>${number(data, task)}${title(task)}</header>
  <div ${pin(72, lang === 'en' ? 250 : 262, 372, { cls: 'pl-say', d: 0.35 })}><p class="s-name">${pick(task.title)}</p>${limit(task)}<p class="s-text">${pick(task.line)}${gap}${about.join(gap)}</p></div>
  <div ${pin(1030, 54, 340, { cls: 'pl-a', d: 0.6 })}>${hard(two[0])}</div>
  <div ${pin(1030, 540, 340, { cls: 'pl-b', d: 0.75 })}>${hard(two[1])}</div>
  <div ${pin(72, 690, 300, { cls: 'pl-pad', d: 0.9 })}>
    <div class="pl-keys">${Object.keys(DIRS).map((d) => html`<button type="button" class="pl-key is-${d}" data-dir="${d}" aria-label="${t(`task.planning.${d}`)}">${ARROW}</button>`)}</div>
    <div class="pl-acts"><button type="button" class="btn is-small" data-undo disabled>${t('task.planning.undo')}</button><button type="button" class="btn is-small" data-reset disabled>${t('task.planning.reset')}</button></div>
  </div>
  <div ${pin(1030, 716, 340, { cls: 'pl-state', d: 1 })}>
    <p class="pl-line">${sketch()}<b data-state aria-live="polite">${t('task.planning.start')}</b></p>
    <p class="pl-count"><span>${t('task.planning.home')}<b><span data-home>0</span>/3</b></span><span>${t('task.planning.push')}<b data-push>0</b></span></p>
    <ol class="pl-steps" data-steps aria-hidden="true"></ol>
    <button type="button" class="btn is-small pl-back" data-back hidden>${t('task.planning.back')}</button>
  </div>
</section>`;
