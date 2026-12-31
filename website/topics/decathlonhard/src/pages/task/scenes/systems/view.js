// 底层系统性能优化：两条转弯的长带贯穿画面。左边是指令流，目标芯片的指令经过翻译送进本机芯片；右边是一维存储，立体的数据摊成一条。
import { attrs, html, lang, pick, t, tv } from '../../../../core/index.js';
import { hard, limit, number, pin, seg, sketch, title } from '../frame.js';

const SHARES = [14, 28, 32, 26];

export default ({ data, task, about, hard: hards }) => html`<section class="scene scene-systems" style="--H:950">
  <canvas class="wide lanes" aria-hidden="true"></canvas>
  <svg class="art banks" viewBox="0 0 1440 950" aria-hidden="true"><path class="shade" transform="translate(0 12)" d="${BANKS}"/><path class="edge" transform="translate(0 6)" d="${BANKS}"/><path class="sheet" d="${BANKS}"/></svg>
  <header${pin(72, 30, 820, { cls: 's-head' })}>${number(data, task)}${title(task, tv('task.systems.title'))}<div class="under in" style="--d:.25"><p class="s-lead">${pick(task.line)}</p>${limit(task)}</div></header>
  <div class="flow" data-art="flow"></div>
  <div${pin(72, 424, 412, { cls: 'say', d: 0.55 })}>
    <h2 class="s-name">${pick(task.items[0].name)}</h2>
    <p class="s-text">${about[0]}</p>
    ${hard(hards[0])}
    <div class="spend" data-spend>
      <p class="spend-head"><span>${t('task.systems.total')}<b class="num" data-total>100%</b></span></p>
      <div class="spend-bar">${tv('task.systems.parts').map((s, i) => html`<button type="button" aria-pressed="false" data-share="${SHARES[i]}" style="--share:${SHARES[i]}"><span>${s}</span></button>`)}<i aria-hidden="true"></i></div>
      <p class="spend-foot">${t('task.systems.faster')}${sketch()}</p>
    </div>
  </div>
  <div${pin(1150, 48, 236, { cls: 'say2', d: 0.75 })}>
    <h2 class="s-name">${pick(task.items[1].name)}</h2>
    <p class="s-text">${about[1]}</p>
    ${hard(hards[1])}
  </div>
  <div class="data" data-art="data"></div>
  <div${pin(868, 826, 530, { cls: 'desk', d: 1 })}>
    <div class="desk-row"><span class="desk-label">${t('task.systems.query')}</span>${seg('query', t('task.systems.query'), [['moment', t('task.systems.moment')], ['spot', t('task.systems.spot')]], 'moment')}</div>
    <div class="desk-row"><span class="desk-label">${t('task.systems.order')}</span>${seg('order', t('task.systems.order'), [['time', t('task.systems.byTime')], ['place', t('task.systems.byPlace')]], 'time')}</div>
    <p class="jumps" aria-live="polite">${t('task.systems.jumps')}<b data-jumps>11</b>${t('task.systems.times')}</p>
  </div>
</section>`;

// 三片浅色的岸，边沿和带子平行，文字和数据都在岸上
const BANKS = 'M-900 -40H2400V631H970A31 31 0 0 1 939 600V452A192 192 0 0 0 747 260H-900Z'
  + 'M-900 384H466A68 68 0 0 1 534 452V1050H-900Z'
  + 'M2400 749H970A149 149 0 0 1 821 600H798V1050H2400Z';
