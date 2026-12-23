// VM 对象图的序列化：上下文、调用帧、全局变量、嵌套执行状态、虚拟磁盘与共享引用。
import { Ctx, Disk, FnRef } from './values.js';
import { loadProgram, programByHash } from './vm.js';

export function serializeGraph(root) {
  const ids = new Map();
  const objs = [];
  const queue = [];
  const progs = {};

  const enc = (v) => {
    if (v === null || v === undefined) return null;
    const t = typeof v;
    if (t === 'string' || t === 'boolean') return v;
    if (t === 'number') return Number.isFinite(v) ? v : { n: String(v) };
    let id = ids.get(v);
    if (id === undefined) {
      id = objs.length;
      ids.set(v, id);
      objs.push(null);
      queue.push(v);
    }
    return { r: id };
  };
  const needProg = (hash) => {
    if (!progs[hash]) {
      const p = programByHash(hash);
      if (p) progs[hash] = p.bin;
    }
  };

  const rootRef = enc(root);
  while (queue.length) {
    const v = queue.pop();
    const id = ids.get(v);
    if (Array.isArray(v)) {
      const a = new Array(v.length);
      for (let i = 0; i < v.length; i++) a[i] = enc(v[i]);
      objs[id] = ['a', a];
    } else if (v instanceof FnRef) {
      needProg(v.prog);
      objs[id] = ['f', v.prog, v.fi];
    } else if (v instanceof Disk) {
      const e = [];
      for (const [k, x] of v.map) e.push(k, enc(x));
      objs[id] = ['d', { quota: v.quota === Infinity ? null : v.quota, used: v.used, e }];
    } else if (v instanceof Ctx) {
      needProg(v.prog.hash);
      objs[id] = ['c', {
        prog: v.prog.hash,
        frames: v.frames.map((f) => ({ fi: f.fi, pc: f.pc, r: f.r.map(enc), ret: f.ret, paid: f.paid, need: f.need })),
        G: v.G.map(enc),
        status: v.status,
        waitSlot: v.waitSlot,
        waitKind: v.waitKind,
        childRun: v.childRun ? { ctx: enc(v.childRun.ctx), left: v.childRun.left, used: v.childRun.used } : null,
        kids: v.kids.map(enc),
        self: v.self, nested: v.nested, own: v.own, since: v.since,
        limit: v.limit === Infinity ? null : v.limit,
        disp: v.disp, dispTotal: v.dispTotal,
        node: v.node ? v.node.key : null,
        error: v.error,
        result: enc(v.result),
      }];
    } else {
      const e = [];
      for (const k in v) e.push(k, enc(v[k]));
      objs[id] = ['o', e];
    }
  }
  return { progs, objs, root: rootRef };
}

// 返回 {value, contexts: [{ctx, nodeKey}]}
export function deserializeGraph(g) {
  const progs = {};
  for (const h in g.progs) progs[h] = loadProgram(g.progs[h]);
  const out = new Array(g.objs.length);
  for (let i = 0; i < g.objs.length; i++) {
    const [type, data] = g.objs[i];
    if (type === 'a') out[i] = new Array(data.length);
    else if (type === 'o') out[i] = Object.create(null);
    else if (type === 'd') out[i] = new Disk(data.quota === null ? Infinity : data.quota);
    else if (type === 'c') {
      const p = progs[data.prog] || programByHash(data.prog);
      if (!p) throw new Error('快照缺少程序 ' + data.prog);
      out[i] = new Ctx(p);
    } else if (type === 'f') out[i] = new FnRef(data, g.objs[i][2]);
  }
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (v.n !== undefined) return Number(v.n);
    return out[v.r];
  };
  const contexts = [];
  for (let i = 0; i < g.objs.length; i++) {
    const [type, data] = g.objs[i];
    const o = out[i];
    if (type === 'a') for (let j = 0; j < data.length; j++) o[j] = dec(data[j]);
    else if (type === 'o') for (let j = 0; j < data.length; j += 2) o[data[j]] = dec(data[j + 1]);
    else if (type === 'd') {
      o.used = data.used;
      for (let j = 0; j < data.e.length; j += 2) {
        const x = dec(data.e[j + 1]);
        if (x instanceof Disk) x.parent = o;
        o.map.set(data.e[j], x);
      }
    } else if (type === 'c') {
      o.frames = data.frames.map((f) => {
        const fn = o.prog.funcs[f.fi];
        return { fi: f.fi, fn: fn.fn, pc: f.pc, r: f.r.map(dec), ret: f.ret, paid: f.paid, need: f.need };
      });
      o.G = data.G.map(dec);
      o.status = data.status;
      o.waitSlot = data.waitSlot;
      o.waitKind = data.waitKind;
      o.childRun = data.childRun ? { ctx: dec(data.childRun.ctx), left: data.childRun.left, used: data.childRun.used } : null;
      o.kids = data.kids.map(dec);
      for (const k of o.kids) k.parent = o;
      o.self = data.self; o.nested = data.nested; o.own = data.own; o.since = data.since;
      o.limit = data.limit === null ? Infinity : data.limit;
      o.disp = { ...data.disp }; o.dispTotal = data.dispTotal;
      o.error = data.error;
      o.result = dec(data.result);
      if (data.node !== null) contexts.push({ ctx: o, nodeKey: data.node });
    }
  }
  return { value: dec(g.root), contexts };
}
