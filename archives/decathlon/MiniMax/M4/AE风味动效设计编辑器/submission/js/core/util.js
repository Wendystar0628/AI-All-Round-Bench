/* 砧 · 动效设计编辑器 —— 基础工具：标量、随机、噪声、向量、矩阵、颜色 */
(function () {
  'use strict';
  const FM = window.FM = window.FM || {};
  const U = FM.U = {};

  // ---------------- 标量 ----------------
  U.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smooth = (t) => { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  U.smoothstep = (a, b, x) => U.smooth((x - a) / (b - a));
  U.DEG = Math.PI / 180;
  U.approx = (a, b, e) => Math.abs(a - b) <= (e === undefined ? 1e-6 : e);
  U._uid = 0;
  U.uid = (p) => { U._uid++; return (p || 'id') + '_' + U._uid.toString(36) + Math.random().toString(36).slice(2, 6); };
  U.clone = (o) => JSON.parse(JSON.stringify(o));
  U.fmt = (x, d) => {
    if (typeof x !== 'number' || !isFinite(x)) return String(x);
    const s = x.toFixed(d === undefined ? 2 : d);
    return s.replace(/\.?0+$/, (m) => (m === '.00' || m === '.0' ? '' : m));
  };
  U.fmtVec = (v, d) => (Array.isArray(v) ? v.map((x) => U.fmt(x, d)).join(', ') : U.fmt(v, d));

  // ---------------- 随机与噪声（全部可复现） ----------------
  U.hashInt = function (a) {
    a = a | 0;
    a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
    return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
  };
  U.strHash = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  U.rng = function (seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.hash3 = function (x, y, z, seed) {
    return U.hashInt(Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul((seed | 0) + 1013, 1103515245));
  };
  U.noise1 = function (x, seed) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return U.lerp(U.hashInt(i + (seed | 0) * 7919), U.hashInt(i + 1 + (seed | 0) * 7919), u) * 2 - 1;
  };
  U.noise3 = function (x, y, z, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const h = (a, b, c) => U.hash3(xi + a, yi + b, zi + c, seed) * 2 - 1;
    return U.lerp(
      U.lerp(U.lerp(h(0, 0, 0), h(1, 0, 0), u), U.lerp(h(0, 1, 0), h(1, 1, 0), u), v),
      U.lerp(U.lerp(h(0, 0, 1), h(1, 0, 1), u), U.lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
  };
  U.fbm3 = function (x, y, z, oct, seed) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += a * U.noise3(x * f, y * f, z * f, (seed | 0) + o * 17); n += a; a *= 0.5; f *= 2; }
    return s / (n || 1);
  };

  // ---------------- 向量 ----------------
  const V = U.v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    addScaled: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
    neg: (a) => [-a[0], -a[1], -a[2]],
  };

  // ---------------- 4x4 矩阵（列主序） ----------------
  // 世界坐标：X 向右，Y 向下，Z 朝向观众（与合成像素坐标一致）
  const m4 = U.m4 = {
    id() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    mulN(...ms) { let o = ms[0]; for (let i = 1; i < ms.length; i++) o = m4.mul(o, ms[i]); return o; },
    translate(x, y, z) { const m = m4.id(); m[12] = x; m[13] = y; m[14] = z || 0; return m; },
    scale(x, y, z) { const m = m4.id(); m[0] = x; m[5] = y; m[10] = z === undefined ? 1 : z; return m; },
    rotX(deg) { const c = Math.cos(deg * U.DEG), s = Math.sin(deg * U.DEG), m = m4.id(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    rotY(deg) { const c = Math.cos(deg * U.DEG), s = Math.sin(deg * U.DEG), m = m4.id(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    rotZ(deg) { const c = Math.cos(deg * U.DEG), s = Math.sin(deg * U.DEG), m = m4.id(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    // T(pos) · Rz · Ry · Rx · S · T(-anchor)
    compose(anchor, pos, scale, rot) {
      const a = anchor || [0, 0, 0], p = pos || [0, 0, 0], s = scale || [100, 100, 100], r = rot || [0, 0, 0];
      let m = m4.translate(p[0], p[1], p[2] || 0);
      if (r[2]) m = m4.mul(m, m4.rotZ(r[2]));
      if (r[1]) m = m4.mul(m, m4.rotY(r[1]));
      if (r[0]) m = m4.mul(m, m4.rotX(r[0]));
      m = m4.mul(m, m4.scale(s[0] / 100, s[1] / 100, (s.length > 2 ? s[2] : s[0]) / 100));
      if (a[0] || a[1] || a[2]) m = m4.mul(m, m4.translate(-a[0], -a[1], -(a[2] || 0)));
      return m;
    },
    perspective(fovDeg, aspect, near, far) {
      const f = 1 / Math.tan(fovDeg * U.DEG / 2), m = new Float32Array(16);
      m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = 2 * far * near / (near - far);
      return m;
    },
    ortho(l, r, b, t, n, f) {
      const m = m4.id();
      m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
      m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
      return m;
    },
    // 视图矩阵：right = up × forward（适配 Y 向下的左手系）
    lookAt(eye, target, up) {
      const f = V.norm(V.sub(target, eye));
      let r = V.cross(up || [0, -1, 0], f);
      if (V.len(r) < 1e-6) r = V.cross([0, 0, -1], f);
      r = V.norm(r);
      const u = V.cross(f, r);
      const m = m4.id();
      m[0] = r[0]; m[4] = r[1]; m[8] = r[2]; m[12] = -V.dot(r, eye);
      m[1] = u[0]; m[5] = u[1]; m[9] = u[2]; m[13] = -V.dot(u, eye);
      m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2]; m[14] = V.dot(f, eye);
      return m;
    },
    invert(a) {
      const o = new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
        a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
        b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
        b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
        b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return m4.id();
      det = 1 / det;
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
    tp(m, p) { // 变换点，返回 [x,y,z,w]
      const x = p[0], y = p[1], z = p[2] || 0;
      return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
    },
    tp3(m, p) { const q = m4.tp(m, p); return [q[0], q[1], q[2]]; },
    td(m, d) { // 变换方向
      const x = d[0], y = d[1], z = d[2] || 0;
      return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
    },
    // 分解为 anchor 无关的 位置/缩放/旋转（X→Y→Z 顺序）
    decompose(m) {
      const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
      const r = (i, j) => m[j * 4 + i] / [sx, sy, sz][j];
      let ry = Math.asin(U.clamp(-r(2, 0), -1, 1)), rx, rz;
      if (Math.abs(Math.cos(ry)) > 1e-4) { rx = Math.atan2(r(2, 1), r(2, 2)); rz = Math.atan2(r(1, 0), r(0, 0)); }
      else { rx = 0; rz = Math.atan2(-r(0, 1), r(1, 1)); }
      return { position: [m[12], m[13], m[14]], scale: [sx * 100, sy * 100, sz * 100], rotation: [rx / U.DEG, ry / U.DEG, rz / U.DEG] };
    },
  };

  // ---------------- 颜色 ----------------
  U.srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  U.lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055);
  U.hex2rgb = function (h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  };
  U.rgb2hex = (c) => '#' + c.slice(0, 3).map((x) => Math.round(U.clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  U.rgb2hsl = function (c) {
    const r = c[0], g = c[1], b = c[2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  };
  U.hsl2rgb = function (h, s, l) {
    h = ((h % 1) + 1) % 1;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { t = ((t % 1) + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  };
})();
