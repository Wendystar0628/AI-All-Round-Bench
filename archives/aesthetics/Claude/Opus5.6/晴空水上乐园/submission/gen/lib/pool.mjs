import { Worker } from 'node:worker_threads';
import os from 'node:os';
export class Pool {
  constructor(data, n = Math.max(2, Math.min(22, os.cpus().length - 4))) { this.q = []; this.cb = new Map(); this.id = 0; this.ws = Array.from({ length: n }, () => { const w = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: data }); w.busy = false; w.on('message', m => { w.busy = false; this.cb.get(m.id)(m); this.cb.delete(m.id); this.pump(); }); w.on('error', e => { console.error(e); process.exit(1); }); return w; }); }
  run(op, a) { return new Promise(r => { const id = ++this.id; this.cb.set(id, r); this.q.push({ id, op, a }); this.pump(); }); }
  pump() { for (const w of this.ws) if (!w.busy && this.q.length) { w.busy = true; w.postMessage(this.q.shift()); } }
  close() { for (const w of this.ws) w.terminate(); }
}
