// Worker 池：并行生成全部几何
import { TASKS } from '../geo/tasks.js';
export function generate(onPart, names = Object.keys(TASKS)) {
  const n = Math.min(names.length, Math.max(3, Math.min(12, (navigator.hardwareConcurrency || 8) - 2))), queue = [...names]; let left = names.length;
  return new Promise((ok, no) => {
    const ws = Array.from({ length: n }, () => new Worker(new URL('../geo/worker.js', import.meta.url), { type: 'module' }));
    const next = w => { const k = queue.shift(); if (k) w.postMessage({ id: k, name: k }); else w.terminate(); };
    for (const w of ws) { w.onmessage = e => { if (e.data.error) { console.error(e.data.name, e.data.error); } else for (const p of e.data.parts) onPart(p, e.data.name); if (--left === 0) ok(); next(w); }; w.onerror = e => { console.error('worker', e.message, e.filename, e.lineno); no(e); }; next(w); }
  });
}
