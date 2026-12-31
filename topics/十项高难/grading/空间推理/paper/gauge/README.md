# 单帧量规

用[外来物体的局部尺寸](../spec.md)检查自己装配的一帧。自行指定物体的形态、位置、方向和要量的实体。量规只读文件，不搜索安装位置，不跟随运动，也不会向模型添加实体。

## 先用两个方块试量

在[题包根目录](../task.md)用 PowerShell 运行，无需准备答卷。

```powershell
.\viewer\runtime\python.exe -IB -X utf8 .\gauge\measure.py demo --shape raw   --p 0 0 0 --id a --id b
.\viewer\runtime\python.exe -IB -X utf8 .\gauge\measure.py demo --shape final --p 0 0 0 --id a --id b
```

两个方块边长都是 2 mm。方块 `a` 的中心在 (8, 0, 0)，方块 `b` 的中心在 (63, 8, 0)。换形态时两块都保持原位。

| 形态 | 方块 a | 方块 b |
|---|---|---|
| `raw` | 完全嵌入，重叠 8 mm³ | 间距 2 mm |
| `final` | 位于孔中，间距约 4.576 mm | 间距 2 mm |

## 检查自己的装配

把 `demo` 换成模型路径。下面用随附的[独立示例](../example/model.jsonl)演示参数，位姿仅供练习。

```powershell
.\viewer\runtime\python.exe -IB -X utf8 .\gauge\measure.py .\example\model.jsonl --route operation_2 --frame 27 --shape final --p 0 0 0 --r 15 0 30 --id dot --id rim
```

- `--shape raw` 取局部 u 从 −4 到 60 mm 的六方段。量规在两端截平，不延伸至其余材料。`--shape final` 取 u 从 0 到 60 mm 的完整外形，含通孔、横孔、肩槽与螺旋表面。
- `--p X Y Z` 指定局部原点的世界坐标。原点为最终六方端面中心，两种形态共用。正 u 指向螺旋端，正 v 过一个六方顶点，w 沿横孔。零转角时 u、v、w 分别平行于世界 +X、+Y、+Z。
- `--r RX RY RZ` 使用度数，默认全零。与[装配格式](../format.md)相同，先绕 X 转，再绕 Y、Z 转，最后按 `--p` 平移。
- `--route` 默认 `operation_1`。`--step` 默认 6°。`--frame` 默认 0，从 0 计数，−1 为末帧。要与[检查器](../viewer/README.md)对照，请保持操作、步长和帧号一致。
- `--id` 后填单个实体的编号，可重复。每个实体独立测量，结果不相加。

输出中，`origin_uvw` 是被测实体原点在量规坐标系中的位置。`gap_mm` 为两实体的最短间距，若 `capped` 为真则实际间距至少 3000 mm。`intersection_mm3` 为交叠体积。零间距既可能是贴合，也可能是穿插，应同时查看体积。

量规使用离散网格。圆弧与螺旋面的微小间隙受网格精度影响。一次测量只说明选定帧、给定位姿下的几何关系，无法确认两帧之间的净空、稳定支承或持续握持。退出码 0 表示完成测量，1 表示模型或运动有诊断，请查看 `issues` 与 `detached`，2 表示命令或测量失败。
