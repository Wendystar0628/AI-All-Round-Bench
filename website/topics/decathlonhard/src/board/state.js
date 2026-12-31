// 总榜和题目榜共用的看法：看哪些型号（筛选）、十题各占多少（权重）。都写进网址，筛选在两页之间沿用。
//
//   readBoard(data)                       打开页面时先调一次，从网址和本次访问的记录里取
//   isShown(id)  getShown()               null 是全部型号
//   setShown(null | 'big3' | [id, …])     onShown(fn)
//   getWeights()                          null 是十题等权，否则 { 题目键: 0–30 }
//   setWeights(…)                         onWeights(fn)
//   standing()                            当前权重下的 { order, of(id): { total, rank, move } }，move 是比等权时上升几名
import { fmtPct, getParam, session, setParams } from '../core/index.js';

export const FULL = 30; // 滑块的上限
export const EVEN = 10;
export const PRESETS = {
  big3: (m) => ['OpenAI', 'Anthropic', 'Google'].includes(m.vendor),
  global: (m) => m.region !== 'cn',
  cn: (m) => m.region === 'cn',
};

const signal = () => {
  const list = new Set();
  return { on: (fn) => list.add(fn), emit: (v) => list.forEach((fn) => fn(v)) };
};
const shownChanged = signal();
const weightsChanged = signal();

let data;
let shown = null; // null | 预设名 | Set
let weights = null;
let table = null;
let later = 0;

const parse = (text) => {
  if (!text) return null;
  if (PRESETS[text]) return text;
  const ids = text.split(',').filter((id) => data.model(id));
  return ids.length ? new Set(ids) : null;
};
const write = () => (shown == null ? null : typeof shown === 'string' ? shown : [...shown].join(','));

export function readBoard(d) {
  data = d;
  shown = parse(getParam('show') ?? session.get('show'));
  const w = (getParam('w') ?? '').split(',').map(Number);
  if (w.length === data.tasks.length && w.every((v) => v >= 0 && v <= FULL) && w.some(Boolean)) weights = tidy(Object.fromEntries(data.tasks.map((x, i) => [x.key, w[i]])));
  setParams({ show: write() });
}

/* ---------- 筛选 ---------- */
export const isShown = (id) => shown == null || (typeof shown === 'string' ? PRESETS[shown](data.model(id)) : shown.has(id));
export const getShown = () => data.order.filter(isShown);
export const isFiltered = () => getShown().length < data.order.length;
export function setShown(next) {
  const ids = next == null || typeof next === 'string' ? next : new Set(next);
  shown = ids instanceof Set && ids.size === data.order.length ? null : ids;
  // 逐个勾出来的名单正好是某一组时，记组名，以后上榜的新型号也算进去
  if (shown instanceof Set) shown = Object.keys(PRESETS).find((k) => data.models.every((m) => PRESETS[k](m) === shown.has(m.id))) ?? shown;
  session.set('show', write());
  setParams({ show: write() });
  shownChanged.emit();
}
export const onShown = shownChanged.on;

/* ---------- 权重 ---------- */
const tidy = (w) => (w && new Set(Object.values(w)).size > 1 ? w : null);
export const getWeights = () => weights;
export const weightOf = (key) => weights?.[key] ?? EVEN;
export const shareOf = (key) => fmtPct((weightOf(key) / data.tasks.reduce((s, x) => s + weightOf(x.key), 0)) * 100);
export function setWeights(next) {
  weights = tidy(next);
  table = null;
  clearTimeout(later);
  later = setTimeout(() => setParams({ w: weights && data.tasks.map((x) => weights[x.key]) }), 250); // 拖动时不一格一格地写网址
  weightsChanged.emit();
}
export const onWeights = weightsChanged.on;

export function standing(d = data) {
  if (!weights) return { order: d.order, of: (id) => ({ ...d.score(id), move: 0 }) };
  if (table) return table;
  const sum = d.tasks.reduce((s, x) => s + weights[x.key], 0);
  const totals = new Map(d.order.map((id) => [id, d.tasks.reduce((s, x) => s + weights[x.key] * (d.result(id, x.key).score ?? 0), 0) / sum]));
  const order = [...d.order].sort((a, b) => totals.get(b) - totals.get(a));
  const at = new Map();
  order.forEach((id, i) => {
    const same = i && totals.get(order[i - 1]) - totals.get(id) < 1e-9;
    const rank = same ? at.get(order[i - 1]).rank : i + 1;
    at.set(id, { total: totals.get(id), rank, move: d.score(id).rank - rank });
  });
  return (table = { order, of: (id) => at.get(id) });
}
