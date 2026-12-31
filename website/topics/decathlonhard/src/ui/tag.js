// 小标签和名次。
//   tag('当前', 'sun')     黄底是重点，'navy' 深墨蓝底是类别名，'line' 粉色是拒绝作答这类状态，不写第二个参数是浅蓝底
//   stateTag(result)       data.result() 的拒绝作答、未提交，平时不输出
//   rankNo(3)              榜单里的名次，斜体
//   rankOf(2, 30)          「2 / 30」，第一名用黄色标签
import { html, t } from '../core/index.js';

export const tag = (text, kind = '') => html`<span class="tag${kind && ` is-${kind}`}">${text}</span>`;
export const stateTag = (r) => r?.state && tag(t(`common.state.${r.state}`), 'line');
export const rankNo = (n) => html`<i class="rank">${n}</i>`;
export const rankOf = (n, all) => (n === 1 ? html`<span class="rank-of">${tag(html`<b class="num">1</b>`, 'sun')} / ${all}</span>` : html`<span class="rank-of"><b class="num">${n ?? '–'}</b> / ${all}</span>`);
