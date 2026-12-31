// 题目榜的交互。网址参数：view=matrix 矩阵，sort 和 dir 矩阵的排序，show 筛选，model 侧面板，#robot 直接到一块榜。
import { boot } from '../../shell/boot.js';
import { parallax } from '../../motion.js';
import { getParam, links, setParams } from '../../core/index.js';
import { getCompare, paintSort, wireSort } from '../../ui/index.js';
import { createDrawer } from '../../board/drawer.js';
import { ground } from '../../board/grounds/kit.js';
import { orderBy, wireMatrix } from '../../board/matrix.js';
import { wireImages } from '../../board/poster.js';
import { isShown, onShown, readBoard, standing } from '../../board/state.js';
import { place, wireRows } from '../../board/table.js';
import { wireTools } from '../../board/tools.js';

// 每块门面取背景图案的哪一块：[左, 上, 宽, 高]，画布 1920×1080
const VIEW = {
  robot: '760 250 1000 830',
  nphard: '900 260 1000 820',
  planning: '860 240 1000 840',
  spatial: '840 220 1020 860',
  mechanical: '900 260 1000 820',
  electronics: '860 240 1040 840',
  systems: '860 240 1000 840',
  game: '700 260 1220 480',
  arena: '860 240 1040 840',
  math: '860 220 1000 860',
};

boot(({ data, root }) => {
  if (!data.order.length) return;
  readBoard(data);
  const doc = document.documentElement;
  const isMatrix = () => doc.classList.contains('is-matrix');
  const boards = [...root.querySelectorAll('.bb')];
  const matrix = root.querySelector('.mx');
  let near = boards[0]; // 正在看的一块

  /* ---------- 名次 ---------- */
  const taskOrder = (key) => data.ranking(key).filter(isShown);
  const keys = new Set(['total', ...data.tasks.map((x) => x.key)]);
  const slugOf = (key) => (key === 'total' ? null : data.task(key).slug);
  const first = data.task(getParam('sort'))?.key;
  let sort = { key: keys.has(first) ? first : 'total', dir: getParam('dir') === 'asc' ? 'asc' : 'desc' };
  const matrixOrder = () => orderBy(data, sort, standing()).filter(isShown);
  const arrange = (still) => {
    for (const b of boards) {
      const ids = taskOrder(b.dataset.board);
      place(b.querySelector('.bt'), ids, { still: still || isMatrix() });
      const more = b.querySelector('[data-more]');
      if (more) more.hidden = ids.length <= 10;
    }
    const ids = matrixOrder();
    place(matrix, ids, { still: still || !isMatrix() });
    root.querySelector('[data-empty]').hidden = ids.length > 0;
  };
  const wire = (table, get, set) => wireSort(table, { defaults: {}, get, set });
  wire(matrix, () => sort, (next) => {
    sort = next;
    paintSort(matrix, sort);
    place(matrix, matrixOrder());
    setParams({ sort: slugOf(sort.key), dir: sort.dir === 'desc' ? null : 'asc' });
  });
  paintSort(matrix, sort);
  wireMatrix(matrix, data);
  onShown(() => arrange());

  const order = () => (isMatrix() ? matrixOrder() : taskOrder(near.dataset.board));
  const drawer = createDrawer(data, { order });
  for (const b of boards) b.addEventListener('pointerdown', () => (near = b), true);
  wireRows(root, { onOpen: drawer.open });
  wireTools(root, data, { onSee: (ids) => location.assign(links.leaderboard({ view: 'compare', cmp: ids })), table: order });
  wireImages(root, data, { task: (key) => ({ key, ids: taskOrder(key) }), matrix: () => ({ ids: matrixOrder() }) });

  root.addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]');
    if (!more) return;
    const table = more.parentElement.querySelector('[data-fold]');
    const open = !table.classList.toggle('is-folded');
    more.setAttribute('aria-expanded', String(open));
    more.firstElementChild.textContent = open ? more.dataset.less : more.dataset.all;
    if (!open) more.closest('.bb').scrollIntoView({ block: 'start' });
  });

  /* ---------- 两种看法 ---------- */
  const setView = (v, push) => {
    doc.classList.toggle('is-matrix', v === 'matrix');
    for (const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
    if (push) setParams({ view: v === 'matrix' ? v : null }, { push });
  };
  root.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]')?.dataset.view;
    if (v) setView(v, true);
  });
  addEventListener('popstate', () => setView(getParam('view') === 'matrix' ? 'matrix' : 'task'));
  setView(isMatrix() ? 'matrix' : 'task');
  arrange(true);

  /* ---------- 跳转条跟着滚动走 ---------- */
  const steps = [...root.querySelectorAll('[data-steps] a')];
  const at = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) near = e.target;
    steps.forEach((a) => (a.hash === `#${near.id}` && list.some((e) => e.isIntersecting) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    // 手机上工具条横着滑，正在看的一题跟着露出来
    const at = steps.find((x) => x.hasAttribute('aria-current'));
    const row = at?.closest('.tools-row');
    if (row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: at.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft - row.clientWidth / 2, behavior: 'smooth' });
  }, { rootMargin: '-35% 0px -60% 0px' });
  for (const b of boards) at.observe(b);

  for (const el of root.querySelectorAll('.bb-face')) parallax(el);
  for (const el of root.querySelectorAll('[data-ground]')) ground(el, el.dataset.ground, { view: VIEW[el.dataset.ground], colors: { base: '#e6effc', face: '#d5e3f9', small: '#c6d8f6', line: '#a9bfe6', main: '#86a3da' } });
});
