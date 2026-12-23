// 体积软体果冻：四面体有限元（显式积分，WebGPU 计算着色器）
// - 稳定 neo-Hookean + 节点平均体积压力，体积近似不可压且不闭锁
// - 旋转不变的 Kelvin–Voigt 黏性给出逐渐衰减的振荡
// - 断裂：低通后的 Cauchy 应力在单元公共面上的牵引力超过材料强度时起裂，裂面垂直于当时当地的
//   最大主拉应力；只有前缘仍受足够张拉时裂缝才沿该面继续扩展。没有预切碎块，
//   随后按面的连通性分裂节点，裂缝彼此贯通之处才真正分成几块
// - 不同果冻 / 碎块之间用节点邻域接触；刚球与节点交换冲量
import { U, R, RW, Block } from '../common/gpu.js';
import { SHAPES } from './mesh.js';

export const TABLE = { x: 6, z: 6 };
export const MAXJB = 8;
export const DTJ = 1e-4;
const CHECK = 6;            // 每 6 个子步检查一次断裂
const HASH = 1 << 17;

const common = /* wgsl */`
struct JP { nTet: u32, nCap: u32, nBall: u32, tick: u32, dt: f32, g: f32, damp: f32, vref: f32, tx: f32, tz: f32, brk: f32, muT: f32, rc: f32, n0: u32, pb: f32, pc: f32 };
struct Body { mu: f32, lam: f32, eta: f32, etab: f32, str: f32, rho: f32, stiff: f32, on: f32 };
struct JBall { p: vec3f, r: f32, v: vec3f, m: f32, w: vec3f, on: f32, q: vec4f, e: vec4f, s: vec4f }; // e: 台面撞击, 球碰球, 果冻冲量, 接触; s: 材质
const FS: f32 = 8388608.0; const VS: f32 = 262144.0; const IS: f32 = 268435456.0;
const FV = array<vec3u, 4>(vec3u(1,2,3), vec3u(0,3,2), vec3u(0,1,3), vec3u(0,2,1));
const NIL = 0xffffffffu;
fn h1(n: u32) -> f32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; x = (x >> 22u) ^ x; return f32(x) * 2.3283064365387e-10; }
`;

export class JellySim {
  constructor(g, assets) {
    this.g = g; this.assets = assets;
    this.P = new Block(g, 'jellyP', 16);
    this.B = new Block(g, 'jellyBodies', 4 * 8);
    this.balls = new Float32Array(MAXJB * 24);
    this.time = 0; this.sub = 0; this.nBall = 0; this.queueEv = [];
    this.nCapT = 200000; this.nCapN = 78000;
    this.bodies = [];
  }

  static async load() {
    const base = new URL('../../assets/', import.meta.url);
    const meta = await (await fetch(new URL('jelly-meshes.json', base))).json();
    const bin = await (await fetch(new URL('jelly-meshes.bin', base))).arrayBuffer();
    const m = {};
    for (const h of meta.meshes) m[h.id] = { ...h, X: new Float32Array(bin, h.x, h.nodes * 3), T: new Uint32Array(bin, h.t, h.tets * 4), A: new Int32Array(bin, h.a, h.tets * 4) };
    return { a: meta.a, meshes: m };
  }

  init() {
    const g = this.g, T = this.nCapT, N = this.nCapN;
    const b = (n, s) => (this[n] = g.buffer('j.' + n, s));
    b('pos', N * 16); b('vel', N * 16); b('rest', N * 16); b('acc', N * 16); b('v0', N * 4); b('nflag', N * 4);
    b('tet', T * 16); b('orig', T * 16); b('adj', T * 16); b('dm', T * 48); b('state', T * 4); b('sig', T * 32); b('tmax', T * 8); b('ej', T * 4);
    b('cpA', T * 32); b('ciA', T * 8); b('cpB', T * 32); b('ciB', T * 8);
    b('label', T * 16); b('newId', T * 16); b('nmin', N * 4); b('dirty', N * 4); b('cnt', 64);
    b('fragW', T * 4); b('fragP', T * 4); b('nfrag', N * 4); b('fsz', T * 4);
    b('head', HASH * 4); b('next', N * 4); b('cellK', N * 4);
    b('slp', 64); b('ball', MAXJB * 96); b('bacc', MAXJB * 32);
    b('stat', 512);
    b('onode', N * 4); b('gap', N * 32); b('snapPos', N * 16); b('snapVel', N * 16);
    b('faces', T * 4 * 2); b('nrm', N * 32); b('smooth', N * 16); this.faceArgs = g.buffer('faceArgs', 32, GPUBufferUsage.INDIRECT);
    this.args = g.buffer('j.args', 96, GPUBufferUsage.INDIRECT); this.box = g.buffer('j.box', 128);
    this.kernels();
  }

