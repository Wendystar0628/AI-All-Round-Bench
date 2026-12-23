// Nested OS 内核。每个子系统由父系统文件系统里的一份内核源文件运行（/System/kernels/<实例>.nl）。
// 它是父系统里的一个普通进程：父系统每个逻辑步用 tick 给出时间与预算，其余时刻它靠 vm_run 运行自己的进程。
// 改写后在父系统重启该实例即可生效。常改的地方：
//   pick()      调度策略      deliver()   消息投递规则      calls_init()  系统调用表      fs_*  文件行为

let ident = { id: "", name: "", depth: 0, anc: [] };   // 自己的身份与祖先
let cfg = {};                                          // 本系统配置，保存在 /System/config.json
let now = 0; let epoch = 0; let stepno = 0;            // 虚拟时间（毫秒）
let disk = null; let files = {}; let dirs = {};        // 文件索引，内容在磁盘设备里
let procs = {}; let order = []; let rr = 0;            // 进程表与就绪轮转
let nextpid = 1; let nextwid = 1; let nextreq = 1;
let wins = {}; let wmpid = 0;                          // 窗口登记（次序与焦点由窗口管理程序决定）
let disp = {};                                         // 已提交的显示内容：自己的与后代转交的
let pend = {};                                         // 等待祖先答复的请求
let calls = {}; let ccalls = {}; let hold = false;     // hold：本次系统调用不立即返回
let treedirty = true; let budget = 0; let grant = 0; let spent0 = 0; let lastuse = 0; let selfuse = 0; let avguse = 0; let avgself = 0;
let QUANT = 4000;                                      // 时间片（指令）

// ==================================================== 调度
// 选出下一个可运行进程。默认按进程表轮转，每个就绪进程轮流得到一个时间片。
fn pick() {
  let n = len(order);
  for (let k = 0; k < n; k += 1) {
    rr += 1; if (rr >= n) { rr = 0; }
    let p = order[rr];
    if (p.st == "ready" && !p.susp && p.use < p.quota && !p.paused) { return p; }
  }
  return null;
}
fn step(tk) {
  stepno += 1; now += tk.dt; grant = tk.grant; budget = cfg.budget > 0 ? min(grant, cfg.budget) : grant; spent0 = used(); let self0 = selfuse_now();
  QUANT = max(1500, min(24000, floor(budget / 40)));
  for (let e of tk.ev) { on_event(e); }
  // 时间推进：唤醒到期的等待，向直属子系统发放本步的时间
  for (let p of order) {
    p.last = p.use; p.use = 0; p.avg += (p.last - p.avg) * 0.08;
    if (p.kind == "sys") {
      if (p.stepping == 2) { p.stepping = 0; p.paused = true; } if (p.stepping == 1) { p.stepping = 2; p.paused = false; }
      if (!p.paused) { let d = tk.dt * p.rate; p.due += d; p.clock += d; if (p.st == "tick") { give_tick(p); } }
    } else if (p.wake != null && p.wake <= now && !p.susp) { wake(p, p.st == "recv" && p.wantall ? [] : null); }
  }
  let ran = 0;
  while (true) {
    let spent = used() - spent0;
    if (spent >= budget && ran > 0) { break; }
    let p = pick(); if (p == null) { break; }
    let s = min(QUANT, p.quota - p.use); if (p.kind == "sys") { s = min(s * 4, p.quota - p.use); }
    if (spent < budget) { s = min(s, budget - spent + 200); }
    run_proc(p, s); ran += 1;
  }
  sweep(); if (treedirty) { treedirty = false; sys("report", tree()); wm({ t: "tree" }); }
  lastuse = used() - spent0; selfuse = selfuse_now() - self0; avguse += (lastuse - avguse) * 0.08; avgself += (selfuse - avgself) * 0.08;
}
let kidtotal = 0;
fn selfuse_now() { return used() - kidtotal; }
fn run_proc(p, slice) {
  let left = slice;
  while (left > 0 && p.st == "ready" && !p.paused) {
    let r = vm_run(p.vm, left); let why = r % 8; let u = (r - why) / 8; left -= u; p.use += u; p.total += u; kidtotal += u;
    if (why == 0) { return true; }
    if (why == 1) { syscall(p); left -= 20; }
    else if (why == 2) { finish(p); }
    else if (why == 3) { crash(p, vm_stat(p.vm).err); }
    else if (why == 4) { let w = p.pay; p.pay = null; if (w != null) { do_call(p, w.f, w.a); } }
  }
}
fn syscall(p) {
  let a = vm_args(p.vm); let f = p.booted ? ccalls[a[0]] : calls[a[0]];
  if (f == null) { vm_fail(p.vm, "没有这个系统调用：" + str(a[0])); return null; }
  do_call(p, f, a);
}
fn do_call(p, f, a) {
  hold = false; let r = null;
  try { r = f(p, a); } catch (e) { if (p.vm != null) { vm_fail(p.vm, e.msg != null ? e.msg : str(e)); } return null; }
  if (!hold && p.vm != null) { if (!vm_ret(p.vm, r)) { return null; } }
}
// 大宗工作先按规模付费，付清后才执行并提交结果
fn paid(p, cost, f, a) {
  if (p.paidfor == true) { p.paidfor = false; return true; }
  if (cost < 1500) { vm_debt(p.vm, cost); p.pay = { f: f, a: a }; p.paidfor = true; hold = true; return false; }
  vm_debt(p.vm, cost); p.pay = { f: f, a: a }; p.paidfor = true; hold = true; return false;
}

