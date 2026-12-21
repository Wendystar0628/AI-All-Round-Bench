import { clone, uid, bytes } from './utils.js';

export const DEFAULT_SCENE = {
  format: 'nested-scene-1',
  title: '24 号 · 紫黄直升机',
  duration: 15,
  weather: '薄雾 / 日落',
  terrain: { size: 120, amplitude: 2.2, seed: 24 },
  pads: [
    { name: '松林停机坪', x: -18, z: 8, radius: 7 },
    { name: '北岭停机坪', x: 22, z: -16, radius: 6 }
  ],
  obstacles: [
    { type: 'building', x: 12, z: 13, w: 8, h: 7, d: 7, color: '#72839a' },
    { type: 'building', x: -8, z: -22, w: 10, h: 5, d: 6, color: '#596b82' },
    { type: 'tower', x: 28, z: 18, h: 13, color: '#a06d55' }
  ],
  helicopter: {
    body: '#6f46d8', accent: '#ffd166', glass: '#16324a', number: '24',
    scale: 1, rotorRadius: 6.2
  },
  environment: {
    sky: '#9aacc5', fog: '#9aacc5', fogDensity: .0065,
    sun: '#ffd7a3', sunIntensity: 3.4, hemisphere: 2.1,
    treeCount: 86, grassCount: 220, seed: 24
  },
  model: {
    parts: [
      { name: '紫色机身', shape: 'capsule', radius: .82, length: 2.5, position: [0, 0, 0], rotation: [1.5708, 0, 0], scale: [1, 1, .92], material: 'body' },
      { name: '黄色腹带', shape: 'box', size: [1.45, .38, 2.25], position: [0, -.55, .1], material: 'accent' },
      { name: '驾驶舱', shape: 'sphere', radius: .83, position: [0, .38, 1.18], scale: [.92, .72, 1.18], material: 'glass' },
      { name: '机鼻', shape: 'sphere', radius: .55, position: [0, .05, 1.75], scale: [1, .75, 1.1], material: 'body' },
      { name: '尾梁', shape: 'cylinder', radiusTop: .16, radiusBottom: .48, height: 3.8, segments: 12, position: [0, .18, -2.75], rotation: [1.5708, 0, 0], material: 'body' },
      { name: '垂直尾翼', shape: 'box', size: [.14, 1.35, .85], position: [0, .85, -4.35], rotation: [-.22, 0, 0], material: 'accent' },
      { name: '水平尾翼', shape: 'box', size: [2.25, .1, .55], position: [0, .35, -3.95], material: 'accent' },
      { name: '左滑橇', shape: 'cylinder', radius: .07, height: 3.6, segments: 8, position: [-.95, -1.05, .1], rotation: [1.5708, 0, 0], material: 'dark' },
      { name: '右滑橇', shape: 'cylinder', radius: .07, height: 3.6, segments: 8, position: [.95, -1.05, .1], rotation: [1.5708, 0, 0], material: 'dark' },
      { name: '左前支柱', shape: 'cylinder', radius: .045, height: .85, segments: 6, position: [-.78, -.72, 1], rotation: [0, 0, -.38], material: 'dark' },
      { name: '左后支柱', shape: 'cylinder', radius: .045, height: .85, segments: 6, position: [-.78, -.72, -.9], rotation: [0, 0, -.38], material: 'dark' },
      { name: '右前支柱', shape: 'cylinder', radius: .045, height: .85, segments: 6, position: [.78, -.72, 1], rotation: [0, 0, .38], material: 'dark' },
      { name: '右后支柱', shape: 'cylinder', radius: .045, height: .85, segments: 6, position: [.78, -.72, -.9], rotation: [0, 0, .38], material: 'dark' },
      { name: '左黄色识别条', shape: 'box', size: [.035, .17, 1.75], position: [-.81, -.23, .25], material: 'accent' },
      { name: '右黄色识别条', shape: 'box', size: [.035, .17, 1.75], position: [.81, -.23, .25], material: 'accent' },
      { name: '主旋翼桅杆', shape: 'cylinder', radiusTop: .09, radiusBottom: .11, height: .85, segments: 10, position: [0, 1.15, 0], material: 'dark' },
      { name: '左航行灯', shape: 'sphere', radius: .09, position: [-1, .25, .2], material: { color: '#ff3d55', emissive: '#ff1f3d', emissiveIntensity: 3 } },
      { name: '右航行灯', shape: 'sphere', radius: .09, position: [1, .25, .2], material: { color: '#54ffac', emissive: '#28ff8c', emissiveIntensity: 3 } }
    ],
    decals: [
      { name: '机身编号 24', text: '24', position: [-.835, .12, .35], rotation: [0, -1.5708, 0], size: [1.7, .82], color: '#ffd166' },
      { name: '机身编号 24', text: '24', position: [.835, .12, .35], rotation: [0, 1.5708, 0], size: [1.7, .82], color: '#ffd166' }
    ],
    rotors: {
      main: { position: [0, 1.58, 0], axis: 'y', radius: 6.2, blades: 4, bladeSize: [.24, .035, 5.7], material: 'blade' },
      tail: { position: [.18, .55, -4.35], axis: 'x', radius: .78, blades: 2, bladeSize: [.05, 1.55, .13], material: 'blade' }
    }
  },
  flightPath: [
    { t: 0, x: -18, y: 2.1, z: 8, yaw: 0.4 },
    { t: 2.2, x: -18, y: 3.1, z: 8, yaw: 0.4 },
    { t: 4.8, x: -10, y: 10.5, z: 4, yaw: 0.65, pitch: -0.18 },
    { t: 7.4, x: 5, y: 14, z: -7, yaw: 1.15, pitch: -0.12 },
    { t: 9.1, x: 13, y: 12.2, z: -12, yaw: 1.7, roll: 0.16 },
    { t: 10.2, x: 17, y: 8.4, z: -10, yaw: 2.5, roll: -0.55, pitch: 0.3 },
    { t: 11.25, x: 18.4, y: 2.2, z: -8.2, yaw: 3.4, roll: -1.1, pitch: 0.48 }
  ],
  crashTime: 11.25,
  camera: { fov: 43, near: 0.1, far: 260 }
};

