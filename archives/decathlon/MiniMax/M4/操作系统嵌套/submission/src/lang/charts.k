//#include lib
// 图表工作台 charts.k
// 从根系统电子表格显式建立实时数据连接，生成分组柱状图或折线图；
// 数据接收与图表更新由两个职责可区分的进程完成（chartrecv.k / chartdraw.k）。

let docId = "";
let docTitle = "未选择";
let docs = [];
let rangeIn = "A1:D4";
let labelIn = "A";
let seriesIn = "D";
let chartType = "bar";
let connState = "未连接";
let subId = 0;
let recvPid = 0;
let drawPid = 0;
let chartSid = 0;
let version = 0;
let fieldFocus = "";
let msg = "";
let menu = null;
let projTargets = [];
let CH = 0;

func setupProcs() {
  let r1 = syscall("spawn", "/sys/chartrecv.k", "chartdata", [me]);
  let r2 = syscall("spawn", "/sys/chartdraw.k", "chartdraw", [me]);
  if (!r1["ok"] || !r2["ok"]) { msg = "无法启动图表进程"; dirty = true; return false; }
  recvPid = r1["pid"];
  drawPid = r2["pid"];
  syscall("send", recvPid, {"type": "setup", "draw": drawPid});
  return true;
}

func askDocs() {
  syscall("bus_send", "outer", {"kind": "sub_list", "app": "charts"});
}

func connect() {
  if (docId == "") { msg = "请先选择工作簿"; dirty = true; return; }
  subId = subId + 1;
  syscall("bus_send", "outer", {"kind": "sub_req", "app": "chartdata", "sub": subId, "docId": docId,
    "range": rangeIn, "label": labelIn, "series": seriesIn});
  connState = "已连接";
  msg = "已连接 " + docTitle + " " + rangeIn;
  syscall("send", drawPid, {"type": "config", "range": rangeIn, "label": labelIn, "series": seriesIn, "chartType": chartType});
  dirty = true;
}

func disconnect() {
  if (subId > 0) { syscall("bus_send", "outer", {"kind": "sub_off", "sub": subId}); }
  subId = 0;
  connState = "已断开";
  msg = "已断开连接，保留最后的图表与数据";
  dirty = true;
}

