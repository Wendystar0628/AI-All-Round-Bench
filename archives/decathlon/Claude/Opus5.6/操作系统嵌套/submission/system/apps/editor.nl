// 文本与程序编辑器：编辑、保存、编译检查与运行，也用来打开直属子系统的内核源文件和飞控程序。
import "ui";
let L = [""]; let cr = 0; let cc = 0; let ar = 0; let ac = 0; let path = null; let saved = ""; let full = ""; let fulldirty = false; let und = []; let red = []; let pid = 0; let live = false; let outs = []; let outn = 0; let lh = 19; let fs = 13; let cw = 7.8; let goalx = -1; let nextpoll = 0; let after = null; let big = 0; let hov = false; let fq = "";
let KWS = { let: 1, const: 1, fn: 1, function: 1, if: 1, else: 1, while: 1, for: 1, of: 1, return: 1, break: 1, continue: 1, true: 1, false: 1, null: 1, try: 1, catch: 1, throw: 1, import: 1 };
fn body_text() { if (fulldirty) { full = join(L, "\n"); fulldirty = false; } return full; }
fn dirty() { return body_text() != saved; }
fn set_text(t) { t = replace(t, "\r", ""); L = split(t, "\n"); full = t; fulldirty = false; cr = 0; cc = 0; ar = 0; ac = 0; }
fn retitle() { title(path == null ? "未命名" : basename(path), dirty()); }
fn load(p) { try { let t = read(p); set_text(t); saved = body_text(); path = p; und = []; red = []; U.sc["ed"] = { y: 0 }; big = 0; set_field("editor-filename", p); retitle(); } catch (e) { toast(errtext(e), true); } }
fn save() {
  let p = trim(U.fs["editor-filename"].v); if (p == "") { p = path == null ? "" : path; } if (p == "") { dialog({ tag: "saveas", title: "保存为", fields: [{ id: "path", label: "文件路径", v: "/Documents/未命名.nl", stem: true }], buttons: [{ id: "ok", label: "保存", kind: "main" }, { id: "cancel", label: "取消" }] }); return false; }
  if (!starts(p, "/")) { p = "/Documents/" + p; } if (p != path && sys("stat", p) != null) { dialog({ tag: "over", data: p, title: "覆盖已有文件？", text: p, buttons: [{ id: "ok", label: "覆盖", kind: "main" }, { id: "cancel", label: "取消" }] }); return false; } return save_to(p);
}
fn save_to(p) { try { let t = body_text(); write(p, t); saved = t; path = p; set_field("editor-filename", p); toast("已保存 " + p); retitle(); return true; } catch (e) { toast("保存失败：" + errtext(e), true); return false; } }
fn run(check) {
  if (path == null || dirty()) { if (!save()) { after = check ? "check" : "run"; return null; } } if (pid > 0) { try { kill(pid); } catch (e) { } } outs = [[check ? "检查 " + path + " …" : "运行 " + path + " …", 0]]; outn = 0;
  try { pid = spawn(path, null, check ? { check: true } : { name: replace(basename(path), ".nl", ""), app: "program" }); live = true; U.tick = 150; } catch (e) { push(outs, [errtext(e), 1]); }
}
fn poll() { if (!live) { return null; } let r = sys("output", pid, outn); if (r == null) { live = false; U.tick = 0; return null; } outn = r.n; for (let s of r.lines) { push(outs, [s, starts(s, "! ") ? 1 : 2]); } if (len(outs) > 400) { remove(outs, 0, len(outs) - 400); } if (r.st == "done" || r.st == "error") { live = false; U.tick = 0; push(outs, ["进程 " + pid + (r.st == "done" ? " 已结束" + (r.result != null ? "，结果 " + str(r.result) : "") : " 异常") + "，共 " + r.total + " 指令", 0]); } let s = U.sc["out"]; if (s != null) { s.y = 1000000; } }
// ---------- 编辑
fn before() { let a = ar < cr || (ar == cr && ac <= cc); return a ? [ar, ac, cr, cc] : [cr, cc, ar, ac]; }
fn has_sel() { return ar != cr || ac != cc; }
fn sel_text() { let s = before(); if (s[0] == s[2]) { return substr(L[s[0]], s[1], s[3]); } let r = [substr(L[s[0]], s[1])]; for (let i = s[0] + 1; i < s[2]; i += 1) { push(r, L[i]); } push(r, substr(L[s[2]], 0, s[3])); return join(r, "\n"); }
// 用文本 t 替换区间，返回可逆的记录
fn splice(r0, c0, r1, c1, t) {
  let old = ""; if (r0 != r1 || c0 != c1) { let k = [ar, ac, cr, cc]; ar = r0; ac = c0; cr = r1; cc = c1; old = sel_text(); ar = k[0]; ac = k[1]; cr = k[2]; cc = k[3]; }
  let head = substr(L[r0], 0, c0); let tail = substr(L[r1], c1); let ls = split(t, "\n"); let n = len(ls); let er = r0 + n - 1; let ec = n == 1 ? c0 + len(t) : len(ls[n - 1]);
  ls[0] = head + ls[0]; ls[n - 1] = ls[n - 1] + tail; if (n == 1 && r0 == r1) { L[r0] = ls[0]; } else { if (r1 >= r0) { remove(L, r0, r1 - r0 + 1); } if (n > 600) { L = concat(concat(slice(L, 0, r0), ls), slice(L, r0)); } else { for (let i = 0; i < n; i += 1) { insert(L, r0 + i, ls[i]); } } }
  fulldirty = true; big = 0; return { r0: r0, c0: c0, r1: er, c1: ec, old: old, t: t };
}
fn put(t, merge) { let s = before(); let u = splice(s[0], s[1], s[2], s[3], t); let p = len(und) > 0 ? und[len(und) - 1] : null; if (merge && p != null && p.m == true && p.r1 == u.r0 && p.c1 == u.c0 && u.old == "" && t != "\n") { p.t = p.t + t; p.r1 = u.r1; p.c1 = u.c1; } else { u.m = merge; push(und, u); if (len(und) > 300) { remove(und, 0); } } red = []; cr = u.r1; cc = u.c1; ar = cr; ac = cc; goalx = -1; see(); retitle(); }
fn undo_one(a, b) { if (len(a) == 0) { return null; } let u = pop(a); let v = splice(u.r0, u.c0, u.r1, u.c1, u.old); push(b, v); ar = v.r0; ac = v.c0; cr = v.r1; cc = v.c1; see(); retitle(); }
fn xof(s, c) { return cells(substr(s, 0, c)) * cw; }
fn cat(s, x) { let n = len(s); let k = x / cw; if (cells(s) == n) { return max(0, min(n, round(k))); } let acc = 0; for (let i = 0; i < n; i += 1) { let w = code(s, i) >= 11904 ? 2 : 1; if (acc + w / 2 > k) { return i; } acc += w; } return n; }
fn see() { let s = U.sc["ed"]; if (s == null) { return null; } let y = cr * lh; let h = U.eh == null ? 300 : U.eh; if (y < s.y) { s.y = y; } if (y + lh * 2 > s.y + h) { s.y = y + lh * 2 - h; } let x = xof(L[cr], cc); if (U.ex == null) { U.ex = 0; } let w = U.ew == null ? 400 : U.ew; if (x < U.ex) { U.ex = max(0, x - 40); } if (x > U.ex + w - 24) { U.ex = x - w + 60; } }
fn mv(r, c, sh) { cr = max(0, min(len(L) - 1, r)); cc = max(0, min(len(L[cr]), c)); if (!sh) { ar = cr; ac = cc; } see(); }
fn word(s, c, d) { let i = c; if (d < 0) { while (i > 0 && !wc(s, i - 1)) { i -= 1; } while (i > 0 && wc(s, i - 1)) { i -= 1; } return i; } let n = len(s); while (i < n && wc(s, i)) { i += 1; } while (i < n && !wc(s, i)) { i += 1; } return i; }
fn wc(s, i) { let c = code(s, i); return c >= 48 && c < 58 || c >= 65 && c < 91 || c >= 97 && c < 123 || c == 95 || c > 256; }
fn keys_ed() {
  if (E == null || U.foc != "ed" || U.dlg != null || U.pop != null) { return null; } let k = E.k; if (k == "text") { put(E.text, true); E = { k: "used" }; return null; } if (k == "paste") { put(replace(E.text, "\r", ""), false); E = { k: "used" }; return null; } if (k != "key") { return null; }
  let q = E.key; let sh = E.shift; let c = E.ctrl; let used = true;
  if (c && q == "s") { save(); } else if (c && q == "z") { if (sh) { undo_one(red, und); } else { undo_one(und, red); } } else if (c && q == "y") { undo_one(red, und); } else if (c && q == "a") { ar = 0; ac = 0; cr = len(L) - 1; cc = len(L[cr]); } else if (c && (q == "c" || q == "x")) { if (has_sel()) { sys("tell", "clip", sel_text()); if (q == "x") { put("", false); } } } else if (c && q == "f") { find_ask(); } else if (q == "F3") { find_next(); } else if (q == "F5") { run(false); }
  else if (q == "Enter") { let s = L[before()[0]]; let i = 0; while (i < len(s) && i < before()[1] && s[i] == " ") { i += 1; } put("\n" + substr(s, 0, i), false); } else if (q == "Tab") { put("  ", false); }
  else if (q == "Backspace") { if (!has_sel()) { if (cc > 0) { ac = c ? word(L[cr], cc, -1) : cc - 1; ar = cr; } else if (cr > 0) { ar = cr - 1; ac = len(L[ar]); } } if (has_sel()) { put("", false); } } else if (q == "Delete") { if (!has_sel()) { if (cc < len(L[cr])) { ac = cc + 1; ar = cr; } else if (cr < len(L) - 1) { ar = cr + 1; ac = 0; } } if (has_sel()) { put("", false); } }
  else if (q == "ArrowLeft") { if (has_sel() && !sh) { let s = before(); mv(s[0], s[1], false); } else if (c) { mv(cr, word(L[cr], cc, -1), sh); } else if (cc > 0) { mv(cr, cc - 1, sh); } else if (cr > 0) { mv(cr - 1, len(L[cr - 1]), sh); } goalx = -1; } else if (q == "ArrowRight") { if (has_sel() && !sh) { let s = before(); mv(s[2], s[3], false); } else if (c) { mv(cr, word(L[cr], cc, 1), sh); } else if (cc < len(L[cr])) { mv(cr, cc + 1, sh); } else if (cr < len(L) - 1) { mv(cr + 1, 0, sh); } goalx = -1; }
  else if (q == "ArrowUp" || q == "ArrowDown" || q == "PageUp" || q == "PageDown") { let n = q == "ArrowUp" ? -1 : q == "ArrowDown" ? 1 : floor(U.eh / lh) * (q == "PageUp" ? -1 : 1); if (goalx < 0) { goalx = xof(L[cr], cc); } let r = max(0, min(len(L) - 1, cr + n)); mv(r, cat(L[r], goalx), sh); }
  else if (q == "Home") { goalx = -1; if (c) { mv(0, 0, sh); } else { let s = L[cr]; let i = 0; while (i < len(s) && s[i] == " ") { i += 1; } mv(cr, cc == i ? 0 : i, sh); } } else if (q == "End") { goalx = -1; if (c) { mv(len(L) - 1, 1000000, sh); } else { mv(cr, 1000000, sh); } } else { used = false; } if (used) { E = { k: "used" }; }
}
fn find_ask() { dialog({ tag: "find", title: "查找", fields: [{ id: "q", label: "内容", v: has_sel() ? sel_text() : fq }], buttons: [{ id: "ok", label: "查找下一处", kind: "main" }, { id: "cancel", label: "取消" }] }); }
fn find_next() { if (fq == "") { return null; } let n = len(L); for (let i = 0; i <= n; i += 1) { let r = (cr + i) % n; let c = indexof(L[r], fq, i == 0 ? cc : 0); if (c >= 0) { ar = r; ac = c; cr = r; cc = c + len(fq); see(); return true; } } toast("没有找到“" + fq + "”", true); }
// ---------- 着色
fn hl(s, x, y) {
  let n = len(s); if (n == 0) { return null; } let i = 0; let col = 0; let from = 0; let fc = 0; let p = path == null ? "" : path; if (!ends(p, ".nl") && p != "") { mono(x, y, n > 400 ? substr(s, 0, 400) : s, fs, C.ink); return null; } n = min(n, 400);
  while (i < n) { let c = code(s, i); let j = i; let cl = null;
    if (c == 32) { i += 1; col += 1; continue; }
    if (c == 47 && code(s, i + 1) == 47) { j = n; cl = "#7d8b88"; } else if (c == 34 || c == 39) { j = i + 1; while (j < n && code(s, j) != c) { if (code(s, j) == 92) { j += 1; } j += 1; } j = min(n, j + 1); cl = "#2b7a4b"; } else if (c >= 48 && c < 58) { j = i + 1; while (j < n && (code(s, j) >= 48 && code(s, j) < 58 || code(s, j) == 46)) { j += 1; } cl = "#b3511a"; }
    else if (wc(s, i)) { j = i + 1; while (j < n && wc(s, j)) { j += 1; } let w = substr(s, i, j); cl = KWS[w] != null ? "#8a3b7a" : j < n && code(s, j) == 40 ? "#1f5f9c" : C.ink; } else { j = i + 1; while (j < n && !wc(s, j) && code(s, j) != 34 && code(s, j) != 39 && code(s, j) != 47 && code(s, j) != 32) { j += 1; } cl = C.ink2; }
    let t = substr(s, i, j); mono(x + col * cw, y, t, fs, cl); col += cells(t); i = j; }
}
fn app_draw() {
  rect(0, 0, U.w, U.h, "#fdfefc"); rect(0, 0, U.w, 40, C.paper); line(0, 40, U.w, 40, C.line); let kid = path != null && starts(path, "/System/kernels/") ? replace(basename(path), ".nl", "") : null; let x = 6; let wide = U.w > 560;
  let bs = [["editor-new", "newfile", "新建", ""], ["editor-open", "open", "打开…", ""], ["editor-save", "save", "保存 Ctrl+S", wide ? "保存" : ""], ["editor-run", "play", "保存并运行 F5", wide ? "运行" : ""], ["editor-stop", "stop", "结束运行", ""], ["editor-check", "check", "编译检查", ""], ["editor-find", "search", "查找 Ctrl+F", ""]];
  for (let b of bs) { let w = b[3] == "" ? 30 : 64; let dis = b[0] == "editor-stop" && !live; if (button(b[0], x, 5, w, 30, b[3], { kind: "flat", icon: b[1], tip: b[2], dis: dis })) { if (b[0] == "editor-new") { guard_dirty("new"); } else if (b[0] == "editor-open") { guard_dirty("open"); } else if (b[0] == "editor-save") { save(); } else if (b[0] == "editor-run") { run(false); } else if (b[0] == "editor-check") { run(true); } else if (b[0] == "editor-find") { find_ask(); } else { try { kill(pid); } catch (e) { } } } x += w + 2; }
  let kw = kid != null ? 126 : 0; let f = field("editor-filename", x + 4, 5, max(80, U.w - x - 12 - kw), 30, { v: path == null ? "" : path, label: "文件路径", ph: "文件路径，如 /Documents/程序.nl" }); if (f.enter) { U.foc = "ed"; save(); }
  if (kid != null && button("editor-restart-system", U.w - 128, 5, 122, 30, "保存并重启 " + kid, { kind: "main", fs: 12, a: { "data-target-system-id": kid } })) { if (save()) { try { sys("child", kid, "restart"); toast(kid + " 已按新内核重启"); } catch (e) { toast(errtext(e), true); } } }
  let oh = len(outs) > 0 ? min(150, floor(U.h * 0.34)) : 0; let gy = 41; let gw = 20 + len(str(len(L))) * cw; let eh = U.h - gy - 24 - oh; U.eh = eh; U.ew = U.w - gw; let total = len(L) * lh + 60; let off = scroll("ed", 0, gy, U.w, eh, total); if (U.ex == null) { U.ex = 0; } let ex = U.ex;
  rect(0, gy, gw, eh, C.panel); line(gw, gy, gw, gy + eh, C.line2); clip(0, gy, U.w, eh); let r0 = max(0, floor(off / lh)); let r1 = min(len(L), ceil((off + eh) / lh)); let s = before(); let tx = gw + 8 - ex;
  if (E != null && E.k == "down" && E.b == 0 && over(gw, gy, U.w - gw - 12, eh)) { let r = max(0, min(len(L) - 1, floor((U.y - gy - 6 + off) / lh))); U.foc = "ed"; U.act = "ed"; mv(r, cat(L[r], U.x - tx), E.shift); goalx = -1; E = { k: "used" }; }
  if (E != null && U.act == "ed") { if (E.k == "move") { let r = max(0, min(len(L) - 1, floor((U.y - gy - 6 + off) / lh))); cr = r; cc = cat(L[r], U.x - tx); see(); } else if (E.k == "up") { U.act = ""; E = { k: "used" }; } }
  if (E != null && E.k == "dbl" && over(gw, gy, U.w - gw - 12, eh)) { ac = word(L[cr], cc, -1); ar = cr; let e = cc; while (e < len(L[cr]) && wc(L[cr], e)) { e += 1; } cc = e; if (cc < ac) { cc = ac; } E = { k: "used" }; }
  if (E != null && E.k == "down" && E.b == 2 && over(gw, gy, U.w - gw - 12, eh)) { E = { k: "used" }; U.foc = "ed"; menu([{ id: "copy", label: "复制", icon: "copy", dis: !has_sel() }, { id: "cut", label: "剪切", icon: "cut", dis: !has_sel() }, { id: "all", label: "全选", icon: "check" }, { sep: true }, { id: "undo", label: "撤销", icon: "undo", dis: len(und) == 0 }, { id: "redo", label: "重做", icon: "redo", dis: len(red) == 0 }]); }
  if (E != null && E.k == "fill" && over(gw, gy, U.w - gw - 12, eh)) { ar = 0; ac = 0; cr = len(L) - 1; cc = len(L[cr]); put(replace(E.text, "\r", ""), false); U.foc = "ed"; E = { k: "used" }; }
  keys_ed(); if (r1 > len(L)) { r1 = len(L); } s = before(); let on = U.foc == "ed" && U.on;
  for (let r = r0; r < r1; r += 1) { let y = gy + 6 + r * lh - off; if (r == cr && on) { rect(gw + 1, y, U.w, lh, "#17262b09"); } if (has_sel() && r >= s[0] && r <= s[2]) { let a = r == s[0] ? xof(L[r], s[1]) : 0; let b = r == s[2] ? xof(L[r], s[3]) : xof(L[r], 1000000) + cw; rect(tx + a, y, b - a, lh, A + "40"); } }
  clip(gw + 1, gy, U.w - gw - 1, eh); for (let r = r0; r < r1; r += 1) { hl(L[r], tx, gy + 6 + r * lh - off + lh / 2); } if (on) { rect(tx + xof(L[min(cr, len(L) - 1)], cc), gy + 7 + cr * lh - off, 2, lh - 2, C.ink); } unclip(); unclip();
  rect(0, gy, gw, eh, C.panel); line(gw, gy, gw, gy + eh, C.line2); clip(0, gy, gw, eh); for (let r = r0; r < r1; r += 1) { let t = str(r + 1); mono(gw - 10 - len(t) * cw, gy + 6 + r * lh - off + lh / 2, t, fs, r == cr ? C.ink : "#9aa7a3"); } unclip(); scrollbar("ed", 0, gy, U.w, eh, total); mark(gw, gy, U.w - gw - 12, eh, "editor-text", "textbox", "文本内容", { cur: "text" }, body_text());
  if (oh > 0) { let y = U.h - 24 - oh; rect(0, y, U.w, oh, C.dark); let rows = []; for (let o of outs) { for (let w of (cells(o[0]) * 7.2 > U.w - 30 ? cut(o[0], floor((U.w - 30) / 7.2)) : [o[0]])) { push(rows, [w, o[1]]); } } let th = len(rows) * 18 + 12; let of2 = scroll("out", 0, y, U.w, oh, th); clip(0, y, U.w, oh); for (let i = max(0, floor(of2 / 18) - 1); i < min(len(rows), ceil((of2 + oh) / 18)); i += 1) { mono(12, y + 15 + i * 18 - of2, rows[i][0], 12, rows[i][1] == 1 ? "#f0a090" : rows[i][1] == 0 ? "#8fa59f" : "#d8e5e0"); } unclip(); scrollbar("out", 0, y, U.w, oh, th); let tail = []; for (let i = max(0, len(outs) - 30); i < len(outs); i += 1) { push(tail, outs[i][0]); } mark(0, y, U.w, oh, "editor-output", "status", join(tail, "\n"), null, live ? "running" : "idle"); if (button("editor-output-close", U.w - 40, y + 4, 24, 22, "", { kind: "flat", icon: "close", is: 12 })) { outs = []; } }
  rect(0, U.h - 24, U.w, 24, C.paper); line(0, U.h - 24, U.w, U.h - 24, C.line); text(12, U.h - 12, "第 " + (cr + 1) + " 行，第 " + (cc + 1) + " 列", 12, C.ink2); let st = dirty() ? "有未保存的修改" : path == null ? "新文件" : "已保存"; text(150, U.h - 12, st, 12, dirty() ? C.warn : C.ink3); text(U.w - 14, U.h - 12, len(L) + " 行", 12, C.ink3, 400, 2); mark(140, U.h - 24, 140, 24, "editor-status", "status", st, null, null);
  results();
}
fn cut(s, n) { let r = []; let i = 0; while (i < len(s)) { let j = i; let c = 0; while (j < len(s) && c < n) { c += code(s, j) >= 11904 ? 2 : 1; j += 1; } push(r, substr(s, i, j)); i = j; } return r; }
fn guard_dirty(what) { if (dirty()) { after = what; dialog({ tag: "keep", title: "保存修改？", text: (path == null ? "未命名文件" : path) + " 有未保存的修改。", buttons: [{ id: "ok", label: "保存", kind: "main" }, { id: "drop", label: "不保存" }, { id: "cancel", label: "取消" }] }); return null; } go_after(what); }
fn go_after(w) { after = null; if (w == "new") { set_text(""); saved = ""; path = null; und = []; red = []; set_field("editor-filename", ""); U.foc = "ed"; retitle(); } else if (w == "open") { dialog({ tag: "open", title: "打开文件", fields: [{ id: "path", label: "文件路径", v: path == null ? "/Demo/" : path }], buttons: [{ id: "ok", label: "打开", kind: "main" }, { id: "cancel", label: "取消" }] }); } else if (w == "close") { exit(); } else if (w == "run") { run(false); } else if (w == "check") { run(true); } }
fn results() {
  let m = picked(); if (m == "copy" || m == "cut") { sys("tell", "clip", sel_text()); if (m == "cut") { put("", false); } } else if (m == "all") { ar = 0; ac = 0; cr = len(L) - 1; cc = len(L[cr]); } else if (m == "undo") { undo_one(und, red); } else if (m == "redo") { undo_one(red, und); }
  let r = answer("saveas"); if (r != null) { if (r.btn == "ok" && trim(r.v.path) != "") { set_field("editor-filename", trim(r.v.path)); if (save() && after != null) { go_after(after); } } else { after = null; } }
  r = answer("over"); if (r != null) { if (r.btn == "ok") { if (save_to(r.data) && after != null) { go_after(after); } } else { after = null; } }
  r = answer("keep"); if (r != null) { let w = after; if (r.btn == "ok") { if (save()) { go_after(w); } } else if (r.btn == "drop") { go_after(w); } else { after = null; } }
  r = answer("open"); if (r != null && r.btn == "ok") { load(trim(r.v.path)); U.foc = "ed"; } r = answer("find"); if (r != null && r.btn == "ok") { fq = r.v.q; U.foc = "ed"; find_next(); }
}
fn app_msg(m) {
  let t = m.data.t; if (t == "tick") { poll(); } if (t == "close" && dirty()) { guard_dirty("close"); return true; }
  if (t == "drag" && m.data.phase == "drop" && len(m.data.items) > 0) { if (dirty()) { toast("先保存当前文件", true); } else { set_text(m.data.items[0].data); path = null; saved = ""; set_field("editor-filename", "/Documents/" + m.data.items[0].name); retitle(); } } return false;
}
fn start() { let a = args(); ui_open("程序编辑器", "editor", 720, 500, { mw: 380, mh: 240 }); set_field("editor-filename", ""); U.foc = "ed"; if (a != null && a.path != null) { load(a.path); } else { retitle(); } ui_loop(); }
