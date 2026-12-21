// 动画属性：关键帧、时间/空间插值、表达式求值入口、图层变换与父级
import {
  clamp, lerp, m2Identity, m2Mul, m2Invert, m2Point, m2Dir, m2From2D, m4, deg2rad, rad2deg,
} from './math.js';
import { evaluateExpression } from './expr.js';

const propErrors = new WeakMap();
export function getPropError(prop) { return propErrors.get(prop) || null; }
export function clearPropError(prop) { propErrors.delete(prop); }

export function makeProp(value, opts = {}) {
  const p = {
    value: cloneVal(value),
    keys: [],
    expr: opts.expr || '',
    exprEnabled: !!opts.exprEnabled,
    spatial: !!opts.spatial,
  };
  if (Array.isArray(value) && opts.spatial) p.spatial = true;
  return p;
}
export function cloneVal(v) { return Array.isArray(v) ? v.slice() : (typeof v === 'object' && v !== null ? JSON.parse(JSON.stringify(v)) : v); }
export function valEq(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  return Math.abs(a - b) < 1e-9;
}
export function getProp(obj, path) {
  if (!obj) return undefined;
  if (path.includes('.')) {
    let cur = obj;
    for (const k of path.split('.')) { if (cur == null) return undefined; cur = cur[k]; }
    return cur;
  }
  return obj[path];
}
export function getPath(obj, path) {
  let cur = obj;
  for (const k of path.split('.')) { if (cur == null) return undefined; cur = cur[k]; }
  return cur;
}
export function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
  cur[parts[parts.length - 1]] = value;
}

// ---------- keyframe helpers ----------
export function sortKeys(prop) {
  prop.keys.sort((a, b) => a.t - b.t);
  return prop;
}
export function defaultHandle() { return { interp: 'linear', dt: 0.33, dv: 1 / 3 }; }
export function makeKey(t, v, opts = {}) {
  return {
    t, v: cloneVal(v),
    in: Object.assign(defaultHandle(), opts.in || {}),
    out: Object.assign(defaultHandle(), opts.out || {}),
    spatial: opts.spatial || 'linear',
    sIn: opts.sIn ? opts.sIn.slice() : [0, 0],
    sOut: opts.sOut ? opts.sOut.slice() : [0, 0],
  };
}
export function keyAtTime(prop, t, eps = 1e-4) {
  return prop.keys.find((k) => Math.abs(k.t - t) < eps) || null;
}
export function insertKey(prop, t, v, opts = {}) {
  const existing = keyAtTime(prop, t);
  if (existing) { existing.v = cloneVal(v); return existing; }
  const k = makeKey(t, v, opts);
  // inherit spatial shape when adding to spatial prop
  if (prop.spatial) {
    k.spatial = opts.spatial || 'smooth';
    k.sIn = opts.sIn || [0, 0];
    k.sOut = opts.sOut || [0, 0];
  }
  prop.keys.push(k);
  sortKeys(prop);
  return k;
}
export function removeKeyAt(prop, t) {
  const i = prop.keys.findIndex((k) => Math.abs(k.t - t) < 1e-4);
  if (i >= 0) { prop.keys.splice(i, 1); return true; }
  return false;
}
export function setPropAtTime(prop, t, v) {
  if (prop.keys.length > 0) {
    insertKey(prop, t, v);
  } else {
    prop.value = cloneVal(v);
  }
}
export function toggleStopwatch(prop, t, value) {
  if ((prop.keys || []).length > 0) {
    prop.value = cloneVal(value);
    prop.keys = [];
  } else {
    prop.keys = [makeKey(t, value)];
  }
}
export function setKeyInterp(key, side, interp) {
  const h = key[side] || (key[side] = defaultHandle());
  h.interp = interp;
  if (interp === 'bezier') {
    if (side === 'out') { h.dt = h.dt ?? 0.33; h.dv = h.dv ?? 0; }
    else { h.dt = h.dt ?? 0.33; h.dv = h.dv ?? 0; }
  }
}
export function easeKey(key, both = true) {
  if (both) {
    key.in = { interp: 'bezier', dt: 0.33, dv: 0 };
    key.out = { interp: 'bezier', dt: 0.33, dv: 0 };
  } else {
    key.out = { interp: 'bezier', dt: 0.33, dv: 0 };
  }
}
export function smoothKey(key) {
  key.in = { interp: 'bezier', dt: 0.33, dv: 1 / 3 };
  key.out = { interp: 'bezier', dt: 0.33, dv: 1 / 3 };
}

