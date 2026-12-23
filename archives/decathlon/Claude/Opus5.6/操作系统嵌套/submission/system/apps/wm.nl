// 窗口管理程序：桌面、任务栏、开始菜单、窗口次序、焦点、命中与输入分发都在这里决定。
// 常改的规则：hit_window() 命中，raise_window() 层叠，focus_window() 焦点，route() 输入分发。
// 改写后重启本系统即可生效；按同样的消息约定新写的程序也可以在 /System/config.json 的 wm 字段里替换它。
import "ui";
let Z = [];                      // 窗口层叠次序，最后一个在最上面
let focus = null; let cap = null; let drag = null; let snap = null;
let W = 1000; let H = 640; let BAR = 40; let TB = 31;
let cfg = {}; let ident = { id: "", name: "", depth: 1, anc: [] };
let kids = []; let notes = []; let seen = 0; let dnd = false; let startopen = false; let noteopen = false; let sel = ""; let nid = 1; let sysinfo = null; let tree = [];
let over_drag = null; let pops = []; let pstates = {}; let wallkey = "";
let APPS = [
  { id: "files", name: "文件管理器", path: "/System/apps/files.nl" }, { id: "player", name: "场景播放器", path: "/System/apps/player.nl" },
  { id: "charts", name: "图表工作台", path: "/System/apps/charts.nl" }, { id: "editor", name: "程序编辑器", path: "/System/apps/editor.nl" },
  { id: "tasks", name: "进程管理器", path: "/System/apps/tasks.nl" } ];
let ICONS = [ { app: "files", name: "文件管理器" }, { app: "player", name: "场景播放器" }, { app: "charts", name: "图表工作台" }, { app: "editor", name: "程序编辑器" }, { app: "tasks", name: "进程管理器" }, { file: "/Demo/helicopter-24.scene", name: "24 号直升机" }, { file: "/Documents/操作说明.md", name: "操作说明" }, { dir: "/Trash", name: "回收站" } ];

fn lv(d) { return LV[d % len(LV)]; }
fn dark(d) { return ["#12303a", "#33251a", "#1a2f21", "#321f30", "#351d18", "#1c2740"][d % 6]; }

// ==================================================== 规则
// 命中：从最上层往下找第一个包含该点的窗口
fn hit_window(x, y) {
  for (let i = len(Z) - 1; i >= 0; i -= 1) { let w = Z[i]; if (w.st != "min" && x >= w.x - 4 && x < w.x + w.w + 4 && y >= w.y - (w.st == "normal" ? 4 : 0) && y < w.y + w.h + 4) { return w; } }
  return null;
}
// 层叠：被激活的窗口移到最上层
fn raise_window(w) { let i = indexof(Z, w); if (i >= 0 && i < len(Z) - 1) { remove(Z, i); push(Z, w); } }
// 焦点：同一时刻只有一个窗口接收键盘
fn focus_window(w) {
  if (focus == w) { return null; } let old = focus; focus = w; if (old != null) { tell_focus(old, false); } if (w != null) { tell_focus(w, U.on); } U.dirty = true;
}
fn tell_focus(w, on) { if (w.kind == "app") { sys("wm_send", w.wid, { t: "focus", on: on }); } else if (w.kind == "sys" && w.pid > 0) { sys("child_in", w.pid, { t: "in", k: "focus", on: on }); } else if (w.kind == "proj") { sys("down", w.path, { t: "focus", on: on, v: 1 }); } }
// 输入分发：把事件换算成窗口内坐标交给它的主人
fn route(w, e) {
  let b = body_of(w); let m = copy(e); if (e.x != null) { m.x = e.x - b[0]; m.y = e.y - b[1]; }
  if (w.kind == "app") { m.t = "ptr"; m.v = 0; sys("wm_send", w.wid, m); }
  else if (w.kind == "sys") { if (w.pid > 0 && w.state == "running") { m.t = "in"; sys("child_in", w.pid, m); } }
  else if (w.frozen == "") { m.t = "ptr"; m.v = 1; sys("down", w.path, m); }
}
// ==================================================== 窗口
fn body_of(w) { return [w.x + 1, w.y + TB, w.w - 2, w.h - TB - 1]; }
fn top_focus() { for (let i = len(Z) - 1; i >= 0; i -= 1) { if (Z[i].st != "min") { return Z[i]; } } return null; }
fn activate(w) { if (w.st == "min") { w.st = w.prev == null ? "normal" : w.prev; } raise_window(w); focus_window(w); U.dirty = true; }
fn area() { return [0, 0, W, H - BAR]; }
fn place(w, st) {
  if (w.st == "normal") { w.r = [w.x, w.y, w.w, w.h]; } let a = area(); let was = w.st; w.st = st;
  if (st == "max") { w.x = 0; w.y = 0; w.w = a[2]; w.h = a[3]; } else if (st == "left") { w.x = 0; w.y = 0; w.w = floor(a[2] / 2); w.h = a[3]; } else if (st == "right") { w.x = floor(a[2] / 2); w.y = 0; w.w = a[2] - floor(a[2] / 2); w.h = a[3]; }
  else if (st == "normal" && was != "normal" && w.r != null) { w.x = w.r[0]; w.y = w.r[1]; w.w = w.r[2]; w.h = w.r[3]; } resized(w);
}
fn minimize(w) { w.prev = w.st; w.st = "min"; if (focus == w) { focus = null; tell_focus(w, false); focus_window(top_focus()); } U.dirty = true; }
fn resized(w) {
  let b = body_of(w); let cw = max(40, floor(b[2])); let ch = max(30, floor(b[3])); if (w.cw == cw && w.ch == ch) { return null; } w.cw = cw; w.ch = ch;
  if (w.kind == "app") { sys("wm_send", w.wid, { t: "size", w: cw, h: ch }); } else if (w.kind == "sys") { if (w.id != "") { sys("child_size", w.id, cw, ch); } } else { sys("down", w.path, { t: "proj", on: true, n: hops(w.path), w: cw, h: ch }); } U.dirty = true;
}
fn hops(p) { return len(split(p, "/")) - 1; }
fn add_win(kind, app, t, w, h, o) {
  let a = area(); let big = o.big == true; w = min(w, a[2] - 12); h = min(h + TB, a[3] - 8); if (big) { w = max(w, min(floor(a[2] * 0.82), 1180)); h = max(h, min(floor(a[3] * 0.88), 780)); }
  let n = len(Z) % 6; let x = min(max(big ? 96 : 110, floor((a[2] - w) / 2)) + n * 22 - 40, a[2] - w - 4); let y = min(12 + n * 20, a[3] - h - 4); if (big) { x = a[2] - w - 6 - (n % 3) * 14; }
  let q = { kind: kind, app: app, title: t, x: max(2, x), y: max(2, y), w: max(260, w), h: max(150, h), st: "normal", prev: null, r: null, wid: "", dirty: false, mw: o.mw == null ? 280 : o.mw, mh: o.mh == null ? 170 : o.mh, id: "", pid: 0, path: "", frozen: "", state: "running", lvl: ident.depth };
  if (o.st != null) { place(q, o.st); } push(Z, q); return q;
}
fn close_win(w) { let i = indexof(Z, w); if (i >= 0) { remove(Z, i); } if (cap == w) { cap = null; } if (drag != null && drag.w == w) { drag = null; } if (focus == w) { focus = null; focus_window(top_focus()); } U.dirty = true; }
fn request_close(w) {
  if (w.kind == "app") { w.closing = time(); sys("wm_send", w.wid, { t: "close" }); }
  else if (w.kind == "proj") { sys("down", w.path, { t: "proj", on: false }); close_win(w); }
  else { let k = kid_of(w.id); if (k == null) { close_win(w); return null; } dialog({ tag: "closesys", data: w.id, bad: true, title: "关闭子系统 " + w.title + "？", text: "会停止它和其中全部后代系统的程序，未做快照的状态不再保留。已保存的快照仍可重新打开。", buttons: [{ id: "ok", label: "停止并关闭", kind: "bad" }, { id: "hide", label: "只收起窗口" }, { id: "cancel", label: "取消" }] }); }
}
fn find(f, v) { for (let w of Z) { if (w[f] == v) { return w; } } return null; }
fn kid_of(id) { for (let k of kids) { if (k.id == id) { return k; } } return null; }

