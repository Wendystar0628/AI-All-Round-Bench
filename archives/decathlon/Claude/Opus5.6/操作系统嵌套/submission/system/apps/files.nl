// 文件管理器。排序规则在 order_items()，操作规则在 do_* 函数里，改写并重新打开后生效。
import "ui";
let cwd = "/Documents"; let items = []; let sel = {}; let last = -1; let hist = []; let skey = "name"; let sdir = 1; let press = null; let dropdir = null; let cutset = {};
let NAV = [["/Documents", "文档", "doc"], ["/Downloads", "下载", "import"], ["/Demo", "示例", "star"], ["/", "根目录", "folder"], ["/System", "系统", "chip"], ["/Trash", "回收站", "trash"]];
let CLIP = "/System/clip.json";
// 文件夹在前，再按所选列排序
fn order_items(l) {
  let ds = []; let fs = []; for (let e of l) { e.ext = ext(e.name); push(e.dir ? ds : fs, e); }
  sortby(ds, "name", sdir < 0 && skey == "name"); sortby(fs, skey, sdir < 0); return concat(ds, fs);
}
fn load() { try { items = order_items(sys("list", cwd)); } catch (e) { if (cwd != "/") { cwd = dirname(cwd); load(); } return null; } let s = {}; for (let e of items) { if (sel[e.path] == true) { s[e.path] = true; } } sel = s; title(cwd == "/Trash" ? "回收站" : cwd == "/" ? "根目录" : basename(cwd), false); U.dirty = true; }
fn go(d, back) { let s = sys("stat", d); if (s == null) { toast("文件夹不存在：" + d, true); set_field("files-path", cwd); return null; } if (!s.dir) { set_field("files-path", cwd); sys("wm_cmd", "open", { path: s.path }); return null; } if (back != true && s.path != cwd) { push(hist, cwd); } cwd = s.path; sel = {}; last = -1; U.sc["list"] = { y: 0 }; set_field("files-path", cwd); load(); }
fn picked_items() { let r = []; for (let e of items) { if (sel[e.path] == true) { push(r, e); } } return r; }
fn tryit(f) { try { f(); } catch (e) { toast(errtext(e), true); } load(); }
fn free_name(d, n) { let i = lastindexof(n, "."); let st = i > 0 ? substr(n, 0, i) : n; let ex = i > 0 ? substr(n, i) : ""; let t = joinpath(d, n); let k = 2; while (sys("stat", t) != null) { t = joinpath(d, st + " (" + k + ")" + ex); k += 1; } return t; }
fn do_open() { for (let e of picked_items()) { if (e.dir) { go(e.path); return null; } if (cwd == "/Trash") { toast("先恢复到原位置，再打开", true); return null; } sys("wm_cmd", "open", { path: e.path }); return null; } }
fn do_copy(cut) { let l = []; for (let e of picked_items()) { push(l, e.path); } if (len(l) == 0) { return null; } write(CLIP, json({ items: l, cut: cut })); cutset = {}; if (cut) { for (let p of l) { cutset[p] = true; } } toast((cut ? "已剪切 " : "已复制 ") + len(l) + " 项"); }
fn clip_now() { let s = sys("stat", CLIP); return s == null ? null : parse(read(CLIP)); }
fn do_paste() { let c = clip_now(); if (c == null) { return null; } for (let f of c.items) { let t = joinpath(cwd, basename(f)); if (c.cut) { if (dirname(f) != cwd) { if (sys("stat", t) != null) { throw "已有同名项目：" + t; } sys("move", f, t); } } else { sys("copy", f, free_name(cwd, basename(f))); } } if (c.cut) { sys("remove", CLIP); cutset = {}; } toast("已粘贴 " + len(c.items) + " 项"); }
fn do_trash() { let l = picked_items(); if (len(l) == 0) { return null; } if (cwd == "/Trash") { dialog({ tag: "purge", bad: true, title: "永久删除 " + len(l) + " 项？", text: "删除后不能恢复。", buttons: [{ id: "ok", label: "永久删除", kind: "bad" }, { id: "cancel", label: "取消" }] }); return null; } for (let e of l) { sys("trash", e.path); } toast("已移到回收站"); }
fn do_restore() { for (let e of picked_items()) { let t = sys("restore", e.path); toast("已恢复到 " + t); } }
fn do_rename() { let l = picked_items(); if (len(l) != 1) { return null; } dialog({ tag: "rename", data: l[0].path, title: "重命名", fields: [{ id: "name", label: "新名称", v: l[0].name, stem: !l[0].dir }], buttons: [{ id: "ok", label: "重命名", kind: "main" }, { id: "cancel", label: "取消" }] }); }
fn ask_new(d) { dialog({ tag: d ? "mkdir" : "mkfile", title: d ? "新建文件夹" : "新建文件", fields: [{ id: "name", label: "名称", v: d ? "新建文件夹" : "新建文本.txt", stem: !d }], buttons: [{ id: "ok", label: "创建", kind: "main" }, { id: "cancel", label: "取消" }] }); }
fn valid(n) { n = trim(n); if (n == "" || n == "." || n == ".." || indexof(n, "/") >= 0) { throw "名称不能为空，也不能包含斜杠"; } return n; }
fn do_export() { for (let e of picked_items()) { if (!e.dir) { let r = sys("ask", "export", { name: e.name, data: read(e.path) }); if (r != false) { toast("已保存到本机"); } } } }
fn do_import() { let f = sys("ask", "import", null); if (f != null) { receive(cwd, [f], false); } }
fn receive(d, l, force) {
  let dup = []; for (let f of l) { if (sys("stat", joinpath(d, f.name)) != null) { push(dup, f.name); } }
  if (len(dup) > 0 && !force) { dialog({ tag: "over", data: { d: d, l: l }, title: "覆盖同名文件？", text: U.ident.name + ":" + d + " 中已有 " + join(dup, "、") + "。", buttons: [{ id: "ok", label: "覆盖", kind: "main" }, { id: "cancel", label: "取消" }] }); return null; }
  for (let f of l) { write(joinpath(d, f.name), f.data); } let s = {}; for (let f of l) { s[joinpath(d, f.name)] = true; } sel = s; toast("已放入 " + d + "（" + len(l) + " 个文件）");
}
fn menu_for(e) {
  if (cwd == "/Trash") { menu([{ id: "restore", label: "恢复到原位置", icon: "undo" }, { id: "trash", label: "永久删除", icon: "trash", bad: true }]); return null; }
  if (e == null) { menu([{ id: "newfile", label: "新建文件", icon: "newfile" }, { id: "newdir", label: "新建文件夹", icon: "newfolder" }, { sep: true }, { id: "paste", label: "粘贴", icon: "paste", dis: clip_now() == null }, { id: "import", label: "从本机导入…", icon: "import" }, { id: "refresh", label: "刷新", icon: "refresh" }]); return null; }
  menu([{ id: "open", label: "打开", icon: "open" }, { id: "edit", label: "用编辑器打开", icon: "code", dis: e.dir }, { sep: true }, { id: "copy", label: "复制", icon: "copy" }, { id: "cut", label: "剪切", icon: "cut" }, { id: "paste", label: "粘贴", icon: "paste", dis: clip_now() == null }, { id: "rename", label: "重命名", icon: "rename" }, { id: "trash", label: "删除", icon: "trash", bad: true }, { sep: true }, { id: "export", label: "保存到本机…", icon: "export", dis: e.dir }]);
}
fn act(m) {
  if (m == "open") { tryit(do_open); } else if (m == "copy") { do_copy(false); } else if (m == "cut") { do_copy(true); } else if (m == "paste") { tryit(do_paste); } else if (m == "rename") { do_rename(); } else if (m == "trash") { tryit(do_trash); } else if (m == "restore") { tryit(do_restore); }
  else if (m == "newfile") { ask_new(false); } else if (m == "newdir") { ask_new(true); } else if (m == "import") { tryit(do_import); } else if (m == "export") { tryit(do_export); } else if (m == "refresh") { load(); } else if (m == "edit") { for (let e of picked_items()) { spawn("/System/apps/editor.nl", { path: e.path }, { name: "程序编辑器", app: "editor" }); } }
}
let PIN = null;
fn app_draw() {
  rect(0, 0, U.w, U.h, C.white); rect(0, 0, U.w, 40, C.paper); line(0, 40, U.w, 40, C.line); let n = len(picked_items()); let tr = cwd == "/Trash"; let x = 6;
  let tb = [["files-back", "back", "后退", len(hist) == 0], ["files-up", "up", "上一级", cwd == "/"]]; for (let b of tb) { if (button(b[0], x, 5, 30, 30, "", { kind: "flat", icon: b[1], tip: b[2], dis: b[3] })) { if (b[0] == "files-back") { go(pop(hist), true); } else { go(dirname(cwd)); } } x += 31; }
  let ops = tr ? [["files-restore", "undo", "恢复到原位置", n == 0, "restore"], ["files-delete", "trash", "永久删除", n == 0, "trash"]] : [["files-new-file", "newfile", "新建文件", false, "newfile"], ["files-new-folder", "newfolder", "新建文件夹", false, "newdir"], ["files-open", "open", "打开", n == 0, "open"], ["files-copy", "copy", "复制", n == 0, "copy"], ["files-cut", "cut", "剪切", n == 0, "cut"], ["files-paste", "paste", "粘贴", false, "paste"], ["files-rename", "rename", "重命名", n != 1, "rename"], ["files-delete", "trash", "删除", n == 0, "trash"], ["files-import", "import", "从本机导入", false, "import"], ["files-export", "export", "保存到本机", n == 0, "export"]];
  let rw = len(ops) * 30 + 6; let f = field("files-path", x + 4, 5, max(90, U.w - x - rw - 12), 30, { v: cwd, label: "路径" }); if (f.enter) { U.foc = ""; go(f.v); }
  x = U.w - rw; for (let b of ops) { if (button(b[0], x, 5, 29, 30, "", { kind: "flat", icon: b[1], tip: b[2], dis: b[3] })) { act(b[4]); } x += 30; }
  let nw = U.w > 520 ? 138 : 0; if (nw > 0) { rect(0, 41, nw, U.h - 41, C.panel); line(nw, 41, nw, U.h, C.line); let y = 49; for (let q of NAV) { let on = cwd == q[0]; let id = "nav" + q[0]; let z = zone(id, 5, y, nw - 10, 30); let dr = U.drop != null && inr(5, y, nw - 10, 30); if (on) { rect(5, y, nw - 10, 30, A + "26", 5); } else if (z > 0) { rect(5, y, nw - 10, 30, C.hover, 5); } if (dr) { frame(5, y, nw - 10, 30, A, 5, 2); dropdir = q[0]; } icon(q[2], 21, y + 15, 16, on ? A : C.ink2); text(37, y + 15, q[1], 13, C.ink, on ? 600 : 400); mark(5, y, nw - 10, 30, "files-nav", "button", q[1], { "data-file-path": q[0] }, on ? "on" : null); if (clicked(id, 5, y, nw - 10, 30)) { go(q[0]); } y += 32; } }
  // 列表
  let lx = nw + 1; let lw = U.w - lx; let ly = 41; let lh = U.h - ly - 24; let cols = lw > 420; let sw = 78; let tw3 = cols ? 84 : 0; let hd = [["name", "名称", lx + 12, 90], ["ext", "类型", U.w - sw - tw3 - 14, tw3], ["size", "大小", U.w - sw, sw - 14]];
  for (let i = 0; i < 3; i += 1) { let c = hd[i]; if (i == 1 && !cols) { continue; } if (i == 2) { text(U.w - 16, ly + 13, c[1] + (skey == c[0] ? (sdir > 0 ? " ↑" : " ↓") : ""), 12, C.ink3, 600, 2); } else { text(c[2], ly + 13, c[1] + (skey == c[0] ? (sdir > 0 ? " ↑" : " ↓") : ""), 12, C.ink3, 600); } if (clicked("col" + c[0], c[2], ly, c[3], 26)) { sdir = skey == c[0] ? -sdir : 1; skey = c[0]; load(); } } line(lx, ly + 26, U.w, ly + 26, C.line2);
  ly += 27; lh -= 27; let rh = 30; let total = len(items) * rh + 30; let off = scroll("list", lx, ly, lw, lh, total); clip(lx, ly, lw, lh); mark(lx, ly, lw, lh, "files-list", "listbox", "文件列表", { "data-file-path": cwd }, null); if (U.drop != null) { let inl = inr(lx, ly, lw, lh); if (inl) { dropdir = cwd; } }
  for (let i = max(0, floor(off / rh)); i < min(len(items), ceil((off + lh) / rh)); i += 1) { let e = items[i]; let y = ly + i * rh - off; let id = "it" + e.path; let s = sel[e.path] == true; let z = zone(id, lx, y, lw - 10, rh); if (s) { rect(lx, y, lw, rh - 1, A + "2b"); } else if (z > 0) { rect(lx, y, lw, rh - 1, "#f1f6f3"); }
    if (U.drop != null && e.dir && inr(lx, max(y, ly), lw, rh)) { frame(lx + 2, y, lw - 14, rh, A, 4, 2); dropdir = e.path; } icon(file_icon(e), lx + 21, y + 15, 19, C.ink2); text(lx + 38, y + 15, e.name, 13, cutset[e.path] == true ? C.ink3 : C.ink, 400, 0, U.w - sw - tw3 - lx - 56); if (cols) { text(U.w - sw - tw3 - 14, y + 15, kind_of(e), 12, C.ink3, 400, 0, tw3); } text(U.w - 16, y + 15, e.dir ? e.size + " 项" : sizetext(e.size), 12, C.ink3, 400, 2); line(lx + 8, y + rh - 1, U.w - 12, y + rh - 1, "#f1f5f2"); mark(lx, y, lw - 10, rh, "files-item", "option", e.name, { "data-file-path": e.path }, s ? "selected" : null);
    if (E != null && E.k == "down" && over(lx, y, lw - 10, rh)) { let b = E.b; if (E.ctrl) { if (s) { del(sel, e.path); } else { sel[e.path] = true; } last = i; } else if (E.shift && last >= 0) { sel = {}; for (let k = min(i, last); k <= max(i, last); k += 1) { sel[items[k].path] = true; } } else { if (!s) { sel = {}; sel[e.path] = true; } else if (b == 0) { U.single = e.path; } last = i; } E = { k: "used" }; U.foc = ""; if (b == 2) { menu_for(e); } else { U.act = id; press = [U.x, U.y]; } }
    if (E != null && U.act == id && E.k == "move" && press != null && abs(U.x - press[0]) + abs(U.y - press[1]) > 7) { press = null; U.act = ""; U.single = null; start_drag(); }
    if (E != null && E.k == "up" && U.act == id) { U.act = ""; press = null; if (U.single == e.path) { sel = {}; sel[e.path] = true; } U.single = null; E = { k: "used" }; }
    if (dblclicked(lx, y, lw - 10, rh)) { sel = {}; sel[e.path] = true; tryit(do_open); break; } }
  if (len(items) == 0) { icon(tr ? "trash" : "folder", lx + lw / 2, ly + 70, 34, C.ink3); text(lx + lw / 2, ly + 106, tr ? "回收站是空的" : "这个文件夹是空的", 13, C.ink3, 400, 1); }
  if (U.drop != null && dropdir == cwd && inr(lx, ly, lw, lh)) { frame(lx + 1, ly + 1, lw - 2, lh - 2, A, 4, 2); }
  if (E != null && E.k == "down" && over(lx, ly, lw - 12, lh)) { let b = E.b; E = { k: "used" }; sel = {}; U.foc = ""; if (b == 2) { menu_for(null); } } unclip(); scrollbar("list", lx, ly, lw, lh, total);
  rect(lx, U.h - 24, lw, 24, C.paper); line(lx, U.h - 24, U.w, U.h - 24, C.line); let sz = 0; for (let e of picked_items()) { sz += e.dir ? 0 : e.size; } let ft = len(items) + " 项" + (n > 0 ? "，已选 " + n + " 项，" + sizetext(sz) : ""); if (U.drop != null && dropdir != null) { ft = "放入 " + U.ident.name + ":" + dropdir; } text(lx + 12, U.h - 12, ft, 12, U.drop != null ? A : C.ink2, U.drop != null ? 600 : 400); mark(lx, U.h - 24, lw, 24, "files-status", "status", ft, null, null);
  keys_in(); results();
}
fn kind_of(e) { if (e.dir) { return "文件夹"; } let x = ext(e.name); let m = { nl: "NL 程序", scene: "三维场景", flight: "排演记录", sheet: "工作簿", snap: "系统快照", img: "程序映像", dep: "映像依赖", json: "配置", md: "说明文档", txt: "文本" }; return m[x] == null ? "文件" : m[x]; }
fn start_drag() { let l = []; for (let e of picked_items()) { if (e.dir) { toast("跨系统传递只支持文件", true); return null; } push(l, { name: e.name, data: read(e.path) }); } if (len(l) > 0) { sys("tell", "drag", { items: l }); } }
fn keys_in() {
  if (E == null || E.k != "key" || U.foc != "" || U.dlg != null || U.pop != null) { return null; } let k = E.key; let c = E.ctrl; let n = len(items); let used = true;
  if (k == "Enter") { tryit(do_open); } else if (k == "Delete") { tryit(do_trash); } else if (k == "F2") { do_rename(); } else if (k == "Backspace") { go(dirname(cwd)); } else if (c && k == "c") { do_copy(false); } else if (c && k == "x") { do_copy(true); } else if (c && k == "a") { for (let e of items) { sel[e.path] = true; } }
  else if ((k == "ArrowDown" || k == "ArrowUp") && n > 0) { last = max(0, min(n - 1, last + (k == "ArrowDown" ? 1 : -1))); sel = {}; sel[items[last].path] = true; let s = U.sc["list"]; let vh = U.h - 92; if (last * 30 < s.y) { s.y = last * 30; } if (last * 30 + 30 > s.y + vh) { s.y = last * 30 + 30 - vh; } } else { used = false; } if (used) { E = { k: "used" }; }
}
fn results() {
  let m = picked(); if (m != null) { act(m); }
  let r = answer("mkfile"); if (r != null && r.btn == "ok") { PIN = r; tryit(fin_new); } r = answer("mkdir"); if (r != null && r.btn == "ok") { PIN = r; tryit(fin_new); }
  r = answer("rename"); if (r != null && r.btn == "ok") { PIN = r; tryit(fin_rename); } r = answer("over"); if (r != null && r.btn == "ok") { PIN = r; tryit(fin_over); } r = answer("purge"); if (r != null && r.btn == "ok") { tryit(fin_purge); }
}
fn fin_new() { let p = joinpath(cwd, valid(PIN.v.name)); if (sys("stat", p) != null) { throw "已有同名项目：" + basename(p); } if (PIN.tag == "mkdir") { sys("mkdir", p); } else { write(p, ""); } sel = {}; sel[p] = true; }
fn fin_rename() { let t = joinpath(cwd, valid(PIN.v.name)); if (t != PIN.data) { sys("move", PIN.data, t); } sel = {}; sel[t] = true; }
fn fin_over() { receive(PIN.data.d, PIN.data.l, true); } fn fin_purge() { for (let e of picked_items()) { sys("remove", e.path); } }
fn fin_drop() { receive(PIN.d, PIN.l, false); }
fn app_msg(m) {
  let d = m.data; if (d.t == "fs") { if (d.dir == cwd) { load(); } }
  if (d.t == "drag") { if (d.phase == "drop") { app_probe(); PIN = { d: dropdir == null ? cwd : dropdir, l: d.items }; tryit(fin_drop); } dropdir = null; }
  if (d.t == "restored") { load(); } return false;
}
fn app_probe() { let keep = D; dropdir = null; pass(0, null); D = keep; }
fn start() { let a = args(); if (a != null && a.dir != null) { cwd = a.dir; } sys("watch"); ui_open("文件管理器", "files", 700, 430, { mw: 380, mh: 220 }); set_field("files-path", cwd); load(); ui_loop(); }
