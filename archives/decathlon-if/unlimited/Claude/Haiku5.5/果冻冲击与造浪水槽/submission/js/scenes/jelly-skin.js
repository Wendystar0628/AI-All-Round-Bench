// 场景一的外表面：嵌入式光滑网格（蒙皮）。
// 体素剖分的四面体用于仿真（断裂、焊接都在它上面），但它的边界是台阶状的。
// 这里对每个解析形状的符号距离场做马琴四面体（Kuhn 剖分），得到光滑的零等值面三角网格；
// 每个外皮顶点在静止时用重心坐标绑定到一个四面体上，之后位置 = 四个顶点的加权和，随果冻一起运动。
// 裂纹穿过的四面体所对应的外皮三角形被挖掉，露出体素剖分里断开的内部面，于是裂口清楚可见。
const JellySkin = {
  PERMS: [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]],

  // 对一个形体生成零等值面（sdf < 0 为内部），三角形朝外
  surface(shape, h) {
    const pad = 2;
    const o = [shape.bmin[0] - pad * h, shape.bmin[1] - pad * h, shape.bmin[2] - pad * h];
    const nx = Math.ceil((shape.bmax[0] - shape.bmin[0]) / h) + 2 * pad + 1;
    const ny = Math.ceil((shape.bmax[1] - shape.bmin[1]) / h) + 2 * pad + 1;
    const nz = Math.ceil((shape.bmax[2] - shape.bmin[2]) / h) + 2 * pad + 1;
    const N = nx * ny * nz;
    const gid = (i, j, k) => (i * ny + j) * nz + k;
    const gpos = (id) => {
      const k = id % nz;
      const j = Math.floor(id / nz) % ny;
      const i = Math.floor(id / (ny * nz));
      return [o[0] + i * h, o[1] + j * h, o[2] + k * h];
    };
    const val = new Float32Array(N);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          val[gid(i, j, k)] = shape.sdf(o[0] + i * h, o[1] + j * h, o[2] + k * h);
        }
      }
    }
    const vmap = new Map();
    const vpos = [];
    // 网格边上的零点（两端节点编号排序后作为键，保证相邻四面体共享同一顶点）
    const edgeVert = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const key = lo * N + hi;
      let id = vmap.get(key);
      if (id === undefined) {
        const pa = gpos(a), pb = gpos(b);
        const va = val[a], vb = val[b];
        const t = va / (va - vb);
        id = vpos.length / 3;
        vmap.set(key, id);
        vpos.push(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t);
      }
      return id;
    };
    const tris = [];
    for (let i = 0; i < nx - 1; i++) {
      for (let j = 0; j < ny - 1; j++) {
        for (let k = 0; k < nz - 1; k++) {
          for (const p of this.PERMS) {
            const b1 = [0, 0, 0];
            b1[p[0]] = 1;
            const b2 = b1.slice();
            b2[p[1]] = 1;
            const ids = [
              gid(i, j, k),
              gid(i + b1[0], j + b1[1], k + b1[2]),
              gid(i + b2[0], j + b2[1], k + b2[2]),
              gid(i + 1, j + 1, k + 1),
            ];
            this.marchTet(ids, val, edgeVert, tris);
          }
        }
      }
    }
    const P3 = (id) => [vpos[3 * id], vpos[3 * id + 1], vpos[3 * id + 2]];
    const grad = (p) => {
      const e = h * 0.25;
      return [
        shape.sdf(p[0] + e, p[1], p[2]) - shape.sdf(p[0] - e, p[1], p[2]),
        shape.sdf(p[0], p[1] + e, p[2]) - shape.sdf(p[0], p[1] - e, p[2]),
        shape.sdf(p[0], p[1], p[2] + e) - shape.sdf(p[0], p[1], p[2] - e),
      ];
    };
    for (let t = 0; t < tris.length; t += 3) {
      const A = P3(tris[t]), B = P3(tris[t + 1]), C = P3(tris[t + 2]);
      const n = Vec3.cross(Vec3.sub(B, A), Vec3.sub(C, A));
      const cen = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
      if (Vec3.dot(n, grad(cen)) < 0) {
        const tmp = tris[t + 1];
        tris[t + 1] = tris[t + 2];
        tris[t + 2] = tmp;
      }
    }
    return { pos: Float32Array.from(vpos), tri: tris };
  },

  // 一个六面体（Kuhn 剖分的一个四面体）上的马琴四面体：每个四面体 0/1/2 个三角形
  marchTet(ids, val, edgeVert, tris) {
    const inside = [val[ids[0]] < 0, val[ids[1]] < 0, val[ids[2]] < 0, val[ids[3]] < 0];
    const cnt = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0) + (inside[3] ? 1 : 0);
    if (cnt === 0 || cnt === 4) return;
    if (cnt === 1 || cnt === 3) {
      // 唯一的一个异号顶点：cnt=1 时是内部顶点，cnt=3 时是外部顶点
      const want = cnt === 1;
      let lone = 0;
      for (let q = 0; q < 4; q++) if (inside[q] === want) lone = q;
      const others = [0, 1, 2, 3].filter((q) => q !== lone);
      const a = edgeVert(ids[lone], ids[others[0]]);
      const b = edgeVert(ids[lone], ids[others[1]]);
      const c = edgeVert(ids[lone], ids[others[2]]);
      tris.push(a, b, c);
    } else {
      const ins = [0, 1, 2, 3].filter((q) => inside[q]);
      const out = [0, 1, 2, 3].filter((q) => !inside[q]);
      const [A, B] = ins;
      const [C, D] = out;
      const eAC = edgeVert(ids[A], ids[C]);
      const eAD = edgeVert(ids[A], ids[D]);
      const eBD = edgeVert(ids[B], ids[D]);
      const eBC = edgeVert(ids[B], ids[C]);
      tris.push(eAC, eAD, eBD, eAC, eBD, eBC);
    }
  },

  // 静止时的重心坐标：p = Σ λ_k X_k，返回 [λ0..λ3]
  bary(X, t, p) {
    const o = 4 * t;
    const X0 = [X[o * 3], X[o * 3 + 1], X[o * 3 + 2]];
    const X1 = [X[o * 3 + 3], X[o * 3 + 4], X[o * 3 + 5]];
    const X2 = [X[o * 3 + 6], X[o * 3 + 7], X[o * 3 + 8]];
    const X3 = [X[o * 3 + 9], X[o * 3 + 10], X[o * 3 + 11]];
    const a = Vec3.sub(X1, X0), b = Vec3.sub(X2, X0), c = Vec3.sub(X3, X0);
    const q = Vec3.sub(p, X0);
    const bc = Vec3.cross(b, c), ca = Vec3.cross(c, a), ab = Vec3.cross(a, b);
    const det = Vec3.dot(a, bc);
    if (Math.abs(det) < 1e-18) return null;
    const l1 = Vec3.dot(bc, q) / det;
    const l2 = Vec3.dot(ca, q) / det;
    const l3 = Vec3.dot(ab, q) / det;
    return [1 - l1 - l2 - l3, l1, l2, l3];
  },

  // 为每个外皮顶点找到静止时最深入的四面体（同一形状内）
  bind(M, pos, shapeOf) {
    const X = M.rest;
    const cell = JELLY_CELL;
    const hash = new Map();
    const key = (s, x, y, z) => s + '|' + x + '|' + y + '|' + z;
    for (let t = 0; t < M.nTets; t++) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 4; k++) {
        cx += X[(4 * t + k) * 3];
        cy += X[(4 * t + k) * 3 + 1];
        cz += X[(4 * t + k) * 3 + 2];
      }
      const kk = key(M.tetShape[t], Math.floor(cx / 4 / cell), Math.floor(cy / 4 / cell), Math.floor(cz / 4 / cell));
      if (!hash.has(kk)) hash.set(kk, []);
      hash.get(kk).push(t);
    }
    const nV = pos.length / 3;
    const ids = new Uint32Array(nV * 4);
    const W = new Float32Array(nV * 4);
    let worst = 0;
    for (let v = 0; v < nV; v++) {
      const p = [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
      const s = shapeOf[v];
      const bx = Math.floor(p[0] / cell), by = Math.floor(p[1] / cell), bz = Math.floor(p[2] / cell);
      let best = -Infinity, bt = -1, bl = null;
      for (let R = 0; R <= 4; R++) {
        for (let di = -R; di <= R; di++) {
          for (let dj = -R; dj <= R; dj++) {
            for (let dk = -R; dk <= R; dk++) {
              if (Math.max(Math.abs(di), Math.abs(dj), Math.abs(dk)) !== R) continue;
              const list = hash.get(key(s, bx + di, by + dj, bz + dk));
              if (!list) continue;
              for (const t of list) {
                const l = this.bary(X, t, p);
                if (!l) continue;
                const m = Math.min(l[0], l[1], l[2], l[3]);
                if (m > best) {
                  best = m;
                  bt = t;
                  bl = l;
                }
              }
            }
          }
        }
        if (best > -1e-4) break;
      }
      if (bt < 0) throw new Error('外皮顶点找不到所在的四面体');
      worst = Math.min(worst, best);
      // 不截断：负的重心坐标是四面体仿射外推，形变时与所在四面体保持一致（截断会造成错位）
      for (let k = 0; k < 4; k++) {
        ids[v * 4 + k] = 4 * bt + k;
        W[v * 4 + k] = bl[k];
      }
    }
    return { ids, W, worst };
  },
};

