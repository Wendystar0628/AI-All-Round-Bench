// 港湾水体网格：细分水面 + 四面剖面
import * as THREE from 'three';
import { waterVS, waterFS } from '../render/water.js';
import { U, LAY } from '../render/pipeline.js';
import { BOT } from '../layout.js';
export function buildWater(scene) {
  const N = 200, S = 47.96, h = S / 2; const pos = [], side = [], idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { pos.push(-h + i / N * S, 0, -h + j / N * S); side.push(0); if (i < N && j < N) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } }
  for (const [ax, sg] of [['z', 1], ['z', -1], ['x', 1], ['x', -1]]) for (let i = 0; i <= N; i++) { const t = -h + i / N * S; const x = ax === 'z' ? t : sg * h, z = ax === 'z' ? sg * h : t; const a = pos.length / 3; pos.push(x, BOT + .3, z, x, 0, z); side.push(1, 1); if (i < N) { const f = (ax === 'z') === (sg > 0); f ? idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: waterVS, fragmentShader: waterFS, uniforms: U, depthTest: false, depthWrite: false })); m.frustumCulled = false; m.layers.set(LAY.WATER); scene.add(m); return m;
}