// ==================================================== 启动应用与文件
fn launch(id, a) { for (let p of APPS) { if (p.id == id) { try { spawn(p.path, a, { name: p.name, app: p.id }); } catch (e) { note_local(p.name + " 无法启动", errtext(e)); } } } startopen = false; U.dirty = true; }
fn open_path(path) {
  let s = sys("stat", path); if (s == null) { note_local("无法打开", "文件不存在：" + path); return null; } if (s.dir) { launch("files", { dir: path }); return null; }
  let x = ext(path); if (x == "scene" || x == "flight") { launch("player", { path: path }); return null; }
  if (x == "snap") { dialog({ tag: "snap", data: path, title: "打开系统快照", text: basename(path) + "\n恢复会让原实例回到保存时刻；分叉会从这个时刻启动一棵独立的新子树。", buttons: [{ id: "fork", label: "分叉为新子系统", kind: "main" }, { id: "restore", label: "恢复到原实例" }, { id: "cancel", label: "取消" }] }); return null; }
  launch("editor", { path: path });
}
// 耗时的系统操作交给独立进程，桌面保持响应
fn sysop(call, okmsg) { spawn("/System/apps/sysop.nl", { call: call, ok: okmsg }, { name: "系统操作", app: "sysop" }); }
fn note_local(t, s) { on_note({ title: t, text: s, at: sys("clock") }); }
fn on_note(n) { push(notes, n); if (len(notes) > 60) { remove(notes, 0); } if (!dnd) { push(pops, { n: n, t: time() + 4200 }); if (len(pops) > 3) { remove(pops, 0); } } U.dirty = true; }