// ---------- evaluation ----------
function cubic2(p0, p1, p2, p3, s) {
  const u = 1 - s;
  return u * u * u * p0 + 3 * u * u * s * p1 + 3 * u * s * s * p2 + s * s * s * p3;
}
function temporalProgress(a, b, u) {
  if (a.out && a.out.interp === 'hold') return 0;
  const bezA = a.out && a.out.interp === 'bezier';
  const bezB = b.in && b.in.interp === 'bezier';
  if (!bezA && !bezB) return clamp(u, 0, 1);
  const h1 = bezA ? a.out : { dt: 0.33, dv: 1 / 3 };
  const h2 = bezB ? b.in : { dt: 0.33, dv: 1 / 3 };
  const x1 = clamp(h1.dt ?? 0.33, 0.001, 0.99), y1 = h1.dv ?? 1 / 3;
  const x2 = 1 - clamp(h2.dt ?? 0.33, 0.001, 0.99), y2 = 1 - (h2.dv ?? 1 / 3);
  let lo = 0, hi = 1, s = u;
  for (let i = 0; i < 18; i++) {
    const x = cubic2(0, x1, x2, 1, s);
    if (Math.abs(x - u) < 1e-7) break;
    if (x < u) lo = s; else hi = s;
    s = (lo + hi) / 2;
  }
  return clamp(cubic2(0, y1, y2, 1, s), -0.5, 1.5);
}

