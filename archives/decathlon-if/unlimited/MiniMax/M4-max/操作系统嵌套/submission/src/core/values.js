/* 值模型、内存计量与图序列化（快照用） */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};

  function VFrame(slots, parent) { this.s = slots; this.p = parent || null; }
  function VFn(i, env, name) { this.i = i; this.e = env; this.n = name || ''; }
  function VBi(name, fn, pure, recv) { this.n = name; this.f = fn; this.pure = !!pure; this.r = recv === undefined ? null : recv; this.trap = false; this.exec = false; }
  function VNs(name, props) { this.n = name; this.props = props; }
  function VTaskRef(tid, sys) { this.tid = tid; this.sys = sys; }

  NOS.VFrame = VFrame; NOS.VFn = VFn; NOS.VBi = VBi; NOS.VNs = VNs; NOS.VTaskRef = VTaskRef;

  function isObj(v) { return v !== null && typeof v === 'object'; }

  // 浅层大小估计（用于按规模计费）
  function sizeOf(v, depth, seen) {
    if (v === null || v === undefined) return 8;
    var t = typeof v;
    if (t === 'number' || t === 'boolean') return 8;
    if (t === 'string') return 24 + v.length * 2;
    if (!isObj(v)) return 16;
    if (seen) { if (seen.indexOf(v) >= 0) return 0; seen.push(v); }
    depth = depth === undefined ? 1 : depth;
    var n = 0, i;
    if (Array.isArray(v)) {
      n = 32 + v.length * 16;
      if (depth > 0) for (i = 0; i < v.length; i++) n += sizeOf(v[i], depth - 1, seen);
      return n;
    }
    if (v instanceof VFrame) {
      n = 32 + v.s.length * 16;
      if (depth > 0) for (i = 0; i < v.s.length; i++) n += sizeOf(v.s[i], depth - 1, seen);
      return n;
    }
    if (v instanceof VFn || v instanceof VBi || v instanceof VNs || v instanceof VTaskRef) return 32;
    var keys = Object.keys(v);
    n = 40 + keys.length * 16;
    if (depth > 0) for (i = 0; i < keys.length; i++) n += sizeOf(v[keys[i]], depth - 1, seen);
    return n;
  }
  NOS.sizeOf = sizeOf;

  // ---------- 图序列化 ----------
  function Serializer() { this.objs = []; this.map = new Map(); }
  Serializer.prototype.ref = function (v) {
    if (v === undefined) return { $u: 1 };
    if (v === null) return null;
    var t = typeof v;
    if (t === 'number') {
      if (v !== v) return { $n: 'NaN' };
      if (v === Infinity) return { $n: 'Infinity' };
      if (v === -Infinity) return { $n: '-Infinity' };
      return v;
    }
    if (t === 'string' || t === 'boolean') return v;
    var id = this.map.get(v);
    if (id !== undefined) return { $: id };
    id = this.objs.length;
    this.map.set(v, id);
    this.objs.push(null);
    var rec;
    if (Array.isArray(v)) {
      var items = [];
      for (var i = 0; i < v.length; i++) items.push(this.ref(v[i]));
      rec = ['a', items];
    } else if (v instanceof VFrame) {
      var sl = [];
      for (var j = 0; j < v.s.length; j++) sl.push(this.ref(v.s[j]));
      rec = ['F', sl, this.ref(v.p)];
    } else if (v instanceof VFn) {
      rec = ['f', v.i, this.ref(v.e), v.n];
    } else if (v instanceof VBi) {
      rec = ['b', v.n, v.r === null ? null : this.ref(v.r)];
    } else if (v instanceof VNs) {
      rec = ['n', v.n];
    } else if (v instanceof VTaskRef) {
      rec = ['t', v.tid, v.sys];
    } else {
      var o = {};
      var keys = Object.keys(v);
      for (var k = 0; k < keys.length; k++) o[keys[k]] = this.ref(v[keys[k]]);
      rec = ['o', o];
    }
    this.objs[id] = rec;
    return { $: id };
  };

  function serialize(value) {
    var s = new Serializer();
    var r = s.ref(value);
    return JSON.stringify({ g: 1, r: r, o: s.objs });
  }

  function deserialize(text, ctx) {
    var data = typeof text === 'string' ? JSON.parse(text) : text;
    var objs = data.o, shells = new Array(objs.length), i;
    for (i = 0; i < objs.length; i++) {
      var rec = objs[i];
      switch (rec[0]) {
        case 'a': shells[i] = []; break;
        case 'F': shells[i] = new VFrame([], null); break;
        case 'f': shells[i] = new VFn(rec[1], null, rec[3]); break;
        case 'b': shells[i] = (ctx && ctx.builtin && ctx.builtin(rec[1])) || new VBi(rec[1], null, true); break;
        case 'n': shells[i] = (ctx && ctx.ns && ctx.ns(rec[1])) || new VNs(rec[1], {}); break;
        case 't': shells[i] = (ctx && ctx.task && ctx.task(rec[1], rec[2])) || new VTaskRef(rec[1], rec[2]); break;
        case 'o': shells[i] = {}; break;
        default: shells[i] = null;
      }
    }
    function fill(r) {
      if (r === null) return null;
      if (typeof r !== 'object') return r;
      if (r.$u) return undefined;
      if (r.$n) return r.$n === 'NaN' ? NaN : (r.$n === 'Infinity' ? Infinity : -Infinity);
      if (r.$ !== undefined) return shells[r.$];
      return r;
    }
    for (i = 0; i < objs.length; i++) {
      var rc = objs[i], sh = shells[i];
      switch (rc[0]) {
        case 'a':
          for (var j = 0; j < rc[1].length; j++) sh.push(fill(rc[1][j]));
          break;
        case 'F':
          for (var j2 = 0; j2 < rc[1].length; j2++) sh.s.push(fill(rc[1][j2]));
          sh.p = fill(rc[2]);
          break;
        case 'f': sh.e = fill(rc[2]); break;
        case 'b': if (rc[2] !== null && rc[2] !== undefined) sh.r = fill(rc[2]); break;
        case 'o':
          for (var key in rc[1]) sh[key] = fill(rc[1][key]);
          break;
      }
    }
    return fill(data.r);
  }

  NOS.serialize = serialize;
  NOS.deserialize = deserialize;
})(typeof window !== 'undefined' ? window : globalThis);
