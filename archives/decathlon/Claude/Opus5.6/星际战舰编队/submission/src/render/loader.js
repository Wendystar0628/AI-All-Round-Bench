// 把各模型按 z 分段派给 Worker 池生成
import { MODELS } from '../models/index.js';
export function generate(names, onModel) {
  const jobs = [], parts = {}, need = {};
  for (const name of names) { const { def } = MODELS[name], z0 = def.bounds[2], z1 = def.bounds[5], s = def.chunk || (z1 - z0); parts[name] = []; need[name] = 0; for (let c = z0, k = 0; c < z1; c += s, k++) { jobs.push({ name, c0: c, c1: Math.min(z1, c + s), k, cost: (def.bounds[3] - def.bounds[0]) * (def.bounds[4] - def.bounds[1]) * s }); need[name]++; } }
  jobs.sort((a, b) => b.cost - a.cost);
  return new Promise((res, rej) => {
    let left = jobs.length, next = 0; const n = Math.min(12, Math.max(2, (navigator.hardwareConcurrency || 8) - 2), jobs.length), ws = [], stat = {};
    const feed = w => { if (next < jobs.length) { w.job = jobs[next]; w.postMessage({ id: next++, name: w.job.name, c0: w.job.c0, c1: w.job.c1 }); } };
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' }); ws.push(w);
      w.onerror = e => rej(new Error('worker ' + e.message));
      w.onmessage = ({ data }) => {
        if (data.error) { console.error(data.name, data.error); rej(new Error(data.error)); return; }
        const k = w.job.k; parts[data.name][k] = data; stat[data.name] = (stat[data.name] || 0) + data.ms[0] + data.ms[1];
        if (--need[data.name] === 0) { onModel(data.name, MODELS[data.name].def, parts[data.name]); parts[data.name] = null; }
        if (--left === 0) { ws.forEach(x => x.terminate()); res(stat); } else feed(w);
      };
      feed(w);
    }
  });
}
