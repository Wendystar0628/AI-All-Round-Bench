//#include lib
// 三维场景播放器 player.k
// 从本系统文件系统打开独立的场景资源，运行默认演出、飞行排演与记录回放。
// 播放位置由时序进程按所属系统时间推进；本应用负责窗口、控制、镜头、点选与投送。

let scenePath = "/Demo/helicopter-24.scene";
let res = null;
let tlPid = 0;
let scenePid = 0;
let fxPid = 0;
let ctrlPid = 0;

let pos = 0;
let duration = 15;
let playing = false;
let rate = 1;
let loop = false;
let camMode = "show";
let camYaw = 0.8;
let camPitch = 0.28;
let camDist = 24;
let heliPos = [0, 1, 0];
let heliAtt = [0, 0, 0];
let groundY = 0;
let crashed = false;
let pickText = "点击视图中的部件查看名称与损坏";
let pickReq = 0;
let rehearsal = false;
let windIn = "0,0";
let headIn = "0";
let faultIn = "3";
let ctrlPath = "/sys/controller.k";
let fieldFocus = "";
let menu = null;
let projTargets = [];
let msg = "";
let dragging = false;
let dragX = 0;
let dragY = 0;
let VIEW_H = 0;
let lastState = null;
let viewSid = 0;

func setup() {
  let txt = syscall("file_read", scenePath);
  if (txt == null) { msg = "无法打开场景资源 " + scenePath; dirty = true; return false; }
  res = unjson(txt);
  duration = num(res["duration"]);
  let r1 = syscall("spawn", "/sys/scene.k", "scene", [scenePath]);
  let r2 = syscall("spawn", "/sys/fx.k", "fx", []);
  let r3 = syscall("spawn", "/sys/timeline.k", "timeline", [duration]);
  if (!r1["ok"] || !r2["ok"] || !r3["ok"]) { msg = "无法启动场景进程"; dirty = true; return false; }
  scenePid = r1["pid"];
  fxPid = r2["pid"];
  tlPid = r3["pid"];
  return true;
}

func camNow() {
  let d = 22;
  let hgt = 7;
  let a = camYaw;
  let fov = 48;
  let ty = heliPos[1] + 1.4;
  if (camMode == "show") {
    a = 0.9 + pos * 0.11;
    d = 22 + min(8, abs(num(heliPos[1]) - groundY) * 0.5);
    hgt = 6.5 + min(6, abs(num(heliPos[1]) - groundY) * 0.35);
    fov = 46;
  }
  if (camMode == "follow") {
    a = num(heliAtt[2]) + 3.14159;
    d = 17;
    hgt = 5.5;
    fov = 52;
  }
  if (camMode == "orbit") {
    d = camDist;
    hgt = max(1.5, camDist * sin(camPitch));
    a = camYaw;
    fov = 50;
  }
  let cx = num(heliPos[0]) + sin(a) * d;
  let cz = num(heliPos[2]) + cos(a) * d;
  let cy = max(groundY + 1.2, num(heliPos[1]) + hgt);
  return {"pos": [cx, cy, cz], "target": [num(heliPos[0]), ty, num(heliPos[2])], "fov": fov};
}

