// 空间场（距离衰减/压力/噪声/旋涡）与图钉变形
import { evalProp } from '../core/eval.js';
import { clamp, smoothstep, noise1, hashString, v3, vnorm, vsub, vlen } from '../core/util.js';
import { uid } from '../core/util.js';
import { createProp } from '../core/model.js';

export const FIELD_TYPES = {
  falloff: { label: '距离衰减场', desc: '沿径向推开/吸引，随距离衰减' },
  pressure: { label: '压力场', desc: '沿 Z 轴按压（用于锤击凹陷）' },
  noise: { label: '噪声场', desc: '空间噪声力，随时间变化' },
  vortex: { label: '旋涡场', desc: '绕中心切向旋转' },
};

export function createField(type = 'falloff', name) {
  return {
    id: uid('field'),
    name: name || FIELD_TYPES[type].label,
    type,
    visible: true,
    position: createProp('vector2', [0, 0], { name: '位置' }),
    positionZ: createProp('number', 0, { name: 'Z 位置' }),
    radius: createProp('number', 200, { name: '范围', min: 1, max: 5000 }),
    strength: createProp('number', 1, { name: '强度', min: -100, max: 100, step: 0.1 }),
    direction: createProp('enum', 'out', { name: '方向', options: [['out', '向外'], ['in', '向内']]}),
    falloff: createProp('enum', 'smooth', { name: '衰减', options: [['linear', '线性'], ['smooth', '平滑'], ['constant', '恒定']]}),
    frequency: createProp('number', 0.01, { name: '噪声频率', min: 0.0001, max: 1, step: 0.001 }),
    seed: createProp('number', 1, { name: '种子', min: 0, max: 9999 }),
  };
}

function falloffWeight(f, d) {
  const r = Math.max(1e-6, f.radius);
  const x = clamp(d / r, 0, 1);
  switch (f.falloff) {
    case 'linear': return 1 - x;
    case 'constant': return x < 1 ? 1 : 0;
    default: return 1 - smoothstep(0, 1, x);
  }
}

// 求场在某点的力/位移向量 [x,y,z]
export function evalFieldVectorRaw(ctx, comp, field, time, p) {
  const fx = evalFieldProp(ctx, comp, field, 'position', time) || [0, 0];
  const fz = evalFieldProp(ctx, comp, field, 'positionZ', time) || 0;
  const radius = evalFieldProp(ctx, comp, field, 'radius', time) ?? 200;
  const strength = evalFieldProp(ctx, comp, field, 'strength', time) ?? 1;
  const dir = evalFieldProp(ctx, comp, field, 'direction', time) || 'out';
  const falloffType = evalFieldProp(ctx, comp, field, 'falloff', time) || 'smooth';
  const freq = evalFieldProp(ctx, comp, field, 'frequency', time) ?? 0.01;
  const seed = evalFieldProp(ctx, comp, field, 'seed', time) ?? 1;
  const dx = p[0] - fx[0], dy = p[1] - fx[1], dz = (p[2] || 0) - fz;
  const dXY = Math.hypot(dx, dy);
  const f = { radius, falloff: falloffType };
  const w = falloffWeight(f, field.type === 'pressure' ? dXY : Math.hypot(dx, dy, dz));
  if (w <= 0) return [0, 0, 0];
  const s = strength * w;
  switch (field.type) {
    case 'falloff': {
      const d = Math.hypot(dx, dy) || 1e-9;
      const sign = dir === 'in' ? -1 : 1;
      return [dx / d * s * sign, dy / d * s * sign, 0];
    }
    case 'pressure': {
      const sign = dir === 'in' ? 1 : -1; // in=向屏幕内（+Z）按压
      return [0, 0, s * sign];
    }
    case 'vortex': {
      const d = Math.hypot(dx, dy) || 1e-9;
      return [-dy / d * s, dx / d * s, 0];
    }
    case 'noise': {
      const t = time * 0.6;
      const sd = hashString(field.id) + seed * 131;
      return [
        noise1(p[0] * freq + t, sd) * s,
        noise1(p[1] * freq + t + 17.3, sd + 7) * s,
        noise1((p[2] || 0) * freq + t + 41.7, sd + 13) * s,
      ];
    }
    default: return [0, 0, 0];
  }
}

