# Nested OS 操作说明

> 一套可以递归创建子系统的桌面操作系统。根系统提供日常应用与真实 Chromium 浏览器；每个子系统由父系统文件系统中的内核程序真实运行。

## 1. 快速开始

- 默认桌面为根系统 `outer`。任务栏中的 **＋ 子系统** 按钮或开始菜单里的“新建直属子系统”会创建 `inner-1`、`inner-2` 等实例。
- 每个实例都有独立的桌面、任务栏、开始菜单、窗口、进程表、虚拟时钟、消息队列、文件系统与配额。
- 在父系统打开 **任务管理器** 可以暂停、继续、单步、调速、重启、关闭直属子系统，也可创建快照、恢复或分叉，以及打开内核源文件。

## 2. 桌面与窗口

- 桌面图标单击选中、双击打开；右键桌面空白处或图标可打开对应的上下文菜单。
- 开始菜单支持搜索应用、启动应用、新建直属子系统与打开操作说明。
- 窗口支持拖动标题栏、八方向边缘缩放、最小化、最大化、关闭、左右半屏贴靠与双击标题栏最大化。最小化不停止程序。
- 关闭子系统的系统窗口会先确认是否停止整棵子树。关闭投送窗口只取消该视图，源应用继续运行。

## 3. 程序格式（.nprog）

程序是 UTF-8 文本文件，使用 NestedOS 程序语言。支持 `let`、赋值、`if/else`、`while`、`break/continue`、`proc`、`syscall`、数组与对象字面量、常见算术和逻辑运算，以及 `sys.*` 系统接口。

```text
program hello v1

let n = 5;
let i = 1;
while (i <= n) {
  sys.print("hello " + i + " at " + sys.time());
  i = i + 1;
}
```

### 系统接口

| 接口 | 说明 |
|---|---|
| `sys.time()` | 读取本系统虚拟时钟（秒） |
| `sys.sleep(ms)` | 等待指定虚拟时长；恢复后继续 |
| `sys.yield()` | 让出当前逻辑步 |
| `sys.pid()` | 取得自身 PID |
| `sys.spawn(path, ...args)` | 启动本系统文件中的程序，返回新 PID 或 -1 |
| `sys.kill(pid)` | 结束本系统内的普通进程 |
| `sys.send(pid, value)` | 向指定进程发送消息；目标不存在返回 false |
| `sys.recv()` | 接收消息；队列为空时等待，消息到达后继续 |
| `sys.tryRecv()` | 非阻塞接收，没有消息返回 null |
| `sys.read(path)` / `sys.write(path, text)` | 读写本系统文件；失败返回 null/false 并记录错误 |
| `sys.list(path)` / `sys.exists(path)` | 目录项与存在性 |
| `sys.alloc(kb)` / `sys.free(kb)` | 申请/释放本进程的额外内存额度 |
| `sys.setPriority(n)` | 调整本进程优先级（供 priority 调度策略使用） |
| `sys.call(name, ...args)` | 调用内核程序定义的自定义 `syscall` |
| `sys.sensors()` | 飞控专用：读取带时间戳的飞行传感器 |
| `sys.control(c, roll, pitch, yaw)` | 飞控专用：写入总距与周期变距/尾桨控制量 |
| `sys.draw(spec)` | 向所属编辑器显示区域提交二维图形描述（可复制数据，不传宿主画布） |
| `sys.scene(pathOrResource, state)` | 提交三维场景资源（本系统路径或 `nested-scene-v1` 对象）与状态数据副本 |
| `sys.clearDisplay()` | 清除当前进程最近一次显示提交 |
| `sys.print(...)` | 输出到编辑器控制台 |
| `sys.exit(code)` | 以退出码结束程序 |

程序在系统的执行环境中运行：每 1 个逻辑工作单位最多执行 8 条栈式字节码指令。持续循环只能消耗本进程的配额，到期后调度器会切换到其他进程。

### 程序显示接口

程序不接触宿主 DOM。`sys.draw(spec)` 把一个纯数据对象交给显示接口，显示设备将图形绘制到运行该程序的编辑器“程序显示提交”区域；`sys.scene(...)` 提交三维场景资源与状态副本，由同一个 WebGL 显示设备绘制。提交会复制数据并按内存/提交规模计入所属系统；显示不会反向改变程序状态。

`spec` 的 `width` / `height` 为逻辑画布尺寸（默认 640×360），`background` 为背景色，`shapes` 为图元数组（最多 128 个）。支持：

