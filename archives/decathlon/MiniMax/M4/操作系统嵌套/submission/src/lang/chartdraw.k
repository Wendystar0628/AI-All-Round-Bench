//#include lib
// 图表计算与绘制进程 chartdraw.k
// 根据接收到的数据版本计算坐标并向显示设备提交二维图形；
// 图表过渡使用本系统的虚拟时间；源窗口与投送窗口显示同一结果。

let me = 0;
let sid = 0;
let W = 400;
let H = 300;
let wid = 0;
let rows = [];
let title = "";
let range = "";
let labelCol = "A";
let seriesCols = "D";
let chartType = "bar";
let version = 0;
let hover = -1;
let selected = -1;
let anim = 1;
let lastT = 0;
let projTargets = [];
let myId = "";
let COLORS = ["#7a3ff2", "#ffd23f", "#12a594", "#e05263", "#2c7be5", "#8b5cf6"];

func colIndex(s) {
  let n = 0;
  let i = 0;
  let u = upper(str(s));
  while (i < len(u)) { n = n * 26 + (code(sub(u, i, i + 1)) - 64); i = i + 1; }
  return n - 1;
}

func seriesList() {
  let parts = split(seriesCols, ",");
  let out = [];
  let i = 0;
  while (i < len(parts)) {
    let c = trim(parts[i]);
    if (c != "") { push(out, colIndex(c)); }
    i = i + 1;
  }
  if (len(out) == 0) { push(out, 0); }
  return out;
}

func cellVal(r, c) {
  if (r < 0 || r >= len(rows)) { return 0; }
  let row = rows[r];
  if (c < 0 || c >= len(row)) { return 0; }
  let v = row[c];
  if (type(v) == "num") { return v; }
  return num(v);
}

func labelOf(r) {
  if (r < 0 || r >= len(rows)) { return ""; }
  let row = rows[r];
  let c = colIndex(labelCol);
  if (c < 0 || c >= len(row)) { return str(r); }
  return str(row[c]);
}

func submit() {
  if (sid <= 0) { return; }
  let ops = [];
  R(ops, 0, 0, W, H, "#100d19", 0);
  if (len(rows) < 2) {
    T(ops, W / 2 - 90, H / 2, "尚无数据：请选择工作簿与区域后连接", 12, "#8b84a0", false, null, null);
    syscall("surface_set", sid, ops);
    return;
  }
  let sl = seriesList();
  let n = len(rows) - 1;
  let maxV = 1;
  let minV = 0;
  let r = 1;
  while (r < len(rows)) {
    let k = 0;
    while (k < len(sl)) {
      let v = cellVal(r, sl[k]);
      if (v > maxV) { maxV = v; }
      if (v < minV) { minV = v; }
      k = k + 1;
    }
    r = r + 1;
  }
  let padL = 56;
  let padR = 16;
  let padT = 44;
  let padB = 40;
  let pw = W - padL - padR;
  let ph = H - padT - padB;
  // 标题与图例
  T(ops, padL, 16, title + " · " + range, 13, "#f3effb", true, null, null);
  T(ops, padL, 32, "版本 " + str(version) + " · " + (chartType == "bar" ? "分组柱状图" : "折线图"), 11, "#a79fc0", false, null, null);
  let lx = W - padR - len(sl) * 96;
  let k2 = 0;
  while (k2 < len(sl)) {
    R(ops, lx + k2 * 96, 10, 12, 12, COLORS[k2 % len(COLORS)], 3);
    T(ops, lx + k2 * 96 + 18, 16, "第 " + (sl[k2] + 1) + " 列", 11, "#a79fc0", false, null, null);
    k2 = k2 + 1;
  }
  // 坐标轴
  LINE(ops, padL, padT, padL, padT + ph, "#3a3150", 1);
  LINE(ops, padL, padT + ph, padL + pw, padT + ph, "#3a3150", 1);
  let i = 0;
  while (i <= 4) {
    let y = padT + ph - ph * i / 4;
    let v = minV + (maxV - minV) * i / 4;
    LINE(ops, padL, y, padL + pw, y, "#241d33", 1);
    T(ops, padL - 8 - syscall("text_width", fmt(v, 0), 10, false), y, fmt(v, 0), 10, "#8b84a0", false, null, null);
    i = i + 1;
  }
  // 数据
  let groupW = pw / n;
  let barW = groupW * 0.7 / len(sl);
  let r2 = 1;
  while (r2 < len(rows)) {
    let gi = r2 - 1;
    let gx = padL + gi * groupW;
    let k3 = 0;
    while (k3 < len(sl)) {
      let v = cellVal(r2, sl[k3]);
      let hgt = (v - minV) / (maxV - minV) * ph * anim;
      let col = COLORS[k3 % len(COLORS)];
      if (chartType == "bar") {
        R(ops, gx + groupW * 0.15 + k3 * barW, padT + ph - hgt, barW - 2, hgt, col, 2, "chart-bar", labelOf(r2) + " " + fmt(v, 2));
        ops[len(ops) - 1]["value"] = fmt(v, 2);
        ops[len(ops) - 1]["addr"] = labelOf(r2);
        T(ops, gx + groupW * 0.15 + k3 * barW + (barW - 2) / 2 - 10, padT + ph - hgt - 8, fmt(v, 0), 10, "#f3effb", false, null, null);
      }
      k3 = k3 + 1;
    }
    if (chartType == "line") {
      let k4 = 0;
      while (k4 < len(sl)) {
        let pts = [];
        let r3 = 1;
        while (r3 < len(rows)) {
          let v = cellVal(r3, sl[k4]);
          let x = padL + (r3 - 1) * groupW + groupW / 2;
          let y = padT + ph - (v - minV) / (maxV - minV) * ph * anim;
          push(pts, {"x": x, "y": y});
          r3 = r3 + 1;
        }
        push(ops, {"op": "poly", "points": pts, "stroke": COLORS[k4 % len(COLORS)], "lw": 2});
        let r4 = 1;
        while (r4 < len(rows)) {
          let v = cellVal(r4, sl[k4]);
          let x = padL + (r4 - 1) * groupW + groupW / 2;
          let y = padT + ph - (v - minV) / (maxV - minV) * ph * anim;
          push(ops, {"op": "circle", "x": x, "y": y, "r": 4, "color": COLORS[k4 % len(COLORS)]});
          push(ops, {"op": "rect", "x": x - 8, "y": y - 8, "w": 16, "h": 16, "color": "#00000000", "tid": "chart-point", "name": labelOf(r4) + " " + fmt(v, 2), "value": fmt(v, 2), "addr": labelOf(r4)});
          r4 = r4 + 1;
        }
        k4 = k4 + 1;
      }
    }
    // 类别标签
    T(ops, gx + groupW / 2 - syscall("text_width", labelOf(r2), 10, false) / 2, padT + ph + 14, labelOf(r2), 10, (gi == hover || gi == selected) ? "#ffd23f" : "#a79fc0", false, null, null);
    if (gi == hover || gi == selected) {
      R(ops, gx + 2, padT, groupW - 4, ph, "#ffffff10", 3);
      T(ops, gx + 6, padT + 12, labelOf(r2) + "：" + fmt(cellVal(r2, sl[0]), 2), 10, "#ffd23f", false, null, null);
    }
    r2 = r2 + 1;
  }
  syscall("surface_set", sid, ops);
  // 投送：把提交内容以副本交给目标桌面
  let p = 0;
  while (p < len(projTargets)) {
    syscall("bus_send", projTargets[p], {"kind": "proj_frame", "src": {"sys": myId, "wid": wid, "app": "charts"}, "data": {"ops": ops}});
    p = p + 1;
  }
}