// ==================================================== 绘制
fn app_draw() {
  if (U.wall != true) { rect(0, 0, W, H, dark(ident.depth)); } surface("wall", 0, 0, W, H); mark(0, 0, W, H, "os-desktop", "region", ident.name + " 桌面", { "data-level": ident.depth }, null);
  let hw = null; if (E != null) { hw = hit_window(U.x, U.y); } let inbar = U.y >= H - BAR; let overlay = startopen && in_start() || noteopen && in_notes();
  U.live = hw == null && !inbar && !overlay; draw_icons();
  for (let w of Z) { U.live = hw == w && !inbar && !overlay; if (w.st != "min") { draw_window(w); } else { push(D, "{"); push(D, w.wid); push(D, w.app); push(D, w.title); push(D, "minimized"); push(D, attrs_of(w)); push(D, 0); push(D, 0); push(D, 0); push(D, 0); push(D, "}"); } }
  if (snap != null) { let s = snap; rect(s[0] + 6, s[1] + 6, s[2] - 12, s[3] - 12, A + "38", 8); frame(s[0] + 6, s[1] + 6, s[2] - 12, s[3] - 12, A, 8, 2); }
  U.live = !overlay || inbar; draw_bar(); U.live = true; if (startopen) { draw_start(); } if (noteopen) { draw_notes(); } else { draw_pops(); }
  if (E != null && E.k == "down" && E.b == 2 && hw == null && !inbar && !overlay) { sel = ""; E = { k: "used" }; menu([{ id: "refresh", label: "刷新", icon: "refresh" }, { id: "newsys", label: "新建子系统", icon: "newsys" }, { sep: true }, { id: "wall", label: "更换壁纸", icon: "picture" }, { id: "accent", label: "更换强调色", icon: "drop" }, { sep: true }, { id: "tasks", label: "打开进程管理器", icon: "tasks" }, { id: "help", label: "操作说明", icon: "help" }, { id: "basec", label: "恢复出厂编译器", icon: "chip" }]); }
}
fn draw_icons() {
  let rows = max(1, floor((H - BAR - 12) / 82)); for (let i = 0; i < len(ICONS); i += 1) { let c = ICONS[i]; let x = 8 + floor(i / rows) * 84; let y = 8 + (i % rows) * 82; let id = "icon" + i; let z = zone(id, x, y, 80, 78);
    if (sel == id) { rect(x, y, 80, 78, "#ffffff38", 6); frame(x, y, 80, 78, "#ffffff66", 6); } else if (z > 0) { rect(x, y, 80, 78, "#ffffff1e", 6); }
    let path = c.file != null ? c.file : c.dir; icon(c.app != null ? "app:" + c.app : c.dir != null ? "app:trash" : c.name == "操作说明" ? "app:help" : "app:scene", x + 40, y + 29, 40, "#ffffff"); text(x + 40.6, y + 63.8, c.name, 12, "#00000088", 500, 1, 78); text(x + 40, y + 63, c.name, 12, "#ffffff", 500, 1, 78);
    mark(x, y, 80, 78, "desktop-icon", "button", c.name, c.app != null ? { "data-app-id": c.app } : { "data-file-path": path }, null);
    if (E != null && E.k == "down" && over(x, y, 80, 78)) { sel = id; if (E.b == 2) { E = { k: "used" }; let its = [{ id: "open:" + i, label: "打开", icon: "open" }]; if (c.dir == "/Trash") { push(its, { id: "empty", label: "清空回收站", icon: "trash", bad: true }); } menu(its); } else { E = { k: "used" }; } }
    if (dblclicked(x, y, 80, 78)) { open_icon(i); } }
  if (E != null && E.k == "down" && E.b == 0 && over(0, 0, W, H - BAR)) { sel = ""; }
}
fn open_icon(i) { let c = ICONS[i]; if (c.app != null) { launch(c.app, null); } else { open_path(c.file != null ? c.file : c.dir); } }
fn attrs_of(w) { if (w.kind == "proj") { return { srcpath: w.path, "data-source-app-id": w.sapp, "data-source-window-id": w.src + ":" + w.swid, "data-source-system-id": w.src }; } if (w.kind == "sys") { return { "data-target-system-id": w.id }; } return null; }
fn draw_window(w) {
  let on = focus == w; let x = w.x; let y = w.y; let ww = w.w; let hh = w.h; let r = w.st == "normal" ? 8 : 0; let b = body_of(w); let lc = lv(w.lvl); let live = U.live; let id = w.wid;
  push(D, "{"); push(D, w.wid); push(D, w.app); push(D, w.title); push(D, w.st == "normal" ? "normal" : w.st == "max" ? "maximized" : w.st); push(D, attrs_of(w)); push(D, x); push(D, y); push(D, ww); push(D, hh);
  if (w.st != "max") { shadow(x, y, ww, hh, r, on ? 0.42 : 0.22); } rect(x, y, ww, hh, on ? "#fbfcfa" : "#e4e9e5", r); zone("win" + id, x, y, ww, hh);
  // 标题栏
  mark(x, y, ww, TB, "window-titlebar", "heading", w.title, null, null); let tx = x + 11; let bw = 40; let right = x + ww - bw * 3;
  if (w.kind == "app") { icon("app:" + w.app, tx + 8, y + 16, 17, C.ink2); tx += 24; } else { let s = "L" + (w.lvl + 1); rect(tx - 3, y + 7, 26, 18, on ? lc : "#93a19d", 4); text(tx + 10, y + 16, s, 11, "#ffffff", 700, 1); tx += 31; if (w.kind == "proj") { icon("project", tx + 6, y + 16, 14, lc); tx += 18; } }
  let ctl = right - 4; if (w.kind == "sys") { ctl = sys_controls(w, right - 6, y); } if (w.kind == "app" && (w.app == "player" || w.app == "charts") && ident.depth > 0) { ctl = right - 34; let pj = button("window-project", ctl, y + 4, 28, 24, "", { kind: "flat", icon: "project", key: "pj" + id, tip: "投送到祖先桌面", on: w.proj == true }); if (pj) { project_menu(w, ctl, y + 30); } ctl -= 6; }
  let nm = w.title; if (w.dirty) { nm = "● " + nm; } if (w.kind == "app" && pstates[w.pid] == "suspended") { nm = nm + "（已挂起）"; } if (w.kind == "proj") { nm = w.src + " › " + w.title; } text(tx, y + 16, nm, 13, on ? C.ink : C.ink3, 600, 0, max(20, ctl - tx - 4)); if (on && U.on) { rect(x + (r > 0 ? 8 : 0), y, r > 0 ? ww - 16 : ww, 2, lc); }
  let kb = [["window-minimize", "min", "最小化"], ["window-maximize", w.st == "normal" ? "max" : "restore", w.st == "normal" ? "最大化" : "还原"], ["window-close", "close", "关闭"]];
  for (let i = 0; i < 3; i += 1) { let bx = right + i * bw; let key = kb[i][0] + id; let z = zone(key, bx, y + 1, bw, TB - 3); if (z > 0) { rect(bx, y + (r > 0 ? 2 : 0), bw - (i == 2 && r > 0 ? 2 : 0), TB - 3, i == 2 ? C.bad : C.press, i == 2 && r > 0 ? 6 : 0); } icon(kb[i][1], bx + bw / 2, y + 16, 13, z > 0 && i == 2 ? "#ffffff" : on ? C.ink : C.ink3); mark(bx, y, bw, TB - 1, kb[i][0], "button", kb[i][2], null, null);
    if (clicked(key, bx, y, bw, TB - 1)) { if (i == 0) { minimize(w); } else if (i == 1) { place(w, w.st == "normal" ? "max" : "normal"); } else { request_close(w); } } }
  // 内容
  rect(b[0], b[1], b[2], b[3], C.panel); let sn = w.kind == "app" ? "w" + w.wid : w.kind == "sys" ? w.pid + "/desk" : w.path + "p"; surface(sn, b[0], b[1], b[2], b[3], 0);
  if (w.kind == "sys" && w.state != "running") { sys_overlay(w, b); } if (w.kind == "proj" && w.frozen != "") { banner(b, "源系统 " + w.frozen + " 已暂停，内容冻结，控件暂不可用"); } if (w.kind == "app" && pstates[w.pid] == "suspended") { banner(b, "进程已挂起，在进程管理器中继续"); }
  if (over_drag != null && over_drag == w && w.kind == "sys" && w.state != "running") { banner([b[0], b[1] + 34, b[2], b[3]], "子系统未在运行，不能接收文件"); }
  frame(x, y, ww, hh, on ? "#8fa09b" : "#b9c5bf", r);
  if (w.st == "normal") { let rs = [["n", x + 8, y - 4, ww - 16, 6, "ns-resize"], ["s", x + 8, y + hh - 3, ww - 22, 7, "ns-resize"], ["w", x - 4, y + 10, 6, hh - 20, "ew-resize"], ["e", x + ww - 3, y + 10, 7, hh - 26, "ew-resize"], ["", x + ww - 14, y + hh - 14, 18, 18, "nwse-resize"], ["sw", x - 4, y + hh - 10, 12, 14, "nesw-resize"]];
    for (let q of rs) { mark(q[1], q[2], q[3], q[4], q[0] == "" ? "window-resize" : "window-resize-" + q[0], "separator", "缩放", { cur: q[5] }, null); if (E != null && E.k == "down" && E.b == 0 && over(q[1], q[2], q[3], q[4])) { drag = { w: w, m: q[0] == "" ? "se" : q[0], x: U.x, y: U.y, r: [x, y, ww, hh] }; E = { k: "used" }; raise_later(w); } } }
  if (E != null && E.k == "down" && E.b == 0 && over(x, y, ww, TB)) { drag = { w: w, m: "move", x: U.x, y: U.y, r: [x, y, ww, hh], moved: false }; E = { k: "used" }; raise_later(w); }
  if (E != null && E.k == "down" && E.b == 2 && over(x, y, ww, TB)) { E = { k: "used" }; U.mw = w; menu([{ id: "w:max", label: w.st == "normal" ? "最大化" : "还原", icon: "max" }, { id: "w:left", label: "贴靠到左半屏", icon: "left" }, { id: "w:right", label: "贴靠到右半屏", icon: "right" }, { id: "w:min", label: "最小化", icon: "min" }, { sep: true }, { id: "w:close", label: "关闭", icon: "close" }]); }
  if (E != null && E.k == "dbl" && over(x, y, right - x, TB)) { E = { k: "used" }; drag = null; place(w, w.st == "normal" ? "max" : "normal"); }
  push(D, "}");
}
let later = null; fn raise_later(w) { later = w; }
fn banner(b, s) { let t = tw(s, 12, 500) + 40; t = min(t, b[2] - 10); let x = b[0] + (b[2] - t) / 2; rect(x, b[1] + 8, t, 26, "#17262be8", 5); icon("pause", x + 15, b[1] + 21, 12, "#ffffff"); text(x + 28, b[1] + 21, s, 12, "#ffffff", 500, 0, t - 34); mark(x, b[1] + 8, t, 26, "status-banner", "status", s, null, null); }
fn sys_controls(w, rx, y) {
  let a = { "data-target-system-id": w.id }; let k = kid_of(w.id); let st = w.state; let x = rx; let wide = w.w > 520;
  x -= 28; if (button("system-more", x, y + 4, 28, 24, "", { kind: "flat", icon: "more", key: "mo" + w.id, tip: "更多操作", a: a })) { sys_menu(w, x - 120, y + 30); }
  x -= 28; if (button("kernel-open", x, y + 4, 28, 24, "", { kind: "flat", icon: "chip", key: "ko" + w.id, tip: "打开内核源文件", a: a })) { launch("editor", { path: "/System/kernels/" + w.id + ".nl" }); }
  x -= 28; if (button("system-restart", x, y + 4, 28, 24, "", { kind: "flat", icon: "refresh", key: "rs" + w.id, tip: "重启子系统", a: a })) { restart_ask(w.id); }
  if (wide && k != null) { x -= 28; if (button("system-step", x, y + 4, 28, 24, "", { kind: "flat", icon: "step", key: "sp" + w.id, tip: "单步 1/60 秒", dis: st != "paused", a: a })) { ctl(w.id, "step", null); }
    x -= 62; let r = select("rate:" + w.id, x, y + 5, 58, 22, [[0.25, "0.25×"], [0.5, "0.5×"], [1, "1×"], [2, "2×"], [4, "4×"], [8, "8×"]], k.rate, { label: "时间速率", a: a }); if (r != null) { ctl(w.id, "rate", r); } }
  x -= 30; if (st == "paused") { if (button("system-resume", x, y + 4, 28, 24, "", { kind: "flat", icon: "play", key: "pa" + w.id, tip: "继续", a: a, on: true })) { ctl(w.id, "resume", null); } } else { if (button("system-pause", x, y + 4, 28, 24, "", { kind: "flat", icon: "pause", key: "pa" + w.id, tip: "暂停整棵子树", a: a, dis: st != "running" })) { ctl(w.id, "pause", null); } }
  if (wide) { let s = state_text(st); let t = tw(s, 11, 600) + 14; x -= t + 6; rect(x, y + 8, t, 17, st == "running" ? "#2b7a4b22" : st == "paused" ? "#a8690f2a" : st == "error" ? "#b8372a28" : "#4b5d6222", 8); text(x + t / 2, y + 16.5, s, 11, st == "running" ? C.ok : st == "paused" ? C.warn : st == "error" ? C.bad : C.ink2, 600, 1); }
  return x - 4;
}
fn state_text(st) { return st == "running" ? "运行中" : st == "paused" ? "已暂停" : st == "error" ? "内核错误" : st == "stopped" ? "已停止" : "启动中"; }
fn ctl(id, op, v) { try { sys("child", id, op, v); } catch (e) { note_local("操作失败", errtext(e)); } refresh_kids(); }
fn restart_ask(id) { dialog({ tag: "restart", data: id, title: "重启 " + id + "？", text: "会结束子树内全部进程，重新载入 /System/kernels/" + id + ".nl，再按原有结构启动后代。已保存的文件保留。", buttons: [{ id: "ok", label: "重启", kind: "main" }, { id: "cancel", label: "取消" }] }); }
fn sys_menu(w, x, y) {
  U.ms = w.id; let run = w.state == "running" || w.state == "paused"; menu([{ id: "s:snap", label: "创建快照", icon: "camera", dis: !run }, { id: "s:rest", label: "从快照恢复…", icon: "back" }, { id: "s:fork", label: "从快照分叉…", icon: "fork" }, { id: "s:forknow", label: "立即分叉", icon: "fork", dis: !run }, { sep: true }, { id: "s:step", label: "单步 1/60 秒", icon: "step", dis: w.state != "paused" }, { id: "s:stop", label: "停止", icon: "stop", dis: w.state == "stopped" }, { id: "s:rename", label: "重命名…", icon: "rename" }, { id: "s:limits", label: "拨付与配额…", icon: "tasks" }], x, y);
}
fn sys_overlay(w, b) {
  if (w.state == "paused") { banner(b, "已暂停 · 整棵子树停在 " + clock_text(w.id)); return null; } rect(b[0], b[1], b[2], b[3], w.state == "error" ? "#2a1512ee" : "#14232ae8"); let cx = b[0] + b[2] / 2; let cy = b[1] + b[3] / 2; let k = kid_of(w.id);
  if (w.state == "loading") { icon("chip", cx, cy - 20, 34, "#ffffffcc"); text(cx, cy + 16, "正在载入内核…", 14, "#ffffff", 500, 1); return null; }
  let er = w.state == "error"; icon(er ? "warn" : "stop", cx, cy - 74, 34, er ? "#f0a090" : "#c9d6d2"); text(cx, cy - 38, er ? "内核错误，子系统已停止" : "子系统已停止", 17, "#ffffff", 600, 1); let msg = er && k != null ? str(k.err) : "文件仍保留，可以重新启动。"; let ls = wrap(msg, 13, min(b[2] - 40, 560)); let yy = cy - 12; for (let i = 0; i < min(4, len(ls)); i += 1) { text(cx, yy, ls[i], 13, "#ffffffd0", 400, 1); yy += 19; }
  mark(b[0], b[1], b[2], b[3], er ? "kernel-error" : "system-stopped", "alert", msg, { "data-target-system-id": w.id }, msg); let a = { "data-target-system-id": w.id };
  if (button("system-restart-now", cx - 134, yy + 12, 128, 32, "重新启动", { kind: "main", icon: "refresh", key: "ov1" + w.id, a: a })) { ctl(w.id, "restart", null); } if (button("kernel-open-now", cx + 6, yy + 12, 128, 32, "打开内核源码", { icon: "chip", key: "ov2" + w.id, a: a })) { launch("editor", { path: "/System/kernels/" + w.id + ".nl" }); }
}
fn clock_text(id) { let k = kid_of(id); return k == null ? "" : fixed(k.clock / 1000, 2) + " 秒"; }
fn project_menu(w, x, y) { U.mp = w; let its = []; for (let i = len(ident.anc) - 1; i >= 0; i -= 1) { let a = ident.anc[i]; push(its, { id: "p:" + (len(ident.anc) - i), label: "投送到 " + a.name + "（L" + (i + 1) + "）", icon: "project", tid: "project-target", a: { "data-target-system-id": a.id } }); } menu(its, x - 150, y); }

