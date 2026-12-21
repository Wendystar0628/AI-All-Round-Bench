// eval.js — property evaluation: keyframes + expressions + transforms + matrices
import { clamp, lerp, deg, m4ident, m4mul, m4translate, m4scale, m4rotX, m4rotY, m4rotZ, bezier1, bezierSolveX, smoothNoise } from './util.js';
import { parse, evaluate, ExprError, PropRef } from './expr.js';
import { findLayer, layerByName, findComp, compByName } from './model.js';

// ---------- keyframe interpolation ----------
function isArrV(v) { return Array.isArray(v); }
function easeU(u, ot, it) {
  // cubic-bezier easing in normalized space with control points (ot.x,ot.y),(it.x,it.y)
  if (ot.type === 'hold') return 0;
  if (ot.type === 'linear' && it.type === 'linear') return u;
  const p1x = clamp(ot.x ?? 0.333, 0, 1), p1y = ot.y ?? 0;
  const p2x = clamp(it.x ?? 0.667, 0, 1), p2y = it.y ?? 1;
  const t = bezierSolveX(u, p1x, p2x);
  return bezier1(t, p1y, p2y);
}
function interpScalar(a, b, e) { return lerp(a, b, e); }
function interpVal(v0, v1, e) {
  if (isArrV(v0) || isArrV(v1)) {
    const a = isArrV(v0) ? v0 : [v0], b = isArrV(v1) ? v1 : [v1];
    const n = Math.max(a.length, b.length), o = new Array(n);
    for (let i = 0; i < n; i++) o[i] = lerp(a[Math.min(i, a.length - 1)] ?? 0, b[Math.min(i, b.length - 1)] ?? 0, e);
    return o;
  }
  return lerp(v0, v1, e);
}
// raw keyframe value at t (no expression)
export function keyframeValueAt(prop, t) {
  const k = prop.k;
  if (!k || !k.length) return prop.v;
  if (t <= k[0].t) return k[0].val;
  const last = k[k.length - 1];
  if (t >= last.t) return last.val;
  let i = 0;
  while (i < k.length - 1 && k[i + 1].t < t) i++;
  const k0 = k[i], k1 = k[i + 1];
  if (k0.ot.type === 'hold') return k0.val;
  const u = (t - k0.t) / (k1.t - k0.t);
  const e = easeU(clamp(u, 0, 1), k0.ot, k1.it);
  return interpVal(k0.val, k1.val, e);
}
// derivative (per second) of keyframe value at t
export function keyframeDerivAt(prop, t, h = 1e-3) {
  return scalarize(subV(keyframeValueAt(prop, t + h), keyframeValueAt(prop, t - h)).map(x => x / (2 * h)));
}
function subV(a, b) { if (Array.isArray(a)) return a.map((x, i) => x - (b[i] ?? 0)); return a - b; }
function scalarize(v) { return Array.isArray(v) ? Math.hypot(...v) : Math.abs(v); }

// ---------- main property evaluation ----------
// ctx: { project, comp, layer, time, stack:Set, errors:Map, depth }
export function makeCtx(project, comp, layer, time) {
  return { project, comp, layer, time, stack: new Set(), errors: new Map(), depth: 0 };
}
export function evalProp(ctx, prop, t, propId) {
  if (!prop) return undefined;
  const id = propId || prop.__pid;
  // expression first (AE: expression overrides keyframes)
  if (prop.ex && prop.ex.trim()) {
    const key = id + '@' + t.toFixed(4);
    if (ctx.stack.has(key)) {
      recordErr(ctx, id, '循环引用', true);
      return keyframeValueAt(prop, t);
    }
    ctx.stack.add(key);
    try {
      const ast = parse(prop.ex);
      const scope = makeScope(ctx, prop, t);
      const v = evaluate(ast, scope);
      ctx.stack.delete(key);
      return normVal(v);
    } catch (e) {
      ctx.stack.delete(key);
      recordErr(ctx, id, e instanceof ExprError ? e.message : String(e), e.cycle);
      return keyframeValueAt(prop, t);
    }
  }
  return keyframeValueAt(prop, t);
}
function recordErr(ctx, id, msg, cycle) {
  if (!ctx.errors.has(id)) ctx.errors.set(id, { msg, cycle });
}
function normVal(v) {
  if (Array.isArray(v)) return v.map(x => typeof x === 'number' ? x : 0);
  return typeof v === 'number' ? v : 0;
}

