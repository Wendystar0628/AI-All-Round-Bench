// 排行总榜 /leaderboard/ (docs/leaderboard.md), mounted into the page by main.js; the 不限时榜 /unlimited/
// (docs/unlimited.md) mounts the same boards locked to the unlimited line.
// Page head with three figures → sticky toolbar (不限时 switch, 筛选 and 对比, view switch,
// sort, weights, download) → one panel: the weight sandbox and the axis bar
// (sticky) over one row per model. Five row views; rows keep their order
// across views (only the sort moves them). The compare view is entered from
// the toolbar's compare tray, and leaving the compare mode leaves it. View,
// sort, ticks, filter, custom weights, grain, the 不限时 switch and the open side panel live in
// the address. When the data
// carries test costs, every row also shows its cost right of the score
// (ui/cost.js), with the conversion rule as a second foot line.
// Sorting by a part of the total (a kind or a category) turns the big number
// into that part's score, with the total beside it in small grey; the total and
// pass views then draw that part (rows.js). Sorting by cost draws the cost.
//
// 不限时 (data/unlimited.json, core/unlimited.js): the switch at the head of the toolbar puts the boards on the
// unlimited line in place — one data object (switchable) changes under them. Only the models with unlimited scores
// stay (the rest fold away), ranks are among them, and the total view draws the main-line total in violet with the
// gain in lime after it; the resource columns become the timed answering time, the whole time and their ratio; the
// frontier plots the score against the time; the matrix and the side panel show the unlimited scores. Switched
// off, everything is as before. ?run=unlimited keeps it on in the address.
import './style.css';
import { registerShortcut, setPanelOrder, setPanelData } from '../../shell/index.js';
import { h, t, pick, links, getParam, setParams, fmtDate, fmtScore, fmtRank, fmtDiff, progress, modelLabel, iconURL, DASH, unlimitedView, switchable, toHours, fmtHours, bundle } from '../../core/index.js';
import { createToolbar, createChoice, createModelList, scoreTable, getCompare, onCompareChange, onComparingChange, isShown, onFilterChange, filterCount, showTip, hideTip, hasCosts, hasApiCosts, costTip, costSourceNote, costLegend, COST_MODES, getCostMode, setCostMode, repoLink, videosLink, challengeFacts, guideLines, costOf, costKey, fmtCNY, fmtTokenValue, fillCostCells } from '../../ui/index.js';
import { exportButton, rankingArt, chartBody } from '../../charts/index.js';
import { dur, css, reduced, stagger, isInView, play } from '../../motion.js';
import { scramble } from '../../vendor/stellar/fx.js';
import { VIEWS, RESOURCES, DIRS, compute, officialWeights, isOfficial, parseWeights, formatWeights, sortKeys, resourceKeys, isResourceSort, isPartSort, defaultDir, isTop } from './model.js';
import { createRows, axisChanges } from './rows.js';
import { createAxis } from './axis.js';
import { createCompare } from './compare.js';
import { createSandbox } from './sandbox.js';
import { createMatrix } from '../../ui/matrix.js';
import { createFrontier } from './frontier.js';

/** No board to show (no data, or no unlimited scores): the head's figures go, one sentence takes the page slot. */
export function mountNoData(text) {
  const main = document.querySelector('main');
  for (const k of ['facts', 'figs']) main.querySelector(`[data-slot="${k}"]`)?.replaceChildren();
  main
    .querySelector('[data-slot="page"]')
    .replaceChildren(h('div.lb-nodata', h('span.lb-nodata-art', { 'aria-hidden': 'true', style: { '--art': `url("${iconURL.decor('orbit/orbit-nested')}")` } }), h('p', text)));
}

/**
 * base: loadData()'s object. unl: data/unlimited.json (core/unlimited.js loadUnlimited) or null.
 * locked: the 不限时榜 — always on the unlimited line, no switch, nothing in the address.
 * afterBoard: elements the page puts right under the ranking board (the 不限时榜's time board).
 */