fn draw_bar() {
  let y = H - BAR; let d = ident.depth; rect(0, y, W, BAR, dark(d)); rect(0, y, W, 2, lv(d)); let z = zone("start", 4, y + 5, 40, 32); if (z > 0 || startopen) { rect(5, y + 6, 38, 30, "#ffffff22", 6); } icon("start", 24, y + 21, 20, "#ffffff"); mark(4, y + 3, 40, 34, "start-toggle", "button", "开始", null, startopen ? "open" : null);
  if (clicked("start", 4, y + 3, 40, 36)) { startopen = !startopen; noteopen = false; if (startopen) { set_field("startq", ""); U.foc = "startq"; } }
  let x = 50; for (let p of APPS) { if (W < 620 && len(Z) > 2) { break; } let k = "pin" + p.id; let q = zone(k, x, y + 6, 32, 30); if (q > 0) { rect(x, y + 6, 32, 30, "#ffffff22", 6); tip(x, y - 40, 32, 30, p.name); } icon("app:" + p.id, x + 16, y + 21, 20, "#ffffff"); mark(x, y + 5, 32, 32, "pin-" + p.id, "button", "启动" + p.name, null, null); if (clicked(k, x, y + 5, 32, 32)) { launch(p.id, null); } x += 34; }
  x += 4; line(x, y + 11, x, y + 31, "#ffffff30"); x += 6; let rx = W - 232; if (W < 560) { rx = W - 150; } let n = len(Z); let iw = n > 0 ? min(168, floor((rx - x) / n)) : 0; let order = slice(Z); sortby(order, "seq");
  for (let w of order) { let k = "tb" + w.wid; let on = focus == w && w.st != "min"; let q = zone(k, x, y + 5, iw - 4, 32); rect(x, y + 6, iw - 4, 30, on ? "#ffffff30" : q > 0 ? "#ffffff24" : "#ffffff10", 5); rect(x + 6, y + 34, iw - 16, 2, on ? lv(w.lvl) : "#ffffff40", 1); if (w.kind == "app") { icon("app:" + w.app, x + 15, y + 20, 16, "#ffffff"); } else { rect(x + 6, y + 12, 20, 16, lv(w.lvl), 3); text(x + 16, y + 20, "L" + (w.lvl + 1), 10, "#ffffff", 700, 1); }
    if (iw > 60) { text(x + 30, y + 20, w.title, 12, w.st == "min" ? "#ffffffa0" : "#ffffff", 500, 0, iw - 40); } mark(x, y + 5, iw - 4, 32, "taskbar-item", "button", w.title, { win: w.wid }, w.st == "min" ? "minimized" : on ? "active" : "open");
    if (clicked(k, x, y + 5, iw - 4, 32)) { if (on) { minimize(w); } else { activate(w); } } if (rclicked(x, y + 5, iw - 4, 32)) { U.mw = w; menu([{ id: "w:open", label: "切换到", icon: "open" }, { id: "w:min", label: "最小化", icon: "min" }, { id: "w:close", label: "关闭窗口", icon: "close" }], x, y - 100); } x += iw; }
  let tx = W - 226; if (W < 560) { tx = W - 144; } else {
    if (button("system-new", tx, y + 7, 30, 28, "", { kind: "flat", icon: "newsys-w", key: "newsys", tip: "新建子系统" })) { new_system(); } if (ident.depth > 0) { let pn = ident.anc[len(ident.anc) - 1].name; if (button("leave-system", tx + 32, y + 7, 30, 28, "", { kind: "flat", icon: "up-w", key: "leave", tip: "返回父桌面 " + pn })) { sys("leave"); } } tx += 66; }
  if (sysinfo != null) { let f = min(1, sysinfo.avg / max(1, sysinfo.got)); rect(tx, y + 15, 34, 5, "#ffffff2c", 2); rect(tx, y + 15, 34 * f, 5, f > 0.92 ? "#e58a4e" : "#8fcfb0", 2); text(tx + 17, y + 27, "预算 " + round(f * 100) + "%", 9, "#ffffffb0", 500, 1); let q = zone("load", tx, y + 6, 36, 30); if (q == 1) { tip(tx, y - 40, 36, 30, "本步拨付 " + numtext(sysinfo.got) + " 指令，内核自身 " + numtext(sysinfo.avgself)); } if (clicked("load", tx, y + 6, 36, 30)) { launch("tasks", null); } }
  tx += 42; let t = floor(sys("clock") / 1000) + 28800; text(tx + 30, y + 14, two(floor(t / 3600) % 24) + ":" + two(floor(t / 60) % 60), 13, "#ffffff", 600, 1); text(tx + 30, y + 28, ident.name, 10, "#ffffffc0", 500, 1, 60); mark(tx, y + 5, 60, 32, "tray-clock", "status", ident.name + " 时钟", null, null); tx += 64;
  let q = zone("bell", tx, y + 6, 32, 30); if (q > 0 || noteopen) { rect(tx, y + 6, 32, 30, "#ffffff22", 6); } icon(dnd ? "belloff" : "bell", tx + 16, y + 21, 17, "#ffffff"); if (len(notes) > seen) { circle(tx + 23, y + 13, 4, "#f0a040"); } mark(tx, y + 5, 32, 32, "notifications-toggle", "button", "通知中心", null, noteopen ? "open" : null); if (clicked("bell", tx, y + 5, 32, 32)) { noteopen = !noteopen; startopen = false; seen = len(notes); pops = []; }
}
fn new_system() { startopen = false; note_local("正在新建子系统", "安装系统文件并载入内核…"); sysop(["child_new"], null); }
fn start_box() { let h = min(H - BAR - 12, 398); return [6, H - BAR - h - 6, min(W - 12, 380), h]; }
fn in_start() { let b = start_box(); return inr(b[0], b[1], b[2], b[3]); }
fn draw_start() {
  let b = start_box(); let x = b[0]; let y = b[1]; let w = b[2]; let h = b[3]; shadow(x, y, w, h, 9, 0.35); rect(x, y, w, h, C.paper, 9); frame(x, y, w, h, C.line, 9); rect(x, y + 14, 3, 26, lv(ident.depth), 1); mark(x, y, w, h, "start-menu", "menu", "开始菜单", null, null);
  let f = field("startq", x + 14, y + 12, w - 28, 32, { ph: "查找应用与文件", icon: "search", tid: "start-search" }); let q = lower(f.v); let yy = y + 56; let first = null; let cw = floor((w - 28) / 3); let i = 0;
  if (q == "") { for (let p of APPS) { let bx = x + 14 + (i % 3) * cw; let by = yy + floor(i / 3) * 84; if (tile("launch-" + p.id, bx, by, cw - 6, 78, "app:" + p.id, p.name)) { launch(p.id, null); } i += 1; } let bx = x + 14 + (i % 3) * cw; let by = yy + floor(i / 3) * 84; if (tile("start-help", bx, by, cw - 6, 78, "app:help", "操作说明")) { startopen = false; open_path("/Documents/操作说明.md"); } yy += 180;
    text(x + 16, yy, "直属子系统", 12, C.ink3, 600); yy += 14; if (button("start-new-system", x + w - 128, yy - 26, 114, 26, "新建子系统", { icon: "newsys" })) { new_system(); }
    if (len(kids) == 0) { text(x + 16, yy + 14, "还没有子系统", 13, C.ink3); } for (let k of kids) { if (yy + 32 > y + h) { break; } let z = zone("sk" + k.id, x + 10, yy, w - 20, 30); if (z > 0) { rect(x + 10, yy, w - 20, 30, C.hover, 5); } rect(x + 18, yy + 7, 24, 16, lv(ident.depth + 1), 3); text(x + 30, yy + 15, "L" + (ident.depth + 2), 10, "#ffffff", 700, 1); text(x + 50, yy + 15, k.name, 13, C.ink, 500); text(x + w - 22, yy + 15, state_text(k.st), 12, C.ink3, 400, 2); mark(x + 10, yy, w - 20, 30, "start-system", "menuitem", k.name, { "data-target-system-id": k.id }, k.st); if (clicked("sk" + k.id, x + 10, yy, w - 20, 30)) { startopen = false; show_kid(k.id); } yy += 32; } }
  else { for (let p of APPS) { if (indexof(lower(p.name + p.id), q) >= 0) { if (first == null) { first = p.id; } if (row("find-" + p.id, x + 10, yy, w - 20, "app:" + p.id, p.name, "应用")) { launch(p.id, null); } yy += 34; } }
    for (let d of ["/Documents", "/Demo", "/Downloads"]) { for (let e of sys("list", d)) { if (indexof(lower(e.name), q) >= 0 && yy + 36 < y + h) { if (row("find" + e.path, x + 10, yy, w - 20, file_icon(e), e.name, d)) { startopen = false; open_path(e.path); } yy += 34; } } } if (yy == y + 56) { text(x + 18, yy + 14, "没有找到", 13, C.ink3); } if (f.enter && first != null) { launch(first, null); } }
  if (f.esc) { startopen = false; } if (E != null && E.k == "down" && !in_start() && U.y < H - BAR) { startopen = false; }
}
fn tile(id, x, y, w, h, ic, label) { let z = zone(id, x, y, w, h); if (z > 0) { rect(x, y, w, h, z == 2 ? C.press : C.hover, 7); } icon(ic, x + w / 2, y + 30, 32, C.ink); text(x + w / 2, y + 62, label, 12, C.ink, 500, 1, w - 4); mark(x, y, w, h, id, "menuitem", label, null, null); return clicked(id, x, y, w, h); }
fn row(id, x, y, w, ic, label, sub) { let z = zone(id, x, y, w, 32); if (z > 0) { rect(x, y, w, 32, C.hover, 5); } icon(ic, x + 18, y + 16, 18, C.ink2); text(x + 36, y + 16, label, 13, C.ink, 500, 0, w - 120); text(x + w - 10, y + 16, sub, 12, C.ink3, 400, 2); mark(x, y, w, 32, "start-result", "menuitem", label, null, null); return clicked(id, x, y, w, 32); }
fn notes_box() { let w = min(320, W - 12); let h = min(H - BAR - 12, 420); return [W - w - 6, H - BAR - h - 6, w, h]; }
fn in_notes() { let b = notes_box(); return inr(b[0], b[1], b[2], b[3]); }
fn draw_notes() {
  let b = notes_box(); let x = b[0]; let y = b[1]; let w = b[2]; let h = b[3]; shadow(x, y, w, h, 9, 0.35); rect(x, y, w, h, C.paper, 9); frame(x, y, w, h, C.line, 9); text(x + 16, y + 24, ident.name + " 的通知", 14, C.ink, 600); mark(x, y, w, h, "notifications-panel", "region", "通知中心", null, null);
  if (check("notes-dnd", x + 16, y + 40, "免打扰", dnd, null)) { dnd = !dnd; } if (button("notes-clear", x + w - 74, y + 10, 60, 26, "清空")) { notes = []; seen = 0; } clip(x, y + 68, w, h - 74); let yy = y + 70; if (len(notes) == 0) { text(x + 16, yy + 16, "没有通知", 13, C.ink3); }
  for (let i = len(notes) - 1; i >= 0 && yy < y + h; i -= 1) { yy += note_card(notes[i], x + 10, yy, w - 20) + 6; } unclip(); if (E != null && E.k == "down" && !in_notes() && U.y < H - BAR) { noteopen = false; }
}
fn note_card(n, x, y, w) { let ls = wrap(n.text, 12, w - 24); let k = min(3, len(ls)); let h = 34 + k * 17; rect(x, y, w, h, C.white, 6); frame(x, y, w, h, C.line2, 6); rect(x, y + 9, 3, 14, A, 1); let t = floor(n.at / 1000) + 28800; text(x + 12, y + 16, n.title, 13, C.ink, 600, 0, w - 70); text(x + w - 10, y + 16, two(floor(t / 3600) % 24) + ":" + two(floor(t / 60) % 60), 11, C.ink3, 400, 2); for (let i = 0; i < k; i += 1) { text(x + 12, y + 35 + i * 17, ls[i], 12, C.ink2, 400, 0, w - 20); } mark(x, y, w, h, "notification", "listitem", n.title + "：" + n.text, null, null); return h; }
fn draw_pops() { let y = H - BAR - 8; let nn = []; for (let p of pops) { if (p.t > time()) { push(nn, p); } } pops = nn; for (let i = len(pops) - 1; i >= 0; i -= 1) { let w = min(300, W - 16); let ls = wrap(pops[i].n.text, 12, w - 24); let h = 34 + min(3, len(ls)) * 17; y -= h + 6; if (y < 0) { break; } shadow(W - w - 8, y, w, h, 6, 0.3); note_card(pops[i].n, W - w - 8, y, w); } }

