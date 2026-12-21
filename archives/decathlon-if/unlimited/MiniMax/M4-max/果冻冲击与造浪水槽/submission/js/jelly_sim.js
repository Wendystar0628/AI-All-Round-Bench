'use strict';
/* 果冻：四面体 XPBD 软体（WebGPU 计算着色器）+ 基于断裂判据的节点分裂开裂 */
(function () {
  const G = window.G;
  const MAX_BALLS = 12, BCMAX = 2048, JCMAX = 16, ADJ = 16;
  const NODE_CAP = 64000, TET_CAP = 240000, SURF_CAP = 110000;
  const NF = 16, TF = 24, BF = 40;
  const RHO = 1050;

  // ---------------------------------------------------------------- 形状（局部坐标，y=0 为底面，函数值在内部为正）
  function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  const SHAPES = {
    dome: (d) => (x, y, z) => {
      const rho = Math.hypot(x, z), t = G.clamp(y / d.H, 0, 1);
      const r = d.R0 + (d.R1 - d.R0) * t;
      return smin(smin((r - rho) * 0.95, d.H - y, d.round), y, 0.003);
    },
    cube: (d) => (x, y, z) => {
      const r = d.round;
      const qx = Math.abs(x) - d.hx + r, qy = Math.abs(y - d.hy) - d.hy + r, qz = Math.abs(z) - d.hz + r;
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
      return -out;
    },
    flower: (d) => (x, y, z) => {
      const rho = Math.hypot(x, z), th = Math.atan2(z, x);
      const R = d.R0 * (1 + d.amp * Math.cos(d.n * th));
      return smin(smin((R - rho) * 0.9, d.H - y, d.round), y, 0.003);
    },
    tower: (d) => (x, y, z) => {
      const rho = Math.hypot(x, z);
      return smin(smin(d.R - rho, d.H - y, d.round), y, 0.003);
    },
  };
  function shapeBounds(def) {
    const d = def.dims;
    if (def.shape === 'dome') return [-(d.R0 + 0.01), d.R0 + 0.01, -0.01, d.H + 0.01, -(d.R0 + 0.01), d.R0 + 0.01];
    if (def.shape === 'cube') return [-d.hx - 0.01, d.hx + 0.01, -0.01, 2 * d.hy + 0.01, -d.hz - 0.01, d.hz + 0.01];
    if (def.shape === 'flower') { const r = d.R0 * (1 + d.amp) + 0.01; return [-r, r, -0.01, d.H + 0.01, -r, r]; }
    return [-d.R - 0.01, d.R + 0.01, -0.01, d.H + 0.01, -d.R - 0.01, d.R + 0.01];
  }
  function snapToSurface(f, p, maxStep) {
    for (let it = 0; it < 5; it++) {
      const v = f(p[0], p[1], p[2]);
      if (Math.abs(v) < 2e-5) break;
      const e = 1e-4;
      const g = [
        (f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2])) / (2 * e),
        (f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2])) / (2 * e),
        (f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)) / (2 * e),
      ];
      const gl = Math.hypot(g[0], g[1], g[2]);
      if (gl < 1e-6) break;
      const s = G.clamp(-v / gl, -maxStep, maxStep);
      p = [p[0] + (g[0] / gl) * s, p[1] + (g[1] / gl) * s, p[2] + (g[2] / gl) * s];
    }
    return p;
  }

  // O 型结构网格：中心方块 + 四周四块，层半径沿外形轮廓变化。
  // 所有边界节点天然落在光滑曲面上，没有阶梯、锯齿和退化单元。
  function genBody(def) {
    const d = def.dims, cs = def.cell;
    let H, plan;
    if (def.shape === 'dome') { H = d.H; plan = (th, y) => d.R0 + (d.R1 - d.R0) * (y / H); }
    else if (def.shape === 'cube') {
      H = 2 * d.hy; const rc = Math.min(d.corner !== undefined ? d.corner : d.round, 0.45 * Math.min(d.hx, d.hz));
      const ax = d.hx - rc, az = d.hz - rc;
      plan = (th) => {
        const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
        const t1 = c > 1e-9 ? d.hx / c : Infinity, t2 = s > 1e-9 ? d.hz / s : Infinity;
        if (t1 * s <= az) return t1;
        if (t2 * c <= ax) return t2;
        const B = c * ax + s * az, C = ax * ax + az * az - rc * rc;
        return B + Math.sqrt(Math.max(B * B - C, 0));
      };
    } else if (def.shape === 'flower') { H = d.H; plan = (th) => d.R0 * (1 + d.amp * Math.cos(d.n * th)); }
    else { H = d.H; plan = () => d.R; }
    const r = Math.min(d.round, 0.45 * H);
    const scale = (y) => { const q = y - (H - r); return q <= 0 ? 1 : 1 - (r - Math.sqrt(Math.max(r * r - q * q, 0))) / plan(0, H - r); };
    const Rmin = (y) => { let mn = Infinity; for (let q = 0; q < 90; q++) mn = Math.min(mn, plan(q / 90 * 2 * Math.PI, y)); return mn * scale(y); };
    const K0 = Math.max(2, Math.round((H - r) / cs));
    const m = Math.max(2, Math.round(0.9 * Rmin(0) / cs));
    const nr = Math.max(2, Math.round(0.55 * Rmin(0) / cs));
    const M = m + nr;
    const ys = [];
    for (let k = 0; k <= K0; k++) ys.push((H - r) * k / K0);
    const ml = Math.max(2, Math.round(0.9 * r / cs));
    for (let j = 1; j <= ml; j++) ys.push(H - r + r * Math.sin((j / ml) * Math.PI / 2));
    const K = ys.length - 1;
    const nodePos = (I, J, y) => {
      const a = 0.45 * Rmin(y);
      if (Math.abs(I) <= m && Math.abs(J) <= m) return [I / m * a, y, J / m * a];
      const s = (Math.max(Math.abs(I), Math.abs(J)) - m) / nr;
      let ix, iz, th;
      if (Math.abs(I) > m) { const t = J / m; ix = Math.sign(I) * a; iz = t * a; th = I > 0 ? (Math.PI / 4) * t : Math.PI - (Math.PI / 4) * t; }
      else { const t = I / m; ix = t * a; iz = Math.sign(J) * a; th = J > 0 ? Math.PI / 2 - (Math.PI / 4) * t : -Math.PI / 2 + (Math.PI / 4) * t; }
      const R = plan(th, y) * scale(y);
      return [ix + (R * Math.cos(th) - ix) * s, y, iz + (R * Math.sin(th) - iz) * s];
    };
    const W = 2 * M + 1;
    const ids = new Int32Array(W * W).fill(-1);
    const pos = [];
    let layerCount = 0;
    for (let k = 0; k <= K; k++) {
      let loc = 0;
      const key = (I, J) => (I + M) + W * (J + M);
      for (let J = -M; J <= M; J++) for (let I = -M; I <= M; I++) {
        if (Math.abs(I) > m && Math.abs(J) >= m) continue;
        ids[key(I, J)] = loc++;
        pos.push(nodePos(I, J, ys[k]));
      }
      // 四条对角射线是相邻两块共用的边：左右块的边缘节点与上下块的边缘节点是同一个点
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let q = 1; q <= nr; q++) ids[key(sx * (m + q), sz * m)] = ids[key(sx * m, sz * (m + q))];
      layerCount = loc;
    }
    const nid = (I, J, k) => ids[(I + M) + W * (J + M)] + k * layerCount;
    const tets = [];
    for (let k = 0; k < K; k++) for (let J = -M; J < M; J++) for (let I = -M; I < M; I++) {
      if (!(Math.abs(I + 0.5) < m || Math.abs(J + 0.5) < m)) continue;
      const par = (I + J + k) & 1;
      const c = (q) => nid(I + (q & 1), J + ((q >> 1) & 1), k + ((q >> 2) & 1));
      for (let s = 0; s < 4; s++) tets.push({ v: CORNER_TETS[par][s].map(c), color: par * 4 + s });
      tets.push({ v: CENTRAL[par].map(c), color: 8 + (I & 1) + 2 * (J & 1) + 4 * (k & 1) });
    }
    return { pos, tets, H, per: layerCount, K };
  }

  const BODY_DEFS = [
    // round = 顶部圆角半径；corner = 方块竖棱圆角半径。圆角取得小一些，网格里就不会出现又薄又长的单元
    { name: '布丁', shape: 'dome', dims: { R0: 0.086, R1: 0.070, H: 0.096, round: 0.014 }, pos: [0, 0, 0], E: 26000, tough: 0.42, color: [0.98, 0.13, 0.22], cell: 0.0068, density: 24 },
    { name: '方块', shape: 'cube', dims: { hx: 0.062, hy: 0.056, hz: 0.062, round: 0.012, corner: 0.010 }, pos: [-0.275, 0, 0.055], E: 70000, tough: 0.85, color: [0.30, 0.86, 0.22], cell: 0.0068, density: 22 },
    { name: '花朵', shape: 'flower', dims: { R0: 0.068, H: 0.072, amp: 0.15, n: 5, round: 0.014 }, pos: [0.27, 0, 0.075], E: 42000, tough: 0.6, color: [1.0, 0.58, 0.06], cell: 0.0068, density: 22 },
    { name: '高塔', shape: 'tower', dims: { R: 0.043, H: 0.152, round: 0.012 }, pos: [0.035, 0, -0.275], E: 32000, tough: 0.5, color: [0.22, 0.48, 1.0], cell: 0.0068, density: 24 },
  ];
  const CORNER_TETS = [
    [[1, 0, 3, 5], [2, 0, 3, 6], [4, 0, 5, 6], [7, 3, 5, 6]], // p=0
    [[0, 1, 2, 4], [3, 1, 2, 7], [5, 1, 4, 7], [6, 2, 4, 7]], // p=1
  ];
  const CENTRAL = [[0, 3, 5, 6], [1, 2, 4, 7]];

  function matFromE(E, tough) {
    const nu = 0.43;
    const mu = E / (2 * (1 + nu)), lam = (E * nu) / ((1 + nu) * (1 - 2 * nu));
    return [lam * 2.2, mu, 1.10 + 1.25 * tough, 1.06 + 0.7 * tough];
  }

  // ---------------------------------------------------------------- WGSL
  const WGSL = /* wgsl */`
struct Node { pos: vec4f, prev: vec4f, vel: vec4f, nrm: vec4f };
struct Tet { idx: vec4u, mat: vec4f, r1: vec4f, r2: vec4f, r3: vec4f, info: vec4u };
struct Ball {
  pos: vec4f, vel: vec4f, quat: vec4f, omega: vec4f, prevPos: vec4f, prevQuat: vec4f,
  mat: vec4f, color: vec4f, force: vec4f, extra: vec4f,
};
struct Comp { bmin: vec4f, bmax: vec4f, info: vec4u, info2: vec4u };
struct JParams {
  a: vec4f, // dt, gravity, damping, floorY
  b: vec4f, // floorMu, ballMu, contactDist, ballMargin
  c: vec4u, // nodeCount, tetCount, ballCount, compCount
  d: vec4f, // ballRest, floorRest, maxDepenVel, airDrag
  e: vec4f, // candMargin, contactRelax, rollResist, frameFirst
  f: vec4f, // stageRadius, pad
};
@group(0) @binding(0) var<uniform> P: JParams;
@group(0) @binding(1) var<storage, read_write> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> tets: array<Tet>;
@group(0) @binding(3) var<storage, read_write> probe: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> comps: array<Comp>;
@group(0) @binding(5) var<storage, read> surfIdx: array<u32>;
@group(0) @binding(6) var<storage, read> surfAdj: array<u32>;
@group(0) @binding(7) var<storage, read_write> jcCount: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> jcList: array<u32>;
@group(0) @binding(9) var<storage, read_write> balls: array<Ball>;
@group(0) @binding(10) var<storage, read_write> events: array<atomic<u32>>;
@group(0) @binding(11) var<storage, read_write> bcCount: array<atomic<u32>>;
@group(0) @binding(12) var<storage, read_write> bcList: array<u32>;
@group(1) @binding(0) var<uniform> C: vec4u;

fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn emitEvent(kind: u32, ball: u32, mag: f32) {
  let m = u32(clamp(mag, 0.0, 15.9) * 256.0);
  let k = atomicAdd(&events[0], 1u);
  if (k < 31u) { atomicStore(&events[k + 1u], (kind << 28u) | (ball << 20u) | m); }
}

@compute @workgroup_size(64)
fn integrate(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  var n = nodes[i];
  if (n.pos.w <= 0.0) { return; }
  var v = n.vel.xyz;
  v.y -= P.a.y * P.a.x;
  v *= max(0.0, 1.0 - P.a.z * P.a.x);
  n.prev = vec4f(n.pos.xyz, n.prev.w);
  n.pos = vec4f(n.pos.xyz + v * P.a.x, n.pos.w);
  n.vel = vec4f(v, 0.0);
  nodes[i] = n;
}

@compute @workgroup_size(64)
fn tetSolve(@builtin(global_invocation_id) gid: vec3u) {
  let t = C.x + gid.x;
  if (t >= C.y) { return; }
  let T = tets[t];
  let i0 = T.idx.x; let i1 = T.idx.y; let i2 = T.idx.z; let i3 = T.idx.w;
  let w0 = nodes[i0].pos.w; let w1 = nodes[i1].pos.w; let w2 = nodes[i2].pos.w; let w3 = nodes[i3].pos.w;
  if (w0 + w1 + w2 + w3 <= 0.0) { return; }
  let p0 = nodes[i0].pos.xyz; let p1 = nodes[i1].pos.xyz; let p2 = nodes[i2].pos.xyz; let p3 = nodes[i3].pos.xyz;
  let d1 = p1 - p0; let d2 = p2 - p0; let d3 = p3 - p0;
  let r1 = T.r1.xyz; let r2 = T.r2.xyz; let r3 = T.r3.xyz;
  let F = mat3x3f(d1 * r1.x + d2 * r2.x + d3 * r3.x, d1 * r1.y + d2 * r2.y + d3 * r3.y, d1 * r1.z + d2 * r2.z + d3 * r3.z);
  let V0 = T.r1.w; let lam = T.mat.x; let mu = T.mat.y;
  let idt2 = 1.0 / (P.a.x * P.a.x);
  let fro = sqrt(dot(F[0], F[0]) + dot(F[1], F[1]) + dot(F[2], F[2]));
  // 偏量约束：Green-Lagrange 应变 E = (F^T F - I)/2，能量 mu*|E|^2（静止态零应力，小应变下等同于 neo-Hookean）
  let FtF = transpose(F) * F;
  let E = mat3x3f((FtF[0] - vec3f(1.0, 0.0, 0.0)) * 0.5, (FtF[1] - vec3f(0.0, 1.0, 0.0)) * 0.5, (FtF[2] - vec3f(0.0, 0.0, 1.0)) * 0.5);
  let c2 = dot(E[0], E[0]) + dot(E[1], E[1]) + dot(E[2], E[2]);
  if (c2 > 1e-14) {
    let GE = F * E;
    let g1 = GE * r1; let g2 = GE * r2; let g3 = GE * r3; let g0 = -(g1 + g2 + g3);
    let WE = w0 * dot(g0, g0) + w1 * dot(g1, g1) + w2 * dot(g2, g2) + w3 * dot(g3, g3);
    let alphaE = idt2 / (2.0 * mu * V0);
    let dl = -c2 / (WE + alphaE * c2);
    nodes[i0].pos = vec4f(p0 + g0 * (w0 * dl), w0);
    nodes[i1].pos = vec4f(p1 + g1 * (w1 * dl), w1);
    nodes[i2].pos = vec4f(p2 + g2 * (w2 * dl), w2);
    nodes[i3].pos = vec4f(p3 + g3 * (w3 * dl), w3);
  }
  // 体积约束 C_H = det(F) - 1
  let c0 = cross(F[1], F[2]); let c1 = cross(F[2], F[0]); let c2v = cross(F[0], F[1]);
  let J = dot(F[0], c0);
  let MH = mat3x3f(c0, c1, c2v);
  let h1 = MH * r1; let h2 = MH * r2; let h3 = MH * r3; let h0 = -(h1 + h2 + h3);
  let wsH = w0 * dot(h0, h0) + w1 * dot(h1, h1) + w2 * dot(h2, h2) + w3 * dot(h3, h3);
  let alphaH = idt2 / (lam * V0);
  let dlH = -(J - 1.0) / (wsH + alphaH);
  nodes[i0].pos = vec4f(nodes[i0].pos.xyz + h0 * (w0 * dlH), w0);
  nodes[i1].pos = vec4f(nodes[i1].pos.xyz + h1 * (w1 * dlH), w1);
  nodes[i2].pos = vec4f(nodes[i2].pos.xyz + h2 * (w2 * dlH), w2);
  nodes[i3].pos = vec4f(nodes[i3].pos.xyz + h3 * (w3 * dlH), w3);
  // 反演保护：体积比被压到 0.3 以下时做一次无柔度投影（果冻近似不可压，元素不应被压扁或翻转）
  if (J < 0.3 && wsH > 1e-9) {
    let dlI = -(J - 0.3) / wsH * 0.7;
    nodes[i0].pos = vec4f(nodes[i0].pos.xyz + h0 * (w0 * dlI), w0);
    nodes[i1].pos = vec4f(nodes[i1].pos.xyz + h1 * (w1 * dlI), w1);
    nodes[i2].pos = vec4f(nodes[i2].pos.xyz + h2 * (w2 * dlI), w2);
    nodes[i3].pos = vec4f(nodes[i3].pos.xyz + h3 * (w3 * dlI), w3);
  }
}

// 断裂判据（每帧末、在收敛后的状态上评估，避免 Gauss–Seidel 中间态的瞬时假峰）
@compute @workgroup_size(64)
fn fractureProbe(@builtin(global_invocation_id) gid: vec3u) {
  let t = C.x + gid.x;
  if (t >= C.y) { return; }
  let T = tets[t];
  let i0 = T.idx.x; let i1 = T.idx.y; let i2 = T.idx.z; let i3 = T.idx.w;
  let w0 = nodes[i0].pos.w; let w1 = nodes[i1].pos.w; let w2 = nodes[i2].pos.w; let w3 = nodes[i3].pos.w;
  if (w0 + w1 + w2 + w3 <= 0.0 || T.r1.w < 1.2e-8) { return; }
  let d1 = nodes[i1].pos.xyz - nodes[i0].pos.xyz; let d2 = nodes[i2].pos.xyz - nodes[i0].pos.xyz; let d3 = nodes[i3].pos.xyz - nodes[i0].pos.xyz;
  let r1 = T.r1.xyz; let r2 = T.r2.xyz; let r3 = T.r3.xyz;
  let F = mat3x3f(d1 * r1.x + d2 * r2.x + d3 * r3.x, d1 * r1.y + d2 * r2.y + d3 * r3.y, d1 * r1.z + d2 * r2.z + d3 * r3.z);
  let fro = sqrt(dot(F[0], F[0]) + dot(F[1], F[1]) + dot(F[2], F[2]));
  let J = dot(F[0], cross(F[1], F[2]));
  // 均方根伸长与体积膨胀
  let c = max(fro * 0.57735027 / T.mat.z, J / T.mat.w);
  let key = u32(clamp(c, 0.0, 15.99) * 1024.0) * 262144u + t;
  atomicMax(&probe[0], key);
}

@compute @workgroup_size(64)
fn floorContact(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  var n = nodes[i];
  if (n.pos.w <= 0.0) { return; }
  if (n.pos.y < P.a.w) {
    let pen = P.a.w - n.pos.y;
    n.pos.y = P.a.w;
    var d = n.pos.xyz - n.prev.xyz; d.y = 0.0;
    let l = length(d);
    if (l > 1e-10) { n.pos = vec4f(n.pos.xyz - d * min(1.0, P.b.x * pen / l), n.pos.w); }
  }
  nodes[i] = n;
}

@compute @workgroup_size(64)
fn jellyContact(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  let cnt = min(atomicLoad(&jcCount[i]), 16u);
  if (cnt == 0u) { nodes[i].nrm = vec4f(0.0); return; }
  var n = nodes[i];
  var push = vec3f(0.0); var nsum = vec3f(0.0);
  for (var k = 0u; k < cnt; k++) {
    let j = jcList[i * 16u + k];
    let d = n.pos.xyz - nodes[j].pos.xyz; let l = length(d);
    let cd = min(P.b.z, 0.012 * min(fract(n.prev.w), fract(nodes[j].prev.w)));
    if (l < cd && l > 1e-7) { let nrm = d / l; let pen = cd - l; push += nrm * pen; nsum += nrm * pen; }
  }
  n.pos = vec4f(n.pos.xyz + push * P.e.y, n.pos.w);
  n.nrm = vec4f(nsum, 0.0);
  nodes[i] = n;
}

@compute @workgroup_size(64)
fn velUpdate(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  var n = nodes[i];
  if (n.pos.w <= 0.0) { return; }
  var x = n.pos.xyz;
  var v = (x - n.prev.xyz) / P.a.x;
  let nl = length(n.nrm.xyz);
  if (nl > 0.0) {
    let nn = n.nrm.xyz / nl; let vn = dot(v, nn);
    if (vn > P.d.z) { x -= nn * (vn - P.d.z) * P.a.x; v = (x - n.prev.xyz) / P.a.x; }
  }
  n.pos = vec4f(x, n.pos.w); n.vel = vec4f(v, 0.0);
  nodes[i] = n;
}

@compute @workgroup_size(64)
fn compAABB(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x; if (c >= P.c.w) { return; }
  let ci = comps[c].info;
  var mn = vec3f(1e9); var mx = vec3f(-1e9);
  for (var i = ci.x; i < ci.x + ci.y; i++) { let p = nodes[i].pos.xyz; mn = min(mn, p); mx = max(mx, p); }
  comps[c].bmin = vec4f(mn - 0.012, 0.0); comps[c].bmax = vec4f(mx + 0.012, 0.0);
}

@compute @workgroup_size(64)
fn normals(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  var n = vec3f(0.0);
  let base = i * 16u;
  for (var k = 0u; k < 16u; k++) {
    let t = surfAdj[base + k]; if (t == 0u) { break; }
    let ti = (t - 1u) * 3u;
    let p0 = nodes[surfIdx[ti]].pos.xyz; let p1 = nodes[surfIdx[ti + 1u]].pos.xyz; let p2 = nodes[surfIdx[ti + 2u]].pos.xyz;
    n += cross(p1 - p0, p2 - p0);
  }
  let l = length(n);
  nodes[i].nrm = vec4f(select(vec3f(0.0, 1.0, 0.0), n / l, l > 1e-14), 0.0);
}

@compute @workgroup_size(64)
fn buildJellyCand(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  let ci = u32(nodes[i].prev.w + 0.5); if (ci == 0u) { return; }
  atomicStore(&jcCount[i], 0u);
  let p = nodes[i].pos.xyz;
  let rr = P.b.z + P.e.x;
  for (var c = 0u; c < P.c.w; c++) {
    if (c + 1u == ci) { continue; }
    let C = comps[c];
    if (any(p < C.bmin.xyz) || any(p > C.bmax.xyz)) { continue; }
    for (var j = C.info.z; j < C.info.z + C.info.w; j++) {
      let d = p - nodes[j].pos.xyz;
      if (dot(d, d) < rr * rr) { let k = atomicAdd(&jcCount[i], 1u); if (k < 16u) { jcList[i * 16u + k] = j; } }
    }
  }
}

@compute @workgroup_size(1)
fn clearCand(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x != 0u) { return; }
  for (var b = 0u; b < 12u; b++) { atomicStore(&bcCount[b], 0u); }
}

@compute @workgroup_size(64)
fn buildBallCand(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= P.c.x) { return; }
  let np = nodes[i].pos.xyz;
  for (var b = 0u; b < P.c.z; b++) {
    let B = balls[b]; if (B.vel.w <= 0.0) { continue; }
    let R = B.pos.w + P.b.w + P.e.x;
    let d = np - B.pos.xyz;
    if (dot(d, d) < R * R) { let k = atomicAdd(&bcCount[b], 1u); if (k < 2048u) { bcList[b * 2048u + k] = i; } }
  }
}

@compute @workgroup_size(1)
fn ballStep(@builtin(workgroup_id) wid: vec3u) {
  let bi = wid.x; if (bi >= P.c.z) { return; }
  var B = balls[bi];
  if (B.vel.w <= 0.0) { return; }
  let dt = P.a.x;
  let R = B.pos.w; let im = B.vel.w; let ii = B.omega.w;
  var x = B.pos.xyz; var v = B.vel.xyz; var q = B.quat; var w = B.omega.xyz;
  let x0 = x; let q0 = q;
  if (P.e.w > 0.5) { B.force = vec4f(0.0); }
  v.y -= P.a.y * dt;
  v *= max(0.0, 1.0 - P.d.w * dt);
  // 台面：速度级冲量（含恢复与库仑摩擦）
  let fy = P.a.w + R;
  var onFloor = false;
  if (x.y < fy + 0.004 && v.y < 0.0) {
    let jn = -(1.0 + P.d.y) * v.y;
    v.y = -P.d.y * v.y;
    let r = vec3f(0.0, -R, 0.0);
    let u = v + cross(w, r); let ut = vec3f(u.x, 0.0, u.z); let lt = length(ut);
    if (lt > 1e-7) { let jt = min(lt / 3.5, P.b.x * jn); let J = -ut / lt * jt; v += J; w += cross(r, J) * (im / ii); }
    emitEvent(2u, bi, jn * 0.4);
    onFloor = true;
  }
  // 其他球（只处理编号更小的，保证每对只算一次）
  for (var j = 0u; j < bi; j++) {
    var O = balls[j]; if (O.vel.w <= 0.0) { continue; }
    var ox = O.pos.xyz; var ov = O.vel.xyz; var ow = O.omega.xyz;
    let d = ox - x; let l = length(d); let rs = R + O.pos.w;
    if (l < rs + 0.004) {
      let n = d / max(l, 1e-6);
      let im2 = O.vel.w; let ii2 = O.omega.w; let R2 = O.pos.w;
      let rv = v - ov; let vn = dot(rv, n);
      if (vn > 0.0) {
        let jn = (1.0 + P.d.x) * vn / (im + im2);
        v -= n * (jn * im); ov += n * (jn * im2);
        let r1 = n * R; let r2 = -n * R2;
        let u = rv + cross(w, r1) - cross(ow, r2);
        let ut = u - n * dot(u, n); let lt = length(ut);
        if (lt > 1e-7) {
          let kt = im + im2 + R * R * ii + R2 * R2 * ii2;
          let jt = min(lt / kt, P.b.x * jn);
          let J = -ut / lt * jt;
          v += J * im; w += cross(r1, J) * ii;
          ov -= J * im2; ow -= cross(r2, J) * ii2;
        }
        emitEvent(3u, bi, jn * 0.1);
      }
      let pen = rs - l;
      if (pen > 0.0) { let s = pen / (im + im2); x -= n * (s * im); ox += n * (s * im2); }
      O.pos = vec4f(ox, R2); O.vel = vec4f(ov, im2); O.omega = vec4f(ow, ii2);
      balls[j] = O;
    }
  }
  x = x + v * dt;
  q = normalize(q + 0.5 * dt * qmul(vec4f(w, 0.0), q));
  if (x.y < fy) { x.y = fy; onFloor = true; }
  let rad = length(x.xz);
  if (rad > P.f.x) { let k = P.f.x / rad; x = vec3f(x.x * k, x.y, x.z * k); }
  var xp = x; var qp = q;
  // 与果冻节点的接触（XPBD 位置约束 + 摩擦）
  var force = 0.0;
  let cnt = min(atomicLoad(&bcCount[bi]), 2048u);
  let rc = R + P.b.w;
  for (var k = 0u; k < cnt; k++) {
    let ni = bcList[bi * 2048u + k];
    var N = nodes[ni];
    if (N.pos.w <= 0.0) { continue; }
    let d = N.pos.xyz - xp; let dist = length(d);
    if (dist < rc) {
      let nrm = d / max(dist, 1e-7);
      let pen = rc - dist;
      let wn = N.pos.w;
      let corr = pen / (wn + im);
      var npos = N.pos.xyz + nrm * (corr * wn);
      xp -= nrm * (corr * im);
      let rel = (npos - N.prev.xyz) - (xp - x0);
      let relT = rel - nrm * dot(rel, nrm);
      let lt = length(relT);
      if (lt > 1e-9) {
        let f = min(1.0, P.b.y * corr / lt);
        let share = (im * 3.5) / (im * 3.5 + wn);
        let dT = -relT * f;
        npos += dT * (1.0 - share);
        xp += dT * share;
        let dth = cross(nrm, dT) * (2.5 / R) * share;
        qp = normalize(qp + 0.5 * qmul(vec4f(dth, 0.0), qp));
      }
      N.pos = vec4f(npos, wn);
      nodes[ni] = N;
      force += corr / (dt * dt);
    }
  }
  v = (xp - x0) / dt;
  let dq = qmul(qp, vec4f(-q0.xyz, q0.w));
  w = 2.0 * dq.xyz / dt * select(-1.0, 1.0, dq.w >= 0.0);
  w *= max(0.0, 1.0 - P.e.z * dt);
  if (onFloor) { v = vec3f(v.x * max(0.0, 1.0 - 0.35 * dt), v.y, v.z * max(0.0, 1.0 - 0.35 * dt)); }
  B.pos = vec4f(xp, R); B.vel = vec4f(v, im); B.quat = qp; B.omega = vec4f(w, ii);
  B.prevPos = vec4f(x0, R); B.prevQuat = q0;
  B.force = vec4f(max(B.force.x, force), 0.0, 0.0, 0.0);
  balls[bi] = B;
}
`;

  // ---------------------------------------------------------------- sim
  class JellySim {
    constructor() {
      this.bodies = [];
      this.balls = [];
      this.nodeCount = 0; this.tetCount = 0; this.compCount = 0;
      this.simTime = 0;
      this.cracks = [];           // 每个 body 已有的裂纹面
      this.lastCrackTime = -1;
      this.maxCrackC = 0;         // 观测到的最大断裂判据值（调试/界面用）
      this.events = [];
      this.peakForce = 0;
      this.fractureLog = [];
      this.damping = 2.2;
      this.extraDamping = 0;
      this.fractureEnabled = true;
      this.contactDist = 0.0024;
      this.ballMargin = 0.0026;
    }

    async init() {
      const d = G.device;
      const mod = await G.shader(WGSL, 'jellySim');
      this.mod = mod;
      const layA = G.layout(['uniform', 'storage', 'ro', 'storage', 'storage', 'ro', 'ro', 'storage', 'storage']);
      const layB = G.layout([{ b: 0, t: 'uniform' }, { b: 1, t: 'storage' }, { b: 9, t: 'storage' }, { b: 10, t: 'storage' }, { b: 11, t: 'storage' }, { b: 12, t: 'storage' }]);
      this.layA = layA; this.layB = layB;
      this.p = {};
      for (const e of ['integrate', 'floorContact', 'jellyContact', 'velUpdate', 'compAABB', 'normals', 'buildJellyCand']) this.p[e] = G.compute(layA, mod, e);
      for (const e of ['clearCand', 'buildBallCand', 'ballStep']) this.p[e] = G.compute(layB, mod, e);
      this.colorLay = G.layout([{ b: 0, t: 'uniformDyn', size: 16 }]);
      const plA = G.pipelineLayout([layA, this.colorLay]);
      this.p.tetSolve = d.createComputePipeline({ layout: plA, compute: { module: mod, entryPoint: 'tetSolve' } });
      this.p.fractureProbe = d.createComputePipeline({ layout: plA, compute: { module: mod, entryPoint: 'fractureProbe' } });
      this.params = G.uniformBuf(96, 'jparams');
      this.params1 = G.uniformBuf(96, 'jparams1');
      this.colorBuf = G.uniformBuf(16 * 256, 'jcolors');
      // buffers
      this.bNodes = G.buffer(NODE_CAP * NF * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'jnodes');
      this.bTets = G.buffer(TET_CAP * TF * 4, G.U.STORAGE | G.U.COPY_DST, 'jtets');
      this.bProbe = G.buffer(16, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'jprobe');
      this.bComps = G.buffer(512 * 64, G.U.STORAGE | G.U.COPY_DST, 'jcomps');
      this.bSurfIdx = G.buffer(SURF_CAP * 3 * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC | G.U.INDEX, 'jsurf');
      this.bSurfAdj = G.buffer(NODE_CAP * ADJ * 4, G.U.STORAGE | G.U.COPY_DST, 'jadj');
      this.bBalls = G.buffer(MAX_BALLS * BF * 4, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'jballs');
      this.bEvents = G.buffer(128, G.U.STORAGE | G.U.COPY_DST | G.U.COPY_SRC, 'jevents');
      this.bBcCount = G.buffer(MAX_BALLS * 4, G.U.STORAGE | G.U.COPY_DST, 'jbcc');
      this.bBcList = G.buffer(MAX_BALLS * BCMAX * 4, G.U.STORAGE | G.U.COPY_DST, 'jbcl');
      this.bJcCount = G.buffer(NODE_CAP * 4, G.U.STORAGE | G.U.COPY_DST, 'jjcc');
      this.bJcList = G.buffer(NODE_CAP * JCMAX * 4, G.U.STORAGE | G.U.COPY_DST, 'jjcl');
      this.stage = G.buffer(256 + MAX_BALLS * BF * 4, G.U.MAP_READ | G.U.COPY_DST, 'jstage');
      this.nodeStage = G.buffer(NODE_CAP * NF * 4, G.U.MAP_READ | G.U.COPY_DST, 'jnstage');
      const mkA = (prm) => G.bindGroup(layA, [prm, this.bNodes, this.bTets, this.bProbe, this.bComps, this.bSurfIdx, this.bSurfAdj, this.bJcCount, this.bJcList]);
      const mkB = (prm) => G.bindGroup(layB, [prm, this.bNodes, this.bBalls, this.bEvents, this.bBcCount, this.bBcList]);
      this.bgA = mkA(this.params); this.bgA1 = mkA(this.params1);
      this.bgB = mkB(this.params); this.bgB1 = mkB(this.params1);
      this.bgColor = G.bindGroup(this.colorLay, [this.colorBuf]);
      this.pd = new Float32Array(24); this.pu = new Uint32Array(this.pd.buffer);
    }

    // ------------------------------------------------------------ 构建
    build(bodyDefs) {
      this.bodies = [];
      const nodes = [];   // 16 floats per node
      const tets = [];    // 24 words per tet
      const rest = [];    // rest positions (3 per node)
      for (let bi = 0; bi < bodyDefs.length; bi++) {
        const def = bodyDefs[bi];
        const cs = def.cell;
        const gen = genBody(def);
        const pos = gen.pos;
        const tetList = gen.tets;
        const base = nodes.length / NF;
        const mat = matFromE(def.E, def.tough);
        const body = { def, index: bi, nodeStart: base, nodeCount: pos.length, tetStart: tets.length / TF, tetCount: tetList.length, cs, mat, color: def.color, name: def.name, top: 0, center: [def.pos[0], 0, def.pos[2]], fragments: 1 };
        for (const p of pos) {
          const y = Math.max(0, p[1]);
          body.top = Math.max(body.top, y);
          nodes.push(def.pos[0] + p[0], y + def.pos[1], def.pos[2] + p[2], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
          rest.push(def.pos[0] + p[0], y + def.pos[1], def.pos[2] + p[2]);
        }
        for (const t of tetList) {
          let [a, b, c, d] = t.v.map((i) => base + i);
          let p = [a, b, c, d].map((i) => [nodes[i * NF], nodes[i * NF + 1], nodes[i * NF + 2]]);
          if (tetVol(p[0], p[1], p[2], p[3]) < 0) { const tmp = b; b = c; c = tmp; p = [a, b, c, d].map((i) => [nodes[i * NF], nodes[i * NF + 1], nodes[i * NF + 2]]); }
          const R = restRows(p[0], p[1], p[2], p[3]);
          const o = tets.length;
          for (let q = 0; q < TF; q++) tets.push(0);
          tets[o] = a; tets[o + 1] = b; tets[o + 2] = c; tets[o + 3] = d;
          tets[o + 4] = mat[0]; tets[o + 5] = mat[1]; tets[o + 6] = mat[2]; tets[o + 7] = mat[3];
          tets[o + 8] = R.r1[0]; tets[o + 9] = R.r1[1]; tets[o + 10] = R.r1[2]; tets[o + 11] = R.V;
          tets[o + 12] = R.r2[0]; tets[o + 13] = R.r2[1]; tets[o + 14] = R.r2[2]; tets[o + 15] = 0;
          tets[o + 16] = R.r3[0]; tets[o + 17] = R.r3[1]; tets[o + 18] = R.r3[2]; tets[o + 19] = 0;
          tets[o + 20] = bi; tets[o + 21] = 1; tets[o + 22] = t.color; tets[o + 23] = 0;
        }
        this.bodies.push(body);
      }
      // 按颜色排序
      const nt = tets.length / TF;
      const order = new Uint32Array(nt);
      for (let i = 0; i < nt; i++) order[i] = i;
      const colOf = (i) => tets[i * TF + 22];
      order.sort((a, b) => colOf(a) - colOf(b));
      const tbuf = new ArrayBuffer(nt * TF * 4), tf = new Float32Array(tbuf), tu32 = new Uint32Array(tbuf);
      for (let i = 0; i < nt; i++) {
        const s = order[i] * TF, d = i * TF;
        for (let q = 0; q < 4; q++) tu32[d + q] = tets[s + q];
        for (let q = 4; q < TF; q++) tf[d + q] = tets[s + q];
      }
      this.master = { nodes: new Float32Array(nodes), tets: tf };
      this.rest = new Float32Array(rest);
      this.cracks = bodyDefs.map(() => []);
      this.lastCrackTime = -1;
      this.simTime = 0;
      this.fractureLog = [];
      this.maxCrackC = 0;
      this.rebuildTopology();
      this.resetBalls();
    }

    resetBalls() {
      this.balls = [];
      const data = new Float32Array(MAX_BALLS * BF);
      G.write(this.bBalls, data);
      this.ballData = data;
    }

    spawnBall(o) {
      let slot = this.balls.findIndex((b) => !b.active);
      if (slot < 0) { if (this.balls.length >= MAX_BALLS) return -1; slot = this.balls.length; this.balls.push({}); }
      const kind = o.kind === 'stone' ? 1 : 0;
      const rho = kind === 1 ? 2700 : 7800;
      const R = o.radius !== undefined ? o.radius : Math.cbrt((3 * o.mass) / (4 * Math.PI * rho));
      const b = { active: true, slot, mass: o.mass, radius: R, kind, pos: o.pos.slice(), vel: (o.vel || [0, 0, 0]).slice(), angVel: (o.angVel || [0, 0, 0]).slice(), quat: [0, 0, 0, 1], color: o.color || [0.93, 0.93, 0.95] };
      this.balls[slot] = b;
      this.writeBall(b);
      return slot;
    }
    writeBall(b) {
      const d = new Float32Array(BF);
      d[0] = b.pos[0]; d[1] = b.pos[1]; d[2] = b.pos[2]; d[3] = b.radius;
      d[4] = b.vel[0]; d[5] = b.vel[1]; d[6] = b.vel[2]; d[7] = 1 / b.mass;
      d[11] = 1;
      d[12] = b.angVel[0]; d[13] = b.angVel[1]; d[14] = b.angVel[2]; d[15] = 1 / (0.4 * b.mass * b.radius * b.radius);
      d[24] = b.kind; d[28] = b.color[0]; d[29] = b.color[1]; d[30] = b.color[2]; d[31] = 1;
      G.write(this.bBalls, d, b.slot * BF * 4);
    }

    // ------------------------------------------------------------ 拓扑重建（表面网格、连通分量、质量）
    rebuildTopology() {
      const { nodes, tets } = this.master;
      const N = nodes.length / NF, nt = tets.length / TF;
      const tu = new Uint32Array(tets.buffer, tets.byteOffset, tets.length);
      const mass = new Float32Array(N);
      // 质量下限：避免只挂着一两个四面体的角点过轻而失稳
      let msum = 0;
      for (let t = 0; t < nt; t++) msum += tets[t * TF + 11] * RHO;
      const mfloor = 0.3 * (msum / Math.max(1, N));
      const parent = new Int32Array(N);
      for (let i = 0; i < N; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      // 每个节点周围最短的棱长：自碰撞距离不能超过它的一半，否则薄/小的单元会被接触力撑鼓
      const size = new Float32Array(N).fill(1);
      const edge = (p, q) => {
        const dx = nodes[p * NF] - nodes[q * NF], dy = nodes[p * NF + 1] - nodes[q * NF + 1], dz = nodes[p * NF + 2] - nodes[q * NF + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < size[p]) size[p] = l;
        if (l < size[q]) size[q] = l;
      };
      for (let t = 0; t < nt; t++) {
        const o = t * TF;
        const V = tets[o + 11] * RHO * 0.25;
        const a = tu[o], b = tu[o + 1], c = tu[o + 2], d = tu[o + 3];
        mass[a] += V; mass[b] += V; mass[c] += V; mass[d] += V;
        edge(a, b); edge(a, c); edge(a, d); edge(b, c); edge(b, d); edge(c, d);
        const ra = find(a), rb = find(b), rc = find(c), rd = find(d);
        parent[rb] = ra; parent[rc] = ra; parent[rd] = ra;
      }
      for (let i = 0; i < N; i++) if (mass[i] > 0 && mass[i] < mfloor) mass[i] = mfloor;
      // 表面三角形
      const faces = new Map();
      const fkey = (a, b, c) => { let x = a, y = b, z = c; if (x > y) { const t = x; x = y; y = t; } if (y > z) { const t = y; y = z; z = t; } if (x > y) { const t = x; x = y; y = t; } return (x * 131071 + y) * 131071 + z; };
      const addFace = (a, b, c, opp) => {
        const k = fkey(a, b, c);
        const e = faces.get(k);
        if (e) e.count++;
        else faces.set(k, { a, b, c, opp, count: 1, body: 0 });
      };
      for (let t = 0; t < nt; t++) {
        const o = t * TF;
        const v = [tu[o], tu[o + 1], tu[o + 2], tu[o + 3]];
        const body = tets[o + 20];
        addFace(v[1], v[2], v[3], v[0]); addFace(v[0], v[2], v[3], v[1]); addFace(v[0], v[1], v[3], v[2]); addFace(v[0], v[1], v[2], v[3]);
        faces.get(fkey(v[1], v[2], v[3])).body = body; faces.get(fkey(v[0], v[2], v[3])).body = body;
        faces.get(fkey(v[0], v[1], v[3])).body = body; faces.get(fkey(v[0], v[1], v[2])).body = body;
      }
      const compOf = new Int32Array(N).fill(-1);
      const surf = new Uint8Array(N);
      const tris = [];
      const P = (i) => [nodes[i * NF], nodes[i * NF + 1], nodes[i * NF + 2]];
      for (const f of faces.values()) {
        if (f.count !== 1) continue;
        let { a, b, c } = f;
        const pa = P(a), pb = P(b), pc = P(c), po = P(f.opp);
        const n = G.v3.cross(G.v3.sub(pb, pa), G.v3.sub(pc, pa));
        const cen = [(pa[0] + pb[0] + pc[0]) / 3 - po[0], (pa[1] + pb[1] + pc[1]) / 3 - po[1], (pa[2] + pb[2] + pc[2]) / 3 - po[2]];
        if (G.v3.dot(n, cen) < 0) { const t = b; b = c; c = t; }
        tris.push({ a, b, c, comp: find(a), body: f.body });
        surf[a] = surf[b] = surf[c] = 1;
      }
      // 分量编号
      const comps = [];
      const compIndex = new Map();
      for (let i = 0; i < N; i++) {
        if (mass[i] <= 0) continue;
        const r = find(i);
        if (!compIndex.has(r)) { compIndex.set(r, comps.length); comps.push({ root: r, surf: [], inner: [], body: 0, tris: [] }); }
        const ci = compIndex.get(r);
        compOf[i] = ci;
        if (surf[i]) comps[ci].surf.push(i); else comps[ci].inner.push(i);
      }
      for (const t of tris) { t.comp = compOf[t.a]; comps[t.comp].tris.push(t); comps[t.comp].body = t.body; }
      // 新节点顺序：按分量，表面节点在前
      const newId = new Int32Array(N);
      let n = 0;
      const order = [];
      for (const c of comps) { c.start = n; for (const i of c.surf) { newId[i] = n++; order.push(i); } c.surfStart = c.start; c.surfCount = c.surf.length; for (const i of c.inner) { newId[i] = n++; order.push(i); } c.count = n - c.start; }
      const nn = new Float32Array(N * NF);
      for (let i = 0; i < N; i++) {
        const s = order[i] * NF, d = i * NF;
        for (let q = 0; q < NF; q++) nn[d + q] = nodes[s + q];
        nn[d + 3] = 1 / mass[order[i]];
        nn[d + 4] = nn[d]; nn[d + 5] = nn[d + 1]; nn[d + 6] = nn[d + 2];
        // prev.w = 表面分量编号（整数部分）+ 尺寸比例（小数部分，×0.02 m）
        nn[d + 7] = (surf[order[i]] ? compOf[order[i]] + 1 : 0) + Math.min(0.49, Math.max(0.02, size[order[i]] / 0.02));
      }
      this.master.nodes = nn;
      for (let t = 0; t < nt; t++) { const o = t * TF; for (let q = 0; q < 4; q++) tu[o + q] = newId[tu[o + q]]; }
      // 表面索引（按分量连续）与邻接
      const surfIdx = new Uint32Array(SURF_CAP * 3);
      const adj = new Uint32Array(N * ADJ);
      const adjN = new Uint8Array(N);
      let ti = 0;
      const drawRanges = [];
      for (const c of comps) {
        const first = ti;
        for (const t of c.tris) {
          surfIdx[ti * 3] = t.a = newId[t.a]; surfIdx[ti * 3 + 1] = t.b = newId[t.b]; surfIdx[ti * 3 + 2] = t.c = newId[t.c];
          for (const v of [t.a, t.b, t.c]) if (adjN[v] < ADJ) adj[v * ADJ + adjN[v]++] = ti + 1;
          ti++;
        }
        drawRanges.push({ body: c.body, first: first * 3, count: (ti - first) * 3 });
      }
      const compData = new Float32Array(512 * 16), compU = new Uint32Array(compData.buffer);
      const compsOut = [];
      for (let ci = 0; ci < comps.length; ci++) {
        const c = comps[ci];
        compU[ci * 16 + 8] = c.start; compU[ci * 16 + 9] = c.count; compU[ci * 16 + 10] = c.surfStart; compU[ci * 16 + 11] = c.surfCount;
        compU[ci * 16 + 12] = c.body;
        compsOut.push({ start: c.start, count: c.count, surfStart: c.surfStart, surfCount: c.surfCount, body: c.body });
      }
      this.nodeCount = N; this.tetCount = nt; this.compCount = comps.length;
      this.surfTriCount = ti;
      this.drawRanges = drawRanges;
      this.comps = compsOut;
      for (const b of this.bodies) b.fragments = 0;
      for (const c of comps) if (c.count > 0) this.bodies[c.body].fragments++;
      // 颜色起始表
      const colorStart = new Uint32Array(32).fill(nt);
      for (let t = nt - 1; t >= 0; t--) colorStart[tets[t * TF + 22]] = t;
      const cd = new Uint32Array(16 * 64);
      for (let c = 0; c < 16; c++) {
        const s = colorStart[c], e = c < 15 ? colorStart[c + 1] : nt;
        cd[c * 64] = s; cd[c * 64 + 1] = e;
      }
      G.write(this.colorBuf, cd);
      this.colorRanges = [];
      for (let c = 0; c < 16; c++) this.colorRanges.push([cd[c * 64], cd[c * 64 + 1]]);
      // 上传
      G.write(this.bNodes, nn);
      G.write(this.bTets, this.master.tets);
      G.write(this.bSurfIdx, surfIdx);
      G.write(this.bSurfAdj, adj);
      G.write(this.bComps, compData);
      G.write(this.bJcCount, new Uint32Array(N));
      this.topologyVersion = (this.topologyVersion || 0) + 1;
    }

    setMaterial(bodyIdx, E, tough) {
      const b = this.bodies[bodyIdx];
      const mat = matFromE(E, tough);
      b.mat = mat; b.def.E = E; b.def.tough = tough;
      const tets = this.master.tets;
      for (let t = 0; t < this.tetCount; t++) {
        if (tets[t * TF + 20] !== bodyIdx) continue;
        tets[t * TF + 4] = mat[0]; tets[t * TF + 5] = mat[1]; tets[t * TF + 6] = mat[2]; tets[t * TF + 7] = mat[3];
      }
      G.write(this.bTets, tets);
    }

    // ------------------------------------------------------------ 推进一帧
    async stepFrame(dtFrame, substeps) {
      const d = G.device;
      const dt = dtFrame / substeps;
      const pd = this.pd, pu = this.pu;
      const damp = this.damping + this.extraDamping;
      pd[0] = dt; pd[1] = 9.81; pd[2] = damp; pd[3] = 0.0;
      pd[4] = 0.42; pd[5] = 0.38; pd[6] = this.contactDist; pd[7] = this.ballMargin;
      pu[8] = this.nodeCount; pu[9] = this.tetCount; pu[10] = Math.max(1, this.balls.length); pu[11] = this.compCount;
      pd[12] = 0.55; pd[13] = 0.42; pd[14] = 0.25; pd[15] = 0.05;
      pd[16] = 0.012; pd[17] = 0.4; pd[18] = 0.9; pd[19] = 1;
      pd[20] = 1.35; pd[21] = 0;
      pd[19] = 1; G.write(this.params, pd);
      pd[19] = 0; G.write(this.params1, pd);
      G.write(this.bProbe, new Uint32Array(4));
      G.write(this.bEvents, new Uint32Array(32));
      const enc = d.createCommandEncoder();
      const pass = enc.beginComputePass();
      const wg = (n) => Math.max(1, Math.ceil(n / 64));
      pass.setBindGroup(0, this.bgA);
      pass.setPipeline(this.p.compAABB); pass.dispatchWorkgroups(this.compCount);
      pass.setPipeline(this.p.buildJellyCand); pass.dispatchWorkgroups(wg(this.nodeCount));
      const nb = Math.max(1, this.balls.length);
      for (let s = 0; s < substeps; s++) {
        const A = s === 0 ? this.bgA : this.bgA1, B = s === 0 ? this.bgB : this.bgB1;
        if (s % 4 === 0) {
          pass.setBindGroup(0, B);
          pass.setPipeline(this.p.clearCand); pass.dispatchWorkgroups(1);
          pass.setPipeline(this.p.buildBallCand); pass.dispatchWorkgroups(wg(this.nodeCount));
        }
        pass.setBindGroup(0, A);
        pass.setPipeline(this.p.integrate); pass.dispatchWorkgroups(wg(this.nodeCount));
        pass.setPipeline(this.p.tetSolve);
        for (let c = 0; c < 16; c++) {
          const [a, b] = this.colorRanges[c];
          if (b > a) { pass.setBindGroup(1, this.bgColor, [c * 256]); pass.dispatchWorkgroups(wg(b - a)); }
        }
        pass.setPipeline(this.p.floorContact); pass.dispatchWorkgroups(wg(this.nodeCount));
        pass.setPipeline(this.p.jellyContact); pass.dispatchWorkgroups(wg(this.nodeCount));
        pass.setBindGroup(0, B);
        pass.setPipeline(this.p.ballStep); pass.dispatchWorkgroups(nb);
        pass.setBindGroup(0, A);
        pass.setPipeline(this.p.velUpdate); pass.dispatchWorkgroups(wg(this.nodeCount));
        // 每 4 个子步取一次断裂探针：采样间隔只取决于子步长，与帧率/慢放无关
        if ((s + 1) % 4 === 0 && s + 1 < substeps) { pass.setPipeline(this.p.fractureProbe); pass.setBindGroup(1, this.bgColor, [0]); pass.dispatchWorkgroups(wg(this.tetCount)); }
      }
      pass.setBindGroup(0, this.bgA);
      pass.setPipeline(this.p.fractureProbe); pass.setBindGroup(1, this.bgColor, [0]); pass.dispatchWorkgroups(wg(this.tetCount));
      pass.end();
      enc.copyBufferToBuffer(this.bProbe, 0, this.stage, 0, 16);
      enc.copyBufferToBuffer(this.bEvents, 0, this.stage, 16, 128);
      enc.copyBufferToBuffer(this.bBalls, 0, this.stage, 144, MAX_BALLS * BF * 4);
      d.queue.submit([enc.finish()]);
      this.simTime += dtFrame;
      // 回读
      await this.stage.mapAsync(GPUMapMode.READ);
      const u = new Uint32Array(this.stage.getMappedRange().slice(0));
      const f = new Float32Array(u.buffer);
      this.stage.unmap();
      const key = u[0];
      const c = (key >>> 18) / 1024, idx = key & 262143;
      this.maxCrackC = c;
      this.events = [];
      const nev = Math.min(u[4], 31);
      for (let i = 0; i < nev; i++) { const v = u[5 + i]; this.events.push({ kind: v >>> 28, ball: (v >>> 20) & 255, mag: (v & 0xfffff) / 256 }); }
      this.ballData = f.slice(36, 36 + MAX_BALLS * BF);
      // 同步球的位置到 CPU（供镜头/音效/界面使用）
      let peak = 0;
      for (const b of this.balls) {
        if (!b || !b.active) continue;
        const o = 36 + b.slot * BF;
        b.pos = [f[o], f[o + 1], f[o + 2]];
        b.vel = [f[o + 4], f[o + 5], f[o + 6]];
        b.quat = [f[o + 8], f[o + 9], f[o + 10], f[o + 11]];
        b.angVel = [f[o + 12], f[o + 13], f[o + 14]];
        b.force = f[o + 32];
        if (b.force > peak) peak = b.force;
      }
      this.peakForce = peak;
      if (this.fractureEnabled && c >= 1 && idx < this.tetCount) await this.tryFracture(idx, c);
      return c;
    }

    async readNodes() {
      const d = G.device;
      const enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(this.bNodes, 0, this.nodeStage, 0, this.nodeCount * NF * 4);
      d.queue.submit([enc.finish()]);
      await this.nodeStage.mapAsync(GPUMapMode.READ, 0, this.nodeCount * NF * 4);
      const data = new Float32Array(this.nodeStage.getMappedRange(0, this.nodeCount * NF * 4).slice(0));
      this.nodeStage.unmap();
      return data;
    }

    // ------------------------------------------------------------ 开裂
    async tryFracture(idx, c, depth) {
      depth = depth || 0;
      const { tets } = this.master;
      const tu = new Uint32Array(tets.buffer, tets.byteOffset, tets.length);
      const body = tets[idx * TF + 20];
      const B = this.bodies[body];
      const cs = B.cs;
      const nodes = await this.readNodes();
      const N = nodes.length / NF;
      const P = (i) => [nodes[i * NF], nodes[i * NF + 1], nodes[i * NF + 2]];
      // 接触中的球 → 冲击轴
      let axis = null, best = 0.035;
      for (const b of this.balls) {
        if (!b || !b.active) continue;
        const dd = Math.hypot(nodes[idx * NF] - b.pos[0], nodes[idx * NF + 1] - b.pos[1], nodes[idx * NF + 2] - b.pos[2]) - b.radius;
        if (dd < best) { best = dd; axis = [b.pos[0], b.pos[2]]; }
      }
      const exist = this.cracks[body];
      const minSep = Math.cos((34 * Math.PI) / 180);
      const inDir = (dir) => exist.some((e) => Math.abs(e.dir[0] * dir[0] + e.dir[1] * dir[1]) > minSep);
      // 在该 body 的所有存活四面体里挑判据值最高、且方向不与已有裂纹重合者
      let pick = -1, pickC = 0, pickDir = null;
      for (let t = 0; t < this.tetCount; t++) {
        const o = t * TF;
        if (tets[o + 20] !== body || tets[o + 21] === 0 || tets[o + 11] < 1.2e-8) continue;
        const p0 = P(tu[o]), p1 = P(tu[o + 1]), p2 = P(tu[o + 2]), p3 = P(tu[o + 3]);
        const F = deform(p0, p1, p2, p3, tets, o);
        const fro = Math.sqrt(F[0] * F[0] + F[1] * F[1] + F[2] * F[2] + F[3] * F[3] + F[4] * F[4] + F[5] * F[5] + F[6] * F[6] + F[7] * F[7] + F[8] * F[8]);
        const J = det3(F);
        const cc = Math.max((fro * 0.57735) / tets[o + 6], J / tets[o + 7]);
        if (cc < 1) continue;
        let dir = null;
        if (axis) {
          const cx = (p0[0] + p1[0] + p2[0] + p3[0]) / 4 - axis[0], cz = (p0[2] + p1[2] + p2[2] + p3[2]) / 4 - axis[1];
          const l = Math.hypot(cx, cz);
          if (l > 4.5 * cs) continue;            // 只在冲击点附近开裂
          if (l > 0.6 * cs) dir = [cx / l, cz / l];
          else { const a = 0.35 + exist.length * 1.05; dir = [Math.cos(a), Math.sin(a)]; }   // 正对冲击轴的单元：按已有裂纹数错开角度
        }
        if (!dir) continue;
        if (inDir(dir)) continue;
        if (cc > pickC) { pickC = cc; pick = t; pickDir = dir; }
      }
      if (pick < 0) return false;
      // 平面：过冲击轴的竖直面
      const nrm = [pickDir[1], 0, -pickDir[0]];
      const d0 = nrm[0] * axis[0] + nrm[2] * axis[1];
      this.applyCut(body, nrm, d0, nodes);
      exist.push({ dir: pickDir, n: nrm, d: d0 });
      this.lastCrackTime = this.simTime;
      this.fractureLog.push({ t: this.simTime, body, c: pickC });
      // 一次判定里最多再开两条（方向与已有裂纹不同的）裂纹，避免“每帧只能裂一条”带来的帧率依赖
      if (depth < 2) await this.tryFracture(idx, c, depth + 1);
      return true;
    }

    applyCut(body, nrm, d0, nodes) {
      const { tets } = this.master;
      const tu = new Uint32Array(tets.buffer, tets.byteOffset, tets.length);
      const B = this.bodies[body];
      const delta = 0.22 * B.cs, eps = 0.0004;
      const nt = this.tetCount;
      let N = nodes.length / NF;
      const side = new Int8Array(N).fill(-1);
      const dead = [];
      const tetSide = new Int8Array(nt).fill(-1);
      const cen = new Float32Array(nt);
      for (let t = 0; t < nt; t++) {
        const o = t * TF;
        if (tu[o + 20] !== body) continue;
        let cx = 0, cy = 0, cz = 0;
        for (let q = 0; q < 4; q++) { const i = tu[o + q]; cx += nodes[i * NF]; cy += nodes[i * NF + 1]; cz += nodes[i * NF + 2]; }
        const dd = nrm[0] * (cx / 4) + nrm[1] * (cy / 4) + nrm[2] * (cz / 4) - d0;
        cen[t] = dd;
        if (Math.abs(dd) < delta) { dead.push(t); continue; }
        const s = dd > 0 ? 0 : 1;
        tetSide[t] = s;
        for (let q = 0; q < 4; q++) {
          const i = tu[o + q];
          if (side[i] === -1) side[i] = s; else if (side[i] !== s) side[i] = 2;
        }
      }
      // 需要分裂的节点：side == 2
      const copyOf = new Int32Array(N).fill(-1);
      let extra = 0;
      for (let i = 0; i < N; i++) if (side[i] === 2) { copyOf[i] = N + extra; extra++; }
      const nn = new Float32Array((N + extra) * NF);
      nn.set(nodes);
      for (let i = 0; i < N; i++) {
        if (copyOf[i] < 0) continue;
        const s = i * NF, d = copyOf[i] * NF;
        for (let q = 0; q < NF; q++) nn[d + q] = nodes[s + q];
      }
      // 重新分配四面体节点（节点索引必须按整数保存）
      const tetsNew = [];
      const deadFlag = new Uint8Array(nt);
      for (const t of dead) deadFlag[t] = 1;
      for (let t = 0; t < nt; t++) {
        if (deadFlag[t]) continue;
        const o = t * TF;
        const idx = [tu[o], tu[o + 1], tu[o + 2], tu[o + 3]];
        if (tetSide[t] === 1) for (let q = 0; q < 4; q++) { const i = idx[q]; if (copyOf[i] >= 0) idx[q] = copyOf[i]; }
        tetsNew.push({ idx, rest: tets.slice(o + 4, o + TF) });
      }
      // 把节点贴到裂纹面上（±eps），并标记需要更新静止形状的四面体
      const nodeSide = new Int8Array(N + extra).fill(-1);
      const nodeOnPlane = new Uint8Array(N + extra);
      for (let t = 0; t < nt; t++) {
        if (deadFlag[t] || tetSide[t] < 0) continue;
        const o = t * TF;
        for (let q = 0; q < 4; q++) {
          let i = tu[o + q];
          if (tetSide[t] === 1 && copyOf[i] >= 0) i = copyOf[i];
          nodeSide[i] = tetSide[t];
        }
      }
      for (let i = 0; i < N + extra; i++) {
        if (nodeSide[i] < 0) continue;
        const o = i * NF;
        const dd = nrm[0] * nn[o] + nrm[1] * nn[o + 1] + nrm[2] * nn[o + 2] - d0;
        const want = nodeSide[i] === 0 ? eps : -eps;
        if ((nodeSide[i] === 0 && dd < want) || (nodeSide[i] === 1 && dd > want)) {
          const s = want - dd;
          nn[o] += nrm[0] * s; nn[o + 1] += nrm[1] * s; nn[o + 2] += nrm[2] * s;
          nodeOnPlane[i] = 1;
        }
      }
      // 触及被移动节点的四面体：静止形状改为当前形状
      const out = [];
      for (const row of tetsNew) {
        const rest = row.rest;
        let moved = false;
        for (let q = 0; q < 4; q++) if (nodeOnPlane[row.idx[q]]) moved = true;
        if (moved) {
          const p = row.idx.map((i) => { const o = i * NF; return [nn[o], nn[o + 1], nn[o + 2]]; });
          const V = tetVol(p[0], p[1], p[2], p[3]);
          if (V < 0.3 * rest[7]) continue; // 压扁的单元直接去掉
          const R = restRows(p[0], p[1], p[2], p[3]);
          rest[4] = R.r1[0]; rest[5] = R.r1[1]; rest[6] = R.r1[2]; rest[7] = R.V;
          rest[8] = R.r2[0]; rest[9] = R.r2[1]; rest[10] = R.r2[2];
          rest[12] = R.r3[0]; rest[13] = R.r3[1]; rest[14] = R.r3[2];
        }
        out.push(row);
      }
      this.master.nodes = nn;
      const ntt = out.length;
      const tbuf = new ArrayBuffer(ntt * TF * 4), tf = new Float32Array(tbuf), tu32 = new Uint32Array(tbuf);
      for (let i = 0; i < ntt; i++) {
        const d = i * TF;
        for (let q = 0; q < 4; q++) tu32[d + q] = out[i].idx[q];
        for (let q = 0; q < TF - 4; q++) tf[d + 4 + q] = out[i].rest[q];
      }
      this.master.tets = tf;
      // 去掉没有单元的节点（质量为 0 的由 rebuild 处理）
      this.rebuildTopology();
    }

    encodeNormals() {
      const pass = G.device.createCommandEncoder().beginComputePass();
      pass.setBindGroup(0, this.bgA);
      pass.setPipeline(this.p.normals);
      pass.dispatchWorkgroups(Math.ceil(this.nodeCount / 64));
      pass.end();
      return pass;
    }
    runNormals() {
      const enc = G.device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setBindGroup(0, this.bgA);
      pass.setPipeline(this.p.normals);
      pass.dispatchWorkgroups(Math.ceil(this.nodeCount / 64));
      pass.end();
      G.device.queue.submit([enc.finish()]);
    }
  }

  function tetVol(a, b, c, d) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    return (ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx)) / 6;
  }
  function restRows(p0, p1, p2, p3) {
    // Dm 的列: d1 d2 d3；求逆后取行
    const m = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2], p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2], p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    const id = 1 / det;
    // inverse (column-major m: m[c*3+r])
    const inv = [
      (m[4] * m[8] - m[5] * m[7]) * id, (m[2] * m[7] - m[1] * m[8]) * id, (m[1] * m[5] - m[2] * m[4]) * id,
      (m[5] * m[6] - m[3] * m[8]) * id, (m[0] * m[8] - m[2] * m[6]) * id, (m[2] * m[3] - m[0] * m[5]) * id,
      (m[3] * m[7] - m[4] * m[6]) * id, (m[1] * m[6] - m[0] * m[7]) * id, (m[0] * m[4] - m[1] * m[3]) * id,
    ];
    // inv stored column-major: inv[c*3+r]; row r = (inv[r], inv[3+r], inv[6+r])
    return { r1: [inv[0], inv[3], inv[6]], r2: [inv[1], inv[4], inv[7]], r3: [inv[2], inv[5], inv[8]], V: Math.abs(det) / 6 };
  }
  function deform(p0, p1, p2, p3, tets, o) {
    const d1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], d2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]], d3 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
    const r1 = [tets[o + 8], tets[o + 9], tets[o + 10]], r2 = [tets[o + 12], tets[o + 13], tets[o + 14]], r3 = [tets[o + 16], tets[o + 17], tets[o + 18]];
    const F = new Array(9); // row-major F[r][c]
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) F[r * 3 + c] = d1[r] * r1[c] + d2[r] * r2[c] + d3[r] * r3[c];
    return F;
  }
  function det3(F) { return F[0] * (F[4] * F[8] - F[5] * F[7]) - F[1] * (F[3] * F[8] - F[5] * F[6]) + F[2] * (F[3] * F[7] - F[4] * F[6]); }

  G._dbgShapes = SHAPES; G._dbgSnap = snapToSurface;
  G.JellySim = JellySim;
  G.BODY_DEFS = BODY_DEFS;
  G.MAT_FROM_E = matFromE;
})();
