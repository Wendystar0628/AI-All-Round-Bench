# 十项全能专题网站 `website/topics/decathlon`

「AI十项全能」专题网站的源码：Vite 8 多页静态站，原生 JS 模块，图表用 D3 v7 画 SVG。它是一个独立的站点项目，遵守 `website/README.md` 的站点项目契约。设计以本项目的 `docs/` 为准，分工约定见 `docs/architecture.md`。本文是各页负责人的主要参考：怎么跑、路由怎么来、谁改哪里、共用部件的 API。

## 一、运行与构建

```sh
cd website/topics/decathlon
npm install            # 只需一次（vite@8、d3@7）
npm run dev            # 开发服务器 http://localhost:5180/ （.claude/launch.json 的 decathlon-dev 用 5188），改页面模板、i18n、数据会整页刷新
npm run sync           # 只同步素材（dev 和构建前会自动跑）
```

- 导出、构建和发布只用一条命令 `python website/tools/publish.py`（`--no-upload` 只导出和构建）；什么时候运行、发布到哪里见 `website/tools/README.md`。`package.json` 的 `build` 由它调用，站内根路径由环境变量 `ONESHOT_SITE_BASE` 给出（`/decathlon/`），没有它构建会报错；单独构建时自己设上。拼好的整站用 `python website/tools/preview.py` 看。
- 网站挂在发布域名的 `/decathlon/` 下（根路径是总站首页 `website/hub`）；开发服务器没设 `ONESHOT_SITE_BASE` 时挂在 `/`。下文的路由都相对这个基础路径。命令栏最左的「总站」回总站首页（中文页到 `/`，英文页到 `/en/`，不加基础路径）。代码里所有站内链接都经 `core/route.js`，不要手写 `/leaderboard/` 这类绝对路径；模板里给 Vite 处理的素材地址（脚本、样式、图标、`style` 里的 `url()`）写 `/favicon.svg` 这种不带基础路径的根路径，Vite 在开发和构建时都会补上。
- 数据：`data/*.json`（连同子文件夹 `stems/` 里各题的题干）由导出插件 `export.py`（经 `website/tools/export.py`）生成，`publish.py` 每次先导出再构建；构建读 `ONESHOT_SITE_DATA_DIR` 指定的目录，开发服务器优先读 `data-local/`。构建时把它们原样拷到 `dist/data/`，页面运行时再读。
- 截图验收时第一次访问会按浏览器语言跳到中文或 `/en/`；地址加 `?stay` 不跳，加 `?theme=light|dark` 临时指定主题（不记住）。截图放在仓库外，看完删掉。

## 二、路由怎么生成

`vite.config.js` 里的路由插件（`scripts/routes.mjs`）按 `pages/<类型>.html` 和 `data/*.json` 生成每个路由的 HTML，构建和开发服务器用同一套规则：

| 路由 | 页面类型 | `data-id` |
|---|---|---|
| `/`、`/en/` | `home` | 空 |
| `/leaderboard/` | `leaderboard` | 空 |
| `/unlimited/` | `unlimited` | 空（不限时榜，`data/unlimited.json` 有型号时才生成；命令栏的「不限时榜」同样，见 `docs/unlimited.md`） |
| `/categories/` | `categories` | 空 |
| `/about/` | `about` | 空 |
| `/faq/` | `faq` | 空（猜你想问，内容在 `content/<lang>/faq.json`） |
| `/tasks/` | `tasks` | 空 |
| `/tasks/<类别>/<题目>/` | `task` | `reason/formal-proof`（tasks.json 的 `path`） |
| `/models/` | `model` | 总分第 1 名的模型 id（scores.json 的 `order` 第一个）：「模型得分」入口页，静态生成，不跳转 |
| `/models/<id>/` | `model` | 模型 id（models.json 的 `id`） |
| `/zeros/` | `zeros` | 空（0分盘点：0 分来自 scores.json，原因来自 zeros.json） |

每个路由中文一份、`/en/` 下英文一份。生成的页面 `<body>` 上有 `data-page`、`data-lang`（`zh` / `en`）、`data-id`；`core/route.js` 的 `route` 读的就是它们。加模型、加题只要重新导出数据再构建，路由自动多出来。

### 页面模板 `pages/<类型>.html`

模板是普通 HTML，插件在交给 Vite 之前替换这些记号：

| 记号 | 换成 |
|---|---|
| `<!--@head-->` | 主题和语言的预载脚本、theme-color、图标、站点样式表 `src/styles/site.css`（别删） |
| `<!--@top-->` | 页顶光谱条 + 全站命令栏（别删） |
| `<!--@bottom-->` | 页脚（别删） |
| `{{lang}}` `{{htmlLang}}` | `zh` / `en`，`zh-CN` / `en` |
| `{{page}}` `{{id}}` `{{base}}` | 页面类型、`data-id`、基础路径 |
| `{{title}}` | 页标题（`common.pages.<类型>.title` + 题名或模型名 + 站名） |
| `{{name}}` `{{nameHTML}}` | 题目页：题名；模型页：`Claude Opus 5.5 (xhigh)`，`nameHTML` 是带厂商图标的模型名标记（同 `core/names.js`）。标题首帧就对，名字接力才落得上 |
| `{{t:命名空间.键}}` | i18n 文字，构建时按语言写进 HTML（英文缺键时用中文） |
| `{{href:路径}}` | 本语言下的站内链接，例如 `{{href:leaderboard/}}` |

