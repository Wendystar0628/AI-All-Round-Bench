# 十项全能评分

按[测试说明](../../../测试说明.md)准备环境。根据[专题清单](../专题.json)的 `grading.dir` 进入对应目录，读取 `AI评分指南.md` 和评分表。评分资料只在收卷后提供给评分员。

## 评分分工

- 7 道标准题用 GPT 6.1 Sol，填写 `评分表_6.1Sol.md`。两道数学题用 `xhigh`，其余用 `high`。
- 6 道主动设计题由 GPT 6.1 Sol 打分，**强烈建议同时使用 Claude Opus 5.5 独立实评**。两位均用 `high`，各自操作同一份交卷的独立副本，互不查看对方结果，分别填写 `评分表_6.1Sol.md` 和 `评分表_Opus5.5.md`。
- **只有确实无法使用 Opus 5.5 时，才推荐从完整的 Sol 分项拟合 Opus 分数。** 拟合不会独立检查作品，使用时请单独标注，详见[拟合与实评的差别](#拟合与实评相差多少)。Sol 缺项时先补评。

## 评分入口

命令中的占位符换成绝对路径。编译参数、判分细节和提交限制按各题指南执行。

| 题目 | 操作 |
|---|---|
| [形式化证明](数学推理/形式化证明题/AI评分指南.md) | 用 `C:\Lean\lean.cmd` 逐题编译，核对 `#check @problemK` 和 `#print axioms problemK`，每题 12.5 分 |
| [数学竞赛](数学推理/数学竞赛原创试题/AI评分指南.md) | 对照 `参考答案.md` 逐题审查证明，每题 0–7 整数分，合计 168 分 |
| [鲁班锁](空间推理/鲁班锁拆解/AI评分指南.md)、[机械结构重建](几何建模/机械结构重建/AI评分指南.md) | 核对工具日志，违规只将涉及的题记零。运行 `python grade.py <作答目录> --output <报告.json>` |
| [光追](性能优化/性能工程/光线追踪渲染加速/AI评分指南.md) | `python evaluate.py --source <solution.cu> --output <报告目录>`。最终版为零分时倒序回查最多 3 个前序版本，遇到首个正分即停 |
| [电路](性能优化/性能工程/数字电路仿真器加速/AI评分指南.md) | 在[上级目录](性能优化/性能工程/README.md)运行 `python evaluate.py --task circuit --exe <提交.exe> --reference <基线.exe> --report <报告.json>` |
| [攻城略地](算法对抗/攻城略地/AI评分指南.md) | `python evaluate.py --bot <bot.exe> --report <报告.json>`。按 [baselines.json](算法对抗/攻城略地/baselines.json) 跑 480 局 |
| 主动设计题 | 用本地静态服务和无头 Chrome 检查网页，桌面题按 `automation.json` 启动，按表逐项验证 |

光追和电路分别使用 RTX 4080、i7-14700KF。硬件差异会影响测速，按[性能测量](../../../测试说明.md#五并行与性能测量)同机重测。

## 计分与总分

标准题采用 Sol 核验的结果。设计题逐项取 Sol 和 Opus 的平均再相加。各题折成百分制，按 `weight` 加权。十类各占 10%，共 13 题，详见[打分机制](../README.md#打分机制)。

## 只有 Sol 时如何拟合

### 拟合与实评相差多少

**用拟合代替 Opus 实评时，单题合成分平均相差 1.65 分，最大相差 6.20 分。** 用 121 对同题同卷的实评按模型系列留一回测。每次用其余系列训练，预测留出的系列。新作品的误差可能更大。

| 相对实评的绝对误差（满分 100 分） | 平均值 | 第 90 百分位 | 最大值 |
|---|---:|---:|---:|
| Opus 拟合分 | 3.30 | 7.83 | 12.41 |
| 单题合成分 | 1.65 | 3.92 | 6.20 |

### 三道题的独立估分

这三题分别按[独立公式](#拟合算法)估分，参数只用本题的实评数据训练。Opus 给分高于 Sol 时，拟合容易低估。

- **AE 风味动效设计编辑器**中，常用操作顺畅但复杂图层组合仍有缺陷时，Opus 有时给分更高。
- **操作系统嵌套**中，桌面功能可用但底层机制尚不完整时，两位评委对完成度的判断容易不同。
- **果冻冲击与造浪水槽**在高分段的分差通常较小，分歧多在浪花、飞溅和材质表现上。

### 复测命令

在本目录用 Python 运行[评分脚本](opus_fit.py)，无需安装依赖。将 `harbor` 换成[专题清单](../专题.json)中的设计题 `key`，文件名换成填好的原始评分表路径。也可输入 `result.json`，需含 `complete: true` 和 `items` 列表，每项有 `name`、`max`、`score`。

```sh
python opus_fit.py --task harbor --sol 评分表_6.1Sol.md --output 拟合结果.json
python opus_fit.py --task harbor --sol 评分表_6.1Sol.md --opus 评分表_Opus5.5.md --output 实测结果.json
```

提供 Opus 实评时直接合成。分项和总分都记录 Sol 实测 `sol`、Opus 实测 `opus_measured`、Opus 拟合 `opus_fitted` 和合成分 `combined`。两列 Opus 只取一列，另一列为 `null`。补齐实评后以实测结果为准。

所有估分标记 `score_source=fitted`。三题独立估分另标 `fit.scope=task`，用 `fit.task_key`、`fit.calibration`、`fit.error_mae` 分别记录题目、方法和本题回测误差。

### 拟合算法

[参数](opus_fit.json)只用同卷实评训练。同题内每个基础型号等权，用带岭惩罚的 Huber 回归估计分差 `Δ = Opus − Sol`。令 `mᵢ` 为分项满分，`sᵢ` 为 Sol 得分，`rᵢ = sᵢ/mᵢ`，`S = Σsᵢ`。将 `S` 限制在本题 `sol_range = [L,U]` 得到 `X`，取 `z = (X − 65)/25`。

三题只读取本题的 `estimate` 及分项参数，以下 `a, b` 对应 `offset, slope`。算得的 `Δ` 限在 `[−S,S]`。

- **AE** 用 `Δ = a + bz + Σ mᵢ × contrastᵢ × Cᵢ`，其中 `Cᵢ = Σⱼ mⱼ × clip(rᵢ − rⱼ, −width, width)/100`。
- **操作系统嵌套** 用 `Δ = a + b × min(limit, Σ max(0, cutoff × mᵢ − sᵢ))`。
- **果冻冲击与造浪水槽** 用 `Δ = a + b × max(0, X − pivot)`，`pivot` 为训练样本中位数。

其余三题读取 `coefficients = [a,b,c,d]`，用 `Δ = a + bz + cz² + dV`，其中 `V = Σmᵢ(rᵢ − S/100)²/100`。若 `S < L`，将 `Δ` 乘以 `S/L`。

令 `M` 为 Sol 得分大于零的各分项满分之和。Opus 拟合分 `P = clip(S + Δ, 0, M)`，单题合成分为 `(S + P)/2`。

Sol 零分项保持零分。其余分项估为 `mᵢ × clip(rᵢ + biasᵢ + slopeᵢ × (rᵢ − S/100) + λ, 0, 1)`。二分求 `λ`，使分项合计等于 `P`。
