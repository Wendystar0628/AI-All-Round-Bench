import { hashString, valueNoise1D } from '../core/random.js';
import { clamp, lerp } from '../core/math.js';
import { getLayerByName, getLayerById, getCompById, resolvePropByPath } from '../model/schema.js';
import { sampleKeyframesOnly } from './keyframes.js';

// Cache compiled expression functions by code string
const _fnCache = new Map();

function compileExpression(code) {
  let fn = _fnCache.get(code);
  if (fn) return fn;

  // Support implicit return for single expression or explicit statements with `return`
  const trimmed = code.trim();
  const hasReturn = /\breturn\b/.test(trimmed);
  const hasSemicolonStmt = trimmed.includes(';') && !/^[^;]+;$/.test(trimmed);
  const body =
    hasReturn || (hasSemicolonStmt && (trimmed.includes('var ') || trimmed.includes('let ') || trimmed.includes('const ')))
      ? trimmed
      : `return (\n${trimmed.replace(/;+\s*$/, '')}\n);`;

  fn = new Function(
    'ctx',
    `"use strict";
    const {
      time, value, wiggle, loopOut, loopIn, linear, ease, easeIn, easeOut,
      thisComp, thisLayer, valueAtTime, clamp, lerp,
      sin, cos, tan, abs, min, max, pow, sqrt, floor, ceil, round, PI,
      degToRad, radToDeg, Math: _M
    } = ctx;
    ${body}`
  );
  if (_fnCache.size > 400) _fnCache.clear();
  _fnCache.set(code, fn);
  return fn;
}

// Wrap a numeric or array result in a proxy/object that supports indexing AND valueAtTime
function makePropProxy(comp, layer, propPath, propObj, time, evalCallback, baseCtx) {
  const getValAt = (t) => evalCallback(comp, layer, propPath, propObj, t);
  const curVal = getValAt(time);

  // If scalar number, return wrapper that behaves like number in arithmetic & also exposes .valueAtTime()
  if (typeof curVal === 'number') {
    const numObj = new Number(curVal);
    Object.defineProperty(numObj, 'valueAtTime', {
      value: (t) => getValAt(t),
      enumerable: false,
    });
    Object.defineProperty(numObj, 'value', {
      get: () => curVal,
      enumerable: false,
    });
    return numObj;
  }

  // If array (vector), clone and attach valueAtTime
  if (Array.isArray(curVal)) {
    const arr = curVal.slice();
    Object.defineProperty(arr, 'valueAtTime', {
      value: (t) => getValAt(t),
      enumerable: false,
    });
    Object.defineProperty(arr, 'value', {
      get: () => curVal.slice(),
      enumerable: false,
    });
    return arr;
  }

  return curVal;
}

function makeLayerProxy(comp, layer, time, evalCallback) {
  if (!layer) return null;

  const makeBranch = (prefix) =>
    new Proxy(
      {},
      {
        get(_, key) {
          if (typeof key !== 'string') return undefined;
          if (key === 'name') return layer.name;
          if (key === 'id') return layer.id;
          if (key === 'inPoint') return layer.inPoint;
          if (key === 'outPoint') return layer.outPoint;
          const nextPath = prefix ? `${prefix}.${key}` : key;
          const foundProp = resolvePropByPath(layer, nextPath);
          if (foundProp) {
            return makePropProxy(comp, layer, nextPath, foundProp, time, evalCallback);
          }
          // Check if nextPath maps to an object sub-tree (e.g. transform, solid3dData.material, material)
          let node = layer;
          const parts = nextPath.split('.');
          for (const p of parts) {
            if (!node) break;
            if (Array.isArray(node)) {
              node = node.find((x) => x && (x.name === p || x.id === p || x.type === p));
            } else {
              node = node[p];
            }
          }
          if (node && typeof node === 'object') {
            return makeBranch(nextPath);
          }
          // Convenience aliases for 3D materials, extrude, deform
          if (prefix === '' && (key === 'material' || key === 'extrude' || key === 'deform')) {
            if (layer.solid3dData && layer.solid3dData[key]) {
              return makeBranch(`solid3dData.${key}`);
            }
          }
          return undefined;
        },
      }
    );

  return makeBranch('');
}

function makeCompProxy(comp, time, evalCallback) {
  return {
    name: comp.name,
    width: comp.width,
    height: comp.height,
    duration: comp.duration,
    fps: comp.fps,
    layer(nameOrId) {
      const target =
        typeof nameOrId === 'number'
          ? comp.layers[nameOrId]
          : getLayerByName(comp, nameOrId) || getLayerById(comp, nameOrId);
      if (!target) {
        throw new Error(`找不到图层："${nameOrId}"`);
      }
      return makeLayerProxy(comp, target, time, evalCallback);
    },
  };
}

function evalLoopOut(prop, time, type = 'cycle') {
  const kfs = prop?.keyframes;
  if (!kfs || kfs.length < 2) return sampleKeyframesOnly(prop, time);
  const sorted = kfs.slice().sort((a, b) => a.time - b.time);
  const t0 = sorted[0].time;
  const t1 = sorted[sorted.length - 1].time;
  const span = t1 - t0;
  if (span <= 1e-6 || time <= t1) return sampleKeyframesOnly(prop, time);
  const dt = time - t0;
  const cycleIdx = Math.floor(dt / span);
  const local = dt - cycleIdx * span;
  if (type === 'pingpong') {
    const tMapped = cycleIdx % 2 === 1 ? t1 - local : t0 + local;
    return sampleKeyframesOnly(prop, tMapped);
  }
  // 'cycle' (default)
  return sampleKeyframesOnly(prop, t0 + local);
}

