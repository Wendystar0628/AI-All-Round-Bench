# 十项高难专题网站

Vite 多页静态站，原生 JS 模块，图表用 D3。设计以 [`docs/`](docs/README.md) 为准，站点项目的通用契约见 [`website/README.md`](../../README.md)。

## 开发

```sh
cd website/topics/decathlonhard
npm install        # 只需一次
npm run dev        # http://localhost:5198/
```

- 数据由 `export.py` 导出。开发时优先读 `data-local/`，没有就读 `data/`，也可以用 `ONESHOT_SITE_DATA_DIR` 指到别处。
- `/parts/` 陈列全部共用部件，只在开发时有。
- 改 `page.js`、JSON 会整页刷新，改 CSS 直接生效。几个人同时改时共用一个开发服务器，要另开就加 `--port <端口> --bypass-lock`。
- 首次访问按浏览器语言跳到中文或 `/en/`，网址加 `?stay` 不跳。
- 单独构建要设站内根路径：`ONESHOT_SITE_BASE=/decathlonhard/ npm run build`。在 Git Bash 里先 `export MSYS2_ENV_CONV_EXCL=ONESHOT_SITE_BASE`，否则路径会被改写。发布走 `website/tools/publish.py`。

## 改哪里

| 要改 | 位置 |
|---|---|
| 一类页面 | `src/pages/<类>/`、`src/i18n/<zh\|en>/<类>.json` |
| 题目和难点、测试说明的正文 | `content/<zh\|en>/` |
| 题目登记、视频链接、总站卡片 | `meta/` |
| 颜色、字号、间距 | `src/styles/tokens.css`、`base.css`、`ui.css` |
| 页头、页脚、搜索 | `src/shell/` |
| 跨页部件、图表 | `src/ui/`、`src/charts/`，样式在 `src/styles/ui.css`、`charts.css` |
| 字体 | `scripts/fonts.py`。站上大量加字后重跑：`uv run --no-project --python 3.12 --with fonttools --with brotli python website/topics/decathlonhard/scripts/fonts.py` |

网站图标 `public/favicon.svg` 和厂商图标 `public/logos/`（开发和构建前自动同步，不进 git）按原路径引用。

## 写页面

每类页面只改自己的五个文件：

| 文件 | 写什么 |
|---|---|
| `src/pages/<类>/page.js` | 页面的 HTML。在 Node 里运行，标题、表格、说明文字和图的初始状态都在这里写好 |
| `src/pages/<类>/main.js` | 浏览器里的交互，给已有的 HTML 接事件 |
| `src/pages/<类>/style.css` | 本页样式，选择器从 `.page-<类>` 开始 |
| `src/i18n/zh/<类>.json`、`en/<类>.json` | 本页的界面文字 |

七类：`home`、`leaderboard`、`boards`（题目榜）、`models`、`tasks`（目录）、`task`（一道题）、`about`。导航按六项排，题目页归在「题目详情」下。

**page.js**

```js
import { html, t } from '../../core/index.js';
import { pageHead } from '../../ui/index.js';

export const head = ({ data, id }) => ({ title: '…', description: '…' });  // 可省，默认用导航名和全站介绍
export default ({ data, content, id }) => html`…`;
```

- `data` 见下。`id` 在 `task` 页是题目键，在 `models` 页是型号 id，没有上榜型号时是空串。
- `content` 是 `content/<语言>/` 的内容：`content.tasks[题目键]` 是 `{ task: [句子], hard: [{ term, text }] }`，`content.about` 是 `{ lead, sections }`。
- `page.js` 和它引用的模块不能引入 CSS，不能在模块顶层碰 `document`、`window`。

**main.js**

```js
import { boot } from '../../shell/boot.js';

boot(({ data, root, id }) => { … });    // root 是 <main>
```

换语言、搜索、浮签、对比按钮、口径开关和图表首次长起都由 `boot` 接好。要重画一段时，把生成这段 HTML 的函数单独放一个文件，`page.js` 和 `main.js` 共用。`content` 和 `data.explain` 只在 `page.js` 里有。

### 数据和文字：`core/index.js`