  kernels() {
    const g = this.g, P = U(this.P.buf, 'JP'), B = U(this.B.buf, 'array<Body, 4>');
    const V4 = 'array<vec4f>', VU = 'array<vec4u>', VI = 'array<vec4i>', AI = 'array<atomic<i32>>', AU = 'array<atomic<u32>>', AR = 'array<u32>', BA = `array<JBall, ${MAXJB}>`;
    const K = (n, b, c) => g.kernel('jelly.' + n, b, c, common);
    const TW = '@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { let t = id.x; if (t >= P.nTet) { return; }';
    const NW = '@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { let n = id.x; if (n >= P.nCap) { return; }';
    const defF = /* wgsl */`
      fn Dm(t: u32) -> mat3x3f { return mat3x3f(dm[t * 3u].xyz, dm[t * 3u + 1u].xyz, dm[t * 3u + 2u].xyz); }
      fn Fof(t: u32) -> mat3x3f { let q = tet[t]; let x0 = pos[q.x].xyz; return mat3x3f(pos[q.y].xyz - x0, pos[q.z].xyz - x0, pos[q.w].xyz - x0) * Dm(t); }`;

    // 单元体积比 → 节点平均
    this.kVol = K('vol', { P, slp: R(this.slp, AR), tet: R(this.tet, VU), pos: R(this.pos, V4), dm: R(this.dm, V4), ej: RW(this.ej, 'array<f32>'), acc: RW(this.acc, AI) }, /* wgsl */`
      ${defF}
      ${TW}
        if (slp[u32(dm[t * 3u + 1u].w)] == 1u) { return; }
        let J = clamp(determinant(Fof(t)), -2.0, 8.0); ej[t] = J;
        let w = i32(round(J * dm[t * 3u].w / P.vref * VS)); let q = tet[t];
        for (var i = 0u; i < 4u; i++) { atomicAdd(&acc[q[i] * 4u + 3u], w); }
      }`);

    this.kForce = K('force', { P, B, slp: R(this.slp, AR), tet: R(this.tet, VU), pos: R(this.pos, V4), vel: R(this.vel, V4), dm: R(this.dm, V4), ej: R(this.ej, 'array<f32>'), v0: R(this.v0, 'array<i32>'), acc: RW(this.acc, AI) }, /* wgsl */`
      ${defF}
      ${TW}
        let q = tet[t]; let D = Dm(t); let V0 = dm[t * 3u].w; let bi = u32(dm[t * 3u + 1u].w); let mv = f32(max(min(min(v0[q.x], v0[q.y]), min(v0[q.z], v0[q.w])), 1)) / VS; let soft = dm[t * 3u + 2u].w * clamp(mv / 6.0, 0.10, 1.0);   // 断裂后质量很小的节点按比例降低体积刚度，保持显式积分稳定
        let b = B[bi]; if (b.on < 0.5 || V0 <= 0.0 || slp[bi] == 1u) { return; }
        let x0 = pos[q.x].xyz; let F = mat3x3f(pos[q.y].xyz - x0, pos[q.z].xyz - x0, pos[q.w].xyz - x0) * D;
        let u0 = vel[q.x].xyz; let Fd = mat3x3f(vel[q.y].xyz - u0, vel[q.z].xyz - u0, vel[q.w].xyz - u0) * D;
        let C = mat3x3f(cross(F[1], F[2]), cross(F[2], F[0]), cross(F[0], F[1]));
        var Jn = 0.0; for (var i = 0u; i < 4u; i++) { Jn += f32(atomicLoad(&acc[q[i] * 4u + 3u])) / f32(max(v0[q[i]], 1)); }
        let J = mix(Jn * 0.25, ej[t], 0.22);
        let I1 = dot(F[0], F[0]) + dot(F[1], F[1]) + dot(F[2], F[2]);
        let mu = b.mu * (1.0 + b.stiff * clamp(I1 - 3.0, 0.0, 14.0));
        let cc = (dot(C[0], C[0]) + dot(C[1], C[1]) + dot(C[2], C[2])) / 3.0;
        let lam = b.lam * soft / max(1.0, cc / 2.6);
        let Jd = dot(C[0], Fd[0]) + dot(C[1], Fd[1]) + dot(C[2], Fd[2]);
        let p = lam * (J - 1.0) - mu + b.etab * soft * clamp(Jd, -400.0, 400.0) / max(1.0, cc / 2.6);
        let E = transpose(Fd) * F + transpose(F) * Fd;
        let Pk = F * mu + C * p + (F * E) * (b.eta * min(1.0, 3.0 / I1));
        let H = (Pk * transpose(D)) * (-V0);
        let lim = vec3f(48.0);
        let f1 = clamp(H[0], -lim, lim); let f2 = clamp(H[1], -lim, lim); let f3 = clamp(H[2], -lim, lim);
        let i1 = vec3i(round(f1 * FS)); let i2 = vec3i(round(f2 * FS)); let i3 = vec3i(round(f3 * FS)); let i0 = -(i1 + i2 + i3);
        for (var k = 0u; k < 3u; k++) { atomicAdd(&acc[q.x * 4u + k], i0[k]); atomicAdd(&acc[q.y * 4u + k], i1[k]); atomicAdd(&acc[q.z * 4u + k], i2[k]); atomicAdd(&acc[q.w * 4u + k], i3[k]); }
      }`);

    // 节点积分、台面与球接触
    this.kNode = K('node', { P, B, slp: R(this.slp, AR), pos: RW(this.pos, V4), vel: RW(this.vel, V4), acc: RW(this.acc, 'array<vec4i>'), v0: R(this.v0, 'array<i32>'), ball: R(this.ball, BA), bacc: RW(this.bacc, AI) }, /* wgsl */`
      ${NW}
        let vi = v0[n]; if (vi <= 0) { return; }
        let X = pos[n]; var x = X.xyz; let U0 = vel[n]; var v = U0.xyz; var touch = max(U0.w - P.dt * 14.0, 0.0);
        let b = B[u32(X.w)]; let m = b.rho * f32(vi) / VS * P.vref;
        let a = acc[n]; acc[n] = vec4i(0);
        if (b.on < 0.5 || slp[u32(X.w)] == 1u) { return; }
        var dv0 = (vec3f(a.xyz) / FS / m) * P.dt; let ldv = length(dv0); if (ldv > 1.2) { dv0 *= 1.2 / ldv; } v += dv0; v.y -= P.g * P.dt;
        v *= exp(-P.damp * P.dt);
        let sp = length(v); if (sp > 14.0) { v *= 14.0 / sp; }
        x += v * P.dt;
        for (var i = 0u; i < P.nBall; i++) {
          let c = ball[i]; if (c.on < 0.5) { continue; }
          let d = x - c.p; let l2 = dot(d, d); let rr = c.r + 0.0006;
          if (l2 < rr * rr) {
            let l = max(sqrt(l2), 1e-5); let nn = d / l; let r = nn * c.r;
            let rv = v - c.v - cross(c.w, r); let vn = dot(rv, nn);
            x = c.p + nn * rr; touch = 1.0;
            if (vn < 0.0) {
              var dv = -vn * nn; let vt = rv - vn * nn; let lt = length(vt);
              if (lt > 1e-6) { dv -= vt * min(1.0, 0.32 * (-vn) / lt); }
              v += dv; let J = -dv * m; let T = cross(r, J);
              let Ji = vec3i(round(J * IS)); let Ti = vec3i(round(T * IS * 8.0));
              for (var k = 0u; k < 3u; k++) { atomicAdd(&bacc[i * 8u + k], Ji[k]); atomicAdd(&bacc[i * 8u + 3u + k], Ti[k]); }
              atomicAdd(&bacc[i * 8u + 6u], 1);
            }
          }
        }
        if (x.y < 0.0 && x.y > -0.05 && abs(x.x) < P.tx && abs(x.z) < P.tz) {
          x.y = 0.0;
          if (v.y < 0.0) { let dn = -v.y; v.y = 0.0; let vt = length(v.xz); if (vt > 1e-7) { let s = max(0.0, 1.0 - P.muT * dn / vt); v.x *= s; v.z *= s; } }
        }
        if (x.y < -1.6) { x.y = -1.6; v = vec3f(0.0); }
        pos[n] = vec4f(x, X.w); vel[n] = vec4f(v, touch);
      }`);

    // 刚球：重力、果冻冲量、台面、球-球
    this.kBall = K('ball', { P, ball: RW(this.ball, BA), bacc: RW(this.bacc, 'array<i32>') }, /* wgsl */`
      @compute @workgroup_size(1) fn main() {
        for (var i = 0u; i < P.nBall; i++) {
          var b = ball[i]; if (b.on < 0.5) { continue; }
          let o = i * 8u; let J = vec3f(f32(bacc[o]), f32(bacc[o + 1u]), f32(bacc[o + 2u])) / IS; let T = vec3f(f32(bacc[o + 3u]), f32(bacc[o + 4u]), f32(bacc[o + 5u])) / (IS * 8.0);
          let nc = bacc[o + 6u]; b.e = vec4f(b.e.xyz * exp(-P.dt * 40.0), b.e.w);
          for (var k = 0u; k < 8u; k++) { bacc[o + k] = 0; }
          let I = 0.4 * b.m * b.r * b.r;
          b.v += J / b.m; b.w += T / I; b.v.y -= P.g * P.dt;
          b.e.z = max(b.e.z, length(J) / P.dt); b.e.w = mix(b.e.w, f32(nc), 0.02);
          let onTab = abs(b.p.x) < P.tx + b.r * 0.3 && abs(b.p.z) < P.tz + b.r * 0.3;
          b.p += b.v * P.dt;
          if (onTab && b.p.y < b.r && b.p.y > -b.r * 0.4) {
            let r = vec3f(0.0, -b.r, 0.0);
            if (b.v.y < 0.0) {
              let vn = b.v.y; let e = select(0.0, 0.34, vn < -0.12); let jn = -(1.0 + e) * vn; b.v.y += jn;
              if (-vn > 0.10) { b.e.x = max(b.e.x, -vn); }
              let s = b.v + cross(b.w, r); let vt = vec3f(s.x, 0.0, s.z); let lt = length(vt);
              if (lt > 1e-6) { let t = vt / lt; let jt = min(0.4 * jn, lt / 3.5); b.v -= t * jt; b.w += cross(r, -t * jt) / (0.4 * b.r * b.r); }
            }
            b.p.y = max(b.p.y, b.r);
            b.w *= exp(-P.dt * 0.55); b.v.x *= exp(-P.dt * 0.35); b.v.z *= exp(-P.dt * 0.35);
            if (dot(b.v.xz, b.v.xz) < 0.0009) { b.w *= exp(-P.dt * 6.0); b.v.x *= exp(-P.dt * 6.0); b.v.z *= exp(-P.dt * 6.0); }
          }
          b.w *= exp(-P.dt * select(0.05, 0.8, nc > 0));
          let hw = b.w * P.dt * 0.5; let q = b.q; b.q = normalize(q + vec4f(hw * q.w + cross(hw, q.xyz), -dot(hw, q.xyz)));
          if (b.p.y < -2.0) { b.on = 0.0; }
          ball[i] = b;
        }
        for (var i = 0u; i < P.nBall; i++) { for (var j = i + 1u; j < P.nBall; j++) {
          if (ball[i].on < 0.5 || ball[j].on < 0.5) { continue; }
          let d = ball[i].p - ball[j].p; let rr = ball[i].r + ball[j].r; let l = length(d); if (l >= rr) { continue; }
          let n = d / max(l, 1e-6); let mi = ball[i].m; let mj = ball[j].m; let im = 1.0 / mi + 1.0 / mj;
          let ri = -n * ball[i].r; let rj = n * ball[j].r;
          let rv = ball[i].v + cross(ball[i].w, ri) - ball[j].v - cross(ball[j].w, rj); let vn = dot(rv, n);
          if (vn < 0.0) {
            let Jn = -(1.0 + select(0.0, 0.62, vn < -0.1)) * vn / im; let vt = rv - n * vn; let lt = length(vt);
            var Jv = n * Jn; if (lt > 1e-6) { Jv -= vt / lt * min(0.2 * Jn, lt / (3.5 * im)); }
            ball[i].v += Jv / mi; ball[j].v -= Jv / mj;
            ball[i].w += cross(ri, Jv) / (0.4 * mi * ball[i].r * ball[i].r); ball[j].w += cross(rj, -Jv) / (0.4 * mj * ball[j].r * ball[j].r);
            if (-vn > 0.08) { ball[i].e.y = max(ball[i].e.y, -vn); }
          }
          let pen = (rr - l); ball[i].p += n * pen * mj / (mi + mj); ball[j].p -= n * pen * mi / (mi + mj);
        } }
      }`);

    // 果冻之间 / 碎块之间的接触
    const hfn = /* wgsl */`
      fn cellOf(x: vec3f) -> vec3i { return vec3i(floor(x / P.rc)); }
      fn ckey(c: vec3i) -> u32 { return (u32(c.x + 512) & 1023u) | ((u32(c.y + 512) & 1023u) << 10u) | ((u32(c.z + 512) & 1023u) << 20u); }
      fn hashK(k: u32) -> u32 { var h = k * 2654435761u; h ^= h >> 15u; h *= 2246822519u; return (h ^ (h >> 13u)) & ${HASH - 1}u; }`;
    this.kHClear = K('hclear', { head: RW(this.head, AR) }, `@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { head[id.x] = NIL; }`);
    this.kHIns = K('hins', { P, pos: R(this.pos, V4), v0: R(this.v0, 'array<i32>'), head: RW(this.head, AU), next: RW(this.next, AR), cellK: RW(this.cellK, AR) }, `${hfn}
      ${NW} if (v0[n] <= 0) { return; } let k = ckey(cellOf(pos[n].xyz)); cellK[n] = k; next[n] = atomicExchange(&head[hashK(k)], n); }`);
    this.kHForce = K('hforce', { P, B, pos: R(this.pos, V4), vel: R(this.vel, V4), rest: R(this.rest, V4), v0: R(this.v0, 'array<i32>'), head: R(this.head, AR), next: R(this.next, AR), cellK: R(this.cellK, AR), nfrag: R(this.nfrag, AR), nflag: R(this.nflag, AR), acc: RW(this.acc, 'array<vec4i>') }, /* wgsl */`${hfn}
      ${NW}
        if (v0[n] <= 0) { return; }
        let X = pos[n]; let x = X.xyz; let v = vel[n].xyz; let c = cellOf(x); let fr = nfrag[n]; let sn = nflag[n] & 3u;
        let mn = B[u32(X.w)].rho * f32(v0[n]) / VS * P.vref;
        var f = vec3i(0);
        for (var o = 0; o < 27; o++) {
          let k = ckey(c + vec3i(o % 3, (o / 3) % 3, o / 9) - 1);
          var m = head[hashK(k)]; var it = 0;
          while (m != NIL && it < 48) {
            it++; let mm = m; m = next[m];
            if (nfrag[mm] == fr || cellK[mm] != k) { continue; }
            if (sn == 0u && (nflag[mm] & 3u) == 0u) { continue; }
            let Y = pos[mm]; let d = x - Y.xyz; let l = length(d); var r = P.rc;
            if (Y.w == X.w) { r = min(r, 0.90 * length(rest[n].xyz - rest[mm].xyz)); }
            if (l >= r || l < 1e-6) { continue; }
            let nn = d / l; let rv = v - vel[mm].xyz; let vn = dot(rv, nn);
            let my = B[u32(Y.w)].rho * f32(v0[mm]) / VS * P.vref; let me = mn * my / (mn + my);
            let fn1 = me / P.dt * 0.10 * max(0.0, min(0.02 * (r - l) / P.dt, 0.30) - vn);   // 只消去接近速度并缓慢推开，不凭空注入能量
            let vt = rv - nn * vn; let lt = length(vt);
            var F = nn * fn1; if (lt > 1e-6) { F -= vt / lt * min(0.25 * fn1, me / P.dt * 0.2 * lt); }
            f += vec3i(round(clamp(F, vec3f(-24.0), vec3f(24.0)) * FS));
          }
        }
        acc[n] += vec4i(f, 0);
      }`);

    // ---------- 断裂 ----------
    this.kStress = K('stress', { P, B, slp: R(this.slp, AR), tet: R(this.tet, VU), pos: R(this.pos, V4), dm: R(this.dm, V4), ej: R(this.ej, 'array<f32>'), v0: R(this.v0, 'array<i32>'), acc: R(this.acc, 'array<vec4i>'), sig: RW(this.sig, V4) }, /* wgsl */`
      ${defF}
      ${TW}
        let bi = u32(dm[t * 3u + 1u].w); let b = B[bi]; if (b.on < 0.5 || slp[bi] == 1u) { return; }
        let F = Fof(t); let I1 = dot(F[0], F[0]) + dot(F[1], F[1]) + dot(F[2], F[2]);
        let mu = b.mu * (1.0 + b.stiff * clamp(I1 - 3.0, 0.0, 14.0)); let J = max(ej[t], 0.15);
        let Bm = F * transpose(F) * (mu / J);
        let q = tet[t]; var Jn = 0.0; for (var i = 0u; i < 4u; i++) { Jn += f32(acc[q[i]].w) / f32(max(v0[q[i]], 1)); }
        let p = clamp(b.lam * (Jn * 0.25 - 1.0), -4e5, b.str * 0.8) - mu;
        let s0 = vec4f(Bm[0][0] + p, Bm[1][1] + p, Bm[2][2] + p, 0.0); let s1 = vec4f(Bm[1][0], Bm[2][0], Bm[2][1], 0.0);
        sig[t * 2u] = mix(sig[t * 2u], s0, 0.30); sig[t * 2u + 1u] = mix(sig[t * 2u + 1u], s1, 0.30);
      }`);

    // 裂缝以 (法向, 位置, 编号, 距离) 记录在单元上：每个单元记住最近的两条裂缝。
    // 裂面取起裂处最大主拉应力的垂面，材料的不匀使它微微起伏。
    const crackWGSL = /* wgsl */`
      const HM: u32 = 14u;                                     // 裂缝两侧应力释放（遮蔽）区的宽度，按单元层数计
      fn warp(X: vec3f) -> vec3f { return 0.0065 * sin(X.yzx * vec3f(39.0, 33.0, 36.0) + X.zxy * 17.0 + vec3f(1.3, 4.1, 2.2)) + 0.0016 * sin(X.zxy * vec3f(131.0, 117.0, 124.0) + vec3f(0.7, 2.9, 5.0)); }
      fn phi(pl: vec4f, X: vec3f) -> f32 { return dot(pl.xyz, X + warp(X)) - pl.w; }
      fn cen(t: u32) -> vec3f { let q = tet[t]; return (rest[q.x].xyz + rest[q.y].xyz + rest[q.z].xyz + rest[q.w].xyz) * 0.25; }`;
    const crit = /* wgsl */`${defF}${crackWGSL}
      fn sigOf(t0: u32, t1: u32) -> mat3x3f { let a = (sig[t0 * 2u] + sig[t1 * 2u]) * 0.5; let b = (sig[t0 * 2u + 1u] + sig[t1 * 2u + 1u]) * 0.5; return mat3x3f(a.x, b.x, b.y, b.x, a.y, b.z, b.y, b.z, a.z); }
      fn eq(S: mat3x3f, n: vec3f) -> f32 { let tr = S * n; let tn = dot(tr, n); if (tn <= 0.0) { return 0.0; } let ts = length(tr - n * tn); return sqrt(tn * tn + 0.45 * ts * ts); }
      fn weakAt(X: vec3f, h: u32) -> f32 { let w = X * vec3f(69.0, 93.0, 81.0); return (1.0 + 0.20 * (sin(w.x + 1.7 * sin(w.z)) * sin(w.y * 0.7 + 1.1) + sin(w.z * 1.3 + w.x * 0.6))) * (0.94 + 0.12 * h1(h)); }   // 材料强弱不匀
      fn sharedFace(t0: u32, t1: u32) -> u32 { let a = adj[t0]; for (var k = 0u; k < 4u; k++) { if (a[k] == i32(t1)) { return k; } } return 0u; }
      // 起裂：t0 < t1 的公共面 kf（求值顺序固定，两侧结果逐位一致）
      fn nucleate(t0: u32, t1: u32, kf: u32) -> f32 {
        let q = tet[t0]; let f = FV[kf]; let a = q[f.x]; let b = q[f.y]; let c = q[f.z]; let nf = vec3u(nflag[a], nflag[b], nflag[c]);
        let nr = cross(pos[b].xyz - pos[a].xyz, pos[c].xyz - pos[a].xyz); let ln = length(nr); if (ln < 1e-9) { return 0.0; }
        let e = eq(sigOf(t0, t1), nr / ln); if (e <= 0.0) { return 0.0; }
        let ns = min(nf.x & 1u, 1u) + min(nf.y & 1u, 1u) + min(nf.z & 1u, 1u); let touch = max(vel[a].w, max(vel[b].w, vel[c].w));
        var k = 2.6;                                             // 内部起裂最难，受击表面最先
        if (ns >= 2u) { k = select(1.7, 1.0, touch > 0.05); } else if (ns == 1u) { k = select(2.0, 1.3, touch > 0.05); }
        let i0 = ciA[t0].x; let i1 = ciA[t1].x;
        if (i0 != 0u || i1 != 0u) { let h = min(select(31u, i0 & 31u, i0 != 0u), select(31u, i1 & 31u, i1 != 0u)); k = max(k, mix(5.0, 2.4, f32(min(h, HM)) / f32(HM))); }  // 裂缝旁应力已释放
        return e / (B[u32(dm[t0 * 3u + 1u].w)].str * k * weakAt((rest[a].xyz + rest[b].xyz + rest[c].xyz) / 3.0, t0 * 31u + t1 * 17u));
      }
      fn nucOf(t: u32, k: u32) -> f32 { let nb = adj[t][k]; if (nb < 0 || ((state[t] >> k) & 1u) == 1u) { return 0.0; } let u = u32(nb); let t0 = min(t, u); let t1 = max(t, u); return nucleate(t0, t1, select(sharedFace(t0, t1), k, t0 == t)); }`;
    const fb = { P, B, tet: R(this.tet, VU), adj: R(this.adj, VI), pos: R(this.pos, V4), vel: R(this.vel, V4), dm: R(this.dm, V4), sig: R(this.sig, V4), nflag: R(this.nflag, AR), rest: R(this.rest, V4), ciA: R(this.ciA, 'array<vec2u>') };
    this.kTmax = K('tmax', { ...fb, state: R(this.state, AR), tmax: RW(this.tmax, 'array<vec2f>'), cnt: RW(this.cnt, AU), slp: R(this.slp, AR) }, /* wgsl */`${crit}
      ${TW} let bi = u32(dm[t * 3u + 1u].w); if (B[bi].on < 0.5 || slp[bi] == 1u) { tmax[t] = vec2f(0.0); return; }
        var m = 0.0; var c = 0.0; for (var k = 0u; k < 4u; k++) { m = max(m, nucOf(t, k)); if (adj[t][k] >= 0 && ((state[t] >> k) & 1u) == 0u) { c += 1.0; } } tmax[t] = vec2f(m, c);
        if (m > 1.0 && c > 1.5 && atomicLoad(&cnt[3]) >= atomicLoad(&cnt[12u + bi])) { atomicMax(&cnt[4u + bi], bitcast<u32>(m)); } }`);
    this.kBreak = K('break', { ...fb, cpA: R(this.cpA, V4), cpB: RW(this.cpB, V4), ciB: RW(this.ciB, 'array<vec2u>'), state: RW(this.state, AR), tmax: R(this.tmax, 'array<vec2f>'), dirty: RW(this.dirty, AU), cnt: RW(this.cnt, AU) }, /* wgsl */`${crit}
      ${TW}
        var id2 = ciA[t]; var p0 = cpA[t * 2u]; var p1 = cpA[t * 2u + 1u]; let me = tmax[t]; let bi = u32(dm[t * 3u + 1u].w); let b = B[bi];
        let best = atomicLoad(&cnt[4u + bi]); let tick = atomicLoad(&cnt[3]);
        if (b.on > 0.5 && me.y > 1.5 && (id2.x != 0u || (best != 0u && bitcast<u32>(me.x) == best))) {
          let Ct = cen(t); let q = tet[t];
          for (var k = 0u; k < 4u; k++) {
            let nb = adj[t][k]; if (nb < 0 || ((state[t] >> k) & 1u) == 1u) { continue; } let u = u32(nb); if (tmax[u].y < 1.5) { continue; }
            let f = FV[k]; let na = q[f.x]; let nb2 = q[f.y]; let nc = q[f.z]; let t0 = min(t, u); let t1 = max(t, u);
            var hit = 0u; var pl = vec4f(0.0);
            // 扩展：该面跨在某条裂缝的延伸面上，且有一条边已在裂缝前缘
            let ck = ((nflag[na] >> 1u) & 1u) + ((nflag[nb2] >> 1u) & 1u) + ((nflag[nc] >> 1u) & 1u);
            if (ck >= 2u) {
              let Cu = cen(u); let S = sigOf(t0, t1); let F0 = Fof(t0); let Cf = mat3x3f(cross(F0[1], F0[2]), cross(F0[2], F0[0]), cross(F0[0], F0[1]));
              for (var s = 0u; s < 4u; s++) {
                let tt = select(t1, t0, s < 2u); let ci = ciA[tt][s & 1u]; if (ci == 0u || (ci & 31u) > 3u) { continue; } let pc = cpA[tt * 2u + (s & 1u)];
                if (phi(pc, Ct) * phi(pc, Cu) > 0.0) { continue; }
                let nn = Cf * pc.xyz; let c = eq(S, nn / max(length(nn), 1e-6)) / (b.str * P.pb * weakAt((Ct + Cu) * 0.5, t0 * 31u + t1 * 17u));   // 裂尖应力集中
                if (c > 1.0 && h1(t0 * 131u + t1 * 71u + tick * 7919u) < clamp(0.16 + 0.22 * (c - 1.0), 0.0, 0.75)) { hit = ci | 31u; pl = pc; break; }      // 扩展速度随超载增大
              }
            }
            // 起裂：每次检查每块果冻只在最危险处开一条新缝
            if (hit == 0u && best != 0u && bitcast<u32>(me.x) == best) {
              let c = nucOf(t, k);
              if (bitcast<u32>(c) == best) {
                let S = sigOf(t0, t1); let sh = abs(S[0][0]) + abs(S[1][1]) + abs(S[2][2]) + abs(S[1][0]) + abs(S[2][0]) + abs(S[2][1]); let M = S + mat3x3f(sh, 0.0, 0.0, 0.0, sh, 0.0, 0.0, 0.0, sh);
                let q0 = tet[t0]; let ff = FV[sharedFace(t0, t1)]; let xa = pos[q0[ff.x]].xyz; var n = normalize(cross(pos[q0[ff.y]].xyz - xa, pos[q0[ff.z]].xyz - xa)); for (var i = 0; i < 24; i++) { n = normalize(M * n); }
                let F0 = Fof(t0); let nr = normalize(vec3f(dot(F0[0], n), dot(F0[1], n), dot(F0[2], n))); let X = (rest[na].xyz + rest[nb2].xyz + rest[nc].xyz) / 3.0;
                let X0 = (rest[q0[ff.x]].xyz + rest[q0[ff.y]].xyz + rest[q0[ff.z]].xyz) / 3.0; pl = vec4f(nr, dot(nr, X0 + warp(X0))); hit = ((t0 + 1u) << 5u) | 31u; atomicAdd(&cnt[8], 1u); atomicStore(&cnt[12u + bi], tick + 14u);
              }
            }
            if (hit != 0u) {
              state[t] |= 1u << k; atomicStore(&dirty[na], 1u); atomicStore(&dirty[nb2], 1u); atomicStore(&dirty[nc], 1u); atomicAdd(&cnt[0], 1u); atomicAdd(&cnt[1], 1u);
              let v = hit & ~31u; if ((id2.x & ~31u) != v) { id2.y = id2.x; p1 = p0; } id2.x = v; p0 = pl;
            }
          }
        }
        ciB[t] = id2; cpB[t * 2u] = p0; cpB[t * 2u + 1u] = p1;
      }`);
    // 裂缝信息向周围单元传开（前缘据此延伸，两侧据此遮蔽）
    const prop = (n, a, b) => K('prop' + n, { P, adj: R(this.adj, VI), state: R(this.state, AR), pa: R(this['cp' + a], V4), ia: R(this['ci' + a], 'array<vec2u>'), pb: RW(this['cp' + b], V4), ib: RW(this['ci' + b], 'array<vec2u>') }, /* wgsl */`
      const HM: u32 = 14u; var<private> s: vec2u; var<private> p: array<vec4f, 2>;
      fn less(a: u32, b: u32) -> bool { return a != 0u && (b == 0u || (a & 31u) < (b & 31u) || ((a & 31u) == (b & 31u) && a < b)); }
      fn put(c: u32, q: vec4f) {
        if (c == 0u) { return; } let id = c >> 5u;
        if ((s.x >> 5u) == id) { if (less(c, s.x)) { s.x = c; p[0] = q; } return; }
        if ((s.y >> 5u) == id) { if (!less(c, s.y)) { return; } if (less(c, s.x)) { s.y = s.x; p[1] = p[0]; s.x = c; p[0] = q; } else { s.y = c; p[1] = q; } return; }
        if (less(c, s.x)) { s.y = s.x; p[1] = p[0]; s.x = c; p[0] = q; } else if (less(c, s.y)) { s.y = c; p[1] = q; }
      }
      ${TW} s = ia[t]; p[0] = pa[t * 2u]; p[1] = pa[t * 2u + 1u];
        for (var k = 0u; k < 4u; k++) { let nb = adj[t][k]; if (nb < 0 || ((state[t] >> k) & 1u) == 1u) { continue; } let u = u32(nb); let c = ia[u];
          if (c.x != 0u && (c.x & 31u) < HM) { put(c.x + 1u, pa[u * 2u]); } if (c.y != 0u && (c.y & 31u) < HM) { put(c.y + 1u, pa[u * 2u + 1u]); } }
        ib[t] = s; pb[t * 2u] = p[0]; pb[t * 2u + 1u] = p[1]; }`);
    this.kPBA = prop('BA', 'B', 'A'); this.kPAB = prop('AB', 'A', 'B');
    // 各果冻包围盒：有断裂或盒子靠近时才启用接触计算
    this.kBox0 = K('box0', { box: RW(this.box, 'array<i32>') }, `@compute @workgroup_size(1) fn main() { for (var b = 0; b < 4; b++) { for (var k = 0; k < 3; k++) { box[b * 8 + k] = 1000000; box[b * 8 + 4 + k] = -1000000; } box[b * 8 + 3] = 0; } }`);
    this.kBox1 = K('box1', { P, pos: R(this.pos, V4), vel: R(this.vel, V4), v0: R(this.v0, 'array<i32>'), box: RW(this.box, AI) }, `
      ${NW} if (v0[n] <= 0) { return; } let b = u32(pos[n].w) * 8u; let x = pos[n].xyz; for (var k = 0u; k < 3u; k++) { atomicMin(&box[b + k], i32(x[k] * 10000.0)); atomicMax(&box[b + 4u + k], i32(x[k] * 10000.0)); } atomicMax(&box[b + 3u], i32(length(vel[n].xyz) * 100000.0)); }`);
    this.kArgs = K('args', { P, ball: R(this.ball, BA), slp: RW(this.slp, AR), cnt: RW(this.cnt, AR), box: R(this.box, 'array<i32>'), args: RW(this.args, AR) }, /* wgsl */`
      fn put(i: u32, g: u32) { args[i * 4u] = g; args[i * 4u + 1u] = 1u; args[i * 4u + 2u] = 1u; }
      @compute @workgroup_size(1) fn main() {
        let any = cnt[0] > 0u; let ever = cnt[1] > 0u; cnt[0] = 0u; cnt[3] += 1u; for (var i = 4u; i < 8u; i++) { cnt[i] = 0u; }
        let nT = (P.nTet + 255u) / 256u; let nN = (min(P.nCap, P.n0 + cnt[2]) + 255u) / 256u;
        var touch = ever;
        for (var a = 0; a < 4; a++) { for (var b = a + 1; b < 4; b++) { var o = true; for (var k = 0; k < 3; k++) { if (box[a * 8 + k] > box[b * 8 + 4 + k] + 260 || box[b * 8 + k] > box[a * 8 + 4 + k] + 260) { o = false; } } touch = touch || o; } }
        // 休眠：整块果冻足够久几乎不动、周围也没有球或别的活动果冻时停止求解；有物体靠近立即唤醒
        for (var a = 0; a < 4; a++) {
          var near = false;
          for (var i = 0u; i < P.nBall; i++) { let c = ball[i]; if (c.on < 0.5) { continue; } var o = true; let m = c.r + 0.02 + length(c.v) * 0.004; for (var k = 0; k < 3; k++) { let lo = f32(box[a * 8 + k]) * 1e-4 - m; let hi = f32(box[a * 8 + 4 + k]) * 1e-4 + m; if (c.p[k] < lo || c.p[k] > hi) { o = false; } } near = near || o; }
          for (var b = 0; b < 4; b++) { if (b == a || slp[b] == 1u) { continue; } var o = true; for (var k = 0; k < 3; k++) { if (box[a * 8 + k] > box[b * 8 + 4 + k] + 260 || box[b * 8 + k] > box[a * 8 + 4 + k] + 260) { o = false; } } near = near || (o && box[b * 8 + 3] > 2500); }
          if (near || box[a * 8 + 3] > 700) { slp[4 + a] = 0u; slp[a] = 0u; } else { slp[4 + a] += 1u; if (slp[4 + a] > 40u) { slp[a] = 1u; } }
        }
        put(0u, select(0u, nT, any)); put(1u, select(0u, nN, any)); put(2u, select(0u, nN, touch)); put(3u, select(0u, ${HASH / 256}u, touch)); put(4u, select(0u, nT, ever)); put(5u, nN);
      }`);
    this.kZero = K('zero', { P, acc: RW(this.acc, 'array<vec4i>') }, `${NW} acc[n] = vec4i(0); }`);
    const CB = { P, tet: R(this.tet, VU), orig: R(this.orig, VU), adj: R(this.adj, VI), state: R(this.state, AR), dirty: R(this.dirty, AR) };
    this.kL0 = K('l0', { P, tet: R(this.tet, VU), dirty: R(this.dirty, AR), label: RW(this.label, AR), nmin: RW(this.nmin, AR) }, `
      ${TW} let q = tet[t]; for (var i = 0u; i < 4u; i++) { label[t * 4u + i] = select(NIL, t * 4u + i, dirty[q[i]] == 1u); if (dirty[q[i]] == 1u) { nmin[q[i]] = NIL; } } }`);
    this.kL1 = K('l1', { ...CB, label: RW(this.label, AU) }, /* wgsl */`
      ${TW} let q = tet[t]; let o = orig[t];
        for (var i = 0u; i < 4u; i++) { if (dirty[q[i]] == 0u) { continue; } let c = t * 4u + i; var l = atomicLoad(&label[c]);
          for (var k = 0u; k < 4u; k++) { if (k == i || adj[t][k] < 0 || ((state[t] >> k) & 1u) == 1u) { continue; } let u = u32(adj[t][k]); let w = orig[u];
            for (var j = 0u; j < 4u; j++) { if (w[j] == o[i]) { l = min(l, atomicLoad(&label[u * 4u + j])); } } }
          atomicMin(&label[c], l); } }`);
    this.kL2 = K('l2', { P, tet: R(this.tet, VU), dirty: R(this.dirty, AR), label: R(this.label, AR), nmin: RW(this.nmin, AU) }, `
      ${TW} let q = tet[t]; for (var i = 0u; i < 4u; i++) { if (dirty[q[i]] == 1u) { atomicMin(&nmin[q[i]], label[t * 4u + i]); } } }`);
    this.kL3 = K('l3', { P, tet: R(this.tet, VU), dirty: R(this.dirty, AR), label: R(this.label, AR), nmin: R(this.nmin, AR), newId: RW(this.newId, AR), cnt: RW(this.cnt, AU), pos: RW(this.pos, V4), vel: RW(this.vel, V4), rest: RW(this.rest, V4), acc: RW(this.acc, 'array<vec4i>'), nfrag: RW(this.nfrag, AR), onode: RW(this.onode, AR) }, /* wgsl */`
      ${TW} let q = tet[t]; for (var i = 0u; i < 4u; i++) { let c = t * 4u + i; if (dirty[q[i]] == 0u || label[c] != c || nmin[q[i]] == c) { continue; }
        let n = atomicAdd(&cnt[2], 1u) + P.n0; if (n >= P.nCap) { newId[c] = q[i]; continue; }
        newId[c] = n; rest[q[i]].w = 1.0; pos[n] = pos[q[i]]; vel[n] = vel[q[i]]; rest[n] = rest[q[i]]; acc[n] = vec4i(0); nfrag[n] = nfrag[q[i]]; onode[n] = onode[q[i]]; } }`);
    this.kL4 = K('l4', { P, tet: RW(this.tet, VU), dirty: R(this.dirty, AR), label: R(this.label, AR), nmin: R(this.nmin, AR), newId: R(this.newId, AR) }, `
      ${TW} var q = tet[t]; let o = q; for (var i = 0u; i < 4u; i++) { if (dirty[o[i]] == 1u) { let l = label[t * 4u + i]; if (nmin[o[i]] != l && l != NIL) { q[i] = newId[l]; } } } tet[t] = q; }`);
    this.kM0 = K('m0', { P, v0: RW(this.v0, AR), nflag: RW(this.nflag, AR), dirty: RW(this.dirty, AR) }, `${NW} v0[n] = 0u; nflag[n] = 0u; dirty[n] = 0u; }`);
    this.kM1 = K('m1', { P, tet: R(this.tet, VU), adj: R(this.adj, VI), dm: R(this.dm, V4), state: R(this.state, AR), v0: RW(this.v0, AI), nflag: RW(this.nflag, AU) }, /* wgsl */`
      ${TW} let q = tet[t]; let w = i32(round(dm[t * 3u].w / P.vref * VS));
        for (var i = 0u; i < 4u; i++) { atomicAdd(&v0[q[i]], w); }
        for (var k = 0u; k < 4u; k++) { let bd = adj[t][k] < 0; let br = ((state[t] >> k) & 1u) == 1u; if (!bd && !br) { continue; } let f = FV[k]; let b = select(2u, 1u, bd);
          atomicOr(&nflag[q[f.x]], b); atomicOr(&nflag[q[f.y]], b); atomicOr(&nflag[q[f.z]], b); } }`);

    // 碎块连通标记（分批迭代，收敛后发布）
    this.kF0 = K('f0', { P, fragW: RW(this.fragW, AR) }, `${TW} fragW[t] = t; }`);
    this.kF1 = K('f1', { P, adj: R(this.adj, VI), state: R(this.state, AR), fragW: RW(this.fragW, AU) }, /* wgsl */`
      ${TW} var l = atomicLoad(&fragW[t]); for (var k = 0u; k < 4u; k++) { if (adj[t][k] >= 0 && ((state[t] >> k) & 1u) == 0u) { l = min(l, atomicLoad(&fragW[u32(adj[t][k])])); } } l = min(l, atomicLoad(&fragW[l])); atomicMin(&fragW[t], l); }`);
    this.kF2 = K('f2', { P, tet: R(this.tet, VU), fragW: R(this.fragW, AR), fragP: RW(this.fragP, AR), nfrag: RW(this.nfrag, AR) }, `
      ${TW} fragP[t] = fragW[t]; let q = tet[t]; for (var i = 0u; i < 4u; i++) { nfrag[q[i]] = fragW[t]; } }`);

    // 只剩几个单元的碎屑退出计算（质量可忽略）
    this.kF3 = K('f3', { P, fsz: RW(this.fsz, AR) }, `${TW} fsz[t] = 0u; }`);
    this.kF4 = K('f4', { P, fragP: R(this.fragP, AR), fsz: RW(this.fsz, AU) }, `${TW} atomicAdd(&fsz[fragP[t]], 1u); }`);
    this.kF5 = K('f5', { P, fragP: R(this.fragP, AR), fsz: R(this.fsz, AR), dm: RW(this.dm, V4) }, `${TW} if (fsz[fragP[t]] < 6u) { dm[t * 3u].w = 0.0; } }`);

    // 每个果冻的质心、包围盒、动能（镜头、反射代理、音效用）
    this.kStat0 = K('stat0', { stat: RW(this.stat, 'array<i32>') }, `@compute @workgroup_size(1) fn main() { for (var b = 0; b < 4; b++) { for (var k = 0; k < 16; k++) { stat[b * 16 + k] = 0; } for (var k = 4; k < 7; k++) { stat[b * 16 + k] = 1000000; stat[b * 16 + k + 3] = -1000000; } } }`);
    this.kStat1 = K('stat1', { P, pos: R(this.pos, V4), vel: R(this.vel, V4), rest: R(this.rest, V4), v0: R(this.v0, 'array<i32>'), stat: RW(this.stat, AI) }, /* wgsl */`
      ${NW} if (v0[n] <= 0) { return; } let b = u32(pos[n].w) * 16u; let x = pos[n].xyz; let v = vel[n].xyz; let w = f32(v0[n]) / VS / 24.0;
        for (var k = 0u; k < 3u; k++) { atomicAdd(&stat[b + k], i32(x[k] * w * 20000.0)); atomicMin(&stat[b + 4u + k], i32(x[k] * 10000.0)); atomicMax(&stat[b + 7u + k], i32(x[k] * 10000.0)); }
        atomicAdd(&stat[b + 3u], i32(w * 20000.0)); atomicAdd(&stat[b + 10u], i32(min(dot(v, v), 60.0) * w * 5000.0));
        atomicAdd(&stat[b + 11u], i32(clamp(v.y, -8.0, 8.0) * w * 5000.0)); atomicAdd(&stat[b + 12u], i32(min(length(v), 8.0) * w * 5000.0)); }`);

    // ---------- 渲染用几何 ----------
    this.kFaceList = K('facelist', { P, B, adj: R(this.adj, VI), state: R(this.state, AR), dm: R(this.dm, V4), faces: RW(this.faces, AR), fa: RW(this.faceArgs, AU) }, /* wgsl */`
      ${TW} if (B[u32(dm[t * 3u + 1u].w)].on < 0.5 || dm[t * 3u].w <= 0.0) { return; }
        for (var k = 0u; k < 4u; k++) { let bd = adj[t][k] < 0; let br = ((state[t] >> k) & 1u) == 1u; if (bd || br) { let i = atomicAdd(&fa[0], 3u) / 3u; if (i < arrayLength(&faces)) { faces[i] = t | (k << 24u) | (u32(!bd) << 28u); } } } }`);
    this.kSm0 = K('sm0', { P, pos: R(this.pos, V4), smooth_: RW(this.smooth, V4), nrm: RW(this.nrm, AR) }, `${NW} smooth_[n] = vec4f(pos[n].xyz, 0.0); for (var k = 0u; k < 8u; k++) { nrm[n * 8u + k] = 0u; } }`);
    // 裂缝张开量：同一原始节点分裂出的各份之间的最大间距。未张开的裂缝光学上仍是连续的
    this.kGap0 = K('gap0', { P, gap: RW(this.gap, 'array<vec4i>') }, `${NW} gap[n * 2u] = vec4i(2147483647); gap[n * 2u + 1u] = vec4i(-2147483647); }`);
    this.kGap1 = K('gap1', { P, pos: R(this.pos, V4), rest: R(this.rest, V4), v0: R(this.v0, 'array<i32>'), onode: R(this.onode, AR), gap: RW(this.gap, AI) }, `
      ${NW} if (v0[n] <= 0 || rest[n].w < 0.5) { return; } let o = onode[n] * 8u; let x = vec3i(round(pos[n].xyz * 1e6)); for (var k = 0u; k < 3u; k++) { atomicMin(&gap[o + k], x[k]); atomicMax(&gap[o + 4u + k], x[k]); } }`);
    this.kGap2 = K('gap2', { P, rest: R(this.rest, V4), onode: R(this.onode, AR), gap: R(this.gap, 'array<vec4i>'), sm: RW(this.smooth, V4) }, `
      ${NW} if (rest[n].w < 0.5) { return; } let o = onode[n] * 2u; sm[n].w = length(vec3f(max(gap[o + 1u].xyz - gap[o].xyz, vec3i(0)))) * 1e-6; }`);
    // 裂面节点移到裂缝曲面上（仅显示位置；两侧用同一曲面，闭合时严丝合缝）
    this.kSmP = K('smp', { P, tet: R(this.tet, VU), adj: R(this.adj, VI), state: R(this.state, AR), pos: R(this.pos, V4), rest: R(this.rest, V4), dm: R(this.dm, V4), cpA: R(this.cpA, V4), ciA: R(this.ciA, 'array<vec2u>'), nrm: RW(this.nrm, AI) }, /* wgsl */`${defF}${crackWGSL}
      ${TW} let s = state[t]; if (s == 0u) { return; } let q = tet[t]; let Ct = cen(t); let F = Fof(t);
        for (var k = 0u; k < 4u; k++) { if (((s >> k) & 1u) == 0u) { continue; } let f = FV[k]; let Cu = cen(u32(adj[t][k])); var pl = cpA[t * 2u]; if (ciA[t].y != 0u && phi(pl, Ct) * phi(pl, Cu) > 0.0) { pl = cpA[t * 2u + 1u]; } if (phi(pl, Ct) * phi(pl, Cu) > 0.0) { continue; }
          let dir = F * pl.xyz; for (var e = 0u; e < 3u; e++) { let a = q[f[e]]; let d = -dir * clamp(phi(pl, rest[a].xyz), -0.010, 0.010); for (var c = 0u; c < 3u; c++) { atomicAdd(&nrm[a * 8u + c], i32(round(clamp(d[c], -0.03, 0.03) * 1048576.0))); } atomicAdd(&nrm[a * 8u + 3u], 1); } } }`);
    this.kSmQ = K('smq', { P, sm: RW(this.smooth, V4), nrm: RW(this.nrm, 'array<i32>') }, `
      ${NW} let c = nrm[n * 8u + 3u]; if (c > 0) { sm[n] = vec4f(sm[n].xyz + vec3f(f32(nrm[n * 8u]), f32(nrm[n * 8u + 1u]), f32(nrm[n * 8u + 2u])) / 1048576.0 / f32(c), sm[n].w); } for (var k = 0u; k < 4u; k++) { nrm[n * 8u + k] = 0; } }`);
    // 裂面节点的拉普拉斯平滑（仅作用于显示位置，两侧裂面同样处理）
    this.kSm1 = K('sm1', { P, tet: R(this.tet, VU), adj: R(this.adj, VI), state: R(this.state, AR), pos: R(this.pos, V4), sm: R(this.smooth, V4), nrm: RW(this.nrm, AI) }, /* wgsl */`
      ${TW} let s = state[t]; if (s == 0u) { return; } let q = tet[t];
        for (var k = 0u; k < 4u; k++) { if (((s >> k) & 1u) == 0u) { continue; } let f = FV[k];
          for (var e = 0u; e < 3u; e++) { let a = q[f[e]]; let d = sm[q[f[(e + 1u) % 3u]]].xyz + sm[q[f[(e + 2u) % 3u]]].xyz - 2.0 * sm[a].xyz;
            for (var c = 0u; c < 3u; c++) { atomicAdd(&nrm[a * 8u + c], i32(round(d[c] * 1048576.0))); } atomicAdd(&nrm[a * 8u + 3u], 2); } } }`);
    this.kSm2 = K('sm2', { P, nflag: R(this.nflag, AR), sm: RW(this.smooth, V4), pos: R(this.pos, V4), nrm: RW(this.nrm, 'array<i32>') }, /* wgsl */`
      ${NW} let c = nrm[n * 8u + 3u]; if (c > 0) { let d = vec3f(f32(nrm[n * 8u]), f32(nrm[n * 8u + 1u]), f32(nrm[n * 8u + 2u])) / 1048576.0 / f32(c);
          let onEdge = (nflag[n] & 1u) == 1u; sm[n] = vec4f(sm[n].xyz + d * select(0.55, 0.30, onEdge), sm[n].w); }
        for (var k = 0u; k < 4u; k++) { nrm[n * 8u + k] = 0; } }`);
    this.kNrm = K('nrm', { P, faces: R(this.faces, AR), fa: R(this.faceArgs, AR), tet: R(this.tet, VU), sm: R(this.smooth, V4), nrm: RW(this.nrm, AI) }, /* wgsl */`
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x >= fa[0] / 3u) { return; } let F = faces[id.x]; let q = tet[F & 0xffffffu]; let f = FV[(F >> 24u) & 3u]; let cr = (F >> 28u) & 1u;
        let a = sm[q[f.x]].xyz; let b = sm[q[f.y]].xyz; let c = sm[q[f.z]].xyz; let n = cross(b - a, c - a) * 1e4;
        for (var e = 0u; e < 3u; e++) { let i = q[f[e]] * 8u + cr * 4u; for (var k = 0u; k < 3u; k++) { atomicAdd(&nrm[i + k], i32(clamp(n[k], -400.0, 400.0) * 262144.0)); } } }`);
  }

