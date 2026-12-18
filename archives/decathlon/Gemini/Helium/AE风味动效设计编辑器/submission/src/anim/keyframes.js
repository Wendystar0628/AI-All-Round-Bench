import {
  clamp,
  lerp,
  lerpValue,
  cubicBezier1D,
  cubicBezierPoint,
  cubicBezierTangent,
  solveCubicBezierU,
} from '../core/math.js';

export function sortKeyframes(kfs) {
  if (!Array.isArray(kfs)) return [];
  kfs.sort((a, b) => a.time - b.time);
  return kfs;
}

// Build an arc-length table for a 3D cubic bezier segment (p0, p1, p2, p3)
const _arcCache = new WeakMap();

export function getSpatialArcTable(kfA, kfB, samples = 64) {
  const keyA = kfA;
  let inner = _arcCache.get(keyA);
  const sig = `${kfB.id}|${kfA.value.join(',')}|${kfB.value.join(',')}|${(kfA.spatialOut || []).join(',')}|${(kfB.spatialIn || []).join(',')}|${kfA.spatialType}|${kfB.spatialType}`;
  if (inner && inner.sig === sig && inner.kfB === kfB) {
    return inner.table;
  }

  const p0 = [kfA.value[0] ?? 0, kfA.value[1] ?? 0, kfA.value[2] ?? 0];
  const p3 = [kfB.value[0] ?? 0, kfB.value[1] ?? 0, kfB.value[2] ?? 0];
  const outOff = kfA.spatialType === 'linear' ? [0, 0, 0] : (kfA.spatialOut || [0, 0, 0]);
  const inOff = kfB.spatialType === 'linear' ? [0, 0, 0] : (kfB.spatialIn || [0, 0, 0]);
  const p1 = [p0[0] + (outOff[0] ?? 0), p0[1] + (outOff[1] ?? 0), p0[2] + (outOff[2] ?? 0)];
  const p2 = [p3[0] + (inOff[0] ?? 0), p3[1] + (inOff[1] ?? 0), p3[2] + (inOff[2] ?? 0)];

  const isStraight =
    Math.hypot(outOff[0] || 0, outOff[1] || 0, outOff[2] || 0) < 1e-4 &&
    Math.hypot(inOff[0] || 0, inOff[1] || 0, inOff[2] || 0) < 1e-4;

  const lengths = new Float64Array(samples + 1);
  lengths[0] = 0;
  let prev = p0;
  let total = 0;
  if (isStraight) {
    total = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]);
    for (let i = 1; i <= samples; i++) lengths[i] = (total * i) / samples;
  } else {
    for (let i = 1; i <= samples; i++) {
      const u = i / samples;
      const pt = cubicBezierPoint(p0, p1, p2, p3, u);
      total += Math.hypot(pt[0] - prev[0], pt[1] - prev[1], pt[2] - prev[2]);
      lengths[i] = total;
      prev = pt;
    }
  }

  const table = { p0, p1, p2, p3, lengths, total, samples, isStraight };
  _arcCache.set(keyA, { sig, kfB, table });
  return table;
}

