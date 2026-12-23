// 几何 Worker：按任务名生成部件并转移缓冲区
import { TASKS } from './tasks.js';
import { transfers } from './builder.js';
self.onmessage = e => {
  const { id, name } = e.data;
  try { const parts = [].concat(TASKS[name]()); self.postMessage({ id, name, parts }, transfers(parts)); }
  catch (err) { self.postMessage({ id, name, error: String(err && err.stack || err) }); }
};
