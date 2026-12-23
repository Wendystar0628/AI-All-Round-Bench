// 界面库：即时模式。每次事件或刷新都重新执行应用的 app_draw()，把二维图形写进显示列表 D 后提交。
// 使用它的程序要定义 app_draw() 与 app_msg(m)，并在 start() 里调用 ui_main(标题, 应用标识, 宽, 高, 选项)。
import "std";
let D = [];                     // 显示列表
let E = null;                   // 当前正在处理的输入事件；绘制遍为 null
let C = { ink: "#17262b", ink2: "#4b5d62", ink3: "#82908f", line: "#cfd8d3", line2: "#e3e9e5", paper: "#fbfcfa", panel: "#f0f4f0", hover: "#e3ebe6", press: "#d5e0d9", white: "#ffffff", bad: "#b8372a", ok: "#2b7a4b", warn: "#a8690f", dark: "#14232a" };
let LV = ["#1b7488", "#bd6417", "#3b7d4d", "#87477f", "#b0402e", "#3f5e9a"];  // 层级色：水蓝、赭石、林绿、梅紫、砖红、靛
let A = "#bd6417";              // 本系统强调色
let U = { w: 0, h: 0, x: -1, y: -1, v: 0, hot: "", act: "", foc: "", fs: {}, sc: {}, rects: [], anchors: {}, pop: null, dlg: null, pick: "", res: null, block: 0, layer: 0, toast: null, on: true, tick: 0, views: [], wid: 0, clip: null, ident: null, quit: false, dirty: true, drag: null, drop: null, mods: null };

// ---------- 绘制 ----------
fn rect(x, y, w, h, c, r) { push(D, "R"); push(D, x); push(D, y); push(D, w); push(D, h); push(D, c); push(D, r == null ? 0 : r); }
fn frame(x, y, w, h, c, r, lw) { push(D, "B"); push(D, x); push(D, y); push(D, w); push(D, h); push(D, c); push(D, r == null ? 0 : r); push(D, lw == null ? 1 : lw); }
fn text(x, y, s, size, c, wt, al, mw) { push(D, "T"); push(D, x); push(D, y); push(D, s); push(D, size); push(D, c); push(D, wt == null ? 400 : wt); push(D, al == null ? 0 : al); push(D, mw == null ? 0 : mw); }
fn mono(x, y, s, size, c, wt) { push(D, "M"); push(D, x); push(D, y); push(D, s); push(D, size); push(D, c); push(D, wt == null ? 400 : wt); }
fn line(x1, y1, x2, y2, c, lw) { push(D, "L"); push(D, x1); push(D, y1); push(D, x2); push(D, y2); push(D, c); push(D, lw == null ? 1 : lw); }
fn poly(pts, fillc, strokec, lw, closed) { push(D, "P"); push(D, pts); push(D, fillc); push(D, strokec); push(D, lw == null ? 1 : lw); push(D, closed == true); }
fn circle(x, y, r, fillc, strokec, lw) { push(D, "C"); push(D, x); push(D, y); push(D, r); push(D, fillc); push(D, strokec); push(D, lw == null ? 1 : lw); }
fn icon(n, x, y, size, c) { push(D, "I"); push(D, n); push(D, x); push(D, y); push(D, size); push(D, c); }
fn shadow(x, y, w, h, r, a) { push(D, "H"); push(D, x); push(D, y); push(D, w); push(D, h); push(D, r); push(D, a); }
fn surface(n, x, y, w, h, r) { push(D, "S"); push(D, n); push(D, x); push(D, y); push(D, w); push(D, h); push(D, r == null ? 0 : r); }
fn view3d(f, res, x, y, w, h) { push(D, "V"); push(D, f); push(D, res); push(D, x); push(D, y); push(D, w); push(D, h); }
fn clip(x, y, w, h) { push(D, "["); push(D, x); push(D, y); push(D, w); push(D, h); U.clip = [x, y, w, h]; }
fn unclip() { push(D, "]"); U.clip = null; }
// 语义标记：显示设备据此生成带 data-testid 的可访问元素，不参与命中判断
fn mark(x, y, w, h, id, role, label, attrs, val) { push(D, "#"); push(D, x); push(D, y); push(D, w); push(D, h); push(D, id); push(D, role); push(D, label); push(D, attrs); push(D, val); }
fn info(kind, o) { push(D, "i"); push(D, kind); push(D, o); }

