// 通用界面库 lib.k
// 应用源文件的第一行写 //#include lib 时，内核在编译前把本文件的内容拼在应用源码之前。
// 这里提供绘图、命中判断、文本输入与列表等通用能力。

let LIB = true;
// 由具体应用提供
let drawApp = null;
let handle = null;

// ------------------------------------------------------------ 绘图
func R(ops, x, y, w, h, color, r, tid, nm) {
  let o = {"op": "rect", "x": x, "y": y, "w": w, "h": h, "color": color};
  if (r != null) { o["radius"] = r; }
  if (tid != null) { o["tid"] = tid; o["name"] = nm; }
  push(ops, o);
}
func RS(ops, x, y, w, h, color, r, lw) {
  push(ops, {"op": "rect", "x": x, "y": y, "w": w, "h": h, "color": "#00000000", "stroke": color, "radius": r, "lw": lw});
}
func T(ops, x, y, text, size, color, bold, tid, nm) {
  let o = {"op": "text", "x": x, "y": y, "text": str(text), "size": size, "color": color};
  if (bold) { o["bold"] = true; }
  if (tid != null) { o["tid"] = tid; o["name"] = nm; o["w"] = syscall("text_width", str(text), size, bold); o["h"] = size + 8; }
  push(ops, o);
}
func TC(ops, cx, y, text, size, color, bold, tid, nm) {
  let w = syscall("text_width", str(text), size, bold);
  T(ops, cx - w / 2, y, text, size, color, bold, tid, nm);
}
func ICON(ops, name, x, y, size, tid, nm, extra) {
  let o = {"op": "icon", "name": name, "x": x, "y": y, "size": size};
  if (tid != null) { o["tid"] = tid; o["name2"] = nm; }
  if (extra != null) { let ks = keys(extra); let i = 0; while (i < len(ks)) { o[ks[i]] = extra[ks[i]]; i = i + 1; } }
  push(ops, o);
}
func LINE(ops, x1, y1, x2, y2, color, w) {
  push(ops, {"op": "line", "x1": x1, "y1": y1, "x2": x2, "y2": y2, "color": color, "w": w});
}
func CLIP(ops, x, y, w, h) { push(ops, {"op": "clip", "x": x, "y": y, "w": w, "h": h}); }
func UNCLIP(ops) { push(ops, {"op": "unclip"}); }

// ------------------------------------------------------------ 命中与输入
func inRect(x, y, rx, ry, rw, rh) {
  return x >= rx && x < rx + rw && y >= ry && y < ry + rh;
}
func isDown(ev) { return ev["action"] == "down"; }
func isUp(ev) { return ev["action"] == "up"; }
func isMove(ev) { return ev["action"] == "move"; }
func isWheel(ev) { return ev["action"] == "wheel"; }
func isKey(ev) { return ev["type"] == "key"; }
func keyOf(ev) { return str(ev["key"]); }
func isPrintable(ev) {
  let k = keyOf(ev);
  return len(k) == 1 && !ev["ctrl"] && !ev["alt"];
}
// 文本输入：返回新的文本
func editText(text, ev) {
  let k = keyOf(ev);
  if (k == "Backspace") { return sub(text, 0, len(text) - 1); }
  if (isPrintable(ev)) { return text + k; }
  return text;
}

// ------------------------------------------------------------ 颜色
let C_BG = "#14101f";
let C_PANEL = "#1b1528";
let C_PANEL2 = "#241d33";
let C_PANEL3 = "#2f2740";
let C_LINE = "#3a3150";
let C_TEXT = "#f3effb";
let C_MUTED = "#a79fc0";
let C_ACCENT = "#7a3ff2";
let C_GOLD = "#ffd23f";
let C_DANGER = "#e05263";
let C_OK = "#2fbf71";

// ------------------------------------------------------------ 窗口与画布
let me = 0;
let wmPid = 0;
let wid = 0;
let sid = 0;
let W = 0;
let H = 0;
let dirty = true;
let appName = "";
let appTitle = "";

func appInit(name, title) {
  me = syscall("self");
  appName = name;
  appTitle = title;
  syscall("register_app", name);
  wmPid = syscall("app_pid", "wm");
  syscall("send", wmPid, {"type": "open", "app": name, "title": title});
}

func appLoop(handle) {
  let running = true;
  while (running) {
    let m = syscall("recv_timeout", 0.25);
    if (m != null) {
      let d = m["data"];
      if (d != null) {
        let t = d["type"];
        if (t == "opened") {
          wid = d["wid"];
          W = d["w"];
          H = d["h"];
          sid = syscall("surface_create", W, H);
          syscall("send", wmPid, {"type": "surface", "wid": wid, "sid": sid});
          dirty = true;
        } else {
          if (t == "resize") {
            W = d["w"];
            H = d["h"];
            syscall("surface_resize", sid, W, H);
            dirty = true;
          } else {
            if (t == "close") { running = false; }
            else { handle(d); }
          }
        }
      }
    }
    if (running && dirty && sid > 0) {
      let ops = [];
      drawApp(ops);
      syscall("surface_set", sid, ops);
      dirty = false;
    }
  }
}

func appSetTitle(t) { syscall("send", wmPid, {"type": "title", "wid": wid, "title": t}); }
func appNotify(title, text) { syscall("notify", title, text); }
func appClose() { syscall("send", wmPid, {"type": "close", "wid": wid, "kill": false}); }

// 通用工具栏按钮
func drawButton(ops, x, y, w, h, label, tid, nm, primary) {
  let col = C_PANEL3;
  if (primary) { col = C_ACCENT; }
  R(ops, x, y, w, h, col, 5, tid, nm);
  TC(ops, x + w / 2, y + h / 2, label, 12, "#ffffff", false, null, null);
  return [x, y, w, h];
}
func drawField(ops, x, y, w, h, text, focused, tid, nm, placeholder) {
  R(ops, x, y, w, h, "#0f0c16", 5, tid, nm);
  if (focused) { RS(ops, x, y, w, h, C_GOLD, 5, 1.5); }
  let t = text;
  if (t == "" && placeholder != null) { T(ops, x + 8, y + h / 2, placeholder, 12, "#6a6184", false, null, null); }
  else { T(ops, x + 8, y + h / 2, t + (focused ? "_" : ""), 12, C_TEXT, false, null, null); }
  return [x, y, w, h];
}

// 文件图标
func fileIcon(name, isDir) {
  if (isDir) { return "folder"; }
  let n = lower(name);
  if (ends(n, ".sheet")) { return "spreadsheet"; }
  if (ends(n, ".scene")) { return "player"; }
  if (ends(n, ".k")) { return "editor"; }
  if (ends(n, ".snap")) { return "kernel"; }
  return "file";
}
func fmtSize(n) {
  if (n < 1024) { return str(n) + " B"; }
  if (n < 1048576) { return fmt(n / 1024, 1) + " KB"; }
  return fmt(n / 1048576, 2) + " MB";
}
func parentOf(p) {
  let i = ridx(p, "/");
  if (i <= 0) { return "/"; }
  return sub(p, 0, i);
}
func baseOf(p) { return sub(p, ridx(p, "/") + 1, len(p)); }
func pad2(n) { return pad(str(n), 2, "0"); }
