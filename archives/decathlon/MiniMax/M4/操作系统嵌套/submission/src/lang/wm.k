// 窗口管理程序 wm.k
// 由内核启动，负责本系统桌面的窗口次序、焦点、命中判断与输入分发，
// 并把桌面、任务栏、开始菜单、窗口边框与通知提交给显示设备。
// 改写本程序的层叠、焦点或命中规则并重启后，桌面按新规则工作。

let me = null;
let mid = null;
let sysName = null;
let depth = null;
let accent = null;
let accent2 = null;
let wallStyle = null;
let scr = null;
let wins = null;
let zlist = null;
let focus = null;
let nextId = null;
let dirty = null;
let startOpen = null;
let startQuery = null;
let notes = null;
let noteOpen = null;
let drag = null;
let lastClick = null;
let selected = null;
let menu = null;
let apps = null;
let clockText = null;
let pendingClose = null;
let projSeq = null;
let lastClock = null;
let gWid = null;
let dbgS = null;
let gApp = null;

let TB = 42;        // 任务栏高度
let TH = 32;        // 标题栏高度

func init() {
  me = syscall("self");
  mid = syscall("machine_id");
  sysName = syscall("system_name");
  let c = syscall("config");
  depth = c["depth"];
  if (depth == null) { depth = 1; }
  if (depth == 1) { accent = "#7a3ff2"; accent2 = "#ffd23f"; wallStyle = "dusk"; }
  else { if (depth == 2) { accent = "#12a594"; accent2 = "#8fd6b4"; wallStyle = "teal"; }
  else { if (depth == 3) { accent = "#e08a2b"; accent2 = "#ffd23f"; wallStyle = "dawn"; }
  else { accent = "#e05263"; accent2 = "#ffc2c8"; wallStyle = "dusk"; } } }
  scr = syscall("screen_size");
  wins = {};
  zlist = [];
  focus = 0;
  nextId = 1;
  dirty = true;
  startOpen = false;
  startQuery = "";
  notes = [];
  noteOpen = false;
  drag = null;
  lastClick = null;
  selected = -1;
  menu = null;
  pendingClose = 0;
  projSeq = 1;
  lastClock = "";
  apps = [
    {"app": "player", "title": "三维场景播放器", "path": "/sys/player.k", "icon": "player", "w": 760, "h": 520},
    {"app": "charts", "title": "图表工作台", "path": "/sys/charts.k", "icon": "charts", "w": 700, "h": 480},
    {"app": "files", "title": "文件管理器", "path": "/sys/files.k", "icon": "files", "w": 720, "h": 460},
    {"app": "editor", "title": "文本与程序编辑器", "path": "/sys/editor.k", "icon": "editor", "w": 760, "h": 500},
    {"app": "tasks", "title": "进程管理器", "path": "/sys/tasks.k", "icon": "tasks", "w": 720, "h": 460},
    {"app": "systems", "title": "子系统管理", "path": "/sys/sysmgr.k", "icon": "systems", "w": 640, "h": 440}
  ];
}

func R(ops, x, y, w, h, color, r, tid, nm) {
  let o = {"op": "rect", "x": x, "y": y, "w": w, "h": h, "color": color};
  if (r != null) { o["radius"] = r; }
  if (tid != null) { o["tid"] = tid; o["name"] = nm; o["wid"] = gWid; o["app"] = gApp; }
  push(ops, o);
}
func T(ops, x, y, text, size, color, bold, tid, nm) {
  let o = {"op": "text", "x": x, "y": y, "text": text, "size": size, "color": color};
  if (bold) { o["bold"] = true; }
  if (tid != null) { o["tid"] = tid; o["name"] = nm; o["wid"] = gWid; o["app"] = gApp; o["w"] = syscall("text_width", text, size, bold); o["h"] = size + 6; }
  push(ops, o);
}
func findApp(id) {
  let i = 0;
  while (i < len(apps)) {
    if (apps[i]["app"] == id) { return apps[i]; }
    i = i + 1;
  }
  return null;
}
func winContent(w) {
  return [w["x"] + 1, w["y"] + TH, w["w"] - 2, w["h"] - TH - 1];
}

// ------------------------------------------------------------ 绘制
func drawIcons(ops) {
  gWid = 0;
  let i = 0;
  while (i < len(apps)) {
    let a = apps[i];
    let x = 18;
    let y = 18 + i * 86;
    let sel = (i == selected);
    if (sel) { R(ops, x - 6, y - 6, 84, 80, "#ffffff", 8); }
    gWid = 0; gApp = a["app"];
    push(ops, {"op": "icon", "name": a["icon"], "x": x + 12, "y": y, "size": 48,
      "tid": "desktop-icon", "name2": a["title"], "app": a["app"], "idx": i});
    T(ops, x + 36, y + 64, a["title"], 12, "#ffffff", false, null, null);
    i = i + 1;
  }
}