// ---------- 命中 ----------
fn inr(x, y, w, h) { return U.x >= x && U.y >= y && U.x < x + w && U.y < y + h; }
fn over(x, y, w, h) { // 指针是否落在这个区域（被弹出层挡住或被裁掉时不算）
  if (U.layer < U.block || !U.live) { return false; } if (!inr(x, y, w, h)) { return false; }
  let c = U.clip; return c == null || inr(c[0], c[1], c[2], c[3]);
}
fn zone(id, x, y, w, h) { // 登记可交互区域，返回 0 无 1 悬停 2 按下
  let c = U.clip; if (c != null && (y > c[1] + c[3] || y + h < c[1] || x > c[0] + c[2] || x + w < c[0])) { return 0; }
  push(U.rects, [x, y, w, h, id, U.layer, c]); if (U.act == id) { return 2; } return U.hot == id && U.act == "" ? 1 : 0;
}
fn pressed(id, x, y, w, h) { if (E != null && E.k == "down" && E.b == 0 && over(x, y, w, h)) { U.act = id; E = { k: "used" }; return true; } return false; }
fn clicked(id, x, y, w, h) {
  if (E == null) { return false; } if (E.k == "down" && E.b == 0 && over(x, y, w, h)) { U.act = id; E = { k: "used" }; return false; }
  if (E.k == "up" && U.act == id) { U.act = ""; let o = over(x, y, w, h); E = { k: "used" }; return o; } return false;
}
fn rclicked(x, y, w, h) { if (E != null && E.k == "down" && E.b == 2 && over(x, y, w, h)) { E = { k: "used" }; return true; } return false; }
fn dblclicked(x, y, w, h) { if (E != null && E.k == "dbl" && over(x, y, w, h)) { E = { k: "used" }; return true; } return false; }
fn keyhit(k, ctrl) { if (E != null && E.k == "key" && E.key == k && E.ctrl == (ctrl == true) && U.pop == null && U.dlg == null) { E = { k: "used" }; return true; } return false; }