| 用法 | 得到 |
|---|---|
| `data.order` `data.models` | 按总分排好的 id、型号对象 |
| `data.model(id)` `data.score(id)` `data.cost(id)` | 型号；`{ total, rank }`；`{ hours, tokens, cny, api_cny, weekly_pct, plan, estimated }` |
| `data.tasks` `data.task(键或路径名)` | 按题序的十题，一道题 |
| `data.result(id, 题目键)` | `{ score, rank, result, items, state, minutes, tokens, api_cny, estimated }` |
| `data.ranking(题目键)` `data.best(题目键)` | 本题名次顺序的 id；`{ score, ids }` |
| `data.updated` `data.costSource` `data.explain` | 更新日期、额度数据来源、讲解视频 `{ url, title }` |
| ``html`<b>${x}</b>` `` | HTML。插入的文字自动转义，嵌套的 `html` 和数组照原样拼，`null`、`false` 不输出。写进 DOM 用 `String(…)` 或 `node(…)` |
| `attrs({ class: on && 'is-current', hidden: true })` | 一串属性，`false` 和 `null` 不写。条件属性都用它，直接插字符串会被转义 |
| `t('home.title', { n })` `tv(键)` `pick({ zh, en })` | 界面文字、原样取数组、数据里的双语字段 |
| `fmtTotal` `fmtScore` `fmtHours` `fmtMinutes` `fmtCNY(v, estimated)` `fmtTokens` `fmtPct` `fmtDate` `minuteRange(tasks)` | 数字写法，没有数据时写「数据暂缺」 |
| `modelName(m, { short, link, icon })` `modelLabel(m)` `vendorIcon(m)` | 型号名链接（图标、名字、强度）；纯文字「名字 (强度)」；图标 |
| `getParam` `getList` `setParams({ view: 'cost' }, { push })` | 网址参数，值为 `null` 时去掉。要能后退的用 `push`，再监听 `popstate` |
| `local` `session` | `get(键, 默认)`、`set(键, 值)`，键自动加 `octa.hard.` |

### 链接

只用 `links`：`links.home()`、`links.leaderboard({ view: 'compare', cmp: ids }, 'notes')`、`links.tasks()`、`links.task(task)`、`links.models()`、`links.model(m 或 id)`、`links.about('cost')`、`links.hub()`。仓库地址是 `REPO`、`ISSUES`。

链接里的名字加 `data-relay`，点开后名字移到新页题名处；新页的 `pageHead` 写 `relay: true`。`modelName` 自带。

### 部件：`ui/index.js`

| 用法 | 说明 |
|---|---|
| `pageHead({ title, en, size, after, under, relay, rule })` | 页面题名，一页一个，深墨蓝雕版字加宋体的一横。`en` 是中文页上的斜体英文小字；`size` 为 `xl` `l` `m`，窄屏上长词自动缩到一行放得下；`under` 挂在横线下；`rule: false` 不要横线 |
| `heading('十题成绩', { id, level, en, rule })` | 区块标题，`rule` 在右侧接一道细横 |
| `splitTitle(领域名)` | 把长名字断成两截，只用来决定在哪里换行。一个标题只用一种字重 |
| `engrave(文字)` | 雕版字，只用在题名上。颜色改 `--engrave*` 四个变量 |
| `backdrop({ tone, height, layers })` | 本页自己的背景：底色过渡加几层线图，带视差、漂移，离开视口就停。图案由各页画，参数见 `backdrop.js` 开头 |
| `tag(文字, 'sun' \| 'navy' \| 'line')` `stateTag(result)` | 标签：重点、类别名、状态，不写是浅蓝底；拒绝作答和未提交的标签，平时不输出 |
| `rankNo(n)` `rankOf(n, 总数)` | 榜单名次；「2 / 30」，第一名用黄标签 |
| `scoreBar(39.2)` | 0–100 横条，一种颜色。当前型号由整行底色表示，条不换颜色。粗细写 `--bar-h`，空位颜色写 `--bar-empty` |
| `sortHead(键, 名字, sort)` `sortAttr(sort, 键)` | 可排序的表头，`sort` 是 `{ key, dir }` |
| `wireSort(root, { defaults, get, set })` `paintSort(root, sort)` `sortBy(ids, 取值, dir)` | 接点击；只改表头状态；排序，没有数据的在最后 |
| `modelSelect(data, id, { label, face })` `select(options, value, { label })` | 下拉框，自己监听 `change`。`face` 只露出几个字，如「换型号」 |
| `data-tip="…"` | 一句话的浮签，写属性就行 |
| `attachTip(root, 选择器, (el) => html)` `tipRows(标题, [[名目, 值]])` `showTip(内容, 元素, { pinned })` `hideTip()` | 内容现算的浮签 |
| `compareButton(m)` `getCompare()` `setCompare(ids)` `onCompare(fn)` | 「加入对比」按钮和名单，最多四个，各页共用。`cmp=` 网址参数由总榜自己写。重画出新按钮后调一次 `paintCompare()` |
| `costSwitch()` `costValue(cost)` `getBasis()` `setBasis('api')` `onBasis(fn)` `costAmount(cost, basis)` `planText(plan)` | 口径开关带说明；金额随口径自动切换；切换后要重排或重画时用 `onBasis` |
| `taskImage(task)` | 入口图，透明底，只在 `page.js` 里用。`game`、`arena` 的图从右边和下边出画，`electronics` 从左右两边出画，摆放时这几边贴住外框 |

