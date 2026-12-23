import { parentPort, workerData } from 'node:worker_threads';
import { Grid } from './vox.mjs';
import { meshChunks } from './mesh.mjs';
import { ambientSlab } from './light.mjs';
import { baseSlab } from '../ground.mjs';
import { collision } from './fields.mjs';
import { SLIDES, voxelizeSlide } from '../slides.mjs';
const W = Grid.view(workerData.W), F = Grid.view(workerData.F);
parentPort.on('message', ({ id, op, a }) => {
  if (op === 'mesh') { const m = meshChunks(a.fine ? F : W, a.list, a.tile, a.fine ? W : null), o = []; for (const [k, v] of m) o.push([k, new Uint32Array(v)]); parentPort.postMessage({ id, r: o }, o.map(q => q[1].buffer)); }
  if (op === 'base') { baseSlab(a.sh, a.j0, a.j1); parentPort.postMessage({ id }); }
  if (op === 'slide') { const r = voxelizeSlide(SLIDES[a.i]); parentPort.postMessage({ id, r }, [r.k.buffer, r.m.buffer, r.n.buffer]); }
  if (op === 'col') { const r = collision(W, F); parentPort.postMessage({ id, r }, [r.data.buffer]); }
  if (op === 'amb') { const r = ambientSlab(W, a.z0, a.z1); parentPort.postMessage({ id, r, z0: a.z0 }, [r.buffer]); }
});
