# Nested OS

桌面端递归操作系统模拟作品。使用 Electron 45.2.1 与 Chromium WebView；初次启动显示根系统桌面，不自动播放场景。

## 启动

```powershell
npm install
npm start
```

评测式启动参数示例：

```powershell
npm start -- --data-dir ".\test-data" --width 1440 --height 900 --remote-debugging-port=18605
```

`--data-dir` 将运行文件与项目素材隔离；首次启动会把 `fixtures/` 初始化到每个系统的数据目录。`automation.json` 给出可直接替换参数的启动命令。Electron DevTools 端口可由启动参数传入。

## 桌面与系统树

图标单击选中、双击打开；桌面右键可新建子系统，开始菜单也有启动入口。任务栏用于切换和恢复窗口。窗口可拖动、缩放、最小化、最大化与关闭。

每层的进程管理器可以创建、暂停、继续、单步、重启、保存快照、恢复和分叉直属子系统。系统树从根桌面开始，深层桌面嵌在父系统窗口内。每层有自己的文件目录、虚拟时钟、执行预算和内存/存储上限。进程管理器的虚拟速率只改变虚拟时钟，不改变预算。

快照保存到父系统的 `/Snapshots/` 文件夹，包含整棵子树的程序、窗口、时钟、队列和文件状态。恢复与分叉会重新载入系统目录及回收站内容。

## 文件与程序

文件管理器支持目录导航、新建文件和文件夹、复制粘贴、删除到回收站与恢复。`.sheet` 工作簿、`.scene` 场景和 `.nos` 程序都可通过文件项双击打开。选中文件后可用“编辑所选”在文本编辑器中修改 JSON、保存并重新打开场景。桌面上的场景文件可拖入任一层文件管理器，目标系统获得独立副本。

`.nos` 是逐行指令格式，支持变量、算术、条件与循环：

```text
let total = 0
repeat 10 {
  total = total + 1
}
if total >= 10 {
  print total
}
while total < 12 {
  total = total + 1
}
wait 0.5
syscall("time.now")
print result
```

`wait` 使用系统虚拟秒；等待时间内进程不会占用执行额度。`send process:<进程ID> "消息"` 投递按值复制的消息，`receive` 在没有消息时等待。`syscall("process.self")` 将当前进程身份写入 `result`。程序只通过系统接口访问时钟、消息与应用服务。内核源文件位于父系统 `/Kernel/`，窗口管理和应用程序位于系统内 `/Programs/`；编辑内核后通过父系统的进程管理器重启对应子系统。

执行额度以实际完成的解释器指令计量；各进程轮转获得时间片，持续循环也不能独占调度器。子系统的预算和拨付受祖先剩余额度约束。应用计算与显示提交属于系统执行量；Chromium 网页执行和宿主实际 GPU 绘制不计入自定义指令预算。内存显示当前进程分配量，文件由各自系统目录隔离保存。

## 表格与图表

`.sheet` 是 JSON 单工作表，`cells` 对象以 `A1` 地址存值。公式支持 `+ - * /`、括号、单元格引用与 `SUM(A1:A4)`；公式在输入框回车后重算并发布完整提交版本。`automation.json` 中的 `/Demo/sample.sheet` 提供录制用 A1:D4 示例。

子系统图表工作台可设置区域、标签列、数值列和柱状/折线类型；连接时会把所选工作簿数据复制到子系统消息队列，源表格后续提交会发布更新。播放器与图表窗口可投送到任一祖先桌面，投送外框可单独移动、缩放和关闭，源窗口仍保留。

## 场景与排演

`.scene` 是 JSON 数据资源，不含宿主代码。时间单位为秒、角度为弧度；`model.parts` 的 `args` 按几何类型传给 Three.js，例如球体 `[半径, 水平分段, 垂直分段]`、方盒 `[宽, 高, 深]`。部件可设 `id`、`shape`、`args`、`material`、`position`、`rotation`、`scale`、`group` 和 `selectable`；材质支持颜色、粗糙度、金属度及 `checker`、`stripes`、`grid` 程序贴图。模型层级写在 `model.groups`，也可以沿用直升机资源中的 `helicopter.model`。`lights` 支持 ambient、hemisphere、directional、point 和 spot；`camera` 支持 `fov`、`position`、`target`。`performance` 是按时间排序的关键帧，可写整体 `position`/`rotation`、`phase`/`crash`，以及 `parts` 中按部件 ID 指定的局部变换；可选 `camera` 和 `cameraTarget` 关键帧驱动演出镜头。

下面是可直接保存为 `/Demo/beacon.scene` 的最小完整场景：一个球体、一盏灯和一台相机。选中文件后点“编辑所选”可在文本编辑器里调整属性，保存后回到播放器点“打开场景”重新载入。

```json
{
  "name": "Beacon Study",
  "duration": 4,
  "fps": 24,
  "model": {
    "groups": [],
    "parts": [
      {
        "id": "beacon",
        "shape": "sphere",
        "args": [1.2, 24, 16],
        "material": { "color": "#efb34d", "roughness": 0.32, "metalness": 0.15, "texture": { "type": "stripes", "colors": ["#efb34d", "#283d5a"], "count": 6, "repeat": [2, 1] } },
        "position": [0, 1, 0],
        "selectable": "Beacon Core"
      }
    ]
  },
  "lights": [
    { "type": "directional", "color": "#fff0d0", "intensity": 3, "position": [4, 8, 6] }
  ],
  "camera": { "fov": 45, "position": [5, 4, 7], "target": [0, 1, 0] },
  "environment": { "terrain": "test range", "skyColor": "#1e4264", "fogColor": "#7ba3c9", "groundColor": "#334450", "helipads": [], "hangar": false, "treeCount": 0 },
  "effects": { "debrisCount": 0, "smokeCount": 0 },
  "performance": [
    { "t": 0, "phase": "ready", "position": [0, 1, 0], "rotation": [0, 0, 0] },
    { "t": 4, "phase": "complete", "position": [0, 1, 0], "rotation": [0, 6.283, 0] }
  ]
}
```

Three.js 设备使用单一 WebGL 上下文绘制所有场景实例；窗口每次取样由播放器位置与场景状态决定。播放器支持播放、暂停、逐帧、循环、定位、速率与演出/跟随/自由镜头。点击场景中的部件会显示其名称和状态；排演中点地面可指定目标航向。

排演会启动 `/Programs/flight-control.nos` 飞控进程；风、航向和故障时机影响演进状态。保存的 `.record.json` 记录包含场景副本、飞行帧、输入和控制量，位于系统 `/Documents/`；双击记录可跳转和回放，选择时间后可从该处继续排演。默认演出 15 秒，紫黄 24 号直升机经过起飞、巡航、失控、撞击和余波。

## 浏览器与自动化

根系统内置 Chromium WebView，支持真实外站、多标签、地址导航、前进/后退、刷新和停止；标签在桌面窗口操作后保留页面状态。WebView 使用独立持久化分区，不暴露 Node 或宿主文件系统，且默认静音。`automation.json` 启动参数也带 `--mute-audio`。

主渲染页面提供 `window.bench.version`、`await window.bench.ready()`、`await window.bench.reset()` 和 `await window.bench.inspect()`。`reset()` 只清理当前 `--data-dir` 的测试数据并恢复预置素材；`inspect()` 返回系统、窗口、网页、播放器、图表和投送状态。桌面控件提供题面规定的 `data-testid`、系统 ID 与窗口 ID。
