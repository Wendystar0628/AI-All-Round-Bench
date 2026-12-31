// 形式化数学：一座依赖塔。最上面是待证命题，每一块压在它依赖的几块上，最底下是公理和数学库。命题名称和证明内容不公开，块上不写字
import { html, pick, t, tv } from '../../../../core/index.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';

export default ({ data, task, about, hard: hards, gap }) => html`<section class="scene scene-math" style="--H:1030">
  <canvas class="wide tiles" aria-hidden="true"></canvas>
  <div class="veil" aria-hidden="true"></div>
  <header${pin(72, 34, 560, { cls: 's-head' })}>${number(data, task)}${title(task, tv('task.math.title'))}<div class="in" style="--d:.2"><p class="s-lead">${pick(task.line)}</p>${limit(task)}</div></header>
  <p${pin(72, 340, 396, { cls: 's-text say', d: 0.45 })}>${about.join(gap)}</p>
  <canvas class="wide tower" role="img" aria-label="${t('task.math.alt')}"></canvas>
  <div${pin(986, 60, 402, { cls: 'say2', d: 0.6 })}>${hards.map(hard)}</div>
  <div${pin(1040, 330, 336, { cls: 'desk', d: 1.6 })}>
    <p class="needs" data-count aria-live="polite"></p>
    <p class="tips">${t('task.math.tip')}</p>
    <p class="tools"><button type="button" class="btn is-small" data-reset disabled>${t('task.math.reset')}</button>${sketch()}</p>
  </div>
  <p class="lib in" style="--d:1"><span>${t('task.math.lib')}</span></p>
</section>`;
