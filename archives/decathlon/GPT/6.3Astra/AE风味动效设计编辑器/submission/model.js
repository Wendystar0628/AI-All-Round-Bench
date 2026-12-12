"use strict";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  clone = structuredClone,
  clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(x, a)),
  rad = Math.PI / 180,
  uid = () => crypto.randomUUID().slice(0, 10),
  round = (x) => Math.round(x * 1000) / 1000,
  V = T.Vector3,
  M = T.Matrix4,
  vec = (a) => new V(...a),
  mod = (a, b) => ((a % b) + b) % b,
  noise = (x) => mod(Math.sin(x * 127.1 + 311.7) * 43758.5453, 1),
  zip = (a, b, f) =>
    Array.isArray(a)
      ? a.map((x, i) => zip(x, Array.isArray(b) ? b[i] : b, f))
      : Array.isArray(b)
        ? b.map((y) => zip(a, y, f))
        : f(a, b),
  mix = (a, b, k) =>
    zip(a, b, (x, y) =>
      typeof x == "number"
        ? x + (y - x) * k
        : typeof x == "string" && x.startsWith("#")
          ? "#" +
            x
              .slice(1)
              .match(/../g)
              .map((h, i) =>
                Math.round(parseInt(h, 16) * (1 - k) + parseInt(y.slice(1 + i * 2, 3 + i * 2), 16) * k)
                  .toString(16)
                  .padStart(2, "0"),
              )
              .join("")
          : k < 1
            ? x
            : y,
    ),
  plus = (a, b) => zip(a, b, (x, y) => x + y),
  minus = (a, b) => zip(a, b, (x, y) => x - y),
  mul = (a, b) => zip(a, b, (x, y) => x * y),
  cubic = (a, b, c, d, t) => mix(mix(mix(a, b, t), mix(b, c, t), t), mix(mix(b, c, t), mix(c, d, t), t), t),
  types = {
    text: "文字",
    shape: "形状",
    solid: "三维几何",
    particle: "粒子",
    light: "灯光",
    camera: "摄像机",
    field: "空间场",
    null: "空对象",
    adjust: "调整",
    comp: "预合成",
    sound: "音色",
    texture: "程序纹理",
  },
  colors = {
    text: "#f4a35a",
    shape: "#59cbb2",
    solid: "#8c9efa",
    particle: "#fa7460",
    light: "#edd077",
    camera: "#5daffb",
    field: "#c592fa",
    null: "#ef779b",
    adjust: "#aa92ea",
    comp: "#62c2d9",
    sound: "#66c493",
    texture: "#8196bc",
  };
let P,
  C,
  S = [],
  time = 0,
  playing = false,
  exporting = false,
  fonts,
  undoStack = [],
  redoStack = [],
  prop = "position",
  trackSel = [],
  tool = "select",
  view = "timeline",
  zoom = 1,
  pan = [0, 0],
  snap = true,
  helpers = false,
  grid = false,
  alpha = false,
  loop = true,
  rev = 0,
  errors = {},
  cache = new Map(),
  active = new Set(),
  expanded = {},
  ratio = 1;
// Precomposing partitions one layer stack. Keep live references across that boundary.
function linked(c) {
  if(!c?.links?.length)return c?.layers||[]
  let all=new Map(P.comps.flatMap(x=>x.layers.map(z=>[z.id,z])))
  return [...new Set([...c.layers,...c.links.map(id=>all.get(id)).filter(Boolean)])]
}
const by = (id,c=C) => id ? c?.layers.find(l=>l.id==id) || (c?.links?.includes(id) ? linked(c).find(l=>l.id==id) : undefined) : undefined,
  sel = () => by(S[0]),
  comp = (id) => P.comps.find((c) => c.id === id),
  owner = (l) => P.comps.find((c) => c.layers.includes(l)) || C,
  is3 = (l) => l.three || ["particle", "light", "camera", "field"].includes(l.type),
  visible = (l, t) => l.on && t >= l.start && t < l.end;
