// 型号页随型号变的几段 HTML。page.js 生成页面时用，main.js 换型号时重画用
import { attrs, fmtCNY, fmtDate, fmtHours, fmtMinutes, fmtScore, fmtTokens, fmtTotal, html, lang, links, pick, t, vendorIcon } from '../../core/index.js';
import { compareButton, pageHead, planText, splitTitle, tag } from '../../ui/index.js';
import { ground, photo, prop } from './scenes.js';

/** 领域名，只在词的边界换行 */
export const areaName = (task) => {
  const [a, b] = splitTitle(pick(task.area));
  return html`${a}${a && html`<wbr>`}${b}`;
};
const whole = (v) => (v > 0 && v < 1 ? '<1' : Math.round(v));

/* ---------- 页头 ---------- */

export const identity = (data, id) => {
  const m = data.model(id);
  return html`<div class="mp-id">${pageHead({
    title: m.name,
    size: 'm',
    after: m.effort && `(${m.effort})`,
    relay: true,
    under: html`<ul class="mp-facts">
      <li>${vendorIcon(m)}${m.vendor}</li>
      ${m.agent && html`<li><span>${t('models.agent')}</span>${m.agent}</li>`}
      ${m.tested && html`<li><span>${t('models.tested')}</span>${fmtDate(m.tested)}</li>`}
    </ul>`,
  })}</div>`;
};

