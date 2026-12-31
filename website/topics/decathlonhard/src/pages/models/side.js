// 左侧的型号列表：按厂商分组，组按组里最好的名次排，组内按名次。一组可以收起，也可以全部收起，记在本机。
// 窄屏上整列收成一个按钮，点开是同一份列表。
import { attrs, fmtTotal, html, links, local, modelLabel, t, vendorIcon } from '../../core/index.js';

export function groupsOf(data) {
  const groups = new Map();
  for (const m of data.models) {
    if (!groups.has(m.vendor)) groups.set(m.vendor, []);
    groups.get(m.vendor).push(m);
  }
  return [...groups].map(([vendor, list]) => ({ vendor, list }));
}
/** 列表从上到下的次序，左右方向键按它换 */
export const listOrder = (data) => groupsOf(data).flatMap((g) => g.list.map((m) => m.id));

const chev = html`<span class="mp-chev" aria-hidden="true"></span>`;

const row = (data, m, id) => {
  const { rank, total } = data.score(m.id);
  return html`<li><a class="mp-pick" data-pick="${m.id}" href="${links.model(m)}"${attrs({ 'aria-current': m.id === id && 'page', 'aria-label': t('models.list.row', { rank, name: modelLabel(m), total: fmtTotal(total) }) })}><i class="num">${rank}</i><span class="mp-pick-name">${m.short || m.name}${m.effort && html` <small>(${m.effort})</small>`}</span><b class="num">${fmtTotal(total)}</b></a></li>`;
};

export const sideNow = (data, id) => {
  const m = data.model(id);
  return html`${vendorIcon(m)}<span class="mp-now-name">${m.name}${m.effort && html` <small>(${m.effort})</small>`}</span><b class="num">${fmtTotal(data.score(id).total)}</b>`;
};

export const side = (data, id) => html`<nav class="mp-side" aria-label="${t('models.list.title')}">
  <button type="button" class="mp-now" aria-expanded="false" aria-controls="mp-list"><span class="mp-now-in">${sideNow(data, id)}</span>${chev}</button>
  <div class="mp-list" id="mp-list">
    <div class="mp-list-head"><h2>${t('models.list.title')}</h2><span>${t('models.list.count', { n: data.order.length })}</span><button type="button" data-fold-all>${t('models.list.foldAll')}</button></div>
    <div class="mp-list-body">${groupsOf(data).map((g, i) => html`<section data-vendor="${g.vendor}">
      <h3><button type="button" class="mp-vendor" aria-expanded="true" aria-controls="mp-v${i}">${chev}${vendorIcon(g.list[0])}<span>${g.vendor}</span><i class="num">${g.list.length}</i></button></h3>
      <ol id="mp-v${i}">${g.list.map((m) => row(data, m, id))}</ol>
    </section>`)}</div>
  </div>
</nav>`;

const FOLDED = 'models.folded';

/** 接上开合和选择。返回 update(id) */
export function wireSide(nav, data, onPick) {
  const now = nav.querySelector('.mp-now');
  const body = nav.querySelector('.mp-list-body');
  const all = nav.querySelector('[data-fold-all]');
  const groups = new Map([...nav.querySelectorAll('[data-vendor]')].map((el) => [el.dataset.vendor, el]));
  const folded = new Set(local.get(FOLDED, []).filter((v) => groups.has(v)));

  const paint = () => {
    for (const [v, el] of groups) {
      el.classList.toggle('is-folded', folded.has(v));
      el.querySelector('.mp-vendor').setAttribute('aria-expanded', String(!folded.has(v)));
      el.querySelector('ol').hidden = folded.has(v);
    }
    all.textContent = t(folded.size < groups.size ? 'models.list.foldAll' : 'models.list.openAll');
  };
  const fold = (list, on) => {
    for (const v of list) on ? folded.add(v) : folded.delete(v);
    local.set(FOLDED, [...folded]);
    paint();
  };
  const open = (on) => {
    nav.classList.toggle('is-open', on);
    now.setAttribute('aria-expanded', String(on));
  };

  all.addEventListener('click', () => fold([...groups.keys()], folded.size < groups.size));
  now.addEventListener('click', () => open(!nav.classList.contains('is-open')));
  nav.addEventListener('click', (e) => {
    const v = e.target.closest('.mp-vendor');
    if (v) return fold([v.closest('[data-vendor]').dataset.vendor], v.getAttribute('aria-expanded') === 'true');
    const a = e.target.closest('[data-pick]');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(false);
    onPick(a.dataset.pick);
  });
  document.addEventListener('click', (e) => !nav.contains(e.target) && open(false));
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !nav.classList.contains('is-open')) return;
    open(false);
    now.focus();
  });

  function update(id) {
    folded.delete(data.model(id).vendor); // 当前型号所在的一组总是展开
    paint();
    for (const a of nav.querySelectorAll('[data-pick]')) a.dataset.pick === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    now.firstElementChild.innerHTML = String(sideNow(data, id));
    // 列表自己滚动，当前一行保持在里面，不带动整页
    const a = nav.querySelector('[aria-current]');
    if (body.scrollHeight <= body.clientHeight) return;
    const top = a.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (top < 0 || top + a.offsetHeight > body.clientHeight) body.scrollTop += top - (body.clientHeight - a.offsetHeight) / 2;
  }
  update(nav.querySelector('[aria-current]').dataset.pick);
  return { update };
}
