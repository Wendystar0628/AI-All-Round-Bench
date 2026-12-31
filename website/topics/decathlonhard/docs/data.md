# 数据与工程结构

导出、确认和发布走现有流程，见[站点项目契约](../../../README.md)和[工具说明](../../../tools/README.md)。这里只写本站自己的部分。

## 数据文件

由 `export.py` 生成，只读成绩登记、评分结果和用量记录，不用影片素材。对象的键一律用型号 id 和 README 的题目键，路径名只用于网址。总分存一位小数，单题和分项存两位，名次按未舍入的分数在本次输出的型号里算好，页面直接用。`tasks.json` 和 `models.json` 是数组，`scores.json` 和 `search.json` 是对象。

### tasks.json

十题登记，按题序排。来源是手写的 `meta/tasks.json`，`minutes` 从专题清单取。清单里的题序和题名是评分用的登记，网站不用。

| 字段 | 内容 |
|---|---|
| `key` `slug` | 题目键、路径名 |
| `area` `title` `line` | 领域名、题目名、一句定位，各 `{zh, en}` |
| `minutes` | 限时 |
| `items[]` | 计分项的 `key`、`name {zh, en}`、`max`，按页面顺序。只有一个得分的题不写 |
| `links[]` | GitHub 上的地址，`kind`（`statement` 题面和分题面，`materials` 题目材料）、`name {zh, en}`、`url`。英文名不注明内容是中文，由页面统一说明 |

### models.json

`export_core.public_model` 的公开字段（名字、简称、别名、厂商、图标、作答工具、推理强度、测试日期），有登记时加 `video {url, title}`。标题只有中文。数组按参测登记的顺序，名次看 `scores.json` 的 `order`。

### scores.json

| 字段 | 内容 | 来源 |
|---|---|---|
| `updated` | 成绩更新日期，取上榜型号里最近一次出分 | 成绩登记 |
| `cost_source` | 额度数据的 `name`、`name_en`、`url`、`fetched`、`usd_cny`（1 美元合多少元） | 平台 `billing.json` 的 `source` |
| `order` | 按总分排好的型号 id | 导出时算 |
| `scores.<id>.total` `rank` | 总分、名次 | `evaluation.model_scores` |
| `scores.<id>.tasks.<题>` | `score`、`rank`、`result {zh, en}`、`items`、`state`，以及 `minutes`、`tokens`、`api_cny`、`estimated` | `evaluation.task_scores`、评分结果的 `metrics`、`costs.evaluate` 的 `details`、用量记录 |
| `scores.<id>.cost` | `hours`、`tokens`、`cny`、`api_cny`、`weekly_pct`、`plan`、`estimated` | `costs.evaluate` |

