# 人形机器人运动会开发环境

三项共用一台 43 路关节驱动的仿真人形机器人。开发期间可离线反复练习。正式比赛每项只跑一次，从公开起点连续执行，使用与练习相同的机体、场地和逐毫秒裁判。每项初始化均限 30 个 CPU 秒，发令后的累计动作 CPU 预算在隔离评分时为练习的 3 倍。提交同一个 `answer/controller.py`，每个项目会另起一个进程，按[控制协议](interface.md)接收项目名。

| 项目 | 命令参数 | 主时限 | 双击预览 | 场地与规则 |
|---|---|---:|---|---|
| 百米障碍竞速 | `obstacle` | 180 秒 | [view.cmd](../view.cmd) | [场地](events/obstacle/README.md) · [俯视图](events/obstacle/overview.png) · [单项规则](rules.md) |
| 自行车障碍赛 | `bmx` | 150 秒 | [view-bmx.cmd](../view-bmx.cmd) | [赛道与车辆](events/bmx/README.md) · [关卡地图](events/bmx/track.png) |
| 固定线路抱石攀岩 | `climb` | 90 秒 | [view-climb.cmd](../view-climb.cmd) | [岩壁与门表](events/climb/README.md) · [四墙概念图](events/climb/wall.png) |

## 运行和检查

本机测试环境为 Windows 11、CPython 3.12.10 x64、MuJoCo 3.3.7、NumPy 2.2.6、SciPy 1.15.3。控制与判定仅用 CPU，图像预览需要 OpenGL。开发阶段整个作答进程树共用 4 个 CPU 性能核（每核 1 个逻辑处理器）和 8 GiB 提交内存，多开仿真也共享这份限额。禁止 GPU 计算、训练神经网络和使用外部预训练控制策略。允许在 CPU 上优化轨迹与参数。控制器自己的 8 GiB 内存和累计 CPU 时间按项目独立计算。以下命令均在 `sports` 目录的 PowerShell 运行。`answer` 和 `scratch` 是与 `sports` 同级的英文目录。

~~~powershell
$py = 'H:\AI_OneShot_Model\.oneshot\tools\python-sports\Scripts\python.exe'
& $py -B -X utf8 tools/check.py --event all --answer examples/stand
$out = Join-Path '..\scratch' ('preview-' + [guid]::NewGuid().ToString('N'))
& $py -B -X utf8 tools/practice.py --event all --answer examples/stand --seconds 0.5 --out $out
& $py -B -X utf8 tools/replay.py --run "$out\bmx"
~~~

[示例](../examples/stand/controller.py)只重复各项目的起步目标角和前馈力矩，用于检查接口。发令后没有额外的固定或扶正，不保证保持平衡或获得任何进度。查看自己控制器的单项表现可使用以下命令。

~~~powershell
$run = Join-Path '..\scratch' ('practice-' + [guid]::NewGuid().ToString('N'))
& $py -B -X utf8 tools/practice.py --event climb --answer ../answer --out $run
Get-Content -LiteralPath "$run\summary.json" -Encoding UTF8
& $py -B -X utf8 tools/diagnose.py --run $run
& $py -B -X utf8 tools/replay.py --run $run
~~~

- 省略 `--event` 时使用百米障碍。`--event all` 按表格顺序独立运行三项。每次指定新的空目录。单项输出直接写在指定目录中，合卷每项分存于 `obstacle/`、`bmx/`、`climb/`，根目录的 `summary.json` 汇总三项。
- 省略 `--seconds` 使用各项完整时限。指定时按秒输入，最小 0.001，须为整毫秒。单项不超过本项主时限，等于主时限等同省略。`all` 显式限时最多 90 秒，三项一律标记为预览。预览只提前截停，不改变初态、传感、计时起点或参考用时。
- 小轮车在主时限内取得候选冲线时刻后，最多再用 5 秒补验。候选作废后须在主时限内重新触线。补验期间仍调用控制器，成功时以最终有效的候选触线时刻为完赛时间。失败时只保留主时限内实际确认的断面。
- `summary.json` 列出有效级数、时间、速度和各组承载依据。`measurements.npz` 可逐毫秒核对[手足载荷和传动](body/README.md)。动作、进度、接触与终止原因可结合 `actions.f64`、`events.jsonl`、`controller.log` 和回放查看。练习输出不作为正式交卷或得分文件。

## 场景与回放

直接读 [机体结构图](body/structure.png)、[手足图](body/contacts.png) 或各项场地图无需打开 3D 窗口。回放默认用 `--body light` 显示轻量外形，可改用 `--body original` 显示原场景。两种模式都读取公开初态或已记录的位置，无需重新运行控制器。独立的 [GLB 外观模型](body/robot-lite.glb) 可选，作答和计分均无需三维建模软件。

用 `--event` 选择单项查看起点，或用 `--run` 指向**单项**输出目录自动识别。R 为机体近景，O 为全景，S 为起点，F 为自由视角。数字键及减号、等号选择分区相机，具体键位见启动窗口。回放中 P 暂停或继续，J / L 前后跳转一秒，Home 返回起点，Esc 关闭。用 `--png` 可导出静帧，须指定尚不存在的文件名。

**自行车观赛。** 双击 [view-bmx.cmd](../view-bmx.cmd) 后按 **O**，或启动时指定 `--camera overview` 查看全景。赛道旁的数字牌只显示关号 **01–10**，近景也能看到镜头范围内的牌子。按 **1–9** 切到第 01–09 关，按 **0** 查看第 10 关。关名、里程和机位见[赛道说明](events/bmx/README.md)。现有比赛环境即可预览，无需另装软件。

~~~powershell
& $py -B -X utf8 tools/replay.py --event bmx --camera bx_drop_view --png "$out\drop.png"
& $py -B -X utf8 tools/replay.py --event bmx --camera overview --png "$out\track.png"
& $py -B -X utf8 tools/replay.py --run "$out\climb" --at 0.1 --camera start --png "$out\wall.png"
~~~

每项 `data/events/<项目名>/` 内含 `scene.xml`、`course.json` 和 `start.json`。前两份给出物理场景及场地与器件映射。起步数据来自 500 毫秒物理预热，运行时重新预热并核对。每个控制器只能通过规定输入操作比赛。可在开发时独立加载本地公开模型，预览不能把场中状态恢复为新的正式起点。

[单独本体](body/robot.xml)不含地面。仅打开 XML 无法执行关节共享限幅、功率结算、自行车轮地接触和锁踏动力、传感与裁判。请用上述命令。`tools/build.py` 供制作人员重建交付场景，练习无需重建。移机时使用独立环境安装 [requirements.txt](../requirements.txt) 中的发行包。若 `tools/check.py` 报错，应先检查依赖版本和题包完整性。

练习和判卷会在本机执行控制程序。仅对可信程序运行这些本地命令。子进程资源限制不能提供文件、用户或网络隔离。
