// 每个页面脚本都从 boot() 开始。
//
//   import { boot } from '../../shell/boot.js';
//   boot(({ data, root }) => { …给 root（<main>）里已有的 HTML 接上交互… });
//
// 到 render 时界面文字和数据都已读好。下面这些全站统一接好，页面里写了对应的属性就能用：
//   data-tip="文字"        指向或聚焦时出浮签           data-compare="型号 id"   「加入对比」按钮
//   data-grow              图第一次进入视口从 0 长起     data-relay               换页时移到新页题名处的名字
//   data-cost="plan|api"   开销口径按钮
import { enter, lang, links } from '../core/index.js';
import { derive } from '../core/data.js';
import { wireGrow, wireRelay } from '../motion.js';
import { wireBackdrops } from '../ui/backdrop.js';
import { wireCompare } from '../ui/compare.js';
import { wireCost } from '../ui/cost.js';
import { wireTips } from '../ui/tip.js';
import { wireSearch } from './search.js';

const files = import.meta.glob('../i18n/*/*.json', { import: 'default' });

async function load() {
  const { page, lang: l, id = '', path = '', base = '/' } = document.body.dataset;
  const dict = { zh: {}, en: {} };
  await Promise.all(
    (l === 'en' ? ['zh', 'en'] : ['zh']).flatMap((x) => ['common', page].map(async (ns) => {
      dict[x][ns] = (await files[`../i18n/${x}/${ns}.json`]?.()) ?? {};
    })),
  );
  enter({ page, lang: l, id, path, base }, dict);
  const read = (name) => fetch(links.data(name), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${name}.json: HTTP ${r.status}`))));
  const [models, tasks, scores] = await Promise.all(['models', 'tasks', 'scores'].map(read));
  return derive({ models, tasks, scores });
}

export async function boot(render) {
  const root = document.querySelector('main');
  try {
    const data = await load();
    wireLang();
    wireRelay();
    wireTips();
    wireSearch(data);
    wireCompare(data);
    wireCost();
    wireBackdrops(root);
    wireNav();
    await render?.({ data, root, id: document.body.dataset.id });
    wireGrow(root);
  } finally {
    document.documentElement.classList.add('is-ready');
  }
}

// 窄屏上导航可以横滑，打开时停在当前页
function wireNav() {
  const nav = document.querySelector('.nav');
  const now = nav?.querySelector('[aria-current]');
  if (now && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = now.offsetLeft - (nav.clientWidth - now.offsetWidth) / 2;
}

// 换语言：记住选择，保留网址参数，回到原来读到的地方
function wireLang() {
  const key = 'octa.hard.scroll';
  for (const a of document.querySelectorAll('[data-lang]:not(body)')) {
    a.addEventListener('click', (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      try {
        localStorage.setItem('octa.lang', a.dataset.lang);
        sessionStorage.setItem(key, String(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
      } catch {}
      if (a.dataset.lang !== lang) location.href = a.getAttribute('href') + location.search + location.hash;
    });
  }
  try {
    const at = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (at != null) requestAnimationFrame(() => scrollTo({ top: at * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }));
  } catch {}
}
