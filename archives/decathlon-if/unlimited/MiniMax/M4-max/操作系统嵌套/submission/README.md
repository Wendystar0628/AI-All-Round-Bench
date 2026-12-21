# 嵌套图形操作系统（Nested OS）

一个 Windows 桌面项目（Electron）：根系统桌面由宿主实现，子系统（inner-1、inner-2 …）是**真正由内核程序运行的**
嵌套系统——每一层都有自己的内核、编译器、文件系统、进程表、窗口管理程序和配额。

## 运行

```
npm install
npm start -- --data-dir <数据目录> --width 1600 --height 900 --remote-debugging-port 18103
```

（等价：`node boot.js --data-dir … --width … --height … --remote-debugging-port …`）

首次启动只显示根系统桌面，不自动创建子系统。桌面图标 **“嵌套演示”** 一次创建 `inner-1 → inner-2 → inner-3`
（四层桌面），也可以在“系统管理”里逐层创建。

## 目录

| 路径 | 内容 |
|---|---|
| `boot.js` `main.js` `preload.js` | 启动入口与 Electron 主进程 |
| `src/core/` | 语言与虚拟机：编译器 `compiler.js`、虚拟机 `vm.js`、值模型 `values.js`、内建函数 `builtins.js`、系统接口表 `sysapi.js` |
| `src/host/` | 宿主：系统树与配额 `system.js`、显示设备 `device.js`、三维场景 `scene3d.js`、根桌面 `root/` |
| `seed/` | 种子文件系统：`System/kernel.prog`（内核）、`System/compiler.prog`（编译器）、`Apps/*.prog`（应用）、`Programs/*.prog`（示例程序）、`Demo/`（场景与示例工作簿）、`Documents/操作说明.md` |
| `tools/` | 构建与测试脚本（`build.js` 生成 `src/seed-data.js` 与预编译 `.x`；`test-*.js` 为无界面测试） |
| `automation.json` | 自动化约定（启动参数、素材路径、控件标识） |

## 界面与操作

- 根桌面：文件管理器、电子表格、小组件、编辑器、浏览器（`<webview>`）、任务管理器、设置、系统管理、嵌套演示。
- 子系统桌面：场景播放器（三维直升机演出、排演、记录回放、投送）、图表工作台（实时数据连接）、
  文件管理器、编辑器、进程管理器、系统管理。
- 自动化：`window.bench`（`version` / `ready()` / `reset()` / `inspect()`），
  画布界面的控件通过透明覆盖层暴露 `data-testid`（附 `data-system-id`、`data-window-id`）。

详细说明（程序格式、系统接口、内核源文件、飞控接口、预算计量、场景与工作簿格式、数据连接、投送、快照）
见 `seed/Documents/操作说明.md`，也可以在桌面里用编辑器打开。

## 测试

```
node tools/build.js          # 重新生成种子数据与预编译
node tools/test-vm.js        # 虚拟机与语言
node tools/test-compiler.js  # 自举编译器与参考编译器一致性
node tools/test-boot.js      # 根系统启动
node tools/test-nested.js    # 嵌套系统与窗口握手
node tools/test-flight.js    # 飞行物理与飞控
```
