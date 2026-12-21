// Per-system virtual file system. Pure JSON data so it can be cloned into
// snapshots and forked without shared mutable state.

const encoder = new TextEncoder();
export function byteLength(s) { return encoder.encode(String(s)).length; }

const MIME_BY_EXT = {
  '.sheet': 'application/x-nested-sheet',
  '.scene': 'application/x-nested-scene',
  '.nprog': 'text/x-nested-program',
  '.kernel': 'text/x-nested-kernel',
  '.rehearsal': 'application/x-nested-rehearsal',
  '.snapshot': 'application/x-nested-snapshot',
  '.nbyte': 'application/x-nested-bytecode',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.log': 'text/plain',
};
export function mimeForPath(path) {
  const m = /\.([^.]+)$/.exec(path);
  return m ? (MIME_BY_EXT['.' + m[1].toLowerCase()] || 'application/octet-stream') : 'application/octet-stream';
}

export function normalizePath(p, cwd = '/') {
  let raw = String(p ?? '').replace(/\\/g, '/').trim();
  if (!raw) raw = cwd;
  const combined = raw.startsWith('/') ? raw : (cwd.replace(/\/$/, '') + '/' + raw);
  const out = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (out.length) out.pop(); continue; }
    out.push(seg);
  }
  return '/' + out.join('/');
}
export function joinPath(dir, name) {
  if (!name) return normalizePath(dir);
  return normalizePath((dir === '/' ? '' : dir) + '/' + name);
}
export function baseName(p) { const n = normalizePath(p); return n === '/' ? '/' : n.slice(n.lastIndexOf('/') + 1); }
export function dirName(p) { const n = normalizePath(p); if (n === '/') return '/'; const i = n.lastIndexOf('/'); return i <= 0 ? '/' : n.slice(0, i); }
export function extName(p) { const b = baseName(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i).toLowerCase() : ''; }

function now() { return Date.now(); }

function makeFile(name, content, extra = {}) {
  const text = String(content ?? '');
  return { type: 'file', name, content: text, size: byteLength(text), mime: mimeForPath(name), createdAt: extra.createdAt || now(), modifiedAt: extra.modifiedAt || now(), ...extra };
}
function makeDir(name, extra = {}) {
  return { type: 'dir', name, children: {}, createdAt: extra.createdAt || now(), modifiedAt: extra.modifiedAt || now() };
}

export class VFS {
  constructor(data = null) {
    this.root = data || makeDir('');
  }
  toJSON() { return this.root; }

