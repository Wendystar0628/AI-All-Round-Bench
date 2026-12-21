// fields.js — spatial fields (distance falloff / noise / vortex), 3D value noise
import { hash1, clamp, lerp, norm3, sub3, cross3, len3, scale3, add3 } from './util.js';

function hash3(x, y, z, seed) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  let res = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = (k >> 1) & 1, dz = (k >> 2) & 1;
    res += lerp(
      lerp(lerp(hash3(xi + dx, yi + dy, zi + dz, seed), hash3(xi + 1 - dx, yi + dy, zi + dz, seed), u),
        lerp(hash3(xi + dx, yi + 1 - dy, zi + dz, seed), hash3(xi + 1 - dx, yi + 1 - dy, zi + dz, seed), u), v),
      lerp(lerp(hash3(xi + dx, yi + dy, zi + 1 - dz, seed), hash3(xi + 1 - dx, yi + dy, zi + 1 - dz, seed), u),
        lerp(hash3(xi + dx, yi + 1 - dy, zi + 1 - dz, seed), hash3(xi + 1 - dx, yi + 1 - dy, zi + 1 - dz, seed), u), v), w);
  }
  return res * 2 - 1; // [-1,1]
}

// field: {type:'distance'|'noise'|'vortex', center:[x,y,z], strength, radius, falloff:'smooth'|'linear', axis, seed, freq}
export function makeField(cfg) {
  const f = {
    type: cfg.type || 'distance',
    center: cfg.center || [0, 0, 0],
    strength: cfg.strength ?? 100,
    radius: cfg.radius ?? 300,
    axis: norm3(cfg.axis || [0, 1, 0]),
    seed: cfg.seed ?? 1,
    freq: cfg.freq ?? 0.01,
    sample(p) {
      const d = sub3(p, f.center);
      const dist = len3(d);
      const r = f.radius;
      let fall = r > 0 ? clamp(1 - dist / r, 0, 1) : 1;
      fall = fall * fall * (3 - 2 * fall);
      const s = f.strength * fall;
      if (f.type === 'distance') {
        const dir = dist > 1e-6 ? scale3(d, 1 / dist) : [0, 1, 0];
        return scale3(dir, s);
      }
      if (f.type === 'vortex') {
        const tang = cross3(f.axis, d);
        const tl = len3(tang);
        const tdir = tl > 1e-6 ? scale3(tang, 1 / tl) : [0, 0, 0];
        const inward = dist > 1e-6 ? scale3(d, -1 / dist) : [0, 0, 0];
        return add3(scale3(tdir, s), scale3(inward, s * 0.5));
      }
      // noise
      const n = noise3(p[0] * f.freq, p[1] * f.freq, p[2] * f.freq, f.seed);
      const n2 = noise3(p[0] * f.freq + 31.7, p[1] * f.freq + 11.3, p[2] * f.freq + 7.9, f.seed + 5);
      const n3v = noise3(p[0] * f.freq + 3.1, p[1] * f.freq + 43.7, p[2] * f.freq + 91.7, f.seed + 9);
      return [n * s, n2 * s, n3v * s];
    },
  };
  return f;
}
// combine fields
export function sampleFields(fields, p) {
  let acc = [0, 0, 0];
  for (const f of fields) {
    const v = f.sample(p);
    acc[0] += v[0]; acc[1] += v[1]; acc[2] += v[2];
  }
  return acc;
}
