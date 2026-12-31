// 一道题的页面，见 docs/tasks.md「题目页」。id 是题目键
import { attrs, fmtCNY, fmtMinutes, fmtScore, fmtTokens, html, lang, links, modelLabel, modelName, pick, t, tv } from '../../core/index.js';
import { heading, rankNo, scoreBar, select, sortAttr, sortHead, stateTag, taskImage } from '../../ui/index.js';
import { partsChart } from '../../charts/index.js';
import { scenes } from './scenes/index.js';
import { COLUMNS, FIRST, START } from './board.js';
import { deco } from './deco.js';

export const head = ({ data, id }) => {
  const task = data.task(id);
  return { title: `${pick(task.area)}：${pick(task.title)}`, description: pick(task.line), styles: [`/src/pages/task/scenes/${task.slug}/style.css`] };
};

/** 场景上方的十题导轨：编号加领域名，当前这一题是墨蓝块 */
const rail = (data, id) => html`<nav class="rail" aria-label="${t('task.switch')}"><ol>${data.tasks.map((x, i) => html`<li><a href="${links.task(x)}" data-relay${attrs({ 'aria-current': x.key === id && 'page' })}><i>${i + 1}</i><span>${pick(x.area)}</span></a></li>`)}</ol></nav>`;

// 两半的结果各占一行：整机模拟加速 1.90 倍 / 数据压缩与读写 18/21 例正确
const result = (r) => stateTag(r) || (r.result ? pick(r.result).split(/，|, /).map((x) => html`<span class="line">${x}</span>`) : html`<span class="is-none">${t('common.none')}</span>`);

const row = (data, task, mid, i) => {
  const r = data.result(mid, task.key);
  const cell = (key, text, none) => html`<td class="c-${key} num${none && ' is-none'}"><span class="c-name">${t(`task.col.${key}`)}</span><span>${text}</span></td>`;
  return html`<tr data-id="${mid}"${attrs({ hidden: i >= FIRST })}>
    <td class="c-rank">${rankNo(r.rank ?? '–')}</td>
    <td class="c-model">${modelName(data.model(mid))}</td>
    <td class="c-score">${scoreBar(r.score)}<b class="num">${fmtScore(r.score)}</b>${stateTag(r)}</td>
    <td class="c-result">${result(r)}</td>
    ${cell('minutes', fmtMinutes(r.minutes), r.minutes == null)}
    ${cell('cost', fmtCNY(r.api_cny, r.estimated), r.api_cny == null)}
    ${cell('tokens', fmtTokens(r.tokens), r.tokens == null)}
    <td class="c-more"><button type="button" class="more" aria-expanded="false" aria-label="${t('common.more')} ${modelLabel(data.model(mid))}"></button></td>
  </tr>`;
};

const all = (n) => n > FIRST && html`<button type="button" class="all" data-all aria-expanded="false"><span class="all-more">${t('task.all', { n })}</span><span class="all-less">${t('task.less')}</span></button>`;

