// 内核程序 kernel.k
// 每个子系统都由一份本程序运行：它作为父系统中的承载进程被执行，
// 自己实现进程表、调度、等待与唤醒、消息投递、文件系统与系统调用分发，
// 并把子系统内的程序载入、编译（经编译器进程）后交给宿主执行环境运行。
// 修改本文件并在父系统编辑器中保存，重启该子系统后生效。

let cfg = null;
let mid = null;
let sysName = null;
let parentId = null;

let procs = null;
let order = null;
let rr = null;

let fs = null;
let fsDirty = null;
let lastPersist = null;

let time = null;
let lastParentTime = null;
let rate = null;
let budget = null;
let memLimit = null;
let storageLimit = null;

let wmPid = null;
let compilerPid = null;
let apps = null;
let systems = null;
let sysOrder = null;
let jobs = null;
let jobSeq = null;
let kq = null;
let compileCache = null;
let compilerSrc = null;
let defaultQuota = null;
let stepCount = null;
let kernelErr = null;
let clipboard = null;
let notices = null;
let depth = null;

func init() {
  mid = "";
  sysName = "";
  parentId = null;
  procs = {};
  order = [];
  rr = 0;
  fs = {};
  fsDirty = false;
  lastPersist = 0;
  time = 0;
  lastParentTime = 0;
  rate = 1;
  budget = 30000;
  memLimit = 0;
  storageLimit = 0;
  wmPid = 0;
  compilerPid = 0;
  apps = {};
  systems = {};
  sysOrder = [];
  jobs = {};
  jobSeq = 1;
  kq = [];
  compileCache = {};
  compilerSrc = "";
  defaultQuota = 6000;
  stepCount = 0;
  kernelErr = null;
  clipboard = "";
  notices = [];
  depth = 1;
}

// ------------------------------------------------------------ 文件系统
func normPath(p) {
  let parts = split(p, "/");
  let out = [];
  let i = 0;
  while (i < len(parts)) {
    let s = parts[i];
    if (s == "" || s == ".") { }
    else {
      if (s == "..") { if (len(out) > 0) { pop(out); } }
      else { push(out, s); }
    }
    i = i + 1;
  }
  return "/" + join(out, "/");
}
func parentOf(p) {
  let i = ridx(p, "/");
  if (i <= 0) { return "/"; }
  return sub(p, 0, i);
}
func baseOf(p) {
  let i = ridx(p, "/");
  return sub(p, i + 1, len(p));
}
func fsIsDir(p) { return has(fs, p) && fs[p]["t"] == "d"; }
func fsRead(p) {
  if (!has(fs, p)) { return null; }
  let e = fs[p];
  if (e["t"] != "f") { return null; }
  return e["d"];
}
func fsMkdir(p) {
  let np = normPath(p);
  if (np == "/") { return true; }
  if (has(fs, np)) { return fs[np]["t"] == "d"; }
  let dir = parentOf(np);
  if (!fsIsDir(dir)) { if (!fsMkdir(dir)) { return false; } }
  fs[np] = {"t": "d", "d": null};
  syscall("dev_store_write", mid, np + "/", "");
  return true;
}
func fsWrite(p, data) {
  let np = normPath(p);
  let dir = parentOf(np);
  if (!fsIsDir(dir)) { if (!fsMkdir(dir)) { return false; } }
  let old = 0;
  if (has(fs, np) && fs[np]["t"] == "f") { old = len(fs[np]["d"]); }
  let used = syscall("dev_store_used", mid);
  if (used - old + len(data) > storageLimit) { return false; }
  let ok = syscall("dev_store_write", mid, np, data);
  if (!ok) { return false; }
  fs[np] = {"t": "f", "d": data};
  fsDirty = true;
  return true;
}
func fsDelete(p) {
  let np = normPath(p);
  if (!has(fs, np)) { return false; }
  if (fs[np]["t"] == "d") {
    let items = fsList(np);
    let i = 0;
    while (i < len(items)) { fsDelete(items[i]["path"]); i = i + 1; }
  }
  del(fs, np);
  syscall("dev_store_delete", mid, np);
  syscall("dev_store_delete", mid, np + "/");
  fsDirty = true;
  return true;
}
func fsRename(a, b) {
  let na = normPath(a);
  let nb = normPath(b);
  if (!has(fs, na)) { return false; }
  if (fs[na]["t"] == "d") {
    let items = fsList(na);
    let i = 0;
    while (i < len(items)) {
      let it = items[i];
      fsRename(it["path"], nb + "/" + it["name"]);
      i = i + 1;
    }
    fsDelete(na);
    return true;
  }
  let d = fsRead(na);
  if (!fsWrite(nb, d)) { return false; }
  fsDelete(na);
  return true;
}
func fsList(p) {
  let np = normPath(p);
  let out = [];
  let ks = keys(fs);
  let i = 0;
  while (i < len(ks)) {
    let k = ks[i];
    if (k != np && parentOf(k) == np) {
      let e = fs[k];
      let sz = 0;
      if (e["d"] != null) { sz = len(e["d"]); }
      push(out, {"name": baseOf(k), "path": k, "type": e["t"], "size": sz});
    }
    i = i + 1;
  }
  return out;
}
func fsLoad() {
  let names = syscall("dev_store_list", mid);
  let i = 0;
  while (i < len(names)) {
    let nm = names[i];
    if (ends(nm, "/")) { fs[sub(nm, 0, len(nm) - 1)] = {"t": "d", "d": null}; }
    else {
      let d = syscall("dev_store_read", mid, nm);
      fs[nm] = {"t": "f", "d": d};
    }
    i = i + 1;
  }
  if (!has(fs, "/")) { fs["/"] = {"t": "d", "d": null}; }
}

