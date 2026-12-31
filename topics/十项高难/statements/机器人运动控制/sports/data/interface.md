# 人形机器人运动会控制接口

提交 `answer/controller.py`。控制器会在每项比赛中独立启动，当前目录为 `answer/`。每次先调用 `reset(event, course)` 一次，随后从发令时刻 0 开始每 10 毫秒调用 `step(observation)`。两个函数都须同步执行，不能返回协程或生成器。三项之间不传递运行状态。

| `event` | 项目 | 运动数据 | 裁判 |
|---|---|---|---|
| `obstacle` | 百米障碍竞速 | [场地图](events/obstacle/course.json) · [初态](events/obstacle/start.json) | [逐步裁判](../sdk/referee.py) |
| `bmx` | 自行车障碍赛 | [关卡地图](events/bmx/track.png) · [关号与里程](events/bmx/README.md) · [场地数据](events/bmx/course.json) · [初态](events/bmx/start.json) | [逐步裁判](../sdk/bmx_referee.py) |
| `climb` | 固定线路抱石攀岩 | [四墙概念图](events/climb/wall.png) · [参数](events/climb/course.json) · [初态](events/climb/start.json) | [逐步裁判](../sdk/climb_referee.py) |

`course` 是该项场地图的本地副本。`event_name` 为项目中文名。`version` 为 4，`body.transmission` 和 `body.loads` 分别给出[驱动参数和手足限额](body/README.md)，`body.joints` 给出驱动顺序，`body.geoms` 标识机体分片，`geoms` 描述场地和器件碰撞区域，`rules.speed` 给出计时与速度定义。`rules.speed.scoring_rule` 为 `sports-2027-r8`。`reference_points_ms` 给出每级计速标尺，`cumulative_reference_ms` 给出发令到每一级的累计标尺，`reference_ms` 为全程标尺。累计标尺仅供查看，百米每级只用站内标尺计速。`rules.speed.points` 给出进度、速度、控制质量的 40／40／20 分公式。`weights[i-1] / weight_denominator` 是第 i 级权重，三项均为 1/N。分项计分见[竞赛规则](rules.md)。更改本地副本不影响比赛世界。练习时可查看公开模型，赛中控制器只能根据规定的输入发送动作。

## 起步与控制

`course.base_state` 给出 −500 ms 的预热配置。`target` 是起步持姿目标角，`pose` 如存在是预热前的实际关节角，`feedforward` 为起步前馈力矩，省略时为零。三项均在同一套机体上真实预热。`start.json` 记录发令时的位置、速度、上一步力矩和动力额度。练习与正式使用同一预热过程并核对初态。发令前恢复满电和初始峰值额度，清空待抵扣量，保留实际姿态和传感历史。预热不计入比赛时间或进度。小轮车起步握把资格与轮地支撑可由合格预热窗口建立，发令即开闸并撤去临时支架。

`step` 返回字典。各项目都须包含以下两个字段。

- `target` 为 43 个关节目标角，单位 rad。
- `feedforward` 为 43 个前馈力矩，单位 N·m。

两者均为一维整数或浮点数序列，顺序见[关节表](body/joints.csv)，转换成双精度后必须为有限值。布尔、字符串、复数、非有限值、嵌套数组及额外字段均不符合[动作协议](../sdk/actions.py)。不接收根位置、外力或器械关节指令。

**仅小轮车**可另给 `brake`，为 0 到 1 之间的有限实数标量，含两个端点，省略按 0。超出范围、布尔或数组均为非法动作。0 表示释放，1 表示请求最大后刹。右手未握稳时实际制动为零。握持资格按每个物理步之前已完成的 20 ms 计算。转把和踩踏仍须经真实接触与关节运动。

每条被接受的动作保持至下次决策或比赛结束，最多 10 个物理步。目标角按关节范围裁剪，前馈按各轴峰值力矩裁剪。原 PD 每 1 ms 用肢体角和角速度计算需求。每步依次执行单轴限幅、四组肩踝共用额度限制、腿部和全机限功率及电量检查。六个弹性轴由电机经弹簧阻尼传力。每轴初始有 2 秒等效峰值额度，电池初始 1,296,000 J，制动不回充。

双腿正功率、全机正功率、全机制动的预算分别为 8、10、12 kW。每个 1 ms 步先按步初电机转速限幅，步末按该步实际施加的力矩和步初到步末线性变化的转速结算正功和制动功。超量仅从同一项后续额度扣回，未用额度不结转。百米站内重试不重置这些记录。详见[本体实现](../sdk/robot.py)。

## 共用观测

采用右手坐标系。起步时 +x 向前，+y 向左，+z 向上。骨盆位置、线速度及接触位置和反力使用世界系，陀螺与比力使用骨盆局部系。长度、角度、力、力矩依次用 m、rad、N、N·m，时间戳用整数毫秒，数组从零编号。裁判按原始物理记录确认事件。观测有量化，不附加随机噪声。

