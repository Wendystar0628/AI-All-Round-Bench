'use strict';
/* 星际战舰编队 — 基础数学与工具 */
const SF = window.SF = {};
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const linstep = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
const fract = (x) => x - Math.floor(x);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(x, y, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi), c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
  const e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1), g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
  return lerp(lerp(lerp(a, b, xf), lerp(c, d, xf), yf), lerp(lerp(e, f, xf), lerp(g, h, xf), yf), zf);
}
function fbm(x, y, z, oct) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}

/* ---------- vec3 ---------- */
const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};

/* ---------- mat4 (column-major) ---------- */
const M4 = {
  ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  persp(fovy, aspect, n, f) {
    const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = t / aspect; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f);
    return m;
  },
  ortho(l, r, b, t, n, f) {
    const m = new Float32Array(16);
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
    return m;
  },
  lookAt(e, c, up) {
    let z = V3.norm(V3.sub(e, c));
    let x = V3.norm(V3.cross(up, z));
    let y = V3.cross(z, x);
    const m = new Float32Array(16);
    m[0] = x[0]; m[1] = y[0]; m[2] = z[0];
    m[4] = x[1]; m[5] = y[1]; m[6] = z[1];
    m[8] = x[2]; m[9] = y[2]; m[10] = z[2];
    m[12] = -V3.dot(x, e); m[13] = -V3.dot(y, e); m[14] = -V3.dot(z, e); m[15] = 1;
    return m;
  },
  /* model matrix: translate * rotY(yaw) * rotZ(pitch) * rotX(roll) */
  trs(p, yaw, pitch, roll, s) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // R = Ry * Rz * Rx
    const r00 = cy * cp, r01 = -cy * sp * cr + sy * sr, r02 = cy * sp * sr + sy * cr;
    const r10 = sp, r11 = cp * cr, r12 = -cp * sr;
    const r20 = -sy * cp, r21 = sy * sp * cr + cy * sr, r22 = -sy * sp * sr + cy * cr;
    const k = s === undefined ? 1 : s;
    const m = new Float32Array(16);
    m[0] = r00 * k; m[1] = r10 * k; m[2] = r20 * k;
    m[4] = r01 * k; m[5] = r11 * k; m[6] = r21 * k;
    m[8] = r02 * k; m[9] = r12 * k; m[10] = r22 * k;
    m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1;
    return m;
  },
  /* rotation about arbitrary axis through origin */
  rotAxis(axis, ang) {
    const [x, y, z] = V3.norm(axis); const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
    const m = new Float32Array(16);
    m[0] = t * x * x + c; m[1] = t * x * y + s * z; m[2] = t * x * z - s * y;
    m[4] = t * x * y - s * z; m[5] = t * y * y + c; m[6] = t * y * z + s * x;
    m[8] = t * x * z + s * y; m[9] = t * y * z - s * x; m[10] = t * z * z + c; m[15] = 1;
    return m;
  },
  trans(p) { const m = M4.ident(); m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; return m; },
  scale(s) { const m = M4.ident(); m[0] = s[0]; m[5] = s[1]; m[10] = s[2]; return m; },
  xform(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  },
  dir(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
  },
  invert(a) {
    const o = new Float32Array(16);
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    det = 1 / (det || 1);
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  },
};

/* ---------- 关键帧轨道 (非均匀 Catmull-Rom / Hermite) ---------- */
class Track {
  /* keys: [{t, v:[...]}], 可选 periodic (period), tension */
  constructor(keys, opt) {
    this.keys = keys.slice().sort((a, b) => a.t - b.t);
    this.opt = opt || {};
    this.dim = this.keys[0].v.length;
  }
  eval(t) {
    const K = this.keys, n = K.length, per = this.opt.periodic ? this.opt.periodic : 0;
    if (per) { t = ((t % per) + per) % per; }
    let i = 0;
    if (t <= K[0].t) i = 0; else if (t >= K[n - 1].t) i = n - 2; else { while (i < n - 2 && K[i + 1].t <= t) i++; }
    const k0 = K[i], k1 = K[i + 1];
    const h = (k1.t - k0.t) || 1e-6;
    const s = (t - k0.t) / h;
    const km = (i > 0) ? K[i - 1] : (per ? Object.assign({}, K[n - 2], { t: K[n - 2].t - per }) : null);
    const kp = (i < n - 2) ? K[i + 2] : (per ? Object.assign({}, K[1], { t: K[1].t + per }) : null);
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    const out = new Array(this.dim);
    const tens = this.opt.tension === undefined ? 1 : this.opt.tension;
    for (let d = 0; d < this.dim; d++) {
      let m0, m1;
      if (k0.m) m0 = k0.m[d]; else if (km) m0 = (k1.v[d] - km.v[d]) / (k1.t - km.t) * tens; else m0 = (k1.v[d] - k0.v[d]) / h * tens;
      if (k1.m) m1 = k1.m[d]; else if (kp) m1 = (kp.v[d] - k0.v[d]) / (kp.t - k0.t) * tens; else m1 = (k1.v[d] - k0.v[d]) / h * tens;
      out[d] = h00 * k0.v[d] + h10 * h * m0 + h01 * k1.v[d] + h11 * h * m1;
    }
    return out;
  }
}
SF.V3 = V3; SF.M4 = M4; SF.Track = Track;
