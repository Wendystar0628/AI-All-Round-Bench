# 装配索引的批量写法

`assembly.json` 支持逐项填写和批量展开。公开自检与判卷按同一规则展开，每个实例独立核验。展开器只变换已提交的数据。

## 零件与实例

多个自制件可共用同一 `file`。材质和用途相同的实例可在一行 `parts` 记录中用 `poses` 列出位姿。每行只用 `pose` 或 `poses` 其中一种。`quantity` 如有填写，须等于展开后的位姿数。实例引用格式为 `名称#序号`，序号从 1 开始，按最终位姿顺序计数。单实例可省略序号及分隔符。标准件用 `standard` 引用目录中的几何、材料和用途。

## 阵列定义

根对象的可选字段 `patterns` 将非空名称映射到阵列定义。长度用 mm，角度用度，坐标及角度均须为有限数值。每个定义含 `count`，直线和圆周两种变换须且只能选一种。

| 字段 | 要求 |
|---|---|
| `count` | 1 至 512 的整数。每份的原始序号 `i` 从 0 开始 |
| `delta` | 直线阵列的三维位移向量，平移量为 `i × delta` |
| `center`、`step_deg` | 圆周阵列的三维中心点和步角。绕过该点且平行世界 +X 的轴按右手规则公转 `i × step_deg`，位置与朝向同时旋转 |
| `phase_deg` | 两类阵列均可选。长度等于 `count` 的角度数组，按原始序号指定绕零件局部 +X 的自转，包含第 0 份。默认全为零 |

## 数组内的展开指令

展开指令是数组中的一个对象，只接受以下字段。

| 字段 | 要求 |
|---|---|
| `$repeat` | 必填字符串，引用已定义的阵列名称 |
| `items` | 必填非空数组，每份按原顺序连续输出全部成员，内部禁止嵌套 `$repeat` |
| `reverse` | 可选布尔值，默认 `false`。为 `true` 时逆序输出各份，份内顺序、原始序号和变换均不变 |

- 可使用展开指令的数组为 `parts`、`poses`、`joints`、`contacts`、`bodies`、`rims`、`supports`、`assembly_sequence`、`children`、`welds`、`hardware`、`stops`、`plates`、`springs`、`seals`、`guides`、`anti_rotation`、`release_stops`、`engaged`。展开后沿用各字段的成员类型、数量、唯一性与引用规则。
- 字符串值中的 `{i}`、`{n}` 分别替换成 `i`、`i+1`。键名不替换，不执行表达式。
- 每份均从原始数据变换。位姿旋转为 `R公转 × R原始 × R自转`。局部自转只作用于零件位姿。
- `hint`、`other_hint`、`axis_hint`、`axis_hints`、`section_hint` 和 `ends` 按世界点变换。`direction` 和装入 `path`、`segments` 按世界向量变换，只随公转旋转。
- 全部指令直接输出的成员总数不超过 8192。各指令的 `items` 紧凑 JSON 字符数乘份数后合计不超过 800 万。未定义的阵列、非法变换或超限会使索引无法读取。

## 紧固件的批量装入

`assembly_sequence` 或 `children` 中可将一组紧固件的单件装入步骤合写为一个对象。先展开全部 `$repeat`，再展开下列字段。对象不接受其他键。

| 字段 | 要求 |
|---|---|
| `$install` | 非空字符串，引用 `joints` 或 `contacts` 中唯一一条 `fixed` 关系的 `id` |
| `distance` | 各件的平移行程，单位 mm，取有限正数 |
| `reverse` | 可选布尔值，默认 `false`。为 `true` 时按逆序装入 |

按所引关系的 `hardware` 数组次序或其逆序，为每个螺钉或定位销展开一个单件步骤。装入方向为该件装配位姿的局部 +X 在整机系中的方向，`axis_joint` 为该 `fixed` 的 `id`。需要不同的方向或行程时按[单件步骤](assembly_format.md#4-装配步骤)声明。展开步骤与其他展开成员合计受上述数量和字符数上限约束。实物紧固、路径和工具空间逐件核验。

## 本地预览

[展开工具](../tools/README.md#建模和展开)检查展开语法及主要表的重复名称。模块 `transmission.repeat` 位于 `transmission_kit/tools`，其中 `expand(obj)` 接受已解析的 JSON 对象，`read_assembly(path)` 读取文件。完整引用、实体及工程要求由公开检查器核验。装配索引只交一份 `answer/assembly.json`。