// ---------- 控件 ----------
fn button(id, x, y, w, h, label, o) {
  if (o == null) { o = {}; } let dis = o.dis == true; let key = o.key != null ? o.key : id; let z = dis ? 0 : zone(key, x, y, w, h); let kind = o.kind;
  if (kind == "main") { rect(x, y, w, h, dis ? "#aab5b1" : A, 5); if (z > 0) { rect(x, y, w, h, z == 2 ? "#00000030" : "#ffffff24", 5); } }
  else if (kind == "bad") { rect(x, y, w, h, z == 2 ? "#97291e" : C.bad, 5); if (z == 1) { rect(x, y, w, h, "#ffffff24", 5); } }
  else if (kind == "flat") { if (o.on == true) { rect(x, y, w, h, A + "26", 5); } if (z > 0) { rect(x, y, w, h, z == 2 ? C.press : C.hover, 5); } }
  else { rect(x, y, w, h, z == 2 ? C.press : z == 1 ? C.white : C.paper, 5); frame(x, y, w, h, o.on == true ? A : C.line, 5); }
  let fg = kind == "main" || kind == "bad" ? "#ffffff" : dis ? "#a9b4b0" : o.on == true ? A : C.ink; let cx = x + w / 2;
  if (o.icon != null) { if (label == "") { icon(o.icon, cx, y + h / 2, o.is == null ? 16 : o.is, fg); } else { let t = tw(label, 13, 500); let sx = cx - (t + 20) / 2; icon(o.icon, sx + 8, y + h / 2, 15, fg); text(sx + 20, y + h / 2, label, 13, fg, 500); } }
  else { text(cx, y + h / 2, label, o.fs == null ? 13 : o.fs, fg, 500, 1, w - 8); }
  if (id != "") { mark(x, y, w, h, o.tid == null ? id : o.tid, "button", o.tip != null ? o.tip : label, o.a, dis ? "disabled" : o.on == true ? "on" : null); }
  if (o.tip != null && z == 1) { tip(x, y, w, h, o.tip); }
  return !dis && clicked(key, x, y, w, h);
}
fn tip(x, y, w, h, s) { U.tip = [x + w / 2, y + h + 6, s]; }
fn check(id, x, y, label, on, o) {
  let w = 24 + tw(label, 13, 400); let z = zone(id, x, y, w, 22); rect(x, y + 3, 16, 16, on ? A : C.white, 4); if (!on) { frame(x, y + 3, 16, 16, z > 0 ? A : C.ink3, 4); } else { icon("check", x + 8, y + 11, 13, "#ffffff"); }
  text(x + 23, y + 11, label, 13, C.ink); mark(x, y, w, 22, id, "checkbox", label, o, on ? "on" : "off"); return clicked(id, x, y, w, 22);
}
fn slider(id, x, y, w, v, lo, hi, o) { // 返回新值或 null
  if (o == null) { o = {}; } let h = 22; let z = zone(id, x - 6, y, w + 12, h); let f = hi > lo ? (v - lo) / (hi - lo) : 0; f = max(0, min(1, f)); let r = null;
  rect(x, y + 9, w, 4, C.line, 2); rect(x, y + 9, w * f, 4, o.c == null ? A : o.c, 2); circle(x + w * f, y + 11, z > 0 ? 8 : 7, "#ffffff", o.c == null ? A : o.c, 2);
  mark(x - 6, y, w + 12, h, id, "slider", o.label == null ? id : o.label, { "aria-valuemin": lo, "aria-valuemax": hi, "aria-valuenow": v }, str(v));
  if (pressed(id, x - 6, y, w + 12, h) || (E != null && E.k == "move" && U.act == id)) { r = lo + (hi - lo) * max(0, min(1, (U.x - x) / w)); }
  if (E != null && E.k == "up" && U.act == id) { U.act = ""; U.sliderup = id; E = { k: "used" }; r = lo + (hi - lo) * max(0, min(1, (U.x - x) / w)); }
  return r;
}
fn select(id, x, y, w, h, items, v, o) { // items: [[值, 文字], ...]；返回新值或 null
  let z = zone(id, x, y, w, h); let open = U.pop != null && U.pop.id == id; let lab = str(v); for (let i of items) { if (i[0] == v) { lab = i[1]; } } let dis = o != null && o.dis == true;
  rect(x, y, w, h, z > 0 && !dis ? C.white : C.paper, 5); frame(x, y, w, h, open ? A : z > 0 && !dis ? C.ink3 : C.line, 5); text(x + 9, y + h / 2, lab, 13, dis ? C.ink3 : C.ink, 400, 0, w - 28); icon("down", x + w - 13, y + h / 2, 12, C.ink2);
  let opts = []; for (let i of items) { push(opts, i[0]); } mark(x, y, w, h, id, "combobox", o != null && o.label != null ? o.label : lab, o != null && o.a != null ? o.a : null, str(v)); U.anchors[id] = [x, y, w, h];
  if (!dis && clicked(id, x, y, w, h)) { let it = []; for (let i of items) { push(it, { id: i[0], label: i[1], on: i[0] == v }); } U.pop = { id: id, items: it, v: U.v, w: w }; }
  if (U.pick != "" && U.pick.of == id) { let r = U.pick.id; U.pick = ""; return r; } return null;
}
fn field_of(id, v) { let f = U.fs[id]; if (f == null) { v = v == null ? "" : str(v); f = { v: v, c: len(v), s: len(v), x: 0, enter: false, changed: false, esc: false }; U.fs[id] = f; } return f; }
fn set_field(id, v) { let f = field_of(id, v); v = str(v); f.v = v; f.c = len(v); f.s = f.c; f.x = 0; }
fn field(id, x, y, w, h, o) { // 单行输入框；返回状态记录 {v, enter, changed}
  if (o == null) { o = {}; } let f = field_of(id, o.v); let on = U.foc == id; let z = zone(id, x, y, w, h); f.enter = false; f.changed = false; f.esc = false;
  let fs = o.fs == null ? 13 : o.fs; let px = o.icon != null ? 28 : 9; if (o.dis == true) { on = false; }
  if (!on && o.sync == true && o.v != null && f.v != str(o.v)) { set_field(id, o.v); }
  if (o.dis != true && pressed(id, x, y, w, h)) { U.foc = id; on = true; let p = caret_at(f.v, U.x - x - px + f.x, fs); f.c = p; if (!U.mods.shift) { f.s = p; } }
  if (E != null && U.act == id) { if (E.k == "move") { f.c = caret_at(f.v, U.x - x - px + f.x, fs); } if (E.k == "up") { U.act = ""; E = { k: "used" }; } }
  if (E != null && E.k == "dbl" && over(x, y, w, h)) { f.s = 0; f.c = len(f.v); E = { k: "used" }; }
  if (E != null && E.k == "fill" && over(x, y, w, h) && o.dis != true) { U.foc = id; f.v = E.text; f.c = len(f.v); f.s = f.c; f.changed = true; E = { k: "used" }; }
  if (on && E != null) { edit_key(f, o); }
  rect(x, y, w, h, o.dis == true ? C.panel : C.white, 5); frame(x, y, w, h, on ? A : z > 0 ? C.ink3 : C.line, 5, on ? 1.5 : 1); if (o.icon != null) { icon(o.icon, x + 15, y + h / 2, 14, C.ink3); }
  let cx = tw(substr(f.v, 0, f.c), fs, 400); let vw = w - px - 9; if (cx - f.x > vw) { f.x = cx - vw; } if (cx < f.x) { f.x = max(0, cx - 20); }
  push(D, "["); push(D, x + px - 1); push(D, y); push(D, vw + 2); push(D, h);
  if (on && f.s != f.c) { let a = tw(substr(f.v, 0, min(f.s, f.c)), fs, 400); let b = tw(substr(f.v, 0, max(f.s, f.c)), fs, 400); rect(x + px + a - f.x, y + 5, b - a, h - 10, A + "44"); }
  if (f.v == "" && o.ph != null) { text(x + px, y + h / 2, o.ph, fs, C.ink3); } else { text(x + px - f.x, y + h / 2, f.v, fs, o.dis == true ? C.ink3 : C.ink); }
  if (on && U.on) { rect(x + px + cx - f.x, y + 6, 1.5, h - 12, C.ink); } push(D, "]");
  mark(x, y, w, h, o.tid == null ? id : o.tid, "textbox", o.label != null ? o.label : o.ph != null ? o.ph : id, o.a, f.v); return f;
}
fn caret_at(s, x, fs) { let p = 0; let n = len(s); let acc = 0; while (p < n) { let w = tw(substr(s, p, p + 1), fs, 400); if (acc + w / 2 > x) { break; } acc += w; p += 1; } return p; }
fn ins(f, t) { let a = min(f.s, f.c); let b = max(f.s, f.c); f.v = substr(f.v, 0, a) + t + substr(f.v, b); f.c = a + len(t); f.s = f.c; f.changed = true; }
fn edit_key(f, o) {
  if (E.k == "text" || E.k == "paste") { ins(f, replace(replace(E.text, "\r", ""), "\n", " ")); E = { k: "used" }; return true; } if (E.k != "key") { return false; }
  let k = E.key; let n = len(f.v);
  if (k == "Enter") { f.enter = true; } else if (k == "Escape") { f.esc = true; U.foc = ""; }
  else if (k == "ArrowLeft") { f.c = max(0, f.c - 1); if (!E.shift) { f.s = f.c; } } else if (k == "ArrowRight") { f.c = min(n, f.c + 1); if (!E.shift) { f.s = f.c; } }
  else if (k == "Home") { f.c = 0; if (!E.shift) { f.s = 0; } } else if (k == "End") { f.c = n; if (!E.shift) { f.s = n; } }
  else if (k == "Backspace") { if (f.s == f.c && f.c > 0) { f.s = f.c - 1; } ins(f, ""); } else if (k == "Delete") { if (f.s == f.c && f.c < n) { f.s = f.c + 1; } ins(f, ""); }
  else if (E.ctrl && k == "a") { f.s = 0; f.c = n; } else if (E.ctrl && (k == "c" || k == "x")) { let a = min(f.s, f.c); let b = max(f.s, f.c); if (b > a) { sys("tell", "clip", substr(f.v, a, b)); if (k == "x") { ins(f, ""); } } }
  else { return false; } E = { k: "used" }; return true;
}
// 纵向滚动：返回当前偏移，并在右侧画滚动条
fn scroll(id, x, y, w, h, total) {
  let s = U.sc[id]; if (s == null) { s = { y: 0 }; U.sc[id] = s; } let mx = max(0, total - h);
  if (E != null && E.k == "wheel" && over(x, y, w, h)) { s.y += E.dy; E = { k: "used" }; }
  if (mx > 0) { let bh = max(24, h * h / total); let by = y + (h - bh) * s.y / mx; let id2 = id + ":bar";
    if (pressed(id2, x + w - 12, y, 12, h)) { s.g = U.y >= by && U.y <= by + bh ? U.y - by : bh / 2; s.y = (U.y - s.g - y) / (h - bh) * mx; }
    if (E != null && U.act == id2) { if (E.k == "move") { s.y = (U.y - s.g - y) / (h - bh) * mx; } if (E.k == "up") { U.act = ""; E = { k: "used" }; } }
    s.bar = [x + w - 9, bh, id2]; } else { s.bar = null; }
  s.y = max(0, min(mx, s.y)); return s.y;
}
fn scrollbar(id, x, y, w, h, total) { let s = U.sc[id]; if (s == null || s.bar == null) { return false; } let mx = max(1, total - h); let z = zone(s.bar[2], x + w - 12, y, 12, h); rect(x + w - 9, y + (h - s.bar[1]) * s.y / mx + 2, z > 0 ? 7 : 5, s.bar[1] - 4, z > 0 ? "#6d7d7a" : "#a9b6b1", 3); }
fn menu(items, x, y) { U.pop = { id: "menu", items: items, v: U.v, x: x == null ? U.x : x, y: y == null ? U.y : y, w: 0 }; }
fn picked() { if (U.pick != "" && U.pick.of == "menu") { let r = U.pick.id; U.pick = ""; return r; } return null; }
fn dialog(o) { U.dlg = o; U.res = null; U.foc = ""; if (o.fields != null) { for (let f of o.fields) { set_field("dlg-" + f.id, f.v == null ? "" : f.v); let q = U.fs["dlg-" + f.id]; q.s = 0; if (f.stem == true) { let d = lastindexof(q.v, "."); if (d > 0) { q.c = d; } } } U.foc = "dlg-" + o.fields[0].id; } }
fn answer(tag) { if (U.res != null && U.res.tag == tag) { let r = U.res; U.res = null; return r; } return null; }
fn toast(s, bad) { U.toast = { s: s, bad: bad == true, t: time() + 3200 }; }
fn guard(r) { if (r != true && type(r) == "string") { toast(r, true); return false; } return true; }

