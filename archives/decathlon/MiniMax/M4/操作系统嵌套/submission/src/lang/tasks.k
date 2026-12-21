//#include lib
// 子系统进程管理器 tasks.k
// 操作本系统自己的进程表：查看状态、工作量、内存占用、剩余工作、消息与错误，
// 执行挂起、继续、结束与额度调整；设置本系统总预算、内存与存储配额和直属子系统拨付上限。

let procs = [];
let cfg = null;
let sel = 0;
let scrollY = 0;
let msg = "";
let fieldFocus = false;
let field = "";
let fieldMode = "";
let fieldPid = 0;
let ROWH = 24;

func refresh() {
  procs = syscall("tasks");
  cfg = syscall("config");
  dirty = true;
}

func drawApp(ops) {
  R(ops, 0, 0, W, H, C_BG, 0);
  R(ops, 0, 0, W, 34, C_PANEL2, 0);
  let x = 6;
  T(ops, x, 17, "总预算", 12, C_MUTED, false, null, null); x = x + 48;
  drawField(ops, x, 5, 76, 24, str(cfg["budget"]), fieldFocus && fieldMode == "budget", "tasks-budget", "总预算"); x = x + 80;
  T(ops, x, 17, "内存MB", 12, C_MUTED, false, null, null); x = x + 52;
  drawField(ops, x, 5, 60, 24, str(floor(cfg["memLimit"] / 1048576)), fieldFocus && fieldMode == "mem", "tasks-memory", "内存配额"); x = x + 64;
  T(ops, x, 17, "存储MB", 12, C_MUTED, false, null, null); x = x + 52;
  drawField(ops, x, 5, 60, 24, str(floor(cfg["storageLimit"] / 1048576)), fieldFocus && fieldMode == "storage", "tasks-storage", "存储配额"); x = x + 64;
  drawButton(ops, x, 5, 44, 24, "应用", "tasks-apply", "应用设置", true); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "挂起", "tasks-suspend", "挂起进程", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "继续", "tasks-resume", "继续进程", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "结束", "tasks-kill", "结束进程", false); x = x + 48;
  drawButton(ops, x, 5, 44, 24, "刷新", "tasks-refresh", "刷新", false);
  // 表头
  R(ops, 0, 34, W, 24, C_PANEL, 0);
  let cols = [["进程", 8], ["状态", 150], ["本步", 220], ["累计", 280], ["剩余工作", 350], ["内存", 440], ["消息", 510], ["额度", 560]];
  let i = 0;
  while (i < len(cols)) { T(ops, cols[i][1], 46, cols[i][0], 11, C_MUTED, false, null, null); i = i + 1; }
  let ty = 58;
  let th = H - ty - 22;
  R(ops, 0, ty, W, th, "#00000000", 0, "tasks-list", "进程列表");
  CLIP(ops, 0, ty, W, th);
  i = 0;
  while (i < len(procs)) {
    let p = procs[i];
    let y = ty + 2 + i * ROWH - scrollY;
    if (y > ty + th || y + ROWH < ty) { i = i + 1; continue; }
    let isSel = (p["pid"] == sel);
    R(ops, 2, y, W - 4, ROWH - 2, isSel ? "#5b3aa8" : "#00000000", 4, "tasks-row", "进程 " + p["name"]);
    ops[len(ops) - 1]["pid"] = p["pid"];
    T(ops, 8, y + 11, str(p["pid"]) + " " + p["name"], 12, C_TEXT, false, null, null);
    let stc = C_MUTED;
    if (p["state"] == "ready") { stc = C_OK; }
    if (p["state"] == "error") { stc = C_DANGER; }
    if (p["state"] == "suspended") { stc = C_GOLD; }
    T(ops, 150, y + 11, p["state"] + (p["wait"] != null ? "(" + p["wait"] + ")" : ""), 11, stc, false, null, null);
    T(ops, 220, y + 11, str(p["used"]), 11, C_TEXT, false, null, null);
    T(ops, 280, y + 11, str(p["total"]), 11, C_TEXT, false, null, null);
    let rem = "—";
    if (p["work"] > 0) { rem = str(max(0, p["work"] - p["done"])) + " / " + str(p["work"]); }
    T(ops, 350, y + 11, rem, 11, C_MUTED, false, null, null);
    T(ops, 440, y + 11, fmtSize(p["mem"]), 11, C_MUTED, false, null, null);
    T(ops, 510, y + 11, str(p["queue"]), 11, C_MUTED, false, null, null);
    T(ops, 560, y + 11, str(p["quota"]), 11, C_GOLD, false, null, null);
    i = i + 1;
  }
  UNCLIP(ops);
  // 详情
  R(ops, 0, H - 22, W, 22, C_PANEL2, 0);
  let sp = null;
  i = 0;
  while (i < len(procs)) { if (procs[i]["pid"] == sel) { sp = procs[i]; } i = i + 1; }
  if (sp != null) {
    let t = "选中 " + sp["name"] + " · 路径 " + sp["path"];
    if (sp["err"] != null) { t = t + " · 错误：" + str(sp["err"]); }
    if (sp["result"] != null) { t = t + " · 结果：" + str(sp["result"]); }
    T(ops, 10, H - 11, t, 11, sp["err"] != null ? C_DANGER : C_MUTED, false, null, null);
  } else {
    T(ops, 10, H - 11, str(len(procs)) + " 个进程 · 总预算 " + str(cfg["budget"]) + " · 内存 " + fmtSize(cfg["memUsed"]) + " / " + fmtSize(cfg["memLimit"]) + " · 存储 " + fmtSize(cfg["storageUsed"]) + " / " + fmtSize(cfg["storageLimit"]), 11, C_MUTED, false, null, null);
  }
  if (msg != "") { T(ops, W - 10 - syscall("text_width", msg, 11, false), H - 11, msg, 11, C_GOLD, false, null, null); }
  // 子系统拨付
  if (fieldMode == "grant") {
    R(ops, W - 300, 40, 290, 70, C_PANEL, 8);
    T(ops, W - 290, 56, "子系统 " + fieldPid + " 的拨付上限", 12, C_TEXT, false, null, null);
    drawField(ops, W - 290, 68, 160, 24, field, fieldFocus, "tasks-grant", "拨付上限");
    ops[len(ops) - 1]["target"] = str(fieldPid);
    drawButton(ops, W - 120, 68, 50, 24, "确定", "tasks-grant-ok", "确定", true);
    drawButton(ops, W - 66, 68, 50, 24, "取消", "tasks-grant-cancel", "取消", false);
  }
}