模板顶上的注释只给负责人看，输出时会去掉。`<main id="main">` 里面由本页负责人随意改；页面脚本入口固定是 `<script type="module" src="/src/pages/<类型>/main.js">`。

## 三、目录与分工

```text
website/topics/decathlon/
  package.json  vite.config.js  README.md   骨架方
  docs/                      本专题网页的设计文档
  export.py  meta/           导出插件和站点文案
  publish/                   确认快照、暂停公示和旧网址清单
  scripts/routes.mjs  scripts/sync-assets.mjs 骨架方
  pages/<类型>.html          模板：骨架方建，<main> 里面归各页负责人
  data/                      数据方（导出脚本的产物）
  public/                    favicon.svg（网站标识：切角紫方块上的几何“10”和荧光绿四角星，分享图顶栏同用）；fonts/ decor/ logos/ icons/ 由 npm run sync 从 topics/十项全能/设计 和 assets/厂商图标 拷入，不要手改
  src/
    vendor/stellar/          技能的 stellar.css、fx.js、tokens.json、星图（sync 拷入，不要手改）
    core/  shell/  charts/  ui/  styles/  motion.js     骨架方
    reading/                 阅读页工具：左栏与目录 reading.js/.css、长文 rich.js（块与行内标记、代码块）、公式 tex.js（TeX 转 MathML，不依赖 DOM）、content.js、图示 figs/（说明页、题目详情、题目页共用）
    i18n/zh/common.json  i18n/en/common.json            骨架方
    i18n/<zh|en>/<页面类型>.json                         各页负责人
    pages/<类型>/main.js 及本页的样式和部件               各页负责人
  content/                   说明页、猜你想问（faq.json，格式见 src/pages/faq/model.js）和题目页的长文（阅读页负责人）
```

- 各页负责人只改：`pages/<自己的类型>.html` 的 `<main>`、`src/pages/<自己的类型>/`、`src/i18n/*/<自己的类型>.json`、`content/` 下自己的文件。
- 共用部件不够用时，先在自己的页面目录里扩展，在交付说明里写明，最后由整合方并入。
- 本页样式写在 `src/pages/<类型>/` 下，从 `main.js` 里 `import './style.css'`。颜色只用 `--st-*` 和下文的站点变量，不写死色值；只做布局时不必重复部件样式。
- D3 一律从 `src/charts/d3.js` 引入（`import * as d3 from '../../charts/d3.js'`），直接 `import 'd3'` 在构建后会丢掉 `selection.transition()`。

## 四、页面入口：`boot()`

```js
// src/pages/leaderboard/main.js
import './style.css';
import { boot, registerShortcut } from '../../shell/index.js';
import { rankBy, t } from '../../core/index.js';

boot(async ({ route, data, t, lang }) => {
  // route: { page, lang, id, category, task, model, base }
  // data: loadData() 的结果；读取失败时为 null（壳已显示出错提示）
  document.querySelector('[data-slot="page"]').append(/* … */);
}, { ns: [] });
```

`boot(render, { ns = [], data = true })` 依次：加载 i18n（`common` + 与页面类型同名的命名空间 + `ns`）→ 接好命令栏、搜索、快捷键、侧面板 → `loadData()` → `await render(ctx)` → 换语言后回到原阅读位置 → 地址有 `?model=` 时打开侧面板 → `<html class="is-ready">`，并派发 `document` 事件 `octa:ready`（`detail` 是 ctx）。`render` 里的报错只记到控制台，不会拖垮壳。

`src/shell/index.js` 还导出：

| 函数 | 作用 |
|---|---|
| `openSearch(q?)` / `closeSearch()` | 打开 / 关闭全站搜索 |
| `registerShortcut({ key, label, handler, ctrl?, display?, group? })` | 本页快捷键，自动列进 `?` 快捷键表的「本页」；返回注销函数。光标在输入框、或有对话框和侧面板开着时，本页快捷键不触发 |
| `openKeys()` | 打开快捷键表 |
| `openModelPanel(id, { order? })` | 打开模型侧面板；已开时直接换模型。`order` 是「上一个 / 下一个」的顺序。面板底部的主要按钮「查看全部得分」→ `/models/<id>/` |
| `closeModelPanel()` / `getPanelModel()` | 关闭；当前面板里的模型 id |
| `setPanelOrder(ids)` | 设上一个 / 下一个的顺序（如总榜当前排序；默认官方名次） |
| `switchLang(lang?)` / `toggleTheme()` | 切语言（保留查询、锚点和阅读位置）/ 切深浅（带揭幕） |

全站快捷键已注册：`/`、`Ctrl K` 搜索，`T` 深浅，`L` 语言，`?` 快捷键表，`Esc` 关对话框和侧面板。

任何元素加 `data-model-panel="<id>"`，点击就打开侧面板；元素里的链接、按钮、勾选框照常各管各的（模型行整行带它，行里的全名是去模型得分页的链接）。侧面板开着时地址带 `?model=<id>`，关掉时去掉；开、换、关都派发 `document` 事件 `octa:panel`（`detail.id`，关闭时为 `null`）。

## 五、core（`src/core/index.js` 一处全导出）

### 数据 `core/data.js`

- `loadData()` → Promise，整页只取一次。结构：