// ==================================================== 进程
fn add_proc(name, path, kind, parent) {
  let p = { pid: nextpid, name: name, path: path, kind: kind, st: "ready", susp: false, paused: false, parent: parent, vm: null, quota: 1000000000, use: 0, last: 0, avg: 0, total: 0, wake: null, q: [], qb: 0, out: [], attach: false,
    args: null, phase: "", booted: false, pay: null, paidfor: false, err: null, ext: 0, res: {}, wantall: false, opts: {}, result: null, t0: now, waits: null, watch: false, notify: 0 };
  nextpid += 1; procs[p.pid] = p; push(order, p); return p;
}
fn spawn(path, args, opts, parent) {
  path = norm(path); if (files[path] == null) { throw "找不到程序文件 " + path; }
  let nm = opts.name != null ? opts.name : base(path); let p = add_proc(nm, path, "prog", parent);
  p.args = args; p.opts = opts; p.attach = opts.attach == true; if (opts.quota != null) { p.quota = opts.quota; } p.notify = opts.notify == true ? parent : 0;
  try { exec(p); } catch (e) { crash(p, e.msg != null ? e.msg : str(e)); } return p;
}
fn proc_mem() { return cfg.mem * 0.8; }
// 载入程序：映像缓存有效则直接运行，否则先由编译器程序编译（工作量计入该进程）
fn exec(p) {
  let src = fs_read(p.path); if (ends(p.path, ".img")) { start_image(p, src); return true; }
  let ch = fhash("/System/compiler.nl"); let cimg = disk_get(disk, "/System/compiler.img"); let cof = disk_get(disk, "/System/compiler.of");
  if (cof != ch && p.phase != "safe") { // 编译器源码改过：先用旧编译器编译新编译器
    p.phase = "compiler"; p.args2 = { path: "/System/compiler.nl", src: null }; p.vm = vm_new(cimg, null, proc_mem(), null); return true;
  }
  let key = "/System/cache/" + fhash(p.path); let dep = disk_get(disk, key + ".dep");
  if (dep != null) {
    let d = parse(dep); let ok = d.ch == ch || p.phase == "safe";
    for (let x of d.deps) { if (files[x[0]] == null || fhash(x[0]) != x[1]) { ok = false; } }
    if (ok) { p.key = key; start_image(p, disk_get(disk, key + ".img")); return true; }
  }
  p.key = key; p.phase = p.phase == "safe" ? "safecompile" : "compile"; p.args2 = { path: p.path, src: src }; p.vm = vm_new(p.phase == "safecompile" ? disk_get(disk, "/System/compiler.base.img") : cimg, null, proc_mem(), null);
}
fn start_image(p, img) {
  p.phase = ""; p.args2 = null;
  if (p.opts.check == true) { vm_kill(p.vm); p.vm = null; p.st = "done"; p.result = "编译通过"; reap(p); return true; }
  if (p.vm != null) { vm_kill(p.vm); p.vm = null; }
  if (p.kind == "sys") { p.vm = vm_new(img, null, p.mem, p.disk); p.booted = true; } else { p.vm = vm_new(img, null, p.opts.mem != null ? p.opts.mem : proc_mem(), null); }
}
fn finish(p) {
  let r = vm_args(p.vm); vm_kill(p.vm); p.vm = null;
  if (p.phase == "compiler") {
    fs_write("/System/compiler.img", r); fs_write("/System/compiler.of", fhash("/System/compiler.nl")); p.phase = ""; exec(p); return true;
  }
  if (p.phase == "compile" || p.phase == "safecompile") {
    let d = parse(r); if (disk_put(disk, p.key + ".img", r)) { reg(p.key + ".img", len(r)); let t = json({ ch: fhash("/System/compiler.nl"), deps: slice(d.deps, 1) }); disk_put(disk, p.key + ".dep", t); reg(p.key + ".dep", len(t)); }
    try { start_image(p, r); } catch (e) { crash(p, e.msg != null ? e.msg : str(e)); } return true;
  }
  p.st = "done"; p.result = r; reap(p);
}
fn crash(p, msg) {
  if (p.phase != "" && p.kind != "sys" && p.pid == wmpid0 && p.phase != "safecompile") { p.phase = "safe"; if (p.vm != null) { vm_kill(p.vm); p.vm = null; } note("编译器有误", "桌面已用出厂编译器启动：" + msg); exec(p); return true; }
  if (p.phase != "") { msg = "编译失败：" + replace(msg, "（", " （"); }
  p.st = "error"; p.err = msg; push(p.out, "! " + msg); reap(p);
  if (p.kind != "sys") { note(p.name + " 异常结束", msg); }
  if (p.pid == wmpid0 && ident.depth > 0) { safe_wm(msg); }
}
// 窗口管理程序坏掉时改用出厂副本，已打开的窗口交给它继续管理，用户仍能改回源文件
fn safe_wm(msg) {
  let f = "/System/safe/wm.nl"; if (procs[wmpid0].path == f || files[f] == null) { throw "窗口管理程序异常结束：" + msg; }
  let w = spawn(f, { w: scr.w, h: scr.h, safe: true }, { name: "窗口管理（出厂）", app: "wm" }, 0); wmpid0 = w.pid; wmpid = w.pid;
  for (let k of keys(wins)) { let x = wins[k]; wm({ t: "open", wid: num(k), pid: x.pid, o: { app: x.app, title: x.title, w: 700, h: 460 } }); } for (let c of kids()) { wm({ t: "child", id: c.id }); }
  note("窗口管理程序异常", msg + "。已改用出厂副本，修复 /System/apps/wm.nl 后重启本系统。");
}
let scr = { w: 1000, h: 640 };
let wmpid0 = 0;
fn reap(p) { // 释放运行资源；记录保留在进程表里供查看
  if (p.vm != null) { vm_kill(p.vm); p.vm = null; } p.booted = false; p.q = []; p.qb = 0; p.wake = null; p.pay = null; p.ext = 0; p.endt = now;
  for (let k of keys(p.res)) { show(k, null); } p.res = {};
  for (let w of keys(wins)) { if (wins[w].pid == p.pid) { drop_win(w); } }
  for (let q of slice(order)) { if (q.parent == p.pid && q.attach && q.vm != null) { end_proc(q); } }
  for (let q of order) { if (q.waits == p.pid && q.vm != null) { q.waits = null; q.st = "ready"; vm_ret(q.vm, { ok: p.st == "done", result: p.result, err: p.err }); } }
  if (p.kind == "sys") { clear_disp(p.pid + "/"); treedirty = true; }
  if (p.notify > 0 && procs[p.notify] != null) { deliver(procs[p.notify], { from: 0, t: now, data: { t: "exit", pid: p.pid, ok: p.st == "done", err: p.err, result: p.result } }); }
}
fn end_proc(p) { if (p.vm == null) { return false; } p.st = "done"; p.killed = true; reap(p); return true; }
fn sweep() { // 只保留最近结束的若干条记录
  let dead = 0; for (let i = len(order) - 1; i >= 0; i -= 1) { let p = order[i]; if (p.vm == null && p.kind != "sys") { dead += 1; if (dead > 14) { del(procs, p.pid); remove(order, i); } } }
}
fn alive(pid) { let p = procs[pid]; if (p == null || p.vm == null) { return null; } return p; }
fn need(pid) { let p = procs[pid]; if (p == null) { throw "没有进程 " + str(pid); } return p; }
fn state_of(p) {
  if (p.kind == "sys") { if (p.st == "error") { return "error"; } if (p.vm == null) { return "stopped"; } if (p.paused || p.stepping > 0) { return "paused"; } if (p.phase != "") { return "loading"; } return "running"; }
  if (p.st == "done" || p.st == "error") { return p.st; } if (p.susp) { return "suspended"; } if (p.phase != "") { return "compile"; } if (p.st == "ready") { return p.last > 0 ? "running" : "ready"; } return "wait";
}
fn proc_info(p) {
  let s = p.vm != null ? vm_stat(p.vm) : null; let up = p.parent;
  return { pid: p.pid, name: p.name, path: p.path, kind: p.kind, st: state_of(p), on: p.st, parent: up, last: p.last, avg: p.avg, total: p.total, self: s == null ? 0 : s.self, sub: s == null ? 0 : s.sub, mem: s == null ? 0 : s.mem, own: s == null ? 0 : s.own, ext: s == null ? 0 : s.ext, debt: s == null ? 0 : s.debt, quota: p.quota >= 1000000000 ? 0 : p.quota, err: p.err, q: len(p.q), id: p.id, app: p.opts.app, wake: p.wake };
}

