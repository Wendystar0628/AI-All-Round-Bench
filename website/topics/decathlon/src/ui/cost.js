// 测试开销 (leaderboard.md「模型行」「测试开销」).
// scores.<id>.cost = { cny, basis, plan, tokens, method, api_usd }, top level cost_source
// = { name, url, fetched, usd_cny } (data.costSource). Pages only read it; nothing about a model is fixed here.
//
//   hasCosts(data)              does the data carry costs at all (no column without them)
//   costOf(data, id)            the cost object or null
//   costKey(cost)               'subscription' | 'api' | 'none'  (the tag under the amount)
//   fillCost(cell, cost)        a model row's cost cell, one line: the amount and a small basis mark (○ 按订阅折算,
//                               ◆ 按 API 标价折算; shapes, not colours); no amount: 暂无数据
//   fillTokens(cell, cost)      a model row's token cell, one line: the 13-task total; no data: 暂无数据
//   costLegend()                the marks explained once (○ 按订阅折算  ◆ 按 API 标价折算), for the board head
//   costMark(key)               the mark element of a basis ('subscription' | 'api')
//   costTip(data, id)           tooltip content: plan, tokens, conversion basis note
//   costSr(cost)                the sentence a screen reader hears after the row
//   costFacts(data, id)         [plan, tokens] lines (side panel)
//   costNotes(data, id)         conversion basis notes (side panel, tooltip)
//   costSourceNote(data, tag)   the foot note: how the amounts are converted (ModelDial, rate, date), the quota
//                               source written out in full and linked (cost_source.url), and how to re-test it yourself
//   fmtCNY(v) / fmtUSD(v) / fmtTokens(n)  (fmtTokens: "17.1 亿 Token" / "1.71B tokens")
import { h } from '../core/dom.js';
import { t, lang, pick } from '../core/i18n.js';
import { fmtDate, fmtInt, DASH } from '../core/format.js';
import { modelLabel } from '../core/names.js';
import { REPO } from '../core/route.js';

// 两种口径：'plan' 按订阅折算（cost.cny；没有订阅或订阅额度缺数据的模型为空，写暂无数据，不拿 API 标价顶替）；
// 'api' 一律按官方 API 标价（cost.api_cny）。页面启动时按地址参数设定。
export const COST_MODES = ['plan', 'api'];
let costMode = 'plan';
export const getCostMode = () => costMode;
export const setCostMode = (m) => (costMode = m);

/** The cost object under the current basis, or null. */
export function costOf(data, id) {
  const cost = data.score(id)?.cost ?? null;
  if (!cost || costMode === 'plan') return cost;
  return { ...cost, cny: cost.api_cny ?? null, basis: 'api', method: 'api_price', plan: null };
}

/** Does any model carry a pure-API amount (the switch only shows then)? */
export const hasApiCosts = (data) => Object.values(data.scores ?? {}).some((s) => s?.cost?.api_cny != null);

/** True when the export wrote costs (cost_source or any scores.<id>.cost). */
export const hasCosts = (data) => !!data.costSource || Object.values(data.scores ?? {}).some((s) => s && s.cost);

const locale = () => (lang === 'en' ? 'en-US' : 'zh-CN');
const one = (v) => Number(v).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 23.4 -> "¥23.4"; 1234.5 -> "¥1,234.5"; null -> "—" */
export const fmtCNY = (v) => (v == null || Number.isNaN(+v) ? DASH : `¥${one(v)}`);
/** 41.2 -> "$41.2" */
export const fmtUSD = (v) => (v == null || Number.isNaN(+v) ? DASH : `$${one(v)}`);