export function arcFractionToParam(table, fraction) {
  const f = clamp(fraction, 0, 1);
  if (table.isStraight || table.total < 1e-6) return f;
  const target = f * table.total;
  const { lengths, samples } = table;
  let lo = 0;
  let hi = samples;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lengths[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const idx = Math.max(1, lo);
  const l0 = lengths[idx - 1];
  const l1 = lengths[idx];
  const span = l1 - l0 || 1;
  const sub = (target - l0) / span;
  return ((idx - 1) + sub) / samples;
}

// Evaluate temporal progress factor s(tau) in R (may overshoot with bezier speed!)
export function evaluateTemporalFactor(kfA, kfB, time) {
  const dt = kfB.time - kfA.time;
  if (dt <= 1e-8) return 1;
  const tau = clamp((time - kfA.time) / dt, 0, 1);
  if (kfA.interpOut === 'hold') {
    return tau >= 1 ? 1 : 0;
  }
  if (kfA.interpOut === 'linear' && kfB.interpIn === 'linear') {
    return tau;
  }

  const outInf = clamp((kfA.outInfluence ?? 33.33) / 100, 0.01, 0.99);
  const inInf = clamp((kfB.inInfluence ?? 33.33) / 100, 0.01, 0.99);

  // Convert speeds (in normalized progress / sec) relative to average slope = 1 / dt
  let y1, y2;
  if (kfA.interpOut === 'bezier') {
    if (kfA._normOutSpeed !== undefined) {
      y1 = kfA._normOutSpeed * dt * outInf;
    } else if (typeof kfA.value === 'number' && typeof kfB.value === 'number') {
      const dv = kfB.value - kfA.value;
      const slope = Math.abs(dv) > 1e-6 ? (kfA.outSpeed ?? 0) * dt / dv : 0;
      y1 = slope * outInf;
    } else {
      // Spatial / multi-dim normalized speed factor
      const table = kfA.spatialType !== undefined && Array.isArray(kfA.value) ? getSpatialArcTable(kfA, kfB) : null;
      const total = table ? table.total : (Array.isArray(kfA.value) && Array.isArray(kfB.value)
        ? Math.hypot(...kfB.value.map((v, i) => v - (kfA.value[i] ?? 0)))
        : 0);
      const slope = total > 1e-6 ? (kfA.outSpeed ?? 0) * dt / total : 0;
      y1 = slope * outInf;
    }
  } else {
    y1 = outInf; // linear tangent leaves at slope 1
  }

  if (kfB.interpIn === 'bezier') {
    if (kfB._normInSpeed !== undefined) {
      y2 = 1 - kfB._normInSpeed * dt * inInf;
    } else if (typeof kfA.value === 'number' && typeof kfB.value === 'number') {
      const dv = kfB.value - kfA.value;
      const slope = Math.abs(dv) > 1e-6 ? (kfB.inSpeed ?? 0) * dt / dv : 0;
      y2 = 1 - slope * inInf;
    } else {
      const table = kfA.spatialType !== undefined && Array.isArray(kfA.value) ? getSpatialArcTable(kfA, kfB) : null;
      const total = table ? table.total : (Array.isArray(kfA.value) && Array.isArray(kfB.value)
        ? Math.hypot(...kfB.value.map((v, i) => v - (kfA.value[i] ?? 0)))
        : 0);
      const slope = total > 1e-6 ? (kfB.inSpeed ?? 0) * dt / total : 0;
      y2 = 1 - slope * inInf;
    }
  } else {
    y2 = 1 - inInf;
  }

  const u = solveCubicBezierU(outInf, 1 - inInf, tau);
  return cubicBezier1D(0, y1, y2, 1, u);
}

// Compute bezier handle coordinates for a 1D scalar segment (for Value Curve Editor)
export function getScalarSegmentBezier(kfA, kfB) {
  const dt = Math.max(1e-5, kfB.time - kfA.time);
  const v0 = typeof kfA.value === 'number' ? kfA.value : 0;
  const v1 = typeof kfB.value === 'number' ? kfB.value : 0;
  const outInf = clamp((kfA.outInfluence ?? 33.33) / 100, 0.01, 0.99);
  const inInf = clamp((kfB.inInfluence ?? 33.33) / 100, 0.01, 0.99);
  const slopeAvg = (v1 - v0) / dt;
  const outSlope = kfA.interpOut === 'bezier' ? (kfA.outSpeed ?? 0) : slopeAvg;
  const inSlope = kfB.interpIn === 'bezier' ? (kfB.inSpeed ?? 0) : slopeAvg;
  return {
    p0: [kfA.time, v0],
    p1: [kfA.time + dt * outInf, v0 + outSlope * dt * outInf],
    p2: [kfB.time - dt * inInf, v1 - inSlope * dt * inInf],
    p3: [kfB.time, v1],
  };
}

// Interpolate between two keyframes (handling spatial arc-length!)
export function interpolateKeyframes(kfA, kfB, time, isSpatial = false) {
  if (kfA.interpOut === 'hold') {
    return time >= kfB.time ? cloneVal(kfB.value) : cloneVal(kfA.value);
  }
  const factor = evaluateTemporalFactor(kfA, kfB, time);

  if (isSpatial && Array.isArray(kfA.value) && Array.isArray(kfB.value)) {
    const table = getSpatialArcTable(kfA, kfB);
    if (table.isStraight) {
      return lerpValue(kfA.value, kfB.value, factor);
    }
    // Constant arc-length mapping for linear time, smooth eased mapping for bezier
    if (factor < 0 || factor > 1) {
      // Allow subtle overshoot along end tangent
      const uEnd = factor < 0 ? 0 : 1;
      const tan = cubicBezierTangent(table.p0, table.p1, table.p2, table.p3, uEnd);
      const tanLen = Math.hypot(tan[0], tan[1], tan[2]) || 1;
      const extra = (factor < 0 ? factor : factor - 1) * table.total;
      const base = factor < 0 ? table.p0 : table.p3;
      return [
        base[0] + (tan[0] / tanLen) * extra,
        base[1] + (tan[1] / tanLen) * extra,
        base[2] + (tan[2] / tanLen) * extra,
      ];
    }
    const u = arcFractionToParam(table, factor);
    const pt = cubicBezierPoint(table.p0, table.p1, table.p2, table.p3, u);
    return kfA.value.length === 2 ? [pt[0], pt[1]] : pt;
  }

  // Handle scalar or hex colors or path contours
  if (typeof kfA.value === 'string' && kfA.value.startsWith('#') && typeof kfB.value === 'string' && kfB.value.startsWith('#')) {
    return lerpHexColor(kfA.value, kfB.value, clamp(factor, 0, 1));
  }
  if (typeof kfA.value === 'boolean' || typeof kfA.value === 'string') {
    return factor < 1 ? kfA.value : kfB.value;
  }
  return lerpValue(kfA.value, kfB.value, factor);
}

function lerpHexColor(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const r = Math.round(lerp(ar, br, t)).toString(16).padStart(2, '0');
  const g = Math.round(lerp(ag, bg, t)).toString(16).padStart(2, '0');
  const bl = Math.round(lerp(ab, bb, t)).toString(16).padStart(2, '0');
  return `#${r}${g}${bl}`;
}

export function cloneVal(v) {
  if (Array.isArray(v)) return v.map(cloneVal);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k in v) out[k] = cloneVal(v[k]);
    return out;
  }
  return v;
}