// 为场景一构建外皮：顶点、绑定、三角形与按顶点的邻接表（用于法向）
JellyScene.prototype.buildSkin = function (M) {
  const dev = GPUX.device;
  const h = JELLY_CELL * 0.5;
  const parts = M.shapes.map((s) => JellySkin.surface(s, h));
  let nV = 0;
  for (const p of parts) nV += p.pos.length / 3;
  const pos = new Float32Array(nV * 3);
  const shapeOf = new Uint32Array(nV);
  const matOf = new Float32Array(nV);
  const tri = [];
  let off = 0;
  parts.forEach((p, si) => {
    const n = p.pos.length / 3;
    pos.set(p.pos, off * 3);
    for (let v = 0; v < n; v++) {
      shapeOf[off + v] = si;
      matOf[off + v] = M.shapes[si].mat;
    }
    for (const q of p.tri) tri.push(q + off);
    off += n;
  });
  const bind = JellySkin.bind(M, pos, shapeOf);
  const nT = tri.length / 3;
  const triArr = Uint32Array.from(tri);

  // 按顶点的三角形邻接表（CSR）
  const cnt = new Uint32Array(nV);
  for (const q of triArr) cnt[q]++;
  const start = new Uint32Array(nV + 1);
  for (let v = 0; v < nV; v++) start[v + 1] = start[v] + cnt[v];
  const cursor = start.slice(0, nV);
  const list = new Uint32Array(triArr.length);
  for (let T = 0; T < nT; T++) {
    for (let c = 0; c < 3; c++) {
      const v = triArr[3 * T + c];
      list[cursor[v]++] = T;
    }
  }

  // 初始位置（静止）：xyz + 材质
  const init = new Float32Array(nV * 4);
  for (let v = 0; v < nV; v++) {
    init[v * 4] = pos[v * 3];
    init[v * 4 + 1] = pos[v * 3 + 1];
    init[v * 4 + 2] = pos[v * 3 + 2];
    init[v * 4 + 3] = matOf[v];
  }
  this.skin = {
    nV, nT,
    worst: bind.worst,
    idBuf: GPUX.storageFrom(bind.ids, 'skinId'),
    wBuf: GPUX.storageFrom(bind.W, 'skinW'),
    posBuf: GPUX.storageFrom(init, 'skinPos'),
    nrmBuf: GPUX.storage(nV * 16, 'skinNrm'),
    cutBuf: GPUX.storage(nV * 4, 'skinCut'),
    triBuf: GPUX.storageFrom(triArr, 'skinTri'),
    vstartBuf: GPUX.storageFrom(start, 'skinVStart'),
    vlistBuf: GPUX.storageFrom(list, 'skinVList'),
  };
  const pbuf = new Uint32Array([nV, nT, 0, 0]);
  this.skin.paramBuf = GPUX.uniform(16, 'skinParams');
  GPUX.write(this.skin.paramBuf, pbuf);

  const CS = GPUShaderStage.COMPUTE;
  const ro = 'read-only-storage', rw = 'storage';
  this.skinBGL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: CS, buffer: { type: ro } },
      { binding: 2, visibility: CS, buffer: { type: ro } },
      { binding: 3, visibility: CS, buffer: { type: ro } },
      { binding: 4, visibility: CS, buffer: { type: ro } },
      { binding: 5, visibility: CS, buffer: { type: rw } },
      { binding: 6, visibility: CS, buffer: { type: rw } },
      { binding: 7, visibility: CS, buffer: { type: rw } },
      { binding: 8, visibility: CS, buffer: { type: ro } },
      { binding: 9, visibility: CS, buffer: { type: ro } },
      { binding: 10, visibility: CS, buffer: { type: ro } },
    ],
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [this.skinBGL] });
  const mod = GPUX.shader(JellySkinWGSL, 'jelly-skin-sim');
  this.pSkinPos = dev.createComputePipeline({ label: 'skinPos', layout, compute: { module: mod, entryPoint: 'skinPosStep' } });
  this.pSkinNrm = dev.createComputePipeline({ label: 'skinNrm', layout, compute: { module: mod, entryPoint: 'skinNrmStep' } });
  const s = this.skin;
  this.skinBG = dev.createBindGroup({
    layout: this.skinBGL,
    entries: [
      { binding: 0, resource: { buffer: s.paramBuf } },
      { binding: 1, resource: { buffer: this.vposBuf } },
      { binding: 2, resource: { buffer: this.faceBrokenBuf } },
      { binding: 3, resource: { buffer: s.idBuf } },
      { binding: 4, resource: { buffer: s.wBuf } },
      { binding: 5, resource: { buffer: s.posBuf } },
      { binding: 6, resource: { buffer: s.nrmBuf } },
      { binding: 7, resource: { buffer: s.cutBuf } },
      { binding: 8, resource: { buffer: s.triBuf } },
      { binding: 9, resource: { buffer: s.vstartBuf } },
      { binding: 10, resource: { buffer: s.vlistBuf } },
    ],
  });
};

