// Deterministic PRNG & noise utilities

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  let a = (typeof seed === 'string' ? hashString(seed) : (seed >>> 0)) || 0x9e3779b9;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash3(ix, iy, iz, seed = 0) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed | 0, 1274126177)) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function valueNoise1D(x, seed = 0) {
  const ix = Math.floor(x);
  const fx = x - ix;
  const u = fade(fx);
  const a = hash3(ix, 0, 0, seed) * 2 - 1;
  const b = hash3(ix + 1, 0, 0, seed) * 2 - 1;
  return lerp(a, b, u);
}

export function valueNoise3D(x, y, z, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);

  const n000 = hash3(ix, iy, iz, seed) * 2 - 1;
  const n100 = hash3(ix + 1, iy, iz, seed) * 2 - 1;
  const n010 = hash3(ix, iy + 1, iz, seed) * 2 - 1;
  const n110 = hash3(ix + 1, iy + 1, iz, seed) * 2 - 1;
  const n001 = hash3(ix, iy, iz + 1, seed) * 2 - 1;
  const n101 = hash3(ix + 1, iy, iz + 1, seed) * 2 - 1;
  const n011 = hash3(ix, iy + 1, iz + 1, seed) * 2 - 1;
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed) * 2 - 1;

  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);
  const nxy0 = lerp(nx00, nx10, fy);
  const nxy1 = lerp(nx01, nx11, fy);
  return lerp(nxy0, nxy1, fz);
}

export function fbm3D(x, y, z, octaves = 3, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise3D(x * freq, y * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? sum / norm : 0;
}

export function curlNoise3D(x, y, z, seed = 0) {
  const e = 0.05;
  const n1 = (px, py, pz) => valueNoise3D(px, py, pz, seed);
  const n2 = (px, py, pz) => valueNoise3D(px + 31.4, py + 17.2, pz + 47.8, seed + 13);
  const n3 = (px, py, pz) => valueNoise3D(px - 19.7, py + 63.1, pz + 11.5, seed + 29);

  const dN3dy = (n3(x, y + e, z) - n3(x, y - e, z)) / (2 * e);
  const dN2dz = (n2(x, y, z + e) - n2(x, y, z - e)) / (2 * e);
  const dN1dz = (n1(x, y, z + e) - n1(x, y, z - e)) / (2 * e);
  const dN3dx = (n3(x + e, y, z) - n3(x - e, y, z)) / (2 * e);
  const dN2dx = (n2(x + e, y, z) - n2(x - e, y, z)) / (2 * e);
  const dN1dy = (n1(x, y + e, z) - n1(x, y - e, z)) / (2 * e);

  return [dN3dy - dN2dz, dN1dz - dN3dx, dN2dx - dN1dy];
}
