# 离线读取与比较公开试算

[反馈工具](../tools/feedback.py)只读取已有输出。运行环境为 Python 3.10 或更高版本的标准库，无须启动 KiCad、浏览器或求解器。下列命令从题面所在目录执行。每次检查、仿真和批量试算应使用独立的新输出目录，保留需要比较的结果。

## 交付问题定位

对原理图试算、成板检查或交付预览的输出目录运行 `feedback.py`，桌面报告的“交付检查”列出各组缺陷数与页数。检查未通过时仍可查看已经生成的诊断。对照另一份试算结果可用 `--before`，只能比较同样范围的记录。原理图阶段没有板级数据，不能当作板级缺陷为零。

- [交付判据](submission.md)对应 `delivery.json` 的 `counts` 和 `issues`。按 `group`、`code`、`ref` 与 `message` 定位。门极或相端未追通时可查 `schematic.traces` 与 `schematic.omitted_wires`。诊断不会输出成绩。
- `counted=false` 和 `schematic.advisory` 仅提示设计者看图。文字碰撞、结点、越界等版面提示可能误报，需按页名和坐标定位。交付、制造与装配检查均不直接计分，影响计量的实际问题会另行列出。
- 导入失败原因见 `status.json` 和已导出的 ERC、DRC 记录。仅交付诊断异常时，反馈中的“交付检查”显示“诊断未完成”，`delivery.json` 的 `error` 给出原因，`counts` 为 `null`，原理图试算的 `drawing` 也为 `null`。无法取得缺陷计数不表示通过。

**工程与电气证据。** 不同检查分别报告。以下命令并列查看成板检查和原理图多窗试验。

~~~powershell
wsl.exe --exec python3 -B kit/tools/feedback.py work/check work/schematic --out work/delivery-view
~~~

| 文件 | 核查内容 |
| --- | --- |
| `delivery.json` | 图纸和生产交接的相应缺陷，独立于电气带载 |
| `structure.json` | 电气规则、图板对应、物料、机械、实际连接和布线工艺。`manufacturable` 表示制造检查状态，`blocked` 与 `reason` 指明整板试验受阻情况 |
| `schematic.json` | [原理图多窗试验](prototype.md)中的实测转矩、跟踪、各相误差、门极活动、供电及额定记录。`cases` 收录已测窗口，`missing` 按编号列出缺测原因 |
| `summary.json`、`faults.json` | 成板主工况与故障专项的独立结果。原理图测量不代替成板带载与故障对照 |
| `status.json` | 本次运行状态、错误消息、未完成项目与适用的精度设置 |

