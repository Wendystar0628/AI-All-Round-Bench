// K 语言编译器 —— 用 K 语言自身写成的编译器程序。
// 它把 K 语言源文件（.k）编译成虚拟机可执行的指令表（.kc，内容为 JSON 文本）。
// 本文件由引导编译器（tools/kc.js）编译后随系统交付为 /sys/compiler.kc，
// 系统启动后由内核程序调用；修改本文件并“重新编译编译器”后，此后启动的程序都使用新编译器。

let toks = [];
let pos = 0;
let code = [];
let funcs = [];
let fnIndex = {};
let globals = [];
let globalIndex = {};
let scope = null;
let loops = [];
let funcDefs = [];
let err = null;
let srcText = "";

let BUILTINS = ["len","push","pop","insert","remove","slice","keys","values","has","del","type","str","num",
  "clone","floor","ceil","round","abs","min","max","sqrt","sin","cos","atan2","pow","rand","randint",
  "sub","idx","ridx","split","join","replace","upper","lower","trim","char","code","starts","ends",
  "json","unjson","sort","reverse","concat","contains","find","range","sum","obj","arr","pad","fmt"];

let TWO = ["==","!=","<=",">=","&&","||"];

func isDigit(c) { return code2(c) >= 48 && code2(c) <= 57; }
func code2(c) { return code(c); }
func isIdStart(c) {
  let n = code(c);
  return (n >= 97 && n <= 122) || (n >= 65 && n <= 90) || n == 95 || n == 36;
}
func isIdChar(c) { return isIdStart(c) || isDigit(c); }
func isKwWord(w) {
  return w == "let" || w == "var" || w == "func" || w == "if" || w == "else" || w == "while" ||
    w == "for" || w == "break" || w == "continue" || w == "return" || w == "true" || w == "false" || w == "null";
}

func tokenize(src) {
  let out = [];
  let i = 0;
  let line = 1;
  let n = len(src);
  while (i < n) {
    let c = sub(src, i, i + 1);
    if (c == "\n") { line = line + 1; i = i + 1; continue; }
    if (c == " " || c == "\t" || c == "\r") { i = i + 1; continue; }
    if (c == "/" && sub(src, i + 1, i + 2) == "/") {
      while (i < n && sub(src, i, i + 1) != "\n") { i = i + 1; }
      continue;
    }
    if (c == "/" && sub(src, i + 1, i + 2) == "*") {
      i = i + 2;
      while (i < n && !(sub(src, i, i + 1) == "*" && sub(src, i + 1, i + 2) == "/")) {
        if (sub(src, i, i + 1) == "\n") { line = line + 1; }
        i = i + 1;
      }
      i = i + 2;
      continue;
    }
    if (isDigit(c)) {
      let j = i;
      while (j < n && (isDigit(sub(src, j, j + 1)) || sub(src, j, j + 1) == ".")) { j = j + 1; }
      push(out, ["num", num(sub(src, i, j)), line]);
      i = j;
      continue;
    }
    if (c == "\"") {
      let j = i + 1;
      let s = "";
      while (j < n && sub(src, j, j + 1) != "\"") {
        let ch = sub(src, j, j + 1);
        if (ch == "\\") {
          let e = sub(src, j + 1, j + 2);
          if (e == "n") { s = s + "\n"; }
          else { if (e == "t") { s = s + "\t"; }
          else { if (e == "r") { s = s + "\r"; }
          else { if (e == "\"") { s = s + "\""; }
          else { if (e == "\\") { s = s + "\\"; }
          else { s = s + e; } } } } }
          j = j + 2;
        } else {
          if (ch == "\n") { line = line + 1; }
          s = s + ch;
          j = j + 1;
        }
      }
      push(out, ["str", s, line]);
      i = j + 1;
      continue;
    }
    if (isIdStart(c)) {
      let j = i;
      while (j < n && isIdChar(sub(src, j, j + 1))) { j = j + 1; }
      let w = sub(src, i, j);
      if (isKwWord(w)) { push(out, ["kw", w, line]); } else { push(out, ["id", w, line]); }
      i = j;
      continue;
    }
    let two = sub(src, i, i + 2);
    if (contains(TWO, two)) { push(out, ["op", two, line]); i = i + 2; continue; }
    push(out, ["op", c, line]);
    i = i + 1;
  }
  push(out, ["eof", "", line]);
  return out;
}

