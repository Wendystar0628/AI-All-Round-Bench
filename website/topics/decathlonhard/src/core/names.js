// 型号名和厂商图标。型号名一律写成「名字 (推理强度)」。
import { attrs, html, raw } from './html.js';
import { links } from './links.js';

/** 纯文字：GPT 6.3 Astra (max)，用于标题、下拉框和读屏 */
export const modelLabel = (m) => (m ? (m.effort ? `${m.name} (${m.effort})` : m.name) : '');

/** 厂商图标，大小跟着字号（1.2em），也可以由外层设 --icon */
export const vendorIcon = (m) => html`<img class="icon" src="${links.asset(`logos/${typeof m === 'string' ? m : m.logo}.svg`)}" alt="" width="24" height="24">`;

/**
 * 型号名：图标、名字、推理强度，默认链到型号页，换页时名字移到新页题名处。
 *   modelName(m)                    图标 + 名字 + 强度，是链接
 *   modelName(m, { short: true })   只写简称，如 6.3Astra，用在图上标注
 *   modelName(m, { link: false })   不带链接。{ icon: false } 不带图标
 */
export function modelName(m, { short = false, link = true, icon = true } = {}) {
  const text = short
    ? html`<span class="model-text">${m.short || m.name}</span>`
    : html`<span class="model-text">${m.name}</span>${m.effort && html` <span class="model-effort">(${m.effort})</span>`}`;
  const tag = link ? 'a' : 'span';
  const more = attrs({ class: 'model', href: link && links.model(m), 'data-relay': link });
  return html`<${raw(tag)}${more}>${icon && vendorIcon(m)}<span class="model-name">${text}</span></${raw(tag)}>`;
}
