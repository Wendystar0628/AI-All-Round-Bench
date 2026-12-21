'use strict';
/* 流体压力求解的多重网格 V 循环
   大尺度模式（静水压、晃荡）用红黑 Gauss–Seidel 收敛很慢，这里用 5 层粗网格做校正。
   每层的 p / rhs / res / 格子类型 放在 mg 与 mgs 两个缓冲区里；细层数据由 mgPack 从主网格拷入，
   校正量由 mgApply 加回主网格的压力。
*/
(function () {
  const G = window.G;

  const MG_WGSL = /* wgsl */`
struct LP { d: vec4u, o: vec4u, fd: vec4u, fo: vec4u };
@group(0) @binding(0) var<uniform> L: LP;
@group(0) @binding(1) var<storage, read_write> mg: array<f32>;
@group(0) @binding(2) var<storage, read_write> mgs: array<u32>;
fn idx(d: vec3i, n: vec3u) -> u32 { return u32(d.x + i32(n.x) * (d.y + i32(n.y) * d.z)); }
fn nbv(e: vec3i) -> vec2f {
  if (any(e < vec3i(0)) || any(e >= vec3i(L.d.xyz))) { return vec2f(1.0, 0.0); }
  let ii = idx(e, L.d.xyz);
  return vec2f(f32(mgs[L.o.w + ii]), mg[L.o.x + ii]);
}
fn accum(d: vec3i) -> vec2f {
  var n = 0.0; var sum = 0.0;
  var a = nbv(d + vec3i(1, 0, 0)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  a = nbv(d + vec3i(-1, 0, 0)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  a = nbv(d + vec3i(0, 1, 0)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  a = nbv(d + vec3i(0, -1, 0)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  a = nbv(d + vec3i(0, 0, 1)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  a = nbv(d + vec3i(0, 0, -1)); if (a.x < 0.5 || a.x > 1.5) { n += 1.0; if (a.x > 1.5) { sum += a.y; } }
  return vec2f(n, sum);
}
@compute @workgroup_size(4, 4, 4)
fn mgResidual(@builtin(global_invocation_id) gid: vec3u) {
  let d = vec3i(gid); if (any(d >= vec3i(L.d.xyz))) { return; }
  let ii = idx(d, L.d.xyz);
  if (mgs[L.o.w + ii] != 2u) { mg[L.o.z + ii] = 0.0; return; }
  let ns = accum(d);
  mg[L.o.z + ii] = mg[L.o.y + ii] - (ns.x * mg[L.o.x + ii] - ns.y);
}
fn mgStep(d: vec3i) {
  let ii = idx(d, L.d.xyz);
  if (mgs[L.o.w + ii] != 2u) { mg[L.o.x + ii] = 0.0; return; }
  let ns = accum(d);
  if (ns.x > 0.0) { let p0 = mg[L.o.x + ii]; mg[L.o.x + ii] = p0 + 1.7 * ((ns.y + mg[L.o.y + ii]) / ns.x - p0); }
}
@compute @workgroup_size(4, 4, 4)
fn mgRed(@builtin(global_invocation_id) gid: vec3u) {
  let d = vec3i(gid); if (any(d >= vec3i(L.d.xyz)) || ((d.x + d.y + d.z) & 1) != 0) { return; }
  mgStep(d);
}
@compute @workgroup_size(4, 4, 4)
fn mgBlack(@builtin(global_invocation_id) gid: vec3u) {
  let d = vec3i(gid); if (any(d >= vec3i(L.d.xyz)) || ((d.x + d.y + d.z) & 1) != 1) { return; }
  mgStep(d);
}
// 限制：L.d = 粗层，L.fd = 细层。细层 8 个子格残差之和的一半作为粗层右端项
@compute @workgroup_size(4, 4, 4)
fn mgRestrict(@builtin(global_invocation_id) gid: vec3u) {
  let d = vec3i(gid); if (any(d >= vec3i(L.d.xyz))) { return; }
  let C = idx(d, L.d.xyz);
  var sum = 0.0; var nf = 0; var ns = 0; var tot = 0;
  for (var a = 0; a < 8; a++) {
    let e = d * 2 + vec3i(a & 1, (a >> 1) & 1, (a >> 2) & 1);
    if (any(e >= vec3i(L.fd.xyz))) { continue; }
    tot++;
    let ii = idx(e, L.fd.xyz);
    let k = mgs[L.fo.w + ii];
    if (k == 2u) { sum += mg[L.fo.z + ii]; nf++; } else if (k == 1u) { ns++; }
  }
  mg[L.o.y + C] = sum * 0.5;
  mg[L.o.x + C] = 0.0;
  mgs[L.o.w + C] = select(select(0u, 1u, ns == tot), 2u, nf > 0);
}
// 延拓：L.d = 细层，L.fd = 粗层（三线性插值后加到细层压力上）
@compute @workgroup_size(4, 4, 4)
fn mgProlong(@builtin(global_invocation_id) gid: vec3u) {
  let d = vec3i(gid); if (any(d >= vec3i(L.d.xyz))) { return; }
  let ii = idx(d, L.d.xyz);
  if (mgs[L.o.w + ii] != 2u) { return; }
  let g = (vec3f(d) + 0.5) * 0.5 - 0.5;
  let fl = floor(g); let b = vec3i(fl); let f = g - fl;
  var s = 0.0;
  for (var a = 0; a < 8; a++) {
    let o = vec3i(a & 1, (a >> 1) & 1, (a >> 2) & 1);
    let e = clamp(b + o, vec3i(0), vec3i(L.fd.xyz) - vec3i(1));
    let w = mix(vec3f(1.0) - f, f, vec3f(o));
    s += w.x * w.y * w.z * mg[L.fo.x + idx(e, L.fd.xyz)];
  }
  // 最细层：mg 的 p 槽里存的是当前压力（不是校正量），校正量写到残差槽，mgApply 只加这一项
  let dst = select(L.o.x, L.o.z, L.d.w == 0u);
  mg[dst + ii] += s;
}
`;

  const MGMAIN_WGSL = /* wgsl */`
struct Params { o: vec4f, a: vec4f, b: vec4f, n: vec4u, c: vec4u };
struct LP { d: vec4u, o: vec4u, fd: vec4u, fo: vec4u };
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(2) var<storage, read_write> grid: array<f32>;
@group(0) @binding(4) var<storage, read_write> solid: array<u32>;
@group(1) @binding(0) var<uniform> L: LP;
@group(1) @binding(1) var<storage, read_write> mg: array<f32>;
@group(1) @binding(2) var<storage, read_write> mgs: array<u32>;
const G_P: u32 = __GP__u; const G_DIV: u32 = __GDIV__u;
@compute @workgroup_size(4, 4, 4)
fn mgPack(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (i >= i32(P.n.x) || j >= i32(P.n.y) || k >= i32(P.n.z)) { return; }
  let c = u32(i + i32(P.n.x) * (j + i32(P.n.y) * k));
  let s = solid[c];
  mg[L.o.x + c] = grid[G_P + c];
  mg[L.o.y + c] = -grid[G_DIV + c];
  mgs[L.o.w + c] = select(select(0u, 1u, (s & 0x7fffffffu) != 0u), 2u, (s & 0x80000000u) != 0u);
}
@compute @workgroup_size(4, 4, 4)
fn mgApply(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x); let j = i32(gid.y); let k = i32(gid.z);
  if (i >= i32(P.n.x) || j >= i32(P.n.y) || k >= i32(P.n.z)) { return; }
  let c = u32(i + i32(P.n.x) * (j + i32(P.n.y) * k));
  if ((solid[c] & 0x80000000u) != 0u) { grid[G_P + c] += mg[L.o.z + c]; }
}
`;

  const LEVELS = 5;
  G.FluidMG = {
    async init(sim) {
      const d = G.device, C = G.FluidConst;
      const dims = [[C.NX, C.NY, C.NZ]];
      for (let q = 1; q < LEVELS; q++) { const p = dims[q - 1]; dims.push([Math.ceil(p[0] / 2), Math.ceil(p[1] / 2), Math.ceil(p[2] / 2)]); }
      let off = 0, soff = 0;
      const offs = dims.map((dd) => { const n = dd[0] * dd[1] * dd[2]; const o = { p: off, rhs: off + n, res: off + 2 * n, s: soff, n }; off += 3 * n; soff += n; return o; });
      sim.mgDims = dims;
      sim.bMg = G.buffer(off * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fmg');
      sim.bMgS = G.buffer(soff * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'fmgs');
      sim.mgU = G.uniformBuf(LEVELS * 2 * 256, 'fmgu');
      const ud = new Uint32Array((LEVELS * 2 * 256) / 4);
      for (let q = 0; q < LEVELS; q++) {
        const dd = dims[q], o = offs[q];
        for (let v = 0; v < 2; v++) {
          // v=0：作为粗层（由 other 限制而来）；v=1：作为细层（由 other 延拓而来）
          const other = v === 0 ? q - 1 : q + 1;
          const od = dims[other] || dd, oo = offs[other] || o;
          const b = (q * 2 + v) * 64;
          ud[b] = dd[0]; ud[b + 1] = dd[1]; ud[b + 2] = dd[2]; ud[b + 3] = q;
          ud[b + 4] = o.p; ud[b + 5] = o.rhs; ud[b + 6] = o.res; ud[b + 7] = o.s;
          ud[b + 8] = od[0]; ud[b + 9] = od[1]; ud[b + 10] = od[2]; ud[b + 11] = 0;
          ud[b + 12] = oo.p; ud[b + 13] = oo.rhs; ud[b + 14] = oo.res; ud[b + 15] = oo.s;
        }
      }
      G.write(sim.mgU, ud);
      const layMG = G.layout([{ b: 0, t: 'uniformDyn', size: 64 }, 'storage', 'storage']);
      sim.bgMG = G.bindGroup(layMG, [sim.mgU, sim.bMg, sim.bMgS]);
      const mgMod = await G.shader(MG_WGSL, 'fluidMG');
      const mgMainMod = await G.shader(MGMAIN_WGSL.replace('__GP__', String(C.G_P)).replace('__GDIV__', String(C.G_DIV)), 'fluidMGMain');
      for (const e of ['mgResidual', 'mgRed', 'mgBlack', 'mgRestrict', 'mgProlong']) sim.p[e] = G.compute(layMG, mgMod, e);
      const plMG = G.pipelineLayout([sim.lay, layMG]);
      sim.p.mgPack = d.createComputePipeline({ layout: plMG, compute: { module: mgMainMod, entryPoint: 'mgPack' } });
      sim.p.mgApply = d.createComputePipeline({ layout: plMG, compute: { module: mgMainMod, entryPoint: 'mgApply' } });
      G.write(sim.bMg, new Float32Array(off));
      G.write(sim.bMgS, new Uint32Array(soff));
    },

    // 在 divergence 之后、project 之前调用
    vcycle(sim, pass, dx, dy, dz, run) {
      const dims = sim.mgDims, p = sim.p;
      const fine = (n) => { for (let it = 0; it < n; it++) { run('rbRed', dx, dy, dz); run('rbBlack', dx, dy, dz); } };
      const mgRun = (name, u, dd) => { pass.setBindGroup(0, sim.bgMG, [u * 256]); pass.setPipeline(p[name]); pass.dispatchWorkgroups(Math.ceil(dd[0] / 4), Math.ceil(dd[1] / 4), Math.ceil(dd[2] / 4)); };
      const smooth = (q, n) => { const dd = dims[q]; for (let it = 0; it < n; it++) { mgRun('mgRed', q * 2, dd); mgRun('mgBlack', q * 2, dd); } };
      fine(sim.iterations);
      pass.setBindGroup(0, sim.bg); pass.setBindGroup(1, sim.bgMG, [0]);
      pass.setPipeline(p.mgPack); pass.dispatchWorkgroups(dx, dy, dz);
      for (let q = 0; q < LEVELS - 1; q++) { mgRun('mgResidual', q * 2, dims[q]); mgRun('mgRestrict', (q + 1) * 2, dims[q + 1]); smooth(q + 1, q + 1 < LEVELS - 1 ? 8 : 24); }
      for (let q = LEVELS - 2; q >= 0; q--) { mgRun('mgProlong', q * 2 + 1, dims[q]); if (q > 0) smooth(q, 6); }
      pass.setBindGroup(0, sim.bg); pass.setBindGroup(1, sim.bgMG, [0]);
      pass.setPipeline(p.mgApply); pass.dispatchWorkgroups(dx, dy, dz);
      fine(sim.iterations);
      pass.setBindGroup(0, sim.bg);
    },
  };
})();
