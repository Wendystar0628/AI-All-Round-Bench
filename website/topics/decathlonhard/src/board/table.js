// 榜单的行，总榜和题目榜共用。先在 page.js 里写好 HTML，main.js 里再改分、换次序。
//
//   totalTable(data)                       总榜：名次、型号、0–100 的条、总分、测试开销、Token
//   taskTable(data, task, { limit })       一道题的排名：名次、型号、条、本题得分、结果
//   place(table, ids)                      按 ids 排行，不在名单里的收起，行滑到新位置
//   paintTotals(table, data, standing())   改总分、名次和条长
//   wireRows(root, { onOpen })             点一行、点行末的箭头、对比时勾选
import { fmtScore, fmtTokens, fmtTotal, html, modelLabel, modelName, pick, t } from '../core/index.js';
import { flip, tween } from '../motion.js';
import { costAmount, costValue, getCompare, onCompare, sortAttr, sortBy, sortHead, stateTag, toggleCompare } from '../ui/index.js';
import { icon } from './icons.js';

export const TOTAL_DIR = { total: 'desc', cost: 'asc', tokens: 'desc' };

export const axis = () => html`<span class="axis" aria-hidden="true">${[0, 20, 40, 60, 80, 100].map((v) => html`<b class="num" style="--x:${v}">${v}</b>`)}</span>`;
/** 占满一行高的 0–100 横条，背后是每 20 分一条的刻度线 */
export const lane = (value) => html`<span class="lane" style="--v:${value ?? 0}" aria-hidden="true"><i></i></span>`;
export const tick = (m) => html`<td class="c-pick"><label class="tick"><input type="checkbox" data-pick="${m.id}" aria-label="${t('common.board.pickOne', { name: modelLabel(m) })}"><i></i></label></td>`;
const opener = (m) => html`<td class="c-open"><button type="button" data-row-open="${m.id}" aria-label="${t('common.board.open', { name: modelLabel(m) })}">${icon.next}</button></td>`;
const rank = (n) => html`<td class="c-rank"><i class="rank">${n}</i><small class="c-move" hidden></small></td>`;
const dense = (data) => data.order.length > 10 && ' is-dense';

export function totalTable(data) {
  const sort = { key: 'total', dir: 'desc' };
  const c = (k) => t(`common.board.${k}`);
  return html`<table class="bt t-total${dense(data)}"><thead><tr><th class="c-pick"></th><th scope="col" class="c-rank">${c('rank')}</th><th scope="col" class="c-model">${c('model')}</th><th class="c-bar">${axis()}</th>${['total', 'cost', 'tokens'].map((k) => html`<th scope="col" class="c-${k === 'total' ? 'score' : k}"${sortAttr(sort, k)}>${sortHead(k, c(k), sort)}</th>`)}<th class="c-open"></th></tr></thead>
<tbody data-rows>${data.order.map((id, i) => {
    const m = data.model(id);
    const s = data.score(id);
    const cost = data.cost(id);
    return html`<tr data-id="${id}" style="--i:${i}">${tick(m)}${rank(s.rank)}<th scope="row" class="c-model">${modelName(m)}</th><td class="c-bar">${lane(s.total)}</td><td class="c-score"><b class="num${s.rank === 1 && ' is-first'}">${fmtTotal(s.total)}</b></td><td class="c-cost">${costValue(cost)}</td><td class="c-tokens num${cost.tokens == null && ' is-none'}">${fmtTokens(cost.tokens)}</td>${opener(m)}</tr>`;
  })}</tbody></table>`;
}

/** 两半的题各占一行 */
export const resultParts = (r) => pick(r.result).split(/，|, (?=[A-Z0-9])/);
const resultText = (r) => (r.state ? stateTag(r) : resultParts(r).map((x) => html`<span>${x}</span>`));