动效在 `motion.js`：`flip(rows, () => …重新排列…)` 让行滑到新位置，`tween(从, 到, fn)` 让数字走过去，`onEnter(el, fn)` 首次进入视口，`loop(el, (秒) => …)` 在视口里才逐帧跑，`parallax(el)` 把指针位置写成 `--px` `--py`。横条改 `--v` 会自己滑动。

长文在 `reading/`：`tocNav(sections)`、`wireToc(root)` 是页内目录，`rich(文字, facts(data))` 填好 `content` 里的占位和链接，总榜的口径说明也用它。

### 榜单：`src/board/`

排行总榜和题目榜共用，页面样式第一行写 `@import '../../board/board.css'`，用法在各文件开头。

| 文件 | 内容 |
|---|---|
| `state.js` | 筛选和权重，两样都写进网址；`standing()` 给当前权重下的总分和名次 |
| `tools.js` | 工具条，展开 `filter.js` 筛选、`compare.js` 对比、`weights.js` 权重 |
| `table.js` `matrix.js` | 总分榜和单题榜的行；型号 × 十题 |
| `menu.js` | 选项按钮和浮出的菜单，`choice(name, …)`、`wireChoice(root, name, fn)` |
| `drawer.js` | 型号侧面板 |
| `poster.js` `download.js` | 存为图片；CSV 和 JSON |
| `grounds/` | 十个领域的线图，`ground(el, 'robot', { view })` |

### 图表：`charts/index.js`

先在 `page.js` 里写出 HTML，再在 `main.js` 里接上：

| 图 | HTML | 接上 | 返回 |
|---|---|---|---|
| 分项得分 | `partsChart(data, task, { ids, focus, limit })` | `wireParts(el, data, task)` | `setOrder(ids)`、`limit(n)` |
| 得分与开销 | 一个空 `<div>` | `createScatter(el, data, { key, basis, ids, total, onOpen })` | `update({…})`、`light(id)`、`shot()` |

- `el` 是图最外层的元素：分项得分是 `.pt`。没有分项的题 `partsChart` 输出空。`limit` 是先显示几行，其余由 `limit(null)` 放出来。
- 散点图旁的文字用 `frontier(pointsOf(data, { key, basis }))` 列前沿上的型号。
- 每张图的参数在文件开头有完整说明，样子看 `/parts/`。

### 3D 舞台：`stage/`

three.js 的薄封装：滚到附近才载入引擎和模型，离开视口停画，拖动旋转带惯性，触屏上竖着划仍归页面。没有 WebGL 或开了「减少动态效果」时只显示静态图。实例见 `src/pages/task/scenes/mechanical/`。

**view.js**：写出舞台、标注和垫底的静态图。

```js
import { mark, stageBox } from '../../../../stage/view.js';
import still from './still.json' with { type: 'json' };          // 由 scripts/still.mjs 生成，没有就先不写

stageBox({
  frame: [1440, 960],                      // 画幅。画布铺满 .stage，画幅始终完整露出，标注和镜头都按画幅的坐标
  still: still.wide,
  phone: { frame: [390, 480], still: still.phone },   // 1080 以下换成这个画幅
  className: 'wide', label: '读屏文字',
  inside: mark('输入轴', { id: 'input', x: 120, y: 80, px: 60, py: 40, side: 'right' }),   // px py 是手机上的位置，side 是引线从哪一侧接出，'none' 不画引线
})
```

`style.css` 里 `@import '../../../../stage/stage.css'`，并给 `.stage` 定好尺寸。标注里要点的东西写 `pointer-events: auto`，外层加 `data-solid`，在它上面按下就不会转动模型。

**live.js**

```js
import { mountStage } from '../../../../stage/index.js';
const stage = mountStage(root.querySelector('.stage'), () => import('./model.js'), { 传给模型的东西 }, { always: false });
stage.on((m) => m.gear(3));                // 载入后才执行。always 为真时「减少动态效果」下也载入，用于没有 3D 就不能操作的演示
```