// ==================================================== 等待与消息
fn wake(p, v) { p.wake = null; p.st = "ready"; if (p.vm != null) { vm_ret(p.vm, v); } }
// 把一条消息交给进程。同一发送者的消息保持发送顺序；m = {from, t, data}
fn deliver(p, m) {
  push(p.q, m); p.qb += bsize(m);
  if (p.st == "recv" && !p.susp) { hand_over(p); }
}
fn hand_over(p) { if (p.wantall) { let l = p.q; p.q = []; p.qb = 0; wake(p, l); } else { let m = shift(p.q); if (len(p.q) == 0) { p.qb = 0; } wake(p, m); } }
fn c_send(p, a) {
  let q = alive(a[1]); if (q == null || q.kind == "sys") { return "收件进程不存在"; } if (q.qb > cfg.mem / 8) { return "对方消息队列已满"; }
  deliver(q, { from: p.pid, t: now, data: a[2] }); return true;
}
fn c_recv(p, a) { p.wantall = false; return recv2(p, a[1]); }
fn c_recvall(p, a) { p.wantall = true; return recv2(p, a[1]); }
fn recv2(p, ms) {
  if (len(p.q) > 0) { hold = true; hand_over(p); return null; }
  if (ms != null && ms <= 0) { return p.wantall ? [] : null; }
  p.st = "recv"; p.wake = ms == null ? null : now + ms; hold = true;
}
fn c_sleep(p, a) { p.st = "sleep"; p.wake = now + max(0, a[1]); hold = true; }
fn wm(m) { let p = alive(wmpid); if (p != null) { deliver(p, { from: 0, t: now, data: m }); } }
fn note(title, text) { wm({ t: "note", title: title, text: text, at: epoch + now }); }

// ==================================================== 文件系统
fn norm(s) { s = str(s); if (!starts(s, "/")) { s = "/" + s; } while (len(s) > 1 && ends(s, "/")) { s = substr(s, 0, len(s) - 1); } return s; }
fn base(s) { return substr(s, lastindexof(s, "/") + 1); }
fn dirof(s) { let i = lastindexof(s, "/"); return i <= 0 ? "/" : substr(s, 0, i); }
fn reg(path, size) {
  let f = files[path]; if (f != null) { f.size = size; f.h = null; f.mt = now; } else { files[path] = { d: size < 0, size: size, h: null, mt: now }; }
  let up = dirof(path); if (path != "/") { if (dirs[up] == null) { fs_mkdir(up); } dirs[up][base(path)] = 1; } if (size < 0 && dirs[path] == null) { dirs[path] = {}; }
}
fn unreg(path) { del(files, path); del(dirs, path); let d = dirs[dirof(path)]; if (d != null) { del(d, base(path)); } }
fn fs_mkdir(path) { if (files[path] != null) { return false; } if (path != "/") { disk_put(disk, path + "/", ""); } files[path] = { d: true, size: -1, h: null, mt: now }; dirs[path] = {}; if (path != "/") { let up = dirof(path); if (dirs[up] == null) { fs_mkdir(up); } dirs[up][base(path)] = 1; } return true; }
fn fs_read(path) { let s = disk_get(disk, path); if (s == null) { throw files[path] != null ? path + " 是文件夹" : "文件不存在：" + path; } return s; }
fn fs_write(path, text) {
  if (type(text) != "string") { throw "只能写入文本内容"; } if (files[path] != null && files[path].d) { throw path + " 是文件夹"; } if (path == "/" || indexof(path, "//") >= 0) { throw "文件名无效"; }
  if (!disk_put(disk, path, text)) { throw "存储配额不足：" + path + " 需要 " + len(text) + "，剩余 " + max(0, floor(free_storage())); }
  reg(path, len(text)); fs_event(path); return true;
}
fn free_storage() { let l = disk_limit(disk); return (l == null ? 1000000000000 : l) - disk_used(disk); }
fn fs_event(path) { let d = dirof(path); wm({ t: "fs", dir: d, path: path }); for (let p of order) { if (p.watch == true && p.vm != null) { deliver(p, { from: 0, t: now, data: { t: "fs", dir: d, path: path } }); } } }
fn fhash(path) { let f = files[path]; if (f == null) { return ""; } if (f.h == null) { f.h = hash(disk_get(disk, path)); } return f.h; }
fn under(path) { let r = []; let k = path + "/"; for (let f of keys(files)) { if (f == path || starts(f, k)) { push(r, f); } } return r; }
fn fs_remove(path) { for (let f of under(path)) { if (files[f].d) { disk_del(disk, f + "/"); } else { disk_del(disk, f); } unreg(f); } fs_event(path); return true; }
fn fs_move(from, to) {
  if (files[from] == null) { throw "文件不存在：" + from; } if (files[to] != null) { throw "目标已存在：" + to; } if (starts(to + "/", from + "/")) { throw "不能移动到自己里面"; }
  for (let f of under(from)) { let t = to + substr(f, len(from)); if (files[f].d) { disk_del(disk, f + "/"); unreg(f); fs_mkdir(t); } else { let s = disk_get(disk, f); disk_del(disk, f); unreg(f); if (!disk_put(disk, t, s)) { disk_put(disk, f, s); throw "存储配额不足"; } reg(t, len(s)); } }
  fs_event(from); fs_event(to); return true;
}
fn fs_copy(from, to) {
  if (files[from] == null) { throw "文件不存在：" + from; } if (starts(to + "/", from + "/") && files[from].d) { throw "不能复制到自己里面"; }
  for (let f of under(from)) { let t = to + substr(f, len(from)); if (files[f].d) { fs_mkdir(t); } else { fs_write(t, disk_get(disk, f)); } } return true;
}
fn entry(path) { let f = files[path]; if (f == null) { return null; } let d = f.d; return { name: path == "/" ? "/" : base(path), path: path, dir: d, size: d ? len(keys(dirs[path])) : f.size, mt: f.mt }; }
fn size_under(path) { let n = 0; for (let f of under(path)) { n += max(0, files[f].size); } return n; }
// 列出目录：按名称排序，文件夹在前
fn c_list(p, a) {
  let path = norm(a[1]); let d = dirs[path]; if (d == null) { throw "文件夹不存在：" + path; }
  let ds = []; let fs = []; for (let n of keys(d)) { let e = entry(path == "/" ? "/" + n : path + "/" + n); if (e != null) { push(e.dir ? ds : fs, e); } }
  sortby(ds, "name"); sortby(fs, "name"); return concat(ds, fs);
}
fn c_read(p, a) { let path = norm(a[1]); let s = fs_read(path); if (!paid(p, 40 + len(s) / 16, c_read, a)) { return null; } return s; }
fn c_write(p, a) { let path = norm(a[1]); if (type(a[2]) != "string") { throw "只能写入文本内容"; } if (!paid(p, 60 + len(a[2]) / 8, c_write, a)) { return null; } return fs_write(path, a[2]); }
fn c_append(p, a) { let path = norm(a[1]); if (!paid(p, 60 + len(a[2]) / 8, c_append, a)) { return null; } let s = disk_get(disk, path); return fs_write(path, (s == null ? "" : s) + a[2]); }
fn c_stat(p, a) { return entry(norm(a[1])); }
fn c_mkdir(p, a) { let path = norm(a[1]); if (files[path] != null) { throw "已存在：" + path; } fs_mkdir(path); fs_event(path); return true; }
fn guard(path) { if (path == "/" || path == "/System" || path == "/Trash") { throw "系统文件夹不能这样操作"; } }
fn c_remove(p, a) { let path = norm(a[1]); guard(path); if (files[path] == null) { throw "文件不存在：" + path; } if (!paid(p, 60 + 20 * len(under(path)), c_remove, a)) { return null; } return fs_remove(path); }
fn c_move(p, a) { let f = norm(a[1]); guard(f); if (!paid(p, 60 + 20 * len(under(f)), c_move, a)) { return null; } return fs_move(f, norm(a[2])); }
fn c_copy(p, a) { let f = norm(a[1]); if (!paid(p, 60 + size_under(f) / 8, c_copy, a)) { return null; } return fs_copy(f, norm(a[2])); }
fn trash_map() { let t = disk_get(disk, "/System/trash.json"); return t == null ? {} : parse(t); }
fn c_trash(p, a) {
  let f = norm(a[1]); guard(f); if (files[f] == null) { throw "文件不存在：" + f; } if (starts(f, "/Trash/")) { return fs_remove(f); }
  let t = "/Trash/" + base(f); let i = 2; while (files[t] != null) { t = "/Trash/" + base(f) + " (" + i + ")"; i += 1; }
  fs_move(f, t); let m = trash_map(); m[t] = f; fs_write("/System/trash.json", json(m)); return t;
}
fn c_restore(p, a) {
  let f = norm(a[1]); let m = trash_map(); let to = m[f]; if (to == null) { to = "/Documents/" + base(f); }
  if (files[to] != null) { throw "原位置已有同名文件：" + to; } if (dirs[dirof(to)] == null) { fs_mkdir(dirof(to)); }
  fs_move(f, to); del(m, f); fs_write("/System/trash.json", json(m)); return to;
}
fn c_empty(p, a) { for (let n of keys(dirs["/Trash"])) { fs_remove("/Trash/" + n); } fs_write("/System/trash.json", "{}"); return true; }