fn wrap(s, size, w) { let out = []; for (let ln of split(str(s), "\n")) { let cur = 0; let acc = 0; for (let i = 0; i < len(ln); i += 1) { let c = tw(substr(ln, i, i + 1), size, 400); if (acc + c > w) { push(out, substr(ln, cur, i)); cur = i; acc = 0; } acc += c; } push(out, substr(ln, cur)); } return out; }
fn popups() {
  let p = U.pop;
  if (p != null && p.v == U.v) {
    U.layer = 1; let n = 0; let w = max(p.w, 150); for (let i of p.items) { n += i.sep == true ? 9 : 28; if (i.sep != true) { w = max(w, tw(i.label, 13, 400) + 54); } } let x = p.x; let y = p.y; if (p.id != "menu") { let a = U.anchors[p.id]; if (a == null) { U.pop = null; U.layer = 0; return null; } x = a[0]; y = a[1] + a[3] + 3; if (y + n + 10 > U.h) { y = a[1] - n - 13; } }
    let full = n + 10; let hh = min(full, U.h - 8); x = max(4, min(x, U.w - w - 4)); y = max(4, min(y, U.h - hh - 4)); shadow(x, y, w, hh, 7, 0.24); rect(x, y, w, hh, C.white, 7); frame(x, y, w, hh, C.line, 7);
    let off = full > hh ? scroll("popup", x, y, w, hh, full) : 0; clip(x, y, w, hh); let yy = y + 5 - off;
    for (let i of p.items) { if (i.sep == true) { line(x + 8, yy + 4, x + w - 8, yy + 4, C.line2); yy += 9; continue; }
      let id = "pop:" + str(i.id); let z = i.dis == true ? 0 : zone(id, x + 4, yy, w - 8, 28); if (z > 0) { rect(x + 4, yy, w - 8, 28, A + "20", 5); } if (i.icon != null) { icon(i.icon, x + 19, yy + 14, 15, i.dis == true ? "#b3bcb8" : i.bad == true ? C.bad : C.ink2); } if (i.on == true) { icon("check", x + 19, yy + 14, 14, A); }
      text(x + 34, yy + 14, i.label, 13, i.dis == true ? "#a9b4b0" : i.bad == true ? C.bad : C.ink, 400, 0, w - 40); mark(x + 4, yy, w - 8, 28, i.tid == null ? "menu-item" : i.tid, p.id == "menu" ? "menuitem" : "option", i.label, i.a == null ? { "data-value": str(i.id) } : i.a, i.dis == true ? "disabled" : i.on == true ? "on" : null);
      if (i.dis != true && clicked(id, x + 4, yy, w - 8, 28)) { U.pick = { of: p.id, id: i.id }; U.pop = null; U.act = ""; } yy += 28; }
    unclip(); if (E != null && (E.k == "down" || E.k == "wheel")) { U.pop = null; U.act = ""; E = { k: "used" }; } if (E != null && E.k == "key" && E.key == "Escape") { U.pop = null; E = { k: "used" }; } U.layer = 0;
  }
  let d = U.dlg;
  if (d != null) {
    U.layer = 2; rect(0, 0, U.w, U.h, "#0f1b2055"); let w = min(U.w - 24, d.w == null ? 400 : d.w); let ls = d.text == null ? [] : wrap(d.text, 13, w - 40); let nf = d.fields == null ? 0 : len(d.fields); let h = 54 + len(ls) * 20 + nf * 56 + 56; let x = floor((U.w - w) / 2); let y = max(6, floor((U.h - h) * 0.42));
    shadow(x, y, w, h, 9, 0.3); rect(x, y, w, h, C.paper, 9); rect(x, y + 14, 3, 22, d.bad == true ? C.bad : A, 1); text(x + 20, y + 26, d.title, 15, C.ink, 600, 0, w - 36); let yy = y + 50; for (let l of ls) { text(x + 20, yy + 8, l, 13, C.ink2); yy += 20; } yy += 4; let enter = false; mark(x, y, w, h, "dialog", "dialog", d.title, null, d.text);
    if (nf > 0) { for (let f of d.fields) { text(x + 20, yy + 8, f.label, 12, C.ink2, 500); let q = field("dlg-" + f.id, x + 20, yy + 18, w - 40, 30, { label: f.label, tid: "dialog-" + f.id }); if (q.enter) { enter = true; } yy += 56; } }
    let bx = x + w - 20; let bs = d.buttons; for (let i = 0; i < len(bs); i += 1) { let b = bs[i]; let bw = max(76, tw(b.label, 13, 500) + 28); bx -= bw; if (button("dlgb-" + b.id, bx, y + h - 46, bw, 30, b.label, { kind: b.kind, tid: "dialog-" + b.id }) || (enter && i == 0) || (E != null && E.k == "key" && E.key == "Escape" && b.id == "cancel") || (nf == 0 && i == 0 && E != null && E.k == "key" && E.key == "Enter")) { let vals = {}; if (nf > 0) { for (let f of d.fields) { vals[f.id] = U.fs["dlg-" + f.id].v; } } U.res = { tag: d.tag, btn: b.id, v: vals, data: d.data }; U.dlg = null; U.act = ""; E = { k: "used" }; } bx -= 8; }
    if (E != null && E.k != "used") { E = { k: "used" }; } U.layer = 0;
  }
  if (U.toast != null) { let t = U.toast; if (time() > t.t) { U.toast = null; } else { let w = min(U.w - 20, tw(t.s, 13, 500) + 44); let x = (U.w - w) / 2; let y = U.h - 48; shadow(x, y, w, 32, 6, 0.25); rect(x, y, w, 32, t.bad ? "#7c2219" : "#1d3036", 6); icon(t.bad ? "warn" : "check", x + 17, y + 16, 14, "#ffffff"); text(x + 32, y + 16, t.s, 13, "#ffffff", 500, 0, w - 40); mark(x, y, w, 32, "toast", "status", t.s, null, t.bad ? "error" : "ok"); } }
  if (U.tip != null && U.pop == null && U.dlg == null) { let t = U.tip; let w = tw(t[2], 12, 400) + 16; let x = max(2, min(U.w - w - 2, t[0] - w / 2)); let y = t[1]; if (y + 24 > U.h) { y = t[1] - 62; } rect(x, y, w, 24, "#1d3036", 4); text(x + 8, y + 12, t[2], 12, "#ffffff"); }
}

