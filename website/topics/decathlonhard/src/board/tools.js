// 工具条：停在页头下面。左边是看哪些、怎么排，右边是权重和下载；筛选、对比、权重各展开一块面板，一次一块。
//
//   page.js   toolbar(data, { left: html, right: html, weights: true })
//   main.js   wireTools(root, data, { onSee(ids), table() })
//             onSee 是「查看对比」，table() 给出下载表格要用的型号次序
import { attrs, html, isTyping, t, vendorIcon } from '../core/index.js';
import { getCompare, onCompare, setCompare } from '../ui/index.js';
import { saveCSV, saveJSON } from './download.js';
import { filterPanel, wireFilter } from './filter.js';
import { icon } from './icons.js';
import { choice, wireChoice } from './menu.js';
import { getShown, getWeights, isFiltered, onShown, onWeights, setShown, setWeights } from './state.js';
import { weightsPanel, wireWeights } from './weights.js';

const c = (k, v) => t(`common.board.${k}`, v);
const opener = (key, text) => html`<button type="button" class="tb" data-open="${key}" aria-expanded="false" aria-controls="drop-${key}">${icon[key]}<span class="tb-key">${text}</span><b class="tb-n num" hidden></b></button>`;

export function toolbar(data, { left, weights = false } = {}) {
  const many = data.order.length > 1;
  return html`<div class="tools" data-tools role="region" aria-label="${c('tools')}"><div class="tools-row">
  <span class="tools-set">${opener('filter', c('filter'))}${many && opener('compare', c('compare'))}</span>${left && html`<span class="tools-set">${left}</span>`}
  <span class="tools-set is-end">${weights && many && opener('weights', c('weights'))}${choice('download', { label: c('download'), icon: icon.download, plain: true, options: [{ value: 'csv', text: c('csv'), note: c('csvNote') }, { value: 'json', text: c('json'), note: c('jsonNote') }] })}</span>
</div>
${['filter', 'compare', 'weights'].map((k) => html`<div class="drop" id="drop-${k}" data-drop="${k}" hidden></div>`)}
<p class="tools-now" data-now hidden></p></div>`;
}

const pickBar = (data, ids) => html`<div class="cb"><b class="drop-title">${c('compare')}</b>${ids.length ? html`<span class="cb-list">${ids.map((id) => html`<button type="button" class="pill" data-drop-id="${id}" aria-label="${c('remove', { name: data.model(id).name })}">${vendorIcon(data.model(id))}${data.model(id).name}${icon.close}</button>`)}</span>` : html`<span class="cb-hint">${c('pick')}</span>`}
<span class="drop-acts"><button type="button" class="btn is-small" data-reset${attrs({ disabled: !ids.length })}>${c('reset')}</button><button type="button" class="btn is-small" data-close>${c('done')}</button><button type="button" class="btn is-small is-main" data-see${attrs({ disabled: ids.length < 2 })}>${c('see')}</button></span></div>`;

export function wireTools(root, data, { onSee, table }) {
  const el = root.querySelector('[data-tools]');
  const drops = new Map([...el.querySelectorAll('[data-drop]')].map((d) => [d.dataset.drop, d]));
  const buttons = new Map([...el.querySelectorAll('[data-open]')].map((b) => [b.dataset.open, b]));
  let open = null;

  const make = {
    filter: (d) => ((d.innerHTML = String(filterPanel(data))), wireFilter(d, data)),
    weights: (d) => ((d.innerHTML = String(weightsPanel(data))), wireWeights(d, data)),
    compare: () => paintPick(),
  };
  function paintPick(ids = getCompare()) {
    drops.get('compare').innerHTML = String(pickBar(data, ids));
    const n = buttons.get('compare')?.querySelector('.tb-n');
    if (n) (n.textContent = ids.length), (n.hidden = !ids.length);
  }
  function show(key) {
    open = key;
    for (const [k, d] of drops) d.hidden = k !== key;
    for (const [k, b] of buttons) b.setAttribute('aria-expanded', String(k === key));
    document.body.classList.toggle('is-picking', key === 'compare');
    if (key && !drops.get(key).firstChild) make[key](drops.get(key));
  }
  // 正在筛选或改了权重时，工具条下面写一行，能一键还原
  function paintNow() {
    const line = el.querySelector('[data-now]');
    const n = getShown().length;
    line.innerHTML = String(html`${isFiltered() && html`<span>${c('only', { n, all: data.order.length })}<button type="button" class="link" data-all>${c('clear')}</button></span>`}${getWeights() && html`<span class="is-custom">${c('custom')}<button type="button" class="link" data-even>${c('restore')}</button></span>`}`);
    line.hidden = !isFiltered() && !getWeights();
    const f = buttons.get('filter').querySelector('.tb-n');
    f.hidden = !isFiltered();
    f.textContent = `${n}/${data.order.length}`;
    buttons.get('weights')?.classList.toggle('is-set', !!getWeights());
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.open) show(open === b.dataset.open ? null : b.dataset.open);
    else if ('close' in b.dataset) show(null);
    else if ('all' in b.dataset) setShown(null);
    else if ('even' in b.dataset) setWeights(null);
    else if ('reset' in b.dataset) setCompare([]);
    else if (b.dataset.dropId) setCompare(getCompare().filter((id) => id !== b.dataset.dropId));
    else if ('see' in b.dataset) onSee(getCompare());
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && open) show(null);
    const key = { f: 'filter', c: 'compare', w: 'weights' }[e.key.toLowerCase()];
    if (key && !isTyping() && buttons.has(key)) show(open === key ? null : key);
  });
  wireChoice(el, 'download', (v) => (v === 'csv' ? saveCSV(data, table()) : saveJSON(data)));
  onCompare(paintPick);
  onShown(paintNow);
  onWeights(paintNow);
  paintPick();
  paintNow();
  return { show, close: () => show(null) };
}
