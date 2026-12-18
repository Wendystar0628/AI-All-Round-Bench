// 求值上下文：属性求值（关键帧+表达式）、缓存、循环检测、变换链
import { evalKeys, sortKeys } from './props.js';
import { parse, evalAST, ExprError, EXPR_FUNCTIONS, isRef } from './expr.js';
import { getProp } from './model.js';
import { m2compose, m2mul, m2identity, m4identity, m4mul, m4translate, m4rotX, m4rotY, m4rotZ, m4scale, deg2rad, clamp, hexToRgba } from './util.js';

const astCache = new Map();
function getAST(src) {
  if (astCache.has(src)) return astCache.get(src);
  const ast = parse(src);
  if (astCache.size > 500) astCache.clear();
  astCache.set(src, ast);
  return ast;
}

export function createEvalContext(store) {
  const ctx = {
    store,
    cache: new Map(),
    transformCache: new Map(),
    errors: new Map(), // propId -> {layerId, path, msg}
  };
  return ctx;
}

export function clearEvalCaches(ctx) {
  ctx.cache.clear();
  ctx.transformCache.clear();
  ctx.errors.clear();
}

function cacheKey(comp, layer, path, time, version) {
  return version + '|' + comp.id + '|' + layer.id + '|' + path + '|' + time.toFixed(4);
}

// 求属性最终值（表达式优先，失败回退关键帧）
export function evalProp(ctx, comp, layer, path, time, stack = []) {
  const prop = getProp(layer, path);
  if (!prop) return undefined;
  const version = ctx.store.version;
  const key = cacheKey(comp, layer, path, time, version);
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const stackKey = comp.id + ':' + layer.id + ':' + path;
  let result;
  if (prop.exprOn && prop.expr && prop.expr.trim()) {
    if (stack.includes(stackKey)) {
      const err = new ExprError('表达式循环引用：' + [...stack, stackKey].join(' → '));
      ctx.errors.set(prop.id, { layerId: layer.id, path, msg: err.message });
      result = evalKeys(prop, time);
      ctx.cache.set(key, result);
      return result;
    }
    try {
      const ast = getAST(prop.expr);
      const env = buildEnv(ctx, comp, layer, path, prop, time, [...stack, stackKey]);
      let v = evalAST(ast, env);
      if (isRef(v)) v = env.evalRefAt(v, time);
      result = coerceToProp(v, prop, env);
      ctx.errors.delete(prop.id);
    } catch (e) {
      const msg = e instanceof ExprError ? e.message : ('表达式错误：' + e.message);
      ctx.errors.set(prop.id, { layerId: layer.id, path, msg });
      result = evalKeys(prop, time);
    }
  } else {
    ctx.errors.delete(prop.id);
    result = evalKeys(prop, time);
  }
  if (prop.type === 'color' && typeof result === 'string') result = hexToRgba(result);
  if (ctx.cache.size > 40000) ctx.cache.clear();
  ctx.cache.set(key, result);
  return result;
}

function coerceToProp(v, prop, env) {
  switch (prop.type) {
    case 'number': {
      if (Array.isArray(v)) return v[0] ?? 0;
      const n = Number(v);
      return Number.isNaN(n) ? 0 : n;
    }
    case 'vector2':
    case 'vector3': {
      const dim = prop.type === 'vector2' ? 2 : 3;
      let arr = Array.isArray(v) ? v : [v];
      arr = arr.map(x => Array.isArray(x) ? x[0] : Number(x) || 0);
      while (arr.length < dim) arr.push(0);
      return arr.slice(0, dim);
    }
    case 'color': {
      let arr = Array.isArray(v) ? v : [0, 0, 0];
      arr = arr.map(x => Number(x) || 0);
      while (arr.length < 3) arr.push(0);
      return arr.slice(0, 4);
    }
    case 'string': return String(v?.valueOf?.() ?? v);
    case 'bool': return !!v;
    case 'path': return (v && v.contours) ? v : prop.value;
    default: return v;
  }
}

function buildEnv(ctx, comp, layer, path, prop, time, stack) {
  const store = ctx.store;
  const keyframeValue = evalKeys(prop, time);
  const env = {
    time,
    value: keyframeValue,
    propKey: comp.id + ':' + layer.id + ':' + path,
    thisComp: { __compref: true, comp },
    thisLayer: { __layerref: true, comp, layer },
    thisProperty: { __propref: true, comp, layer, path, key: comp.id + ':' + layer.id + ':' + path },
    functions: Object.fromEntries(EXPR_FUNCTIONS.map(f => [f, true])),
    evalRefAt: (ref, t) => {
      const targetComp = ref.comp || comp;
      const targetLayer = ref.layer;
      return evalProp(ctx, targetComp, targetLayer, ref.path, t, stack);
    },
    loopExtend: (dir, type) => loopExtend(prop, time, dir, type),
  };
  return env;
}

// loopOut/loopIn：按关键帧循环扩展
export function loopExtend(prop, time, dir, type) {
  const keys = prop.keys;
  if (!prop.animated || !keys || keys.length < 2) return evalKeys(prop, time);
  sortKeys(prop);
  const first = keys[0], last = keys[keys.length - 1];
  const period = last.time - first.time;
  if (period <= 1e-9) return evalKeys(prop, time);
  let t = time;
  if (dir === 'out' && time > last.time) {
    if (type === 'pingpong') {
      const m = (time - first.time) % (2 * period);
      t = m <= period ? first.time + m : last.time - (m - period);
    } else if (type === 'offset') {
      const cycles = Math.floor((time - first.time) / period);
      const base = evalKeys(prop, last.time);
      const v = evalKeys(prop, first.time + ((time - first.time) % period));
      return addVals(base, subVals(v, evalKeys(prop, first.time)), cycles);
    } else { // cycle
      t = first.time + ((time - first.time) % period);
    }
  } else if (dir === 'in' && time < first.time) {
    if (type === 'pingpong') {
      const m = (last.time - time) % (2 * period);
      t = m <= period ? last.time - m : first.time + (m - period);
    } else {
      t = last.time - ((last.time - time) % period);
    }
  }
  return evalKeys(prop, t);
}