// ---------- 主循环 ----------
fn pass(v, e) {
  let vw = U.views[v]; D = []; E = e; U.v = v; U.w = vw.w; U.h = vw.h; U.rects = []; U.tip = null; U.clip = null; U.layer = 0; U.block = U.dlg != null ? 2 : U.pop != null && U.pop.v == v ? 1 : 0;
  if (e != null) { U.live = true; } else { U.x = vw.x; U.y = vw.y; U.live = true; }
  app_draw(); popups();
}
fn hot_at(v) { let vw = U.views[v]; let bl = U.dlg != null ? 2 : U.pop != null && U.pop.v == v ? 1 : 0; let r = vw.rects; if (r == null) { return ""; } for (let i = len(r) - 1; i >= 0; i -= 1) { let q = r[i]; if (q[5] >= bl && vw.x >= q[0] && vw.y >= q[1] && vw.x < q[0] + q[2] && vw.y < q[1] + q[3]) { let c = q[6]; if (c == null || (vw.x >= c[0] && vw.y >= c[1] && vw.x < c[0] + c[2] && vw.y < c[1] + c[3])) { return q[4]; } } } return ""; }
fn input(m) {
  let v = m.v == 1 ? 1 : 0; let vw = U.views[v]; if (vw == null || !vw.on) { return null; } U.mods = m;
  if (m.x != null) { vw.x = m.x; vw.y = m.y; U.x = m.x; U.y = m.y; }
  if (m.k == "leave") { vw.x = -1; vw.y = -1; if (U.hot != "") { U.hot = ""; U.dirty = true; } return null; }
  if (m.k == "move") { if (U.act == "" && U.capture != true) { let h = hot_at(v); if (h != U.hot) { U.hot = h; U.dirty = true; } if (U.wantmove != true) { return null; } } }
  U.hot = hot_at(v); let was = U.foc; if (m.k == "down" && U.dlg == null) { U.foc2 = U.foc; }
  pass(v, m); if (m.k == "down" && E != null && E.k == "down") { U.foc = ""; } if (m.k == "up") { U.act = ""; } vw.rects = U.rects; U.dirty = true;
}
fn on_message(m) {
  let d = m.data; let t = m.from == 0 ? d.t : "";
  if (t == "ptr") { input(d); }
  else if (t == "size") { U.views[0].w = d.w; U.views[0].h = d.h; U.dirty = true; }
  else if (t == "proj") { U.views[1] = { w: d.w == null ? 100 : d.w, h: d.h == null ? 100 : d.h, x: -1, y: -1, on: d.on }; if (!d.on && U.pop != null && U.pop.v == 1) { U.pop = null; } U.dirty = true; }
  else if (t == "focus") { U.on = d.on; if (!d.on) { U.act = ""; } U.dirty = true; }
  else if (t == "accent") { A = d.c; U.dirty = true; }
  else if (t == "close") { sys("win_set", U.wid, { closing: false }); if (app_msg(m) != true) { exit(); } }
  else if (t == "drag") { U.drop = d; U.views[0].x = d.x; U.views[0].y = d.y; U.x = d.x; U.y = d.y; if (d.phase == "drop" || d.phase == "leave") { app_msg(m); U.drop = null; } U.dirty = true; }
  else { app_msg(m); }
}
fn commit() {
  U.dirty = false;
  for (let v = 0; v < len(U.views); v += 1) { let vw = U.views[v]; if (!vw.on) { continue; } pass(v, null); vw.rects = U.rects; let n = "w" + U.wid + (v == 1 ? "p" : "");
    try { sys("gfx", n, pack(D)); } catch (e) { print("提交画面失败：" + errtext(e)); } }
}
fn ui_open(title, app, w, h, o) {
  if (o == null) { o = {}; } o.title = title; o.app = app; o.w = w; o.h = h; U.app = app; U.ident = sys("ident"); let c = sys("getcfg"); A = LV[(c.accent == null ? U.ident.depth : c.accent) % len(LV)];
  U.wid = sys("win_open", o); U.views = [{ w: w, h: h, x: -1, y: -1, on: true }];
}
fn title(s, dirty) { if (U.title != s || U.tdirty != dirty) { U.title = s; U.tdirty = dirty; sys("win_set", U.wid, { title: s, dirty: dirty == true }); } }
fn ui_loop() {
  commit();
  while (true) {
    let ms = sys("recvall", U.toast != null && U.tick <= 0 ? 400 : U.tick > 0 ? U.tick : null);
    if (len(ms) == 0 || U.tick > 0) { app_msg({ from: -1, data: { t: "tick" } }); U.dirty = true; }
    let i = 0; while (i < len(ms)) { let m = ms[i]; // 连续的移动事件只处理最后一个
      if (i + 1 < len(ms) && m.from == 0 && m.data.t == "ptr" && m.data.k == "move" && ms[i + 1].from == 0 && ms[i + 1].data.t == "ptr" && ms[i + 1].data.k == "move") { i += 1; continue; }
      on_message(m); i += 1; }
    if (U.dirty) { commit(); }
  }
}
fn ui_main(t, app, w, h, o) { ui_open(t, app, w, h, o); ui_loop(); }