- `{ type: "rect", x, y, w, h, radius, fill, stroke, lineWidth, opacity }`
- `{ type: "circle" | "ellipse", cx, cy, r, rx, ry, fill, stroke, lineWidth }`
- `{ type: "line", x1, y1, x2, y2, stroke, lineWidth }`
- `{ type: "poly", points: [[x, y], ...], closed, fill, stroke, lineWidth }`
- `{ type: "text", x, y, text, size, weight, align, baseline, fill }`

预置的 `/Programs/display-demo.nprog` 循环调用 `sys.draw` 演示动画圆环、进度条和文字；`/Programs/scene-display.nprog` 使用 `sys.scene("/Demo/minimal.scene", { t: ... })` 演示三维场景提交。运行后编辑器下方会出现显示面板及提交序号、尺寸和虚拟时间。飞控的 `sys.sensors` / `sys.control` 也通过同一系统接口机制分发；若内存配额不足，`sys.draw` / `sys.scene` 会抛出可处理的程序错误。

## 4. 可改写的内核程序

每个子系统对应父系统文件系统中的内核源文件：

```text
父系统: /Kernels/inner-1.kernel
```

在父系统的任务管理器中点击 `kernel-open`（内核）或直接打开该文件，在编辑器修改保存后，点击“重启”即生效。

内核的 `proc main()` 入口会在每次装载/重启时由解释器执行一次，其输出与规则程序最近处理的事件可在任务管理器的“内核程序与运行规则”区域查看。

内核支持以下 `setting`：

| 配置 | 取值 | 实际效果 |
|---|---|---|
| `scheduler` | `round-robin` / `priority` / `shortest-remaining` / `fifo` / `weighted` | 改变子系统内部的进程选择顺序 |
| `message_mode` | `fifo` / `lifo` / `priority` | 改变接收进程取得消息的顺序 |
| `message_prefix` | 字符串 | 给发送的字符串消息加前缀，接收方得到修改后的值 |
| `message_limit` | 数字 | 单进程消息队列上限 |
| `file_sort` | `name-asc` / `name-desc` / `size-desc` / `newest` / `extension` | 改变文件管理器默认排序 |
| `time_step` | 秒 | 父系统“单步”时推进的固定逻辑时间步 |

内核中还可以添加自定义系统调用：

```text
syscall boost(x) {
  return x * 2 + 1;
}
```

程序里用 `sys.call("boost", 20)` 调用，返回 `41`。如果内核语法错误或配置值非法，该子系统显示内核错误并停止，父系统与兄弟系统不受影响；修正内核后重启即可恢复。

### 窗口管理、文件管理与图表程序

- `/System/window-manager.nprog`：`stacking`（`focus` / `spawn` 层叠）、`focus`（`last-focused` / `first-opened`）、`hit`（`topmost` / `bottom-up` 命中）、`snap` 与双击标题栏最大化开关。内核启动时会把“窗口管理 · 规则程序”载入为受调度的服务进程；创建、聚焦、最小化、还原、最大化、关闭窗口都会向它投递消息并在进程表计入实际工作单位。
- `/Programs/file-manager.nprog`：`sort`、`show_hidden`、`delete_mode`（`trash` / `purge`）、`confirm_drop`（`false` 时跨层同名文件直接覆盖，不弹出取消/保留两者/覆盖确认）。“文件管理 · 规则程序”由内核启动为服务进程；每个文件管理窗口的目录读取、导航与刷新都会向它投递消息并计入工作量。
- `/Programs/chart-workbench.nprog`：`aggregation`（`sum` / `avg` / `max` / `count`）、`animation_ms`、`bar_gap`、`palette`、`grid`、`show_values`。
- `/System/compiler.nprog`：`optimize_constants = true` 会在编译期折叠数字常量表达式，减少实际字节码指令与逻辑工作量；`strict = true` 拒绝没有入口的程序。修改保存并点击“编译”即写入 `/System/cache/*.nbyte`，之后启动的程序使用新的编译规则。
- 上述程序文件均可在系统编辑器中直接改写并保存；改写为另一个同类型程序（保留相应 `setting` / 声明）并重启或重开应用后即按新规则运行。每次重启实例都会重新读取这些文件。

## 5. 预算、配额与调度

