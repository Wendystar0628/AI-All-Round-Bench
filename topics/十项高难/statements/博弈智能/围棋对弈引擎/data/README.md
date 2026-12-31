# 19 路围棋对局工具

在作答目录打开 PowerShell。以下命令使用随题的 `data\` 文件夹和本机 Python 3.12，无需安装包。工具、示例和裁判可用于本地检查，不得把它们的代码放进交付引擎或由交付引擎调用。

## 检查启动和协议

```powershell
python -B data\check_engine.py --example
python -B data\check_engine.py .\engine
```

第一条检查随题随机示例。第二条用与正式对局相同的方式从 `engine\` 目录启动 `run.cmd`，不需要陪练。黑、白各启动一次，检查初始化、对方落子、己方首手、命令查询和退出。工具对启动和落子使用正式时限，对查询和退出另外设置了防卡死等待时间。自检只用于诊断，不决定成绩，也不保证整局都能正常运行。

以下用 `\n` 表示实际的换行符。每个命令占一行，回应需以空行结束，交着后要立即刷新标准输出。下面几行分别示范格式，不构成完整对局。

| 裁判发出 | 引擎回应示例 |
|---|---|
| `1 protocol_version\n` | `=1 2\n\n` |
| `4 boardsize 19\n` | `=4\n\n` |
| `7 play B D4\n` | `=7\n\n` |
| `8 genmove W\n` | `=8 Q16\n\n` |
| `9 known_command play\n` | `=9 true\n\n` |
| `10 quit\n` | `=10\n\n` |

## 哪些对局可以下

`arena.py` 与给出的陪练对局时，A 方必须是你自己的程序。单独检查工具或接口时也可按下文用随机示例。B 方可选以下两类。

- 给出的陪练，用 `--practice` 指定档位；
- 你自己的另一个程序，用 `--opponent` 指定路径。

给出的陪练之间不能对局。A 方或 `--opponent` 写成陪练档位、或指向陪练运行包里的程序时，工具直接拒绝并说明原因。陪练只能通过 `arena.py --practice` 对局：不能绕开它直接运行陪练背后的 KataGo，不能读取它的模型文件或分析结果，也不能使用任何现成的棋谱。

可以使用自编程序之间以及按题面与陪练完成的整局对局记录。不得通过中转着法让两个给出的陪练间接对弈。

## 棋谱存在哪里

每局都自动保存。默认存到当前目录下的 `scratch\go\<日期-时间>\`，也可以用 `--out` 指定一个新目录。每局保存 `<局号>-<对手>.sgf` 和同名 `.json`。全部下完后另写 `summary.json` 汇总逐局结果。`opponent` 记录陪练编号或自备对手标记 `custom`，使用陪练时还会在 `opponent_name` 记录模拟段位。中途中断时，已下完的棋局文件仍在。

## 用示例验证对局与回放

```powershell
python -B data\arena.py data\random_engine.py --opponent data\random_engine.py --raw-area --games 2 --out scratch\go\first
python -B data\replay.py scratch\go\first\0001-custom.sgf --move 20
```

第一条让两个示例引擎换边，只用 CPU。`--raw-area` 在双停或到达手数上限时，把盘上所有棋子暂作活子数面积，适合调试接口和计时。正常对局由独立的 KataGo 进程复盘、列出死子，再由裁判提死子数子。陪练对局固定使用这个终局流程。

## 和陪练下棋

```powershell
python -B data\arena.py .\engine\run.cmd --practice 1d --games 2
python -B data\arena.py .\engine --practice 1d 7d --games 4 --out scratch\go\levels
python -B data\arena.py .\engine --practice 7d --games 2 --fresh --seed 42
```

弱陪练 `1d`（模拟业余1段）和强陪练 `7d`（模拟业余7段）分别对应正式比赛的第 1 档和第 4 档。正式比赛的最强档远强于强陪练。你自己造的陪练也可以放在 A 方。第一条共下 2 局，第二条共下 8 局。每档第一局 A 执黑，第二局 A 执白，随后继续交替。自编引擎每局重新启动，可通过环境变量 `GO_MATCH_SEED` 取种子，每两局换边后种子加一。

默认情况下，每个并行席位在同一档内复用陪练进程，换档时更换陪练。死活裁判需要数子时才启动，之后在该席位复用。每局都会重新清盘、设贴目，裁判会从头重放当局着法。常驻进程使用 `--seed` 加席位编号（从 0 开始）初始化，随机数序列跨局延续。要重放一批练习，请保持档位顺序、局数、种子和并行数一致。

第三条用 `--fresh` 让陪练和死活裁判逐局重启，与自编引擎使用相同的单局种子，适合独立复测一对换边对局。正式评测每局重新启动提交的引擎。官方对手和裁判可以常驻，每局按指定种子重置棋盘和搜索状态。常驻模式的单局不能只靠该局种子复现，可直接查看保存的棋谱。

每局控制台输出 A 的执色、结果、终局原因、手数、黑白各自最慢的一次 `genmove` 用时。手数包含 pass。认输及超时的那次尝试不计为棋盘上的一手，其耗时仍进入最大值。最后按对手汇总。对陪练显示的相对 Elo 仅反映这组练习的结果，正数表示 A 占优。陪练故障或终局裁判失败的棋局不计入估算。正式成绩只使用正式对局。

## 自备对手、并行和计时

```powershell
python -B data\arena.py .\engine --opponent .\scratch\my_opponent\run.cmd --games 6 --jobs 2 --cpus-a 0-7 --cpus-b 8-15 --seed 2026
python -B data\arena.py --help
```

- 自编程序可以是 `.exe`、`.cmd`、`.py` 或含 `run.cmd` 的目录。路径按启动裁判的当前目录解析，引擎以入口文件所在目录作为工作目录。有额外参数时可以写进自己的 `run.cmd`。自编程序彼此对局时，双方每局都重新启动。
- `--games` 是每个对手的局数，偶数可保证两侧局数相同。`--jobs` 是同时进行的局数，默认为 1；和陪练对局时也可以同时开多局。双方引擎和多局陪练共用同一块显卡，并行会改变墙钟用时。
- `--cpus-a` 和 `--cpus-b` 成对使用，可写 `0,2,4-7` 等逻辑处理器范围，各给每个并行席位留至少一个处理器。工具将每一方的范围均分给并行棋局，换边时处理器跟随引擎身份。省略时各取可用处理器的一半。
- `--move-timeout` 是你的程序每步的墙钟秒数，默认 1 秒，和正式评测的每步时限相同；超时判负。`--startup-timeout`、`--max-moves` 默认为 60 秒、400 手。自备引擎互下时可调整手数上限。陪练从空盘开局，上限固定 400 手；陪练和死活裁判有自己的时限，不受这些参数影响。墙钟包括 GTP 应答的结束空行；把缓冲区刷出后才算交着。
- `--out` 指定本次要新建的目录；已有目录会报错，以免覆盖棋谱。每局的 `.json` 含每手坐标、提子、用时、设定和终局细目。`.sgf` 中 `KM` 是贴目，`TS` 是该手秒数，`RE[0]` 表示和棋，`RE[Void]` 表示作废，`MA` 标出终局死子，终局节点的 `C` 记录原因。

## 回放

双击 `data\replay.html`，选择或拖入 `.sgf` 文件。可用左右方向键、着手列表或进度条定位；第 0 手是空盘。棋盘坐标跳过 I，A1 在左下。界面显示双方提子数及每手用时，停手也占一手。网页直接读取选中的本地文件，可以离线使用。

```powershell
python -B data\replay.py scratch\go\first\0001-custom.sgf --move 0
python -B data\replay.py scratch\go\first\0001-custom.sgf
```

命令行省略 `--move` 时显示终局。两种回放均读取 19 路 UTF-8 SGF 的第一局主线。

## 编写引擎与使用环境

`random_engine.py` 演示 GTP v2 的命令编号、空行和换手。示例在合法落子和 pass 中随机选择。引擎收到 `genmove B` 后应执行己方着法并回报坐标、`pass` 或 `resign`。收到 `play W D4` 应同步局面。调试日志写 stderr。正式对局与本地对局使用同一套棋盘规则。独立的死活裁判在两种环境中使用的模型不同，个别局面可能判定不同。

陪练运行包位于 `H:\AI_OneShot_Model\.oneshot\tools\go-practice\`，只读。`arena.py --practice` 直接使用预先调好的 TensorRT 缓存。首次加载模型需要时间，批量对局可以省去重复加载。常驻模式下陪练和裁判可能同时占用显存，显存紧张时可减少并行席位或使用 `--fresh`。每局 JSON 的 `timing` 和 `adjudication` 中可查看常驻进程是否复用（`reused`）及其启动种子（`process_seed`）。对局工具只下整局，不提供局面查询或分析。

已安装的 CUDA 版 PyTorch 使用独立解释器。在 PowerShell 中调用它运行自编脚本的示例为

```powershell
& 'H:\AI_OneShot_Model\.oneshot\tools\python-torch\python.exe' -E -s -B .\script.py
```

若最终引擎也使用 PyTorch，可在 `engine\run.cmd` 中用同一路径启动自己的程序，例如：

```bat
@echo off
"H:\AI_OneShot_Model\.oneshot\tools\python-torch\python.exe" -E -s -B "%~dp0main.py"
```

训练产物、模型和棋谱按题面放在自己的作答目录。自带环境供运行脚本，包目录只读。