// ---------- expression scope ----------
function makeScope(ctx, prop, t) {
  const getVar = (name) => {
    switch (name) {
      case 'time': return t;
      case 'value': return evalProp(ctx, prop, t);
      case 'thisLayer': return makeLayerRef(ctx, ctx.layer);
      case 'thisComp': return makeCompRef(ctx, ctx.comp);
      case 'index': return ctx.comp.layers.indexOf(ctx.layer) + 1;
      case 'width': return ctx.comp.width;
      case 'height': return ctx.comp.height;
      case 'w': return ctx.comp.width;
      case 'h': return ctx.comp.height;
      case 'fps': return ctx.comp.fps;
      case 'PI': return Math.PI;
      case 'E': return Math.E;
      default: return undefined;
    }
  };
  const call = (name, args, rawArgs, scope) => {
    switch (name) {
      case 'wiggle': {
        const freq = args[0] ?? 1, amp = args[1] ?? 1, oct = Math.floor(args[2] ?? 1), ampMul = args[3] ?? 0, tt = args[4] ?? t;
        const seed = prop.__seed ?? 0;
        let sum = 0, a = amp, f = freq;
        for (let o = 0; o < Math.max(1, oct); o++) {
          sum += a * (smoothNoise(tt * f, seed * 7 + o * 131) * 2 - 1);
          a *= (ampMul === 0 ? 0.5 : ampMul); f *= 2;
        }
        return sum;
      }
      case 'loopOut': case 'loopIn': {
        const type = args[0] ?? 'cycle';
        return loopProp(ctx, prop, t, type, name === 'loopIn', Math.floor(args[1] ?? 0));
      }
      case 'linear': return linearMap(t, args[0], args[1], args[2], args[3]);
      case 'ease': case 'easeIn': case 'easeOut': case 'easeInOut': {
        const u = clamp((t - args[0]) / ((args[1] - args[0]) || 1e-9), 0, 1);
        const e = u * u * (3 - 2 * u);
        return lerp(args[2], args[3], e);
      }
      case 'clamp': return clampArr(args[0], args[1], args[2]);
      case 'min': return Math.min(...args.flat().filter(x => typeof x === 'number'));
      case 'max': return Math.max(...args.flat().filter(x => typeof x === 'number'));
      case 'abs': return Array.isArray(args[0]) ? args[0].map(Math.abs) : Math.abs(args[0]);
      case 'floor': return Array.isArray(args[0]) ? args[0].map(Math.floor) : Math.floor(args[0]);
      case 'ceil': return Array.isArray(args[0]) ? args[0].map(Math.ceil) : Math.ceil(args[0]);
      case 'round': return Array.isArray(args[0]) ? args[0].map(Math.round) : Math.round(args[0]);
      case 'sin': return Math.sin(args[0]); case 'cos': return Math.cos(args[0]); case 'tan': return Math.tan(args[0]);
      case 'sqrt': return Math.sqrt(args[0]); case 'pow': return Math.pow(args[0], args[1]);
      case 'exp': return Math.exp(args[0]); case 'log': return Math.log(args[0]);
      case 'length': { const v = args[0]; return Array.isArray(v) ? Math.hypot(...v) : Math.abs(v); }
      case 'valueAtTime': return evalProp(ctx, prop, args[0]);
      case 'seedRandom': return seededRandom(args[0] ?? 0, args[1] ?? 0);
      case 'random': { const r = seededRandom((ctx.__rc = (ctx.__rc || 0) + 1), 0); if (args.length === 0) return r; if (args.length === 1) return r * args[0]; return lerp(args[0], args[1], r); }
      case 'degreesToRadians': return deg(args[0]); case 'radiansToDegrees': return args[0] * 180 / Math.PI;
      case 'transform': return args[0];
      default: throw new ExprError('未知函数: ' + name);
    }
  };
  return { getVar, call, time: t, ctx };
}
function seededRandom(seed, ch) { return smoothNoise(seed * 0.1234 + 0.5, ch * 977 + 13); }
function linearMap(t, a, b, c, d) { const u = (t - a) / ((b - a) || 1e-9); return lerp(c, d, clamp(u, 0, 1)); }
function clampArr(v, lo, hi) { if (Array.isArray(v)) return v.map(x => clamp(x, lo, hi)); return clamp(v, lo, hi); }
function loopProp(ctx, prop, t, type, isIn, num) {
  const k = prop.k;
  if (!k || k.length < 2) return keyframeValueAt(prop, t);
  const first = k[0], last = k[k.length - 1];
  const period = last.t - first.t;
  if (period <= 0) return keyframeValueAt(prop, t);
  let tt;
  const off = t - first.t;
  if (type === 'cycle' || type === 'offset') {
    tt = first.t + (((off % period) + period) % period);
  } else if (type === 'pingpong') {
    const m = ((off % (2 * period)) + 2 * period) % (2 * period);
    tt = first.t + (m <= period ? m : 2 * period - m);
  } else if (type === 'continue') {
    tt = t;
  } else tt = first.t + (((off % period) + period) % period);
  return keyframeValueAtNoLoop(prop, tt);
}
function keyframeValueAtNoLoop(prop, t) { return keyframeValueAt(prop, t); }

