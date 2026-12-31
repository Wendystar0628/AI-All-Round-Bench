// 矩阵：一行一个型号，一列一题。格子的蓝越深分越高，每题最高分垫黄底。点表头按这一列排序。
//
//   matrixTable(data)                          page.js 里写好，按总分排
//   orderBy(data, { key, dir }, now)           key 是 'total' 或题目键
import { fmtScore, fmtTotal, html, modelLabel, modelName, pick, raw, t } from '../core/index.js';
import { attachTip, sortAttr, sortBy, sortHead, taskImage, tipRows } from '../ui/index.js';
import { splitTitle } from '../ui/title.js';
import { tick } from './table.js';

const c = (k) => t(`common.board.${k}`);
/** 领域名，窄的地方只在词与词之间换行 */
export const areaName = (task) => html`<span class="area">${splitTitle(pick(task.area)).map((s, i) => html`${i > 0 && raw('<wbr>')}${s}`)}</span>`;

export function matrixTable(data) {
  const sort = { key: 'total', dir: 'desc' };
  return html`<table class="mx${data.order.length > 10 && ' is-dense'}"><thead><tr><th class="c-pick"></th><th scope="col" class="c-rank">${c('rank')}</th><th scope="col" class="c-model">${c('model')}</th><th scope="col" class="c-score"${sortAttr(sort, 'total')}>${sortHead('total', c('total'), sort)}</th>${data.tasks.map((x, i) => html`<th scope="col" class="c-cell"${sortAttr(sort, x.key)}><span class="mx-art">${taskImage(x, { lazy: false })}</span><i class="mx-no num" aria-hidden="true">${i + 1}</i>${sortHead(x.key, areaName(x), sort)}</th>`)}</tr></thead>
<tbody data-rows>${data.order.map((id, i) => {
    const m = data.model(id);
    const s = data.score(id);
    return html`<tr data-id="${id}" style="--i:${Math.min(i, 14)}">${tick(m)}<td class="c-rank"><i class="rank">${s.rank}</i></td><th scope="row" class="c-model">${modelName(m)}</th><td class="c-score"><b class="num${s.rank === 1 && ' is-first'}">${fmtTotal(s.total)}</b></td>${data.tasks.map((x) => {
      const r = data.result(id, x.key);
      return html`<td class="c-cell${r.rank === 1 && r.score > 0 && ' is-best'}${r.state && ' is-state'}" data-key="${x.key}" style="--v:${r.score}"><span class="num">${fmtScore(r.score)}</span></td>`;
    })}</tr>`;
  })}</tbody></table>`;
}

export const orderBy = (data, { key, dir }, now) => sortBy(now.order, (id) => (key === 'total' ? -now.of(id).rank : data.result(id, key).score), dir);

export function wireMatrix(table, data) {
  attachTip(table, 'tbody .c-cell', (el) => {
    const id = el.closest('tr').dataset.id;
    const task = data.task(el.dataset.key);
    const r = data.result(id, task.key);
    return html`${tipRows(modelLabel(data.model(id)), [[pick(task.area), fmtScore(r.score)], [t('common.scale.rank'), t('common.rank.nth', { n: r.rank })]])}<p class="tip-foot">${r.state ? t(`common.state.${r.state}`) : pick(r.result)}</p>`;
  });
  // 十字对照：指到一格，它的一整列跟着亮
  const mark = (key) => {
    for (const x of table.querySelectorAll('.is-col')) x.classList.remove('is-col');
    if (key) for (const x of table.querySelectorAll(`[data-key="${key}"], th:has([data-sort="${key}"])`)) x.classList.add('is-col');
  };
  table.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && mark(e.target.closest('.c-cell')?.dataset.key ?? e.target.closest('.c-cell')?.querySelector('[data-sort]')?.dataset.sort));
  table.addEventListener('pointerleave', () => mark(null));
}