func peek(k) { return toks[pos + k]; }
func nextTok() { let t = toks[pos]; pos = pos + 1; return t; }
func isOp(t, v) { return t[0] == "op" && t[1] == v; }
func isKw(t, v) { return t[0] == "kw" && t[1] == v; }
func fail(msg) {
  if (err == null) {
    let ln = 0;
    if (pos < len(toks)) { ln = toks[pos][2]; }
    err = msg + "（第 " + ln + " 行）";
  }
}
func expectOp(v) {
  if (!isOp(peek(0), v)) { fail("缺少 " + v); return; }
  pos = pos + 1;
}
func expectId() {
  let t = peek(0);
  if (t[0] != "id") { fail("需要标识符"); return ""; }
  pos = pos + 1;
  return t[1];
}
func emit0(op) { push(code, [op]); return len(code) - 1; }
func emit1(op, a) { push(code, [op, a]); return len(code) - 1; }
func emit2(op, a, b) { push(code, [op, a, b]); return len(code) - 1; }

func declare(name) {
  if (scope["isMain"]) {
    if (!has(globalIndex, name)) { globalIndex[name] = len(globals); push(globals, name); }
    return;
  }
  if (find(scope["locals"], name) < 0) { push(scope["locals"], name); }
}
func lookup(name) {
  if (!scope["isMain"]) {
    let i = find(scope["locals"], name);
    if (i >= 0) { return {"k": "name", "slot": scope["nargs"] + i}; }
    let p = find(scope["params"], name);
    if (p >= 0) { return {"k": "name", "slot": p}; }
  }
  if (has(globalIndex, name)) { return {"k": "name", "g": globalIndex[name]}; }
  return null;
}

func parsePrimary() {
  if (err != null) { return {"k": "const", "v": null}; }
  let t = nextTok();
  if (t[0] == "num" || t[0] == "str") { return {"k": "const", "v": t[1]}; }
  if (isKw(t, "true")) { return {"k": "const", "v": true}; }
  if (isKw(t, "false")) { return {"k": "const", "v": false}; }
  if (isKw(t, "null")) { return {"k": "const", "v": null}; }
  if (t[0] == "id") {
    if (isOp(peek(0), "(") && (has(fnIndex, t[1]) || t[1] == "syscall" || contains(BUILTINS, t[1]))) {
      return {"k": "fname", "name": t[1]};
    }
    let d = lookup(t[1]);
    if (d == null) { fail("未定义的变量 " + t[1]); return {"k": "const", "v": null}; }
    d["name"] = t[1];
    return d;
  }
  if (isOp(t, "(")) { let d = parseExpr(); expectOp(")"); return d; }
  if (isOp(t, "[")) {
    let items = [];
    if (!isOp(peek(0), "]")) {
      while (err == null) {
        push(items, parseExpr());
        if (isOp(peek(0), ",")) { pos = pos + 1; continue; }
        break;
      }
    }
    expectOp("]");
    return {"k": "arr", "items": items};
  }
  if (isOp(t, "{")) {
    let pairs = [];
    if (!isOp(peek(0), "}")) {
      while (err == null) {
        let kt = nextTok();
        let key = null;
        if (kt[0] == "str" || kt[0] == "num") { key = {"k": "const", "v": str(kt[1])}; }
        else { if (kt[0] == "id") { key = {"k": "const", "v": kt[1]}; }
        else { fail("对象键必须是字符串或标识符"); key = {"k": "const", "v": ""}; } }
        expectOp(":");
        push(pairs, [key, parseExpr()]);
        if (isOp(peek(0), ",")) { pos = pos + 1; continue; }
        break;
      }
    }
    expectOp("}");
    return {"k": "obj", "pairs": pairs};
  }
  if (isOp(t, "-")) { return {"k": "un", "op": "NEG", "v": parseUnary()}; }
  if (isOp(t, "!")) { return {"k": "un", "op": "NOT", "v": parseUnary()}; }
  fail("无法识别的表达式");
  return {"k": "const", "v": null};
}

