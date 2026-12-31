// 部件一览，只在开发时有，网址 /parts/。改共用部件时在这里看全部样子。
import { attrs, fmtHours, fmtScore, fmtTotal, html, modelName, pick } from '../../core/index.js';
import { compareButton, costSwitch, costValue, heading, modelSelect, pageHead, rankNo, rankOf, scoreBar, sortAttr, sortHead, tag, taskImage } from '../../ui/index.js';
import { facts, rich } from '../../reading/text.js';
import { tocNav } from '../../reading/toc.js';
import { partsChart } from '../../charts/index.js';

export const head = () => ({ title: '部件' });

const sort = { key: 'total', dir: 'desc' };

export default ({ data }) => {
  const ids = data.order;
  const withItems = data.tasks.filter((x) => x.items?.length);
  if (!ids.length) return html`${pageHead({ title: '部件' })}`;
  return html`${pageHead({ title: '部件', under: html`<p class="lead">开发用</p>` })}
<section class="section">${heading('题名')}${data.tasks.map((x) => html`<div style="margin-bottom:24px">${pageHead({ title: pick(x.area), size: 'm' })}</div>`)}</section>
<section class="section">${heading('按钮和标签')}<p class="actions"><a class="btn is-main" href="#">主要</a><a class="btn" href="#">次要</a><button class="btn is-small">小号</button><button class="btn" disabled>不可用</button><button class="chip" aria-pressed="true">筛选</button><button class="chip">筛选</button>${tag('第 1', 'sun')}${tag('标签')}${tag('拒绝作答', 'line')}${tag('类别', 'navy')}${rankOf(1, 30)}${rankOf(12, 30)}</p><p class="actions">${modelSelect(data, ids[0])}${modelSelect(data, ids[0], { face: '换型号' })}<input class="field-input" style="width:220px" placeholder="输入框"><label class="switch"><input type="checkbox"><i></i>拨杆</label><button class="btn is-main is-small">主要小号</button></p>${costSwitch()}</section>
<section class="section">${heading('面板', { en: 'Panels', rule: true })}<div class="grid" style="gap:40px 28px">${[['', '图版'], ['is-frame', '构造线框'], ['is-tint', '折角'], ['is-navy', '深签']].map(([c, name]) => html`<div class="panel ${c}" style="grid-column:span 3;padding:26px 24px 34px">${heading(name, { level: 3 })}<p>.panel ${c && `.${c}`}</p></div>`)}</div></section>
<section class="section">${heading('榜单表格')}<div class="panel scroll-x"><table class="table" id="rows"><thead><tr><th>名次</th><th>型号</th><th${sortAttr(sort, 'total')}>${sortHead('total', '总分', sort)}</th><th></th><th${sortAttr(sort, 'hours')}>${sortHead('hours', '总时长', sort)}</th><th${sortAttr(sort, 'cost')}>${sortHead('cost', '开销', sort)}</th><th></th></tr></thead><tbody data-grow>${ids.map((id, i) => html`<tr data-id="${id}"${attrs({ class: i === 1 && 'is-current' })}><td>${rankNo(data.score(id).rank)}</td><td>${modelName(data.model(id))}</td><td class="num">${fmtTotal(data.score(id).total)}</td><td style="width:30%">${scoreBar(data.score(id).total)}</td><td class="num">${fmtHours(data.cost(id).hours)}</td><td>${costValue(data.cost(id))}</td><td>${compareButton(data.model(id))}</td></tr>`)}</tbody></table></div></section>
${withItems.map((x) => html`<section class="section">${heading(`分项得分：${pick(x.area)}`)}<div class="panel" style="padding:20px 0">${partsChart(data, x, { focus: ids[0] })}</div></section>`)}
<section class="section">${heading('开销与总分')}<div id="scatter"></div></section>
<section class="section">${heading('长文和目录')}<div class="reading">${tocNav([{ id: 'a', title: '统一规则' }, { id: 'b', title: '用时与开销' }])}<div class="prose"><section id="a">${heading('统一规则')}<p>每题一个全新会话，不联网，不调用别的 AI，不开子代理，人工不介入。</p></section><section id="b">${heading('用时与开销')}<p>${rich('汇率按 1 美元合 {usdCny} 元，额度数据来自 [{sourceName}]({sourceUrl})，{fetched}。', facts(data))}</p></section></div></div></section>
<section class="section">${heading('入口图')}<div class="grid">${data.tasks.map((x) => html`<a class="card" href="#" style="grid-column:span 4;padding:20px">${taskImage(x)}</a>`)}</div></section>`;
};
