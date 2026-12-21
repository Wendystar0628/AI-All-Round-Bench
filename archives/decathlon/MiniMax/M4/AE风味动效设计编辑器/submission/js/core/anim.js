/* 关键帧与插值：线性 / 贝塞尔 / 定格；空间插值（运动路径）；速度 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M;
  const A = FM.A = {};
  A.KEY_EPS = 1e-4;

  // 归一化三次贝塞尔缓动：P1=(x0,y0) P2=(1-x1,1-y1)，x 为时间占比、y 为数值占比
  function bez(s, a, b) { const q = 1 - s; return 3 * q * q * s * a + 3 * q * s * s * b + s * s * s; }
  function bezD(s, a, b) { const q = 1 - s; return 3 * q * q * a + 6 * q * s * (b - a) + 3 * s * s * (1 - b); }
  A.bezierEase = function (u, x0, y0, x1, y1) {
    if (u <= 0) return 0; if (u >= 1) return 1;
    x0 = U.clamp(x0, 0.001, 0.999); x1 = U.clamp(x1, 0.001, 0.999);
    const bx = 1 - x1;
    let lo = 0, hi = 1, s = u, err = 1;
    for (let i = 0; i < 10; i++) {
      const x = bez(s, x0, bx) - u; err = Math.abs(x);
      if (err < 1e-6) break;
      if (x > 0) hi = s; else lo = s;
      const d = bezD(s, x0, bx);
      let ns = Math.abs(d) > 1e-5 ? s - x / d : -1;
      if (ns <= lo || ns >= hi) ns = (lo + hi) / 2;
      s = ns;
    }
    if (err > 1e-4) { lo = 0; hi = 1; s = u; for (let i = 0; i < 30; i++) { const x = bez(s, x0, bx) - u; if (Math.abs(x) < 1e-7) break; if (x > 0) hi = s; else lo = s; s = (lo + hi) / 2; } }
    return bez(s, y0, 1 - y1);
  };
  A.bezierEaseSlope = function (u, x0, y0, x1, y1) { // dy/du
    if (u <= 0 || u >= 1) return 0;
    x0 = U.clamp(x0, 0.001, 0.999); x1 = U.clamp(x1, 0.001, 0.999);
    const bx = 1 - x1, by = 1 - y1;
    let lo = 0, hi = 1, s = u;
    for (let i = 0; i < 30; i++) { const x = bez(s, x0, bx) - u; if (Math.abs(x) < 1e-7) break; if (x > 0) hi = s; else lo = s; s = (lo + hi) / 2; }
    const dx = bezD(s, x0, bx), dy = bezD(s, y0, by);
    return dx > 1e-6 ? dy / dx : 0;
  };

  A.lerpValue = function (a, b, s) {
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * s;
    if (Array.isArray(a) && Array.isArray(b)) {
      const o = new Array(a.length);
      for (let i = 0; i < a.length; i++) o[i] = a[i] + ((b[i] === undefined ? a[i] : b[i]) - a[i]) * s;
      return o;
    }
    if (a && b && a.contours && b.contours && FM.G) return FM.G.morphPath(a, b, s);
    return s < 1 ? a : b;
  };

  // 空间切线（自动 / 尖角 / 显式）
  A.tangents = function (keys, i) {
    const k = keys[i], n = keys.length;
    const z = k.v.map(() => 0);
    if (k.corner) return { ti: z, to: z };
    const prev = keys[i - 1], next = keys[i + 1];
    let dir = null, dl = 0, dr = 0;
    if (prev && next) { dir = U.v3.sub(next.v, prev.v); dl = U.v3.dist(k.v, prev.v); dr = U.v3.dist(k.v, next.v); }
    else if (next) { dir = U.v3.sub(next.v, k.v); dr = U.v3.dist(k.v, next.v); dl = dr; }
    else if (prev) { dir = U.v3.sub(k.v, prev.v); dl = U.v3.dist(k.v, prev.v); dr = dl; }
    if (!dir || U.v3.len(dir) < 1e-9) return { ti: z, to: z };
    dir = U.v3.norm(dir);
    return {
      ti: k.ti ? k.ti : U.v3.scale(dir, -dl / 3),
      to: k.to ? k.to : U.v3.scale(dir, dr / 3),
    };
  };
  A.spatialPoint = function (k0, k1, s, uniform) {
    const t0 = A.tangents, dim = k0.v.length;
    const tg0 = t0([k0, k1], 0), tg1 = t0([k0, k1], 1);
    const p0 = k0.v, p3 = k1.v, p1 = U.v3.add(p0, tg0.to), p2 = U.v3.add(p3, tg1.ti);
    const at = (tau) => {
      const q = 1 - tau, a = q * q * q, b = 3 * q * q * tau, c = 3 * q * tau * tau, d = tau * tau * tau;
      const o = new Array(dim);
      for (let i = 0; i < dim; i++) o[i] = a * p0[i] + b * p1[i] + c * p2[i] + d * p3[i];
      return o;
    };
    if (!uniform) return at(s);
    const N = 24; let acc = 0, prev = at(0); const L = [0];
    for (let i = 1; i <= N; i++) { const p = at(i / N); let d = 0; for (let j = 0; j < dim; j++) d += (p[j] - prev[j]) * (p[j] - prev[j]); acc += Math.sqrt(d); L.push(acc); prev = p; }
    if (acc < 1e-9) return at(s);
    const target = s * acc; let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= target) lo = m; else hi = m; }
    const seg = L[hi] - L[lo];
    const f = seg > 1e-12 ? (target - L[lo]) / seg : 0;
    return at((lo + f) / N);
  };

  A.isSpatial = function (prop, k0, k1) {
    return !!(prop.spatial && Array.isArray(k0.v) && Array.isArray(k1.v) && k0.v.length === k1.v.length && k0.v.length >= 2 &&
      (k0.spatial !== false) && (k1.spatial !== false) && !k0.v.contours);
  };

  A.segmentValue = function (prop, k0, k1, t) {
    if (k0.out.type === 'hold') return k0.v;
    const u = (t - k0.t) / (k1.t - k0.t);
    const eased = k0.out.type === 'bezier' || k1.in.type === 'bezier';
    const s = eased ? A.bezierEase(u, k0.out.x, k0.out.y, k1.in.x, k1.in.y) : u;
    if (A.isSpatial(prop, k0, k1)) {
      const p0 = k0.v, p1 = k1.v; let curved = false;
      for (let i = 0; i < p0.length; i++) if (Math.abs(p0[i] - p1[i]) > 1e-9) { curved = true; break; }
      const tg = A.tangents([k0, k1], 0), tg1 = A.tangents([k0, k1], 1);
      for (let i = 0; i < p0.length; i++) if (Math.abs(tg.to[i]) > 1e-9 || Math.abs(tg1.ti[i]) > 1e-9) curved = true;
      if (curved) return A.spatialPoint(k0, k1, s, !eased);
    }
    return A.lerpValue(k0.v, k1.v, s);
  };

  A.keyValueAt = function (prop, t) {
    const ks = prop.keys;
    if (!ks || !ks.length) return prop.value;
    const n = ks.length;
    if (t <= ks[0].t) return ks[0].v;
    if (t >= ks[n - 1].t) return ks[n - 1].v;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ks[m].t <= t) lo = m; else hi = m; }
    return A.segmentValue(prop, ks[lo], ks[hi], t);
  };

  // 最终值：关键帧（或静态值）+ 表达式
  A.evalProp = function (prop, t, ctx) {
    const base = A.keyValueAt(prop, t);
    if (!prop.expression) return base;
    return FM.X.evaluate(prop.expression, ctx, prop, t, base);
  };

  A.keyIndexAt = function (prop, t, eps) {
    const ks = prop.keys; eps = eps === undefined ? A.KEY_EPS : eps;
    for (let i = 0; i < ks.length; i++) if (Math.abs(ks[i].t - t) <= eps) return i;
    return -1;
  };
  A.insertKey = function (prop, key) {
    const ks = prop.keys; let i = 0;
    while (i < ks.length && ks[i].t < key.t - A.KEY_EPS) i++;
    ks.splice(i, 0, key);
    return i;
  };
  A.setKey = function (prop, t, v) {
    const i = A.keyIndexAt(prop, t);
    if (i >= 0) { prop.keys[i].v = v; return i; }
    return A.insertKey(prop, M.key(t, v));
  };
  A.removeKeyAt = function (prop, t) {
    const i = A.keyIndexAt(prop, t);
    if (i >= 0) { prop.keys.splice(i, 1); return true; }
    return false;
  };
  // 修改属性：开启动画时只在当前时刻创建/更新关键帧
  A.setValue = function (prop, t, v) {
    if (prop.animated || prop.keys.length) A.setKey(prop, t, v);
    else prop.value = v;
  };
  A.enableAnim = function (prop, t) {
    prop.animated = true;
    if (!prop.keys.length) A.setKey(prop, t, U.clone(prop.value));
  };
  A.disableAnim = function (prop, t) {
    prop.value = U.clone(A.keyValueAt(prop, t));
    prop.keys = []; prop.animated = false;
  };
  A.easeInOut = function (k) {
    k.in = { type: 'bezier', x: 1 / 3, y: 0 }; k.out = { type: 'bezier', x: 1 / 3, y: 0 };
  };
  A.linearKey = function (k) {
    k.in = { type: 'linear', x: 1 / 3, y: 1 / 3 }; k.out = { type: 'linear', x: 1 / 3, y: 1 / 3 };
  };
  A.holdKey = function (k) { k.out = { type: 'hold', x: 1 / 3, y: 1 / 3 }; };
  A.vecMag = function (v) {
    if (typeof v === 'number') return Math.abs(v);
    if (Array.isArray(v)) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); }
    return 0;
  };
  A.speedAt = function (prop, t, ctx) { // 数值微分求速度（对表达式、空间路径均有效）
    const h = 1 / 480;
    const a = A.evalProp(prop, t - h, ctx), b = A.evalProp(prop, t + h, ctx);
    let s = 0;
    if (typeof a === 'number' && typeof b === 'number') s = (b - a);
    else if (Array.isArray(a) && Array.isArray(b)) { for (let i = 0; i < a.length; i++) s += (b[i] - a[i]) * (b[i] - a[i]); s = Math.sqrt(s); }
    else if (a && a.contours && b && b.contours && FM.G) s = FM.G.pathDistance(a, b);
    return s / (2 * h);
  };
  // 关键帧导航
  A.nextKeyTime = function (prop, t) {
    for (let i = 0; i < prop.keys.length; i++) if (prop.keys[i].t > t + A.KEY_EPS) return prop.keys[i].t;
    return null;
  };
  A.prevKeyTime = function (prop, t) {
    for (let i = prop.keys.length - 1; i >= 0; i--) if (prop.keys[i].t < t - A.KEY_EPS) return prop.keys[i].t;
    return null;
  };
})();