// ==================================================== 显示
fn show(name, b) { if (b == null) { del(disp, name); } else { disp[name] = b; } sys("disp", name, b); }
fn clear_disp(prefix) { let any = false; for (let k of keys(disp)) { if (starts(k, prefix)) { del(disp, k); any = true; } } sys("disp", prefix + "*", null); wm({ t: "dispgone", prefix: prefix }); }
// 程序提交二维图形或三维画面。名称只能是自己的窗口或自己的资源
fn c_gfx(p, a) {
  let n = a[1]; let b = a[2] == null ? null : pack(a[2]); let ok = p.pid == wmpid && (n == "desk" || n == "wall"); let own = "_" + p.pid;
  if (!ok) { if (starts(n, "w")) { let id = ends(n, "p") ? substr(n, 1, len(n) - 1) : substr(n, 1); ok = wins[id] != null && wins[id].pid == p.pid; } else { ok = ends(n, own); } }
  if (!ok) { throw "不能向 " + str(n) + " 提交画面"; }
  if (b == null) { del(p.res, n); } else {
    let e = gfx_size(b); let old = p.res[n]; let sz = 0; if (old != null) { sz = old; } let ne = p.ext - sz + e;
    if (e > sz && !vm_ext(p.vm, ne)) { throw "内存配额不足：显示资源需要 " + floor(e / 1024) + " KB"; } if (e < sz) { vm_ext(p.vm, ne); } p.ext = ne; p.res[n] = e;
  }
  show(n, b); return true;
}
fn c_win_open(p, a) {
  let wid = nextwid; nextwid += 1; let o = a[1]; wins[wid] = { pid: p.pid, app: o.app, title: o.title, proj: 0 };
  if (alive(wmpid) == null) { throw "没有窗口管理程序"; } wm({ t: "open", wid: wid, pid: p.pid, o: o }); return wid;
}
fn own_win(p, wid) { let w = wins[wid]; if (w == null || (w.pid != p.pid && p.pid != wmpid)) { throw "不是本进程的窗口"; } return w; }
fn c_win_set(p, a) { let w = own_win(p, a[1]); if (a[2].title != null) { w.title = a[2].title; } wm({ t: "set", wid: a[1], o: a[2] }); return true; }
fn drop_win(wid) { let w = wins[wid]; if (w == null) { return null; } del(wins, wid); show("w" + wid, null); if (w.proj > 0) { show("w" + wid + "p", null); } wm({ t: "gone", wid: num(wid) }); }
fn c_win_close(p, a) { own_win(p, a[1]); drop_win(a[1]); return true; }
fn c_wm(p, a) { wmpid = p.pid; return { ident: ident, cfg: cfg }; }
fn only_wm(p) { if (p.pid != wmpid) { throw "只有窗口管理程序可以这样做"; } }
fn c_wm_send(p, a) { only_wm(p); let w = wins[a[1]]; if (w == null) { return false; } let q = alive(w.pid); if (q == null) { return false; } deliver(q, { from: 0, t: now, data: a[2] }); return true; }
fn c_wm_kill(p, a) { only_wm(p); let w = wins[a[1]]; if (w != null && procs[w.pid] != null) { end_proc(procs[w.pid]); } return true; }