func drawWindow(ops, w, active) {
  gWid = w["id"];
  gApp = w["app"];
  let x = w["x"]; let y = w["y"]; let ww = w["w"]; let hh = w["h"];
  push(ops, {"op": "rect", "x": x + 3, "y": y + 5, "w": ww, "h": hh, "color": "#000000", "radius": 10, "alpha": 0.32});
  push(ops, {"op": "a11y", "kind": "window", "wid": w["id"], "app": w["app"], "x": x, "y": y, "w": ww, "h": hh,
    "title": w["title"], "state": w["state"], "sys": w["sys"], "srcsys": w["srcsys"], "srcwid": w["srcwid"], "srcapp": w["srcapp"]});
  let bar = "#221a33";
  if (active) { bar = accent; }
  R(ops, x, y, ww, hh, "#171220", 10);
  R(ops, x, y, ww, TH, bar, 10);
  R(ops, x, y + TH - 10, ww, 10, bar, 0);
  push(ops, {"op": "icon", "name": w["icon"], "x": x + 8, "y": y + 6, "size": 20});
  gWid = w["id"];
  T(ops, x + 36, y + TH / 2, w["title"], 13, "#ffffff", true, "window-titlebar", "窗口标题栏 " + w["title"]);
  // 右上角三个按钮
  let bx = x + ww - 3 * 40;
  R(ops, bx, y, 40, TH, "#00000000", 0, "window-minimize", "最小化");
  T(ops, bx + 20, y + TH / 2, "–", 15, "#ffffff", true, null, null);
  R(ops, bx + 40, y, 40, TH, "#00000000", 0, "window-maximize", "最大化");
  T(ops, bx + 60, y + TH / 2, "□", 13, "#ffffff", false, null, null);
  R(ops, bx + 80, y, 40, TH, "#00000000", 0, "window-close", "关闭");
  T(ops, bx + 100, y + TH / 2, "×", 16, "#ffffff", true, null, null);
  let c = winContent(w);
  R(ops, c[0], c[1], c[2], c[3], "#0f0c16", 0);
  if (w["sid"] > 0) {
    push(ops, {"op": "blit", "surface": w["sid"], "x": c[0], "y": c[1], "w": c[2], "h": c[3], "wid": w["id"], "app": w["app"]});
  }
  if (w["sys"] != null && w["sys"] != "") {
    push(ops, {"op": "subscreen", "sys": w["sys"], "x": c[0], "y": c[1], "w": c[2], "h": c[3]});
  }
  if (w["app"] == "projection") {
    T(ops, c[0] + 8, c[1] + 12, "投送自 " + w["srcsys"] + " · " + w["srcapp"], 11, "#9aa3b8", false, null, null);
  }
  R(ops, x + ww - 14, y + hh - 14, 14, 14, "#ffffff18", 0, "window-resize", "缩放窗口");
}

func drawWindows(ops) {
  let i = 0;
  while (i < len(zlist)) {
    let w = wins[zlist[i]];
    if (w["state"] != "min") { drawWindow(ops, w, zlist[i] == focus); }
    i = i + 1;
  }
}

func taskbarItems() {
  // 返回运行中的窗口列表（按创建顺序）
  let out = [];
  let i = 0;
  while (i < len(zlist)) { push(out, wins[zlist[i]]); i = i + 1; }
  return out;
}

func drawTaskbar(ops) {
  let W = scr[0];
  let H = scr[1];
  let y = H - TB;
  R(ops, 0, y, W, TB, "#120e1c", 0);
  R(ops, 0, y, W, 1, "#ffffff14", 0);
  // 开始按钮
  R(ops, 6, y + 5, 74, TB - 10, accent, 8, "start-toggle", "开始菜单");
  push(ops, {"op": "icon", "name": "systems", "x": 12, "y": y + 9, "size": 24});
  T(ops, 42, y + TB / 2, "开始", 13, "#ffffff", true, null, null);
  gWid = 0; gApp = "";
  // 固定应用
  let px = 90;
  let i = 0;
  while (i < len(apps)) {
    push(ops, {"op": "icon", "name": apps[i]["icon"], "x": px, "y": y + 9, "size": 24,
      "tid": "taskbar-pin", "name2": apps[i]["title"], "app": apps[i]["app"], "idx": i});
    px = px + 36;
    i = i + 1;
  }
  // 运行中的窗口
  let items = taskbarItems();
  let tx = px + 10;
  i = 0;
  while (i < len(items)) {
    let w = items[i];
    let bw = 148;
    if (tx + bw > W - 190) { bw = 100; }
    if (tx + bw > W - 190) { break; }
    let act = (w["id"] == focus && w["state"] != "min");
    let col = "#2a2338";
    if (act) { col = accent; }
    gWid = w["id"]; gApp = w["app"];
    R(ops, tx, y + 5, bw, TB - 10, col, 6, "taskbar-item", "任务栏 " + w["title"]);
    push(ops, {"op": "icon", "name": w["icon"], "x": tx + 6, "y": y + 9, "size": 24});
    let t = w["title"];
    if (len(t) > 9) { t = sub(t, 0, 8) + "…"; }
    T(ops, tx + 36, y + TB / 2, t, 12, "#ffffff", false, null, null);
    tx = tx + bw + 6;
    i = i + 1;
  }
  gWid = 0; gApp = "";
  // 托盘
  let rx = W - 178;
  R(ops, rx, y + 5, 34, TB - 10, "#2a2338", 6, "notifications-toggle", "通知中心");
  T(ops, rx + 17, y + TB / 2, "🔔", 14, "#ffffff", false, null, null);
  if (len(notes) > 0) {
    R(ops, rx + 22, y + 6, 14, 14, "#e05263", 7);
    T(ops, rx + 29, y + 13, str(len(notes)), 10, "#ffffff", true, null, null);
  }
  T(ops, W - 92, y + TB / 2 - 8, clockText, 13, "#ffffff", true, null, null);
  T(ops, W - 92, y + TB / 2 + 9, sysName, 11, "#b8b0cc", false, null, null);
}

