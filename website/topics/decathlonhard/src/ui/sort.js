// 可排序的表头。
//
//   <th${sortAttr(sort, 'total')}>${sortHead('total', '总分', sort)}</th>       sort 是 { key, dir }，dir 为 'desc' | 'asc'
//   wireSort(root, { defaults: { total: 'desc', hours: 'asc' }, get, set })     点新的一列用它的默认方向，再点一次反向
//   sortBy(ids, (id) => 数值, dir)                                              没有数据的排在最后，同值保持原来的先后
import { attrs, html, t } from '../core/index.js';

export const sortAttr = (sort, key) => attrs({ 'aria-sort': sort.key === key && (sort.dir === 'asc' ? 'ascending' : 'descending') });
export const sortHead = (key, label, sort) =>
  html`<button type="button" class="sort" data-sort="${key}"${attrs({ 'data-dir': sort.key === key && sort.dir })} title="${t('common.sort.by', { name: String(label).replace(/<[^>]+>/g, '') })}">${label}<i aria-hidden="true"></i></button>`;

export function wireSort(root, { defaults, get, set }) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (!b || !root.contains(b)) return;
    const key = b.dataset.sort;
    const now = get();
    set({ key, dir: now.key === key ? (now.dir === 'asc' ? 'desc' : 'asc') : (defaults[key] ?? 'desc') });
  });
}
/** 只改表头的状态，不重画 */
export function paintSort(root, sort) {
  for (const b of root.querySelectorAll('[data-sort]')) {
    const on = b.dataset.sort === sort.key;
    if (on) b.dataset.dir = sort.dir;
    else delete b.dataset.dir;
    const th = b.closest('th, [role="columnheader"]');
    if (on) th?.setAttribute('aria-sort', sort.dir === 'asc' ? 'ascending' : 'descending');
    else th?.removeAttribute('aria-sort');
  }
}

export function sortBy(ids, value, dir = 'desc') {
  const s = dir === 'asc' ? 1 : -1;
  return ids.map((id, i) => [id, value(id), i]).sort(([, a, i], [, b, j]) => (a == null) - (b == null) || (a == null ? 0 : (a - b) * s) || i - j).map(([id]) => id);
}
