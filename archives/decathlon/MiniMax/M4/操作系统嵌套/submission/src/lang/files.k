//#include lib
// 子系统文件管理器 files.k
// 目录导航、路径与文件列表、新建、重命名、复制、移动、删除与打开；
// 支持多选、右键菜单，以及与其他系统之间的文件拖放（经总线请求副本）。

let path = "/Demo";
let items = [];
let sel = [];
let hist = [];
let hi = -1;
let clip = [];
let scrollY = 0;
let msg = "";
let field = "";        // 当前输入框内容
let fieldMode = "";    // "" | "newfile" | "newfolder" | "rename" | "goto"
let fieldFocus = false;
let menu = null;
let hoverIdx = -1;
let lastClickT = -10;
let lastClickIdx = -1;
let pendingDrop = null;

let NAV = [
  {"label": "示例", "path": "/Demo"},
  {"label": "文档", "path": "/Documents"},
  {"label": "系统程序", "path": "/sys"},
  {"label": "子系统", "path": "/Systems"},
  {"label": "快照", "path": "/Snapshots"}
];

let ROWH = 26;
let NAVW = 120;
let TOPH = 78;

func load() {
  items = syscall("file_list", path);
  // 排序规则：文件夹在前，其余按名称
  let i = 0;
  while (i < len(items)) {
    let j = i + 1;
    while (j < len(items)) {
      let a = items[i];
      let b = items[j];
      let swap = false;
      if (a["type"] != b["type"]) { swap = (b["type"] == "d"); }
      else { swap = lower(b["name"]) < lower(a["name"]); }
      if (swap) { items[i] = b; items[j] = a; }
      j = j + 1;
    }
    i = i + 1;
  }
  sel = [];
  scrollY = 0;
  dirty = true;
}

func go(p) {
  if (p == null || p == "") { return; }
  if (!syscall("file_exists", p)) { msg = "目录不存在：" + p; dirty = true; return; }
  path = p;
  hist = slice(hist, 0, hi + 1);
  push(hist, p);
  hi = len(hist) - 1;
  load();
  appSetTitle("文件管理器 · " + p);
}

func selected() {
  let out = [];
  let i = 0;
  while (i < len(items)) {
    if (contains(sel, items[i]["path"])) { push(out, items[i]); }
    i = i + 1;
  }
  return out;
}