func drawStartMenu(ops) {
  let W = scr[0];
  let H = scr[1];
  let mw = 300;
  let mh = 56 + len(apps) * 44 + 44;
  let x = 8;
  let y = H - TB - mh;
  push(ops, {"op": "a11y", "kind": "startmenu", "x": x, "y": y, "w": mw, "h": mh});
  R(ops, x, y, mw, mh, "#1b1528", 12);
  R(ops, x, y, mw, 44, "#2a2238", 12);
  T(ops, x + 16, y + 22, "开始 · " + sysName, 14, "#ffffff", true, null, null);
  R(ops, x + 12, y + 50, mw - 24, 26, "#0f0c16", 6, "start-search", "查找应用");
  T(ops, x + 22, y + 63, startQuery == "" ? "输入以查找应用…" : startQuery, 12, "#8b84a0", false, null, null);
  let i = 0;
  let iy = y + 84;
  while (i < len(apps)) {
    let a = apps[i];
    let hit = (startQuery == "") || (idx(lower(a["title"]), lower(startQuery)) >= 0) || (idx(lower(a["app"]), lower(startQuery)) >= 0);
    if (hit) {
      R(ops, x + 8, iy, mw - 16, 38, "#241d33", 8, "launch-" + a["app"], a["title"]);
      push(ops, {"op": "icon", "name": a["icon"], "x": x + 16, "y": iy + 6, "size": 26});
      T(ops, x + 52, iy + 19, a["title"], 13, "#ffffff", false, null, null);
      iy = iy + 42;
    }
    i = i + 1;
  }
  T(ops, x + 16, y + mh - 18, "层级 " + str(depth) + " · " + mid, 11, "#8b84a0", false, null, null);
}

func drawNotes(ops) {
  let W = scr[0];
  let H = scr[1];
  if (noteOpen) {
    let w = 320;
    let h = 60 + len(notes) * 52;
    if (h > 380) { h = 380; }
    let x = W - w - 10;
    let y = H - TB - h - 8;
    push(ops, {"op": "a11y", "kind": "notifications", "x": x, "y": y, "w": w, "h": h});
    R(ops, x, y, w, h, "#1b1528", 12);
    R(ops, x, y, w, 40, "#2a2238", 12);
    T(ops, x + 14, y + 20, "通知中心", 14, "#ffffff", true, null, null);
    R(ops, x + w - 74, y + 8, 62, 24, "#2f2740", 6, "notifications-clear", "清空通知");
    T(ops, x + w - 43, y + 20, "清空", 12, "#ffffff", false, null, null);
    let i = 0;
    while (i < len(notes) && i < 6) {
      let n = notes[i];
      let ny = y + 46 + i * 52;
      R(ops, x + 8, ny, w - 16, 46, "#241d33", 8, "widget-notifications", n["title"]);
      T(ops, x + 18, ny + 14, n["title"], 12, "#ffffff", true, null, null);
      T(ops, x + 18, ny + 31, n["text"], 11, "#b8b0cc", false, null, null);
      i = i + 1;
    }
    if (len(notes) == 0) { T(ops, x + 16, y + 60, "暂无通知", 12, "#8b84a0", false, null, null); }
  }
  // 右下角临时提示
  let i = 0;
  let n = len(notes);
  if (n > 0 && !noteOpen) {
    let t = notes[n - 1];
    let x = W - 300;
    let y = H - TB - 64;
    R(ops, x, y, 292, 52, "#1b1528", 10);
    R(ops, x, y, 4, 52, accent, 2);
    T(ops, x + 14, y + 16, t["title"], 12, "#ffffff", true, null, null);
    T(ops, x + 14, y + 34, t["text"], 11, "#b8b0cc", false, null, null);
  }
}

