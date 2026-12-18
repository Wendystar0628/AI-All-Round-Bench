# Nested OS（层域操作系统）

一个基于 Electron 45.2.1 与 Three.js 的桌面端递归嵌套图形操作系统。根系统提供日常桌面、电子表格、小组件与沙盒化 Chromium 浏览器；其下可创建至少四层以上的嵌套子系统，每一层均由存放在父系统文件系统中的自定义内核程序（`kernel.sys`）与自托管编译器（`compiler.sys`）真实调度运行。

## 启动方式

在项目根目录执行：

```bash
npm start
```

支持以下启动参数（自动化与测试约定见 `automation.json`）：

```bash
npm start -- --data-dir "./data" --width 1440 --height 900 --remote-debugging-port=18106
```

- `--data-dir`：独立测试数据目录，运行数据不会写入源码目录。
- `--width` / `--height`：主窗口客户区尺寸（自适应缩放，支持最高 `3840×2160`）。
- `--mute-audio`：全程静音启动（含内置浏览器网页音频）。
- `--remote-debugging-port`：Chromium 远程调试端口，供自动化连接与检查。

## 主要目录结构

- `automation.json`：自动化启动、窗口定位、预置素材路径清单（version 1）。
- `assets/wallpapers/`：8 张自制风景与分层识别壁纸 PNG。
- `assets/textures/`：24 号紫黄救援直升机机身涂装、尾翼与 `H1`/`H2` 停机坪贴图。
- `src/sys/`：全部以 SysScript 编写的系统与示例程序源码（`kernel.sys`、`compiler.sys`、`wm.sys`、`files.sys`、`player_*.sys`、`chart_*.sys`、`flight_ctrl.sys` 等）。
- `src/core/`：字节码虚拟机、引导编译器、直升机刚体动力学与碰撞引擎、独立 `.scene` 生成器、电子表格公式引擎及递归宿主调度引擎。
- `src/main/`：Electron 主进程与安全预加载桥（含 offscreen Chromium 浏览器多标签渲染与防遮挡保活）。
- `src/renderer/`：根桌面、各层子系统显示设备、共享单上下文 WebGL 2 渲染器、图表 SVG 视图与中文操作说明。

详细程序格式、系统调用、内核修改、飞控接口、场景与工作簿格式、预算计量、跨层投送及快照说明可在作品内双击桌面 **“操作说明”** 图标随时查阅。