func parseUnary() {
  if (err != null) { return {"k": "const", "v": null}; }
  if (isOp(peek(0), "-")) { pos = pos + 1; return {"k": "un", "op": "NEG", "v": parseUnary()}; }
  if (isOp(peek(0), "!")) { pos = pos + 1; return {"k": "un", "op": "NOT", "v": parseUnary()}; }
  return parsePostfix();
}

func parsePostfix() {
  let d = parsePrimary();
  while (err == null) {
    let t = peek(0);
    if (isOp(t, "[")) { pos = pos + 1; let kd = parseExpr(); expectOp("]"); d = {"k": "idx", "obj": d, "key": kd}; continue; }
    if (isOp(t, ".")) { pos = pos + 1; let nm = expectId(); d = {"k": "idx", "obj": d, "key": {"k": "const", "v": nm}}; continue; }
    if (isOp(t, "(")) {
      pos = pos + 1;
      let args = [];
      if (!isOp(peek(0), ")")) {
        while (err == null) {
          push(args, parseExpr());
          if (isOp(peek(0), ",")) { pos = pos + 1; continue; }
          break;
        }
      }
      expectOp(")");
      d = {"k": "call", "fn": d, "args": args};
      continue;
    }
    break;
  }
  return d;
}

func binMatch(level, v) {
  if (level == 0) { return v == "||"; }
  if (level == 1) { return v == "&&"; }
  if (level == 2) { return v == "==" || v == "!="; }
  if (level == 3) { return v == "<" || v == "<=" || v == ">" || v == ">="; }
  if (level == 4) { return v == "+" || v == "-"; }
  return v == "*" || v == "/" || v == "%";
}

func parseBin(level) {
  if (err != null) { return {"k": "const", "v": null}; }
  if (level >= 6) { return parseUnary(); }
  let left = parseBin(level + 1);
  while (err == null) {
    let t = peek(0);
    if (t[0] != "op") { break; }
    if (!binMatch(level, t[1])) { break; }
    pos = pos + 1;
    let right = parseBin(level + 1);
    left = {"k": "bin", "op": t[1], "l": left, "r": right};
  }
  return left;
}

func parseExpr() { return parseAssign(); }

func parseTernary() {
  let c = parseBin(0);
  if (err != null) { return c; }
  if (isOp(peek(0), "?")) {
    pos = pos + 1;
    let a = parseTernary();
    expectOp(":");
    let b = parseTernary();
    return {"k": "tern", "c": c, "a": a, "b": b};
  }
  return c;
}

func parseAssign() {
  let d = parseTernary();
  if (err != null) { return d; }
  if (isOp(peek(0), "=")) {
    pos = pos + 1;
    let v = parseAssign();
    if (d["k"] == "name" || d["k"] == "idx") { return {"k": "assign", "target": d, "value": v}; }
    fail("赋值目标无效");
  }
  return d;
}

func binOpName(op) {
  if (op == "+") { return "ADD"; }
  if (op == "-") { return "SUB"; }
  if (op == "*") { return "MUL"; }
  if (op == "/") { return "DIV"; }
  if (op == "%") { return "MOD"; }
  if (op == "==") { return "EQ"; }
  if (op == "!=") { return "NE"; }
  if (op == "<") { return "LT"; }
  if (op == "<=") { return "LE"; }
  if (op == ">") { return "GT"; }
  return "GE";
}

