import { compileExpression } from "./expression.js";
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix = (a, b, k) => a + (b - a) * k;
export const id = () => Math.random().toString(36).slice(2, 10),
  copy = (o) => JSON.parse(JSON.stringify(o));
export const types = {
  text: "文字",
  solid: "三维几何",
  shape: "形状",
  null: "空对象",
  adjust: "调整",
  comp: "预合成",
  camera: "摄像机",
  light: "灯光",
  particles: "粒子",
  audio: "音色",
  field: "空间场",
};
export const colors = {
  text: "#eb8c62",
  solid: "#f1a15d",
  shape: "#8ecaa4",
  null: "#b299db",
  adjust: "#e2c475",
  comp: "#eac373",
  camera: "#7bb3dd",
  light: "#e3cf88",
  particles: "#d592b8",
  audio: "#73b7ac",
  field: "#ad93d5",
};
export const defaults = {
  x: 0,
  y: 0,
  z: 0,
  ax: 0,
  ay: 0,
  az: 0,
  sx: 100,
  sy: 100,
  sz: 100,
  rx: 0,
  ry: 0,
  rz: 0,
  opacity: 100,
  width: 180,
  height: 150,
  depth: 30,
  bevel: 3,
  metal: 0.8,
  rough: 0.36,
  heat: 0,
  size: 230,
  tracking: 0,
  leading: 1.12,
  trim: 100,
  stroke: 0,
  count: 3,
  offset: 70,
  bend: 0,
  twist: 0,
  pinX: 0,
  pinY: 0,
  pinAngle: 0,
  pinScale: 100,
  strength: 10,
  radius: 160,
  frequency: 1,
  rate: 20,
  speed: 150,
  life: 1.3,
  gravity: 290,
  drag: 0.35,
  seed: 17,
  emitX: 0,
  emitY: 0,
  emitRadius: 60,
  trailWidth: 1.15,
  trail: 0.1,
  particleSize: 2.3,
  bounce: 0.5,
  friction: 0.26,
  forceX: 0,
  forceY: 0,
  rangeStart: 0,
  rangeEnd: 100,
  rangeOffset: 0,
  softness: 0,
  charY: 0,
  charR: 0,
  charS: 100,
  charO: 100,
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  fov: 32,
  focus: 900,
  aperture: 0,
  power: 2,
  volume: 0.24,
  pitch: 66,
  beat: 0.48,
  remap: 0,
  blur: 0,
  glow: 0,
  shadow: 0,
  hue: 0,
  saturation: 100,
  brightness: 100,
  feather: 0,
};
export function layer(type, name, opts = {}) {
  const result = {
    id: id(),
    type,
    name: name || types[type],
    visible: true,
    locked: false,
    start: 0,
    end: 15,
    parent: "",
    color: colors[type],
    fill: "#f18d52",
    strokeColor: "#ffe6bf",
    trailColor: "#fd9442",
    hitColor: "#b85d31",
    blend: "normal",
    keys: {},
    expr: {},
    nodes: [],
    masks: [],
    fx: [],
    ops: [],
    pins: [],
    shape: "rect",
    text: "火",
    font: "刻铸体",
    align: "center",
    unit: "char",
    cast: true,
    receive: true,
    ...opts,
    props: { ...defaults, ...opts.props },
  };
  for (let p of ["fill", "strokeColor", "trailColor", "hitColor"])
    for (let [i, ch] of [..."RGB"].entries())
      result.props[p + ch] ??= parseInt(
        result[p].slice(1 + i * 2, 3 + i * 2),
        16,
      );
  return result;
}
export function colorAt(c, l, p, t) {
  return (
    "#" +
    [..."RGB"]
      .map((ch) =>
        Math.round(clamp(val(c, l, p + ch, t), 0, 255))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
export function composition(name = "合成 01", duration = 15) {
  return {
    id: id(),
    name,
    w: 1280,
    h: 720,
    fps: 30,
    duration,
    ws: 0,
    we: duration,
    bg: "#171a1d",
    transparent: false,
    motion: false,
    shutter: 180,
    phase: -90,
    layers: [],
  };
}
export function blank() {
  let c = composition();
  return { version: 1, name: "未命名工程", active: c.id, comps: [c] };
}
export function key(t, v, mode = "bezier") {
  return {
    id: id(),
    t,
    v,
    in: mode,
    out: mode,
    h1: 0.333,
    h2: 0.667,
    v1: 0,
    v2: 1,
  };
}
export function setKeys(l, p, entries) {
  l.keys[p] = entries.map(([t, v, m]) => key(t, v, m));
  return l;
}
export function keyed(l, p, t, v) {
  let k = l.keys[p];
  if (!k) {
    l.props[p] = v;
    return;
  }
  let f = k.find((a) => Math.abs(a.t - t) < 0.0005);
  if (f) f.v = v;
  else k.push(key(t, v));
  k.sort((a, b) => a.t - b.t);
}
const bez = (a, b, c, d, t) => {
  let u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};
function easeSegment(a, b, u) {
  if (a.out === "hold" || b.in === "hold") return 0;
  if (a.out === "linear" && b.in === "linear") return u;
  let x1 = a.out === "linear" ? 1 / 3 : (a.h1 ?? 0.333),
    x2 = b.in === "linear" ? 2 / 3 : (b.h2 ?? 0.667),
    y1 = a.out === "linear" ? 1 / 3 : (a.v1 ?? 0),
    y2 = b.in === "linear" ? 2 / 3 : (b.v2 ?? 1);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 14; i++) {
    let m = (lo + hi) / 2;
    if (bez(0, x1, x2, 1, m) < u) lo = m;
    else hi = m;
  }
  return bez(0, y1, y2, 1, (lo + hi) / 2);
}
export function raw(l, p, t) {
  let ks = l.keys[p];
  if (!ks?.length) return l.props[p] ?? 0;
  let i = ks.findIndex((f) => f.t > t);
  if (i === 0) return ks[0].v;
  if (i < 0) return ks.at(-1).v;
  let a = ks[i - 1],
    b = ks[i],
    u = easeSegment(a, b, (t - a.t) / (b.t - a.t));
  if ((p === "x" || p === "y") && (a.spatial || b.spatial)) {
    let q = p === "x" ? "y" : "x",
      aq = l.keys[q]?.find((f) => Math.abs(f.t - a.t) < 0.001)?.v ?? l.props[q],
      bq = l.keys[q]?.find((f) => Math.abs(f.t - b.t) < 0.001)?.v ?? l.props[q];
    let d = p === "x" ? 0 : 1,
      e = 1 - d;
    let fn = (s) => [
      bez(a.v, a.v + (a.sout?.[d] || 0), b.v + (b.sin?.[d] || 0), b.v, s),
      bez(aq, aq + (a.sout?.[e] || 0), bq + (b.sin?.[e] || 0), bq, s),
    ];
    let arr = [0],
      last = fn(0);
    for (let j = 1; j <= 48; j++) {
      let next = fn(j / 48);
      arr.push(arr[j - 1] + Math.hypot(next[0] - last[0], next[1] - last[1]));
      last = next;
    }
    let len = u * arr[48],
      j = arr.findIndex((v) => v >= len);
    if (j <= 0) return a.v;
    return fn(
      (j - 1 + (len - arr[j - 1]) / (arr[j] - arr[j - 1] || 1)) / 48,
    )[0];
  }
  return mix(a.v, b.v, u);
}
const compiled = new Map();
export const errors = new Map();
export function val(c, l, p, t, stack = []) {
  if (!l) return 0;
  let v = raw(l, p, t),
    expr = l.expr[p];
  if (!expr) return v;
  let token = l.id + "." + p;
  try {
    if (stack.includes(token)) throw Error("循环引用 · " + l.name);
    if (stack.length > 40) throw Error("引用层级过深");
    const next = [...stack, token],
      read = (a, b, time) => val(c, a, b, time, next),
      alias = {
        rotation: "rz",
        opacity: "opacity",
        xPosition: "x",
        yPosition: "y",
        zPosition: "z",
        rotationX: "rx",
        rotationY: "ry",
        rotationZ: "rz",
      },
      vectors = {
        position: ["x", "y", "z"],
        scale: ["sx", "sy", "sz"],
        anchorPoint: ["ax", "ay", "az"],
      };
    const obj = (a) => {
      if (!a) throw Error("找不到引用的图层");
      let transform = new Proxy(
        {},
        {
          get(_, prop) {
            let pp = alias[prop] || prop,
              vec = vectors[prop];
            let at = (u) =>
              vec ? vec.map((k) => read(a, k, u)) : read(a, pp, u);
            if (!vec && !(pp in a.props))
              throw Error("未知属性 " + String(prop));
            let n = at(t);
            if (vec) {
              n = n.map((x, i) => {
                let component = new Number(x);
                component.valueAtTime = (u) => read(a, vec[i], u);
                return component;
              });
              n.valueAtTime = at;
              [n.x, n.y, n.z] = n;
              return n;
            }
            let number = new Number(n);
            number.valueAtTime = at;
            return number;
          },
        },
      );
      return new Proxy(
        { transform },
        { get: (o, k) => (k === "transform" ? transform : transform[k]) },
      );
    };
    const thisComp = {
        layer: (n) => obj(c.layers.find((a, i) => a.name === n || i + 1 === n)),
      },
      thisLayer = obj(l);
    let f = compiled.get(expr);
    if (!f) {
      f = compileExpression(expr);
      compiled.set(expr, f);
    }
    const linear = (x, a, b, c, d) => mix(c, d, clamp((x - a) / (b - a || 1))),
      ease = (x, a, b, c, d) => {
        let u = clamp((x - a) / (b - a || 1));
        return mix(c, d, u * u * (3 - 2 * u));
      },
      loopOut = (mode) => {
        let ks = l.keys[p];
        if (!ks?.length) return v;
        let a = ks[0].t,
          b = ks.at(-1).t,
          d = b - a;
        if (t <= b || d <= 0) return v;
        let s = (t - a) / d,
          h = s % 1;
        return raw(
          l,
          p,
          a + d * (mode === "pingpong" && Math.floor(s) % 2 ? 1 - h : h),
        );
      },
      wiggle = (freq, amp) => {
        let s = t * freq,
          k = Math.floor(s),
          u = s - k,
          h = (j) => {
            let n = Math.sin(j * 91.45 + l.props.seed * 4.3) * 43758.54;
            return 2 * (n - Math.floor(n)) - 1;
          };
        return v + amp * mix(h(k), h(k + 1), u * u * (3 - 2 * u));
      };
    let result = Number(
      f(
        t,
        v,
        wiggle,
        loopOut,
        linear,
        ease,
        thisComp,
        thisLayer,
        thisLayer.transform,
        (u) => raw(l, p, u),
        Math.sin,
        Math.cos,
        Math,
      ),
    );
    if (!isFinite(result)) throw Error("表达式结果不是有限数");
    errors.delete(token);
    return result;
  } catch (e) {
    errors.set(token, e.message);
    if (stack.length) throw e;
    return v;
  }
}
export function addNode(l, kind, x = 20, y = 30) {
  let n = { id: id(), kind, x, y, params: {}, inputs: {} };
  l.nodes.push(n);
  return n;
}
export function activeCamera(c, t) {
  const eligible = l => l.type === "camera" && l.visible && l.start <= t;
  // The incoming shot owns the cut frame. Keep a lone camera valid at its out point.
  return c.layers.find(l => eligible(l) && t < l.end) ||
    c.layers.find(l => eligible(l) && t === l.end);
}
export function sampleProject() {
  let c = composition("锻字 · 主合成"),
    p = { version: 1, name: "锻字", active: c.id, comps: [c] };
  c.bg = "#191c20";
  let glyph = layer("text", "字形母版", {
    text: "火",
    visible: false,
    fill: "#ff9d40",
    props: { size: 345 },
  });
  let body = layer("solid", "炽铁字块", {
    source: glyph.id,
    fill: "#686361",
    temper: true,
    props: { z: 5, depth: 27, bevel: 3.1, heat: 0.8, rough: 0.34, metal: 0.86 },
  });
  let n1 = addNode(body, "source", 20, 48),
    n2 = addNode(body, "deform", 200, 48),
    n3 = addNode(body, "extrude", 380, 48),
    n4 = addNode(body, "output", 560, 48);
  n1.source = glyph.id;
  n2.inputs.geo = n1.id;
  n3.inputs.geo = n2.id;
  n4.inputs.geo = n3.id;
  setKeys(body, "trim", [
    [0, 14],
    [2.7, 100],
  ]);
  setKeys(body, "depth", [
    [0, 2],
    [2.7, 3],
    [5.6, 34],
    [7.8, 34],
    [8.04, 25],
    [8.8, 29],
    [9.86, 29],
    [10.04, 23],
    [11.3, 25],
  ]);
  setKeys(body, "heat", [
    [0, 0.72],
    [3, 0.56],
    [6.8, 1],
    [7.9, 0.85],
    [8.04, 1.35],
    [9.7, 0.77],
    [10.04, 1.22],
    [11.4, 0.64],
    [14.2, 0],
  ]);
  setKeys(body, "bend", [
    [0, 0],
    [7.87, 0],
    [8.04, 12],
    [8.65, 3],
    [9.85, 3],
    [10.04, 16],
    [11.1, 7],
  ]);
  setKeys(body, "rough", [
    [0, 0.42],
    [8, 0.3],
    [14.3, 0.23],
  ]);
  let trace = layer("solid", "蚀刻底纹", {
    source: glyph.id,
    fill: "#603b29",
    props: { z: 4.7, depth: 0.48, bevel: 0.12, rough: 0.56, metal: 0.55 },
  });
  let base = layer("solid", "锻造模台", {
    primitive: "anvil",
    fill: "#242a2d",
    props: {
      z: -22,
      width: 370,
      height: 340,
      depth: 40,
      bevel: 8,
      rough: 0.28,
      metal: 0.92,
    },
  });
  let hammer = layer("solid", "冲压锤头", {
    primitive: "hammer",
    fill: "#565c63",
    start: 6.62,
    end: 10.84,
    props: {
      width: 146,
      height: 120,
      depth: 75,
      z: 430,
      x: 21,
      y: 11,
      bevel: 6,
    },
  });
  setKeys(hammer, "z", [
    [6.62, 510],
    [7.39, 190],
    [7.66, 228],
    [8.015, 32, "linear"],
    [8.18, 42],
    [8.74, 205],
    [9.48, 200],
    [9.72, 255],
    [10.015, 28, "linear"],
    [10.19, 40],
    [10.84, 510],
  ]);
  let fx = layer("particles", "飞溅火星", {
    source: body.id,
    collider: base.id,
    colliders: [body.id],
    region: true,
    fill: "#ffad53",
    props: {
      rate: 20,
      speed: 190,
      life: 1.45,
      seed: 41,
      trail: 0.085,
      particleSize: 1.7,
      gravity: 340,
    },
  });
  setKeys(fx, "rate", [
    [0, 5],
    [3.2, 8],
    [7.92, 15],
    [8.02, 480],
    [8.16, 95],
    [9.75, 12],
    [10.02, 540],
    [10.17, 110],
    [11.5, 8],
    [13, 0],
  ]);
  let field = layer("field", "热流扰动", {
    fieldType: "vortex",
    props: { x: 70, y: 15, z: 60, strength: 12, radius: 230 },
  });
  body.field = field.id;
  fx.field = field.id;
  let light = layer("light", "炉口主光", {
    lightType: "point",
    fill: "#ffaf6c",
    props: { x: -260, y: 90, z: 300, power: 4.4 },
  });
  let rim = layer("light", "冷光轮廓", {
    lightType: "sun",
    fill: "#bacbdb",
    props: { x: 260, y: 180, z: 400, power: 1.65 },
  });
  // A focus mark is a point on the set. Measure its distance along the optical
  // axis, which is the depth used by the lens pass.
  function mark(time, eye, aim, fov, aperture, focusAt = aim) {
    const direction = aim.map((v, i) => v - eye[i]);
    const distance = Math.hypot(...direction);
    const focus = direction.reduce((sum, v, i) =>
      sum + v * (focusAt[i] - eye[i]) / distance, 0);
    return { time, x: eye[0], y: eye[1], z: eye[2],
      targetX: aim[0], targetY: aim[1], targetZ: aim[2],
      fov, aperture, focus };
  }
  function shot(name, start, end, marks) {
    const camera = layer("camera", name, { start, end });
    for (const p of ["x","y","z","targetX","targetY","targetZ","fov","aperture","focus"]) {
      camera.props[p] = marks[0][p];
      setKeys(camera, p, marks.map(m => [m.time, m[p]]));
    }
    return camera;
  }
  const hammerFace = t => [
    val(c, hammer, "x", t), val(c, hammer, "y", t), val(c, hammer, "z", t) - 9
  ];
  const contact = [18, 8, 30];
  const cameras = [
    shot("01 · 俯拍笔画", 0, 3, [
      mark(0, [-18,-146,710], [0,0,4], 37.5, .36),
      mark(2.82, [21,-169,639], [0,0,5], 36.5, .48)
    ]),
    shot("02 · 掠过字块侧壁", 3, 6.6, [
      mark(3, [-255,-509,246], [-10,-5,12], 43, 1.45, [-75,-107,10]),
      mark(4.34, [-215,-475,263], [-6,-4,19], 40, 1.25, [-32,-37,26]),
      mark(6.6, [-87,-451,307], [3,-5,24], 39.4, .92, [5,0,33])
    ]),
    shot("03 · 锤头与落点", 6.6, 11.35, [
      mark(6.6, [300,-646,447], [0,0,93], 43.5, .67, contact),
      mark(7.53, [251,-565,418], [11,0,82], 41.5, 1.38, hammerFace(7.53)),
      mark(7.95, [195,-506,416], [10,0,27], 38.4, .68, contact),
      mark(8.08, [200,-515,424], [9,2,20], 39.0, .60, contact),
      mark(8.29, [197,-509,418], [10,0,25], 38.3, .78, contact),
      mark(9.59, [156,-500,414], [13,3,50], 38.7, 1.1, hammerFace(9.59)),
      mark(9.97, [132,-469,404], [12,2,24], 37.1, .70, contact),
      mark(10.10, [136,-479,410], [12,3,19], 37.8, .63, contact),
      mark(10.85, [128,-490,429], [7,0,24], 38.5, .82, contact),
      mark(11.35, [115,-500,438], [3,0,23], 39.0, .87, contact)
    ]),
    shot("04 · 冷却定型", 11.35, 15, [
      mark(11.35, [-150,-438,370], [-8,-10,19], 38.5, 1.88, [-88,-95,29]),
      mark(12.10, [-104,-447,440], [-4,-5,20], 37.5, 1.26, [0,0,26]),
      mark(13.48, [-21,-500,561], [0,0,15], 37.5, .75, [0,0,26]),
      mark(14.28, [0,-516,600], [0,0,13], 38, .56, [0,0,26])
    ])
  ];

  let floor = layer("solid", "车间地坪", {
    primitive: "floor",
    fill: "#14171a",
    props: { width: 4200, height: 4200, z: -83, rough: 0.65, metal: 0.43 },
  });
  let sound = layer("audio", "炉膛 · 音轨", {
    tone: "forge",
    events: [8.02, 10.02],
    props: { volume: 0.23, pitch: 55, beat: 0.6 },
  });
  setKeys(sound, "volume", [
    [0, 0.12],
    [5, 0.2],
    [8, 0.32],
    [10.1, 0.32],
    [13, 0.14],
    [14.8, 0.025],
  ]);
  let bounce = layer("light", "炉火反照", {
    lightType: "point",
    noShadow: true,
    fill: "#ff4e12",
    props: { x: -128, y: -116, z: 62, power: 1.4 },
  });
  bounce.expr.power = 'thisComp.layer("炽铁字块").transform.heat * 1.5';
  c.titleCard = "FOUNDRY  /  TYPE STUDY";
  c.chapters = [
    { t: 0, name: "笔画初生", en: "INSCRIPTION" },
    { t: 3, name: "铸造成形", en: "EXTRUSION" },
    { t: 6.6, name: "炽铁锻打", en: "FORGING" },
    { t: 11.35, name: "冷却定型", en: "TEMPERING" },
  ];
  c.layers = [
    body,
    fx,
    hammer,
    glyph,
    base,
    trace,
    sound,
    ...cameras,
    light,
    rim,
    bounce,
    field,
    floor,
  ];
  return p;
}
export const active = (p) =>
  p.comps.find((c) => c.id === p.active) || p.comps[0];
export function formatTime(t, fps = 30) {
  let f = Math.round(t * fps),
    s = Math.floor(f / fps);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, f % fps]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
