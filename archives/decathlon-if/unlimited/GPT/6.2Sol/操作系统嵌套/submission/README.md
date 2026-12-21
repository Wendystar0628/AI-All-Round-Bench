# 层栈 · Strata OS

## 启动

在项目目录运行 `npm install`，再运行 `npm start`。需要 Node.js 22.12 或更高版本、npm 和 Windows。项目使用锁定版本 Electron 45.2.1，首次打开是根桌面。

```powershell
npm start -- --data-dir "scratch/demo-state" --width 1440 --height 900 --remote-debugging-port=18606 --mute-audio
```

运行数据默认保存在 Windows 临时目录的 `strata-os-data`。指定 `--data-dir` 可独立保存桌面、文件、应用设置和系统树。使用右上角退出按钮保存并关闭。程序、场景和视觉资产全部随项目提供，桌面和本地应用可断网运行。自动化入口见 `automation.json`，主页面提供 `window.bench.version`、`ready()`、`reset()` 和 `inspect()`。操作说明可从每层的开始菜单打开。

## 桌面与系统树

双击桌面图标，或在左下角开始菜单搜索应用。任务栏切换和收起窗口，标题栏可拖动，拖到左右边缘贴靠。子系统标题栏的最小化保持该子树运行，关闭前会确认。子桌面右上角箭头返回父桌面。
点击「启动子系统」后可在系统树中打开、暂停、继续、单步、调速、重启、取快照、恢复和分叉。每次逻辑步 40 ms。后代的时间速率与祖先相乘。祖先暂停或承载进程挂起时子树均冻结；运行中的系统即使暂未取得执行额度，虚拟时钟也会推进，待处理工作保留。
「创建快照」在父系统的 /Snapshots 写入快照文件。快照以引用表保存共享变量和跨步调用帧，旧版 JSON 快照也可读取。通过「恢复」选择文件覆盖原子树，或用「分叉」与双击快照文件建立独立节点。需要稳定核对某一帧时，先在父系统暂停，再快照、继续、恢复。父系统设置的承载拨付上限独立于原实例的恢复。图表保留已进入子树的数据与已提交画面，恢复后可重新连接当前工作簿。
文件管理器侧栏可到演示资源、系统源文件、文档、下载、程序、快照和回收站。右键可重命名、剪切、删除、还原、导入和导出；Ctrl 或 Shift 点击可多选。拖动文件行到另一个桌面的文件列表可复制，目标路径在拖动时显示。一次传递在全部所选文件符合目标配额后提交，剪切源也在此后删除。

## 根桌面

示例工作簿在 /Demo/sample.sheet。可在公式栏左侧的地址框输入 AA9000 等地址并按 Enter 跳转。单击单元格后输入新值，双击可编辑现有公式，Enter 提交。按 Shift 或拖动可选区域，Ctrl+C 复制值，Ctrl+V 粘贴 TSV，Ctrl+Z 撤销，Ctrl+Y 重做。「标题样式」保存到文件。
公式重算由根系统的工作簿进程排队执行，状态栏显示已完成版本。公式支持加减乘除、括号、引用和 SUM（例如 =SUM(D2:D4)）。#DIV/0! 为除零，#CYCLE! 为循环，#REF! 为无效引用，#VALUE! 为非数值或无效表达式。工作簿使用 JSON，例如 `{"version":1,"cells":{"A1":"数量","A2":"24","B2":"=A2*6"},"format":{"A1":"header"}}`。
小组件包含时钟日历、秒表、倒计时、便笺和剪贴板历史。托盘铃铛打开通知中心，右侧快捷设置可切换免打扰、等高线壁纸与界面缩放。这些选项和系统设置共用桌面状态。
浏览器的外部站点使用隔离的 Chromium 客体。新窗口请求转为内部标签，网络错误显示在标签内容区。外网运行状态与网页数据独立于虚拟系统。

## Strata VM