func emitDesc(d) {
  if (err != null) { return; }
  let k = d["k"];
  if (k == "const") { emit1("PUSH", d["v"]); return; }
  if (k == "name") {
    if (has(d, "g")) { emit1("GLOAD", d["g"]); } else { emit1("LOAD", d["slot"]); }
    return;
  }
  if (k == "idx") { emitDesc(d["obj"]); emitDesc(d["key"]); emit0("IDX"); return; }
  if (k == "un") { emitDesc(d["v"]); emit0(d["op"]); return; }
  if (k == "arr") {
    let items = d["items"];
    let i = 0;
    while (i < len(items)) { emitDesc(items[i]); i = i + 1; }
    emit1("NEWARR", len(items));
    return;
  }
  if (k == "obj") {
    let pairs = d["pairs"];
    let i = 0;
    while (i < len(pairs)) { emitDesc(pairs[i][0]); emitDesc(pairs[i][1]); i = i + 1; }
    emit1("NEWOBJ", len(pairs));
    return;
  }
  if (k == "call") {
    let args = d["args"];
    let fname = null;
    if (d["fn"]["k"] == "name" || d["fn"]["k"] == "fname") { fname = d["fn"]["name"]; }
    if (fname == "syscall") {
      // 系统调用的名字是指令的操作数，不入栈；否则会在调用者栈上留下多余的值
      if (len(args) > 0 && args[0]["k"] == "const") {
        let j = 1;
        while (j < len(args)) { emitDesc(args[j]); j = j + 1; }
        emit2("SYSCALL", str(args[0]["v"]), len(args) - 1);
      }
      else { fail("syscall 的第一个参数必须是字符串常量"); }
    } else {
      let i = 0;
      while (i < len(args)) { emitDesc(args[i]); i = i + 1; }
      if (fname != null && has(fnIndex, fname)) { emit2("CALL", fnIndex[fname], len(args)); }
      else { if (fname != null) { emit2("BUILTIN", fname, len(args)); }
      else { fail("只能调用具名函数"); } }
    }
    return;
  }
  if (k == "bin") {
    let op = d["op"];
    if (op == "&&") {
      emitDesc(d["l"]);
      emit0("DUP");
      let j1 = emit1("JZ", 0);
      emit0("POP");
      emitDesc(d["r"]);
      code[j1][1] = len(code);
    } else {
      if (op == "||") {
        emitDesc(d["l"]);
        emit0("DUP");
        let j1 = emit1("JNZ", 0);
        emit0("POP");
        emitDesc(d["r"]);
        code[j1][1] = len(code);
      } else {
        emitDesc(d["l"]);
        emitDesc(d["r"]);
        emit0(binOpName(op));
      }
    }
    return;
  }
  if (k == "tern") {
    emitDesc(d["c"]);
    let j1 = emit1("JZ", 0);
    emitDesc(d["a"]);
    let j2 = emit1("JMP", 0);
    code[j1][1] = len(code);
    emitDesc(d["b"]);
    code[j2][1] = len(code);
    return;
  }
  if (k == "assign") {
    let t = d["target"];
    if (t["k"] == "name") {
      emitDesc(d["value"]);
      if (has(t, "g")) { emit1("GSTORE", t["g"]); } else { emit1("STORE", t["slot"]); }
    } else {
      emitDesc(t["obj"]);
      emitDesc(t["key"]);
      emitDesc(d["value"]);
      emit0("SIDX");
    }
    return;
  }
  fail("无法生成的表达式");
}

func parseBlock() {
  expectOp("{");
  while (err == null && !isOp(peek(0), "}")) {
    if (peek(0)[0] == "eof") { fail("缺少 }"); return; }
    parseStmt();
  }
  expectOp("}");
}

func declareAndStore() {
  pos = pos + 1;
  let nm = expectId();
  declare(nm);
  let d = lookup(nm);
  if (isOp(peek(0), "=")) { pos = pos + 1; emitDesc(parseExpr()); }
  else { emit1("PUSH", null); }
  if (d != null && has(d, "g")) { emit1("GSTORE", d["g"]); }
  else { if (d != null) { emit1("STORE", d["slot"]); } }
}