function cubic3(p0, p1, p2, p3, s) {
  const u = 1 - s;
  return [
    u * u * u * p0[0] + 3 * u * u * s * p1[0] + 3 * u * s * s * p2[0] + s * s * s * p3[0],
    u * u * u * p0[1] + 3 * u * u * s * p1[1] + 3 * u * s * s * p2[1] + s * s * s * p3[1],
  ];
}
function spatialEval(a, b, w) {
  const p0 = a.v, p3 = b.v;
  const aCurved = a.spatial === 'smooth' || a.spatial === 'corner';
  const bCurved = b.spatial === 'smooth' || b.spatial === 'corner';
  const curved = ((aCurved && a.sOut && Math.hypot(a.sOut[0], a.sOut[1]) > 1e-6) ||
    (bCurved && b.sIn && Math.hypot(b.sIn[0], b.sIn[1]) > 1e-6));
  if (!curved) {
    return p0.map((v, i) => lerp(v, p3[i] ?? v, w));
  }
  const cp1 = a.spatial === 'smooth'
    ? [p0[0] + (a.sOut?.[0] || 0), p0[1] + (a.sOut?.[1] || 0)]
    : (a.spatial === 'corner'
      ? [p0[0] + (a.sOut?.[0] || 0), p0[1] + (a.sOut?.[1] || 0)]
      : [p0[0] + (p3[0] - p0[0]) / 3, p0[1] + (p3[1] - p0[1]) / 3]);
  const cp2 = b.spatial === 'smooth'
    ? [p3[0] + (b.sIn?.[0] || 0), p3[1] + (b.sIn?.[1] || 0)]
    : (b.spatial === 'corner'
      ? [p3[0] + (b.sIn?.[0] || 0), p3[1] + (b.sIn?.[1] || 0)]
      : [p3[0] + (p0[0] - p3[0]) / 3, p3[1] + (p0[1] - p3[1]) / 3]);
  const N = 48;
  const samples = [];
  let total = 0, prev = cubic3(p0, cp1, cp2, p3, 0);
  samples.push({ s: 0, d: 0, p: prev });
  for (let i = 1; i <= N; i++) {
    const s = i / N;
    const p = cubic3(p0, cp1, cp2, p3, s);
    total += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    samples.push({ s, d: total, p });
    prev = p;
  }
  if (total < 1e-9) return [p0[0], p0[1]];
  const dist = clamp(w, 0, 1) * total;
  let k = 1;
  while (k < samples.length - 1 && samples[k].d < dist) k++;
  const s0 = samples[k - 1], s1 = samples[k];
  const f = (dist - s0.d) / ((s1.d - s0.d) || 1);
  const sp = lerp(s0.s, s1.s, f);
  const out = cubic3(p0, cp1, cp2, p3, sp);
  if (p0.length > 2) out.push(lerp(p0[2], p3[2] ?? p0[2], w));
  return out;
}
function lerpAny(a, b, w) {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, w);
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return w < 0.5 ? cloneVal(a) : cloneVal(b);
    return a.map((v, i) => lerpAny(v, b[i], w));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const av = a[k], bv = b[k];
      if (typeof av === 'number' && typeof bv === 'number') out[k] = lerp(av, bv, w);
      else if (av !== undefined && bv !== undefined && typeof av === 'object' && typeof bv === 'object') out[k] = lerpAny(av, bv, w);
      else out[k] = w < 0.5 ? cloneVal(av) : cloneVal(bv);
    }
    return out;
  }
  return w < 0.5 ? cloneVal(a) : cloneVal(b);
}
function evalKeysRange(prop, keys, time) {
  const n = keys.length;
  if (!n) return cloneVal(prop.value);
  if (time <= keys[0].t) return cloneVal(keys[0].v);
  if (time >= keys[n - 1].t) return cloneVal(keys[n - 1].v);
  let i = 0;
  while (i < n - 2 && keys[i + 1].t <= time) i++;
  const a = keys[i], b = keys[i + 1];
  const span = b.t - a.t || 1e-9;
  const u = clamp((time - a.t) / span, 0, 1);
  const w = temporalProgress(a, b, u);
  if (prop.spatial && Array.isArray(a.v) && a.v.length >= 2) return spatialEval(a, b, w);
  if (Array.isArray(a.v) && Array.isArray(b.v) && a.v.some((v) => v && typeof v === 'object')) return lerpAny(a.v, b.v, w);
  if (a.v && b.v && typeof a.v === 'object' && typeof b.v === 'object' && !Array.isArray(a.v)) return lerpAny(a.v, b.v, w);
  if (Array.isArray(a.v)) return a.v.map((v, k) => lerp(v, b.v[k] ?? v, w));
  return lerp(a.v, b.v, w);
}
export function evalKeyedOnly(prop, time) {
  if (!prop.keys || !prop.keys.length) return cloneVal(prop.value);
  return evalKeysRange(prop, prop.keys, time);
}
export function evalKeyedBase(prop, time) {
  return evalKeyedOnly(prop, time);
}
export function loopOutValue(prop, time, type = 'cycle', numKeyframes = 0) {
  const keys = prop.keys || [];
  if (!keys.length) return null;
  let use = keys;
  if (numKeyframes > 0 && keys.length > numKeyframes + 1) {
    use = keys.slice(keys.length - 1 - numKeyframes);
  }
  const first = use[0], last = use[use.length - 1];
  if (time <= last.t) return null;
  const period = last.t - first.t;
  if (period <= 1e-9) return cloneVal(last.v);
  if (type === 'pingpong') {
    const ph = ((time - first.t) % (2 * period) + 2 * period) % (2 * period);
    const tt = ph <= period ? first.t + ph : first.t + (2 * period - ph);
    return evalKeysRange(prop, use, tt);
  }
  const tt = first.t + (((time - first.t) % period) + period) % period;
  return evalKeysRange(prop, use, tt);
}

export function createEvalContext(comp, time) {
  const ctx = {
    comp, time, timeOverride: null,
    stack: [], errors: [],
    matrixCache: new Map(),
    nodeCache: new Map(),
  };
  ctx.keyedAt = (prop, t) => evalKeyedOnly(prop, t);
  ctx.loopOutValue = (prop, t, type, n) => loopOutValue(prop, t, type, n);
  ctx.evalPropAtTime = (prop, owner, t) => {
    const prevTime = ctx.time;
    ctx.time = t;
    try { return evaluateProp(prop, t, ctx, owner); }
    finally { ctx.time = prevTime; }
  };
  return ctx;
}

