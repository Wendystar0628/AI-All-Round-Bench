//#include lib
// 子系统管理 sysmgr.k
// 新建、暂停、继续、单步、调速、重启、关闭直属子系统，创建快照、恢复与分叉，
// 并显示父子关系、运行状态与系统归属；可打开内核源文件。

let systems = [];
let cfg = null;
let sel = "";
let msg = "";
let fieldFocus = false;
let field = "";
let fieldMode = "";
let snaps = [];
let ROWH = 54;

func refresh() {
  cfg = syscall("config");
  systems = cfg["systems"];
  snaps = syscall("file_list", "/Snapshots");
  dirty = true;
}

func drawApp(ops) {
  R(ops, 0, 0, W, H, C_BG, 0);
  R(ops, 0, 0, W, 34, C_PANEL2, 0);
  drawField(ops, 6, 5, 150, 24, fieldMode == "new" ? field : "", fieldFocus && fieldMode == "new", "system-name", "子系统名称");
  let x = 162;
  drawButton(ops, x, 5, 76, 24, "新建子系统", "system-new", "新建子系统", true); x = x + 80;
  drawButton(ops, x, 5, 44, 24, "刷新", "system-refresh", "刷新", false); x = x + 48;
  drawButton(ops, x, 5, 60, 24, "内核源文件", "kernel-open", "打开内核源文件", false);
  T(ops, W - 8 - syscall("text_width", "本系统 " + cfg["id"] + " · 总预算 " + str(cfg["budget"]), 11, false), 17, "本系统 " + cfg["id"] + " · 总预算 " + str(cfg["budget"]), 11, C_MUTED, false, null, null);
  let ty = 40;
  let th = H - ty - 22;
  CLIP(ops, 0, ty, W, th);
  let i = 0;
  while (i < len(systems)) {
    let s = systems[i];
    let y = ty + 4 + i * ROWH;
    if (y > ty + th) { i = i + 1; continue; }
    R(ops, 4, y, W - 8, ROWH - 6, sel == s["id"] ? "#2a2338" : C_PANEL2, 6, "system-row", "子系统 " + s["id"]);
    ops[len(ops) - 1]["target"] = s["id"];
    ICON(ops, "systems", 12, y + 8, 26);
    T(ops, 46, y + 14, s["name"] + "（" + s["id"] + "）", 13, C_TEXT, true, null, null);
    let stc = C_OK;
    if (s["state"] == "paused") { stc = C_GOLD; }
    if (s["state"] == "error") { stc = C_DANGER; }
    T(ops, 46, y + 32, "状态 " + s["state"] + " · 父系统 " + cfg["id"] + " · 拨付 " + str(s["grant"]) + " · 承载进程 " + str(s["pid"]), 11, stc, false, null, null);
    let bx = 320;
    let B = [["system-pause", "暂停", "pause"], ["system-resume", "继续", "resume"], ["system-step", "单步", "step"], ["system-restart", "重启", "restart"], ["system-stop", "关闭", "stop"], ["system-snapshot", "快照", "snapshot"], ["system-window", "窗口", "window"]];
    let j = 0;
    while (j < len(B)) {
      let w = 44;
      if (B[j][0] == "system-snapshot") { w = 48; }
      if (B[j][0] == "system-window") { w = 48; }
      if (B[j][0] == "system-restart") { w = 48; }
      if (bx + w > W - 8) { j = j + 1; continue; }
      drawButton(ops, bx, y + 10, w, 24, B[j][1], B[j][0], B[j][1], false);
      ops[len(ops) - 1]["target"] = s["id"];
      bx = bx + w + 4;
      j = j + 1;
    }
    i = i + 1;
  }
  UNCLIP(ops);
  if (len(systems) == 0) {
    T(ops, 16, ty + 30, "还没有子系统。点击「新建子系统」可以创建直属子系统。", 12, C_MUTED, false, null, null);
  }
  // 快照
  let sy = ty + 8 + len(systems) * ROWH;
  if (sy < H - 80) {
    T(ops, 10, sy + 8, "快照（保存在本系统 /Snapshots）", 12, C_MUTED, true, null, null);
    let k = 0;
    while (k < len(snaps) && k < 6) {
      let sp = snaps[k];
      let y = sy + 22 + k * 24;
      if (y + 20 > H - 26) { k = k + 1; continue; }
      T(ops, 16, y + 10, sp["name"] + " · " + fmtSize(sp["size"]), 11, C_TEXT, false, null, null);
      drawButton(ops, W - 220, y, 96, 20, "恢复到原实例", "snapshot-restore", "恢复", false);
      ops[len(ops) - 1]["path"] = sp["path"];
      drawButton(ops, W - 118, y, 96, 20, "分叉为新子树", "snapshot-fork", "分叉", false);
      ops[len(ops) - 1]["path"] = sp["path"];
      k = k + 1;
    }
  }
  R(ops, 0, H - 22, W, 22, C_PANEL2, 0);
  T(ops, 10, H - 11, str(len(systems)) + " 个直属子系统", 11, C_MUTED, false, null, null);
  if (msg != "") { T(ops, W - 10 - syscall("text_width", msg, 11, false), H - 11, msg, 11, C_GOLD, false, null, null); }
  // 内核错误
  i = 0;
  while (i < len(systems)) {
    let s = systems[i];
    if (s["state"] == "error") {
      R(ops, 10, H - 60, W - 20, 34, "#3a1c24", 6, "kernel-error", "内核错误");
      ops[len(ops) - 1]["target"] = s["id"];
      T(ops, 20, H - 43, "内核错误 " + s["id"] + "：" + str(s["err"]) + "（修正内核源文件后重启）", 11, "#ff9aa6", false, null, null);
    }
    i = i + 1;
  }
}