func drawMenu(ops) {
  if (menu == null) { return; }
  let items = menu["items"];
  let w = 190;
  let h = 10 + len(items) * 30;
  let x = menu["x"];
  let y = menu["y"];
  if (x + w > scr[0]) { x = scr[0] - w - 4; }
  if (y + h > scr[1] - TB) { y = scr[1] - TB - h - 4; }
  push(ops, {"op": "a11y", "kind": "contextmenu", "x": x, "y": y, "w": w, "h": h});
  R(ops, x, y, w, h, "#1b1528", 10);
  let i = 0;
  while (i < len(items)) {
    R(ops, x + 5, y + 5 + i * 30, w - 10, 28, "#241d33", 6, "context-item", items[i]["label"]);
    T(ops, x + 16, y + 19 + i * 30, items[i]["label"], 12, "#ffffff", false, null, null);
    i = i + 1;
  }
}

func drawDialog(ops) {
  if (pendingClose == 0) { return; }
  let w = wins[pendingClose];
  if (w == null) { pendingClose = 0; return; }
  R(ops, 0, 0, scr[0], scr[1], "#000000", 0);
  let dw = 380;
  let dh = 150;
  let x = (scr[0] - dw) / 2;
  let y = (scr[1] - dh) / 2;
  push(ops, {"op": "a11y", "kind": "dialog", "x": x, "y": y, "w": dw, "h": dh});
  R(ops, x, y, dw, dh, "#1b1528", 12);
  T(ops, x + 20, y + 30, "关闭系统窗口", 15, "#ffffff", true, null, null);
  T(ops, x + 20, y + 62, "要停止 " + w["sys"] + " 及其全部后代系统吗？", 12, "#d6d0e6", false, null, null);
  R(ops, x + dw - 190, y + dh - 46, 80, 32, "#2f2740", 8, "dialog-cancel", "取消");
  T(ops, x + dw - 150, y + dh - 30, "取消", 13, "#ffffff", false, null, null);
  R(ops, x + dw - 100, y + dh - 46, 80, 32, "#e05263", 8, "dialog-ok", "停止整个子树");
  T(ops, x + dw - 60, y + dh - 30, "停止", 13, "#ffffff", true, null, null);
}

func redraw() {
  let ops = [];
  push(ops, {"op": "a11y", "kind": "desktop", "sys": mid});
  push(ops, {"op": "wallpaper", "x": 0, "y": 0, "w": scr[0], "h": scr[1], "seed": depth, "style": wallStyle});
  drawIcons(ops);
  drawWindows(ops);
  drawTaskbar(ops);
  if (startOpen) { drawStartMenu(ops); }
  drawNotes(ops);
  drawMenu(ops);
  drawDialog(ops);
  syscall("screen_set", ops);
  dirty = false;
}

// ------------------------------------------------------------ 窗口管理
func addWindow(o) {
  let id = nextId;
  nextId = nextId + 1;
  let w = {"id": id, "app": o["app"], "pid": o["pid"], "title": o["title"], "icon": o["icon"],
    "x": o["x"], "y": o["y"], "w": o["w"], "h": o["h"], "state": "normal", "sid": 0,
    "sys": o["sys"], "srcsys": o["srcsys"], "srcwid": o["srcwid"], "srcapp": o["srcapp"],
    "minW": o["minW"], "minH": o["minH"], "save": null};
  wins[id] = w;
  push(zlist, id);
  focus = id;
  dirty = true;
  return w;
}
func raise(id) {
  let i = find(zlist, id);
  if (i >= 0) { remove(zlist, i); }
  push(zlist, id);
  focus = id;
  dirty = true;
}
func closeWindow(id, kill) {
  if (!has(wins, id)) { return; }
  let w = wins[id];
  if (kill && w["pid"] > 0) { syscall("kill_tree", w["pid"]); }
  if (w["sid"] > 0) { syscall("surface_free", w["sid"]); }
  if (w["app"] == "projection" && w["srcsys"] != null) {
    syscall("bus_send", w["srcsys"], {"kind": "proj_close", "target": {"sys": mid, "wid": id}});
  }
  del(wins, id);
  let i = find(zlist, id);
  if (i >= 0) { remove(zlist, i); }
  if (focus == id) {
    focus = 0;
    if (len(zlist) > 0) { focus = zlist[len(zlist) - 1]; }
  }
  dirty = true;
}
func notifyApp(w, data) {
  if (w["pid"] > 0) { syscall("send", w["pid"], data); }
}
func contentSize(w) {
  let c = winContent(w);
  return [c[2], c[3]];
}
func resizeNotify(w) {
  let c = contentSize(w);
  if (w["sys"] != null && w["sys"] != "") { syscall("system_resize", w["sys"], c[0], c[1]); }
  else { notifyApp(w, {"type": "resize", "wid": w["id"], "w": c[0], "h": c[1]}); }
}

// ------------------------------------------------------------ 命中判断
func hitTest(x, y) {
  // 从最上层窗口开始
  let i = len(zlist) - 1;
  while (i >= 0) {
    let id = zlist[i];
    let w = wins[id];
    if (w["state"] != "min") {
      let wx = w["x"]; let wy = w["y"]; let ww = w["w"]; let wh = w["h"];
      if (x >= wx && x < wx + ww && y >= wy && y < wy + wh) {
        if (y < wy + TH) {
          if (x >= wx + ww - 40) { return {"wid": id, "part": "close"}; }
          if (x >= wx + ww - 80) { return {"wid": id, "part": "max"}; }
          if (x >= wx + ww - 120) { return {"wid": id, "part": "min"}; }
          return {"wid": id, "part": "title"};
        }
        if (x >= wx + ww - 16 && y >= wy + wh - 16) { return {"wid": id, "part": "resize"}; }
        return {"wid": id, "part": "content"};
      }
    }
    i = i - 1;
  }
  return {"wid": 0, "part": "none"};
}