  // ---------- 布置 ----------
  // layout: [{ shape, x, z, rot, mu, strength, color }]
  setup(layout) {
    const g = this.g, a = this.assets.a, vref = a * a * a / 12;
    let nT = 0, nN = 0;
    for (const L of layout) { const m = this.assets.meshes[L.shape]; nT += m.tets; nN += m.nodes; }
    if (nT > this.nCapT) throw new Error('果冻单元数超出容量');
    const pos = new Float32Array(nN * 4), tet = new Uint32Array(nT * 4), adj = new Int32Array(nT * 4), dm = new Float32Array(nT * 12);
    let t0 = 0, n0 = 0;
    layout.forEach((L, bi) => {
      const m = this.assets.meshes[L.shape], c = Math.cos(L.rot || 0), s = Math.sin(L.rot || 0);
      for (let i = 0; i < m.nodes; i++) {
        const x = m.X[i * 3], y = m.X[i * 3 + 1], z = m.X[i * 3 + 2], o = (n0 + i) * 4;
        pos[o] = x * c + z * s + L.x; pos[o + 1] = y; pos[o + 2] = -x * s + z * c + L.z; pos[o + 3] = bi;
      }
      for (let i = 0; i < m.tets * 4; i++) { tet[t0 * 4 + i] = m.T[i] + n0; adj[t0 * 4 + i] = m.A[i] < 0 ? -1 : m.A[i] + t0; }
      t0 += m.tets; n0 += m.nodes;
    });
    for (let t = 0; t < nT; t++) {
      const q = [0, 1, 2, 3].map((i) => tet[t * 4 + i] * 4);
      const e = (i, k) => pos[q[i] + k] - pos[q[0] + k];
      const a1 = e(1, 0), a2 = e(1, 1), a3 = e(1, 2), b1 = e(2, 0), b2 = e(2, 1), b3 = e(2, 2), c1 = e(3, 0), c2 = e(3, 1), c3 = e(3, 2);
      const X = [b2 * c3 - b3 * c2, b3 * c1 - b1 * c3, b1 * c2 - b2 * c1], Y = [c2 * a3 - c3 * a2, c3 * a1 - c1 * a3, c1 * a2 - c2 * a1], Z = [a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1];
      const det = a1 * X[0] + a2 * X[1] + a3 * X[2], V = det / 6, o = t * 12;
      // Dm^{-1} 的列
      dm[o] = X[0] / det; dm[o + 1] = Y[0] / det; dm[o + 2] = Z[0] / det; dm[o + 3] = V;
      dm[o + 4] = X[1] / det; dm[o + 5] = Y[1] / det; dm[o + 6] = Z[1] / det; dm[o + 7] = pos[q[0] + 3];
      dm[o + 8] = X[2] / det; dm[o + 9] = Y[2] / det; dm[o + 10] = Z[2] / det;
      const S0 = [-(X[0] + Y[0] + Z[0]), -(X[1] + Y[1] + Z[1]), -(X[2] + Y[2] + Z[2])];
      const hmin = det / Math.max(Math.hypot(...X), Math.hypot(...Y), Math.hypot(...Z), Math.hypot(...S0));
      dm[o + 11] = Math.min(1, (hmin / 0.0060) ** 2);
    }
    this.nT = nT; this.nN = nN; this.vref = vref; this.layout = layout;
    this.nCap = Math.min(this.nCapN, Math.ceil(nN * 2.2));
    this.ids = Uint32Array.from({ length: this.nCap }, (_, i) => i); this.pos0 = pos; this.rest0 = pos.slice(); for (let i = 3; i < this.rest0.length; i += 4) this.rest0[i] = 0;
    g.write(this.tet, tet); g.write(this.orig, tet); g.write(this.adj, adj); g.write(this.dm, dm);
    this.tet0 = tet; this.dm0 = dm; this.settled = null;
    layout.forEach((L, i) => this.setBody(i, L, false));
    for (let i = layout.length; i < 4; i++) this.B.f.fill(0, i * 8, i * 8 + 8);
    this.B.flush();
  }

