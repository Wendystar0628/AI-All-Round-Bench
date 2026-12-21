// 表达式求值器：AE 风格属性访问、引用、wiggle、loopOut、linear/ease、valueAtTime
import { clamp, lerp, hashStr, valueNoise1, smoothstep } from './math.js';

const compileCache = new Map();
const num = (v) => {
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) return v.length === 1 ? v[0] : (v[0] ?? 0);
  if (v && typeof v === 'object') {
    if (typeof v.__rawValue === 'function') return num(v.__rawValue());
    const n = Number(v);
    return Number.isNaN(n) ? 0 : n;
  }
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
};
const wrapValue = (v) => {
  if (Array.isArray(v)) return makeArrayProxy(v);
  return v;
};

function makeArrayProxy(arr) {
  return new Proxy(arr, {
    get(target, key) {
      if (key === 'x') return target[0] ?? 0;
      if (key === 'y') return target[1] ?? 0;
      if (key === 'z') return target[2] ?? 0;
      if (key === 'w') return target[3] ?? 0;
      if (key === '__rawValue') return () => target.slice();
      if (key === Symbol.toPrimitive) return (hint) => {
        if (hint === 'string') return target.join(',');
        return target.length === 1 ? target[0] : NaN;
      };
      if (key === 'valueOf') return () => target.length === 1 ? target[0] : NaN;
      return target[key];
    },
  });
}

function mapVals(c, d, fn) {
  if (Array.isArray(c) || Array.isArray(d)) {
    const cc = Array.isArray(c) ? c : [c, c, c];
    const dd = Array.isArray(d) ? d : [d, d, d];
    const n = Math.max(cc.length, dd.length);
    const out = [];
    for (let i = 0; i < n; i++) out.push(fn(num(cc[i] ?? cc[cc.length - 1]), num(dd[i] ?? dd[dd.length - 1])));
    return out;
  }
  return fn(num(c), num(d));
}

function createGlobals(prop, owner, base, ctx) {
  const layer = owner?.layer || null;
  const comp = owner?.comp || ctx.comp;
  const seed = hashStr((layer?.id || 'layer') + '|' + (prop?.expr || ''));
  const propProxy = makePropProxy(prop, owner, base, ctx);
  const globals = {};
  Object.defineProperties(globals, {
    time: { get: () => ctx.time },
    value: { get: () => (Array.isArray(base) ? makeArrayProxy(base.slice()) : base) },
    thisComp: { get: () => makeCompProxy(comp, ctx) },
    thisLayer: { get: () => (layer ? makeLayerProxy(layer, comp, ctx) : null) },
    thisProperty: { get: () => propProxy },
  });
  globals.Math = Math;
  globals.comp = (nameOrId) => {
    const key = String(nameOrId);
    const proj = comp && comp._project;
    let target = null;
    if (proj && Array.isArray(proj.comps)) target = proj.comps.find((c) => c.name === key || c.id === key) || null;
    if (!target && comp && (comp.name === key || comp.id === key)) target = comp;
    if (!target) throw new Error(`找不到合成 “${key}”`);
    return makeCompProxy(target, ctx);
  };
  globals.clamp = (v, a, b) => clamp(num(v), num(a), num(b));
  globals.linear = (t, a, b, c, d) => {
    t = num(t); a = num(a); b = num(b);
    if (Math.abs(b - a) < 1e-12) return Array.isArray(c) ? c.slice() : c;
    const u = clamp((t - a) / (b - a), 0, 1);
    return mapVals(c, d, (cc, dd) => lerp(cc, dd, u));
  };
  globals.ease = (t, a, b, c, d) => {
    t = num(t); a = num(a); b = num(b);
    if (Math.abs(b - a) < 1e-12) return Array.isArray(c) ? c.slice() : c;
    const u = smoothstep(a, b, t);
    return mapVals(c, d, (cc, dd) => lerp(cc, dd, u));
  };
  globals.easeIn = (t, a, b, c, d) => {
    const u = clamp((num(t) - num(a)) / (num(b) - num(a) || 1), 0, 1);
    return mapVals(c, d, (cc, dd) => lerp(cc, dd, u * u * u));
  };
  globals.easeOut = (t, a, b, c, d) => {
    const u = clamp((num(t) - num(a)) / (num(b) - num(a) || 1), 0, 1);
    return mapVals(c, d, (cc, dd) => lerp(cc, dd, 1 - Math.pow(1 - u, 3)));
  };
  const doWiggle = (freq, amp, octaves = 1, ampMult = 0.5) => {
    const f = num(freq), a = num(amp), oct = Math.max(1, Math.round(num(octaves) || 1));
    const t = ctx.time;
    const evalComp = (arr, baseVal) => {
      const n = arr ? arr.length : 1;
      const out = [];
      for (let k = 0; k < n; k++) {
        let sum = 0, ampSum = 0;
        for (let o = 0; o < oct; o++) {
          const oa = a * Math.pow(ampMult, o);
          const nv = valueNoise1(t * f * Math.pow(2, o) + 17.17 * (o + 1) + k * 7.13, seed + o * 13 + k * 101);
          sum += (nv * 2 - 1) * oa;
          ampSum += oa;
        }
        out.push((baseVal !== undefined ? baseVal : (arr ? 0 : 0)) + sum);
      }
      return arr ? out : out[0];
    };
    const kv = ctx.keyedAt(prop, t);
    if (Array.isArray(kv)) return evalComp(kv, undefined);
    return evalComp(null, num(kv));
  };
  globals.wiggle = doWiggle;
  globals.loopOut = (type = 'cycle', n = 0) => {
    const v = ctx.loopOutValue(prop, ctx.time, String(type), num(n));
    return v == null ? (Array.isArray(base) ? base.slice() : base) : v;
  };
  globals.loopIn = (type = 'cycle', n = 0) => (Array.isArray(base) ? base.slice() : base);
  globals.degreesToRadians = (d) => (num(d) * Math.PI) / 180;
  globals.radiansToDegrees = (r) => (num(r) * 180) / Math.PI;
  globals.degToRad = globals.degreesToRadians;
  globals.radToDeg = globals.radiansToDegrees;
  globals.random = () => {
    // deterministic pseudo random based on time + seed
    return valueNoise1(ctx.time * 91.7 + 3.1, seed + 999);
  };
  globals.seedRandom = () => {};
  globals.length = (v) => (Array.isArray(v) ? v.length : 0);
  return globals;
}

