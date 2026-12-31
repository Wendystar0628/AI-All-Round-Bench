// 对比名单：最多四个型号 id，按加入的先后排，本次访问内保留，各页共用。
//
//   compareButton(m)               「加入对比」按钮，点击和状态全站统一接好
//   getCompare()  setCompare(ids)  toggleCompare(id)      onCompare((ids) => …) 名单变了就调用
//   网址带 cmp= 时以网址为准
import { getList, html, modelLabel, session, t } from '../core/index.js';
import { showTip } from './tip.js';

export const MAX_COMPARE = 4;
let ids = null;
let known = () => true;

export function getCompare() {
  if (!ids) {
    const url = getList('cmp');
    ids = [...new Set(url.length ? url : session.get('compare', []))].filter(known).slice(0, MAX_COMPARE);
  }
  return [...ids];
}

export function setCompare(next) {
  ids = [...new Set(next)].filter(known).slice(0, MAX_COMPARE);
  session.set('compare', ids);
  paint();
  dispatchEvent(new CustomEvent('hard:compare', { detail: [...ids] }));
}

/** 名单已满时返回 false，不改动 */
export function toggleCompare(id) {
  const now = getCompare();
  if (now.includes(id)) setCompare(now.filter((x) => x !== id));
  else if (now.length < MAX_COMPARE) setCompare([...now, id]);
  else return false;
  return true;
}

export const onCompare = (fn) => addEventListener('hard:compare', (e) => fn(e.detail));

export const compareButton = (m) =>
  html`<button type="button" class="btn is-small cmp" data-compare="${m.id}" aria-pressed="false" aria-label="${t('common.compare.add')} ${modelLabel(m)}"><span class="cmp-add">${t('common.compare.add')}</span><span class="cmp-on">${t('common.compare.on')}</span></button>`;

function paint(root = document) {
  const now = getCompare();
  for (const b of root.querySelectorAll('[data-compare]')) b.setAttribute('aria-pressed', String(now.includes(b.dataset.compare)));
}
/** 页面重画了带按钮的列表以后调用一次 */
export const paintCompare = paint;

export function wireCompare(data) {
  known = (id) => !!data.model(id);
  const url = getList('cmp');
  if (url.length) setCompare(url);
  else paint();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-compare]');
    if (b && !toggleCompare(b.dataset.compare)) showTip(html`${t('common.compare.full', { n: MAX_COMPARE })}`, b, { pinned: true });
  });
  // 后退回来时页面可能原样复活，名单取别的页改过之后的
  addEventListener('pageshow', (e) => e.persisted && setCompare(session.get('compare', [])));
}