// field 属性求值（field 对象不是图层，包一层伪图层）
const fieldLayerCache = new WeakMap();
function fieldAsLayer(field) {
  let l = fieldLayerCache.get(field);
  if (!l) {
    l = { id: field.id, transform: {}, __field: field };
    for (const [k, v] of Object.entries(field)) {
      if (v && v.type && Array.isArray(v.keys)) l.transform[k] = v;
    }
    fieldLayerCache.set(field, l);
  }
  return l;
}
export function evalFieldProp(ctx, comp, field, propName, time) {
  const fakeLayer = fieldAsLayer(field);
  return evalProp(ctx, comp, fakeLayer, 'transform.' + propName, time);
}

// ---- 图钉 ----
export function createPin(name = '图钉') {
  return {
    id: uid('pin'), name,
    position: createProp('vector2', [0, 0], { name: '位置' }),
    positionZ: createProp('number', 0, { name: 'Z 位置' }),
    rotation: createProp('number', 0, { name: '旋转' }),
    scale: createProp('vector2', [100, 100], { name: '缩放' }),
    radius: createProp('number', 150, { name: '影响范围', min: 1, max: 5000 }),
    strength: createProp('number', 1, { name: '强度', min: 0, max: 1, step: 0.05 }),
  };
}

// 对轮廓点应用图钉与场变形。points: [{x,y,z?}] 原地返回新数组
export function deformPoints(ctx, comp, layer, time, points, fields) {
  const pins = layer.pins || [];
  const out = points.map(p => ({ x: p.x, y: p.y, z: p.z || 0 }));
  if (!pins.length && !(fields && fields.length)) return out;
  // 图钉
  const pinData = pins.map(pin => ({
    pos: evalProp(ctx, comp, pinAsLayer(pin), 'transform.position', time) || [0, 0],
    posZ: evalProp(ctx, comp, pinAsLayer(pin), 'transform.positionZ', time) || 0,
    rot: (evalProp(ctx, comp, pinAsLayer(pin), 'transform.rotation', time) || 0) * Math.PI / 180,
    scale: evalProp(ctx, comp, pinAsLayer(pin), 'transform.scale', time) || [100, 100],
    radius: evalProp(ctx, comp, pinAsLayer(pin), 'transform.radius', time) ?? 150,
    strength: evalProp(ctx, comp, pinAsLayer(pin), 'transform.strength', time) ?? 1,
  }));
  for (let i = 0; i < out.length; i++) {
    const p = out[i];
    let wsum = 0;
    let accX = 0, accY = 0, accZ = 0;
    for (const pd of pinData) {
      const d = Math.hypot(p.x - pd.pos[0], p.y - pd.pos[1]);
      const w = (1 - smoothstep(0, 1, clamp(d / Math.max(1e-6, pd.radius), 0, 1))) * pd.strength;
      if (w <= 0) continue;
      // 图钉变换：绕图钉位置旋转缩放
      const dx = p.x - pd.pos[0], dy = p.y - pd.pos[1];
      const c = Math.cos(pd.rot), s = Math.sin(pd.rot);
      const tx = (dx * c - dy * s) * pd.scale[0] / 100 + pd.pos[0];
      const ty = (dx * s + dy * c) * pd.scale[1] / 100 + pd.pos[1];
      const tz = (p.z || 0) + pd.posZ * w;
      accX += tx * w; accY += ty * w; accZ += tz * w;
      wsum += w;
    }
    if (wsum > 0) {
      if (wsum <= 1) {
        p.x += accX - p.x * wsum; p.y += accY - p.y * wsum; p.z = (p.z || 0) + accZ - (p.z || 0) * wsum;
      } else {
        p.x = accX / wsum; p.y = accY / wsum; p.z = accZ / wsum;
      }
    }
  }
  // 场
  if (fields && fields.length) {
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      let fx = 0, fy = 0, fz = 0;
      for (const field of fields) {
        const f = evalFieldVectorRaw(ctx, comp, field, time, [p.x, p.y, p.z || 0]);
        fx += f[0]; fy += f[1]; fz += f[2];
      }
      p.x += fx; p.y += fy; p.z = (p.z || 0) + fz;
    }
  }
  return out;
}

const pinLayerCache = new WeakMap();
function pinAsLayer(pin) {
  let l = pinLayerCache.get(pin);
  if (!l) {
    l = { id: pin.id, transform: {} };
    for (const [k, v] of Object.entries(pin)) {
      if (v && v.type && Array.isArray(v.keys)) l.transform[k] = v;
    }
    pinLayerCache.set(pin, l);
  }
  return l;
}
