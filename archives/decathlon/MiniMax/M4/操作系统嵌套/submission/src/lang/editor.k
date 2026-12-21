//#include lib
// 子系统文本与程序编辑器 editor.k
// 新建、编辑、保存并启动自定义程序；也能打开直属子系统的内核源文件与本系统的飞控程序。

let path = null;
let lines = [""];
let curLine = 0;
let curCol = 0;
let scrollY = 0;
let msg = "";
let runPid = 0;
let fieldFocus = false;
let field = "";
let fieldMode = "";
let dirtyFlag = false;
let LH = 18;

let PRESETS = [
  {"label": "累加计算", "path": "/sys/accumulate.k"},
  {"label": "消息发送", "path": "/sys/sender.k"},
  {"label": "消息接收", "path": "/sys/receiver.k"},
  {"label": "持续计算", "path": "/sys/spinner.k"},
  {"label": "飞控程序", "path": "/sys/controller.k"},
  {"label": "内核源文件", "path": "/sys/kernel.k"}
];

func load(p) {
  let t = syscall("file_read", p);
  if (t == null) { msg = "无法打开 " + p; dirty = true; return; }
  path = p;
  lines = split(t, "\n");
  curLine = 0;
  curCol = 0;
  scrollY = 0;
  dirtyFlag = false;
  appSetTitle("编辑器 · " + p);
  dirty = true;
}

func text() { return join(lines, "\n"); }

func save() {
  if (path == null) { fieldMode = "saveas"; field = "/Programs/新程序.k"; fieldFocus = true; dirty = true; return; }
  let ok = syscall("file_write", path, text());
  if (!ok) { msg = "保存失败：存储配额不足"; }
  else { msg = "已保存 " + path; dirtyFlag = false; appNotify("已保存", path); }
  dirty = true;
}

func run() {
  if (path == null) { msg = "请先保存为 .k 程序文件"; dirty = true; return; }
  if (dirtyFlag) { save(); }
  let name = baseOf(path);
  if (ends(lower(name), ".k")) { name = sub(name, 0, len(name) - 2); }
  let r = syscall("spawn", path, "user:" + name, []);
  if (!r["ok"]) { msg = "启动失败：" + str(r["err"]); dirty = true; return; }
  runPid = r["pid"];
  msg = "已启动进程 " + str(runPid);
  appNotify("程序已启动", path + " → pid " + str(runPid));
  dirty = true;
}

