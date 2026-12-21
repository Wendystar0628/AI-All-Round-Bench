/* 粒子系统：固定步长确定性模拟（可随机访问、可快照恢复）、多发射器、力场、网格碰撞、事件与拖尾 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, M = AE.Model, C = AE.Content, G = AE.Geom, P = AE.Path;
  const PS = (AE.Particles = {});
  const DT = 1 / 120, K = 20, TRAIL_EVERY = 2;
  let stamp = -1;
  const sims = new Map();
  PS.DT = DT; PS.K = K;
  PS.clear = () => { sims.clear(); stamp = -1; };
  const v = M.v;

  /* ---------- 碰撞网格（均匀网格） ---------- */
  function buildGrid(pos, idx, prevPos, dt) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (!isFinite(x0)) return null;
    const diag = Math.hypot(x1 - x0, y1 - y0, z1 - z0), cell = Math.max(diag / 48, 6);
    const nx = Math.max(1, Math.min(96, Math.ceil((x1 - x0) / cell))), ny = Math.max(1, Math.min(96, Math.ceil((y1 - y0) / cell))), nz = Math.max(1, Math.min(96, Math.ceil((z1 - z0) / cell)));
    const cells = new Array(nx * ny * nz), big = [];
    const nt = idx.length / 3;
    for (let t = 0; t < nt; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ax = Math.min(pos[a], pos[b], pos[c]), bx = Math.max(pos[a], pos[b], pos[c]);
      const ay = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]), by = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
      const az = Math.min(pos[a + 2], pos[b + 2], pos[c + 2]), bz = Math.max(pos[a + 2], pos[b + 2], pos[c + 2]);
      const i0 = Math.max(0, Math.floor((ax - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((bx - x0) / cell));
      const j0 = Math.max(0, Math.floor((ay - y0) / cell)), j1 = Math.min(ny - 1, Math.floor((by - y0) / cell));
      const k0 = Math.max(0, Math.floor((az - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((bz - z0) / cell));
      if ((i1 - i0 + 1) * (j1 - j0 + 1) * (k1 - k0 + 1) > 48) { big.push(t); continue; }
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = (k * ny + j) * nx + i; (cells[q] || (cells[q] = [])).push(t); }
    }
    let sig = pos.length;
    for (let i = 0; i < pos.length; i += 7) sig = (Math.imul(sig, 31) + Math.round(pos[i] * 16)) | 0;
    return { pos, idx, prevPos, dt, x0, y0, z0, cell, nx, ny, nz, cells, big, sig };
  }
  const mark = new Int32Array(1 << 16);
  let markId = 0;
  // 线段 p→q 与网格求交，返回 {u, t(三角), n(法线), bary} 或 null
  function sweep(grid, px, py, pz, qx, qy, qz, out) {
    const dx = qx - px, dy = qy - py, dz = qz - pz, cell = grid.cell, pos = grid.pos, idx = grid.idx;
    const i0 = Math.max(0, Math.floor((Math.min(px, qx) - grid.x0) / cell)), i1 = Math.min(grid.nx - 1, Math.floor((Math.max(px, qx) - grid.x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(py, qy) - grid.y0) / cell)), j1 = Math.min(grid.ny - 1, Math.floor((Math.max(py, qy) - grid.y0) / cell));
    const k0 = Math.max(0, Math.floor((Math.min(pz, qz) - grid.z0) / cell)), k1 = Math.min(grid.nz - 1, Math.floor((Math.max(pz, qz) - grid.z0) / cell));
    markId++;
    let best = 2, bt = -1, bu = 0, bv = 0;
    const test = (t) => {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
      const det = e1x * hx + e1y * hy + e1z * hz;
      if (det > -1e-12 && det < 1e-12) return;
      const inv = 1 / det, sx = px - pos[a], sy = py - pos[a + 1], sz = pz - pos[a + 2];
      const u = (sx * hx + sy * hy + sz * hz) * inv;
      if (u < 0 || u > 1) return;
      const qx2 = sy * e1z - sz * e1y, qy2 = sz * e1x - sx * e1z, qz2 = sx * e1y - sy * e1x;
      const w = (dx * qx2 + dy * qy2 + dz * qz2) * inv;
      if (w < 0 || u + w > 1) return;
      const tt = (e2x * qx2 + e2y * qy2 + e2z * qz2) * inv;
      if (tt > 1e-6 && tt < best) { best = tt; bt = t; bu = u; bv = w; }
    };
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const list = grid.cells[(k * grid.ny + j) * grid.nx + i];
      if (!list) continue;
      for (let q = 0; q < list.length; q++) { const t = list[q]; if (mark[t] === markId) continue; mark[t] = markId; test(t); }
    }
    for (let q = 0; q < grid.big.length; q++) test(grid.big[q]);
    if (bt < 0) return false;
    const a = idx[bt * 3] * 3, b = idx[bt * 3 + 1] * 3, c = idx[bt * 3 + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    let nx = e2y * e1z - e2z * e1y, ny = e2z * e1x - e2x * e1z, nz = e2x * e1y - e2y * e1x;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    out.u = best; out.t = bt; out.nx = nx; out.ny = ny; out.nz = nz; out.bu = bu; out.bv = bv;
    return true;
  }

  /* ---------- 模拟 ---------- */
  const FIELDS = ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'c0', 'c1', 'seed', 'em', 'flags', 'hitAge', 'tlen', 'thead'];
  class Sim {
    constructor(L, comp) {
      this.L = L; this.comp = comp; this.cap = 2048; this.n = 0; this.step = -1;
      for (const f of FIELDS) this[f] = new Float32Array(f === 'c0' || f === 'c1' ? this.cap * 4 : this.cap);
      this.trail = new Float32Array(this.cap * K * 3);
      this.acc = new Float64Array(64);
      this.snaps = []; this.scene = new Map(); this.grids = new Map();
    }
    grow() {
      const cap = this.cap * 2;
      for (const f of FIELDS) { const a = new Float32Array(f === 'c0' || f === 'c1' ? cap * 4 : cap); a.set(this[f]); this[f] = a; }
      const tr = new Float32Array(cap * K * 3); tr.set(this.trail); this.trail = tr;
      this.cap = cap;
    }
    snapshot() {
      const s = { step: this.step, n: this.n, a: {} };
      for (const f of FIELDS) s.a[f] = this[f].slice(0, f === 'c0' || f === 'c1' ? this.n * 4 : this.n);
      s.trail = this.trail.slice(0, this.n * K * 3);
      return s;
    }
    restore(s) {
      this.step = s.step; this.n = s.n;
      for (const f of FIELDS) this[f].set(s.a[f]);
      this.trail.set(s.trail);
    }
    reset() { this.step = -1; this.n = 0; this.acc.fill(0); }
    spawn(x, y, z, vx, vy, vz, e, life, s0, s1, c0, c1, flags, seed) {
      if (this.n >= this.L.particle.maxParticles) return -1;
      if (this.n >= this.cap) this.grow();
      const i = this.n++;
      this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.qx[i] = x; this.qy[i] = y; this.qz[i] = z;
      this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1;
      this.c0[i * 4] = c0[0]; this.c0[i * 4 + 1] = c0[1]; this.c0[i * 4 + 2] = c0[2]; this.c0[i * 4 + 3] = c0[3];
      this.c1[i * 4] = c1[0]; this.c1[i * 4 + 1] = c1[1]; this.c1[i * 4 + 2] = c1[2]; this.c1[i * 4 + 3] = c1[3];
      this.seed[i] = seed || 0; this.em[i] = e; this.flags[i] = flags || 0; this.hitAge[i] = 0;
      this.tlen[i] = 1; this.thead[i] = 0;
      const o = i * K * 3; this.trail[o] = x; this.trail[o + 1] = y; this.trail[o + 2] = z;
      return i;
    }
    kill(i) {
      const j = --this.n;
      if (i === j) return;
      for (const f of FIELDS) { if (f === 'c0' || f === 'c1') { for (let k = 0; k < 4; k++) this[f][i * 4 + k] = this[f][j * 4 + k]; } else this[f][i] = this[f][j]; }
      this.trail.copyWithin(i * K * 3, j * K * 3, j * K * 3 + K * 3);
    }
  }

  function sceneAt(sim, t) {
    const comp = sim.comp, fps = comp.fps, f = Math.max(0, Math.floor(t * fps + 1e-6)), ft = f / fps;
    let sc = sim.scene.get(f);
    if (sc) return sc;
    const L = sim.L;
    sc = { emitters: [], grids: [], gravity: 0, dir: null };
    const emitters = L.particle.emitters || [];
    emitters.forEach((em, ei) => {
      if (!em.enabled) { sc.emitters.push(null); return; }
      const mat = M.layerMatrix(L, ft), matPrev = M.layerMatrix(L, ft - 1 / fps);
      const src = M.findLayer(comp, em.source.layerId);
      const info = { em, ei, mat, matPrev, pos: null, posPrev: null, tris: null, cnts: null, cum: null, nrm: null, vel: null, rate: v(L, 'particle.emitters.' + ei + '.rate', ft) };
      const epos = v(L, 'particle.emitters.' + ei + '.position', ft);
      info.pos = U.m4.point(mat, epos); info.posPrev = U.m4.point(matPrev, epos);
      if (em.source.type === 'surface' && src && src.type === 'geo') {
        const w = C.geoWorld(src, ft);
        if (w) { info.tris = w; const wp = C.geoWorld(src, Math.max(0, ft - 1 / fps)); info.trisPrev = wp || w; }
      } else if (em.source.type === 'curve' && src && src.type === 'shape') {
        const cnts = C.shapeDraws(src, ft).flatMap((d) => d.cnts), sm = M.layerMatrix(src, ft);
        info.cnts = cnts.map((c) => { const p = c.pts, q = new Float64Array(p.length / 2 * 3); for (let i = 0; i < p.length / 2; i++) { const w = U.m4.point(sm, [p[i * 2], p[i * 2 + 1], 0]); q[i * 3] = w[0]; q[i * 3 + 1] = w[1]; q[i * 3 + 2] = w[2]; } return { pts: q, closed: c.closed }; });
      }
      sc.emitters.push(info);
    });
    // 碰撞体
    for (const cl of comp.layers) {
      if (cl.type !== 'geo' || !cl.geo.collider || !M.layerActive(cl, ft)) continue;
      const w = C.geoWorld(cl, ft);
      if (!w || !w.idx.length) continue;
      let g = sim.grids.get(cl.id);
      const wp = C.geoWorld(cl, Math.max(0, ft - 1 / fps));
      if (g && g.sig === sigOf(w.pos)) { g.prevPos = wp ? wp.pos : w.pos; g.dt = 1 / fps; }
      else { g = buildGrid(w.pos, w.idx, wp ? wp.pos : w.pos, 1 / fps); if (g) sim.grids.set(cl.id, g); }
      if (g) sc.grids.push(g);
    }
    sim.scene.set(f, sc);
    if (sim.scene.size > 200) sim.scene.delete(sim.scene.keys().next().value);
    return sc;
  }
  const sigOf = (pos) => { let s = pos.length; for (let i = 0; i < pos.length; i += 7) s = (Math.imul(s, 31) + Math.round(pos[i] * 16)) | 0; return s; };

  const hit = { u: 0, t: 0, nx: 0, ny: 0, nz: 0, bu: 0, bv: 0 };
  function stepOnce(sim) {
    const L = sim.L, comp = sim.comp, t0 = sim.step * DT, t1 = (sim.step + 1) * DT, nstep = sim.step + 1;
    const sc = sceneAt(sim, t1), pl = L.particle;
    const fps = comp.fps, ft = Math.floor(t1 * fps + 1e-6) / fps;
    // ---- 发射 ----
    for (const info of sc.emitters) {
      if (!info) continue;
      const em = info.em, ei = info.ei, base = 'particle.emitters.' + ei + '.';
      let count = info.rate * DT + (ei < 64 ? sim.acc[ei] : 0);
      let nEmit = Math.floor(count);
      if (ei < 64) sim.acc[ei] = count - nEmit;
      // 爆发事件只落在 t0 < t ≤ t1 的那一步
      for (const b of em.bursts || []) if (b.t > t0 + 1e-9 && b.t <= t1 + 1e-9 && b.count > 0) nEmit += Math.round(b.count);
      if (nEmit <= 0) continue;
      nEmit = Math.min(nEmit, 4000);
      const rnd = U.rng((em.seed | 0) * 1000003 + nstep * 9176);
      const speed = v(L, base + 'speed', ft), speedR = v(L, base + 'speedRandom', ft), spread = Math.tan(v(L, base + 'spread', ft) * U.DEG);
      const life = v(L, base + 'lifetime', ft), lifeR = v(L, base + 'lifeRandom', ft), inherit = v(L, base + 'inherit', ft);
      const size = v(L, base + 'size', ft), col = v(L, base + 'color', ft), col2 = v(L, base + 'color2', ft);
      const dirv = v(L, base + 'direction', ft), dl = Math.hypot(dirv[0], dirv[1], dirv[2]) || 1;
      let ddx = dirv[0] / dl, ddy = dirv[1] / dl, ddz = dirv[2] / dl;
      let evx = (info.pos[0] - info.posPrev[0]) * fps, evy = (info.pos[1] - info.posPrev[1]) * fps, evz = (info.pos[2] - info.posPrev[2]) * fps;
      // 表面：按面积加权（面积累计表每帧算一次）
      let cum = info.cum;
      if (info.tris && !cum) {
        const idx = info.tris.idx, pos = info.tris.pos, nt = idx.length / 3;
        cum = new Float64Array(nt);
        let tot = 0;
        for (let t = 0; t < nt; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3; const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; tot += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cum[t] = tot; }
        if (tot <= 0) cum = null;
        info.cum = cum;
      }
      for (let k = 0; k < nEmit; k++) {
        let x, y, z, nx = ddx, ny = ddy, nz = ddz, vx = 0, vy = 0, vz = 0;
        if (cum) {
          const r = rnd() * cum[cum.length - 1];
          let lo = 0, hi = cum.length - 1;
          while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
          const idx = info.tris.idx, pos = info.tris.pos, pp = info.trisPrev.pos;
          const a = idx[lo * 3] * 3, b = idx[lo * 3 + 1] * 3, c = idx[lo * 3 + 2] * 3;
          let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
          const w0 = 1 - u - w;
          x = pos[a] * w0 + pos[b] * u + pos[c] * w; y = pos[a + 1] * w0 + pos[b + 1] * u + pos[c + 1] * w; z = pos[a + 2] * w0 + pos[b + 2] * u + pos[c + 2] * w;
          const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
          let tx = wy * uz - wz * uy, ty = wz * ux - wx * uz, tz = wx * uy - wy * ux; const tl = Math.hypot(tx, ty, tz) || 1;
          if (em.useNormal) { nx = tx / tl; ny = ty / tl; nz = tz / tl; }
          vx = ((pp[a] - pos[a]) * w0 + (pp[b] - pos[b]) * u + (pp[c] - pos[c]) * w) * fps; vy = ((pp[a + 1] - pos[a + 1]) * w0 + (pp[b + 1] - pos[b + 1]) * u + (pp[c + 1] - pos[c + 1]) * w) * fps; vz = ((pp[a + 2] - pos[a + 2]) * w0 + (pp[b + 2] - pos[b + 2]) * u + (pp[c + 2] - pos[c + 2]) * w) * fps;
        } else if (info.cnts && info.cnts.length) {
          const c = info.cnts[Math.floor(rnd() * info.cnts.length)], p = c.pts, np = p.length / 3, seg = Math.floor(rnd() * (c.closed ? np : np - 1)), u = rnd();
          const a = seg * 3, b = ((seg + 1) % np) * 3;
          x = p[a] + (p[b] - p[a]) * u; y = p[a + 1] + (p[b + 1] - p[a + 1]) * u; z = p[a + 2] + (p[b + 2] - p[a + 2]) * u;
        } else { x = info.pos[0]; y = info.pos[1]; z = info.pos[2]; vx = evx; vy = evy; vz = evz; }
        // 方向加扩散
        let rx = rnd() * 2 - 1, ry = rnd() * 2 - 1, rz = rnd() * 2 - 1; const rl = Math.hypot(rx, ry, rz) || 1;
        const sp = speed * (1 + speedR * (rnd() * 2 - 1));
        let dx = nx + (rx / rl) * spread, dy = ny + (ry / rl) * spread, dz = nz + (rz / rl) * spread; const d = Math.hypot(dx, dy, dz) || 1;
        sim.spawn(x, y, z, (dx / d) * sp + vx * inherit, (dy / d) * sp + vy * inherit, (dz / d) * sp + vz * inherit, ei, Math.max(0.02, life * (1 - lifeR * rnd())), size[0] * (0.7 + 0.6 * rnd()), size[1] * (0.7 + 0.6 * rnd()), col, col2, 0, rnd());
      }
    }
    // ---- 力场 ----
    const forces = (pl.forces || []).filter((f) => f.enabled).map((f, i) => ({ f, i, str: v(L, 'particle.forces.' + i + '.strength', ft) })).filter((q) => q.str !== 0);
    const grav = forces.filter((q) => q.f.type === 'gravity'), dirs = forces.filter((q) => q.f.type === 'directional'), pts = forces.filter((q) => q.f.type === 'attract' || q.f.type === 'repel'), flds = forces.filter((q) => q.f.type === 'field' && C.fieldById(q.f.fieldId)).map((q) => Object.assign({ field: C.fieldById(q.f.fieldId) }, q));
    const emGrav = sc.emitters.map((e) => (e ? v(L, 'particle.emitters.' + e.ei + '.gravity', ft) : 0));
    const emB = 'particle.emitters.';
    const pDrag = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.drag', ft) : 0)), pBounce = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.bounce', ft) : 0)), pFric = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.friction', ft) : 0));
    const pCol2 = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.color2', ft) : null)), pHitLife = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.onHit.life', ft) : 1)), pSecSpeed = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.onHit.secSpeed', ft) : 0)), pSecLife = sc.emitters.map((e, i) => (e ? v(L, emB + i + '.onHit.secLife', ft) : 0));
    const tmp = [0, 0, 0];
    // 循环上限取当前粒子数：粒子死亡时把末尾粒子换入当前位置并重新处理（i--），新生的次级粒子也在本步积分
    for (let i = 0; i < sim.n; i++) {
      sim.qx[i] = sim.px[i]; sim.qy[i] = sim.py[i]; sim.qz[i] = sim.pz[i];
      let ax = 0, ay = 0, az = 0;
      const g = emGrav[sim.em[i]] === undefined ? 1 : emGrav[sim.em[i]];
      for (const q of grav) ay += 15 * q.str * g;
      for (const q of dirs) { const d = v(L, 'particle.forces.' + q.i + '.direction', ft), l = Math.hypot(d[0], d[1], d[2]) || 1; ax += (d[0] / l) * q.str * 10; ay += (d[1] / l) * q.str * 10; az += (d[2] / l) * q.str * 10; }
      for (const q of pts) {
        const c = v(L, 'particle.forces.' + q.i + '.position', ft), R = Math.max(1, v(L, 'particle.forces.' + q.i + '.radius', ft));
        const dx = c[0] - sim.px[i], dy = c[1] - sim.py[i], dz = c[2] - sim.pz[i], d = Math.hypot(dx, dy, dz);
        if (d < R && d > 1e-6) { const k = (q.str * 10 * (1 - d / R)) / d * (q.f.type === 'repel' ? -1 : 1); ax += dx * k; ay += dy * k; az += dz * k; }
      }
      for (const q of flds) { C.fieldValue(q.field, sim.px[i], sim.py[i], sim.pz[i], t1, tmp, ft); ax += tmp[0] * q.str * 12; ay += tmp[1] * q.str * 12; az += tmp[2] * q.str * 12; }
      const ei = sim.em[i], drag = Math.max(0, 1 - pDrag[ei] * DT);
      let vx = (sim.vx[i] + ax * DT) * drag, vy = (sim.vy[i] + ay * DT) * drag, vz = (sim.vz[i] + az * DT) * drag;
      let nx = sim.px[i] + vx * DT, ny = sim.py[i] + vy * DT, nz = sim.pz[i] + vz * DT;
      // 碰撞
      if (sc.grids.length) {
        const em = L.particle.emitters[sim.em[i]];
        if (em && em.collide) {
          for (const grid of sc.grids) {
            if (!sweep(grid, sim.px[i], sim.py[i], sim.pz[i], nx, ny, nz, hit)) continue;
            const hx = sim.px[i] + (nx - sim.px[i]) * hit.u, hy = sim.py[i] + (ny - sim.py[i]) * hit.u, hz = sim.pz[i] + (nz - sim.pz[i]) * hit.u;
            const idx = grid.idx, pos = grid.pos, pp = grid.prevPos;
            const a = idx[hit.t * 3] * 3, b = idx[hit.t * 3 + 1] * 3, c = idx[hit.t * 3 + 2] * 3, w0 = 1 - hit.bu - hit.bv;
            const svx = ((pos[a] - pp[a]) * w0 + (pos[b] - pp[b]) * hit.bu + (pos[c] - pp[c]) * hit.bv) / grid.dt, svy = ((pos[a + 1] - pp[a + 1]) * w0 + (pos[b + 1] - pp[b + 1]) * hit.bu + (pos[c + 1] - pp[c + 1]) * hit.bv) / grid.dt, svz = ((pos[a + 2] - pp[a + 2]) * w0 + (pos[b + 2] - pp[b + 2]) * hit.bu + (pos[c + 2] - pp[c + 2]) * hit.bv) / grid.dt;
            const rvx = vx - svx, rvy = vy - svy, rvz = vz - svz, vn = rvx * hit.nx + rvy * hit.ny + rvz * hit.nz;
            const bounce = pBounce[ei], fr = Math.max(0, Math.min(1, pFric[ei]));
            if (vn < 0) {
              const tx = rvx - vn * hit.nx, ty = rvy - vn * hit.ny, tz = rvz - vn * hit.nz;
              vx = svx + tx * (1 - fr) - vn * bounce * hit.nx; vy = svy + ty * (1 - fr) - vn * bounce * hit.ny; vz = svz + tz * (1 - fr) - vn * bounce * hit.nz;
            }
            const rad = Math.max(0.5, sim.s0[i] * 0.5);
            nx = hx + hit.nx * (rad + 0.3); ny = hy + hit.ny * (rad + 0.3); nz = hz + hit.nz * (rad + 0.3);
            // 事件
            if (!(sim.flags[i] & 1)) {
              sim.flags[i] |= 1;
              const oh = em.onHit || {};
              if (oh.color) { const c2 = pCol2[ei]; for (let k = 0; k < 4; k++) { sim.c0[i * 4 + k] = sim.c0[i * 4 + k] + (sim.c1[i * 4 + k] - sim.c0[i * 4 + k]) * U.clamp(sim.age[i] / sim.life[i], 0, 1); sim.c1[i * 4 + k] = c2[k]; } sim.age[i] = 0; }
              sim.life[i] = Math.max(0.03, sim.life[i] * Math.max(0.05, pHitLife[ei]));
              if (oh.secondary > 0 && !(sim.flags[i] & 2)) {
                const ns = Math.min(8, Math.round(oh.secondary)), ss = pSecSpeed[ei], sl = pSecLife[ei];
                const r2 = U.rng((em.seed | 0) * 7919 + nstep * 131 + i * 17);
                for (let k = 0; k < ns; k++) {
                  let rx = r2() * 2 - 1, ry = r2() * 2 - 1, rz = r2() * 2 - 1; const rl = Math.hypot(rx, ry, rz) || 1;
                  const sv = ss * (0.4 + 0.8 * r2());
                  sim.spawn(nx, ny, nz, (hit.nx * 0.6 + (rx / rl) * 0.8) * sv + svx * 0.3, (hit.ny * 0.6 + (ry / rl) * 0.8) * sv + svy * 0.3, (hit.nz * 0.6 + (rz / rl) * 0.8) * sv + svz * 0.3, sim.em[i], sl * (0.6 + 0.8 * r2()), sim.s0[i] * 0.55, sim.s1[i] * 0.55, [sim.c0[i * 4], sim.c0[i * 4 + 1], sim.c0[i * 4 + 2], sim.c0[i * 4 + 3]], [sim.c1[i * 4], sim.c1[i * 4 + 1], sim.c1[i * 4 + 2], sim.c1[i * 4 + 3]], 3, r2());
                }
              }
            }
            break;
          }
        }
      }
      sim.px[i] = nx; sim.py[i] = ny; sim.pz[i] = nz; sim.vx[i] = vx; sim.vy[i] = vy; sim.vz[i] = vz;
      sim.age[i] += DT;
      if (sim.age[i] >= sim.life[i]) { sim.kill(i); i--; continue; }
      if (nstep % TRAIL_EVERY === 0) {
        const h = (sim.thead[i] + 1) % K, o = (i * K + h) * 3;
        sim.trail[o] = nx; sim.trail[o + 1] = ny; sim.trail[o + 2] = nz;
        sim.thead[i] = h; if (sim.tlen[i] < K) sim.tlen[i]++;
      }
    }
    sim.step = nstep;
  }

  function getSim(L) {
    if (stamp !== M.stamp()) { sims.clear(); stamp = M.stamp(); }
    let s = sims.get(L.id);
    if (!s) { s = new Sim(L, M.compOf(L)); sims.set(L.id, s); }
    return s;
  }
  function advanceTo(sim, k) {
    if (k < sim.step) {
      let best = null;
      for (const s of sim.snaps) if (s.step <= k && (!best || s.step > best.step)) best = s;
      if (best) sim.restore(best); else { sim.reset(); sim.snaps.length = 0; }
    }
    while (sim.step < k) {
      stepOnce(sim);
      if (sim.step % 30 === 0) { sim.snaps.push(sim.snapshot()); if (sim.snaps.length > 90) sim.snaps.shift(); }
    }
  }
  // 取样：返回 t 时刻的粒子渲染数据（位置在两步之间插值；不重复推进已算过的步）
  PS.sample = (L, t) => {
    if (L.type !== 'particle') return null;
    const sim = getSim(L);
    const k = Math.floor(t / DT + 1e-6), fr = U.clamp(t / DT - k, 0, 1);
    advanceTo(sim, k + 1);
    const n = sim.n, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), size = new Float32Array(n), col = new Float32Array(n * 4);
    const trail = new Float32Array(n * K * 3), tlen = new Uint8Array(n), thead = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const x = sim.qx[i] + (sim.px[i] - sim.qx[i]) * fr, y = sim.qy[i] + (sim.py[i] - sim.qy[i]) * fr, z = sim.qz[i] + (sim.pz[i] - sim.qz[i]) * fr;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = sim.vx[i]; vel[i * 3 + 1] = sim.vy[i]; vel[i * 3 + 2] = sim.vz[i];
      const u = U.clamp(sim.age[i] / sim.life[i], 0, 1), fadeIn = U.clamp(u / 0.06, 0, 1);
      size[i] = sim.s0[i] + (sim.s1[i] - sim.s0[i]) * u;
      for (let c = 0; c < 4; c++) col[i * 4 + c] = sim.c0[i * 4 + c] + (sim.c1[i * 4 + c] - sim.c0[i * 4 + c]) * u;
      col[i * 4 + 3] *= fadeIn;
      const o = i * K * 3;
      trail[o] = x; trail[o + 1] = y; trail[o + 2] = z;
      // 拖尾：按时间从新到旧排列（点 0 为当前位置，其后依次取环形缓冲中最近的采样）
      const len = sim.tlen[i], hd = sim.thead[i];
      for (let q = 1; q < K; q++) {
        const slot = len > 0 ? (hd - Math.min(q - 1, len - 1) + K * 2) % K : 0, so = (i * K + slot) * 3;
        trail[o + q * 3] = sim.trail[so]; trail[o + q * 3 + 1] = sim.trail[so + 1]; trail[o + q * 3 + 2] = sim.trail[so + 2];
      }
      tlen[i] = sim.tlen[i]; thead[i] = sim.thead[i];
    }
    return { n, pos, vel, size, col, trail, tlen, thead, K, step: sim.step, total: sim.n };
  };
  PS.count = (L, t) => { const s = PS.sample(L, t); return s ? s.n : 0; };
  PS.simOf = getSim;
})();