export const actions = (data, id) => {
  const m = data.model(id);
  return html`<div class="actions mp-actions">
    ${m.video?.url && html`<a class="btn is-main" href="${m.video.url}" target="_blank" rel="noopener"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3L17 10L5 17Z" fill="currentColor"/></svg>${t('models.video')}</a>`}
    ${data.order.length > 1 && compareButton(m)}
    <span class="mp-dl"><button type="button" class="btn is-small" popovertarget="mp-dl">${t('models.download')}</button><span class="mp-dl-menu" id="mp-dl" popover><button type="button" data-save="csv">${t('models.csv')}</button><button type="button" data-save="json">${t('models.json')}</button></span></span>
    ${data.order.length > 1 && html`<a class="link" data-compare-link href="${links.leaderboard({ view: 'compare' })}" hidden></a>`}
  </div>`;
};

/** 总分台：厂商图标立在台面上，正面是总分和名次 */
export const podium = (data, id) => {
  const { total, rank } = data.score(id);
  return html`<div class="mp-podium">
    <span class="mp-coin" aria-hidden="true">${vendorIcon(data.model(id))}</span>
    <div class="mp-podium-face">
      <span class="mp-podium-label">${t('common.scale.total')}</span>
      <span class="mp-podium-rank" data-rank>${place(data, rank)}</span>
      <b class="num" data-figure="total">${fmtTotal(total)}</b>
    </div>
  </div>`;
};
export const place = (data, rank) => html`${tag(t('common.rank.nth', { n: rank }), rank === 1 ? 'sun' : '')}<span class="num">/ ${data.order.length}</span>`;

/** 数字大、单位小：19.0 小时 */
export function figure(text, value) {
  if (value == null) return html`<span class="is-none">${text}</span>`;
  const at = text.indexOf(' ');
  return at < 0 ? html`<b class="num">${text}</b>` : html`<b class="num">${text.slice(0, at)}</b> <small>${text.slice(at + 1)}</small>`;
}
/** 换型号时要走数的几个数：取值和写法 */
export const FIGURES = {
  hours: [(c) => c.hours, fmtHours],
  cny: [(c) => c.cny, (v, c) => fmtCNY(v, c.estimated)],
  api_cny: [(c) => c.api_cny, (v, c) => fmtCNY(v, c.estimated)],
  tokens: [(c) => c.tokens, fmtTokens],
};
export const strip = (data, id) => {
  const cost = data.cost(id);
  const limit = data.tasks.reduce((n, x) => n + x.minutes, 0) / 60;
  const dd = (key) => {
    const [get, fmt] = FIGURES[key];
    return html`<dd class="mp-figure" data-figure="${key}">${figure(fmt(get(cost), cost), get(cost))}</dd>`;
  };
  return html`<dl class="mp-strip">
    <div><dt>${t('models.hours')}</dt>${dd('hours')}<dd class="mp-sub">${t('models.limit', { hours: fmtHours(limit) })}</dd></div>
    <div><dt>${t('common.cost.plan')}</dt>${dd('cny')}<dd class="mp-sub" data-plan>${cost.cny != null && planText(cost.plan)}</dd></div>
    <div><dt>${t('common.cost.api')}</dt>${dd('api_cny')}<dd class="mp-sub"></dd></div>
    <div><dt>${t('models.tokens')}</dt>${dd('tokens')}<dd class="mp-sub"></dd></div>
  </dl>`;
};

/* ---------- 十题成绩：竖柱图，领域名和各项数字接在每根柱子下面 ---------- */

export const dial = (task, r) => html`<svg class="mp-dial" viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(-90 20 20)"><circle class="mp-dial-limit" cx="20" cy="20" r="14" pathLength="180" stroke-dasharray="${task.minutes} 180"/><circle class="mp-dial-used" cx="20" cy="20" r="14" pathLength="180" stroke-dasharray="${Math.min(r.minutes ?? 0, 180)} 180"/></g><path d="M20 2V6"/></svg>`;
export const cells = {
  rank: (data, task, r) => html`<b class="num">${r.rank ?? '–'}</b><span class="num"> / ${data.order.length}</span>`,
  minutes: (data, task, r) => (r.minutes == null ? html`<span class="is-none">${t('common.none')}</span>` : html`<b class="num">${whole(r.minutes)}</b><span class="num"> / ${task.minutes}</span>`),
  api: (data, task, r) => (r.api_cny == null ? html`<span class="is-none">${t('common.none')}</span>` : html`<b class="num">${fmtCNY(r.api_cny, r.estimated)}</b>`),
};
export const colLabel = (task, r) => [t('models.tasks.row', { area: pick(task.area), score: fmtScore(r.score) }), r.state && t(`common.state.${r.state}`)].filter(Boolean).join(lang === 'en' ? ', ' : '，');

const column = (data, id, task) => {
  const r = data.result(id, task.key);
  return html`<li class="mp-col" data-task="${task.key}" style="--v:${r.score}">
    <button type="button" class="mp-hit" aria-expanded="false" aria-controls="mp-d-${task.slug}" aria-label="${colLabel(task, r)}">
      <span class="mp-plot"><i class="mp-fill"></i><span class="mp-top"><span class="mp-state">${r.state && t(`common.state.${r.state}`)}</span><b class="num" data-num>${fmtScore(r.score)}</b></span></span>
      ${prop(task.slug)}
    </button>
    <a class="mp-area" href="${links.task(task)}">${areaName(task)}</a>
    <dl class="mp-cells">
      <div data-cell="rank"><dt>${t('models.tasks.rank')}</dt><dd>${cells.rank(data, task, r)}</dd></div>
      <div data-cell="minutes"><dt>${t('models.tasks.minutes')}</dt>${dial(task, r)}<dd>${cells.minutes(data, task, r)}</dd></div>
      <div data-cell="api"><dt>${t('models.tasks.api')}</dt><dd>${cells.api(data, task, r)}</dd></div>
    </dl>
  </li>`;
};

export const chart = (data, id) => html`<div class="mp-chart">
  <div class="mp-axis" aria-hidden="true">${[0, 20, 40, 60, 80, 100].map((v) => html`<i style="--a:${v}" class="num">${v}</i>`)}</div>
  <ol class="mp-cols">${data.tasks.map((x) => column(data, id, x))}</ol>
</div>`;

/** 十题排序：取值，都从大到小。第一项是题序 */
export const SORTS = { order: null, score: (r) => r.score, time: (r) => r.minutes, cost: (r) => r.api_cny };

/* ---------- 分题详情 ---------- */

export const detailBody = (data, id, task) => {
  const r = data.result(id, task.key);
  const row = (name, value, sub) => html`<div><dt>${name}</dt><dd>${value}${sub && html`<small>${sub}</small>`}</dd></div>`;
  return html`<p class="mp-d-result">${r.state ? tag(t(`common.state.${r.state}`), 'line') : pick(r.result)}</p>
  <dl class="mp-d-facts">
    ${row(t('models.detail.score'), html`<b class="num is-score">${fmtScore(r.score)}</b>`)}
    ${row(t('models.detail.rank'), html`<b class="num">${r.rank}</b>`, html`<span class="num">/ ${data.order.length}</span>`)}
    ${row(t('models.detail.minutes'), figure(fmtMinutes(r.minutes), r.minutes), t('models.detail.limit', { minutes: fmtMinutes(task.minutes) }))}
    ${row(t('common.cost.api'), figure(fmtCNY(r.api_cny, r.estimated), r.api_cny))}
    ${row(t('models.tokens'), figure(fmtTokens(r.tokens), r.tokens))}
  </dl>
  ${task.items && html`<div class="mp-items${task.items.length > 12 ? ' is-many' : task.items.length > 5 ? ' is-mid' : ''}" role="group" aria-label="${t('models.detail.items')}">${task.items.map((x) => {
    const v = r.items?.[x.key];
    const n = task.items.length > 5 ? x.key : pick(x.name);
    return html`<div style="--max:${x.max};--v:${((v ?? 0) / x.max) * 100}"${attrs({ 'data-tip': `${pick(x.name)}　${fmtScore(v ?? 0)} / ${x.max}` })}><span class="mp-item-name">${n}</span><i></i><span class="mp-item-num num"><b>${task.items.length > 12 ? '' : fmtScore(v ?? 0)}</b>${task.items.length <= 5 && html` / ${x.max}`}</span></div>`;
  })}</div>`}`;
};
export const detail = (data, id, task) => html`<article class="mp-d" id="mp-d-${task.slug}" data-detail="${task.key}" hidden>
  <div class="mp-d-scene">${ground(task.slug)}${photo(task.slug)}</div>
  <div class="mp-d-text">
    <h3>${pick(task.area)}<span>${pick(task.title)}</span></h3>
    <a class="btn is-small" href="${links.task(task)}">${t('models.detail.open')}</a>
    <div class="mp-d-body">${detailBody(data, id, task)}</div>
  </div>
</article>`;

/* ---------- 开销 ---------- */

/** 一周额度的方阵，一格 1%，超过一周再加一个 */
export const quota = (cost) => {
  const pct = cost.weekly_pct;
  if (pct == null) return html`<div class="mp-quota is-empty"><p class="is-none">${t('common.none')}</p></div>`;
  const weeks = Math.max(1, Math.ceil(pct / 100 - 1e-9));
  return html`<div class="mp-quota"><div class="mp-weeks" style="--n:${weeks}">${Array.from({ length: weeks }, (_, i) => {
    const n = Math.min(100, Math.max(0, pct - i * 100));
    const full = Math.floor(n / 10);
    return html`<span class="mp-week"><i style="height:${full * 10}%"></i><i style="bottom:${full * 10}%;height:10%;width:${(n - full * 10) * 10}%"></i></span>`;
  })}</div><p><b class="num" data-pct>${pct.toFixed(1)}<small>%</small></b>${t('models.cost.weekly')}<span>${t('models.cost.cell')}</span></p></div>`;
};

/** 拼图三行，每题的位置固定，换型号时只变大小 */
const ROWS = [['robot', 'nphard', 'planning'], ['spatial', 'mechanical', 'electronics'], ['systems', 'game', 'arena', 'math']];
const tile = (data, id, task) => {
  const r = data.result(id, task.key);
  return html`<a class="mp-tile is-${task.slug}" href="${links.task(task)}" data-tile="${task.key}" style="--v:${r.api_cny ?? 0}">${ground(task.slug)}${prop(task.slug, { lazy: true })}<span class="mp-tile-text"><span>${areaName(task)}</span><b class="num" data-num>${fmtCNY(r.api_cny, r.estimated)}</b></span></a>`;
};
export const mosaic = (data, id) => {
  const sum = (list) => list.reduce((n, x) => n + (data.result(id, x.key).api_cny ?? 0), 0);
  const rows = ROWS.map((r) => data.tasks.filter((x) => r.includes(x.slug)));
  return html`<div class="mp-mosaic"${attrs({ 'data-empty': !sum(data.tasks) })}>${rows.map((list) => html`<div style="--v:${sum(list)}">${list.map((x) => tile(data, id, x))}</div>`)}</div>`;
};
export const tileTip = (data, id, task) => {
  const r = data.result(id, task.key);
  const all = data.tasks.reduce((n, x) => n + (data.result(id, x.key).api_cny ?? 0), 0);
  return html`<b class="tip-title">${pick(task.area)}</b><dl class="tip-rows"><div><dt>${t('common.cost.api')}</dt><dd class="num">${fmtCNY(r.api_cny, r.estimated)}${r.api_cny != null && all > 0 && html`（${((r.api_cny / all) * 100).toFixed(1)}%）`}</dd></div><div><dt>${t('models.tokens')}</dt><dd class="num">${fmtTokens(r.tokens)}</dd></div></dl>`;
};
export const isEstimated = (data, id) => data.cost(id).estimated || data.tasks.some((x) => data.result(id, x.key).estimated);