func drawApp(ops) {
  VIEW_H = H - 104;
  R(ops, 0, 0, W, H, C_BG, 0);
  // 三维视图：显示设备按提交内容绘制的画面
  R(ops, 0, 0, W, VIEW_H, "#0f0c16", 0, "player-view", "三维视图");
  if (viewSid > 0) { push(ops, {"op": "blit", "surface": viewSid, "x": 0, "y": 0, "w": W, "h": VIEW_H, "wid": wid, "app": "player"}); }
  if (crashed) { T(ops, 12, 18, "已撞击", 12, C_DANGER, true, null, null); }
  if (rehearsal) { T(ops, W - 90, 18, "排演中", 12, C_GOLD, true, null, null); }
  if (msg != "") { T(ops, 12, VIEW_H - 14, msg, 12, C_GOLD, false, null, null); }
  // 控制栏
  let y = VIEW_H + 4;
  R(ops, 0, VIEW_H, W, 104, C_PANEL2, 0);
  let x = 6;
  drawButton(ops, x, y, 46, 24, "播放", "player-play", "播放", true); x = x + 50;
  drawButton(ops, x, y, 46, 24, "暂停", "player-pause", "暂停", false); x = x + 50;
  drawButton(ops, x, y, 46, 24, "停止", "player-stop", "停止并回到开头", false); x = x + 50;
  drawButton(ops, x, y, 46, 24, "逐帧", "player-step", "逐帧前进", false); x = x + 50;
  drawButton(ops, x, y, 46, 24, "循环", "player-loop", "循环开关", loop); x = x + 50;
  // 进度条
  let barX = x;
  let barW = W - x - 250;
  R(ops, barX, y + 8, barW, 8, "#0f0c16", 4, "player-seek", "播放进度");
  let k = 0;
  if (duration > 0) { k = pos / duration; }
  if (k > 1) { k = 1; }
  R(ops, barX, y + 8, barW * k, 8, C_ACCENT, 4);
  R(ops, barX + barW * k - 4, y + 3, 8, 18, C_GOLD, 3);
  let tt = fmt(pos, 2) + " / " + fmt(duration, 2) + " 秒";
  T(ops, barX + barW + 10, y + 12, tt, 12, C_TEXT, false, "player-time", "当前时间");
  drawField(ops, W - 76, y, 70, 24, fmt(rate, 2), fieldFocus == "rate", "player-rate", "播放速率");
  // 第二行
  y = y + 30;
  x = 6;
  T(ops, x, y + 12, "镜头", 11, C_MUTED, false, null, null); x = x + 30;
  drawButton(ops, x, y, 46, 24, "演出", "player-camera", "演出镜头", camMode == "show"); x = x + 50;
  drawButton(ops, x, y, 46, 24, "跟随", "player-camera", "跟随镜头", camMode == "follow"); x = x + 50;
  drawButton(ops, x, y, 46, 24, "环绕", "player-camera", "自由环绕镜头", camMode == "orbit"); x = x + 50;
  drawButton(ops, x, y, 56, 24, "打开场景", "player-open", "打开场景资源", false); x = x + 60;
  drawButton(ops, x, y, 46, 24, "投送", "window-project", "投送到祖先桌面", false); x = x + 50;
  drawButton(ops, x, y, 56, 24, rehearsal ? "结束排演" : "开始排演", "rehearsal-start", "开始或结束飞行排演", rehearsal); x = x + 60;
  drawButton(ops, x, y, 46, 24, "故障", "rehearsal-fault", "触发故障", false);
  // 第三行
  y = y + 30;
  x = 6;
  T(ops, x, y + 12, "风", 11, C_MUTED, false, null, null); x = x + 20;
  drawField(ops, x, y, 80, 22, windIn, fieldFocus == "wind", "rehearsal-wind", "风速（x,z）"); x = x + 84;
  T(ops, x, y + 12, "航向", 11, C_MUTED, false, null, null); x = x + 30;
  drawField(ops, x, y, 60, 22, headIn, fieldFocus == "heading", "rehearsal-heading", "目标航向"); x = x + 64;
  T(ops, x, y + 12, "飞控", 11, C_MUTED, false, null, null); x = x + 30;
  drawField(ops, x, y, 130, 22, ctrlPath, fieldFocus == "ctrl", "rehearsal-controller", "飞控程序路径"); x = x + 134;
  T(ops, x, y + 12, pickText, 11, C_GOLD, false, "player-selection", "点选结果");
  // 投送目标菜单
  if (menu != null) {
    let labels = menu["labels"];
    let ids = menu["ids"];
    R(ops, menu["x"], menu["y"], 190, 8 + len(labels) * 28, C_PANEL, 8);
    let i = 0;
    while (i < len(labels)) {
      R(ops, menu["x"] + 4, menu["y"] + 4 + i * 28, 182, 26, C_PANEL3, 5, "project-target", labels[i]);
      ops[len(ops) - 1]["target"] = ids[i];
      T(ops, menu["x"] + 14, menu["y"] + 17 + i * 28, labels[i], 12, C_TEXT, false, null, null);
      i = i + 1;
    }
  }
}