  _resolve(path) {
    const norm = normalizePath(path);
    if (norm === '/') return { node: this.root, parent: null, name: '', norm };
    const parts = norm.slice(1).split('/');
    let node = this.root;
    for (let i = 0; i < parts.length; i++) {
      if (!node || node.type !== 'dir') return { node: null, parent: null, name: parts[parts.length - 1], norm };
      if (i === parts.length - 1) return { node: node.children[parts[i]] || null, parent: node, name: parts[i], norm };
      node = node.children[parts[i]];
    }
    return { node: null, parent: null, name: parts[parts.length - 1], norm };
  }
  exists(path) { return !!this._resolve(path).node; }
  isDir(path) { const n = this._resolve(path).node; return !!n && n.type === 'dir'; }
  getNode(path) { return this._resolve(path).node; }
  kind(path) { const n = this._resolve(path).node; return n ? n.type : null; }
  stat(path) {
    const { node, norm } = this._resolve(path);
    if (!node) return null;
    return { path: norm, name: node.name, type: node.type, size: node.type === 'file' ? node.size : this._duNode(node), mime: node.mime || '', createdAt: node.createdAt, modifiedAt: node.modifiedAt };
  }
  mkdirp(path) {
    const norm = normalizePath(path);
    if (norm === '/') return this.root;
    const parts = norm.slice(1).split('/');
    let node = this.root;
    for (const p of parts) {
      if (!node.children[p]) node.children[p] = makeDir(p);
      if (node.children[p].type !== 'dir') throw new Error(`不是目录：${norm}`);
      node = node.children[p];
    }
    node.modifiedAt = now();
    return node;
  }
  writeFile(path, content, opts = {}) {
    const { parent, name, node, norm } = this._resolve(path);
    if (!parent) throw new Error(`父目录不存在：${norm}`);
    if (node && node.type === 'dir') throw new Error(`目标是目录：${norm}`);
    if (node && opts.overwrite === false) throw new Error(`文件已存在：${name}`);
    const text = String(content ?? '');
    if (node) {
      node.content = text; node.size = byteLength(text); node.modifiedAt = now(); node.mime = mimeForPath(name);
      if (opts.meta) Object.assign(node, opts.meta);
    } else {
      parent.children[name] = makeFile(name, text, opts.meta);
    }
    parent.modifiedAt = now();
    return this._resolve(path).node;
  }
  readFile(path) {
    const { node, norm } = this._resolve(path);
    if (!node) throw new Error(`文件不存在：${norm}`);
    if (node.type !== 'file') throw new Error(`不是文件：${norm}`);
    return node.content;
  }
  list(path) {
    const { node, norm } = this._resolve(path);
    if (!node) throw new Error(`目录不存在：${norm}`);
    if (node.type !== 'dir') throw new Error(`不是目录：${norm}`);
    return Object.keys(node.children).map((name) => {
      const e = node.children[name];
      return { name, path: joinPath(norm, name), type: e.type, size: e.type === 'file' ? e.size : this._duNode(e), mime: e.mime || '', createdAt: e.createdAt, modifiedAt: e.modifiedAt };
    });
  }
  _duNode(node) {
    if (!node) return 0;
    if (node.type === 'file') return node.size || 0;
    let s = 0;
    for (const k of Object.keys(node.children)) s += this._duNode(node.children[k]);
    return s;
  }
  du(path = '/') { return this._duNode(this._resolve(path).node); }
  remove(path) {
    const { parent, name, node, norm } = this._resolve(path);
    if (norm === '/') throw new Error('不能删除根目录');
    if (!node) throw new Error(`路径不存在：${norm}`);
    delete parent.children[name];
    parent.modifiedAt = now();
    return true;
  }
  rename(from, to) {
    const src = this._resolve(from);
    const dst = this._resolve(to);
    if (!src.node) throw new Error(`路径不存在：${src.norm}`);
    if (dst.node) throw new Error(`目标已存在：${dst.norm}`);
    if (!dst.parent) throw new Error(`目标父目录不存在：${dst.norm}`);
    src.parent.children[src.name] = JSON.parse(JSON.stringify(src.node));
    src.parent.children[src.name].name = dst.name;
    src.parent.children[src.name].modifiedAt = now();
    delete src.parent.children[src.name];
    dst.parent.children[dst.name] = src.node;
    dst.parent.children[dst.name].name = dst.name;
    dst.parent.children[dst.name].modifiedAt = now();
    dst.parent.modifiedAt = now();
    return true;
  }
  copy(from, to, opts = {}) {
    const src = this._resolve(from);
    const dst = this._resolve(to);
    if (!src.node) throw new Error(`来源不存在：${src.norm}`);
    if (dst.node && !opts.overwrite) throw new Error(`目标已存在：${dst.norm}`);
    if (!dst.parent) throw new Error(`目标父目录不存在：${dst.norm}`);
    const clone = JSON.parse(JSON.stringify(src.node));
    clone.name = dst.name;
    clone.createdAt = now(); clone.modifiedAt = now();
    this._retime(clone);
    dst.parent.children[dst.name] = clone;
    dst.parent.modifiedAt = now();
    return true;
  }
  _retime(node) {
    const t = now();
    node.createdAt = t; node.modifiedAt = t;
    if (node.type === 'dir') for (const k of Object.keys(node.children)) this._retime(node.children[k]);
  }
  move(from, to, opts = {}) {
    if (this._resolve(to).node && opts.overwrite) this.remove(to);
    this.copy(from, to, { overwrite: false });
    this.remove(from);
    return true;
  }
  findFiles(predicate, dir = '/', out = []) {
    const node = this._resolve(dir).node;
    if (!node) return out;
    if (node.type === 'file') { if (predicate(node, dir)) out.push(dir); return out; }
    for (const name of Object.keys(node.children).sort()) {
      const p = joinPath(dir, name);
      const e = node.children[name];
      if (e.type === 'file') { if (predicate(e, p)) out.push(p); }
      else this.findFiles(predicate, p, out);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Seeded programs & documentation
// ---------------------------------------------------------------------------

export const KERNEL_SOURCE = `// NestedOS 内核程序 · 由父系统文件系统保存，由承载进程的解释器执行
// 入口 proc main 在装载内核时运行；setting 决定调度、消息与文件规则，
// syscall 定义后可被本系统程序用 sys.call(...) 分发调用。
// 修改任何 setting 后，在父系统“进程管理器”中重启本实例即可生效。
program kernel v1

// 调度策略：round-robin | priority | shortest-remaining | fifo | weighted
setting scheduler = "round-robin";
// 消息投递规则：fifo | lifo | priority
setting message_mode = "fifo";
// 发送字符串消息时附加的前缀（修改消息规则会真实改变程序收到的值）
setting message_prefix = "";
setting message_limit = 512;
// 文件排序：name-asc | name-desc | size-desc | newest | extension
setting file_sort = "name-asc";
setting time_step = 0.1;
setting max_processes = 32;

// 内核入口：每次重启/装载内核时由解释器执行一次。
proc main() {
  sys.print("nested kernel ready");
}

// 自定义系统调用示例：程序通过 sys.call("double", 21) 调用，
// 由所属系统的内核程序解释并返回结果。
syscall echo(x) {
  return x;
}
`;

export const WM_SOURCE = `// 子系统窗口管理程序 · 修改后重启子系统生效
program window-manager v1

// 层叠规则：focus（聚焦窗口置顶）| spawn（新窗口始终置顶）
setting stacking = "focus";
// 焦点继承：last-focused（回到上一个窗口）| first-opened（回到最早窗口）
setting focus = "last-focused";
// 命中规则：topmost（最高层接收输入）| bottom-up（自底向上命中）
setting hit = "topmost";
setting snap = true;
setting double_click_maximize = true;
`;

export const FILEMGR_SOURCE = `// 文件管理器程序 · 修改排序或删除规则后重新打开文件管理器即可生效
program file-manager v1

// 排序：name-asc | name-desc | size-desc | newest | extension
setting sort = "name-asc";
setting show_hidden = false;
// 删除行为：trash（移入回收站，可还原）| purge（永久删除）
setting delete_mode = "trash";
// 跨层拖放同名文件：true 弹确认（取消/保留两者/覆盖）| false 直接覆盖
setting confirm_drop = true;
`;

export const CHART_SOURCE = `// 图表工作台程序 · 取值与绘图规则由图表进程读取并执行
program chart-workbench v1

// 同标签聚合：sum | avg | max | count
setting aggregation = "sum";
setting animation_ms = 350;
setting bar_gap = 0.26;
setting palette = "aurora";
setting transition_curve = "ease-out";
setting grid = true;
setting show_values = true;
`;

export const COMPILER_SOURCE = `// NestedOS 编译器：把 .nprog 源程序转成栈式字节码
// 在编辑器中保存并编译本文件后，之后启动的程序将使用新的编译规则。
program compiler v1

// 常量折叠：true 时在编译期合并数字常量表达式（可测量的指令数会减少）
setting optimize_constants = false;
// 严格模式：true 时拒绝没有 proc 入口的脚本
setting strict = false;
setting cache_dir = "/System/cache";
setting emitted_tag = "nbyte";

proc main() {
  // 运行时按以下流程使用本编译器的 setting：
  //   1. 读取源文件，词法与语法分析；
  //   2. 按 optimize_constants 做常量折叠；
  //   3. 生成字节码并缓存到 cache_dir。
  sys.print("NestedOS compiler: " + sys.call("compiler-info"));
}
`;

export const FLIGHT_CONTROL_SOURCE = `// 默认飞控程序 · 可在子系统编辑器中查看、修改并保存
// 接口：s = sys.sensors(); sys.control(collective, roll, pitch, yaw);
// collective: 0..1.18 总距；roll / pitch / yaw: -1..1 周期变距与尾桨指令。
// 以 25ms 为周期：读取当前虚拟时间的传感器，写入控制量；漏掉的周期不补发。
program flight-control v1
setting priority = 6;
setting quota = 40;

let running = 1;
while (running == 1) {
  let s = sys.sensors();
  // 前往 02 号停机坪。目标航向来自排演面板（默认正对 02 号坪）。
  let dx = s.padB.x - s.x;
  let dz = s.padB.z - s.z;
  let dist = sqrt(dx * dx + dz * dz);

  // 沿着目标航向飞行；距离足够近时减速并下降。
  let speedLimit = dist * 0.50;
  if (speedLimit > 9.5) { speedLimit = 9.5; }
  if (dist < 7.5) { speedLimit = 0; }
  let tvx = sin(s.targetHeading) * speedLimit;
  let tvz = cos(s.targetHeading) * speedLimit;
  let ax = clamp((tvx - s.vx) * 0.50, -3.4, 3.4);
  let az = clamp((tvz - s.vz) * 0.50, -3.4, 3.4);
  let fx = sin(s.yaw);
  let fz = cos(s.yaw);
  let aFwd = ax * fx + az * fz;
  let aRight = ax * fz - az * fx;
  let desPitch = clamp(aFwd / 8.2, -0.38, 0.38);
  let desRoll = clamp(aRight / 8.2, -0.38, 0.38);

  let altTarget = 11.5;
  if (dist < 7.5) { altTarget = -0.2; }
  let c = 0.60 + (altTarget - s.alt) * 0.07 - s.vy * 0.11;
  if (s.onGround == true && s.rotor < 0.6) { c = 0.90; }
  if (dist < 7.5 && s.alt < 2.5) { c = 0.55; }
  if (s.crashed == true) { c = 0.12; }

  // 姿态内环：补偿静不稳定项，保持期望倾斜角。
  let cr = clamp(-0.612 * sin(desRoll) + 1.55 * (desRoll - s.roll) - 0.52 * s.rollRate, -1, 1);
  let cp = clamp(-0.612 * sin(desPitch) + 1.55 * (desPitch - s.pitch) - 0.52 * s.pitchRate, -1, 1);
  let herr = s.targetHeading - s.yaw;
  if (herr > 3.14159) { herr = herr - 6.28318; }
  if (herr < -3.14159) { herr = herr + 6.28318; }
  let cy = clamp(0.95 * herr - 0.38 * s.yawRate, -1, 1);
  if (s.crashed == true) { cr = 0; cp = 0; cy = 0; }

  sys.control(clamp(c, 0, 1.18), cr, cp, cy);
  sys.sleep(25);
}
`;

export const ACCUMULATOR_SOURCE = `// 预置程序：累加计算（可修改循环次数并运行）
program accumulator v1
setting priority = 2;

let n = 2000;
let i = 1;
let total = 0;
while (i <= n) {
  total = total + i;
  i = i + 1;
}
sys.print("1 + 2 + ... + " + n + " = " + total);
sys.write("/Documents/accumulator-result.txt", "n=" + n + ", sum=" + total);
`;

export const PINGER_SOURCE = `// 预置程序：消息发送
// 先启动 receiver.nprog，再把下面的 pid 填为接收者 PID。
program pinger v1
setting priority = 2;

let receiver = 2;
let i = 1;
while (i <= 8) {
  let ok = sys.send(receiver, "ping #" + i + " from " + sys.pid());
  if (ok == false) { sys.print("send failed: target " + receiver + " is gone"); }
  sys.sleep(300);
  i = i + 1;
}
sys.print("pinger finished");
`;

export const RECEIVER_SOURCE = `// 预置程序：消息接收（启动后等待消息）
program receiver v1
setting priority = 3;

let alive = 1;
while (alive == 1) {
  let m = sys.recv();
  sys.print("received: " + m);
}
`;

export const BUSY_SOURCE = `// 预置程序：持续计算（循环中不等待、不主动让出执行权）
// 用于检验调度：它只能消耗自己的配额，不能阻止其他进程与系统控制。
program busy-loop v1
setting priority = 4;
setting quota = 40;

let n = 0;
let running = 1;
while (running == 1) {
  n = n + 1;
  if (n > 100000000) { n = 0; }
}
`;

export const HELLO_SOURCE = `// 最小程序示例：读取虚拟时间、发送消息并写文件
program hello v1

let pid = sys.pid();
sys.print("hello from pid " + pid + " at t=" + sys.time());
let r = sys.write("/Documents/hello.txt", "hello nested os");
if (r == true) {
  sys.print("wrote /Documents/hello.txt");
} else {
  sys.print("write failed");
}
`;

export const DISPLAY_DEMO_SOURCE = `// 预置程序：通过 sys.draw(spec) 向所属编辑器的显示区域提交二维图形
// 程序只传可复制的数据；显示设备按提交内容绘制，不把宿主画布交给程序。
program display-demo v1
setting priority = 3;

let i = 0;
while (i < 90) {
  let a = i * 0.09;
  sys.draw({
    width: 640, height: 360, background: "#0b1024",
    shapes: [
      { type: "circle", cx: 320 + sin(a) * 170, cy: 170 + cos(a * 1.3) * 80, r: 42, fill: "#ffd166", stroke: "#8b5cf6", lineWidth: 7 },
      { type: "circle", cx: 320 + sin(a) * 170, cy: 170 + cos(a * 1.3) * 80, r: 16, fill: "#fff4d6" },
      { type: "rect", x: 50, y: 288, w: 540 * ((i % 30) / 30), h: 16, radius: 8, fill: "#6c8cff" },
      { type: "rect", x: 50, y: 314, w: 540, h: 4, fill: "#343b6e" },
      { type: "text", x: 40, y: 46, text: "sys.draw · frame " + i, fill: "#e9e4ff", size: 20 },
      { type: "text", x: 40, y: 82, text: "NestedOS 显示设备 · 2D display list", fill: "#9e98c4", size: 13 }
    ]
  });
  sys.sleep(33);
  i = i + 1;
}
sys.print("display-demo finished");
`;

export const SCENE_DISPLAY_DEMO_SOURCE = `// 预置程序：通过 sys.scene(路径, 状态) 向显示区域提交三维场景
// 传入的是场景资源（路径或对象）与状态数据的副本；播放器/显示设备负责绘制。
program scene-display v1
setting priority = 3;

sys.print("submitting nested-scene-v1 through sys.scene");
sys.scene("/Demo/minimal.scene", { t: 0 });
let i = 0;
while (i < 30) {
  sys.scene("/Demo/minimal.scene", { t: i * 0.2 });
  sys.sleep(200);
  i = i + 1;
}
`;

export const KERNEL_EDIT_GUIDE = `// 试试这些真实的修改（保存后在父系统进程管理器重启实例）：
// 1. 调度：把 setting scheduler 改为 "priority" 或 "shortest-remaining"。
// 2. 系统调用：添加
//      syscall boost(x) { return x * 2 + 1; }
//    然后在程序里调用 sys.call("boost", 20)。
// 3. 消息：把 message_mode 改为 "lifo"，或设置 message_prefix = "[内核] "。
// 4. 文件：把 file_sort 改为 "size-desc"，重启后文件管理器排序改变。
// 5. 内核写坏：故意删掉一个右花括号，重启后本实例显示内核错误；
//    在父系统编辑器中改回并重启即可恢复。
`;

export const SAMPLE_WORKBOOK = {
  format: 'nested-sheet-v1',
  name: 'sample.sheet',
  title: '季度项目小计',
  cells: {
    A1: '项目', B1: '数量', C1: '单价', D1: '小计',
    A2: '项目 A', B2: '24', C2: '6', D2: '=B2*C2',
    A3: '项目 B', B3: '12', C3: '8', D3: '=B3*C3',
    A4: '项目 C', B4: '18', C4: '4', D4: '=B4*C4',
    A6: '合计', B6: '=SUM(B2:B4)', D6: '=SUM(D2:D4)',
  },
  colWidths: { A: 128, B: 86, C: 86, D: 104 },
  rowHeights: { 1: 34 },
  headerRow: 1,
  updatedAt: 1,
};

export function sampleWorkbookText() { return JSON.stringify(SAMPLE_WORKBOOK, null, 2); }

function addFile(vfs, path, text, extra) {
  const parent = dirName(path);
  vfs.mkdirp(parent);
  vfs.writeFile(path, text, { overwrite: true, meta: extra });
}

function addCommon(vfs, { manualText, sceneText, minimalText, workbookText }) {
  for (const d of ['/Demo', '/Documents', '/Downloads', '/Trash', '/Programs', '/Rehearsals', '/Snapshots', '/System', '/System/cache']) vfs.mkdirp(d);
  addFile(vfs, '/Demo/helicopter-24.scene', sceneText);
  addFile(vfs, '/Demo/minimal.scene', minimalText);
  addFile(vfs, '/Demo/sample.sheet', workbookText);
  addFile(vfs, '/Documents/操作说明.md', manualText);
  addFile(vfs, '/Documents/欢迎.txt', '欢迎来到 Nested OS。\n\n所有系统都运行在同一桌面里：双击桌面上的“启动子系统”，或打开进程管理器创建递归子系统。\n\n可从桌面“操作说明”查看程序格式、内核修改、飞控接口、预算计量、场景格式和投送边界。\n');
  addFile(vfs, '/Programs/accumulator.nprog', ACCUMULATOR_SOURCE);
  addFile(vfs, '/Programs/pinger.nprog', PINGER_SOURCE);
  addFile(vfs, '/Programs/receiver.nprog', RECEIVER_SOURCE);
  addFile(vfs, '/Programs/busy-loop.nprog', BUSY_SOURCE);
  addFile(vfs, '/Programs/hello.nprog', HELLO_SOURCE);
  addFile(vfs, '/Programs/display-demo.nprog', DISPLAY_DEMO_SOURCE);
  addFile(vfs, '/Programs/scene-display.nprog', SCENE_DISPLAY_DEMO_SOURCE);
  addFile(vfs, '/Programs/flight-control.nprog', FLIGHT_CONTROL_SOURCE);
  addFile(vfs, '/System/compiler.nprog', COMPILER_SOURCE);
}

export function createRootVfs(assets) {
  const vfs = new VFS();
  addCommon(vfs, assets);
  addFile(vfs, '/System/manual-platform.txt', 'NestedOS host platform · Electron Chromium');
  vfs.mkdirp('/Kernels');
  addFile(vfs, '/Kernels/template.kernel', KERNEL_SOURCE);
  addFile(vfs, '/Kernels/notes.txt', '每个子系统在父系统 /Kernels/<实例 id>.kernel 保存自己的内核源文件。\n在父系统编辑器中通过“打开内核”或直接打开该文件修改，保存后重启实例生效。\n');
  return vfs;
}

export function seedChildVfs(vfs, assets) {
  // vfs is a fresh VFS for the new child instance
  addCommon(vfs, assets);
  addFile(vfs, '/System/window-manager.nprog', WM_SOURCE);
  addFile(vfs, '/Programs/file-manager.nprog', FILEMGR_SOURCE);
  addFile(vfs, '/Programs/chart-workbench.nprog', CHART_SOURCE);
  addFile(vfs, '/Programs/kernel-hints.nprog', KERNEL_EDIT_GUIDE);
  return vfs;
}

export function newChildVfs(assets) {
  const vfs = new VFS();
  seedChildVfs(vfs, assets);
  return vfs;
}
