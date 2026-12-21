/* 基础工具：数学、矩阵、随机、颜色、缓动 */
(function () {
  'use strict';
  const AE = (window.AE = window.AE || {});
  const U = (AE.U = {});

  U.TAU = Math.PI * 2;
  U.DEG = Math.PI / 180;
  U.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smoothstep = (a, b, x) => {
    const t = U.clamp((x - a) / (b - a || 1e-9), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.approx = (a, b, e) => Math.abs(a - b) <= (e === undefined ? 1e-6 : e);
  U.isNum = (x) => typeof x === 'number' && isFinite(x);

  /* ---------- 确定性随机 ---------- */
  U.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.hash1 = (n) => {
    let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
  U.hash2 = (a, b) => U.hash1(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ 0x5bd1e995);
  U.hash3 = (a, b, c) => U.hash1(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791));
  // 平滑值噪声，范围 [-1, 1]
  U.noise1 = (x, seed) => {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    const a = U.hash2(i, seed), b = U.hash2(i + 1, seed);
    return (a + (b - a) * u) * 2 - 1;
  };
  U.noise3 = (x, y, z, seed) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const s = seed | 0;
    const h = (a, b, c) => U.hash3(ix + a, iy + b, (iz + c) + s * 131);
    const x00 = U.lerp(h(0, 0, 0), h(1, 0, 0), ux), x10 = U.lerp(h(0, 1, 0), h(1, 1, 0), ux);
    const x01 = U.lerp(h(0, 0, 1), h(1, 0, 1), ux), x11 = U.lerp(h(0, 1, 1), h(1, 1, 1), ux);
    return U.lerp(U.lerp(x00, x10, uy), U.lerp(x01, x11, uy), uz) * 2 - 1;
  };

  /* ---------- 4x4 矩阵（列主序 Float64Array(16)） ---------- */
  const M = (U.m4 = {});
  M.ident = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  M.copy = (m) => new Float64Array(m);
  M.mul = (a, b) => {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  };
  M.mulAll = (...ms) => ms.reduce((a, b) => M.mul(a, b));
  M.translate = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  M.scale = (x, y, z) => new Float64Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
  M.rotX = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float64Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  };
  M.rotY = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  };
  M.rotZ = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float64Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  };
  // 变换点（返回 [x,y,z,w]）
  M.tp4 = (m, x, y, z) => [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ];
  M.point = (m, p) => {
    const x = p[0], y = p[1], z = p[2] || 0;
    return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  };
  M.dir = (m, p) => {
    const x = p[0], y = p[1], z = p[2] || 0;
    return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
  };
  M.invert = (m) => {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return M.ident();
    det = 1 / det;
    const o = new Float64Array(16);
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  };
  // 2D 仿射 [a,b,c,d,e,f]：x' = a x + c y + e ; y' = b x + d y + f
  M.to2D = (m) => [m[0], m[1], m[4], m[5], m[12], m[13]];
  M.from2D = (a) => new Float64Array([a[0], a[1], 0, 0, a[2], a[3], 0, 0, 0, 0, 1, 0, a[4], a[5], 0, 1]);
  M.inv2D = (a) => {
    const det = a[0] * a[3] - a[1] * a[2];
    if (!det) return [1, 0, 0, 1, 0, 0];
    const i = 1 / det;
    const na = a[0] * i, nb = -a[1] * i, nc = -a[2] * i, nd = a[3] * i;
    return [na, nb, nc, nd, -(na * a[4] + nc * a[5]), -(nb * a[4] + nd * a[5])];
  };
  // 2D 仿射的复合：a∘b（先 b 后 a）
  M.mul2D = (a, b) => [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  M.pt2 = (a, x, y) => [a[0] * x + a[2] * y + a[4], a[1] * x + a[3] * y + a[5]];
  // 分解：M = T · Rz(γ) · Ry(β) · Rx(α) · S
  M.decompose = (m) => {
    const sx = Math.hypot(m[0], m[1], m[2]) || 1e-9, sy = Math.hypot(m[4], m[5], m[6]) || 1e-9, sz = Math.hypot(m[8], m[9], m[10]) || 1e-9;
    const r00 = m[0] / sx, r10 = m[1] / sx, r20 = m[2] / sx;
    const r01 = m[4] / sy, r11 = m[5] / sy, r21 = m[6] / sy;
    const r02 = m[8] / sz, r12 = m[9] / sz, r22 = m[10] / sz;
    let ry = Math.asin(U.clamp(-r20, -1, 1)), rx, rz;
    if (Math.abs(r20) < 0.99999) {
      rx = Math.atan2(r21, r22); rz = Math.atan2(r10, r00);
    } else {
      rx = 0; rz = Math.atan2(-r01, r11);
    }
    return { pos: [m[12], m[13], m[14]], rot: [rx / U.DEG, ry / U.DEG, rz / U.DEG], scale: [sx, sy, sz] };
  };
  // 视图矩阵：相机位置 + 目标点（世界坐标 y 向下，z 朝向观众）
  M.lookAt = (eye, target, upHint) => {
    let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
    let l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    const up = upHint || [0, -1, -0.0015];
    // 左手系（x 右、y 下、z 朝向观众）：right = normalize(cross(up, f))，down = cross(right, f)
    let rx = up[1] * fz - up[2] * fy, ry = up[2] * fx - up[0] * fz, rz = up[0] * fy - up[1] * fx;
    l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
    const dx = ry * fz - rz * fy, dy = rz * fx - rx * fz, dz = rx * fy - ry * fx;
    const o = new Float64Array(16);
    o[0] = rx; o[4] = ry; o[8] = rz; o[12] = -(rx * eye[0] + ry * eye[1] + rz * eye[2]);
    o[1] = dx; o[5] = dy; o[9] = dz; o[13] = -(dx * eye[0] + dy * eye[1] + dz * eye[2]);
    o[2] = -fx; o[6] = -fy; o[10] = -fz; o[14] = fx * eye[0] + fy * eye[1] + fz * eye[2];
    o[3] = 0; o[7] = 0; o[11] = 0; o[15] = 1;
    return o;
  };
  // 透视投影：水平视角 fov（度），宽高比，near/far；输出 NDC（y 向上）
  M.perspective = (fovDeg, aspect, near, far) => {
    const f = 1 / Math.tan((fovDeg * U.DEG) / 2);
    const o = new Float64Array(16);
    o[0] = f / aspect; o[5] = -f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far);
    return o;
  };
  // 正交投影：comp 像素坐标 [0,w]x[0,h]，z ∈ [-zf, zf]
  M.orthoComp = (w, h, zf) => {
    const o = new Float64Array(16);
    o[0] = 2 / w; o[5] = -2 / h; o[10] = -1 / zf; o[12] = -1; o[13] = 1; o[15] = 1;
    return o;
  };
  // 合成像素坐标 -> NDC
  M.compToNDC = (w, h) => {
    const o = new Float64Array(16);
    o[0] = 2 / w; o[5] = -2 / h; o[10] = 1; o[12] = -1; o[13] = 1; o[15] = 1;
    return o;
  };

  /* ---------- 颜色 ---------- */
  const C = (U.color = {});
  C.s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  C.l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  C.toLinear = (rgba) => [C.s2l(rgba[0]), C.s2l(rgba[1]), C.s2l(rgba[2]), rgba[3] === undefined ? 1 : rgba[3]];
  C.toSRGB = (rgba) => [C.l2s(rgba[0]), C.l2s(rgba[1]), C.l2s(rgba[2]), rgba[3] === undefined ? 1 : rgba[3]];
  C.hex = (rgba) => {
    const h = (v) => Math.round(U.clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
    return '#' + h(rgba[0]) + h(rgba[1]) + h(rgba[2]);
  };
  C.parseHex = (s) => {
    s = (s || '#000000').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  };
  C.css = (rgba, a) => {
    const h = (v) => Math.round(U.clamp(v, 0, 1) * 255);
    return 'rgba(' + h(rgba[0]) + ',' + h(rgba[1]) + ',' + h(rgba[2]) + ',' + (a === undefined ? rgba[3] === undefined ? 1 : rgba[3] : a).toFixed(3) + ')';
  };
  C.hsl = (r, g, b) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  };
  C.fromHsl = (h, s, l) => {
    h = ((h % 1) + 1) % 1;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  };

  /* ---------- 缓动 ---------- */
  // 归一化时间曲线：控制点 (0,0) (x1,y1) (x2,y2) (1,1)，给定 x 求 y
  U.bezierEase = (x1, y1, x2, y2, x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    x1 = U.clamp(x1, 0, 1); x2 = U.clamp(x2, 0, 1);
    if (x1 === y1 && x2 === y2) return x;
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const fx = (u) => ((ax * u + bx) * u + cx) * u;
    const fy = (u) => ((ay * u + by) * u + cy) * u;
    const dfx = (u) => (3 * ax * u + 2 * bx) * u + cx;
    let u = x;
    for (let i = 0; i < 8; i++) {
      const e = fx(u) - x;
      if (Math.abs(e) < 1e-6) return fy(u);
      const d = dfx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    let lo = 0, hi = 1;
    u = x;
    for (let i = 0; i < 40; i++) {
      const e = fx(u) - x;
      if (Math.abs(e) < 1e-7) break;
      if (e > 0) hi = u; else lo = u;
      u = (lo + hi) / 2;
    }
    return fy(u);
  };

  /* ---------- 杂项 ---------- */
  U.clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
  U.deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  U.fmt = (v, digits) => {
    if (!U.isNum(v)) return String(v);
    const d = digits === undefined ? 2 : digits;
    let s = v.toFixed(d);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    if (s === '-0') s = '0';
    return s;
  };
  U.timecode = (t, fps) => {
    const f = Math.max(0, Math.round(t * fps));
    const ff = f % fps, s = Math.floor(f / fps), ss = s % 60, m = Math.floor(s / 60);
    const p = (n) => String(n).padStart(2, '0');
    return p(m) + ':' + p(ss) + ':' + p(ff);
  };
  U.debounce = (fn, ms) => {
    let h = 0;
    return (...a) => {
      clearTimeout(h);
      h = setTimeout(() => fn(...a), ms);
    };
  };
  U.el = (tag, attrs, children) => {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'data') for (const d in v) e.dataset[d] = v[d];
      else e.setAttribute(k, v === true ? '' : v);
    }
    if (children !== undefined && children !== null) {
      const list = Array.isArray(children) ? children : [children];
      for (const c of list) if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return e;
  };
  U.svg = (tag, attrs, children) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    if (children) for (const c of children) e.appendChild(c);
    return e;
  };
})();