```js
{
  updated: '2026-11-04',
  models: [model],          // models.json：{ id, key, name, short, aliases, vendor, logo, agent, effort, tested }
  order: [id],              // scores.order：官方顺序（已排名按总分，后接评测中）
  categories: [category],   // tasks.json：{ key, name, en, short, short_en, icon, weight, kind, brief, brief_en, tasks: [task] }
  tasks: [task],            // 按 no 1–13 摊平：{ key, path, no, category, name, name_en, short, short_en, weight, minutes, kind, brief, deliverable, statement, … }
  scores: { id: score },    // { total, kinds:{standard,design}, categories, tasks, status:'ranked'|'testing', done, rank, category_ranks, task_ranks }
  vendors: [{ vendor, logo, count }],   // 按模型数排
  kinds: { standard: { weight, categories:[key], tasks:[key] }, design: {…} },
  costSource,               // scores.cost_source：{ name, url, fetched, usd_cny } 或 null（测试开销的换算依据）
  model(id), category(key), task(key), score(id), categoryOf(taskKey),
}
```

- 权重是百分数（类别 15、题 7.5）；分数 0–100 一位小数，没出分是 `null`。
- 测试开销在 `score(id).cost`：`{ cny, basis, plan, tokens, method, api_usd }`，页面经 `ui/cost.js` 读写。
- 不限时成绩 `core/unlimited.js`：`loadUnlimited()` → unlimited.json（没有型号时 `null`）；`unlimitedView(data, unl)` → 与 `loadData()` 同形的数据对象（只含有不限时成绩的型号，分数和名次是不限时的），另带 `view.unlimited`：`cap`、`updated`、`ids`、`main(id)`、`gain(id)`、`time(id)`、`taskTime(id, 题)`、`mainOf(id, 量度)`、`gainOf(id, 量度)`；`switchable(data)` → 页面各部件共用的一个数据对象，`D.use(view)` / `D.use(data)` 原地换线；`toHours(分钟)` → 一位小数的小时，`fmtHours(小时)` → `37.9 小时` / `37.9 h`，`fmtMins(分钟)` → 一位小数、不写多余的 `.0`。
- `loadSearch()` → search.json 的 `items`。`fetchJSON(name)` 取任一数据文件（带缓存），子文件夹照写，如题目页的 `fetchJSON('stems/reason/formal-proof')`。`bundle()` → `{ updated, models, tasks, scores, order, cost_source? }`（下载 JSON 用）。

### 名次 `core/rank.js`

量度 `by`：`'total'`、`'standard'`、`'design'`、类别 key（`'reason'`…）、题目 key（`'luban'`…）。

| 函数 | 返回 |
|---|---|
| `rankBy(data, by, { ids?, weights? })` | `[{ id, model, value, rank, ranked }]`：已排名的按分数降序（同分同名次 1,1,3，同分按全名），后接未排名的（`rank: null`）。`ids` 只取一部分，但名次仍是全体中的名次；`weights` 是自定义类别权重（只影响 `total`） |
| `rankOf(data, id, by, opts)` | `{ rank, of }`，`of` 是参与排名的模型数 |
| `valueOf(data, id, by, opts)` | 该量度的分数或 `null`（评测中的模型总分为 `null`） |
| `isBest` / `meanValue` | 是否第一（并列都算）、平均（参考线用） |
| `customTotal(data, id, weights)` | 自定义权重下的总分，有类别没出分时 `null` |
| `modelStatus(data, id)` / `progress(data, id)` | `'ranked' | 'testing'`；`{ done, all }`（已出几题） |

### i18n `core/i18n.js`

- 文件：`src/i18n/<zh|en>/<命名空间>.json`。`common` 归骨架方，每页一个与页面类型同名的命名空间（`home`、`leaderboard`、`unlimited`、`categories`、`about`、`faq`、`tasks`、`task`、`model`、`zeros`）。命令栏条目的英文小字（`common.nav.<键>En`）只在中文页显示，只写在中文文件里。
- `t('ns.key', vars)`：`{name}` 占位；英文缺键回落中文，再缺显示键名。`tv(key)` 取原值（对象、数组）。`has(key)`。
- 单复数：英文值写成 `{ "one": "{n} model", "other": "{n} models" }`，`t()` 按 `vars.count`（没有时 `vars.n`）选形式；中文照旧写字符串。`plural(key, n)` 只取选好的原文（不填占位），给把占位换成元素的场合用。构建时的 `{{t:…}}` 同样支持。
- `lang`：`'zh' | 'en'`。`pick(obj, 'name')`：英文页取 `name_en`（类别名取 `en`），没有就用中文；也用于 `short`、`brief`、`deliverable`。
- `applyI18n(root)`：给 `data-i18n="ns.key"`（文字）和 `data-i18n-attr="title:ns.key;aria-label:ns.key"`（属性）填字；`boot` 已对 `<main>` 跑过一次。模板里更推荐直接写 `{{t:ns.key}}`。
- `loadNamespaces(...names)`：`boot` 之外要多加载命名空间时用。

### 路由与链接 `core/route.js`

