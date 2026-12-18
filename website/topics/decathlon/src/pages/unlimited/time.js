// 用时 on the 不限时榜 (docs/unlimited.md「用时」): how much time the unlimited run took against the timed answers.
// Two grains, one choice in the panel head (粒度, ?tg=task):
//   整套  one row per model: a bar on the hours of the whole set — the timed answering time as a dashed cyan box
//         (the timed baseline, as in the 不限时 videos), the continuation in lime right after it, on one scale for
//         every model; then the timed time, the total and the ratio.
//   按题  one row per model, one cell per task: the ratio, and under it a small bar with the same two parts on one
//         scale for every task; one not continued (full marks within the limit) says so.
// Rows go by the ratio, highest first; they follow the filter; a click opens the side panel. Pointing at a row or
// a cell tells the times (and, for a task, the score before and after).
//
//   const tb = createTimeBoard({ data });   // data: the unlimited view (core/unlimited.js)
//   tb.el    the panel
import { h, t, pick, getParam, setParams, modelName, vendorIcon, modelLabel, fmtScore, fmtDiff, fmtRank, toHours, fmtHours, fmtMins } from '../../core/index.js';
import { createChoice, isShown, onFilterChange, showTip, hideTip, attachTip } from '../../ui/index.js';
import { dur, reduced, onEnterView, stagger } from '../../motion.js';

const pct = (v, max) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;

