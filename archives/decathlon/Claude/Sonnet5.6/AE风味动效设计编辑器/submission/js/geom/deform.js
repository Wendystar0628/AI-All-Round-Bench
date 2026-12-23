// 几何变形：图钉（移动最小二乘）、弯曲、扭转、场位移、挤压、噪声
import { m4point, m4dir, m4invert, norm3, DEG, clamp, noise3 } from '../core/math.js';
import { evalField } from './fields.js';

// pins: [{p:[x,y] 静止, q:[x,y] 当前, rot 度, scale %, radius, type}]
export function pinControls(pins) {
  const P = [], Q = [];
  for (const pin of pins) {
    P.push(pin.p); Q.push(pin.q);
    if (pin.type === 'rotate' || pin.type === 'scale' || pin.rot || (pin.scale !== undefined && pin.scale !== 100)) {
      const R = pin.radius || 60, a = (pin.rot || 0) * DEG, s = (pin.scale ?? 100) / 100;
      const c = Math.cos(a) * s, sn = Math.sin(a) * s;
      for (const [dx, dy] of [[R, 0], [0, R], [-R, 0], [0, -R]]) {
        P.push([pin.p[0] + dx, pin.p[1] + dy]);
        Q.push([pin.q[0] + dx * c - dy * sn, pin.q[1] + dx * sn + dy * c]);
      }
    }
  }
  return { P, Q };
}
export function pinsActive(pins) {
  return pins && pins.some((p) => Math.abs(p.q[0] - p.p[0]) > 1e-3 || Math.abs(p.q[1] - p.p[1]) > 1e-3 || p.rot || (p.scale ?? 100) !== 100);
}
export function makeMLS(pins, mode = 'rigid') {
  const { P, Q } = pinControls(pins);
  const n = P.length;
  const w = new Float64Array(n);
  return (x, y) => {
    if (!n) return [x, y];
    let sw = 0, px = 0, py = 0, qx = 0, qy = 0;
    for (let i = 0; i < n; i++) {
      const dx = P[i][0] - x, dy = P[i][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-6) return [Q[i][0], Q[i][1]];
      const wi = 1 / (d2 * Math.sqrt(Math.sqrt(d2)));
      w[i] = wi; sw += wi;
      px += wi * P[i][0]; py += wi * P[i][1]; qx += wi * Q[i][0]; qy += wi * Q[i][1];
    }
    px /= sw; py /= sw; qx /= sw; qy /= sw;
    let mu = 0, a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const hx = P[i][0] - px, hy = P[i][1] - py, gx = Q[i][0] - qx, gy = Q[i][1] - qy;
      mu += w[i] * (hx * hx + hy * hy);
      a += w[i] * (hx * gx + hy * gy);
      b += w[i] * (hx * gy - hy * gx);
    }
    const vx = x - px, vy = y - py;
    if (mu < 1e-12) return [qx + vx, qy + vy];
    if (mode === 'rigid') {
      const l = Math.hypot(a, b);
      if (l < 1e-12) return [qx + vx, qy + vy];
      a /= l; b /= l;
    } else { a /= mu; b /= mu; }
    return [qx + a * vx - b * vy, qy + b * vx + a * vy];
  };
}
export function applyPins(pos, pins, mode) {
  if (!pinsActive(pins)) return pos;
  const f = makeMLS(pins, mode);
  for (let i = 0; i < pos.length; i += 3) {
    const r = f(pos[i], pos[i + 1]);
    pos[i] = r[0]; pos[i + 1] = r[1];
  }
  return pos;
}
// 弯曲：沿 axis(x/y) 方向的长度 length 内卷曲 angle 度（正值两端朝向镜头）
export function applyBend(pos, { axis = 'x', angle = 0, length = 600, center = [0, 0, 0] }) {
  const a = angle * DEG;
  if (Math.abs(a) < 1e-4) return pos;
  const R = length / a, k = axis === 'y' ? 1 : 0;
  const half = length / 2;
  for (let i = 0; i < pos.length; i += 3) {
    const s = pos[i + k] - center[k], u = pos[i + 2] - center[2];
    const sc = clamp(s, -half, half), rest = s - sc;
    const th = sc / R, c = Math.cos(th), sn = Math.sin(th);
    const ns = (R + u) * sn + rest * c;
    const nu = (R + u) * c - R - rest * sn;
    pos[i + k] = center[k] + ns;
    pos[i + 2] = center[2] + nu;
  }
  return pos;
}
export function applyTwist(pos, { axis = 'y', angle = 0, length = 600, center = [0, 0, 0] }) {
  if (Math.abs(angle) < 1e-4) return pos;
  const k = { x: 0, y: 1, z: 2 }[axis] ?? 1;
  const u = (k + 1) % 3, v = (k + 2) % 3;
  for (let i = 0; i < pos.length; i += 3) {
    const t = clamp((pos[i + k] - center[k]) / length, -0.5, 0.5);
    const th = angle * DEG * t, c = Math.cos(th), s = Math.sin(th);
    const a = pos[i + u] - center[u], b = pos[i + v] - center[v];
    pos[i + u] = center[u] + a * c - b * s;
    pos[i + v] = center[v] + a * s + b * c;
  }
  return pos;
}
// 场位移。mode: field(场方向) | normal(沿法线) | vector(指定向量)
export function applyField(pos, nrm, field, { strength = 0, mode = 'field', vector = [0, 0, 1], matrix = null } = {}) {
  if (!field || Math.abs(strength) < 1e-6) return pos;
  const inv = matrix ? m4invert(matrix) : null;
  const vec = norm3(vector);
  for (let i = 0; i < pos.length; i += 3) {
    let p = [pos[i], pos[i + 1], pos[i + 2]];
    const wp = matrix ? m4point(matrix, p) : p;
    const f = evalField(field, wp);
    if (f[0] === 0 && f[1] === 0 && f[2] === 0 && f[3] === 0) continue;
    let d;
    if (mode === 'normal' && nrm) d = [nrm[i] * f[0] * strength, nrm[i + 1] * f[0] * strength, nrm[i + 2] * f[0] * strength];
    else {
      d = mode === 'vector' ? [vec[0] * f[0] * strength, vec[1] * f[0] * strength, vec[2] * f[0] * strength] : [f[1] * strength, f[2] * strength, f[3] * strength];
      if (inv) d = m4dir(inv, d);
    }
    pos[i] += d[0]; pos[i + 1] += d[1]; pos[i + 2] += d[2];
  }
  return pos;
}
// 场驱动挤压铺展：在场内沿 axis 压扁并向外铺开（近似体积守恒）
export function applySquash(pos, field, { amount = 0, axis = 'z', matrix = null, pivot = 0 } = {}) {
  if (!field || Math.abs(amount) < 1e-6) return pos;
  const k = { x: 0, y: 1, z: 2 }[axis] ?? 2;
  const cw = [field.m ? field.m[12] : 0, field.m ? field.m[13] : 0, field.m ? field.m[14] : 0];
  const c = matrix ? m4point(m4invert(matrix), cw) : cw;
  for (let i = 0; i < pos.length; i += 3) {
    const p = [pos[i], pos[i + 1], pos[i + 2]];
    const wp = matrix ? m4point(matrix, p) : p;
    const w = evalField(field, wp)[0];
    if (!w) continue;
    const q = clamp(amount / 100 * w, -0.8, 0.8);
    const spread = 1 / Math.sqrt(1 - q);
    for (let d = 0; d < 3; d++) {
      if (d === k) pos[i + d] = pivot + (pos[i + d] - pivot) * (1 - q);
      else pos[i + d] = c[d] + (pos[i + d] - c[d]) * (1 + (spread - 1) * 0.5);
    }
  }
  return pos;
}
export function applyNoise(pos, nrm, { amount = 0, frequency = 8, evolution = 0, seed = 1 }) {
  if (Math.abs(amount) < 1e-4) return pos;
  const k = frequency / 1000;
  for (let i = 0; i < pos.length; i += 3) {
    const n = noise3(pos[i] * k + evolution, pos[i + 1] * k, pos[i + 2] * k, seed) * amount;
    if (nrm) { pos[i] += nrm[i] * n; pos[i + 1] += nrm[i + 1] * n; pos[i + 2] += nrm[i + 2] * n; }
    else { pos[i] += n; pos[i + 1] += noise3(pos[i] * k, pos[i + 1] * k + evolution, 0, seed + 5) * amount; }
  }
  return pos;
}