export function evaluateProp(prop, time, ctx, owner) {
  if (!prop) return 0;
  if (ctx.stack.includes(prop)) {
    const msg = '检测到循环引用，已退回关键帧值';
    const err = new Error(msg);
    err.cycle = true;
    throw err;
  }
  const base = evalKeyedBase(prop, time);
  if (prop.exprEnabled && prop.expr && prop.expr.trim()) {
    ctx.stack.push(prop);
    try {
      let result;
      try {
        result = evaluateExpression(prop, owner, time, base, ctx);
      } catch (e) {
        if (e && e.cycle) {
          if (ctx.stack.length > 1) throw e;
          const msg = '检测到循环引用，已退回关键帧值';
          propErrors.set(prop, msg);
          ctx.errors.push({ prop, owner, message: msg, cycle: true });
          return base;
        }
        propErrors.set(prop, e && e.message ? e.message : String(e));
        ctx.errors.push({ prop, owner, message: propErrors.get(prop) });
        return base;
      }
      propErrors.delete(prop);
      if (typeof result === 'object' && result !== null && typeof result.valueOf === 'function' && !Array.isArray(result)) {
        const v = Number(result);
        if (!Number.isNaN(v)) result = v;
      }
      if (typeof result === 'number' && !Number.isFinite(result)) {
        propErrors.set(prop, '表达式结果为非有限数值');
        return base;
      }
      if (typeof result === 'number' && Array.isArray(base)) {
        result = base.map(() => result);
      }
      if (Array.isArray(result)) {
        result = result.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
        if (Array.isArray(base)) while (result.length < base.length) result.push(base[result.length]);
      }
      return result;
    } finally {
      ctx.stack.pop();
    }
  }
  propErrors.delete(prop);
  return base;
}

// ---------- layer transforms ----------
export const PROP_NAMES = {
  'transform.anchor': '锚点', 'transform.position': '位置', 'transform.scale': '缩放',
  'transform.rotation': '旋转', 'transform.rotationX': 'X 旋转', 'transform.rotationY': 'Y 旋转',
  'transform.opacity': '不透明度',
};

export function evalTransform(layer, time, ctx) {
  const tr = layer.transform;
  const anchor = evaluateProp(tr.anchor, time, ctx, { layer, comp: ctx.comp });
  const position = evaluateProp(tr.position, time, ctx, { layer, comp: ctx.comp });
  const scale = evaluateProp(tr.scale, time, ctx, { layer, comp: ctx.comp });
  const rotation = evaluateProp(tr.rotation, time, ctx, { layer, comp: ctx.comp });
  const rotationX = layer.threeD ? evaluateProp(tr.rotationX, time, ctx, { layer, comp: ctx.comp }) : 0;
  const rotationY = layer.threeD ? evaluateProp(tr.rotationY, time, ctx, { layer, comp: ctx.comp }) : 0;
  const opacity = evaluateProp(tr.opacity, time, ctx, { layer, comp: ctx.comp });
  return { anchor, position, scale, rotation, rotationX, rotationY, opacity };
}