function makePropProxy(prop, owner, base, ctx) {
  const getSeed = () => hashStr((owner?.layer?.id || 'layer') + '|' + (prop?.expr || ''));
  const evalValue = () => ctx.evalPropAtTime(prop, owner, ctx.time);
  const proxy = new Proxy({}, {
    get(_t, key) {
      if (key === '__rawValue') return () => evalValue();
      if (key === 'valueOf') return () => evalValue();
      if (key === Symbol.toPrimitive) return (hint) => {
        const v = evalValue();
        if (hint === 'string') return Array.isArray(v) ? v.join(', ') : String(v);
        return Array.isArray(v) ? (v.length === 1 ? v[0] : NaN) : v;
      };
      if (key === 'toString') return () => {
        const v = evalValue();
        return Array.isArray(v) ? v.join(', ') : String(v);
      };
      if (key === 'x' || key === 'r') { const v = evalValue(); return Array.isArray(v) ? (v[0] ?? 0) : v; }
      if (key === 'y' || key === 'g') { const v = evalValue(); return Array.isArray(v) ? (v[1] ?? 0) : 0; }
      if (key === 'z' || key === 'b') { const v = evalValue(); return Array.isArray(v) ? (v[2] ?? 0) : 0; }
      if (key === 'valueAtTime' || key === 'valueAtTimeFinal') return (tt) => {
        const t = num(tt);
        if (ctx.stack.includes(prop)) {
          const e = new Error('检测到循环引用，已退回关键帧值'); e.cycle = true; throw e;
        }
        return wrapValue(ctx.evalPropAtTime(prop, owner, t));
      };
      if (key === 'wiggle') return (freq, amp, octaves = 1, ampMult = 0.5) => {
        const f = num(freq), a = num(amp), oct = Math.max(1, Math.round(num(octaves) || 1));
        const t = ctx.time, seed = getSeed();
        const kv = ctx.keyedAt(prop, t);
        const wig = (k, baseV) => {
          let sum = 0;
          for (let o = 0; o < oct; o++) {
            const oa = a * Math.pow(ampMult, o);
            const nv = valueNoise1(t * f * Math.pow(2, o) + 17.17 * (o + 1) + k * 7.13, seed + o * 13 + k * 101);
            sum += (nv * 2 - 1) * oa;
          }
          return baseV + sum;
        };
        if (Array.isArray(kv)) return kv.map((v, k) => wig(k, v));
        return wig(0, num(kv));
      };
      if (key === 'loopOut') return (type = 'cycle', n = 0) => {
        const v = ctx.loopOutValue(prop, ctx.time, String(type), num(n));
        if (v == null) return wrapValue(evalValue());
        return wrapValue(v);
      };
      if (key === 'loopIn') return () => wrapValue(evalValue());
      if (key === 'length') { const v = evalValue(); return Array.isArray(v) ? v.length : 0; }
      if (typeof key === 'string' && /^\d+$/.test(key)) {
        const v = evalValue();
        return Array.isArray(v) ? wrapValue(v[Number(key)]) : v;
      }
      return undefined;
    },
  });
  return proxy;
}