export function sampleKeyframesOnly(prop, time) {
  if (!prop) return 0;
  const kfs = prop.keyframes;
  if (!prop.animated || !kfs || kfs.length === 0) {
    return cloneVal(prop.value);
  }
  if (kfs.length === 1) return cloneVal(kfs[0].value);
  // Ensure sorted check (fast path)
  let sorted = kfs;
  for (let i = 1; i < kfs.length; i++) {
    if (kfs[i].time < kfs[i - 1].time) {
      sorted = kfs.slice().sort((a, b) => a.time - b.time);
      break;
    }
  }
  if (time <= sorted[0].time) return cloneVal(sorted[0].value);
  const last = sorted[sorted.length - 1];
  if (time >= last.time) return cloneVal(last.value);

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (time >= a.time && time <= b.time) {
      return interpolateKeyframes(a, b, time, !!prop.isSpatial);
    }
  }
  return cloneVal(last.value);
}

// Compute actual scalar/arc-length speed at time t using central difference
export function sampleKeyframeSpeed(prop, time, evalFn = null) {
  const h = 0.002;
  const read = (t) => (evalFn ? evalFn(t) : sampleKeyframesOnly(prop, t));
  const v0 = read(time - h);
  const v1 = read(time + h);
  if (typeof v0 === 'number' && typeof v1 === 'number') {
    return (v1 - v0) / (2 * h);
  }
  if (Array.isArray(v0) && Array.isArray(v1)) {
    let sumSq = 0;
    const len = Math.min(v0.length, v1.length);
    for (let i = 0; i < len; i++) {
      const d = (v1[i] ?? 0) - (v0[i] ?? 0);
      sumSq += d * d;
    }
    return Math.sqrt(sumSq) / (2 * h);
  }
  return 0;
}

// Add or update a keyframe at time t (when animated) or update static value
export function setPropValueAtTime(prop, time, value, opts = {}) {
  const snappedT = Math.round(time * 10000) / 10000;
  if (!prop.animated) {
    prop.value = cloneVal(value);
    return null;
  }
  const kfs = prop.keyframes;
  const tol = opts.tolerance ?? 1e-3;
  const existing = kfs.find((k) => Math.abs(k.time - snappedT) <= tol);
  if (existing) {
    existing.value = cloneVal(value);
    return existing;
  }
  const nk = {
    id: `kf_${Math.random().toString(36).slice(2, 9)}`,
    time: snappedT,
    value: cloneVal(value),
    interpIn: opts.interp || 'bezier',
    interpOut: opts.interp || 'bezier',
    inInfluence: 33.33,
    inSpeed: 0,
    outInfluence: 33.33,
    outSpeed: 0,
    spatialType: prop.isSpatial ? 'bezier' : 'linear',
    spatialIn: [0, 0, 0],
    spatialOut: [0, 0, 0],
    spatialBroken: false,
  };
  kfs.push(nk);
  sortKeyframes(kfs);
  prop.value = cloneVal(value);
  return nk;
}