| 字段 | 含义 |
|---|---|
| `time_ms`、`remaining_ms` | 模拟时钟与主时限剩余毫秒数。预览只提前截停，不改主时限。补验期间剩余时间最低为零 |
| `q`、`dq`、`tau` | 各 43 项，肢体角、肢体角速度与上一步实际电机力矩，精度 0.0001 rad、0.001 rad/s、0.01 N·m |
| `transmission` | `angle`、`rate`、`twist`、`twist_rate`、`spring_j` 各 6 项，依次为 [3,4,9,10,18,25] 的转子角、角速度、变形、相对角速度、弹簧能量。角和能量保留 6 位小数，速度 5 位。`link_tau` 给出 43 轴上一步传动力矩，精度 0.001 N·m。`paired_ratio`、`paired_scale`、`paired_min_scale` 各 4 项，按左踝、右踝、左肩、右肩给出上一步限幅前占用、缩放系数和最近 10 步最小缩放系数，精度 0.000001 |
| `loads` | `means` 为 2×9 的载荷窗口均值，按 20、250 ms 排列，保留 4 位小数，列序见[承载表](body/README.md)。`worst` 为最近 10 步中最严重窗口的 `t_ms`、`start_ms`、`channel`、`window_ms`、`value`、`soft`、`hard`、`severity`。使用实际预热历史 |
| `peak_left`、`energy_left` | 43 路峰值剩余额度（0.001 s）与电池余额（1 J） |
| `power_debt_j` | 46 项待抵扣的机械功，精度 0.000001 J。前 43 项为各轴绝对机械功超额，末三项依次为双腿正功、全机正功和全机制动功超额 |
| `pelvis_pos`、`pelvis_quat`、`pelvis_vel` | 骨盆位置（0.001 m），局部到世界的四元数 wxyz（分量量化至 0.00001 再归一），世界线速度（0.001 m/s） |
| `gyro`、`specific_force` | 各 3 项，骨盆角速度（0.001 rad/s）、过去 10 ms 世界线速度差对应的加速度减重力后转入骨盆系（0.01 m/s²） |
| `contacts` | 最近 10 ms 内的机体对场景接触。按身体分片、器材逻辑编号和作用面合并。未接触的毫秒按零计入平均。首帧使用预热末 10 ms |
| `apparatus` | 各项目专有的设备读数，见下表 |
| `events` | 上次决策后新增的裁判事件，含 `type`、`t_ms`、`progress_units` 等。终局事件写入赛后文件 |
| `race` | 本项裁判当前状态。`progress_units` 为有效级数，`progress` 为完成比例，`progress_ms` 是首次达到当前最高级的计速时间。`checkpoint_ms` 和 `checkpoint_speed` 按级别列出时间与系数，未达级分别为 `null` 和 0。`load_quality_ppm` 为各级已结算质量 L 乘以一百万的整数，未达级为 `null`。速度系数仅用于速度分，L 仅用于控制质量分 |

每个 `contacts` 条目含 `robot_geom`、`id`、`surface`、`active`、`steps`、`force`、`normal` 和 `pos`。依次为身体分片、对象、接触面、末步是否接触、接触步数、平均反力三分量、平均法向力标量和、法向冲量加权位置。力精确至 0.1 N，位置精确至 1 mm。刚离开接触面时，`active` 可以为假而窗口平均值仍大于零。

## 各项设备与进度

| 项目 | `apparatus` |
|---|---|
| 百米障碍 | `q`、`dq` 各 17 项，顺序见 `course.apparatus.hinges`。`button` 为按钮压入量，`button_vel` 为行程速度，`triggered` 为达到行程阈值的开关。是否合法由裁判另查 |
| 小轮车 | `gate_angle`、`gate_rate` 为闸门角度与角速。`frame_pos`、`frame_quat`、`frame_vel`、`frame_omega` 给出主车架 B 的世界位置、姿态 wxyz、线速度与角速度。`steer`、`steer_rate` 为转向角与角速。`wheel_rate`、`grounded` 依前轮、后轮给出角速与接地状态。`crank`、`crank_rate` 为累计曲柄角与角速。`pedal`、`pedal_rate` 为踏板相对曲柄的角度与角速。`latched`、`grip_ready` 为锁踏和握把状态。踏板、锁踏与握把均按左、右排列。`brake` 为实际后刹行程 |
| 自行车轮地接触 | `surface`、`tyre_normal`、`axle_s` 都按前轮、后轮排列。每轮的 `surface` 为承重面列表，受力时为 `["road"]`，无载时为 `[]`。`tyre_normal` 为轮胎法向力（N），`axle_s` 为轴心桩号（m）。两者取上一物理步求解时的值，保留 5 位小数。轴心桩号与轮胎接触点的桩号可能不同 |
| 固定线路抱石攀岩 | `start_pressure` 为起板总法向力（N）。岩点 ID 与 `course.holds` 对应。下一门及接触窗口状态见 `race` |

