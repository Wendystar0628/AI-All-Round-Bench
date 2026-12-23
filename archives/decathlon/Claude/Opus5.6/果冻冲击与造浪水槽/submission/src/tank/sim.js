// 三维 FLIP 液体求解（WebGPU 计算着色器）
// 每个时间步：粒子→MAC 网格（定点原子累加，结果与执行次序无关）→ 刚球按体积分数并入面速度与面密度
//   → 变密度压力投影（红黑 SOR，自由面用 ghost-fluid 亚网格定位）→ 由面动量差得到各球受力，碰撞求解
//   → 隐式密度校正（第二次泊松求解，只移动粒子，保持水体体积）→ 网格→粒子、对流、白水生成。
import { U, R, RW, TEX, STEX, SAMP, Block } from '../common/gpu.js';
import { DX, NX, NY, NZ, LX, LY, LZ, WATER0, PADDLE0, RB, MAXB, geomWGSL, sdTerrain } from './geom.js';

const G = (NX + 1) * (NY + 1) * (NZ + 1);
const B4 = [Math.ceil(NX / 4), Math.ceil((NY + 4) / 4), Math.ceil(NZ / 4)];
const NBR = B4[0] * B4[1] * B4[2];
export const FOAM_CAP = 1 << 19;
// 渲染场分辨率：模拟网格的 2 倍
export const FX = NX * 2, FY = NY * 2, FZ = NZ * 2;

const common = /* wgsl */`
${geomWGSL}
struct TP {
  np: u32, nb: u32, tick: u32, foamCap: u32,
  dt: f32, g: f32, padX: f32, padV: f32,
  picLo: f32, picHi: f32, omega: f32, strat: f32,
  time: f32, foamRate: f32, restit: f32, calm: f32,
};
struct TS { parity: u32, which: u32, a: u32, b: u32 };
const FS: f32 = 1048576.0;   // 定点尺度
fn hash1(n: u32) -> f32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; x = (x >> 22u) ^ x; return f32(x) * 2.3283064365387e-10; }
fn rhoW(y: f32, s: f32) -> f32 { return 1.0 + s * (0.30 - y); }       // 轻微盐度分层
`;

export class TankSim {
  constructor(g) {
    this.g = g;
    this.P = new Block(g, 'tankP', 16);
    this.balls = new Float32Array(MAXB * 20);
    this.nb = 0;
    this.tick = 0; this.time = 0;
    this.wave = { on: false, amp: 0.5, period: 1.5, phase: 0, env: 0 };
    this.padX = PADDLE0; this.padV = 0;
    this.iters = 56; this.itersD = 26;
  }