func parseStmt() {
  if (err != null) { return; }
  let t = peek(0);
  if (isKw(t, "let") || isKw(t, "var")) { declareAndStore(); expectOp(";"); return; }
  if (isKw(t, "if")) {
    pos = pos + 1;
    expectOp("(");
    emitDesc(parseExpr());
    expectOp(")");
    let jz = emit1("JZ", 0);
    parseBlock();
    if (isKw(peek(0), "else")) {
      pos = pos + 1;
      let jmp = emit1("JMP", 0);
      code[jz][1] = len(code);
      if (isKw(peek(0), "if")) { parseStmt(); } else { parseBlock(); }
      code[jmp][1] = len(code);
    } else {
      code[jz][1] = len(code);
    }
    return;
  }
  if (isKw(t, "while")) {
    pos = pos + 1;
    expectOp("(");
    let start = len(code);
    emitDesc(parseExpr());
    expectOp(")");
    let jz = emit1("JZ", 0);
    let lp = {"breaks": [], "conts": []};
    push(loops, lp);
    parseBlock();
    pop(loops);
    emit1("JMP", start);
    code[jz][1] = len(code);
    let i = 0;
    while (i < len(lp["breaks"])) { code[lp["breaks"][i]][1] = len(code); i = i + 1; }
    i = 0;
    while (i < len(lp["conts"])) { code[lp["conts"][i]][1] = start; i = i + 1; }
    return;
  }
  if (isKw(t, "for")) { parseForStmt(); return; }
  if (isKw(t, "break")) {
    pos = pos + 1;
    expectOp(";");
    if (len(loops) == 0) { fail("break 只能在循环内使用"); return; }
    push(loops[len(loops) - 1]["breaks"], emit1("JMP", 0));
    return;
  }
  if (isKw(t, "continue")) {
    pos = pos + 1;
    expectOp(";");
    if (len(loops) == 0) { fail("continue 只能在循环内使用"); return; }
    push(loops[len(loops) - 1]["conts"], emit1("JMP", 0));
    return;
  }
  if (isKw(t, "return")) {
    pos = pos + 1;
    if (isOp(peek(0), ";")) { pos = pos + 1; emit1("RET", 0); }
    else { emitDesc(parseExpr()); expectOp(";"); emit1("RET", 1); }
    return;
  }
  if (isOp(t, "{")) { parseBlock(); return; }
  emitDesc(parseExpr());
  emit0("POP");
  expectOp(";");
}

func parseForStmt() {
  pos = pos + 1;
  expectOp("(");
  if (!isOp(peek(0), ";")) {
    if (isKw(peek(0), "let") || isKw(peek(0), "var")) { declareAndStore(); }
    else { emitDesc(parseExpr()); }
  }
  expectOp(";");
  let start = len(code);
  let jz = -1;
  if (!isOp(peek(0), ";")) { emitDesc(parseExpr()); jz = emit1("JZ", 0); }
  expectOp(";");
  let stepStart = pos;
  let depth = 0;
  while (err == null && !(depth == 0 && isOp(peek(0), ")"))) {
    if (isOp(peek(0), "(")) { depth = depth + 1; }
    if (isOp(peek(0), ")")) { depth = depth - 1; }
    if (peek(0)[0] == "eof") { fail("for 缺少 )"); return; }
    pos = pos + 1;
  }
  let stepEnd = pos;
  expectOp(")");
  let lp = {"breaks": [], "conts": []};
  push(loops, lp);
  parseBlock();
  pop(loops);
  let contTarget = len(code);
  let saved = pos;
  pos = stepStart;
  if (stepEnd > stepStart) { emitDesc(parseExpr()); emit0("POP"); }
  pos = saved;
  emit1("JMP", start);
  if (jz >= 0) { code[jz][1] = len(code); }
  let i = 0;
  while (i < len(lp["breaks"])) { code[lp["breaks"][i]][1] = len(code); i = i + 1; }
  i = 0;
  while (i < len(lp["conts"])) { code[lp["conts"][i]][1] = contTarget; i = i + 1; }
}