  // 材料参数：mu 剪切模量 Pa，strength 断裂强度 Pa
  setBody(i, { mu, strength, visc = 1 }, flush = true) {
    const f = this.B.f, o = i * 8;
    f[o] = mu; f[o + 1] = 3.4e5 + mu * 6; f[o + 2] = (0.0021 * mu + 3.0) * visc; f[o + 3] = 14; f[o + 4] = strength; f[o + 5] = 1040; f[o + 6] = 0.035; f[o + 7] = 1;
    this.layout[i] = { ...this.layout[i], mu, strength };
    if (flush) { this.B.flush(); this.g.write(this.slp, new Uint32Array(8)); }
  }

  _params(damp, brk, g = 9.81) {
    const P = this.P;
    P.u[0] = this.nT; P.u[1] = this.nCap; P.u[2] = this.nBall; P.u[3] = this.sub;
    P.f[4] = DTJ; P.f[5] = g; P.f[6] = damp; P.f[7] = this.vref; P.f[8] = TABLE.x; P.f[9] = TABLE.z; P.f[10] = brk; P.f[11] = 0.30; P.f[12] = 0.0082; P.u[13] = this.nN; P.f[14] = this.kTip ?? 0.13;
    P.flush();
  }

  _clearState(e) {
    for (const b of [this.slp, this.vel, this.acc, this.state, this.sig, this.tmax, this.cnt, this.dirty, this.args, this.ball, this.bacc, this.stat, this.label, this.nmin, this.ciA, this.ciB, this.cpA, this.cpB]) e.clearBuffer(b);
  }