/** The number part: 1710000000 -> "17.1 亿" / "1.71B"; under 1 亿 in 万 ("9,877 万"), under 1B in M ("458M"); null -> "—" */
export function fmtTokenValue(n) {
  if (n == null) return DASH;
  if (lang === 'en') {
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M`;
    return fmtInt(n);
  }
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`;
  if (n >= 1e4) return `${fmtInt(Math.round(n / 1e4))} 万`;
  return fmtInt(n);
}
/** With the unit: "17.1 亿 Token" / "1.71B tokens"; null -> "—" */
export const fmtTokens = (n) => (n == null ? DASH : t('common.cost.tokensUnit', { v: fmtTokenValue(n) }));

/** The tag under the amount: 按订阅折算 / 按 API 标价折算 / 暂无数据. */
export function costKey(cost) {
  if (!cost || cost.cny == null) return 'none';
  return cost.basis === 'api' ? 'api' : 'subscription';
}

export const costTag = (cost) => t(`common.cost.basis.${costKey(cost)}`);

/** "Claude Ultra（$200/月）", "CodeBuddy 140 元档（¥140/月，9,000 积分）", "DeepSeek API" */
export function planText(plan) {
  if (!plan?.name) return '';
  const name = pick(plan, 'name'); // an English page takes plan.name_en when the export writes one
  const terms = [];
  if (plan.price != null) {
    const price = `${plan.currency === 'CNY' ? '¥' : '$'}${fmtInt(plan.price)}`;
    terms.push(plan.period ? t(`common.cost.per.${plan.period}`, { price }) : price);
  }
  if (plan.credits != null) terms.push(t('common.cost.credits', { n: fmtInt(plan.credits) }));
  return terms.length ? t('common.cost.planTerms', { name, terms: terms.join(t('common.cost.sep')) }) : name;
}

/** The basis mark: a ring for 按订阅折算, a solid diamond for 按 API 标价折算 (shape tells them apart, not colour). */
export const costMark = (key) => h('i.cost-mark', { class: `is-${key}`, 'aria-hidden': 'true' });

/**
 * A model row's cost cell (.mrow-cost), one line, vertically centred: the amount and a small basis mark after it
 * (the words 按订阅折算 / 按 API 标价折算 are written once, in the legend). No amount: 暂无数据.
 */
export function fillCost(cell, cost) {
  const key = costKey(cost);
  cell.classList.toggle('is-none', key === 'none');
  cell.dataset.basis = key;
  if (key === 'none') cell.replaceChildren(h('span.mrow-cost-none', t('common.cost.basis.none')));
  else cell.replaceChildren(h('b.mrow-cost-v.num', fmtCNY(cost.cny)), costMark(key));
}

/**
 * A model row's token cell (.mrow-tok), one line: the total of the answered tasks ("17.1 亿" / "1.71B"; the column
 * head says Token). No data: 暂无数据.
 */
export function fillTokens(cell, cost) {
  const none = cost?.tokens == null;
  cell.classList.toggle('is-none', none);
  cell.replaceChildren(h('span.mrow-tok-v.num', none ? t('common.cost.basis.none') : fmtTokenValue(cost.tokens)));
}

/** A model row's TPS cell (.mrow-tps): the estimated output speed in tokens per second; no estimate: 暂无数据. */
export function fillTps(cell, cost) {
  const none = cost?.tps == null;
  cell.classList.toggle('is-none', none);
  cell.replaceChildren(h('span.mrow-tok-v.num', none ? DASH : String(Math.round(cost.tps))));
}

/** The marks explained once: ○ 按订阅折算  ◆ 按 API 标价折算 (only the marks the data uses). */
export function costLegend(data, tag = 'p.cost-legend') {
  const costs = Object.keys(data.scores ?? {}).map((id) => costOf(data, id)).filter(Boolean);
  const keys = new Set(costs.map(costKey));
  const item = (mark, text) => h('span.cost-legend-item', mark, text);
  return h(
    tag,
    keys.has('subscription') || !costs.length ? item(costMark('subscription'), t('common.cost.basis.subscription')) : null,
    keys.has('api') ? item(costMark('api'), t('common.cost.basis.api')) : null,
  );
}

/** "测试开销 66.7 元，按订阅折算" — appended to the row's screen reader sentence. */
export function costSr(cost) {
  const key = costKey(cost);
  const money = key === 'none' ? t('common.cost.srNone') : t('common.cost.sr', { cost: one(cost.cny), basis: costTag(cost) });
  const tokens = cost?.tokens == null ? t('common.cost.tokensNoneShort') : fmtTokens(cost.tokens);
  return t('common.cost.srTokens', { money, tokens });
}

/** [plan line, tokens line] for the panel and the tooltip; empty strings dropped. */
export function costFacts(data, id) {
  const cost = costOf(data, id);
  const out = [];
  const key = costKey(cost);
  const plan = planText(cost?.plan);
  // 按订阅折算时，按 API 计费的模型写「没有订阅套餐」；纯 API 口径下 costOf 已去掉套餐，这里不写套餐行
  if (plan) out.push(t(`common.cost.plan.${cost.basis === 'api' ? 'none' : 'subscription'}`, { plan }));
  out.push(cost?.tokens == null ? t('common.cost.tokensNone') : t('common.cost.tokens', { n: cost.tasks ?? data.tasks.length, v: fmtTokens(cost.tokens) }));
  if (cost?.tps != null) out.push(t('common.cost.tps', { v: Math.round(cost.tps) }));
  return out;
}

/** Public conversion basis notes for the panel and tooltip. */
export function costNotes(data, id) {
  const cost = costOf(data, id);
  const out = [];
  if (!cost || cost.cny == null) return out;
  if (cost.method === 'api_price' && cost.basis === 'api') {
    out.push(t(cost.api_period === 'offpeak' ? 'common.cost.noteApiOffpeak' : 'common.cost.noteApiDirect'));
  }
  else if (cost.method === 'api_price') out.push(cost.api_usd == null ? t('common.cost.noteApiPrice') : t('common.cost.noteApiPriceUsd', { usd: fmtUSD(cost.api_usd) }));
  else if (cost.method === 'credits') out.push(t(cost.api_period === 'offpeak'
    ? 'common.cost.noteCreditsOffpeak' : 'common.cost.noteCredits'));
  else if (cost.method === 'quota') out.push(t('common.cost.noteQuota'));
  else if (cost.method === 'quota_usage') out.push(t('common.cost.noteQuotaUsage'));
  else if (cost.method === 'quota_split') out.push(t('common.cost.noteQuotaSplit', { pct: cost.weekly_pct }));
  return out;
}

/** Tooltip content for a row's cost cell. */
export function costTip(data, id) {
  const cost = costOf(data, id);
  const key = costKey(cost);
  const head = `${modelLabel(data.model(id))} │ ${t('common.cost.label')} ${key === 'none' ? t('common.cost.basis.none') : `${fmtCNY(cost.cny)} ${costTag(cost)}`}`;
  return h('span.cost-tip', h('b', head), ...costFacts(data, id).map((s) => h('span', s)), ...costNotes(data, id).map((s) => h('span.cost-tip-note', s)));
}

// a translated sentence with {key} placeholders filled by elements (links)
function fillNodes(text, nodes) {
  return text.split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    return m && nodes[m[1]] !== undefined ? nodes[m[1]] : part;
  });
}
const extLink = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

/**
 * The note under the board, three lines: the rule behind the amounts (source name, dollar rate, date);
 * the quota source written out in full as a link (cost_source.url, new window); and how to re-test
 * with the public tasks and their isolated environments from GitHub.
 * Returns null when the data has no cost_source.
 */
export function costSourceNote(data, tag = 'div.cost-note') {
  const src = data.costSource;
  if (!src) return null;
  const name = pick(src, 'name') || 'ModelDial';
  const rule = t('common.cost.source', { src: name, rate: src.usd_cny ?? DASH, date: fmtDate(src.fetched) });
  const lines = [h('span.cost-note-line', rule)];
  if (src.url) lines.push(h('span.cost-note-line', fillNodes(t('common.cost.sourceUrl'), { url: extLink(src.url, src.url) })));
  lines.push(h('span.cost-note-line', fillNodes(t('common.cost.retest'), { repo: extLink(REPO, REPO.replace(/^https:\/\//, '')) })));
  return h(tag, lines);
}