export function taskTable(data, task) {
  const c = (k) => t(`common.board.${k}`);
  return html`<table class="bt t-task${dense(data)}"><thead><tr><th class="c-pick"></th><th scope="col" class="c-rank">${c('rank')}</th><th scope="col" class="c-model">${c('model')}</th><th class="c-bar">${axis()}</th><th scope="col" class="c-score">${c('score')}</th><th scope="col" class="c-result">${c('result')}</th></tr></thead>
<tbody data-rows>${data.ranking(task.key).map((id, i) => {
    const m = data.model(id);
    const r = data.result(id, task.key);
    return html`<tr data-id="${id}" style="--i:${Math.min(i, 12)}">${tick(m)}${rank(r.rank)}<th scope="row" class="c-model">${modelName(m)}</th><td class="c-bar">${lane(r.score)}</td><td class="c-score"><b class="num${r.rank === 1 && r.score > 0 && ' is-first'}">${fmtScore(r.score)}</b></td><td class="c-result">${resultText(r)}</td></tr>`;
  })}</tbody></table>`;
}

/* ---------- 浏览器里 ---------- */
export const rowsOf = (table) => new Map([...table.querySelectorAll('[data-rows] > tr')].map((r) => [r.dataset.id, r]));

export function place(table, ids, { still = false } = {}) {
  const rows = rowsOf(table);
  const on = new Set(ids);
  const body = table.querySelector('[data-rows]');
  const come = still ? [] : ids.filter((id) => rows.get(id).hidden);
  const move = () => {
    for (const [id, row] of rows) row.hidden = !on.has(id);
    body.append(...ids.map((id) => rows.get(id)), ...[...rows.keys()].filter((id) => !on.has(id)).map((id) => rows.get(id)));
  };
  if (still) move();
  else flip(rows.values(), move);
  for (const id of come) rows.get(id).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
}

/** 总榜排序用的值。总分按名次排，同分的先后和默认一致 */
export const totalValue = (data, key, basis, now) => (id) => (key === 'total' ? -now.of(id).rank : key === 'cost' ? costAmount(data.cost(id), basis) : data.cost(id).tokens);
export const sortTotals = (data, { key, dir }, basis, now) => sortBy(now.order, totalValue(data, key, basis, now), dir);

export function paintTotals(table, data, now) {
  for (const [id, row] of rowsOf(table)) {
    const { total, rank: n, move } = now.of(id);
    const num = row.querySelector('.c-score b');
    tween(Number(num.dataset.v ?? num.textContent), total, (v) => (num.textContent = fmtTotal(v)), { key: num });
    num.dataset.v = total;
    num.classList.toggle('is-first', n === 1);
    row.querySelector('.lane').style.setProperty('--v', total);
    row.querySelector('.rank').textContent = n;
    const tag = row.querySelector('.c-move');
    tag.hidden = !move;
    tag.className = `c-move is-${move > 0 ? 'up' : 'down'}`;
    tag.textContent = move ? String(Math.abs(move)) : '';
    tag.title = move ? t('common.board.move', { d: t(`common.board.${move > 0 ? 'up' : 'down'}`), n: Math.abs(move) }) : '';
  }
}

export function wireRows(root, { onOpen }) {
  const paint = (ids = getCompare()) => {
    for (const x of root.querySelectorAll('[data-pick]')) {
      x.checked = ids.includes(x.dataset.pick);
      x.disabled = !x.checked && ids.length >= 4;
      x.closest('tr').classList.toggle('is-picked', x.checked);
    }
  };
  root.addEventListener('change', (e) => e.target.matches('[data-pick]') && toggleCompare(e.target.dataset.pick));
  root.addEventListener('click', (e) => {
    const row = e.target.closest('.bt [data-rows] tr, .mx tbody tr');
    if (!row || e.target.closest('a, .tick')) return;
    if (document.body.classList.contains('is-picking')) toggleCompare(row.dataset.id);
    else if (!getSelection()?.toString()) onOpen(row.dataset.id);
  });
  onCompare(paint);
  paint();
  return paint;
}
