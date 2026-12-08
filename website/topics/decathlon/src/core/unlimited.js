// 不限时成绩 (data/unlimited.json, export.py build_unlimited): each model continued its own timed answers, every
// task up to cap_minutes in all (the timed part included), graded again by the same guide. Only the models of the
// published batches are in it. Its records have the shape of scores.json records, plus the main-line values shown on
// the site (main), the gains (gain: unlimited − main, one decimal each), the time of the whole set
// (time: { original, total, ratio } in minutes) and of each task (task_time: { original, total, ratio, kept }); a
// record that continued answers of another effort than the site row carries that effort (effort), and its main
// values are the timed scores of that effort.
//
//   const unl = await loadUnlimited();          // the file, or null when the site has none
//   const view = unlimitedView(data, unl);      // a data object like loadData()'s: only these models, their
//                                               // unlimited scores and ranks; view.unlimited = the helpers below
//   const D = switchable(data);                 // one object the boards keep; D.use(view) / D.use(data) swaps it
import { fetchJSON } from './data.js';
import { t } from './i18n.js';

/** data/unlimited.json, or null when it is missing or holds no model. */
export function loadUnlimited() {
  return fetchJSON('unlimited')
    .then((u) => (u?.order?.length ? u : null))
    .catch(() => null);
}

const EMPTY = { total: null, kinds: {}, categories: {}, tasks: {} };
const SCORE_KEYS = ['total', 'kinds', 'categories', 'tasks', 'status', 'done'];

/**
 * The unlimited line as a data object (same fields and functions as loadData()), or null without unlimited scores.
 * view.unlimited: { cap, updated, ids, of(id) (the raw record), main(id), gain(id), time(id), taskTime(id, key),
 *                   mainOf(id, by), gainOf(id, by) (by: 'total' | 'standard' | 'design' | a category | a task) }
 */
export function unlimitedView(data, unl) {
  if (!data || !unl?.order?.length) return null;
  const ids = unl.order.filter((id) => data.model(id) && unl.scores?.[id]);
  if (!ids.length) return null;
  // a record may carry another effort than the site row (it continued answers of that effort): show that one
  const models = ids.map((id) => (unl.scores[id].effort ? { ...data.model(id), effort: unl.scores[id].effort } : data.model(id)));
  const byModel = new Map(models.map((m) => [m.id, m]));
  const scores = {};
  for (const id of ids) {
    const r = unl.scores[id];
    scores[id] = Object.fromEntries(SCORE_KEYS.map((k) => [k, r[k]]));
    scores[id].task_info = {};
  }
  const vendorMap = new Map();
  for (const m of models) {
    const v = vendorMap.get(m.vendor) ?? { vendor: m.vendor, logo: m.logo, count: 0 };
    v.count++;
    vendorMap.set(m.vendor, v);
  }
  const vendors = [...vendorMap.values()].sort((a, b) => b.count - a.count || a.vendor.localeCompare(b.vendor));
  const of = (id) => unl.scores[id] ?? null;
  // the value of one measure in a record part: the total, a kind of tasks, a category or a task
  const pick = (part, by) => {
    if (!part) return null;
    if (by === 'total') return part.total ?? null;
    if (by === 'standard' || by === 'design') return part.kinds?.[by] ?? null;
    return part.categories?.[by] ?? part.tasks?.[by] ?? null;
  };
  return {
    ...data,
    updated: unl.updated || data.updated,
    models,
    order: ids,
    scores,
    vendors,
    costSource: null,
    model: (id) => byModel.get(id),
    score: (id) => scores[id] ?? EMPTY,
    unlimited: {
      cap: unl.cap_minutes ?? null,
      updated: unl.updated ?? null,
      ids,
      of,
      main: (id) => of(id)?.main ?? null,
      gain: (id) => of(id)?.gain ?? null,
      time: (id) => of(id)?.time ?? null,
      taskTime: (id, key) => of(id)?.task_time?.[key] ?? null,
      mainOf: (id, by) => pick(of(id)?.main, by),
      gainOf: (id, by) => pick(of(id)?.gain, by),
    },
  };
}

/**
 * One data object that a page's boards keep for good, switched between the main line and the unlimited line in
 * place: D.use(src) copies src's fields and functions onto it (D.unlimited is null on the main line).
 */
export function switchable(data) {
  const keys = new Set(Object.keys(data));
  const D = {};
  D.use = (src) => {
    for (const k of new Set([...keys, ...Object.keys(src)])) if (k !== 'use') D[k] = src[k];
    if (!src.unlimited) D.unlimited = null;
    return D;
  };
  return D.use(data);
}

/** Minutes as hours with one decimal: 2271.5 -> 37.9 */
export const toHours = (min) => (min == null ? null : Math.round((min / 60) * 10) / 10);

/** Hours as written on the site: 37.9 -> "37.9 小时" / "37.9 h". */
export const fmtHours = (hours) => t('common.unl.hours', { v: (+hours).toFixed(1) });

/** Minutes with one decimal and no trailing .0: 60, 163.4 */
export const fmtMins = (min) => (+min).toFixed(1).replace(/\.0$/, '');