// ==================================================== 跨层：投送、向祖先请求、向后代转交
fn c_project(p, a) { // 把窗口投送到上 n 层祖先的桌面
  let wid = a[1]; let w = own_win(p, wid); let n = a[2];
  if (w.proj > 0) { sys("up", { op: "projfocus", n: w.proj, path: "w" + wid }); return "focus"; } if (n < 1 || n > ident.depth) { throw "没有这一层祖先"; }
  w.proj = n; sys("up", { op: "project", n: n, path: "w" + wid, wid: wid, title: w.title, app: w.app, from: ident.id }); return "ok";
}
// 后代发来的请求：到达目标层就处理，否则加上路径继续向上
fn on_up(p, r) {
  r.path = p.pid + "/" + r.path; if (r.n < 90) { r.n -= 1; }
  if (r.n > 0) { sys("up", r); return null; }
  if (r.op == "leave") { wm({ t: "leave", path: r.path }); }
  if (r.op == "project" || r.op == "projfocus") { wm({ t: r.op, path: r.path, wid: r.wid, title: r.title, app: r.app, from: r.from }); }
}
fn down(path, m) {
  let i = indexof(path, "/"); if (i > 0) { let p = procs[substr(path, 0, i)]; if (p == null || p.vm == null) { return false; } return post(p, { t: "down", path: substr(path, i + 1), m: m }); }
  if (m.t == "rep") { reply(m); return true; }
  let q = null;
  if (starts(path, "p")) { q = alive(substr(path, 1)); } else { let w = wins[substr(path, 1)]; if (w == null) { return false; } if (m.t == "proj") { w.proj = m.on ? m.n : 0; if (!m.on) { show(path + "p", null); } m.wid = num(substr(path, 1)); } q = alive(w.pid); }
  if (q == null) { return false; } deliver(q, { from: 0, t: now, data: m }); return true;
}
fn c_down(p, a) { only_wm(p); return down(a[1], a[2]); }
fn post(p, e) { let k = e.t == "down" && e.m != null ? e.m.t : e.t; if (p.paused && p.stepping == 0 && (k == "in" || k == "ptr" || k == "key" || k == "text" || k == "drag")) { return false; } push(p.ev, e); return true; }
fn c_ask(p, a) { // 向根系统的服务请求（工作簿、文件传递、剪贴板等），等待答复
  let id = nextreq; nextreq += 1; pend[id] = p.pid; p.st = "ask"; hold = true;
  sys("up", { op: a[1], n: 99, path: "p" + p.pid, rid: id, from: ident.id, a: a[2] });
}
fn reply(m) { let pid = pend[m.rid]; if (pid == null) { return null; } del(pend, m.rid); let p = alive(pid); if (p == null || p.st != "ask") { return null; } p.st = "ready"; let pn = pendnew[m.rid]; if (pn != null) { del(pendnew, m.rid); if (m.err == null) { p.newid = m.v; do_call(p, pn.f, pn.a); return null; } }
  if (m.err != null) { vm_fail(p.vm, m.err); } else { vm_ret(p.vm, m.v); } }
fn c_leave(p, a) { sys("up", { op: "leave", n: 1, path: "" }); return true; } // 把焦点交回父桌面
fn c_tell(p, a) { sys("up", { op: a[1], n: 99, path: "p" + p.pid, from: ident.id, a: a[2] }); return true; }

fn on_event(e) {
  let t = e.t;
  if (t == "in" || t == "size") { if (t == "size") { scr = { w: e.w, h: e.h }; } wm(e); }
  else if (t == "down") { if (e.m.t == "rep" && indexof(e.path, "/") < 0) { reply(e.m); } else { down(e.path, e.m); } }
  else if (t == "restored") { on_restored(e); }
  else if (t == "limits") { cfg.mem = min(cfg.mem, e.mem); wm({ t: "tree" }); }
}