function addVals(a, b, k = 1) {
  if (Array.isArray(a)) return a.map((v, i) => v + (b[i] ?? 0) * k);
  return a + b * k;
}
function subVals(a, b) {
  if (Array.isArray(a)) return a.map((v, i) => v - (b[i] ?? 0));
  return a - b;
}

// 数值速度（用于速度曲线）
export function propSpeed(ctx, comp, layer, path, time) {
  const dt = 1 / 240;
  const a = evalProp(ctx, comp, layer, path, time - dt);
  const b = evalProp(ctx, comp, layer, path, time + dt);
  if (Array.isArray(a) && Array.isArray(b)) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += (b[i] - a[i]) ** 2;
    return Math.sqrt(s) / (2 * dt);
  }
  return ((b ?? 0) - (a ?? 0)) / (2 * dt);
}

// ---- 变换求值 ----
export function evalLocalM2(ctx, comp, layer, time) {
  const t = layer.transform;
  const anchor = evalProp(ctx, comp, layer, 'transform.anchor', time) || [0, 0];
  const position = evalProp(ctx, comp, layer, 'transform.position', time) || [0, 0];
  const scale = evalProp(ctx, comp, layer, 'transform.scale', time) || [100, 100];
  const rotation = evalProp(ctx, comp, layer, 'transform.rotation', time) || 0;
  return m2compose(anchor, position, scale, rotation);
}

export function evalLocalM4(ctx, comp, layer, time) {
  const t = layer.transform;
  const anchor = evalProp(ctx, comp, layer, 'transform.anchor', time) || [0, 0];
  const anchorZ = evalProp(ctx, comp, layer, 'transform.anchorZ', time) || 0;
  const position = evalProp(ctx, comp, layer, 'transform.position', time) || [0, 0];
  const positionZ = evalProp(ctx, comp, layer, 'transform.positionZ', time) || 0;
  const scale = evalProp(ctx, comp, layer, 'transform.scale', time) || [100, 100];
  const scaleZ = evalProp(ctx, comp, layer, 'transform.scaleZ', time) ?? 100;
  const rotZ = evalProp(ctx, comp, layer, 'transform.rotation', time) || 0;
  const rotX = evalProp(ctx, comp, layer, 'transform.rotationX', time) || 0;
  const rotY = evalProp(ctx, comp, layer, 'transform.rotationY', time) || 0;
  let m = m4translate(position[0], position[1], positionZ);
  m = m4mul(m, m4rotZ(deg2rad(rotZ)));
  m = m4mul(m, m4rotY(deg2rad(rotY)));
  m = m4mul(m, m4rotX(deg2rad(rotX)));
  m = m4mul(m, m4scale(scale[0] / 100, scale[1] / 100, scaleZ / 100));
  m = m4mul(m, m4translate(-anchor[0], -anchor[1], -anchorZ));
  return m;
}

export function evalWorldM4(ctx, comp, layer, time, stack = []) {
  const version = ctx.store.version;
  const key = version + '|' + comp.id + '|' + layer.id + '|' + time.toFixed(4) + '|m4';
  if (ctx.transformCache.has(key)) return ctx.transformCache.get(key);
  if (stack.includes(layer.id)) return evalLocalM4(ctx, comp, layer, time); // 父级循环保护
  const local = evalLocalM4(ctx, comp, layer, time);
  let world = local;
  if (layer.parent) {
    const parent = comp.layers.find(l => l.id === layer.parent);
    if (parent) {
      const pw = evalWorldM4(ctx, comp, parent, time, [...stack, layer.id]);
      world = m4mul(pw, local);
    }
  }
  if (ctx.transformCache.size > 20000) ctx.transformCache.clear();
  ctx.transformCache.set(key, world);
  return world;
}

export function evalWorldM2(ctx, comp, layer, time, stack = []) {
  const version = ctx.store.version;
  const key = version + '|' + comp.id + '|' + layer.id + '|' + time.toFixed(4) + '|m2';
  if (ctx.transformCache.has(key)) return ctx.transformCache.get(key);
  if (stack.includes(layer.id)) return evalLocalM2(ctx, comp, layer, time);
  const local = evalLocalM2(ctx, comp, layer, time);
  let world = local;
  if (layer.parent) {
    const parent = comp.layers.find(l => l.id === layer.parent);
    if (parent) {
      const pw = evalWorldM2(ctx, comp, parent, time, [...stack, layer.id]);
      world = m2mul(pw, local);
    }
  }
  if (ctx.transformCache.size > 20000) ctx.transformCache.clear();
  ctx.transformCache.set(key, world);
  return world;
}

export function evalOpacity(ctx, comp, layer, time) {
  const v = evalProp(ctx, comp, layer, 'transform.opacity', time);
  return clamp((v ?? 100) / 100, 0, 1);
}

// 图层在当前时刻是否激活（入出点内且可见）
export function isLayerActive(layer, time) {
  return layer.visible && time >= layer.inPoint - 1e-6 && time < layer.outPoint - 1e-6;
}