func drawApp(ops) {
  R(ops, 0, 0, W, H, C_BG, 0);
  // 工具栏
  R(ops, 0, 0, W, 34, C_PANEL2, 0);
  let x = 6;
  drawButton(ops, x, 5, 34, 24, "←", "files-back", "后退", false); x = x + 38;
  drawButton(ops, x, 5, 34, 24, "↑", "files-up", "上一级", false); x = x + 38;
  drawField(ops, x, 5, W - x - 330, 24, path, fieldFocus && fieldMode == "goto", "files-path", "路径");
  x = W - 324;
  drawButton(ops, x, 5, 62, 24, "新建文件", "files-new-file", "新建文件", false); x = x + 66;
  drawButton(ops, x, 5, 62, 24, "新建目录", "files-new-folder", "新建文件夹", false); x = x + 66;
  drawButton(ops, x, 5, 44, 24, "打开", "files-open", "打开", true); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "复制", "files-copy", "复制", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "粘贴", "files-paste", "粘贴", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "删除", "files-delete", "删除", false);
  // 输入行
  if (fieldMode != "") {
    let label = "名称";
    if (fieldMode == "newfolder") { label = "文件夹名"; }
    if (fieldMode == "rename") { label = "新名称"; }
    if (fieldMode == "goto") { label = "路径"; }
    T(ops, 10, 52, label, 12, C_MUTED, false, null, null);
    drawField(ops, 80, 42, W - 180, 24, field, fieldFocus, "files-input", "输入内容");
    drawButton(ops, W - 92, 42, 42, 24, "确定", "files-input-ok", "确定", true);
    drawButton(ops, W - 46, 42, 40, 24, "取消", "files-input-cancel", "取消", false);
  }
  // 导航
  R(ops, 0, TOPH, NAVW, H - TOPH - 22, C_PANEL2, 0);
  let i = 0;
  while (i < len(NAV)) {
    let n = NAV[i];
    let y = TOPH + 6 + i * 28;
    let act = (n["path"] == path);
    R(ops, 4, y, NAVW - 8, 26, act ? C_ACCENT : "#00000000", 5, "files-nav", n["label"]);
    if (act) { ops[len(ops) - 1]["path"] = n["path"]; }
    else { ops[len(ops) - 1]["path"] = n["path"]; }
    T(ops, 14, y + 13, n["label"], 12, C_TEXT, false, null, null);
    i = i + 1;
  }
  // 文件列表
  let lx = NAVW + 4;
  let ly = TOPH + 2;
  let lw = W - lx - 4;
  let lh = H - ly - 24;
  R(ops, lx, ly, lw, lh, "#00000000", 0, "files-list", "文件列表");
  CLIP(ops, lx, ly, lw, lh);
  i = 0;
  while (i < len(items)) {
    let it = items[i];
    let y = ly + 2 + i * ROWH - scrollY;
    if (y > ly + lh || y + ROWH < ly) { i = i + 1; continue; }
    let isSel = contains(sel, it["path"]);
    R(ops, lx + 2, y, lw - 6, ROWH - 2, isSel ? "#5b3aa8" : (i == hoverIdx ? "#2a2338" : "#00000000"), 4, "files-item", it["name"]);
    ops[len(ops) - 1]["path"] = it["path"];
    ops[len(ops) - 1]["type"] = it["type"];
    ICON(ops, fileIcon(it["name"], it["type"] == "d"), lx + 8, y + 3, 18);
    T(ops, lx + 32, y + 12, it["name"], 12, C_TEXT, false, null, null);
    if (it["type"] != "d") { T(ops, lx + lw - 90, y + 12, fmtSize(it["size"]), 11, C_MUTED, false, null, null); }
    i = i + 1;
  }
  UNCLIP(ops);
  if (len(items) == 0) { T(ops, lx + 16, ly + 24, "此目录为空", 12, C_MUTED, false, null, null); }
  // 状态栏
  R(ops, 0, H - 22, W, 22, C_PANEL2, 0);
  T(ops, 10, H - 11, str(len(items)) + " 项 · 已选 " + str(len(sel)) + " 项", 11, C_MUTED, false, null, null);
  if (msg != "") { T(ops, W - 10 - syscall("text_width", msg, 11, false), H - 11, msg, 11, C_GOLD, false, null, null); }
  // 右键菜单
  if (menu != null) {
    let mx = menu["x"];
    let my = menu["y"];
    let labels = menu["labels"];
    R(ops, mx, my, 150, 8 + len(labels) * 28, C_PANEL, 8);
    let j = 0;
    while (j < len(labels)) {
      R(ops, mx + 4, my + 4 + j * 28, 142, 26, C_PANEL3, 5, "context-item", labels[j]);
      T(ops, mx + 14, my + 17 + j * 28, labels[j], 12, C_TEXT, false, null, null);
      j = j + 1;
    }
  }
}

func rowAt(y) {
  let ly = TOPH + 2;
  let idx = floor((y - ly - 2 + scrollY) / ROWH);
  if (idx < 0 || idx >= len(items)) { return -1; }
  return idx;
}

func openItem(it) {
  if (it["type"] == "d") { go(it["path"]); return; }
  let n = lower(it["name"]);
  if (ends(n, ".scene")) {
    let r = syscall("spawn", "/sys/player.k", "player", [it["path"]]);
    if (!r["ok"]) { msg = "无法打开播放器：" + str(r["err"]); dirty = true; }
    return;
  }
  if (ends(n, ".k") || ends(n, ".txt") || ends(n, ".json") || ends(n, ".md")) {
    let r = syscall("spawn", "/sys/editor.k", "editor", [it["path"]]);
    if (!r["ok"]) { msg = "无法打开编辑器：" + str(r["err"]); dirty = true; }
    return;
  }
  msg = "没有可打开此文件的应用";
  dirty = true;
}

func doDelete() {
  let s = selected();
  if (len(s) == 0) { return; }
  let i = 0;
  while (i < len(s)) {
    syscall("file_delete", s[i]["path"]);
    i = i + 1;
  }
  msg = "已删除 " + str(len(s)) + " 项";
  appNotify("文件已删除", str(len(s)) + " 项已从 " + path + " 删除");
  load();
}

