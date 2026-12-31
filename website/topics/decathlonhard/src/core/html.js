// HTML 用带标签的模板写，Node 里生成页面、浏览器里重画都用同一套。
//
//   html`<b>${name}</b>`      插入的文字自动转义；嵌套的 html`` 原样放进去；数组依次拼接；null、false 不输出
//   raw('<br>')               已经是 HTML 的字符串
//   node(html`<li>…</li>`)    变成 DOM 元素（只在浏览器里用）

class Html {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const raw = (s) => new Html(String(s ?? ''));

const put = (v) => {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Html) return v.s;
  if (Array.isArray(v)) return v.map(put).join('');
  return esc(v);
};

export const html = (parts, ...values) => new Html(parts.reduce((out, p, i) => out + p + (i < values.length ? put(values[i]) : ''), ''));

/** 属性：attrs({ 'aria-current': on && 'page', hidden: true })，false 和 null 不写 */
export const attrs = (o) =>
  raw(Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => ` ${k}${v === true ? '' : `="${esc(v)}"`}`).join(''));

export function node(h) {
  const t = document.createElement('template');
  t.innerHTML = String(h).trim();
  return t.content.firstElementChild;
}