// ------------------------------------------------------------ 进程表
func procMemLimit() {
  let per = memLimit / 3;
  if (per < 262144) { per = 262144; }
  return per;
}
func addProc(pid, name, path, kind, ppid) {
  let p = {"pid": pid, "name": name, "path": path, "state": "ready", "quota": defaultQuota,
    "used": 0, "own": 0, "inner": 0, "total": 0, "queue": [], "wait": null, "wake": 0,
    "pending": null, "err": null, "result": null, "done": 0, "work": 0,
    "kind": kind, "born": time, "stepDone": false, "suspended": false, "msgs": 0, "timeout": false, "ppid": ppid};
  procs[pid] = p;
  push(order, pid);
  syscall("dev_proc_setmem", mid, pid, procMemLimit());
  return p;
}
func ret(p, v) {
  syscall("dev_return", mid, p["pid"], v);
}
func deliver(pid, data, from) {
  if (pid == 0) { push(kq, {"from": from, "data": clone(data)}); return true; }
  if (!has(procs, pid)) { return false; }
  let p = procs[pid];
  let msg = {"from": from, "data": clone(data), "t": time};
  push(p["queue"], msg);
  p["msgs"] = p["msgs"] + 1;
  if (p["state"] == "waiting" && p["wait"] == "msg") {
    p["state"] = "ready";
    p["wait"] = null;
    ret(p, p["queue"][0]);
    remove(p["queue"], 0);
  }
  return true;
}
func finishProc(p, state, msg) {
  p["state"] = state;
  if (msg != null) { p["err"] = msg; }
  syscall("dev_proc_free", mid, p["pid"]);
  if (wmPid != 0 && wmPid != p["pid"]) {
    deliver(wmPid, {"type": "proc_exit", "pid": p["pid"], "state": state, "err": p["err"], "name": p["name"]}, 0);
  }
  if (has(apps, p["name"])) { del(apps, p["name"]); }
}
func killTree(pid) {
  let n = 0;
  let i = 0;
  while (i < len(order)) {
    let q = procs[order[i]];
    if (q["ppid"] == pid && q["state"] != "ended" && q["state"] != "error") {
      n = n + killTree(q["pid"]);
    }
    i = i + 1;
  }
  if (has(procs, pid)) {
    let t = procs[pid];
    if (t["state"] != "ended" && t["state"] != "error") { finishProc(t, "ended", null); n = n + 1; }
  }
  return n;
}
func wakeTimers() {
  let i = 0;
  while (i < len(order)) {
    let p = procs[order[i]];
    if (p["state"] == "waiting" && p["wait"] == "sleep" && time >= p["wake"]) {
      p["state"] = "ready";
      p["wait"] = null;
      ret(p, null);
    }
    if (p["state"] == "waiting" && p["wait"] == "msg" && p["timeout"] && time >= p["wake"] && len(p["queue"]) == 0) {
      p["state"] = "ready";
      p["wait"] = null;
      p["timeout"] = false;
      ret(p, null);
    }
    i = i + 1;
  }
}