// ==================================================== 直属子系统
fn kid(id) { for (let p of order) { if (p.kind == "sys" && (p.id == id || p.pid == id)) { return p; } } throw "没有子系统 " + str(id); }
fn kids() { let r = []; for (let p of order) { if (p.kind == "sys") { push(r, p); } } return r; }
fn kid_info(p) { return { pid: p.pid, id: p.id, name: p.name, st: state_of(p), rate: p.rate, err: p.err, clock: p.clock, grant: p.grant, mem: p.mem, storage: p.storage, src: p.path, kids: p.tree, path: p.pid + "/" }; }
fn tree() { let r = []; for (let p of order) { if (p.kind == "sys") { push(r, { pid: p.pid, id: p.id, name: p.name, st: state_of(p), rate: p.rate, err: p.err, kids: p.tree }); } } return r; }
fn child_ident() { return concat(ident.anc, [{ id: ident.id, name: ident.name }]); }
fn make_kid(o) {
  let p = add_proc(o.name, o.src, "sys", 0); p.id = o.id; p.dkey = o.dkey; p.rate = o.rate == null ? 1 : o.rate; p.grant = o.grant; p.mem = o.mem; p.storage = o.storage; p.quota = p.grant;
  p.due = 0; p.clock = 0; p.ev = []; p.tree = []; p.stepping = 0; p.w = o.w == null ? 1000 : o.w; p.h = o.h == null ? 640 : o.h; p.disk = disk_sub(disk, p.dkey, p.storage); disk_limit(p.disk, p.storage); treedirty = true; return p;
}
fn def_grant() { let g = cfg.budget > 0 ? min(grant, cfg.budget) : grant; return max(1000, floor(g * 0.8)); }
fn save_tree() { let r = []; for (let p of kids()) { push(r, { id: p.id, name: p.name, src: p.path, rate: p.rate, grant: p.grant, mem: p.mem, storage: p.storage, dkey: p.dkey }); } fs_write("/System/tree.json", json(r)); }
fn install(d) { // 安装：把本系统的系统文件与示例复制到子系统磁盘
  for (let f of keys(files)) {
    if (files[f].d || !(starts(f, "/System/") || starts(f, "/Demo/") || f == "/Documents/操作说明.md")) { continue; }
    if (starts(f, "/System/kernels/") || starts(f, "/System/root/") || f == "/System/config.json" || f == "/System/tree.json" || f == "/System/trash.json" || starts(f, "/System/wallpapers/")) { continue; }
    if (!disk_put(d, f, disk_get(disk, f))) { throw "存储配额不足：无法安装子系统文件"; }
  }
  for (let k of ["/Documents/", "/Downloads/", "/Trash/"]) { disk_put(d, k, ""); }
}
fn install_size() { let n = 0; for (let f of keys(files)) { if (starts(f, "/System/") || starts(f, "/Demo/")) { n += max(0, files[f].size); } } return n; }
fn c_child_new(p, a) {
  let o = a[1]; if (o == null) { o = {}; }
  if (p.newid == null) { ask_ids(p, 1, c_child_new, a); return null; }
  if (!paid(p, 200 + install_size() / 8, c_child_new, a)) { return null; }
  let id = p.newid[0]; p.newid = null; let src = "/System/kernels/" + id + ".nl"; let l = disk_limit(disk); let room = l == null ? 4000000000 : l;
  let c = make_kid({ id: id, name: o.name != null ? o.name : id, src: src, dkey: id, grant: def_grant(), mem: floor(cfg.mem * 0.55), storage: floor(room * 0.5), rate: 1 });
  try { install(c.disk); fs_write(src, fs_read("/System/kernel.nl")); } catch (e) { disk_drop(disk, c.dkey); del(procs, c.pid); remove(order, indexof(order, c)); throw e; }
  start_kid(c); save_tree(); wm({ t: "child", id: c.id }); return c.id;
}
let pendnew = {};
fn ask_ids(p, n, f, a) { let id = nextreq; nextreq += 1; pend[id] = p.pid; p.st = "ask"; hold = true; pendnew[id] = { f: f, a: a }; sys("up", { op: "newid", n: 99, path: "", rid: id, a: { count: n } }); } // 向根系统取得全局编号
fn start_kid(c) { c.err = null; c.st = "ready"; c.ev = []; c.due = 0; c.paused = false; c.stepping = 0; c.tree = []; c.vm = null; c.booted = false; c.phase = ""; treedirty = true; try { exec(c); } catch (e) { crash(c, e.msg != null ? e.msg : str(e)); } }
// 重新登记为新的进程身份：旧身份的消息、画面与投送不会落到新实例上
fn renew(c) { del(procs, c.pid); let old = c.pid; c.pid = nextpid; nextpid += 1; procs[c.pid] = c; return old; }
fn stop_kid(c) { if (c.vm != null) { c.st = "done"; vm_kill(c.vm); c.vm = null; } c.booted = false; c.paused = false; c.pay = null; c.paidfor = false; c.tree = []; clear_disp(c.pid + "/"); treedirty = true; }
fn c_child(p, a) {
  let c = kid(a[1]); let op = a[2]; let v = a[3];
  if (op == "pause") { c.paused = true; c.stepping = 0; }
  else if (op == "resume") { c.paused = false; c.stepping = 0; }
  else if (op == "step") { if (!c.paused) { throw "只有暂停的子系统可以单步"; } if (c.stepping == 0) { c.stepping = 1; } }
  else if (op == "rate") { c.rate = max(0.05, min(16, v)); save_tree(); }
  else if (op == "grant") { c.grant = max(200, floor(v)); c.quota = c.grant; save_tree(); }
  else if (op == "mem") { c.mem = max(1000000, floor(v)); if (c.vm != null) { vm_limit(c.vm, c.mem); post(c, { t: "limits", mem: c.mem }); } save_tree(); }
  else if (op == "storage") { c.storage = max(100000, floor(v)); disk_limit(c.disk, c.storage); save_tree(); }
  else if (op == "restart") { stop_kid(c); renew(c); start_kid(c); wm({ t: "child", id: c.id }); }
  else if (op == "stop") { stop_kid(c); }
  else if (op == "close") { stop_kid(c); disk_drop(disk, c.dkey); del(procs, c.pid); remove(order, indexof(order, c)); if (files[c.path] != null && fhash(c.path) == fhash("/System/kernel.nl")) { fs_remove(c.path); } save_tree(); wm({ t: "closed", id: c.id }); }
  else if (op == "rename") { c.name = str(v); save_tree(); }
  else if (op == "snapshot") { return snapshot(p, a, c, v); }
  else if (op == "restore") { return restore(p, a, c, v); }
  else { throw "不认识的操作 " + str(op); }
  treedirty = true; return true;
}
// ---------- 快照：保存、恢复、分叉。复制与写入按规模由发起进程付费，付清后在同一逻辑时点取得
fn count_ids(t) { let n = 1; for (let k of t) { n += count_ids(k.kids); } return n; }
fn all_ids(id, t, out) { push(out, id); for (let k of t) { all_ids(k.id, k.kids, out); } return out; }
fn map_tree(t, m) { let r = []; for (let k of t) { push(r, { pid: k.pid, id: m[k.id] != null ? m[k.id] : k.id, name: m[k.id] != null && k.name == k.id ? m[k.id] : k.name, st: k.st, rate: k.rate, err: k.err, kids: map_tree(k.kids, m) }); } return r; }
fn snapshot(p, a, c, path) {
  if (c.vm == null || !c.booted) { throw "子系统没有在运行，不能创建快照"; } if (path == null) { path = "/Documents/快照/" + c.id + "-" + floor(c.clock / 1000) + "s.snap"; a[3] = path; }
  path = norm(path); if (!paid(p, 500 + vm_size(c.vm) / 8, c_child, a)) { return null; }
  let i = 2; let q = path; while (files[q] != null) { q = replace(path, ".snap", " (" + i + ").snap"); i += 1; } path = q;
  let pre = c.pid + "/"; let d = {}; for (let k of keys(disp)) { if (starts(k, pre)) { d[substr(k, len(pre))] = disp[k]; } }
  let meta = { nosnap: 1, id: c.id, name: c.name, rate: c.rate, paused: c.paused, clock: c.clock, due: c.due, grant: c.grant, mem: c.mem, storage: c.storage, tree: c.tree, st: c.st, ksrc: files[c.path] != null ? fs_read(c.path) : "", ev: c.ev, total: c.total, w: c.w, h: c.h, count: count_ids(c.tree) };
  fs_write(path, json(meta) + "\n" + json(d) + "\n" + vm_save(c.vm)); note("快照已保存", c.name + " → " + path); return path;
}
fn read_snap(path) { let s = fs_read(norm(path)); if (!starts(s, "{\"nosnap\":1")) { throw "不是系统快照文件"; } let i = indexof(s, "\n"); let j = indexof(s, "\n", i + 1); return { meta: parse(substr(s, 0, i)), disp: substr(s, i + 1, j), vm: substr(s, j + 1) }; }
fn put_state(c, s) { let m = s.meta; c.rate = m.rate; c.paused = m.paused; c.stepping = 0; c.clock = m.clock; c.due = m.due; c.st = m.st; c.total = m.total; c.booted = true; c.phase = ""; c.err = null; c.pay = null; c.paidfor = false; c.wake = null; c.ev = []; let d = parse(s.disp); for (let k of keys(d)) { show(c.pid + "/" + k, pack(d[k])); } treedirty = true; }
fn restore(p, a, c, path) {
  let sz = files[norm(path)]; if (sz == null) { throw "快照文件不存在"; } if (!paid(p, 500 + sz.size / 8, c_child, a)) { return null; }
  let s = read_snap(path); if (s.meta.id != c.id) { throw "快照属于 " + s.meta.id + "，不能恢复到 " + c.id + "，可以改为分叉"; }
  let vm = vm_load(s.vm, c.mem, disk, c.dkey, c.vm); let old = renew(c); c.vm = vm; c.disk = disk_sub(disk, c.dkey, c.storage); c.tree = s.meta.tree; put_state(c, s);
  post(c, { t: "restored", k: 1, map: null, ident: { id: c.id, name: c.name, depth: ident.depth + 1, anc: child_ident() }, w: c.w, h: c.h });
  sys("remap", old + "/", c.pid + "/"); wm({ t: "remap", from: old + "/", to: c.pid + "/" }); clear_disp(old + "/"); wm({ t: "child", id: c.id }); note("已恢复快照", c.name + " 回到 " + fixed(c.clock / 1000, 1) + " 秒"); return c.id;
}
fn c_fork(p, a) { // 从快照文件启动独立的新子树
  let path = norm(a[1]); let sz = files[path]; if (sz == null) { throw "快照文件不存在"; }
  if (p.newid == null) { ask_ids(p, read_snap(path).meta.count, c_fork, a); return null; }
  if (!paid(p, 500 + sz.size / 8, c_fork, a)) { return null; }
  let ids = p.newid; p.newid = null; let s = read_snap(path); let m = s.meta; let olds = all_ids(m.id, m.tree, []); let map = {}; for (let i = 0; i < len(olds); i += 1) { map[olds[i]] = ids[i]; }
  let id = ids[0]; let src = "/System/kernels/" + id + ".nl"; let c = make_kid({ id: id, name: m.name == m.id ? id : m.name + " 分叉", src: src, dkey: id, grant: min(m.grant, def_grant()), mem: min(m.mem, floor(cfg.mem * 0.7)), storage: m.storage, rate: m.rate, w: m.w, h: m.h });
  try { fs_write(src, m.ksrc); c.vm = vm_load(s.vm, c.mem, disk, c.dkey); } catch (e) { disk_drop(disk, c.dkey); del(procs, c.pid); remove(order, indexof(order, c)); throw e; }
  c.disk = disk_sub(disk, c.dkey, c.storage); disk_limit(c.disk, c.storage); c.tree = map_tree(m.tree, map); put_state(c, s);
  post(c, { t: "restored", k: 1, map: map, ident: { id: id, name: c.name, depth: ident.depth + 1, anc: child_ident() }, w: c.w, h: c.h }); save_tree(); wm({ t: "child", id: id }); note("已分叉", m.name + " → " + c.name); return id;
}
fn on_restored(e) { // 本系统刚从快照恢复：更新身份，断开跨越快照范围的关系
  ident = e.ident; for (let k of keys(pend)) { let q = alive(pend[k]); if (q != null && q.st == "ask") { q.st = "ready"; vm_fail(q.vm, "系统已从快照恢复，请求已取消"); } } pend = {}; pendnew = {};
  for (let w of keys(wins)) { let x = wins[w]; if (x.proj >= e.k) { x.proj = 0; show("w" + w + "p", null); let q = alive(x.pid); if (q != null) { deliver(q, { from: 0, t: now, data: { t: "proj", on: false, wid: num(w) } }); } } }
  for (let p of order) { if (p.kind == "sys") {
      if (e.map != null && e.map[p.id] != null) { let o = p.id; p.id = e.map[o]; if (p.name == o) { p.name = p.id; } }
      if (p.vm != null) { push(p.ev, { t: "restored", k: e.k + 1, map: e.map, ident: { id: p.id, name: p.name, depth: ident.depth + 1, anc: child_ident() } }); } }
    else if (p.vm != null && p.pid != wmpid) { deliver(p, { from: 0, t: now, data: { t: "restored" } }); } }
  if (e.map != null) { save_tree(); } treedirty = true; wm({ t: "ident", ident: ident, w: e.w, h: e.h });
}
// ---------- 承载进程（子系统内核）向本内核发起的调用
fn give_tick(p) { p.st = "ready"; let d = p.due; p.due = 0; let ev = p.ev; p.ev = []; vm_ret(p.vm, { dt: d, grant: p.grant, ev: ev }); }
fn k_tick(p, a) { p.st = "tick"; hold = true; }
fn k_args(p, a) { return { id: p.id, name: p.name, depth: ident.depth + 1, anc: child_ident(), epoch: epoch + now, mem: p.mem, storage: p.storage, grant: p.grant, w: p.w, h: p.h }; }
fn k_disp(p, a) { let n = p.pid + "/" + a[1]; if (a[2] == null) { if (ends(n, "*")) { let pre = substr(n, 0, len(n) - 1); clear_disp(pre); } else { del(disp, n); sys("disp", n, null); if (ends(n, "p") || indexof(n, "/w") > 0) { wm({ t: "dispgone", name: n }); } } } else { disp[n] = a[2]; sys("disp", n, a[2]); } return true; }
fn k_up(p, a) { on_up(p, a[1]); return true; }
fn k_report(p, a) { p.tree = a[1]; treedirty = true; return true; }
fn k_remap(p, a) { let x = p.pid + "/" + a[1]; let y = p.pid + "/" + a[2]; sys("remap", x, y); wm({ t: "remap", from: x, to: y }); return true; }
fn k_limit(p, a) { vm_limit(p.vm, min(p.mem, a[1])); return true; }