// ==================================================== 菜单与对话框结果
fn results() {
  let m = picked(); if (m != null) { m = str(m); let w = U.mw;
    if (m == "refresh") { refresh_kids(); } else if (m == "newsys") { new_system(); } else if (m == "wall") { let k = ((cfg.wallpaper == null ? 0 : cfg.wallpaper) + 1) % 4; sys("setcfg", { wallpaper: k }); } else if (m == "accent") { sys("setcfg", { accent: ((cfg.accent == null ? ident.depth : cfg.accent) + 1) % len(LV) }); } else if (m == "tasks") { launch("tasks", null); } else if (m == "help") { open_path("/Documents/操作说明.md"); }
    else if (m == "empty") { sys("emptytrash"); note_local("回收站", "已清空"); } else if (starts(m, "open:")) { open_icon(num(substr(m, 5))); }
    else if (m == "basec") { sysop(["copy", "/System/compiler.base.img", "/System/compiler.img"], "编译器映像已恢复；若源码也改过，请一并改回"); }
    else if (starts(m, "w:") && w != null) { if (m == "w:max") { place(w, w.st == "normal" ? "max" : "normal"); } else if (m == "w:left") { place(w, "left"); } else if (m == "w:right") { place(w, "right"); } else if (m == "w:min") { minimize(w); } else if (m == "w:open") { activate(w); } else { request_close(w); } }
    else if (starts(m, "p:")) { let r = sys("project", U.mp.wid, num(substr(m, 2))); U.mp.proj = true; }
    else if (starts(m, "s:")) { sys_action(substr(m, 2), U.ms); } else if (starts(m, "r:")) { sysop(["child", U.ms, "restore", substr(m, 2)], null); } else if (starts(m, "f:")) { sysop(["fork", substr(m, 2)], null); } }
  let r = answer("closesys"); if (r != null) { if (r.btn == "ok") { sys("child", r.data, "close"); refresh_kids(); } if (r.btn == "hide") { let w = find("id", r.data); if (w != null) { minimize(w); } } }
  r = answer("restart"); if (r != null && r.btn == "ok") { ctl(r.data, "restart", null); }
  r = answer("snap"); if (r != null) { if (r.btn == "fork") { sysop(["fork", r.data], null); } if (r.btn == "restore") { let id = snap_owner(r.data); if (id == null || kid_of(id) == null) { note_local("无法恢复", "原实例已不存在，可以改为分叉"); } else { sysop(["child", id, "restore", r.data], null); } } }
  r = answer("kill"); if (r != null && r.btn == "ok") { sys("wm_kill", r.data); }
  r = answer("rename"); if (r != null && r.btn == "ok" && trim(r.v.name) != "") { ctl(r.data, "rename", trim(r.v.name)); }
  r = answer("limits"); if (r != null && r.btn == "ok") { let v = r.v; if (num(v.grant) != null) { ctl(r.data, "grant", num(v.grant)); } if (num(v.mem) != null) { ctl(r.data, "mem", num(v.mem) * 1048576); } if (num(v.storage) != null) { ctl(r.data, "storage", num(v.storage) * 1048576); } }
  r = answer("over"); if (r != null && r.btn == "ok") { for (let f of r.data) { sys("write", "/Documents/" + f.name, f.data); } note_local("已接收文件", str(len(r.data)) + " 个文件放入 /Documents"); }
}
fn snap_owner(p) { let b = basename(p); for (let k of kids) { if (starts(b, k.id + "-")) { return k.id; } } return null; }
fn sys_action(a, id) {
  let k = kid_of(id); if (k == null) { return null; }
  if (a == "snap") { sysop(["child", id, "snapshot"], null); } else if (a == "stop") { ctl(id, "stop", null); } else if (a == "step") { ctl(id, "step", null); } else if (a == "forknow") { spawn("/System/apps/sysop.nl", { forknow: id }, { name: "系统操作", app: "sysop" }); }
  else if (a == "rename") { dialog({ tag: "rename", data: id, title: "重命名子系统", fields: [{ id: "name", label: "名称", v: k.name }], buttons: [{ id: "ok", label: "确定", kind: "main" }, { id: "cancel", label: "取消" }] }); }
  else if (a == "limits") { dialog({ tag: "limits", data: id, title: id + " 的拨付与配额", fields: [{ id: "grant", label: "每步拨付上限（指令）", v: k.grant }, { id: "mem", label: "内存配额（MB）", v: round(k.mem / 1048576) }, { id: "storage", label: "存储配额（MB）", v: round(k.storage / 1048576) }], buttons: [{ id: "ok", label: "应用", kind: "main" }, { id: "cancel", label: "取消" }] }); }
  else { let its = []; if (sys("stat", "/Documents/快照") != null) { for (let e of sys("list", "/Documents/快照")) { if (a == "fork" || starts(e.name, id + "-")) { push(its, { id: (a == "rest" ? "r:" : "f:") + e.path, label: e.name, icon: "snap" }); } } } if (len(its) == 0) { note_local("没有可用的快照", "先用“创建快照”保存 " + id); return null; } U.pick = ""; menu(its, W / 2 - 100, 60); }
}

