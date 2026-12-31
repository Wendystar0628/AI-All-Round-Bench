// 页内目录：左侧一列，跟着读到的位置标出当前章节。窄屏收成页头下的一条，点开选章节。
//   tocNav([{ id: 'rules', title: '统一规则' }], { label })    → HTML，和正文一起放进 <div class="reading">：
//       <div class="reading">${tocNav(sections)}<div class="prose">…<section id="rules">…</div></div>
//   wireToc(root)                                              接上当前章节和窄屏的开合
import { attrs, html, t } from '../core/index.js';

export const tocNav = (items, { label = t('common.toc') } = {}) => html`<nav class="toc" aria-label="${label}">
  <button type="button" class="toc-now" aria-expanded="false"><span>${items[0]?.title}</span></button>
  <ol>${items.map((x, i) => html`<li><a href="#${x.id}"${attrs({ 'aria-current': i === 0 && 'true' })}>${x.title}</a></li>`)}</ol>
</nav>`;

export function wireToc(root) {
  const nav = root.querySelector('.toc');
  const now = nav.querySelector('.toc-now');
  const items = [...nav.querySelectorAll('a')].map((a) => ({ a, el: document.getElementById(a.hash.slice(1)) }));
  const open = (on) => {
    nav.classList.toggle('is-open', on);
    now.setAttribute('aria-expanded', String(on));
  };
  const mark = () => {
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
    const top = innerHeight * 0.3;
    const at = end ? items.at(-1) : (items.findLast(({ el }) => el.getBoundingClientRect().top <= top) ?? items[0]);
    for (const { a } of items) a === at.a ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    now.firstElementChild.textContent = at.a.textContent;
  };
  now.addEventListener('click', () => open(!nav.classList.contains('is-open')));
  nav.addEventListener('click', (e) => e.target.closest('a') && open(false));
  document.addEventListener('click', (e) => !nav.contains(e.target) && open(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && open(false));
  addEventListener('scroll', mark, { passive: true });
  mark();
}
