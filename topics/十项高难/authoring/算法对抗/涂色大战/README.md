# 涂色大战的队伍来源与核对

[队伍清单](sources.json)列出两支陪练与七支正式对手的原仓库、提交号、Java 包、选包依据及本题 JAR 的 SHA-256。队伍来自 [Battlecode 2025 存档](https://github.com/softmax-universe/coworld-battlecode-2025/blob/main/players/archives.json)。复测按清单指定的版本和入口运行。

| 用途 | 队伍 | Java 包 | 固定 Elo | 正式局数 |
|---|---|---|---:|---:|
| 普通陪练 | [lobster-roll](https://github.com/battlecode-archive/2025-lobster-roll/tree/438769c95dd828de8fa5fa0fbd3e22f5348f1dbf) | `V10` | 1350.29 | 0 |
| 强陪练 | [Gone Whalin](https://github.com/battlecode-archive/2025-Gone-Whalin/tree/d74560d74618f5cd28e6eeb66a8dfe4b5212f471) | `bot1` | 1755.21 | 0 |
| 第一档 | [The Kragle](https://github.com/battlecode-archive/2025-The-Kragle/tree/0fb4b7839efc52a1406b82becf8950bcbef1f6a8) | `quals_current_submission` | 1281.91 | 50 |
| 第二档 | [podemice](https://github.com/battlecode-archive/2025-podemice/tree/5f58f6e7fa334ceba9034d7847fa30dbc3246ec0) | `yorktown` | 1520.86 | 50 |
| 第三档 | [placeholder-name-2](https://github.com/battlecode-archive/2025-placeholder-name-2/tree/ceb8e07f4ea74df2136495784d50e24a79ee5a10) | `v9` | 1660.28 | 50 |
| 第四档 | [subscribe-to-caterpillow](https://github.com/battlecode-archive/2025-subscribe-to-caterpillow/tree/9939feca2a02c09bb9f708d0476e840d839b2026) | `caterpillow` | 1774.93 | 50 |
| 第五档 | [confused](https://github.com/battlecode-archive/2025-confused/tree/bb21870cec74c9991c6a880cead3b24e5c0c7ac9) | `finals` | 1951.74 | 50 |
| 第五档 | [Just Woke Up](https://github.com/battlecode-archive/2025-Just-Woke-Up/tree/ba5976b09bd230d43b8c87efc4c34a1680592202) | `v57_Optimaler` | 1958.13 | 50 |
| 第六档 | [Old But Gold](https://github.com/battlecode-archive/2025-Old-But-Gold/tree/fa0181b4925d086a7b0a1ff646766a65fc2ed3fc) | `basic45` | 2000.00 | 150 |

公开仓库对以上九支队伍只提供来源、版本、摘要和本地重建说明，不附源码或 JAR。复测主持人按[外部文件准备](../../../复测/外部文件准备.md)在本地还原。具备相应使用权限后，只有两支陪练的 JAR 进入作答副本，七支正式对手只供裁判加载。lobster-roll、The Kragle、placeholder-name-2、subscribe-to-caterpillow、confused 和 Just Woke Up 的存档附有相同许可证，分别保留在[练习端](../../../statements/算法对抗/Battlecode2025/docs/practice.license.txt)与[评分端](../../../grading/算法对抗/涂色大战/bots/LICENSE.txt)。Gone Whalin、podemice、Old But Gold 的存档未附单独的许可证文件，请核实自己的使用权限。

## 复测核验

1. 按[算法对抗依赖](../../../复测/依赖/算法对抗依赖.md)准备引擎、地图及队伍。[构建器](../../../复测/依赖/paint.py)与[基础构建器](../../../复测/build_paint.py)以 JDK 21 编译指定包，核对源码及 JAR 摘要。复测者无需手动选包。
2. 核对[固定赛程](../../../grading/算法对抗/涂色大战/schedule.csv)。每张地图安排 Old But Gold 和另外两队，每队各执 A、B 一局。75 张地图共 450 局。
3. [Java 裁判](../../../grading/算法对抗/Grade.java)按冻结的队伍、赛程和 Elo 计分。题方根据 [Softmax 公开联赛](https://softmax.com/api/observatory/v2/rounds?division_id=div_20fba095-61ee-4bb8-950b-aee6f3391404&limit=200)的存档对局拟合 Elo，以 Old But Gold 为 2000。复测无需重新拟合。按[评分指南](../../../grading/算法对抗/评分指南.md)检查回执。
