import { Grid, mesh, volume } from './voxel/grid.js';
import { MODELS } from './models/index.js';
onmessage = (e) => {
  const { id, name, c0, c1 } = e.data, t0 = performance.now();
  try {
    const { def, build } = MODELS[name], g = new Grid(def, c0, c1); build(g, def); const t1 = performance.now();
    const m = mesh(g), v = def.vol ? volume(g, def.vol) : null; const tr = [m.opaque.buffer, m.glass.buffer]; if (v) tr.push(v.data.buffer);
    postMessage({ id, name, c0, c1, m, v, ms: [t1 - t0, performance.now() - t1] }, tr);
  } catch (err) { postMessage({ id, name, error: String(err && err.stack || err) }); }
};