class LayerRef {
  constructor(ctx, layer) { this.__isLayerRef = true; this.ctx = ctx; this.layer = layer; }
  get(m, scope) {
    const t = scope.time;
    if (m === 'name') return this.layer.name;
    if (m === 'index') return this.ctx.comp.layers.indexOf(this.layer) + 1;
    if (m === 'transform' || m === 'xf') return makeTransformRef(this.ctx, this.layer, t);
    if (m === 'effect') return { /* TODO */ };
    if (m === 'width') { const c = this.layer.content; return c.fontSize ? evalProp(this.ctx, c.fontSize, t) : 0; }
    if (m === 'height') return 0;
    throw new ExprError('图层没有属性: ' + m);
  }
  callProp(m, args, scope) {
    if (m === 'effect') return new PropRef(tt => 0);
    throw new ExprError('图层没有方法: ' + m);
  }
}
function makeLayerRef(ctx, layer) { return layer ? new LayerRef(ctx, layer) : new Proxy({}, { get() { throw new ExprError('thisLayer 不可用'); } }); }
function makeTransformRef(ctx, layer, t) {
  const tr = layer.transform;
  const r = evalProp(ctx, tr.rotation, t);
  return {
    anchor: evalProp(ctx, tr.anchor, t),
    position: evalProp(ctx, tr.position, t),
    scale: evalProp(ctx, tr.scale, t),
    rotation: Array.isArray(r) ? r[2] : r,
    rotationZ: Array.isArray(r) ? r[2] : r,
    rotationX: Array.isArray(r) ? r[0] : 0,
    rotationY: Array.isArray(r) ? r[1] : 0,
    opacity: evalProp(ctx, tr.opacity, t),
  };
}
class CompRef {
  constructor(ctx, comp) { this.__isCompRef = true; this.ctx = ctx; this.comp = comp; }
  get(m, scope) {
    if (m === 'name') return this.comp.name;
    if (m === 'width') return this.comp.width;
    if (m === 'height') return this.comp.height;
    if (m === 'fps') return this.comp.fps;
    if (m === 'duration') return this.comp.duration;
    if (m === 'layer') return (a) => {
      let l = null;
      if (typeof a === 'number') l = this.comp.layers[Math.floor(a) - 1];
      else l = layerByName(this.comp, String(a));
      if (!l) throw new ExprError('找不到图层: ' + a);
      return makeLayerRef(this.ctx, l);
    };
    if (m === 'numLayers') return this.comp.layers.length;
    throw new ExprError('合成没有属性: ' + m);
  }
}
function makeCompRef(ctx, comp) { return new CompRef(ctx, comp); }