export function localMatrix2D(layer, time, ctx) {
  const t = evalTransform(layer, time, ctx);
  return m2From2D(t.position, t.rotation, t.scale, t.anchor);
}
export function localMatrix3D(layer, time, ctx) {
  const t = evalTransform(layer, time, ctx);
  return m4.fromTRS(t.position, [t.rotationX, t.rotationY, t.rotation], t.scale, t.anchor);
}
export function findLayer(comp, id) {
  if (!id || !comp) return null;
  return comp.layers.find((l) => l.id === id) || null;
}
export function layerParent(layer, comp) {
  if (!layer.parentId) return null;
  return findLayer(comp, layer.parentId);
}
export function worldMatrix2D(layer, time, ctx, _seen = null) {
  const key = `w2:${layer.id}`;
  if (ctx.matrixCache && ctx.matrixCache.has(key)) return ctx.matrixCache.get(key);
  if (_seen && _seen.has(layer.id)) return m2Identity();
  const parent = layerParent(layer, ctx.comp);
  let m;
  if (parent && !parent.threeD) {
    const seen = _seen || new Set(); seen.add(layer.id);
    m = m2Mul(worldMatrix2D(parent, time, ctx, seen), localMatrix2D(layer, time, ctx));
  } else if (parent && parent.threeD) {
    // 2D 图层挂在三维父级下：取父级三维世界矩阵的 XY 基与位移投影为 2D 仿射
    const m3 = worldMatrix3D(parent, time, ctx);
    const pm2 = [m3[0], m3[1], m3[4], m3[5], m3[12], m3[13]];
    m = m2Mul(pm2, localMatrix2D(layer, time, ctx));
  } else {
    m = localMatrix2D(layer, time, ctx);
  }
  if (ctx.matrixCache) ctx.matrixCache.set(key, m);
  return m;
}
export function worldMatrix3D(layer, time, ctx, _seen = null) {
  const key = `w3:${layer.id}`;
  if (ctx.matrixCache && ctx.matrixCache.has(key)) return ctx.matrixCache.get(key);
  const parent = layerParent(layer, ctx.comp);
  let m;
  if (parent && !parent.threeD) {
    // 2D parent for 3D layer: use z=0 version of parent world
    const pw = worldMatrix2D(parent, time, ctx);
    const m4p = [pw[0], pw[1], 0, 0, pw[2], pw[3], 0, 0, 0, 0, 1, 0, pw[4], pw[5], 0, 1];
    m = m4.multiply(m4p, localMatrix3D(layer, time, ctx));
  } else if (parent) {
    m = m4.multiply(worldMatrix3D(parent, time, ctx, _seen), localMatrix3D(layer, time, ctx));
  } else {
    m = localMatrix3D(layer, time, ctx);
  }
  if (ctx.matrixCache) ctx.matrixCache.set(key, m);
  return m;
}
export function layerOpacity(layer, time, ctx) {
  return evaluateProp(layer.transform.opacity, time, ctx, { layer, comp: ctx.comp });
}

export function parentWorldLinear(layer, time, ctx, is3D) {
  const parent = layerParent(layer, ctx.comp);
  if (!parent) return is3D ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : [1, 0, 0, 1, 0, 0];
  if (is3D) {
    const m = worldMatrix3D(parent, time, ctx);
    return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  }
  return worldMatrix2D(parent, time, ctx);
}

// world position of the layer's anchor point
export function layerWorldAnchor(layer, time, ctx) {
  const t = evalTransform(layer, time, ctx);
  if (layer.threeD) {
    const w = worldMatrix3D(layer, time, ctx);
    const p = m4.transformPoint(w, t.anchor);
    return [p[0], p[1], p[2]];
  }
  const w = worldMatrix2D(layer, time, ctx);
  return m2Point(w, t.anchor);
}

// motion path data for 2D position property (world coordinates in comp pixels)
export function motionPathData(layer, time, ctx) {
  const posProp = layer.transform.position;
  if (!posProp.keys || posProp.keys.length < 2) return null;
  const parent = layerParent(layer, ctx.comp);
  let pm = parent ? worldMatrix2D(parent, time, ctx) : [1, 0, 0, 1, 0, 0];
  const toWorld = (p) => [pm[0] * p[0] + pm[2] * p[1] + pm[4], pm[1] * p[0] + pm[3] * p[1] + pm[5]];
  const keys = posProp.keys;
  const points = [];
  for (const k of keys) {
    const wp = toWorld([k.v[0], k.v[1]]);
    const isCurve = k.spatial === 'smooth' || k.spatial === 'corner';
    const sOut = isCurve ? toWorld([k.v[0] + (k.sOut?.[0] || 0), k.v[1] + (k.sOut?.[1] || 0)]) : null;
    const sIn = isCurve ? toWorld([k.v[0] + (k.sIn?.[0] || 0), k.v[1] + (k.sIn?.[1] || 0)]) : null;
    points.push({ t: k.t, p: wp, sIn, sOut, spatial: k.spatial, key: k });
  }
  return { points, parentMatrix: pm };
}