func main(a) {
  me = syscall("self");
  myId = syscall("machine_id");
  syscall("register_app", "chartdraw");
  lastT = syscall("time");
  while (true) {
    let m = syscall("recv_timeout", 0.05);
    let now = syscall("time");
    let dt = now - lastT;
    lastT = now;
    if (anim < 1) {
      anim = min(1, anim + dt * 3);
      submit();
    }
    if (m == null) { continue; }
    let d = m["data"];
    if (d == null) { continue; }
    let ty = d["type"];
    if (ty == "setup") { sid = num(d["sid"]); W = num(d["w"]); H = num(d["h"]); wid = num(d["wid"]); submit(); continue; }
    if (ty == "config") {
      range = d["range"]; labelCol = d["label"]; seriesCols = d["series"]; chartType = d["chartType"];
      anim = 0.3;
      submit();
      continue;
    }
    if (ty == "data") {
      let v = num(d["version"]);
      if (v < version) { continue; }
      version = v;
      rows = d["rows"];
      title = d["title"];
      range = d["range"];
      anim = 0.35;
      syscall("progress", version, version);
      submit();
      continue;
    }
    if (ty == "project") {
      push(projTargets, d["target"]);
      submit();
      continue;
    }
    if (ty == "input") {
      let ev = d["ev"];
      if (ev["type"] == "mouse") {
        let y = num(ev["y"]) - 96;
        if (ev["action"] == "move" || ev["action"] == "down") {
          let padL = 56;
          let pw = W - padL - 16;
          let n = max(1, len(rows) - 1);
          let gi = floor((num(ev["x"]) - padL) / (pw / n));
          if (gi < 0 || gi >= n) { gi = -1; }
          if (gi != hover) { hover = gi; submit(); }
          if (ev["action"] == "down") { selected = gi; submit(); }
        }
      }
      continue;
    }
    if (ty == "bus") {
      let b = d["body"];
      if (b != null && b["kind"] == "proj_req") {
        submit();
        continue;
      }
      continue;
    }
  }
}