- `route`：`{ page, lang, id, category, task, model, base }`。`BASE`：基础路径。
- `href(path, { lang, query, hash })`：站内链接，自动加基础路径和 `/en/`。`query` 可以是对象（数组用逗号连起来）。
- `links`：`home()`、`leaderboard(query)`、`categories(类别key)`、`about(锚点)`、`faq(锚点)`、`tasks(类别key)`、`task(task 或 'reason/formal-proof')`、`model(id)`、`models()`（模型得分入口页）、`zeros(题目key)`（0分盘点）、`compare(ids)`（→ `/leaderboard/?view=compare&cmp=…`）、`data(file)`、`asset(path)`。每个都可再传 `{ lang }`。
- `altHref(lang?)`：本页另一种语言的地址（带查询和锚点）。

### 地址参数与存储 `core/state.js`

- `getParam(name, fallback)`、`getListParam(name)`（逗号列表）、`getParams()`。
- `setParams({ view: 'pass', cmp: ['a','b'], model: null }, { push })`：改地址不刷新；`null`、空串、空数组删键；默认 `replaceState`。
- `local` / `session`：`get(key, fallback)`、`set(key, value)`、`remove(key)`，JSON 值，键自动加前缀 `octa.`，存储被禁用时静默。
- `isTyping(el?)`：焦点在输入框里吗（快捷键用）。

### 格式化 `core/format.js`

`fmtScore(v)` → `74.7` / `—`；`fmtDate('2026-11-04')` → `2026.11.04`；`fmtPct(12.5)` → `12.5%`；`fmtRank(1)` → `01`；`fmtNo(1)` → `No.01`；`fmtDiff(-0.1)` → `−0.1`（真减号）；`fmtMinutes(60)` → `60 分钟` / `60 min`；`fmtRankOf(1, 7)` → `1 / 7`；`fmtInt(n)`；`round1(v)`；`DASH`。

### 模型名与图标 `core/names.js`

- README 规则：显示受测模型名的地方一律带推理强度 `Claude Opus 5.5 (xhigh)`，括号部分用 Saira、小一级、次要墨色；名字放不下时省略名字、保留括号。
- `modelName(model, { tag, short, className })` → 元素 `<span class="mname"><span class="mname-text">…</span><span class="mname-effort">(xhigh)</span></span>`，CSS 已处理省略。`modelLabel(model)` → 纯文本（aria、CSV、标题用）。评分员名不要用这几个函数。
- `vendorIcon(model 或 logo, { label })`、`categoryIcon(key, { label })` → 图标 `<span class="icon">`。厂商图标有彩色版（`public/logos/mark/<logo>-color.svg`）时画彩色原图（类 `is-color`，深色主题也不反色），否则和类别图标一样是单色遮罩、跟随文字颜色；都不染紫、不染荧光绿。有哪些彩色版由路由插件按文件给出（`hasColorLogo(logo)`）。
- `iconURL.vendor(logo, { mono })`（有彩色版时给彩色版，`mono: true` 只取单色）、`iconURL.category(key)`、`iconURL.decor('orbit/orbit-nested')`：带基础路径的素材地址。
- `inlineSVG(parentSvg, url, { x, y, size })`：把 SVG 内联进图表（导出图片时遮罩会丢，内联不会）；单色文件跟随 `color`，彩色文件保留自带颜色。

### 其他

- `core/dom.js`：`h('a.st-btn.small#id', props, ...children)`（props 支持 `class`、`dataset`、`style`（可写 `--变量`）、`aria`、`onclick` 等）、`svg(tag, attrs)`、`esc(s)`、`fromHTML(html)`；读屏专用的字用类 `.sr-only`。
- 深浅主题由技能的 `fx.js` 管：选择记在 `localStorage.theme`，没选过时跟随系统；`<html data-theme>` 是当前选的主题，没有时跟随系统。

## 六、动效 `src/motion.js`

按 `docs/motion.md`，数值取自技能 `tokens.json`。

- `dur(name)`：毫秒；系统「减少动态效果」时为 0。名字：`press row figFill wipe edge lock come scramble shutter assemble tab stroke fill power sweep scrambleLoad drive drawerIn drawerOut …`，以及本站补充 `starSettle constellationOpen constellationSwitch morph reorder tip highlight timerMax expand`。`durIn(name)`：入场用，`data-st-motion="calm"` 时也为 0。`durOut(name)`：约 2/3。
- `ease.snap / mech / ease / linear`：给 `d3 transition.ease()` 的函数；`css.snap / mech / ease`：CSS 字符串。
- `STAGGER`（row 38、segment 45、block 100）；`stagger(kind, count, maxSpread)` 压缩间隔，不拉长总时长。
- 联动高亮时其余元素退淡到 CSS 变量 `--dim`（0.28）。
- `play(el, keyframes, { duration, easing, delay })`、`flip(elements, mutate, { duration, delay })`（FLIP 行重排，可打断）、`onEnterView(el, fn)`（屏外的图滚到时才播）、`isInView(el)`、`reduced()`、`calm()`。
- 名字接力（motion.md「换页」）：共享元素名只有一个 `RELAY`（`'name-relay'`）。旧页：链接里的名字元素加 `data-relay-name`（或链接本身加 `data-relay`），或调 `relayName(link, nameEl 或 () => nameEl)`，点击时自动给名字并在 sessionStorage 记下目标路径；SVG 里的名字用 `relayGhost(fromEl, text, href, className)`（星盘的星已内置）；代码里跳页用 `relayTo(href, nameEl)`。新页：模板里首帧就在的标题加 `data-relay-target`，head 预载脚本在 `pagereveal` 时接上，过渡结束收回。JS 后画的标题（题目类别榜看板）接不上，那里不要标名字。
- 技能的 `fx.js` 在 `src/vendor/stellar/fx.js`：`scramble(el, ms)`、`flashDone(btn, label)`、`toast(text)`、`wireReadouts()`、`removeRow(li)`、`closeDialog(d)`。CSS 类 `.st-in-come`（配 `--i`）、`.st-in-power`、`.st-in-wipe` 等照技能用。