  // 恢复初态；首次（或参数改变后）先在重力下静置
  async reset({ settle = 0.45 } = {}) {
    const g = this.g, key = JSON.stringify(this.layout);
    this.balls.fill(0); this.nBall = 0; this.time = 0; this.sub = 0; this.queueEv = [];
    g.write(this.tet, this.tet0); g.write(this.dm, this.dm0);
    let e = g.device.createCommandEncoder();
    this._clearState(e); g.queue.submit([e.finish()]);
    const need = this.settled !== key;
    if (need) { g.write(this.pos, this.pos0); } else { e = g.device.createCommandEncoder(); e.copyBufferToBuffer(this.snapPos, 0, this.pos, 0, this.nN * 16); g.queue.submit([e.finish()]); }
    g.write(this.rest, this.rest0); g.write(this.onode, this.ids);
    this._params(need ? 9 : 0, 0);
    e = g.device.createCommandEncoder(); let p = e.beginComputePass();
    this._mass(p); this._frag(p, 90);
    p.end(); g.queue.submit([e.finish()]);
    if (need) {
      const n = Math.round(settle / DTJ);
      for (let i = 0; i < n; i += 50) { e = g.device.createCommandEncoder(); p = e.beginComputePass(); for (let k = 0; k < 50; k++) this._substep(p, false, false); p.end(); g.queue.submit([e.finish()]); if (i % 400 === 0) await g.queue.onSubmittedWorkDone(); }
      e = g.device.createCommandEncoder(); e.clearBuffer(this.vel); e.copyBufferToBuffer(this.pos, 0, this.snapPos, 0, this.nN * 16); g.queue.submit([e.finish()]);
      await g.queue.onSubmittedWorkDone(); this.settled = key;
    }
    this.topoDirty = true;
  }

