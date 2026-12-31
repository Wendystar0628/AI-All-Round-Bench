// 站内链接都从这里取，根路径和英文前缀不会写错。
import { lang, route } from './env.js';

export const REPO = 'https://github.com/Wendystar0628/AI-All-Round-Bench';
export const ISSUES = `${REPO}/issues`;

const query = (q) => {
  const s = new URLSearchParams(Object.entries(q ?? {}).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, String(v)])).toString().replace(/%2C/gi, ',');
  return s ? `?${s}` : '';
};

/** href('leaderboard/', { query: { view: 'compare', cmp: ['a', 'b'] }, hash: 'notes' }) */
export const href = (path = '', { query: q, hash, lang: l = lang } = {}) => route.base + (l === 'en' ? 'en/' : '') + path + query(q) + (hash ? `#${hash}` : '');

const slug = (x) => (typeof x === 'string' ? x : x.slug);

export const links = {
  /** 回总站，不加站内根路径 */
  hub: () => (lang === 'en' ? '/en/' : '/'),
  home: () => href(),
  /** links.leaderboard({ view: 'cost' }, 'notes') */
  leaderboard: (q, hash) => href('leaderboard/', { query: q, hash }),
  /** links.boards({ sort: … }, 'robot') */
  boards: (q, hash) => href('boards/', { query: q, hash }),
  tasks: () => href('tasks/'),
  /** 给 data.task() 的结果，或路径名 'robot' */
  task: (task) => href(`tasks/${slug(task)}/`),
  models: () => href('models/'),
  /** 给型号对象或 id */
  model: (m) => href(`models/${typeof m === 'string' ? m : m.id}/`),
  /** links.about('cost') */
  about: (hash) => href('about/', { hash }),
  data: (name) => `${route.base}data/${name}.json`,
  /** public/ 里的文件。生成 HTML 时根路径由 Vite 补上 */
  asset: (path) => (typeof document === 'undefined' ? '/' : route.base) + path,
};

/** 本页的另一种语言，path 是不带 en/ 的站内路径 */
export const altHref = (l) => route.base + (l === 'en' ? 'en/' : '') + route.path.replace(/^en\//, '');