func launch(appId) {
  let a = findApp(appId);
  if (a == null) { return; }
  let r = syscall("spawn", a["path"], a["app"], []);
  if (!r["ok"]) {
    push(notes, {"title": "无法启动 " + a["title"], "text": str(r["err"])});
    dirty = true;
  }
}

func openSysWindow(sid, title) {
  let w = addWindow({"app": "system", "pid": 0, "title": title, "icon": "systems",
    "x": 120 + (len(zlist) % 5) * 26, "y": 40 + (len(zlist) % 5) * 22, "w": 900, "h": 560,
    "sys": sid, "srcsys": null, "srcwid": 0, "srcapp": null, "minW": 360, "minH": 240});
  let c = contentSize(w);
  syscall("system_resize", sid, c[0], c[1]);
  return w;
}

// ------------------------------------------------------------ 输入处理
func forwardToWindow(w, ev, x, y) {
  let c = winContent(w);
  let e = clone(ev);
  e["x"] = x - c[0];
  e["y"] = y - c[1];
  e["wid"] = w["id"];
  if (w["sys"] != null && w["sys"] != "") {
    syscall("system_input", w["sys"], e);
    return;
  }
  if (w["app"] == "projection") {
    syscall("bus_send", w["srcsys"], {"kind": "proj_input", "app": w["srcapp"], "target": {"sys": mid, "wid": w["id"]},
      "srcwid": w["srcwid"], "ev": e});
    return;
  }
  notifyApp(w, {"type": "input", "wid": w["id"], "ev": e});
}