- 逻辑步长：根系统每 **40 ms** 推进一个逻辑步，每步总预算默认 **80 单位**（可在任务管理器调整）。
- 根系统每 5 个发往子系统的承载单位保留 1 单位为边界开销，因此每层约 80% 的额度继续下传；兄弟子树共享父系统剩余预算。
- 一个单位用于：8 条字节码指令、一个模拟步、一段应用服务处理，或一项按规模计费的表格/文件工作。
- 进程额度、子系统拨付上限、时间速率、内存配额（MB）与存储配额（KB）都在任务管理器中设置。额度是可用上限，不增加总预算。
- 暂停一个实例会停止整个子树的时钟、进程与显示提交；后代保留各自暂停状态；继续时不补进暂停期间的时间。单步只推进一个固定的逻辑时间步（默认 0.10 秒）。
- 时间速率与预算独立：调快时间不会补发预算，因此持续计算与飞控会更快耗尽本步机会。
- 宿主真实绘制、WebGL 提交到 2D 合成设备、Chromium 网页执行与网络读取不计入逻辑预算；浏览器网页视图在根任务管理器中单独列出。

## 6. 飞控与飞行排演

飞控是子系统中的普通程序 `/Programs/flight-control.nprog`。排演时它作为被调度的飞控进程运行，以 25 ms（虚拟时间）为周期请求执行：

```text
let s = sys.sensors();
sys.control(collective, roll, pitch, yaw);
```

`sys.sensors()` 返回的对象包含：`x y z alt vx vy vz roll pitch yaw rollRate pitchRate yawRate rotor onGround crashed landed fault healthBody healthTail healthMain healthEngine windX windZ targetHeading padA padB` 等字段。

`sys.control` 的总距范围 `0..1.18`，`roll / pitch / yaw` 范围 `-1..1`。控制量保持到下一次写入；错过的控制周期不会补发。系统逻辑步固定为 40 ms，因此默认配置下飞控通常在下一个逻辑步写入（约每 40 ms 一次）；预算竞争或调低拨付会拉长控制周期，飞控仍有概率在更晚的逻辑步写入。飞控程序会读取目标航向并朝 02 号停机坪飞行、悬停与降落，也可以自行替换为新的 `.nprog` 程序。

排演面板中的风速、目标航向、故障触发时机与飞控程序选择都真实影响模拟。降低祖先拨付、增加持续计算或提高时间速率，会让飞控写入周期变长，机体抖动直至发散坠毁；及时恢复可以拉回。排演记录保存场景资源、初态、实际输入、控制写入时序与检查点，重开后可在任意位置回放与继续排演；系统快照则保存整棵子树。

## 7. 场景资源与播放器

场景资源格式为 `nested-scene-v1` JSON，包含环境、地形高度函数、停机坪、障碍物、树木、材质、模型部件层级、相机、预置飞行记录、故障事件与阶段说明。播放器和显示设备代码不内置这架直升机，完全按照资源文件构建；修改地形、障碍或模型后重新打开就会改变画面与碰撞结果。

最小合法场景示例：

```json
{
  "format": "nested-scene-v1", "id": "minimal", "name": "最小场景",
  "duration": 4, "fps": 30, "simulated": false,
  "environment": { "skyTop": "#070a18", "skyMid": "#1a2045", "skyHorizon": "#39406f" },
  "terrain": { "base": 0, "size": 80, "segments": 2, "hills": [] },
  "materials": { "yellow": { "color": "#ffc42e", "roughness": 0.4 } },
  "model": { "parts": [
    { "name": "box", "label": "示例方块", "group": "body", "shape": "box", "size": [2,2,2], "pos": [0,1,0], "mat": "yellow" }
  ]},
  "cameras": { "show": { "pos": [5.6,4.2,7.2], "target": [0,1,0], "fov": 42 } },
  "show": { "title": "最小场景", "duration": 4 }
}
```

播放器固定取样帧率为 **30 FPS**，物理步长为 1/60 秒。支持播放、暂停、继续、停止回到开头、重播、逐帧、循环、拖动/输入时间跳转、0.25×~4× 速率与镜头切换。跳转和逐帧先由场景进程在预算内补算到完整目标时刻，再一次性提交画面；预算不足时保留进度并继续计算。

播放器由“时序 / 飞行场景 / 环境特效”三个协作进程组成，排演时另有飞控进程。挂起某个服务进程只停止它负责的更新；关闭窗口或结束任一核心进程会结束源应用并取消其投送。

## 8. 跨层窗口投送