func drawApp(ops) {
  CH = H - 96;
  R(ops, 0, 0, W, H, C_BG, 0);
  R(ops, 0, 0, W, 96, C_PANEL2, 0);
  let x = 6;
  T(ops, x, 16, "工作簿", 11, C_MUTED, false, null, null); x = x + 44;
  R(ops, x, 5, 150, 24, C_PANEL3, 5, "chart-source", "选择工作簿");
  ops[len(ops) - 1]["value"] = docId;
  T(ops, x + 8, 17, docTitle, 12, C_TEXT, false, null, null); x = x + 156;
  T(ops, x, 16, "区域", 11, C_MUTED, false, null, null); x = x + 30;
  drawField(ops, x, 5, 76, 24, rangeIn, fieldFocus == "range", "chart-range", "数据区域"); x = x + 80;
  T(ops, x, 16, "标签列", 11, C_MUTED, false, null, null); x = x + 44;
  drawField(ops, x, 5, 40, 24, labelIn, fieldFocus == "label", "chart-label-column", "标签列"); x = x + 44;
  T(ops, x, 16, "数值列", 11, C_MUTED, false, null, null); x = x + 44;
  drawField(ops, x, 5, 60, 24, seriesIn, fieldFocus == "series", "chart-series", "数值列"); x = x + 64;
  drawButton(ops, x, 5, 52, 24, "连接", "chart-connect", "建立数据连接", true); x = x + 56;
  drawButton(ops, x, 5, 52, 24, "断开", "chart-disconnect", "断开连接", false); x = x + 56;
  drawButton(ops, x, 5, 62, 24, chartType == "bar" ? "柱状图" : "折线图", "chart-type", "切换图表类型", false);
  ops[len(ops) - 1]["value"] = chartType; x = x + 66;
  drawButton(ops, x, 5, 46, 24, "投送", "window-project", "投送到祖先桌面", false); x = x + 50;
  drawButton(ops, x, 5, 46, 24, "刷新", "chart-refresh", "刷新工作簿列表", false);
  // 第二行：状态
  T(ops, 8, 44, "连接状态：" + connState + " · 版本 " + str(version) + " · 数据源 " + docTitle + " " + rangeIn, 11, connState == "已连接" ? C_OK : C_MUTED, false, null, null);
  if (msg != "") { T(ops, 8, 62, msg, 11, C_GOLD, false, null, null); }
  T(ops, 8, 80, "图表由 chartdraw 进程计算并提交；数据由 chartdata 进程接收后转发。", 11, C_MUTED, false, null, null);
  // 图表区
  R(ops, 0, 96, W, CH, "#100d19", 0, "chart-view", "图表");
  if (chartSid > 0) { push(ops, {"op": "blit", "surface": chartSid, "x": 0, "y": 96, "w": W, "h": CH, "wid": wid, "app": "charts"}); }
  R(ops, 0, H - 22, W, 22, C_PANEL2, 0);
  T(ops, 10, H - 11, "图表工作台 · " + chartType, 11, C_MUTED, false, null, null);
  if (menu != null) {
    let labels = menu["labels"];
    let ids = menu["ids"];
    R(ops, menu["x"], menu["y"], 200, 8 + len(labels) * 28, C_PANEL, 8);
    let i = 0;
    while (i < len(labels)) {
      R(ops, menu["x"] + 4, menu["y"] + 4 + i * 28, 192, 26, C_PANEL3, 5, menu["kind"] == "project" ? "project-target" : "chart-doc", labels[i]);
      ops[len(ops) - 1]["target"] = ids[i];
      T(ops, menu["x"] + 14, menu["y"] + 17 + i * 28, labels[i], 12, C_TEXT, false, null, null);
      i = i + 1;
    }
  }
}

func onInput(ev) {
  if (isKey(ev)) {
    if (fieldFocus != "") {
      let k = keyOf(ev);
      if (k == "Enter") { applyField(); return; }
      if (k == "Escape") { fieldFocus = ""; dirty = true; return; }
      if (fieldFocus == "range") { rangeIn = editText(rangeIn, ev); }
      if (fieldFocus == "label") { labelIn = editText(labelIn, ev); }
      if (fieldFocus == "series") { seriesIn = editText(seriesIn, ev); }
      dirty = true;
      return;
    }
    return;
  }
  let x = ev["x"];
  let y = ev["y"];
  if (isMove(ev) || isWheel(ev)) {
    if (y > 96 && drawPid > 0) { syscall("send", drawPid, {"type": "input", "ev": ev}); }
    return;
  }
  if (!isDown(ev)) { return; }
  if (menu != null) {
    let j = floor((y - menu["y"] - 4) / 28);
    if (x >= menu["x"] && x < menu["x"] + 200 && j >= 0 && j < len(menu["labels"])) {
      let v = menu["ids"][j];
      let kind = menu["kind"];
      menu = null;
      if (kind == "project") { project(v); }
      else { docId = v; docTitle = menu["titles"][j]; connState = "未连接"; dirty = true; }
      return;
    }
    menu = null;
    dirty = true;
    return;
  }
  if (y < 32) {
    if (x < 50) { return; }
    if (x < 206) { showDocs(); return; }
    if (x < 236) { return; }
    if (x < 312) { fieldFocus = "range"; dirty = true; return; }
    if (x < 356) { return; }
    if (x < 400) { fieldFocus = "label"; dirty = true; return; }
    if (x < 444) { return; }
    if (x < 504) { fieldFocus = "series"; dirty = true; return; }
    if (x < 560) { connect(); return; }
    if (x < 616) { disconnect(); return; }
    if (x < 682) { chartType = (chartType == "bar" ? "line" : "bar"); syscall("send", drawPid, {"type": "config", "range": rangeIn, "label": labelIn, "series": seriesIn, "chartType": chartType}); dirty = true; return; }
    if (x < 732) { showProject(); return; }
    if (x < 778) { askDocs(); return; }
    return;
  }
  if (y > 96 && drawPid > 0) { syscall("send", drawPid, {"type": "input", "ev": ev}); }
}