func drawApp(ops) {
  R(ops, 0, 0, W, H, C_BG, 0);
  R(ops, 0, 0, W, 34, C_PANEL2, 0);
  let x = 6;
  drawButton(ops, x, 5, 44, 24, "新建", "editor-new", "新建", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "打开", "editor-open", "打开", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "保存", "editor-save", "保存", true); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "运行", "editor-run", "运行程序", true); x = x + 48;
  drawButton(ops, x, 5, 52, 24, "结束", "editor-stop", "结束进程", false); x = x + 56;
  drawField(ops, x, 5, W - x - 8, 24, path == null ? "" : path, fieldFocus && fieldMode == "goto", "editor-filename", "文件路径");
  // 预设入口
  R(ops, 0, 34, W, 26, C_PANEL, 0);
  let px = 6;
  let i = 0;
  while (i < len(PRESETS)) {
    let p = PRESETS[i];
    let w = syscall("text_width", p["label"], 11, false) + 16;
    R(ops, px, 38, w, 18, C_PANEL3, 4, "editor-preset", p["label"]);
    ops[len(ops) - 1]["path"] = p["path"];
    T(ops, px + 8, 47, p["label"], 11, C_TEXT, false, null, null);
    px = px + w + 6;
    i = i + 1;
  }
  if (fieldMode != "") {
    T(ops, 10, 76, fieldMode == "saveas" ? "保存为" : "打开", 12, C_MUTED, false, null, null);
    drawField(ops, 70, 66, W - 170, 24, field, fieldFocus, "editor-input", "输入路径");
    drawButton(ops, W - 92, 66, 42, 24, "确定", "editor-input-ok", "确定", true);
    drawButton(ops, W - 46, 66, 40, 24, "取消", "editor-input-cancel", "取消", false);
  }
  // 文本区
  let ty = 96;
  let th = H - ty - 22;
  R(ops, 0, ty, W, th, "#100d19", 0, "editor-text", "文本内容");
  CLIP(ops, 0, ty, W, th);
  let first = floor(scrollY / LH);
  let i2 = first;
  let y = ty + 4 + i2 * LH - scrollY;
  while (i2 < len(lines) && y < ty + th) {
    T(ops, 8, y + 9, lines[i2], 12, "#e8e2f6", false, null, null);
    if (i2 == curLine) {
      let pre = sub(lines[i2], 0, curCol);
      let cx = 8 + syscall("text_width", pre, 12, false);
      R(ops, cx, y + 2, 2, 16, C_GOLD, 0);
    }
    i2 = i2 + 1;
    y = y + LH;
  }
  UNCLIP(ops);
  R(ops, 0, H - 22, W, 22, C_PANEL2, 0);
  T(ops, 10, H - 11, "行 " + str(curLine + 1) + " / " + str(len(lines)) + " · 列 " + str(curCol + 1) + (dirtyFlag ? " · 未保存" : ""), 11, C_MUTED, false, null, null);
  if (runPid > 0) { T(ops, 220, H - 11, "运行中 pid " + str(runPid), 11, C_OK, false, null, null); }
  if (msg != "") { T(ops, W - 10 - syscall("text_width", msg, 11, false), H - 11, msg, 11, C_GOLD, false, null, null); }
}

func insertText(s) {
  let l = lines[curLine];
  lines[curLine] = sub(l, 0, curCol) + s + sub(l, curCol, len(l));
  curCol = curCol + len(s);
  dirtyFlag = true;
}

func backspace() {
  if (curCol > 0) {
    let l = lines[curLine];
    lines[curLine] = sub(l, 0, curCol - 1) + sub(l, curCol, len(l));
    curCol = curCol - 1;
  } else {
    if (curLine > 0) {
      let prev = lines[curLine - 1];
      curCol = len(prev);
      lines[curLine - 1] = prev + lines[curLine];
      remove(lines, curLine);
      curLine = curLine - 1;
    }
  }
  dirtyFlag = true;
}

func delForward() {
  let l = lines[curLine];
  if (curCol < len(l)) { lines[curLine] = sub(l, 0, curCol) + sub(l, curCol + 1, len(l)); dirtyFlag = true; return; }
  if (curLine < len(lines) - 1) {
    lines[curLine] = l + lines[curLine + 1];
    remove(lines, curLine + 1);
    dirtyFlag = true;
  }
}

func ensureVisible() {
  let top = curLine * LH;
  let viewH = H - 96 - 22;
  if (top < scrollY) { scrollY = top; }
  if (top + LH > scrollY + viewH) { scrollY = top + LH - viewH; }
  if (scrollY < 0) { scrollY = 0; }
}