## 七、charts（`src/charts/index.js` 一处全导出）

### 十项星盘 `createStarDial(container, options)`

首页和模型得分页共用（README 变体卡、home.md 首屏右栏、models.md 星盘）。从里到外：紫盘（模型、总分、名次）→ 星区（紫盘外沿 0 分，外沿 100 分，25/50/75/100 虚线圈）→ 10 段类别板（圆心角 = 权重 × 3.6°，12 点起顺时针；标准评判题荧光绿 100、主动设计题紫 100，两组间一道墨线；板内侧括弧写「标准评判 50% / 主动设计 50%」）→ 外沿刻度（每 1% 一格，类别分界加长）。13 道题是四角星：到中心的距离 = 该题得分，面积 ∝ 题目权重，本模型该题全场第一时是荧光绿；星座连线顺时针、在每颗星前断开。

```js
import { createStarDial, exportButton } from '../../charts/index.js';
const dial = createStarDial(box, {
  data,                    // loadData() 的结果
  model: 'gpt-6-astra',
  entrance: 'edge',        // 'edge'（首页：星从紫盘外沿飞出）| 'center'（模型页：从中心）| false
  links: true,             // 扇区 → /categories/#类别，星 → 题目页
  tagLink: true,           // 紫盘标签上的模型名 → /models/<id>/（名字接力）；模型得分页自己传 false
  onHover: (h) => {},      // { type: 'category' | 'task', key } 或 null
});
dial.setModel('gpt-6-1-sol');   // 换模型：星沿半径移动 → 连线补间 → 紫盘擦入、总分落定；第一名的星最后变荧光绿
dial.focus('reason');           // 从外部高亮一个类别（null 取消）
dial.wipeTag({ delay: 420 });   // 紫盘标签擦入的钩子：页面按自己的入场编排定时机
dial.svg;                       // 给 exportChart / exportButton
dial.destroy();
```

- SVG 的 viewBox 是 640×640，宽度随容器（`width:100%`），高宽相等；容器决定大小。
- 指向扇区：板填深一档、外沿紫括弧和光束、其余扇区的星和连线退淡、紫盘换成该类分数和名次；指向星：星填荧光绿、紫盘换成该题。离开回到本模型。键盘聚焦同样有效，每段每颗星都有 `aria-label`。
- 没出分的题不画星，在扇区里写「未出分」。home.md 要的「星盘下方三行图例」由首页负责人写在星盘外面。
- 盘内小字按渲染尺寸放大，屏上不小于 11px（技能字号阶最小一级）；扇区名和权重两条弧随字号拉开，放不下的扇区名换简称；分组括弧在「标准评判 46%」处断开。紫盘标签放不下全名时依次换简称、去掉厂商图标，最后才截断（保留推理强度）。

### 存为图片：分享图 `charts/poster.js`、`charts/art.js`

- 存下的都是分享图（docs/README「图表存图」）：同一套版式，按数据重画，包含当前排序和筛选下的全部模型，跟随当前主题，2 倍像素。
- `exportButton({ poster, filename })`：看板头右端的小按钮「存为图片」，完成时荧光绿穿过一次、字换成「已保存」。`poster()` 返回（或 Promise 返回）分享图的内容：
  `{ kicker, title, subtitle, facts: [{ value, label, sub }], body, guide: [句子 | { mark: 'subscription' | 'api', text }], index: [{ no, text }] }`。文件名 `<filename>-<更新日期>.png`。
- 主体 `body` 是 `{ svg, width, height }`（可以是 Promise），宽不超过 `BODY_W`：
  - `rankingArt({ rows, cols, heads, kind, pass })`：排名图。每行 `{ model, rank（null 为评测中）, value, scoreText, best, note, cells }`，`cols` 是分数右边的附加列 `{ key, label, width, sorted }`，格 `{ text, mark, best, muted }`。
  - `matrixArt({ rows, groups, cols })`：成绩矩阵（`ui/matrix.js` 的 `art()` 拼好参数，`index()` 给题号对照）。
  - `chartBody(svg)`：页上的星盘或柱图，复制计算样式。
- 比赛规模的大数字与说明句共用 `ui/facts.js`：`challengeFacts(data)`、`modelFacts(data, id)`、`guideLines(data)`。
- 底层 `charts/export.js`：`svgToPNG(svg, w, h, { scale })` → PNG Blob，`saveBlob(blob, 文件名)` 下载，`fontCSS()` → Saira 的 `@font-face`（data URL），`inlineStyles(live, clone)`。猜你想问的整页导出（`src/pages/faq/sheet.js`，1920×1080，自动分页）也用这几个。

### 配色 `charts/colors.js`（visual.md）