func doPaste() {
  if (len(clip) == 0) { msg = "剪贴板为空"; dirty = true; return; }
  let i = 0;
  while (i < len(clip)) {
    let src = clip[i];
    let dst = path + "/" + baseOf(src);
    let data = syscall("file_read", src);
    if (data != null) { syscall("file_write", dst, data); }
    i = i + 1;
  }
  msg = "已粘贴 " + str(len(clip)) + " 项";
  load();
}

func fieldOk() {
  if (field == "") { fieldMode = ""; dirty = true; return; }
  if (fieldMode == "newfile") { syscall("file_write", path + "/" + field, ""); msg = "已创建 " + field; }
  if (fieldMode == "newfolder") { syscall("file_mkdir", path + "/" + field); msg = "已创建目录 " + field; }
  if (fieldMode == "rename") {
    let s = selected();
    if (len(s) > 0) { syscall("file_rename", s[0]["path"], path + "/" + field); msg = "已重命名"; }
  }
  if (fieldMode == "goto") { fieldMode = ""; fieldFocus = false; go(field); return; }
  fieldMode = "";
  fieldFocus = false;
  field = "";
  load();
}

func onInput(ev) {
  if (ev["type"] == "key") {
    if (fieldFocus) {
      let k = keyOf(ev);
      if (k == "Enter") { fieldOk(); return; }
      if (k == "Escape") { fieldMode = ""; fieldFocus = false; dirty = true; return; }
      field = editText(field, ev);
      dirty = true;
      return;
    }
    return;
  }
  let x = ev["x"];
  let y = ev["y"];
  if (isMove(ev)) {
    let idx = rowAt(y);
    if (x > NAVW && idx != hoverIdx) { hoverIdx = idx; dirty = true; }
    return;
  }
  if (isWheel(ev)) {
    scrollY = scrollY + ev["dy"] * 0.5;
    let maxS = len(items) * ROWH - (H - TOPH - 30);
    if (scrollY > maxS) { scrollY = maxS; }
    if (scrollY < 0) { scrollY = 0; }
    dirty = true;
    return;
  }
  if (!isDown(ev)) {
    if (isUp(ev) && pendingDrop != null) {
      // 文件投放
      let d = pendingDrop;
      pendingDrop = null;
      if (d != null && has(d, "src")) {
        syscall("bus_send", d["src"]["sys"], {"kind": "file_req", "src": d["src"], "target": {"sys": syscall("machine_id"), "path": path}, "name": d["name"], "reply": {"sys": syscall("machine_id"), "app": "files"}});
        msg = "正在从 " + d["src"]["sys"] + " 传输 " + d["name"];
        dirty = true;
      }
    }
    return;
  }
  if (ev["button"] == 2) {
    let idx = rowAt(y);
    if (idx >= 0 && x > NAVW) {
      let it = items[idx];
      if (!contains(sel, it["path"])) { sel = [it["path"]]; }
      menu = {"x": x, "y": y, "labels": ["打开", "复制", "重命名", "删除", "发送到上层系统"], "idx": idx};
    } else {
      menu = {"x": x, "y": y, "labels": ["新建文件", "新建文件夹", "粘贴"], "idx": -1};
    }
    dirty = true;
    return;
  }
  if (menu != null) {
    let mx = menu["x"];
    let my = menu["y"];
    let j = floor((y - my - 4) / 28);
    if (x >= mx && x < mx + 150 && j >= 0 && j < len(menu["labels"])) {
      let lb = menu["labels"][j];
      menu = null;
      if (lb == "打开") { let s = selected(); if (len(s) > 0) { openItem(s[0]); } }
      if (lb == "复制") { clip = sel; msg = "已复制 " + str(len(clip)) + " 项"; }
      if (lb == "重命名") { let s = selected(); if (len(s) > 0) { fieldMode = "rename"; field = s[0]["name"]; fieldFocus = true; } }
      if (lb == "删除") { doDelete(); }
      if (lb == "粘贴") { doPaste(); }
      if (lb == "新建文件") { fieldMode = "newfile"; field = "新建文件.txt"; fieldFocus = true; }
      if (lb == "新建文件夹") { fieldMode = "newfolder"; field = "新建文件夹"; fieldFocus = true; }
      if (lb == "发送到上层系统") { sendUp(); }
      dirty = true;
      return;
    }
    menu = null;
    dirty = true;
    return;
  }
  // 工具栏
  if (y < 34) {
    if (x < 40) { if (hi > 0) { hi = hi - 1; path = hist[hi]; load(); } return; }
    if (x < 78) { go(parentOf(path)); return; }
    if (x >= W - 324 && x < W - 258) { fieldMode = "newfile"; field = "新建文件.txt"; fieldFocus = true; dirty = true; return; }
    if (x >= W - 258 && x < W - 192) { fieldMode = "newfolder"; field = "新建文件夹"; fieldFocus = true; dirty = true; return; }
    if (x >= W - 192 && x < W - 144) { let s = selected(); if (len(s) > 0) { openItem(s[0]); } return; }
    if (x >= W - 144 && x < W - 96) { clip = sel; msg = "已复制 " + str(len(clip)) + " 项"; dirty = true; return; }
    if (x >= W - 96 && x < W - 48) { doPaste(); return; }
    if (x >= W - 48) { doDelete(); return; }
    return;
  }
  if (fieldMode != "" && y >= 42 && y < 68) {
    if (x >= W - 92 && x < W - 50) { fieldOk(); return; }
    if (x >= W - 46) { fieldMode = ""; fieldFocus = false; dirty = true; return; }
    fieldFocus = true;
    dirty = true;
    return;
  }
  if (y >= TOPH && x < NAVW) {
    let i = floor((y - TOPH - 6) / 28);
    if (i >= 0 && i < len(NAV)) { go(NAV[i]["path"]); }
    return;
  }
  // 列表
  let idx = rowAt(y);
  if (idx < 0) { sel = []; dirty = true; return; }
  let it = items[idx];
  let now = syscall("time");
  if (ev["ctrl"] || ev["shift"]) {
    if (contains(sel, it["path"])) { sel = slice(sel, 0, len(sel)); } else { push(sel, it["path"]); }
    dirty = true;
    return;
  }
  sel = [it["path"]];
  if (idx == lastClickIdx && now - lastClickT < 0.5) {
    openItem(it);
    lastClickIdx = -1;
  } else {
    lastClickIdx = idx;
    lastClickT = now;
  }
  dirty = true;
}