export const SAMPLE_WORKBOOK = {
  format: 'nested-sheet-1',
  title: '示例工作簿',
  cells: {
    A1: '项目', B1: '数量', C1: '单价', D1: '小计',
    A2: '项目 A', B2: '24', C2: '6', D2: '=B2*C2',
    A3: '项目 B', B3: '12', C3: '8', D3: '=B3*C3',
    A4: '项目 C', B4: '18', C4: '4', D4: '=B4*C4'
  },
  formats: { A1: { bold: true }, B1: { bold: true }, C1: { bold: true }, D1: { bold: true } }
};

export const KERNEL_SOURCE = `// inner-N 内核程序 · 由父系统承载进程执行
// 本程序实际选择下一个进程、拨付执行额度并驱动直属子系统。
// 修改调度策略、量子或拨付比例后重启，进程进展会按新规则变化。
var quantum = 18
var scheduler = "round-robin"
var grantRatio = 0.58
var messageRule = "fifo"
var fileSort = "name"
var windowRule = "focus"
var hitRule = "topmost"
var chartRule = "grouped"
var cursor = 0

func custom_double(x) { return x * 2 }
syscall("register", "custom.double", "custom_double")
syscall("kernel.config", {quantum: quantum, scheduler: scheduler, grantRatio: grantRatio, messageRule: messageRule, fileSort: fileSort, windowRule: windowRule, hitRule: hitRule, chartRule: chartRule})

while (running()) {
  var remaining = syscall("kernel.remaining").remaining
  if (remaining < 4) {
    sleep(0.1)
  } else {
    var jobs = syscall("kernel.ready").jobs
    if (len(jobs) == 0) {
      sleep(0.1)
    } else {
      var chosen = jobs[0]
      var i = 1
      if (scheduler == "priority") {
        while (i < len(jobs)) {
          if (jobs[i].quota > chosen.quota) { chosen = jobs[i] }
          i = i + 1
        }
      } else if (scheduler == "fifo") {
        while (i < len(jobs)) {
          if (jobs[i].id < chosen.id) { chosen = jobs[i] }
          i = i + 1
        }
      } else {
        chosen = jobs[cursor % len(jobs)]
        cursor = cursor + 1
      }
      var amount = quantum
      if (chosen.kind == "flight-physics") { amount = chosen.quota }
      if (chosen.kind == "carrier") {
        amount = remaining * grantRatio
        if (amount > chosen.quota) { amount = chosen.quota }
        if (amount > chosen.childBudget) { amount = chosen.childBudget }
      }
      if (amount > remaining) { amount = remaining }
      if (amount < 1) { amount = 1 }
      syscall("kernel.run", chosen.id, amount)
    }
  }
}
`;