// 外皮的计算着色器：顶点位置（重心坐标加权）、切割标记、法向（相邻三角形面积加权）
const JellySkinWGSL = /* wgsl */ `
struct SkinP { nV: u32, nT: u32, p0: u32, p1: u32 };
@group(0) @binding(0) var<uniform> S: SkinP;
@group(0) @binding(1) var<storage, read> vpos: array<vec4f>;
@group(0) @binding(2) var<storage, read> faceBroken: array<u32>;
@group(0) @binding(3) var<storage, read> skinId: array<vec4u>;
@group(0) @binding(4) var<storage, read> skinW: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> skinPos: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> skinNrm: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> skinCut: array<u32>;
@group(0) @binding(8) var<storage, read> skinTri: array<u32>;
@group(0) @binding(9) var<storage, read> skinVStart: array<u32>;
@group(0) @binding(10) var<storage, read> skinVList: array<u32>;

@compute @workgroup_size(64)
fn skinPosStep(@builtin(global_invocation_id) gid: vec3u) {
  let v = gid.x;
  if (v >= S.nV) {
    return;
  }
  let id = skinId[v];
  let w = skinW[v];
  let p = w.x * vpos[id.x].xyz + w.y * vpos[id.y].xyz + w.z * vpos[id.z].xyz + w.w * vpos[id.w].xyz;
  // 所在四面体的任一面已断开，则该顶点所在的外皮要挖掉，露出裂口
  let t = id.x >> 2u;
  var cut = 0u;
  for (var f = 0u; f < 4u; f++) {
    if (faceBroken[4u * t + f] != 0u) {
      cut = 1u;
    }
  }
  let mat = skinPos[v].w;
  skinPos[v] = vec4f(p, mat);
  skinCut[v] = cut;
}

@compute @workgroup_size(64)
fn skinNrmStep(@builtin(global_invocation_id) gid: vec3u) {
  let v = gid.x;
  if (v >= S.nV) {
    return;
  }
  var n = vec3f(0.0);
  let s = skinVStart[v];
  let e = skinVStart[v + 1u];
  for (var k = s; k < e; k++) {
    let tri = skinVList[k];
    let a = skinPos[skinTri[3u * tri]].xyz;
    let b = skinPos[skinTri[3u * tri + 1u]].xyz;
    let c = skinPos[skinTri[3u * tri + 2u]].xyz;
    n = n + cross(b - a, c - a);
  }
  var nn = vec3f(0.0, 1.0, 0.0);
  if (length(n) > 1e-14) {
    nn = normalize(n);
  }
  skinNrm[v] = vec4f(nn, 0.0);
}
`;