function evalLoopIn(prop, time, type = 'cycle') {
  const kfs = prop?.keyframes;
  if (!kfs || kfs.length < 2) return sampleKeyframesOnly(prop, time);
  const sorted = kfs.slice().sort((a, b) => a.time - b.time);
  const t0 = sorted[0].time;
  const t1 = sorted[sorted.length - 1].time;
  const span = t1 - t0;
  if (span <= 1e-6 || time >= t0) return sampleKeyframesOnly(prop, time);
  const dt = t1 - time;
  const cycleIdx = Math.floor(dt / span);
  const local = dt - cycleIdx * span;
  if (type === 'pingpong') {
    const tMapped = cycleIdx % 2 === 1 ? t0 + local : t1 - local;
    return sampleKeyframesOnly(prop, tMapped);
  }
  return sampleKeyframesOnly(prop, t1 - local);
}

function evalRangeMap(t, a, b, c, d, mode) {
  if (c === undefined && d === undefined) {
    // 3-arg shorthand: linear(t, value1, value2) over [0, 1]
    c = a;
    d = b;
    a = 0;
    b = 1;
  }
  const raw = b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a), 0, 1);
  let k = raw;
  if (mode === 'ease') k = raw * raw * (3 - 2 * raw);
  else if (mode === 'easeIn') k = raw * raw;
  else if (mode === 'easeOut') k = 1 - (1 - raw) * (1 - raw);

  if (Array.isArray(c) && Array.isArray(d)) {
    return c.map((vc, i) => lerp(vc, d[i] ?? vc, k));
  }
  return lerp(Number(c) || 0, Number(d) || 0, k);
}

function unwrapExprResult(val) {
  if (val instanceof Number) return val.valueOf();
  if (Array.isArray(val)) return val.map((x) => (x instanceof Number ? x.valueOf() : x));
  return val;
}

export function evaluateExpression(comp, layer, propPath, propObj, time, baseValue, evalCallback, errorsOut, hadCycleFn = null) {
  const code = propObj.expression?.code?.trim();
  if (!code) return baseValue;

  const seedBase = hashString(`${layer?.id || 'l'}:${propPath}`);

  const ctx = {
    time,
    value: Array.isArray(baseValue) ? baseValue.slice() : baseValue,
    wiggle: (freq = 1, amp = 10, octaves = 1) => {
      const f = Number(freq) || 0;
      const a = Number(amp) || 0;
      if (f === 0 || a === 0) return Array.isArray(baseValue) ? baseValue.slice() : baseValue;
      const noiseAt = (offsetSeed) => {
        let sum = 0;
        let weight = 1;
        let norm = 0;
        const oct = Math.max(1, Math.min(4, octaves | 0));
        for (let i = 0; i < oct; i++) {
          sum += valueNoise1D(time * f * (1 << i), seedBase + offsetSeed + i * 71) * weight;
          norm += weight;
          weight *= 0.5;
        }
        return (norm > 0 ? sum / norm : 0) * a;
      };
      if (Array.isArray(baseValue)) {
        return baseValue.map((v, idx) => (typeof v === 'number' ? v + noiseAt(idx * 131 + 17) : v));
      }
      if (typeof baseValue === 'number') {
        return baseValue + noiseAt(17);
      }
      return baseValue;
    },
    loopOut: (type = 'cycle') => evalLoopOut(propObj, time, type),
    loopIn: (type = 'cycle') => evalLoopIn(propObj, time, type),
    linear: (t, a, b, c, d) => evalRangeMap(t, a, b, c, d, 'linear'),
    ease: (t, a, b, c, d) => evalRangeMap(t, a, b, c, d, 'ease'),
    easeIn: (t, a, b, c, d) => evalRangeMap(t, a, b, c, d, 'easeIn'),
    easeOut: (t, a, b, c, d) => evalRangeMap(t, a, b, c, d, 'easeOut'),
    thisComp: makeCompProxy(comp, time, evalCallback),
    thisLayer: makeLayerProxy(comp, layer, time, evalCallback),
    valueAtTime: (t) => sampleKeyframesOnly(propObj, t),
    clamp,
    lerp,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    abs: Math.abs,
    min: Math.min,
    max: Math.max,
    pow: Math.pow,
    sqrt: Math.sqrt,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    PI: Math.PI,
    degToRad: (d) => (d * Math.PI) / 180,
    radToDeg: (r) => (r * 180) / Math.PI,
    Math,
  };

  try {
    const fn = compileExpression(code);
    const raw = unwrapExprResult(fn(ctx));
    // Validate result compatibility
    if (raw === undefined || raw === null || (typeof raw === 'number' && !Number.isFinite(raw))) {
      throw new Error('表达式返回了无效数值 (NaN/undefined)');
    }
    if (Array.isArray(baseValue) && !Array.isArray(raw)) {
      if (typeof raw === 'number') return baseValue.map(() => raw);
      throw new Error('表达式返回类型与向量属性不匹配');
    }
    if (typeof baseValue === 'number' && typeof raw !== 'number') {
      throw new Error(`表达式需返回数值，当前为 ${typeof raw}`);
    }
    if (errorsOut && !(hadCycleFn && hadCycleFn())) errorsOut.delete(`${layer?.id}:${propPath}`);
    return raw;
  } catch (err) {
    if (errorsOut) {
      errorsOut.set(`${layer?.id}:${propPath}`, err?.message || String(err));
    }
    return baseValue;
  }
}

export function clearExpressionCache() {
  _fnCache.clear();
}
