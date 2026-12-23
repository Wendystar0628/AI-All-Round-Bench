// 远海：长防波堤、岛影与驶过的渔船（按天空同一套地平线投影）
import * as THREE from 'three';
import { Batch } from '../core/build.js';
import { Rng, lerp, smooth, fbm } from '../core/util.js';
import { farVS, farFS } from '../render/sky.js';
import { U, LAY } from '../render/pipeline.js';
export class Far {
  constructor(W, env) {
    this.env = env; const mk = (haze) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: farVS, fragmentShader: farFS, uniforms: { ...U, uHaze: { value: haze } }, side: THREE.DoubleSide }); const add = (b, h, o) => { const m = new THREE.Mesh(b.toGeometry(), mk(h)); m.frustumCulled = false; m.layers.set(LAY.BG); m.renderOrder = o; W.scene.add(m); return m; };
    // 岛影
    const isl = new Batch(); const hill = (cx, cz, w, h, c, s) => { const n = 60, pos = [], idx = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1; const y = h * Math.pow(1 - t * t, .8) * (.55 + .9 * fbm(i * .11 + s, s, 4)); const a = Math.atan2(cx, -cz); const x = cx + Math.cos(a) * t * w, z = cz + Math.sin(a) * t * w; pos.push(x, -6, z, x, y, z); if (i < n) { const q = i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } isl.tri(pos, idx, { c }); }; hill(-560, -640, 210, 58, 0x7fb3b4, 1.3); hill(-330, -840, 160, 40, 0x8fbcbd, 4.1); hill(330, -800, 230, 46, 0x86b8ba, 7.7); hill(690, -470, 150, 36, 0x8fbcbd, 9.2); hill(-820, 120, 220, 52, 0x86b8ba, 11.4); hill(500, 620, 260, 48, 0x8fbcbd, 14.2); add(isl, .66, 1);
    // 长防波堤
    const b = new Batch(); const p0 = [-250, -315], p1 = [120, -365], n = 34; for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(p0[0], p1[0], t), z = lerp(p0[1], p1[1], t); b.push().T(x, -2, z).RY(Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0])); const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / n; b.box(0, 0, 0, L - .5, 7.6, 9, { c: 0xb4c8c6, b: .2 }); b.box(0, 7.6, -3, L - .5, 2.6, 2.4, { c: 0xc4d3d0, b: .2 }); if (i % 2) b.sph(0, 1.4, 5.5, 3.0, { sy: .8, c: 0x9fb8b7, seg: 8 }); b.pop(); } b.push().T(p1[0] + 4, -2, p1[1]); b.cyl(0, 0, 0, 7, 6.4, 9.6, { c: 0xb4c8c6 }); b.cyl(0, 9.6, 0, 2.7, 1.9, 13, { c: 0xf4f6f0 }); b.cyl(0, 22.6, 0, 2.8, 2.8, .8, { c: 0xe58a78 }); b.cyl(0, 23.4, 0, 1.5, 1.5, 3, { c: 0xf4f6f0 }); b.cyl(0, 26.4, 0, 2.0, .2, 2, { c: 0xe58a78 }); b.pop(); add(b, .33, 2);
    // 远处渔船
    const f = () => { const q = new Batch(); q.loft([[-8, 2.4, 2.5], [-4, 2.4, 2.8], [2, 2.6, 2.7], [6, 3.4, 1.6], [9, 4.4, .1]].map(([x, y, w]) => [[x, -.8, 0], [x, .3, w * .8], [x, y, w], [x, y, -w], [x, .3, -w * .8], [x, -.8, 0]]), { c: 0xfafbf6 }); q.box(-2.4, 2.6, 0, 5, 3.8, 3.4, { c: 0xf6f8f3 }); q.box(-2.3, 4.6, 0, 5.1, 1.0, 3.5, { c: 0x6fa9b4 }); q.box(-2.4, 6.4, 0, 5.6, .4, 3.8, { c: 0xe08a68 }); q.cyl(-3, 6.8, 0, .18, .1, 5, { c: 0x7f9a9c }); q.cyl(6, 4, 0, .16, .1, 4, { c: 0x7f9a9c }); for (let i = 0; i < 3; i++) q.box(-14 - i * 7, -.35, 0, 5, .5, 3.6 + i * 1.6, { c: 0xffffff, b: .1 }); return q; }; this.boats = [0, 1, 2].map(i => ({ m: add(f(), .12, 3), ...[{ r: -292, v: 6.2, x0: -330, x1: 260, off: 40 }, { r: -410, v: 5.0, x0: 380, x1: -420, off: 330 }, { r: -268, v: 5.4, x0: 300, x1: -380, off: 620 }][i] }));
  }
  apply(t) { for (const b of this.boats) { const L = Math.abs(b.x1 - b.x0) + 260; const s = (t * b.v + b.off) % L; const d = Math.sign(b.x1 - b.x0); b.m.visible = s < L - 260; b.m.position.set(b.x0 + d * s, .4 + .35 * Math.sin(t * .7 + b.off), b.r + Math.sin(s * .01) * 8); b.m.rotation.y = d > 0 ? 0 : Math.PI; } }
}