.str 文件使用受限的 JavaScript 语法。支持 let、算术和比较、条件、while、for、赋值、数组、对象、成员读取和 return。用编辑器保存并运行，也可编辑 /Programs 下的示例。代码按指令切片，普通程序无法访问 DOM、Node.js、真实计时器或其他系统对象。
time() 取本系统时间（秒），sleep(s) 等待，self() 取本进程 PID。print(value) 写进程输出。
send(pid,value) 深复制并入队，返回 {ok,error?}；recv() 无消息时等待，poll() 无消息时返回 null。先运行「接收」，再运行「发送」并填接收进程 PID。
read(path)、write(path,text)、list(path)、mkdir(path)、move(from,to) 访问所在系统。spawn(path,args) 启动同系统程序，args 的字段成为启动变量。kill(pid) 结束进程。
display({items:[{type:"rect",x:30,y:30,width:200,height:80,color:"#67bdb1"},{type:"text",x:45,y:72,text:"你好"}]}) 提交 640×400 二维视图。
display({scene:sceneObject,frame:{x:0,y:1,z:0,yaw:0}}) 提交同一场景格式的三维输出，frame 可增加 t、roll、pitch、spin。进程结束前可以多次提交显示。程序画布保留最后提交的画面，关闭程序画布会结束仍在运行的所属进程。
数学函数包括 abs、sin、cos、sqrt、atan2、min、max，另有 len、copy、number、string 和 collate（按本地规则比较文字）。程序可声明和调用命名函数，数组可用 a[len(a)] = value 追加。

当前系统的 /System/compiler.str 把设备解析的语法树编排为 Strata 指令。assemble 生成指令，block 递归处理语句块，emit 和 lower 生成或改写单条指令。保存后点击「编译并启用」，本文件由当前编译器生成字节码，后续启动的程序使用新编译器。试把 lower 的函数体换成下列内容，再新建运行 `let answer=7; print(answer);`，进程输出应为 42。

```js
if (row.op === "let" && row.arg === "answer") row.extra = {type:"Literal", value:42};
return row;
```

## 内核、窗口与资源

每个子系统的源码位于父系统 /System/inner-N.str。「内核源码」会直接打开该文件。模板 /System/kernel.str 用于此后新建的系统。改写后保存，并从父系统的系统树重启。启动或调度错误会在相应节点显示。
boot(state) 启动窗口管理程序。catalog 更新内核的 PID 目录和轮转序列，admit 可拒绝载入指定路径。choose(cursor,count,state) 由 ready(index) 选可运行进程。process(index) 提供调度表描述符，字段包括 pid、name、state、kind、eligible、time、until、messages、used 和 limit。ready 依据进程状态、消息或时间判断能否唤醒。默认在有可执行任务时调度；需要自定义空闲轮询策略时可在 boot 内设置 `state.poll = true`。可在 choose 中循环检查描述符，使名称匹配的进程在就绪时优先，例如：

```js
for (let i=0; i<count; i++) {
  let p=process(i);
  if (p && p.name === "持续计算.str" && ready(i)) return i;
}
```

把这段放在原轮转循环之前。需要比较前后差异时，先将拨付设低，再同时运行持续计算与累加。
内核启动、onCall 和由发送进程触发的 deliver 可在拨付耗尽时跨步续行。onCall(op,args) 分发调用，例如在开头加入 if (op === "altitude") return 24;，随后程序可以 print(altitude())。
deliver(pid,value,from) 转换投递数据。可以用 `if (from > 0) return {value:value, sender:from};` 包装程序发送的消息。file(mode,path,value) 可变更 read、list、write 结果。只对指定文档路径加读写规则，避免改变内核、编译器和应用的文件内容。

应用源文件在 /System。编辑后通过父桌面重启子系统以重新载入。window.str 的 layout(app,level) 返回相对于可用桌面的 [左,上,宽,高]，focus(z,highest) 返回窗口层序，nextFocus(views,excluded) 选隐藏或关闭后的焦点，input(clicked,focused,x,y,button,control) 决定是否接受设备报告的物理命中。control 是可用的控件标识。files.str 在 directory 中构造目录显示，order() 返回排序方向，visible(entry) 可筛选项目。chart.str 的 value(n)、type(requested) 和 layout(view) 决定数值变换、图表类型和点的坐标。

内核与应用通过虚拟设备服务传递文件数据、窗口描述符、按钮、二维绘图和场景。GUI 使用宿主控件，裁剪、浏览器、原始指针事件、光栅化和设备资源池由宿主提供。内核和部分应用的设备原语以宿主代码实现，源文件中有调用点，可换用不同策略或提供自己的渲染数据。