export const FLIGHT_CONTROL_SOURCE = `// 飞控程序：每 50ms 虚拟时间读取一次传感器并写入控制量。
// 控制量保持到下一次写入；预算不足时不会补发错过的周期。
func stabilize() {
  var s = sensor()
  var altitudeError = 4.2 - s.altitude
  var horizontalX = s.targetX - s.x
  var horizontalZ = s.targetZ - s.z
  var collective = 0.52 + altitudeError * 0.06 - s.vy * 0.06
  var pitch = -s.pitch * 3.0 - s.pitchRate * 0.8 + s.vz * 0.1 - horizontalZ * 0.006
  var roll = -s.roll * 3.0 - s.rollRate * 0.8 - s.vx * 0.1 + horizontalX * 0.006
  var yaw = (s.targetHeading - s.heading) * 1.2 - s.yawRate * 0.4
  control({collective: collective, pitch: pitch, roll: roll, yaw: yaw})
}
while (running()) {
  stabilize()
  sleep(0.05)
}
`;

export const PROGRAMS = {
  'accumulate.os': `// 累加计算：修改变量、次数或步长后点“运行”。
var total = 0
var i = 0
while (i < 20) {
  total = total + i
  i = i + 1
  report("累加进度 " + i + " → " + total)
}
report("完成，total=" + total)
`,
  'sender.os': `// 向接收进程发送三条带值的消息。
var target = start("receiver.os")
send(target, {text: "你好", value: 24})
send(target, {text: "第二条", value: 48})
send(target, {text: "完成", value: 72})
report("三条消息已发送到 PID " + target)
`,
  'receiver.os': `// 按发送顺序接收消息；没有消息时进入等待。
while (running()) {
  var message = recv()
  report("收到消息：" + message.text + " / " + message.value)
}
`,
  'continuous.os': `// 持续计算：不主动等待，用于检验公平调度。
var n = 0
while (running()) {
  n = n + 3
  if (n % 300 == 0) { report("持续计算 n=" + n) }
}
`,
  'compiler.os': `// 编译器是普通系统程序；宿主显示设备只接收它提交的数据。
// 编辑器调用本进程的 compile 服务，把 .os 源文件编译为指令表。
while (running()) {
  var job = recv()
  if (job != null) {
    var result = syscall("compiler.compile", job.source)
    report("编译器完成，指令数 " + result.instructionCount)
  }
}
`
};