- 在源播放器或图表窗口的标题栏点击投送按钮，选择任一祖先桌面（包括直接投送到根系统 `outer`）。
- 每个源窗口至多对应一个投送窗口；再次投送会聚焦已有投送窗口。
- 投送窗口归目标桌面所有，支持标准窗口操作；应用状态与计算始终留在源系统，输入通过源系统的消息队列处理，只执行一次。
- 源系统或其祖先暂停时，投送内容冻结、控件禁用并提示原因；目标桌面的其他窗口仍可使用。最小化源桌面或源窗口不会停止投送更新。
- 投送播放器支持播放、暂停、跳转、镜头、点选等全部控件；投送图表支持类型切换、悬停/点选数据点，并可在投送窗口直接修改区域与数值列（会重新连接并取得源工作簿当前完整选区）。
- 关闭投送只取消视图；关闭源窗口、结束源应用或停止子树会结束对应投送并给出反馈。
- 三维场景与图表都向显示设备提交可复制数据，由目标视图按自己的画布尺寸重新取景/绘制，不伸展源画面。

## 9. 实时数据与图表

1. 根系统打开一个已保存或新建的 `.sheet` 工作簿。
2. 子系统打开“图表工作台”，选择数据源工作簿、区域（如 `A1:D4`）、标签列（如 `A`）与数值列（如 `D` 或 `B,D`），点击“连接”。
3. 建立连接先取得所选区域当前完整值；之后根系统每次提交单元格、区域编辑、粘贴、撤销或重做并完成公式重算，都会发布新的完整版本。
4. 数据接收进程与图表更新进程职责分离，各自参与调度；图表过渡使用子系统虚拟时间。
5. 暂停目标子树时根系统仍可编辑，更新按序暂存在根系统数据服务；恢复后按序交付。断开连接后图表不再变化；关闭源工作簿会提示数据源已关闭并保留最后数据。
6. 快照恢复/分叉后图表保留缓存与已处理版本，连接进入“已恢复，待重新连接”，由用户重新连接取得新版本。

工作簿格式为 `nested-sheet-v1` JSON。公式支持四则运算、括号、单元格/区域引用、`SUM`、`AVERAGE`、`MIN`、`MAX`、`COUNT`、`ROUND`、`ABS`、`IF`，错误以 `#DIV/0!`、`#引用!`、`#循环!`、`#语法!` 明确显示。

## 10. 快照、恢复与分叉

- 在父系统任务管理器的直属子系统行点击“快照”，会把该实例及全部后代的系统树、内核程序、进程与变量、消息、未完成工作、虚拟时间、文件、桌面、窗口、播放器/排演/图表状态与随机状态保存为父系统 `/Snapshots/*.snapshot` 文件。
- “恢复”用快照替换原实例并清空旧运行状态；“分叉”在父系统中新建一组 `inner-N` 身份，内部引用映射到新子树，原子树保持不变。
- 范围外的系统、文件与投送外框不受影响；范围外的投送窗口仍对应源窗口逻辑身份，源窗口在恢复后不存在则投送结束。
- 快照可在任务管理器中导出到本机，并在作品重启后从本机导入；根系统的快照文件随数据目录保存。

## 11. 浏览器边界

根系统浏览器使用真实 Chromium 内核渲染网页。每个标签是独立页面，标签切换保留各自 URL、标题与页面状态；`window.open` 被拦截并在浏览器内部新建标签。窗口外框、标签栏与地址栏由根系统自制界面提供。网页视图被裁剪在所属窗口内，遵循最小化、遮挡与焦点规则；关闭标签/浏览器/从任务管理器结束浏览器都会释放对应页面。网页无法访问宿主文件系统、Node.js 或系统内部对象。外部网页按真实时间与网络运行，不纳入虚拟时钟与快照。

## 12. 自动化标识与接口

根系统渲染上下文提供 `window.bench.version`（1）、`await window.bench.ready()`、`await window.bench.reset()` 与 `await window.bench.inspect()`。`inspect()` 返回 `systems / windows / browsers / players / charts / projections` 数组。关键控件均带稳定的 `data-testid`，并标注 `data-system-id`；属于应用窗口的控件标注 `data-window-id`。投送窗口的 `data-system-id` 为目标桌面，容器带 `data-app-id="projection"` 及 `data-source-*` 属性。

启动参数支持 `--data-dir <dir>`、`--width <px>`、`--height <px>`；不同数据目录彼此独立，不写入项目源码目录。
