/* 运行时库：纯内置函数（不产生系统调用，不阻塞），按结果规模计内存 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var VBi = NOS.VBi, VNs = NOS.VNs;

  NOS.chargeMem = function (task, n) { task.mem += n; };

  function bi(name, fn) { return new VBi(name, fn, true); }
  function A(args, i) { var v = args[i]; return v === undefined ? 0 : v; }
  function num(v) { return typeof v === 'number' ? v : Number(v); }

  function mkNs(name, props) { return new VNs(name, props); }

  // ---------- Math ----------
  var MathNs = mkNs('Math', {
    floor: bi('Math.floor', function (t, a) { return Math.floor(num(a[0])); }),
    ceil: bi('Math.ceil', function (t, a) { return Math.ceil(num(a[0])); }),
    round: bi('Math.round', function (t, a) { return Math.round(num(a[0])); }),
    abs: bi('Math.abs', function (t, a) { return Math.abs(num(a[0])); }),
    sqrt: bi('Math.sqrt', function (t, a) { return Math.sqrt(num(a[0])); }),
    sin: bi('Math.sin', function (t, a) { return Math.sin(num(a[0])); }),
    cos: bi('Math.cos', function (t, a) { return Math.cos(num(a[0])); }),
    tan: bi('Math.tan', function (t, a) { return Math.tan(num(a[0])); }),
    atan: bi('Math.atan', function (t, a) { return Math.atan(num(a[0])); }),
    atan2: bi('Math.atan2', function (t, a) { return Math.atan2(num(a[0]), num(a[1])); }),
    asin: bi('Math.asin', function (t, a) { return Math.asin(num(a[0])); }),
    acos: bi('Math.acos', function (t, a) { return Math.acos(num(a[0])); }),
    exp: bi('Math.exp', function (t, a) { return Math.exp(num(a[0])); }),
    log: bi('Math.log', function (t, a) { return Math.log(num(a[0])); }),
    pow: bi('Math.pow', function (t, a) { return Math.pow(num(a[0]), num(a[1])); }),
    min: bi('Math.min', function (t, a) { var m = Infinity; for (var i = 0; i < a.length; i++) { var v = num(a[i]); if (v < m) m = v; } return m; }),
    max: bi('Math.max', function (t, a) { var m = -Infinity; for (var i = 0; i < a.length; i++) { var v = num(a[i]); if (v > m) m = v; } return m; }),
    sign: bi('Math.sign', function (t, a) { var v = num(a[0]); return v > 0 ? 1 : (v < 0 ? -1 : 0); }),
    tanh: bi('Math.tanh', function (t, a) { return Math.tanh(num(a[0])); }),
    log10: bi('Math.log10', function (t, a) { return Math.log(num(a[0])) / Math.LN10; }),
    // 随机数不是纯函数：不能参与常量折叠
    random: new VBi('Math.random', function (t, a) { return Math.random(); }, false),
    PI: Math.PI, E: Math.E, LN10: Math.LN10, LN2: Math.LN2, LOG10E: Math.LOG10E, SQRT2: Math.SQRT2
  });

  // ---------- JSON ----------
  function jsonSafe(v) {
    if (v === null || v === undefined) return null;
    var t = typeof v;
    if (t === 'number' || t === 'string' || t === 'boolean') return v;
    if (Array.isArray(v)) { var r = []; for (var i = 0; i < v.length; i++) r.push(jsonSafe(v[i])); return r; }
    if (v instanceof NOS.VFn || v instanceof VBi || v instanceof NOS.VFrame) return null;
    var o = {};
    for (var k in v) o[k] = jsonSafe(v[k]);
    return o;
  }
  var JSONNs = mkNs('JSON', {
    stringify: bi('JSON.stringify', function (t, a) {
      var s = JSON.stringify(jsonSafe(a[0]));
      NOS.chargeMem(t, 24 + (s ? s.length * 2 : 0));
      return s;
    }),
    parse: bi('JSON.parse', function (t, a) {
      var v = JSON.parse(String(a[0]));
      NOS.chargeMem(t, NOS.sizeOf(v, 2));
      return v;
    })
  });

  var ObjectNs = mkNs('Object', {
    keys: bi('Object.keys', function (t, a) {
      var v = a[0], r = [];
      if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) r.push(String(i)); }
      else if (v && typeof v === 'object') { for (var k in v) r.push(k); }
      NOS.chargeMem(t, 32 + r.length * 16);
      return r;
    })
  });
  var ArrayNs = mkNs('Array', {
    isArray: bi('Array.isArray', function (t, a) { return Array.isArray(a[0]); })
  });

  // ---------- 字符串方法 ----------
  var STR = {
    charAt: bi('charAt', function (t, a, s) { return s.charAt(A(a, 0)); }),
    charCodeAt: bi('charCodeAt', function (t, a, s) { return s.charCodeAt(A(a, 0)); }),
    indexOf: bi('indexOf', function (t, a, s) { return s.indexOf(String(a[0]), a[1] === undefined ? 0 : a[1]); }),
    lastIndexOf: bi('lastIndexOf', function (t, a, s) { return s.lastIndexOf(String(a[0])); }),
    substring: bi('substring', function (t, a, s) {
      var r = a[1] === undefined ? s.substring(A(a, 0)) : s.substring(A(a, 0), A(a, 1));
      NOS.chargeMem(t, 24 + r.length * 2); return r;
    }),
    slice: bi('slice', function (t, a, s) {
      var r = a[1] === undefined ? s.slice(A(a, 0)) : s.slice(A(a, 0), A(a, 1));
      NOS.chargeMem(t, 24 + r.length * 2); return r;
    }),
    split: bi('split', function (t, a, s) {
      var r = a[0] === undefined ? [s] : s.split(String(a[0]));
      NOS.chargeMem(t, 32 + r.length * 16 + r.length * 24);
      return r;
    }),
    toUpperCase: bi('toUpperCase', function (t, a, s) { var r = s.toUpperCase(); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    toLowerCase: bi('toLowerCase', function (t, a, s) { var r = s.toLowerCase(); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    trim: bi('trim', function (t, a, s) { var r = s.trim(); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    replace: bi('replace', function (t, a, s) { var r = s.split(String(a[0])).join(String(a[1])); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    startsWith: bi('startsWith', function (t, a, s) { return s.indexOf(String(a[0])) === 0; }),
    endsWith: bi('endsWith', function (t, a, s) { var x = String(a[0]); return s.length >= x.length && s.substring(s.length - x.length) === x; }),
    includes: bi('includes', function (t, a, s) { return s.indexOf(String(a[0])) >= 0; }),
    repeat: bi('repeat', function (t, a, s) { var r = ''; for (var i = 0; i < A(a, 0); i++) r += s; NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    padStart: bi('padStart', function (t, a, s) {
      var n = A(a, 0), c = a[1] === undefined ? ' ' : String(a[1]);
      var r = s; while (r.length < n) r = c + r;
      NOS.chargeMem(t, 24 + r.length * 2); return r;
    }),
    concat: bi('concat', function (t, a, s) { var r = s; for (var i = 0; i < a.length; i++) r += String(a[i]); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    toString: bi('toString', function (t, a, s) { return s; })
  };

  // ---------- 数组方法 ----------
  var ARR = {
    push: bi('push', function (t, a, arr) { for (var i = 0; i < a.length; i++) arr.push(a[i]); NOS.chargeMem(t, a.length * 16); return arr.length; }),
    pop: bi('pop', function (t, a, arr) { return arr.pop(); }),
    shift: bi('shift', function (t, a, arr) { return arr.shift(); }),
    unshift: bi('unshift', function (t, a, arr) { for (var i = a.length - 1; i >= 0; i--) arr.unshift(a[i]); return arr.length; }),
    slice: bi('slice', function (t, a, arr) {
      var r = a[1] === undefined ? arr.slice(A(a, 0)) : arr.slice(A(a, 0), A(a, 1));
      NOS.chargeMem(t, 32 + r.length * 16); return r;
    }),
    splice: bi('splice', function (t, a, arr) {
      var r = arr.splice(A(a, 0), a[1] === undefined ? arr.length : A(a, 1));
      NOS.chargeMem(t, 32 + r.length * 16); return r;
    }),
    indexOf: bi('indexOf', function (t, a, arr) { for (var i = 0; i < arr.length; i++) if (arr[i] === a[0]) return i; return -1; }),
    lastIndexOf: bi('lastIndexOf', function (t, a, arr) { for (var i = arr.length - 1; i >= 0; i--) if (arr[i] === a[0]) return i; return -1; }),
    includes: bi('includes', function (t, a, arr) { return arr.indexOf(a[0]) >= 0; }),
    join: bi('join', function (t, a, arr) {
      var sep = a[0] === undefined ? ',' : String(a[0]);
      var r = '';
      for (var i = 0; i < arr.length; i++) { if (i) r += sep; r += str(arr[i]); }
      NOS.chargeMem(t, 24 + r.length * 2); return r;
    }),
    concat: bi('concat', function (t, a, arr) {
      var r = arr.slice();
      for (var i = 0; i < a.length; i++) { if (Array.isArray(a[i])) for (var j = 0; j < a[i].length; j++) r.push(a[i][j]); else r.push(a[i]); }
      NOS.chargeMem(t, 32 + r.length * 16); return r;
    }),
    reverse: bi('reverse', function (t, a, arr) { arr.reverse(); return arr; }),
    sort: bi('sort', function (t, a, arr) {
      arr.sort(function (x, y) {
        var nx = typeof x === 'number', ny = typeof y === 'number';
        if (nx && ny) return x - y;
        return String(x) < String(y) ? -1 : (String(x) > String(y) ? 1 : 0);
      });
      return arr;
    }),
    fill: bi('fill', function (t, a, arr) { for (var i = 0; i < arr.length; i++) arr[i] = a[0]; return arr; }),
    // 带回调的方法：回调是程序里的函数，由虚拟机同步调用（不是纯函数）
    map: new VBi('map', function (t, a, arr) {
      var r = [];
      for (var i = 0; i < arr.length; i++) r.push(NOS.vm.callSync(t, a[0], [arr[i], i, arr], 20000));
      NOS.chargeMem(t, 32 + r.length * 16); return r;
    }, false),
    forEach: new VBi('forEach', function (t, a, arr) {
      for (var i = 0; i < arr.length; i++) NOS.vm.callSync(t, a[0], [arr[i], i, arr], 20000);
      return undefined;
    }, false),
    filter: new VBi('filter', function (t, a, arr) {
      var r = [];
      for (var i = 0; i < arr.length; i++) if (NOS.vm.truthy(NOS.vm.callSync(t, a[0], [arr[i], i, arr], 20000))) r.push(arr[i]);
      NOS.chargeMem(t, 32 + r.length * 16); return r;
    }, false),
    toString: bi('toString', function (t, a, arr) { return str(arr); })
  };

  var NUM = {
    toFixed: bi('toFixed', function (t, a, v) { var r = v.toFixed(A(a, 0)); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    toString: bi('toString', function (t, a, v) { return a[0] === undefined ? String(v) : v.toString(a[0]); })
  };

  function str(v) {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return numStr(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v)) { var r = ''; for (var i = 0; i < v.length; i++) { if (i) r += ','; r += str(v[i]); } return r; }
    if (v instanceof NOS.VFn) return 'function ' + v.n;
    if (v instanceof VBi) return 'builtin ' + v.n;
    if (v instanceof NOS.VFrame) return '[frame]';
    if (v instanceof NOS.VTaskRef) return '[task ' + v.tid + ']';
    var s = '{', first = true;
    for (var k in v) { if (!first) s += ','; first = false; s += k + ':' + str(v[k]); }
    return s + '}';
  }
  function numStr(v) {
    if (v !== v) return 'NaN';
    if (v === Infinity) return 'Infinity';
    if (v === -Infinity) return '-Infinity';
    if (v === Math.floor(v) && Math.abs(v) < 1e15) return String(v);
    return String(v);
  }
  NOS.toStr = str;

  function getMethod(recv, key) {
    if (typeof recv === 'string') return STR[key];
    if (Array.isArray(recv)) return ARR[key];
    if (typeof recv === 'number') return NUM[key];
    return null;
  }
  NOS.getMethod = getMethod;

  var GLOBALS = {
    Math: MathNs, JSON: JSONNs, Object: ObjectNs, Array: ArrayNs,
    String: bi('String', function (t, a) { var r = str(a[0]); NOS.chargeMem(t, 24 + r.length * 2); return r; }),
    Number: bi('Number', function (t, a) { return Number(a[0]); }),
    Boolean: bi('Boolean', function (t, a) { return !!a[0]; }),
    parseInt: bi('parseInt', function (t, a) { return parseInt(a[0], a[1] === undefined ? 10 : a[1]); }),
    parseFloat: bi('parseFloat', function (t, a) { return parseFloat(a[0]); }),
    isNaN: bi('isNaN', function (t, a) { return typeof a[0] === 'number' && a[0] !== a[0]; }),
    isFinite: bi('isFinite', function (t, a) { return typeof a[0] === 'number' && a[0] === a[0] && a[0] !== Infinity && a[0] !== -Infinity; })
  };
  NOS.GLOBAL_BUILTINS = GLOBALS;
  NOS.NS = { Math: MathNs, JSON: JSONNs, Object: ObjectNs, Array: ArrayNs };
})(typeof window !== 'undefined' ? window : globalThis);
