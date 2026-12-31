// 总榜的交互。状态都在网址里，默认值不写：show 筛选、sort 和 dir 排序、w 权重、cost 口径、view=compare 和 cmp 对比、y 散点图纵轴、model 侧面板。
import { boot } from '../../shell/boot.js';
import { fmtCNY, fmtScore, fmtTotal, getParam, html, modelLabel, modelName, setParams, t } from '../../core/index.js';
import { createScatter, frontier, pointsOf } from '../../charts/scatter.js';
import { tween } from '../../motion.js';
import { getBasis, getCompare, onBasis, onCompare, paintSort, setBasis, wireSort } from '../../ui/index.js';
import { createDrawer } from '../../board/drawer.js';
import { createVersus } from '../../board/compare.js';
import { wireChoice } from '../../board/menu.js';
import { wireImages } from '../../board/poster.js';
import { getShown, getWeights, isShown, onShown, onWeights, readBoard, standing } from '../../board/state.js';
import { TOTAL_DIR, paintTotals, place, sortTotals, wireRows } from '../../board/table.js';
import { wireTools } from '../../board/tools.js';

boot(({ data, root }) => {
  if (!data.order.length) return;
  readBoard(data);
  const $ = (s) => root.querySelector(s);
  const board = (k) => $(`[data-board="${k}"]`);
  const table = $('.t-total');

  /* ---------- 总分榜 ---------- */
  const key = TOTAL_DIR[getParam('sort')] ? getParam('sort') : 'total';
  let sort = { key, dir: ['asc', 'desc'].includes(getParam('dir')) ? getParam('dir') : TOTAL_DIR[key] };
  const order = () => sortTotals(data, sort, getBasis(), standing()).filter(isShown);
  const drawer = createDrawer(data, { order });
  const flipper = $('[data-dir]');
  const sorts = wireChoice(root, 'sort', (v) => setSort({ key: v, dir: TOTAL_DIR[v] }));
  const paintDir = () => {
    sorts.set(sort.key);
    paintSort(table, sort);
    if (!flipper) return;
    flipper.dataset.dir = sort.dir;
    flipper.lastElementChild.textContent = t(`common.board.${sort.dir}`);
  };
  const arrange = (still) => {
    const ids = order();
    place(table, ids, { still });
    $('[data-empty]').hidden = ids.length > 0;
  };
  function setSort(next) {
    sort = next;
    paintDir();
    arrange();
    setParams({ sort: sort.key === 'total' ? null : sort.key, dir: sort.dir === TOTAL_DIR[sort.key] ? null : sort.dir });
  }
  wireSort(table, { defaults: TOTAL_DIR, get: () => sort, set: setSort });
  flipper?.addEventListener('click', () => setSort({ key: sort.key, dir: sort.dir === 'desc' ? 'asc' : 'desc' }));
  wireRows(root, { onOpen: drawer.open });

  let later = 0;
  const total = table.querySelector('[data-sort="total"]');
  const paintWeights = () => {
    paintTotals(table, data, standing());
    total.firstChild.textContent = t(`common.board.${getWeights() ? 'customTotal' : 'total'}`);
  };
  onWeights(() => {
    paintWeights();
    clearTimeout(later);
    later = setTimeout(() => (arrange(), drawCost()), 180); // 拖动时条先跟手，停下来再换次序
  });
  onShown(() => (arrange(), drawCost()));
  paintDir();
  if (getWeights()) paintWeights();
  arrange(true);

  /* ---------- 对比 ---------- */
  const versus = board('versus') && createVersus(board('versus'), data, { onBack: () => setView(false, true) });
  const tools = wireTools(root, data, { onSee: () => (tools.close(), setView(true, true)), table: order });
  const fill = (ids) => (ids.length > 1 ? ids : [...ids, ...data.order.filter((id) => !ids.includes(id))].slice(0, 2));
  function setView(on, push) {
    if (!versus) return;
    board('total').hidden = on;
    board('versus').hidden = !on;
    for (const b of root.querySelectorAll('[data-choice="sort"] .tb, [data-dir], [data-open="compare"]')) b.disabled = on;
    setParams({ view: on ? 'compare' : null, cmp: on ? fill(getCompare()) : null }, { push });
    if (on) versus.show(fill(getCompare()));
    if (push) scrollTo({ top: Math.min(scrollY, $('[data-tools]').offsetTop - 80) });
  }
  onCompare((ids) => {
    if (!versus || board('versus').hidden) return;
    versus.show(fill(ids));
    setParams({ cmp: fill(ids) });
  });
  addEventListener('popstate', () => setView(getParam('view') === 'compare'));
  if (getParam('view') === 'compare') setView(true);

  /* ---------- 成绩与开销 ---------- */
  const taskOf = (slug) => data.task(slug)?.key ?? 'total';
  let y = taskOf(getParam('y'));
  const how = () => ({ key: y, basis: getBasis(), ids: getShown(), total: (id) => standing().of(id).total });
  const chart = createScatter($('.lb-cost .chart'), data, { ...how(), onOpen: drawer.open });
  const front = $('.lb-front');
  const paintFront = () => {
    const pts = pointsOf(data, how());
    const rest = getShown().filter((id) => !pts.some((p) => p.id === id));
    front.innerHTML = String(html`${pts.length > 1 && html`<h3>${t('leaderboard.cost.front')}<small>${t('leaderboard.cost.frontNote')}</small></h3><ol>${frontier(pts).map((p) => html`<li data-id="${p.id}">${modelName(data.model(p.id))}<b class="num">${y === 'total' ? fmtTotal(p.y) : fmtScore(p.y)}</b><span class="num">${fmtCNY(p.x)}</span></li>`)}</ol>`}${rest.length > 0 && html`<p class="note">${t('leaderboard.cost.missing', { names: rest.map((id) => modelLabel(data.model(id))).join(t('leaderboard.cost.comma')) })}</p>`}`);
  };
  function drawCost() {
    chart.update(how());
    paintFront();
  }
  const basis = ['basis', 'basis-2'].map((name) => wireChoice(root, name, setBasis));
  const paintBasis = () => {
    basis.forEach((b) => b.set(getBasis()));
    basis[1].disable(y !== 'total', t('common.cost.api')); // 单题只有 API 换算
  };
  const axis = wireChoice(root, 'y', (v) => {
    y = taskOf(v);
    setParams({ y: y === 'total' ? null : v });
    paintBasis();
    drawCost();
  });
  axis.set(y === 'total' ? 'total' : data.task(y).slug);
  front.addEventListener('pointerover', (e) => chart.light(e.target.closest('li')?.dataset.id ?? null));
  front.addEventListener('pointerleave', () => chart.light(null));
  onBasis(() => {
    paintBasis();
    if (sort.key === 'cost') arrange();
    if (!board('versus')?.hidden) versus?.redraw();
    drawCost();
  });
  paintBasis();
  paintFront();

  wireImages(root, data, { total: () => ({ ids: order() }), versus: () => versus.shot(), cost: () => ({ shot: chart.shot(), key: y, basis: getBasis() }) });

  for (const n of root.querySelectorAll('.lb-figures [data-count]')) {
    const goal = Number(n.textContent);
    if (goal) tween(0, goal, (v) => (n.textContent = Math.round(v)), { ms: 900 });
  }
  document.documentElement.classList.remove('is-late');
});
