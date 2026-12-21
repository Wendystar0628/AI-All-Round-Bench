# NestedOS · 操作系统嵌套

一个 Windows 桌面端的**嵌套图形操作系统**。根系统提供日常桌面、电子表格、小组件与真实 Chromium 浏览器；系统内可继续启动系统，形成多级桌面与并行分支的系统树。子系统以三维直升机动画、飞行排演与实时数据可视化为主要内容。

**核心：子系统的内核、窗口管理、应用都是存放在父系统文件系统里的普通程序（`.os`），真实运行并竞争逐级拨付的共享资源。** 改写程序并重启后，系统按新规则运行。

## 启动

```bash
npm install        # 依赖已随项目提供（electron 45.2.1 / three 0.160.0）
npm start          # 启动桌面主窗口
```

可选参数（透传给 Electron 主进程）：

```bash
npm start -- --data-dir <独立数据目录> --width 1440 --height 900 --remote-debugging-port=19106
```

- `--data-dir`：运行数据目录（根文件系统、设置、快照等），不写回源码目录。
- `--width / --height`：主窗口客户区尺寸。
- `--remote-debugging-port`：CDP 调试端口，供自动化连接。

启动入口为 `package.json` 的 `npm start`（`electron .`），主进程 `main.js`，渲染入口 `index.html` → `src/host/boot.js`。无需另开本地服务。

## 自动化约定

见根目录 `automation.json`（version 1）：启动命令、主窗口标题 `Nested OS`、各层素材路径（fixtures）。

主桌面渲染上下文提供 `window.bench`：
- `window.bench.version` → 1
- `await window.bench.ready()` → 桌面已呈现可操作
- `await window.bench.reset()` → 当前数据目录内恢复初态
- `window.bench.inspect()` → `{ systems, windows, browsers, players, charts, projections }`

关键控件带稳定 `data-testid` 与 `data-system-id`；应用窗口容器带 `data-window-id`、`data-app-id`。子系统桌面为画布渲染，控件以透明命中层提供标识（真实指针事件仍由窗口管理程序路由）。投送窗口 `data-app-id="projection"`，带 `data-source-system-id / data-source-window-id / data-source-app-id`。

## 目录

- `main.js` / `index.html` / `styles.css`：Electron 主进程与根桌面外壳。
- `src/lang/lang.js`：程序语言词法/语法/字节码编译 + 可序列化栈式虚拟机。
- `src/programs/`：系统内程序（内核 `kernel.os`、编译器 `compiler.os`、窗口管理 `wm.os`、应用 `apps/*`、飞行 `flight/*`、示例 `samples/*`）。
- `src/host/`：宿主运行环境（实例调度、显示设备 2D/3D、根桌面、根应用、子系统视图）。
- `assets/`：直升机场景 `helicopter-24.scene.json`、最小场景 `minimal.scene.json`、自绘壁纸 PNG。
- `docs/操作说明.md`：完整操作说明（程序格式、系统接口、内核修改、飞控接口、预算计量、场景/工作簿格式、排演记录、数据连接、投送、快照）。
- `scripts/`：场景与壁纸生成脚本。
- `scratch/`：开发期测试与截图（非交付运行所需）。

## 操作说明

桌面「操作说明」应用可随时打开 `docs/操作说明.md`。涵盖：程序格式与系统接口、内核源位置与修改方法、飞控接口、预算/配额计量、场景资源与工作簿格式、排演记录、实时数据连接、跨层投送、子树快照/恢复/分叉。

## 测试

```bash
node scratch/tests/lang.test.js       # 语言/虚拟机
node scratch/tests/compiler.test.js   # 宿主编译器 vs 系统内编译器 一致性
node scratch/tests/programs.test.js   # 全部 .os 程序可编译
node scratch/sim.js 120               # 无头内核调度模拟
```