export class VFS {
  constructor(systemId = 'outer', storageLimit = 8 * 1024 * 1024) {
    this.systemId = systemId;
    this.storageLimit = storageLimit;
    this.nodes = new Map();
    this.mkdir('/');
  }
  normalize(path) {
    let p = String(path || '/').replace(/\\/g, '/');
    if (!p.startsWith('/')) p = '/' + p;
    const parts = [];
    for (const part of p.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') parts.pop(); else parts.push(part);
    }
    return '/' + parts.join('/');
  }
  parent(path) { const p = this.normalize(path); return p === '/' ? '/' : p.slice(0, p.lastIndexOf('/')) || '/'; }
  base(path) { const p = this.normalize(path); return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1); }
  mkdir(path, recursive = true) {
    const p = this.normalize(path);
    if (this.nodes.has(p)) return this.nodes.get(p).type === 'dir';
    if (p === '/') { this.nodes.set('/', { type: 'dir', mtime: Date.now() }); return true; }
    const parent = this.parent(p);
    if (!this.nodes.has(parent) && recursive) this.mkdir(parent);
    if (!this.nodes.has(parent) || this.nodes.get(parent).type !== 'dir') return false;
    this.nodes.set(p, { type: 'dir', mtime: Date.now() });
    return true;
  }
  exists(path) { return this.nodes.has(this.normalize(path)); }
  stat(path) { const n = this.nodes.get(this.normalize(path)); return n ? { path: this.normalize(path), type: n.type, size: n.type === 'file' ? this.size(n.content) : 0, mtime: n.mtime } : null; }
  size(content) { return new TextEncoder().encode(typeof content === 'string' ? content : JSON.stringify(content)).length; }
  used() {
    let total = 0;
    for (const n of this.nodes.values()) if (n.type === 'file') total += this.size(n.content);
    return total;
  }
  read(path) {
    const n = this.nodes.get(this.normalize(path));
    if (!n) throw new Error(`文件不存在：${path}`);
    if (n.type !== 'file') throw new Error(`不是文件：${path}`);
    return n.content;
  }
  readJSON(path) { try { return JSON.parse(this.read(path)); } catch (e) { throw new Error(`文件格式错误：${path}（${e.message}）`); } }
  write(path, content, { overwrite = true, checkQuota = true } = {}) {
    const p = this.normalize(path);
    if (this.exists(p) && this.nodes.get(p).type === 'dir') throw new Error(`目标是目录：${p}`);
    if (this.exists(p) && !overwrite) throw new Error(`文件已存在：${p}`);
    this.mkdir(this.parent(p));
    const old = this.nodes.get(p);
    const nextSize = this.used() - (old?.type === 'file' ? this.size(old.content) : 0) + this.size(content);
    if (checkQuota && nextSize > this.storageLimit) throw new Error(`存储配额不足：需要 ${bytes(nextSize)}，上限 ${bytes(this.storageLimit)}`);
    this.nodes.set(p, { type: 'file', content: typeof content === 'string' ? content : JSON.stringify(content), mtime: Date.now() });
    return true;
  }
  list(path, sort = 'name') {
    const p = this.normalize(path);
    if (!this.exists(p) || this.nodes.get(p).type !== 'dir') return [];
    const prefix = p === '/' ? '/' : p + '/';
    const out = [];
    for (const [key, node] of this.nodes) {
      if (!key.startsWith(prefix) || key === p) continue;
      const rest = key.slice(prefix.length);
      if (!rest || rest.includes('/')) continue;
      out.push({ path: key, name: rest, type: node.type, size: node.type === 'file' ? this.size(node.content) : 0, mtime: node.mtime });
    }
    out.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      if (sort === 'modified') return b.mtime - a.mtime;
      if (sort === 'size') return b.size - a.size;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return out;
  }
  rename(path, nextPath) {
    const p = this.normalize(path), next = this.normalize(nextPath);
    if (!this.exists(p)) throw new Error('文件不存在');
    if (this.exists(next)) throw new Error('目标名称已存在');
    const moving = [];
    for (const [key, node] of this.nodes) if (key === p || key.startsWith(p + '/')) moving.push([key, node]);
    this.mkdir(this.parent(next));
    for (const [key, node] of moving) this.nodes.delete(key);
    for (const [key, node] of moving) this.nodes.set(next + key.slice(p.length), node);
    return true;
  }
  copy(path, nextPath) {
    const p = this.normalize(path), next = this.normalize(nextPath);
    if (!this.exists(p)) throw new Error('文件不存在');
    if (this.exists(next)) throw new Error('目标名称已存在');
    const moving = [];
    for (const [key, node] of this.nodes) if (key === p || key.startsWith(p + '/')) moving.push([key, node]);
    const serialized = moving.map(([key, node]) => [next + key.slice(p.length), clone(node)]);
    const extra = serialized.reduce((sum, [, n]) => sum + (n.type === 'file' ? this.size(n.content) : 0), 0);
    if (this.used() + extra > this.storageLimit) throw new Error('存储配额不足，无法复制');
    this.mkdir(this.parent(next));
    for (const [key, node] of serialized) this.nodes.set(key, node);
    return true;
  }
  move(path, nextPath) {
    const p = this.normalize(path), next = this.normalize(nextPath);
    if (p === next) return true;
    if (!this.exists(p)) throw new Error('文件不存在');
    if (this.exists(next)) throw new Error('目标名称已存在');
    if (next.startsWith(p + '/')) throw new Error('不能把目录移入自身');
    this.rename(p, next);
    return true;
  }
  remove(path, toTrash = true) {
    const p = this.normalize(path);
    if (!this.exists(p) || p === '/' || p === '/Trash') throw new Error('无法删除该项目');
    const node = this.nodes.get(p);
    const entry = { path: p, originalPath: p, node: clone(node), deletedAt: Date.now(), children: [] };
    const prefix = p + '/';
    for (const [key, child] of this.nodes) if (key.startsWith(prefix)) entry.children.push([key.slice(prefix.length), clone(child)]);
    for (const key of [...this.nodes.keys()]) if (key === p || key.startsWith(prefix)) this.nodes.delete(key);
    if (toTrash) {
      this.mkdir('/Trash');
      const trashPath = `/Trash/${this.base(p)}-${uid('trash').slice(-6)}`;
      this.nodes.set(trashPath, { type: 'file', content: JSON.stringify(entry), mtime: Date.now(), trash: true, displayName: this.base(p) });
    }
    return true;
  }
  trashItems() {
    return [...this.nodes.entries()].filter(([, n]) => n.trash).map(([path, n]) => {
      let entry = {}; try { entry = JSON.parse(n.content); } catch {}
      return { path, name: entry.originalPath?.split('/').pop() || n.displayName || this.base(path), originalPath: entry.originalPath, entry };
    });
  }
  restoreTrash(path) {
    const p = this.normalize(path), n = this.nodes.get(p);
    if (!n?.trash) throw new Error('回收站项目不存在');
    const entry = JSON.parse(n.content);
    let target = entry.originalPath;
    if (this.exists(target)) target = this.uniquePath(target);
    this.mkdir(this.parent(target));
    this.nodes.set(target, clone(entry.node));
    for (const [rel, child] of entry.children || []) this.nodes.set(target + '/' + rel, clone(child));
    this.nodes.delete(p);
    return target;
  }
  uniquePath(path) {
    const p = this.normalize(path);
    if (!this.exists(p)) return p;
    const dot = p.lastIndexOf('.'), slash = p.lastIndexOf('/');
    const base = dot > slash ? p.slice(0, dot) : p;
    const ext = dot > slash ? p.slice(dot) : '';
    let i = 2;
    while (this.exists(`${base} (${i})${ext}`)) i++;
    return `${base} (${i})${ext}`;
  }
  serialize() {
    return { systemId: this.systemId, storageLimit: this.storageLimit, nodes: [...this.nodes.entries()] };
  }
  load(data) {
    this.nodes = new Map(data.nodes.map(([k, v]) => [k, clone(v)]));
    this.storageLimit = data.storageLimit || this.storageLimit;
    this.systemId = data.systemId || this.systemId;
  }
}

