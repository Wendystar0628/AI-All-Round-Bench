/* ============================================================
   fields.js — 空间场：距离衰减、噪声、旋涡、方向；可混合
   ============================================================ */
(function (global) {
  'use strict';

  function hash3(x, y, z) {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const n = (i, j, k) => hash3(ix + i, iy + j, iz + k);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(n(0, 0, 0), n(1, 0, 0), ux), l(n(0, 1, 0), n(1, 1, 0), ux), uy),
      l(l(n(0, 0, 1), n(1, 0, 1), ux), l(n(0, 1, 1), n(1, 1, 1), ux), uy), uz
    ) * 2 - 1;
  }
  function fbm(x, y, z, oct = 3) {
    let a = 0.5, f = 1, s = 0;
    for (let i = 0; i < oct; i++) { s += noise3(x * f, y * f, z * f) * a; a *= 0.5; f *= 2.03; }
    return s;
  }

  function falloff(kind, d, r) {
    const t = U.clamp(d / Math.max(r, 1e-6), 0, 1);
    if (kind === 'linear') return 1 - t;
    if (kind === 'inverse') return 1 / (1 + t * 3);
    if (kind === 'constant') return t < 1 ? 1 : 0;
    return 1 - U.smoothstep(0, 1, t);
  }

  // 返回 { dir:[x,y,z], amount }（dir 复用模块级数组，避免每粒子分配）
  const _dir = [0, 0, 0];
  function evalField(f, p, t) {
    const pos = f.pos || [0, 0, 0];
    const radius = f.radius === undefined ? 220 : f.radius;
    const strength = f.strength === undefined ? 1 : f.strength;
    const dx = p[0] - pos[0], dy = p[1] - pos[1], dz = (p[2] || 0) - (pos[2] || 0);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let fo = falloff(f.falloff || 'smooth', d, radius);
    if (f.invert) fo = (f.falloff === 'constant' ? (fo > 0 ? 0 : 1) : 1 - fo);
    if (fo <= 1e-6) return 0;
    let d0 = 0, d1 = 0, d2 = 0;
    if (f.type === 'radial') {
      const inv = 1 / Math.max(d, 1e-4);
      d0 = dx * inv; d1 = dy * inv; d2 = dz * inv;
      if (d < 1e-3) { d0 = 0; d1 = 1; d2 = 0; }
    } else if (f.type === 'vortex') {
      const ax = f.axis || [0, 0, 1];
      d0 = ax[1] * dz - ax[2] * dy; d1 = ax[2] * dx - ax[0] * dz; d2 = ax[0] * dy - ax[1] * dx;
      const l = Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2) || 1;
      d0 /= l; d1 /= l; d2 /= l;
    } else if (f.type === 'noise' || f.type === 'turbulence') {
      const fr = f.frequency || 2, sp = f.speed || 1;
      const s = f.seed || 0;
      d0 = fbm(p[0] * fr / 100 + s, p[1] * fr / 100, t * sp + s * 3.1);
      d1 = fbm(p[1] * fr / 100 + s * 2, p[2] * fr / 100, t * sp + s * 1.7);
      d2 = fbm(p[2] * fr / 100, p[0] * fr / 100 + s * 3, t * sp + s * 2.3);
      if (f.type === 'turbulence') {
        const e = 0.35;
        const n1 = d0;
        const n2 = fbm(p[0] * fr / 100 + s + e, p[1] * fr / 100, t * sp + s * 3.1);
        const n3 = fbm(p[0] * fr / 100 + s, p[1] * fr / 100 + e, t * sp + s * 3.1);
        d0 = (n2 - n1) * 2.2; d1 = (n3 - n1) * 2.2; d2 = 0;
      }
    } else if (f.type === 'directional') {
      const dd = f.dir || [0, 1, 0];
      const l = Math.sqrt(dd[0] * dd[0] + dd[1] * dd[1] + dd[2] * dd[2]) || 1;
      d0 = dd[0] / l; d1 = dd[1] / l; d2 = dd[2] / l;
    } else { d1 = 1; }
    _dir[0] = d0; _dir[1] = d1; _dir[2] = d2;
    return strength * fo;
  }

  // 混合多个场：add / max / multiply（结果写入 out，避免分配）
  function evalFields(fields, p, t, blendMode, out) {
    out = out || [0, 0, 0];
    let a0 = 0, a1 = 0, a2 = 0, maxMag = 0, m0 = 0, m1 = 0, m2 = 0, u0 = 1, u1 = 1, u2 = 1;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.enabled === false) continue;
      const amt = evalField(f, p, t);
      if (amt === 0) continue;
      const v0 = _dir[0] * amt, v1 = _dir[1] * amt, v2 = _dir[2] * amt;
      if (f.blend === 'max') { const m = Math.sqrt(v0 * v0 + v1 * v1 + v2 * v2); if (m > maxMag) { maxMag = m; m0 = v0; m1 = v1; m2 = v2; } }
      else if (f.blend === 'multiply') { u0 *= v0; u1 *= v1; u2 *= v2; }
      else { a0 += v0; a1 += v1; a2 += v2; }
    }
    out[0] = a0 + m0; out[1] = a1 + m1; out[2] = a2 + m2;
    return out;
  }

  // 从图层场定义构建场对象
  function fieldFromLayer(state, layer, t) {
    const f = layer.field;
    return {
      type: f.type,
      pos: state.getProp(layer, ['transform', 'position'], t),
      radius: state.getProp(layer, ['field', 'radius'], t),
      strength: state.getProp(layer, ['field', 'strength'], t),
      falloff: f.falloff,
      frequency: state.getProp(layer, ['field', 'frequency'], t),
      speed: state.getProp(layer, ['field', 'speed'], t),
      seed: layer.seed || 1,
      axis: state.getProp(layer, ['field', 'axis'], t),
      dir: state.getProp(layer, ['field', 'axis'], t),
      blend: f.blend,
      invert: f.invert,
      enabled: layer.enabled
    };
  }

  global.FIELDS = { evalField, evalFields, fieldFromLayer, falloff, noise3, fbm, _dir };
})(window);
