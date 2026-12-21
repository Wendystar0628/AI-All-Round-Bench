# Nested OS — 嵌套图形操作系统

桌面端（Electron 45.2.1 / Chromium）的嵌套图形操作系统：根系统提供日常桌面、电子表格、小组件和能访问真实外部网页的浏览器；系统里可以继续启动系统，形成多层桌面和并行分支的系统树。子系统的内核、窗口管理、文件管理器、播放器与图表工作台都是存放在文件系统里的程序（自定义语言 NestScript），在逐级拨付的共享预算下竞争运行。子系统以 3D 直升机动画、飞行排演和实时数据可视化为主要内容。

## 启动

```
npm install          # 首次：安装 electron@45.2.1 与 three
npm start            # 启动（等价于 electron .）
npm start -- --data-dir D:\nos-data --width 1600 --height 900 --remote-debugging-port=19106
```

也可以双击/运行根目录的 `start.bat`（等价于 `npm start`，参数原样传入；缺少依赖时自动 `npm install`）。

- `--data-dir`：独立的测试数据目录（根系统文件、设置、导出/导入、浏览器配置都在这里，不写回源码目录）；
- `--width/--height`：主窗口客户区尺寸；
- `--remote-debugging-port`：调试/自动化端口，连接方式与 `window.bench` 接口见 `automation.json`。

启动后先看到根系统桌面（默认壁纸为随项目交付的自制风景图）。在桌面打开“系统管理”新建子系统；子系统桌面完整显示在父系统的窗口里，每层都可以继续创建子系统。

## 文档

- **操作说明**：桌面“操作说明”图标 / 开始菜单；源文件 `ns/Documents/操作说明.md`（系统里的路径 `/Documents/操作说明.md`）。包含程序格式、系统接口、内核修改方法、预算与配额计量、场景/工作簿/记录格式、飞控接口、数据连接、投送与自动化约定。
- 自动化清单：`automation.json`。

## 目录

| 路径 | 内容 |
|---|---|
| `main.js` `preload.js` `index.html` | Electron 主进程、预加载、页面 |
| `src/host/` | 宿主设备：虚拟机 `vm.js`、机器与磁盘 `machine.js`、显示设备 `display.js`/`render3d.js`、电子表格 `sheet.js`、浏览器 `browser.js`、数据连接 `data.js`、快照 `snapshot.js` |
| `ns/` | 系统映像：内核 `System/kernel.ns`、窗口管理 `System/wm.ns`、编译器、应用 `Apps/`、预置程序 `Programs/`、场景与示例 `Demo/` |
| `tools/` | 构建脚本 `build.mjs`（编译 `ns/**/*.ns` 为 `.nsx`）、分段源码 `parts/`、场景生成器 |

修改 `ns/` 或 `tools/parts/` 之后运行 `node tools/build.mjs`；也可以直接在系统里用编辑器修改并重启对应子系统。