func onKey(ev) {
  let k = keyOf(ev);
  if (fieldFocus) {
    if (k == "Enter") { fieldOk(); return; }
    if (k == "Escape") { fieldMode = ""; fieldFocus = false; dirty = true; return; }
    field = editText(field, ev);
    dirty = true;
    return;
  }
  if (ev["ctrl"] && (k == "s" || k == "S")) { save(); return; }
  if (ev["ctrl"] && (k == "r" || k == "R")) { run(); return; }
  if (k == "Enter") { insertText("\n"); curLine = curLine + 1; curCol = 0; insert(lines, curLine, ""); }
  else { if (k == "Backspace") { backspace(); }
  else { if (k == "Delete") { delForward(); }
  else { if (k == "Tab") { insertText("  "); }
  else { if (k == "ArrowLeft") { if (curCol > 0) { curCol = curCol - 1; } else { if (curLine > 0) { curLine = curLine - 1; curCol = len(lines[curLine]); } } }
  else { if (k == "ArrowRight") { if (curCol < len(lines[curLine])) { curCol = curCol + 1; } else { if (curLine < len(lines) - 1) { curLine = curLine + 1; curCol = 0; } } }
  else { if (k == "ArrowUp") { if (curLine > 0) { curLine = curLine - 1; if (curCol > len(lines[curLine])) { curCol = len(lines[curLine]); } } }
  else { if (k == "ArrowDown") { if (curLine < len(lines) - 1) { curLine = curLine + 1; if (curCol > len(lines[curLine])) { curCol = len(lines[curLine]); } } }
  else { if (k == "Home") { curCol = 0; }
  else { if (k == "End") { curCol = len(lines[curLine]); }
  else { if (isPrintable(ev)) { insertText(k); } } } } } } } } } } }
  ensureVisible();
  dirty = true;
}

func fieldOk() {
  if (field == "") { fieldMode = ""; fieldFocus = false; dirty = true; return; }
  if (fieldMode == "saveas") { path = field; fieldMode = ""; fieldFocus = false; save(); return; }
  if (fieldMode == "goto") { fieldMode = ""; fieldFocus = false; load(field); return; }
  fieldMode = "";
  fieldFocus = false;
  dirty = true;
}

func onInput(ev) {
  if (isKey(ev)) { onKey(ev); return; }
  if (isWheel(ev)) {
    scrollY = scrollY + ev["dy"] * 0.5;
    if (scrollY < 0) { scrollY = 0; }
    dirty = true;
    return;
  }
  if (!isDown(ev)) { return; }
  let x = ev["x"];
  let y = ev["y"];
  if (y < 34) {
    if (x < 50) { path = null; lines = [""]; curLine = 0; curCol = 0; dirtyFlag = false; appSetTitle("编辑器 · 未命名"); dirty = true; return; }
    if (x < 98) { fieldMode = "goto"; field = "/sys/accumulate.k"; fieldFocus = true; dirty = true; return; }
    if (x < 146) { save(); return; }
    if (x < 194) { run(); return; }
    if (x < 250) { if (runPid > 0) { syscall("kill_tree", runPid); msg = "已结束进程 " + str(runPid); runPid = 0; dirty = true; } return; }
    fieldMode = "goto";
    field = path == null ? "" : path;
    fieldFocus = true;
    dirty = true;
    return;
  }
  if (y >= 34 && y < 60) {
    let px = 6;
    let i = 0;
    while (i < len(PRESETS)) {
      let p = PRESETS[i];
      let w = syscall("text_width", p["label"], 11, false) + 16;
      if (x >= px && x < px + w) { load(p["path"]); return; }
      px = px + w + 6;
      i = i + 1;
    }
    return;
  }
  if (fieldMode != "" && y >= 66 && y < 92) {
    if (x >= W - 92 && x < W - 50) { fieldOk(); return; }
    if (x >= W - 46) { fieldMode = ""; fieldFocus = false; dirty = true; return; }
    fieldFocus = true;
    dirty = true;
    return;
  }
  if (y >= 96) {
    let ty = 96;
    let ln = floor((y - ty - 4 + scrollY) / LH);
    if (ln < 0) { ln = 0; }
    if (ln >= len(lines)) { ln = len(lines) - 1; }
    curLine = ln;
    // 按点击位置估算列
    let l = lines[ln];
    let col = 0;
    let best = 0;
    while (col <= len(l)) {
      let w = syscall("text_width", sub(l, 0, col), 12, false);
      if (w <= x - 8) { best = col; }
      col = col + 1;
    }
    curCol = best;
    dirty = true;
  }
}

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
}

func main(a) {
  appInit("editor", "编辑器");
  if (a != null && len(a) > 0 && a[0] != null) { load(a[0]); }
  else { load("/sys/accumulate.k"); }
  appLoop(handle);
}