// change parent while preserving the current visual transform at time t
export function setLayerParent(layer, newParentId, time, ctx) {
  const comp = ctx.comp;
  const tr = layer.transform;
  const tvals = evalTransform(layer, time, ctx);
  const oldWorld = layer.threeD ? worldMatrix3D(layer, time, ctx) : worldMatrix2D(layer, time, ctx);
  const newParent = newParentId ? findLayer(comp, newParentId) : null;
  let local;
  if (!newParent) {
    local = oldWorld;
  } else {
    if (layer.threeD) {
      const pw = newParent.threeD ? worldMatrix3D(newParent, time, ctx) : (() => {
        const p2 = worldMatrix2D(newParent, time, ctx);
        return [p2[0], p2[1], 0, 0, p2[2], p2[3], 0, 0, 0, 0, 1, 0, p2[4], p2[5], 0, 1];
      })();
      const pwInv = m4.invert(pw);
      const nl = m4.multiply(pwInv, oldWorld);
      const anchor = tvals.anchor;
      const pos = m4.transformPoint(nl, anchor).slice(0, 3);
      const sx = Math.hypot(nl[0], nl[1], nl[2]) || 1e-6, sy = Math.hypot(nl[4], nl[5], nl[6]) || 1e-6, sz = Math.hypot(nl[8], nl[9], nl[10]) || 1e-6;
      const d = m4.decompose(nl);
      setPropAtTime(tr.position, time, pos);
      setPropAtTime(tr.rotation, time, d.rot[2]);
      setPropAtTime(tr.rotationX, time, d.rot[0]);
      setPropAtTime(tr.rotationY, time, d.rot[1]);
      setPropAtTime(tr.scale, time, d.scale);
    } else {
      let pw = m2Identity();
      if (newParent.threeD) {
        const m = worldMatrix3D(newParent, time, ctx);
        pw = [m[0], m[1], m[4], m[5], m[12], m[13]];
      } else {
        pw = worldMatrix2D(newParent, time, ctx);
      }
      const nl = m2Mul(m2Invert(pw), oldWorld);
      const anchor = tvals.anchor;
      const pos = m2Point(nl, anchor);
      const sx = Math.hypot(nl[0], nl[1]) || 1e-6;
      const sy = Math.hypot(nl[2], nl[3]) || 1e-6;
      const rot = rad2deg(Math.atan2(nl[1], nl[0]));
      const pos3 = [pos[0], pos[1], tvals.position[2] ?? 0];
      setPropAtTime(tr.position, time, pos3);
      setPropAtTime(tr.rotation, time, rot);
      setPropAtTime(tr.scale, time, [sx * 100, sy * 100, tvals.scale[2] ?? 100]);
    }
  }
  if (!newParent) {
    if (layer.threeD) {
      const anchor = tvals.anchor;
      const pos = m4.transformPoint(local, anchor).slice(0, 3);
      const d = m4.decompose(local);
      setPropAtTime(tr.position, time, pos);
      setPropAtTime(tr.rotation, time, d.rot[2]);
      setPropAtTime(tr.rotationX, time, d.rot[0]);
      setPropAtTime(tr.rotationY, time, d.rot[1]);
      setPropAtTime(tr.scale, time, d.scale);
    } else {
      const anchor = tvals.anchor;
      const pos = m2Point(local, anchor);
      const sx = Math.hypot(local[0], local[1]) || 1e-6;
      const sy = Math.hypot(local[2], local[3]) || 1e-6;
      const rot = rad2deg(Math.atan2(local[1], local[0]));
      setPropAtTime(tr.position, time, [pos[0], pos[1], tvals.position[2] ?? 0]);
      setPropAtTime(tr.rotation, time, rot);
      setPropAtTime(tr.scale, time, [sx * 100, sy * 100, tvals.scale[2] ?? 100]);
    }
  }
  layer.parentId = newParentId || null;
}

