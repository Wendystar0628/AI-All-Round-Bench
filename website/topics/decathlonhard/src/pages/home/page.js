// 首页，见 docs/home.md。这里的 HTML 在生成页面时写好，main.js 只接交互和动画。
import { attrs, fmtTotal, html, links, modelName, t } from '../../core/index.js';
import { backdrop, costValue, heading, scoreBar } from '../../ui/index.js';
import { hero } from './scene.js';
import { strips } from './strips.js';

const TOP = 3;

const topItem = (data, id, on) => html`<li><button type="button" class="top-item" data-pick="${id}" aria-pressed="${String(on)}">
  <span class="top-rank${data.score(id).rank === 1 && ' is-first'}"><i>${data.score(id).rank}</i></span>
  <span class="top-name">${modelName(data.model(id))}</span>
  <b class="top-total num">${fmtTotal(data.score(id).total)}</b>
  <span class="top-bar">${scoreBar(data.score(id).total)}</span>
  <span class="top-cost">${costValue(data.cost(id))}</span>
</button></li>`;

const board = (data) => {
  const ids = data.order.slice(0, TOP);
  return html`<section class="board" aria-label="${t('home.board')}">
  <div class="top" data-grow style="--n:${ids.length}"><ol>${ids.map((id, i) => topItem(data, id, i === 0))}</ol><a class="btn is-main" href="${links.leaderboard()}">${t('home.scores')}</a></div>
  <div class="sheet">${strips(data, data.order[0])}</div>
</section>`;
};

const arrow = (out) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${out ? 'M6 18L17.5 6.5M8.5 6H18V15.5' : 'M3 12H20M13.5 5.5L20 12L13.5 18.5'}" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;

function more(data, content) {
  const retest = content.about?.sections.find((x) => x.id === 'retest')?.links?.find((x) => x.primary);
  const way = (name, note, url, out) => html`<li><a class="way" href="${url}"${attrs({ target: out && '_blank', rel: out && 'noopener' })}><b>${name}</b><span>${note}</span>${arrow(out)}</a></li>`;
  return html`<section class="section more">
  ${data.explain && html`<a class="film" href="${data.explain.url}" target="_blank" rel="noopener" aria-label="${t('home.explain')}"><span class="film-in"><img src="/src/assets/home/explain.webp" width="1200" height="675" alt="" loading="lazy" decoding="async"><span class="film-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.2L20 12L7 19.8Z" fill="currentColor"/></svg></span></span></a>`}
  <div class="more-text">${heading(t('home.explain'))}<p>${t('home.explainNote')}</p>
    <ul>${way(t('common.nav.about'), t('home.aboutNote'), links.about())}${retest && way(retest.name, t('home.retestNote'), retest.url, true)}</ul></div>
</section>`;
}

/* ---------- 底：赛场的构造线向下延伸 ---------- */
const arcs = html`<svg viewBox="0 0 1600 1500" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><g class="bd-line">${[220, 330, 440, 560, 690].map((r) => html`<circle cx="1330" cy="40" r="${r}"/>`)}${[160, 250, 350].map((r) => html`<circle cx="120" cy="860" r="${r}"/>`)}</g><path class="bd-main" d="M1330 40m-385 0a385 385 0 0 0 770 0"/><path class="bd-accent" d="M-60 760A300 300 0 0 1 350 660"/></svg>`;
const ticks = html`<svg viewBox="0 0 1600 1500" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><g class="bd-main">${Array.from({ length: 41 }, (_, i) => { const a = Math.PI * (0.1 + i * 0.02), q = i % 5 ? 12 : 26; return html`<path d="M${(1330 + 560 * Math.cos(a)).toFixed(1)} ${(40 + 560 * Math.sin(a)).toFixed(1)}L${(1330 + (560 + q) * Math.cos(a)).toFixed(1)} ${(40 + (560 + q) * Math.sin(a)).toFixed(1)}"/>`; })}</g><g class="bd-small"><rect x="236" y="1040" width="18" height="18"/><rect x="1386" y="860" width="26" height="26"/><rect x="1420" y="906" width="12" height="12"/></g></svg>`;

export default ({ data, content }) => html`
${backdrop({ tone: 'none', height: '100%', layers: [{ art: arcs, depth: 0.3, drift: [14, 10, 34] }, { art: ticks, depth: 0.7, drift: [-16, 12, 26] }] })}
${hero(data)}
${data.order.length > 0 ? board(data) : html`<p class="section empty">${t('common.scale.none')}</p>`}
${more(data, content)}`;
