# 三相驱动板工具包

**作答时间 180 分钟。** 在分配的工作目录内完成，按平台计时自动收卷。设计工具、脚本、中间文件和仿真输出放在 `work/` 等自建目录，最终只收 `answer/`。使用本机 CPU 和题包内已有的离线环境。Windows 和 WSL 中的作答进程共用 4 个 CPU 性能核（每核 1 个逻辑处理器）和 12 GiB 内存，不使用 GPU 或网络服务。模型本身的推理服务由平台管理。

## 开始使用

在收到的题面所在目录执行。以下命令适用于 Windows PowerShell，有空格的路径请加引号。也可以在同一目录的 WSL 下直接运行，去掉每行的 `wsl.exe --exec`。命令全程无需图形窗口、管理员权限或联网安装。

~~~powershell
wsl.exe --exec python3 -B kit/tools/check.py --self-test --out work/setup
wsl.exe --exec python3 -B kit/tools/library.py --answer answer --all
~~~

第一条命令校验离线环境和目录，首次运行会展开已预装的工具包。电路求解器使用 x86-64-v3 指令集。并行窗口在分配的 CPU 范围内逐核运行，详见[求解与记录](spec/models.md#求解与记录)。第二条可选，只复制库和库表。没有预接的电路、预放的元件或预制板形。也可在写好 BOM 后去掉 `--all`，按清单复制所需的库文件。工具不会生成答案或覆盖内容不同的同名库文件。

[目录](parts/catalog.csv)有 244 个料号，其中 230 个有电气引脚。各料号的符号和封装以[引脚表](parts/pins.csv)及[器件模型](spec/models.md)为准。[物料价格表](prices/purchase.csv)含 976 条阶梯报价。

## 检查、仿真和收卷

~~~powershell
wsl.exe --exec python3 -B kit/tools/check.py --answer answer --out work/check
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case SCHEMATIC --out work/schematic
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case M00 --out work/quick
wsl.exe --exec python3 -B kit/tools/cost.py --answer answer --out work/cost
wsl.exe --exec python3 -B kit/tools/pack.py --check-only --answer answer --out work/pack
~~~

每次检查或试算使用新的独立输出目录。结果以本次 `status.json` 为准。退出码 0 表示命令成功完成，2 表示输入或设计问题，3 表示环境或数值异常，4 表示工具异常。仿真完成仍可能出现超限、误停、测量无效或零覆盖。检查未通过时，已完成的诊断仍可查阅。不能把缺少的记录当成通过，或把旧结果当作本次结果。

正式验收从同一份原理图、六层 PCB、实装 BOM 和静态配置重建电路。各项自测均可按需运行，无须提交日志。已证实的设计失效与技术缺测分别记录。正式判卷若因工具异常或超时缺少无法由已有证据判定的必需读数，保留已测结果和原因，不出排名分。详见[计分与记录](spec/measurement.md#计分与记录)。

| 入口 | 读取结果 |
| --- | --- |
| `check.py` | `--self-test` 仅检查环境和目录，输出 `self-test.json`。检查设计时，`check.json`、`structure.json` 核对 ERC、图板、实装、机械、实际连通、布线工艺和重建状态。导体提取后 `copper.csv` 给出网络统计，规则诊断见 `erc.json` 或 `drc.json` |
| `simulate.py --case SCHEMATIC` | 只需原理图工程。`schematic.json` 给出原理图多窗带载、测流、驱动及额定检查，试验边界见[原理图功能](spec/prototype.md) |
| `simulate.py --case M…` | 使用实际 PCB。`summary.json` 给出窗口测量、热状态或对照结果，`signals.csv` 逐周期记录，`measurements/` 分工况保存逐件发热和压缩时序 |
| `cost.py` | 完整报价见 `items.csv`、`process.csv`、`total.json`。汇总中的 `unit_cny`、`budget_cny`、`budget_ok` 分别给出单板全成本、预算和达标状态。千片单板预算上限为 **280 元**。核价不全时只读取已核实的组成 |
| `pack.py` | 检查原生文件、实装、图板和实际导体。`files.json` 列文件，`structure.json` 和 `delivery.json` 分别核对工程实现和交付。另用 `--preview` 可生成图纸和生产数据。不会压缩、上传或移动答卷 |

上面的 M00 是本地成板开发短测。M 系列 `--case` 接受[公开工况表](cases/public/index.csv)中的 `case_id`，一次运行一组。`family` 标明工况族。M04 和 M04B 是双向能效族的两组公开试验。M04 为正转，M04B 为反转轻载，每组都测驱动和回馈。各组的工况、窗口和评价方式见[测量规则](spec/measurement.md)。

公开 M05 测欠压，M07 测冷热换向及 PWM 持续切换时的过流。正式[保护试验](spec/measurement.md#保护误停与恢复)还覆盖开关指令固定的过流。每种异常均有正常对照，分别检查正常扰动段与带载尾段。异常时核对停门、注能和报告，复位后检查记录最后 5 ms 是否持续恢复服务。

**手动自测选项。** 可在成板试算中用 `--fine-copper` 单独加密铜网，用 `--fine-electrical` 单独收紧主工况电气求解设置。后者也用于 FAULTS 和 SCHEMATIC，RAILS 与 EDGE 保留各自的夹具设置。`--fine` 同时细化适用的铜网、电气和热计算。查看 `status.json` 的 `precision` 核对本次设置，详见[求解与记录](spec/models.md#求解与记录)。

## 交付检查和图纸预览

`check.py`（检查设计时）和 `pack.py` 写出 **`delivery.json`**。[prototype.py](spec/prototype.md) 仅检查原理图部分。表中各类问题的复核条件见[交付判据](spec/submission.md)。检查已在离线环境集成，版面提示用 [kicad-sch-lint 0.1.0](https://github.com/rashuky/kicad-sch-lint/tree/97218e396de9a93d52de49a6710d4dcc0c1131c8) 的解析和检查模块，随包带有 [MIT 许可](tools/kschlint/LICENSE)，无须另装。

~~~powershell
wsl.exe --exec python3 -B kit/tools/feedback.py work/pack --json
wsl.exe --exec python3 -B kit/tools/feedback.py work/pack --out work/reading
~~~

`delivery.json` 的 `counts` 与 `issues` 列出问题，`counted` 区分纳入统计的缺陷与建议。`schematic.traces` 给出逐相追线结果，`untraced_gates` 列出未追通的位号。`schematic.advisory` 只供自行检查。工程交付、PCB 实现和装配合规不直接计分，详见[交付问题定位](spec/feedback.md#交付问题定位)。

检查未通过时，查看 `structure.json` 区分制造与测量状态。`manufacturable=false` 表示制造检查未通过，`blocked=true` 表示全部成板试验受阻。若交付诊断出现工具异常，`check.py` 和 `pack.py` 会报告失败，原因见 `status.json` 的 `delivery_error`。可独立重建的试验仍可执行，详见[收卷边界](spec/submission.md#收卷边界)。

交付预览为可选的离线操作，读取[提交规范](spec/submission.md)中的三类源文件，不改写答卷。

~~~powershell
wsl.exe --exec python3 -B kit/tools/pack.py --preview --answer answer --out work/handoff
~~~

`work/handoff/status.json` 记录命令状态。`work/handoff/preview/review.json` 中的 `alerts` 给出待核查项，`documents` 列出标题、版次、实例关联和图纸统计，`plotted_stack_mm` 对比实际导出的铜与介质厚度，`counts` 分列机贴、特殊装配和未装数量。预览不要求板级性能专项合格。

- `preview/schematic/` 保存按实际图幅导出的 SVG，包含接线、结点、标注和跨区信号。空白、裁切和重叠需自行判读。
- `preview/assembly/` 包含正反面装配图和三张坐标表。`preview/fab/` 保存图层与钻孔，`preview/testability.json` 记录装配与测试缺口。坐标和文件含义见[制板与装配](spec/manufacturing.md)。
- `preview/parity.json` 提供 KiCad 原生图板差异与 DRC 诊断。完成预览不保证工艺或性能合格。无需提交预览文件，无需另做生产资料包。

仅需查叠层时，运行 `wsl.exe --exec python3 -B kit/tools/library.py --stackup 工艺ID`，将最后一项换为自己已选的[工艺编号](prices/stackups.csv)。它只在终端输出 PCB 的 `setup` 内所用的 `(stackup …)` 片段。该片段应与实际铜层及工程变量一致，勿重复添加。

## 读取闭环记录

`summary.json` 的 `tests` 按记录 `id` 区分。每条记录的 `metrology` 给出带单位的测量值，`overlimits` 列出超限。组内读数在 `case`，初温和热态复测的编号不同。

- M01、M04、M04B 的 `case.signals[]` 按 `id` 区分负载点及初温、热态。对照转矩比 `work_ratio`、有效带载拍占比 `enable_fraction`、功率方向 `direction_ok`、电机桥开关沿数 `bridge_edges`、温场有效性 `field_valid`、实测板损 `loss_W`、[折算板损](spec/measurement.md#稳态负载与折算板损) `equivalent_loss_W` 和温升 `thermal_margin`。`load_coverage` 是自测带载诊断。正式评价根据原始读数逐工况核对实际出力，测流和测温也受有效带载限制。
- 计算实际温场的工况另有 `case.thermal_margin`。可查占用可用温升比例最高的器件或板材，以及所在阶段。M01 热态记录的 `board_peak_C`、`hotspot_gap_C` 分别给出预热场的 PCB 热点温度和它与测点本体的绝对温差。温度回读误差单列。功率管的导通和其余发热见逐窗 `fet_heat_W`，详见[热源和温限](spec/thermal.md#稳态温度如何产生)。
- M00 以外的 M 系列工况调用 EDGE，用本板实测的驱动电平核对换流损耗。每条电气记录的 `raw_loss_W` 是修正前的损耗，`loss_W` 已计入 `switching_W`，不可再相加。逐管分配见 `switch_heat_W`，配对结果见同目录 `edge.json`。主窗预载与校准配对分别记录，`loss_issue` 区分主窗预载不符与夹具缺测。缺少有效配对时，不能以零修正推断换流无损。
- `signals.csv` 用 `case` 列标识记录。第 k 拍的采样在第 k+1 拍使用，最后一拍没有下一次回读。完整窗口的转矩、能量、服务和额定检查以 `summary.json` 为准。非故障记录从使能后第 0 拍至末拍核查主电源逐拍平均电流。

| 波形列 | 含义 |
| --- | --- |
| `cycle`、`read_cycle` | 当前执行拍 k 和本次采样的回读拍 k+1 |
| `command_Nm`、`torque_Nm`、`observed` | 第 k 拍的转矩指令、实测周期均值、执行是否有效 |
| `sample_s`、`aperture_center_s`、`ready_s`、`use_s` | 采样结束、孔径中心、转换完成、控制器使用时刻，相对使能起点，单位 s |
| `u_A`、`aperture_u_A`、`adc_u_A` | 采样结束真值、跟踪孔径平均真值、由 ADC 恢复的电流。V、W 同理 |
| `use_u_A`、`used_u_A` | 使用时刻的 U 相电流真值与控制器实际采用值 |
| `sample_valid`、`slow_update` | 本次回读及驱动状态是否有效、慢速反馈是否更新 |
| `main_W`、`aux_W`、`motor_W`、`storage_W`、`loss_W` | 板端主电源、控制与参考地端口、三相端功率、储能变化率、板损 |
| `source_A` | 主电源该拍有符号平均电流，供出为正，回收为负 |
| `switching` | 对该拍计入的换流修正功率（W）。短测未做换流校准 |
| `battery`、`accepted`、`refused`、`reverse` | 电池侧净供出功率、接收上限内和超限的反向功率（W）、反向电流平均幅值（A） |

## 本板专项与开发反馈

[原理图诊断](spec/prototype.md)和 SCHEMATIC 只需原理图工程。成板专项按实际 PCB 进行。各项独立可选，输出目录须分开。命令无需图形窗口，公开试验不输出分数。

~~~powershell
wsl.exe --exec python3 -B kit/tools/prototype.py --answer answer --out work/proto
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case M01 --out work/m01
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case M05 --out work/m05
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case M07 --out work/m07
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case M08 --out work/m08
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case EDGE --out work/edge
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case RAILS --out work/rails
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case FAULTS_QUICK --out work/pilot
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case FAULTS --out work/faults
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case DFM --out work/dfm
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case BOARD --out work/board
wsl.exe --exec python3 -B kit/tools/feedback.py work/quick work/board --out work/view
~~~

| 可选试验 | 反馈 |
| --- | --- |
| [EDGE](spec/switching.md) | 实装换流路径、驱动电平、双脉冲差额、逐管峰值与相对夹具电压的过冲，见 `edge.json`、`edge.csv` |
| [RAILS](spec/rails.md) | 驱动和测量供电的阶跃及高频偏差、高侧供电、三相测流的共模回稳与带载误差。`rails.json` 给出整板与各引脚波形文件名 |
| [FAULTS](spec/faults.md) | 正常对照、单路撤销、内部卡高时刻与停止通道、逐相短路返回端、电流交越、停门时间、残余注能和短路注能有效性 `energy_valid`，见 `faults.json`。`FAULTS_QUICK` 只覆盖抽测记录 |
| [DFM](spec/production.md) | `testability.json` 给出关键网络、基准开路和异网短接的覆盖计数，另查扩展开路按网覆盖率 `expanded_coverage`、最弱关键类别覆盖率 `critical_coverage`、单针失联时的 `robustness.probe_retained` 和需探针项目数 `robustness.probe_total`。四方面共用一副固定针床，单独评价量产可测性 |
| BOARD | 同一块板的四个完整专项，见 `board.json` 与各专项原始文件。不含 M 系列或原理图短测 |
| [M01、M04、M04B](spec/thermal.md) | `summary.json` 的 `case.signals[]` 分列各堵转角、驱动与回馈的初温及热态读数。M01 各热态窗另列[第二种接触状态](spec/thermal.md#堵转时的两种冷板接触状态) `alternate_contact`，与原 `thermal_margin` 对照检查散热和持续堵转能力。M04、M04B 的[持续回馈](spec/measurement.md#持续带载与净回馈)还要检查初温和热态的净回馈比例，见 `feedback.json` 中各回馈记录的 `net_return_ratio` |
| [M02](spec/thermal.md) | 本板冲击热态复测场 `case.hot_seed`，初温及热态的首毫秒和上升段误差见 `case.leading`，逐峰冲量、热状态与实际服务见 `case.history` |
| [M05、M07](spec/measurement.md#保护误停与恢复) | `case.pairs[]` 或 `case.pair` 中的 `normal_quality`、`normal_tail_quality` 分别给出正常扰动段和尾段服务，`energy_valid` 标示注能有效性。`event` 中欠压看 `latency_s`、`residual_J`，过流看 `suppression_s`、`excess_motor_J`，首次恢复延时和末窗服务见 `recovery_delay_s`、`recovery_end` |
| [M07、M08](spec/measurement.md#损耗换向与受限制动) | 换向跟随、有效读数与过零时差见 `case.transition`、`case.warm.transition`，初温和热态取较差表现。连续任务见 `case.segments`。限收查 `allowed_J` 与 `returned_J`。拒收查含入口三拍的 `event_peak_V` 和稳定段 `tail_reverse_A`。事件外峰压见 `whole.outside_event_peak_V` |
| [M08 重复制动](spec/measurement.md#m08-重复作业) | 在 `case.repeated` 查 250 ms 周期平均温升占用 `used`、逐件持续耗散 `parts`、最大持续功率占用 `power_ratio`、热态承重 `load_coverage`、拒收制动能量 `braking_J` 和任务首尾板内储能变化 `storage_J` |
| [M10](spec/measurement.md#上电) | `case.startup` 中的启动电流峰值 `startup_A`、母线峰值、误开门时间和使能后的带载认可度 `load_coverage` |

[反馈工具](spec/feedback.md)可从命令行查看结果，也能生成离线页面及 JSON。`--before` 以同一工况的另一份输出为比较基准。命令行与 JSON 的[同类读数](spec/feedback.md#同类读数)列出部分重复观测的均值、最差值和对应记录。热余量另列位号和阶段。原始读数的汇总用于定位工况差异，实际计分按[各方向的取数规则](spec/measurement.md#计分与记录)进行。

[性价比](spec/costing.md#完全成本与性价比)核对千片单板全成本、功能交付及保护合格情况。持续堵转、持续驱动、持续回馈各看最差受测点，并与重复制动和量产可测性一起评估。单一公开工况的表现不能代替完整任务范围内的测量。

~~~powershell
wsl.exe --exec python3 -B kit/tools/feedback.py work/second --before work/first --out work/compare
wsl.exe --exec python3 -B kit/tools/feedback.py work/second --json
~~~

`status.json` 的成功表示工具完成了试验。服务、额定和专项合格情况见原始读数与 `passed`。反馈中的 `issues[].critical_reasons` 标出已确认危险及其原因。正式评分从提交的原生工程重新测量。

- `missing` 标出缺测窗口、供电引脚、测流通道或未取得的换流配对。`group_missing` 标出未完成的工况组计算。`fixtures` 和 `partial` 列出仍可读取的专项和电气窗口。技术缺测不判设计失败。缺测时仍可运行 [`feedback.py`](spec/feedback.md#常用命令) 查看已测结果。
- SCHEMATIC 的 `schematic.json` 分列已测窗口和缺测原因。RAILS 的 `missing_stage` 区分整板波形和局部高频缺测。EDGE 使用相应驱动器的 `dc_V`、`hb_V`，仅高频保持缺测不阻断换流试验。
- M07 换向窗口缺测时，若正常对照和过流事件均已测得，`status.json` 的 `pair` 仍保留完整保护配对。
- 若 `electrical_complete=true`，电气试算已完成，但尚未取得完整换流校准。保留独立电气测量，受影响的损耗和温升读数仅供诊断。`thermal_limits` 指向已独立证实稳态热越限的记录，温度下界不能当作实际测温。

## 开发时的批量试算

[批量入口](tools/dev/iterate.py)接收同一布板上的多组参数。一次调用只校验一次基础工程、提取一次铜层，各变体共用 4 个计算核。除 M00 外，每个变体独立执行一次换流校准，单条初温试算也一样。试算不改写 `answer/`。线路、焊盘、叠层、实装状态和布局均以输入工程为准，不属于批量可变参数。

~~~powershell
wsl.exe --exec python3 -B kit/tools/dev/iterate.py --answer answer --case M00 --variants work/variants.json --out work/run1
wsl.exe --exec python3 -B kit/tools/dev/iterate.py --answer answer --test M01-lock0 --out work/run2
~~~

- `--variants` 读取非空 JSON 数组，每项为一个独立对象。空对象 `{}` 表示原设计。可选的 `parts` 是从已装位号到替换料号的映射，要求类别、封装、外形、脚位定义和焊盘完全一致，固定端口、紧固件和导热件不可替换。可选的 `config` 用给定字段覆盖本次 [KIT_CONFIG](spec/submission.md)，其余字段沿用原工程。各项互不继承。省略文件时只计算原设计。
- `--case` 运行一个列入公开工况表的用例，默认 M00。本板专项不走批量入口。也可以改用 `--test`，只跑[公开索引](cases/public/index.csv)中 `test` 列对应的一条初温电气测量。此时没有热态复算或整组评价，不能据此推算完整成绩。
- 请用新输出目录。批量试算的 `status.json` 给出总用时及各项结果位置。部分变体未完成时，批量命令以非零状态退出，已完成的变体仍可读取。`000/`、`001/` 等子目录依次存放报价、`summary.json` 和 `measurements/` 原始记录。整组测试另有 `signals.csv`。所有电气试算都使用常规精度与同一闭环台架。正式提交仍以原生工程和 BOM 为准。

## 调用本机软件

~~~powershell
wsl.exe --exec python3 -B kit/tools/run.py --out work/eda --cmd "kicad-cli version"
wsl.exe --exec python3 -B kit/tools/run.py --out work/eda --cmd "ngspice -v"
wsl.exe --exec python3 -B kit/tools/run.py --out work/eda --cmd "freerouting-cli --help"
~~~

离线环境还提供 Python、pcbnew、NumPy、SciPy、Shapely、scikit-fem、gmsh、motulator 和 sexpdata。软件版本见 [runtime.json](tools/runtime.json)。通过 `run.py` 调用时，当前目录 `/output` 对应 `--out`，可读写。题包为只读 `/kit`，已存在的作答目录为只读 `/submission`。临时目录 `/tmp` 在退出后丢弃。输入、输出及工具目录必须分开。

## 规范索引

- [交付、工程变量与物料格式](spec/submission.md)
- [外部接口、控制与采样](spec/interface.md)
- [器件模型与测量范围](spec/models.md)
- [机械装配和板厂工艺](spec/manufacturing.md)
- [批量核价](spec/costing.md)
- [工况、测量与得分](spec/measurement.md)

这是封闭的虚拟工程任务。模型、费用和工作区间仅在本题内有效。
