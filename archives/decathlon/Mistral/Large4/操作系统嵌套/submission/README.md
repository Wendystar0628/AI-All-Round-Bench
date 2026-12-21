# Nested OS —— 嵌套图形操作系统

桌面端嵌套图形操作系统：根系统提供日常桌面、电子表格、小组件与内嵌 Chromium 的浏览器；
系统内可继续启动系统，形成多级桌面与并行分支的系统树（支持四层及以上）。
子系统由程序驱动：内核、窗口管理、应用都是子系统文件系统里的 MiniLang 程序，
由父系统中的承载进程真实加载执行，改写源文件并重启后按新规则运行。

## 启动

```bat
npm install        REM 仅首次需要（Electron 45.2.1 已在本机备好）
npm start
```

启动入口：`package.json` 的 `scripts.start` → `electron .`（主进程 `main.js`）。

可选参数（也可写在 automation.json 的 launch 中）：

```bat
npm start -- --data-dir <独立测试数据目录> --width 1600 --height 900 --remote-debugging-port=18767
```

- `--data-dir`：独立数据目录（各目录互不影响，运行数据不写回源码目录；默认在用户目录下）
- `--width/--height`：主窗口客户区尺寸
- `--remote-debugging-port`：CDP 调试端口（供自动化检查）

主窗口标题：`Nested OS`。自动化约定见根目录 `automation.json`；渲染进程提供
`window.bench`（version/ready/reset/inspect）。

## 目录结构

```
main.js               Electron 主进程（窗口、参数）
automation.json       录制约定（启动命令、窗口定位、素材清单、bench 接口）
README.md             本说明
renderer/
  index.html          入口页
  styles.css          界面样式
  js/vm.js            MiniLang 语言：词法/语法/字节码编译/可快照虚拟机
  js/sys.js           宿主核心：系统树、逐级预算调度、虚拟时钟、文件系统、快照
  js/ui.js            根系统桌面与全局装配（根窗口管理、投送、图表管线、bench）
  js/sysview.js       子系统桌面渲染（按内核程序提交的视图/窗口数据绘制）
  js/rootapps.js      根系统应用：文件/表格/小组件/编辑器/任务管理器/设置/帮助
  js/browser.js       根系统 Chromium 浏览器（webview）
  js/webgl.js         WebGL2 显示设备（按程序提交的场景数据绘制）
  js/assets.js        资源加载
  js/help.js          操作说明文本（同时写入根系统 /Documents/操作说明.md）
  assets/
    kernel.mos        内核程序（每个子系统一份，存于父系统 /System/<名称>/kernel.mos）
    compiler.mos      编译器程序（子系统 /System/compiler.mos）
    fc.mos            飞控程序（子系统 /System/fc.mos）
    apps/*.mos        子系统应用：wm/files/editor/tasks/player/charts/term
    programs/*.mos    预置程序：acc/send/recv/busy
    helicopter-24.scene  24 号直升机三维场景与 15 秒默认演出记录（纯数据）
    sample.sheet      示例工作簿（A1:D4，D 列为公式）
```

## 操作速览

详见应用内「操作说明」（根系统桌面 → 操作说明，或 /Documents/操作说明.md）。

- 桌面右键 → 新建子系统；子系统窗口顶栏可对直属子系统暂停/继续/单步/重启/快照/关闭/打开内核源。
- 子系统内：双击图标打开 文件管理器/编辑器/进程管理器/三维播放器/图表工作台/终端/系统管理。
- 编辑器打开父系统的 `/System/<名称>/kernel.mos` 修改内核，重启子系统生效；写坏显示内核错误。
- 播放器：播放/暂停/停止/逐帧/拖动进度/速率/循环/镜头；"飞行排演"由飞控进程驾驶，可调风/航向/故障，记录可保存回放。
- 播放器与图表的"投送窗口"把视图投送到根桌面；图表工作台连接根系统工作簿后实时更新。
- 任务管理器调整预算/拨付/额度，查看各层进程与内核消耗。

## 运行边界说明

- 逻辑执行预算只计自定义系统内的字节码指令与系统调用/显示提交规模；
  宿主实际绘制（WebGL/Canvas）与 Chromium 网页执行不计入逻辑预算。
- 外部网页按真实时间与网络运行，不纳入虚拟时间、共享资源与快照。
- 断网时各层系统与本地应用仍可运行（除浏览器外站）。