function composition(name = "合成 01", w = 1920, h = 1080, d = 15, fps = 30) {
  return {
    id: uid(),
    name,
    w,
    h,
    d,
    fps,
    work: [0, d],
    layers: [],
    markers: [],
    blur: false,
    angle: 180,
    phase: -90,
  };
}
function layer(type, name, c = C) {
  let l = {
    id: uid(),
    type,
    name: name || types[type] + " " + (c.layers.length + 1),
    on: true,
    start: 0,
    end: c.d,
    blend: "source-over",
    shape: "rect",
    paths: [],
    text: "火",
    three: type == "solid",
    effects: [],
    masks: [],
    ops: [],
    pins: [],
    fields: [],
    nodes: [],
    keys: {},
    expr: {},
    cast: true,
    receive: true,
    anim: "字",
    align: "居中",
    emit: "点",
    light: "点光源",
    field: "旋涡",
    tone: "正弦",
    pattern: "云雾",
    p: {
      position: [c.w / 2, c.h / 2, type == "camera" ? 1550 : type == "light" ? 600 : 0],
      anchor: [0, 0, 0],
      scale: [100, 100, 100],
      rotation: 0,
      rx: 0,
      ry: 0,
      opacity: 100,
      size: [400, 300],
      radius: 0,
      fill: "#f4a04d",
      stroke: "#ffdfab",
      line: 0,
      depth: 90,
      bevel: 5,
      metal: 65,
      rough: 36,
      emission: 0,
      grain: 0,
      write: 100,
      bend: 0,
      twist: 0,
      font: 440,
      leading: 1.15,
      spacing: 0,
      aStart: 0,
      aEnd: 100,
      offset: 0,
      soft: 0,
      aPos: [0, 0],
      aRot: 0,
      aScale: 100,
      aAlpha: 100,
      intensity: 3,
      color: "#fff3dc",
      target: [c.w / 2, c.h / 2, 0],
      fov: (2 * Math.atan(c.h / 3100)) / rad,
      focus: 1550,
      aperture: 0,
      range: 450,
      strength: 180,
      frequency: 2,
      rate: 80,
      speed: 340,
      life: 2,
      drag: 0.3,
      seed: 5,
      gravity: 300,
      force: [0, 0, 0],
      direction: [0, -1, 0],
      spread: 100,
      pSize: 7,
      pEnd: 1,
      pColor: "#ffcb64",
      pLast: "#ff4000",
      pAlpha: 0,
      bounce: 65,
      friction: 15,
      trail: 0.12,
      width: 2,
      trailColor: "#ffae49",
      fade: 2,
      burst: 0,
      hitColor: "#ff5623",
      hitLife: 100,
      gain: 20,
      hz: 220,
      decay: 1,
      density: 50,
      amount: 1,
      remap: 0,
    },
  };
  if (type == "particle") l.blend = "lighter";
  if (type == "light") l.p.position = [300, 120, 800];
  return l;
}
function invalidate() {
  cache.clear();
  errors = {};
  rev++;
}
function snapshot() {
  return JSON.stringify([P, C.id, S, time]);
}
function history() {
  if(playing)stop();
  let v = snapshot();
  if (undoStack.at(-1) != v) undoStack.push(v);
  if (undoStack.length > 75) undoStack.shift();
  redoStack = [];
  invalidate();
}
function restore(back = true) {
  let a = back ? undoStack : redoStack,
    b = back ? redoStack : undoStack;
  let current = JSON.stringify(P);
  while (a.length && JSON.stringify(JSON.parse(a.at(-1))[0]) == current) a.pop();
  if (!a.length) return;
  stop();
  b.push(snapshot());
  let id;
  [P, id, S, time] = JSON.parse(a.pop());
  C = comp(id);
  trackSel = [];
  invalidate();
  refresh();
}
function key(l, p, t, v, e = "ease") {
  let a = (l.keys[p] ??= []);
  let k = a.find((k) => Math.abs(k.t - t) < 0.00055);
  if (k) k.v = clone(v);
  else {
    a.push((k = { id: uid(), t, v: clone(v), i: e, o: e }));
    a.sort((a, b) => a.t - b.t);
  }
  return k;
}
function set(l, p, v, t = time) {
  if (l.keys[p]?.length) key(l, p, t, v);
  else l.p[p] = clone(v);
  invalidate();
}
function animate(l, p, ...pairs) {
  for (let i = 0; i < pairs.length; i += 2) key(l, p, pairs[i], pairs[i + 1]);
}
function timing(a, b, u, derivative=false) {
  if ((!derivative && u <= 0) || a.o == "hold" || b.i == "hold") return 0;
  if (a.o == "linear" && b.i == "linear") return derivative?1:u;
  let [x, y] = a.o == "linear" ? [1 / 3, 1 / 3] : a.out || [0.4, 0],
    [r, s] = b.i == "linear" ? [2 / 3, 2 / 3] : b.in || [0.6, 1],
    lo = 0,
    hi = 1;
  for (let j = 0; j < 30; j++) {
    let t = (lo + hi) / 2;
    if (3 * t * (1 - t) * ((1 - t) * x + t * r) + t * t * t < u) lo = t;
    else hi = t;
  }
  let t = (lo + hi) / 2;
  if(derivative){
    let tangent=(a,b)=>a*(1-t)**2+2*(b-a)*t*(1-t)+(1-b)*t*t
    return tangent(y,s)/Math.max(1e-10,tangent(x,r))
  }
  return 3 * t * (1 - t) * ((1 - t) * y + t * s) + t * t * t;
}
const pathsCache = new WeakMap();
function spatialCurve(x,y){
    let sig = JSON.stringify([x.v, y.v, x.right, y.left]), d=pathsCache.get(x)
    if(!d||d.sig!==sig){
      let curve=new T.CubicBezierCurve3(vec(x.v),vec(plus(x.v,x.right||[0,0,0])),vec(plus(y.v,y.left||[0,0,0])),vec(y.v))
      curve.arcLengthDivisions=1536
      pathsCache.set(x,d={curve,sig,length:curve.getLength()})
    }
    return d
}
function intervalDistance(x,y,prop,component=0){
  if(prop=="position")return x.right||y.left?spatialCurve(x,y).length:Math.hypot(...minus(y.v,x.v))
  let get=v=>Array.isArray(v)?v[component]:v
  return Math.abs(get(x.v)-get(y.v))||0
}
function propertySpeed(l,p,t,component=0,side=1){
  if(l.expr[p]){
    let a=val(l,p,t-.0001),b=val(l,p,t+.0001)
    return intervalDistance({v:a},{v:b},p,component)*5000
  }
  let keys=l.keys[p];if(!keys||keys.length<2||t<keys[0].t||t>keys.at(-1).t)return 0
  let i=keys.findIndex(k=>side<0?k.t>=t:k.t>t)
  if(i<0)i=keys.length-1
  if(!i)i=1
  let a=keys[i-1],b=keys[i],dt=b.t-a.t
  if(dt<1e-8)return 0
  return Math.abs(timing(a,b,clamp((t-a.t)/dt),true))*intervalDistance(a,b,p,component)/dt
}
function base(l, p, t) {
  let a = l.keys[p];
  if (!a?.length) return l.p[p];
  if (t <= a[0].t) return a[0].v;
  let j = a.findIndex((k) => k.t > t);
  if (j < 0) return a.at(-1).v;
  let x = a[j - 1],
    y = a[j],
    u = timing(x, y, (t - x.t) / (y.t - x.t));
  if (p == "position" && (x.right || y.left)) {
    return spatialCurve(x,y).curve.getPointAt(clamp(u)).toArray();
  }
  return mix(x.v, y.v, u);
}
function expression(l, p, time, value, code) {
  let a = l.keys[p],
    c = owner(l),
    interp = (t, b, d, x, y, e = false) => {
      let u = clamp((t - b) / (d - b));
      return mix(x, y, e ? u * u * (3 - 2 * u) : u);
    },
    loopOut = (mode = "cycle") => {
      if (!a || a.length < 2 || time <= a.at(-1).t) return value;
      let n = a.at(-1).t - a[0].t,
        u = mod(time - a[0].t, n * 2);
      return base(l, p, a[0].t + (mode == "pingpong" && u >= n ? 2 * n - u : u % n));
    },
    wiggle = (f, m) => {
      let u = time * f,
        b = Math.floor(u),
        w = (i) => interp(u, b, b + 1, noise(b + i * 173), noise(b + 1 + i * 173), true) * 2 - 1;
      return plus(value, mul(Array.isArray(value) ? value.map((_, i) => w(i)) : w(0), m));
    },
    ref = (layer, name, t) => {
      name =
        {
          xRotation: "rx",
          yRotation: "ry",
          zRotation: "rotation",
          rotationX: "rx",
          rotationY: "ry",
          rotationZ: "rotation",
          anchorPoint: "anchor",
        }[name] || name;
      if (!layer || !Object.hasOwn(layer.p, name)) throw Error("找不到图层或属性 " + name);
      return val(layer, name, t, true);
    },
    lookup = (c, n) => {
      let z = linked(c).find((l, i) => l.name === n || i + 1 === n);
      if (!z) throw Error("找不到图层 " + n);
      return z;
    },
    env = {
      time,
      value,
      wiggle,
      loopOut,
      linear: interp,
      ease: (...args) => interp(...args, true),
      valueAtTime: (t) => base(l, p, t),
      thisLayer: l,
      thisComp: c,
      comp: (n) => P.comps.find((x) => x.name == n),
      Math,
      pi: Math.PI,
    };
  let tokens = code.match(/"[^"]*"|'[^']*'|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[\w$]+|[^\s;]/g) || [],
    i = 0,
    eat = (s) => tokens[i] === s && ++i,
    need = (s) => {
      if (!eat(s)) throw Error("需要 " + s);
    },
    list = (end) => {
      let r = [];
      if (!eat(end)) {
        do {
          r.push(parse());
        } while (eat(","));
        need(end);
      }
      return r;
    },
    parse = (prec = 0) => {
      let x,
        h = tokens[i++];
      if (h == "(") {
        x = parse();
        need(")");
      } else if (h == "-") x = mul(parse(4), -1);
      else if (h == "[") x = list("]");
      else if (!isNaN(+h)) x = +h;
      else if (/^['"]/.test(h)) x = h.slice(1, -1);
      else if (Object.hasOwn(env, h)) x = env[h];
      else if (h == "transform") x = l;
      else if (Object.hasOwn(l.p, h)) {
        let at = time;
        if (tokens[i] == "." && tokens[i + 1] == "valueAtTime") {
          i += 2;
          need("(");
          at = parse();
          need(")");
        }
        x = ref(l, h, at);
      } else throw Error("未知变量 " + h);
      while (i < tokens.length) {
        if (eat("(")) {
          if (typeof x != "function") throw Error("无效函数");
          x = x(...list(")"));
        } else if (eat(".")) {
          let n = tokens[i++];
          if(x===Math&&n=='random') x=()=>noise(Math.floor(time*c.fps)+i*11);else if (x === Math && Object.hasOwn(Math, n)) x = Math[n];
          else if (n == "layer" && x?.layers) {
            let obj = x;
            x = (n) => lookup(obj, n);
          } else if (n == "transform" && x?.p) continue;
          else if (x?.p) {
            let t = time;
            if (tokens[i] == "." && tokens[i + 1] == "valueAtTime") {
              i += 2;
              need("(");
              t = parse();
              need(")");
            }
            x = ref(x, n, t);
          } else if (Array.isArray(x)) x = x["xyz".indexOf(n)];
          else throw Error("引用无效 " + n);
        } else if (eat("[")) {
          let j = parse();
          need("]");
          if (!Array.isArray(x)) throw Error("无效分量");
          x = x[+j];
        } else {
          let op = tokens[i],
            q = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2 }[op];
          if (!q || q <= prec) break;
          i++;
          let y = parse(q);
          x = { "+": plus, "-": minus, "*": mul, "/": (x, y) => zip(x, y, (a, b) => a / b), "%": mod }[op](
            x,
            y,
          );
        }
      }
      return x;
    };
  let result = parse();
  if (Array.isArray(result) && result.length === 2 && Array.isArray(value) && value.length === 3)
    result = [...result, value[2]];
  if (
    typeof result != typeof value ||
    i != tokens.length ||
    Array.isArray(value) != Array.isArray(result) ||
    (Array.isArray(result) && result.length != value.length) ||
    !(Array.isArray(result) ? result : [result]).every((v) => Number.isFinite(v) || /^#[0-9a-f]{6}$/i.test(v))
  )
    throw Error("结果类型或数值无效");
  return result;
}
function val(l, p, t = time, nested = false) {
  let x = base(l, p, t),
    code = l.expr[p];
  if (!code) return x;
  let id = l.id + p;
  if (active.has(id)) throw Error("循环依赖 · " + l.name + "." + p);
  active.add(id);
  try {
    return expression(l, p, t, x, code);
  } catch (e) {
    errors[id] = e.message;
    if (nested) throw e;
    return x;
  } finally {
    active.delete(id);
  }
}
function local(l, t) {
  let g = (p) => val(l, p, t),
    m = new M().compose(
      vec(g("position")),
      new T.Quaternion().setFromEuler(new T.Euler(g("rx") * rad, g("ry") * rad, g("rotation") * rad, "ZYX")),
      vec(g("scale")).multiplyScalar(0.01),
    );
  return m.multiply(new M().makeTranslation(...mul(g("anchor"), -1)));
}
function parentM(l, t) {
  let m = by(l.parent, owner(l));
  return (m ? world(m, t) : new M()).multiply(l.offsetM ? new M().fromArray(l.offsetM) : new M());
}
function world(l, t = time) {
  return parentM(l, t).multiply(local(l, t));
}
function parent(l, id) {
  let c = owner(l),
    f = by(id, c);
  for (let a = f; a; a = by(a.parent, owner(a))) if (a == l) return;
  let m = parentM(l, time);
  l.parent = id;
  l.offsetM = (f ? world(f).invert().multiply(m) : m).toArray();
}
const flip = new M().makeScale(1, -1, 1),
  matrix = (l, t) => flip.clone().multiply(world(l, t)).multiply(flip);
function effect(l, type) {
  let id = uid(),
    params = {
      blur: { blur: 12 },
      glow: { glow: 24, power: 90 },
      shadow: { blur: 20, x: 12, y: 14, color: "#000000", opacity: 80 },
      hsl: { hue: 0, sat: 100, bright: 100 },
    }[type];
  l.effects.push({ id, type, on: true });
  for (let k in params) l.p[id + k] = params[k];
  return id;
}
function operation(l, type) {
  let id = uid();
  l.ops.push({ type, id, on: true });
  Object.assign(l.p, {
    [id + "count"]: 4,
    [id + "move"]: [130, 0],
    [id + "turn"]: 0,
    [id + "factor"]: 100,
    [id + "from"]: 0,
    [id + "to"]: 80,
    [id + "offset"]: 0,
    [id + "mix"]: 100,
  });
  return id;
}
function node(l, type, x, y) {
  let id = uid(),
    n = { id, type, x, y, inputs: {} };
  l.nodes.push(n);
  Object.assign(l.p, {
    [id + "count"]: 5,
    [id + "move"]: [140, 0],
    [id + "turn"]: 0,
    [id + "factor"]: 100,
    [id + "number"]: 5,
    [id + "size"]: [160, 160],
    [id + "from"]: 0,
    [id + "to"]: 75,
    [id + "mix"]: 100,
    [id + "offset"]: 0,
    [id + "radius"]: 0,
    [id + "color"]: "#ff8045",
  });
  return n;
}
