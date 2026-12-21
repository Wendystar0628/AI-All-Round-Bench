/* 动态路由塔防 · 通用工具（不依赖 DOM，可在 Node 中运行） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};

  TD.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  TD.lerp = function (a, b, t) { return a + (b - a) * t; };
  TD.smooth = function (t) { t = TD.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  TD.easeOut = function (t) { t = TD.clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); };
  TD.easeInOut = function (t) { t = TD.clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  TD.dist2 = function (ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
  TD.dist = function (ax, az, bx, bz) { return Math.sqrt(TD.dist2(ax, az, bx, bz)); };
  TD.angDiff = function (a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  TD.approach = function (cur, target, maxStep) { if (cur < target) return Math.min(target, cur + maxStep); return Math.max(target, cur - maxStep); };
  TD.fmt = function (n) { n = Math.round(n); return String(n); };
  TD.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  TD.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };

  /* 可复现的伪随机数（mulberry32） */
  TD.RNG = function (seed) {
    var s = (seed >>> 0) || 1;
    var f = function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = function (a, b) { return a + (b - a) * f(); };
    f.int = function (a, b) { return Math.floor(a + (b - a + 1) * f()); };
    f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
    f.chance = function (p) { return f() < p; };
    f.seed = function (v) { s = (v >>> 0) || 1; };
    return f;
  };

  /* 极简事件总线 */
  TD.Bus = function () { this.h = {}; };
  TD.Bus.prototype.on = function (name, fn) { (this.h[name] = this.h[name] || []).push(fn); return this; };
  TD.Bus.prototype.emit = function (name, a, b, c) { var l = this.h[name]; if (l) for (var i = 0; i < l.length; i++) l[i](a, b, c); };

  TD.COLORS = {
    A: '#3fe3ff', B: '#ffb23e', C: '#ff62d6',
    X: '#7dffb0', Y: '#c9a2ff'
  };
})(typeof window !== 'undefined' ? window : globalThis);
