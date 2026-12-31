// 题目榜，见 docs/boards.md。逐题：一排物件当跳转条，下面十块榜，每块的门面是本领域的图形和物件。矩阵：型号 × 十题。
import { html, links, pick, raw, t } from '../../core/index.js';
import { heading, pageHead, taskImage } from '../../ui/index.js';
import { icon } from '../../board/icons.js';
import { areaName, matrixTable } from '../../board/matrix.js';
import { taskTable } from '../../board/table.js';
import { toolbar } from '../../board/tools.js';

export const head = () => ({ description: t('boards.description') });

const FOLD = 10; // 先列前几名，其余点开再看
// 门面放在哪一侧。top 横在榜的上方，left、right 一直铺到窗口边上
const SIDE = { robot: 'left', nphard: 'right', planning: 'left', spatial: 'right', mechanical: 'left', electronics: 'right', systems: 'left', game: 'top', arena: 'right', math: 'left' };

// 网址里指明看矩阵时，第一帧就是矩阵
const early = "if(new URLSearchParams(location.search).get('view')==='matrix')document.documentElement.classList.add('is-matrix')";

const shelf = (data) => html`<nav class="bs" aria-label="${t('boards.jump')}" data-shelf>${data.tasks.map((x, i) => html`<a href="#${x.slug}" class="bs-one is-${x.slug}" style="--i:${i}"><span class="bs-art">${taskImage(x, { lazy: false })}</span><i class="num" aria-hidden="true">${i + 1}</i><b>${areaName(x)}</b></a>`)}</nav>`;

function board(data, x, i) {
  const n = data.order.length;
  const more = n > FOLD;
  return html`<section class="bb is-${SIDE[x.slug]} is-${x.slug}" id="${x.slug}" data-board="${x.key}" data-grow>
<header class="bb-face"><div class="bb-shape"><div data-ground="${x.slug}" aria-hidden="true"></div></div>
<div class="bb-words"><i class="bb-no" aria-hidden="true">${i + 1}</i>${heading(areaName(x), { en: x.area.en })}<p class="bb-task">${pick(x.title)}</p><p class="bb-time">${t('boards.minutes', { n: x.minutes })}</p><a class="btn is-small" href="${links.task(x)}">${t('boards.task')}</a></div>
<div class="bb-art">${taskImage(x)}</div></header>
<div class="bb-sheet panel"><div class="board-acts"><button type="button" class="btn is-small" data-image="task:${x.key}">${icon.image}${t('common.board.image')}</button></div>
<div${more && raw(' class="is-folded" data-fold')}>${taskTable(data, x)}</div>
${more && html`<button type="button" class="bb-more" data-more data-all="${t('common.board.more', { n })}" data-less="${t('common.board.less')}" aria-expanded="false"><span>${t('common.board.more', { n })}</span><i class="tb-caret" aria-hidden="true"></i></button>`}${x.slug === 'game' && html`<p class="note">${t('boards.elo')}</p>`}</div></section>`;
}

export default ({ data }) => {
  const title = pageHead({ title: t('common.nav.boards'), en: 'Task Boards', size: 'l', rule: false });
  if (!data.order.length) return html`${title}<p class="empty">${t('common.scale.none')}</p>`;
  const views = html`<span class="seg bv" role="group" aria-label="${t('boards.view.label')}">${['task', 'matrix'].map((v) => html`<button type="button" data-view="${v}" aria-pressed="${String(v === 'task')}">${t(`boards.view.${v}`)}</button>`)}</span>`;
  const steps = html`<span class="bn" data-steps>${data.tasks.map((x, i) => html`<a class="num" href="#${x.slug}" data-tip="${pick(x.area)}" aria-label="${pick(x.area)}">${i + 1}</a>`)}</span>`;
  return html`<script>${raw(early)}</script>
<div class="bs-head">${title}${views}</div>
${shelf(data)}
${toolbar(data, { left: steps })}
<div class="bb-all">${data.tasks.map((x, i) => board(data, x, i))}</div>
<section class="board panel bm" data-board="matrix"><div class="board-head">${heading(t('boards.view.matrix'), { en: 'Matrix' })}<div class="board-acts"><button type="button" class="btn is-small" data-image="matrix">${icon.image}${t('common.board.image')}</button></div></div><div class="mx-wrap">${matrixTable(data)}</div><p class="empty" data-empty hidden>${t('common.board.empty')}</p></section>`;
};