func onMouseDown(ev) {
  let x = ev["x"]; let y = ev["y"];
  let btn = ev["button"];
  if (btn == 2) {
    let h = hitTest(x, y);
    if (h["wid"] == 0) {
      menu = {"x": x, "y": y, "items": [
        {"label": "打开文件管理器", "cmd": "files"},
        {"label": "新建子系统", "cmd": "newsys"},
        {"label": "打开进程管理器", "cmd": "tasks"},
        {"label": "刷新桌面", "cmd": "refresh"}]};
      dirty = true;
    }
    return;
  }
  if (pendingClose != 0) {
    let dw = 380; let dh = 150;
    let dx = (scr[0] - dw) / 2; let dy = (scr[1] - dh) / 2;
    if (x >= dx + dw - 100 && x < dx + dw - 20 && y >= dy + dh - 46) {
      let sid = wins[pendingClose]["sys"];
      closeWindow(pendingClose, false);
      syscall("system_ctl", sid, "shutdown", null);
      pendingClose = 0;
    } else { pendingClose = 0; }
    dirty = true;
    return;
  }
  if (menu != null) {
    let items = menu["items"];
    let my = y - menu["y"] - 5;
    let idx2 = floor(my / 30);
    if (x >= menu["x"] && x < menu["x"] + 190 && idx2 >= 0 && idx2 < len(items)) {
      let cmd = items[idx2]["cmd"];
      menu = null;
      if (cmd == "files") { launch("files"); }
      if (cmd == "tasks") { launch("tasks"); }
      if (cmd == "newsys") { launch("systems"); }
      dirty = true;
      return;
    }
    menu = null;
    dirty = true;
  }
  // 任务栏
  if (y >= scr[1] - TB) {
    if (x < 84) { startOpen = !startOpen; startQuery = ""; dirty = true; return; }
    let px = 90;
    let i = 0;
    while (i < len(apps)) {
      if (x >= px && x < px + 32) { launch(apps[i]["app"]); return; }
      px = px + 36;
      i = i + 1;
    }
    if (x >= scr[0] - 178 && x < scr[0] - 144) { noteOpen = !noteOpen; dirty = true; return; }
    // 运行中的窗口按钮
    let items = taskbarItems();
    let tx = px + 10;
    i = 0;
    while (i < len(items)) {
      let w = items[i];
      let bw = 148;
      if (tx + bw > scr[0] - 190) { bw = 100; }
      if (tx + bw > scr[0] - 190) { break; }
      if (x >= tx && x < tx + bw) {
        if (w["id"] == focus && w["state"] != "min") { w["state"] = "min"; dirty = true; }
        else {
          if (w["state"] == "min") { w["state"] = "normal"; }
          raise(w["id"]);
        }
        return;
      }
      tx = tx + bw + 6;
      i = i + 1;
    }
    return;
  }
  // 开始菜单
  if (startOpen) {
    let mw = 300;
    let mh = 56 + len(apps) * 44 + 44;
    let mx = 8;
    let my2 = scr[1] - TB - mh;
    if (x >= mx && x < mx + mw && y >= my2 && y < my2 + mh) {
      let i = 0;
      let iy = my2 + 84;
      while (i < len(apps)) {
        let a = apps[i];
        let hit = (startQuery == "") || (idx(lower(a["title"]), lower(startQuery)) >= 0) || (idx(lower(a["app"]), lower(startQuery)) >= 0);
        if (hit) {
          if (x >= mx + 8 && x < mx + mw - 8 && y >= iy && y < iy + 38) {
            startOpen = false;
            launch(a["app"]);
            return;
          }
          iy = iy + 42;
        }
        i = i + 1;
      }
      if (y >= my2 + 50 && y < my2 + 76) { startQuery = ""; dirty = true; }
      return;
    }
    startOpen = false;
    dirty = true;
  }
  // 通知中心
  if (noteOpen) {
    let w = 320;
    let h = 60 + len(notes) * 52;
    if (h > 380) { h = 380; }
    let nx = scr[0] - w - 10;
    let ny = scr[1] - TB - h - 8;
    if (x >= nx && x < nx + w && y >= ny && y < ny + h) {
      if (x >= nx + w - 74 && y < ny + 40) { notes = []; dirty = true; }
      return;
    }
    noteOpen = false;
    dirty = true;
  }
  let h = hitTest(x, y);
  if (h["wid"] == 0) {
    // 桌面图标
    let i = 0;
    while (i < len(apps)) {
      let ix = 18; let iy = 18 + i * 86;
      if (x >= ix - 6 && x < ix + 84 && y >= iy - 6 && y < iy + 80) {
        selected = i;
        let now = syscall("time");
        if (lastClick != null && now - lastClick["t"] < 0.45 && lastClick["idx"] == i) {
          launch(apps[i]["app"]);
          lastClick = null;
        } else {
          lastClick = {"t": now, "idx": i};
        }
        dirty = true;
        return;
      }
      i = i + 1;
    }
    selected = -1;
    if (focus != 0) { focus = 0; dirty = true; }
    return;
  }
  let w = wins[h["wid"]];
  raise(w["id"]);
  let part = h["part"];
  if (part == "close") {
    if (w["sys"] != null && w["sys"] != "") { pendingClose = w["id"]; dirty = true; return; }
    notifyApp(w, {"type": "close", "wid": w["id"]});
    closeWindow(w["id"], true);
    return;
  }
  if (part == "min") { w["state"] = "min"; dirty = true; return; }
  if (part == "max") {
    if (w["state"] == "max") { restore(w); } else { maximize(w); }
    return;
  }
  if (part == "title") {
    let now = syscall("time");
    if (lastClick != null && now - lastClick["t"] < 0.45 && lastClick["wid"] == w["id"]) {
      if (w["state"] == "max") { restore(w); } else { maximize(w); }
      lastClick = null;
      return;
    }
    lastClick = {"t": now, "wid": w["id"]};
    if (w["state"] == "max") { return; }
    drag = {"kind": "move", "id": w["id"], "ox": x - w["x"], "oy": y - w["y"]};
    return;
  }
  if (part == "resize") {
    drag = {"kind": "resize", "id": w["id"], "ox": x, "oy": y, "w0": w["w"], "h0": w["h"]};
    return;
  }
  forwardToWindow(w, ev, x, y);
}

func maximize(w) {
  w["save"] = {"x": w["x"], "y": w["y"], "w": w["w"], "h": w["h"]};
  w["state"] = "max";
  w["x"] = 0; w["y"] = 0;
  w["w"] = scr[0]; w["h"] = scr[1] - TB;
  resizeNotify(w);
  dirty = true;
}
func restore(w) {
  if (w["save"] != null) {
    w["x"] = w["save"]["x"]; w["y"] = w["save"]["y"]; w["w"] = w["save"]["w"]; w["h"] = w["save"]["h"];
  }
  w["state"] = "normal";
  resizeNotify(w);
  dirty = true;
}

func onMouseMove(ev) {
  if (drag == null) { return; }
  let x = ev["x"]; let y = ev["y"];
  let w = wins[drag["id"]];
  if (w == null) { drag = null; return; }
  if (drag["kind"] == "move") {
    w["x"] = x - drag["ox"];
    w["y"] = y - drag["oy"];
    if (w["y"] < 0) { w["y"] = 0; }
    if (w["y"] > scr[1] - TB - TH) { w["y"] = scr[1] - TB - TH; }
    if (w["x"] < -w["w"] + 80) { w["x"] = -w["w"] + 80; }
    if (w["x"] > scr[0] - 80) { w["x"] = scr[0] - 80; }
    dirty = true;
    return;
  }
  if (drag["kind"] == "resize") {
    let nw = drag["w0"] + (x - drag["ox"]);
    let nh = drag["h0"] + (y - drag["oy"]);
    if (nw < w["minW"]) { nw = w["minW"]; }
    if (nh < w["minH"]) { nh = w["minH"]; }
    w["w"] = nw; w["h"] = nh;
    resizeNotify(w);
    dirty = true;
  }
}