// ---------- transforms ----------
export function evalTransform(ctx, layer, t = ctx.time) {
  const tr = layer.transform;
  return {
    anchor: evalProp(ctx, tr.anchor, t),
    position: evalProp(ctx, tr.position, t),
    scale: evalProp(ctx, tr.scale, t),
    rotation: evalProp(ctx, tr.rotation, t),
    opacity: evalProp(ctx, tr.opacity, t),
  };
}
export function localMatrix(tr) {
  const [ax, ay, az] = tr.anchor, [px, py, pz] = tr.position;
  const [sx, sy, sz] = tr.scale.map(v => v / 100);
  const [rx, ry, rz] = tr.rotation.map(deg);
  let m = m4translate(px, py, pz);
  m = m4mul(m, m4rotZ(rz)); m = m4mul(m, m4rotY(ry)); m = m4mul(m, m4rotX(rx));
  m = m4mul(m, m4scale(sx, sy, sz));
  m = m4mul(m, m4translate(-ax, -ay, -az));
  return m;
}
export function worldMatrix(ctx, layer, t = ctx.time, stopAt = null) {
  const tr = evalTransform(ctx, layer, t);
  let m = localMatrix(tr);
  let p = layer.parentId ? findLayer(ctx.comp, layer.parentId) : null;
  while (p && p.id !== stopAt) {
    const ptr = evalTransform(ctx, p, t);
    m = m4mul(localMatrix(ptr), m);
    p = p.parentId ? findLayer(ctx.comp, p.parentId) : null;
  }
  return m;
}
// position motion path info for gizmos: array of {p:[x,y,z], si, so} from keyframes
export function positionPath(ctx, layer) {
  const k = layer.transform.position.k;
  if (!k || k.length < 2) return null;
  return k.map(kk => ({ p: kk.val, si: kk.si || [0, 0, 0], so: kk.so || [0, 0, 0], t: kk.t }));
}
// sample the spatial path with arc-length parameterization; returns {point, dist}
export function pathSample(points, s) {
  // build cumulative length
  const segs = []; let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const len = pathSegLength(a, b, 16);
    segs.push({ a, b, len, start: total }); total += len;
  }
  s = clamp(s, 0, total);
  for (const sgm of segs) {
    if (s <= sgm.start + sgm.len || sgm === segs[segs.length - 1]) {
      const u = sgm.len > 0 ? clamp((s - sgm.start) / sgm.len, 0, 1) : 0;
      return { point: pathSegPoint(sgm.a, sgm.b, u), total };
    }
  }
  return { point: points[points.length - 1].p, total };
}
export function pathSegPoint(a, b, u) {
  const p0 = a.p, p1 = [a.p[0] + a.so[0], a.p[1] + a.so[1], (a.p[2] || 0) + (a.so[2] || 0)];
  const p3 = b.p, p2 = [b.p[0] + b.si[0], b.p[1] + b.si[1], (b.p[2] || 0) + (b.si[2] || 0)];
  const v = [0, 1, 2].map(i => {
    const u2 = 1 - u;
    return u2 * u2 * u2 * p0[i] + 3 * u2 * u2 * u * p1[i] + 3 * u2 * u * u * p2[i] + u * u * u * p3[i];
  });
  return v;
}
export function pathSegLength(a, b, n = 16) {
  let L = 0, prev = a.p;
  for (let i = 1; i <= n; i++) { const p = pathSegPoint(a, b, i / n); L += Math.hypot(p[0] - prev[0], p[1] - prev[1], (p[2] || 0) - (prev[2] || 0)); prev = p; }
  return L;
}
// evaluated position honoring spatial interpolation
export function evalPosition(ctx, layer, t = ctx.time) {
  const prop = layer.transform.position;
  const v = evalProp(ctx, prop, t);
  const k = prop.k;
  if (!k || k.length < 2 || !Array.isArray(v)) return v;
  // find segment
  if (t <= k[0].t) return k[0].val;
  if (t >= k[k.length - 1].t) return k[k.length - 1].val;
  let i = 0; while (i < k.length - 2 && k[i + 1].t < t) i++;
  const k0 = k[i], k1 = k[i + 1];
  const u = clamp((t - k0.t) / (k1.t - k0.t), 0, 1);
  let e = u;
  if (!(k0.ot.type === 'linear' && k1.it.type === 'linear')) e = easeU(u, k0.ot, k1.it);
  // spatial: if keyframes have spatial tangents -> arc-length uniform
  if (k0.so || k1.si) {
    const pts = [{ p: k0.val, so: k0.so || [0, 0, 0] }, { p: k1.val, si: k1.si || [0, 0, 0] }];
    const L = pathSegLength(pts[0], pts[1], 24);
    return pathSegPoint(pts[0], pts[1], L > 0 ? (L * e) / L : e);
  }
  return v;
}
