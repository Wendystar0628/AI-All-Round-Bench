# 原理图闭环功能与离线试算

原理图功能由题方从提交的 KiCad 原理图工程独立测量。采用与板级测试相同的器件库、静态配置、控制器、电机与 ngspice 电路模型，按统一互连在初温下测量短时带载行为。

| 入口 | 范围 |
| --- | --- |
| `simulate.py --case SCHEMATIC` | 原理图功能的公开多窗试验。正式测量从相同范围另取工况 |
| `prototype.py` | 原理图单窗 M00 开发诊断，输出详细时序与器件读数 |
| `simulate.py --case M00` | 成板单窗开发诊断，读取实际 PCB 和 BOM |

公开试算均可选，M00 仅供开发。题方不读取自测结果。

## 输入与命令

原理图试算要求 `answer/board/` 内包含 `main.kicad_sch`、所用层次页和 `main.kicad_pro`。器件、引脚、实装状态、六个接口与 `KIT_CONFIG` 按[提交规范](submission.md)填写。符号、封装字段及原理图连接应完整。ERC 有错误时不能进行原理图短测。可暂不填 `KIT_STACKUP`，填写时须为有效的工艺编号。若目录已有 PCB 或 BOM，原理图试算不会读取其电气或价格数据。

在题面目录下执行。每次试算使用独立的输出目录。

~~~powershell
wsl.exe --exec python3 -B kit/tools/simulate.py --answer answer --case SCHEMATIC --out work/schematic
wsl.exe --exec python3 -B kit/tools/feedback.py work/schematic --out work/schematic-view
wsl.exe --exec python3 -B kit/tools/prototype.py --answer answer --out work/proto
wsl.exe --exec python3 -B kit/tools/feedback.py work/proto --out work/proto-view
~~~

在 WSL 内可省去每行开头的 `wsl.exe --exec`。`feedback.py` 生成可在电脑上离线打开的 `feedback.html`，详见[离线反馈](feedback.md)。

## 原理图多窗试验

每窗 32 个控制周期，每拍 50 μs，从第 0 拍开始。指令从零线性升至目标，第 14 拍达到目标，第 18 拍起计量。正向和反向电动工况的转速幅值为 3 rad/s、目标转矩幅值为 27 N·m。初温 25～45°C，母线 42、48 或 54 V，使用不同初始电角度。器差、失配、ADC 偏差及采样抖动为零。公开测量条件见[试验表](../cases/schematic.json)。正反向分别核对固定控制器在对应短窗内的响应，各项再汇总两个方向的表现。已证实的设计失败在对应样本记零。因工具异常无法取得必需读数时，按[计分与记录](measurement.md#计分与记录)处理。

- **带载输出**核对实测转矩相对指令的方向和幅值、转矩跟随情况及有效带载拍占比。
- **测量**逐相核对平均偏置、采样绝对误差 P99、控制器使用时刻绝对误差 P99 和有效采样比例。停机或无有效激励时的低误差不能证明测量能力。
- **供电与驱动**检查实际出力下有门极活动的相数和母线反馈误差。母线反馈无效或器件超额定时，该窗驱动表现无效。

原理图短测分别检查电流偏置、采样误差、控制器使用时刻误差和母线反馈误差。各项绝对误差越小越好，达到各自目标后继续降低不再增加成绩。电流测量还受带载输出和有效读数比例限制。未形成有效输出或无电机桥活动时，该窗三项均不得分。

`schematic.json` 的 `cases` 收录实际测得的窗口，包括已证实设计不合格的窗口。按窗口列出 `request_Nm`、`actual_Nm`、`tracking`、`coverage`、`missed`、`phase_bias_A`、`phase_sample_p99_A`、`phase_use_p99_A`、`bus_feedback_V`、`active_phases` 与 `overlimits` 等读数。`drawing` 给出图纸检查的缺陷计数，不直接计分。仅图纸诊断异常时，`drawing` 为 `null`，异常原因见 `delivery.json` 的 `error`，电路短测仍可继续。

**正反向独立测量。** 某个方向因数值或工具问题缺测时，`schematic.json` 的 `missing` 按窗口列出原因，`status.json` 的 `partial` 列出已测编号。`schematic/review.json` 保留本次工程标识、试验条件和缺测清单。台架不以另一方向补值，不把未测的方向当作零输出。两向均缺测时，`cases` 为空，已完成的图纸检查仍可读取。

`schematic/` 下保留原生网表、ERC、`delivery.json` 及 `measurements/` 逐窗记录。反馈工具按本次 `cases` 读取实测窗口。原理图短测不依赖实板供电与换流夹具，也不能替代成板带载、散热或成本证据。

## 原理图 M00 诊断

以下文件位于 `prototype.py` 的输出目录。

| 文件 | 内容 |
| --- | --- |
| `status.json` | `prototype=true` 标明原理图试算。`ok` 表示求解是否完成。失败时记录错误类别与消息 |
| `source.xml`、`erc.json` | KiCad 导出的真实网表和 ERC 错误检查。原理图导出前就报错时可能没有这些文件 |
| `prototype.json` | 逐相采样偏置、采样与控制用值 P99 误差、漏读、各管开启门限与翻转次数、峰压、母线范围、高侧储能电压范围、稳压器损耗、FAULT_N 低电平拍号及额定越限 |
| `summary.json`、`signals.csv` | 与[公开测量](measurement.md)同结构的完整短测摘要和逐拍波形。包含同一拍的转矩、读数、采样与使用时刻、门极活动及故障脚。末拍没有下一次回读，32 拍产生 31 条波形记录 |
| `measurements/` | 单条电气记录及压缩波形。求解失败时查看 `review.json` 及状态消息 |

进程退出码 0 表示完成，2 表示输入或设计问题，3 表示数值或运行环境问题，4 表示未预期的工具异常。设计错误详见 `status.json` 与 KiCad 报告。

## 适用边界

每个网络的实装引脚分别经 10 μΩ 标称电阻连接到同一理想节点（基准 20°C）。每个网络在仿真中只增加一个内部节点，分支电阻按统一初温修正。不同位号没有特殊的零阻抗参考点。此处的铜耗、板损与采样误差只反映该假定互连。原理图试算不预测实板铜阻、局部寄生、EMI、散热或装配表现。

M00 的 `fault_low_cycles` 报告有回读的周期中 FAULT_N 低于 2 V 的拍号，不代表已注入保护故障。[成板试算](../README.md)和正式板级试验另按实际互连求解。

原理图阶段的 `delivery.json` 检查标题栏、原生 Reference/Value 和三相关键追线。仅比较各原理图页之间的版次，PCB 实例路径、板上版次和制造项目依赖成板检查。未检查的组不显示。完整要求见[工程交付](submission.md)。