// ==================================================== 输入
fn on_input(e) {
  let k = e.k;
  if (k == "focus") { U.on = e.on; if (focus != null) { tell_focus(focus, e.on); } U.dirty = true; return null; }
  if (k == "drag") { on_drag(e); return null; }
  if (k == "key" || k == "text" || k == "paste") {
    if (startopen || U.dlg != null || U.pop != null) { input(e); results(); return null; } if (focus != null && focus.st != "min") { route(focus, e); } return null; }
  if (drag != null && (k == "move" || k == "up")) { do_drag(e); U.views[0].x = e.x; U.views[0].y = e.y; return null; }
  if (cap != null && (k == "move" || k == "up")) { route(cap, e); if (k == "up" && e.held != true) { cap = null; } return null; }
  if (k == "leave") { if (hoverw != null) { route(hoverw, { k: "leave" }); hoverw = null; } input(e); return null; }
  let modal = U.dlg != null || U.pop != null || (startopen && inr2(start_box(), e)) || (noteopen && inr2(notes_box(), e));
  if (!modal && e.y < H - BAR) {
    let w = hit_window(e.x, e.y);
    if (w != null) { let b = body_of(w); let inside = e.x >= b[0] && e.y >= b[1] && e.x < b[0] + b[2] - (w.st == "normal" ? 3 : 0) && e.y < b[1] + b[3] - (w.st == "normal" ? 3 : 0) && !(w.st == "normal" && e.x < b[0] + 2) && !(w.st == "normal" && e.x > b[0] + b[2] - 12 && e.y > b[1] + b[3] - 12) && !(w.kind == "sys" && w.state != "running");
      if (k == "down") { if (startopen || noteopen) { startopen = false; noteopen = false; U.dirty = true; } if (focus != w || Z[len(Z) - 1] != w) { raise_window(w); focus_window(w); U.dirty = true; } }
      if (inside) { if (hoverw != w) { if (hoverw != null) { route(hoverw, { k: "leave" }); } hoverw = w; if (U.hot != "") { U.hot = ""; U.views[0].x = -1; U.dirty = true; } } if (k == "down") { cap = w; } route(w, e); return null; } }
    else if (k == "down") { focus_window(null); }
  }
  if (hoverw != null) { route(hoverw, { k: "leave" }); hoverw = null; }
  input(e); results(); if (later != null) { later = null; }
}
let hoverw = null;
fn inr2(b, e) { return e.x >= b[0] && e.y >= b[1] && e.x < b[0] + b[2] && e.y < b[1] + b[3]; }
fn do_drag(e) {
  let d = drag; let w = d.w; let dx = e.x - d.x; let dy = e.y - d.y; let r = d.r;
  if (d.m == "move") {
    if (!d.moved && abs(dx) + abs(dy) < 4) { if (e.k == "up") { drag = null; } return null; }
    if (!d.moved) { d.moved = true; if (w.st != "normal") { let f = (d.x - w.x) / w.w; let q = w.r; if (q != null) { d.r = [d.x - q[2] * f, w.y, q[2], q[3]]; w.st = "normal"; w.w = q[2]; w.h = q[3]; w.r = null; r = d.r; resized(w); } } }
    w.x = floor(max(60 - w.w, min(W - 60, r[0] + dx))); w.y = floor(max(0, min(H - BAR - 20, r[1] + dy)));
    let a = area(); snap = e.x <= 6 ? [0, 0, floor(a[2] / 2), a[3]] : e.x >= W - 7 ? [floor(a[2] / 2), 0, a[2] - floor(a[2] / 2), a[3]] : e.y <= 2 ? a : null;
    if (e.k == "up") { if (snap != null) { w.x = max(0, floor(r[0])); w.y = max(2, floor(r[1])); place(w, e.x <= 6 ? "left" : e.x >= W - 7 ? "right" : "max"); } snap = null; drag = null; }
  } else {
    let x = r[0]; let y = r[1]; let ww = r[2]; let hh = r[3]; let m = d.m; if (indexof(m, "e") >= 0) { ww = max(w.mw, r[2] + dx); } if (indexof(m, "s") >= 0) { hh = max(w.mh, r[3] + dy); } if (indexof(m, "w") >= 0) { ww = max(w.mw, r[2] - dx); x = r[0] + r[2] - ww; } if (m == "n") { hh = max(w.mh, r[3] - dy); y = max(0, r[1] + r[3] - hh); }
    w.x = floor(x); w.y = floor(y); w.w = floor(ww); w.h = floor(hh); resized(w); if (e.k == "up") { drag = null; }
  } U.dirty = true;
}
fn on_drag(e) { // 跨层拖放文件：命中哪个窗口就交给谁
  let w = e.phase == "leave" ? null : hit_window(e.x, e.y); if (e.y >= H - BAR) { w = null; } if (over_drag != null && over_drag != w) { send_drag(over_drag, { k: "drag", phase: "leave", x: 0, y: 0 }); } over_drag = w; U.dirty = true;
  if (w != null) { send_drag(w, e); if (e.phase == "drop") { over_drag = null; raise_window(w); focus_window(w); } U.toast = null; return null; }
  if (e.phase == "over") { if (e.y < H - BAR) { U.toast = { s: "松开后放入 " + ident.name + ":/Documents", bad: false, t: time() + 600 }; } }
  if (e.phase == "drop") { let dup = 0; for (let f of e.items) { if (sys("stat", "/Documents/" + f.name) != null) { dup += 1; } } if (dup > 0) { dialog({ tag: "over", data: e.items, title: "覆盖同名文件？", text: ident.name + ":/Documents 中已有 " + dup + " 个同名文件。", buttons: [{ id: "ok", label: "覆盖", kind: "main" }, { id: "cancel", label: "取消" }] }); } else { try { for (let f of e.items) { sys("write", "/Documents/" + f.name, f.data); } note_local("已接收文件", str(len(e.items)) + " 个文件放入 " + ident.name + ":/Documents"); } catch (x) { note_local("传递失败", errtext(x)); } } }
}
fn send_drag(w, e) { let b = body_of(w); let m = copy(e); m.x = e.x - b[0]; m.y = e.y - b[1]; if (w.kind == "app") { m.t = "drag"; sys("wm_send", w.wid, m); } else if (w.kind == "sys" && w.state == "running") { m.t = "in"; sys("child_in", w.pid, m); } }