func sendTl(d) { if (tlPid > 0) { syscall("send", tlPid, d); } }
func sendScene(d) { if (scenePid > 0) { syscall("send", scenePid, d); } }
func sendFx(d) { if (fxPid > 0) { syscall("send", fxPid, d); } }

func startRehearsal() {
  if (rehearsal) {
    rehearsal = false;
    sendScene({"type": "rehearsal", "on": false, "ctrl": 0});
    if (ctrlPid > 0) { syscall("kill", ctrlPid); ctrlPid = 0; }
    sendTl({"type": "stop"});
    msg = "已结束排演，回到默认演出";
    dirty = true;
    return;
  }
  let r = syscall("spawn", ctrlPath, "controller", [scenePid]);
  if (!r["ok"]) { msg = "无法启动飞控进程：" + str(r["err"]); dirty = true; return; }
  ctrlPid = r["pid"];
  rehearsal = true;
  sendScene({"type": "rehearsal", "on": true, "ctrl": ctrlPid});
  let w = split(windIn, ",");
  let wx = 0;
  let wz = 0;
  if (len(w) > 0) { wx = num(w[0]); }
  if (len(w) > 1) { wz = num(w[1]); }
  sendScene({"type": "input", "wind": [wx, wz], "heading": num(headIn)});
  sendTl({"type": "seek", "t": 0});
  sendTl({"type": "play"});
  msg = "排演开始：飞控进程 " + str(ctrlPid) + " 接管飞行";
  dirty = true;
}

func project(target) {
  // 再次投送到同一目标时聚焦已有窗口
  let i = 0;
  while (i < len(projTargets)) {
    if (projTargets[i]["sys"] == target) { syscall("bus_send", target, {"kind": "proj_focus", "src": {"sys": syscall("machine_id"), "wid": wid, "app": "player"}}); msg = "已聚焦 " + target + " 上的投送窗口"; dirty = true; return; }
    i = i + 1;
  }
  push(projTargets, {"sys": target, "wid": 0});
  syscall("bus_send", target, {"kind": "proj_open", "src": {"sys": syscall("machine_id"), "wid": wid, "app": "player"},
    "title": "三维场景播放器", "icon": "player", "w": 720, "h": 460});
  sendFx({"type": "project", "target": target, "ui": me});
  msg = "已投送到 " + target;
  dirty = true;
}