// change anchor without moving the layer visually
export function moveAnchorKeepWorld(layer, newAnchor, time, ctx) {
  const tr = layer.transform;
  const tvals = evalTransform(layer, time, ctx);
  const oldA = tvals.anchor;
  const da = [newAnchor[0] - oldA[0], newAnchor[1] - oldA[1], (newAnchor[2] ?? oldA[2] ?? 0) - (oldA[2] ?? 0)];
  const r = deg2rad(tvals.rotation);
  const sx = tvals.scale[0] / 100, sy = tvals.scale[1] / 100, sz = (tvals.scale[2] ?? 100) / 100;
  let delta;
  if (layer.threeD) {
    const rx = deg2rad(tvals.rotationX || 0), ry = deg2rad(tvals.rotationY || 0);
    // Rz * Ry * Rx * S * da
    const ls = [da[0] * sx, da[1] * sy, da[2] * sz];
    const cx = Math.cos(rx), snx = Math.sin(rx);
    const y1 = ls[1] * cx - ls[2] * snx, z1 = ls[1] * snx + ls[2] * cx;
    const cy = Math.cos(ry), sny = Math.sin(ry);
    const x2 = ls[0] * cy + z1 * sny, z2 = -ls[0] * sny + z1 * cy;
    const cz = Math.cos(r), snz = Math.sin(r);
    delta = [x2 * cz - y1 * snz, x2 * snz + y1 * cz, z2];
  } else {
    const lx = da[0] * sx, ly = da[1] * sy;
    delta = [lx * Math.cos(r) - ly * Math.sin(r), lx * Math.sin(r) + ly * Math.cos(r), 0];
  }
  const newPos = [tvals.position[0] + delta[0], tvals.position[1] + delta[1], (tvals.position[2] ?? 0) + delta[2]];
  const newA = [newAnchor[0], newAnchor[1], newAnchor[2] ?? oldA[2] ?? 0];
  setPropAtTime(tr.anchor, time, newA);
  setPropAtTime(tr.position, time, newPos);
}

// collect animatable props of a layer for timeline / curve editor
export function collectLayerProps(layer) {
  const out = [];
  const add = (label, path, prop, group = '变换') => {
    if (prop && typeof prop === 'object' && prop.keys) out.push({ label, path, prop, group });
  };
  const tr = layer.transform || {};
  add('锚点', 'transform.anchor', tr.anchor);
  add('位置', 'transform.position', tr.position);
  add('缩放', 'transform.scale', tr.scale);
  add('旋转', 'transform.rotation', tr.rotation);
  if (layer.threeD) { add('X 旋转', 'transform.rotationX', tr.rotationX); add('Y 旋转', 'transform.rotationY', tr.rotationY); }
  add('不透明度', 'transform.opacity', tr.opacity);
  for (const [i, fx] of (layer.effects || []).entries()) {
    for (const [k, v] of Object.entries(fx)) {
      if (v && typeof v === 'object' && v.keys) add(`${fx.name || fx.type} · ${k}`, `effects.${i}.${k}`, v, '效果');
    }
  }
  for (const [i, m] of (layer.masks || []).entries()) {
    for (const [k, v] of Object.entries(m)) {
      if (v && typeof v === 'object' && v.keys) add(`蒙版 ${i + 1} · ${k}`, `masks.${i}.${k}`, v, '蒙版');
    }
  }
  if (layer.type === 'shape') {
    for (const [k, v] of Object.entries(layer.shape || {})) {
      if (v && typeof v === 'object' && v.keys) add(`形状 · ${k}`, `shape.${k}`, v, '内容');
    }
    for (const [i, op] of (layer.shape?.ops || []).entries()) {
      for (const [k, v] of Object.entries(op)) {
        if (v && typeof v === 'object' && v.keys) add(`${op.type} ${i + 1} · ${k}`, `shape.ops.${i}.${k}`, v, '形状运算');
      }
    }
  }
  if (layer.type === 'text') {
    for (const [k, v] of Object.entries(layer.text || {})) {
      if (v && typeof v === 'object' && v.keys) add(`文字 · ${k}`, `text.${k}`, v, '文字');
    }
    for (const [i, an] of (layer.text?.animators || []).entries()) {
      for (const [k, v] of Object.entries(an)) {
        if (v && typeof v === 'object' && v.keys) add(`动画器 ${i + 1} · ${k}`, `text.animators.${i}.${k}`, v, '文字动画器');
      }
    }
  }
  if (layer.type === 'geometry') {
    for (const [i, pin] of (layer.pins || []).entries()) {
      for (const [k, v] of Object.entries(pin)) {
        if (v && typeof v === 'object' && v.keys) add(`图钉 ${pin.name || i + 1} · ${k}`, `pins.${i}.${k}`, v, '图钉');
      }
    }
    const mat = layer.material || {};
    for (const [k, v] of Object.entries(mat)) {
      if (v && typeof v === 'object' && v.keys) add(`材质 · ${k}`, `material.${k}`, v, '材质');
    }
  }
  if (layer.type === 'precomp' && layer.precomp?.timeRemap) add('时间重映射', 'precomp.timeRemap', layer.precomp.timeRemap, '预合成');
  return out;
}