func rowAt(y) {
  let ty = 58;
  let idx = floor((y - ty - 2 + scrollY) / ROWH);
  if (idx < 0 || idx >= len(procs)) { return -1; }
  return idx;
}

func applyCfg() {
  let b = num(field);
  if (fieldMode == "budget") { syscall("set_budget", max(100, b)); }
  if (fieldMode == "mem") { syscall("set_limits", max(1, b) * 1048576, null); }
  if (fieldMode == "storage") { syscall("set_limits", null, max(1, b) * 1048576); }
  msg = "设置已应用";
  fieldMode = "";
  fieldFocus = false;
  refresh();
}

func onInput(ev) {
  if (isKey(ev)) {
    if (fieldFocus) {
      let k = keyOf(ev);
      if (k == "Enter") { applyCfg(); return; }
      if (k == "Escape") { fieldMode = ""; fieldFocus = false; dirty = true; return; }
      field = editText(field, ev);
      dirty = true;
    }
    return;
  }
  if (isWheel(ev)) {
    scrollY = scrollY + ev["dy"] * 0.5;
    let maxS = len(procs) * ROWH - (H - 80);
    if (scrollY > maxS) { scrollY = maxS; }
    if (scrollY < 0) { scrollY = 0; }
    dirty = true;
    return;
  }
  if (!isDown(ev)) { return; }
  let x = ev["x"];
  let y = ev["y"];
  if (y < 34) {
    if (x >= 54 && x < 130) { fieldMode = "budget"; field = str(cfg["budget"]); fieldFocus = true; dirty = true; return; }
    if (x >= 182 && x < 242) { fieldMode = "mem"; field = str(floor(cfg["memLimit"] / 1048576)); fieldFocus = true; dirty = true; return; }
    if (x >= 294 && x < 354) { fieldMode = "storage"; field = str(floor(cfg["storageLimit"] / 1048576)); fieldFocus = true; dirty = true; return; }
    if (x >= 358 && x < 402) { if (fieldMode != "") { applyCfg(); } else { msg = "请先点选要修改的设置"; dirty = true; } return; }
    if (x >= 406 && x < 450) { ctl("suspend"); return; }
    if (x >= 454 && x < 498) { ctl("resume"); return; }
    if (x >= 502 && x < 546) { ctl("kill"); return; }
    if (x >= 550) { refresh(); return; }
    return;
  }
  if (fieldMode == "grant" && y >= 40 && y < 110) {
    if (x >= W - 120 && x < W - 70) { syscall("set_grant", str(fieldPid), max(100, num(field))); fieldMode = ""; fieldFocus = false; msg = "拨付已调整"; refresh(); return; }
    if (x >= W - 66) { fieldMode = ""; fieldFocus = false; dirty = true; return; }
    fieldFocus = true;
    dirty = true;
    return;
  }
  let idx = rowAt(y);
  if (idx < 0) { return; }
  sel = procs[idx]["pid"];
  if (procs[idx]["kind"] == "carrier") {
    fieldMode = "grant";
    fieldPid = procs[idx]["name"];
    field = str(procs[idx]["quota"]);
    fieldFocus = true;
  }
  dirty = true;
}

func ctl(cmd) {
  let p = null;
  let i = 0;
  while (i < len(procs)) { if (procs[i]["pid"] == sel) { p = procs[i]; } i = i + 1; }
  if (p == null) { msg = "请先选择进程"; dirty = true; return; }
  if (p["kind"] == "carrier") {
    let sid = p["sys"];
    if (sid == null) { sid = replace(p["name"], "carrier:", ""); }
    if (cmd == "suspend") { syscall("system_ctl", sid, "pause", null); }
    if (cmd == "resume") { syscall("system_ctl", sid, "resume", null); }
    if (cmd == "kill") { syscall("system_ctl", sid, "shutdown", null); }
    msg = "已对子系统 " + sid + " 执行 " + cmd;
  } else {
    syscall("proc_ctl", sel, cmd);
    msg = "已对进程 " + str(sel) + " 执行 " + cmd;
  }
  refresh();
}

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
}

func main() {
  appInit("tasks", "进程管理器");
  refresh();
  appLoop(handle);
}
