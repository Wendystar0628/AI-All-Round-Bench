// 宿主侧的“父系统”：给根内核提供逻辑步、磁盘、原始输入与显示通道。
// 根系统之下的一切（调度、消息、文件、窗口）都在 kernel.nl 及其程序里发生。
import { newRoot, run, toJS, toNL, Blob, Disk, raise, NLError, copyInto, setTrig, loadImage } from './vm.js';
export const STEP = 1000 / 60, MACHINE_BUDGET = 12000000;
export class Machine {
  constructor(o) { // o: {files:Map|object, storage, mem, onDisp, onHost, onUp, onTree, onRemap, onFile, epoch, serial}
    this.o = o; this.serial = o.serial || 0; this.tree = []; this.ev = []; this.due = 0; this.steps = 0; this.err = null;
    this.disk = new Disk(null, 'outer', o.storage || 1.5e9);
    for (const [k, v] of Object.entries(o.files)) this.disk.put(k, v); this.disk.onchange = o.onFile || null;
    const img = this.disk.files.get(o.kernelImg); this.mem = o.mem || 2e9;
    this.root = newRoot(img, this.mem, this.disk); this.waiting = false;
  }
  post(e) { this.ev.push(e); }
  down(path, m) { this.post({ t: 'down', path, m }); }
  toProc(pid, m) { this.down('p' + pid, m); }
  reply(path, rid, v, err) { this.down(path, err ? { t: 'rep', rid, err } : { t: 'rep', rid, v: v === undefined ? null : v }); }
  ret(v) { const C = this.root; C.stack[C.stack.length - 1].r.push(toNL(v)); C.trap = null; C.st = 0; }
  step(dt = STEP) {
    if (this.err) return; this.steps++; this.due += dt; const C = this.root;
    if (this.waiting) { this.waiting = false; const ev = this.ev; this.ev = []; const d = this.due; this.due = 0; this.ret({ dt: d, grant: this.grant || MACHINE_BUDGET, ev }); }
    let left = MACHINE_BUDGET * 1.2;
    while (left > 0) {
      const r = run(C, Math.floor(left)); left -= C.last;
      if (r === 0) return; if (r === 2 || r === 3) { this.err = C.err || '根内核退出'; this.o.onError && this.o.onError(this.err, C.trace); return; }
      if (r === 1) { const a = C.trap; if (this.trap(a)) return; }
    }
  }
  trap(a) {
    const o = this.o, op = a[0];
    if (op === 'tick') { this.waiting = true; this.root.trap = null; return true; }
    if (op === 'disp') { o.onDisp && o.onDisp(a[1], a[2] === null ? null : a[2] instanceof Blob ? toJS(a[2]) : toJS(a[2])); this.ret(true); return; }
    if (op === 'args') { this.ret({ id: 'outer', name: o.name || '根系统', depth: 0, anc: [], epoch: o.epoch || Date.now(), mem: this.mem, storage: this.disk.limit, grant: MACHINE_BUDGET, w: 0, h: 0, wm: '/System/root/shell.nl' }); return; }
    if (op === 'report') { this.tree = toJS(a[1]); o.onTree && o.onTree(this.tree); this.ret(true); return; }
    if (op === 'host') { o.onHost && o.onHost(a[1], toJS(a[2])); this.ret(true); return; }
    if (op === 'remap') { o.onRemap && o.onRemap(a[1], a[2]); this.ret(true); return; }
    if (op === 'selflimit') { this.root.limit = Math.min(this.mem, a[1]); setTrig(this.root); this.ret(true); return; }
    if (op === 'up') {
      const r = toJS(a[1]); this.ret(true);
      if (r.op === 'newid') { const ids = []; for (let i = 0; i < (r.a.count || 1); i++) ids.push('inner-' + (++this.serial)); o.onSerial && o.onSerial(this.serial); this.reply(r.path, r.rid, ids); }
      else if (o.onUp) o.onUp(r); else if (r.rid) this.reply(r.path, r.rid, null, '根系统没有这项服务'); return;
    }
    const C = this.root; C.trap = null; C.st = 0; raise(C, new NLError('宿主不支持 ' + op));
  }
}