  seed() {
    const h = DX / 2, out = [];
    let n = 0;
    const cap = Math.ceil(LX * LZ * WATER0 / (h * h * h) * 1.02);
    const pos = new Float32Array(cap * 4);
    let s = 1234567;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let k = 0; k < NZ * 2; k++) for (let j = 0; j * h < WATER0; j++) for (let i = 0; i < NX * 2; i++) {
      const x = (i + 0.5 + (rnd() - 0.5) * 0.5) * h, y = (j + 0.5 + (rnd() - 0.5) * 0.5) * h, z = (k + 0.5 + (rnd() - 0.5) * 0.5) * h;
      if (x < PADDLE0 + 0.002 || y > WATER0 || sdTerrain(x, y, z) < 0.002) continue;
      pos[n * 4] = x; pos[n * 4 + 1] = y; pos[n * 4 + 2] = z; pos[n * 4 + 3] = n; n++;
    }
    this.np = n;
    return pos.subarray(0, n * 4);
  }

  init() {
    const g = this.g;
    const p0 = this.seed();
    const N = this.np;
    this.pos0 = g.buffer('pos0', p0);
    this.pos = g.buffer('pos', N * 16); this.vel = g.buffer('vel', N * 16);
    this.posB = g.buffer('posB', N * 16); this.velB = g.buffer('velB', N * 16);
    this.acc = g.buffer('acc', G * 7 * 4);
    this.gu = g.buffer('gu', G * 16); this.guB = g.buffer('guB', G * 16); this.guOld = g.buffer('guOld', G * 16);
    this.disp = g.buffer('disp', G * 16);
    this.open = g.buffer('open', G * 16);
    this.coef = g.buffer('coef', G * 16);
    this.rhs = g.buffer('rhs', G * 4); this.rhsD = g.buffer('rhsD', G * 4);
    this.prs = g.buffer('prs', G * 4); this.prsD = g.buffer('prsD', G * 4);
    this.dens = g.buffer('dens', G * 4); this.phi = g.buffer('phi', G * 4);
    this.flag = g.buffer('flag', G * 4);
    this.ballCell = g.buffer('ballCell', G * 4);
    this.ballBuf = g.buffer('balls', MAXB * 80);
    this.ballAcc = g.buffer('ballAcc', MAXB * 16 * 4);
    this.wet = g.buffer('wet', MAXB * 4);
    this.foamP = g.buffer('foamP', FOAM_CAP * 16); this.foamV = g.buffer('foamV', FOAM_CAP * 16);
    this.stats = g.buffer('stats', 64);
    this.cnt = g.buffer('cnt', NBR * 4); this.off = g.buffer('off', NBR * 4); this.grp = g.buffer('grp', 1024);
    const sb = (p, w) => { const b = new Block(g, 'S', 4); b.u[0] = p; b.u[1] = w; b.flush(); return b.buf; };
    this.s0 = sb(0, 0); this.s1 = sb(1, 0);
    this.kernels();
  }

  kernels() {
    const g = this.g, P = U(this.P.buf, 'TP');
    const V4 = 'array<vec4f>', F = 'array<f32>', AI = 'array<atomic<i32>>', AU = 'array<atomic<u32>>', BA = `array<Ball, ${MAXB}>`;
    const K = (n, b, c) => g.kernel('tank.' + n, b, c, common);
    this.disp3 = [Math.ceil((NX + 1) / 8), Math.ceil((NY + 1) / 8), Math.ceil((NZ + 1) / 4)];
    const WG = '@compute @workgroup_size(8,8,4) fn main(@builtin(global_invocation_id) id: vec3u) { let i = i32(id.x); let j = i32(id.y); let k = i32(id.z); if (i >= SX || j >= SY || k >= SZ) { return; } let c = nid(i,j,k);';

    // 静态几何：面与单元的开放比例
    this.kOpen = K('open', { open: RW(this.open, V4) }, /* wgsl */`
      fn fr(p: vec3f) -> f32 { let a = clamp(0.5 + sdTerrain(p) / DX, 0.0, 1.0); return select(a, 0.0, a < 0.06); }
      ${WG}
        let x = vec3f(f32(i), f32(j), f32(k));
        var a = vec4f(fr((x + vec3f(0, .5, .5)) * DX), fr((x + vec3f(.5, 0, .5)) * DX), fr((x + vec3f(.5, .5, 0)) * DX), fr((x + vec3f(.5)) * DX));
        if (i == 0 || i == NX) { a.x = 0.0; }
        if (j == 0) { a.y = 0.0; }
        if (k == 0 || k == NZ) { a.z = 0.0; }
        if (i >= NX) { a.y = 0.0; a.z = 0.0; a.w = 0.0; }
        if (k >= NZ) { a.x = 0.0; a.y = 0.0; a.w = 0.0; }
        if (j >= NY) { a.x = 0.0; a.z = 0.0; a.w = 0.0; }
        open[c] = a;
      }`);

    this.kP2G = K('p2g', { P, pos: R(this.pos, V4), vel: R(this.vel, V4), acc: RW(this.acc, AI) }, /* wgsl */`
      fn splat(gp: vec3f, comp: i32, v: f32) {
        let b = vec3i(floor(gp)); let f = gp - floor(gp);
        for (var o = 0; o < 8; o++) {
          let d = vec3i(o & 1, (o >> 1) & 1, (o >> 2) & 1);
          let w3 = select(1.0 - f, f, d == vec3i(1)); let w = w3.x * w3.y * w3.z;
          let q = clamp(b + d, vec3i(0), vec3i(NX, NY, NZ) - select(vec3i(1), vec3i(0), vec3i(0,1,2) == vec3i(comp)));
          let c = nid(q.x, q.y, q.z) * 7;
          if (comp < 3) { atomicAdd(&acc[c + comp], i32(round(w * v * FS))); atomicAdd(&acc[c + 3 + comp], i32(round(w * FS))); }
          else { atomicAdd(&acc[c + 6], i32(round(w * FS))); }
        }
      }
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) {
        if (id.x >= P.np) { return; }
        let x = pos[id.x].xyz / DX; let v = vel[id.x].xyz;
        if (x.y >= f32(NY)) { return; }
        splat(x - vec3f(0, .5, .5), 0, v.x);
        splat(x - vec3f(.5, 0, .5), 1, v.y);
        splat(x - vec3f(.5, .5, 0), 2, v.z);
        splat(x - vec3f(.5), 3, 0.0);
      }`);

    this.kBallPre = K('ballPre', { P, balls: RW(this.ballBuf, BA) }, /* wgsl */`
      @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
        if (id.x >= P.nb) { return; }
        var b = balls[id.x]; if (b.on < 0.5) { return; }
        b.v.y -= P.g * P.dt; let k = exp(-P.dt * 30.0); b.m.z *= k; b.m.w *= k;
        balls[id.x] = b;
      }`);

    // 球栅格化：每个单元记录最近的球；同时统计触水量
    this.kBallRas = K('ballRas', { P, balls: R(this.ballBuf, BA), acc: RW(this.acc, AI), ballCell: RW(this.ballCell, AU), wet: RW(this.wet, AU) }, /* wgsl */`
      const W = 14;
      @compute @workgroup_size(256) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
        if (wg.x >= P.nb) { return; }
        let b = balls[wg.x]; if (b.on < 0.5) { return; }
        let base = vec3i(floor(b.p / DX)) - vec3i(W / 2 - 1);
        for (var n = i32(li); n < W * W * W; n += 256) {
          let q = base + vec3i(n % W, (n / W) % W, n / (W * W));
          if (any(q < vec3i(0)) || q.x >= NX || q.y >= NY || q.z >= NZ) { continue; }
          let sd = length((vec3f(q) + 0.5) * DX - b.p) - b.r;
          if (sd > DX * 1.8) { continue; }
          let c = nid(q.x, q.y, q.z);
          let key = u32(clamp((0.5 - sd) * 60000.0, 1.0, 65000.0)) << 8u;
          atomicMax(&ballCell[c], key | (wg.x + 1u));
          atomicAdd(&wet[wg.x], u32(max(atomicLoad(&acc[c * 7 + 6]), 0)) >> 12u);
        }
      }`);

    const ballFns = /* wgsl */`
      fn bIdx(c: i32) -> i32 { return i32(ballCell[c] & 255u) - 1; }
      fn bFrac(b: Ball, p: vec3f) -> f32 { return clamp(0.5 - (length(p - b.p) - b.r) / DX, 0.0, 1.0); }
      fn facePick(c0: i32, c1: i32, p: vec3f) -> vec2f {   // 面处的球体积分数与球号
        var r = vec2f(0.0, -1.0);
        let a = bIdx(c0); if (a >= 0 && wet[a] > 400u) { let f = bFrac(balls[a], p); if (f > r.x) { r = vec2f(f, f32(a)); } }
        let d = bIdx(c1); if (d >= 0 && d != a && wet[d] > 400u) { let f = bFrac(balls[d], p); if (f > r.x) { r = vec2f(f, f32(d)); } }
        return r;
      }`;

    this.kDens = K('dens', { P, acc: R(this.acc, 'array<i32>'), open: R(this.open, V4), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA), wet: R(this.wet, 'array<u32>'), dens: RW(this.dens, F) }, /* wgsl */`
      ${ballFns}
      ${WG}
        let o = open[c].w * clamp(f32(i) + 1.0 - P.padX / DX, 0.0, 1.0);
        if (o < 0.1) { dens[c] = -1.0; return; }
        var r = f32(acc[c * 7 + 6]) / FS / 8.0 / max(o, 0.35);
        let b = bIdx(c);
        if (b >= 0 && wet[b] > 400u) { r += bFrac(balls[b], (vec3f(f32(i), f32(j), f32(k)) + 0.5) * DX); }
        dens[c] = r;
      }`);

    this.kCells = K('cells', { P, dens: R(this.dens, F), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA), wet: R(this.wet, 'array<u32>'), phi: RW(this.phi, F), flag: RW(this.flag, 'array<u32>') }, /* wgsl */`
      ${ballFns}
      ${WG}
        let old = flag[c];
        if (i >= NX || j >= NY || k >= NZ || dens[c] < 0.0) { flag[c] = 4u; phi[c] = 1.0; return; }
        var s = 0.0; var w = 0.0;
        for (var n = 0; n < 27; n++) {
          let d = vec3i(n % 3, (n / 3) % 3, n / 9) - 1; let q = vec3i(i, j, k) + d;
          if (any(q < vec3i(0)) || q.x >= NX || q.y >= NY || q.z >= NZ) { continue; }
          let v = dens[nid(q.x, q.y, q.z)]; if (v < 0.0) { continue; }
          let a = select(vec3f(0.5), vec3f(1.0), d == vec3i(0)); let ww = a.x * a.y * a.z;
          s += ww * min(v, 1.4); w += ww;
        }
        let r = s / w;
        var f = 0u;
        if (r > 0.5 || dens[c] > 0.75) { f = 1u; }
        phi[c] = (0.5 - r) * 2.04;                    // 以单元为单位的近似有符号距离
        let b = bIdx(c);
        if (b >= 0 && wet[b] > 400u && bFrac(balls[b], (vec3f(f32(i), f32(j), f32(k)) + 0.5) * DX) > 0.5) { f |= 9u; }
        flag[c] = f | ((old & 1u) << 1u);
      }`);

    const areaFn = /* wgsl */`
      fn areaAt(c: i32, i: i32) -> vec3f {
        let a = open[c].xyz; let px = P.padX / DX;
        let cv = clamp(f32(i) + 1.0 - px, 0.0, 1.0);
        return vec3f(select(a.x, 0.0, f32(i) <= px), a.y * cv, a.z * cv);
      }`;

    // 面速度：水与球按体积分数混合；面系数含密度与自由面距离
    this.kFaces = K('faces', { P, acc: R(this.acc, 'array<i32>'), open: R(this.open, V4), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA), wet: R(this.wet, 'array<u32>'), phi: R(this.phi, F), flag: R(this.flag, 'array<u32>'), gu: RW(this.gu, V4), guOld: RW(this.guOld, V4), coef: RW(this.coef, V4) }, /* wgsl */`
      ${ballFns} ${areaFn}
      ${WG}
        let ar = areaAt(c, i);
        var u = vec3f(0.0); var uo = vec3f(0.0); var cf = vec3f(0.0); var valid = 0u;
        let up = P.padV;
        for (var a = 0; a < 3; a++) {
          let lo = vec3i(i, j, k) - select(vec3i(0), vec3i(1), vec3i(0, 1, 2) == vec3i(a));
          let inHi = i < NX && j < NY && k < NZ; let inLo = all(lo >= vec3i(0)) && lo.x < NX && lo.y < NY && lo.z < NZ;
          let cl = select(c, nid(lo.x, lo.y, lo.z), inLo);
          let ch = select(cl, c, inHi);
          let m = f32(acc[c * 7 + a]); let w = f32(acc[c * 7 + 3 + a]);
          var uw = 0.0; let has = w > 0.0005 * FS;
          if (has) { uw = m / w; uo[a] = uw; valid |= 1u << u32(a); }
          if (a == 1) { uw -= P.g * P.dt; }
          var rho = 1.0; var us = uw;
          let x = (vec3f(f32(i), f32(j), f32(k)) + select(vec3f(0.5), vec3f(0.0), vec3i(0, 1, 2) == vec3i(a))) * DX;
          let bf = facePick(cl, ch, x);
          if (bf.y >= 0.0 && bf.x > 0.0) {
            let b = balls[i32(bf.y)];
            let vb = (b.v + cross(b.w, x - b.p))[a];
            let rs = max(b.rho / rhoW(b.p.y, P.strat), 0.12) * bf.x;
            let rw = select(0.0, 1.0 - bf.x, has);
            rho = max(rs + rw, 0.12);
            us = (rw * uw + rs * vb) / (rs + rw);
            valid |= 1u << u32(a);
            if (!has) { uo[a] = vb; }
          }
          if (ar[a] <= 0.0) { us = select(0.0, up, a == 0 && f32(i) <= P.padX / DX + 0.001); cf[a] = 0.0; valid |= 1u << u32(a); }
          else {
            let fl = select(4u, flag[cl], inLo); let fh = select(select(4u, 0u, a == 1 && j == NY), flag[ch], inHi);
            let al = (fl & 1u) == 1u; let ah = (fh & 1u) == 1u;
            if ((al || ah) && fl != 4u && fh != 4u) {
              var th = 1.0;
              if (al != ah) {
                let pi = select(phi[ch], phi[cl], al); let po = select(phi[cl], phi[ch], al);
                if (pi < 0.0 && po > 0.0) { th = clamp(pi / (pi - po), 0.2, 1.0); }
              }
              cf[a] = ar[a] / (rho * th);
            }
          }
          u[a] = us;
        }
        gu[c] = vec4f(u, f32(valid)); guOld[c] = vec4f(uo, 0.0); coef[c] = vec4f(cf, 0.0);
      }`);

    this.kRhs = K('rhs', { P, open: R(this.open, V4), gu: R(this.gu, V4), coef: RW(this.coef, V4), flag: R(this.flag, 'array<u32>'), dens: R(this.dens, F), phi: R(this.phi, F), prs: RW(this.prs, F), prsD: RW(this.prsD, F), rhs: RW(this.rhs, F), rhsD: RW(this.rhsD, F) }, /* wgsl */`
      ${areaFn}
      fn flux(c: i32, i: i32) -> vec3f { let a = areaAt(c, i); let u = gu[c].xyz; return vec3f(select((1.0 - a.x) * select(0.0, P.padV, f32(i) <= P.padX / DX + 1.0) + a.x * u.x, u.x, a.x <= 0.0), a.y * u.y, a.z * u.z); }
      ${WG}
        prsD[c] = 0.0;
        if (i >= NX || j >= NY || k >= NZ || (flag[c] & 1u) == 0u) { prs[c] = 0.0; rhs[c] = 0.0; rhsD[c] = 0.0; return; }
        let cx = nid(i + 1, j, k); let cy = nid(i, j + 1, k); let cz = nid(i, j, k + 1);
        let co = coef[c].xyz;
        let diag = co.x + co.y + co.z + coef[cx].x + coef[cy].y + coef[cz].z;
        if (diag < 1e-5) { coef[c].w = 0.0; prs[c] = 0.0; rhs[c] = 0.0; rhsD[c] = 0.0; return; }
        coef[c].w = 1.0 / diag;
        let f0 = flux(c, i); let f1 = vec3f(flux(cx, i + 1).x, flux(cy, i).y, flux(cz, i).z);
        rhs[c] = -(f1.x - f0.x + f1.y - f0.y + f1.z - f0.z);
        // 密度校正：内部双向，近表面只推开过密处
        var e = dens[c] - 1.0;
        var air = false; for (var n = 0; n < 6; n++) { var d = vec3i(0); d[n / 2] = select(-1, 1, (n & 1) == 1); let q = vec3i(i, j, k) + d; if (all(q >= vec3i(0)) && q.x < NX && q.y < NY && q.z < NZ) { let f = flag[nid(q.x, q.y, q.z)]; if ((f & 5u) == 0u) { air = true; } } }
        if (air) { e = max(e - 0.22, 0.0); }
        if ((flag[c] & 8u) != 0u) { e = 0.0; }
        rhsD[c] = clamp(e, -0.25, 0.6) * DX * 0.35;
      }`);

    const sor = (prs, rhs, n) => K(n, { P, S: U(this.s0, 'TS'), coef: R(this.coef, V4), rhs: R(rhs, F), prs: RW(prs, F) }, /* wgsl */`
      @compute @workgroup_size(4,8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
        let j = i32(id.y); let k = i32(id.z); let i = i32(id.x) * 2 + ((j + k + i32(S.parity)) & 1);
        if (i >= NX || j >= NY || k >= NZ) { return; }
        let c = nid(i, j, k); let co = coef[c]; if (co.w == 0.0) { return; }
        var s = rhs[c];
        if (co.x > 0.0) { s += co.x * prs[c - 1]; }
        if (co.y > 0.0) { s += co.y * prs[c - SX]; }
        if (co.z > 0.0) { s += co.z * prs[c - SX * SY]; }
        s += coef[c + 1].x * prs[c + 1] + coef[c + SX].y * prs[c + SX] + coef[c + SX * SY].z * prs[c + SX * SY];
        prs[c] = mix(prs[c], s * co.w, P.omega);
      }`);
    this.kSor = sor(this.prs, this.rhs, 'sor'); this.kSorD = sor(this.prsD, this.rhsD, 'sorD');
    this.sorG = [this.kSor.group, this.kSor.with({ S: U(this.s1, 'TS') })];
    this.sorGD = [this.kSorD.group, this.kSorD.with({ S: U(this.s1, 'TS') })];

    this.kProj = K('proj', { P, open: R(this.open, V4), coef: R(this.coef, V4), prs: R(this.prs, F), prsD: R(this.prsD, F), gu: R(this.gu, V4), guB: RW(this.guB, V4), disp: RW(this.disp, V4) }, /* wgsl */`
      ${areaFn}
      ${WG}
        let co = coef[c].xyz; let a = max(areaAt(c, i), vec3f(1e-3)); let g = select(vec3f(0.0), co / a, co > vec3f(0.0));
        let lo = vec3i(select(c, c - 1, i > 0), select(c, c - SX, j > 0), select(c, c - SX * SY, k > 0));
        let u = gu[c];
        guB[c] = vec4f(u.xyz - g * (vec3f(prs[c]) - vec3f(prs[lo.x], prs[lo.y], prs[lo.z])), u.w);
        disp[c] = vec4f(clamp(-g * (vec3f(prsD[c]) - vec3f(prsD[lo.x], prsD[lo.y], prsD[lo.z])), vec3f(-0.3 * DX), vec3f(0.3 * DX)), 0.0);
      }`);

    // 由投影前后面动量之差得到球受到的合力与力矩
    this.kBallF = K('ballF', { P, balls: RW(this.ballBuf, BA), ballCell: R(this.ballCell, 'array<u32>'), wet: R(this.wet, 'array<u32>'), gu: R(this.guB, V4) }, /* wgsl */`
      const W = 14;
      var<workgroup> sv: array<vec4f, 256>; var<workgroup> sw: array<vec4f, 256>; var<workgroup> sm: array<vec4f, 256>;
      @compute @workgroup_size(256) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
        let bi = wg.x; let b = balls[bi]; let act = bi < P.nb && b.on > 0.5;
        var v = vec3f(0.0); var w = vec3f(0.0); var m = vec3f(0.0);
        if (act && wet[bi] > 400u) {
          let base = vec3i(floor(b.p / DX)) - vec3i(W / 2 - 1);
          for (var n = i32(li); n < W * W * W; n += 256) {
            let q = base + vec3i(n % W, (n / W) % W, n / (W * W));
            if (any(q < vec3i(0)) || q.x > NX || q.y > NY || q.z > NZ) { continue; }
            let u = gu[nid(q.x, q.y, q.z)].xyz;
            for (var a = 0; a < 3; a++) {
              let r = (vec3f(q) + select(vec3f(0.5), vec3f(0.0), vec3i(0, 1, 2) == vec3i(a))) * DX - b.p;
              let f = clamp(0.5 - (length(r) - b.r) / DX, 0.0, 1.0);
              if (f <= 0.0) { continue; }
              let du = u[a] - (b.v + cross(b.w, r))[a];
              var e = vec3f(0.0); e[a] = 1.0;
              m[a] += f; v[a] += f * du; w += f * du * cross(r, e);
            }
          }
        }
        sv[li] = vec4f(v, 0); sw[li] = vec4f(w, 0); sm[li] = vec4f(m, 0);
        workgroupBarrier();
        for (var s = 128u; s > 0u; s >>= 1u) {
          if (li < s) { sv[li] += sv[li + s]; sw[li] += sw[li + s]; sm[li] += sm[li + s]; }
          workgroupBarrier();
        }
        if (li == 0u && act) {
          let m3 = sm[0].xyz; let full = 4.18879 * pow(b.r / DX, 3.0);
          let mm = (m3.x + m3.y + m3.z) / 3.0;
          if (mm > 1.0) {
            var dv = sv[0].xyz / max(m3, vec3f(full * 0.5));
            let dw = sw[0].xyz / max(0.4 * mm * b.r * b.r, 1e-6);
            balls[bi].v = b.v + dv; balls[bi].w = b.w + clamp(dw, vec3f(-20.0), vec3f(20.0));
          }
          let wetF = clamp(f32(wet[bi]) / 256.0 / 8.0 / (full * 1.35), 0.0, 1.0);
          if (b.m.x < 0.004 && wetF >= 0.004 && b.v.y < -0.3) { balls[bi].m.z = max(b.m.z, -b.v.y); }
          balls[bi].m.x = wetF;
        }
      }`);

    // 球-球、球-壁、球-地形、球-推板碰撞与摩擦（单线程顺序求解）
    this.kBallC = K('ballC', { P, balls: RW(this.ballBuf, BA), stats: RW(this.stats, 'array<f32, 16>') }, /* wgsl */`
      fn hit(i: u32, n: vec3f, vs: vec3f, mu: f32, e: f32) {
        let b = balls[i]; let r = -n * b.r; let rv = b.v + cross(b.w, r) - vs; let vn = dot(rv, n);
        if (vn >= 0.0) { return; }
        let jn = -(1.0 + select(0.0, e, vn < -0.25)) * vn; var v = b.v + n * jn;
        let vt = rv - n * vn; let lt = length(vt);
        if (lt > 1e-5) { let t = vt / lt; let jt = min(mu * jn, lt / 3.5); v -= t * jt; balls[i].w = b.w + cross(r, -t * jt) / (0.4 * b.r * b.r); }
        balls[i].v = v; if (-vn > 0.35) { balls[i].m.w = max(balls[i].m.w, -vn); }
      }
      @compute @workgroup_size(1) fn main() {
        let n = P.nb;
        for (var i = 0u; i < n; i++) {
          if (balls[i].on < 0.5) { continue; }
          var b = balls[i];
          let sp = length(b.v); if (b.m.x > 0.05) { b.v *= exp(-P.dt * (0.10 + 0.25 * sp) * b.m.x / max(b.rho, 0.3)); b.w *= exp(-P.dt * 1.6 * b.m.x); }
          balls[i].v = b.v; balls[i].w = b.w;
        }
        for (var it = 0; it < 6; it++) {
          for (var i = 0u; i < n; i++) {
            if (balls[i].on < 0.5) { continue; }
            for (var j = i + 1u; j < n; j++) {
              if (balls[j].on < 0.5) { continue; }
              let d = balls[i].p - balls[j].p; let rr = balls[i].r + balls[j].r; let l2 = dot(d, d);
              if (l2 > rr * rr * 1.0001) { continue; }
              let l = max(sqrt(l2), 1e-5); let nn = d / l;
              let mi = balls[i].rho; let mj = balls[j].rho; let im = 1.0 / mi + 1.0 / mj;
              let ri = -nn * balls[i].r; let rj = nn * balls[j].r;
              let rv = balls[i].v + cross(balls[i].w, ri) - balls[j].v - cross(balls[j].w, rj); let vn = dot(rv, nn);
              if (vn < 0.0) {
                let J = -(1.0 + select(0.0, P.restit, vn < -0.2)) * vn / im;
                balls[i].v += nn * J / mi; balls[j].v -= nn * J / mj;
                let vt = rv - nn * vn; let lt = length(vt);
                if (lt > 1e-5) { let t = vt / lt; let jt = min(0.2 * J, lt / (3.5 * im));
                  balls[i].v -= t * jt / mi; balls[j].v += t * jt / mj;
                  balls[i].w += cross(ri, -t * jt / mi) / (0.4 * balls[i].r * balls[i].r); balls[j].w += cross(rj, t * jt / mj) / (0.4 * balls[j].r * balls[j].r); }
                if (-vn > 0.3) { balls[i].m.w = max(balls[i].m.w, -vn); }
              }
              if (it == 5) { let pen = (rr - l) * 0.5; if (pen > 0.0) { let wi = mj / (mi + mj); balls[i].p += nn * pen * wi; balls[j].p -= nn * pen * (1.0 - wi); } }
            }
            let p = balls[i].p; let r = balls[i].r;
            if (p.x - r < P.padX) { hit(i, vec3f(1, 0, 0), vec3f(P.padV, 0, 0), 0.2, 0.3); }
            if (p.x + r > LX) { hit(i, vec3f(-1, 0, 0), vec3f(0.0), 0.2, 0.4); }
            if (p.z - r < 0.0) { hit(i, vec3f(0, 0, 1), vec3f(0.0), 0.15, 0.4); }
            if (p.z + r > LZ) { hit(i, vec3f(0, 0, -1), vec3f(0.0), 0.15, 0.4); }
            let sd = sdTerrain(p); if (sd < r) { hit(i, nTerrain(p), vec3f(0.0), 0.35, 0.3); }
          }
        }
        var mx = 0.0;
        for (var i = 0u; i < n; i++) {
          if (balls[i].on < 0.5) { continue; }
          var b = balls[i];
          b.v = clamp(b.v, vec3f(-12.0), vec3f(12.0));
          b.p += b.v * P.dt;
          b.p.x = clamp(b.p.x, P.padX + b.r, LX - b.r); b.p.z = clamp(b.p.z, b.r, LZ - b.r);
          let sd = sdTerrain(b.p); if (sd < b.r) { b.p += nTerrain(b.p) * (b.r - sd) * 0.6; b.w *= exp(-P.dt * 0.5); if (dot(b.v, b.v) < 0.0016) { b.v *= exp(-P.dt * 3.0); b.w *= exp(-P.dt * 3.0); } }
          let hw = b.w * P.dt * 0.5; let q = b.q;
          b.q = normalize(q + vec4f(hw * q.w + cross(hw, q.xyz), -dot(hw, q.xyz)));
          balls[i].p = b.p; balls[i].v = b.v; balls[i].w = b.w; balls[i].q = b.q;
        }
      }`);

    // 球面速度写回网格，外推到无效面
    this.kFin = K('fin', { P, guB: R(this.guB, V4), gu: RW(this.gu, V4), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA), wet: R(this.wet, 'array<u32>') }, /* wgsl */`
      ${ballFns}
      ${WG}
        var u = guB[c];
        for (var a = 0; a < 3; a++) {
          let lo = max(vec3i(i, j, k) - select(vec3i(0), vec3i(1), vec3i(0, 1, 2) == vec3i(a)), vec3i(0));
          let x = (vec3f(f32(i), f32(j), f32(k)) + select(vec3f(0.5), vec3f(0.0), vec3i(0, 1, 2) == vec3i(a))) * DX;
          let bf = facePick(nid(lo.x, lo.y, lo.z), c, x);
          if (bf.y >= 0.0 && bf.x > 0.0) { let b = balls[i32(bf.y)]; u[a] = mix(u[a], (b.v + cross(b.w, x - b.p))[a], bf.x); }
        }
        gu[c] = u;
      }`);
    const ext = (a, b, n) => K(n, { src: R(a, V4), dst: RW(b, V4) }, /* wgsl */`
      ${WG}
        var u = src[c]; let v = u32(u.w); if (v == 7u) { dst[c] = u; return; }
        var s = vec3f(0.0); var w = vec3f(0.0);
        for (var n = 0; n < 6; n++) {
          var d = vec3i(0); d[n / 2] = select(-1, 1, (n & 1) == 1); let q = vec3i(i, j, k) + d;
          if (any(q < vec3i(0)) || q.x >= SX || q.y >= SY || q.z >= SZ) { continue; }
          let o = src[nid(q.x, q.y, q.z)]; let m = u32(o.w); let ok = vec3f(f32(m & 1u), f32((m >> 1u) & 1u), f32((m >> 2u) & 1u));
          s += o.xyz * ok; w += ok;
        }
        var nv = v;
        for (var a = 0; a < 3; a++) { if (((v >> u32(a)) & 1u) == 0u && w[a] > 0.0) { u[a] = s[a] / w[a]; nv |= 1u << u32(a); } }
        dst[c] = vec4f(u.xyz, f32(nv));
      }`);
    this.kExtA = ext(this.gu, this.guB, 'extA'); this.kExtB = ext(this.guB, this.gu, 'extB');

    const sampleFn = (name, buf) => /* wgsl */`
      fn ${name}(p: vec3f) -> vec3f {
        var r = vec3f(0.0);
        for (var a = 0; a < 3; a++) {
          let hi = vec3i(NX, NY, NZ) - select(vec3i(1), vec3i(0), vec3i(0, 1, 2) == vec3i(a));
          let gp = clamp(p / DX - select(vec3f(0.5), vec3f(0.0), vec3i(0, 1, 2) == vec3i(a)), vec3f(0.0), vec3f(hi));
          let b = min(vec3i(gp), hi - 1); let f = gp - vec3f(b); let c = nid(b.x, b.y, b.z);
          let x0 = mix(mix(${buf}[c][a], ${buf}[c + 1][a], f.x), mix(${buf}[c + SX][a], ${buf}[c + SX + 1][a], f.x), f.y);
          let e = c + SX * SY;
          let x1 = mix(mix(${buf}[e][a], ${buf}[e + 1][a], f.x), mix(${buf}[e + SX][a], ${buf}[e + SX + 1][a], f.x), f.y);
          r[a] = mix(x0, x1, f.z);
        }
        return r;
      }`;
    const phiFn = /* wgsl */`
      fn phiAt(p: vec3f) -> f32 {
        let gp = clamp(p / DX - 0.5, vec3f(0.0), vec3f(f32(NX - 1), f32(NY - 1), f32(NZ - 1)) - 0.001);
        let b = vec3i(gp); let f = gp - vec3f(b); let c = nid(b.x, b.y, b.z); let e = c + SX * SY;
        return mix(mix(mix(phi[c], phi[c + 1], f.x), mix(phi[c + SX], phi[c + SX + 1], f.x), f.y),
                   mix(mix(phi[e], phi[e + 1], f.x), mix(phi[e + SX], phi[e + SX + 1], f.x), f.y), f.z);
      }`;

    this.kG2P = K('g2p', { P, pos: RW(this.pos, V4), vel: RW(this.vel, V4), gu: R(this.gu, V4), guOld: R(this.guOld, V4), disp: R(this.disp, V4), phi: R(this.phi, F), flag: R(this.flag, 'array<u32>'), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA), foamP: RW(this.foamP, V4), foamV: RW(this.foamV, V4), cnt: RW(this.grp, AU) }, /* wgsl */`
      ${sampleFn('sNew', 'gu')} ${sampleFn('sOld', 'guOld')} ${sampleFn('sDisp', 'disp')} ${phiFn}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) {
        if (id.x >= P.np) { return; }
        let P4 = pos[id.x]; var x = P4.xyz; let v0 = vel[id.x].xyz; var v: vec3f; let hist = vel[id.x].w;
        let q0 = vec3i(x / DX);
        if (x.y >= LY - DX) { v = v0; v.y -= P.g * P.dt; x += v * P.dt; }
        else {
          let un = sNew(x); let uo = sOld(x);
          let ph = phiAt(x);
          let rel = v0 - uo; let sp = length(un);
          var pic = mix(P.picHi, P.picLo, smoothstep(0.03, 0.6, sp));
          pic = mix(pic, 0.35, P.calm * (1.0 - smoothstep(0.02, 0.25, sp)));
          v = mix(v0 + (un - uo), un, pic); v *= 1.0 - P.dt * 0.62 * P.calm;          // 停机后槽端消波材料逐渐吸收往复的余波
          if (ph > 0.75) { v = v0; v.y -= P.g * P.dt; v = mix(v, un, 0.02); }      // 孤立水滴走弹道
          let dv = v - un; let ld = length(dv); let cap = 0.6 + 0.6 * sp; if (ld > cap) { v = un + dv * (cap / ld); }
          let a = select(un, v, ph > 0.75);
          let mid = x + 0.5 * P.dt * a;
          let um = select(sNew(mid), v, ph > 0.75);
          x += P.dt * um + select(vec3f(0.0), sDisp(P4.xyz), ph <= 0.75);
          // 白水：水团相互碰撞（粒子速度与当地网格速度的差）、卷入的空气
          let seed = u32(P4.w) * 1973u + P.tick * 9277u;
          let near = smoothstep(-1.02, -0.80, ph) * (1.0 - smoothstep(0.7, 0.98, ph)) * smoothstep(1.5, 4.0, (x.x - P.padX) / DX);
          let turb = clamp((length(rel) - 0.62) / 1.5, 0.0, 1.0);
          var rate = near * turb * smoothstep(0.5, 1.8, sp) * 34.0;
          let c = nid(clamp(q0.x, 0, NX - 1), clamp(q0.y, 0, NY - 1), clamp(q0.z, 0, NZ - 1));
          let fl = flag[c];
          let up = nid(clamp(q0.x, 0, NX - 1), min(q0.y + 1, NY - 1), clamp(q0.z, 0, NZ - 1));
          if ((fl & 3u) == 1u && ph < -0.55 && (flag[up] & 1u) == 1u && phi[up] < -0.2 && sp > 0.5) { rate += 60.0 * smoothstep(0.5, 1.6, sp); }   // 空气被水体封住
          if (P.tick > 4u && hash1(seed) < 1.0 - exp(-rate * P.dt * P.foamRate)) {
            let s = atomicAdd(&cnt[0], 1u) % P.foamCap;
            let j = vec3f(hash1(seed + 1u), hash1(seed + 2u), hash1(seed + 3u)) - 0.5;
            let life = 0.7 + 2.6 * pow(hash1(seed + 4u), 2.0);
            foamP[s] = vec4f(P4.xyz + j * DX, life);
            foamV[s] = vec4f(mix(un, v0, 0.7) + j * 0.35 * length(rel), hash1(seed + 5u));
          }
        }
        // 固体约束
        let e = DX * 0.12;
        if (x.x < P.padX + e) { x.x = P.padX + e; v.x = max(v.x, P.padV); }
        if (x.x > LX - e) { x.x = LX - e; v.x = min(v.x, 0.0); }
        if (x.z < e) { x.z = e; v.z = max(v.z, 0.0); } if (x.z > LZ - e) { x.z = LZ - e; v.z = min(v.z, 0.0); }
        let sd = sdTerrain(x); if (sd < e) { let n = nTerrain(x); x += n * (e - sd); v -= n * min(dot(v, n), 0.0); }
        let q = clamp(vec3i(x / DX), vec3i(0), vec3i(NX, NY, NZ) - 1);
        let bi = i32(ballCell[nid(q.x, q.y, q.z)] & 255u) - 1;
        if (bi >= 0) { let b = balls[bi]; let d = x - b.p; let l = length(d); if (l < b.r + e) { let n = d / max(l, 1e-5); x = b.p + n * (b.r + e); let vb = b.v + cross(b.w, d); v -= n * min(dot(v - vb, n), 0.0); } }
        pos[id.x] = vec4f(x, P4.w); vel[id.x] = vec4f(v, hist);
      }`);

    this.kFoam = K('foam', { P, foamP: RW(this.foamP, V4), foamV: RW(this.foamV, V4), gu: R(this.gu, V4), phi: R(this.phi, F), ballCell: R(this.ballCell, 'array<u32>'), balls: R(this.ballBuf, BA) }, /* wgsl */`
      ${sampleFn('sNew', 'gu')} ${phiFn}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) {
        var a = foamP[id.x]; if (a.w <= 0.0) { return; }
        var x = a.xyz; var V = foamV[id.x]; var v = V.xyz; let r = V.w;
        let ph = select(phiAt(x), 2.0, x.y > LY - DX);
        if (ph > 0.55) { v.y -= P.g * P.dt; v *= exp(-P.dt * 0.5); x += v * P.dt; a.w -= P.dt * 0.35; }
        else {
          let u = sNew(x);
          if (ph < -0.8) { let rise = 0.10 + 0.22 * r; v = mix(v, u + vec3f(0.0, rise, 0.0), 1.0 - exp(-P.dt * 14.0)); x += v * P.dt; a.w -= P.dt * 0.45; }
          else {
            v = u; x += u * P.dt;
            let h = DX; let gr = vec3f(phiAt(x + vec3f(h, 0, 0)) - phiAt(x - vec3f(h, 0, 0)), phiAt(x + vec3f(0, h, 0)) - phiAt(x - vec3f(0, h, 0)), phiAt(x + vec3f(0, 0, h)) - phiAt(x - vec3f(0, 0, h)));
            let l = length(gr); if (l > 0.2) { x -= gr / l * clamp(ph + 0.1, -0.5, 0.5) * DX * min(1.0, P.dt * 14.0); }
            a.w -= P.dt * (0.75 + 0.5 * r);
          }
        }
        let e = DX * 0.1;
        x.x = clamp(x.x, P.padX + e, LX - e); x.z = clamp(x.z, e, LZ - e);
        let sd = sdTerrain(x); if (sd < e) { x += nTerrain(x) * (e - sd); v *= 0.5; }
        let q = clamp(vec3i(x / DX), vec3i(0), vec3i(NX, NY, NZ) - 1);
        let bi = i32(ballCell[nid(q.x, q.y, q.z)] & 255u) - 1;
        if (bi >= 0) { let b = balls[bi]; let d = x - b.p; let l = length(d); if (l < b.r) { x = b.p + d / max(l, 1e-5) * (b.r + 0.001); } }
        foamP[id.x] = vec4f(x, a.w); foamV[id.x] = vec4f(v, r);
      }`);

    // 按 4³ 块重排粒子，提升访存局部性
    const brick = `fn bk(p: vec3f) -> u32 { let q = clamp(vec3i(p / (DX * 4.0)), vec3i(0), vec3i(${B4[0] - 1}, ${B4[1] - 1}, ${B4[2] - 1})); return u32(q.x + ${B4[0]} * (q.y + ${B4[1]} * q.z)); }`;
    this.kCnt = K('cnt', { P, pos: R(this.pos, V4), cnt: RW(this.cnt, AU) }, `${brick}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x < P.np) { atomicAdd(&cnt[bk(pos[id.x].xyz)], 1u); } }`);
    this.kScan1 = K('scan1', { cnt: R(this.cnt, 'array<u32>'), off: RW(this.off, 'array<u32>'), grp: RW(this.grpB = g.buffer('grpB', 1024), 'array<u32>') }, /* wgsl */`
      @compute @workgroup_size(1) fn main(@builtin(workgroup_id) w: vec3u) { var s = 0u; for (var i = w.x * 256u; i < min(w.x * 256u + 256u, ${NBR}u); i++) { off[i] = s; s += cnt[i]; } grp[w.x] = s; }`);
    this.kScan2 = K('scan2', { grp: RW(this.grpB, 'array<u32>') }, `@compute @workgroup_size(1) fn main() { var s = 0u; for (var i = 0u; i < 256u; i++) { let t = grp[i]; grp[i] = s; s += t; } }`);
    this.kScan3 = K('scan3', { off: RW(this.off, 'array<u32>'), grp: R(this.grpB, 'array<u32>') }, `@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x < ${NBR}u) { off[id.x] += grp[id.x / 256u]; } }`);
    this.kScat = K('scat', { P, pos: R(this.pos, V4), vel: R(this.vel, V4), posB: RW(this.posB, V4), velB: RW(this.velB, V4), off: RW(this.off, AU) }, `${brick}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x < P.np) { let p = pos[id.x]; let d = atomicAdd(&off[bk(p.xyz)], 1u); posB[d] = p; velB[d] = vel[id.x]; } }`);

    // 平均水位、白水量等统计
    this.kStat = K('stat', { P, dens: R(this.dens, F), foamP: R(this.foamP, V4), stats: RW(this.stats, 'array<f32, 16>') }, /* wgsl */`
      var<workgroup> a: array<f32, 256>; var<workgroup> n: array<f32, 256>; var<workgroup> m: array<f32, 256>;
      @compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
        var s = 0.0; var c = 0.0; var mx = 0.0;
        for (var t = 0; t < 4; t++) { let q = i32(li) * 4 + t; let i = 60 + (q % 32) * 6; let k = 2 + (q / 32) * 2; if (k >= NZ) { continue; }
          var h = 0.0; for (var j = 0; j < NY; j++) { let d = dens[nid(i, j, k)]; h += select(clamp(d, 0.0, 1.0), 1.0, d < 0.0); if (d > 0.5) { mx = max(mx, f32(j + 1)); } }
          s += h * DX; c += 1.0; }
        a[li] = s; n[li] = c; m[li] = mx;
        workgroupBarrier();
        if (li == 0u) { var S = 0.0; var N = 0.0; var M = 0.0; for (var i = 0; i < 256; i++) { S += a[i]; N += n[i]; M = max(M, m[i]); } stats[0] = S / N; stats[1] = M * DX; stats[2] = P.padX; stats[3] = P.padV; }
        var f = 0.0; for (var q = li * 8u; q < P.foamCap; q += 2048u) { if (foamP[q].w > 0.0) { f += 1.0; } } a[li] = f;
        workgroupBarrier();
        if (li == 0u) { var S = 0.0; for (var i = 0; i < 256; i++) { S += a[i]; } stats[4] = S * 8.0; }
      }`);
  }

  // ---------- 状态 ----------
  reset() {
    const e = this.g.device.createCommandEncoder();
    e.copyBufferToBuffer(this.pos0, 0, this.pos, 0, this.np * 16);
    for (const b of [this.vel, this.prs, this.prsD, this.foamP, this.foamV, this.flag, this.stats, this.grp, this.gu, this.ballBuf]) e.clearBuffer(b);
    if (!this.openDone) { const p = e.beginComputePass(); this.kOpen.run(p, ...this.disp3); p.end(); this.openDone = true; }
    this.g.queue.submit([e.finish()]);
    this.nb = 0; this.tick = 0; this.time = 0; this.balls.fill(0);
    this.wave.phase = 0; this.wave.env = 0; this.wave.on = false; this.padX = PADDLE0; this.padV = 0; this.calm = 0;
  }

  setBall(i, { p, v = [0, 0, 0], rho, group, w = [0, 0, 0], q = [0, 0, 0, 1] }) {
    const o = i * 20, b = this.balls;
    b.set([...p, RB, ...v, rho, ...w, 1, ...q, 0, group, 0, 0], o);
    this.g.write(this.ballBuf, b.subarray(o, o + 20), i * 80);
    this.nb = Math.max(this.nb, i + 1);
  }
  removeAll() { this.balls.fill(0); this.g.write(this.ballBuf, this.balls); this.nb = 0; }
  setDensity(group, rho, groups) {
    for (let i = 0; i < this.nb; i++) if (groups[i] === group) this.g.write(this.ballBuf, new Float32Array([rho]), i * 80 + 28);
  }

  // 造浪机：推板行程由幅度决定，启停带包络
  advancePaddle(dt) {
    const w = this.wave;
    w.env += ((w.on ? 1 : 0) - w.env) * (1 - Math.exp(-dt / (w.on ? 0.35 : 0.45)));
    if (!w.on && w.env < 0.004) w.env = 0;
    w.phase += dt * 2 * Math.PI / w.period;
    if (w.env === 0) w.phase = 0;
    const S = 0.02 + 0.185 * w.amp;
    const target = PADDLE0 + S * w.env * (Math.sin(w.phase) * 1.0 - 0.12 * Math.cos(2 * w.phase) + 0.12);
    this.padV = Math.max(-2.2, Math.min(2.2, (target - this.padX) / dt));
    this.padX += this.padV * dt;
  }

  // 推进一个 dt（调用方保证 dt ≤ 1/110）
  step(dt) {
    const g = this.g, P = this.P;
    this.advancePaddle(dt);
    this.tick++; this.time += dt;
    P.u[0] = this.np; P.u[1] = this.nb; P.u[2] = this.tick; P.u[3] = FOAM_CAP;
    P.f[4] = dt; P.f[5] = 9.81; P.f[6] = this.padX; P.f[7] = this.padV;
    const pic = (t) => 1 - Math.exp(-dt / t);
    P.f[8] = pic(0.55); P.f[9] = pic(0.12); P.f[10] = 1.88; P.f[11] = 0.10;
    P.f[12] = this.time; P.f[13] = this.foamRate ?? 1; P.f[14] = 0.45; P.f[15] = this.calm || 0;
    P.flush();
    const e = g.device.createCommandEncoder();
    e.clearBuffer(this.acc); e.clearBuffer(this.ballCell); e.clearBuffer(this.wet);
    const N = Math.ceil(this.np / 256), D = this.disp3;
    const p = e.beginComputePass();
    this.kP2G.run(p, N);
    if (this.nb) { this.kBallPre.run(p, 1); this.kBallRas.run(p, this.nb); }
    this.kDens.run(p, ...D); this.kCells.run(p, ...D); this.kFaces.run(p, ...D); this.kRhs.run(p, ...D);
    const hx = Math.ceil(NX / 2 / 4), hy = Math.ceil(NY / 8), hz = Math.ceil(NZ / 8);
    for (let i = 0; i < this.iters; i++) for (let c = 0; c < 2; c++) this.kSor.run(p, hx, hy, hz, this.sorG[c]);
    for (let i = 0; i < this.itersD; i++) for (let c = 0; c < 2; c++) this.kSorD.run(p, hx, hy, hz, this.sorGD[c]);
    this.kProj.run(p, ...D);
    if (this.nb) { this.kBallF.run(p, this.nb); this.kBallC.run(p, 1); }
    this.kFin.run(p, ...D); this.kExtA.run(p, ...D); this.kExtB.run(p, ...D);
    this.kG2P.run(p, N); this.kFoam.run(p, FOAM_CAP / 256);
    this.kStat.run(p, 1);
    p.end();
    if (this.tick % 6 === 1) {
      e.clearBuffer(this.cnt);
      const q = e.beginComputePass();
      this.kCnt.run(q, N); this.kScan1.run(q, Math.ceil(NBR / 256)); this.kScan2.run(q, 1); this.kScan3.run(q, Math.ceil(NBR / 256)); this.kScat.run(q, N);
      q.end();
      e.copyBufferToBuffer(this.posB, 0, this.pos, 0, this.np * 16); e.copyBufferToBuffer(this.velB, 0, this.vel, 0, this.np * 16);
    }
    g.queue.submit([e.finish()]);
  }
}
