# 给三道题的 WSL 作答工具分配资源

[wsl_limit.py](wsl_limit.py) 用于驱动板、双艇竞速、系统优化的**作答与公开练习**。由主持复测的 AI 在受测账户的同一个 WSL 发行版配置。保留[作答条件](作答条件.md)规定的模型作答时长。正式对局、正式仿真、原版与答卷的性能测量都走各题判卷入口，不套这层启动器。

| 任务键 | Linux 侧选用的虚拟处理器 | Windows 与 WSL 合计内存 |
|---|---:|---:|
| `hardware` | 4，优先分散到不同来宾核 | 12 GiB |
| `arena` | 6，优先分散到不同来宾核 | 12 GiB，两道分题共用 |
| `software` | 8，优先选四对来宾兄弟线程 | 16 GiB，两个工程共用 |

## 1. 主持人先查，再固定

使用 x86-64 WSL 2 的普通 Linux 账户和 Python 3.11 以上版本。把**单个脚本**放在受测账户可读、不可写的工具目录，核对与发行版摘要相同。不要开放仓库和判卷目录。以下均为外部复测者自行部署时的命令，示例假定脚本在 `/opt/retest/wsl_limit.py`。换成实际只读路径和发行版名。

~~~powershell
$distro = 'Ubuntu'
$tool = '/opt/retest/wsl_limit.py'
$key = 'hardware'
$json = wsl.exe -d $distro --exec python3 -I -B $tool inspect --task $key
if ($LASTEXITCODE -ne 0) { throw '请检查 WSL 普通账户、工具路径和可用 CPU' }
$profileWSL = $json | ConvertFrom-Json
$profileWSL
$cpus = $profileWSL.cpus -join ','
~~~

`inspect` 只读当前进程允许的 CPU 与 Linux 报告的兄弟线程。记录 `available`、`siblings`、`cpus`、`notes`，核组不足则先处理资源问题。WSL 的虚拟拓扑不能证明宿主的物理绑定、P/E 核型或独占关系。若来宾拓扑缺失，程序回退到可用编号并警告。已有同题公开负载测量时，优先用实测选定的等宽核组，通过 `--cpus` 指定，例如 `0,2,4,6` 或 `0-7`。不要直接复制 Windows 编号。

发卷前可在独立预检环境执行下段。它会启动一个短命 Python 后代，确认进程树继承相同核组和 cgroup，不调用题目程序。将 `ready` 和 `child_checked` 的回读结果与计划一起保留。脚本的诊断信息写标准错误，不占用答题工具的标准输入输出。

~~~powershell
wsl.exe -d $distro --exec python3 -I -B $tool check --task $key --cpus $cpus
if ($LASTEXITCODE -ne 0) { throw '核组或资源限制验证失败，暂不发卷' }
~~~

仅设置亲和性时使用 Linux 的 `sched_setaffinity`，效果与 `taskset -c` 相同。后代可主动改变自己的亲和性。需要限制进一步扩核时，采用下文的委托组。没有条件实施的限制如实记录。

## 2. 将本地命令写进发卷副本

把已经核验的发行版、普通账户、脚本路径、核组和适用的配额写入 `work/task.md` 的环境说明、`prompt.txt`、`resume.txt`，保留原始文件及改动记录。下列示例从**该卷工作区根目录**执行。每卷重新按上节设置 `$key` 并取 `$cpus`，将占位变量展开为实际值后再交给作答 AI。以下每次只选一条与本卷相符的命令。

~~~powershell
# 驱动板，检查环境。预检用独立副本，正式工作区不用预检输出。
wsl.exe -d $distro --exec python3 -I -B $tool run --task hardware --cpus $cpus -- python3 -B kit/tools/check.py --self-test --out work/setup

# 双艇，选手已有答卷时才执行
wsl.exe -d $distro --exec python3 -I -B $tool run --task arena --cpus $cpus -- python3 -B racing/play.py answer/racing/player.cpp --vs A --seed 42 --jobs 1

# 系统优化，须按该题说明先展开工程
wsl.exe -d $distro --exec python3 -I -B $tool run --task software --cpus $cpus -- ./linux 'cd projects/qemu && ./kit/check boot'
~~~

