# 网站导出、预览与发布

以下命令在测试机的仓库根目录运行，导出和发布要用 `orchestrator/` 的模块，它不在公开仓库。只看网站时，在各站点目录运行 `npm run dev` 即可。拼音索引依赖 `pypinyin`，可用 `python -m pip install pypinyin==0.53.0` 安装。站点项目的七条构建约定见 [网站说明](../README.md)。

## 日常命令

| 操作 | 命令 |
|---|---|
| 刷新所有已建站专题、正式和本地总站卡片 | `python website/tools/export.py` |
| 完整刷新一个专题 | `python website/tools/export.py --topic <id>` |
| 评分或作答变化后刷新实时数据和本地卡片 | `python website/tools/export.py --topic <id> --live` |
| 导出一个上线专题的正式构建输入供核对 | `python website/tools/export.py --topic <id> --formal --out <独立目录>` |
| 用确认数据拼站，供本地检查 | `python website/tools/publish.py --no-upload` |
| 浏览已拼好的整站 | `python website/tools/preview.py --open` |
| 用当前确认数据发布 | `python website/tools/publish.py` |
| 用户确认一个型号后更新该专题快照并发布 | `python website/tools/publish.py --confirm <id> "厂商/型号"` |

根目录的 `打开成绩网站.cmd` 依次构建并打开预览。已有开发启动项为 `site-preview`（5181，整站）、`decathlon-dev`（5188，十项全能）、`hub-dev`（5189，总站）、`aesthetics-dev`（5195，十项审美）。开发服务器优先读各自的 `data-local/`。在沙盒测试整站时可显式指定 `preview.py --port 28150`。

## 数据去向

| 专题的 `website_status` | 站点项目的导出目录 | 总站 |
|---|---|---|
| `online` | `data/` 为公开登记型号的实时数据。开发用的 `data-local/` 可含本机私有型号。发布另用独立目录读取确认快照 | 本地卡片来自实时数据，正式卡片来自确认数据 |
| `draft` | 仅导出到 `data-local/` | 只进入本地卡片 |
| `none` | 跳过 | 跳过 |

专题清单可选的 `coming_soon`（`{"zh": "…", "en": "…"}`，一句介绍）：该专题在某份总站索引里还没有自己的卡片时，`export.py` 写索引（本地、正式和发布时的都算）会补一张 `status: "soon"` 的卡片，只含 `id`、`name`、`name_en` 和这句 `about`。专题有了上线卡片后这张自动让位；本地预览里草稿卡片同样优先。

卡片在总站上的先后由 `export.py` 开头的 `HUB_ORDER` 定，没写进去的专题接在后面，筹备中的总在最后。

总站卡片写入 `website/hub/{data,data-local}/topics.json`。单专题刷新替换该专题的卡片，并保留索引中其余符合状态的专题。`--live` 只更新本地卡片，十项全能在此模式下会补齐缺少的静态数据。改题面、文案或题表后用完整刷新。首次准备所有专题的预览时运行不带参数的导出命令。

作答关闭、清理到时会话及评分变更时，平台调用 `site_publish.request(topic, model)`，后台刷新该专题的预览。结果送至指挥的事件队列，日志在 `orchestrator/logs/<id>/site/`。

## 参测登记与公开范围

- 仓库根目录的 `models.json` 记录共用型号身份，包括评测键 `key`、小写网址标识 `id`、全名、简称、别名、厂商、地区和图标名。网站从 `assets/厂商图标/mark/<logo>.svg` 取图标。
- `topics/<名>/参测.json` 以同一个 `key` 登记该专题的作答工具 `agent`、推理强度 `effort`、测评日期 `tested` 和待审核标记 `audit`。日期留空时取该型号在本专题最近一次作答的开始日期。用户明确确认后，以 `--confirm` 更新该型号的快照并解除审核标记。解除标记失败会恢复上一份快照。正式导出同时核对网址 ID 和厂商/型号，防止换型号沿用旧成绩。
- 本机私有身份在 `orchestrator/private_models.json` 里按 `topics.<id>` 登记参测信息。私有型号只进入忽略跟踪的 `data-local/`。确认公开成绩需要该型号已在公开身份表和本专题参测表登记。
- 单题的实时成绩可以先展示。十项全能须有全套 13 题最终成绩才有总分和名次，按规则判为 0 分也计入。正式数据从已确认快照筛选当前公开且通过审核的条目。
- 本地和正式构建的开销都取当前专题台账，按网站白名单导出金额、Token、用时、吞吐率、套餐与计价来源。内部推算依据、题目级明细、运行路径和会话号留在平台。套餐、汇率及计价来源在 `orchestrator/billing.json`，本专题的核算调整在 `orchestrator/topics/<id>/billing.json`。详见 `orchestrator/docs/测试开销.md`。

