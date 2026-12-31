// 路由插件：由 data/*.json 和 src/pages/<类>/page.js 生成中英文全部网址，标题、名次表和说明文字直接写进 HTML。
//
//   /                 home          /models/          models（总榜第一的型号）
//   /leaderboard/     leaderboard   /models/<id>/     models
//   /boards/          boards        题目榜
//   /tasks/           tasks         /tasks/<路径名>/   task
//   /about/           about         英文在 en/ 下，路径相同
//
// 页面的 HTML 由 src/render.js 拼好，构建时在 Node 里直接运行，开发时经 Vite 载入，改完自动刷新。
// 开发时另有 /parts/，陈列全部共用部件，不进构建。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const LANGS = ['zh', 'en'];
const PAGES = ['leaderboard', 'boards', 'tasks', 'about'];

const readJSON = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (existsSync(file)) console.error(`[routes] ${file} 读不出来：${e.message}`);
    return fallback;
  }
};
/** 一个目录里的全部 JSON：{ 文件名: 内容 } */
const readFolder = (dir) =>
  existsSync(dir) ? Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [basename(f, '.json'), readJSON(join(dir, f), {})])) : {};

/** 数据目录里的三份数据，加上 meta/videos.json 里的讲解视频 */
export function readData(dir, root) {
  return {
    explain: readJSON(join(root, 'meta/videos.json'), {}).explain,
    models: readJSON(join(dir, 'models.json'), []),
    tasks: readJSON(join(dir, 'tasks.json'), []),
    scores: readJSON(join(dir, 'scores.json'), { order: [], scores: {} }),
  };
}

/** 全部路由：[{ path: 'en/tasks/robot/', page: 'task', lang: 'en', id: 'sports' }] */
export function listRoutes({ models, tasks, scores }) {
  const known = new Set(models.map((m) => m.id));
  const order = (scores.order ?? []).filter((id) => known.has(id));
  return LANGS.flatMap((lang) => {
    const pre = lang === 'en' ? 'en/' : '';
    return [
      { path: pre, page: 'home', lang, id: '' },
      ...PAGES.map((p) => ({ path: `${pre}${p}/`, page: p, lang, id: '' })),
      ...tasks.map((x) => ({ path: `${pre}tasks/${x.slug}/`, page: 'task', lang, id: x.key })),
      { path: `${pre}models/`, page: 'models', lang, id: order[0] ?? '' },
      ...order.map((id) => ({ path: `${pre}models/${id}/`, page: 'models', lang, id })),
    ];
  });
}

export function routePlugin({ root }) {
  const fixedDir = process.env.ONESHOT_SITE_DATA_DIR?.trim();
  const localDir = join(root, 'data-local');
  const src = join(root, 'src');
  let serving = false;
  let base = '/';
  let dataDir;
  let data;
  let text;
  let routes = new Map();

  const idOf = (path) => posix.join(root.replace(/\\/g, '/'), path, 'index.html');
  const refresh = () => {
    dataDir = fixedDir || (serving && existsSync(join(localDir, 'scores.json')) ? localDir : join(root, 'data'));
    data = readData(dataDir, root);
    text = Object.fromEntries(LANGS.map((l) => [l, { i18n: readFolder(join(src, 'i18n', l)), content: readFolder(join(root, 'content', l)) }]));
    const list = listRoutes(data);
    if (serving) list.push(...LANGS.map((lang) => ({ path: `${lang === 'en' ? 'en/' : ''}parts/`, page: 'parts', lang, id: '' })));
    routes = new Map(list.map((r) => [idOf(r.path), r]));
  };

  let load = () => import(pathToFileURL(join(src, 'render.js')).href);
  const render = async (route) => (await load()).render({ route, base, data, text });

  return {
    name: 'decathlonhard-routes',
    enforce: 'pre',
    config(_, { command }) {
      serving = command === 'serve';
      refresh();
      const input = Object.fromEntries([...routes].map(([id, r]) => [r.path ? r.path.slice(0, -1).replace(/\//g, '__') : 'index', id]));
      return { build: { rolldownOptions: { input } } };
    },
    configResolved(c) {
      base = c.base;
    },
    resolveId(id) {
      const n = id.replace(/\\/g, '/');
      return routes.has(n) ? n : null;
    },
    load(id) {
      const route = routes.get(id.replace(/\\/g, '/'));
      return route ? render(route) : null;
    },
    // 数据文件随构建放到 <base>data/，页面脚本从这里读
    generateBundle() {
      if (!existsSync(dataDir)) return;
      for (const f of readdirSync(dataDir)) if (f.endsWith('.json')) this.emitFile({ type: 'asset', fileName: `data/${f}`, source: readFileSync(join(dataDir, f)) });
    },
    configureServer(server) {
      load = () => server.ssrLoadModule('/src/render.js');
      server.watcher.add([dataDir, localDir, join(root, 'content'), join(root, 'meta')]);
      const reload = (file) => {
        const f = file.replace(/\\/g, '/');
        if (!/\.(json|js)$/.test(f) || f.includes('/node_modules/')) return;
        if (f.endsWith('.json')) refresh();
        server.ws.send({ type: 'full-reload' });
      };
      for (const e of ['change', 'add', 'unlink']) server.watcher.on(e, reload);

      server.middlewares.use(async (req, res, next) => {
        try {
          const url = new URL(req.url, 'http://x');
          let p = decodeURIComponent(url.pathname);
          const move = (to) => {
            res.statusCode = 302;
            res.setHeader('Location', to + url.search);
            res.end();
          };
          if (base !== '/' && p === base.slice(0, -1)) return move(base);
          if (!p.startsWith(base)) return next();
          p = p.slice(base.length);
          const send = (type, body) => {
            res.setHeader('Content-Type', `${type}; charset=utf-8`);
            res.setHeader('Cache-Control', 'no-cache');
            res.end(body);
          };
          if (/^data\/[\w-]+\.json$/.test(p)) {
            const file = join(dataDir, p.slice(5));
            return existsSync(file) && statSync(file).isFile() ? send('application/json', readFileSync(file)) : next();
          }
          if (p.endsWith('index.html')) p = p.slice(0, -'index.html'.length);
          if (p && !p.endsWith('/')) return routes.has(idOf(`${p}/`)) ? move(`${base}${p}/`) : next();
          const route = routes.get(idOf(p));
          if (!route) return next();
          send('text/html', await server.transformIndexHtml(req.url, await render(route), req.originalUrl));
        } catch (e) {
          server.ssrFixStacktrace(e);
          next(e);
        }
      });
    },
  };
}
