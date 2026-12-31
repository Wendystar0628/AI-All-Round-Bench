import { boot } from '../../shell/boot.js';
import { getParam, setParams } from '../../core/index.js';
import { paintSort, sortBy, wireSort } from '../../ui/index.js';
import { wireParts } from '../../charts/parts.js';
import { flip } from '../../motion.js';
import { COLUMNS, FIRST, START } from './board.js';

const lives = import.meta.glob('./scenes/*/live.js');

boot(({ data, root, id }) => {
  const slug = data.task(id).slug;
  lives[`./scenes/${slug}/live.js`]().then((m) => m.default(root.querySelector('.scene'), { data, task: data.task(id) }));
  center(root.querySelector('.rail ol'));
  const box = root.querySelector('.board');
  if (!box) return;
  const task = data.task(id);
  const body = box.querySelector('tbody');
  const rows = new Map([...body.children].map((r) => [r.dataset.id, r]));
  const parts = box.querySelector('.pt') && wireParts(box.querySelector('.pt'), data, task);
  const picker = box.querySelector('.board-sort select');
  let sort = START;
  let open = rows.size <= FIRST;

  const cut = () => [...body.children].forEach((r, i) => (r.hidden = !open && i >= FIRST));
  parts?.limit(open ? null : FIRST);

  function set(next, { quiet } = {}) {
    sort = next;
    const col = COLUMNS.find((c) => c.key === sort.key);
    const ids = sortBy(data.ranking(id), (m) => col.value(data.result(m, id)), sort.dir);
    box.dataset.by = sort.key;
    picker.value = sort.key;
    paintSort(box, sort);
    const put = () => (body.append(...ids.map((m) => rows.get(m))), cut());
    if (quiet) put();
    else flip(rows.values(), put);
    parts?.setOrder(ids);
    if (!quiet) setParams({ sort: sort.key === START.key ? null : sort.key, dir: sort.dir === col.dir ? null : sort.dir });
  }
  wireSort(box, { defaults: Object.fromEntries(COLUMNS.map((c) => [c.key, c.dir])), get: () => sort, set });
  picker.addEventListener('change', () => set({ key: picker.value, dir: COLUMNS.find((c) => c.key === picker.value).dir }));

  // 展开和收起：两处按钮一起变，点的那个按钮留在原来的位置
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-all]');
    if (!b) return;
    const before = b.getBoundingClientRect().top;
    open = !open;
    cut();
    parts?.limit(open ? null : FIRST);
    for (const x of box.querySelectorAll('[data-all]')) x.setAttribute('aria-expanded', String(open));
    if (!open) scrollBy({ top: b.getBoundingClientRect().top - before, behavior: 'instant' });
  });

  // 窄屏：点一行展开它的结果、用时、开销和 Token
  const phone = matchMedia('(max-width: 720px)');
  body.addEventListener('click', (e) => {
    const r = e.target.closest('tr');
    if (!phone.matches || !r || e.target.closest('a')) return;
    const on = r.classList.toggle('is-open');
    r.querySelector('.more').setAttribute('aria-expanded', String(on));
  });

  const first = COLUMNS.find((c) => c.key === getParam('sort')) ?? COLUMNS[0];
  const dir = getParam('dir');
  if (first.key !== START.key || dir) set({ key: first.key, dir: ['asc', 'desc'].includes(dir) ? dir : first.dir }, { quiet: true });
});

// 导轨在窄屏上横滑，先把当前领域滑到中间
function center(list) {
  const on = list?.querySelector('[aria-current]');
  if (on) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}