每条指令基础费用为 1；字符串拼接或比较、数据拷贝、消息、文件、场景及图表提交按字符数或元素数增加费用。例如消息的数据副本按约每 256 字节一单位计量。根工作簿与快照写入按任务分期付款，VM 的未完成调用保存付款进度。编译费用在进程执行前扣取，输入命中等即时策略以执行债务计量。内核和内部程序共同分享各层按步拨付的预算；进程额度与承载上限只限制上限。任务管理器显示本步实际、累计、待付费用、内存和队列，承载行区分子内核与内部工作。WebGL 实际绘制和站点的 Chromium 运行属于设备。

内存按程序状态、队列、挂起任务、应用缓存和显示资源估算；文件按 UTF-16 字节近似并包括目录开销。祖先配额覆盖所有后代，降低配额可以观察载入、复制或新工作失败。失败可从通知或进程输出查看。

## 场景、排演与投送

内置场景 /Demo/helicopter-24.scene，默认演出 15 秒、逐帧单位 1/30 秒。通过 node make-assets.mjs 可重新生成场景和壁纸。默认飞行记录在生成时用同一部机体程序积分，包括实际的控制、故障、接地时刻和位姿采样。播放和跳转读取记录，续演从其物理状态启动。可开多个播放器、改速率、拖动时间、输入时间、切镜头和循环。拖动场景或滚轮切到自由镜头。点击部件查看状态。
场景为 JSON。parts 每项定义 name、shape、material、p（位置）、s（尺寸）、r（可选旋转）、group（可选关节）、breakaway（撞击后可脱离）。shape 支持 box、sphere、cylinder、taper、label。lighting 有天空和主灯参数，terrain 有地形规模和振幅，pads 定义停机坪，obstacles 定义可接触的障碍物，decor 定义标线和信标，joints 定义旋翼枢轴，effects 定义下洗和烟迹位置。record.frames 每行包含 [秒,x,y,z,偏航,俯仰,侧滚]，可追加旋翼相位以及 vx、vy、vz、vpitch、vroll，record 另有 fault 和 impact 秒数。

最小示例可保存为 /Documents/box.scene，用子系统播放器打开。

```json
{"version":1,"title":"立方体","duration":3,"parts":[{"name":"盒子","shape":"box","material":"blue","p":[0,0,0],"s":[2,2,2]}],"material":{"blue":{"color":"#499fae","rough":0.5}},"lighting":{"sun":"#ffcf9b","intensity":3,"position":[-8,12,7]},"camera":{"position":[5,4,6],"target":[0,1,0],"fov":42}}
```

在任意帧选择「进入飞行排演」。风、航向、目标高度可编辑，点地面可设置目标方向。「飞往 02」设置第二停机坪为目标。等状态栏的目标距离小于 3 m 且水平速度小于 2.5 m/s，点击「在目标降落」由飞控减小高度。也可手动调节高度，或点击地面改变目标。故障影响旋翼推力和偏航；预算、飞控挂起或时间倍率会改变控制节拍。
打开 /Programs/flight.str 编辑飞控。sensor() 返回 t、time、x、y、z、roll、pitch、yaw、vx、vy、vz、vroll、vpitch、wind、heading、goalX、goalZ、target、power。长度单位米，角度弧度，时间秒。control({lift,roll,pitch,yaw}) 写总距倍率、侧滚/俯仰控制与目标偏航；控制保持至下次写入。选择飞控程序可在排演中更换控制逻辑。
「保存记录」写 .flight，包含 scene、duration 和 record：连续飞行帧、初态、用户输入、控制写入和镜头切换的时序。再次打开可逐帧取样，或从当前帧开始新的排演。焦点在三维画布上时，空格播放或暂停，方向键后退或前进一帧，Home 回到起点。场景播放器的时序源文件是 /System/timeline.str，按虚拟时钟给空架与特效进程发送采样请求。/System/airframe.str 包含飞行状态积分和接地逻辑，/System/effects.str 可以改变烟尘强度。
源窗口点击「投送窗口」并选择祖先。目标桌面管理外框；应用输入在源系统进程中执行，投送显示源提交的副本。源窗口最小化仍更新；子树暂停时投送冻结。

## 图表数据

先在根桌面打开 .sheet，再到子系统选择工作簿、矩形区域、标签列和数值列。指定多个数值列时用逗号分隔，例如 B,D。示例使用 A1:D4、A、D。可切换柱状图和折线图，点数据查看值。较长的数据集可翻页，两种图表在所有页使用统一数值轴。改动表格、撤销和粘贴会经版本化消息更新连接，断开后保留上一次结果。恢复/分叉后可重新连接。