func onMouseUp(ev) {
  if (drag == null) { return; }
  let w = wins[drag["id"]];
  if (w != null && drag["kind"] == "move") {
    // 左右半屏贴靠
    if (ev["x"] <= 6) {
      w["save"] = {"x": w["x"], "y": w["y"], "w": w["w"], "h": w["h"]};
      w["x"] = 0; w["y"] = 0; w["w"] = floor(scr[0] / 2); w["h"] = scr[1] - TB;
      resizeNotify(w);
    } else {
      if (ev["x"] >= scr[0] - 6) {
        w["save"] = {"x": w["x"], "y": w["y"], "w": w["w"], "h": w["h"]};
        w["x"] = floor(scr[0] / 2); w["y"] = 0; w["w"] = floor(scr[0] / 2); w["h"] = scr[1] - TB;
        resizeNotify(w);
      } else {
        if (ev["y"] <= 6) { maximize(w); }
      }
    }
    dirty = true;
  }
  drag = null;
}

func onKey(ev) {
  let k = ev["key"];
  if (k == "Escape") {
    startOpen = false;
    menu = null;
    noteOpen = false;
    if (pendingClose != 0) { pendingClose = 0; }
    dirty = true;
    return;
  }
  if (startOpen) {
    if (k == "Backspace") { startQuery = sub(startQuery, 0, len(startQuery) - 1); dirty = true; return; }
    if (len(k) == 1) { startQuery = startQuery + k; dirty = true; return; }
  }
  if (focus != 0 && has(wins, focus)) {
    let w = wins[focus];
    if (w["state"] != "min") {
      let e = clone(ev);
      e["wid"] = w["id"];
      if (w["sys"] != null && w["sys"] != "") { syscall("system_input", w["sys"], e); return; }
      if (w["app"] == "projection") {
        syscall("bus_send", w["srcsys"], {"kind": "proj_input", "target": {"sys": mid, "wid": w["id"]},
          "srcwid": w["srcwid"], "ev": e});
        return;
      }
      notifyApp(w, {"type": "input", "wid": w["id"], "ev": e});
    }
  }
}

// ------------------------------------------------------------ 投送窗口
func openProjection(body) {
  let src = body["src"];
  // 同一源窗口只对应一个投送窗口
  let i = 0;
  while (i < len(zlist)) {
    let w = wins[zlist[i]];
    if (w["app"] == "projection" && w["srcsys"] == src["sys"] && w["srcwid"] == src["wid"]) {
      raise(w["id"]);
      requestFrame(w);
      return;
    }
    i = i + 1;
  }
  let w = addWindow({"app": "projection", "pid": 0, "title": "投送 · " + body["title"], "icon": body["icon"],
    "x": 60 + (len(zlist) % 5) * 30, "y": 50 + (len(zlist) % 5) * 24,
    "w": body["w"], "h": body["h"], "sys": null, "srcsys": src["sys"], "srcwid": src["wid"], "srcapp": src["app"],
    "minW": 240, "minH": 160});
  let c = contentSize(w);
  w["sid"] = syscall("surface_create", c[0], c[1]);
  syscall("surface_set", w["sid"], [{"op": "rect", "x": 0, "y": 0, "w": c[0], "h": c[1], "color": "#0f0c16"}]);
  requestFrame(w);
}
func requestFrame(w) {
  let c = contentSize(w);
  syscall("bus_send", w["srcsys"], {"kind": "proj_req", "app": w["srcapp"], "srcwid": w["srcwid"],
    "target": {"sys": mid, "wid": w["id"]}, "w": c[0], "h": c[1]});
}
func applyFrame(body) {
  let t = body["target"];
  let src = body["src"];
  let wid2 = 0;
  if (t != null && has(t, "wid")) { wid2 = num(t["wid"]); }
  if (wid2 == 0 && src != null) {
    // 按来源匹配投送窗口
    let i = 0;
    while (i < len(zlist)) {
      let x = wins[zlist[i]];
      if (x["app"] == "projection" && x["srcsys"] == src["sys"]) { wid2 = x["id"]; }
      i = i + 1;
    }
  }
  if (!has(wins, wid2)) { return; }
  let w = wins[wid2];
  if (w["app"] != "projection") { return; }
  let d = body["data"];
  if (d == null) { return; }
  let c = contentSize(w);
  if (has(d, "ops")) {
    if (w["sid"] <= 0) { w["sid"] = syscall("surface_create", c[0], c[1]); }
    syscall("surface_resize", w["sid"], c[0], c[1]);
    syscall("surface_set", w["sid"], d["ops"]);
  }
  if (has(d, "scene")) {
    if (w["sid"] <= 0) { w["sid"] = syscall("surface_create", c[0], c[1]); }
    syscall("surface_3d", w["sid"], d["scene"], d["state"]);
  }
  dirty = true;
}