## 专题插件

共用驱动 `export.py` 按专题清单选取站点。共用件 `export_core.py` 提供身份与参测登记、专题作答记录、确认快照读写、JSON 原子替换、开销字段筛选、题干摘录与搜索拼音。每个站点在 `website/topics/<id>/export.py` 提供三个函数。

| 函数 | 用途 |
|---|---|
| `export(ctx, out, formal) -> dict` | 把该站点的数据写入 `out`，返回一张通用卡片 |
| `confirm(ctx, model) -> None` | 确认本专题的一个型号，写入本专题的快照 |
| `summary(card, out) -> list[str]` | 根据实际构建数据生成发布摘要 |

`ctx.topic` 是专题对象，`ctx.project` 是站点目录。`ctx.include_private` 仅在导出本机预览时打开，`ctx.live` 表示实时刷新。卡片的主色 `accent` 和一句介绍 `about`（`{"zh": "…", "en": "…"}`）取本站 `meta/card.json`，十项审美的介绍取专题清单的 `coming_soon`；统计项和展示块由插件返回。卡片字段见 [总站数据格式](../hub/README.md)。

十项全能的站点文件相对 `website/topics/decathlon/` 放置。

| 文件 | 内容 |
|---|---|
| `meta/tasks_meta.json` | 类别、题目与说明页的双语文案和搜索别名 |
| `meta/graders.json` | 计入网站的评分员（有名字的才算）和先后：取他们的分数异常说明和成绩更新时间；网站不显示评分员名 |
| `publish/confirmed.json` | 用户逐个确认的成绩和当时的测试日期 |
| `publish/notice.json` | 写入 `{"notice":{"zh":"…","en":"…"}}` 暂停正式成绩公示，恢复时将 `notice` 改为 `null`。本地预览继续显示实时成绩 |
| `publish/zero-reasons.json` | 以题名、型号为键登记 0 分原因。导出只选取本次数据里实际得 0 分的项 |
| `publish/zero-reasons-prompt.md` | 补写 0 分原因时使用的派工说明 |
| `publish/legacy-routes.json` | 冻结的旧网址清单、跳转页文案和 404 兜底声明 |

该插件按清单顺序输出类别和题目。评分读取专题评法的题分、类别分与总分，按一位小数排同分名次。`scores.json` 保留逐题缺分原因和匿名异常说明，只给题分、不给各评分员的分。`stems/` 依据题面标题摘录正文和材料中的分题，`search.json` 含型号、题目、类别、说明页的名称、别名、拼音全拼和首字母。详见 [题干规则](../topics/decathlon/docs/tasks.md) 和 [0 分原因](../topics/decathlon/docs/zeros.md)。

十项审美的插件不打分，数据约定见 [十项审美数据](../topics/aesthetics/docs/data.md)，下载包见 [作品下载包](../topics/aesthetics/docs/downloads.md)，站点怎么开发、预览见 [十项审美网站](../topics/aesthetics/README.md)。作品图在导出时按素材自动挑（有缓存）；下载包在完整导出时先自动打好（有缓存，`--live` 不打包）。

## 发布时的 Git 提交范围

正式网站由 `publish.py` 把构建成品推送到 `gh-pages`。用户要求提交源码时，在主工作区另做一次提交。多款型号一起发布时，把核对过的公开改动合在一个提交里，标题简短，例如「更新十项全能成绩」。

