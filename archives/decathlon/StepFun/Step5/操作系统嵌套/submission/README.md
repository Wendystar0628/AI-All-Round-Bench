# Nested OS · 操作系统嵌套

一个 Windows 桌面端递归图形操作系统：根桌面、日常应用、真实 Chromium 浏览器、逐层嵌套的子系统、程序驱动的内核、共享预算、跨层投送、实时图表，以及紫黄 24 号直升机的三维演出和飞行排演。

## 启动

要求：Windows 11、Node.js、已安装的 NVIDIA 显卡驱动。

```bash
npm install
npm start
```

Electron 固定在 `45.2.1`，Three.js 已作为本地依赖打包。启动入口会自行完成所有本地步骤，不需要另外开启服务器。

自动化启动：

```bash
npm start -- --data-dir "C:/path/to/test-data" --width 1440 --height 900 --remote-debugging-port=18104
```

- `--data-dir`：独立测试数据目录；运行数据不会写回源码目录。
- `--width` / `--height`：主窗口客户区尺寸。
- `--remote-debugging-port`：Electron CDP 调试端口，本题使用 `18104`。
- `automation.json` 记录启动命令、窗口标题、素材路径与 `window.bench` 约定。

## 快速开始

1. 双击桌面“文件管理器”，进入 `/Demo`，双击 `sample.sheet`。
2. 从开始菜单打开“子系统”，创建 `inner-1`；子桌面会自动打开三维播放器。
3. 在子系统开始菜单打开“图表工作台”，选择根系统已打开的工作簿、`A1:D4`、标签列 `A`、数值列 `D`，点击“连接”。
4. 点击播放器或图表标题栏的投送按钮，选择 `outer`，即可把实时内容投送到根桌面。
5. 在“子系统管理”中可以暂停、单步、调速、重启、关闭、保存快照、恢复与分叉。
6. 桌面“操作说明”包含完整的程序接口、内核修改、飞控、场景、工作簿、快照和投送说明。

## 素材

- `assets/wallpaper-root.svg`：自绘根系统风景壁纸。
- `assets/wallpaper-inner.svg`：自绘子系统壁纸。
- `fixtures/sample.sheet`：示例工作簿，`A1:D4` 与题面一致，D 列为公式。
- `fixtures/helicopter-24.scene`：独立三维场景资源。
- `fixtures/kernel.os`：子系统内核程序。
- `fixtures/flight-control.os`：飞控程序。
- `fixtures/programs/`：累加、消息发送、消息接收、持续计算与编译器程序。

## 自动化接口

在主桌面渲染上下文：

```js
window.bench.version       // 1
await window.bench.ready()
await window.bench.reset()
await window.bench.inspect()
```

`inspect()` 返回 `systems`、`windows`、`browsers`、`players`、`charts`、`projections`。关键控件使用稳定的 `data-testid`，并带 `data-system-id`；应用控件带 `data-window-id`。

## 实现边界

- 根系统由宿主直接实现；非根系统的内核、调度、消息、文件、窗口、播放器与图表服务由子系统内的程序和进程运行。
- 程序解释器不使用 `eval` 或 `Function`，程序只能通过系统接口取得服务。
- 宿主实际光栅化、WebGL 绘制与 Chromium 网页执行不计入自定义逻辑预算；应用计算、场景取样、显示提交和子系统窗口管理计入对应系统。
- 三维画面由 WebGL 2 实时绘制，多个视图共用一个 WebGL 上下文，再复制到各自受桌面裁剪的二维画布，避免上下文数量上限。
- 断网时所有本地系统、应用、场景与排演仍可运行；只有根系统浏览器需要访问真实外站。