function board(data, task) {
  const ids = data.ranking(task.key);
  if (!ids.length) return html`<section class="sheet board" id="ranking">${tab('task.ranking')}<p class="empty">${t('common.scale.none')}</p></section>`;
  const th = (key, under) => html`<th class="c-${key}" scope="col"${sortAttr(START, key)}>${sortHead(key, t(`task.col.${key}`), START)}${under && html`<small>${under}</small>`}</th>`;
  const guessed = ids.some((id) => data.result(id, task.key).estimated);
  const note = tv('task.notes')[task.key];
  return html`<section class="sheet board" id="ranking" data-by="${START.key}">
  <div class="board-head">${tab('task.ranking')}${select(COLUMNS.map((c) => ({ value: c.key, text: t('common.sort.by', { name: t(`task.col.${c.key}`) }) })), START.key, { label: t('task.sort'), className: 'board-sort' })}</div>
  <div class="scroll-x"><table class="table">
    <thead><tr><th class="c-rank" scope="col">${t('task.col.rank')}</th><th class="c-model" scope="col">${t('task.col.model')}</th>${th('score')}<th class="c-result" scope="col">${t('task.col.result')}</th>${th('minutes', t('task.limit', { n: task.minutes }))}${th('cost', t('common.cost.api'))}${th('tokens')}<th class="c-more"></th></tr></thead>
    <tbody data-grow>${ids.map((id, i) => row(data, task, id, i))}</tbody>
  </table></div>
  ${all(ids.length)}
  ${(note || guessed) && html`<p class="note">${note && html`<span>${note}</span>`}${guessed && html`<span>${t('task.guessed')}</span>`}</p>`}
  ${task.items?.length > 0 && html`<div class="parts">${heading(tv('task.parts').join(''), { level: 3, en: 'Breakdown', rule: true })}${partsChart(data, task, { ids, limit: FIRST })}${all(ids.length)}</div>`}
</section>`;
}
const tab = (key) => html`<div class="sheet-tab">${heading(tv(key).join(''), { en: 'Ranking' })}</div>`;

/* 题面与材料：一份一份的文件，各画各的图标 */
const ICON = {
  statement: 'M13 5H33L43 15V51H13ZM33 5V15H43M20 24H36M20 31H36M20 38H30',
  materials: 'M6 17V47H50V21H28L23 14H6ZM6 26H50M18 34H38M18 40H30',
  retest: 'M46 28A18 18 0 1 1 40 14.6M40 5V15H30M28 18V29L35 33',
  video: 'M6 11H50V41H6ZM23 19L36 26L23 33ZM14 49H42',
};
const doc = (kind, url, name) => html`<li><a class="doc is-${kind}" href="${url}" target="_blank" rel="noopener"><svg viewBox="0 0 56 56" aria-hidden="true"><path d="${ICON[kind] ?? ICON.materials}"/></svg><span>${name}</span><svg class="out" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9L9 3M4.2 3H9V7.8"/></svg></a></li>`;

const near = (data, task, kind) => html`<a class="near is-${kind}${task ? ` tone-${task.slug}` : ' is-all'}" href="${task ? links.task(task) : links.tasks()}">
  ${task && html`<b class="near-no" aria-hidden="true">${data.tasks.indexOf(task) + 1}</b>`}
  <span class="near-pic">${task ? taskImage(task) : html`${[data.tasks[0], data.tasks[4], data.tasks[7]].map((x) => taskImage(x))}`}</span>
  <span class="near-text"><span class="near-kind">${t(task ? `task.${kind}` : 'task.back')}</span><span class="near-area" data-relay>${task ? pick(task.area) : t('task.whole')}</span>${task && html`<span class="near-line">${pick(task.title)}</span>`}</span>
</a>`;

export default ({ data, content, id }) => {
  const task = data.task(id);
  const { task: about, hard } = content.tasks[id];
  const at = data.tasks.indexOf(task);
  const retest = content.about.sections.find((s) => s.id === 'retest')?.links.find((x) => x.primary);
  const gap = lang === 'en' ? ' ' : '';
  return html`
${rail(data, id)}
${scenes[task.slug]({ data, task, about, hard, gap })}
<div class="below">
  ${board(data, task)}
  <section class="sources" aria-label="${tv('task.sources').join('')}">${deco(task)}${heading(tv('task.sources').join(''), { en: 'Documents' })}
    <ul class="docs">${task.links.map((x) => doc(x.kind, x.url, pick(x.name)))}${retest && doc('retest', retest.url, retest.name)}${data.explain && doc('video', data.explain.url, t('task.video'))}</ul>
    ${tv('task.linkNote') && html`<p class="note">${t('task.linkNote')}</p>`}
  </section>
</div>
<nav class="nears" aria-label="${t('task.nears')}">${near(data, data.tasks[at - 1], 'prev')}${near(data, data.tasks[at + 1], 'next')}</nav>`;
};
