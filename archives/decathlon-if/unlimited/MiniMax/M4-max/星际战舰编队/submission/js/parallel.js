'use strict';
/* 并行构建：把模型生成放进由 Blob 生成的 Worker 同时进行（本地文件方式下同样可用），
   墙钟时间从十几秒降到最长一个分块的耗时。Worker 不可用或出错时自动退回主线程，
   两种方式的结果完全一致（全部由固定种子决定）。 */
(function () {
  const fnSrc = (fn) => fn.toString();
  const objSrc = (o) => '{' + Object.keys(o).map((k) => {
    const s = o[k].toString();
    return JSON.stringify(k) + ':' + (/^[A-Za-z_$][\w$]*\s*\(/.test(s) ? 'function ' + s : s);
  }).join(',') + '}';

  /* 由各构建函数的源码拼出 Worker 脚本：只依赖 core.js / voxel.js 的全局量 */
  function workerSource(job) {
    return `'use strict';
const window = self, SF = {};
const TAU = ${TAU};
const clamp = ${fnSrc(clamp)}, lerp = ${fnSrc(lerp)}, sstep = ${fnSrc(sstep)}, linstep = ${fnSrc(linstep)}, fract = ${fnSrc(fract)};
const mulberry32 = ${fnSrc(mulberry32)}, hash3 = ${fnSrc(hash3)}, vnoise = ${fnSrc(vnoise)}, fbm = ${fnSrc(fbm)};
const V3 = ${objSrc(V3)}, M4 = ${objSrc(M4)};
const PAL = ${JSON.stringify(PAL)}, M = ${JSON.stringify(M)}, DIRS = ${JSON.stringify(DIRS)};
const Vox = ${fnSrc(Vox)}, bakeLight = ${fnSrc(bakeLight)}, meshVox = ${fnSrc(meshVox)};
const buildFleet = ${fnSrc(SF.buildFleet)}, buildInteriors = ${fnSrc(SF.buildInteriors)}, buildRocks = ${fnSrc(SF.buildRocks)};
const job = ${JSON.stringify(job)};
const __t0 = performance.now();
let out;
if (job.kind === 'fleet') out = buildFleet(job.only);
else if (job.kind === 'interiors') out = buildInteriors();
else out = buildRocks(job.only);
const bufs = new Set();
(function walk(o) {
  if (!o || typeof o !== 'object') return;
  if (o instanceof ArrayBuffer) { bufs.add(o); return; }
  if (ArrayBuffer.isView(o)) { bufs.add(o.buffer); return; }
  for (const k in o) walk(o[k]);
})(out);
out.__ms = Math.round(performance.now() - __t0);
postMessage(out, Array.from(bufs));
`;
  }

  const runMain = (job) => (job.kind === 'fleet' ? SF.buildFleet(job.only) : job.kind === 'interiors' ? SF.buildInteriors() : SF.buildRocks(job.only));

  function runWorker(job) {
    return new Promise((resolve) => {
      let w = null, url = null, done = false;
      const finish = (fn) => { if (done) return; done = true; try { if (w) w.terminate(); } catch (e) { /* 忽略 */ } if (url) URL.revokeObjectURL(url); resolve(fn()); };
      const fallback = () => finish(() => runMain(job));
      try {
        url = URL.createObjectURL(new Blob([workerSource(job)], { type: 'text/javascript' }));
        w = new Worker(url);
        w.onmessage = (e) => finish(() => e.data);
        w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fallback(); };
        setTimeout(fallback, 120000);
        w.postMessage(0);
      } catch (e) { fallback(); }
    });
  }

  /* 返回 Promise<{ fleet, interiors, rocks, mode }> */
  SF.buildAll = function (opt) {
    opt = opt || {};
    const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const nw = Math.max(1, opt.workers === undefined ? clamp(cores - 2, 2, 6) : opt.workers);
    const jobs = [{ kind: 'fleet', only: 'flag' }, { kind: 'fleet', only: 'escort' }, { kind: 'interiors' }];
    // 陨石按体量从大到小贪心分配到各 Worker
    const defs = SF.ROCK_DEFS.slice().sort((a, b) => b[1] - a[1]);
    const bins = []; for (let i = 0; i < nw; i++) bins.push({ load: 0, ids: [] });
    for (const d of defs) { let b = bins[0]; for (const c of bins) if (c.load < b.load) b = c; b.ids.push(d[0]); b.load += d[1] * d[1] * d[1]; }
    for (const b of bins) if (b.ids.length) jobs.push({ kind: 'rocks', only: b.ids });
    jobs.push({ kind: 'rocks', only: ['__aux'] });

    const t0 = performance.now();
    const useWorkers = opt.workers !== 0 && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined';
    const timing = {};
    const run = (j) => {
      const ts = performance.now();
      const p = useWorkers ? runWorker(j) : new Promise((r) => setTimeout(() => r(runMain(j)), 0));
      const name = j.kind + (j.only && typeof j.only === 'string' ? ':' + j.only : '') + (Array.isArray(j.only) ? ':' + j.only.join('') : '');
      return p.then((r) => { timing[name] = [Math.round(performance.now() - ts), r && r.__ms]; if (r) delete r.__ms; return r; });
    };
    return Promise.all(jobs.map(run)).then((res) => {
      const out = { fleet: {}, interiors: null, rocks: { rocks: {}, chips: [], sparse: [] }, mode: useWorkers ? 'workers' : 'main', jobs: jobs.length, timing, total: Math.round(performance.now() - t0) };
      const byId = {};
      for (const r of res) {
        if (r.flag || r.guard) Object.assign(out.fleet, r);
        else if (r.bridge) out.interiors = r;
        else {
          Object.assign(byId, r.rocks);
          if (r.chips.length) out.rocks.chips = r.chips;
          if (r.sparse && r.sparse.length) out.rocks.sparse = r.sparse;
        }
      }
      // 按固定顺序合并，并恢复 Vox 原型（结构化克隆会丢掉原型）
      for (const d of SF.ROCK_DEFS) if (byId[d[0]]) out.rocks.rocks[d[0]] = byId[d[0]];
      const fix = (r) => { if (r.V) Object.setPrototypeOf(r.V, Vox.prototype); };
      for (const id in out.rocks.rocks) fix(out.rocks.rocks[id]);
      for (const sp of out.rocks.sparse) fix(sp.rock);
      return out;
    });
  };
})();