func onInput(ev) {
  if (isKey(ev)) {
    if (fieldFocus != "") {
      let k = keyOf(ev);
      if (k == "Enter") { applyField(); return; }
      if (k == "Escape") { fieldFocus = ""; dirty = true; return; }
      if (fieldFocus == "rate") { rate = num(editText(fmt(rate, 2), ev)); sendTl({"type": "rate", "rate": rate}); }
      if (fieldFocus == "wind") { windIn = editText(windIn, ev); }
      if (fieldFocus == "heading") { headIn = editText(headIn, ev); }
      if (fieldFocus == "ctrl") { ctrlPath = editText(ctrlPath, ev); }
      dirty = true;
      return;
    }
    if (keyOf(ev) == " ") { sendTl({"type": playing ? "pause" : "play"}); return; }
    return;
  }
  let x = ev["x"];
  let y = ev["y"];
  if (isWheel(ev)) {
    if (y < VIEW_H) { camDist = max(6, min(80, camDist + ev["dy"] * 0.03)); camMode = "orbit"; pushCam(); dirty = true; }
    return;
  }
  if (isMove(ev)) {
    if (dragging) {
      camYaw = camYaw - (x - dragX) * 0.01;
      camPitch = max(0.05, min(1.2, camPitch + (y - dragY) * 0.006));
      dragX = x; dragY = y;
      camMode = "orbit";
      pushCam();
      dirty = true;
    }
    return;
  }
  if (isUp(ev)) { dragging = false; return; }
  if (!isDown(ev)) { return; }
  if (menu != null) {
    let j = floor((y - menu["y"] - 4) / 28);
    if (x >= menu["x"] && x < menu["x"] + 190 && j >= 0 && j < len(menu["labels"])) {
      let target = menu["ids"][j];
      menu = null;
      project(target);
      return;
    }
    menu = null;
    dirty = true;
    return;
  }
  if (y < VIEW_H) {
    if (ev["button"] == 0) {
      dragging = true;
      dragX = x; dragY = y;
      pickReq = pickReq + 1;
      sendFx({"type": "pick", "x": x, "y": y, "req": pickReq});
    }
    return;
  }
  let row1 = VIEW_H + 4;
  let row2 = row1 + 30;
  let row3 = row2 + 30;
  if (y >= row1 && y < row1 + 26) {
    if (x < 52) { sendTl({"type": "play"}); return; }
    if (x < 102) { sendTl({"type": "pause"}); return; }
    if (x < 152) { sendTl({"type": "stop"}); return; }
    if (x < 202) { sendTl({"type": "step"}); return; }
    if (x < 252) { loop = !loop; sendTl({"type": "loop", "on": loop}); dirty = true; return; }
    // 进度条
    let barX = 256;
    let barW = W - barX - 250;
    if (x >= barX && x < barX + barW) {
      let k = (x - barX) / barW;
      sendTl({"type": "seek", "t": max(0, min(duration, k * duration))});
      return;
    }
    if (x >= W - 76) { fieldFocus = "rate"; dirty = true; return; }
    return;
  }
  if (y >= row2 && y < row2 + 26) {
    if (x < 36) { return; }
    if (x < 86) { camMode = "show"; pushCam(); dirty = true; return; }
    if (x < 136) { camMode = "follow"; pushCam(); dirty = true; return; }
    if (x < 186) { camMode = "orbit"; pushCam(); dirty = true; return; }
    if (x < 246) { openDialog(); return; }
    if (x < 296) { showProjectMenu(); return; }
    if (x < 356) { startRehearsal(); return; }
    if (x < 402) { triggerFault(); return; }
    return;
  }
  if (y >= row3 && y < row3 + 24) {
    if (x >= 26 && x < 106) { fieldFocus = "wind"; dirty = true; return; }
    if (x >= 136 && x < 196) { fieldFocus = "heading"; dirty = true; return; }
    if (x >= 226 && x < 356) { fieldFocus = "ctrl"; dirty = true; return; }
    return;
  }
}

func applyField() {
  if (fieldFocus == "wind" || fieldFocus == "heading") {
    let w = split(windIn, ",");
    let wx = 0;
    let wz = 0;
    if (len(w) > 0) { wx = num(w[0]); }
    if (len(w) > 1) { wz = num(w[1]); }
    sendScene({"type": "input", "wind": [wx, wz], "heading": num(headIn)});
    msg = "已应用风与目标航向";
  }
  if (fieldFocus == "rate") { sendTl({"type": "rate", "rate": rate}); }
  fieldFocus = "";
  dirty = true;
}

func triggerFault() {
  if (!rehearsal) { msg = "请先开始排演"; dirty = true; return; }
  sendScene({"type": "input", "fault": num(faultIn)});
  msg = "将在 " + faultIn + " 秒后触发故障";
  dirty = true;
}