export function createTimeBoard({ data }) {
  const U = data.unlimited;
  const cap = U.cap ?? 300; // the scale of a task's bar (minutes)
  const setCap = cap * data.tasks.length; // the scale of the whole set's bar
  let grain = getParam('tg') === 'task' ? 'task' : 'set';
  const ids = () => U.ids.filter((id) => isShown(id) && (grain === 'task' || U.time(id)))
    .sort((a, b) => (U.time(b)?.ratio ?? -1) - (U.time(a)?.ratio ?? -1) || (U.time(b)?.total ?? 0) - (U.time(a)?.total ?? 0));

  const grainChoice = createChoice({
    label: t('unlimited.time.grain'),
    options: ['set', 'task'].map((k) => ({ value: k, text: t(`unlimited.time.${k}`) })),
    value: grain,
    onPick: (k) => {
      grain = k;
      setParams({ tg: k === 'task' ? k : null });
      paint({ animate: true });
    },
  });
  const body = h('div.un-time-body');
  const legend = h('p.cost-legend.un-time-legend');
  const el = h(
    'section.st-panel.un-time',
    { 'aria-labelledby': 'un-time-title' },
    h(
      'div.lb-board-head',
      h('h2.lb-board-title#un-time-title', h('span.st-pair', h('span.st-eyebrow', t('unlimited.time.eyebrow')), h('span', t('unlimited.time.title'))), h('span.lb-q', t('unlimited.time.q'))),
      h('div.lb-board-tools', h('p.lb-mx-hint.st-field', t('unlimited.time.order')), grainChoice.el),
    ),
    body,
    legend,
  );

  const key = (cls) => h(`i.un-key.${cls}`, { 'aria-hidden': 'true' });
  function paintLegend() {
    const anyKept = U.ids.some((id) => data.tasks.some((k) => U.taskTime(id, k.key)?.kept));
    legend.replaceChildren(
      ...[
      h('span.cost-legend-item', key('is-base'), t('unlimited.time.legendBase')),
      h('span.cost-legend-item', key('is-ext'), t('unlimited.time.legendExt')),
      grain === 'task' && anyKept ? h('span.cost-legend-item', h('i.un-kept-mark', { 'aria-hidden': 'true' }, '='), t('unlimited.time.legendKept')) : null,
      ].filter(Boolean),
    );
  }

  // a two-part bar: the timed part (dashed cyan box), the continuation (lime) after it, on 0 … max
  function bar(orig, total, max, cls = '') {
    return h(
      `span.un-bar${cls}`,
      { 'aria-hidden': 'true', style: { '--b': pct(orig, max), '--e': pct(total - orig, max) } },
      h('i.un-bar-base'),
      h('i.un-bar-ext'),
    );
  }

  // ---------- 整套: one row per model ----------
  function setRows() {
    const ticks = [];
    for (let v = 0; v < setCap / 60; v += 10) ticks.push(v);
    const axis = h(
      'div.un-axis',
      { 'aria-hidden': 'true' },
      ticks.map((v) => h('span.un-tick', { style: { '--x': pct(v * 60, setCap) } }, String(v))),
    );
    const head = h(
      'div.un-row.un-row-head',
      { 'aria-hidden': 'true' },
      h('span.un-name', t('unlimited.time.head.model')),
      h('span.un-plot', axis),
      h('span.un-v', t('unlimited.time.head.orig')),
      h('span.un-v', t('unlimited.time.head.total')),
      h('span.un-v.un-ratio', t('unlimited.time.head.ratio')),
    );
    const list = h(
      'ol.un-rows',
      ids().map((id) => {
        const m = data.model(id);
        const tm = U.time(id);
        const li = h(
          'li.un-row',
          { dataset: { id, modelPanel: id } },
          h('span.un-name', vendorIcon(m), modelName(m)),
          h('span.un-plot', bar(tm.original, tm.total, setCap)),
          h('span.un-v.num', fmtHours(toHours(tm.original))),
          h('b.un-v.num', fmtHours(toHours(tm.total))),
          h('b.un-v.un-ratio.num', `${tm.ratio.toFixed(2)}×`),
          h('span.sr-only', t('unlimited.time.aria', { name: modelLabel(m), orig: fmtHours(toHours(tm.original)), total: fmtHours(toHours(tm.total)), ratio: tm.ratio.toFixed(2) })),
        );
        attachTip(li.querySelector('.un-plot'), () => t('unlimited.time.rowTip', { name: modelLabel(m), orig: fmtHours(toHours(tm.original)), total: fmtHours(toHours(tm.total)), ratio: tm.ratio.toFixed(2) }));
        return li;
      }),
    );
    return h('div.un-set', { role: 'group', 'aria-label': t('unlimited.time.label') }, head, list);
  }

  // ---------- 按题: one cell per task ----------
  function taskGrid() {
    const tasks = data.tasks;
    const thead = h(
      'thead',
      h(
        'tr',
        h('th.un-tm-model', { scope: 'col' }, t('unlimited.time.head.model')),
        tasks.map((k, i) =>
          h(
            'th.un-tm-head',
            { scope: 'col', class: [`is-${k.kind}`, i === 0 || tasks[i - 1].category !== k.category ? 'is-gstart' : null].filter(Boolean).join(' '), title: pick(k, 'name') },
            h('span.un-tm-no.num', fmtRank(k.no)),
            h('span.un-tm-short', pick(k, 'short') || pick(k, 'name')),
          ),
        ),
      ),
    );
    const tbody = h(
      'tbody',
      ids().map((id) => {
        const m = data.model(id);
        return h(
          'tr.un-tm-row',
          { dataset: { id, modelPanel: id } },
          h('th.un-tm-model', { scope: 'row' }, h('span.un-name', vendorIcon(m), modelName(m))),
          tasks.map((k, i) => {
            const tt = U.taskTime(id, k.key);
            return h(
              'td.un-tm-cell',
              { dataset: { task: k.key }, class: [tt?.kept ? 'is-kept' : null, i === 0 || tasks[i - 1].category !== k.category ? 'is-gstart' : null].filter(Boolean).join(' ') },
              tt ? h('span.un-tm-v.num', tt.kept ? '=' : `${(tt.ratio ?? 1).toFixed(1)}×`) : h('span.un-tm-v', '—'),
              tt ? bar(tt.original, tt.total, cap, '.is-mini') : null,
              tt ? h('span.sr-only', `${pick(k, 'name')}：${t('unlimited.time.cellTime', { orig: fmtMins(tt.original), total: fmtMins(tt.total), ratio: (tt.ratio ?? 1).toFixed(2) })}`) : null,
            );
          }),
        );
      }),
    );
    const table = h('table.un-tm', { 'aria-label': t('unlimited.time.label') }, thead, tbody);
    table.addEventListener('pointermove', (e) => {
      const td = e.target.closest('td.un-tm-cell');
      if (!td) return hideTip();
      showTip(cellTip(td.parentElement.dataset.id, td.dataset.task), { x: e.clientX, y: e.clientY - 6 });
    });
    table.addEventListener('pointerleave', hideTip);
    const scroll = h('div.un-tm-scroll', table);
    scroll.addEventListener('scroll', hideTip, { passive: true });
    return h('div.un-task', h('p.un-tm-note.st-field', t('unlimited.time.taskHead')), scroll);
  }

  function cellTip(id, key) {
    const k = data.task(key);
    const tt = U.taskTime(id, key);
    const lines = [h('b', modelLabel(data.model(id))), h('span', `${fmtRank(k.no)} ${pick(k, 'name')}`)];
    if (tt) {
      lines.push(h('span', t('unlimited.time.cellTime', { orig: fmtMins(tt.original), total: fmtMins(tt.total), ratio: (tt.ratio ?? 1).toFixed(2) })));
      if (tt.kept) lines.push(h('span.site-tip-note', t('unlimited.time.cellKept')));
    }
    const main = U.mainOf(id, key);
    const score = data.score(id).tasks?.[key];
    if (main != null && score != null) lines.push(h('span', t('unlimited.time.cellScore', { main: fmtScore(main), score: fmtScore(score), gain: fmtDiff(U.gainOf(id, key)) })));
    return h('span.site-tip-lines', lines);
  }

  // ---------- painting; the bars grow from the left the first time the panel is on screen ----------
  let shown = false;
  function grow(root) {
    const bars = [...root.querySelectorAll('.un-bar')];
    if (reduced() || !bars.length) return;
    const step = stagger('row', bars.length, 360);
    bars.forEach((b, i) => {
      b.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: dur('power'), delay: i * step, easing: 'cubic-bezier(0.2,0.8,0.2,1)', fill: 'backwards' });
    });
  }
  function paint({ animate = false } = {}) {
    hideTip();
    const next = grain === 'task' ? taskGrid() : setRows();
    body.replaceChildren(next);
    paintLegend();
    if (shown && animate) grow(next);
  }
  paint();
  onEnterView(el, () => {
    shown = true;
    grow(body);
  });
  onFilterChange(() => paint());

  return { el };
}
