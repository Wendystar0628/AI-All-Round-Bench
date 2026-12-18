// Rich Simplified Chinese User & Developer Manual accessible directly from Desktop / Start Menu.

export const MANUAL_SECTIONS = [
  {
    id: 'overview',
    title: '系统总览与边界',
    html: `
      <h2>Nested OS（层域）操作说明</h2>
      <p><strong>层域（Nested OS）</strong>是一个递归虚拟化图形桌面操作系统：根系统（<code>outer</code>）提供日常桌面、电子表格、小组件和基于真实 Chromium 内核的浏览器；其下可创建至少四层以上的嵌套子系统（<code>inner-1</code>、<code>inner-2</code>、……）。</p>
      <h3>宿主与系统的分工边界</h3>
      <ul>
        <li>根系统桌面、真实 Chromium 网页渲染及最终 WebGL 画面绘制由宿主承载。</li>
        <li>根系统浏览器访问真实外部网站时按真实时间与网络状态运行，不纳入虚拟时钟、逻辑执行预算或完整快照；外部网页在隔离的沙盒环境中运行，无法访问宿主文件系统、Node.js 或系统内部对象。</li>
        <li><strong>根系统之下的每一层子系统均由其父系统文件系统中的程序真实运行</strong>：<code>kernel.sys</code>（内核）、<code>compiler.sys</code>（自托管编译器）、<code>wm.sys</code>（窗口管理）、<code>files.sys</code>、<code>player_*.sys</code>、<code>chart_*.sys</code> 与 <code>flight_ctrl.sys</code> 全部作为字节码在预算受限的虚拟机中调度执行。</li>
        <li>每个逻辑步固定为 <strong>40 ms（0.04 秒，25 Hz）</strong>。宿主的实际 GPU 光栅化与 Chromium 网页执行不计入逻辑预算；所有脚本执行、数据复制/比较、文件读写、场景取样、飞行物理及显示提交均按规模计费。</li>
      </ul>
    `,
  },
  {
    id: 'sysscript',
    title: 'SysScript 程序格式与接口',
    html: `
      <h2>SysScript (.sys) 程序格式与系统调用</h2>
      <p>子系统程序使用类 JavaScript 的自定义脚本语言 <strong>SysScript</strong> 编写，经 <code>/system/compiler.sys</code> 编译为 <code>sysbc-v1</code> 字节码后在虚拟机中执行。</p>
      <h3>基本语法</h3>
      <pre>let count = 5;
function add(a, b) {
  return a + b;
}
let total = 0;
for (let i = 1; i &lt;= count; i++) {
  total += add(i, 0);
}
syscall("print", "结果 = " + toStr(total));
return total;</pre>
      <p>支持 <code>let/const/var</code>、<code>function</code> 闭包、<code>if/else</code>、<code>while</code>、<code>for</code>、<code>switch/case</code>、<code>try/catch/throw</code>、数组 <code>[]</code>、对象 <code>{}</code>、算术/逻辑/三目运算及内置纯函数（<code>len</code>, <code>push</code>, <code>pop</code>, <code>slice</code>, <code>split</code>, <code>join</code>, <code>keys</code>, <code>hasKey</code>, <code>clone</code>, <code>sortBy</code>, <code>jsonParse</code>, <code>jsonStringify</code>, <code>sin/cos/atan2/sqrt/clamp</code> 等）。</p>
      <h3>系统调用 (syscall)</h3>
      <ul>
        <li><code>syscall("self")</code> / <code>syscall("get_args")</code>：取得自身 PID 与启动参数</li>
        <li><code>syscall("time")</code> / <code>syscall("sleep", ms)</code> / <code>syscall("yield")</code>：读取所属虚拟时钟（毫秒）并等待</li>
        <li><code>syscall("send", targetPid, payload)</code> / <code>syscall("recv", timeoutMs)</code>：按实例身份发送/等待接收消息（默认 FIFO）</li>
        <li><code>syscall("spawn", path, name, args, opts)</code> / <code>syscall("kill", pid)</code> / <code>syscall("suspend", pid)</code> / <code>syscall("resume", pid)</code></li>
        <li><code>syscall("fs_list", dir)</code> / <code>syscall("fs_read", path)</code> / <code>syscall("fs_write", path, content)</code> / <code>syscall("fs_mkdir", dir)</code> / <code>syscall("fs_delete", path)</code> / <code>syscall("fs_rename", old, new)</code> / <code>syscall("fs_copy", src, dst)</code></li>
        <li><code>syscall("display_submit_wm" / "display_submit_app" / "display_submit_2d" / "display_submit_3d" / "display_submit_3d_fx", payload)</code></li>
        <li><code>syscall("compile_self", "/system/compiler.sys")</code>：使用当前编译器自编译自身并切换为新编译器</li>
        <li><code>syscall("ping")</code> / <code>syscall("kernel_info")</code>：示例内置扩展调用</li>
      </ul>
      <p>预置演示程序位于 <code>/programs/</code>：<code>sum_calc.sys</code>（累加）、<code>msg_sender.sys</code>（发送）、<code>msg_receiver.sys</code>（接收）、<code>busy_loop.sys</code>（持续计算不让出）、<code>hello_syscall.sys</code>。</p>
    `,
  },
  {
    id: 'kernel',
    title: '修改内核、编译器与窗口管理',
    html: `
      <h2>修改内核 (kernel.sys)、编译器与系统应用</h2>
      <h3>内核源文件位置与修改</h3>
      <p>每个子系统的内核源文件存放在其<strong>父系统</strong>的 <code>/Subsystems/&lt;实例ID&gt;/kernel.sys</code>（例如 <code>inner-1</code> 的内核位于根系统 <code>/Subsystems/inner-1/kernel.sys</code>）。可在父系统编辑器中直接打开，或点击子系统标题栏的“内核”按钮。</p>
      <p>文件顶部提供了四个清晰的可改写策略区：</p>
      <ul>
        <li><code>SCHEDULER_MODE</code> 与 <code>pickNextProc(runnable, procs)</code>：改写进程调度策略（支持 <code>"round-robin"</code> / <code>"priority"</code> / <code>"fifo"</code> 或自定义算法）。</li>
        <li><code>MSG_FIFO</code> 与 <code>transformOutgoingMessage(fromPid, toPid, payload)</code>：改写消息投递顺序或变换消息内容。</li>
        <li><code>filterFsList</code> / <code>transformFsRead</code> / <code>transformFsWrite</code>：改写文件系统列举与读写规则，程序与文件管理器同步生效。</li>
        <li><code>handleCustomSyscall(proc, name, args)</code>：新增自定义系统调用，保存并重启该子系统后普通程序即可直接调用。</li>
      </ul>
      <p>若内核存在语法或运行错误，仅该子系统会显示内核错误并停止，父系统与兄弟系统照常运行；改回后可点击“重启”恢复。</p>
      <h3>自托管编译器 (compiler.sys)</h3>
      <p>位置：<code>/system/compiler.sys</code>。在子系统编辑器中修改该文件（例如修改 <code>COMPILER_TAG</code> 或 <code>transformNumberLiteral</code>）并点击“自编译编译器”，将使用当前编译器编译新的 <code>compiler.sys</code> 并接管此后所有启动程序的编译。</p>
      <h3>窗口管理与应用替换</h3>
      <ul>
        <li><code>/system/wm.sys</code>：控制 <code>RAISE_ON_FOCUS</code>、<code>HIT_TEST_TOP_DOWN</code>、<code>allowWindowHit()</code>、<code>sortZOrder()</code>。</li>
        <li><code>/apps/files.sys</code>：控制文件管理器的 <code>filterEntry()</code> 与 <code>sortEntries()</code>。</li>
        <li><code>/apps/chart_render.sys</code>：控制图表工作台的 <code>transformSeriesValue()</code> 与绘图逻辑。</li>
      </ul>
    `,
  },
  {
    id: 'budget',
    title: '共享资源、预算与计量',
    html: `
      <h2>分层预算、配额与按规模计费</h2>
      <ul>
        <li><strong>逻辑执行步（ops）</strong>：每条字节码指令计 1 op；字符串拼接/比较、数组克隆/排序、文件读写、场景取样、飞行物理和图表计算均按数据规模计费。</li>
        <li><strong>逐级拨付</strong>：根系统总预算（默认 <code>360,000 ops/步</code>）逐级拨付给后代；后代的实际工作逐级计入父系统承载进程（<code>childOps</code>），而各层内核自身开销（<code>kernelSelfOps</code>）单独显示。</li>
        <li><strong>进度续行</strong>：按规模计费的系统调用在预算不足时会保留 <code>pendingWork</code> 已完成进度（显示在“剩余工作”列），取得足够额度完成付费后才提交结果。</li>
        <li><strong>调速不加预算</strong>：提高虚拟时钟倍率（如 2x、4x）仅加快时间推进，绝不增加执行预算。</li>
        <li><strong>内存与存储配额</strong>：变量、数组、消息队列与载入的场景资源占用内存；文件占用存储。超出配额仅失败或终止所属配额范围内的操作或进程。</li>
      </ul>
    `,
  },
  {
    id: 'scene',
    title: '三维场景格式与飞控接口',
    html: `
      <h2>场景资源 (.scene) 与闭环飞控</h2>
      <p>播放器与 WebGL 显示设备中不包含任何硬编码直升机模型。预置场景位于 <code>/Demo/helicopter-24.scene</code>，最小示例位于 <code>/Demo/minimal.scene</code>。</p>
      <h3>最小合法场景写法</h3>
      <pre>{
  "format": "nestedos-scene-v1",
  "meta": { "title": "最小示例", "kind": "generic", "duration": 8, "fps": 30 },
  "environment": {
    "sky": { "zenith": "#2D4F7C", "horizon": "#CBD9EA", "ground": "#374151" },
    "terrain": { "gridSize": 2, "worldSize": 40, "heights": [0, 0, 0, 0] }
  },
  "materials": { "boxMat": { "color": "#7C3AED", "roughness": 0.3 } },
  "primitives": [{
    "id": "cube", "label": "立方体", "shape": "box", "material": "boxMat",
    "size": [2, 2, 2], "pos": [0, 2, 0],
    "keyframes": [{ "t": 0, "pos": [0, 1.5, 0] }, { "t": 8, "pos": [0, 3.8, 0] }]
  }],
  "lights": [{ "kind": "directional", "color": "#FFF", "intensity": 2.2, "pos": [12, 18, 10], "castShadow": true }],
  "cameras": { "defaultMode": "orbit", "fov": 45, "orbit": { "yaw": 0.7, "pitch": 0.4, "dist": 12 } }
}</pre>
      <h3>播放器协作进程与帧率</h3>
      <p>默认帧率为 <strong>30 fps</strong>（点击 <strong>+1帧</strong> 精确推进 <code>1/30 s</code>）。每个播放器启动三个独立进程：<code>player_timeline.sys</code>（时序推进与播控消息）、<code>player_scene.sys</code>（场景加载、物理采样与 3D 帧提交）、<code>player_fx.sys</code>（下洗尘土、烟雾与火球）。排演时额外启动 <code>flight_ctrl.sys</code>。</p>
      <h3>排演记录格式 (.rec / nestedos-rec-v1)</h3>
      <p>在排演中点击“保存记录”可将当前过程写入本系统 <code>/Documents/*.rec</code>，格式为 JSON（<code>format: "nestedos-rec-v1"</code>），保存 <code>scenePath</code>、<code>duration</code>、归一化初态 <code>initialState</code>（含位置、速度、姿态、旋翼转速与损坏状态）、环境输入 <code>inputs</code> 以及带时间戳的飞控历史 <code>controls</code>。在播放器中重新打开即可无损跳转回放，或从任意位置继续分叉排演。</p>
      <h3>飞控程序接口 (/programs/flight_ctrl.sys)</h3>
      <p>场景进程向飞控进程发送带时间戳的传感器消息：<code>{ type: "sensor", time, pos, vel, att, angVel, targetPos, targetHeading, wind, pad1, pad2, tailHealth, crashed }</code>；飞控进程回发 <code>{ type: "flight_control", collective, pitch, roll, yaw }</code>。错过周期的控制不补发，保持上次写入值。</p>
      <p>将 <code>MISSION</code> 改为 <code>"land_pad2"</code> 即可引导 24 号直升机飞往 2 号停机坪（<code>H2</code>）悬停并降落。排演过程可保存为 <code>.rec</code> 文件并在播放器中跳转回放或从任意位置续演。</p>
    `,
  },
  {
    id: 'crosslayer',
    title: '跨层投送、图表与快照',
    html: `
      <h2>跨层窗口投送、实时数据连接与快照</h2>
      <h3>跨层窗口投送</h3>
      <p>在子系统的播放器或图表工作台标题栏点击 <strong>“投送”</strong>，可选择任一祖先桌面（包括跨级直接投送到根系统）。<strong>边界说明：投送外框归目标系统管理（可独立移动、缩放、贴靠、最小化或关闭），而应用计算、状态、资源消耗与交互结果始终归源系统所有</strong>；在投送窗口内的点击、拖动、点选与按钮操作经接口转发进源应用的消息队列。若源系统或其祖先暂停，外框仍可操作但内容冻结。</p>
      <h3>实时电子表格数据连接与工作簿格式 (.sheet)</h3>
      <p>根系统工作簿（示例 <code>/Demo/sample.sheet</code>）采用 JSON 格式 <code>nestedos-sheet-v1</code>：</p>
      <pre>{
  "format": "nestedos-sheet-v1",
  "title": "示例工作簿",
  "cols": 10, "rows": 24,
  "cells": { "A1": { "raw": "项目" }, "B2": { "raw": "24" }, "D2": { "raw": "=B2*C2" } }
}</pre>
      <p>每次提交编辑、粘贴、撤销或重做完成公式重算后，将选区完整副本按单调递增版本号投递至订阅子系统的 <code>chart_recv.sys</code>。若目标子树或祖先处于暂停状态，更新会在范围外按序暂存，恢复后交付处理。</p>
      <h3>子树快照、恢复与分叉 (.snap)</h3>
      <p>在任务/进程管理器或子系统控制栏可保存子树快照（<code>nestedos-snap-v1</code> 的 <code>.snap</code> 文件，保存在父系统文件系统中，也可导出到本机并在重启后通过“导入快照并分叉…”重新导入）。快照完整保存该子树在同一逻辑时刻的内核状态、编译器代数、进程虚拟机栈与变量、待完成工作、虚拟时钟、消息队列、文件、桌面窗口、子树内部投送、播放器与图表缓存；恢复后实时图表标记为“已恢复，待重新连接”。分叉会分配全新实例 ID，与原子树完全独立。</p>
    `,
  },
  {
    id: 'shortcuts',
    title: '桌面操作与快捷键',
    html: `
      <h2>日常桌面与快捷操作</h2>
      <ul>
        <li><strong>桌面与图标</strong>：单击选中图标，双击打开；桌面空白处与文件项均支持右键菜单，按 <code>Esc</code> 收起菜单与开始菜单/抽屉面板。</li>
        <li><strong>窗口操作</strong>：拖动标题栏移动，拖至屏幕左右边缘自动半屏贴靠，双击标题栏最大化/恢复；拖动边框或四角缩放。</li>
        <li><strong>文件管理器</strong>：支持 <code>Shift</code>/<code>Ctrl</code> 多选、剪切/复制/粘贴、重命名、回收站恢复及<strong>跨层双向拖放文件</strong>（如将根系统 <code>/Demo/helicopter-24.scene</code> 拖入任意子系统窗口）。</li>
        <li><strong>电子表格</strong>：方向键/<code>Tab</code> 移动，拖动框选区域，<code>Ctrl+C</code>（写入剪贴板历史）/<code>Ctrl+V</code>/<code>Ctrl+Z</code>（撤销）/<code>Ctrl+Y</code>（重做）/<code>Ctrl+S</code>（保存）/<code>Delete</code>（清空）；关闭或打开其他文件前会自动提示保存未保存的修改。</li>
        <li><strong>编辑器</strong>：<code>Ctrl+S</code> 保存；子系统编辑器支持直接点击“▶ 运行”启动程序或“自编译”切换编译器。</li>
      </ul>
    `,
  },
];
