// 网址参数和浏览器存储。
//   getParam('view', 'total')   getList('cmp')
//   setParams({ view: 'cost', cmp: ['a', 'b'], sort: null }, { push: true })   null、空串、空数组删掉这一项，不刷新页面

export const getParam = (name, fallback = null) => new URLSearchParams(location.search).get(name) || fallback;
export const getList = (name) => (getParam(name) ?? '').split(',').filter(Boolean);

export function setParams(values, { push = false } = {}) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(values)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) url.searchParams.delete(k);
    else url.searchParams.set(k, String(v));
  }
  const next = url.pathname + url.search.replace(/%2C/gi, ',') + url.hash;
  if (next !== location.pathname + location.search + location.hash) history[push ? 'pushState' : 'replaceState'](history.state, '', next);
}

// 语言键 octa.lang 和总站、别的专题站共用，存的是纯文字；本站自己的键前面加 octa.hard.，存 JSON。
const store = (area) => ({
  get(key, fallback = null) {
    try {
      return JSON.parse(area().getItem(`octa.hard.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      area().setItem(`octa.hard.${key}`, JSON.stringify(value));
    } catch {}
  },
});
export const local = store(() => localStorage);
export const session = store(() => sessionStorage);

/** 光标在输入框里时，快捷键不触发 */
export const isTyping = (el = document.activeElement) => !!el?.closest?.('input, textarea, select, [contenteditable]');
