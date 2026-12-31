// 筛选面板：几组快捷名单、一个找型号的输入框，下面按厂商分组逐个勾选。点一下就生效。
import { attrs, html, modelName, t, vendorIcon } from '../core/index.js';
import { PRESETS, getShown, isFiltered, isShown, onShown, setShown } from './state.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

export function filterPanel(data) {
  const c = (k, v) => t(`common.board.${k}`, v);
  const vendors = [...new Set(data.models.map((m) => m.vendor))].map((v) => [v, data.models.filter((m) => m.vendor === v)]).sort((a, b) => b[1].length - a[1].length);
  const sets = ['all', ...Object.keys(PRESETS).filter((k) => new Set(data.models.map(PRESETS[k])).size > 1)]; // 圈不出一部分型号的组不列
  const box = (more, body) => html`<label class="tick"><input type="checkbox"${attrs(more)}><i></i>${body}</label>`;
  return html`<div class="fp"><div class="fp-head"><b class="drop-title">${c('filterTitle')}</b><span class="fp-count num" aria-live="polite"></span>
<span class="fp-sets">${sets.map((k) => html`<button type="button" class="pill" data-set="${k}" aria-pressed="false">${c(`presets.${k}`)}<small class="num">${k === 'all' ? data.models.length : data.models.filter(PRESETS[k]).length}</small></button>`)}</span>
<input type="search" class="fp-find" placeholder="${c('find')}" aria-label="${c('find')}" autocomplete="off" spellcheck="false">
<span class="drop-acts"><button type="button" class="btn is-small" data-none>${c('none')}</button><button type="button" class="btn is-small" data-close>${c('done')}</button></span></div>
<div class="fp-groups">${vendors.map(([v, list]) => html`<fieldset><legend>${box({ 'data-vendor': v }, html`${vendorIcon(list[0])}<b>${v}</b><small class="num">${list.length}</small>`)}</legend>${list.map((m) => html`<div data-find="${norm([m.name, m.short, m.vendor, ...(m.aliases ?? [])].join('|'))}">${box({ value: m.id }, modelName(m, { link: false, icon: false }))}</div>`)}</fieldset>`)}</div></div>`;
}

export function wireFilter(el, data) {
  const $$ = (s) => [...el.querySelectorAll(s)];
  const boxes = $$('[value]').filter((x) => x.type === 'checkbox');
  const vendors = $$('[data-vendor]').map((x) => [x, data.models.filter((m) => m.vendor === x.dataset.vendor).map((m) => m.id)]);
  const paint = () => {
    for (const x of boxes) x.checked = isShown(x.value);
    for (const [x, ids] of vendors) {
      const n = ids.filter(isShown).length;
      x.checked = n === ids.length;
      x.indeterminate = n > 0 && n < ids.length;
    }
    el.querySelector('.fp-count').textContent = t('common.board.shown', { n: getShown().length, all: data.order.length });
    for (const b of $$('[data-set]')) b.setAttribute('aria-pressed', String(b.dataset.set === 'all' ? !isFiltered() : data.models.every((m) => PRESETS[b.dataset.set](m) === isShown(m.id))));
  };
  const change = (ids, on) => {
    const now = new Set(getShown());
    for (const id of ids) on ? now.add(id) : now.delete(id);
    setShown(now);
  };
  el.addEventListener('change', (e) => {
    const x = e.target;
    if (x.dataset.vendor) change(vendors.find(([v]) => v === x)[1], x.checked);
    else if (x.type === 'checkbox') change([x.value], x.checked);
  });
  el.addEventListener('click', (e) => {
    const set = e.target.closest('[data-set]')?.dataset.set;
    if (set) setShown(set === 'all' ? null : set);
    else if (e.target.closest('[data-none]')) setShown([]);
  });
  el.querySelector('.fp-find').addEventListener('input', (e) => {
    const q = norm(e.target.value);
    for (const x of $$('[data-find]')) x.hidden = !!q && !x.dataset.find.includes(q);
    for (const f of $$('fieldset')) f.hidden = !f.querySelector('[data-find]:not([hidden])');
  });
  onShown(paint);
  paint();
}
