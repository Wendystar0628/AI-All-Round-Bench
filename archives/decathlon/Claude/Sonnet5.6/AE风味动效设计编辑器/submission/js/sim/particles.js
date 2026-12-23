// 粒子：固定步长确定性模拟 + 快照缓存；碰撞使用当前变形网格
import { layerGeometry, meshBVH, layerContours2D } from '../geom/geometry.js';
import { fieldFromLayer } from '../geom/nodes.js';
import { evalField } from '../geom/fields.js';
import { extrudeRegions, meshBounds } from '../geom/mesh.js';
import { toRegions } from '../geom/clip.js';
import { memo } from '../geom/nodes.js';
import { polyLength, pointAtLength } from '../geom/path.js';
import { m4point, m4dir, m4invert, norm3, cross3, dot3, hash3, mulberry, DEG, hashStr, m3normal } from '../core/math.js';

export const DT = 1 / 120;
const SNAP = 60; // 每 0.5 秒一个快照
const HIST = 24; // 轨迹环形缓冲（每步一个，覆盖 0.2 秒）
const HSTEP = 2; // 每 2 步记录一次，覆盖 0.4 秒

function createState(max) {
  return {
    n: 0, max, cursor: 0,
    pos: new Float32Array(max * 3), vel: new Float32Array(max * 3), age: new Float32Array(max), life: new Float32Array(max),
    size: new Float32Array(max), alive: new Uint8Array(max), gen: new Uint8Array(max), hit: new Uint8Array(max), born: new Int32Array(max),
    hist: new Float32Array(max * HIST * 3), hlen: new Uint8Array(max), hhead: new Uint8Array(max),
    acc: {}, count: {}, spawned: 0, collisions: 0,
  };
}
function copyState(s) {
  const c = { ...s, acc: { ...s.acc }, count: { ...s.count } };
  for (const k of ['pos', 'vel', 'age', 'life', 'size', 'alive', 'gen', 'hit', 'born', 'hist', 'hlen', 'hhead']) c[k] = s[k].slice();
  return c;
}

export class Particles {
  constructor() {
    this.cache = new Map();
    this.projectHash = '';
    this.rev = -1;
  }
  // 工程内容变化时失效（拖动过程中沿用旧结果，松手后重算）
  sync(store) {
    if (this.rev === store.rev) return;
    if (store.editing && this.cache.size) return;
    this.rev = store.rev;
    const h = `${hashStr(JSON.stringify(store.project))}`;
    if (h !== this.projectHash) { this.projectHash = h; this.cache.clear(); }
  }
  clear() { this.cache.clear(); this.projectHash = ''; this.rev = -1; }

  stateAt(scene, comp, layer, t) {
    const key = `${comp.id}|${layer.id}`;
    let c = this.cache.get(key);
    const max = Math.max(10, Math.min(20000, layer.particles.maxParticles | 0 || 3000));
    if (!c) { c = { snaps: [createState(max)], cur: createState(max), geo: new Map() }; this.cache.set(key, c); }
    const target = Math.max(0, Math.floor(t / DT + 1e-6));
    if (c.cur.n > target || Math.floor(target / SNAP) > Math.floor(c.cur.n / SNAP) + 0) {
      // 从最近快照开始
      let k = Math.min(Math.floor(target / SNAP), c.snaps.length - 1);
      while (k > 0 && !c.snaps[k]) k--;
      const snap = c.snaps[k];
      if (c.cur.n > target || snap.n > c.cur.n) c.cur = copyState(snap);
    }
    while (c.cur.n < target) {
      this.step(scene, comp, layer, c.cur, c);
      if (c.cur.n % SNAP === 0) {
        const k = c.cur.n / SNAP;
        if (!c.snaps[k]) c.snaps[k] = copyState(c.cur);
      }
    }
    return c.cur;
  }

  collider(scene, comp, id, t, cache) {
    const L = comp.layers.find((l) => l.id === id);
    if (!L || !scene.active(L, t)) return null;
    const tq = Math.round(t * 60) / 60;
    let mesh = null;
    if (L.geo) { const r = layerGeometry(scene, comp, L, tq); mesh = r && r.mesh; }
    else if (L.type === 'shape' || L.type === 'text' || L.type === 'solid') {
      const contours = layerContours2D(scene, comp, L, tq);
      if (contours.length) {
        let s = 0;
        for (const ct of contours) for (const p of ct.pts) s = (s * 31 + Math.round(p[0] * 8) * 7 + Math.round(p[1] * 8)) | 0;
        mesh = memo(`collide2d|${L.id}|${s}|${L.threeD}`, () => extrudeRegions(toRegions(contours, 'nonzero'), { depth: L.threeD ? 8 : 4000, bevel: 0, sideSegments: 1, capDensity: 80, edge: 30 }));
      }
    }
    if (!mesh || !mesh.idx.length) return null;
    return { layer: L, mesh };
  }