- 驱动板从 WSL 直接调用 `kit/tools/` 下的公开入口，覆盖同卷的检查、仿真等工具。当前 `host.py` 在非判卷分支从允许集合取四个核，限到四个后核对实际集合。Windows 脚本另起的 WSL 进程不会自动继承另一次来宾调用的限制。
- 双艇的编译和对局由同一个受限练习入口派生。Java 涂色大战在 Windows 端另按[资源限制](资源限制.md)管理。两边不可各自当作拥有独立的六核额度。
- 系统优化在[独立 WSL 作答工程](系统优化.md)展开后，给所有 `./linux` 调用加同一前缀。已有 `taskset -c <核组>` 时替换该前缀。不要绕过 `./linux`、改动只读工程、限制收卷程序或将该配置套给性能裁判。

## 3. 具备 cgroup v2 委托时才加硬限制

**没有委托权限就停在亲和性模式。** 工具不提权，不修改父组、系统服务或 WSL 全局配置。若指定了硬限制而无法执行，启动器直接报错，禁止悄悄降级。主持人负责核实已有资源管理器提供的委托范围。

输入 `--group` 的路径必须是**已委托父组下一个尚不存在的直接子组**。当前进程位于该父组的工作子组内。普通账户应能创建同级子组、迁移自己的进程，且父组已向子组开放 `cpuset`，如需速率或内存限制再分别开放 `cpu`、`memory`。使用 `inspect` 的 `current` 和资源管理器提供的范围确认，不能自动推断父组已委托。

下面示例在 WSL 普通账户 Bash 中运行。将 `PARENT` 设为实际委托父组绝对路径，`CPUS` 设为本卷的八个来宾编号。例中假设系统优化已给 Windows 侧单独限到 4 GiB，WSL 分到剩余 12 GiB。这里只演示核组和内存限制。

~~~bash
: "${PARENT:?}" "${CPUS:?}"
tool=/opt/retest/wsl_limit.py
group="$PARENT/bench-$$"
opts=(--task software --cpus "$CPUS" --group "$group" --memory-mib 12288)
python3 -I -B "$tool" inspect "${opts[@]}" &&
python3 -I -B "$tool" check "${opts[@]}" &&
python3 -I -B "$tool" run "${opts[@]}" -- ./linux 'pwd'
~~~

`inspect` 不创建组。执行 `check` 或 `run` 时，先新建临时组，回读 `cpuset.cpus.effective` 和所申请的限额，再将本次子进程移入组、设置并核对亲和性。命令结束后仅尝试移除该空组。若有残余进程或权限故障，保留现场并停止，不自动杀进程。内存选项还要求能设置 `memory.swap.max=0`。祖先组已有的更严格限制依然有效。

**每次调用各建一组。** 同一卷的 Linux 重任务应串行，或从一次受限的长期宿主派生。多次独立启动的组不能共享累计限额。Windows Job 和 Linux cgroup 的内存统计口径不同，`memory.max` 包含组内计费的文件缓存等，和 Windows 提交内存有差异。只有 Windows 端也实际限制在剩余额度、并核对两边峰值与重叠时段后，才能说明采用了分配方案。不能把两份独立限额描述成统一进程树的硬上限。

## 4. 快机可用实测估算试限速比例

优先按真实负载选更接近参考速度的核组。两端用相同的公开输入、八核或其他对应核数、相同工具链、缓存和并发条件。完成预热后，各保留至少三次**同一固定工作量**的墙钟秒数，并检查输出一致。对核组持续满载的并行部分，本机目标占比初值为 `本机耗时中位数 ÷ 参考耗时中位数`。没有配对数据、任务由 I/O 或单线程主导、无法确认饱和时，保留原预算。

~~~bash
# 演示数据，只做算术。不要把这组数字用于实际发卷。
python3 -I -B /opt/retest/wsl_limit.py advice --reference 12 11.9 12.1 --local 9 9.1 8.9 --saturated
~~~

这里 `trial_percent=75` 仅供试验。在上述 Bash 的 `opts` 后追加 `--cpu-percent 75`，用独立的公开样例重新做 `check` 和实测，记录采用与否。八个编号对应 `cpu.max=600000 100000`，即每 100 ms 的窗口内全组最多使用 600 ms CPU 时间。单线程仍可能跑满一个核。这里的百分比属于**已选核组**，不同于 Windows Job 的整机份额。慢机、缺少 `--saturated` 或建议达到 100% 时返回 `null`，不额外限速。保留作答时限、模型推理机会、裁判预算、Elo 与分数不变。
