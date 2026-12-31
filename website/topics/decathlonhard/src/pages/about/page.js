// 测试说明，见 docs/about.md。文字全在 content/<语言>/about.json，这里只配图：一节一种画法，按节的 id 找
import { attrs, html, pick, t } from '../../core/index.js';
import { backdrop, heading, pageHead } from '../../ui/index.js';
import { facts, rich } from '../../reading/text.js';
import { tocNav } from '../../reading/toc.js';
import { prop } from '../models/scenes.js';
import { dial } from './dial.js';
import { alone, entry, hours, kit, machine, parts, plan, price, run, share, ties, tokens, tool, zero } from './draw.js';
import { orbits } from './ground.js';

const button = (x) => html`<a class="btn${x.primary && ' is-main'}" href="${x.url}"${attrs({ target: '_blank', rel: 'noopener' })}>${x.name}</a>`;
const buttons = (s) => s.links && html`<p class="actions">${s.links.map(button)}</p>`;

const BODY = {
  /** 时间线上放限时、叫回与提醒、评分；下面一排是独立作答、作答工具、测试机、记 0 分 */
  rules: (s, vars, data) => {
    const [limit, solo, call, tools, pc, score, nil] = s.rows;
    const cell = (x, art, cls = '') => html`<div class="${cls}">${art}<dt>${x.term}</dt><dd>${rich(x.text, vars)}</dd></div>`;
    const arts = run();
    const limits = [...new Set(data.tasks.map((x) => x.minutes))].sort((a, b) => a - b);
    return html`<div class="ab-run" data-run>
      <div class="ab-pick"><div class="seg" role="group" aria-label="${t('about.limits')}">${limits.map((m, i) => html`<button type="button" data-limit="${m}" aria-pressed="${i === limits.length - 1 ? 'true' : 'false'}">${m}</button>`)}</div><span>${t('about.minutes', { n: '' }).trim()}</span>
        ${limits.map((m, i) => html`<p data-fields="${m}"${attrs({ hidden: i !== limits.length - 1 })}>${data.tasks.filter((x) => x.minutes === m).map((x) => html`<span>${pick(x.area)}</span>`)}</p>`)}</div>
      <dl class="ab-line">${[limit, call, score].map((x, i) => cell(x, arts[i]))}</dl>
    </div>
    <dl class="ab-terms panel">${cell(solo, alone())}${cell(tools, tool())}${cell(pc, machine())}${cell(nil, zero(), 'is-zero')}</dl>`;
  },
  score: (s, vars, data) => {
    const [total, listed, rank] = s.rows;
    return html`<dl class="ab-score">
      <div class="ab-total"><div class="ab-ten" aria-hidden="true">${data.tasks.map((x) => html`<span class="is-${x.slug}">${prop(x.slug, { lazy: true })}<i class="num">10%</i></span>`)}</div><dt>${total.term}</dt><dd>${rich(total.text, vars)}</dd></div>
      <div class="ab-half">${entry()}<div><dt>${listed.term}</dt><dd>${rich(listed.text, vars)}</dd></div></div>
      <div class="ab-half">${ties()}<div><dt>${rank.term}</dt><dd>${rich(rank.text, vars)}</dd></div></div>
    </dl>`;
  },
  /** 「甲 × 乙」拆成两幅小图，原句的两半各写在自己的图下面 */
  cost: (s, vars) => {
    const [time, quota, api, token] = s.rows;
    const product = (x, a, b) => {
      const [l, r] = x.text.split(' × ');
      return html`<div class="is-product"><dt>${x.term}</dt><dd><span>${a}${l}</span><i>×</i><span>${b}${r.replace(/[。.]$/, '')}</span></dd></div>`;
    };
    const plain = (x, art) => html`<div><dt>${x.term}</dt><dd>${art}${rich(x.text, vars)}</dd></div>`;
    return html`<dl class="ab-bill">${product(quota, share(), plan())}${product(api, tokens(), price())}${plain(time, hours())}${plain(token, parts())}</dl><p class="note">${rich(s.note, vars)}</p>`;
  },
  retest: (s, vars) => html`<div class="ab-retest">${kit()}<div>${s.text.map((x) => html`<p>${rich(x, vars)}</p>`)}${buttons(s)}</div></div>`,
  /** 一大片格子里只亮着十格 */
  scope: (s, vars, data) => {
    const at = [[1, 2], [3, 0], [4, 3], [6, 1], [8, 3], [9, 0], [11, 2], [7, 4], [2, 4], [11, 4]];
    return html`<div class="ab-scope"><div>${s.text.map((x) => html`<p>${rich(x, vars)}</p>`)}${buttons(s)}</div>
      <div class="ab-map" aria-hidden="true">${data.tasks.map((x, i) => html`<span class="is-${x.slug}" style="--x:${at[i][0]};--y:${at[i][1]}">${prop(x.slug, { lazy: true })}</span>`)}</div></div>`;
  },
};

export default ({ data, content }) => {
  const { lead, sections = [] } = content.about ?? {};
  const vars = facts(data);
  return html`${backdrop({ tone: 'fade', height: '900px', layers: orbits() })}
<div class="ab-top">${pageHead({ title: t('common.nav.about'), en: 'About', size: 'l', under: html`<p class="lead">${lead}</p>` })}${dial(data)}</div>
<div class="reading">
  ${tocNav(sections)}
  <div class="ab-body">${sections.map((s) => html`<section id="${s.id}">${heading(s.title)}${BODY[s.id](s, vars, data)}</section>`)}</div>
</div>`;
};
