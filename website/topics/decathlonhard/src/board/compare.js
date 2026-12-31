// 逐题对照：2 到 4 个型号。上面一排是各型号的总分、开销和 Token，下面一行一题，一个型号一根条，右端是最高与最低之差。
// 点一个型号，它的条在每一行里加深。
//
//   const vs = createVersus(el, data, { onBack })     vs.show(ids)  重画      vs.shot()  存图用
import { attrs, fmtCNY, fmtScore, fmtTokens, fmtTotal, html, modelLabel, pick, t, vendorIcon } from '../core/index.js';
import { attachTip, costAmount, getBasis, modelSelect, setCompare, sortBy, stateTag, tipRows } from '../ui/index.js';
import { icon } from './icons.js';
import { choice, wireChoice } from './menu.js';
import { onWeights, standing } from './state.js';
import { axis } from './table.js';

const c = (k, v) => t(`common.board.${k}`, v);
const l = (k, v) => t(`leaderboard.versus.${k}`, v);

/** 每一行：总分和十题。值按页面上显示的位数取，差值读者自己算得出同一个数 */
export function measures(data, ids, order) {
  const now = standing(data);
  const row = (key, name, no, fmt, value) => {
    const v = ids.map((id) => Number(fmt(value(id) ?? 0)));
    return { key, name, no, fmt, values: v, gap: Math.max(...v) - Math.min(...v), top: Math.max(...v) };
  };
  const tasks = data.tasks.map((x, i) => row(x.key, pick(x.area), i + 1, fmtScore, (id) => data.result(id, x.key).score));
  return [row('total', c('total'), null, fmtTotal, (id) => now.of(id).total), ...(order === 'gap' ? sortBy(tasks, (x) => x.gap, 'desc') : tasks)];
}

export const versusHead = () => html`<div class="board-head"><h2 class="heading"><span>${c("compare")}</span></h2><div class="board-acts">${choice('gap', { label: l('order'), options: ['task', 'gap'].map((v) => ({ value: v, text: l(v) })), value: 'task' })}<button type="button" class="btn is-small" data-image="versus">${icon.image}${c('image')}</button><button type="button" class="btn is-small" data-back>${c('back')}</button></div></div>`;

function cards(data, ids, focus) {
  const now = standing(data);
  const basis = getBasis();
  return html`<ol class="vs-cards" style="--n:${ids.length}">${ids.map((id) => {
    const m = data.model(id);
    const s = now.of(id);
    const cost = data.cost(id);
    return html`<li data-id="${id}"${attrs({ class: id === focus && 'is-focus' })}><button type="button" class="vs-pick" data-focus="${id}" aria-pressed="${String(id === focus)}">${vendorIcon(m)}<span>${m.name}${m.effort && html` <small class="model-effort">(${m.effort})</small>`}</span></button>
<p class="vs-total"><b class="num">${fmtTotal(s.total)}</b><span>${t('common.rank.nth', { n: s.rank })}</span></p>
<p class="vs-cost"><span>${t(`common.cost.${basis}`)}<b class="num">${fmtCNY(costAmount(cost, basis), cost.estimated)}</b></span><span>${t('common.cost.tokens')}<b class="num">${fmtTokens(cost.tokens)}</b></span></p>
<div class="vs-tools">${modelSelect(data, id, { label: t('common.model.pick'), face: t('common.model.pick') })}${ids.length > 2 && html`<button type="button" class="vs-off" data-off="${id}" aria-label="${c('remove', { name: m.name })}">${icon.close}</button>`}</div></li>`;
  })}</ol>`;
}

const rows = (data, ids, focus, list) => html`<table class="vs-table"><thead><tr><th scope="col">${l('area')}</th><th><span class="vs-axis">${axis()}</span></th><th scope="col" class="vs-gap">${l('gapCol')}</th></tr></thead><tbody>${list.map((r) => html`<tr data-key="${r.key}"${attrs({ class: r.key === 'total' && 'is-total' })}><th scope="row">${r.no && html`<i class="num">${r.no}</i>`}<span>${r.name}</span></th><td>${ids.map((id, i) => html`<div class="vl${id === focus && ' is-focus'}" data-id="${id}"><span class="vl-name">${vendorIcon(data.model(id))}<span>${data.model(id).short}</span></span><span class="lane" style="--v:${r.values[i]}"><i></i><b class="num${r.values[i] === r.top && ' is-top'}">${r.fmt(r.values[i])}</b>${r.key !== 'total' && stateTag(data.result(id, r.key))}</span></div>`)}</td><td class="vs-gap num">${r.fmt(r.gap)}</td></tr>`)}</tbody></table>`;

export function createVersus(el, data, { onBack }) {
  const body = el.querySelector('[data-versus]');
  let ids = [];
  let focus = null;
  let order = 'task';
  const draw = () => {
    if (!ids.length) return;
    if (!ids.includes(focus)) focus = ids[0];
    const old = [...body.querySelectorAll('.lane')].map((x) => x.style.getPropertyValue('--v'));
    body.innerHTML = String(html`${cards(data, ids, focus)}${rows(data, ids, focus, measures(data, ids, order))}`);
    const lanes = [...body.querySelectorAll('.lane')];
    const goal = lanes.map((x) => x.style.getPropertyValue('--v'));
    lanes.forEach((x, i) => x.style.setProperty('--v', old.length === lanes.length ? old[i] : 0));
    body.offsetWidth; // 先落在旧位置，再滑到新的
    lanes.forEach((x, i) => x.style.setProperty('--v', goal[i]));
  };
  const menu = wireChoice(el, 'gap', (v) => ((order = v), draw()));
  menu.set('task');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const at = b?.dataset.focus ?? e.target.closest('.vl')?.dataset.id;
    if (b && 'back' in b.dataset) onBack();
    else if (b?.dataset.off) setCompare(ids.filter((id) => id !== b.dataset.off));
    else if (at && at !== focus) {
      focus = at;
      for (const x of body.querySelectorAll('[data-id]')) x.classList.toggle('is-focus', x.dataset.id === focus);
      for (const x of body.querySelectorAll('[data-focus]')) x.setAttribute('aria-pressed', String(x.dataset.focus === focus));
    }
  });
  body.addEventListener('change', (e) => {
    const from = e.target.closest('li')?.dataset.id;
    const to = e.target.value;
    if (!from || from === to) return;
    if (focus === from) focus = to;
    setCompare(ids.map((id) => (id === from ? to : id === to ? from : id)));
  });
  attachTip(body, 'tr:not(.is-total) .vl .lane', (x) => {
    const id = x.closest('.vl').dataset.id;
    const r = data.result(id, x.closest('tr').dataset.key);
    return html`${tipRows(modelLabel(data.model(id)), [[t('common.scale.score'), fmtScore(r.score)], [t('common.scale.rank'), t('common.rank.nth', { n: r.rank })]])}${r.result && html`<p class="tip-foot">${pick(r.result)}</p>`}`;
  });
  onWeights(() => el.offsetParent && draw());
  return {
    show(next) {
      ids = next;
      draw();
    },
    redraw: draw,
    shot: () => ({ ids, focus, rows: measures(data, ids, order) }),
  };
}