// ------------------------------------------------------------ 编译与启动
func cacheName(path) { return replace(path, "/", "_"); }
// 应用源文件以 //#include lib 开头时，编译前拼接通用界面库
func loadSource(path) {
  let src = fsRead(path);
  if (src == null) { return null; }
  if (starts(src, "//#include lib")) {
    let lib = fsRead("/sys/lib.k");
    if (lib != null) { src = lib + "
" + src; }
  }
  return src;
}
func startFromCode(code, name, path, args, kind, ppid) {
  let r = syscall("dev_proc_create", mid, code, name, false, args);
  if (!r["ok"]) { return null; }
  let p = addProc(r["pid"], name, path, kind, ppid);
  return p;
}
func requestCompile(path, name, args, requester, kind) {
  let src = loadSource(path);
  if (src == null) { return {"ok": false, "err": "找不到程序文件 " + path}; }
  if (has(compileCache, path) && compileCache[path]["src"] == src) {
    let p = startFromCode(compileCache[path]["code"], name, path, args, kind, requester);
    if (p == null) { return {"ok": false, "err": "无法创建进程"}; }
    return {"ok": true, "pid": p["pid"], "now": true};
  }
  let cn = cacheName(path);
  let csrc = fsRead("/sys/cache/" + cn + ".src");
  let ccode = fsRead("/sys/cache/" + cn + ".kc");
  let stamp = fsRead("/sys/cache/compiler.stamp");
  if (csrc == src && ccode != null && stamp == compilerSrc) {
    compileCache[path] = {"src": src, "code": ccode};
    let p2 = startFromCode(ccode, name, path, args, kind, requester);
    if (p2 == null) { return {"ok": false, "err": "无法创建进程"}; }
    return {"ok": true, "pid": p2["pid"], "now": true};
  }
  if (compilerPid == 0 || !has(procs, compilerPid) || procs[compilerPid]["state"] == "ended" || procs[compilerPid]["state"] == "error") {
    return {"ok": false, "err": "编译器进程不可用"};
  }
  let job = {"id": jobSeq, "kind": kind, "path": path, "name": name, "args": args,
    "requester": requester, "src": src, "out": "/sys/cache/" + cn + ".kc"};
  jobSeq = jobSeq + 1;
  jobs[job["id"]] = job;
  deliver(compilerPid, {"cmd": "compile", "src": src, "out": job["out"], "job": job["id"]}, 0);
  return {"ok": true, "pending": job["id"]};
}
func handleCompileReply(msg) {
  let d = msg["data"];
  let id = d["job"];
  if (!has(jobs, id)) { return; }
  let job = jobs[id];
  del(jobs, id);
  if (!d["ok"]) {
    if (job["requester"] != 0 && has(procs, job["requester"])) {
      let p = procs[job["requester"]];
      p["state"] = "ready"; p["wait"] = null;
      ret(p, {"ok": false, "err": "编译失败：" + d["err"]});
    }
    if (job["kind"] == "wm") { kernelErr = "窗口管理程序编译失败：" + d["err"]; }
    return;
  }
  let code = fsRead(job["out"]);
  if (code == null) { return; }
  compileCache[job["path"]] = {"src": job["src"], "code": code};
  fsWrite("/sys/cache/" + cacheName(job["path"]) + ".src", job["src"]);
  if (job["kind"] == "carrier") { handleCarrierJob(job, code); return; }
  if (job["kind"] == "compiler") {
    // 重新编译了编译器自身：替换编译结果并重启编译器进程
    fsWrite("/sys/compiler.kc", code);
    fsWrite("/sys/compiler.src", job["src"]);
    compilerSrc = job["src"];
    fsWrite("/sys/cache/compiler.stamp", compilerSrc);
    compileCache = {};
    if (compilerPid != 0 && has(procs, compilerPid)) { finishProc(procs[compilerPid], "ended", null); }
    compilerPid = 0;
    startCompiler();
    return;
  }
  let p = startFromCode(code, job["name"], job["path"], job["args"], job["kind"], job["requester"]);
  if (p == null) { return; }
  if (job["kind"] == "wm") { wmPid = p["pid"]; }
  if (job["requester"] != 0 && has(procs, job["requester"])) {
    let q = procs[job["requester"]];
    q["state"] = "ready"; q["wait"] = null;
    ret(q, {"ok": true, "pid": p["pid"]});
  }
}
func startCompiler() {
  let code = fsRead("/sys/compiler.kc");
  if (code == null) { kernelErr = "缺少 /sys/compiler.kc"; return false; }
  let p = startFromCode(code, "compiler", "/sys/compiler.k", [], "compiler", 0);
  if (p == null) { kernelErr = "无法启动编译器"; return false; }
  compilerPid = p["pid"];
  p["quota"] = defaultQuota * 4;
  return true;
}

// ------------------------------------------------------------ 系统调用分发
func handleSyscall(p, name, args) {
  // ---- 身份与时间 ----
  if (name == "self") { ret(p, p["pid"]); return; }
  if (name == "machine_id") { ret(p, mid); return; }
  if (name == "system_name") { ret(p, sysName); return; }
  if (name == "time") { ret(p, time); return; }
  if (name == "sleep") {
    p["state"] = "waiting"; p["wait"] = "sleep"; p["wake"] = time + num(args[0]);
    return;
  }
  if (name == "yield") { p["stepDone"] = true; ret(p, null); return; }

  // ---- 进程 ----
  if (name == "spawn" || name == "exec") {
    let path = args[0];
    let nm = args[1];
    if (nm == null) { nm = baseOf(path); }
    let a = args[2];
    if (a == null) { a = []; }
    let r = requestCompile(path, nm, a, p["pid"], "program");
    if (has(r, "now")) { ret(p, r); return; }
    if (!r["ok"]) { ret(p, r); return; }
    p["state"] = "waiting"; p["wait"] = "spawn"; p["pending"] = {"name": name, "args": args};
    return;
  }
  if (name == "kill") {
    let t = procs[args[0]];
    if (t == null) { ret(p, false); return; }
    finishProc(t, "ended", null);
    ret(p, true);
    return;
  }
  if (name == "kill_tree") {
    let root = num(args[0]);
    let out = killTree(root);
    ret(p, out);
    return;
  }
  if (name == "text_width") { ret(p, syscall("dev_text_width", str(args[0]), num(args[1]), args[2], args[3])); return; }
  if (name == "proc_ctl") {
    let t = procs[args[0]];
    let cmd = args[1];
    if (t == null) { ret(p, false); return; }
    if (cmd == "suspend") {
      if (t["state"] == "ready" || t["state"] == "waiting") { t["suspended"] = true; t["state"] = "suspended"; }
      ret(p, true); return;
    }
    if (cmd == "resume") {
      if (t["state"] == "suspended") {
        t["suspended"] = false;
        if (t["wait"] == "msg" && len(t["queue"]) > 0) {
          t["state"] = "ready"; t["wait"] = null;
          ret(t, t["queue"][0]); remove(t["queue"], 0);
        } else { t["state"] = "ready"; }
      }
      ret(p, true); return;
    }
    if (cmd == "kill") { finishProc(t, "ended", null); ret(p, true); return; }
    ret(p, false);
    return;
  }
  if (name == "set_quota") {
    let t = procs[args[0]];
    if (t == null) { ret(p, false); return; }
    t["quota"] = max(1, num(args[1]));
    ret(p, true);
    return;
  }
  if (name == "proc_info") {
    let t = procs[args[0]];
    if (t == null) { ret(p, null); return; }
    let info = syscall("dev_proc_info", mid, t["pid"]);
    ret(p, {"pid": t["pid"], "name": t["name"], "path": t["path"], "state": t["state"], "quota": t["quota"],
      "used": t["used"], "total": t["total"], "mem": info["mem"], "err": t["err"], "result": t["result"],
      "done": t["done"], "work": t["work"], "queue": len(t["queue"]), "kind": t["kind"], "wait": t["wait"]});
    return;
  }
  if (name == "tasks") {
    let out = [];
    let i = 0;
    while (i < len(order)) {
      let t = procs[order[i]];
      let info = syscall("dev_proc_info", mid, t["pid"]);
      let mem = 0;
      if (info != null) { mem = info["mem"]; }
      push(out, {"pid": t["pid"], "name": t["name"], "path": t["path"], "state": t["state"], "quota": t["quota"],
        "used": t["used"], "own": t["own"], "inner": t["inner"], "total": t["total"], "mem": mem,
        "err": t["err"], "result": t["result"], "done": t["done"], "work": t["work"],
        "queue": len(t["queue"]), "kind": t["kind"], "wait": t["wait"]});
      i = i + 1;
    }
    ret(p, out);
    return;
  }

  // ---- 消息 ----
  if (name == "send") {
    let ok = deliver(num(args[0]), args[1], p["pid"]);
    ret(p, ok);
    return;
  }
  if (name == "recv") {
    if (len(p["queue"]) > 0) { ret(p, p["queue"][0]); remove(p["queue"], 0); return; }
    p["state"] = "waiting"; p["wait"] = "msg";
    return;
  }
  if (name == "recv_timeout") {
    if (len(p["queue"]) > 0) { ret(p, p["queue"][0]); remove(p["queue"], 0); return; }
    p["state"] = "waiting"; p["wait"] = "msg"; p["wake"] = time + num(args[0]); p["timeout"] = true;
    return;
  }
  if (name == "recv_nowait") {
    if (len(p["queue"]) > 0) { ret(p, p["queue"][0]); remove(p["queue"], 0); return; }
    ret(p, null);
    return;
  }

  // ---- 文件 ----
  if (name == "file_read") { ret(p, fsRead(normPath(args[0]))); return; }
  if (name == "file_write") { ret(p, fsWrite(args[0], str(args[1]))); return; }
  if (name == "file_list") { ret(p, fsList(args[0])); return; }
  if (name == "file_delete") { ret(p, fsDelete(args[0])); return; }
  if (name == "file_mkdir") { ret(p, fsMkdir(args[0])); return; }
  if (name == "file_exists") { ret(p, has(fs, normPath(args[0]))); return; }
  if (name == "file_rename") { ret(p, fsRename(args[0], args[1])); return; }
  if (name == "file_stat") {
    let np = normPath(args[0]);
    if (!has(fs, np)) { ret(p, null); return; }
    let e = fs[np];
    let sz = 0;
    if (e["d"] != null) { sz = len(e["d"]); }
    ret(p, {"path": np, "type": e["t"], "size": sz, "name": baseOf(np)});
    return;
  }

  // ---- 显示 ----
  if (name == "surface_create") { ret(p, syscall("dev_surface_create", mid, num(args[0]), num(args[1]))); return; }
  if (name == "surface_set") {
    syscall("dev_charge", mid, p["pid"]);
    let ok = syscall("dev_surface_set", mid, num(args[0]), args[1]);
    syscall("dev_charge", mid, 0);
    ret(p, ok);
    return;
  }
  if (name == "surface_3d") {
    syscall("dev_charge", mid, p["pid"]);
    let ok = syscall("dev_surface_3d", mid, num(args[0]), args[1], args[2]);
    syscall("dev_charge", mid, 0);
    ret(p, ok);
    return;
  }
  if (name == "surface_resize") { ret(p, syscall("dev_surface_resize", mid, num(args[0]), num(args[1]), num(args[2]))); return; }
  if (name == "ancestors") { ret(p, syscall("dev_ancestors", mid)); return; }
  if (name == "pick3d") { ret(p, syscall("dev_pick3d", mid, num(args[0]), num(args[1]), num(args[2]))); return; }
  if (name == "surface_free") { ret(p, syscall("dev_surface_free", mid, num(args[0]))); return; }
  if (name == "surface_info") { ret(p, syscall("dev_surface_info", mid, num(args[0]))); return; }
  if (name == "screen_size") { let zz = syscall("dev_screen_size", mid); ret(p, zz); return; }
  if (name == "screen_set") {
    if (p["pid"] != wmPid) { ret(p, false); return; }
    syscall("dev_charge", mid, p["pid"]);
    let ok = syscall("dev_screen_set", mid, args[0]);
    syscall("dev_charge", mid, 0);
    ret(p, ok);
    return;
  }
  if (name == "register_wm") {
    wmPid = p["pid"];
    apps["wm"] = p["pid"];
    ret(p, true);
    return;
  }
  if (name == "register_app") { apps[str(args[0])] = p["pid"]; ret(p, true); return; }
  if (name == "app_pid") {
    let nm = str(args[0]);
    if (nm == "wm" && wmPid != 0) { ret(p, wmPid); return; }
    ret(p, apps[nm]);
    return;
  }

  // ---- 状态报告 ----
  if (name == "report") { p["result"] = args[0]; p["err"] = args[1]; ret(p, true); return; }
  if (name == "progress") { p["done"] = num(args[0]); p["work"] = num(args[1]); ret(p, true); return; }
  if (name == "view_report") { ret(p, syscall("dev_bench_report", mid, str(args[0]), args[1])); return; }
  if (name == "notify") {
    if (wmPid != 0) { deliver(wmPid, {"type": "notify", "title": str(args[0]), "text": str(args[1])}, 0); }
    ret(p, true);
    return;
  }
  if (name == "clipboard_set") { clipboard = str(args[0]); ret(p, true); return; }
  if (name == "clipboard_get") { ret(p, clipboard); return; }

  // ---- 跨系统总线 ----
  if (name == "bus_send") {
    let target = str(args[0]);
    let payload = {"from": mid, "data": clone(args[1])};
    syscall("dev_charge", mid, p["pid"]);
    let ok = syscall("dev_bus_send", mid, target, payload);
    syscall("dev_charge", mid, 0);
    ret(p, ok);
    return;
  }

  // ---- 资源与配额 ----
  if (name == "set_budget") { budget = max(100, num(args[0])); ret(p, true); return; }
  if (name == "set_rate") { rate = max(0.05, num(args[0])); ret(p, true); return; }
  if (name == "set_limits") {
    if (args[0] != null) { memLimit = num(args[0]); }
    if (args[1] != null) { storageLimit = num(args[1]); }
    syscall("dev_machine_set", mid, {"memLimit": memLimit, "storageLimit": storageLimit});
    ret(p, true);
    return;
  }
  if (name == "config") {
    let used = syscall("dev_store_used", mid);
    let mem = syscall("dev_machine_mem", mid);
    let kids = [];
    let i = 0;
    while (i < len(sysOrder)) { push(kids, systems[sysOrder[i]]); i = i + 1; }
    ret(p, {"id": mid, "name": sysName, "parent": parentId, "time": time, "rate": rate, "budget": budget,
      "memLimit": memLimit, "memUsed": mem, "storageLimit": storageLimit, "storageUsed": used,
      "defaultQuota": defaultQuota, "systems": kids, "procs": len(order), "kernelErr": kernelErr, "depth": depth,
      "step": stepCount});
    return;
  }

  // ---- 子系统管理 ----
  if (name == "system_create") { ret(p, systemCreate(str(args[0]), args[1])); return; }
  if (name == "system_list") {
    let out = [];
    let i = 0;
    while (i < len(sysOrder)) { push(out, systems[sysOrder[i]]); i = i + 1; }
    ret(p, out);
    return;
  }
  if (name == "system_ctl") { ret(p, systemCtl(str(args[0]), str(args[1]), args[2])); return; }
  if (name == "system_resize") { ret(p, syscall("dev_resize", str(args[0]), num(args[1]), num(args[2]))); return; }
  if (name == "system_input") { ret(p, syscall("dev_input", str(args[0]), args[1])); return; }
  if (name == "system_info") {
    let info = syscall("dev_machine_get", str(args[0]));
    ret(p, info);
    return;
  }
  if (name == "kernel_path") { ret(p, "/Systems/" + str(args[0]) + "/kernel.k"); return; }
  if (name == "set_grant") {
    let sid = str(args[0]);
    if (!has(systems, sid)) { ret(p, false); return; }
    let s = systems[sid];
    s["grant"] = max(100, num(args[1]));
    if (has(procs, s["pid"])) { procs[s["pid"]]["quota"] = s["grant"]; }
    ret(p, true);
    return;
  }

  // ---- 未知系统调用 ----
  p["err"] = "未知的系统调用 " + name;
  ret(p, null);
}

// ------------------------------------------------------------ 子系统
func seedChild(cid) {
  let ks = keys(fs);
  let i = 0;
  let n = 0;
  while (i < len(ks)) {
    let k = ks[i];
    if (starts(k, "/sys/") || starts(k, "/Demo/") || starts(k, "/Documents/")) {
      let e = fs[k];
      if (e["t"] == "f") {
        if (syscall("dev_store_write", cid, k, e["d"])) { n = n + 1; }
      } else {
        syscall("dev_store_write", cid, k + "/", "");
      }
    }
    i = i + 1;
  }
  return n;
}
func writeSystemMeta(cid, meta) {
  fsMkdir("/Systems/" + cid);
  fsWrite("/Systems/" + cid + "/system.json", json(meta));
}
func systemCreate(nm, opts) {
  if (opts == null) { opts = {}; }
  let cid = syscall("dev_next_system_id");
  let w = 900;
  let h = 560;
  if (has(opts, "w")) { w = num(opts["w"]); }
  if (has(opts, "h")) { h = num(opts["h"]); }
  let grant = budget / 2;
  if (has(opts, "grant")) { grant = num(opts["grant"]); }
  let mem = memLimit / 2;
  if (has(opts, "mem")) { mem = num(opts["mem"]); }
  let stor = storageLimit / 2;
  if (has(opts, "storage")) { stor = num(opts["storage"]); }
  let ccfg = {"id": cid, "name": nm, "storage": "sys/" + cid, "mem": mem, "storage": stor,
    "w": w, "h": h, "seed": stepCount + 7};
  syscall("dev_machine_create", ccfg);
  let n = seedChild(cid);
  // 内核源文件：每个子系统在父系统中有一份自己的副本
  let ksrc = fsRead("/sys/kernel.k");
  if (ksrc == null) { ksrc = fsRead("/Systems/" + cid + "/kernel.k"); }
  if (ksrc == null) { return {"ok": false, "err": "缺少内核源文件 /sys/kernel.k"}; }
  writeSystemMeta(cid, {"id": cid, "name": nm, "grant": grant, "mem": mem, "storage": stor,
    "w": w, "h": h, "created": time});
  fsWrite("/Systems/" + cid + "/kernel.k", ksrc);
  let r = startCarrier(cid, nm, grant, mem, stor, w, h);
  if (!r["ok"]) { return r; }
  return {"ok": true, "id": cid, "pid": r["pid"]};
}
func startCarrier(cid, nm, grant, mem, stor, w, h) {
  let path = "/Systems/" + cid + "/kernel.k";
  let src = fsRead(path);
  if (src == null) { return {"ok": false, "err": "缺少内核源文件 " + path}; }
  let code = null;
  if (has(compileCache, path) && compileCache[path]["src"] == src) { code = compileCache[path]["code"]; }
  let cn = cacheName(path);
  let csrc = fsRead("/sys/cache/" + cn + ".src");
  let ccode = fsRead("/sys/cache/" + cn + ".kc");
  let stamp = fsRead("/sys/cache/compiler.stamp");
  if (code == null && csrc == src && ccode != null && stamp == compilerSrc) {
    code = ccode;
    compileCache[path] = {"src": src, "code": code};
  }
  if (code == null) {
    // 需要先编译：交由编译器进程，完成后在 handleCompileReply 里启动承载进程
    if (compilerPid == 0) { return {"ok": false, "err": "编译器不可用"}; }
    let job = {"id": jobSeq, "kind": "carrier", "path": path, "name": "carrier:" + cid, "args": [],
      "requester": 0, "src": src, "out": "/sys/cache/" + cn + ".kc",
      "sys": cid, "grant": grant, "mem": mem, "storage": stor, "w": w, "h": h, "sysname": nm};
    jobSeq = jobSeq + 1;
    jobs[job["id"]] = job;
    deliver(compilerPid, {"cmd": "compile", "src": src, "out": job["out"], "job": job["id"]}, 0);
    systems[cid] = {"id": cid, "name": nm, "pid": 0, "state": "starting", "grant": grant,
      "mem": mem, "storage": stor, "w": w, "h": h, "kernel": path, "err": null};
    push(sysOrder, cid);
    return {"ok": true, "pending": true};
  }
  let ccfg = {"id": cid, "name": nm, "parent": mid, "grant": grant, "budget": grant,
    "mem": mem, "storage": stor, "w": w, "h": h};
  let r = syscall("dev_proc_create", mid, code, "carrier:" + cid, true, [ccfg]);
  if (!r["ok"]) {
    systems[cid] = {"id": cid, "name": nm, "pid": 0, "state": "error", "grant": grant,
      "mem": mem, "storage": stor, "w": w, "h": h, "kernel": path, "err": r["err"]};
    if (find(sysOrder, cid) < 0) { push(sysOrder, cid); }
    return {"ok": false, "err": r["err"]};
  }
  let pid = r["pid"];
  let p = addProc(pid, "carrier:" + cid, path, "carrier");
  p["quota"] = grant;
  p["sys"] = cid;
  systems[cid] = {"id": cid, "name": nm, "pid": pid, "state": "running", "grant": grant,
    "mem": mem, "storage": stor, "w": w, "h": h, "kernel": path, "err": null};
  if (find(sysOrder, cid) < 0) { push(sysOrder, cid); }
  return {"ok": true, "pid": pid};
}
func handleCarrierJob(job, code) {
  let cid = job["sys"];
  let ccfg = {"id": cid, "name": job["sysname"], "parent": mid, "grant": job["grant"],
    "budget": job["grant"], "mem": job["mem"], "storage": job["storage"], "w": job["w"], "h": job["h"]};
  let r = syscall("dev_proc_create", mid, code, "carrier:" + cid, true, [ccfg]);
  if (!r["ok"]) {
    systems[cid]["state"] = "error";
    systems[cid]["err"] = r["err"];
    return;
  }
  let p = addProc(r["pid"], "carrier:" + cid, job["path"], "carrier", 0);
  p["quota"] = job["grant"];
  p["sys"] = cid;
  systems[cid]["pid"] = r["pid"];
  systems[cid]["state"] = "running";
  systems[cid]["err"] = null;
}
func systemCtl(sid, cmd, arg) {
  if (!has(systems, sid)) { return {"ok": false, "err": "没有这个子系统"}; }
  let s = systems[sid];
  if (cmd == "pause") {
    syscall("dev_machine_set", sid, {"paused": true});
    s["state"] = "paused";
    return {"ok": true};
  }
  if (cmd == "resume") {
    syscall("dev_machine_set", sid, {"paused": false});
    s["state"] = "running";
    return {"ok": true};
  }
  if (cmd == "step") {
    if (!syscall("dev_machine_get", sid)["paused"]) { return {"ok": false, "err": "只能单步已暂停的子系统"}; }
    syscall("dev_machine_set", sid, {"stepReq": true});
    return {"ok": true};
  }
  if (cmd == "grant") {
    s["grant"] = max(100, num(arg));
    if (s["pid"] != 0 && has(procs, s["pid"])) { procs[s["pid"]]["quota"] = s["grant"]; }
    return {"ok": true};
  }
  if (cmd == "rate") {
    syscall("dev_machine_set", sid, {"rate": max(0.05, num(arg))});
    return {"ok": true};
  }
  if (cmd == "stop" || cmd == "shutdown") {
    killSystem(sid);
    del(systems, sid);
    remove(sysOrder, find(sysOrder, sid));
    return {"ok": true};
  }
  if (cmd == "restart") {
    killSystem(sid);
    let nm = s["name"];
    let grant = s["grant"];
    let mem = s["mem"];
    let stor = s["storage"];
    let w = s["w"];
    let h = s["h"];
    del(systems, sid);
    remove(sysOrder, find(sysOrder, sid));
    // 保留系统树结构：重新创建实例并按其 /Systems 目录重建后代
    let r = restartSystem(sid, nm, grant, mem, stor, w, h);
    return r;
  }
  if (cmd == "snapshot") {
    let text = syscall("dev_machine_save", sid);
    if (text == null) { return {"ok": false, "err": "无法保存快照"}; }
    let path = "/Snapshots/" + sid + "-" + str(stepCount) + ".snap";
    if (arg != null) { path = str(arg); }
    if (!fsWrite(path, text)) { return {"ok": false, "err": "存储配额不足，无法写入快照"}; }
    return {"ok": true, "path": path, "size": len(text)};
  }
  if (cmd == "restore") {
    let path = str(arg);
    let text = fsRead(path);
    if (text == null) { return {"ok": false, "err": "找不到快照文件 " + path}; }
    killSystem(sid);
    let r = syscall("dev_machine_load", text, {"id": sid, "storage": "sys/" + sid});
    if (r == null) { return {"ok": false, "err": "快照无法恢复"}; }
    rebindSystem(sid, s);
    return {"ok": true};
  }
  if (cmd == "fork") {
    let path = str(arg);
    let text = fsRead(path);
    if (text == null) { return {"ok": false, "err": "找不到快照文件 " + path}; }
    let nid = syscall("dev_next_system_id");
    let r = syscall("dev_machine_load", text, {"id": nid, "suffix": "@" + nid, "storage": "sys/" + nid});
    if (r == null) { return {"ok": false, "err": "快照无法分叉"}; }
    let nm = s["name"] + "（分叉）";
    let carrier = 0;
    let info = syscall("dev_machine_get", nid);
    if (info != null) { carrier = info["owner"]; }
    let p = addProc(carrier, "carrier:" + nid, "/Systems/" + sid + "/kernel.k", "carrier", 0);
    p["quota"] = s["grant"];
    p["sys"] = nid;
    systems[nid] = {"id": nid, "name": nm, "pid": carrier, "state": "running", "grant": s["grant"],
      "mem": s["mem"], "storage": s["storage"], "w": s["w"], "h": s["h"],
      "kernel": "/Systems/" + sid + "/kernel.k", "err": null};
    push(sysOrder, nid);
    fsMkdir("/Systems/" + nid);
    fsWrite("/Systems/" + nid + "/kernel.k", fsRead("/Systems/" + sid + "/kernel.k"));
    writeSystemMeta(nid, {"id": nid, "name": nm, "grant": s["grant"], "mem": s["mem"],
      "storage": s["storage"], "w": s["w"], "h": s["h"], "created": time, "forkOf": sid});
    return {"ok": true, "id": nid};
  }
  return {"ok": false, "err": "未知命令 " + cmd};
}
func rebindSystem(sid, s) {
  let info = syscall("dev_machine_get", sid);
  if (info == null) { return; }
  let owner = info["owner"];
  if (owner != 0 && !has(procs, owner)) {
    let p = addProc(owner, "carrier:" + sid, "/Systems/" + sid + "/kernel.k", "carrier", 0);
    p["quota"] = s["grant"];
    p["sys"] = sid;
  }
  if (owner != 0 && has(procs, owner)) { procs[owner]["quota"] = s["grant"]; }
  s["pid"] = owner;
  s["state"] = "running";
  s["err"] = null;
}
func killSystem(sid) {
  if (!has(systems, sid)) { return; }
  let s = systems[sid];
  if (s["pid"] != 0 && has(procs, s["pid"])) {
    let p = procs[s["pid"]];
    p["state"] = "ended";
    syscall("dev_proc_free", mid, p["pid"]);
  }
  syscall("dev_machine_free", sid);
}
func restartSystem(sid, nm, grant, mem, stor, w, h) {
  let ccfg = {"id": sid, "name": nm, "storage": "sys/" + sid, "mem": mem, "storage": stor,
    "w": w, "h": h, "seed": stepCount + 11};
  syscall("dev_machine_create", ccfg);
  // 存储设备按 storageKey 从磁盘重新载入，已保存的文件保留
  let ks = keys(fs);
  let i = 0;
  while (i < len(ks)) {
    let k = ks[i];
    if (starts(k, "/Systems/" + sid + "/")) {
      let e = fs[k];
      if (e["t"] == "f") { syscall("dev_store_write", sid, k, e["d"]); }
      else { syscall("dev_store_write", sid, k + "/", ""); }
    }
    i = i + 1;
  }
  return startCarrier(sid, nm, grant, mem, stor, w, h);
}

// ------------------------------------------------------------ 输入与总线
func pollInput() {
  let n = 0;
  while (n < 32) {
    let ev = syscall("dev_poll_input", mid);
    if (ev == null) { break; }
    if (wmPid != 0) { deliver(wmPid, ev, 0); }
    n = n + 1;
  }
}
func pollBus() {
  let n = 0;
  while (n < 32) {
    let m = syscall("dev_poll_bus", mid);
    if (m == null) { break; }
    routeBus(m);
    n = n + 1;
  }
}
func routeBus(m) {
  let d = m["data"];
  if (d == null) { return; }
  let payload = d["data"];
  let from = d["from"];
  if (payload == null) { return; }
  if (has(payload, "pid")) {
    let pid = num(payload["pid"]);
    if (has(procs, pid)) { deliver(pid, payload["body"], 0); return; }
  }
  if (has(payload, "app")) {
    let ap = apps[str(payload["app"])];
    if (ap != null && has(procs, ap)) { deliver(ap, payload["body"], 0); return; }
  }
  if (wmPid != 0) { deliver(wmPid, {"type": "bus", "from": from, "body": payload}, 0); }
}

// ------------------------------------------------------------ 调度
func runProcess(p, left) {
  let q = p["quota"] - p["used"];
  if (q > left) { q = left; }
  if (q <= 0) { p["stepDone"] = true; return; }
  let before = syscall("dev_proc_info", mid, p["pid"]);
  let usedBefore = 0;
  if (before != null) { usedBefore = before["used"]; }
  let r = syscall("dev_run", mid, p["pid"], q);
  let after = syscall("dev_proc_info", mid, p["pid"]);
  if (after != null) {
    let own = after["used"] - usedBefore;
    p["used"] = p["used"] + own;
    p["own"] = p["own"] + own;
    p["total"] = after["total"];
    if (r["used"] != null) {
      let inner = r["used"] - own;
      if (inner < 0) { inner = 0; }
      p["inner"] = p["inner"] + inner;
      p["used"] = p["used"] + inner;
    }
  }
  let st = r["st"];
  if (st == "budget") {
    if (p["used"] >= p["quota"]) { p["stepDone"] = true; }
    return;
  }
  if (st == "syscall") { handleSyscall(p, r["name"], r["args"]); return; }
  if (st == "halt") { finishProc(p, "ended", null); return; }
  if (st == "error") { finishProc(p, "error", r["msg"]); return; }
  if (st == "killed") { finishProc(p, "ended", null); return; }
  if (st == "yield") { p["stepDone"] = true; return; }
}
func nextReady() {
  let n = len(order);
  if (n == 0) { return null; }
  let scanned = 0;
  while (scanned < n) {
    let idx = rr % n;
    rr = rr + 1;
    scanned = scanned + 1;
    let p = procs[order[idx]];
    if (p["state"] == "ready" && !p["stepDone"]) { return p; }
  }
  return null;
}
func reap() {
  // 清理早已结束的进程记录，保持进程表可读
  let n = len(order);
  if (n < 24) { return; }
  let i = 0;
  let removed = 0;
  while (i < len(order)) {
    let p = procs[order[i]];
    if ((p["state"] == "ended") && removed < 8) {
      del(procs, p["pid"]);
      remove(order, i);
      removed = removed + 1;
    } else { i = i + 1; }
  }
}
func persist() {
  fsDirty = false;
  lastPersist = time;
}
func drainKernelQueue() {
  let n = 0;
  while (n < 64 && len(kq) > 0) {
    let m = kq[0];
    remove(kq, 0);
    let d = m["data"];
    if (d != null && has(d, "job")) { handleCompileReply(m); }
    n = n + 1;
  }
}

func stepOnce() {
  let info = syscall("dev_machine_get", mid);
  if (info == null) { syscall("dev_yield"); return; }
  if (info["paused"]) {
    if (info["stepReq"]) { syscall("dev_machine_set", mid, {"stepReq": false}); }
    else { syscall("dev_yield"); return; }
  }
  let pt = syscall("dev_parent_time", mid);
  let dt = (pt - lastParentTime) * rate;
  if (dt < 0) { dt = 0; }
  lastParentTime = pt;
  time = time + dt;
  syscall("dev_time_set", mid, time);
  syscall("dev_reset_used", mid);
  stepCount = stepCount + 1;

  drainKernelQueue();
  pollInput();
  pollBus();
  wakeTimers();

  let i = 0;
  while (i < len(order)) { procs[order[i]]["used"] = 0; procs[order[i]]["stepDone"] = false; i = i + 1; }

  let guard = 0;
  while (guard < 512) {
    guard = guard + 1;
    let left = syscall("dev_budget");
    if (left > budget) { left = budget; }
    if (left <= 0) { break; }
    let p = nextReady();
    if (p == null) { break; }
    runProcess(p, left);
  }
  reap();
  if (fsDirty && time - lastPersist > 0.5) { persist(); }
}

// ------------------------------------------------------------ 启动
func drawKernelError(msg) {
  let ops = [];
  push(ops, {"op": "rect", "x": 0, "y": 0, "w": 1000, "h": 700, "color": "#1b1024"});
  push(ops, {"op": "rect", "x": 40, "y": 40, "w": 920, "h": 620, "color": "#2a1838", "radius": 12});
  push(ops, {"op": "text", "x": 80, "y": 120, "text": "内核错误", "size": 34, "color": "#ff6b81", "bold": true});
  push(ops, {"op": "text", "x": 80, "y": 180, "text": "系统 " + mid + " 的内核程序无法运行", "size": 18, "color": "#f0e6ff"});
  push(ops, {"op": "text", "x": 80, "y": 230, "text": msg, "size": 16, "color": "#ffd166"});
  push(ops, {"op": "text", "x": 80, "y": 290, "text": "请在父系统编辑器中修正内核源文件后重启该子系统。", "size": 16, "color": "#c9b8e8"});
  syscall("dev_screen_set", mid, ops);
  syscall("dev_machine_set", mid, {"err": msg});
}
func boot() {
  mid = str(cfg["id"]);
  sysName = str(cfg["name"]);
  parentId = cfg["parent"];
  budget = num(cfg["budget"]);
  if (budget < 100) { budget = 30000; }
  memLimit = num(cfg["mem"]);
  storageLimit = num(cfg["storage"]);
  if (memLimit < 65536) { memLimit = 8 * 1024 * 1024; }
  if (storageLimit < 65536) { storageLimit = 8 * 1024 * 1024; }
  if (has(cfg, "depth")) { depth = num(cfg["depth"]); }
  syscall("dev_machine_set", mid, {"memLimit": memLimit, "storageLimit": storageLimit});
  // 时钟从父系统的当前逻辑时间开始，避免第一次推进出现跳变
  let pt = syscall("dev_parent_time", mid);
  if (pt > 0) { time = pt; lastParentTime = pt; syscall("dev_time_set", mid, time); }
  fsLoad();
  fsMkdir("/sys");
  fsMkdir("/sys/cache");
  fsMkdir("/Demo");
  fsMkdir("/Documents");
  fsMkdir("/Systems");
  fsMkdir("/Snapshots");
  // 编译器：若源文件与编译结果不一致，用现有编译器重新编译自身
  let csrc = fsRead("/sys/compiler.k");
  let stamp = fsRead("/sys/compiler.src");
  compilerSrc = stamp;
  if (csrc == null) { drawKernelError("缺少 /sys/compiler.k"); return false; }
  if (!startCompiler()) { drawKernelError(kernelErr); return false; }
  if (stamp == null || stamp != csrc) {
    let job = {"id": jobSeq, "kind": "compiler", "path": "/sys/compiler.k", "name": "compiler",
      "args": [], "requester": 0, "src": csrc, "out": "/sys/cache/_sys_compiler.k.kc"};
    jobSeq = jobSeq + 1;
    jobs[job["id"]] = job;
    deliver(compilerPid, {"cmd": "compile", "src": csrc, "out": job["out"], "job": job["id"]}, 0);
  } else {
    fsWrite("/sys/cache/compiler.stamp", compilerSrc);
  }
  // 窗口管理程序
  let r = requestCompile("/sys/wm.k", "wm", [], 0, "wm");
  if (!r["ok"]) { drawKernelError(r["err"]); return false; }
  // 重建保留的子系统树
  let items = fsList("/Systems");
  let i = 0;
  while (i < len(items)) {
    let it = items[i];
    if (it["type"] == "d") {
      let meta = fsRead(it["path"] + "/system.json");
      if (meta != null) {
        let m = unjson(meta);
        let cid = it["name"];
        let nm = str(m["name"]);
        let grant = num(m["grant"]);
        let mem = num(m["mem"]);
        let stor = num(m["storage"]);
        let w = num(m["w"]);
        let h = num(m["h"]);
        let ccfg = {"id": cid, "name": nm, "storage": "sys/" + cid, "mem": mem, "storage": stor,
          "w": w, "h": h, "seed": stepCount + 3};
        syscall("dev_machine_create", ccfg);
        startCarrier(cid, nm, grant, mem, stor, w, h);
      }
    }
    i = i + 1;
  }
  return true;
}

func main(c) {
  init();
  cfg = c;
  if (cfg == null) { cfg = {}; }
  let ok = boot();
  if (!ok) {
    while (true) { syscall("dev_yield"); }
  }
  while (true) {
    stepOnce();
    syscall("dev_yield");
  }
}
