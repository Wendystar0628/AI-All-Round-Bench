// 算法对抗：一片连着的赛场。左边和下面是陆地，涂色大战在上面进行；右上是海面，双艇竞速在里面跑。文字落在己方涂过的地和海面上
import { attrs, html, pick, t, tv } from '../../../../core/index.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';

const bar = (name) => html`<div class="bar-play" data-bar="${name}"><button type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path class="i-play" d="M5 2.5L17.5 10L5 17.5Z"/><path class="i-pause" d="M4 3h4.4v14H4zM11.6 3H16v14h-4.4z"/></svg></button><input type="range" min="0" max="1000" value="0" aria-label="${t('task.arena.seek')}"></div>`;
const team = (i) => html`<span class="team is-${i}">${tv('task.arena.teams')[i]}</span>`;

export default ({ data, task, about, hard: hards }) => html`<section class="scene scene-arena" style="--H:1064">
  <canvas class="wide world" aria-hidden="true"></canvas>
  <header${pin(72, 34, 560, { cls: 's-head' })}>${number(data, task)}${title(task, tv('task.arena.title'))}<div class="in" style="--d:.25"><p class="s-lead">${pick(task.line)}</p>${limit(task)}</div></header>
  <div${pin(72, 512, 296, { cls: 'say', d: 0.5 })}>
    <h2 class="s-name">${pick(task.items[0].name)}</h2>
    <p class="s-text">${about[0]}</p>
    ${hard(hards[0])}
  </div>
  <ul${pin(60, 976, 312, { cls: 'kinds', d: 1.2 })}>${tv('task.arena.kinds').map(([a, b]) => html`<li>${a}<small>${b}</small></li>`)}</ul>
  <figure${pin(404, 482, 552, { cls: 'field is-paint' })} data-field="paint">
    <div class="cover" data-cover><p>${team(0)}<b class="num" data-n="0">0%</b><span class="cover-goal">70%</span><b class="num" data-n="1">0%</b>${team(1)}</p><div class="cover-bar"><i></i><i></i></div></div>
    <canvas aria-hidden="true"></canvas>
    ${bar('paint')}
  </figure>
  <figure${pin(712, 54, 688, { cls: 'field is-race' })} data-field="race">
    <canvas aria-hidden="true"></canvas>
    <div class="race-foot">${bar('race')}<div class="laps" data-laps>${[0, 1].map((i) => html`<p data-n="${i}" class="is-${i}">${team(i)}<i></i><b>${t('task.arena.lap', { n: 1 })}</b></p>`)}</div></div>
  </figure>
  <div${pin(1050, 548, 330, { cls: 'say2', d: 0.7 })}>
    <h2 class="s-name">${pick(task.items[1].name)}</h2>
    <p class="s-text">${about[1]}</p>
    ${hard(hards[1])}
    <p class="s-text also">${about[2]}</p>
    <p class="tips">${t('task.arena.tip')} ${sketch()}</p>
  </div>
</section>`;