func sysOf(y) {
  let idx = floor((y - 44) / ROWH);
  if (idx < 0 || idx >= len(systems)) { return null; }
  return systems[idx];
}

func ctl(sid, cmd) {
  let r = syscall("system_ctl", sid, cmd, null);
  if (!r["ok"]) { msg = "操作失败：" + str(r["err"]); }
  else { msg = "已对 " + sid + " 执行 " + cmd; }
  refresh();
}

func onInput(ev) {
  if (isKey(ev)) {
    if (fieldFocus) {
      let k = keyOf(ev);
      if (k == "Enter") { create(); return; }
      if (k == "Escape") { fieldMode = ""; fieldFocus = false; dirty = true; return; }
      field = editText(field, ev);
      dirty = true;
    }
    return;
  }
  if (!isDown(ev)) { return; }
  let x = ev["x"];
  let y = ev["y"];
  if (y < 34) {
    if (x < 156) { fieldMode = "new"; fieldFocus = true; dirty = true; return; }
    if (x < 242) { create(); return; }
    if (x < 290) { refresh(); return; }
    if (x < 350) { if (sel != "") { syscall("spawn", "/sys/editor.k", "editor", ["/Systems/" + sel + "/kernel.k"]); msg = "已打开内核源文件"; } else { msg = "请先选择一个子系统"; } dirty = true; return; }
    return;
  }
  let s = sysOf(y);
  if (s != null && y >= 44) {
    sel = s["id"];
    let bx = 320;
    let B = [["system-pause", "pause", 44], ["system-resume", "resume", 44], ["system-step", "step", 44], ["system-restart", "restart", 48], ["system-stop", "stop", 44], ["system-snapshot", "snapshot", 48], ["system-window", "window", 48]];
    let j = 0;
    while (j < len(B)) {
      let w = B[j][2];
      if (bx + w > W - 8) { j = j + 1; continue; }
      if (x >= bx && x < bx + w && y >= 44 + floor((y - 44) / ROWH) * ROWH + 10 && y < 44 + floor((y - 44) / ROWH) * ROWH + 34) {
        if (B[j][1] == "window") {
          syscall("send", wmPid, {"type": "open_sys", "sys": s["id"], "title": s["name"] + "（" + s["id"] + "）"});
          msg = "已打开系统窗口";
        } else {
          ctl(s["id"], B[j][1]);
        }
        dirty = true;
        return;
      }
      bx = bx + w + 4;
      j = j + 1;
    }
    dirty = true;
    return;
  }
  // 快照按钮
  let sy = 48 + len(systems) * ROWH;
  let k = 0;
  while (k < len(snaps) && k < 6) {
    let yy = sy + 22 + k * 24;
    if (y >= yy && y < yy + 20) {
      let sp = snaps[k];
      let sid = sp["name"];
      let i = idx(sid, "-");
      if (i > 0) { sid = sub(sid, 0, i); }
      if (x >= W - 220 && x < W - 124) { let r = syscall("system_ctl", sid, "restore", sp["path"]); msg = r["ok"] ? "已恢复 " + sid : "恢复失败：" + str(r["err"]); refresh(); return; }
      if (x >= W - 118 && x < W - 22) { let r = syscall("system_ctl", sid, "fork", sp["path"]); msg = r["ok"] ? "已分叉为 " + r["id"] : "分叉失败：" + str(r["err"]); refresh(); return; }
    }
    k = k + 1;
  }
}

func create() {
  let nm = field;
  if (nm == "") { nm = "子系统 " + str(len(systems) + 1); }
  let r = syscall("system_create", nm, {"w": 900, "h": 560});
  if (!r["ok"]) { msg = "创建失败：" + str(r["err"]); dirty = true; return; }
  msg = "已创建 " + r["id"];
  field = "";
  fieldMode = "";
  fieldFocus = false;
  refresh();
  syscall("send", wmPid, {"type": "open_sys", "sys": r["id"], "title": nm + "（" + r["id"] + "）"});
}

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
}

func main() {
  appInit("systems", "子系统管理");
  refresh();
  appLoop(handle);
}
