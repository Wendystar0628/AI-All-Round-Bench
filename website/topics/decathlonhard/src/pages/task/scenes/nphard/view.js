// 三维不规则排样。两块嵌合的厚板夹着一只通高的玻璃容器，右下的缺口里是一对穿在一起的零件。坐标按 1440 × 920 排
import { html, lang, pick, raw, t, tv } from '../../../../core/index.js';
import { mark, stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import { slab } from './slab.js';
import still from './still.json' with { type: 'json' };

const H = 920;
const LEFT = [[-1200, -60], [470, -60], [436, 90], [506, 210], [452, 350], [496, 480], [446, 640], [488, 770], [452, 1000], [-1200, 1000]];
const RIGHT = [[2640, -60], [2640, 590], [1460, 624], [1330, 560], [1180, 634], [1052, 586], [984, 440], [1032, 300], [966, 170], [1014, 50], [980, -60]].reverse();
const DRIFT = [[560, 40, 250, 0.9], [880, 640, 330, 1.4], [500, 690, 280, 1.2], [1330, 690, 300, 1.1], [1000, 820, 220, 0.7], [820, -40, 230, 0.6]];

export default ({ data, task, about, hard: two, gap }) => html`<section class="scene scene-nphard" style="--H:${H}">
  <div class="np-back" data-parallax aria-hidden="true">${DRIFT.map(([x, y, w, d], i) => html`<img class="pin" src="/src/pages/task/scenes/nphard/drift-${i}.webp" alt="" style="--x:${x};--y:${y};--w:${w};--depth:${d};--sec:${17 + i * 4}s">`)}</div>
  <svg class="art np-slabs" viewBox="0 0 1440 ${H}" aria-hidden="true"><g class="np-l">${raw(slab(LEFT))}</g><g class="np-r">${raw(slab(RIGHT))}</g></svg>
  ${stageBox({
    frame: [1440, H], still: still.wide, phone: { frame: [390, 640], still: still.phone }, className: 'wide', label: t('task.nphard.alt'),
    inside: html`<span class="mark np-level" data-mark="level" data-side="none" style="--x:1016;--y:352;--px:350;--py:190"><i>${t('task.nphard.height')}</i> <b class="num" data-height>259</b> mm</span>
      ${mark(t('task.nphard.arm'), { id: 'arm', x: 1384, y: 700, px: 330, py: 470, side: 'left' })}${mark(t('task.nphard.hole'), { id: 'hole', x: 1050, y: 846, px: 150, py: 566, side: 'right' })}
      <i class="np-scale" aria-hidden="true"></i><label class="np-ruler" data-solid><span class="sr-only">${t('task.nphard.drag')}</span><input type="range" min="120" max="345" step="1" value="259" data-level></label>`,
  })}
  <header ${pin(72, 34, 360, { cls: 'np-head' })}>${number(data, task)}${title(task, tv('task.nphard.title'))}</header>
  <div ${pin(72, lang === 'en' ? 330 : 372, 352, { cls: 'np-say', d: 0.35 })}><p class="s-name">${pick(task.title)}</p>${limit(task)}<p class="s-text">${pick(task.line)}${gap}${about.join(gap)}</p></div>
  <div ${pin(1106, 44, 284, { cls: 'np-a', d: 0.6 })}>${hard(two[0])}</div>
  <div ${pin(1106, 280, 284, { cls: 'np-b', d: 0.75 })}>${hard(two[1])}</div>
  <div ${pin(1106, 500, 284, { cls: 'np-tip', d: 0.9 })} aria-live="polite"><p>${sketch()}<span data-say>${t('task.nphard.drag')}</span></p></div>
</section>`;