- 百米障碍有 48 级。`race` 含 `station`、`passed`、`level`、`attempt`、`returning`，分别为本站、已过站数、本站最高级、尝试序号和是否正在回返。`checkpoint_ms` 是从发令起的时间，`checkpoint_elapsed_ms` 是每级的站内用时，`station_elapsed_ms` 是 12 站各自的过站用时。详见[百米规则](rules.md)。
- 自行车有 25 级。`confirmed_weight` 每级增加 4，除以 100 得进度。`candidate_ms` 只保留当前候选，退回或补验失败即清空。`actual_confirm_ms` 用于载荷分组。`checkpoint_ms` 在完赛时以最终有效的候选时刻为上限，未完赛只计主时限内的实际确认。详见[赛道与补验](events/bmx/README.md)。
- 自行车事件 `miss` 中，`gate` 为未通过的断面号，`reason` 为 `width`（过线位置无效）或 `riding_distance`（本段骑行距离不足，附 `ridden_m`）。`candidate_cancelled` 的 `reason` 为 `reversed` 或 `expired`，`candidate_ms` 记录被撤销的触线时刻。比赛结束原因为 `fall` 时，骨盆或两轮轴心已降至街面。赛后 `summary.json` 的 `ridden_m` 按断面列出已确认级别的骑行距离，未确认处为空。`aborted_candidate_ms` 仅在主时限后补验作废时记录原候选时刻。
- 抱石有 44 门。`released`、`release_ms`、`unsupported_ms` 为离板状态、首次离板时刻和失撑时长。`next_gate` 从 1 开始，完赛后为空。`hold_ms` 为当前最长连续接触窗长度，终点为候选位置窗内已有的样本数。`receive_ms` 为接稳门的接收墙持续支撑时长。`finished` 和 `protection` 分别代表完赛和保护接管。每门只取首次确认时刻，`summary.json` 的 `gate_proofs` 记录门序号、类型、确认时间和确认时的承重点。

## 运行、记录和预算

`sdk.world.World(event, source=event_dir(event))` 读取对应场景，`event_dir` 定义在 `sdk.world`。`reset()` 准备发令。`World.observe()` 只采集传感和传入的事件，`race` 由[运行器](../sdk/trial.py)在调用控制器前附加。直接载入裸机体 XML 时全零是解剖参考，手掌与大腿可能重叠约 6 mm。须用 `robot.joint_indices(model)[0]` 选取关节位置并设置 `robot.neutral(model)`。不能把原生 qpos 数组连续切成 43 项当作动作顺序。小轮车和攀岩还须用各自规定姿态与预热，不能直接以裸机中立姿态开赛。

每毫秒先在求解位置测接触力与施力面，再更新末步姿态并裁定。有效时刻取达标步末，不能把确认时间倒推到接触开始时。等待控制器时模拟时间不推进。新进程在载入控制器之前把 Python `random` 与 NumPy 全局随机种子设为 117。自行创建的随机数生成器、系统计时和并发行为仍可能产生不同结果。

`actions.f64` 逐帧记录接受的 43 个目标角、43 个前馈力矩。小轮车另在第 87 项记录请求的后刹行程。均为小端 float64。`replay/states.npz` 每 20 ms 记录 `time_ms` 和 `qpos`，补上末帧，只供回看。`summary.json` 记录结果，`controller_requests` 为请求次数，`controller_frames` 为已接受帧数。`events.jsonl` 列出裁判事件。`load_groups` 按实际确认毫秒保存每组起止级、检查区间、最严重外载和质量。`overload` 仅在硬限终止时非空。`measurements.npz` 记录逐步外载、共用额度占用、传动形变及自行车双轮法向力和轴心桩号，列序与预热索引见[机体细则](body/README.md)。

开发阶段整个作答进程树共用 4 个 CPU 性能核（每核 1 个逻辑处理器）和 8 GiB 提交内存，禁止 GPU 计算与神经网络训练。练习和正式控制均用 CPU。每项初始化上限 30 个 CPU 秒，初始化用时单独核算。发令后第 n 次动作请求的累计预算，练习为 1＋0.005n 个 CPU 秒，隔离评分为 3＋0.015n 个 CPU 秒，n 从 1 开始。隔离评分为不同运行环境下的计算耗时波动留出余量。Windows Job 合计控制进程树的 CPU 用量，提交内存上限为 8 GiB。数值库默认单线程，最多使用 4 个计算线程。启动和单帧无响应保护分别为 90 和 15 秒。程序异常、非法动作或预算超限时，保留此前有效记录，拒绝该帧并结束本项。其他项目可照常执行。题方环境与仿真器故障中止运行，不当作控制器失误。

Windows 计时结果保存在每项输出目录。`cpu_steps.npy` 的第 n 个数（下标 n−1）为请求 n 结束时累计使用的 CPU 秒，包含被拒绝的已计时请求。`summary.json` 的 `step_cpu_multiplier`、`step_cpu_limit_s` 和 `cpu_steps_s` 分别记录预算倍率、最后一次请求的累计上限和实际累计用时。比赛时间始终以仿真时钟为准。