// ---------- 杂项 ----------
fn sizetext(n) { if (n < 1024) { return n + " B"; } if (n < 1048576) { return fixed(n / 1024, 1) + " KB"; } if (n < 1073741824) { return fixed(n / 1048576, 1) + " MB"; } return fixed(n / 1073741824, 2) + " GB"; }
fn numtext(n) { if (n >= 1000000) { return fixed(n / 1000000, 2) + "M"; } if (n >= 10000) { return fixed(n / 1000, 1) + "K"; } return str(round(n)); }
fn basename(p) { return substr(p, lastindexof(p, "/") + 1); }
fn dirname(p) { let i = lastindexof(p, "/"); return i <= 0 ? "/" : substr(p, 0, i); }
fn joinpath(d, n) { return d == "/" ? "/" + n : d + "/" + n; }
fn ext(p) { let b = basename(p); let i = lastindexof(b, "."); return i <= 0 ? "" : lower(substr(b, i + 1)); }
fn two(n) { return n < 10 ? "0" + n : str(n); }
fn file_icon(e) { if (e.dir) { return e.path == "/Trash" ? "trash" : "folder"; } let x = ext(e.name); if (x == "nl") { return "code"; } if (x == "scene") { return "scene"; } if (x == "flight") { return "record"; } if (x == "sheet") { return "sheet"; } if (x == "snap") { return "snap"; } if (x == "img" || x == "dep") { return "chip"; } return "doc"; }
fn app_for(path) { let x = ext(path); if (x == "scene" || x == "flight") { return "player"; } return "editor"; }
