// 型号侧面板：从右边推入，写总分、名次、两种开销和 Token，去型号页。网址加 ?model=<id>，后退、Esc、点外面都能关。
//
//   const drawer = createDrawer(data, { order: () => ids })    order 是「上一个、下一个」的次序
//   drawer.open(id)
import { attrs, fmtCNY, fmtDate, fmtPct, fmtTokens, fmtTotal, getParam, html, links, node, setParams, t, vendorIcon } from '../core/index.js';
import { compareButton, paintCompare, planText } from '../ui/index.js';
import { icon } from './icons.js';
import { getWeights, standing } from './state.js';

function body(data, id, order) {
  const m = data.model(id);
  const s = standing(data).of(id);
  const c = data.cost(id);
  const at = order.indexOf(id);
  const d = (k, v) => t(`common.board.drawer.${k}`, v);
  const step = (to, key) => html`<button type="button" class="dw-step" data-go="${to ?? ''}" aria-label="${d(key)}"${attrs({ disabled: !to })}>${icon[key]}</button>`;
  const line = (name, value, more) => html`<div><dt>${name}</dt><dd><b class="num${value === t('common.none') && ' is-none'}">${value}</b>${more && html`<small>${more}</small>`}</dd></div>`;
  return html`<header class="dw-top"><i class="dw-no" aria-hidden="true">${s.rank}</i><p class="dw-vendor">${m.vendor}</p><h2 class="dw-name">${vendorIcon(m)}<span>${m.name}${m.effort && html` <small>(${m.effort})</small>`}</span></h2>
<div class="dw-nav">${step(order[at - 1], 'prev')}${step(order[at + 1], 'next')}<button type="button" class="dw-step" data-shut aria-label="${d('close')}">${icon.close}</button></div></header>
<div class="dw-total"><b class="num${s.rank === 1 && ' is-first'}">${fmtTotal(s.total)}</b><p>${t(`common.board.${getWeights() ? 'customTotal' : 'total'}`)}<span>${d('of', { n: s.rank, all: data.order.length })}</span></p></div>
<dl class="dw-rows">${line(t('common.cost.plan'), fmtCNY(c.cny, c.estimated), c.cny != null && [planText(c.plan), c.weekly_pct != null && d('week', { p: fmtPct(c.weekly_pct) })].filter(Boolean).join(t('common.board.drawer.join')))}
${line(t('common.cost.api'), fmtCNY(c.api_cny, c.estimated))}${line(t('common.cost.tokens'), fmtTokens(c.tokens))}${line(d('agent'), m.agent)}${line(d('tested'), fmtDate(m.tested))}</dl>
<div class="actions"><a class="btn is-main" href="${links.model(m)}">${d('page')}</a>${data.order.length > 1 && compareButton(m)}${m.video && html`<a class="btn" href="${m.video.url}" target="_blank" rel="noopener">${d('video')}</a>`}</div>`;
}

export function createDrawer(data, { order }) {
  const el = document.body.appendChild(node(html`<dialog class="drawer" aria-label="${t('common.board.drawer.label')}"><div class="dw-in"></div></dialog>`));
  const inside = el.firstElementChild;
  let now = null;
  const paint = (id) => {
    now = id;
    inside.innerHTML = String(body(data, id, order()));
    paintCompare(inside);
    setParams({ model: id });
  };
  const open = (id) => {
    if (!data.model(id)) return;
    paint(id);
    if (!el.open) el.showModal();
  };
  const shut = () => {
    if (!el.open || el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    setTimeout(() => {
      el.classList.remove('is-leaving');
      el.close();
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  el.addEventListener('cancel', (e) => (e.preventDefault(), shut()));
  el.addEventListener('close', () => setParams({ model: null }));
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-shut]')) return shut();
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (!go) return;
    const back = order().indexOf(go) < order().indexOf(now);
    paint(go);
    inside.animate([{ opacity: 0, transform: `translateX(${back ? -24 : 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  });
  addEventListener('keydown', (e) => {
    if (!el.open || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next = order()[order().indexOf(now) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) paint(next);
  });
  if (getParam('model')) open(getParam('model'));
  return { open };
}