export function seedVFS(vfs, isRoot) {
  for (const dir of ['/Demo', '/Documents', '/Downloads', '/Programs', '/System', '/System/kernels', '/Snapshots', '/Trash', '/Records']) vfs.mkdir(dir);
  vfs.write('/Demo/sample.sheet', JSON.stringify(SAMPLE_WORKBOOK, null, 2));
  vfs.write('/Demo/helicopter-24.scene', JSON.stringify(DEFAULT_SCENE, null, 2));
  vfs.write('/Demo/场景说明.txt', '24 号直升机场景\n\n紫色机身、黄色识别涂装。默认演出 15 秒：旋翼启动、离地、前飞、故障、失控、撞击与余波。\n可在飞行排演中修改风、航向与故障时机，并保存实际控制时序。');
  vfs.write('/Documents/欢迎使用嵌套系统.txt', '欢迎来到 Nested OS。\n\n双击桌面图标打开应用；窗口标题栏可拖动、双击最大化，拖到左右边缘可半屏贴靠。\n从“子系统”入口创建下一层桌面。每层都有独立文件、进程、虚拟时间和配额。\n打开“操作说明”查看程序接口、飞控、场景与快照格式。');
  vfs.write('/System/kernel.os', KERNEL_SOURCE);
  vfs.write('/System/flight-control.os', FLIGHT_CONTROL_SOURCE);
  for (const [name, source] of Object.entries(PROGRAMS)) vfs.write(`/Programs/${name}`, source);
  vfs.write('/System/window-manager.os', `// 窗口管理程序：层叠、焦点和命中规则由本程序提交给内核。\nsyscall("wm.config", {windowRule: "focus", hitRule: "topmost"})\nwhile (running()) { var input = recv(); if (input != null) { syscall("wm.input", input) } }\n`);
  vfs.write('/System/files-service.os', `// 文件服务程序：目录排序与操作规则由本程序提交给内核。\nsyscall("files.config", {sort: "name"})\nwhile (running()) { var job = recv(); if (job != null) { syscall("files.op", job) } }\n`);
  vfs.write('/System/player-service.os', `// 播放器服务：读取场景数据、维护播放状态并向显示设备提交副本。\nsyscall("player.config", {fps: 30, camera: "show"})\nwhile (running()) { var job = recv(); if (job != null) { syscall("player.op", job) } }\n`);
  vfs.write('/System/chart-service.os', `// 图表服务：接收跨层数据副本、计算坐标并提交二维图形。\nsyscall("chart.config", {rule: "grouped"})\nwhile (running()) { var job = recv(); if (job != null) { syscall("chart.op", job) } }\n`);
  vfs.write('/System/timing.os', `// 时序进程：按所属系统虚拟时间向后发布时序消息。\nwhile (running()) { sleep(0.1); send("scene", {type:"time", time:get_time()}); send("effects", {type:"time", time:get_time()}) }\n`);
  vfs.write('/System/scene.os', `// 场景进程：响应时序消息，更新飞行、部件和镜头状态。\nwhile (running()) { var message = recv(); if (message != null) { syscall("scene.time", message) } }\n`);
  vfs.write('/System/effects.os', `// 特效进程：响应时序消息，更新烟尘、火焰与碎片。\nwhile (running()) { var message = recv(); if (message != null) { syscall("effects.time", message) } }\n`);
  if (isRoot) {
    vfs.write('/Demo/操作演示.txt', '录制主线素材\n1. /Demo/sample.sheet 示例工作簿（A1:D4）\n2. /Demo/helicopter-24.scene 24 号直升机场景\n3. /Documents 与 /Downloads 日常目录\n4. /Trash 可恢复删除文件');
  }
}
