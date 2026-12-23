// NL 编译器：把 .nl 源文件翻译成可执行映像（字节码）。
// 它自己也是一个 NL 程序，可以在系统里修改并编译自身。
// 语法：let fn if else while for of return break continue try catch throw import
// 运行方式：参数 {path} 或 {src, name}，结果是映像文本；出错时抛出“文件 第N行: 原因”。

let OPL = ["CONST","LOADL","STOREL","LOADG","STOREG","POP","DUP","DUP2","ADD","SUB","MUL","DIV","MOD","NEG","NOT","BNOT","LT","LE","GT","GE","EQ","NE","BAND","BOR","BXOR","SHL","SHR","USHR","JMP","JF","JFK","JTK","NEWA","NEWO","GETF","SETF","GETI","SETI","CALL","CALLV","BI","SYS","RET","THROW","TRY","ENDTRY","FNREF","SYSV"];
let BIL = ["floor","ceil","round","abs","sqrt","sin","cos","tan","asin","acos","atan2","exp","log","pow","min","max","sign","trunc","len","push","pop","shift","insert","remove","slice","concat","indexof","keys","has","del","copy","type","str","num","int","json","parse","pack","unpack","substr","code","chr","split","join","replace","upper","lower","trim","starts","ends","repeat","fixed","hash","sort","sortby","fill","rand","tw","burn","used","vm_new","vm_run","vm_args","vm_ret","vm_fail","vm_stat","vm_limit","vm_ext","vm_save","vm_load","vm_kill","vm_size","vm_debt","disk_self","disk_sub","disk_get","disk_put","disk_del","disk_keys","disk_used","disk_limit","disk_drop","disk_size","disk_has","bsize","reverse","lastindexof","fuel_left","gfx_size","cells"];
let KW = { "let": 1, "const": 1, "fn": 1, "function": 1, "if": 1, "else": 1, "while": 1, "for": 1, "of": 1, "return": 1, "break": 1, "continue": 1, "true": 1, "false": 1, "null": 1, "try": 1, "catch": 1, "throw": 1, "import": 1 };
// 二元运算符：优先级与指令
let BP = { "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "===": 6, "!==": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, ">>>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
let BO = { "|": "BOR", "^": "BXOR", "&": "BAND", "==": "EQ", "!=": "NE", "===": "EQ", "!==": "NE", "<": "LT", ">": "GT", "<=": "LE", ">=": "GE", "<<": "SHL", ">>": "SHR", ">>>": "USHR", "+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV", "%": "MOD" };
let OP = {}; let BI = {};

// 记号流：kind 0 结束 1 标识符 2 关键字 3 数值 4 文本 5 符号
let TK = []; let TV = []; let TL = [];
let files = []; let deps = [];
let p = 0;              // 当前记号
let consts = []; let cmap = {};
let funcs = []; let fmap = {}; let gmap = {}; let gcount = 0;
let F = null;           // 正在生成的函数 {n,a,l,c,ln}
let scopes = []; let lastLine = 0; let loops = []; let tries = -1;

function where(l) { return files[floor(l / 100000)] + " 第 " + (l % 100000) + " 行: "; }
function fail(msg) { throw where(TL[p]) + msg; }

// ---------- 词法 ----------
function lex(src, fi) {
  let i = 0; let n = len(src); let line = fi * 100000 + 1;
  while (i < n) {
    let c = code(src, i);
    if (c == 10) { line += 1; i += 1; continue; }
    if (c <= 32 || c == 65279) { i += 1; continue; }
    if (c == 47 && code(src, i + 1) == 47) { let e = indexof(src, "\n", i); if (e < 0) { e = n; } i = e; continue; }
    if (c == 47 && code(src, i + 1) == 42) {
      let e = indexof(src, "*/", i + 2); if (e < 0) { throw where(line) + "注释没有结束"; }
      let q = indexof(src, "\n", i); while (q >= 0 && q < e) { line += 1; q = indexof(src, "\n", q + 1); }
      i = e + 2; continue;
    }
    let s = i;
    if ((c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c == 95 || (c >= 19968 && c <= 40959)) {
      i += 1; c = code(src, i);
      while ((c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c == 95 || (c >= 48 && c <= 57) || (c >= 19968 && c <= 40959)) { i += 1; c = code(src, i); }
      let w = substr(src, s, i);
      if (KW[w] == 1) { push(TK, 2); if (w == "function") { w = "fn"; } if (w == "const") { w = "let"; } } else { push(TK, 1); }
      push(TV, w); push(TL, line); continue;
    }
    if (c >= 48 && c <= 57) {
      if (c == 48 && (code(src, i + 1) == 120)) {
        i += 2; let v = 0; let d = hexv(code(src, i)); while (d >= 0) { v = v * 16 + d; i += 1; d = hexv(code(src, i)); }
        push(TK, 3); push(TV, v); push(TL, line); continue;
      }
      while ((c >= 48 && c <= 57) || c == 46) { i += 1; c = code(src, i); }
      if (c == 101 || c == 69) { i += 1; c = code(src, i); if (c == 43 || c == 45) { i += 1; c = code(src, i); } while (c >= 48 && c <= 57) { i += 1; c = code(src, i); } }
      push(TK, 3); push(TV, num(substr(src, s, i))); push(TL, line); continue;
    }
    if (c == 34 || c == 39) {
      let q = c; i += 1; let parts = null; let b = i;
      while (true) {
        c = code(src, i);
        if (c < 0 || c == 10) { throw where(line) + "文本没有结束"; }
        if (c == q) { break; }
        if (c == 92) {
          if (parts == null) { parts = []; }
          push(parts, substr(src, b, i)); let e = code(src, i + 1); i += 2;
          if (e == 110) { push(parts, "\n"); } else if (e == 116) { push(parts, "\t"); } else if (e == 114) { push(parts, "\r"); }
          else if (e == 117) { let v = 0; for (let k = 0; k < 4; k += 1) { v = v * 16 + hexv(code(src, i + k)); } push(parts, chr(v)); i += 4; }
          else { push(parts, chr(e)); }
          b = i; continue;
        }
        i += 1;
      }
      let t = substr(src, b, i); if (parts != null) { push(parts, t); t = join(parts, ""); }
      push(TK, 4); push(TV, t); push(TL, line); i += 1; continue;
    }
    // 符号：先试三字符、两字符
    let t = substr(src, i, i + 1); let c2 = code(src, i + 1);
    if (c2 == 61 || c2 == c || c2 == 62) {
      let t2 = substr(src, i, i + 2);
      if (t2 == "==" || t2 == "!=" || t2 == ">>" || t2 == "<<" || t2 == "<=" || t2 == ">=" || t2 == "&&" || t2 == "||" || t2 == "+=" || t2 == "-=" || t2 == "*=" || t2 == "/=" || t2 == "%=" || t2 == "++" || t2 == "--") {
        t = t2; let t3 = substr(src, i, i + 3); if (t3 == ">>>" || t3 == "===" || t3 == "!==") { t = t3; }
      }
    }
    if (len(t) == 1 && indexof("+-*/%<>=!&|^~()[]{},;:.?", t) < 0) { throw where(line) + "无法识别的字符 " + t; }
    push(TK, 5); push(TV, t); push(TL, line); i += len(t);
  }
}
function hexv(c) { if (c >= 48 && c <= 57) { return c - 48; } if (c >= 97 && c <= 102) { return c - 87; } if (c >= 65 && c <= 70) { return c - 55; } return -1; }

// 载入文件并按 import 展开（每个库只展开一次）
function load(path, src) {
  let fi = len(files); push(files, path); push(deps, [path, hash(src)]);
  let pos = 0;
  while (true) { // 文件开头的 import 先处理
    let e = indexof(src, "\n", pos); if (e < 0) { e = len(src); }
    let line = trim(substr(src, pos, e));
    if (starts(line, "import ")) { while (starts(line, "import ")) { // 一行可以写多条
      let a = indexof(line, "\""); let b = indexof(line, "\"", a + 1); if (a < 0 || b < 0) { throw path + ": import 写法应为 import \"库名\";"; }
      let name = substr(line, a + 1, b); if (!starts(name, "/")) { name = "/System/lib/" + name + ".nl"; }
      if (indexof(files, name) < 0) { load(name, sys("read", name)); }
      line = trim(substr(line, b + 1)); if (starts(line, ";")) { line = trim(substr(line, 1)); } }
    } else if (line != "" && !starts(line, "//")) { break; }
    if (e >= len(src)) { break; } pos = e + 1;
  }
  let at = len(TK); lex(src, fi);
  // 删去 import 语句的记号
  while (at < len(TK) && TK[at] == 2 && TV[at] == "import") { remove(TK, at, 3); remove(TV, at, 3); remove(TL, at, 3); }
}

// ---------- 生成 ----------
function emit(op) { let l = TL[p]; if (l != lastLine) { push(F.ln, len(F.c)); push(F.ln, l); lastLine = l; } push(F.c, op); }
function emit1(op, a) { emit(op); push(F.c, a); }
function emit2(op, a, b) { emit(op); push(F.c, a); push(F.c, b); }
function kon(v) {
  let key = type(v) + ":" + str(v); let i = cmap[key];
  if (i == null) { i = len(consts); push(consts, v); cmap[key] = i; }
  return i;
}
function here() { return len(F.c); }
function jump(op) { emit1(op, 0); return len(F.c) - 1; }
function patch(at) { F.c[at] = len(F.c); }
function newloc() { let i = F.l; F.l = i + 1; return i; }
function declare(name) { let s = scopes[len(scopes) - 1]; if (has(s, name)) { fail("重复声明变量 " + name); } let i = newloc(); s[name] = i; return i; }
function findloc(name) { for (let i = len(scopes) - 1; i >= 0; i -= 1) { let v = scopes[i][name]; if (v != null) { return v; } } return -1; }

function isp(s) { return TV[p] == s && TK[p] == 5; }
function isk(s) { return TV[p] == s && TK[p] == 2; }
function take(s) { if (TV[p] == s && TK[p] == 5) { p += 1; return true; } return false; }
function expect(s) { if (TV[p] == s && TK[p] == 5) { p += 1; return true; } fail("这里应为 " + s + "，得到 " + (TK[p] == 0 ? "文件结尾" : TV[p])); }
function ident() { if (TK[p] != 1) { fail("这里应为名称，得到 " + (TK[p] == 0 ? "文件结尾" : TV[p])); } p += 1; return TV[p - 1]; }

// ---------- 表达式 ----------
// 左值：{k: 0 已在栈上 | 1 局部 | 2 全局 | 3 字段 | 4 下标, i}
function rv(v) {
  let k = v.k;
  if (k == 1) { emit1(OP.LOADL, v.i); } else if (k == 2) { emit1(OP.LOADG, v.i); } else if (k == 3) { emit1(OP.GETF, v.i); } else if (k == 4) { emit(OP.GETI); }
}
let VAL = { k: 0, i: 0 };
function primary() {
  let k = TK[p]; let v = TV[p];
  if (k == 3 || k == 4) { emit1(OP.CONST, kon(v)); p += 1; return VAL; }
  if (k == 1) {
    p += 1;
    if (isp("(")) { return call(v); }
    let l = findloc(v); if (l >= 0) { return { k: 1, i: l }; }
    let g = gmap[v]; if (g != null) { return { k: 2, i: g }; }
    let f = fmap[v]; if (f != null) { p -= 1; emit1(OP.FNREF, f); p += 1; return VAL; }
    p -= 1; fail("没有定义 " + v);
  }
  if (k == 2) {
    if (v == "true" || v == "false") { emit1(OP.CONST, kon(v == "true")); p += 1; return VAL; }
    if (v == "null") { emit1(OP.CONST, kon(null)); p += 1; return VAL; }
    fail("表达式里不能用 " + v);
  }
  if (k == 5) {
    if (v == "(") { p += 1; expr(); expect(")"); return VAL; }
    if (v == "[") {
      p += 1; let n = 0;
      while (!isp("]")) { expr(); n += 1; if (!take(",")) { break; } }
      expect("]"); emit1(OP.NEWA, n); return VAL;
    }
    if (v == "{") {
      p += 1; let ks = [];
      while (!isp("}")) {
        let t = TK[p]; if (t != 1 && t != 2 && t != 4 && t != 3) { fail("记录的字段名写法不对"); }
        push(ks, str(TV[p])); p += 1; expect(":"); expr(); if (!take(",")) { break; }
      }
      expect("}"); emit1(OP.NEWO, kon(ks)); return VAL;
    }
  }
  fail(k == 0 ? "表达式没有写完" : "这里不能出现 " + v);
}
function args() { let n = 0; expect("("); while (!isp(")")) { expr(); n += 1; if (!take(",")) { break; } } expect(")"); return n; }
function call(name) {
  let at = p - 1;
  let l = findloc(name); let g = gmap[name];
  if (l >= 0 || g != null) { if (l >= 0) { emit1(OP.LOADL, l); } else { emit1(OP.LOADG, g); } emit1(OP.CALLV, args()); return VAL; }
  let f = fmap[name];
  if (f != null) { let n = args(); if (n > funcs[f].a) { p = at; fail(name + " 最多接受 " + funcs[f].a + " 个参数"); } emit2(OP.CALL, f, n); return VAL; }
  if (name == "sys") { let n = args(); if (n < 1) { fail("sys 需要服务名"); } emit1(OP.SYS, n); return VAL; }
  if (name == "sysv") { let n = args(); if (n != 1) { fail("sysv 需要一个参数数组"); } emit(OP.SYSV); return VAL; }
  let b = BI[name]; if (b == null) { p = at; fail("没有定义函数 " + name); }
  let n = args(); emit2(OP.BI, b, n); return VAL;
}
function postfix() {
  let v = primary();
  while (TK[p] == 5) {
    let t = TV[p];
    if (t == ".") { p += 1; rv(v); let k = TK[p]; if (k != 1 && k != 2) { fail("字段名写法不对"); } p += 1; v = { k: 3, i: kon(TV[p - 1]) }; }
    else if (t == "[") { p += 1; rv(v); expr(); expect("]"); v = { k: 4, i: 0 }; }
    else if (t == "(") { rv(v); emit1(OP.CALLV, args()); v = VAL; }
    else { break; }
  }
  return v;
}
function unary() {
  if (TK[p] == 5) {
    let t = TV[p];
    if (t == "-") { p += 1; if (TK[p] == 3) { let n = TV[p]; if (TV[p + 1] != "." && TV[p + 1] != "[") { p += 1; emit1(OP.CONST, kon(0 - n)); return true; } } unary(); emit(OP.NEG); return true; }
    if (t == "!") { p += 1; unary(); emit(OP.NOT); return true; }
    if (t == "~") { p += 1; unary(); emit(OP.BNOT); return true; }
  }
  rv(postfix());
}
function binary(min) {
  unary();
  while (TK[p] == 5) {
    let t = TV[p]; let bp = BP[t]; if (bp == null || bp < min) { break; }
    p += 1; binary(bp + 1); emit(OP[BO[t]]);
  }
}
function andx() { binary(3); while (isp("&&")) { p += 1; let j = jump(OP.JFK); binary(3); patch(j); } }
function orx() { andx(); while (isp("||")) { p += 1; let j = jump(OP.JTK); andx(); patch(j); } }
function expr() {
  orx();
  if (take("?")) { let a = jump(OP.JF); expr(); let b = jump(OP.JMP); expect(":"); patch(a); expr(); patch(b); }
}

// ---------- 语句 ----------
function assign() { // 赋值、自增或单独的表达式
  let v = postfix(); let t = TK[p] == 5 ? TV[p] : "";
  if (t == "=" ) {
    if (v.k == 0) { fail("不能给这个表达式赋值"); } p += 1; expr(); store(v); return true;
  }
  let o = t == "+=" || t == "++" ? OP.ADD : t == "-=" || t == "--" ? OP.SUB : t == "*=" ? OP.MUL : t == "/=" ? OP.DIV : t == "%=" ? OP.MOD : -1;
  if (o >= 0) {
    if (v.k == 0) { fail("不能给这个表达式赋值"); } p += 1;
    if (v.k == 3) { emit(OP.DUP); } if (v.k == 4) { emit(OP.DUP2); }
    rv(v); if (t == "++" || t == "--") { emit1(OP.CONST, kon(1)); } else { expr(); } emit(o); store(v); return true;
  }
  // 普通表达式语句，允许继续写运算
  rv(v); if (TK[p] == 5 && BP[t] != null) { fail("这条语句没有作用"); } emit(OP.POP);
}
function store(v) { let k = v.k; if (k == 1) { emit1(OP.STOREL, v.i); } else if (k == 2) { emit1(OP.STOREG, v.i); } else if (k == 3) { emit1(OP.SETF, v.i); } else { emit(OP.SETI); } }

function block() {
  expect("{"); push(scopes, {}); while (!isp("}")) { if (TK[p] == 0) { fail("缺少 }"); } stmt(); } p += 1; pop(scopes);
}
function body() { if (isp("{")) { block(); } else { push(scopes, {}); stmt(); pop(scopes); } }
function endloop(L) { for (let a of L.br) { patch(a); } pop(loops); }
function stmt() {
  let k = TK[p]; let v = TV[p];
  if (k == 5) { if (v == ";") { p += 1; return true; } if (v == "{") { block(); return true; } }
  if (k == 2) {
    if (v == "let") {
      p += 1;
      while (true) {
        let g = len(scopes) == 1 && F.n == "main" && F.top; let name = ident();
        if (take("=")) { expr(); } else { emit1(OP.CONST, kon(null)); }
        if (g) { emit1(OP.STOREG, gmap[name]); } else { emit1(OP.STOREL, declare(name)); }
        if (!take(",")) { break; }
      }
      take(";"); return true;
    }
    if (v == "if") {
      p += 1; expect("("); expr(); expect(")"); let a = jump(OP.JF); body();
      if (isk("else")) { p += 1; let b = jump(OP.JMP); patch(a); body(); patch(b); } else { patch(a); }
      return true;
    }
    if (v == "while") {
      p += 1; let top = here(); let L = { br: [], ct: top, cj: [], tr: tries }; push(loops, L); expect("("); expr(); expect(")"); let a = jump(OP.JF); body(); emit1(OP.JMP, top); patch(a); endloop(L); return true;
    }
    if (v == "for") { p += 1; forx(); return true; }
    if (v == "return") { p += 1; if (isp(";") || isp("}")) { emit1(OP.CONST, kon(null)); } else { expr(); } emit(OP.RET); take(";"); return true; }
    if (v == "break" || v == "continue") {
      if (len(loops) == 0) { fail(v + " 只能用在循环里"); } let L = loops[len(loops) - 1]; if (L.tr != tries) { emit1(OP.ENDTRY, L.tr); push(F.fix, len(F.c) - 1); }
      p += 1; if (v == "break") { push(L.br, jump(OP.JMP)); } else if (L.ct >= 0) { emit1(OP.JMP, L.ct); } else { push(L.cj, jump(OP.JMP)); }
      take(";"); return true;
    }
    if (v == "throw") { p += 1; expr(); emit(OP.THROW); take(";"); return true; }
    if (v == "try") {
      p += 1; let prev = tries; let t = jump(OP.TRY); tries = -2 - t; block(); // 标记处于 try 中
      let e1 = jump(OP.ENDTRY); F.c[e1] = prev; let j = jump(OP.JMP); patch(t); let fixv = 0 - 2 - t; let target = len(F.c);
      // 把 try 内部引用的占位处理器地址换成真实地址
      for (let i of F.fix) { if (F.c[i] == fixv) { F.c[i] = target; } }
      tries = prev; let e2 = jump(OP.ENDTRY); F.c[e2] = prev; push(F.fix, e1); push(F.fix, e2);
      if (!isk("catch")) { fail("try 后面需要 catch"); } p += 1; push(scopes, {});
      if (take("(")) { let name = ident(); expect(")"); emit1(OP.STOREL, declare(name)); } else { emit(OP.POP); }
      block(); pop(scopes); patch(j); return true;
    }
    if (v == "fn") { fail("函数只能写在文件最外层"); }
    fail("语句不能以 " + v + " 开头");
  }
  assign(); take(";");
}
function forx() {
  expect("("); push(scopes, {});
  if (isk("let") && TK[p + 2] == 2 && TV[p + 2] == "of") {
    p += 1; let name = ident(); p += 1; expr(); expect(")");
    let arr = newloc(); let i = newloc(); let x = declare(name);
    emit1(OP.STOREL, arr); emit1(OP.CONST, kon(0)); emit1(OP.STOREL, i);
    let top = here(); let L = { br: [], ct: -1, cj: [], tr: tries }; push(loops, L);
    emit1(OP.LOADL, i); emit1(OP.LOADL, arr); emit2(OP.BI, BI.len, 1); emit(OP.LT); let a = jump(OP.JF);
    emit1(OP.LOADL, arr); emit1(OP.LOADL, i); emit(OP.GETI); emit1(OP.STOREL, x);
    body(); for (let c of L.cj) { patch(c); }
    emit1(OP.LOADL, i); emit1(OP.CONST, kon(1)); emit(OP.ADD); emit1(OP.STOREL, i); emit1(OP.JMP, top);
    patch(a); endloop(L); pop(scopes); return true;
  }
  if (!isp(";")) { if (isk("let")) { stmt(); } else { assign(); take(";"); } } else { p += 1; }
  let top = here(); let L = { br: [], ct: -1, cj: [], tr: tries }; push(loops, L);
  let a = -1; if (!isp(";")) { expr(); a = jump(OP.JF); } expect(";");
  // 更新子句先跳过，正文之后再生成
  let up = p; let d = 0; while (!(d == 0 && isp(")"))) { if (TK[p] == 0) { fail("for 没有写完"); } if (isp("(") || isp("[") || isp("{")) { d += 1; } if (isp(")") || isp("]") || isp("}")) { d -= 1; } p += 1; }
  let has_up = p > up; p += 1; body(); let end = p;
  for (let c of L.cj) { patch(c); }
  if (has_up) { p = up; while (true) { assign(); if (!take(",")) { break; } } p = end; }
  emit1(OP.JMP, top); if (a >= 0) { patch(a); } endloop(L); pop(scopes);
}
function begin_fn(name, idx) { F = funcs[idx]; F.c = []; F.ln = []; F.l = 0; F.fix = []; F.top = false; scopes = [{}]; loops = []; tries = -1; lastLine = -1; }
function end_fn() { emit1(OP.CONST, kon(null)); emit(OP.RET); }

function compile(path, src) {
  for (let i = 0; i < len(OPL); i += 1) { OP[OPL[i]] = i; } for (let i = 0; i < len(BIL); i += 1) { BI[BIL[i]] = i; }
  load(path, src); push(TK, 0); push(TV, ""); push(TL, len(TL) > 0 ? TL[len(TL) - 1] : 1);
  // 先登记所有函数与全局变量，允许先用后写
  push(funcs, { n: "main", a: 0 }); let d = 0; let n = len(TK); let bodies = [];
  for (let i = 0; i < n; i += 1) {
    let k = TK[i];
    if (k == 5) { let t = TV[i]; if (t == "(" || t == "[" || t == "{") { d += 1; } else if (t == ")" || t == "]" || t == "}") { d -= 1; } continue; }
    if (k != 2 || d != 0) { continue; }
    if (TV[i] == "fn" && TK[i + 1] == 1) {
      p = i + 1; let name = TV[p]; if (fmap[name] != null) { fail("重复定义函数 " + name); }
      let a = 0; let q = i + 3; while (TV[q] != ")" && TK[q] != 0) { if (TK[q] == 1) { a += 1; } q += 1; }
      fmap[name] = len(funcs); push(funcs, { n: name, a: a });
    }
    if (TV[i] == "let") { p = i + 1; let q = p; let e = 0; let want = true;
      while (TK[q] != 0) { if (want && TK[q] == 1) { let name = TV[q]; if (gmap[name] == null) { gmap[name] = gcount; gcount += 1; } want = false; }
        if (TK[q] == 5) { let t = TV[q]; if (t == "(" || t == "[" || t == "{") { e += 1; } if (t == ")" || t == "]" || t == "}") { e -= 1; } if (e == 0 && t == ",") { want = true; } if (e == 0 && t == ";") { break; } }
        if (e == 0 && TK[q] == 2 && (TV[q] == "fn" || (TV[q] == "let" ))) { break; } q += 1; } }
  }
  // 顶层语句组成 main，函数各自生成
  p = 0; let mainF = funcs[0]; begin_fn("main", 0); mainF.top = true; let saved = null;
  while (TK[p] != 0) {
    if (isk("fn")) {
      let ms = [scopes, lastLine]; p += 1; let name = ident(); begin_fn(name, fmap[name]); expect("(");
      while (!isp(")")) { declare(ident()); if (!take(",")) { break; } } expect(")"); block(); p -= 1; end_fn(); p += 1;
      F = mainF; scopes = ms[0]; lastLine = -1; loops = []; tries = -1;
    } else { stmt(); }
  }
  // 若定义了 main 函数以外的入口 start()，顶层语句执行完后自动调用
  if (fmap.start != null) { emit2(OP.CALL, fmap.start, 0); emit(OP.RET); } else { end_fn(); }
  let out = []; for (let f of funcs) { push(out, { n: f.n, a: f.a, l: f.l, c: f.c, ln: f.ln }); }
  return json({ nl: 1, name: path, files: files, deps: deps, g: gcount, k: consts, fn: out });
}

function start() {
  let a = sys("args"); let src = a.src; if (src == null) { src = sys("read", a.path); }
  return compile(a.path, src);
}
