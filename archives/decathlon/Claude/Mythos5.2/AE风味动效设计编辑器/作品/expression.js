// A small expression language: arithmetic, comparisons, vectors and whitelisted property access.
const unary = { "-": (x) => -x, "+": (x) => +x, "!": (x) => !x };
const op = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "%": (a, b) => a % b,
  "**": (a, b) => a ** b,
  ">": (a, b) => a > b,
  "<": (a, b) => a < b,
  ">=": (a, b) => a >= b,
  "<=": (a, b) => a <= b,
  "==": (a, b) => a == b,
  "!=": (a, b) => a != b,
  "===": (a, b) => a === b,
  "!==": (a, b) => a !== b,
  "&&": (a, b) => a && b,
  "||": (a, b) => a || b,
};
const prec = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "===": 3,
  "!==": 3,
  ">": 4,
  "<": 4,
  ">=": 4,
  "<=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "%": 6,
  "**": 7,
};
const safeMath = Object.fromEntries(
  Object.getOwnPropertyNames(Math)
    .filter((k) => k !== "random")
    .map((k) => [k, Math[k]]),
);
function member(o, k) {
  if (o == null) throw Error("无法读取空引用");
  if (
    [
      "__proto__",
      "prototype",
      "constructor",
      "caller",
      "callee",
      "arguments",
      "toString",
      "valueOf",
    ].includes(String(k)) ||
    typeof o === "function"
  )
    throw Error("不支持的属性 " + k);
  if (
    Array.isArray(o) &&
    !(
      String(k).match(/^\d+$/) ||
      ["x", "y", "z", "length", "valueAtTime"].includes(k)
    )
  )
    throw Error("未知向量属性 " + k);
  let v = o[k];
  if (v === undefined) throw Error("未知属性 " + k);
  return v;
}
export function compileExpression(source) {
  let s = source.trim().replace(/;$/, ""),
    i = 0,
    tokens = [];
  let re =
    /\s*(?:(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([A-Za-z_$][A-Za-z_$\d]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(===|!==|\*\*|&&|\|\||==|!=|<=|>=|[+\-*/%<>()\[\],.!?:]))/gy;
  while (i < s.length) {
    re.lastIndex = i;
    let m = re.exec(s);
    if (!m) throw Error("表达式语法错误，位置 " + (i + 1));
    i = re.lastIndex;
    tokens.push(
      m[1]
        ? { n: +m[1] }
        : m[2]
          ? { id: m[2] }
          : m[3]
            ? { str: m[3].slice(1, -1).replace(/\\(["'\\])/g, "$1") }
            : m[4],
    );
  }
  i = 0;
  const peek = () => tokens[i],
    eat = (a) => {
      if (peek() !== a) throw Error("缺少 " + a);
      i++;
    };
  function args(end) {
    let xs = [];
    if (peek() !== end) {
      xs.push(expr(0));
      while (peek() === ",") {
        i++;
        xs.push(expr(0));
      }
    }
    eat(end);
    return xs;
  }
  function atom() {
    let t = tokens[i++],
      node;
    if (t in unary && typeof t === "string") {
      let a = atom();
      node = (env) => unary[t](a(env));
    } else if (t === "(") {
      node = expr(0);
      eat(")");
    } else if (t === "[") {
      let xs = args("]");
      node = (env) => xs.map((f) => f(env));
    } else if (t && typeof t === "object") {
      if ("n" in t) node = () => t.n;
      else if ("str" in t) node = () => t.str;
      else
        node = (env) => {
          if (!Object.hasOwn(env, t.id)) throw Error("未知标识 " + t.id);
          return env[t.id];
        };
    } else throw Error("需要数值或属性");
    while (true) {
      let a = node;
      if (peek() === ".") {
        i++;
        let n = tokens[i++]?.id;
        if (!n) throw Error("缺少属性名");
        node = (env) => member(a(env), n);
      } else if (peek() === "[") {
        i++;
        let k = expr(0);
        eat("]");
        node = (env) => member(a(env), k(env));
      } else if (peek() === "(") {
        i++;
        let xs = args(")");
        node = (env) => {
          let f = a(env);
          if (typeof f !== "function") throw Error("该值不可调用");
          return f(...xs.map((x) => x(env)));
        };
      } else break;
    }
    return node;
  }
  function expr(min) {
    let left = atom();
    while (
      typeof peek() === "string" &&
      (prec[peek()] || 0) >= min &&
      prec[peek()]
    ) {
      let t = tokens[i++],
        a = left,
        b = expr(prec[t] + (t === "**" ? 0 : 1));
      left = (env) => op[t](a(env), b(env));
    }
    if (min === 0 && peek() === "?") {
      i++;
      let a = left,
        b = expr(0);
      eat(":");
      let c = expr(0);
      left = (env) => (a(env) ? b(env) : c(env));
    }
    return left;
  }
  let ast = expr(0);
  if (i !== tokens.length) throw Error("表达式末尾存在多余内容");
  return (
    time,
    value,
    wiggle,
    loopOut,
    linear,
    ease,
    thisComp,
    thisLayer,
    transform,
    valueAtTime,
    sin,
    cos,
  ) =>
    ast({
      time,
      value,
      wiggle,
      loopOut,
      linear,
      ease,
      thisComp,
      thisLayer,
      transform,
      valueAtTime,
      sin,
      cos,
      Math: safeMath,
      true: true,
      false: false,
    });
}
