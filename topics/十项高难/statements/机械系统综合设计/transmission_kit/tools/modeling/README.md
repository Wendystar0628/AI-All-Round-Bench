# 通用参数化机械建模

模块路径为 `transmission_kit.tools.modeling`。使用题面指定的 CAD Python 环境，作答根目录须在模块搜索路径中。依赖已装的 CadQuery、OCP、NumPy 和包内源码，可离线使用。

长度用 mm，角度用度。轴向为 +X，角度从 +Y 向 +Z 为正。几何函数返回 CadQuery 形状，支持继续布尔加工或变换。`Catalog` 读取题给接口和标准件表，返回装配登记数据。工具不选型、不组合机构、不检验承载或装配。

## 直齿渐开线

- `involute_gear(module, teeth, width, *, bore_radius=0, **options)` 生成外齿轮坯，可选同轴孔。
- `internal_gear(module, teeth, width, *, outer_radius, **options)` 生成内齿圈坯，需给出外半径。

共用选项如下。

| 参数 | 默认值 | 含义 |
|---|---:|---|
| `x0` | 0 | 起始端面，另一端为 `x0 + width` |
| `phase_deg` | 0 | 一个**材料齿**的中心方位，内外齿轮同义 |
| `pressure_deg` | 20 | 分度圆压力角 |
| `backlash_mm` | 0 | 一对齿轮的名义分度圆切向侧隙，各轮按该值的一半减薄 |
| `shift` | 0 | 本库正向定义为增厚材料齿，内外轮都按此符号输入 |
| `addendum` | 1 | 零变位齿顶高系数 |
| `dedendum` | 1.25 | 零变位齿根高系数 |

分度圆半径为 `module * teeth / 2`。齿顶高为 `module * (addendum + shift)`，齿根高为 `module * (dedendum - shift)`。分度圆材料齿厚为 `module * (π/2 + 2*shift*tan(压力角)) - backlash_mm/2`。正向变位在内齿圈上会使齿顶向内伸长。名义侧隙参数不保证任意中心距、变位组合和相位下的实际侧隙。

渐开线按展角采样后做平面样条插值。齿顶和齿根为同心圆弧。外齿根低于渐开线起点时用径向线接至齿根，未模拟刀具生成的根部过渡。内齿顶不得低于基圆。只生成等截面直齿，不判断根切、干涉、接触连续性或强度。可自行加工或另行建模。

## 直边花键

`spline_wire(spec, *, internal=False, x=0, phase_deg=None)` 返回 YZ 截面线框。  
`spline_solid(spec, x0, x1, *, internal=False, plain_radius=0, phase_deg=None)` 拉伸该截面。外花键的 `plain_radius` 是孔半径，内花键的该参数是必填的外半径。

`spec` 使用同一组公称参数描述一对配合，包括 `teeth`、`external_root_radius_mm`、`external_tip_radius_mm`、`radial_clearance_mm` 和 `backlash_mm`。外花键以一齿中心定位，内花键以一槽中心定位。未传相位时依次读取 `first_tooth_deg`、`first_space_deg`，均未给出时为零。

## 轴向加工

`revolved_profile(points_xr, *, center_yz=(0, 0))` 将一圈有序的 `(x, 半径)` 截面点连成封闭折线并绕平行 X 轴的指定中心线回转。半径非负，首尾自动闭合。

`axial_holes(part, x0, x1, radius, centers_yz)` 按 `(y, z)` 坐标列表一次切出平行 X 轴的等径光孔。

下表各函数均接受可选关键字 `center_yz=(0, 0)`，加工区间由 `x0 < x1` 给定。半径参数均为实际半径。

| 函数 | 操作 |
|---|---|
| `annulus(x0, x1, inner_radius, outer_radius)` | 生成圆环，内半径为零时生成圆柱 |
| `bearing_seat(part, x0, x1, radius)` | 镗圆柱座孔，轴肩取决于原始坯件和切削区间 |
| `seal_groove(part, x0, x1, inner_radius, outer_radius)` | 切去指定半径范围的矩形截面圆环 |
| `retaining_ring_groove(part, x0, x1, inner_radius, outer_radius)` | 与上项共用矩形切槽操作，槽口和槽深由切除范围决定 |
| `bolt_circle(part, x0, x1, pitch_radius, hole_radius, count, *, phase_deg=0)` | 沿指定分布圆均布轴向光孔 |

`save_step(part, path)` 将单个有效实体写入 STEP，父目录应已存在。布尔运算后请自行检查特征是否切到目标区域。

## 标准件安装索引

`Catalog(kit=None)` 默认读取随包的 `library/library.json` 与 `interface/interface.json`，也可指定 `transmission_kit` 根目录。下列方法返回普通字典，将各自的 `parts`、`joints` 及存在时的 `features.rims` **分别追加**到装配文件的同名数组。`name` 是新标准件名称，衍生编号中的 `name` 同步替换。实例引用、整机坐标和位姿矩阵沿用[装配文件格式](../../spec/assembly_format.md)。

| 方法 | 输入与登记内容 |
|---|---|
| `seal_mount(name, standard, pose, host, mate, *, angle_deg=0, floor_end=0)` | 指定密封件编号、位姿、槽或座孔宿主及对件。按目录尺寸登记两条 `seat`，编号为 `name.host`、`name.mate`。支持活塞密封、旋转密封、油封和 O 形圈。`angle_deg` 为局部定位角。O 形圈的 `floor_end` 取 0 或 1，分别以局部 X 小端或大端为槽底 |
| `screw_group(name, standard, poses, clamped, tapped, hint, *, thread_x_mm)` | 指定同一编号的至少两颗螺钉的位姿、受夹件、旋合件、贴合面定位点及旋合区内螺钉局部 X 坐标。按矩阵次序登记 `name#n`、`name.thread.n` 和整组的 `name.fixed`，序号从 1 开始 |
| `stator_mount(name, housing, screw, head_x_mm)` | 指定壳体实例、螺钉编号和钉头承压面整机 X 坐标。按接口表登记定子及整组 `name.screws`，紧固关系为 `name.screws.fixed` |
| `rotor_mount(name, hub, hub_rim, stops)` | 指定配合件实例、配合齿带编号和轴向止挡实例数组。按接口表登记转子、内齿带 `name.bore` 和连接 `name.spline`。连接定位截面默认在内齿带中部，须处于实际重叠区内 |

以上方法只登记给定的配合。自制件实体及其特征、构件归属、止挡接触、其他关系和装入步骤仍需另列。整组紧固件的路径可用[阵列说明](../../spec/repeat.md)中的 `$install` 展开。每个实例均按实物和路径核验。

## 依赖和许可

- [CadQuery](https://github.com/CadQuery/cadquery) 直接使用环境内的平面构造、阵列、实体运算和 STEP 接口。验证环境为 CadQuery 2.8.0。未复制其安装包。
- [CQ_Gears 的 SpurGear](https://github.com/meadiode/cq_gears/blob/e73874cf17a25447a99b1e7c22a4d5af38560e9c/cq_gears/spur_gear.py) 由 meadiode 编写，Copyright 2021 meadiode@github，采用 [Apache License 2.0](vendor/LICENSE.txt)。`vendor/spur_gear.py` 仅保留单侧渐开线坐标计算，采样改为等展角，去除原有曲面拼接与其他构件功能。`gears.py` 负责转换内外齿参数、生成圆弧及拉伸截面。
- `splines.py` 与本题标准件共用直边花键截面构造。
