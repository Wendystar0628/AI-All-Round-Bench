# 变速器公开工具

从作答根目录运行。下文 `python` 指题面指定的 CAD Python。尖括号标记参数值，方括号标记可选项。缓存、报告和预览图保存在 `scratch/`，提交物放在 `answer/`。工具按自身位置读取题包。各命令可用 `--help` 查看参数。

## 建模和展开

[参数化建模库](modeling/README.md)提供几何操作和 STEP 导出。装配文件支持[批量实例与关系](../spec/repeat.md)和[规则油段的实体引用](../spec/oil_short.md)。检查与绘图会自动展开原文件。单独展开时默认写入标准输出，`--out` 指定的文件必须尚未存在，且位于答卷目录外。

`python -IB transmission_kit/tools/transmission/repeat.py answer/assembly.json [--out <JSON路径>]`

## 草案载荷自检

`python -IB transmission_kit/tools/quick_load.py <草案JSON路径> [--out <报告JSON路径>]`

[输入字段和估算范围](quick_load.md)。无需 STEP。报告分别给出传递扭矩绝对值与所需最低静容量，不测量片组的实际容量。结果仅适用于给定草案，不能代替实装、几何、额定承载、耐久和运动验收。

## 实体检查

`python -IB transmission_kit/tools/check.py answer [-m <模块>] [筛选选项] [--progress] [-o <JSON路径>]`

`-m` 选择物理模块，自动包含依赖。可重复使用。按范围选查可用 `--state`、`--element`、`--circuit`、`--joint`、`--member`、`--step`、`--pair A B`，按检查组筛选用 `--group`。这些选项可能只筛选报告，并不保证缩短运行时间。`--failures-only` 缩减明细，`--progress` 将各阶段耗时写至标准错误。

报告的 `scope` 描述检查范围，`ok` 只对该范围有效。`checks` 给出逐项测量，`outcomes` 区分通过、失败、证据缺失、未确认和工具错误。退出码 0 表示检查范围通过，1 表示未通过或无匹配证据，2 表示参数或运行错误。

- `--state` 的范围包含与该挡相关的交接检查。单挡速比的结果见 `states` 中该挡的 `ratio_ok`，还须结合实装路径、指令和运动解核验。交接未通过时，不能单凭范围总结果判定该挡速比失效。
- `edges` 下各相邻挡的 `directions.up` 和 `directions.down` 分别记录升、降挡过程。`passed` 为通过，`failed` 为实测未通过，`pending` 为缺少测量。具体阶段见 `stages`。
- `losses` 按挡记录半载及全载损失。全机报告另列 `endurance.spectra` 和 `spectra_ok`。
- 全机通过基础检查后，`performance` 可列出各挡速比、两档载荷的损失、片组实测几何量及交接惯量。缺少证据时标明 `pending` 与原因。判据见[试验与优化指标](../spec/endurance.md)。

## 工程视图

`python -IB transmission_kit/tools/view.py answer/assembly.json [视图选项] (-o <PNG路径> | --batch <JSON路径>) [--data <JSON路径>]`

`--section` 绘制平面截面，`--cut` 绘制剖切后的三维视图。相机 `iso` 和 `rear` 为前后斜视。`x y z` 分别从 +X、−Y、+Z 侧观察，`nx ny nz` 从相反一侧观察。指定 `--state` 后可用 `--angle` 表示驱动轴转角增量，单位为度。`--data` 另存图中数据与提示，多张图可用 `--batch` 共享一次装配加载。