`ok` 仅说明对应命令状态。制造检查不通过时，若 `blocked=false`，仍可按现有工程进行成板试验。`blocked=true` 时全部成板试验停止，原理图短测另行判定。详见[收卷边界](submission.md#收卷边界)。

可在反馈的“结构检查”中查看原生违规数、工艺违规区、分裂网络、图板差异与制造状态。“实连/网名”列出各相互连通的焊盘集合，“工艺/规则/序号”列出违规区域。每个输出目录单独解释，多个目录只并列展示。

`structure.json` 的 `evidence.splits`、`evidence.shorts` 和 `evidence.regions` 分别保留实际分裂、短接与工艺问题。`evidence.terminal_cuts` 列出因分裂而失去全部原有功率开关通路的直流端或相端。辅助网络分裂的处理见[实际连接检查](manufacturing.md)。

## 常用命令

完成[交付预览](../README.md)后，运行 `wsl.exe --exec python3 -B kit/tools/feedback.py work/handoff` 可查看实装分组、图板诊断和待核查项。加 `--json` 可获取结构化记录。版面、标注和装配方向请对照实际 SVG 复核。

| 目的 | 需要的输入 |
|---|---|
| 快速查看一轮 | 一次 `pack.py`、`check.py`、`cost.py`、`prototype.py`、`simulate.py` 或 `dev/iterate.py` 产生的目录 |
| 解析反馈 | 加 `--json`，仅在标准输出打印可读作 JSON 的对象 |
| 逐项对比 | 加 `--before` 指向单次输出或一个批量子目录 |
| 保存结果 | 加 `--out` 指向工作区中的报告目录，写入或更新 `feedback.json` 与 `feedback.html` |

~~~powershell
wsl.exe --exec python3 -B kit/tools/feedback.py work/quick
wsl.exe --exec python3 -B kit/tools/feedback.py work/check work/quick --json
wsl.exe --exec python3 -B kit/tools/feedback.py work/run1 --before work/run1/000 --out work/view
wsl.exe --exec python3 -B kit/tools/feedback.py work/new --before work/previous --out work/comparison --json
~~~

传入多个目录时按参数顺序处理。批量试算根目录会依照 `status.json` 的 `variants` 顺序展开。只需部分结果时，可以直接传入 `work/run1/000`、`work/run1/001` 等子目录。若批次中断，可直接读取已完成的子目录。检查和测量命令见[工具包说明](../README.md)。

某个变体未完成时，仍可读取同批其他变体。未完成工况组不能用于完整对照。请先核对 `status.json`。

- `missing` 标记缺测窗口、供电引脚、测流通道或换流配对，`group_missing` 标出未完成的整组计算。`fixtures` 列出已保存的专项，`partial` 列出已测窗口编号。若 `electrical_complete=true`，反馈工具读取 `summary.json`，保留主工况数据并标出换流校准缺口。正式判卷若因工具异常缺少无法由本次证据判定的必需记录，保留诊断和原因，不以部分读数给出排名分。
- M01、M04、M04B 未全部完成时，`status.json` 的 `signals` 保留实测负载窗和已完成冷热配对的温升读数。M07 若只缺换向窗口，`pair` 保留正常对照与过流事件的配对结果。
- SCHEMATIC 的逐窗记录在 `schematic/measurements/`，缺测时另有 `schematic/review.json`。正反向独立显示。即使两向均缺测，仍可读取 `schematic/delivery.json` 中已完成的图纸检查。成板主工况的逐窗记录在 `measurements/`。
- 若 `thermal_limits` 指向 `thermal_limits.json`，可在“运行日志/热场/记录编号或组名”查看相应的[稳态热记录](thermal.md#稳态温度如何产生)。`lower_bound_C` 是温度下界，不能当作实际温度。

## 多工况并列查看

`feedback.py` 支持同时读取多个已完成的输出目录。下例中 `work/a` 与 `work/b` 是任意两组公开试算的输出目录。

~~~powershell
wsl.exe --exec python3 -B kit/tools/feedback.py work/a work/b --out work/conditions
~~~

`work/conditions/feedback.html` 的“逐窗对照”按目录和窗口列出转速、指令与实测平均转矩、板损、折算板损、有效带载比例、换流修正、转矩偏差与波动、采样及用值误差和最差相热漂。点击窗口切换记录和波形，点击摘要卡定位来源。不同工况只并列展示，`--before` 仅适用于同一工况。

批量工具每次选择一个工况组，或用 `--test` 指定[公开索引](../cases/public/index.csv)中的一条初温电气记录。单条试算没有冷热对照、整组判定或合并波形。

### 同类读数

命令行及 JSON 的 `runs[].repeated` 在同一目录内汇总可比较的重复观测。每项给出读数名 `label`、条数 `count`、算术平均值 `mean`、最差值 `worst` 和来源 `record`。按来源名查看 `records` 及该次的 `issues`。有效带载比例、堵转服务和同面最近针距取最低值，其余各项取绝对值后统计，最高值为最差值。

| 读数 | 重复观测单位 |
| --- | --- |
| 堵转服务、热态板损 `hot_loss_W`、测点与 PCB 热点的绝对温差、测点回读误差 `temp_error_C` | 堵转按角度核对。测点回读误差含各角的初温和热态窗口，热点对照只看各角的预热场 |
| 首毫秒、上升段误差积分与五峰冲量相对误差 | 前两项分别统计冷热两次测量，冲量误差按各峰统计 |
| 过零时差 | 初温与热态实测过零相对指令过零的时差，摘要按绝对值统计，原始记录保留符号 |
| 静态偏差、用值误差、最差相热漂 | `bias_abs_A`、`use_p99_A` 按当前堵转或旋转组查看。`bias_abs_A_phase` 标明逐窗静态偏差绝对值最大的相别。`worst_drift_A` 对每个有效冷热配对先取三相中变化绝对值最大的一相，`phase` 标出最差配对的相别 |
| 转矩偏差比和波动比 | 双向能效族的各稳态窗口 |
| 驱动损耗 `drive_loss_W`、回馈损耗 `return_loss_W` | 按方向统计初温、热态的同窗实测板损。折算板损 `equivalent_loss_W` 另列 |
| 净回馈比例 `net_return_ratio` | M04、M04B 按回馈窗口统计，初温和热态均计入，较低者为较差表现 |
| 逐窗换流过冲和被动侧栅极抬升 | 同一相别、主动侧、温度下分别取最差过冲和关断侧栅压占阈值的最大比例。`ref` 指出各自对应器件 |
| 同一开关位置的两温对照 | 按相别和主动侧分组，分别列出过冲和被动侧栅压比值的最差读数与对应记录，见[换流试验](switching.md#激励和有效性) |
| 高频偏差、相对压降、测量供电阶跃偏差、共模回稳与带载误差 | 驱动电源、测量电源及测流通道分类统计 |
| 停门延时与残余能量 | 单路撤销、卡高、短路分别统计。短路另列实际发生越阈的各相从越阈到停门的时间，故障抽测不汇总 |
| 同面最近针距 | 每枚有同面邻针的探针取与最近邻针的中心距，按针统计 |

未完成目录、初温单条和原理图试算不生成整组统计。数值缺失或同类读数少于两条时省略相应统计。读数包含实测未通过的记录。均值与极值都仅描述本次公开试算，不能据此推定其他工况通过或换算[正式成绩](measurement.md#计分与记录)。

### 转矩与温升

- M01 在“堵转/记录编号”中并列给出测点本体温度 `sensor_C`、电路反馈 `temperature_feedback_C`、回读平均绝对误差 `temp_error_C` 和 PCB 热点温度 `board_peak_C`。热态电气记录的热点取自该堵转角的预热场。`hotspot_gap_C` 是同一温场中热点与测点本体的绝对温差。回读是否有效看 `temp_valid`，温场是否有效看 `field_valid`，详见[测温与测流](thermal.md#测温和测流如何对照)。
- M02 的“冲击热态复测”对应 `case.hot_seed`，给出本板热历程预演中温升占用最高的时刻、该时刻的温场峰值、热限与截断状态。“冲击前沿/初温”和“冲击前沿/热态”中的 `first_ms_Nms` 和 `rise_Nms` 分别为首毫秒与整个上升段的转矩绝对误差积分，后者包含前者。
- “重复冲击/序号”中的 `rise_Nms`、`flat_Nms` 分别为该峰上升段和平台的有效增量冲量。`impulse_Nms` 为两段之和，`target_Nms` 取自 `case.cold.target_Nms`，`impulse_error_ratio` 为有效冲量与目标之比减一的绝对值。五峰逐次显示，不用平均误差代替单峰误差。`base_progress`、`base_served`、`base_thermal_cutout` 分别记录峰前基载服务、实际供给时间占比与热中断。峰值另列 `mean_hot_weight`、`served`、`simulated_s` 和 `thermal_cutout`，分别表示热态插值平均权重、已服务时段比例、实际仿真时长与热中断。
- M04 和 M04B 各方向的稳态窗口使用逐拍平均电磁转矩。与指令的平均偏差绝对值为 `torque_bias_Nm`，总体标准差为 `torque_ripple_Nm`。两者各除以指令转矩绝对值，得到 `torque_bias_ratio` 和 `torque_ripple_ratio`。逐窗表显示百分数，记录明细、JSON 和差值保留原始比值。停机与失读拍保留。波形的时间范围比稳态统计区间长，不能据此推断机械端振动或单拍内的变化。
- M01、M04、M04B、M10 的 `work_ratio` 是实测平均转矩与指令转矩之比，`enable_fraction` 是有效带载拍占比。`work_coverage`、`enable_coverage` 分别表示出力匹配度和有效拍覆盖度。`direction_ok`、`available`、`bridge_edges` 记录方向、额定与母线可用状态和实际桥臂开关沿数。`load_coverage` 是该窗的自测带载诊断，`coverage_limits` 列出本窗相关观测。`coverage` 单独描述稳定服务。[测流和测温](measurement.md#带载测量和热漂)按各工况的实际转矩比、有效带载拍、方向、额定、温场和相应通道的有效性核查。
- M01、M04、M04B 的 `equivalent_loss_W` 是同一出力基准下的板损。转矩比为正时，将 `loss_W` 除以不大于 1 的转矩比的平方。转矩比非正时留空。热场继续使用实际发热量。`field_valid` 指示该窗使用的温场是否在适用范围内，超出范围的读数仅供诊断。
- M04、M04B 回馈记录在 `feedback.json` 的 `runs[].records[记录编号]` 中列出电机端能量 `motor_J`、电源端毛回流量 `gross_return_J`、板内储能变化 `stored_J`、超限回流 `over_return_J`、控制端能量 `control_J` 与净回收量 `returned_J`，单位 J。净回馈比例 `net_return_ratio` 对照同一窗的净回收量和电机端净发电量。电机未发电时记零，缺测时不填。即使有能量回收，也须核对带载、额定和温升条件才能判断[持续回馈](measurement.md#持续带载与净回馈)。
- M01 各角度、M04 和 M04B 各方向均有独立的“负载热余量/记录编号”，初温与热态共用同一负载的记录。单条初温试算没有该负载的完整热记录。
- M01 各角度的“反向接触/记录编号”对应热态 `case.signals[].alternate_contact`。[第二种接触状态](thermal.md#堵转时的两种冷板接触状态)沿用该角热态发热，另列 `contact`、`contact_mm2`、`sink_W_K`、`used`、`ref` 和 `temperature_C`。通过 `board_peak` 和 `board_C` 核对板材热点坐标和温度。两种接触状态都取得读数时，“堵转/记录编号”中的 `worst_contact_used` 和 `worst_contact_record` 给出较高的温升占用率及其来源。两种状态同时影响堵转散热和持续带载。原始电气与测温结果仍查原记录。
- M01、M02、M04、M04B、M07、M08 的“热余量”记录来自组内 `case.thermal_margin`。按器件或板材各自的温限，以冷板温度为起点，`used` 为可用温升的最高占用比，允许大于 1。`ref` 与 `stage` 标出对应器件或 PCB 及出现阶段。`temperature_C`、`limit_C`、`sink_C` 分别是该处温度、温限和冷板温度。`remaining_K` 为该处温限减温度，可为负。该处与全板最高温度所在位置可能不同。比较前后两次结果时，应核对位号和阶段是否改变。

### 板级专项

以下记录可从单项试验或 BOARD 组合试验读取。M00 以外的 M 系列试算还会带上本次 EDGE 校准。数值为空时需区分不适用、未发生对应事件与技术缺测。单次记录不随对比目录改变。

| 记录 | 读数和口径 |
|---|---|
| `edge/相/主动侧/温度` | `drivers` 保留两侧驱动的供电和阻抗。行内 `dc_V`、`hb_V`、`gate_V`、`rout_ohm`、`uvlo_V` 来自主动侧。`pre_second_A` 是原始主窗预载。另行配对时，`initial_base_pre_second_A` 是原对照预载，`loss_first_off_ns` 是配对首关断时刻，`loss_pre_second_A` 与 `base_pre_second_A` 是配对电流。核对 `loss_valid`、`loss_issue` 和 `missing` 区分主窗和校准状态 |
| `edge/相/主动侧/温度/位号` | `peak_vds_V` 是漏源峰值，`overshoot_V` 是高出夹具母线 `bus_V` 的部分，最低为零。`passive_gate_ratio` 是被动侧正栅压峰值与阈值的比值。上级窗口中的 `window_overshoot_V`、`window_passive_gate_ratio` 是相应的最大读数，`overshoot_ref`、`passive_gate_ref` 标明对应位号 |
| `rails/supply/位号` | `hf_deviation_V` 是高频最高、最低电压相对 `dc_V` 的最大绝对偏差。`driver_drop_ratio` 是驱动引脚的非负高频跌落 `hf_drop_V` 与 `dc_V` 的比值。`sense_deviation_ratio` 是测量引脚的阶跃峰值偏差 `peak_deviation_V` 与 `dc_V` 的比值。直流供电失效时不作除法。高侧供电记录见 `hb_V`、`hb_min_V`、`hb_max_V` 和 `hb_peak_V` |
| `rails/channels/相` | `cm_settle_us` 是共模扰动后的测流恢复用时，`dynamic_A` 是带载绝对误差 P95。供电引脚的回稳时间另列。核对 `excited`、`clipped` 和 `passed` 判断激发、削顶和通过状态。 |
| `faults/fixture` | 该次试验的供电、初温、相位、转速、负载、器差和事件条件。每条故障记录可另查事件偏移和实际观察时长 `offset_us`、`observation_us`，短路返回端 `return_port` 或撤销的使能 `stop_channel` |
| `faults/故障编号` | `target` 标明注入对象。卡高的 `linked_stops` 列出可达停止通道，`stop_channel` 为实际撤销通道，`offset_us` 为注入偏移。`gate_stop_us` 从事件注入时刻算起。短路试验的 `crossing_us` 为板端总电流越阈时刻相对注入的时间，`trip_to_off_us` 为越阈至关断延迟。未越阈时后两项留空。`short_peak_A` 为外部短路支路峰值，与总电流口径不同。`residual_J` 为残余注能，短路的 `energy_valid` 标示注能有效性。正常对照须另行通过。附加位号可查看各开关的应力。 |
| `针床余量` | 在 `testability.json` 的 `robustness` 中，`probe_total` 为需探针的项目数，`probe_retained` 为其中能经受任意一针失联的项目数。正常未覆盖项仍在前者中。没有需探针的项目时不显示该比例。`total`、`retained`、`retention` 保留含全直接接触项目的总数、保留数和比例。`clearance` 是同面针距余量 |
| `失联/类别/网名/序号`、`针距/针号` | 前者的 `ends` 列每端的对插件与已选针，`probe_required` 指示本项是否需探针，`retained` 标出是否保留。未保留时查未覆盖端 `uncovered_ends` 和单针接触的针号 `single_probes`。后者列面别、坐标、最近同面针号及距离。针号从 0 起，对应 `contacts` 的下标。详见[针床试验](production.md#单针失联与针距余量) |
| `testability` | [基准覆盖](production.md#覆盖范围)看关键网络、基准开路和异网短接三类的已覆盖数与总数。`expanded_accessible`、`expanded_total` 仅统计全板已覆盖和有效截面数。`expanded_coverage` 逐网包含所有需要基准开路检查的网络，整网没有有效扩展截面时取该网的 `baseline_accessible`。没有基准开路项目时看关键网络可达率 |
| `截面 网名`、`截面 网名@区域百分数` | 前者列出该网的截面总数、可达数、有效截面覆盖率及 `baseline_accessible`。后者列出实际切断位置、未选原因和两端可达性。无有效截面时，反馈指出该网基准开路是否可查 |
| `关键类别/类别名` | `critical_groups` 中驱动、测流、保护分别对应 `drive`、`sense`、`protection`，`nets` 给出逐网覆盖，`coverage` 为该类平均覆盖。`testability.critical_coverage` 取最弱类别。它与基准覆盖、扩展开路按网覆盖及需探针项目的失联保留情况共同用于评价[量产可测性](production.md)。 |
| `分支 网名@序号` | `center_mm`、`radius_mm` 和 `other_mm` 定位分支开路的圆心、半径和另一端。`ends` 列出切断后两端的可达情况。`testability` 另列 `branch_total`、`branch_accessible` 与 `branch_gaps` |

反馈中的 `issues[].critical_reasons` 列出已观测危险的原因。命令行和页面优先列出这类问题，点击“查看危险记录”定位到相应窗口。未通过、缺测与危险分开记录。未发现危险不代表已经覆盖其余试验。

供电记录有 `missing` 时，`missing_stage=board` 表示未取得整板波形，`hf` 表示仅该引脚的局部高频试验缺测。后者仍显示已测的直流、阶跃与高侧电压。逐行 `passed=null` 表示未确定，`passed=false` 可与局部缺测并存，例如已测的高侧电压超限。EDGE 只依赖相关驱动的 `dc_V` 和 `hb_V`，不要求该引脚的高频保持测量完成。故障专项有 `missing` 的行则按[故障记录](faults.md#三类故障的关断表现)解释。

完成电气试算后，逐窗的 `raw_loss_W` 为修正前的板损，`switching_W` 为配对差额折算的平均修正功率，`loss_W` 已含修正。逐管分配在 `switch_heat_W`，计量段的累计修正量在 `switching_J`。功率管的 `fet_heat_W` 分列[导通与其余发热](thermal.md#稳态温度如何产生)。对应的板损图可同时读到逐拍修正量。原理图与 M00 短测没有配对校准。

EDGE 的 `signed_delta_uJ` 是配对的有符号能量差，`extra_uJ` 是计入修正的正差额。配对无效时，反馈工具将该修正量留空，避免将未校准误读为零损耗。`calibrated_pairs` 统计两档温度下配对预载均有效的相别与主动侧组合数，`uncalibrated_pairs` 列出未完成校准的组合，其中未取得有效配对读数的组合另列在 `unresolved_pairs`。`calibration_coverage` 是当前有效组数占六组的比例。运行错误保留原始日志，供使用者判断。校准统计用于核对[换流能量和热源](switching.md#换流损耗如何进入整板温度与能量)的证据是否齐备。

在 `testability` 中，`expanded_gaps` 列出有截面但未覆盖的位置，`expanded_unmeasurable` 列出没有有效截面的网络。点击反馈中的“定位截面”或“定位分支”，也可在明细中选择“截面 网名@区域”或“分支 网名@序号”。`region_pct` 是截面所在区域的名义位置，`at_pct` 是实际采用的位置。`skipped` 列出被跳过的位置和原因，`ends` 列出两端直接可达性、候选数和固定针床选中数。若区域内所有位置受阻，`accessible` 为空。比较同一区域或分支时应同时核对两次实际位置。检查、报价和交付预览目录带有扩展针床记录时也可以直接读取。

## 读数

- 默认输出给出目录、执行状态、原始用时、逐窗观测、同类统计、至多八个摘要读数和前五条异常。`runs[].extremes` 标出来源窗口或任务段。净回馈比例 `net_return_ratio`、自测带载读数 `load_coverage`、跟随比例 `follow`、正常扰动段和尾段的服务 `normal_quality` 与 `normal_tail_quality`、恢复比例 `recovery`、末窗服务 `recovery_end` 和高侧最低电压 `hb_min_V` 取最低值，其他摘要取绝对值最大的记录并保留符号。采样和用值误差 P99 另给出相别。未完成组的极值只覆盖已读窗口。
- “报价”中的 `unit_cny` 为千片生产的单板全成本，`material_cny` 和 `process_cny` 分别为每片材料费和工艺费。`fixture_cny` 已计入工艺费，不能再加一次。`budget_ok` 表示单板全成本是否不超过 `budget_cny`。仅有材料报价时按实际可读取字段显示。
- `completed` 表示目录有成功的执行状态并且读取完成。电路仍可能出现越界、失读和其他异常。反馈程序退出码 0 表示给定记录均已读取，2 表示参数不符、结果缺失、试算失败或尚未完成。查看 `issues` 区分错误和工程观测。没有异常摘要也不能证明设计满足全部要求。
- `scope` 标记试算范围，`records` 按电气记录编号、任务时段、位号或检查项组织。电气记录包含该窗口的指令与实测平均转矩、板损、测量误差和求解耗时。窗口缺测时查看 `运行日志/<窗口名>` 的原因 `reason`。有[求解日志](models.md#求解与记录)时还会显示进度 `pwm` 和耗时 `elapsed_s`。工况组还可能提供热场、任务阶段、正常对照或保护数据。独立检查读取对应的 `edge.json`、`rails.json`、`faults.json`、`testability.json` 及组合结果。
- M01 的三个堵转角与 M04、M04B 的驱动和回馈方向分别配对。每对先核对三相零码是否与初温校准一致，再逐相计算变化。在 `冷热/M01-lock0/U` 这类记录中，`zero_code` 为该相两次共用的校准码，`drift_A` 等于 `hot_bias_A` 减去 `cold_bias_A`。同表列出两次采样和用值绝对误差 P99。三相零码不匹配时不计算热漂。预热温场越限时，热态偏差与冷热变化只供诊断。仅测温反馈无效不会使独立的测流漂移读数失效。
- M05、M07 的“保护对照/类型”分开记录正常扰动段和带载尾段。平均服务见 `normal_quality`、`normal_tail_quality`，每拍是否均有效见 `normal_valid`、`normal_tail_valid`，拍首 FAULT_N 最低电压见 `normal_fault_min_V`、`normal_tail_fault_min_V`。两段分别核对，正常对照结果见 `normal_pass`。
- 异常记录含注入、阈值穿越、关断、上报、复位、重新使能和首次恢复的时间。整段无门极活动时 `stop_s` 为空，`last_active_s` 取注入时刻。波形事件按钮定位到对应拍，精确时刻以记录的秒值为准。`recovery_end` 为重新使能后记录最后 100 拍的平均服务，须达到 90%。`recovery` 为连续 100 拍的最佳平均服务，`recovery_delay_s` 为重新使能到首个达标窗口起点的时间，零表示首窗达标。若始终未达标，延时留空，末窗保留实测值。另可读残余能量 `residual_J`、峰值电流 `peak_A` 和电流平方积分 `i2t_A2s`。
- “保护对照/类型”中的 `reported`、`physical_ok` 分别核对故障报告和物理关断条件，`energy_valid` 标示注能有效性。`passed` 为整对保护的合格状态，另用于[性价比](costing.md#完全成本与性价比)。`protection_span_s` 为注入持续时间。欠压比较 `latency_s`（板端越阈后非负关断延时）和 `residual_J`（残余注能），过流比较 `suppression_s`（注入至最后停门的时长）和 `excess_motor_J`（相对正常对照多出的正向注能）。`excess_current_As` 为多出的相电流冲量。仅成对试算才有完整对照，详见[保护计量](measurement.md#保护误停与恢复)。
- M07 在“换向”和“热换向”中分别给出平均绝对误差与平台转矩幅值之比 `mae_ratio`、参考误差 `reference_error`、相邻拍线性插值的过零偏差 `zero_lag_s` 和逐相用值误差 `late_p95_A`。过零偏差为正时表示滞后，为负表示提前，缺失表示没有检测到有效过零。[冷热换向](measurement.md#m07-冷热换向)取两次中较差的表现。两条换向电气记录的 `brake_bias_A` 保留制动平台三相中绝对值最大的有符号平均偏置，`brake_bias_A_phase` 标明相别。换向窗口缺测时，“保护对照/overcurrent”仍显示 `status.json` 的 `pair` 中已完成的过流配对读数。
- M08 各段的 `relative` 和 `reference_error` 均从 `follow_begin` 拍统计到 `end` 之前，使用相同归一化转矩 `norm_Nm`。`mae_Nm` 是这段跟随窗口的平均绝对转矩误差。仅整条记录的第 0 拍不计入跟随误差，能量与峰值仍包含该拍。`availability` 表示有效比例。`follow` 的口径见[分段读数](measurement.md#m08-分段读数)。
- `任务/limited` 与 `任务/limited2` 的 `allowed_J` 是外部允许接收与指令可回收的能量约束下可返回的能量。`returned_J` 是实际有效回收量，`return_gap_ratio` 是非负相对缺口。`任务/refuse` 与 `任务/refuse2` 观察 `tail_reverse_A` 和母线峰值，不计算相对回收缺口。拒收时按含入口三拍的事件峰值评价，稳定段倒灌电流达到或超过 0.50 A 时，反馈标出“拒收倒灌超限”。该次拒收和重复作业均失效。四段均列出 `braking_ok`、`rated_ok`、`thermal_ok`，分别对应有效制动、额定范围和温限。
- 限收和拒收的 `bus_peak_V` 表示稳定段峰值，`event_peak_V` 从 `event_begin` 拍起包含入口三拍。“任务/whole”的 `outside_event_peak_V` 覆盖四个事件以外的时段，电气记录的 `full_bus_peak_V` 覆盖整个连续任务，均按 [64 V 上限](measurement.md#m08-连续任务)检查。重叠窗口内的越界警报按全程峰值合并显示。电气记录中的 `full_bus_peak_cycle`、`bus_delivered_cycle` 和 `bus_return_cycle` 分别给出母线峰值、主电源最大逐拍供出和回收电流首次出现的拍号。
- M08 的“重复作业”读取 [`case.repeated`](thermal.md#重复作业的平均热负荷)。查 `period_s`、`cycle_s`、`base_s` 和 `blocks` 可核对 250 ms 周期的热源时长。平均热场的最不利节点见 `ref`、`temperature_C`、`used`，持续功率占用率最高的器件见 `power_ref`、`power_ratio`。热态承重读数见 `load_coverage`，两次拒收合计制动能量和全任务储能变化见 `braking_J`、`storage_J`。
- “持续耗散/位号”对应 `case.repeated.parts`。按位号对照分块能量 `cycle_J`、脉冲耗能 `pulse_J`、间隔承重功率 `base_W`、周期平均功率 `mean_W` 和持续额定 `limit_W`。能量单位为 J，功率单位为 W。
- M10 的 `startup_A`、`startup_C`、`startup_bus_peak_V` 分别记录峰值电流、输入电荷和母线峰值。另列禁能期的 `false_start_s`、`standby_W` 和使能后的 `load_coverage`。
- 原理图试算带有 `prototype` 和 `notice` 标记，按相列出误差，损耗为估算值。该模式不提供成板报价，也不与布线后的结果比较。板级组合检查需同时保留 `board.json` 及四个分项文件。换流记录名依次标明相、主动侧、温度和器件位号。故障记录按工况编号和器件位号展开，测量表可单独选择对应记录。
- `delta` 为当前值减基准值。只比较同一套工具生成的同范围、同网格标识和精度设置下相同记录名中的同名数值。电气试算还要求全部窗口编号、拍数和换流校准范围一致。故障对象、注入偏移、撤销通道或短路返回端不同时跳过故障专项差值。针位的面别、坐标或网络改变时，跳过该针的距离比较。摘要中的差值取当前极值所在记录与基准同名记录之差。两次极值可能来自不同记录。需要检查两边的工况、位号和工程含义是否仍然可比。时间以文件字段所示单位为准，`_s` 为秒，`_us` 为微秒。
- 对有 `signals.csv` 的整组试算，可以直接在电脑上打开 `feedback.html`。选择目录与电气记录，切换转矩、母线电压、主电源电流、相电流、采样误差、用值误差、损耗、故障信号或门极活动曲线。采样误差为回读电流减去孔径平均真值，用值误差为控制器用值减去使用时刻真值。曲线覆盖完整记录，P99 只统计测量窗。悬停或在图内按左右方向键逐拍读数。时间轴从使能起算，按拍起点标记。与基准记录的时间网格也一致时，图中用虚线显示基准。若有事件，可点击跳到首次观测到的对应拍。保护期间的故障信号和无效样本可能是预期行为，具体时刻以保护记录为准。最后一拍没有下一拍可供回读，曲线保留源文件实际行数。恢复统计使用完整的逐拍转矩，包含最后一拍。回读曲线少一行，直接平均曲线最后 100 行会将统计窗口提前一拍。
- 如果有局部夹具的波形文件，页面还会提供 `rails.csv` 的供电、高侧 HB−HS 和电流回读（µs）、各引脚 `rails-hf-<序号>.csv` 的高频供电（ns）和 `edge.csv` 的换流波形（ns）。各份高频波形按自身的时间轴显示。换流图只显示第二次开关附近的插值窗口，按钮定位该窗口的最高漏源电压。完整峰值和越限判断以 `edge.json` 为准。选择记录时请核对温度、位号和时间单位。
- `feedback.json` 不重复整份波形。原始测量及完整条件仍以各目录的源文件和[测量规范](measurement.md)为准。反馈输出留在 `answer/` 外，无需提交。
