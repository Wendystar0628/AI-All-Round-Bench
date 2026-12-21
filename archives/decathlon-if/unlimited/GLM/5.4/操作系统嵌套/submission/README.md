# Nested OS —— 操作系统嵌套

嵌套图形操作系统：根系统桌面（文件管理器、电子表格、小组件、编辑器、任务管理器、设置、Chromium 浏览器）中可以继续启动子系统，形成多层桌面与并行分支的系统树。子系统由存放在父系统文件系统里的**内核程序**运行（进程、调度、消息、文件、窗口管理与应用都是系统内的程序），支持预算与配额的逐级拨付、虚拟时间暂停/单步/调速、子树快照/恢复/分叉、跨层窗口投送、实时图表连接与三维直升机演出/飞行排演。

## 启动

```bash
npm install          # 仅首次：安装 electron@45.2.1 与 three
npm start            # 启动根系统桌面
```

可选参数：`npm start -- --data-dir <目录> --width 1600 --height 1000 --remote-debugging-port=18602`。
数据目录独立于源码目录；`window.bench` 提供 `ready() / reset() / inspect()`；控件标识见 `automation.json` 与 `docs/manual.html`。

## 目录

- `main.js` Electron 主进程；`renderer/` 桌面外壳、NSL 编译器与虚拟机、显示设备、根系统应用
- `programs/*.nsl` 子系统内核、窗口管理器、文件管理器、编辑器、进程管理器、播放器、图表、飞行场景、特效、飞控与示例程序
- `tools/` 预编译程序生成（`npm run assets` 重新生成壁纸与示例工作簿；`node tools/build-fixtures.mjs` 生成 `assets/fixtures`）
- `docs/manual.html` 操作说明（桌面「帮助」应用打开）

操作说明、程序格式、系统接口、内核修改方法、飞控接口、资源格式与投送规则见 `docs/manual.html`。
