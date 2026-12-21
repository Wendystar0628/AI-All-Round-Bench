'use strict';
/* 星际战舰编队 — 核心数学 / 随机 / 噪声 */
window.VS = window.VS || {};
(function (VS) {
  const M = VS.M = {};

  M.clamp = (x, a, b) => x < a ? a : (x > b ? b : x);
  M.lerp = (a, b, t) => a + (b - a) * t;
  M.smooth = t => { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); };
  M.sstep = (a, b, x) => M.smooth((x - a) / (b - a));
  M.pulse = (a, b, c, d, x) => M.sstep(a, b, x) * (1 - M.sstep(c, d, x));

  // 确定性随机数
  M.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };
  M.hash3 = function (x, y, z) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  M.noise3 = function (x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let xf = x - xi, yf = y - yi, zf = z - zi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
    const h = M.hash3;
    const a = M.lerp(h(xi, yi, zi), h(xi + 1, yi, zi), xf);
    const b = M.lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), xf);
    const c = M.lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), xf);
    const d = M.lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), xf);
    return M.lerp(M.lerp(a, b, yf), M.lerp(c, d, yf), zf);
  };
  M.fbm3 = function (x, y, z, oct) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < (oct || 4); i++) { s += a * M.noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
    return s;
  };

  // ---------- vec3 ----------
  const v3 = M.v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  };

  // ---------- mat4 (列主序) ----------
  const m4 = M.m4 = {
    create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    mul(o, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
        a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let i = 0; i < 4; i++) {
        const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
        o[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        o[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        o[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        o[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      }
      return o;
    },
    persp(o, fovy, aspect, n, f) {
      const t = 1 / Math.tan(fovy / 2);
      o.fill(0);
      o[0] = t / aspect; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    ortho(o, l, r, b, t, n, f) {
      o.fill(0);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    lookAt(o, e, c, up) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
      o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
      o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
      o[15] = 1;
      return o;
    },
    // 由位置 + 3x3 旋转(列主序 9) 组成模型矩阵
    fromPR(o, p, r) {
      o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; o[3] = 0;
      o[4] = r[3]; o[5] = r[4]; o[6] = r[5]; o[7] = 0;
      o[8] = r[6]; o[9] = r[7]; o[10] = r[8]; o[11] = 0;
      o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; o[15] = 1;
      return o;
    },
    point(m, p) {
      return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    },
    dir(m, p) {
      return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
    }
  };

  // ---------- 3x3 旋转 (列主序 9) ----------
  const r3 = M.r3 = {
    ident() { return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); },
    mul(a, b) {
      const o = new Float32Array(9);
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++)
        o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
      return o;
    },
    axis(ax, ang) {
      const [x, y, z] = v3.norm(ax), c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
      return new Float32Array([
        t * x * x + c, t * x * y + s * z, t * x * z - s * y,
        t * x * y - s * z, t * y * y + c, t * y * z + s * x,
        t * x * z + s * y, t * y * z - s * x, t * z * z + c]);
    },
    euler(yaw, pitch, roll) { // yaw 绕 Y, pitch 绕 X, roll 绕 Z
      return r3.mul(r3.mul(r3.axis([0, 1, 0], yaw), r3.axis([1, 0, 0], pitch)), r3.axis([0, 0, 1], roll));
    },
    apply(r, p) {
      return [r[0] * p[0] + r[3] * p[1] + r[6] * p[2],
      r[1] * p[0] + r[4] * p[1] + r[7] * p[2],
      r[2] * p[0] + r[5] * p[1] + r[8] * p[2]];
    }
  };

  // 关键帧样条：非均匀 Catmull-Rom (Hermite, 有限差分切线)
  // keys: [{t, v:[...]}]
  M.spline = function (keys, t) {
    const n = keys.length;
    if (t <= keys[0].t) return keys[0].v.slice();
    if (t >= keys[n - 1].t) return keys[n - 1].v.slice();
    let i = 0;
    while (i < n - 2 && t > keys[i + 1].t) i++;
    const k0 = keys[i], k1 = keys[i + 1];
    const dt = k1.t - k0.t, u = (t - k0.t) / dt;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const out = new Array(k0.v.length);
    for (let c = 0; c < k0.v.length; c++) {
      const m0 = M.tangent(keys, i, c), m1 = M.tangent(keys, i + 1, c);
      out[c] = h00 * k0.v[c] + h10 * dt * m0 + h01 * k1.v[c] + h11 * dt * m1;
    }
    return out;
  };
  M.tangent = function (keys, i, c) {
    const n = keys.length;
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    if (i === 0) return (keys[1].v[c] - keys[0].v[c]) / (keys[1].t - keys[0].t);
    if (i === n - 1) return (keys[n - 1].v[c] - keys[n - 2].v[c]) / (keys[n - 1].t - keys[n - 2].t);
    const d = b.t - a.t;
    return d > 1e-6 ? (b.v[c] - a.v[c]) / d : 0;
  };
})(window.VS);