func applyField() {
  syscall("send", drawPid, {"type": "config", "range": rangeIn, "label": labelIn, "series": seriesIn, "chartType": chartType});
  if (connState == "已连接") { connect(); }
  fieldFocus = "";
  dirty = true;
}

func showDocs() {
  if (len(docs) == 0) { askDocs(); msg = "正在向根系统查询已打开的工作簿…"; dirty = true; return; }
  let labels = [];
  let ids = [];
  let titles = [];
  let i = 0;
  while (i < len(docs)) { push(labels, docs[i]["title"]); push(ids, docs[i]["id"]); push(titles, docs[i]["title"]); i = i + 1; }
  menu = {"x": 50, "y": 34, "labels": labels, "ids": ids, "titles": titles, "kind": "docs"};
  dirty = true;
}

func showProject() {
  let anc = syscall("ancestors");
  if (len(anc) == 0) { msg = "没有可投送的祖先桌面"; dirty = true; return; }
  let labels = [];
  let ids = [];
  let i = 0;
  while (i < len(anc)) { push(labels, "投送到 " + anc[i]); push(ids, anc[i]); i = i + 1; }
  menu = {"x": 300, "y": 34, "labels": labels, "ids": ids, "kind": "project"};
  dirty = true;
}

func project(target) {
  let i = 0;
  while (i < len(projTargets)) {
    if (projTargets[i] == target) { syscall("bus_send", target, {"kind": "proj_focus", "src": {"sys": syscall("machine_id"), "wid": wid, "app": "charts"}}); msg = "已聚焦投送窗口"; dirty = true; return; }
    i = i + 1;
  }
  push(projTargets, target);
  syscall("bus_send", target, {"kind": "proj_open", "src": {"sys": syscall("machine_id"), "wid": wid, "app": "charts"},
    "title": "图表工作台", "icon": "charts", "w": 640, "h": 440});
  syscall("send", drawPid, {"type": "project", "target": target, "wid": wid});
  msg = "已投送到 " + target;
  dirty = true;
}

func report() {
  syscall("view_report", "charts", {"windowId": wid, "sourceTitle": docTitle, "range": rangeIn,
    "chartType": chartType, "connectionState": connState, "version": version});
}

func handle(d) {
  let t = d["type"];
  if (t == "input") { onInput(d["ev"]); return; }
  if (t == "bus") {
    let b = d["body"];
    if (b == null) { return; }
    if (b["kind"] == "sub_docs") {
      docs = b["docs"];
      if (len(docs) > 0 && docId == "") { docId = docs[0]["id"]; docTitle = docs[0]["title"]; }
      msg = "已取得 " + str(len(docs)) + " 个已打开的工作簿";
      dirty = true;
      return;
    }
    if (b["kind"] == "proj_input") { onInput(b["ev"]); return; }
    return;
  }
  if (t == "data") {
    version = num(d["version"]);
    report();
    dirty = true;
    return;
  }
  if (t == "restored") {
    connState = "已恢复，待重新连接";
    dirty = true;
    return;
  }
}

func main(a) {
  appInit("charts", "图表工作台");
  let m = syscall("recv");
  while (m != null && m["data"]["type"] != "opened") { m = syscall("recv"); }
  if (m == null) { return; }
  wid = m["data"]["wid"];
  W = m["data"]["w"];
  H = m["data"]["h"];
  sid = syscall("surface_create", W, H);
  chartSid = syscall("surface_create", W, max(8, H - 96));
  syscall("send", wmPid, {"type": "surface", "wid": wid, "sid": sid});
  if (!setupProcs()) { while (true) { syscall("sleep", 1); } }
  syscall("send", drawPid, {"type": "setup", "sid": chartSid, "w": W, "h": max(8, H - 96), "wid": wid});
  syscall("send", drawPid, {"type": "config", "range": rangeIn, "label": labelIn, "series": seriesIn, "chartType": chartType});
  askDocs();
  report();
  appLoop(handle);
}