  _mass(p) { const N = Math.ceil(this.nCap / 256), T = Math.ceil(this.nT / 256); this.kM0.run(p, N); this.kM1.run(p, T); }
  _frag(p, n) { const T = Math.ceil(this.nT / 256); this.kF0.run(p, T); for (let i = 0; i < n; i++) this.kF1.run(p, T); this.kF2.run(p, T); }

  _substep(p, contact, balls) {
    const T = Math.ceil(this.nT / 256);
    this.kVol.run(p, T); this.kForce.run(p, T);
    if (contact) {
      if (this.sub % 3 === 0) { this.kHClear.runIndirect(p, this.args, 48); this.kHIns.runIndirect(p, this.args, 32); }
      this.kHForce.runIndirect(p, this.args, 32);
      this.kNode.runIndirect(p, this.args, 80);
    } else this.kNode.run(p, Math.ceil(this.nN / 256));
    if (balls && this.nBall) this.kBall.run(p, 1);
  }

  addBall(i, { p, v = [0, 0, 0], w = [0, 0, 0], r, m, mat = 0 }) {
    this.balls.set([...p, r, ...v, m, ...w, 1, 0, 0, 0, 1, 0, 0, 0, 0, mat, 0, 0, 0], i * 24);
    this.g.write(this.ball, this.balls.subarray(i * 24, i * 24 + 24), i * 96);
    this.nBall = Math.max(this.nBall, i + 1);
  }
  schedule(t, ball) { this.queueEv.push({ sub: Math.round(t / DTJ), ball }); this.queueEv.sort((a, b) => a.sub - b.sub); }