func openDialog() {
  let items = syscall("file_list", "/Demo");
  let labels = [];
  let ids = [];
  let i = 0;
  while (i < len(items)) {
    if (ends(lower(items[i]["name"]), ".scene")) { push(labels, items[i]["name"]); push(ids, items[i]["path"]); }
    i = i + 1;
  }
  if (len(labels) == 0) { msg = "/Demo 中没有场景资源"; dirty = true; return; }
  menu = {"x": 60, "y": VIEW_H - 60, "labels": labels, "ids": ids, "kind": "open"};
  dirty = true;
}

func showProjectMenu() {
  let anc = syscall("ancestors");
  if (len(anc) == 0) { msg = "没有可投送的祖先桌面"; dirty = true; return; }
  let labels = [];
  let ids = [];
  let i = 0;
  while (i < len(anc)) {
    push(labels, "投送到 " + anc[i]);
    push(ids, anc[i]);
    i = i + 1;
  }
  menu = {"x": 200, "y": VIEW_H - 60, "labels": labels, "ids": ids, "kind": "project"};
  dirty = true;
}

func pushCam() { sendFx({"type": "camera", "cam": camNow()}); }

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
  if (t == "tick") {
    pos = num(d["t"]);
    playing = d["playing"];
    duration = num(d["duration"]);
    rate = num(d["rate"]);
    loop = d["loop"];
    dirty = true;
    return;
  }
  if (t == "ui") {
    heliPos = d["pos"];
    heliAtt = d["att"];
    groundY = num(d["groundY"]);
    crashed = d["crashed"];
    pushCam();
    return;
  }
  if (t == "picked") {
    let r = d["result"];
    if (r == null) { pickText = "没有点中部件"; }
    else {
      let part = r["part"];
      let dmg = 0;
      if (lastState != null) { dmg = 0; }
      pickText = "部件 " + part + " · 损坏 " + fmt(dmg, 2);
      if (rehearsal && r["ground"]) {
        let pt = r["point"];
        let hd = atan2(num(pt[0]) - num(heliPos[0]), num(pt[2]) - num(heliPos[2]));
        headIn = fmt(hd, 2);
        sendScene({"type": "input", "heading": hd});
        pickText = pickText + " · 目标航向 " + fmt(hd, 2);
      }
    }
    dirty = true;
    return;
  }
  if (t == "bus") {
    let b = d["body"];
    if (b == null) { return; }
    if (b["kind"] == "proj_input") {
      // 投送窗口的输入按 2.15 送回源应用
      onInput(b["ev"]);
      return;
    }
    return;
  }
}

func main(a) {
  appInit("player", "三维场景播放器");
  if (a != null && len(a) > 0 && a[0] != null) { scenePath = a[0]; }
  // 等待窗口就绪后再启动场景进程
  let m = syscall("recv");
  while (m != null && m["data"]["type"] != "opened") { m = syscall("recv"); }
  if (m == null) { return; }
  wid = m["data"]["wid"];
  W = m["data"]["w"];
  H = m["data"]["h"];
  sid = syscall("surface_create", W, H);
  viewSid = syscall("surface_create", W, max(8, H - 104));
  syscall("send", wmPid, {"type": "surface", "wid": wid, "sid": sid});
  appSetTitle("三维场景播放器 · " + scenePath);
  if (!setup()) {
    while (true) { syscall("sleep", 1); }
  }
  syscall("send", scenePid, {"type": "fx", "pid": fxPid});
  syscall("send", scenePid, {"type": "ui", "pid": me});
  sendFx({"type": "setup", "sid": viewSid, "scene": res, "cam": camNow()});
  sendTl({"type": "setup", "scene": scenePid, "fx": fxPid, "ui": me, "duration": duration});
  sendTl({"type": "seek", "t": 0});
  syscall("view_report", "player", {"windowId": wid, "state": "paused", "position": 0, "duration": duration,
    "rate": 1, "scene": scenePath, "frameTime": 0});
  appLoop(handle);
}