**model.js**：默认导出 `async (s, ctx) => ({ frame(t, dt), still(), …自己的方法 })`。`frame` 每帧调用，返回 `false` 表示没有东西在动，可以停画。y 轴朝上。

| | |
|---|---|
| `s.scene` `s.camera` `s.THREE` | |
| `s.view({ at, yaw, pitch, tall, fov, shift })` | 镜头：看着 `at`，画幅的高正好装下 `tall` 个单位；`shift` 把它在画幅里挪开。俯视写 `pitch: 90` |
| `s.onSize(fn)` | 立即调用一次，尺寸变了再调用。手机和桌面换镜头写在这里，看 `s.phone` |
| `s.orbit({ yaw: [-60, 60], pitch: [5, 50], idle })` | 能拖动旋转，范围用度，不写 `pitch` 只能左右转，`idle` 是自转 |
| `s.parallax(度)` | 随指针轻微转动 |
| `s.studio(STUDIO.metal)` | 棚光：环境反射加一盏投影子的主灯。`STUDIO.day` 是明亮的漫射光，也可以照 `light.js` 自己写。返回的 `reach(中心, 半径)` 定影子的范围 |
| `s.floor({ y, at, size, shade, contact, live })` | 接影子的地面：投影加接触影，本身透明。物体动了调用 `.touch()`，一直在动写 `live: true` |
| `s.solid(物体)` | 投影并接影 |
| `s.point('input', 位置, { host, follow, paint })` | 标注的锚点，位置是坐标或返回坐标的函数，返回 `null` 时隐去。`follow: [dx, dy]` 让文字跟着走 |
| `s.project(p)` | 三维点在画幅里的 `[x, y, 深度]`，给自己的 SVG、DOM 用 |
| `s.grab({ objects, start, move, end, hover, hold })` | 可以拖、可以点的东西，`move` 收到射线 |
| `s.each(fn)` `s.tween(毫秒, fn)` `s.wake()` | 逐帧、补间、重画一帧 |
| `s.calm` | 为真时不做动画，直接到终态 |

静态图：`node scripts/still.mjs mechanical`，开发服务器要开着。它按第一帧的姿势导出桌面和手机两张。改了模型、镜头或画幅后重跑。

### 样式

变量在 `styles/tokens.css`：颜色 `--bg` `--sky` `--panel` `--line` `--line-strong` `--blue-50…900` `--navy` `--navy-2` `--navy-ink` `--navy-dim`（后两个是深墨蓝上的字）`--sun` `--sun-edge` `--sun-ink` `--coral` `--coral-ink` `--ink` `--ink-2` `--ink-3`，背景线图 `--bd-*`，雕版字 `--engrave*`；一横的收笔 `--fin-navy` `--fin-sun`、排线 `--hatch`，直接当背景图用；字体 `--serif`（正文）`--song`（标题）`--figures`（等宽数字）`--mono`；尺寸 `--wide` `--read` `--edge` `--gap` `--section` `--head-h`；动效 `--tap` `--page` `--move` `--grow` `--ease`。

黄色只作强调，粉色只表示状态，深墨蓝加黄色一横表示选中。字重：页面题名 900，区块标题 700，表头、控件和关键数字 600，正文 500。

| 类名 | 用途 |
|---|---|
| `.section` `.grid` | 区块（上方留白）、12 栏 |
| `.panel`，加 `.is-frame` `.is-tint` `.is-navy` | 四种面板：图版（主图和榜单，一屏一块）、构造线框（旁注）、折角（说明）、深签（短的重点） |
| `.lead` `.note` `.prose` `.empty` | 导语、小号说明、长文、空状态 |
| `.num` `.is-none` `.sr-only` | 等宽数字、「数据暂缺」、只给读屏 |
| `.btn`（`.is-main` `.is-small`）`.actions` `.link` `.card` `.chip` `.seg` | 按钮、一排按钮、文字链接、可点卡片、筛选项、分段控件（选中写 `aria-pressed` 或 `aria-current`） |
| `.field-input` `.switch` | 输入框；开关，里面放 `input[type=checkbox]` 和一个空 `<i>` |
| `.table`，行加 `.is-current`，列加 `.is-right`；`.scroll-x` | 表格；太宽时横滑的外框 |
| `.on-tint` | 浅蓝底的容器，里面横条的空位自动加深 |
| `data-grow` | 写在图的外层，横条首次进入视口从 0 长起 |

断点 1080px 和 720px。英文比中文长，两种语言、1440 和 390 两种宽度都要打开看过。
