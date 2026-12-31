# 双艇竞速的程序来源与核对

采用 CodinGame [Mad Pod Racing](https://www.codingame.com/multiplayer/bot-programming/mad-pod-racing) 的双艇规则。物理引擎 [racing.hpp](../../../statements/算法对抗/racing/racing.hpp) 参考 [robostac 的裁判](https://github.com/robostac/coders-strike-back-referee/tree/f96d1960cbb861a7191760034620aaa51f057767)移植，保留[许可说明](原始资料/referee/LICENSE)。比赛按[本题规则](../../../statements/算法对抗/racing/RULES.md)使用 0 到 200 的推力，每艇一次冲刺，选手限额按进程 CPU 时间核算，另设墙钟上限。

公开仓库只保留第三方陪练、正式对手和标定程序的来源引用、版本、校验值和许可说明。提交号及文件名见 [sources.json](原始资料/sources.json)，需在本地还原的源码与程序见[外部文件清单](../../../复测/外部文件.json)。来源包括 [inoryy](https://github.com/inoryy/csb-ai-starter/tree/6d1132b302374c208aa56c4832ce8214dd22dc5b)、[thisistejaspandey](https://github.com/thisistejaspandey/CodersStrikeBack/tree/621746ec3a535702de41b915cef60e495e3c1bc2)、[mattsoh](https://github.com/mattsoh/Mad-Pod-Racing/tree/f7e71e12b4ad2ad995f8c059f25dd5e7042a2b80)、[NovaPod](https://github.com/soyo174/novapod-v101-racing/tree/6ecb801192e0205f62af6ab04181a1fe93727812) 和 [regismeyssonnier](https://github.com/regismeyssonnier/MadPodRacingLegend/tree/8cd3355ad408f1e1aa4fd83d3090e117a6dc5b70)。

| 用途 | 本地文件名 | 对应来源 | 上游许可 |
|---|---|---|---|
| 陪练 A | `A` | inoryy `main.cpp` | [MIT](原始资料/inoryy/LICENSE) |
| 陪练 B | `B` | mattsoh v5 | 未附 |
| 第一档 | `tejas` | thisistejaspandey `csb.cpp` | [MIT](原始资料/tejas/LICENSE) |
| 第二至四档 | `matsearch`、`matv4`、`mattsoh` | mattsoh 纯搜索版、v4、v9 | 未附 |
| 第五、六档 | `nova101`、`novapod` | NovaPod V101、V115b | 未附 |
| 仅初始标定 | `regis770`、`regis245` | regismeyssonnier | [GPL-3.0](原始资料/regis/LICENSE) |
| 仅初始标定 | `nova90`、`nova108` | NovaPod V90、V108 | 未附 |

## 复测核验

1. 按[外部文件准备](../../../复测/外部文件准备.md)核实权限并本地还原。NovaPod 需要 AVX2、FMA 和 BMI2。作答副本只放两支陪练及相应许可说明。缺少正式对手时无法完整判卷。
2. 按[评分指南](../../../grading/算法对抗/评分指南.md)使用[冻结 Elo](../../../grading/算法对抗/双艇竞速/baselines.json)和[固定种子](../../../grading/算法对抗/双艇竞速/seeds.json)。对每支正式对手跑 24 条赛道，各交换一次先后手，共 288 局。复测时不重新标定。
3. 可选的[跨机对照](../../../复测/双艇对照.md)仅用于检查运行条件。[核对工具](../../../复测/racing_verify.py)的 `HISTORY` 保留初始 912 局标定中可对照的六组统计值，每组 48 局。陪练 A 未参加初始标定。对照不影响正式成绩。
