// 空间场：距离衰减 / 噪声 / 旋涡 / 混合。返回 [权重, vx, vy, vz]（世界空间）
import { clamp, noise3, m4point, m4dir, norm3 } from '../core/math.js';

const ramp = (d, inner) => {
  const k = clamp((d - inner) / Math.max(1e-4, 1 - inner), 0, 1);
  return 1 - k * k * (3 - 2 * k);
};

export function evalField(f, p) {
  if (!f) return [0, 0, 0, 0];
  if (f.type === 'mix') {
    const a = evalField(f.a, p), b = evalField(f.b, p);
    switch (f.mode) {
      case 'multiply': return [a[0] * b[0], a[1] * b[0], a[2] * b[0], a[3] * b[0]];
      case 'max': return Math.abs(a[0]) >= Math.abs(b[0]) ? a : b;
      case 'min': return Math.abs(a[0]) <= Math.abs(b[0]) ? a : b;
      case 'subtract': return [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
      default: return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
    }
  }
  const s = f.strength;
  if (f.type === 'noise') {
    const q = m4point(f.inv, p);
    let w = 1;
    if (f.radius > 0) w = ramp(Math.hypot(q[0], q[1], q[2]) / f.radius, f.inner);
    if (w <= 0) return [0, 0, 0, 0];
    const k = f.frequency / 1000, e = f.evolution;
    const x = q[0] * k, y = q[1] * k, z = q[2] * k;
    const nx = noise3(x + e, y, z, f.seed), ny = noise3(x, y + e, z, f.seed + 1), nz = noise3(x, y, z + e, f.seed + 2);
    const sc = noise3(x + 3.7, y - e, z + 1.3, f.seed + 3);
    return [(0.5 + 0.5 * sc) * w * s, nx * w * s, ny * w * s, nz * w * s];
  }
  const q = m4point(f.inv, p);
  const R = Math.max(1e-3, f.radius);
  if (f.type === 'vortex') {
    const r = Math.hypot(q[0], q[1]);
    const w = ramp(Math.hypot(r, q[2] * 0.6) / R, f.inner) * s;
    if (w === 0) return [0, 0, 0, 0];
    const t = r > 1e-4 ? [-q[1] / r, q[0] / r, 0] : [0, 0, 0];
    const pull = f.pull || 0;
    const local = [t[0] - (r > 1e-4 ? (q[0] / r) * pull : 0), t[1] - (r > 1e-4 ? (q[1] / r) * pull : 0), f.lift || 0];
    const d = m4dir(f.m, local);
    const sc = Math.hypot(...m4dir(f.m, [1, 0, 0])) || 1;
    return [w, (d[0] / sc) * w, (d[1] / sc) * w, (d[2] / sc) * w];
  }
  // falloff
  let d;
  if (f.shape === 'box') d = Math.max(Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2])) / R;
  else if (f.shape === 'linear') d = clamp((q[0] + R) / (2 * R), 0, 1);
  else d = Math.hypot(q[0], q[1], q[2]) / R;
  const w = ramp(d, f.inner) * s;
  if (w === 0) return [0, 0, 0, 0];
  let v;
  if (f.direction === 'radial') {
    const c = [f.m[12], f.m[13], f.m[14]];
    v = norm3([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  } else v = norm3(f.vector);
  return [w, v[0] * w, v[1] * w, v[2] * w];
}

export function fieldKey(f) {
  if (!f) return '0';
  if (f.type === 'mix') return `m${f.mode}(${fieldKey(f.a)},${fieldKey(f.b)})`;
  return [f.type, f.shape, f.direction, f.radius, f.inner, f.strength, f.frequency, f.evolution, f.seed, f.pull, f.lift, ...(f.vector || []), ...f.m.map((v) => Math.round(v * 1000))].join(',');
}