- `fill.category(key)` → `var(--cat-reason)` 等类别固定色；`fill.kind('standard'|'design', 'base'|'deep'|'soft')`；`fill.series(deep)`（单一指标：紫 300 / 600）；`fill.compare(n)`（对比的第 n 个：紫、荧光绿、青、墨）；`fill.ref()` / `fill.refBand()`（参考线、及格线：青 800，深色青 500）；`fill.best()`；`fill.pending()`。
- `needsEdge(key 或 kind)`：荧光绿族要 1px 墨边，边色 `edge()`（深色主题里自动隐去）。`stepFill(kind, value)`：矩阵 5 档顺序色（变量 `--step-<kind>-0…4`，深色主题从看板底色里升起）；`stepInk(value)`：写在格里的数字颜色（深色低档用浅墨）；`stepOf(value)`。`resolve('--v-500')`：取当前主题下的实际色值。`CATEGORY_VAR`、`LIME_FAMILY`。
- 用 D3 时写 `.style('fill', fill.category(k))`，换主题不用重画。

### 坐标轴 `charts/axis.js`、四角星 `charts/star.js`

- `scale100(x0, x1)`：固定 0–100 刻度（不随数据缩放）。常量 `GRID`（20/40/80 淡网格）、`PASS`（60 分青色虚线）；网格线、及格线、刻度字的类是 `.grid-line`、`.pass-line`、`.tick-label`。
- 横向分数柱 `charts/bar.js`：`createBar({ grid: [20, 40, 80], pass, thick })` 一根柱的 SVG（坐标写百分数、不用 viewBox，所以斜线纹和细线不随柱伸缩变形）；`setBar(svg, value, { duration, delay, from0 })` 返回柱长百分数；`holdBar(svg)` 先缩回 0 等入场。0 分画零长度标记（墨色短竖线，类 `.bar-zero`），没出分铺斜线纹。`hatchPattern(defs, id)`：像素单位的斜线纹 `<pattern>`，自己画图时用。
- `starPath(x, y, tip, waist)`、`starD(tip)`：全站唯一的星形；`tipForArea(weight)`：面积按权重。荧光绿最佳标记用类 `.best-star`。

## 八、ui（`src/ui/index.js` 一处全导出）

### 模型行 `ui/modelRow.js`

列：（勾选）│ 名次 │ 厂商图标 │ 全名（链接，到模型得分页 `/models/<id>/`，名字接力）│ 图区 │ 分数。勾选列只在对比模式出现：每行都带勾选框，`<html data-comparing>` 时 CSS 才给它一列（`--pick-col`，行的列模板写成 `var(--pick-col,) …`，平时没有这一轨）。点行的其余部分打开侧面板（行上有 `data-model-panel`；键盘用全名后面一个读屏可见的按钮）。行高 `--row-h`，指向或聚焦时左边落紫条、底变纸色、图形加深一档；对比模式下勾选的行常显紫条（类 `is-checked`，`--cmp` 是勾选序号）。评测中的行名次写虚线框「评测中」、分数 `—`、图区斜线纹加「已出 8 / 13 题」。读屏把一行读作「第 1 名，GPT 6 Astra (xhigh)，74.7 分」。

```js
import { createModelList, createRowHead, barPlot } from '../../ui/index.js';
const head = createRowHead({ rank: '名次', name: '模型', score: '总分', plot: axisNode });
const list = createModelList(ol, {
  data,
  head,                    // 表头放进榜单窗口顶上（可不给，表头另放）

  kind: 'series',          // 柱色：'series'（紫 300）| 'standard'（荧光绿加墨边）| 'design'（紫 300）
  plot: barPlot,           // 默认；或 (cell, entry, ctx) => {}，ctx: { data, kind, best, note, first, animate, delay, pass, grid, row, sr }
  cost: false,             // 分数右边的测试开销列（ui/cost.js；排行总榜在数据有开销时开），表头 createRowHead({ cost: '测试开销' })
  pass: true,              // barPlot 画 60 分线
  grid: [25, 50, 75],      // barPlot 的淡网格（默认 20/40/80）
  // 可选：best、note（常量或 (entry) => 值）、rank(cell, entry, ctx)、rankText(entry)、scoreText(entry)、empty（无行时的句子）
});
list.update(rankBy(data, 'total').filter((e) => isShown(e.id)));   // 按 id 复用行，FLIP 重排，新行逐行亮起，筛掉的先收起
list.rows;  // Map<id, li>
list.box;   // 榜单窗口（ol 已在页上时原地替换 ol，否则自己放）
list.reveal(id);  // 让某行在窗口里看得见
```

- 榜单窗口 `ui/window.js`：超过 `WINDOW_ROWS`（20）个模型时，框只有前 20 行（连同子行）高，行在框内滚动，表头固定在框顶；框到顶或到底后滚轮接着滚页面。成绩矩阵用同一个窗口；并排的几个列表（「按题」）给 `windowed: false`，由外层 `createWindow(外框, { rows })` 共用一个窗口。

