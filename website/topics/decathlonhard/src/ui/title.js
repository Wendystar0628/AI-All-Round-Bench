// 页面题名和区块标题。一个标题只用一种字重，层级靠大小。
//
//   pageHead({ title, en, size, under })     题名（深墨蓝雕版字）、宋体的一横、横下的说明，一页一个
//   heading('十题成绩', { id, en, rule })     区块标题 <h2>。旧写法 heading('十题', '成绩', {…}) 照样能用，两段连成一种字重
//   engrave('数学')                          雕版字，只用在页面题名上，一页一处
//   splitTitle('机器人运动控制')              把长名字断成两截，只用来决定在哪里换行，不分粗细
import { attrs, html, lang, tv } from '../core/index.js';

let n = 0;

// 透明的真字撑开位置，可以选中和朗读；上面叠一份 SVG：右下排线影、衬纸边、墨色平涂、内侧亮线。尺寸全用 em，跟着字号走。
// 颜色取 --engrave（字）、--engrave-shade（排线影）、--engrave-light（亮线）、--engrave-paper（衬边），深底上改这四个变量就行
export function engrave(text) {
  const id = `e${(n = (n + 1) % 1e6)}`;
  const box = html` maskUnits="userSpaceOnUse" x="-1em" y="-2em" width="40em" height="4em"`;
  const T = (more) => html`<text ${more}>${text}</text>`;
  return html`<span class="engrave"><svg width="1" height="1" aria-hidden="true"><defs><pattern id="${id}p" width=".06em" height=".044em" patternUnits="userSpaceOnUse"><rect width=".06em" height=".017em" fill="var(--engrave-shade)"/></pattern><mask id="${id}a"${box}>${T(html`fill="#fff"`)}${T(html`fill="none" stroke="#000" stroke-width=".044em"`)}</mask><mask id="${id}b"${box}><rect x="-1em" y="-2em" width="40em" height="4em" fill="#fff"/><g style="transform:translate(.011em,0)">${T(html`fill="#000"`)}${T(html`fill="none" stroke="#fff" stroke-width=".04em"`)}</g></mask></defs><g style="transform:translate(.038em,.038em)">${T(html`fill="url(#${id}p)"`)}</g>${T(html`fill="var(--engrave-paper)" stroke="var(--engrave-paper)" stroke-width=".034em" stroke-linejoin="round"`)}${T(html`fill="var(--engrave)"`)}<g mask="url(#${id}a)"><g mask="url(#${id}b)"><rect x="-1em" y="-2em" width="40em" height="4em" fill="var(--engrave-light)"/></g></g></svg><span class="engrave-text">${text}</span></span>`;
}

const latin = (s) => /^[\x20-\x7e]+$/.test(s);

/** 按 i18n common.boldPart 里登记的词断成 [前, 后]，没有登记的取最后两个字（英文取最后一个词） */
export function splitTitle(text) {
  const part = tv('common.boldPart').find((s) => text.endsWith(s) && text.length > s.length);
  if (part) return [text.slice(0, -part.length), part];
  const at = lang === 'en' || latin(text) ? text.lastIndexOf(' ') + 1 : text.length - 2;
  return at > 0 && text.length > 4 ? [text.slice(0, at), text.slice(at)] : ['', text];
}

/** 型号名：[第一个词, 其余] */
export function splitModel(name) {
  const at = name.indexOf(' ') + 1;
  return at > 0 ? [name.slice(0, at), name.slice(at)] : ['', name];
}

/** 大致有几个字宽：汉字算 1，西文算 0.62 */
const ems = (s) => [...s].reduce((w, c) => w + (c > '\u2e7f' ? 1 : 0.62), 0);

/**
 * title 是整句文字，或分好换行处的几截 ['形式化', '数学']。size：'xl'（132/64，默认）、'l'（96/52）、'm'（72/42），长题名用小的。
 * en 是跟在中文题名后面的英文小字，英文页不显示。after 接在题名后面，如推理强度；under 挂在横线下；
 * rule 为 false 时不画那一横；relay 为真时，点进来的名字会落到这里。
 */
export function pageHead({ title, en, size = 'xl', after, under, relay = false, rule = true }) {
  const whole = [].concat(title).join('');
  const parts = latin(whole) ? whole.trim().split(/\s+/) : Array.isArray(title) ? title.filter(Boolean) : splitTitle(title).filter(Boolean);
  return html`<header class="page-head">
  <h1 class="title is-${size}"${attrs({ 'data-relay-target': relay, style: `--fit:${Math.max(...parts.map((p) => ems(p.trim()))).toFixed(2)}` })}>${parts.map((p, i) => html`${i > 0 && (latin(whole) ? ' ' : html`<wbr>`)}${engrave(p.trim())}`)}${after && html` <span class="title-after">${after}</span>`}${en && lang !== 'en' && html` <span class="title-en" lang="en">${en}</span>`}</h1>
  ${rule && html`<span class="heng" aria-hidden="true"></span>`}
  ${under && html`<div class="page-under">${under}</div>`}
</header>`;
}

/** 区块标题。level 3 是小一号的 <h3>；en 是旁边的英文小字，英文页不显示；rule 为真时后面接一条细线，占满这一行 */
export function heading(text, rest, options) {
  const more = typeof rest === 'string';
  const { id, level = 2, en, rule = false } = (more ? options : rest) ?? {};
  const body = html`<span>${text}${more && rest}</span>${en && lang !== 'en' && html`<i lang="en">${en}</i>`}`;
  const cls = `heading${level === 3 ? ' is-small' : ''}${rule ? ' has-rule' : ''}`;
  return level === 3 ? html`<h3 class="${cls}"${attrs({ id })}>${body}</h3>` : html`<h2 class="${cls}"${attrs({ id })}>${body}</h2>`;
}