// ==================================================== 飞控设备：传感器与舵面寄存器
fn c_plant(p, a) { p.sensor = a[1]; p.sensor_t = a[2] == null ? now : a[2]; return true; }
fn c_sensor(p, a) { let q = alive(a[1]); if (q == null || q.sensor == null) { return null; } let s = copy(q.sensor); s.now = now; return s; }
fn c_control(p, a) { let q = alive(a[1]); if (q == null) { return false; } deliver(q, { from: p.pid, t: now, data: { t: "ctl", at: now, u: a[2] } }); return true; }

// ==================================================== 其他系统调用
fn c_args(p, a) { return p.phase != "" ? p.args2 : p.args; }
fn c_self(p, a) { return p.pid; }
fn c_time(p, a) { return now; }
fn c_clock(p, a) { return epoch + now; }
fn c_exit(p, a) { hold = true; p.st = "done"; p.result = a[1]; reap(p); }
fn c_spawn(p, a) { let q = spawn(a[1], a[2], a[3] == null ? {} : a[3], p.pid); return q.pid; }
fn c_kill(p, a) { let q = need(a[1]); if (q.kind == "sys") { stop_kid(q); return true; } if (q.pid == p.pid) { hold = true; } return end_proc(q); }
fn c_wait(p, a) { let q = procs[a[1]]; if (q == null) { return null; } if (q.vm == null) { return { ok: q.st == "done", result: q.result, err: q.err }; } p.waits = q.pid; p.st = "waitpid"; hold = true; }
fn c_pstate(p, a) { let q = procs[a[1]]; if (q == null || q.vm == null) { return "gone"; } return state_of(q); }
fn c_procs(p, a) { let r = []; for (let q of order) { push(r, proc_info(q)); } return r; }
fn c_suspend(p, a) { let q = need(a[1]); if (q.kind == "sys") { q.paused = true; treedirty = true; return true; } if (q.vm == null) { throw "进程已经结束"; } q.susp = true; return true; }
fn c_resume(p, a) { let q = need(a[1]); if (q.kind == "sys") { q.paused = false; treedirty = true; return true; } q.susp = false; if (q.st == "recv" && len(q.q) > 0) { hand_over(q); } return true; }
fn c_quota(p, a) { let q = need(a[1]); q.quota = a[2] == null || a[2] <= 0 ? 1000000000 : floor(a[2]); if (q.kind == "sys") { q.grant = min(q.quota, 1000000000); save_tree(); } return true; }
fn c_print(p, a) { push(p.out, str(a[1])); if (len(p.out) > 300) { remove(p.out, 0, 60); p.lost = (p.lost == null ? 0 : p.lost) + 60; } return true; }
fn c_output(p, a) { let q = procs[a[1]]; if (q == null) { return null; } let lost = q.lost == null ? 0 : q.lost; let from = a[2] == null ? 0 : a[2]; return { lines: slice(q.out, max(0, from - lost)), n: len(q.out) + lost, st: state_of(q), err: q.err, result: q.result, total: q.total }; }
fn c_ident(p, a) { return ident; }
fn c_info(p, a) {
  let l = disk_limit(disk); return { ident: ident, budget: cfg.budget, grant: grant, got: budget, use: lastuse, self: selfuse, avg: avguse, avgself: avgself, mem: sysmem(), memlimit: cfg.mem, storage: disk_used(disk), storagelimit: l == null ? 0 : l, step: stepno, time: now, steptime: 1000 / 60 };
}
fn sysmem() { let m = self_mem(); for (let p of order) { if (p.vm != null) { m += vm_stat(p.vm).mem; } } return m; }
fn self_mem() { let n = 200000 + len(keys(files)) * 260; for (let k of keys(disp)) { n += 200 + bsize(disp[k]); } return n; }
fn c_setcfg(p, a) { let o = a[1]; for (let k of keys(o)) { cfg[k] = o[k]; } if (o.mem != null) { sys("selflimit", o.mem); } if (o.storage != null) { disk_limit(disk, o.storage); } fs_write("/System/config.json", json(cfg)); wm({ t: "cfg", cfg: cfg }); return true; }
fn c_getcfg(p, a) { return cfg; }
fn c_children(p, a) { let r = []; for (let c of kids()) { push(r, kid_info(c)); } return r; }
fn c_child_in(p, a) { let c = procs[a[1]]; if (c == null || c.vm == null) { return false; } return post(c, a[2]); }
fn c_child_size(p, a) { let c = kid(a[1]); if (c.w == a[2] && c.h == a[3]) { return false; } c.w = a[2]; c.h = a[3]; push(c.ev, { t: "size", w: a[2], h: a[3] }); return true; }
fn c_note(p, a) { note(a[1], a[2]); return true; }
fn c_wm_cmd(p, a) { wm({ t: "cmd", c: a[1], a: a[2], from: p.pid }); return true; }
fn c_watch(p, a) { p.watch = true; return true; }
fn c_host(p, a) { sys("host", p.pid, a[1]); return true; }
fn c_hassurf(p, a) { return disp[a[1]] != null; }
fn c_treeof(p, a) { return tree(); }

