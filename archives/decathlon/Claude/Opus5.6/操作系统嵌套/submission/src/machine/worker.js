// 机器线程：按固定逻辑步推进根系统内核。界面与绘制在主线程，互不阻塞。
import { Machine, STEP } from './machine.js'; import { hashStr, setMetrics } from './vm.js'; import M from './metrics.js';
setMetrics({ reg: M.reg, bold: M.bold, mono: 0.6 });
let m = null, next = 0, inflight = 0, timer = null, busy = 0; let out = fresh();
function fresh() { return { disp: new Map(), host: [], up: [], files: [], tree: null, remap: [], order: [] }; }
function start(files, opt) {
  clearTimeout(timer); out = fresh(); inflight = 0;
  m = new Machine({ files, kernelImg: '/System/cache/' + hashStr(files['/System/kernel.nl']) + '.img', epoch: Date.now(), serial: opt.serial || 0,
    onDisp: (n, b) => { out.disp.delete(n); if (n.endsWith('*')) { const p = n.slice(0, -1); for (const k of [...out.disp.keys()]) if (k.startsWith(p)) out.disp.delete(k); } out.disp.set(n, b); },
    onHost: (pid, x) => out.host.push([pid, x]), onUp: r => out.up.push(r), onTree: t => { out.tree = t; }, onFile: (k, v) => out.files.push([k, v]), onRemap: (a, b) => out.remap.push([a, b]), onError: (e, t) => postMessage({ t: 'panic', e, trace: t }) });
  next = performance.now(); loop();
}
function flush() {
  if (inflight >= 2) return; if (!out.disp.size && !out.host.length && !out.up.length && !out.files.length && !out.tree && !out.remap.length) return;
  inflight++; const o = out; out = fresh(); postMessage({ t: 'batch', disp: [...o.disp], host: o.host, up: o.up, files: o.files, tree: o.tree, remap: o.remap, busy, steps: m.steps, used: m.root.used });
}
function loop() {
  const now = performance.now(); let n = 0; while (now >= next - 1 && n < 3) { const t = performance.now(); m.step(); busy += ((performance.now() - t) - busy) * 0.05; next += STEP; n++; } if (now - next > 120) next = now;
  flush(); timer = setTimeout(loop, Math.max(1, next - performance.now()));
}
onmessage = e => {
  const d = e.data; if (d.t === 'ack') { inflight--; flush(); } else if (d.t === 'start') start(d.files, d.opt || {}); else if (!m) return;
  else if (d.t === 'proc') m.toProc(d.pid, d.m); else if (d.t === 'down') m.down(d.path, d.m); else if (d.t === 'post') m.post(d.e); else if (d.t === 'reply') m.reply(d.path, d.rid, d.v, d.err); else if (d.t === 'file') m.disk.put(d.k, d.v);
};