export function mountLeaderboard({ data: base, unl = null, locked = false, afterBoard = [] }) {
  const main = document.querySelector('main');
  const slot = main.querySelector('[data-slot="page"]');
  const factsEl = main.querySelector('[data-slot="facts"]');
  const figsEl = main.querySelector('[data-slot="figs"]');
  const noticeSlot = main.querySelector('[data-slot="notice"]');

  // ---------------- the line shown: main or unlimited (one data object the boards keep) ----------------
  const view = unlimitedView(base, unl);
  let run = view && (locked || getParam('run') === 'unlimited') ? 'unlimited' : 'main';
  const data = switchable(base);
  if (run === 'unlimited') data.use(view);
  if (!locked && run === 'main' && getParam('run')) setParams({ run: null });
  setPanelData(run === 'unlimited' ? view : null);

  // ---------------- state (from the address) ----------------
  const withApi = hasApiCosts(base);
  if (withApi && COST_MODES.includes(getParam('cost'))) setCostMode(getParam('cost'));
  let sorts = sortKeys(data);
  const view0 = getParam('view') === 'compare' || VIEWS.includes(getParam('view')) ? getParam('view') : 'total';
  const w0 = parseWeights(data, getParam('w'));
  const sort0 = sorts.includes(getParam('sort')) ? getParam('sort') : 'total';
  const state = {
    view: view0,
    lastRowView: view0 === 'compare' ? 'total' : view0,
    sort: sort0,
    dir: DIRS.includes(getParam('dir')) ? getParam('dir') : defaultDir(sort0),
    cols: getParam('cols') === 'task' ? 'task' : 'category',
    sliders: w0 ?? officialWeights(data),
    custom: !!w0 && !isOfficial(data, w0),
    dragging: false,
  };
  let C = compute(data, state);
  let frozen = null; // ranks shown while a slider is being dragged
  const computed = () => C;

  // the resource columns right of the score: the test costs (main line) or the times (unlimited line)
  const withCost = hasCosts(base) || !!view;
  const costsNow = () => !data.unlimited && hasCosts(base);
  const sortName = (k) =>
    k === 'total' ? t('common.score.total') : k === 'standard' || k === 'design' ? t(`common.kind.${k}`) : isResourceSort(k) ? t(`leaderboard.sort.${k}`) : pick(data.category(k), 'name');
  const viewName = (v) => t(`leaderboard.views.${v}`);
  // the short name in the score column head: 主动设计题, 数学推理 …
  const sortShort = (k) => pick(data.category(k) ?? {}, 'short') || sortName(k);
  const totalName = () => (state.custom ? t('common.score.custom') : t('common.score.total'));
  const cap = view?.unlimited.cap ?? null;

  // ---------------- page head ----------------
  // the unlimited line's figures: its models (of all ranked), the tasks
  function headFacts() {
    if (!data.unlimited) return challengeFacts(data);
    const all = challengeFacts(base)[0].value;
    return [
      { value: String(data.order.length), label: t('leaderboard.unl.figs.models'), sub: t('leaderboard.unl.figs.modelsSub', { n: all }) },
      { value: String(data.tasks.length), label: t('common.figs.tasks'), sub: t('common.figs.cats', { n: data.categories.length }) },
    ];
  }
  function paintHead({ animate = false } = {}) {
    const date = data.unlimited ? data.unlimited.updated || data.updated : data.updated;
    factsEl.replaceChildren(
      ...[
        h('li', h('time', { datetime: date }, t(data.unlimited ? 'leaderboard.unl.updated' : 'leaderboard.facts.updated', { date: fmtDate(date) }))),
        locked ? h('li', h('a', { href: links.leaderboard() }, t('leaderboard.unl.toMain'))) : null,
        h('li', repoLink()),
        h('li', videosLink()),
      ].filter(Boolean),
    );
    // the scale of the challenge: models, tasks (and categories), the per-task time limit (ui/facts.js, also on the posters)
    figsEl.replaceChildren(...headFacts().map((f) => h('div', h('b.num', { 'data-fig': '' }, f.value), h('span', f.label), f.sub ? h('small', f.sub) : null)));
    if (animate && !reduced()) figsEl.querySelectorAll('[data-fig]').forEach((b, i) => setTimeout(() => scramble(b, dur('scramble')), i * 40));
  }
  paintHead();

  // ---------------- toolbar ----------------
  const currentIds = () => [...list.el.querySelectorAll(':scope > li.mrow')].map((li) => li.dataset.id);
  const csvTable = () => {
    let entries;
    if (state.view === 'compare') entries = getCompare().filter((id) => data.model(id)).map((id) => ({ id, model: data.model(id), rank: C.info.get(id)?.totalRank ?? null }));
    else entries = currentIds().map((id) => ({ id, model: data.model(id), rank: C.info.get(id)?.sortRank ?? null }));
    const table = scoreTable(data, entries, { weights: state.custom ? C.weights : undefined });
    if (!data.unlimited) return table;
    // the unlimited line: its own file name, a first line saying what it is, the main-line total, the gain and the times
    const U = data.unlimited;
    const columns = [...table.columns, ...['main', 'gain', 'orig', 'total', 'ratio'].map((k) => ({ key: `u:${k}`, label: t(`leaderboard.unl.csv.${k}`) }))];
    const rows = table.rows.map((row, i) => {
      const id = entries[i].id;
      const tm = U.time(id);
      return { ...row, 'u:main': U.mainOf(id, 'total'), 'u:gain': U.gainOf(id, 'total'), 'u:orig': tm?.original, 'u:total': tm?.total, 'u:ratio': tm?.ratio };
    });
    const preface = [t('leaderboard.unl.csv.preface'), table.preface].filter(Boolean).join(' ');
    return { columns, rows, preface, filename: `ai-decathlon-unlimited-scores-${data.updated || 'data'}.csv` };
  };
  // JSON: the main-line bundle, or the unlimited line with the models and tasks it refers to
  const jsonOf = () => (data.unlimited ? { updated: data.unlimited.updated, condition: { cap_minutes: cap }, models: data.models, tasks: data.categories, unlimited: unl } : bundle());
  // the view row is long (six views, sort, weights, download): let it wrap on narrow windows
  const jsonName = () => (data.unlimited ? `ai-decathlon-unlimited-scores-${data.unlimited.updated || 'data'}.json` : undefined);
  const tb = createToolbar({ data, download: { csv: csvTable, json: jsonOf, jsonName }, wrap: true });

  // 不限时: a switch at the head of the toolbar, on every board below at once (not on the 不限时榜, which is always on)
  const runSwitch = view && !locked ? h(
    'button.st-btn.ctl-btn.lb-run',
    { type: 'button', role: 'switch', 'aria-checked': String(run === 'unlimited'), 'aria-keyshortcuts': 'U', title: t('leaderboard.unl.switchTitle', { n: view.order.length }) },
    h('b.lb-run-k', t('leaderboard.unl.switch')),
    h('span.lb-run-track', { 'aria-hidden': 'true' }, h('span.lb-run-knob')),
  ) : null;
  runSwitch?.addEventListener('click', () => setRun(run === 'unlimited' ? 'main' : 'unlimited'));
  if (runSwitch) tb.slots.lead.append(runSwitch);

  // the toolbar's choices (ui/choice.js): 图表 opens the five views, each with the question it answers and its key;
  // 排序 opens the sort keys in three groups; the direction is one button beside it (the column heads flip it too)
  const viewChoice = createChoice({
    label: t('leaderboard.views.label'),
    options: VIEWS.map((v, i) => ({ value: v, text: viewName(v), note: t(`leaderboard.viewQ.${v}`), key: String(i + 1) })),
    value: state.view,
    onPick: (v) => switchView(v),
  });
  const sortGroup = (k) => t(`leaderboard.sort.group.${isResourceSort(k) ? (data.unlimited ? 'time' : 'resource') : k === 'total' || k === 'standard' || k === 'design' ? 'score' : 'category'}`);
  // its options follow the line (the resource sorts differ), so it is rebuilt on a switch
  const makeSortChoice = () => createChoice({ label: t('leaderboard.sort.label'), options: sorts.map((k) => ({ value: k, text: sortName(k), group: sortGroup(k) })), value: state.sort, onPick: (k) => setSort(k) });
  let sortChoice = makeSortChoice();
  const dirLab = h('span');
  const dirArrow = h('i.lb-arrow', { 'aria-hidden': 'true' });
  const dirBtn = h('button.st-btn.ctl-btn.lb-dir', { type: 'button', onclick: () => setSort(state.sort, state.dir === 'asc' ? 'desc' : 'asc') }, dirArrow, dirLab);
  const sortCtl = h('div.ctl.lb-sort', sortChoice.el, dirBtn);
  tb.slots.start.append(viewChoice.el, sortCtl);

  const wBtn = h(
    'button.st-btn.ctl-btn.lb-wbtn',
    { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'lb-sandbox', 'aria-keyshortcuts': 'W', title: t('leaderboard.sandbox.buttonTitle') },
    t('leaderboard.sandbox.button'),
  );
  wBtn.addEventListener('click', () => toggleSandbox());
  // weights and download sit at the right end of the toolbar's one row
  tb.slots.end.prepend(wBtn);

  // ---------------- the board ----------------
  const eyebrow = h('span.st-eyebrow');
  const vTitle = h('span.lb-vtitle');
  const question = h('span.lb-q');
  // 存为图片: the whole board as a poster, every model in the current order and scope (charts/poster.js)
  const exportBtn = exportButton({ poster: () => boardPoster(), filename: () => `ai-decathlon-${data.unlimited ? 'unlimited' : 'leaderboard'}${state.custom ? '-custom' : ''}` });
  // board head: the title left; right, the choices 开销 (cost basis) and 粒度 (matrix and compare grain), then 存为图片
  const choiceOf = (label, keys, current, text, onPick) => createChoice({ label, options: keys.map((k) => ({ value: k, text: text(k) })), value: current, onPick });
  const costChoice = hasCosts(base) && withApi ? choiceOf(t('leaderboard.costMode.label'), COST_MODES, getCostMode(), (k) => t(`leaderboard.costMode.${k}`), (k) => setCost(k)) : null;
  const colsChoice = choiceOf(t('leaderboard.cols.label'), ['category', 'task'], state.cols, (k) => t(`leaderboard.cols.${k}`), (k) => setCols(k));
  const costCtl = costChoice?.el ?? null;
  const colsSeg = colsChoice.el;
  const boardHead = h('div.lb-board-head', h('h2.lb-board-title#lb-board-title', h('span.st-pair', eyebrow, vTitle), question), h('div.lb-board-tools', costCtl, colsSeg, exportBtn));
  // under the board: the cost marks (○ 订阅折算 ◆ API 标价) on the main line, repainted when the basis changes;
  // on the unlimited line what the two colours of the bars are
  const legendSlot = withCost ? h('div.lb-cost-legend-slot') : null;
  const swatch = (cls) => h(`i.lb-unl-key.${cls}`, { 'aria-hidden': 'true' });
  function unlLegend() {
    // the two colours only where the bars show them: the total view by a score
    const bars = state.view === 'total' && !isResourceSort(state.sort);
    const loss = bars && [...C.info.values()].some((it) => {
      const by = state.sort === 'total' ? 'total' : isPartSort(state.sort) ? state.sort : null;
      const main = by ? data.unlimited.mainOf(it.id, by) : null;
      const v = by === 'total' ? it.total : it.sortValue;
      return main != null && v != null && Math.round(v * 10) < Math.round(main * 10);
    });
    return h(
      'p.cost-legend.lb-cost-legend.lb-unl-legend',
      bars ? h('span.cost-legend-item', swatch('is-main'), t('leaderboard.unl.legendMain')) : null,
      bars ? h('span.cost-legend-item', swatch('is-gain'), t('leaderboard.unl.legendGain')) : null,
      loss ? h('span.cost-legend-item', swatch('is-loss'), t('leaderboard.unl.legendLoss')) : null,
      h('span.cost-legend-item', t('leaderboard.unl.legendTime')),
    );
  }
  const paintLegend = () => legendSlot?.replaceChildren(data.unlimited ? unlLegend() : hasCosts(base) ? costLegend(data, 'p.cost-legend.lb-cost-legend') : '');
  paintLegend();

  const axis = createAxis({ data, state, computed, onFocus: (k) => state.view === 'parts' && rows.setFocus(k) });
  const hRank = h('span.mrow-rank.lb-h-rank');
  const hName = h('span.mrow-name.lb-h-name');
  // sortable column heads (the score and the resource columns): a click sorts by that column; on the column sorted
  // by, it flips the direction. Every head carries an arrow: ↓ / ↑ on the sorted one, a faint ↕ on the others.
  const sortHeads = [];
  const sortHead = (key, cellCls) => {
    const lab = h('span.lb-h-lab');
    const mark = h('i.lb-arrow', { 'aria-hidden': 'true' });
    const btn = h('button.lb-h-sort', { type: 'button', dataset: { key } }, lab, mark);
    btn.addEventListener('click', () => setSort(btn.dataset.key, btn.dataset.key === state.sort ? (state.dir === 'asc' ? 'desc' : 'asc') : defaultDir(btn.dataset.key)));
    sortHeads.push({ btn, lab, mark });
    return h(`span.${cellCls}`, btn);
  };
  const RES_CELL = ['mrow-cost.lb-h-res', 'mrow-tok.lb-h-res', 'mrow-tps.lb-h-res'];
  const hScore = sortHead('total', 'mrow-score.lb-h-score');
  const scoreHead = sortHeads[0];
  const resHeads = withCost ? RES_CELL.map((cls) => sortHead('', cls)) : [];
  // the three resource heads: the costs on the main line, the times on the unlimited line
  function syncResHeads() {
    const keys = resourceKeys(data);
    sortHeads.slice(1).forEach((sh, i) => {
      const k = keys[i] ?? '';
      sh.btn.dataset.key = k;
      sh.btn.disabled = !k;
      sh.lab.textContent = !k ? '' : data.unlimited ? t(`leaderboard.unl.head.${k}`) : t(`common.cost.head.${k}`);
    });
  }
  syncResHeads();
  const headRow = h('div.mrow.mrow-head.lb-axisrow', { class: withCost ? 'has-cost' : null }, h('span.mrow-check'), hRank, h('span.mrow-icon'), hName, h('span.mrow-plot.lb-h-plot', axis.svg), hScore, ...resHeads);

  const sandbox = createSandbox({
    data,
    state,
    onInput: () => weightsInput(),
    onCommit: () => weightsCommit(260),
    onPreset: () => weightsCommit(0),
  });
  const sticky = h('div.lb-sticky', sandbox.el, headRow);
  const ol = h('ol.lb-list');
  const compare = createCompare({ data, state, width: () => rows.width, onBack: () => switchView(state.lastRowView || 'total') });
  // the matrix for screen readers: a real table (the cells on screen are drawn, aria-hidden)
  const srMatrix = h('div.sr-only.lb-sr-matrix');
  const board = h('section.st-panel.lb-board', { class: withCost ? 'has-cost' : null, 'aria-labelledby': 'lb-board-title', dataset: { view: state.view } }, boardHead, sticky, ol, legendSlot, srMatrix, compare.el);
  const foot = h('p.lb-foot.st-field', h('a', { href: links.about('scoring-1') }, t('leaderboard.foot', { n: data.categories.length })));
  // how the test costs are converted (ModelDial weekly quotas, the dollar rate, the date of the quota data)
  const costFoot = hasCosts(base) ? costSourceNote(base, 'div.lb-foot.cost-note.st-field') : null;
  // the unlimited line in one paragraph: what was run, how it is scored, what the times are
  const unlFoot = view
    ? h(
        'div.lb-foot.cost-note.st-field.lb-unl-foot',
        h('p.cost-note-line', t('leaderboard.unl.foot.rules')),
        h('p.cost-note-line', t('leaderboard.unl.foot.times')),
        locked ? null : h('p.cost-note-line', h('a', { href: links.unlimited() }, t('leaderboard.unl.toPage'))),
      )
    : null;
  // 成绩矩阵 under the ranking: models × 13 tasks grouped by category, the total last (ui/matrix.js)
  const matrix = createMatrix({ data, cats: data.categories, last: 'total', label: t('leaderboard.matrix.label') });
  const mxSub = h('span.lb-q', t('leaderboard.matrix.q'));
  const mxBoard = h(
    'section.st-panel.lb-mx',
    { 'aria-labelledby': 'lb-mx-title' },
    h(
      'div.lb-board-head',
      h('h2.lb-board-title#lb-mx-title', h('span.st-pair', h('span.st-eyebrow', t('leaderboard.matrix.eyebrow')), h('span', t('leaderboard.matrix.title'))), mxSub),
      h(
        'div.lb-board-tools',
        h('p.lb-mx-hint.st-field', t('leaderboard.matrix.hint')),
        exportButton({
          poster: () => ({
            kicker: data.unlimited ? 'SCORE MATRIX · UNLIMITED' : 'SCORE MATRIX',
            // The task matrix always uses the published totals, even with the sandbox open.
            ranking: posterNotice('official'),
            title: t('leaderboard.matrix.title'),
            subtitle: [t('common.poster.matrixSub', { tasks: data.tasks.length }), data.unlimited ? t('leaderboard.unl.posterSub') : null].filter(Boolean).join(' │ '),
            facts: headFacts(),
            body: matrix.art(),
            guide: [t('common.poster.matrixRead'), guideLines(data).total, data.unlimited ? t('leaderboard.unl.posterRule') : null, t('common.poster.matrixIndex')].filter(Boolean),
            index: matrix.index(),
          }),
          filename: () => (data.unlimited ? 'ai-decathlon-unlimited-matrix' : 'ai-decathlon-score-matrix'),
        }),
      ),
    ),
    matrix.el,
  );
  matrix.refresh();
  // 成绩与开销 under the ranking: a measure on y (纵轴, the keys of 排序) against the test cost on x, with the Pareto
  // frontier (frontier.js); its 开销 choice is the board's basis, picked from either place. On the unlimited line
  // it is 成绩与用时: the time on x.
  const frontier = withCost ? createFrontier({ data, weights: () => (state.custom ? C.weights : undefined) }) : null;
  const frCost = frontier && hasCosts(base) && withApi ? choiceOf(t('leaderboard.costMode.label'), COST_MODES, getCostMode(), (k) => t(`leaderboard.costMode.${k}`), (k) => setCost(k)) : null;
  const frEyebrow = h('span.st-eyebrow');
  const frTitle = h('span');
  const frQ = h('span.lb-q');
  const frBoard = frontier
    ? h(
        'section.st-panel.lb-fr',
        { 'aria-labelledby': 'lb-fr-title' },
        h(
          'div.lb-board-head',
          h('h2.lb-board-title#lb-fr-title', h('span.st-pair', frEyebrow, frTitle), frQ),
          h('div.lb-board-tools', frontier.measure, frCost?.el ?? null, exportButton({ poster: () => frontierPoster(), filename: () => (data.unlimited ? 'ai-decathlon-score-time' : 'ai-decathlon-score-cost') })),
        ),
        frontier.el,
      )
    : null;
  const unlNotice = h('div.lb-run-notice');
  slot.replaceChildren(tb.el, unlNotice, board, ...afterBoard, ...(frBoard ? [frBoard] : []), mxBoard, foot, ...(costFoot ? [costFoot] : []), ...(unlFoot ? [unlFoot] : []));
  frontier?.update();

  // ---------------- rows ----------------
  // the resource cells: the test cost, tokens and TPS on the main line; the timed answering time, the whole time
  // and their ratio on the unlimited line
  function fillResources(li, entry, ctx) {
    const U = data.unlimited;
    if (!U) return fillCostCells(li, entry, ctx);
    const tm = U.time(entry.id);
    const cell = (sel, text, cls) => {
      const el = li.querySelector(`:scope > ${sel}`);
      el.classList.toggle('is-none', text == null);
      el.removeAttribute('data-basis');
      el.replaceChildren(h(cls, text ?? DASH));
    };
    cell('.mrow-cost', tm ? fmtHours(toHours(tm.original)) : null, 'span.mrow-tok-v.num.lb-time-v');
    cell('.mrow-tok', tm ? fmtHours(toHours(tm.total)) : null, 'b.mrow-cost-v.num.lb-time-v');
    cell('.mrow-tps', tm ? `${tm.ratio.toFixed(2)}×` : null, 'span.mrow-tok-v.num.lb-ratio-v');
    if (tm) ctx.sr.textContent = t('leaderboard.unl.srAppend', { text: ctx.sr.textContent, orig: fmtHours(toHours(tm.original)), total: fmtHours(toHours(tm.total)), ratio: tm.ratio.toFixed(2) });
  }
  const list = createModelList(ol, {
    data,
    kind: 'series',
    cost: withCost,
    resources: fillResources,
    rank: (cell, entry, ctx) => paintRow(ctx.row, entry, ctx),
    plot: (cell, entry, ctx) => rows.plot(cell, entry, ctx),
    empty: t('common.toolbar.noMatch'),
  });
  const rows = createRows({ data, state, computed, list, sortLabel: sortName });

  function entries({ keepOrder = false } = {}) {
    const ids = keepOrder ? currentIds() : C.order.filter(isShown);
    const part = isPartSort(state.sort);
    return ids.map((id) => {
      const it = C.info.get(id);
      const rank = frozen ? frozen.info.get(id)?.totalRank ?? null : it.totalRank;
      // the big number: the part sorted by (its best highlighted), else the total
      if (part) return { id, model: it.model, value: it.sortValue, rank, ranked: it.total != null, best: it.status === 'ranked' && isTop(it.sortValue, C.best.sort) };
      return { id, model: it.model, value: it.total, rank, ranked: it.total != null };
    });
  }

  // rank cell (the shared rank hook): the place in the current order (sort and direction); sorted by the total from the
  // top, the custom-weights move beside it. Sorted by a part, the score cell gets the total in small grey before it.
  function paintRow(li, entry, ctx) {
    const src = frozen ?? C;
    const it = src.info.get(entry.id);
    const now = C.info.get(entry.id);
    if (!it || !now) return;
    const rankCell = li.querySelector('.mrow-rank');
    const sr = li.querySelector('.mrow-sr');
    const name = modelLabel(it.model);
    const rank = it.sortRank;
    const byTotal = state.sort === 'total' && state.dir === 'desc';
    const sub = byTotal && state.custom && rank != null && it.delta ? `${it.delta > 0 ? '▲' : '▼'}${Math.abs(it.delta)}` : '';
    if (isPartSort(state.sort)) li.querySelector('.mrow-score')?.prepend(h('small.lb-tot', fmtScore(now.total)));
    if (rank != null) {
      const before = li.dataset.sub ?? '';
      const small = sub ? h('small.lb-rank-sub', { class: it.delta > 0 ? 'is-up' : 'is-down' }, sub) : null;
      rankCell.replaceChildren(...[h('b.lb-rank-n', fmtRank(rank)), small].filter(Boolean));
      if (small && before !== sub && !ctx.first && !reduced()) small.classList.add('st-in-wipe');
      li.dataset.sub = sub;
    } else {
      // no value by this sort: a dash for a fully scored model, 评测中 for one still being tested
      rankCell.replaceChildren(it.status === 'ranked' ? h('b.lb-rank-n', DASH) : h('span.st-state.is-draft', t('common.score.pending')));
      li.dataset.sub = '';
    }
    // what a screen reader hears for the row
    const score = fmtScore(now.total);
    const by = sortName(state.sort);
    const label = totalName();
    if (state.sort === 'total') {
      if (rank != null) sr.textContent = t('leaderboard.row.aria', { rank, name, label, score });
    } else if (rank == null) sr.textContent = t('leaderboard.row.ariaSortNone', { by, name, label, score });
    else if (isResourceSort(state.sort)) sr.textContent = t('leaderboard.row.ariaMetric', { by, rank, name, value: RESOURCES[state.sort].fmt(it.sortValue), label, score });
    else sr.textContent = t('leaderboard.row.ariaSort', { by, rank, name, value: fmtScore(it.sortValue), label, score });
    // the unlimited line: the main-line total and the gain
    const U = data.unlimited;
    if (U && U.mainOf(entry.id, 'total') != null) sr.textContent = t('leaderboard.unl.srMain', { text: sr.textContent, main: fmtScore(U.mainOf(entry.id, 'total')), gain: fmtDiff(U.gainOf(entry.id, 'total')) });
  }

  // ---------------- measuring ----------------
  // the probe has a name line and a cost cell like a real row: at phone width they sit above and below the plot and take its height
  const probe = h('li.mrow', { class: withCost ? 'has-cost' : null }, h('span.mrow-check'), h('span.mrow-rank'), h('span.mrow-icon'), h('span.mrow-name', h('a.mrow-open', ' ')), h('span.mrow-plot'), h('span.mrow-score'), withCost ? h('span.mrow-cost', h('b.mrow-cost-v', ' ')) : null, withCost ? h('span.mrow-tok') : null, withCost ? h('span.mrow-tps') : null);
  function measure() {
    ol.append(probe);
    const hh = probe.querySelector('.mrow-plot').clientHeight;
    probe.remove();
    const changed = rows.measure(headRow.querySelector('.mrow-plot'), hh);
    axis.setWidth(rows.width);
    return changed;
  }

  // ---------------- painting the frame around the rows ----------------
  function paintHeads() {
    const v = state.view;
    eyebrow.textContent = t(`leaderboard.viewsEn.${v}`);
    vTitle.textContent = viewName(v);
    question.textContent = t(`leaderboard.viewQ.${v}`);
    colsSeg.hidden = !(v === 'matrix' || v === 'compare');
    if (costCtl) costCtl.hidden = v === 'compare' || !!data.unlimited;
    if (frCost) frCost.el.hidden = !!data.unlimited;
    const cmp = v === 'compare';
    sortChoice.setDisabled(cmp);
    dirBtn.disabled = cmp;
    sortChoice.el.title = cmp ? t('leaderboard.sort.compareOff') : '';
    dirArrow.dataset.dir = state.dir;
    dirLab.textContent = t(`leaderboard.sort.dir.${state.dir}`);
    // the score head sorts by what the big numbers show: the part sorted by, else the total
    scoreHead.btn.dataset.key = isPartSort(state.sort) ? state.sort : 'total';
    if (cmp) {
      hRank.replaceChildren();
      hName.textContent = t('leaderboard.head.item');
      scoreHead.lab.textContent = t('leaderboard.compare.diffHead');
    } else {
      const sorted = state.sort !== 'total' || state.dir !== defaultDir('total');
      const by = sorted ? h('small.lb-h-by', sortShort(state.sort), h('i.lb-arrow', { 'aria-hidden': 'true', dataset: { dir: state.dir } })) : null;
      hRank.replaceChildren(...[h('span', t('leaderboard.head.rank')), by].filter(Boolean));
      hName.textContent = t('leaderboard.head.model');
      // sorted by a part: its name over the big numbers, the total over the small grey ones
      if (isPartSort(state.sort)) scoreHead.lab.replaceChildren(h('small.lb-tot', totalName()), h('span.lb-h-part', sortShort(state.sort)));
      else scoreHead.lab.textContent = totalName();
    }
    for (const sh of sortHeads) {
      const key = sh.btn.dataset.key;
      const on = !cmp && !!key && key === state.sort;
      sh.btn.disabled = cmp || !key;
      sh.btn.classList.toggle('is-on', on);
      sh.btn.setAttribute('aria-pressed', String(on));
      sh.mark.dataset.dir = cmp ? '' : on ? state.dir : 'off';
    }
    board.dataset.view = v;
    board.classList.toggle('is-by-part', isPartSort(state.sort));
    board.classList.toggle('is-unl', !!data.unlimited);
    // the boards under the ranking say which line they show
    if (frontier) {
      frEyebrow.textContent = t(data.unlimited ? 'leaderboard.unl.frontierEyebrow' : 'leaderboard.frontier.eyebrow');
      frTitle.textContent = t(data.unlimited ? 'leaderboard.unl.frontierTitle' : 'leaderboard.frontier.title');
      frQ.textContent = t(data.unlimited ? 'leaderboard.unl.frontierQ' : 'leaderboard.frontier.q');
    }
    mxSub.textContent = t(data.unlimited ? 'leaderboard.unl.matrixQ' : 'leaderboard.matrix.q');
    // the foot: how the test costs are converted on the main line, what the unlimited line is on that line
    if (costFoot) costFoot.hidden = !!data.unlimited;
    if (unlFoot) unlFoot.hidden = !data.unlimited;
    paintLegend();
  }

  // 图表 shows the current view; the compare view is not one of its choices, so it reads 对比 with none marked
  function syncViewChoice() {
    viewChoice.set(state.view);
    if (state.view === 'compare') viewChoice.setValueText(viewName('compare'));
  }

  // notices: custom weights under the page head; the unlimited line (what it is, the models it has) right under the
  // toolbar, so turning the switch on or off never moves the switch itself
  let customShown = null;
  function paintNotice() {
    if (customShown === state.custom) return;
    customShown = state.custom;
    noticeSlot.replaceChildren(
      state.custom
        ? h(
            'p.st-notice.lb-notice',
            { 'data-flag': t('leaderboard.notice.flag'), role: 'status', class: reduced() ? null : 'st-in-wipe' },
            h('span', t('leaderboard.notice.text')),
            h('button.st-btn.small', { type: 'button', onclick: () => resetWeights() }, t('leaderboard.sandbox.reset')),
          )
        : '',
    );
  }
  function paintUnlNotice({ animate = false } = {}) {
    if (locked || !data.unlimited) {
      unlNotice.replaceChildren();
      return;
    }
    unlNotice.replaceChildren(
      h(
        'p.st-notice.lb-notice.lb-notice-run',
        { 'data-flag': t('leaderboard.unl.flag'), role: 'status', class: animate && !reduced() ? 'st-in-wipe' : null },
        h('span', t('leaderboard.unl.notice', { n: data.order.length, all: challengeFacts(base)[0].value })),
        h('a.st-btn.small', { href: links.unlimited() }, t('leaderboard.unl.toPage')),
      ),
    );
  }
  paintUnlNotice();

  // ---------------- updates ----------------
  function refresh({ animate = true } = {}) {
    list.update(entries(), { animate });
    setPanelOrder(C.order.filter(isShown));
    paintSrMatrix();
    frontier?.update({ animate });
  }

  function paintSrMatrix() {
    if (state.view !== 'matrix') {
      srMatrix.replaceChildren();
      return;
    }
    const byTask = state.cols === 'task';
    const cols = byTask ? data.tasks : data.categories;
    const label = (k) => (byTask ? `${String(k.no).padStart(2, '0')} ${pick(k, 'name')}` : pick(k, 'name'));
    srMatrix.replaceChildren(
      h(
        'table',
        h('caption', viewName('matrix')),
        h('thead', h('tr', h('th', { scope: 'col' }, t('leaderboard.head.model')), cols.map((k) => h('th', { scope: 'col' }, label(k))))),
        h(
          'tbody',
          C.order.filter(isShown).map((id) => {
            const it = C.info.get(id);
            return h(
              'tr',
              h('th', { scope: 'row' }, modelLabel(it.model)),
              cols.map((k) => {
                const v = byTask ? it.tasks[k.key] : it.cats[k.key];
                return h('td', v == null ? t('common.score.none') : fmtScore(v));
              }),
            );
          }),
        ),
      ),
    );
  }

  // sort = key + direction; a new key starts in its own direction (scores high first, the cost cheapest first)
  function setSort(k, dir = k === state.sort ? state.dir : defaultDir(k)) {
    if (!sorts.includes(k) || (k === state.sort && dir === state.dir)) return;
    state.sort = k;
    state.dir = dir;
    sortChoice.set(k);
    setParams({ sort: k === 'total' ? null : k, dir: dir === defaultDir(k) ? null : dir });
    C = compute(data, state);
    // the score column widens for the grey total (or narrows back): measure the plot first, so the bars morph on the new width
    paintHeads();
    measure();
    if (state.view !== 'compare') axis.render(state.view, { animate: true });
    refresh();
    if (!reduced())
      setTimeout(() => {
        for (const li of list.rows.values()) if (isInView(li)) li.querySelector('.lb-rank-n') && scramble(li.querySelector('.lb-rank-n'), dur('scramble'));
      }, 60);
  }

  function setCols(k) {
    if (k === state.cols) return;
    state.cols = k;
    setParams({ cols: k === 'task' ? k : null });
    if (state.view === 'matrix') {
      axis.render('matrix', { animate: true });
      rows.redrawAll('switch', { from: 'matrix' });
      paintSrMatrix();
    } else if (state.view === 'compare') compare.render({ animate: true });
  }

  // 开销口径：订阅折算 / 纯 API 标价（the amounts, the cost sort and the legend follow）
  function setCost(k) {
    if (k === getCostMode()) return;
    setCostMode(k);
    costChoice?.set(k);
    frCost?.set(k);
    setParams({ cost: k === 'plan' ? null : k });
    C = compute(data, state);
    paintLegend();
    paintHeads();
    if (state.view !== 'compare') axis.render(state.view, { animate: true });
    refresh();
  }

  // 不限时 on or off: the data object changes under every board, which then morph to it in place
  function setRun(next) {
    if (!view || locked || next === run || (next !== 'main' && next !== 'unlimited')) return;
    run = next;
    data.use(run === 'unlimited' ? view : base);
    setParams({ run: run === 'unlimited' ? 'unlimited' : null });
    setPanelData(run === 'unlimited' ? view : null);
    runSwitch?.setAttribute('aria-checked', String(run === 'unlimited'));
    hideTip();
    // the resource sorts differ between the lines; a sort the line does not have goes back to the total
    sorts = sortKeys(data);
    if (!sorts.includes(state.sort)) {
      state.sort = 'total';
      state.dir = defaultDir('total');
      setParams({ sort: null, dir: null });
    }
    const fresh = makeSortChoice();
    sortChoice.el.replaceWith(fresh.el);
    sortChoice = fresh;
    syncResHeads();
    C = compute(data, state);
    tb.refreshData();
    paintHead({ animate: true });
    paintUnlNotice({ animate: true });
    paintHeads();
    measure();
    if (state.view !== 'compare') axis.render(state.view, { animate: true });
    refresh();
    matrix.reset();
    if (state.view === 'compare') compare.render({ animate: true });
    if (!reduced())
      setTimeout(() => {
        for (const li of list.rows.values()) {
          if (!isInView(li)) continue;
          scramble(li.querySelector('.mrow-score'), dur('scramble'));
          const rk = li.querySelector('.lb-rank-n');
          if (rk) scramble(rk, dur('scramble'));
        }
      }, 60);
  }

  let viewToken = 0;
  async function leaveRows() {
    const els = [...list.rows.values()].filter((li) => isInView(li));
    const step = stagger('row', els.length, 120);
    await Promise.all(els.map((li, i) => play(li, [{ opacity: 1, clipPath: 'inset(0)' }, { opacity: 0, clipPath: 'inset(0 0 0 100%)' }], { duration: 'rowOut', easing: 'mech', delay: i * step, fill: 'forwards' })));
    for (const li of els) li.getAnimations().forEach((a) => a.cancel());
  }
  async function leaveCompare() {
    const els = [...compare.el.querySelectorAll('tr.lb-cmp-row')].filter((tr) => isInView(tr));
    const step = stagger('row', els.length, 120);
    await Promise.all(els.map((tr, i) => play(tr, [{ opacity: 1, clipPath: 'inset(0)' }, { opacity: 0, clipPath: 'inset(0 0 0 100%)' }], { duration: 'rowOut', easing: 'mech', delay: i * step, fill: 'forwards' })));
  }
  function rowsComeIn() {
    if (reduced()) return;
    const els = [...list.rows.values()].filter((li) => isInView(li));
    els.forEach((li, i) => {
      li.classList.remove('st-in-come');
      void li.offsetWidth;
      li.style.setProperty('--i', i);
      li.style.animationDelay = `${i * stagger('row', els.length, 300)}ms`;
      li.classList.add('st-in-come');
      li.addEventListener(
        'animationend',
        () => {
          li.classList.remove('st-in-come');
          li.style.animationDelay = '';
        },
        { once: true },
      );
    });
  }

  async function switchView(next) {
    if ((!VIEWS.includes(next) && next !== 'compare') || next === state.view) {
      syncViewChoice();
      return;
    }
    const prev = state.view;
    const my = ++viewToken;
    state.view = next;
    if (next !== 'compare') state.lastRowView = next;
    tb.setCompareView(next === 'compare');
    setParams({ view: next === 'total' ? null : next });
    hideTip();
    rows.setFocus(null);
    syncViewChoice();
    if (next === 'compare') srMatrix.replaceChildren();
    if (next === 'compare') {
      paintHeads();
      board.dataset.view = prev; // rows stay until they have folded away
      axis.render('compare', { animate: axisChanges(prev, 'compare') });
      await leaveRows();
      if (my !== viewToken) return;
      board.dataset.view = 'compare';
      compare.el.hidden = false;
      compare.render({ animate: true });
      return;
    }
    if (prev === 'compare') {
      await leaveCompare();
      if (my !== viewToken) return;
      compare.el.hidden = true;
      paintHeads();
      axis.render(next, { animate: true });
      rows.redrawAll('static');
      rowsComeIn();
      paintSrMatrix();
      setPanelOrder(currentIds());
      return;
    }
    paintHeads();
    axis.render(next, { animate: axisChanges(prev, next) });
    rows.redrawAll('switch', { from: prev });
    paintSrMatrix();
  }

  // ---------------- weights ----------------
  // the weights only change the total: moving them goes back to sorting by the total
  const toTotal = () => setSort('total', defaultDir('total'));
  function weightsInput() {
    toTotal();
    if (!state.dragging) {
      state.dragging = true;
      frozen = C;
    }
    state.custom = !isOfficial(data, state.sliders);
    C = compute(data, state);
    list.update(entries({ keepOrder: true }), { animate: false });
    if (state.view === 'parts' || state.view === 'pass') axis.render(state.view);
    paintHeads();
  }
  let commitTimer = 0;
  function weightsCommit(wait) {
    toTotal();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(() => {
      state.dragging = false;
      frozen = null;
      state.custom = !isOfficial(data, state.sliders);
      C = compute(data, state);
      setParams({ w: state.custom ? formatWeights(data, state.sliders) : null });
      paintHeads();
      paintNotice();
      if (state.view !== 'compare') axis.render(state.view);
      refresh();
    }, reduced() ? 0 : wait);
  }
  function resetWeights() {
    state.sliders = officialWeights(data);
    sandbox.sync();
    weightsCommit(0);
  }
  function toggleSandbox(force) {
    const open = force ?? !sandbox.open;
    if (open === sandbox.open) return;
    wBtn.setAttribute('aria-expanded', String(open));
    wBtn.classList.toggle('is-on', open);
    if (open) {
      sandbox.setOpen(true);
      play(sandbox.el, [{ clipPath: 'inset(0 0 100% 0)', opacity: 0 }, { clipPath: 'inset(0 0 0 0)', opacity: 1 }], { duration: 'expand', easing: 'mech', fill: 'none' });
      // bring it into view when it opened above the screen
      const r = board.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) board.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
    } else {
      play(sandbox.el, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: Math.round(dur('expand') * 0.66), easing: 'mech', fill: 'none' }).then(() => sandbox.setOpen(false));
      if (reduced()) sandbox.setOpen(false);
    }
  }

  // ---------------- 存为图片 ----------------
  // Capture the run and the weights of the exported chart at click time.
  function posterNotice(basis) {
    const weight = data.categories[0].weight;
    const equal = data.categories.every((c) => c.weight === weight);
    const key = basis === 'official' && equal ? 'equal' : basis;
    return {
      run: t(data.unlimited ? 'leaderboard.posterNotice.unlimited' : 'leaderboard.posterNotice.timed'),
      basis: t(`leaderboard.posterNotice.${key}`, { weight }),
      adjust: t('leaderboard.posterNotice.adjust'),
    };
  }

  // the poster of 成绩与开销 (成绩与用时 on the unlimited line): the chart as drawn (measure, basis and filter), the
  // frontier models as the index
  function frontierPoster() {
    const fc = filterCount(data);
    const front = frontier.front();
    const U = data.unlimited;
    return {
      kicker: U ? 'SCORE × TIME' : 'SCORE × COST',
      ranking: posterNotice(!frontier.isTotal() ? 'part' : state.custom ? 'custom' : 'official'),
      title: t(U ? 'leaderboard.unl.frontierTitle' : 'leaderboard.frontier.title'),
      subtitle: [frontier.measureName(), U ? t('leaderboard.unl.posterSub') : t(`leaderboard.costMode.${getCostMode()}`), fc.on ? t('common.filter.some', fc) : t('common.filter.every', fc)].join(' │ '),
      facts: headFacts(),
      body: chartBody(frontier.svg),
      guide: U ? [t('leaderboard.unl.frontierRead'), t('leaderboard.unl.tipFront'), t('leaderboard.unl.posterRule')] : [t('leaderboard.frontier.posterRead'), t('leaderboard.frontier.tipFront')],
      index: front.map((p, i) => ({ no: String(i + 1).padStart(2, '0'), text: `${modelLabel(p.model)}  ${fmtScore(p.y)} │ ${U ? fmtHours(p.x) : fmtCNY(p.x)}` })),
    };
  }

  // the poster of the board: every model in the current order and scope, the total as the bar, the sorted part
  // (a category or a task kind) as its own column, the test cost (with its basis mark), tokens and TPS; on the
  // unlimited line the gain and the times instead of the costs
  function boardPoster() {
    const part = isPartSort(state.sort);
    const U = data.unlimited;
    const cols = [];
    if (part) cols.push({ key: 'part', label: sortShort(state.sort), width: 92, sorted: state.dir });
    if (U) {
      cols.push({ key: 'gain', label: t('leaderboard.unl.head.gain'), width: 72 });
      for (const k of resourceKeys(data)) cols.push({ key: k, label: t(`leaderboard.unl.head.${k}`), width: k === 'ratio' ? 64 : 84, sorted: state.sort === k ? state.dir : null });
    } else if (costsNow()) {
      for (const k of resourceKeys(data)) cols.push({ key: k, label: t(`common.cost.head.${k}`), width: k === 'tps' ? 60 : 96, sorted: state.sort === k ? state.dir : null });
    }
    const rows = C.order
      .filter(isShown)
      .map((id) => {
        const it = C.info.get(id);
        const ranked = it.status === 'ranked';
        const cells = {};
        if (part) cells.part = { text: fmtScore(it.sortValue), best: ranked && isTop(it.sortValue, C.best.sort) };
        if (U) {
          const tm = U.time(id);
          cells.gain = { text: fmtDiff(U.gainOf(id, 'total')) };
          cells.orig = { text: tm ? fmtHours(toHours(tm.original)) : DASH };
          cells.time = { text: tm ? fmtHours(toHours(tm.total)) : DASH };
          cells.ratio = { text: tm ? `${tm.ratio.toFixed(2)}×` : DASH };
        } else if (costsNow()) {
          const cost = costOf(data, id);
          const key = costKey(cost);
          cells.cost = key === 'none' ? { text: DASH, muted: true } : { text: fmtCNY(cost.cny), mark: key };
          cells.tokens = { text: fmtTokenValue(cost?.tokens) };
          cells.tps = { text: cost?.tps == null ? DASH : String(Math.round(cost.tps)) };
        }
        return {
          model: it.model,
          rank: ranked ? (it.sortRank ?? DASH) : null,
          value: it.total,
          // the unlimited line: the bar splits at the timed total (violet), the gain in lime (official weights only)
          base: U && !state.custom ? U.mainOf(id, 'total') : null,
          scoreText: fmtScore(it.total),
          best: ranked && isTop(it.total, C.best.total),
          note: it.total == null ? t('common.score.progress', progress(data, id)) : '',
          cells,
        };
      });
    const G = guideLines(data);
    const fc = filterCount(data);
    const reading = t('common.poster.reading', { sort: sortName(state.sort), dir: t(`leaderboard.sort.dir.${state.dir}`), models: fc.on ? t('common.filter.some', fc) : t('common.filter.every', fc) });
    return {
      kicker: U ? 'LEADERBOARD · UNLIMITED' : 'LEADERBOARD',
      ranking: posterNotice(state.custom ? 'custom' : 'official'),
      title: t(U ? 'leaderboard.unl.posterTitle' : 'leaderboard.title'),
      subtitle: [reading, U ? t('leaderboard.unl.posterSub') : costsNow() ? t(`leaderboard.costMode.${getCostMode()}`) : null, state.custom ? t('common.poster.custom') : null].filter(Boolean).join(' │ '),
      facts: headFacts(),
      body: rankingArt({ rows, cols, heads: { rank: t('common.csv.rank'), name: t('common.csv.model'), score: t('common.score.total'), scoreSorted: state.sort === 'total' ? state.dir : null } }),
      guide: U ? [`${G.total}${G.pass}`, t('leaderboard.unl.posterRule'), t('leaderboard.unl.posterGain'), G.best] : [`${G.total}${G.pass}`, G.rules, G.best, ...(costsNow() ? G.cost : [])],
    };
  }

  // ---------------- events ----------------
  onFilterChange(() => {
    if (state.view !== 'compare') refresh();
    else frontier?.update({ animate: true });
  });
  // the tray's 查看对比 enters the compare view, its 返回榜单 goes back to the rows; leaving the compare mode leaves it too
  tb.on('compare', () => switchView(state.view === 'compare' ? state.lastRowView : 'compare'));
  onComparingChange((on) => {
    if (!on && state.view === 'compare') switchView(state.lastRowView);
    else if (state.view === 'kinds') rows.redrawAll('update');
  });
  onCompareChange((ids) => {
    setParams({ cmp: ids });
    if (state.view === 'compare') compare.render();
    else if (state.view === 'kinds') rows.redrawAll('update');
  });

  // the unlimited line's resource cells: the times of the whole set and of each task kind
  function timeTip(id) {
    const U = data.unlimited;
    const tm = U.time(id);
    if (!tm) return '';
    return h(
      'span.cost-tip',
      h('b', `${modelLabel(data.model(id))} │ ${t('leaderboard.unl.head.time')} ${fmtHours(toHours(tm.total))}`),
      h('span', t('leaderboard.unl.tipTimeSet', { orig: fmtHours(toHours(tm.original)), total: fmtHours(toHours(tm.total)), ratio: tm.ratio.toFixed(2) })),
    );
  }

  // tooltip for the graphics; the breakdown focuses the category under the pointer
  ol.addEventListener('pointermove', (e) => {
    const li = e.target.closest('li.mrow');
    // the cost and token cells: plan, token total, conversion basis note (ui/cost.js); on the unlimited line the times
    if (li && e.target.closest('.mrow-cost, .mrow-tok, .mrow-tps')) {
      if (state.view === 'parts') rows.setFocus(null);
      showTip(data.unlimited ? timeTip(li.dataset.id) : costTip(data, li.dataset.id), { x: e.clientX, y: e.clientY - 8 });
      return;
    }
    if (!li || !e.target.closest('.mrow-plot')) {
      hideTip();
      if (state.view === 'parts') rows.setFocus(null);
      return;
    }
    if (state.view === 'parts') rows.setFocus(e.target.closest('.lb-seg')?.dataset.cat ?? null);
    showTip(rows.tip(li, e.target), { x: e.clientX, y: e.clientY - 8 });
  });
  ol.addEventListener('pointerleave', () => {
    hideTip();
    if (state.view === 'parts') rows.setFocus(null);
  });
  ol.addEventListener('focusin', (e) => {
    const li = e.target.closest('li.mrow');
    if (li) showTip(rows.tip(li, null), li.querySelector('.mrow-plot'));
  });
  ol.addEventListener('focusout', () => hideTip());
  // a click on a row (the matrix cells included) opens the side panel through the row's
  // data-model-panel (shell/panel.js), in the order set by setPanelOrder; the name is a link to the model page

  // keyboard: 1–5 views, W weights, F filter, C compare, U 不限时 (listed under "本页" in the ? sheet)
  VIEWS.forEach((v, i) => registerShortcut({ key: String(i + 1), label: t('leaderboard.keys.view', { name: viewName(v) }), handler: () => switchView(v) }));
  registerShortcut({ key: 'w', label: t('leaderboard.keys.weights'), handler: () => toggleSandbox() });
  registerShortcut({ key: 'f', label: t('common.toolbar.keyFilter'), handler: () => tb.toggleFilter() });
  registerShortcut({ key: 'c', label: t('common.toolbar.keyCompare'), handler: () => tb.toggleCompare() });
  if (runSwitch) registerShortcut({ key: 'u', label: t('leaderboard.unl.key'), handler: () => setRun(run === 'unlimited' ? 'main' : 'unlimited') });

  // sticky: the axis bar sits right under the toolbar
  const setTbH = () => main.style.setProperty('--lb-tb-h', `${tb.el.offsetHeight}px`);
  new ResizeObserver(setTbH).observe(tb.el);
  setTbH();
  new ResizeObserver(() => {
    if (!measure()) return;
    axis.render(state.view);
    rows.redrawAll('static');
    if (state.view === 'compare') compare.render();
  }).observe(headRow.querySelector('.mrow-plot'));

  // ---------------- first paint ----------------
  paintHeads();
  paintNotice();
  sandbox.sync();
  if (w0) toggleSandbox(true);
  measure();
  syncViewChoice();
  axis.render(state.view);
  const animateIn = !reduced();
  if (animateIn) {
    board.classList.add('st-in-power');
    board.addEventListener('animationend', () => board.classList.remove('st-in-power'), { once: true });
    axis.svg.animate?.([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 -40px 0 0)' }], { duration: dur('wipe'), delay: 200, easing: css.mech, fill: 'backwards' });
  }
  if (state.view === 'compare') {
    // opened on the compare view (a shared link, or 查看对比 from another page): the compare mode is on
    tb.openCompare();
    tb.setCompareView(true);
    list.update(entries(), { animate: false });
    compare.el.hidden = false;
    compare.render({ animate: animateIn });
  } else list.update(entries(), { animate: animateIn });
  paintSrMatrix();
  rows.markEntered();
  setPanelOrder(currentIds());

  // readouts settle: the head figures, then the score column
  if (animateIn) {
    figsEl.querySelectorAll('[data-fig]').forEach((b, i) => setTimeout(() => scramble(b, dur('scrambleLoad')), 120 + i * 40));
    const vis = [...list.rows.values()].filter((li) => isInView(li));
    const step = stagger('row', vis.length, 180);
    vis.forEach((li, i) => setTimeout(() => scramble(li.querySelector('.mrow-score'), dur('scrambleLoad')), 380 + i * step));
    // the cost amounts settle with the scores, one step later
    if (withCost) vis.forEach((li, i) => setTimeout(() => li.querySelector('.mrow-cost-v') && scramble(li.querySelector('.mrow-cost-v'), dur('scrambleLoad')), 380 + (i + 1) * step));
  }
}