  step(scene, comp, layer, S, cache) {
    const P = layer.particles;
    const t = S.n * DT;
    const active = scene.active(layer, t);
    const V = (path) => scene.value(comp, layer.id, `particles.${path}`, t);
    const W = scene.world(comp, layer, t);
    // 力
    const g = V('gravity'), wind = V('wind'), drag = V('drag');
    const attractors = P.attractors.map((a) => ({ p: V(`attractors.${a.id}.position`), s: V(`attractors.${a.id}.strength`), r: V(`attractors.${a.id}.radius`) }));
    const fields = P.fields.map((f) => {
      const fl = comp.layers.find((l) => l.id === f.layer);
      return fl ? { d: fieldFromLayer(scene, comp, fl, t), s: V(`fields.${f.id}.strength`) } : null;
    }).filter((f) => f && Math.abs(f.s) > 1e-6);

    // 发射
    if (active) {
      for (let ei = 0; ei < P.emitters.length; ei++) {
        const e = P.emitters[ei];
        if (e.on === false) continue;
        const EV = (k) => V(`emitters.${e.id}.${k}`);
        let n = 0;
        const inRange = t >= (e.startTime || 0) - 1e-9 && (e.endTime == null || t < e.endTime);
        if (inRange) {
          const rate = Math.max(0, EV('rate'));
          S.acc[e.id] = (S.acc[e.id] || 0) + rate * DT;
          n = Math.floor(S.acc[e.id]);
          S.acc[e.id] -= n;
        }
        for (const b of e.bursts || []) if (b.t >= t - 1e-9 && b.t < t + DT - 1e-9) n += b.count | 0;
        if (n > 0) this.emit(scene, comp, layer, S, e, ei, n, t, W, EV);
      }
    }

    // 运动与碰撞
    let any = false;
    for (let i = 0; i < S.max; i++) if (S.alive[i]) { any = true; break; }
    const colliders = [];
    if (any && P.collision.on) {
      const t1 = t + DT;
      for (const id of P.collision.colliders) {
        const c = this.collider(scene, comp, id, t, cache);
        if (!c) continue;
        const M0 = scene.world(comp, c.layer, t), M1 = scene.world(comp, c.layer, t1);
        const bvh = meshBVH(c.mesh);
        const b = bvh.bounds();
        const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
        for (const M of [M0, M1]) for (let k = 0; k < 8; k++) {
          const p = m4point(M, [k & 1 ? b[3] : b[0], k & 2 ? b[4] : b[1], k & 4 ? b[5] : b[2]]);
          for (let d = 0; d < 3; d++) { min[d] = Math.min(min[d], p[d] - 3); max[d] = Math.max(max[d], p[d] + 3); }
        }
        // 上一步的网格由时间确定性地取得（与是否跳转无关）
        const prev = this.collider(scene, comp, id, Math.max(0, t - 1 / 60), cache);
        const prevPos = prev && prev.mesh.pos !== c.mesh.pos && prev.mesh.pos.length === c.mesh.pos.length && prev.mesh.idx.length === c.mesh.idx.length ? prev.mesh.pos : null;
        colliders.push({ bvh, pos: c.mesh.pos, idx: c.mesh.idx, prevPos, M0, M1, I0: m4invert(M0), I1: m4invert(M1), N: m3normal(M1), min, max });
      }
    }
    const rest = V('collision.restitution') / 100, fric = V('collision.friction') / 100;
    const lifeScale = V('collision.lifeScale') / 100;
    const sec = P.collision.secondary ? { n: Math.round(V('collision.secondaryCount')), speed: V('collision.secondarySpeed') / 100, life: V('collision.secondaryLife') / 100 } : null;
    const dragK = Math.exp(-Math.max(0, drag) * DT);
    const secondaries = [];
    for (let i = 0; i < S.max; i++) {
      if (!S.alive[i]) continue;
      const k = i * 3;
      const px = S.pos[k], py = S.pos[k + 1], pz = S.pos[k + 2];
      let vx = S.vel[k], vy = S.vel[k + 1], vz = S.vel[k + 2];
      let ax = g[0] + wind[0], ay = g[1] + wind[1], az = (g[2] || 0) + (wind[2] || 0);
      for (const a of attractors) {
        const dx = a.p[0] - px, dy = a.p[1] - py, dz = (a.p[2] || 0) - pz;
        const d = Math.hypot(dx, dy, dz) || 1;
        const f = (a.s * Math.max(0, 1 - d / Math.max(1, a.r))) / d;
        ax += dx * f; ay += dy * f; az += dz * f;
      }
      for (const f of fields) {
        const r = evalField(f.d, [px, py, pz]);
        ax += r[1] * f.s; ay += r[2] * f.s; az += r[3] * f.s;
      }
      vx = (vx + ax * DT) * dragK; vy = (vy + ay * DT) * dragK; vz = (vz + az * DT) * dragK;
      let nx = px + vx * DT, ny = py + vy * DT, nz = pz + vz * DT;
      for (const c of colliders) {
        if (Math.max(px, nx) < c.min[0] || Math.min(px, nx) > c.max[0] || Math.max(py, ny) < c.min[1] || Math.min(py, ny) > c.max[1] || Math.max(pz, nz) < c.min[2] || Math.min(pz, nz) > c.max[2]) continue;
        // 在碰撞体局部空间做扫掠检测（含刚体运动）
        const q0 = m4point(c.I0, [px, py, pz]), q1 = m4point(c.I1, [nx, ny, nz]);
        const dx = q1[0] - q0[0], dy = q1[1] - q0[1], dz = q1[2] - q0[2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-7) continue;
        const ext = 1.2 / len;
        const h = c.bvh.intersect(q0[0], q0[1], q0[2], dx, dy, dz, 1 + ext, -1e-6);
        if (!h) continue;
        const local = c.bvh.baryPoint(h.tri, h.u, h.v, c.pos);
        let nl = c.bvh.faceNormal(h.tri, c.pos);
        if (nl[0] * dx + nl[1] * dy + nl[2] * dz > 0) nl = [-nl[0], -nl[1], -nl[2]];
        const H = m4point(c.M1, local);
        let N = norm3([c.N[0] * nl[0] + c.N[3] * nl[1] + c.N[6] * nl[2], c.N[1] * nl[0] + c.N[4] * nl[1] + c.N[7] * nl[2], c.N[2] * nl[0] + c.N[5] * nl[1] + c.N[8] * nl[2]]);
        // 表面速度：刚体运动 + 形变
        const prevLocal = c.prevPos ? c.bvh.baryPoint(h.tri, h.u, h.v, c.prevPos) : local;
        const H0 = m4point(c.M0, prevLocal);
        // 刚体部分按 M0→M1（一个步长），形变部分按上一帧网格（1/60 秒）
        const Hd = m4point(c.M1, prevLocal);
        const sx = (Hd[0] - H0[0]) / DT + (H[0] - Hd[0]) * 60, sy = (Hd[1] - H0[1]) / DT + (H[1] - Hd[1]) * 60, sz = (Hd[2] - H0[2]) / DT + (H[2] - Hd[2]) * 60;
        let rx = vx - sx, ry = vy - sy, rz = vz - sz;
        const vn = rx * N[0] + ry * N[1] + rz * N[2];
        if (vn < 0) {
          const tx = rx - vn * N[0], ty = ry - vn * N[1], tz = rz - vn * N[2];
          rx = tx * (1 - fric) - vn * N[0] * rest;
          ry = ty * (1 - fric) - vn * N[1] * rest;
          rz = tz * (1 - fric) - vn * N[2] * rest;
          S.collisions++;
          const first = !S.hit[i];
          S.hit[i] = Math.min(250, S.hit[i] + 1);
          if (first && lifeScale !== 1) {
            const remain = S.life[i] - S.age[i];
            S.life[i] = S.age[i] + remain * lifeScale;
          }
          if (first && sec && S.gen[i] === 0 && -vn > 90) secondaries.push({ p: [H[0] + N[0] * 1.5, H[1] + N[1] * 1.5, H[2] + N[2] * 1.5], v: [rx + sx, ry + sy, rz + sz], N, speed: -vn, i });
        }
        vx = rx + sx; vy = ry + sy; vz = rz + sz;
        nx = H[0] + N[0] * 0.8; ny = H[1] + N[1] * 0.8; nz = H[2] + N[2] * 0.8;
      }
      S.pos[k] = nx; S.pos[k + 1] = ny; S.pos[k + 2] = nz;
      S.vel[k] = vx; S.vel[k + 1] = vy; S.vel[k + 2] = vz;
      S.age[i] += DT;
      if (S.age[i] >= S.life[i]) { S.alive[i] = 0; continue; }
      if (S.n % HSTEP === 0) {
        const hh = (S.hhead[i] + 1) % HIST;
        S.hhead[i] = hh;
        const o = (i * HIST + hh) * 3;
        S.hist[o] = nx; S.hist[o + 1] = ny; S.hist[o + 2] = nz;
        if (S.hlen[i] < HIST) S.hlen[i]++;
      }
    }
    for (const s of secondaries) {
      const rnd = mulberry(hash3(P.seed, S.born[s.i] + 7919, S.n));
      for (let j = 0; j < sec.n; j++) {
        const slot = this.alloc(S);
        if (slot < 0) break;
        const jitter = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
        const sp = s.speed * sec.speed;
        const v = [s.v[0] * sec.speed + (jitter[0] * 1.6 + s.N[0] * 0.5) * sp, s.v[1] * sec.speed + (jitter[1] * 1.6 + s.N[1] * 0.5) * sp, s.v[2] * sec.speed + (jitter[2] * 1.6 + s.N[2] * 0.5) * sp];
        this.init(S, slot, s.p, v, Math.max(0.05, S.life[s.i] * sec.life * (0.6 + rnd() * 0.8)), S.size[s.i] * 0.6, 1);
      }
    }
    S.n++;
  }
  alloc(S) {
    for (let k = 0; k < S.max; k++) {
      const i = (S.cursor + k) % S.max;
      if (!S.alive[i]) { S.cursor = (i + 1) % S.max; return i; }
    }
    return -1;
  }
  init(S, i, p, v, life, size, gen) {
    const k = i * 3;
    S.pos[k] = p[0]; S.pos[k + 1] = p[1]; S.pos[k + 2] = p[2];
    S.vel[k] = v[0]; S.vel[k + 1] = v[1]; S.vel[k + 2] = v[2];
    S.age[i] = 0; S.life[i] = life; S.size[i] = size; S.alive[i] = 1; S.gen[i] = gen; S.hit[i] = 0; S.born[i] = S.spawned++;
    S.hlen[i] = 1; S.hhead[i] = 0;
    const o = i * HIST * 3;
    S.hist[o] = p[0]; S.hist[o + 1] = p[1]; S.hist[o + 2] = p[2];
  }
  // 表面采样分布（面积 × 场权重）
  surfaceTable(scene, comp, src, weightId, t, is3D) {
    const tq = Math.round(t * 60) / 60;
    let mesh = null;
    const L = comp.layers.find((l) => l.id === src);
    if (!L) return null;
    if (L.geo) { const r = layerGeometry(scene, comp, L, tq); mesh = r && r.mesh; }
    else {
      const contours = layerContours2D(scene, comp, L, tq);
      if (contours.length) mesh = extrudeRegions(toRegions(contours, 'nonzero'), { depth: 4, bevel: 0, sideSegments: 1, capDensity: 30, edge: 16 });
    }
    if (!mesh || !mesh.idx.length) return null;
    const M = scene.world(comp, L, t);
    const wf = weightId ? comp.layers.find((l) => l.id === weightId) : null;
    const field = wf ? fieldFromLayer(scene, comp, wf, t) : null;
    const nt = mesh.idx.length / 3;
    const cdf = new Float64Array(nt);
    let total = 0;
    const P = mesh.pos;
    for (let i = 0; i < nt; i++) {
      const a = mesh.idx[i * 3] * 3, b = mesh.idx[i * 3 + 1] * 3, c = mesh.idx[i * 3 + 2] * 3;
      const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      let area = Math.hypot(...cross3(u, v)) / 2;
      if (field) {
        const cen = m4point(M, [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3]);
        const w = evalField(field, cen)[0];
        area *= w * w;
      }
      total += area;
      cdf[i] = total;
    }
    return { mesh, M, cdf, total, N: m3normal(M) };
  }
  emit(scene, comp, layer, S, e, ei, n, t, W, EV) {
    const P = layer.particles;
    const speed = EV('speed'), speedVar = EV('speedVar') / 100, life = EV('life'), lifeVar = EV('lifeVar') / 100;
    const spread = EV('spread') * DEG, size = EV('size'), inherit = EV('inheritVelocity') / 100;
    const off = EV('position');
    const dirLocal = EV('direction');
    const baseDir = norm3(m4dir(W, dirLocal));
    let table = null, path = null;
    if (e.type === 'surface') { table = e.source && this.surfaceTable(scene, comp, e.source, e.weightField, t, layer.threeD); if (!table || table.total <= 0) return; }
    if (e.type === 'path') {
      const L = e.source && comp.layers.find((l) => l.id === e.source);
      if (!L) return;
      const contours = layerContours2D(scene, comp, L, t);
      const lens = contours.map(polyLength), total = lens.reduce((a, b) => a + b, 0);
      if (total <= 0) return;
      path = { contours, lens, total, M: scene.world(comp, L, t) };
    }
    const origin = m4point(W, off);
    let ivel = [0, 0, 0];
    if (inherit) {
      const W0 = scene.world(comp, layer, Math.max(0, t - DT));
      const off0 = scene.value(comp, layer.id, `particles.emitters.${e.id}.position`, Math.max(0, t - DT));
      const o0 = m4point(W0, off0);
      ivel = [(origin[0] - o0[0]) / DT, (origin[1] - o0[1]) / DT, (origin[2] - o0[2]) / DT];
    }
    for (let j = 0; j < n; j++) {
      const i = this.alloc(S);
      if (i < 0) break;
      const c = (S.count[e.id] = (S.count[e.id] || 0) + 1);
      const rnd = mulberry(hash3(P.seed + ei * 101, c, hashStr(e.id)));
      let p = origin, dir = baseDir;
      if (table) {
        const r = rnd() * table.total;
        let lo = 0, hi = table.cdf.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (table.cdf[m] < r) lo = m + 1; else hi = m; }
        const M = table.mesh, a = M.idx[lo * 3] * 3, b = M.idx[lo * 3 + 1] * 3, cc = M.idx[lo * 3 + 2] * 3;
        let u = rnd(), v = rnd();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const q = [0, 1, 2].map((d) => M.pos[a + d] + (M.pos[b + d] - M.pos[a + d]) * u + (M.pos[cc + d] - M.pos[a + d]) * v);
        p = m4point(table.M, q);
        if (e.useNormal) {
          const e1 = [0, 1, 2].map((d) => M.pos[b + d] - M.pos[a + d]), e2 = [0, 1, 2].map((d) => M.pos[cc + d] - M.pos[a + d]);
          const nl = norm3(cross3(e1, e2)), N = table.N;
          dir = norm3([N[0] * nl[0] + N[3] * nl[1] + N[6] * nl[2], N[1] * nl[0] + N[4] * nl[1] + N[7] * nl[2], N[2] * nl[0] + N[5] * nl[1] + N[8] * nl[2]]);
          p = [p[0] + dir[0] * 2, p[1] + dir[1] * 2, p[2] + dir[2] * 2];
        }
      } else if (path) {
        let s = rnd() * path.total, k = 0;
        while (k < path.lens.length - 1 && s > path.lens[k]) { s -= path.lens[k]; k++; }
        const r = pointAtLength(path.contours[k], s);
        p = m4point(path.M, [r.p[0] + off[0], r.p[1] + off[1], off[2] || 0]);
        if (e.useNormal) dir = norm3(m4dir(path.M, [r.tan[1], -r.tan[0], 0]));
      }
      // 圆锥内均匀取方向
      const cosT = 1 - rnd() * (1 - Math.cos(Math.min(Math.PI, spread)));
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), phi = rnd() * Math.PI * 2;
      const up = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const tx = norm3(cross3(up, dir)), ty = cross3(dir, tx);
      let d = [0, 1, 2].map((q) => dir[q] * cosT + (tx[q] * Math.cos(phi) + ty[q] * Math.sin(phi)) * sinT);
      if (!layer.threeD) d = norm3([d[0], d[1], 0]);
      const sp = speed * Math.max(0, 1 + (rnd() * 2 - 1) * speedVar);
      const v = [d[0] * sp + ivel[0] * inherit, d[1] * sp + ivel[1] * inherit, d[2] * sp + ivel[2] * inherit];
      // 子步内的发射时刻错开
      const frac = rnd() * DT;
      const start = [p[0] + v[0] * frac, p[1] + v[1] * frac, p[2] + v[2] * frac];
      if (!layer.threeD) start[2] = 0;
      this.init(S, i, start, v, Math.max(0.03, life * (1 + (rnd() * 2 - 1) * lifeVar)), size * (0.6 + rnd() * 0.8), 0);
    }
  }

  // 生成 t 时刻的绘制线段（每段 16 个浮点）
  segments(scene, comp, layer, t) {
    const S = this.stateAt(scene, comp, layer, t);
    const P = layer.particles;
    const V = (k) => scene.value(comp, layer.id, `particles.${k}`, t);
    const c0 = V('colorStart'), c1 = V('colorMid'), c2 = V('colorEnd'), hitC = V('collision.hitColor');
    const o0 = V('opacityStart') / 100, o1 = V('opacityEnd') / 100, sizeEnd = V('sizeEnd') / 100, inten = V('intensity') / 100;
    const streak = V('streak') / 60;
    const trail = P.trail.on ? { len: V('trail.length'), width: V('trail.width') / 100, op: V('trail.opacity') / 100, color: V('trail.color') } : null;
    const layerOp = scene.opacity(comp, layer, t);
    const extra = t - S.n * DT;
    let data = new Float32Array(16 * 2048), count = 0;
    const push = (a, b, w0, w1, ca, aa, cb, ab) => {
      if ((count + 1) * 16 > data.length) { const d = new Float32Array(data.length * 2); d.set(data); data = d; }
      const o = count * 16;
      data[o] = a[0]; data[o + 1] = a[1]; data[o + 2] = a[2]; data[o + 3] = b[0]; data[o + 4] = b[1]; data[o + 5] = b[2];
      data[o + 6] = w0; data[o + 7] = w1;
      data[o + 8] = ca[0]; data[o + 9] = ca[1]; data[o + 10] = ca[2]; data[o + 11] = aa;
      data[o + 12] = cb[0]; data[o + 13] = cb[1]; data[o + 14] = cb[2]; data[o + 15] = ab;
      count++;
    };
    let alive = 0;
    for (let i = 0; i < S.max; i++) {
      if (!S.alive[i]) continue;
      const age = S.age[i] + extra;
      const u = Math.max(0, Math.min(1, age / S.life[i]));
      if (age >= S.life[i]) continue;
      alive++;
      const k = i * 3;
      const v = [S.vel[k], S.vel[k + 1], S.vel[k + 2]];
      const p = [S.pos[k] + v[0] * extra, S.pos[k + 1] + v[1] * extra, S.pos[k + 2] + v[2] * extra];
      const mix = (a, b, q) => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q];
      let col = u < 0.4 ? mix(c0, c1, u / 0.4) : mix(c1, c2, (u - 0.4) / 0.6);
      if (P.collision.colorOn && S.hit[i]) col = mix(col, hitC, 0.75);
      const flick = 0.85 + 0.3 * ((hash3(S.born[i], Math.floor(t * 30)) >>> 8 & 255) / 255);
      const rgb = [col[0] * inten * flick, col[1] * inten * flick, col[2] * inten * flick];
      const alpha = (o0 + (o1 - o0) * u * u) * layerOp;
      const w = S.size[i] * (1 + (sizeEnd - 1) * u);
      const tail = P.shape === 'streak' ? [p[0] - v[0] * streak, p[1] - v[1] * streak, p[2] - v[2] * streak] : p;
      push(tail, p, w * (P.shape === 'streak' ? 0.55 : 1), w, rgb, alpha, rgb, alpha);
      if (trail && trail.len > 0.001 && S.hlen[i] > 1) {
        const steps = Math.min(S.hlen[i], Math.ceil(trail.len / (DT * HSTEP)) + 1);
        const tc = [trail.color[0] * inten * 0.8, trail.color[1] * inten * 0.8, trail.color[2] * inten * 0.8];
        let prev = p;
        for (let j = 0; j < steps; j++) {
          const h = (S.hhead[i] - j + HIST) % HIST;
          const o = (i * HIST + h) * 3;
          const q = [S.hist[o], S.hist[o + 1], S.hist[o + 2]];
          const a0 = (1 - j / steps) * trail.op * alpha, a1 = (1 - (j + 1) / steps) * trail.op * alpha;
          push(prev, q, w * trail.width * (1 - j / steps * 0.7), w * trail.width * (1 - (j + 1) / steps * 0.7), tc, a0, tc, a1);
          prev = q;
        }
      }
    }
    return { data, count, alive, blend: P.blend };
  }
  stats(scene, comp, layer, t) {
    const S = this.stateAt(scene, comp, layer, t);
    let alive = 0;
    for (let i = 0; i < S.max; i++) alive += S.alive[i];
    return { alive, spawned: S.spawned, collisions: S.collisions };
  }
}
export { meshBounds, dot3 };