function propOrThrow(obj, key, label) {
  if (!obj || !obj[key]) throw new Error(`找不到属性：${label}`);
  return obj[key];
}

function makeTransformProxy(layer, comp, ctx) {
  const tr = layer.transform || {};
  const map = {
    anchorPoint: 'anchor', anchor: 'anchor', position: 'position', scale: 'scale',
    rotation: 'rotation', rotationZ: 'rotation', rotationX: 'rotationX', rotationY: 'rotationY',
    opacity: 'opacity',
  };
  return new Proxy({}, {
    get(_t, key) {
      if (typeof key !== 'string') return undefined;
      const k = map[key];
      if (!k) return undefined;
      return makePropProxy(propOrThrow(tr, k, `transform.${key}`), { layer, comp }, 0, ctx);
    },
  });
}

function makeLayerProxy(layer, comp, ctx) {
  return new Proxy({}, {
    get(_t, key) {
      if (key === 'transform') return makeTransformProxy(layer, comp, ctx);
      if (key === 'name') return layer.name;
      if (key === 'index') return comp.layers.indexOf(layer) + 1;
      if (key === 'enabled' || key === 'visible') return layer.enabled !== false;
      if (key === 'hasParent') return !!layer.parentId;
      if (key === 'text') {
        return new Proxy({}, {
          get(__, tk) {
            if (tk === 'sourceText') {
              if (layer.text?.content && layer.text.content.keys) return makePropProxy(layer.text.content, { layer, comp }, layer.text.content.value, ctx);
              return layer.text?.content?.value ?? '';
            }
            return undefined;
          },
        });
      }
      if (key === 'property') return (path) => {
        const val = path.split('.').reduce((o, k) => (o == null ? null : o[k]), layer);
        if (val && typeof val === 'object' && val.keys) return makePropProxy(val, { layer, comp }, val.value, ctx);
        throw new Error(`找不到属性：${path}`);
      };
      return undefined;
    },
  });
}

function makeCompProxy(comp, ctx) {
  return new Proxy({}, {
    get(_t, key) {
      if (key === 'width') return comp.width;
      if (key === 'height') return comp.height;
      if (key === 'duration') return comp.duration;
      if (key === 'fps') return comp.fps;
      if (key === 'numLayers') return comp.layers.length;
      if (key === 'name') return comp.name;
      if (key === 'layer') return (nameOrIndex) => {
        let layer;
        if (typeof nameOrIndex === 'number') layer = comp.layers[nameOrIndex - 1];
        else layer = comp.layers.find((l) => l.name === String(nameOrIndex));
        if (!layer) throw new Error(`找不到图层 “${nameOrIndex}”`);
        return makeLayerProxy(layer, comp, ctx);
      };
      return undefined;
    },
  });
}

function compileExpression(expr) {
  const key = expr;
  if (compileCache.has(key)) return compileCache.get(key);
  let code = String(expr).trim();
  if (code.endsWith(';')) code = code.slice(0, -1).trim();
  let body;
  const hasMulti = /[;\n]/.test(code) || /^\s*(var|let|const|if|for|while)\b/.test(code);
  if (hasMulti) {
    const idx = Math.max(code.lastIndexOf(';'), code.lastIndexOf('\n'));
    if (idx > 0) {
      const last = code.slice(idx + 1).trim();
      const head = code.slice(0, idx + 1);
      body = `${head}\nreturn (${last});`;
    } else {
      body = `return (${code});`;
    }
  } else {
    body = `return (${code});`;
  }
  let fn;
  try {
    fn = new Function('__scope', `with(__scope){\n${body}\n}`);
  } catch (e) {
    const err = new Error(`表达式语法错误：${e.message}`);
    err.syntax = true;
    throw err;
  }
  compileCache.set(key, fn);
  if (compileCache.size > 600) compileCache.clear();
  return fn;
}

export function evaluateExpression(prop, owner, time, base, ctx) {
  if (!prop || typeof prop.expr !== 'string') return base;
  const expr = prop.expr.trim();
  if (!expr) return base;
  const fn = compileExpression(expr);
  const scope = createGlobals(prop, owner, base, ctx);
  let result;
  try {
    result = fn(scope);
  } catch (e) {
    if (e && e.cycle) throw e;
    throw new Error(`表达式错误：${e && e.message ? e.message : String(e)}`);
  }
  if (result && typeof result === 'object' && typeof result.__rawValue === 'function') {
    result = result.__rawValue();
  }
  return result;
}