  // 推进到第 target 个子步
  advanceTo(target) {
    const g = this.g; let first = true;
    while (this.sub < target) {
      while (this.queueEv.length && this.queueEv[0].sub <= this.sub) { const ev = this.queueEv.shift(); this.addBall(ev.ball.i, ev.ball); first = true; }
      const nextEv = this.queueEv.length ? this.queueEv[0].sub : Infinity;
      const end = Math.min(target, this.sub + 48, nextEv);
      if (first) { this._params(0, 1); first = false; }
      const e = g.device.createCommandEncoder(), p = e.beginComputePass(), T = Math.ceil(this.nT / 256), A = this.args;
      while (this.sub < end) {
        const chk = this.sub % CHECK === 0; this.sub++;
        if (chk) {
          this.kVol.run(p, T); this.kStress.run(p, T); this.kTmax.run(p, T); this.kBreak.run(p, T);
          this.kBox0.run(p, 1); this.kBox1.run(p, Math.ceil(this.nCap / 256)); this.kArgs.run(p, 1);
          this.kPBA.runIndirect(p, A, 64); this.kPAB.runIndirect(p, A, 64); this.kPBA.runIndirect(p, A, 64);
          this.kL0.runIndirect(p, A); for (let i = 0; i < 14; i++) this.kL1.runIndirect(p, A);
          this.kL2.runIndirect(p, A); this.kL3.runIndirect(p, A); this.kL4.runIndirect(p, A);
          this.kM0.runIndirect(p, A, 16); this.kM1.runIndirect(p, A);
          this.kZero.run(p, Math.ceil(this.nCap / 256));
          const ph = ((this.sub - 1) / CHECK) % 14;
          if (ph === 0) this.kF0.runIndirect(p, A, 64); else if (ph === 13) { this.kF2.runIndirect(p, A, 64); this.kF3.runIndirect(p, A, 64); this.kF4.runIndirect(p, A, 64); this.kF5.runIndirect(p, A, 64); } else for (let i = 0; i < 6; i++) this.kF1.runIndirect(p, A, 64);
        }
        this._substep(p, true, true);
      }
      p.end(); g.queue.submit([e.finish()]);
    }
    this.time = this.sub * DTJ;
  }

  // 渲染前：表面列表、裂面平滑、法线、统计
  prepare(e) {
    this.g.write(this.faceArgs, new Uint32Array([0, 1, 0, 0]));
    const p = e.beginComputePass(), T = Math.ceil(this.nT / 256), N = Math.ceil(this.nCap / 256);
    this.kFaceList.run(p, T); this.kSm0.run(p, N);
    this.kGap0.run(p, N); this.kGap1.run(p, N); this.kGap2.run(p, N); this.kSmP.run(p, T); this.kSmQ.run(p, N); for (let i = 0; i < 2; i++) { this.kSm1.run(p, T); this.kSm2.run(p, N); }
    this.kNrm.run(p, Math.ceil(Math.min(this.nT * 2, 65535 * 256) / 256));
    this.kStat0.run(p, 1); this.kStat1.run(p, N);
    p.end();
  }
}
