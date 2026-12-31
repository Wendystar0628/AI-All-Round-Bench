// 排行总榜，见 docs/leaderboard.md。榜单先按总分写在 HTML 里，main.js 接筛选、对比、排序、权重和网址参数。
import { fmtDate, html, lang, links, minuteRange, pick, raw, REPO, t } from '../../core/index.js';
import { backdrop } from '../../ui/backdrop.js';
import { heading, pageHead } from '../../ui/index.js';
import { facts, rich } from '../../reading/text.js';
import { versusHead } from '../../board/compare.js';
import { icon } from '../../board/icons.js';
import { choice } from '../../board/menu.js';
import { totalTable } from '../../board/table.js';
import { toolbar } from '../../board/tools.js';
import { star } from './star.js';

export const head = () => ({ description: t('leaderboard.description') });

const c = (k, v) => t(`common.board.${k}`, v);
const basisChoice = (name) => choice(name, { label: c('basis'), options: ['plan', 'api'].map((v) => ({ value: v, text: t(`common.cost.${v}`), note: t(`common.cost.${v}Note`) })), value: 'plan' });
const imageButton = (key) => html`<button type="button" class="btn is-small" data-image="${key}">${icon.image}${c('image')}</button>`;

// 网址里带着筛选、排序这类状态时，等 main.js 排好再露出榜单，免得先闪一下默认的次序
const early = `(function(){var q=new URLSearchParams(location.search);if(['show','sort','dir','w','view','cost'].some(function(k){return q.has(k)})){var d=document.documentElement;d.classList.add('is-late');setTimeout(function(){d.classList.remove('is-late')},4000)}})()`;

function notes(data, content) {
  const cost = content.about?.sections.find((x) => x.id === 'cost');
  const vars = facts(data);
  return cost && html`<section class="section lb-notes" id="notes">${heading(t('leaderboard.notes'), { level: 3 })}
<dl>${cost.rows.filter((r) => r.term !== t('leaderboard.hours')).map((r) => html`<div><dt>${r.term}</dt><dd>${rich(r.text, vars)}</dd></div>`)}</dl>
<p class="note">${rich(cost.note, vars)}${data.order.some((id) => data.cost(id).estimated) && t('leaderboard.estimated')} <a class="link" href="${links.about('cost')}">${t('common.nav.about')}</a></p></section>`;
}

export default ({ data, content }) => {
  const n = data.order.length;
  const title = pageHead({ title: t('common.nav.leaderboard'), en: 'Leaderboard', size: 'l', under: html`<p class="facts"><span>${t('leaderboard.updated', { date: fmtDate(data.updated) })}</span><a class="link" href="${REPO}" target="_blank" rel="noopener">GitHub</a>${data.explain && html`<a class="link" href="${data.explain.url}" target="_blank" rel="noopener">${t('leaderboard.explain')}</a>`}</p>` });
  const back = backdrop({ tone: 'none', height: '760px', className: 'lb-back', layers: [{ art: star(), depth: 0.7 }] });
  if (!n) return html`${back}${title}<p class="empty">${t('common.scale.none')}</p>`;
  const figure = (value, name) => html`<div><dd class="num" data-count>${value}</dd><dt>${name}</dt></div>`;
  return html`${back}
<div class="lb-head">${title}<dl class="lb-figures">${figure(n, t('leaderboard.figure.models'))}${figure(data.tasks.length, t('leaderboard.figure.areas'))}${figure(minuteRange(data.tasks), t('leaderboard.figure.minutes'))}</dl></div>
${toolbar(data, {
    weights: true,
    left: n > 1 && html`${choice('sort', { label: c('sort'), options: ['total', 'cost', 'tokens'].map((v) => ({ value: v, text: c(v) })), value: 'total' })}<button type="button" class="tb" data-dir="desc" title="${c('dir')}"><i class="tb-dir" aria-hidden="true"></i><span>${c('desc')}</span></button>`,
  })}
<script>${raw(early)}</script>
<section class="board panel lb-total" data-board="total" data-grow>
  <h2 class="lb-side"><span>${c('total')}</span>${lang !== 'en' && html`<i lang="en" aria-hidden="true">Overall</i>`}</h2>
  <div class="board-main"><div class="board-acts">${basisChoice('basis')}${imageButton('total')}</div>${totalTable(data)}<p class="empty" data-empty hidden>${c('empty')}</p></div>
</section>
${n > 1 && html`<section class="board panel" data-board="versus" hidden>${versusHead()}<div data-versus></div></section>`}
<section class="board panel lb-cost" data-board="cost">
  <div class="board-head">${heading(t('leaderboard.cost.title'), { en: 'Score × Cost' })}<div class="board-acts">${choice('y', { label: t('leaderboard.cost.y'), options: [{ value: 'total', text: c('total') }, ...data.tasks.map((x) => ({ value: x.slug, text: pick(x.area), group: c('score') }))], value: 'total' })}${basisChoice('basis-2')}${imageButton('cost')}</div></div>
  <p class="lb-keys" aria-hidden="true"><span><i class="is-front"></i>${t('leaderboard.cost.front')}</span><span><i></i>${t('leaderboard.cost.vendor')}</span></p>
  <div class="chart"></div>
  <div class="lb-front"></div>
</section>
${notes(data, content)}`;
};