- 资源三格（`cost: true`）默认填测试开销（`fillCostCells`）；传 `resources(li, entry, ctx)` 自己填（总榜的不限时成绩写用时和倍率）。
- 列宽：名字列 `--mrow-name`（默认 15rem，可在本页 CSS 里改）。行 `li.mrow` 带 `data-id`，图区是 `.mrow-plot`。
- 每行（entry）可以带 `best`（全场最佳：分数垫荧光绿、柱尾荧光绿星；不写时名次 1 即最佳）和 `note`（行内备注：没出分的行写在斜线纹上，有分的行跟在柱尾；没出分又没写时是「已出 8 / 13 题」，写 `''` 不显示）。列表选项的 `note` 写成字符串时只给没出分的行。
- 名次格钩子 `rank(cell, entry, ctx)`：自己往名次格里写（例如按某题排序的名次、名次变化），它在本行读屏句 `ctx.sr` 写好之后跑，需要时可改写。
- `createRowHead({ …, hidden: true })`：默认整行对读屏隐藏；`hidden: false` 时标签可读，只隐藏装饰格（勾选位、图标位、没有链接的图区）。表头的名次、分数和其他表头字同一字号。
- `barPlot`：共用的横向分数柱（`charts/bar.js`），固定 0–100，柱尾荧光绿四角星（HTML 叠加层）。自己画图区时同样只往 `cell` 里画。
- 测试开销列（`cost: true`）：行多两格 `.mrow-cost`（金额加依据记号）、`.mrow-tok`（Token 合计），类 `has-cost`，列宽 `--mrow-cost-w`、`--mrow-tok-w`，各一行、竖直居中；读屏句末尾接一句开销。记号的图例由页面写一次（`costLegend`）。

### 测试开销 `ui/cost.js`

`hasCosts(data)`（数据里有没有开销）、`costOf(data, id)`、`costKey(cost)`（`subscription` | `api` | `none`）、`costTag(cost)`（按订阅折算 / 按 API 标价折算 / 暂无数据）、`fmtCNY(v)`（`¥45.1`）、`fmtUSD(v)`、`fmtTokens(n)`（`17.1 亿 Token` / `1.71B tokens`）、`fmtTokenValue(n)`（只要数字）、`planText(plan)`、`fillCost(cell, cost)` / `fillTokens(cell, cost)`（行里的两格：金额加依据记号、Token 合计）、`costMark(key)`（○ 按订阅折算、◆ 按 API 标价折算）、`costLegend(data, tag)`（记号图例，只写一次）、`costTip(data, id)`（浮签内容）、`costFacts` / `costNotes`（侧面板的字段和说明：套餐、Token、折算依据）、`costSr(cost)`（读屏）、`costSourceNote(data, tag)`（页脚的说明三行：换算依据；完整写出的额度来源网址 `cost_source.url`，新窗口链接；复测说明和 GitHub 仓库链接）。文案在 `common.cost`。

### 工具条 `ui/toolbar.js`

```js
const tb = createToolbar({
  data,
  download: { csv: () => scoreTable(data, entries, { weights }), json: true },  // json 也可以是 () => 对象
});
el.append(tb.el);                 // 吸顶在命令栏下（top: var(--shell-h)）
tb.slots.start.append(viewChoice.el);   // 同一行、两个模式按钮之后：总榜的「图表」「排序」选项按钮（ui/choice.js，有内容才显示）；tb.slots.end 在行右端、下载按钮前
tb.slots.bottom.append(jumpBar);  // 工具条下面一行，和工具条一起吸顶（题目类别榜的跳转条）
createToolbar({ …, wrap: true }); // 允许各行换行
tb.on('compare', () => toggleCompareView());   // 对比栏「查看对比 / 返回榜单」；不监听时去 /leaderboard/?view=compare&cmp=…
tb.toggleFilter(); tb.toggleCompare();          // F、C 键
tb.openCompare(); tb.setCompareView(on);        // 总榜打开时就在对比视图；对比视图显示时按钮改成「返回榜单」
```

`tb.slots.lead` 在两个模式按钮之前，放管整页的开关（总榜的「不限时」）；`tb.refreshData()` 在数据对象换了型号后重建筛选名单。工具条只有一行：左端两个模式按钮「筛选」「对比」，一次只开一个，打开的模式在这一行下面展开面板（筛选面板或对比栏）；有筛选时旁边写「只看 12 / 23 个模型　清除筛选」。筛选只改看哪些模型，页面用 `onFilterChange` 重画。

### 筛选 `ui/filter.js`

看哪些模型；`null` 是全部。存在 sessionStorage（`octa.filter`），两个榜单页之间沿用；地址 `?show=<id>,<id>`（筛选模块自己写，全部时去掉），地址有它时以它为准。`isShown(id)`、`getShown()`（`Set` 或 `null`）、`setShown(ids, data)`（选满全部即清除）、`filterCount(data)`（`{ n, all, on }`）、`onFilterChange(fn)`；变化时派发 `window` 事件 `octa:filter`。`createFilterPanel({ data, onDone })` 是工具条打开的面板：快捷组（全部 / 御三家 / 外模 / 国模）、找模型的输入框、全不选、完成，下面按厂商分组的勾选框（组头半选）。

### 对比 `ui/compare.js`

勾选：最多 4 个，按勾选先后排，存在 sessionStorage（`octa.compare`），各页之间沿用；地址有 `cmp=` 时以它为准。`getCompare()`、`setCompare(ids)`、`toggleCompare(id, on?)`（满 4 个时返回 `false`）、`isCompared(id)`、`compareIndex(id)`（1 起）、`isCompareFull()`、`onCompareChange(fn)`、`MAX_COMPARE`。变化时派发 `window` 事件 `octa:compare`（`detail.ids`）。总榜把勾选写进 `?cmp=` 由总榜负责人用 `setParams` 做。

