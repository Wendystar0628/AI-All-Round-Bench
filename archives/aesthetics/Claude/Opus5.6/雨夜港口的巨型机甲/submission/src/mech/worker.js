// 在 Worker 里建模，主线程同时编译着色器
import { buildPart } from './index.js';
import { pack } from './pack.js';
onmessage = e => { const out = e.data.map(n => pack(buildPart(n))), tr = []; for (const k of out) for (const s of Object.values(k.sinks)) tr.push(s.pos.buffer, s.nrm.buffer, s.att.buffer, s.idx.buffer, ...(s.uv ? [s.uv.buffer] : [])); postMessage(out, tr); };
