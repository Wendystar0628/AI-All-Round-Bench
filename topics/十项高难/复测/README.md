# 在自己的电脑上复测 AI 十项高难

首次使用请先读[完整环境搭建](环境搭建.md)，按题安装和预检。只需搭环境时，请复制[根目录测试说明](../../../测试说明.md#第一次复测怎么搭环境)中的准备提示词。电子题的 [KJ 工具包](依赖/kj/README.md)和系统优化的[编译镜像](依赖/linux/README.md)都可从公开来源在本机重建。系统优化原版需[同版 QEMU 基准](依赖/linux/随卷依赖.md)和[正式评分盘](依赖/专用材料.md)。缺少原件时，可选用公开原料[自建本机新卷](依赖/linux/本机新卷.md)，独立报告成绩。

> [!IMPORTANT]
> **默认按原版条件复测，硬件校正完全可选。跨硬件测试成绩不适合直接对比，即使做过校正也一样。** 相同时限内能完成的搜索、训练和仿真次数会随机器变化。缓存、指令集、显卡驱动、后台负载和临界超时也可能改变评分。请报告本机实测原分及两阶段的实际条件，不按跑分换算成绩，不据此与公开榜单排高低。比较多个模型时，优先用同一台机器、同版题目和相同资源安排。

| 想做什么 | 运行方式 | 对题目的影响 |
|---|---|---|
| **原版复测（默认）** | `plan` → `prepare` | 保留原时长、资源配额、比赛和评分规则。把核号、路径等环境信息适配到本地副本 |
| 只看校正建议 | `calibrate`，不加 `--prepare` 或 `--matches` | 实际测量本机，生成报告和计划，不制卷、不改题 |
| 采用硬件校正 | 用选定的校准计划 `prepare`，或事先选定 `calibrate --prepare` | 在新副本里同步适用的核组、配额、题面、练习和裁判配置。保留原题与评分标准 |

## 可直接交给复测人 AI 的提示词

把方括号换成实际内容。**主持 AI 和受测 AI 分开。** 主持方可以读仓库、取得依赖和运行裁判。每题另开无历史、无记忆的受测会话，只让它看到本卷和获准工具。外部复测无需项目内部的排班、收件或登记命令。

**原版复测（默认）**

~~~text
请在本机主持 AI 十项高难复测。受测型号及推理强度为[型号和强度]，题目为[题名或任务键]。
先读仓库的《测试说明.md》和 topics/十项高难/复测/ 下的《环境搭建.md》《README.md》。
电子题和系统优化依照《依赖/专用材料.md》准备。KJ 和系统优化编译镜像优先从公开源重建，另补齐各题的随卷依赖。原版缺两份 QEMU 基准或正式评分盘时，列出缺项。只有明确选择本机新卷时才走《依赖/linux/本机新卷.md》。不要把私有评分盘装在作答环境。
采用原版条件，不运行硬件校准或对照赛。按题准备依赖，列明能否发卷、能否判卷及缺项。
算法对抗的第三方陪练和对手按引用从获准来源准备同版材料，不换对手。
用 plan、prepare 在仓库外创建独立副本，只适配本机环境，保留原时限、配额、禁用项和评分规则。
落实并检查进程限制，核对后用 seal 登记发卷文件和摘要。隔离仓库、裁判和其他答卷。
按我指定的开测与判卷范围，用独立空白会话逐题作答、计时、提醒、收卷和判卷。
报告本机原分、实际硬件、作答与判卷条件及未验证项，不直接比较不同硬件的成绩。
~~~

**可选硬件校正**　如需先看建议，单独复制以下提示词。

~~~text
请在本机主持 AI 十项高难复测。受测型号及推理强度为[型号和强度]，题目为[题名或任务键]。
按 topics/十项高难/复测/ 的 README.md、《环境搭建.md》和《跨机自动校准.md》检查依赖与授权。
电子题和系统优化先从公开源构建 KJ 或编译镜像，再按《依赖/专用材料.md》核验实际材料，区分作答和判卷所需环境。
算法对抗的第三方 bot 按引用在本机准备。先用随包参考执行 calibrate，不加 --prepare 和 --matches。
逐题列出原条件、建议条件、实测依据、回退原因和仍存在的差异，让我选择。
对采纳的题，用本次 plan.json 在新目录 prepare，核对题面、练习和裁判配置并 verify。
对其余题，另用原版 plan 和 prepare。没有可靠证据就保留原预算，不依据得分调参。
仅在我要求时运行独立对照赛。核实实际进程限额并 seal，隔离仓库、裁判和其他答卷。
按我指定的开测与判卷范围，用独立空白会话逐题作答、计时、提醒、收卷和判卷。
保留原始评分标准，报告本机原分和实际采用的条件，不直接比较不同硬件的成绩。
~~~

## 1. 确认复测范围

以[专题清单](../专题.json)和[十道题的题面及评分指南](../README.md)为准，保存检出版本、受测型号、客户端、推理强度、工具权限及批次。先看[每题的原版时长、核数和内存](作答条件.md)。以下页面中的性能采样、`calibrate`、`judge/` 副本以及独立对照赛只适用于选择校正的题。**原版判卷使用题目对应的原版评分指南和程序。**

| 题目与任务键 | 原版准备及评分入口 |
|---|---|
| 排样 `nesting`、推箱子 `sokoban`、数学 `frontier-math`、空间 `spatial`、变速器 `transmission`、驱动板 `hardware` | [六道交付物题](交付物判卷.md)的发卷清单和分题命令。初次使用可从只需文本交卷的[无搜索推箱子](../statements/规划推理/无搜索推箱子.md)开始 |
| 算法对抗 `arena` | [合卷评分指南](../grading/算法对抗/评分指南.md)和[分题检查](算法对抗与运动会.md)。涂色保留原字节码限制，双艇保留原回合预算 |
| 机器人运动会 `sports` | [原版评分指南](../grading/机器人运动控制/AI评分指南.md)和[分题检查](算法对抗与运动会.md)。沿用原控制器 CPU 预算和模拟时间 |
| 系统优化 `software` | [Linux 工作区与收卷](系统优化.md)、[评分指南](../grading/底层系统性能优化/AI评分指南.md)。同机交错测量原版程序和答卷 |
| 围棋 `go-engine` | [取得并核验运行包](依赖/围棋运行包.md)、[原版评分指南](../grading/博弈智能/AI评分指南.md)。沿用每条命令 1 秒的限制、固定对手、访问次数、赛程和 Elo |

本指南面向 Windows 11 x64 单处理器组。内存紧张时逐题串行，每卷另为系统预留 8 GiB 可用内存。围棋另需兼容的独显及同版运行包，驱动板、系统优化和算法对抗另核 WSL 环境。

**取回仓库后先核对依赖。** 大文件和部分运行环境需按分题页另备。算法对抗的第三方陪练和正式对手只提供引用，源码和程序均不随仓库分发。按[外部文件准备](外部文件准备.md)取得获准使用的同版材料，核对[清单](外部文件.json)和摘要。缺作答材料时先补齐再发该卷。仅缺评分材料时提前标注“只能作答，待判卷”。不换对手，不拿练习成绩补缺项。

## 2. 创建本地副本

从仓库根目录打开 PowerShell，用 64 位 CPython 3.12。下面以 `sokoban` 为例，把 `$key` 换成上表中的任务键。每轮使用仓库外的全新英文短路径，示例中的 `D:\retest` 可换成其他可写位置。先执行公共设置，再从 A 和 B 选一条路径。

~~~powershell
$ErrorActionPreference = 'Stop'
$p = (Resolve-Path -LiteralPath '.\topics\十项高难\复测').Path
$tool = Join-Path $p 'retest.py'
$key = 'sokoban'
$base = 'D:\retest\' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$run = Join-Path $base "runs\$key"
~~~

先看[逐题依赖与验证范围](发行说明.md)，再按[准备说明](外部文件准备.md)恢复本机材料。第三方依赖由工具在本机向各自的上游获取，仓库保留题目、自研代码、来源记录与必要的许可说明。以下命令只针对 `$key`，按需取回和构建依赖并校验。只核对现有文件时，在命令末尾加 `--check`。如果仅需准备原版作答，可加 `--answer-only`，评分材料另行验收。无清单项时照常检查分题环境。原版与校正卷都需要本题的作答材料。

~~~powershell
py -3.12 -B -X utf8 "$p\依赖\prepare.py" --task $key
if ($LASTEXITCODE) { throw '按外部文件准备说明核对缺件、来源与工具链' }
~~~

- 排样的 `verify.exe` 未随仓库分发。选择 `nesting` 后，命令使用本版工具和 `generator/pieces.json` 在本机重建。此程序用于检查零件摆放，和下文校正卷的 `retest.py verify` 用途不同。
- 运动会使用 `--task sports` 准备判卷所需的隔离模块，此时不要加 `--answer-only`。仅运行 `retest.py fetch --check` 无法替代此步骤。
- 围棋另按[运行包说明](依赖/围棋运行包.md)准备陪练、判卷程序、模型及 GPU 环境。上述清单核对不涵盖整套围棋运行包。

### A. 原版复测（默认）

`plan` 读取本机拓扑、可用内存和材料清单，按原题配额建议本机核号。不运行性能测试，也不依赖校正参考文件。

~~~powershell
py -3.12 -B -X utf8 $tool plan --task $key --out "$base\plan.json"
if ($LASTEXITCODE) { throw '未能生成原版计划' }
$plan = Get-Content -LiteralPath "$base\plan.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$row = $plan.tasks.$key
$row
if ($row.blocked -or $row.missing) { throw '先处理资源不足或作答缺件，在新目录重新规划' }
py -3.12 -B -X utf8 $tool prepare --task $key --plan "$base\plan.json" --out $run
if ($LASTEXITCODE) { throw '检查本机配额及随题材料' }
Get-Content -LiteralPath "$run\prompt.txt","$run\limits.json" -Encoding UTF8
~~~

检查 `blocked`（资源不足）、`missing`（作答缺件）、`grading_missing`（判卷缺件）和 `authoring_missing`（重建缺件）。清单检查不覆盖全部工具、授权或实际可运行性。规划全部十题时省去 `plan` 的 `--task $key`，每卷单独选择任务键和新目录后 `prepare`。计划按串行运行生成，核组可能重合。

**原版制卷到此完成，直接去第 3 节。** 基础卷没有 `operator.md`、`judge/`、`halfway_seconds`，不执行 `retest.py verify`。分题评分程序自身要求的检查仍需完成。

### B. 可选硬件校正

先看[参考机实测数据](reference/README.md)和[自动校准步骤](跨机自动校准.md)。必要时按分题页给以下命令补充运行包、解释器和 WSL 参数。测量会实际占用 CPU，部分题还用到 GPU、编译或仿真。下例只出计划和报告，不制卷、不比赛。

~~~powershell
$review = Join-Path $base 'review'
py -3.12 -B -X utf8 $tool calibrate --task $key --out $review
if ($LASTEXITCODE) { throw '核查终端日志及已生成的 report.md、status.json' }
Get-Content -LiteralPath "$review\report.md" -Encoding UTF8
$proposal = Get-Content -LiteralPath "$review\plan.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$proposal.tasks.$key.calibration | ConvertTo-Json -Depth 12
~~~

**只看建议可在这里结束。** 不采纳时走 A。采纳时核对原条件、建议值及回退原因，用同一份冻结计划生成新卷。不要手改计划、重新选核或按得分调参。

~~~powershell
py -3.12 -B -X utf8 $tool prepare --task $key --plan "$review\plan.json" --out $run
if ($LASTEXITCODE) { throw '校正副本未完成，检查依赖、环境和版本' }
Get-Content -LiteralPath "$run\operator.md","$run\prompt.txt" -Encoding UTF8
~~~

九道非围棋题可参考七种 CPU 核组的[原始计时](reference/README.md)。围棋、双艇、运动会和系统优化另有[专项实测](reference/special.json)。缺同题参考时保留原专项预算，缺可靠[作答等待时间线](作答时长.md)时保留整卷原时长。`--no-cap` 仅跳过 Windows 份额试验。围棋和双艇的 `--matches` 会制卷并启动真实预热或对照赛，只有需要这些操作时才按[专页](跨机自动校准.md)执行。

## 3. 验收本地作答条件

`runs/任务键/` 内的 `work/` 是作答副本。`prompt.txt`、`resume.txt` 给开场与续做，`record.json` 和 `limits.json` 记录本轮条件，`initial.json` 是自动适配前的材料摘要。机械、电子随卷补充各插入一次。`operator.md`、`judge/`、测量和对照材料仅供主持方。系统优化另按专页建立隔离的 Linux 工作区。

**下面四件事由你完成，再把卷子交给受测者。**

1. **核对文字。** 按[作答条件](作答条件.md)核对可用路径、编译器、依赖、指令集和机器描述。原版只在本地副本同步实际环境说明、核号和运行路径，保留原时限、线程数、内存、禁用项和评分规则。校正卷保留工具同步的预算。受校验保护的材料保持原样，路径差异在两份提示中同时补充。不要手改校准预算、已部署的程序或随卷计时器。不要向受测者展示校准数据、解法、评分指南或其他答卷。
2. **核对资源。** 按[资源限制](资源限制.md)用 `limit.py` 或等效机制约束真正执行工具的进程树。在受测账户预检时只开放只读的启动器和 `limits.json` 副本。用子进程核实实际核号与整组提交内存上限。核对 WSL 内的限制、显卡可见范围和题面禁用项。无法强制的项目如实记录。
3. **核对隔离。** 在普通账户、独立会话和独立目录作答。隔离仓库、其他题、裁判、参考程序、网络和凭据。禁用记忆、跨会话复用及子代理。命令和依赖在另一个临时副本验收，清洁作答目录。计时、工具日志和题表 `version_files` 指定的过程快照保存在卷外。
4. **核对改动。** 下面的命令会自动识别校正卷并先执行 `verify`。两种卷都要 `seal`，查看新增或改写的文件，逐项保留差异说明。`seal` 记录摘要，不会自动限制写入、安装依赖、启动会话或计时。检查没通过就另建一份新卷。

~~~powershell
$record = Get-Content -LiteralPath "$run\record.json" -Raw -Encoding UTF8 | ConvertFrom-Json
if ($record.PSObject.Properties['calibration']) {
    py -3.12 -B -X utf8 $tool verify --run $run
    if ($LASTEXITCODE) { throw '本地副本不符合校准计划' }
}
py -3.12 -B -X utf8 "$p\retest.py" seal --run $run
if ($LASTEXITCODE) { throw '发卷核对失败' }
(Get-Content -LiteralPath "$run\issued.json" -Raw -Encoding UTF8 | ConvertFrom-Json).changed
~~~

## 4. 计时、停轮和交卷

只给受测 AI `work/` 及获准的只读工具。把 `prompt.txt` 作为一条开场消息，发送时由管理侧开钟，每卷独立计时。正常读题、生成、编译、自测和工具等待均计时。**按 `record.json` 的 `minutes` 截止，原版在累计 `minutes × 30` 秒时提醒一次，校正卷使用 `halfway_seconds`。** 只有选用硬件校正的卷可在发卷前按[作答时长](作答时长.md)调整，开考后不得改时或按得分调参。

- 正常停轮且未到时，在原会话立即发送“本题仍在计时，请按原题要求继续作答，直至截止。”持续到截止，最后一分钟也一样。半程只提醒一次实际剩余时间，不给提示，续做不重复。手动停止、异常中断和到时不自动唤醒。
- 接口或主机故障时记录中断点，冻结文件，已用分钟向上取整。修复后将 `resume.txt` 的 `{剩余分钟}` 换成剩余时限，恢复原会话、型号、推理强度和配额。普通异常第三次停止续做并记录，服务容量不足单列。不可借机重开一张新卷或给评分反馈。
- 截止先关闭本题写入和作答进程，记录实际时间与异常，保存原工作区。系统优化先按专页运行 Linux 收卷，确认两份归档的生成状态，然后在下方命令末尾增加 `--linux-collected`。此选项只记录操作方的确认，不执行 Linux 收卷。

~~~powershell
py -3.12 -B -X utf8 "$p\retest.py" collect --run $run
if ($LASTEXITCODE) { throw '保留原目录，排查收卷失败' }
~~~

`submission/` 保存按题表提取的交付物，`collected.json` 保存摘要。围棋另收 `scratch/` 外新增及改动的源文件，排样自编程序按要求从冻结工作区另存。检查题面交付物、快照、收卷日志和缺交原因。将副本设为只读或另做判卷副本，勿执行未知答卷里的准备脚本。收卷失败和确实缺交要分开处理。

## 5. 独立判卷和对照

按第一节对应页在独立环境判卷。原版卷从 `record.json` 的 `guide` 找到评分指南，按其要求运行原版裁判。校正卷有配套裁判时使用本轮副本，保持答题、练习和判卷预算一致。尽量固定同版依赖、精度、测试输入、赛程和种子。正式比较还要固定提交版本。机器忙时等待资源，系统优化与围棋依次独占。技术失败保留未决，按各题故障规则续评，不能择优或直接记零。

~~~powershell
$table = Join-Path $base 'results.json'
py -3.12 -B -X utf8 "$p\results.py" init $table
if ($LASTEXITCODE) { throw '本批次只建一次表' }
# 按《结果记录》填入当次回执与两阶段差异后生成报告
py -3.12 -B -X utf8 "$p\results.py" report $table --out "$base\scores.md"
~~~

按[结果记录](结果记录.md)逐题注明“原版条件”或“硬件校正条件”，分别说明作答和判卷的实际资源、已应用项目及回退项，保留工具报告。默认将可比性记为 `unknown`，有明确差异时标为 `different`。单题只报单题，十题有效才给等权平均。仅在有独立证据核实题目、材料摘要、回执和两阶段条件可比时，才用 `results.py report` 的 `--reference` 指向该版完整型号明细，生成可比题目的分差表。对局受机器影响、临界超时或仿真分歧无法排除时，保留该题本机原分。可将同一份冻结答卷送到参考环境复评，或在本机重跑获准发布的参考答卷做同机对照。两种做法都无法补回作答阶段少做的计算。外部报告不写入项目总榜。