// ==================================================== 系统消息
let seq = 1;
fn refresh_kids() { kids = sys("children"); for (let k of kids) { let w = find("id", k.id); if (w != null) { w.pid = k.pid; w.state = k.st; w.title = k.name; } } tree = sys("tree"); for (let w of Z) { if (w.kind == "proj") { w.frozen = frozen_by(w.path); } } U.dirty = true; }
fn frozen_by(path) { let t = tree; let ps = split(path, "/"); for (let i = 0; i < len(ps) - 1; i += 1) { let f = null; for (let k of t) { if (str(k.pid) == ps[i]) { f = k; } } if (f == null) { return ""; } if (f.st == "paused") { return f.name; } t = f.kids; } return ""; }
fn show_kid(id) { let w = find("id", id); if (w == null) { let k = kid_of(id); let a = area(); w = add_win("sys", "system", k.name, floor(a[2] * 0.86), floor(a[3] * 0.9) - TB, { big: false, mw: 420, mh: 260 }); w.w = max(min(420, a[2]), min(floor(a[2] - 96), 1500)); w.h = max(min(260, a[3]), a[3] - 14); w.x = max(0, a[2] - w.w - 6); w.y = 6; w.id = id; w.wid = "s-" + id; w.pid = k.pid; w.state = k.st; w.lvl = ident.depth + 1; w.seq = seq; seq += 1; resized(w); } activate(w); }
fn on_wm(d) {
  let t = d.t;
  if (t == "in") { on_input(d); return null; }
  if (t == "open") { let o = d.o; let w = add_win("app", o.app, o.title, o.w, o.h, { big: o.big, mw: o.mw, mh: o.mh }); w.wid = d.wid; w.pid = d.pid; w.seq = seq; seq += 1; resized(w); focus_window(w); }
  else if (t == "set") { let w = find("wid", d.wid); if (w != null) { if (d.o.title != null) { w.title = d.o.title; } if (d.o.dirty != null) { w.dirty = d.o.dirty; } if (d.o.closing == false) { w.closing = null; } if (d.o.proj != null) { w.proj = d.o.proj; } } }
  else if (t == "gone") { let w = find("wid", d.wid); if (w != null) { close_win(w); } }
  else if (t == "size") { W = d.w; H = d.h; U.views[0].w = W; U.views[0].h = H; for (let w of Z) { if (w.st == "min") { continue; } if (w.st != "normal") { let r = w.r; let s = w.st; w.st = s; place(w, s); w.r = r; } else { let a = area(); w.w = min(w.w, max(200, a[2])); w.h = min(w.h, max(120, a[3])); w.x = max(60 - w.w, min(w.x, a[2] - min(w.w, 80))); w.y = max(0, min(w.y, a[3] - 40)); if (w.x + w.w > a[2]) { w.x = max(0, a[2] - w.w); } if (w.y + w.h > a[3]) { w.y = max(0, a[3] - w.h); } resized(w); } } wall(); }
  else if (t == "note") { on_note(d); }
  else if (t == "tree") { refresh_kids(); }
  else if (t == "child") { refresh_kids(); if (kid_of(d.id) != null) { let w = find("id", d.id); if (w == null) { show_kid(d.id); } else { w.cw = 0; resized(w); if (focus == w) { tell_focus(w, true); } } } }
  else if (t == "closed") { let w = find("id", d.id); if (w != null) { close_win(w); } refresh_kids(); }
  else if (t == "project") { let old = find("path", d.path); if (old != null) { activate(old); return null; } let a = area(); let w = add_win("proj", "projection", d.title, floor(a[2] * 0.62), floor(a[3] * 0.7), {}); w.path = d.path; w.src = d.from; w.swid = d.wid; w.sapp = d.app; w.wid = "j" + nid; nid += 1; w.lvl = ident.depth + hops(d.path); w.seq = seq; seq += 1; refresh_kids(); resized(w); focus_window(w); on_note({ title: "收到投送", text: d.from + " 的“" + d.title + "”显示在这个桌面", at: sys("clock") }); }
  else if (t == "projfocus") { let w = find("path", d.path); if (w != null) { activate(w); } }
  else if (t == "dispgone") { for (let w of slice(Z)) { if (w.kind == "proj" && (w.path == d.name || (d.prefix != null && starts(w.path, d.prefix)))) { close_win(w); on_note({ title: "投送已结束", text: w.src + " 的“" + w.title + "”已经关闭", at: sys("clock") }); } } }
  else if (t == "remap") { for (let w of slice(Z)) { if (w.kind == "proj" && starts(w.path, d.from)) { w.path = d.to + substr(w.path, len(d.from)); if (sys("hassurf", w.path)) { w.cw = 0; resized(w); } else { close_win(w); on_note({ title: "投送已结束", text: "恢复后的 " + w.src + " 里没有这个窗口", at: sys("clock") }); } } } refresh_kids(); }
  else if (t == "leave") { for (let w of Z) { if (w.kind == "sys" && w.pid + "/" == d.path) { if (w.st == "max") { place(w, "normal"); } focus_window(null); } } }
  else if (t == "cfg") { cfg = d.cfg; A = lv(cfg.accent == null ? ident.depth : cfg.accent); for (let w of Z) { if (w.kind == "app") { sys("wm_send", w.wid, { t: "accent", c: A }); } } wall(); }
  else if (t == "ident") { ident = d.ident; if (d.w != null && (d.w != W || d.h != H)) { on_wm({ t: "size", w: d.w, h: d.h }); } wallkey = ""; wall(); refresh_kids(); for (let w of Z) { if (w.kind == "sys") { let k = null; for (let q of kids) { if (q.pid == w.pid) { k = q; } } if (k != null) { w.id = k.id; w.wid = "s-" + k.id; w.title = k.name; } } } }
  else if (t == "cmd") { if (d.c == "open") { open_path(d.a.path); } else if (d.c == "launch") { launch(d.a.app, d.a.args); } else if (d.c == "showsys") { show_kid(d.a.id); } else if (d.c == "sysmenu") { let w = find("id", d.a.id); if (w != null) { U.ms = d.a.id; sys_action(d.a.act, d.a.id); } } else if (d.c == "restart") { restart_ask(d.a.id); } else if (d.c == "closesys") { let w = find("id", d.a.id); if (w == null) { show_kid(d.a.id); w = find("id", d.a.id); } request_close(w); } }
  U.dirty = true;
}
fn app_msg(m) {
  if (m.data.t == "tick") { sysinfo = sys("info"); let ps = {}; for (let p of sys("procs")) { ps[p.pid] = p.st; } pstates = ps; if (len(kids) > 0) { kids = sys("children"); } for (let w of Z) { if (w.closing != null && time() - w.closing > 2500) { w.closing = null; dialog({ tag: "kill", data: w.wid, bad: true, title: "“" + w.title + "”没有响应", text: "它的进程可能已挂起或正在持续计算。可以结束这个进程，未保存的内容会丢失。", buttons: [{ id: "ok", label: "结束进程", kind: "bad" }, { id: "cancel", label: "继续等待" }] }); } } }
  else { on_wm(m.data); } return true;
}
// 壁纸：分层设色的等高线地图。嵌套的闭合曲线对应嵌套的系统，色相取自所在层级
fn wall() {
  let v = cfg.wallpaper == null ? 0 : cfg.wallpaper; let key = W + "x" + H + "/" + v + "/" + ident.depth; if (key == wallkey) { return null; } wallkey = key; D = [];
  let P = [["#3b2c1e", "#5b3f25", "#7b532c", "#9a6935", "#b58347", "#cda064", "#e0bf8c"], ["#1d3325", "#2a4a34", "#396446", "#4e7f58", "#6b9a6d", "#8fb487", "#b7cda6"], ["#33202f", "#4c2f46", "#69405e", "#875678", "#a37092", "#bd90ab", "#d6b4c5"], ["#3a201a", "#5b2f25", "#7d4131", "#9c5741", "#b77358", "#cd9578", "#e0b9a0"], ["#1c2844", "#293b60", "#38507d", "#4c6898", "#6884b0", "#8ca4c6", "#b5c5da"], ["#143340", "#1d4a5b", "#286476", "#3a7f90", "#5599a7", "#7db4bd", "#acd0d3"]][(ident.depth - 1 + (v >= 2 ? 3 : 0) + 6) % 6];
  rect(0, 0, W, H, P[0]); let pk = [[0.74, 0.34, 0.62, 1.3], [0.2, 0.86, 0.46, 2.9], [0.46, 0.08, 0.34, 4.4]]; if (v % 2 == 1) { pk = [[0.28, 0.4, 0.66, 0.7], [0.86, 0.8, 0.5, 2.1], [0.92, 0.1, 0.3, 5.2]]; }
  let S = max(W, H * 1.3); for (let i = 1; i < 7; i += 1) { for (let q of pk) { let r = S * q[2] * (1 - (i - 1) / 6.4); let pts = []; for (let a = 0; a < 40; a += 1) { let t = a / 40 * 6.28319; let f = 1 + 0.16 * sin(3 * t + q[3] + i * 0.13) + 0.09 * sin(5 * t + q[3] * 2.7 - i * 0.2) + 0.05 * sin(9 * t + i * 0.5); push(pts, round(W * q[0] + cos(t) * r * f)); push(pts, round(H * q[1] + sin(t) * r * f * 0.72)); } poly(pts, P[i], "#ffffff26", 1, true); } }
  let tw2 = "L" + (ident.depth + 1); text(W - 22, H - BAR - 52, tw2, 64, "#ffffff2e", 700, 2); text(W - 24, H - BAR - 16, ident.id, 14, "#ffffff70", 600, 2); sys("gfx", "wall", pack(D)); U.wall = true;
}
fn wm_commit() { U.dirty = false; pass(0, null); U.views[0].rects = U.rects; sys("gfx", "desk", pack(D)); }
fn start() {
  let a = args(); W = a.w; H = a.h; let r = sys("wm"); ident = r.ident; cfg = r.cfg; A = lv(cfg.accent == null ? ident.depth : cfg.accent); U.ident = ident; U.views = [{ w: W, h: H, x: -1, y: -1, on: true }]; U.on = true;
  refresh_kids(); wall(); wm_commit(); let auto = cfg.autorun == null ? ["player"] : cfg.autorun; for (let p of auto) { launch(p, p == "player" ? { path: "/Demo/helicopter-24.scene" } : null); }
  let next = time() + 1000;
  while (true) {
    let ms = sys("recvall", max(1, (len(pops) > 0 || U.toast != null ? min(next, time() + 300) : next) - time()));
    let i = 0; while (i < len(ms)) { let m = ms[i]; if (i + 1 < len(ms) && m.data.t == "in" && m.data.k == "move" && ms[i + 1].data.t == "in" && ms[i + 1].data.k == "move") { i += 1; continue; } if (m.from == 0 || m.data.t == "cmd") { on_wm(m.data); } results(); i += 1; }
    if (time() >= next) { next = time() + 1000; app_msg({ from: -1, data: { t: "tick" } }); results(); U.dirty = true; } if (len(pops) > 0 || U.toast != null) { U.dirty = true; }
    if (U.dirty) { wm_commit(); }
  }
}