| 文件 | 处理方式 |
|---|---|
| 模型作答 | 只收模型本身的最终交付物。按[核心归档](../../archives/README.md)清单提交 `submission/` 中的源码、答卷和作品运行必需的素材。作品引用的图片可保留，检查作品时截的图要删掉。 |
| 公开归档记录 | 随归档提交 `manifest.json`、`cost.json` 和评法允许公开的评分表、评分证据。逐款校验清单、文件大小和 SHA256。 |
| 公开登记和站点 | 提交有变动的 `models.json`、专题参测表、确认快照、公开 `data/`、总站索引，以及对应的站点源码、测试、公开文档和正式设计资源。 |
| 临时产物 | 用完就删除本次生成的试跑输出、探针、调试截图和录屏、下载副本、日志、缓存、一次性检查脚本。先检查仓库根目录的 `output/` 和作答中的 `scratch/`，核实归属与路径，避免误删正式作品或他人的文件。 |
| 本机资料 | 私有评分材料、未公开题面和答案、账号配置、内部操作手册、本机启动脚本、投稿模板、制片工程和需保留的原始素材不进公开提交。开发数据 `data-local/`、构建目录 `dist/`、依赖和发布缓存不加入源码分支。 |

1. 发布前查看 `git status --short --untracked-files=all`，逐项核对新增文件和改动，清理临时产物。多款同发时可以用 `--confirm <id> "<型号>" --no-upload` 逐款写入授权的确认快照，核对名单后统一发布一次。
2. 发布后回查正式域名的总站卡片、榜单和型号页，逐款核对题数、分数、排名和开销，并检查原有型号是否仍在。
3. 提交源码时只按明确的文件或已检查的归档目录执行 `git add -- <路径>`。不要在仓库根目录直接全选。核对 `git diff --cached --stat` 和 `git diff --cached --name-status`，检查归档有无漏件、临时文件有无混入、公开资料有无私密内容。提交后再查一次工作区，并说明有意保留在本机的文件。

## 拼站与托管

1. `publish.py` 为每个上线专题分别构建中英文成品，连同卡片和摘要一起缓存。构建参数包括 `ONESHOT_SITE_DATA_DIR`、`ONESHOT_SITE_BASE=/<id>/` 和 `ONESHOT_VOTES_API`。
   - `--confirm` 只接受上线专题。确认记录保存后，指定专题必须本次成功构建才能推送。若构建失败，先修复，再直接运行 `python website/tools/publish.py`，不用重复确认。
   - 普通构建失败时，只有确认快照、公示设置、参测登记和已登记型号的网址 ID 都与缓存版本一致才沿用旧包。老缓存缺少核对信息时须成功重建一次。正式推送要求所有上线专题都有可用成品。只有 `--no-upload` 本地预览可以跳过首次构建失败且无旧成品的其他专题。已经挂载的专题丢了缓存或拼站期间公开范围变化时停止，保留原站点。
   - 十项审美发布时从 `<votes_api>/api/votes/v1/<id>/tally` 取计票快照。`--no-upload` 或接口不可用时沿用本机上一次快照，没有就不带票数。启动失败、只有发卷材料的目录不计为已交作品，缺失、字节数不符或超过发布上限的文件不挂下载。
2. 总站从 `ONESHOT_SITE_DATA_DIR` 读本次实际采用的专题卡片。拼好的整站在 `website/dist/`，总站挂在 `/`，专题挂在 `/<id>/`。专题可声明根下需要保留的旧网址，跳转保留查询参数和锚点。至多一个专题承接未知网址的 404 兜底。
3. `website/tools/site.json` 中 `"hold": true` 暂停推送，仍可构建。在 `--confirm` 后追加 `--no-upload` 也可单次只构建。公示提示须重新正式发布后才对访客生效。
4. 远端 Pages 的目标分支和域名在 `publish.json`。推送会将整站连同 `CNAME` 和 `.nojekyll` 发布到该分支。托管使用 GitHub Pages 分支根目录，并由阿里云 DCDN 代理自定义域名。源站为 `wendystar0628.github.io`，回源 HOST 设为加速域名；HTML/JSON 缓存 5 分钟，静态 assets 缓存 365 天。域名 CNAME 到 DCDN，HTTPS 和用量封顶在 DCDN 配置。推送后 `publish.py` 用 `gh` 等 `pages_repo` 部署完这次提交，再用本机 aliyun CLI 的 `dcdn_profile` 配置刷新整站目录缓存（每天 100 次目录刷新额度），发布结束即是新版；部署超时或刷新失败时只打印提示和手动刷新命令，推送照常算完成。
