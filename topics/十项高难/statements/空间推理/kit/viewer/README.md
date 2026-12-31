# 查看自己的装配

从 [题包根目录](../task.md) 运行。内置 Windows x64 Python 3.12、NumPy、Manifold3D、Pillow 和离线三维库，默认不安装依赖，不开服务，不需要网络。浏览器需支持 WebGL 2 和 DecompressionStream。

## 回放

在本题目录导出回放，用本机浏览器打开 `out/replay.html`。

```powershell
.\viewer\view.exe .\answer\model.jsonl --html .\out\replay.html
```

默认导出全部公开操作。只看操作一时，可在命令末尾加 `--route operation_1`。`--route` 可重复。HTML 含网格和求解记录，更改模型后须重新导出。预览范围按装入的模型确定。只需提交装置本体，回放中不会自动出现评测环境提供的外来物体。

外来物体的接口见[尺寸与基准](../spec.md)。[工作端的表达](../format.md#与外来物体接触的工作端)说明实料归属和读数位置。[独立量规](../gauge/README.md)供局部几何自查。

| 操作 | 效果 |
|---|---|
| 左键拖动、右键拖动、滚轮 | 旋转、平移、缩放 |
| 单击零件 | 读零件标识和所属刚体，聚焦或临时隐藏 |
| 空格、左右方向键、进度条、倍率 | 播放暂停、前后一个求解步、查看已有历史、调观看速度 |
| 1 至 6 | 选视角 |
| C、剖切深度 | 切换剖切、调整位置 |
| R | 恢复视图和隐藏件 |
| H、Esc | 录屏时隐藏控件，按 H 或 Esc 恢复 |

左上角显示来源、实体数、活动副数和当前帧序号。下方显示三个[输入端口](../inputs.json)的读数。A 对应 `power`（度），B 对应 `port_B`（毫米），C 对应 `port_C`（毫米）。时间轴上的短线标记输入转折点。切换操作从初态重新开始。1 倍速度下每秒播放约 30 个采样间隔。倒拖只查看计算过的状态。

初装有残件也能查看，解析错误、失去传动的支路可以点开诊断。没有实体时明确显示空白原因。低性能设备可在本地 HTML 地址末尾加 `?lite` 省去深度增强。

## 检查器

```powershell
.\viewer\check.exe --help
.\viewer\check.exe .\example\model.jsonl --frame 30 --id dot --distance hub bearing --collision
.\viewer\check.exe .\answer\model.jsonl --route operation_2 --stop 4 --out .\out\pause.json
.\viewer\check.exe .\answer\model.jsonl --route operation_1 --trace --out .\out\trace.json
```

- `basic.load_errors` 列出无法载入的记录，`basic.issues` 报告实体、输入件及从动件的基本问题。基本检查始终使用操作一、默认步长，不加额外限位或回程约束。[双轮示例](../example/model.jsonl)的 `basic.driven` 中应有 `roller`。
- `basic.separated` 列出操作一中能确认两侧实料始终分离的 `mesh` 关系。便于定位问题，试驱和回放保留声明的运动，但这些关系不向下游传递有效动力。列表为空也不能保证每处都已正确接触。
- 顶层 `issues` 列出模型与所选操作的求解问题。默认使用操作一（`operation_1`）。未指定采样点则读取最终状态。负数帧号从末尾倒数，转折点从 0 起。`--step` 设置所选操作的最大角度步长，默认 6°。`--trace` 给出全程外部输入和各局部坐标数组。`--id` 可重复，返回指定采样点世界矩阵。
- `--distance` 给出两个实体的最短距离和交叠体积，搜索上限 3,000 mm。`--collision` 用包围盒与实料布尔运算检查当前采样点的不同运动件，跳过同一刚接组，报告大于 0.012 mm³ 的重叠，最多 40 对。这里只查询指定采样点。
- `--out` 保存 UTF-8 JSON。退出码 0 表示没有基本、连接或求解诊断，1 表示已生成结果但有诊断，2 表示命令或读写失败。碰撞结果请另行查看。自查只针对装入的模型，不能确认装配与图册是否吻合。退出码不代表正式得分。
- [图册](../atlas/index.html)可单独离线打开。第 31 至 37 组按先后排列，第 38 至 40 组按列对照。点击主图可在新标签页打开原图。

## 可选的批量试算

随题读取器的 Python 接口也可以从自己的离线分析程序调用。下例从题包根目录执行，输入程序来自命令行，正式提交只用数据文件。

```powershell
@'
from machine.model import Model
from machine.motion import Track, route
m = Model("example/model.jsonl")
track = Track(m, route("operation_1"))
print(m.counts(), m.issues, track.issues)
print(m.place("dot", track.world(30)))
'@ | .\viewer\runtime\python.exe -IB -X utf8 -
```

## 限位和回程试验

`--limit 刚体ID 下界 上界` 约束本级输出，区间必须包含 0。`--retain 刚体ID 位置` 在首次到达指定非零位置后限制回程。可对不同运动件重复使用。两种约束都在本级运动算出后、下游取用之前生效。下例中的 `body_a` 和 `body_b` 要换成自己模型的运动刚体名，数值仅演示语法。

```powershell
.\viewer\check.exe .\answer\model.jsonl --limit body_a 0 10 --retain body_b 5 --route operation_1 --trace --out .\out\bench.json
```

可用上面的 Python 接口模拟临时限位。把 `body_a` 换成自己模型里的运动刚体名。下例在 `power` 达到 300° 时施加限位，从 900° 起解除。只对区间内的求解采样点生效，解除时不重置历史。每个区间由起始输入角、结束输入角、局部下界、局部上界组成，局部上下界应包含 0。

```python
path = route("operation_1")
free = Track(m, path)
limited = Track(m, path, windows={"body_a": [(300, 900, 0, 10)]})
for i in (49, 50, 149, 150, 200):
    print(free.inputs[i, 0], free.q["body_a"][i], limited.q["body_a"][i])
```

空间连接杆的方向由两端位置共同确定。用 `track.world(i)` 查询第 `i` 帧的完整世界变换，或用回放逐步查看中间姿态。

## 初态与连续试算

从题包根目录运行[双轮读数例](../example/history.py)。它只在内存中给独立示例增加一个指示读数，三次试算分别改变限位和初态。试算程序不随答卷提交。

```powershell
.\viewer\runtime\python.exe -IB -X utf8 .\example\history.py
```

- 一次 `Track` 从给定初态开始。连续观察多圈时，把累计角和其余端口读数组成同一条 `stops`，中途不归零。每行依次是度、毫米、毫米。用 `run.marks` 取转折点的采样下标，`run.inputs[i]` 是端口读数，`run.q[刚体ID][i]` 是该运动副的局部读数。
- 自建操作可带 `channels` 数组。下标是 `lane`，每项为 `[初始数值, 状态码]`。第一项与 `tail` 的 `reserve` 同单位，例中未使用。第二项为 0 时，有该通道的 `bistable` 起始置位，正整数时起始未置位。首帧仍检查实际置位和清除条件，清除优先。未提供的通道沿用[默认初值](../format.md#许可位置和履历)。
- 例中限位区间是 `120° ≤ power < 396°`，小轮局部读数最多 240°。在 `power` 为 360° 时，三次试算的小轮角依次为 720°、240°、240°，指示读数为 1、0、1 毫米。后两次小轮角相同，指示读数仍可不同。
- 限位在本级读数算出后、下游取用前生效。解除后不再裁剪本级读数，下游保留此前读到的历史。例中 `power` 到 396° 时，小轮恢复按当下传动比求值，三次均为 792°。临时限位不会自动给本级加入回程或追赶过程。

[完整格式](../format.md) · [回到题面](../task.md)