- `result` 按 [tasks.md](tasks.md#本题排名) 的写法在导出时生成中英两份。`items` 是 `{计分项 key: 得分}`，各项分别舍入，相加可能和单题得分差 0.01。电子系统的单题得分由评分程序先取到一位小数，最多差 0.05。
- `state` 平时省略。`refused` 是拒绝作答，`missing` 是未提交，两种情况都有 `result`，没有 `items`。登记里的原文不导出。
- `minutes` 存两位小数，`api_cny` 单题存两位、合计存一位。`estimated` 是布尔值，取自 `costs` 的 `fitted`。没有数据的字段不写，页面显示「数据暂缺」。
- `plan` 是 `name`、`name_en`、`price`、`currency`、`period`。`name_en` 只在和 `name` 不同名时登记，缺了就用 `name`。
- `weekly_pct` 优先取平台登记。没有登记的按月付套餐由 `cny ÷（套餐月费 × 12 ÷ 52 × 汇率）`算出。
- 逐题 `api_cny` 由这道题各次作答在用量记录里的 `api_usd` 相加，再乘汇率。

部分题的「结果」不在 `result.json` 里，从同一次评分的其他记录取：

| 题 | 来源 |
|---|---|
| `spatial` | 22 个小项并成四项：结构重建 A、B，机构与运动 C 到 F，状态保持 G，工件操作 H。有工件交付记录写「工件交付完成」 |
| `transmission` | 评分目录 `work/gearbox/score.json`：速比成立的挡数，以及双向都能带扭换挡的挡对数 |
| `hardware` | 评分目录 `work/simulation/structure.json`：整板试验没有执行时的失效名称，机械问题先于电气问题，只写出现最多的一种 |
| `software` | WSL 里的裁判运行目录，路径记在评分目录的 `work/linux-run.txt`。加速倍数是通过的案例全程用时之比的几何平均。读过的存进 `website/.build-cache/decathlonhard/`，之后不再启动 WSL。运行目录和缓存都没有时不写 `result`，导出时打印提示 |

- [不公开的内容](tasks.md#不公开的内容)不进数据，确认快照也一样。

### search.json

用 `export_core.item` 生成，格式 `{"items": [...]}`，`type` 有 `model`、`task`、`section` 三种。题目的 `name` 是领域名，另带 `slug` 和 `title {zh, en}`。`section` 的 `id` 是[测试说明](about.md)的锚点，名字取自 `content/<zh|en>/about.json`。

## 文案

手写在 `content/zh/` 和 `content/en/`，两份的键和结构相同，页面直接引入，不经过导出。领域名、题目名、一句定位和分项名在 `meta/tasks.json`。

- **`tasks.json`**：`{题目键: {task: [句子…], hard: [{term, text}, {term, text}]}}`。`task` 每个元素是一到两句，可以连成一段，英文连接时补空格。`term` 是难点开头的粗体术语。
- **`about.json`**：`lead` 是导语，`sections[]` 按锚点顺序排，各有 `id`、`title`，以及按需出现的 `rows [{term, text}]`、`text [段落…]`、`note`、`links [{name, url, primary?}]`。`primary` 是主按钮。

`about.json` 里的占位符由页面用数据填：`{minMinutes}`、`{maxMinutes}` 取十题限时的最小和最大值，`{usdCny}`、`{sourceName}`、`{sourceUrl}`、`{fetched}` 取 `cost_source`，英文页的 `{sourceName}` 用 `name_en`。`[文字](网址)` 是链接。

## 视频链接

登记在 `meta/videos.json`：`explain` 是讲解视频，`models.<厂商>/<型号>` 是各期测评视频，各写 `url` 和 `title`。没有登记的，页面就没有这个入口。

## 上榜与确认

型号十题出齐，测评视频已发布，并经所有者用 `publish.py --confirm decathlonhard "<厂商>/<型号>"` 确认后上榜。

- `publish/confirmed.json` 保存确认时的未舍入分数、结果、分项、出分日期和测试日期。有题目取不到结果时不能确认。之后重判或改分，要再次确认才会更新。
- 用时、开销和视频链接不进快照，每次导出取当前登记。
- 专题状态是 `online` 时才能确认型号，`draft` 时只能本机预览。
- `data/` 和正式数据只含已确认的型号，未公开的成绩不进仓库。`data-local/` 含全部十题出齐的型号，供本机预览。

## 工程结构

Vite 多页静态站，原生 JS 模块，图表用 D3，不引入界面框架。每个网址都生成一份 HTML，标题、名次表和说明文字直接写在 HTML 里。

| 目录 | 内容 |
|---|---|
| `meta/` | `tasks.json`、`videos.json`、`card.json`（总站卡片的颜色 `#4F80D0`，即 `--blue-600`，细线在白底上看得清） |
| `content/<zh\|en>/` | `tasks.json` 每题的题目和难点，`about.json` 测试说明 |
| `export.py` | 导出插件 |
| `scripts/` | 路由生成 `routes.mjs`，厂商图标同步 `sync-assets.mjs`，字体转换 `fonts.py` |
| `src/render.js` | 拼出一个网址的整页 HTML，构建时在 Node 里运行 |
| `src/core/`、`src/shell/` | 数据读取、双语、网址参数、格式化；页头、搜索、页脚 |
| `src/ui/`、`src/reading/` | 题名、标签、横条、排序表头、浮签、口径开关、对比名单；长文和页内目录 |
| `src/charts/` | 分项得分、散点图 |
| `src/pages/<类>/` | 一类页面一个目录：`page.js` 写 HTML，`main.js` 接交互，`style.css` 是本页样式 |
| `src/styles/`、`src/i18n/<zh\|en>/` | 全站样式；界面文字，`common.json` 共用，其余一页一份 |

从 `website/topics/decathlon/` 复制过来改用，之后各自维护：

- `scripts/routes.mjs`：由 `src/pages/` 和数据生成中英文全部网址。
- `scripts/sync-assets.mjs`：只留厂商图标同步。
- `src/core/` 的数据、链接、网址参数、双语、格式化和型号名写法。
- `src/shell/search.js`：搜索框和拼音匹配。
- `src/reading/`：页内目录。

外观、图表和动效按 [visual.md](visual.md) 重写。中英文都要写，缺译时先显示中文。共用部件的用法见项目 [README](../README.md#写页面)。

- **字体**从影片模板的 `fonts/` 转成 WOFF2，放 `src/assets/fonts/`，进 git。思源宋体按 `unicode-range` 切成多片，本站用到的字排在前几片，浏览器只下载页面用到的几片。站上大量加字以后重跑 `scripts/fonts.py`。
- **十题入口图**转成 WebP 放 `src/assets/tasks/`，进 git。

## 新增一个型号

1. 平台登记型号和参测信息，十题全部出分。
2. 运行 `py -3.12 -X utf8 website/tools/export.py --topic decathlonhard`，在本机预览核对。
3. 测评视频发布后，在 `meta/videos.json` 登记链接。
4. 所有者同意后确认并发布。

页面代码不用改。
