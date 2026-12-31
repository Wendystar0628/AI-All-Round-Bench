// 一个网址的整页 HTML，由 scripts/routes.mjs 在构建和开发时调用。
import { enter, t } from './core/index.js';
import { derive } from './core/data.js';
import { frame } from './shell/frame.js';
import * as home from './pages/home/page.js';
import * as leaderboard from './pages/leaderboard/page.js';
import * as boards from './pages/boards/page.js';
import * as tasks from './pages/tasks/page.js';
import * as task from './pages/task/page.js';
import * as models from './pages/models/page.js';
import * as about from './pages/about/page.js';
import * as parts from './pages/parts/page.js';

const pages = { home, leaderboard, boards, tasks, task, models, about, parts };

/** route 见 core/env.js；data 是数据文件的原样内容；text 是 { zh: { i18n, content }, en: { … } } */
export function render({ route, base, data: files, text }) {
  enter({ ...route, base }, { zh: text.zh.i18n, en: text.en.i18n });
  const data = derive(files);
  const content = { ...text.zh.content, ...text[route.lang].content };
  const ctx = { data, content, id: route.id };
  const page = pages[route.page];
  const own = page.head?.(ctx) ?? {};
  const site = t('common.site.name');
  const title = route.page === 'home' ? `${site}：${t('common.site.sub')}` : `${own.title ?? t(`common.nav.${route.page}`)} | ${site}`;
  return frame({ data, title: title.replace('：', route.lang === 'en' ? ': ' : '：'), description: own.description ?? t('common.site.description'), styles: own.styles, main: page.default(ctx) });
}
