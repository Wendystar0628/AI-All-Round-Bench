// 场景上下文：登记合并网格、动态物件与逐帧更新函数
import { THREE, uber, U } from './materials.js';
import { Batch, PAT } from './geo.js';
import { Atlas, brushTexture, starTexture } from './textures.js';
import { H } from '../scene/layout.js';

export class Ctx {
  constructor(pipe) {
    this.pipe = pipe; this.scene = pipe.scene; this.fx = pipe.fx; this.H = H; this.PAT = PAT;
    this.groups = new Map(); this.anim = []; this.atlas = new Atlas(4096); this.refs = {};
    U.uBrush.value = brushTexture(); U.uStarTex.value = starTexture();
  }
  // 静态构件按区合批。o.reflect：1 映进水池 2 映进玻璃；o.cast=false 不投影
  batch(name, o = {}) {
    let g = this.groups.get(name);
    if (!g) { g = { b: new Batch(1 << 15), o }; this.groups.set(name, g); }
    return g.b;
  }
  flush() {
    for (const [name, { b, o }] of this.groups) {
      if (!b.ni) continue;
      const m = new THREE.Mesh(b.geo(), uber({ sway: b.hasSway }));
      m.name = name; m.userData.reflect = o.reflect ?? 3; if (o.cast === false) m.userData.depth = false; if (o.castOnly) m.userData.castOnly = true, m.visible = false;
      m.matrixAutoUpdate = false; if (b.hasSway) m.frustumCulled = false;
      this.scene.add(m); this.refs[name] = m; b.pos = b.nor = b.col = b.aux = b.uv = b.swy = b.idx = null;
    }
    this.groups.clear();
  }
  // 单独运动的小物件
  dyn(fn, o = {}) {
    const b = new Batch(o.cap || 512); if (o.seed) b.rng.a = o.seed; fn(b);
    const m = new THREE.Mesh(b.geo(), o.mat || uber({ sway: b.hasSway, inst: o.inst, own: o.own }));
    m.userData.reflect = o.reflect ?? 0; if (o.cast === false) m.userData.depth = false; if (o.pos) m.position.set(...o.pos);
    (o.parent || this.scene).add(m); return m;
  }
  // 同一物件的许多份：每份一个矩阵与染色，可逐帧改写
  many(fn, n, o = {}) {
    const b = new Batch(o.cap || 2048); if (o.seed) b.rng.a = o.seed; fn(b); const s = b.geo(), g = new THREE.InstancedBufferGeometry(); g.setIndex(s.index); for (const k in s.attributes) g.setAttribute(k, s.attributes[k]);
    const M = new Float32Array(n * 16), T = new Float32Array(n * 4), aM = new THREE.InstancedBufferAttribute(M, 16), aT = new THREE.InstancedBufferAttribute(T, 4); for (let i = 0; i < n; i++) { T[i * 4] = T[i * 4 + 1] = T[i * 4 + 2] = 1; T[i * 4 + 3] = (i * 0.618) % 1; M[i * 16 + 15] = 1; }
    g.setAttribute('iM', aM); g.setAttribute('iTint', aT); let F = null, aF = null; if (o.bend) { F = new Float32Array(n * 4); aF = new THREE.InstancedBufferAttribute(F, 4); aF.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iBend', aF); } aM.setUsage(THREE.DynamicDrawUsage); g.instanceCount = n; const m = new THREE.Mesh(g, uber({ sway: b.hasSway, inst: true, bend: !!o.bend })); m.frustumCulled = false; m.userData.reflect = o.reflect ?? 0; if (o.cast === false) m.userData.depth = false; (o.parent || this.scene).add(m);
    return {
      mesh: m, n, M, T, F,
      // 任意坐标架：右、上、前三轴与位置
      basis(i, p, X, Y, Z, s = 1) { const k = i * 16; for (let q = 0; q < 3; q++) { M[k + q] = X[q] * s; M[k + 4 + q] = Y[q] * s; M[k + 8 + q] = Z[q] * s; M[k + 12 + q] = p[q]; } return this; },
      hide(i) { M.fill(0, i * 16, i * 16 + 15); return this; },
      // 位置、绕 y 转角、前后倾 rx、左右倾 rz、缩放
      set(i, x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), k = i * 16; M[k] = (cy * cz + sy * sx * sz) * s; M[k + 1] = cx * sz * s; M[k + 2] = (-sy * cz + cy * sx * sz) * s; M[k + 4] = (-cy * sz + sy * sx * cz) * s; M[k + 5] = cx * cz * s; M[k + 6] = (sy * sz + cy * sx * cz) * s; M[k + 8] = sy * cx * s; M[k + 9] = -sx * s; M[k + 10] = cy * cx * s; M[k + 12] = x; M[k + 13] = y; M[k + 14] = z; return this; },
      tint(i, r, g2, b2) { T[i * 4] = r; T[i * 4 + 1] = g2; T[i * 4 + 2] = b2; return this; }, done() { aM.needsUpdate = true; if (aF) aF.needsUpdate = true; },
    };
  }
  // 顶点逐帧改写的纸页
  dynGeo(g, o = {}) { const m = new THREE.Mesh(g, uber()); m.userData.reflect = 0; if (o.pos) m.position.set(...o.pos); (o.parent || this.scene).add(m); return m; }
  group(x = 0, y = 0, z = 0, parent) { const g = new THREE.Group(); g.position.set(x, y, z); (parent || this.scene).add(g); return g; }
}
