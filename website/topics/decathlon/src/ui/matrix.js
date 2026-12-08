// 成绩矩阵: one row per model, one column per task (grouped under its
// category when there are several categories), the total or the category
// score last. A cell writes its score on a ground that deepens with it
// (charts/colors.js stepFill, the category's kind); the best of each column
// carries a small flare star (ties all marked). Clicking a task's column head
// ranks the rows by that task, clicking it again restores the default order
// (the last column). Pointing at a cell shows the graders' scores of a design
// task, anomaly notes and the weight (ui/cells.js). Cells without a score are
// grey with a hatch and a short mark (评测中 / 未交 / 失败). Rows carry the
// compare tick while the compare mode is on (ui/compare.js), the full name links to the model page, the rest
// of a row opens the side panel. The rows follow the filter (ui/filter.js) by themselves. At phone width the
// table scrolls sideways under a model column that stays at the left. More than 20 models scroll inside the
// box under the head (ui/window.js).
//
//   const mx = createMatrix({ data, cats: data.categories, last: 'total', label: '成绩矩阵' });
//   panel.append(mx.el); mx.refresh();
//   mx.art() / mx.index()                   存为图片: the matrix drawn from the data, every shown model (charts/art.js), and the task key
//   mx.reset()                              the data object now holds other models or scores (排行总榜的「不限时」): redraw every row
import { h } from '../core/dom.js';
import { t, pick } from '../core/i18n.js';
import { modelName, vendorIcon, modelLabel, categoryIcon } from '../core/names.js';
import { links } from '../core/route.js';
import { fmtScore, fmtRank, fmtPct } from '../core/format.js';
import { rankBy } from '../core/rank.js';
import { stepFill, stepInk } from '../charts/colors.js';
import { matrixArt } from '../charts/art.js';
import { createWindow } from './window.js';
import { getCompare, toggleCompare, isCompareFull, compareIndex, onCompareChange, isComparing, onComparingChange } from './compare.js';
import { isShown, onFilterChange } from './filter.js';
import { showTip, hideTip } from './tip.js';
import { colValue, cellState, cellMark, cellTip, colName, hasAnomaly } from './cells.js';

let seq = 0;

