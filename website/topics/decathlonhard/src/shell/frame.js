// 每页相同的部分：<head>、页头、页脚。纯字符串，由 render.js 在 Node 里拼进页面。
import { ISSUES, REPO, altHref, attrs, esc, fmtDate, html, href, lang, links, pick, raw, route, t, tv, words } from '../core/index.js';

export const NAV = [
  { key: 'home', path: '' },
  { key: 'leaderboard', path: 'leaderboard/' },
  { key: 'boards', path: 'boards/' },
  { key: 'models', path: 'models/' },
  { key: 'tasks', path: 'tasks/' },
  { key: 'about', path: 'about/' },
];
const SECTION = { task: 'tasks' };

// 第一次绘制之前要定下来的几件事：语言跳转，开销口径，图表是否从 0 长起，换页时接住名字
const early = () => `(function(){var d=document.documentElement,q=new URLSearchParams(location.search),s={};
try{s=localStorage;var p=s.getItem('octa.lang'),inside=document.referrer&&new URL(document.referrer).origin===location.origin;
if(p!=='zh'&&p!=='en'){p=/^zh/i.test(navigator.language||'')?'zh':'en';s.setItem('octa.lang',p)}
if(p!=='${lang}'&&!inside&&!q.has('stay'))location.replace(${JSON.stringify(altHref(lang === 'en' ? 'zh' : 'en'))}+location.search+location.hash)}catch(e){}
if(q.get('cost')==='api')d.dataset.cost='api';
if(!matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('grows');setTimeout(function(){if(!d.classList.contains('is-ready'))d.classList.remove('grows')},4000)}
addEventListener('pagereveal',function(e){if(e.viewTransition)e.viewTransition.ready.catch(function(){});try{var to=sessionStorage.getItem('octa.hard.relay');sessionStorage.removeItem('octa.hard.relay');
var el=e.viewTransition&&to===location.pathname&&document.querySelector('[data-relay-target]');if(!el)return;
el.style.viewTransitionName='relay';var off=function(){el.style.viewTransitionName=''};e.viewTransition.finished.then(off,off)}catch(x){}})})();`;

const mark = html`<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M0 0H32V32H0Z" fill="#4F80D0"/><path d="M13.2 5.5H18.8V27H13.2Z" fill="#fff"/><path d="M4 15.4H21L24.6 10.6L28.6 15.6Q29 17.2 27.6 17.2H4Z" fill="#fff"/></svg>`;
const hubMark = html`<svg class="hub-mark" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10H17M3 10L8.4 4.6M3 10L8.4 15.4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
const lens = html`<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.6" cy="8.6" r="5.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12.6 12.6L17 17" stroke="currentColor" stroke-width="2.4"/></svg>`;

// 中文页的英文小字，取英文界面文字
const sub = (key) => lang !== 'en' && html`<small lang="en">${key.split('.').reduce((o, k) => o?.[k], words('en').common)}</small>`;
const brand = () => html`${mark}<span class="brand-name"><span>${t('common.site.name')}</span>${sub('site.name')}</span>`;

function top() {
  const here = SECTION[route.page] ?? route.page;
  const bare = route.path.replace(/^en\//, '');
  const other = (l, text, name) => html`<a href="${altHref(l)}" lang="${name}" hreflang="${name}" data-lang="${l}"${attrs({ 'aria-current': l === lang && 'true' })}>${text}</a>`;
  return html`<a class="skip" href="#main">${t('common.shell.skip')}</a>
<header class="head" data-shell="head"><div class="head-in">
  <a class="hub" href="${links.hub()}" title="${t('common.shell.hubTitle')}" aria-label="${t('common.shell.hubTitle')}">${hubMark}</a>
  <a class="brand" href="${links.home()}">${brand()}</a>
  <nav class="nav" aria-label="${t('common.nav.label')}">${NAV.map((n) => html`<a href="${href(n.path)}"${attrs({ 'aria-current': n.key === here && (bare === n.path ? 'page' : 'true') })}><span>${t(`common.nav.${n.key}`)}</span>${sub(`nav.${n.key}`)}</a>`)}</nav>
  <button type="button" class="head-search" data-shell="search" aria-haspopup="dialog" aria-keyshortcuts="/ Control+K">${lens}<span>${t('common.search.button')}</span><kbd>/</kbd></button>
  <div class="head-lang" role="group" aria-label="${t('common.shell.lang')}">${other('zh', '中', 'zh-CN')}<i></i>${other('en', 'EN', 'en')}</div>
</div></header>
<p class="banner"><span>${tv('common.banner').map((s, i) => html`${i > 0 && html`<i aria-hidden="true"></i>`}<span>${s}</span>`)}</span></p>`;
}

// 页脚：上面是字标和链接，最底下一条深墨蓝窄带列十个领域，和影片底部的章节条同一个样子
function bottom(data) {
  const out = (url, text) => html`<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  return html`<footer class="foot" data-shell="foot"><div class="foot-in">
  <p class="foot-name">${brand()}</p>
  <nav aria-label="${t('common.shell.footNav')}"><a href="${links.hub()}">${t('common.shell.hub')}</a><a href="${links.about()}">${t('common.nav.about')}</a>${out(REPO, 'GitHub')}${out(ISSUES, t('common.shell.feedback'))}</nav>
  <p class="foot-note">${data.updated && html`<span>${t('common.shell.updated', { date: fmtDate(data.updated) })}</span>`}${out(t('common.shell.icpUrl'), t('common.shell.icp'))}</p>
</div>
<nav class="foot-fields" aria-label="${t('common.shell.fields')}"><ol>${data.tasks.map((x) => html`<li><a href="${links.task(x)}"${attrs({ 'aria-current': route.page === 'task' && route.id === x.key && 'page' })}>${pick(x.area)}</a></li>`)}</ol></nav></footer>`;
}

/** 整页 HTML。title、description 是纯文字，main 是页面自己的内容 */
export function frame({ data, title, description, main, styles = [] }) {
  const { page, id, base, path } = route;
  const other = lang === 'en' ? 'zh' : 'en';
  return `<!doctype html>
<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#1D2C4E">
<meta name="color-scheme" content="light">
<link rel="alternate" hreflang="${other === 'en' ? 'en' : 'zh-CN'}" href="${esc(altHref(other))}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
<script>${early()}</script>
<link rel="stylesheet" href="/src/styles/site.css">
<link rel="stylesheet" href="/src/pages/${page}/style.css">
${styles.map((s) => `<link rel="stylesheet" href="${s}">`).join('\n')}
</head>
<body data-page="${page}" data-lang="${lang}" data-id="${esc(id)}" data-base="${esc(base)}" data-path="${esc(path)}">
${top()}
<main id="main" class="page page-${page}" tabindex="-1">
${raw(main)}
</main>
${bottom(data)}
<script type="module" src="/src/pages/${page}/main.js"></script>
</body>
</html>
`;
}