func sendUp() {
  let s = selected();
  if (len(s) == 0) { return; }
  let anc = syscall("ancestors");
  if (len(anc) == 0) { msg = "没有可发送的上层系统"; dirty = true; return; }
  let target = anc[0];
  syscall("bus_send", target, {"kind": "file_offer", "src": {"sys": syscall("machine_id"), "path": s[0]["path"]}, "name": s[0]["name"]});
  msg = "已请求把 " + s[0]["name"] + " 发送到 " + target;
  dirty = true;
}

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
  if (t == "bus") {
    let b = d["body"];
    if (b == null) { return; }
    if (b["kind"] == "file_data") {
      let dir = b["dir"];
      if (dir == null) { dir = path; }
      let ok = syscall("file_write", dir + "/" + b["name"], b["data"]);
      if (!ok) { msg = "传输失败：存储配额不足"; appNotify("文件传输失败", "目标存储配额不足"); }
      else { msg = "已接收 " + b["name"]; appNotify("文件已传输", b["name"] + " → " + dir); }
      load();
      return;
    }
    if (b["kind"] == "file_req") {
      // 其他系统请求本系统的文件
      let src = b["src"];
      let data = syscall("file_read", src["path"]);
      if (data == null) { return; }
      let reply = b["reply"];
      if (reply != null) {
        syscall("bus_send", reply["sys"], {"kind": "file_data", "name": b["name"], "dir": b["target"]["path"], "data": data, "app": reply["app"]});
      }
      return;
    }
    if (b["kind"] == "file_offer") {
      let src = b["src"];
      let data = syscall("file_read", src["path"]);
      if (data == null) { return; }
      syscall("bus_send", src["sys"], {"kind": "file_req", "src": src, "target": {"sys": syscall("machine_id"), "path": path}, "name": b["name"], "reply": {"sys": syscall("machine_id"), "app": "files"}});
      return;
    }
    if (b["kind"] == "drop") {
      pendingDrop = b["drop"];
      onInput({"type": "mouse", "action": "up", "x": 0, "y": 0, "button": 0});
      return;
    }
    return;
  }
}

func main() {
  appInit("files", "文件管理器");
  go("/Demo");
  appLoop(handle);
}
