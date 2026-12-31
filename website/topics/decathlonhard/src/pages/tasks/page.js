// 题目目录页，见 docs/tasks.md「目录页」。一幅往下展开的长卷，十题各占一段，一条线从头串到尾
import { html, links, pick, t } from '../../core/index.js';
import { pageHead, taskImage } from '../../ui/index.js';
import { edge, ground } from './ground.js';

export const H = 600; // 一段的高，画面按 1440 宽算
/** 每段里文字块的左上角和宽、实物的左上角和宽 */
const AT = {
  robot: { text: [330, 96, 470], art: [890, -34, 470] },
  nphard: { text: [860, 130, 460], art: [390, 6, 390] },
  planning: { text: [330, 120, 400], art: [730, 10, 740] },
  spatial: { text: [930, 130, 420], art: [350, 44, 452] },
  mechanical: { text: [330, 130, 420], art: [832, 50, 636] },
  electronics: { text: [900, 160, 440], art: [16, 110, 880] },
  systems: { text: [330, 140, 440], art: [866, 14, 500] },
  game: { text: [980, 120, 390], art: [215, 84, 760] },
  arena: { text: [330, 130, 420], art: [690, 196, 750] },
  math: { text: [930, 150, 430], art: [276, -30, 740] },
};
export const DIAL = 46; // 限时表盘的半径

/** 限时画成表盘：一圈是 60 分钟，超过一圈往里再绕一圈 */
const dial = (n) => {
  const loops = Array.from({ length: Math.ceil(n / 60) }, (_, i) => {
    const r = 42 - i * 7, part = Math.min(1, n / 60 - i);
    return html`<circle class="dial-rail" cx="46" cy="46" r="${r}"/><circle class="dial-run" cx="46" cy="46" r="${r}" pathLength="1" stroke-dasharray="${part} 2"/>`;
  });
  return html`<span class="dial"><svg viewBox="0 0 92 92" aria-hidden="true"><circle class="dial-face" cx="46" cy="46" r="46"/>${loops}</svg><span class="dial-text">${t('tasks.time')} <b class="num">${n}</b> ${t('tasks.min')}</span></span>`;
};

// 空间推理的四周挂几张题面里的照片
const photos = () => html`<span class="photos" aria-hidden="true">${['004', '016', '031', '052'].map((m) => html`<img src="/src/pages/task/scenes/spatial/atlas/m${m}.webp" alt="" loading="lazy" decoding="async">`)}</span>`;
const art = (task, i) => (task.slug === 'game' ? html`<img class="task-image" src="/src/pages/tasks/img/game.webp" width="900" height="484" alt="" loading="lazy" decoding="async">` : taskImage(task, { lazy: i > 0 }));

const band = (task, i) => {
  const { text, art: pic } = AT[task.slug];
  return html`<li class="band is-${task.slug}" id="${task.slug}" style="--tx:${text[0]};--ty:${text[1]};--tw:${text[2]};--ax:${pic[0]};--ay:${pic[1]};--aw:${pic[2]}">
  ${edge(task.slug)}${ground(task.slug)}
  <b class="band-no" aria-hidden="true">${i + 1}</b>
  ${task.slug === 'spatial' && photos()}
  <a class="band-link" href="${links.task(task)}">
    <span class="band-art"><span>${art(task, i)}</span></span>
    <span class="band-text">
      ${dial(task.minutes)}
      <h2 class="band-area"><span data-relay>${pick(task.area)}</span></h2>
      <span class="band-title">${pick(task.title)}</span>
      <span class="band-line">${pick(task.line)}</span>
      <span class="band-go" aria-hidden="true"></span>
    </span>
  </a>
</li>`;
};

/** 从上到下经过每一个表盘的线 */
function route(tasks) {
  const at = tasks.map((x, i) => [AT[x.slug].text[0] + DIAL, i * H + AT[x.slug].text[1] + DIAL]);
  const end = [at.at(-1)[0], tasks.length * H];
  let d = `M${at[0][0]} -120V${at[0][1]}`;
  // 出了表盘先绕到文字左边，过了这一段再拐向下一个表盘
  [...at.slice(1), end].forEach(([x, y], i) => {
    const [px, py] = at[i];
    const side = px - DIAL - 34, low = py + 300;
    d += `C${px} ${py + 70} ${side} ${py + 60} ${side} ${py + 150}V${low}C${side} ${low + (y - low) * 0.6} ${x} ${y - (y - low) * 0.6} ${x} ${y}`;
  });
  return html`<svg class="route" viewBox="0 0 1440 ${tasks.length * H}" aria-hidden="true"><path class="route-all" d="${d}"/><path class="route-done" d="${d}"/><path class="route-tip" d="M0 -11L9 0L0 11L-9 0Z"/></svg>`;
}

export default ({ data }) => html`
<div class="tasks-head">${pageHead({
  title: t('tasks.title').split('|'),
  en: 'Ten Tasks',
  size: 'l',
  under: data.explain && html`<p><a class="link" href="${data.explain.url}" target="_blank" rel="noopener">${t('tasks.video')}</a></p>`,
})}</div>
<div class="scroll">
  <nav class="index" aria-label="${t('tasks.index')}"><ol>${data.tasks.map((x, i) => html`<li><a href="#${x.slug}"><i>${i + 1}</i><span>${pick(x.area)}</span></a></li>`)}</ol></nav>
  ${route(data.tasks)}
  <ol class="bands">${data.tasks.map(band)}</ol>
</div>`;