export function createMatrix({ data, cats, last = 'total', label = '' }) {
  const uid = `mx${++seq}`;
  const grouped = cats.length > 1;
  const cols = cats.flatMap((c) => c.tasks.map((k, i) => ({ type: 'task', key: k.key, kind: c.kind, cat: c.key, task: k, gstart: grouped && i === 0 })));
  const lastCol = last === 'category' ? { type: 'category', key: cats[0].key, kind: cats[0].kind, cat: cats[0].key } : { type: 'total', key: 'total', kind: 'design' };
  const all = [...cols, lastCol];
  const by = (col) => (col.type === 'total' ? 'total' : col.key);
  const state = { sort: null };

  // the best of each column (ties all marked), among the scored cells
  const bests = () => new Map(all.map((c) => [c, Math.max(...rankBy(data, by(c)).filter((e) => e.ranked).map((e) => e.value))]));
  let best = bests();

  // ---------- head ----------
  const heads = new Map();
  const headBtn = (col) => {
    const k = col.task;
    const btn = h(
      'button.mx-sort',
      { type: 'button', title: t('common.matrix.sortTitle', { name: `${fmtRank(k.no)} ${pick(k, 'name')}` }) },
      h('span.mx-no.num', fmtRank(k.no)),
      h('span.mx-short', pick(k, 'short') || pick(k, 'name')),
      h('span.mx-arrow', { 'aria-hidden': 'true' }),
    );
    btn.addEventListener('click', () => setSort(state.sort === col.key ? null : col.key));
    const th = h('th.mx-head', { scope: 'col', class: [`is-${col.kind}`, col.gstart ? 'is-gstart' : null].filter(Boolean).join(' '), dataset: { col: col.key } }, btn);
    heads.set(col.key, th);
    return th;
  };
  const modelHead = h('th.mx-model.mx-corner', { scope: 'col', rowspan: grouped ? 2 : null }, h('div.mx-m', h('span.mx-rank'), h('span', t('common.matrix.model'))));
  const lastHead = h(
    'th.mx-head.mx-last',
    { scope: 'col', rowspan: grouped ? 2 : null, class: `is-${lastCol.kind}` },
    h('span.mx-lastname', lastCol.type === 'total' ? t('common.score.total') : t('common.matrix.categoryScore')),
  );
  const thead = h('thead');
  if (grouped) {
    thead.append(
      h(
        'tr.mx-groups',
        modelHead,
        cats.map((c) =>
          h(
            'th.mx-group',
            { scope: 'colgroup', colspan: c.tasks.length, class: `is-${c.kind} is-gstart` },
            h(
              'a.mx-gname',
              { href: links.categories(c.key), title: `${pick(c, 'name')} ${fmtPct(c.weight)}` },
              categoryIcon(c.icon ?? c.key),
              h('span.mx-gtext', pick(c, 'short') || pick(c, 'name')),
              h('span.mx-gw.num', fmtPct(c.weight)),
            ),
          ),
        ),
        lastHead,
      ),
      h('tr.mx-heads', cols.map(headBtn)),
    );
  } else thead.append(h('tr.mx-heads', modelHead, cols.map(headBtn), lastHead));

  const tbody = h('tbody');
  const table = h('table.mx', { id: uid, class: grouped ? 'is-grouped' : 'is-single', style: { '--mx-cols': all.length } }, h('caption.sr-only', label), thead, tbody);
  const empty = h('p.mx-empty', { hidden: true }, t('common.toolbar.noMatch'));
  const scroll = h('div.mx-scroll', table);
  const el = h('div.mx-wrap', scroll, empty);
  const win = createWindow(scroll, { rows: () => tbody.rows });

  // ---------- rows ----------
  const rows = new Map();
  function rowOf(m) {
    const tick = h('input.mrow-tick', { type: 'checkbox', 'aria-label': t('common.toolbar.compareAdd', { name: modelLabel(m) }) });
    tick.addEventListener('change', () => {
      if (!toggleCompare(m.id, tick.checked)) tick.checked = false;
    });
    const name = modelName(m);
    name.dataset.relayName = '';
    const tr = h(
      'tr.mx-row',
      { dataset: { id: m.id, modelPanel: m.id } },
      h(
        'th.mx-model',
        { scope: 'row' },
        h(
          'div.mx-m',
          h('span.mx-rank.num'),
          h('label.mx-check', tick),
          vendorIcon(m),
          h('a.mx-name', { href: links.model(m.id), title: t('common.row.openPage', { name: modelLabel(m) }) }, name),
        ),
      ),
      all.map((col) => cell(m.id, col)),
    );
    return tr;
  }

  function cell(id, col) {
    const v = colValue(data, id, col);
    const st = cellState(data, id, col);
    const top = v != null && Math.round(v * 10) === Math.round(best.get(col) * 10);
    const td = h(
      'td.mx-cell',
      {
        class: [`is-${col.kind}`, col === lastCol ? 'mx-last' : null, col.gstart ? 'is-gstart' : null, st ? `is-none is-${st}` : null, top ? 'is-best' : null].filter(Boolean).join(' '),
        dataset: { col: col.key, ground: '' },
        style: st ? null : { background: stepFill(col.kind, v), color: stepInk(v) },
      },
      h('span.mx-v.num', st ? cellMark(st) : fmtScore(v)),
      top ? h('span.mrow-best.mx-best', { 'aria-hidden': 'true' }) : null,
      col.type === 'task' && hasAnomaly(data, id, col.key) ? h('span.mx-flag', { 'aria-hidden': 'true' }) : null,
    );
    // what a screen reader hears besides the number
    if (st) td.setAttribute('aria-label', `${colName(data, col)}：${t(`common.cell.state.${st}`)}`);
    return td;
  }

  // ---------- order, filter ----------
  function refresh() {
    const list = rankBy(data, state.sort ?? by(lastCol));
    const shown = list.filter((e) => isShown(e.id));
    for (const e of shown) {
      let tr = rows.get(e.id);
      if (!tr) rows.set(e.id, (tr = rowOf(e.model)));
      tr.querySelector('.mx-rank').textContent = e.rank != null ? fmtRank(e.rank) : '—';
      tbody.append(tr);
    }
    const want = new Set(shown.map((e) => e.id));
    for (const [id, tr] of rows) if (!want.has(id)) tr.remove();
    empty.hidden = shown.length > 0;
    for (const [key, th] of heads) {
      const on = state.sort === key;
      th.classList.toggle('is-sort', on);
      th.setAttribute('aria-sort', on ? 'descending' : 'none');
      th.querySelector('.mx-sort').setAttribute('aria-pressed', String(on));
      table.querySelectorAll(`td[data-col="${CSS.escape(key)}"]`).forEach((td) => td.classList.toggle('is-sort', on));
    }
    lastHead.classList.toggle('is-sort', state.sort == null);
    syncTicks();
    win.fit();
  }

  function setSort(key) {
    state.sort = key;
    refresh();
  }

  // the ticks follow the compare selection; a ticked row is marked only while the compare mode is on
  function syncTicks() {
    const ids = getCompare();
    const full = isCompareFull();
    const comparing = isComparing();
    for (const [id, tr] of rows) {
      const on = ids.includes(id);
      tr.classList.toggle('is-checked', on && comparing);
      tr.style.setProperty('--cmp', on ? compareIndex(id) : 0);
      const box = tr.querySelector('.mrow-tick');
      box.checked = on;
      box.disabled = !on && full;
      box.title = !on && full ? t('common.toolbar.compareFull') : '';
    }
  }
  onCompareChange(syncTicks);
  onComparingChange(syncTicks);
  onFilterChange(() => refresh());

  // ---------- pointing at a cell ----------
  table.addEventListener('pointermove', (e) => {
    const td = e.target.closest('td.mx-cell');
    if (!td) return hideTip();
    const col = all.find((c) => c.key === td.dataset.col);
    showTip(cellTip(data, td.parentElement.dataset.id, col), { x: e.clientX, y: e.clientY - 6 });
  });
  table.addEventListener('pointerleave', hideTip);
  scroll.addEventListener('scroll', hideTip, { passive: true });

  // ---------- 存为图片: drawn from the data, every shown model in the current order ----------
  function art() {
    const list = rankBy(data, state.sort ?? by(lastCol)).filter((e) => isShown(e.id));
    const head = (col) => (col === lastCol ? (lastCol.type === 'total' ? t('common.score.total') : t('common.matrix.categoryScore')) : fmtRank(col.task.no));
    return matrixArt({
      groups: grouped ? cats.map((c) => ({ name: pick(c, 'short') || pick(c, 'name'), sub: fmtPct(c.weight), span: c.tasks.length })) : [],
      cols: all.map((col) => ({ key: col.key, head: head(col), kind: col.kind, last: col === lastCol })),
      rows: list.map((e) => ({
        model: e.model,
        rank: e.rank,
        cells: Object.fromEntries(
          all.map((col) => {
            const v = colValue(data, e.id, col);
            const st = cellState(data, e.id, col);
            return [col.key, { value: st ? null : v, text: fmtScore(v), mark: st ? cellMark(st) : null, best: !st && v != null && Math.round(v * 10) === Math.round(best.get(col) * 10) }];
          }),
        ),
      })),
    });
  }
  /** The task key of the columns: number and name. */
  const index = () => cols.map((col) => ({ no: fmtRank(col.task.no), text: pick(col.task, 'name') }));

  return {
    el,
    table,
    refresh,
    art,
    index,
    reset() {
      best = bests();
      for (const tr of rows.values()) tr.remove();
      rows.clear();
      refresh();
    },
    get sort() {
      return state.sort;
    },
    get count() {
      return tbody.rows.length;
    },
  };
}