func preScan() {
  let depth = 0;
  let i = 0;
  let n = len(toks);
  while (i < n && toks[i][0] != "eof") {
    let t = toks[i];
    if (isOp(t, "{")) { depth = depth + 1; i = i + 1; continue; }
    if (isOp(t, "}")) { depth = depth - 1; i = i + 1; continue; }
    if (depth == 0 && isKw(t, "func")) {
      let name = toks[i + 1][1];
      let params = [];
      let j = i + 3;
      while (j < n && !isOp(toks[j], ")")) {
        if (toks[j][0] == "id") { push(params, toks[j][1]); }
        j = j + 1;
      }
      j = j + 1;
      if (!isOp(toks[j], "{")) { fail("函数体缺少 {"); return; }
      let bodyTok = j;
      let d = 0;
      while (j < n) {
        if (isOp(toks[j], "{")) { d = d + 1; }
        else { if (isOp(toks[j], "}")) { d = d - 1; if (d == 0) { break; } } }
        j = j + 1;
      }
      if (has(fnIndex, name)) { fail("重复的函数 " + name); return; }
      fnIndex[name] = len(funcs);
      push(funcs, {"name": name, "args": len(params), "locals": 0, "start": 0, "end": 0});
      push(funcDefs, {"name": name, "params": params, "startTok": i, "bodyTok": bodyTok, "endTok": j + 1});
      i = j + 1;
      continue;
    }
    if (depth == 0 && isKw(t, "let")) {
      let nm = toks[i + 1][1];
      if (!has(globalIndex, nm)) { globalIndex[nm] = len(globals); push(globals, nm); }
      i = i + 2;
      continue;
    }
    i = i + 1;
  }
}

func compileSource(src) {
  srcText = src;
  toks = tokenize(src);
  pos = 0;
  code = [];
  funcs = [];
  fnIndex = {};
  globals = [];
  globalIndex = {};
  loops = [];
  funcDefs = [];
  err = null;
  preScan();
  if (err != null) { return {"ok": false, "err": err}; }
  scope = {"isMain": true, "locals": [], "params": [], "nargs": 0};
  emit1("JMP", 0);
  while (err == null && peek(0)[0] != "eof") {
    let skipped = false;
    let i = 0;
    while (i < len(funcDefs)) {
      if (pos == funcDefs[i]["startTok"]) { pos = funcDefs[i]["endTok"]; skipped = true; break; }
      i = i + 1;
    }
    if (skipped) { continue; }
    parseStmt();
  }
  if (err != null) { return {"ok": false, "err": err}; }
  code[0][1] = len(code);
  let mainEnd = len(code);
  if (has(fnIndex, "main")) {
    push(funcs, {"name": "__globals", "args": 0, "locals": 0, "start": 1, "end": mainEnd});
  } else {
    push(funcs, {"name": "main", "args": 0, "locals": 0, "start": 1, "end": mainEnd});
  }
  let i = 0;
  while (i < len(funcDefs)) {
    let f = funcDefs[i];
    scope = {"isMain": false, "locals": [], "params": f["params"], "nargs": len(f["params"])};
    let start = len(code);
    pos = f["bodyTok"];
    parseBlock();
    emit1("RET", 0);
    let fi = fnIndex[f["name"]];
    funcs[fi] = {"name": f["name"], "args": len(f["params"]), "locals": len(scope["locals"]), "start": start, "end": len(code)};
    i = i + 1;
  }
  if (err != null) { return {"ok": false, "err": err}; }
  let out = {"v": 1, "src": src, "globals": globals, "funcs": funcs, "code": code};
  return {"ok": true, "text": json(out), "ncode": len(code), "nfunc": len(funcs)};
}

// ---- 作为进程运行：等待编译请求消息 ----
// 请求：{"cmd":"compile","src":源文本,"out":输出路径}  响应：{"ok":bool,"err":文本,"ncode":n}
let me = 0;
let myMachine = "";
let reqPid = 0;

func mainLoop() {
  while (true) {
    let msg = syscall("recv");
    if (msg == null) { continue; }
    let m = msg["data"];
    if (m["cmd"] == "compile") {
      let r = compileSource(m["src"]);
      let out = {"job": m["job"], "ok": r["ok"], "err": r["err"], "ncode": r["ncode"], "nfunc": r["nfunc"]};
      if (r["ok"]) {
        let w = syscall("file_write", m["out"], r["text"]);
        if (!w) { out["ok"] = false; out["err"] = "无法写入编译结果"; }
      }
      // 编译结果回复给内核（进程号 0）
      syscall("send", 0, out);
    }
  }
}

me = syscall("self");
myMachine = syscall("machine_id");
mainLoop();