// ------------------------------------------------------------ 消息处理
func handle(m) {
  let d = m["data"];
  if (d == null) { return; }
  let t = d["type"];
  if (t == null) { t = ""; }
  if (t == "mouse") {
    let a = d["action"];
    if (a == "down") { onMouseDown(d); return; }
    if (a == "move") { onMouseMove(d); return; }
    if (a == "up") { onMouseUp(d); return; }
    if (a == "wheel" || a == "dblclick") {
      if (focus != 0 && has(wins, focus)) {
        let w = wins[focus];
        if (w["state"] != "min") { forwardToWindow(w, d, d["x"], d["y"]); }
      }
      return;
    }
    return;
  }
  if (t == "key") { onKey(d); return; }
  if (t == "notify") {
    push(notes, {"title": d["title"], "text": d["text"]});
    if (len(notes) > 20) { remove(notes, 0); }
    dirty = true;
    return;
  }
  if (t == "proc_exit") {
    let i = len(zlist) - 1;
    while (i >= 0) {
      let w = wins[zlist[i]];
      if (w["pid"] == d["pid"]) { closeWindow(w["id"], false); }
      i = i - 1;
    }
    dirty = true;
    return;
  }
  if (t == "open") {
    let a = findApp(d["app"]);
    let icon = "file";
    if (a != null) { icon = a["icon"]; }
    if (has(d, "icon")) { icon = d["icon"]; }
    let ww = d["w"];
    let hh = d["h"];
    if (ww == null) { ww = 700; }
    if (hh == null) { hh = 460; }
    let w = addWindow({"app": d["app"], "pid": m["from"], "title": d["title"], "icon": icon,
      "x": 90 + (len(zlist) % 6) * 28, "y": 30 + (len(zlist) % 6) * 24, "w": ww, "h": hh,
      "sys": null, "srcsys": null, "srcwid": 0, "srcapp": null, "minW": 260, "minH": 160});
    let c = contentSize(w);
    syscall("send", m["from"], {"type": "opened", "wid": w["id"], "w": c[0], "h": c[1]});
    return;
  }
  if (t == "surface") {
    if (has(wins, d["wid"])) {
      let w = wins[d["wid"]];
      w["sid"] = d["sid"];
      dirty = true;
    }
    return;
  }
  if (t == "title") {
    if (has(wins, d["wid"])) { wins[d["wid"]]["title"] = d["title"]; dirty = true; }
    return;
  }
  if (t == "close") {
    if (has(wins, d["wid"])) { closeWindow(d["wid"], d["kill"]); }
    return;
  }
  if (t == "open_sys") { openSysWindow(d["sys"], d["title"]); return; }
  if (t == "focus") {
    if (has(wins, d["wid"])) { raise(d["wid"]); }
    return;
  }
  if (t == "bus") {
    let b = d["body"];
    if (b == null) { return; }
    if (b["kind"] == "proj_open") { openProjection(b); return; }
    if (b["kind"] == "proj_frame") { applyFrame(b); return; }
    if (b["kind"] == "proj_focus") {
      let i = 0;
      while (i < len(zlist)) {
        let w = wins[zlist[i]];
        if (w["app"] == "projection" && w["srcsys"] == b["src"]["sys"] && w["srcwid"] == b["src"]["wid"]) { raise(w["id"]); }
        i = i + 1;
      }
      return;
    }
    if (b["kind"] == "proj_close") {
      let i = len(zlist) - 1;
      while (i >= 0) {
        let w = wins[zlist[i]];
        if (w["app"] == "projection" && w["srcsys"] == b["srcsys"] && w["srcwid"] == b["srcwid"]) { closeWindow(w["id"], false); }
        i = i - 1;
      }
      return;
    }
    return;
  }
  if (t == "restored") {
    push(notes, {"title": "已从快照恢复", "text": "系统 " + mid + " 恢复运行"});
    dirty = true;
    return;
  }
  if (t == "resize_screen") {
    scr = syscall("screen_size");
    dirty = true;
    return;
  }
}

func updateClock() {
  let t = syscall("time");
  let total = floor(t);
  let hh = floor(total / 3600) % 24;
  let mm = floor((total % 3600) / 60);
  let ss = total % 60;
  let s = pad(str(hh), 2, "0") + ":" + pad(str(mm), 2, "0") + ":" + pad(str(ss), 2, "0");
  if (s != lastClock) { lastClock = s; clockText = s; dirty = true; }
}

func main() {
  init();
  syscall("register_wm");
  updateClock();
  redraw();
  while (true) {
    let m = syscall("recv_timeout", 0.2);
    if (m != null) { handle(m); }
    updateClock();
    let s = syscall("screen_size");
    if (s[0] != scr[0] || s[1] != scr[1]) {
      scr = s;
      let i = 0;
      while (i < len(zlist)) {
        let w = wins[zlist[i]];
        if (w["state"] == "max") { w["w"] = scr[0]; w["h"] = scr[1] - TB; resizeNotify(w); }
        i = i + 1;
      }
      dirty = true;
    }
    if (dirty) { redraw(); }
  }
}