对比模式（本页的）：`isComparing()`、`setComparing(on)`、`onComparingChange(fn)`；开着时 `<html data-comparing>`，模型行和成绩矩阵才出勾选列、标出勾选的行。

### 数据下载 `ui/download.js`

- `downloadCSV({ columns, rows, preface, filename, updated })`：UTF-8 带 BOM，Excel 直接开；`columns` 是 `[{ key, label }]`（行是对象）或 `[label]`（行是数组）；`preface` 是第一行（用了自定义权重时写权重）。默认文件名 `ai-decathlon-scores-<更新日期>.csv`。
- `scoreTable(data, entries, { weights })` → `{ columns, rows, preface }`：名次、模型（带推理强度）、厂商、总分（+自定义总分）、标准评判题、主动设计题、10 类、13 题；数据有测试开销时再加测试开销（元）、开销依据、Token 合计。`entries` 按页面当前的排序和筛选传入。
- 数字照数据原样写：整数写整数（`78`，不写 `78.0`），小数保留数据里的位数；只有算出来的长小数（自定义总分）留一位。
- `downloadJSON(obj, filename)`、`downloadBundle()`（models + tasks + scores 合成一份）、`dataFilename(updated, ext)`、`toCSV(...)`。

### 浮签 `ui/tip.js`

`attachTip(el, () => '数学推理 78.0 × 15% = 11.7')`：指向和键盘聚焦都显示墨底直角小提示；`showTip(text, element 或 {x, y})`、`hideTip()`。

## 九、样式与变量

`src/styles/site.css` = 技能 `stellar.css` + `tokens.css`（本站变量）+ `base.css`（页面框架、背景两角星图、`.page` 内容栏 88rem、`.mname`、`.icon`、`.sr-only`、`.num`、`.site-empty`）+ `shell.css` + `ui.css` + `charts.css`。外观只在 `<html>` 上设一次（`data-st-paper="neutral" data-st-cut="standard" data-st-ground="stars" data-st-density="standard" data-st-motion="full"`，即变体卡）。

| 变量 | 意思 |
|---|---|
| `--v-100 … --v-800`、`--g-100 … --g-800`、`--c-100/500/800` | 紫、荧光绿、星光青色阶（visual.md 二） |
| `--cat-reason` … `--cat-system` | 10 个类别的固定色 |
| `--kind-standard(-deep/-soft)`、`--kind-design(-deep/-soft)` | 两类题的数据色、加深一档、子行浅一档 |
| `--series`、`--series-deep` | 单一指标图表：紫 300、紫 600 |
| `--ref-line`、`--ref-band` | 参考和基准：青 800 / 青 100（深色自动换） |
| `--compare-1 … --compare-4` | 对比视图按勾选顺序 |
| `--group-standard`、`--group-design` | 分组底色（荧光绿 100、紫 100；深色里压暗） |
| `--text-violet`、`--text-lime`、`--text-cyan` | 主题色写小字时用的字色（浅色 800，深色 300/500） |
| `--lime-edge` | 荧光绿填充的 1px 墨边 |
| `--pending-fill`、`--hatch` | 未出分、评测中 |
| `--dim` | 联动高亮的退淡不透明度 |
| `--content-max`（88rem）、`--gutter`、`--shell-h`（命令栏高，吸顶元素用 `top: var(--shell-h)`）、`--row-h` | 版式 |

技能自己的变量（`--st-paper`、`--st-panel`、`--st-ink`、`--st-ink-2`、`--st-rule`、`--st-chip`、`--st-orbit`、`--st-flare`、`--st-wash`、`--st-hatch`、`--st-star` …）和部件类（`.st-panel`、`.st-btn`、`.st-chip`、`.st-head`、`.st-pair`、`.st-eyebrow`、`.st-figs`、`.st-table`、`.st-records`、`.st-toc` …）照技能文档用。

## 十、素材

`npm run sync`（`scripts/sync-assets.mjs`，幂等，多余的旧拷贝会删掉）：

| 来源 | 去处 | 网页里的地址 |
|---|---|---|
| `topics/十项全能/设计/stellar-ui-skill/assets/fonts` | `public/fonts/` | `/fonts/Saira.ttf`（已在 tokens.css 里 `@font-face`） |
| `topics/十项全能/设计/decor/<类型>/*.svg`，只拷本站代码里写到的 | `public/decor/` | `iconURL.decor('orbit/orbit-nested')` 或 CSS `url('/decor/…')` |
| `assets/厂商图标/mark` | `public/logos/mark/` | `iconURL.vendor(logo)` |
| `topics/十项全能/设计/icons/categories` | `public/icons/categories/` | `iconURL.category(key)` |
| `topics/十项全能/设计/stellar-ui-skill/assets/{stellar.css,fx.js,tokens.json,stars}` | `src/vendor/stellar/` | 由 Vite 打包 |

CSS 里写 `url('/decor/…')` 这种根路径，Vite 构建时会自动加基础路径；JS 里一律用 `iconURL` 或 `links.asset()`。装饰图按 `src/`、`pages/` 里出现的 `<类型>/<类型>-<名>` 挑出来拷，代码里新用一张装饰图后重跑 `npm run sync`（或重启开发服务器）。不用 README 配图（`topics/十项全能/assets/readme/`）。来源缺了 sync 直接报错。
