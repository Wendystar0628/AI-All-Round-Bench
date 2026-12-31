// 选择器：系统自带的下拉框，外面统一样子。上下键可以逐个换。
//   modelSelect(data, id, { label, face })    按名次列出全部上榜型号，值是型号 id。写了 face 就只露出这几个字，如「换型号」
//   select([{ value, text }], value, { label })
import { attrs, html, modelLabel, t } from '../core/index.js';

export const select = (options, value, { label, name, face, className = '' } = {}) =>
  html`<span class="select ${className}"${attrs({ 'data-face': face })}><select aria-label="${label}"${attrs({ 'data-name': name })}>${options.map((o) => html`<option value="${o.value}"${attrs({ selected: o.value === value })}>${o.text}</option>`)}</select></span>`;

export const modelSelect = (data, id, { label = t('common.model.pick'), className, face, name = 'model' } = {}) =>
  select(data.models.map((m) => ({ value: m.id, text: `${data.score(m.id).rank}　${modelLabel(m)}` })), id, { label, name, face, className });
