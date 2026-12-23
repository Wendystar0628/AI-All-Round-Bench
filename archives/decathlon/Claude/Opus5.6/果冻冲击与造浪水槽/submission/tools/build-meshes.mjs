// 生成 assets/jelly-meshes.bin（四面体网格）。用法：node tools/build-meshes.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { buildTetMesh, SHAPES } from '../src/jelly/mesh.js';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets');
const A = 0.0122, head = [], chunks = []; let off = 0;
for (const id of Object.keys(SHAPES)) {
  const m = buildTetMesh(id, A), X = new Float32Array(m.X.flat()), T = new Uint32Array(m.T.flat()), J = new Int32Array(m.adj);
  head.push({ id, nodes: m.X.length, tets: m.T.length, volume: m.volume, x: off, t: off + X.byteLength, a: off + X.byteLength + T.byteLength });
  for (const c of [X, T, J]) { chunks.push(Buffer.from(c.buffer)); off += c.byteLength; }
  console.log(id, m.X.length, m.T.length, m.volume.toFixed(5), m.vminRatio.toFixed(3), '离面节点', m.offSurface, '/', m.surface);
}
fs.writeFileSync(path.join(out, 'jelly-meshes.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(out, 'jelly-meshes.json'), JSON.stringify({ a: A, meshes: head }, null, 1));
console.log('bytes', off);