fn calls_init() {
  calls = { args: c_args, self: c_self, time: c_time, clock: c_clock, sleep: c_sleep, exit: c_exit, spawn: c_spawn, kill: c_kill, wait: c_wait, pstate: c_pstate, procs: c_procs, suspend: c_suspend, resume: c_resume, quota: c_quota,
    send: c_send, recv: c_recv, recvall: c_recvall, print: c_print, output: c_output,
    read: c_read, write: c_write, append: c_append, list: c_list, stat: c_stat, mkdir: c_mkdir, remove: c_remove, move: c_move, copy: c_copy, trash: c_trash, restore: c_restore, emptytrash: c_empty, watch: c_watch,
    gfx: c_gfx, win_open: c_win_open, win_set: c_win_set, win_close: c_win_close, wm: c_wm, wm_send: c_wm_send, wm_kill: c_wm_kill, wm_cmd: c_wm_cmd, note: c_note, hassurf: c_hassurf,
    project: c_project, down: c_down, ask: c_ask, tell: c_tell, leave: c_leave, plant: c_plant, sensor: c_sensor, control: c_control,
    ident: c_ident, info: c_info, setcfg: c_setcfg, getcfg: c_getcfg, tree: c_treeof, children: c_children, child_new: c_child_new, child: c_child, fork: c_fork, child_in: c_child_in, child_size: c_child_size, host: c_host };
  ccalls = { tick: k_tick, args: k_args, disp: k_disp, up: k_up, report: k_report, remap: k_remap, selflimit: k_limit, host: k_nohost };
}
fn k_nohost(p, a) { throw "只有根系统能使用宿主接口"; }

// ==================================================== 启动
fn boot() {
  let a = sys("args"); ident = { id: a.id, name: a.name, depth: a.depth, anc: a.anc }; epoch = a.epoch; disk = disk_self(); calls_init();
  files["/"] = { d: true, size: -1, h: null, mt: 0 }; dirs["/"] = {};
  for (let k of disk_keys(disk)) { if (ends(k, "/")) { let d = norm(k); if (files[d] == null) { reg(d, -1); } } else { reg(k, disk_size(disk, k)); } }
  grant = a.grant; cfg = { budget: 0, mem: a.mem, storage: a.storage, wm: a.wm == null ? "/System/apps/wm.nl" : a.wm, wallpaper: 0, accent: ident.depth };
  let c = disk_get(disk, "/System/config.json"); if (c != null) { let o = parse(c); for (let k of keys(o)) { cfg[k] = o[k]; } cfg.mem = min(cfg.mem, a.mem); if (a.wm != null) { cfg.wm = a.wm; } }
  for (let d of ["/Documents", "/Downloads", "/Trash", "/System/kernels"]) { if (dirs[d] == null) { fs_mkdir(d); } }
  scr = { w: a.w, h: a.h }; let w = spawn(cfg.wm, { w: a.w, h: a.h }, { name: a.wm == null ? "窗口管理" : "桌面外壳", app: "wm" }, 0); wmpid0 = w.pid; wmpid = w.pid;
  let t = disk_get(disk, "/System/tree.json"); // 重启后按保留的系统树重新启动直属子系统
  if (t != null) { for (let o of parse(t)) { o.grant = max(200, o.grant); let k = make_kid(o); start_kid(k); wm({ t: "child", id: k.id }); } }
}
fn start() {
  boot();
  while (true) { step(sys("tick")); }
}
